'use strict';

// Helper computers (prompt 26). A fast computer draws a slow one's 3D view and streams it to it as video over the
// local network (WebRTC), so the slow one only shows a video, draws its own HUD, plays its own sounds and sends its
// keys. The game stays the server's: the slow computer still sends its moves straight here, as ever, and the
// helper's hidden frame only ever *receives* (a copy of what that player is sent: Room.sendTo/broadcast mirror it to
// the frame's socket). Nothing a frame sends reaches the game (it has no profile and is in no room), so helping can
// never change what happens.
//
// A game opts in with `static meta.helpers = true` and, if it has sides, `helpTeam(playerId)` (BaseGame: null). Run
// from Verity is the first.
//
// Computers: every identified socket in a room (each person's tab), and helper tabs (`/helper`: a page that only
// helps). Each says what it can do and what its player agreed to (`help:set`: agree, want, can, tab); its power
// score is core/Power.js's. A computer helps only if its player said yes (asked once in the browser, remembered
// there), never because staff want it to.
//
// Pairing (every few seconds while a round is on, and at its start before anyone's sent the round): a player in the
// round whose computer is struggling (a slow score, a low frame rate or a slow load) and who hasn't turned helping
// off gets a helper with power to spare (fast: one player, very fast: two, three from 160; staff can set it). Staff
// picks come first, then computers staff prefer, then ones not in the round (spectators, helper tabs), then the same
// side. Never across sides (a hider's view to a Verity, or back: the helper's computer gets that player's secrets)
// unless staff trusted that computer; a person's helper tab is on their side. A helper whose own page drops under 40
// frames a second, or is hidden, hands its newest player off.
//
// A link: the helper's page gets `help:draw { link, token }` and opens a hidden frame (/draw), which joins with the
// one-time token (`help:join`) and from then on gets what that player gets. The WebRTC handshake goes through here
// (`help:signal`): only direct local-network candidates (host ones; no STUN, no TURN). The helped page reports how
// it's going (`help:report`: delay, frames); it falls back to drawing itself when the delay's too long, the video
// stutters or the helper goes, and says so. Never touches rewards or stats.
//
// Staff only: the staff panel's 🖥️ Computers tab (`help:all`, pushed live to the 'staff' room) shows every room's
// computers and links, with the numbers (scores, frames, load times, delay, quality), and helper tabs in no room.
// Players never see it: they only get the consent pop-up, the "helping n players" badge and the game's settings.

const crypto = require('crypto');
const { clamp } = require('./utils');

const SLOW = 25; // (a score under this is struggling)
const LOW_FPS = 30; // (or frames under this)
const SLOW_LOAD = 10_000; // (or loading for longer than this, ms)
const SPARE = 50; // (a helper's score, at least: fast or very fast)
const OWN_FPS = 40; // (a helper's own page under this, three times running: it hands someone off)
const SETTLE_MS = 20_000; // (not while a link's new: its frame, and maybe the helper's own round, are still loading)
const TOKEN_MS = 30_000; // (a frame has this long to join with its token)
const CONNECT_MS = 20_000; // (and this long to start streaming)
const PASS_MS = 3000;
const ENDED_MS = 60_000; // (a link that ended stays on the panel this long, with why)

const rid = (n = 9) => crypto.randomBytes(n).toString('base64url');
const num = (v, lo, hi) => { const n = Number(v); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : null; };

/** How many players a computer can carry, by its score (staff can set it: load). */
const capOf = (score, load) => (load != null ? load : score >= 160 ? 3 : score >= 110 ? 2 : 1);

/** What a helper's frame draws at: height, frames a second and the game's preset, by its score and how many it carries. */
function qualityFor(score, carrying) {
  const fps = score >= 110 ? (carrying >= 2 ? 45 : 60) : score >= 70 ? (carrying >= 2 ? 30 : 45) : 30;
  return { h: score >= 70 ? 720 : 540, fps, preset: score >= 110 ? 'high' : 'medium' };
}

/** An address on this network (or this computer): private IPv4, loopback, link-local, IPv6 unique-local. */
function localAddr(a) {
  a = String(a || '').replace(/^::ffff:/i, '').toLowerCase();
  if (/^(10\.|127\.|192\.168\.|169\.254\.)/.test(a) || /^172\.(1[6-9]|2\d|3[01])\./.test(a)) return true;
  return a === '::1' || /^fe[89ab][0-9a-f]:/.test(a) || /^f[cd][0-9a-f]{2}:/.test(a);
}
const privateV4 = (a) => { a = String(a || '').replace(/^::ffff:/i, ''); return /^\d+\.\d+\.\d+\.\d+$/.test(a) && localAddr(a) && !a.startsWith('127.'); };

