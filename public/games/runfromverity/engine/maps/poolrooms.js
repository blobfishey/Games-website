// Run from Verity — the map: Level 37, the Poolrooms. Its text and rules (info), how it's laid out (layout), what's in it
// besides its walls (props: decorations; objects: the furniture and the things lying about that hiders can pick up, put
// down, throw and break), what moves (fx), and its own look and sound (theme, textures, sound). Registered in
// ./index.js; handoff/RFV-MAPS.md is the checklist.
//
// From the Backrooms wiki's Level 37 (the Poolrooms, "Sublimity"): endless rooms and corridors of white tile, half
// under warm, still water that ripples all the same; the light falls unevenly, and some steps lead straight down into
// deep water. Nobody lives here. Laid out as rooms off tiled corridors (a partition: the corridors are the cuts):
//   pool halls     a pool in the middle of a tiled deck: a shallow end you can wade, and a deep end you can't go into
//                  (map.deep: see-through, out of everyone's way: maze.js deepAt), steps and ladders down into it,
//                  pillars round it, a lifeguard chair and loungers on the deck
//   wading rooms   flooded wall to wall, knee-deep, pillars in rows
//   the slide      a slide coming out of a hole high in the wall, down into its own deep plunge pool
//   tiled rooms, the changing room, the plant room (dry: pumps, filters), tiled alcoves off the rooms
//   corridors      tiled, flooded in stretches, archways into the rooms, pool doors with porthole windows
// The shallow water is slower and louder for everyone, him too (layout.wade / wadeHim). It's brighter than the other
// levels, so it's tighter: rooms between corridors, pillars, corners (and his rules). Breakers go in the dry rooms; the
// elevator and the vault are at dry corridor ends.

import * as M from '../maze.js';
import { setWall, eachCell, vnoise, DIRS, allReached, connectAll, inside, hash2, limitRuns } from '../maze.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const TAU = Math.PI * 2;
const C = 2.5; // (M.CELL; not read from maze.js while this file loads)
const HW = 0.12;
const BACK = [0, -Math.PI / 2, Math.PI, Math.PI / 2]; // (an object's yaw with its back to wall d)
/** The water: its surface (m above the floor: knee-deep, as the figures stand on the floor), the deep end's bottom, the
 *  kerb round it. */
const WY = 0.24; const DEEP = -2.2; const KERB = 0.3;
const define = (map, k, v) => Object.defineProperty(map, k, { value: v, writable: true, configurable: true, enumerable: true });

// ------------------------------------------------------------------ the plan
/** What's in a cell: 0 dry, 1 shallow water (wade it), 2 deep (nobody goes in). */
const waterAt = (map, c, r) => (map.pr && inside(map, c, r) ? map.pr.water[r * map.cols + c] : 0);
const deepCell = (map, c, r) => inside(map, c, r) && Boolean(map.deep && map.deep[r * map.cols + c]);

/**
 * The plan (see the top of the file). Returns the rooms the hiders may start in.
 */
function buildPools(map, X) {
  const n = map.cols; const N = n * n; const { rnd, ri, ns } = X;
  const at = (c, r) => r * n + c;
  const K = { corr: 1, room: 2 };
  const pr = { K, kind: new Int8Array(N), roomAt: new Int16Array(N).fill(-1), cut: new Int16Array(N).fill(-1), water: new Uint8Array(N), alcove: new Uint8Array(N), pools: [], slides: [], steps: [] };
  define(map, 'pr', pr);
  map.deep = new Uint8Array(N);
  // ---- 1. blocks between tiled corridors
  const leaves = []; let cuts = 0;
  const go = (a0, b0, w, h, d) => {
    const vert = w > h * 1.2 ? true : h > w * 1.2 ? false : rnd() < 0.5;
    const L = vert ? w : h;
    if (L < 5 || (w * h <= 12 && d >= 1) || (w * h <= 20 && d >= 2 && rnd() < 0.55)) { leaves.push({ c0: a0, r0: b0, w, h }); return; }
    const p = clamp(Math.round(2 + (L - 5) * (0.3 + rnd() * 0.4)), 2, L - 3); const id = cuts++;
    if (vert) { for (let r = b0; r < b0 + h; r++) { pr.kind[at(a0 + p, r)] = K.corr; pr.cut[at(a0 + p, r)] = id; } go(a0, b0, p, h, d + 1); go(a0 + p + 1, b0, w - p - 1, h, d + 1); } else { for (let c = a0; c < a0 + w; c++) { pr.kind[at(c, b0 + p)] = K.corr; pr.cut[at(c, b0 + p)] = id; } go(a0, b0, w, p, d + 1); go(a0, b0 + p + 1, w, h - p - 1, d + 1); }
  };
  go(0, 0, n, n, 0);
  eachCell(map, (c, r, i) => {
    if (pr.kind[i] !== K.corr) return;
    for (const d of [1, 2]) { const c2 = c + DIRS[d][0]; const r2 = r + DIRS[d][1]; if (inside(map, c2, r2) && pr.kind[at(c2, r2)] === K.corr) setWall(map, c, r, d, 0); }
  });
  // ---- 2. what each block is: the pool halls (the biggest), the slide, the plant room, the changing room; the rest
  // wading rooms and tiled rooms
  const order = leaves.slice().sort((a, b) => b.w * b.h - a.w * a.h);
  const kinds = new Map();
  const fits = (l, a, b) => Math.min(l.w, l.h) >= a && Math.max(l.w, l.h) >= b;
  const nPools = n <= 14 ? 1 : n <= 18 ? 2 : 3;
  for (const l of order) if ([...kinds.values()].filter((k) => k === 'pool').length < nPools && fits(l, 3, 3)) kinds.set(l, 'pool');
  for (const [k, a, b, near] of [['slide', 2, 3, 6], ['plant', 2, 2, 4], ['changing', 2, 2, 6]]) {
    const free = order.filter((x) => !kinds.has(x) && fits(x, a, b)).sort((x, y) => Math.abs(x.w * x.h - near) - Math.abs(y.w * y.h - near));
    if (free.length) kinds.set(free[0], k);
  }
  for (const l of order) if (!kinds.has(l)) kinds.set(l, rnd() < 0.55 ? 'wade' : 'tiled');
  for (const l of leaves) {
    M.carveRoom(map, l.c0, l.r0, l.w, l.h);
    const k = map.rooms.length; const kind = kinds.get(l);
    map.rooms.push({ c0: l.c0, r0: l.r0, w: l.w, h: l.h, hall: kind === 'pool', kind, doors: [] });
    for (let r = l.r0; r < l.r0 + l.h; r++) for (let c = l.c0; c < l.c0 + l.w; c++) { pr.kind[at(c, r)] = K.room; pr.roomAt[at(c, r)] = k; }
  }
  // ---- 3. the water in them
  for (const rm of map.rooms) {
    const cellsOf = []; for (let r = rm.r0; r < rm.r0 + rm.h; r++) for (let c = rm.c0; c < rm.c0 + rm.w; c++) cellsOf.push([c, r]);
    if (rm.kind === 'wade') for (const [c, r] of cellsOf) pr.water[at(c, r)] = 1;
    if (rm.kind === 'pool') {
      // the pool in the middle, the deck round it: at most two cells across (and four long), a shallow end, the rest deep
      const iw = rm.w - 2; const ih = rm.h - 2; const alongX = iw >= ih;
      const pw = alongX ? Math.min(iw, 4) : Math.min(iw, 2); const ph = alongX ? Math.min(ih, 2) : Math.min(ih, 4);
      const pc0 = rm.c0 + 1 + Math.floor((iw - pw) / 2); const pr0 = rm.r0 + 1 + Math.floor((ih - ph) / 2);
      const long = alongX ? pw : ph; const shallowFirst = rnd() < 0.5;
      const pool = { c0: pc0, r0: pr0, w: pw, h: ph, alongX };
      for (let r = pr0; r < pr0 + ph; r++) for (let c = pc0; c < pc0 + pw; c++) {
        const k = alongX ? c - pc0 : r - pr0; const shallow = long >= 2 && (shallowFirst ? k === 0 : k === long - 1);
        pr.water[at(c, r)] = shallow ? 1 : 2; if (!shallow) map.deep[at(c, r)] = 2;
      }
      pr.pools.push(pool); rm.pool = pool;
    }
    if (rm.kind === 'slide') {
      // a plunge pool two cells long down one long wall, at one end of it; the slide comes out of the end wall over it
      const alongX = rm.w >= rm.h; const side = alongX ? (rnd() < 0.5 ? 0 : 2) : (rnd() < 0.5 ? 1 : 3); const end = alongX ? (rnd() < 0.5 ? 1 : 3) : (rnd() < 0.5 ? 0 : 2);
      const sc = side === 1 ? rm.c0 + rm.w - 1 : side === 3 ? rm.c0 : null; const sr = side === 2 ? rm.r0 + rm.h - 1 : side === 0 ? rm.r0 : null;
      const ec = end === 1 ? rm.c0 + rm.w - 1 : rm.c0; const er = end === 2 ? rm.r0 + rm.h - 1 : rm.r0;
      const A = alongX ? [ec, sr] : [sc, er]; const step = DIRS[(end + 2) % 4]; const B = [A[0] + step[0], A[1] + step[1]];
      for (const [c, r] of [A, B]) { pr.water[at(c, r)] = 2; map.deep[at(c, r)] = 2; }
      // (the cells beside it a splash pool you can wade)
      for (const [c, r] of [A, B]) { const o = DIRS[(side + 2) % 4]; const c2 = c + o[0]; const r2 = r + o[1]; if (inside(map, c2, r2) && pr.roomAt[at(c2, r2)] === map.rooms.indexOf(rm)) pr.water[at(c2, r2)] = 1; }
      const sl = { a: A, b: B, end, side }; pr.slides.push(sl); rm.slide = sl;
    }
  }
  // ---- 4. doors onto the corridors (never into deep water), spread out; and a few between rooms, for loops
  const open = (c, r) => !map.deep[at(c, r)];
  // (a corridor's end is kept a dead end: somewhere for the elevator and the vault)
  const corrEnd = (c, r) => [0, 1, 2, 3].filter((d) => inside(map, c + DIRS[d][0], r + DIRS[d][1]) && pr.kind[at(c + DIRS[d][0], r + DIRS[d][1])] === K.corr).length === 1;
  map.rooms.forEach((rm, k) => {
    let rim = [];
    for (let r = rm.r0; r < rm.r0 + rm.h; r++) for (let c = rm.c0; c < rm.c0 + rm.w; c++) for (let d = 0; d < 4; d++) {
      const c2 = c + DIRS[d][0]; const r2 = r + DIRS[d][1];
      if (!inside(map, c2, r2) || pr.roomAt[at(c2, r2)] === k || !open(c, r)) continue;
      if (pr.kind[at(c2, r2)] === K.corr) rim.push({ c, r, d, end: corrEnd(c2, r2) });
    }
    if (rim.some((e) => !e.end)) rim = rim.filter((e) => !e.end);
    const want = rm.kind === 'pool' ? 2 + (rm.w * rm.h >= 20 ? 1 : 0) : rm.w * rm.h >= 9 ? 2 : 1;
    const picked = [];
    for (let t = 0; t < 20 && picked.length < want && rim.length; t++) {
      const e = rim[Math.floor(rnd() * rim.length)];
      if (picked.some((p) => Math.abs(p.c - e.c) + Math.abs(p.r - e.r) < 2)) continue;
      picked.push(e);
    }
    for (const e of picked) { setWall(map, e.c, e.r, e.d, 0); rm.doors.push([e.c, e.r, e.d]); }
  });
  eachCell(map, (c, r, i) => {
    if (pr.kind[i] !== K.room || !open(c, r)) return;
    for (const d of [1, 2]) {
      const c2 = c + DIRS[d][0]; const r2 = r + DIRS[d][1]; const j = inside(map, c2, r2) ? at(c2, r2) : -1;
      if (j < 0 || pr.kind[j] !== K.room || pr.roomAt[j] === pr.roomAt[i] || !open(c2, r2) || !M.wallAt(map, c, r, d)) continue;
      if (hash2(c * 3 + d, r, ns + 77) < 0.1) { setWall(map, c, r, d, 0); map.rooms[pr.roomAt[i]].doors.push([c, r, d]); }
    }
  });
  if (!allReached(map)) connectAll(map, rnd);
  // ---- 5. tiled alcoves: a corner cell of a dry or flooded room walled off from it, opening onto the corridor
  for (const rm of map.rooms) {
    if (!['tiled', 'wade', 'changing'].includes(rm.kind) || rm.w * rm.h < 6 || rnd() < 0.35) continue;
    const corners = [[rm.c0, rm.r0], [rm.c0 + rm.w - 1, rm.r0], [rm.c0, rm.r0 + rm.h - 1], [rm.c0 + rm.w - 1, rm.r0 + rm.h - 1]];
    for (let t = 0; t < 4; t++) {
      const [c, r] = corners[(t + ri(0, 3)) % 4];
      if (rm.doors.some(([a, b]) => a === c && b === r)) continue;
      const toCorr = [0, 1, 2, 3].filter((d) => inside(map, c + DIRS[d][0], r + DIRS[d][1]) && pr.kind[at(c + DIRS[d][0], r + DIRS[d][1])] === K.corr);
      if (!toCorr.length) continue;
      const inner = [0, 1, 2, 3].filter((d) => inside(map, c + DIRS[d][0], r + DIRS[d][1]) && pr.roomAt[at(c + DIRS[d][0], r + DIRS[d][1])] === pr.roomAt[at(c, r)]);
      const d0 = toCorr[0];
      for (const d of inner) setWall(map, c, r, d, 1);
      setWall(map, c, r, d0, 0);
      if (allReached(map)) { pr.alcove[at(c, r)] = 1; pr.water[at(c, r)] = 0; rm.alcove = [c, r, d0]; break; }
      for (const d of inner) setWall(map, c, r, d, 0); setWall(map, c, r, d0, 1);
    }
  }
  // ---- 6. the corridors: flooded in stretches; no straight run too long
  eachCell(map, (c, r, i) => { if (pr.kind[i] === K.corr && vnoise(c, r, 3.2, ns + 21) > 0.6) pr.water[i] = 1; });
  limitRuns(map, 7, rnd, (i) => pr.kind[i] !== K.corr, () => M.KIND.wall);
  // ---- 7. pillars: round the pools, in rows in the wading rooms, here and there in the tiled rooms
  const pil = (vc, vr) => { if (vc > 0 && vr > 0 && vc < n && vr < n) map.pillar[vr * (n + 1) + vc] = 1; };
  for (const rm of map.rooms) {
    const P = rm.pool;
    for (let vr = rm.r0 + 1; vr < rm.r0 + rm.h; vr++) for (let vc = rm.c0 + 1; vc < rm.c0 + rm.w; vc++) {
      const inPool = P && vc > P.c0 && vc < P.c0 + P.w && vr > P.r0 && vr < P.r0 + P.h;
      const corner = P && (vc === P.c0 || vc === P.c0 + P.w) && (vr === P.r0 || vr === P.r0 + P.h);
      const onRim = P && !corner && vc >= P.c0 && vc <= P.c0 + P.w && vr >= P.r0 && vr <= P.r0 + P.h;
      const four = [[vc - 1, vr - 1], [vc, vr - 1], [vc - 1, vr], [vc, vr]];
      if (four.some(([a, b]) => pr.alcove[at(a, b)]) || four.some(([a, b]) => rm.slide && map.deep[at(a, b)])) continue;
      if (rm.kind === 'pool' && (corner || (!inPool && !onRim && (vc + vr) % 2 === 0))) pil(vc, vr);
      else if (rm.kind === 'wade' && (vc + vr) % 2 === 0) pil(vc, vr);
      else if (rm.kind === 'tiled' && hash2(vc, vr, ns + 91) < 0.4) pil(vc, vr);
    }
  }
  // ---- 8. steps and ladders down into the deep water, where it meets the dry deck
  eachCell(map, (c, r, i) => {
    if (!map.deep[i] || !pr.pools.some((P) => c >= P.c0 && c < P.c0 + P.w && r >= P.r0 && r < P.r0 + P.h)) return;
    for (let d = 0; d < 4; d++) {
      const c2 = c + DIRS[d][0]; const r2 = r + DIRS[d][1];
      if (!inside(map, c2, r2) || M.wallAt(map, c, r, d) || pr.water[at(c2, r2)] !== 0) continue;
      const h = hash2(c * 5 + d, r, ns + 33);
      if (h < 0.32) pr.steps.push({ c, r, d, ladder: false }); else if (h < 0.6) pr.steps.push({ c, r, d, ladder: true });
    }
  });
  poolLight(map, X);
  const starts = map.rooms.filter((rm) => ['tiled', 'changing', 'plant', 'wade'].includes(rm.kind) && rm.w >= 2 && rm.h >= 2);
  return starts.length ? starts : map.rooms.filter((rm) => !rm.pool && !rm.slide && rm.w >= 2 && rm.h >= 2);
}

