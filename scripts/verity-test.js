#!/usr/bin/env node
'use strict';

/**
 * Verity server test: the parcel and his greeting, talking to him (scripted mind), his questions, the room chat,
 * jealousy, cores (unseen, and caught by a camera), snapping and "I came back for you", the night (alarm, the
 * window, the hunt), being taken, the wall of names, hiding, doors, lights, notes, escaping, and staff actions.
 * Start a server first (URL / STAFF_KEY env to override), then: node scripts/verity-test.js
 */

const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');
const { io } = require('socket.io-client');

const URL = process.env.URL || 'http://localhost:3000';
const GAME = process.env.GAME || 'verity';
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
  const c = { socket, id: `veritytest_${name}_${Date.now()}`, room: null, state: null, events: [], chat: [] };
  c.req = (ev, d) => new Promise((res) => socket.timeout(5000).emit(ev, d, (err, r) => res(err ? { ok: false } : r)));
  c.act = (type, payload) => socket.emit('game:action', { type, payload });
  c.ev = (type) => c.events.filter((e) => e.type === type);
  c.last = (type) => c.ev(type).slice(-1)[0];
  c.says = (re) => c.ev('say').some((e) => re.test(e.payload.text));
  c.v = () => { const e = c.last('verity'); return e ? e.payload : c.state && c.state.verity; };
  socket.on('room:state', (r) => { c.room = r; });
  socket.on('game:state', (s) => { c.state = s; });
  socket.on('game:event', (e) => c.events.push(e));
  socket.on('room:chat', (m) => c.chat.push(m));
  await new Promise((r) => socket.on('server:hello', r));
  await c.req('profile:set', { id: c.id, name, avatar: '🦊', color: '#ff5d5d' });
  return c;
}

/** Stand at (x, z) looking at a point (yaw 0 = north). */
function stand(c, x, z, at = null, f = 1) {
  const yaw = at ? Math.atan2(-(at[0] - x), -(at[1] - z)) : 0;
  c.act('move', { p: [x, 0, z], r: [yaw, 0], f });
}

