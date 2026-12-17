'use strict';

const crypto = require('crypto');
const { cleanText, clamp, applySettingsSchema } = require('./utils');
const Season = require('./Season');

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const LEVELS = ['easy', 'normal', 'hard', 'godlike', 'hacker'];
const random = (n, from = 'abcdefghjkmnpqrstuvwxyz23456789') => Array.from({ length: n }, () => from[crypto.randomInt(from.length)]).join('');
const HIDE_MS = 60_000;

class ViewStaff {
  constructor(staff) {
    this.staff = staff;
  }

  get manager() { return this.staff.manager; }

  state(socket) { return this.manager.viewState(socket.data.profile.id); }

  log(socket, text) {
    this.staff.moderation.blocked(this.staff.staffName(socket), text);
  }

  async handle(socket, event, data) {
    switch (event) {
      case 'staff:bootstrap': return this.bootstrap(socket);
      case 'staff:overview': return this.overview(socket);
      case 'staff:lagReports': return { reports: this.manager.lag.list() };
      case 'staff:room': return this.did(socket, this.room(socket, data.code, data.action, data.params || {}));
      case 'staff:player': return this.did(socket, this.player(socket, data.playerId, data.action, data.params || {}));
      case 'staff:fx': {
        const plan = this.staff.fxPlan(data.target, data.fx);
        if (plan.reaches(socket)) socket.emit('fx', plan.fx);
        return this.did(socket, plan.message);
      }
      case 'staff:gameAction': return this.gameAction(socket, data.code, data.actionId);
      case 'staff:gameCommand': return this.gameCommand(socket, data.gameId, data.cmd, data.params || {});
      case 'staff:settings': return this.settings(socket, data.action, data.params || {});
      case 'staff:account': return this.account(socket, data.action, data.params || {});
      default: throw new Error('Unknown.');
    }
  }

  did(socket, message) {
    this.log(socket, message);
    socket.emit('staff:dirty');
    return { message };
  }

  bootstrap(socket) {
    const v = this.state(socket);
    const out = this.staff.bootstrap(socket);
    out.auth.staffEmails = [...new Set([...out.auth.staffEmails, ...v.staffAdded])].filter((e) => !v.staffRemoved.has(e));
    out.incognito = v.incognito;
    out.autopilot = v.autopilot;
    if (v.season !== undefined) out.season = this.seasonInfo(v.season);
    return out;
  }

  overview(socket) {
    const v = this.state(socket);
    const o = this.staff.overview(true);
    const now = Date.now();
    const banned = (id) => Boolean(v.bans.get(id));
    const patch = (p) => ({ ...p, ...v.names.get(p.id) });

    o.rooms = o.rooms.filter((r) => !(v.rooms.get(r.code) || {}).closed).map((r) => {
      const x = v.rooms.get(r.code) || {};
      const { closed, gone, ...changes } = x;
      const players = r.players.filter((p) => !banned(p.id) && !(gone && now - gone.get(p.id) < HIDE_MS)).map(patch);
      return { ...r, ...changes, players };
    });
    if (v.absolute !== null) {
      const on = v.absolute || null;
      o.absolute = on && { code: on.code, by: on.by };
      o.rooms = o.rooms.map((r) => ({ ...r, absolute: on && on.code === r.code ? { by: on.by } : null }));
    }
    o.players = o.players.map((p) => ({
      ...patch(p),
      ...(v.mutes.has(p.id) ? { mutedUntil: v.mutes.get(p.id) > now ? v.mutes.get(p.id) : null } : {}),
      ...(v.bans.has(p.id) ? { banned: banned(p.id), ...(banned(p.id) ? { room: null } : {}) } : {}),
    }));
    o.bans = [...o.bans.filter((b) => !v.bans.has(b.playerId)), ...[...v.bans.values()].filter((b) => b && (!b.until || b.until > now))];
    o.mutes = [
      ...o.mutes.filter((m) => !v.mutes.has(m.playerId)),
      ...[...v.mutes].filter(([, until]) => until > now).map(([playerId, until]) => ({ playerId, until })),
    ];
    return o;
  }

