// Run from Verity — the map: Level 3, the Electrical Station. Its text and rules (info), how it's laid out (layout), what's
// in it besides its walls (props: decorations; objects: the machinery and the things lying about that hiders can pick up,
// put down, throw and break), anything that moves (fx), and its own look and sound (theme, textures, sound). Registered in
// ./index.js; handoff/RFV-MAPS.md is the checklist for a new one.
//
// The Backrooms wiki's Level 3: brick, cables, fuse boxes and humming machinery, dim lights, sparks, the pipes rushing
// with something, whispers. Laid out as a real power station (not a maze):
//   the turbine hall  along one outside wall: the operating floor (a hall two or three cells deep), and over its railing
//                     the turbine floor beyond, a storey down: the turbine-generator sets on their plinths, their
//                     couplings and exciter fans spinning, the gantry crane, tall windows on the night (outside the
//                     map: the railing is a solid edge, KIND.crate, drawn here)
//   the yard          along another outside wall: a walkway beside the transformer bays behind a caged fence (the
//                     fence: KIND.crate), each transformer humming (louder as you get near), arcs crackling between the
//                     insulators on their bushings
//   inside            blocks between maintenance corridors (a partition: the corridors are the cuts), some of them cable
//                     tunnels (trays of cables down both walls): the control room (consoles in rows, the mimic board and
//                     its dials, the relay cabinets, lights blinking), switchgear rooms (lineups of panels), the battery
//                     room (racks of cells), a pump room (pumps, big pipes), the workshop, the shift office and lockers
// Breakers anywhere on a plain wall (rooms or corridors); the elevator is the goods lift at a corridor's end, the vault a
// bunker at another.

import * as M from '../maze.js';
import { setWall, eachCell, vnoise, DIRS, allReached, connectAll, inside, hash2 } from '../maze.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const TAU = Math.PI * 2;
const C = 2.5; // (M.CELL; not read from maze.js while this file loads)
const HW = 0.12;
const BACK = [0, -Math.PI / 2, Math.PI, Math.PI / 2]; // (an object's yaw with its back to wall d)
const ROOMY = ['control', 'workshop', 'office', 'switch']; // (where the hiders may start)

// ------------------------------------------------------------------ the plan
/** The station's outside strips: the turbine hall along side tS (tD deep), the yard's walkway along side yS. */
function strips(n, rnd, map) {
  const tS = M.outsideSide(map, Math.floor(rnd() * 4)); const y0 = (tS + (rnd() < 0.5 ? 1 : 3)) % 4; const yS = M.outsideOk(map, y0) ? y0 : (y0 + 2) % 4; // (a Glitch piece: both on the whole map's outside)
  return { tS, yS, tD: n <= 14 ? 2 : 3 };
}

/**
 * The Electrical Station's plan (see the top of the file). Returns the rooms the hiders may start in.
 */
function buildStation(map, X) {
  const n = map.cols; const { rnd, ri } = X;
  const st = strips(n, rnd, map); const { tS, yS, tD } = st;
  const es = { ...st, kind: new Int8Array(n * n), roomAt: new Int16Array(n * n).fill(-1), tunnel: new Uint8Array(n * n), turbines: [], bays: [], rail: [], fence: [] };
  Object.defineProperty(map, 'es', { value: es, writable: true, configurable: true, enumerable: true });
  const K = { corr: 1, room: 2, hall: 3, yard: 4 }; es.K = K;
  const at = (c, r) => r * n + c;
  // (side s's cells k deep from the edge, along a)
  const sideCell = (s, k, a) => (s === 0 ? [a, k] : s === 2 ? [a, n - 1 - k] : s === 1 ? [n - 1 - k, a] : [k, a]);
  // ---- 1. the turbine hall: tD deep along side tS, the whole length
  const hall = { c0: 0, r0: 0, w: n, h: n };
  if (tS === 0) Object.assign(hall, { h: tD }); else if (tS === 2) Object.assign(hall, { r0: n - tD, h: tD }); else if (tS === 1) Object.assign(hall, { c0: n - tD, w: tD }); else Object.assign(hall, { w: tD });
  M.carveRoom(map, hall.c0, hall.r0, hall.w, hall.h);
  map.rooms.push({ ...hall, hall: true, kind: 'turbine' });
  for (let r = hall.r0; r < hall.r0 + hall.h; r++) for (let c = hall.c0; c < hall.c0 + hall.w; c++) { es.kind[at(c, r)] = K.hall; es.roomAt[at(c, r)] = 0; }
  // its railing: the outside wall along it, but a cell at each end (KIND.crate: solid, drawn by the props)
  for (let a = 1; a < n - 1; a++) { const [c, r] = sideCell(tS, 0, a); setWall(map, c, r, tS, 1, M.KIND.crate); es.rail.push([c, r]); }
  // its bays: a pier wall out from its inside wall every three or four cells (the walkway along the railing stays open)
  es.piers = [];
  for (let a = 2 + Math.floor(rnd() * 2); a < n - 2; a += 3 + Math.floor(rnd() * 2)) {
    for (let k = 1; k < tD; k++) { const [c, r] = sideCell(tS, k, a); setWall(map, c, r, tS % 2 === 0 ? 1 : 2, 1); }
    es.piers.push(a);
  }
  // the turbine sets beyond it: one every ~11 m of railing
  { const L = (n - 2) * C; const k = Math.max(2, Math.round(L / 12)); const len = L / k; for (let j = 0; j < k; j++) es.turbines.push({ a0: C + j * len + 0.8, a1: C + (j + 1) * len - 0.8 }); }
  // ---- 2. the yard's walkway: a cell deep along side yS, between the turbine hall and the far corner
  const ya = yS % 2 === tS % 2 ? [0, n] : (tS === 0 || tS === 3 ? [tD, n] : [0, n - tD]);
  const yard = [];
  for (let a = ya[0]; a < ya[1]; a++) { const [c, r] = sideCell(yS, 0, a); if (es.kind[at(c, r)]) continue; es.kind[at(c, r)] = K.yard; yard.push([c, r]); }
  for (let k = 0; k + 1 < yard.length; k++) { const [c, r] = yard[k]; const [c2, r2] = yard[k + 1]; setWall(map, c, r, DIRS.findIndex(([dx, dz]) => c + dx === c2 && r + dz === r2), 0); }
  // its fence (and a transformer bay behind every two or three cells of it)
  for (let k = 1; k < yard.length - 1; k++) { const [c, r] = yard[k]; setWall(map, c, r, yS, 1, M.KIND.crate); es.fence.push([c, r]); }
  { const L = es.fence.length * C; const nb = Math.max(2, Math.round(L / 7.5)); const len = L / nb; const a0 = (yS % 2 ? es.fence[0][1] : es.fence[0][0]) * C; for (let j = 0; j < nb; j++) es.bays.push({ a0: a0 + j * len + 0.6, a1: a0 + (j + 1) * len - 0.6 }); }
  es.yard = yard;
  // ---- 3. inside: what's left, split into blocks by corridors (each cut a corridor its whole length)
  let c0 = 0; let r0 = 0; let c1 = n; let r1 = n; // (exclusive)
  if (tS === 0) r0 = tD; else if (tS === 2) r1 = n - tD; else if (tS === 1) c1 = n - tD; else c0 = tD;
  if (yS === 0) r0 = Math.max(r0, 1); else if (yS === 2) r1 = Math.min(r1, n - 1); else if (yS === 1) c1 = Math.min(c1, n - 1); else c0 = Math.max(c0, 1);
  const leaves = [];
  const go = (a0, b0, w, h, d) => {
    const area = w * h;
    const vert = w > h * 1.2 ? true : h > w * 1.2 ? false : rnd() < 0.5;
    const L = vert ? w : h;
    if (L < 5 || (area <= 12 && d >= 1) || (area <= 18 && d >= 2 && rnd() < 0.5)) { leaves.push({ c0: a0, r0: b0, w, h }); return; }
    const p = clamp(Math.round(2 + (L - 5) * (0.3 + rnd() * 0.4)), 2, L - 3);
    if (vert) { for (let r = b0; r < b0 + h; r++) es.kind[at(a0 + p, r)] = K.corr; go(a0, b0, p, h, d + 1); go(a0 + p + 1, b0, w - p - 1, h, d + 1); } else { for (let c = a0; c < a0 + w; c++) es.kind[at(c, b0 + p)] = K.corr; go(a0, b0, w, p, d + 1); go(a0, b0 + p + 1, w, h - p - 1, d + 1); }
  };
  go(c0, r0, c1 - c0, r1 - r0, 0);
  // the corridors: open to every corridor cell beside them, and to the yard's walkway where they meet it
  eachCell(map, (c, r, i) => {
    if (es.kind[i] !== K.corr) return;
    for (const d of [1, 2]) { const c2 = c + DIRS[d][0]; const r2 = r + DIRS[d][1]; if (inside(map, c2, r2) && es.kind[at(c2, r2)] === K.corr) setWall(map, c, r, d, 0); }
    for (let d = 0; d < 4; d++) { const c2 = c + DIRS[d][0]; const r2 = r + DIRS[d][1]; if (inside(map, c2, r2) && es.kind[at(c2, r2)] === K.yard) setWall(map, c, r, d, 0); }
  });
  // which corridors are cable tunnels: whole straight runs, about two in five
  eachCell(map, (c, r, i) => { if (es.kind[i] === K.corr && hash2(c >> 2, r >> 2, X.ns + 61) < 0.42) es.tunnel[i] = 1; });
  // ---- 4. the blocks: what each is (the biggest the control room; then switchgear, the battery room, a pump room,
  // the workshop, the shift office, stores), each a room with doors onto the corridors beside it
  const order = leaves.slice().sort((a, b) => b.w * b.h - a.w * a.h);
  const kinds = new Map();
  if (order.length) kinds.set(order[0], 'control');
  const plan = ['switch', 'battery', 'switch', 'pump', 'workshop', 'office', 'switch', 'relay', 'store', 'battery', 'pump', 'switch'];
  let pk = 0;
  for (const l of order) if (!kinds.has(l)) kinds.set(l, plan[(pk++ + ri(0, 1)) % plan.length]);
  for (const l of leaves) {
    const kind = kinds.get(l);
    M.carveRoom(map, l.c0, l.r0, l.w, l.h);
    const k = map.rooms.length; map.rooms.push({ c0: l.c0, r0: l.r0, w: l.w, h: l.h, hall: false, kind, doors: [] });
    for (let r = l.r0; r < l.r0 + l.h; r++) for (let c = l.c0; c < l.c0 + l.w; c++) { es.kind[at(c, r)] = K.room; es.roomAt[at(c, r)] = k; }
  }
  // doors: onto corridors (or the yard), one or two, spread out; a block with none, onto the turbine hall or a neighbour
  map.rooms.forEach((rm, k) => {
    if (k === 0) return;
    const rim = [];
    for (let r = rm.r0; r < rm.r0 + rm.h; r++) for (let c = rm.c0; c < rm.c0 + rm.w; c++) for (let d = 0; d < 4; d++) {
      const c2 = c + DIRS[d][0]; const r2 = r + DIRS[d][1];
      if (!inside(map, c2, r2) || es.roomAt[at(c2, r2)] === k) continue;
      rim.push({ c, r, d, to: es.kind[at(c2, r2)] });
    }
    const corr = rim.filter((e) => e.to === K.corr || e.to === K.yard);
    const want = rm.w * rm.h >= 9 ? 2 : 1;
    const pool = corr.length ? corr : rim.filter((e) => e.to === K.hall).length ? rim.filter((e) => e.to === K.hall) : rim;
    const picked = [];
    for (let t = 0; t < 12 && picked.length < want && pool.length; t++) {
      const e = pool[Math.floor(rnd() * pool.length)];
      if (picked.some((p) => Math.abs(p.c - e.c) + Math.abs(p.r - e.r) < 2)) continue;
      picked.push(e);
    }
    for (const e of picked) { setWall(map, e.c, e.r, e.d, 0); rm.doors.push([e.c, e.r, e.d]); }
  });
  // the turbine hall's ways in: where a corridor meets it, and two or three more onto rooms
  {
    const inn = (tS + 2) % 4; const cand = [];
    for (let a = 0; a < n; a++) { const [c, r] = sideCell(tS, tD - 1, a); const c2 = c + DIRS[inn][0]; const r2 = r + DIRS[inn][1]; if (!inside(map, c2, r2)) continue; const kd = es.kind[at(c2, r2)]; if (kd === K.corr || kd === K.yard) setWall(map, c, r, inn, 0); else if (kd === K.room) cand.push([c, r]); }
    for (let t = 0; t < 2 + (n >= 23 ? 1 : 0) && cand.length; t++) { const [c, r] = cand.splice(Math.floor(rnd() * cand.length), 1)[0]; setWall(map, c, r, inn, 0); const rm = map.rooms[es.roomAt[at(c + DIRS[inn][0], r + DIRS[inn][1])]]; if (rm) rm.doors.push([c + DIRS[inn][0], r + DIRS[inn][1], tS]); }
  }
  if (!allReached(map)) connectAll(map, rnd);
  stationLight(map, X);
  const starts = map.rooms.filter((rm) => ROOMY.includes(rm.kind) && rm.w >= 2 && rm.h >= 2);
  return starts.length ? starts : map.rooms.filter((rm) => !rm.hall && rm.w >= 2 && rm.h >= 2);
}

