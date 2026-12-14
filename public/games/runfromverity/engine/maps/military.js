// Run from Verity — the map: Level B9, the Military Complex. Its text and rules (info), how it's laid out (layout), what's
// in it besides its walls (props: decorations; objects: the furniture, the vehicles and the gear lying about that hiders
// can pick up, put down, throw and break), what moves (fx), and its own look and sound (theme, textures, sound).
// Registered in ./index.js; handoff/RFV-MAPS.md is the checklist.
//
// An underground base dug into the rock (made up: no real army's base, badges or flags). Laid out as a real one, not a maze:
//   the gallery     along one outside wall: a mezzanine a cell or two deep, and over its railing the hangar a storey
//                   down (outside the map: the railing is a solid edge, KIND.crate, drawn here): a helicopter, trucks
//                   under camo netting, crates, flags hanging from the roof trusses, searchlights sweeping the floor and
//                   the main blast door in the far wall, which cycles now and then
//   inside          blocks between steel corridors (a partition: the corridors are the cuts), with blast-door frames
//                   where corridors meet and sandbagged checkpoints along them: the barracks (rows of bunks and
//                   footlockers), the mess hall (tables, a serving counter), the armoury cage, the briefing room
//                   round its map table, the comms room (radios and screens, chatter), the motor pool (trucks and
//                   jeeps), stores, the medical bay, an office, the generator room
//   a blast door    at one corridor's end in the outside wall (KIND.crate: drawn by the fx), opening on a lit tunnel
//                   and shutting again now and then; nobody gets through it
// Breakers go in rooms; the elevator is the freight lift at a corridor's end, the vault a strongroom at another.

import * as M from '../maze.js';
import { setWall, eachCell, vnoise, DIRS, allReached, connectAll, inside, hash2 } from '../maze.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const TAU = Math.PI * 2;
const C = 2.5; // (M.CELL; not read from maze.js while this file loads)
const HW = 0.12;
const BACK = [0, -Math.PI / 2, Math.PI, Math.PI / 2]; // (an object's yaw with its back to wall d)
const ROOMY = ['barracks', 'mess', 'briefing', 'office', 'comms', 'store', 'medbay']; // (where the hiders may start)

// ------------------------------------------------------------------ the plan
/** Side s's cells k deep from the edge, a along it. */
const sideCell = (n, s, k, a) => (s === 0 ? [a, k] : s === 2 ? [a, n - 1 - k] : s === 1 ? [n - 1 - k, a] : [k, a]);

/**
 * The base's plan (see the top of the file). Returns the rooms the hiders may start in.
 */
function buildBase(map, X) {
  const n = map.cols; const { rnd, ri, ns } = X;
  const hS = M.outsideSide(map, Math.floor(rnd() * 4)); const gD = n <= 14 ? 1 : 2;
  const mb = { hS, gD, kind: new Int8Array(n * n), roomAt: new Int16Array(n * n).fill(-1), cut: new Int16Array(n * n).fill(-1), rail: [], blast: [], checks: [], door: null };
  Object.defineProperty(map, 'mb', { value: mb, writable: true, configurable: true, enumerable: true });
  const K = { corr: 1, room: 2, gal: 3 }; mb.K = K;
  const at = (c, r) => r * n + c;
  // ---- 1. the gallery: gD deep along side hS, the whole length; the railing on its outside edge, but a cell at each end
  const gal = { c0: 0, r0: 0, w: n, h: n };
  if (hS === 0) gal.h = gD; else if (hS === 2) Object.assign(gal, { r0: n - gD, h: gD }); else if (hS === 1) Object.assign(gal, { c0: n - gD, w: gD }); else gal.w = gD;
  M.carveRoom(map, gal.c0, gal.r0, gal.w, gal.h);
  map.rooms.push({ ...gal, hall: true, kind: 'gallery', doors: [] });
  for (let r = gal.r0; r < gal.r0 + gal.h; r++) for (let c = gal.c0; c < gal.c0 + gal.w; c++) { mb.kind[at(c, r)] = K.gal; mb.roomAt[at(c, r)] = 0; }
  for (let a = 1; a < n - 1; a++) { const [c, r] = sideCell(n, hS, 0, a); setWall(map, c, r, hS, 1, M.KIND.crate); mb.rail.push([c, r]); }
  // (two deep: a short wall out from the inside every four or five cells, to break it up)
  if (gD > 1) for (let a = 3 + ri(0, 1); a < n - 3; a += 4 + ri(0, 1)) { const [c, r] = sideCell(n, hS, 1, a); setWall(map, c, r, hS % 2 === 0 ? 1 : 2, 1); }
  // ---- 2. inside: blocks between corridors (each cut a corridor its whole length)
  let c0 = 0; let r0 = 0; let c1 = n; let r1 = n;
  if (hS === 0) r0 = gD; else if (hS === 2) r1 = n - gD; else if (hS === 1) c1 = n - gD; else c0 = gD;
  const leaves = []; let cuts = 0;
  const go = (a0, b0, w, h, d) => {
    const vert = w > h * 1.2 ? true : h > w * 1.2 ? false : rnd() < 0.5;
    const L = vert ? w : h;
    if (L < 5 || (w * h <= 12 && d >= 1) || (w * h <= 20 && d >= 2 && rnd() < 0.5)) { leaves.push({ c0: a0, r0: b0, w, h }); return; }
    const p = clamp(Math.round(2 + (L - 5) * (0.3 + rnd() * 0.4)), 2, L - 3); const id = cuts++;
    if (vert) { for (let r = b0; r < b0 + h; r++) { mb.kind[at(a0 + p, r)] = K.corr; mb.cut[at(a0 + p, r)] = id; } go(a0, b0, p, h, d + 1); go(a0 + p + 1, b0, w - p - 1, h, d + 1); } else { for (let c = a0; c < a0 + w; c++) { mb.kind[at(c, b0 + p)] = K.corr; mb.cut[at(c, b0 + p)] = id; } go(a0, b0, w, p, d + 1); go(a0, b0 + p + 1, w, h - p - 1, d + 1); }
  };
  go(c0, r0, c1 - c0, r1 - r0, 0);
  eachCell(map, (c, r, i) => {
    if (mb.kind[i] !== K.corr) return;
    for (const d of [1, 2]) { const c2 = c + DIRS[d][0]; const r2 = r + DIRS[d][1]; if (inside(map, c2, r2) && mb.kind[at(c2, r2)] === K.corr) setWall(map, c, r, d, 0); }
    for (let d = 0; d < 4; d++) { const c2 = c + DIRS[d][0]; const r2 = r + DIRS[d][1]; if (inside(map, c2, r2) && mb.kind[at(c2, r2)] === K.gal) setWall(map, c, r, d, 0); }
  });
  // ---- 3. the blocks: the motor pool the biggest, then the mess hall, the barracks, the armoury cage, the briefing
  // room, the comms room; the rest stores, an office, the medical bay, the generator room
  const order = leaves.slice().sort((a, b) => b.w * b.h - a.w * a.h);
  const kinds = new Map();
  const fits = (l, a, b) => Math.min(l.w, l.h) >= a && Math.max(l.w, l.h) >= b;
  for (const [k, a, b, near] of [['motor', 3, 3, 0], ['mess', 2, 3, 0], ['barracks', 2, 2, 0], ['armoury', 1, 2, 4], ['briefing', 2, 2, 5], ['comms', 1, 2, 4], ['barracks', 2, 2, 0]]) {
    const free = order.filter((x) => !kinds.has(x) && fits(x, a, b));
    const l = near ? free.sort((x, y) => Math.abs(x.w * x.h - near) - Math.abs(y.w * y.h - near))[0] : free[0] || (k === 'motor' ? order.find((x) => !kinds.has(x) && fits(x, 2, 3)) : null);
    if (l) kinds.set(l, k);
  }
  const rest = ['store', 'office', 'medbay', 'generator', 'comms', 'barracks', 'store', 'office'];
  let pk = ri(0, rest.length - 1);
  for (const l of order) if (!kinds.has(l)) kinds.set(l, rest[pk++ % rest.length]);
  for (const l of leaves) {
    M.carveRoom(map, l.c0, l.r0, l.w, l.h);
    const k = map.rooms.length; map.rooms.push({ c0: l.c0, r0: l.r0, w: l.w, h: l.h, hall: kinds.get(l) === 'motor', kind: kinds.get(l), doors: [] });
    for (let r = l.r0; r < l.r0 + l.h; r++) for (let c = l.c0; c < l.c0 + l.w; c++) { mb.kind[at(c, r)] = K.room; mb.roomAt[at(c, r)] = k; }
  }
  // doors onto the corridors, one or two, spread out (the armoury: one, its cage gate); a block with none, onto the gallery
  map.rooms.forEach((rm, k) => {
    if (k === 0) return;
    const rim = [];
    for (let r = rm.r0; r < rm.r0 + rm.h; r++) for (let c = rm.c0; c < rm.c0 + rm.w; c++) for (let d = 0; d < 4; d++) {
      const c2 = c + DIRS[d][0]; const r2 = r + DIRS[d][1];
      if (!inside(map, c2, r2) || mb.roomAt[at(c2, r2)] === k) continue;
      rim.push({ c, r, d, to: mb.kind[at(c2, r2)] });
    }
    const corr = rim.filter((e) => e.to === K.corr);
    const want = rm.kind === 'armoury' ? 1 : rm.w * rm.h >= 9 ? 2 : 1;
    const pool = corr.length ? corr : rim.filter((e) => e.to === K.gal).length ? rim.filter((e) => e.to === K.gal) : rim;
    const picked = [];
    for (let t = 0; t < 14 && picked.length < want && pool.length; t++) {
      const e = pool[Math.floor(rnd() * pool.length)];
      if (picked.some((p) => Math.abs(p.c - e.c) + Math.abs(p.r - e.r) < 2)) continue;
      picked.push(e);
    }
    for (const e of picked) { setWall(map, e.c, e.r, e.d, 0); rm.doors.push([e.c, e.r, e.d]); }
  });
  // the gallery's ways in: two or three more, onto rooms beside it
  {
    const inn = (hS + 2) % 4; const cand = [];
    for (let a = 0; a < n; a++) { const [c, r] = sideCell(n, hS, gD - 1, a); const c2 = c + DIRS[inn][0]; const r2 = r + DIRS[inn][1]; if (inside(map, c2, r2) && mb.kind[at(c2, r2)] === K.room && map.rooms[mb.roomAt[at(c2, r2)]].kind !== 'armoury') cand.push([c, r]); }
    for (let t = 0; t < 2 + (n >= 23 ? 1 : 0) && cand.length; t++) { const [c, r] = cand.splice(Math.floor(rnd() * cand.length), 1)[0]; setWall(map, c, r, inn, 0); const rm = map.rooms[mb.roomAt[at(c + DIRS[inn][0], r + DIRS[inn][1])]]; if (rm) rm.doors.push([c + DIRS[inn][0], r + DIRS[inn][1], hS]); }
  }
  if (!allReached(map)) connectAll(map, rnd);
  // ---- 4. the blast door that cycles: a corridor's end in the outside wall (a dead end if there is one)
  {
    const ends = [];
    eachCell(map, (c, r, i) => {
      if (mb.kind[i] !== K.corr) return;
      for (let d = 0; d < 4; d++) {
        if (inside(map, c + DIRS[d][0], r + DIRS[d][1]) || M.edgeKind(map, c, r, d) !== M.KIND.wall || !M.outsideOk(map, d)) continue; // (a Glitch piece: not where the next piece is)
        const ways = [0, 1, 2, 3].filter((e) => !M.wallAt(map, c, r, e)).length;
        ends.push({ c, r, d, s: (ways === 1 ? 2 : 0) + hash2(c, r, ns + 3) });
      }
    });
    ends.sort((a, b) => b.s - a.s);
    // (a dead end's fine, but keep one or two for the elevator and the vault: the second best if there are several)
    const e = ends.length > 3 && ends[1].s >= 2 ? ends[1] : ends[0];
    if (e) { setWall(map, e.c, e.r, e.d, 1, M.KIND.crate); mb.door = { c: e.c, r: e.r, d: e.d }; }
  }
  // ---- 5. blast-door frames: where a corridor meets the gallery, and at about half of the joins between two corridors
  // ([c, r, d]: the frame stands in cell (c, r) on its side d, its jambs against the cell's two side walls)
  eachCell(map, (c, r, i) => {
    if (mb.kind[i] !== K.corr) return;
    for (let d = 0; d < 4; d++) {
      const c2 = c + DIRS[d][0]; const r2 = r + DIRS[d][1];
      if (!inside(map, c2, r2) || M.wallAt(map, c, r, d) || !M.wallAt(map, c, r, (d + 1) % 4) || !M.wallAt(map, c, r, (d + 3) % 4)) continue;
      const k2 = mb.kind[at(c2, r2)];
      if (k2 === K.gal || (k2 === K.corr && mb.cut[at(c2, r2)] !== mb.cut[i] && hash2(c, r, ns + 17 + d) < 0.55)) mb.blast.push([c, r, d]);
    }
  });
  // ---- 6. checkpoints: on straight stretches of corridor (sandbags along one side, a barrier, a sign), spread out
  eachCell(map, (c, r, i) => {
    if (mb.kind[i] !== K.corr || (mb.door && mb.door.c === c && mb.door.r === r)) return;
    const o = [0, 1, 2, 3].map((d) => !M.wallAt(map, c, r, d));
    const straight = (o[0] && o[2] && !o[1] && !o[3]) || (o[1] && o[3] && !o[0] && !o[2]);
    if (!straight || hash2(c, r, ns + 21) > 0.2 || mb.blast.some(([a, b]) => a === c && b === r)) return;
    if (mb.checks.some((p) => Math.abs(p.c - c) + Math.abs(p.r - r) < 6)) return;
    mb.checks.push({ c, r, side: o[0] ? (hash2(c, r, ns + 23) < 0.5 ? 1 : 3) : (hash2(c, r, ns + 23) < 0.5 ? 0 : 2) });
  });
  baseLight(map, X);
  const starts = map.rooms.filter((rm) => ROOMY.includes(rm.kind) && rm.w >= 2 && rm.h >= 2);
  return starts.length ? starts : map.rooms.filter((rm) => !rm.hall && rm.w >= 2 && rm.h >= 2);
}

/** The light: the corridors under caged bulkheads (cold white), some stretches on the red emergency lights, some dead;
 *  the gallery under the hangar's sodium; the barracks at lights-out, the mess hall and the armoury lit, the comms room
 *  dim (its screens), the motor pool under sodium, the generator room red. Palette (theme): 0 cold white, 1 the red
 *  emergency lights, 2 sodium. */
function baseLight(map, X) {
  const { rnd, ns, dk } = X; const mb = map.mb; const K = mb.K;
  eachCell(map, (c, r, i) => {
    const v = vnoise(c, r, 3.2, ns) * 0.7 + vnoise(c, r, 1.4, ns + 5) * 0.3;
    const kd = mb.kind[i]; map.flick[i] = 0; map.lamp[i] = 0;
    if (kd === K.gal) { map.light[i] = v < 0.16 + dk ? 0.1 : 0.42 + rnd() * 0.08; map.lamp[i] = 2; map.flick[i] = rnd() < 0.1 ? 1 : 0; } else if (kd === K.corr) {
      if (v < 0.24 + dk) { map.light[i] = 0.2 + rnd() * 0.05; map.lamp[i] = 1; map.flick[i] = rnd() < 0.12 ? 1 : 0; } else if (v < 0.36 + dk) { map.light[i] = 0.03; map.flick[i] = rnd() < 0.3 ? 2 : 0; } else { map.light[i] = 0.38 + rnd() * 0.18; map.flick[i] = rnd() < 0.18 ? 1 : 0; }
    } else {
      const rm = map.rooms[mb.roomAt[i]];
      const base = { barracks: 0.16, mess: 0.46, armoury: 0.52, briefing: 0.34, comms: 0.22, motor: 0.42, store: 0.26, medbay: 0.5, office: 0.38, generator: 0.26 }[rm.kind] ?? 0.3;
      const dead = hash2(rm.c0, rm.r0, ns + 13) < 0.14 + dk;
      map.light[i] = dead ? 0.04 : base + rnd() * 0.06; map.flick[i] = !dead && rnd() < 0.2 ? 1 : 0;
      map.lamp[i] = rm.kind === 'motor' ? 2 : rm.kind === 'generator' ? 1 : 0;
    }
    const t = vnoise(c + 50, r + 50, 5, ns + 3); map.tint[i] = t > 0.68 ? 1 : t < 0.3 ? 2 : 0;
    map.damp[i] = clamp((vnoise(c + 90, r, 3, ns + 11) - 0.66) * 2, 0, 1) * (kd === K.room && map.rooms[mb.roomAt[i]].kind === 'motor' ? 1.4 : 0.5);
  });
  for (const k of mb.checks) { const i = k.r * map.cols + k.c; map.light[i] = Math.max(map.light[i], 0.55); map.lamp[i] = 0; map.flick[i] = 0; }
}

