// Run from Verity — the map: Level K3, the Larkmoor Annex, a containment facility. Its text and rules (info), how it's
// laid out (layout), what's in it besides its walls (props: decorations; objects: the furniture and the things lying
// about that hiders can pick up, put down, throw and break), what moves (fx), and its own look and sound (theme,
// textures, sound). Registered in ./index.js; handoff/RFV-MAPS.md is the checklist.
//
// A secret research site where strange, harmless things are kept. Everything here is our own: the site's name, its
// designations (K-0xx), the things in its cells and the PA's words (nothing from any other setting's text, names,
// logo or numbered entries). Laid out as a real site, not a maze:
//   the observation gallery   along one outside wall, a cell or two deep; along its outside edge thick glass windows
//                             (KIND.crate: solid, drawn here) into the containment cells beyond (outside the map):
//                             white rooms, each with its strange thing (a cube floating and turning, a light that
//                             hums, a fern that moves when nobody's looking, a mug that keeps refilling, a clock that
//                             runs backwards, an armchair that's always facing you), a cell door at the back that
//                             cycles, a status lamp
//   inside                    blocks between clean white corridors (a partition: the corridors are the cuts), each
//                             corridor with its own coloured guide stripe; airlocks with decontamination mist where a
//                             corridor meets the gallery and here and there along them; the control room (consoles,
//                             a wall of camera feeds), research labs (benches, fume hoods, specimen fridges), the
//                             server room (racks, blinking lights), security checkpoints (turnstiles, a desk),
//                             offices, stores
// Now and then a lockdown: the strip lights go yellow, then red, the PA chimes and says something short, the cell doors
// shut, then the all-clear. Breakers go in rooms; the elevator is the service lift at a corridor's end, the vault the
// deep store at another.

import * as M from '../maze.js';
import { setWall, eachCell, vnoise, DIRS, allReached, connectAll, inside, hash2 } from '../maze.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const TAU = Math.PI * 2;
const C = 2.5; // (M.CELL; not read from maze.js while this file loads)
const HW = 0.12;
const BACK = [0, -Math.PI / 2, Math.PI, Math.PI / 2]; // (an object's yaw with its back to wall d)
const ROOMY = ['lab', 'office', 'control', 'security', 'store']; // (where the hiders may start)
/** The guide stripes' colours (one per corridor; the ones to the cells yellow). */
const STRIPES = [[0.18, 0.44, 0.84], [0.18, 0.66, 0.35], [0.9, 0.42, 0.12], [0.54, 0.31, 0.82], [0.82, 0.23, 0.35], [0.12, 0.62, 0.66]];
const YELLOW = [0.88, 0.7, 0.12];

// ------------------------------------------------------------------ the plan
const sideCell = (n, s, k, a) => (s === 0 ? [a, k] : s === 2 ? [a, n - 1 - k] : s === 1 ? [n - 1 - k, a] : [k, a]);

/** The containment cells along the gallery's glass: two map cells wide each (the last takes an odd one), [a0, a1) in
 *  cells along the side, and what's kept in each (the same for every browser: from the seed). */
const KEPT = ['cube', 'orb', 'fern', 'mug', 'clock', 'chair'];
function cellsOf(map) {
  const n = map.cols; const out = []; const s = map.seed % 1000003;
  const first = Math.floor(hash2(s, 7, 501) * KEPT.length);
  for (let a = 1; a <= n - 2; a += 2) { if (a + 2 > n - 1) { if (out.length) out[out.length - 1].a1 = n - 1; break; } out.push({ a0: a, a1: a + 2 }); }
  out.forEach((c, j) => { c.j = j; c.kind = KEPT[(first + j) % KEPT.length]; c.rep = Math.floor(j / KEPT.length); });
  return out;
}

/**
 * The site's plan (see the top of the file). Returns the rooms the hiders may start in.
 */
function buildSite(map, X) {
  const n = map.cols; const { rnd, ri, ns } = X;
  const cS = M.outsideSide(map, Math.floor(rnd() * 4)); const gD = n <= 14 ? 1 : 2;
  const cf = { cS, gD, kind: new Int8Array(n * n), roomAt: new Int16Array(n * n).fill(-1), cut: new Int16Array(n * n).fill(-1), lock: new Uint8Array(n * n), glass: [], locks: [] };
  Object.defineProperty(map, 'cf', { value: cf, writable: true, configurable: true, enumerable: true });
  const K = { corr: 1, room: 2, gal: 3 }; cf.K = K;
  const at = (c, r) => r * n + c;
  // ---- 1. the observation gallery, and the glass along its outside edge (all but a cell at each end)
  const gal = { c0: 0, r0: 0, w: n, h: n };
  if (cS === 0) gal.h = gD; else if (cS === 2) Object.assign(gal, { r0: n - gD, h: gD }); else if (cS === 1) Object.assign(gal, { c0: n - gD, w: gD }); else gal.w = gD;
  M.carveRoom(map, gal.c0, gal.r0, gal.w, gal.h);
  map.rooms.push({ ...gal, hall: true, kind: 'gallery', doors: [] });
  for (let r = gal.r0; r < gal.r0 + gal.h; r++) for (let c = gal.c0; c < gal.c0 + gal.w; c++) { cf.kind[at(c, r)] = K.gal; cf.roomAt[at(c, r)] = 0; }
  for (let a = 1; a < n - 1; a++) { const [c, r] = sideCell(n, cS, 0, a); setWall(map, c, r, cS, 1, M.KIND.crate); cf.glass.push([c, r]); }
  if (gD > 1) for (let a = 3 + ri(0, 1); a < n - 3; a += 4 + ri(0, 1)) { const [c, r] = sideCell(n, cS, 1, a); setWall(map, c, r, cS % 2 === 0 ? 1 : 2, 1); }
  // ---- 2. inside: blocks between corridors
  let c0 = 0; let r0 = 0; let c1 = n; let r1 = n;
  if (cS === 0) r0 = gD; else if (cS === 2) r1 = n - gD; else if (cS === 1) c1 = n - gD; else c0 = gD;
  const leaves = []; let cuts = 0;
  const go = (a0, b0, w, h, d) => {
    const vert = w > h * 1.2 ? true : h > w * 1.2 ? false : rnd() < 0.5;
    const L = vert ? w : h;
    if (L < 5 || (w * h <= 12 && d >= 1) || (w * h <= 20 && d >= 2 && rnd() < 0.5)) { leaves.push({ c0: a0, r0: b0, w, h }); return; }
    const p = clamp(Math.round(2 + (L - 5) * (0.3 + rnd() * 0.4)), 2, L - 3); const id = cuts++;
    if (vert) { for (let r = b0; r < b0 + h; r++) { cf.kind[at(a0 + p, r)] = K.corr; cf.cut[at(a0 + p, r)] = id; } go(a0, b0, p, h, d + 1); go(a0 + p + 1, b0, w - p - 1, h, d + 1); } else { for (let c = a0; c < a0 + w; c++) { cf.kind[at(c, b0 + p)] = K.corr; cf.cut[at(c, b0 + p)] = id; } go(a0, b0, w, p, d + 1); go(a0, b0 + p + 1, w, h - p - 1, d + 1); }
  };
  go(c0, r0, c1 - c0, r1 - r0, 0);
  eachCell(map, (c, r, i) => {
    if (cf.kind[i] !== K.corr) return;
    for (const d of [1, 2]) { const c2 = c + DIRS[d][0]; const r2 = r + DIRS[d][1]; if (inside(map, c2, r2) && cf.kind[at(c2, r2)] === K.corr) setWall(map, c, r, d, 0); }
    for (let d = 0; d < 4; d++) { const c2 = c + DIRS[d][0]; const r2 = r + DIRS[d][1]; if (inside(map, c2, r2) && cf.kind[at(c2, r2)] === K.gal) setWall(map, c, r, d, 0); }
  });
  // ---- 3. the blocks: the control room the biggest; then labs, the server room, a security checkpoint; the rest
  // offices, stores, more labs
  const order = leaves.slice().sort((a, b) => b.w * b.h - a.w * a.h);
  const kinds = new Map();
  const fits = (l, a, b) => Math.min(l.w, l.h) >= a && Math.max(l.w, l.h) >= b;
  for (const [k, a, b, near] of [['control', 2, 3, 0], ['lab', 2, 2, 6], ['servers', 2, 2, 5], ['security', 2, 2, 4], ['lab', 2, 2, 6]]) {
    const free = order.filter((x) => !kinds.has(x) && fits(x, a, b));
    const l = near ? free.sort((x, y) => Math.abs(x.w * x.h - near) - Math.abs(y.w * y.h - near))[0] : free[0] || order.find((x) => !kinds.has(x) && fits(x, 2, 2));
    if (l) kinds.set(l, k);
  }
  const rest = ['office', 'store', 'lab', 'office', 'security', 'store'];
  let pk = ri(0, rest.length - 1);
  for (const l of order) if (!kinds.has(l)) kinds.set(l, rest[pk++ % rest.length]);
  for (const l of leaves) {
    M.carveRoom(map, l.c0, l.r0, l.w, l.h);
    const k = map.rooms.length; map.rooms.push({ c0: l.c0, r0: l.r0, w: l.w, h: l.h, hall: false, kind: kinds.get(l), doors: [] });
    for (let r = l.r0; r < l.r0 + l.h; r++) for (let c = l.c0; c < l.c0 + l.w; c++) { cf.kind[at(c, r)] = K.room; cf.roomAt[at(c, r)] = k; }
  }
  // doors onto the corridors (a checkpoint: two, on opposite sides, so you go through it), spread out
  map.rooms.forEach((rm, k) => {
    if (k === 0) return;
    const rim = [];
    for (let r = rm.r0; r < rm.r0 + rm.h; r++) for (let c = rm.c0; c < rm.c0 + rm.w; c++) for (let d = 0; d < 4; d++) {
      const c2 = c + DIRS[d][0]; const r2 = r + DIRS[d][1];
      if (!inside(map, c2, r2) || cf.roomAt[at(c2, r2)] === k) continue;
      rim.push({ c, r, d, to: cf.kind[at(c2, r2)] });
    }
    const corr = rim.filter((e) => e.to === K.corr);
    const want = rm.kind === 'security' ? 2 : rm.w * rm.h >= 9 ? 2 : 1;
    const pool = corr.length ? corr : rim.filter((e) => e.to === K.gal).length ? rim.filter((e) => e.to === K.gal) : rim;
    const picked = [];
    for (let t = 0; t < 16 && picked.length < want && pool.length; t++) {
      const e = pool[Math.floor(rnd() * pool.length)];
      if (picked.some((p) => Math.abs(p.c - e.c) + Math.abs(p.r - e.r) < 2 || (rm.kind === 'security' && p.d === e.d))) continue;
      picked.push(e);
    }
    for (const e of picked) { setWall(map, e.c, e.r, e.d, 0); rm.doors.push([e.c, e.r, e.d]); }
  });
  // the gallery's ways in from rooms: one or two (the corridors meet it through airlocks)
  {
    const inn = (cS + 2) % 4; const cand = [];
    for (let a = 0; a < n; a++) { const [c, r] = sideCell(n, cS, gD - 1, a); const c2 = c + DIRS[inn][0]; const r2 = r + DIRS[inn][1]; if (inside(map, c2, r2) && cf.kind[at(c2, r2)] === K.room) cand.push([c, r]); }
    for (let t = 0; t < 1 + (n >= 18 ? 1 : 0) && cand.length; t++) { const [c, r] = cand.splice(Math.floor(rnd() * cand.length), 1)[0]; setWall(map, c, r, inn, 0); const rm = map.rooms[cf.roomAt[at(c + DIRS[inn][0], r + DIRS[inn][1])]]; if (rm) rm.doors.push([c + DIRS[inn][0], r + DIRS[inn][1], cS]); }
  }
  if (!allReached(map)) connectAll(map, rnd);
  // ---- 4. airlocks: straight corridor cells (walls both sides, open ahead and behind): every one that meets the
  // gallery, and about one in twelve of the rest, spread out ({ c, r, ax }: ax the corridor's way, 0 north-south, 1 east-west)
  eachCell(map, (c, r, i) => {
    if (cf.kind[i] !== K.corr) return;
    const o = [0, 1, 2, 3].map((d) => !M.wallAt(map, c, r, d));
    const ns2 = o[0] && o[2] && !o[1] && !o[3]; const ew = o[1] && o[3] && !o[0] && !o[2];
    if (!ns2 && !ew) return;
    const toGal = [0, 1, 2, 3].some((d) => o[d] && inside(map, c + DIRS[d][0], r + DIRS[d][1]) && cf.kind[at(c + DIRS[d][0], r + DIRS[d][1])] === K.gal);
    if (!toGal && (hash2(c, r, ns + 41) > 0.1 || cf.locks.some((p) => Math.abs(p.c - c) + Math.abs(p.r - r) < 7))) return;
    cf.lock[i] = 1; cf.locks.push({ c, r, ax: ns2 ? 0 : 1, gal: toGal });
  });
  siteLight(map, X);
  const starts = map.rooms.filter((rm) => ROOMY.includes(rm.kind) && rm.w >= 2 && rm.h >= 2);
  return starts.length ? starts : map.rooms.filter((rm) => !rm.hall && rm.w >= 2 && rm.h >= 2);
}

