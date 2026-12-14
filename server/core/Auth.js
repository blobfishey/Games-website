'use strict';

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { OAuth2Client } = require('google-auth-library');

const DATA_DIR = path.join(__dirname, '..', '..', 'data');
const CONFIG_FILE = path.join(DATA_DIR, 'config.json');
// (BULLIS_SECRET_FILE / BULLIS_STAFF_KEY_FILE: tests keep out of the real ones)
const SECRET_FILE = process.env.BULLIS_SECRET_FILE || path.join(DATA_DIR, 'secret.key');
const STAFF_KEY_FILE = process.env.BULLIS_STAFF_KEY_FILE || path.join(DATA_DIR, 'staff-key.txt');
const STAFF_HASH_FILE = path.join(DATA_DIR, 'staff-key.hash');
const SESSION_DAYS = 30;

const DEFAULT_CONFIG = {
  _readme: 'Bullis Games config. googleClientId: OAuth Web client ID from Google Cloud Console (leave empty to hide Google sign-in). '
    + 'allowedDomain: optional, e.g. "yourcompany.com" to only allow company accounts. staffEmails: Google accounts with staff powers. '
    + 'Env vars GOOGLE_CLIENT_ID, GOOGLE_ALLOWED_DOMAIN and STAFF_EMAILS (comma-separated) override this file.',
  googleClientId: '',
  allowedDomain: '',
  staffEmails: [],
};

