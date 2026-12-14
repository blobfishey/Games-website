'use strict';

const Room = require('./Room');
const Commands = require('./Commands');
const Accounts = require('./Accounts');
const Power = require('./Power');
const Helping = require('./Helping');
const { Lag } = require('./Lag');
const Season = require('./Season');
const { randomId, randomCode, cleanText, clamp, AVATARS, COLORS, pick } = require('./utils');

const LOBBY_CHANNEL = 'lobby';
const ACTION_RATE = { windowMs: 1000, max: 40 };

/**
 * Wires Socket.IO to rooms. Everything game-agnostic lives here and in Room;
 * games never touch sockets directly.
 */
class RoomManager {
  constructor({ io, registry, stats, wallet = null, auth, accounts = null, moderation, lanOrigin = null, network = {} }) {
    this.network = network;
    this.accounts = accounts;
    this.wallet = wallet;
    this.io = io;
    this.auth = auth;
    this.moderation = moderation;
    this.lanOrigin = lanOrigin;
    this.incognito = new Set(); // staff player ids hiding their 🛡️ badge
    this.autopilot = new Map(); // staff player id -> bot level that plays their turns
    this.absolute = null; // staff "Absolute": { code, staffId, by, byName } — everyone but staff is held in that room
    this.commands = new Commands(this);
    this.registry = registry;
    this.stats = stats;
    this.rooms = new Map();
    this._listTimer = null;
    this.helping = new Helping(this); // (helper computers: fast ones draw slow ones' 3D view and stream it)
    this.lag = new Lag(this); // (high ping: diagnostics, and fewer snapshots for a connection that can't keep up)
    this.season = new Season(); // (the site's season: winter's look, music, snow, presents and hat; a staff switch: core/Season.js)
    this.season.onChange((info) => io.emit('season', info));
    io.on('connection', (socket) => this._onConnection(socket));
  }

  // --------------------------------------------------------------- rooms

  createRoom({ gameId, name, isPublic, maxPlayers }) {
    if (!this.registry.has(gameId)) gameId = this.registry.defaultId();
    const meta = this.registry.get(gameId).meta;
    let code;
    do code = randomCode(4); while (this.rooms.has(code));
    const room = new Room({
      manager: this,
      code,
      name: cleanText(name, 40) || `${meta.name} room`,
      isPublic: isPublic !== false,
      maxPlayers: clamp(Number(maxPlayers) || meta.maxPlayers, Math.max(2, meta.minPlayers), meta.maxPlayers),
      gameId,
    });
    this.rooms.set(code, room);
    console.log(`  ➕ room ${code} created (${gameId})`);
    this.roomListChanged();
    return room;
  }

  getRoom(code) {
    return typeof code === 'string' ? this.rooms.get(code.toUpperCase()) : undefined;
  }

  removeRoom(code) {
    if (this.rooms.delete(code)) {
      console.log(`  ➖ room ${code} closed`);
      if (this.absolute && this.absolute.code === code) this.absoluteOff('the room closed');
      this.roomListChanged();
    }
  }

  // ------------------------------------------------------------ absolute
  // A staff toggle: while it's on, every non-staff player on the site is pulled into one room and can't leave it.
  // It ends when staff turn it off, the room closes, or the staff member who turned it on leaves that room (or the
  // site: their 30 s reconnect grace runs out). Staff are never held. Only staff ever see it: the people held get just
  // `room:home { code }` (where to be, no name, no reason), and nothing in their room's chat or state mentions it.

  /** The Absolute this socket is held by (null for staff, sockets with no profile, or when it's off). */
  heldBy(socket) {
    const a = this.absolute;
    return a && socket.data.profile && !socket.data.profile.staff ? a : null;
  }

  /** What staff are told (`staff:hold`): { code, name, by }, or null. */
  absoluteInfo() {
    const a = this.absolute;
    if (!a) return null;
    const room = this.rooms.get(a.code);
    return { code: a.code, name: room ? room.name : a.code, by: a.byName };
  }

  /** Where a held socket has to be (its room code), or null. */
  homeOf(socket) {
    const a = this.heldBy(socket);
    return a ? a.code : null;
  }

