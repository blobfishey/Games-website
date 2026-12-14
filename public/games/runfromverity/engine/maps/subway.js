// Run from Verity — the map: Level N1, the night subway. Its text and rules (info), how it's laid out (layout), what's in
// it besides its walls (props: decorations; objects: the furniture and the things lying about that hiders can pick up,
// put down, throw and break), what moves (fx), and its own look and sound (theme, textures, sound). Registered in
// ./index.js; handoff/RFV-MAPS.md is the checklist.
//
// Our own (no Backrooms wiki level is this station: Lantern Row, its line and every station on its boards are made
// up). An underground station at night, after the last train, though the trains haven't stopped. Laid out as one:
//   the platform      along one outside wall, behind a fence at its edge (KIND.crate: solid, drawn here), the tunnel
//                     and its track beyond it (outside the map): now and then a train roars through without stopping
//                     (lights sweeping the platform, wind, the rumble, the screen shaking a little). It's harmless and
//                     nobody can reach it. Benches, bins, departure boards with made-up stations; walls across it
//                     here and there (it's in stretches)
//   the maintenance corridor  right behind the platform, dim, cables and pipes, puddles, drips
//   the old platforms the middle of the station: two platforms with a disused track between them, in a pit (map.deep
//                     2: see-through, nobody can go down there: maze.js deepAt) that runs into a tunnel at each end
//   the ticket hall   the far side: turnstiles across it, ticket machines, the ticket office, the stairs down to the
//                     closed platforms, the way out
//   between           tiled passages, and the staff's rooms: the mess room, the signal room, the supervisor's office,
//                     stores, lockers, the cleaners' cupboard
// The strip lights flicker; water drips. Breakers go in the staff rooms and along the maintenance corridor; the
// elevator's at a passage's end, the vault a strongroom at another.

import * as M from '../maze.js';
import { setWall, eachCell, vnoise, DIRS, allReached, connectAll, inside, hash2, limitRuns } from '../maze.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const TAU = Math.PI * 2;
const C = 2.5; // (M.CELL; not read from maze.js while this file loads)
const HW = 0.12;
const BACK = [0, -Math.PI / 2, Math.PI, Math.PI / 2];
const define = (map, k, v) => Object.defineProperty(map, k, { value: v, writable: true, configurable: true, enumerable: true });
/** The track beds (how far down), the tunnel beyond the platform's fence (how far out its far wall is, its roof). */
const BED = -1.1; const TUN = { wall: 4.2, roof: 3.6, track: 1.9 };
const NAMES = ['OWLSEND', 'MOTHFIELD', 'DIMWATER', 'STILLCROSS', 'FARLOW GREEN', 'QUIETWAY', 'LAMPLIGHT', 'NETHERMOOR', 'HUSH HILL', 'CANDLEWICK'];
const NAMES_FUN = ['TEDDY TOWN', 'BUBBLE BAY', 'JELLYBEAN JN', 'GIGGLE GREEN', 'COCOA CROSS', 'SNUGGLE STREET', 'RAINBOW ROW', 'PILLOW PARK', 'SPRINKLE SQ', 'MUFFIN MEADOW'];

// (cells by how deep they are from the platform's side (k) and how far along it (a))
const sideCell = (n, s, k, a) => (s === 0 ? [a, k] : s === 2 ? [a, n - 1 - k] : s === 1 ? [n - 1 - k, a] : [k, a]);
const kaOf = (n, s, c, r) => (s === 0 ? [r, c] : s === 2 ? [n - 1 - r, c] : s === 1 ? [n - 1 - c, r] : [c, r]);
const rectKA = (n, s, k0, a0, kh, aw) => (s === 0 ? [a0, k0, aw, kh] : s === 2 ? [a0, n - k0 - kh, aw, kh] : s === 1 ? [n - k0 - kh, a0, kh, aw] : [k0, a0, kh, aw]);
const IN = (s) => (s + 2) % 4; // (the way into the station from the platform's side)
const ALONG = (s) => (s % 2 === 0 ? 1 : 2);

// ------------------------------------------------------------------ the plan
/**
 * The station's plan (see the top of the file). Returns the rooms the hiders may start in.
 */
function buildStation(map, X) {
  const n = map.cols; const N = n * n; const { rnd, ri, ns } = X;
  const at = (c, r) => r * n + c;
  const s = M.outsideSide(map, Math.floor(rnd() * 4)); // (a Glitch piece: the tunnel's on the whole map's outside)
  const K = { plat: 1, maint: 2, pass: 3, room: 4, old: 5, track: 6 };
  const sb = { K, s, kind: new Int8Array(N), roomAt: new Int16Array(N).fill(-1), segs: [], box: null, hall: null, stairs: [] };
  define(map, 'sb', sb);
  map.deep = new Uint8Array(N);
  const cellKA = (k, a) => sideCell(n, s, k, a);
  const setK = (k, a, kind) => { const [c, r] = cellKA(k, a); sb.kind[at(c, r)] = kind; return [c, r]; };
  const openKA = (k, a, d) => { const [c, r] = cellKA(k, a); setWall(map, c, r, d, 0); };
  const al = ALONG(s); const inw = IN(s);
  // ---- 1. the platform: the row along side s, its edge a fence; in stretches of five or six (walls across it)
  for (let a = 0; a < n; a++) { const [c, r] = setK(0, a, K.plat); setWall(map, c, r, s, 1, M.KIND.crate); if (a < n - 1) openKA(0, a, al); }
  for (let a = 0, seg = 0; a < n; seg++) {
    const len = Math.min(n - a, 5 + ri(0, 1)); sb.segs.push({ a0: a, a1: a + len - 1 });
    a += len; if (a < n) { const [c, r] = cellKA(0, a - 1); setWall(map, c, r, al, 1); }
    void seg;
  }
  // ---- 2. the maintenance corridor behind it; a way or two from each stretch of platform into it
  for (let a = 0; a < n; a++) { setK(1, a, K.maint); if (a < n - 1) openKA(1, a, al); }
  for (const g of sb.segs) {
    const len = g.a1 - g.a0 + 1; const ways = len >= 5 ? 2 : 1;
    for (let w = 0; w < ways; w++) { const a = g.a0 + Math.floor(((w + 0.5) / ways) * len); openKA(0, a, inw); g.ways = (g.ways || []).concat([a]); }
  }
  // ---- 3. the old platforms in the middle: platform, the disused track in its pit, platform
  const mb = Math.floor(n / 2) + ri(-1, 0); const L = clamp(n - 7 - ri(0, 2), 5, 8); const a0 = Math.floor((n - L) / 2) + ri(-1, 1); const a1 = a0 + L - 1;
  sb.box = { k: mb, a0, a1 };
  for (let a = a0; a <= a1; a++) {
    for (const k of [mb - 1, mb + 1]) { setK(k, a, K.old); if (a < a1) openKA(k, a, al); }
    const [c, r] = setK(mb, a, K.track); map.deep[at(c, r)] = 2; if (a < a1) openKA(mb, a, al);
    openKA(mb - 1, a, inw); openKA(mb, a, inw); // (the platforms' edges: open, so you see across the track)
  }
  // ---- 4. the ticket hall on the far side: four deep, the turnstiles across it, the way out in its outside wall
  const tw = n <= 14 ? 5 : 6; const t0 = Math.floor((n - tw) / 2) + ri(-1, 1); const hk = n - 4;
  {
    const [c0, r0, w, h] = rectKA(n, s, hk, t0, 4, tw);
    M.carveRoom(map, c0, r0, w, h);
    map.rooms.push({ c0, r0, w, h, hall: true, kind: 'ticket', doors: [] });
    for (let r = r0; r < r0 + h; r++) for (let c = c0; c < c0 + w; c++) { sb.kind[at(c, r)] = K.room; sb.roomAt[at(c, r)] = 0; }
    sb.hall = { k0: hk, a0: t0, aw: tw };
    // the stairs down to the closed platforms: a corner of it, on the paid side
    const [sc, sr] = cellKA(hk, rnd() < 0.5 ? t0 : t0 + tw - 1); map.deep[at(sc, sr)] = 2; sb.stairs.push({ c: sc, r: sr });
  }
  // ---- 5. everything else: passages between the staff's rooms (rectangles between the parts above)
  const rects = [[2, 0, mb - 3, n], [mb - 1, 0, 3, a0], [mb - 1, a1 + 1, 3, n - a1 - 1], [mb + 2, 0, hk - mb - 2, n], [hk, 0, 4, t0], [hk, t0 + tw, 4, n - t0 - tw]];
  const leaves = [];
  const go = (k0, b0, kh, aw, d) => {
    if (kh <= 0 || aw <= 0) return;
    const vert = aw > kh * 1.2 ? true : kh > aw * 1.2 ? false : rnd() < 0.5; const Ln = vert ? aw : kh;
    if (Ln < 5 || kh * aw <= 6 || (kh * aw <= 12 && d >= 1 && rnd() < 0.5)) { leaves.push([k0, b0, kh, aw]); return; }
    const p = clamp(Math.round(2 + (Ln - 5) * (0.3 + rnd() * 0.4)), 2, Ln - 3);
    if (vert) { for (let k = k0; k < k0 + kh; k++) setK(k, b0 + p, K.pass); go(k0, b0, kh, p, d + 1); go(k0, b0 + p + 1, kh, aw - p - 1, d + 1); } else { for (let a = b0; a < b0 + aw; a++) setK(k0 + p, a, K.pass); go(k0, b0, p, aw, d + 1); go(k0 + p + 1, b0, kh - p - 1, aw, d + 1); }
  };
  for (const [k0, b0, kh, aw] of rects) go(k0, b0, kh, aw, 0);
  eachCell(map, (c, r, i) => {
    if (sb.kind[i] !== K.pass) return;
    for (let d = 0; d < 4; d++) { const c2 = c + DIRS[d][0]; const r2 = r + DIRS[d][1]; if (inside(map, c2, r2) && [K.pass, K.maint].includes(sb.kind[at(c2, r2)]) && (sb.kind[at(c2, r2)] === K.pass || hash2(c * 4 + d, r, ns + 7) < 0.6)) setWall(map, c, r, d, 0); }
  });
  const order = leaves.map(([k0, b0, kh, aw]) => { const [c0, r0, w, h] = rectKA(n, s, k0, b0, kh, aw); return { c0, r0, w, h }; }).sort((a, b) => b.w * b.h - a.w * a.h);
  const kinds = ['mess', 'signal', 'office', 'store', 'lockers', 'store', 'cleaner', 'office', 'store', 'lockers'];
  order.forEach((l, j) => {
    M.carveRoom(map, l.c0, l.r0, l.w, l.h);
    const k = map.rooms.length; map.rooms.push({ c0: l.c0, r0: l.r0, w: l.w, h: l.h, hall: false, kind: kinds[j % kinds.length], doors: [] });
    for (let r = l.r0; r < l.r0 + l.h; r++) for (let c = l.c0; c < l.c0 + l.w; c++) { sb.kind[at(c, r)] = K.room; sb.roomAt[at(c, r)] = k; }
  });
  // ---- 6. doors: the rooms onto the passages (or whatever's beside them), the ticket hall into the station, the old
  // platforms at their ends and once along their backs. A passage's end stays a dead end where it can.
  const walky = [K.pass, K.maint, K.old, K.plat];
  const passEnd = (c, r) => sb.kind[at(c, r)] === K.pass && [0, 1, 2, 3].filter((d) => inside(map, c + DIRS[d][0], r + DIRS[d][1]) && [K.pass, K.maint].includes(sb.kind[at(c + DIRS[d][0], r + DIRS[d][1])]) && !M.wallAt(map, c, r, d)).length <= 1;
  map.rooms.forEach((rm, k) => {
    const rim = [];
    for (let r = rm.r0; r < rm.r0 + rm.h; r++) for (let c = rm.c0; c < rm.c0 + rm.w; c++) for (let d = 0; d < 4; d++) {
      const c2 = c + DIRS[d][0]; const r2 = r + DIRS[d][1];
      if (!inside(map, c2, r2) || sb.roomAt[at(c2, r2)] === k || map.deep[at(c, r)] || map.deep[at(c2, r2)]) continue;
      const kk = sb.kind[at(c2, r2)]; if (!walky.includes(kk) || (kk === K.plat && k !== 0)) continue;
      rim.push({ c, r, d, end: passEnd(c2, r2), pass: kk === K.pass });
    }
    let pool = rim.filter((e) => e.pass && !e.end); if (!pool.length) pool = rim.filter((e) => !e.end); if (!pool.length) pool = rim;
    const want = k === 0 ? 3 : rm.w * rm.h >= 6 ? 2 : 1; const picked = [];
    for (let t = 0; t < 16 && picked.length < want && pool.length; t++) { const e = pool[Math.floor(rnd() * pool.length)]; if (!picked.some((p) => Math.abs(p.c - e.c) + Math.abs(p.r - e.r) < 2)) picked.push(e); }
    for (const e of picked) { setWall(map, e.c, e.r, e.d, 0); rm.doors.push([e.c, e.r, e.d]); }
  });
  for (const k of [mb - 1, mb + 1]) {
    for (const a of [a0, a1]) { const [c, r] = cellKA(k, a); const d = a === a0 ? (al + 2) % 4 : al; if (inside(map, c + DIRS[d][0], r + DIRS[d][1])) setWall(map, c, r, d, 0); }
    const am = a0 + ri(1, L - 2); const [c, r] = cellKA(k, am); const d = k === mb - 1 ? (inw + 2) % 4 : inw; if (inside(map, c + DIRS[d][0], r + DIRS[d][1])) setWall(map, c, r, d, 0);
  }
  if (!allReached(map)) connectAll(map, rnd);
  limitRuns(map, 6, rnd, (i) => ![K.pass, K.maint].includes(sb.kind[i]), () => M.KIND.wall);
  // ---- 7. pillars in the ticket hall
  { const [c0, r0, w, h] = rectKA(n, s, hk, t0, 4, tw); for (let vr = r0 + 1; vr < r0 + h; vr++) for (let vc = c0 + 1; vc < c0 + w; vc++) { const four = [[vc - 1, vr - 1], [vc, vr - 1], [vc - 1, vr], [vc, vr]]; if (!four.some(([a, b]) => map.deep[at(a, b)]) && hash2(vc, vr, ns + 17) < 0.35) map.pillar[vr * (n + 1) + vc] = 1; } }
  stationLight(map, X);
  const starts = map.rooms.filter((rm) => rm.kind !== 'ticket' && rm.w >= 2 && rm.h >= 2);
  return starts.length ? starts : map.rooms.filter((rm) => rm.w >= 2 && rm.h >= 2);
}

