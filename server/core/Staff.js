'use strict';

const crypto = require('crypto');
const { cleanText, clamp, applySettingsSchema, AVATARS } = require('./utils');
const Season = require('./Season');
const ViewStaff = require('./ViewStaff');

const FX_TYPES = new Set([
  'confetti', 'boom', 'shake', 'flip', 'spin', 'rainbow', 'invert', 'drunk', 'tiny', 'comic',
  'emojiRain', 'sound', 'banner', 'disco', 'earthquake',
]);
const SOUNDS = new Set(['boom', 'win', 'lose', 'airhorn', 'heart', 'wrong', 'correct', 'fart', 'drumroll']);
const DEV_EVENTS = new Set(['staff:lagReports', 'staff:gameCommand']);
const DEV_ROOM_ACTIONS = new Set(['helpRoom', 'helpPick', 'helpPrefer', 'helpLoad', 'helpTrust', 'helpStop', 'helpTab']);
const OPEN_SETTINGS = new Set(['autopilot']);

function needsDeveloper(event, data) {
  if (DEV_EVENTS.has(event)) return true;
  if (event === 'staff:room') return DEV_ROOM_ACTIONS.has(data.action);
  if (event === 'staff:settings') return !OPEN_SETTINGS.has(data.action);
  return false;
}

class Staff {
  constructor({ io, manager, auth, moderation, registry, stats, tunnel = null }) {
    Object.assign(this, { io, manager, auth, moderation, registry, stats, tunnel });
    this.view = new ViewStaff(this);
    io.on('connection', (socket) => this._wire(socket));
  }

  staffName(socket) {
    const user = socket.data.auth;
    const name = socket.data.profile ? socket.data.profile.name : 'Staff';
    return user && user.email ? `${name} <${user.email}>` : `${name} (staff key)`;
  }

  findPlayerRoom(playerId) {
    for (const room of this.manager.rooms.values()) if (room.getPlayer(playerId)) return room;
    return null;
  }

  emitToPlayer(playerId, event, data) {
    for (const s of this.manager.socketsFor(playerId)) s.emit(event, data);
  }

  overview(viewOnly = false) {
    const rooms = [...this.manager.rooms.values()].map((r) => ({
      ...r.snapshot(),
      absolute: r.absolute,
      results: undefined,
      createdAt: r.createdAt,
      gameName: r.meta.name,
      gameIcon: r.meta.icon,
      summary: r.game ? safe(() => r.game.staffSummary(), []) : safe(() => { const G = this.registry.get(r.gameId); return G && typeof G.lobbySummary === 'function' ? G.lobbySummary(r) : []; }, []),
      tampered: Boolean(r.game && r.game.tampered),
      outIds: r.game && typeof r.game.staffOutIds === 'function' ? safe(() => r.game.staffOutIds(), null) : null,
      chat: r.chat.slice(-12).map((m) => ({ name: m.name, text: m.text, system: m.system, ts: m.ts })),
      players: r.players.map((p) => ({
        id: p.id, name: p.name, avatar: p.avatar, color: p.color, isBot: p.isBot, connected: p.connected,
        staff: viewOnly ? p.staffView : p.staff, verified: p.verified, botDifficulty: p.botDifficulty,
        power: p.power || null,
        account: (!p.isBot && this.manager.accounts && (this.manager.accounts.get(p.id) || {}).username) || null,
      })),
    }));

    const online = new Map();
    for (const s of this.io.sockets.sockets.values()) {
      const id = s.data.playerId;
      if (!id) continue;
      const prof = s.data.profile || s.data.baseProfile || {};
      const entry = online.get(id) || {
        id, name: prof.name, avatar: prof.avatar, color: prof.color,
        email: s.data.auth && s.data.auth.email, verified: Boolean(prof.verified), staff: Boolean(viewOnly ? prof.staffView : prof.staff),
        account: prof.account || null,
        tabs: 0, room: null, banned: !s.data.profile,
      };
      entry.tabs += 1;
      if (s.data.roomCode) {
        const r = this.manager.rooms.get(s.data.roomCode);
        if (r) entry.room = { code: r.code, name: r.name, status: r.status };
      }
      entry.mutedUntil = this.moderation.mutedUntil(id) || null;
      online.set(id, entry);
    }

    return {
      stats: this.manager.serverStats(),
      absolute: this.manager.absolute && { code: this.manager.absolute.code, by: this.manager.absolute.byName },
      rooms,
      players: [...online.values()],
      bans: this.moderation.activeBans(),
      mutes: this.moderation.activeMutes(),
      log: this.moderation.log.slice(-80).reverse().map(({ blocked, ...e }) => (blocked && !viewOnly ? { ...e, action: `⛔ Blocked (view-only): ${e.action}` } : e)),
    };
  }