/** The light: the corridors dim and patchy (some dead, some flickering), the tunnels darker; the control room under
 *  cold tubes; the switchgear and battery rooms dim; the turbine hall under sodium; the yard's walkway in the
 *  floodlights' orange from outside. Palette (theme): 0 warm tube, 1 cold white, 2 sodium. */
function stationLight(map, X) {
  const { rnd, ns, dk } = X; const es = map.es;
  eachCell(map, (c, r, i) => {
    const v = vnoise(c, r, 3.5, ns) * 0.7 + vnoise(c, r, 1.5, ns + 7) * 0.3;
    const kd = es.kind[i]; map.flick[i] = 0; map.lamp[i] = 0;
    if (kd === es.K.hall) { map.light[i] = v < 0.2 + dk ? 0.12 : 0.5 + rnd() * 0.08; map.flick[i] = rnd() < 0.15 ? 1 : 0; map.lamp[i] = 2; } else if (kd === es.K.yard) { map.light[i] = 0.3 + rnd() * 0.06; map.lamp[i] = 2; map.flick[i] = rnd() < 0.2 ? 1 : 0; } else if (kd === es.K.corr) {
      const tun = es.tunnel[i];
      if (v < 0.3 + dk) { map.light[i] = 0.025; map.flick[i] = rnd() < 0.25 ? 2 : 0; } else if (rnd() < (tun ? 0.3 : 0.45) - dk) { map.light[i] = 0.36 + rnd() * 0.22; map.flick[i] = rnd() < 0.45 ? 1 : 0; } else { map.light[i] = 0.06 + rnd() * 0.06; }
    } else {
      const rm = map.rooms[es.roomAt[i]];
      const base = { control: 0.5, switch: 0.34, battery: 0.3, pump: 0.32, workshop: 0.42, office: 0.4, relay: 0.3, store: 0.22 }[rm.kind] ?? 0.3;
      const dead = hash2(rm.c0, rm.r0, ns + 13) < 0.18 + dk;
      map.light[i] = dead ? 0.04 : base + rnd() * 0.06; map.flick[i] = !dead && rnd() < 0.3 ? 1 : 0;
      map.lamp[i] = rm.kind === 'workshop' || rm.kind === 'office' ? 0 : 1;
    }
    const t = vnoise(c + 50, r + 50, 5, ns + 3); map.tint[i] = t > 0.66 ? 1 : t < 0.3 ? 2 : 0;
    map.damp[i] = clamp((vnoise(c + 90, r, 3, ns + 11) - 0.62) * 2, 0, 1) * (kd === es.K.room && map.rooms[es.roomAt[i]].kind === 'pump' ? 1.6 : 0.6);
  });
}