/** The light: strip lights along the platforms (flickering), dim caged lamps in the maintenance corridor, the passages
 *  half lit, the ticket hall brighter, the staff's rooms on or off a room at a time; wet in the maintenance corridor.
 *  Palette (theme): 0 the strip lights' greenish white, 1 sodium, 2 cold white. */
function stationLight(map, X) {
  const { rnd, ns, dk } = X; const sb = map.sb; const K = sb.K;
  eachCell(map, (c, r, i) => {
    const kd = sb.kind[i]; const v = vnoise(c, r, 3.2, ns) * 0.7 + vnoise(c, r, 1.4, ns + 5) * 0.3;
    map.flick[i] = 0; map.lamp[i] = 0; map.tint[i] = 0; map.damp[i] = 0;
    if (kd === K.plat || kd === K.old || kd === K.track) { map.light[i] = v < 0.18 + dk ? 0.12 : 0.46 + rnd() * 0.1; map.flick[i] = rnd() < 0.28 ? 1 : rnd() < 0.08 ? 2 : 0; if (kd === K.track) map.light[i] *= 0.7; }
    else if (kd === K.maint) { map.light[i] = v < 0.35 + dk ? 0.05 : 0.17 + rnd() * 0.05; map.flick[i] = rnd() < 0.3 ? 1 : 0; map.lamp[i] = 1; map.tint[i] = 2; map.damp[i] = v > 0.55 ? 0.7 : 0.25; }
    else if (kd === K.pass) { map.light[i] = v < 0.25 + dk ? 0.06 : 0.32 + rnd() * 0.08; map.flick[i] = rnd() < 0.18 ? 1 : 0; map.damp[i] = v > 0.75 ? 0.5 : 0; }
    else if (kd === K.room) {
      const rm = map.rooms[sb.roomAt[i]];
      const base = { ticket: 0.56, mess: 0.42, signal: 0.3, office: 0.38, store: 0.18, lockers: 0.3, cleaner: 0.2 }[rm.kind] ?? 0.3;
      const dead = rm.kind !== 'ticket' && hash2(rm.c0, rm.r0, ns + 13) < 0.12 + dk;
      map.light[i] = dead ? 0.05 : base + rnd() * 0.05; map.lamp[i] = rm.kind === 'ticket' ? 2 : 0; map.flick[i] = !dead && rnd() < 0.15 ? 1 : 0;
      if (rm.kind === 'store' || rm.kind === 'cleaner') { map.tint[i] = 2; map.damp[i] = 0.3; }
    }
    if (map.deep[i]) map.flick[i] = 0;
  });
}

export const stationLayout = {
  build: (map, X) => buildStation(map, X),
  // (the way out: the ticket hall's outside wall)
  exitOk: (map, c, r, d) => Boolean(map.sb) && map.sb.roomAt[r * map.cols + c] === 0 && !map.deep[r * map.cols + c] && M.edgeKind(map, c, r, d) === M.KIND.wall,
  // (breakers and the vault's switches: in the staff's rooms and on the maintenance corridor's walls; not on the
  // platforms, in the passages or out in the ticket hall)
  breakerOk: (map, c, r) => { const sb = map.sb; if (!sb) return false; const i = r * map.cols + c; if (map.deep[i]) return false; return sb.kind[i] === sb.K.maint || (sb.kind[i] === sb.K.room && sb.roomAt[i] !== 0); },
  liftOk: (map, c, r) => Boolean(map.sb) && map.sb.kind[r * map.cols + c] !== map.sb.K.plat && ![0, 1, 2, 3].some((d) => inside(map, c + DIRS[d][0], r + DIRS[d][1]) && map.deep[(r + DIRS[d][1]) * map.cols + c + DIRS[d][0]]),
  vaultOk: (map, c, r) => Boolean(map.sb) && map.sb.kind[r * map.cols + c] !== map.sb.K.plat && ![0, 1, 2, 3].some((d) => inside(map, c + DIRS[d][0], r + DIRS[d][1]) && map.deep[(r + DIRS[d][1]) * map.cols + c + DIRS[d][0]]),
};