/** The light: the corridors bright and white in stretches, others on the blue night lights, a few dead; the gallery dim
 *  (the cells beyond are lit); the labs and the checkpoints bright, the control room dim under its screens, the server
 *  room in the racks' teal. Palette (theme): 0 white, 1 night blue, 2 teal. */
function siteLight(map, X) {
  const { rnd, ns, dk } = X; const cf = map.cf; const K = cf.K;
  eachCell(map, (c, r, i) => {
    const v = vnoise(c, r, 3.4, ns) * 0.7 + vnoise(c, r, 1.5, ns + 5) * 0.3;
    const kd = cf.kind[i]; map.flick[i] = 0; map.lamp[i] = 0;
    if (kd === K.gal) { map.light[i] = v < 0.2 + dk ? 0.1 : 0.24 + rnd() * 0.05; map.lamp[i] = 1; } else if (kd === K.corr) {
      if (cf.lock[i]) { map.light[i] = 0.5 + rnd() * 0.06; } else if (v < 0.3 + dk) { map.light[i] = 0.13 + rnd() * 0.04; map.lamp[i] = 1; } else if (v < 0.38 + dk) { map.light[i] = 0.03; map.flick[i] = rnd() < 0.35 ? 2 : 0; } else { map.light[i] = 0.52 + rnd() * 0.16; map.flick[i] = rnd() < 0.12 ? 1 : 0; }
    } else {
      const rm = map.rooms[cf.roomAt[i]];
      const base = { control: 0.26, lab: 0.52, servers: 0.13, security: 0.6, office: 0.42, store: 0.24 }[rm.kind] ?? 0.3;
      const dead = rm.kind !== 'servers' && hash2(rm.c0, rm.r0, ns + 13) < 0.14 + dk;
      map.light[i] = dead ? 0.04 : base + rnd() * 0.05; map.flick[i] = !dead && rnd() < 0.15 ? 1 : 0;
      map.lamp[i] = rm.kind === 'servers' ? 2 : rm.kind === 'control' ? 1 : 0;
    }
    map.tint[i] = vnoise(c + 50, r + 50, 5, ns + 3) > 0.72 ? 1 : 0;
    map.damp[i] = 0;
  });
}

// ------------------------------------------------------------------ the furniture, and what's lying about
const WH = [0.9, 0.91, 0.9]; const LG = [0.72, 0.75, 0.76]; const DG = [0.26, 0.28, 0.3]; const BLK = [0.06, 0.06, 0.07];
const STEEL = [0.62, 0.65, 0.66]; const TEAL = [0.2, 0.62, 0.66]; const SCR = [0.08, 0.16, 0.2];
const OWN = {
  stool: {
    name: 'lab stool', icon: '🪑', size: [0.42, 0.72, 0.42], hp: 90, mat: 'metal',
    col: [STEEL, [0.15, 0.32, 0.5], BLK],
    parts: [['cyl', 0, 0.62, 0, 0.18, 0.08, 1, 0.18, 12], ['cyl', 0, 0.06, 0, 0.025, 0.56, 0], ['box', 0, 0.03, 0, 0.42, 0.04, 0.05, 2], ['box', 0, 0.03, 0, 0.05, 0.04, 0.42, 2], ['cyl', 0, 0.3, 0, 0.14, 0.02, 0, 0.14, 10]],
  },
  samplecrate: {
    name: 'sample crate', icon: '🧊', size: [0.6, 0.36, 0.42], hp: 80, mat: 'plastic',
    col: [WH, [0.22, 0.42, 0.7], [0.85, 0.7, 0.15], DG],
    parts: [['box', 0, 0.16, 0, 0.6, 0.32, 0.42, 0], ['box', 0, 0.335, 0, 0.62, 0.04, 0.44, 1], ['box', 0, 0.18, 0.212, 0.24, 0.12, 0.004, 2], ['box', -0.3, 0.22, 0, 0.02, 0.05, 0.18, 3], ['box', 0.3, 0.22, 0, 0.02, 0.05, 0.18, 3]],
  },
  clipboard: {
    name: 'clipboard on a stand', icon: '📋', size: [0.4, 1.3, 0.36], hp: 60, mat: 'metal',
    col: [DG, [0.55, 0.42, 0.26], [0.95, 0.95, 0.92], [0.3, 0.3, 0.35]],
    parts: [['cyl', 0, 0, 0, 0.17, 0.03, 0, 0.17, 10], ['cyl', 0, 0.03, 0, 0.015, 1.05, 0], ['box', 0, 1.13, 0.03, 0.26, 0.34, 0.02, 1, -0.35], ['box', 0, 1.13, 0.045, 0.22, 0.28, 0.004, 2, -0.35], ['box', 0, 1.27, 0.0, 0.12, 0.03, 0.03, 3]],
  },
  chemdrum: {
    name: 'chemical drum', icon: '🛢️', size: [0.6, 0.9, 0.6], hp: 300, mat: 'plastic', heavy: true,
    col: [[0.2, 0.44, 0.72], [0.15, 0.34, 0.58], [0.94, 0.94, 0.9], [0.85, 0.62, 0.12]],
    parts: [['cyl', 0, 0, 0, 0.29, 0.88, 0, 0.29, 14], ['cyl', 0, 0.3, 0, 0.3, 0.04, 1, 0.3, 14], ['cyl', 0, 0.6, 0, 0.3, 0.04, 1, 0.3, 14], ['box', 0, 0.46, 0.286, 0.26, 0.2, 0.01, 2], ['box', 0, 0.5, 0.29, 0.1, 0.1, 0.006, 3], ['cyl', 0.13, 0.88, 0.05, 0.04, 0.03, 1, 0.04, 6]],
  },
  cart: {
    name: 'wheeled cart', icon: '🛒', size: [0.8, 0.95, 0.5], hp: 220, mat: 'metal', heavy: true,
    col: [STEEL, [0.5, 0.52, 0.54], BLK, WH, [0.3, 0.55, 0.75]],
    parts: [...[0.3, 0.88].map((y) => ['box', 0, y, 0, 0.8, 0.03, 0.5, 0]), ...[[-0.38, -0.23], [0.38, -0.23], [-0.38, 0.23], [0.38, 0.23]].flatMap(([x, z]) => [['box', x, 0.5, z, 0.03, 0.8, 0.03, 1], ['cyl', x, 0, z, 0.04, 0.08, 2, 0.04, 8]]), ['box', -0.15, 0.95, 0, 0.3, 0.1, 0.25, 3], ['box', 0.2, 0.36, 0, 0.3, 0.1, 0.3, 4], ['box', 0.43, 0.9, 0, 0.03, 0.03, 0.4, 1]],
  },
  monitor: {
    name: 'monitor', icon: '🖥️', size: [0.5, 0.48, 0.3], hp: 70, mat: 'glass',
    col: [DG, SCR, BLK, [0.3, 0.75, 0.8]],
    parts: [['box', 0, 0.02, 0, 0.24, 0.04, 0.2, 0], ['box', 0, 0.12, -0.03, 0.05, 0.18, 0.05, 0], ['box', 0, 0.32, 0, 0.5, 0.3, 0.05, 2], ['box', 0, 0.32, 0.027, 0.45, 0.25, 0.004, 1], ['box', -0.08, 0.36, 0.03, 0.18, 0.02, 0.004, 3], ['box', 0.02, 0.3, 0.03, 0.26, 0.02, 0.004, 3]],
  },
  biobin: {
    name: 'biohazard bin', icon: '🗑️', size: [0.44, 0.66, 0.44], hp: 70, mat: 'plastic',
    col: [[0.92, 0.72, 0.1], [0.74, 0.12, 0.1], BLK],
    parts: [['cyl', 0, 0, 0, 0.19, 0.6, 0, 0.21, 12], ['cyl', 0, 0.6, 0, 0.22, 0.05, 1, 0.22, 12], ['box', 0, 0.36, 0.205, 0.14, 0.14, 0.006, 2], ['box', 0.16, 0.66, 0, 0.04, 0.03, 0.12, 2]],
  },
  // ---- the furniture (fixed)
  labbench: {
    name: 'lab bench', icon: '🔬', size: [1.8, 1.25, 0.75], hp: 600, mat: 'metal', heavy: true, fixed: true,
    col: [WH, [0.24, 0.26, 0.28], LG, [0.3, 0.55, 0.75], [0.85, 0.85, 0.82], [0.9, 0.5, 0.2], [0.55, 0.85, 0.6]],
    parts: [
      ['box', 0, 0.45, 0, 1.8, 0.9, 0.72, 0], ['box', 0, 0.92, 0, 1.82, 0.04, 0.76, 1], ...[-0.6, 0, 0.6].map((x) => ['box', x, 0.5, 0.362, 0.55, 0.7, 0.004, 2]),
      ['box', -0.55, 1.02, -0.1, 0.22, 0.16, 0.22, 3], ['cyl', -0.15, 0.94, 0.1, 0.05, 0.14, 4, 0.03, 8], ['cyl', 0.05, 0.94, -0.05, 0.045, 0.18, 5, 0.03, 8], ['cyl', 0.25, 0.94, 0.12, 0.04, 0.12, 6, 0.025, 8],
      ['box', 0.6, 0.98, -0.1, 0.3, 0.08, 0.3, 2], ['cyl', 0.6, 1.06, -0.1, 0.02, 0.18, 1], ['box', 0.6, 1.24, -0.06, 0.06, 0.03, 0.12, 1],
    ],
  },
  fumehood: {
    name: 'fume hood', icon: '🧪', size: [1.4, 2.2, 0.8], hp: 700, mat: 'metal', heavy: true, fixed: true,
    col: [WH, LG, [0.62, 0.78, 0.84], [0.24, 0.26, 0.28], [0.85, 0.65, 0.15]],
    parts: [['box', 0, 0.45, 0, 1.4, 0.9, 0.78, 0], ['box', -0.66, 1.5, 0, 0.08, 1.2, 0.8, 1], ['box', 0.66, 1.5, 0, 0.08, 1.2, 0.8, 1], ['box', 0, 2.05, 0, 1.4, 0.3, 0.8, 0], ['box', 0, 1.45, -0.36, 1.24, 1.1, 0.04, 1], ['box', 0, 1.35, 0.36, 1.22, 0.7, 0.02, 2], ['box', 0, 0.92, 0, 1.3, 0.04, 0.74, 3], ['box', 0, 2.05, 0.402, 0.5, 0.1, 0.004, 4]],
  },
  specfridge: {
    name: 'specimen fridge', icon: '🧊', size: [0.8, 1.9, 0.7], hp: 500, mat: 'metal', heavy: true, fixed: true,
    col: [WH, [0.62, 0.78, 0.84], LG, [0.2, 0.6, 0.85], DG],
    parts: [['box', 0, 0.95, 0, 0.8, 1.9, 0.7, 0], ['box', 0, 1.0, 0.352, 0.66, 1.4, 0.004, 1], ...[0.55, 0.85, 1.15, 1.45].map((y) => ['box', 0, y, 0.33, 0.62, 0.02, 0.02, 2]), ['box', 0.36, 1.0, 0.36, 0.03, 0.5, 0.03, 4], ['box', 0, 1.8, 0.355, 0.3, 0.06, 0.004, 3]],
  },
  serverrack: {
    name: 'server rack', icon: '🗄️', size: [0.62, 2.0, 1.0], hp: 700, mat: 'metal', heavy: true, fixed: true,
    col: [[0.12, 0.13, 0.14], [0.2, 0.21, 0.22], [0.3, 0.32, 0.34], TEAL, [0.85, 0.6, 0.15]],
    parts: [['box', 0, 1.0, 0, 0.62, 2.0, 1.0, 0], ['box', 0, 1.0, 0.502, 0.56, 1.9, 0.004, 1], ...[0.3, 0.55, 0.8, 1.05, 1.3, 1.55, 1.8].flatMap((y, k) => [['box', 0, y, 0.505, 0.5, 0.18, 0.004, 2], ['box', -0.18, y, 0.508, 0.06, 0.02, 0.004, k % 3 === 2 ? 4 : 3]])],
  },
  ctrlconsole: {
    name: 'control console', icon: '🖥️', size: [1.6, 1.3, 0.8], hp: 700, mat: 'metal', heavy: true, fixed: true,
    col: [LG, WH, BLK, SCR, [0.3, 0.75, 0.8], [0.85, 0.3, 0.25], [0.35, 0.8, 0.45]],
    parts: [['box', 0, 0.4, 0, 1.6, 0.8, 0.8, 0], ['box', 0, 0.84, 0.05, 1.62, 0.1, 0.74, 1, 0.3], ...[-0.52, 0, 0.52].flatMap((x) => [['box', x, 1.05, -0.24, 0.48, 0.34, 0.06, 2], ['box', x, 1.05, -0.207, 0.44, 0.3, 0.004, 3], ['box', x - 0.05, 1.1, -0.204, 0.28, 0.03, 0.004, 4]]), ...[-0.5, -0.2, 0.2, 0.5].map((x, k) => ['box', x, 0.9, 0.2, 0.06, 0.02, 0.06, 4 + (k % 3)])],
  },
  secdesk: {
    name: 'security desk', icon: '🛂', size: [1.6, 1.15, 0.75], hp: 600, mat: 'metal', heavy: true, fixed: true,
    col: [LG, WH, BLK, SCR, [0.3, 0.75, 0.8], [0.18, 0.44, 0.84]],
    parts: [['box', 0, 0.55, 0, 1.6, 1.1, 0.72, 0], ['box', 0, 1.12, 0.05, 1.64, 0.05, 0.82, 1], ['box', 0, 0.6, 0.362, 1.5, 0.2, 0.004, 5], ['box', -0.4, 1.32, -0.15, 0.5, 0.32, 0.05, 2], ['box', -0.4, 1.32, -0.123, 0.45, 0.27, 0.004, 3], ['box', 0.4, 1.32, -0.15, 0.5, 0.32, 0.05, 2], ['box', 0.4, 1.32, -0.123, 0.45, 0.27, 0.004, 4]],
  },
  turnstile: {
    name: 'turnstile', icon: '🚧', size: [0.4, 1.05, 0.9], hp: 500, mat: 'metal', heavy: true, fixed: true,
    col: [STEEL, [0.82, 0.84, 0.85], BLK, [0.3, 0.8, 0.45], [0.85, 0.25, 0.2]],
    parts: [['box', 0, 0.5, 0, 0.36, 1.0, 0.86, 1], ['box', 0, 1.02, 0, 0.4, 0.04, 0.9, 0], ['box', 0, 0.95, 0.3, 0.2, 0.06, 0.2, 2], ['box', 0, 0.99, 0.3, 0.1, 0.004, 0.06, 3], ['box', 0, 0.99, -0.3, 0.1, 0.004, 0.06, 4], ...[0.18, 0.18].map((x, k) => ['box', k ? -x : x, 0.85, 0, 0.04, 0.04, 0.3, 0])],
  },
  desk: {
    name: 'desk', icon: '🖥️', size: [1.3, 1.1, 0.68], hp: 300, mat: 'wood', heavy: true, fixed: true,
    col: [WH, LG, BLK, SCR, [0.85, 0.85, 0.82]],
    parts: [['box', 0, 0.74, 0, 1.3, 0.04, 0.68, 0], ['box', -0.46, 0.37, 0, 0.36, 0.72, 0.62, 1], ['box', 0.62, 0.37, 0, 0.04, 0.72, 0.62, 1], ['box', 0.15, 0.95, -0.15, 0.5, 0.32, 0.05, 2], ['box', 0.15, 0.95, -0.123, 0.46, 0.27, 0.004, 3], ['box', 0.15, 0.765, 0.15, 0.44, 0.02, 0.16, 2], ['box', -0.42, 0.78, 0.1, 0.22, 0.04, 0.3, 4]],
  },
  cabinet: {
    name: 'filing cabinet', icon: '🗄️', size: [0.5, 1.3, 0.62], hp: 350, mat: 'metal', heavy: true, fixed: true,
    col: [LG, WH, DG],
    parts: [['box', 0, 0.65, 0, 0.5, 1.3, 0.62, 0], ...[0.2, 0.52, 0.84, 1.16].flatMap((y) => [['box', 0, y, 0.312, 0.44, 0.28, 0.004, 1], ['box', 0, y + 0.05, 0.318, 0.14, 0.025, 0.012, 2]])],
  },
  shelves: {
    name: 'shelving', icon: '🗃️', size: [1.0, 1.9, 0.45], hp: 350, mat: 'metal', heavy: true, fixed: true,
    col: [STEEL, [0.78, 0.8, 0.8], WH, [0.22, 0.42, 0.7], [0.85, 0.7, 0.15]],
    parts: [...[[-0.48, -0.2], [0.48, -0.2], [-0.48, 0.2], [0.48, 0.2]].map(([x, z]) => ['box', x, 0.95, z, 0.04, 1.9, 0.04, 0]), ...[0.1, 0.55, 1.0, 1.45, 1.88].map((y) => ['box', 0, y, 0, 0.98, 0.025, 0.44, 1]), ['box', -0.2, 0.26, 0, 0.42, 0.3, 0.36, 2], ['box', 0.25, 0.7, 0, 0.36, 0.26, 0.34, 3], ['box', -0.18, 1.15, 0, 0.5, 0.26, 0.36, 2], ['box', 0.2, 1.6, 0, 0.4, 0.26, 0.34, 4]],
  },
};