function readOrCreate(file, make) {
  try {
    if (fs.existsSync(file)) {
      const v = fs.readFileSync(file, 'utf8').trim();
      if (v) return v;
    }
  } catch { /* fall through */ }
  const v = make();
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${v}\n`, { mode: 0o600 });
  return v;
}

const b64 = (s) => Buffer.from(s).toString('base64url');
const unb64 = (s) => Buffer.from(s, 'base64url').toString('utf8');
const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');

const SCRYPT = { N: 2 ** 16, r: 8, p: 1, maxmem: 128 * 1024 * 1024 };
const hashKey = (key, salt) => crypto.scryptSync(key, salt, 64, SCRYPT);

/** The committed salted hash ("salt:hash" in hex), or null. */
function readStaffHash() {
  try {
    const [salt, hash] = fs.readFileSync(STAFF_HASH_FILE, 'utf8').trim().split(':').map((h) => Buffer.from(h, 'hex'));
    return salt.length && hash.length === 64 ? { salt, hash } : null;
  } catch { return null; }
}

/**
 * Optional Google Sign-In + staff access.
 *
 *  - Google: the browser gets an ID token from Google Identity Services; we verify it here
 *    (signature, audience, expiry) and hand back our own signed session token.
 *  - Staff key: a random key in data/staff-key.txt (printed at startup) that grants staff
 *    without Google. Regenerating it signs out every key-based staff session.
 *  - Hashed mode: with no STAFF_KEY and no staff-key.txt (a fresh copy on another server),
 *    data/staff-key.hash is used. The key still signs in but can't be read, shown or
 *    regenerated there. Update it with `node scripts/hash-staff-key.js`.
 */
class Auth {
  constructor() {
    this.secret = readOrCreate(SECRET_FILE, () => crypto.randomBytes(48).toString('hex'));
    this._staffHash = !process.env.STAFF_KEY && !fs.existsSync(STAFF_KEY_FILE) ? readStaffHash() : null;
    // A hash file that can't be read must not fall through to making (and printing) a new key.
    if (!this._staffHash && !process.env.STAFF_KEY && !fs.existsSync(STAFF_KEY_FILE) && fs.existsSync(STAFF_HASH_FILE)) {
      throw new Error('data/staff-key.hash is damaged.');
    }
    this._staffKey = this._staffHash ? null
      : readOrCreate(STAFF_KEY_FILE, () => `bullis-${crypto.randomBytes(9).toString('base64url')}`);
    this._staffKeyMtime = this._keyMtime();
    this.loadConfig();
  }

  _keyMtime() {
    try { return fs.statSync(STAFF_KEY_FILE).mtimeMs; } catch { return 0; }
  }

  /**
   * The current staff key. STAFF_KEY env var wins; otherwise data/staff-key.txt, re-read
   * whenever the file changes, so you can set your own key by editing it (no restart).
   */
  get staffKey() {
    if (process.env.STAFF_KEY) return process.env.STAFF_KEY.trim();
    const mtime = this._keyMtime();
    if (mtime !== this._staffKeyMtime) {
      this._staffKeyMtime = mtime;
      try {
        const v = fs.readFileSync(STAFF_KEY_FILE, 'utf8').trim();
        if (v) {
          if (v !== this._staffKey) console.log('  🛡️  Staff key changed (data/staff-key.txt was edited).');
          this._staffKey = v;
        }
      } catch { /* keep the previous key */ }
    }
    return this._staffKey;
  }

  loadConfig() {
    let file = {};
    try {
      if (fs.existsSync(CONFIG_FILE)) file = JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8'));
      else fs.writeFileSync(CONFIG_FILE, JSON.stringify(DEFAULT_CONFIG, null, 2));
    } catch (err) {
      console.warn('  ⚠️  data/config.json is invalid JSON — using defaults:', err.message);
    }
    this.config = { ...DEFAULT_CONFIG, ...file };
    const envEmails = (process.env.STAFF_EMAILS || '').split(',').map((e) => e.trim().toLowerCase()).filter(Boolean);
    this.googleClientId = (process.env.GOOGLE_CLIENT_ID || this.config.googleClientId || '').trim();
    this.allowedDomain = (process.env.GOOGLE_ALLOWED_DOMAIN || this.config.allowedDomain || '').trim().toLowerCase().replace(/^@/, '');
    this.envStaff = new Set(envEmails);
    this.config.staffEmails = (this.config.staffEmails || []).map((e) => String(e).toLowerCase());
    this.google = this.googleClientId ? new OAuth2Client(this.googleClientId) : null;
  }

  saveConfig() {
    fs.writeFileSync(CONFIG_FILE, JSON.stringify(this.config, null, 2));
  }

  get staffKeyHashed() {
    return Boolean(this._staffHash);
  }

  get keyVersion() {
    return sha(this._staffHash ? this._staffHash.hash : this.staffKey).slice(0, 10);
  }

  publicConfig() {
    return { googleClientId: this.googleClientId || null, allowedDomain: this.allowedDomain || null };
  }

  // -------------------------------------------------------------- logins

  async verifyGoogle(credential) {
    if (!this.google) throw new Error('Google sign-in is not configured on this server.');
    if (typeof credential !== 'string' || credential.length > 5000) throw new Error('Invalid credential.');
    const ticket = await this.google.verifyIdToken({ idToken: credential, audience: this.googleClientId });
    const p = ticket.getPayload();
    if (!p || !p.email || !p.email_verified) throw new Error('Your Google email is not verified.');
    const email = p.email.toLowerCase();
    if (this.allowedDomain && p.hd !== this.allowedDomain && !email.endsWith(`@${this.allowedDomain}`)) {
      throw new Error(`Only @${this.allowedDomain} accounts can sign in.`);
    }
    return { kind: 'google', sub: p.sub, email, name: p.given_name || p.name || email.split('@')[0], picture: p.picture || null };
  }

  staffKeyLogin(key) {
    const given = String(key || '').trim().slice(0, 200);
    const a = this._staffHash ? hashKey(given, this._staffHash.salt) : Buffer.from(sha(given));
    const b = this._staffHash ? this._staffHash.hash : Buffer.from(sha(this.staffKey));
    if (!crypto.timingSafeEqual(a, b)) throw new Error('Wrong staff key.');
    return { kind: 'key', name: 'Staff', keyVersion: this.keyVersion };
  }

  regenerateStaffKey() {
    if (this._staffHash) throw new Error('This server only has a hash of the staff key — change it on your own computer.');
    if (process.env.STAFF_KEY) throw new Error('The staff key is set by the STAFF_KEY env var — change it there.');
    this._staffKey = `bullis-${crypto.randomBytes(9).toString('base64url')}`;
    fs.writeFileSync(STAFF_KEY_FILE, `${this._staffKey}\n`, { mode: 0o600 });
    this._staffKeyMtime = this._keyMtime();
    return this._staffKey;
  }

  // ------------------------------------------------------------ sessions

  issue(user) {
    const body = b64(JSON.stringify({ ...user, exp: Date.now() + SESSION_DAYS * 864e5 }));
    const sig = crypto.createHmac('sha256', this.secret).update(body).digest('base64url');
    return `${body}.${sig}`;
  }

  resume(token) {
    if (typeof token !== 'string' || token.length > 4000) return null;
    const [body, sig] = token.split('.');
    if (!body || !sig) return null;
    const expected = crypto.createHmac('sha256', this.secret).update(body).digest('base64url');
    if (sig.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null;
    try {
      const user = JSON.parse(unb64(body));
      if (!user.exp || user.exp < Date.now()) return null;
      if (user.kind === 'key' && user.keyVersion !== this.keyVersion) return null;
      if (user.kind === 'google' && !this.google) return null;
      delete user.exp;
      return user;
    } catch {
      return null;
    }
  }

  // --------------------------------------------------------------- staff

  isStaff(user) {
    if (!user) return false;
    if (user.kind === 'key') return user.keyVersion === this.keyVersion;
    if (user.kind === 'google') return this.envStaff.has(user.email) || this.config.staffEmails.includes(user.email);
    return false;
  }

  staffEmails() {
    return [...new Set([...this.envStaff, ...this.config.staffEmails])].map((email) => ({
      email, locked: this.envStaff.has(email),
    }));
  }

  addStaff(email) {
    email = String(email || '').trim().toLowerCase();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new Error('That is not an email address.');
    if (!this.config.staffEmails.includes(email)) this.config.staffEmails.push(email);
    this.saveConfig();
  }

  removeStaff(email) {
    email = String(email || '').trim().toLowerCase();
    if (this.envStaff.has(email)) throw new Error('That email comes from the STAFF_EMAILS env var — remove it there.');
    this.config.staffEmails = this.config.staffEmails.filter((e) => e !== email);
    this.saveConfig();
  }

  /** Stable player id for Google accounts, so stats follow you across devices. */
  playerIdFor(user) {
    return user && user.kind === 'google' ? `g_${sha(`google:${user.sub}`).slice(0, 30)}` : null;
  }

  publicUser(user) {
    if (!user) return null;
    return { kind: user.kind, name: user.name, email: user.email || null, picture: user.picture || null, staff: this.isStaff(user) };
  }
}

module.exports = Auth;