// ------------------------------------------------------------------ the furniture, and what's lying about
const WH = [0.86, 0.86, 0.84]; const DK = [0.05, 0.05, 0.06]; const STEEL = [0.55, 0.57, 0.6]; const WOOD = [0.4, 0.26, 0.14];
const RED = [0.65, 0.1, 0.08]; const BLU = [0.08, 0.2, 0.55]; const YEL = [0.85, 0.62, 0.06]; const GRN = [0.08, 0.36, 0.2];
const OWN = {
  newspapers: {
    name: 'bundle of newspapers', icon: '🗞️', size: [0.5, 0.3, 0.36], hp: 50, mat: 'card',
    col: [[0.82, 0.8, 0.74], [0.62, 0.6, 0.56], [0.55, 0.42, 0.25]],
    parts: [['box', 0, 0.075, 0, 0.48, 0.15, 0.34, 0], ['box', 0.01, 0.22, -0.01, 0.46, 0.14, 0.33, 1], ['box', 0, 0.15, 0, 0.5, 0.31, 0.02, 2], ['box', 0, 0.15, 0, 0.02, 0.31, 0.36, 2]],
  },
  holdall: {
    name: 'holdall', icon: '👜', size: [0.62, 0.34, 0.32], hp: 60, mat: 'card',
    col: [[0.12, 0.25, 0.45], DK, [0.75, 0.6, 0.2]],
    parts: [['box', 0, 0.16, 0, 0.6, 0.3, 0.3, 0], ['box', 0, 0.31, 0, 0.5, 0.02, 0.04, 1], ['box', -0.18, 0.34, 0, 0.03, 0.08, 0.03, 1], ['box', 0.18, 0.34, 0, 0.03, 0.08, 0.03, 1], ['box', 0, 0.16, 0.152, 0.22, 0.12, 0.004, 2]],
  },
  trolleycase: {
    name: 'wheelie case', icon: '🧳', size: [0.42, 1.0, 0.26], hp: 90, mat: 'plastic',
    col: [[0.6, 0.15, 0.2], DK, STEEL],
    parts: [['box', 0, 0.36, 0, 0.4, 0.62, 0.24, 0], ['box', 0, 0.36, 0, 0.42, 0.02, 0.26, 1], ['box', -0.1, 0.84, -0.1, 0.02, 0.36, 0.02, 2], ['box', 0.1, 0.84, -0.1, 0.02, 0.36, 0.02, 2], ['box', 0, 1.0, -0.1, 0.24, 0.03, 0.03, 1], ['cyl', -0.15, 0, -0.08, 0.03, 0.05, 1, 0.03, 8], ['cyl', 0.15, 0, -0.08, 0.03, 0.05, 1, 0.03, 8]],
  },
  barrier: {
    name: 'folding barrier', icon: '🚧', size: [0.7, 1.0, 0.5], hp: 80, mat: 'plastic',
    col: [[0.92, 0.55, 0.1], WH, DK],
    parts: [['box', 0, 0.5, -0.1, 0.7, 1.0, 0.03, 0, -0.18], ['box', 0, 0.5, 0.1, 0.7, 1.0, 0.03, 0, 0.18], ['box', 0, 0.75, -0.118, 0.6, 0.12, 0.004, 1, -0.18], ['box', 0, 0.45, -0.118, 0.6, 0.12, 0.004, 1, -0.18], ['box', 0, 1.0, 0, 0.66, 0.03, 0.05, 2]],
  },
  mopbucket: {
    name: 'mop bucket', icon: '🪣', size: [0.5, 1.2, 0.4], hp: 60, mat: 'plastic',
    col: [YEL, [0.3, 0.3, 0.32], [0.82, 0.8, 0.72], DK],
    parts: [['box', 0, 0.2, 0, 0.48, 0.32, 0.38, 0], ['box', 0, 0.37, -0.1, 0.4, 0.06, 0.12, 1], ['cyl', 0.06, 0.2, 0.06, 0.02, 1.0, 1, 0.02, 6], ['cyl', 0.06, 0.12, 0.06, 0.09, 0.12, 2, 0.06, 8], ...[[-0.2, -0.15], [0.2, -0.15], [-0.2, 0.15], [0.2, 0.15]].map(([x, z]) => ['cyl', x, 0, z, 0.03, 0.04, 3, 0.03, 6])],
  },
  // ---- the furniture (fixed)
  bench: {
    name: 'platform bench', icon: '🪑', size: [1.6, 0.82, 0.55], hp: 500, mat: 'metal', heavy: true, fixed: true,
    col: [[0.15, 0.35, 0.42], [0.2, 0.2, 0.22]],
    parts: [...[-0.53, 0, 0.53].flatMap((x) => [['box', x, 0.44, 0.02, 0.48, 0.04, 0.42, 0], ['box', x, 0.68, 0.23, 0.48, 0.34, 0.03, 0, -0.12]]), ...[-0.78, -0.27, 0.27, 0.78].map((x) => ['box', x, 0.22, 0.05, 0.05, 0.44, 0.45, 1])],
  },
  ticketmachine: {
    name: 'ticket machine', icon: '🎫', size: [1.0, 1.95, 0.62], hp: 700, mat: 'metal', heavy: true, fixed: true,
    col: [[0.12, 0.3, 0.45], [0.75, 0.77, 0.78], [0.3, 0.75, 0.85], DK, YEL, [0.85, 0.2, 0.15]],
    parts: [['box', 0, 0.97, 0, 1.0, 1.94, 0.6, 0], ['box', 0, 1.95, 0, 1.04, 0.06, 0.64, 1], ['box', 0, 1.35, 0.302, 0.6, 0.42, 0.004, 3], ['box', 0, 1.35, 0.305, 0.54, 0.36, 0.004, 2], ['box', -0.3, 0.95, 0.31, 0.18, 0.14, 0.02, 1], ['box', 0.25, 0.95, 0.31, 0.2, 0.05, 0.02, 3], ['box', 0, 0.5, 0.31, 0.5, 0.12, 0.02, 3], ['box', 0, 1.75, 0.305, 0.7, 0.12, 0.004, 4], ...[-0.15, 0, 0.15].map((x) => ['box', x, 1.02, 0.31, 0.08, 0.06, 0.02, 5])],
  },
  turnstile: {
    name: 'ticket gate', icon: '🚧', size: [0.36, 1.05, 1.1], hp: 500, mat: 'metal', heavy: true, fixed: true,
    col: [STEEL, [0.75, 0.77, 0.78], DK, [0.3, 0.8, 0.45], [0.85, 0.25, 0.2]],
    parts: [['box', 0, 0.5, 0, 0.32, 1.0, 1.06, 1], ['box', 0, 1.02, 0, 0.36, 0.04, 1.1, 0], ['box', 0, 1.05, 0.4, 0.2, 0.02, 0.2, 2], ['box', 0, 1.06, 0.4, 0.1, 0.004, 0.06, 3], ['box', 0, 1.06, -0.4, 0.1, 0.004, 0.06, 4], ['box', 0.2, 0.8, 0, 0.06, 0.4, 0.5, 2], ['box', -0.2, 0.8, 0, 0.06, 0.4, 0.5, 2]],
  },
  vending: {
    name: 'snack machine', icon: '🍫', size: [0.95, 1.85, 0.75], hp: 600, mat: 'metal', heavy: true, fixed: true,
    col: [[0.6, 0.12, 0.1], [0.85, 0.86, 0.86], [0.2, 0.22, 0.25], YEL, BLU, GRN, DK],
    parts: [['box', 0, 0.92, 0, 0.95, 1.84, 0.74, 0], ['box', -0.1, 1.05, 0.372, 0.6, 1.2, 0.004, 2], ...[0.6, 0.85, 1.1, 1.35, 1.6].flatMap((y, k) => [-0.3, -0.12, 0.06].map((x, j) => ['box', x - 0.1 + 0.1, y, 0.37, 0.12, 0.12, 0.02, 3 + ((k + j) % 3)])), ['box', 0.32, 1.1, 0.375, 0.16, 0.4, 0.004, 1], ['box', -0.1, 0.25, 0.375, 0.6, 0.16, 0.004, 6]],
  },
  desk: {
    name: 'desk', icon: '🗄️', size: [1.3, 1.05, 0.66], hp: 300, mat: 'wood', heavy: true, fixed: true,
    col: [[0.55, 0.45, 0.32], [0.45, 0.47, 0.5], DK, [0.25, 0.4, 0.3]],
    parts: [['box', 0, 0.74, 0, 1.3, 0.04, 0.66, 0], ['box', -0.46, 0.37, 0, 0.36, 0.72, 0.6, 1], ['box', 0.62, 0.37, 0, 0.04, 0.72, 0.6, 1], ['box', 0.15, 0.92, -0.15, 0.46, 0.3, 0.06, 2], ['box', 0.15, 0.92, -0.118, 0.42, 0.25, 0.004, 3], ['box', -0.35, 0.79, 0.08, 0.3, 0.06, 0.24, 1]],
  },
  lockers: {
    name: 'lockers', icon: '🗄️', size: [0.96, 1.9, 0.5], hp: 400, mat: 'metal', heavy: true, fixed: true,
    col: [[0.3, 0.38, 0.32], [0.22, 0.28, 0.24], STEEL],
    parts: [['box', 0, 0.95, 0, 0.96, 1.9, 0.5, 0], ...[-0.24, 0.24].flatMap((x) => [['box', x, 1.38, 0.252, 0.44, 0.86, 0.004, 1], ['box', x, 0.46, 0.252, 0.44, 0.86, 0.004, 1], ['box', x + 0.15, 1.38, 0.258, 0.04, 0.08, 0.01, 2], ['box', x + 0.15, 0.46, 0.258, 0.04, 0.08, 0.01, 2]])],
  },
  mtable: {
    name: 'mess table', icon: '☕', size: [1.4, 0.82, 0.8], hp: 300, mat: 'wood', heavy: true, fixed: true,
    col: [[0.6, 0.5, 0.36], STEEL, WH, [0.75, 0.2, 0.15]],
    parts: [['box', 0, 0.74, 0, 1.4, 0.04, 0.8, 0], ...[[-0.62, -0.32], [0.62, -0.32], [-0.62, 0.32], [0.62, 0.32]].map(([x, z]) => ['box', x, 0.36, z, 0.04, 0.72, 0.04, 1]), ['cyl', 0.3, 0.76, 0.1, 0.045, 0.1, 2, 0.04, 8], ['cyl', -0.25, 0.76, -0.1, 0.045, 0.1, 3, 0.04, 8]],
  },
  signaldesk: {
    name: 'signal desk', icon: '🚦', size: [1.7, 1.25, 0.8], hp: 700, mat: 'metal', heavy: true, fixed: true,
    col: [[0.55, 0.57, 0.55], [0.35, 0.37, 0.36], DK, [0.2, 0.8, 0.35], [0.85, 0.25, 0.2], YEL],
    parts: [['box', 0, 0.42, 0, 1.7, 0.84, 0.78, 0], ['box', 0, 0.88, 0.05, 1.72, 0.08, 0.72, 1, 0.25], ...[-0.6, -0.36, -0.12, 0.12, 0.36, 0.6].flatMap((x, k) => [['box', x, 0.93, 0.08, 0.08, 0.04, 0.08, 3 + (k % 3)], ['box', x, 0.92, 0.25, 0.05, 0.06, 0.05, 2]]), ['box', 0, 1.1, -0.3, 1.5, 0.3, 0.06, 2]],
  },
  shelves: {
    name: 'shelving', icon: '🗃️', size: [1.0, 1.9, 0.45], hp: 350, mat: 'metal', heavy: true, fixed: true,
    col: [STEEL, [0.7, 0.72, 0.72], [0.62, 0.46, 0.28], RED, YEL],
    parts: [...[[-0.48, -0.2], [0.48, -0.2], [-0.48, 0.2], [0.48, 0.2]].map(([x, z]) => ['box', x, 0.95, z, 0.04, 1.9, 0.04, 0]), ...[0.1, 0.55, 1.0, 1.45, 1.88].map((y) => ['box', 0, y, 0, 0.98, 0.025, 0.44, 1]), ['box', -0.2, 0.26, 0, 0.42, 0.3, 0.36, 2], ['box', 0.25, 0.7, 0, 0.36, 0.26, 0.34, 3], ['box', -0.18, 1.15, 0, 0.5, 0.26, 0.36, 2], ['box', 0.2, 1.6, 0, 0.4, 0.26, 0.34, 4]],
  },
};

/** Where the map puts its furniture (objects.place): benches along the platforms' back walls, a snack machine now and
 *  then; the ticket gates in a line across the ticket hall (lanes a metre wide between them) and the ticket machines
 *  along its walls on the way-out side; the mess room's table and lockers, the signal room's desk, desks in the offices,
 *  shelving in the stores, lockers in the locker room. */
function furnish(map, rnd) {
  const out = []; const sb = map.sb; if (!sb) return out;
  const n = map.cols; const K = sb.K; const s = sb.s;
  const SZ = (k) => (OWN[k] ? OWN[k].size : [0.6, 1, 0.6]);
  const wallOn = (c, r, d) => M.wallAt(map, c, r, d) && M.edgeKind(map, c, r, d) === M.KIND.wall;
  const put = (c, r, d, k, along = 0, out2 = 0) => {
    const sz = SZ(k); const [dx, dz] = DIRS[d]; const off = C / 2 - HW - sz[2] / 2 - 0.04 - out2; const ax = d % 2 ? [0, 1] : [1, 0];
    out.push({ k, x: (c + 0.5) * C + dx * off + ax[0] * along, z: (r + 0.5) * C + dz * off + ax[1] * along, yaw: BACK[d] });
  };
  const back = IN(s);
  // the platform: a bench against the back wall in most cells (not where a way through is), a snack machine now and then
  for (let a = 0; a < n; a++) {
    const [c, r] = sideCell(n, s, 0, a);
    if (!wallOn(c, r, back)) continue;
    const p = rnd(); if (p < 0.45) put(c, r, back, 'bench', (rnd() - 0.5) * 0.4); else if (p < 0.55) put(c, r, back, 'vending', (rnd() - 0.5) * 0.6);
  }
  // the old platforms: a bench or two against their back walls
  const B0 = sb.box;
  for (const k of [B0.k - 1, B0.k + 1]) for (let a = B0.a0; a <= B0.a1; a++) {
    const [c, r] = sideCell(n, s, k, a); const d = k === B0.k - 1 ? (back + 2) % 4 : back;
    if (wallOn(c, r, d) && rnd() < 0.35) put(c, r, d, 'bench', (rnd() - 0.5) * 0.4);
  }
  // the ticket hall: gates across it between the paid side (toward the platforms) and the way-out side
  const Hh = sb.hall;
  {
    const line = Hh.k0 + 1; const S = Hh.aw * C - 2 * HW; const m = Math.max(2, Math.floor(S / 1.45) - 1);
    for (let j = 1; j <= m; j++) {
      const t = Hh.a0 * C + HW + (j * S) / (m + 1);
      // (the line between the hall's first and second rows from the station: in world space)
      const [c0, r0] = sideCell(n, s, line, Hh.a0); const lx = s === 1 ? (c0 + 1) * C : s === 3 ? c0 * C : null; const lz = s === 0 ? r0 * C : s === 2 ? (r0 + 1) * C : null;
      if (s % 2 === 0) out.push({ k: 'turnstile', x: t, z: lz, yaw: 0 }); else out.push({ k: 'turnstile', x: lx, z: t, yaw: Math.PI / 2 });
    }
    // ticket machines against the walls on the way-out side
    for (let k = Hh.k0 + 2; k <= Hh.k0 + 3; k++) for (let a = Hh.a0; a < Hh.a0 + Hh.aw; a++) {
      const [c, r] = sideCell(n, s, k, a); const ws = [0, 1, 2, 3].filter((d) => wallOn(c, r, d) && d !== back && d !== (back + 2) % 4);
      if (ws.length && rnd() < 0.8) put(c, r, ws[0], 'ticketmachine'); else if (wallOn(c, r, back) && rnd() < 0.3 && !(map.exit && map.exit.c === c && map.exit.r === r)) put(c, r, back, 'ticketmachine', (rnd() - 0.5) * 0.6); // (the outside wall: the way out's)
    }
  }
  for (const rm of map.rooms) {
    if (rm.kind === 'ticket') continue;
    const isDoor = (c, r) => rm.doors.some(([a, b]) => a === c && b === r);
    for (let r = rm.r0; r < rm.r0 + rm.h; r++) for (let c = rm.c0; c < rm.c0 + rm.w; c++) {
      if (isDoor(c, r)) continue;
      const ws = [0, 1, 2, 3].filter((d) => wallOn(c, r, d)); if (!ws.length) continue;
      const d = ws[Math.floor(rnd() * ws.length)]; const pick = rnd();
      const k = { mess: pick < 0.35 ? 'mtable' : pick < 0.6 ? 'lockers' : null, signal: pick < 0.6 ? 'signaldesk' : null, office: pick < 0.55 ? 'desk' : pick < 0.7 ? 'shelves' : null, store: pick < 0.65 ? 'shelves' : null, lockers: pick < 0.7 ? 'lockers' : null, cleaner: pick < 0.4 ? 'shelves' : null }[rm.kind];
      if (!k || rnd() < 0.2) continue;
      put(c, r, d, k, (rnd() - 0.5) * Math.max(0, C - SZ(k)[0] - 0.4));
    }
  }
  return out;
}