/** Where the map puts its furniture (objects.place): the control room's consoles in a row facing its wall of feeds (a
 *  chair at each), lab benches, fume hoods and fridges, the server racks in rows, the checkpoints' turnstiles across the
 *  middle and their desks, desks and filing cabinets, shelving. */
function furnish(map, rnd) {
  const out = []; const cf = map.cf; if (!cf) return out;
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
    if (rm.kind === 'control' && rm.w >= 2 && rm.h >= 2) {
      // a row of consoles across the middle (a chair behind each), facing the long wall with the feeds on it
      const mid = alongX ? rm.r0 + rm.h / 2 : rm.c0 + rm.w / 2;
      const Lc = alongX ? rm.w : rm.h;
      for (let k = Lc > 2 ? 1 : 0; k < (Lc > 2 ? Lc - 1 : Lc); k++) {
        const a = (alongX ? rm.c0 : rm.r0) + k + 0.5;
        out.push({ k: 'ctrlconsole', x: alongX ? a * C : mid * C, z: alongX ? mid * C : a * C, yaw: alongX ? BACK[2] : BACK[1] });
        out.push({ k: 'chair', x: alongX ? a * C : mid * C - 0.82, z: alongX ? mid * C - 0.82 : a * C, yaw: alongX ? BACK[2] : BACK[1] });
      }
    }
    if (rm.kind === 'servers') {
      // racks shoulder to shoulder down the long walls, and back to back down the middle of a wide room
      for (const d of longW) {
        const L = (alongX ? rm.w : rm.h) * C;
        for (let s = 0.7; s < L - 0.6; s += 0.72) {
          const cellK = Math.floor(s / C); const [c, r] = alongX ? [rm.c0 + cellK, d === 0 ? rm.r0 : rm.r0 + rm.h - 1] : [d === 3 ? rm.c0 : rm.c0 + rm.w - 1, rm.r0 + cellK];
          if (isDoor(c, r) || !wallOn(c, r, d) || hash2(c * 7 + d, r, Math.round(s * 10)) < 0.12) continue;
          const deep = 0.5 + HW + 0.05; const along = (alongX ? rm.c0 : rm.r0) * C + s;
          const line = d === 0 ? rm.r0 * C + deep : d === 2 ? (rm.r0 + rm.h) * C - deep : d === 3 ? rm.c0 * C + deep : (rm.c0 + rm.w) * C - deep;
          out.push({ k: 'serverrack', x: alongX ? along : line, z: alongX ? line : along, yaw: BACK[d] });
        }
      }
      if ((alongX ? rm.h : rm.w) >= 3) {
        const mid = (alongX ? rm.r0 + rm.h / 2 : rm.c0 + rm.w / 2) * C; const L = (alongX ? rm.w : rm.h) * C;
        for (let s = 1.6; s < L - 1.5; s += 0.72) for (const e of [-1, 1]) { const along = (alongX ? rm.c0 : rm.r0) * C + s; out.push({ k: 'serverrack', x: alongX ? along : mid + e * 0.5, z: alongX ? mid + e * 0.5 : along, yaw: alongX ? (e < 0 ? BACK[2] : BACK[0]) : (e < 0 ? BACK[1] : BACK[3]) }); }
      }
      continue;
    }
    if (rm.kind === 'security') {
      // the turnstiles: a line across the middle of the room's long way, lanes a metre wide or more between them
      const S = (alongX ? rm.h : rm.w) * C - 2 * HW; const m = Math.max(1, Math.floor(S / 1.4) - 1);
      const line = (alongX ? rm.c0 + rm.w / 2 : rm.r0 + rm.h / 2) * C; const base = (alongX ? rm.r0 : rm.c0) * C + HW;
      for (let k = 1; k <= m; k++) { const t = base + (k * S) / (m + 1); out.push({ k: 'turnstile', x: alongX ? line : t, z: alongX ? t : line, yaw: alongX ? Math.PI / 2 : 0 }); }
    }
    for (const [c, r] of cells) {
      if (isDoor(c, r)) continue;
      const ws = [0, 1, 2, 3].filter((d) => wallOn(c, r, d));
      if (!ws.length) continue;
      const d = ws[Math.floor(rnd() * ws.length)];
      const pick = rnd();
      const k = { lab: pick < 0.55 ? 'labbench' : pick < 0.75 ? 'fumehood' : 'specfridge', office: pick < 0.6 ? 'desk' : 'cabinet', store: 'shelves', security: pick < 0.4 ? 'secdesk' : null, control: pick < 0.4 ? 'cabinet' : null }[rm.kind];
      if (!k || rnd() < 0.3) continue;
      put(c, r, d, k, (rnd() - 0.5) * Math.max(0, C - SZ(k)[0] - 0.4));
      if ((k === 'desk' || k === 'secdesk') && rnd() < 0.8) put(c, r, d, 'chair', 0, 0.8);
      if (k === 'labbench' && rnd() < 0.6) put(c, r, d, 'stool', (rnd() - 0.5) * 0.8, 0.85);
    }
  }
  return out;
}

/** Where natural ones don't go: the airlocks (their doors and mist), and the checkpoints' turnstile line. */
function keepClear(map, rc) {
  const cf = map.cf; if (!cf) return false;
  const c0 = Math.floor(rc[0] / C); const c1 = Math.floor(rc[2] / C); const r0 = Math.floor(rc[1] / C); const r1 = Math.floor(rc[3] / C);
  for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) if (inside(map, c, r) && cf.lock[r * map.cols + c]) return true;
  for (const rm of map.rooms) {
    if (rm.kind !== 'security') continue;
    const alongX = rm.w >= rm.h; const line = (alongX ? rm.c0 + rm.w / 2 : rm.r0 + rm.h / 2) * C;
    const inRoom = rc[2] > rm.c0 * C && rc[0] < (rm.c0 + rm.w) * C && rc[3] > rm.r0 * C && rc[1] < (rm.r0 + rm.h) * C;
    if (inRoom && (alongX ? rc[0] < line + 0.9 && rc[2] > line - 0.9 : rc[1] < line + 0.9 && rc[3] > line - 0.9)) return true;
  }
  return false;
}

export const siteLayout = {
  build: (map, X) => buildSite(map, X),
  exitOk: (map, c, r, d) => M.edgeKind(map, c, r, d) === M.KIND.wall,
  // (breakers and the vault's switches: in the rooms and the gallery, never on the corridors or in an airlock)
  breakerOk: (map, c, r) => Boolean(map.cf) && map.cf.kind[r * map.cols + c] !== map.cf.K.corr,
};