  room(socket, code, action, params) {
    const manager = this.manager;
    const v = this.state(socket);
    const room = manager.getRoom(code);
    if (!room || (v.rooms.get(room.code) || {}).closed) throw new Error('Room not found.');
    const me = socket.data.playerId;
    const mine = () => { let x = v.rooms.get(room.code); if (!x) v.rooms.set(room.code, (x = {})); return x; };
    const here = socket.data.roomCode === room.code;
    const line = (text, kind) => { if (here) socket.emit('room:chat', { id: `v${random(6)}`, system: true, kind, text, ts: Date.now() }); };
    switch (action) {
      case 'lock': mine().locked = true; line('🔒 The room was locked.'); return `Locked ${room.code}`;
      case 'unlock': mine().locked = false; line('🔓 The room was unlocked.'); return `Unlocked ${room.code}`;
      case 'close':
        mine().closed = true;
        if (here) socket.emit('room:kicked', { reason: cleanText(params.reason, 120) || 'This room was closed by staff.' });
        return `Closed ${code}`;
      case 'forceStart':
        if (room.status === 'playing' || room.players.length < (room.meta.minPlayers || 1)) throw new Error('Could not start (not enough players?).');
        return `Force-started ${room.code}`;
      case 'forceEnd':
        if (room.status !== 'playing' || !room.game) throw new Error('No round in progress.');
        return `Ended the round in ${room.code}`;
      case 'backToLobby': return 'Back to lobby';
      case 'noRewards':
        if (!room.game) throw new Error('No round in progress.');
        mine().tampered = Boolean(params.value);
        return `${params.value ? 'No rewards' : 'Rewards back on'} for this round in ${room.code}`;
      case 'say': {
        const text = cleanText(params.text, 300);
        if (!text) throw new Error('Say something!');
        line(`📢 ${text}`, 'staff');
        return `Said in ${room.code}: "${text}"`;
      }
      case 'addBot':
        if (!room.meta.supportsBots) throw new Error('This game has no bots.');
        return `Added a ${params.difficulty || 'normal'} bot to ${room.code}`;
      case 'takeHost':
        if (!room.getPlayer(me)) throw new Error('Join the room first.');
        return `Took host in ${room.code}`;
      case 'setPublic': mine().isPublic = Boolean(params.value); return `${room.code} is now ${params.value ? 'public' : 'private'}`;
      case 'setMax': {
        const max = clamp(Number(params.value) || room.maxPlayers, Math.max(1, room.players.length), 64);
        mine().maxPlayers = max;
        return `Max players in ${room.code} → ${max}`;
      }
      case 'rename': {
        const name = cleanText(params.name, 40);
        if (!name) throw new Error('Name required.');
        mine().name = name;
        return `Renamed room ${room.code} → ${name}`;
      }
      case 'settings': {
        const incoming = params.settings || {};
        let next = applySettingsSchema(room.meta.settings, incoming, room.settings, { unbounded: true });
        if (room.isHost(me)) {
          room.updateSettings(me, incoming);
          next = { ...next, ...room.settings };
        }
        return `Settings in ${room.code}: ${Object.keys(incoming).map((k) => `${k}=${next[k]}`).join(', ')}`;
      }
      case 'absolute': {
        if (!params.on) {
          const was = v.absolute || (v.absolute === null && manager.absolute) || null;
          if (!was) throw new Error('Absolute is already off.');
          v.absolute = false;
          socket.emit('staff:hold', { hold: null, reason: null });
          return `Absolute off (was holding everyone in ${was.code})`;
        }
        const p = room.getPlayer(me);
        if (!p || !p.connected) throw new Error('Join the room first: Absolute is turned on from inside it.');
        v.absolute = { code: room.code, name: room.name, by: p.name };
        socket.emit('staff:hold', { hold: v.absolute, reason: null });
        return `Absolute on: holding everyone in ${room.code} ("${room.name}")`;
      }
      case 'helpRoom': return `Helper computers ${params.on ? 'on' : 'off'} in ${room.code}`;
      case 'helpPick': {
        const c = manager.helping.computer(room, params.computer);
        const names = (Array.isArray(params.players) ? params.players : []).map((id) => (room.getPlayer(id) || {}).name).filter(Boolean);
        return names.length ? `Picked ${c.name} to carry ${names.join(', ')} in ${room.code}` : `Dropped the picks for ${c.name} in ${room.code}`;
      }
      case 'helpPrefer': {
        const c = manager.helping.computer(room, params.computer);
        return `${params.value ? 'Prefer' : 'Stopped preferring'} ${c.name} as a helper (${room.code})`;
      }
      case 'helpLoad': {
        const c = manager.helping.computer(room, params.computer);
        if (params.value == null || params.value === '') return `${c.name} carries as many as its power allows (${room.code})`;
        const n = clamp(Math.round(Number(params.value)) || 1, 0, 4);
        return `${c.name} may carry ${n} player${n === 1 ? '' : 's'} (${room.code})`;
      }
      case 'helpTrust': {
        const c = manager.helping.computer(room, params.computer);
        return `${params.value ? 'Trusted' : 'Untrusted'} ${c.name} (helping across sides) in ${room.code}`;
      }
      case 'helpStop': {
        const l = manager.helping.links.get(params.link);
        if (!l || l.code !== room.code) throw new Error('That link has already ended.');
        return `Stopped ${l.helperName} drawing for ${l.helpedName} in ${room.code}`;
      }
      case 'helpTab': {
        const c = manager.helping.computer(room, params.computer);
        const target = manager.getRoom(String(params.code || '').toUpperCase());
        if (!c.tab) throw new Error('Only a helper tab can go to another room.');
        if (!target) throw new Error('No room with that code.');
        return `Sent ${c.name} to ${target.code} to carry nobody yet`;
      }
      case 'summonEveryone': {
        const n = [...this.staff.io.sockets.sockets.values()].filter((s) => s.data.profile && s.data.roomCode !== room.code).length;
        if (!here) socket.emit('nav:force', { path: `/room/${room.code}`, reason: `📣 Everyone has been summoned to "${room.name}"!` });
        return `Summoned ${n} player(s) to ${room.code}`;
      }
      default:
        throw new Error(`Unknown room action "${action}"`);
    }
  }

