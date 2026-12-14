'use strict';

// git and npm for push updates: used by the launcher (run.js, which keeps its copy in memory, so a broken update can
// still be undone) and by the server (server/core/Updater.js). Everything runs without a prompt and with a time limit.

const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');

/** Run a program → { code, out: Buffer, err: string, missing }. Never rejects. */
function run(cmd, args, { cwd, env = process.env, timeout = 60_000, input = null, shell = false, maxBytes = 100e6 } = {}) {
  return new Promise((resolve) => {
    let child;
    try {
      child = spawn(cmd, args, { cwd, env, shell, windowsHide: true, stdio: [input == null ? 'ignore' : 'pipe', 'pipe', 'pipe'] });
    } catch (err) { resolve({ code: -1, out: Buffer.alloc(0), err: err.message }); return; }
    const out = []; const errs = []; let size = 0; let why = null;
    const give = (reason) => { why = reason; child.kill(); child.stdout.destroy(); child.stderr.destroy(); };
    const timer = setTimeout(() => give('it took too long'), timeout);
    child.stdout.on('data', (d) => { size += d.length; if (size > maxBytes) give('too much output'); else out.push(d); });
    child.stderr.on('data', (d) => { errs.push(d); if (errs.length > 200) errs.shift(); });
    child.on('error', (err) => { clearTimeout(timer); resolve({ code: -1, out: Buffer.alloc(0), err: err.message, missing: err.code === 'ENOENT' }); });
    child.on('close', (code) => { clearTimeout(timer); resolve({ code: why ? -1 : code, out: Buffer.concat(out), err: why || Buffer.concat(errs).toString() }); });
    if (input != null) { child.stdin.on('error', () => {}); child.stdin.end(input); }
  });
}

