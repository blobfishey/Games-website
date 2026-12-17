'use strict';

const fs = require('fs');
const path = require('path');
const { cleanText, randomId } = require('./utils');

const FILE = path.join(__dirname, '..', '..', 'data', 'hub.json');
const MODES = ['off', 'staff', 'everyone'];
const NAMES = { off: 'Off', staff: 'Real staff only', everyone: 'Everyone' };
const EMOTES = new Set(['wave', 'dance', 'eat', 'drink', 'pet', 'none']);
const LOBBY = 'lobby';
const FAR_Z = 100_000;
const TICK_MS = 100;
const HISTORY = 30;
const SPACE = /^(lobby|[A-Z]{4})$/;
const SEAT = /^[a-z0-9-]{1,32}$/;
const OFFICE_GAME = 'runfromverity';
const OFFICE = { x0: 10.15, x1: 16.6, z0: -3.2, z1: 4.2 };
const OFFICE_OUT = { x: 9.1, y: 0, z: 0.5 };
const inOffice = (x, z) => x > OFFICE.x0 && x < OFFICE.x1 && z > OFFICE.z0 && z < OFFICE.z1;

const num = (v, lo, hi) => (typeof v === 'number' && Number.isFinite(v) ? Math.round(Math.min(hi, Math.max(lo, v)) * 100) / 100 : null);

const SYNC_KEY = /^[a-z]{2,6}\.[a-z0-9]{1,14}$/;
const SYNC_FIELD = /^[a-z][a-zA-Z0-9]{0,11}$/;
const SYNC_WORD = /^[a-z0-9-]{1,24}$/;
const SYNC_BAD = Symbol('bad');
const FX_BYTES = 700;
const SET_BYTES = 400;
const SELF_BYTES = 120;
const SPACE_KEYS = 64;
const SELF_KEYS = 8;
const KIND_KEYS = 48;
const MAX_TTL = 600;

function scrub(v, depth = 0) {
  if (v === null || typeof v === 'boolean') return v;
  if (typeof v === 'number') { const n = num(v, -1e6, 1e6); return n === null ? SYNC_BAD : n; }
  if (typeof v === 'string') return SYNC_WORD.test(v) ? v : SYNC_BAD;
  if (typeof v !== 'object' || depth > 2) return SYNC_BAD;
  if (Array.isArray(v)) {
    if (v.length > 40) return SYNC_BAD;
    const out = [];
    for (const e of v) {
      const c = scrub(e, depth + 1);
      if (c === SYNC_BAD) return SYNC_BAD;
      out.push(c);
    }
    return out;
  }
  const keys = Object.keys(v);
  if (keys.length > 12) return SYNC_BAD;
  const out = {};
  for (const k of keys) {
    if (!SYNC_FIELD.test(k)) return SYNC_BAD;
    const c = scrub(v[k], depth + 1);
    if (c === SYNC_BAD) return SYNC_BAD;
    out[k] = c;
  }
  return out;
}

const fit = (v, max) => {
  const c = v === undefined ? null : scrub(v);
  return c !== SYNC_BAD && JSON.stringify(c).length <= max ? { v: c } : null;
};

function bucket(holder, key, max, windowMs) {
  const now = Date.now();
  const b = (holder[key] ||= { start: now, count: 0 });
  if (now - b.start >= windowMs) { b.start = now; b.count = 0; }
  b.count += 1;
  return b.count <= max;
}

class Hub {
  constructor({ io, manager, wallet = null, moderation, env = process.env }) {
    Object.assign(this, { io, manager, wallet, moderation });
    this.file = env.BULLIS_HUB_FILE || FILE;
    this.mode = this._read();
    this.members = new Map();
    this.history = new Map();
    this.chatTimes = new Map();
    this.states = new Map();
    this.epoch = Date.now();
    this.timer = null;
    this.ticks = 0;
    io.on('connection', (socket) => this.wire(socket));
  }

  _read() {
    try {
      const { mode } = JSON.parse(fs.readFileSync(this.file, 'utf8'));
      return MODES.includes(mode) ? mode : 'off';
    } catch { return 'off'; }
  }