// ------------------------------------------------------------------ the pictures (canvas)
const SIGNS = ['LANTERN ROW', 'WAY OUT', 'PLATFORM 1', 'PLATFORMS 3 & 4', 'TICKETS', 'STAFF ONLY', 'KEEP CLEAR', 'NOT IN SERVICE', 'MIND THE GAP', 'STAND BEHIND THE FENCE', 'SIGNAL ROOM', 'MESS ROOM', 'OFFICE', 'STORE', 'CLOSED', 'NO ENTRY'];
const SIGN_OF = { signal: 10, mess: 11, office: 12, store: 13, lockers: 5, cleaner: 5 };
function signsTex(lib) {
  return lib.canvas('sb-signs', [512, 512], (g, w, h) => {
    const sw = w / 2; const sh = h / 8;
    SIGNS.forEach((t, k) => {
      const x = (k % 2) * sw; const y = Math.floor(k / 2) * sh;
      g.save(); g.beginPath(); g.rect(x, y, sw, sh); g.clip();
      const name = k === 0; const warn = k >= 6 && k <= 9 || k >= 14;
      g.fillStyle = name ? '#1f5a4a' : warn ? '#e8c21e' : '#1b2a44'; g.fillRect(x + 2, y + 2, sw - 4, sh - 4);
      if (name) { g.fillStyle = '#e8f0ea'; g.fillRect(x + 2, y + sh - 12, sw - 4, 6); }
      g.fillStyle = warn ? '#151515' : '#f2f2ec';
      let fs = 30; g.font = `bold ${fs}px Arial, sans-serif, "Noto Color Emoji"`; while (fs > 11 && g.measureText(t).width > sw - 18) { fs -= 1; g.font = `bold ${fs}px Arial, sans-serif, "Noto Color Emoji"`; }
      g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(t, x + sw / 2, y + sh / 2 - (name ? 3 : 0));
      g.restore();
    });
  });
}
const signUV = (k) => { const u0 = (k % 2) * 0.5; const row = Math.floor(k / 2); return [u0, 1 - (row + 1) / 8, u0 + 0.5, 1 - row / 8]; };
/** The line map: a made-up line, its stations as ticks, LANTERN ROW circled. */
function lineMapTex(lib) {
  return lib.canvas('sb-linemap', [512, 192], (g, w, h) => {
    g.fillStyle = '#f2f0e8'; g.fillRect(0, 0, w, h); g.strokeStyle = '#1f7a6a'; g.lineWidth = 10; g.beginPath(); g.moveTo(30, 110); g.lineTo(w - 30, 110); g.stroke();
    g.font = 'bold 13px Arial, sans-serif, "Noto Color Emoji"'; g.textAlign = 'center';
    const st = ['OWLSEND', 'MOTHFIELD', 'LANTERN ROW', 'DIMWATER', 'STILLCROSS', 'FARLOW GN']; st.forEach((t, k) => { const x = 40 + k * ((w - 80) / (st.length - 1)); g.fillStyle = '#1f7a6a'; g.fillRect(x - 3, 94, 6, 16); g.fillStyle = '#20202a'; g.fillText(t, x, 80 - (k % 2) * 18); if (k === 2) { g.strokeStyle = '#c83a2a'; g.lineWidth = 3; g.beginPath(); g.arc(x, 110, 12, 0, TAU); g.stroke(); g.strokeStyle = '#1f7a6a'; g.lineWidth = 10; } });
    g.fillStyle = '#20202a'; g.font = 'bold 18px Arial, sans-serif, "Noto Color Emoji"'; g.fillText('THE LANTERN LINE', w / 2, 30);
  });
}
/** Made-up posters for the tunnel's far wall and the passages. */
function posterTex(lib) {
  return lib.canvas('sb-posters', [512, 256], (g, w, h, r) => {
    const P = [['#2a7fa8', 'VISIT SUNNY BAY'], ['#c8642a', 'LATE NIGHT TOAST'], ['#3a8a4a', 'THE FERN FESTIVAL'], ['#7a3a8a', 'BOOKS ON THE LINE']];
    P.forEach(([bg, t], k) => {
      const x = (k % 2) * (w / 2); const y = Math.floor(k / 2) * (h / 2); g.fillStyle = bg; g.fillRect(x + 4, y + 4, w / 2 - 8, h / 2 - 8);
      g.fillStyle = 'rgba(255,255,255,0.25)'; g.beginPath(); g.arc(x + w / 4, y + h / 4 - 8, 32 + r() * 10, 0, TAU); g.fill();
      g.fillStyle = '#fff8ea'; g.font = 'bold 22px Arial, sans-serif, "Noto Color Emoji"'; g.textAlign = 'center'; g.fillText(t, x + w / 4, y + h / 2 - 22);
    });
  });
}
/** A chain-link fence panel (alpha). */
function meshTex(lib) {
  return lib.canvas('sb-mesh', 64, (g, w) => {
    g.clearRect(0, 0, w, w); g.strokeStyle = 'rgba(200,205,210,1)'; g.lineWidth = 2.5;
    for (let k = -w; k < w * 2; k += 16) { g.beginPath(); g.moveTo(k, 0); g.lineTo(k + w, w); g.stroke(); g.beginPath(); g.moveTo(k + w, 0); g.lineTo(k, w); g.stroke(); }
  }, { repeat: true });
}
function blobTex(lib) {
  return lib.canvas('sb-blob', 64, (g, w) => { const grd = g.createRadialGradient(w / 2, w / 2, 1, w / 2, w / 2, w / 2); grd.addColorStop(0, 'rgba(255,255,255,1)'); grd.addColorStop(0.5, 'rgba(255,255,255,0.4)'); grd.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = grd; g.fillRect(0, 0, w, w); });
}

// ------------------------------------------------------------------ shared: the tunnel, the boards, the trains
/** A point by the platform's tunnel: `along` it (m from the level's corner), `out` beyond the fence, y up. */
function tunnelP(map, along, out, y) { const s = map.sb.s; return s === 0 ? [along, y, -out] : s === 2 ? [along, y, map.D + out] : s === 1 ? [map.W + out, y, along] : [-out, y, along]; }
/** The departure boards: one hanging over the middle of each stretch of platform, one over each old platform
 *  ({ x, y, z, yaw: facing along the platform }). */
function boardsOf(map) {
  const sb = map.sb; if (!sb) return []; const n = map.cols; const s = sb.s; const yaw = s % 2 === 0 ? Math.PI / 2 : 0; const out = [];
  for (const g of sb.segs) { const a = Math.floor((g.a0 + g.a1) / 2); const [c, r] = sideCell(n, s, 0, a); out.push({ x: (c + 0.5) * C, y: 2.45, z: (r + 0.5) * C, yaw }); }
  for (const k of [sb.box.k - 1, sb.box.k + 1]) { const a = Math.floor((sb.box.a0 + sb.box.a1) / 2); const [c, r] = sideCell(n, s, k, a); out.push({ x: (c + 0.5) * C, y: 2.45, z: (r + 0.5) * C, yaw, old: true }); }
  return out;
}
/** The trains (the server's clock and the seed: everyone sees the same one): every 70 s, most of the time, one comes
 *  through without stopping, this way or that. Returns { t (ms since it entered the tunnel's near end; negative: still
 *  coming), dir, w } for the one coming or passing, or null. */
const TRAIN = { every: 70_000, chance: 0.8, speed: 21, cars: 4, car: 13.5, warn: 9000 };
function trainAt(map, now) {
  const s = map.seed % 1000003; const len = ((map.cols * C + 120 + TRAIN.cars * TRAIN.car) / TRAIN.speed) * 1000;
  for (const w of [Math.floor(now / TRAIN.every) + 1, Math.floor(now / TRAIN.every), Math.floor(now / TRAIN.every) - 1]) {
    if (hash2(s, w, 901) > TRAIN.chance) continue;
    const at = w * TRAIN.every + 14000 + hash2(s, w, 902) * (TRAIN.every - len - 24000);
    if (now >= at - TRAIN.warn && now < at + len) return { t: now - at, dir: hash2(s, w, 903) < 0.5 ? 1 : -1, w, len };
  }
  return null;
}
/** When the next one comes through (ms from now), for the boards. */
function nextTrain(map, now) {
  const s = map.seed % 1000003; const len = ((map.cols * C + 120 + TRAIN.cars * TRAIN.car) / TRAIN.speed) * 1000;
  for (let w = Math.floor(now / TRAIN.every) - 1; w < Math.floor(now / TRAIN.every) + 6; w++) {
    if (hash2(s, w, 901) > TRAIN.chance) continue;
    const at = w * TRAIN.every + 14000 + hash2(s, w, 902) * (TRAIN.every - len - 24000);
    if (at + len > now) return at - now;
  }
  return 9e9;
}