function gitEnv(extra) {
  const env = { ...process.env };
  for (const k of ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE', 'GIT_OBJECT_DIRECTORY', 'GIT_COMMON_DIR', 'GIT_NAMESPACE']) delete env[k];
  // (never stop to ask for a password: fail, and say why)
  Object.assign(env, { GIT_TERMINAL_PROMPT: '0', GCM_INTERACTIVE: 'never', GIT_ASKPASS: '', SSH_ASKPASS: '' });
  env.GIT_SSH_COMMAND ||= 'ssh -oBatchMode=yes';
  return { ...env, ...extra };
}

/** The end of an error message, without any password in a web address. */
const tidy = (text) => String(text || '').replace(/(\w+:\/\/)[^/\s@]+@/g, '$1').trim().split('\n').slice(-6).join('\n');

/** git in a folder → { ok, out, err }. Throws on failure unless soft. */
async function git(root, args, { soft = false, env, ...opts } = {}) {
  const r = await run('git', ['-c', 'core.quotepath=false', ...args], { cwd: root, env: gitEnv(env), ...opts });
  const res = { ok: r.code === 0, out: r.out.toString('utf8').replace(/[\r\n]+$/, ''), err: tidy(r.err), missing: r.missing };
  if (!res.ok && !soft) throw new Error(res.missing ? 'git isn\'t installed on this computer.' : res.err || `git ${args[0]} failed.`);
  return res;
}

function gitDir(root) {
  const dot = path.join(root, '.git');
  if (!fs.statSync(dot).isFile()) return dot;
  return path.resolve(root, fs.readFileSync(dot, 'utf8').replace(/^gitdir:\s*/, '').trim());
}

/** The commit that's checked out (read from .git, no git needed), or null. */
function headSha(root) {
  try {
    const dir = gitDir(root);
    const head = fs.readFileSync(path.join(dir, 'HEAD'), 'utf8').trim();
    if (!head.startsWith('ref:')) return head;
    const ref = head.slice(4).trim();
    let common = dir;
    try { common = path.resolve(dir, fs.readFileSync(path.join(dir, 'commondir'), 'utf8').trim()); } catch { /* (not a worktree) */ }
    try { return fs.readFileSync(path.join(common, ref), 'utf8').trim(); } catch { /* (packed) */ }
    const line = fs.readFileSync(path.join(common, 'packed-refs'), 'utf8').split('\n').find((l) => l.trim().endsWith(` ${ref}`));
    return line ? line.split(' ')[0] : null;
  } catch { return null; }
}

/** Is this folder itself a git checkout (not a ZIP download, maybe inside someone else's repository)? */
async function isCheckout(root) {
  const r = await git(root, ['rev-parse', '--show-toplevel'], { soft: true });
  if (r.missing) return 'nogit';
  if (!r.ok) return false;
  const real = (p) => { const x = fs.realpathSync.native(path.resolve(p)); return process.platform === 'win32' ? x.toLowerCase() : x; };
  return real(r.out) === real(root);
}

// data/update.json: { "publish": true } on the computer that pushes; { "autoUpdate": false } turns auto-update off
function readConfig(root) {
  let raw;
  try { raw = fs.readFileSync(path.join(root, 'data', 'update.json'), 'utf8'); } catch (err) {
    if (err.code === 'ENOENT') return { publish: false, auto: true };
    return { error: `Can't read data/update.json (${err.code}), so updates are off.` };
  }
  try {
    const c = JSON.parse(raw.replace(/^\ufeff/, ''));
    return { publish: Boolean(c.publish), auto: c.autoUpdate !== false };
  } catch { return { error: 'data/update.json isn\'t valid JSON, so updates are off until it\'s fixed.' }; }
}

// what the updater remembers (inside .git, so it's never committed): pending, bad, hold, note
function readState(root) {
  try { return JSON.parse(fs.readFileSync(path.join(gitDir(root), 'bullis-update.json'), 'utf8')) || {}; } catch { return {}; }
}
function writeState(root, patch) {
  try { fs.writeFileSync(path.join(gitDir(root), 'bullis-update.json'), JSON.stringify({ ...readState(root), ...patch })); } catch (err) { console.warn(`  ⬆️  Couldn't note the update: ${err.message}`); }
}

/** Tracked files changed here (not new files). */
async function changedFiles(root) {
  const r = await git(root, ['status', '--porcelain', '-z', '--untracked-files=no', '--no-renames']);
  return r.out.split('\0').filter(Boolean).map((l) => l.slice(3));
}

async function packagesChanged(root, from, to) {
  return (await git(root, ['diff', '--name-only', from, to, '--', 'package.json', 'package-lock.json'])).out !== '';
}

async function npmInstall(root) {
  const args = ['install', '--no-save', '--no-audit', '--no-fund'];
  // (npm's own script, when npm started us; BULLIS_NPM_CMD: the test's stand-in)
  const cli = process.env.BULLIS_NPM_CMD || (/npm-cli\.js$/.test(process.env.npm_execpath || '') ? process.env.npm_execpath : null);
  const opts = { cwd: root, timeout: 10 * 60_000 };
  const r = cli ? await run(process.execPath, [cli, ...args], opts)
    : await run(process.platform === 'win32' ? 'npm.cmd' : 'npm', args, { ...opts, shell: process.platform === 'win32' });
  await git(root, ['checkout', '--', 'package-lock.json'], { soft: true }); // (npm may rewrite it: that would block the next update)
  if (r.code !== 0) throw new Error(`npm install failed: ${tidy(r.err)}`);
}

/** Move forward to a fetched commit. Never merges, never writes over a file of yours. */
async function fastForward(root, to) {
  if ((await changedFiles(root)).includes('package-lock.json')) await git(root, ['checkout', '--', 'package-lock.json']);
  await git(root, ['merge', '--ff-only', '--no-overwrite-ignore', '--quiet', to], { timeout: 5 * 60_000 });
}

/** Back to the commit before. Untracked and ignored files (player data) aren't touched. */
async function rollBack(root, from) {
  const back = () => git(root, ['reset', '--keep', '--quiet', from], { soft: true });
  if ((await back()).ok) return;
  // (a word list the newer version changed was edited meanwhile: keep a copy of it, then go back)
  const keep = path.join(gitDir(root), 'bullis-saved');
  for (const f of (await changedFiles(root)).filter((x) => x.startsWith('data/'))) {
    fs.mkdirSync(keep, { recursive: true });
    const to = path.join(keep, `${Date.now()}-${path.basename(f)}`);
    fs.copyFileSync(path.join(root, f), to);
    console.log(`  ⬆️  Your edited ${f} is kept as ${to}`);
    await git(root, ['checkout', '--', f]);
  }
  const r = await back();
  if (!r.ok) throw new Error(r.err);
}

module.exports = {
  run, git, gitDir, headSha, isCheckout, readConfig, readState, writeState, changedFiles, packagesChanged, npmInstall, fastForward, rollBack,
};
