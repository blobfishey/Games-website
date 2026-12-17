'use strict';

const crypto = require('crypto');
const fs = require('fs');
const Owner = require('./Owner');
const T = require('./DeveloperTrust');
const W = require('./WebAuthn');

const NONCE_MS = 30_000;
const CREATE_MS = 120_000;
const MAX_PENDING = 3;
const MAX_TOTAL = 500;
const PRUNE_MS = 15_000;
const RATE = { windowMs: 60_000, max: 10 };
const CLOUD_MS = 20_000;
const FORCE_MS = 3000;
const POLL_MS = 60_000;

const identOf = (a) => (a ? [a.kind, a.email, a.sub, a.keyVersion].join('|') : '');
const originOf = (socket) => {
  const o = socket.handshake && socket.handshake.headers && socket.handshake.headers.origin;
  return typeof o === 'string' && W.rpIdFor(o) ? o : null;
};
const noOrigin = (socket) => {
  const o = socket.handshake && socket.handshake.headers && socket.handshake.headers.origin;
  return { ok: false, error: o ? 'origin' : 'no-origin' };
};

class Developer {
  constructor({ io, manager, moderation, staff, lock = null, env = process.env, log = console.log }) {
    Object.assign(this, { io, manager, moderation, staff, lock, env, log });
    this.f = T.files(env);
    this.nonceMs = (Owner.testHook(env) && Number(env.BULLIS_DEVELOPER_NONCE_MS)) || NONCE_MS;
    this.rate = (Owner.testHook(env) && Number(env.BULLIS_DEVELOPER_RATE)) || RATE.max;
    this.pending = new Map();
    this.pin = T.readPin(this.f.pin);
    try { this.server = T.serverKey(this.f.server); } catch { this.server = null; }
    this.state = this._readState();
    this.current = null;
    this.cloudAt = 0;
    this.fetching = null;
    this._loadLocal();
    io.on('connection', (socket) => this._wire(socket));
    setInterval(() => this._prune(), PRUNE_MS).unref();
    setInterval(() => this.refresh(true).catch(() => {}), POLL_MS).unref();
  }

  _readState() {
    try {
      const s = JSON.parse(fs.readFileSync(this.f.state, 'utf8'));
      return {
        serial: Number.isSafeInteger(s.serial) ? s.serial : 0,
        set: s.set && typeof s.set === 'object' ? s.set : null,
        counters: s.counters && typeof s.counters === 'object' ? s.counters : {},
        codes: s.codes && typeof s.codes === 'object' ? s.codes : {},
      };
    } catch { return { serial: 0, set: null, counters: {}, codes: {} }; }
  }

  _saveState() {
    const now = Date.now();
    for (const [k, exp] of Object.entries(this.state.codes)) if (!(exp > now - T.SKEW_MS)) delete this.state.codes[k];
    try { T.writeJson(this.f.state, this.state, 0o600); } catch (err) { this.log(`   🧑‍💻 Developer: could not save ${this.f.state} (${err.code || err.message}).`); }
  }

  ready() {
    return Boolean(this.pin && this.server);
  }

  floor() {
    const tracked = this.pin ? T.verifySet(this.pin, T.readSetFile(this.f.set)) : null;
    return Math.max(this.state.serial || 0, tracked ? tracked.serial : 0);
  }

  _loadLocal() {
    if (!this.pin) return;
    for (const record of [this.state.set, T.readSetFile(this.f.set)]) this.adopt(record, { quiet: true });
  }

  adopt(record, { quiet = false } = {}) {
    if (!this.pin) return false;
    const body = T.verifySet(this.pin, record);
    if (!body || body.serial < this.floor()) return false;
    if (this.current && body.serial <= this.current.serial) return false;
    this.current = body;
    if (body.serial > (this.state.serial || 0) || !this.state.set || this.state.set.serial !== body.serial) {
      this.state.serial = Math.max(this.state.serial || 0, body.serial);
      this.state.set = record;
      this._saveState();
    }
    if (!quiet) this._recheck();
    return true;
  }

