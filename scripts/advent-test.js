#!/usr/bin/env node
'use strict';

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
  BULLIS_SECRET_FILE: F('secret.key'), BULLIS_STAFF_KEY_FILE: F('staff-key.txt'),
};
Object.assign(process.env, FILES); // (before anything that reads them at require time)
// (Verity's mind would read the real key files for these: made-up ones, pointed nowhere)
Object.assign(process.env, { ANTHROPIC_API_KEY: 'test-none', OPENAI_API_KEY: 'test-none', VERITY_API_URL: 'http://127.0.0.1:9' });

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
  ok(st.open && st.waiting === 1 && st.doors.map((d) => d.status).join() === ['ready', ...Array(11).fill('locked')].join(), 'December 14: only door 1; door 12 (the Snowball) locked till Christmas Day');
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
  ok(!a1.already && a2.already && a1.gift.kind === 'wear' && a1.gift.item === 'antlers' && a2.gift.item === 'antlers' && a1.gift.on && bal('u_a') === m0, 'door 2 gives the reindeer antlers, put on, no money, asked twice');
  const at2 = advent.skinOf('u_a', 'antlers').at;
  advent.open('u_a', 2);
  ok(advent.skinOf('u_a', 'antlers').at === at2 && Object.keys(wallet.entry('u_a').skins[GID]).join() === 'antlers', '…and one pair of them');

  // ---------------------------------------------------------- catching up, door 12, next year
  on('2026-12-25');
  st = advent.state('u_a', 'a');
  ok(st.waiting === 11 && st.doors[11].status === 'ready', 'December 25: the ten missed doors all wait, and door 12');
  const snow = advent.open('u_a', 12).gift;
  ok(snow.kind === 'ability' && snow.item === 'snowball' && snow.total === 15 && wallet.entry('u_a').owned[GID].includes('snowball') && !wallet.entry('u_a').snowballs, 'door 12: the Snowball ability (15 a round, no count kept in the wallet)');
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
  ok(ups.length === 2, 'doors 7 and 9 gave upgrades to a new account');
  ok(got.some(([n, x]) => n === 4 && x.kind === 'wear' && x.item === 'elf' && x.on), 'door 4 gave the elf outfit, put on');
  for (const [n, x] of ups) {
    const node = TR.NODE[x.node];
    const owned = new Set(wallet.entry('u_a').owned[GID]);
    ok(node && !node.staffOnly && node.price > 0 && owned.has(x.node) && node.parents.every((p) => owned.has(p) || TR.isFree(p)), `door ${n}: ${x.name} ($${x.price}), in the tree, its prerequisites theirs`);
  }
  ok(new Set(ups.map(([, x]) => x.node)).size === 2, 'two different upgrades');
  on('2026-12-25');
  const first = advent.pickNode('u_b', 2026, 4, 450);
  ok(first === advent.pickNode('u_b', 2026, 4, 450), 'the same player and door pick the same node (two linked servers agree)');
  wallet.grant('u_b', GID, first);
  const second = advent.pickNode('u_b', 2026, 4, 450);
  ok(second && second !== first, 'one they own already: a different one');
  for (const n of TR.NODES) if (!n.staffOnly && n.price > 0) wallet.grant('u_c', GID, n.id);
  const m2 = bal('u_c');
  const none = advent.open('u_c', 7).gift;
  ok(none.kind === 'money' && none.instead === 'upgrade' && none.amount === 900 && bal('u_c') === m2 + 900, 'nothing left to give: $900 instead');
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
  {
    const has = (on_, at) => ({ [GID]: { antlers: { id: 'antlers', on: on_, at } } });
    const wear = (at, n) => rec(at, n, { kind: 'wear', item: 'antlers' });
    const cash = (at, n) => rec(at, n, { kind: 'money', amount: 250 });
    let out = merge(base, side({ 2026: { 2: wear(1, 'aa') } }, 100, [], has(true, 1)), side({ 2026: { 2: wear(2, 'bb') } }, 100, [], has(false, 3)), { money: 100, owned: { [GID]: [] } });
    ok(out.money === 100 && out.advent[2026][2].n === 'aa' && Object.keys(out.skins[GID]).join() === 'antlers' && out.skins[GID].antlers.on === false, 'antlers claimed on two servers: one pair, on or off is the latest change');
    out = merge(base, side({ 2026: { 2: wear(1, 'aa') } }, 100, [], has(true, 1)), side({ 2026: { 2: cash(2, 'bb') } }, 350), { money: 350, owned: { [GID]: [] } });
    ok(out.money === 100 && out.advent[2026][2].kind === 'wear' && out.skins[GID].antlers, 'antlers first, money on the other server: the antlers count, the money comes off');
    out = merge(base, side({ 2026: { 2: wear(2, 'aa') } }, 100, [], has(true, 2)), side({ 2026: { 2: cash(1, 'bb') } }, 350), { money: 350, owned: { [GID]: [] } });
    ok(out.money === 350 && out.advent[2026][2].kind === 'money' && !(out.skins[GID] || {}).antlers, 'money first, antlers on the other server: the money counts, no antlers');
    const B = { money: 100, owned: { [GID]: [] }, skins: has(true, 1) };
    out = merge(B, side({ 2027: { 2: cash(1, 'aa') } }, 350, [], has(true, 1)), side({ 2027: { 2: wear(2, 'bb') } }, 100, [], has(true, 1)), { money: 350, owned: { [GID]: [] } });
    ok(out.skins[GID].antlers, 'antlers already theirs are never taken away by a merge');
  }

  on('2027-12-17');
  wallet.entry('u_w');
  for (const [door, item] of [[2, 'antlers'], [4, 'elf']]) {
    wallet.entry('u_w').skins = { ...wallet.entry('u_w').skins, [GID]: { ...((wallet.entry('u_w').skins || {})[GID]), [item]: { id: item, on: false, at: 1 } } };
    const m = bal('u_w');
    const got_ = advent.open('u_w', door).gift;
    const amount = door === 2 ? 250 : 750;
    ok(got_.kind === 'money' && got_.instead === 'wear' && got_.amount === amount && bal('u_w') === m + amount && advent.open('u_w', door).already && bal('u_w') === m + amount && !advent.skinOf('u_w', item).on, `already theirs: door ${door} gives $${amount} once, and leaves it as they had it`);
  }

  on('2026-12-18');
  const numbers = () => JSON.stringify([gunSig(), wallet.entry('u_e').owned, wallet.entry('u_e').equip, wallet.entry('u_e').attachments || null]);
  const before_ = numbers();
  const money_ = bal('u_e');
  advent.open('u_e', 2); advent.open('u_e', 4);
  ok(numbers() === before_ && bal('u_e') === money_, 'antlers and elf outfit on: guns, owned items, equipment, parts and money are exactly as before');
  const person = { room: { manager: { wallet } }, player: () => ({ isBot: false }), wearing: SkinsMixin.wearing, skinned: SkinsMixin.skinned, skinGuns: SkinsMixin.skinGuns };
  const bot = { ...person, player: () => ({ isBot: true }) };
  ok(person.wearing('u_e', 'antlers') && person.wearing('u_e', 'elf') && !bot.wearing('u_e', 'elf') && !person.wearing('u_new', 'elf'), 'people who have them wear them; bots and everyone else don\'t');
  ok(!person.skinGuns({ id: 'u_e', gun: 'carbine' }).some((k) => k === 'antlers' || k === 'elf'), 'they\'re never listed as gun skins');

  const him = { i: 0, id: 'u_e', type: 'falsity', x: 1, z: 2, yaw: 0, pitch: 0, state: 'hunt', f: 0, form: 'big', bot: false, stepAt: 0 };
  const snapper = { ...person, maxHp: 100, sizeOf: () => 1, limbSnap: () => null, hidden: RFV.prototype.hidden };
  const plainSnap = RFV.prototype.verSnap.call({ ...snapper, wearing: () => false }, him);
  const worn = RFV.prototype.verSnap.call(snapper, him);
  const { xa, ...rest } = worn;
  ok(xa === 1 && !('xa' in plainSnap) && JSON.stringify(rest) === JSON.stringify(plainSnap), 'Verity\'s snapshot: only the antlers flag is added');
  const disguised = { ...him, disguise: { as: 'u_w', until: Date.now() + 5000 } };
  ok(!('xa' in RFV.prototype.verSnap.call(snapper, disguised, false)), 'a disguised Falsity: hiders are told nothing of the antlers');
  toggleSkin('elf', true, { wallet, playerId: 'u_w' });
  const target = { id: 'u_w', gun: 'carbine', status: 'alive', p: [0, 0, 0], r: [0, 0], f: 0 };
  const round = { ...person, hiders: new Map([['u_w', target]]), vs: [disguised], lightAt: () => 1, gunFor: () => ({}), gearFlags: () => 0, objs: new Map() };
  const snap = RFV.prototype.hiderSnap.call(round, false);
  ok(snap.u_w.el === 1 && snap['~0'].el === 1 && !JSON.stringify(snap).includes('antlers') && !('xa' in snap['~0']), 'his disguise wears the elf outfit of whoever he looks like, and no antlers');
  toggleSkin('elf', false, { wallet, playerId: 'u_w' });
  const off = RFV.prototype.hiderSnap.call(round, false);
  ok(!off.u_w.el && !off['~0'].el, '…and none when they take it off');
  ok(RFV.onGunsmith('skin', { gun: 'elf', part: 'on' }, { wallet, playerId: 'u_w', staff: false, game: null }).ok && advent.skinOf('u_w', 'elf').on && !RFV.onGunsmith('skin', { gun: 'antlers', part: 'on' }, { wallet, playerId: 'u_new', staff: false, game: null }).ok, 'put on and off through the same button as gun skins; not one they haven\'t got');
  ok(wallet.view('u_w', false).skins[GID].elf.on, 'the wallet view carries them');

  const cm = path.join(__dirname, '..', 'server', 'core', 'CloudMerge.js');
  if (fs.existsSync(cm)) {
    const CM = require(cm);
    const entry = (advent_, money, extra = {}) => ({ money, owned: { [GID]: [] }, equip: {}, name: 'p', since: 1, ...(advent_ ? { advent: advent_ } : {}), ...extra });
    const B = entry(null, 100);
    const L = entry({ 2026: { 2: rec(1, 'aa', { kind: 'money', amount: 250 }), 6: rec(3, 'cc', { kind: 'money', amount: 600 }) } }, 950);
    const R = entry({ 2026: { 2: rec(2, 'bb', { kind: 'money', amount: 250 }), 4: rec(5, 'ee', { kind: 'wear', item: 'elf' }), 8: rec(4, 'dd', { kind: 'money', amount: 1000 }) } }, 1350, { skins: { [GID]: { rpg: { id: 'present', on: true, at: 2 }, elf: { id: 'elf', on: false, at: 6 } } } });
    const whole = (w) => ({ account: { username: 'p', key: 'p', created: 1 }, wallet: w, stats: {}, parkour: null });
    let out = null; let err = '';
    try { out = CM.merge(whole(B), whole(L), whole(R), { mode: () => 'add' }).wallet; } catch (e) { err = e.message; }
    ok(out && out.money === 1950 && Object.keys(out.advent[2026]).sort().join() === '2,4,6,8' && out.skins[GID].rpg.on && out.skins[GID].elf.on === false, `CloudMerge.js: doors are a union and the shared one pays once ($100 + 250 + 600 + 1000 = ${out ? `$${out.money}` : err})`);
  } else console.log('·  (no CloudMerge.js here: the sync\'s merge wasn\'t checked)');
  wallet.saveNow();
}

