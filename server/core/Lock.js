'use strict';

const fs = require('fs');
const path = require('path');
const G = require('../../launcher/git');
const Owner = require('./Owner');
const LockFile = require('./LockFile');

const ROOT = path.join(__dirname, '..', '..');
const CHECK_MS = 60_000;
const FAST_MS = 15_000;
const FRESH_MS = 3000;
const START_MS = 8000;
const UNREADABLE_MS = 5 * 60_000;

const MESSAGE = 'Update required: accounts, staff and leaderboards are off on this server until it\'s updated. You can still play as a guest.';

const WHY = {
  checking: 'checking this copy\'s version…',
  update: 'this copy is an older version. Update it ("Check for updates", or git pull and restart).',
  moving: 'a lock is in progress. It clears by itself.',
  check: 'it can\'t check its version (no internet, the shared database can\'t be reached, or cloud accounts aren\'t set up).',
  record: 'the lock record in the database is missing or isn\'t genuine.',
  git: 'this copy isn\'t a git checkout (a ZIP download, or git isn\'t installed), so it can\'t be checked.',
  modified: 'files here have been changed. Undo them (git stash) and restart.',
  unpublished: 'this copy\'s version isn\'t on GitHub\'s main branch.',
  unreadable: 'the shared data can\'t be read by this copy. Update it; it tries again in a few minutes.',
  damaged: 'server/lock.json is damaged. Restore it (git checkout -- server/lock.json) and restart.',
  join: 'the shared accounts couldn\'t be loaded yet.',
};

const testData = (env) => Object.keys(env).some((k) => env[k] && (k === 'BULLIS_STAFF_LOG' || /^BULLIS_\w+_FILE$/.test(k)));
const localRepo = (url) => path.isAbsolute(url) || url.startsWith('file://');

class Lock {
  constructor({ root = ROOT, env = process.env, log = console.log } = {}) {
    Object.assign(this, { root, env, log });
    this.dataDir = path.join(root, 'data');
    this.stateFile = path.join(this.dataDir, 'lock-state.json');
    this.keyFile = path.join(this.dataDir, 'lock.key');
    this.code = LockFile.read(root);
    this.version = G.headSha(root);
    this.state = this.readState();
    this.hooked = Owner.hooked(env);
    this.owner = this.isOwner();
    this.db = null;
    this.join = null;
    this.upkeep = null;
    this.stores = [];
    this.listeners = [];
    this.locked = !this.owner && this.everLocked;
    this.why = this.locked ? 'checking' : null;
    this.toggleOn = true;
    this.files = [];
    this.startDirty = null;
    this.checkedAt = 0;
    this.unreadableUntil = 0;
    this.busy = null;
    this.timer = null;
  }

  isOwner() {
    if (this.hooked || !Owner.isOwner(this.env)) return false;
    if (!this.code) return true;
    if (this.code.bad) return Boolean(this.signingKey());
    return this.hasSigningKey() || LockFile.sha(this.ownerHash()) === this.code.owner;
  }

  ownerHash() {
    try { return fs.readFileSync(Owner.files(this.env).hash, 'utf8').trim(); } catch { return ''; }
  }

  signingKey() {
    try { return fs.readFileSync(this.keyFile, 'utf8'); } catch { return null; }
  }

  hasSigningKey() {
    const key = this.signingKey();
    try { return Boolean(key && this.code && LockFile.publicOf(key) === this.code.publicKey); } catch { return false; }
  }

  readState() {
    try { return JSON.parse(fs.readFileSync(this.stateFile, 'utf8')) || {}; } catch { return {}; }
  }

