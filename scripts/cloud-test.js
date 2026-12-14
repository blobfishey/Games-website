#!/usr/bin/env node
'use strict';

/**
 * Cloud-linked accounts test (server/core/CloudSync.js) against a FAKE database in this process (localhost only, with
 * ETags and a token endpoint). The real Firebase is never touched and no real data file is read or written: every file
 * is in a temp folder.
 *   node scripts/cloud-test.js            (in-process parts, then two real servers on ports 3141 and 3142; ~30 s)
 *   node scripts/cloud-test.js --quick    (in-process parts only)
 */
const { spawn } = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'bullis-cloud-'));
const tmp = (...p) => path.join(TMP, ...p);
const OVERRIDES = {
  BULLIS_ACCOUNTS_FILE: 'accounts.json', BULLIS_WALLET_FILE: 'wallets.json', BULLIS_STATS_FILE: 'stats.json', BULLIS_PARKOUR_FILE: 'parkour.json',
  BULLIS_SEASON_FILE: 'season.json', BULLIS_BANS_FILE: 'bans.json', BULLIS_LAG_FILE: 'lag.jsonl', BULLIS_STAFF_LOG: 'staff-log.jsonl',
  BULLIS_SECRET_FILE: 'secret.key', BULLIS_STAFF_KEY_FILE: 'staff-key.txt',
};
for (const [k, f] of Object.entries(OVERRIDES)) process.env[k] = tmp(`own-${f}`);

const Accounts = require('../server/core/Accounts');
const Wallet = require('../server/core/Wallet');
const Stats = require('../server/core/Stats');
const Parkour = require('../server/core/Parkour');
const GameRegistry = require('../server/core/GameRegistry');
const CloudSync = require('../server/core/CloudSync');
const { loadConfig } = require('../server/core/CloudDb');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0; let passes = 0;
const ok = (c, m) => { if (c) passes++; else fails++; console.log(c ? '✅' : '❌', m); };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), `${m}${JSON.stringify(a) === JSON.stringify(b) ? '' : ` (got ${JSON.stringify(a)}, wanted ${JSON.stringify(b)})`}`);

