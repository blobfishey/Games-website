// Run from Verity — the map: Level 5, the Terror Hotel. Its text and rules (info), how it's laid out (layout), what's in it
// besides its walls (props: decorations; objects: the furniture and the things lying about that hiders can pick up, put
// down, throw and break), anything that moves (fx), and its own look and sound (theme, textures, sound). Registered in
// ./index.js; handoff/RFV-MAPS.md is the checklist for a new one.
//
// The Backrooms wiki's Level 5: a 1930s hotel that goes on, red-and-gold corridors of numbered doors, brass lamps with
// dark between them, the Beverly Room under its chandelier, a band playing from somewhere you can never find, doors that
// open on their own. Laid out as one: not a maze but ONE LONG HALLWAY THAT WRAPS ROUND IN A LOOP (you can run it for
// ever), with rooms off it on both sides behind numbered doors:
//   outside the loop  guest rooms back to the outer wall (corner suites in the corners), the elevator lobby (a short
//                     hall off the loop: the car at its end, closed lift doors down its sides) and the stairs (a short
//                     hall to the fire exit: the stairwell behind a locked gate, or, in a one-floor round, the way out)
//   inside the loop   more guest rooms, then the middle: the Beverly Room (the ballroom: square marble piers, the dance
//                     floor, tables, the bandstand with nobody on it, the chandelier), its foyer off the loop, and the back
//                     of the house (a staff passage in from the loop, the service corridor, the staff room, the linen
//                     closet, the hotel safe at the corridor's dead end: the vault, on floor 3)
// Every guest room is furnished (bed and nightstands, a wardrobe, a desk and its chair, an armchair, curtains, a rug,
// luggage); some have a bathroom (a nook off the entry: bath, basin, lavatory); standard rooms, suites, corner suites,
// a linen closet, a staff room. Doorways are framed by piers (pillars on the grid's corners: as solid as they look), so a
// door's opening is 1.8 m, and the doors stand open against the wall inside. Breakers are in the rooms.

import * as M from '../maze.js';
import { setWall, eachCell, hash2, vnoise, DIRS, allReached, connectAll, inside, distances } from '../maze.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const TAU = Math.PI * 2;
const C = 2.5; // (M.CELL: the grid's; not read from maze.js while this file loads)
const HW = 0.12; // (half a wall)
const GUEST = ['standard', 'suite', 'corner']; // (where the hiders may start; and what's furnished as a bedroom)
const BACK = [0, -Math.PI / 2, Math.PI, Math.PI / 2]; // (an object's yaw with its back to wall d)

// ------------------------------------------------------------------ the plan
/** The bands for a grid n cells across: outer rooms o deep, the loop on lines L0 and L1, inner rooms ib deep, the
 *  middle (the core) from k0 to k1. */
function shape(n) {
  const o = n <= 14 ? 2 : 3; const ib = n >= 23 ? 3 : 2;
  const L0 = o; const L1 = n - 1 - o; const k0 = o + 1 + ib; const k1 = n - 2 - o - ib;
  return { n, o, ib, L0, L1, k0, k1, m: k1 - k0 + 1 };
}

/**
 * A room's own frame (rm: { c0, r0, w, h, front }: front, the way out of it to the corridor it opens onto). i across it
 * (left to right, facing in from the corridor), j into it (0: the front row). Returns { wide, deep, cell(i, j) → [c, r],
 * pos(u, v) → [x, z] (metres from its front-left corner: u across, v in), dir(k) (local 'front' | 'back' | 'left' |
 * 'right' → a world direction 0–3) }.
 */
export function frame(rm) {
  const inn = (rm.front + 2) % 4; const right = (inn + 1) % 4;
  const I = DIRS[inn]; const R = DIRS[right];
  const wide = R[0] ? rm.w : rm.h; const deep = I[0] ? rm.w : rm.h;
  const fc = (I[0] || R[0]) > 0 ? rm.c0 : rm.c0 + rm.w - 1;
  const fr = (I[1] || R[1]) > 0 ? rm.r0 : rm.r0 + rm.h - 1;
  const ox = (fc + 0.5) * C - (I[0] + R[0]) * C / 2; const oz = (fr + 0.5) * C - (I[1] + R[1]) * C / 2;
  return {
    wide, deep, inn, right, I, R,
    cell: (i, j) => [fc + i * R[0] + j * I[0], fr + i * R[1] + j * I[1]],
    pos: (u, v) => [ox + R[0] * u + I[0] * v, oz + R[1] * u + I[1] * v],
    dir: (k) => ({ front: rm.front, back: inn, left: (right + 2) % 4, right }[k]),
  };
}

/** Lengths that add up to len: guest rooms two or three cells wide (now and then four), a closet where one's left over. */
function fill(len, rnd) {
  const out = [];
  let left = len;
  while (left > 0) {
    let w;
    if (left <= 3) w = left;
    else if (left === 4) w = rnd() < 0.3 ? 4 : 2;
    else if (left === 5) w = rnd() < 0.5 ? 2 : 3;
    else w = rnd() < 0.6 ? 2 : 3;
    out.push(w); left -= w;
  }
  // (shuffled, so the suites aren't all at one end)
  for (let k = out.length - 1; k > 0; k--) { const j = Math.floor(rnd() * (k + 1)); [out[k], out[j]] = [out[j], out[k]]; }
  return out;
}

/** Split [a, b) round the slots ([{ at, w, kind }] inside it) into rooms and the slots. → [{ a, w, kind }] in order. */
function band(a, b, slots, rnd) {
  const out = []; let at = a;
  for (const s of slots.slice().sort((x, y) => x.at - y.at)) {
    for (const w of fill(s.at - at, rnd)) { out.push({ a: at, w, kind: null }); at += w; }
    out.push({ a: s.at, w: s.w, kind: s.kind }); at = s.at + s.w;
  }
  for (const w of fill(b - at, rnd)) { out.push({ a: at, w, kind: null }); at += w; }
  return out;
}

/**
 * The Terror Hotel's plan (see the top of the file): the loop, the rooms outside and inside it, the elevator lobby and
 * the stairs, the middle (the Beverly Room, its foyer, the back of the house), the piers round every doorway, the light.
 * Returns the rooms the hiders may start in (guest rooms well away from the way on).
 */
function buildHotel(map, X) {
  const n = map.cols; const { rnd, ri, opts } = X;
  const S = shape(n); const { o, ib, L0, L1, k0, k1, m } = S;
  const link = 1; // (the ballroom's service door: through from the foyer to the back of the house. Balance: 0 shuts it)
  const ht = { S, loop: [], doors: [], piers: [], lobby: null, stairs: null, safe: null, foyer: null, staff: null, corr: [], kind: new Int8Array(n * n), roomAt: new Int16Array(n * n).fill(-1), baths: [] };
  Object.defineProperty(map, 'ht', { value: ht, writable: true, configurable: true, enumerable: true });
  const K = { loop: 1, room: 2, stub: 3, corr: 4, hall: 5 }; ht.K = K;
  const at = (c, r) => r * n + c;
  const open = (c, r, d) => setWall(map, c, r, d, 0);
  const pier = (vc, vr) => { map.pillar[vr * (n + 1) + vc] = 1; ht.piers.push([vc, vr]); };
  /** Piers both ends of the edge from cell (c, r) toward d (a doorway). */
  const piersOn = (c, r, d) => {
    if (d === 0) { pier(c, r); pier(c + 1, r); } else if (d === 2) { pier(c, r + 1); pier(c + 1, r + 1); } else if (d === 3) { pier(c, r); pier(c, r + 1); } else { pier(c + 1, r); pier(c + 1, r + 1); }
  };
  // ---- 1. the loop: round and round
  for (let c = L0; c <= L1; c++) ht.loop.push([c, L0]);
  for (let r = L0 + 1; r <= L1; r++) ht.loop.push([L1, r]);
  for (let c = L1 - 1; c >= L0; c--) ht.loop.push([c, L1]);
  for (let r = L1 - 1; r > L0; r--) ht.loop.push([L0, r]);
  ht.loop.forEach(([c, r], k) => { ht.kind[at(c, r)] = K.loop; const [c2, r2] = ht.loop[(k + 1) % ht.loop.length]; const d = DIRS.findIndex(([dx, dz]) => c + dx === c2 && r + dz === r2); open(c, r, d); });
  const isLoop = (c, r) => inside(map, c, r) && ht.kind[at(c, r)] === K.loop;
  // which sides of the loop have what: the elevator lobby outside one side, the stairs outside the opposite one; the
  // back of the house inside one side (its staff passage), the Beverly Room's foyer inside the opposite one
  const sA = ri(0, 3); const sB = (sA + 2) % 4;
  const sS = ri(0, 3); const sF = (sS + 2) % 4;
  // ---- 2. rooms
  /** A room: carve it, note its cells, give it a door onto the corridor (from local column i, or the best one). */
  const addRoom = (c0, r0, w, h, front, kind, doorAt = null) => {
    const rm = { c0, r0, w, h, hall: kind === 'ballroom', kind, front, door: null, bath: null };
    M.carveRoom(map, c0, r0, w, h);
    const k = map.rooms.length; map.rooms.push(rm);
    for (let r = r0; r < r0 + h; r++) for (let c = c0; c < c0 + w; c++) { ht.kind[at(c, r)] = kind === 'ballroom' ? K.hall : K.room; ht.roomAt[at(c, r)] = k; }
    const f = frame(rm);
    if (front < 0) return rm;
    const cand = [];
    for (let i = 0; i < f.wide; i++) { const [c, r] = f.cell(i, 0); const [dx, dz] = DIRS[front]; if (doorAt ? doorAt(c + dx, r + dz) : isLoop(c + dx, r + dz)) cand.push(i); }
    if (!cand.length) return rm;
    // (a suite's door away from its ends, where it can be; a standard room's at one end, the bathroom beside it)
    const mid = cand.filter((i) => i > 0 && i < f.wide - 1);
    const i = f.wide >= 3 && mid.length && rnd() < 0.6 ? mid[Math.floor(rnd() * mid.length)] : cand[Math.floor(rnd() * cand.length)];
    const [c, r] = f.cell(i, 0);
    open(c, r, front); piersOn(c, r, front);
    rm.door = { i, c, r, d: front };
    ht.doors.push({ c, r, d: front, room: k, n: 0 });
    return rm;
  };
  /** A bathroom: the cell beside the entry, off it, walled from the rest of the room (a nook). */
  const addBath = (rm) => {
    const f = frame(rm);
    if (!rm.door || f.wide < 2 || f.deep < 3) return; // (a room only two deep has no room for one and the bed)
    const i0 = rm.door.i; const side = i0 === 0 ? 1 : i0 === f.wide - 1 ? -1 : rnd() < 0.5 ? 1 : -1;
    const ib2 = i0 + side;
    const [bc, br] = f.cell(ib2, 0); const [ec] = f.cell(i0, 0); void ec;
    // walls: behind it, and on its far side (if that's still the room)
    setWall(map, bc, br, f.inn, 1);
    if (ib2 + side >= 0 && ib2 + side < f.wide) setWall(map, bc, br, side > 0 ? f.right : (f.right + 2) % 4, 1);
    rm.bath = { i: ib2, c: bc, r: br, side };
    ht.baths.push(at(bc, br));
  };
  const kindFor = (w, deep) => (w === 1 ? 'linen' : w >= 4 ? 'corner' : w === 3 ? 'suite' : 'standard');
  // the outer band (o deep: from the outer wall in to the loop), side by side; the corners are corner suites
  for (let s = 0; s < 4; s++) {
    const ns = s % 2 === 0; // (north and south: along the columns, the corners theirs)
    const a = ns ? 0 : o; const b = ns ? n : n - o;
    const slots = [];
    if (ns) slots.push({ at: 0, w: o + 1, kind: 'corner' }, { at: n - o - 1, w: o + 1, kind: 'corner' });
    if (s === sA || s === sB) { const mid = Math.floor(n / 2); slots.push({ at: clamp(mid + ri(-2, 2), (ns ? o + 1 : o) + 1, (ns ? n - o - 2 : n - o - 1) - 1), w: 1, kind: s === sA ? 'lobby' : 'stairs' }); }
    for (const seg of band(a, b, slots, rnd)) {
      const front = (s + 2) % 4; // (the way out: toward the loop)
      const [c0, r0, w, h] = s === 0 ? [seg.a, 0, seg.w, o] : s === 2 ? [seg.a, n - o, seg.w, o] : s === 1 ? [n - o, seg.a, o, seg.w] : [0, seg.a, o, seg.w];
      if (seg.kind === 'lobby' || seg.kind === 'stairs') {
        // a short hall off the loop to the outer wall: zone 0 (a corridor), its end a dead end
        const cells = [];
        for (let j = 0; j < o; j++) { const c = s === 1 ? n - 1 - j : s === 3 ? j : seg.a; const r = s === 0 ? j : s === 2 ? n - 1 - j : seg.a; cells.unshift([c, r]); }
        // (cells from the loop's side out: cells[0] by the loop, cells[o − 1] at the outer wall)
        cells.forEach(([c, r], j) => { ht.kind[at(c, r)] = K.stub; if (j + 1 < cells.length) open(c, r, s); });
        const [c, r] = cells[0];
        open(c, r, front); piersOn(c, r, front);
        const stub = { cells, side: s, out: s, end: cells[cells.length - 1] };
        if (seg.kind === 'lobby') ht.lobby = stub; else ht.stairs = stub;
        continue;
      }
      const kind = seg.kind || kindFor(seg.w, o);
      const rm = addRoom(c0, r0, w, h, front, kind);
      if (GUEST.includes(kind) && rnd() < (kind === 'standard' ? 0.62 : 0.8)) addBath(rm);
    }
  }
  // the inner band (ib deep: from the loop in to the middle); the foyer and the staff passage go through it
  const cross = (s) => (s % 2 === 0 ? [k0, k1] : [k0, k1]); // (where a way through can be: in line with the middle)
  const fw = 2; const pf = ri(cross(sF)[0], cross(sF)[1] - fw + 1);
  const ps = ri(cross(sS)[0] + 1, cross(sS)[1] - 1);
  for (let s = 0; s < 4; s++) {
    const ns = s % 2 === 0;
    const a = ns ? L0 + 1 : L0 + 1 + ib; const b = ns ? L1 : L1 - ib;
    const slots = [];
    if (s === sF) slots.push({ at: pf, w: fw, kind: 'foyer' });
    if (s === sS) slots.push({ at: ps, w: 1, kind: 'passage' });
    // (small: the staff room and the linen closet are in the inner band by the staff passage, there's no room in the middle)
    if (s === sS && m <= 4) {
      const left = ps - a >= 3; const sAt = left ? ps - 2 : ps + 1; const lAt = left ? ps - 3 : ps + 3;
      if (sAt >= a && sAt + 2 <= b) slots.push({ at: sAt, w: 2, kind: 'staff' });
      if (lAt >= a && lAt + 1 <= b && !slots.some((q) => lAt >= q.at && lAt < q.at + q.w)) slots.push({ at: lAt, w: 1, kind: 'linen' });
    }
    for (const seg of band(a, b, slots, rnd)) {
      const front = s; // (the way out: toward the loop)
      const [c0, r0, w, h] = s === 0 ? [seg.a, L0 + 1, seg.w, ib] : s === 2 ? [seg.a, L1 - ib, seg.w, ib] : s === 1 ? [L1 - ib, seg.a, ib, seg.w] : [L0 + 1, seg.a, ib, seg.w];
      if (seg.kind === 'passage') {
        // the staff passage: in from the loop, through to the back of the house (zone 0)
        const cells = [];
        for (let j = 0; j < ib; j++) cells.push(s === 0 ? [seg.a, L0 + 1 + j] : s === 2 ? [seg.a, L1 - 1 - j] : s === 1 ? [L1 - 1 - j, seg.a] : [L0 + 1 + j, seg.a]);
        const inn = (s + 2) % 4;
        cells.forEach(([c, r], j) => { ht.kind[at(c, r)] = K.corr; if (j + 1 < cells.length) open(c, r, inn); });
        open(cells[0][0], cells[0][1], s); piersOn(cells[0][0], cells[0][1], s);
        ht.staff = { cells, side: s };
        continue;
      }
      const kind = seg.kind || kindFor(seg.w, ib);
      const rm = addRoom(c0, r0, w, h, front, kind);
      if (kind === 'foyer') {
        // (a wide way in: every one of its front cells onto the loop, between piers)
        const f = frame(rm);
        for (let i = 0; i < f.wide; i++) { const [c, r] = f.cell(i, 0); open(c, r, front); piersOn(c, r, front); }
        ht.foyer = rm;
      } else if (GUEST.includes(kind) && rnd() < (kind === 'standard' ? 0.55 : 0.8)) addBath(rm);
    }
  }
  // ---- 3. the middle: the back of the house beside side sS (d2 deep), the service corridor, the Beverly Room beyond
  const d2 = m <= 4 ? 0 : m <= 6 ? 1 : 3; const d1 = m - 1 - d2;
  // (core-local: k from side sS in, a along it → a cell)
  const core = (k, a) => (sS === 0 ? [k0 + a, k0 + k] : sS === 2 ? [k0 + a, k1 - k] : sS === 3 ? [k0 + k, k0 + a] : [k1 - k, k0 + a]);
  const inward = (sS + 2) % 4; const along = sS % 2 === 0 ? 1 : 2; // (directions in core-local terms: deeper, and along +a)
  const aAt = (c, r) => (sS % 2 === 0 ? c - k0 : r - k0);
  // the service corridor (k = d2), end to end
  for (let a = 0; a < m; a++) { const [c, r] = core(d2, a); ht.kind[at(c, r)] = K.corr; ht.corr.push([c, r]); if (a + 1 < m) open(c, r, along); }
  // the staff passage carries on through the back of the house to it
  const psA = aAt(...ht.staff.cells[0]);
  for (let k = 0; k < d2; k++) { const [c, r] = core(k, psA); ht.kind[at(c, r)] = K.corr; ht.staff.cells.push([c, r]); }
  { const last = ht.staff.cells[ib - 1]; open(last[0], last[1], inward); for (let k = 0; k < d2; k++) { const [c, r] = core(k, psA); open(c, r, inward); } }
  // the hotel safe: one of the corridor's two dead ends (the vault goes in one on floor 3: not where he starts)
  ht.safes = [core(d2, 0), core(d2, m - 1)];
  const isSafe = (c, r) => ht.safes.some(([a, b]) => a === c && b === r);
  // the back of the house's rooms (d2 deep, onto the corridor): the staff room, the linen closet, the kitchen
  if (d2 > 0) {
    const segs = [];
    const lo = band(0, psA, [], rnd); const hi = band(psA + 1, m, [], rnd);
    for (const s of [...lo, ...hi]) segs.push(s);
    // (the one by the safe is never only a cell wide: its door mustn't be the safe's side)
    const fix = (list, end) => { const s = list.find((q) => q.a === end || q.a + q.w - 1 === end); if (s && s.w === 1) { const nb = list.find((q) => q !== s && (q.a + q.w === s.a || s.a + s.w === q.a)); if (nb) { nb.a = Math.min(nb.a, s.a); nb.w += 1; list.splice(list.indexOf(s), 1); } } };
    fix(segs, 0); fix(segs, m - 1);
    const kinds = d2 >= 3 ? ['staff', 'kitchen', 'linen', 'office'] : ['staff', 'linen', 'office'];
    let kx = 0;
    for (const sg of segs.sort((p, q) => p.a - q.a)) {
      const a0 = sg.a; const a1 = sg.a + sg.w - 1;
      const p0 = core(0, a0); const p1 = core(d2 - 1, a1);
      const c0 = Math.min(p0[0], p1[0]); const r0 = Math.min(p0[1], p1[1]);
      const w = Math.abs(p1[0] - p0[0]) + 1; const h = Math.abs(p1[1] - p0[1]) + 1;
      const kind = sg.w === 1 ? 'linen' : kinds[kx++ % kinds.length];
      addRoom(c0, r0, w, h, inward, kind === 'linen' && sg.w > 1 ? 'staff' : kind, (c, r) => ht.kind[at(c, r)] === K.corr && !isSafe(c, r) && aAt(c, r) >= a0 && aAt(c, r) <= a1);
    }
  }
  // the Beverly Room
  {
    const p0 = core(d2 + 1, 0); const p1 = core(m - 1, m - 1);
    const c0 = Math.min(p0[0], p1[0]); const r0 = Math.min(p0[1], p1[1]);
    const w = Math.abs(p1[0] - p0[0]) + 1; const h = Math.abs(p1[1] - p0[1]) + 1;
    const ball = addRoom(c0, r0, w, h, -1, 'ballroom');
    ht.ball = ball;
    // the foyer opens into it, wide
    const f = frame(ht.foyer);
    for (let i = 0; i < f.wide; i++) { const [c, r] = f.cell(i, f.deep - 1); open(c, r, f.inn); }
    // its service door, from the corridor (not at either end: those stay dead ends)
    if (link) { const [c, r] = core(d2, ri(1, m - 2)); open(c, r, inward); piersOn(c, r, inward); ht.service = [c, r]; }
    // square marble pilasters along its walls, every other corner where the wall runs on both sides (none in a doorway)
    const solid = (vx, vy, vertical) => (vertical ? M.wallAt(map, vx, vy - 1, 3) && M.wallAt(map, vx, vy, 3) : M.wallAt(map, vx - 1, vy, 0) && M.wallAt(map, vx, vy, 0));
    for (let vx = c0 + 1; vx < c0 + w; vx += 2) for (const vy of [r0, r0 + h]) if (solid(vx, vy, false)) map.pillar[vy * (n + 1) + vx] = 1;
    for (let vy = r0 + 1; vy < r0 + h; vy += 2) for (const vx of [c0, c0 + w]) if (solid(vx, vy, true)) map.pillar[vy * (n + 1) + vx] = 1;
  }
  // ---- 4. everything joined up (it is, by design: this only mends a slip)
  if (!allReached(map)) connectAll(map, rnd);
  // ---- 5. the stairs: the stairwell behind a gate in the outer wall (KIND.crate: solid, drawn here); in a one-floor
  // round it's the fire exit (layout.exitOk puts the way out there)
  const st = ht.stairs;
  if (opts.lift) setWall(map, st.end[0], st.end[1], st.out, 1, M.KIND.crate);
  ht.gate = Boolean(opts.lift);
  // ---- 6. the light
  hotelLight(map, X);
  // ---- 7. where they start: guest rooms well away from the way on (the elevator, or the stairs' fire exit)
  const goal = opts.lift === 'leave' ? ht.lobby.end : ht.stairs.end;
  const dist = distances(map, goal[0], goal[1]);
  let far = 0; for (const rm of map.rooms) if (GUEST.includes(rm.kind)) far = Math.max(far, dist[at(rm.c0, rm.r0)]);
  const starts = map.rooms.filter((rm) => GUEST.includes(rm.kind) && rm.door && dist[at(rm.c0, rm.r0)] >= far * 0.6);
  return starts.length ? starts : map.rooms.filter((rm) => GUEST.includes(rm.kind) && rm.door);
}

