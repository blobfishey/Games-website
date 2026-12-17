'use strict';

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const Owner = require('./Owner');
const W = require('./WebAuthn');

const ROOT = path.join(__dirname, '..', '..');
const DEFAULTS = {
  pin: path.join(ROOT, 'server', 'developer.pin'),
  set: path.join(ROOT, 'server', 'developer-set.json'),
  root: path.join(ROOT, 'data', 'developer-device.key'),
  server: path.join(ROOT, 'data', 'developer-server.key'),
  state: path.join(ROOT, 'data', 'developer-state.json'),
  issued: path.join(ROOT, 'data', 'developer-issued.json'),
};
const HOOKS = {
  pin: 'BULLIS_DEVELOPER_PIN_FILE',
  set: 'BULLIS_DEVELOPER_SET_FILE',
  root: 'BULLIS_DEVELOPER_ROOT_FILE',
  server: 'BULLIS_DEVELOPER_SERVER_FILE',
  state: 'BULLIS_DEVELOPER_STATE_FILE',
  issued: 'BULLIS_DEVELOPER_ISSUED_FILE',
};
const RECORD = 'developer/set';
const P = {
  set: 'bullis-developer-set-v2',
  code: 'bullis-developer-code-v2',
  request: 'bullis-developer-request-v2',
};
const SKEW_MS = 5 * 60_000;
const CODE_MS = 30 * 60_000;
const MAX_CREDS = 50;

function files(env = process.env) {
  const hooked = Owner.testHook(env);
  const out = {};
  for (const [k, def] of Object.entries(DEFAULTS)) out[k] = hooked && env[HOOKS[k]] ? env[HOOKS[k]] : def;
  return out;
}

const fingerprint = (spki) => crypto.createHash('sha256').update(spki).digest('hex');

function canonical(v) {
  if (v === null || typeof v !== 'object') return JSON.stringify(v);
  if (Array.isArray(v)) return `[${v.map(canonical).join(',')}]`;
  return `{${Object.keys(v).sort().filter((k) => v[k] !== undefined).map((k) => `${JSON.stringify(k)}:${canonical(v[k])}`).join(',')}}`;
}
const message = (prefix, body) => Buffer.from(`${prefix}\n${canonical(body)}`);

function readPrivate(file) {
  try {
    const key = crypto.createPrivateKey(fs.readFileSync(file, 'utf8'));
    return key.asymmetricKeyType === 'ed25519' ? key : null;
  } catch { return null; }
}

function writePrivate(file, key) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.tmp`;
  fs.rmSync(tmp, { force: true });
  fs.writeFileSync(tmp, key.export({ type: 'pkcs8', format: 'pem' }), { mode: 0o600, flag: 'wx' });
  fs.renameSync(tmp, file);
}

function publicOf(privateKey) {
  const spki = crypto.createPublicKey(privateKey).export({ type: 'spki', format: 'der' });
  return { spki, pub: spki.toString('base64url'), fp: fingerprint(spki) };
}

function publicFrom(pub) {
  try {
    const spki = Buffer.from(String(pub), 'base64url');
    const key = crypto.createPublicKey({ key: spki, format: 'der', type: 'spki' });
    return key.asymmetricKeyType === 'ed25519' ? { key, spki, pub: spki.toString('base64url'), fp: fingerprint(spki) } : null;
  } catch { return null; }
}

const sign = (key, prefix, body) => crypto.sign(null, message(prefix, body), key).toString('base64url');

function verifySig(key, prefix, body, sig) {
  try {
    const raw = Buffer.from(String(sig), 'base64url');
    return raw.length === 64 && crypto.verify(null, message(prefix, body), key, raw);
  } catch { return false; }
}

function readPin(file) {
  try {
    const [fp, pub, ...rest] = fs.readFileSync(file, 'utf8').trim().split(/\s+/);
    const key = publicFrom(pub);
    return !rest.length && key && /^[0-9a-f]{64}$/.test(fp) && W.same(key.fp, fp) ? key : null;
  } catch { return null; }
}

const pinText = (k) => `${k.fp} ${k.pub}\n`;

function serverKey(file, { create = true } = {}) {
  let key = readPrivate(file);
  if (!key && create && !fs.existsSync(file)) {
    key = crypto.generateKeyPairSync('ed25519').privateKey;
    writePrivate(file, key);
  }
  return key ? { key, ...publicOf(key) } : null;
}

const isInt = (n) => Number.isSafeInteger(n) && n >= 0;
const str = (s, max, re) => typeof s === 'string' && s.length > 0 && s.length <= max && (!re || re.test(s));
const ID_RE = /^[A-Za-z0-9_-]+$/;

function validCred(c) {
  if (!c || typeof c !== 'object') return false;
  if (!str(c.id, 1400, ID_RE) || !str(c.spki, 1200, ID_RE) || !Object.values(W.ALGS).includes(c.alg)) return false;
  if (!str(c.origin, 300) || W.rpIdFor(c.origin) !== c.rpId) return false;
  if (!str(c.server, 64, /^[0-9a-f]{64}$/) || !isInt(c.issuedAt)) return false;
  if (c.expires !== undefined && c.expires !== null && !isInt(c.expires)) return false;
  if (c.label !== undefined && !(typeof c.label === 'string' && c.label.length <= 60)) return false;
  return Boolean(W.keyFromSpki(c.spki, c.alg));
}

function verifySet(rootKey, record) {
  if (!rootKey || !record || typeof record !== 'object' || Array.isArray(record)) return null;
  const { sig, ...body } = record;
  if (body.creds === undefined) body.creds = [];
  if (body.v !== 2 || !isInt(body.serial) || body.serial < 1 || !isInt(body.issuedAt) || !Array.isArray(body.creds) || body.creds.length > MAX_CREDS) return null;
  if (!body.creds.every(validCred)) return null;
  if (!verifySig(rootKey.key, P.set, body, sig)) return null;
  return body;
}

function makeSet(rootPrivate, { serial, creds }) {
  const clean = creds.map((c) => Object.fromEntries(Object.entries(c).filter(([, v]) => v !== null && v !== undefined)));
  const body = { v: 2, serial, issuedAt: Date.now(), creds: clean };
  return { ...body, sig: sign(rootPrivate, P.set, body) };
}

function readSetFile(file) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return null; }
}

function writeJson(file, value, mode) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.tmp`;
  fs.writeFileSync(tmp, `${JSON.stringify(value, null, 2)}\n`, mode ? { mode } : undefined);
  fs.renameSync(tmp, file);
}

