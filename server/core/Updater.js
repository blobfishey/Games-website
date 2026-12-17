'use strict';

const fs = require('fs');
const path = require('path');
const G = require('../../launcher/git');
const PushUpdate = require('./PushUpdate');
const ModuleMap = require('./ModuleMap');
const { shutdown } = require('./Shutdown');

const CHECK_MS = Number(process.env.BULLIS_UPDATE_CHECK_MS) || 60_000;
const FAST_MS = Number(process.env.BULLIS_UPDATE_FAST_MS) || 15_000;
const FIRST_MS = Number(process.env.BULLIS_UPDATE_FIRST_MS) || 5_000;
const WARN_MS = 1200;
const RESTART = 75;
const short = (sha) => String(sha || '').slice(0, 7);
const isData = (f) => /^"?data\//i.test(f);

const testData = (env) => Object.keys(env).some((k) => env[k] && (k === 'BULLIS_STAFF_LOG' || /^BULLIS_\w+_FILE$/.test(k)));

const LOOPBACK = /^(::1|(::ffff:)?127(\.\d{1,3}){3})$/;
const PROXIED = ['x-forwarded-for', 'x-forwarded-host', 'x-forwarded-proto', 'forwarded', 'x-real-ip', 'cf-connecting-ip', 'cf-ray', 'true-client-ip', 'via'];
function fromThisComputer(handshake, port) {
  const h = handshake.headers || {};
  if (!LOOPBACK.test(handshake.address || '') || PROXIED.some((k) => h[k])) return false;
  const local = ['localhost', '127.0.0.1', '[::1]'].flatMap((n) => (Number(port) === 80 ? [n, `${n}:80`] : [`${n}:${port}`]));
  if (!local.includes(String(h.host || '').toLowerCase())) return false;
  if (h.origin && !local.some((n) => h.origin.toLowerCase() === `http://${n}`)) return false;
  return !h['sec-fetch-site'] || ['same-origin', 'none'].includes(h['sec-fetch-site']);
}

class Updater {
  constructor({ io, auth, port, tunnel = null, root = null, env = process.env, log = console.log, lock = null, locker = null }) {
    Object.assign(this, { io, auth, port, tunnel, env, log, lock, locker });
    this.root = path.resolve(root || env.BULLIS_REPO_DIR || path.join(__dirname, '..', '..'));
    this.version = G.headSha(this.root);
    this.off = null;
    this.blocked = null;
    this.state = 'idle';
    this.message = '';
    this.busy = null;
    this.pushing = false;
    this.restarting = false;
    this.ready = this.setUp().catch((err) => { this.off = `Updates are off: ${err.message}`; });
    io.on('connection', (socket) => this.wire(socket));
  }

  async setUp() {
    const { env } = this;
    if (env.BULLIS_SUPERVISED !== '1' || !process.send) { this.off = 'Updates need the site started with npm start.'; return; }
    const test = testData(env);
    if (test && !env.BULLIS_REPO_DIR) { this.off = 'Updates are off: test data files are set.'; return; }
    const checkout = await G.isCheckout(this.root);
    if (checkout === 'nogit') this.blocked = 'git isn\'t installed, so this copy can\'t update itself. Install git, then restart.';
    else if (!checkout) {
      this.blocked = 'This copy was downloaded as a ZIP, so it can\'t update itself. To fix it: git clone the project into a new folder, copy your player files from data/ into it, then npm install and npm start.';
    }
    if (test && !this.blocked) {
      const url = (await G.git(this.root, ['remote', 'get-url', 'origin'], { soft: true })).out;
      if (!url || !(path.isAbsolute(url) || url.startsWith('file://'))) this.off = 'Updates are off: test data files are set.';
    }
  }

  async start() {
    await this.ready;
    if (this.off) return;
    const config = G.readConfig(this.root);
    if (config.error) this.log(`   ⬆️  ${config.error}`);
    else if (config.publish) this.log('   ⬆️  This computer pushes updates (the "Push update" button on http://localhost). It never pulls.');
    else if (this.blocked) this.log(`   ⬆️  ${this.blocked}`);
    else this.log(config.auto ? '   ⬆️  Auto-update: ON (checks every minute; turn off in data/update.json)' : '   ⬆️  Auto-update: off (the "Check for updates" button still works)');
    const note = G.readState(this.root).note;
    if (note) this.log(`   ⬆️  ${note}`);
    this.first = setTimeout(() => this.check(), FIRST_MS);
    this.timer = setInterval(() => this.check(), CHECK_MS);
    this.fast = setInterval(() => { if (this.lock && this.lock.locked) this.check(); }, FAST_MS);
    this.first.unref(); this.timer.unref(); this.fast.unref();
  }

  set(state, message = '') {
    const changed = state !== this.state || message !== this.message;
    this.state = state; this.message = message;
    if (!changed) return;
    if (['skipped', 'failed'].includes(state)) this.log(`  ⬆️  ${message}`);
    for (const socket of this.io.sockets.sockets.values()) if (socket.data.updates) socket.emit('update:status', this.status(socket));
  }