// ------------------------------------------------------------------ the furniture, the vehicles, the gear
// (local metres: x across, y up, z depth; −z its back, against the wall. fixed: far too big to lift)
const OD = [0.12, 0.14, 0.065]; const OD2 = [0.065, 0.08, 0.035]; const KHAKI = [0.4, 0.33, 0.19]; const STEEL = [0.26, 0.27, 0.26]; // (linear colours: these read as olive drab)
const BLK = [0.07, 0.07, 0.07]; const TYRE = [0.09, 0.09, 0.09]; const WHITE = [0.86, 0.86, 0.8]; const YEL = [0.82, 0.68, 0.16];
/** A wheel seen side on (an octagon of two crossed boxes), its axle across (z). */
const wheel = (x, y, z, r, w, k) => [['box', x, y, z, r * 2, r * 1.25, w, k], ['box', x, y, z, r * 1.25, r * 2, w, k]];
const OWN = {
  ammocrate: {
    name: 'ammo crate', icon: '🧰', size: [0.72, 0.4, 0.42], hp: 180, mat: 'wood',
    col: [OD, OD2, [0.6, 0.5, 0.34], YEL],
    parts: [['box', 0, 0.18, 0, 0.72, 0.36, 0.42, 0], ['box', 0, 0.37, 0, 0.74, 0.05, 0.44, 1], ['box', -0.25, 0.18, 0.212, 0.06, 0.36, 0.01, 1], ['box', 0.25, 0.18, 0.212, 0.06, 0.36, 0.01, 1], ['box', -0.37, 0.24, 0, 0.02, 0.04, 0.16, 2], ['box', 0.37, 0.24, 0, 0.02, 0.04, 0.16, 2], ['box', 0, 0.2, 0.214, 0.3, 0.05, 0.004, 3]],
  },
  jerrycan: {
    name: 'jerrycan', icon: '⛽', size: [0.2, 0.48, 0.36], hp: 120, mat: 'metal',
    col: [OD, OD2, BLK],
    parts: [['box', 0, 0.21, 0, 0.17, 0.42, 0.35, 0], ['box', 0, 0.21, 0, 0.18, 0.3, 0.05, 1], ['box', 0, 0.21, 0, 0.18, 0.05, 0.3, 1], ['box', 0, 0.45, -0.07, 0.05, 0.05, 0.18, 0], ['cyl', 0, 0.42, 0.12, 0.028, 0.06, 2, 0.028, 8]],
  },
  sandbags: {
    name: 'sandbags', icon: '🧱', size: [0.86, 0.48, 0.46], hp: 260, mat: 'card', heavy: true,
    col: [KHAKI, [0.52, 0.46, 0.31], [0.57, 0.5, 0.34]],
    parts: [['box', -0.21, 0.08, 0, 0.42, 0.16, 0.44, 0], ['box', 0.22, 0.08, 0, 0.42, 0.16, 0.44, 1], ['box', -0.2, 0.24, 0.01, 0.42, 0.16, 0.42, 2], ['box', 0.21, 0.24, -0.01, 0.42, 0.16, 0.42, 0], ['box', 0.01, 0.4, 0, 0.44, 0.16, 0.42, 1]],
  },
  footlocker: {
    name: 'footlocker', icon: '🧳', size: [0.8, 0.44, 0.46], hp: 200, mat: 'wood', heavy: true,
    col: [OD, OD2, [0.7, 0.55, 0.25], WHITE],
    parts: [['box', 0, 0.2, 0, 0.8, 0.4, 0.46, 0], ['box', 0, 0.415, 0, 0.82, 0.04, 0.48, 1], ['box', -0.39, 0.22, -0.21, 0.04, 0.44, 0.04, 2], ['box', 0.39, 0.22, -0.21, 0.04, 0.44, 0.04, 2], ['box', -0.39, 0.22, 0.21, 0.04, 0.44, 0.04, 2], ['box', 0.39, 0.22, 0.21, 0.04, 0.44, 0.04, 2], ['box', 0, 0.33, 0.235, 0.08, 0.06, 0.012, 2], ['box', 0.16, 0.2, 0.232, 0.3, 0.06, 0.004, 3]],
  },
  radio: {
    name: 'field radio', icon: '📻', size: [0.42, 0.62, 0.28], hp: 90, mat: 'metal',
    col: [OD, BLK, [0.5, 0.5, 0.48], [0.25, 0.55, 0.3]],
    parts: [['box', 0, 0.18, 0, 0.42, 0.36, 0.26, 0], ['box', 0, 0.2, 0.131, 0.36, 0.26, 0.004, 1], ['box', -0.1, 0.13, 0.136, 0.05, 0.05, 0.02, 2], ['box', 0.03, 0.13, 0.136, 0.05, 0.05, 0.02, 2], ['box', 0.13, 0.13, 0.136, 0.05, 0.05, 0.02, 2], ['box', -0.04, 0.27, 0.134, 0.18, 0.06, 0.004, 3], ['cyl', 0.17, 0.36, -0.08, 0.008, 0.26, 1, 0.005, 4], ['box', -0.12, 0.38, -0.02, 0.06, 0.04, 0.2, 1]],
  },
  cot: {
    name: 'folding cot', icon: '🛏️', size: [1.9, 0.44, 0.72], hp: 120, mat: 'metal', heavy: true,
    col: [STEEL, [0.4, 0.42, 0.28]],
    parts: [['box', 0, 0.4, 0, 1.85, 0.04, 0.68, 1], ['box', 0, 0.4, -0.34, 1.9, 0.04, 0.04, 0], ['box', 0, 0.4, 0.34, 1.9, 0.04, 0.04, 0], ['box', -0.8, 0.2, 0, 0.04, 0.4, 0.64, 0], ['box', 0, 0.2, 0, 0.04, 0.4, 0.64, 0], ['box', 0.8, 0.2, 0, 0.04, 0.4, 0.64, 0]],
  },
  helmets: {
    name: 'helmets on a rack', icon: '⛑️', size: [0.5, 1.5, 0.42], hp: 120, mat: 'metal',
    col: [[0.24, 0.25, 0.24], OD, [0.36, 0.4, 0.25]],
    parts: [['box', 0, 0.02, 0, 0.5, 0.04, 0.42, 0], ['cyl', 0, 0.04, 0, 0.025, 1.3, 0, 0.025, 6], ...[[0.17, 1.28, 1], [-0.17, 1.15, 2], [0.17, 0.95, 2], [-0.17, 0.78, 1]].flatMap(([x, y, k]) => [['box', x * 0.6, y - 0.04, 0, 0.18, 0.02, 0.02, 0], ['cyl', x, y, 0, 0.15, 0.1, k, 0.1, 10], ['cyl', x, y - 0.015, 0, 0.16, 0.02, k, 0.16, 10]])],
  },
  supply: {
    name: 'supply crate', icon: '📦', size: [0.78, 0.62, 0.62], hp: 220, mat: 'wood', heavy: true,
    col: [[0.55, 0.45, 0.3], [0.4, 0.32, 0.2], BLK, WHITE],
    parts: [['box', 0, 0.31, 0, 0.74, 0.58, 0.58, 0], ['box', 0, 0.04, 0, 0.78, 0.08, 0.62, 1], ['box', 0, 0.6, 0, 0.78, 0.06, 0.62, 1], ['box', -0.36, 0.31, 0, 0.06, 0.62, 0.62, 1], ['box', 0.36, 0.31, 0, 0.06, 0.62, 0.62, 1], ['box', 0, 0.36, 0.292, 0.4, 0.08, 0.004, 2], ['box', 0, 0.22, 0.292, 0.22, 0.1, 0.004, 3]],
  },
  // ---- the furniture (fixed)
  bunk: {
    name: 'bunk beds', icon: '🛏️', size: [2.0, 1.75, 0.95], hp: 600, mat: 'metal', heavy: true, fixed: true,
    col: [STEEL, [0.32, 0.32, 0.27], OD, [0.62, 0.62, 0.58], BLK],
    parts: [
      ...[[-0.97, -0.44], [0.97, -0.44], [-0.97, 0.44], [0.97, 0.44]].map(([x, z]) => ['box', x, 0.875, z, 0.05, 1.75, 0.05, 0]),
      ...[0.3, 1.25].flatMap((y) => [['box', 0, y, -0.44, 2.0, 0.05, 0.04, 0], ['box', 0, y, 0.44, 2.0, 0.05, 0.04, 0], ['box', -0.97, y, 0, 0.04, 0.05, 0.9, 0], ['box', 0.97, y, 0, 0.04, 0.05, 0.9, 0], ['box', 0, y + 0.08, 0, 1.9, 0.12, 0.84, 1], ['box', 0.15, y + 0.145, 0, 1.56, 0.02, 0.88, 2], ['box', -0.74, y + 0.17, 0, 0.32, 0.08, 0.58, 3]]),
      ['box', 0, 1.6, 0.44, 1.3, 0.04, 0.03, 0], ['box', 0.8, 0.95, 0.47, 0.04, 1.3, 0.03, 0], ['box', 0.66, 0.95, 0.47, 0.04, 1.3, 0.03, 0], ...[0.6, 0.9, 1.2].map((y) => ['box', 0.73, y, 0.47, 0.14, 0.03, 0.03, 0]),
    ],
  },
  messtable: {
    name: 'mess table', icon: '🍽️', size: [1.6, 0.8, 1.45], hp: 500, mat: 'metal', heavy: true, fixed: true,
    col: [[0.3, 0.31, 0.3], [0.1, 0.12, 0.06], [0.08, 0.08, 0.08], [0.45, 0.43, 0.36]],
    parts: [
      ['box', 0, 0.75, 0, 1.6, 0.05, 0.78, 0], ['box', -0.7, 0.37, 0, 0.06, 0.74, 0.7, 2], ['box', 0.7, 0.37, 0, 0.06, 0.74, 0.7, 2],
      ...[-0.6, 0.6].flatMap((z) => [['box', 0, 0.45, z, 1.6, 0.05, 0.26, 1], ['box', -0.65, 0.22, z, 0.05, 0.44, 0.2, 2], ['box', 0.65, 0.22, z, 0.05, 0.44, 0.2, 2]]),
      ['box', -0.35, 0.785, 0.15, 0.36, 0.02, 0.26, 3], ['box', 0.3, 0.785, -0.18, 0.36, 0.02, 0.26, 3], ['cyl', 0.6, 0.775, 0.2, 0.04, 0.1, 3, 0.045, 8],
    ],
  },
  counter: {
    name: 'serving counter', icon: '🍲', size: [1.8, 1.05, 0.7], hp: 600, mat: 'metal', heavy: true, fixed: true,
    col: [[0.34, 0.36, 0.36], [0.24, 0.25, 0.25], [0.08, 0.08, 0.09], [0.55, 0.36, 0.12]],
    parts: [['box', 0, 0.45, 0, 1.8, 0.9, 0.7, 0], ['box', 0, 0.92, 0, 1.82, 0.05, 0.72, 1], ...[-0.55, 0, 0.55].flatMap((x) => [['box', x, 0.9, -0.05, 0.48, 0.03, 0.4, 2], ['box', x, 0.93, -0.05, 0.4, 0.02, 0.32, 3]]), ['box', 0, 0.98, 0.32, 1.8, 0.03, 0.06, 1], ['box', 0, 0.98, 0.36, 1.8, 0.02, 0.02, 1]],
  },
  maptable: {
    name: 'map table', icon: '🗺️', size: [1.8, 1.0, 1.2], hp: 500, mat: 'wood', heavy: true, fixed: true,
    col: [[0.36, 0.28, 0.18], [0.42, 0.5, 0.32], [0.55, 0.46, 0.3], [0.25, 0.42, 0.6], [0.75, 0.15, 0.1], [0.15, 0.3, 0.75], [0.2, 0.2, 0.2]],
    parts: [
      ['box', 0, 0.9, 0, 1.8, 0.08, 1.2, 0], ['box', 0, 0.945, 0, 1.68, 0.01, 1.08, 1], ['box', -0.4, 0.951, -0.2, 0.6, 0.004, 0.4, 2], ['box', 0.45, 0.951, 0.25, 0.5, 0.004, 0.3, 2], ['box', 0.1, 0.952, 0, 1.6, 0.004, 0.08, 3],
      ...[[-0.5, 0.1, 4], [-0.3, -0.3, 4], [0.5, -0.2, 5], [0.3, 0.35, 5], [0.0, 0.2, 4]].map(([x, z, k]) => ['cyl', x, 0.95, z, 0.03, 0.06, k, 0.015, 6]),
      ...[[-0.82, -0.5], [0.82, -0.5], [-0.82, 0.5], [0.82, 0.5]].map(([x, z]) => ['box', x, 0.43, z, 0.08, 0.86, 0.08, 6]), ['box', 0, 0.2, 0, 1.6, 0.04, 1.0, 0],
    ],
  },
  commsdesk: {
    name: 'radio desk', icon: '📡', size: [1.5, 1.45, 0.72], hp: 600, mat: 'metal', heavy: true, fixed: true,
    col: [[0.14, 0.15, 0.12], OD, BLK, [0.06, 0.3, 0.1], [0.75, 0.55, 0.1], [0.35, 0.35, 0.33]],
    parts: [
      ['box', 0, 0.74, 0, 1.5, 0.05, 0.72, 0], ['box', -0.7, 0.37, 0, 0.06, 0.74, 0.66, 0], ['box', 0.7, 0.37, 0, 0.06, 0.74, 0.66, 0],
      ...[-0.42, 0.0, 0.42].flatMap((x, k) => [['box', x, 0.92, -0.16, 0.38, 0.3, 0.36, 1], ['box', x, 0.94, 0.022, 0.32, 0.2, 0.004, 2], ['box', x - 0.06, 0.97, 0.025, 0.14, 0.05, 0.004, 3 + (k % 2)], ['box', x, 1.22, -0.18, 0.36, 0.26, 0.32, k % 2 ? 1 : 0], ['box', x, 1.23, -0.017, 0.3, 0.16, 0.004, 3]]),
      ['box', 0.25, 0.78, 0.2, 0.08, 0.04, 0.1, 5], ['cyl', 0.25, 0.8, 0.2, 0.008, 0.18, 2, 0.008, 4],
    ],
  },
  gearrack: {
    name: 'equipment rack', icon: '🗄️', size: [1.2, 1.9, 0.45], hp: 450, mat: 'metal', heavy: true, fixed: true,
    col: [[0.26, 0.28, 0.26], OD, [0.36, 0.4, 0.25], OD2, KHAKI],
    parts: [
      ...[[-0.58, -0.2], [0.58, -0.2], [-0.58, 0.2], [0.58, 0.2]].map(([x, z]) => ['box', x, 0.95, z, 0.04, 1.9, 0.04, 0]), ...[0.1, 0.75, 1.4, 1.88].map((y) => ['box', 0, y, 0, 1.18, 0.03, 0.44, 0]),
      ...[-0.4, 0, 0.4].map((x) => ['cyl', x, 1.42, 0, 0.15, 0.12, 1, 0.1, 10]), ...[-0.35, 0.05, 0.42].map((x, k) => ['box', x, 1.0, 0, 0.3, 0.46, 0.2, k % 2 ? 3 : 2]),
      ['box', -0.3, 0.27, 0, 0.42, 0.32, 0.36, 4], ['box', 0.3, 0.24, 0, 0.42, 0.26, 0.36, 1],
    ],
  },
  shelves: {
    name: 'stores shelving', icon: '🗃️', size: [1.0, 1.9, 0.45], hp: 350, mat: 'metal', heavy: true, fixed: true,
    col: [[0.3, 0.33, 0.3], [0.52, 0.55, 0.5], OD, KHAKI, [0.55, 0.45, 0.3]],
    parts: [...[[-0.48, -0.2], [0.48, -0.2], [-0.48, 0.2], [0.48, 0.2]].map(([x, z]) => ['box', x, 0.95, z, 0.04, 1.9, 0.04, 0]), ...[0.1, 0.55, 1.0, 1.45, 1.88].map((y) => ['box', 0, y, 0, 0.98, 0.025, 0.44, 1]), ['box', -0.2, 0.26, 0, 0.42, 0.3, 0.36, 2], ['box', 0.25, 0.7, 0, 0.36, 0.26, 0.34, 3], ['box', -0.18, 1.15, 0, 0.5, 0.26, 0.36, 4], ['box', 0.2, 1.6, 0, 0.4, 0.26, 0.34, 2]],
  },
  lockers: {
    name: 'lockers', icon: '🚪', size: [0.9, 1.85, 0.45], hp: 450, mat: 'metal', heavy: true, fixed: true,
    col: [[0.1, 0.12, 0.07], [0.13, 0.15, 0.09], BLK, [0.5, 0.5, 0.48]],
    parts: [['box', 0, 0.925, 0, 0.9, 1.85, 0.45, 0], ...[-0.3, 0, 0.3].flatMap((x) => [['box', x, 0.95, 0.227, 0.28, 1.72, 0.004, 1], ['box', x, 1.68, 0.23, 0.18, 0.12, 0.004, 2], ['box', x + 0.1, 1.0, 0.235, 0.025, 0.12, 0.014, 3]])],
  },
  desk: {
    name: 'desk', icon: '🖥️', size: [1.2, 1.1, 0.65], hp: 300, mat: 'metal', heavy: true, fixed: true,
    col: [[0.2, 0.21, 0.18], [0.12, 0.13, 0.11], BLK, [0.05, 0.2, 0.08], [0.7, 0.68, 0.6]],
    parts: [['box', 0, 0.74, 0, 1.2, 0.04, 0.65, 0], ['box', -0.42, 0.37, 0, 0.34, 0.72, 0.6, 1], ['box', 0.56, 0.37, 0, 0.04, 0.72, 0.6, 1], ['box', 0.15, 0.95, -0.15, 0.5, 0.38, 0.38, 1], ['box', 0.15, 0.97, 0.042, 0.4, 0.28, 0.004, 3], ['box', 0.15, 0.765, 0.15, 0.44, 0.02, 0.16, 2], ['box', -0.4, 0.78, 0.1, 0.22, 0.04, 0.3, 4]],
  },
  medbed: {
    name: 'medical bed', icon: '🛏️', size: [1.95, 0.8, 0.85], hp: 400, mat: 'metal', heavy: true, fixed: true,
    col: [[0.45, 0.47, 0.47], [0.66, 0.66, 0.62], [0.2, 0.36, 0.26], BLK],
    parts: [['box', 0, 0.6, 0, 1.95, 0.06, 0.85, 0], ['box', 0, 0.68, 0, 1.85, 0.12, 0.78, 1], ['box', 0.2, 0.745, 0, 1.3, 0.02, 0.8, 2], ['box', -0.75, 0.76, 0, 0.32, 0.08, 0.55, 1], ['box', 0, 0.3, 0, 1.7, 0.04, 0.7, 0], ...[[-0.9, -0.36], [0.9, -0.36], [-0.9, 0.36], [0.9, 0.36]].map(([x, z]) => ['box', x, 0.3, z, 0.05, 0.6, 0.05, 0]), ...[[-0.9, -0.36], [0.9, 0.36]].map(([x, z]) => ['cyl', x, 0, z, 0.05, 0.06, 3, 0.05, 8])],
  },
  workbench: {
    name: 'workbench', icon: '🛠️', size: [1.6, 1.0, 0.7], hp: 380, mat: 'wood', heavy: true, fixed: true,
    col: [[0.5, 0.4, 0.26], [0.3, 0.33, 0.26], [0.3, 0.3, 0.32], [0.7, 0.15, 0.1], [0.55, 0.55, 0.55]],
    parts: [['box', 0, 0.9, 0, 1.6, 0.06, 0.7, 0], ...[[-0.74, -0.3], [0.74, -0.3], [-0.74, 0.3], [0.74, 0.3]].map(([x, z]) => ['box', x, 0.44, z, 0.06, 0.88, 0.06, 2]), ['box', 0, 0.2, 0, 1.5, 0.03, 0.6, 2], ['box', 0.5, 0.97, -0.1, 0.3, 0.1, 0.2, 1], ['box', -0.4, 0.95, 0.1, 0.25, 0.06, 0.12, 3], ['box', -0.05, 0.94, -0.15, 0.4, 0.03, 0.06, 4]],
  },
  generator: {
    name: 'generator', icon: '⚙️', size: [1.9, 1.4, 1.0], hp: 900, mat: 'metal', heavy: true, fixed: true,
    col: [OD, OD2, BLK, YEL, [0.55, 0.55, 0.52]],
    parts: [['box', 0, 0.1, 0, 1.9, 0.2, 1.0, 1], ['box', -0.25, 0.7, 0, 1.3, 1.0, 0.9, 0], ['box', 0.62, 0.6, 0, 0.5, 0.8, 0.8, 1], ['box', -0.25, 0.7, 0.452, 1.1, 0.7, 0.004, 2], ['box', -0.25, 1.22, 0.452, 1.1, 0.06, 0.004, 3], ['cyl', 0.62, 1.0, -0.2, 0.07, 0.4, 4, 0.07, 8], ['box', 0.62, 0.7, 0.402, 0.3, 0.2, 0.004, 4]],
  },
  truck: {
    name: 'army truck', icon: '🚚', size: [5.4, 2.8, 1.76], hp: 3000, mat: 'metal', heavy: true, fixed: true,
    col: [OD, OD2, TYRE, [0.04, 0.06, 0.08], [0.16, 0.17, 0.08], [0.6, 0.5, 0.2], [0.12, 0.12, 0.12]],
    parts: [
      ['box', 0, 0.75, 0, 5.2, 0.3, 0.8, 6], // (the chassis)
      ['box', 1.95, 1.35, 0, 1.4, 1.5, 1.7, 0], ['box', 2.55, 1.0, 0, 0.3, 0.6, 1.72, 1], ['box', 2.68, 0.95, 0, 0.04, 0.5, 1.1, 6], ['box', 1.95, 1.75, 0, 1.2, 0.5, 1.72, 3], ['box', 2.66, 1.7, 0, 0.04, 0.5, 1.55, 3], // (the cab, its grille and windows)
      ['box', -0.75, 1.15, 0, 3.6, 0.3, 1.76, 1], ['box', -0.75, 1.95, 0, 3.6, 1.35, 1.74, 4], ['box', -0.75, 2.66, 0, 3.6, 0.08, 1.6, 4], ...[-2.4, -1.2, 0, 0.9].map((x) => ['box', x, 2.0, 0, 0.05, 1.42, 1.78, 1]), // (the bed and its canvas tilt)
      ['box', -2.57, 1.9, 0, 0.04, 0.9, 1.5, 5], // (the canvas's tied-back flap)
      ...[2.0, -0.9, -2.0].flatMap((x) => [...wheel(x, 0.5, -0.7, 0.5, 0.34, 2), ...wheel(x, 0.5, 0.7, 0.5, 0.34, 2)]),
      ['box', 2.4, 1.85, -0.9, 0.08, 0.25, 0.08, 6], ['box', 2.4, 1.85, 0.9, 0.08, 0.25, 0.08, 6], ['box', 2.7, 0.75, -0.55, 0.04, 0.16, 0.22, 5], ['box', 2.7, 0.75, 0.55, 0.04, 0.16, 0.22, 5],
    ],
  },
  jeep: {
    name: 'jeep', icon: '🚙', size: [3.7, 1.8, 1.75], hp: 2200, mat: 'metal', heavy: true, fixed: true,
    col: [OD, OD2, TYRE, [0.04, 0.06, 0.08], [0.12, 0.12, 0.12], [0.6, 0.5, 0.2], WHITE],
    parts: [
      ['box', 0, 0.6, 0, 3.5, 0.2, 1.1, 4], ['box', 0.95, 0.9, 0, 1.5, 0.45, 1.6, 0], ['box', -0.75, 0.85, 0, 2.0, 0.6, 1.7, 0], ['box', 1.72, 0.82, 0, 0.06, 0.4, 1.3, 1],
      ['box', 0.2, 1.25, 0, 0.05, 0.5, 1.6, 3], ['box', -1.0, 1.4, 0, 0.06, 0.06, 1.6, 4], ['box', -1.0, 1.15, -0.78, 0.06, 0.55, 0.06, 4], ['box', -1.0, 1.15, 0.78, 0.06, 0.55, 0.06, 4], // (windscreen, roll bar)
      ['box', -0.45, 1.0, -0.4, 0.5, 0.35, 0.5, 1], ['box', -0.45, 1.0, 0.4, 0.5, 0.35, 0.5, 1], ['box', -1.4, 1.0, 0, 0.6, 0.3, 1.2, 1], // (seats)
      ...[1.2, -1.2].flatMap((x) => [...wheel(x, 0.38, -0.78, 0.38, 0.28, 2), ...wheel(x, 0.38, 0.78, 0.38, 0.28, 2)]), ...wheel(-1.85, 0.85, 0, 0.36, 0.22, 2), ['box', 0.95, 1.135, 0, 0.5, 0.004, 0.5, 6],
    ],
  },
};