/** The light: bright and even nearly everywhere (it's the Poolrooms), whiter over the water, with uneven stretches
 *  where it's fallen dim (the wiki: some areas are left in darkness), the plant room on its own bare lamps. Palette
 *  (theme): 0 white, 1 the water's aqua, 2 warm. */
function poolLight(map, X) {
  const { rnd, ns, dk } = X; const pr = map.pr; const K = pr.K;
  eachCell(map, (c, r, i) => {
    const v = vnoise(c, r, 3.6, ns) * 0.7 + vnoise(c, r, 1.4, ns + 5) * 0.3;
    const w = pr.water[i]; map.flick[i] = 0;
    map.lamp[i] = w ? 1 : 0;
    if (pr.kind[i] === K.corr || pr.alcove[i]) {
      if (v < 0.15 + dk) { map.light[i] = 0.18 + rnd() * 0.05; map.flick[i] = rnd() < 0.2 ? 1 : 0; } else map.light[i] = 0.62 + rnd() * 0.14;
    } else {
      const rm = map.rooms[pr.roomAt[i]];
      const base = { pool: 0.82, wade: 0.7, tiled: 0.72, slide: 0.8, plant: 0.4, changing: 0.66 }[rm.kind] ?? 0.7;
      const dead = hash2(rm.c0, rm.r0, ns + 13) < 0.07 + dk;
      map.light[i] = dead ? 0.2 : base + rnd() * 0.06;
      if (rm.kind === 'plant') { map.lamp[i] = 2; map.flick[i] = rnd() < 0.25 ? 1 : 0; }
    }
    map.tint[i] = 0;
    // (wet: the water's own floor darkest, the decks round it splashed)
    const nearWater = [0, 1, 2, 3].some((d) => !M.wallAt(map, c, r, d) && waterAt(map, c + DIRS[d][0], r + DIRS[d][1]));
    map.damp[i] = w ? 1 : nearWater ? 0.5 : vnoise(c + 30, r + 30, 4, ns + 9) > 0.7 ? 0.35 : 0;
  });
}

export const poolLayout = {
  build: (map, X) => buildPools(map, X),
  // (the shallow water: everyone wades it, slower and louder; him too: maze.js wadeHim)
  wade: (map, x, z) => { const pr = map.pr; if (!pr) return false; const c = Math.floor(x / C); const r = Math.floor(z / C); return c >= 0 && r >= 0 && c < map.cols && r < map.rows && pr.water[r * map.cols + c] === 1; },
  wadeHim: 0.85,
  exitOk: (map, c, r, d) => M.edgeKind(map, c, r, d) === M.KIND.wall && !waterAt(map, c, r),
  // (breakers and the vault's switches: on the walls of the dry rooms and alcoves, never over the water)
  breakerOk: (map, c, r) => Boolean(map.pr) && !waterAt(map, c, r) && (map.pr.kind[r * map.cols + c] === map.pr.K.room || Boolean(map.pr.alcove[r * map.cols + c])),
  // (the elevator and the vault: at a dry corridor's end, nowhere near deep water)
  liftOk: (map, c, r) => !waterAt(map, c, r) && ![0, 1, 2, 3].some((d) => deepCell(map, c + DIRS[d][0], r + DIRS[d][1])),
  vaultOk: (map, c, r) => !waterAt(map, c, r) && ![0, 1, 2, 3].some((d) => deepCell(map, c + DIRS[d][0], r + DIRS[d][1])),
};