/** The light: brass wall lamps in pairs along the loop with dark between (and dead stretches), the rooms dim and warm
 *  (some dark), the bathrooms whiter, the elevator lobby lit, the stairs on their emergency light, the back of the
 *  house under cold tubes, the Beverly Room under its chandelier. Lamp colours (theme palette): 0 the brass lamps'
 *  amber, 1 warm white, 2 the back of the house's cold white, 3 the stairs' emergency green. */
function hotelLight(map, X) {
  const { rnd, ns, dk } = X; const ht = map.ht; const n = map.cols;
  eachCell(map, (c, r, i) => {
    const kd = ht.kind[i]; const v = vnoise(c, r, 4, ns) * 0.7 + vnoise(c, r, 1.6, ns + 7) * 0.3;
    map.flick[i] = 0; map.lamp[i] = 0;
    if (kd === ht.K.loop) {
      if (v < 0.24 + dk) { map.light[i] = 0.03; map.flick[i] = rnd() < 0.18 ? 2 : 0; } else if ((c + r) % 2 === 0) {
        map.light[i] = 0.4 + rnd() * 0.12; map.flick[i] = rnd() < 0.2 ? 1 : 3; // (a pair of brass lamps)
      } else { map.light[i] = 0.1 + rnd() * 0.05; } // (the dark between)
    } else if (kd === ht.K.hall) { map.light[i] = 0.52 + rnd() * 0.05; map.flick[i] = 3; map.lamp[i] = 1; } else if (kd === ht.K.stub) {
      const lobby = ht.lobby.cells.some(([a, b]) => a === c && b === r);
      if (lobby) { map.light[i] = 0.46; map.lamp[i] = 1; } else { map.light[i] = 0.16; map.flick[i] = 1; map.lamp[i] = 3; }
    } else if (kd === ht.K.corr) { map.light[i] = v < 0.3 + dk ? 0.05 : 0.2 + rnd() * 0.06; map.flick[i] = rnd() < 0.35 ? 1 : 0; map.lamp[i] = 2; } else {
      const rm = map.rooms[ht.roomAt[i]];
      const lit = hash2(rm.c0, rm.r0, ns + 41) > 0.3 + dk;
      if (rm.kind === 'foyer') { map.light[i] = 0.4; map.flick[i] = 3; map.lamp[i] = 1; } else if (rm.kind === 'staff' || rm.kind === 'kitchen' || rm.kind === 'office') { map.light[i] = lit ? 0.32 : 0.05; map.flick[i] = lit && rnd() < 0.3 ? 1 : 0; map.lamp[i] = 2; } else if (rm.kind === 'linen') { map.light[i] = lit ? 0.2 : 0.04; map.lamp[i] = 2; } else if (ht.baths.includes(i)) { map.light[i] = lit ? 0.3 : 0.04; map.lamp[i] = 1; } else { map.light[i] = lit ? 0.24 + rnd() * 0.1 : 0.04; map.flick[i] = lit ? 3 : 0; map.lamp[i] = lit && rnd() < 0.5 ? 0 : 1; }
    }
    map.tint[i] = (() => { const t = vnoise(c + 50, r + 50, 5, ns + 3); return t > 0.72 ? 1 : t < 0.2 ? 2 : 0; })();
    map.damp[i] = 0; // (spotless: dirt doesn't last here)
  });
  void n;
}