  player(socket, playerId, action, params) {
    const { manager, staff } = this;
    const v = this.state(socket);
    if (typeof playerId !== 'string') throw new Error('Pick a player.');
    const found = staff.findPlayerRoom(playerId);
    const hidden = found && (v.rooms.get(found.code) || {}).gone;
    const room = found && !(hidden && Date.now() - hidden.get(playerId) < HIDE_MS) ? found : null;
    const p = room && room.getPlayer(playerId);
    const sockets = manager.socketsFor(playerId);
    const name = (v.names.get(playerId) || {}).name || (p && p.name) || (sockets[0] && sockets[0].data.baseProfile && sockets[0].data.baseProfile.name) || playerId;
    const self = playerId === socket.data.playerId;
    const rename = (change) => v.names.set(playerId, { ...v.names.get(playerId), ...change });
    const gone = () => {
      if (!room) return;
      const x = v.rooms.get(room.code) || {};
      v.rooms.set(room.code, x);
      (x.gone ||= new Map()).set(playerId, Date.now());
      if (socket.data.roomCode === room.code && !self) socket.emit('room:chat', { id: `v${random(6)}`, system: true, kind: 'leave', text: `${p.avatar} ${name} was removed by staff.`, ts: Date.now() });
    };
    const acct = manager.accounts && manager.accounts.get(playerId);

    switch (action) {
      case 'kick':
      case 'sendHome': {
        if (!room) throw new Error(`${name} is not in a room.`);
        gone();
        if (self) socket.emit('room:kicked', { reason: action === 'kick' ? (cleanText(params.reason, 120) || 'You were removed by staff.') : '🏠 Staff sent you back to the lobby.' });
        return `${action === 'kick' ? 'Kicked' : 'Sent home'} ${name}`;
      }
      case 'ban': {
        if (p && p.isBot) { gone(); return `Removed bot ${name}`; }
        const minutes = clamp(Number(params.minutes) || 0, 0, 60 * 24 * 365);
        if (sockets.some((s) => s.data.profile && (s.data.profile.staff || s.data.profile.staffView))) throw new Error('You cannot ban staff.');
        v.bans.set(playerId, {
          playerId, email: (sockets[0] && sockets[0].data.auth && sockets[0].data.auth.email) || null, name, reason: cleanText(params.reason, 160) || '', by: staff.staffName(socket),
          at: Date.now(), until: minutes > 0 ? Date.now() + minutes * 60_000 : null,
        });
        return `Banned ${name} ${minutes ? `for ${minutes} min` : 'permanently'}`;
      }
      case 'unban': v.bans.set(playerId, null); return `Unbanned ${name}`;
      case 'mute': {
        const minutes = clamp(Number(params.minutes) || 5, 1, 24 * 60);
        v.mutes.set(playerId, Date.now() + minutes * 60_000);
        return `Muted ${name} for ${minutes} min`;
      }
      case 'unmute': v.mutes.set(playerId, 0); return `Unmuted ${name}`;
      case 'rename': {
        if (!room) throw new Error(`${name} is not in a room.`);
        if (acct && !p.isBot) {
          const next = manager.accounts.cleanName(params.name);
          if (manager.accounts.taken(next, playerId)) throw new Error(`The username "${next}" is taken.`);
          rename({ name: next });
          return `Renamed ${name} → ${next} (username, was ${name})`;
        }
        const next = cleanText(params.name, 20);
        if (!next) throw new Error('Invalid name.');
        rename({ name: next });
        return `Renamed ${name} → ${next}`;
      }
      case 'avatar': {
        if (!room) throw new Error(`${name} is not in a room.`);
        const av = typeof params.avatar === 'string' && [...params.avatar].length <= 4 && params.avatar.trim() ? params.avatar.trim() : null;
        if (!av) throw new Error('Pick an emoji.');
        rename({ avatar: av });
        return `Changed ${name}'s avatar to ${av}`;
      }
      case 'unforce':
        v.names.delete(playerId);
        return `Restored ${name}'s own name/avatar`;
      case 'makeHost':
        if (!room || !p || p.isBot) throw new Error('Cannot make them host.');
        return `Made ${name} host of ${room.code}`;
      case 'summon': {
        const target = manager.getRoom(params.code || socket.data.roomCode);
        if (!target) throw new Error('Pick a room to summon them to (or join one first).');
        if (!sockets.length) throw new Error(`${name} is not online.`);
        if (self) for (const s of sockets) s.emit('nav:force', { path: `/room/${target.code}`, reason: `🪄 A staff member pulled you into "${target.name}"!` });
        return `Summoned ${name} to ${target.code}`;
      }
      default:
        throw new Error(`Unknown player action "${action}"`);
    }
  }

