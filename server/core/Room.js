'use strict';

const { applySettingsSchema, cleanText, randomId, pick, COLORS } = require('./utils');

const RECONNECT_GRACE_MS = 30_000;
const CHAT_HISTORY = 60;
const BOT_NAMES = [
  'Botley', 'Wordsworth', 'Syllabot', 'Lexi', 'Captain Vowel', 'Dicto', 'Spellbound',
  'Gramm-R', 'Typo', 'Prompty', 'Scrabbles', 'Thesaurus Rex', 'Inky', 'Mr. Webster',
];
const BOT_AVATARS = ['🤖', '👾', '🦾', '🛸', '🧩', '📟'];
const HACKER_NAMES = ['xX_H4CK3R_Xx', 'sudo', 'root', '0xDEADBEEF', 'Neo', 'n00bslayer', 'Mainframe', 'l33t'];

// How long the countdown before a round is (ms). Tests can set BULLIS_COUNTDOWN_MS=0.
const COUNTDOWN_MS = Number.isFinite(Number(process.env.BULLIS_COUNTDOWN_MS)) && process.env.BULLIS_COUNTDOWN_MS !== '' ? Number(process.env.BULLIS_COUNTDOWN_MS) : 5000;

class Room {
  /**
   * @param {object} opts
   * @param {import('./RoomManager')} opts.manager
   */
  constructor({ manager, code, name, isPublic, maxPlayers, gameId }) {
    this.manager = manager;
    this.io = manager.io;
    this.registry = manager.registry;
    this.code = code;
    this.channel = `room:${code}`;
    this.name = name;
    this.isPublic = isPublic;
    this.maxPlayers = maxPlayers;
    this.gameId = gameId;
    this.settingsByGame = { [gameId]: this.registry.defaultSettings(gameId) };
    this.players = [];
    this.hostId = null;
    this.status = 'lobby'; // lobby | playing | results
    this.countdown = null; // in the lobby, counting down to a round: { endsAt, preview, gameId }
    this.game = null;
    this.results = null;
    this.chat = [];
    this.createdAt = Date.now();
    this.roundsPlayed = 0;
    this.locked = false; // staff lock: nobody new can join (staff can still force-join)
    this._graceTimers = new Map();
    this._resultsTimer = null;
  }

  // ------------------------------------------------------------ accessors

  get meta() {
    return this.registry.get(this.gameId).meta;
  }

  get settings() {
    return this.settingsByGame[this.gameId];
  }

  /** Staff's Absolute is holding everyone in this room: { by } (the staff member's name), or null. Staff-only: never in snapshot(). */
  get absolute() {
    const a = this.manager.absolute;
    return a && a.code === this.code ? { by: a.byName } : null;
  }

  get humans() {
    return this.players.filter((p) => !p.isBot);
  }

  getPlayer(id) {
    return this.players.find((p) => p.id === id) || null;
  }

  isHost(id) {
    return this.hostId === id;
  }

  // ----------------------------------------------------------- messaging

  broadcast(event, data) {
    if (event === 'game:event' && this._paced(data)) return;
    // (helper computers' hidden frames get the round and the room too: core/Helping.js)
    if (this.mirrors && this.mirrors.size && (event === 'game:event' || event === 'room:state')) this.io.to(this.channel).to(`${this.channel}:draw`).emit(event, data);
    else this.io.to(this.channel).emit(event, data);
  }

  /** The sockets in this room whose connection is being paced (core/Lag.js), or null (nearly always). */
  _lagging() {
    const lag = this.manager.lag;
    if (!lag || !lag.sockets.size) return null;
    const out = [...lag.sockets].filter((s) => s.data.roomCode === this.code);
    return out.length ? out : null;
  }

  /** A round's event with someone paced here: everyone else exactly as ever; theirs held and merged while they're behind. */
  _paced(data) {
    const slow = this._lagging();
    const game = slow && this.game && this.game.constructor;
    if (!game || !game.mergeTick || (data.type !== 'tick' && data.type !== 'hit')) return false; // (anything else: the ordinary way, to them too)
    const channels = this.mirrors && this.mirrors.size ? this.io.to(this.channel).to(`${this.channel}:draw`) : this.io.to(this.channel);
    channels.except(slow.map((s) => s.id)).emit('game:event', data);
    slow.forEach((s) => this.manager.lag.round(s, data, game));
    return true;
  }

