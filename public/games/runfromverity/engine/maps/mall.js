// Run from Verity — the map: Level LG, the abandoned mall. Its text and rules (info), how it's laid out (layout), what's
// in it besides its walls (props: decorations; objects: the furniture and the things lying about that hiders can pick
// up, put down, throw and break), what moves (fx), and its own look and sound (theme, textures, sound). Registered in
// ./index.js; handoff/RFV-MAPS.md is the checklist.
//
// Our own (no Backrooms wiki level is this mall: its name, the Lowmeadow Centre, and every shop in it are made up). A
// shopping centre after closing time, long after anyone's come back to it. Laid out as a real one, not a maze:
//   the atrium        a hall in the middle under a skylight at night: the fountain still running (map.deep 1: solid,
//                     see-through: maze.js deepAt), the stopped escalators going down into the dark (a pit: deepAt 2),
//                     benches, a kiosk, the coin-ride rocket that lights up on its own now and then, the directory
//   the concourses    four arms out from it to the mall's doors, shop fronts all along them with their shutters half
//                     down; some shops open and walkable (shelves, rails, counters), some locked behind their glass
//   the food court    tables and chairs, the counters round its walls with their menus
//   behind the shops  service corridors (dim, grey, cable trays), storerooms, the staff room, the toilets
// Now and then the shop signs flicker, music plays quietly from a speaker somewhere, and the coin ride lights up. Breakers
// go in the shops' back rooms, the storerooms and the service corridors; the elevator's at the end of a concourse or a
// service corridor, the vault the cash office's strongroom at another.

import * as M from '../maze.js';
import { setWall, eachCell, vnoise, DIRS, allReached, connectAll, inside, hash2, limitRuns } from '../maze.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const TAU = Math.PI * 2;
const C = 2.5; // (M.CELL; not read from maze.js while this file loads)
const HW = 0.12;
const BACK = [0, -Math.PI / 2, Math.PI, Math.PI / 2];
const define = (map, k, v) => Object.defineProperty(map, k, { value: v, writable: true, configurable: true, enumerable: true });
/** The fountain's basin wall and water, the escalators' well (how far down). */
const BASIN = 0.55; const FWY = 0.42; const WELL = -3.0;
const PUBLIC = ['shop', 'clothes', 'toys', 'cafe', 'closed'];

// ------------------------------------------------------------------ the plan
/**
 * The mall's plan (see the top of the file). Returns the rooms the hiders may start in.
 */
function buildMall(map, X) {
  const n = map.cols; const N = n * n; const { rnd, ri, ns } = X;
  const at = (c, r) => r * n + c;
  const K = { conc: 1, svc: 2, room: 3, atrium: 4 };
  const ml = { K, kind: new Int8Array(N), roomAt: new Int16Array(N).fill(-1), front: [], fountain: null, well: null };
  define(map, 'ml', ml);
  map.deep = new Uint8Array(N);
  // ---- 1. the atrium, its fountain in the middle
  const aw = n <= 14 ? 4 : n <= 18 ? 6 : 7; const ah = n <= 14 ? 4 : n <= 18 ? 5 : 6;
  const ac0 = Math.floor((n - aw) / 2) + ri(-1, 1); const ar0 = Math.floor((n - ah) / 2) + ri(-1, 1);
  M.carveRoom(map, ac0, ar0, aw, ah);
  map.rooms.push({ c0: ac0, r0: ar0, w: aw, h: ah, hall: true, kind: 'atrium', doors: [] });
  for (let r = ar0; r < ar0 + ah; r++) for (let c = ac0; c < ac0 + aw; c++) { ml.kind[at(c, r)] = K.atrium; ml.roomAt[at(c, r)] = 0; }
  const fc0 = ac0 + Math.floor((aw - 2) / 2); const fr0 = ar0 + Math.floor((ah - 2) / 2);
  ml.fountain = { c0: fc0, r0: fr0, w: 2, h: 2 };
  for (let r = fr0; r < fr0 + 2; r++) for (let c = fc0; c < fc0 + 2; c++) map.deep[at(c, r)] = 1;
  // ---- 2. the concourses: an arm from each side of it to the mall's doors (the arms on opposite sides don't line up)
  const pickOff = (lo, hi, not) => { const opts = []; for (let k = lo; k <= hi; k++) if (k !== not) opts.push(k); return opts[Math.floor(rnd() * opts.length)]; };
  const cn = pickOff(ac0 + 1, ac0 + aw - 2, -1); const cs = pickOff(ac0 + 1, ac0 + aw - 2, cn);
  const rw = pickOff(ar0 + 1, ar0 + ah - 2, -1); const re = pickOff(ar0 + 1, ar0 + ah - 2, rw);
  const arm = (cells) => { cells.forEach(([c, r], k) => { ml.kind[at(c, r)] = K.conc; if (k) { const [pc, pr] = cells[k - 1]; const d = DIRS.findIndex(([dx, dz]) => pc + dx === c && pr + dz === r); setWall(map, pc, pr, d, 0); } }); };
  const N0 = []; for (let r = ar0 - 1; r >= 0; r--) N0.push([cn, r]); arm(N0); setWall(map, cn, ar0, 0, 0);
  const S0 = []; for (let r = ar0 + ah; r < n; r++) S0.push([cs, r]); arm(S0); setWall(map, cs, ar0 + ah - 1, 2, 0);
  const W0 = []; for (let c = ac0 - 1; c >= 0; c--) W0.push([c, rw]); arm(W0); setWall(map, ac0, rw, 3, 0);
  const E0 = []; for (let c = ac0 + aw; c < n; c++) E0.push([c, re]); arm(E0); setWall(map, ac0 + aw - 1, re, 1, 0);
  ml.arms = { cn, cs, rw, re };
  // the escalators' well (a bigger atrium): two cells in a bottom corner, away from the south arm
  if (n > 14) {
    const right = cs < ac0 + aw / 2; const c0 = right ? ac0 + aw - 2 : ac0; const r = ar0 + ah - 1;
    ml.well = { c0, r0: r, w: 2, h: 1, down: right ? 1 : 3 }; // (down: the way you'd ride down it)
    map.deep[at(c0, r)] = 2; map.deep[at(c0 + 1, r)] = 2;
  }
  // ---- 3. the blocks round it (eight rectangles between the arms and the atrium), each cut by service corridors into
  // shops, storerooms and the rest
  const rects = [[0, 0, cn, ar0], [cn + 1, 0, n - cn - 1, ar0], [0, ar0 + ah, cs, n - ar0 - ah], [cs + 1, ar0 + ah, n - cs - 1, n - ar0 - ah],
    [0, ar0, ac0, rw - ar0], [0, rw + 1, ac0, ar0 + ah - rw - 1], [ac0 + aw, ar0, n - ac0 - aw, re - ar0], [ac0 + aw, re + 1, n - ac0 - aw, ar0 + ah - re - 1]];
  const leaves = [];
  const go = (a0, b0, w, h, d) => {
    if (w <= 0 || h <= 0) return;
    const vert = w > h * 1.2 ? true : h > w * 1.2 ? false : rnd() < 0.5; const L = vert ? w : h;
    if (L < 5 || w * h <= 6 || (w * h <= 12 && d >= 1 && rnd() < 0.6)) { leaves.push({ c0: a0, r0: b0, w, h }); return; }
    const p = clamp(Math.round(2 + (L - 5) * (0.3 + rnd() * 0.4)), 2, L - 3);
    if (vert) { for (let r = b0; r < b0 + h; r++) ml.kind[at(a0 + p, r)] = K.svc; go(a0, b0, p, h, d + 1); go(a0 + p + 1, b0, w - p - 1, h, d + 1); } else { for (let c = a0; c < a0 + w; c++) ml.kind[at(c, b0 + p)] = K.svc; go(a0, b0, w, p, d + 1); go(a0, b0 + p + 1, w, h - p - 1, d + 1); }
  };
  for (const [c0, r0, w, h] of rects) go(c0, r0, w, h, 0);
  eachCell(map, (c, r, i) => {
    if (ml.kind[i] !== K.svc) return;
    for (const d of [1, 2]) { const c2 = c + DIRS[d][0]; const r2 = r + DIRS[d][1]; if (inside(map, c2, r2) && ml.kind[at(c2, r2)] === K.svc) setWall(map, c, r, d, 0); }
  });
  // ---- 4. what each block is: the food court (the biggest on the concourse), shops along the concourses, the toilets,
  // the staff room and the cash office behind; the rest storerooms
  const pub = (l) => { for (let r = l.r0; r < l.r0 + l.h; r++) for (let c = l.c0; c < l.c0 + l.w; c++) for (const [dx, dz] of DIRS) { const k = inside(map, c + dx, r + dz) ? ml.kind[at(c + dx, r + dz)] : 0; if (k === K.conc || k === K.atrium) return true; } return false; };
  const kinds = new Map();
  const order = leaves.slice().sort((a, b) => b.w * b.h - a.w * a.h);
  const food = order.find((l) => pub(l) && Math.min(l.w, l.h) >= 2 && l.w * l.h >= 6); if (food) kinds.set(food, 'food');
  const behind = order.filter((l) => !kinds.has(l) && !pub(l));
  for (const k of ['toilets', 'staff', 'office']) { const l = behind.find((x) => !kinds.has(x) && x.w * x.h >= 2); if (l) kinds.set(l, k); }
  if (![...kinds.values()].includes('toilets')) { const l = order.slice().reverse().find((x) => !kinds.has(x) && x.w * x.h >= 2); if (l) kinds.set(l, 'toilets'); }
  const shopKinds = ['shop', 'clothes', 'closed', 'toys', 'shop', 'cafe', 'closed', 'clothes'];
  let sk = ri(0, shopKinds.length - 1);
  for (const l of order) if (!kinds.has(l)) kinds.set(l, pub(l) ? shopKinds[sk++ % shopKinds.length] : 'store');
  for (const l of leaves) {
    M.carveRoom(map, l.c0, l.r0, l.w, l.h);
    const k = map.rooms.length; const kind = kinds.get(l);
    map.rooms.push({ c0: l.c0, r0: l.r0, w: l.w, h: l.h, hall: kind === 'food', kind, doors: [] });
    for (let r = l.r0; r < l.r0 + l.h; r++) for (let c = l.c0; c < l.c0 + l.w; c++) { ml.kind[at(c, r)] = K.room; ml.roomAt[at(c, r)] = k; }
  }
  // ---- 5. doors. Shop fronts onto the concourse (an open shop: one or two of them open; a locked one: all glass), the
  // food court wide open; back doors onto the service corridors (a locked shop: its only way in); the service corridors
  // onto the concourse here and there (staff doors). A service corridor's end stays a dead end where it can.
  const svcEnd = (c, r) => ml.kind[at(c, r)] === K.svc && [0, 1, 2, 3].filter((d) => inside(map, c + DIRS[d][0], r + DIRS[d][1]) && ml.kind[at(c + DIRS[d][0], r + DIRS[d][1])] === K.svc).length <= 1;
  const edgesOf = (rm, k, want) => {
    const out = [];
    for (let r = rm.r0; r < rm.r0 + rm.h; r++) for (let c = rm.c0; c < rm.c0 + rm.w; c++) for (let d = 0; d < 4; d++) {
      const c2 = c + DIRS[d][0]; const r2 = r + DIRS[d][1];
      if (!inside(map, c2, r2) || ml.roomAt[at(c2, r2)] === k || map.deep[at(c2, r2)]) continue;
      if (want(ml.kind[at(c2, r2)], c2, r2)) out.push({ c, r, d, c2, r2 });
    }
    return out;
  };
  const isPub = (kk) => kk === K.conc || kk === K.atrium;
  map.rooms.forEach((rm, k) => {
    if (k === 0) return;
    const front = edgesOf(rm, k, isPub); const back = edgesOf(rm, k, (kk) => kk === K.svc);
    const backs = back.filter((e) => !svcEnd(e.c2, e.r2)).length ? back.filter((e) => !svcEnd(e.c2, e.r2)) : back;
    let kind = rm.kind;
    if (kind === 'closed' && !backs.length && !edgesOf(rm, k, (kk) => kk === K.room).length) kind = rm.kind = 'shop'; // (no way in from the back: it's open)
    const opened = new Set();
    if (front.length && kind === 'food') front.forEach((e) => opened.add(e));
    else if (front.length && kind !== 'closed' && PUBLIC.includes(kind)) {
      const e = front[Math.floor(rnd() * front.length)]; opened.add(e);
      const next = front.find((f) => f !== e && f.d === e.d && Math.abs(f.c - e.c) + Math.abs(f.r - e.r) === 1);
      if (next && rnd() < 0.6) opened.add(next);
    } else if (front.length && !PUBLIC.includes(kind) && kind !== 'food' && !backs.length) opened.add(front[0]); // (a back room with no corridor: from the front, then)
    for (const e of front) {
      if (opened.has(e)) { setWall(map, e.c, e.r, e.d, 0); rm.doors.push([e.c, e.r, e.d]); }
      if (PUBLIC.includes(kind) || kind === 'food') ml.front.push({ c: e.c, r: e.r, d: e.d, open: opened.has(e), room: k });
    }
    const wantBack = kind === 'closed' ? 1 : PUBLIC.includes(kind) ? (rnd() < 0.5 ? 1 : 0) : kind === 'food' ? 1 : rm.w * rm.h >= 6 ? 2 : 1;
    const picked = [];
    for (let t = 0; t < 12 && picked.length < wantBack && backs.length; t++) { const e = backs[Math.floor(rnd() * backs.length)]; if (!picked.some((p) => Math.abs(p.c - e.c) + Math.abs(p.r - e.r) < 2)) picked.push(e); }
    for (const e of picked) { setWall(map, e.c, e.r, e.d, 0); rm.doors.push([e.c, e.r, e.d]); }
    if (kind === 'closed' && !picked.length) { const e = edgesOf(rm, k, (kk) => kk === K.room)[0]; if (e) { setWall(map, e.c, e.r, e.d, 0); rm.doors.push([e.c, e.r, e.d]); } }
  });
  // staff doors: a service corridor onto the concourse or the atrium, now and then (never at its very end)
  eachCell(map, (c, r, i) => {
    if (ml.kind[i] !== K.svc || svcEnd(c, r)) return;
    for (let d = 0; d < 4; d++) { const c2 = c + DIRS[d][0]; const r2 = r + DIRS[d][1]; if (inside(map, c2, r2) && isPub(ml.kind[at(c2, r2)]) && !map.deep[at(c2, r2)] && hash2(c * 4 + d, r, ns + 51) < 0.22) setWall(map, c, r, d, 0); }
  });
  if (!allReached(map)) connectAll(map, rnd);
  limitRuns(map, 6, rnd, (i) => ml.kind[i] !== K.svc, () => M.KIND.wall);
  // ---- 6. pillars round the atrium (not by the fountain or the well)
  for (let vr = ar0 + 1; vr < ar0 + ah; vr++) for (let vc = ac0 + 1; vc < ac0 + aw; vc++) {
    const four = [[vc - 1, vr - 1], [vc, vr - 1], [vc - 1, vr], [vc, vr]];
    if (four.some(([a, b]) => map.deep[at(a, b)])) continue;
    if ((vc + vr) % 2 === 0 || hash2(vc, vr, ns + 3) < 0.3) map.pillar[vr * (n + 1) + vc] = 1;
  }
  mallLight(map, X);
  const starts = map.rooms.filter((rm) => ['shop', 'clothes', 'toys', 'cafe', 'food', 'staff', 'store', 'office'].includes(rm.kind) && rm.w >= 2 && rm.h >= 2);
  return starts.length ? starts : map.rooms.filter((rm) => rm.kind !== 'atrium' && rm.w >= 2 && rm.h >= 2);
}