// ------------------------------------------------------------------ the furniture, and what's lying about
const WH = [0.86, 0.88, 0.88]; const AQ = [0.1, 0.5, 0.62]; const RED = [0.72, 0.08, 0.06]; const YEL = [0.85, 0.62, 0.05];
const BLU = [0.08, 0.22, 0.6]; const GRN = [0.1, 0.5, 0.18]; const PNK = [0.8, 0.25, 0.42]; const DK = [0.05, 0.06, 0.07];
const WOOD = [0.42, 0.26, 0.12]; const STEEL = [0.6, 0.62, 0.64];
const OWN = {
  ring: {
    name: 'swim ring', icon: '🛟', size: [0.66, 0.17, 0.66], hp: 40, mat: 'plastic',
    col: [RED, WH, [0.14, 0.2, 0.24]],
    parts: [['cyl', 0, 0, 0, 0.33, 0.16, 0, 0.33, 16], ['cyl', 0, 0.161, 0, 0.15, 0.003, 2, 0.15, 12], ['box', 0, 0.163, 0.25, 0.14, 0.006, 0.16, 1], ['box', 0, 0.163, -0.25, 0.14, 0.006, 0.16, 1], ['box', 0.25, 0.163, 0, 0.16, 0.006, 0.14, 1], ['box', -0.25, 0.163, 0, 0.16, 0.006, 0.14, 1]],
  },
  float: {
    name: 'pool float', icon: '🏖️', size: [0.62, 0.15, 0.92], hp: 40, mat: 'plastic',
    col: [YEL, [0.7, 0.45, 0.04], [0.2, 0.5, 0.75]],
    parts: [['box', 0, 0.06, 0, 0.62, 0.12, 0.92, 0], ...[-0.24, -0.08, 0.08, 0.24].map((z) => ['box', 0, 0.122, z, 0.6, 0.012, 0.03, 1]), ['box', 0, 0.12, -0.38, 0.5, 0.06, 0.14, 2]],
  },
  kickboards: {
    name: 'stack of kickboards', icon: '🟦', size: [0.42, 0.25, 0.6], hp: 50, mat: 'plastic',
    col: [BLU, YEL, RED, GRN, PNK],
    parts: [0, 1, 2, 3, 4].map((k) => ['box', (k % 2) * 0.02 - 0.01, 0.025 + k * 0.05, (k % 3) * 0.015 - 0.015, 0.4, 0.045, 0.58, k]),
  },
  noodles: {
    name: 'bin of pool noodles', icon: '🌈', size: [0.46, 1.25, 0.46], hp: 60, mat: 'plastic',
    col: [[0.2, 0.22, 0.25], RED, YEL, GRN, BLU, PNK, [0.55, 0.2, 0.7]],
    parts: [['cyl', 0, 0, 0, 0.21, 0.55, 0, 0.23, 12], ...[[0.08, 0.06], [-0.08, 0.07], [0.05, -0.09], [-0.07, -0.06], [0.0, 0.0], [0.11, -0.02]].map(([x, z], k) => ['cyl', x, 0.3, z, 0.04, 0.95 - (k % 3) * 0.08, 1 + k, 0.04, 8])],
  },
  deckchair: {
    name: 'deck chair', icon: '🪑', size: [0.58, 0.82, 0.72], hp: 90, mat: 'wood',
    col: [WOOD, [0.75, 0.15, 0.12], WH],
    parts: [['box', -0.26, 0.4, 0, 0.04, 0.04, 0.72, 0], ['box', 0.26, 0.4, 0, 0.04, 0.04, 0.72, 0], ['box', -0.26, 0.2, 0.25, 0.04, 0.4, 0.04, 0], ['box', 0.26, 0.2, 0.25, 0.04, 0.4, 0.04, 0], ['box', -0.26, 0.4, -0.2, 0.04, 0.8, 0.04, 0, 0.35], ['box', 0.26, 0.4, -0.2, 0.04, 0.8, 0.04, 0, 0.35], ['box', 0, 0.42, 0.05, 0.5, 0.02, 0.5, 1, -0.1], ['box', 0, 0.62, -0.26, 0.5, 0.02, 0.4, 1, 1.05], ['box', 0, 0.425, 0.05, 0.16, 0.024, 0.5, 2, -0.1]],
  },
  towels: {
    name: 'pile of towels', icon: '🧺', size: [0.46, 0.26, 0.34], hp: 40, mat: 'card',
    col: [WH, AQ, YEL, [0.9, 0.5, 0.55]],
    parts: [0, 1, 2, 3].map((k) => ['box', (k % 2) * 0.02 - 0.01, 0.032 + k * 0.064, 0, 0.44, 0.06, 0.32, k]),
  },
  reel: {
    name: 'lane rope reel', icon: '🧵', size: [0.72, 0.66, 0.72], hp: 180, mat: 'plastic', heavy: true,
    col: [STEEL, RED, WH, BLU],
    parts: [['cyl', 0, 0, 0, 0.36, 0.05, 0, 0.36, 16], ['cyl', 0, 0.05, 0, 0.27, 0.14, 1, 0.27, 16], ['cyl', 0, 0.19, 0, 0.27, 0.14, 2, 0.27, 16], ['cyl', 0, 0.33, 0, 0.27, 0.14, 3, 0.27, 16], ['cyl', 0, 0.47, 0, 0.27, 0.12, 1, 0.27, 16], ['cyl', 0, 0.6, 0, 0.36, 0.05, 0, 0.36, 16]],
  },
  // ---- the furniture (fixed)
  lifeguard: {
    name: 'lifeguard chair', icon: '🛟', size: [0.95, 2.4, 1.05], hp: 600, mat: 'wood', heavy: true, fixed: true,
    col: [WH, [0.74, 0.08, 0.06], WOOD, [0.9, 0.9, 0.86]],
    parts: [
      ...[[-0.4, -0.42], [0.4, -0.42]].map(([x, z]) => ['box', x, 1.15, z, 0.07, 2.3, 0.07, 0]), ...[[-0.4, 0.45], [0.4, 0.45]].map(([x, z]) => ['box', x, 0.8, z, 0.07, 1.6, 0.07, 0]),
      ...[0.3, 0.6, 0.9, 1.2].map((y) => ['box', 0, y, 0.45, 0.8, 0.04, 0.06, 2]), ['box', 0, 1.62, 0, 0.88, 0.06, 0.9, 2], ['box', 0, 2.05, -0.42, 0.86, 0.6, 0.05, 0],
      ['box', 0, 2.05, -0.39, 0.3, 0.3, 0.004, 1], ['box', 0, 2.05, -0.388, 0.1, 0.24, 0.004, 3], ['box', 0, 2.05, -0.388, 0.24, 0.1, 0.004, 3], ['box', -0.42, 1.85, 0, 0.04, 0.04, 0.85, 0], ['box', 0.42, 1.85, 0, 0.04, 0.04, 0.85, 0],
    ],
  },
  lounger: {
    name: 'sun lounger', icon: '🏖️', size: [0.66, 0.62, 1.8], hp: 300, mat: 'plastic', heavy: true, fixed: true,
    col: [WH, [0.75, 0.77, 0.78], AQ],
    parts: [['box', 0, 0.32, 0.2, 0.64, 0.06, 1.3, 0], ['box', 0, 0.48, -0.66, 0.64, 0.06, 0.55, 0, 0.6], ...[[-0.28, 0.75], [0.28, 0.75], [-0.28, -0.5], [0.28, -0.5]].map(([x, z]) => ['box', x, 0.15, z, 0.05, 0.3, 0.05, 1]), ['box', 0, 0.36, 0.2, 0.5, 0.025, 1.1, 2]],
  },
  towelrack: {
    name: 'towel rack', icon: '🧺', size: [1.1, 1.45, 0.42], hp: 250, mat: 'metal', heavy: true, fixed: true,
    col: [STEEL, WH, AQ, YEL, [0.9, 0.5, 0.55]],
    parts: [['box', -0.52, 0.72, 0, 0.04, 1.44, 0.04, 0], ['box', 0.52, 0.72, 0, 0.04, 1.44, 0.04, 0], ['box', -0.52, 0.02, 0, 0.06, 0.04, 0.4, 0], ['box', 0.52, 0.02, 0, 0.06, 0.04, 0.4, 0], ...[0.62, 1.05, 1.42].map((y) => ['box', 0, y, 0, 1.04, 0.03, 0.03, 0]), ['box', -0.25, 1.2, 0, 0.42, 0.44, 0.06, 1], ['box', 0.24, 1.2, 0, 0.4, 0.44, 0.06, 2], ['box', -0.22, 0.78, 0, 0.44, 0.34, 0.06, 3], ['box', 0.25, 0.78, 0, 0.4, 0.34, 0.06, 4]],
  },
  bench: {
    name: 'tiled bench', icon: '🪑', size: [1.6, 0.48, 0.48], hp: 500, mat: 'glass', heavy: true, fixed: true,
    col: [WH, WOOD, [0.7, 0.74, 0.75]],
    parts: [['box', -0.62, 0.2, 0, 0.3, 0.4, 0.44, 0], ['box', 0.62, 0.2, 0, 0.3, 0.4, 0.44, 0], ...[-0.14, 0, 0.14].map((z) => ['box', 0, 0.44, z, 1.6, 0.04, 0.11, 1]), ['box', 0, 0.02, 0, 1.0, 0.04, 0.3, 2]],
  },
  lockers: {
    name: 'lockers', icon: '🗄️', size: [0.96, 1.9, 0.5], hp: 400, mat: 'metal', heavy: true, fixed: true,
    col: [[0.15, 0.45, 0.6], [0.1, 0.33, 0.45], STEEL],
    parts: [['box', 0, 0.95, 0, 0.96, 1.9, 0.5, 0], ...[-0.24, 0.24].flatMap((x) => [['box', x, 1.38, 0.252, 0.44, 0.86, 0.004, 1], ['box', x, 0.46, 0.252, 0.44, 0.86, 0.004, 1], ['box', x + 0.15, 1.38, 0.258, 0.04, 0.08, 0.01, 2], ['box', x + 0.15, 0.46, 0.258, 0.04, 0.08, 0.01, 2]])],
  },
  pump: {
    name: 'pool pump', icon: '⚙️', size: [0.9, 0.8, 0.6], hp: 500, mat: 'metal', heavy: true, fixed: true,
    col: [[0.12, 0.36, 0.55], [0.2, 0.2, 0.22], STEEL],
    parts: [['box', 0, 0.06, 0, 0.9, 0.12, 0.6, 1], ['cyl', -0.15, 0.12, 0, 0.22, 0.5, 0, 0.22, 14], ['box', 0.25, 0.35, 0, 0.32, 0.4, 0.36, 0], ['cyl', 0.25, 0.55, 0, 0.06, 0.25, 2, 0.06, 8]],
  },
  filter: {
    name: 'sand filter', icon: '🛢️', size: [0.86, 1.6, 0.86], hp: 600, mat: 'metal', heavy: true, fixed: true,
    col: [[0.18, 0.42, 0.7], STEEL, [0.15, 0.15, 0.16], [0.85, 0.85, 0.82]],
    parts: [['cyl', 0, 0, 0, 0.42, 0.12, 2, 0.42, 16], ['cyl', 0, 0.12, 0, 0.4, 1.28, 0, 0.4, 18], ['cyl', 0, 1.4, 0, 0.4, 0.12, 0, 0.18, 18], ['cyl', 0, 1.52, 0, 0.08, 0.08, 1, 0.08, 8], ['box', 0, 1.0, 0.402, 0.2, 0.14, 0.004, 3]],
  },
};

/** Where the map puts its furniture (objects.place): a lifeguard chair on the deck at the middle of a pool's long side,
 *  facing the water, and loungers along the deck's walls; loungers and towel racks in the tiled rooms; lockers, benches
 *  and racks in the changing room; pumps and filters in the plant room; a bench at the back of every alcove. */
function furnish(map, rnd) {
  const out = []; const pr = map.pr; if (!pr) return out;
  const SZ = (k) => (OWN[k] ? OWN[k].size : [0.6, 1, 0.6]);
  const wallOn = (c, r, d) => M.wallAt(map, c, r, d) && M.edgeKind(map, c, r, d) === M.KIND.wall;
  const put = (c, r, d, k, along = 0, out2 = 0, turn = 0) => {
    const s = SZ(k); const [dx, dz] = DIRS[d]; const deep = turn ? s[0] : s[2]; const off = C / 2 - HW - deep / 2 - 0.04 - out2; const ax = d % 2 ? [0, 1] : [1, 0];
    out.push({ k, x: (c + 0.5) * C + dx * off + ax[0] * along, z: (r + 0.5) * C + dz * off + ax[1] * along, yaw: BACK[d] + turn });
  };
  const dryCell = (c, r) => !pr.water[r * map.cols + c] && !pr.alcove[r * map.cols + c];
  for (const rm of map.rooms) {
    const cells = []; for (let r = rm.r0; r < rm.r0 + rm.h; r++) for (let c = rm.c0; c < rm.c0 + rm.w; c++) cells.push([c, r]);
    const isDoor = (c, r) => rm.doors.some(([a, b]) => a === c && b === r);
    if (rm.alcove) { const [c, r, d] = rm.alcove; put(c, r, (d + 2) % 4, 'bench'); }
    if (rm.pool) {
      // the lifeguard chair: the deck cell beside the middle of the pool's long side, its back to that cell's wall
      const P = rm.pool; const mid = P.alongX ? P.c0 + Math.floor(P.w / 2) : P.r0 + Math.floor(P.h / 2);
      const spots = P.alongX ? [[mid, P.r0 - 1, 0], [mid, P.r0 + P.h, 2]] : [[P.c0 - 1, mid, 3], [P.c0 + P.w, mid, 1]];
      if (rnd() < 0.5) spots.reverse();
      for (const [c, r, d] of spots) if (inside(map, c, r) && wallOn(c, r, d) && dryCell(c, r) && !isDoor(c, r)) { put(c, r, d, 'lifeguard'); break; }
    }
    for (const [c, r] of cells) {
      if (isDoor(c, r) || !dryCell(c, r)) continue;
      const ws = [0, 1, 2, 3].filter((d) => wallOn(c, r, d));
      if (!ws.length || out.some((o) => Math.floor(o.x / C) === c && Math.floor(o.z / C) === r)) continue;
      const d = ws[Math.floor(rnd() * ws.length)]; const pick = rnd();
      const k = {
        pool: pick < 0.45 ? 'lounger' : pick < 0.6 ? 'towelrack' : null,
        tiled: pick < 0.45 ? 'lounger' : pick < 0.62 ? 'towelrack' : null,
        changing: pick < 0.45 ? 'lockers' : pick < 0.75 ? 'bench' : 'towelrack',
        plant: pick < 0.5 ? 'pump' : 'filter',
        slide: pick < 0.4 ? 'lounger' : null,
      }[rm.kind];
      if (!k || rnd() < 0.25) continue;
      // (a lounger lies along the wall)
      if (k === 'lounger') put(c, r, d, k, (rnd() - 0.5) * 0.3, 0, Math.PI / 2);
      else put(c, r, d, k, (rnd() - 0.5) * Math.max(0, C - SZ(k)[0] - 0.4));
    }
  }
  return out;
}