// ------------------------------------------------------------------ the machinery, and what's lying about
// (local metres: x across, y up, z depth; −z its back, against the wall. fixed: far too big to lift)
const GREY = [0.52, 0.54, 0.52]; const DGREY = [0.24, 0.25, 0.25]; const BEIGE = [0.78, 0.76, 0.68]; const YEL = [0.86, 0.68, 0.12];
const RED = [0.72, 0.1, 0.08]; const BLK = [0.07, 0.07, 0.07]; const GRN = [0.32, 0.46, 0.38];
const OWN = {
  hardhats: {
    name: 'hard hats on a stand', icon: '⛑️', size: [0.5, 1.5, 0.42], hp: 120, mat: 'metal',
    col: [DGREY, YEL, [0.92, 0.92, 0.9], RED],
    parts: [['box', 0, 0.02, 0, 0.5, 0.04, 0.42, 0], ['cyl', 0, 0.04, 0, 0.025, 1.3, 0, 0.025, 6], ...[[0.17, 1.28, 1], [-0.17, 1.15, 2], [0.17, 0.95, 3], [-0.17, 0.78, 1]].flatMap(([x, y, k]) => [['box', x * 0.6, y - 0.04, 0, 0.18, 0.02, 0.02, 0], ['cyl', x, y, 0, 0.13, 0.11, k, 0.07, 10], ['cyl', x, y - 0.015, 0, 0.16, 0.015, k, 0.16, 10]])],
  },
  fusecrate: {
    name: 'crate of spare fuses', icon: '📦', size: [0.6, 0.4, 0.42], hp: 110, mat: 'wood',
    col: [[0.6, 0.45, 0.28], [0.85, 0.84, 0.8], [0.7, 0.2, 0.12], [0.2, 0.2, 0.2]],
    parts: [['box', 0, 0.16, 0, 0.6, 0.32, 0.42, 0], ['box', 0, 0.322, 0, 0.56, 0.004, 0.38, 3], ...[-0.2, -0.07, 0.06, 0.19].flatMap((x, k) => [['cyl', x, 0.3, -0.08, 0.035, 0.1, 1, 0.035, 8], ['cyl', x, 0.3, 0.08, 0.035, 0.1, k % 2 ? 2 : 1, 0.035, 8]]), ['box', 0, 0.16, 0.212, 0.3, 0.1, 0.004, 2]],
  },
  ladder: {
    name: 'stepladder', icon: '🪜', size: [0.5, 1.7, 0.75], hp: 140, mat: 'metal', heavy: true,
    col: [[0.75, 0.76, 0.78], [0.86, 0.68, 0.12], [0.2, 0.2, 0.22]],
    parts: [['box', -0.22, 0.82, 0.12, 0.04, 1.7, 0.05, 0, 0.17], ['box', 0.22, 0.82, 0.12, 0.04, 1.7, 0.05, 0, 0.17], ['box', -0.22, 0.82, -0.2, 0.035, 1.66, 0.04, 0, -0.2], ['box', 0.22, 0.82, -0.2, 0.035, 1.66, 0.04, 0, -0.2], ...[0.3, 0.65, 1.0, 1.35].map((y) => ['box', 0, y, 0.24 - y * 0.17, 0.44, 0.03, 0.1, 1]), ['box', 0, 1.67, -0.03, 0.46, 0.05, 0.22, 2]],
  },
  extinguisher: {
    name: 'fire extinguisher', icon: '🧯', size: [0.28, 0.64, 0.28], hp: 90, mat: 'metal',
    col: [RED, BLK, [0.85, 0.85, 0.8], [0.12, 0.12, 0.6]],
    parts: [['cyl', 0, 0, 0, 0.09, 0.5, 0, 0.09, 12], ['cyl', 0, 0.5, 0, 0.09, 0.05, 0, 0.04, 12], ['box', 0, 0.57, 0, 0.05, 0.05, 0.05, 1], ['box', 0.06, 0.58, 0, 0.12, 0.02, 0.03, 1], ['box', 0, 0.3, 0.091, 0.1, 0.12, 0.004, 2], ['box', 0, 0.22, 0.092, 0.1, 0.03, 0.004, 3], ['cyl', -0.07, 0.3, 0.05, 0.012, 0.25, 1]],
  },
  toolcart: {
    name: 'tool trolley', icon: '🛒', size: [0.7, 0.95, 0.45], hp: 260, mat: 'metal', heavy: true,
    col: [RED, DGREY, [0.7, 0.7, 0.72], BLK, YEL],
    parts: [['box', 0, 0.5, 0, 0.7, 0.66, 0.45, 0], ...[0.3, 0.5, 0.7].map((y) => ['box', 0, y, 0.227, 0.64, 0.004, 0.004, 1]), ['box', 0, 0.85, 0, 0.72, 0.04, 0.47, 1], ['box', 0.42, 0.75, 0, 0.03, 0.03, 0.4, 2], ['box', -0.15, 0.89, 0.05, 0.3, 0.05, 0.08, 4], ['box', 0.12, 0.9, -0.08, 0.06, 0.06, 0.2, 3], ...[[-0.3, -0.18], [0.3, -0.18], [-0.3, 0.18], [0.3, 0.18]].map(([x, z]) => ['cyl', x, 0, z, 0.05, 0.16, 3, 0.05, 8])],
  },
  switchgear: {
    name: 'switchgear panel', icon: '🎛️', size: [1.6, 2.1, 0.7], hp: 900, mat: 'metal', heavy: true, fixed: true,
    col: [[0.6, 0.64, 0.62], [0.48, 0.52, 0.5], BLK, YEL, [0.1, 0.5, 0.15], RED, [0.86, 0.86, 0.82]],
    parts: [
      ['box', 0, 1.0, 0, 1.6, 2.0, 0.68, 0], ['box', 0, 2.05, 0, 1.62, 0.1, 0.7, 1], ['box', 0, 0.05, 0.01, 1.62, 0.1, 0.7, 2],
      ...[-0.4, 0.4].flatMap((x) => [['box', x, 1.05, 0.342, 0.74, 1.8, 0.006, 1], ['box', x + 0.3, 1.05, 0.352, 0.04, 0.2, 0.03, 2], ['box', x, 1.65, 0.348, 0.3, 0.16, 0.004, 6], ['box', x - 0.15, 1.3, 0.35, 0.08, 0.08, 0.02, 4], ['box', x - 0.02, 1.3, 0.35, 0.08, 0.08, 0.02, 5], ['box', x, 0.6, 0.348, 0.5, 0.06, 0.004, 3]]),
    ],
  },
  console: {
    name: 'control console', icon: '🖥️', size: [1.6, 1.25, 0.8], hp: 700, mat: 'metal', heavy: true, fixed: true,
    col: [BEIGE, [0.66, 0.64, 0.58], BLK, [0.1, 0.18, 0.12], [0.85, 0.75, 0.2], RED, [0.2, 0.6, 0.3], [0.9, 0.9, 0.86]],
    parts: [
      ['box', 0, 0.4, 0, 1.6, 0.8, 0.8, 0], ['box', 0, 0.84, 0.05, 1.62, 0.12, 0.74, 1, 0.35], ['box', 0, 1.0, -0.28, 1.6, 0.5, 0.24, 1],
      ...[-0.52, 0, 0.52].flatMap((x) => [['box', x, 1.02, -0.155, 0.4, 0.3, 0.004, 3, -0.15], ['box', x, 0.88, 0.23, 0.38, 0.01, 0.2, 2, 0.35]]),
      ...[-0.66, -0.4, -0.13, 0.13, 0.4, 0.66].map((x, k) => ['cyl', x, 0.88, 0.05, 0.025, 0.04, [4, 5, 6][k % 3], 0.025, 8]),
      ['box', 0, 0.7, 0.402, 1.5, 0.02, 0.004, 7],
    ],
  },
  relay: {
    name: 'relay cabinet', icon: '🗄️', size: [0.8, 2.2, 0.6], hp: 600, mat: 'metal', heavy: true, fixed: true,
    col: [[0.42, 0.48, 0.44], [0.32, 0.36, 0.34], BLK, [0.86, 0.86, 0.82], [0.85, 0.75, 0.2]],
    parts: [['box', 0, 1.1, 0, 0.8, 2.2, 0.6, 0], ['box', 0, 1.1, 0.302, 0.72, 2.0, 0.006, 1], ...[0.5, 0.9, 1.3, 1.7].flatMap((y) => [['box', 0, y, 0.308, 0.6, 0.22, 0.004, 3], ['cyl', -0.2, y, 0.31, 0.04, 0.02, 4, 0.04, 8], ['cyl', 0.2, y, 0.31, 0.04, 0.02, 2, 0.04, 8]]), ['box', 0.32, 1.1, 0.32, 0.03, 0.18, 0.03, 2]],
  },
  battery: {
    name: 'battery rack', icon: '🔋', size: [1.6, 1.5, 0.6], hp: 800, mat: 'metal', heavy: true, fixed: true,
    col: [[0.35, 0.36, 0.4], [0.88, 0.86, 0.8], [0.12, 0.12, 0.12], RED, [0.6, 0.6, 0.6]],
    parts: [['box', -0.78, 0.75, 0, 0.04, 1.5, 0.6, 0], ['box', 0.78, 0.75, 0, 0.04, 1.5, 0.6, 0], ...[0.08, 0.58, 1.08].flatMap((y) => [['box', 0, y, 0, 1.56, 0.04, 0.6, 0], ...[-0.56, -0.19, 0.19, 0.56].flatMap((x) => [['box', x, y + 0.2, 0, 0.32, 0.36, 0.5, 1], ['cyl', x - 0.08, y + 0.38, 0.1, 0.025, 0.04, 2, 0.025, 6], ['cyl', x + 0.08, y + 0.38, 0.1, 0.025, 0.04, 3, 0.025, 6]]), ['box', 0, y + 0.42, 0.1, 1.4, 0.015, 0.03, 4]])],
  },
  pump: {
    name: 'water pump', icon: '⚙️', size: [1.4, 1.2, 0.85], hp: 900, mat: 'metal', heavy: true, fixed: true,
    col: [[0.18, 0.36, 0.55], [0.3, 0.3, 0.32], [0.62, 0.62, 0.6], YEL],
    parts: [['box', 0, 0.12, 0, 1.4, 0.24, 0.85, 1], ['cyl', -0.3, 0.24, 0, 0.36, 0.7, 0, 0.36, 14], ['box', 0.35, 0.55, 0, 0.62, 0.55, 0.5, 0], ['box', 0.35, 0.86, 0, 0.5, 0.06, 0.4, 2], ['cyl', -0.3, 0.94, 0, 0.12, 0.26, 2, 0.12, 10], ['box', 0.06, 0.55, 0, 0.12, 0.12, 0.12, 3]],
  },
  bench: {
    name: 'workbench', icon: '🛠️', size: [1.6, 1.0, 0.7], hp: 380, mat: 'wood', heavy: true, fixed: true,
    col: [[0.6, 0.45, 0.28], [0.25, 0.3, 0.38], [0.3, 0.3, 0.32], RED, [0.55, 0.55, 0.55]],
    parts: [['box', 0, 0.9, 0, 1.6, 0.06, 0.7, 0], ...[[-0.74, -0.3], [0.74, -0.3], [-0.74, 0.3], [0.74, 0.3]].map(([x, z]) => ['box', x, 0.44, z, 0.06, 0.88, 0.06, 2]), ['box', 0, 0.2, 0, 1.5, 0.03, 0.6, 2], ['box', 0.5, 0.97, -0.1, 0.3, 0.1, 0.2, 1], ['box', -0.4, 0.95, 0.1, 0.25, 0.06, 0.12, 3], ['box', -0.05, 0.94, -0.15, 0.4, 0.03, 0.06, 4]],
  },
  shelf: {
    name: 'steel shelving', icon: '🗃️', size: [1.0, 1.9, 0.45], hp: 350, mat: 'metal', heavy: true, fixed: true,
    col: [[0.3, 0.33, 0.36], [0.55, 0.58, 0.6], [0.62, 0.47, 0.29], [0.2, 0.42, 0.7], [0.78, 0.7, 0.5]],
    parts: [['box', -0.48, 0.95, -0.2, 0.04, 1.9, 0.04, 0], ['box', 0.48, 0.95, -0.2, 0.04, 1.9, 0.04, 0], ['box', -0.48, 0.95, 0.2, 0.04, 1.9, 0.04, 0], ['box', 0.48, 0.95, 0.2, 0.04, 1.9, 0.04, 0], ...[0.1, 0.55, 1.0, 1.45, 1.88].map((y) => ['box', 0, y, 0, 0.98, 0.025, 0.44, 1]), ['box', -0.2, 0.25, 0, 0.42, 0.28, 0.36, 2], ['box', 0.25, 0.7, 0, 0.36, 0.26, 0.34, 3], ['box', -0.18, 1.15, 0, 0.5, 0.26, 0.36, 4]],
  },
  lockers: {
    name: 'lockers', icon: '🚪', size: [0.9, 1.85, 0.45], hp: 450, mat: 'metal', heavy: true, fixed: true,
    col: [[0.3, 0.4, 0.5], [0.35, 0.46, 0.57], BLK, [0.72, 0.72, 0.7]],
    parts: [['box', 0, 0.925, 0, 0.9, 1.85, 0.45, 0], ...[-0.3, 0, 0.3].flatMap((x) => [['box', x, 0.95, 0.227, 0.28, 1.72, 0.004, 1], ['box', x, 1.68, 0.23, 0.18, 0.12, 0.004, 2], ['box', x + 0.1, 1.0, 0.235, 0.025, 0.12, 0.014, 3]])],
  },
  sdesk: {
    name: 'desk', icon: '🖥️', size: [1.2, 1.1, 0.65], hp: 300, mat: 'metal', heavy: true, fixed: true,
    col: [[0.55, 0.56, 0.54], [0.34, 0.34, 0.36], BLK, [0.1, 0.16, 0.12], [0.88, 0.87, 0.82], [0.85, 0.75, 0.2]],
    parts: [['box', 0, 0.74, 0, 1.2, 0.04, 0.65, 0], ['box', -0.42, 0.37, 0, 0.34, 0.72, 0.6, 1], ['box', 0.56, 0.37, 0, 0.04, 0.72, 0.6, 1], ['box', 0.15, 0.95, -0.15, 0.5, 0.38, 0.38, 4], ['box', 0.15, 0.97, 0.042, 0.4, 0.28, 0.004, 3], ['box', 0.15, 0.765, 0.15, 0.44, 0.02, 0.16, 2], ['box', -0.4, 0.8, 0.1, 0.22, 0.08, 0.3, 5]],
  },
};

/** Where the machinery goes (objects.place): switchgear lineups down the switch rooms' long walls, the control room's
 *  consoles (a row, facing the mimic board) and relay cabinets, battery racks, pumps, benches and shelving, desks and
 *  lockers. */
