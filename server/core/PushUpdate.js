'use strict';

// The publisher's "Push update" (core/Updater.js): check what would go to GitHub, commit everything, push to main.
// The checks run on a copy of git's index, so a refusal leaves the repository exactly as it was. Never force-pushes.
// A secret that's found is named by its file and kind, never shown.

const fs = require('fs');
const os = require('os');
const path = require('path');
const G = require('../../launcher/git');

class Refused extends Error {}
const no = (message) => { throw new Refused(message); };

// (written so that none of these matches its own line here)
const PATTERNS = [
  ['a private key', /-----BEGIN [A-Z ]*PRIVATE KEY-----/],
  ['an Anthropic API key', /sk-ant-[A-Za-z0-9_-]{20,}/],
  ['an API key', /\bsk-(proj-|svcacct-)?[A-Za-z0-9_-]{32,}/],
  ['an AWS key', /\bAKIA[0-9A-Z]{16}\b/],
  ['a Google API key', /\bAIza[0-9A-Za-z_-]{35}/],
  ['a Google sign-in token', /\bya29\.[0-9A-Za-z_-]{30,}/],
  ['a GitHub token', /\b(gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{50,})/],
  ['a Slack token', /\bxox[abprs]-[A-Za-z0-9-]{10,}/],
  ['an auth token', /auth[_-]?token["']?\s*[:=]\s*["'][A-Za-z0-9_]{30,}["']/i],
];
const KEY_FILES = /(^|\/)(\.env(\..*)?|id_rsa|id_ed25519)$|\.(pem|p12|pfx)$|firebase-adminsdk/i;

/** This computer's own keys, to look for by value. */
function ownSecrets(root, { auth = null, env = process.env } = {}) {
  const data = path.join(root, 'data');
  const read = (file) => { try { return fs.readFileSync(file, 'utf8').trim(); } catch { return ''; } };
  const found = [
    ['this server\'s staff key', env.STAFF_KEY],
    ['this server\'s staff key', read(env.BULLIS_STAFF_KEY_FILE || path.join(data, 'staff-key.txt'))],
    ['this server\'s staff key', auth && !auth.staffKeyHashed ? auth.staffKey : ''],
    ['this server\'s sign-in secret', read(env.BULLIS_SECRET_FILE || path.join(data, 'secret.key'))],
    ['this computer\'s Anthropic key', read(path.join(data, 'anthropic-key.txt'))],
    ['this computer\'s Anthropic key', env.ANTHROPIC_API_KEY],
    ['this computer\'s OpenAI key', read(path.join(data, 'openai-key.txt'))],
    ['this computer\'s OpenAI key', env.OPENAI_API_KEY],
  ];
  const cloudFiles = [path.join(data, 'cloud-key.json')];
  try { const c = JSON.parse(read(env.BULLIS_CLOUD_FILE || path.join(data, 'cloud.json'))); if (c.keyFile) cloudFiles.push(path.resolve(data, c.keyFile)); } catch { /* (not set up) */ }
  for (const file of cloudFiles) {
    let key;
    try { key = JSON.parse(read(file)); } catch { continue; }
    const lines = String(key.private_key || '').split('\n').filter((l) => l.length >= 40 && !l.startsWith('-'));
    for (const value of [key.private_key_id, ...lines.slice(0, 4)]) found.push(['the cloud accounts key', value]);
  }
  return found.map(([kind, value]) => [kind, String(value || '').trim()]).filter(([, value]) => value.length >= 6);
}

