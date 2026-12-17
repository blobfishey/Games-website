'use strict';

const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const G = require('../../launcher/git');
const Lock = require('./Lock');
const LockFile = require('./LockFile');
const M = require('./CloudMerge');
const PushUpdate = require('./PushUpdate');
const { SealedDb } = require('./CloudDb');

const { Refused } = PushUpdate;
const no = (message) => { throw new Refused(message); };
const enc = (s) => Buffer.from(String(s)).toString('base64url');
const dec = (s) => Buffer.from(String(s), 'base64url').toString('utf8');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const SETTLE_MS = 6000;

class LockAction {
  constructor({ lock, cloud, auth = null, env = process.env, log = console.log }) {
    Object.assign(this, { lock, cloud, auth, env, log });
    this.root = lock.root;
    this.busy = null;
    this.settle = (Lock.testData(env) && env.BULLIS_LOCK_SETTLE_MS !== undefined) ? Number(env.BULLIS_LOCK_SETTLE_MS) : SETTLE_MS;
    lock.upkeep = () => this.resume().catch((err) => this.log(`  🔒 The lock isn't finished yet: ${err.message}`));
  }

  get pending() { return this.lock.state.pending || null; }

  git(args, opts) { return G.git(this.root, args, opts); }

  get available() {
    const config = G.readConfig(this.root);
    return Boolean(this.lock.owner && this.cloud && !config.error && config.publish);
  }