// ------------------------------------------------------------ the fake database
const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
/** Firebase keeps no empty objects, arrays or nulls. */
function prune(v) {
  if (v === null || typeof v !== 'object') return v;
  const out = {};
  for (const [k, x] of Object.entries(v)) { const p = prune(x); if (p !== null && p !== undefined) out[k] = p; }
  return Object.keys(out).length ? out : null;
}
const fake = { root: {}, offline: false, dropPut: 0, slowRead: 0, noNullTag: false, conflicts: 0, tokens: new Set(), puts: [], badKeys: 0, url: '' };
const tagOf = (v) => (v === null ? 'null_etag' : crypto.createHash('sha1').update(JSON.stringify(v)).digest('base64'));
const read = (parts) => parts.reduce((o, k) => (o && typeof o === 'object' && k in o ? o[k] : null), fake.root);
function write(parts, v) {
  let o = fake.root;
  for (const k of parts.slice(0, -1)) o = (o[k] && typeof o[k] === 'object' ? o[k] : (o[k] = {}));
  const p = prune(v);
  if (p === null) delete o[parts.at(-1)]; else o[parts.at(-1)] = p;
  fake.root = prune(fake.root) || {};
}
const server = http.createServer((req, res) => {
  if (fake.offline) return req.socket.destroy();
  const chunks = [];
  req.on('data', (c) => chunks.push(c));
  req.on('end', () => {
    const body = Buffer.concat(chunks).toString();
    const send = (status, value, headers = {}) => { res.writeHead(status, { 'content-type': 'application/json', ...headers }); res.end(JSON.stringify(value)); };
    const u = new URL(req.url, 'http://x');
    if (u.pathname === '/token') {
      const q = new URLSearchParams(body);
      const [h, c, s] = String(q.get('assertion')).split('.');
      const good = q.get('grant_type') === 'urn:ietf:params:oauth:grant-type:jwt-bearer' && s && crypto.verify('RSA-SHA256', Buffer.from(`${h}.${c}`), publicKey, Buffer.from(s, 'base64url'));
      const claims = good ? JSON.parse(Buffer.from(c, 'base64url')) : {};
      if (!good || !claims.scope.includes('firebase.database') || claims.exp - claims.iat > 3600) return send(400, { error: 'invalid_grant', error_description: 'Invalid JWT Signature.' });
      const t = crypto.randomBytes(12).toString('hex');
      fake.tokens.add(t);
      return send(200, { access_token: t, expires_in: 3600, token_type: 'Bearer' });
    }
    if (!fake.tokens.has(String(req.headers.authorization).slice(7))) return send(401, { error: 'Unauthorized request.' });
    if (!u.pathname.endsWith('.json')) return send(404, { error: 'no' });
    const parts = u.pathname.slice(1, -5).split('/');
    if (parts.some((k) => !k || /[.$#[\]]/.test(k))) { fake.badKeys++; return send(400, { error: 'Invalid path' }); }
    const cur = read(parts);
    const tagged = req.headers['x-firebase-etag'] && !(fake.noNullTag && cur === null) ? { etag: tagOf(cur) } : {};
    if (req.method === 'GET') {
      const v = u.searchParams.get('shallow') && cur && typeof cur === 'object' ? Object.fromEntries(Object.keys(cur).map((k) => [k, true])) : cur;
      if (fake.slowRead && parts[1] === 'accounts') return setTimeout(() => send(200, v, tagged), fake.slowRead);
      return send(200, v, tagged);
    }
    const match = req.headers['if-match'];
    if (match && match !== tagOf(cur)) { fake.conflicts++; return send(412, cur, { etag: tagOf(cur) }); }
    if (req.method === 'DELETE') { write(parts, null); return send(200, null); }
    if (req.method !== 'PUT') return send(405, { error: 'no' });
    const value = JSON.parse(body);
    write(parts, value);
    fake.puts.push(parts.join('/'));
    if (fake.dropPut && parts[1] === 'accounts') { fake.dropPut--; return req.socket.destroy(); } // (it landed; the answer didn't)
    return send(200, value);
  });
});

// ------------------------------------------------------------ two "servers" in this process
let registry;
const stubAuth = { issue: () => 't', resume: () => null };
const logs = [];
function setUp(name) {
  const dir = tmp(name);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'cloud.json'), JSON.stringify({ databaseURL: fake.url }));
  fs.writeFileSync(path.join(dir, 'cloud-key.json'), JSON.stringify({ client_email: 'test@example.test', private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }), token_uri: `${fake.url}/token` }));
  return dir;
}
/** A server's data, loaded from its folder (again: a restart). */
function boot(name) {
  const dir = tmp(name);
  const s = {
    name,
    accounts: new Accounts(stubAuth, path.join(dir, 'accounts.json')),
    wallet: new Wallet({ registry, file: path.join(dir, 'wallets.json') }),
    stats: new Stats(registry, path.join(dir, 'stats.json')),
  };
  s.parkour = new Parkour({ wallet: s.wallet, file: path.join(dir, 'parkour.json') });
  const made = CloudSync.create({ accounts: s.accounts, wallet: s.wallet, stats: s.stats, parkour: s.parkour, registry, log: (m) => logs.push(`${name}: ${m}`) }, { BULLIS_CLOUD_FILE: path.join(dir, 'cloud.json') });
  if (!made.cloud) throw new Error(made.line);
  s.cloud = made.cloud;
  s.cloud.log = (m) => logs.push(`${name}: ${m}`);
  return s;
}
/** Sign up as RoomManager._createAccount does: claim the name, make it, move in what they had. */
async function signUp(s, id, username, password = 'secret123') {
  if (s.cloud) await s.cloud.claimName(username, id);
  await s.accounts.create({ id, username, password });
  s.wallet.entry(id, username);
  s.wallet.saveNow();
  return id;
}
const signIn = async (s, name, password = 'secret123') => { await s.cloud.pullName(name); return s.accounts.signIn(name, password, null); };
// (list: false, so what's fetched is found the usual way, by the "look again" notes)
const sync = async (...list) => { for (const s of list) { s.cloud.downAt = 0; await s.cloud.cycle({ pull: true }); } };
const both = async (a, b) => sync(a, b, a, b);
const money = (s, id) => s.wallet.data.players[id].money;
const owned = (s, id) => [...(s.wallet.data.players[id].owned.runfromverity || [])].sort();
const play = (s, id, name, win, stats = {}) => s.stats.recordGame('wordbomb', [{ id, profileId: id, name, avatar: '🦊', color: '#ffffff' }], { winnerIds: win ? [id] : [], playerStats: { [id]: stats } });
const wb = (s, id) => (s.stats.data.players[id] && s.stats.data.players[id].games.wordbomb) || null;