  roomAction(socket, code, action, params = {}) {
    const room = this.manager.getRoom(code);
    if (!room) throw new Error('Room not found.');
    const me = socket.data.playerId;
    switch (action) {
      case 'lock': room.setLocked(true); return `Locked ${room.code}`;
      case 'unlock': room.setLocked(false); return `Unlocked ${room.code}`;
      case 'close': room.close(cleanText(params.reason, 120) || 'This room was closed by staff.'); return `Closed ${code}`;
      case 'forceStart':
        if (!room.forceStart()) throw new Error('Could not start (not enough players?).');
        return `Force-started ${room.code}`;
      case 'forceEnd':
        if (!room.forceEnd()) throw new Error('No round in progress.');
        return `Ended the round in ${room.code}`;
      case 'backToLobby': room.backToLobby(); return 'Back to lobby';
      case 'noRewards': {
        if (!room.game) throw new Error('No round in progress.');
        room.game.setNoRewards(Boolean(params.value));
        return `${room.game.tampered ? 'No rewards' : 'Rewards back on'} for this round in ${room.code}`;
      }
      case 'say': {
        const text = cleanText(params.text, 300);
        if (!text) throw new Error('Say something!');
        room.staffSay(text);
        return `Said in ${room.code}: "${text}"`;
      }
      case 'addBot': {
        const host = room.hostId;
        if (!room.meta.supportsBots) throw new Error('This game has no bots.');
        const before = room.maxPlayers;
        room.maxPlayers = Math.max(room.maxPlayers, room.players.length + 1);
        room.hostId = host || room.humans[0]?.id;
        room.addBot(room.hostId, params.difficulty, { allowHacker: true });
        room.maxPlayers = Math.max(before, room.players.length);
        return `Added a ${params.difficulty || 'normal'} bot to ${room.code}`;
      }
      case 'takeHost':
        if (!room.getPlayer(me)) throw new Error('Join the room first.');
        room.setHost(me);
        return `Took host in ${room.code}`;
      case 'setPublic': room.isPublic = Boolean(params.value); room.pushState(); return `${room.code} is now ${room.isPublic ? 'public' : 'private'}`;
      case 'setMax': {
        room.maxPlayers = clamp(Number(params.value) || room.maxPlayers, Math.max(1, room.players.length), 64);
        room.pushState();
        return `Max players in ${room.code} → ${room.maxPlayers}`;
      }
      case 'rename': {
        const name = cleanText(params.name, 40);
        if (!name) throw new Error('Name required.');
        room.name = name;
        room.pushState();
        return `Renamed room ${room.code} → ${name}`;
      }
      case 'settings': {
        const incoming = params.settings || {};
        const next = applySettingsSchema(room.meta.settings, incoming, room.settings, { unbounded: true });
        room.settingsByGame[room.gameId] = next;
        if (room.game) {
          const changed = Object.fromEntries(Object.keys(incoming).filter((k) => k in next).map((k) => [k, next[k]]));
          room.game.onSettingsChanged(changed);
          room.game.markTampered();
        }
        room.pushState();
        return `Settings in ${room.code}: ${Object.keys(incoming).map((k) => `${k}=${next[k]}`).join(', ')}`;
      }
      case 'absolute': {
        if (!params.on) {
          if (!this.manager.absolute) throw new Error('Absolute is already off.');
          const was = this.manager.absolute.code;
          this.manager.absoluteOff();
          return `Absolute off (was holding everyone in ${was})`;
        }
        const p = room.getPlayer(me);
        if (!p || !p.connected) throw new Error('Join the room first: Absolute is turned on from inside it.');
        this.manager.setAbsolute(room, { id: me, name: p.name, by: this.staffName(socket) });
        return `Absolute on: holding everyone in ${room.code} ("${room.name}")`;
      }
      case 'helpRoom': {
        room.helpOff = !params.on;
        this.manager.helping.pass(room);
        this.manager.helping.changed(room);
        return `Helper computers ${params.on ? 'on' : 'off'} in ${room.code}`;
      }
      case 'helpPick': {
        const { c, names } = this.manager.helping.pick(room, params.computer, params.players);
        return names.length ? `Picked ${c.name} to carry ${names.join(', ')} in ${room.code}` : `Dropped the picks for ${c.name} in ${room.code}`;
      }
      case 'helpPrefer': {
        const c = this.manager.helping.setFlag(room, params.computer, 'prefer', params.value);
        return `${params.value ? 'Prefer' : 'Stopped preferring'} ${c.name} as a helper (${room.code})`;
      }
      case 'helpLoad': {
        const auto = params.value == null || params.value === '';
        const c = this.manager.helping.setFlag(room, params.computer, 'load', auto ? null : params.value);
        const n = this.manager.helping.flag(c.s).load;
        return auto ? `${c.name} carries as many as its power allows (${room.code})` : `${c.name} may carry ${n} player${n === 1 ? '' : 's'} (${room.code})`;
      }
      case 'helpTrust': {
        const c = this.manager.helping.setFlag(room, params.computer, 'trusted', params.value);
        return `${params.value ? 'Trusted' : 'Untrusted'} ${c.name} (helping across sides) in ${room.code}`;
      }
      case 'helpStop': {
        const l = this.manager.helping.stopLink(room, params.link);
        return `Stopped ${l.helperName} drawing for ${l.helpedName} in ${room.code}`;
      }
      case 'helpTab': {
        const { c, target, names } = this.manager.helping.sendTab(room, params.computer, String(params.code || '').toUpperCase(), params.players);
        return `Sent ${c.name} to ${target.code} to carry ${names.length ? names.join(', ') : 'nobody yet'}`;
      }
      case 'summonEveryone': {
        let n = 0;
        for (const s of this.io.sockets.sockets.values()) {
          if (!s.data.profile || s.data.roomCode === room.code) continue;
          s.data.summonedTo = room.code;
          s.emit('nav:force', { path: `/room/${room.code}`, reason: `📣 Everyone has been summoned to "${room.name}"!` });
          n += 1;
        }
        return `Summoned ${n} player(s) to ${room.code}`;
      }
      default:
        throw new Error(`Unknown room action "${action}"`);
    }
  }