/** The light: after hours. The atrium under its skylight in moonlight; the concourses with every other light still on;
 *  the open shops dim, the locked ones dark (their signs do the lighting: fx); the food court a little brighter; the
 *  service corridors and storerooms on bare, flickering lamps; the toilets bright and buzzing. Palette (theme): 0 warm
 *  white, 1 moonlight, 2 sodium. */
function mallLight(map, X) {
  const { rnd, ns, dk } = X; const ml = map.ml; const K = ml.K;
  eachCell(map, (c, r, i) => {
    const kd = ml.kind[i]; const v = vnoise(c, r, 3.0, ns) * 0.7 + vnoise(c, r, 1.3, ns + 7) * 0.3;
    map.flick[i] = 0; map.lamp[i] = 0; map.tint[i] = 0; map.damp[i] = 0;
    if (kd === K.atrium) { map.light[i] = 0.4 + rnd() * 0.05; map.lamp[i] = 1; } else if (kd === K.conc) {
      map.light[i] = (c + r) % 2 === 0 && v > 0.22 + dk ? 0.52 + rnd() * 0.08 : 0.2 + rnd() * 0.05; map.flick[i] = rnd() < 0.12 ? 1 : 0;
    } else if (kd === K.svc) { map.light[i] = v < 0.3 + dk ? 0.05 : 0.22 + rnd() * 0.06; map.flick[i] = rnd() < 0.3 ? 1 : rnd() < 0.1 ? 2 : 0; map.lamp[i] = 2; map.tint[i] = 2; map.damp[i] = v > 0.75 ? 0.4 : 0; } else {
      const rm = map.rooms[ml.roomAt[i]];
      const base = { shop: 0.3, clothes: 0.28, toys: 0.32, cafe: 0.3, closed: 0.08, food: 0.4, toilets: 0.58, staff: 0.42, office: 0.36, store: 0.16 }[rm.kind] ?? 0.3;
      const dead = rm.kind !== 'food' && hash2(rm.c0, rm.r0, ns + 13) < 0.1 + dk;
      map.light[i] = dead ? 0.05 : base + rnd() * 0.05;
      if (rm.kind === 'toilets') map.flick[i] = rnd() < 0.4 ? 1 : 0;
      if (rm.kind === 'store') { map.lamp[i] = 2; map.tint[i] = 2; map.flick[i] = rnd() < 0.2 ? 1 : 0; }
    }
  });
}

export const mallLayout = {
  build: (map, X) => buildMall(map, X),
  // (Shrunk's mouse holes: never through a shop front's glass, from either side, the escalators' well or the toilets' cubicles)
  holeOk: (map, c, r, d) => !map.ml || (!(map.rooms[map.ml.roomAt[r * map.cols + c]] && map.rooms[map.ml.roomAt[r * map.cols + c]].kind === 'toilets') && !(map.ml.well && r >= map.ml.well.r0 && r < map.ml.well.r0 + map.ml.well.h && c >= map.ml.well.c0 && c < map.ml.well.c0 + map.ml.well.w) && !map.ml.front.some((e) => (e.c === c && e.r === r && e.d === d) || (e.c + M.DIRS[e.d][0] === c && e.r + M.DIRS[e.d][1] === r && (e.d + 2) % 4 === d))),
  // (the mall's doors: the end of a concourse; the elevator and the vault at a corridor's end)
  exitOk: (map, c, r, d) => Boolean(map.ml) && map.ml.kind[r * map.cols + c] === map.ml.K.conc && M.edgeKind(map, c, r, d) === M.KIND.wall,
  // (breakers and the vault's switches: shops' back rooms, storerooms, the service corridors; not out in the atrium or
  // the food court)
  breakerOk: (map, c, r) => { const ml = map.ml; if (!ml) return false; const i = r * map.cols + c; const k = ml.kind[i]; if (k === ml.K.svc) return true; if (k !== ml.K.room) return false; return !['food'].includes(map.rooms[ml.roomAt[i]].kind); },
  liftOk: (map, c, r) => ![0, 1, 2, 3].some((d) => inside(map, c + DIRS[d][0], r + DIRS[d][1]) && map.deep && map.deep[(r + DIRS[d][1]) * map.cols + c + DIRS[d][0]]),
  vaultOk: (map, c, r) => ![0, 1, 2, 3].some((d) => inside(map, c + DIRS[d][0], r + DIRS[d][1]) && map.deep && map.deep[(r + DIRS[d][1]) * map.cols + c + DIRS[d][0]]),
};