/**
 * A WebRTC candidate, kept only if it's a direct local one: a host candidate on this network (a browser's private
 * `xxxx.local` name, or a local address). A `.local` one also goes on with the address its page reached this server
 * from (when that's a private one): where the network blocks the names' multicast, that still connects.
 */
function cleanCandidates(c, seenAt) {
  if (!c || typeof c !== 'object' || typeof c.candidate !== 'string' || c.candidate.length > 600) return [];
  const base = { candidate: c.candidate, sdpMid: typeof c.sdpMid === 'string' ? c.sdpMid.slice(0, 32) : null, sdpMLineIndex: Number.isInteger(c.sdpMLineIndex) ? c.sdpMLineIndex : null };
  if (c.candidate === '') return [base]; // (the end of them)
  const parts = c.candidate.split(' ');
  const typ = parts[parts.indexOf('typ') + 1];
  if (typ !== 'host') return []; // (no STUN or TURN here, but never anything that isn't direct)
  const addr = parts[4];
  if (/\.local$/i.test(addr || '')) {
    const out = [base];
    if (privateV4(seenAt)) { const p = parts.slice(); p[4] = String(seenAt).replace(/^::ffff:/i, ''); out.push({ ...base, candidate: p.join(' ') }); }
    return out;
  }
  return localAddr(addr) ? [base] : [];
}

/** An offer or answer: as sent, less any candidate lines that aren't direct local ones. */
function cleanSdp(d) {
  if (!d || typeof d !== 'object' || !['offer', 'answer'].includes(d.type) || typeof d.sdp !== 'string' || d.sdp.length > 30_000) return null;
  const sdp = d.sdp.split(/\r\n/).filter((line) => {
    if (!line.startsWith('a=candidate:')) return true;
    const parts = line.slice(2).split(' ');
    return parts[parts.indexOf('typ') + 1] === 'host' && (/\.local$/i.test(parts[4] || '') || localAddr(parts[4]));
  }).join('\r\n');
  return { type: d.type, sdp };
}

class Helping {
  /** @param {import('./RoomManager')} manager */
  constructor(manager) {
    this.manager = manager;
    this.io = manager.io;
    this.links = new Map(); // id → { id, code, helped, helperSid, helperKey, helperName, tab, token, tokenUntil, drawSid, state, delay, fps, w, h, since, by, quality }
    this.flags = new Map(); // a computer (playerId|main or |tab) → { prefer, load, trusted } (staff's, in memory)
    this.ended = []; // links that ended lately: { …, state: 'fell back' | 'no direct connection', why, at }
    this._push = null; // (the staff panel's Computers tab: one debounced push for every change)
    this._soon = new Map();
    this.timer = setInterval(() => this.passAll(), PASS_MS);
    if (this.timer.unref) this.timer.unref();
  }

  // ------------------------------------------------------------ computers

  sock(id) { return id ? this.io.sockets.sockets.get(id) || null : null; }

  /** A computer's staff key: its player, and whether it's their helper tab. */
  keyOf(s) { return `${s.data.playerId}|${s.data.help && s.data.help.tab ? 'tab' : 'main'}`; }

  flag(s) { return this.flags.get(this.keyOf(s)) || {}; }

  findRoomOf(playerId) {
    for (const r of this.manager.rooms.values()) if (r.getPlayer(playerId)) return r;
    return null;
  }

  /**
   * The computers of a room: its people's tabs, and helper tabs (theirs, or one staff sent here). free: for staff,
   * helper tabs whose player isn't in any room too (so they can be trusted and sent somewhere: never paired by itself).
   */
  computersOf(room, free = false) {
    const out = [];
    for (const p of room.humans) {
      const s = p.connected ? this.sock(p.socketId) : null;
      if (s && s.data.profile) out.push({ s, p, tab: false, name: p.name });
    }
    for (const s of this.io.sockets.sockets.values()) {
      const H = s.data.help;
      if (!H || !H.tab || !s.data.profile) continue;
      const where = H.room || (this.findRoomOf(s.data.playerId) || {}).code;
      if (where !== room.code && !(free && !where)) continue;
      const p = room.getPlayer(s.data.playerId);
      out.push({ s, p, tab: true, free: !where, name: `${p ? p.name : s.data.profile.name}'s helper tab` });
    }
    return out;
  }

  scoreOf(s) { return (s && s.data.power && s.data.power.score) || 0; }

