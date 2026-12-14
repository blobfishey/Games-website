#!/usr/bin/env node
'use strict';

/**
 * 🎄 Advent calendar test (server/core/Advent.js, advent-gifts.js; games/runfromverity/skins.js).
 *   Part A (in-process): the date and its test override; which doors open when; one gift each, once; catching up;
 *     door 12; upgrades (never owned, prerequisites met, never staff's, fallbacks); skins (kept without the gun, never a
 *     number of the gun's); two linked servers' claims merged.
 *   Part B (its own server on a temp folder, port TEST_PORT, default 3152): guests refused, two tabs at once pay once,
 *     it's still there after a reconnect, a skin put on and taken off, and in a real round the `sk` flags.
 * Everything it writes is in a temp folder; it never reads or writes data/.
 *   node scripts/advent-test.js        (~10 s)
 */
const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'bullis-advent-'));
const F = (n) => path.join(TMP, n);
const FILES = {
  BULLIS_WALLET_FILE: F('wallets.json'), BULLIS_STATS_FILE: F('stats.json'), BULLIS_ACCOUNTS_FILE: F('accounts.json'),
  BULLIS_PARKOUR_FILE: F('parkour.json'), BULLIS_SEASON_FILE: F('season.json'), BULLIS_BANS_FILE: F('bans.json'),
  BULLIS_LAG_FILE: F('lag.json'), BULLIS_STAFF_LOG: F('staff-log.jsonl'),
};
Object.assign(process.env, FILES); // (before anything that reads them at require time)

const Advent = require('../server/core/Advent');
const Wallet = require('../server/core/Wallet');
const GameRegistry = require('../server/core/GameRegistry');
const { toggleSkin, SkinsMixin } = require('../server/games/runfromverity/skins');

const GID = 'runfromverity';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0; let passes = 0;
const ok = (c, m) => { console.log(c ? '✅' : '❌', m); if (c) passes++; else fails++; };
const throws = (fn) => { try { fn(); return null; } catch (e) { return e.message; } };
const copy = (x) => JSON.parse(JSON.stringify(x));