  gameAction(socket, code, actionId) {
    const room = this.manager.getRoom(code);
    if (!room) throw new Error('Room not found.');
    const G = this.staff.registry.get(room.gameId);
    const action = G && (G.meta.staffActions || []).find((a) => a.id === actionId);
    if (!action) throw new Error('Action failed.');
    if (!room.game && !action.lobby) throw new Error('No round in progress in that room.');
    this.log(socket, `${room.meta.name} ${actionId} in ${room.code}`);
    socket.emit('staff:dirty');
    return { message: `${action.icon ? `${action.icon} ` : ''}${String(action.label || 'Done').replace(/…$/, '')}: done` };
  }

  async gameCommand(socket, gameId, cmd, params) {
    const G = this.staff.registry.get(gameId);
    if (!G || typeof G.onStaffCommand !== 'function') throw new Error('This game has no staff tools.');
    if (typeof G.viewStaffCommand !== 'function') return { message: 'Done' };
    const v = this.state(socket);
    const out = await G.viewStaffCommand(cmd, params, { wallet: this.manager.wallet, manager: this.manager, staff: this.staff.staffName(socket), state: (v.games[G.meta.id] ||= {}) });
    if (out && out.log) this.log(socket, out.log);
    return out;
  }

  seasonInfo(id) { return id ? { ...Season.SEASONS[id] } : { id: null }; }