  agreed(s) { return Boolean(s && s.data.help && s.data.help.agree && s.data.help.can && s.data.help.can.draw); }

  carrying(sid) { let n = 0; for (const l of this.links.values()) if (l.helperSid === sid) n++; return n; }

  linkOf(playerId, code) { for (const l of this.links.values()) if (l.helped === playerId && l.code === code) return l; return null; }

  /** Which side someone's on in the room's round (the game says; null: none, or not playing). */
  teamOf(room, playerId) {
    if (!room.game || typeof room.game.helpTeam !== 'function' || !playerId) return null;
    try { return room.game.helpTeam(playerId) || null; } catch { return null; }
  }

  /** May this computer draw this player's view? Not across sides (their secrets), unless staff trust it. */
  teamOk(room, c, helpedId) {
    const a = this.teamOf(room, c.s.data.playerId); const b = this.teamOf(room, helpedId);
    return a == null || b == null || a === b || Boolean(this.flag(c.s).trusted);
  }

  /** Is this person's computer struggling (a slow score, a low frame rate or a slow load)? */
  struggling(p) {
    const pw = p.power;
    if (!pw) return false;
    return pw.score < SLOW || (pw.fps != null && pw.fps > 0 && pw.fps < LOW_FPS) || (pw.load != null && pw.load > SLOW_LOAD);
  }

  /** Has this person's page said it can show a stream, and not turned helping off? */
  wantsHelp(p) {
    const s = this.sock(p.socketId);
    const H = s && s.data.help;
    return Boolean(H && H.can && H.can.view && H.want !== false);
  }

  // ------------------------------------------------------------ pairing

  enabled(room) { return Boolean(room.status === 'playing' && room.game && room.meta.helpers && !room.helpOff); }

  passAll() {
    for (const room of this.manager.rooms.values()) if (room.meta.helpers && (room.status === 'playing' || this.roomLinks(room).length)) this.pass(room);
    const now = Date.now();
    if (this.ended.length && now - this.ended[0].at > ENDED_MS) this.ended = this.ended.filter((e) => now - e.at <= ENDED_MS);
  }

  soon(room) {
    if (this._soon.has(room.code)) return;
    this._soon.set(room.code, setTimeout(() => { this._soon.delete(room.code); if (this.manager.rooms.get(room.code) === room) this.pass(room); }, 120));
  }

  roomLinks(room) { return [...this.links.values()].filter((l) => l.code === room.code); }

  /** A round starts (before anyone's sent it, so a computer that'll be helped knows before it loads). */
  roundStart(room) {
    room.helpNoAuto = new Set(); // (fell back this round: not paired again by itself)
    room.helpFailed = new Set(); // (pairs that couldn't connect directly)
    this.pass(room);
  }

  roundEnd(room) {
    for (const l of this.roomLinks(room)) this.stop(l, 'the round ended', { quiet: true });
  }

  /** Someone's gone from a room (left, or their connection dropped). */
  playerGone(room, playerId, left = false) {
    const l = this.linkOf(playerId, room.code);
    if (l) this.stop(l, 'they left');
    if (left && room.helpPicks) room.helpPicks.delete(playerId); // (staff's pick for them stays through a reconnect)
  }

