'use strict';

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const Owner = require('./Owner');

const ROOT = path.join(__dirname, '..', '..');
const KEY_FILE = path.join(ROOT, 'data', 'developer-device.key');
const PIN_FILE = path.join(ROOT, 'server', 'developer.pin');
const RECORD = 'developer/device';
const PREFIX = 'bullis-developer-v1';
const RECORD_PREFIX = 'bullis-developer-record-v1';

function files(env = process.env) {
  const hooked = Owner.testHook(env);
  return {
    key: hooked && env.BULLIS_DEVICE_KEY_FILE ? env.BULLIS_DEVICE_KEY_FILE : KEY_FILE,
    pin: hooked && env.BULLIS_DEVELOPER_PIN_FILE ? env.BULLIS_DEVELOPER_PIN_FILE : PIN_FILE,
  };
}

const message = ({ sid, nonce, exp, origin }) => Buffer.from(`${PREFIX}\n${sid}\n${nonce}\n${exp}\n${origin}`);
const recordMessage = ({ pub, label, createdAt }) => Buffer.from(`${RECORD_PREFIX}\n${pub}\n${label}\n${createdAt}`);
const fingerprint = (spki) => crypto.createHash('sha256').update(spki).digest('hex');

function publicOf(privateKey) {
  const spki = crypto.createPublicKey(privateKey).export({ type: 'spki', format: 'der' });
  return { spki, pub: spki.toString('base64url'), fp: fingerprint(spki) };
}

function readPrivate(file) {
  try {
    const key = crypto.createPrivateKey(fs.readFileSync(file, 'utf8'));
    return key.asymmetricKeyType === 'ed25519' ? key : null;
  } catch { return null; }
}

function generate() {
  return crypto.generateKeyPairSync('ed25519').privateKey;
}

function writePrivate(file, key) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.tmp`;
  fs.rmSync(tmp, { force: true });
  fs.writeFileSync(tmp, key.export({ type: 'pkcs8', format: 'pem' }), { mode: 0o600, flag: 'wx' });
  fs.renameSync(tmp, file);
}

const sign = (key, data) => crypto.sign(null, data, key).toString('base64url');

function publicFrom(pub) {
  try {
    const spki = Buffer.from(String(pub), 'base64url');
    const key = crypto.createPublicKey({ key: spki, format: 'der', type: 'spki' });
    return key.asymmetricKeyType === 'ed25519' ? { key, spki, fp: fingerprint(spki) } : null;
  } catch { return null; }
}

function verify(key, data, sig) {
  try {
    const raw = Buffer.from(String(sig), 'base64url');
    return raw.length === 64 && crypto.verify(null, data, key, raw);
  } catch { return false; }
}

function readPin(file) {
  try {
    const [fp, pub] = fs.readFileSync(file, 'utf8').trim().split(/\s+/);
    const key = publicFrom(pub);
    return key && /^[0-9a-f]{64}$/.test(fp) && same(key.fp, fp) ? key : null;
  } catch { return null; }
}

const pinText = (record) => `${record.fp} ${record.pub}\n`;

const same = (a, b) => {
  const x = Buffer.from(String(a)); const y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
};

function record({ key, label, prevKey = null }) {
  const { spki, pub, fp } = publicOf(key);
  const createdAt = new Date().toISOString();
  const out = { v: 1, alg: 'ed25519', pub, fp, label, createdAt, sig: sign(key, recordMessage({ pub, label, createdAt })) };
  if (prevKey) out.prev = { fp: publicOf(prevKey).fp, sig: sign(prevKey, Buffer.from(`${RECORD_PREFIX}\nreplace\n${pub}`)) };
  return { record: out, spki };
}

module.exports = {
  files, message, recordMessage, publicOf, readPrivate, generate, writePrivate, sign, verify, publicFrom, readPin, same, record, pinText,
  RECORD, KEY_FILE, PIN_FILE,
};