  async check(manual = false) {
    await this.ready;
    if (this.off || this.restarting || this.pushing) return;
    this.busy ||= this._check(manual)
      .catch((err) => this.set('failed', `Couldn't check for updates: ${err.message}`))
      .then(() => this.lock && this.lock.check())
      .finally(() => { this.busy = null; });
    await this.busy;
  }

  async _check(manual) {
    const config = G.readConfig(this.root);
    if (config.error) return this.set('failed', config.error);
    if (!manual && (config.publish || !config.auto)) return null;
    if (this.blocked) return this.set('skipped', this.blocked);
    if (manual) this.set('checking', 'Checking…');
    const git = (args, o) => G.git(this.root, args, o);
    const remote = (await git(['ls-remote', 'origin', 'refs/heads/main'], { timeout: 30_000 })).out.split(/\s/)[0];
    if (!remote) return this.set('failed', 'GitHub has no main branch to compare with.');
    const head = G.headSha(this.root);
    if (config.publish) return this.set('current', remote === head ? 'GitHub has this version.' : 'GitHub has a different version from this computer.');
    const memory = G.readState(this.root);
    const undone = (sha) => (memory.bad || []).includes(sha)
      && this.set('failed', `The newest version (${short(sha)}) didn't start on this computer, so it was undone. It waits for a newer push.`);
    if (remote === head) return this.set('current', 'Up to date.');
    if ((memory.bad || []).includes(remote)) return undone(remote);
    if (!manual && memory.hold && memory.hold.sha === remote && Date.now() < memory.hold.until) return this.set('failed', memory.note);
    const branch = (await git(['symbolic-ref', '--short', '-q', 'HEAD'], { soft: true })).out;
    if (branch !== 'main') return this.set('skipped', 'Not updated: this copy isn\'t on the main branch (git checkout main).');
    if (['MERGE_HEAD', 'rebase-merge', 'rebase-apply'].some((f) => fs.existsSync(path.join(G.gitDir(this.root), f)))) {
      return this.set('skipped', 'Not updated: there\'s an unfinished merge here (git status).');
    }
    await git(['fetch', '--quiet', 'origin', 'main'], { timeout: 120_000 });
    const sha = (await git(['rev-parse', 'FETCH_HEAD'])).out;
    if ((memory.bad || []).includes(sha)) return undone(sha);
    const contains = async (a, b) => (await git(['merge-base', '--is-ancestor', a, b], { soft: true })).ok;
    if (await contains(sha, head)) return this.set('current', 'Up to date.');
    if (!await contains(head, sha)) return this.set('skipped', 'Not updated: this copy has commits of its own, so it can\'t just move forward (git status).');
    const problem = await this.inTheWay(head, sha);
    if (problem) return this.set('skipped', problem);
    this.set('installing', `Installing version ${short(sha)}…`);
    return this.restart(sha);
  }

  async inTheWay(head, sha) {
    const changed = (await G.changedFiles(this.root)).filter((f) => f !== 'package-lock.json');
    const code = changed.filter((f) => !isData(f));
    if (code.length) return `Not updated: files here have been changed (${code.slice(0, 3).join(', ')}${code.length > 3 ? '…' : ''}). Undo them (git stash) and it installs by itself.`;
    const diff = (await G.git(this.root, ['diff', '--name-status', '--no-renames', head, sha])).out;
    for (const line of diff.split('\n').filter(Boolean)) {
      const [status, file] = line.split('\t');
      if (status === 'A' && fs.existsSync(path.join(this.root, file))) return `Not updated: the update would write over your own file ${file}. Move it somewhere else.`;
      if (changed.includes(file)) return `Not updated: the update changes ${file}, which was changed here too. Keep a copy of yours, then: git checkout -- ${file}`;
    }
    return null;
  }

  restart(to = null) {
    if (this.restarting) return;
    this.restarting = true;
    this.io.emit('update:restarting', {});
    const t = this.tunnel && this.tunnel.state;
    setTimeout(() => {
      process.send({ type: 'restart', to, tunnel: t === 'on' || t === 'starting' ? '1' : '0' }, () => shutdown(RESTART));
    }, WARN_MS);
  }

  isStaff(socket) {
    return Boolean(socket.data.profile && socket.data.profile.staff && this.auth.isStaff(socket.data.auth));
  }

  isDeveloper(socket) {
    return Boolean(this.isStaff(socket) && socket.data.profile.developer && socket.data.developer === true);
  }

  maySee(socket) {
    return Boolean(socket.data.profile && socket.data.profile.staffView && this.auth.isStaff(socket.data.auth));
  }

