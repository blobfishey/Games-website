'use strict';

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

// The online database for cloud-linked accounts (core/CloudSync.js): a Firebase Realtime Database through its REST
// API, signed in with a service-account key file (a JWT signed here, swapped for a short-lived token; no extra
// packages). Writes are conditional (ETags: X-Firebase-ETag / if-match), so two servers can't write over each other.
// Nothing here ever prints the key or a token.

const DATA_DIR = path.join(__dirname, '..', '..', 'data');
const SCOPES = 'https://www.googleapis.com/auth/userinfo.email https://www.googleapis.com/auth/firebase.database';
/**
 * A data file override (any BULLIS_…_FILE, or BULLIS_STAFF_LOG; not this feature's own BULLIS_CLOUD_…): someone's
 * running on test data, so cloud sync is off unless BULLIS_CLOUD_FILE is set too.
 */
const testData = (env) => Object.keys(env).some((k) => env[k] && (k === 'BULLIS_STAFF_LOG' || /^BULLIS_(?!CLOUD_)\w+_FILE$/.test(k)));
const ROOT = 'bullis';

class CloudError extends Error {
  /** code: 'key' | 'token' | 'denied' | 'url' | 'network' | 'data' (message: plain words, safe to print). */
  constructor(code, message) { super(message); this.name = 'CloudError'; this.code = code; }
}

const local = (u) => u.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(u.hostname);
/** https anywhere, or http on this computer (the test's fake database). */
function safeUrl(raw, what) {
  let u;
  try { u = new URL(String(raw)); } catch { throw new CloudError('url', `${what} isn't a web address.`); }
  if (u.protocol !== 'https:' && !local(u)) throw new CloudError('url', `${what} has to start with https://`);
  return String(raw).replace(/\/+$/, '');
}

/**
 * The setup, from data/cloud.json (or BULLIS_CLOUD_FILE): { "databaseURL": "https://…", "keyFile": "cloud-key.json" }
 * (keyFile: next to cloud.json unless it's a full path). → { off: 'test' | 'none' } | { error } | { databaseURL, key,
 * stateFile }.
 */
function loadConfig(env = process.env) {
  if (!env.BULLIS_CLOUD_FILE && testData(env)) return { off: 'test' };
  const file = env.BULLIS_CLOUD_FILE || path.join(DATA_DIR, 'cloud.json');
  if (!fs.existsSync(file)) return { off: 'none' };
  const dir = path.dirname(file);
  let cfg;
  try { cfg = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return { error: `${path.basename(file)} isn't valid JSON.` }; }
  if (!cfg || !cfg.databaseURL) return { error: `${path.basename(file)} has no "databaseURL".` };
  const keyFile = path.resolve(dir, cfg.keyFile || 'cloud-key.json');
  if (!fs.existsSync(keyFile)) return { error: `The key file isn't there: ${keyFile}` };
  let key;
  try { key = JSON.parse(fs.readFileSync(keyFile, 'utf8')); } catch { return { error: `${path.basename(keyFile)} isn't valid JSON: download the key again.` }; }
  if (!key.client_email || !key.private_key) return { error: `${path.basename(keyFile)} isn't a service-account key (no client_email / private_key).` };
  let databaseURL;
  try { databaseURL = safeUrl(cfg.databaseURL, '"databaseURL"'); safeUrl(key.token_uri || 'https://oauth2.googleapis.com/token', 'The key file\'s token_uri'); } catch (err) { return { error: err.message }; }
  return { databaseURL, key, stateFile: env.BULLIS_CLOUD_STATE_FILE || path.join(dir, 'cloud-sync.json') };
}

/** Without an ETag a "conditional" write would overwrite whatever's there: refuse instead. */
function needTag(etag) {
  if (!etag) throw new CloudError('data', 'The database sent no version tag (ETag), so nothing was written.');
  return etag;
}

class CloudDb {
  constructor({ databaseURL, key, timeoutMs = 8000 }) {
    this.url = databaseURL;
    this.key = key;
    this.tokenUrl = key.token_uri || 'https://oauth2.googleapis.com/token';
    this.timeoutMs = timeoutMs;
    this._token = null;
    this._until = 0;
    this._asking = null;
    /** Which database this is (a snapshot from another one is no use). */
    this.id = crypto.createHash('sha256').update(databaseURL).digest('hex').slice(0, 12);
  }