  sendTo(playerId, event, data) {
    const p = this.getPlayer(playerId);
    const slow = p && event.startsWith('game:') && this._lagging();
    const sock = slow && slow.find((s) => s.id === p.socketId);
    const paced = sock && event === 'game:event' && this.game && this.game.constructor.mergeTick;
    if (sock && event === 'game:state') this.manager.lag.flush(sock); // (a whole new state: nothing older after it)
    if (paced) this.manager.lag.round(sock, data, this.game.constructor);
    else if (p && p.socketId && p.connected) this.io.to(p.socketId).emit(event, data);
    // (a helper computer drawing this player's view gets what they get of the round: core/Helping.js)
    if (this.mirrors && event.startsWith('game:')) { const m = this.manager.helping && this.manager.helping.mirrorsOf(this, playerId); if (m) this.io.to(m).emit(event, data); }
  }

  pushState() {
    this.broadcast('room:state', this.snapshot());
    this.manager.roomListChanged();
  }

  systemMessage(text, kind = 'info') {
    this._pushChat({ id: randomId(4), system: true, kind, text, ts: Date.now() });
  }

  chatMessage(playerId, rawText) {
    const p = this.getPlayer(playerId);
    if (!p) return;
    let text = cleanText(rawText, 300);
    if (!text) return;
    const now = Date.now();
    p._chatTimes = (p._chatTimes || []).filter((t) => now - t < 5000);
    if (p._chatTimes.length >= 6) {
      this.sendTo(playerId, 'toast', { type: 'warn', text: 'Slow down! You are sending messages too fast.' });
      return;
    }
    p._chatTimes.push(now);
    // "/commands" (private ones still work while muted — public output is blocked inside).
    if (this.manager.commands.handle(this, p, text)) return;
    const mutedUntil = this.manager.moderation.mutedUntil(playerId);
    if (mutedUntil) {
      const mins = Math.ceil((mutedUntil - Date.now()) / 60_000);
      this.sendTo(playerId, 'toast', { type: 'warn', text: `🔇 You're muted for ${mins} more minute${mins === 1 ? '' : 's'}.` });
      return;
    }
    if (text.startsWith('//')) text = text.slice(1); // "//" escapes a leading slash
    this._pushChat({
      id: randomId(4), playerId, name: p.name, avatar: p.avatar, color: p.color, text, ts: now,
      staff: p.staff && !p.incognito, verified: p.verified,
    });
    if (this.game && this.status === 'playing') {
      try {
        this.game.onChat(p, text);
      } catch (err) {
        console.error(`[${this.code}] onChat crashed:`, err);
      }
    }
  }

  _pushChat(msg) {
    this.chat.push(msg);
    if (this.chat.length > CHAT_HISTORY) this.chat.shift();
    this.broadcast('room:chat', msg);
  }

  // -------------------------------------------------------------- players