// ------------------------------------------------------------------ the pictures (canvas)
const SIGNS = ['K-012 · THE TURNING CUBE', 'K-027 · THE HUMMING LIGHT', 'K-033 · THE SHY FERN', 'K-041 · THE BOTTOMLESS MUG', 'K-058 · THE BACKWARDS CLOCK', 'K-064 · THE PATIENT CHAIR', 'OBSERVATION', 'DECONTAMINATION', 'RESEARCH LAB', 'SERVER ROOM', 'CONTROL ROOM', 'SECURITY', 'OFFICE', 'STORES', 'LARKMOOR ANNEX', 'AUTHORISED STAFF ONLY'];
const SIGN_OF = { gallery: 6, lab: 8, servers: 9, control: 10, security: 11, office: 12, store: 13 };
const KEPT_SIGN = { cube: 0, orb: 1, fern: 2, mug: 3, clock: 4, chair: 5 };
function signsTex(lib) {
  return lib.canvas('cf-signs', [512, 512], (g, w, h) => {
    const sw = w / 2; const sh = h / 8;
    SIGNS.forEach((t, k) => {
      const x = (k % 2) * sw; const y = Math.floor(k / 2) * sh;
      g.save(); g.beginPath(); g.rect(x, y, sw, sh); g.clip();
      const kept = k < 6; const warn = k === 7 || k === 15;
      g.fillStyle = kept ? '#1d2a33' : warn ? '#e2b81e' : '#f0f2f1'; g.fillRect(x + 2, y + 2, sw - 4, sh - 4);
      g.fillStyle = kept ? '#dfe9ee' : warn ? '#151513' : '#28343a';
      if (!kept && !warn) { g.fillStyle = '#2f6fd6'; g.fillRect(x + 2, y + sh - 10, sw - 4, 6); g.fillStyle = '#28343a'; }
      let fs = 28; g.font = `bold ${fs}px Arial, sans-serif, "Noto Color Emoji"`; while (fs > 11 && g.measureText(t).width > sw - 18) { fs -= 1; g.font = `bold ${fs}px Arial, sans-serif, "Noto Color Emoji"`; }
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(t, x + sw / 2, y + sh / 2 - 2);
      g.restore();
    });
  });
}
const signUV = (k) => { const u0 = (k % 2) * 0.5; const row = Math.floor(k / 2); return [u0, 1 - (row + 1) / 8, u0 + 0.5, 1 - row / 8]; };
/** The control room's wall of camera feeds: grey grainy views of the cells, a timestamp, a red REC dot. */
function feedsTex(lib) {
  return lib.canvas('cf-feeds', [512, 256], (g, w, h, r) => {
    g.fillStyle = '#060809'; g.fillRect(0, 0, w, h);
    for (let k = 0; k < 8; k++) {
      const x = (k % 4) * 128 + 4; const y = Math.floor(k / 4) * 128 + 4; const W = 120; const H = 120;
      g.fillStyle = '#28323a'; g.fillRect(x, y, W, H); g.fillStyle = '#3a4650'; g.fillRect(x, y + H * 0.62, W, H * 0.38);
      g.strokeStyle = '#4b5862'; g.beginPath(); g.moveTo(x, y + H * 0.62); g.lineTo(x + W, y + H * 0.62); g.stroke();
      g.fillStyle = '#9fb4c2'; const m = k % 6;
      if (m === 0) g.fillRect(x + 48, y + 38, 24, 24); else if (m === 1) { g.beginPath(); g.arc(x + 60, y + 52, 13, 0, TAU); g.fill(); } else if (m === 2) { g.fillRect(x + 54, y + 62, 12, 14); for (let j = 0; j < 5; j++) { g.beginPath(); g.moveTo(x + 60, y + 62); g.lineTo(x + 46 + j * 7, y + 40); g.stroke(); } } else if (m === 3) { g.fillRect(x + 40, y + 66, 40, 4); g.fillRect(x + 54, y + 56, 12, 10); } else if (m === 4) { g.beginPath(); g.arc(x + 60, y + 40, 14, 0, TAU); g.stroke(); } else { g.fillRect(x + 46, y + 52, 28, 24); g.fillRect(x + 46, y + 36, 28, 18); }
      for (let j = 0; j < 260; j++) { g.fillStyle = `rgba(255,255,255,${r() * 0.08})`; g.fillRect(x + r() * W, y + r() * H, 1, 1); }
      g.fillStyle = '#c8d4dc'; g.font = '10px "Courier New", monospace, "Noto Color Emoji"'; g.fillText(`CAM ${k + 1}  03:1${k}:4${k}`, x + 4, y + H - 6);
      g.fillStyle = '#d0302a'; g.beginPath(); g.arc(x + W - 10, y + 10, 4, 0, TAU); g.fill();
    }
  });
}
/** A whiteboard with diagrams and notes (lines, not words). */
function whiteboardTex(lib) {
  return lib.canvas('cf-board', [256, 160], (g, w, h, r) => {
    g.fillStyle = '#9aa2a6'; g.fillRect(0, 0, w, h); g.fillStyle = '#f4f6f5'; g.fillRect(6, 6, w - 12, h - 12);
    for (const [c, n] of [['#2f5fc0', 5], ['#c03030', 3], ['#2a8a4a', 3]]) { g.strokeStyle = c; g.lineWidth = 2; for (let k = 0; k < n; k++) { g.beginPath(); const x = 16 + r() * 150; const y = 20 + r() * 110; g.moveTo(x, y); g.lineTo(x + 30 + r() * 60, y + (r() - 0.5) * 8); g.stroke(); } }
    g.strokeStyle = '#2f5fc0'; g.beginPath(); g.arc(200, 60, 24, 0, TAU); g.stroke(); g.strokeRect(176, 96, 48, 30); g.beginPath(); g.moveTo(200, 84); g.lineTo(200, 96); g.stroke();
  });
}
/** The cells' insides (an unlit picture: they're brightly lit): padded white panels (top half), floor tiles (bottom
 *  left), the back wall's doorway with the lit airlock behind it (bottom right). */
function cellTex(lib) {
  return lib.canvas('cf-cell', [512, 512], (g, w, h) => {
    const grd = g.createLinearGradient(0, 0, 0, h / 2); grd.addColorStop(0, '#e8eef0'); grd.addColorStop(1, '#c4ccd0');
    g.fillStyle = grd; g.fillRect(0, 0, w, h / 2);
    g.strokeStyle = 'rgba(120,130,136,0.5)'; g.lineWidth = 2; for (let x = 0; x <= w; x += 64) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h / 2); g.stroke(); } for (let y = 0; y <= h / 2; y += 64) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); }
    g.fillStyle = 'rgba(255,255,255,0.35)'; for (let x = 0; x < w; x += 64) for (let y = 0; y < h / 2; y += 64) { g.beginPath(); g.arc(x + 32, y + 32, 3, 0, TAU); g.fill(); }
    g.fillStyle = '#b8c0c3'; g.fillRect(0, h / 2, w / 2, h / 2); g.strokeStyle = 'rgba(90,100,104,0.55)'; for (let x = 0; x <= w / 2; x += 32) { g.beginPath(); g.moveTo(x, h / 2); g.lineTo(x, h); g.stroke(); } for (let y = h / 2; y <= h; y += 32) { g.beginPath(); g.moveTo(0, y); g.lineTo(w / 2, y); g.stroke(); }
    g.fillStyle = '#e0b21e'; g.fillRect(0, h - 10, w / 2, 6);
    // the doorway: a bright corridor in perspective
    const x0 = w / 2; const y0 = h / 2; const W = w / 2; const H = h / 2;
    g.fillStyle = '#d8dee0'; g.fillRect(x0, y0, W, H);
    const cx = x0 + W / 2; const cy = y0 + H * 0.45; const iw = W * 0.22; const ih = H * 0.3;
    g.fillStyle = '#f6fbfc'; g.fillRect(cx - iw / 2, cy - ih / 2, iw, ih);
    const quad = (pts, c) => { g.fillStyle = c; g.beginPath(); pts.forEach(([a, b], k) => (k ? g.lineTo(a, b) : g.moveTo(a, b))); g.fill(); };
    quad([[x0, y0], [x0 + W, y0], [cx + iw / 2, cy - ih / 2], [cx - iw / 2, cy - ih / 2]], '#ffffff');
    quad([[x0, y0 + H], [x0 + W, y0 + H], [cx + iw / 2, cy + ih / 2], [cx - iw / 2, cy + ih / 2]], '#aab3b6');
    quad([[x0, y0], [cx - iw / 2, cy - ih / 2], [cx - iw / 2, cy + ih / 2], [x0, y0 + H]], '#cfd6d8');
    quad([[x0 + W, y0], [cx + iw / 2, cy - ih / 2], [cx + iw / 2, cy + ih / 2], [x0 + W, y0 + H]], '#c7cfd2');
    g.fillStyle = '#e0b21e'; g.fillRect(cx - 3, cy + ih / 2, 6, H - (cy + ih / 2 - y0));
  });
}
/** A soft blob (the mist, the orb's halo, the steam). */
function blobTex(lib) {
  return lib.canvas('cf-blob', 64, (g, w) => { const grd = g.createRadialGradient(w / 2, w / 2, 1, w / 2, w / 2, w / 2); grd.addColorStop(0, 'rgba(255,255,255,1)'); grd.addColorStop(0.5, 'rgba(255,255,255,0.45)'); grd.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = grd; g.fillRect(0, 0, w, w); });
}
/** The cube's faces: dark slate, a glowing border and lines. */
function cubeTex(lib) {
  return lib.canvas('cf-cube', 128, (g, w) => {
    g.fillStyle = '#141a20'; g.fillRect(0, 0, w, w); g.strokeStyle = '#8ff0ff'; g.lineWidth = 6; g.strokeRect(3, 3, w - 6, w - 6);
    g.lineWidth = 2; g.strokeStyle = 'rgba(143,240,255,0.6)'; g.strokeRect(24, 24, w - 48, w - 48); g.beginPath(); g.moveTo(24, 24); g.lineTo(w - 24, w - 24); g.moveTo(w - 24, 24); g.lineTo(24, w - 24); g.stroke();
  });
}
/** The backwards clock's face. */
function clockTex(lib) {
  return lib.canvas('cf-clock', 128, (g, w) => {
    g.fillStyle = '#f2f2ec'; g.beginPath(); g.arc(w / 2, w / 2, w / 2 - 2, 0, TAU); g.fill(); g.strokeStyle = '#222'; g.lineWidth = 5; g.stroke();
    g.fillStyle = '#222'; g.font = 'bold 15px Arial, sans-serif, "Noto Color Emoji"'; g.textAlign = 'center'; g.textBaseline = 'middle';
    for (let k = 1; k <= 12; k++) { const a = -Math.PI / 2 - (k / 12) * TAU; g.fillText(String(k), w / 2 + Math.cos(a) * w * 0.36, w / 2 + Math.sin(a) * w * 0.36); }
  });
}