/** Where the map puts its furniture (objects.place): bunks and footlockers down the barracks' long walls, the mess hall's
 *  tables and counter, the map table, the radio desks, the armoury's racks and lockers, the motor pool's trucks and jeeps
 *  along its long walls, shelving, desks, beds, the generator. */
function equip(map, rnd) {
  const out = []; const mb = map.mb; if (!mb) return out;
  const SZ = (k) => (OWN[k] ? OWN[k].size : k === 'chair' ? [0.6, 0.98, 0.6] : [0.6, 1, 0.6]);
  const wallOn = (c, r, d) => M.wallAt(map, c, r, d) && M.edgeKind(map, c, r, d) === M.KIND.wall;
  const put = (c, r, d, k, along = 0, out2 = 0) => {
    const s = SZ(k); const [dx, dz] = DIRS[d]; const off = C / 2 - HW - s[2] / 2 - 0.04 - out2; const ax = d % 2 ? [0, 1] : [1, 0];
    out.push({ k, x: (c + 0.5) * C + dx * off + ax[0] * along, z: (r + 0.5) * C + dz * off + ax[1] * along, yaw: BACK[d] });
  };
  for (const rm of map.rooms) {
    if (rm.kind === 'gallery') continue;
    const cells = []; for (let r = rm.r0; r < rm.r0 + rm.h; r++) for (let c = rm.c0; c < rm.c0 + rm.w; c++) cells.push([c, r]);
    const isDoor = (c, r) => rm.doors.some(([a, b]) => a === c && b === r);
    const alongX = rm.w >= rm.h; const longW = alongX ? [0, 2] : [1, 3];
    if (rm.kind === 'motor') {
      // the vehicles, nose to tail along the long walls (a truck first on one side, jeeps after), clear of the doors
      for (const d of longW) {
        const row = d === 0 ? rm.r0 : d === 2 ? rm.r0 + rm.h - 1 : d === 3 ? rm.c0 : rm.c0 + rm.w - 1;
        const L = (alongX ? rm.w : rm.h) * C; let s = 0.35; let first = d === longW[0];
        while (s < L - 1) {
          const k = first && L - s > 5.8 ? 'truck' : 'jeep'; const len = SZ(k)[0]; first = false;
          if (s + len > L - 0.35) break;
          const span = [Math.floor(s / C), Math.floor((s + len) / C)];
          const blocked = rm.doors.some(([a, b]) => (alongX ? b === row && a - rm.c0 >= span[0] && a - rm.c0 <= span[1] : a === row && b - rm.r0 >= span[0] && b - rm.r0 <= span[1]));
          if (blocked) { s += C; continue; }
          const deep = SZ(k)[2] / 2 + HW + 0.1; const mid = (alongX ? rm.c0 : rm.r0) * C + s + len / 2;
          const line = d === 0 ? rm.r0 * C + deep : d === 2 ? (rm.r0 + rm.h) * C - deep : d === 3 ? rm.c0 * C + deep : (rm.c0 + rm.w) * C - deep;
          out.push({ k, x: alongX ? mid : line, z: alongX ? line : mid, yaw: BACK[d] });
          s += len + 0.5 + rnd() * 0.6;
        }
      }
      // a workbench and a jerrycan or two on an end wall
      const endD = alongX ? (rnd() < 0.5 ? 1 : 3) : (rnd() < 0.5 ? 0 : 2);
      const ec = endD === 1 ? [rm.c0 + rm.w - 1, rm.r0 + Math.floor(rm.h / 2)] : endD === 3 ? [rm.c0, rm.r0 + Math.floor(rm.h / 2)] : endD === 0 ? [rm.c0 + Math.floor(rm.w / 2), rm.r0] : [rm.c0 + Math.floor(rm.w / 2), rm.r0 + rm.h - 1];
      if (wallOn(ec[0], ec[1], endD) && !isDoor(ec[0], ec[1])) put(ec[0], ec[1], endD, 'workbench');
      continue;
    }
    if (rm.kind === 'mess') {
      for (const [c, r] of cells) if (!isDoor(c, r) && rnd() < 0.8) out.push({ k: 'messtable', x: M.center(c), z: M.center(r), yaw: alongX ? 0 : Math.PI / 2 });
      // the counter on an end wall
      const endD = alongX ? 1 : 2; const ec = endD === 1 ? [rm.c0 + rm.w - 1, rm.r0 + Math.floor(rm.h / 2)] : [rm.c0 + Math.floor(rm.w / 2), rm.r0 + rm.h - 1];
      if (wallOn(ec[0], ec[1], endD) && !isDoor(ec[0], ec[1])) { out.splice(out.findIndex((o) => o.k === 'messtable' && Math.abs(o.x - M.center(ec[0])) < 0.1 && Math.abs(o.z - M.center(ec[1])) < 0.1) >>> 0, 1); put(ec[0], ec[1], endD, 'counter'); }
      continue;
    }
    if (rm.kind === 'briefing') {
      // (the map table in the middle of one cell, so there's room all round it: the path check keeps every way through open)
      const x = M.center(rm.c0 + Math.floor((rm.w - 1) / 2)); const z = M.center(rm.r0 + Math.floor((rm.h - 1) / 2));
      out.push({ k: 'maptable', x, z, yaw: alongX ? 0 : Math.PI / 2 });
    }
    for (const [c, r] of cells) {
      if (isDoor(c, r)) continue;
      const ws = [0, 1, 2, 3].filter((d) => wallOn(c, r, d) && (rm.kind !== 'barracks' && rm.kind !== 'medbay' ? true : longW.includes(d)));
      if (!ws.length) continue;
      const d = ws[Math.floor(rnd() * ws.length)];
      const k = { barracks: 'bunk', armoury: rnd() < 0.7 ? 'gearrack' : 'lockers', comms: 'commsdesk', store: 'shelves', office: rnd() < 0.6 ? 'desk' : 'lockers', medbay: rnd() < 0.7 ? 'medbed' : 'lockers', generator: rnd() < 0.4 ? 'generator' : 'shelves', briefing: rnd() < 0.5 ? 'lockers' : null }[rm.kind];
      if (!k || rnd() < (rm.kind === 'barracks' ? 0.12 : 0.35)) continue;
      put(c, r, d, k, k === 'bunk' || k === 'medbed' ? 0 : (rnd() - 0.5) * (C - SZ(k)[0] - 0.4));
      if (k === 'bunk' && rnd() < 0.75) put(c, r, d, 'footlocker', (rnd() - 0.5) * 0.6, 1.0);
      if ((k === 'commsdesk' || k === 'desk') && rnd() < 0.8) put(c, r, d, 'chair', 0, 0.78);
    }
  }
  return out;
}

/** Where natural ones don't go: the checkpoints (the sandbags are there), the blast door's cell, and the strip by a
 *  blast-door frame (its jambs). */
function keepClear(map, rc) {
  const mb = map.mb; if (!mb) return false;
  const c0 = Math.floor(rc[0] / C); const c1 = Math.floor(rc[2] / C); const r0 = Math.floor(rc[1] / C); const r1 = Math.floor(rc[3] / C);
  for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) {
    if (mb.checks.some((k) => k.c === c && k.r === r) || (mb.door && mb.door.c === c && mb.door.r === r)) return true;
  }
  for (const [c, r, d] of mb.blast) {
    const ex = M.center(c) + DIRS[d][0] * C / 2; const ez = M.center(r) + DIRS[d][1] * C / 2;
    const near = d % 2 ? Math.abs((rc[0] + rc[2]) / 2 - ex) < (rc[2] - rc[0]) / 2 + 0.3 && rc[3] > ez - C / 2 && rc[1] < ez + C / 2 : Math.abs((rc[1] + rc[3]) / 2 - ez) < (rc[3] - rc[1]) / 2 + 0.3 && rc[2] > ex - C / 2 && rc[0] < ex + C / 2;
    if (near) return true;
  }
  return false;
}

export const baseLayout = {
  build: (map, X) => buildBase(map, X),
  // (Shrunk's mouse holes: not behind a checkpoint's sandbags, nor inside the armoury's cage)
  holeOk: (map, c, r) => { const mb = map.mb; if (!mb) return true; const i = r * map.cols + c; const rm = mb.kind[i] === mb.K.room ? map.rooms[mb.roomAt[i]] : null; return !mb.checks.some((k) => k.c === c && k.r === r) && !(rm && rm.kind === 'armoury'); },
  // (the way out of a one-floor round: a plain stretch of the outside wall, never the railing or the blast door)
  exitOk: (map, c, r, d) => M.edgeKind(map, c, r, d) === M.KIND.wall,
  // (breakers and the vault's switches: in the rooms, the motor pool and the gallery; never on the corridors)
  breakerOk: (map, c, r) => Boolean(map.mb) && map.mb.kind[r * map.cols + c] !== map.mb.K.corr,
};