function liveCred(c, now = Date.now()) {
  if (c.issuedAt > now + SKEW_MS) return false;
  if (c.expires && now > c.expires + SKEW_MS) return false;
  return true;
}

function makeCode(rootPrivate, { origin, now = Date.now() }) {
  const body = { v: 2, origin, id: crypto.randomBytes(12).toString('base64url'), exp: now + CODE_MS };
  const text = Buffer.from(canonical(body)).toString('base64url');
  return `${text}.${sign(rootPrivate, P.code, body)}`;
}

function readCode(rootKey, code, { now = Date.now(), skew = SKEW_MS } = {}) {
  if (!rootKey || typeof code !== 'string' || code.length > 400) return null;
  const m = /^([A-Za-z0-9_-]{20,300})\.([A-Za-z0-9_-]{86})$/.exec(code.trim());
  if (!m) return null;
  let body;
  try { body = JSON.parse(Buffer.from(m[1], 'base64url').toString('utf8')); } catch { return null; }
  if (!body || body.v !== 2 || !str(body.origin, 300) || !W.rpIdFor(body.origin) || !str(body.id, 40, ID_RE) || !isInt(body.exp)) return null;
  if (!verifySig(rootKey.key, P.code, body, m[2])) return null;
  if (now > body.exp + skew) return null;
  return body;
}

const REQ_TAG = 'BDR2';

function makeRequest(server, body) {
  const full = { v: 2, ...body, server: server.pub };
  const sig = sign(server.key, P.request, full);
  return `${REQ_TAG}.${Buffer.from(canonical(full)).toString('base64url')}.${sig}`;
}

function readRequest(text) {
  const m = /^BDR2\.([A-Za-z0-9_-]{40,20000})\.([A-Za-z0-9_-]{86})$/.exec(String(text || '').replace(/\s+/g, ''));
  if (!m) return null;
  let body;
  try { body = JSON.parse(Buffer.from(m[1], 'base64url').toString('utf8')); } catch { return null; }
  if (!body || body.v !== 2) return null;
  const server = publicFrom(body.server);
  if (!server || !verifySig(server.key, P.request, body, m[2])) return null;
  return { body, server };
}

module.exports = {
  files, fingerprint, canonical, readPrivate, writePrivate, publicOf, publicFrom, sign, verifySig, readPin, pinText, serverKey,
  validCred, verifySet, makeSet, readSetFile, writeJson, liveCred, makeCode, readCode, makeRequest, readRequest,
  RECORD, P, SKEW_MS, CODE_MS, MAX_CREDS, DEFAULTS,
};