  setAbsolute(room, staff) {
    this.absolute = { code: room.code, staffId: staff.id, by: staff.by, byName: staff.name };
    this._pushAbsolute();
  }

  /** Free everyone. `reason` (when it ends by itself) goes in the staff log and staff's toast. */
  absoluteOff(reason = null) {
    const a = this.absolute;
    if (!a) return false;
    this.absolute = null;
    if (reason) this.moderation.record(a.by, `Absolute off in ${a.code} (${reason})`);
    this._pushAbsolute(reason);
    return true;
  }

  _pushAbsolute(reason = null) {
    for (const s of this.io.sockets.sockets.values()) {
      if (!s.data.profile) continue;
      if (s.data.profile.staff) s.emit('staff:hold', { hold: this.absoluteInfo(), reason });
      else s.emit('room:home', { code: this.homeOf(s) });
    }
    this.io.to('staff').emit('staff:dirty');
  }

  publicRooms() {
    return [...this.rooms.values()]
      .filter((r) => r.isPublic && r.humans.some((h) => h.connected))
      .map((r) => r.publicInfo())
      .sort((a, b) => (a.status === 'lobby' ? -1 : 1) - (b.status === 'lobby' ? -1 : 1) || b.playerCount - a.playerCount);
  }

  /** Debounced push of the public room list to everyone on the home page. */
  roomListChanged() {
    if (this._listTimer) return;
    this._listTimer = setTimeout(() => {
      this._listTimer = null;
      this.io.to(LOBBY_CHANNEL).emit('rooms:list', this.publicRooms());
      this.io.emit('server:stats', this.serverStats());
      this.io.to('staff').emit('staff:dirty');
    }, 150);
  }

  /** How people can reach this server (the Wi-Fi name, and the internet link while it's on). */
  publicNetwork() {
    const n = this.network || {};
    return {
      shortUrl: n.shortUrl || null, mdnsOrigin: n.mdnsOrigin || null, port80: Boolean(n.port80),
      lanOrigin: this.lanOrigin || null, publicOrigin: n.publicOrigin || null, tunnelProvider: (n.tunnel && n.tunnel.provider) || null,
    };
  }

  serverStats() {
    let playing = 0;
    for (const r of this.rooms.values()) if (r.status === 'playing') playing += r.players.length;
    return { online: this.io.engine.clientsCount, rooms: this.rooms.size, playing };
  }

  // ------------------------------------------------------------- sockets

  /** Every live socket currently identified as `playerId` (a player may have several tabs). */
  socketsFor(playerId) {
    return [...this.io.sockets.sockets.values()].filter((s) => s.data.playerId === playerId);
  }

  /** Build the room-facing profile for a socket, applying its sign-in (if any). */
  _effectiveProfile(socket, base) {
    const user = socket.data.auth || null;
    const profile = { ...base };
    if (user && user.kind === 'google') profile.id = this.auth.playerIdFor(user);
    // signed in to an account: its id and its username (also when Google brings them to an account made with it)
    const acct = this.accounts && (this.accounts.current(socket) || this.accounts.get(profile.id));
    if (acct) { profile.id = acct.id; profile.name = acct.username; profile.account = acct.username; }
    profile.verified = Boolean(user && user.kind === 'google');
    profile.email = user && user.email ? user.email : null;
    profile.staff = this.auth.isStaff(user);
    profile.incognito = profile.staff && this.incognito.has(profile.id);
    // (staff renamed them: that's their name, whatever their browser sends, till staff give them their own back)
    const named = !acct && this.wallet && this.wallet.staffName(profile.id);
    if (named) { profile.name = named; profile.named = true; }
    return profile;
  }

  /** Re-apply identity to a socket (after sign-in/out or staff changes) and refresh its room. */
  refreshProfile(socket) {
    if (!socket.data.baseProfile) return null;
    const profile = this._effectiveProfile(socket, socket.data.baseProfile);
    const oldId = socket.data.playerId;
    // (the staffer holding Absolute signed in to an account: still them, so it stays on)
    if (this.absolute && oldId && this.absolute.staffId === oldId && profile.staff) this.absolute.staffId = profile.id;
    if (oldId && oldId !== profile.id) this._leaveCurrent(socket);
    socket.data.profile = profile;
    if (this.absolute && this.absolute.staffId === profile.id && !profile.staff) this.absoluteOff('they are no longer staff');
    socket.data.playerId = profile.id;
    if (profile.staff) socket.join('staff');
    else socket.leave('staff');
    const room = this._currentRoom(socket);
    if (room) room.updateProfile(profile.id, profile);
    return profile;
  }