// ------------------------------------------------------------------ decorations
function siteProps(K) {
  const { onFace, faceYaw, spans, plate, cellLit, glowMaterial, hatchTex } = K;
  return {
    materials(T, lib, U) {
      const col = (c, o = {}) => cellLit(new T.MeshStandardMaterial({ color: c, roughness: 0.5, metalness: 0.15, vertexColors: true, ...o }), U);
      const map = (t, o = {}) => cellLit(new T.MeshStandardMaterial({ map: t, roughness: 0.5, ...o }), U);
      return {
        paint: { m: col(0xffffff, { roughness: 0.6, metalness: 0.05 }) },
        frame: { m: col(0xffffff, { roughness: 0.4, metalness: 0.5 }), shadow: true },
        stripe: { m: col(0xffffff, { roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 }), order: 1 },
        glass: { m: cellLit(new T.MeshStandardMaterial({ color: 0xa8d0dc, transparent: true, opacity: 0.14, roughness: 0.32, metalness: 0, depthWrite: false }), U), order: 4 }, // (soft: a flashlight on it glows a little, not a glare)
        hazard: { m: map(hatchTex(lib), { roughness: 0.6 }) },
        signs: { m: map(signsTex(lib), { roughness: 0.45 }) },
        feeds: { m: cellLit(new T.MeshStandardMaterial({ map: feedsTex(lib), emissiveMap: feedsTex(lib), emissive: 0x9fb4c2, emissiveIntensity: 0.55, roughness: 0.3 }), U) },
        board: { m: map(whiteboardTex(lib), { roughness: 0.3 }) },
        nozzle: { m: col(0x9aa0a4, { roughness: 0.35, metalness: 0.7 }) },
        lamp: { m: glowMaterial(T, U, lib.frost(), { color: 0xe8f4ff, gain: 3.0, dim: [0.2, 0.22, 0.24] }) },
      };
    },
    fixed(X) {
      const { map, B } = X; const cf = map.cf; if (!cf) return;
      const s = cf.cS; const yawT = s % 2 === 0 ? 0 : Math.PI / 2;
      // ---- the observation windows along the gallery's outside edge: a sill, thick glass, a header, mullions between cells
      const L = s % 2 === 0 ? map.W : map.D;
      const P = (along, out, y) => (s === 0 ? [along, y, -out] : s === 2 ? [along, y, map.D + out] : s === 1 ? [map.W + out, y, along] : [-out, y, along]);
      for (const [c, r] of cf.glass) {
        const a = (s % 2 === 0 ? c : r) * C; const m0 = P(a + C / 2, 0, 0);
        B.at('frame', m0[0], m0[2]).box(m0[0], 0.45, m0[2], C, 0.9, 0.34, { yaw: yawT, col: [0.86, 0.88, 0.88] });
        B.at('frame', m0[0], m0[2]).box(m0[0], 0.92, m0[2], C, 0.04, 0.4, { yaw: yawT, col: [0.55, 0.58, 0.6] });
        B.at('frame', m0[0], m0[2]).box(m0[0], 2.8, m0[2], C, 0.4, 0.34, { yaw: yawT, col: [0.86, 0.88, 0.88] });
        B.at('frame', m0[0], m0[2]).box(m0[0], 2.58, m0[2], C, 0.04, 0.4, { yaw: yawT, col: [0.55, 0.58, 0.6] });
        B.at('glass', m0[0], m0[2]).box(m0[0], 1.75, m0[2], C, 1.62, 0.12, { yaw: yawT });
        const tp = P(a + C / 2, -0.32, 0.005); B.at('stripe', tp[0], tp[2]).box(tp[0], 0.003, tp[2], C, 0.004, 0.08, { yaw: yawT, col: YELLOW }); // (a line on the floor: keep back)
        void L;
      }
      for (const cl of cellsOf(map)) {
        for (const a of [cl.a0 * C, cl.a1 * C]) { const p = P(a, 0, 1.5); B.at('frame', p[0], p[2]).box(p[0], 1.5, p[2], 0.24, 3.0, 0.42, { yaw: yawT, col: [0.5, 0.53, 0.55] }); }
        // the designation over the window, facing the gallery
        const mid = ((cl.a0 + cl.a1) / 2) * C; const runL = { along: s % 2 ? 'z' : 'x', line: s === 0 ? 0.18 : s === 2 ? map.D - 0.18 : s === 1 ? map.W - 0.18 : 0.18, n: [-DIRS[s][0], -DIRS[s][1]], s0: 0, s1: 0, holes: [] };
        plate(B, 'signs', runL, mid, 2.8, 1.5, 0.19, 0.003, signUV(KEPT_SIGN[cl.kind]));
      }
    },
    walls(X) {
      const { map, h, B } = X; const cf = map.cf; if (!cf) return;
      const roomOf = (c, r) => { const k = cf.roomAt[r * map.cols + c]; return k >= 0 ? map.rooms[k] : null; };
      const named = new Set();
      for (const run of X.runs) {
        const len = run.s1 - run.s0; const [c0, r0] = run.cells[0]; const i0 = r0 * map.cols + c0; const kd = cf.kind[i0]; const rm = roomOf(c0, r0); const yaw = faceYaw(run);
        const mid = (run.s0 + run.s1) / 2;
        if (rm && !named.has(rm) && len > 1.6 && SIGN_OF[rm.kind] != null) { named.add(rm); plate(B, 'signs', run, mid, 2.25, 1.1, 0.27, 0.01, signUV(SIGN_OF[rm.kind])); }
        if (kd === cf.K.corr || kd === cf.K.gal) {
          // the guide stripe (this corridor's colour; yellow to the cells), a bumper rail, signs now and then
          const toCells = kd === cf.K.gal || run.cells.some(([c, r]) => [0, 1, 2, 3].some((d) => !M.wallAt(map, c, r, d) && inside(map, c + DIRS[d][0], r + DIRS[d][1]) && cf.kind[(r + DIRS[d][1]) * map.cols + c + DIRS[d][0]] === cf.K.gal));
          const sc = toCells ? YELLOW : STRIPES[Math.max(0, cf.cut[i0]) % STRIPES.length];
          const st = onFace(run, mid, 1.0, 0.006); B.at('stripe', st[0], st[2]).box(st[0], st[1], st[2], len, 0.1, 0.006, { yaw, col: sc });
          const fl = onFace(run, mid, 0.003, 0.4); B.at('stripe', fl[0], fl[2]).box(fl[0], fl[1], fl[2], len, 0.004, 0.1, { yaw, col: sc });
          for (const [a, b] of spans(run.s0 + 0.1, run.s1 - 0.1, run.holes, 0.5)) { const p = onFace(run, (a + b) / 2, 0.82, 0.05); B.at('frame', p[0], p[2]).box(p[0], p[1], p[2], b - a, 0.08, 0.05, { yaw, col: [0.62, 0.66, 0.68] }); }
          if (len > 2.2 && h(run.id, 5) < 0.3) { const at = run.s0 + 0.7 + h(run.id, 6) * (len - 1.4); if (!run.holes.some(([p, q]) => at > p - 0.6 && at < q + 0.6)) plate(B, 'signs', run, at, 1.75, 0.9, 0.22, 0.008, signUV(h(run.id, 7) < 0.5 ? 14 : 15)); }
          // an airlock's walls: decon nozzles in two columns, a striped band
          if (run.cells.some(([c, r]) => cf.lock[r * map.cols + c])) for (const [c, r] of run.cells) {
            if (!cf.lock[r * map.cols + c]) continue;
            const al = run.along === 'x' ? c : r;
            for (const t of [0.6, 1.9]) for (const y of [0.5, 1.2, 1.9, 2.5]) { const p = onFace(run, al * C + t, y, 0.03); B.at('nozzle', p[0], p[2]).box(p[0], p[1], p[2], 0.08, 0.08, 0.06, { yaw }); }
            const p = onFace(run, al * C + C / 2, 2.82, 0.006); B.at('hazard', p[0], p[2]).box(p[0], p[1], p[2], C - 0.3, 0.12, 0.006, { yaw, m: 0.5 });
          }
          continue;
        }
        if (!rm) continue;
        const k = rm.kind;
        if (k === 'control' && len > 1.4) {
          // the wall of feeds
          for (let a = run.s0 + 0.15; a + 1.1 <= run.s1 - 0.1; a += 1.2) { plate(B, 'feeds', run, a + 0.55, 1.75, 1.1, 0.55, 0.03); const p = onFace(run, a + 0.55, 1.75, 0.015); B.at('frame', p[0], p[2]).box(p[0], p[1], p[2], 1.16, 0.61, 0.03, { yaw, col: [0.12, 0.12, 0.13] }); }
        } else if (k === 'lab' && len > 1.2) {
          // wall cupboards, a whiteboard
          if (h(run.id, 11) < 0.45) plate(B, 'board', run, mid, 1.6, 1.1, 0.68, 0.012);
          else for (const [a, b] of spans(run.s0 + 0.1, run.s1 - 0.1, run.holes, 0.6)) { const p = onFace(run, (a + b) / 2, 2.1, 0.17); B.at('paint', p[0], p[2]).box(p[0], p[1], p[2], b - a, 0.6, 0.32, { yaw, col: WH }); for (let t = a + 0.3; t < b; t += 0.6) { const q = onFace(run, t, 1.92, 0.335); B.at('frame', q[0], q[2]).box(q[0], q[1], q[2], 0.1, 0.02, 0.02, { yaw, col: [0.4, 0.42, 0.44] }); } }
        } else if (k === 'servers') {
          // patch panels and cable trays (the lights on them blink: fx)
          for (const [a, b] of spans(run.s0 + 0.1, run.s1 - 0.1, run.holes, 0.5)) { const p = onFace(run, (a + b) / 2, 2.55, 0.12); B.at('frame', p[0], p[2]).box(p[0], p[1], p[2], b - a, 0.02, 0.22, { yaw, col: [0.5, 0.52, 0.54] }); const q = onFace(run, (a + b) / 2, 2.25, 0.03); B.at('paint', q[0], q[2]).box(q[0], q[1], q[2], b - a, 0.3, 0.05, { yaw, col: [0.12, 0.13, 0.14] }); }
        } else if (k === 'security' && len > 1.0 && h(run.id, 12) < 0.5) {
          plate(B, 'feeds', run, mid, 1.7, 0.9, 0.45, 0.03);
        } else if (k === 'office' && len > 1.2 && h(run.id, 13) < 0.5) {
          plate(B, 'board', run, mid, 1.55, 1.0, 0.62, 0.012);
        }
      }
      // ---- the airlocks' door frames at both ends: white jambs with stripes, a lintel, the leaves folded into the jambs
      for (const lk of cf.locks) {
        const { c, r } = lk;
        for (const d of lk.ax === 0 ? [0, 2] : [1, 3]) {
          if (!M.wallAt(map, c, r, (d + 1) % 4) || !M.wallAt(map, c, r, (d + 3) % 4)) continue;
          const [dx, dz] = DIRS[d]; const px = -dz; const pz = dx; const yaw = d % 2 ? Math.PI / 2 : 0;
          const ex = M.center(c) + dx * (C / 2 - 0.2); const ez = M.center(r) + dz * (C / 2 - 0.2); const half = C / 2 - HW;
          for (const e of [-1, 1]) {
            const x = ex + px * e * (half - 0.13); const z = ez + pz * e * (half - 0.13);
            B.at('frame', x, z).box(x, 1.5, z, 0.26, 3.0, 0.36, { yaw, col: [0.84, 0.86, 0.86] });
            const fx = ex + px * e * (half - 0.265); const fz = ez + pz * e * (half - 0.265);
            B.at('hazard', fx, fz).box(fx, 1.2, fz, 0.01, 2.4, 0.3, { yaw, m: 0.5 });
          }
          B.at('frame', ex, ez).box(ex, 2.8, ez, half * 2, 0.4, 0.36, { yaw, col: [0.84, 0.86, 0.86] });
          B.at('frame', ex, ez).box(ex, 0.006, ez, half * 2 - 0.4, 0.012, 0.12, { yaw, col: [0.3, 0.3, 0.32] });
        }
        // the grate on its floor
        const x = M.center(c); const z = M.center(r); B.at('frame', x, z).box(x, 0.006, z, 1.4, 0.012, 1.4, { col: [0.45, 0.47, 0.5] });
        for (let t = -0.6; t <= 0.61; t += 0.15) B.at('paint', x, z).box(x + (lk.ax ? t : 0), 0.014, z + (lk.ax ? 0 : t), lk.ax ? 0.03 : 1.36, 0.004, lk.ax ? 1.36 : 0.03, { col: [0.18, 0.18, 0.2] });
      }
    },
  };
}

// ------------------------------------------------------------------ the effects
/** The lockdown (the server's clock: everyone sees the same): every 95 s, a 70% chance; 4.5 s of yellow, then 7 s of
 *  red, then the all-clear. Returns { phase: 'amber' | 'red', at, w, k } or null. */
const LOCK = { every: 95_000, chance: 0.7, amber: 4500, red: 7000 };
function lockdownAt(map, now) {
  const s = map.seed % 1000003; const len = LOCK.amber + LOCK.red;
  for (const w of [Math.floor(now / LOCK.every), Math.floor(now / LOCK.every) - 1]) {
    if (hash2(s, w, 601) > LOCK.chance) continue;
    const at = w * LOCK.every + 8000 + hash2(s, w, 602) * (LOCK.every - len - 16000);
    if (now >= at && now < at + len) return { phase: now < at + LOCK.amber ? 'amber' : 'red', at, w, t: now - at };
  }
  return null;
}
const PA = [
  'Containment check in the observation wing. Please remain where you are.',
  'Lockdown drill. The doors are cycling. This is only a drill.',
  'K-027 is humming above its usual pitch. Observation staff to the gallery, please.',
  'A brief power fluctuation. Containment is holding. Please stay calm.',
  'Will the owner of the mug in the cell block please collect it. It is full again.',
  'K-033 has moved. Nobody saw it move. Please keep looking at it.',
];
const PA_FUN = [
  'Snack break in the labs! The cube says hello.',
  'Disco drill! The lights are changing colour. Everybody dance.',
  'K-027 is humming its favourite song. Please hum along.',
  'Hide and seek in progress. Please giggle quietly.',
  'Free refills! The mug in the cell block is full of cocoa again.',
  'K-033 waved at someone. Please wave back.',
];

/**
 * The site's moving parts: the lockdowns (strip lights yellow then red, the light everywhere tinted with them, the PA's
 * chime and a line on screen, the cell doors shut, an all-clear); the decon mist puffing in the airlocks (a hiss); the
 * cell doors cycling; the cells' quiet strange things (a cube floating and turning, an orb humming and glowing, a fern
 * that moves when nobody's looking, a mug that drains and fills itself again, a clock running backwards, an armchair that
 * turns to face you when you look away); the server room's lights. Fun mode: pastel lockdowns, happier words.
 */