// ------------------------------------------------------------------ the furniture, and what's lying about
// (local metres: x across, y up, z depth; −z is its back, against the wall. fixed: far too big to lift)
const WOOD = [0.25, 0.12, 0.07]; const DARK = [0.13, 0.06, 0.04]; const GOLD = [0.72, 0.56, 0.26]; const LINEN = [0.88, 0.86, 0.8];
const RED = [0.46, 0.08, 0.09]; const SHADE = [0.86, 0.74, 0.52]; const PORC = [0.9, 0.9, 0.87]; const BLACK = [0.06, 0.06, 0.06];
const OWN = {
  bed: {
    name: 'bed', icon: '🛏️', size: [1.5, 1.05, 1.86], hp: 700, mat: 'wood', heavy: true, fixed: true,
    col: [WOOD, LINEN, RED, GOLD, [0.36, 0.08, 0.09], DARK],
    parts: [
      ['box', 0, 0.62, -0.89, 1.5, 0.86, 0.08, 4], ['box', 0, 1.06, -0.89, 1.54, 0.05, 0.1, 0], ['box', 0, 0.62, -0.84, 1.4, 0.7, 0.02, 4],
      ['box', 0, 0.2, 0.02, 1.46, 0.22, 1.76, 0], ['box', 0, 0.42, 0.02, 1.4, 0.22, 1.72, 1],
      ['box', 0, 0.56, 0.3, 1.46, 0.1, 1.2, 2], ['box', 0, 0.62, 0.3, 1.47, 0.02, 1.21, 3],
      ['box', -0.35, 0.6, -0.6, 0.56, 0.14, 0.34, 1], ['box', 0.35, 0.6, -0.6, 0.56, 0.14, 0.34, 1],
      ['box', 0, 0.36, 0.91, 1.5, 0.5, 0.05, 0], ...[[-0.7, -0.86], [0.7, -0.86], [-0.7, 0.9], [0.7, 0.9]].map(([x, z]) => ['box', x, 0.05, z, 0.07, 0.1, 0.07, 5]),
    ],
  },
  nightstand: {
    name: 'nightstand', icon: '🛋️', size: [0.42, 1.02, 0.38], hp: 160, mat: 'wood', heavy: true, fixed: true,
    col: [WOOD, GOLD, SHADE, DARK],
    parts: [
      ['box', 0, 0.33, 0, 0.42, 0.5, 0.38, 0], ['box', 0, 0.595, 0, 0.44, 0.03, 0.4, 3], ['box', 0, 0.45, 0.191, 0.36, 0.14, 0.004, 3], ['box', 0, 0.45, 0.197, 0.07, 0.02, 0.01, 1],
      ...[[-0.18, -0.16], [0.18, -0.16], [-0.18, 0.16], [0.18, 0.16]].map(([x, z]) => ['box', x, 0.04, z, 0.04, 0.08, 0.04, 3]),
      ['cyl', 0, 0.61, 0, 0.06, 0.02, 1, 0.06, 10], ['cyl', 0, 0.63, 0, 0.018, 0.2, 1, 0.018, 6], ['cyl', 0, 0.8, 0, 0.13, 0.19, 2, 0.08, 12],
    ],
  },
  wardrobe: {
    name: 'wardrobe', icon: '🚪', size: [1.0, 2.05, 0.58], hp: 600, mat: 'wood', heavy: true, fixed: true,
    col: [WOOD, DARK, GOLD, [0.55, 0.6, 0.62]],
    parts: [
      ['box', 0, 1.02, 0, 1.0, 1.9, 0.56, 0], ['box', 0, 2.0, 0.01, 1.06, 0.1, 0.6, 1], ['box', 0, 0.05, 0.01, 1.02, 0.1, 0.58, 1],
      ['box', 0, 1.05, 0.282, 0.012, 1.7, 0.006, 1], ['box', -0.25, 1.15, 0.283, 0.34, 1.1, 0.004, 3], ['box', -0.06, 1.05, 0.29, 0.02, 0.12, 0.02, 2], ['box', 0.06, 1.05, 0.29, 0.02, 0.12, 0.02, 2],
      ['box', 0.25, 1.05, 0.283, 0.4, 1.6, 0.004, 1],
    ],
  },
  desk: {
    name: 'writing desk', icon: '🖋️', size: [1.1, 1.12, 0.55], hp: 380, mat: 'wood', heavy: true, fixed: true,
    col: [WOOD, DARK, GOLD, [0.1, 0.36, 0.2], BLACK, [0.2, 0.3, 0.22]],
    parts: [
      ['box', 0, 0.75, 0, 1.1, 0.04, 0.55, 0], ['box', 0.36, 0.37, 0, 0.36, 0.72, 0.52, 0], ['box', 0.36, 0.55, 0.262, 0.3, 0.16, 0.004, 1], ['box', 0.36, 0.3, 0.262, 0.3, 0.3, 0.004, 1],
      ['box', -0.5, 0.37, -0.22, 0.05, 0.74, 0.05, 1], ['box', -0.5, 0.37, 0.22, 0.05, 0.74, 0.05, 1], ['box', -0.05, 0.773, 0.04, 0.5, 0.006, 0.34, 5],
      ['cyl', -0.4, 0.77, -0.12, 0.07, 0.02, 2, 0.06, 10], ['cyl', -0.4, 0.79, -0.12, 0.012, 0.25, 2, 0.012, 6], ['box', -0.4, 1.05, -0.06, 0.3, 0.06, 0.12, 3, -0.35],
      ['box', 0.36, 0.8, -0.1, 0.2, 0.07, 0.16, 4], ['box', 0.36, 0.86, -0.1, 0.22, 0.03, 0.05, 4],
    ],
  },
  armchair: {
    name: 'armchair', icon: '💺', size: [0.8, 0.98, 0.8], hp: 220, mat: 'wood', heavy: true,
    col: [[0.18, 0.3, 0.2], WOOD, GOLD],
    parts: [
      ['box', 0, 0.28, 0.02, 0.8, 0.36, 0.76, 0], ['box', 0, 0.5, 0.04, 0.6, 0.12, 0.62, 0], ['box', 0, 0.7, -0.32, 0.8, 0.62, 0.16, 0],
      ['box', -0.34, 0.6, 0.02, 0.13, 0.28, 0.74, 0], ['box', 0.34, 0.6, 0.02, 0.13, 0.28, 0.74, 0],
      ...[[-0.34, -0.33], [0.34, -0.33], [-0.34, 0.36], [0.34, 0.36]].map(([x, z]) => ['box', x, 0.05, z, 0.06, 0.1, 0.06, 1]),
    ],
  },
  sofa: {
    name: 'sofa', icon: '🛋️', size: [1.8, 0.9, 0.82], hp: 450, mat: 'wood', heavy: true, fixed: true,
    col: [[0.42, 0.09, 0.1], WOOD, GOLD],
    parts: [
      ['box', 0, 0.28, 0.02, 1.8, 0.34, 0.78, 0], ['box', -0.43, 0.49, 0.06, 0.84, 0.12, 0.62, 0], ['box', 0.43, 0.49, 0.06, 0.84, 0.12, 0.62, 0],
      ['box', 0, 0.68, -0.33, 1.8, 0.56, 0.16, 0], ['box', -0.84, 0.58, 0.02, 0.14, 0.3, 0.78, 0], ['box', 0.84, 0.58, 0.02, 0.14, 0.3, 0.78, 0],
      ...[[-0.82, -0.34], [0.82, -0.34], [-0.82, 0.36], [0.82, 0.36]].map(([x, z]) => ['box', x, 0.05, z, 0.06, 0.1, 0.06, 1]),
    ],
  },
  bathtub: {
    name: 'bathtub', icon: '🛁', size: [1.65, 0.7, 0.76], hp: 600, mat: 'glass', heavy: true, fixed: true,
    col: [PORC, [0.82, 0.83, 0.82], GOLD, [0.62, 0.7, 0.74]],
    parts: [
      ['box', 0, 0.38, 0, 1.6, 0.44, 0.72, 0], ['box', 0, 0.61, 0, 1.65, 0.05, 0.76, 1], ['box', 0, 0.6, 0, 1.44, 0.03, 0.56, 3],
      ['box', -0.7, 0.66, -0.3, 0.05, 0.12, 0.05, 2], ['box', -0.62, 0.66, -0.3, 0.05, 0.12, 0.05, 2], ['box', -0.66, 0.73, -0.26, 0.05, 0.03, 0.14, 2],
      ...[[-0.68, -0.28], [0.68, -0.28], [-0.68, 0.28], [0.68, 0.28]].map(([x, z]) => ['box', x, 0.08, z, 0.08, 0.16, 0.08, 2]),
    ],
  },
  toilet: {
    name: 'lavatory', icon: '🚽', size: [0.42, 0.82, 0.66], hp: 260, mat: 'glass', heavy: true, fixed: true,
    col: [PORC, [0.24, 0.13, 0.07], GOLD],
    parts: [['cyl', 0, 0, 0.08, 0.16, 0.36, 0, 0.2, 12], ['cyl', 0, 0.38, 0.08, 0.21, 0.04, 1, 0.21, 12], ['box', 0, 0.62, -0.25, 0.42, 0.42, 0.16, 0], ['box', 0, 0.84, -0.25, 0.44, 0.03, 0.18, 0], ['box', 0.14, 0.78, -0.16, 0.06, 0.02, 0.03, 2]],
  },
  basin: {
    name: 'washbasin', icon: '🚰', size: [0.6, 0.95, 0.46], hp: 200, mat: 'glass', heavy: true, fixed: true,
    col: [PORC, GOLD],
    parts: [['cyl', 0, 0, -0.05, 0.11, 0.72, 0, 0.08, 10], ['box', 0, 0.8, 0, 0.6, 0.16, 0.46, 0], ['box', 0, 0.89, -0.17, 0.5, 0.03, 0.08, 0], ['cyl', -0.12, 0.88, -0.16, 0.02, 0.08, 1, 0.02, 6], ['cyl', 0.12, 0.88, -0.16, 0.02, 0.08, 1, 0.02, 6]],
  },
  dtable: {
    name: 'banquet table', icon: '🍽️', size: [1.2, 1.0, 1.2], hp: 300, mat: 'wood', heavy: true, fixed: true,
    col: [LINEN, [0.95, 0.94, 0.9], GOLD, [0.7, 0.15, 0.2], [0.2, 0.42, 0.22]],
    parts: [
      ['cyl', 0, 0.06, 0, 0.6, 0.7, 0, 0.6, 18], ['cyl', 0, 0.76, 0, 0.6, 0.02, 1, 0.6, 18],
      ['cyl', 0, 0.78, 0, 0.05, 0.03, 2, 0.04, 8], ['cyl', 0, 0.81, 0, 0.012, 0.18, 2, 0.012, 6], ['cyl', 0, 0.93, 0, 0.09, 0.08, 4, 0.12, 8], ['cyl', 0, 0.99, 0, 0.06, 0.05, 3, 0.02, 8],
      ...[0, 1, 2, 3].map((k) => ['cyl', Math.cos(k * Math.PI / 2) * 0.42, 0.78, Math.sin(k * Math.PI / 2) * 0.42, 0.1, 0.01, 1, 0.1, 10]),
    ],
  },
  piano: {
    name: 'grand piano', icon: '🎹', size: [1.45, 1.6, 1.7], hp: 900, mat: 'wood', heavy: true, fixed: true,
    col: [BLACK, [0.92, 0.9, 0.84], GOLD, [0.03, 0.03, 0.03]],
    parts: [
      ['box', 0, 0.82, -0.05, 1.45, 0.3, 1.5, 0], ['box', 0.25, 0.82, 0.62, 0.95, 0.3, 0.3, 0], ['box', 0, 0.77, 0.78, 1.3, 0.08, 0.2, 0], ['box', 0, 0.82, 0.79, 1.22, 0.02, 0.16, 1],
      ['box', -0.05, 1.22, -0.18, 1.35, 0.03, 1.2, 0, -0.55], ['box', 0.6, 1.25, -0.2, 0.025, 0.85, 0.025, 2, 0.3],
      ['box', -0.6, 0.34, -0.6, 0.1, 0.68, 0.1, 0], ['box', 0.6, 0.34, -0.6, 0.1, 0.68, 0.1, 0], ['box', 0, 0.34, 0.7, 0.1, 0.68, 0.1, 0], ['box', 0, 0.12, 0.72, 0.3, 0.04, 0.1, 2],
    ],
  },
  bandstand: {
    name: 'bandstand', icon: '🎷', size: [2.4, 1.2, 1.0], hp: 800, mat: 'wood', heavy: true, fixed: true,
    col: [[0.32, 0.14, 0.08], GOLD, BLACK, [0.85, 0.82, 0.74], [0.5, 0.26, 0.12], [0.6, 0.6, 0.62]],
    parts: [
      ['box', 0, 0.12, 0, 2.4, 0.24, 1.0, 0], ['box', 0, 0.245, 0.49, 2.4, 0.02, 0.03, 1],
      ...[-0.8, 0, 0.8].flatMap((x) => [['cyl', x, 0.25, 0.15, 0.012, 0.9, 2, 0.012, 5], ['box', x, 1.12, 0.17, 0.4, 0.28, 0.02, 2, 0.35], ['box', x, 1.1, 0.18, 0.36, 0.24, 0.006, 3, 0.35]]),
      ...[-0.8, 0, 0.8].map((x) => ['box', x + 0.1, 0.48, -0.15, 0.36, 0.05, 0.36, 4]),
      ['cyl', 0.95, 0.25, -0.25, 0.2, 0.22, 3, 0.2, 12], ['cyl', 0.95, 0.47, -0.25, 0.21, 0.02, 2, 0.21, 12], ['cyl', 0.65, 0.25, -0.35, 0.01, 0.75, 5, 0.01, 4], ['cyl', 0.65, 1.0, -0.35, 0.18, 0.01, 1, 0.01, 12],
      ['box', -1.0, 0.85, -0.38, 0.32, 1.1, 0.16, 4, -0.18], ['box', -1.0, 1.55, -0.45, 0.06, 0.4, 0.05, 2, -0.18],
    ],
  },
  shelves: {
    name: 'linen shelves', icon: '🗄️', size: [1.0, 1.9, 0.45], hp: 350, mat: 'wood', heavy: true, fixed: true,
    col: [[0.55, 0.42, 0.28], LINEN, [0.82, 0.86, 0.9], [0.86, 0.8, 0.66]],
    parts: [
      ['box', -0.48, 0.95, 0, 0.04, 1.9, 0.45, 0], ['box', 0.48, 0.95, 0, 0.04, 1.9, 0.45, 0], ['box', 0, 0.95, -0.21, 1.0, 1.9, 0.02, 0],
      ...[0.06, 0.5, 0.94, 1.38, 1.86].map((y) => ['box', 0, y, 0, 0.96, 0.025, 0.44, 0]),
      ...[0.07, 0.51, 0.95, 1.39].flatMap((y, k) => [['box', -0.22, y + 0.12, 0.02, 0.4, 0.22, 0.36, 1 + (k % 3)], ['box', 0.22, y + 0.09, 0.02, 0.4, 0.16, 0.36, 1 + ((k + 1) % 3)]]),
    ],
  },
  lockers: {
    name: 'staff lockers', icon: '🚪', size: [0.9, 1.85, 0.45], hp: 450, mat: 'metal', heavy: true, fixed: true,
    col: [[0.32, 0.36, 0.33], [0.38, 0.43, 0.39], [0.08, 0.08, 0.09], [0.75, 0.72, 0.6]],
    parts: [['box', 0, 0.925, 0, 0.9, 1.85, 0.45, 0], ...[-0.3, 0, 0.3].flatMap((x) => [['box', x, 0.95, 0.227, 0.28, 1.72, 0.004, 1], ['box', x, 1.68, 0.23, 0.18, 0.1, 0.004, 2], ['box', x + 0.1, 1.0, 0.235, 0.025, 0.12, 0.014, 3]])],
  },
  stable: {
    name: 'staff table', icon: '🍵', size: [1.2, 0.85, 0.75], hp: 260, mat: 'wood', heavy: true, fixed: true,
    col: [[0.5, 0.36, 0.22], [0.9, 0.9, 0.86], [0.6, 0.18, 0.12]],
    parts: [['box', 0, 0.74, 0, 1.2, 0.04, 0.75, 0], ...[[-0.55, -0.32], [0.55, -0.32], [-0.55, 0.32], [0.55, 0.32]].map(([x, z]) => ['box', x, 0.36, z, 0.05, 0.72, 0.05, 0]), ['cyl', -0.3, 0.76, 0.1, 0.05, 0.09, 1, 0.045, 8], ['cyl', 0.25, 0.76, -0.1, 0.05, 0.09, 2, 0.045, 8], ['box', 0.1, 0.765, 0.15, 0.3, 0.01, 0.22, 1]],
  },
  counter: {
    name: 'service counter', icon: '☕', size: [1.6, 1.1, 0.6], hp: 420, mat: 'wood', heavy: true, fixed: true,
    col: [[0.82, 0.8, 0.74], [0.3, 0.3, 0.32], [0.7, 0.72, 0.74], [0.9, 0.9, 0.88], BLACK],
    parts: [['box', 0, 0.45, 0, 1.6, 0.9, 0.58, 0], ['box', 0, 0.915, 0, 1.62, 0.03, 0.62, 1], ['box', -0.4, 0.88, 0.05, 0.5, 0.05, 0.38, 2], ['cyl', 0.35, 0.93, -0.05, 0.09, 0.2, 2, 0.07, 10], ['box', 0.35, 1.09, -0.05, 0.03, 0.03, 0.12, 4], ['cyl', 0.6, 0.93, 0.12, 0.04, 0.08, 3, 0.04, 8], ['box', 0, 0.45, 0.292, 1.5, 0.004, 0.004, 1]],
  },
  bench: {
    name: 'upholstered bench', icon: '🪑', size: [1.4, 0.9, 0.5], hp: 300, mat: 'wood', heavy: true, fixed: true,
    col: [RED, WOOD, GOLD],
    parts: [['box', 0, 0.42, 0.02, 1.4, 0.14, 0.46, 0], ['box', 0, 0.68, -0.21, 1.4, 0.44, 0.08, 0], ['box', 0, 0.9, -0.21, 1.44, 0.03, 0.1, 2], ...[[-0.64, -0.18], [0.64, -0.18], [-0.64, 0.2], [0.64, 0.2]].map(([x, z]) => ['box', x, 0.18, z, 0.06, 0.36, 0.06, 1])],
  },
  palm: {
    name: 'potted palm', icon: '🪴', size: [0.6, 1.7, 0.6], hp: 120, mat: 'glass', heavy: true,
    col: [[0.62, 0.32, 0.2], [0.22, 0.4, 0.16], [0.3, 0.52, 0.2], [0.42, 0.3, 0.16], GOLD],
    parts: [['cyl', 0, 0, 0, 0.2, 0.46, 0, 0.27, 12], ['cyl', 0, 0.44, 0, 0.28, 0.04, 4, 0.28, 12], ['cyl', 0, 0.46, 0, 0.04, 0.7, 3, 0.03, 6], ...[0, 1, 2, 3, 4, 5].map((k) => ['box', Math.cos(k * 1.05) * 0.28, 1.22 + (k % 2) * 0.12, Math.sin(k * 1.05) * 0.28, 0.12, 0.02, 0.62, 1 + (k % 2), k % 2 ? 0.5 : -0.5])],
  },
  trolley: {
    name: 'room-service trolley', icon: '🛒', size: [0.85, 1.0, 0.5], hp: 160, mat: 'metal',
    col: [LINEN, [0.78, 0.78, 0.8], [0.9, 0.9, 0.88], GOLD, BLACK],
    parts: [
      ['box', 0, 0.74, 0, 0.85, 0.04, 0.5, 0], ['box', 0, 0.6, 0.252, 0.85, 0.28, 0.004, 0], ['box', 0, 0.6, -0.252, 0.85, 0.28, 0.004, 0], ['box', 0, 0.2, 0, 0.8, 0.02, 0.46, 1],
      ...[[-0.38, -0.2], [0.38, -0.2], [-0.38, 0.2], [0.38, 0.2]].flatMap(([x, z]) => [['box', x, 0.4, z, 0.02, 0.72, 0.02, 1], ['cyl', x, 0, z, 0.04, 0.05, 4, 0.04, 8]]),
      ['cyl', -0.15, 0.76, 0, 0.17, 0.02, 2, 0.17, 14], ['cyl', -0.15, 0.78, 0, 0.15, 0.14, 1, 0.04, 14], ['cyl', -0.15, 0.92, 0, 0.02, 0.03, 3, 0.02, 6],
      ['cyl', 0.24, 0.76, 0.06, 0.06, 0.12, 2, 0.05, 10], ['cyl', 0.24, 0.76, -0.12, 0.04, 0.05, 2, 0.04, 8],
    ],
  },
  icebucket: {
    name: 'ice bucket', icon: '🍾', size: [0.32, 0.95, 0.32], hp: 60, mat: 'metal',
    col: [[0.78, 0.78, 0.8], [0.16, 0.3, 0.14], GOLD, LINEN],
    parts: [['cyl', 0, 0, 0, 0.14, 0.02, 0, 0.14, 10], ['cyl', 0, 0.02, 0, 0.015, 0.6, 0, 0.015, 6], ['cyl', 0, 0.6, 0, 0.13, 0.22, 0, 0.15, 12], ['cyl', 0.03, 0.66, 0.02, 0.04, 0.2, 1, 0.04, 8], ['cyl', 0.03, 0.86, 0.02, 0.015, 0.08, 2, 0.012, 6], ['box', -0.1, 0.78, 0, 0.04, 0.12, 0.16, 3]],
  },
  pillow: {
    name: 'pillow', icon: '🪶', size: [0.6, 0.16, 0.4], hp: 20, mat: 'card',
    col: [LINEN, GOLD],
    parts: [['box', 0, 0.08, 0, 0.56, 0.14, 0.36, 0], ['box', 0, 0.08, 0, 0.6, 0.06, 0.4, 0], ['box', 0, 0.155, 0, 0.3, 0.004, 0.18, 1]],
  },
  laundry: {
    name: 'laundry cart', icon: '🧺', size: [0.9, 1.0, 0.56], hp: 200, mat: 'card', heavy: true,
    col: [[0.62, 0.6, 0.55], [0.3, 0.3, 0.32], LINEN, [0.78, 0.84, 0.9], BLACK],
    parts: [['box', 0, 0.55, 0, 0.88, 0.62, 0.54, 0], ['box', 0, 0.87, 0, 0.9, 0.03, 0.56, 1], ['box', -0.1, 0.9, 0.04, 0.5, 0.1, 0.34, 2], ['box', 0.18, 0.93, -0.06, 0.36, 0.12, 0.28, 3], ['box', 0, 0.2, 0, 0.8, 0.04, 0.48, 1], ...[[-0.38, -0.2], [0.38, -0.2], [-0.38, 0.2], [0.38, 0.2]].map(([x, z]) => ['cyl', x, 0, z, 0.05, 0.18, 4, 0.04, 8])],
  },
  lamp: {
    name: 'standard lamp', icon: '🪔', size: [0.46, 1.68, 0.46], hp: 50, mat: 'glass',
    col: [GOLD, SHADE, [0.6, 0.42, 0.2]],
    parts: [['cyl', 0, 0, 0, 0.16, 0.03, 0, 0.12, 12], ['cyl', 0, 0.03, 0, 0.016, 1.3, 0, 0.016, 6], ['cyl', 0, 1.25, 0, 0.23, 0.32, 1, 0.13, 14], ['cyl', 0, 1.22, 0, 0.235, 0.04, 2, 0.23, 14]],
  },
  luggage: {
    name: 'luggage cart', icon: '🧳', size: [0.95, 1.85, 0.6], hp: 300, mat: 'metal', heavy: true,
    col: [GOLD, RED, [0.4, 0.22, 0.12], [0.18, 0.26, 0.4], BLACK, [0.55, 0.42, 0.24]],
    parts: [
      ['box', 0, 0.16, 0, 0.95, 0.06, 0.6, 1], ['box', 0, 0.12, 0, 0.97, 0.02, 0.62, 0],
      ['cyl', -0.44, 0.19, 0, 0.018, 1.55, 0, 0.018, 6], ['cyl', 0.44, 0.19, 0, 0.018, 1.55, 0, 0.018, 6], ['box', 0, 1.76, 0, 0.92, 0.035, 0.035, 0], ['box', 0, 1.6, 0, 0.92, 0.02, 0.02, 0],
      ['box', -0.12, 0.42, -0.04, 0.55, 0.46, 0.22, 2], ['box', 0.22, 0.36, 0.12, 0.42, 0.34, 0.2, 3], ['box', 0.05, 0.75, 0.0, 0.46, 0.2, 0.34, 5],
      ...[[-0.4, -0.24], [0.4, -0.24], [-0.4, 0.24], [0.4, 0.24]].map(([x, z]) => ['cyl', x, 0, z, 0.06, 0.12, 4, 0.06, 8]),
    ],
  },
  hatbox: {
    name: 'hatbox', icon: '🎩', size: [0.42, 0.32, 0.42], hp: 40, mat: 'card',
    col: [[0.86, 0.8, 0.66], [0.28, 0.3, 0.44], RED],
    parts: [['cyl', 0, 0, 0, 0.2, 0.28, 0, 0.2, 14], ['cyl', 0, 0.26, 0, 0.21, 0.06, 1, 0.21, 14], ['box', 0, 0.33, 0, 0.3, 0.02, 0.02, 2]],
  },
};