// ------------------------------------------------------------------ decorations
function stationProps(K) {
  const { onFace, faceYaw, spans, plate, cellLit, glowMaterial, puddles, puddleMat } = K;
  return {
    materials(T, lib, U) {
      const col = (c, o = {}) => cellLit(new T.MeshStandardMaterial({ color: c, roughness: 0.6, metalness: 0.15, vertexColors: true, ...o }), U);
      return {
        plain: { m: col(0xffffff), shadow: true },
        steel: { m: col(0xffffff, { roughness: 0.35, metalness: 0.8 }), shadow: true },
        rough: { m: col(0xffffff, { roughness: 0.95, metalness: 0 }) },
        mesh: { m: cellLit(new T.MeshStandardMaterial({ map: meshTex(lib), transparent: true, alphaTest: 0.4, side: T.DoubleSide, roughness: 0.4, metalness: 0.6 }), U) },
        signs: { m: cellLit(new T.MeshStandardMaterial({ map: signsTex(lib), roughness: 0.45 }), U) },
        linemap: { m: cellLit(new T.MeshStandardMaterial({ map: lineMapTex(lib), roughness: 0.4 }), U) },
        posters: { m: cellLit(new T.MeshStandardMaterial({ map: posterTex(lib), roughness: 0.6 }), U) },
        stripe: { m: col(0xffffff, { roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 }), order: 1 },
        puddle: { m: puddleMat(T, lib, U, 0x5a6062, 0.55), order: 1 },
        lamp: { m: glowMaterial(T, U, lib.frost(), { color: 0xfff0d0, gain: 2.4, dim: [0.25, 0.22, 0.18] }) },
        signal: { m: glowMaterial(T, U, lib.frost(), { color: 0xff3a2a, gain: 1.5, dim: [0.6, 0.1, 0.08] }) },
      };
    },
    fixed(X) {
      const { map, B, h } = X; const sb = map.sb; if (!sb) return;
      const n = map.cols; const s = sb.s; const Lm = n * C; const P = (a, o, y) => tunnelP(map, a, o, y);
      const yawT = s % 2 === 0 ? 0 : Math.PI / 2;
      // ---- the tunnel beyond the platform's fence (and on past both ends of the station, into the dark): the platform's
      // edge and its face down to the track bed, ballast, sleepers, rails, the far wall with its cables and posters, the roof
      for (let a = -30; a < Lm + 30; a += C) {
        const mid = a + C / 2; const p = P(mid, TUN.wall / 2, BED); const inStation = a >= 0 && a < Lm;
        B.at('rough', p[0], p[2]).box(p[0], BED - 0.05, p[2], C, 0.1, TUN.wall, { yaw: yawT, col: [0.16, 0.15, 0.14] });
        if (inStation) { const f = P(mid, 0.05, BED / 2); B.at('plain', f[0], f[2]).box(f[0], BED / 2, f[2], C, -BED, 0.1, { yaw: yawT, col: [0.18, 0.18, 0.19] }); }
        else { const f = P(mid, 0.05, 1.25); B.at('rough', f[0], f[2]).box(f[0], 1.25, f[2], C, 4.7, 0.2, { yaw: yawT, col: [0.1, 0.1, 0.1] }); }
        for (let t = a + 0.35; t < a + C; t += 0.7) { const q = P(t, TUN.track, BED + 0.06); B.at('rough', q[0], q[2]).box(q[0], BED + 0.06, q[2], 0.22, 0.12, 2.5, { yaw: yawT, col: [0.25, 0.2, 0.16] }); }
        for (const o of [TUN.track - 0.72, TUN.track + 0.72]) { const q = P(mid, o, BED + 0.18); B.at('steel', q[0], q[2]).box(q[0], BED + 0.18, q[2], C, 0.12, 0.07, { yaw: yawT, col: [0.5, 0.48, 0.45] }); }
        { const q = P(mid, TUN.track + 1.45, BED + 0.25); B.at('plain', q[0], q[2]).box(q[0], BED + 0.25, q[2], C, 0.08, 0.2, { yaw: yawT, col: [0.75, 0.6, 0.12] }); }
        const w = P(mid, TUN.wall, (BED + TUN.roof) / 2); B.at('rough', w[0], w[2]).box(w[0], (BED + TUN.roof) / 2, w[2], C, TUN.roof - BED, 0.2, { yaw: yawT, col: inStation ? [0.42, 0.4, 0.36] : [0.14, 0.14, 0.14] });
        const rf = P(mid, TUN.wall / 2, TUN.roof); B.at('rough', rf[0], rf[2]).box(rf[0], TUN.roof, rf[2], C, 0.12, TUN.wall + 0.2, { yaw: yawT, col: [0.12, 0.12, 0.12] });
        for (const [y, rr] of [[2.6, 0.05], [2.4, 0.04], [2.25, 0.035]]) { const q0 = P(a, TUN.wall - 0.12, y); const q1 = P(a + C, TUN.wall - 0.12, y); B.at('plain', q0[0], q0[2]).cyl(q0, q1, rr, { segs: 6, col: [0.08, 0.08, 0.09] }); }
        if (inStation && h(Math.round(a), 7) < 0.4) { const q = P(mid, TUN.wall - 0.1, 1.4); const run = s % 2 === 0 ? { along: 'x', line: q[2], n: [0, s === 0 ? 1 : -1], s0: 0, s1: 0, holes: [] } : { along: 'z', line: q[0], n: [s === 1 ? -1 : 1, 0], s0: 0, s1: 0, holes: [] }; const k = Math.floor(h(Math.round(a), 8) * 4); plate(B, 'posters', run, s % 2 === 0 ? q[0] : q[2], 1.4, 1.6, 1.0, 0, [(k % 2) * 0.5, 1 - (Math.floor(k / 2) + 1) / 2, (k % 2) * 0.5 + 0.5, 1 - Math.floor(k / 2) / 2]); }
        if (!inStation && h(Math.round(a + 99), 9) < 0.15) { const q = P(mid, TUN.wall - 0.15, 2.0); B.at('signal', q[0], q[2]).box(q[0], 2.0, q[2], 0.08, 0.08, 0.08); }
      }
      // ---- the platform's edge: the fence (posts, chain-link), a yellow line, the tactile strip, MIND THE GAP
      for (let a = 0; a < n; a++) {
        const [c, r] = sideCell(n, s, 0, a); if (!M.wallAt(map, c, r, s)) continue;
        const a0 = a * C; const mid = a0 + C / 2;
        const f = P(mid, -0.06, 0.7); B.at('mesh', f[0], f[2]).box(f[0], 0.72, f[2], C, 1.3, 0.004, { yaw: yawT, whole: false, m: 0.5 });
        const pz = P(a0, -0.06, 0.7); B.at('steel', pz[0], pz[2]).box(pz[0], 0.7, pz[2], 0.06, 1.4, 0.06, { col: [0.4, 0.42, 0.44] });
        const rl = P(mid, -0.06, 1.38); B.at('steel', rl[0], rl[2]).box(rl[0], 1.38, rl[2], C, 0.05, 0.06, { yaw: yawT, col: [0.85, 0.65, 0.1] });
        const yl = P(mid, -0.45, 0.004); B.at('stripe', yl[0], yl[2]).box(yl[0], 0.004, yl[2], C, 0.006, 0.08, { yaw: yawT, col: [0.85, 0.65, 0.08] });
        const tc = P(mid, -0.25, 0.006); B.at('stripe', tc[0], tc[2]).box(tc[0], 0.006, tc[2], C, 0.01, 0.3, { yaw: yawT, col: [0.6, 0.55, 0.42] });
        if (a % 3 === 1) {
          // MIND THE GAP, painted on the floor, read standing on the platform facing the edge
          const [u0, v0, u1, v1] = signUV(8); const q = [P(mid - 0.7, -0.6, 0.008), P(mid + 0.7, -0.6, 0.008), P(mid + 0.7, -0.92, 0.008), P(mid - 0.7, -0.92, 0.008)];
          const flip = s === 2 || s === 3; // (so it reads left to right from the platform)
          B.at('signs', q[0][0], q[0][2]).quad(q, [0, 1, 0], flip ? [[u0, v1], [u1, v1], [u1, v0], [u0, v0]] : [[u1, v1], [u0, v1], [u0, v0], [u1, v0]]);
        }
      }
      // ---- the old track's pit: its walls, the bed, sleepers and rails, a tunnel mouth at each end, an old trolley
      const Bx = sb.box; const al = ALONG(s);
      for (let a = Bx.a0; a <= Bx.a1; a++) {
        const [c, r] = sideCell(n, s, Bx.k, a); const x0 = c * C; const z0 = r * C; const cx = x0 + C / 2; const cz = z0 + C / 2; const axx = al === 1;
        B.at('rough', cx, cz).box(cx, BED - 0.05, cz, C, 0.1, C, { col: [0.16, 0.15, 0.14] });
        for (let t = 0.35; t < C; t += 0.7) B.at('rough', cx, cz).box(axx ? x0 + t : cx, BED + 0.06, axx ? cz : z0 + t, axx ? 0.22 : 2.2, 0.12, axx ? 2.2 : 0.22, { col: [0.25, 0.2, 0.16] });
        for (const o of [-0.72, 0.72]) B.at('steel', cx, cz).box(axx ? cx : cx + o, BED + 0.18, axx ? cz + o : cz, axx ? C : 0.07, 0.12, axx ? 0.07 : C, { col: [0.42, 0.36, 0.3] });
        for (let d = 0; d < 4; d++) {
          const c2 = c + DIRS[d][0]; const r2 = r + DIRS[d][1]; if (inside(map, c2, r2) && map.deep[r2 * n + c2]) continue;
          const [dx, dz] = DIRS[d]; const ex = cx + dx * C / 2; const ez = cz + dz * C / 2; const yaw = d % 2 ? Math.PI / 2 : 0;
          B.at('plain', ex, ez).box(ex - dx * 0.05, BED / 2, ez - dz * 0.05, C, -BED, 0.1, { yaw, col: [0.2, 0.2, 0.21] });
          if (!M.wallAt(map, c, r, d)) {
            // a platform's edge: the coping, a yellow line
            B.at('plain', ex, ez).box(ex + dx * 0.2, 0.01, ez + dz * 0.2, C, 0.02, 0.4, { yaw, col: [0.7, 0.68, 0.62] });
            B.at('stripe', ex, ez).box(ex + dx * 0.5, 0.004, ez + dz * 0.5, C, 0.006, 0.08, { yaw, col: [0.85, 0.65, 0.08] });
          } else {
            // a tunnel mouth: a dark arch in the end wall from the bed up, the rails running into it
            B.at('plain', ex, ez).box(ex - dx * 0.13, (BED + 2.4) / 2, ez - dz * 0.13, 2.1, 2.4 - BED, 0.02, { yaw, col: [0.015, 0.015, 0.02] });
            B.at('rough', ex, ez).box(ex - dx * 0.14, 2.55, ez - dz * 0.14, 2.4, 0.3, 0.06, { yaw, col: [0.3, 0.28, 0.25] });
            for (const sg of [-1, 1]) { const jx = ex - dx * 0.14 + (yaw ? 0 : sg * 1.12); const jz = ez - dz * 0.14 + (yaw ? sg * 1.12 : 0); B.at('rough', jx, jz).box(jx, (BED + 2.4) / 2, jz, yaw ? 0.06 : 0.16, 2.4 - BED, yaw ? 0.16 : 0.06, { col: [0.3, 0.28, 0.25] }); }
          }
        }
        if (a === Bx.a0 + 1) { B.at('steel', cx, cz).box(cx, BED + 0.55, cz, axx ? 1.6 : 1.1, 0.08, axx ? 1.1 : 1.6, { col: [0.45, 0.3, 0.12] }); for (const [ox, oz] of [[-0.6, -0.4], [0.6, -0.4], [-0.6, 0.4], [0.6, 0.4]]) B.at('steel', cx, cz).cyl([cx + (axx ? ox : oz), BED + 0.3, cz + (axx ? oz : ox)], [cx + (axx ? ox : oz), BED + 0.5, cz + (axx ? oz : ox)], 0.12, { segs: 10, col: [0.2, 0.2, 0.2] }); }
      }
      // ---- the stairs down to the closed platforms: steps into the dark, handrails, a locked gate at the bottom
      for (const st of sb.stairs) {
        const { c, r } = st; const x0 = c * C; const z0 = r * C; const cx = x0 + C / 2; const cz = z0 + C / 2;
        // (down from the side that opens onto the hall, toward the wall opposite it)
        const from = [0, 1, 2, 3].find((d) => !M.wallAt(map, c, r, d) && inside(map, c + DIRS[d][0], r + DIRS[d][1]) && !map.deep[(r + DIRS[d][1]) * n + c + DIRS[d][0]]) ?? 0;
        const [fx, fz] = DIRS[from]; const ux = -fx; const uz = -fz; const yaw = from % 2 ? Math.PI / 2 : 0;
        for (let d = 0; d < 4; d++) { const [dx, dz] = DIRS[d]; const ex = cx + dx * C / 2; const ez = cz + dz * C / 2; B.at('plain', ex, ez).box(ex - dx * 0.05, -1.4, ez - dz * 0.05, C, 2.8, 0.1, { yaw: d % 2 ? Math.PI / 2 : 0, col: [0.55, 0.52, 0.45] }); }
        for (let k = 0; k < 9; k++) { const t = 0.15 + k * 0.26; const y = -0.2 - k * 0.27; B.at('plain', cx, cz).box(cx + fx * (C / 2 - t), (y - 2.8) / 2, cz + fz * (C / 2 - t), from % 2 ? 0.26 : 2.2, y + 2.8, from % 2 ? 2.2 : 0.26, { col: [0.5, 0.48, 0.44] }); }
        for (const sg of [-1, 1]) { const ox = (from % 2 ? 0 : sg * 1.05); const oz = (from % 2 ? sg * 1.05 : 0); B.at('steel', cx, cz).cyl([cx + fx * C / 2 + ox, 0.9, cz + fz * C / 2 + oz], [cx - fx * 0.3 + ox, -1.6, cz - fz * 0.3 + oz], 0.025, { segs: 6 }); }
        const g0 = [cx + ux * (C / 2 - 0.12), -1.6, cz + uz * (C / 2 - 0.12)];
        for (let t = -1.0; t <= 1.01; t += 0.2) B.at('steel', g0[0], g0[2]).cyl([g0[0] + (yaw ? 0 : t), -2.8, g0[2] + (yaw ? t : 0)], [g0[0] + (yaw ? 0 : t), -0.4, g0[2] + (yaw ? t : 0)], 0.015, { segs: 5, col: [0.3, 0.3, 0.32] });
        // (a barrier across its top: two posts and a bar, CLOSED)
        { const ex = cx + fx * (C / 2 - 0.1); const ez = cz + fz * (C / 2 - 0.1); for (const sg of [-1, 1]) { const px = ex + (from % 2 ? 0 : sg * 1.0); const pz = ez + (from % 2 ? sg * 1.0 : 0); B.at('steel', px, pz).cyl([px, 0, pz], [px, 1.0, pz], 0.03, { segs: 8 }); } B.at('plain', ex, ez).box(ex, 0.85, ez, from % 2 ? 0.04 : 2.0, 0.08, from % 2 ? 2.0 : 0.04, { col: [0.8, 0.15, 0.1] }); }
        // (and round its top on the hall's side: a rail)
        for (let d = 0; d < 4; d++) { if (M.wallAt(map, c, r, d) || d === from) continue; const [dx, dz] = DIRS[d]; const ex = cx + dx * (C / 2 - 0.05); const ez = cz + dz * (C / 2 - 0.05); B.at('steel', ex, ez).box(ex, 1.0, ez, d % 2 ? 0.05 : C, 0.05, d % 2 ? C : 0.05, { col: [0.6, 0.62, 0.64] }); B.at('steel', ex, ez).box(ex, 0.5, ez, d % 2 ? 0.03 : C, 1.0, d % 2 ? C : 0.03, { col: [0.45, 0.47, 0.5] }); }
      }
      // ---- the departure boards' housings (the screens are the fx's)
      for (const b of boardsOf(map)) {
        B.at('plain', b.x, b.z).box(b.x, b.y, b.z, b.yaw ? 0.16 : 1.5, 0.5, b.yaw ? 1.5 : 0.16, { col: [0.1, 0.1, 0.11] });
        for (const sg of [-0.55, 0.55]) { const ox = b.yaw ? 0 : sg; const oz = b.yaw ? sg : 0; B.at('steel', b.x, b.z).cyl([b.x + ox, M.ceilOf(map), b.z + oz], [b.x + ox, b.y + 0.25, b.z + oz], 0.012, { segs: 5 }); }
      }
      // ---- puddles where it's wet; drips from the ceiling over them
      puddles(X, 'puddle', 0.4);
      eachCell(map, (c, r, i) => { if (map.damp[i] >= 0.5 && h(i, 41) < 0.55) X.emitters.push({ kind: 'drip', at: [(c + 0.3 + h(i, 42) * 0.4) * C, M.ceilOf(map) - 0.02, (r + 0.3 + h(i, 43) * 0.4) * C], n: [0, -1, 0], phase: h(i, 44) }); });
    },
    walls(X) {
      const { map, h, B } = X; const sb = map.sb; if (!sb) return;
      const K2 = sb.K; const n = map.cols;
      const named = new Set();
      for (const run of X.runs) {
        const len = run.s1 - run.s0; const [c0, r0] = run.cells[0]; const i0 = r0 * n + c0; const kd = sb.kind[i0]; const mid = (run.s0 + run.s1) / 2; const yaw = faceYaw(run);
        const rk = sb.roomAt[i0]; const rm = rk >= 0 ? map.rooms[rk] : null;
        if (kd === K2.plat || kd === K2.old) {
          // the station's name boards along the back walls, a bench line, posters
          if (len > 1.6 && h(run.id, 2) < 0.6) plate(B, 'signs', run, mid, 2.05, 1.5, 0.36, 0.012, signUV(0));
          else if (len > 1.6 && h(run.id, 3) < 0.5) plate(B, 'posters', run, mid, 1.5, 1.4, 0.9, 0.012, [Math.floor(h(run.id, 4) * 2) * 0.5, h(run.id, 5) < 0.5 ? 0 : 0.5, Math.floor(h(run.id, 4) * 2) * 0.5 + 0.5, h(run.id, 5) < 0.5 ? 0.5 : 1]);
          if (kd === K2.old && len > 1.6 && h(run.id, 6) < 0.4) plate(B, 'signs', run, run.s0 + 0.9, 2.5, 1.2, 0.24, 0.012, signUV(7));
          continue;
        }
        if (kd === K2.maint) {
          // cable trays, conduit, a fuse box, KEEP CLEAR
          for (const [a, b] of spans(run.s0 + 0.1, run.s1 - 0.1, run.holes, 0.5)) { const p = onFace(run, (a + b) / 2, 2.55, 0.15); B.at('steel', p[0], p[2]).box(p[0], p[1], p[2], b - a, 0.04, 0.28, { yaw, col: [0.45, 0.46, 0.44] }); for (const [y, rr, cc] of [[2.62, 0.035, [0.1, 0.1, 0.11]], [2.6, 0.03, [0.55, 0.2, 0.1]], [2.3, 0.045, [0.3, 0.32, 0.3]]]) { const q0 = onFace(run, a, y, 0.08 + rr); const q1 = onFace(run, b, y, 0.08 + rr); B.at('plain', q0[0], q0[2]).cyl(q0, q1, rr, { segs: 6, col: cc }); } }
          if (len > 1.2 && h(run.id, 7) < 0.3) { const p = onFace(run, mid, 1.5, 0.08); B.at('plain', p[0], p[2]).box(p[0], p[1], p[2], 0.45, 0.6, 0.16, { yaw, col: [0.5, 0.52, 0.5] }); }
          if (len > 1.6 && h(run.id, 8) < 0.25) plate(B, 'signs', run, mid, 1.9, 0.9, 0.22, 0.01, signUV(6));
          continue;
        }
        if (kd === K2.pass) {
          if (len > 1.8 && h(run.id, 9) < 0.18) plate(B, 'posters', run, mid, 1.5, 1.2, 0.8, 0.012, [0, 0, 0.5, 0.5]);
          else if (len > 1.6 && h(run.id, 10) < 0.22) plate(B, 'signs', run, mid, 2.3, 1.0, 0.24, 0.01, signUV(h(run.id, 11) < 0.5 ? 1 : 2));
          continue;
        }
        if (!rm) continue;
        if (rm.kind === 'ticket') {
          if (!named.has('map') && len > 2) { named.add('map'); plate(B, 'linemap', run, mid, 1.6, 2.2, 0.82, 0.012); const p = onFace(run, mid, 1.6, 0.006); B.at('plain', p[0], p[2]).box(p[0], p[1], p[2], 2.3, 0.92, 0.012, { yaw, col: [0.12, 0.12, 0.14] }); }
          else if (!named.has('office') && len > 2) {
            named.add('office');
            // the ticket office: a window with its blind down, a counter ledge, TICKETS over it
            const p = onFace(run, mid, 1.35, 0.01); B.at('plain', p[0], p[2]).box(p[0], p[1], p[2], 1.5, 0.95, 0.02, { yaw, col: [0.55, 0.56, 0.5] });
            const q = onFace(run, mid, 0.95, 0.16); B.at('plain', q[0], q[2]).box(q[0], q[1], q[2], 1.6, 0.05, 0.32, { yaw, col: [0.4, 0.3, 0.2] });
            plate(B, 'signs', run, mid, 2.15, 1.0, 0.24, 0.012, signUV(4));
          } else if (len > 1.6 && h(run.id, 12) < 0.4) plate(B, 'signs', run, mid, 2.3, 1.0, 0.24, 0.012, signUV(1));
          continue;
        }
        if (!named.has(rm) && len > 1.4 && SIGN_OF[rm.kind] != null) { named.add(rm); plate(B, 'signs', run, mid, 2.2, 0.9, 0.22, 0.01, signUV(SIGN_OF[rm.kind])); }
        if (rm.kind === 'signal' && len > 1.6 && h(run.id, 13) < 0.6) { plate(B, 'linemap', run, mid, 1.7, Math.min(2.2, len - 0.3), 0.7, 0.012); }
      }
      // the stairs' sign, over the top of them
      for (const st of sb.stairs) for (let d = 0; d < 4; d++) {
        if (!M.wallAt(map, st.c, st.r, d) || M.edgeKind(map, st.c, st.r, d) !== M.KIND.wall) continue;
        const [dx, dz] = DIRS[d]; const run = d % 2 ? { along: 'z', line: (st.c + 0.5) * C + dx * (C / 2 - HW), n: [-dx, 0], s0: 0, s1: 0, holes: [] } : { along: 'x', line: (st.r + 0.5) * C + dz * (C / 2 - HW), n: [0, -dz], s0: 0, s1: 0, holes: [] };
        plate(B, 'signs', run, d % 2 ? (st.r + 0.5) * C : (st.c + 0.5) * C, 2.3, 1.4, 0.3, 0.012, signUV(3)); break;
      }
    },
  };
}