  /** Add (or re-attach) a human player. Returns { ok, error }. `force` (staff/summon) skips full & locked checks. */
  join(profile, socket, { force = false } = {}) {
    const existing = this.getPlayer(profile.id);
    if (existing) {
      // Reconnect, or the same browser profile opened a second tab.
      if (existing.connected && existing.socketId !== socket.id) {
        const old = this.io.sockets.sockets.get(existing.socketId);
        if (old) {
          old.emit('room:kicked', { reason: 'You opened this room in another tab.', otherTab: true });
          old.leave(this.channel);
          old.data.roomCode = null;
        }
      }
      clearTimeout(this._graceTimers.get(existing.id));
      this._graceTimers.delete(existing.id);
      const wasDisconnected = !existing.connected;
      Object.assign(existing, {
        avatar: profile.avatar, color: profile.color,
        verified: profile.verified, staff: profile.staff, incognito: profile.incognito,
        socketId: socket.id, connected: true,
      });
      if (socket.data && socket.data.power) existing.power = socket.data.power; // (this computer's power score: setPower)
      if (profile.named) existing.forcedName = true; // (a name staff gave them: Wallet.staffName)
      if (!existing.forcedName) existing.name = profile.name;
      socket.join(this.channel);
      if (wasDisconnected) {
        this.systemMessage(`${existing.name} reconnected.`, 'join');
        if (this.game) this.game.onPlayerReconnect(existing);
      }
      this._sendFullSync(existing.id);
      this.pushState();
      return { ok: true };
    }

    // Absolute (staff): everyone is let in, full or locked, and the cap grows to fit
    const absolute = Boolean(this.manager.absolute && this.manager.absolute.code === this.code);
    if (absolute) force = true;
    // (left the round in progress, and the game can give them their place again: a locked room lets them back too)
    const back = Boolean(this.game && this.status === 'playing' && this.game.canRejoin && this.game.canRejoin(profile.id));
    if (!force && !back && this.locked) return { ok: false, error: 'This room is locked 🔒' };
    if (!force && this.players.length >= this.maxPlayers) return { ok: false, error: 'This room is full.' };

    const player = {
      id: profile.id,
      profileId: profile.id,
      name: this._uniqueName(profile.name),
      avatar: profile.avatar,
      color: profile.color,
      isBot: false,
      verified: Boolean(profile.verified),
      staff: Boolean(profile.staff),
      incognito: Boolean(profile.incognito),
      socketId: socket.id,
      connected: true,
      joinedAt: Date.now(),
      ...(profile.named ? { forcedName: true } : {}),
      ...(socket.data && socket.data.power ? { power: socket.data.power } : {}), // (setPower)
    };
    this.players.push(player);
    if (absolute) this.maxPlayers = Math.max(this.maxPlayers, this.humans.length);
    socket.join(this.channel);
    if (!this.hostId || !this.getPlayer(this.hostId) || this.getPlayer(this.hostId).isBot) {
      this.hostId = player.id;
    }
    // Games with meta.joinInProgress (e.g. sandboxes) let newcomers play straight away.
    const dropIn = Boolean(this.game && this.meta.joinInProgress);
    if (dropIn && !this.game.participantIds.includes(player.id)) this.game.participantIds.push(player.id);
    this.systemMessage(
      back ? `${player.avatar} ${player.name} rejoined the round.` : `${player.avatar} ${player.name} joined${this.status === 'playing' && !dropIn ? ' (spectating until the next round)' : ''}.`,
      'join',
    );
    if (back) this.game.onPlayerRejoin(player);
    else if (this.game) this.game.onPlayerJoin(player);
    this._sendFullSync(player.id);
    this.pushState();
    return { ok: true };
  }

  /**
   * A player's computer's latest power score (core/Power.js: { score, tier, load, fps, cores, mem, at }), from the
   * socket they're playing on. In memory only; prompt 26 picks helper computers by it.
   */
  setPower(playerId, power, socketId) {
    const p = this.getPlayer(playerId);
    if (p && !p.isBot && (!socketId || p.socketId === socketId)) p.power = power;
  }

  /** Each person's latest power score: [{ id, name, power }] (power null if their browser hasn't sent one yet). */
  powers() {
    return this.players.filter((p) => !p.isBot).map((p) => ({ id: p.id, name: p.name, power: p.power || null }));
  }

  _uniqueName(name) {
    const taken = new Set(this.players.map((p) => p.name.toLowerCase()));
    if (!taken.has(name.toLowerCase())) return name;
    for (let i = 2; i < 100; i++) {
      const candidate = `${name} ${i}`;
      if (!taken.has(candidate.toLowerCase())) return candidate;
    }
    return `${name} ${randomId(2)}`;
  }

  _sendFullSync(playerId) {
    this.sendTo(playerId, 'room:state', this.snapshot());
    this.sendTo(playerId, 'room:chatHistory', this.chat);
    if (this.game) this.game.sync(playerId);
  }