/** Where every room's furniture goes (objects.place): [{ k, x, z, yaw }]. Beds with their heads to a side wall, astride
 *  two rows (so a way round stays open both sides), nightstands each side; the desk and the wardrobe on the wall
 *  across from it, a chair at the desk, an armchair by the window, a suitcase or two; the bathroom's bath, basin and
 *  lavatory; the ballroom's tables, bandstand and piano; the back of the house's lockers, tables, counters and shelves. */
function furnishHotel(map, rnd) {
  const out = []; const ht = map.ht; if (!ht) return out;
  const SZ = (k) => (OWN[k] ? OWN[k].size : k === 'hchair' ? [0.48, 0.98, 0.48] : k === 'suitcase' ? [0.52, 0.72, 0.24] : [0.6, 1, 0.6]);
  for (const rm of map.rooms) {
    const f = frame(rm); const W = f.wide * C; const D = f.deep * C;
    const P = (k, u, v, back, turn = 0) => { const [x, z] = f.pos(u, v); out.push({ k, x, z, yaw: BACK[f.dir(back)] + turn }); };
    /** Kind k with its back to local wall `back` of cell (i, j), `along` m along that wall from the cell's middle. */
    const atWall = (k, i, j, back, along = 0, turn = 0) => {
      const s = SZ(k); const deep = s[2] * Math.abs(Math.cos(turn)) + s[0] * Math.abs(Math.sin(turn));
      const cu = (i + 0.5) * C; const cv = (j + 0.5) * C; const off = C / 2 - HW - deep / 2 - 0.03;
      if (back === 'left') P(k, cu - off, cv + along, back, turn); else if (back === 'right') P(k, cu + off, cv + along, back, turn);
      else if (back === 'back') P(k, cu + along, cv + off, back, turn); else P(k, cu + along, cv - off, back, turn);
    };
    const isBath = (i, j) => rm.bath && rm.bath.i === i && j === 0;
    const wallOn = (i, j, k) => { const [c, r] = f.cell(i, j); return M.wallAt(map, c, r, f.dir(k)); };
    if (GUEST.includes(rm.kind)) {
      // the bed: a side wall, astride rows jb − 1 and jb (the deepest it can be)
      let best = null;
      for (const side of rnd() < 0.5 ? [0, f.wide - 1] : [f.wide - 1, 0]) for (let jb = f.deep - 1; jb >= 1 && !best; jb--) if (!isBath(side, jb - 1) && !isBath(side, jb)) best = { side, jb };
      const used = new Set();
      if (best) {
        const { side, jb } = best; const wall = side === 0 ? 'left' : 'right'; const sg = side === 0 ? 1 : -1;
        const u0 = side === 0 ? HW + 0.04 : W - HW - 0.04;
        P('bed', u0 + sg * 0.93, jb * C, wall);
        for (const dv of [-1.05, 1.05]) P('nightstand', u0 + sg * 0.19, jb * C + dv, wall);
        used.add(`${side},${jb - 1}`); used.add(`${side},${jb}`);
        // across from it: the desk (and its chair) and the wardrobe, on the other side wall
        const o2 = f.wide - 1 - side; const w2 = side === 0 ? 'right' : 'left';
        if (o2 !== side) {
          if (!isBath(o2, jb) && wallOn(o2, jb, w2)) { atWall('desk', o2, jb, w2, (rnd() - 0.5) * 0.3); const s = SZ('desk'); const cu = (o2 + 0.5) * C + (side === 0 ? -1 : 1) * (C / 2 - HW - s[2] - 0.32); P('hchair', cu, (jb + 0.5) * C, w2, (rnd() - 0.5) * 0.3); used.add(`${o2},${jb}`); }
          if (!isBath(o2, jb - 1) && wallOn(o2, jb - 1, w2) && !(rm.door && rm.door.i === o2 && jb - 1 === 0)) { atWall('wardrobe', o2, jb - 1, w2, 0.55); used.add(`${o2},${jb - 1}`); }
        }
        // an armchair by the window, a standard lamp beside it; a suitcase at the foot of the bed
        const bj = f.deep - 1;
        for (let i = 0; i < f.wide; i++) {
          if (used.has(`${i},${bj}`) || isBath(i, bj) || !wallOn(i, bj, 'back')) continue;
          atWall('armchair', i, bj, 'back', (i < f.wide / 2 ? -1 : 1) * 0.55, (rnd() - 0.5) * 0.5);
          if (rnd() < 0.7) atWall('lamp', i, bj, 'back', (i < f.wide / 2 ? 1 : -1) * 0.2);
          used.add(`${i},${bj}`);
          break;
        }
        // a suitcase or two against a wall somewhere free
        for (let t = 0, got = 0; t < 6 && got < 1 + (rnd() < 0.4 ? 1 : 0); t++) { const i = Math.floor(rnd() * f.wide); const j = Math.floor(rnd() * f.deep); if (used.has(`${i},${j}`) || isBath(i, j)) continue; const w = ['left', 'right', 'back'][Math.floor(rnd() * 3)]; if (!wallOn(i, j, w)) continue; atWall('suitcase', i, j, w, (rnd() < 0.5 ? -1 : 1) * 0.7, rnd() < 0.5 ? 0 : Math.PI); got++; }
      }
      // a suite: the sofa on a free stretch of the back wall, an armchair across from it
      if (f.wide >= 3) {
        const i = Math.floor(f.wide / 2); const bj = f.deep - 1;
        if (!used.has(`${i},${bj}`) && wallOn(i, bj, 'back')) { atWall('sofa', i, bj, 'back'); used.add(`${i},${bj}`); }
        if (f.deep >= 3 && !used.has(`${i},1`) && rnd() < 0.7) P('armchair', (i + 0.5) * C, 1.5 * C - 0.1, 'front', Math.PI);
      }
      // the bathroom: the bath along its back wall, the basin on the corridor wall, the lavatory on its far side
      if (rm.bath) {
        const { i, side } = rm.bath; const far = side > 0 ? 'right' : 'left';
        atWall('bathtub', i, 0, 'back', side * 0.2);
        atWall('basin', i, 0, 'front', -side * 0.3);
        atWall('toilet', i, 0, far, -0.6);
      }
    } else if (rm.kind === 'linen') {
      for (let j = 0; j < f.deep; j++) for (const w of ['left', 'right', 'back']) if (wallOn(0, j, w) && rnd() < 0.75) atWall('shelves', 0, j, w, (rnd() - 0.5) * 0.4);
    } else if (rm.kind === 'staff' || rm.kind === 'kitchen' || rm.kind === 'office') {
      let n = 0;
      for (let j = 0; j < f.deep; j++) {
        for (let i = 0; i < f.wide; i++) {
          for (const w of ['back', 'left', 'right']) {
            if (!wallOn(i, j, w) || rnd() < 0.45) continue;
            const k = rm.kind === 'kitchen' ? 'counter' : rm.kind === 'office' ? (n ? 'shelves' : 'desk') : n % 2 ? 'counter' : 'lockers';
            atWall(k, i, j, w, (rnd() - 0.5) * 0.4); n++;
            break;
          }
        }
      }
      if (rm.kind === 'staff' && f.wide * f.deep >= 2) { const i = f.wide - 1; const j = f.deep - 1; const [x, z] = f.pos((i + 0.5) * C, (j + 0.5) * C); out.push({ k: 'stable', x, z, yaw: BACK[f.dir('front')] }); }
    } else if (rm.kind === 'foyer') {
      for (const i of [0, f.wide - 1]) atWall('palm', i, f.deep - 1, i ? 'right' : 'left', 0);
      if (wallOn(0, 0, 'left')) atWall('bench', 0, 0, 'left', 0.1, 0);
    } else if (rm.kind === 'ballroom') {
      // (the long way round: its along and its depth, as built; the bandstand against the end wall farthest from the foyer)
      const cells = []; for (let r = rm.r0; r < rm.r0 + rm.h; r++) for (let c = rm.c0; c < rm.c0 + rm.w; c++) cells.push([c, r]);
      const edge = (c, r) => c === rm.c0 || r === rm.r0 || c === rm.c0 + rm.w - 1 || r === rm.r0 + rm.h - 1;
      const cx = rm.c0 + (rm.w - 1) / 2; const cz = rm.r0 + (rm.h - 1) / 2;
      for (const [c, r] of cells) {
        if (edge(c, r)) continue;
        if (Math.abs(c - cx) < 0.9 && Math.abs(r - cz) < 0.9) continue; // (the dance floor)
        if ((c + r) % 2) continue;
        const x = M.center(c); const z = M.center(r);
        out.push({ k: 'dtable', x, z, yaw: 0 });
      }
      // the bandstand and the piano: against a wall with nothing in it (a whole cell's worth)
      const walls = [];
      for (const [c, r] of cells) for (let d = 0; d < 4; d++) { const [dx, dz] = DIRS[d]; if (M.wallAt(map, c, r, d) && !(c + dx >= rm.c0 && c + dx < rm.c0 + rm.w && r + dz >= rm.r0 && r + dz < rm.r0 + rm.h)) walls.push([c, r, d]); }
      const pick = walls.filter(([c, r, d]) => { const [dx, dz] = DIRS[(d + 1) % 4]; return walls.some(([c2, r2, d2]) => d2 === d && c2 === c + dx && r2 === r + dz); });
      const pillarAt = ([c, r, d]) => { const [ax, az] = DIRS[(d + 1) % 4]; const vx = c + (ax > 0 || (d === 1 && !az) ? 1 : 0); void vx; const hx = (c + 0.5 + ax * 0.5 + DIRS[d][0] * 0.5); const hz = (r + 0.5 + az * 0.5 + DIRS[d][1] * 0.5); return map.pillar[Math.round(hz) * (map.cols + 1) + Math.round(hx)] === 1; };
      const pick2 = pick.filter((w) => !pillarAt(w));
      if (pick2.length) {
        const [c, r, d] = pick2[Math.floor(rnd() * pick2.length)]; const [dx, dz] = DIRS[d]; const [ax, az] = DIRS[(d + 1) % 4];
        const off = C / 2 - HW - 0.5 - 0.04;
        out.push({ k: 'bandstand', x: M.center(c) + dx * off + ax * C / 2, z: M.center(r) + dz * off + az * C / 2, yaw: BACK[d] });
        const [c3, r3] = [c - ax, r - az];
        if (c3 >= rm.c0 && c3 < rm.c0 + rm.w && r3 >= rm.r0 && r3 < rm.r0 + rm.h && M.wallAt(map, c3, r3, d)) { const off2 = C / 2 - HW - 0.85 - 0.06; out.push({ k: 'piano', x: M.center(c3) + dx * off2, z: M.center(r3) + dz * off2, yaw: BACK[d] + Math.PI }); }
      }
      // palms in its corners
      for (const [c, r] of [[rm.c0, rm.r0], [rm.c0 + rm.w - 1, rm.r0], [rm.c0, rm.r0 + rm.h - 1], [rm.c0 + rm.w - 1, rm.r0 + rm.h - 1]]) {
        const ws = [0, 1, 2, 3].filter((d) => M.wallAt(map, c, r, d)); if (ws.length < 2) continue;
        const x = M.center(c) + (DIRS[ws[0]][0] + DIRS[ws[1]][0]) * 0.75; const z = M.center(r) + (DIRS[ws[0]][1] + DIRS[ws[1]][1]) * 0.75;
        out.push({ k: 'palm', x, z, yaw: 0 });
      }
    }
  }
  // the elevator lobby: a bench along one side, a palm by the loop
  const L = ht.lobby;
  if (L && L.cells.length >= 2) {
    const [c, r] = L.cells[0]; const sd = (L.side + 1) % 4; const [dx, dz] = DIRS[sd];
    out.push({ k: 'palm', x: M.center(c) + dx * 0.75, z: M.center(r) + dz * 0.75, yaw: 0 });
  }
  return out;
}