// ------------------------------------------------------------------ outside the walls (the hangar)
/** A point beyond side s's outside wall: `along` it (metres), `out` from it, y up. */
const beyond = (map, s, along, out, y) => (s === 0 ? [along, y, -out] : s === 2 ? [along, y, map.D + out] : s === 1 ? [map.W + out, y, along] : [-out, y, along]);
const HANGAR = { deck: -3.4, far: 26, roof: 13, door: [9, 6.2] };
/** What's parked down in the hangar (metres along it, out from the railing): fractions of its length. */
function hangarPlan(L) {
  return { heli: [L * 0.24, 13], trucks: [[L * 0.6, 8.5], [L * 0.8, 17]], jeep: [L * 0.68, 19.5], door: L / 2, net: [L * 0.6, 8.5], flags: [L * 0.18, L * 0.42, L * 0.72, L * 0.9].map((a) => [a, 11]) };
}
/** The searchlights: one every ~13 m along the railing, high on the hangar's side. */
function searchSpots(map) {
  const L = map.mb.hS % 2 === 0 ? map.W : map.D; const k = Math.max(2, Math.round(L / 13));
  return Array.from({ length: k }, (_, j) => ({ a: (L * (j + 0.5)) / k, ph: j * 1.7 + 0.4 }));
}

/** A model from parts (the objects' shape) built into the props' batches: at (x, y, z), turned yaw. */
function partsInto(B, mat, def, x, y, z, yaw, s = 1) {
  const cs = Math.cos(yaw); const sn = Math.sin(yaw);
  for (const p of def.parts) {
    const lx = p[1] * s; const lz = p[3] * s; const wx = x + lx * cs + lz * sn; const wz = z - lx * sn + lz * cs;
    if (p[0] === 'box') B.at(mat, wx, wz).box(wx, y + p[2] * s, wz, p[4] * s, p[5] * s, p[6] * s, { yaw, col: def.col[p[7]] || [1, 1, 1] });
    else B.at(mat, wx, wz).cyl([wx, y + p[2] * s, wz], [wx, y + (p[2] + p[5]) * s, wz], p[4] * s, { r2: (p[7] ?? p[4]) * s, segs: p[8] || 10, col: def.col[p[6]] || [1, 1, 1], caps: true });
  }
}

// ------------------------------------------------------------------ the pictures (canvas)
const SIGNS = ['CHECKPOINT · HALT', 'BARRACKS', 'MESS HALL', 'ARMOURY', 'BRIEFING', 'COMMS', 'MOTOR POOL', 'HANGAR', 'MEDICAL', 'GENERATOR', 'STORES', 'OFFICE', 'LIGHTS OUT 2200', 'AUTHORISED ONLY', 'SECTOR B9', 'BLAST DOOR · KEEP CLEAR'];
const SIGN_OF = { barracks: 1, mess: 2, armoury: 3, briefing: 4, comms: 5, motor: 6, gallery: 7, medbay: 8, generator: 9, store: 10, office: 11 };
/** The signs: 16 stencilled plates in one picture (2 across, 8 down). */
function signsTex(lib) {
  return lib.canvas('mb-signs', [512, 512], (g, w, h) => {
    const sw = w / 2; const sh = h / 8;
    SIGNS.forEach((t, k) => {
      const x = (k % 2) * sw; const y = Math.floor(k / 2) * sh;
      g.save(); g.beginPath(); g.rect(x, y, sw, sh); g.clip(); // (each plate stays in its own slot)
      const warn = k === 0 || k === 15; const plain = k >= 12 && k <= 14;
      g.fillStyle = warn ? '#d8b21e' : plain ? '#e4e0d0' : '#3b4426'; g.fillRect(x + 2, y + 2, sw - 4, sh - 4);
      if (warn) { g.fillStyle = '#151513'; for (let s = -sh; s < sw; s += 24) { g.beginPath(); g.moveTo(x + s, y + sh - 2); g.lineTo(x + s + 10, y + sh - 2); g.lineTo(x + s + 10 + 8, y + sh - 12); g.lineTo(x + s + 8, y + sh - 12); g.fill(); } }
      g.fillStyle = warn ? '#151513' : plain ? '#2a2a26' : '#e8e2c6';
      let fs = 27; g.font = `bold ${fs}px "Courier New", monospace, "Noto Color Emoji"`; while (fs > 12 && g.measureText(t).width > sw - 20) { fs -= 1; g.font = `bold ${fs}px "Courier New", monospace, "Noto Color Emoji"`; }
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(t, x + sw / 2, y + sh / 2 - (warn ? 3 : 0));
      g.restore();
    });
  });
}
const signUV = (k) => { const u0 = (k % 2) * 0.5; const row = Math.floor(k / 2); return [u0, 1 - (row + 1) / 8, u0 + 0.5, 1 - row / 8]; };
/** The briefing room's wall map: contours, a grid, a river, arrows. */
function wallMapTex(lib) {
  return lib.canvas('mb-wallmap', [512, 320], (g, w, h, r) => {
    g.fillStyle = '#d7d0b4'; g.fillRect(0, 0, w, h);
    for (let k = 0; k < 9; k++) { g.strokeStyle = k % 3 ? 'rgba(140,110,70,0.5)' : 'rgba(110,80,50,0.7)'; g.lineWidth = 1.2; g.beginPath(); for (let a = 0; a <= 64; a++) { const t = (a / 64) * TAU; const rr = 30 + k * 16 + Math.sin(t * 3 + k) * 8; const x = 180 + Math.cos(t) * rr * 1.3; const y = 150 + Math.sin(t) * rr * 0.8; if (a) g.lineTo(x, y); else g.moveTo(x, y); } g.stroke(); }
    g.strokeStyle = '#4c79a8'; g.lineWidth = 6; g.beginPath(); g.moveTo(0, 250); g.bezierCurveTo(140, 200, 260, 300, w, 210); g.stroke();
    g.strokeStyle = 'rgba(40,40,40,0.35)'; g.lineWidth = 1; for (let x = 0; x < w; x += 48) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); } for (let y = 0; y < h; y += 48) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); }
    for (const [x0, y0, x1, y1, c] of [[60, 90, 200, 140, '#b8241c'], [420, 80, 300, 160, '#1f4fae'], [380, 260, 260, 200, '#1f4fae']]) { g.strokeStyle = c; g.fillStyle = c; g.lineWidth = 5; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke(); const a = Math.atan2(y1 - y0, x1 - x0); g.beginPath(); g.moveTo(x1, y1); g.lineTo(x1 - Math.cos(a - 0.5) * 16, y1 - Math.sin(a - 0.5) * 16); g.lineTo(x1 - Math.cos(a + 0.5) * 16, y1 - Math.sin(a + 0.5) * 16); g.fill(); }
    for (let k = 0; k < 7; k++) { g.fillStyle = r() < 0.5 ? '#b8241c' : '#1f4fae'; g.beginPath(); g.arc(40 + r() * (w - 80), 30 + r() * (h - 60), 6, 0, TAU); g.fill(); }
    g.strokeStyle = '#3b3a30'; g.lineWidth = 8; g.strokeRect(0, 0, w, h);
  });
}
/** The comms room's screens: a radar sweep and blips, a waveform, a frequency list. */
function screensTex(lib) {
  return lib.canvas('mb-screens', [512, 256], (g, w, h, r) => {
    g.fillStyle = '#0a120c'; g.fillRect(0, 0, w, h);
    const cx = 128; const cy = 128; g.strokeStyle = '#2f9a48'; g.lineWidth = 2;
    for (const rr of [30, 60, 90, 116]) { g.beginPath(); g.arc(cx, cy, rr, 0, TAU); g.stroke(); }
    g.beginPath(); g.moveTo(cx - 116, cy); g.lineTo(cx + 116, cy); g.moveTo(cx, cy - 116); g.lineTo(cx, cy + 116); g.stroke();
    const grd = g.createLinearGradient(cx, cy, cx + 110, cy - 60); grd.addColorStop(0, 'rgba(90,255,130,0.6)'); grd.addColorStop(1, 'rgba(90,255,130,0)');
    g.fillStyle = grd; g.beginPath(); g.moveTo(cx, cy); g.arc(cx, cy, 116, -0.9, -0.3); g.fill();
    g.fillStyle = '#7dffa0'; for (let k = 0; k < 6; k++) { g.beginPath(); g.arc(cx + (r() - 0.5) * 180, cy + (r() - 0.5) * 180, 3, 0, TAU); g.fill(); }
    g.strokeStyle = '#3fd060'; g.lineWidth = 2; g.beginPath(); for (let x = 270; x < 500; x++) { const y = 70 + Math.sin(x * 0.11) * 18 * Math.sin(x * 0.013) + (r() - 0.5) * 6; if (x === 270) g.moveTo(x, y); else g.lineTo(x, y); } g.stroke();
    g.fillStyle = '#5fe080'; g.font = 'bold 15px "Courier New", monospace, "Noto Color Emoji"';
    ['CH 1  41.250', 'CH 2  43.875', 'CH 3  ------', 'GUARD 121.5'].forEach((t, k) => g.fillText(t, 280, 150 + k * 24));
  });
}
/** A noticeboard: cork, pinned sheets (lines for writing), a roster grid. */
function boardTex(lib) {
  return lib.canvas('mb-board', [256, 160], (g, w, h, r) => {
    g.fillStyle = '#8a6a44'; g.fillRect(0, 0, w, h); g.fillStyle = '#a5845a'; g.fillRect(8, 8, w - 16, h - 16);
    for (let k = 0; k < 5; k++) {
      const x = 16 + k * 46 + r() * 6; const y = 14 + r() * 30; g.save(); g.translate(x + 20, y + 30); g.rotate((r() - 0.5) * 0.12); g.fillStyle = k === 2 ? '#e8e0b0' : '#f2efe6'; g.fillRect(-20, -30, 40, 56);
      g.strokeStyle = 'rgba(40,40,60,0.6)'; g.lineWidth = 1; for (let y2 = -22; y2 < 22; y2 += 6) { g.beginPath(); g.moveTo(-15, y2); g.lineTo(-15 + 10 + r() * 18, y2); g.stroke(); }
      g.fillStyle = '#b82a20'; g.beginPath(); g.arc(0, -27, 3, 0, TAU); g.fill(); g.restore();
    }
    g.strokeStyle = 'rgba(30,30,30,0.6)'; g.strokeRect(150, 100, 90, 48); for (let x = 165; x < 240; x += 15) { g.beginPath(); g.moveTo(x, 100); g.lineTo(x, 148); g.stroke(); }
  });
}
/** The flags: three made-up unit banners (olive with a gold star, navy with a compass rose, maroon with chevrons). */
function flagsTex(lib) {
  return lib.canvas('mb-flags', [384, 192], (g, w, h) => {
    const fw = w / 3;
    [['#4a5530', '#d9b44a'], ['#22304e', '#e6e6dc'], ['#5a1f22', '#d9b44a']].forEach(([bg, fg], k) => {
      const x = k * fw; g.fillStyle = bg; g.fillRect(x, 0, fw, h); g.fillStyle = fg; g.strokeStyle = fg; g.lineWidth = 4;
      g.strokeRect(x + 6, 6, fw - 12, h - 12);
      const cx = x + fw / 2; const cy = h * 0.42;
      if (k === 0) { g.beginPath(); for (let j = 0; j < 10; j++) { const a = -Math.PI / 2 + (j * Math.PI) / 5; const rr = j % 2 ? 14 : 34; g.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr); } g.fill(); } else if (k === 1) { for (let j = 0; j < 8; j++) { const a = (j * Math.PI) / 4; const rr = j % 2 ? 18 : 36; g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + Math.cos(a - 0.2) * 8, cy + Math.sin(a - 0.2) * 8); g.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr); g.lineTo(cx + Math.cos(a + 0.2) * 8, cy + Math.sin(a + 0.2) * 8); g.fill(); } } else { for (let j = 0; j < 3; j++) { g.beginPath(); g.moveTo(cx - 30, cy - 18 + j * 16); g.lineTo(cx, cy - 2 + j * 16); g.lineTo(cx + 30, cy - 18 + j * 16); g.lineTo(cx + 30, cy - 8 + j * 16); g.lineTo(cx, cy + 8 + j * 16); g.lineTo(cx - 30, cy - 8 + j * 16); g.fill(); } }
      g.font = 'bold 22px "Courier New", monospace, "Noto Color Emoji"'; g.textAlign = 'center'; g.fillText('B9', cx, h * 0.84);
    });
  });
}
/** Camo netting: leaf scraps in three greens and a brown on an open mesh (the gaps see-through). */
function netTex(lib) {
  return lib.canvas('mb-net', 256, (g, w, h, r) => {
    g.clearRect(0, 0, w, h);
    g.strokeStyle = 'rgba(40,44,30,1)'; g.lineWidth = 2; for (let k = -w; k < w * 2; k += 14) { g.beginPath(); g.moveTo(k, 0); g.lineTo(k + w, h); g.stroke(); g.beginPath(); g.moveTo(k + w, 0); g.lineTo(k, h); g.stroke(); }
    const cols = ['#3b4a26', '#556b2f', '#6b5a3a', '#2c3520'];
    for (let k = 0; k < 900; k++) { g.fillStyle = cols[Math.floor(r() * 4)]; const x = r() * w; const y = r() * h; g.save(); g.translate(x, y); g.rotate(r() * TAU); g.fillRect(-5, -3, 10 + r() * 6, 6); g.restore(); }
  }, { repeat: true });
}
/** A glow along a beam (searchlights, the beacons' beams): bright at its root, nothing at its end. */
function beamTex(lib) {
  return lib.canvas('mb-beam', [32, 128], (g, w, h) => {
    const grd = g.createLinearGradient(0, 0, 0, h); grd.addColorStop(0, 'rgba(255,255,255,0)'); grd.addColorStop(0.7, 'rgba(255,255,255,0.35)'); grd.addColorStop(1, 'rgba(255,255,255,1)');
    g.fillStyle = grd; g.fillRect(0, 0, w, h);
    const sd = g.createLinearGradient(0, 0, w, 0); sd.addColorStop(0, 'rgba(0,0,0,1)'); sd.addColorStop(0.5, 'rgba(0,0,0,0)'); sd.addColorStop(1, 'rgba(0,0,0,1)');
    g.globalCompositeOperation = 'destination-out'; g.fillStyle = sd; g.fillRect(0, 0, w, h);
  });
}
/** A soft round spot (a searchlight's pool on the floor). */
function spotTex(lib) {
  return lib.canvas('mb-spot', 64, (g, w) => { const grd = g.createRadialGradient(w / 2, w / 2, 1, w / 2, w / 2, w / 2); grd.addColorStop(0, 'rgba(255,255,255,1)'); grd.addColorStop(0.55, 'rgba(255,255,255,0.45)'); grd.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = grd; g.fillRect(0, 0, w, w); });
}
/** The tunnel beyond a blast door, lit by sodium lamps (unlit material: the picture is its light). */
function tunnelTex(lib) {
  return lib.canvas('mb-tunnel', [128, 256], (g, w, h) => {
    const grd = g.createLinearGradient(0, 0, 0, h); grd.addColorStop(0, '#2a241a'); grd.addColorStop(0.5, '#6e5a38'); grd.addColorStop(1, '#3a3020');
    g.fillStyle = grd; g.fillRect(0, 0, w, h); g.fillStyle = 'rgba(0,0,0,0.25)'; for (let y = 0; y < h; y += 32) g.fillRect(0, y, w, 2);
    g.fillStyle = '#d8b21e'; g.fillRect(w / 2 - 3, 0, 6, h);
  });
}