  handleDisconnect(playerId) {
    const p = this.getPlayer(playerId);
    if (!p || p.isBot) return;
    p.connected = false;
    p.socketId = null;
    if (this.manager.helping) this.manager.helping.playerGone(this, p.id); // (a helper computer drawing for them stops)
    if (this.game) this.game.onPlayerDisconnect(p);
    this.pushState();
    this._graceTimers.set(p.id, setTimeout(() => {
      this._graceTimers.delete(p.id);
      if (!p.connected) this.removePlayer(p.id, 'timed out');
    }, RECONNECT_GRACE_MS));
    this._maybeCleanup();
  }

  removePlayer(playerId, reason = 'left') {
    const idx = this.players.findIndex((p) => p.id === playerId);
    if (idx === -1) return;
    const [p] = this.players.splice(idx, 1);
    clearTimeout(this._graceTimers.get(p.id));
    this._graceTimers.delete(p.id);
    if (p.socketId) {
      const s = this.io.sockets.sockets.get(p.socketId);
      if (s) {
        s.leave(this.channel);
        s.data.roomCode = null;
      }
    }
    if (this.manager.helping) this.manager.helping.playerGone(this, p.id, true);
    if (this.game && this.game.noRejoin && reason !== 'left' && reason !== 'timed out') this.game.noRejoin(p.id); // (removed: no way back into this round)
    if (this.game) this.game.onPlayerLeave(p);
    this.systemMessage(`${p.avatar} ${p.name} ${reason}.`, 'leave');
    // the staff member holding everyone here left (the room, or the site once their reconnect grace ran out)
    const abs = this.manager.absolute;
    if (abs && abs.code === this.code && abs.staffId === p.id) this.manager.absoluteOff(`${p.name} ${reason === 'timed out' ? 'left the site' : 'left the room'}`);

    if (this.hostId === p.id) {
      const next = this.humans.find((h) => h.connected) || this.humans[0];
      this.hostId = next ? next.id : null;
      if (next) this.systemMessage(`${next.name} is now the host. 👑`);
    }
    if (this.humans.length === 0) {
      this.destroy();
      return;
    }
    this.pushState();
  }

  _maybeCleanup() {
    if (this.humans.every((h) => !h.connected)) {
      // Everyone dropped — grace timers will remove them and destroy the room.
      this.manager.roomListChanged();
    }
  }

  kick(byId, targetId) {
    if (!this.isHost(byId) || byId === targetId) return;
    const target = this.getPlayer(targetId);
    if (!target) return;
    if (!target.isBot && !target.staff && this.absolute && !(this.getPlayer(byId) || {}).staff) {
      this.sendTo(byId, 'toast', { type: 'warn', text: 'You can\'t remove them right now.' });
      return;
    }
    if (!target.isBot) this.sendTo(targetId, 'room:kicked', { reason: 'You were removed by the host.' });
    this.removePlayer(targetId, target.isBot ? 'was removed' : 'was kicked by the host');
  }

  transferHost(byId, targetId) {
    const target = this.getPlayer(targetId);
    if (!this.isHost(byId) || !target || target.isBot) return;
    this.hostId = targetId;
    this.systemMessage(`${target.name} is now the host. 👑`);
    this.pushState();
  }

  /** `allowHacker` is only set by the Staff module — hosts can't add hacker bots. */
  addBot(byId, difficulty = 'normal', { allowHacker = false } = {}) {
    if (!this.isHost(byId)) return;
    if (!this.meta.supportsBots) return;
    if (this.players.length >= this.maxPlayers) {
      this.sendTo(byId, 'toast', { type: 'warn', text: 'Room is full.' });
      return;
    }
    const used = new Set(this.players.map((p) => p.name));
    const hacker = allowHacker && difficulty === 'hacker';
    const names = hacker ? HACKER_NAMES : BOT_NAMES;
    const name = names.find((n) => !used.has(n)) || `Bot ${randomId(2)}`;
    const bot = {
      id: `bot_${randomId(4)}`,
      profileId: null,
      name,
      avatar: hacker ? '💻' : pick(BOT_AVATARS),
      color: pick(COLORS),
      isBot: true,
      botDifficulty: hacker ? 'hacker' : ['easy', 'normal', 'hard'].includes(difficulty) ? difficulty : 'normal',
      socketId: null,
      connected: true,
      joinedAt: Date.now(),
    };
    this.players.push(bot);
    this.systemMessage(`🤖 ${bot.name} (${bot.botDifficulty} bot) joined.`, 'join');
    if (this.game) this.game.onPlayerJoin(bot);
    this.pushState();
  }