// ------------------------------------------------------------------ the effects
/** A merged geometry of coloured boxes: [x, y, z, sx, sy, sz, [r, g, b]]. */
function boxGeo(T, list) {
  const pos = []; const nor = []; const col = []; const idx = [];
  for (const [x, y, z, sx, sy, sz, c] of list) {
    const g = new T.BoxGeometry(sx, sy, sz); g.translate(x, y, z);
    const p = g.attributes.position.array; const nn = g.attributes.normal.array; const base = pos.length / 3;
    for (let i = 0; i < p.length; i++) { pos.push(p[i]); nor.push(nn[i]); }
    for (let i = 0; i < p.length / 3; i++) col.push(c[0], c[1], c[2]);
    for (const k of g.index.array) idx.push(base + k);
    g.dispose();
  }
  const out = new T.BufferGeometry(); out.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); out.setAttribute('normal', new T.Float32BufferAttribute(nor, 3)); out.setAttribute('color', new T.Float32BufferAttribute(col, 3)); out.setIndex(idx); out.computeBoundingSphere();
  return out;
}

/**
 * The station's moving parts: the trains through the tunnel beyond the fence (the rumble building, a horn, the roar,
 * the lights of its windows sweeping along the platform and the light on it with them, the wind blowing litter along, the
 * screen shaking a little, then quiet); the departure boards counting down to it, with made-up stations; (the strip
 * lights' flickering is the level's light; the drips are levelfx's). Fun mode: a toy train with a whistle, friendlier
 * boards.
 */