// ------------------------------------------------------------------ the furniture, and what's lying about
const WH = [0.86, 0.86, 0.84]; const DK = [0.05, 0.05, 0.06]; const STEEL = [0.6, 0.62, 0.64]; const WOOD = [0.42, 0.27, 0.14];
const RED = [0.7, 0.1, 0.08]; const BLU = [0.1, 0.25, 0.62]; const YEL = [0.85, 0.62, 0.06]; const GRN = [0.1, 0.42, 0.16];
const OWN = {
  cart: {
    name: 'shopping cart', icon: '🛒', size: [0.6, 1.02, 0.96], hp: 260, mat: 'metal', heavy: true,
    col: [STEEL, [0.45, 0.47, 0.5], DK, RED],
    parts: [
      ['box', 0, 0.55, 0.05, 0.56, 0.02, 0.8, 0], ['box', 0, 0.75, -0.33, 0.56, 0.42, 0.02, 0], ['box', 0, 0.7, 0.44, 0.48, 0.32, 0.02, 0], ['box', -0.28, 0.72, 0.05, 0.02, 0.36, 0.8, 0], ['box', 0.28, 0.72, 0.05, 0.02, 0.36, 0.8, 0],
      ...[-0.15, 0, 0.15].map((x) => ['box', x, 0.72, 0.05, 0.01, 0.34, 0.78, 1]), ['box', 0, 0.94, -0.42, 0.56, 0.04, 0.04, 3],
      ['box', -0.22, 0.3, 0.05, 0.03, 0.5, 0.75, 1], ['box', 0.22, 0.3, 0.05, 0.03, 0.5, 0.75, 1], ['box', 0, 0.22, 0.05, 0.46, 0.02, 0.7, 1],
      ...[[-0.22, -0.32], [0.22, -0.32], [-0.2, 0.4], [0.2, 0.4]].map(([x, z]) => ['cyl', x, 0, z, 0.05, 0.08, 2, 0.05, 8]),
    ],
  },
  mannequin: {
    name: 'mannequin', icon: '🧍', size: [0.5, 1.82, 0.36], hp: 120, mat: 'plastic',
    col: [[0.86, 0.78, 0.68], [0.15, 0.5, 0.6], [0.2, 0.22, 0.35], [0.22, 0.18, 0.14], YEL, DK],
    parts: [
      ['cyl', 0, 0, 0, 0.2, 0.03, 5, 0.2, 12], ['cyl', 0, 0.03, 0, 0.02, 0.15, 5], ['box', -0.08, 0.5, 0, 0.11, 0.78, 0.13, 2], ['box', 0.08, 0.5, 0, 0.11, 0.78, 0.13, 2],
      ['box', 0, 1.18, 0, 0.36, 0.6, 0.2, 1], ['box', -0.22, 1.15, 0, 0.08, 0.55, 0.09, 0], ['box', 0.22, 1.5, 0, 0.08, 0.5, 0.09, 0, 0.0],
      ['cyl', 0, 1.48, 0, 0.05, 0.06, 0], ['cyl', 0, 1.53, 0, 0.12, 0.22, 0, 0.11, 12], ['box', 0, 1.62, 0.115, 0.08, 0.018, 0.004, 3], ['box', -0.04, 1.67, 0.112, 0.02, 0.025, 0.004, 3], ['box', 0.04, 1.67, 0.112, 0.02, 0.025, 0.004, 3],
      ['cyl', 0, 1.74, 0, 0.13, 0.04, 4, 0.13, 12], ['box', 0, 1.75, 0.13, 0.22, 0.015, 0.12, 4],
    ],
  },
  fcchair: {
    name: 'food court chair', icon: '🪑', size: [0.46, 0.84, 0.46], hp: 90, mat: 'plastic',
    col: [[0.75, 0.3, 0.08], STEEL],
    parts: [['box', 0, 0.45, 0, 0.44, 0.04, 0.44, 0], ['box', 0, 0.66, 0.2, 0.44, 0.38, 0.03, 0, -0.1], ...[[-0.19, -0.19], [0.19, -0.19], [-0.19, 0.19], [0.19, 0.19]].map(([x, z]) => ['box', x, 0.22, z, 0.03, 0.44, 0.03, 1])],
  },
  planter: {
    name: 'plant pot', icon: '🪴', size: [0.56, 1.3, 0.56], hp: 110, mat: 'glass',
    col: [[0.55, 0.32, 0.18], [0.12, 0.4, 0.14], [0.08, 0.3, 0.1], [0.3, 0.22, 0.14]],
    parts: [['cyl', 0, 0, 0, 0.22, 0.46, 0, 0.28, 12], ['cyl', 0, 0.44, 0, 0.27, 0.04, 3, 0.27, 12], ['cyl', 0, 0.48, 0, 0.03, 0.4, 3], ['cyl', 0, 0.8, 0, 0.26, 0.24, 1, 0.18, 10], ['cyl', 0.05, 1.0, 0.03, 0.2, 0.22, 2, 0.08, 10]],
  },
  aboard: {
    name: 'sale sign', icon: '🪧', size: [0.5, 0.92, 0.5], hp: 50, mat: 'wood',
    col: [[0.12, 0.12, 0.13], [0.9, 0.88, 0.82], RED],
    parts: [['box', 0, 0.45, -0.12, 0.5, 0.9, 0.03, 0, -0.27], ['box', 0, 0.45, 0.12, 0.5, 0.9, 0.03, 0, 0.27], ['box', 0, 0.5, 0.142, 0.38, 0.5, 0.004, 1, 0.27], ['box', 0, 0.58, 0.152, 0.3, 0.12, 0.004, 2, 0.27]],
  },
  basket: {
    name: 'shopping basket', icon: '🧺', size: [0.44, 0.3, 0.32], hp: 40, mat: 'plastic',
    col: [RED, STEEL],
    parts: [['box', 0, 0.12, 0, 0.42, 0.24, 0.3, 0], ['box', 0, 0.27, -0.14, 0.4, 0.02, 0.02, 1], ['box', 0, 0.27, 0.14, 0.4, 0.02, 0.02, 1]],
  },
  // ---- the furniture (fixed)
  bench: {
    name: 'mall bench', icon: '🪑', size: [1.7, 0.82, 0.6], hp: 500, mat: 'wood', heavy: true, fixed: true,
    col: [WOOD, [0.2, 0.2, 0.22]],
    parts: [...[-0.18, -0.06, 0.06, 0.18].map((z) => ['box', 0, 0.44, z, 1.7, 0.04, 0.09, 0]), ['box', 0, 0.68, 0.27, 1.7, 0.26, 0.04, 0, -0.15], ...[-0.72, 0.72].flatMap((x) => [['box', x, 0.22, 0, 0.06, 0.44, 0.52, 1], ['box', x, 0.6, 0.1, 0.06, 0.06, 0.4, 1]])],
  },
  kiosk: {
    name: 'kiosk', icon: '🏪', size: [1.1, 2.3, 1.1], hp: 700, mat: 'wood', heavy: true, fixed: true,
    col: [[0.82, 0.78, 0.7], [0.5, 0.18, 0.12], [0.62, 0.8, 0.85], [0.9, 0.9, 0.86], WOOD, YEL],
    parts: [['box', 0, 0.5, 0, 1.1, 1.0, 1.1, 0], ['box', 0, 1.02, 0, 1.16, 0.05, 1.16, 4], ['box', 0, 1.45, 0, 0.9, 0.8, 0.9, 2], ['box', 0, 2.0, 0, 1.16, 0.25, 1.16, 1], ['box', 0, 2.2, 0, 1.0, 0.15, 1.0, 5], ['box', -0.25, 1.15, 0.25, 0.3, 0.2, 0.2, 3], ['box', 0.25, 1.12, -0.1, 0.25, 0.15, 0.3, 5]],
  },
  fctable: {
    name: 'food court table', icon: '🍽️', size: [0.9, 0.76, 0.9], hp: 300, mat: 'plastic', heavy: true, fixed: true,
    col: [[0.85, 0.82, 0.76], STEEL, [0.9, 0.5, 0.12]],
    parts: [['box', 0, 0.74, 0, 0.9, 0.04, 0.9, 0], ['cyl', 0, 0, 0, 0.06, 0.72, 1], ['cyl', 0, 0, 0, 0.3, 0.03, 1, 0.3, 12], ['box', 0.15, 0.775, -0.1, 0.32, 0.01, 0.24, 2]],
  },
  counter: {
    name: 'shop counter', icon: '🛍️', size: [1.6, 1.25, 0.65], hp: 500, mat: 'wood', heavy: true, fixed: true,
    col: [[0.75, 0.7, 0.62], WOOD, DK, [0.2, 0.32, 0.36], [0.9, 0.9, 0.86]],
    parts: [['box', 0, 0.5, 0, 1.6, 1.0, 0.62, 0], ['box', 0, 1.02, 0, 1.64, 0.05, 0.66, 1], ['box', 0.45, 1.15, 0, 0.36, 0.2, 0.3, 2], ['box', 0.45, 1.28, -0.08, 0.3, 0.06, 0.05, 3], ['box', -0.4, 1.07, 0.05, 0.4, 0.04, 0.3, 4]],
  },
  fcounter: {
    name: 'food counter', icon: '🍔', size: [2.0, 1.2, 0.8], hp: 600, mat: 'metal', heavy: true, fixed: true,
    col: [STEEL, [0.82, 0.82, 0.8], DK, [0.92, 0.55, 0.15], [0.75, 0.15, 0.1]],
    parts: [['box', 0, 0.5, 0, 2.0, 1.0, 0.78, 0], ['box', 0, 1.02, 0, 2.04, 0.04, 0.82, 1], ['box', 0, 0.55, 0.392, 1.9, 0.5, 0.004, 3], ['box', -0.6, 1.14, -0.15, 0.4, 0.2, 0.36, 1], ['box', 0.5, 1.1, -0.2, 0.6, 0.12, 0.3, 4], ['box', 0.1, 1.16, -0.1, 0.25, 0.25, 0.25, 2]],
  },
  shelves: {
    name: 'shop shelving', icon: '🗃️', size: [1.2, 1.8, 0.5], hp: 400, mat: 'metal', heavy: true, fixed: true,
    col: [[0.75, 0.76, 0.76], [0.9, 0.9, 0.88], RED, BLU, YEL, GRN, [0.62, 0.46, 0.28]],
    parts: [['box', 0, 0.9, -0.22, 1.2, 1.8, 0.04, 0], ...[0.1, 0.55, 1.0, 1.45].map((y) => ['box', 0, y, 0, 1.2, 0.03, 0.48, 1]), ...[0.25, 0.7, 1.15, 1.6].flatMap((y, k) => [['box', -0.35, y, 0, 0.36, 0.26, 0.36, 2 + (k % 5)], ['box', 0.1, y - 0.03, 0.02, 0.3, 0.2, 0.34, 2 + ((k + 2) % 5)], ['box', 0.42, y, 0, 0.26, 0.24, 0.32, 2 + ((k + 3) % 5)]])],
  },
  rail: {
    name: 'clothes rail', icon: '👕', size: [1.3, 1.55, 0.55], hp: 250, mat: 'metal', heavy: true, fixed: true,
    col: [STEEL, [0.15, 0.45, 0.6], [0.7, 0.25, 0.3], [0.85, 0.75, 0.3], [0.25, 0.55, 0.3], [0.88, 0.88, 0.85]],
    parts: [['box', -0.62, 0.75, 0, 0.04, 1.5, 0.04, 0], ['box', 0.62, 0.75, 0, 0.04, 1.5, 0.04, 0], ['box', 0, 1.5, 0, 1.28, 0.03, 0.03, 0], ['box', -0.62, 0.02, 0, 0.06, 0.04, 0.5, 0], ['box', 0.62, 0.02, 0, 0.06, 0.04, 0.5, 0], ...[-0.45, -0.25, -0.05, 0.15, 0.35, 0.5].map((x, k) => ['box', x, 1.12, 0, 0.16, 0.72, 0.42, 1 + (k % 5)])],
  },
  mtable: {
    name: 'staff table', icon: '🍽️', size: [1.4, 0.76, 0.8], hp: 300, mat: 'wood', heavy: true, fixed: true,
    col: [[0.6, 0.48, 0.32], STEEL, WH],
    parts: [['box', 0, 0.74, 0, 1.4, 0.04, 0.8, 0], ...[[-0.62, -0.32], [0.62, -0.32], [-0.62, 0.32], [0.62, 0.32]].map(([x, z]) => ['box', x, 0.36, z, 0.04, 0.72, 0.04, 1]), ['cyl', 0.3, 0.76, 0.1, 0.045, 0.1, 2, 0.04, 8]],
  },
  coinride: {
    name: 'coin-ride rocket', icon: '🚀', size: [0.92, 1.6, 1.16], hp: 600, mat: 'metal', heavy: true, fixed: true,
    col: [[0.85, 0.85, 0.82], [0.75, 0.12, 0.1], [0.1, 0.3, 0.65], [0.95, 0.75, 0.15], DK, [0.6, 0.85, 0.95]],
    parts: [
      ['box', 0, 0.12, 0, 0.92, 0.24, 1.16, 2], ['cyl', 0, 0.24, 0.05, 0.3, 0.9, 0, 0.32, 14], ['cyl', 0, 1.14, 0.05, 0.32, 0.22, 1, 0.12, 14], ['cyl', 0, 1.36, 0.05, 0.12, 0.18, 1, 0.01, 10],
      ['box', -0.36, 0.45, 0.05, 0.14, 0.4, 0.4, 1], ['box', 0.36, 0.45, 0.05, 0.14, 0.4, 0.4, 1], ['box', 0, 0.45, 0.4, 0.14, 0.4, 0.3, 1],
      ['cyl', 0, 0.82, 0.33, 0.12, 0.004, 5, 0.12, 12], ['box', 0, 0.58, -0.3, 0.36, 0.1, 0.34, 2], ['box', 0.0, 0.55, -0.5, 0.3, 0.5, 0.12, 3], ['box', 0.0, 0.7, -0.565, 0.06, 0.02, 0.004, 4],
    ],
  },
};

/** Where the map puts its furniture (objects.place): benches round the atrium facing the fountain, a kiosk or two out
 *  in it, the coin ride against its wall; the food court's counters along its back walls, tables with chairs round
 *  them; shelving and counters in the shops, rails and mannequins in the clothes shops, boxes behind the glass of the
 *  locked ones; shelving in the storerooms, a table and lockers in the staff room. */