// ------------------------------------------------------------------ the pictures (canvas)
const SIGNS = ['POOL 1', 'POOL 2', 'POOL 3', 'SHALLOW END', 'DEEP END', 'NO DIVING', 'NO RUNNING', 'SLIDE', 'CHANGING', 'PLANT ROOM', 'STAFF ONLY', 'SHOWERS', 'DEEP WATER', '0.9 m', '2.4 m', 'LIFEGUARD ON DUTY'];
const SIGN_OF = { slide: 7, changing: 8, plant: 9, tiled: 11 };
function signsTex(lib) {
  return lib.canvas('pr-signs', [512, 512], (g, w, h) => {
    const sw = w / 2; const sh = h / 8;
    SIGNS.forEach((t, k) => {
      const x = (k % 2) * sw; const y = Math.floor(k / 2) * sh;
      g.save(); g.beginPath(); g.rect(x, y, sw, sh); g.clip();
      const warn = k === 5 || k === 6 || k === 12; const depth = k === 13 || k === 14;
      g.fillStyle = warn ? '#c8281e' : depth ? '#f2f4f2' : '#1f6f8e'; g.fillRect(x + 2, y + 2, sw - 4, sh - 4);
      g.fillStyle = depth ? '#1a2a35' : '#f4f8f8';
      let fs = depth ? 40 : 28; g.font = `bold ${fs}px Arial, sans-serif, "Noto Color Emoji"`; while (fs > 11 && g.measureText(t).width > sw - 18) { fs -= 1; g.font = `bold ${fs}px Arial, sans-serif, "Noto Color Emoji"`; }
      g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(t, x + sw / 2, y + sh / 2 + 1);
      g.restore();
    });
  });
}
const signUV = (k) => { const u0 = (k % 2) * 0.5; const row = Math.floor(k / 2); return [u0, 1 - (row + 1) / 8, u0 + 0.5, 1 - row / 8]; };
/** An alcove's mosaic: waves in blues and white. */
function mosaicTex(lib) {
  return lib.canvas('pr-mosaic', 256, (g, w, h, r) => {
    const t = 8; const cols = ['#1d5f86', '#2a7fa8', '#5fb4cf', '#a9dde8', '#e9f5f6'];
    for (let y = 0; y < h; y += t) for (let x = 0; x < w; x += t) {
      const wave = Math.sin(x / w * TAU * 2 + y / h * 3) * 0.5 + 0.5; const k = clamp(Math.floor((y / h + wave * 0.35) * 4.2 + r() * 0.6), 0, 4);
      g.fillStyle = cols[k]; g.fillRect(x + 0.5, y + 0.5, t - 1, t - 1);
    }
  });
}
/** The water's ripples, as a normal map (a few waves that tile, summed). */
function rippleTex(lib) {
  return lib.canvas('pr-ripple', 256, (g, w) => {
    const img = g.createImageData(w, w); const hts = new Float32Array(w * w);
    const waves = [[1, 2, 0.3], [3, -1, 1.7], [-2, 3, 2.9], [4, 1, 4.1], [-1, -4, 0.8], [5, -3, 2.2]];
    for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) { let v = 0; for (const [a, b, p] of waves) v += Math.sin(((a * x + b * y) / w) * TAU + p) / Math.hypot(a, b); hts[y * w + x] = v; }
    for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) {
      const dx = hts[y * w + ((x + 1) % w)] - hts[y * w + ((x + w - 1) % w)]; const dy = hts[((y + 1) % w) * w + x] - hts[((y + w - 1) % w) * w + x];
      const nx = -dx * 1.6; const ny = -dy * 1.6; const L = Math.hypot(nx, ny, 1); const i = (y * w + x) * 4;
      img.data[i] = Math.round((nx / L * 0.5 + 0.5) * 255); img.data[i + 1] = Math.round((ny / L * 0.5 + 0.5) * 255); img.data[i + 2] = Math.round((1 / L * 0.5 + 0.5) * 255); img.data[i + 3] = 255;
    }
    g.putImageData(img, 0, 0);
  }, { repeat: true, srgb: false });
}
/** Light through rippling water: a web of bright wandering lines (where a few waves cancel), tiling. */
function causticTex(lib) {
  return lib.canvas('pr-caustic', 256, (g, w) => {
    const img = g.createImageData(w, w);
    const waves = [[2, 1, 0.4], [-1, 3, 1.9], [3, -2, 3.1], [1, -3, 5.0]];
    for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) {
      let v = 0; for (const [a, b, p] of waves) v += Math.cos(((a * x + b * y) / w) * TAU + p);
      const k = Math.exp(-v * v * 2.4) * 0.85 + Math.exp(-v * v * 12) * 0.4; const i = (y * w + x) * 4;
      const c = Math.round(clamp(k, 0, 1) * 255); img.data[i] = c; img.data[i + 1] = c; img.data[i + 2] = c; img.data[i + 3] = 255;
    }
    g.putImageData(img, 0, 0);
  }, { repeat: true });
}
/** A ripple's ring, a splash's blob, a falling drop. */
function ringTex(lib) {
  return lib.canvas('pr-ring', 64, (g, w) => { const grd = g.createRadialGradient(w / 2, w / 2, w * 0.3, w / 2, w / 2, w / 2); grd.addColorStop(0, 'rgba(255,255,255,0)'); grd.addColorStop(0.55, 'rgba(255,255,255,0.9)'); grd.addColorStop(0.75, 'rgba(255,255,255,0.25)'); grd.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = grd; g.fillRect(0, 0, w, w); });
}
function blobTex(lib) {
  return lib.canvas('pr-blob', 64, (g, w) => { const grd = g.createRadialGradient(w / 2, w / 2, 1, w / 2, w / 2, w / 2); grd.addColorStop(0, 'rgba(255,255,255,1)'); grd.addColorStop(0.5, 'rgba(255,255,255,0.4)'); grd.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = grd; g.fillRect(0, 0, w, w); });
}

/** Where a slide's chute runs: out of the end wall at the top (sx, sz, top), down over its plunge pool to (fx, fz, bot),
 *  `across` its width (the decorations draw it; the fx runs water down it). */
function chuteOf(s) {
  const [ac, ar] = s.a; const [bc, br] = s.b; const sideN = DIRS[s.side]; const off = 0.72; // (off the side wall)
  const ex = (ac + 0.5) * C + DIRS[s.end][0] * (C / 2 - HW); const ez = (ar + 0.5) * C + DIRS[s.end][1] * (C / 2 - HW);
  const sx = ex + sideN[0] * (C / 2 - off); const sz = ez + sideN[1] * (C / 2 - off);
  const fx = (bc + 0.5) * C - DIRS[s.end][0] * 0.9 + sideN[0] * (C / 2 - off); const fz = (br + 0.5) * C - DIRS[s.end][1] * 0.9 + sideN[1] * (C / 2 - off);
  const ux = -DIRS[s.end][0]; const uz = -DIRS[s.end][1];
  return { ex, ez, sx, sz, fx, fz, top: 2.6, bot: WY + 0.35, ux, uz, across: [-uz, ux], wHalf: 0.42 };
}
const chuteY = (ch, t) => ch.top + (ch.bot - ch.top) * (t * t * (3 - 2 * t) * 0.6 + t * 0.4);

// ------------------------------------------------------------------ decorations
/** An edge's middle and the way along it: cell (c, r), side d. */
function edgeOf(c, r, d) {
  const [dx, dz] = DIRS[d]; return { x: (c + 0.5) * C + dx * C / 2, z: (r + 0.5) * C + dz * C / 2, dx, dz, px: -dz, pz: dx, yaw: d % 2 ? Math.PI / 2 : 0 };
}
/** Is this open edge a doorway in a wall (the wall carries on either side of it)? */
function doorway(map, c, r, d) {
  if (M.wallAt(map, c, r, d)) return false;
  const e = edgeOf(c, r, d); const a = [c - e.px, r - e.pz]; const b = [c + e.px, r + e.pz];
  const wallish = (cc, rr) => !inside(map, cc, rr) || M.wallAt(map, cc, rr, d);
  return wallish(a[0], a[1]) && wallish(b[0], b[1]);
}

