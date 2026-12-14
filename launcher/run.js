'use strict';

// What `npm start` and `npm run share` run: starts server/index.js, and starts it again when it asks to (a push
// update: server/core/Updater.js). If a new version won't start, it goes back to the one before.
// This file and git.js are loaded once, so a change to them needs a manual restart (Ctrl+C, npm start). Keep it small.

const path = require('path');
const { spawn } = require('child_process');
const G = require('./git');

const ROOT = path.resolve(process.env.BULLIS_REPO_DIR || path.join(__dirname, '..'));
const RESTART = 75; // the server's exit codes
const PORT_BUSY = 76;
// a new version counts as good once it has run this long; one that isn't listening by READY_MS never will be
const HEALTH_MS = Number(process.env.BULLIS_UPDATE_HEALTH_MS) || 30_000;
const READY_MS = Number(process.env.BULLIS_UPDATE_READY_MS) || 180_000;

const env = { ...process.env, BULLIS_SUPERVISED: '1' };
if (process.argv.includes('--share')) env.BULLIS_TUNNEL = '1';

let child = null;
let stopping = 0;
const say = (text) => console.log(`  ⬆️  ${text}`);
const short = (sha) => String(sha).slice(0, 7);

/** Run the server until it exits. update: it's a new version, on trial. → { code, ready, proven, restart } */
function serve(update) {
  return new Promise((resolve) => {
    const out = { ready: false, proven: false, restart: null };
    let timer = null;
    child = spawn(process.execPath, [path.join(ROOT, 'server', 'index.js')], { cwd: ROOT, env, stdio: ['inherit', 'inherit', 'inherit', 'ipc'] });
    if (update) timer = setTimeout(() => child.kill('SIGKILL'), READY_MS);
    child.on('message', (m) => {
      if (m && m.type === 'restart') out.restart = m;
      if (!m || m.type !== 'ready') return;
      out.ready = true;
      clearTimeout(timer);
      if (update) timer = setTimeout(() => { out.proven = true; G.writeState(ROOT, { pending: null, hold: null, note: null }); say(`Version ${short(update.to)} is running well.`); }, HEALTH_MS);
    });
    const done = (code) => { clearTimeout(timer); child = null; resolve({ ...out, code }); };
    child.on('error', (err) => { console.error(err.message); done(1); });
    child.on('exit', (code) => done(code ?? 1));
  });
}

/** Fast-forward to the fetched commit (the server has checked it can). → the update on trial, or null. */
async function install(to) {
  const config = G.readConfig(ROOT);
  const from = G.headSha(ROOT);
  if (config.error || config.publish || !from) return null; // (the computer that pushes never pulls)
  const update = { from, to };
  G.writeState(ROOT, { pending: update, note: null });
  say(`Installing version ${short(to)}…`);
  try {
    await G.fastForward(ROOT, to);
    if (await G.packagesChanged(ROOT, from, to)) { say('Installing packages (npm install)…'); await G.npmInstall(ROOT); }
    return update;
  } catch (err) {
    if (stopping) return null; // (Ctrl+C part way: the next start finishes it)
    if (G.headSha(ROOT) !== from) await G.rollBack(ROOT, from).then(() => G.npmInstall(ROOT)).catch((e) => say(e.message));
    const note = `Version ${short(to)} didn't install: ${err.message}`;
    G.writeState(ROOT, { pending: null, note, hold: { sha: to, until: Date.now() + 30 * 60_000 } });
    say(note);
    return null;
  }
}

async function undo({ from, to }) {
  say(`Version ${short(to)} didn't start, so going back to ${short(from)}.`);
  let note = `Version ${short(to)} didn't start on this computer, so it went back to ${short(from)}. It waits for a newer push.`;
  try {
    await G.rollBack(ROOT, from);
    if (await G.packagesChanged(ROOT, from, to)) await G.npmInstall(ROOT);
  } catch (err) {
    note = `Version ${short(to)} didn't start, and going back didn't work: ${err.message}  (in the project folder: git reset --keep ${short(from)})`;
  }
  G.writeState(ROOT, { pending: null, note, bad: [...(G.readState(ROOT).bad || []), to].slice(-20) });
  say(note);
}

/** An update that was cut off before it proved itself (Ctrl+C, the computer shut down). */
async function unfinished() {
  const update = G.readState(ROOT).pending;
  if (!update) return null;
  if (G.headSha(ROOT) !== update.to) { G.writeState(ROOT, { pending: null }); return null; }
  try {
    if (await G.packagesChanged(ROOT, update.from, update.to)) await G.npmInstall(ROOT);
  } catch (err) { say(err.message); }
  return update;
}

async function main() {
  let update = await unfinished();
  let undone = null;
  while (!stopping) {
    const r = await serve(update);
    if (r.ready) undone = null;
    if (stopping) break;
    if (r.code === RESTART) {
      if (update) G.writeState(ROOT, { pending: null, hold: null, note: null }); // (it ran well enough to ask)
      if (r.restart && r.restart.tunnel) env.BULLIS_TUNNEL = r.restart.tunnel;
      update = r.restart && r.restart.to ? await install(r.restart.to) : null;
      continue;
    }
    if (update && !r.proven && r.code !== PORT_BUSY) {
      await undo(update);
      undone = update.to;
      update = null;
      continue;
    }
    // (the version before doesn't start either: it wasn't the update's fault)
    if (undone) G.writeState(ROOT, { bad: (G.readState(ROOT).bad || []).filter((s) => s !== undone) });
    process.exit(r.code);
  }
  process.exit(0);
}

// Ctrl+C and friends: the server saves and exits, then this does. (A message, not a kill: on Windows a kill can't be
// caught, so nothing would be saved. If this process is killed outright, the server notices and stops by itself.)
function stop() {
  if (stopping) { if (Date.now() - stopping > 2000 && child) child.kill('SIGKILL'); return; } // (a second Ctrl+C: now)
  stopping = Date.now();
  if (!child) return; // (mid-install: it finishes, then nothing is started)
  child.send({ type: 'stop' }, () => {});
  setTimeout(() => child && child.kill('SIGKILL'), 10_000).unref();
}
for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP', 'SIGBREAK']) process.on(signal, stop);

main().catch((err) => { console.error(err); if (child) child.kill(); process.exit(1); });