/** Is a rect where nothing natural should be: a doorway's approach, the lobby, the stairs, the staff passage, a
 *  bathroom? */
function hotelKeepClear(map, rc) {
  const ht = map.ht; if (!ht) return false;
  const c0 = Math.floor(rc[0] / C); const c1 = Math.floor(rc[2] / C); const r0 = Math.floor(rc[1] / C); const r1 = Math.floor(rc[3] / C);
  for (let r = r0; r <= r1; r++) {
    for (let c = c0; c <= c1; c++) {
      if (!inside(map, c, r)) return true;
      const i = r * map.cols + c; const k = ht.kind[i];
      if (k === ht.K.stub || k === ht.K.corr || ht.baths.includes(i)) return true;
    }
  }
  // (a metre and a half in front of every doorway, both sides of it)
  for (const d of ht.doors) {
    const [dx, dz] = DIRS[d.d];
    const mx = M.center(d.c) + dx * C / 2; const mz = M.center(d.r) + dz * C / 2;
    const near = Math.max(rc[0] - mx, 0, mx - rc[2]) < (dx ? 1.4 : 1.3) && Math.max(rc[1] - mz, 0, mz - rc[3]) < (dz ? 1.4 : 1.3);
    if (near) return true;
  }
  return false;
}

export const hotelLayout = {
  build: (map, X) => buildHotel(map, X),
  // (breakers, and the vault's switches: in the rooms, on their walls; not the Beverly Room or its foyer)
  breakerOk(map, c, r) {
    const ht = map.ht; if (!ht) return true;
    const k = ht.roomAt[r * map.cols + c]; if (k < 0) return false;
    const rm = map.rooms[k];
    return rm.kind !== 'ballroom' && rm.kind !== 'foyer';
  },
  // (the elevator: at the end of its lobby; the vault: the hotel safe, the service corridor's dead end; the way out of a
  // one-floor round: the fire exit at the end of the stairs)
  liftOk: (map, c, r) => !map.ht || (c === map.ht.lobby.end[0] && r === map.ht.lobby.end[1]),
  vaultOk: (map, c, r) => !map.ht || map.ht.safes.some(([a, b]) => a === c && b === r),
  exitOk: (map, c, r, d) => !map.ht || (c === map.ht.stairs.end[0] && r === map.ht.stairs.end[1] && d === map.ht.stairs.out),
};

// ------------------------------------------------------------------ decorations
// (a factory: props.js hands it its helpers, K, so this file never imports the browser's modules)

/** An atlas of k × k pictures: uv(i) → [u0, v0, u1, v1]. */
const atlasUv = (k) => (i) => { const c = i % k; const r = Math.floor(i / k) % k; return [c / k, 1 - (r + 1) / k, (c + 1) / k, 1 - r / k]; };
const UV8 = atlasUv(8); const UV4 = atlasUv(4);

/** The rooms' brass number plates (64 on a sheet: floor's digit first). */
function numbersTex(lib, floor) {
  return lib.canvas(`ht-nums-${floor}`, [512, 512], (g, w) => {
    const S = w / 8;
    for (let k = 0; k < 64; k++) {
      const x = (k % 8) * S; const y = Math.floor(k / 8) * S;
      const grd = g.createLinearGradient(x, y, x, y + S); grd.addColorStop(0, '#e2c06a'); grd.addColorStop(0.5, '#a8862f'); grd.addColorStop(1, '#6e5418');
      g.fillStyle = '#2a1607'; g.fillRect(x, y, S, S);
      g.fillStyle = grd; g.beginPath(); g.ellipse(x + S / 2, y + S / 2, S * 0.46, S * 0.34, 0, 0, TAU); g.fill();
      g.strokeStyle = '#4a370e'; g.lineWidth = 3; g.beginPath(); g.ellipse(x + S / 2, y + S / 2, S * 0.4, S * 0.28, 0, 0, TAU); g.stroke();
      g.fillStyle = '#2a1d05'; g.font = 'bold 24px Georgia, serif, "Noto Color Emoji"'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(k === 13 ? `${floor}12½` : `${floor}${String(k + 1).padStart(2, '0')}`, x + S / 2, y + S / 2 + 1);
    }
  });
}

/** Paintings in gilt frames (16: dim landscapes, a lighthouse, a ship, flowers, the hotel itself; muted oils). */
function artTex(lib) {
  return lib.canvas('ht-art', [512, 512], (g, w, h, r) => {
    const S = w / 4;
    for (let k = 0; k < 16; k++) {
      const x = (k % 4) * S; const y = Math.floor(k / 4) * S;
      g.save(); g.beginPath(); g.rect(x, y, S, S); g.clip();
      g.fillStyle = '#7a5a22'; g.fillRect(x, y, S, S); g.fillStyle = '#b8913e'; g.fillRect(x + 4, y + 4, S - 8, S - 8); g.fillStyle = '#5c4216'; g.fillRect(x + 11, y + 11, S - 22, S - 22);
      const ix = x + 14; const iy = y + 14; const iw = S - 28;
      const kind = k % 4;
      const sky = g.createLinearGradient(ix, iy, ix, iy + iw);
      const tones = [['#3a4a5c', '#8a7a5a'], ['#2a2f3d', '#6a5040'], ['#4a5a50', '#a09060'], ['#3d3328', '#7a6248']][Math.floor(k / 4)];
      sky.addColorStop(0, tones[0]); sky.addColorStop(1, tones[1]); g.fillStyle = sky; g.fillRect(ix, iy, iw, iw);
      if (kind === 0) { // hills and a moon
        g.fillStyle = '#e8dcb0'; g.beginPath(); g.arc(ix + iw * (0.25 + r() * 0.5), iy + iw * 0.28, iw * 0.07, 0, TAU); g.fill();
        for (let j = 0; j < 3; j++) { g.fillStyle = ['#2d3a2a', '#24301f', '#1a2316'][j]; g.beginPath(); g.moveTo(ix, iy + iw); for (let t = 0; t <= 8; t++) g.lineTo(ix + (t / 8) * iw, iy + iw * (0.55 + j * 0.12) + Math.sin(t * 1.3 + j * 2 + k) * iw * 0.06); g.lineTo(ix + iw, iy + iw); g.fill(); }
      } else if (kind === 1) { // a lighthouse on the rocks, the sea
        g.fillStyle = '#1e2c38'; g.fillRect(ix, iy + iw * 0.62, iw, iw * 0.38);
        g.fillStyle = '#2a2420'; g.beginPath(); g.moveTo(ix + iw * 0.45, iy + iw); g.lineTo(ix + iw * 0.6, iy + iw * 0.66); g.lineTo(ix + iw * 0.95, iy + iw * 0.7); g.lineTo(ix + iw, iy + iw); g.fill();
        g.fillStyle = '#d8d0c0'; g.fillRect(ix + iw * 0.7, iy + iw * 0.3, iw * 0.08, iw * 0.38); g.fillStyle = '#9a2a20'; g.fillRect(ix + iw * 0.7, iy + iw * 0.44, iw * 0.08, iw * 0.05);
        g.fillStyle = 'rgba(255,230,160,0.35)'; g.beginPath(); g.moveTo(ix + iw * 0.74, iy + iw * 0.32); g.lineTo(ix, iy + iw * 0.18); g.lineTo(ix, iy + iw * 0.3); g.fill();
      } else if (kind === 2) { // flowers in a vase
        g.fillStyle = '#2a2018'; g.fillRect(ix, iy, iw, iw);
        g.fillStyle = '#6a5a3a'; g.fillRect(ix + iw * 0.4, iy + iw * 0.55, iw * 0.2, iw * 0.3);
        for (let j = 0; j < 9; j++) { g.fillStyle = ['#8a2a2a', '#c8a040', '#a05a6a', '#e0d0b0'][j % 4]; g.beginPath(); g.arc(ix + iw * (0.3 + r() * 0.4), iy + iw * (0.25 + r() * 0.3), iw * 0.06, 0, TAU); g.fill(); }
      } else { // the hotel at night, every window lit
        g.fillStyle = '#141820'; g.fillRect(ix, iy, iw, iw);
        g.fillStyle = '#3a2a28'; g.fillRect(ix + iw * 0.2, iy + iw * 0.3, iw * 0.6, iw * 0.7);
        for (let a = 0; a < 5; a++) for (let b = 0; b < 6; b++) { g.fillStyle = r() < 0.7 ? '#e8c070' : '#201810'; g.fillRect(ix + iw * (0.25 + a * 0.11), iy + iw * (0.36 + b * 0.1), iw * 0.05, iw * 0.05); }
      }
      g.fillStyle = 'rgba(40,25,10,0.25)'; g.fillRect(ix, iy, iw, iw); // (old varnish)
      g.restore();
    }
  });
}

/** The signs (gold on black, Deco): 0 THE BEVERLY ROOM · 1 STAFF ONLY · 2 STAIRS · 3 ELEVATORS · 4 HOTEL SAFE · 5 OUT OF ORDER · 6 LINEN · 7 PLEASE DO NOT DISTURB. */
const SIGNS = ['THE BEVERLY ROOM', 'STAFF ONLY', 'STAIRS ▸ FIRE EXIT', 'ELEVATORS', 'HOTEL SAFE', 'OUT OF ORDER', 'LINEN', 'PLEASE DO NOT DISTURB'];
function signsTex(lib) {
  return lib.canvas('ht-signs', [512, 512], (g, w) => {
    const W2 = w / 2; const H = w / 8;
    SIGNS.forEach((t, k) => {
      const x = (k % 2) * W2; const y = Math.floor(k / 2) * H * 2;
      g.fillStyle = '#0d0a07'; g.fillRect(x, y, W2, H * 2);
      g.strokeStyle = '#b8913e'; g.lineWidth = 4; g.strokeRect(x + 6, y + 6, W2 - 12, H * 2 - 12); g.lineWidth = 1.5; g.strokeRect(x + 13, y + 13, W2 - 26, H * 2 - 26);
      g.fillStyle = k === 5 ? '#d8d0c0' : '#d9b45a'; g.font = `bold ${t.length > 14 ? 17 : 24}px Georgia, serif, "Noto Color Emoji"`; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(t, x + W2 / 2, y + H);
    });
  });
}
const SIGN_UV = (k) => [(k % 2) / 2, 1 - (Math.floor(k / 2) + 1) / 4, (k % 2 + 1) / 2, 1 - Math.floor(k / 2) / 4];