  _sanitizeProfile(raw) {
    const p = raw && typeof raw === 'object' ? raw : {};
    // "g_" ids are reserved for Google accounts, "u_" for username accounts and "bot_" for bots.
    const id = typeof p.id === 'string' && /^[a-zA-Z0-9_-]{12,64}$/.test(p.id) && !/^(g_|u_|bot_)/.test(p.id) ? p.id : null;
    return {
      id,
      name: cleanText(p.name, 20) || `Player${Math.floor(Math.random() * 900 + 100)}`,
      avatar: AVATARS.includes(p.avatar) ? p.avatar : pick(AVATARS),
      color: typeof p.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(p.color) ? p.color : pick(COLORS),
    };
  }

  _currentRoom(socket) {
    return socket.data.roomCode ? this.rooms.get(socket.data.roomCode) : null;
  }

  /** Flood protection. A game can allow more actions per second with meta.actionRate (e.g. a 3D world). */
  _rateLimited(socket, max = ACTION_RATE.max) {
    const now = Date.now();
    const rl = (socket.data.rl ||= { start: now, count: 0 });
    if (now - rl.start > ACTION_RATE.windowMs) {
      rl.start = now;
      rl.count = 0;
    }
    rl.count += 1;
    return rl.count > max;
  }

  _onConnection(socket) {
    const ack = (cb, value) => typeof cb === 'function' && cb(value);
    const requireProfile = (cb) => {
      if (!socket.data.profile) {
        ack(cb, { ok: false, error: 'Say hello first.' });
        return false;
      }
      return true;
    };
    const inRoom = (fn) => (...args) => {
      const room = this._currentRoom(socket);
      if (!room || !socket.data.profile) return;
      if (this._rateLimited(socket, (room.meta && room.meta.actionRate) || ACTION_RATE.max)) return;
      fn(room, socket.data.profile.id, ...args);
    };

    socket.emit('server:hello', {
      games: this.registry.list(),
      avatars: AVATARS,
      colors: COLORS,
      stats: this.serverStats(),
      lanOrigin: this.lanOrigin,
      network: this.publicNetwork(),
      auth: this.auth.publicConfig(),
      commands: Commands.catalog(this.registry),
      season: this.season.info(),
    });
    this.roomListChanged();

    // ---- sign-in (optional) ----
    const signedIn = (cb, user) => {
      socket.data.auth = user;
      const token = this.auth.issue(user);
      ack(cb, { ok: true, token, user: this.auth.publicUser(user) });
    };
    // (account: the account session, kept apart from Google/staff key so a staffer can be signed in to both)
    socket.on('auth:resume', async ({ token, account } = {}, cb) => {
      const user = token ? this.auth.resume(token) : null;
      socket.data.auth = user && user.kind !== 'account' ? user : null;
      // (cloud-linked: what the other server did to it first, e.g. a new password)
      if (this.cloud && account && this.accounts) {
        const t = this.auth.resume(account);
        if (t && t.kind === 'account' && this.accounts.get(t.aid)) await this.cloud.pull(t.aid);
      }
      const acct = account && this.accounts ? this.accounts.resume(account) : null;
      socket.data.account = acct ? { id: acct.id, pv: acct.pv || 1 } : null;
      ack(cb, {
        ok: Boolean(socket.data.auth),
        user: this.auth.publicUser(socket.data.auth),
        // (a fresh token each visit, so someone who keeps playing stays signed in)
        account: acct ? { name: acct.username, token: this.accounts.issue(acct) } : null,
      });
    });
    socket.on('auth:google', async ({ credential } = {}, cb) => {
      try {
        signedIn(cb, await this.auth.verifyGoogle(credential));
      } catch (err) {
        ack(cb, { ok: false, error: err.message || 'Google sign-in failed.' });
      }
    });
    socket.on('auth:staffKey', ({ key } = {}, cb) => {
      if (this._rateLimited(socket)) return ack(cb, { ok: false, error: 'Too many attempts.' });
      try {
        const user = this.auth.staffKeyLogin(key);
        this.moderation.record('Staff (key)', 'login', 'Signed in with the staff key');
        signedIn(cb, user);
      } catch (err) {
        ack(cb, { ok: false, error: err.message });
      }
    });
    socket.on('auth:logout', (_d, cb) => {
      socket.data.auth = null;
      ack(cb, { ok: true });
    });

    // ---- accounts: a username and a password (see Accounts.js) ----
    socket.on('account:create', async (d, cb) => ack(cb, await this._createAccount(socket, d || {}).catch((err) => ({ ok: false, error: err.message }))));
    socket.on('account:signin', async ({ username, password } = {}, cb) => {
      if (!this.accounts) return ack(cb, { ok: false, error: 'Accounts are off on this server.' });
      if (!socket.data.baseProfile) return ack(cb, { ok: false, error: 'Say hello first.' });
      // (cloud-linked: fetch it first, so an account made on the other server works here. Not while they're locked out,
      // and never more than a moment: the saved copy does otherwise)
      const reached = !this.cloud || this.accounts.lockedFor(String(username || ''), Accounts.ipOf(socket))
        || await this.cloud.pullName(cleanText(String(username || ''), 40));
      const res = await this.accounts.signIn(String(username || ''), password, Accounts.ipOf(socket));
      if (!res.ok) {
        const away = !reached && !res.locked && !this.accounts.byName(String(username || ''));
        return ack(cb, { ok: false, error: away ? 'Can\'t reach the shared accounts right now, and this computer doesn\'t have that one yet. Try again in a minute.' : res.error, locked: Boolean(res.locked) });
      }
      const a = res.account;
      socket.data.account = { id: a.id, pv: a.pv || 1 };
      console.log(`  🔑 ${a.username} signed in`);
      ack(cb, { ok: true, token: this.accounts.issue(a), account: { name: a.username } });
    });
    socket.on('account:signout', (_d, cb) => {
      socket.data.account = null;
      ack(cb, { ok: true });
    });

    socket.on('profile:set', (raw, cb) => {
      const base = this._sanitizeProfile(raw);
      if (!base.id) return ack(cb, { ok: false, error: 'Invalid profile id' });
      socket.data.baseProfile = base;
      const effective = this._effectiveProfile(socket, base);
      const ban = this.moderation.banFor(effective.id, effective.email, base.id);
      if (ban && !effective.staff) {
        this._leaveCurrent(socket);
        socket.data.profile = null;
        socket.data.playerId = effective.id;
        return ack(cb, { ok: false, banned: { reason: ban.reason, until: ban.until } });
      }
      const profile = this.refreshProfile(socket);
      if (this.wallet) this.wallet.entry(profile.id, profile.name);
      ack(cb, {
        ok: true,
        // (what this player may see: staff get the staff-only items, help and commands too)
        games: this.registry.list({ staff: profile.staff }),
        commands: Commands.catalog(this.registry, { staff: profile.staff }),
        profile: { id: profile.id, name: profile.name, avatar: profile.avatar, color: profile.color },
        named: Boolean(profile.named), // (staff gave them that name: their browser keeps it, and can't change it)
        account: profile.account ? { name: profile.account } : null, // (their username is their name)
        user: this.auth.publicUser(socket.data.auth),
        incognito: profile.incognito,
        wallet: this.wallet ? this.wallet.view(profile.id, profile.staff) : null,
        ...(profile.staff ? { hold: this.absoluteInfo() } : { home: this.homeOf(socket) }),
      });
      this.roomListChanged();
    });

    // this computer's power score (core/Power.js; public/js/core/power.js): kept with the connection, and by its room
    socket.on('power:set', (raw) => {
      const power = Power.clean(raw);
      if (!power) return;
      socket.data.power = power;
      const room = this._currentRoom(socket);
      if (room && socket.data.profile) room.setPower(socket.data.profile.id, power, socket.id);
      this.helping.powerChanged(socket);
    });
    this.lag.wire(socket); // (lag:slow, lag:ease, lag:ping, lag:report: core/Lag.js)
    this.helping.wire(socket); // (help:set, help:join, help:signal, help:report, help:computers…: core/Helping.js)

    // the ping shown in the top bar
    socket.on('net:ping', (_d, cb) => { if (typeof cb === 'function') cb(Date.now()); });

    socket.on('lobby:subscribe', () => {
      socket.join(LOBBY_CHANNEL);
      socket.emit('rooms:list', this.publicRooms());
    });
    socket.on('lobby:unsubscribe', () => socket.leave(LOBBY_CHANNEL));
    socket.on('room:list', (_data, cb) => ack(cb, { ok: true, rooms: this.publicRooms() }));

    socket.on('leaderboard:get', ({ gameId } = {}, cb) => {
      if (!this.registry.has(gameId)) return ack(cb, { ok: false });
      ack(cb, { ok: true, rows: this.stats.leaderboard(gameId) });
    });

    socket.on('room:create', (opts = {}, cb) => {
      if (!requireProfile(cb)) return;
      const held = this.heldBy(socket);
      if (held) return ack(cb, { ok: false, error: 'Not available right now.', home: held.code });
      this._leaveCurrent(socket);
      const room = this.createRoom(opts);
      const res = room.join(socket.data.profile, socket);
      if (res.ok) socket.data.roomCode = room.code;
      ack(cb, { ...res, code: room.code });
      // "Play solo": start immediately.
      if (res.ok && opts.autoStart) setTimeout(() => room.startGame(socket.data.profile.id), 300);
    });

    socket.on('room:join', ({ code } = {}, cb) => {
      if (!requireProfile(cb)) return;
      const held = this.heldBy(socket);
      if (held && String(code || '').toUpperCase() !== held.code) {
        return ack(cb, { ok: false, error: 'That room isn\'t available right now.', home: held.code });
      }
      const room = this.getRoom(code);
      if (!room) return ack(cb, { ok: false, error: `Room "${String(code || '').toUpperCase()}" doesn't exist (anymore).` });
      if (socket.data.roomCode && socket.data.roomCode !== room.code) this._leaveCurrent(socket);
      const force = socket.data.profile.staff || socket.data.summonedTo === room.code;
      socket.data.summonedTo = null;
      const res = room.join(socket.data.profile, socket, { force });
      if (res.ok) socket.data.roomCode = room.code;
      ack(cb, { ...res, code: room.code });
    });

    // the home page's "Rejoin your game": is that room still there for them, and is their place in its round?
    socket.on('room:canRejoin', ({ code } = {}, cb) => {
      if (!requireProfile(cb)) return;
      const room = this.getRoom(code);
      if (!room) return ack(cb, { ok: false });
      const id = socket.data.profile.id;
      const playing = room.status === 'playing';
      const round = Boolean(playing && room.game && room.game.canRejoin && room.game.canRejoin(id));
      ack(cb, { ok: Boolean(room.getPlayer(id)) || round || !room.locked, code: room.code, name: room.name, playing, round });
    });

    // (held by Absolute: leaving its room does nothing; the browser goes straight back)
    socket.on('room:leave', () => {
      const held = this.heldBy(socket);
      if (!held || socket.data.roomCode !== held.code) this._leaveCurrent(socket);
    });

    socket.on('room:chat', inRoom((room, pid, text) => room.chatMessage(pid, text)));
    socket.on('room:settings', inRoom((room, pid, s) => room.updateSettings(pid, s)));
    socket.on('room:resetSettings', inRoom((room, pid) => room.resetSettings(pid)));
    socket.on('room:options', inRoom((room, pid, o) => room.updateRoomOptions(pid, o || {})));
    socket.on('room:setGame', inRoom((room, pid, gameId) => room.setGame(pid, gameId)));
    socket.on('room:start', inRoom((room, pid) => room.startGame(pid)));
    socket.on('room:cancelStart', inRoom((room, pid) => room.cancelStart(pid)));
    socket.on('room:stop', inRoom((room, pid) => room.stopGame(pid)));
    socket.on('room:backToLobby', inRoom((room, pid) => room.backToLobby(pid)));
    socket.on('room:kick', inRoom((room, pid, target) => room.kick(pid, target)));
    socket.on('room:transferHost', inRoom((room, pid, target) => room.transferHost(pid, target)));
    socket.on('room:addBot', inRoom((room, pid, difficulty) => room.addBot(pid, difficulty)));
    socket.on('game:action', inRoom((room, pid, msg) => {
      if (!msg || typeof msg !== 'object') return;
      room.handleGameAction(pid, msg.type, msg.payload);
    }));

    socket.on('disconnect', () => {
      const room = this._currentRoom(socket);
      if (room && socket.data.profile) {
        const p = room.getPlayer(socket.data.profile.id);
        if (p && p.socketId === socket.id) room.handleDisconnect(p.id);
      }
      this.roomListChanged();
    });
  }

