'use strict';

const crypto = require('crypto');
const DeviceKey = require('./DeviceKey');

const NONCE_MS = 30_000;
const MAX_PENDING = 3;
const MAX_TOTAL = 500;
const PRUNE_MS = 15_000;
const RATE = { windowMs: 60_000, max: 8 };

const clean = (o) => String(o || '').trim().toLowerCase().replace(/\/+$/, '');
const shape = (s, re) => typeof s === 'string' && re.test(s);
const identOf = (a) => (a ? [a.kind, a.email, a.sub, a.keyVersion].join('|') : '');

class Developer {
  constructor({ io, manager, auth, moderation, staff, origins, env = process.env }) {
    Object.assign(this, { io, manager, auth, moderation, staff, origins, env });
    this.sid = crypto.randomBytes(16).toString('hex');
    this.pending = new Map();
    io.on('connection', (socket) => this._wire(socket));
    setInterval(() => this._prune(), PRUNE_MS).unref();
  }

  _prune() {
    const now = Date.now();
    for (const [k, v] of this.pending) if (v.exp < now) this.pending.delete(k);
  }

  holder() {
    return Boolean(DeviceKey.readPrivate(DeviceKey.files(this.env).key));
  }

  allowed(origin) {
    const o = clean(origin);
    if (!o) return false;
    const x = this.origins();
    const https = (x.tunnel && clean(x.tunnel).startsWith('https://')) ? [x.tunnel] : [];
    const list = [...x.local, ...https, ...x.extra, ...(this.holder() ? [] : x.lan)];
    return list.some((e) => clean(e) === o);
  }

  _limited(socket) {
    const now = Date.now();
    const r = (socket.data.devRate ||= { start: now, n: 0 });
    if (now - r.start > RATE.windowMs) { r.start = now; r.n = 0; }
    r.n += 1;
    return r.n > RATE.max;
  }

  challenge(socket) {
    this._prune();
    if (this.pending.size >= MAX_TOTAL) return null;
    const mine = [...this.pending].filter(([, v]) => v.socketId === socket.id);
    if (mine.length >= MAX_PENDING) this.pending.delete(mine[0][0]);
    const nonce = crypto.randomBytes(24).toString('base64url');
    const exp = Date.now() + NONCE_MS;
    this.pending.set(nonce, { socketId: socket.id, exp, ident: identOf(socket.data.auth) });
    return { sid: this.sid, nonce, exp };
  }

  async prove(socket, { nonce, origin, sig } = {}) {
    if (!shape(nonce, /^[A-Za-z0-9_-]{20,64}$/)) return false;
    const entry = this.pending.get(nonce);
    this.pending.delete(nonce);
    if (!entry || entry.socketId !== socket.id || entry.exp < Date.now()) return false;
    if (!this.manager.maySeeStaff(socket) || identOf(socket.data.auth) !== entry.ident) return false;
    const seen = clean(socket.handshake && socket.handshake.headers && socket.handshake.headers.origin);
    const signed = clean(origin);
    if (!signed || (seen && signed !== seen) || !this.allowed(signed)) return false;
    if (typeof sig !== 'string' || sig.length > 200) return false;
    const pin = DeviceKey.readPin(DeviceKey.files(this.env).pin);
    if (!pin) return false;
    if (!DeviceKey.verify(pin.key, DeviceKey.message({ sid: this.sid, nonce, exp: entry.exp, origin: signed }), sig)) return false;
    return { ident: entry.ident };
  }

  grant(socket) {
    const was = socket.data.profile || {};
    socket.data.developer = true;
    const p = this.manager.refreshProfile(socket);
    this.moderation.record(this.staff.staffName(socket), 'Developer mode on', '', { dev: true });
    socket.emit('developer:state', { developer: true });
    if (p && (Boolean(was.staff) !== Boolean(p.staff) || Boolean(was.staffView) !== Boolean(p.staffView))) socket.emit('auth:changed');
    if (this.manager.hub) this.manager.hub.push();
  }

  _wire(socket) {
    const deny = (cb) => typeof cb === 'function' && cb({ ok: false });
    socket.on('developer:challenge', (_d, cb) => {
      if (typeof cb !== 'function') return;
      if (this.manager.updateRequired() || !this.manager.maySeeStaff(socket) || this._limited(socket)) return deny(cb);
      const c = this.challenge(socket);
      if (!c) return deny(cb);
      cb({ ok: true, ...c });
    });
    socket.on('developer:prove', async (data, cb) => {
      if (typeof cb !== 'function') return;
      if (this.manager.updateRequired() || this._limited(socket)) return deny(cb);
      let good = false;
      try { good = await this.prove(socket, data && typeof data === 'object' ? data : {}); } catch { good = false; }
      if (!good || !this.manager.maySeeStaff(socket) || identOf(socket.data.auth) !== good.ident) return deny(cb);
      this.grant(socket);
      cb({ ok: true });
    });
  }
}

module.exports = Developer;