// ------------------------------------------------------------------ decorations
function baseProps(K) {
  const { onFace, faceYaw, spans, plate, wallPipe, valve, gauge, gaugeTex, cellLit, glowMaterial, hatchTex, puddleMat, puddles } = K;
  return {
    materials(T, lib, U) {
      const col = (c, o = {}) => cellLit(new T.MeshStandardMaterial({ color: c, roughness: 0.6, metalness: 0.2, vertexColors: true, ...o }), U);
      const map = (t, o = {}) => cellLit(new T.MeshStandardMaterial({ map: t, roughness: 0.6, ...o }), U);
      const pipe = lib.get('pipe');
      return {
        paint: { m: col(0xffffff, { roughness: 0.75, metalness: 0.1 }) },
        steel: { m: col(0x8a8d88, { roughness: 0.45, metalness: 0.65 }), shadow: true },
        olive: { m: col(0xffffff, { roughness: 0.7, metalness: 0.25 }), shadow: true },
        conduit: { m: cellLit(new T.MeshStandardMaterial({ map: pipe.map, roughness: 0.4, metalness: 0.5, color: 0x7d826e, vertexColors: true }), U) },
        hazard: { m: map(hatchTex(lib), { roughness: 0.6 }) },
        signs: { m: map(signsTex(lib), { roughness: 0.5 }) },
        wallmap: { m: map(wallMapTex(lib), { roughness: 0.7 }) },
        screens: { m: cellLit(new T.MeshStandardMaterial({ map: screensTex(lib), emissive: 0x2a6a38, emissiveIntensity: 0.6, emissiveMap: screensTex(lib), roughness: 0.3 }), U) },
        board: { m: map(boardTex(lib), { roughness: 0.85 }) },
        bags: { m: col(0xffffff, { roughness: 0.95, metalness: 0 }) },
        lineY: { m: col(0xc9a227, { roughness: 0.75, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 }), order: 1 },
        oil: { m: puddleMat(T, lib, U, 0x0c0b09, 0.55) },
        mesh: { m: cellLit(new T.MeshStandardMaterial({ map: lib.canvas('mb-mesh', 128, (g, w) => { g.clearRect(0, 0, w, w); g.strokeStyle = 'rgba(190,195,198,1)'; g.lineWidth = 2.2; for (let k = -w; k < w * 2; k += 16) { g.beginPath(); g.moveTo(k, 0); g.lineTo(k + w, w); g.stroke(); g.beginPath(); g.moveTo(k + w, 0); g.lineTo(k, w); g.stroke(); } }, { repeat: true, srgb: false }), alphaTest: 0.5, side: T.DoubleSide, roughness: 0.5, metalness: 0.7, color: 0xb0b4b0 }), U) },
        valve: { m: col(0xa3241c, { roughness: 0.5, metalness: 0.3 }) },
        gauge: { m: map(gaugeTex(lib), { roughness: 0.3 }) },
        black: { m: cellLit(new T.MeshStandardMaterial({ map: pipe.map, roughness: 0.3, metalness: 0.5, color: 0x26281f, vertexColors: true }), U) },
        concrete: { m: col(0x75736c, { roughness: 0.92, metalness: 0 }) },
        hwall: { m: cellLit(new T.MeshStandardMaterial({ map: lib.get('ceiling').map, roughness: 0.9, color: 0xa8a8a0 }), U) },
        lamp: { m: glowMaterial(T, U, lib.frost(), { color: 0xffc070, gain: 3.2, dim: [0.25, 0.18, 0.1] }) },
        red: { m: glowMaterial(T, U, lib.frost(), { color: 0xff3020, gain: 2.4, dim: [0.35, 0.05, 0.04] }) },
      };
    },
    fixed(X) {
      const { map, B } = X; const mb = map.mb; if (!mb) return;
      const s = mb.hS; const P = (along, out, y) => beyond(map, s, along, out, y);
      const L = s % 2 === 0 ? map.W : map.D; const yawT = s % 2 === 0 ? 0 : Math.PI / 2;
      const { deck, far, roof } = HANGAR; const plan = hangarPlan(L);
      // ---- the gallery's railing: posts, two rails, a kick plate
      for (const [c, r] of mb.rail) {
        const a = (s % 2 === 0 ? c : r) * C;
        for (const y of [1.1, 0.55]) { const p = P(a + C / 2, 0, y); B.at('steel', p[0], p[2]).box(p[0], p[1], p[2], C, 0.05, 0.05, { yaw: yawT }); }
        { const p = P(a + C / 2, 0, 0.08); B.at('hazard', p[0], p[2]).box(p[0], p[1], p[2], C, 0.16, 0.02, { yaw: yawT, m: 0.5 }); }
        for (const t of [0.05, 1.25]) { const p = P(a + t, 0, 0.56); B.at('steel', p[0], p[2]).box(p[0], p[1], p[2], 0.05, 1.12, 0.05, { yaw: yawT }); }
      }
      // ---- the hangar, a storey down: its floor, the far wall, the roof, the wall above the gallery, the ends
      const quad = (mat, a, b, c, d, n, uv = [[0, 0], [1, 0], [1, 1], [0, 1]]) => B.at(mat, (a[0] + c[0]) / 2, (a[2] + c[2]) / 2).quad([a, b, c, d], n, uv);
      const outN = DIRS[s]; const nIn = [-outN[0], 0, -outN[1]]; const nOut = [outN[0], 0, outN[1]];
      for (let a = 0; a < L; a += C * 2) {
        const a1 = Math.min(L, a + C * 2);
        quad('concrete', P(a, 0, deck), P(a1, 0, deck), P(a1, far, deck), P(a, far, deck), [0, 1, 0], [[0, 0], [2, 0], [2, 8], [0, 8]]);
        quad('hwall', P(a, 0.02, deck), P(a1, 0.02, deck), P(a1, 0.02, -0.02), P(a, 0.02, -0.02), nOut, [[0, 0], [1.6, 0], [1.6, 1.1], [0, 1.1]]);
        // (the far wall, round the main blast door's opening)
        { const d0 = plan.door - HANGAR.door[0] / 2; const d1 = plan.door + HANGAR.door[0] / 2; const top = deck + HANGAR.door[1];
          const piece = (x0, x1, y0, y1) => { if (x1 - x0 > 0.01) quad('hwall', P(x0, far, y0), P(x1, far, y0), P(x1, far, y1), P(x0, far, y1), nIn, [[x0 / 3.1, (y0 - deck) / 3.1], [x1 / 3.1, (y0 - deck) / 3.1], [x1 / 3.1, (y1 - deck) / 3.1], [x0 / 3.1, (y1 - deck) / 3.1]]); };
          if (a1 <= d0 || a >= d1) piece(a, a1, deck, roof); else { piece(a, Math.min(a1, d0), deck, roof); piece(Math.max(a, d1), a1, deck, roof); piece(Math.max(a, d0), Math.min(a1, d1), top, roof); } }
        quad('concrete', P(a, 0, roof), P(a1, 0, roof), P(a1, far, roof), P(a, far, roof), [0, -1, 0]);
        quad('hwall', P(a, 0.01, M.CEIL), P(a1, 0.01, M.CEIL), P(a1, 0.01, roof), P(a, 0.01, roof), nOut, [[0, 0], [1.6, 0], [1.6, 3.3], [0, 3.3]]);
        // floor lines: a yellow walkway down its length
        for (const out of [2.2, far - 2.2]) { const p0 = P(a, out - 0.06, deck + 0.01); const p1 = P(a1, out - 0.06, deck + 0.01); const p2 = P(a1, out + 0.06, deck + 0.01); const p3 = P(a, out + 0.06, deck + 0.01); quad('lineY', p0, p1, p2, p3, [0, 1, 0]); }
      }
      for (const a of [0, L]) { const n2 = a ? (s % 2 === 0 ? [-1, 0, 0] : [0, 0, -1]) : (s % 2 === 0 ? [1, 0, 0] : [0, 0, 1]); quad('hwall', P(a, 0, deck), P(a, far, deck), P(a, far, roof), P(a, 0, roof), n2, [[0, 0], [8, 0], [8, 5.4], [0, 5.4]]); }
      // the roof trusses every 5 m, a lamp under every other one
      for (let a = 2.5; a < L; a += 5) {
        const p = P(a, far / 2, roof - 0.35); B.at('steel', p[0], p[2]).box(p[0], p[1], p[2], 0.25, 0.5, far, { yaw: yawT });
        const q = P(a, far / 2, roof - 1.6); B.at('steel', q[0], q[2]).box(q[0], q[1], q[2], 0.15, 0.15, far, { yaw: yawT });
        for (let o = 1; o < far; o += 3) { const a0 = P(a, o, roof - 1.6); const a1 = P(a, o + 1.5, roof - 0.35); B.at('steel', a0[0], a0[2]).cyl(a0, a1, 0.05, { segs: 5 }); }
        if (Math.round(a / 5) % 2 === 0) for (const o of [6, 15, 22]) { const lp = P(a, o, roof - 0.9); B.at('steel', lp[0], lp[2]).cyl([lp[0], roof - 0.6, lp[2]], [lp[0], lp[1] + 0.2, lp[2]], 0.02, { segs: 4 }); B.at('lamp', lp[0], lp[2]).cyl([lp[0], lp[1] - 0.25, lp[2]], [lp[0], lp[1] + 0.2, lp[2]], 0.45, { r2: 0.2, segs: 12, caps: true }); }
      }
      // the main blast door's frame in the far wall (its leaves are the fx's), striped jambs and a lintel
      { const [dw, dh] = HANGAR.door; const a = plan.door;
        for (const e of [-1, 1]) { const p = P(a + e * (dw / 2 + 0.55), far - 0.45, deck + (dh + 1) / 2); B.at('hazard', p[0], p[2]).box(p[0], p[1], p[2], 1.1, dh + 1, 0.9, { yaw: yawT, m: 1.2 }); }
        const p = P(a, far - 0.45, deck + dh + 0.9); B.at('steel', p[0], p[2]).box(p[0], p[1], p[2], dw + 2.2, 1.0, 0.9, { yaw: yawT });
        const sg = P(a, far - 0.92, deck + dh + 1.7); B.at('signs', sg[0], sg[2]).quad([P(a - 2.4, far - 0.92, deck + dh + 1.35), P(a + 2.4, far - 0.92, deck + dh + 1.35), P(a + 2.4, far - 0.92, deck + dh + 2.05), P(a - 2.4, far - 0.92, deck + dh + 2.05)], nIn, s === 0 || s === 1 ? [[0.5, 0], [0, 0], [0, 0.125], [0.5, 0.125]] : [[0, 0], [0.5, 0], [0.5, 0.125], [0, 0.125]]); void sg;
      }
      // what's parked: the helicopter (a big circle under it), two trucks and a jeep, crates on pallets
      { const [a, o] = plan.heli; const y = deck; const G = (u, v, h) => P(a + u, o + v, y + h);
        { const c0 = P(a, o, y + 0.012); for (let k = 0; k < 24; k++) { const t0 = (k / 24) * TAU; const t1 = ((k + 1) / 24) * TAU; const R = 6.5; const p0 = P(a + Math.cos(t0) * R, o + Math.sin(t0) * R, y + 0.012); const p1 = P(a + Math.cos(t1) * R, o + Math.sin(t1) * R, y + 0.012); const p2 = P(a + Math.cos(t1) * (R - 0.25), o + Math.sin(t1) * (R - 0.25), y + 0.012); const p3 = P(a + Math.cos(t0) * (R - 0.25), o + Math.sin(t0) * (R - 0.25), y + 0.012); quad('lineY', p0, p1, p2, p3, [0, 1, 0]); } void c0; }
        const body = G(0, 0, 1.75); B.at('olive', body[0], body[2]).box(body[0], body[1], body[2], 6.2, 2.3, 2.5, { yaw: yawT, col: OD });
        const nose = G(3.6, 0, 1.6); B.at('olive', nose[0], nose[2]).box(nose[0], nose[1], nose[2], 1.4, 1.7, 2.2, { yaw: yawT, col: [0.18, 0.24, 0.28] });
        B.at('olive', body[0], body[2]).cyl(G(-3, 0, 2.3), G(-8.8, 0, 2.55), 0.42, { r2: 0.2, segs: 10, col: OD });
        const fin = G(-8.7, 0, 3.2); B.at('olive', fin[0], fin[2]).box(fin[0], fin[1], fin[2], 0.9, 1.5, 0.12, { yaw: yawT, col: OD2 });
        B.at('olive', body[0], body[2]).cyl(G(0.3, 0, 2.9), G(0.3, 0, 3.5), 0.15, { segs: 8, col: [0.25, 0.25, 0.24] });
        for (const t of [0.35, 0.35 + Math.PI / 2]) { const bl = G(0.3, 0, 3.55); B.at('olive', bl[0], bl[2]).box(bl[0], bl[1], bl[2], 11.5, 0.06, 0.42, { yaw: yawT + t, col: [0.16, 0.17, 0.15] }); }
        for (const v of [-1.1, 1.1]) { const sk = G(0.3, v, 0.12); B.at('olive', sk[0], sk[2]).box(sk[0], sk[1], sk[2], 5.2, 0.12, 0.12, { yaw: yawT, col: [0.2, 0.2, 0.2] }); for (const u of [-1.4, 1.8]) B.at('olive', sk[0], sk[2]).cyl(G(u, v, 0.15), G(u, v * 0.7, 0.75), 0.05, { segs: 5, col: [0.2, 0.2, 0.2] }); }
      }
      for (const [a, o] of plan.trucks) partsInto(B, 'olive', OWN.truck, ...P(a, o, deck), yawT);
      { const [a, o] = plan.jeep; partsInto(B, 'olive', OWN.jeep, ...P(a, o, deck), yawT + 0.3); }
      for (const f of [0.08, 0.34, 0.92]) for (let k = 0; k < 3; k++) { const p = P(L * f + k * 1.0, far - 2.6, deck); partsInto(B, 'olive', k % 2 ? OWN.supply : OWN.ammocrate, p[0], p[1], p[2], yawT, 1.4); const q = P(L * f + k * 1.0, far - 2.6, deck + 0.9); if (k !== 1) partsInto(B, 'olive', OWN.ammocrate, q[0], q[1], q[2], yawT, 1.4); }
      // ---- floor markings inside: yellow lines down the motor pool, a stop line at each checkpoint, oil where it's wet
      for (const rm of map.rooms) {
        if (rm.kind !== 'motor') continue;
        const alongX = rm.w >= rm.h; const y = 0.004; const w = 0.06;
        for (const e of [0.3, 0.7]) {
          const x0 = alongX ? rm.c0 * C + 0.3 : (rm.c0 + rm.w * e) * C; const z0 = alongX ? (rm.r0 + rm.h * e) * C : rm.r0 * C + 0.3;
          const len = (alongX ? rm.w : rm.h) * C - 0.6;
          for (let t = 0; t < len; t += C) { const t1 = Math.min(len, t + C); const a = alongX ? [x0 + t, z0] : [x0, z0 + t]; const b = alongX ? [x0 + t1, z0] : [x0, z0 + t1]; const dx = alongX ? 0 : w; const dz = alongX ? w : 0; B.at('lineY', a[0], a[1]).quad([[a[0] - dx, y, a[1] - dz], [b[0] - dx, y, b[1] - dz], [b[0] + dx, y, b[1] + dz], [a[0] + dx, y, a[1] + dz]], [0, 1, 0], [[0, 0], [1, 0], [1, 1], [0, 1]]); }
        }
      }
      puddles(X, 'oil', 0.35);
    },
    walls(X) {
      const { map, h, B } = X; const mb = map.mb; if (!mb) return;
      const roomOf = (c, r) => { const k = mb.roomAt[r * map.cols + c]; return k >= 0 ? map.rooms[k] : null; };
      const named = new Set();
      for (const run of X.runs) {
        const len = run.s1 - run.s0; const [c0, r0] = run.cells[0]; const kd = mb.kind[r0 * map.cols + c0]; const rm = roomOf(c0, r0); const yaw = faceYaw(run);
        const mid = (run.s0 + run.s1) / 2;
        // the room's name, once, on its longest-looking wall
        if (rm && !named.has(rm) && len > 1.6 && SIGN_OF[rm.kind] != null && rm.kind !== 'gallery') { named.add(rm); plate(B, 'signs', run, mid, 2.25, 1.0, 0.25, 0.01, signUV(SIGN_OF[rm.kind])); }
        // corridors and the gallery: conduit and a cable tray along the top, a stencilled sector plate now and then
        if (kd === mb.K.corr || kd === mb.K.gal) {
          for (const [a, b] of spans(run.s0 + 0.05, run.s1 - 0.05, run.holes, 0.5)) {
            const pa = onFace(run, a, 2.62, 0.05); const pb = onFace(run, b, 2.62, 0.05); B.at('conduit', pa[0], pa[2]).cyl(pa, pb, 0.035, { col: [0.8, 0.82, 0.74], segs: 7 });
            if (h(run.id, 3) < 0.6) { const qa = onFace(run, a, 2.78, 0.04); const qb = onFace(run, b, 2.78, 0.04); B.at('conduit', qa[0], qa[2]).cyl(qa, qb, 0.022, { col: [0.55, 0.5, 0.3], segs: 6 }); }
            if (h(run.id, 4) < 0.5) { const t = onFace(run, (a + b) / 2, 2.45, 0.13); B.at('steel', t[0], t[2]).box(t[0], t[1], t[2], b - a, 0.012, 0.22, { yaw, col: [0.6, 0.62, 0.6] }); for (let j = 0; j < 4; j++) { const ca = onFace(run, a, 2.47 + 0.02, 0.05 + j * 0.045); const cb = onFace(run, b, 2.47 + 0.02, 0.05 + j * 0.045); B.at('black', ca[0], ca[2]).cyl(ca, cb, 0.018, { segs: 5, col: [[0.1, 0.1, 0.1], [0.3, 0.1, 0.06], [0.2, 0.22, 0.16], [0.08, 0.1, 0.16]][j] }); } }
          }
          if (len > 2 && h(run.id, 5) < 0.35) { const st = run.s0 + 0.6 + h(run.id, 6) * (len - 1.2); if (!run.holes.some(([p, q]) => st > p - 0.6 && st < q + 0.6)) plate(B, 'signs', run, st, 1.75, 0.8, 0.2, 0.008, signUV(h(run.id, 7) < 0.5 ? 14 : 13)); }
          // a low painted band on corridor walls (it marks the way: olive below, a yellow line)
          { const p = onFace(run, mid, 0.06, 0.006); B.at('paint', p[0], p[2]).box(p[0], p[1], p[2], len, 0.12, 0.006, { yaw, col: [0.12, 0.13, 0.1] }); }
          continue;
        }
        if (!rm) continue;
        const k = rm.kind;
        if (k === 'barracks' && len > 1.2) {
          if (h(run.id, 11) < 0.45) plate(B, 'board', run, mid, 1.55, 0.9, 0.56, 0.012);
          else if (h(run.id, 11) < 0.6) plate(B, 'signs', run, mid, 2.0, 0.9, 0.22, 0.008, signUV(12));
          // kit bags on hooks along the wall
          for (let s2 = run.s0 + 0.5; s2 < run.s1 - 0.4; s2 += 0.9) { if (h(run.id, Math.round(s2 * 10), 2) < 0.45) { const p = onFace(run, s2, 1.55, 0.14); B.at('olive', p[0], p[2]).cyl([p[0], 1.25, p[2]], [p[0], 1.8, p[2]], 0.13, { segs: 8, caps: true, col: h(run.id, Math.round(s2 * 10), 3) < 0.5 ? OD : OD2 }); } }
        } else if (k === 'mess' && len > 1.2) {
          if (h(run.id, 12) < 0.5) plate(B, 'board', run, mid, 1.6, 1.0, 0.62, 0.012);
        } else if (k === 'armoury') {
          // the cage: chain-link standing just off every wall, floor to near the ceiling, on posts
          const a = onFace(run, run.s0 + 0.04, 0, 0.27); const b = onFace(run, run.s1 - 0.04, 0, 0.27); const n = [run.n[0], 0, run.n[1]];
          B.at('mesh', a[0], a[2]).quad([a, b, [b[0], 2.7, b[2]], [a[0], 2.7, a[2]]], n, [[0, 0], [len / 0.6, 0], [len / 0.6, 2.7 / 0.6], [0, 2.7 / 0.6]]);
          for (let s2 = run.s0 + 0.05; s2 <= run.s1; s2 += Math.max(0.6, len / Math.max(1, Math.round(len / 1.2)))) { const p = onFace(run, s2, 1.35, 0.27); B.at('steel', p[0], p[2]).box(p[0], p[1], p[2], 0.05, 2.7, 0.05, { yaw }); }
          const t = onFace(run, mid, 2.7, 0.15); B.at('steel', t[0], t[2]).box(t[0], t[1], t[2], len, 0.05, 0.28, { yaw });
        } else if (k === 'briefing' && len > 2.2 && h(run.id, 13) < 0.7) {
          plate(B, 'wallmap', run, mid, 1.6, Math.min(2.4, len - 0.4), Math.min(1.5, (len - 0.4) * 0.62), 0.012);
        } else if (k === 'comms' && len > 1.0) {
          for (let s2 = run.s0 + 0.45; s2 < run.s1 - 0.35; s2 += 0.75) { plate(B, 'screens', run, s2, 1.95, 0.62, 0.31, 0.03); const p = onFace(run, s2, 1.95, 0.015); B.at('steel', p[0], p[2]).box(p[0], p[1], p[2], 0.68, 0.37, 0.03, { yaw, col: [0.2, 0.2, 0.2] }); }
          // a shelf of radio sets above
          const sh = onFace(run, mid, 2.32, 0.13); B.at('steel', sh[0], sh[2]).box(sh[0], sh[1], sh[2], len - 0.2, 0.03, 0.24, { yaw, col: [0.3, 0.32, 0.3] });
          for (let s2 = run.s0 + 0.35; s2 < run.s1 - 0.3; s2 += 0.5) { const p = onFace(run, s2, 2.45, 0.12); B.at('olive', p[0], p[2]).box(p[0], p[1], p[2], 0.4, 0.22, 0.2, { yaw, col: h(run.id, Math.round(s2 * 10)) < 0.5 ? OD : [0.2, 0.22, 0.2] }); }
        } else if (k === 'motor' && len > 1.2) {
          // a striped band low along the walls, a tool board
          const p = onFace(run, mid, 0.5, 0.006); B.at('hazard', p[0], p[2]).box(p[0], p[1], p[2], len, 0.3, 0.006, { yaw, m: 0.5 });
          if (h(run.id, 14) < 0.4) plate(B, 'board', run, mid, 1.55, 1.0, 0.6, 0.012);
        } else if (k === 'generator') {
          for (const [kk, y, r] of [[0, 0.55, 0.12], [1, 2.4, 0.09]]) for (const [a, b] of spans(run.s0 + 0.05, run.s1 - 0.05, run.holes, 0.6)) { const fl = wallPipe(B, kk ? 'black' : 'conduit', run, a, b, y, r, [0.55, 0.58, 0.45], (i, j) => h(run.id + i * 13, j + 7), 1.6); for (const f of fl) { if (h(run.id, Math.round(f.s * 10), kk) < 0.3) valve(B, run, f.s + 0.25, y, r, 0.012 + r); else if (h(run.id, Math.round(f.s * 10), kk + 5) < 0.3) gauge(B, run, f.s + 0.25, y, r, 0.012 + r); } }
        } else if ((k === 'office' || k === 'store') && len > 1.2 && h(run.id, 15) < 0.4) {
          plate(B, 'board', run, mid, 1.55, 0.9, 0.56, 0.012);
        } else if (k === 'medbay' && len > 1.0 && h(run.id, 16) < 0.5) {
          // a green first-aid cross on a white plate, a cabinet
          const p = onFace(run, mid, 1.9, 0.01); B.at('paint', p[0], p[2]).box(p[0], p[1], p[2], 0.4, 0.4, 0.01, { yaw, col: WHITE });
          for (const [w2, h2] of [[0.3, 0.1], [0.1, 0.3]]) { const q = onFace(run, mid, 1.9, 0.017); B.at('paint', q[0], q[2]).box(q[0], q[1], q[2], w2, h2, 0.006, { yaw, col: [0.1, 0.55, 0.25] }); }
        }
      }
      // ---- the blast-door frames: striped jambs against the corridor's side walls, a lintel, a floor track
      for (const [c, r, d] of mb.blast) {
        if (!M.wallAt(map, c, r, (d + 1) % 4) || !M.wallAt(map, c, r, (d + 3) % 4)) continue;
        const [dx, dz] = DIRS[d]; const px = -dz; const pz = dx; const yaw = d % 2 ? Math.PI / 2 : 0;
        const ex = M.center(c) + dx * C / 2; const ez = M.center(r) + dz * C / 2; const half = C / 2 - HW;
        for (const e of [-1, 1]) {
          const x = ex + px * e * (half - 0.14); const z = ez + pz * e * (half - 0.14);
          B.at('steel', x, z).box(x, 1.5, z, 0.28, 3.0, 0.5, { yaw, col: [0.48, 0.5, 0.47] });
          const fx = ex + px * e * (half - 0.285); const fz = ez + pz * e * (half - 0.285);
          B.at('hazard', fx, fz).box(fx, 1.2, fz, 0.012, 2.4, 0.42, { yaw, m: 0.5 });
          const lx = ex + px * e * (half - 0.08); const lz = ez + pz * e * (half - 0.08); B.at('steel', lx, lz).box(lx, 1.3, lz, 0.16, 2.6, 0.12, { yaw, col: [0.34, 0.36, 0.33] }); // (the retracted leaf's edge)
        }
        B.at('steel', ex, ez).box(ex, 2.78, ez, half * 2, 0.44, 0.5, { yaw, col: [0.48, 0.5, 0.47] });
        B.at('hazard', ex, ez).box(ex, 2.55, ez, half * 2 - 0.56, 0.08, 0.52, { yaw, m: 0.5 });
        B.at('steel', ex, ez).box(ex, 0.008, ez, half * 2 - 0.4, 0.016, 0.16, { yaw, col: [0.3, 0.3, 0.3] });
      }
      // ---- the checkpoints: a sandbag wall along one side, a barrier arm raised against the wall, the sign, a field phone
      for (const k of mb.checks) {
        if (!M.wallAt(map, k.c, k.r, k.side)) continue;
        const [dx, dz] = DIRS[k.side]; const px = -dz; const pz = dx; const yaw = k.side % 2 ? Math.PI / 2 : 0;
        const wx = M.center(k.c) + dx * (C / 2 - HW); const wz = M.center(k.r) + dz * (C / 2 - HW);
        for (let row = 0; row < 4; row++) for (let j = 0; j < 4; j++) {
          const t = -0.84 + j * 0.56 + (row % 2 ? 0.28 : 0); if (t > 0.9) continue;
          const x = wx - dx * 0.17 + px * t; const z = wz - dz * 0.17 + pz * t;
          B.at('bags', x, z).box(x, 0.1 + row * 0.19, z, 0.54, 0.2, 0.32, { yaw, col: [[0.3, 0.25, 0.14], [0.25, 0.21, 0.12], [0.34, 0.28, 0.16]][(row + j) % 3] });
        }
        { const x = wx - dx * 0.12 + px * 0.98; const z = wz - dz * 0.12 + pz * 0.98; B.at('steel', x, z).box(x, 0.55, z, 0.1, 1.1, 0.1, { yaw, col: [0.8, 0.8, 0.78] }); for (let j = 0; j < 6; j++) B.at('paint', x, z).box(x, 1.25 + j * 0.25, z - 0, 0.07, 0.25, 0.07, { yaw, col: j % 2 ? [0.75, 0.12, 0.08] : [0.92, 0.92, 0.88] }); }
        const o = (k.side + 2) % 4;
        if (M.wallAt(map, k.c, k.r, o)) {
          const [ox, oz] = DIRS[o]; const sx = M.center(k.c) + ox * (C / 2 - HW - 0.01); const sz = M.center(k.r) + oz * (C / 2 - HW - 0.01);
          const runL = { along: k.side % 2 ? 'z' : 'x', line: k.side % 2 ? sx : sz, n: [-ox, -oz], s0: 0, s1: 0, holes: [] };
          plate(B, 'signs', runL, k.side % 2 ? sz : sx, 1.9, 1.1, 0.27, 0.004, signUV(0));
        }
        { const x = wx - dx * 0.07 + px * -0.98; const z = wz - dz * 0.07 + pz * -0.98; B.at('olive', x, z).box(x, 1.4, z, 0.2, 0.28, 0.1, { yaw, col: OD }); B.at('olive', x, z).box(x, 1.5, z, 0.16, 0.05, 0.12, { yaw, col: BLK }); }
        // a stop line across the floor
        { const y = 0.005; const cx = M.center(k.c) + px * 0.6; const cz = M.center(k.r) + pz * 0.6; const e = C / 2 - HW; const a = [cx - dx * e, cz - dz * e]; const b = [cx + dx * e, cz + dz * e]; const w = 0.07; B.at('lineY', cx, cz).quad([[a[0] - px * w, y, a[1] - pz * w], [b[0] - px * w, y, b[1] - pz * w], [b[0] + px * w, y, b[1] + pz * w], [a[0] + px * w, y, a[1] + pz * w]], [0, 1, 0], [[0, 0], [1, 0], [1, 1], [0, 1]]); }
      }
      // ---- the blast door that cycles: its frame in the outside wall (the leaves and the tunnel are the fx's)
      if (mb.door) {
        const { c, r, d } = mb.door; const [dx, dz] = DIRS[d]; const px = -dz; const pz = dx; const yaw = d % 2 ? Math.PI / 2 : 0;
        const ex = M.center(c) + dx * C / 2; const ez = M.center(r) + dz * C / 2; const half = C / 2 + HW;
        for (const e of [-1, 1]) { const x = ex + px * e * (half - 0.2); const z = ez + pz * e * (half - 0.2); B.at('hazard', x, z).box(x - dx * 0.0, 1.5, z, 0.4, 3.0, 0.5, { yaw, m: 0.6 }); }
        B.at('steel', ex, ez).box(ex, 2.8, ez, half * 2, 0.4, 0.5, { yaw, col: [0.4, 0.42, 0.4] });
        const runL = { along: d % 2 ? 'z' : 'x', line: d % 2 ? ex - dx * 0.26 : ez - dz * 0.26, n: [-dx, -dz], s0: 0, s1: 0, holes: [] };
        plate(B, 'signs', runL, d % 2 ? ez : ex, 2.8, 1.4, 0.34, 0.004, signUV(15));
      }
    },
  };
}