function siteFx(F) {
  const { T, map, U, root } = F; const cf = map.cf; if (!cf) return { update() {}, dispose() {} };
  const made = []; const add = (o) => { root.add(o); made.push(o); return o; };
  const lib = F.lib; const s = cf.cS; const cells = cellsOf(map);
  const m4 = new T.Matrix4(); const q = new T.Quaternion(); const v3 = new T.Vector3(); const v4 = new T.Vector3(); const sc = new T.Vector3(); const up = new T.Vector3(0, 1, 0);
  const zero = new T.Matrix4().makeScale(0, 0, 0); const colr = new T.Color(); const look = new T.Vector3();
  // (a cell's frame: x along the side, z out from the glass, y up; the group turned so its +z points out of the map)
  const [ox, oz] = DIRS[s]; const yawO = Math.atan2(ox, oz); const ax = [Math.cos(yawO), -Math.sin(yawO)];
  const edge = (along) => (s === 0 ? [along, 0] : s === 2 ? [along, map.D] : s === 1 ? [map.W, along] : [0, along]);
  const W2 = (cl, lx, y, lz) => { const mid = ((cl.a0 + cl.a1) / 2) * C; const e = edge(0); const o = s % 2 === 0 ? [mid, e[1]] : [e[0], mid]; return [o[0] + ax[0] * lx + ox * lz, y, o[1] + ax[1] * lx + oz * lz]; };
  // ---- 1. the cells' insides: one merged mesh (unlit: they're brightly lit), walls, floor, ceiling, back wall with
  // the doorway, a plinth, a camera
  const DEEP = 4.6; const HH = 3.0;
  const pos = []; const uvs = []; const idx = [];
  const Q = (a, b, c2, d, uv) => { const k = pos.length / 3; for (const p of [a, b, c2, d]) pos.push(p[0], p[1], p[2]); for (const t of uv) uvs.push(t[0], t[1]); idx.push(k, k + 1, k + 2, k, k + 2, k + 3); };
  const WALLUV = (u) => [[0, 0.5], [u, 0.5], [u, 1], [0, 1]]; const FLOORUV = (u, v) => [[0, 0], [0.5 * u, 0], [0.5 * u, 0.5 * v], [0, 0.5 * v]];
  const doorAt = [];
  for (const cl of cells) {
    const w = (cl.a1 - cl.a0) * C - 0.24; const x0 = -w / 2; const x1 = w / 2; const z0 = 0.17; const z1 = DEEP;
    const P = (x, y, z) => W2(cl, x, y, z);
    // (each faces into the cell: the winding doesn't matter, the material's double-sided)
    Q(P(x0, 0, z0), P(x1, 0, z0), P(x1, 0, z1), P(x0, 0, z1), FLOORUV(w / 2.5, DEEP / 2.5));
    Q(P(x0, HH, z0), P(x1, HH, z0), P(x1, HH, z1), P(x0, HH, z1), WALLUV(w / 2.5));
    Q(P(x0, 0, z0), P(x0, 0, z1), P(x0, HH, z1), P(x0, HH, z0), WALLUV(DEEP / 2.5));
    Q(P(x1, 0, z0), P(x1, 0, z1), P(x1, HH, z1), P(x1, HH, z0), WALLUV(DEEP / 2.5));
    // the back wall: panels either side of the doorway (1.2 × 2.2), the painted airlock in the doorway
    const dw = 0.6; const dh = 2.2;
    Q(P(x0, 0, z1), P(-dw, 0, z1), P(-dw, HH, z1), P(x0, HH, z1), WALLUV((x0 + w / 2 - dw + w / 2) / 2.5 + 0.01));
    Q(P(dw, 0, z1), P(x1, 0, z1), P(x1, HH, z1), P(dw, HH, z1), WALLUV((w / 2 - dw) / 2.5 + 0.01));
    Q(P(-dw, dh, z1), P(dw, dh, z1), P(dw, HH, z1), P(-dw, HH, z1), WALLUV(0.5));
    Q(P(-dw, 0, z1), P(dw, 0, z1), P(dw, dh, z1), P(-dw, dh, z1), [[0.5, 0], [1, 0], [1, 0.5], [0.5, 0.5]]);
    // a plinth (for the cube, the orb, the mug), a camera up in a corner
    if (cl.kind === 'cube' || cl.kind === 'orb' || cl.kind === 'mug') { const pz = DEEP * 0.52; const ph = cl.kind === 'mug' ? 1.1 : 0.45; const pw = cl.kind === 'mug' ? 0.35 * 1.6 : 0.35; void pw; for (const [a, b, c2, d] of [[[-0.35, 0, pz - 0.35], [0.35, 0, pz - 0.35], [0.35, ph, pz - 0.35], [-0.35, ph, pz - 0.35]], [[-0.35, 0, pz + 0.35], [-0.35, 0, pz - 0.35], [-0.35, ph, pz - 0.35], [-0.35, ph, pz + 0.35]], [[0.35, 0, pz - 0.35], [0.35, 0, pz + 0.35], [0.35, ph, pz + 0.35], [0.35, ph, pz - 0.35]], [[-0.35, ph, pz - 0.35], [0.35, ph, pz - 0.35], [0.35, ph, pz + 0.35], [-0.35, ph, pz + 0.35]]]) Q(P(...a), P(...b), P(...c2), P(...d), WALLUV(0.28)); }
    { const cx = x1 - 0.15; const cz = z0 + 0.2; Q(P(cx - 0.1, HH - 0.12, cz), P(cx + 0.1, HH - 0.12, cz), P(cx + 0.1, HH - 0.25, cz + 0.1), P(cx - 0.1, HH - 0.25, cz + 0.1), [[0.5, 0.95], [0.52, 0.95], [0.52, 0.97], [0.5, 0.97]]); }
    doorAt.push({ cl, at: P(0, dh / 2, z1 - 0.06) });
  }
  const cellGeo = new T.BufferGeometry(); cellGeo.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); cellGeo.setAttribute('uv', new T.Float32BufferAttribute(uvs, 2)); cellGeo.setIndex(idx); cellGeo.computeBoundingSphere();
  const cellM = new T.MeshBasicMaterial({ map: cellTex(lib), color: 0xffffff, side: T.DoubleSide, fog: true });
  add(new T.Mesh(cellGeo, cellM));
  // ---- 2. the cell doors: a leaf each (instanced), sliding sideways over the doorway; a status lamp over each window
  const leafG = new T.BoxGeometry(1.24, 2.24, 0.08); const leafM = new T.MeshBasicMaterial({ color: 0xb8c2c6, fog: true });
  const leaves = add(new T.InstancedMesh(leafG, leafM, Math.max(1, cells.length))); leaves.frustumCulled = false;
  const lampG = new T.BoxGeometry(0.24, 0.07, 0.05); const lampM = new T.MeshBasicMaterial({ color: 0xffffff, fog: true });
  const lamps = add(new T.InstancedMesh(lampG, lampM, Math.max(1, cells.length))); lamps.frustumCulled = false;
  cells.forEach((cl, j) => { const p = W2(cl, ((cl.a1 - cl.a0) * C) / 2 - 0.45, 2.69, -0.18); q.setFromAxisAngle(up, yawO); m4.compose(v3.set(p[0], p[1], p[2]), q, sc.set(1, 1, 1)); lamps.setMatrixAt(j, m4); lamps.setColorAt(j, colr.setRGB(0.2, 1, 0.4)); });
  const doorOpen = (cl, now, lock) => {
    if (lock && lock.phase === 'red') return 0;
    const S2 = map.seed % 1000003; const every = 38_000 + (cl.j % 3) * 7000; const w = Math.floor((now + cl.j * 9001) / every);
    if (hash2(S2, w, 650 + cl.j) > 0.55) return 0;
    const t = (now + cl.j * 9001) - (w * every + 3000 + hash2(S2, w, 660 + cl.j) * (every * 0.5)); const S = 1400; const O = 5000;
    if (t < 0 || t > S * 2 + O) return 0; if (t < S) return t / S; if (t < S + O) return 1; return 1 - (t - S - O) / S;
  };
  // ---- 3. the strange things
  const blob = blobTex(lib);
  const halos = F.sprites(blob, Math.max(1, cells.length * 2), { lit: false, blend: 'add' }); add(halos.mesh);
  const steam = F.sprites(blob, Math.max(1, cells.length * 6), { lit: false }); add(steam.mesh);
  const things = cells.map((cl) => {
    const g = add(new T.Group()); const base = W2(cl, 0, 0, DEEP * 0.52); g.position.set(base[0], 0, base[2]); g.rotation.y = yawO;
    if (cl.kind === 'mug') { g.scale.setScalar(1.6); g.position.y = -0.34; } // (the mug: big enough to see from the gallery, its top just under your eyes)
    const th = { cl, g, kind: cl.kind, base, seen: false, pose: 0, wait: 0 };
    if (cl.kind === 'cube') { const m = new T.Mesh(new T.BoxGeometry(0.8, 0.8, 0.8), new T.MeshBasicMaterial({ map: cubeTex(lib), fog: true })); g.add(m); th.m = m; } else if (cl.kind === 'orb') { const m = new T.Mesh(new T.SphereGeometry(0.38, 24, 16), new T.MeshBasicMaterial({ color: 0xfff2c8, fog: true })); g.add(m); th.m = m; } else if (cl.kind === 'mug') {
      const mat = new T.MeshBasicMaterial({ color: 0x2f7f8f, fog: true, side: T.DoubleSide }); const mug = new T.Mesh(new T.CylinderGeometry(0.075, 0.07, 0.17, 16, 1, true), mat); mug.position.y = 0.985; g.add(mug);
      const bot = new T.Mesh(new T.CircleGeometry(0.07, 16), mat); bot.rotation.x = -Math.PI / 2; bot.position.y = 0.902; g.add(bot);
      const handle = new T.Mesh(new T.TorusGeometry(0.045, 0.012, 6, 12, Math.PI), mat); handle.position.set(0.08, 0.985, 0); handle.rotation.z = -Math.PI / 2; g.add(handle);
      const tea = new T.Mesh(new T.CircleGeometry(0.068, 16), new T.MeshBasicMaterial({ color: 0x6b3d1e, fog: true })); tea.rotation.x = -Math.PI / 2; g.add(tea); th.tea = tea; th.teaM = tea.material;
    } else if (cl.kind === 'fern') {
      const pot = new T.Mesh(new T.CylinderGeometry(0.2, 0.15, 0.32, 14), new T.MeshBasicMaterial({ color: 0xb36a3e, fog: true })); pot.position.y = 0.16;
      const fern = new T.Group(); fern.add(pot); const leafMat = new T.MeshBasicMaterial({ color: 0x3f8f4a, fog: true, side: T.DoubleSide });
      for (let k = 0; k < 9; k++) { const lf = new T.Mesh(new T.PlaneGeometry(0.12, 0.7), leafMat); lf.geometry.translate(0, 0.35, 0); const a = (k / 9) * TAU; lf.position.set(Math.cos(a) * 0.05, 0.3, Math.sin(a) * 0.05); lf.rotation.set(Math.sin(a) * 0.55, a, Math.cos(a) * 0.55, 'YXZ'); fern.add(lf); }
      g.add(fern); th.m = fern; th.leafM = leafMat;
    } else if (cl.kind === 'clock') {
      const face = new T.Mesh(new T.CircleGeometry(0.55, 32), new T.MeshBasicMaterial({ map: clockTex(lib), fog: true })); face.position.set(0, 1.9, DEEP - 0.02 - DEEP * 0.52 + 0.0); face.rotation.y = Math.PI; g.add(face); face.position.x = -0.9;
      const handM = new T.MeshBasicMaterial({ color: 0x1a1a1a, fog: true }); const hands = [[0.04, 0.3], [0.025, 0.45]].map(([w, l]) => { const h = new T.Mesh(new T.PlaneGeometry(w, l), handM); h.geometry.translate(0, l / 2 - 0.03, 0); const p = new T.Group(); p.position.set(-0.9, 1.9, DEEP - 0.03 - DEEP * 0.52); p.rotation.y = Math.PI; p.add(h); g.add(p); return h; });
      th.hands = hands;
    } else if (cl.kind === 'chair') {
      const ch = new T.Group(); const cm = new T.MeshBasicMaterial({ color: 0x8a3a3a, fog: true }); const dm = new T.MeshBasicMaterial({ color: 0x5a2626, fog: true });
      const seat = new T.Mesh(new T.BoxGeometry(0.8, 0.22, 0.75), cm); seat.position.y = 0.42; const back = new T.Mesh(new T.BoxGeometry(0.8, 0.75, 0.18), cm); back.position.set(0, 0.85, -0.3);
      for (const e of [-1, 1]) { const arm = new T.Mesh(new T.BoxGeometry(0.14, 0.32, 0.72), dm); arm.position.set(e * 0.4, 0.62, 0); ch.add(arm); }
      const base2 = new T.Mesh(new T.BoxGeometry(0.76, 0.3, 0.7), dm); base2.position.y = 0.15; ch.add(seat, back, base2); g.add(ch); th.m = ch;
    }
    return th;
  });
  // the orb's hum (its own nodes: louder near it)
  let hum = null;
  const humNodes = () => {
    const A = F.audio; if (hum || !A || !A.ctx || !A.master) return hum;
    const c = A.ctx; const gn = c.createGain(); gn.gain.value = 0; const osc = [[174, 0.5], [261, 0.25], [349, 0.12]].map(([f, a]) => { const o = c.createOscillator(); o.type = 'sine'; o.frequency.value = f; const og = c.createGain(); og.gain.value = a; o.connect(og).connect(gn); o.start(); return o; });
    gn.connect(A.master); hum = { gn, osc }; return hum;
  };
  const orbs = things.filter((th) => th.kind === 'orb');
  // ---- 4. the lockdown strip lights: a bar high on a wall of every corridor and gallery cell
  const bars = [];
  eachCell(map, (c, r, i) => {
    if (cf.kind[i] !== cf.K.corr && cf.kind[i] !== cf.K.gal) return;
    for (let d = 0; d < 4; d++) {
      if (!M.wallAt(map, c, r, d) || M.edgeKind(map, c, r, d) !== M.KIND.wall || F.hash(c, r, d + 31) > 0.5) continue;
      const [dx, dz] = DIRS[d]; bars.push({ x: M.center(c) + dx * (C / 2 - HW - 0.03), z: M.center(r) + dz * (C / 2 - HW - 0.03), yaw: d % 2 ? Math.PI / 2 : 0, wall: [c, r, d] }); break;
    }
  });
  const barG = new T.BoxGeometry(0.9, 0.07, 0.05); const barM = new T.MeshBasicMaterial({ color: 0xffffff, fog: true });
  const barMesh = add(new T.InstancedMesh(barG, barM, Math.max(1, bars.length))); barMesh.frustumCulled = false;
  bars.forEach((b, i) => { q.setFromAxisAngle(up, b.yaw); m4.compose(v3.set(b.x, 2.72, b.z), q, sc.set(1, 1, 1)); barMesh.setMatrixAt(i, m4); barMesh.setColorAt(i, colr.setRGB(0.16, 0.17, 0.18)); });
  // ---- 5. decon mist: puffs from the nozzles of each airlock now and then
  const NP = 14; const mist = F.sprites(blob, Math.max(1, cf.locks.length * NP), { lit: true }); add(mist.mesh);
  const puffT = (lk, j, now) => { const S2 = map.seed % 1000003; const every = 9000 + (j % 4) * 1700; const w = Math.floor((now + j * 3331) / every); if (hash2(S2, w, 700 + j) > 0.75) return -1; const t0 = w * every + hash2(S2, w, 710 + j) * (every - 7000) - j * 3331; const t = now - t0; return t >= 0 && t < 6500 ? t : -1; };
  // ---- 6. the server rooms' lights: rows of small LEDs on the patch panels
  const leds = [];
  map.rooms.forEach((rm, k) => {
    if (rm.kind !== 'servers') return;
    for (let r = rm.r0; r < rm.r0 + rm.h; r++) for (let c = rm.c0; c < rm.c0 + rm.w; c++) for (let d = 0; d < 4; d++) {
      if (!M.wallAt(map, c, r, d) || M.edgeKind(map, c, r, d) !== M.KIND.wall) continue;
      const [dx, dz] = DIRS[d]; const pax = -dz; const paz = dx;
      for (let j = 0; j < 10; j++) { const al = -1.0 + j * 0.22; leds.push({ x: M.center(c) + dx * (C / 2 - HW - 0.058) + pax * al, y: 2.2 + (j % 3) * 0.08, z: M.center(r) + dz * (C / 2 - HW - 0.058) + paz * al, k: F.hash(c * 11 + j, r, d + k), wall: [c, r, d] }); }
    }
  });
  const ledG = new T.SphereGeometry(0.014, 6, 4); const ledM = new T.MeshBasicMaterial({ color: 0xffffff, fog: true });
  const ledMesh = add(new T.InstancedMesh(ledG, ledM, Math.max(1, leds.length))); ledMesh.frustumCulled = false;
  leds.forEach((l, i) => { m4.makeTranslation(l.x, l.y, l.z); ledMesh.setMatrixAt(i, m4); ledMesh.setColorAt(i, colr.setRGB(0.2, 1, 0.6)); });
  // ---- the state between frames
  let t2 = 0; let tinted = false; let saidW = -1; let clearW = -1; let lastAlarm = 0; const lastW = new Map(); let tickAt = 0;
  const camDist = (x, z) => { const cam = F.camera(); return cam ? Math.hypot(x - cam.position.x, z - cam.position.z) : Infinity; };
  return {
    update(dt, now) {
      const fun = F.fun(); const cam = F.camera(); const t = now / 1000; const A = F.audio && F.audio.ctx ? F.audio : null;
      t2 += dt; if (t2 > 1) { t2 = 0; bars.forEach((b) => { b.ok = M.wallAt(map, b.wall[0], b.wall[1], b.wall[2]); }); leds.forEach((l) => { l.ok = M.wallAt(map, l.wall[0], l.wall[1], l.wall[2]); }); }
      // ---- the lockdown
      const lock = lockdownAt(map, now);
      if (lock && lock.w !== saidW && lock.t < 3000) {
        saidW = lock.w; const k = Math.floor(hash2(map.seed % 1000003, lock.w, 603) * PA.length);
        F.say(`📢 ${fun ? PA_FUN[k] : PA[k]}`, 4800);
        if (A) [659, 523, 784].forEach((f, j) => A.tone({ type: 'sine', freq: f, gain: 0.05, dur: 0.9, delay: j * 0.38 }));
      }
      if (!lock && saidW >= 0 && clearW !== saidW) {
        clearW = saidW; F.say(fun ? '📢 All done! Thanks for playing along.' : '📢 All clear. Thank you for your patience.', 3000);
        if (A) [523, 659].forEach((f, j) => A.tone({ type: 'sine', freq: f, gain: 0.04, dur: 0.8, delay: j * 0.35 }));
      }
      const amber = lock && lock.phase === 'amber'; const red = lock && lock.phase === 'red';
      const flash = amber ? (Math.floor(t * 4) % 2 ? 1 : 0.15) : red ? 0.55 + 0.45 * Math.sin(t * 6) : 0;
      if (lock) {
        const mul = F.tint(); tinted = true;
        if (mul) {
          const tg = fun ? (amber ? [1.15, 1.08, 0.8] : [1.12, 0.8, 1.1]) : amber ? [1.3, 0.98, 0.42] : [1.3, 0.34, 0.3];
          const k = amber ? 0.7 + 0.3 * flash : 0.55 + 0.45 * flash;
          const r = 1 + (tg[0] - 1) * k; const g = 1 + (tg[1] - 1) * k; const b = 1 + (tg[2] - 1) * k;
          for (let i = 0; i < mul.length; i += 3) { mul[i] = r; mul[i + 1] = g; mul[i + 2] = b; }
        }
        if (red && A && t - lastAlarm > 1.6) { lastAlarm = t; if (fun) A.tone({ type: 'sine', freq: 880, gain: 0.02, dur: 0.3 }); else { A.tone({ type: 'triangle', freq: 622, gain: 0.025, dur: 0.6 }); A.tone({ type: 'triangle', freq: 466, gain: 0.025, dur: 0.6, delay: 0.7 }); } }
      } else if (tinted) { tinted = false; F.untint(); }
      for (let i = 0; i < bars.length; i++) {
        if (bars[i].ok === false) { barMesh.setColorAt(i, colr.setRGB(0, 0, 0)); continue; }
        if (!lock) colr.setRGB(0.16, 0.17, 0.18); else if (fun) colr.setHSL((t * 0.3 + i * 0.07) % 1, 0.7, 0.4 + 0.3 * flash); else if (amber) colr.setRGB(1.6 * flash, 1.05 * flash, 0.1 * flash); else colr.setRGB(1.8 * flash, 0.12 * flash, 0.08 * flash);
        barMesh.setColorAt(i, colr);
      }
      if (barMesh.instanceColor) barMesh.instanceColor.needsUpdate = true;
      cellM.color.setRGB(...(red ? (fun ? [1, 0.82, 0.95] : [1, 0.55, 0.52]) : amber ? (fun ? [1, 0.97, 0.85] : [1, 0.92, 0.75]) : fun ? [0.98, 0.95, 1] : [1, 1, 1]));
      // ---- the cell doors and the status lamps
      cells.forEach((cl, j) => {
        const o = doorOpen(cl, now, lock); const d = doorAt[j];
        const slide = 1.28 * Math.min(1, o); q.setFromAxisAngle(up, yawO);
        m4.compose(v3.set(d.at[0] + ax[0] * slide, d.at[1] + 0.02, d.at[2] + ax[1] * slide), q, sc.set(1, 1, 1)); leaves.setMatrixAt(j, m4);
        if (lock) colr.setRGB(...(red ? [1.6, 0.1, 0.06] : [1.6, 1.0, 0.1])); else if (o > 0) colr.setRGB(1.6, 1.0, 0.1); else colr.setRGB(0.2, 1.4, 0.45);
        if (fun) colr.setHSL((t * 0.2 + j * 0.15) % 1, 0.7, 0.65);
        lamps.setColorAt(j, colr);
        // a soft hiss as one starts to move, if you're near
        const w = o > 0 ? 1 : 0; if (lastW.get(j) !== w) { lastW.set(j, w); if (A && w && camDist(d.at[0], d.at[2]) < 14) A.noise({ buf: 'white', type: 'highpass', freq: 2500, gain: 0.05, dur: 0.6, pos: d.at, ref: 4, muffle: 0.3 }); }
      });
      leaves.instanceMatrix.needsUpdate = true; if (lamps.instanceColor) lamps.instanceColor.needsUpdate = true;
      // ---- the strange things
      if (cam) cam.getWorldDirection(look);
      const seenNow = (th, ang = 0.75) => { if (!cam) return false; v4.set(th.base[0] - cam.position.x, 1 - cam.position.y, th.base[2] - cam.position.z); const L = v4.length(); if (L > 32) return false; return v4.dot(look) / L > Math.cos(ang); };
      let hi = 0; let si = 0; let orbNear = Infinity;
      for (const th of things) {
        const k = th.kind;
        if (k === 'cube') {
          th.m.position.y = 1.35 + Math.sin(t * 0.9 + th.cl.j) * 0.1; th.m.rotation.set(t * 0.31, t * 0.47, t * 0.13);
          th.m.material.color.setRGB(...(fun ? [0.8 + 0.2 * Math.sin(t), 0.8 + 0.2 * Math.sin(t + 2), 0.8 + 0.2 * Math.sin(t + 4)] : [1, 1, 1]));
        } else if (k === 'orb') {
          const p = 0.75 + 0.25 * Math.sin(t * 2.3 + th.cl.j); const y = 1.05 + Math.sin(t * 0.6) * 0.04; th.m.position.y = y;
          if (fun) colr.setHSL((t * 0.08) % 1, 0.7, 0.75); else colr.setRGB(1, 0.78 + 0.12 * p, 0.35 + 0.25 * p);
          th.m.material.color.copy(colr);
          halos.set(hi++, th.base[0], y, th.base[2], 1.9 + p * 0.8, 0.85 * p, colr.r, colr.g * 0.9, colr.b * 0.7, 0);
          orbNear = Math.min(orbNear, camDist(th.base[0], th.base[2]));
        } else if (k === 'mug') {
          // drains slowly (nobody's drinking it), then fills right back up
          const cyc = 26; const u = ((t + th.cl.j * 7) % cyc) / cyc; const lvl = u < 0.93 ? 1 - u / 0.93 * 0.85 : 0.15 + ((u - 0.93) / 0.07) * 0.85;
          th.tea.position.y = 0.905 + lvl * 0.15; th.teaM.color.setHex(fun ? 0x8a5a3a : 0x6b3d1e);
          if (u >= 0.93 && th.fill !== Math.floor((t + th.cl.j * 7) / cyc)) { th.fill = Math.floor((t + th.cl.j * 7) / cyc); if (A && camDist(th.base[0], th.base[2]) < 12) for (let j = 0; j < 4; j++) A.noise({ buf: 'pink', type: 'bandpass', freq: 500 + j * 120, Q: 4, gain: 0.05, dur: 0.12, delay: j * 0.14, pos: [th.base[0], 1, th.base[2]], ref: 3, muffle: 0.35 }); }
          for (let j = 0; j < 6; j++) { const a = ((t * 0.35 + j / 6) % 1); steam.set(si++, th.base[0] + Math.sin(t + j * 2) * 0.06, 1.42 + a * 0.6, th.base[2] + Math.cos(t * 0.8 + j) * 0.06, 0.07 + a * 0.12, (1 - a) * 0.12 * lvl, 1, 1, 1); }
        } else if (k === 'fern') {
          // it moves only when nobody's looking (in this browser: each of you has your own eyes on it)
          const seen = seenNow(th); th.wait -= dt;
          if (!seen && th.wait <= 0) { th.pose = (th.pose + 1 + Math.floor(Math.random() * 3)) % 5; th.wait = 2 + Math.random() * 4; const ang = th.pose * 1.3; th.m.position.set(Math.sin(ang) * 0.9, 0, (Math.cos(ang) - 0.2) * 0.8); th.m.rotation.set(Math.sin(th.pose * 2.1) * 0.18, th.pose * 1.7, Math.cos(th.pose * 1.3) * 0.15); }
          if (fun) { th.m.position.y = Math.abs(Math.sin(t * 3)) * 0.05; th.leafM.color.setHex(0x6fcf7a); } else { th.m.position.y = 0; th.leafM.color.setHex(0x3f8f4a); }
        } else if (k === 'clock') {
          th.hands[0].parent.rotation.z = (t / 43200) * TAU; th.hands[1].parent.rotation.z = (Math.floor(t) / 60) * TAU; // (the face is turned round: these run backwards)
          if (A && Math.floor(t) !== tickAt && camDist(th.base[0], th.base[2]) < 7) { tickAt = Math.floor(t); A.noise({ buf: 'white', type: 'bandpass', freq: Math.floor(t) % 2 ? 3200 : 2600, Q: 8, gain: 0.06, dur: 0.02, pos: [th.base[0], 1.9, th.base[2]], ref: 2, muffle: 0.3 }); }
        } else if (k === 'chair') {
          // it turns to face you whenever you look away
          const seen = seenNow(th, 0.9);
          if (!seen && cam) { const lx = cam.position.x - th.base[0]; const lz = cam.position.z - th.base[2]; th.m.rotation.y = Math.atan2(lx, lz) - yawO + (fun ? Math.sin(t * 2) * 0.3 : 0); }
        }
      }
      for (; hi < cells.length * 2; hi++) halos.hide(hi);
      for (; si < cells.length * 6; si++) steam.hide(si);
      halos.flush(); steam.flush();
      const H = humNodes();
      if (H) { const c = F.audio.ctx; H.gn.gain.setTargetAtTime((fun ? 0.5 : 1) * 0.045 * clamp(1 - (orbNear - 1.5) / 11, 0, 1) ** 1.4, c.currentTime, 0.3); H.osc.forEach((o, k) => o.frequency.setTargetAtTime((fun ? [262, 330, 392] : [174, 261, 349])[k] * (1 + 0.004 * Math.sin(t * 0.7 + k)), c.currentTime, 0.4)); }
      // ---- decon mist
      let mi = 0;
      cf.locks.forEach((lk, j) => {
        const tt = puffT(lk, j, now); const cx = M.center(lk.c); const cz = M.center(lk.r);
        if (tt < 0) { for (let k = 0; k < NP; k++) mist.hide(mi++); lk.hiss = false; return; }
        if (!lk.hiss) { lk.hiss = true; if (A && camDist(cx, cz) < 18) A.noise({ buf: 'white', type: 'highpass', freq: 1800, gain: fun ? 0.04 : 0.09, dur: 1.8, attack: 0.1, pos: [cx, 1.4, cz], ref: 4, muffle: F.muffle([cx, 1.4, cz]) }); }
        const sx = lk.ax ? 0 : 1; const sz = lk.ax ? 1 : 0; // (across the airlock, wall to wall)
        for (let k = 0; k < NP; k++) {
          const e = k % 2 ? 1 : -1; const born = (k >> 1) * 220; const a = (tt - born) / 4800;
          if (a < 0 || a > 1) { mist.hide(mi++); continue; }
          const reach = 1.05 - Math.min(1, a * 2.2) * 0.9; const y = 0.5 + ((k >> 1) % 4) * 0.62 + a * 0.3;
          const along = (((k * 0.37) % 1) - 0.5) * 1.4;
          if (fun) colr.setHSL((k * 0.13 + t * 0.1) % 1, 0.6, 0.85); else colr.setRGB(0.92, 0.96, 1);
          mist.set(mi++, cx + sx * e * reach + sz * along, y, cz + sz * e * reach + sx * along, 0.5 + a * 1.4, (a < 0.15 ? a / 0.15 : 1 - (a - 0.15) / 0.85) * 0.42, colr.r, colr.g, colr.b, k + a);
        }
      });
      mist.flush();
      // ---- the server lights
      for (let i = 0; i < leds.length; i++) {
        const l = leds[i]; if (l.ok === false) { ledMesh.setMatrixAt(i, zero); continue; }
        const on = l.k < 0.35 ? 1 : Math.sin(t * (2 + l.k * 9) + l.k * 50) > 0.1 ? 1 : 0.1;
        const pal = fun ? [[1, 0.6, 0.9], [0.6, 1, 0.9], [1, 0.95, 0.6]] : [[0.2, 1, 0.5], [0.2, 0.7, 1], [1, 0.65, 0.15]];
        const cc = pal[Math.floor(l.k * 2.99)]; ledMesh.setColorAt(i, colr.setRGB(cc[0] * on * 1.8, cc[1] * on * 1.8, cc[2] * on * 1.8));
      }
      if (ledMesh.instanceColor) ledMesh.instanceColor.needsUpdate = true; ledMesh.instanceMatrix.needsUpdate = true;
    },
    dispose() {
      if (tinted) F.untint();
      for (const o of made) { root.remove(o); o.traverse((m) => { if (m.geometry) m.geometry.dispose(); }); }
      if (hum) { try { hum.osc.forEach((o) => o.stop()); hum.gn.disconnect(); } catch { /* (gone) */ } hum = null; }
    },
  };
}