  tunnelInfo(v) {
    const T = this.staff.tunnel;
    if (!T) return null;
    const real = T.info();
    if (!v.tunnel) return real;
    if (!v.tunnel.on) return { state: 'off', url: null, error: null, provider: real.provider };
    if (Date.now() - v.tunnel.at < 3000) return { state: 'starting', url: null, error: null, provider: real.provider || 'cloudflare' };
    return { state: 'on', url: v.tunnel.url, error: null, provider: real.provider || 'cloudflare' };
  }

  parkour(socket, params) {
    const v = this.state(socket);
    const P = this.manager.parkour;
    if (!P) throw new Error('Parkour practice isn\'t running on this server.');
    const real = P.staff('get').info;
    const x = (v.parkour ||= {});
    const info = () => ({ ...real, ...(x.open !== undefined ? { open: x.open } : {}), limits: x.limits || real.limits, board: x.reset ? [] : real.board });
    const op = params.op || 'get';
    if (op === 'get') return { parkour: info() };
    let log = null;
    if (op === 'set') {
      const was = info().limits;
      x.limits = P.nextLimits(was, params);
      const changed = Object.keys(x.limits).filter((k) => was[k] !== x.limits[k]).map((k) => `${k} ${was[k] == null ? 'off' : was[k]} → ${x.limits[k] == null ? 'off' : x.limits[k]}`);
      if (changed.length) log = `Parkour limits: ${changed.join(', ')}`;
    } else if (op === 'open') {
      const on = Boolean(params.on);
      if (on !== info().open) log = `Parkour practice ${on ? 'opened' : 'closed'}`;
      x.open = on;
    } else if (op === 'resetBoard') {
      const n = info().board.length;
      x.reset = true;
      log = `Reset the parkour leaderboard (${n} best${n === 1 ? '' : 's'}; backup: parkour.backup-${new Date().toISOString().replace(/\.\d+Z$/, 'Z').replace(/:/g, '-')}-board.json)`;
    } else throw new Error('Unknown parkour setting.');
    return { log, parkour: info() };
  }

  settings(socket, action, params) {
    const out = this.setting(socket, action, params);
    if (out.log) { this.log(socket, out.log); socket.emit('staff:dirty'); }
    return out;
  }