  playerAction(socket, playerId, action, params = {}) {
    if (typeof playerId !== 'string') throw new Error('Pick a player.');
    const room = this.findPlayerRoom(playerId);
    const p = room && room.getPlayer(playerId);
    const sockets = this.manager.socketsFor(playerId);
    const name = (p && p.name) || (sockets[0] && sockets[0].data.baseProfile && sockets[0].data.baseProfile.name) || playerId;

    switch (action) {
      case 'kick':
      case 'sendHome': {
        if (!room) throw new Error(`${name} is not in a room.`);
        const reason = action === 'kick' ? (cleanText(params.reason, 120) || 'You were removed by staff.') : '🏠 Staff sent you back to the lobby.';
        if (!p.isBot) room.sendTo(playerId, 'room:kicked', { reason });
        room.removePlayer(playerId, p.isBot ? 'was removed' : 'was removed by staff');
        return `${action === 'kick' ? 'Kicked' : 'Sent home'} ${name}`;
      }
      case 'ban': {
        if (p && p.isBot) {
          room.removePlayer(playerId, 'was removed');
          return `Removed bot ${name}`;
        }
        const minutes = clamp(Number(params.minutes) || 0, 0, 60 * 24 * 365);
        const email = sockets[0] && sockets[0].data.auth && sockets[0].data.auth.email;
        if (sockets.some((s) => s.data.profile && s.data.profile.staff)) throw new Error('You cannot ban staff.');
        const alts = sockets.map((s) => s.data.baseProfile && s.data.baseProfile.id).filter(Boolean);
        const rec = this.moderation.ban({
          playerId, email, name, minutes, reason: cleanText(params.reason, 160), by: this.staffName(socket), alts,
        });
        if (room) room.removePlayer(playerId, 'was banned');
        for (const s of sockets) {
          s.emit('banned', { reason: rec.reason, until: rec.until });
          s.data.profile = null;
          s.data.roomCode = null;
        }
        return `Banned ${name} ${minutes ? `for ${minutes} min` : 'permanently'}`;
      }
      case 'unban': this.moderation.unban(playerId); return `Unbanned ${name}`;
      case 'mute': {
        const minutes = clamp(Number(params.minutes) || 5, 1, 24 * 60);
        this.moderation.mute(playerId, minutes);
        this.emitToPlayer(playerId, 'toast', { type: 'warn', text: `🔇 A staff member muted your chat for ${minutes} min.` });
        return `Muted ${name} for ${minutes} min`;
      }
      case 'unmute':
        this.moderation.unmute(playerId);
        this.emitToPlayer(playerId, 'toast', { type: 'success', text: '🔊 You can chat again.' });
        return `Unmuted ${name}`;
      case 'rename': {
        if (!room) throw new Error(`${name} is not in a room.`);
        const acct = !p.isBot && this.manager.accounts && this.manager.accounts.get(playerId);
        if (acct) {
          const was = acct.username;
          const a = this.manager.accounts.rename(playerId, params.name);
          room.forceRename(playerId, a.username);
          this.accountRenamed(playerId, a.username);
          return `Renamed ${name} → ${a.username} (username, was ${was})`;
        }
        if (!room.forceRename(playerId, params.name)) throw new Error('Invalid name.');
        const given = cleanText(params.name, 20);
        if (!p.isBot) {
          const own = sockets[0] && sockets[0].data.baseProfile ? sockets[0].data.baseProfile.name : null;
          if (this.manager.wallet) this.manager.wallet.setStaffName(playerId, given, own);
          if (this.manager.stats) this.manager.stats.rename(playerId, given);
          for (const s of sockets) this.manager.refreshProfile(s);
          this.emitToPlayer(playerId, 'profile:named', { name: given });
        }
        return `Renamed ${name} → ${room.getPlayer(playerId).name}`;
      }
      case 'avatar': {
        if (!room) throw new Error(`${name} is not in a room.`);
        const av = typeof params.avatar === 'string' && [...params.avatar].length <= 4 && params.avatar.trim() ? params.avatar.trim() : null;
        if (!av) throw new Error('Pick an emoji.');
        room.forceAvatar(playerId, av);
        return `Changed ${name}'s avatar to ${av}`;
      }
      case 'unforce': {
        const acct = this.manager.accounts && this.manager.accounts.get(playerId);
        if (acct) {
          const back = this.manager.accounts.restoreName(playerId);
          if (room) room.clearForced(playerId);
          if (back) this.accountRenamed(playerId, back);
          return back ? `Gave ${name} their username ${back} back` : `${name} already has the username they chose`;
        }
        const own = this.manager.wallet ? this.manager.wallet.restoreName(playerId) : null;
        if (own) {
          for (const s of sockets) if (s.data.baseProfile) s.data.baseProfile.name = own;
          if (this.manager.stats) this.manager.stats.rename(playerId, own);
        }
        this.emitToPlayer(playerId, 'profile:named', { name: null, own });
        if (room) room.clearForced(playerId);
        for (const s of sockets) this.manager.refreshProfile(s);
        if (room && p && p.name !== name) room.pushState();
        return `Restored ${name}'s own name/avatar`;
      }
      case 'makeHost':
        if (!room || !room.setHost(playerId)) throw new Error('Cannot make them host.');
        return `Made ${name} host of ${room.code}`;
      case 'summon': {
        const target = this.manager.getRoom(params.code || socket.data.roomCode);
        if (!target) throw new Error('Pick a room to summon them to (or join one first).');
        if (!sockets.length) throw new Error(`${name} is not online.`);
        for (const s of sockets) {
          s.data.summonedTo = target.code;
          s.emit('nav:force', { path: `/room/${target.code}`, reason: `🪄 A staff member pulled you into "${target.name}"!` });
        }
        return `Summoned ${name} to ${target.code}`;
      }
      default:
        throw new Error(`Unknown player action "${action}"`);
    }
  }

