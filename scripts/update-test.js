'use strict';

/**
 * Push updates (launcher/, server/core/Updater.js, PushUpdate.js) on throwaway repositories: a bare "GitHub" in a
 * temp folder, a publisher and a receiver cloned from it (this code, no data/ but the word lists), on ports 3171 and
 * 3172. This project's git and data aren't touched, and nothing leaves the computer. macOS / Linux.
 *
 *   node scripts/update-test.js           the checks (about 3 minutes)
 *   node scripts/update-test.js --serve   set both up and leave them running (to look at them in a browser)
 */

const fs = require('fs');
const os = require('os');
const net = require('net');
const path = require('path');
const { spawn, execFileSync } = require('child_process');
const { io } = require('socket.io-client');

const REAL = path.resolve(__dirname, '..');
const T = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'bullis-update-test-')));
const PUB = 3171; const RCV = 3172;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let passed = 0; let failed = 0;
const ok = (cond, what) => { if (cond) passed += 1; else failed += 1; console.log(`${cond ? '  ✓' : '  ✗ FAIL'} ${what}`); };

// ------------------------------------------------------------ repositories
for (const k of Object.keys(process.env)) if (/^(BULLIS_|GIT_|ANTHROPIC_|OPENAI_|STAFF_)/.test(k)) delete process.env[k];
process.env.GIT_CONFIG_GLOBAL = path.join(T, 'gitconfig');
process.env.GIT_CONFIG_NOSYSTEM = '1';
fs.writeFileSync(process.env.GIT_CONFIG_GLOBAL, '[user]\n\tname = Tester\n\temail = tester@example.invalid\n[init]\n\tdefaultBranch = main\n[core]\n\tautocrlf = false\n');

const git = (dir, ...args) => execFileSync('git', args, { cwd: dir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const write = (dir, file, text) => { fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true }); fs.writeFileSync(path.join(dir, file), text); };
const read = (dir, file) => { try { return fs.readFileSync(path.join(dir, file), 'utf8'); } catch { return null; } };
const head = (dir) => git(dir, 'rev-parse', 'HEAD');
const origin = path.join(T, 'origin.git');
const pub = path.join(T, 'publisher');
const rcv = path.join(T, 'receiver');
const other = path.join(T, 'other'); // (pushes straight to "GitHub", without the publisher's checks)

