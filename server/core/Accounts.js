'use strict';

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { cleanText } = require('./utils');

// Override with BULLIS_ACCOUNTS_FILE (tests: a temp file, never the real accounts).
const FILE = process.env.BULLIS_ACCOUNTS_FILE || path.join(__dirname, '..', '..', 'data', 'accounts.json');
const SCRYPT = { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
const KEYLEN = 64;
const NAME_MIN = 2;
const PW_MIN = 6;
const PW_MAX = 128;
// failed sign-ins: per username and per address, in a sliding window (BULLIS_SIGNIN_WINDOW_MS for tests)
const WINDOW_MS = Number(process.env.BULLIS_SIGNIN_WINDOW_MS) || 15 * 60_000;
const FAILS_PER_NAME = 5;
const FAILS_PER_IP = 20;
const CREATES_PER_IP = 20; // per hour

const keyOf = (name) => String(name || '').normalize('NFKC').toLowerCase();
const scrypt = (pw, salt, opts = SCRYPT) => new Promise((resolve, reject) => {
  crypto.scrypt(String(pw).normalize('NFC'), salt, KEYLEN, opts, (err, key) => (err ? reject(err) : resolve(key)));
});

/**
 * Accounts: a username (it's their name) and a password, so their money, unlocks and stats follow them to any
 * browser. Passwords are kept only as salted scrypt hashes. No email, so no reset by email: staff set a new one
 * (Staff.js, logged). Each account has a player id like a browser's: `u_…` (made when it's created; the browser's
 * money and stats move into it), or the Google one (`g_…`) if they made it while signed in with Google.
 * Sessions are Auth tokens ({ kind: 'account', aid, pv }); `pv` goes up when staff reset the password, which signs
 * out every browser that had it.
 */
class Accounts {
  /** file: the accounts file (default BULLIS_ACCOUNTS_FILE, else data/accounts.json). linked: core/CloudSync.js. */
  constructor(auth, file = null) {
    this.auth = auth;
    this.file = file || FILE;
    this.linked = false;
    this.data = { accounts: {} };
    this.fails = new Map(); // 'n:<name>' / 'ip:<addr>' -> [times]
    this.creates = new Map(); // addr -> [times]
    this.load();
    // (a wrong username still costs a hash, so a quick "no" doesn't tell anyone which names exist)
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
      // never write over a file we couldn't read
      this._readOnly = fs.existsSync(this.file);
    }
  }

  save() {
    if (this._readOnly) { console.warn('  ⚠️  Not saving accounts: the file was unreadable at startup.'); return; }
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    const tmp = `${this.file}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(this.data, null, 2), { mode: 0o600 });
    fs.renameSync(tmp, this.file);
  }

  // ---------------------------------------------------------------- lookups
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

  /** For staff: accounts whose name has `q` in it (all if empty), newest first. */
  search(q = '', limit = 50) {
    const k = keyOf(cleanText(q, 20));
    return Object.values(this.data.accounts)
      .filter((a) => !k || a.key.includes(k))
      .sort((a, b) => (b.since || 0) - (a.since || 0))
      .slice(0, limit)
      .map((a) => ({ id: a.id, name: a.username, since: a.since || 0, last: a.last || 0, google: Boolean(a.google) }));
  }

  // ------------------------------------------------------------- the rules
  /** The same filter as any name on the site (cleanText, 20 characters), at least 2. Throws a readable message. */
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

  // ---------------------------------------------------------- rate limits
  _recent(map, k, windowMs) {
    const now = Date.now();
    const list = (map.get(k) || []).filter((t) => now - t < windowMs);
    if (list.length) map.set(k, list); else map.delete(k);
    return list;
  }

  /** Minutes till they may try again (0: go ahead). */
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

  /** May this address make another account? (counts it if so) */
  mayCreate(ip) {
    const list = this._recent(this.creates, ip || '?', 3600_000);
    if (list.length >= CREATES_PER_IP) return false;
    this.creates.set(ip || '?', [...list, Date.now()]);
    return true;
  }

  // ------------------------------------------------------------- accounts
  /** A new account (name already cleaned and checked free by the caller, password checked). */
  async create({ id, username, password, google = null }) {
    const pw = await this.hash(password);
    if (this.taken(username)) throw new Error('That username is taken.'); // (someone got it during the hash)
    if (this.get(id)) throw new Error('You already have an account.');
    const a = { id, username, key: keyOf(username), pw, pv: 1, since: Date.now(), last: Date.now() };
    if (google) a.google = google;
    this.data.accounts[id] = a;
    this.save();
    return a;
  }

  /** { ok, account } or { ok: false, error }. Counts failures (and refuses while locked). */
  async signIn(name, password, ip) {
    const wait = this.lockedFor(name, ip);
    if (wait) return { ok: false, error: `Too many wrong tries. Try again in ${wait} minute${wait === 1 ? '' : 's'}.`, locked: true };
    let a = this.byName(cleanText(name, 40));
    this._fail(name, ip); // (counted before the hash, so parallel tries can't slip past the limit)
    const fits = typeof password === 'string' && password.length <= PW_MAX;
    let ok = fits && await this.matches(password, a ? a.pw : this._dummy).catch(() => false);
    // (renamed because two servers had the same name: the old one with their password still finds them)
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

  /** Staff: a new password. Signs out every browser that had the old one. */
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

  /** Staff: a new username. The first rename keeps the one they chose (restoreName gives it back). */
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

  /** Staff: the username they chose back (null if staff hadn't renamed them, or someone else has it now). */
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

  // ------------------------------------------------------------- sessions
  issue(a) {
    return this.auth.issue({ kind: 'account', aid: a.id, pv: a.pv || 1 });
  }

  /** The account a token is for (null if it's expired, not an account token, or the password was reset since). */
  resume(token) {
    const t = this.auth.resume(token);
    const a = t && t.kind === 'account' ? this.get(t.aid) : null;
    return a && (a.pv || 1) === t.pv ? a : null;
  }

  /** Is this socket's account session still good? */
  current(socket) {
    const s = socket.data.account;
    const a = s ? this.get(s.id) : null;
    return a && (a.pv || 1) === s.pv ? a : null;
  }
}

Accounts.keyOf = keyOf;

/** The address someone connects from (the real one through the internet link, which proxies from this machine). */
Accounts.ipOf = (socket) => {
  const addr = String(socket.handshake.address || '').replace(/^::ffff:/, '');
  const via = socket.handshake.headers['x-forwarded-for'];
  return via && /^(127\.0\.0\.1|::1)$/.test(addr) ? String(via).split(',')[0].trim() : addr;
};

module.exports = Accounts;