async function overSockets() {
  const { io } = require('socket.io-client');
  const PORT = Number(process.env.TEST_PORT) || 3152;
  const URL = `http://localhost:${PORT}`;
  const out = fs.openSync(F('server.log'), 'w');
  const server = spawn(process.execPath, ['server/index.js'], {
    cwd: require('./test-site')(),
    stdio: ['ignore', out, out],
    env: { ...process.env, ...FILES, PORT: String(PORT), STAFF_KEY: 't-test', BULLIS_MDNS: '0', BULLIS_PORT80: '0', BULLIS_TUNNEL: '0', GOOGLE_CLIENT_ID: '', BULLIS_COUNTDOWN_MS: '0', BULLIS_ADVENT_DATE: '2026-12-17' },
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
    ok(both.every((x) => x.ok && x.gift.item === 'antlers') && both.filter((x) => !x.already).length === 1 && view.money === money0 && Object.keys(view.skins[GID]).join() === 'antlers', 'two tabs and a double click at once: the antlers once');
    ok(a.pushes.length >= 1 && b.pushes.length >= 1 && w.doors[1].status === 'opened', 'both tabs hear about it');
    r = await a.req('advent:open', { door: 5 });
    ok(!r.ok && /December 18/.test(r.error), 'a future door is refused');
    a.socket.disconnect(); b.socket.disconnect();
    const again = await client('PatBack', { id: a.id, account: made.token });
    r = await again.req('advent:open', { door: 2 });
    ok(r.ok && r.already && r.gift.item === 'antlers' && again.hello.wallet.money === money0, 'after a reconnect: still opened, the same gift');
    r = await again.req('advent:open', { door: 4 });
    ok(r.ok && r.gift.kind === 'wear' && r.gift.item === 'elf' && r.gift.on, 'door 4: the elf outfit');
    r = await again.req('wallet:gunsmith', { gameId: GID, action: 'skin', gun: 'antlers', part: 'off' });
    ok(r.ok && r.wallet.skins[GID].antlers.on === false, 'antlers taken off over the socket');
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
    ok(again.state.me.el === 1 && again.state.hiders[me].el === 1, 'the elf outfit is on in the round, for them and everyone else');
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
    again.events.length = 0;
    await again.req('wallet:gunsmith', { gameId: GID, action: 'skin', gun: 'elf', part: 'off' });
    for (let i = 0; i < 30 && !again.events.some((e) => e.type === 'mine'); i++) await sleep(100);
    const bare = again.events.filter((e) => e.type === 'mine').pop();
    const bp = bare && (bare.payload || bare.p || bare);
    ok(bp && bp.el === 0, 'the elf outfit taken off mid-round: your view is told');
  } finally {
    for (const s of sockets) s.disconnect();
    server.kill();
  }
  const log = fs.readFileSync(F('server.log'), 'utf8');
  ok(!/TypeError|ReferenceError|Unhandled/.test(log), `no errors in the server's log (${F('server.log')})`);
}

// ---------------------------------------------------------------- the browser's frame (core/advent.js)
/** Just enough of a page for core/advent.js, ui.js and net.js. */
function fakePage() {
  class Node_ {}
  class Text_ extends Node_ { constructor(t) { super(); this.textContent = String(t); this.parent = null; } remove() { detach(this); } }
  const detach = (c) => { if (c.parent) { c.parent.children = c.parent.children.filter((x) => x !== c); c.parent = null; } };
  class El extends Node_ {
    constructor(tag) { super(); Object.assign(this, { tag, children: [], attrs: {}, dataset: {}, listeners: {}, className: '', parent: null, hidden: false, inert: false, offsetParent: null }); this.style = { setProperty() {} }; }
    get classList() {
      const el = this; const list = () => el.className.split(' ').filter(Boolean);
      const api = {
        add: (...c) => { el.className = [...new Set([...list(), ...c])].join(' '); },
        remove: (...c) => { el.className = list().filter((x) => !c.includes(x)).join(' '); },
        toggle: (c, on = !list().includes(c)) => api[on ? 'add' : 'remove'](c),
      };
      return api;
    }
    append(...cs) { for (const c of cs) { detach(c); c.parent = this; this.children.push(c); } }
    prepend(...cs) { for (const c of cs.reverse()) { detach(c); c.parent = this; this.children.unshift(c); } }
    replaceChildren(...cs) { for (const c of [...this.children]) detach(c); this.append(...cs); }
    remove() { detach(this); }
    get firstChild() { return this.children[0] || null; }
    get isConnected() { return this === document.body || Boolean(this.parent && this.parent.isConnected); }
    get textContent() { return this.children.map((c) => c.textContent).join(''); }
    set textContent(t) { this.replaceChildren(new Text_(t)); }
    setAttribute(k, v) { this.attrs[k] = v; }
    addEventListener(t, fn) { (this.listeners[t] ||= []).push(fn); }
    click() { for (const fn of this.listeners.click || []) fn({}); }
    focus() {}
    closest() { return null; }
    getClientRects() { return []; }
    /** '.a', '.a.b' or a tag: all that the frame asks for. */
    all(sel) {
      const [tag, ...cls] = sel.split(':')[0].split('.');
      const out = [];
      for (const c of this.children) {
        if (!(c instanceof El)) continue;
        if ((!tag || c.tag === tag) && cls.every((k) => c.className.split(' ').includes(k))) out.push(c);
        out.push(...c.all(sel));
      }
      return out;
    }
    querySelector(sel) { return this.all(sel)[0] || null; }
    querySelectorAll(sel) { return this.all(sel); }
  }
  const body = new El('body');
  const keys = new Set();
  const server = { connected: true, answers: true, asked: 0, state: null };
  const handlers = {};
  const socket = {
    get connected() { return server.connected; },
    on(ev, fn) { (handlers[ev] ||= []).push(fn); }, off() {}, emit() {},
    timeout() { return { emit: (ev, _d, cb) => { if (ev === 'advent:get') server.asked++; setTimeout(() => (server.answers ? cb(null, ev === 'advent:get' ? server.state : {}) : cb(new Error('timeout'))), server.answers ? 5 : 40); } }; },
  };
  Object.assign(globalThis, {
    Node: Node_,
    io: () => socket,
    window: { addEventListener: (t, fn) => { if (t === 'keydown') keys.add(fn); }, removeEventListener: (t, fn) => { if (t === 'keydown') keys.delete(fn); } },
    document: {
      body, hidden: true, activeElement: null,
      createElement: (t) => new El(t), createTextNode: (t) => new Text_(t),
      querySelector: (sel) => (sel.startsWith('#modal-root') ? null : body.querySelector(sel)),
      querySelectorAll: (sel) => (sel.startsWith('#modal-root') ? [] : body.querySelectorAll(sel)),
      addEventListener() {},
    },
    location: { pathname: '/', reload() {} },
    localStorage: { map: new Map(), getItem(k) { return this.map.get(k) ?? null; }, setItem(k, v) { this.map.set(k, String(v)); } },
  });
  const key = (k) => { for (const fn of [...keys]) fn({ key: k, preventDefault() {}, stopPropagation() {} }); };
  return { body, server, key, keys };
}

async function frameChecks() {
  const { pathToFileURL } = require('url');
  const at = (f) => pathToFileURL(path.join(__dirname, '..', 'public', 'js', 'core', f)).href;
  const page = fakePage();
  const { body, server, key, keys } = page;
  const { store } = await import(at('net.js'));
  const state = { ok: true, open: true, account: 'Pat', date: '2026-12-16', waiting: 1, doors: [] };
  let n = 0;
  /** A fresh copy of core/advent.js, with its own way of loading the calendar. */
  const fresh = async (load, { identified = true } = {}) => {
    const m = await import(`${at('advent.js')}?case=${++n}`);
    store.state.account = { name: 'Pat' };
    server.connected = true; server.answers = true; server.asked = 0; server.state = state;
    m.initAdvent({ load, watchMs: 120 });
    if (identified) store.set({ identifiedAt: n });
    return m;
  };
  const overlay = () => body.querySelector('.advent');
  const said = () => (body.querySelector('.adv-wait') || { textContent: '' }).textContent;
  const press = (cls) => body.querySelector(cls).click();
  const calendar = (over = {}) => async () => ({ mountCalendar: (frame) => { const p = document.createElement('p'); p.className = 'mounted'; frame.box.replaceChildren(frame.closeBtn, p); }, ...over });
  const never = () => new Promise(() => {});
  const realWarn = console.warn; const realError = console.error;
  console.warn = () => {}; console.error = () => {};
  try {
    // by itself (first, while this is the only copy of the module with a timer going)
    let popped = 0;
    store.state.profile = { name: 'Pat' };
    await fresh(() => { popped++; return never(); });
    await sleep(30);
    document.hidden = false; await sleep(1400); document.hidden = true;
    ok(popped === 1 && !overlay(), 'the daily pop-up with a file that never arrives: nothing covers the page');

    let m = await fresh(never);
    m.openAdvent();
    ok(overlay() && /Unwrapping/.test(said()) && body.querySelector('.adv-x'), 'the frame is up at once: a loading line and a ✕, before anything has answered');
    m.openAdvent();
    ok(body.querySelectorAll('.advent').length === 1, 'asked twice: one frame');
    press('.adv-x');
    ok(!overlay() && !keys.size, '✕ while loading closes it (and lets go of the keys)');
    m.openAdvent(); key('Escape');
    ok(!overlay() && !keys.size, 'Escape while loading closes it');

    m.openAdvent();
    await sleep(200);
    ok(overlay() && /too long/.test(said()) && body.querySelector('.adv-retry'), 'the calendar\'s file never arrives: "taking too long", with Try again');
    press('.adv-x');

    let tries = 0;
    m = await fresh(() => (++tries === 1 ? never() : calendar()()));
    m.openAdvent(); await sleep(200); press('.adv-retry'); await sleep(60);
    ok(tries === 2 && body.querySelector('.mounted') && !said(), 'Try again loads it afresh, and it opens');
    press('.adv-x');

    tries = 0;
    m = await fresh(() => (++tries === 1 ? Promise.reject(new Error('503')) : calendar()()));
    m.openAdvent(); await sleep(60);
    ok(/couldn't open/.test(said()), 'the file fails to load: said so');
    press('.adv-retry'); await sleep(60);
    ok(body.querySelector('.mounted'), '…and Try again works');
    press('.adv-x');

    m = await fresh(() => sleep(250).then(calendar()));
    m.openAdvent(); await sleep(400);
    ok(body.querySelector('.mounted') && !said(), 'merely slow: it still opens when it arrives');
    press('.adv-x');

    m = await fresh(calendar());
    server.answers = false;
    m.openAdvent(); await sleep(200);
    ok(/did not respond/.test(said()) && body.querySelector('.adv-retry'), 'the server never answers: said so, with Try again');
    server.answers = true; press('.adv-retry'); await sleep(60);
    ok(body.querySelector('.mounted'), '…and Try again opens it once it does');
    press('.adv-x');

    m = await fresh(calendar(), { identified: false });
    m.openAdvent(); await sleep(30);
    ok(server.asked === 0 && /Unwrapping/.test(said()), 'asked before sign-in has finished: nothing sent yet, still loading (not "closed")');
    store.set({ identifiedAt: ++n }); await sleep(60);
    ok(body.querySelector('.mounted'), '…and it opens when it has');
    press('.adv-x');

    m = await fresh(calendar());
    await sleep(30); server.asked = 0;
    await Promise.all([m.advent.refresh(), m.advent.refresh(), m.advent.refresh()]);
    ok(server.asked === 1, 'three asks at once: one request');
    server.connected = false; server.asked = 0;
    const off = await m.advent.refresh();
    ok(off.offline && server.asked === 0, 'disconnected: nothing is queued to be sent late');
    server.connected = true;

    m = await fresh(calendar({ mountCalendar: (frame) => { frame.hooks.dispose = () => { throw new Error('dispose'); }; const p = document.createElement('div'); p.className = 'adv-stage'; frame.root.append(p); throw new Error('boom'); } }));
    m.openAdvent(); await sleep(60);
    ok(/couldn't open/.test(said()) && body.querySelector('.adv-retry') && !body.querySelector('.adv-stage'), 'the calendar fails half-way through: no blank screen, its pieces cleared, Try again');
    press('.adv-x');
    ok(!overlay() && !keys.size, '…and it closes');

    m = await fresh(calendar({ mountCalendar: (frame) => { frame.hooks.dispose = () => { throw new Error('dispose'); }; frame.hooks.escape = () => { throw new Error('escape'); }; } }));
    m.openAdvent(); await sleep(60); key('Escape');
    ok(!overlay() && !keys.size, 'even if the calendar\'s own tidying throws, Escape still closes');

  } finally { console.warn = realWarn; console.error = realError; }
}

function fakeCloud(dir) {
  const http = require('http');
  const crypto = require('crypto');
  const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
  const db = { mode: 'ok', ms: 0, root: {} };
  const prune = (v) => { if (v === null || typeof v !== 'object') return v; const o = {}; for (const [k, x] of Object.entries(v)) { const p = prune(x); if (p != null) o[k] = p; } return Object.keys(o).length ? o : null; };
  const tagOf = (v) => (v === null ? 'null_etag' : crypto.createHash('sha1').update(JSON.stringify(v)).digest('base64'));
  const get = (parts) => parts.reduce((o, k) => (o && typeof o === 'object' && k in o ? o[k] : null), db.root);
  const set = (parts, v) => { let o = db.root; for (const k of parts.slice(0, -1)) o = (o[k] && typeof o[k] === 'object' ? o[k] : (o[k] = {})); const q = prune(v); if (q === null) delete o[parts.at(-1)]; else o[parts.at(-1)] = q; db.root = prune(db.root) || {}; };
  const server = http.createServer((req, res) => {
    if (db.mode === 'offline') return req.socket.destroy();
    if (db.mode === 'hang') return undefined;
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => setTimeout(() => {
      const send = (status, value, headers = {}) => { res.writeHead(status, { 'content-type': 'application/json', ...headers }); res.end(JSON.stringify(value)); };
      const u = new globalThis.URL(req.url, 'http://x');
      if (u.pathname === '/token') return send(200, { access_token: 'test-token', expires_in: 3600 });
      const parts = u.pathname.slice(1, -5).split('/');
      const cur = get(parts);
      const tagged = req.headers['x-firebase-etag'] ? { etag: tagOf(cur) } : {};
      if (req.method === 'GET') return send(200, u.searchParams.get('shallow') && cur && typeof cur === 'object' ? Object.fromEntries(Object.keys(cur).map((k) => [k, true])) : cur, tagged);
      if (req.headers['if-match'] && req.headers['if-match'] !== tagOf(cur)) return send(412, cur, { etag: tagOf(cur) });
      if (req.method === 'DELETE') { set(parts, null); return send(200, null); }
      const value = JSON.parse(Buffer.concat(chunks).toString());
      set(parts, value);
      return send(200, value);
    }, db.mode === 'slow' ? db.ms : 0));
    return undefined;
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => {
    const url = `http://127.0.0.1:${server.address().port}`;
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'cloud.json'), JSON.stringify({ databaseURL: url }));
    fs.writeFileSync(path.join(dir, 'cloud-key.json'), JSON.stringify({ client_email: 'test@example.test', private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }), token_uri: `${url}/token` }));
    resolve({ db, config: path.join(dir, 'cloud.json'), close: () => { server.closeAllConnections(); server.close(); } });
  }));
}