async function inProcess() {
  console.log('\n— config —');
  eq(loadConfig({ BULLIS_CLOUD_FILE: tmp('nothing.json') }).off, 'none', 'no cloud.json: off');
  const names = [...Object.keys(OVERRIDES), 'BULLIS_SOME_LATER_FILE'];
  eq(names.filter((k) => loadConfig({ [k]: tmp('x') }).off !== 'test'), [], `each data override alone (${names.length} of them) turns sync off`);
  eq(loadConfig().off, 'test', 'this test\'s own environment (overrides, no BULLIS_CLOUD_FILE): off');
  const plain = { accounts: new Accounts(stubAuth, tmp('plain-a.json')), wallet: new Wallet({ registry, file: tmp('plain-w.json') }) };
  await plain.accounts.create({ id: 'u_plain', username: 'Plain', password: 'secret123' });
  plain.wallet.entry('u_plain'); plain.wallet.add('u_plain', 500);
  const it = plain.wallet.item('runfromverity', 'lovity');
  plain.wallet.data.players.u_plain.money = it.price;
  plain.wallet.buy('u_plain', 'runfromverity', 'lovity');
  plain.accounts.rename('u_plain', 'Plainer');
  eq(Object.keys(plain.wallet.data.players.u_plain).sort(), ['equip', 'money', 'name', 'owned', 'since'], 'unlinked: no extra fields on a wallet');
  ok(!('nameAt' in plain.accounts.get('u_plain')), 'unlinked: no extra fields on an account');

  console.log('\n— sign up on one, sign in on the other —');
  setUp('A'); setUp('B');
  const before = { money: 100, owned: {}, equip: {}, name: 'Old', since: 1 };
  fs.writeFileSync(tmp('A', 'wallets.json'), JSON.stringify({ versions: { runfromverity: 5 }, players: { guest_old: before } }));
  let A = boot('A'); let B = boot('B');
  ok(fs.readdirSync(tmp('A')).some((f) => /wallets\.backup-.*-before-cloud\.json$/.test(f)), 'the data files are backed up before the first sync');
  const pat = await signUp(A, 'u_pat', 'Pat');
  A.wallet.add(pat, 100_000); A.wallet.buy(pat, 'runfromverity', 'lovity');
  play(A, pat, 'Pat', true, { words: 5 });
  await sync(A);
  let r = await signIn(B, 'Pat');
  ok(r.ok, 'B: signs in with the account made on A (B had never heard of it)');
  eq(money(B, pat), money(A, pat), 'B: exactly the same money (no free starting money)');
  eq(owned(B, pat), ['lovity'], 'B: the unlock came too');
  eq(wb(B, pat).played, 1, 'B: and the leaderboard stats');
  ok(!JSON.stringify(fake.root).includes('guest_old'), 'guests are not uploaded');
  ok(fake.badKeys === 0 && typeof fake.root.bullis.accounts[Buffer.from(pat).toString('base64url')].data === 'string', 'stored as a JSON string under legal keys');
  eq((await signIn(B, 'Pat', 'wrong-one')).ok, false, 'B: a wrong password still fails');
  await both(A, B);
  const settled = fake.puts.length;
  await both(A, B);
  eq(fake.puts.length, settled, 'once in step, nothing more is written');
  ok(!A.cloud.changed(pat) && !B.cloud.changed(pat), 'and neither side thinks it has changes left');

  console.log('\n— money and buys on both at once —');
  let m = money(A, pat);
  A.wallet.add(pat, 50); B.wallet.add(pat, 30);
  await both(A, B);
  eq([money(A, pat), money(B, pat)], [m + 80, m + 80], 'earned on both: both amounts count');
  m = money(A, pat);
  A.wallet.add(pat, -20); B.wallet.add(pat, 70);
  fake.slowRead = 100; // (so both read the same copy before either writes)
  await Promise.all([sync(A), sync(B)]);
  fake.slowRead = 0;
  await both(A, B);
  eq([money(A, pat), money(B, pat)], [m + 50, m + 50], 'spent on one, earned on the other, syncing at the same moment');
  ok(fake.conflicts > 0, `a write over a newer one was refused and redone (${fake.conflicts} so far)`);
  const price = (id) => A.wallet.item('runfromverity', id).price;
  const free = (s, id) => { const need = [].concat(s.wallet.item('runfromverity', id).requires || []); return need.every((n) => s.wallet.owns(pat, 'runfromverity', n)); };
  const buyable = A.registry === undefined && registry.get('runfromverity').meta.shop.items.filter((i) => i.price > 0 && !i.staffOnly && !i.off && !i.season && !A.wallet.owns(pat, 'runfromverity', i.id) && free(A, i.id)).map((i) => i.id);
  const [x, y, z] = buyable;
  A.wallet.add(pat, 10_000_000); await both(A, B);
  m = money(A, pat);
  A.wallet.buy(pat, 'runfromverity', x); B.wallet.buy(pat, 'runfromverity', y);
  await both(A, B);
  ok(owned(A, pat).includes(x) && owned(A, pat).includes(y) && owned(B, pat).join() === owned(A, pat).join(), 'different things bought on each: both owned on both');
  eq(money(A, pat), m - price(x) - price(y), 'and both paid for');
  m = money(A, pat);
  A.wallet.buy(pat, 'runfromverity', z); B.wallet.buy(pat, 'runfromverity', z);
  await both(A, B);
  eq([money(A, pat), money(B, pat)], [m - price(z), m - price(z)], 'the same thing bought on both: paid once');

  console.log('\n— take-backs, loadout, missions —');
  A.wallet.revoke(pat, 'runfromverity', y); B.wallet.add(pat, 5);
  await both(A, B);
  ok(!owned(A, pat).includes(y) && !owned(B, pat).includes(y), 'taken back on A: not brought back by B');
  A.wallet.equip(pat, 'runfromverity', 'lovity'); await sleep(5);
  const eqKey = `runfromverity:${A.wallet.item('runfromverity', 'lovity').slot}`;
  await both(A, B);
  eq(B.wallet.data.players[pat].equip[eqKey], 'lovity', 'loadout follows');
  const mis = (s) => s.wallet.data.players[pat].missions.runfromverity;
  A.wallet.view(pat); await both(A, B);
  const [m0, m1] = mis(A).active;
  A.wallet.data.players[pat].missions.runfromverity.active[0].p = 3;
  B.wallet.data.players[pat].missions.runfromverity.active[1].p = 2;
  A.wallet.data.players[pat].missions.runfromverity.done = 1; B.wallet.data.players[pat].missions.runfromverity.done = 2;
  await both(A, B);
  eq([mis(B).active.find((a) => a.id === m0.id).p, mis(A).active.find((a) => a.id === m1.id).p], [3, 2], 'mission progress from each side is kept');
  eq([mis(A).done, mis(B).done, mis(A).active.length], [3, 3, 3], 'missions finished add up; still three');

  console.log('\n— offline, then back —');
  await both(A, B);
  m = money(A, pat);
  fake.offline = true;
  A.wallet.add(pat, 10); B.wallet.add(pat, 20);
  const t0 = Date.now();
  r = await signIn(B, 'Pat');
  ok(r.ok && Date.now() - t0 < 3500, 'database away: sign-in works from the saved copy, without hanging');
  await sync(A).catch(() => {}); await sync(B).catch(() => {});
  eq([money(A, pat), money(B, pat)], [m + 10, m + 20], 'each keeps going on its own copy');
  const kim = await signUp(B, 'u_kim', 'Kim');
  fake.offline = false;
  B = boot('B'); // (a restart while still not synced)
  await both(A, B);
  eq([money(A, pat), money(B, pat)], [m + 30, m + 30], 'back online: both amounts, after a restart too');
  ok((await signIn(A, 'Kim')).ok && money(A, kim) === 100, 'an account made while offline arrives');

  console.log('\n— a write that lands but never answers —');
  m = money(A, pat);
  A.wallet.add(pat, 40); fake.dropPut = 1;
  await sync(A).catch(() => {});
  await sync(A);
  await both(A, B);
  eq([money(A, pat), money(B, pat)], [m + 40, m + 40], 'not counted twice');
  A.wallet.add(pat, 7); fake.dropPut = 1;
  await sync(A).catch(() => {});
  A.wallet.add(pat, 1); A.wallet.saveNow();
  B.cloud.downAt = 0; B.wallet.add(pat, 100); await sync(B);
  A = boot('A'); // (stopped before it could try again)
  await both(A, B);
  eq([money(A, pat), money(B, pat)], [m + 148, m + 148], 'nor after a restart, with more earned on both meanwhile');
  A.cloud.db.put = async () => { const e = new Error('cut off'); e.name = 'CloudError'; throw e; }; // (the note can't be written)
  A.wallet.add(pat, 2);
  await sync(A).catch(() => {});
  delete A.cloud.db.put;
  await sync(A, B);
  eq([money(B, pat), Object.keys(A.cloud.state.owed)], [m + 150, []], 'a "look again" note that failed is written later, so the other server still hears');

  console.log('\n— the same name on both —');
  fake.offline = true;
  await signUp(A, 'u_samA', 'Sam', 'password-a'); await signUp(B, 'u_samB', 'Sam', 'password-b');
  A.wallet.add('u_samA', 1); B.wallet.add('u_samB', 2);
  fake.offline = false;
  await both(A, B);
  eq([A.accounts.get('u_samA').username, A.accounts.get('u_samB').username], ['Sam', 'Sam2'], 'the one already in the database keeps the name; the other gets a number');
  eq([B.accounts.get('u_samA').username, B.accounts.get('u_samB').username], ['Sam', 'Sam2'], 'the same on both servers');
  eq([money(A, 'u_samA'), money(A, 'u_samB')], [101, 102], 'neither is lost');
  ok(logs.some((l) => l.includes('Name clash')), 'and it\'s logged');
  r = await signIn(B, 'Sam', 'password-b');
  ok(r.ok && r.account.username === 'Sam2', 'its owner can still sign in by typing the old name with their password');
  ok((await signIn(B, 'Sam', 'password-a')).account.id === 'u_samA', 'while the other Sam signs in as usual');
  eq(await B.cloud.claimName('Pat', 'u_other'), 'taken', 'a taken name can\'t be claimed from the other server');

  fake.noNullTag = true; // (in case the real database sends no ETag for an empty spot)
  eq([await A.cloud.claimName('Newname', 'u_1'), await B.cloud.claimName('Newname', 'u_2'), await B.cloud.claimName('Sam', 'u_2')], ['ok', 'taken', 'taken'], 'claims still hold with no ETag on empty spots');
  fake.noNullTag = false;

  console.log('\n— password reset and rename —');
  await B.accounts.setPassword(pat, 'brand-new-pass');
  await both(A, B);
  eq([(await signIn(A, 'Pat')).ok, (await signIn(A, 'Pat', 'brand-new-pass')).ok, A.accounts.get(pat).pv], [false, true, 2], 'a reset on B reaches A (old password dead, sessions signed out by pv)');
  A.accounts.rename(pat, 'Patricia'); A.wallet.entry(pat).name = 'Patricia';
  await both(A, B);
  eq(B.accounts.get(pat).username, 'Patricia', 'a rename on A reaches B');
  ok((await signIn(B, 'Patricia', 'brand-new-pass')).ok, 'B: signs in with the new name');
  eq(await B.cloud.claimName('Pat', 'u_new'), 'ok', 'the old name is free again');

  console.log('\n— leaderboards and parkour —');
  await both(A, B);
  play(A, pat, 'Patricia', true, { words: 3, longest: 9 }); play(B, pat, 'Patricia', false, { words: 4, longest: 12 });
  const maxKey = registry.get('wordbomb').meta.stats.find((d) => d.mode === 'max').key;
  const sumKey = registry.get('wordbomb').meta.stats.find((d) => d.mode !== 'max').key;
  await both(A, B);
  const g = wb(A, pat);
  eq([g.played, g.wins, wb(B, pat).played], [3, 2, 3], 'games played on each add up');
  const s0 = g.stats[sumKey] || 0;
  play(A, pat, 'Patricia', false, { [sumKey]: 3, [maxKey]: 50 }); play(B, pat, 'Patricia', false, { [sumKey]: 4, [maxKey]: 40 });
  await both(A, B);
  eq([wb(B, pat).stats[sumKey], wb(B, pat).stats[maxKey]], [s0 + 7, 50], 'totals add, records keep the best');
  B.stats.data.players.guest_b = { name: 'G', games: { wordbomb: { played: 9, wins: 0, stats: {} } } };
  A.stats.reset('wordbomb');
  play(B, pat, 'Patricia', true); // (B hasn't heard yet)
  await both(A, B);
  eq([wb(A, pat), wb(B, pat)], [null, null], 'a reset on A: B\'s older board doesn\'t bring it back');
  ok(B.stats.data.players.guest_b.games.wordbomb.played === 9, '(B\'s guests stay B\'s own)');
  play(B, pat, 'Patricia', true);
  await both(A, B);
  eq([wb(A, pat).played, wb(B, pat).played], [1, 1], 'games after the reset count on both');
  A.parkour.data.best[pat] = { name: 'Patricia', score: 40, at: 5 }; B.parkour.data.best[pat] = { name: 'Patricia', score: 25, at: 6 };
  await both(A, B);
  eq([A.parkour.data.best[pat].score, B.parkour.data.best[pat].score], [40, 40], 'the better parkour record wins');
  A.parkour.staff('resetBoard');
  await both(A, B);
  eq([A.parkour.data.best[pat], B.parkour.data.best[pat]], [undefined, undefined], 'a parkour board reset isn\'t undone');

  console.log('\n— a new wallet version —');
  const G = registry.get('runfromverity');
  const was = G.walletMigration;
  await both(A, B);
  m = money(A, pat);
  A.wallet.add(pat, 3); B.wallet.add(pat, 4); A.wallet.saveNow(); B.wallet.saveNow();
  G.walletMigration = { version: 6, why: 'refund', run: (data) => { for (const e of Object.values(data.players)) e.money += 1000; return {}; } };
  A = boot('A'); // (A pulls the new code first: its wallets move, $1000 each)
  await sync(A);
  G.walletMigration = was;
  B = boot('B');
  logs.length = 0;
  await sync(B);
  eq([money(B, pat), logs.filter((l) => l.includes('Pull the latest code')).length > 0], [m + 4, true], 'older code leaves a newer account alone, and says to pull');
  G.walletMigration = { version: 6, why: 'refund', run: (data) => { for (const e of Object.values(data.players)) e.money += 1000; return {}; } };
  B = boot('B');
  await both(A, B);
  eq([money(A, pat), money(B, pat)], [m + 1007, m + 1007], 'once both have it, the move\'s money is given once, and nothing earned is lost');
  G.walletMigration = was;
  eq([A, B].flatMap((s) => Object.keys(s.accounts.data.accounts).filter((i) => s.cloud.changed(i))), [], 'after all that, every account is in step on both');

  console.log('\n— npm run cloud:check —');
  const check = (name) => new Promise((done) => {
    const env = { ...process.env, BULLIS_CLOUD_FILE: tmp(name, 'cloud.json') };
    const p = spawn(process.execPath, ['scripts/cloud-check.js'], { cwd: path.join(__dirname, '..'), env });
    let out = '';
    p.stdout.on('data', (d) => { out += d; }); p.stderr.on('data', (d) => { out += d; });
    p.on('exit', (code) => done({ code, out }));
  });
  setUp('C');
  let c = await check('C');
  ok(c.code === 0 && c.out.includes('All good') && !fake.root.bullis.check && !c.out.includes('PRIVATE'), 'a good setup passes, leaves nothing behind, prints no key');
  fake.offline = true; c = await check('C'); fake.offline = false;
  ok(c.code === 1 && c.out.includes('Couldn\'t reach'), 'a database that can\'t be reached is explained');
  fs.rmSync(tmp('C', 'cloud-key.json'));
  c = await check('C');
  ok(c.code === 1 && c.out.includes('key file isn\'t there'), 'a missing key file is explained');
}