  async repo() {
    const url = Lock.repoUrl((await this.git(['remote', 'get-url', 'origin'])).out);
    const test = Lock.testData(this.env);
    if (test ? !Lock.localRepo(url) : !/^https:\/\/github\.com\//i.test(url)) no('This copy\'s "origin" isn\'t a GitHub address other servers can read.');
    const open = await this.git(['-c', 'credential.helper=', 'ls-remote', '--', url, 'refs/heads/main'], { soft: true, timeout: 60_000 });
    if (!open.ok) no(`Couldn't read ${url} without signing in (is it private, or is the internet down?). Other servers need to.`);
    return url;
  }

  async preview() {
    if (!this.available) no('Lock needs cloud accounts, on the computer that pushes updates.');
    if (this.busy) no('A lock is already running.');
    if (this.pending) return { resume: true, token: `resume-${this.pending.epoch}` };
    const branch = (await this.git(['symbolic-ref', '--short', '-q', 'HEAD'], { soft: true })).out;
    if (branch !== 'main') no('This copy isn\'t on the main branch.');
    const p = await PushUpdate.prepare(this.root, { auth: this.auth, env: this.env });
    if (!p.nothing) no('Push update first: there are changes here that aren\'t on GitHub yet.');
    if (!(await this.git(['check-ignore', '-q', 'data/lock.key'], { soft: true })).ok) no('.gitignore has to leave out data/lock.key before a lock can make it.');
    if ((await this.git(['check-ignore', '-q', LockFile.FILE], { soft: true })).ok) no(`.gitignore leaves out ${LockFile.FILE}, so it can't be pushed.`);
    await this.repo();
    await this.lock.db.get('lock');
    if (this.cloud.blocked.size) no('Some accounts were saved by newer code than this: git pull first.');
    const epoch = Math.max(this.lock.epoch(), (this.lock.code && this.lock.code.epoch) || 0) + 1;
    const head = (await this.git(['rev-parse', 'HEAD'])).out;
    return { epoch, token: `${head}-${epoch}` };
  }

  async run(token) {
    const p = await this.preview();
    if (p.token !== token) no('Something changed since you looked. Press Lock again.');
    if (!p.resume) this.begin(p.epoch);
    return this.resume();
  }

  begin(epoch) {
    const { lock } = this;
    const current = lock.code && !lock.code.bad ? lock.code : null;
    let key = lock.signingKey();
    if (!key) {
      key = LockFile.newKey();
      fs.mkdirSync(lock.dataDir, { recursive: true });
      fs.writeFileSync(lock.keyFile, key, { mode: 0o600, flag: 'wx' });
      this.log('  🔒 Made data/lock.key, which signs locks. Keep a copy somewhere safe (never on GitHub).');
    }
    const from = lock.epoch();
    const counter = Math.max(lock.state.counter || 0, (current && current.counter) || 0) + 1;
    const code = crypto.randomBytes(32).toString('base64url');
    const file = { epoch, counter, publicKey: LockFile.publicOf(key), code, owner: LockFile.sha(lock.ownerHash()) };
    const codes = { ...(lock.state.codes || {}), [epoch]: code };
    if (from && lock.codeFor(from)) codes[from] = lock.codeFor(from);
    lock.state = { ...lock.state, codes, pending: { step: 'commit', epoch, counter, from, file } };
    lock.saveState();
  }

  resume() {
    this.busy ||= this._resume().finally(() => { this.busy = null; });
    return this.busy;
  }

  toggle() {
    this.busy ||= this._toggle().finally(() => { this.busy = null; });
    return this.busy;
  }

  async _toggle() {
    const { lock } = this;
    if (!this.available) no('Lock needs cloud accounts, on the owner\'s computer.');
    if (this.pending) no('A lock is half done: press Finish lock first.');
    const code = lock.code;
    if (!code || code.bad) no('Nothing has been locked yet.');
    const key = lock.signingKey();
    if (!key) no('data/lock.key is missing.');
    const record = await lock.db.get('lock');
    const body = record && LockFile.verify(code.publicKey, record);
    if (!body) no('The lock record in the database is missing or isn\'t genuine.');
    if (body.epoch !== code.epoch) no('The database has a different epoch than this computer\'s code: git pull.');
    if (body.state === 'moving') no('A lock is in progress. It clears by itself.');
    const next = body.state === 'inactive' ? 'active' : 'inactive';
    const counter = Math.max(body.counter, lock.state.counter || 0, code.counter) + 1;
    await lock.publish({ epoch: body.epoch, counter, commit: body.commit, repo: body.repo, state: next, check: body.check });
    lock.state.counter = counter;
    lock.saveState();
    lock.toggleOn = next === 'active';
    this.log(`  🔒 Version lock turned ${lock.toggleOn ? 'on' : 'off'} (epoch ${body.epoch}).`);
    return { on: lock.toggleOn, epoch: body.epoch };
  }

  async _resume() {
    const { lock, cloud } = this;
    if (!this.pending) return { done: true };
    if (!this.cloud || !lock.owner) no('Only the owner\'s computer can finish a lock.');
    if (Lock.testData(this.env) && !Lock.localRepo((await this.git(['remote', 'get-url', 'origin'])).out)) no('Test data is set: not touching that repository.');
    let report = {};
    try {
      while (this.pending) {
        const p = this.pending;
        if (p.step !== 'commit' && p.step !== 'push') cloud.paused = true;
        report = { ...report, ...(await this[p.step](p) || {}) };
      }
    } finally {
      cloud.paused = false;
      cloud.locking = false;
    }
    this.log(`  🔒 Locked (epoch ${lock.state.epoch}).`);
    return { done: true, epoch: lock.state.epoch, ...report };
  }

  next(step, more = {}) {
    Object.assign(this.pending, more, { step });
    this.lock.saveState();
  }

  async commit(p) {
    const head = (await this.git(['rev-parse', 'HEAD'])).out;
    const text = LockFile.format(p.file);
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'bullis-lock-'));
    try {
      const env = { GIT_INDEX_FILE: path.join(tmp, 'index') };
      await this.git(['read-tree', head], { env });
      const blob = (await this.git(['hash-object', '-w', '--stdin'], { input: text })).out;
      await this.git(['update-index', '--add', '--cacheinfo', `100644,${blob},${LockFile.FILE}`], { env });
      const tree = (await this.git(['write-tree'], { env })).out;
      const made = await this.git(['commit-tree', tree, '-p', head, '-m', `Push update ${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC`], { soft: true });
      if (!made.ok) { this.drop(); no(made.err); }
      this.next('push', { commit: made.out, parent: head });
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  }

  drop() {
    delete this.lock.state.pending;
    this.lock.saveState();
  }

  async onGitHub(commit) {
    const fetched = await this.git(['fetch', '--quiet', 'origin', 'main'], { soft: true, timeout: 120_000 });
    if (!fetched.ok) return null;
    return (await this.git(['merge-base', '--is-ancestor', commit, 'FETCH_HEAD'], { soft: true })).ok;
  }