  pass(room) {
    const links = this.roomLinks(room);
    if (!this.enabled(room)) {
      for (const l of links) this.stop(l, room.helpOff ? 'helping is off in this room' : 'the round ended', { quiet: !room.helpOff });
      return;
    }
    const now = Date.now();
    const comps = this.computersOf(room);
    const byId = new Map(comps.map((c) => [c.s.id, c]));
    // 1. the links there are: still all right?
    for (const l of links) {
      const c = byId.get(l.helperSid);
      const hp = room.getPlayer(l.helped);
      if (!hp || !hp.connected) this.stop(l, 'they left');
      else if (!c) this.stop(l, 'the helper left', { repair: true });
      else if (!this.agreed(c.s)) this.stop(l, 'the helper stopped helping', { repair: true });
      else if (!this.teamOk(room, c, l.helped)) this.stop(l, 'they\'re on different sides now', { repair: true });
      else if (!this.wantsHelp(hp)) this.stop(l, 'they turned helping off');
      else if (l.state === 'connecting' && now - l.since > CONNECT_MS) this.stop(l, 'no direct connection', { failed: true, repair: true });
    }
    // 2. a helper whose own page is suffering (or hidden: a hidden page doesn't draw) hands its newest player off
    for (const c of comps) {
      const st = c.s.data.helpStats;
      const mine = this.roomLinks(room).filter((l) => l.helperSid === c.s.id).sort((a, b) => b.since - a.since);
      if (!st || !mine.length) continue;
      if (st.hidden || (st.slow >= 3 && now - mine[0].since > SETTLE_MS)) {
        st.slow = 0;
        c.s.data.helpCap = { n: Math.max(0, mine.length - 1), until: now + 60_000 }; // (for a minute)
        this.stop(mine[0], st.hidden ? 'the helper\'s window was hidden' : 'the helper computer got busy', { repair: true });
      }
    }
    // 3. staff's picks: that computer, for that player (over any other)
    for (const [pid, sid] of room.helpPicks || []) {
      const c = byId.get(sid);
      const hp = room.getPlayer(pid);
      if (!c || !hp || !hp.connected || !room.game.isParticipant(pid) || !this.wantsHelp(hp) || !this.agreed(c.s) || !this.teamOk(room, c, pid)) continue;
      if (room.helpFailed && room.helpFailed.has(`${this.keyOf(c.s)}>${pid}`)) continue;
      const l = this.linkOf(pid, room.code);
      if (l && l.helperSid === sid) continue;
      if (l) this.stop(l, 'staff picked another computer');
      this.start(room, c, pid, 'staff');
    }
    // 4. everyone else who's struggling, slowest first
    const needy = room.humans.filter((p) => p.connected && room.game.isParticipant(p.id) && !this.linkOf(p.id, room.code)
      && !(room.helpNoAuto && room.helpNoAuto.has(p.id)) && this.struggling(p) && this.wantsHelp(p))
      .sort((a, b) => (a.power.score || 0) - (b.power.score || 0));
    for (const p of needy) {
      const c = this.bestHelper(room, comps, p.id);
      if (c) this.start(room, c, p.id, 'auto');
    }
  }

  /** The best computer to carry this player now, or null. */
  bestHelper(room, comps, pid) {
    const now = Date.now();
    const ok = comps.filter((c) => {
      const s = c.s;
      if (s.data.playerId === pid || !this.agreed(s)) return false; // (not their own computer)
      if (this.scoreOf(s) < SPARE && this.flag(s).load == null) return false;
      const st = s.data.helpStats;
      if (st && (st.hidden || (st.fps != null && st.fps < OWN_FPS))) return false;
      const capped = s.data.helpCap && s.data.helpCap.until > now ? s.data.helpCap.n : Infinity;
      if (this.carrying(s.id) >= Math.min(capped, capOf(this.scoreOf(s), this.flag(s).load))) return false;
      if (room.helpFailed && room.helpFailed.has(`${this.keyOf(s)}>${pid}`)) return false;
      return this.teamOk(room, c, pid);
    });
    const rank = (c) => [this.flag(c.s).prefer ? 1 : 0, this.teamOf(room, c.s.data.playerId) == null ? 1 : 0,
      capOf(this.scoreOf(c.s), this.flag(c.s).load) - this.carrying(c.s.id), this.scoreOf(c.s)];
    ok.sort((a, b) => { const x = rank(a); const y = rank(b); for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return y[i] - x[i]; return 0; });
    return ok[0] || null;
  }

  start(room, c, helpedId, by) {
    const id = rid(6);
    const hp = room.getPlayer(helpedId);
    const l = {
      id, code: room.code, helped: helpedId, helpedName: hp ? hp.name : 'someone', helperSid: c.s.id, helperKey: this.keyOf(c.s), helperName: c.name,
      tab: c.tab, token: rid(18), tokenUntil: Date.now() + TOKEN_MS, drawSid: null, state: 'connecting', delay: null, fps: null, w: null, h: null,
      since: Date.now(), by, quality: qualityFor(this.scoreOf(c.s), this.carrying(c.s.id) + 1),
    };
    this.links.set(id, l);
    c.s.emit('help:draw', { link: id, token: l.token, quality: l.quality, name: l.helpedName });
    room.sendTo(helpedId, 'help:link', { link: id, helper: c.name });
    this.helpingChanged(c.s);
    this.changed(room);
    return l;
  }