async function withCloud() {
  const { io } = require('socket.io-client');
  const PORT = (Number(process.env.TEST_PORT) || 3152) + 1;
  const URL = `http://localhost:${PORT}`;
  const dir = F('cloud');
  const cloud = await fakeCloud(dir);
  const files = Object.fromEntries(Object.entries(FILES).map(([k, f]) => [k, path.join(dir, path.basename(f))]));
  const env = { ...process.env, ...files, BULLIS_CLOUD_FILE: cloud.config, BULLIS_CLOUD_TICK_MS: '300', BULLIS_CLOUD_PULL_MS: '900', PORT: String(PORT), STAFF_KEY: 't-test', BULLIS_MDNS: '0', BULLIS_PORT80: '0', BULLIS_TUNNEL: '0', GOOGLE_CLIENT_ID: '', BULLIS_ADVENT_DATE: '2026-12-25' };
  delete env.BULLIS_CLOUD_STATE_FILE;
  const log = fs.openSync(F('cloud-server.log'), 'w');
  const server = spawn(process.execPath, ['server/index.js'], { cwd: require('./test-site')(), stdio: ['ignore', log, log], env });
  const sockets = [];
  try {
    let up = false;
    for (let i = 0; i < 100 && !up; i++) { try { up = (await fetch(`${URL}/api/health`)).ok; } catch { await sleep(100); } }
    for (let i = 0; i < 50 && !/Cloud accounts: linked/.test(fs.readFileSync(F('cloud-server.log'), 'utf8')); i++) await sleep(100);
    ok(up && /linked \(127\.0\.0\.1:/.test(fs.readFileSync(F('cloud-server.log'), 'utf8')), 'a second server, linked to the fake database');
    const id = `advcloud_${Date.now()}`;
    const connect = async () => {
      const socket = io(URL, { transports: ['websocket'], forceNew: true });
      sockets.push(socket);
      const req = (ev, d, ms = 12000) => new Promise((res) => { const t = Date.now(); socket.timeout(ms).emit(ev, d, (e, r) => res({ ...(e ? { ok: false, lost: true } : r), took: Date.now() - t })); });
      await new Promise((r) => socket.on('server:hello', r));
      return { socket, req };
    };
    const profile = { id, name: 'Cloudy', avatar: '🦊', color: '#ff5d5d' };
    let c = await connect();
    await c.req('profile:set', profile);
    const made = await c.req('account:create', { username: 'Cloud Pat', password: 'hunter22' });
    await c.req('auth:resume', { account: made.token });
    const money0 = (await c.req('profile:set', profile)).wallet.money;
    let paid = 0;
    const MONEY = { 2: 0, 6: 600, 8: 1000, 10: 1500, 11: 2000 };
    for (const [mode, door, ms] of [['slow', 2, 1500], ['hang', 6, 0], ['offline', 8, 0]]) {
      Object.assign(cloud.db, { mode, ms });
      c.socket.disconnect(); c = await connect();
      const resumed = await c.req('auth:resume', { account: made.token });
      await c.req('profile:set', profile);
      const got = await c.req('advent:get');
      const opened = await c.req('advent:open', { door });
      paid += MONEY[door];
      ok(resumed.account && resumed.took < 3500 && got.ok && got.took < 500 && opened.ok && (door === 2 ? opened.gift.item === 'antlers' : opened.gift.amount === MONEY[door]) && opened.took < 500,
        `database ${mode}: signed in after ${resumed.took} ms (never more than a moment), the calendar in ${got.took} ms, door ${door} in ${opened.took} ms`);
    }
    Object.assign(cloud.db, { mode: 'slow', ms: 400 });
    await sleep(1200); // (a sync under way, with a claim landing in the middle of it)
    const during = await c.req('advent:open', { door: 10 });
    paid += MONEY[10];
    Object.assign(cloud.db, { mode: 'ok', ms: 0 });
    // (frozen: the claim goes out, nothing comes back, and it's asked again)
    if (process.platform !== 'win32') {
      server.kill('SIGSTOP');
      const lost = await c.req('advent:open', { door: 11 }, 800);
      server.kill('SIGCONT');
      const again = await c.req('advent:open', { door: 11 });
      paid += MONEY[11];
      ok(lost.lost && again.ok && again.already && again.gift.amount === 2000, 'a claim with no answer, asked again: already opened, the same gift');
    }
    await sleep(26_000); // (past the database's back-off, so what was opened while it was away syncs)
    const money = (await c.req('profile:set', profile)).wallet.money;
    const doc = Object.values((cloud.db.root.bullis || {}).accounts || {}).map((a) => JSON.parse(a.data)).find((d) => d.account.username === 'Cloud Pat');
    ok(during.ok && money === money0 + paid, `every door paid once, synced or not ($${money - money0} of $${paid})`);
    ok(doc && doc.wallet.skins[GID].antlers.on && doc.wallet.money === money && Object.keys(doc.wallet.advent['2026']).length === Object.keys(MONEY).filter((d) => process.platform !== 'win32' || d !== '11').length, '…and the database ends up with the same money and doors');
  } finally {
    for (const s of sockets) s.disconnect();
    server.kill('SIGCONT'); server.kill();
    cloud.close();
  }
  ok(!/TypeError|ReferenceError|Unhandled/.test(fs.readFileSync(F('cloud-server.log'), 'utf8')), 'no errors in its log');
}

(async () => {
  await inProcess();
  await overSockets();
  await withCloud();
  await frameChecks(); // (last: it stands in for the page, and leaves timers running)
  console.log(`\n${fails ? `❌ ${fails} failed, ` : ''}${passes} passed.  (temp files: ${TMP})`);
  process.exit(fails ? 1 : 0);
})().catch((err) => { console.error(err); process.exit(1); });