  accountRenamed(id, name, reason = null) {
    if (this.stats) this.stats.rename(id, name);
    if (this.manager.wallet) { const e = this.manager.wallet.entry(id); if (e) { e.name = name; this.manager.wallet.save(); } }
    for (const s of this.manager.socketsFor(id)) this.manager.refreshProfile(s);
    const room = this.findPlayerRoom(id);
    if (room) { room.pushState(); if (room.game) room.game.sync(); }
    this.emitToPlayer(id, 'account:renamed', reason ? { name, reason } : { name });
  }

  signOutAccount(id, reason) {
    const a = this.manager.accounts.get(id);
    for (const s of this.io.sockets.sockets.values()) {
      if (!s.data.account || s.data.account.id !== id || (a && s.data.account.pv === a.pv)) continue;
      s.data.account = null;
      s.emit('account:signedOut', { reason });
      this.manager.refreshProfile(s);
    }
  }

  async accountAction(socket, action, params = {}) {
    const A = this.manager.accounts;
    if (!A) throw new Error('Accounts are off on this server.');
    if (action === 'search') return { log: null, accounts: A.search(params.q) };
    const a = A.get(params.id);
    if (!a) throw new Error('No such account.');
    switch (action) {
      case 'reset': {
        const typed = typeof params.password === 'string' && params.password !== '' ? params.password : null;
        const password = typed || Array.from({ length: 10 }, () => 'abcdefghjkmnpqrstuvwxyz23456789'[crypto.randomInt(31)]).join('');
        await A.setPassword(a.id, password);
        this.signOutAccount(a.id, 'A staff member reset your password. Sign in with the new one.');
        if (this.manager.cloud) await this.manager.cloud.pull(a.id);
        return { log: `Reset the password of ${a.username}`, message: `New password set for ${a.username}.`, password: typed ? null : password };
      }
      case 'rename': {
        const was = a.username;
        const room = this.findPlayerRoom(a.id);
        await this.checkCloudName(a.id, params.name);
        A.rename(a.id, params.name);
        if (room) room.forceRename(a.id, a.username);
        this.accountRenamed(a.id, a.username);
        if (this.manager.cloud) await this.manager.cloud.pull(a.id);
        return { log: `Renamed ${was} → ${a.username} (username)`, message: `${was} is now ${a.username}.` };
      }
      default:
        throw new Error('Unknown account action.');
    }
  }