  /**
   * End a link. repair: pair them again (someone else); failed: this pair couldn't connect directly (not again this
   * round); noAuto: they fell back (lag or stutter) or turned it off: not again this round by itself.
   */
  stop(l, why, { repair = false, failed = false, noAuto = false, quiet = false } = {}) {
    if (!this.links.has(l.id)) return;
    this.links.delete(l.id);
    const room = this.manager.rooms.get(l.code);
    const helper = this.sock(l.helperSid);
    if (helper) helper.emit('help:undraw', { link: l.id });
    this.unmirror(l);
    const d = this.sock(l.drawSid);
    if (d) d.disconnect(true); // (its copy of their view stops at once)
    if (room) {
      room.sendTo(l.helped, 'help:unlink', { link: l.id, why });
      // (a staff pick that lagged isn't made again by itself either: picking it again does)
      if ((failed || (noAuto && l.by === 'staff')) && room.helpFailed) room.helpFailed.add(`${l.helperKey}>${l.helped}`);
      if (noAuto && room.helpNoAuto) room.helpNoAuto.add(l.helped);
    }
    if (!quiet) {
      this.ended.push({ ...this.publicLink(l), state: failed ? 'no direct connection' : 'fell back', why, at: Date.now() });
      if (this.ended.length > 40) this.ended.shift();
    }
    if (helper) this.helpingChanged(helper);
    if (room) { this.changed(room); if (repair) this.soon(room); }
  }

  publicLink(l) {
    return { id: l.id, code: l.code, from: l.helperSid, fromName: l.helperName, to: l.helped, toName: l.helpedName, state: l.state, delay: l.delay, fps: l.fps, w: l.w, h: l.h, by: l.by };
  }

  /** The helper's page: how many it's carrying (its "helping 2 players" badge). */
  helpingChanged(s) {
    const mine = [...this.links.values()].filter((l) => l.helperSid === s.id);
    s.emit('help:helping', { n: mine.length, names: mine.map((l) => l.helpedName) });
  }

  // ------------------------------------------------------------ the frames' copy of a player's view

  /** The frames drawing this player's view in this room (their sockets), for Room.sendTo. */
  mirrorsOf(room, playerId) {
    const m = room.mirrors && room.mirrors.get(playerId);
    return m && m.size ? [...m] : null;
  }

  unmirror(l) {
    const room = this.manager.rooms.get(l.code);
    const m = room && room.mirrors && room.mirrors.get(l.helped);
    if (m && l.drawSid) { m.delete(l.drawSid); if (!m.size) room.mirrors.delete(l.helped); }
    const d = this.sock(l.drawSid);
    if (d && room) d.leave(`${room.channel}:draw`);
  }

  /** A helper's hidden frame joins with its one-time token: from now on it gets what that player gets. */
  join(socket, token) {
    const now = Date.now();
    const l = typeof token === 'string' && token ? [...this.links.values()].find((x) => x.token === token) : null;
    if (!l || l.drawSid || now > l.tokenUntil) return { ok: false, error: 'That link has ended.' };
    const room = this.manager.rooms.get(l.code);
    if (!room || !room.game) { this.stop(l, 'the round ended', { quiet: true }); return { ok: false, error: 'The round is over.' }; }
    // (one use; and only from the computer it was given to)
    const helper = this.sock(l.helperSid);
    const addr = (s) => String((s && s.handshake.address) || '').replace(/^::ffff:/i, '');
    if (!helper || addr(helper) !== addr(socket)) return { ok: false, error: 'Not from here.' };
    l.token = null;
    l.drawSid = socket.id;
    socket.data.drawFor = l.id;
    socket.join(`${room.channel}:draw`);
    room.mirrors ||= new Map();
    if (!room.mirrors.has(l.helped)) room.mirrors.set(l.helped, new Set());
    room.mirrors.get(l.helped).add(socket.id);
    const meta = this.manager.registry.list().find((g) => g.id === room.gameId) || null;
    setImmediate(() => {
      if (!this.links.has(l.id) || !room.game) return;
      socket.emit('room:state', room.snapshot());
      socket.emit('game:state', { ...room.game.getState(l.helped), serverNow: Date.now() });
    });
    return { ok: true, link: l.id, me: l.helped, quality: l.quality, game: meta, room: room.snapshot(), serverNow: Date.now() };
  }

  // ------------------------------------------------------------ the Computers panel

  /** One computer as the staff panel shows it: name, tier, and the numbers and staff's settings for it. */
  computerView(room, c) {
    const s = c.s; const pw = s.data.power || {}; const H = s.data.help || {}; const F = this.flag(s); const st = s.data.helpStats || {};
    return {
      id: s.id, name: c.name, playerId: s.data.playerId, tab: c.tab, ...(c.free ? { free: true } : {}),
      tier: pw.tier || null, bar: pw.score ? Math.min(1, pw.score / 160) : 0, helping: this.carrying(s.id),
      score: pw.score ?? null, fps: pw.fps ?? null, load: pw.load ?? null, cores: pw.cores ?? null, mem: pw.mem ?? null,
      agreed: Boolean(H.agree), can: Boolean(H.can && H.can.draw), view: Boolean(H.can && H.can.view), want: H.want !== false,
      prefer: Boolean(F.prefer), cap: capOf(pw.score || 0, F.load), capSet: F.load != null, trusted: Boolean(F.trusted),
      hidden: Boolean(st.hidden), pageFps: st.fps ?? null, struggling: Boolean(c.p && !c.tab && this.struggling(c.p)),
      team: room ? this.teamOf(room, s.data.playerId) : null,
      sentTo: c.tab && H.room && H.room !== (this.findRoomOf(s.data.playerId) || {}).code ? H.room : null,
    };
  }

