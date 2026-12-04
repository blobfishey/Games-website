#!/usr/bin/env node
'use strict';

/**
 * Granny server test: round start, doors/locks/lights, pages → exit, Granny freezing while watched,
 * getting up when nobody looks, catching, escaping, staff actions, "eyes off" not counting as watching, hiding.
 * Start a server first (URL / STAFF_KEY env to override), then: node scripts/granny-test.js
 */

const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');
const { io } = require('socket.io-client');

const URL = process.env.URL || 'http://localhost:3000';
const STAFF_KEY = (process.env.STAFF_KEY || fs.readFileSync(path.join(__dirname, '..', 'data', 'staff-key.txt'), 'utf8')).trim();

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const assert = (cond, msg) => {
  if (!cond) { console.error('❌', msg); process.exit(1); }
  console.log('✅', msg);
};
const waitFor = async (fn, ms = 4000) => {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (fn()) return true;
    await sleep(40);
  }
  return false;
};


/** Rounds start after a countdown (5 s by default; BULLIS_COUNTDOWN_MS on the server): wait it out. */
async function untilPlaying(c, ms = 10_000) {
  const end = Date.now() + ms;
  while (Date.now() < end && !(c.room && c.room.status === 'playing')) await new Promise((r) => setTimeout(r, 50));
}
async function client(name) {
  const socket = io(URL, { transports: ['websocket'], forceNew: true });
  const c = { socket, id: `grannytest_${name}_${Date.now()}`, room: null, state: null, events: [], chat: [] };
  c.req = (ev, d) => new Promise((res) => socket.timeout(5000).emit(ev, d, (err, r) => res(err ? { ok: false } : r)));
  c.act = (type, payload) => socket.emit('game:action', { type, payload });
  c.ev = (type) => c.events.filter((e) => e.type === type);
  c.last = (type) => c.ev(type).slice(-1)[0];
  socket.on('room:state', (r) => { c.room = r; });
  socket.on('game:state', (s) => { c.state = s; });
  socket.on('game:event', (e) => c.events.push(e));
  socket.on('room:chat', (m) => c.chat.push(m));
  await new Promise((r) => socket.on('server:hello', r));
  await c.req('profile:set', { id: c.id, name, avatar: '🦊', color: '#ff5d5d' });
  return c;
}

/** Stand at (x, z) on a floor, looking at a point (or the opposite way). */
function moveLooking(c, pos, at, flash = true, away = false) {
  const eye = [pos[0], pos[1] + 1.62, pos[2]];
  const d = [at[0] - eye[0], at[1] - eye[1], at[2] - eye[2]];
  const len = Math.hypot(...d);
  let yaw = Math.atan2(-d[0], -d[2]);
  let pitch = Math.asin(d[1] / len);
  if (away) { yaw += Math.PI; pitch = 0; }
  c.act('move', { p: pos, r: [yaw, pitch], f: flash ? 1 : 0 });
}