function setUp() {
  const WORDS = ['data/banned-words.txt', 'data/custom-words.txt', 'data/profanity.txt'];
  // (a list of names, nothing of this project's git is changed)
  const files = execFileSync('git', ['-C', REAL, 'ls-files', '-z', '-co', '--exclude-standard'], { encoding: 'utf8', env: { ...process.env, GIT_OPTIONAL_LOCKS: '0' } })
    .split('\0').filter((f) => f && (!/^data\//i.test(f) || WORDS.includes(f)) && !/^(handoff|\.claude)\//.test(f) && fs.existsSync(path.join(REAL, f)));
  const seed = path.join(T, 'seed');
  for (const f of files) { fs.mkdirSync(path.dirname(path.join(seed, f)), { recursive: true }); fs.copyFileSync(path.join(REAL, f), path.join(seed, f)); }
  git(T, 'init', '--quiet', '--bare', origin);
  git(seed, 'init', '--quiet');
  git(seed, 'add', '-A'); git(seed, 'commit', '--quiet', '-m', 'seed');
  git(seed, 'remote', 'add', 'origin', origin); git(seed, 'push', '--quiet', 'origin', 'main');
  for (const dir of [pub, rcv, other]) git(T, 'clone', '--quiet', origin, dir);
  fs.symlinkSync(path.join(REAL, 'node_modules'), path.join(T, 'node_modules'), process.platform === 'win32' ? 'junction' : 'dir');
  write(pub, 'data/update.json', '{ "publish": true }\n');
  // npm's stand-in: notes that it ran (a real install would write into this project's node_modules)
  write(T, 'npm-stub.js', 'require("fs").appendFileSync(require("path").join(__dirname, "npm.log"), process.argv.slice(2).join(" ") + " @ " + process.cwd() + "\\n");\nsetTimeout(() => {}, Number(process.env.TEST_NPM_SLOW) || 0);\n');
}

// ------------------------------------------------------------ servers
const running = [];
function envFor(dir, port, extra = {}) {
  const d = path.join(T, `data-${path.basename(dir)}`);
  fs.mkdirSync(d, { recursive: true });
  const F = (f) => path.join(d, f);
  const env = {
    ...process.env, PORT: String(port), STAFF_KEY: 't-test', BULLIS_MDNS: '0', BULLIS_PORT80: '0', BULLIS_TUNNEL: '0', GOOGLE_CLIENT_ID: '',
    BULLIS_ACCOUNTS_FILE: F('accounts.json'), BULLIS_WALLET_FILE: F('wallets.json'), BULLIS_STATS_FILE: F('stats.json'), BULLIS_PARKOUR_FILE: F('parkour.json'),
    BULLIS_SEASON_FILE: F('season.json'), BULLIS_BANS_FILE: F('bans.json'), BULLIS_LAG_FILE: F('lag.jsonl'), BULLIS_STAFF_LOG: F('staff-log.jsonl'),
    BULLIS_SECRET_FILE: F('secret.key'), BULLIS_STAFF_KEY_FILE: F('staff-key.txt'),
    BULLIS_REPO_DIR: dir, BULLIS_UPDATE_CHECK_MS: '1500', BULLIS_UPDATE_FIRST_MS: '500', BULLIS_UPDATE_HEALTH_MS: '4000', BULLIS_UPDATE_READY_MS: '30000',
    BULLIS_NPM_CMD: path.join(T, 'npm-stub.js'), ...extra,
  };
  for (const [k, v] of Object.entries(env)) if (v === null) delete env[k];
  return env;
}

/** Start one (in its own process group, as a terminal would). cmd: what runs it. */
async function start(dir, port, { env = {}, cmd = [process.execPath, 'launcher/run.js'], wait = true } = {}) {
  const log = path.join(T, `${path.basename(dir)}-${port}.log`);
  const fd = fs.openSync(log, 'a');
  const proc = spawn(cmd[0], cmd.slice(1), { cwd: dir, env: envFor(dir, port, env), detached: true, stdio: ['ignore', fd, fd] });
  const s = { proc, dir, port, log: () => fs.readFileSync(log, 'utf8'), exited: false };
  s.exit = new Promise((resolve) => proc.on('exit', (code, signal) => { s.exited = true; resolve({ code, signal }); }));
  running.push(s);
  if (wait && !await until(() => up(port), 30_000)) throw new Error(`port ${port} never came up:\n${s.log().slice(-3000)}`);
  return s;
}
const groupGone = (pid) => { try { process.kill(-pid, 0); return false; } catch { return true; } };
async function stop(s) {
  if (!groupGone(s.proc.pid)) process.kill(-s.proc.pid, 'SIGINT');
  if (!await until(() => groupGone(s.proc.pid), 15_000)) process.kill(-s.proc.pid, 'SIGKILL');
  await until(() => free(s.port), 5000);
}
const free = (port) => new Promise((resolve) => {
  const s = net.createServer().once('error', () => resolve(false)).once('listening', () => s.close(() => resolve(true))).listen(port, '0.0.0.0');
});

async function until(fn, ms = 20_000) {
  const end = Date.now() + ms;
  for (;;) {
    let v = false;
    try { v = await fn(); } catch { v = false; }
    if (v || Date.now() > end) return v;
    await sleep(150);
  }
}
const get = async (port, p) => { const r = await fetch(`http://localhost:${port}${p}`, { signal: AbortSignal.timeout(2000) }); return { status: r.status, text: await r.text(), headers: r.headers }; };
const up = async (port) => (await get(port, '/api/health')).status === 200;
const served = async (port) => (/name="bullis-version" content="([0-9a-f]+)"/.exec((await get(port, '/')).text) || [])[1];
const probe = async (port) => (await get(port, '/probe.txt')).text.trim();
const onVersion = (port, sha, ms = 30_000) => until(async () => await served(port) === sha, ms);

// ------------------------------------------------------------ browsers
const sockets = [];
async function client(port, { staff = false, headers, host = 'localhost', id = `updatetest_${Math.random().toString(36).slice(2, 10)}` } = {}) {
  await until(() => up(port), 30_000); // (it may be restarting)
  const socket = io(`http://${host}:${port}`, { transports: ['websocket'], forceNew: true, reconnection: false, extraHeaders: headers });
  sockets.push(socket);
  const c = { socket, id, events: [] };
  socket.onAny((ev, d) => c.events.push({ ev, d }));
  c.req = (ev, d = {}, ms = 90_000) => new Promise((res) => socket.timeout(ms).emit(ev, d, (err, v) => res(err ? { ok: false, error: String(err) } : v)));
  await new Promise((res, rej) => { socket.on('server:hello', res); socket.on('connect_error', rej); });
  if (staff) await c.req('auth:staffKey', { key: 't-test' });
  await c.req('profile:set', { id, name: 'Tess', avatar: '🦊', color: '#ff5d5d' });
  return c;
}
const saw = (c, ev) => c.events.some((e) => e.ev === ev);

/** A commit pushed straight to the test origin. */
function direct(message, change) {
  git(other, 'pull', '--quiet');
  change(other);
  git(other, 'add', '-A'); git(other, 'commit', '--quiet', '-m', message); git(other, 'push', '--quiet', 'origin', 'main');
  return head(other);
}

// ------------------------------------------------------------ the checks
async function offInTests() {
  console.log('\n— updates are off unless the test says which repository —');
  const before = head(rcv);
  direct('something new', (d) => write(d, 'public/probe.txt', 'v0\n'));
  const cases = [
    ['node server/index.js (how the other tests start it)', { cmd: [process.execPath, 'server/index.js'] }],
    ['the launcher with test data files and no BULLIS_REPO_DIR', { env: { BULLIS_REPO_DIR: null } }],
    ['BULLIS_REPO_DIR, but its origin isn\'t a folder on this computer', { url: 'https://example.invalid/x.git' }],
  ];
  for (const [what, opts] of cases) {
    if (opts.url) git(rcv, 'remote', 'set-url', 'origin', opts.url);
    const s = await start(rcv, RCV, opts);
    const c = await client(RCV, { staff: true });
    await c.req('update:check');
    await sleep(2500);
    const st = await c.req('update:status');
    const pv = await c.req('update:preview');
    ok(st.role === 'off' && st.state === 'off' && !st.canPush && !pv.ok && head(rcv) === before && !fs.existsSync(path.join(rcv, '.git', 'FETCH_HEAD')) && !saw(c, 'update:restarting'),
      `${what}: off (${st.message})`);
    c.socket.close();
    await stop(s);
    if (opts.url) git(rcv, 'remote', 'set-url', 'origin', origin);
  }
}

function gateUnit() {
  const { fromThisComputer } = require('../server/core/Updater');
  const yes = (address, headers) => fromThisComputer({ address, headers }, 3000);
  ok(yes('127.0.0.1', { host: 'localhost:3000' }) && yes('::1', { host: '[::1]:3000' }) && yes('::ffff:127.0.0.1', { host: '127.0.0.1:3000', origin: 'http://127.0.0.1:3000' }), 'this computer: loopback address, localhost name, its own origin');
  const no = [
    ['192.168.1.20', { host: 'localhost:3000' }], ['127.0.0.1', { host: 'localhost:3000', 'x-forwarded-for': '8.8.8.8' }],
    ['127.0.0.1', { host: 'abc.ngrok-free.app' }], ['127.0.0.1', { host: 'localhost:3000', origin: 'https://evil.example' }],
    ['127.0.0.1', { host: 'localhost:3000', origin: 'http://localhost:5000' }], ['127.0.0.1', { host: 'localhost:3000', origin: 'null' }],
    ['127.0.0.1', { host: 'evil.example:3000' }], ['127.0.0.1', { host: 'localhost:3000', 'cf-connecting-ip': '8.8.8.8' }],
    ['127.0.0.1', { host: 'localhost:3000', forwarded: 'for=8.8.8.8' }], ['127.0.0.1', { host: 'localhost:3000', 'sec-fetch-site': 'cross-site' }],
  ];
  ok(no.every(([a, h]) => !yes(a, h)), `${no.length} ways of not being this computer are all refused (LAN, proxies, other names and pages)`);
}

async function gates() {
  console.log('\n— who may press what —');
  gateUnit();
  const staff = await client(PUB, { staff: true });
  const plain = await client(PUB);
  let st = await staff.req('update:status');
  ok(st.ok && st.role === 'publisher' && st.canPush, 'staff on the publisher, on localhost: Push update is there');
  st = await plain.req('update:status');
  ok(st.ok && !st.canPush && !(await plain.req('update:preview')).ok && !(await plain.req('update:push', { token: 'x' })).ok, 'not staff: no push, the server refuses both steps');
  ok((await (await client(RCV, { staff: true })).req('update:status')).canPush === false, 'staff on a receiver: no push');
  const refused = async (what, opts) => {
    const c = await client(PUB, { staff: true, ...opts });
    const [s, a, b] = [await c.req('update:status'), await c.req('update:preview'), await c.req('update:push', { token: 'x' })];
    ok(!s.canPush && !a.ok && !b.ok && /localhost|Only staff/.test(a.error), `staff ${what}: push refused`);
  };
  await refused('through a proxy (x-forwarded-for, like the internet link)', { headers: { 'x-forwarded-for': '203.0.113.5' } });
  await refused('from a web page elsewhere (its Origin)', { headers: { origin: 'https://evil.example' } });
  await refused('with another Host name', { headers: { host: `bullis.local:${PUB}` } });
  const lan = Object.values(os.networkInterfaces()).flat().find((i) => i.family === 'IPv4' && !i.internal);
  if (lan) await refused(`from the network address (${lan.address})`, { host: lan.address });
  else console.log('  (no network address here: that case skipped)');
  const away = await client(PUB, { headers: { 'x-forwarded-for': '203.0.113.5' } });
  ok(!(await away.req('update:status')).ok && !(await away.req('update:check')).ok, 'not staff, from elsewhere: can\'t even check');
  const page = await client(PUB, { staff: true, headers: { origin: `http://localhost:${PUB}` } });
  ok((await page.req('update:status')).canPush, 'the site\'s own page (same Origin): allowed');
}

async function refusals() {
  console.log('\n— what a push refuses —');
  git(pub, 'pull', '--quiet'); // (the section above pushed past it)
  const c = await client(PUB, { staff: true });
  const start0 = head(pub); const remote0 = head(origin);
  const tryPush = async (what, re, files) => {
    for (const [f, text] of Object.entries(files)) write(pub, f, text);
    const status = git(pub, 'status', '--porcelain');
    const r = await c.req('update:preview');
    const untouched = head(pub) === start0 && head(origin) === remote0 && git(pub, 'status', '--porcelain') === status;
    ok(!r.ok && re.test(r.error) && untouched, `${what}: ${r.error}`);
    for (const f of Object.keys(files)) { if (git(pub, 'ls-files', f)) git(pub, 'checkout', '--', f); else fs.rmSync(path.join(pub, f)); }
  };
  await tryPush('a syntax error in a browser module', /update-bad\.js has a syntax error/, { 'public/js/update-bad.js': 'import x from "y";\nexport const = 1;\n' });
  await tryPush('a syntax error in server code', /server\/index\.js has a syntax error/, { 'server/index.js': `${read(pub, 'server/index.js')}\nfunction (\n` });
  await tryPush('a broken package.json', /package\.json has a syntax error/, { 'package.json': '{ "name": }\n' });
  // (made up here, at run time: nothing in this file looks like a key)
  await tryPush('an API key', /notes\.md contains what looks like an Anthropic/, { 'notes.md': `key: sk-ant-${'Ab1'.repeat(14)}\n` });
  await tryPush('a private key', /private key/, { 'notes.md': ['-----BEGIN', 'PRIVATE', 'KEY-----'].join(' ') });
  await tryPush('this server\'s staff key', /staff key/, { 'notes.md': 'the key is t-test\n' });
  await tryPush('a new file in data/', /data\/notes\.txt is in data\//, { 'data/notes.txt': 'hi\n' });
  await tryPush('a key file', /key or password file/, { 'extra/server.pem': 'x\n' });
  // a secret that was committed and then taken out again is still in what would be pushed
  write(pub, 'notes.md', `sk-ant-${'Zz9'.repeat(14)}\n`); git(pub, 'add', '-A'); git(pub, 'commit', '--quiet', '-m', 'oops');
  git(pub, 'rm', '--quiet', 'notes.md'); git(pub, 'commit', '--quiet', '-m', 'removed');
  const hidden = await c.req('update:preview');
  ok(!hidden.ok && /Anthropic/.test(hidden.error) && !hidden.error.includes('Zz9') && head(origin) === remote0, 'a secret in an earlier unpushed commit is found too, and not shown');
  git(pub, 'reset', '--quiet', '--hard', start0); // (the test's own throwaway clone)
  git(pub, 'checkout', '--quiet', '-b', 'side');
  await tryPush('not on main', /not main/, { 'public/probe2.txt': 'x\n' });
  git(pub, 'checkout', '--quiet', 'main');
  direct('pushed from elsewhere', (d) => write(d, 'public/elsewhere.txt', '1\n'));
  const behind = await c.req('update:preview');
  ok(!behind.ok && /GitHub has changes/.test(behind.error), `GitHub has moved on: ${behind.error}`);
  git(pub, 'pull', '--quiet');
}

async function push(c) {
  const pre = await c.req('update:preview');
  if (!pre.ok || pre.nothing) return { pre, res: pre };
  return { pre, res: await c.req('update:push', { token: pre.token }) };
}

async function updates(P, R) {
  console.log('\n— push, and the receiver picks it up by itself —');
  ok(await onVersion(RCV, head(origin)), 'the receiver has caught up with what was pushed above');
  let c = await client(PUB, { staff: true });
  write(pub, 'public/probe.txt', 'v1\n');
  write(pub, 'data/custom-words.txt', `${read(pub, 'data/custom-words.txt')}zzpublisher\n`);
  const pre = await c.req('update:preview');
  ok(pre.ok && pre.files.map((f) => f[1]).sort().join() === 'data/custom-words.txt,public/probe.txt', `the list to confirm: ${JSON.stringify(pre.files)}`);
  write(pub, 'public/probe.txt', 'v1 changed\n');
  let r = await c.req('update:push', { token: pre.token });
  ok(!r.ok && /changed since you looked/.test(r.error), 'files changed after the list was shown: not pushed');
  const watcher = await client(RCV);
  const waiting = await client(PUB);
  ({ res: r } = await push(c));
  const v1 = head(pub);
  ok(r.ok && head(origin) === v1 && git(pub, 'status', '--porcelain') === '', `pushed (${r.error || r.version}), main moved here and there, nothing left over`);
  ok(await onVersion(PUB, v1) && await probe(PUB) === 'v1 changed', 'the publisher restarts and serves it');
  ok(saw(waiting, 'update:restarting'), 'pages on the publisher were told it\'s updating');
  ok(await onVersion(RCV, v1) && await probe(RCV) === 'v1 changed' && head(rcv) === v1, 'the receiver installs it by its timer and serves it');
  ok(saw(watcher, 'update:restarting'), 'and warned its pages first');
  ok(!fs.existsSync(path.join(T, 'npm.log')), 'no package change: npm not run');
  const again = await client(RCV);
  ok(again.events.find((e) => e.ev === 'update:version').d.version === v1, 'a reconnecting page hears the new version');
  const file = await get(RCV, '/js/app.js');
  ok(/max-age=0/.test(file.headers.get('cache-control')) && file.headers.get('etag') && (await get(RCV, '/room/ABCD')).text.includes(v1), 'files are re-checked each load; every page carries the version');

  console.log('\n— auto-update off: only the button —');
  write(rcv, 'data/update.json', '{ "autoUpdate": false }\n');
  c = await client(PUB, { staff: true });
  write(pub, 'public/probe.txt', 'v2\n');
  await push(c);
  const v2 = head(pub);
  await onVersion(PUB, v2);
  await sleep(5000);
  ok(await served(RCV) === v1, 'the receiver stays where it is');
  const b = await client(RCV);
  const pressed = await b.req('update:check');
  ok(pressed.ok && pressed.state === 'installing', `"Check for updates": ${pressed.message}`);
  ok(await onVersion(RCV, v2), '…and it\'s installed');
  const b2 = await client(RCV);
  const same = await b2.req('update:check');
  ok(same.state === 'current', `pressed again: ${same.message}`);
  fs.rmSync(path.join(rcv, 'data', 'update.json'));

  console.log('\n— local changes on the receiver —');
  c = await client(PUB, { staff: true });
  const manifest = read(rcv, 'public/manifest.json');
  write(rcv, 'public/manifest.json', `${manifest}\n`);
  write(pub, 'public/probe.txt', 'v3\n');
  await push(c);
  const v3 = head(pub);
  await sleep(5000);
  let s = await (await client(RCV)).req('update:check');
  ok(s.state === 'skipped' && /public\/manifest\.json/.test(s.message) && head(rcv) === v2, `a changed code file: ${s.message}`);
  ok(R.log().includes('files here have been changed'), '…and the console says so');
  write(rcv, 'public/manifest.json', manifest);
  ok(await onVersion(RCV, v3), 'undone: it installs');
  // the word lists are edited by the staff panel: they don't block, and are kept
  write(rcv, 'data/custom-words.txt', `${read(rcv, 'data/custom-words.txt')}zzfriend\n`);
  await onVersion(PUB, v3);
  c = await client(PUB, { staff: true });
  write(pub, 'public/probe.txt', 'v4\n');
  write(pub, 'package.json', read(pub, 'package.json').replace('"version": "1.0.0"', '"version": "1.0.1"'));
  await push(c);
  const v4 = head(pub);
  ok(await onVersion(RCV, v4) && read(rcv, 'data/custom-words.txt').includes('zzfriend'), 'a word added on the receiver doesn\'t block it, and stays');
  ok((read(T, 'npm.log') || '').trim().split('\n').filter((l) => l.startsWith('install') && l.includes('receiver')).length === 1, 'package.json changed: npm install ran once');
  await onVersion(PUB, v4);
  c = await client(PUB, { staff: true });
  write(rcv, 'public/mine.txt', 'mine\n');
  write(pub, 'public/mine.txt', 'theirs\n');
  await push(c);
  await sleep(4000);
  s = await (await client(RCV)).req('update:check');
  ok(s.state === 'skipped' && /your own file public\/mine\.txt/.test(s.message) && read(rcv, 'public/mine.txt') === 'mine\n', `a file of yours in the way: ${s.message}`);
  fs.rmSync(path.join(rcv, 'public', 'mine.txt'));
  const v5 = head(pub);
  ok(await onVersion(RCV, v5), 'moved away: it installs');
  return v5;
}

async function broken(R, good) {
  console.log('\n— a version that won\'t start —');
  const pubAt = head(pub);
  const wallet = path.join(T, 'data-receiver', 'wallets.json');
  const money = read(T, 'data-receiver/wallets.json');
  const installs = () => (R.log().match(/Installing version/g) || []).length;
  const index = read(other, 'server/index.js');
  const n = installs();
  const bad = direct('broken: throws at once', (d) => write(d, 'server/index.js', read(d, 'server/index.js').replace("'use strict';", "'use strict';\nthrow new Error('broken update (test)');")));
  ok(await until(() => R.log().includes('didn\'t start, so going back'), 30_000), 'it crashes at start, and the launcher goes back');
  ok(await onVersion(RCV, good) && head(rcv) === good && await probe(RCV) === 'v4', 'the version before is serving again');
  await sleep(6000);
  ok(installs() === n + 1, 'tried once, not again');
  const c = await client(RCV);
  const s = await c.req('update:check');
  ok(s.state === 'failed' && s.message.includes(bad.slice(0, 7)) && installs() === n + 1, `the button doesn't retry it either: ${s.message}`);
  ok(read(rcv, 'data/custom-words.txt').includes('zzfriend') && fs.existsSync(wallet) === (money !== null), 'data files are as they were');

  // listening, then crashing
  const later = direct('broken: crashes a moment later', (d) => write(d, 'server/index.js', index.replace("'use strict';", "'use strict';\nsetTimeout(() => { throw new Error('crashes later (test)'); }, 2000);")));
  ok(await until(() => (R.log().match(/didn't start, so going back/g) || []).length === 2, 30_000) && await onVersion(RCV, good), `one that starts and crashes (${later.slice(0, 7)}) is undone too`);
  const fixed = direct('fixed', (d) => write(d, 'server/index.js', index));
  ok(await onVersion(RCV, fixed), 'the next good push is installed');
  ok(await until(() => R.log().includes(`${fixed.slice(0, 7)} is running well`), 15_000), '…and marked good');
  ok(head(pub) === pubAt, 'the publisher never pulled any of them');
}

async function zip() {
  console.log('\n— a ZIP download —');
  const dir = path.join(T, 'zip');
  fs.cpSync(rcv, dir, { recursive: true, filter: (f) => path.basename(f) !== '.git' });
  const s = await start(dir, RCV);
  const c = await client(RCV);
  const r = await c.req('update:check');
  ok(r.state === 'skipped' && /ZIP/.test(r.message) && s.log().includes('downloaded as a ZIP'), `${r.message}`);
  await stop(s);
}

async function stopping() {
  console.log('\n— stopping —');
  const wallet = () => read(T, 'data-receiver/wallets.json') || '';
  const gone = async (s, what) => ok(await until(() => groupGone(s.proc.pid), 12_000) && await until(() => free(RCV), 3000), what);
  let s = await start(rcv, RCV, { cmd: ['npm', 'start'] });
  await client(RCV, { id: 'updatetest_ctrlc_saved' }); // (a new wallet entry: saved 400 ms later)
  process.kill(-s.proc.pid, 'SIGINT'); // (what Ctrl+C in a terminal sends)
  await gone(s, 'npm start, then Ctrl+C: nothing left running, the port\'s free');
  ok(wallet().includes('updatetest_ctrlc_saved'), 'money that was waiting to be saved got saved');
  s = await start(rcv, RCV);
  await client(RCV, { id: 'updatetest_term_saved' });
  s.proc.kill('SIGTERM'); // (the launcher alone)
  await gone(s, 'the launcher told to stop: the server saves and goes with it');
  ok(wallet().includes('updatetest_term_saved'), '…saved');
  s = await start(rcv, RCV);
  await client(RCV, { id: 'updatetest_kill_saved' });
  s.proc.kill('SIGKILL');
  await gone(s, 'the launcher killed outright: the server notices and stops');
  ok(wallet().includes('updatetest_kill_saved'), '…saved');
  const a = await start(rcv, RCV);
  const before = a.log().length; // (both write to the same log)
  const b = await start(rcv, RCV, { wait: false });
  const exit = await b.exit;
  ok(exit.code === 76 && b.log().slice(before).includes('already in use') && !b.log().slice(before).includes('going back') && await up(RCV), 'a second copy on the same port just says so');
  await stop(a);
}

async function main() {
  console.log(`(working in ${T})`);
  setUp();
  if (process.argv.includes('--serve')) {
    await start(pub, PUB); await start(rcv, RCV, { env: { TEST_NPM_SLOW: '12000', BULLIS_UPDATE_CHECK_MS: '3000' } });
    console.log(`publisher http://localhost:${PUB}   receiver http://localhost:${RCV}   (staff key t-test)   folders in ${T}`);
    await new Promise((resolve) => { for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, resolve); });
    return;
  }
  if (!await free(PUB) || !await free(RCV)) throw new Error(`ports ${PUB} and ${RCV} need to be free`);
  await offInTests();
  const P = await start(pub, PUB);
  const R = await start(rcv, RCV);
  await gates();
  await refusals();
  const good = await updates(P, R);
  await broken(R, good);
  await stop(R);
  await zip();
  await stopping();
  await stop(P);
  console.log(`\n${passed} passed, ${failed} failed`);
}

main()
  .catch((err) => { failed += 1; console.error(err); })
  .finally(async () => {
    for (const s of sockets) s.close();
    for (const s of running) if (!groupGone(s.proc.pid)) await stop(s);
    if (failed && !process.argv.includes('--serve')) console.log(`(left for a look: ${T})`);
    else fs.rmSync(T, { recursive: true, force: true });
    process.exit(failed ? 1 : 0);
  });
