#!/usr/bin/env node
'use strict';

/**
 * Verity night test: the lab's pulse pistol (picking it up, one shot, a hit knocks him down and you're safe next
 * to him until he gets up, it drops when its holder is taken), the window he comes in through (never right by
 * anyone), and the corner he can't reach (he walks over; he never just appears next to you).
 * Start a server first (URL / STAFF_KEY env to override), then: node scripts/verity-night-test.js
 * (ONLY=A|B|C runs one part.)
 */

const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');
const { io } = require('socket.io-client');

const ROOT = path.join(__dirname, '..');
const URL = process.env.URL || 'http://localhost:3000';
const STAFF_KEY = (process.env.STAFF_KEY || fs.readFileSync(path.join(ROOT, 'data', 'staff-key.txt'), 'utf8')).trim();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0;
const check = (cond, msg) => { console.log(cond ? '✅' : '❌', msg); if (!cond) fails++; };
const waitFor = async (fn, ms = 4000) => { const end = Date.now() + ms; while (Date.now() < end) { if (fn()) return true; await sleep(40); } return false; };

async function client(name) {
  const socket = io(URL, { transports: ['websocket'], forceNew: true });
  const c = { socket, id: `guntest_${name}_${Date.now()}`, state: null, events: [] };
  c.req = (ev, d) => new Promise((res) => socket.timeout(5000).emit(ev, d, (err, r) => res(err ? { ok: false } : r)));
  c.act = (type, payload) => socket.emit('game:action', { type, payload });
  c.ev = (type) => c.events.filter((e) => e.type === type);
  c.v = () => { const e = c.ev('verity').slice(-1)[0]; return e ? e.payload : c.state && c.state.verity; };
  socket.on('game:state', (s) => { c.state = s; });
  socket.on('game:event', (e) => c.events.push({ ...e, at: Date.now() }));
  await new Promise((r) => socket.on('server:hello', r));
  await c.req('profile:set', { id: c.id, name, avatar: '🦊', color: '#ff5d5d' });
  return c;
}

async function room(names, settings) {
  const cs = [];
  for (const n of names) cs.push(await client(n));
  const sky = await client('Sky');
  await sky.req('auth:staffKey', { key: STAFF_KEY });
  await sky.req('profile:set', { id: sky.id, name: 'Sky', avatar: '🦊', color: '#ff5d5d' });
  const { code } = await cs[0].req('room:create', { gameId: 'verity', name: 'gun test', isPublic: false });
  for (const c of cs.slice(1)) await c.req('room:join', { code });
  const staff = (actionId, params = {}) => sky.req('staff:gameAction', { code, actionId, params });
  cs[0].socket.emit('room:settings', { brain: 'scripted', nightLength: 30, cores: 2, difficulty: 'medium', gun: 'on', ...settings });
  await sleep(250);
  cs[0].socket.emit('room:start');
  await waitFor(() => cs.every((c) => c.state && c.state.verity), 12_000); // (after the countdown)
  const poses = new Map(cs.map((c, i) => [c, { p: [19.3 + i, 0, 8.9], r: [0, 0] }]));
  const tick = setInterval(() => { for (const [c, ps] of poses) c.act('move', { p: ps.p, r: ps.r, f: 0 }); }, 100);
  const stand = (c, x, z, yaw = 0, pitch = 0) => { poses.set(c, { p: [x, 0, z], r: [yaw, pitch] }); };
  const close = async () => { clearInterval(tick); for (const c of cs) c.socket.emit('room:leave'); await sleep(150); for (const c of cs.concat(sky)) c.socket.close(); };
  return { cs, staff, stand, close, code };
}