function equip(map, rnd) {
  const out = []; const es = map.es; if (!es) return out;
  const SZ = (k) => (OWN[k] ? OWN[k].size : k === 'chair' ? [0.6, 0.98, 0.6] : [0.6, 1, 0.6]);
  const wallOn = (c, r, d) => M.wallAt(map, c, r, d) && M.edgeKind(map, c, r, d) === M.KIND.wall;
  const put = (c, r, d, k, along = 0, out2 = 0) => {
    const s = SZ(k); const [dx, dz] = DIRS[d]; const off = C / 2 - HW - s[2] / 2 - 0.04 - out2; const ax = d % 2 ? [0, 1] : [1, 0];
    out.push({ k, x: (c + 0.5) * C + dx * off + ax[0] * along, z: (r + 0.5) * C + dz * off + ax[1] * along, yaw: BACK[d] });
  };
  for (const rm of map.rooms) {
    if (rm.kind === 'turbine') continue;
    const cells = []; for (let r = rm.r0; r < rm.r0 + rm.h; r++) for (let c = rm.c0; c < rm.c0 + rm.w; c++) cells.push([c, r]);
    const isDoor = (c, r) => rm.doors.some(([a, b]) => a === c && b === r);
    for (const [c, r] of cells) {
      const ws = [0, 1, 2, 3].filter((d) => wallOn(c, r, d));
      if (!ws.length || isDoor(c, r)) continue;
      const d = ws[Math.floor(rnd() * ws.length)];
      const k = { switch: 'switchgear', control: 'relay', battery: 'battery', pump: rnd() < 0.5 ? 'pump' : 'shelf', workshop: rnd() < 0.6 ? 'bench' : 'shelf', office: rnd() < 0.6 ? 'sdesk' : 'lockers', relay: 'relay', store: 'shelf' }[rm.kind];
      if (!k || rnd() < (rm.kind === 'switch' || rm.kind === 'battery' ? 0.12 : 0.35)) continue;
      put(c, r, d, k, (rnd() - 0.5) * (C - SZ(k)[0] - 0.4));
      if (k === 'sdesk' && rnd() < 0.8) put(c, r, d, 'chair', 0, 0.75);
    }
    // the control room: a row of consoles across its middle (a chair at each), facing the wall with the mimic board
    if (rm.kind === 'control' && rm.w >= 3 && rm.h >= 3) {
      const alongX = rm.w >= rm.h; const mid = alongX ? rm.r0 + Math.floor(rm.h / 2) : rm.c0 + Math.floor(rm.w / 2);
      for (let k = 1; k < (alongX ? rm.w : rm.h) - 1; k++) {
        const c = alongX ? rm.c0 + k : mid; const r = alongX ? mid : rm.r0 + k;
        out.push({ k: 'console', x: M.center(c), z: M.center(r), yaw: alongX ? BACK[2] : BACK[1] });
        out.push({ k: 'chair', x: M.center(c) + (alongX ? 0 : -0.79), z: M.center(r) + (alongX ? -0.79 : 0), yaw: alongX ? BACK[2] : BACK[1] });
      }
    }
  }
  return out;
}

/** Nothing natural on the turbine hall's walkway lines or the yard's walkway (it's a cell wide: a cone at most). */
function keepClear(map, rc) {
  const es = map.es; if (!es) return false;
  const c0 = Math.floor(rc[0] / C); const c1 = Math.floor(rc[2] / C); const r0 = Math.floor(rc[1] / C); const r1 = Math.floor(rc[3] / C);
  for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) if (!inside(map, c, r) || es.kind[r * map.cols + c] === es.K.yard) return true;
  return false;
}

export const stationLayout = {
  build: (map, X) => buildStation(map, X),
  // (the way out of a one-floor round: a door in a plain stretch of the outside wall, never the railing or the fence)
  exitOk: (map, c, r, d) => M.edgeKind(map, c, r, d) === M.KIND.wall,
};


// ------------------------------------------------------------------ outside the walls (the turbine floor, the yard)
/** A point beyond side s's outside wall: `along` it (metres), `out` from it, y up. */
const beyond = (map, s, along, out, y) => (s === 0 ? [along, y, -out] : s === 2 ? [along, y, map.D + out] : s === 1 ? [map.W + out, y, along] : [-out, y, along]);
/** The turbine sets' parts along their length (metres from a0): HP casing, LP casing, generator, exciter; and where
 *  their couplings are (they spin: fx). */
function turbineParts(t) {
  const L = t.a1 - t.a0; const k = L / 11;
  return { hp: [0, 2.4 * k], lp: [2.7 * k, 6.2 * k], gen: [6.6 * k, 10 * k], exc: [10.2 * k, 11 * k], cups: [2.55 * k, 6.4 * k, 10.1 * k], out: 5.5, y: 0.5 };
}
/** Where each transformer's bushings are (their tops: arcs jump between them): [[x, y, z] × 3] per bay. */
function bushings(map, es, b) {
  const mid = (b.a0 + b.a1) / 2; return [-0.7, 0, 0.7].map((d) => beyond(map, es.yS, mid + d, 3.4, 3.55));
}

/** Canvas pictures: the mimic board (a single-line diagram), a row of dials, a DANGER sign, the chain-link mesh, the
 *  turbine floor's tall windows. */
function mimicTex(lib) {
  return lib.canvas('es-mimic', [512, 256], (g, w, h) => {
    g.fillStyle = '#4e5d52'; g.fillRect(0, 0, w, h); g.strokeStyle = '#2c3530'; g.lineWidth = 6; g.strokeRect(0, 0, w, h);
    g.strokeStyle = '#e8e0c8'; g.lineWidth = 4; g.beginPath(); g.moveTo(30, 70); g.lineTo(w - 30, 70); g.stroke(); // (the busbar)
    g.strokeStyle = '#d23a2a'; g.beginPath(); g.moveTo(30, 180); g.lineTo(w - 30, 180); g.stroke();
    g.fillStyle = '#e8e0c8'; g.font = 'bold 13px "Courier New", monospace, "Noto Color Emoji"'; g.fillText('132 kV BUS A', 34, 60); g.fillText('11 kV BUS B', 34, 200);
    for (let k = 0; k < 5; k++) {
      const x = 70 + k * 90; g.strokeStyle = '#e8e0c8'; g.lineWidth = 3; g.beginPath(); g.moveTo(x, 70); g.lineTo(x, 180); g.stroke();
      g.fillStyle = k % 2 ? '#2fa84f' : '#d23a2a'; g.fillRect(x - 9, 100, 18, 18);
      g.strokeStyle = '#e8e0c8'; g.beginPath(); g.arc(x, 145, 13, 0, TAU); g.stroke(); g.beginPath(); g.arc(x, 155, 13, 0, TAU); g.stroke();
      g.fillStyle = '#e8e0c8'; g.fillText(`GT${k + 1}`, x - 12, 232);
    }
  });
}
function dialsTex(lib) {
  return lib.canvas('es-dials', [512, 128], (g, w, h, r) => {
    g.fillStyle = '#2a2d2b'; g.fillRect(0, 0, w, h);
    for (let k = 0; k < 5; k++) {
      const x = 52 + k * 102; const y = h / 2;
      g.fillStyle = '#e8e4d8'; g.beginPath(); g.arc(x, y, 42, 0, TAU); g.fill(); g.strokeStyle = '#111'; g.lineWidth = 2;
      for (let j = 0; j <= 10; j++) { const a = Math.PI * 0.8 + (j / 10) * Math.PI * 1.4; g.beginPath(); g.moveTo(x + Math.cos(a) * 32, y + Math.sin(a) * 32); g.lineTo(x + Math.cos(a) * 39, y + Math.sin(a) * 39); g.stroke(); }
      g.fillStyle = '#b4171c'; g.beginPath(); g.arc(x, y, 39, Math.PI * 1.9, Math.PI * 2.2); g.lineTo(x, y); g.fill();
      const a = Math.PI * 0.8 + (0.2 + r() * 0.6) * Math.PI * 1.4; g.strokeStyle = '#111'; g.lineWidth = 3; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * 34, y + Math.sin(a) * 34); g.stroke();
      g.fillStyle = '#111'; g.font = 'bold 11px Arial, sans-serif, "Noto Color Emoji"'; g.textAlign = 'center'; g.fillText(['kV', 'MW', 'A', 'Hz', 'MVAr'][k], x, y + 24);
    }
  });
}
function meshTex(lib) {
  return lib.canvas('es-mesh', 128, (g, w) => {
    g.clearRect(0, 0, w, w); g.strokeStyle = 'rgba(190,195,198,1)'; g.lineWidth = 2.2;
    for (let k = -w; k < w * 2; k += 16) { g.beginPath(); g.moveTo(k, 0); g.lineTo(k + w, w); g.stroke(); g.beginPath(); g.moveTo(k + w, 0); g.lineTo(k, w); g.stroke(); }
  }, { repeat: true, srgb: false });
}
function windowsTex(lib) {
  return lib.canvas('es-windows', [256, 512], (g, w, h) => {
    g.fillStyle = '#26282a'; g.fillRect(0, 0, w, h);
    const grd = g.createLinearGradient(0, 0, 0, h); grd.addColorStop(0, '#1c2a44'); grd.addColorStop(1, '#0b1018');
    g.fillStyle = grd; g.fillRect(20, 30, w - 40, h - 60);
    g.fillStyle = '#26282a'; for (let x = 20; x < w; x += 54) g.fillRect(x, 30, 6, h - 60); for (let y = 30; y < h; y += 60) g.fillRect(20, y, w - 40, 6);
  });
}