function stationFx(F) {
  const { T, map, U, root } = F; const sb = map.sb; if (!sb) return { update() {}, dispose() {} };
  const made = []; const add = (o) => { root.add(o); made.push(o); return o; };
  const lib = F.lib; const n = map.cols; const s = sb.s; const Lm = n * C;
  const colr = new T.Color(); const m4 = new T.Matrix4(); const q = new T.Quaternion(); const v3 = new T.Vector3(); const sc = new T.Vector3(); const up = new T.Vector3(0, 1, 0);
  // ---- 1. the train: its cars (one merged body, its windows lit, the lamps), a group moved along the tunnel
  const train = add(new T.Group()); train.visible = false;
  const body = []; const win = []; const lamps = [];
  const carL = TRAIN.car; const total = TRAIN.cars * carL;
  for (let k = 0; k < TRAIN.cars; k++) {
    const x0 = k * carL + 0.3; const x1 = (k + 1) * carL - 0.3; const xm = (x0 + x1) / 2; const L = x1 - x0;
    body.push([xm, 0.95, 0, L, 2.9, 2.7, [0.32, 0.34, 0.38]], [xm, -0.75, 0, L - 1.5, 0.5, 2.3, [0.08, 0.08, 0.09]], [xm, 0.6, 0, L + 0.02, 0.22, 2.72, [0.62, 0.12, 0.1]], [xm, 2.42, 0, L - 0.2, 0.06, 2.4, [0.5, 0.52, 0.55]]);
    for (let j = 0; j < 6; j++) { const wx = x0 + 1.2 + j * ((L - 2.4) / 5); for (const sg of [-1, 1]) win.push([wx, 1.45, sg * 1.352, 1.1, 0.8, 0.02, [1, 0.92, 0.7]]); }
    for (const sg of [-1, 1]) { for (const t of [0.28, 0.72]) body.push([x0 + L * t, 0.95, sg * 1.351, 1.3, 1.9, 0.02, [0.55, 0.57, 0.6]]); }
  }
  for (const end of [0, total]) for (const sg of [-0.7, 0.7]) lamps.push([end + (end ? 0.02 : -0.02), 0.2, sg, 0.04, 0.22, 0.32, [1, 1, 0.92]]);
  const bodyM = F.cellLit(new T.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.45, metalness: 0.5 }), U);
  const winM = new T.MeshBasicMaterial({ color: 0xffffff, vertexColors: true, fog: true });
  const lampM = new T.MeshBasicMaterial({ color: 0xffffff, vertexColors: true, fog: true });
  train.add(new T.Mesh(boxGeo(T, body), bodyM), new T.Mesh(boxGeo(T, win), winM), new T.Mesh(boxGeo(T, lamps), lampM));
  // (light off its windows on the platform floor, and its headlights' glow: sprites that go along with it)
  const blob = blobTex(lib); const NWL = TRAIN.cars * 6;
  const glows = F.sprites(blob, NWL + 2, { flat: true, lit: false, blend: 'add', order: 5 }); add(glows.mesh);
  const beams = F.sprites(blob, 2, { lit: false, blend: 'add', order: 5 }); add(beams.mesh);
  const NL = 30; const litter = F.sprites(blob, NL, { order: 4 }); add(litter.mesh);
  const lit = []; for (let k = 0; k < NL; k++) lit.push({ x: 0, z: 0, y: 0.05, t: 9, vx: 0, vz: 0 });
  // ---- 2. the departure boards' screens: every board's two faces share one canvas, redrawn when what it says changes
  const boards = boardsOf(map);
  const can = typeof document !== 'undefined' ? document.createElement('canvas') : null; let tex = null; let g2 = null;
  if (can) { can.width = 512; can.height = 128; g2 = can.getContext('2d'); tex = new T.CanvasTexture(can); }
  const scrM = new T.MeshBasicMaterial({ map: tex, color: 0xffffff, fog: true });
  const scr = add(new T.InstancedMesh(new T.PlaneGeometry(1.4, 0.4), scrM, Math.max(1, boards.length * 2))); scr.frustumCulled = false;
  boards.forEach((b, i) => { for (const sg of [0, 1]) { q.setFromAxisAngle(up, b.yaw + sg * Math.PI); const ox = Math.sin(b.yaw + sg * Math.PI) * 0.085; const oz = Math.cos(b.yaw + sg * Math.PI) * 0.085; m4.compose(v3.set(b.x + ox, b.y, b.z + oz), q, sc.set(1, 1, 1)); scr.setMatrixAt(i * 2 + sg, m4); } });
  let shown = '';
  const draw = (lines, fun) => {
    if (!g2) return; const key = lines.join('|') + (fun ? 'f' : ''); if (key === shown) return; shown = key;
    g2.fillStyle = '#060504'; g2.fillRect(0, 0, 512, 128);
    g2.font = 'bold 26px "Courier New", monospace, "Noto Color Emoji"'; g2.textBaseline = 'middle';
    lines.forEach((ln, j) => { g2.fillStyle = fun ? ['#ff9ad5', '#9ad5ff', '#b6ff9a', '#ffe39a'][j % 4] : j === 3 ? '#d98a1a' : '#ffb21a'; g2.textAlign = 'left'; g2.fillText(ln[0], 14, 18 + j * 30); g2.textAlign = 'right'; g2.fillText(ln[1], 498, 18 + j * 30); });
    tex.needsUpdate = true;
  };
  // ---- the state between frames
  let lastW = -1; let horned = -1; let clackAt = 0; let boardAt = 0; let tinted = false; let windAt = 0;
  const yawT = s % 2 === 0 ? 0 : -Math.PI / 2; // (the train's length along the platform)
  const camKA = () => { const cam = F.camera(); if (!cam) return [99, 0]; const [k, a] = kaOf(n, s, Math.floor(cam.position.x / C), Math.floor(cam.position.z / C)); return [k, s % 2 === 0 ? cam.position.x : cam.position.z, cam]; };
  return {
    update(dt, now) {
      const fun = F.fun(); const A = F.audio && F.audio.ctx ? F.audio : null; const t = now / 1000;
      const R = trainAt(map, now); const [camK, camA, cam] = camKA();
      const near = camK <= 2 ? 1 : camK <= 4 ? 0.5 : 0.15; // (how near the platform you are: the sound, the shake)
      const mfP = cam ? F.muffle(tunnelP(map, camA, 1.5, 1)) : 0;
      // ---- the train
      if (R && R.t >= 0) {
        const dist = (R.t / 1000) * TRAIN.speed; const head = R.dir > 0 ? -60 + dist : Lm + 60 - dist; // (its front, along)
        const back = head - R.dir * total;
        const p = tunnelP(map, 0, TUN.track, 0); train.visible = true; train.position.set(p[0], 0.05, p[2]);
        // (the group's own x runs along the platform: its cars from back to head)
        const startA = Math.min(head, back);
        if (s % 2 === 0) train.position.x = startA; else train.position.z = startA;
        train.rotation.y = yawT;
        bodyM.color.setRGB(fun ? 1 : 1, fun ? 0.85 : 1, fun ? 1 : 1);
        if (fun) { winM.color.setHSL((t * 0.2) % 1, 0.6, 0.75); } else winM.color.setRGB(1, 1, 1);
        // the light off it on the platform, and in the light field: brighter wherever its windows are going past
        let gi = 0;
        for (let k = 0; k < NWL; k++) {
          const along = startA + (Math.floor(k / 6) * carL) + 1.5 + (k % 6) * ((carL - 3) / 5);
          if (along < -2 || along > Lm + 2) { glows.hide(gi++); continue; }
          const g = tunnelP(map, along, -0.9, 0.012); if (fun) colr.setHSL((k * 0.07 + t * 0.2) % 1, 0.7, 0.6); else colr.setRGB(1, 0.85, 0.55);
          glows.set(gi++, g[0], 0.012, g[2], 1.7, 0.22, colr.r, colr.g, colr.b, 0);
        }
        glows.hide(gi++); glows.hide(gi++); glows.flush();
        for (let j = 0; j < 2; j++) { const fa = head + R.dir * (2 + j * 5); const b = tunnelP(map, fa, TUN.track, 0.6); beams.set(j, b[0], b[1], b[2], 3.5 - j * 1.2, 0.45 - j * 0.2, 1, 1, 0.9); }
        beams.flush();
        const mul = F.tint();
        if (mul) {
          tinted = true;
          for (let a = 0; a < n; a++) for (const k of [0, 1]) {
            const [c, r] = sideCell(n, s, k, a); const i = (r * n + c) * 3; const ca = (a + 0.5) * C;
            const inTrain = ca > Math.min(head, back) - 2 && ca < Math.max(head, back) + 2; const ahead = (ca - head) * R.dir; const beam = ahead > 0 && ahead < 14 ? 1 - ahead / 14 : 0;
            const kk = (inTrain ? 0.9 : 0) + beam * 1.4; const f = k === 0 ? 1 : 0.4;
            mul[i] = 1 + kk * f * (fun ? 0.8 : 1.15); mul[i + 1] = 1 + kk * f * (fun ? 0.6 : 0.95); mul[i + 2] = 1 + kk * f * (fun ? 1.0 : 0.6);
          }
        }
        // the sound: the roar going by, the wheels clacking over the joints; the screen shaking a little near the platform
        if (A) {
          const mid = (head + back) / 2; const d = Math.abs(mid - camA); const k = Math.max(0, 1 - d / 60) * near;
          clackAt -= dt;
          if (clackAt <= 0 && k > 0.05) { clackAt = fun ? 0.32 : 0.13; const at = tunnelP(map, clamp(camA, Math.min(head, back), Math.max(head, back)), TUN.track, 0); if (fun) A.tone({ type: 'sine', freq: 330 + (Math.floor(t * 3) % 2) * 110, gain: 0.03 * k, dur: 0.12, pos: at, ref: 6, muffle: mfP }); else A.noise({ buf: 'white', type: 'bandpass', freq: 900 + Math.random() * 400, Q: 3, gain: 0.12 * k, dur: 0.05, pos: at, ref: 6, muffle: mfP }); }
          if (R.w !== lastW) { lastW = R.w; A.noise({ buf: 'pink', type: 'bandpass', freq: fun ? 1400 : 700, Q: 0.4, gain: (fun ? 0.08 : 0.3) * near, dur: R.len / 1000 * 0.5, attack: 1.2, pos: tunnelP(map, camA, TUN.track, 1), ref: 8, muffle: mfP }); A.noise({ buf: 'brown', type: 'lowpass', freq: 160, gain: (fun ? 0.15 : 0.6) * near, dur: R.len / 1000 * 0.55, attack: 1.5, pos: tunnelP(map, camA, TUN.track, 0), ref: 10, muffle: mfP * 0.5 }); }
        }
        if (Math.abs((head + back) / 2 - camA) < 40 && camK <= 3) F.shake(tunnelP(map, camA, 0.5, 1), 0.28 * near, 10);
        // the wind: litter blowing along the platform the way it's going
        windAt -= dt;
        if (windAt <= 0 && cam && camK <= 3) { windAt = 0.12; const o = lit.find((l) => l.t > 3) || lit[0]; const sa = camA + (Math.random() - 0.5) * 14; const pp = tunnelP(map, sa, -(0.3 + Math.random() * 2), 0.05); o.x = pp[0]; o.z = pp[2]; o.y = 0.05 + Math.random() * 0.2; o.t = 0; const sp = (3 + Math.random() * 3) * R.dir; o.vx = s % 2 === 0 ? sp : 0; o.vz = s % 2 === 0 ? 0 : sp; }
      } else {
        train.visible = false; for (let j = 0; j < NWL + 2; j++) glows.hide(j); glows.flush(); beams.hide(0); beams.hide(1); beams.flush();
        if (tinted) { tinted = false; F.untint(); }
        if (R && R.t < 0 && A) {
          // it's coming: the rumble building, then a horn as it reaches the tunnel's mouth
          if (R.w !== horned && R.t > -2500) { horned = R.w; const at = tunnelP(map, R.dir > 0 ? -20 : Lm + 20, TUN.track, 1); if (fun) [784, 988, 784].forEach((f, j) => A.tone({ type: 'sine', freq: f, gain: 0.05 * near, dur: 0.35, delay: j * 0.4, pos: at, ref: 12, muffle: mfP })); else { A.tone({ type: 'sawtooth', freq: 233, gain: 0.04 * near, dur: 0.7, pos: at, ref: 12, muffle: mfP }); A.tone({ type: 'sawtooth', freq: 311, gain: 0.03 * near, dur: 0.7, pos: at, ref: 12, muffle: mfP }); } }
          if (R.t > -TRAIN.warn && Math.floor(R.t / 900) !== Math.floor((R.t - dt * 1000) / 900)) A.noise({ buf: 'brown', type: 'lowpass', freq: 110, gain: (0.08 + 0.3 * (1 + R.t / TRAIN.warn)) * near * (fun ? 0.3 : 1), dur: 1.1, attack: 0.4, pos: tunnelP(map, R.dir > 0 ? 0 : Lm, TUN.track, 0), ref: 12, muffle: mfP });
        }
      }
      let li = 0;
      for (const o of lit) { if (o.t > 3) { litter.hide(li++); continue; } o.t += dt; o.x += o.vx * dt; o.z += o.vz * dt; o.y = Math.max(0.02, o.y + Math.sin(o.t * 9 + li) * 0.02); litter.set(li++, o.x, o.y, o.z, 0.07, 0.5 * (1 - o.t / 3), fun ? 1 : 0.75, fun ? 0.8 : 0.72, fun ? 0.95 : 0.66, o.t * 5); }
      litter.flush();
      // ---- the boards (once a second)
      boardAt -= dt;
      if (boardAt <= 0) {
        boardAt = 1;
        const names = fun ? NAMES_FUN : NAMES; const ms = nextTrain(map, now); const mins = Math.max(0, Math.ceil(ms / 60000)); const S0 = map.seed % 97;
        const l1 = R ? [fun ? '1 CHOO CHOO EXPRESS' : '1 NOT IN SERVICE', R.t >= 0 ? (fun ? 'WHEEE!' : 'PASSING') : 'DUE'] : [`1 ${names[(Math.floor(now / TRAIN.every) + S0) % names.length]}`, mins <= 1 ? 'DUE' : `${mins} min`];
        const l2 = [`2 ${names[(Math.floor(now / 180000) + S0 + 3) % names.length]}`, `${8 + Math.floor((now / 60000) % 9)} min`];
        const l3 = [`3 ${names[(Math.floor(now / 240000) + S0 + 6) % names.length]}`, `${14 + Math.floor((now / 60000) % 7)} min`];
        const d = new Date(now); const hh = String(d.getHours()).padStart(2, '0'); const mm = String(d.getMinutes()).padStart(2, '0');
        const l4 = R && R.t < 0 && R.t > -TRAIN.warn ? [fun ? 'WAVE AT THE TRAIN!' : 'STAND BACK FROM THE EDGE', ''] : [fun ? 'HAVE A NICE TRIP' : 'LANTERN ROW', `${hh}:${mm}`];
        draw([l1, l2, l3, l4], fun);
      }
    },
    dispose() {
      if (tinted) F.untint();
      for (const o of made) { root.remove(o); o.traverse((m) => { if (m.geometry) m.geometry.dispose(); }); }
      if (tex) tex.dispose();
    },
  };
}