function poolProps(K) {
  const { onFace, faceYaw, spans, plate, cellLit, glowMaterial } = K;
  return {
    materials(T, lib, U) {
      const wt = lib.get('wall'); const fl = lib.get('floor');
      const col = (c, o = {}) => cellLit(new T.MeshStandardMaterial({ color: c, roughness: 0.4, metalness: 0.1, vertexColors: true, ...o }), U);
      return {
        tiles: { m: cellLit(new T.MeshStandardMaterial({ map: wt.map, normalMap: wt.normalMap, roughness: 0.22, metalness: 0.02, vertexColors: true }), U), shadow: true },
        basin: { m: cellLit(new T.MeshStandardMaterial({ map: fl.map, normalMap: fl.normalMap, roughness: 0.3, vertexColors: true }), U) },
        plain: { m: col(0xffffff), shadow: true },
        chrome: { m: col(0xffffff, { roughness: 0.18, metalness: 0.85 }), shadow: true },
        mosaic: { m: cellLit(new T.MeshStandardMaterial({ map: mosaicTex(lib), roughness: 0.25 }), U) },
        signs: { m: cellLit(new T.MeshStandardMaterial({ map: signsTex(lib), roughness: 0.4 }), U) },
        grate: { m: col(0xffffff, { roughness: 0.6, metalness: 0.5, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 }) },
        puddle: { m: K.puddleMat(T, lib, U, 0x9fc6cc, 0.5), order: 1 },
        porthole: { m: cellLit(new T.MeshStandardMaterial({ color: 0xa8dce6, transparent: true, opacity: 0.35, roughness: 0.1, depthWrite: false }), U), order: 4 },
        lamp: { m: glowMaterial(T, U, lib.frost(), { color: 0xc8f6ff, gain: 2.6, dim: [0.35, 0.55, 0.6] }) },
      };
    },
    fixed(X) {
      const { map, B, h } = X; const pr = map.pr; if (!pr) return;
      const n = map.cols;
      // ---- the deep ends: tiled pits, their walls down to the bottom, lane lines, lights in the walls
      eachCell(map, (c, r, i) => {
        if (!map.deep[i]) return;
        const x0 = c * C; const z0 = r * C; const x1 = x0 + C; const z1 = z0 + C; const blue = [0.42, 0.72, 0.8];
        B.at('basin', x0 + 1, z0 + 1).quad([[x0, DEEP, z0], [x1, DEEP, z0], [x1, DEEP, z1], [x0, DEEP, z1]], [0, 1, 0], [[x0 / 2.4, z0 / 2.4], [x1 / 2.4, z0 / 2.4], [x1 / 2.4, z1 / 2.4], [x0 / 2.4, z1 / 2.4]], blue);
        for (let d = 0; d < 4; d++) {
          const c2 = c + DIRS[d][0]; const r2 = r + DIRS[d][1];
          if (deepCell(map, c2, r2)) continue;
          const e = edgeOf(c, r, d); const a = [e.x - e.px * C / 2, e.z - e.pz * C / 2]; const b = [e.x + e.px * C / 2, e.z + e.pz * C / 2];
          const u0 = (e.px ? a[0] : a[1]) / 3; const u1 = u0 + C / 3;
          B.at('tiles', e.x, e.z).quad([[a[0], DEEP, a[1]], [b[0], DEEP, b[1]], [b[0], 0.001, b[1]], [a[0], 0.001, a[1]]], [-e.dx, 0, -e.dz], [[u0, 0], [u1, 0], [u1, (0 - DEEP) / 3], [u0, (0 - DEEP) / 3]], [0.62, 0.86, 0.9]);
          // a dark band of tiles under the waterline, a light in the wall
          B.at('plain', e.x, e.z).box(e.x - e.dx * 0.006, -0.12, e.z - e.dz * 0.006, C, 0.08, 0.01, { yaw: e.yaw, col: [0.05, 0.2, 0.32] });
          if (h(c * 7 + d, r, 5) < 0.55) B.at('lamp', e.x, e.z).cyl([e.x - e.dx * 0.004, -0.75, e.z - e.dz * 0.004], [e.x - e.dx * 0.03, -0.75, e.z - e.dz * 0.03], 0.13, { segs: 14, caps: true });
        }
        // the lane line along the pool's long way
        const P = pr.pools.find((p) => c >= p.c0 && c < p.c0 + p.w && r >= p.r0 && r < p.r0 + p.h);
        const alongX = P ? P.alongX : (pr.slides.find((s) => s.a[0] === c && s.a[1] === r) || { side: 0 }).side % 2 === 0;
        B.at('plain', x0 + 1, z0 + 1).box((x0 + x1) / 2, DEEP + 0.006, (z0 + z1) / 2, alongX ? C : 0.2, 0.01, alongX ? 0.2 : C, { col: [0.04, 0.14, 0.3] });
      });
      // ---- steps and ladders down into the deep water
      for (const s of pr.steps) {
        const e = edgeOf(s.c, s.r, s.d); const inx = -e.dx; const inz = -e.dz;
        if (!s.ladder) {
          for (let k = 0; k < 6; k++) {
            const top = -0.05 - k * 0.36; const d0 = 0.15 + k * 0.32; const w = 1.5;
            B.at('tiles', e.x, e.z).box(e.x + inx * d0, (top + DEEP) / 2, e.z + inz * d0, w, top - DEEP, 0.32, { yaw: e.yaw, m: 3, col: k === 0 ? [0.95, 0.96, 0.95] : [0.7, 0.88, 0.92] });
            B.at('plain', e.x, e.z).box(e.x + inx * (d0 - 0.13), top + 0.004, e.z + inz * (d0 - 0.13), w, 0.006, 0.05, { yaw: e.yaw, col: [0.05, 0.22, 0.38] });
          }
          for (const sg of [-1, 1]) {
            const ox = e.px * sg * 0.85; const oz = e.pz * sg * 0.85;
            const pts = [[e.x + ox - inx * 0.35, 0.95, e.z + oz - inz * 0.35], [e.x + ox + inx * 0.1, 0.95, e.z + oz + inz * 0.1], [e.x + ox + inx * 1.6, -0.9, e.z + oz + inz * 1.6]];
            B.at('chrome', e.x, e.z).cyl(pts[0], pts[1], 0.025, { segs: 8 }); B.at('chrome', e.x, e.z).cyl(pts[1], pts[2], 0.025, { segs: 8 });
            B.at('chrome', e.x, e.z).cyl([pts[0][0], 0, pts[0][2]], pts[0], 0.025, { segs: 8 });
          }
        } else {
          for (const sg of [-1, 1]) {
            const ox = e.px * sg * 0.24; const oz = e.pz * sg * 0.24;
            const a = [e.x + ox - inx * 0.3, 0, e.z + oz - inz * 0.3]; const b = [e.x + ox - inx * 0.3, 0.85, e.z + oz - inz * 0.3]; const c2 = [e.x + ox + inx * 0.12, 0.85, e.z + oz + inz * 0.12]; const d2 = [e.x + ox + inx * 0.12, -1.3, e.z + oz + inz * 0.12];
            for (const [p, q] of [[a, b], [b, c2], [c2, d2]]) B.at('chrome', e.x, e.z).cyl(p, q, 0.022, { segs: 8 });
          }
          for (const y of [-0.15, -0.5, -0.85, -1.2]) B.at('chrome', e.x, e.z).cyl([e.x - e.px * 0.24 + inx * 0.12, y, e.z - e.pz * 0.24 + inz * 0.12], [e.x + e.px * 0.24 + inx * 0.12, y, e.z + e.pz * 0.24 + inz * 0.12], 0.018, { segs: 6 });
        }
      }
      // ---- the kerb round the water, wherever it meets a dry floor; here and there a step down into it inside
      eachCell(map, (c, r, i) => {
        const w = pr.water[i]; if (!w) return;
        for (let d = 0; d < 4; d++) {
          const c2 = c + DIRS[d][0]; const r2 = r + DIRS[d][1];
          if (!inside(map, c2, r2) || M.wallAt(map, c, r, d) || pr.water[r2 * n + c2]) continue;
          if (pr.steps.some((s) => s.c === c && s.r === r && s.d === d && !s.ladder)) continue; // (the steps start there)
          const e = edgeOf(c, r, d); const inx = -e.dx; const inz = -e.dz;
          B.at('tiles', e.x, e.z).box(e.x + inx * 0.08, KERB / 2, e.z + inz * 0.08, C, KERB, 0.16, { yaw: e.yaw, m: 3, col: [0.98, 0.98, 0.97] });
          B.at('plain', e.x, e.z).box(e.x + inx * 0.08, KERB + 0.003, e.z + inz * 0.08, C, 0.006, 0.17, { yaw: e.yaw, col: w === 2 ? [0.06, 0.24, 0.4] : [0.55, 0.78, 0.82] });
          if (w === 1 && h(c * 3 + d, r, 11) < 0.5) B.at('tiles', e.x, e.z).box(e.x + inx * 0.32, 0.075, e.z + inz * 0.32, C - 0.3, 0.15, 0.3, { yaw: e.yaw, m: 3, col: [0.8, 0.93, 0.95] });
        }
      });
      // ---- wet decks: puddles; floor drains
      eachCell(map, (c, r, i) => {
        if (pr.water[i] || map.damp[i] < 0.3) return;
        const k = 1 + (h(i, 1) < 0.4 ? 1 : 0);
        for (let j = 0; j < k; j++) {
          const x = (c + 0.2 + h(i, 2, j) * 0.6) * C; const z = (r + 0.2 + h(i, 3, j) * 0.6) * C; const rad = 0.35 + h(i, 4, j) * 0.55; const a = h(i, 5, j) * TAU;
          const ca = Math.cos(a) * rad; const sa = Math.sin(a) * rad; const y = 0.003;
          B.at('puddle', x, z).quad([[x - ca + sa, y, z - sa - ca], [x + ca + sa, y, z + sa - ca], [x + ca - sa, y, z + sa + ca], [x - ca - sa, y, z - sa + ca]], [0, 1, 0], [[0, 0], [1, 0], [1, 1], [0, 1]]);
        }
        if (h(i, 9) < 0.18) { const x = (c + 0.5) * C + (h(i, 10) - 0.5); const z = (r + 0.5) * C + (h(i, 12) - 0.5); B.at('grate', x, z).box(x, 0.004, z, 0.32, 0.006, 0.32, { col: [0.5, 0.55, 0.56] }); for (let t = -0.12; t <= 0.121; t += 0.06) B.at('grate', x, z).box(x + t, 0.008, z, 0.02, 0.004, 0.28, { col: [0.08, 0.09, 0.1] }); }
      });
      // ---- the slide: out of a round hole high in the end wall, a chute down over the plunge pool
      for (const s of pr.slides) {
        const ch = chuteOf(s); const { ex, ez, sx, sz, fx, fz, top, ux, uz, across, wHalf } = ch; const segs = 12;
        for (let k = 0; k < segs; k++) {
          const t0 = k / segs; const t1 = (k + 1) / segs; const ease = (t) => chuteY(ch, t);
          const p0 = [sx + (fx - sx) * t0, ease(t0), sz + (fz - sz) * t0]; const p1 = [sx + (fx - sx) * t1, ease(t1), sz + (fz - sz) * t1];
          // (the chute's floor and its two walls, a U in cross-section)
          const Q = (dy0, o0, dy1, o1) => [[p0[0] + across[0] * o0, p0[1] + dy0, p0[2] + across[1] * o0], [p1[0] + across[0] * o0, p1[1] + dy0, p1[2] + across[1] * o0], [p1[0] + across[0] * o1, p1[1] + dy1, p1[2] + across[1] * o1], [p0[0] + across[0] * o1, p0[1] + dy1, p0[2] + across[1] * o1]];
          const uv = [[0, 0], [1, 0], [1, 1], [0, 1]];
          B.at('plain', p0[0], p0[2]).quad(Q(0, -wHalf, 0, wHalf), [0, 1, 0], uv, [0.85, 0.6, 0.08]);
          B.at('plain', p0[0], p0[2]).quad(Q(-0.04, -wHalf, -0.04, wHalf), [0, -1, 0], uv, [0.7, 0.45, 0.05]);
          for (const sg of [-1, 1]) { B.at('plain', p0[0], p0[2]).quad(Q(0, sg * wHalf, 0.32, sg * (wHalf + 0.06)), [across[0] * -sg, 0.4, across[1] * -sg], uv, [0.9, 0.66, 0.1]); B.at('plain', p0[0], p0[2]).quad(Q(0, sg * (wHalf + 0.02), 0.32, sg * (wHalf + 0.08)), [across[0] * sg, 0, across[1] * sg], uv, [0.78, 0.52, 0.06]); }
          if (k % 3 === 1) B.at('chrome', p0[0], p0[2]).cyl([p0[0], DEEP, p0[2]], [p0[0], p0[1] - 0.04, p0[2]], 0.05, { segs: 8 });
        }
        // the hole it comes out of: a dark round mouth with a tiled lip
        B.at('plain', ex, ez).cyl([sx - ux * 0.0, top + 0.25, sz - uz * 0.0], [sx + ux * 0.02, top + 0.25, sz + uz * 0.02], 0.5, { segs: 18, caps: true, col: [0.02, 0.03, 0.04] });
        B.at('tiles', ex, ez).cyl([sx, top + 0.25, sz], [sx + ux * 0.09, top + 0.25, sz + uz * 0.09], 0.56, { segs: 18, col: [0.95, 0.96, 0.95] });
      }
    },
    walls(X) {
      const { map, h, B } = X; const pr = map.pr; if (!pr) return;
      const roomOf = (c, r) => { const k = pr.roomAt[r * map.cols + c]; return k >= 0 ? map.rooms[k] : null; };
      const named = new Set(); let poolNo = 0; const poolNum = new Map();
      for (const rm of map.rooms) if (rm.pool) poolNum.set(rm, poolNo++);
      for (const run of X.runs) {
        const len = run.s1 - run.s0; const [c0, r0] = run.cells[0]; const rm = roomOf(c0, r0); const mid = (run.s0 + run.s1) / 2;
        const wet = run.cells.some(([c, r]) => waterAt(map, c, r));
        if (rm && !named.has(rm) && len > 1.6 && !pr.alcove[r0 * map.cols + c0]) {
          const k = rm.pool ? Math.min(2, poolNum.get(rm)) : SIGN_OF[rm.kind];
          if (k != null) { named.add(rm); plate(B, 'signs', run, mid, 2.45, 1.1, 0.27, 0.01, signUV(k)); }
        }
        if (rm && rm.pool && len > 1.4 && h(run.id, 3) < 0.5) {
          // NO DIVING / NO RUNNING / the depths, by the water
          const at = run.s0 + 0.6 + h(run.id, 4) * Math.max(0, len - 1.2);
          if (!run.holes.some(([p, q]) => at > p - 0.5 && at < q + 0.5)) plate(B, 'signs', run, at, 1.7, 0.7, 0.18, 0.01, signUV([5, 6, 4, 3, 13, 14, 15][Math.floor(h(run.id, 5) * 7)]));
        }
        if (!rm && wet && len > 2 && h(run.id, 6) < 0.2) plate(B, 'signs', run, mid, 1.75, 0.8, 0.2, 0.01, signUV(12));
        // a vent grille high up now and then
        if (len > 1 && h(run.id, 8) < 0.22) { const p = onFace(run, run.s0 + 0.4 + h(run.id, 9) * (len - 0.8), 2.7, 0.01); B.at('grate', p[0], p[2]).box(p[0], p[1], p[2], 0.5, 0.22, 0.02, { yaw: faceYaw(run), col: [0.7, 0.74, 0.75] }); }
        // the plant room's pipes along its walls
        if (rm && rm.kind === 'plant') for (const [a, b] of spans(run.s0 + 0.1, run.s1 - 0.1, run.holes, 0.5)) for (const [y, rr] of [[2.5, 0.07], [2.25, 0.045]]) { const p0 = onFace(run, a, y, 0.1); const p1 = onFace(run, b, y, 0.1); B.at('chrome', p0[0], p0[2]).cyl(p0, p1, rr, { segs: 8, col: y > 2.4 ? [0.2, 0.42, 0.7] : [0.75, 0.2, 0.15] }); }
        // an alcove's mosaic over its bench, on its back wall (the one facing its way in)
        if (pr.alcove[r0 * map.cols + c0] && len > 1.6) { const al = map.rooms.find((x) => x.alcove && x.alcove[0] === c0 && x.alcove[1] === r0); if (al && run.n[0] === DIRS[al.alcove[2]][0] && run.n[1] === DIRS[al.alcove[2]][1]) plate(B, 'mosaic', run, mid, 1.6, Math.min(1.6, len - 0.4), 1.1, 0.01); }
      }
      // ---- archways where a corridor meets a room; pool doors, folded back, into the changing and plant rooms
      const done = new Set();
      eachCell(map, (c, r, i) => {
        for (const d of [1, 2]) {
          const c2 = c + DIRS[d][0]; const r2 = r + DIRS[d][1];
          if (!inside(map, c2, r2) || !doorway(map, c, r, d)) continue;
          const j = r2 * map.cols + c2; const ka = pr.roomAt[i]; const kb = pr.roomAt[j];
          if (ka === kb || deepCell(map, c, r) || deepCell(map, c2, r2)) continue;
          const key = `${c},${r},${d}`; if (done.has(key)) continue; done.add(key);
          const e = edgeOf(c, r, d); const half = C / 2 - HW;
          for (const sg of [-1, 1]) {
            const jx = e.x + e.px * sg * (half - 0.11); const jz = e.z + e.pz * sg * (half - 0.11);
            B.at('tiles', jx, jz).box(jx, 1.2, jz, 0.22, 2.4, 0.36, { yaw: e.yaw, m: 3, col: [0.92, 0.95, 0.95] });
            // the arch: stepped up from the jambs to the crown
            for (let k = 0; k < 6; k++) {
              const a = (k + 0.5) / 6 * (Math.PI / 2); const ox = Math.cos(a) * (half - 0.22); const y = 2.4 + Math.sin(a) * 0.55;
              const w = half - 0.22 - ox + 0.02; const cx = e.x + e.px * sg * (half - 0.22 - w / 2 + 0.01); const cz = e.z + e.pz * sg * (half - 0.22 - w / 2 + 0.01);
              B.at('tiles', cx, cz).box(cx, (y + 3.0) / 2, cz, w + 0.22, 3.0 - y, 0.34, { yaw: e.yaw, m: 3, col: [0.92, 0.95, 0.95] });
            }
          }
          B.at('tiles', e.x, e.z).box(e.x, 2.975, e.z, 2 * half - 0.44, 0.05, 0.34, { yaw: e.yaw, m: 3, col: [0.92, 0.95, 0.95] }); // (the crown)
          const kinds = [ka, kb].map((k) => (k >= 0 ? map.rooms[k].kind : 'corr'));
          if (kinds.some((k) => k === 'changing' || k === 'plant') && h(c * 5 + d, r, 21) < 0.85) {
            // a pool door folded back against the wall inside the room: a porthole window, a kick plate
            const into = ka >= 0 && ['changing', 'plant'].includes(kinds[0]) ? -1 : 1; // (which side of the edge the room is)
            const sx2 = e.x + e.px * (half - 0.25) + e.dx * into * 0.48; const sz2 = e.z + e.pz * (half - 0.25) + e.dz * into * 0.48;
            const yawD = e.yaw + Math.PI / 2;
            B.at('plain', sx2, sz2).box(sx2, 1.05, sz2, 0.9, 2.1, 0.05, { yaw: yawD, col: [0.15, 0.42, 0.55] });
            B.at('plain', sx2, sz2).box(sx2, 0.15, sz2, 0.86, 0.26, 0.06, { yaw: yawD, col: [0.62, 0.64, 0.66] });
            B.at('porthole', sx2, sz2).cyl([sx2 - e.px * 0.035, 1.5, sz2 - e.pz * 0.035], [sx2 + e.px * 0.035, 1.5, sz2 + e.pz * 0.035], 0.17, { segs: 16, caps: true });
            B.at('chrome', sx2, sz2).cyl([sx2 - e.px * 0.04, 1.5, sz2 - e.pz * 0.04], [sx2 + e.px * 0.04, 1.5, sz2 + e.pz * 0.04], 0.2, { segs: 16 });
          }
        }
      });
    },
  };
}