  async refresh(force = false) {
    if (!this.pin) return;
    this.adopt(T.readSetFile(this.f.set));
    const db = this.lock && this.lock.db;
    if (!db || Date.now() - this.cloudAt < (force ? FORCE_MS : CLOUD_MS)) return;
    this.fetching ||= (async () => {
      try {
        const record = await db.get(T.RECORD);
        this.cloudAt = Date.now();
        this.adopt(record);
      } catch { this.cloudAt = Date.now(); }
    })().finally(() => { this.fetching = null; });
    await this.fetching;
  }

  creds(origin) {
    if (!this.ready() || !this.current || !origin) return [];
    const now = Date.now();
    return this.current.creds.filter((c) => c.server === this.server.fp && c.origin === origin && T.liveCred(c, now));
  }

  _recheck() {
    for (const s of this.io.sockets.sockets.values()) {
      if (s.data.developer !== true) continue;
      if (this.creds(originOf(s)).some((c) => c.id === s.data.developerCred)) continue;
      this.drop(s);
    }
  }

  drop(socket) {
    const was = socket.data.profile || {};
    this.manager._dropDeveloper(socket);
    socket.data.developerCred = null;
    const p = this.manager.refreshProfile(socket);
    socket.emit('developer:state', { developer: false });
    if (p && (Boolean(was.staff) !== Boolean(p.staff) || Boolean(was.staffView) !== Boolean(p.staffView))) socket.emit('auth:changed');
  }

  _prune() {
    const now = Date.now();
    for (const [k, v] of this.pending) if (v.exp < now) this.pending.delete(k);
  }

  _limited(socket) {
    const now = Date.now();
    const r = (socket.data.devRate ||= { start: now, n: 0 });
    if (now - r.start > RATE.windowMs) { r.start = now; r.n = 0; }
    r.n += 1;
    return r.n > this.rate;
  }

  _issue(socket, extra) {
    this._prune();
    if (this.pending.size >= MAX_TOTAL) return null;
    const mine = [...this.pending].filter(([, v]) => v.socketId === socket.id);
    if (mine.length >= MAX_PENDING) this.pending.delete(mine[0][0]);
    const nonce = crypto.randomBytes(32).toString('base64url');
    this.pending.set(nonce, { socketId: socket.id, ident: identOf(socket.data.auth), ...extra });
    return nonce;
  }

  _take(socket, nonce, kind) {
    if (typeof nonce !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(nonce)) return null;
    const entry = this.pending.get(nonce);
    this.pending.delete(nonce);
    if (!entry || entry.kind !== kind || entry.socketId !== socket.id || entry.exp < Date.now()) return null;
    if (!this.manager.maySeeStaff(socket) || identOf(socket.data.auth) !== entry.ident) return null;
    if (originOf(socket) !== entry.origin) return null;
    return entry;
  }

  status(socket) {
    const origin = originOf(socket);
    return {
      ok: true,
      developer: this.manager.isDeveloper(socket),
      ready: this.ready(),
      origin,
      why: origin ? null : noOrigin(socket).error,
      enrolled: this.creds(origin).length,
    };
  }

  challenge(socket) {
    const origin = originOf(socket);
    if (!origin) return noOrigin(socket);
    const creds = this.creds(origin);
    if (!creds.length) return { ok: false, error: 'none' };
    const exp = Date.now() + this.nonceMs;
    const nonce = this._issue(socket, { kind: 'get', origin, exp });
    if (!nonce) return { ok: false, error: 'busy' };
    return { ok: true, challenge: nonce, rpId: creds[0].rpId, allow: creds.map((c) => c.id), exp, timeout: this.nonceMs };
  }

  prove(socket, d) {
    const entry = this._take(socket, d.challenge, 'get');
    if (!entry) return null;
    const cred = this.creds(entry.origin).find((c) => c.id === d.id);
    if (!cred) return null;
    const got = W.verifyAssertion(d, { challenge: d.challenge, origin: entry.origin, cred });
    if (!got) return null;
    if (!W.counterOk(this.state.counters[cred.id], got.counter)) return null;
    this.state.counters[cred.id] = got.counter;
    this._saveState();
    return { cred, ident: entry.ident };
  }

  grant(socket, cred) {
    const was = socket.data.profile || {};
    socket.data.developer = true;
    socket.data.developerCred = cred.id;
    const p = this.manager.refreshProfile(socket);
    this.moderation.record(this.staff.staffName(socket), 'Developer mode on', cred.label ? `passkey "${cred.label}"` : '', { dev: true });
    socket.emit('developer:state', { developer: true });
    if (p && (Boolean(was.staff) !== Boolean(p.staff) || Boolean(was.staffView) !== Boolean(p.staffView))) socket.emit('auth:changed');
  }

