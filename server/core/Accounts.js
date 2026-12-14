'use strict';

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { cleanText } = require('./utils');

const FILE = process.env.BULLIS_ACCOUNTS_FILE || path.join(__dirname, '..', '..', 'data', 'accounts.json');
const SCRYPT = { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
const KEYLEN = 64;
const NAME_MIN = 2;
const PW_MIN = 6;
const PW_MAX = 128;
const WINDOW_MS = Number(process.env.BULLIS_SIGNIN_WINDOW_MS) || 15 * 60_000;
const FAILS_PER_NAME = 5;
const FAILS_PER_IP = 20;
const CREATES_PER_IP = 20;

const keyOf = (name) => String(name || '').normalize('NFKC').toLowerCase();
const scrypt = (pw, salt, opts = SCRYPT) => new Promise((resolve, reject) => {
  crypto.scrypt(String(pw).normalize('NFC'), salt, KEYLEN, opts, (err, key) => (err ? reject(err) : resolve(key)));
});

class Accounts {
  constructor(auth, file = null) {
    this.auth = auth;
    this.file = file || FILE;
    this.linked = false;
    this.data = { accounts: {} };
    this.fails = new Map();
    this.creates = new Map();
    this.load();
    this._dummy = { salt: crypto.randomBytes(16).toString('hex'), hash: crypto.randomBytes(KEYLEN).toString('hex'), ...SCRYPT };
  }

  load() {
    try {
      if (fs.existsSync(this.file)) {
        this.data = JSON.parse(fs.readFileSync(this.file, 'utf8'));
        this.data.accounts = this.data.accounts || {};
      }
    } catch (err) {
      console.warn('Could not read the accounts file:', err.message);
      this._readOnly = fs.existsSync(this.file);
    }
  }

  lockOut(on) {
    if (on === Boolean(this._kept)) return;
    if (on) { this._kept = this.data; this.data = { accounts: {} }; } else { this.data = this._kept; this._kept = null; }
  }

  save() {
    if (this._kept) return;
    if (this._readOnly) { console.warn('  ⚠️  Not saving accounts: the file was unreadable at startup.'); return; }
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    const tmp = `${this.file}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(this.data, null, 2), { mode: 0o600 });
    fs.renameSync(tmp, this.file);
  }

  get(id) {
    return (typeof id === 'string' && this.data.accounts[id]) || null;
  }

  byName(name) {
    const k = keyOf(name);
    return Object.values(this.data.accounts).find((a) => a.key === k) || null;
  }

  taken(name, exceptId = null) {
    const a = this.byName(name);
    return Boolean(a && a.id !== exceptId);
  }

  search(q = '', limit = 50) {
    const k = keyOf(cleanText(q, 20));
    return Object.values(this.data.accounts)
      .filter((a) => !k || a.key.includes(k))
      .sort((a, b) => (b.since || 0) - (a.since || 0))
      .slice(0, limit)
      .map((a) => ({ id: a.id, name: a.username, since: a.since || 0, last: a.last || 0, google: Boolean(a.google) }));
  }

  cleanName(raw) {
    const typed = String(raw || '').replace(/\s+/g, ' ').trim();
    const name = cleanText(raw, 20);
    if (name.length < NAME_MIN) throw new Error(`Usernames need at least ${NAME_MIN} characters.`);
    if (typed.length > 20) throw new Error('Usernames can be 20 characters at most.');
    return name;
  }

  checkPassword(pw) {
    if (typeof pw !== 'string' || pw.length < PW_MIN) throw new Error(`Passwords need at least ${PW_MIN} characters.`);
    if (pw.length > PW_MAX) throw new Error(`Passwords can be ${PW_MAX} characters at most.`);
    return pw;
  }

  async hash(pw) {
    const salt = crypto.randomBytes(16).toString('hex');
    const key = await scrypt(pw, salt);
    return { salt, hash: key.toString('hex'), N: SCRYPT.N, r: SCRYPT.r, p: SCRYPT.p };
  }

  async matches(pw, rec) {
    const key = await scrypt(pw, rec.salt, { N: rec.N, r: rec.r, p: rec.p, maxmem: SCRYPT.maxmem });
    const want = Buffer.from(rec.hash, 'hex');
    return key.length === want.length && crypto.timingSafeEqual(key, want);
  }

  _recent(map, k, windowMs) {
    const now = Date.now();
    const list = (map.get(k) || []).filter((t) => now - t < windowMs);
    if (list.length) map.set(k, list); else map.delete(k);
    return list;
  }

  lockedFor(name, ip) {
    const n = this._recent(this.fails, `n:${keyOf(name)}`, WINDOW_MS);
    const a = ip ? this._recent(this.fails, `ip:${ip}`, WINDOW_MS) : [];
    const until = Math.max(n.length >= FAILS_PER_NAME ? n[0] + WINDOW_MS : 0, a.length >= FAILS_PER_IP ? a[0] + WINDOW_MS : 0);
    return until ? Math.max(1, Math.ceil((until - Date.now()) / 60_000)) : 0;
  }

  _fail(name, ip) {
    const now = Date.now();
    for (const k of [`n:${keyOf(name)}`, ip && `ip:${ip}`].filter(Boolean)) this.fails.set(k, [...(this.fails.get(k) || []), now]);
  }

  clearFails(name) {
    this.fails.delete(`n:${keyOf(name)}`);
  }

  mayCreate(ip) {
    const list = this._recent(this.creates, ip || '?', 3600_000);
    if (list.length >= CREATES_PER_IP) return false;
    this.creates.set(ip || '?', [...list, Date.now()]);
    return true;
  }

  async create({ id, username, password, google = null }) {
    const pw = await this.hash(password);
    if (this.taken(username)) throw new Error('That username is taken.');
    if (this.get(id)) throw new Error('You already have an account.');
    const a = { id, username, key: keyOf(username), pw, pv: 1, since: Date.now(), last: Date.now() };
    if (google) a.google = google;
    this.data.accounts[id] = a;
    this.save();
    return a;
  }

  async signIn(name, password, ip) {
    const wait = this.lockedFor(name, ip);
    if (wait) return { ok: false, error: `Too many wrong tries. Try again in ${wait} minute${wait === 1 ? '' : 's'}.`, locked: true };
    let a = this.byName(cleanText(name, 40));
    this._fail(name, ip);
    const fits = typeof password === 'string' && password.length <= PW_MAX;
    let ok = fits && await this.matches(password, a ? a.pw : this._dummy).catch(() => false);
    if (!ok && fits && this.linked) {
      for (const other of Object.values(this.data.accounts).filter((x) => x.renamedFrom === keyOf(cleanText(name, 40)))) {
        if (await this.matches(password, other.pw).catch(() => false)) { a = other; ok = true; break; }
      }
    }
    if (!ok || !a) return { ok: false, error: 'Wrong username or password.' };
    this._unfail(name, ip);
    a.last = Date.now();
    this.save();
    return { ok: true, account: a };
  }

  _unfail(name, ip) {
    this.clearFails(name);
    if (!ip) return;
    const list = this.fails.get(`ip:${ip}`) || [];
    list.pop();
    if (list.length) this.fails.set(`ip:${ip}`, list); else this.fails.delete(`ip:${ip}`);
  }

  async setPassword(id, password) {
    const a = this.get(id);
    if (!a) throw new Error('No such account.');
    a.pw = await this.hash(this.checkPassword(password));
    a.pv = (a.pv || 1) + 1;
    if (this.linked) a.pwAt = Date.now();
    this.clearFails(a.username);
    this.save();
    return a;
  }

  rename(id, raw) {
    const a = this.get(id);
    if (!a) throw new Error('No such account.');
    const name = this.cleanName(raw);
    if (this.taken(name, id)) throw new Error(`The username "${name}" is taken.`);
    if (!a.ownName) a.ownName = a.username;
    a.username = name; a.key = keyOf(name);
    if (this.linked) { a.nameAt = Date.now(); delete a.renamedFrom; }
    if (keyOf(a.ownName) === a.key) delete a.ownName;
    this.save();
    return a;
  }

  restoreName(id) {
    const a = this.get(id);
    if (!a || !a.ownName) return null;
    if (this.taken(a.ownName, id)) throw new Error(`Their old username "${a.ownName}" belongs to someone else now.`);
    a.username = a.ownName; a.key = keyOf(a.ownName);
    if (this.linked) { a.nameAt = Date.now(); delete a.renamedFrom; }
    delete a.ownName;
    this.save();
    return a.username;
  }

  issue(a) {
    return this.auth.issue({ kind: 'account', aid: a.id, pv: a.pv || 1 });
  }

  resume(token) {
    const t = this.auth.resume(token);
    const a = t && t.kind === 'account' ? this.get(t.aid) : null;
    return a && (a.pv || 1) === t.pv ? a : null;
  }

  current(socket) {
    const s = socket.data.account;
    const a = s ? this.get(s.id) : null;
    return a && (a.pv || 1) === s.pv ? a : null;
  }
}

Accounts.keyOf = keyOf;

Accounts.ipOf = (socket) => {
  const addr = String(socket.handshake.address || '').replace(/^::ffff:/, '');
  const via = socket.handshake.headers['x-forwarded-for'];
  return via && /^(127\.0\.0\.1|::1)$/.test(addr) ? String(via).split(',')[0].trim() : addr;
};

module.exports = Accounts;
