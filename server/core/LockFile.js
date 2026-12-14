'use strict';

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const FILE = 'server/lock.json';
const ROOT = path.join(__dirname, '..', '..');

const sha = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');
const whole = (n) => Number.isInteger(n) && n >= 1;

function parse(text) {
  try {
    const f = JSON.parse(text);
    if (!whole(f.epoch) || !whole(f.counter) || typeof f.publicKey !== 'string' || typeof f.code !== 'string' || f.code.length < 40) return { bad: true };
    return { epoch: f.epoch, counter: f.counter, publicKey: f.publicKey, code: f.code, owner: String(f.owner || '') };
  } catch { return { bad: true }; }
}

function read(root = ROOT) {
  let text;
  try { text = fs.readFileSync(path.join(root, FILE), 'utf8'); } catch (err) { return err.code === 'ENOENT' ? null : { bad: true }; }
  return parse(text);
}

const format = (f) => `${JSON.stringify({ epoch: f.epoch, counter: f.counter, publicKey: f.publicKey, code: f.code, owner: f.owner }, null, 2)}\n`;

const newKey = () => crypto.generateKeyPairSync('ed25519').privateKey.export({ type: 'pkcs8', format: 'pem' });
const publicOf = (privatePem) => crypto.createPublicKey(privatePem).export({ type: 'spki', format: 'der' }).toString('base64');

function sign(privatePem, body) {
  const data = JSON.stringify(body);
  return { data, sig: crypto.sign(null, Buffer.from(data), privatePem).toString('base64') };
}

function verify(publicKey, record) {
  try {
    const key = crypto.createPublicKey({ key: Buffer.from(publicKey, 'base64'), type: 'spki', format: 'der' });
    if (!crypto.verify(null, Buffer.from(record.data), key, Buffer.from(record.sig, 'base64'))) return null;
    const body = JSON.parse(record.data);
    return whole(body.epoch) && whole(body.counter) ? body : null;
  } catch { return null; }
}

module.exports = { FILE, read, parse, format, newKey, publicOf, sign, verify, sha };