  saveState() {
    fs.mkdirSync(this.dataDir, { recursive: true });
    const tmp = `${this.stateFile}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(this.state, null, 2), { mode: 0o600 });
    fs.renameSync(tmp, this.stateFile);
  }

  get everLocked() {
    return Boolean(this.code || this.state.seen);
  }

  epoch() {
    const code = this.code && !this.code.bad ? this.code.epoch : 0;
    if (!this.owner) return code;
    const p = this.state.pending;
    if (p) return p.switched ? p.epoch : p.from;
    return Math.max(this.state.epoch || 0, code);
  }

  codeFor(epoch) {
    const kept = (this.state.codes || {})[epoch];
    if (kept) return kept;
    return this.code && !this.code.bad && this.code.epoch === epoch ? this.code.code : null;
  }

  onChange(fn) { this.listeners.push(fn); }

  setStores(stores) {
    this.stores = stores.filter(Boolean);
    if (this.locked) this.swap(true);
  }

  swap(on) { for (const s of this.stores) s.lockOut(on); }

  info() {
    return this.locked ? { locked: true, message: MESSAGE, why: this.why } : { locked: false };
  }

  explain() {
    return `${WHY[this.why] || this.why}${this.files.length ? ` (${this.files.slice(0, 3).join(', ')}${this.files.length > 3 ? '…' : ''})` : ''}`;
  }

  async start() {
    if (!this.owner) this.startDirty = await this.modified().catch(() => null);
    const first = this.check();
    let timer;
    await Promise.race([first, new Promise((r) => { timer = setTimeout(r, START_MS); })]);
    clearTimeout(timer);
    const ms = (testData(this.env) && Number(this.env.BULLIS_LOCK_CHECK_MS)) || CHECK_MS;
    this.timer = setInterval(() => this.check(), ms);
    this.timer.unref();
    const fast = (testData(this.env) && Number(this.env.BULLIS_LOCK_FAST_MS)) || FAST_MS;
    this.fastTimer = setInterval(() => { if (this.locked) this.check(); }, fast);
    this.fastTimer.unref();
  }

  stop() { clearInterval(this.timer); clearInterval(this.fastTimer); }

  check() {
    this.busy ||= this._check()
      .catch((err) => console.error('[lock]', err))
      .finally(() => { this.busy = null; });
    return this.busy;
  }

  async _check() {
    if (this.owner) return this.keep();
    let verdict;
    for (let attempt = 0; attempt < 2; attempt++) {
      try { verdict = await this.judge(); } catch (err) {
        if (err.name !== 'CloudError') console.error('[lock]', err);
        verdict = this.everLocked ? { why: 'check' } : null;
      }
      if (!verdict || verdict.why !== 'check' || this.locked || attempt) break;
      await new Promise((r) => setTimeout(r, 1500));
    }
    await this.apply(verdict);
    return null;
  }

  async apply(verdict) {
    let v = verdict;
    if (!v) {
      this.swap(false);
      try { if (this.join) await this.join(); } catch (err) {
        if (err.name !== 'CloudError') console.error('[lock]', err);
        v = { why: 'join' };
      }
    }
    const was = this.locked; const why = this.why;
    if (v) this.swap(true);
    this.locked = Boolean(v);
    this.why = v ? v.why : null;
    this.files = (v && v.files) || [];
    if (this.locked && this.why !== why) this.log(`  🔒 Update required: ${this.explain()}`);
    if (!this.locked && was && why !== 'checking') this.log('  🔓 This copy is up to date: accounts are back on.');
    if (this.locked !== was || this.why !== why) for (const fn of this.listeners) fn(this.locked, this.why);
  }

  async judge() {
    const { code, db } = this;
    if (Date.now() < this.unreadableUntil) return { why: 'unreadable' };
    if (code && code.bad) return { why: 'damaged' };
    if (!db) return this.everLocked ? { why: 'check' } : null;
    const record = await db.get('lock');
    if (record === null) return this.everLocked ? { why: 'record' } : null;
    if (!code) {
      if (!this.state.seen) { this.state.seen = {}; this.saveState(); }
      return { why: 'update' };
    }
    const body = LockFile.verify(code.publicKey, record);
    if (!body) return { why: 'record' };
    const seen = this.state.seen || {};
    if (body.epoch < Math.max(code.epoch, seen.epoch || 0) || body.counter < Math.max(code.counter, seen.counter || 0)) return { why: 'record' };
    if (body.counter !== seen.counter || body.epoch !== seen.epoch) {
      this.state.seen = { epoch: body.epoch, counter: body.counter };
      this.saveState();
    }
    if (body.epoch > code.epoch) return { why: 'update' };
    if (body.state === 'inactive') return null;
    if (body.state !== 'active') return { why: 'moving' };
    if (body.check !== LockFile.sha(code.code)) return { why: 'modified', files: [LockFile.FILE] };
    return this.judgeCode(body);
  }

  git(args, opts) { return G.git(this.root, ['--no-replace-objects', ...args], opts); }

  async isAncestor(a, b) { return (await this.git(['merge-base', '--is-ancestor', a, b], { soft: true })).ok; }

  async modified() {
    const counts = (f) => f && f !== 'package-lock.json' && !/^"?data\//i.test(f);
    const changed = (await G.changedFiles(this.root)).filter(counts);
    const hidden = (await this.git(['ls-files', '-v'], { maxBytes: 50e6 })).out.split('\n').filter((l) => /^[a-zS] /.test(l)).map((l) => l.slice(2)).filter(counts);
    const added = (await this.git(['ls-files', '--others', '-z', '--', 'server', 'launcher'])).out.split('\0').filter((f) => /\.(js|cjs|mjs|json|node)$/i.test(f));
    return [...new Set([...changed, ...hidden, ...added])];
  }

  async judgeCode(body) {
    if (!this.version || await G.isCheckout(this.root) !== true) return { why: 'git' };
    const repo = String(body.repo || '');
    if (!repo || (testData(this.env) && !localRepo(repo))) return { why: 'check' };
    const files = await this.modified();
    if (this.startDirty === null) this.startDirty = files;
    if (files.length || this.startDirty.length) return { why: 'modified', files: files.length ? files : this.startDirty };
    if (!await this.isAncestor(body.commit, this.version)) return { why: 'update' };
    const ls = await this.git(['ls-remote', '--', repo, 'refs/heads/main'], { soft: true, timeout: 20_000 });
    const main = ls.ok && ls.out.split(/\s/)[0];
    if (!main) return { why: 'check' };
    if (!(await this.git(['cat-file', '-e', `${main}^{commit}`], { soft: true })).ok) {
      const got = await this.git(['fetch', '--quiet', '--no-tags', '--no-write-fetch-head', '--', repo, 'refs/heads/main'], { soft: true, timeout: 120_000 });
      if (!got.ok) return { why: 'check' };
    }
    if (!await this.isAncestor(this.version, main)) return { why: 'unpublished' };
    const theirs = await this.git(['show', `${main}:${LockFile.FILE}`], { soft: true });
    const latest = theirs.ok ? LockFile.parse(theirs.out) : null;
    if (!latest || latest.bad) return { why: 'record' };
    if (latest.epoch !== body.epoch) return { why: latest.epoch > body.epoch ? 'update' : 'record' };
    return null;
  }

  async mayWrite(joined = 0) {
    if (this.owner) return true;
    if (this.locked) return false;
    if (this.code && joined !== this.code.epoch) return false;
    if (!this.db || Date.now() - this.checkedAt < FRESH_MS) return true;
    let record;
    try { record = await this.db.get('lock'); } catch {
      if (!this.everLocked) return true;
      await this.check();
      return false;
    }
    const body = record && this.code ? LockFile.verify(this.code.publicKey, record) : null;
    const fine = record === null ? !this.everLocked
      : Boolean(body && (body.state === 'active' || body.state === 'inactive') && body.epoch === this.code.epoch && body.counter >= ((this.state.seen || {}).counter || 0));
    if (fine) { this.checkedAt = Date.now(); return true; }
    await this.check();
    return false;
  }

  async tripped() {
    if (this.owner) return;
    this.unreadableUntil = Date.now() + UNREADABLE_MS;
    await this.apply({ why: 'unreadable' });
  }

  async publish(body) {
    const key = this.signingKey();
    if (!key) throw new Error('data/lock.key is missing.');
    await this.db.put('lock', LockFile.sign(key, { v: 1, ...body, at: Date.now() }));
  }

  async keep() {
    if (this.upkeep && this.state.pending) return this.upkeep();
    const epoch = this.epoch();
    if (!epoch || this.state.pending || !this.db || !this.signingKey() || !this.code || this.code.bad) return null;
    const code = this.codeFor(epoch);
    if (!code) return null;
    try {
      const record = await this.db.get('lock');
      const body = record && LockFile.verify(LockFile.publicOf(this.signingKey()), record);
      if (body && body.epoch === epoch) this.toggleOn = body.state !== 'inactive';
      const counter = this.state.counter || this.code.counter + 1;
      if (body && body.epoch > epoch) {
        this.log('  🔒 The database has a newer lock than this computer\'s code: git pull.');
        return null;
      }
      if (body && body.epoch === epoch && body.counter >= counter && (body.state === 'active' || body.state === 'inactive') && body.check === LockFile.sha(code)) return null;
      const commit = this.state.commit || (await this.git(['log', '-1', '--format=%H', '--', LockFile.FILE])).out;
      const repo = this.state.repo || Lock.repoUrl((await this.git(['remote', 'get-url', 'origin'])).out);
      if (!commit || !repo) return null;
      await this.publish({ epoch, counter: Math.max(counter, (body && body.counter) || 0), commit, repo, state: 'active', check: LockFile.sha(code) });
      this.log('  🔒 The lock record in the database was missing or changed: put back.');
    } catch (err) {
      if (err.name !== 'CloudError') console.error('[lock]', err);
    }
    return null;
  }
}

Lock.repoUrl = (url) => {
  const u = String(url || '').trim();
  const gh = /^(?:ssh:\/\/)?git@github\.com[:/](.+?)(?:\.git)?\/?$/i.exec(u);
  if (gh) return `https://github.com/${gh[1]}.git`;
  return u.replace(/^(https:\/\/)[^/@]+@/i, '$1');
};

Lock.MESSAGE = MESSAGE;
Lock.testData = testData;
Lock.localRepo = localRepo;
module.exports = Lock;