  async push(p) {
    if (await this.onGitHub(p.commit) !== true) {
      const r = await this.git(['push', '--porcelain', 'origin', `${p.commit}:refs/heads/main`], { soft: true, timeout: 180_000 });
      if (!r.ok) {
        const there = await this.onGitHub(p.commit);
        if (there === false) {
          this.drop();
          no(`${PushUpdate.why(`${r.out}\n${r.err}`.trim())}  Nothing was locked.`);
        }
        if (there !== true) no('Couldn\'t reach GitHub. The lock isn\'t finished: it carries on by itself, or press Finish lock.');
      }
    }
    const head = (await this.git(['rev-parse', 'HEAD'])).out;
    if (head === p.parent) {
      fs.writeFileSync(path.join(this.root, LockFile.FILE), LockFile.format(p.file));
      await this.git(['update-ref', '-m', 'lock', 'refs/heads/main', p.commit, p.parent]);
      await this.git(['reset', '--quiet', '--', LockFile.FILE], { soft: true });
    } else if (!(await this.git(['merge-base', '--is-ancestor', p.commit, 'HEAD'], { soft: true })).ok) {
      this.log('  🔒 This copy has moved on since the lock started: run git pull when it\'s done.');
    }
    this.lock.code = LockFile.parse(LockFile.format(p.file));
    this.next('move', { repo: await this.repo() });
  }

  record(p, state, counter) {
    return { epoch: p.epoch, counter, commit: p.commit, repo: p.repo, state, check: LockFile.sha(p.file.code) };
  }

  async quiet() {
    await Promise.allSettled([...this.cloud.locks.values()]);
  }

  async move(p) {
    await this.quiet();
    await this.lock.publish(this.record(p, 'moving', p.counter));
    await sleep(this.settle);
    this.next('gather');
  }

  async gather(p) {
    const { cloud, lock } = this;
    await this.quiet();
    cloud.locking = true;
    const theirs = (await cloud.db.keys('accounts')).map(dec);
    for (const id of new Set([...theirs, ...Object.keys(cloud.accounts.data.accounts)])) await cloud.guard(() => cloud._sync(id, 0));
    await cloud.guard(() => cloud.resets(true));
    if (cloud.blocked.size) no('Some accounts were saved by newer code than this: git pull, then Finish lock.');
    const lost = theirs.filter((id) => !cloud.accounts.data.accounts[id]).length;
    cloud.flush();
    cloud.backup(`before-lock-${p.epoch}`);
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const file = path.join(lock.dataDir, `database.backup-${stamp}-before-lock-${p.epoch}.json`);
    const text = JSON.stringify(await lock.db.all());
    fs.writeFileSync(file, text, { mode: 0o600, flag: 'wx' });
    if (fs.readFileSync(file, 'utf8') !== text) no('The database backup didn\'t save properly.');
    this.log(`  🔒 Backup of the whole database: ${file}`);
    if (lost) this.log(`  🔒 ${lost} account(s) in the database couldn't be read, so they aren't carried over (they're in the backup).`);
    this.next('seed', { backup: file });
    return { backup: path.basename(file), lost };
  }

  async seed(p) {
    const { cloud, lock } = this;
    await this.quiet();
    cloud.db = new SealedDb(lock.db, p.epoch, p.file.code);
    cloud.state.pending = {}; cloud.state.owed = {};
    cloud.saveState();
    cloud.locking = true;
    this.next('seed', { switched: true });
    cloud._resetsAt = 0; cloud._cloudResets = {};
    await cloud.guard(() => cloud.resets(true));
    const ids = Object.keys(cloud.accounts.data.accounts);
    for (const id of ids) await cloud.guard(() => cloud._sync(id, 0));
    for (const id of ids) {
      const { data: doc, bad } = await cloud.db.getTagged(`accounts/${enc(id)}`);
      let d = null;
      try { d = doc && !bad ? JSON.parse(doc.data) : null; } catch { d = null; }
      const r = cloud.records(id);
      const same = d && d.account && d.account.id === id && M.PARTS.every((k) => M.same(d[k] || null, (r[k] && r[k].cs && r[k].cs.b) || null));
      if (!same) no(`An account didn't come back from the database as it was sent (${(r.account && r.account.username) || id}). Press Finish lock to try again.`);
    }
    this.next('publish');
    return { accounts: ids.length };
  }

  async publish(p) {
    await this.lock.publish(this.record(p, 'active', p.counter + 1));
    this.next('clean');
  }

  async clean(p) {
    const { lock } = this;
    if (!p.backup || !fs.existsSync(p.backup)) this.log('  🔒 The backup file has been moved, so the old data is removed without it being checked again.');
    if (p.from) await lock.db.remove(`e/${p.from}`);
    else for (const what of ['accounts', 'revs', 'names', 'resets']) await lock.db.remove(what);
    lock.state.epoch = p.epoch;
    lock.state.counter = p.counter + 1;
    lock.state.commit = p.commit;
    lock.state.repo = p.repo;
    this.drop();
  }
}

module.exports = LockAction;