function hotelProps(K) {
  const { onFace, faceYaw, plate, sconce, hotelDoor, hotelDoorLeaf, cellLit, glowMaterial } = K;
  return {
    materials(T, lib, U) {
      const tex = (k, o = {}) => { const t = lib.get(k); return cellLit(new T.MeshStandardMaterial({ map: t.map, normalMap: t.normalMap, roughnessMap: t.roughnessMap, roughness: 1, vertexColors: true, ...o }), U); };
      const col = (c, o = {}) => cellLit(new T.MeshStandardMaterial({ color: c, roughness: 0.6, vertexColors: true, ...o }), U);
      const map = (t, o = {}) => cellLit(new T.MeshStandardMaterial({ map: t, roughness: 0.55, ...o }), U);
      return {
        frame: { m: tex('wood') }, door: { m: tex('door') }, wallp: { m: tex('wall'), shadow: true },
        brass: { m: col(0xb08a3a, { roughness: 0.32, metalness: 0.85 }) },
        placard: { m: map(numbersTex(lib, 5), { roughness: 0.3, metalness: 0.6 }) }, // (rebuilt with the floor's digit: walls())
        shade: { m: glowMaterial(T, U, lib.frost(), { gain: 3.0, dim: [0.22, 0.2, 0.17] }) },
        marble: { m: tex('marble', { metalness: 0.02 }), shadow: true },
        void: { m: new T.MeshBasicMaterial({ color: 0x000000 }) },
        edge: { m: col(0x2a140b) },
        rug: { m: tex('rug', { roughness: 0.95, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 }), order: 1 },
        runner: { m: tex('runner', { roughness: 0.95, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 }), order: 1 },
        curtain: { m: tex('curtain', { side: T.DoubleSide }) },
        glass: { m: col(0x0b1018, { roughness: 0.08, metalness: 0.4 }) },
        tile: { m: tex('tile', { roughness: 0.3 }) },
        art: { m: map(artTex(lib), { roughness: 0.7 }) },
        sign: { m: map(signsTex(lib), { roughness: 0.4, metalness: 0.2 }) },
        mirror: { m: col(0x8f9aa0, { roughness: 0.06, metalness: 0.95 }) },
        steel: { m: col(0x8a7a52, { roughness: 0.28, metalness: 0.9 }) },
        iron: { m: col(0x1c1a18, { roughness: 0.5, metalness: 0.7 }) },
        stone: { m: col(0x6a645c, { roughness: 0.85 }) },
        dial: { m: glowMaterial(T, U, null, { color: 0xffb040, gain: 2.6, dim: [0.3, 0.18, 0.06] }) },
        exitg: { m: glowMaterial(T, U, null, { color: 0x30ff70, gain: 2.4, dim: [0.05, 0.25, 0.1] }) },
      };
    },
    fixed(X) {
      const { map, h, B } = X; const ht = map.ht; if (!ht) return;
      // the placards say this floor's numbers (floor 1, 3; a one-floor round: 5)
      const fl = map.floor || 5;
      X.mats.placard.m.map = numbersTex(X.lib, fl); X.mats.placard.m.needsUpdate = true;
      // the runner down the middle of the loop: deep red with a gold border, round and round
      ht.loop.forEach(([c, r], k) => {
        const [c2, r2] = ht.loop[(k + 1) % ht.loop.length];
        const x0 = M.center(c); const z0 = M.center(r); const x1 = M.center(c2); const z1 = M.center(r2);
        const ax = x1 - x0; const az = z1 - z0; const L = Math.hypot(ax, az); const ux = ax / L; const uz = az / L; const hw = 0.55;
        const y = 0.004;
        const p = [[x0 - uz * hw - ux * hw, y, z0 + ux * hw - uz * hw], [x1 - uz * hw + ux * hw, y, z1 + ux * hw + uz * hw], [x1 + uz * hw + ux * hw, y, z1 - ux * hw + uz * hw], [x0 + uz * hw - ux * hw, y, z0 - ux * hw - uz * hw]];
        B.at('runner', (x0 + x1) / 2, (z0 + z1) / 2).quad(p, [0, 1, 0], [[0, 0], [(L + 2 * hw) / 1.1, 0], [(L + 2 * hw) / 1.1, 1], [0, 1]]);
      });
      // a rug in every guest room (in its middle), the Beverly Room's dance floor has none
      for (const rm of map.rooms) {
        if (!GUEST.includes(rm.kind)) continue;
        const f = frame(rm); const [x, z] = f.pos(f.wide * C / 2, (f.deep * C) / 2 + 0.3);
        const along = f.R[0] ? 'x' : 'z'; const a = 1.0 + h(rm.c0, rm.r0) * 0.2; const b = 0.75;
        const hx = along === 'x' ? a : b; const hz = along === 'x' ? b : a; const y = 0.006;
        B.at('rug', x, z).quad([[x - hx, y, z - hz], [x + hx, y, z - hz], [x + hx, y, z + hz], [x - hx, y, z + hz]], [0, 1, 0], [[0, 0], [1, 0], [1, 1], [0, 1]]);
      }
      // the stairs: behind the gate, down and up (outside the map: nobody goes there)
      if (ht.gate) stairwell(X, ht.stairs);
    },
    walls(X) {
      const { map, h, B, T } = X; const ht = map.ht; if (!ht) return;
      const n = map.cols; const P = (vx, vy) => map.pillar[vy * (n + 1) + vx] === 1;
      const living = [];
      // ---- every doorway: a header between its piers (papered), a mahogany architrave both sides, the doors folded back
      // against the wall inside; the room's number over it, on the corridor side
      const ways = [];
      const order = new Map(ht.loop.map(([c, r], k) => [r * n + c, k]));
      for (const d of ht.doors) { const [dx, dz] = DIRS[d.d]; const foyer = map.rooms[d.room].kind === 'foyer'; ways.push({ c: d.c, r: d.r, d: d.d, room: d.room, at: foyer ? -1 : order.get((d.r + dz) * n + d.c + dx) ?? -1, ...(foyer ? { sign: 0 } : {}) }); }
      const numbered = ways.filter((w) => w.at >= 0).sort((a, b) => a.at - b.at);
      numbered.forEach((w, k) => { w.num = k; });
      if (ht.lobby) ways.push({ c: ht.lobby.cells[0][0], r: ht.lobby.cells[0][1], d: (ht.lobby.side + 2) % 4, sign: 3 });
      if (ht.stairs) ways.push({ c: ht.stairs.cells[0][0], r: ht.stairs.cells[0][1], d: (ht.stairs.side + 2) % 4, sign: 2 });
      if (ht.staff) ways.push({ c: ht.staff.cells[0][0], r: ht.staff.cells[0][1], d: ht.staff.side, sign: 1 });
      if (ht.service) { const k = ht.corr.findIndex(([a, b]) => a === ht.service[0] && b === ht.service[1]); void k; }
      for (const w of ways) {
        const [dx, dz] = DIRS[w.d]; const mx = M.center(w.c) + dx * C / 2; const mz = M.center(w.r) + dz * C / 2;
        const ax = -dz; const az = dx; // (along the doorway)
        const vx0 = Math.round(mx / C - ax * 0.5); const vz0 = Math.round(mz / C - az * 0.5); const vx1 = Math.round(mx / C + ax * 0.5); const vz1 = Math.round(mz / C + az * 0.5);
        if (!P(vx0, vz0) || !P(vx1, vz1) || M.wallAt(map, w.c, w.r, w.d)) continue; // (a pier blown away, or walled up)
        const yaw = Math.atan2(ax, az) + Math.PI / 2; // (a box's x along the doorway)
        const half = C / 2 - M.PILLAR / 2; const ceil = M.CEIL;
        B.at('wallp', mx, mz).box(mx, (2.32 + ceil) / 2, mz, half * 2, ceil - 2.32, M.PILLAR, { yaw, m: 2, skip: ['top'] });
        for (const sg of [-1, 1]) {
          // (each face: the room's or stub's side is toward −d, the corridor's toward +d)
          const fx = mx + dx * sg * (M.PILLAR / 2 + 0.012); const fz = mz + dz * sg * (M.PILLAR / 2 + 0.012);
          for (const e of [-1, 1]) B.at('frame', fx, fz).box(fx + ax * e * (half + 0.05), 1.18, fz + az * e * (half + 0.05), 0.11, 2.36, 0.03, { yaw, m: 0.6 });
          B.at('frame', fx, fz).box(fx, 2.37, fz, half * 2 + 0.22, 0.11, 0.035, { yaw, m: 0.6 });
        }
        if (w.num != null) {
          // the number, on the corridor side over the doorway; the doors inside, folded back
          const px = mx + dx * (M.PILLAR / 2 + 0.03); const pz = mz + dz * (M.PILLAR / 2 + 0.03);
          const uv = UV8(w.num % 64);
          const q = B.at('placard', px, pz); const a0 = [px - ax * 0.17, 2.52, pz - az * 0.17]; const a1 = [px + ax * 0.17, 2.52, pz + az * 0.17];
          const flip = (ax + az) * (dx - dz) > 0; void flip;
          const corners = [a0, a1, [a1[0], 2.78, a1[2]], [a0[0], 2.78, a0[2]]];
          q.quad(corners, [dx, 0, dz], dx + dz > 0 ? (ax + az > 0 ? [[uv[0], uv[1]], [uv[2], uv[1]], [uv[2], uv[3]], [uv[0], uv[3]]] : [[uv[2], uv[1]], [uv[0], uv[1]], [uv[0], uv[3]], [uv[2], uv[3]]]) : (ax + az > 0 ? [[uv[2], uv[1]], [uv[0], uv[1]], [uv[0], uv[3]], [uv[2], uv[3]]] : [[uv[0], uv[1]], [uv[2], uv[1]], [uv[2], uv[3]], [uv[0], uv[3]]]));
          for (const e of [-1, 1]) {
            const hx = mx + ax * e * half - dx * (M.PILLAR / 2); const hz = mz + az * e * half - dz * (M.PILLAR / 2); // (the hinge: the pier's inside corner)
            const side = e > 0 ? (DIRS.findIndex(([a, b]) => a === ax && b === az)) : (DIRS.findIndex(([a, b]) => a === -ax && b === -az));
            const wallSide = M.wallAt(map, w.c, w.r, side);
            const W2 = half - 0.03; let p;
            if (wallSide) { // (90°: against the side wall)
              const ox = hx - dx * 0.02 + ax * e * 0.035; const oz = hz - dz * 0.02 + az * e * 0.035;
              p = [[ox, 0, oz], [ox - dx * W2, 0, oz - dz * W2], [ox - dx * W2, 2.28, oz - dz * W2], [ox, 2.28, oz]];
            } else { // (180°: flat back against the wall it's in, inside)
              const ox = hx + ax * e * 0.02 - dx * 0.03; const oz = hz + az * e * 0.02 - dz * 0.03;
              p = [[ox, 0, oz], [ox + ax * e * W2, 0, oz + az * e * W2], [ox + ax * e * W2, 2.28, oz + az * e * W2], [ox, 2.28, oz]];
            }
            const bt = B.at('door', hx, hz);
            const nrm = wallSide ? [ax * -e, 0, az * -e] : [-dx, 0, -dz];
            bt.quad(p, nrm, [[0, 0], [1, 0], [1, 1], [0, 1]]); bt.quad(p.slice().reverse(), nrm.map((v) => -v), [[0, 0], [1, 0], [1, 1], [0, 1]]);
          }
        } else if (w.sign != null) {
          const px = mx + dx * (M.PILLAR / 2 + 0.03); const pz = mz + dz * (M.PILLAR / 2 + 0.03); const uv = SIGN_UV(w.sign);
          const a0 = [px - ax * 0.62, 2.48, pz - az * 0.62]; const a1 = [px + ax * 0.62, 2.48, pz + az * 0.62];
          const rev = (ax + az) * (dx + dz) < 0;
          B.at('sign', px, pz).quad([a0, a1, [a1[0], 2.8, a1[2]], [a0[0], 2.8, a0[2]]], [dx, 0, dz], rev ? [[uv[2], uv[1]], [uv[0], uv[1]], [uv[0], uv[3]], [uv[2], uv[3]]] : [[uv[0], uv[1]], [uv[2], uv[1]], [uv[2], uv[3]], [uv[0], uv[3]]]);
        }
      }
      // ---- along the walls
      const kindOf = (c, r) => (M.inside(map, c, r) ? ht.kind[r * n + c] : 0);
      const roomOf = (c, r) => { const k = ht.roomAt[r * n + c]; return k >= 0 ? map.rooms[k] : null; };
      for (const run of X.runs) {
        const len = run.s1 - run.s0;
        const [c0, r0] = run.cells[0]; const kd = kindOf(c0, r0); const rm = roomOf(c0, r0);
        const yawR = faceYaw(run);
        // a dado rail and a picture rail (mahogany, gilt), everywhere but the bathrooms and the back of the house
        const bath = ht.baths.includes(r0 * n + c0);
        const plain = kd === ht.K.corr || (rm && ['staff', 'kitchen', 'office', 'linen'].includes(rm.kind));
        if (!bath && !plain && len > 0.4) {
          const mid = (run.s0 + run.s1) / 2;
          const p1 = onFace(run, mid, 0.92, 0.012); B.at('frame', p1[0], p1[2]).box(p1[0], p1[1], p1[2], len, 0.05, 0.025, { yaw: yawR + Math.PI / 2 * 0, m: 0.6 });
          const p2 = onFace(run, mid, 2.46, 0.01); B.at('brass', p2[0], p2[2]).box(p2[0], p2[1], p2[2], len, 0.025, 0.018, { yaw: yawR });
        }
        // the bathrooms: tiled to shoulder height, a mirror over the basin
        if (bath) {
          for (let s = run.s0; s < run.s1 - 0.05; s += 1.2) { const e = Math.min(run.s1, s + 1.2); plate(B, 'tile', run, (s + e) / 2, 0.68, e - s, 1.36, 0.01); }
          if (rm && rm.bath && run.n[0] === -DIRS[rm.front][0] && run.n[1] === -DIRS[rm.front][1]) { const s = (run.s0 + run.s1) / 2 - rm.bath.side * 0.3 * (run.along === 'x' ? Math.sign(frame(rm).R[0] || 1) : Math.sign(frame(rm).R[1] || 1)); plate(B, 'mirror', run, s, 1.62, 0.55, 0.7, 0.014); }
          continue;
        }
        // the loop: brass wall lamps in pairs where it's lit, a painting now and then, doors with nothing behind them
        if (kd === ht.K.loop) {
          for (const [c, r] of run.cells) {
            const cid = r * n + c; const al = run.along === 'x' ? c : r;
            const a = Math.max(run.s0, al * C); const b = Math.min(run.s1, (al + 1) * C);
            if (b - a < 0.5) continue;
            const midS = (a + b) / 2;
            let door = null;
            if (b - a >= 1.5 && h(cid, run.id % 101, 1) < 0.34) door = clamp(midS + (h(cid, 2) - 0.5) * 0.3, a + 0.6, b - 0.6);
            if (door != null) {
              const live = h(cid, run.id % 107, 3) < 0.28 && living.length < 8;
              hotelDoor(B, run, door, UV8(Math.floor(h(cid, 4) * 64)), live);
              if (live) living.push({ run, s: door });
            } else if (b - a >= 1.0 && h(cid, run.id % 89, 5) < 0.4) { plate(B, 'art', run, midS, 1.62, 0.7, 0.7, 0.03, UV4(Math.floor(h(cid, 6) * 16))); }
            if (map.light[cid] > 0.3) {
              const spots = door != null ? [door - 0.78, door + 0.78] : [midS - 0.62, midS + 0.62];
              for (const s of spots) if (s > a + 0.18 && s < b - 0.18) sconce(B, run, s, 1.92);
            }
          }
          continue;
        }
        // the elevator lobby: closed lift doors down both sides (brass, a dial over each), the call buttons
        if (kd === ht.K.stub && ht.lobby && ht.lobby.cells.some(([a, b]) => a === c0 && b === r0)) {
          for (const [c, r] of run.cells) {
            const al = run.along === 'x' ? c : r; const a = Math.max(run.s0, al * C); const b = Math.min(run.s1, (al + 1) * C);
            if (b - a < 1.4) continue;
            const s = (a + b) / 2; const end = map.lift ? false : c === ht.lobby.end[0] && r === ht.lobby.end[1];
            liftDoors(B, run, s, h(c, r, 7));
            if (end || (!map.lift && h(c, r, 9) < 0.3)) plate(B, 'sign', run, s, 1.5, 0.62, 0.16, 0.05, SIGN_UV(5));
          }
          continue;
        }
        // the stairs' short hall: the green running man over the gate's end
        if (kd === ht.K.stub) continue;
        // guest rooms: the window and its curtains on the back wall, a painting on a side wall, a lamp each side of the bed
        if (rm && GUEST.includes(rm.kind)) {
          const f = frame(rm); const back = f.dir('back');
          const isBack = run.n[0] === -DIRS[back][0] && run.n[1] === -DIRS[back][1];
          if (isBack && len >= 1.4) { for (const [c, r] of run.cells) { const al = run.along === 'x' ? c : r; const a = Math.max(run.s0, al * C); const b = Math.min(run.s1, (al + 1) * C); if (b - a >= 1.4) windowAt(B, run, (a + b) / 2, h(c, r, 11)); } } else if (len >= 1.2 && h(run.id, 13) < 0.55) plate(B, 'art', run, (run.s0 + run.s1) / 2 + (h(run.id, 14) - 0.5) * 0.4, 1.68, 0.62, 0.5, 0.03, UV4(Math.floor(h(run.id, 15) * 16)));
          continue;
        }
        // the Beverly Room: tall gilt-framed mirrors between the pilasters, sconces
        if (kd === ht.K.hall) {
          for (const [c, r] of run.cells) {
            const al = run.along === 'x' ? c : r; const a = Math.max(run.s0, al * C); const b = Math.min(run.s1, (al + 1) * C);
            if (b - a < 1.2) continue;
            const s = (a + b) / 2; plate(B, 'mirror', run, s, 1.5, 0.9, 1.8, 0.03);
            for (const e of [-1, 1]) { const p = onFace(run, s + e * 0.49, 1.5, 0.02); B.at('brass', p[0], p[2]).box(p[0], p[1], p[2], 0.06, 1.9, 0.03, { yaw: yawR }); }
            for (const e of [-1, 1]) { const p = onFace(run, s, 1.5 + e * 0.93, 0.02); B.at('brass', p[0], p[2]).box(p[0], p[1], p[2], 1.04, 0.06, 0.03, { yaw: yawR }); }
            sconce(B, run, s - 0.85, 2.05); sconce(B, run, s + 0.85, 2.05);
          }
          continue;
        }
        // the back of the house: a noticeboard, pipes along the corridor's ceiling
        if (kd === ht.K.corr && len > 1) {
          const p = onFace(run, (run.s0 + run.s1) / 2, 2.78, 0.09);
          const a = onFace(run, run.s0, 2.78, 0.09); const b = onFace(run, run.s1, 2.78, 0.09);
          B.at('steel', p[0], p[2]).cyl(a, b, 0.045, { col: [0.55, 0.55, 0.52], segs: 8 });
        }
      }
      // ---- the Beverly Room's pilasters: marble, a gilt capital and base
      for (let vy = 0; vy <= map.rows; vy++) {
        for (let vx = 0; vx <= n; vx++) {
          if (!P(vx, vy)) continue;
          const hallNear = [[vx - 1, vy - 1], [vx, vy - 1], [vx - 1, vy], [vx, vy]].some(([c, r]) => kindOf(c, r) === ht.K.hall);
          if (!hallNear) continue;
          const x = vx * C; const z = vy * C; const bt = B.at('marble', x, z);
          bt.box(x, 1.5, z, 0.7, 2.6, 0.7, { m: 1 }); bt.box(x, 0.1, z, 0.78, 0.2, 0.78, { m: 1 }); bt.box(x, 2.88, z, 0.8, 0.24, 0.8, { m: 1 });
          B.at('brass', x, z).box(x, 2.72, z, 0.74, 0.06, 0.74); B.at('brass', x, z).box(x, 0.23, z, 0.74, 0.04, 0.74);
        }
      }
      // ---- the doors that open on their own: their own meshes, black behind them (levelfx.js swings them)
      for (const d of living) X.anim.push({ kind: 'door', ...hotelDoorLeaf(T, X.mats, d.run, d.s, X.dynGroup), s: d.s, seed: Math.floor(d.s * 100) + d.run.id * 7 });
    },
  };
}