  enrollStart(socket, d) {
    const origin = originOf(socket);
    if (!origin) return noOrigin(socket);
    if (!this.ready()) return { ok: false, error: 'not-ready' };
    const code = T.readCode(this.pin, typeof d.code === 'string' ? d.code : '');
    if (!code) return { ok: false, error: 'code' };
    if (code.origin !== origin) return { ok: false, error: 'code-origin', codeOrigin: code.origin };
    if (this.state.codes[code.id]) return { ok: false, error: 'code-used' };
    const exp = Date.now() + CREATE_MS;
    const nonce = this._issue(socket, { kind: 'create', origin, exp, code: d.code.trim(), codeId: code.id, codeExp: code.exp });
    if (!nonce) return { ok: false, error: 'busy' };
    return {
      ok: true,
      challenge: nonce,
      rp: { id: W.rpIdFor(origin), name: 'Bullis Games' },
      user: { id: crypto.randomBytes(16).toString('base64url'), name: 'bullis-developer', displayName: 'Bullis Games developer' },
      algs: [W.ALGS.ES256, W.ALGS.EdDSA, W.ALGS.RS256],
      exclude: this.creds(origin).map((c) => c.id),
      timeout: CREATE_MS - 5000,
    };
  }

  enrollFinish(socket, d) {
    const entry = this._take(socket, d.challenge, 'create');
    if (!entry) return null;
    if (this.state.codes[entry.codeId]) return null;
    const reg = W.verifyRegistration(d, { challenge: d.challenge, origin: entry.origin });
    if (!reg) return null;
    this.state.codes[entry.codeId] = entry.codeExp;
    this._saveState();
    const request = T.makeRequest(this.server, {
      origin: reg.origin, rpId: reg.rpId, code: entry.code, at: Date.now(),
      cred: { id: reg.id, spki: reg.spki, alg: reg.alg },
      cd: d.clientDataJSON, ao: d.attestationObject,
    });
    this.moderation.record(this.staff.staffName(socket), 'Developer passkey made', `waiting to be certified (${reg.id.slice(0, 10)}…)`);
    return { request, id: reg.id };
  }

  _wire(socket) {
    const on = (event, fn) => socket.on(event, async (data, cb) => {
      if (typeof cb !== 'function') return;
      const locked = this.manager.updateRequired();
      if (locked) return cb(locked);
      if (!this.manager.maySeeStaff(socket)) return cb({ ok: false, error: 'staff' });
      if (this._limited(socket)) return cb({ ok: false, error: 'rate' });
      let out;
      try { out = await fn(data && typeof data === 'object' ? data : {}); } catch { out = { ok: false, error: 'failed' }; }
      cb(out);
    });
    on('developer:status', async () => { await this.refresh(true); return this.status(socket); });
    on('developer:challenge', async () => {
      await this.refresh();
      if (!this.creds(originOf(socket)).length) await this.refresh(true);
      return this.challenge(socket);
    });
    on('developer:prove', async (d) => {
      const good = this.prove(socket, d);
      if (!good || !this.manager.maySeeStaff(socket) || identOf(socket.data.auth) !== good.ident) return { ok: false, error: 'proof' };
      this.grant(socket, good.cred);
      return { ok: true };
    });
    on('developer:enrollStart', async (d) => this.enrollStart(socket, d));
    on('developer:enrollFinish', async (d) => {
      const out = this.enrollFinish(socket, d);
      return out ? { ok: true, ...out } : { ok: false, error: 'register' };
    });
  }

  line() {
    if (!this.pin) return '   🧑‍💻 Developer: no root pin (server/developer.pin), so nobody is Developer here.';
    if (!this.server) return '   🧑‍💻 Developer: this server has no key (data/developer-server.key), so nobody is Developer here.';
    const n = this.current ? this.current.creds.filter((c) => c.server === this.server.fp).length : 0;
    return `   🧑‍💻 Developer passkeys for this server: ${n}${this.current ? ` (set #${this.current.serial})` : ''}.`;
  }
}

module.exports = Developer;