/** Look through what's being added (commit messages too). → null, or { file, kind }. */
function scan(patch, secrets) {
  let file = ''; let message = false;
  for (const line of patch.split('\n')) {
    if (line.startsWith('\0')) { message = true; file = 'a commit message'; continue; }
    if (line.startsWith('diff --git ')) { message = false; file = line.replace(/^diff --git a\/.* b\//, ''); continue; }
    if (!message && (!line.startsWith('+') || /^\+\+\+ (b\/|\/dev\/null)/.test(line))) continue;
    const hit = PATTERNS.find(([, re]) => re.test(line)) || secrets.find(([, value]) => line.includes(value));
    if (hit) return { file, kind: hit[0] };
  }
  return null;
}

function checkPaths(entries) {
  for (const [status, file] of entries) {
    // (data/: only changes to the files already on GitHub, the word lists. Nothing added, nothing removed.)
    if (/^"?data\//i.test(file) && status !== 'M') {
      no(`${file} is in data/ (player data and keys stay on this computer). Only the files already there can change. Add it to .gitignore or move it.`);
    }
    if (status !== 'D' && KEY_FILES.test(file)) no(`${file} looks like a key or password file. Add it to .gitignore or move it.`);
  }
}

/** Parse (never run) every JavaScript file, exactly as it would be committed. */
async function checkSyntax(root, tmp, env) {
  const tracked = (await G.git(root, ['ls-files', '-z', '--cached'], { env })).out.split('\0')
    .filter((f) => /\.(js|mjs|cjs)$|^package(-lock)?\.json$/.test(f) && !f.startsWith('node_modules/'));
  const dir = path.join(tmp, 'files');
  await G.git(root, ['checkout-index', '-f', '-z', '--stdin', `--prefix=${dir.replace(/\\/g, '/')}/`], { env, input: `${tracked.join('\0')}\0` });
  // (package.json here first: Node reads it to run anything in the project, the check included)
  for (const name of tracked.filter((f) => f.endsWith('.json'))) {
    try { JSON.parse(fs.readFileSync(path.join(dir, name), 'utf8').replace(/^\ufeff/, '')); } catch (err) { no(`${name} has a syntax error: ${err.message}`); }
  }
  const list = tracked.filter((f) => !f.endsWith('.json')).map((name) => ({ name, file: path.join(dir, name), module: /\.mjs$/.test(name) || (name.startsWith('public/') && !/\.cjs$/.test(name)) }));
  const r = await G.run(process.execPath, ['--experimental-vm-modules', '--no-warnings', path.join(__dirname, 'syntaxCheck.js')], { input: JSON.stringify(list), timeout: 120_000 });
  let bad;
  try { bad = JSON.parse(r.out.toString()); } catch { no(`The syntax check didn't run: ${r.err.slice(-300)}`); }
  if (bad.length) no(`${bad[0].name} has a syntax error: ${bad[0].error}${bad.length > 1 ? ` (and ${bad.length - 1} more)` : ''}`);
}

const pairs = (text) => text.split('\n').filter((l) => l.includes('\t')).map((l) => { const [s, ...f] = l.split('\t'); return [s[0], f.join('\t')]; });

/** git's words for why it couldn't reach GitHub, as something to do about it. */
function why(err) {
  if (/could not read (Username|Password)|Authentication failed|terminal prompts disabled|Permission denied|error: 403|Invalid username/i.test(err)) {
    return 'GitHub didn\'t accept this computer\'s sign-in. Run "git push" once in Terminal in the project folder (it can ask you there), then try again.';
  }
  if (/\[rejected\]|non-fast-forward|fetch first|\[remote rejected\]/i.test(err)) return `GitHub wouldn't take it: ${err.split('\n').find((l) => /rejected/.test(l)) || 'it has changes this computer doesn\'t.'}`;
  if (/resolve host|unable to access|Could not read from remote|too long|Connection (refused|timed out)/i.test(err)) return 'Couldn\'t reach GitHub. Check the internet connection.';
  return err;
}

/**
 * Everything but the push. → { nothing: true } | { files: [[status, path]], token, commit, head }. Throws Refused.
 */
async function prepare(root, opts = {}) {
  const git = (args, o) => G.git(root, args, o);
  const dir = G.gitDir(root);
  if ((await git(['ls-files', '-u'])).out || ['MERGE_HEAD', 'CHERRY_PICK_HEAD', 'REVERT_HEAD', 'rebase-merge', 'rebase-apply'].some((f) => fs.existsSync(path.join(dir, f)))) {
    no('There\'s an unfinished merge (or merge conflicts). Finish it first.');
  }
  const branch = (await git(['symbolic-ref', '--short', '-q', 'HEAD'], { soft: true })).out;
  if (branch !== 'main') no(`This copy is on ${branch ? `the branch "${branch}"` : 'no branch'}, not main.`);
  const fetch = await git(['fetch', '--quiet', 'origin', 'main'], { soft: true, timeout: 120_000 });
  if (!fetch.ok) no(why(fetch.err));
  const base = (await git(['rev-parse', 'FETCH_HEAD'])).out;
  const head = (await git(['rev-parse', 'HEAD'])).out;
  if (!(await git(['merge-base', '--is-ancestor', base, head], { soft: true })).ok) {
    no('GitHub has changes this computer doesn\'t (pushed from somewhere else?). Get them first: git pull');
  }

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'bullis-push-'));
  try {
    const env = { GIT_INDEX_FILE: path.join(tmp, 'index') };
    if (fs.existsSync(path.join(dir, 'index'))) fs.copyFileSync(path.join(dir, 'index'), env.GIT_INDEX_FILE);
    await git(['add', '-A'], { env });
    const tree = (await git(['write-tree'], { env })).out;
    let commit = head;
    if (tree !== (await git(['rev-parse', 'HEAD^{tree}'])).out) {
      const made = await git(['commit-tree', tree, '-p', head, '-m', `Push update ${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC`], { soft: true });
      if (!made.ok) no(/tell me who you are|empty ident/i.test(made.err) ? 'git doesn\'t know your name yet. In Terminal: git config --global user.name "Your Name", and the same with user.email.' : made.err);
      commit = made.out;
    }
    if (commit === base) return { nothing: true };
    // (everything that would reach GitHub: commits made earlier and not pushed yet, too)
    const range = `${base}..${commit}`;
    checkPaths(pairs((await git(['log', '-m', '--no-renames', '--name-status', '--format=', range])).out));
    await checkSyntax(root, tmp, env);
    const patch = await git(['log', '-m', '-p', '-a', '--no-renames', '--no-color', '--no-ext-diff', '--no-textconv', '--format=%x00%n%B', range], { soft: true });
    if (!patch.ok) no('The changes are too big to check for passwords. Is there a huge file that shouldn\'t go? Push it by hand if it should.');
    const secret = scan(patch.out, ownSecrets(root, opts));
    if (secret) no(`${secret.file} contains what looks like ${secret.kind}. Take it out first (GitHub is public).`);
    const files = pairs((await git(['diff', '--name-status', '--no-renames', base, commit])).out);
    return { files, token: tree, commit, head };
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

/** Check again, push, and only then move main here. token: the list the person said yes to. */
async function push(root, token, opts) {
  const p = await prepare(root, opts);
  if (p.nothing) no('Nothing new to push.');
  if (p.token !== token) no('Files changed since you looked. Press Push update again to see the new list.');
  const r = await G.git(root, ['push', '--porcelain', 'origin', `${p.commit}:refs/heads/main`], { soft: true, timeout: 180_000 });
  if (!r.ok) no(why(`${r.out}\n${r.err}`.trim()));
  if (p.commit !== p.head) {
    await G.git(root, ['update-ref', '-m', 'push update', 'refs/heads/main', p.commit, p.head]);
    await G.git(root, ['reset', '--quiet'], { soft: true }); // (the index catches up: working files aren't touched)
  }
  return p;
}

module.exports = { prepare, push, scan, ownSecrets, checkPaths, Refused };