async function inProcess() {
  // ---------------------------------------------------------- the date
  const now = new Date(2026, 5, 3, 12);
  const real = JSON.stringify({ y: 2026, m: 6, d: 3 });
  ok(JSON.stringify(Advent.today({ BULLIS_ADVENT_DATE: '2026-12-20' }, now)) === real, 'BULLIS_ADVENT_DATE is ignored without test data files (real data: the real date)');
  ok(JSON.stringify(Advent.today({ BULLIS_ADVENT_DATE: '2026-12-20', BULLIS_WALLET_FILE: 'x' }, now)) === real, '…and with only the wallet file overridden');
  ok(Advent.today({ BULLIS_ADVENT_DATE: '2026-12-20', BULLIS_WALLET_FILE: 'x', BULLIS_ACCOUNTS_FILE: 'y' }, now).d === 20, 'it counts with test wallet and accounts files');

  const registry = new GameRegistry();
  const log = console.log; console.log = () => {};
  await registry.loadAll();
  console.log = log;
  const wallet = new Wallet({ registry, file: F('inproc-wallets.json') });
  const env = { ...FILES };
  const advent = await new Advent({ wallet, env }).init();
  const on = (d) => { env.BULLIS_ADVENT_DATE = d; };
  const bal = (id) => wallet.entry(id).money;
  const TR = advent.TR;
  const RFV = registry.get(GID);

  // ---------------------------------------------------------- gating
  on('2026-12-13');
  ok(!advent.state('u_a', 'a').open && /closed/i.test(throws(() => advent.open('u_a', 1)) || ''), 'December 13: closed');
  on('2026-12-14');
  let st = advent.state('u_a', 'a');
  ok(st.open && st.waiting === 1 && st.doors.map((d) => d.status).join() === ['ready', ...Array(10).fill('locked'), 'reserved'].join(), 'December 14: only door 1; door 12 the mystery one');
  ok(st.doors.every((d) => !d.gift), 'nothing is said about what\'s behind a closed door');
  ok(/December 15/.test(throws(() => advent.open('u_a', 2)) || ''), 'door 2 is refused today');
  ok([0, 13, 1.5, NaN, '1', null].every((x) => throws(() => advent.open('u_a', x))), 'made-up door numbers are refused');
  const g = advent.state(null, null);
  ok(g.waiting === 0 && g.account === null && g.doors[0].status === 'ready', 'a guest sees the calendar, with nothing "waiting"');

  // ---------------------------------------------------------- once
  const m0 = bal('u_a');
  on('2026-12-15');
  const a1 = advent.open('u_a', 2);
  const a2 = advent.open('u_a', 2);
  ok(!a1.already && a2.already && a1.gift.amount === 250 && a2.gift.amount === 250 && bal('u_a') === m0 + 250, 'a door pays once ($250), asked twice');

  // ---------------------------------------------------------- catching up, door 12, next year
  on('2026-12-25');
  st = advent.state('u_a', 'a');
  ok(st.waiting === 10 && st.doors[11].status === 'reserved', 'December 25: the ten missed doors all wait; door 12 doesn\'t count');
  ok(/something big/i.test(throws(() => advent.open('u_a', 12)) || ''), 'door 12 can\'t be opened, even on Christmas Day');
  const before = bal('u_a');
  const got = [1, 3, 4, 5, 6, 7, 8, 9, 10, 11].map((n) => [n, advent.open('u_a', n).gift]);
  const paid = got.reduce((s, [, x]) => s + (x.kind === 'money' ? x.amount : 0), 0);
  ok(bal('u_a') === before + paid && paid === 600 + 1000 + 1500 + 2000, `every missed door opened late; money is exactly the money doors' ($${paid})`);
  on('2026-12-31');
  ok(advent.state('u_a', 'a').open && advent.open('u_a', 11).already, 'December 31: still open');
  on('2027-01-01');
  ok(!advent.state('u_a', 'a').open && throws(() => advent.open('u_a', 1)), 'January 1: closed');
  on('2027-12-14');
  ok(advent.state('u_a', 'a').doors[0].status === 'ready', 'next year: the doors start again');
  const m1 = bal('u_a');
  const again = advent.open('u_a', 1).gift;
  ok(again.kind === 'money' && again.instead === 'skin' && again.amount === 500 && bal('u_a') === m1 + 500, 'a skin they already have: money instead ($500)');

  // ---------------------------------------------------------- upgrades
  const ups = got.filter(([, x]) => x.kind === 'upgrade');
  ok(ups.length === 3, 'doors 4, 7 and 9 gave upgrades to a new account');
  for (const [n, x] of ups) {
    const node = TR.NODE[x.node];
    const owned = new Set(wallet.entry('u_a').owned[GID]);
    ok(node && !node.staffOnly && node.price > 0 && owned.has(x.node) && node.parents.every((p) => owned.has(p) || TR.isFree(p)), `door ${n}: ${x.name} ($${x.price}), in the tree, its prerequisites theirs`);
  }
  ok(new Set(ups.map(([, x]) => x.node)).size === 3, 'three different upgrades');
  on('2026-12-25');
  const first = advent.pickNode('u_b', 2026, 4, 450);
  ok(first === advent.pickNode('u_b', 2026, 4, 450), 'the same player and door pick the same node (two linked servers agree)');
  wallet.grant('u_b', GID, first);
  const second = advent.pickNode('u_b', 2026, 4, 450);
  ok(second && second !== first, 'one they own already: a different one');
  for (const n of TR.NODES) if (!n.staffOnly && n.price > 0) wallet.grant('u_c', GID, n.id);
  const m2 = bal('u_c');
  const none = advent.open('u_c', 4).gift;
  ok(none.kind === 'money' && none.instead === 'upgrade' && none.amount === 450 && bal('u_c') === m2 + 450, 'nothing left to give: $450 instead');
  const picked = new Set();
  for (let i = 0; i < 300; i++) for (const v of [450, 900, 1400]) picked.add(advent.pickNode(`u_${i}`, 2026, 4, v));
  picked.delete(null);
  ok([...picked].every((id) => !TR.NODE[id].staffOnly && !TR.offGunOf(id) && !(TR.SEASON_NODES || []).some((n) => n.id === id) && wallet.item(GID, id) && TR.canBuy(id, new Set())), `300 new players: only buyable, non-staff, non-season, in-service nodes (${[...picked].join(', ')})`);

  // ---------------------------------------------------------- skins
  on('2026-12-16');
  const r = advent.open('u_d', 3).gift;
  ok(r.kind === 'skin' && r.gun === 'rpg' && r.on === true && r.hasGun === false, 'the RPG skin without the RPG: kept, on');
  const game = { room: { manager: { wallet } }, player: () => null, skinned: SkinsMixin.skinned, skinGuns: SkinsMixin.skinGuns };
  const h = { id: 'u_d', gun: 'rpg' };
  ok(!game.skinned(h) && game.skinGuns(h).length === 0, '…not drawn while the gun isn\'t theirs');
  wallet.grant('u_d', GID, 'rpg');
  ok(game.skinned(h) && game.skinGuns(h).join() === 'rpg', '…and it appears once they have it');
  ok(!game.skinned({ id: 'u_d', gun: 'rpg', bot: true }), 'bots never wear one');
  ok(!game.skinned({ id: 'u_d', gun: 'carbine' }), 'a gun with no skin: none');
  ok(toggleSkin('rpg', false, { wallet, playerId: 'u_d' }).ok && !game.skinned(h), 'taken off');
  ok(toggleSkin('rpg', true, { wallet, playerId: 'u_d' }).ok && game.skinned(h), 'put back on');
  ok(!toggleSkin('flamer', true, { wallet, playerId: 'u_d' }).ok && !advent.skinOf('u_d', 'flamer'), 'one you haven\'t got can\'t be put on');
  const viaGunsmith = RFV.onGunsmith('skin', { gun: 'rpg', part: 'off' }, { wallet, playerId: 'u_d', staff: false, game: null });
  ok(viaGunsmith.ok && !game.skinned(h), 'the Gunsmith\'s skin button (wallet:gunsmith)');
  ok(wallet.view('u_d', false).skins[GID].rpg.id === 'present' && wallet.view('u_new', false).skins === undefined, 'the wallet view carries skins');

  // never a number of the gun's
  const gunSig = () => ['carbine', 'rpg', 'flamer'].map((id) => RFV.prototype.gunFor.call({}, { id: 'u_e', gun: id, up: { ...TR.effectsOf(new Set(wallet.entry('u_e').owned[GID] || [])) } }, id));
  wallet.grant('u_e', GID, 'rpg'); wallet.grant('u_e', GID, 'flamer');
  const plain = JSON.stringify(gunSig());
  on('2026-12-18');
  for (const n of [1, 3, 5]) advent.open('u_e', n);
  ok(JSON.stringify(gunSig()) === plain && !JSON.stringify(wallet.entry('u_e').owned).match(/skin|candy|present|frost/) && !wallet.entry('u_e').attachments, 'all three skins on: the guns\' numbers, owned items and parts are exactly as before');

  // ---------------------------------------------------------- two linked servers
  const merge = Advent.mergeAdvent;
  const rec = (at, n, extra) => ({ at, n, ...extra });
  const base = { money: 100, owned: { [GID]: [] } };
  const side = (advent_, money, owned = [], skins) => ({ money, owned: { [GID]: owned }, advent: advent_, ...(skins ? { skins } : {}) });
  {
    const L = side({ 2026: { 2: rec(1, 'aa', { kind: 'money', amount: 250 }) } }, 350);
    const R = side({ 2026: { 2: rec(2, 'bb', { kind: 'money', amount: 250 }) } }, 350);
    const out = merge(base, L, R, { money: 600, owned: { [GID]: [] } }); // (600: what adding up both gives)
    ok(out.money === 350 && out.advent[2026][2].n === 'aa', 'same money door on both servers while apart: paid once');
    const out2 = merge(base, R, L, { money: 600, owned: { [GID]: [] } });
    ok(out2.money === 350 && out2.advent[2026][2].n === 'aa', '…whichever side merges');
    const synced = merge(out, out, copy(out), copy(out));
    ok(synced.money === 350, '…and merging again takes nothing more off');
  }
  {
    const L = side({ 2026: { 2: rec(1, 'aa', { kind: 'money', amount: 250 }) } }, 350);
    const R = side({ 2026: { 6: rec(2, 'bb', { kind: 'money', amount: 600 }) } }, 700);
    const out = merge(base, L, R, { money: 950, owned: { [GID]: [] } });
    ok(out.money === 950 && Object.keys(out.advent[2026]).join() === '2,6', 'different doors: both kept, both paid');
  }
  {
    const L = side({ 2026: { 4: rec(1, 'aa', { kind: 'upgrade', node: 'x' }) } }, 100, ['x']);
    const R = side({ 2026: { 4: rec(2, 'bb', { kind: 'upgrade', node: 'y' }) } }, 100, ['y']);
    const out = merge(base, L, R, { money: 100, owned: { [GID]: ['x', 'y'] } });
    ok(out.owned[GID].join() === 'x', 'same upgrade door, different nodes: one node');
  }
  {
    // (one server had already synced door 2 into the base: the other's copy of that same opening is no double)
    const d = rec(1, 'aa', { kind: 'money', amount: 250 });
    const B = { money: 350, owned: { [GID]: [] }, advent: { 2026: { 2: d } } };
    const out = merge(B, side({ 2026: { 2: d } }, 350), side({ 2026: { 2: d } }, 350), { money: 350, owned: { [GID]: [] } });
    ok(out.money === 350, 'the same opening seen on both: untouched');
  }
  {
    const skin = (on_, at) => ({ [GID]: { carbine: { id: 'candy', on: on_, at } } });
    const L = side({}, 100, [], skin(false, 5)); const R = side({}, 100, [], { [GID]: { ...skin(true, 3)[GID], rpg: { id: 'present', on: true, at: 1 } } });
    const out = merge(base, L, R, { money: 100, owned: { [GID]: [] } });
    ok(out.skins[GID].carbine.on === false && out.skins[GID].rpg.on, 'skins: either server\'s are kept; on or off is the latest change');
  }
  // the sync's own merge, if it's here (the cloud-linked accounts' CloudMerge.js)
  const cm = path.join(__dirname, '..', 'server', 'core', 'CloudMerge.js');
  if (fs.existsSync(cm)) {
    const CM = require(cm);
    const entry = (advent_, money, extra = {}) => ({ money, owned: { [GID]: [] }, equip: {}, name: 'p', since: 1, ...(advent_ ? { advent: advent_ } : {}), ...extra });
    const B = entry(null, 100);
    const L = entry({ 2026: { 2: rec(1, 'aa', { kind: 'money', amount: 250 }), 6: rec(3, 'cc', { kind: 'money', amount: 600 }) } }, 950);
    const R = entry({ 2026: { 2: rec(2, 'bb', { kind: 'money', amount: 250 }), 8: rec(4, 'dd', { kind: 'money', amount: 1000 }) } }, 1350, { skins: { [GID]: { rpg: { id: 'present', on: true, at: 2 } } } });
    const whole = (w) => ({ account: { username: 'p', key: 'p', created: 1 }, wallet: w, stats: {}, parkour: null });
    let out = null; let err = '';
    try { out = CM.merge(whole(B), whole(L), whole(R), { mode: () => 'add' }).wallet; } catch (e) { err = e.message; }
    ok(out && out.money === 1950 && Object.keys(out.advent[2026]).sort().join() === '2,6,8' && out.skins[GID].rpg.on, `CloudMerge.js: doors are a union and the shared one pays once ($100 + 250 + 600 + 1000 = ${out ? `$${out.money}` : err})`);
  } else console.log('·  (no CloudMerge.js here: the sync\'s merge wasn\'t checked)');
  wallet.saveNow();
}