// ------------------------------------------------------------------ decorations
function stationProps(K) {
  const { onFace, faceYaw, spans, inHole, wallPipe, plate, valve, gauge, gaugeTex, cellLit, glowMaterial } = K;
  return {
    materials(T, lib, U) {
      const cab = lib.get('cabinet'); const pipe = lib.get('pipe');
      const col = (c, o = {}) => cellLit(new T.MeshStandardMaterial({ color: c, roughness: 0.6, metalness: 0.2, vertexColors: true, ...o }), U);
      const map = (t, o = {}) => cellLit(new T.MeshStandardMaterial({ map: t, roughness: 0.6, ...o }), U);
      return {
        cable: { m: col(0xffffff, { roughness: 0.55, metalness: 0.05 }) },
        conduit: { m: col(0x8a8d88, { roughness: 0.45, metalness: 0.7 }) },
        box: { m: cellLit(new T.MeshStandardMaterial({ map: cab.map, normalMap: cab.normalMap, roughnessMap: cab.roughnessMap, roughness: 1, metalness: 0.45, vertexColors: true }), U), shadow: true },
        fuse: { m: map(lib.sign('fuse', 3), { roughness: 0.55, metalness: 0.3 }) },
        volt: { m: map(lib.sign('volt'), { roughness: 0.6 }) },
        black: { m: cellLit(new T.MeshStandardMaterial({ map: pipe.map, roughness: 0.28, metalness: 0.5, color: 0x1a1a1a, vertexColors: true }), U), shadow: true },
        green: { m: cellLit(new T.MeshStandardMaterial({ map: pipe.map, roughness: 0.4, metalness: 0.4, color: 0x5d7a62, vertexColors: true }), U) },
        valve: { m: col(0xa3241c, { roughness: 0.5, metalness: 0.3 }) },
        gauge: { m: map(gaugeTex(lib), { roughness: 0.3 }) },
        tray: { m: col(0x9a9ea0, { roughness: 0.4, metalness: 0.75 }) },
        mimic: { m: map(mimicTex(lib), { roughness: 0.5 }) },
        dials: { m: map(dialsTex(lib), { roughness: 0.35 }) },
        rail: { m: col(0xd6a514, { roughness: 0.5, metalness: 0.3 }) },
        mesh: { m: cellLit(new T.MeshStandardMaterial({ map: meshTex(lib), alphaTest: 0.5, side: T.DoubleSide, roughness: 0.5, metalness: 0.7, color: 0xb8bcbe }), U) },
        steel: { m: col(0x6f7478, { roughness: 0.45, metalness: 0.7 }) },
        casing: { m: col(0x56705e, { roughness: 0.45, metalness: 0.45 }), shadow: true },
        gen: { m: col(0x2f4f78, { roughness: 0.4, metalness: 0.45 }), shadow: true },
        concrete: { m: col(0x6c6a64, { roughness: 0.9, metalness: 0 }) },
        windows: { m: map(windowsTex(lib), { roughness: 0.3 }) },
        tank: { m: col(0x59615b, { roughness: 0.55, metalness: 0.5 }), shadow: true },
        porcelain: { m: col(0x6a3a22, { roughness: 0.25, metalness: 0.05 }) },
        gravel: { m: col(0x4a4844, { roughness: 1, metalness: 0 }) },
        wire: { m: col(0x151515, { roughness: 0.6, metalness: 0.3 }) },
        flood: { m: glowMaterial(T, U, lib.frost(), { color: 0xffb060, gain: 3.4, dim: [0.3, 0.2, 0.1] }) },
        lineY: { m: col(0xc9a227, { roughness: 0.75, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 }), order: 1 },
      };
    },
    fixed(X) {
      const { map, B } = X; const es = map.es; if (!es) return;
      const P = (along, out, y) => beyond(map, es.tS, along, out, y);
      const Q = (along, out, y) => beyond(map, es.yS, along, out, y);
      const alongT = es.tS % 2 === 0 ? [0, map.W] : [0, map.D];
      // ---- the turbine hall's railing: posts, two rails, a kick plate (on the outside wall's edges, KIND.crate)
      const yawT = es.tS % 2 === 0 ? 0 : Math.PI / 2; const yawY = es.yS % 2 === 0 ? 0 : Math.PI / 2;
      for (const [c, r] of es.rail) {
        const a = (es.tS % 2 === 0 ? c : r) * C;
        for (const y of [1.1, 0.55]) { const p = P(a + C / 2, 0, y); B.at('rail', p[0], p[2]).box(p[0], p[1], p[2], C, 0.05, 0.05, { yaw: yawT }); }
        { const p = P(a + C / 2, 0, 0.08); B.at('rail', p[0], p[2]).box(p[0], p[1], p[2], C, 0.16, 0.02, { yaw: yawT }); }
        for (const t of [0.05, 1.25]) { const p = P(a + t, 0, 0.56); B.at('rail', p[0], p[2]).box(p[0], p[1], p[2], 0.05, 1.12, 0.05, { yaw: yawT }); }
      }
      // the turbine floor, a storey down: its floor, the far wall (tall windows), the roof, the crane's rails
      const deck = -1.6; const far = 15; const roof = 10;
      const quad = (mat, a, b, c, d, n, uv = [[0, 0], [1, 0], [1, 1], [0, 1]]) => B.at(mat, (a[0] + c[0]) / 2, (a[2] + c[2]) / 2).quad([a, b, c, d], n, uv);
      const outN = DIRS[es.tS]; const nIn = [-outN[0], 0, -outN[1]];
      for (let a = alongT[0]; a < alongT[1]; a += C * 2) {
        const a1 = Math.min(alongT[1], a + C * 2);
        quad('concrete', P(a, 0, deck), P(a1, 0, deck), P(a1, far, deck), P(a, far, deck), [0, 1, 0], [[0, 0], [2, 0], [2, 6], [0, 6]]);
        quad('concrete', P(a, 0.02, deck), P(a1, 0.02, deck), P(a1, 0.02, -0.02), P(a, 0.02, -0.02), nIn.map((v) => -v));
        quad('windows', P(a, far, deck), P(a1, far, deck), P(a1, far, roof), P(a, far, roof), nIn, [[0, 0], [2, 0], [2, 3], [0, 3]]);
        quad('concrete', P(a, 0, roof), P(a1, 0, roof), P(a1, far, roof), P(a, far, roof), [0, -1, 0]);
        quad('concrete', P(a, 0.01, M.CEIL), P(a1, 0.01, M.CEIL), P(a1, 0.01, roof), P(a, 0.01, roof), nIn.map((v) => -v));
      }
      for (const out of [0.6, far - 0.6]) { const p = P((alongT[0] + alongT[1]) / 2, out, 7.6); B.at('rail', p[0], p[2]).box(p[0], p[1], p[2], alongT[1] - alongT[0], 0.5, 0.35, { yaw: yawT }); }
      // the turbine sets: a plinth each, the HP and LP casings, the generator, the exciter
      for (const t of es.turbines) {
        const tp = turbineParts(t); const o = tp.out; const y = tp.y;
        const pl = P((t.a0 + t.a1) / 2, o, (deck + y - 1.4) / 2); B.at('concrete', pl[0], pl[2]).box(pl[0], pl[1], pl[2], t.a1 - t.a0 + 0.6, y - 1.4 - deck, 3.6, { yaw: yawT });
        B.at('casing', pl[0], pl[2]).cyl(P(t.a0 + tp.hp[0], o, y), P(t.a0 + tp.hp[1], o, y), 1.1, { r2: 1.45, segs: 20, caps: true });
        { const a = t.a0 + (tp.lp[0] + tp.lp[1]) / 2; const p = P(a, o, y - 0.1); B.at('casing', p[0], p[2]).box(p[0], p[1], p[2], tp.lp[1] - tp.lp[0], 2.9, 3.4, { yaw: yawT }); const q = P(a, o, y + 1.4); B.at('casing', q[0], q[2]).cyl(P(t.a0 + tp.lp[0], o, y + 1.0), P(t.a0 + tp.lp[1], o, y + 1.0), 1.25, { segs: 20, caps: true }); void q; }
        B.at('gen', pl[0], pl[2]).cyl(P(t.a0 + tp.gen[0], o, y - 0.1), P(t.a0 + tp.gen[1], o, y - 0.1), 1.35, { segs: 22, caps: true });
        B.at('gen', pl[0], pl[2]).cyl(P(t.a0 + tp.exc[0], o, y - 0.3), P(t.a0 + tp.exc[1], o, y - 0.3), 0.7, { segs: 16, caps: true });
        // the steam pipes up into the roof, the walkway round it
        for (const e of [-1, 1]) B.at('green', pl[0], pl[2]).cyl(P(t.a0 + tp.hp[1] * 0.5, o + e * 1.0, y + 1.2), P(t.a0 + tp.hp[1] * 0.5, o + e * 1.0, roof), 0.32, { segs: 12 });
        for (const out of [o - 2.3, o + 2.3]) { const p = P((t.a0 + t.a1) / 2, out, y - 1.35); B.at('rail', p[0], p[2]).box(p[0], p[1] + 1.0, p[2], t.a1 - t.a0, 0.05, 0.05, { yaw: yawT }); B.at('steel', p[0], p[2]).box(p[0], p[1], p[2], t.a1 - t.a0, 0.06, 0.9, { yaw: yawT }); }
      }
      // ---- the yard: the fence (posts, mesh, three strands of wire on top), the gravel, the transformers and their fire walls
      for (const [c, r] of es.fence) {
        const a = (es.yS % 2 === 0 ? c : r) * C;
        const m0 = Q(a, 0, 0); const m1 = Q(a + C, 0, 0);
        B.at('mesh', m0[0], m0[2]).quad([m0, m1, [m1[0], 2.6, m1[2]], [m0[0], 2.6, m0[2]]], [-DIRS[es.yS][0], 0, -DIRS[es.yS][1]], [[0, 0], [C / 0.6, 0], [C / 0.6, 2.6 / 0.6], [0, 2.6 / 0.6]]);
        { const p = Q(a, 0, 1.4); B.at('steel', p[0], p[2]).cyl([p[0], 0, p[2]], [p[0], 2.9, p[2]], 0.04, { segs: 8 }); }
        for (const y of [2.62, 2.78, 2.94]) { const p0 = Q(a, 0.05, y); const p1 = Q(a + C, 0.05, y); B.at('wire', p0[0], p0[2]).cyl(p0, p1, 0.006, { segs: 3 }); }
        const g0 = Q(a, 0.02, 0.01); const g1 = Q(a + C, 0.02, 0.01); const g2 = Q(a + C, 14, 0.01); const g3 = Q(a, 14, 0.01);
        B.at('gravel', g0[0], g0[2]).quad([g0, g1, g2, g3], [0, 1, 0], [[0, 0], [1, 0], [1, 6], [0, 6]]);
      }
      for (const b of es.bays) {
        const mid = (b.a0 + b.a1) / 2; const tk = Q(mid, 3.4, 1.35);
        B.at('concrete', tk[0], tk[2]).box(tk[0], 0.15, tk[2], b.a1 - b.a0 - 0.4, 0.3, 4.2, { yaw: yawY }); // (the bund)
        B.at('tank', tk[0], tk[2]).box(tk[0], 1.45, tk[2], 2.6, 2.3, 1.9, { yaw: yawY });
        for (const e of [-1, 1]) for (let f = 0; f < 9; f++) { const p = Q(mid - 1.2 + f * 0.3, 3.4 + e * 1.25, 1.35); B.at('tank', p[0], p[2]).box(p[0], p[1], p[2], 0.05, 2.1, 0.6, { yaw: yawY }); } // (the radiator fins)
        { const p0 = Q(mid - 1.0, 3.0, 3.05); const p1 = Q(mid + 1.0, 3.0, 3.05); B.at('tank', p0[0], p0[2]).cyl(p0, p1, 0.32, { segs: 12, caps: true }); } // (the conservator)
        for (const top of bushings(map, es, b)) { B.at('porcelain', top[0], top[2]).cyl([top[0], 2.6, top[2]], [top[0], top[1] - 0.06, top[2]], 0.09, { segs: 10 }); for (let k = 0; k < 6; k++) B.at('porcelain', top[0], top[2]).cyl([top[0], 2.68 + k * 0.14, top[2]], [top[0], 2.72 + k * 0.14, top[2]], 0.17, { segs: 10, caps: true }); B.at('steel', top[0], top[2]).cyl([top[0], top[1] - 0.06, top[2]], [top[0], top[1] + 0.06, top[2]], 0.05, { segs: 8, caps: true }); }
        { const p = Q(b.a1 + 0.6, 3.6, 2.0); B.at('concrete', p[0], p[2]).box(p[0], p[1], p[2], 0.3, 4.0, 5.0, { yaw: yawY }); } // (the fire wall)
        { const p = Q(mid, 7.5, 0); B.at('steel', p[0], p[2]).cyl([p[0], 0, p[2]], [p[0], 7.2, p[2]], 0.12, { segs: 8 }); const h = Q(mid, 7.2, 7.1); B.at('flood', h[0], h[2]).box(h[0], h[1], h[2], 0.5, 0.3, 0.3, { yaw: yawY }); }
        for (const top of bushings(map, es, b)) { const far2 = Q(mid, 12, 7.4); B.at('wire', top[0], top[2]).cyl([top[0], top[1] + 0.06, top[2]], [far2[0] + (top[0] - far2[0]) * 0.2, 7.4, far2[2] + (top[2] - far2[2]) * 0.2], 0.012, { segs: 4 }); }
      }
      // yellow walkway lines down the turbine hall's floor
      const hall = map.rooms[0];
      for (const off of [0.4, hall.w * C - 0.4]) {
        const along = es.tS % 2 === 0; const y = 0.004; const x0 = along ? hall.c0 * C : hall.c0 * C + off; const z0 = along ? hall.r0 * C + (es.tS === 0 ? hall.h * C - 0.5 : 0.5) : hall.r0 * C;
        const x1 = along ? (hall.c0 + hall.w) * C : x0; const z1 = along ? z0 : (hall.r0 + hall.h) * C; const w = 0.06;
        void off;
        for (let s = 0; s < (along ? x1 - x0 : z1 - z0); s += C) { const a = along ? [x0 + s, z0] : [x0, z0 + s]; const b = along ? [Math.min(x1, x0 + s + C), z0] : [x0, Math.min(z1, z0 + s + C)]; B.at('lineY', a[0], a[1]).quad([[a[0] - (along ? 0 : w), y, a[1] - (along ? w : 0)], [b[0] - (along ? 0 : w), y, b[1] - (along ? w : 0)], [b[0] + (along ? 0 : w), y, b[1] + (along ? w : 0)], [a[0] + (along ? 0 : w), y, a[1] + (along ? w : 0)]], [0, 1, 0], [[0, 0], [1, 0], [1, 1], [0, 1]]); }
        break;
      }
    },
    walls(X) {
      const { map, h, B, wallEmitters } = X; const es = map.es; if (!es) return;
      const kindAt = (c, r) => es.kind[r * map.cols + c]; const roomAt = (c, r) => { const k = es.roomAt[r * map.cols + c]; return k >= 0 ? map.rooms[k] : null; };
      for (const run of X.runs) {
        const len = run.s1 - run.s0; const [c0, r0] = run.cells[0]; const kd = kindAt(c0, r0); const rm = roomAt(c0, r0);
        const tunnel = kd === es.K.corr && es.tunnel[r0 * map.cols + c0];
        // cable tunnels: three trays down the wall, full of cables
        if (tunnel) {
          for (const [k, y] of [[0, 1.05], [1, 1.6], [2, 2.15]].slice(0, 2 + (h(run.id, 71) < 0.6 ? 1 : 0))) {
            const mid = (run.s0 + run.s1) / 2; const p = onFace(run, mid, y, 0.16);
            B.at('tray', p[0], p[2]).box(p[0], p[1], p[2], len, 0.012, 0.3, { yaw: faceYaw(run) });
            const lip = onFace(run, mid, y + 0.04, 0.3); B.at('tray', lip[0], lip[2]).box(lip[0], lip[1], lip[2], len, 0.08, 0.012, { yaw: faceYaw(run) });
            for (let j = 0; j < 5; j++) { const r = 0.02 + h(run.id, 80 + k, j) * 0.012; const a = onFace(run, run.s0 + 0.05, y + 0.02 + r, 0.05 + j * 0.05); const b = onFace(run, run.s1 - 0.05, y + 0.02 + r, 0.05 + j * 0.05); B.at('cable', a[0], a[2]).cyl(a, b, r, { col: [[0.06, 0.06, 0.06], [0.22, 0.06, 0.05], [0.08, 0.1, 0.16], [0.3, 0.3, 0.28]][Math.floor(h(run.id, 90 + k, j) * 4)], segs: 5 }); }
            for (let s = run.s0 + 0.6; s < run.s1 - 0.3; s += 1.4) { const q = onFace(run, s, y - 0.12, 0.02); B.at('conduit', q[0], q[2]).box(q[0], q[1], q[2], 0.04, 0.24, 0.04, { yaw: faceYaw(run) }); }
          }
          continue;
        }
        // the control room: the mimic board and rows of dials along its walls
        if (rm && rm.kind === 'control' && len >= 1.4) {
          for (let s = run.s0 + 0.2; s + 1.2 <= run.s1 - 0.1; s += 1.4) { plate(B, 'mimic', run, s + 0.6, 1.75, 1.2, 0.6, 0.02); plate(B, 'dials', run, s + 0.6, 1.25, 1.2, 0.3, 0.02); const p = onFace(run, s + 0.6, 1.55, 0.008); B.at('box', p[0], p[2]).box(p[0], p[1], p[2], 1.3, 1.25, 0.012, { yaw: faceYaw(run), col: [0.5, 0.52, 0.5] }); }
          continue;
        }
        // the turbine hall's inside wall and the pump rooms: big cooling-water pipes, valves, gauges
        if (kd === es.K.hall || (rm && rm.kind === 'pump')) {
          for (const [k, y, r] of [[0, 0.5, 0.16], [1, 2.35, 0.12]]) {
            for (const [a, b] of spans(run.s0 + 0.05, run.s1 - 0.05, run.holes, 0.6)) {
              const fl = wallPipe(B, k ? 'black' : 'green', run, a, b, y, r, [0.8, 0.8, 0.78], (i, j) => h(run.id + i * 13, j + 7), 1.8);
              for (const f of fl) { if (h(run.id, Math.round(f.s * 10), k) < 0.3) valve(B, run, f.s + 0.25, y, r, 0.012 + r); else if (h(run.id, Math.round(f.s * 10), k + 5) < 0.25) gauge(B, run, f.s + 0.25, y, r, 0.012 + r); }
            }
          }
          continue;
        }
        // everywhere else: cables sagging along the top, conduit with junction boxes, fuse boxes (some spark), DANGER
        // signs, a black pipe low down
        if (h(run.id, 1) < 0.7) {
          const n = 3 + Math.floor(h(run.id, 2) * 4); const y0 = 2.42 + h(run.id, 3) * 0.22; const spans1 = Math.max(1, Math.round(len / 1.25));
          for (let k = 0; k < n; k++) {
            const r = 0.011 + h(run.id, 10 + k) * 0.011; const d = 0.03 + k * 0.032 + r; const y = y0 - (k % 3) * 0.035;
            const tone = [[0.06, 0.06, 0.06], [0.12, 0.12, 0.13], [0.22, 0.06, 0.05], [0.08, 0.1, 0.16], [0.3, 0.3, 0.28]][Math.floor(h(run.id, 20 + k) * 5)];
            const sag = 0.03 + h(run.id, 30 + k) * 0.07;
            for (let sp = 0; sp < spans1; sp++) {
              const a = run.s0 + (len * sp) / spans1; const b = run.s0 + (len * (sp + 1)) / spans1;
              let prev = onFace(run, a, y, d);
              for (let j = 1; j <= 4; j++) { const t = j / 4; const p = onFace(run, a + (b - a) * t, y - Math.sin(t * Math.PI) * sag, d); B.at('cable', p[0], p[2]).cyl(prev, p, r, { col: tone, segs: 5 }); prev = p; }
            }
          }
        }
        if (h(run.id, 40) < 0.5) {
          const y = 2.02 + h(run.id, 41) * 0.15;
          for (const [a, b] of spans(run.s0 + 0.05, run.s1 - 0.05, run.holes, 0.5)) {
            const pa = onFace(run, a, y, 0.035); const pb = onFace(run, b, y, 0.035);
            B.at('conduit', pa[0], pa[2]).cyl(pa, pb, 0.021, { col: [0.75, 0.76, 0.74], segs: 6 });
            for (let s = a + 0.9; s < b - 0.3; s += 2.3) { const p = onFace(run, s, y, 0.045); B.at('box', p[0], p[2]).box(p[0], p[1], p[2], 0.13, 0.13, 0.07, { yaw: faceYaw(run), col: [0.8, 0.8, 0.78] }); }
          }
        }
        if (h(run.id, 50) < (rm && rm.kind === 'battery' ? 0 : 0.35)) {
          const y = 0.34 + h(run.id, 51) * 0.18; const r = 0.05 + h(run.id, 52) * 0.025;
          for (const [a, b] of spans(run.s0 + 0.05, run.s1 - 0.05, run.holes, 0.6)) wallPipe(B, 'black', run, a, b, y, r, [0.55, 0.52, 0.5], (i, j) => h(run.id + i * 11, j + 3), 1.5);
        }
        for (const [c, r] of run.cells) {
          const cid = r * map.cols + c; const al = run.along === 'x' ? c : r;
          const a = Math.max(run.s0 + 0.35, al * C + 0.4); const b = Math.min(run.s1 - 0.35, (al + 1) * C - 0.4);
          if (b <= a) continue;
          const s = a + h(cid, run.id % 97, 1) * (b - a);
          if (inHole(run, s, 0.3)) continue;
          const roll = h(cid, run.id % 89, 2);
          if (roll < (rm && rm.kind === 'switch' ? 0.45 : 0.26)) {
            const big = roll < 0.06; const w = big ? 0.58 : 0.32; const hh = big ? 0.95 : 0.42; const dp = big ? 0.2 : 0.12; const y = big ? 1.05 : 1.25 + h(cid, 3) * 0.3;
            const p = onFace(run, s, y, dp / 2);
            B.at('box', p[0], p[2]).box(p[0], p[1], p[2], w, hh, dp, { yaw: faceYaw(run), col: big ? [0.85, 0.86, 0.82] : [0.95, 0.95, 0.93] });
            plate(B, 'fuse', run, s, y, w * 0.86, hh * 0.86, dp + 0.002);
            const top = onFace(run, s + w * 0.3, y + hh / 2, 0.035); const up = onFace(run, s + w * 0.3, 2.4, 0.035);
            B.at('conduit', top[0], top[2]).cyl(top, up, 0.016, { col: [0.7, 0.7, 0.68], segs: 6 });
            if (h(cid, run.id % 83, 4) < 0.35) wallEmitters.push({ kind: 'spark', at: onFace(run, s - w * 0.3, y - hh * 0.3, dp + 0.01), n: [run.n[0], 0, run.n[1]], phase: h(cid, 5) });
          } else if (roll < 0.36) plate(B, 'volt', run, s, 1.7, 0.3, 0.19);
        }
      }
    },
  };
}

