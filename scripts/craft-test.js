#!/usr/bin/env node
'use strict';

/**
 * Bullis Craft server test: ops, TNT chain, commands, staff actions, combat relays, redstone ids, saving/loading worlds.
 * Start a server first (URL / STAFF_KEY env to override), then: node scripts/craft-test.js
 */

const fs = require('fs');
const path = require('path');
const { io } = require('socket.io-client');

const URL = process.env.URL || 'http://localhost:3000';
const STAFF_KEY = (process.env.STAFF_KEY || fs.readFileSync(path.join(__dirname, '..', 'data', 'staff-key.txt'), 'utf8')).trim();
const SAVE = `craft-test-${Date.now()}`;
const SAVE_FILE = path.join(__dirname, '..', 'data', 'worlds', `${SAVE}.json`);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const assert = (cond, msg) => {
  if (!cond) { console.error('❌', msg); process.exit(1); }
  console.log('✅', msg);
};


/** Rounds start after a countdown (5 s by default; BULLIS_COUNTDOWN_MS on the server): wait it out. */
async function untilPlaying(c, ms = 10_000) {
  const end = Date.now() + ms;
  while (Date.now() < end && !(c.room && c.room.status === 'playing')) await new Promise((r) => setTimeout(r, 50));
}
async function client(name) {
  const socket = io(URL, { transports: ['websocket'], forceNew: true });
  const c = { socket, id: `crafttest_${name}_${Date.now()}`, room: null, state: null, events: [], chat: [] };
  c.req = (ev, d) => new Promise((res) => socket.timeout(5000).emit(ev, d, (err, r) => res(err ? { ok: false } : r)));
  c.act = (type, payload) => socket.emit('game:action', { type, payload });
  c.ev = (type) => c.events.filter((e) => e.type === type);
  socket.on('room:state', (r) => { c.room = r; });
  socket.on('game:state', (s) => { c.state = s; });
  socket.on('game:event', (e) => c.events.push(e));
  socket.on('room:chat', (m) => c.chat.push(m));
  await new Promise((r) => socket.on('server:hello', r));
  await c.req('profile:set', { id: c.id, name, avatar: '🦊', color: '#ff5d5d' });
  return c;
}

