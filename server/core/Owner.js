'use strict';

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { loadConfig } = require('./CloudDb');
const LockFile = require('./LockFile');

const ROOT = path.join(__dirname, '..', '..');
const DATA_DIR = path.join(ROOT, 'data');
const KEY_FILE = path.join(DATA_DIR, 'owner.key');
const HASH_FILE = path.join(ROOT, 'server', 'owner.hash');
const SCRYPT = { N: 2 ** 16, r: 8, p: 1, maxmem: 128 * 1024 * 1024 };
const hashOf = (key, salt) => crypto.scryptSync(key, salt, 64, SCRYPT);

const testData = (env) => [env.BULLIS_ACCOUNTS_FILE, env.BULLIS_WALLET_FILE].every((f) => f && !path.resolve(f).toLowerCase().startsWith(`${DATA_DIR.toLowerCase()}${path.sep}`));

function testHook(env, locked = LockFile.read(ROOT) !== null) {
  if (locked || !testData(env)) return false;
  const cloud = loadConfig(env);
  if (cloud.off || cloud.error) return true;
  try {
    const u = new URL(cloud.databaseURL);
    return u.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(u.hostname);
  } catch { return false; }
}

function matches(keyFile, hashFile) {
  try {
    const key = fs.readFileSync(keyFile, 'utf8').trim();
    const [salt, hash] = fs.readFileSync(hashFile, 'utf8').trim().split(':').map((h) => Buffer.from(h, 'hex'));
    if (!key || !salt.length || hash.length !== 64) return false;
    return crypto.timingSafeEqual(hashOf(key, salt), hash);
  } catch { return false; }
}

function files(env = process.env) {
  const key = Boolean(env.BULLIS_OWNER_KEY_FILE) && testData(env);
  const hash = Boolean(env.BULLIS_OWNER_HASH_FILE) && testHook(env);
  return { key: key ? env.BULLIS_OWNER_KEY_FILE : KEY_FILE, hash: hash ? env.BULLIS_OWNER_HASH_FILE : HASH_FILE };
}

const hooked = (env = process.env) => path.resolve(files(env).hash) !== HASH_FILE;

function make(keyFile, hashFile) {
  const key = `owner-${crypto.randomBytes(32).toString('base64url')}`;
  const salt = crypto.randomBytes(16);
  fs.mkdirSync(path.dirname(keyFile), { recursive: true });
  fs.rmSync(keyFile, { force: true });
  fs.writeFileSync(keyFile, `${key}\n`, { mode: 0o600, flag: 'wx' });
  fs.writeFileSync(hashFile, `${salt.toString('hex')}:${hashOf(key, salt).toString('hex')}\n`);
}

const isOwner = (env = process.env) => { const f = files(env); return matches(f.key, f.hash); };

module.exports = { isOwner, matches, make, files, testHook, hooked, KEY_FILE, HASH_FILE };
