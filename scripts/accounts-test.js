#!/usr/bin/env node
'use strict';

/**
 * Accounts test (server/core/Accounts.js): make one, sign in and out, wrong passwords and the rate limit, money and
 * stats carried over, signing in on another browser, duplicate names, staff password resets and renames, bans,
 * Absolute. Starts its own server (port TEST_PORT, default 3100) on temp files: wallets, stats, accounts, bans and
 * the staff log all live in a temp folder, so nothing real is read or written.
 *   node scripts/accounts-test.js        (~15 s)
 */
const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { io } = require('socket.io-client');

const PORT = Number(process.env.TEST_PORT) || 3100;
const URL = `http://localhost:${PORT}`;
const KEY = 't-3100';
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'bullis-accounts-'));
const F = {
  wallet: path.join(TMP, 'wallets.json'), stats: path.join(TMP, 'stats.json'), accounts: path.join(TMP, 'accounts.json'),
  bans: path.join(TMP, 'bans.json'), log: path.join(TMP, 'staff-log.jsonl'), out: path.join(TMP, 'server.log'),
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0;
const ok = (c, m) => { console.log(c ? '✅' : '❌', m); if (!c) fails++; };
const until = async (fn, ms = 4000) => { const e = Date.now() + ms; while (Date.now() < e && !fn()) await sleep(30); return fn(); };

// a browser that has been playing without an account: money, an unlock, and some stats
const OLD = `acctest_browser_${Date.now()}`;
// (already on Run from Verity's upgrade tree at today's prices: `versions` 3, so the server's one-time moves,
// core/Wallet.js migrate, leave it as it is; at 2 the prices ×10 move would pay its Lovity back and take it; the moves
// have a part of their own: runfromverity-test.js Z)
fs.writeFileSync(F.wallet, JSON.stringify({ versions: { runfromverity: 3 }, players: { [OLD]: {
  money: 777, owned: { runfromverity: ['lovity'] }, equip: { 'runfromverity:verity': 'lovity' }, name: 'Pat', since: Date.now(),
} } }));
fs.writeFileSync(F.stats, JSON.stringify({ players: { [OLD]: {
  name: 'Pat', avatar: '🦊', color: '#ff5d5d', games: { wordbomb: { played: 3, wins: 2, stats: {} } },
} } }));

let server;
async function startServer() {
  const out = fs.openSync(F.out, 'w');
  server = spawn(process.execPath, ['server/index.js'], {
    cwd: path.join(__dirname, '..'),
    stdio: ['ignore', out, out],
    env: {
      ...process.env, PORT: String(PORT), BULLIS_MDNS: '0', BULLIS_PORT80: '0', STAFF_KEY: KEY, BULLIS_TUNNEL: '0',
      BULLIS_WALLET_FILE: F.wallet, BULLIS_STATS_FILE: F.stats, BULLIS_ACCOUNTS_FILE: F.accounts,
      BULLIS_BANS_FILE: F.bans, BULLIS_STAFF_LOG: F.log, GOOGLE_CLIENT_ID: '',
    },
  });
  for (let i = 0; i < 100; i++) {
    try { if ((await fetch(`${URL}/api/health`)).ok) return; } catch { /* not yet */ }
    await sleep(100);
  }
  throw new Error(`server didn't start (see ${F.out})`);
}

const sockets = [];
/** A browser tab: says hello as `id`, resumes an account token if it has one, then profile:set. */
async function client(name, { id, staff = false, account = null } = {}) {
  const socket = io(URL, { transports: ['websocket'], forceNew: true });
  sockets.push(socket);
  const c = { name, socket, id: id || `acctest_${name}_${Date.now()}`, events: [], room: null };
  c.req = (ev, d, ms = 8000) => new Promise((res) => socket.timeout(ms).emit(ev, d, (err, r) => res(err ? { ok: false, error: String(err) } : r)));
  socket.onAny((ev, d) => c.events.push({ ev, d }));
  socket.on('room:state', (r) => { c.room = r; });
  await new Promise((r) => socket.on('server:hello', r));
  if (staff) c.staffToken = (await c.req('auth:staffKey', { key: KEY })).token;
  c.token = account;
  if (account) c.resume = await c.req('auth:resume', { account });
  c.hello = await c.req('profile:set', { id: c.id, name, avatar: '🦊', color: '#ff5d5d' });
  return c;
}
/** What the browser does after signing in/out: resume, then profile:set again. */
const reidentify = async (c) => {
  // (like the browser: both tokens it has, the staff/Google one and the account one)
  if (c.token || c.staffToken) c.resume = await c.req('auth:resume', { token: c.staffToken, account: c.token });
  c.hello = await c.req('profile:set', { id: c.id, name: c.name, avatar: '🦊', color: '#ff5d5d' });
  return c.hello;
};
const got = (c, ev) => c.events.find((e) => e.ev === ev);

(async () => {
  await startServer();
  console.log(`(test server on ${PORT}, temp files in ${TMP})`);

  // ------------------------------------------------------------ create
  const pat = await client('Pat', { id: OLD });
  ok(pat.hello.ok && pat.hello.wallet.money === 777 && !pat.hello.account, 'playing without an account works as before ($777 on this browser)');
  const bad = [
    [{ username: 'x', password: 'hunter22' }, /at least 2/],
    [{ username: 'x'.repeat(21), password: 'hunter22' }, /20 characters/],
    [{ username: 'Pat', password: '123' }, /at least 6/],
  ];
  for (const [d, re] of bad) {
    const r = await pat.req('account:create', d);
    ok(!r.ok && re.test(r.error), `refused: ${JSON.stringify(d.username).slice(0, 12)}… → "${r.error}"`);
  }
  const made = await pat.req('account:create', { username: '  Pat   Star ', password: 'hunter22' });
  ok(made.ok && made.token && made.account.name === 'Pat Star', `account made: "${made.account && made.account.name}" (same name filter: spaces tidied)`);
  pat.token = made.token;
  pat.name = 'whatever the browser says';
  const h1 = await reidentify(pat);
  const AID = h1.profile.id;
  ok(/^u_/.test(AID) && h1.profile.name === 'Pat Star' && h1.account && h1.account.name === 'Pat Star', `signed in: id ${AID.slice(0, 6)}…, name is the username`);
  ok(h1.wallet.money === 777 && h1.wallet.owned.runfromverity.includes('lovity') && h1.wallet.equip['runfromverity:verity'] === 'lovity', 'money ($777), unlock and what was equipped carried over');
  await sleep(700); // (stats save after 0.5 s)
  const lb = await pat.req('leaderboard:get', { gameId: 'wordbomb' });
  const row = lb.rows.find((r) => r.name === 'Pat Star');
  ok(row && row.played === 3 && row.wins === 2 && row.profileKey.startsWith('u_'), 'stats carried over (leaderboard: 3 played, 2 wins, under the account)');
  const stats = JSON.parse(fs.readFileSync(F.stats, 'utf8'));
  ok(!stats.players[OLD] && stats.players[AID], 'stats moved off the browser id');
  const again = await pat.req('account:create', { username: 'Another', password: 'hunter22' });
  ok(!again.ok, `can't make a second one while signed in ("${again.error}")`);

  // the browser id on its own (signed out, or someone who copied it) has nothing now
  const copy = await client('Copycat', { id: OLD });
  ok(copy.hello.ok && copy.hello.wallet.money === 100 && !copy.hello.account, 'the old browser id alone starts again ($100, no account)');
  const steal = await client('Thief', { id: AID });
  ok(!steal.hello.ok, 'a browser can\'t claim an account id (u_…) as its own');

  // passwords: hashed only
  const file = fs.readFileSync(F.accounts, 'utf8');
  const rec = Object.values(JSON.parse(file).accounts)[0];
  ok(!file.includes('hunter22') && rec.pw.salt && rec.pw.hash.length === 128 && rec.pw.N === 16384, 'accounts file has a salted scrypt hash, not the password');

  // ------------------------------------------------------------ duplicates
  const kim = await client('Kim');
  for (const name of ['pat star', 'PAT STAR', ' Pat  Star']) {
    const r = await kim.req('account:create', { username: name, password: 'secret99' });
    ok(!r.ok && /taken/.test(r.error), `duplicate "${name}" refused (case-insensitive)`);
  }
  const kimMade = await kim.req('account:create', { username: 'Kim', password: 'secret99' });
  ok(kimMade.ok, 'Kim makes her own');

  // ------------------------------------------------------------ sign in elsewhere
  const laptop = await client('Laptop');
  const wrong = await laptop.req('account:signin', { username: 'Pat Star', password: 'nope-nope' });
  ok(!wrong.ok && wrong.error === 'Wrong username or password.', `wrong password refused ("${wrong.error}")`);
  const nobody = await laptop.req('account:signin', { username: 'Nobody Here', password: 'nope-nope' });
  ok(!nobody.ok && nobody.error === wrong.error, 'unknown username: the same message');
  const si = await laptop.req('account:signin', { username: 'pAT sTAR', password: 'hunter22' });
  ok(si.ok && si.account.name === 'Pat Star', 'signs in on another browser (username in any case)');
  laptop.token = si.token;
  const h2 = await reidentify(laptop);
  ok(h2.profile.id === AID && h2.wallet.money === 777 && h2.profile.name === 'Pat Star', 'the other browser has the account\'s money and name');
  const tab = await client('Tab', { id: laptop.id, account: si.token });
  ok(tab.resume.account && tab.hello.profile.id === AID, 'still signed in after a reload (token resumed)');
  ok(tab.resume.account.token && tab.resume.account.token !== si.token, 'resuming hands out a fresh token');
  const out = await tab.req('account:signout');
  tab.token = null;
  const h3 = await reidentify(tab);
  ok(out.ok && h3.profile.id === laptop.id && !h3.account, 'signing out: back to that browser\'s own id');

  // ------------------------------------------------------------ rate limit
  // (the right password just now cleared the wrong one before it: five more, then even the right one waits)
  for (let i = 0; i < 5; i++) await laptop.req('account:signin', { username: 'Pat Star', password: `bad-${i}` });
  const locked = await laptop.req('account:signin', { username: 'Pat Star', password: 'hunter22' });
  ok(!locked.ok && locked.locked && /Too many wrong tries/.test(locked.error), `locked after 5 wrong passwords ("${locked.error}")`);
  const kimOk = await kim.req('account:signin', { username: 'Kim', password: 'secret99' });
  ok(kimOk.ok, 'another account is not locked by it');

  // ------------------------------------------------------------ staff reset
  const sky = await client('Sky', { staff: true });
  const nonStaff = await kim.req('staff:account', { action: 'reset', params: { id: AID, password: 'x' } });
  ok(!nonStaff.ok, 'only staff can reset passwords');
  const found = await sky.req('staff:account', { action: 'search', params: { q: 'star' } });
  ok(found.ok && found.accounts.length === 1 && found.accounts[0].id === AID, 'staff find the account by name');
  const short = await sky.req('staff:account', { action: 'reset', params: { id: AID, password: '123' } });
  ok(!short.ok, 'a too-short new password is refused');
  const reset = await sky.req('staff:account', { action: 'reset', params: { id: AID, password: 'brandnew1' } });
  ok(reset.ok && !reset.password, 'staff set a new password');
  await until(() => got(laptop, 'account:signedOut') && got(pat, 'account:signedOut'));
  ok(got(laptop, 'account:signedOut') && got(pat, 'account:signedOut'), 'every browser signed in to it is signed out');
  const stale = await client('Stale', { account: si.token });
  ok(!stale.resume.account && !/^u_/.test(stale.hello.profile.id), 'the old token no longer works');
  ok(!(await laptop.req('account:signin', { username: 'Pat Star', password: 'hunter22' })).ok, 'the old password no longer works');
  const si2 = await laptop.req('account:signin', { username: 'Pat Star', password: 'brandnew1' });
  ok(si2.ok, 'the new one does (and the reset cleared the lock)');
  const gen = await sky.req('staff:account', { action: 'reset', params: { id: AID } });
  ok(gen.ok && typeof gen.password === 'string' && gen.password.length === 10, 'empty: a made-up password, shown to staff once');
  const si3 = await laptop.req('account:signin', { username: 'Pat Star', password: gen.password });
  ok(si3.ok, 'signs in with the made-up one');
  await sleep(200);
  const log = fs.existsSync(F.log) ? fs.readFileSync(F.log, 'utf8') : '';
  ok(/Reset the password of Pat Star/.test(log), 'resets are in the staff log');
  ok(![ 'hunter22', 'brandnew1', gen.password, 'secret99' ].some((pw) => log.includes(pw) || fs.readFileSync(F.out, 'utf8').includes(pw)), 'no password in the staff log or the server output');

  // ------------------------------------------------------------ staff rename
  laptop.token = si3.token;
  await reidentify(laptop);
  const R = (await laptop.req('room:create', { gameId: 'wordbomb', name: 'Acct room', isPublic: false })).code;
  await until(() => laptop.room && laptop.room.code === R);
  const taken = await sky.req('staff:player', { playerId: AID, action: 'rename', params: { name: 'kim' } });
  ok(!taken.ok && /taken/.test(taken.error), `rename to someone else's username refused ("${taken.error}")`);
  const ren = await sky.req('staff:player', { playerId: AID, action: 'rename', params: { name: 'Patricia' } });
  await until(() => got(laptop, 'account:renamed'));
  ok(ren.ok && got(laptop, 'account:renamed') && got(laptop, 'account:renamed').d.name === 'Patricia', 'staff rename changes the username (and tells them)');
  const h4 = await reidentify(laptop);
  ok(h4.profile.name === 'Patricia' && h4.account.name === 'Patricia', 'their name is the new username');
  ok((await kim.req('account:signin', { username: 'Patricia', password: gen.password })).ok, 'signs in with the new username');
  ok(!(await kim.req('account:signin', { username: 'Pat Star', password: gen.password })).ok, 'not with the old one');
  await kim.req('account:signout');
  const back = await sky.req('staff:player', { playerId: AID, action: 'unforce' });
  ok(back.ok && JSON.parse(fs.readFileSync(F.accounts, 'utf8')).accounts[AID].username === 'Pat Star', 'staff "restore" gives the username they chose back');

  // ------------------------------------------------------------ bans
  const ban = await sky.req('staff:player', { playerId: AID, action: 'ban', params: { minutes: 10, reason: 'test' } });
  await until(() => got(laptop, 'banned'));
  ok(ban.ok && got(laptop, 'banned'), 'staff ban the account player');
  const phone = await client('Phone');
  const si4 = await phone.req('account:signin', { username: 'Pat Star', password: gen.password });
  phone.token = si4.token;
  const h5 = await reidentify(phone);
  ok(!h5.ok && h5.banned, 'the ban follows the account to another browser');
  await phone.req('account:signout');
  phone.token = null;
  ok((await reidentify(phone)).ok, 'that other browser can still play signed out');
  laptop.token = null;
  await laptop.req('account:signout');
  ok(!(await reidentify(laptop)).ok, 'the browser they were banned on stays banned when signed out');
  const evade = await laptop.req('account:create', { username: 'Fresh Start', password: 'hunter22' });
  ok(!evade.ok, `can't make a new account from a banned browser ("${evade.error}")`);
  await sky.req('staff:player', { playerId: AID, action: 'unban' });
  ok((await reidentify(laptop)).ok, 'unbanned');

  // ------------------------------------------------------------ absolute
  const S = (await sky.req('room:create', { gameId: 'wordbomb', name: 'Hold room', isPublic: false })).code;
  ok((await sky.req('staff:room', { code: S, action: 'absolute', params: { on: true } })).ok, 'Absolute on');
  const newbie = await client('Newbie');
  ok(newbie.hello.home === S, 'a new visitor is held');
  const nm = await newbie.req('account:signin', { username: 'Kim', password: 'secret99' });
  newbie.token = nm.token;
  const h6 = await reidentify(newbie);
  ok(nm.ok && h6.profile.name === 'Kim' && h6.home === S, 'signing in while held: still held, as Kim');
  ok((await newbie.req('room:join', { code: S })).ok, 'and joins the held room as Kim');
  // the staffer holding it signs in to an account: still staff, still holding
  const skyAcct = await sky.req('account:create', { username: 'Sky Staff', password: 'hunter22' });
  sky.token = skyAcct.token;
  const h7 = await reidentify(sky);
  ok(skyAcct.ok && h7.user.staff && h7.hold && h7.hold.code === S, 'staff key + account together: still staff, Absolute stays on');
  await sky.req('staff:room', { code: S, action: 'absolute', params: { on: false } });

  // ------------------------------------------------------------ rate limit by address
  for (let i = 0; i < 20; i++) await phone.req('account:signin', { username: `ghost${i}`, password: 'nope-nope' });
  const ipLock = await phone.req('account:signin', { username: 'Kim', password: 'secret99' });
  ok(!ipLock.ok && ipLock.locked, 'too many wrong tries from one address: that address waits too');

  console.log(fails ? `\n❌ ${fails} failed` : '\n✅ all passed');
  for (const s of sockets) s.close();
  server.kill();
  fs.rmSync(TMP, { recursive: true, force: true });
  process.exit(fails ? 1 : 0);
})().catch((err) => {
  console.error(err);
  if (server) server.kill();
  console.error(`(temp files kept in ${TMP})`);
  process.exit(1);
});