  fx(socket, target = {}, raw = {}) {
    const plan = this.fxPlan(target, raw);
    plan.send();
    return plan.message;
  }

  fxPlan(target = {}, raw = {}) {
    if (!FX_TYPES.has(raw.type)) throw new Error('Unknown effect.');
    const fx = { type: raw.type, duration: clamp(Number(raw.duration) || 10, 1, 60) };
    if (raw.type === 'emojiRain') fx.emoji = typeof raw.emoji === 'string' && [...raw.emoji].length <= 4 ? raw.emoji : '🎉';
    if (raw.type === 'sound') {
      if (!SOUNDS.has(raw.sound)) throw new Error('Unknown sound.');
      fx.sound = raw.sound;
    }
    if (raw.type === 'banner') {
      fx.text = cleanText(raw.text, 160);
      if (!fx.text) throw new Error('Banner text required.');
      fx.style = ['info', 'party', 'alert'].includes(raw.style) ? raw.style : 'info';
    }

    let label; let send; let reaches;
    if (target.kind === 'all') {
      send = () => this.io.emit('fx', fx);
      reaches = () => true;
      label = 'everyone';
    } else if (target.kind === 'room') {
      const room = this.manager.getRoom(target.code);
      if (!room) throw new Error('Room not found.');
      send = () => room.broadcast('fx', fx);
      reaches = (s) => s.data.roomCode === room.code;
      label = `room ${room.code}`;
    } else if (target.kind === 'player') {
      const sockets = this.manager.socketsFor(target.playerId);
      if (!sockets.length) throw new Error('That player is offline.');
      send = () => sockets.forEach((s) => s.emit('fx', fx));
      reaches = (s) => s.data.playerId === target.playerId;
      label = (sockets[0].data.profile || sockets[0].data.baseProfile || {}).name || target.playerId;
    } else {
      throw new Error('Pick a target.');
    }
    return { fx, send, reaches, message: `FX ${fx.type}${fx.sound ? `:${fx.sound}` : ''}${fx.emoji ? ` ${fx.emoji}` : ''}${fx.text ? ` "${fx.text}"` : ''} → ${label}` };
  }