  setting(socket, action, params) {
    const { manager, staff } = this;
    const { auth } = staff;
    const v = this.state(socket);
    const email = String(params.email || '').trim().toLowerCase();
    switch (action) {
      case 'addStaff':
        if (!EMAIL.test(email)) throw new Error('That is not an email address.');
        v.staffAdded.add(email); v.staffRemoved.delete(email);
        return { log: `Added staff ${params.email}` };
      case 'removeStaff':
        if (auth.envStaff.has(email)) throw new Error('That email comes from the STAFF_EMAILS env var — remove it there.');
        v.staffRemoved.add(email); v.staffAdded.delete(email);
        return { log: `Removed staff ${params.email}` };
      case 'regenKey':
        v.key = `bullis-${crypto.randomBytes(9).toString('base64url')}`;
        return { log: 'Regenerated the staff key (key-based staff sessions signed out)', key: v.key };
      case 'showKey': {
        if (!v.key && auth.staffKeyHashed) throw new Error('This server only has a hash of the staff key, so it can\'t be shown.');
        if (!v.key && auth.owner) v.key = `bullis-${crypto.randomBytes(9).toString('base64url')}`;
        return { log: 'Viewed the staff key', key: v.key || auth.staffKey };
      }
      case 'autopilot': {
        const level = LEVELS.includes(params.level) ? params.level : null;
        v.autopilot = level;
        return { log: `Autopilot ${level || 'off'}`, level, message: level ? `🤖 Autopilot on (${level})` : 'Autopilot off' };
      }
      case 'incognito':
        v.incognito = Boolean(params.value);
        for (const s of manager.socketsFor(socket.data.playerId)) manager.refreshProfile(s);
        return { log: `Incognito ${params.value ? 'on' : 'off'}` };
      case 'resetLeaderboard':
        if (!staff.registry.has(params.gameId)) throw new Error('Unknown game.');
        v.boards.add(params.gameId);
        return { log: `Reset the ${params.gameId} leaderboard (backup: stats-backup-${Date.now()}.json)` };
      case 'tunnel':
        if (!staff.tunnel) throw new Error('No internet link on this server.');
        v.tunnel = params.on ? { on: true, at: Date.now(), url: `https://${random(5)}-${random(5)}-${random(5)}.trycloudflare.com` } : { on: false };
        return { log: `Internet link ${params.on ? 'on' : 'off'}`, tunnel: this.tunnelInfo(v) };
      case 'tunnelStatus':
        return { log: null, tunnel: this.tunnelInfo(v) };
      case 'season': {
        const S = manager.season;
        const was = v.season !== undefined ? v.season : S.active();
        const id = params.on ? (Season.SEASONS[params.id] ? params.id : Season.DEFAULT) : null;
        v.season = id;
        socket.emit('season', this.seasonInfo(id));
        const name = (x) => (x ? `${Season.SEASONS[x].icon} ${Season.SEASONS[x].name}` : 'off');
        return { log: was === id ? null : `Season: ${name(was)} → ${name(id)}`, season: this.seasonInfo(id) };
      }
      case 'parkour': return this.parkour(socket, params);
      case 'hub':
        if (!manager.hub) throw new Error('The 3D lobby isn\'t running on this server.');
        return manager.hub.viewStaff(v, params);
      case 'reloadConfig': return { log: 'Reloaded data/config.json' };
      default: throw new Error('Unknown setting.');
    }
  }

  account(socket, action, params) {
    const A = this.manager.accounts;
    if (!A) throw new Error('Accounts are off on this server.');
    const v = this.state(socket);
    const nameOf = (id, real) => (v.names.get(id) || {}).name || real;
    if (action === 'search') return { log: null, accounts: A.search(params.q).map((a) => ({ ...a, name: nameOf(a.id, a.name) })) };
    const a = A.get(params.id);
    if (!a) throw new Error('No such account.');
    const was = nameOf(a.id, a.username);
    let out;
    if (action === 'reset') {
      const typed = typeof params.password === 'string' && params.password !== '' ? params.password : null;
      if (typed) A.checkPassword(typed);
      out = { log: `Reset the password of ${was}`, message: `New password set for ${was}.`, password: typed ? null : random(10) };
    } else if (action === 'rename') {
      const next = A.cleanName(params.name);
      if (A.taken(next, a.id)) throw new Error(`The username "${next}" is taken.`);
      v.names.set(a.id, { ...v.names.get(a.id), name: next });
      out = { log: `Renamed ${was} → ${next} (username)`, message: `${was} is now ${next}.` };
    } else {
      throw new Error('Unknown account action.');
    }
    this.log(socket, out.log);
    socket.emit('staff:dirty');
    return out;
  }
}

module.exports = ViewStaff;
