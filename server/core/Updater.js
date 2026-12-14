'use strict';

const fs = require('fs');
const path = require('path');
const G = require('../../launcher/git');
const PushUpdate = require('./PushUpdate');
const { shutdown } = require('./Shutdown');

// Push updates. One computer is the publisher (data/update.json: { "publish": true }): its "Push update" button sends
// its code to GitHub (PushUpdate.js). Every other server is a receiver: once a minute (or "Check for updates") it asks
// GitHub for main, and if that has moved on it restarts into it straight away (launcher/run.js does the installing,
// and undoes a version that won't start). Open pages reload when the server's version (its commit) changes.
// Socket API: update:status, update:check, update:preview, update:push { token }; the server sends update:version,
// update:status and update:restarting.

const CHECK_MS = Number(process.env.BULLIS_UPDATE_CHECK_MS) || 60_000;
const FIRST_MS = Number(process.env.BULLIS_UPDATE_FIRST_MS) || 5_000;
const WARN_MS = 1200; // (the "Updating…" screen gets there before the server goes)
const RESTART = 75;
const short = (sha) => String(sha || '').slice(0, 7);
const isData = (f) => /^"?data\//i.test(f);

/** Test data files are set: someone's testing (as in CloudDb). */
const testData = (env) => Object.keys(env).some((k) => env[k] && (k === 'BULLIS_STAFF_LOG' || /^BULLIS_\w+_FILE$/.test(k)));

const LOOPBACK = /^(::1|(::ffff:)?127(\.\d{1,3}){3})$/;
const PROXIED = ['x-forwarded-for', 'x-forwarded-host', 'x-forwarded-proto', 'forwarded', 'x-real-ip', 'cf-connecting-ip', 'cf-ray', 'true-client-ip', 'via'];
/**
 * Is this connection a browser on this computer, on this computer's own address? The internet link and other proxies
 * also arrive from 127.0.0.1, so: a loopback address, no proxy headers, a localhost Host, and (a web page elsewhere
 * can open a socket to localhost) no Origin but this site's.
 */
function fromThisComputer(handshake, port) {
  const h = handshake.headers || {};
  if (!LOOPBACK.test(handshake.address || '') || PROXIED.some((k) => h[k])) return false;
  const local = ['localhost', '127.0.0.1', '[::1]'].flatMap((n) => (Number(port) === 80 ? [n, `${n}:80`] : [`${n}:${port}`]));
  if (!local.includes(String(h.host || '').toLowerCase())) return false;
  if (h.origin && !local.some((n) => h.origin.toLowerCase() === `http://${n}`)) return false;
  return !h['sec-fetch-site'] || ['same-origin', 'none'].includes(h['sec-fetch-site']);
}

class Updater {
  constructor({ io, auth, port, tunnel = null, root = null, env = process.env, log = console.log }) {
    Object.assign(this, { io, auth, port, tunnel, env, log });
    this.root = path.resolve(root || env.BULLIS_REPO_DIR || path.join(__dirname, '..', '..'));
    this.version = G.headSha(this.root); // (what's running: read now, before anything moves)
    this.off = null; // (why updates are off altogether)
    this.blocked = null; // (why this copy can't use git: a ZIP download)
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
    // (only under launcher/run.js: `node server/index.js`, as the tests run it, never pulls, pushes or restarts)
    if (env.BULLIS_SUPERVISED !== '1' || !process.send) { this.off = 'Updates need the site started with npm start.'; return; }
    const test = testData(env);
    if (test && !env.BULLIS_REPO_DIR) { this.off = 'Updates are off: test data files are set.'; return; }
    const checkout = await G.isCheckout(this.root);
    if (checkout === 'nogit') this.blocked = 'git isn\'t installed, so this copy can\'t update itself. Install git, then restart.';
    else if (!checkout) {
      this.blocked = 'This copy was downloaded as a ZIP, so it can\'t update itself. To fix it: git clone the project into a new folder, copy your player files from data/ into it, then npm install and npm start.';
    }
    if (test && !this.blocked) {
      // (and then only a repository whose origin is a folder on this computer: a test can't reach GitHub)
      const url = (await G.git(this.root, ['remote', 'get-url', 'origin'], { soft: true })).out;
      if (!url || !(path.isAbsolute(url) || url.startsWith('file://'))) this.off = 'Updates are off: test data files are set.';
    }
  }