  gameAction(socket, code, actionId, params = {}) {
    const room = this.manager.getRoom(code);
    if (!room) throw new Error('Room not found.');
    const staff = { id: socket.data.playerId, name: socket.data.profile.name };
    let res;
    if (room.game) res = room.game.onStaffAction(staff, actionId, params || {}) || {};
    else {
      const G = this.registry.get(room.gameId);
      const action = G && (G.meta.staffActions || []).find((a) => a.id === actionId);
      if (!action || !action.lobby || typeof G.onLobbyStaffAction !== 'function') throw new Error('No round in progress in that room.');
      res = G.onLobbyStaffAction(room, staff, actionId, params || {}) || {};
    }
    if (!res.ok) throw new Error(res.message || 'Action failed.');
    room.manager.roomListChanged();
    return { log: `${room.meta.name} ${actionId} in ${room.code}${res.message ? ` — ${res.message}` : ''}`, message: res.message };
  }

  async checkCloudName(id, raw) {
    const cloud = this.manager.cloud;
    if (!cloud) return;
    const name = this.manager.accounts.cleanName(raw);
    if (await cloud.claimName(name, id) === 'taken') throw new Error(`The username "${name}" is taken.`);
  }

  async gameCommand(socket, gameId, cmd, params) {
    const G = this.registry.get(gameId);
    if (!G || typeof G.onStaffCommand !== 'function') throw new Error('This game has no staff tools.');
    const pid = params && params.playerId;
    if (this.manager.cloud && this.manager.accounts && this.manager.accounts.get(pid)) await this.manager.cloud.pull(pid);
    return G.onStaffCommand(cmd, params || {}, { wallet: this.manager.wallet, manager: this.manager, staff: this.staffName(socket) });
  }