  async _fetch(url, opts) {
    try {
      const res = await fetch(url, { ...opts, signal: AbortSignal.timeout(this.timeoutMs) });
      const text = await res.text();
      let data = null;
      try { data = text ? JSON.parse(text) : null; } catch { data = undefined; }
      return { status: res.status, data, etag: res.headers.get('etag') };
    } catch (err) {
      const why = err.name === 'TimeoutError' ? 'no answer in time' : (err.cause && (err.cause.code || err.cause.message)) || 'the connection failed';
      throw new CloudError('network', `Couldn't reach ${new URL(url).host} (${why}).`);
    }
  }

  /** A token for the database (kept till just before it runs out). */
  token() {
    if (this._token && Date.now() < this._until) return Promise.resolve(this._token);
    if (!this._asking) this._asking = this._newToken().finally(() => { this._asking = null; });
    return this._asking;
  }

  async _newToken() {
    const now = Math.floor(Date.now() / 1000);
    const part = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
    const body = `${part({ alg: 'RS256', typ: 'JWT' })}.${part({ iss: this.key.client_email, scope: SCOPES, aud: this.tokenUrl, iat: now, exp: now + 3600 })}`;
    let sig;
    try { sig = crypto.sign('RSA-SHA256', Buffer.from(body), this.key.private_key).toString('base64url'); } catch {
      throw new CloudError('key', "The key file's private_key is damaged: download the key again.");
    }
    const res = await this._fetch(this.tokenUrl, {
      method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${body}.${sig}` }).toString(),
    });
    if (res.status !== 200 || !res.data || !res.data.access_token) {
      const why = res.data && (res.data.error_description || res.data.error);
      throw new CloudError('token', `Google wouldn't accept the key (${res.status}${why ? `: ${String(why).slice(0, 200)}` : ''}).`);
    }
    this._token = res.data.access_token;
    this._until = Date.now() + Math.max(60, (res.data.expires_in || 3600) - 300) * 1000;
    return this._token;
  }

  async _request(method, where, { value, ifMatch, tag, shallow } = {}, again = true) {
    const headers = { authorization: `Bearer ${await this.token()}` };
    if (tag) headers['x-firebase-etag'] = 'true';
    if (ifMatch) headers['if-match'] = ifMatch;
    let body;
    if (value !== undefined) { body = JSON.stringify(value); headers['content-type'] = 'application/json'; }
    const res = await this._fetch(`${this.url}/${ROOT}/${where}.json${shallow ? '?shallow=true' : ''}`, { method, headers, body });
    if (res.status === 401 && again) { this._token = null; return this._request(method, where, { value, ifMatch, tag, shallow }, false); }
    if (res.status === 412) return res;
    if (res.status === 401 || res.status === 403) throw new CloudError('denied', `The database said no (${res.status}). Is the key from the same Firebase project as the database?`);
    if (res.status === 404 || res.status === 423) throw new CloudError('url', `No database at that address (${res.status}${res.data && res.data.error ? `: ${String(res.data.error).slice(0, 200)}` : ''}). Check "databaseURL".`);
    if (res.status >= 300 || res.data === undefined) throw new CloudError('data', `The database answered ${res.status}.`);
    return res;
  }

  /** The value at a path (null: nothing there). */
  async get(where) { return (await this._request('GET', where)).data; }
  /** Just the names under a path. */
  async keys(where) { return Object.keys((await this._request('GET', where, { shallow: true })).data || {}); }
  /** → { data, etag }, for a conditional write. */
  async getTagged(where) {
    const r = await this._request('GET', where, { tag: true });
    return { data: r.data, etag: r.etag || (r.data === null ? 'null_etag' : null) };
  }
  async put(where, value) { await this._request('PUT', where, { value }); }
  /** Only if nobody's changed it since we read it → true; false: read it again. */
  async putIf(where, value, etag) { return (await this._request('PUT', where, { value, ifMatch: needTag(etag) })).status !== 412; }
  async removeIf(where, etag) { return (await this._request('DELETE', where, { ifMatch: needTag(etag) })).status !== 412; }
  async remove(where) { await this._request('DELETE', where); }
}

module.exports = { CloudDb, CloudError, loadConfig };