  /** Once the server's listening. */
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
    // (the config is read each time, so turning it off or on doesn't need a restart)
    this.first = setTimeout(() => this.check(), FIRST_MS);
    this.timer = setInterval(() => this.check(), CHECK_MS);
    this.first.unref(); this.timer.unref();
  }

  set(state, message = '') {
    const changed = state !== this.state || message !== this.message;
    this.state = state; this.message = message;
    if (!changed) return;
    if (['skipped', 'failed'].includes(state)) this.log(`  ⬆️  ${message}`); // (the launcher says what it installs)
    for (const socket of this.io.sockets.sockets.values()) if (socket.data.updates) socket.emit('update:status', this.status(socket));
  }

  /** manual: the button (it installs even with auto-update off, and tries a failed install again). */
  async check(manual = false) {
    await this.ready;
    if (this.off || this.restarting || this.pushing) return;
    this.busy ||= this._check(manual)
      .catch((err) => this.set('failed', `Couldn't check for updates: ${err.message}`))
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

  /** What here would stop the update, or null. */
  async inTheWay(head, sha) {
    // (the staff panel edits the word lists in data/, and npm can rewrite package-lock.json: neither counts as yours)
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

  /** Warn everyone, then exit for the launcher to start again (to: after installing that commit). */
  restart(to = null) {
    if (this.restarting) return;
    this.restarting = true;
    this.io.emit('update:restarting', {});
    const t = this.tunnel && this.tunnel.state;
    setTimeout(() => {
      process.send({ type: 'restart', to, tunnel: t === 'on' || t === 'starting' ? '1' : '0' }, () => shutdown(RESTART));
    }, WARN_MS);
  }

  // ------------------------------------------------------------------ sockets
  isStaff(socket) {
    return Boolean(socket.data.profile && socket.data.profile.staff && this.auth.isStaff(socket.data.auth));
  }

  /** What this connection may see and do ({ ok: false }: nothing). */
  status(socket) {
    const local = fromThisComputer(socket.handshake, this.port);
    const staff = this.isStaff(socket);
    if (!local && !staff) return { ok: false, error: 'Updates are for the server\'s own computer and staff.' };
    const config = this.off ? {} : G.readConfig(this.root);
    const publisher = Boolean(config.publish);
    return {
      ok: true,
      role: this.off ? 'off' : publisher ? 'publisher' : 'receiver',
      auto: Boolean(config.auto),
      canPush: publisher && local && staff && !this.blocked,
      // (on the pushing computer but not signed in as staff, or not on localhost: say how to get the button)
      pushHint: publisher && !(local && staff) ? (local ? 'Sign in as staff to push an update.' : 'Push from http://localhost on the server\'s computer.') : null,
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
      await this.check(true);
      return this.status(socket);
    });
    // Push update: this computer, staff, publisher. All three, every time.
    const publish = (fn) => async (data) => {
      if (!this.status(socket).canPush) return { ok: false, error: 'Only staff on the publishing computer (at http://localhost) can push an update.' };
      if (this.pushing || this.restarting || this.busy) return { ok: false, error: 'Busy with an update. Try again in a moment.' };
      this.pushing = true;
      try { return await fn(data); } finally { this.pushing = false; }
    };
    const opts = () => ({ auth: this.auth, env: this.env });
    on('update:preview', publish(async () => {
      const p = await PushUpdate.prepare(this.root, opts());
      if (p.nothing) return { ok: true, nothing: true };
      return { ok: true, files: p.files, token: p.token };
    }));
    on('update:push', publish(async ({ token }) => {
      const p = await PushUpdate.push(this.root, token, opts());
      this.log(`  ⬆️  Update pushed (${short(p.commit)}). Restarting to run it…`);
      this.set('installing', 'Pushed. Restarting…');
      setTimeout(() => this.restart(), 800); // (after this answer's gone)
      return { ok: true, version: short(p.commit), count: p.files.length };
    }));
  }

  /** index.html with the version it was served by, so a page knows when the server has moved on. */
  shell(publicDir) {
    return (_req, res) => {
      const html = fs.readFileSync(path.join(publicDir, 'index.html'), 'utf8');
      res.set('Cache-Control', 'no-cache').type('html');
      res.send(this.version ? html.replace('<head>', `<head>\n  <meta name="bullis-version" content="${this.version}" />`) : html);
    };
  }
}

module.exports = Updater;
module.exports.fromThisComputer = fromThisComputer;