  updateProfile(playerId, profile) {
    const p = this.getPlayer(playerId);
    if (!p) return;
    if (!p.forcedAvatar) p.avatar = profile.avatar;
    p.color = profile.color;
    p.verified = Boolean(profile.verified);
    p.staff = Boolean(profile.staff);
    p.incognito = Boolean(profile.incognito);
    if (profile.named) p.forcedName = true;
    if (profile.name && profile.name !== p.name && !p.forcedName) {
      const old = p.name;
      p.name = '';
      p.name = this._uniqueName(profile.name);
      this.systemMessage(`${old} is now known as ${p.name}.`);
    }
    this.pushState();
    if (this.game) this.game.sync();
  }

  // ---------------------------------------------------------- room config

  updateRoomOptions(byId, { name, isPublic, maxPlayers }) {
    if (!this.isHost(byId) || this.status !== 'lobby') return;
    if (typeof name === 'string') this.name = cleanText(name, 40) || this.name;
    if (typeof isPublic === 'boolean') this.isPublic = isPublic;
    if (Number.isFinite(maxPlayers)) {
      this.maxPlayers = Math.max(this.players.length, Math.min(this.meta.maxPlayers, Math.max(2, maxPlayers)));
    }
    this.pushState();
  }

  updateSettings(byId, incoming) {
    if (!this.isHost(byId) || this.status !== 'lobby' || this.countdown) return;
    this.settingsByGame[this.gameId] = applySettingsSchema(this.meta.settings, incoming, this.settings);
    this.pushState();
  }

  resetSettings(byId) {
    if (!this.isHost(byId) || this.status !== 'lobby') return;
    this.settingsByGame[this.gameId] = this.registry.defaultSettings(this.gameId);
    this.pushState();
  }

  setGame(byId, gameId) {
    if (!this.isHost(byId) || this.status !== 'lobby' || this.countdown || !this.registry.has(gameId)) return;
    if (gameId === this.gameId) return;
    this.gameId = gameId;
    this.settingsByGame[gameId] ||= this.registry.defaultSettings(gameId);
    if (!this.meta.supportsBots) {
      for (const bot of this.players.filter((p) => p.isBot)) this.removePlayer(bot.id, 'was removed');
    }
    this.maxPlayers = Math.min(this.maxPlayers, this.meta.maxPlayers);
    this.systemMessage(`Game changed to ${this.meta.icon || ''} ${this.meta.name}.`);
    this.pushState();
  }

  // ------------------------------------------------------------ game flow

  /**
   * The host pressed start: a countdown (BULLIS_COUNTDOWN_MS, default 5 s; the host can call it off), then the round.
   * A game can show something during it with `static preview({ settings, room })` → { icon, title, text, … }
   * (Run from Verity reveals the round's Event); the round gets it back as ctx.preview. now: skip the countdown.
   */
  startGame(byId, { now = false } = {}) {
    if (!this.isHost(byId)) return;
    if (this.status !== 'lobby' || this.countdown) return;
    if (!this._enoughPlayers(byId)) return;
    const ms = now ? 0 : COUNTDOWN_MS;
    if (ms <= 0) { this._launch(null); return; }
    const GameClass = this.registry.get(this.gameId);
    let preview = null;
    try {
      if (typeof GameClass.preview === 'function') preview = GameClass.preview({ settings: { ...this.settings }, room: this }) || null;
    } catch (err) {
      console.error(`[${this.code}] preview failed`, err);
    }
    this.countdown = { endsAt: Date.now() + ms, preview, gameId: this.gameId };
    this._countdownTimer = setTimeout(() => this._launch(this.countdown), ms);
    this.pushState();
  }

  /** The host calls the countdown off. */
  cancelStart(byId) {
    if (!this.isHost(byId) || !this.countdown) return;
    clearTimeout(this._countdownTimer);
    this.countdown = null;
    this.systemMessage('The host stopped the countdown.');
    this.pushState();
  }