// ------------------------------------------------------------------ the effects
/**
 * The station's moving parts (the server's clock: everyone sees the same): the turbine sets' couplings and exciter fans
 * spinning; arcs crackling between the transformers' bushings out in the yard and between the busbar insulators on
 * the switchgear rooms' walls (a jagged blue-white line, a crackle, a buzz); the transformers' hum, louder as you get
 * near the fence; the rush of water through the turbine hall's and the pump rooms' big pipes, louder by them; panel
 * lights blinking on the control room's boards and down the switchgear lineups. (The sparks are the level's own:
 * levelfx.js; so are the whispers.) Fun mode: the arcs are rainbow sparkles, the hum a soft chord.
 */
function stationFx(F) {
  const { T, map, U, root } = F; const es = map.es; if (!es) return { update() {}, dispose() {} };
  const made = []; const add = (o) => { root.add(o); made.push(o); return o; };
  const metal = (c) => F.cellLit(new T.MeshStandardMaterial({ color: c, roughness: 0.35, metalness: 0.8 }), U);
  // ---- the spinning parts: a flanged coupling between each pair of sections, the exciter's fan behind its guard
  const spin = []; const yawT = es.tS % 2 === 0 ? 0 : Math.PI / 2;
  const discG = new T.CylinderGeometry(0.62, 0.62, 0.22, 20); discG.rotateZ(Math.PI / 2);
  const boltG = new T.BoxGeometry(0.26, 0.09, 0.09); const bladeG = new T.BoxGeometry(0.06, 1.1, 0.22);
  const dm = metal(0x8b9094); const bm = metal(0x3a3c3e); const fm = metal(0xb8a050);
  for (const t of es.turbines) {
    const tp = turbineParts(t);
    for (const k of tp.cups) {
      const p = beyond(map, es.tS, t.a0 + k, tp.out, tp.y);
      const g = new T.Group(); g.position.set(p[0], p[1], p[2]); g.rotation.y = yawT;
      const s = new T.Group(); g.add(s);
      s.add(new T.Mesh(discG, dm));
      for (let j = 0; j < 8; j++) { const b = new T.Mesh(boltG, bm); const a = (j / 8) * TAU; b.position.set(0, Math.cos(a) * 0.5, Math.sin(a) * 0.5); s.add(b); }
      add(g); spin.push({ s, rate: 9 });
    }
    { // the exciter's fan
      const p = beyond(map, es.tS, t.a1 + 0.25, tp.out, tp.y - 0.3);
      const g = new T.Group(); g.position.set(p[0], p[1], p[2]); g.rotation.y = yawT;
      const s = new T.Group(); g.add(s);
      for (let j = 0; j < 6; j++) { const w = new T.Group(); w.rotation.x = (j / 6) * TAU; const m = new T.Mesh(bladeG, fm); m.position.y = 0.5; m.rotation.y = 0.5; w.add(m); s.add(w); }
      add(g); spin.push({ s, rate: 14 });
    }
  }
  // ---- arcs: a pool of jagged ribbons (each 10 segments), additive, unlit
  const arcSpots = [];
  for (const b of es.bays) { const tops = bushings(map, es, b); arcSpots.push({ a: tops[0], b: tops[1], yard: true }, { a: tops[1], b: tops[2], yard: true }); }
  // (the switchgear rooms' wall insulators: on a plain wall of each, the same spots the props leave clear)
  map.rooms.forEach((rm, k) => {
    if (rm.kind !== 'switch') return;
    for (let r = rm.r0; r < rm.r0 + rm.h; r++) for (let c = rm.c0; c < rm.c0 + rm.w; c++) for (let d = 0; d < 4; d++) {
      if (!M.wallAt(map, c, r, d) || F.hash(c, r, d + k) > 0.12) continue;
      const [dx, dz] = DIRS[d]; const ax = -dz; const az = dx; const x = M.center(c) + dx * (C / 2 - HW - 0.12); const z = M.center(r) + dz * (C / 2 - HW - 0.12);
      arcSpots.push({ a: [x - ax * 0.35, 2.55, z - az * 0.35], b: [x + ax * 0.35, 2.55, z + az * 0.35], wall: [c, r, d] });
    }
  });
  const SEG = 10; const NA = Math.min(arcSpots.length, 24);
  const apos = new Float32Array(NA * (SEG + 1) * 2 * 3); const aidx = [];
  for (let k = 0; k < NA; k++) for (let j = 0; j < SEG; j++) { const b = (k * (SEG + 1) + j) * 2; aidx.push(b, b + 1, b + 3, b, b + 3, b + 2); }
  const ag = new T.BufferGeometry(); ag.setAttribute('position', new T.BufferAttribute(apos, 3)); ag.setIndex(aidx);
  const amat = new T.MeshBasicMaterial({ color: 0xbfd8ff, transparent: true, opacity: 0.95, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide, fog: true });
  const amesh = add(new T.Mesh(ag, amat)); amesh.frustumCulled = false; amesh.renderOrder = 3;
  // (the insulators themselves on the switchgear rooms' walls: porcelain stacks and a copper bar)
  {
    const ins = arcSpots.filter((s) => s.wall);
    if (ins.length) {
      const g = new T.CylinderGeometry(0.06, 0.06, 0.22, 10); const im = F.cellLit(new T.MeshStandardMaterial({ color: 0x6a3a22, roughness: 0.25 }), U);
      const items = ins.flatMap((s) => [{ x: s.a[0], y: s.a[1] - 0.1, z: s.a[2] }, { x: s.b[0], y: s.b[1] - 0.1, z: s.b[2] }]);
      add(F.chunked(T, g, im, items).group);
    }
  }
  const arcOn = (k, now) => { const P2 = 5200 + (k % 7) * 1300; const ph = (now + k * 7919) % P2; return ph < (k % 3 === 0 ? 420 : 180); };
  // ---- panel lights: small lamps on the control room's boards and the switchgear rooms' walls, blinking
  const lamps = [];
  map.rooms.forEach((rm, k) => {
    if (rm.kind !== 'control' && rm.kind !== 'switch' && rm.kind !== 'relay') return;
    for (let r = rm.r0; r < rm.r0 + rm.h; r++) for (let c = rm.c0; c < rm.c0 + rm.w; c++) for (let d = 0; d < 4; d++) {
      if (!M.wallAt(map, c, r, d) || M.edgeKind(map, c, r, d) !== M.KIND.wall) continue;
      const [dx, dz] = DIRS[d]; const ax = -dz; const az = dx;
      for (let j = 0; j < 6; j++) { const al = -0.9 + (j % 6) * 0.36; const x = M.center(c) + dx * (C / 2 - HW - 0.03) + ax * al; const z = M.center(r) + dz * (C / 2 - HW - 0.03) + az * al; lamps.push({ x, y: rm.kind === 'control' ? 2.12 : 1.95 + (j % 2) * 0.1, z, k: F.hash(c * 7 + j, r, d + k), wall: [c, r, d] }); }
    }
  });
  const lg = new T.SphereGeometry(0.022, 8, 6);
  const lmat = new T.MeshBasicMaterial({ color: 0xffffff, fog: true });
  const lmesh = add(new T.InstancedMesh(lg, lmat, Math.max(1, lamps.length)));
  const m4 = new T.Matrix4(); const colr = new T.Color(); const zero = new T.Matrix4().makeScale(0, 0, 0);
  lamps.forEach((l, i) => { m4.makeTranslation(l.x, l.y, l.z); lmesh.setMatrixAt(i, m4); lmesh.setColorAt(i, colr.setRGB(1, 1, 1)); });
  lmesh.count = lamps.length; lmesh.frustumCulled = false;
  // ---- sound: the transformers' hum and the pipes' rush (their own nodes, loud by distance)
  let snd = null;
  const sound = () => {
    const A = F.audio; if (snd || !A || !A.ctx || !A.master) return snd;
    const c = A.ctx; const hum = c.createGain(); hum.gain.value = 0; const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 240; bp.Q.value = 0.9;
    const osc = [100, 200, 300, 120].map((f, k) => { const o = c.createOscillator(); o.type = k === 3 ? 'square' : 'sine'; o.frequency.value = f; const g = c.createGain(); g.gain.value = [0.5, 0.35, 0.2, 0.06][k]; o.connect(g).connect(bp); o.start(); return o; });
    bp.connect(hum).connect(A.master);
    const rush = c.createGain(); rush.gain.value = 0;
    const src = c.createBufferSource(); src.buffer = A.brown || A.pink; src.loop = true; const rf = c.createBiquadFilter(); rf.type = 'bandpass'; rf.frequency.value = 600; rf.Q.value = 0.7;
    src.connect(rf).connect(rush).connect(A.master); src.start();
    snd = { hum, rush, rf, osc, src };
    return snd;
  };
  const transformers = es.bays.map((b) => bushings(map, es, b)[1]);
  const pipes = []; // (spots along the turbine hall's inside wall and in the pump rooms)
  for (let a = 1; a < map.cols - 1; a += 2) { const [c, r] = es.tS === 0 ? [a, es.tD - 1] : es.tS === 2 ? [a, map.rows - es.tD] : es.tS === 1 ? [map.cols - es.tD, a] : [es.tD - 1, a]; pipes.push([M.center(c), M.center(r)]); }
  for (const rm of map.rooms) if (rm.kind === 'pump') pipes.push([(rm.c0 + rm.w / 2) * C, (rm.r0 + rm.h / 2) * C]);
  let t2 = 0; let arcAt = new Float64Array(NA); let wallOk = new Uint8Array(arcSpots.length).fill(1); let lampOk = new Uint8Array(lamps.length).fill(1);
  const near = (list, x, z) => { let b = Infinity; for (const p of list) { const d = Math.hypot(p[0] - x, (p[2] ?? p[1]) - z); if (d < b) b = d; } return b; };
  return {
    update(dt, now) {
      const fun = F.fun(); const cam = F.camera(); const t = now / 1000;
      for (const s of spin) s.s.rotation.x = (t * s.rate) % TAU;
      // (every second: is each wall still there?)
      t2 += dt; if (t2 > 1) { t2 = 0; arcSpots.forEach((s, i) => { wallOk[i] = !s.wall || M.wallAt(map, s.wall[0], s.wall[1], s.wall[2]) ? 1 : 0; }); lamps.forEach((l, i) => { lampOk[i] = M.wallAt(map, l.wall[0], l.wall[1], l.wall[2]) ? 1 : 0; }); }
      // the arcs
      amat.color.setHex(fun ? [0xff7fd0, 0x7fffd4, 0xffe07f][Math.floor(t * 3) % 3] : 0xbfd8ff);
      for (let k = 0; k < NA; k++) {
        const s = arcSpots[k]; const on = wallOk[k] && arcOn(k, now);
        const base = k * (SEG + 1) * 6;
        if (!on) { for (let j = 0; j < (SEG + 1) * 6; j++) apos[base + j] = 0; continue; }
        if (now - arcAt[k] > 55) {
          arcAt[k] = now;
          for (let j = 0; j <= SEG; j++) {
            const u = j / SEG; const jit = Math.sin(u * Math.PI) * (s.yard ? 0.22 : 0.08);
            const x = s.a[0] + (s.b[0] - s.a[0]) * u + (Math.random() - 0.5) * jit; const y = s.a[1] + (s.b[1] - s.a[1]) * u + (Math.random() - 0.5) * jit + Math.sin(u * Math.PI) * (s.yard ? 0.18 : 0.05); const z = s.a[2] + (s.b[2] - s.a[2]) * u + (Math.random() - 0.5) * jit;
            const w = s.yard ? 0.035 : 0.015;
            apos[base + j * 6] = x; apos[base + j * 6 + 1] = y - w; apos[base + j * 6 + 2] = z; apos[base + j * 6 + 3] = x; apos[base + j * 6 + 4] = y + w; apos[base + j * 6 + 5] = z;
          }
          const A = F.audio && F.audio.ctx ? F.audio : null;
          if (A && cam && Math.random() < 0.35) { const pos = [(s.a[0] + s.b[0]) / 2, s.a[1], (s.a[2] + s.b[2]) / 2]; if (Math.hypot(pos[0] - cam.position.x, pos[2] - cam.position.z) < 22) A.zap(pos, s.yard ? 0.2 : F.muffle(pos)); }
        }
      }
      ag.attributes.position.needsUpdate = true;
      // the panel lights: red, green and amber, each at its own pace; some steady, some blinking
      for (let i = 0; i < lamps.length; i++) {
        const l = lamps[i]; if (!lampOk[i]) { lmesh.setMatrixAt(i, zero); continue; }
        m4.makeTranslation(l.x, l.y, l.z); lmesh.setMatrixAt(i, m4);
        const on = l.k < 0.4 ? 1 : Math.sin(t * (1.5 + l.k * 5) + l.k * 40) > 0.2 ? 1 : 0.08;
        const pal = fun ? [[1, 0.5, 0.9], [0.5, 1, 0.9], [1, 0.95, 0.5]] : [[1, 0.12, 0.08], [0.2, 1, 0.3], [1, 0.7, 0.1]];
        const cc = pal[Math.floor(l.k * 3)]; lmesh.setColorAt(i, colr.setRGB(cc[0] * on * 2, cc[1] * on * 2, cc[2] * on * 2));
      }
      lmesh.instanceMatrix.needsUpdate = true; if (lmesh.instanceColor) lmesh.instanceColor.needsUpdate = true;
      // the hum and the rush, by how near you are
      const S2 = sound();
      if (S2 && cam) {
        const c = F.audio.ctx; const x = cam.position.x; const z = cam.position.z;
        const dh = near(transformers, x, z); const dp = near(pipes, x, z);
        S2.hum.gain.setTargetAtTime((fun ? 0.25 : 1) * 0.05 * clamp(1 - (dh - 2) / 14, 0, 1) ** 1.5, c.currentTime, 0.3);
        S2.osc.forEach((o, k) => { o.frequency.setTargetAtTime(fun ? [262, 330, 392, 523][k] : [100, 200, 300, 120][k], c.currentTime, 0.5); });
        const surge = 0.6 + 0.4 * Math.sin(t * 0.23) * Math.sin(t * 0.61);
        S2.rush.gain.setTargetAtTime((fun ? 0.4 : 1) * 0.07 * surge * clamp(1 - (dp - 1) / 9, 0, 1), c.currentTime, 0.4);
        S2.rf.frequency.setTargetAtTime(420 + surge * 380, c.currentTime, 0.4);
      }
    },
    dispose() {
      for (const o of made) { root.remove(o); o.traverse((m) => { if (m.geometry) m.geometry.dispose(); }); }
      if (snd) { try { snd.osc.forEach((o) => o.stop()); snd.src.stop(); snd.hum.disconnect(); snd.rush.disconnect(); } catch { /* (gone) */ } snd = null; }
    },
  };
}