  /** A room as the staff panel shows it: its computers (free: helper tabs in no room too), links and staff's picks. */
  view(room, free = true) {
    const now = Date.now();
    return {
      code: room.code,
      name: room.name,
      gameId: room.gameId,
      on: !room.helpOff,
      game: Boolean(room.meta.helpers),
      playing: room.status === 'playing',
      people: room.humans.map((p) => ({ id: p.id, name: p.name, avatar: p.avatar })),
      computers: this.computersOf(room, free).map((c) => this.computerView(room, c)),
      links: this.roomLinks(room).map((l) => this.publicLink(l)).concat(this.ended.filter((e) => e.code === room.code && now - e.at <= ENDED_MS))
        .map((l) => ({ ...l, quality: l.h ? `${l.h}p ${l.fps || '?'} fps` : null, why: l.why || null, ago: l.at ? Math.round((now - l.at) / 1000) : null })),
      picks: [...(room.helpPicks || [])].map(([pid, sid]) => ({ player: pid, computer: sid })),
    };
  }

  /** Every room whose game uses helpers, and the helper tabs in no room (the staff panel's Computers tab). */
  allView() {
    const rooms = [...this.manager.rooms.values()].filter((r) => r.meta && r.meta.helpers).map((r) => this.view(r, false));
    const free = [];
    for (const s of this.io.sockets.sockets.values()) {
      const H = s.data.help;
      if (!H || !H.tab || !s.data.profile || H.room || this.findRoomOf(s.data.playerId)) continue;
      free.push(this.computerView(null, { s, p: null, tab: true, free: true, name: `${s.data.profile.name}'s helper tab` }));
    }
    return { rooms, free, at: Date.now() };
  }

  /** Something changed (a computer, a link, staff's settings): the staff panel's Computers tab, debounced. */
  changed() {
    if (this._push) return;
    this._push = setTimeout(() => {
      this._push = null;
      this.io.to('staff').emit('help:all', this.allView());
    }, 400);
  }

  // ------------------------------------------------------------ staff (Staff.js roomAction: logged there)

  /** The computer a staff action is about (by its id on the panel), and its name. */
  computer(room, sid) {
    const c = this.computersOf(room, true).find((x) => x.s.id === sid) || null;
    if (!c) throw new Error('That computer isn\'t in this room any more.');
    return c;
  }

  setFlag(room, sid, key, value) {
    const c = this.computer(room, sid);
    const k = this.keyOf(c.s);
    const f = { ...(this.flags.get(k) || {}) };
    if (key === 'load') f.load = value == null || value === '' ? undefined : clamp(Math.round(Number(value)) || 1, 0, 4);
    else f[key] = Boolean(value);
    this.flags.set(k, f);
    if (key === 'trusted' && !f.trusted) this.pass(room); // (links across sides stop)
    if (key === 'load' && f.load != null) for (const l of this.roomLinks(room).filter((x) => x.helperSid === c.s.id).sort((a, b) => b.since - a.since).slice(f.load)) this.stop(l, 'staff lowered its load', { repair: true });
    this.changed(room); this.soon(room);
    return c;
  }

  /**
   * Staff pick a computer for particular players (over automatic pairing: the supercomputer for the slowest). Only a
   * computer whose player agreed; never across sides unless it's trusted. No players: its picks are dropped.
   */
  pick(room, sid, players) {
    const c = this.computer(room, sid);
    if (!this.agreed(c.s)) throw new Error(`${c.name} hasn't agreed to help (only they can switch that on).`);
    if (c.free) { // (a helper tab whose player's in no room: here only if it's trusted)
      if (!this.flag(c.s).trusted) throw new Error(`Trust ${c.name} first: its player isn't in this room.`);
      c.s.data.help.room = room.code;
    }
    room.helpPicks ||= new Map();
    for (const [pid, s] of [...room.helpPicks]) if (s === sid) room.helpPicks.delete(pid);
    const ids = (Array.isArray(players) ? players : []).filter((id) => { const p = room.getPlayer(id); return p && !p.isBot && id !== c.s.data.playerId; }).slice(0, 6);
    for (const id of ids) {
      if (room.game && !this.teamOk(room, c, id)) throw new Error(`${room.getPlayer(id).name} is on the other side: trust that computer first.`);
    }
    for (const id of ids) { room.helpPicks.set(id, sid); if (room.helpNoAuto) room.helpNoAuto.delete(id); if (room.helpFailed) room.helpFailed.delete(`${this.keyOf(c.s)}>${id}`); }
    this.changed(room); this.soon(room);
    return { c, names: ids.map((id) => room.getPlayer(id).name) };
  }