  set(mode) {
    if (!MODES.includes(mode)) throw new Error('Unknown setting.');
    if (mode === this.mode) return false;
    const tmp = `${this.file}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify({ mode }, null, 2));
    fs.renameSync(tmp, this.file);
    this.mode = mode;
    this.push();
    return true;
  }

  staff(params = {}) {
    if (params.op !== 'set') return { log: null, mode: this.mode };
    const was = this.mode;
    const changed = this.set(String(params.mode));
    return { log: changed ? `3D lobby: ${NAMES[was]} → ${NAMES[this.mode]}` : null, mode: this.mode };
  }

  viewStaff(state, params = {}) {
    const was = state.hub || this.mode;
    if (params.op !== 'set') return { log: null, mode: was };
    const mode = String(params.mode);
    if (!MODES.includes(mode)) throw new Error('Unknown setting.');
    state.hub = mode;
    return { log: mode === was ? null : `3D lobby: ${NAMES[was]} → ${NAMES[mode]}`, mode };
  }

  mayUseClassic(socket) {
    const p = socket.data.profile;
    return Boolean(p && (p.staff || p.staffView));
  }

  _anyDeveloper() {
    for (const s of this.io.sockets.sockets.values()) if (this.manager.isDeveloper(s)) return true;
    return false;
  }

  sees(socket) {
    const p = socket.data.profile;
    if (!p || this.manager.updateRequired()) return false;
    if (this.mode === 'everyone' || this._anyDeveloper()) return true;
    return this.mode === 'staff' && this.manager.realStaff(socket);
  }

  push() {
    for (const s of this.io.sockets.sockets.values()) {
      if (s.data.profile) s.emit('hub:state', { on: this.sees(s), classic: this.mayUseClassic(s) });
    }
    this.sweep();
  }

  _banned(socket) {
    const p = socket.data.profile;
    if (!p || p.staff) return false;
    const base = socket.data.baseProfile;
    return Boolean(this.moderation.banFor(p.id, p.email, base && base.id));
  }

  _mayBe(socket, space) {
    if (!this.sees(socket) || this._banned(socket)) return false;
    return space === LOBBY || (socket.data.roomCode === space && this.manager.rooms.has(space));
  }

  _barred(socket, space) {
    if (space === LOBBY) return false;
    const room = this.manager.rooms.get(space);
    const p = socket.data.profile;
    return Boolean(room && room.gameId === OFFICE_GAME && (!p || room.hostId !== p.id));
  }

  _bounce(m) {
    Object.assign(m, OFFICE_OUT, { seat: null, dirty: true });
    m.socket.emit('hub:bounce', { x: OFFICE_OUT.x, z: OFFICE_OUT.z });
    if (!m.hidden) this._tell(m, 'hub:sit', { id: m.id, seat: null });
  }

  _look(socket) {
    const p = socket.data.profile;
    const e = this.wallet && this.wallet.data && this.wallet.data.players[p.id];
    const skins = (e && e.skins && e.skins.runfromverity) || {};
    return {
      name: p.name,
      color: p.color,
      elf: Boolean(skins.elf && skins.elf.on),
      crown: Boolean(skins.crown && skins.crown.on),
      staff: Boolean((p.staff || p.staffView) && !p.incognito),
    };
  }

  _hidden(socket) {
    const p = socket.data.profile;
    return Boolean(p && p.incognito && p.staff);
  }

  _public(m) {
    return {
      id: m.id,
      ...m.look,
      ...(m.space !== LOBBY ? { pid: m.socket.data.playerId } : {}),
      x: m.x, y: m.y, z: m.z, r: m.r,
      emote: m.emote,
      seat: m.seat,
      ...(m.mine && Object.keys(m.mine).length ? { st: m.mine } : {}),
    };
  }

  _clock() {
    return Math.round(Date.now() - this.epoch) / 1000;
  }

  _snap(space) {
    const map = this.states.get(space);
    const out = {};
    if (!map) return out;
    const now = Date.now();
    for (const [k, e] of map) {
      if (e.exp && e.exp <= now) { map.delete(k); continue; }
      out[k] = [e.v, e.exp ? Math.round((e.exp - now) / 10) / 100 : 0];
    }
    return out;
  }

  _in(space) {
    return [...this.members.values()].filter((m) => m.space === space);
  }

  _tell(m, event, data) {
    m.socket.to(`hub:${m.space}`).emit(event, data);
  }

  join(socket, data) {
    const space = data && typeof data.space === 'string' && SPACE.test(data.space) ? data.space : null;
    this.leave(socket);
    if (!space || !this._mayBe(socket, space)) return { ok: false, error: 'Not available right now.' };
    const look = this._look(socket);
    const m = {
      id: randomId(6), socket, space, look, hidden: this._hidden(socket), key: JSON.stringify(look),
      x: num(data.x, -200, 200) ?? 0, y: num(data.y, -20, 60) ?? 0, z: num(data.z, -200, space === LOBBY ? 200 : FAR_Z) ?? 0, r: num(data.r, -10, 10) ?? 0,
      emote: null, seat: null, dirty: false,
    };
    this.members.set(socket.id, m);
    socket.join(`hub:${space}`);
    if (inOffice(m.x, m.z) && this._barred(socket, space)) this._bounce(m);
    if (!m.hidden) this._tell(m, 'hub:enter', this._public(m));
    this._run();
    return {
      ok: true,
      you: m.id,
      players: this._in(space).filter((o) => o !== m && !o.hidden).map((o) => this._public(o)),
      chat: this.history.get(space) || [],
      sync: { t: this._clock(), state: this._snap(space) },
    };
  }

  leave(socket) {
    const m = this.members.get(socket.id);
    if (!m) return;
    this.members.delete(socket.id);
    if (!m.hidden) this._tell(m, 'hub:gone', { id: m.id });
    if (m.dart && !m.hidden) this._tell(m, 'hub:dart', { id: m.id, k: 'e' });
    socket.leave(`hub:${m.space}`);
    if (!this._in(m.space).length) this.states.delete(m.space);
    if (m.space !== LOBBY && !this._in(m.space).length) this.history.delete(m.space);
    if (!this.members.size && this.timer) { clearInterval(this.timer); this.timer = null; }
  }

  _run() {
    if (this.timer) return;
    this.timer = setInterval(() => this.tick(), TICK_MS);
    if (this.timer.unref) this.timer.unref();
  }

  sweep() {
    for (const m of [...this.members.values()]) {
      if (!this._mayBe(m.socket, m.space)) this.leave(m.socket);
    }
  }

  refresh(m) {
    const hidden = this._hidden(m.socket);
    const look = this._look(m.socket);
    const key = JSON.stringify(look);
    const changed = key !== m.key;
    m.look = look;
    m.key = key;
    if (hidden !== m.hidden) {
      m.hidden = hidden;
      if (hidden) this._tell(m, 'hub:gone', { id: m.id });
      else this._tell(m, 'hub:enter', this._public(m));
    } else if (changed && !hidden) {
      this._tell(m, 'hub:look', this._public(m));
    }
  }

  tick() {
    this.ticks += 1;
    const slow = this.ticks % 5 === 0;
    if (slow) {
      this.sweep();
      const now = Date.now();
      for (const map of this.states.values()) for (const [k, e] of map) if (e.exp && e.exp <= now) map.delete(k);
      for (const m of this.members.values()) {
        this.refresh(m);
        if ((inOffice(m.x, m.z) || m.seat?.startsWith('office')) && this._barred(m.socket, m.space)) this._bounce(m);
      }
    }
    const moved = new Map();
    for (const m of this.members.values()) {
      if (!m.dirty) continue;
      m.dirty = false;
      if (m.hidden || !m.socket.data.profile) continue;
      if (!moved.has(m.space)) moved.set(m.space, []);
      moved.get(m.space).push([m.id, m.x, m.y, m.z, m.r]);
    }
    for (const [space, list] of moved) this.io.to(`hub:${space}`).volatile.emit('hub:tick', list);
  }

  chat(socket, m, raw) {
    const p = socket.data.profile;
    let text = cleanText(raw, 300);
    if (!text) return;
    const warn = (t) => socket.emit('toast', { type: 'warn', text: t });
    const now = Date.now();
    const times = (this.chatTimes.get(p.id) || []).filter((t) => now - t < 5000);
    if (times.length >= 6) return void warn('Slow down! You are sending messages too fast.');
    times.push(now);
    this.chatTimes.set(p.id, times);
    if (this.chatTimes.size > 500) this.chatTimes.clear();
    if (text.startsWith('/') && !text.startsWith('//')) return void warn('Commands work inside game rooms.');
    const mutedUntil = this.moderation.mutedUntil(p.id);
    if (mutedUntil) {
      const mins = Math.ceil((mutedUntil - Date.now()) / 60_000);
      return void warn(`🔇 You're muted for ${mins} more minute${mins === 1 ? '' : 's'}.`);
    }
    if (text.startsWith('//')) text = text.slice(1);
    const msg = {
      id: randomId(4), from: m.id, name: p.name, color: p.color, text, ts: now,
      staff: Boolean(p.staffView && !p.incognito), verified: Boolean(p.verified),
    };
    const log = this.history.get(m.space) || [];
    log.push(msg);
    if (log.length > HISTORY) log.shift();
    this.history.set(m.space, log);
    this.io.to(`hub:${m.space}`).emit('hub:chat', msg);
  }

  wire(socket) {
    const ack = (cb, v) => typeof cb === 'function' && cb(v);
    const rates = {};
    const on = (event, max, windowMs, fn) => socket.on(event, (data, cb) => {
      if (!bucket(rates, event, max, windowMs)) return ack(cb, { ok: false, error: 'Slow down.' });
      return fn(data && typeof data === 'object' ? data : {}, cb);
    });
    const mine = () => {
      const m = this.members.get(socket.id);
      if (m && !this._mayBe(socket, m.space)) { this.leave(socket); return null; }
      return m || null;
    };

    on('hub:join', 20, 5000, (d, cb) => ack(cb, this.join(socket, d)));
    socket.on('hub:leave', () => this.leave(socket));
    on('hub:move', 25, 1000, (d) => {
      const m = mine();
      if (!m) return;
      const x = num(d.x, -200, 200); const y = num(d.y, -20, 60); const z = num(d.z, -200, m.space === LOBBY ? 200 : FAR_Z); const r = num(d.r, -10, 10);
      if (x == null || y == null || z == null || r == null) return;
      if (inOffice(x, z) && this._barred(socket, m.space)) return void this._bounce(m);
      Object.assign(m, { x, y, z, r, dirty: true });
      if (m.emote === 'wave') m.emote = null;
    });
    on('hub:emote', 4, 2000, (d) => {
      const m = mine();
      if (!m || !EMOTES.has(d.kind)) return;
      m.emote = d.kind === 'dance' ? 'dance' : null;
      if (!m.hidden) this._tell(m, 'hub:emote', { id: m.id, kind: d.kind });
    });
    on('hub:sit', 8, 2000, (d, cb) => {
      const m = mine();
      if (!m) return ack(cb, { ok: false });
      const seat = typeof d.seat === 'string' && SEAT.test(d.seat) ? d.seat : null;
      if (seat?.startsWith('office') && this._barred(socket, m.space)) return ack(cb, { ok: false, error: 'Only the host can sit there.' });
      if (seat && this._in(m.space).some((o) => o !== m && !o.hidden && o.seat === seat)) return ack(cb, { ok: false, error: 'Someone is sitting there.' });
      m.seat = seat;
      if (!m.hidden) this._tell(m, 'hub:sit', { id: m.id, seat });
      return ack(cb, { ok: true });
    });
    on('hub:chat', 12, 5000, (d) => {
      const m = mine();
      if (m && m.space === LOBBY) this.chat(socket, m, d.text);
    });
    on('hub:ball', 12, 1000, (d) => {
      const m = mine();
      if (!m || m.hidden) return;
      const i = num(d.i, 0, 7); const x = num(d.x, -20, 20); const z = num(d.z, -20, 20); const vx = num(d.vx, -12, 12); const vz = num(d.vz, -12, 12);
      if ([i, x, z, vx, vz].includes(null)) return;
      this._tell(m, 'hub:ball', { i: Math.round(i), x, z, vx, vz });
    });
    on('hub:dart', 14, 1000, (d) => {
      const m = mine();
      if (!m || m.hidden) return;
      if (d.k === 'r') {
        m.dart = false;
        return void this._tell(m, 'hub:dart', { id: m.id, k: 'r' });
      }
      const i = num(d.i, 0, 8); const x = num(d.x, -800, 800); const y = num(d.y, -800, 800);
      if (d.k !== 't' || [i, x, y].includes(null)) return;
      m.dart = true;
      this._tell(m, 'hub:dart', { id: m.id, name: m.look.name, k: 't', i: Math.round(i), x: Math.round(x), y: Math.round(y) });
    });
    on('hub:hockey', 40, 1000, (d) => {
      const m = mine();
      if (!m || !m.seat || !m.seat.startsWith('hockey-')) return;
      const k = num(d.k, 0, 2);
      if (k == null) return;
      const foe = this._in(m.space).find((o) => o !== m && o.seat && o.seat !== m.seat && o.seat.startsWith('hockey-'));
      if (!foe) return;
      let out = null;
      if (k === 0) {
        const f = [num(d.px, -3, 3), num(d.pz, -3, 3), num(d.vx, -12, 12), num(d.vz, -12, 12), num(d.ax, -3, 3), num(d.az, -3, 3), num(d.bx, -3, 3), num(d.bz, -3, 3), num(d.sa, 0, 20), num(d.sb, 0, 20), num(d.ph, 0, 2)];
        if (f.includes(null)) return;
        out = { px: f[0], pz: f[1], vx: f[2], vz: f[3], ax: f[4], az: f[5], bx: f[6], bz: f[7], sa: Math.round(f[8]), sb: Math.round(f[9]), ph: Math.round(f[10]) };
      } else if (k === 1) {
        const x = num(d.x, -3, 3); const z = num(d.z, -3, 3);
        if (x == null || z == null) return;
        out = { x, z };
      } else out = {};
      foe.socket.emit('hub:hockey', { from: m.id, k: Math.round(k), ...out });
    });
    on('hub:clock', 12, 1000, (d, cb) => ack(cb, { t: this._clock() }));
    on('hub:fx', 90, 1000, (d) => {
      const m = mine();
      if (!m || m.hidden || typeof d.k !== 'string' || !SYNC_KEY.test(d.k)) return;
      const kinds = (m.kinds ||= {});
      if (!kinds[d.k] && Object.keys(kinds).length >= KIND_KEYS) return;
      if (!bucket(kinds, d.k, 30, 1000)) return;
      const out = fit(d.d, FX_BYTES);
      if (!out) return;
      this._tell(m, 'hub:fx', { id: m.id, k: d.k, d: out.v });
    });
    on('hub:set', 30, 1000, (d) => {
      const m = mine();
      if (!m || m.hidden || typeof d.k !== 'string' || !SYNC_KEY.test(d.k)) return;
      const keys = (m.setKeys ||= {});
      if (!keys[d.k] && Object.keys(keys).length >= KIND_KEYS) return;
      if (!bucket(keys, d.k, 8, 1000)) return;
      const own = d.me === true;
      const gone = d.v === undefined || d.v === null;
      const out = gone ? { v: null } : fit(d.v, own ? SELF_BYTES : SET_BYTES);
      if (!out) return;
      if (own) {
        const st = (m.mine ||= {});
        if (gone) delete st[d.k];
        else if (d.k in st || Object.keys(st).length < SELF_KEYS) st[d.k] = out.v;
        else return;
        this._tell(m, 'hub:set', { id: m.id, k: d.k, v: out.v, me: true });
        return;
      }
      let map = this.states.get(m.space);
      if (!map) { map = new Map(); this.states.set(m.space, map); }
      const ttl = gone ? 0 : num(d.ttl, 0, MAX_TTL) || 0;
      if (gone) map.delete(d.k);
      else if (map.has(d.k) || map.size < SPACE_KEYS) map.set(d.k, { v: out.v, exp: ttl ? Date.now() + ttl * 1000 : 0 });
      else return;
      this._tell(m, 'hub:set', { id: m.id, k: d.k, v: out.v, ttl });
    });
    on('hub:room', 10, 5000, ({ code }, cb) => {
      const room = this.sees(socket) ? this.manager.getRoom(code) : null;
      ack(cb, room ? { ok: true, code: room.code, gameId: room.gameId, name: room.name } : { ok: false });
    });
    socket.on('disconnect', () => this.leave(socket));
  }
}

module.exports = Hub;