function furnish(map, rnd) {
  const out = []; const ml = map.ml; if (!ml) return out;
  const SZ = (k) => (OWN[k] ? OWN[k].size : [0.6, 1, 0.6]);
  const wallOn = (c, r, d) => M.wallAt(map, c, r, d) && M.edgeKind(map, c, r, d) === M.KIND.wall;
  const put = (c, r, d, k, along = 0, out2 = 0) => {
    const s = SZ(k); const [dx, dz] = DIRS[d]; const off = C / 2 - HW - s[2] / 2 - 0.04 - out2; const ax = d % 2 ? [0, 1] : [1, 0];
    out.push({ k, x: (c + 0.5) * C + dx * off + ax[0] * along, z: (r + 0.5) * C + dz * off + ax[1] * along, yaw: BACK[d] });
  };
  const taken = new Set(); const take = (c, r) => taken.add(r * map.cols + c); const free = (c, r) => !taken.has(r * map.cols + c);
  for (const rm of map.rooms) {
    const cells = []; for (let r = rm.r0; r < rm.r0 + rm.h; r++) for (let c = rm.c0; c < rm.c0 + rm.w; c++) if (!map.deep[r * map.cols + c]) cells.push([c, r]);
    const isDoor = (c, r) => rm.doors.some(([a, b]) => a === c && b === r);
    const nearDeep = (c, r) => [0, 1, 2, 3].some((d) => inside(map, c + DIRS[d][0], r + DIRS[d][1]) && map.deep[(r + DIRS[d][1]) * map.cols + c + DIRS[d][0]]);
    if (rm.kind === 'atrium') {
      // the coin ride against a wall, benches facing the fountain from beside it, a kiosk out in the open
      let ride = false;
      const inAtrium = (c, r) => inside(map, c, r) && ml.kind[r * map.cols + c] === ml.K.atrium && !map.deep[r * map.cols + c];
      for (const [c, r] of cells.slice().sort((a, b) => hash2(a[0], a[1], 5) - hash2(b[0], b[1], 5))) {
        const ws = [0, 1, 2, 3].filter((d) => wallOn(c, r, d)); if (!ws.length || !free(c, r)) continue;
        // (the ride: against the middle of a wall, the atrium all round it on its other three sides)
        if (!ride && !nearDeep(c, r) && ws.length === 1 && [0, 1, 2, 3].filter((e) => e !== ws[0]).every((e) => !M.wallAt(map, c, r, e) && inAtrium(c + DIRS[e][0], r + DIRS[e][1]))) { put(c, r, ws[0], 'coinride'); take(c, r); ride = true; continue; }
      }
      // (a small atrium has no wall clear of the fountain: then beside it, between the wall and the basin)
      for (const [c, r] of ride ? [] : cells) {
        const ws = [0, 1, 2, 3].filter((d) => wallOn(c, r, d));
        if (ride || ws.length !== 1 || !free(c, r) || ![0, 1, 2, 3].filter((e) => e !== ws[0]).every((e) => !M.wallAt(map, c, r, e) && (inAtrium(c + DIRS[e][0], r + DIRS[e][1]) || map.deep[(r + DIRS[e][1]) * map.cols + c + DIRS[e][0]] === 1))) continue;
        put(c, r, ws[0], 'coinride'); take(c, r); ride = true;
      }
      // (benches beside the fountain, their backs to the wall, facing it)
      for (const [c, r] of cells) {
        if (!free(c, r) || !nearDeep(c, r) || rnd() > 0.7) continue;
        const d = [0, 1, 2, 3].find((e) => inside(map, c + DIRS[e][0], r + DIRS[e][1]) && map.deep[(r + DIRS[e][1]) * map.cols + c + DIRS[e][0]] === 1);
        if (d != null && wallOn(c, r, (d + 2) % 4)) { put(c, r, (d + 2) % 4, 'bench'); take(c, r); }
      }
      // (a kiosk: on the corner where four of the atrium's cells meet, where there's no pillar, so it never closes a cell off)
      const corners = [];
      for (let vr = rm.r0 + 1; vr < rm.r0 + rm.h; vr++) for (let vc = rm.c0 + 1; vc < rm.c0 + rm.w; vc++) {
        const four = [[vc - 1, vr - 1], [vc, vr - 1], [vc - 1, vr], [vc, vr]];
        if (map.pillar[vr * (map.cols + 1) + vc] || !four.every(([a, b]) => inAtrium(a, b) && free(a, b))) continue;
        corners.push([vc, vr]);
      }
      if (corners.length) { const [vc, vr] = corners[Math.floor(rnd() * corners.length)]; out.push({ k: 'kiosk', x: vc * C, z: vr * C, yaw: rnd() < 0.5 ? 0 : Math.PI / 2 }); }
      continue;
    }
    if (rm.kind === 'food') {
      const fr = ml.front.filter((f) => f.room === map.rooms.indexOf(rm));
      for (const [c, r] of cells) {
        const ws = [0, 1, 2, 3].filter((d) => wallOn(c, r, d) && !fr.some((f) => f.c === c && f.r === r && f.d === d));
        if (ws.length && rnd() < 0.7) { put(c, r, ws[0], 'fcounter'); take(c, r); continue; }
        if ((c + r) % 2 === 0) {
          const x = (c + 0.5) * C + (rnd() - 0.5) * 0.4; const z = (r + 0.5) * C + (rnd() - 0.5) * 0.4;
          out.push({ k: 'fctable', x, z, yaw: 0 }); take(c, r);
          for (const [dx, dz, yaw] of [[0, -0.72, 0], [0, 0.72, Math.PI], [-0.72, 0, -Math.PI / 2], [0.72, 0, Math.PI / 2]]) if (rnd() < 0.6) out.push({ k: 'fcchair', x: x + dx, z: z + dz, yaw });
        }
      }
      continue;
    }
    for (const [c, r] of cells) {
      if (isDoor(c, r) || !free(c, r)) continue;
      const fronts = ml.front.filter((f) => f.c === c && f.r === r);
      const ws = [0, 1, 2, 3].filter((d) => wallOn(c, r, d) && !fronts.some((f) => f.d === d));
      if (!ws.length) continue;
      const d = ws[Math.floor(rnd() * ws.length)]; const pick = rnd();
      const k = {
        shop: pick < 0.55 ? 'shelves' : pick < 0.75 ? 'counter' : null,
        toys: pick < 0.65 ? 'shelves' : pick < 0.8 ? 'counter' : null,
        clothes: pick < 0.5 ? 'rail' : pick < 0.65 ? 'counter' : null,
        cafe: pick < 0.4 ? 'counter' : pick < 0.6 ? 'fctable' : null,
        closed: pick < 0.4 ? 'shelves' : pick < 0.55 ? 'rail' : null,
        store: pick < 0.7 ? 'shelves' : null,
        staff: pick < 0.4 ? 'mtable' : null,
        office: pick < 0.4 ? 'counter' : null,
      }[rm.kind];
      if (!k || rnd() < 0.2) continue;
      if (k === 'fctable') { out.push({ k, x: (c + 0.5) * C, z: (r + 0.5) * C, yaw: 0 }); take(c, r); continue; }
      put(c, r, d, k, (rnd() - 0.5) * Math.max(0, C - SZ(k)[0] - 0.4)); take(c, r);
      if (rm.kind === 'clothes' && rnd() < 0.6) out.push({ k: 'mannequin', x: (c + 0.5) * C + (rnd() - 0.5) * 0.6, z: (r + 0.5) * C + (rnd() - 0.5) * 0.6, yaw: BACK[(d + 2) % 4] + Math.PI });
    }
  }
  return out;
}

// ------------------------------------------------------------------ the pictures (canvas)
const SIGNS = ['PEBBLE & PINE', 'SUNNY SOCKS', 'MR. TOAST', 'LUMEN LAMPS', 'BOOKWORM', 'TINY TUNES', 'PRETZEL PLANET', 'GLOW GAMES', 'COSY CORNER', 'PAPER KITE', 'BRIGHTSIDE SHOES', 'PENNY\'S PETS', 'TOYBOX', 'COOL BEANS', 'THREADS', 'GADGET GARAGE',
  'NOODLE NOOK', 'BURGER BARN', 'TACO TOWN', 'PIZZA PALACE', 'SALAD BOWL', 'WAFFLE WORKS', 'FOOD COURT', 'TOILETS', 'STAFF ONLY', 'LOWMEADOW CENTRE', 'SALE', 'CLOSED', 'OPEN', 'EXIT', 'LOST PROPERTY', 'CUSTOMER SERVICE'];
const SIGN_BG = ['#2a6f4e', '#d9862a', '#b8452f', '#3b4fa3', '#6b3f8f', '#1f7f8f', '#c7792a', '#2f8a3a', '#8f3f5f', '#3a6fb0', '#a8432a', '#4f8a2a', '#c43a6a', '#5f3f2a', '#2a2a3a', '#3f6f8f'];
function signsTex(lib) {
  return lib.canvas('ml-signs', [1024, 512], (g, w, h) => {
    const sw = w / 4; const sh = h / 8;
    SIGNS.forEach((t, k) => {
      const x = (k % 4) * sw; const y = Math.floor(k / 4) * sh;
      g.save(); g.beginPath(); g.rect(x, y, sw, sh); g.clip();
      g.fillStyle = k < 16 ? SIGN_BG[k] : k < 22 ? '#f0e4c8' : '#1d2b3a'; g.fillRect(x + 2, y + 2, sw - 4, sh - 4);
      g.fillStyle = k >= 16 && k < 22 ? '#8a2a1a' : '#fff6e4';
      let fs = 34; g.font = `bold ${fs}px "Trebuchet MS", Arial, sans-serif, "Noto Color Emoji"`; while (fs > 12 && g.measureText(t).width > sw - 20) { fs -= 1; g.font = `bold ${fs}px "Trebuchet MS", Arial, sans-serif, "Noto Color Emoji"`; }
      g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(t, x + sw / 2, y + sh / 2 + 1);
      g.restore();
    });
  });
}
const signUV = (k) => { const u0 = (k % 4) * 0.25; const row = Math.floor(k / 4); return [u0, 1 - (row + 1) / 8, u0 + 0.25, 1 - row / 8]; };
/** A shop window at night: the dim inside behind the glass (shelves, a friendly mannequin, price tags). */
function windowTex(lib) {
  return lib.canvas('ml-window', [256, 128], (g, w, h, r) => {
    const grd = g.createLinearGradient(0, 0, 0, h); grd.addColorStop(0, '#1b1a1f'); grd.addColorStop(1, '#2a2622'); g.fillStyle = grd; g.fillRect(0, 0, w, h);
    for (const y of [36, 70, 104]) { g.fillStyle = '#3a3530'; g.fillRect(8, y, w - 16, 4); for (let x = 12; x < w - 20; x += 14 + r() * 10) { g.fillStyle = ['#5a3a2a', '#2a4a5a', '#5a5a2a', '#3a2a4a'][Math.floor(r() * 4)]; g.fillRect(x, y - 10 - r() * 14, 8 + r() * 10, 10 + r() * 14); } }
    g.fillStyle = '#6a625a'; g.beginPath(); g.arc(w * 0.78, 30, 9, 0, TAU); g.fill(); g.fillRect(w * 0.78 - 11, 40, 22, 40); g.fillRect(w * 0.78 - 8, 80, 6, 40); g.fillRect(w * 0.78 + 2, 80, 6, 40);
    g.fillStyle = '#d9c9a8'; for (let k = 0; k < 6; k++) g.fillRect(16 + r() * (w - 40), 20 + r() * 90, 8, 5);
  });
}
/** A roller shutter: horizontal slats, a bottom bar. */
function shutterTex(lib) {
  return lib.canvas('ml-shutter', 128, (g, w) => {
    for (let y = 0; y < w; y += 8) { const grd = g.createLinearGradient(0, y, 0, y + 8); grd.addColorStop(0, '#9aa0a2'); grd.addColorStop(0.5, '#c8cccd'); grd.addColorStop(1, '#6a7072'); g.fillStyle = grd; g.fillRect(0, y, w, 8); }
  }, { repeat: true });
}
/** The food court's menus: rows of dishes and prices, a picture. */
function menuTex(lib) {
  return lib.canvas('ml-menu', [256, 128], (g, w, h, r) => {
    g.fillStyle = '#1a1a1c'; g.fillRect(0, 0, w, h);
    for (let k = 0; k < 3; k++) { const x = 8 + k * 84; g.fillStyle = ['#c8642a', '#d9b02a', '#5a9a3a'][k]; g.beginPath(); g.arc(x + 38, 34, 22, 0, TAU); g.fill(); g.fillStyle = '#eae2d0'; for (let j = 0; j < 4; j++) { g.fillRect(x + 4, 66 + j * 14, 46 + r() * 16, 5); g.fillRect(x + 66, 66 + j * 14, 10, 5); } }
  });
}
/** The mall directory: a plan of coloured shop blocks round the atrium, YOU ARE HERE. */
function directoryTex(lib) {
  return lib.canvas('ml-dir', [256, 320], (g, w, h, r) => {
    g.fillStyle = '#1d2b3a'; g.fillRect(0, 0, w, h); g.fillStyle = '#fff6e4'; g.font = 'bold 22px Arial, sans-serif, "Noto Color Emoji"'; g.textAlign = 'center'; g.fillText('LOWMEADOW CENTRE', w / 2, 30);
    g.fillStyle = '#e8e2d2'; g.fillRect(20, 50, w - 40, h - 110);
    for (let k = 0; k < 18; k++) { g.fillStyle = SIGN_BG[k % 16]; g.fillRect(28 + (k % 6) * 34, 60 + Math.floor(k / 6) * 62, 28, 50); }
    g.fillStyle = '#8fc4e8'; g.beginPath(); g.arc(w / 2, 150, 18, 0, TAU); g.fill();
    g.fillStyle = '#d0302a'; g.beginPath(); g.arc(w / 2 + 40, 190, 7, 0, TAU); g.fill(); g.fillStyle = '#fff6e4'; g.font = 'bold 14px Arial, sans-serif, "Noto Color Emoji"'; g.fillText('YOU ARE HERE', w / 2, h - 28);
  });
}
function blobTex(lib) {
  return lib.canvas('ml-blob', 64, (g, w) => { const grd = g.createRadialGradient(w / 2, w / 2, 1, w / 2, w / 2, w / 2); grd.addColorStop(0, 'rgba(255,255,255,1)'); grd.addColorStop(0.5, 'rgba(255,255,255,0.4)'); grd.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = grd; g.fillRect(0, 0, w, w); });
}
function rippleTex(lib) {
  return lib.canvas('ml-ripple', 128, (g, w) => {
    const img = g.createImageData(w, w); const hts = new Float32Array(w * w); const waves = [[1, 2, 0.3], [3, -1, 1.7], [-2, 3, 2.9], [4, 1, 4.1]];
    for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) { let v = 0; for (const [a, b, p] of waves) v += Math.sin(((a * x + b * y) / w) * TAU + p) / Math.hypot(a, b); hts[y * w + x] = v; }
    for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) { const dx = hts[y * w + ((x + 1) % w)] - hts[y * w + ((x + w - 1) % w)]; const dy = hts[((y + 1) % w) * w + x] - hts[((y + w - 1) % w) * w + x]; const L = Math.hypot(dx, dy, 0.6); const i = (y * w + x) * 4; img.data[i] = Math.round((-dx / L * 0.5 + 0.5) * 255); img.data[i + 1] = Math.round((-dy / L * 0.5 + 0.5) * 255); img.data[i + 2] = Math.round((0.6 / L * 0.5 + 0.5) * 255); img.data[i + 3] = 255; }
    g.putImageData(img, 0, 0);
  }, { repeat: true, srgb: false });
}