  _enoughPlayers(toastTo = null) {
    const participants = this.players.filter((p) => p.isBot || p.connected);
    if (participants.length >= this.meta.minPlayers) return participants;
    if (toastTo) this.sendTo(toastTo, 'toast', { type: 'warn', text: `${this.meta.name} needs at least ${this.meta.minPlayers} players.` });
    else this.systemMessage(`Not enough players to start ${this.meta.name}.`);
    return null;
  }

  /** The round itself (after the countdown). */
  _launch(cd) {
    clearTimeout(this._countdownTimer);
    this.countdown = null;
    if (this.status !== 'lobby') return;
    const participants = this._enoughPlayers();
    if (!participants) { this.pushState(); return; }
    const GameClass = this.registry.get(this.gameId);
    this.results = null;
    this.status = 'playing';
    try {
      const preview = cd && cd.gameId === this.gameId ? cd.preview : null;
      this.game = new GameClass({ room: this, settings: { ...this.settings }, players: participants, preview });
      this.pushState();
      this.game.onStart();
      // (helper computers paired now, so anyone who'll be helped knows before their browser starts loading the round)
      if (this.manager.helping) this.manager.helping.roundStart(this);
      this.game.sync();
    } catch (err) {
      console.error(`[${this.code}] failed to start ${this.gameId}`, err);
      this.game = null;
      this.status = 'lobby';
      this.systemMessage('Something went wrong starting the game.', 'error');
      this.pushState();
    }
  }

  /** Host can abort a round in progress. */
  stopGame(byId) {
    if (!this.isHost(byId) || this.status !== 'playing' || !this.game) return;
    this.systemMessage('The host ended the round early.');
    this._teardownGame();
    this.status = 'lobby';
    this.pushState();
  }

  /** Called by BaseGame#finish. */
  endGame(results) {
    const participants = this.game ? this.game.participantIds.map((id) => this.getPlayer(id)).filter(Boolean) : [];
    this.roundsPlayed += 1;
    try {
      if (!(this.game && this.game.tampered)) this.manager.stats.recordGame(this.gameId, participants, results);
    } catch (err) {
      console.error('Failed to record stats', err);
    }
    try {
      if (this.manager.wallet && !(this.game && this.game.tampered)) this.manager.wallet.payRound(this.gameId, participants, results); // (staff's 🚫 No rewards: BaseGame setNoRewards)
    } catch (err) {
      console.error('Failed to pay out the round', err);
    }
    const ranking = (results.ranking || []).map((r) => {
      const p = this.getPlayer(r.playerId);
      return { ...r, name: p ? p.name : r.name || 'Player', avatar: p ? p.avatar : '👤', color: p ? p.color : '#999', isBot: p ? p.isBot : false };
    });
    this.results = {
      gameId: this.gameId,
      winnerIds: results.winnerIds || [],
      ranking,
      summary: results.summary || {},
      endsAt: Date.now() + (results.showForMs ?? 9000),
    };
    this._teardownGame();
    this.status = 'results';
    this.pushState();
    clearTimeout(this._resultsTimer);
    this._resultsTimer = setTimeout(() => this.backToLobby(), results.showForMs ?? 9000);
  }

  backToLobby(byId = null) {
    if (byId && !this.isHost(byId)) return;
    if (this.status !== 'results') return;
    clearTimeout(this._resultsTimer);
    this.status = 'lobby';
    this.pushState();
  }

  _teardownGame() {
    if (this.manager.helping) this.manager.helping.roundEnd(this); // (every helper computer's link ends with the round)
    if (this.game) {
      this.game._destroy();
      this.game = null;
    }
  }

  handleGameAction(playerId, type, payload) {
    if (!this.game || this.status !== 'playing') return;
    if (typeof type !== 'string' || type.length > 40) return;
    try {
      this.game.onAction(playerId, type, payload);
    } catch (err) {
      console.error(`[${this.code}] action "${type}" crashed`, err);
    }
  }

  // ---------------------------------------------------------------- staff
  // Called by the Staff module, which has already checked permissions.

  staffSay(text) {
    this._pushChat({ id: randomId(4), system: true, kind: 'staff', text: `📢 ${cleanText(text, 300)}`, ts: Date.now() });
  }