  settingsAction(socket, action, params = {}) {
    switch (action) {
      case 'addStaff':
        this.auth.addStaff(params.email);
        this.refreshAll();
        return { log: `Added staff ${params.email}` };
      case 'removeStaff':
        this.auth.removeStaff(params.email);
        this.refreshAll();
        return { log: `Removed staff ${params.email}` };
      case 'regenKey': {
        const key = this.auth.regenerateStaffKey();
        this.refreshAll();
        return { log: 'Regenerated the staff key (key-based staff sessions signed out)', key };
      }
      case 'showKey':
        if (this.auth.staffKeyHashed) throw new Error('This server only has a hash of the staff key, so it can\'t be shown.');
        return { log: 'Viewed the staff key', key: this.auth.staffKey };
      case 'autopilot': {
        const id = socket.data.playerId;
        const level = ['easy', 'normal', 'hard', 'godlike', 'hacker'].includes(params.level) ? params.level : null;
        if (level) this.manager.autopilot.set(id, level);
        else this.manager.autopilot.delete(id);
        const room = this.findPlayerRoom(id);
        if (room && room.game) {
          room.game.onAutopilotChanged(id);
          if (level) room.game.markTampered();
        }
        return { log: `Autopilot ${level || 'off'}`, level, message: level ? `🤖 Autopilot on (${level})` : 'Autopilot off' };
      }
      case 'incognito': {
        const id = socket.data.playerId;
        if (params.value) this.manager.incognito.add(id); else this.manager.incognito.delete(id);
        for (const s of this.manager.socketsFor(id)) this.manager.refreshProfile(s);
        return { log: `Incognito ${params.value ? 'on' : 'off'}` };
      }
      case 'devGear': {
        const id = socket.data.playerId;
        const wallet = this.manager.wallet;
        if (!wallet) throw new Error('No wallet here.');
        wallet.setGear(id, Boolean(params.value));
        wallet.push(id);
        return { log: `Dev mode ${params.value ? 'on' : 'off'}` };
      }
      case 'resetLeaderboard': {
        if (!this.registry.has(params.gameId)) throw new Error('Unknown game.');
        const backup = this.stats.reset(params.gameId);
        return { log: `Reset the ${params.gameId} leaderboard (backup: ${backup})` };
      }
      case 'tunnel': {
        if (!this.tunnel) throw new Error('No internet link on this server.');
        if (params.on) this.tunnel.start(); else this.tunnel.stop();
        return { log: `Internet link ${params.on ? 'on' : 'off'}`, tunnel: this.tunnel.info() };
      }
      case 'season': {
        const S = this.manager.season;
        const id = params.on ? (Season.SEASONS[params.id] ? params.id : Season.DEFAULT) : null;
        const was = S.active();
        S.set(id, this.staffName(socket));
        const name = (x) => (x ? `${Season.SEASONS[x].icon} ${Season.SEASONS[x].name}` : 'off');
        return { log: was === S.active() ? null : `Season: ${name(was)} → ${name(S.active())}`, season: S.info() };
      }
      case 'parkour': {
        const P = this.manager.parkour;
        if (!P) throw new Error('Parkour practice isn\'t running on this server.');
        const out = P.staff(params.op || 'get', params);
        return { log: out.log, parkour: out.info };
      }
      case 'tunnelStatus':
        return { log: null, tunnel: this.tunnel ? this.tunnel.info() : null };
      case 'hub':
        if (!this.manager.hub) throw new Error('The 3D lobby isn\'t running on this server.');
        return this.manager.hub.staff(params);
      case 'reloadConfig':
        this.auth.loadConfig();
        this.refreshAll();
        return { log: 'Reloaded data/config.json' };
      default:
        throw new Error('Unknown setting.');
    }
  }

  refreshAll() {
    for (const s of this.io.sockets.sockets.values()) {
      if (!s.data.baseProfile) continue;
      if (s.data.auth && s.data.auth.kind === 'key' && !this.auth.isStaff(s.data.auth)) s.data.auth = null;
      const was = s.data.profile || {};
      const wasStaff = Boolean(was.staff); const wasView = Boolean(was.staffView);
      const p = this.manager.refreshProfile(s);
      if (p && (wasStaff !== p.staff || wasView !== p.staffView)) s.emit('auth:changed');
    }
  }