// ------------------------------------------------------------------ the textures
/** Clean white wall panels: a seam every 1.25 m, a chair-rail line at 1.2 m, a grey skirting, hardly any grime. */
function panelWall(P) {
  return (s) => {
    const { S } = s; const pw = S / 2.4; const upper = P.hex('#e3e7e7'); const lower = P.hex('#d0d6d7'); const skirt = P.hex('#7d878b');
    return s.each((x, y, u, v, i) => {
      const hgt = (1 - v) * 3; const n1 = P.fbm(u, v, 3, s.seed + 1, 4); const n2 = P.fbm(u, v, 40, s.seed + 2, 2);
      const seam = P.mod(x, pw) < 2; const rail = Math.abs(hgt - 1.2) < 0.012;
      let c = hgt < 0.12 ? skirt : hgt < 1.2 ? lower : upper;
      let k = 0.97 + (n2 - 0.5) * 0.04 - P.smooth(0.6, 0, hgt) * 0.06 * n1;
      if (seam && hgt >= 0.12) k *= 0.8; if (rail) { c = P.hex('#a8b1b4'); }
      s.set(i, c[0] * k, c[1] * k, c[2] * k);
      s.hgt[i] = seam || rail ? 0.2 : 0.7 + n2 * 0.05;
      s.rgh[i] = hgt < 0.12 ? 0.5 : 0.35 + n2 * 0.1;
    });
  };
}
/** A pale grey sealed vinyl floor: big tiles, faint speckle, a sheen. */
function vinylFloor(P) {
  return (s) => {
    const { S } = s; const base = P.hex('#b4bcbf'); const t = S / 4;
    return s.each((x, y, u, v, i) => {
      const n1 = P.fbm(u, v, 4, s.seed + 1, 4); const sp = P.hashi(x, y, s.seed) > 0.96 ? 0.9 : 1; const joint = P.mod(x, t) < 1.5 || P.mod(y, t) < 1.5;
      const k = (0.93 + n1 * 0.08) * sp * (joint ? 0.82 : 1);
      s.set(i, base[0] * k, base[1] * k, base[2] * k * 1.02);
      s.hgt[i] = joint ? 0.3 : 0.7; s.rgh[i] = 0.28 + n1 * 0.12;
    });
  };
}
/** White ceiling tiles on a grid. */
function tileCeiling(P) {
  return (s) => {
    const { S } = s; const t = S / 4; const c = P.hex('#dfe2e1');
    return s.each((x, y, u, v, i) => {
      const grid = P.mod(x, t) < 3 || P.mod(y, t) < 3; const pin = P.hashi(x >> 1, y >> 1, s.seed) > 0.985 ? 0.86 : 1; const n = P.fbm(u, v, 6, s.seed + 3, 3);
      const k = grid ? 0.7 : (0.95 + n * 0.05) * pin;
      s.set(i, c[0] * k, c[1] * k, c[2] * k); s.hgt[i] = grid ? 0.2 : 0.6; s.rgh[i] = 0.9;
    });
  };
}