// ------------------------------------------------------------------ shared: where the signs, the speaker and the ride are
/** An edge's middle and the way along it. */
function edgeOf(c, r, d) { const [dx, dz] = DIRS[d]; return { x: (c + 0.5) * C + dx * C / 2, z: (r + 0.5) * C + dz * C / 2, dx, dz, px: -dz, pz: dx, yaw: d % 2 ? Math.PI / 2 : 0 }; }
/** Each shop's sign over its front, on the concourse side ({ x, y, z, yaw (facing out), w, slot }), and the food court's. */
function signsOf(map) {
  const ml = map.ml; if (!ml) return [];
  const out = []; const byRoom = new Map();
  for (const f of ml.front) { if (!byRoom.has(f.room)) byRoom.set(f.room, []); byRoom.get(f.room).push(f); }
  for (const [k, fr] of byRoom) {
    const rm = map.rooms[k];
    // (the middle edge of its longest straight run of front, facing the same way)
    const byD = [0, 1, 2, 3].map((d) => fr.filter((f) => f.d === d)); const run = byD.sort((a, b) => b.length - a.length)[0];
    if (!run.length) continue;
    run.sort((a, b) => a.c + a.r - (b.c + b.r)); const f = run[Math.floor(run.length / 2)];
    const e = edgeOf(f.c, f.r, f.d); const span = run.length * C;
    const g = run.length % 2 ? null : edgeOf(run[run.length / 2 - 1].c, run[run.length / 2 - 1].r, f.d);
    const mid = g ? [(e.x + g.x) / 2, (e.z + g.z) / 2] : [e.x, e.z];
    const slot = rm.kind === 'food' ? 22 : Math.floor(hash2(rm.c0, rm.r0, map.seed % 9973) * 16);
    // (in front of the fascia over the doorway, or of the shutter box over the glass)
    out.push({ x: mid[0] + e.dx * (HW + 0.09), y: 2.68, z: mid[1] + e.dz * (HW + 0.09), yaw: Math.atan2(e.dx, e.dz), w: Math.min(2.3, span - 0.4), slot, room: k });
  }
  return out;
}
/** The speaker the music comes from: on the ceiling of one of the concourse cells by the atrium. */
function speakerOf(map) {
  const ml = map.ml; if (!ml) return null; const a = ml.arms; const rm = map.rooms[0];
  const pick = [[a.cn, rm.r0 - 1], [a.cs, rm.r0 + rm.h], [rm.c0 - 1, a.rw], [rm.c0 + rm.w, a.re]][Math.floor(hash2(rm.c0, rm.r0, map.seed % 991) * 4)];
  return inside(map, pick[0], pick[1]) ? [(pick[0] + 0.5) * C, M.ceilOf(map) - 0.06, (pick[1] + 0.5) * C] : null;
}

