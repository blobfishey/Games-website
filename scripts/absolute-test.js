#!/usr/bin/env node
'use strict';

/**
 * Staff "Absolute" test (server/core/RoomManager.js): everyone held in one room, and every way it ends.
 * Start a test server first, then: URL=http://localhost:3100 STAFF_KEY=<test key> node scripts/absolute-test.js
 * Takes ~35 s (the last check waits out the 30 s reconnect grace). Logs "Sam"/"Sky" lines in the staff log.
 */
const { io } = require('socket.io-client');
const URL = process.env.URL || 'http://localhost:3100';
const KEY = process.env.STAFF_KEY;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0;
const ok = (c, m) => { console.log(c ? '✅' : '❌', m); if (!c) fails++; };
const until = async (fn, ms = 4000) => { const e = Date.now() + ms; while (Date.now() < e && !fn()) await sleep(30); return fn(); };

async function client(name, { id, staff = false } = {}) {
  const socket = io(URL, { transports: ['websocket'], forceNew: true });
  const c = { name, socket, id: id || `abstest_${name}_${Date.now()}`, room: null, abs: [], toasts: [], kicked: null };
  c.req = (ev, d) => new Promise((res) => socket.timeout(5000).emit(ev, d, (err, r) => res(err ? { ok: false, error: String(err) } : r)));
  socket.on('room:state', (r) => { c.room = r; });
  // held players only ever get room:home { code }; staff get staff:hold { hold, reason }
  socket.on('room:home', (a) => c.abs.push({ absolute: a.code ? { code: a.code } : null }));
  socket.on('staff:hold', (a) => c.abs.push({ absolute: a.hold, reason: a.reason, staff: true }));
  socket.onAny((ev, d) => { if (!staff && (/absolute|🧲/i.test(JSON.stringify(d || {})) || ev === "staff:hold")) c.leak = `${ev} ${JSON.stringify(d)}`; });
  socket.on('room:chat', (m) => { if (/absolute|🧲/i.test(m.text || '')) c.leak = `chat: ${m.text}`; });
  socket.on('toast', (t) => c.toasts.push(t));
  socket.on('room:kicked', (k) => { c.kicked = k; });
  await new Promise((r) => socket.on('server:hello', r));
  if (staff) await c.req('auth:staffKey', { key: KEY });
  c.hello = await c.req('profile:set', { id: c.id, name, avatar: '🦊', color: '#ff5d5d' });
  return c;
}
const last = (c) => c.abs[c.abs.length - 1];