// ------------------------------------------------------------------ the effects
/**
 * The Poolrooms' moving parts: the water (knee-deep over the floor, and in the deep ends) rippling all the time; light
 * through it rippling on the ceilings, the walls round it and the deep ends' floors; rings spreading where drops land;
 * drips falling (an echoing plink), now and then a splash somewhere far off (an echoing sploosh); the slide's water
 * running down into its pool; floats and rings drifting on the deep water; a soft hum (the sound bed). Fun mode: pastel
 * water, rainbow light, rubber ducks.
 */
function poolFx(F) {
  const { T, map, U, root } = F; const pr = map.pr; if (!pr) return { update() {}, dispose() {} };
  const made = []; const add = (o) => { root.add(o); made.push(o); return o; };
  const lib = F.lib; const n = map.cols; const H = M.ceilOf(map);
  const v3 = new T.Vector3(); const m4 = new T.Matrix4(); const q = new T.Quaternion(); const sc = new T.Vector3(); const up = new T.Vector3(0, 1, 0); const colr = new T.Color();
  // ---- 1. the water: its surface over every wet cell (merged), two layers of ripples drifting different ways
  const ripA = rippleTex(lib); const ripB = ripA.clone(); ripB.needsUpdate = true;
  for (const t of [ripA, ripB]) { t.wrapS = t.wrapT = T.RepeatWrapping; }
  ripA.repeat.set(0.42, 0.42); ripB.repeat.set(0.7, 0.7);
  const wpos = []; const wuv = []; const widx = [];
  eachCell(map, (c, r, i) => {
    if (!pr.water[i]) return;
    const k = wpos.length / 3; const x0 = c * C; const z0 = r * C;
    for (const [x, z] of [[x0, z0], [x0 + C, z0], [x0 + C, z0 + C], [x0, z0 + C]]) { wpos.push(x, WY, z); wuv.push(x, z); }
    widx.push(k, k + 3, k + 2, k, k + 2, k + 1);
  });
  const wGeo = new T.BufferGeometry(); wGeo.setAttribute('position', new T.Float32BufferAttribute(wpos, 3)); wGeo.setAttribute('uv', new T.Float32BufferAttribute(wuv, 2));
  wGeo.setAttribute('normal', new T.Float32BufferAttribute(wpos.map((_, k) => (k % 3 === 1 ? 1 : 0)), 3)); wGeo.setIndex(widx); wGeo.computeBoundingSphere();
  const waterM = F.cellLit(new T.MeshStandardMaterial({ color: 0x86d2e0, transparent: true, opacity: 0.5, roughness: 0.05, metalness: 0.15, normalMap: ripA, normalScale: new T.Vector2(0.45, 0.45), depthWrite: false }), U);
  const waterM2 = F.cellLit(new T.MeshStandardMaterial({ color: 0xbfeef5, transparent: true, opacity: 0.16, roughness: 0.04, metalness: 0.2, normalMap: ripB, normalScale: new T.Vector2(0.6, 0.6), depthWrite: false }), U);
  if (wpos.length) { const w1 = add(new T.Mesh(wGeo, waterM)); w1.renderOrder = 3; const w2 = add(new T.Mesh(wGeo, waterM2)); w2.renderOrder = 3; w2.position.y = 0.004; }
  // ---- 2. light through the water on the ceilings over it, the walls round it and the deep ends' floors: two layers of
  // the caustic web drifting, added on (lit by the cell's own light, so it fades where the light's dim)
  const cau = causticTex(lib); const cau2 = cau.clone(); cau2.needsUpdate = true;
  for (const t of [cau, cau2]) t.wrapS = t.wrapT = T.RepeatWrapping;
  cau2.repeat.set(1.35, 1.35);
  const cpos = []; const cuv = []; const ccol = []; const cidx = [];
  const cq = (pts, uvs, cols) => { const k = cpos.length / 3; for (let j = 0; j < 4; j++) { cpos.push(...pts[j]); cuv.push(...uvs[j]); ccol.push(cols[j], cols[j], cols[j]); } cidx.push(k, k + 1, k + 2, k, k + 2, k + 3); };
  eachCell(map, (c, r, i) => {
    const w = pr.water[i]; const near = !w && [0, 1, 2, 3].some((d) => !M.wallAt(map, c, r, d) && waterAt(map, c + DIRS[d][0], r + DIRS[d][1]));
    if (!w && !near) return;
    const x0 = c * C; const z0 = r * C; const x1 = x0 + C; const z1 = z0 + C; const k0 = w ? 0.9 : 0.4; const y = H - 0.012;
    cq([[x0, y, z0], [x0, y, z1], [x1, y, z1], [x1, y, z0]], [[x0 / 3, z0 / 3], [x0 / 3, z1 / 3], [x1 / 3, z1 / 3], [x1 / 3, z0 / 3]], [k0, k0, k0, k0]);
    if (map.deep[i]) { const yb = DEEP + 0.012; cq([[x0, yb, z0], [x1, yb, z0], [x1, yb, z1], [x0, yb, z1]], [[x0 / 2, z0 / 2], [x1 / 2, z0 / 2], [x1 / 2, z1 / 2], [x0 / 2, z1 / 2]], [0.8, 0.8, 0.8, 0.8]); }
    if (!w) return;
    for (let d = 0; d < 4; d++) {
      if (!M.wallAt(map, c, r, d) || M.edgeKind(map, c, r, d) !== M.KIND.wall) continue;
      const e = edgeOf(c, r, d); const f = C / 2 - HW - 0.012; const cx = (c + 0.5) * C + e.dx * f; const cz = (r + 0.5) * C + e.dz * f;
      const a = [cx - e.px * C / 2, cz - e.pz * C / 2]; const b = [cx + e.px * C / 2, cz + e.pz * C / 2]; const ua = (e.px ? a[0] : a[1]) / 3; const ub = ua + C / 3;
      cq([[a[0], WY + 0.02, a[1]], [b[0], WY + 0.02, b[1]], [b[0], 2.3, b[1]], [a[0], 2.3, a[1]]], [[ua, 0], [ub, 0], [ub, 0.7], [ua, 0.7]], [0.95, 0.95, 0, 0]);
    }
  });
  const cGeo = new T.BufferGeometry(); cGeo.setAttribute('position', new T.Float32BufferAttribute(cpos, 3)); cGeo.setAttribute('uv', new T.Float32BufferAttribute(cuv, 2)); cGeo.setAttribute('color', new T.Float32BufferAttribute(ccol, 3)); cGeo.setIndex(cidx); cGeo.computeBoundingSphere();
  const glow = (tex, gain) => { const m = F.glowMaterial(T, U, tex, { color: 0xffffff, gain, dim: [0, 0, 0], side: T.DoubleSide }); m.transparent = true; m.depthWrite = false; m.blending = T.AdditiveBlending; m.vertexColors = true; return m; };
  const cauM = glow(cau, 0.3); const cauM2 = glow(cau2, 0.22);
  if (cpos.length) { const a = add(new T.Mesh(cGeo, cauM)); a.renderOrder = 2; const b = add(new T.Mesh(cGeo, cauM2)); b.renderOrder = 2; }
  // ---- 3. rings spreading on the water, drops falling, splashes
  const NR = 28; const rings = F.sprites(ringTex(lib), NR, { flat: true, order: 4 }); add(rings.mesh);
  const ND = 10; const drops = F.sprites(blobTex(lib), ND, { order: 4 }); add(drops.mesh);
  const NS = 24; const spl = F.sprites(blobTex(lib), NS, { order: 4 }); add(spl.mesh);
  const ringS = []; for (let k = 0; k < NR; k++) ringS.push({ t: 99, x: 0, z: 0, y: WY, s: 1 });
  const dropS = []; for (let k = 0; k < ND; k++) dropS.push({ t: 99, x: 0, z: 0, y0: H, y1: 0, wet: false });
  const splS = []; for (let k = 0; k < NS; k++) splS.push({ t: 99, x: 0, z: 0, vx: 0, vy: 0, vz: 0, y: 0 });
  let ri = 0; let si = 0;
  const ring = (x, z, y, s) => { const o = ringS[ri = (ri + 1) % NR]; o.t = 0; o.x = x; o.z = z; o.y = y + 0.006; o.s = s; };
  const splash = (x, z, y, k) => { for (let j = 0; j < k; j++) { const o = splS[si = (si + 1) % NS]; const a = Math.random() * TAU; const sp = 0.6 + Math.random() * 1.2; o.t = 0; o.x = x; o.z = z; o.y = y; o.vx = Math.cos(a) * sp; o.vz = Math.sin(a) * sp; o.vy = 1.6 + Math.random() * 1.8; } };
  const wetCells = []; const deepCells = []; eachCell(map, (c, r, i) => { if (pr.water[i]) wetCells.push(i); if (map.deep[i]) deepCells.push(i); });
  // ---- 4. floats and rings drifting on the deep water (rubber ducks in Fun mode)
  const NF = Math.min(36, deepCells.length);
  const floatS = []; for (let k = 0; k < NF; k++) { const i = deepCells[Math.floor(F.hash(k, 3, map.seed % 997) * deepCells.length)]; floatS.push({ cx: (i % n + 0.5) * C, cz: (Math.floor(i / n) + 0.5) * C, ph: F.hash(k, 4) * TAU, sp: 0.05 + F.hash(k, 5) * 0.08, lilo: F.hash(k, 6) < 0.35, hue: F.hash(k, 7) }); }
  const ringGeo = new T.TorusGeometry(0.27, 0.085, 8, 18); ringGeo.rotateX(Math.PI / 2);
  const liloGeo = new T.BoxGeometry(0.6, 0.1, 1.25); const duckGeo = new T.SphereGeometry(0.17, 12, 8); const headGeo = new T.SphereGeometry(0.1, 10, 8);
  const fMat = F.cellLit(new T.MeshStandardMaterial({ color: 0xffffff, roughness: 0.45 }), U);
  const mk = (g) => { const m = add(new T.InstancedMesh(g, fMat, Math.max(1, NF))); m.frustumCulled = false; m.setColorAt(0, colr.setRGB(1, 1, 1)); return m; };
  const ringsI = mk(ringGeo); const lilosI = mk(liloGeo); const ducksI = mk(duckGeo); const headsI = mk(headGeo);
  const zero = new T.Matrix4().makeScale(0, 0, 0);
  const FCOL = [[0.75, 0.1, 0.08], [0.9, 0.66, 0.05], [0.1, 0.4, 0.75], [0.1, 0.55, 0.25], [0.85, 0.35, 0.5]];
  // ---- 5. the slide's water: a strip down the chute, running
  const slideTex = ripA.clone(); slideTex.needsUpdate = true; slideTex.wrapS = slideTex.wrapT = T.RepeatWrapping; slideTex.repeat.set(1, 3);
  const slideM = F.cellLit(new T.MeshStandardMaterial({ color: 0xd8f4fa, transparent: true, opacity: 0.6, roughness: 0.05, normalMap: slideTex, depthWrite: false }), U);
  const slides = pr.slides.map((s) => ({ s, chute: chuteOf(s) }));
  for (const { chute: ch } of slides) {
    const pos = []; const uv = []; const idx = []; const segs = 12;
    for (let k = 0; k <= segs; k++) {
      const t = k / segs; const y = chuteY(ch, t) + 0.025; const x = ch.sx + (ch.fx - ch.sx) * t; const z = ch.sz + (ch.fz - ch.sz) * t;
      for (const sg of [-1, 1]) { pos.push(x + ch.across[0] * sg * (ch.wHalf - 0.06), y, z + ch.across[1] * sg * (ch.wHalf - 0.06)); uv.push(sg < 0 ? 0 : 1, t * 4); }
      if (k < segs) { const b = k * 2; idx.push(b, b + 1, b + 3, b, b + 3, b + 2); }
    }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2)); g.setAttribute('normal', new T.Float32BufferAttribute(pos.map((_, k) => (k % 3 === 1 ? 1 : 0)), 3)); g.setIndex(idx); g.computeBoundingSphere();
    const m = add(new T.Mesh(g, slideM)); m.renderOrder = 3;
  }
  // ---- the state between frames
  let dropAt = 0; let farAt = 6 + Math.random() * 8; let slideAt = 0; let tSec = 0;
  const camXZ = () => { const cam = F.camera(); return cam ? [cam.position.x, cam.position.z] : [map.W / 2, map.D / 2]; };
  const echo = (A, f, gain, pos, mf, fun) => { for (const [dl, g] of [[0, 1], [0.21, 0.4], [0.47, 0.18], [0.8, 0.07]]) A.tone({ type: 'sine', freq: f * (fun ? 1.25 : 1), toFreq: f * (fun ? 1.1 : 0.55), gain: gain * g, dur: 0.12 + dl * 0.1, delay: dl, pos, ref: 3, muffle: mf }); };
  return {
    update(dt, now) {
      const fun = F.fun(); const t = now / 1000; tSec += dt; const A = F.audio && F.audio.ctx ? F.audio : null;
      // the ripples drift (and the light through them)
      ripA.offset.set((t * 0.021) % 1, (t * 0.013) % 1); ripB.offset.set((-t * 0.017) % 1, (t * 0.026) % 1);
      cau.offset.set((t * 0.018 + Math.sin(t * 0.3) * 0.01) % 1, (t * 0.011) % 1); cau2.offset.set((-t * 0.014) % 1, (-t * 0.02 + Math.cos(t * 0.25) * 0.01) % 1);
      slideTex.offset.y = (-t * 1.4) % 1;
      waterM.color.setHex(fun ? 0xc9b8f2 : 0x86d2e0); waterM2.color.setHex(fun ? 0xffd6ee : 0xbfeef5);
      if (fun) { colr.setHSL((t * 0.05) % 1, 0.7, 0.75); cauM.color.copy(colr); colr.setHSL((t * 0.05 + 0.35) % 1, 0.7, 0.75); cauM2.color.copy(colr); } else { cauM.color.setRGB(0.95, 1, 1); cauM2.color.setRGB(0.85, 1, 1); }
      const [cx, cz] = camXZ();
      // a drop every so often, somewhere near you over the water (or the floor), and the ring where it lands
      dropAt -= dt;
      if (dropAt <= 0) {
        dropAt = 0.35 + Math.random() * 0.9;
        const x = cx + (Math.random() - 0.5) * 22; const z = cz + (Math.random() - 0.5) * 22; const c = Math.floor(x / C); const r = Math.floor(z / C);
        if (inside(map, c, r)) { const o = dropS.find((d) => d.t > 2) || dropS[0]; o.t = 0; o.landed = false; o.x = x; o.z = z; o.y0 = H - 0.05; o.wet = Boolean(pr.water[r * n + c]); o.y1 = o.wet ? WY : 0.01; o.fallT = Math.sqrt((o.y0 - o.y1) / 4.9); }
      }
      let di = 0;
      for (const o of dropS) {
        if (o.t > 2) { drops.hide(di++); continue; }
        o.t += dt;
        if (o.t < o.fallT) { const y = o.y0 - 4.9 * o.t * o.t; drops.set(di++, o.x, y, o.z, 0.035, 0.7, 0.85, 0.95, 1); } else {
          drops.hide(di++);
          if (!o.landed) {
            o.landed = true; ring(o.x, o.z, o.y1, o.wet ? 0.9 : 0.4); if (o.wet) splash(o.x, o.z, o.y1, 2);
            if (A) { const d = Math.hypot(o.x - cx, o.z - cz); if (d < 16) echo(A, 1500 + Math.random() * 1300, 0.045, [o.x, o.y1, o.z], F.muffle([o.x, 0.4, o.z]), fun); }
          }
        }
      }
      drops.flush();
      // a splash somewhere off in the deep water now and then (nobody's there), its sound echoing back
      farAt -= dt;
      if (farAt <= 0 && deepCells.length) {
        farAt = 9 + Math.random() * 13;
        const i = deepCells[Math.floor(Math.random() * deepCells.length)]; const x = (i % n + 0.2 + Math.random() * 0.6) * C; const z = (Math.floor(i / n) + 0.2 + Math.random() * 0.6) * C;
        for (let k = 0; k < 4; k++) ring(x + (Math.random() - 0.5) * 0.3, z + (Math.random() - 0.5) * 0.3, WY, 1.2 + k * 0.5);
        splash(x, z, WY, 10);
        if (A) {
          const mf = F.muffle([x, 0.5, z]);
          for (const [dl, g] of [[0, 1], [0.32, 0.4], [0.7, 0.16]]) A.noise({ buf: 'pink', type: 'lowpass', freq: fun ? 1400 : 900, gain: (fun ? 0.08 : 0.14) * g, dur: 0.5, delay: dl, pos: [x, 0.3, z], ref: 6, muffle: mf });
          if (fun) A.tone({ type: 'sine', freq: 520, toFreq: 880, gain: 0.04, dur: 0.3, pos: [x, 0.3, z], ref: 6, muffle: mf });
        }
      }
      // the slide: splashing where it comes down, a trickle near it
      slideAt -= dt;
      if (slideAt <= 0 && slides.length) {
        slideAt = 0.25 + Math.random() * 0.2;
        for (const { chute: ch } of slides) { if (Math.hypot(ch.fx - cx, ch.fz - cz) < 20) { splash(ch.fx, ch.fz, WY, 1); if (Math.random() < 0.3) ring(ch.fx, ch.fz, WY, 0.7); if (A && Math.random() < 0.25 && Math.hypot(ch.fx - cx, ch.fz - cz) < 12) A.noise({ buf: 'white', type: 'bandpass', freq: 2400, Q: 0.8, gain: 0.03, dur: 0.4, pos: [ch.fx, WY, ch.fz], ref: 3, muffle: F.muffle([ch.fx, 0.5, ch.fz]) }); } }
      }
      // rings
      let k2 = 0;
      for (const o of ringS) {
        if (o.t > 2.4) { rings.hide(k2++); continue; }
        o.t += dt; const u = o.t / 2.4;
        rings.set(k2++, o.x, o.y, o.z, (0.15 + u * 1.3) * o.s, (1 - u) * 0.5, fun ? 1 : 0.9, fun ? 0.85 : 1, 1, 0);
      }
      rings.flush();
      let k3 = 0;
      for (const o of splS) {
        if (o.t > 1.2) { spl.hide(k3++); continue; }
        o.t += dt; o.vy -= 9.8 * dt; o.x += o.vx * dt; o.z += o.vz * dt; o.y += o.vy * dt;
        if (o.y < WY) { o.t = 9; spl.hide(k3++); continue; }
        spl.set(k3++, o.x, o.y, o.z, 0.05, 0.55 * (1 - o.t / 1.2), 0.9, 0.97, 1);
      }
      spl.flush();
      // the floats
      floatS.forEach((f, j) => {
        const x = f.cx + Math.sin(t * f.sp + f.ph) * 0.55; const z = f.cz + Math.cos(t * f.sp * 0.8 + f.ph * 1.3) * 0.55; const y = WY + 0.04 + Math.sin(t * 1.3 + f.ph) * 0.015;
        q.setFromAxisAngle(up, t * f.sp * 0.6 + f.ph); const s = 1;
        if (fun) {
          m4.compose(v3.set(x, y + 0.08, z), q, sc.set(1, 0.8, 1.25)); ducksI.setMatrixAt(j, m4); ducksI.setColorAt(j, colr.setRGB(1, 0.85, 0.15));
          v3.set(x + Math.sin(t * f.sp * 0.6 + f.ph) * 0.14, y + 0.26, z + Math.cos(t * f.sp * 0.6 + f.ph) * 0.14); m4.compose(v3, q, sc.set(1, 1, 1)); headsI.setMatrixAt(j, m4); headsI.setColorAt(j, colr.setRGB(1, 0.85, 0.15));
          ringsI.setMatrixAt(j, zero); lilosI.setMatrixAt(j, zero);
        } else {
          const cc = FCOL[Math.floor(f.hue * FCOL.length)];
          m4.compose(v3.set(x, y, z), q, sc.set(s, s, s));
          if (f.lilo) { lilosI.setMatrixAt(j, m4); lilosI.setColorAt(j, colr.setRGB(cc[0], cc[1], cc[2])); ringsI.setMatrixAt(j, zero); } else { ringsI.setMatrixAt(j, m4); ringsI.setColorAt(j, colr.setRGB(cc[0], cc[1], cc[2])); lilosI.setMatrixAt(j, zero); }
          ducksI.setMatrixAt(j, zero); headsI.setMatrixAt(j, zero);
        }
      });
      for (const m of [ringsI, lilosI, ducksI, headsI]) { m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; }
      void tSec;
    },
    dispose() {
      for (const o of made) { root.remove(o); o.traverse((m) => { if (m.geometry) m.geometry.dispose(); }); }
    },
  };
}