async function overSockets() {
  const { io } = require('socket.io-client');
  const PORT = Number(process.env.TEST_PORT) || 3152;
  const URL = `http://localhost:${PORT}`;
  const out = fs.openSync(F('server.log'), 'w');
  const server = spawn(process.execPath, ['server/index.js'], {
    cwd: path.join(__dirname, '..'),
    stdio: ['ignore', out, out],
    env: { ...process.env, ...FILES, PORT: String(PORT), STAFF_KEY: 't-test', BULLIS_MDNS: '0', BULLIS_PORT80: '0', BULLIS_TUNNEL: '0', GOOGLE_CLIENT_ID: '', BULLIS_COUNTDOWN_MS: '0', BULLIS_ADVENT_DATE: '2026-12-16' },
  });
  const sockets = [];
  try {
    let up = false;
    for (let i = 0; i < 100 && !up; i++) { try { up = (await fetch(`${URL}/api/health`)).ok; } catch { await sleep(100); } }
    ok(up, `test server up on ${PORT}`);
    const client = async (name, { id = `advtest_${name}_${Date.now()}`, account = null } = {}) => {
      const socket = io(URL, { transports: ['websocket'], forceNew: true });
      sockets.push(socket);
      const c = { socket, id, events: [], states: [], pushes: [] };
      c.req = (ev, d, ms = 8000) => new Promise((res) => socket.timeout(ms).emit(ev, d, (e, r) => res(e ? { ok: false, error: String(e) } : r)));
      socket.on('game:state', (s) => { c.state = s; });
      socket.on('game:event', (e) => c.events.push(e));
      socket.on('advent', (s) => c.pushes.push(s));
      await new Promise((r) => socket.on('server:hello', r));
      if (account) await c.req('auth:resume', { account });
      c.hello = await c.req('profile:set', { id, name, avatar: '🦊', color: '#ff5d5d' });
      return c;
    };
    const guest = await client('Guest');
    let r = await guest.req('advent:get');
    ok(r.ok && r.open && r.account === null && r.waiting === 0, 'a guest can look');
    r = await guest.req('advent:open', { door: 1 });
    ok(!r.ok && r.guest && /sign in/i.test(r.error), `a guest can't open: "${r.error}"`);

    const a = await client('Pat');
    const made = await a.req('account:create', { username: 'Advent Pat', password: 'hunter22' });
    ok(made.ok, 'throwaway account made on the test server');
    await a.req('auth:resume', { account: made.token });
    a.hello = await a.req('profile:set', { id: a.id, name: 'x', avatar: '🦊', color: '#ff5d5d' });
    const money0 = a.hello.wallet.money;
    const b = await client('PatTab2', { id: a.id, account: made.token });
    ok(b.hello.account && b.hello.account.name === 'Advent Pat', 'a second tab on the same account');
    const both = await Promise.all([a.req('advent:open', { door: 2 }), b.req('advent:open', { door: 2 }), a.req('advent:open', { door: 2 })]);
    await sleep(200);
    const w = await a.req('advent:get');
    const view = (await a.req('profile:set', { id: a.id, name: 'x', avatar: '🦊', color: '#ff5d5d' })).wallet;
    ok(both.every((x) => x.ok) && both.filter((x) => !x.already).length === 1 && view.money === money0 + 250, `two tabs and a double click at once: paid once ($${view.money - money0})`);
    ok(a.pushes.length >= 1 && b.pushes.length >= 1 && w.doors[1].status === 'opened', 'both tabs hear about it');
    r = await a.req('advent:open', { door: 4 });
    ok(!r.ok && /December 17/.test(r.error), 'a future door is refused');
    a.socket.disconnect(); b.socket.disconnect();
    const again = await client('PatBack', { id: a.id, account: made.token });
    r = await again.req('advent:open', { door: 2 });
    ok(r.ok && r.already && r.gift.amount === 250 && again.hello.wallet.money === money0 + 250, 'after a reconnect: still opened, not paid again');
    r = await again.req('advent:open', { door: 1 });
    ok(r.ok && r.gift.kind === 'skin' && r.gift.gun === 'carbine' && r.gift.hasGun, 'door 1, late: the Candy Cane carbine skin');
    r = await again.req('wallet:gunsmith', { gameId: GID, action: 'skin', gun: 'carbine', part: 'off' });
    ok(r.ok && r.wallet.skins[GID].carbine.on === false, 'taken off over the socket');
    r = await again.req('wallet:gunsmith', { gameId: GID, action: 'skin', gun: 'carbine', part: 'on' });
    ok(r.ok && r.wallet.skins[GID].carbine.on === true, 'and put on');

    // in a round
    const room = await again.req('room:create', { gameId: GID, name: 'advent test', isPublic: false });
    ok(room.ok, 'a room');
    again.socket.emit('room:start');
    for (let i = 0; i < 100 && !again.state; i++) await sleep(100);
    const me = again.hello.profile.id;
    ok(again.state && again.state.me && again.state.me.gun === 'carbine' && JSON.stringify(again.state.me.sk) === '["carbine"]', `in the round: mine.sk = ${JSON.stringify(again.state && again.state.me && again.state.me.sk)}`);
    ok(again.state.hiders[me] && again.state.hiders[me].sk === 1, 'the snapshot entry everyone gets has sk');
    await sleep(600);
    again.socket.emit('game:action', { type: 'shoot', payload: { d: [1, 0, 0] } });
    for (let i = 0; i < 40 && !again.events.some((e) => e.type === 'shot'); i++) await sleep(100);
    const shot = again.events.find((e) => e.type === 'shot');
    const p = shot && (shot.payload || shot.p || shot);
    ok(p && p.sk === 1, `the shot event has sk (${shot ? 'seen' : 'no shot event'})`);
    again.events.length = 0;
    await again.req('wallet:gunsmith', { gameId: GID, action: 'skin', gun: 'carbine', part: 'off' });
    for (let i = 0; i < 30 && !again.events.some((e) => e.type === 'mine'); i++) await sleep(100);
    const mine = again.events.filter((e) => e.type === 'mine').pop();
    const mp = mine && (mine.payload || mine.p || mine);
    ok(mp && Array.isArray(mp.sk) && mp.sk.length === 0, 'taken off mid-round: your view is told');
  } finally {
    for (const s of sockets) s.disconnect();
    server.kill();
  }
  const log = fs.readFileSync(F('server.log'), 'utf8');
  ok(!/TypeError|ReferenceError|Unhandled/.test(log), `no errors in the server's log (${F('server.log')})`);
}

(async () => {
  await inProcess();
  await overSockets();
  console.log(`\n${fails ? `❌ ${fails} failed, ` : ''}${passes} passed.  (temp files: ${TMP})`);
  process.exit(fails ? 1 : 0);
})().catch((err) => { console.error(err); process.exit(1); });