(async () => {
  const sam = await client('Sam', { staff: true });
  const sky = await client('Sky', { staff: true });
  const alice = await client('Alice');
  const bob = await client('Bob');

  const R = (await sam.req('room:create', { gameId: 'wordbomb', name: 'Hold room', isPublic: false })).code;
  const A = (await alice.req('room:create', { gameId: 'wordbomb', name: 'Alice room' })).code;
  ok(R && A, `rooms ${R} (Sam) and ${A} (Alice)`);
  // make R full and locked: Absolute must get people in anyway
  await sam.req('staff:room', { code: R, action: 'setMax', params: { value: 1 } });
  await sam.req('staff:room', { code: R, action: 'lock' });

  ok(!(await alice.req('staff:room', { code: R, action: 'absolute', params: { on: true } })).ok, 'non-staff cannot turn it on');
  const outside = await sam.req('staff:room', { code: A, action: 'absolute', params: { on: true } });
  ok(!outside.ok && /Join the room/.test(outside.error), 'staff must be inside the room to turn it on');

  const on = await sam.req('staff:room', { code: R, action: 'absolute', params: { on: true } });
  ok(on.ok, `turned on: ${on.message}`);
  await until(() => alice.abs.length && bob.abs.length);
  ok(last(alice).absolute && last(alice).absolute.code === R, 'Alice told her room is R (room:home)');
  ok(last(bob).absolute && last(bob).absolute.code === R, 'Bob (on the home page) told too');
  await until(() => sam.abs.length && sky.abs.length);
  ok(last(sam).staff && last(sam).absolute.by === 'Sam' && last(sky).staff, 'staff get staff:hold with who');

  // leaving / other rooms / new rooms are refused for held players
  const jA = await alice.req('room:join', { code: A });
  ok(!jA.ok && jA.home === R && !/absolute/i.test(jA.error), `Alice cannot rejoin her own room A ("${jA.error}")`);
  ok(!(await bob.req('room:create', { gameId: 'wordbomb' })).ok, 'Bob cannot create a room');
  const jR = await alice.req('room:join', { code: R });
  ok(jR.ok, 'Alice joins R even though it is full and locked');
  await until(() => alice.room && alice.room.code === R);
  ok(alice.room.code === R && !('absolute' in alice.room), 'R snapshot says nothing about it');
  ok(alice.room.maxPlayers >= 2, `cap grew to fit (${alice.room.maxPlayers})`);
  ok((await bob.req('room:join', { code: R })).ok, 'Bob joins R');

  // names: a held player can still change theirs (the room's ✏️ Name button sends this), and stays held
  const nm = await alice.req('profile:set', { id: alice.id, name: 'Alicia', avatar: '🦊', color: '#ff5d5d' });
  await until(() => alice.room && alice.room.players.some((p) => p.name === 'Alicia'));
  ok(nm.ok && nm.home === R && alice.room.code === R && alice.room.players.some((p) => p.name === 'Alicia'), 'a held player changes their name (still held, still in R)');
  await alice.req('profile:set', { id: alice.id, name: 'Alice', avatar: '🦊', color: '#ff5d5d' });
  // ...but a name staff gave them still wins
  await sam.req('staff:player', { playerId: bob.id, action: 'rename', params: { name: 'Bobby' } });
  const nb = await bob.req('profile:set', { id: bob.id, name: 'Rob', avatar: '🦊', color: '#ff5d5d' });
  await sleep(150);
  ok(nb.named && nb.profile.name === 'Bobby' && bob.room.players.some((p) => p.name === 'Bobby') && !bob.room.players.some((p) => p.name === 'Rob'), 'a staff-set name still wins while held');
  await sam.req('staff:player', { playerId: bob.id, action: 'unforce' });
  await bob.req('profile:set', { id: bob.id, name: 'Bob', avatar: '🦊', color: '#ff5d5d' });

  alice.socket.emit('room:leave');
  await sleep(200);
  const ov = await sam.req('staff:overview', {});
  const rr = ov.rooms.find((r) => r.code === R);
  ok(rr.players.some((p) => p.name === 'Alice'), 'room:leave does not take Alice out');
  ok(ov.absolute && ov.absolute.code === R && rr.absolute && rr.absolute.by === 'Sam', 'staff overview shows Absolute');
  ok(!ov.rooms.find((r) => r.code === A), 'Alice\'s old room A closed when she left it');

  // host kick refused
  sam.socket.emit('room:kick', alice.id);
  await sleep(200);
  ok(alice.kicked, 'a staff host can still kick');
  alice.kicked = null;
  await alice.req('room:join', { code: R });
  await sam.req('staff:room', { code: R, action: 'takeHost' });

  sam.socket.emit('room:transferHost', bob.id);
  await sleep(150);
  bob.socket.emit('room:kick', alice.id);
  await sleep(200);
  ok(!alice.kicked && bob.toasts.some((t) => /can't remove/.test(t.text)), 'a non-staff host cannot kick a held player');
  await sam.req('staff:room', { code: R, action: 'takeHost' });

  // staff (Sky) aren't held
  const S = await sky.req('room:create', { gameId: 'wordbomb', name: 'Sky room' });
  ok(S.ok, 'staff Sky can make and sit in another room');

  // mid-round: a newcomer joins as a spectator
  await sam.req('staff:room', { code: R, action: 'forceStart' });
  await until(() => sam.room && sam.room.status === 'playing');
  ok(sam.room.status === 'playing', 'round running in R');
  const carol = await client('Carol');
  ok(carol.hello.home === R && !('hold' in carol.hello), 'Carol (opens the site later) is told on hello');
  const jc = await carol.req('room:join', { code: R });
  await until(() => carol.room && carol.room.code === R);
  ok(jc.ok && !carol.room.participantIds.includes(carol.id), 'Carol joins mid-round as a spectator');

  // reconnect: Bob drops and comes back on a fresh socket
  bob.socket.disconnect();
  await sleep(200);
  const bob2 = await client('Bob', { id: bob.id });
  ok(bob2.hello.home === R, 'Bob on reconnect: still held');
  ok((await bob2.req('room:join', { code: R })).ok, 'Bob rejoins R');

  // two tabs: the old one gets the otherTab flag (the browser shows a screen instead of bouncing back)
  const bob3 = await client('Bob', { id: bob.id });
  await bob3.req('room:join', { code: R });
  await until(() => bob2.kicked);
  ok(bob2.kicked && bob2.kicked.otherTab, 'second tab: old tab told otherTab');

  // off frees everyone
  const off = await sky.req('staff:room', { code: R, action: 'absolute', params: { on: false } });
  ok(off.ok, `another staff turned it off: ${off.message}`);
  await until(() => last(alice).absolute === null);
  ok(last(alice).absolute === null && last(carol).absolute === null, 'everyone told it\'s off');
  alice.socket.emit('room:leave');
  await sleep(150);
  ok(!(await sam.req('staff:overview', {})).rooms.find((r) => r.code === R).players.some((p) => p.name === 'Alice'), 'Alice can leave now');

  // ends when the staff member leaves the room
  await sam.req('staff:room', { code: R, action: 'absolute', params: { on: true } });
  await until(() => last(alice).absolute);
  sam.socket.emit('room:leave');
  await until(() => last(alice).absolute === null);
  ok(last(alice).absolute === null && /left the room/.test(last(sky).reason || ''), `Sam left the room → off (${last(sky).reason})`);

  // ends when the room closes
  await sam.req('room:join', { code: R });
  await sam.req('staff:room', { code: R, action: 'absolute', params: { on: true } });
  await until(() => last(alice).absolute);
  await sky.req('staff:room', { code: R, action: 'close' });
  await until(() => last(alice).absolute === null);
  ok(last(alice).absolute === null && /room closed/.test(last(sky).reason || ''), `room closed → off (${last(sky).reason})`);

  // ends when the staff member leaves the site (after the 30 s reconnect grace)
  const R2 = (await sam.req('room:create', { gameId: 'wordbomb', name: 'Hold 2' })).code;
  await sam.req('staff:room', { code: R2, action: 'absolute', params: { on: true } });
  await until(() => last(alice).absolute && last(alice).absolute.code === R2);
  await alice.req('room:join', { code: R2 });
  sam.socket.disconnect();
  await sleep(3000);
  ok(last(alice).absolute && last(alice).absolute.code === R2, 'a quick drop (refresh) keeps it on');
  await until(() => last(alice).absolute === null, 35000);
  ok(last(alice).absolute === null && /left the site/.test(last(sky).reason || ''), `Sam left the site → off (${last(sky).reason})`);

  ok(![alice, bob, bob2, bob3, carol].some((c) => c.leak), `non-staff never hear of it${[alice, bob, bob2, bob3, carol].map((c) => c.leak).filter(Boolean).join(' | ')}`);
  for (const c of [sky, alice, bob3, carol]) c.socket.disconnect();
  console.log(fails ? `\n${fails} FAILED` : '\nall passed');
  process.exit(fails ? 1 : 0);
})();