(async () => {
  const H = await import(pathToFileURL(path.join(__dirname, '..', 'public', 'games', 'granny', 'engine', 'house.js')).href);
  const ann = await client('Ann');
  const ben = await client('Ben');
  const sky = await client('Sky');
  await sky.req('auth:staffKey', { key: STAFF_KEY });
  await sky.req('profile:set', { id: sky.id, name: 'Sky', avatar: '🦊', color: '#ff5d5d' });
  const { code } = await ann.req('room:create', { gameId: 'granny', name: 'Granny test', isPublic: false });
  ann.socket.emit('room:settings', { pages: 2, wakeAfter: 3, nightLength: 10, difficulty: 'normal', outages: false });
  await sleep(200);
  ann.socket.emit('room:start');
  await untilPlaying(ann);
  await waitFor(() => ann.state && ann.state.items);
  const s = ann.state;
  // Granny stays put in bed while watched — even after she's due to wake
  const bedPts = H.grannyPoints({ ...s.granny, pose: 'bed' });
  const watchSpot = [15.0, H.UP, 4.0];
  moveLooking(ann, watchSpot, bedPts[1]);
  assert(ann.room.status === 'playing' && s.pagesTotal === 2, `round started (${s.pagesTotal} pages to find)`);
  const pages = s.items.filter((i) => i.kind === 'page');
  const batteries = s.items.filter((i) => i.kind === 'battery');
  assert(pages.length === 2 && batteries.length === 4, `2 pages and 4 batteries placed (${pages.map((p) => p.id).join(', ')})`);
  assert(new Set(pages.map((p) => H.SPAWNS[Number(p.id.slice(1))].room)).size === 2, 'pages are in different rooms');
  assert(s.granny.pose === 'bed' && !s.granny.awake, 'Granny starts in her bed');
  assert(s.doors.front === false && s.lights.hall === true, 'front door shut, hall light on');
  await sleep(3600);
  assert(ann.state.granny.pose === 'bed' && !ann.ev('awake').length, 'watched in her bed by flashlight: she stays put after her wake-up time');
  assert(ann.last('granny') && ann.last('granny').payload.frozen, 'server reports her as being watched');
  // look away → she gets up
  moveLooking(ann, watchSpot, bedPts[1], true, true);
  const woke = await waitFor(() => ann.ev('awake').length > 0, 3000);
  assert(woke, 'look away and she gets out of bed');
  // stare at her again: she freezes where she is
  await sleep(120);
  const v1 = ann.last('granny').payload;
  moveLooking(ann, watchSpot, [v1.x, v1.y + 1.3, v1.z]);
  await sleep(500);
  const vA = ann.last('granny').payload;
  await sleep(1000);
  const vB = ann.last('granny').payload;
  assert(vB.frozen && vA.x === vB.x && vA.z === vB.z, `stared at, she doesn't move (${vB.x}, ${vB.z})`);
  // flashlight off at a distance in the dark: she moves again
  const litNow = H.isLit([vB.x, vB.y + 1.05, vB.z], ann.state.lights, true);
  assert(true, `she's ${litNow ? 'next to a lamp (stays visible in its light)' : 'in the dark'}`);
  if (!litNow && Math.hypot(vB.x - watchSpot[0], vB.z - watchSpot[2]) > 2.6) {
    moveLooking(ann, watchSpot, [vB.x, vB.y + 1.3, vB.z], false);
    const moved = await waitFor(() => { const v = ann.last('granny').payload; return !v.frozen && (v.x !== vB.x || v.z !== vB.z); }, 2500);
    assert(moved, 'in the dark (no flashlight) she can move even while you face her');
  }
  const freeze = await sky.req('staff:gameAction', { code, actionId: 'freeze' });
  assert(freeze.ok && !ann.ev('caught').length, 'staff: freeze Granny (so we can test the house)');

  // late joiner = spectator
  await ben.req('room:join', { code });
  await waitFor(() => ben.state);
  assert(ben.state && ben.state.isParticipant === false, 'someone who joins mid-round watches instead');

  // doors: the front door is locked; inside doors open; too far away does nothing
  const start = [10.6, 0, 13.2];
  ann.act('move', { p: start, r: [Math.PI, 0], f: 1 });
  await sleep(100);
  ann.act('door', { id: 'front' });
  await sleep(150);
  assert(ann.ev('locked').some((e) => e.payload.id === 'front'), 'front door is locked until the pages are found');
  const kitchenWas = ann.state.doors.kitchen;
  ann.act('door', { id: 'kitchen' }); // from the front door: too far
  await sleep(150);
  assert(!ann.ev('door').some((e) => e.payload.id === 'kitchen'), "can't open a door from across the house");
  ann.act('move', { p: [11.2, 0, 2.5], r: [-Math.PI / 2, 0], f: 1 });
  await sleep(100);
  ann.act('door', { id: 'kitchen' });
  await sleep(150);
  assert(ann.last('door') && ann.last('door').payload.id === 'kitchen' && ann.last('door').payload.open === !kitchenWas, 'kitchen door opens/closes up close');
  ann.act('move', { p: [12.6, 0, 3.5], r: [0, 0], f: 1 });
  await sleep(100);
  const kitchenLight = ann.state.lights.kitchen;
  ann.act('light', { id: 'kitchen' });
  await sleep(150);
  assert(ann.ev('light').some((e) => e.payload.id === 'kitchen' && e.payload.on === !kitchenLight), 'light switch works when you stand at it');

  // pages → the front door unlocks
  for (const pg of pages) {
    ann.act('move', { p: [pg.x, H.LEVEL_Y[pg.l], pg.z], r: [0, -1], f: 1 });
    await sleep(80);
    ann.act('take', { id: pg.id });
    await sleep(150);
  }
  assert(ann.ev('taken').filter((e) => e.payload.kind === 'page').length === 2 && ann.ev('taken')[0].payload.text !== undefined, 'pages picked up (with their text)');
  assert(ann.ev('exit').length === 1 && ann.chat.some((m) => /front door clicks unlocked/.test(m.text || '')), 'all pages found → front door unlocks');

  // let her catch Ann: stand in the upstairs hall facing a wall
  await sky.req('staff:gameAction', { code, actionId: 'freeze' });
  ann.act('move', { p: [10.6, H.UP, 13.2], r: [Math.PI, 0], f: 0 }); // end of the upstairs hall, facing the window
  const caught = await waitFor(() => ann.ev('caught').length > 0, 15000);
  assert(caught, 'turned away in the dark: Granny catches you');
  await waitFor(() => ann.room.status === 'results', 6000);
  assert(ann.room.status === 'results' && ann.room.results.winnerIds.length === 0, `round over: "${ann.room.results.summary.title}"`);
  assert(/Caught at/.test(ann.room.results.ranking[0].detail), `results: ${ann.room.results.ranking[0].detail}`);

  // ---- round 2: escape through the front door (+ staff actions)
  ann.socket.emit('room:backToLobby');
  await sleep(300);
  ann.socket.emit('room:settings', { pages: 1, wakeAfter: 600 });
  await sleep(150);
  ann.events.length = 0;
  ann.state = null;
  ann.socket.emit('room:start');
  await untilPlaying(ann);
  await waitFor(() => ann.state && ann.state.items);
  assert(ann.room.participantIds.includes(ben.id), 'round 2: Ben plays too');
  const ov = await sky.req('staff:overview', {});
  const r = ov.rooms.find((x) => x.code === code);
  assert(r && r.summary.some((l) => /Pages 0\/1/.test(l)), `staff summary: ${r && r.summary.join(' · ')}`);
  const scare = await sky.req('staff:gameAction', { code, actionId: 'scare', params: { playerId: ben.id } });
  await sleep(150);
  assert(scare.ok && ben.ev('scare').length === 1, 'staff: jump scare a player');
  const cut = await sky.req('staff:gameAction', { code, actionId: 'outage' });
  await sleep(150);
  assert(cut.ok && ann.ev('power').some((e) => e.payload.on === false), 'staff: cut the power');
  ann.act('move', { p: [11.2, 0, 13.1], r: [0, 0], f: 1 });
  await sleep(80);
  ann.act('light', { id: 'hall' });
  await sleep(150);
  assert(ann.ev('nopower').length === 1, "light switches don't work in a power cut");
  await sky.req('staff:gameAction', { code, actionId: 'outage' });
  await sky.req('staff:gameAction', { code, actionId: 'freeze' });
  const pg = ann.state.items.find((i) => i.kind === 'page');
  ann.act('move', { p: [pg.x, H.LEVEL_Y[pg.l], pg.z], r: [0, -1], f: 1 });
  await sleep(80);
  ann.act('take', { id: pg.id });
  await sleep(150);
  ann.act('move', { p: [10.0, 0, 13.4], r: [Math.PI, 0], f: 1 });
  await sleep(80);
  ann.act('door', { id: 'front' });
  await sleep(150);
  assert(ann.state.doors.front === true || ann.ev('door').some((e) => e.payload.id === 'front' && e.payload.open), 'front door opens once unlocked');
  ann.act('move', { p: [10.0, 0, 14.6], r: [Math.PI, 0], f: 1 });
  await sleep(80);
  ann.act('escape', {});
  await sleep(150);
  assert(ann.ev('escaped').some((e) => e.payload.id === ann.id), 'Ann walks out the front door and escapes');
  assert(ann.room.status === 'playing', 'round continues while Ben is still inside');
  const hunt = await sky.req('staff:gameAction', { code, actionId: 'hunt', params: { playerId: ben.id } });
  assert(hunt.ok, `staff: ${hunt.message}`);
  await sky.req('staff:gameAction', { code, actionId: 'freeze' }); // let her move again
  ben.act('move', { p: [10.6, 0, 6.0], r: [0, 0], f: 0 });
  const benCaught = await waitFor(() => ben.ev('caught').some((e) => e.payload.id === ben.id), 15000);
  assert(benCaught, 'staff-sent Granny catches Ben');
  await waitFor(() => ann.room.status === 'results', 6000);
  const res = ann.room.results;
  assert(res.winnerIds.length === 1 && res.winnerIds[0] === ann.id && res.ranking[0].playerId === ann.id, `results: ${res.summary.title} — ${res.ranking.map((x) => `${x.name}: ${x.detail}`).join(' | ')}`);

  // ---- round 3: looking away doesn't count if you're not really looking, and hiding
  ann.socket.emit('room:backToLobby');
  await sleep(300);
  ann.socket.emit('room:settings', { pages: 3, wakeAfter: 600 });
  await sleep(150);
  [ann, ben].forEach((c) => { c.events.length = 0; c.state = null; });
  ann.socket.emit('room:start');
  await untilPlaying(ann);
  await waitFor(() => ann.state && ann.state.items && ben.state && ben.state.items);
  const wardrobe = H.HIDE.wardrobe; const closet = H.HIDE.closet;
  const atHide = (h) => [h.enter.x, H.LEVEL_Y[h.l], h.enter.z];
  // Ben waits by the wardrobe upstairs, facing it (away from the room)
  ben.act('move', { p: atHide(wardrobe), r: [Math.PI / 2, 0], f: 0 });
  // eyes off (paused, tabbed away, reading a page) = not watching, even with her right in your flashlight
  const bed3 = H.grannyPoints({ ...ann.state.granny, pose: 'bed' });
  moveLooking(ann, watchSpot, bed3[1]);
  const frozen3 = await waitFor(() => ann.last('granny') && ann.last('granny').payload.frozen, 2000);
  assert(frozen3, 'round 3: watching her in bed (frozen)');
  const eye = [watchSpot[0], watchSpot[1] + 1.62, watchSpot[2]];
  const d3 = [bed3[1][0] - eye[0], bed3[1][1] - eye[1], bed3[1][2] - eye[2]];
  ann.act('move', { p: watchSpot, r: [Math.atan2(-d3[0], -d3[2]), Math.asin(d3[1] / Math.hypot(...d3))], f: 1 | 16 });
  const unwatched = await waitFor(() => !ann.last('granny').payload.frozen, 2000);
  assert(unwatched, 'same view with "eyes off" (paused / away / reading): she no longer counts as watched');
  moveLooking(ann, watchSpot, bed3[1]);
  await waitFor(() => ann.last('granny').payload.frozen, 2000);

  // hiding: too far does nothing; in the closet under the stairs; one person per hiding place
  ann.act('hide', { id: 'closet' });
  await sleep(150);
  assert(!ann.ev('hidden').length, "can't climb into a hiding place from across the house");
  ann.act('move', { p: atHide(closet), r: [Math.PI / 2, 0], f: 1 });
  await sleep(100);
  ann.act('hide', { id: 'closet' });
  const hid = await waitFor(() => ann.ev('hidden').some((e) => e.payload.id === ann.id && e.payload.hide === 'closet'), 1500);
  assert(hid, 'Ann hides in the closet under the stairs');
  ann.act('move', { p: [5, 0, 5], r: [-Math.PI / 2, 0], f: 1 });
  await sleep(300);
  const annSnap = ann.last('players').payload[ann.id];
  assert(annSnap.h === 'closet' && annSnap.p[0] !== 5 && !(annSnap.f & 1), 'hidden: you stay put inside, and your flashlight is off');
  ben.act('move', { p: atHide(closet), r: [Math.PI / 2, 0], f: 0 });
  await sleep(100);
  ben.act('hide', { id: 'closet' });
  const full = await waitFor(() => ben.ev('hideFull').length > 0, 1500);
  assert(full && !ben.ev('hidden').some((e) => e.payload.id === ben.id), 'Ben can\'t squeeze into the same closet');
  ben.act('move', { p: atHide(wardrobe), r: [Math.PI / 2, 0], f: 0 });

  // she didn't see Ann hide: sent after her, she checks the closet door, then gives up
  const sent = await sky.req('staff:gameAction', { code, actionId: 'hunt', params: { playerId: ann.id } });
  assert(sent.ok, `staff: ${sent.message}`);
  let nearest = 99;
  const searched = await waitFor(() => {
    const v = ann.last('granny') && ann.last('granny').payload;
    if (v) nearest = Math.min(nearest, Math.hypot(v.x - closet.enter.x, v.z - closet.enter.z));
    return nearest < 1.3;
  }, 15000);
  assert(searched, `Granny comes to where she lost Ann (${nearest.toFixed(2)} m from the closet)`);
  await sleep(1500);
  assert(!ann.ev('caught').length, 'she stands right outside, but Ann stays hidden and isn\'t caught');
  await sky.req('staff:gameAction', { code, actionId: 'freeze' });

  // she sees Ben get into the wardrobe: she comes straight for it and opens it
  await sky.req('staff:gameAction', { code, actionId: 'hunt', params: { playerId: ben.id } });
  await sleep(200);
  ben.act('hide', { id: 'wardrobe' });
  const benHid = await waitFor(() => ben.ev('hidden').some((e) => e.payload.id === ben.id && e.payload.hide === 'wardrobe'), 1500);
  assert(benHid, 'Ben hides in the wardrobe, with Granny watching');
  await sky.req('staff:gameAction', { code, actionId: 'freeze' }); // let her move
  const opened = await waitFor(() => ben.ev('caught').some((e) => e.payload.id === ben.id), 10000);
  const how = ben.ev('caught').find((e) => e.payload.id === ben.id);
  assert(opened && how.payload.hide === 'wardrobe' && ann.chat.some((m) => /found Ben in the wardrobe/.test(m.text || '')), 'she saw him hide: she opens the wardrobe and finds Ben');
  assert(!ann.ev('caught').some((e) => e.payload.id === ann.id), 'Ann is still hidden and safe');
  ann.act('unhide', {});
  const out = await waitFor(() => ann.ev('hidden').some((e) => e.payload.id === ann.id && e.payload.hide === null), 1500);
  const outAt = ann.ev('hidden').find((e) => e.payload.id === ann.id && e.payload.hide === null);
  assert(out && Math.hypot(outAt.payload.p[0] - closet.enter.x, outAt.payload.p[2] - closet.enter.z) < 0.01, 'Ann climbs back out, in front of the closet');
  const slams = ann.ev('door').filter((e) => e.payload.slam).length;
  console.log(`   (doors she slammed behind her this round: ${slams})`);

  [ann, ben, sky].forEach((c) => c.socket.close());
  console.log('\n🎉 Granny tests passed');
  process.exit(0);
})();