  /** Staff stop a link (and its pick: that player isn't paired again by itself this round). */
  stopLink(room, linkId) {
    const l = this.links.get(linkId);
    if (!l || l.code !== room.code) throw new Error('That link has already ended.');
    if (room.helpPicks) room.helpPicks.delete(l.helped);
    this.stop(l, 'staff stopped it', { noAuto: true });
    return l;
  }

  /** A trusted helper tab sent to carry players in another room (a supercomputer in its own window). */
  sendTab(room, sid, code, players) {
    const c = this.computer(room, sid);
    if (!c.tab) throw new Error('Only a helper tab can go to another room.');
    if (!this.flag(c.s).trusted) throw new Error('Trust that helper tab first.');
    const target = this.manager.getRoom(code);
    if (!target) throw new Error('No room with that code.');
    for (const l of this.roomLinks(room).filter((x) => x.helperSid === sid)) this.stop(l, 'staff sent the helper to another room', { repair: true });
    c.s.data.help.room = target.code === (this.findRoomOf(c.s.data.playerId) || {}).code ? null : target.code;
    this.changed(room);
    // (players there by id or by name)
    const ids = (Array.isArray(players) ? players : []).map((x) => (target.getPlayer(x) || target.players.find((p) => p.name.toLowerCase() === String(x).trim().toLowerCase()) || {}).id).filter(Boolean);
    const out = this.pick(target, sid, ids);
    return { c, target, names: out.names };
  }

  // ------------------------------------------------------------ sockets