/** A pair of brass lift doors, shut, on a wall (s along it): the frame, the doors' seam, a floor dial over them, the
 *  call buttons. */
function liftDoors(B, run, s, k) {
  const yaw = Math.atan2(run.n[0], run.n[1]);
  const fp = onFaceH(run, s, 1.1, 0.02); B.at('steel', fp[0], fp[2]).box(fp[0], fp[1], fp[2], 1.16, 2.2, 0.03, { yaw });
  const sp = onFaceH(run, s, 1.1, 0.037); B.at('iron', sp[0], sp[2]).box(sp[0], sp[1], sp[2], 0.012, 2.18, 0.004, { yaw });
  for (const e of [-1, 1]) { const jp = onFaceH(run, s + e * 0.64, 1.15, 0.04); B.at('frame', jp[0], jp[2]).box(jp[0], jp[1], jp[2], 0.12, 2.3, 0.06, { yaw }); }
  const hp = onFaceH(run, s, 2.33, 0.04); B.at('frame', hp[0], hp[2]).box(hp[0], hp[1], hp[2], 1.4, 0.12, 0.06, { yaw });
  // the dial: a half moon of numbers, its needle stuck somewhere
  const dp = onFaceH(run, s, 2.62, 0.03); B.at('brass', dp[0], dp[2]).box(dp[0], dp[1], dp[2], 0.5, 0.26, 0.03, { yaw });
  const gp = onFaceH(run, s, 2.6, 0.047); B.at('dial', gp[0], gp[2]).box(gp[0], gp[1], gp[2], 0.42, 0.16, 0.004, { yaw });
  const a = (k - 0.5) * 2.4; const n0 = onFaceH(run, s, 2.53, 0.052); const n1 = onFaceH(run, s + Math.sin(a) * 0.14, 2.53 + Math.cos(a) * 0.14, 0.052);
  B.at('iron', n0[0], n0[2]).cyl(n0, n1, 0.006, { segs: 4 });
  const bp = onFaceH(run, s + 0.88, 1.15, 0.03); B.at('brass', bp[0], bp[2]).box(bp[0], bp[1], bp[2], 0.1, 0.22, 0.02, { yaw });
  for (const e of [-1, 1]) { const b = onFaceH(run, s + 0.88, 1.15 + e * 0.05, 0.045); B.at('dial', b[0], b[2]).cyl([b[0], b[1], b[2]], onFaceH(run, s + 0.88, 1.15 + e * 0.05, 0.06), 0.022, { segs: 8, caps: true }); }
}
const onFaceH = (run, s, y, d) => (run.along === 'x' ? [s, y, run.line + run.n[1] * d] : [run.line + run.n[0] * d, y, s]);

/** A tall window (it shows nothing but black) with heavy curtains drawn back, a pelmet, a tasselled tie each side. */
function windowAt(B, run, s, k) {
  const yaw = Math.atan2(run.n[0], run.n[1]);
  const g = onFaceH(run, s, 1.55, 0.008); B.at('glass', g[0], g[2]).box(g[0], g[1], g[2], 1.0, 1.6, 0.01, { yaw });
  for (const e of [-1, 1]) { const p = onFaceH(run, s + e * 0.53, 1.55, 0.03); B.at('frame', p[0], p[2]).box(p[0], p[1], p[2], 0.07, 1.72, 0.05, { yaw }); }
  for (const y of [0.72, 2.38, 1.55]) { const p = onFaceH(run, s, y, 0.03); B.at('frame', p[0], p[2]).box(p[0], p[1], p[2], 1.12, y === 1.55 ? 0.04 : 0.07, 0.05, { yaw }); }
  const p = onFaceH(run, s, 1.55, 0.04); B.at('frame', p[0], p[2]).box(p[0], p[1], p[2], 0.04, 1.6, 0.03, { yaw });
  // the curtains: a gathered fold each side, floor to pelmet
  const open = 0.42 + k * 0.12;
  for (const e of [-1, 1]) {
    const c = onFaceH(run, s + e * (0.5 + 0.2 - open * 0.25), 1.28, 0.1);
    B.at('curtain', c[0], c[2]).box(c[0], c[1], c[2], 0.4 + open * 0.2, 2.5, 0.14, { yaw, m: 1.2 });
    const t = onFaceH(run, s + e * (0.48 - open * 0.25 + 0.2), 1.05, 0.18); B.at('brass', t[0], t[2]).cyl([t[0], 1.05, t[2]], [t[0], 0.9, t[2]], 0.025, { segs: 6 });
  }
  const pel = onFaceH(run, s, 2.6, 0.12); B.at('curtain', pel[0], pel[2]).box(pel[0], pel[1], pel[2], 1.9, 0.3, 0.2, { yaw, m: 1.2 });
}

/** The stairwell beyond the gate at the end of the stairs' hall: a landing, a flight down and a flight up into the dark,
 *  the banister, an emergency lamp, the iron gate itself (padlocked), FIRE EXIT in green over it. */
function stairwell(X, st) {
  const { B } = X;
  const [c, r] = st.end; const d = st.out; const [dx, dz] = DIRS[d]; const ax = -dz; const az = dx;
  const ex = M.center(c) + dx * C / 2; const ez = M.center(r) + dz * C / 2; // (the gate's line)
  const P = (along, out, y) => [ex + ax * along + dx * out, y, ez + az * along + dz * out];
  const yaw = Math.atan2(ax, az) + Math.PI / 2;
  // the gate: bars, two rails, a padlock
  for (let a = -1.0; a <= 1.001; a += 0.12) { const p = P(a, 0, 1.4); B.at('iron', p[0], p[2]).box(p[0], p[1], p[2], 0.022, 2.8, 0.022, { yaw }); }
  for (const y of [0.15, 1.2, 2.55]) { const p = P(0, 0, y); B.at('iron', p[0], p[2]).box(p[0], p[1], p[2], 2.3, 0.05, 0.04, { yaw }); }
  { const p = P(0.1, -0.04, 1.15); B.at('brass', p[0], p[2]).box(p[0], p[1], p[2], 0.08, 0.1, 0.05, { yaw }); }
  for (const e of [-1, 1]) { const p = P(e * 1.13, 0, 1.5); B.at('wallp', p[0], p[2]).box(p[0], p[1], p[2], 0.24, 3.0, 0.24, { yaw }); }
  { const p = P(0, -0.06, 2.75); const a0 = P(-0.32, -0.065, 2.62); const a1 = P(0.32, -0.065, 2.62); const uv = SIGN_UV(2); B.at('sign', p[0], p[2]).quad([a0, a1, [a1[0], 2.88, a1[2]], [a0[0], 2.88, a0[2]]], [-dx, 0, -dz], [[uv[0], uv[1]], [uv[2], uv[1]], [uv[2], uv[3]], [uv[0], uv[3]]]); }
  // the stairwell: a landing 1.5 m deep, walls, a flight down to the left, a flight up to the right
  const land = 1.5; const wide = 2.4;
  const floor = (a0, a1, o0, o1, y, mat) => { const p = [P(a0, o0, y), P(a1, o0, y), P(a1, o1, y), P(a0, o1, y)]; B.at(mat, p[0][0], p[0][2]).quad(p, [0, 1, 0], [[0, 0], [1, 0], [1, 1], [0, 1]]); };
  floor(-wide, wide, 0.12, land, 0, 'stone');
  for (const [a0, a1, o0, o1] of [[-wide, wide, land + 2.6, land + 2.6], [-wide, -wide, 0.12, land + 2.6], [wide, wide, 0.12, land + 2.6]]) {
    const p = [P(a0, o0, 0 - 3), P(a1, o1, 0 - 3), P(a1, o1, 6), P(a0, o0, 6)]; const nn = a0 === a1 ? [ax * -Math.sign(a0), 0, az * -Math.sign(a0)] : [-dx, 0, -dz];
    B.at('wallp', p[0][0], p[0][2]).quad(p, nn, [[0, 0], [2, 0], [2, 3], [0, 3]]);
  }
  for (let k = 0; k < 14; k++) { // down: each step 0.18 lower, 0.28 further
    const y = -0.18 * (k + 1); const o = land + k * 0.28; const p = P(-1.2, o + 0.14, y + 0.09);
    B.at('stone', p[0], p[2]).box(p[0], p[1] - 0.09 * 0 - 0.5, p[2], 1.1, 1.0 + 0.18, 0.28, { yaw });
  }
  for (let k = 0; k < 14; k++) { // up
    const y = 0.18 * (k + 1); const o = land + k * 0.28; const p = P(1.2, o + 0.14, y / 2);
    B.at('stone', p[0], p[2]).box(p[0], p[1], p[2], 1.1, y, 0.28, { yaw });
  }
  // the banister up the middle, and the emergency lamp
  const b0 = P(0, land, 0.95); const b1 = P(0, land + 3.9, 0.95 + 14 * 0.18 * 0.5);
  B.at('frame', b0[0], b0[2]).cyl(b0, b1, 0.035, { segs: 8 });
  for (let k = 0; k <= 6; k++) { const t = k / 6; const p = [b0[0] + (b1[0] - b0[0]) * t, 0, b0[2] + (b1[2] - b0[2]) * t]; B.at('iron', p[0], p[2]).cyl([p[0], b0[1] + (b1[1] - b0[1]) * t, p[2]], [p[0], -0.4, p[2]], 0.012, { segs: 5 }); }
  { const p = P(0, land + 2.55, 2.4); B.at('exitg', p[0], p[2]).box(p[0], p[1], p[2], 0.42, 0.16, 0.04, { yaw }); }
  void X;
}

// ------------------------------------------------------------------ the effects
/**
 * What moves in the hotel (the server's clock, so everyone sees the same): the Beverly Room's chandelier swaying (and,
 * every so often, swinging harder, its drops tinkling), the room-service trolley rolling slowly round the loop on its
 * own (nobody pushing it; harmless: it goes through you), squeaking and rattling its crockery. The doors that open on
 * their own and the lamps' flicker are the level's own (levelfx.js, the light field).
 */