// ------------------------------------------------------------------ the effects
/** When the alarm's going (the server's clock: everyone sees the same): { at, len } or null. Every 80 s, a 55% chance,
 *  9 s of the beacons spinning. */
const ALARM = { every: 80_000, chance: 0.55, len: 9000 };
function alarmAt(map, now) {
  const s = map.seed % 1000003;
  for (const w of [Math.floor(now / ALARM.every), Math.floor(now / ALARM.every) - 1]) {
    if (hash2(s, w, 401) > ALARM.chance) continue;
    const at = w * ALARM.every + 6000 + hash2(s, w, 402) * (ALARM.every - ALARM.len - 12000);
    if (now >= at && now < at + ALARM.len) return { at, len: ALARM.len, w };
  }
  return null;
}
/** A blast door's cycle (open 0..1) at `now`: every `every` ms (a chance each time), a warning, opening, open, shutting. */
function doorOpen(map, now, every, salt, slide) {
  const s = map.seed % 1000003; const w = Math.floor(now / every);
  if (hash2(s, w, salt) > 0.8) return { open: 0, warn: false };
  const t = now - (w * every + 4000 + hash2(s, w, salt + 1) * (every * 0.4)); const W = 2200; const S = slide; const O = 6000;
  if (t < 0 || t > W + S * 2 + O) return { open: 0, warn: false };
  if (t < W) return { open: 0, warn: true, t };
  if (t < W + S) return { open: (t - W) / S, warn: true, t };
  if (t < W + S + O) return { open: 1, warn: false, t };
  return { open: 1 - (t - W - S - O) / S, warn: true, t };
}

/**
 * The base's moving parts: the red alarm beacons spinning now and then (their beams turning, the light round them pulsing
 * red, a klaxon), the searchlights sweeping the hangar floor, radio chatter from the comms rooms and the checkpoints
 * (wordless and quiet), flags and camo netting stirring in the vents' air, and two blast doors cycling: the one at a
 * corridor's end, and the hangar's main door. Fun mode: rainbow beacons and a chime, pastel searchlights, bleeps.
 */