// ------------------------------------------------------------------ decorations
function mallProps(K) {
  const { onFace, faceYaw, spans, plate, cellLit, glowMaterial } = K;
  return {
    materials(T, lib, U) {
      const col = (c, o = {}) => cellLit(new T.MeshStandardMaterial({ color: c, roughness: 0.5, metalness: 0.1, vertexColors: true, ...o }), U);
      return {
        plain: { m: col(0xffffff), shadow: true },
        chrome: { m: col(0xffffff, { roughness: 0.2, metalness: 0.85 }), shadow: true },
        stone: { m: col(0xffffff, { roughness: 0.75 }), shadow: true },
        glass: { m: cellLit(new T.MeshStandardMaterial({ color: 0x9fb8c0, transparent: true, opacity: 0.16, roughness: 0.1, depthWrite: false }), U), order: 4 },
        window: { m: cellLit(new T.MeshStandardMaterial({ map: windowTex(lib), roughness: 0.8 }), U) },
        shutter: { m: cellLit(new T.MeshStandardMaterial({ map: shutterTex(lib), roughness: 0.45, metalness: 0.5, vertexColors: true }), U), shadow: true },
        menu: { m: glowMaterial(T, U, menuTex(lib), { gain: 2.2, dim: [0.25, 0.25, 0.24] }) },
        directory: { m: glowMaterial(T, U, directoryTex(lib), { gain: 2.0, dim: [0.3, 0.3, 0.3] }) },
        signs: { m: cellLit(new T.MeshStandardMaterial({ map: signsTex(lib), roughness: 0.5 }), U) },
        sky: { m: glowMaterial(T, U, lib.frost(), { color: 0x3a4a7a, gain: 0.8, dim: [0.1, 0.13, 0.22] }) },
        mirror: { m: col(0x8a9aa0, { roughness: 0.05, metalness: 0.9 }) },
        tile: { m: col(0xffffff, { roughness: 0.25 }) },
      };
    },
    fixed(X) {
      const { map, B, h } = X; const ml = map.ml; if (!ml) return;
      const H = M.ceilOf(map);
      // ---- the skylight over the atrium: panes of night sky in a frame
      const at0 = map.rooms[0];
      for (let r = at0.r0; r < at0.r0 + at0.h; r++) for (let c = at0.c0; c < at0.c0 + at0.w; c++) {
        const x = (c + 0.5) * C; const z = (r + 0.5) * C;
        B.at('sky', x, z).box(x, H - 0.006, z, C - 0.3, 0.01, C - 0.3);
        B.at('plain', x, z).box(x, H - 0.02, z, C, 0.03, 0.08, { col: [0.2, 0.2, 0.22] }); B.at('plain', x, z).box(x, H - 0.02, z, 0.08, 0.03, C, { col: [0.2, 0.2, 0.22] });
      }
      // ---- the fountain: a stone basin round its block, a pedestal with two bowls, coins on the bottom
      const F0 = ml.fountain;
      if (F0) {
        const x0 = F0.c0 * C + 0.08; const z0 = F0.r0 * C + 0.08; const x1 = (F0.c0 + F0.w) * C - 0.08; const z1 = (F0.r0 + F0.h) * C - 0.08; const cx = (x0 + x1) / 2; const cz = (z0 + z1) / 2;
        const stone = [0.72, 0.68, 0.6];
        for (const [ax, az, bx, bz] of [[x0, z0, x1, z0], [x1, z0, x1, z1], [x1, z1, x0, z1], [x0, z1, x0, z0]]) {
          const L = Math.hypot(bx - ax, bz - az); const yaw = Math.abs(bx - ax) > 0.1 ? 0 : Math.PI / 2;
          B.at('stone', (ax + bx) / 2, (az + bz) / 2).box((ax + bx) / 2, BASIN / 2, (az + bz) / 2, L + 0.3, BASIN, 0.3, { yaw, col: stone });
          B.at('stone', (ax + bx) / 2, (az + bz) / 2).box((ax + bx) / 2, BASIN + 0.03, (az + bz) / 2, L + 0.42, 0.06, 0.42, { yaw, col: [0.8, 0.77, 0.7] });
        }
        B.at('tile', cx, cz).box(cx, 0.01, cz, x1 - x0 - 0.2, 0.02, z1 - z0 - 0.2, { col: [0.2, 0.42, 0.5] });
        for (let k = 0; k < 40; k++) { const x = x0 + 0.3 + h(k, 1) * (x1 - x0 - 0.6); const z = z0 + 0.3 + h(k, 2) * (z1 - z0 - 0.6); B.at('chrome', x, z).cyl([x, 0.02, z], [x, 0.03, z], 0.02, { segs: 8, caps: true, col: [0.85, 0.65, 0.2] }); }
        B.at('stone', cx, cz).cyl([cx, 0, cz], [cx, 0.95, cz], 0.32, { segs: 16, col: stone });
        B.at('stone', cx, cz).cyl([cx, 0.95, cz], [cx, 1.08, cz], 0.95, { r2: 1.0, segs: 22, caps: true, col: [0.78, 0.74, 0.66] });
        B.at('stone', cx, cz).cyl([cx, 1.08, cz], [cx, 1.75, cz], 0.14, { segs: 12, col: stone });
        B.at('stone', cx, cz).cyl([cx, 1.75, cz], [cx, 1.84, cz], 0.5, { r2: 0.54, segs: 18, caps: true, col: [0.78, 0.74, 0.66] });
        B.at('stone', cx, cz).cyl([cx, 1.84, cz], [cx, 2.05, cz], 0.07, { r2: 0.03, segs: 10, caps: true, col: stone });
      }
      // ---- the escalators' well: its walls down into the dark, two stopped escalators, glass round the top, a barrier
      const Wl = ml.well;
      if (Wl) {
        const x0 = Wl.c0 * C; const z0 = Wl.r0 * C; const x1 = x0 + Wl.w * C; const z1 = z0 + C; const dark = [0.16, 0.16, 0.17];
        B.at('plain', (x0 + x1) / 2, (z0 + z1) / 2).box((x0 + x1) / 2, WELL - 0.01, (z0 + z1) / 2, x1 - x0, 0.02, C, { col: [0.12, 0.12, 0.13] });
        for (const [ax, az, bx, bz, nx, nz] of [[x0, z0, x1, z0, 0, 1], [x1, z1, x0, z1, 0, -1], [x0, z1, x0, z0, 1, 0], [x1, z0, x1, z1, -1, 0]]) {
          B.at('plain', (ax + bx) / 2, (az + bz) / 2).quad([[ax, WELL, az], [bx, WELL, bz], [bx, 0.001, bz], [ax, 0.001, az]], [nx, 0, nz], [[0, 0], [1, 0], [1, 1], [0, 1]], dark);
        }
        const down = Wl.down; const sx = down === 1 ? x0 : x1; const dir = down === 1 ? 1 : -1; const len = x1 - x0;
        for (const lane of [0.72, 1.78]) {
          const z = z0 + lane; const nSteps = 14;
          for (let k = 0; k < nSteps; k++) {
            const t = (k + 0.5) / nSteps; const x = sx + dir * len * t; const y = WELL * t;
            B.at('plain', x, z).box(x, y - 0.06, z, len / nSteps + 0.02, 0.12, 0.95, { col: k % 2 ? [0.3, 0.3, 0.32] : [0.36, 0.36, 0.38] });
            B.at('chrome', x, z).box(x - dir * len / nSteps / 2, y + 0.003, z, 0.03, 0.006, 0.95, { col: [0.85, 0.7, 0.15] });
          }
          for (const sg of [-1, 1]) {
            const zz = z + sg * 0.53;
            B.at('glass', sx, zz).quad([[sx, 0, zz], [sx + dir * len, WELL, zz], [sx + dir * len, WELL + 0.95, zz], [sx, 0.95, zz]], [0, 0, sg], [[0, 0], [1, 0], [1, 1], [0, 1]]);
            B.at('plain', sx, zz).cyl([sx - dir * 0.5, 0.98, zz], [sx, 0.98, zz], 0.04, { segs: 8, col: [0.08, 0.08, 0.09] });
            B.at('plain', sx, zz).cyl([sx, 0.98, zz], [sx + dir * len, WELL + 0.98, zz], 0.04, { segs: 8, col: [0.08, 0.08, 0.09] });
            B.at('chrome', sx, zz).box(sx + dir * len / 2, WELL / 2 - 0.1, zz, len * 1.06, 0.2, 0.04, { col: [0.6, 0.62, 0.64] });
          }
        }
        // glass round the well's top (the barrier where you'd step on: two posts, a strap, OUT OF ORDER)
        for (const [ax, az, bx, bz] of [[x0, z0, x1, z0], [x0, z1, x1, z1], [down === 1 ? x1 : x0, z0, down === 1 ? x1 : x0, z1]]) {
          const mx = (ax + bx) / 2; const mz = (az + bz) / 2; const L = Math.hypot(bx - ax, bz - az); const yaw = Math.abs(bx - ax) > 0.1 ? 0 : Math.PI / 2;
          B.at('glass', mx, mz).box(mx, 0.5, mz, L, 1.0, 0.02, { yaw }); B.at('chrome', mx, mz).box(mx, 1.02, mz, L, 0.05, 0.06, { yaw, col: [0.7, 0.72, 0.74] });
        }
        for (const z of [z0 + 0.15, z1 - 0.15]) B.at('chrome', sx, z).cyl([sx - dir * 0.1, 0, z], [sx - dir * 0.1, 0.95, z], 0.03, { segs: 8, col: [0.7, 0.72, 0.74] });
        B.at('plain', sx, (z0 + z1) / 2).box(sx - dir * 0.1, 0.88, (z0 + z1) / 2, 0.02, 0.06, C - 0.3, { yaw: 0, col: [0.75, 0.15, 0.1] });
        plate(B, 'signs', { along: 'z', line: sx - dir * 0.12, n: [-dir, 0], s0: z0, s1: z1, holes: [] }, (z0 + z1) / 2, 0.72, 0.7, 0.2, 0.0, signUV(27));
      }
      // ---- hanging signs down the concourses: FOOD COURT, TOILETS, EXIT
      eachCell(map, (c, r, i) => {
        if (ml.kind[i] !== ml.K.conc || h(c, r, 31) > 0.25) return;
        const x = (c + 0.5) * C; const z = (r + 0.5) * C; const alongX = !M.wallAt(map, c, r, 1) || !M.wallAt(map, c, r, 3); const yaw = alongX ? Math.PI / 2 : 0;
        for (const sg of [-0.45, 0.45]) { const ox = alongX ? 0 : sg; const oz = alongX ? sg : 0; B.at('chrome', x, z).cyl([x + ox, H, z + oz], [x + ox, 2.6, z + oz], 0.008, { segs: 4 }); }
        const slot = [22, 23, 29, 31][Math.floor(h(c, r, 32) * 4)];
        for (const sg of [-1, 1]) { const run = { along: alongX ? 'z' : 'x', line: alongX ? x + sg * 0.03 : z + sg * 0.03, n: alongX ? [sg, 0] : [0, sg], s0: 0, s1: 0, holes: [] }; plate(B, 'signs', run, alongX ? z : x, 2.45, 1.1, 0.28, 0, signUV(slot)); }
        B.at('plain', x, z).box(x, 2.45, z, alongX ? 0.05 : 1.14, 0.32, alongX ? 1.14 : 0.05, { col: [0.15, 0.17, 0.2] });
      });
    },
    walls(X) {
      const { map, h, B } = X; const ml = map.ml; if (!ml) return;
      const H = M.ceilOf(map);
      // ---- the shop fronts, seen from the concourse: an open one's doorway (pilasters, a fascia, the shutter half down),
      // a wall of glass with the dim shop behind it (the shutter half down over it too)
      for (const f of ml.front) {
        const c2 = f.c + DIRS[f.d][0]; const r2 = f.r + DIRS[f.d][1]; const e = edgeOf(f.c, f.r, f.d);
        const out = [e.dx, e.dz]; const face = (s, y, d) => [e.x + e.px * s + out[0] * (HW + d), y, e.z + e.pz * s + out[1] * (HW + d)];
        void c2; void r2;
        const open = !M.wallAt(map, f.c, f.r, f.d); const yaw = e.yaw; const rm = map.rooms[f.room]; const locked = rm.kind === 'closed';
        if (open) {
          for (const sg of [-1, 1]) { const p = face(sg * (C / 2 - 0.1), 1.2, -HW); B.at('plain', p[0], p[2]).box(p[0], 1.2, p[2], 0.2, 2.4, HW * 2 + 0.06, { yaw, col: [0.32, 0.3, 0.3] }); }
          const p = face(0, 0, -HW); B.at('plain', p[0], p[2]).box(p[0], (2.35 + H) / 2, p[2], C, H - 2.35, HW * 2 + 0.04, { yaw, col: [0.22, 0.22, 0.24] });
          const sh = face(0, 0, 0.04); B.at('shutter', sh[0], sh[2]).box(sh[0], (2.0 + 2.35) / 2, sh[2], C - 0.3, 0.35, 0.03, { yaw, m: 0.6, col: [0.9, 0.9, 0.9] });
          B.at('plain', sh[0], sh[2]).box(sh[0], 2.0, sh[2], C - 0.28, 0.05, 0.06, { yaw, col: [0.3, 0.3, 0.32] });
          const th = face(0, 0, -HW); B.at('chrome', th[0], th[2]).box(th[0], 0.004, th[2], C - 0.3, 0.008, 0.28, { yaw, col: [0.55, 0.56, 0.58] });
          continue;
        }
        // (a wall: glass, the shop inside behind it, mullions, the shutter down to halfway)
        const w0 = face(0, 0, 0.008);
        const run = { along: f.d % 2 ? 'z' : 'x', line: f.d % 2 ? w0[0] : w0[2], n: [e.dx, e.dz], s0: 0, s1: 0, holes: [] };
        plate(B, 'window', run, f.d % 2 ? w0[2] : w0[0], 1.15, C - 0.3, 1.9, 0);
        const g0 = face(0, 0, 0.05); B.at('glass', g0[0], g0[2]).box(g0[0], 1.2, g0[2], C - 0.2, 2.2, 0.02, { yaw });
        for (const s of [-C / 2 + 0.08, 0, C / 2 - 0.08]) { const p = face(s, 0, 0.05); B.at('chrome', p[0], p[2]).box(p[0], 1.2, p[2], 0.06, 2.3, 0.06, { yaw, col: [0.5, 0.52, 0.54] }); }
        const sb = face(0, 0, 0.07); const low = locked ? 1.45 : 2.05;
        B.at('shutter', sb[0], sb[2]).box(sb[0], (low + 2.35) / 2, sb[2], C - 0.1, 2.35 - low, 0.03, { yaw, m: 0.6, col: locked ? [0.85, 0.85, 0.85] : [0.95, 0.95, 0.95] });
        B.at('plain', sb[0], sb[2]).box(sb[0], low, sb[2], C - 0.08, 0.05, 0.06, { yaw, col: [0.3, 0.3, 0.32] });
        const fs = face(0, 0, 0.02); B.at('plain', fs[0], fs[2]).box(fs[0], (2.35 + H) / 2, fs[2], C, H - 2.35, 0.05, { yaw, col: [0.22, 0.22, 0.24] });
        if (locked && h(f.c * 4 + f.d, f.r, 3) < 0.5) { const p = face(0.6, 0, 0.09); const rr = { along: run.along, line: f.d % 2 ? p[0] : p[2], n: run.n, s0: 0, s1: 0, holes: [] }; plate(B, 'signs', rr, f.d % 2 ? p[2] : p[0], 1.3, 0.5, 0.14, 0, signUV(27)); }
        if (!locked && h(f.c * 4 + f.d, f.r, 4) < 0.35) { const p = face(-0.5, 0, 0.09); const rr = { along: run.along, line: f.d % 2 ? p[0] : p[2], n: run.n, s0: 0, s1: 0, holes: [] }; plate(B, 'signs', rr, f.d % 2 ? p[2] : p[0], 1.6, 0.5, 0.18, 0, signUV(26)); }
      }
      // ---- the walls inside: the food court's menus over its counters, the toilets' cubicles and basins, the service
      // corridors' cable trays and pipes, posters in the shops, the directory in the atrium
      const roomOf = (c, r) => { const k = ml.roomAt[r * map.cols + c]; return k >= 0 ? map.rooms[k] : null; };
      let dirDone = false;
      for (const run of X.runs) {
        const len = run.s1 - run.s0; const [c0, r0] = run.cells[0]; const i0 = r0 * map.cols + c0; const rm = roomOf(c0, r0); const mid = (run.s0 + run.s1) / 2; const yaw = faceYaw(run);
        const isFront = run.cells.some(([c, r]) => ml.front.some((f) => f.c === c && f.r === r && f.d === (run.along === 'x' ? (run.n[1] < 0 ? 2 : 0) : (run.n[0] < 0 ? 1 : 3))));
        if (ml.kind[i0] === ml.K.svc) {
          for (const [a, b] of spans(run.s0 + 0.1, run.s1 - 0.1, run.holes, 0.5)) { const p = onFace(run, (a + b) / 2, 2.6, 0.16); B.at('chrome', p[0], p[2]).box(p[0], p[1], p[2], b - a, 0.04, 0.3, { yaw, col: [0.5, 0.52, 0.5] }); const q0 = onFace(run, a, 2.35, 0.07); const q1 = onFace(run, b, 2.35, 0.07); B.at('plain', q0[0], q0[2]).cyl(q0, q1, 0.05, { segs: 8, col: [0.3, 0.42, 0.3] }); }
          if (len > 1.5 && h(run.id, 2) < 0.3) plate(B, 'signs', run, mid, 1.9, 0.9, 0.22, 0.01, signUV(24));
          continue;
        }
        if (!rm) continue;
        if (rm.kind === 'food' && !isFront && len > 1.6) { for (let a = run.s0 + 0.2; a + 1.4 <= run.s1 - 0.1; a += 1.6) plate(B, 'menu', run, a + 0.7, 2.25, 1.4, 0.7, 0.02); plate(B, 'signs', run, mid, 2.8, Math.min(2.2, len - 0.3), 0.3, 0.02, signUV(16 + Math.floor(h(run.id, 6) * 6))); }
        else if (rm.kind === 'toilets' && len > 1.2) {
          if (h(run.id, 7) < 0.5) for (let a = run.s0 + 0.15; a + 0.9 <= run.s1 - 0.05; a += 0.95) { const p = onFace(run, a + 0.45, 1.0, 0.03); B.at('plain', p[0], p[2]).box(p[0], p[1], p[2], 0.85, 2.0, 0.04, { yaw, col: [0.55, 0.65, 0.72] }); const q = onFace(run, a + 0.75, 1.0, 0.06); B.at('chrome', q[0], q[2]).box(q[0], q[1], q[2], 0.04, 0.12, 0.03, { yaw }); }
          else for (let a = run.s0 + 0.3; a + 0.6 <= run.s1 - 0.1; a += 0.8) { const p = onFace(run, a + 0.3, 0.82, 0.22); B.at('tile', p[0], p[2]).box(p[0], p[1], p[2], 0.55, 0.14, 0.42, { yaw, col: [0.92, 0.92, 0.9] }); plate(B, 'mirror', run, a + 0.3, 1.55, 0.55, 0.7, 0.01); }
          for (const [a, b] of spans(run.s0, run.s1, run.holes, 0.3)) { const p = onFace(run, (a + b) / 2, 0.75, 0.004); B.at('tile', p[0], p[2]).box(p[0], p[1], p[2], b - a, 1.5, 0.008, { yaw, col: [0.88, 0.9, 0.9] }); }
        } else if (rm.kind === 'atrium' && !dirDone && len > 1.6) { dirDone = true; plate(B, 'directory', run, mid, 1.5, 0.9, 1.15, 0.03); const p = onFace(run, mid, 1.5, 0.015); B.at('plain', p[0], p[2]).box(p[0], p[1], p[2], 0.98, 1.24, 0.03, { yaw, col: [0.12, 0.12, 0.14] }); }
        else if (PUBLIC.includes(rm.kind) && !isFront && len > 1.4 && h(run.id, 8) < 0.35) plate(B, 'signs', run, mid, 2.2, 0.9, 0.28, 0.01, signUV(26));
        else if (rm.kind === 'store' && len > 1.6 && h(run.id, 9) < 0.3) plate(B, 'signs', run, mid, 2.0, 0.9, 0.22, 0.01, signUV(24));
      }
      // the ceiling speaker (where the music comes from)
      const sp = speakerOf(map); if (sp) { B.at('plain', sp[0], sp[2]).cyl([sp[0], H, sp[2]], [sp[0], H - 0.05, sp[2]], 0.16, { segs: 14, caps: true, col: [0.85, 0.85, 0.82] }); B.at('plain', sp[0], sp[2]).cyl([sp[0], H - 0.05, sp[2]], [sp[0], H - 0.055, sp[2]], 0.12, { segs: 14, caps: true, col: [0.25, 0.25, 0.27] }); }
    },
  };
}