// ------------------------------------------------------------ two real servers
async function servers() {
  const { io } = require('socket.io-client');
  console.log('\n— two real servers (3141, 3142) —');
  fake.root = {};
  const procs = []; const socks = [];
  const start = async (port, name) => {
    const dir = setUp(name);
    const env = { ...process.env, PORT: String(port), STAFF_KEY: 't-test', BULLIS_MDNS: '0', BULLIS_PORT80: '0', BULLIS_TUNNEL: '0', GOOGLE_CLIENT_ID: '',
      BULLIS_CLOUD_FILE: path.join(dir, 'cloud.json'), BULLIS_CLOUD_TICK_MS: '300', BULLIS_CLOUD_PULL_MS: '900' };
    delete env.BULLIS_CLOUD_STATE_FILE;
    for (const [k, f] of Object.entries(OVERRIDES)) env[k] = path.join(dir, f);
    const out = fs.openSync(path.join(dir, 'server.log'), 'a');
    procs.push(spawn(process.execPath, ['server/index.js'], { cwd: path.join(__dirname, '..'), stdio: ['ignore', out, out], env }));
    for (let i = 0; i < 100; i++) {
      try { if ((await fetch(`http://localhost:${port}/api/health`)).ok) return; } catch { /* not yet */ }
      await sleep(100);
    }
    throw new Error(`server ${port} didn't start (see ${dir}/server.log)`);
  };
  const client = async (port, id, { staff = false } = {}) => {
    const socket = io(`http://localhost:${port}`, { transports: ['websocket'], forceNew: true });
    socks.push(socket);
    const c = { socket, id, events: [], wallet: null };
    c.req = (ev, d) => new Promise((res) => socket.timeout(8000).emit(ev, d, (err, v) => res(err ? { ok: false, error: String(err) } : v)));
    socket.onAny((ev, d) => { c.events.push({ ev, d }); if (ev === 'wallet') c.wallet = d.wallet; });
    await new Promise((res) => socket.on('server:hello', res));
    if (staff) await c.req('auth:staffKey', { key: 't-test' });
    c.hello = async () => { const h = await c.req('profile:set', { id: c.id, name: 'Tess', avatar: '🦊', color: '#ff5d5d' }); c.wallet = h.wallet; return h; };
    await c.hello();
    return c;
  };
  const until = async (fn, ms = 8000) => { const end = Date.now() + ms; while (Date.now() < end) { if (fn()) return true; await sleep(100); } return Boolean(fn()); };
  try {
    await start(3141, 'S1'); await start(3142, 'S2');
    const one = await client(3141, 'cloudtest_browser_one');
    const two = await client(3142, 'cloudtest_browser_two');
    const made = await one.req('account:create', { username: 'Tess', password: 'secret123' });
    ok(made.ok, `sign up on 3141${made.ok ? '' : `: ${made.error}`}`);
    const h1 = await one.hello();
    const signed = await two.req('account:signin', { username: 'tess', password: 'secret123' });
    ok(signed.ok, `sign in on 3142 straight away${signed.ok ? '' : `: ${signed.error}`}`);
    const h2 = await two.hello();
    eq([h2.profile.id, h2.wallet.money], [h1.profile.id, h1.wallet.money], 'the same account and money over the socket');
    const id = h1.profile.id;
    const dup = await (await client(3142, 'cloudtest_browser_three')).req('account:create', { username: 'Tess', password: 'secret123' });
    ok(!dup.ok && /taken/.test(dup.error), 'the name can\'t be made again on 3142');
    const s1 = await client(3141, 'cloudtest_staff_one', { staff: true });
    const s2 = await client(3142, 'cloudtest_staff_two', { staff: true });
    const give = (s, add) => s.req('staff:gameCommand', { gameId: 'runfromverity', cmd: 'money', params: { playerId: id, add } });
    const [a, b] = await Promise.all([give(s1, 250), give(s2, 40)]);
    ok(a.ok && b.ok, 'money given on both at once');
    ok(await until(() => one.wallet.money === h1.wallet.money + 290 && two.wallet.money === h1.wallet.money + 290), `both browsers end up with both amounts (${one.wallet.money}, ${two.wallet.money})`);
    const reset = await s2.req('staff:account', { action: 'reset', params: { id, password: 'another-pass' } });
    ok(reset.ok && await until(() => one.events.some((e) => e.ev === 'account:signedOut')), 'a password reset on 3142 signs them out on 3141');
    const renamed = await s1.req('staff:account', { action: 'rename', params: { id, name: 'Tessa' } });
    const again = await two.req('account:signin', { username: 'Tessa', password: 'another-pass' });
    ok(renamed.ok && again.ok, 'renamed on 3141, signed in on 3142 by the new name and password');
    const logOf = (n) => fs.readFileSync(tmp(n, 'server.log'), 'utf8');
    ok(logOf('S1').includes('Cloud accounts: linked') && logOf('S2').includes('Cloud accounts: linked'), 'startup says linked');
    ok(![logOf('S1'), logOf('S2')].some((l) => l.includes('PRIVATE KEY') || [...fake.tokens].some((t) => l.includes(t))), 'no key or token in the console');
    ok(![logOf('S1'), logOf('S2')].some((l) => /TypeError|ReferenceError|\[cloud\]/.test(l)), 'no errors in the server logs');
  } finally {
    for (const s of socks) s.close();
    for (const p of procs) p.kill();
  }
}

async function main() {
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  fake.url = `http://127.0.0.1:${server.address().port}`;
  registry = new GameRegistry();
  const quiet = console.log; console.log = () => {};
  try { await registry.loadAll(); } finally { console.log = quiet; }
  console.log = (...a) => { if (!/^\s*(☁️|💾)/.test(String(a[0]))) quiet(...a); };
  await inProcess();
  if (!process.argv.includes('--quick')) await servers();
  server.close();
  console.log = quiet;
  console.log(`\n${fails ? `❌ ${fails} failed, ` : ''}${passes} passed. (Temp files: ${TMP})`);
  process.exit(fails ? 1 : 0);
}

main().catch((err) => { console.error(err); process.exit(1); });