// ------------------------------------------------------------------ the map
export default {
  id: 'containment',
  info: {
    id: 'containment', num: 'K3', name: 'The Larkmoor Annex', icon: '🧪', color: '#5fb8c4',
    text: 'A research site nobody is meant to know about. Clean white corridors, each with its coloured guide stripe, lead past airlocks and decontamination chambers, research labs, a humming server room, security checkpoints with turnstiles and a control room that watches every camera. Along the observation gallery, behind thick glass, the cells keep their strange, quiet things: a cube that floats and turns, a light that hums, a fern that moves when nobody is looking, a mug that is always full. Now and then the lockdown lights turn yellow, then red.',
    him: 'A clean white site: bright corridors with stripes to follow, airlocks, labs with one way in, and checkpoints with turnstiles to slow them. When the lockdown turns everything red, they\'ll be watching the lights, and the PA covers your steps.',
    lore: 'The sign by the lift says LARKMOOR ANNEX, AUTHORISED STAFF ONLY. The corridors are spotless, and the coloured stripes on the walls still lead somewhere. Behind the gallery glass a cube turns slowly in the air. A light hums to itself. A fern in a pot is facing a different way every time you look back. In one cell there is a mug of tea, steaming, and nobody to drink it. The PA chimes: please remain where you are. Something new has been brought in, and it isn\'t in a cell.',
    loreHim: 'The Annex: long white corridors, rooms with one door, airlocks and turnstiles to slow them down. When the lockdown lights go red, they\'ll look at the lights. The things in the cells don\'t mind you. They\'ve seen stranger.',
    announce: '🧪 Level K3. The Larkmoor Annex: white corridors, labs, airlocks, and strange things behind the glass. When the lights turn red, stay where you are.',
    // (a first guess between the Electrical Station's and the Lobby's: long bright corridors; tuned with the sims:
    // RFV-HANDOFF.md)
    rules: { squeeze: 1.0, hear: 1.05, sight: 0.95, heal: 1.15, reset: 1.05, think: 200, hearBreaker: 8, beam: true },
  },
  layout: siteLayout,
  props: (K) => siteProps(K),
  objects: {
    kinds: { stool: 1.2, samplecrate: 1.2, clipboard: 0.7, chemdrum: 0.8, cart: 0.7, monitor: 0.8, biobin: 1, cone: 0.6, box: 0.8, chair: 0.8, tub: 0.6 },
    per: 0.4, own: OWN,
    // (the furniture: consoles, lab benches, fume hoods, fridges, server racks, turnstiles, desks, cabinets, shelving)
    place: (map, rnd) => furnish(map, rnd),
    ok: (map, o, rc) => !keepClear(map, rc),
  },
  fx: { build: (F) => siteFx(F) },
  // its look: white panels, pale vinyl, ceiling tiles and troffers (cold white), the blue night lights, the server room's teal
  theme: {
    base: [1, 1, 1], palette: [[0.92, 0.97, 1.0], [0.5, 0.68, 1.0], [0.45, 1.0, 0.85]],
    tints: [[1, 1, 1], [0.97, 1.0, 1.03], [0.9, 0.92, 0.92]],
    floorShade: 0.2, baseboard: { color: 0x6a7478, h: 0.12 }, pillars: 'wall', fixture: 'panel', roll: 0.4,
    fog: { color: [0.07, 0.08, 0.086], density: 0.042, dark: 0.022 }, mist: [0.3, 0.32, 0.34],
    step: 'concrete', hum: 0.7, far: 56,
    loading: ['Mopping the corridors…', 'Painting the guide stripes…', 'Polishing the glass…', 'Topping up the mug…', 'Turning the fern round…', 'Calibrating the cube…', 'Booting the servers…', 'Testing the PA…'],
  },
  textures: (P) => ({
    wall: { size: 1024, paint: panelWall(P), m: 3.0, mv: 3.0, normal: 1.2 },
    floor: { size: 1024, paint: vinylFloor(P), m: 2.4, normal: 0.8 },
    ceiling: { size: 512, paint: tileCeiling(P), m: 2.4, normal: 1.0 },
  }),
  // its sound: the air handling's steady hiss, a soft electronic hum; now and then a door sighing open far off, a cart's
  // wheels, a printer, a single distant chime
  sound: {
    bed(A, k) {
      const { c, g, lfo } = k;
      const n = k.loop(k.pink); const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 1400; f.Q.value = 0.4; const amp = g(0.32); lfo(0.04, 0.05, amp.gain); n.connect(f).connect(amp).connect(k.out);
      for (const [fr, a] of [[120, 0.05], [240, 0.025], [3800, 0.004]]) { const o = c.createOscillator(); o.type = 'sine'; o.frequency.value = fr; o.start(); o.connect(g(a)).connect(k.out); }
      const b = k.loop(k.brown); const bf = c.createBiquadFilter(); bf.type = 'lowpass'; bf.frequency.value = 120; b.connect(bf).connect(g(0.35)).connect(k.out);
      return 0.45;
    },
    tick(A, dt) {
      if (!A.ctx) return;
      const now = A.ctx.currentTime; if (now < (A.cfAt || 0)) return;
      A.cfAt = now + 9 + Math.random() * 14;
      const L = A.listener; const at = L ? [L[0] + (Math.random() - 0.5) * 40, 1.6, L[2] + (Math.random() - 0.5) * 40] : null;
      const r = Math.random(); const fun = A.funOn;
      if (r < 0.32) A.noise({ buf: 'white', type: 'highpass', freq: 1500, gain: 0.08, dur: 0.9, attack: 0.15, pos: at, ref: 8, muffle: 0.5 }); // (a door sighing open)
      else if (r < 0.52) { for (let k = 0; k < 8; k++) A.noise({ buf: 'pink', type: 'bandpass', freq: 900, Q: 5, gain: 0.04, dur: 0.06, delay: k * 0.18, pos: at, ref: 6, muffle: 0.5 }); } // (a cart's wheels)
      else if (r < 0.7) { for (let k = 0; k < 5; k++) A.tone({ type: 'square', freq: 1200 + (k % 2) * 300, gain: 0.006, dur: 0.12, delay: k * 0.15, pos: at, ref: 6, muffle: 0.5 }); } // (a printer)
      else A.tone({ type: 'sine', freq: fun ? 1047 : 880, gain: 0.025, dur: 1.4, pos: at, ref: 14, muffle: 0.4 }); // (a chime, far off)
      void dt;
    },
  },
};