  bootstrap(socket) {
    socket.join('staff');
    return {
      me: { id: socket.data.playerId, name: socket.data.profile.name },
      games: this.registry.staffMeta(),
      avatars: AVATARS,
      auth: {
        ...this.auth.publicConfig(),
        staffEmails: this.auth.staffEmails(),
        signedInWith: socket.data.auth.kind,
        email: socket.data.auth.email || null,
      },
      incognito: this.manager.incognito.has(socket.data.playerId),
      devGear: Boolean(this.manager.wallet && this.manager.wallet.gearOn(socket.data.playerId)),
      season: this.manager.season.info(),
      autopilot: this.manager.autopilot.get(socket.data.playerId) || null,
    };
  }

  _wire(socket) {
    const handle = (event, fn) => socket.on(event, async (data = {}, cb) => {
      const ack = (v) => typeof cb === 'function' && cb(v);
      const locked = this.manager.updateRequired();
      if (locked) return ack(locked);
      const real = this.manager.realStaff(socket);
      if (!real && !this.manager.maySeeStaff(socket)) return ack({ ok: false, error: 'Staff only.' });
      const dev = this.manager.isDeveloper(socket);
      if (!dev && needsDeveloper(event, data && typeof data === 'object' ? data : {})) return ack({ ok: false, error: 'Developer only.' });
      try {
        const out = await (real ? fn(data || {}) : this.view.handle(socket, event, data || {}));
        if (out && typeof out === 'object' && !Array.isArray(out)) {
          if (event === 'staff:bootstrap') { out.developer = dev; if (!dev && out.auth) out.auth = { ...out.auth, staffEmails: [] }; }
          if (event === 'staff:overview' && !dev) out.log = [];
        }
        ack({ ok: true, ...(out && typeof out === 'object' && !Array.isArray(out) ? out : { result: out }) });
      } catch (err) {
        ack({ ok: false, error: err.message || 'Something went wrong.' });
      }
    });
    const log = (msg) => this.moderation.record(this.staffName(socket), msg, '', this.manager.isDeveloper(socket) ? { dev: true } : null);

    handle('staff:bootstrap', () => this.bootstrap(socket));
    handle('staff:overview', () => this.overview());
    handle('staff:lagReports', () => ({ reports: this.manager.lag.list() }));
    handle('staff:room', ({ code, action, params }) => {
      const msg = this.roomAction(socket, code, action, params);
      log(msg);
      return { message: msg };
    });
    handle('staff:player', async ({ playerId, action, params }) => {
      if (action === 'rename' && this.manager.accounts && this.manager.accounts.get(playerId)) await this.checkCloudName(playerId, params && params.name);
      const msg = this.playerAction(socket, playerId, action, params);
      log(msg);
      return { message: msg };
    });
    handle('staff:fx', ({ target, fx }) => {
      const msg = this.fx(socket, target, fx);
      log(msg);
      return { message: msg };
    });
    handle('staff:gameAction', ({ code, actionId, params }) => {
      const out = this.gameAction(socket, code, actionId, params);
      log(out.log);
      return { message: out.message || 'Done' };
    });
    handle('staff:gameCommand', async ({ gameId, cmd, params }) => {
      const out = await this.gameCommand(socket, gameId, cmd, params);
      if (out && out.log) log(out.log);
      return out;
    });
    handle('staff:settings', ({ action, params }) => {
      const out = this.settingsAction(socket, action, params);
      if (out.log) log(out.log);
      return out;
    });
    handle('staff:account', async ({ action, params }) => {
      const out = await this.accountAction(socket, action, params || {});
      if (out.log) log(out.log);
      return out;
    });
    handle('staff:announce', ({ text, style }) => {
      const msg = this.fx(socket, { kind: 'all' }, { type: 'banner', text, style, duration: 12 });
      log(msg);
      return { message: 'Announcement sent to everyone online' };
    });
  }
}

function safe(fn, fallback) {
  try { return fn(); } catch { return fallback; }
}

module.exports = Staff;