function baseFx(F) {
  const { T, map, U, root } = F; const mb = map.mb; if (!mb) return { update() {}, dispose() {} };
  const made = []; const add = (o) => { root.add(o); made.push(o); return o; };
  const lib = F.lib; const s = mb.hS; const L = s % 2 === 0 ? map.W : map.D; const { deck, far } = HANGAR; const plan = hangarPlan(L);
  const P = (along, out, y) => beyond(map, s, along, out, y);
  const m4 = new T.Matrix4(); const q = new T.Quaternion(); const v3 = new T.Vector3(); const v4 = new T.Vector3(); const sc = new T.Vector3(); const up = new T.Vector3(0, 1, 0); const down = new T.Vector3(0, -1, 0);
  const zero = new T.Matrix4().makeScale(0, 0, 0); const colr = new T.Color();
  // ---- 1. the beacons: beside each blast-door frame and checkpoint, and along the gallery's inside wall
  const beacons = [];
  const onWall = (c, r, w, t, y) => { const [wx, wz] = DIRS[w]; const ax = -wz; const az = wx; return { x: M.center(c) + wx * (C / 2 - HW - 0.1) + ax * t, y, z: M.center(r) + wz * (C / 2 - HW - 0.1) + az * t, wall: [c, r, w], cell: r * map.cols + c }; };
  for (const [c, r, d] of mb.blast) { const w = (d + 1) % 4; if (M.wallAt(map, c, r, w)) { const b = onWall(c, r, w, 0, 2.66); const [dx, dz] = DIRS[d]; b.x += dx * 0.75; b.z += dz * 0.75; beacons.push(b); } }
  for (const k of mb.checks) { const o = (k.side + 2) % 4; if (M.wallAt(map, k.c, k.r, o)) beacons.push(onWall(k.c, k.r, o, 0.6, 2.66)); }
  if (mb.door) { const { c, r, d } = mb.door; const b = onWall(c, r, d, 0.95, 2.66); const [dx, dz] = DIRS[d]; b.x -= dx * 0.42; b.z -= dz * 0.42; b.wall = [c, r, (d + 1) % 4]; b.door = true; beacons.push(b); } // (beside the sign, over a jamb)
  for (let a = 2; a < map.cols - 1; a += 4) { const [c, r] = sideCell(map.cols, s, mb.gD - 1, a); const w = (s + 2) % 4; if (M.wallAt(map, c, r, w)) beacons.push(onWall(c, r, w, 0, 2.66)); }
  const NB = Math.min(beacons.length, 48); beacons.length = NB;
  const baseG = new T.BoxGeometry(0.2, 0.12, 0.2); const domeG = new T.SphereGeometry(0.1, 12, 8, 0, TAU, 0, Math.PI / 2);
  const beamG = new T.PlaneGeometry(0.42, 2.6); beamG.translate(0, 1.3, 0); beamG.rotateX(-Math.PI / 2); // (lying flat, pointing −z from the dome)
  const baseM = F.cellLit(new T.MeshStandardMaterial({ color: 0x2a2b2a, roughness: 0.5, metalness: 0.6 }), U);
  const domeM = new T.MeshBasicMaterial({ color: 0xffffff, fog: true, transparent: true, opacity: 0.92 });
  const beamM = new T.MeshBasicMaterial({ map: beamTex(lib), color: 0xff2a1a, transparent: true, opacity: 0.55, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide, fog: true });
  const bases = add(new T.InstancedMesh(baseG, baseM, Math.max(1, NB))); const domes = add(new T.InstancedMesh(domeG, domeM, Math.max(1, NB))); const beams = add(new T.InstancedMesh(beamG, beamM, Math.max(1, NB * 2)));
  beacons.forEach((b, i) => { m4.makeTranslation(b.x, b.y + 0.06, b.z); bases.setMatrixAt(i, m4); m4.makeTranslation(b.x, b.y + 0.12, b.z); domes.setMatrixAt(i, m4); domes.setColorAt(i, colr.setRGB(0.35, 0.04, 0.03)); });
  for (let i = 0; i < NB * 2; i++) beams.setMatrixAt(i, zero);
  for (const m of [bases, domes, beams]) { m.count = m === beams ? NB * 2 : NB; m.frustumCulled = false; }
  beams.renderOrder = 3;
  // ---- 2. the searchlights: a head high on the hangar's side every ~13 m, a cone to the floor, a pool where it lands
  const spots = searchSpots(map);
  const coneG = new T.CylinderGeometry(0.22, 2.4, 1, 18, 1, true); coneG.translate(0, -0.5, 0);
  const coneM = new T.MeshBasicMaterial({ map: beamTex(lib), color: 0xfff1c8, transparent: true, opacity: 0.1, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide, fog: true });
  const headG = new T.CylinderGeometry(0.36, 0.3, 0.6, 14); headG.translate(0, -0.1, 0);
  const headM = F.cellLit(new T.MeshStandardMaterial({ color: 0x3a3d36, roughness: 0.4, metalness: 0.7 }), U);
  const lensM = new T.MeshBasicMaterial({ color: 0xfff6dc, fog: true });
  const lensG = new T.CircleGeometry(0.3, 16); lensG.rotateX(Math.PI / 2); lensG.translate(0, -0.41, 0);
  const pools = F.sprites(spotTex(lib), Math.max(1, spots.length), { flat: true, lit: false, blend: 'add' });
  add(pools.mesh);
  const searchers = spots.map((sp) => {
    const at = P(sp.a, 0.9, 6.4);
    const g = add(new T.Group()); g.position.set(at[0], at[1], at[2]);
    const head = new T.Group(); g.add(head);
    head.add(new T.Mesh(headG, headM)); head.add(new T.Mesh(lensG, lensM));
    const cone = new T.Mesh(coneG, coneM); cone.renderOrder = 3; cone.frustumCulled = false; g.add(cone);
    return { sp, at, head, cone };
  });
  // ---- 3. radio chatter: the comms rooms and the checkpoints
  const radios = [];
  for (const rm of map.rooms) if (rm.kind === 'comms') radios.push([(rm.c0 + rm.w / 2) * C, 1.2, (rm.r0 + rm.h / 2) * C]);
  for (const k of mb.checks) radios.push([M.center(k.c), 1.4, M.center(k.r)]);
  let chatAt = 0;
  // ---- 4. cloth: flags on the walls of the mess hall, the briefing room and the barracks, big ones from the hangar's
  // trusses; camo netting over the checkpoints, a corner of the motor pool, and the hangar's truck. (Each is a grid of
  // points: fixed along one edge, the rest stirring in the air from the vents.)
  const cloths = [];
  const cloth = (kind, a, b, dn, nrm, segU, segV, uv, o = {}) => cloths.push({ kind, a, b, dn, nrm, segU, segV, uv, amp: o.amp ?? 0.08, sag: o.sag || 0, ph: o.ph || 0, rate: o.rate || 1.6, wall: o.wall || null, ok: 1 });
  map.rooms.forEach((rm, ri2) => {
    if (!['mess', 'briefing', 'barracks'].includes(rm.kind)) return;
    let n = 0;
    for (let r = rm.r0; r < rm.r0 + rm.h && n < (rm.kind === 'mess' ? 2 : 1); r++) for (let c = rm.c0; c < rm.c0 + rm.w && n < (rm.kind === 'mess' ? 2 : 1); c++) for (let d = 0; d < 4; d++) {
      if (n >= (rm.kind === 'mess' ? 2 : 1) || !M.wallAt(map, c, r, d) || M.edgeKind(map, c, r, d) !== M.KIND.wall || F.hash(c * 3 + d, r, ri2 + 77) > 0.3 || rm.doors.some(([x, y]) => x === c && y === r) || (map.exit && map.exit.c === c && map.exit.r === r && map.exit.side === d)) continue; // (never over the way out)
      const [dx, dz] = DIRS[d]; const ax = -dz; const az = dx; const wx = M.center(c) + dx * (C / 2 - HW - 0.07); const wz = M.center(r) + dz * (C / 2 - HW - 0.07);
      const k = Math.floor(F.hash(c, r, d + 9) * 3);
      cloth('flag', [wx - ax * 0.42, 2.72, wz - az * 0.42], [wx + ax * 0.42, 2.72, wz + az * 0.42], [0, -1.35, 0], [-dx, 0, -dz], 6, 8, [k / 3, (k + 1) / 3], { amp: 0.07, ph: c * 1.3 + r, wall: [c, r, d] });
      n++;
    }
  });
  for (const [a, o] of plan.flags) { const k = Math.floor(F.hash(Math.round(a), 5) * 3); cloth('flag', P(a - 1.1, o, HANGAR.roof - 1.7), P(a + 1.1, o, HANGAR.roof - 1.7), [0, -3.6, 0], (() => { const p0 = P(0, 0, 0); const p1 = P(0, 1, 0); return [p1[0] - p0[0], 0, p1[2] - p0[2]]; })(), 6, 9, [k / 3, (k + 1) / 3], { amp: 0.22, ph: a, rate: 1.1 }); }
  for (const k of mb.checks) {
    if (!M.wallAt(map, k.c, k.r, k.side)) continue;
    const [dx, dz] = DIRS[k.side]; const ax = -dz; const az = dx; const wx = M.center(k.c) + dx * (C / 2 - HW - 0.02); const wz = M.center(k.r) + dz * (C / 2 - HW - 0.02);
    cloth('net', [wx - ax * 1.0, 2.92, wz - az * 1.0], [wx + ax * 1.0, 2.92, wz + az * 1.0], [-dx * 0.95, -0.55, -dz * 0.95], [0, 1, 0], 8, 5, [0, 1.6], { amp: 0.05, sag: 0.12, ph: k.c + k.r * 2, wall: [k.c, k.r, k.side] });
  }
  for (const rm of map.rooms) {
    if (rm.kind !== 'motor') continue;
    const x0 = rm.c0 * C + HW + 0.05; const z0 = rm.r0 * C + HW + 0.05;
    cloth('net', [x0, 2.9, z0 + 2.4], [x0 + 2.4, 2.9, z0], [0.9, -0.35, 0.9], [0, 1, 0], 8, 6, [0, 2], { amp: 0.06, sag: 0.25, ph: rm.c0 });
  }
  { const [a, o] = plan.net; const top = 3.3; const e = [P(1, 0, 0), P(0, 0, 0)]; void e; cloth('net', P(a - 3.2, o - 1.8, deck + top), P(a + 3.2, o - 1.8, deck + top), (() => { const p0 = P(0, 0, 0); const p1 = P(0, 3.8, -0.4); return [p1[0] - p0[0], -0.4 - 0.9, p1[2] - p0[2]]; })(), [0, 1, 0], 10, 6, [0, 3], { amp: 0.1, sag: 0.5, ph: 3, rate: 0.8 }); }
  const mkCloth = (list, mat) => {
    if (!list.length) return null;
    const per = list.map((cl) => (cl.segU + 1) * (cl.segV + 1));
    const nV = per.reduce((x, y) => x + y, 0); const pos = new Float32Array(nV * 3); const uv = new Float32Array(nV * 2); const idx = [];
    let base = 0;
    list.forEach((cl) => {
      cl.base = base;
      for (let j = 0; j <= cl.segV; j++) for (let i = 0; i <= cl.segU; i++) { const k = base + j * (cl.segU + 1) + i; uv[k * 2] = cl.uv[0] + (cl.uv[1] - cl.uv[0]) * (i / cl.segU); uv[k * 2 + 1] = cl.kind === 'flag' ? 1 - j / cl.segV : j / cl.segV * 1.2; }
      for (let j = 0; j < cl.segV; j++) for (let i = 0; i < cl.segU; i++) { const k = base + j * (cl.segU + 1) + i; idx.push(k, k + 1, k + cl.segU + 2, k, k + cl.segU + 2, k + cl.segU + 1); }
      base += (cl.segU + 1) * (cl.segV + 1);
    });
    const geo = new T.BufferGeometry(); geo.setAttribute('position', new T.BufferAttribute(pos, 3)); geo.setAttribute('uv', new T.BufferAttribute(uv, 2)); geo.setIndex(idx);
    geo.attributes.position.setUsage(T.DynamicDrawUsage);
    const mesh = add(new T.Mesh(geo, mat)); mesh.frustumCulled = false; mesh.castShadow = false; mesh.receiveShadow = true;
    return { list, geo, pos, mesh };
  };
  const flagM = F.cellLit(new T.MeshStandardMaterial({ map: flagsTex(lib), side: T.DoubleSide, roughness: 0.85 }), U);
  const netM = F.cellLit(new T.MeshStandardMaterial({ map: netTex(lib), side: T.DoubleSide, alphaTest: 0.45, roughness: 1 }), U);
  const flagSet = mkCloth(cloths.filter((cl) => cl.kind === 'flag'), flagM); const netSet = mkCloth(cloths.filter((cl) => cl.kind === 'net'), netM);
  const stepCloth = (set, t) => {
    if (!set) return;
    const { pos } = set;
    for (const cl of set.list) {
      for (let j = 0; j <= cl.segV; j++) {
        const v = j / cl.segV;
        for (let i = 0; i <= cl.segU; i++) {
          const u = i / cl.segU; const k = (cl.base + j * (cl.segU + 1) + i) * 3;
          if (!cl.ok) { pos[k] = pos[k + 1] = pos[k + 2] = 0; continue; }
          const wv = Math.sin(t * cl.rate + u * 3.1 + v * 2.3 + cl.ph) * 0.7 + Math.sin(t * cl.rate * 1.73 + u * 5.3 - v * 1.7 + cl.ph * 2) * 0.3;
          const d = cl.amp * v * wv; const sag = cl.sag * Math.sin(u * Math.PI) * v;
          pos[k] = cl.a[0] + (cl.b[0] - cl.a[0]) * u + cl.dn[0] * v + cl.nrm[0] * d;
          pos[k + 1] = cl.a[1] + (cl.b[1] - cl.a[1]) * u + cl.dn[1] * v + cl.nrm[1] * d - sag;
          pos[k + 2] = cl.a[2] + (cl.b[2] - cl.a[2]) * u + cl.dn[2] * v + cl.nrm[2] * d;
        }
      }
    }
    set.geo.attributes.position.needsUpdate = true; set.geo.computeVertexNormals();
  };
  // ---- 5. the blast doors: two leaves each, sliding apart into the wall; beyond, a lit tunnel (unlit material)
  const leafM = F.cellLit(new T.MeshStandardMaterial({ color: 0x5c605a, roughness: 0.45, metalness: 0.65 }), U);
  const stripeM = F.cellLit(new T.MeshStandardMaterial({ map: K_hatch(lib), roughness: 0.6 }), U);
  const tunM = new T.MeshBasicMaterial({ map: tunnelTex(lib), fog: true, side: T.BackSide });
  const doors = [];
  const mkDoor = (o) => {
    // o: { at [x, y, z] the opening's bottom middle on the wall line, ax [x, z] along the wall, out [x, z] away from the map, w, h, deep, every, salt, slide }
    const g = add(new T.Group());
    const leaves = [-1, 1].map((e) => { const m = new T.Mesh(new T.BoxGeometry(o.w / 2, o.h, 0.3), leafM); g.add(m); const st = new T.Mesh(new T.BoxGeometry(0.16, o.h, 0.31), stripeM); m.add(st); st.position.x = -e * (o.w / 4 - 0.08); return { m, e }; });
    // the tunnel: a box seen from inside, open toward the map
    const tg = new T.BoxGeometry(o.w, o.h, o.deep); const tun = new T.Mesh(tg, tunM); g.add(tun);
    const yaw = Math.atan2(o.ax[0], o.ax[1]) - Math.PI / 2;
    const place = () => {
      tun.position.set(o.at[0] + o.out[0] * (o.deep / 2 + 0.25), o.at[1] + o.h / 2, o.at[2] + o.out[1] * (o.deep / 2 + 0.25)); tun.rotation.y = yaw;
    };
    place();
    doors.push({ o, leaves, tun, yaw, open: -1, snd: 0 });
  };
  if (mb.door) {
    const { c, r, d } = mb.door; const [dx, dz] = DIRS[d];
    mkDoor({ at: [M.center(c) + dx * C / 2, 0, M.center(r) + dz * C / 2], ax: [-dz, dx], out: [dx, dz], w: 1.96, h: 2.6, deep: 9, every: 52_000, salt: 431, slide: 3200, small: true });
  }
  { const at = P(plan.door, far, deck); const a1 = P(plan.door + 1, far, deck); const o1 = P(plan.door, far + 1, deck);
    mkDoor({ at, ax: [a1[0] - at[0], a1[2] - at[2]].map((x) => x / Math.hypot(a1[0] - at[0], a1[2] - at[2])), out: [o1[0] - at[0], o1[2] - at[2]].map((x) => x / Math.hypot(o1[0] - at[0], o1[2] - at[2])), w: HANGAR.door[0], h: HANGAR.door[1], deep: 20, every: 74_000, salt: 451, slide: 7000 }); }
  // ---- sound (one node set: the klaxon is short tones)
  let t2 = 0; let lastKlax = 0; let tinted = false;
  const near = (x, z) => { const cam = F.camera(); return cam ? Math.hypot(x - cam.position.x, z - cam.position.z) : Infinity; };
  return {
    update(dt, now) {
      const fun = F.fun(); const cam = F.camera(); const t = now / 1000; const A = F.audio && F.audio.ctx ? F.audio : null;
      // (every second: is each wall still there? a beacon, flag or net on one that's come down goes)
      t2 += dt; if (t2 > 1) { t2 = 0; beacons.forEach((b) => { b.ok = M.wallAt(map, b.wall[0], b.wall[1], b.wall[2]); }); for (const cl of cloths) if (cl.wall) cl.ok = M.wallAt(map, cl.wall[0], cl.wall[1], cl.wall[2]) ? 1 : 0; }
      // ---- the alarm
      const al = alarmAt(map, now);
      const doorWarn = doors.length && mb.door ? doorOpen(map, now, doors[0].o.every, doors[0].o.salt, doors[0].o.slide).warn : false;
      for (let i = 0; i < NB; i++) {
        const b = beacons[i]; const on = b.ok !== false && (al || (b.door && doorWarn));
        if (b.ok === false) { domes.setMatrixAt(i, zero); bases.setMatrixAt(i, zero); beams.setMatrixAt(i * 2, zero); beams.setMatrixAt(i * 2 + 1, zero); continue; }
        if (!on) { domes.setColorAt(i, colr.setRGB(0.35, 0.04, 0.03)); beams.setMatrixAt(i * 2, zero); beams.setMatrixAt(i * 2 + 1, zero); continue; }
        const ang = (t * 7.5 + i * 0.7) % TAU;
        if (fun) colr.setHSL((t * 0.4 + i * 0.13) % 1, 0.8, 0.65); else colr.setRGB(1, 0.16, 0.08);
        domes.setColorAt(i, colr);
        for (let k = 0; k < 2; k++) { q.setFromAxisAngle(up, ang + k * Math.PI); m4.compose(v3.set(b.x, b.y + 0.12, b.z), q, sc.set(1, 1, 1)); beams.setMatrixAt(i * 2 + k, m4); }
      }
      beamM.color.setHex(fun ? 0xff9fe0 : 0xff2a1a);
      domes.instanceColor.needsUpdate = true; domes.instanceMatrix.needsUpdate = true; bases.instanceMatrix.needsUpdate = true; beams.instanceMatrix.needsUpdate = true;
      // the light round each beacon pulses red as it turns (the per-cell field: no real light)
      if (al) {
        const mul = F.tint(); tinted = true;
        if (mul) {
          mul.fill(1);
          for (let i = 0; i < NB; i++) {
            const b = beacons[i]; if (b.ok === false) continue;
            const p = 0.5 + 0.5 * Math.cos(t * 7.5 * 2 + i); const k = fun ? 0.25 : 0.62;
            for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
              const c = (b.cell % map.cols) + dx; const r = Math.floor(b.cell / map.cols) + dz; if (!inside(map, c, r)) continue;
              const j = (r * map.cols + c) * 3; const f = (dx || dz ? 0.55 : 1) * k * p;
              if (fun) { mul[j] = Math.max(mul[j], 1 + f * 0.2); mul[j + 1] = Math.min(mul[j + 1], 1 - f * 0.4); mul[j + 2] = Math.max(mul[j + 2], 1 + f * 0.1); } else { mul[j] = Math.max(mul[j], 1 + f * 0.5); mul[j + 1] = Math.min(mul[j + 1], 1 - f); mul[j + 2] = Math.min(mul[j + 2], 1 - f); }
            }
          }
        }
        // the klaxon, from the nearest beacon
        if (A && t - lastKlax > 1.3) {
          lastKlax = t; let best = null; let bd = 24;
          for (let i = 0; i < NB; i++) { const b = beacons[i]; if (b.ok === false) continue; const d = near(b.x, b.z); if (d < bd) { bd = d; best = b; } }
          if (best) { const pos = [best.x, best.y, best.z]; const mu = F.muffle(pos); if (fun) { A.tone({ type: 'sine', freq: 784, gain: 0.03, dur: 0.35, pos, ref: 5, muffle: mu }); A.tone({ type: 'sine', freq: 988, gain: 0.025, dur: 0.4, delay: 0.3, pos, ref: 5, muffle: mu }); } else { A.tone({ type: 'sawtooth', freq: 330, toFreq: 520, gain: 0.04, dur: 0.85, attack: 0.08, pos, ref: 6, muffle: mu }); A.tone({ type: 'square', freq: 165, toFreq: 260, gain: 0.015, dur: 0.85, attack: 0.08, pos, ref: 6, muffle: mu }); } }
        }
      } else if (tinted) { tinted = false; F.untint(); }
      // ---- the searchlights: each sweeps a slow figure across the floor
      searchers.forEach((sr, k) => {
        const a = clamp(sr.sp.a + Math.sin(t * 0.21 + sr.sp.ph) * 9, 2, L - 2); const o = 9 + 7 * Math.sin(t * 0.13 + sr.sp.ph * 1.9);
        const T2 = P(a, o, deck + 0.02);
        v3.set(T2[0] - sr.at[0], T2[1] - sr.at[1], T2[2] - sr.at[2]); const len = v3.length(); v3.multiplyScalar(1 / len);
        q.setFromUnitVectors(down, v3); sr.head.quaternion.copy(q); sr.cone.quaternion.copy(q); sr.cone.scale.set(1, len, 1);
        if (fun) colr.setHSL((t * 0.05 + k * 0.2) % 1, 0.7, 0.75); else colr.setRGB(1, 0.95, 0.82);
        pools.set(k, T2[0], T2[1], T2[2], 5.2, 0.32, colr.r, colr.g, colr.b, 0);
      });
      coneM.color.copy(fun ? colr : colr.setRGB(1, 0.95, 0.8)); pools.flush();
      // ---- radio chatter, from the nearest set within 16 m (now and then)
      if (A && cam && now > chatAt) {
        chatAt = now + 2600 + Math.random() * 4200;
        let best = null; let bd = 16; for (const p of radios) { const d = near(p[0], p[2]); if (d < bd) { bd = d; best = p; } }
        if (best) chatter(A, best, F.muffle(best), fun);
      }
      // ---- cloth
      stepCloth(flagSet, t); stepCloth(netSet, t);
      // ---- the blast doors
      for (const dr of doors) {
        const st = doorOpen(map, now, dr.o.every, dr.o.salt, dr.o.slide); const o = dr.o;
        if (st.open !== dr.open) {
          dr.open = st.open; const e = Math.min(1, st.open) ** 0.9 * (o.w / 2 + 0.05);
          for (const lf of dr.leaves) { const off = lf.e * (o.w / 4 + e); lf.m.position.set(o.at[0] + o.ax[0] * off + o.out[0] * 0.4, o.at[1] + o.h / 2, o.at[2] + o.ax[1] * off + o.out[1] * 0.4); lf.m.rotation.y = dr.yaw; }
          dr.tun.visible = st.open > 0.001;
        }
        // its sounds: a horn as it warns, the grind while it moves, a clunk at each end
        if (A) {
          const pos = [o.at[0], 1.5, o.at[2]]; const d = near(pos[0], pos[2]);
          const phase = st.warn ? (st.open <= 0 ? 1 : 2) : st.open >= 1 ? 3 : 0;
          if (phase !== dr.snd && d < (o.small ? 26 : 60)) {
            const mu = o.small ? F.muffle(pos) : 0.3;
            if (phase === 1) { if (fun) A.tone({ type: 'sine', freq: 523, gain: 0.04, dur: 0.5, pos, ref: 8, muffle: mu }); else A.tone({ type: 'sawtooth', freq: 110, gain: 0.06, dur: 1.2, attack: 0.05, pos, ref: 8, muffle: mu }); } else if (phase === 2) A.noise({ buf: 'brown', type: 'lowpass', freq: 140, gain: 0.5, dur: o.slide / 1000, attack: 0.4, pos, ref: 10, muffle: mu }); else if (phase === 3 || phase === 0) A.tone({ freq: 62, toFreq: 40, gain: 0.12, dur: 0.5, pos, ref: 8, muffle: mu });
          }
          dr.snd = phase;
        }
      }
    },
    dispose() {
      if (tinted) F.untint();
      for (const o of made) { root.remove(o); o.traverse((m) => { if (m.geometry) m.geometry.dispose(); }); }
      for (const g of [baseG, domeG, beamG, coneG, headG, lensG]) g.dispose();
    },
  };
}
/** The hazard stripes (props.js's hatch: the same picture, by its key). */
function K_hatch(lib) {
  return lib.canvas('hatch', 128, (g, w) => {
    g.fillStyle = '#c9a227'; g.fillRect(0, 0, w, w);
    g.fillStyle = '#161513';
    for (let k = -w; k < w * 2; k += w / 2) { g.beginPath(); g.moveTo(k, 0); g.lineTo(k + w / 4, 0); g.lineTo(k + w / 4 - w, w); g.lineTo(k - w, w); g.closePath(); g.fill(); }
  }, { repeat: true });
}
/** Radio chatter (wordless): a squelch, a burst of made-up syllables under hiss, the roger beep. Fun: a few bleeps. */
function chatter(A, pos, muffle, fun) {
  if (fun) { for (let k = 0; k < 5; k++) A.tone({ type: 'sine', freq: 700 + Math.random() * 500, gain: 0.012, dur: 0.08, delay: k * 0.12, pos, ref: 4, muffle }); return; }
  A.noise({ buf: 'white', type: 'bandpass', freq: 2400, Q: 2, gain: 0.05, dur: 0.06, pos, ref: 4, muffle });
  let t = 0.08; const n = 6 + Math.floor(Math.random() * 10);
  for (let k = 0; k < n; k++) { const d = 0.06 + Math.random() * 0.16; const f = 700 + Math.random() * 1100; A.noise({ buf: 'pink', type: 'bandpass', freq: f, toFreq: f * (0.85 + Math.random() * 0.3), Q: 6, gain: 0.035, dur: d, attack: d * 0.3, delay: t, pos, ref: 4, muffle }); t += d + (Math.random() < 0.2 ? 0.18 : 0.02); }
  A.noise({ buf: 'white', type: 'highpass', freq: 3000, gain: 0.012, dur: t, delay: 0.05, pos, ref: 4, muffle });
  A.tone({ type: 'square', freq: 1400, gain: 0.012, dur: 0.07, delay: t + 0.02, pos, ref: 4, muffle });
}