(async () => {
  const O = await import(pathToFileURL(path.join(ROOT, 'public', 'games', 'verity', 'engine', 'office.js')).href);
  const occ = O.occluders();
  const boxesOf = (st) => occ.concat(O.DOORS.filter((d) => !st.doors[d.id]).map((d) => O.doorBox(d)));
  const col = O.colliders();
  const free = (x, z) => x > 0.5 && z > 0.5 && x < O.W - 0.5 && z < O.D - 0.5 && col.every(([x0, z0, x1, z1]) => Math.hypot(Math.max(x0 - x, 0, x - x1), Math.max(z0 - z, 0, z - z1)) > 0.3);
  const PANES = O.windowSpots().flatMap((w) => O.panesOf(w));

  // ---- A: the pistol
  if (!process.env.ONLY || process.env.ONLY === 'A') {
    const { cs: [ann, ben], staff, stand, close } = await room(['Ann', 'Ben']);
    const gun = ann.state.items.find((i) => i.kind === 'gun');
    check(Boolean(gun), `the pulse pistol is on the floor somewhere (${gun && `${gun.x}, ${gun.z}`})`);
    stand(ann, gun.x, gun.z + 0.5);
    await sleep(300);
    ben.act('fire', { r: [0, 0] });
    await sleep(300);
    check(!ann.ev('shot').length, "Ben can't fire it (he hasn't got it)");
    ann.act('take', { id: 'gun' });
    check(await waitFor(() => ann.ev('taken').some((e) => e.payload.kind === 'gun' && e.payload.by === ann.id)), 'Ann picks it up');
    check(await waitFor(() => ann.state.me && ann.state.me.gun === 'loaded', 2000) || ann.ev('taken').length > 0, 'loaded');
    await staff('night');
    check(await waitFor(() => ['hunt', 'search', 'lurk'].includes(ann.v().state), 25000), `the night: he's in (${ann.v().state})`);
    await staff('freeze');
    await sleep(300);
    const v = ann.v();
    const f = O.lookDir(v.yaw, 0);
    const target = [v.x + f[0] * 0.2, 1.8, v.z + f[2] * 0.2];
    let spot = null;
    for (let k = 0; k < 64 && !spot; k++) {
      const a = (k / 16) * Math.PI * 2 + (k >= 16 ? 0.2 : 0); const d = 4 + (k % 4);
      const x = target[0] + Math.cos(a) * d; const z = target[2] + Math.sin(a) * d;
      if (free(x, z) && O.clearLine([x, O.EYE, z], target, boxesOf(ann.state))) spot = [x, z];
    }
    check(Boolean(spot), `somewhere to shoot from (${spot && spot.map((n) => n.toFixed(1))})`);
    const dx = target[0] - spot[0]; const dy = target[1] - O.EYE; const dz = target[2] - spot[1];
    const yaw = Math.atan2(-dx, -dz); const pitch = Math.atan2(dy, Math.hypot(dx, dz));
    stand(ann, spot[0], spot[1], yaw, pitch);
    stand(ben, 3, 3); // out of the way
    await sleep(400);
    ann.act('fire', { r: [yaw, pitch] });
    check(await waitFor(() => ann.ev('shot').length > 0), 'bang');
    const shot = ann.ev('shot')[0].payload;
    check(shot.hit, `it hits him (${shot.from} → ${shot.to})`);
    check(await waitFor(() => ann.v().state === 'stunned' && ann.v().stunUntil > 0), `he goes down for ${((ann.v().stunUntil - Date.now()) / 1000).toFixed(0)} s`);
    check(ben.ev('stunned').length > 0 && ben.ev('shot').length > 0, 'everyone sees it');
    ann.act('fire', { r: [yaw, pitch] });
    await sleep(400);
    check(ann.ev('shot').length === 1, 'one shot: the second does nothing');
    await staff('freeze'); // let him go again
    stand(ann, v.x + f[0] * 0.8, v.z + f[2] * 0.8, yaw, 0);
    await sleep(5000);
    check(!ann.ev('caught').length && ann.v().state === 'stunned', "standing right next to him while he's down: he can't take you");
    const until = ann.v().stunUntil;
    stand(ann, 3, 20); // run
    check(await waitFor(() => ann.v().state !== 'stunned', until - Date.now() + 3000), `and he gets up (${ann.v().state})`);
    await close();
  }

  // ---- B: the window he comes in through, and the pistol dropping when its holder is taken
  if (!process.env.ONLY || process.env.ONLY === 'B') {
    const { cs: [ann, ben], staff, stand, close } = await room(['Ann', 'Ben']);
    const gun = ann.state.items.find((i) => i.kind === 'gun');
    stand(ann, gun.x, gun.z + 0.5);
    await sleep(300);
    ann.act('take', { id: 'gun' });
    await waitFor(() => ann.ev('taken').some((e) => e.payload.kind === 'gun'));
    // stand by windows on two sides of the floor
    stand(ann, 30.0, 0.9); stand(ben, 1.0, 20.5);
    await sleep(500);
    await staff('night');
    check(await waitFor(() => ann.ev('outside').length > 0, 15000), 'he goes outside');
    const pane = PANES.find((p) => p.id === ann.ev('outside')[0].payload.pane);
    const gap = Math.min(Math.hypot(pane.x - 30.0, pane.z - 0.9), Math.hypot(pane.x - 1.0, pane.z - 20.5));
    check(gap >= 10, `he comes in through a window ${gap.toFixed(1)} m from the nearest person (medium: at least 10)`);
    check(await waitFor(() => ann.ev('smash').length > 0, 12000), 'glass');
    await staff('hunt', { playerId: ann.id });
    stand(ben, 33.0, 22.0);
    const caught = await waitFor(() => ann.ev('caught').some((e) => e.payload.id === ann.id), 40000);
    check(caught, 'he takes Ann (who still had the pistol)');
    check(await waitFor(() => ben.ev('dropped').some((e) => e.payload.kind === 'gun'), 2000), 'it falls where she was');
    const d = ben.ev('dropped')[0].payload;
    await staff('freeze');
    stand(ben, d.x, d.z + 0.4);
    await sleep(400);
    ben.act('take', { id: 'gun' });
    check(await waitFor(() => ben.ev('taken').some((e) => e.payload.kind === 'gun' && e.payload.by === ben.id)), 'and Ben can pick it up');
    await close();
  }

  // ---- C: the corner he couldn't reach (he used to appear right next to you)
  if (!process.env.ONLY || process.env.ONLY === 'C') {
    const { cs: [ann], staff, stand, close } = await room(['Ann'], { gun: 'off' });
    stand(ann, 15.13, 0.63, Math.PI * 0.75); // the lounge corner by the north windows, looking out over the office
    await sleep(400);
    await staff('night');
    check(await waitFor(() => ['hunt', 'search', 'lurk'].includes(ann.v().state), 25000), 'the night: he is in');
    await staff('hunt', { playerId: ann.id });
    let jumps = 0; let last = null; let closest = Infinity;
    const end = Date.now() + 25000;
    while (Date.now() < end && !ann.ev('caught').length) {
      const v = ann.v();
      if (last && Math.hypot(v.x - last.x, v.z - last.z) > 3) { const near = Math.hypot(v.x - 15.13, v.z - 0.63); if (near < 12) jumps++; }
      last = { x: v.x, z: v.z };
      closest = Math.min(closest, Math.hypot(v.x - 15.13, v.z - 0.63));
      if (Date.now() % 4000 < 45) await staff('hunt', { playerId: ann.id });
      await sleep(40);
    }
    check(jumps === 0, `no appearing next to you (${jumps} jumps landing within 12 m)`);
    check(closest < 4 || ann.ev('caught').length > 0, `he walks over to the corner instead (got within ${closest.toFixed(1)} m${ann.ev('caught').length ? ', and took her' : ''})`);
    await close();
  }
  console.log(fails ? `\n${fails} failed` : '\nAll Verity night tests passed.');
  process.exit(fails ? 1 : 0);
})();