// ------------------------------------------------------------------ the textures
/** Square white tiles, glossy, grey grout, a band of aqua mosaic at waist height, the odd tile a shade off. */
function tileWall(P) {
  return (s) => {
    const { S } = s; const t = S / 12; const white = P.hex('#eef2f1'); const aqua = P.hex('#7cc6d2'); const grout = P.hex('#b9c2c2');
    return s.each((x, y, u, v, i) => {
      const hgt = (1 - v) * 3; const tx = Math.floor(x / t); const ty = Math.floor(y / t);
      const gx = P.mod(x, t) < 2.2 || P.mod(y, t) < 2.2; const band = hgt > 1.0 && hgt < 1.25;
      const k = 0.97 + (P.hashi(tx, ty, s.seed) - 0.5) * 0.05 + (P.fbm(u, v, 30, s.seed + 2, 2) - 0.5) * 0.02;
      const c = gx ? grout : band ? aqua : white;
      s.set(i, c[0] * k, c[1] * k, c[2] * k);
      s.hgt[i] = gx ? 0.15 : 0.75; s.rgh[i] = gx ? 0.7 : 0.12;
    });
  };
}
/** Small floor tiles, white and the palest aqua, wet-glossy. */
function tileFloor(P) {
  return (s) => {
    const { S } = s; const t = S / 12; const a = P.hex('#e3ecec'); const b = P.hex('#cfe2e4'); const grout = P.hex('#a7b5b6');
    return s.each((x, y, u, v, i) => {
      const tx = Math.floor(x / t); const ty = Math.floor(y / t); const gx = P.mod(x, t) < 2.2 || P.mod(y, t) < 2.2;
      const c = gx ? grout : (tx + ty) % 2 ? a : b; const k = 0.96 + (P.hashi(tx, ty, s.seed + 4) - 0.5) * 0.06 + (P.fbm(u, v, 6, s.seed + 1, 3) - 0.5) * 0.04;
      s.set(i, c[0] * k, c[1] * k, c[2] * k); s.hgt[i] = gx ? 0.2 : 0.7; s.rgh[i] = gx ? 0.6 : 0.1;
    });
  };
}
/** White tiles overhead too. */
function tileCeiling(P) {
  return (s) => {
    const { S } = s; const t = S / 8; const c0 = P.hex('#eef1f0');
    return s.each((x, y, u, v, i) => {
      const gx = P.mod(x, t) < 2 || P.mod(y, t) < 2; const k = gx ? 0.78 : 0.97 + (P.fbm(u, v, 5, s.seed + 3, 3) - 0.5) * 0.04;
      s.set(i, c0[0] * k, c0[1] * k, c0[2] * k); s.hgt[i] = gx ? 0.2 : 0.7; s.rgh[i] = 0.3;
    });
  };
}