// ------------------------------------------------------------------ the effects
const RIDE = { every: 52_000, chance: 0.6, len: 9000 };
/** When the coin ride lights up by itself (the server's clock and the seed: everyone sees the same). */
function rideAt(map, now) {
  const s = map.seed % 1000003;
  for (const w of [Math.floor(now / RIDE.every), Math.floor(now / RIDE.every) - 1]) {
    if (hash2(s, w, 801) > RIDE.chance) continue;
    const at = w * RIDE.every + 5000 + hash2(s, w, 802) * (RIDE.every - RIDE.len - 10000);
    if (now >= at && now < at + RIDE.len) return { t: now - at, w };
  }
  return null;
}
/** The tune (notes: [beat, midi, beats long]): a slow, slightly wobbly shopping-centre song, looped. Fun: brighter. */
const TUNE = [[0, 64, 2], [2, 67, 1], [3, 69, 1], [4, 67, 2], [6, 64, 2], [8, 62, 2], [10, 64, 1], [11, 65, 1], [12, 64, 3], [16, 60, 2], [18, 64, 1], [19, 67, 1], [20, 69, 2], [22, 71, 2], [24, 72, 3], [28, 71, 1], [29, 69, 1], [30, 67, 2]];
const CHORDS = [[48, 55, 64], [45, 52, 60], [50, 57, 65], [43, 50, 59]];
const midi = (m) => 440 * 2 ** ((m - 69) / 12);

/**
 * The mall's moving parts: the fountain still running (a plume from the top, water falling from both bowls, jets from
 * the basin's corners, the water rippling, the splashing near it); the shop signs, some steady, some flickering, some
 * dead; music from a speaker somewhere (quiet, through the walls); the coin ride lighting up by itself now and then
 * (its bulbs chasing, a jingle). Fun mode: rainbow signs, a brighter tune, a happier ride.
 */