function hotelFx(F) {
  const { T, map, U, lib, root } = F; const ht = map.ht; if (!ht) return { update() {}, dispose() {} };
  const made = [];
  const add = (o) => { root.add(o); made.push(o); return o; };
  const A = () => (F.audio && F.audio.ctx ? F.audio : null);
  const metal = (c, o = {}) => F.cellLit(new T.MeshStandardMaterial({ color: c, roughness: 0.3, metalness: 0.85, ...o }), U);
  // ---- the chandelier: three tiers of brass rings and arms, candle bulbs, a cascade of crystal drops
  const ball = ht.ball; let ch = null;
  if (ball) {
    const g = new T.Group();
    const brass = metal(0xb48a3a); const bulb = F.glowMaterial(T, U, lib.frost(), { gain: 4.6, dim: [0.32, 0.28, 0.22] });
    const glass = F.cellLit(new T.MeshStandardMaterial({ color: 0xe8eef2, roughness: 0.05, metalness: 0.2, transparent: true, opacity: 0.75 }), U);
    const rod = new T.Mesh(new T.CylinderGeometry(0.02, 0.02, 0.5, 6), brass); rod.position.y = -0.25; g.add(rod);
    const boss = new T.Mesh(new T.CylinderGeometry(0.06, 0.14, 0.22, 14), brass); boss.position.y = -0.6; g.add(boss);
    const drops = []; const bulbs = [];
    for (const [R, y, nArms] of [[0.95, -0.72, 14], [0.66, -0.58, 10], [0.38, -0.46, 7]]) {
      const ring = new T.Mesh(new T.TorusGeometry(R, 0.018, 6, 40), brass); ring.rotation.x = Math.PI / 2; ring.position.y = y; g.add(ring);
      for (let k = 0; k < nArms; k++) {
        const a = (k / nArms) * TAU; const x = Math.cos(a) * R; const z = Math.sin(a) * R;
        bulbs.push([x, y + 0.11, z]);
        for (let j = 0; j < 3; j++) drops.push([Math.cos(a + 0.12 * (j - 1)) * (R + 0.05), y - 0.08 - j * 0.07, Math.sin(a + 0.12 * (j - 1)) * (R + 0.05)]);
      }
    }
    for (let k = 0; k < 24; k++) { const a = (k / 24) * TAU; drops.push([Math.cos(a) * 0.12, -0.9 - (k % 4) * 0.08, Math.sin(a) * 0.12]); }
    const bg = new T.CylinderGeometry(0.016, 0.016, 0.1, 8); const bm = new T.InstancedMesh(bg, bulb, bulbs.length);
    const dg = new T.OctahedronGeometry(0.03); dg.scale(1, 1.8, 1); const dm = new T.InstancedMesh(dg, glass, drops.length);
    const m4 = new T.Matrix4();
    bulbs.forEach((p, i) => { m4.makeTranslation(p[0], p[1], p[2]); bm.setMatrixAt(i, m4); });
    drops.forEach((p, i) => { m4.makeTranslation(p[0], p[1], p[2]); dm.setMatrixAt(i, m4); });
    g.add(bm, dm);
    g.position.set((ball.c0 + ball.w / 2) * C, M.CEIL, (ball.r0 + ball.h / 2) * C);
    ch = add(g);
  }
  // ---- the trolley: round the loop, slowly, now and then stopping; it squeaks and its cups rattle
  const loop = ht.loop.map(([c, r]) => [M.center(c), M.center(r)]);
  const segs = loop.map((p, k) => { const q = loop[(k + 1) % loop.length]; return Math.hypot(q[0] - p[0], q[1] - p[1]); });
  const total = segs.reduce((a, b) => a + b, 0);
  const tg = new T.Group();
  {
    const cloth = F.cellLit(new T.MeshStandardMaterial({ color: 0xe8e4d8, roughness: 0.8 }), U); const steel = metal(0xc8c8cc); const gold = metal(0xb48a3a);
    const top = new T.Mesh(new T.BoxGeometry(0.86, 0.04, 0.5), cloth); top.position.y = 0.76; tg.add(top);
    const skirt = new T.Mesh(new T.BoxGeometry(0.88, 0.3, 0.52), cloth); skirt.position.y = 0.6; tg.add(skirt);
    const shelf = new T.Mesh(new T.BoxGeometry(0.8, 0.02, 0.46), steel); shelf.position.y = 0.2; tg.add(shelf);
    for (const [x, z] of [[-0.38, -0.2], [0.38, -0.2], [-0.38, 0.2], [0.38, 0.2]]) { const leg = new T.Mesh(new T.CylinderGeometry(0.012, 0.012, 0.72, 6), steel); leg.position.set(x, 0.42, z); tg.add(leg); const wh = new T.Mesh(new T.CylinderGeometry(0.04, 0.04, 0.025, 10), steel); wh.rotation.z = Math.PI / 2; wh.position.set(x, 0.04, z); tg.add(wh); }
    const cloche = new T.Mesh(new T.SphereGeometry(0.16, 16, 8, 0, TAU, 0, Math.PI / 2), steel); cloche.position.set(-0.15, 0.78, 0); tg.add(cloche);
    const knob = new T.Mesh(new T.SphereGeometry(0.02, 8, 6), gold); knob.position.set(-0.15, 0.95, 0); tg.add(knob);
    const pot = new T.Mesh(new T.CylinderGeometry(0.05, 0.065, 0.13, 12), F.cellLit(new T.MeshStandardMaterial({ color: 0xf0eee8, roughness: 0.3 }), U)); pot.position.set(0.24, 0.84, 0.06); tg.add(pot);
    const rose = new T.Mesh(new T.SphereGeometry(0.035, 8, 6), F.cellLit(new T.MeshStandardMaterial({ color: 0x9a1a22, roughness: 0.6 }), U)); rose.position.set(0.24, 0.8, -0.14); tg.add(rose);
    // (Fun mode: balloons tied to it, and a cake under the cloche: shown only then)
    const fun = new T.Group();
    [0xff6fae, 0x7fd0ff, 0xffe066].forEach((cc, k) => { const b = new T.Mesh(new T.SphereGeometry(0.13, 12, 10), F.cellLit(new T.MeshStandardMaterial({ color: cc, roughness: 0.25 }), U)); b.position.set(-0.3 + k * 0.25, 1.65 + (k % 2) * 0.12, 0.05); fun.add(b); const s = new T.Mesh(new T.CylinderGeometry(0.003, 0.003, 0.9, 3), steel); s.position.set(-0.3 + k * 0.25, 1.15, 0.05); fun.add(s); });
    fun.visible = false; tg.add(fun); tg.userData.fun = fun;
  }
  add(tg);
  let lastS = 0; let squeakAt = 0; let rattleAt = 0; let swingAt = 0; let tinkled = 0;
  const trolleyAt = (now) => {
    // (0.42 m/s, stopping for 6 s every 40 s or so; the same for everyone)
    const t = now / 1000; const P2 = 46; const cyc = Math.floor(t / P2); const ph = t - cyc * P2;
    const moving = Math.min(ph, P2 - 6);
    return ((cyc * (P2 - 6) + moving) * 0.42 + (map.seed % 97)) % total;
  };
  return {
    update(dt, now) {
      const fun = F.fun(); const cam = F.camera();
      // the chandelier
      if (ch) {
        const t = now / 1000; const big = Math.max(0, Math.sin(t * 0.05 + map.seed)) ** 24; // (now and then a long, slow swing)
        const amp = 0.012 + big * 0.06;
        ch.rotation.x = Math.sin(t * 0.47 + 1) * amp; ch.rotation.z = Math.sin(t * 0.61) * amp * 0.8; ch.rotation.y = Math.sin(t * 0.05) * 0.2;
        const a = A();
        if (a && big > 0.4 && now - tinkled > 3500 && cam && Math.hypot(cam.position.x - ch.position.x, cam.position.z - ch.position.z) < 18) {
          tinkled = now; const pos = [ch.position.x, 2.4, ch.position.z];
          for (let k = 0; k < 7; k++) a.tone({ type: 'sine', freq: 2600 + Math.random() * 2400, gain: fun ? 0.02 : 0.012, dur: 0.5, delay: k * 0.09 + Math.random() * 0.05, pos, ref: 4 });
          if (!fun) a.creak(pos, 0.5, 1.6);
        }
        void swingAt;
      }
      // the trolley
      const s = trolleyAt(now);
      let k = 0; let acc = 0; while (k < segs.length - 1 && acc + segs[k] < s) { acc += segs[k]; k++; }
      const p = loop[k]; const q = loop[(k + 1) % loop.length]; const u = segs[k] ? (s - acc) / segs[k] : 0;
      const x = p[0] + (q[0] - p[0]) * u; const z = p[1] + (q[1] - p[1]) * u;
      const ang = Math.atan2(q[0] - p[0], q[1] - p[1]) + Math.PI / 2;
      // (it keeps to the right of the runner, and turns smoothly into the corners)
      tg.position.set(x + Math.cos(ang) * 0.35 * 0, 0, z);
      tg.rotation.y += (((ang - tg.rotation.y + Math.PI * 3) % TAU) - Math.PI) * Math.min(1, dt * 3);
      tg.userData.fun.visible = fun;
      const moving = Math.abs(s - lastS) > 1e-4; lastS = s;
      const a = A();
      if (a && moving && cam) {
        const d = Math.hypot(cam.position.x - x, cam.position.z - z);
        const pos = [x, 0.8, z];
        if (d < 16 && now > squeakAt) { squeakAt = now + 1400 + Math.random() * 2600; if (fun) a.tone({ type: 'triangle', freq: 880 + Math.random() * 300, gain: 0.02, dur: 0.18, pos, ref: 3 }); else a.tone({ type: 'sawtooth', freq: 1700 + Math.random() * 500, toFreq: 1300, gain: 0.012, dur: 0.22, vib: 40, vibRate: 30, pos, ref: 3, muffle: F.muffle(pos) }); }
        if (d < 12 && now > rattleAt) { rattleAt = now + 900 + Math.random() * 1800; for (let j = 0; j < 3; j++) a.tone({ type: 'sine', freq: 3200 + Math.random() * 1500, gain: 0.008, dur: 0.06, delay: j * 0.05, pos, ref: 2.5, muffle: F.muffle(pos) }); }
      }
    },
    dispose() { for (const o of made) { root.remove(o); o.traverse((m) => { if (m.geometry) m.geometry.dispose(); }); } },
  };
}

// ------------------------------------------------------------------ the map
export default {
  id: 'level5',
  info: {
    id: 'level5', num: '5', name: 'Terror Hotel', icon: '🏨', color: '#c4483e',
    text: 'A grand 1930s hotel with one long red-and-gold hallway that runs round in a loop for ever. Numbered rooms open off both sides of it, every one made up for a guest who never came. Off the loop are the Beverly Room under its chandelier, the elevators and the stairs. Brass lamps glow with dark between them, a room-service trolley rolls by with nobody pushing it, doors open on their own, and a band is playing somewhere.',
    him: 'One hallway round and round, and rooms off it on both sides: they can run the loop for ever, but every room is a dead end. Thick carpet, dark between the lamps, and the band covers the rest.',
    lore: 'The elevator doors opened on a hotel. Red wallpaper and gold, a carpet runner down the middle, and a hallway that curves away round a corner and comes back to where you started. Every room is made up: the bed turned down, a suitcase by the wardrobe, the curtains open on nothing but black. A trolley rolls past with tea for nobody. Somewhere a band plays to an empty ballroom. Doors open on their own. Someone tall has just checked in.',
    loreHim: 'The hotel. One hallway that never ends, and rooms off it with only one way out. They\'ll run the loop. Let them. Wait by a door, or come round the other way.',
    announce: '🏨 Level 5. The Terror Hotel: one hallway round and round, rooms on both sides, and the band never stops.',
    // (tuned for the loop: rooms are dead ends, so he's slower and hears less here than the old maze needed)
    rules: { squeeze: 0.7, hear: 0.45, heal: 1.7, reset: 1.2, think: 260, hearBreaker: 10, beam: true },
  },
  layout: hotelLayout,
  props: (K) => hotelProps(K),
  objects: {
    kinds: { suitcase: 2.5, hchair: 2, vase: 1.2, trolley: 1.2, icebucket: 1, pillow: 1.2, laundry: 0.6, lamp: 0.9, luggage: 0.6, hatbox: 1 },
    per: 0.24, own: OWN,
    // (every room's furniture: beds, nightstands, wardrobes, desks and chairs, armchairs, sofas, the bathrooms, the
    // ballroom's tables, bandstand and piano, the back of the house's lockers, counters and shelves)
    place: (map, rnd) => furnishHotel(map, rnd),
    ok: (map, o, rc) => !hotelKeepClear(map, rc),
  },
  fx: { build: (F) => hotelFx(F) },
  // its look: amber brass lamps, warm white in the rooms and the ballroom, cold tubes in the back of the house, the
  // stairs' emergency green; mahogany-red wallpaper, thick carpet, the ballroom's marble floor; its doorways' piers
  // papered like the walls
  theme: {
    base: [1, 1, 1], palette: [[1.0, 0.7, 0.4], [0.96, 0.86, 0.7], [0.78, 0.86, 1.0], [0.55, 1.0, 0.65]],
    tints: [[1, 1, 1], [1.12, 0.94, 0.92], [0.78, 0.7, 0.7]],
    floorShade: 0, baseboard: { color: 0x241008, h: 0.15 }, pillars: 'wall', fixture: 'dome', roll: 2 / 3,
    fog: { color: [0.07, 0.03, 0.022], density: 0.066, dark: 0.028 }, mist: [0.3, 0.22, 0.2],
    step: 'carpet', hum: 0.18, far: 38,
    loading: ['Hanging the wallpaper…', 'Rolling out the runner…', 'Numbering the doors…', 'Turning down the beds…', 'Polishing the brass…', 'Lighting the chandelier…', 'Tuning the band…', 'Laying the tea trolley…'],
  },
  textures: (P) => ({
    wall: { size: 1024, paint: P.hotelWall, m: 2.0, mv: 3.0, normal: 2.6 },
    floor: { size: 1024, paint: P.hotelCarpet, m: 2.4, normal: 1.2 },
    ceiling: { size: 512, paint: (s) => P.plaster(s, '#cfc3a6', 2), m: 2.0 },
    hallFloor: { size: 1024, paint: P.ballroomFloor, m: 2.4, normal: 0.6 },
    door: { size: 512, paint: P.hotelDoor, m: 1.0, normal: 2.4 },
    wood: { size: 512, paint: (s) => P.woodGrain(s, '#3d1f12', { rough: 0.38 }), m: 1.0 },
    marble: { size: 512, paint: P.marble, m: 1.0, normal: 0.5 },
    // a rug: a deep red field, a medallion, gold and navy borders
    rug: { size: 512, m: 1.0, normal: 0.6, paint: (s) => {
      const red = P.hex('#6a1418'); const gold = P.hex('#b08a3a'); const navy = P.hex('#1c2438'); const cream = P.hex('#d8c8a0');
      return s.each((x, y, u, v, i) => {
        const e = Math.min(u, v, 1 - u, 1 - v); const n = P.fbm(u, v, 60, s.seed, 2);
        const md = Math.hypot((u - 0.5) * 1.4, v - 0.5); const ring = Math.abs(Math.sin(md * 26)) < 0.25;
        let c = e < 0.04 ? navy : e < 0.06 ? gold : e < 0.12 ? (Math.sin(u * 80 + v * 80) > 0.4 ? cream : navy) : e < 0.135 ? gold : md < 0.18 ? (ring ? gold : navy) : md < 0.2 ? cream : red;
        if (c === red && Math.abs(Math.sin(u * 30) * Math.sin(v * 30)) > 0.85) c = [red[0] * 1.3, red[1] * 1.2, red[2] * 1.2];
        const k = 0.85 + n * 0.25; s.set(i, c[0] * k, c[1] * k, c[2] * k); s.hgt[i] = 0.5 + n * 0.3; s.rgh[i] = 0.95;
      });
    } },
    // the loop's runner: red, a gold border each side, a little pattern down it
    runner: { size: 512, m: 1.0, normal: 0.6, paint: (s) => {
      const red = P.hex('#5e1215'); const gold = P.hex('#a8842e'); const dark = P.hex('#2a0a0a');
      return s.each((x, y, u, v, i) => {
        const e = Math.min(v, 1 - v); const n = P.fbm(u, v, 50, s.seed, 2);
        const c = e < 0.05 ? dark : e < 0.09 ? gold : e < 0.13 ? dark : (Math.abs(((u * 4) % 1) - 0.5) + Math.abs(v - 0.5) < 0.18 ? gold : red);
        const k = 0.82 + n * 0.3; s.set(i, c[0] * k, c[1] * k, c[2] * k); s.hgt[i] = 0.5 + n * 0.3; s.rgh[i] = 0.95;
      });
    } },
    // velvet curtains: deep red, in folds
    curtain: { size: 512, m: 1.2, normal: 1.6, paint: (s) => {
      const base = P.hex('#5a1016');
      return s.each((x, y, u, v, i) => {
        const fold = Math.sin(u * TAU * 6 + Math.sin(v * 3) * 0.6); const n = P.fbm(u, v, 40, s.seed, 2);
        const k = (0.55 + 0.45 * (fold * 0.5 + 0.5)) * (0.9 + n * 0.15); s.set(i, base[0] * k, base[1] * k, base[2] * k); s.hgt[i] = 0.5 + fold * 0.4; s.rgh[i] = 0.9;
      });
    } },
    // bathroom tiles: cream squares, a black-and-white band
    tile: { size: 512, m: 1.2, normal: 0.8, paint: (s) => {
      const cream = P.hex('#e6e0d0'); const black = P.hex('#141414');
      return s.each((x, y, u, v, i) => {
        const T8 = 8; const tu = (u * T8) % 1; const tv = (v * T8) % 1; const grout = tu < 0.04 || tv < 0.04; const row = Math.floor(v * T8);
        const band = row === 6 ? ((Math.floor(u * T8 * 2) % 2) ? black : cream) : cream;
        const n = P.fbm(u, v, 30, s.seed, 2) * 0.06;
        const c = grout ? [0.55, 0.53, 0.48] : band; s.set(i, c[0] * (0.95 + n), c[1] * (0.95 + n), c[2] * (0.95 + n)); s.hgt[i] = grout ? 0.2 : 0.7; s.rgh[i] = grout ? 0.8 : 0.2;
      });
    } },
  }),
  // its now-and-then noises (the band itself is audio.js's, louder in the Beverly Room): a telephone ringing in an empty
  // room, the lift's bell from the lobby, a trolley's wheel, a knock and no one there, a door, the ice machine
  sound: {
    tick(A, dt) {
      if (!A.ctx) return;
      const now = A.ctx.currentTime;
      if (now < (A.htAt || 0)) return;
      A.htAt = now + 10 + Math.random() * 18;
      const L = A.listener; const fun = A.funOn;
      const at = L ? [L[0] + (Math.random() - 0.5) * 34, 1.2, L[2] + (Math.random() - 0.5) * 34] : null;
      const r = Math.random();
      if (r < 0.28) { // a telephone, ringing in some room, and nobody answers
        for (let k = 0; k < 3; k++) for (let j = 0; j < 14; j++) A.tone({ type: 'square', freq: fun ? 1320 : 1180, gain: 0.006, dur: 0.035, delay: k * 3 + j * 0.05, pos: at, ref: 6, muffle: 0.6 });
      } else if (r < 0.45) { // the lift's bell
        A.tone({ type: 'sine', freq: 1046, gain: 0.03, dur: 1.4, pos: at, ref: 10, muffle: 0.5 });
      } else if (r < 0.65) A.knock(at, 3, 0.6);
      else if (r < 0.82) A.creak(at, 0.6, 1.4 + Math.random());
      else { for (let k = 0; k < 5; k++) A.noise({ buf: 'white', type: 'bandpass', freq: 2400 + Math.random() * 1400, Q: 4, gain: 0.05, dur: 0.05, delay: k * 0.08, pos: at, ref: 4, muffle: 0.6 }); } // (ice tumbling in a machine)
      void dt;
    },
  },
};