// ------------------------------------------------------------------ the map
export default {
  id: 'level3',
  info: {
    id: 'level3', num: '3', name: 'Electrical Station', icon: '⚡', color: '#f2c94c',
    text: 'A power station that never stops: the turbine hall where the great machines spin behind the railing, the control room full of consoles and dials, switchgear rooms, the battery room, and the transformers humming behind their fence in the yard. Between them run brick maintenance corridors and cable tunnels. Arcs crackle between the insulators, sparks spit from the fuse boxes, the pipes rush, and in places you could swear someone is whispering.',
    him: 'A power station: long corridors, cable tunnels, rooms full of machinery, and noise everywhere. The turbines, the hum and the crackle cover the sound of you. Surges kill the lights now and then.',
    lore: 'You came out by the turbines: huge green machines turning on the floor below the railing, the whole hall humming. Somewhere a control room blinks red and green for nobody. Past the switchgear and the batteries, out where the transformers buzz behind the fence, the arcs jump blue between the insulators. The pipes rush with something. People say you hear whispers in the cable tunnels. That\'s not your imagination. He followed you in.',
    loreHim: 'The station: machines and noise. They can barely see in the tunnels, and they can\'t hear you over the hum. Wait in the control room. Wait by the turbines. Every corner is yours.',
    announce: '⚡ Level 3. The Electrical Station: turbines, transformers and cable tunnels. The lights surge, and the arcs crackle.',
    flicker: { every: 52_000, chance: 0.65, len: [2500, 4500], rad: [8, 12], surge: true },
    // (tuned for its long corridors and open rooms, where bots find the breakers easily: he's quicker and keener here
    // than the old cramped maze allowed, and the room bots don't hear breakers from as far)
    rules: { squeeze: 1.1, hear: 1.25, heal: 1.0, reset: 0.95, think: 160, hearBreaker: 5, beam: true },
  },
  layout: stationLayout,
  props: (K) => stationProps(K),
  objects: {
    kinds: { spool: 2, toolbox: 1.5, cone: 1.2, hardhats: 1, fusecrate: 1, ladder: 0.8, extinguisher: 1, chair: 0.9, drum: 0.6, box: 1, toolcart: 0.6 },
    per: 0.42, own: OWN,
    // (the machinery: switchgear lineups, the control room's consoles and relay cabinets, battery racks, pumps, benches,
    // shelving, desks and lockers)
    place: (map, rnd) => equip(map, rnd),
    ok: (map, o, rc) => !keepClear(map, rc),
  },
  fx: { build: (F) => stationFx(F) },
  // its look: brick and bare tubes (some hanging loose), warm and cold tubes, sodium over the turbine hall and the yard
  theme: {
    base: [1, 1, 1], palette: [[0.98, 0.93, 0.66], [0.8, 0.9, 1.0], [1.0, 0.62, 0.3]],
    tints: [[1, 1, 1], [1.16, 0.94, 0.88], [0.76, 0.78, 0.8]],
    floorShade: 0.4, baseboard: null, pillars: 'cabinet', fixture: 'tube', roll: 0.5,
    fog: { color: [0.062, 0.06, 0.046], density: 0.066, dark: 0.025 }, mist: [0.26, 0.26, 0.22],
    step: 'concrete', hum: 1.3, far: 52,
    loading: ['Laying the bricks…', 'Spinning up the turbines…', 'Stringing the cables…', 'Filling the transformers…', 'Wiring the control room…', 'Charging the batteries…', 'Whispering…', 'Bolting the breakers…'],
  },
  textures: (P) => ({
    wall: { size: 1024, paint: P.brickWall, m: 3.0, mv: 3.0, normal: 3 },
    floor: { size: 1024, paint: P.dustFloor, m: 2.5 },
    ceiling: { size: 512, paint: (s) => P.slab(s, '#46443f', 2), m: 2.4 },
    pipe: { size: 256, paint: P.pipeMetal, m: 0.6 },
    cabinet: { size: 512, paint: (s) => P.metal(s, '#6d7068', 0.55).grime(0.35, 3), m: 1.0 },
  }),
  // its sound: a harsh buzz under the hum (old transformers), the black stuff rushing through the pipes; now and then a
  // relay's clunk, a breaker tripping somewhere, the PA's tone, a crackle
  sound: {
    bed(A, k) {
      const { c, g, lfo } = k;
      const bf = c.createBiquadFilter(); bf.type = 'bandpass'; bf.frequency.value = 420; bf.Q.value = 1.5;
      for (const [f, a, t] of [[60, 0.2, 'square'], [180, 0.12, 'sawtooth'], [300, 0.05, 'square']]) { const o = c.createOscillator(); o.type = t; o.frequency.value = f; o.start(); const og = g(a); o.connect(og).connect(bf); }
      const bamp = g(0.5); lfo(0.4, 0.2, bamp.gain); bf.connect(bamp).connect(k.out);
      const n = k.loop(k.brown); const rf = c.createBiquadFilter(); rf.type = 'bandpass'; rf.frequency.value = 520; rf.Q.value = 0.8;
      lfo(0.09, 180, rf.frequency); const ramp = g(0.6); lfo(0.15, 0.35, ramp.gain);
      n.connect(rf).connect(ramp).connect(k.out);
      return 0.5;
    },
    tick(A, dt) {
      if (!A.ctx) return;
      const now = A.ctx.currentTime; if (now < (A.esAt || 0)) return;
      A.esAt = now + 7 + Math.random() * 14;
      const L = A.listener; const at = L ? [L[0] + (Math.random() - 0.5) * 40, 1.6, L[2] + (Math.random() - 0.5) * 40] : null;
      const r = Math.random(); const fun = A.funOn;
      if (r < 0.35) { A.tone({ freq: 140, toFreq: 90, gain: 0.08, dur: 0.12, pos: at, ref: 6, muffle: 0.5 }); A.noise({ type: 'bandpass', freq: 1800, Q: 3, gain: 0.12, dur: 0.03, pos: at, ref: 6, muffle: 0.5 }); } // (a relay)
      else if (r < 0.55) { A.noise({ buf: 'white', type: 'highpass', freq: 900, gain: fun ? 0.1 : 0.4, dur: 0.18, pos: at, ref: 10, muffle: 0.5 }); A.tone({ freq: 70, toFreq: 40, gain: 0.2, dur: 0.4, pos: at, ref: 10, muffle: 0.5 }); } // (a breaker tripping)
      else if (r < 0.72) { [659, 523].forEach((f, j) => A.tone({ type: 'sine', freq: f, gain: 0.03, dur: 0.7, delay: j * 0.5, pos: at, ref: 14, muffle: 0.4 })); } // (the PA, and nobody speaks)
      else A.zap(at, 0.5); // (a crackle)
      void dt;
    },
  },
};