function mallFx(F) {
  const { T, map, U, root } = F; const ml = map.ml; if (!ml) return { update() {}, dispose() {} };
  const made = []; const add = (o) => { root.add(o); made.push(o); return o; };
  const lib = F.lib; const m4 = new T.Matrix4(); const q = new T.Quaternion(); const v3 = new T.Vector3(); const sc = new T.Vector3(); const up = new T.Vector3(0, 1, 0); const colr = new T.Color();
  const zero = new T.Matrix4().makeScale(0, 0, 0);
  // ---- 1. the signs: one instanced quad each, its piece of the atlas from an attribute
  const signs = signsOf(map);
  const sGeo = new T.PlaneGeometry(1, 1); const slotA = new T.InstancedBufferAttribute(new Float32Array(Math.max(1, signs.length) * 4), 4);
  signs.forEach((s, i) => slotA.setXYZW(i, ...signUV(s.slot)));
  sGeo.setAttribute('aSlot', slotA);
  const sMat = new T.MeshBasicMaterial({ map: signsTex(lib), fog: true });
  sMat.onBeforeCompile = (sh) => { sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aSlot;').replace('#include <uv_vertex>', '#include <uv_vertex>\nvMapUv = mix(aSlot.xy, aSlot.zw, uv);'); };
  sMat.customProgramCacheKey = () => 'mall-signs';
  const sMesh = add(new T.InstancedMesh(sGeo, sMat, Math.max(1, signs.length))); sMesh.frustumCulled = false;
  signs.forEach((s, i) => { q.setFromAxisAngle(up, s.yaw); m4.compose(v3.set(s.x, s.y, s.z), q, sc.set(s.w, 0.42, 1)); sMesh.setMatrixAt(i, m4); sMesh.setColorAt(i, colr.setRGB(1, 1, 1)); });
  const sKind = signs.map((s, i) => { const hh = F.hash(i, map.seed % 997, 3); return hh < 0.18 ? 'dead' : hh < 0.5 ? 'flicker' : 'on'; });
  // ---- 2. the fountain: its water (rippling), the falling water and the jets (sprites), the plume
  const Fo = ml.fountain; const blob = blobTex(lib);
  let fx0 = 0; let fz0 = 0; let fw = 0; let fd = 0; let fm = null; const rip = rippleTex(lib); rip.wrapS = rip.wrapT = T.RepeatWrapping; rip.repeat.set(0.8, 0.8);
  if (Fo) {
    fx0 = Fo.c0 * C + 0.23; fz0 = Fo.r0 * C + 0.23; fw = Fo.w * C - 0.46; fd = Fo.h * C - 0.46;
    const g = new T.PlaneGeometry(fw, fd); g.rotateX(-Math.PI / 2);
    fm = F.cellLit(new T.MeshStandardMaterial({ color: 0x7fb4c0, transparent: true, opacity: 0.55, roughness: 0.05, metalness: 0.2, normalMap: rip, depthWrite: false }), U);
    const w = add(new T.Mesh(g, fm)); w.position.set(fx0 + fw / 2, FWY, fz0 + fd / 2); w.renderOrder = 3;
    const bowl = new T.CircleGeometry(0.92, 22); bowl.rotateX(-Math.PI / 2); const b1 = add(new T.Mesh(bowl, fm)); b1.position.set(fx0 + fw / 2, 1.07, fz0 + fd / 2); b1.renderOrder = 3;
    const bowl2 = new T.CircleGeometry(0.48, 18); bowl2.rotateX(-Math.PI / 2); const b2 = add(new T.Mesh(bowl2, fm)); b2.position.set(fx0 + fw / 2, 1.83, fz0 + fd / 2); b2.renderOrder = 3;
  }
  const NJ = 160; const drops = F.sprites(blob, NJ, { order: 4 }); add(drops.mesh);
  const jet = []; // (each drop: where it set off, which way, when)
  for (let k = 0; k < NJ; k++) jet.push({ kind: k % 4, ph: F.hash(k, 5) });
  // ---- 3. the coin ride's bulbs
  const rideObj = map.objs.find((o) => o.k === 'coinride') || null;
  const NB = 12; const bulbG = new T.SphereGeometry(0.035, 8, 6); const bulbM = new T.MeshBasicMaterial({ color: 0xffffff, fog: true });
  const bulbs = add(new T.InstancedMesh(bulbG, bulbM, NB)); bulbs.frustumCulled = false; bulbs.setColorAt(0, colr.setRGB(1, 1, 1));
  const halo = F.sprites(blob, 2, { lit: false, blend: 'add', order: 5 }); add(halo.mesh);
  // ---- the state between frames
  let musicAt = 0; let beat0 = -1; let splashAt = 0; let lastRide = -1; let jingleAt = 0; let rideAlive = Boolean(rideObj); let rideCheck = 0;
  const camXZ = () => { const cam = F.camera(); return cam ? [cam.position.x, cam.position.z] : [0, 0]; };
  const spk = speakerOf(map);
  return {
    update(dt, now) {
      const fun = F.fun(); const t = now / 1000; const A = F.audio && F.audio.ctx ? F.audio : null; const [cx, cz] = camXZ();
      // ---- the signs
      for (let i = 0; i < signs.length; i++) {
        const k = sKind[i]; let b = 1;
        if (k === 'dead') b = 0.12; else if (k === 'flicker') { const u = t * (3 + (i % 5)) + i * 7.3; const s = Math.sin(u) + Math.sin(u * 2.7 + 1.3) + Math.sin(u * 0.31 + i); b = s > 1.6 ? 0.15 : s > 1.2 ? 0.6 : 1; }
        if (fun) { colr.setHSL((t * 0.08 + i * 0.13) % 1, 0.6, 0.65); colr.multiplyScalar(k === 'dead' ? 0.9 : 1.2); } else colr.setRGB(1.25 * b, 1.18 * b, 1.08 * b);
        sMesh.setColorAt(i, colr);
      }
      if (sMesh.instanceColor) sMesh.instanceColor.needsUpdate = true;
      // ---- the fountain
      rip.offset.set((t * 0.05) % 1, (t * 0.032) % 1);
      if (fm) fm.color.setHex(fun ? 0xb8a8f0 : 0x7fb4c0);
      if (Fo) {
        const fxc = fx0 + fw / 2; const fzc = fz0 + fd / 2;
        for (let k = 0; k < NJ; k++) {
          const j = jet[k]; let x; let y; let z; let a = 0.55; let s = 0.07;
          if (j.kind === 0) { const u = (t * 0.9 + j.ph) % 1; const ang = j.ph * TAU * 7; const r = 0.06 + u * 0.25; x = fxc + Math.cos(ang) * r; z = fzc + Math.sin(ang) * r; y = 2.05 + 0.75 * Math.sin(u * Math.PI) - (u > 0.5 ? 0.2 * (u - 0.5) : 0); a = 0.5; } // (the plume from the top)
          else if (j.kind === 1) { const u = (t * 1.6 + j.ph) % 1; const ang = j.ph * TAU * 11; x = fxc + Math.cos(ang) * 0.52; z = fzc + Math.sin(ang) * 0.52; y = 1.84 - u * 0.76; s = 0.05; } // (over the top bowl's lip)
          else if (j.kind === 2) { const u = (t * 1.3 + j.ph) % 1; const ang = j.ph * TAU * 13; x = fxc + Math.cos(ang) * 0.98; z = fzc + Math.sin(ang) * 0.98; y = 1.07 - u * (1.07 - FWY); s = 0.06; } // (over the big bowl's lip)
          else { const u = (t * 0.7 + j.ph) % 1; const corner = Math.floor(j.ph * 4); const sx2 = corner % 2 ? fx0 + 0.1 : fx0 + fw - 0.1; const sz2 = corner > 1 ? fz0 + 0.1 : fz0 + fd - 0.1; x = sx2 + (fxc - sx2) * u * 0.7; z = sz2 + (fzc - sz2) * u * 0.7; y = BASIN + 0.05 + Math.sin(u * Math.PI) * 0.9; s = 0.05; } // (the jets from the corners)
          if (fun) colr.setHSL((k * 0.01 + t * 0.1) % 1, 0.6, 0.85); else colr.setRGB(0.85, 0.92, 1);
          drops.set(k, x, y, z, s, a, colr.r, colr.g, colr.b);
        }
        drops.flush();
        // the splashing, near it
        splashAt -= dt; const d = Math.hypot(fxc - cx, fzc - cz);
        if (A && splashAt <= 0 && d < 18) { splashAt = 0.35; A.noise({ buf: 'white', type: 'bandpass', freq: fun ? 3200 : 2400, Q: 0.6, gain: 0.045, dur: 0.5, attack: 0.08, pos: [fxc, 1, fzc], ref: 3, muffle: F.muffle([fxc, 1, fzc]) }); }
      }
      // ---- the music, from the speaker (only near enough to hear it; quiet; a minute on, half a minute off)
      if (A && spk && Math.hypot(spk[0] - cx, spk[2] - cz) < 34) {
        const bpm = fun ? 104 : 76; const beat = (t * bpm) / 60; const loop = 32; const playing = Math.floor(t / 90) % 3 !== 2;
        const b = Math.floor(beat);
        if (playing && b !== beat0) {
          beat0 = b; const inLoop = b % loop; const mf = F.muffle(spk); const wob = 1 + Math.sin(t * 0.7) * 0.004;
          for (const [nb, m, len] of TUNE) if (nb === inLoop) A.tone({ type: 'triangle', freq: midi(m + (fun ? 5 : 0)) * wob, gain: 0.014, dur: (len * 60) / bpm * 0.9, attack: 0.03, pos: spk, ref: 7, muffle: mf });
          if (inLoop % 8 === 0) for (const m of CHORDS[(inLoop / 8) % 4]) A.tone({ type: 'sine', freq: midi(m + (fun ? 5 : 0)) * wob, gain: 0.008, dur: (8 * 60) / bpm, attack: 0.4, pos: spk, ref: 7, muffle: mf });
        }
      }
      void musicAt;
      // ---- the coin ride
      rideCheck -= dt;
      if (rideCheck <= 0 && rideObj) { rideCheck = 0.5; const o = F.obj(rideObj.id); rideAlive = !o || o.st !== 'gone'; }
      const R = rideObj && rideAlive ? rideAt(map, now) : null;
      if (rideObj) {
        const rx = rideObj.x; const rz = rideObj.z; const yaw = rideObj.yaw || 0;
        for (let k = 0; k < NB; k++) {
          const a = (k / NB) * TAU; const lx = Math.cos(a) * 0.46; const lz = Math.sin(a) * 0.6;
          const px = rx + lx * Math.cos(yaw) + lz * Math.sin(yaw); const pz = rz - lx * Math.sin(yaw) + lz * Math.cos(yaw);
          m4.makeTranslation(px, 0.25, pz); bulbs.setMatrixAt(k, rideAlive ? m4 : zero);
          const lit = R ? ((Math.floor(R.t / 140) + k) % 3 === 0 ? 1.8 : 0.5) : 0.12;
          if (fun && R) colr.setHSL((k / NB + t) % 1, 0.8, 0.6 * lit); else colr.setRGB(1.0 * lit, 0.78 * lit, 0.3 * lit);
          bulbs.setColorAt(k, colr);
        }
        bulbs.instanceMatrix.needsUpdate = true; if (bulbs.instanceColor) bulbs.instanceColor.needsUpdate = true;
        if (R) { const p = 0.5 + 0.5 * Math.sin(R.t / 90); halo.set(0, rx, 1.0, rz, 1.6 + p * 0.5, 0.25 + 0.2 * p, 1, 0.7, 0.3, 0); } else halo.hide(0);
        halo.hide(1); halo.flush();
        if (R && R.w !== lastRide) { lastRide = R.w; jingleAt = 0; }
        if (R && A && Math.hypot(rx - cx, rz - cz) < 26) {
          jingleAt -= dt;
          if (jingleAt <= 0) {
            jingleAt = 2.2; const mf = F.muffle([rx, 1, rz]); const base = fun ? 76 : 72;
            [0, 4, 7, 12, 7, 4].forEach((iv, j) => A.tone({ type: 'square', freq: midi(base + iv), gain: 0.012, dur: 0.16, delay: j * 0.18, pos: [rx, 1, rz], ref: 4, muffle: mf }));
          }
        }
      }
    },
    dispose() {
      for (const o of made) { root.remove(o); o.traverse((m) => { if (m.geometry) m.geometry.dispose(); }); }
    },
  };
}

// ------------------------------------------------------------------ the textures
/** Cream plaster, faint panel joints, a darker band along the bottom. */
function mallWall(P) {
  return (s) => {
    const { S } = s; const pw = S / 2.4; const cream = P.hex('#d9cfbd'); const low = P.hex('#a99c88'); const skirt = P.hex('#5a5048');
    return s.each((x, y, u, v, i) => {
      const hgt = (1 - v) * 3; const n1 = P.fbm(u, v, 4, s.seed + 1, 4); const n2 = P.fbm(u, v, 36, s.seed + 2, 2);
      const seam = P.mod(x, pw) < 1.6 && hgt > 1.0; let c = hgt < 0.12 ? skirt : hgt < 1.0 ? low : cream;
      let k = 0.95 + (n2 - 0.5) * 0.05 - (1 - P.smooth(0, 0.8, hgt)) * 0.08 * n1;
      if (seam) k *= 0.86; if (Math.abs(hgt - 1.0) < 0.015) { c = P.hex('#7a6e60'); }
      s.set(i, c[0] * k, c[1] * k, c[2] * k); s.hgt[i] = seam ? 0.3 : 0.65 + n2 * 0.05; s.rgh[i] = hgt < 0.12 ? 0.4 : 0.55 + n2 * 0.1;
    });
  };
}
/** Big polished floor tiles, speckled like terrazzo, a sheen, scuffed. */
function mallFloor(P) {
  return (s) => {
    const { S } = s; const t = S / 3; const a = P.hex('#b9ae9c'); const b = P.hex('#a39887');
    return s.each((x, y, u, v, i) => {
      const tx = Math.floor(x / t); const ty = Math.floor(y / t); const joint = P.mod(x, t) < 1.8 || P.mod(y, t) < 1.8;
      const c = (tx + ty) % 2 ? a : b; const sp = P.hashi(x, y, s.seed) > 0.93 ? (P.hashi(x, y, s.seed + 1) > 0.5 ? 1.15 : 0.82) : 1; const n = P.fbm(u, v, 5, s.seed + 3, 3);
      const k = (0.93 + n * 0.08) * sp * (joint ? 0.78 : 1);
      s.set(i, c[0] * k, c[1] * k, c[2] * k); s.hgt[i] = joint ? 0.3 : 0.7; s.rgh[i] = joint ? 0.6 : 0.16 + n * 0.12;
    });
  };
}
/** A suspended ceiling of square tiles on a white grid. */
function mallCeiling(P) {
  return (s) => {
    const { S } = s; const t = S / 4; const c0 = P.hex('#d6d2c8');
    return s.each((x, y, u, v, i) => {
      const grid = P.mod(x, t) < 3 || P.mod(y, t) < 3; const n = P.fbm(u, v, 8, s.seed + 3, 3); const stain = P.fbm(u, v, 2, s.seed + 9, 3) > 0.68 ? 0.88 : 1;
      const k = grid ? 0.86 : (0.92 + n * 0.06) * stain;
      s.set(i, c0[0] * k, c0[1] * k, c0[2] * k * 0.98); s.hgt[i] = grid ? 0.2 : 0.6; s.rgh[i] = 0.9;
    });
  };
}

// ------------------------------------------------------------------ the map
export default {
  id: 'mall',
  info: {
    id: 'mall', num: 'LG', name: 'The Abandoned Mall', icon: '🛍️', color: '#e0a24a',
    text: 'A shopping centre after closing time, long after anyone came back. Four concourses lead out from the atrium, where the fountain is still running under the skylight and the escalators have stopped on their way down into the dark. Shop after shop with its shutter half down: some open, with shelves and rails and counters, some locked behind their glass. The food court\'s tables are still set out. Behind the shops, grey service corridors and storerooms. Now and then a sign flickers, music plays quietly from somewhere, and the coin-ride rocket lights up on its own.',
    him: 'A mall after hours: long concourses, shops with one way in and a back door, a food court full of tables, and service corridors behind it all. The fountain covers your steps in the atrium. They\'ll hide behind the counters and the carts.',
    lore: 'The doors were open, so you came in. The Lowmeadow Centre is closed, and has been for a long time, but nobody switched it off: the fountain is still running, the signs still light up (most of them), and somewhere a speaker is playing the same quiet song it always played. The shutters are halfway down, as if everyone left in a hurry and meant to come back. A coin ride by the fountain lights up and plays its little tune, though nobody\'s put a coin in it. Something very tall is walking slowly between the shops.',
    loreHim: 'The mall: concourses, shops with a back way out, the food court\'s tables, the service corridors behind. The fountain and the music cover your steps. Check behind the counters.',
    announce: '🛍️ Level LG. The Abandoned Mall: shutters half down, the fountain still running, and music from somewhere.',
    // (tuned with the sims, RFV-HANDOFF.md: shops with one way in and service corridors are tight, so he's held back like
    // Pipe Dreams; the first guess, squeeze 0.95 / hear 0.95 / think 210, was 91% noneSafe against bots)
    rules: { squeeze: 0.6, hear: 0.42, sight: 0.75, heal: 1.35, reset: 1.25, think: 500, hearBreaker: 18, beam: true },
  },
  layout: mallLayout,
  props: (K) => mallProps(K),
  objects: {
    kinds: { cart: 1.2, mannequin: 0.8, box: 1.0, boxes: 0.6, fcchair: 0.8, planter: 0.8, aboard: 0.6, bin: 0.8, basket: 0.8, sign: 0.4, cone: 0.4 },
    per: 0.42, own: OWN,
    // (the furniture: benches, kiosks, the coin ride, the food court's tables and counters, shelving, rails, counters)
    place: (map, rnd) => furnish(map, rnd),
    // (nothing in the doorway of a shop front: a shopping cart there would be a barricade from the start)
    ok: (map, o, rc) => { const ml = map.ml; if (!ml) return true; for (const f of ml.front) { if (!f.open) continue; const e = edgeOf(f.c, f.r, f.d); if (Math.abs(rc[0] + rc[2] - 2 * e.x) / 2 < (e.px ? C / 2 : 0.7) + (rc[2] - rc[0]) / 2 && Math.abs(rc[1] + rc[3] - 2 * e.z) / 2 < (e.pz ? C / 2 : 0.7) + (rc[3] - rc[1]) / 2) return false; } return true; },
  },
  fx: { build: (F) => mallFx(F) },
  // its look: cream plaster and polished stone tiles under a suspended ceiling, warm lamps, moonlight through the
  // skylight, sodium in the back corridors
  theme: {
    base: [1, 1, 1], palette: [[1.0, 0.92, 0.8], [0.55, 0.66, 1.0], [1.0, 0.72, 0.42]],
    tints: [[1, 1, 1], [1.02, 0.99, 0.95], [0.7, 0.71, 0.72]],
    floorShade: 0.15, baseboard: { color: 0x4f463e, h: 0.12 }, pillars: 'wall', fixture: 'panel', roll: 0.35,
    fog: { color: [0.05, 0.048, 0.055], density: 0.045, dark: 0.03 }, mist: [0.28, 0.27, 0.3],
    step: 'stone', hum: 0.55, far: 50,
    loading: ['Pulling the shutters halfway down…', 'Topping up the fountain…', 'Polishing the floor…', 'Stacking the chairs…', 'Changing a sign\'s bulb…', 'Rewinding the music…', 'Dusting the mannequins…', 'Finding a coin for the ride…'],
  },
  textures: (P) => ({
    wall: { size: 1024, paint: mallWall(P), m: 3.0, mv: 3.0, normal: 0.8 },
    floor: { size: 1024, paint: mallFloor(P), m: 3.0, normal: 0.7 },
    ceiling: { size: 512, paint: mallCeiling(P), m: 2.4, normal: 0.8 },
  }),
  // its sound: a big empty space's air, the ventilation far off, a fluorescent buzz; now and then a shutter rattling
  // somewhere, a trolley's wheels, a door closing far away, the PA's two-note chime with nobody speaking
  sound: {
    bed(A, k) {
      const { c, g, lfo } = k;
      const b = k.loop(k.brown); const bf = c.createBiquadFilter(); bf.type = 'lowpass'; bf.frequency.value = 160; const amp = g(0.4); lfo(0.03, 0.08, amp.gain); b.connect(bf).connect(amp).connect(k.out);
      const n = k.loop(k.pink); const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 900; f.Q.value = 0.5; n.connect(f).connect(g(0.08)).connect(k.out);
      for (const [fr, a] of [[100, 0.02], [200, 0.012], [300, 0.004]]) { const o = c.createOscillator(); o.type = 'sine'; o.frequency.value = fr; o.start(); o.connect(g(a)).connect(k.out); }
      return 0.4;
    },
    tick(A, dt) {
      if (!A.ctx) return;
      const now = A.ctx.currentTime; if (now < (A.mlAt || 0)) return;
      A.mlAt = now + 8 + Math.random() * 12;
      const L = A.listener; const at = L ? [L[0] + (Math.random() - 0.5) * 44, 1.5, L[2] + (Math.random() - 0.5) * 44] : null;
      const r = Math.random(); const fun = A.funOn;
      if (r < 0.3) { for (let k = 0; k < 9; k++) A.noise({ buf: 'white', type: 'bandpass', freq: 1400 + Math.random() * 600, Q: 4, gain: 0.03, dur: 0.05, delay: k * 0.06, pos: at, ref: 8, muffle: 0.5 }); } // (a shutter rattling)
      else if (r < 0.55) { for (let k = 0; k < 10; k++) A.noise({ buf: 'pink', type: 'bandpass', freq: 700, Q: 6, gain: 0.035, dur: 0.05, delay: k * 0.14, pos: at, ref: 6, muffle: 0.5 }); } // (a trolley's wheels)
      else if (r < 0.75) A.noise({ buf: 'brown', type: 'lowpass', freq: 220, gain: 0.12, dur: 0.4, pos: at, ref: 12, muffle: 0.5 }); // (a door, far off)
      else { [fun ? 784 : 659, fun ? 988 : 523].forEach((f, j) => A.tone({ type: 'sine', freq: f, gain: 0.03, dur: 0.9, delay: j * 0.45, pos: at, ref: 16, muffle: 0.3 })); } // (the PA's chime: nobody speaks)
      void dt;
    },
  },
};