(async () => {
  const ann = await client('Ann');
  const ben = await client('Ben');
  const { code } = await ann.req('room:create', { gameId: 'blockcraft', name: 'Craft test', isPublic: false });
  ann.socket.emit('room:settings', { saveName: SAVE, seed: 'bullis', mode: 'survival', pvp: true });
  await sleep(200);
  ann.socket.emit('room:start');
  await untilPlaying(ann);
  await sleep(400);
  assert(ann.room.status === 'playing' && ann.state && ann.state.seed && ann.state.mode === 'survival', `round started (seed ${ann.state && ann.state.seed}, survival)`);

  // drop-in join mid-round
  await ben.req('room:join', { code });
  await sleep(300);
  assert(ann.room.participantIds.includes(ben.id) && ben.state && ben.state.isParticipant, 'late joiner drops straight into the world');
  assert(!ann.chat.some((m) => /spectating/.test(m.text || '')), 'no "spectating" note for drop-in games');

  // block ops reach everyone in order
  ann.act('set', { x: 10, y: 50, z: 10, id: 19 });
  ann.act('set', { x: 999, y: 50, z: 10, id: 19 }); // out of bounds → ignored
  ann.act('set', { x: 11, y: 50, z: 10, id: 999 }); // bad id → ignored
  await sleep(200);
  const ops = ben.ev('op');
  assert(ops.length === 1 && ops[0].payload.op.id === 19, 'valid edit relayed, invalid ones rejected');
  // redstone / piston / door block ids are valid; item ids and the unused gap aren't
  for (const id of [69, 88, 212, 233, 150, 95, 234]) ann.act('set', { x: 12, y: 50, z: 10, id });
  await sleep(200);
  const ids = ben.ev('op').slice(1).map((e) => e.payload.op.id);
  assert(ids.join() === '69,88,212,233', `redstone, piston and door blocks accepted; items/unused ids rejected (${ids.join()})`);

  // positions relay + pvp + /tp
  ann.act('move', { pos: [20, 60, 20], rot: [0, 0], flags: 0, held: 3, swing: 1 });
  ben.act('move', { pos: [21, 60, 20], rot: [0, 0], flags: 0, held: 0, swing: 0 });
  await sleep(300);
  assert(ben.ev('players').some((e) => e.payload[ann.id] && e.payload[ann.id].p[0] === 20), 'positions are relayed ~10×/s');
  ann.act('attack', { target: ben.id });
  await sleep(150);
  assert(ben.ev('damage').some((e) => e.payload.cause === 'player'), 'PvP hit lands when PvP is on');
  ann.act('attack', { target: ben.id, dmg: 9, knock: 1.6, crit: true });
  ann.act('attack', { target: ben.id, dmg: 500 });
  await sleep(150);
  const hits = ben.ev('damage').filter((e) => e.payload.cause === 'player').map((e) => e.payload);
  assert(hits[1] && hits[1].amount === 9 && hits[1].byName === 'Ann' && hits[2].amount === 15,
    `PvP damage comes from the weapon/charge (9) and is capped (500 → ${hits[2] && hits[2].amount})`);
  ann.act('attack', { target: ben.id, dmg: 8, ranged: true });
  await sleep(150);
  assert(ben.ev('damage').some((e) => e.payload.cause === 'bow' && e.payload.amount === 8), 'bow hits on players count as "shot by"');
  // armor, off-hand and combat poses are relayed with positions
  ann.act('move', { pos: [20, 60, 20], rot: [0, 0], flags: 32 | 64, held: 143, off: 145, armor: [154, 155, 999, 161], swing: 2 });
  await sleep(250);
  const me = ben.ev('players').map((e) => e.payload[ann.id]).filter(Boolean).pop();
  assert(me && me.f === 96 && me.h === 143 && me.o === 145 && me.a.join() === '154,155,0,161', 'armor, off-hand shield and blocking/bow poses relayed (bad ids dropped)');
  // arrows fly for everyone
  ann.act('arrow', { p: [20, 61.5, 20], v: [0, 2, -40] });
  ann.act('arrow', { p: [20, 61.5, 20], v: [0, 0, -999] });
  await sleep(150);
  assert(ben.ev('arrow').length === 1 && ben.ev('arrow')[0].payload.by === ann.id, "arrows are relayed so others see them (silly speeds aren't)");
  ben.act('died', { cause: 'player', byName: 'Ann' });
  await sleep(150);
  assert(ann.chat.some((m) => /Ben was slain by Ann/.test(m.text || '')), 'death message names the killer');
  ben.socket.emit('room:chat', '/tp ann');
  await sleep(200);
  assert(ben.ev('teleport').some((e) => e.payload.pos[0] === 20), '/tp moves you to another player');
  ben.socket.emit('room:chat', '/time night');
  await sleep(150);
  assert(/host/.test(ben.chat[ben.chat.length - 1].text), '/time is host-only');
  ann.socket.emit('room:chat', '/time midnight');
  await sleep(150);
  assert(ann.ev('time').some((e) => Math.abs(e.payload.fraction - 0.75) < 0.01), 'host /time midnight');
  ben.socket.emit('room:chat', '/gm creative');
  await sleep(150);
  assert(ben.ev('mode').some((e) => e.payload.mode === 'creative'), '/gamemode switches your mode');

  // TNT chain reaction
  ann.act('set', { x: 30, y: 40, z: 30, id: 28 });
  ann.act('set', { x: 32, y: 40, z: 30, id: 28 });
  await sleep(150);
  ann.act('ignite', { x: 30, y: 40, z: 30 });
  await sleep(4200);
  const booms = ann.ev('op').filter((e) => e.payload.op.t === 'boom');
  assert(booms.length === 2, `TNT exploded and chained (${booms.length} explosions)`);

  // staff actions
  const sky = await client('Sky');
  await sky.req('auth:staffKey', { key: STAFF_KEY });
  await sky.req('profile:set', { id: sky.id, name: 'Sky', avatar: '🦊', color: '#ff5d5d' });
  const st = await sky.req('staff:gameAction', { code, actionId: 'setTime', params: { time: 'noon' } });
  assert(st.ok, 'staff: set time to noon');
  const launch = await sky.req('staff:gameAction', { code, actionId: 'launch', params: { playerId: ben.id } });
  await sleep(150);
  assert(launch.ok && ben.ev('launch').length === 1, 'staff: launch a player into the sky');
  const ov = await sky.req('staff:overview', {});
  const r = ov.rooms.find((x) => x.code === code);
  assert(r && r.summary.some((l) => /Seed/.test(l)), `staff summary: ${r && r.summary.join(' · ')}`);

  // ---- world host: mobs, drops, mob attacks, creepers, flowing liquids, sleeping
  const host = ann.state.mobHost;
  assert(host === ann.id, 'room host is the world host (simulates mobs + liquids)');
  ann.act('visible', { visible: false });
  await sleep(150);
  assert(ben.ev('mobhost').some((e) => e.payload.id === ben.id), 'world host moves off a background tab (browsers pause those)');
  ann.act('visible', { visible: true });
  await sleep(150);
  assert(ann.ev('mobhost').slice(-1)[0].payload.id === ann.id, '...and back to the room host when it returns');
  ann.act('mobs', { list: [[42, 4, 20, 60, 22, 0, 0, 20]] });
  await sleep(150);
  assert(ben.ev('mobs').some((e) => e.payload.list[0][0] === 42), 'mob snapshot relayed to other players');
  ben.act('mobs', { list: [[99, 0, 1, 1, 1, 0, 0, 1]] });
  await sleep(150);
  assert(!ben.ev('mobs').some((e) => e.payload.list.some((m) => m[0] === 99)), 'only the world host can send mobs');
  ben.act('hitMob', { id: 42, dmg: 5, dir: [1, 0, 0] });
  await sleep(150);
  assert(ann.ev('mobHit').some((e) => e.payload.id === 42 && e.payload.by === ben.id), "other players' hits are forwarded to the world host");
  ann.act('give', { to: ben.id, items: [[137, 2], [164, 1]], pos: [20.5, 61, 22] });
  ann.act('mobAttack', { target: ben.id, amount: 3, dir: [0, 0.5, 1], cause: 'zombie' });
  await sleep(150);
  assert(ben.ev('give').some((e) => e.payload.items[0][0] === 137 && e.payload.items[1][0] === 164 && e.payload.pos[2] === 22),
    'mob drops reach the player who killed it (and land where the mob died)');
  assert(ben.ev('damage').some((e) => e.payload.cause === 'zombie'), 'zombie attacks reach their target');
  const boomsBefore = ann.ev('op').filter((e) => e.payload.op.t === 'boom').length;
  ann.act('explode', { x: 21, y: 60, z: 20, r: 3, cause: 'creeper' });
  await sleep(150);
  assert(ann.ev('op').filter((e) => e.payload.op.t === 'boom').length === boomsBefore + 1, 'creeper explosions go through the server');
  assert(ann.ev('damage').some((e) => e.payload.cause === 'creeper'), 'creeper blasts hurt nearby players as "creeper"');
  ann.act('mobs', { list: [[43, 8, 20, 60, 22, 0, 0, 16], [44, 9, 20, 60, 23, 0, 0, 8]] });
  await sleep(150);
  assert(ben.ev('mobs').some((e) => e.payload.list.length === 2 && e.payload.list[1][1] === 9), 'spiders and slimes are relayed');
  const opsBefore = ann.ev('op').length;
  ann.act('setMany', { list: [[60, 40, 60, 65], [61, 40, 60, 65], [999, 0, 0, 65]] });
  await sleep(150);
  assert(ann.ev('op').length === opsBefore + 2, 'batched liquid edits accepted (invalid one dropped)');
  ann.socket.emit('room:chat', '/time midnight');
  await sleep(150);
  ann.act('sleep', {});
  await sleep(200);
  assert(ann.ev('time').some((e) => e.payload.fraction < 0.05) && ann.chat.some((m) => /slept through the night/.test(m.text || '')),
    'half the players asleep (1 of 2) → skip to morning');
  ben.act('sleep', {});
  await sleep(150);
  assert(ben.ev('sleepFail').length === 1, "can't sleep during the day");

  // save → reload
  const edits = ann.ev('op').length;
  ann.socket.emit('room:stop');
  await sleep(400);
  assert(fs.existsSync(SAVE_FILE), 'world saved to data/worlds when the round ended');
  const saved = JSON.parse(fs.readFileSync(SAVE_FILE, 'utf8'));
  assert(saved.ops.length === edits, `saved ${saved.ops.length} edits`);
  ann.socket.emit('room:start');
  await untilPlaying(ann);
  await sleep(500);
  assert(ann.state.ops.length === edits && ann.chat.some((m) => /Loaded world/.test(m.text || '')), 'next round loads the saved world');

  ann.socket.emit('room:stop');
  await sleep(300);
  fs.rmSync(SAVE_FILE, { force: true });
  [ann, ben, sky].forEach((c) => c.socket.close());
  console.log('\n🎉 Bullis Craft tests passed');
  process.exit(0);
})();