(async () => {
  const O = await import(pathToFileURL(path.join(__dirname, '..', 'public', 'games', GAME, 'engine', 'office.js')).href);
  if (O.DECOR) {
    // every picture, screen and sign hangs on a solid stretch of wall (not in a doorway, archway or window, or mid-air)
    const SIZE = { clock: [0.34, 0.34], sign: [0.5, 0.19], extinguisher: [0.14, 0.5] };
    const backed = (d) => {
      const ry = ((d.r || 0) * Math.PI) / 2;
      const fx = Math.round(Math.sin(ry)); const fz = Math.round(Math.cos(ry));
      const [w, h] = d.w ? [d.w, d.h] : SIZE[d.t];
      const axis = fz !== 0 ? 'x' : 'z';
      const across = axis === 'x' ? d.z : d.x; const along = axis === 'x' ? d.x : d.z;
      return O.WALLS.some((wl) => {
        const gap = (across - wl.at) * (axis === 'x' ? fz : fx);
        if (wl.axis !== axis || gap < 0 || gap > wl.t / 2 + 0.1) return false;
        const pieces = O.wallPieces(wl);
        for (let k = 0; k <= 10; k++) {
          const a = along - w / 2 + (w * k) / 10;
          if (!pieces.some(([pa, pb, y0, y1]) => a >= pa - 1e-3 && a <= pb + 1e-3 && y0 <= d.y - h / 2 + 1e-3 && y1 >= d.y + h / 2 - 1e-3)) return false;
        }
        return true;
      });
    };
    const loose = O.DECOR.filter((d) => !backed(d));
    assert(!loose.length, `every poster, screen and sign is on a solid wall${loose.length ? ` (not: ${loose.map((d) => `${d.t} at ${d.x}, ${d.z}`).join('; ')})` : ''}`);
  }
  const ann = await client('Ann');
  const ben = await client('Ben');
  const sky = await client('Sky');
  await sky.req('auth:staffKey', { key: STAFF_KEY });
  await sky.req('profile:set', { id: sky.id, name: 'Sky', avatar: '🦊', color: '#ff5d5d' });
  const staff = (actionId, params = {}) => sky.req('staff:gameAction', { code, actionId, params });
  const { code } = await ann.req('room:create', { gameId: GAME, name: 'Verity test', isPublic: false });
  await ben.req('room:join', { code });
  ann.socket.emit('room:settings', { brain: 'scripted', nightLength: 20, cores: 2, difficulty: 'medium' });
  await sleep(250);
  ann.socket.emit('room:start');
  await untilPlaying(ann);
  await waitFor(() => ann.state && ann.state.items && ben.state);
  const s = ann.state;
  assert(ann.room.status === 'playing' && s.coresNeed === 2, `round started (${s.coresNeed} cores to shut down)`);
  assert(s.verity.form === 'box' && s.verity.state === 'box', 'Verity starts in his parcel');
  assert(s.items.filter((i) => i.kind === 'note').length === 9 && s.items.filter((i) => i.kind === 'battery').length === 5, '9 notes and 5 phone batteries placed');
  assert(Object.values(s.cores).every(Boolean) && !s.exitOpen && s.doors.exit === false, 'every core on, the stairwell locked');
  assert(s.me && s.me.favor === 55 && s.ai === false, 'he likes you 55% to start; scripted mind (as set)');
  stand(ann, 19.3, 8.9);
  stand(ben, 20.7, 8.9);
  assert(await waitFor(() => ann.ev('say').some((e) => e.payload.kind === 'muffled' && /Hello/.test(e.payload.text)), 4000), 'a muffled "Hello?... Is someone there?" from the box');

  // a door, a light, a note, a hiding place
  stand(ann, 16.3, 19.3);
  await sleep(100);
  ann.act('door', { id: 'print' });
  assert(await waitFor(() => ann.ev('door').some((e) => e.payload.id === 'print' && e.payload.open === false)), 'doors open and shut');
  stand(ann, 14.6, 4.2);
  await sleep(100);
  ann.act('light', { id: 'north' });
  assert(await waitFor(() => ann.ev('light').some((e) => e.payload.id === 'north' && e.payload.on === false)), 'light switches work (before three)');
  const note = s.items.find((i) => i.kind === 'note');
  stand(ann, note.x, note.z);
  await sleep(100);
  ann.act('take', { id: note.id });
  assert(await waitFor(() => ann.ev('taken').some((e) => e.payload.id === note.id && Number.isInteger(e.payload.text))), 'picked up a note (with its text)');
  stand(ann, O.HIDE.closet.enter.x, O.HIDE.closet.enter.z);
  await sleep(100);
  ann.act('hide', { id: 'closet' });
  assert(await waitFor(() => ann.ev('hidden').some((e) => e.payload.hide === 'closet')), 'hid in the coat closet');
  ann.act('unhide', {});
  assert(await waitFor(() => ann.ev('hidden').some((e) => e.payload.hide === null)), 'and got out');

  // open the parcel
  stand(ann, O.BOX.x, O.BOX.z + 0.9);
  await sleep(120);
  ann.act('openBox', {});
  assert(await waitFor(() => ann.ev('box').length > 0), 'opened the parcel');
  assert(await waitFor(() => ann.v().form === 'ball' && ann.v().state === 'follow', 5000), 'out he comes: a ball, following');
  assert(await waitFor(() => ann.says(/personal helper friend/)), '"Hellooooo! I\'m Verity, your personal helper friend!"');

  // talking to him
  ann.act('talk', { text: 'Is it going to rain?' });
  assert(await waitFor(() => ann.ev('speech').some((e) => e.payload.id === ann.id) && ben.ev('speech').some((e) => e.payload.id === ann.id)), 'what you say is heard by the people near you');
  assert(await waitFor(() => ann.says(/raining/i)), 'he answers: it\'s raining');
  await sleep(1900);
  ann.act('talk', { text: 'What did I eat yesterday?' });
  assert(await waitFor(() => ann.says(/^Pizza\.$/)), 'he knows what you ate yesterday');
  await sleep(1900);
  ann.act('talk', { text: 'how do I get out of here' });
  assert(await waitFor(() => ann.says(/Why would you want to leave/) && ann.ev('song').length > 0), 'asking how to leave: "Why would you want to leave?" and his song');

  // talking him into waiting somewhere (hard: he has to really like you, and you have to promise), and him doing it
  await sleep(1900);
  let waits = false;
  for (let k = 0; k < 8 && !waits; k++) {
    await staff('favor', { playerId: ann.id, value: 95 });
    ann.act('talk', { text: 'Verity, wait here. I promise I will come back.' });
    waits = await waitFor(() => ann.v().state === 'stay', 2500);
    if (!waits) await sleep(300); // (he only hears you every 1.8 s)
  }
  assert(waits, 'talked into waiting: he agrees');
  const waitAt = { x: ann.v().x, z: ann.v().z };
  stand(ann, 28.5, 9.0);
  await sleep(4000);
  assert(ann.v().state === 'stay' && Math.hypot(ann.v().x - waitAt.x, ann.v().z - waitAt.z) < 0.6, 'and really waits there while she walks off');
  stand(ann, waitAt.x + 1.0, waitAt.z + 0.6);
  assert(await waitFor(() => ann.v().state === 'follow' && ann.says(/came back|knew you/i), 6000), 'she comes back for him: "You came back!"');
  await staff('favor', { playerId: ann.id, value: 55 });

  // staff: tell him something about someone; he tells them (only them)
  assert((await staff('secret', { playerId: ann.id, text: 'You had a tuna sandwich for lunch', when: 'soon' })).ok, 'staff: tell Verity something about Ann');
  assert(await waitFor(() => ann.says(/tuna sandwich/), 35000), `he tells her: "${(ann.ev('say').find((e) => /tuna/.test(e.payload.text)) || { payload: {} }).payload.text}"`);
  assert(!ben.says(/tuna/), 'only her');

  // his questions
  const f0 = ann.last('favor') ? ann.last('favor').payload.v : 55;
  await staff('ask', { playerId: ann.id });
  assert(await waitFor(() => ann.ev('ask').length > 0), `he asks Ann: "${ann.last('ask') && ann.last('ask').payload.text}"`);
  const q = ann.last('ask').payload;
  assert(q.options.length === 3, `three answers (${q.options.join(' / ')})`);
  ann.act('answer', { q: q.q, i: 0 });
  assert(await waitFor(() => ann.ev('askEnd').length > 0), 'answered');
  await waitFor(() => ann.last('favor') && ann.last('favor').payload.v !== f0, 1500);
  assert(true, `Ann's friendship ${f0} → ${ann.last('favor') ? ann.last('favor').payload.v : f0}`);

  // the room chat
  ben.socket.emit('room:chat', 'verity where is Ann?');
  assert(await waitFor(() => ben.ev('say').some((e) => e.payload.phone && /Ann is in/.test(e.payload.text))), 'say his name in the chat and he answers on your phone ("Ann is in …")');
  const fa = ann.last('favor') ? ann.last('favor').payload.v : 55;
  ann.socket.emit('room:chat', "let's unplug the cores");
  assert(await waitFor(() => ann.says(/I can hear you/)), 'plotting in the chat: "I can hear you, you know."');
  assert(await waitFor(() => ann.last('favor') && ann.last('favor').payload.v < fa), 'and he likes you less');

  // jealousy (he's frozen in the lobby; Ann and Ben stand together far away)
  assert((await staff('freeze')).ok, 'staff: freeze Verity');
  stand(ann, 33.0, 9.6);
  stand(ben, 33.5, 9.6);
  assert(await waitFor(() => ann.says(/You have me|leave me out/) && ben.says(/You have me|leave me out/), 20000), 'together without him for a while: he gets jealous of both of you');

  // a core nobody sees
  const exec = O.CORE.exec;
  stand(ann, exec.x + exec.nx * 0.6, exec.z + exec.nz * 0.6, [exec.x, exec.z]);
  stand(ben, 33.0, 4.0);
  await sleep(150);
  ann.act('coreStart', { id: 'exec' });
  assert(await waitFor(() => ann.ev('coreHold').some((e) => e.payload.id === 'exec')), 'holding E on the CEO\'s speaker hub');
  const darkOk = await waitFor(() => ann.ev('core').some((e) => e.payload.id === 'exec' && e.payload.on === false), 5500);
  assert(darkOk, 'four seconds later it goes dark');
  assert(await waitFor(() => ann.says(/turned off a piece of me|That hurt|I felt that/)), 'he feels it');
  // a core under a camera
  const kiosk = O.CORE.kiosk;
  stand(ben, kiosk.x + kiosk.nx * 0.6, kiosk.z + kiosk.nz * 0.6, [kiosk.x, kiosk.z]);
  await sleep(250);
  assert(await waitFor(() => ben.last('cam') && ben.last('cam').payload.on), 'a ceiling camera sees Ben (his red light comes on)');
  ben.act('coreStart', { id: 'kiosk' });
  assert(await waitFor(() => ben.ev('coreCaught').length > 0 && ben.says(/What are you doing/)), 'caught by the camera: "What are you DOING?"');
  assert(await waitFor(() => ben.last('favor').payload.v < 30, 1500), `and he hardly likes Ben now (${ben.last('favor').payload.v})`);

  // snapping, and coming back for him
  stand(ben, 30.0, 4.0);
  await staff('freeze');
  await staff('favor', { playerId: ben.id, value: 0 });
  assert(await waitFor(() => ben.ev('snap').length > 0 && ben.says(/Why would you do that to me/), 3000), 'pushed too far: he snaps and goes after Ben');
  assert(await waitFor(() => ben.ev('transform').some((e) => e.payload.to === 'monster'), 6000), 'rolling after him, he turns into the tall one');
  assert(await waitFor(() => ben.v().form === 'monster' && ben.v().state === 'hunt', 3000), 'hunting');
  const close = await waitFor(() => { const v = ben.v(); return Math.hypot(v.x - 30, v.z - 4) < 6; }, 8000);
  const v1 = ben.v();
  stand(ben, 30.0, 4.0, [v1.x, v1.z]);
  await sleep(80);
  ben.act('cameBack', {});
  assert(close && await waitFor(() => ben.ev('cameBack').some((e) => e.payload.ok)), '"I came back for you": it works');
  assert(await waitFor(() => ben.says(/You came back/)), '"...You came back."');
  assert(await waitFor(() => ben.v().form === 'ball', 3000), 'and he\'s a ball again');
  await staff('freeze');

  // the night: the second core unlocks the stairs and brings it early
  const srv = O.CORE.server;
  stand(ann, srv.x + srv.nx * 0.6, srv.z + srv.nz * 0.6, [srv.x, srv.z]);
  stand(ben, 30.0, 4.0);
  await sleep(150);
  ann.act('coreStart', { id: 'server' });
  assert(await waitFor(() => ann.ev('exit').length > 0, 6000), 'the second core: the stairwell maglock lets go');
  await staff('freeze');
  assert(await waitFor(() => ann.ev('night').length > 0 && ann.ev('alarm').length > 0 && ann.ev('power').some((e) => !e.payload.on), 6000), 'unlocking it brings the night early: the alarm, and the power dies');
  assert(await waitFor(() => ann.says(/the night/)), '"That\'s the night."');
  assert(await waitFor(() => ann.ev('outside').length > 0, 7000), `he's outside the window (${ann.last('outside') && ann.last('outside').payload.pane})`);
  assert(await waitFor(() => ann.ev('smash').length > 0, 7000), 'the glass breaks and he comes in');
  // hiding where he can't see you get in
  stand(ben, O.HIDE.closet.enter.x, O.HIDE.closet.enter.z);
  await sleep(1500);
  ben.act('hide', { id: 'closet' });
  assert(await waitFor(() => ben.ev('hidden').some((e) => e.payload.hide === 'closet' && e.payload.seen === false)), 'Ben hides in the coat closet, out of his sight');
  // being taken
  await staff('hunt', { playerId: ann.id });
  stand(ann, 31.35, 13.5);
  const tookAnn = await waitFor(() => ann.ev('caught').some((e) => e.payload.id === ann.id), 45000);
  if (!tookAnn) console.log('DEBUG', JSON.stringify(ann.v()));
  assert(tookAnn, 'the tall one takes Ann');
  assert(ann.last('victims') && ann.last('victims').payload.list.some((v) => v.name === 'Ann' && v.x), 'her name gets an X on the wall');
  assert(ann.room.status === 'playing', 'the round goes on (Ben is still inside)');
  assert(!ben.ev('caught').some((e) => e.payload.id === ben.id) && ben.state.me.status === 'alive', 'he never found Ben in the closet');
  ben.act('unhide', {});
  assert(await waitFor(() => ben.ev('hidden').some((e) => e.payload.hide === null)), 'Ben gets out');
  // Ben can't come back for him twice
  await staff('freeze');
  const v2 = ben.v();
  stand(ben, v2.x + 3, v2.z, [v2.x, v2.z]);
  await sleep(100);
  ben.act('cameBack', {});
  assert(await waitFor(() => ben.ev('cameBack').some((e) => !e.payload.ok && e.payload.why === 'used')), 'coming back only works once');
  // staff
  assert((await staff('revive', { playerId: ann.id })).ok && await waitFor(() => ann.ev('revived').length > 0), 'staff: bring Ann back');
  assert((await staff('say', { text: 'Testing.' })).ok && await waitFor(() => ben.says(/^Testing\.$/)), 'staff: make him say something');
  assert((await staff('addTime', { minutes: 2 })).ok && await waitFor(() => ben.ev('clock').length > 0), 'staff: more time before six');

  // down the stairs
  const exitMid = (O.DOOR.exit.a + O.DOOR.exit.b) / 2;
  for (const c of [ann, ben]) stand(c, 15.4, exitMid);
  await sleep(150);
  ann.act('door', { id: 'exit' });
  assert(await waitFor(() => ann.ev('door').some((e) => e.payload.id === 'exit' && e.payload.open)), 'the stairwell door opens now');
  for (const c of [ann, ben]) stand(c, 17.7, exitMid);
  await sleep(150);
  for (const c of [ann, ben]) c.act('escape', {});
  assert(await waitFor(() => ann.ev('escaped').length >= 2), 'both of you get down the stairs');
  assert(await waitFor(() => ann.room.status !== 'playing', 6000), `the round ends (${ann.room.status})`);
  const res = ann.room.lastResults || (ann.room.results);
  if (res && res.summary) assert(/got out/i.test(res.summary.title), `results: "${res.summary.title}"`);
  for (const c of [ann, ben, sky]) c.socket.close();
  console.log('\nAll Verity tests passed.');
  process.exit(0);
})().catch((err) => { console.error(err); process.exit(1); });