// ------------------------------------------------------------------ the textures
/** Cream glazed tiles, laid like bricks, a band of the line's green, dark green tiles below the dado, grime low down. */
function stationWall(P) {
  return (s) => {
    const { S } = s; const tw = S / 20; const th = S / 40; const cream = P.hex('#e2dcc4'); const green = P.hex('#2f7a64'); const dark = P.hex('#244c3e'); const grout = P.hex('#9c968a');
    return s.each((x, y, u, v, i) => {
      const hgt = (1 - v) * 3; const row = Math.floor(y / th); const xo = row % 2 ? tw / 2 : 0;
      const gx = P.mod(x + xo, tw) < 1.6 || P.mod(y, th) < 1.6; const band = hgt > 1.32 && hgt < 1.5;
      const c = gx ? grout : hgt < 1.0 ? dark : band ? green : cream;
      const grime = (1 - P.smooth(0, 1.2, hgt)) * 0.25 * P.fbm(u, v, 5, s.seed + 1, 4); const k = 0.95 + (P.hashi(Math.floor((x + xo) / tw), row, s.seed) - 0.5) * 0.06 - grime;
      s.set(i, c[0] * k, c[1] * k, c[2] * k); s.hgt[i] = gx ? 0.15 : 0.75; s.rgh[i] = gx ? 0.8 : 0.22;
    });
  };
}
/** Grey stone floor slabs, darker joints, worn and stained. */
function stationFloor(P) {
  return (s) => {
    const { S } = s; const t = S / 4; const c0 = P.hex('#8a8780');
    return s.each((x, y, u, v, i) => {
      const joint = P.mod(x, t) < 2 || P.mod(y, t) < 2; const n1 = P.fbm(u, v, 6, s.seed + 2, 4); const sp = P.hashi(x, y, s.seed) > 0.95 ? 0.85 : 1; const stain = P.fbm(u, v, 2.5, s.seed + 7, 3) > 0.62 ? 0.85 : 1;
      const k = (0.9 + n1 * 0.12) * sp * stain * (joint ? 0.72 : 1);
      s.set(i, c0[0] * k, c0[1] * k, c0[2] * k); s.hgt[i] = joint ? 0.25 : 0.7; s.rgh[i] = 0.55 + n1 * 0.2;
    });
  };
}
/** Painted concrete overhead, sooty. */
function stationCeiling(P) {
  return (s) => {
    const c0 = P.hex('#8e8b84');
    return s.each((x, y, u, v, i) => { const n = P.fbm(u, v, 4, s.seed + 3, 4); const soot = P.fbm(u, v, 1.6, s.seed + 5, 3); const k = 0.8 + n * 0.12 - soot * 0.2; s.set(i, c0[0] * k, c0[1] * k, c0[2] * k); s.hgt[i] = 0.5 + n * 0.2; s.rgh[i] = 0.9; });
  };
}

// ------------------------------------------------------------------ the map
export default {
  id: 'subway',
  info: {
    id: 'subway', num: 'N1', name: 'The Night Subway', icon: '🚇', color: '#5a72d6',
    text: 'An underground station after the last train: Lantern Row, on a line nobody has heard of. A platform runs along a fenced-off tunnel where, now and then, a train still roars straight through without stopping. Behind it the maintenance corridor, dim and dripping; in the middle the old platforms, with a disused track between them that runs off into the dark; on the far side the ticket hall, its gates and machines, and the stairs down to platforms that are closed. Tiled passages and the staff\'s rooms in between. The strip lights flicker, and the boards still count down to trains to stations you\'ve never heard of.',
    him: 'A station at night: the platform\'s stretches, the maintenance corridor behind it, passages and staff rooms, the old platforms where they can see across the track. When a train goes through, it\'s loud: nobody hears you coming.',
    lore: 'The last train left a long time ago, but the boards haven\'t stopped: OWLSEND, 2 min. MOTHFIELD, 9 min. Nobody has ever heard of them. The strip lights buzz and flicker over the platform, water drips somewhere in the maintenance corridor, and behind the fence the tunnel waits. When the rumble starts you feel it in your feet first. The train comes through fast and lit up, empty, and doesn\'t stop. Something very tall is waiting on the old platform. It didn\'t come on the train.',
    loreHim: 'The night subway: a long platform in stretches, a dim corridor behind, the old platforms across a track. When a train goes through, they can\'t hear a thing.',
    announce: '🚇 Level N1. The Night Subway: flickering platforms, trains that never stop, and boards to stations nobody knows.',
    // (tuned with the sims, RFV-HANDOFF.md: passages, staff rooms with one door and a platform in stretches are tight, so
    // he's held back like Pipe Dreams; the first guess, squeeze 0.95 / hear 1 / think 220, was 90% noneSafe against bots)
    rules: { squeeze: 0.62, hear: 0.45, sight: 0.8, heal: 1.3, reset: 1.2, think: 520, hearBreaker: 18, beam: true },
  },
  layout: stationLayout,
  props: (K) => stationProps(K),
  objects: {
    kinds: { newspapers: 1.1, holdall: 0.9, trolleycase: 0.8, suitcase: 0.6, toolbox: 0.8, cone: 0.8, bin: 0.8, box: 0.6, barrier: 0.6, mopbucket: 0.6 },
    per: 0.42, own: OWN,
    // (the furniture: platform benches, snack machines, ticket gates and machines, the staff's desks, tables and lockers)
    place: (map, rnd) => furnish(map, rnd),
    // (nothing on the platform's edge by the fence, or in front of the stairs)
    ok: (map, o, rc) => { const sb = map.sb; if (!sb) return true; const n = map.cols; for (let r = Math.floor(rc[1] / C); r <= Math.floor(rc[3] / C); r++) for (let c = Math.floor(rc[0] / C); c <= Math.floor(rc[2] / C); c++) { if (!inside(map, c, r)) continue; if (sb.kind[r * n + c] === sb.K.plat) { const [k] = kaOf(n, sb.s, c, r); void k; const edge = sb.s === 0 ? rc[1] < 0.9 : sb.s === 2 ? rc[3] > map.D - 0.9 : sb.s === 1 ? rc[2] > map.W - 0.9 : rc[0] < 0.9; if (edge) return false; } } return true; },
  },
  fx: { build: (F) => stationFx(F) },
  // its look: cream tiles and the line's green, grey stone, strip lights (greenish), sodium in the maintenance corridor
  theme: {
    base: [1, 1, 1], palette: [[0.9, 1.0, 0.92], [1.0, 0.74, 0.42], [0.82, 0.9, 1.0]],
    tints: [[1, 1, 1], [0.98, 1.0, 0.96], [0.7, 0.68, 0.64]],
    floorShade: 0.25, baseboard: { color: 0x1e2a24, h: 0.12 }, pillars: 'wall', fixture: 'batten', roll: 0.5,
    fog: { color: [0.04, 0.045, 0.05], density: 0.05, dark: 0.03 }, mist: [0.25, 0.27, 0.28],
    step: 'stone', hum: 0.85, far: 46,
    loading: ['Sweeping the platform…', 'Checking the timetable…', 'Tightening the rails…', 'Changing a strip light…', 'Mopping the corridor…', 'Oiling the ticket gates…', 'Waiting for the last train…', 'Minding the gap…'],
  },
  textures: (P) => ({
    wall: { size: 1024, paint: stationWall(P), m: 3.0, mv: 3.0, normal: 1.0 },
    floor: { size: 1024, paint: stationFloor(P), m: 2.5, normal: 0.8 },
    ceiling: { size: 512, paint: stationCeiling(P), m: 2.5, normal: 0.8 },
  }),
  // its sound: the tunnels breathing (a low, slow wind), the strip lights' hum; now and then far off a train you never
  // see, a door's clunk, a drip echoing down a passage, a ventilation fan turning over
  sound: {
    bed(A, k) {
      const { c, g, lfo } = k;
      const b = k.loop(k.brown); const bf = c.createBiquadFilter(); bf.type = 'lowpass'; bf.frequency.value = 220; const amp = g(0.42); lfo(0.05, 0.12, amp.gain); b.connect(bf).connect(amp).connect(k.out);
      for (const [fr, a] of [[100, 0.03], [200, 0.016], [300, 0.006], [3600, 0.002]]) { const o = c.createOscillator(); o.type = 'sine'; o.frequency.value = fr; o.start(); o.connect(g(a)).connect(k.out); }
      return 0.45;
    },
    tick(A, dt) {
      if (!A.ctx) return;
      const now = A.ctx.currentTime; if (now < (A.sbAt || 0)) return;
      A.sbAt = now + 8 + Math.random() * 12;
      const L = A.listener; const at = L ? [L[0] + (Math.random() - 0.5) * 44, 1.2, L[2] + (Math.random() - 0.5) * 44] : null;
      const r = Math.random(); const fun = A.funOn;
      if (r < 0.3) A.noise({ buf: 'brown', type: 'lowpass', freq: 90, gain: 0.18, dur: 4, attack: 1.5, pos: at, ref: 20, muffle: 0.6 }); // (a train somewhere else, far off)
      else if (r < 0.5) A.noise({ buf: 'brown', type: 'lowpass', freq: 300, gain: 0.12, dur: 0.25, pos: at, ref: 10, muffle: 0.5 }); // (a door)
      else if (r < 0.75) { const f = 1100 + Math.random() * 900; for (const [dl, gg] of [[0, 1], [0.3, 0.4], [0.7, 0.15]]) A.tone({ type: 'sine', freq: fun ? f * 1.2 : f, toFreq: f * 0.6, gain: 0.03 * gg, dur: 0.12, delay: dl, pos: at, ref: 8, muffle: 0.4 }); } // (a drip down a passage)
      else { for (let k = 0; k < 6; k++) A.noise({ buf: 'pink', type: 'bandpass', freq: 200 + k * 30, Q: 2, gain: 0.03, dur: 0.3, delay: k * 0.25, pos: at, ref: 8, muffle: 0.5 }); } // (a fan turning over)
      void dt;
    },
  },
};