  forceRename(playerId, name) {
    const p = this.getPlayer(playerId);
    const clean = cleanText(name, 20);
    if (!p || !clean) return false;
    const old = p.name;
    p.name = '';
    p.name = this._uniqueName(clean);
    p.forcedName = true;
    this.systemMessage(`✨ ${old} is now known as ${p.name}.`);
    this.pushState();
    if (this.game) this.game.sync();
    return true;
  }

  forceAvatar(playerId, avatarEmoji) {
    const p = this.getPlayer(playerId);
    if (!p) return false;
    p.avatar = avatarEmoji;
    p.forcedAvatar = true;
    this.pushState();
    if (this.game) this.game.sync();
    return true;
  }

  clearForced(playerId) {
    const p = this.getPlayer(playerId);
    if (p) { p.forcedName = false; p.forcedAvatar = false; }
  }

  setHost(playerId) {
    const p = this.getPlayer(playerId);
    if (!p || p.isBot) return false;
    this.hostId = playerId;
    this.systemMessage(`${p.name} is now the host. 👑`);
    this.pushState();
    return true;
  }

  setLocked(locked) {
    this.locked = Boolean(locked);
    this.systemMessage(this.locked ? '🔒 The room was locked.' : '🔓 The room was unlocked.');
    this.pushState();
  }

  /** Start/stop regardless of who is host. */
  forceStart() {
    const was = this.hostId;
    if (this.status === 'results') this.backToLobby();
    if (this.status !== 'lobby') return false;
    this.hostId = this.hostId || this.humans[0]?.id;
    const host = this.hostId;
    clearTimeout(this._countdownTimer);
    this.countdown = null;
    this.startGame(host, { now: true });
    this.hostId = was || host;
    return this.status === 'playing';
  }

  forceEnd() {
    if (this.status !== 'playing' || !this.game) return false;
    this.systemMessage('A staff member ended the round.');
    this._teardownGame();
    this.status = 'lobby';
    this.pushState();
    return true;
  }

  close(reason = 'This room was closed by staff.') {
    for (const p of this.humans) this.sendTo(p.id, 'room:kicked', { reason });
    for (const p of [...this.humans]) {
      const s = p.socketId && this.io.sockets.sockets.get(p.socketId);
      if (s) { s.leave(this.channel); s.data.roomCode = null; }
    }
    this.destroy();
  }

  // ------------------------------------------------------------ snapshots

  snapshot() {
    return {
      code: this.code,
      name: this.name,
      isPublic: this.isPublic,
      maxPlayers: this.maxPlayers,
      hostId: this.hostId,
      gameId: this.gameId,
      settings: this.settings,
      status: this.status,
      countdown: this.countdown ? { msLeft: Math.max(0, this.countdown.endsAt - Date.now()), preview: this.countdown.preview } : null,
      locked: this.locked,
      results: this.results,
      roundsPlayed: this.roundsPlayed,
      participantIds: this.game ? this.game.participantIds : [],
      players: this.players.map((p) => ({
        id: p.id,
        name: p.name,
        avatar: p.avatar,
        color: p.color,
        isBot: p.isBot,
        botDifficulty: p.botDifficulty,
        connected: p.connected,
        verified: Boolean(p.verified),
        staff: Boolean(p.staff && !p.incognito),
      })),
    };
  }

  publicInfo() {
    const meta = this.meta;
    return {
      code: this.code,
      name: this.name,
      gameId: this.gameId,
      gameName: meta.name,
      gameIcon: meta.icon,
      joinInProgress: Boolean(meta.joinInProgress),
      status: this.status,
      playerCount: this.players.length,
      maxPlayers: this.maxPlayers,
      host: this.getPlayer(this.hostId)?.name || '',
      avatars: this.players.slice(0, 6).map((p) => p.avatar),
      createdAt: this.createdAt,
    };
  }

  destroy() {
    clearTimeout(this._resultsTimer);
    clearTimeout(this._countdownTimer);
    for (const t of this._graceTimers.values()) clearTimeout(t);
    this._graceTimers.clear();
    this._teardownGame();
    this.manager.removeRoom(this.code);
  }
}

module.exports = Room;