  wire(socket) {
    const ack = (cb, v) => typeof cb === 'function' && cb(v);
    const roomOf = () => (socket.data.roomCode ? this.manager.rooms.get(socket.data.roomCode) : null) || (socket.data.help && socket.data.help.tab ? this.tabRoom(socket) : null);

    // what this page can do, and what its player said (agree: help others; want: be helped; tab: a helper tab)
    socket.on('help:set', (raw = {}) => {
      if (!raw || typeof raw !== 'object') return;
      const H = socket.data.help || { agree: false, want: true, can: { draw: false, view: false }, tab: false };
      if ('agree' in raw) H.agree = Boolean(raw.agree);
      if ('want' in raw) H.want = raw.want !== false;
      if (raw.can && typeof raw.can === 'object') H.can = { draw: Boolean(raw.can.draw), view: Boolean(raw.can.view) };
      if ('tab' in raw) H.tab = Boolean(raw.tab);
      socket.data.help = H;
      if (!H.agree) for (const l of [...this.links.values()].filter((x) => x.helperSid === socket.id)) this.stop(l, 'the helper stopped helping', { repair: true });
      const room = roomOf();
      if (room) {
        if (H.want === false) { const l = this.linkOf(socket.data.playerId, room.code); if (l && room.getPlayer(l.helped).socketId === socket.id) this.stop(l, 'they turned helping off', { noAuto: true }); }
        this.soon(room);
      }
      this.changed();
      this.helpingChanged(socket);
    });

    // a helper's page: its own frames a second, hidden or not, and each frame it's drawing
    socket.on('help:stats', (raw = {}) => {
      if (!raw || typeof raw !== 'object') return;
      const was = socket.data.helpStats || {};
      const fps = num(raw.fps, 0, 500);
      socket.data.helpStats = { fps, hidden: Boolean(raw.hidden), slow: fps != null && fps < OWN_FPS && this.carrying(socket.id) ? (was.slow || 0) + 1 : 0, at: Date.now() };
      for (const d of Array.isArray(raw.draws) ? raw.draws.slice(0, 6) : []) {
        const l = d && this.links.get(d.link);
        if (l && l.helperSid === socket.id) { l.drawFps = num(d.fps, 0, 240); }
      }
      const room = roomOf();
      if (room && (socket.data.helpStats.hidden || socket.data.helpStats.slow >= 3)) this.soon(room);
    });

    // the helped page: how its link is going (streaming, with the delay), or that it fell back and why
    socket.on('help:report', (raw = {}) => {
      const l = raw && this.links.get(raw.link);
      const room = l && this.manager.rooms.get(l.code);
      if (!l || !room || socket.data.playerId !== l.helped || (room.getPlayer(l.helped) || {}).socketId !== socket.id) return;
      if (raw.state === 'streaming') {
        l.state = 'streaming';
        l.delay = num(raw.delay, 0, 60000); l.fps = num(raw.fps, 0, 240); l.w = num(raw.w, 0, 8000); l.h = num(raw.h, 0, 8000);
        this.changed(room);
      } else if (raw.state === 'fell back') {
        const why = { delay: 'the delay was too long', stutter: 'the video stuttered', closed: 'the helper\'s connection closed', failed: 'no direct connection', off: 'they turned helping off' }[raw.why] || 'it fell back';
        const failed = raw.why === 'failed' && l.state !== 'streaming';
        this.stop(l, why, { failed, noAuto: ['delay', 'stutter', 'off'].includes(raw.why), repair: raw.why === 'closed' || failed });
      }
    });

    // the handshake, between a hidden frame and the page it's drawing for
    socket.on('help:signal', (raw = {}) => {
      const l = raw && this.links.get(raw.link);
      const room = l && this.manager.rooms.get(l.code);
      if (!l || !room) return;
      const d = raw.data || {};
      const data = d.sdp ? { sdp: cleanSdp(d.sdp) } : d.cand ? { cands: cleanCandidates(d.cand, socket.handshake.address) } : null;
      if (!data || (data.sdp === null) || (data.cands && !data.cands.length)) return;
      if (socket.id === l.drawSid) room.sendTo(l.helped, 'help:signal', { link: l.id, data });
      else if (socket.data.playerId === l.helped && (room.getPlayer(l.helped) || {}).socketId === socket.id) { const f = this.sock(l.drawSid); if (f) f.emit('help:signal', { link: l.id, data }); }
    });

    // a hidden frame joining with its token
    socket.on('help:join', ({ token } = {}, cb) => ack(cb, this.join(socket, token)));

    // the staff panel's Computers tab (staff only: players never see the computers or the links)
    const isStaff = () => Boolean(socket.data.profile && socket.data.profile.staff && this.manager.auth.isStaff(socket.data.auth));
    socket.on('help:all', (_d, cb) => ack(cb, isStaff() ? { ok: true, view: this.allView() } : { ok: false, error: 'Staff only.' }));
    socket.on('help:computers', ({ code } = {}, cb) => {
      if (!isStaff()) return ack(cb, { ok: false, error: 'Staff only.' });
      const room = this.manager.getRoom(code);
      if (!room) return ack(cb, { ok: false, error: 'No room with that code.' });
      ack(cb, { ok: true, view: this.view(room) });
    });

    // the helper page's Stop: every player it's carrying, now
    socket.on('help:stop', () => { for (const l of [...this.links.values()].filter((x) => x.helperSid === socket.id)) this.stop(l, 'the helper stopped helping', { repair: true }); });

    socket.on('disconnect', () => {
      if (socket.data.drawFor) {
        const l = this.links.get(socket.data.drawFor);
        if (l && l.drawSid === socket.id) { this.unmirror(l); l.drawSid = null; this.stop(l, 'the helper\'s frame closed', { repair: true }); }
      }
      for (const l of [...this.links.values()].filter((x) => x.helperSid === socket.id)) this.stop(l, 'the helper left', { repair: true });
      for (const r of this.manager.rooms.values()) if (r.helpPicks) for (const [pid, sid] of [...r.helpPicks]) if (sid === socket.id) r.helpPicks.delete(pid);
      this.changed();
    });
  }

  tabRoom(socket) {
    const H = socket.data.help || {};
    return H.room ? this.manager.rooms.get(H.room) || null : this.findRoomOf(socket.data.playerId);
  }

  /** A computer's power score changed: its room's panel, and maybe a pairing. */
  powerChanged(socket) {
    const room = (socket.data.roomCode && this.manager.rooms.get(socket.data.roomCode)) || (socket.data.help && socket.data.help.tab ? this.tabRoom(socket) : null);
    this.changed();
    if (room && room.status === 'playing') this.soon(room);
  }
}

Helping.capOf = capOf;
Helping.qualityFor = qualityFor;
Helping.cleanCandidates = cleanCandidates;
Helping.SLOW = SLOW;
module.exports = Helping;