  /**
   * Make an account with what this browser has now: its money, unlocks, stats (and a mute) move into the account,
   * which gets an id of its own (`u_…`: a browser id can be copied, an account's can't be used without the
   * password). Made while signed in with Google: the account is that Google id, so both sign-ins lead to it.
   * A staff-given name stays: it becomes the username.
   */
  async _createAccount(socket, { username, password }) {
    const A = this.accounts;
    if (!A) throw new Error('Accounts are off on this server.');
    const base = socket.data.baseProfile;
    if (!base) throw new Error('Say hello first.');
    if (A.current(socket)) throw new Error('Sign out first.');
    const was = this._effectiveProfile(socket, base);
    if (A.get(was.id)) throw new Error(`You already have an account: ${A.get(was.id).username}.`);
    if (!was.staff && this.moderation.banFor(was.id, was.email, base.id)) throw new Error('You can\'t make an account right now.');
    const name = A.cleanName(was.named ? was.name : username);
    A.checkPassword(password);
    if (A.taken(name)) throw new Error(was.named ? `Your name "${name}" is already someone's username: ask a staff member.` : 'That username is taken.');
    if (!A.mayCreate(Accounts.ipOf(socket))) throw new Error('Too many new accounts from here. Try again later.');
    const user = socket.data.auth;
    const google = user && user.kind === 'google' && was.id === this.auth.playerIdFor(user);
    const id = google ? was.id : `u_${randomId(12)}`;
    // (cloud-linked: the username is claimed in the database, so no two servers give it out; if it can't be reached,
    // that's settled at the next sync)
    if (this.cloud) {
      if (google) { await this.cloud.pull(id); if (A.get(id)) throw new Error(`You already have an account: ${A.get(id).username}.`); }
      if (await this.cloud.claimName(name, id) === 'taken') throw new Error(was.named ? `Your name "${name}" is already someone's username: ask a staff member.` : 'That username is taken.');
    }
    const a = await A.create({ id, username: name, password, google: google ? user.sub : null });
    if (id !== was.id) {
      if (this.wallet) this.wallet.moveTo(was.id, id);
      if (this.stats) this.stats.moveTo(was.id, id);
      if (this.parkour) this.parkour.moveTo(was.id, id);
      this.moderation.moveMute(was.id, id);
    }
    // (the staff name is the username now; the name they had before it is what staff's "restore" gives back)
    const e = this.wallet && this.wallet.data.players[id];
    if (e && e.staffName) {
      if (e.ownName && e.ownName !== name) { a.ownName = e.ownName; A.save(); }
      delete e.staffName; delete e.ownName;
      this.wallet.saveNow();
    }
    if (this.stats) this.stats.rename(id, name);
    // (cloud-linked: up straight away, so they can sign in on the other server at once)
    if (this.cloud) await this.cloud.pull(id);
    socket.data.account = { id, pv: a.pv };
    console.log(`  🔑 account made: ${name}`);
    return { ok: true, token: A.issue(a), account: { name } };
  }

  _leaveCurrent(socket) {
    const room = this._currentRoom(socket);
    socket.data.roomCode = null;
    if (room && socket.data.profile) room.removePlayer(socket.data.profile.id, 'left');
  }
}

module.exports = RoomManager;