// ------------------------------------------------------------------ the textures
/** Painted concrete block: olive drab below a stencilled band, cream above, chipped, scuffed at boot height. */
function bunkerWall(P) {
  return (s) => {
    const { S } = s; const courses = 15; const per = 8; const ch = S / courses; const bw = S / per;
    const lower = P.hex('#4a5236'); const upper = P.hex('#bdb69a'); const band = P.hex('#2c3022');
    return s.each((x, y, u, v, i) => {
      const hgt = (1 - v) * 3; const course = Math.floor(y / ch); const off = course % 2 ? bw / 2 : 0;
      const lx = P.mod(x + off, bw); const ly = y - course * ch; const joint = lx < 2.2 || ly < 2.2;
      const id = P.hashi(Math.floor(P.mod(x + off, S) / bw), course, s.seed);
      const n1 = P.fbm(u, v, 3, s.seed + 1, 4); const n2 = P.fbm(u, v, 30, s.seed + 2, 2);
      let c = hgt < 1.2 ? lower : upper; if (hgt >= 1.2 && hgt < 1.28) c = band;
      let k = 0.9 + id * 0.08 + (n2 - 0.5) * 0.12;
      const chip = P.fbm(u, v, 18, s.seed + 5, 3) > 0.72 && hgt < 1.2 ? 1 : 0;
      const scuff = P.smooth(0.5, 0.1, hgt) * 0.35 + P.clamp((n1 - 0.55) * 2) * 0.15;
      let r = c[0]; let g = c[1]; let b = c[2];
      if (chip) { r = P.mix(r, 0.55, 0.6); g = P.mix(g, 0.54, 0.6); b = P.mix(b, 0.5, 0.6); }
      k *= 1 - scuff * 0.5; if (joint) k *= 0.7;
      s.set(i, r * k, g * k, b * k);
      s.hgt[i] = joint ? 0.25 : 0.75 + n2 * 0.15 - chip * 0.2;
      s.rgh[i] = 0.7 + n2 * 0.1 - (hgt < 1.2 ? 0.12 : 0);
    });
  };
}

// ------------------------------------------------------------------ the map
export default {
  id: 'military',
  info: {
    id: 'military', num: 'B9', name: 'Military Complex', icon: '🎖️', color: '#7d8b4a',
    text: 'An underground base cut into the rock: barracks with rows of bunks and footlockers, a mess hall with the tables still laid, the armoury cage, a briefing room round its map table, a comms room full of radios and screens, and a motor pool of trucks and jeeps. Steel corridors run between them through blast doors and sandbagged checkpoints, and a gallery looks out over the hangar, where the searchlights sweep the floor. Now and then the alarm beacons spin, and the radios murmur to nobody.',
    him: 'A base underground: straight corridors with checkpoints and blast doors, rooms full of bunks and tables, trucks to wait behind. The radios and the vents cover your steps, and when the alarm spins they look at the lights.',
    lore: 'Concrete and olive paint, and a stencil on the wall: SECTOR B9. The bunks are made with tight corners and nobody in them. The mess hall has its trays out. In the comms room every radio is on, and something is talking on all of them, too quietly to make out. Past the gallery the searchlights sweep an empty hangar, round and round. The alarm went off once, a long time ago, and nobody came. Something tall has just come through the blast door.',
    loreHim: 'Their base now, and yours: long corridors you can see down, rooms with one way in, trucks to wait behind. The radios and the vents hide your footsteps. When the alarm beacons spin, they\'ll be watching the lights, not you.',
    announce: '🎖️ Level B9. The Military Complex: barracks, a mess hall, an armoury cage and a hangar, deep underground. Now and then the alarm beacons spin.',
    // (a first guess from the Electrical Station's, its nearest cousin: long straight corridors, rooms off them; tuned with
    // the sims: RFV-HANDOFF.md)
    rules: { squeeze: 0.95, hear: 1.05, heal: 1.15, reset: 1.0, think: 220, hearBreaker: 7, beam: true },
  },
  layout: baseLayout,
  props: (K) => baseProps(K),
  objects: {
    kinds: { ammocrate: 1.5, jerrycan: 1.3, sandbags: 1.1, footlocker: 0.8, radio: 0.8, cot: 0.4, helmets: 0.7, supply: 1, drum: 0.6, toolbox: 0.6, box: 0.7, cone: 0.4 },
    per: 0.42, own: OWN,
    // (the furniture: bunks and footlockers, mess tables, the map table, radio desks, racks, lockers, trucks and jeeps)
    place: (map, rnd) => equip(map, rnd),
    ok: (map, o, rc) => !keepClear(map, rc),
  },
  fx: { build: (F) => baseFx(F) },
  // its look: olive-and-cream painted block, sealed concrete, raw slab overhead; caged bulkheads (cold white), red
  // emergency lights in stretches, sodium over the gallery and the motor pool
  theme: {
    base: [1, 1, 1], palette: [[0.86, 0.94, 1.0], [1.0, 0.3, 0.22], [1.0, 0.64, 0.32]],
    tints: [[1, 1, 1], [1.06, 1.02, 0.9], [0.84, 0.86, 0.8]],
    floorShade: 0.32, baseboard: null, pillars: 'concrete', fixture: 'cage', roll: 0.5,
    fog: { color: [0.05, 0.056, 0.045], density: 0.05, dark: 0.024 }, mist: [0.26, 0.27, 0.22],
    step: 'concrete', hum: 0.8, far: 54,
    loading: ['Pouring the concrete…', 'Making the bunks…', 'Laying the mess tables…', 'Fuelling the trucks…', 'Tuning the radios…', 'Filling the sandbags…', 'Testing the alarm…', 'Bolting the blast doors…'],
  },
  textures: (P) => ({
    wall: { size: 1024, paint: bunkerWall(P), m: 3.0, mv: 3.0, normal: 2.6 },
    floor: { size: 1024, paint: P.garageFloor, m: 3.0 },
    ceiling: { size: 512, paint: (s) => P.slab(s, '#55574f', 2), m: 2.4 },
    pipe: { size: 256, paint: P.pipeMetal, m: 0.6 },
  }),
  // its sound: the vents' low roar and a generator thudding somewhere in the rock; now and then a far-off door booming
  // shut, boots on a grating (nobody's), a PA tone with nobody speaking, a creak in the ducts
  sound: {
    bed(A, k) {
      const { c, g, lfo } = k;
      const n = k.loop(k.brown); const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 260; lfo(0.07, 60, f.frequency);
      const amp = g(0.7); lfo(0.11, 0.2, amp.gain); n.connect(f).connect(amp).connect(k.out);
      const o = c.createOscillator(); o.type = 'sine'; o.frequency.value = 49; o.start(); const og = g(0.16); lfo(1.6, 0.08, og.gain); o.connect(og).connect(k.out);
      const air = k.loop(k.pink); const af = c.createBiquadFilter(); af.type = 'bandpass'; af.frequency.value = 900; af.Q.value = 0.6; const aa = g(0.12); lfo(0.05, 0.06, aa.gain); air.connect(af).connect(aa).connect(k.out);
      return 0.5;
    },
    tick(A, dt) {
      if (!A.ctx) return;
      const now = A.ctx.currentTime; if (now < (A.mbAt || 0)) return;
      A.mbAt = now + 8 + Math.random() * 14;
      const L = A.listener; const at = L ? [L[0] + (Math.random() - 0.5) * 44, 1.6, L[2] + (Math.random() - 0.5) * 44] : null;
      const r = Math.random(); const fun = A.funOn;
      if (r < 0.3) { A.noise({ buf: 'brown', type: 'lowpass', freq: 110, gain: 0.45, dur: 0.6, pos: at, ref: 10, muffle: 0.6 }); A.tone({ freq: 55, toFreq: 38, gain: 0.12, dur: 0.6, pos: at, ref: 10, muffle: 0.6 }); } // (a door booming shut)
      else if (r < 0.5) { for (let k = 0; k < 6; k++) A.noise({ buf: 'pink', type: 'bandpass', freq: 1600, Q: 4, gain: 0.07, dur: 0.05, delay: k * 0.42, pos: at, ref: 6, muffle: 0.55 }); } // (boots on a grating)
      else if (r < 0.68) { [587, 440].forEach((f, j) => A.tone({ type: 'sine', freq: fun ? f * 1.5 : f, gain: 0.03, dur: 0.6, delay: j * 0.45, pos: at, ref: 14, muffle: 0.4 })); } // (the PA, and nobody speaks)
      else A.creak(at, 0.5, 1.2); // (the ducts)
      void dt;
    },
  },
};