  status(socket) {
    const local = fromThisComputer(socket.handshake, this.port);
    const staff = this.maySee(socket);
    if (!local && !staff) return { ok: false, error: 'Updates are for the server\'s own computer and staff.' };
    const config = this.off ? {} : G.readConfig(this.root);
    const publisher = Boolean(config.publish);
    return {
      ok: true,
      role: this.off ? 'off' : publisher ? 'publisher' : 'receiver',
      auto: Boolean(config.auto),
      problem: this.blocked || null,
      canPush: publisher && local && staff && !this.blocked && this.isDeveloper(socket),
      canLock: Boolean(publisher && local && !this.blocked && this.locker && this.locker.available && this.isDeveloper(socket)),
      lockPending: Boolean(this.locker && this.locker.pending),
      canToggleLock: Boolean(publisher && local && !this.blocked && this.locker && this.locker.available && this.locker.lock.code && !this.locker.lock.code.bad && !this.locker.pending && this.isDeveloper(socket)),
      lockOn: this.locker && this.locker.lock.code && !this.locker.lock.code.bad ? this.locker.lock.toggleOn !== false : null,
      pushHint: publisher && !(local && staff && this.isDeveloper(socket)) ? (local ? (staff ? 'Developer mode is needed to push an update.' : 'Sign in as staff to push an update.') : 'Push update, Lock and the lock switch only work at http://localhost on the computer that publishes updates (the owner\'s), even for Developer.') : null,
      version: short(this.version) || null,
      state: this.off ? 'off' : this.state,
      message: this.off || this.message,
      note: this.off ? null : G.readState(this.root).note || null,
    };
  }

  wire(socket) {
    socket.emit('update:version', { version: this.version });
    const on = (event, fn) => socket.on(event, async (data, cb) => {
      if (typeof cb !== 'function') return;
      try {
        await this.ready;
        cb(await fn(data || {}));
      } catch (err) {
        if (!(err instanceof PushUpdate.Refused)) console.error('[update]', err);
        cb({ ok: false, error: err.message });
      }
    });
    on('update:status', () => { const s = this.status(socket); socket.data.updates = s.ok; return s; });
    on('update:check', async () => {
      if (!this.status(socket).ok) return this.status(socket);
      socket.data.updates = true;
      if (!fromThisComputer(socket.handshake, this.port) && !this.isStaff(socket)) return { ...this.status(socket), state: 'current', message: 'Up to date.' };
      await this.check(true);
      return this.status(socket);
    });
    const publish = (fn, view) => async (data) => {
      const refused = { ok: false, error: 'Only staff on the publishing computer (at http://localhost) can push an update.' };
      if (!this.isDeveloper(socket)) return this.maySee(socket) ? view(this.status(socket)) : refused;
      if (!this.status(socket).canPush) return refused;
      if (this.pushing || this.restarting || this.busy) return { ok: false, error: 'Busy with an update. Try again in a moment.' };
      this.pushing = true;
      try { return await fn(data); } finally { this.pushing = false; }
    };
    const opts = () => ({ auth: this.auth, env: this.env });
    on('update:preview', publish(async () => {
      const p = await PushUpdate.prepare(this.root, opts());
      if (p.nothing) return { ok: true, nothing: true };
      return { ok: true, files: p.files, token: p.token };
    }, () => ({ ok: true, nothing: true })));
    const locking = (fn) => publish(async (data) => {
      if (!this.locker || !this.locker.available) return { ok: false, error: 'Lock needs cloud accounts, on the owner\'s computer.' };
      return fn(data);
    }, () => ({ ok: false, error: 'Only the owner can use Lock.' }));
    on('update:lockPreview', locking(async () => ({ ok: true, ...await this.locker.preview() })));
    on('update:lock', locking(async ({ token }) => {
      const r = await this.locker.run(token);
      this.set('current', 'Locked.');
      return { ok: true, ...r };
    }));
    on('update:lockToggle', locking(async () => ({ ok: true, ...await this.locker.toggle() })));
    on('update:push', publish(async ({ token }) => {
      if (this.locker && ['commit', 'push'].includes((this.locker.pending || {}).step)) throw new PushUpdate.Refused('A lock is half done: press Finish lock first.');
      const p = await PushUpdate.push(this.root, token, opts());
      this.log(`  ⬆️  Update pushed (${short(p.commit)}). Restarting to run it…`);
      this.set('installing', 'Pushed. Restarting…');
      setTimeout(() => this.restart(), 800);
      return { ok: true, version: short(p.commit), count: p.files.length };
    }, (status) => ({ ok: true, version: status.version, count: 0 })));
  }

  shell(publicDir) {
    const modules = new ModuleMap(publicDir);
    return (_req, res) => {
      const html = modules.apply(fs.readFileSync(path.join(publicDir, 'index.html'), 'utf8'));
      res.set('Cache-Control', 'no-cache').type('html');
      res.send(this.version ? html.replace('<head>', `<head>\n  <meta name="bullis-version" content="${this.version}" />`) : html);
    };
  }
}

module.exports = Updater;
module.exports.fromThisComputer = fromThisComputer;