// ------------------------------------------------------------------ the map
export default {
  id: 'poolrooms',
  info: {
    id: 'poolrooms', num: '37', name: 'The Poolrooms', icon: '🛟', color: '#7fd3e3',
    text: 'Endless rooms of white tile, half under warm, still water that ripples anyway. Tiled corridors lead through archways into pool halls (a shallow end, and a deep end where the steps go down and down), knee-deep wading rooms full of pillars, a slide coming out of a hole in the wall, tiled alcoves and pool doors with porthole windows. It\'s bright here, and quiet but for the drips and the hum. Wading is slow and loud, for him too, and nobody can go into the deep water.',
    him: 'A bright place, all white tile: they\'ll see you coming, so use the corners and the pillars. The water slows you as much as it slows them, and you\'ll both be heard splashing. The deep ends are no use to anyone: go round.',
    lore: 'You came out of the water, or you think you did. The tiles go on in every direction, white and clean and humming faintly. The water is warm, the light is soft, and the only sound is a drip, somewhere, echoing for far too long. A slide comes down out of a hole in the wall into a pool nobody swims in. Some of the steps go down into water so deep you can\'t see the bottom. Something very tall is wading through the next room. You can hear it.',
    loreHim: 'The Poolrooms: white tile and water, bright and open, with pillars to wait behind. The water slows you down and splashes when you walk in it, the same as them. Listen for the splashing.',
    announce: '🛟 Level 37. The Poolrooms: white tile, warm water, and steps that go down into the deep. Wading is slow and loud.',
    // (tuned with the sims, RFV-HANDOFF.md: it's tight and bright, rooms off corridors, so he's held back like Pipe
    // Dreams; the first guess, squeeze 1 / hear 1 / think 200, was 92% noneSafe against bots)
    rules: { squeeze: 0.6, hear: 0.45, sight: 0.75, heal: 1.35, reset: 1.25, think: 500, hearBreaker: 18 },
  },
  layout: poolLayout,
  props: (K) => poolProps(K),
  objects: {
    kinds: { ring: 1.1, float: 0.8, kickboards: 1, noodles: 0.6, deckchair: 1, towels: 0.9, reel: 0.4, bucket: 0.7, cone: 0.5, sign: 0.9 },
    per: 0.42, own: OWN,
    // (the furniture: lifeguard chairs, loungers, towel racks, lockers, benches, the plant room's pumps and filters)
    place: (map, rnd) => furnish(map, rnd),
    // (never in the water: everything left lying about is on the dry tiles)
    ok: (map, o, rc) => { const c0 = Math.floor(rc[0] / C); const c1 = Math.floor(rc[2] / C); const r0 = Math.floor(rc[1] / C); const r1 = Math.floor(rc[3] / C); for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) if (waterAt(map, c, r)) return false; return true; },
  },
  fx: { build: (F) => poolFx(F) },
  // its look: white tile everywhere, bright, the water's aqua in the light, a pale haze far off
  theme: {
    base: [1, 1, 1], palette: [[0.97, 1.0, 1.0], [0.72, 0.95, 1.0], [1.0, 0.92, 0.8]],
    tints: [[1, 1, 1], [0.98, 1.0, 1.02], [0.95, 0.97, 0.97]],
    floorShade: 0.3, baseboard: { color: 0x7db8c4, h: 0.1 }, pillars: 'wall', fixture: 'panel', roll: 0.3,
    fog: { color: [0.34, 0.45, 0.48], density: 0.034, dark: 0.02 }, mist: [0.6, 0.7, 0.72],
    step: 'stone', hum: 0.45, far: 52,
    loading: ['Filling the pools…', 'Grouting the tiles…', 'Warming the water…', 'Waxing the slide…', 'Hanging up the towels…', 'Blowing up the rings…', 'Listening to the drips…', 'Counting the steps down…'],
  },
  textures: (P) => ({
    wall: { size: 1024, paint: tileWall(P), m: 3.0, mv: 3.0, normal: 1.0 },
    floor: { size: 1024, paint: tileFloor(P), m: 2.4, normal: 0.8 },
    ceiling: { size: 512, paint: tileCeiling(P), m: 2.0, normal: 0.8 },
  }),
  // its sound: a soft electric hum, the water lapping, the air itself ringing a little like a big tiled room; now and
  // then far off a drip that echoes for too long, the filters clicking over, water gulping down a drain
  sound: {
    bed(A, k) {
      const { c, g, lfo } = k;
      for (const [fr, a] of [[60, 0.05], [120, 0.035], [240, 0.012], [1720, 0.002]]) { const o = c.createOscillator(); o.type = 'sine'; o.frequency.value = fr; o.start(); o.connect(g(a)).connect(k.out); }
      const n = k.loop(k.pink); const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 520; const amp = g(0.22); lfo(0.11, 0.09, amp.gain); n.connect(f).connect(amp).connect(k.out);
      const n2 = k.loop(k.white); const f2 = c.createBiquadFilter(); f2.type = 'bandpass'; f2.frequency.value = 3200; f2.Q.value = 0.5; n2.connect(f2).connect(g(0.02)).connect(k.out);
      return 0.42;
    },
    tick(A, dt) {
      if (!A.ctx) return;
      const now = A.ctx.currentTime; if (now < (A.prAt || 0)) return;
      A.prAt = now + 6 + Math.random() * 10;
      const L = A.listener; const at = L ? [L[0] + (Math.random() - 0.5) * 40, 1.0, L[2] + (Math.random() - 0.5) * 40] : null;
      const r = Math.random(); const fun = A.funOn;
      if (r < 0.45) { const f = 1200 + Math.random() * 1600; for (const [dl, g] of [[0, 1], [0.24, 0.45], [0.55, 0.22], [0.95, 0.1], [1.4, 0.05]]) A.tone({ type: 'sine', freq: fun ? f * 1.2 : f, toFreq: f * 0.6, gain: 0.03 * g, dur: 0.14, delay: dl, pos: at, ref: 10, muffle: 0.3 }); } // (a drip that echoes)
      else if (r < 0.7) { for (let k = 0; k < 3; k++) A.noise({ buf: 'pink', type: 'bandpass', freq: 380 + k * 90, Q: 3, gain: 0.04, dur: 0.18, delay: k * 0.22, pos: at, ref: 6, muffle: 0.4 }); } // (water gulping down a drain)
      else if (r < 0.85) A.noise({ buf: 'white', type: 'bandpass', freq: 1800, Q: 6, gain: 0.03, dur: 0.05, pos: at, ref: 6, muffle: 0.4 }); // (a filter clicking over)
      else A.tone({ type: 'sine', freq: fun ? 660 : 110, toFreq: fun ? 880 : 98, gain: 0.03, dur: 2.2, attack: 0.6, pos: at, ref: 14, muffle: 0.3 }); // (the hum swelling)
      void dt;
    },
  },
};
