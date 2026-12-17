'use strict';

const fs = require('fs');
const http = require('http');
const Owner = require('./Owner');
const DeviceKey = require('./DeviceKey');

const DEFAULT_PORT = 47381;
const RATE = { windowMs: 60_000, max: 15, origins: 500 };
const BODY_MAX = 1024;
const OWNER_TTL_MS = 60_000;
const SKEW_MS = 300_000;
const testy = (env) => Object.keys(env).some((k) => env[k] && (k === 'BULLIS_STAFF_LOG' || /^BULLIS_(?!CLOUD_)\w+_FILE$/.test(k)));

const stamp = (f) => { try { return fs.statSync(f).mtimeMs; } catch { return 0; } };
const bareOrigin = (o) => { try { const u = new URL(o); return ['http:', 'https:'].includes(u.protocol) && u.origin === o.toLowerCase() && !u.username && !u.password ? u.origin : null; } catch { return null; } };

function start({ env = process.env, log = console.log } = {}) {
  const port = Number(env.BULLIS_SIGNER_PORT) || DEFAULT_PORT;
  if (testy(env) && !env.BULLIS_SIGNER_PORT) return null;
  if (!Owner.isOwner(env) || !DeviceKey.readPrivate(DeviceKey.files(env).key)) return null;

  let owner = { at: 0, stamps: '', ok: false };
  const ownerHere = () => {
    const f = Owner.files(env);
    const stamps = `${stamp(f.key)}:${stamp(f.hash)}`;
    if (owner.stamps !== stamps || Date.now() - owner.at > OWNER_TTL_MS) owner = { at: Date.now(), stamps, ok: Owner.isOwner(env) };
    return owner.ok;
  };
  const hosts = new Set([`127.0.0.1:${port}`, `localhost:${port}`]);
  const rates = new Map();
  const limited = (origin) => {
    const now = Date.now();
    let r = rates.get(origin);
    if (!r || now - r.start > RATE.windowMs) {
      if (rates.size >= RATE.origins) for (const [k, v] of rates) if (now - v.start > RATE.windowMs) rates.delete(k);
      if (rates.size >= RATE.origins) rates.delete(rates.keys().next().value);
      r = { start: now, n: 0 };
      rates.set(origin, r);
    }
    r.n += 1;
    return r.n > RATE.max;
  };

  const server = http.createServer((req, res) => {
    const h = req.headers;
    const origin = bareOrigin(String(h.origin || ''));
    const send = (status, body, extra = {}) => {
      res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', vary: 'Origin', ...extra });
      res.end(body === null ? '' : JSON.stringify(body));
    };
    const cors = origin ? { 'access-control-allow-origin': origin } : {};
    if (!hosts.has(String(h.host || '').toLowerCase()) || h.forwarded || Object.keys(h).some((k) => k.startsWith('x-forwarded-'))) return send(403, { ok: false });
    if (!origin) return send(403, { ok: false });
    if (req.method === 'OPTIONS') {
      const private_ = h['access-control-request-private-network'] === 'true' ? { 'access-control-allow-private-network': 'true' } : {};
      return send(204, null, {
        ...cors, ...private_, 'access-control-allow-methods': 'POST', 'access-control-allow-headers': 'content-type', 'access-control-max-age': '60',
      });
    }
    if (req.method !== 'POST' || req.url !== '/sign' || !/^application\/json\b/i.test(String(h['content-type'] || ''))) return send(404, { ok: false });
    if (limited(origin)) return send(429, { ok: false }, cors);
    const chunks = []; let size = 0; let dead = false;
    req.on('data', (c) => {
      size += c.length;
      if (size > BODY_MAX) { dead = true; req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => {
      if (dead) return;
      let body;
      try { body = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { return send(400, { ok: false }, cors); }
      const { sid, nonce, exp } = body && typeof body === 'object' ? body : {};
      const now = Date.now();
      if (typeof sid !== 'string' || !/^[0-9a-f]{32}$/.test(sid) || typeof nonce !== 'string' || !/^[A-Za-z0-9_-]{20,64}$/.test(nonce)
        || !Number.isInteger(exp) || Math.abs(exp - now) > SKEW_MS) return send(400, { ok: false }, cors);
      if (!ownerHere()) return send(403, { ok: false }, cors);
      const key = DeviceKey.readPrivate(DeviceKey.files(env).key);
      if (!key) return send(403, { ok: false }, cors);
      return send(200, { ok: true, origin, sig: DeviceKey.sign(key, DeviceKey.message({ sid, nonce, exp, origin })) }, cors);
    });
  });
  server.on('error', (err) => log(`   🧑‍💻 Developer signer did NOT start (${err.code || err.message}): Developer mode will not work from this computer. ${err.code === 'EADDRINUSE' ? `Port ${port} is already in use (another copy of the game running here?).` : ''}`));
  server.listen(port, '127.0.0.1', () => log('   🧑‍💻 Developer signer: ready (this computer only).'));
  return server;
}

module.exports = { start, DEFAULT_PORT };
