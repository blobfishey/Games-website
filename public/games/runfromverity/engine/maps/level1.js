// Run from Verity — the map: Level 1, the Habitable Zone. Its text and rules (info), how it's laid out (layout), what's in it
// besides its walls (props: decorations; objects: the things lying about that hiders can pick up, put down, throw and
// break), anything that moves (fx), and its own look and sound (theme, textures, sound). Registered in ./index.js;
// handoff/RFV-MAPS.md is the checklist for a new one.
//
// An endless industrial complex (the Backrooms wiki's Level 1: concrete, fog, puddles, pipes dripping from the
// ceiling, crates, lights that flicker out in whole stretches). Laid out like a real one, not a maze: the level's cut
// into blocks by service corridors (a partition: the corridors are the cuts), and every block is a place with a job:
//   racks    warehouse halls of pallet racking, aisles between (KIND.shelf), forklifts parked by the walls
//   dock     the loading bay, on an outside wall: roller doors (some up, a trailer backed into them), dock levellers,
//            bumpers, dock lights, a conveyor coming in through a hatch
//   carpark  a car-park level: pillars in rows, painted bays, wheel stops, arrows, a ramp going up (or down) out of it,
//            closed off
//   office   offices off the corridors (desks, filing cabinets, noticeboards), and one break room (the kitchen counter,
//            the fridge, the vending machine, lockers)
//   store, workshop, plant  storerooms of shelving, a workshop (benches, tool boards), a plant room (tanks, boilers)
// The roller doors and the ramp are on the outside walls, drawn here (KIND.crate edges: solid, not drawn as wall). A
// shut roller door rattles now and then (fx), and the conveyors run with boxes on them; drips ripple the puddles.

import * as M from '../maze.js';
import { carveRoom, vnoise, racks, eachCell, setWall, wallAt, edgeKind, inside, DIRS, connectAll, limitRuns, markZones, hash2 } from '../maze.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const TAU = Math.PI * 2;
const C = 2.5; // (M.CELL: the grid's; not read from maze.js while this file loads)
const HW = 0.12; // (half a wall)
const ROOMY = ['office', 'break', 'workshop']; // (where the hiders may start)

// ------------------------------------------------------------------ the plan
/**
 * Cut the level into blocks: split the biggest pieces in two again and again, most cuts leaving a corridor a cell
 * wide between the halves (the corridors join up: each cut runs the whole length of what it cuts). Stops at room-sized
 * pieces, keeping a few big ones (the halls). Returns { corr: Uint8Array (1: a corridor cell), leaves: [{ c0, r0, w, h }] }.
 */
function partition(map, X, o) {
  const { cols, rows } = map; const { rnd } = X;
  const corr = new Uint8Array(cols * rows); const leaves = [];
  let bigs = o.bigs;
  const go = (c0, r0, w, h, d) => {
    const area = w * h;
    const big = Math.min(w, h) >= 4 && area >= 18 && area <= o.bigMax;
    if (big && bigs > 0 && d >= 1 && rnd() < 0.72) { bigs--; leaves.push({ c0, r0, w, h, big: true }); return; }
    const vert = w > h * 1.25 ? true : h > w * 1.25 ? false : rnd() < 0.5;
    const L = vert ? w : h;
    const cor = L >= 2 * o.min + 1 && rnd() < o.corridor(area, d);
    const lo = o.min; const hi = L - o.min - (cor ? 1 : 0);
    if (hi < lo || area <= o.leaf || (area <= o.leaf * 2.2 && d >= 2 && rnd() < 0.45)) { leaves.push({ c0, r0, w, h }); return; }
    const p = clamp(Math.round(lo + (hi - lo) * (0.3 + rnd() * 0.4)), lo, hi);
    if (vert) {
      if (cor) for (let r = r0; r < r0 + h; r++) corr[r * cols + c0 + p] = 1;
      go(c0, r0, p, h, d + 1); go(c0 + p + (cor ? 1 : 0), r0, w - p - (cor ? 1 : 0), h, d + 1);
    } else {
      if (cor) for (let c = c0; c < c0 + w; c++) corr[(r0 + p) * cols + c] = 1;
      go(c0, r0, w, p, d + 1); go(c0, r0 + p + (cor ? 1 : 0), w, h - p - (cor ? 1 : 0), d + 1);
    }
  };
  go(0, 0, cols, rows, 0);
  return { corr, leaves };
}

/** The edges round a room: [{ c, r, d, out: [c2, r2] }] (d: the way out of the room from cell (c, r)). */
function rimOf(map, rm) {
  const out = [];
  for (let r = rm.r0; r < rm.r0 + rm.h; r++) {
    for (let c = rm.c0; c < rm.c0 + rm.w; c++) {
      for (let d = 0; d < 4; d++) {
        const c2 = c + DIRS[d][0]; const r2 = r + DIRS[d][1];
        if (c2 >= rm.c0 && c2 < rm.c0 + rm.w && r2 >= rm.r0 && r2 < rm.r0 + rm.h) continue;
        out.push({ c, r, d, out: [c2, r2] });
      }
    }
  }
  return out;
}

/** Which room (index into map.rooms) each cell is in, or -1 (a corridor). */
function roomIndex(map) {
  const at = new Int16Array(map.cols * map.rows).fill(-1);
  map.rooms.forEach((rm, k) => { for (let r = rm.r0; r < rm.r0 + rm.h; r++) for (let c = rm.c0; c < rm.c0 + rm.w; c++) at[r * map.cols + c] = k; });
  return at;
}

/** Which outside wall a room's on (0 north, 1 east, 2 south, 3 west; the longest, or -1). */
function outerSide(map, rm) {
  const s = [[rm.r0 === 0, rm.w], [rm.c0 + rm.w === map.cols, rm.h], [rm.r0 + rm.h === map.rows, rm.w], [rm.c0 === 0, rm.h]];
  let best = -1; let bl = 0;
  s.forEach(([on, len], d) => { if (on && len > bl && M.outsideOk(map, d)) { bl = len; best = d; } }); // (a Glitch piece: only the whole map's outside)
  return best;
}

/** The cells along one side of a room (d: which side), in order. */
function sideCells(rm, d) {
  const out = [];
  if (d === 0 || d === 2) { const r = d === 0 ? rm.r0 : rm.r0 + rm.h - 1; for (let c = rm.c0; c < rm.c0 + rm.w; c++) out.push([c, r]); } else { const c = d === 3 ? rm.c0 : rm.c0 + rm.w - 1; for (let r = rm.r0; r < rm.r0 + rm.h; r++) out.push([c, r]); }
  return out;
}

/**
 * The Habitable Zone's plan (see the top of the file): blocks and corridors, what each block is, its doors, the racks,
 * the car park's pillars and ramp, the loading bay's doors, the conveyors, the light. Returns where they may start.
 */
function buildZone(map, X) {
  const { cols, rows } = map; const { rnd, ri, ns, dk } = X;
  const n = cols;
  const plan = partition(map, X, {
    min: 2, leaf: 6, bigMax: n >= 23 ? 64 : 56, bigs: n >= 23 ? 7 : n >= 18 ? 5 : 3,
    corridor: (area, d) => (d === 0 ? 1 : d === 1 ? 0.9 : area > 30 ? 0.6 : 0.25),
  });
  const hz = { docks: [], belts: [], ramp: null };
  map.hz = hz;
  // what each block is: the loading bay (the big one with the most outside wall), the car park (another big one, on the
  // outside if it can be), the warehouse halls (the other big ones); storerooms, a workshop and a plant room (the middling
  // ones); offices and a break room (the small ones)
  const bigs = plan.leaves.filter((l) => l.big).sort((a, b) => b.w * b.h - a.w * a.h);
  if (!bigs.length) { const l = plan.leaves.slice().sort((a, b) => b.w * b.h - a.w * a.h)[0]; l.big = true; bigs.push(l); }
  const used = new Set();
  const pick = (list, score) => { let best = null; let bs = -Infinity; for (const l of list) { if (used.has(l)) continue; const s = score(l); if (s > bs) { bs = s; best = l; } } if (best) used.add(best); return best; };
  const outerLen = (l) => { const s = outerSide(map, l); return s < 0 ? 0 : s % 2 ? l.h : l.w; };
  const dock = pick(bigs, (l) => outerLen(l) * 2 + rnd() * 3 - (outerLen(l) ? 0 : 50));
  const park = bigs.length > 1 ? pick(bigs, (l) => (outerLen(l) ? 6 : 0) - Math.abs(l.w - l.h) + rnd() * 3) : null;
  const kindOf = new Map();
  if (dock) kindOf.set(dock, 'dock');
  if (park) kindOf.set(park, 'carpark');
  for (const l of bigs) if (!kindOf.has(l)) kindOf.set(l, 'racks');
  const rest = plan.leaves.filter((l) => !kindOf.has(l)).sort((a, b) => a.w * a.h - b.w * b.h);
  const smalls = rest.filter((l) => l.w * l.h <= 9 || Math.min(l.w, l.h) < 3);
  const mids = rest.filter((l) => !smalls.includes(l));
  const brk = pick(smalls.length ? smalls : rest, (l) => -Math.abs(l.w * l.h - 6) + rnd());
  if (brk) kindOf.set(brk, 'break');
  const midKinds = ['store', 'workshop', 'plant', 'store'];
  mids.forEach((l, k) => { if (!kindOf.has(l)) kindOf.set(l, midKinds[(k + ri(0, 3)) % midKinds.length]); });
  // (the small ones: mostly offices, some storerooms, a workshop or a plant room)
  for (const l of rest) if (!kindOf.has(l)) { const x = rnd(); kindOf.set(l, x < 0.55 ? 'office' : x < 0.8 ? 'store' : x < 0.92 ? 'workshop' : 'plant'); }
  for (const l of plan.leaves) {
    const kind = kindOf.get(l);
    carveRoom(map, l.c0, l.r0, l.w, l.h);
    map.rooms.push({ c0: l.c0, r0: l.r0, w: l.w, h: l.h, hall: ['racks', 'dock', 'carpark'].includes(kind), kind });
  }
  // the corridors: every corridor cell open to the corridor cells beside it
  eachCell(map, (c, r, i) => {
    if (!plan.corr[i]) return;
    if (c + 1 < cols && plan.corr[i + 1]) setWall(map, c, r, 1, 0);
    if (r + 1 < rows && plan.corr[i + cols]) setWall(map, c, r, 2, 0);
  });
  // the doors: each room onto the corridors (the big places through several wide openings), spread along its walls; a
  // room with no corridor beside it, onto a room next door
  const at = roomIndex(map);
  const spread = (cands, k) => {
    const out = [];
    for (const e of cands.map((x) => ({ x, s: rnd() })).sort((a, b) => a.s - b.s).map((a) => a.x)) {
      if (out.length >= k) break;
      if (out.some((o) => Math.abs(o.c - e.c) + Math.abs(o.r - e.r) < 3)) continue;
      out.push(e);
    }
    return out;
  };
  map.rooms.forEach((rm, k) => {
    const rim = rimOf(map, rm).filter((e) => inside(map, e.out[0], e.out[1]));
    const toCorr = rim.filter((e) => plan.corr[e.out[1] * cols + e.out[0]]);
    const want = { racks: 3, dock: 2, carpark: 3, store: 1, workshop: 1, plant: 1, office: 1, break: 2 }[rm.kind] + (rm.w * rm.h > 40 ? 1 : 0);
    const doors = spread(toCorr, want);
    for (const e of doors) {
      setWall(map, e.c, e.r, e.d, 0);
      if (rm.hall && rnd() < 0.6) {
        // (wide: the next edge along as well)
        const along = e.d % 2 ? [0, 1] : [1, 0];
        const c2 = e.c + along[0]; const r2 = e.r + along[1];
        if (c2 < rm.c0 + rm.w && r2 < rm.r0 + rm.h && plan.corr[(r2 + DIRS[e.d][1]) * cols + c2 + DIRS[e.d][0]]) setWall(map, c2, r2, e.d, 0);
      }
    }
    if (!doors.length) {
      const toRoom = rim.filter((e) => at[e.out[1] * cols + e.out[0]] >= 0);
      const e = toRoom[Math.floor(rnd() * toRoom.length)];
      if (e) setWall(map, e.c, e.r, e.d, 0);
    }
    // the big places open into each other (a hall into the loading bay), and offices side by side now and then
    for (const e of rim) {
      const j = at[e.out[1] * cols + e.out[0]];
      if (j < 0 || j <= k) continue;
      const o = map.rooms[j];
      const chance = rm.hall && o.hall ? 0.14 : rm.kind === 'office' && o.kind === 'office' ? 0.12 : 0.02;
      if (rnd() < chance) setWall(map, e.c, e.r, e.d, 0);
    }
  });
  connectAll(map, rnd);
  markZones(map);
  // no corridor goes on for ever in a straight line (where there's another way round, it's walled across)
  limitRuns(map, 8, rnd, (i) => map.zone[i] !== 0, () => M.KIND.wall);
  // the warehouse halls and the storerooms: rows of racking (an aisle at each end, a way through each row, a pillar at
  // the ends of every other row)
  for (const rm of map.rooms) if (rm.kind === 'racks' || (rm.kind === 'store' && Math.min(rm.w, rm.h) >= 3 && Math.max(rm.w, rm.h) >= 4)) racks(map, rm, rnd);
  for (const rm of map.rooms) {
    if (rm.kind === 'plant') {
      // the plant room's tanks and boilers (pillars: solid, floor to ceiling)
      for (let r = rm.r0 + 1; r < rm.r0 + rm.h; r++) for (let c = rm.c0 + 1; c < rm.c0 + rm.w; c++) if ((c - rm.c0) % 2 === 1 && (r - rm.r0) % 2 === 1) map.pillar[r * (cols + 1) + c] = 1;
    }
    if (rm.kind === 'carpark') carPark(map, rm, X);
    if (rm.kind === 'dock') loadingBay(map, rm, X);
  }
  // the conveyors: along a whole side of a loading bay or a hall with no door in it, in through a hatch at one end and
  // out through one at the other
  for (const rm of map.rooms) {
    if (rm.kind !== 'dock' && rm.kind !== 'racks') continue;
    const sides = [0, 1, 2, 3].filter((d) => {
      const cells = sideCells(rm, d);
      if (cells.length < 2 || cells.length > 7) return false;
      if (rm.kind === 'dock' && d === rm.out) return false;
      if (!cells.every(([c, r]) => wallAt(map, c, r, d) && edgeKind(map, c, r, d) === M.KIND.wall)) return false;
      const a = cells[0]; const b = cells[cells.length - 1]; const along = d % 2 ? 2 : 1;
      // (and, in The Glitch, the boxes don't ride out through a hatch in a side that's another piece's wall: maze.js outsideOk)
      const shut = (c, r, e) => !inside(map, c + DIRS[e][0], r + DIRS[e][1]) && !M.outsideOk(map, e);
      if (shut(a[0], a[1], (along + 2) % 4) || shut(b[0], b[1], along)) return false;
      return wallAt(map, a[0], a[1], (along + 2) % 4) && wallAt(map, b[0], b[1], along) && edgeKind(map, a[0], a[1], (along + 2) % 4) === M.KIND.wall && edgeKind(map, b[0], b[1], along) === M.KIND.wall;
    });
    if (!sides.length || (rm.kind === 'racks' && rnd() < 0.35)) continue;
    const d = sides[Math.floor(rnd() * sides.length)];
    const cells = sideCells(rm, d);
    hz.belts.push({ side: d, cells, dir: rnd() < 0.5 ? 1 : -1, k: hz.belts.length });
  }
  zoneLight(map, X);
  void ns; void dk;
  const starts = map.rooms.filter((rm) => ROOMY.includes(rm.kind) && rm.w >= 2 && rm.h >= 2);
  return starts.sort((a, b) => (b.kind === 'break') - (a.kind === 'break'));
}

/**
 * The car park: rows of bays down both long walls (a cell wide, two deep: 2.5 × 5 m), the drive between, pillars along
 * the bays' fronts every other cell; on an outside wall, a ramp out of it (two cells of the wall: KIND.crate, drawn by
 * props: it goes up or down to a level that's closed off).
 */
function carPark(map, rm, X) {
  const { cols } = map; const { rnd } = X;
  const alongX = rm.w >= rm.h;
  rm.alongX = alongX;
  const L = alongX ? rm.w : rm.h; const N = alongX ? rm.h : rm.w;
  const lines = N >= 6 ? [2, N - 2] : N >= 4 ? [2] : [];
  for (const ln of lines) {
    for (let k = 2; k < L; k += 2) {
      const vc = alongX ? rm.c0 + k : rm.c0 + ln; const vr = alongX ? rm.r0 + ln : rm.r0 + k;
      map.pillar[vr * (cols + 1) + vc] = 1;
    }
  }
  const side = outerSide(map, rm);
  if (side < 0) return;
  const cells = sideCells(rm, side);
  if (cells.length < 4) return;
  const k = 1 + Math.floor(rnd() * (cells.length - 3));
  for (const [c, r] of [cells[k], cells[k + 1]]) setWall(map, c, r, side, 1, M.KIND.crate);
  map.hz.ramp = { cells: [cells[k], cells[k + 1]], side, up: rnd() < 0.6 };
}

/** The loading bay: a roller door every other cell along its outside wall (KIND.crate: props draw them); a few are up,
 *  a trailer backed into each of those. */
function loadingBay(map, rm, X) {
  const { rnd } = X;
  const side = outerSide(map, rm);
  rm.out = side;
  if (side < 0) return;
  const cells = sideCells(rm, side);
  const off = cells.length % 2 ? 0 : Math.floor(rnd() * 2);
  let num = 1;
  cells.forEach(([c, r], k) => {
    if ((k + off) % 2) return;
    setWall(map, c, r, side, 1, M.KIND.crate);
    map.hz.docks.push({ c, r, side, open: rnd() < 0.4, n: num++ });
  });
  if (map.hz.docks.length > 1 && map.hz.docks.every((d) => d.open)) map.hz.docks[0].open = false;
}

/**
 * The light, place by place: the corridors' strip lights in stretches (some dead, some flickering, some of the old
 * greenish tubes), the halls brighter in patches, the loading bay's sodium lamps, the car park's dim green tubes, the
 * offices on or off a room at a time, the break room always on (warm).
 */
function zoneLight(map, X) {
  const { cols } = map; const { rnd, ns, dk } = X;
  const at = roomIndex(map);
  const rooms = map.rooms.map((rm) => ({ on: rnd() < 0.62 - dk, base: 0.55 + rnd() * 0.15 }));
  eachCell(map, (c, r, i) => {
    const v = vnoise(c, r, 4, ns) * 0.65 + vnoise(c, r, 1.7, ns + 7) * 0.35;
    const rm = at[i] >= 0 ? map.rooms[at[i]] : null; const kind = rm ? rm.kind : 'corridor';
    const R = rm ? rooms[at[i]] : null;
    let light = 0.03; let flick = 0; let lamp = vnoise(c + 30, r + 30, 6, ns + 5) > 0.64 ? 1 : 0;
    if (kind === 'corridor') {
      if (v < 0.35 + dk) { light = 0.03; flick = rnd() < 0.15 ? 2 : 0; } else if (v < 0.5 + dk) { light = 0.26 + rnd() * 0.12; flick = rnd() < 0.5 ? 1 : 0; } else { light = rnd() < 0.06 ? 0.06 : 0.5 + rnd() * 0.2; flick = light < 0.1 ? 2 : rnd() < 0.18 ? 1 : 0; }
    } else if (kind === 'racks' || kind === 'store') {
      if (v < 0.3 + dk) { light = 0.035; flick = rnd() < 0.12 ? 2 : 0; } else { light = 0.42 + rnd() * 0.22; flick = rnd() < 0.12 ? 1 : 0; }
    } else if (kind === 'dock') {
      lamp = 2;
      if (v < 0.27 + dk) { light = 0.04; flick = rnd() < 0.2 ? 2 : 0; } else { light = 0.5 + rnd() * 0.18; flick = rnd() < 0.1 ? 1 : 0; }
    } else if (kind === 'carpark') {
      lamp = 1;
      if (v < 0.34 + dk) { light = 0.03; flick = rnd() < 0.2 ? 2 : 0; } else { light = 0.3 + rnd() * 0.15; flick = rnd() < 0.3 ? 1 : 0; }
    } else if (kind === 'break') { light = 0.72; lamp = 3; flick = 0; } else {
      // an office, the workshop, the plant room: a room at a time
      lamp = kind === 'office' ? 3 : 0;
      if (R.on) { light = R.base + (rnd() - 0.5) * 0.04; flick = rnd() < 0.1 ? 1 : 0; } else { light = 0.035; flick = rnd() < 0.1 ? 2 : 0; }
    }
    map.light[i] = light; map.flick[i] = flick; map.lamp[i] = lamp;
    // wet floors: the car park and the corridors most (the pipes), never the offices
    const wet = { corridor: 1, carpark: 1.15, dock: 0.8, racks: 0.6, store: 0.6, plant: 0.9, workshop: 0.4 }[kind] || 0;
    map.damp[i] = clamp((vnoise(c + 90, r, 3, ns + 11) - 0.42) * 2.6, 0, 1) * wet;
    const t = vnoise(c + 50, r + 50, 5, ns + 3);
    map.tint[i] = t > 0.7 ? 1 : t < 0.24 ? 2 : 0;
  });
  void cols;
}

// ------------------------------------------------------------------ shared by the layout, the objects and the fx
/** The room a cell's in (or null). */
function roomAt(map, c, r) {
  for (const rm of map.rooms) if (c >= rm.c0 && c < rm.c0 + rm.w && r >= rm.r0 && r < rm.r0 + rm.h) return rm;
  return null;
}

/** A belt's wall face, start and end: { x0, z0, x1, z1 (along the face), nx, nz (into the room), len }. */
function beltLine(belt) {
  const d = belt.side; const [dx, dz] = DIRS[d];
  const a = belt.cells[0]; const b = belt.cells[belt.cells.length - 1];
  const face = (c, r) => [(c + 0.5) * C + dx * (C / 2 - HW), (r + 0.5) * C + dz * (C / 2 - HW)];
  const fa = face(a[0], a[1]); const fb = face(b[0], b[1]);
  const along = d % 2 ? [0, 1] : [1, 0];
  const x0 = fa[0] - along[0] * (C / 2 - HW); const z0 = fa[1] - along[1] * (C / 2 - HW);
  const x1 = fb[0] + along[0] * (C / 2 - HW); const z1 = fb[1] + along[1] * (C / 2 - HW);
  return { x0, z0, x1, z1, nx: -dx, nz: -dz, len: Math.hypot(x1 - x0, z1 - z0), ax: along };
}

/** Is a rect [x0, z0, x1, z1] too close to something the level keeps clear (a dock door, a conveyor, the ramp)? */
function inTheWay(map, rc) {
  const hz = map.hz; if (!hz) return false;
  const near = (x0, z0, x1, z1) => rc[0] < x1 && rc[2] > x0 && rc[1] < z1 && rc[3] > z0;
  const strip = (c, r, d, deep) => {
    const x0 = c * C; const z0 = r * C;
    if (d === 0) return near(x0, z0, x0 + C, z0 + deep);
    if (d === 2) return near(x0, z0 + C - deep, x0 + C, z0 + C);
    if (d === 3) return near(x0, z0, x0 + deep, z0 + C);
    return near(x0 + C - deep, z0, x0 + C, z0 + C);
  };
  for (const k of hz.docks) if (strip(k.c, k.r, k.side, 1.7)) return true;
  for (const b of hz.belts) for (const [c, r] of b.cells) if (strip(c, r, b.side, 0.95)) return true;
  if (hz.ramp) for (const [c, r] of hz.ramp.cells) if (strip(c, r, hz.ramp.side, 1.4)) return true;
  return false;
}

/**
 * The puddles (where the floor's wet): { x, z, rad, a, k } each. The same for the props (which draw them) and the fx
 * (which ripples them when a drip lands): worked out from the map alone.
 */
export function puddlesOf(map) {
  if (map._hzPuddles) return map._hzPuddles;
  const out = [];
  eachCell(map, (c, r, i) => {
    const d = map.damp[i];
    if (d < 0.3 || (map.lift && c === map.lift.c && r === map.lift.r)) return;
    const n = 1 + (hash2(c, r, map.seed + 1) < d * 0.6 ? 1 : 0);
    for (let k = 0; k < n; k++) {
      const x = (c + 0.2 + hash2(c * 3 + k, r, map.seed + 2) * 0.6) * C; const z = (r + 0.2 + hash2(c, r * 3 + k, map.seed + 3) * 0.6) * C;
      out.push({ x, z, rad: 0.45 + hash2(c + k, r + 7, map.seed + 4) * 0.7 * d, a: hash2(c, r + k, map.seed + 5) * TAU, k: out.length, drip: hash2(c + 3, r + k, map.seed + 6) < 0.45 });
    }
  });
  Object.defineProperty(map, '_hzPuddles', { value: out, configurable: true }); // (not sent, not copied)
  return out;
}

// ------------------------------------------------------------------ objects of its own
const OWN = {
  pcrate: {
    name: 'plastic crate', icon: '🧺', size: [0.6, 0.34, 0.4], hp: 70, mat: 'plastic',
    col: [[0.2, 0.36, 0.62], [0.12, 0.2, 0.34], [0.82, 0.82, 0.78]],
    parts: [['box', 0, 0.17, 0, 0.58, 0.32, 0.38, 0], ['box', 0, 0.33, 0, 0.6, 0.03, 0.4, 1], ['box', 0, 0.25, -0.191, 0.16, 0.05, 0.004, 1], ['box', 0, 0.25, 0.191, 0.16, 0.05, 0.004, 1], ['box', 0.18, 0.12, -0.192, 0.14, 0.08, 0.004, 2]],
  },
  pallet: {
    name: 'stack of pallets', icon: '🪵', size: [1.2, 0.44, 1.0], hp: 260, mat: 'wood', heavy: true,
    col: [[0.62, 0.48, 0.3], [0.46, 0.35, 0.22]],
    parts: [0, 0.145, 0.29].flatMap((y) => [
      ['box', -0.5, y + 0.035, 0, 0.1, 0.07, 1.0, 1], ['box', 0, y + 0.035, 0, 0.1, 0.07, 1.0, 1], ['box', 0.5, y + 0.035, 0, 0.1, 0.07, 1.0, 1],
      ['box', 0, y + 0.085, -0.4, 1.2, 0.025, 0.14, 0], ['box', 0, y + 0.085, -0.13, 1.2, 0.025, 0.14, 0], ['box', 0, y + 0.085, 0.13, 1.2, 0.025, 0.14, 0], ['box', 0, y + 0.085, 0.4, 1.2, 0.025, 0.14, 0],
      ['box', 0, y + 0.115, 0, 1.2, 0.035, 0.1, 0],
    ]),
  },
  extinguisher: {
    name: 'fire extinguisher', icon: '🧯', size: [0.26, 0.62, 0.26], hp: 90, mat: 'metal',
    col: [[0.78, 0.08, 0.06], [0.12, 0.12, 0.12], [0.85, 0.85, 0.8]],
    parts: [['cyl', 0, 0, 0, 0.09, 0.5, 0, 0.09, 12], ['cyl', 0, 0.5, 0, 0.09, 0.05, 0, 0.04, 12], ['box', 0, 0.57, 0, 0.05, 0.05, 0.05, 1], ['box', 0.06, 0.58, 0, 0.12, 0.02, 0.03, 1], ['box', 0, 0.3, 0.091, 0.1, 0.12, 0.004, 2], ['cyl', -0.07, 0.3, 0.05, 0.012, 0.25, 1]],
  },
  forklift: {
    name: 'forklift', icon: '🚜', size: [1.0, 2.15, 2.1], hp: 1600, mat: 'metal', heavy: true, fixed: true,
    col: [[0.86, 0.62, 0.08], [0.1, 0.1, 0.11], [0.42, 0.43, 0.45], [0.2, 0.2, 0.2]],
    parts: [
      ['box', 0, 0.55, 0.1, 0.96, 0.6, 1.2, 0], ['box', 0, 0.62, 0.78, 0.96, 0.82, 0.32, 0], ['box', 0, 0.98, 0.25, 0.5, 0.12, 0.42, 1], ['box', 0, 1.22, 0.42, 0.46, 0.42, 0.08, 1],
      ['box', -0.42, 1.45, 0.25, 0.06, 1.4, 0.06, 1], ['box', 0.42, 1.45, 0.25, 0.06, 1.4, 0.06, 1], ['box', -0.42, 1.45, -0.42, 0.06, 1.4, 0.06, 1], ['box', 0.42, 1.45, -0.42, 0.06, 1.4, 0.06, 1],
      ['box', 0, 2.13, -0.08, 0.96, 0.05, 0.8, 1], ['box', 0, 0.9, -0.36, 0.4, 0.22, 0.2, 1],
      ['box', -0.3, 1.05, -0.62, 0.08, 2.05, 0.1, 2], ['box', 0.3, 1.05, -0.62, 0.08, 2.05, 0.1, 2], ['box', 0, 0.25, -0.66, 0.76, 0.3, 0.06, 2], ['box', 0, 1.9, -0.62, 0.6, 0.08, 0.08, 2],
      ['box', -0.22, 0.04, -0.98, 0.1, 0.05, 0.66, 2], ['box', 0.22, 0.04, -0.98, 0.1, 0.05, 0.66, 2],
      ['box', -0.44, 0.24, -0.36, 0.14, 0.48, 0.48, 3], ['box', 0.44, 0.24, -0.36, 0.14, 0.48, 0.48, 3], ['box', -0.44, 0.24, -0.36, 0.14, 0.48, 0.48, 3, 0.785], ['box', 0.44, 0.24, -0.36, 0.14, 0.48, 0.48, 3, 0.785],
      ['box', -0.44, 0.2, 0.66, 0.14, 0.4, 0.4, 3], ['box', 0.44, 0.2, 0.66, 0.14, 0.4, 0.4, 3], ['box', -0.44, 0.2, 0.66, 0.14, 0.4, 0.4, 3, 0.785], ['box', 0.44, 0.2, 0.66, 0.14, 0.4, 0.4, 3, 0.785],
      ['cyl', 0.36, 0.85, 0.85, 0.03, 0.4, 1],
    ],
  },
  jack: {
    name: 'pallet jack', icon: '🛒', size: [0.56, 1.2, 1.55], hp: 500, mat: 'metal', heavy: true, fixed: true,
    col: [[0.82, 0.12, 0.08], [0.15, 0.15, 0.16], [0.6, 0.6, 0.62]],
    parts: [
      ['box', -0.19, 0.045, -0.12, 0.16, 0.07, 1.15, 0], ['box', 0.19, 0.045, -0.12, 0.16, 0.07, 1.15, 0], ['box', 0, 0.2, 0.55, 0.5, 0.32, 0.2, 0],
      ['box', 0, 0.06, 0.62, 0.22, 0.12, 0.16, 1], ['box', 0, 0.75, 0.86, 0.05, 0.95, 0.05, 2, -0.35], ['box', 0, 1.18, 1.0, 0.32, 0.05, 0.06, 1],
    ],
  },
  // (the furniture: far too big to carry about, so it stays where it is; its back to the wall, -z)
  desk: {
    name: 'desk', icon: '🖥️', size: [1.2, 0.78, 0.6], hp: 300, mat: 'wood', heavy: true, fixed: true,
    col: [[0.7, 0.66, 0.58], [0.34, 0.34, 0.36], [0.09, 0.09, 0.1], [0.05, 0.08, 0.12], [0.88, 0.87, 0.82], [0.68, 0.16, 0.12]],
    parts: [
      ['box', 0, 0.735, 0, 1.2, 0.03, 0.6, 0], ['box', -0.585, 0.36, 0, 0.03, 0.72, 0.58, 1], ['box', 0.585, 0.36, 0, 0.03, 0.72, 0.58, 1], ['box', 0, 0.45, -0.27, 1.14, 0.48, 0.02, 1],
      ['box', 0.36, 0.36, 0.02, 0.4, 0.66, 0.52, 0], ['box', 0.36, 0.55, 0.282, 0.36, 0.005, 0.004, 1], ['box', 0.36, 0.3, 0.282, 0.36, 0.005, 0.004, 1],
      ['box', 0, 0.756, -0.13, 0.22, 0.012, 0.16, 2], ['box', 0, 0.86, -0.16, 0.04, 0.2, 0.03, 2], ['box', 0, 1.06, -0.14, 0.58, 0.34, 0.03, 2], ['box', 0, 1.06, -0.124, 0.54, 0.3, 0.004, 3],
      ['box', 0, 0.758, 0.1, 0.44, 0.018, 0.15, 2], ['box', -0.36, 0.756, 0.04, 0.22, 0.014, 0.3, 4], ['box', -0.34, 0.77, 0.06, 0.21, 0.012, 0.29, 4], ['cyl', 0.42, 0.75, 0.14, 0.04, 0.1, 5],
    ],
  },
  fcab: {
    name: 'filing cabinet', icon: '🗄️', size: [0.47, 1.32, 0.62], hp: 380, mat: 'metal', heavy: true, fixed: true,
    col: [[0.52, 0.54, 0.55], [0.6, 0.62, 0.63], [0.18, 0.18, 0.19], [0.86, 0.84, 0.76]],
    parts: [['box', 0, 0.66, 0, 0.47, 1.32, 0.62, 0], ...[0.17, 0.49, 0.81, 1.13].flatMap((y) => [['box', 0, y, 0.312, 0.43, 0.29, 0.004, 1], ['box', 0, y + 0.07, 0.318, 0.12, 0.022, 0.014, 2], ['box', 0, y + 0.11, 0.315, 0.08, 0.03, 0.004, 3]])],
  },
  lockers: {
    name: 'lockers', icon: '🚪', size: [0.9, 1.85, 0.45], hp: 450, mat: 'metal', heavy: true, fixed: true,
    col: [[0.3, 0.4, 0.5], [0.35, 0.46, 0.57], [0.08, 0.08, 0.09], [0.72, 0.72, 0.7]],
    parts: [['box', 0, 0.925, 0, 0.9, 1.85, 0.45, 0], ...[-0.3, 0, 0.3].flatMap((x) => [['box', x, 0.95, 0.227, 0.28, 1.72, 0.004, 1], ['box', x, 1.68, 0.23, 0.18, 0.12, 0.004, 2], ['box', x, 0.22, 0.23, 0.18, 0.12, 0.004, 2], ['box', x + 0.1, 1.0, 0.235, 0.025, 0.12, 0.014, 3]])],
  },
  vending: {
    name: 'vending machine', icon: '🥤', size: [0.86, 1.85, 0.78], hp: 500, mat: 'glass', heavy: true, fixed: true,
    col: [[0.42, 0.08, 0.07], [0.05, 0.07, 0.1], [0.92, 0.75, 0.15], [0.2, 0.55, 0.85], [0.85, 0.85, 0.85], [0.15, 0.6, 0.25]],
    parts: [
      ['box', 0, 0.925, 0, 0.86, 1.85, 0.78, 0], ['box', -0.08, 1.15, 0.391, 0.6, 1.1, 0.004, 1],
      ...[0.72, 0.98, 1.24, 1.5].flatMap((y, k) => [['box', -0.22, y, 0.36, 0.24, 0.14, 0.05, 2 + (k % 3)], ['box', 0.06, y, 0.36, 0.24, 0.14, 0.05, 2 + ((k + 1) % 3)]]),
      ['box', 0.32, 1.2, 0.392, 0.14, 0.4, 0.004, 4], ['box', -0.08, 0.35, 0.392, 0.5, 0.16, 0.004, 1], ['box', 0, 1.8, 0.392, 0.8, 0.08, 0.004, 5],
    ],
  },
  fridge: {
    name: 'fridge', icon: '🧊', size: [0.62, 1.78, 0.64], hp: 400, mat: 'metal', heavy: true, fixed: true,
    col: [[0.88, 0.88, 0.86], [0.5, 0.5, 0.5], [0.7, 0.72, 0.74], [0.95, 0.85, 0.3]],
    parts: [['box', 0, 0.89, 0, 0.62, 1.78, 0.64, 0], ['box', 0, 1.18, 0.321, 0.6, 0.01, 0.004, 1], ['box', 0.24, 1.38, 0.335, 0.03, 0.32, 0.03, 2], ['box', 0.24, 0.92, 0.335, 0.03, 0.26, 0.03, 2], ['box', -0.12, 1.45, 0.322, 0.12, 0.15, 0.003, 3], ['box', 0.02, 1.52, 0.322, 0.1, 0.1, 0.003, 3]],
  },
  counter: {
    name: 'kitchen counter', icon: '🍵', size: [1.8, 0.95, 0.62], hp: 420, mat: 'wood', heavy: true, fixed: true,
    col: [[0.78, 0.76, 0.7], [0.22, 0.22, 0.24], [0.68, 0.7, 0.72], [0.82, 0.82, 0.8], [0.18, 0.18, 0.19]],
    parts: [
      ['box', 0, 0.44, 0, 1.8, 0.88, 0.6, 0], ['box', 0, 0.9, 0, 1.82, 0.04, 0.62, 1], ['box', -0.45, 0.922, 0.02, 0.5, 0.008, 0.4, 2], ['cyl', -0.45, 0.92, -0.2, 0.015, 0.26, 2],
      ['box', -0.45, 1.17, -0.12, 0.02, 0.02, 0.16, 2], ['cyl', 0.2, 0.92, -0.1, 0.08, 0.22, 3], ['box', 0.62, 1.07, -0.08, 0.5, 0.3, 0.38, 4], ['box', 0.58, 1.07, 0.112, 0.34, 0.22, 0.004, 1],
      ...[-0.68, -0.23, 0.23, 0.68].map((x) => ['box', x, 0.45, 0.302, 0.42, 0.78, 0.004, 3]), ...[-0.5, -0.05, 0.4, 0.86].map((x) => ['box', x, 0.78, 0.31, 0.02, 0.1, 0.014, 1]),
    ],
  },
  bench: {
    name: 'workbench', icon: '🛠️', size: [1.6, 1.0, 0.7], hp: 380, mat: 'wood', heavy: true, fixed: true,
    col: [[0.6, 0.45, 0.28], [0.25, 0.3, 0.38], [0.3, 0.3, 0.32], [0.8, 0.15, 0.1], [0.55, 0.55, 0.55]],
    parts: [
      ['box', 0, 0.88, 0, 1.6, 0.07, 0.7, 0], ['box', -0.74, 0.42, -0.3, 0.06, 0.84, 0.06, 1], ['box', 0.74, 0.42, -0.3, 0.06, 0.84, 0.06, 1], ['box', -0.74, 0.42, 0.3, 0.06, 0.84, 0.06, 1], ['box', 0.74, 0.42, 0.3, 0.06, 0.84, 0.06, 1],
      ['box', 0, 0.2, 0, 1.5, 0.03, 0.62, 1], ['box', 0.66, 0.98, 0.28, 0.14, 0.13, 0.2, 2], ['box', 0.66, 0.98, 0.39, 0.03, 0.03, 0.08, 2], ['box', -0.3, 0.935, 0.06, 0.32, 0.03, 0.08, 4],
      ['box', 0.1, 0.94, -0.1, 0.24, 0.06, 0.12, 3], ['box', -0.55, 0.3, 0.02, 0.4, 0.18, 0.3, 3],
    ],
  },
  shelf: {
    name: 'shelving unit', icon: '🗃️', size: [1.0, 1.9, 0.45], hp: 350, mat: 'metal', heavy: true, fixed: true,
    col: [[0.3, 0.33, 0.36], [0.55, 0.58, 0.6], [0.62, 0.47, 0.29], [0.2, 0.42, 0.7], [0.78, 0.7, 0.5]],
    parts: [
      ...[[-0.48, -0.2], [0.48, -0.2], [-0.48, 0.2], [0.48, 0.2]].map(([x, z]) => ['box', x, 0.95, z, 0.04, 1.9, 0.04, 0]),
      ...[0.1, 0.65, 1.2, 1.75].map((y) => ['box', 0, y, 0, 1.0, 0.025, 0.44, 1]),
      ['box', -0.25, 0.27, 0, 0.4, 0.32, 0.36, 2], ['box', 0.22, 0.24, 0.02, 0.36, 0.26, 0.34, 4], ['box', -0.2, 0.8, 0, 0.5, 0.28, 0.36, 3], ['box', 0.3, 0.79, 0, 0.3, 0.26, 0.34, 2],
      ['box', 0.15, 1.36, 0, 0.6, 0.3, 0.36, 2], ['box', -0.3, 1.88, 0, 0.32, 0.24, 0.34, 4],
    ],
  },
};

// ------------------------------------------------------------------ the map
export default {
  id: 'level1',
  info: {
    id: 'level1', num: '1', name: 'Habitable Zone', icon: '🏭', color: '#8fb0bf',
    text: 'An endless industrial complex: warehouse halls of racking, loading bays with their roller doors down, a car park going nowhere, offices and a break room, and service corridors between them all. Concrete, puddles, fog, and pipes dripping overhead. Every so often a whole stretch of lights flickers out at once.',
    him: 'Halls of racking they can\'t see over, loading bays, a car park full of pillars, offices with one way out. Fog and puddles everywhere. When the lights flicker out, it\'s your time.',
    lore: 'You fell through the carpet and landed on cold, wet concrete. A warehouse that goes on for ever: racking to the ceiling, loading bays with their doors shut on nothing, a car park with no cars in it, a break room with the kettle still warm. Pipes drip into puddles, a conveyor rattles along with boxes for nobody, and fog hangs between the aisles. Then the lights started to flicker, and something tall moved at the end of the aisle.',
    loreHim: 'They fell through to the concrete, and you came down with them. Racking, loading bays, a car park, offices: places to hide, and none of them safe. When the lights flicker out, they\'ll be so afraid. Wait for the dark.',
    announce: '🏭 Level 1. The Habitable Zone: warehouses, loading bays and a car park in the fog. The lights flicker out without warning.',
    flicker: { every: 46_000, chance: 0.8, len: [3500, 6500], rad: [10, 16] },
    rules: { squeeze: 0.8, heal: 1.5, reset: 1.2, think: 260, hearBreaker: 10, beam: true }, // (tuned with the sims: RFV-HANDOFF.md, prompt 19)
  },
  layout: {
    build: (map, X) => buildZone(map, X),
    // (breakers, and the vault's switches: on a plain wall anywhere sensible, not where a roller door, the ramp or a
    // conveyor is)
    breakerOk(map, c, r) {
      const hz = map.hz; if (!hz) return true;
      if (hz.docks.some((k) => k.c === c && k.r === r)) return false;
      if (hz.belts.some((b) => b.cells.some(([bc, br]) => bc === c && br === r))) return false;
      if (hz.ramp && hz.ramp.cells.some(([bc, br]) => bc === c && br === r)) return false;
      const rm = roomAt(map, c, r);
      return !rm || rm.kind !== 'carpark' || Math.min(c - rm.c0, rm.c0 + rm.w - 1 - c, r - rm.r0, rm.r0 + rm.h - 1 - r) === 0;
    },
    // (The Glitch: no doorway knocked through a wall with a roller door, the ramp or a conveyor along it)
    seamOk(map, c, r) {
      const hz = map.hz; if (!hz) return true;
      const at = (cells) => cells.some(([bc, br]) => bc === c && br === r);
      return !hz.docks.some((k) => k.c === c && k.r === r) && !hz.belts.some((b) => at(b.cells)) && !(hz.ramp && at(hz.ramp.cells));
    },
  },
  props: (K) => hzProps(K),
  objects: {
    kinds: { box: 3, boxes: 1.5, crate: 1.5, pcrate: 2, pallet: 1.1, cone: 1.4, chair: 1, drum: 1.2, toolbox: 0.8, bucket: 1, extinguisher: 0.6 },
    per: 0.45, own: OWN,
    // (its furniture, against the walls: desks with a chair at each and filing cabinets in the offices, the break room's
    // counter, fridge, vending machine and lockers, benches and shelving in the workshops and storerooms; forklifts and
    // pallet jacks parked along the walls of the loading bay and the halls)
    place: (map, rnd) => furnish(map, rnd),
    ok: (map, o, rc) => !inTheWay(map, rc),
  },
  fx: { build: (F) => hzFx(F) },
  // its look: strip lights over corridors, offices and the car park (cool white, the old greenish tubes, sodium over the
  // loading bay, warm in the offices and the break room), concrete block walls with a band, sealed concrete, fog
  theme: {
    base: [1, 1, 1], palette: [[0.9, 0.96, 1.0], [0.76, 0.96, 0.72], [1.0, 0.66, 0.34], [1.0, 0.9, 0.74]],
    tints: [[1, 1, 1], [1.06, 1.0, 0.84], [0.74, 0.72, 0.68]],
    floorShade: 0.3, baseboard: null, pillars: 'concrete', fixture: 'batten', roll: 0.375,
    fog: { color: [0.07, 0.078, 0.085], density: 0.072, dark: 0.025 }, mist: [0.3, 0.32, 0.34],
    step: 'concrete', hum: 0.5, far: 48,
    loading: ['Pouring the concrete…', 'Racking the aisles…', 'Parking the forklifts…', 'Filling the puddles…', 'Painting the bays…', 'Starting the conveyors…', 'Rolling in the fog…', 'Bolting the breakers…'],
  },
  textures: (P) => ({
    wall: { size: 1024, paint: P.blockWall, m: 3.0, mv: 3.0 },
    floor: { size: 1024, paint: P.garageFloor, m: 3.0 },
    ceiling: { size: 512, paint: (s) => P.slab(s), m: 2.4 },
    pillar: { size: 512, paint: P.pillarPaint, m: 1.32, mv: 3.0 },
    crate: { size: 512, paint: P.crateFace, m: 0.8 },
    pipe: { size: 256, paint: P.pipeMetal, m: 0.6 },
    pallet: { size: 256, paint: (s) => P.woodGrain(s, '#8a6a42', { rough: 0.85 }), m: 1.0 },
    shrink: { size: 512, paint: P.shrinkWrap, m: 1.2, normal: 1.2 },
    shutter: { size: 512, paint: P.rollerShutter, m: 3.0, normal: 2.4 },
    // office carpet tiles (blue-grey loop pile, each tile's grain turned), break-room lino (speckled, tiled)
    carpetTile: { size: 512, m: 1.25, normal: 0.8, paint: (s) => {
      const { S } = s; const base = P.hex('#47525c');
      const stains = P.stainMask(s, 3, 31);
      return s.each((x, y, u, v, i) => {
        const tile = Math.floor(x / (S / 2)) + Math.floor(y / (S / 2));
        const n = P.fbm(u, v, 70, s.seed + 1, 2); const n2 = P.fbm(u, v, 4, s.seed + 2, 3);
        const rib = tile % 2 ? P.mod(x, 5) < 2.5 : P.mod(y, 5) < 2.5;
        const seam = P.mod(x, S / 2) < 1.6 || P.mod(y, S / 2) < 1.6;
        const k = (0.82 + n * 0.3 + (n2 - 0.5) * 0.12) * (rib ? 0.93 : 1.03) * (seam ? 0.78 : 1) * (1 - stains[i] * 0.5) * (tile % 3 === 0 ? 0.95 : 1);
        s.set(i, base[0] * k, base[1] * k, base[2] * k);
        s.hgt[i] = 0.5 + n * 0.35 + (rib ? 0.05 : 0); s.rgh[i] = 0.96;
      });
    } },
    lino: { size: 512, m: 1.25, normal: 0.5, paint: (s) => {
      const { S } = s; const base = P.hex('#b9b09a');
      return s.each((x, y, u, v, i) => {
        const n = P.fbm(u, v, 5, s.seed + 1, 3); const fleck = P.hashi(x, y, s.seed) > 0.93 ? (P.hashi(x, y, s.seed + 3) > 0.5 ? 0.72 : 1.12) : 1;
        const seam = P.mod(x, S / 2) < 1.4 || P.mod(y, S / 2) < 1.4;
        const scuff = P.vnoise(u * 120, v * 7, 120, s.seed + 4) > 0.82 ? 0.92 : 1;
        const k = (0.88 + n * 0.16) * fleck * (seam ? 0.82 : 1) * scuff * (Math.floor(x / (S / 2)) % 2 === Math.floor(y / (S / 2)) % 2 ? 1 : 0.95);
        s.set(i, base[0] * k, base[1] * k, base[2] * k * 0.96);
        s.hgt[i] = seam ? 0.3 : 0.6; s.rgh[i] = 0.45 + n * 0.1;
      });
    } },
  }),
  // its sound: a draught through concrete that goes on for ever, something huge breathing in the vents; now and then,
  // somewhere far off, a reversing alarm with no one driving, a PA chime with no announcement, a pallet dropped
  sound: {
    bed(A, k) {
      const n = k.loop(k.brown); const f = k.c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 140;
      const amp = k.g(0.8); k.lfo(0.07, 0.25, amp.gain);
      n.connect(f).connect(amp).connect(k.out);
      const o = k.c.createOscillator(); o.frequency.value = 31; o.start(); const og = k.g(0.05); o.connect(og).connect(k.out);
      return 0.6;
    },
    tick(A, dt) {
      if (!A.ctx) return;
      const now = A.ctx.currentTime;
      if (now < (A.hzAt || 0)) return;
      A.hzAt = now + 9 + Math.random() * 16;
      const L = A.listener;
      const at = L ? [L[0] + (Math.random() - 0.5) * 50, 1.5, L[2] + (Math.random() - 0.5) * 50] : null;
      const r = Math.random(); const fun = A.funOn;
      if (r < 0.3) { // a reversing alarm, somewhere
        for (let j = 0; j < 6; j++) A.tone({ type: fun ? 'triangle' : 'square', freq: fun ? 880 : 1040, gain: fun ? 0.02 : 0.025, dur: 0.32, delay: j * 0.75, pos: at, ref: 10, muffle: 0.55 });
      } else if (r < 0.48) { // the PA's chime, and nobody speaks
        [76, 72, 67].forEach((m, j) => A.tone({ type: 'sine', freq: 440 * 2 ** ((m - 69) / 12), gain: 0.04, dur: 0.9, delay: j * 0.42, pos: at, ref: 14, muffle: 0.4 }));
      } else if (r < 0.72) A.clang(at, 0.5);
      else if (r < 0.88) A.creak(at, 0.5, 1.2 + Math.random());
      else { A.noise({ buf: 'brown', type: 'lowpass', freq: 220, gain: 0.5, dur: 0.4, pos: at, ref: 8, muffle: 0.5 }); A.tone({ freq: 70, toFreq: 48, gain: 0.25, dur: 0.4, pos: at, ref: 8, muffle: 0.5 }); } // (a pallet dropped)
      void dt;
    },
  },
};

/** Where its furniture and vehicles go (objects.place): [{ k, x, z, yaw }]. */
function furnish(map, rnd) {
  const out = [];
  const SIZE = (k) => (OWN[k] ? OWN[k].size : [0.6, 0.98, 0.6]); // (and the office chair: engine/objects.js)
  const plain = (c, r, d) => wallAt(map, c, r, d) && edgeKind(map, c, r, d) === M.KIND.wall;
  // (kind k with its back to wall d of cell (c, r), `along` m along the wall from the cell's middle; out: further into
  // the room; turn: more than facing out; long: its length along the wall, not its depth out from it)
  const put = (c, r, d, k, along = 0, o = {}) => {
    const sz = SIZE(k); const deep = o.long ? sz[0] : sz[2]; const [dx, dz] = DIRS[d];
    const off = C / 2 - HW - deep / 2 - 0.04 - (o.out || 0);
    const ax = d % 2 ? [0, 1] : [1, 0];
    out.push({ k, x: (c + 0.5) * C + dx * off + ax[0] * along, z: (r + 0.5) * C + dz * off + ax[1] * along, yaw: [0, -Math.PI / 2, Math.PI, Math.PI / 2][d] + (o.turn || 0) + (o.long ? Math.PI / 2 : 0) });
  };
  for (const rm of map.rooms) {
    const sides = [0, 1, 2, 3].map((d) => ({ d, cells: sideCells(rm, d).filter(([c, r]) => plain(c, r, d)) })).filter((s) => s.cells.length);
    const shuffled = sides.map((s) => ({ s, k: rnd() })).sort((a, b) => a.k - b.k).map((a) => a.s);
    if (rm.kind === 'office') {
      let desks = 0;
      for (const { d, cells } of shuffled) {
        for (const [c, r] of cells) {
          const x = rnd();
          if (x < 0.5 && desks < Math.max(1, Math.round(rm.w * rm.h * 0.45))) { const a = (rnd() - 0.5) * 0.5; put(c, r, d, 'desk', a); if (rnd() < 0.8) put(c, r, d, 'chair', a + (rnd() - 0.5) * 0.2, { out: 0.66 }); desks++; } else if (x < 0.72) put(c, r, d, 'fcab', (rnd() < 0.5 ? -1 : 1) * 0.78);
        }
      }
    } else if (rm.kind === 'break') {
      const kit = ['counter', 'fridge', 'vending', 'lockers'];
      shuffled.forEach(({ d, cells }, j) => {
        const at = Math.floor(rnd() * cells.length); const [c, r] = cells[at]; const k = kit[j % kit.length];
        put(c, r, d, k, k === 'counter' ? 0 : (rnd() - 0.5) * 0.9);
        if (k === 'counter' && cells.length > 1) { const [c2, r2] = cells[(at + 1) % cells.length]; put(c2, r2, d, 'fridge', (rnd() - 0.5) * 0.9); } // (the fridge beside it)
      });
    } else if (rm.kind === 'workshop') {
      shuffled.forEach(({ d, cells }, j) => { for (const [c, r] of cells) if (rnd() < 0.55) put(c, r, d, j % 2 ? 'shelf' : 'bench', (rnd() - 0.5) * 0.4); });
    } else if (rm.kind === 'store' && !(Math.min(rm.w, rm.h) >= 3 && Math.max(rm.w, rm.h) >= 4)) {
      for (const { d, cells } of shuffled) for (const [c, r] of cells) if (rnd() < 0.6) put(c, r, d, 'shelf', (rnd() - 0.5) * 0.9);
    } else if (rm.kind === 'dock' || rm.kind === 'racks') {
      const n = rm.kind === 'dock' ? 1 + (rnd() < 0.5 ? 1 : 0) : rnd() < 0.6 ? 1 : 0;
      let got = 0;
      for (let t = 0; t < n + 3 && got < n; t++) {
        const s = shuffled[Math.floor(rnd() * shuffled.length)];
        if (!s || s.d === rm.out) continue;
        const [c, r] = s.cells[Math.floor(rnd() * s.cells.length)];
        const k = rnd() < 0.65 ? 'forklift' : 'jack';
        const before = out.length;
        put(c, r, s.d, k, 0, { long: true, turn: rnd() < 0.5 ? Math.PI : 0 });
        const o = out[before]; const L = SIZE(k)[2] / 2; const W = SIZE(k)[0] / 2;
        const rc = s.d % 2 ? [o.x - W, o.z - L, o.x + W, o.z + L] : [o.x - L, o.z - W, o.x + L, o.z + W];
        if (inTheWay(map, rc)) out.pop(); else got++;
      }
    }
  }
  return out;
}

// ------------------------------------------------------------------ decorations
// (a factory: props.js hands it its helpers, K, so this file never imports the browser's modules)

/** A wall face as a run (for onFace / plate): the inside face of wall d of cell (c, r), the length of the cell. */
function faceOf(c, r, d) {
  const [dx, dz] = DIRS[d];
  if (d % 2 === 0) return { along: 'x', line: (r + (d === 2 ? 1 : 0)) * C - dz * HW, s0: c * C, s1: (c + 1) * C, n: [0, -dz], holes: [], id: (r * 997 + c) * 4 + d, cells: [[c, r]] };
  return { along: 'z', line: (c + (d === 1 ? 1 : 0)) * C - dx * HW, s0: r * C, s1: (r + 1) * C, n: [-dx, 0], holes: [], id: (r * 997 + c) * 4 + d, cells: [[c, r]] };
}

/** An atlas of k × k pictures: uv(i) → [u0, v0, u1, v1]. */
const atlasUv = (k) => (i) => { const c = i % k; const r = Math.floor(i / k) % k; return [c / k, 1 - (r + 1) / k, (c + 1) / k, 1 - r / k]; };
const UV4 = atlasUv(4);

/** The safety signs (an atlas of 16, plain shapes and words: no emoji to load). */
const SIGNS = [
  ['warn', 'FORKLIFT', 'TRUCKS OPERATING'], ['must', 'HARD HATS', 'MUST BE WORN'], ['must', 'HI-VIS', 'MUST BE WORN'], ['ban', 'NO', 'SMOKING'],
  ['exit', 'FIRE EXIT', '→'], ['fire', 'FIRE', 'EXTINGUISHER'], ['ban', 'AUTHORISED', 'PERSONNEL ONLY'], ['must', 'PEDESTRIANS', 'USE WALKWAY'],
  ['warn', 'CAUTION', 'WET FLOOR'], ['warn', 'KEEP', 'CLEAR'], ['park', 'LEVEL 1', 'CAR PARK'], ['exit', 'WAY OUT', '←'],
  ['info', 'STAFF', 'ROOM'], ['info', 'OFFICE', ''], ['warn', 'PLANT ROOM', 'DANGER'], ['info', 'STORES', ''],
];
function signsTex(lib) {
  return lib.canvas('hz-signs', 512, (g, w) => {
    const S = w / 4;
    SIGNS.forEach(([kind, a, b], i) => {
      const x = (i % 4) * S; const y = Math.floor(i / 4) * S;
      const bg = { warn: '#e8c21e', must: '#1f5fae', ban: '#f1efe8', exit: '#1c8a3c', fire: '#c21d14', park: '#1f4f9a', info: '#e9e7e0' }[kind];
      g.fillStyle = bg; g.fillRect(x + 2, y + 2, S - 4, S - 4);
      g.strokeStyle = kind === 'info' || kind === 'ban' ? '#333' : '#f4f4f0'; g.lineWidth = 3; g.strokeRect(x + 6, y + 6, S - 12, S - 12);
      const cx = x + S / 2; const cy = y + S * 0.38;
      g.lineWidth = 7;
      if (kind === 'warn') { g.fillStyle = '#141414'; g.beginPath(); g.moveTo(cx, cy - 30); g.lineTo(cx + 32, cy + 24); g.lineTo(cx - 32, cy + 24); g.closePath(); g.fill(); g.fillStyle = '#e8c21e'; g.beginPath(); g.moveTo(cx, cy - 18); g.lineTo(cx + 21, cy + 17); g.lineTo(cx - 21, cy + 17); g.closePath(); g.fill(); g.fillStyle = '#141414'; g.fillRect(cx - 3, cy - 8, 6, 15); g.fillRect(cx - 3, cy + 10, 6, 5); }
      if (kind === 'must') { g.fillStyle = '#f4f4f0'; g.beginPath(); g.arc(cx, cy, 28, 0, TAU); g.fill(); g.fillStyle = '#1f5fae'; g.beginPath(); g.arc(cx, cy, 20, 0, TAU); g.fill(); }
      if (kind === 'ban') { g.strokeStyle = '#c21d14'; g.beginPath(); g.arc(cx, cy, 26, 0, TAU); g.stroke(); g.beginPath(); g.moveTo(cx - 18, cy - 18); g.lineTo(cx + 18, cy + 18); g.stroke(); }
      if (kind === 'exit' || kind === 'fire' || kind === 'park') { g.fillStyle = '#f4f4f0'; g.font = 'bold 54px Arial, sans-serif, "Noto Color Emoji"'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(kind === 'park' ? 'P' : kind === 'fire' ? '▲' : '⇢', cx, cy + 2); }
      g.fillStyle = kind === 'info' || kind === 'ban' || kind === 'warn' ? '#151515' : '#f4f4f0';
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.font = `bold ${a.length > 9 ? 15 : 19}px Arial, sans-serif, "Noto Color Emoji"`; g.fillText(a, cx, y + S * (kind === 'info' ? 0.45 : 0.74));
      g.font = `bold ${b.length > 12 ? 12 : 15}px Arial, sans-serif, "Noto Color Emoji"`; g.fillText(b, cx, y + S * (kind === 'info' ? 0.62 : 0.88));
      const grd = g.createLinearGradient(0, y, 0, y + S); grd.addColorStop(0, 'rgba(30,24,16,0)'); grd.addColorStop(1, 'rgba(30,24,16,0.28)');
      g.fillStyle = grd; g.fillRect(x, y, S, S);
    });
  });
}

/** Paint on the floor (white, alpha): 0 an arrow, 1 SLOW, 2 EXIT, 3 a P, then the bay numbers 1–12. */
function paintTex(lib) {
  return lib.canvas('hz-paint', 512, (g, w) => {
    const S = w / 4;
    g.clearRect(0, 0, w, w);
    for (let i = 0; i < 16; i++) {
      const x = (i % 4) * S; const y = Math.floor(i / 4) * S; const cx = x + S / 2; const cy = y + S / 2;
      g.fillStyle = 'rgba(235,235,228,0.92)'; g.textAlign = 'center'; g.textBaseline = 'middle';
      if (i === 0) { g.beginPath(); g.moveTo(cx, y + 10); g.lineTo(cx + 34, y + 54); g.lineTo(cx + 13, y + 54); g.lineTo(cx + 13, y + S - 10); g.lineTo(cx - 13, y + S - 10); g.lineTo(cx - 13, y + 54); g.lineTo(cx - 34, y + 54); g.closePath(); g.fill(); continue; }
      const t = ['', 'SLOW', 'EXIT', 'P'][i] || String(i - 3);
      g.font = `bold ${i < 4 ? 40 : 64}px Arial, sans-serif, "Noto Color Emoji"`; g.fillText(t, cx, cy);
    }
    // (worn: speckle the paint away)
    const r = (k) => { const s = Math.sin(k * 12.9898) * 43758.5453; return s - Math.floor(s); };
    g.globalCompositeOperation = 'destination-out';
    for (let k = 0; k < 2600; k++) { g.fillStyle = `rgba(0,0,0,${0.3 + r(k + 7) * 0.6})`; g.fillRect(r(k) * w, r(k + 1.3) * w, 2 + r(k + 2.1) * 3, 2 + r(k + 3.7) * 3); }
    g.globalCompositeOperation = 'source-over';
  }, { srgb: false });
}

/** Checker plate (a dock leveller, a drain's grating). */
function checkTex(lib) {
  return lib.canvas('hz-check', 128, (g, w) => {
    g.fillStyle = '#6e7276'; g.fillRect(0, 0, w, w);
    for (let y = 0; y < w; y += 16) for (let x = 0; x < w; x += 16) {
      g.save(); g.translate(x + 8, y + 8); g.rotate(((x + y) / 16) % 2 ? 0.7 : -0.7);
      g.fillStyle = '#9ba0a4'; g.fillRect(-5, -1.6, 10, 3.2); g.fillStyle = '#4a4e52'; g.fillRect(-5, 1.6, 10, 1); g.restore();
    }
  }, { repeat: true });
}

/** A noticeboard (cork, notices), a whiteboard (scribbles), a clock, a poster: an atlas of four. */
function boardTex(lib) {
  return lib.canvas('hz-boards', 512, (g, w) => {
    const S = w / 2;
    const r = (k) => { const s = Math.sin(k * 78.233) * 43758.5453; return s - Math.floor(s); };
    // cork
    g.fillStyle = '#a27a4a'; g.fillRect(0, 0, S, S); g.fillStyle = '#5a3f22'; g.fillRect(0, 0, S, 8); g.fillRect(0, S - 8, S, 8); g.fillRect(0, 0, 8, S); g.fillRect(S - 8, 0, 8, S);
    for (let k = 0; k < 9; k++) { const x = 18 + r(k) * (S - 90); const y = 18 + r(k + 9) * (S - 100); g.fillStyle = ['#f2efe4', '#f6e27a', '#cfe6f6', '#f2efe4'][k % 4]; g.save(); g.translate(x + 30, y + 40); g.rotate((r(k + 3) - 0.5) * 0.3); g.fillRect(-30, -40, 60, 80); g.fillStyle = 'rgba(40,40,60,0.55)'; for (let l = 0; l < 6; l++) g.fillRect(-24, -30 + l * 11, 48 - (l % 3) * 9, 2.5); g.fillStyle = '#c21d14'; g.beginPath(); g.arc(0, -36, 3.5, 0, TAU); g.fill(); g.restore(); }
    // whiteboard
    g.fillStyle = '#e9ebe8'; g.fillRect(S, 0, S, S); g.fillStyle = '#9da2a6'; g.fillRect(S, 0, S, 6); g.fillRect(S, S - 6, S, 6); g.fillRect(S, 0, 6, S); g.fillRect(2 * S - 6, 0, 6, S);
    g.strokeStyle = 'rgba(30,60,140,0.65)'; g.lineWidth = 2.5;
    for (let l = 0; l < 7; l++) { g.beginPath(); let x = S + 22; const y = 30 + l * 30; g.moveTo(x, y); while (x < S + 30 + r(l) * 180) { x += 6; g.lineTo(x, y + Math.sin(x * 0.8 + l) * 3); } g.stroke(); }
    g.strokeStyle = 'rgba(170,30,30,0.6)'; g.beginPath(); g.arc(S + 190, 170, 34, 0, TAU); g.stroke();
    g.fillStyle = 'rgba(200,200,200,0.4)'; g.fillRect(S + 30, 200, 120, 30); // (something wiped off)
    // a clock
    g.fillStyle = '#20201f'; g.beginPath(); g.arc(S / 2, S * 1.5, S * 0.47, 0, TAU); g.fill();
    g.fillStyle = '#f0eee6'; g.beginPath(); g.arc(S / 2, S * 1.5, S * 0.42, 0, TAU); g.fill();
    g.fillStyle = '#222'; for (let k = 0; k < 12; k++) { const a = (k / 12) * TAU; g.fillRect(S / 2 + Math.cos(a) * S * 0.36 - 3, S * 1.5 + Math.sin(a) * S * 0.36 - 3, 6, 6); }
    g.strokeStyle = '#111'; g.lineCap = 'round'; g.lineWidth = 9; g.beginPath(); g.moveTo(S / 2, S * 1.5); g.lineTo(S / 2 + 40, S * 1.5 - 52); g.stroke();
    g.lineWidth = 5; g.beginPath(); g.moveTo(S / 2, S * 1.5); g.lineTo(S / 2 - 8, S * 1.5 + 88); g.stroke();
    // a poster: SAFETY FIRST, a stick figure in a hard hat
    g.fillStyle = '#f2efe4'; g.fillRect(S, S, S, S); g.fillStyle = '#1f5fae'; g.fillRect(S, S, S, 60);
    g.fillStyle = '#f4f4f0'; g.font = 'bold 34px Arial, sans-serif, "Noto Color Emoji"'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('SAFETY FIRST', S * 1.5, S + 31);
    g.fillStyle = '#e8c21e'; g.beginPath(); g.arc(S * 1.5, S + 120, 34, Math.PI, 0); g.fill(); g.fillRect(S * 1.5 - 44, S + 118, 88, 8);
    g.strokeStyle = '#222'; g.lineWidth = 7; g.beginPath(); g.arc(S * 1.5, S + 146, 18, 0, TAU); g.moveTo(S * 1.5, S + 164); g.lineTo(S * 1.5, S + 210); g.moveTo(S * 1.5 - 30, S + 182); g.lineTo(S * 1.5 + 30, S + 182); g.stroke();
    g.fillStyle = '#333'; g.font = 'bold 18px Arial, sans-serif, "Noto Color Emoji"'; g.fillText('REPORT ALL HAZARDS', S * 1.5, S + 236);
  });
}

function hzProps(K) {
  const { onFace, faceYaw, spans, inHole, eachShelf, eachPillar, puddleMat, ceilingPipes, plate, cellLit, glowMaterial, hatchTex, wallPipe, valve, gauge, gaugeTex } = K;
  const GREYS = [[0.55, 0.57, 0.6], [0.5, 0.42, 0.34], [0.36, 0.38, 0.4], [0.62, 0.5, 0.18]];
  return {
    materials(T, lib, U) {
      const tex = (k, o = {}) => { const t = lib.get(k); return cellLit(new T.MeshStandardMaterial({ map: t.map, normalMap: t.normalMap, roughnessMap: t.roughnessMap, roughness: 1, vertexColors: true, ...o }), U); };
      const col = (c, o = {}) => cellLit(new T.MeshStandardMaterial({ color: c, roughness: 0.6, metalness: 0.2, vertexColors: true, ...o }), U);
      const decal = (o) => cellLit(new T.MeshStandardMaterial({ roughness: 0.8, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2, vertexColors: true, ...o }), U);
      const sign = (map, o = {}) => cellLit(new T.MeshStandardMaterial({ map, roughness: 0.6, vertexColors: true, ...o }), U);
      const hatch = hatchTex(lib);
      return {
        plain: { m: col(0xffffff, { metalness: 0.3, roughness: 0.55 }), shadow: true }, // (everything plain-coloured: HZ_PLAIN)
        pallet: { m: tex('pallet'), shadow: true },
        shrink: { m: tex('shrink'), shadow: true },
        cardboard: { m: tex('box', { roughness: 0.92 }), shadow: true },
        crate: { m: tex('crate'), shadow: true },
        pillar: { m: tex('pillar'), shadow: true },
        wall: { m: tex('wall'), shadow: true },
        concrete: { m: tex('ceiling') },
        ground: { m: tex('floor') },
        pipe: { m: tex('pipe', { metalness: 0.45 }), shadow: true },
        shutter: { m: tex('shutter', { metalness: 0.5 }) },
        trailer: { m: tex('painted', { metalness: 0.3 }) },
        guard: { m: cellLit(new T.MeshStandardMaterial({ map: hatch, roughness: 0.6, vertexColors: true }), U), shadow: true },
        hatch: { m: decal({ map: hatch }), order: 1 },
        plate: { m: decal({ map: checkTex(lib), metalness: 0.6, roughness: 0.45 }), order: 1 },
        line: { m: decal({ color: 0xc9a227, roughness: 0.75 }), order: 1 },
        white: { m: decal({ color: 0xd2d2c8 }), order: 1 },
        paint: { m: decal({ map: paintTex(lib), transparent: true, depthWrite: false }), order: 2 },
        dado: { m: decal({ color: 0x40586a, roughness: 0.7 }), order: 1 },
        carpet: { m: decal({ map: lib.get('carpetTile').map, roughness: 1 }), order: 1 },
        lino: { m: decal({ map: lib.get('lino').map, roughness: 0.5 }), order: 1 },
        signs: { m: sign(signsTex(lib)) },
        boards: { m: sign(boardTex(lib)) },
        aisle: { m: sign(lib.aisleSigns().tex, { side: T.DoubleSide }) },
        gauge: { m: sign(gaugeTex(lib), { roughness: 0.3 }) },
        curtain: { m: cellLit(new T.MeshStandardMaterial({ color: 0x9fb8ad, transparent: true, opacity: 0.5, roughness: 0.2, side: T.DoubleSide, depthWrite: false, vertexColors: true }), U), order: 3 },
        dark: { m: new T.MeshBasicMaterial({ color: 0x020202 }) },
        lens: { m: glowMaterial(T, U, lib.frost(), { gain: 3.8, knee: [0.35, 0.8], dim: [0.12, 0.12, 0.12] }) },
        exit: { m: glowMaterial(T, U, lib.exitSign(true), { gain: 2.4, dim: [0.25, 0.3, 0.26] }) },
        green: { m: glowMaterial(T, U, null, { color: 0x3dff6e, gain: 2.2, dim: [0.1, 0.3, 0.12] }) },
        redLamp: { m: glowMaterial(T, U, null, { color: 0xff2a1a, gain: 2.2, dim: [0.3, 0.06, 0.05] }) },
        puddle: { m: puddleMat(T, lib, U, 0x0b0c0d, 0.6), order: 1 },
      };
    },

    fixed(X) {
      wrapB(X, HZ_PLAIN);
      const { map, h, B } = X;
      const at = roomIndex(map); const { cols } = map;
      const kindAt = (c, r) => (M.inside(map, c, r) ? (at[r * cols + c] < 0 ? 'corridor' : map.rooms[at[r * cols + c]].kind) : null);
      const flat = (mat, x0, z0, x1, z1, y = 0.004, uv = [[0, 0], [1, 0], [1, 1], [0, 1]], col = [1, 1, 1]) => B.at(mat, (x0 + x1) / 2, (z0 + z1) / 2).quad([[x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1]], [0, 1, 0], uv, col);
      const flatUv = (mat, x, z, w, d, yaw, uv, y = 0.005) => {
        const cs = Math.cos(yaw); const sn = Math.sin(yaw);
        const P = (u, v) => [x + u * cs + v * sn, y, z - u * sn + v * cs];
        B.at(mat, x, z).quad([P(-w / 2, d / 2), P(w / 2, d / 2), P(w / 2, -d / 2), P(-w / 2, -d / 2)], [0, 1, 0], [[uv[0], uv[1]], [uv[2], uv[1]], [uv[2], uv[3]], [uv[0], uv[3]]]);
      };
      // pipes overhead, through everything, dripping where it's wet underneath
      ceilingPipes(X, { lines: 0.26, r: [0.035, 0.075], y: [2.76, 2.9], cols: GREYS, drip: 0.35 });
      // the puddles (the same ones the fx ripples)
      for (const p of puddlesOf(map)) {
        const ca = Math.cos(p.a) * p.rad; const sa = Math.sin(p.a) * p.rad; const y = 0.003;
        B.at('puddle', p.x, p.z).quad([[p.x - ca + sa, y, p.z - sa - ca], [p.x + ca + sa, y, p.z + sa - ca], [p.x + ca - sa, y, p.z + sa + ca], [p.x - ca - sa, y, p.z - sa + ca]], [0, 1, 0], [[0, 0], [1, 0], [1, 1], [0, 1]]);
      }
      // yellow lines along the racks
      eachShelf(map, (ax, x0, z0, len) => {
        for (const sg of [-1, 1]) {
          const off = 0.42 * sg; const w = 0.05;
          if (ax === 'x') flat('line', x0, z0 + off - w, x0 + len, z0 + off + w); else flat('line', x0 + off - w, z0, x0 + off + w, z0 + len);
        }
      });
      for (const rm of map.rooms) {
        const cellsIn = []; for (let r = rm.r0; r < rm.r0 + rm.h; r++) for (let c = rm.c0; c < rm.c0 + rm.w; c++) cellsIn.push([c, r]);
        // offices: carpet tiles; the break room: lino
        if (rm.kind === 'office' || rm.kind === 'break') for (const [c, r] of cellsIn) flat(rm.kind === 'office' ? 'carpet' : 'lino', c * C, r * C, (c + 1) * C, (r + 1) * C, 0.002, [[c * 2, r * 2], [c * 2 + 2, r * 2], [c * 2 + 2, r * 2 + 2], [c * 2, r * 2 + 2]]);
        // the halls and the loading bay: a yellow line round the walls (keep the walkway clear)
        if (rm.kind === 'racks' || rm.kind === 'dock') {
          for (let d = 0; d < 4; d++) for (const [c, r] of sideCells(rm, d)) {
            if (!wallAt(map, c, r, d) || (rm.kind === 'dock' && d === rm.out)) continue;
            const f = faceOf(c, r, d); const a = onFace(f, f.s0, 0, 0.62); const b = onFace(f, f.s1, 0, 0.66);
            flat('line', Math.min(a[0], b[0]), Math.min(a[2], b[2]), Math.max(a[0], b[0]), Math.max(a[2], b[2]), 0.0045);
          }
        }
        // high-bay lamps over the halls and the loading bay (on the corners of the cells, not over the racks)
        if (rm.kind === 'racks' || rm.kind === 'dock') {
          for (let vr = rm.r0 + 1; vr < rm.r0 + rm.h; vr++) {
            for (let vc = rm.c0 + 1; vc < rm.c0 + rm.w; vc++) {
              if ((vc + vr) % 2 || map.pillar[vr * (cols + 1) + vc]) continue;
              const shelfAt = [map.kindH[vr * cols + vc - 1], map.kindH[vr * cols + vc], map.kindV[(vr - 1) * (cols + 1) + vc], map.kindV[vr * (cols + 1) + vc]];
              const walls = [map.wallH[vr * cols + vc - 1], map.wallH[vr * cols + vc], map.wallV[(vr - 1) * (cols + 1) + vc], map.wallV[vr * (cols + 1) + vc]];
              if (walls.some((w, k) => w && shelfAt[k] === M.KIND.shelf)) continue;
              const x = vc * C; const z = vr * C;
              B.at('alu', x, z).cyl([x, 2.99, z], [x, 2.74, z], 0.12, { r2: 0.38, segs: 14 });
              B.at('steel', x, z).cyl([x, 3.0, z], [x, 2.9, z], 0.14, { segs: 8 });
              B.at('lens', x, z).cyl([x, 2.745, z], [x, 2.735, z], 0.36, { segs: 14, caps: true });
            }
          }
        }
        if (rm.kind === 'carpark') this.carPark(X, rm, flat, flatUv);
      }
      // the loading bays' doors and the car park's ramp (on the outside walls: those never come down)
      const rattle = rattlerOf(map);
      for (const k of map.hz.docks) if (!(map.exit && map.exit.c === k.c && map.exit.r === k.r)) dockDoor(X, k, k === rattle, flat);
      if (map.hz.ramp) ramp(X, map.hz.ramp, flat, flatUv);
      void h; void kindAt;
    },

    /** A car park's paint: bays down both long walls (a line between each, a T at its end, its number, a wheel stop), arrows
     *  down the drive, drains; sprinkler pipes over the bays; P signs on its pillars. */
    carPark(X, rm, flat, flatUv) {
      const { map, h, B } = X;
      const ax = rm.alongX; const L = ax ? rm.w : rm.h; const N = ax ? rm.h : rm.w;
      const cell = (k, j) => (ax ? [rm.c0 + k, rm.r0 + j] : [rm.c0 + j, rm.r0 + k]);
      let num = 1 + Math.floor(h(rm.c0, rm.r0, 3) * 20);
      for (const side of N >= 4 ? [0, 1] : []) {
        const d = ax ? (side ? 2 : 0) : (side ? 1 : 3); // (the long wall the bays face)
        for (let k = 0; k < L; k++) {
          const [c, r] = cell(k, side ? N - 1 : 0);
          if (!wallAt(map, c, r, d)) continue;
          const f = faceOf(c, r, d);
          // the line between this bay and the last, 4.8 m out from the wall, and the T at the end
          for (const s of [f.s0 + 0.02, f.s1 - 0.02]) {
            const a = onFace(f, s, 0, 0); const b = onFace(f, s, 0, 4.8);
            const w = 0.05;
            if (f.along === 'x') flat('white', a[0] - w, Math.min(a[2], b[2]), a[0] + w, Math.max(a[2], b[2]), 0.0042); else flat('white', Math.min(a[0], b[0]), a[2] - w, Math.max(a[0], b[0]), a[2] + w, 0.0042);
          }
          const t0 = onFace(f, f.s0, 0, 4.78); const t1 = onFace(f, f.s1, 0, 4.86);
          flat('white', Math.min(t0[0], t1[0]), Math.min(t0[2], t1[2]), Math.max(t0[0], t1[0]), Math.max(t0[2], t1[2]), 0.0043);
          // its number, painted near the front, and the wheel stop near the wall
          const mid = (f.s0 + f.s1) / 2;
          const p = onFace(f, mid, 0, 3.9);
          flatUv('paint', p[0], p[2], 0.7, 0.7, faceYaw(f) + Math.PI, UV4(4 + ((num - 1) % 12)), 0.0046);
          num++;
          const ws = onFace(f, mid, 0.06, 0.62);
          B.at('concrete', ws[0], ws[2]).box(ws[0], 0.06, ws[2], 1.6, 0.12, 0.16, { yaw: faceYaw(f), m: 1, col: [0.8, 0.8, 0.76] });
          B.at('yellow', ws[0], ws[2]).box(ws[0], 0.122, ws[2], 1.6, 0.004, 0.16, { yaw: faceYaw(f) });
        }
      }
      // arrows down the drive, one way round; a drain or two
      for (let k = 1; k < L - 1; k += 3) {
        const j = Math.floor(N / 2);
        const [c, r] = cell(k, j);
        const x = (c + 0.5) * C; const z = (r + 0.5) * C;
        const yaw = ax ? (k % 2 ? -Math.PI / 2 : Math.PI / 2) : (k % 2 ? 0 : Math.PI);
        flatUv('paint', x, z, 0.9, 1.6, yaw, UV4(0), 0.0046);
        if (h(c, r, 61) < 0.4) flatUv('paint', x + (ax ? 1.1 : 0), z + (ax ? 0 : 1.1), 1.0, 0.5, yaw + Math.PI / 2, UV4(1), 0.0046);
        if (h(c, r, 62) < 0.5) flat('plate', x - 0.3, z - 0.15 + 0.6, x + 0.3, z + 0.15 + 0.6, 0.0044, [[0, 0], [1.2, 0], [1.2, 0.6], [0, 0.6]], [0.45, 0.45, 0.45]);
      }
      // sprinkler pipes over the bays, a head every cell
      for (const j of N >= 4 ? [1, N - 2] : [Math.floor(N / 2)]) {
        const [c0, r0] = cell(0, j); const [c1, r1] = cell(L - 1, j);
        const a = [(c0 + (ax ? 0 : 0.5)) * C, 2.86, (r0 + (ax ? 0.5 : 0)) * C]; const b = [(c1 + (ax ? 1 : 0.5)) * C, 2.86, (r1 + (ax ? 0.5 : 1)) * C];
        for (let k = 0; k < L; k++) {
          const [c, r] = cell(k, j); const x = (c + 0.5) * C; const z = (r + 0.5) * C;
          const p0 = ax ? [c * C, 2.86, a[2]] : [a[0], 2.86, r * C]; const p1 = ax ? [(c + 1) * C, 2.86, a[2]] : [a[0], 2.86, (r + 1) * C];
          B.at('red', x, z).cyl(p0, p1, 0.028, { segs: 6 });
          B.at('red', x, z).cyl([ax ? x : a[0], 2.84, ax ? a[2] : z], [ax ? x : a[0], 2.76, ax ? a[2] : z], 0.012, { segs: 5 });
          B.at('alu', x, z).cyl([ax ? x : a[0], 2.76, ax ? a[2] : z], [ax ? x : a[0], 2.73, ax ? a[2] : z], 0.03, { segs: 6, caps: true });
          B.at('steel', x, z).cyl([ax ? x : a[0], 2.89, ax ? a[2] : z], [ax ? x : a[0], 3.0, ax ? a[2] : z], 0.006, { segs: 3 });
        }
        void b;
      }
    },

    walls(X) {
      wrapB(X, HZ_PLAIN);
      const { map, h, B } = X;
      const at = roomIndex(map); const { cols } = map;
      const kindAt = (c, r) => (M.inside(map, c, r) ? (at[r * cols + c] < 0 ? 'corridor' : map.rooms[at[r * cols + c]].kind) : null);
      const L = map.lift; const V = map.vault;
      const special = (c, r) => (L && ((c === L.c && r === L.r))) || (V && c === V.c && r === V.r);
      // (keep clear of the vault's switches too, as of the breakers)
      if (V) for (const run of X.runs) for (const s of V.switches) {
        const on = run.along === 'x' ? Math.abs(run.line - (s.z + (s.side === 0 ? -0.1 : s.side === 2 ? 0.1 : 0))) < 0.1 && (s.side === 0 || s.side === 2) : Math.abs(run.line - (s.x + (s.side === 3 ? -0.1 : s.side === 1 ? 0.1 : 0))) < 0.1 && (s.side === 1 || s.side === 3);
        if (on) { const p = run.along === 'x' ? s.x : s.z; if (p > run.s0 - 0.5 && p < run.s1 + 0.5) run.holes.push([p - 0.45, p + 0.45]); }
      }
      racksOf(X);
      // the pillars: concrete with a hazard band (car park: a P sign on two sides); the plant room's machines
      eachPillar(map, (x, z, id) => {
        const c = Math.min(map.cols - 1, Math.floor((x + 0.01) / C)); const r = Math.min(map.rows - 1, Math.floor((z + 0.01) / C));
        const k = kindAt(c, r);
        if (k === 'plant') { machine(X, x, z, id); return; }
        B.at('pillar', x, z).box(x, 1.5, z, 0.66, 3.0, 0.66, { m: 1.32, mv: 3.0, skip: ['top', 'bottom'] });
        if (k === 'carpark') for (const [nx, nz] of [[0, 1], [0, -1]]) {
          const f = { along: 'x', line: z + nz * 0.335, n: [nx, nz], holes: [] };
          plate(B, 'signs', f, x, 1.75, 0.34, 0.34, 0.004, UV4(10));
        }
      });
      // openings between places: a lintel over each (the corridors' doorways: a frame, and doors folded back against the
      // wall inside; the halls' wide openings: a hazard stripe under it and the box of a shutter rolled up into it)
      for (let r = 0; r < map.rows; r++) {
        for (let c = 0; c < map.cols; c++) {
          for (const d of [1, 2]) {
            const c2 = c + DIRS[d][0]; const r2 = r + DIRS[d][1];
            if (!M.inside(map, c2, r2) || wallAt(map, c, r, d) || special(c, r) || special(c2, r2)) continue;
            const a = at[r * cols + c]; const b = at[r2 * cols + c2];
            if (a === b) continue;
            opening(X, c, r, d, a < 0 ? null : map.rooms[a], b < 0 ? null : map.rooms[b]);
          }
        }
      }
      // what's on the walls, place by place
      for (const run of X.runs) {
        for (const [c, r] of run.cells) {
          if (special(c, r)) continue;
          const k0 = (run.along === 'x' ? c : r) * C; const s0 = Math.max(run.s0, k0); const s1 = Math.min(run.s1, k0 + C);
          if (s1 - s0 < 0.5) continue;
          dress(X, run, kindAt(c, r), c, r, s0, s1);
        }
        // a cable tray along the corridors, high up
        const k = kindAt(run.cells[0][0], run.cells[0][1]);
        if (k === 'corridor' && h(run.id, 5) < 0.5 && run.s1 - run.s0 > 1) {
          for (const [a, b] of spans(run.s0 + 0.05, run.s1 - 0.05, [], 0.4)) {
            const p = onFace(run, (a + b) / 2, 2.55, 0.16); const yaw = faceYaw(run);
            B.at('steel', p[0], p[2]).box(p[0], 2.52, p[2], b - a, 0.012, 0.3, { yaw });
            for (const o of [-0.14, 0.14]) { const q = onFace(run, (a + b) / 2, 2.56, 0.16 + o); B.at('steel', q[0], q[2]).box(q[0], 2.56, q[2], b - a, 0.08, 0.012, { yaw: run.along === 'x' ? 0 : Math.PI / 2 }); }
            for (let j = 0; j < 3; j++) { const ca = onFace(run, a, 2.55, 0.08 + j * 0.08); const cb = onFace(run, b, 2.55, 0.08 + j * 0.08); B.at('rubber', ca[0], ca[2]).cyl([ca[0], 2.545 + (j % 2) * 0.02, ca[2]], [cb[0], 2.545 + (j % 2) * 0.02, cb[2]], 0.022, { segs: 5 }); }
            for (let s = a + 0.4; s < b; s += 1.2) { const q = onFace(run, s, 2.7, 0.02); B.at('steel', q[0], q[2]).box(q[0], 2.66, q[2], 0.04, 0.24, 0.04, { yaw }); }
          }
        }
      }
      // the conveyors' frames (the belts and what's on them are the fx's)
      for (const belt of map.hz.belts) if (belt.cells.every(([c, r]) => wallAt(map, c, r, belt.side))) conveyor(X, belt);
    },
  };

  /** Racking on every shelf edge: blue uprights, orange beams, steel decks, a mesh back; pallets of shrink-wrapped loads,
   *  crates, drums and boxes on every level; an aisle sign hanging at the end of each row. */
  function racksOf(X) {
    const { map, h, B } = X;
    const RH = 2.92; const levels = [0.12, 1.0, 1.92];
    const uprights = new Set();
    eachShelf(map, (ax, x0, z0, len, id) => {
      const at2 = (s, y, d) => (ax === 'x' ? [x0 + s, y, z0 + d] : [x0 + d, y, z0 + s]);
      const yaw = ax === 'x' ? 0 : Math.PI / 2;
      const bt = (mat, p) => B.at(mat, p[0], p[2]);
      for (const s of [0, len]) {
        const key = `${at2(s, 0, 0)[0].toFixed(2)},${at2(s, 0, 0)[2].toFixed(2)}`;
        if (uprights.has(key)) continue;
        uprights.add(key);
        for (const d of [-0.27, 0.27]) { const p = at2(s, RH / 2, d); bt('upright', p).box(p[0], p[1], p[2], 0.07, RH, 0.07, { yaw, skip: ['bottom'] }); }
        for (const y of [0.7, 2.2]) { const p = at2(s, y, 0); bt('upright', p).box(p[0], p[1], p[2], 0.035, 0.035, 0.5, { yaw }); }
        const fp = at2(s, 0.15, 0); bt('guard', fp).box(fp[0], 0.15, fp[2], 0.16, 0.3, 0.66, { yaw, m: 0.6 }); // (a striped end guard)
      }
      for (const y of [...levels, RH - 0.06]) {
        for (const d of [-0.27, 0.27]) { const p = at2(len / 2, y, d); bt('beam', p).box(p[0], p[1], p[2], len - 0.07, 0.09, 0.05, { yaw }); }
        if (y > 0.5) { const p = at2(len / 2, y + 0.055, 0); bt('deck', p).box(p[0], p[1], p[2], len - 0.08, 0.02, 0.56, { yaw, skip: ['bottom'] }); }
      }
      { const p = at2(len / 2, RH / 2, 0); bt('back', p).box(p[0], p[1], p[2], len - 0.05, RH - 0.05, 0.02, { yaw }); }
      const slots = [[0, levels[1] - 0.06], [levels[1] + 0.07, levels[2] - 0.06], [levels[2] + 0.07, RH - 0.12]];
      slots.forEach(([y0, y1], li) => {
        for (const sg of [-1, 1]) {
          for (const k of [0, 1]) {
            const q = (n) => h(id, li * 10 + k * 3 + (sg > 0 ? 1 : 0), n);
            if (q(1) < 0.16) continue;
            const s = len * (k ? 0.75 : 0.25) + (q(2) - 0.5) * 0.1; const d = sg * 0.155;
            const room = y1 - y0; const tone = 0.62 + q(3) * 0.3;
            const pal = at2(s, y0 + 0.065, d);
            bt('pallet', pal).box(pal[0], pal[1], pal[2], 1.05, 0.13, 0.28, { yaw, col: [tone, tone, tone * 0.95], skip: ['bottom'] });
            const top = y0 + 0.13; const hh = Math.max(0.25, Math.min(room - 0.18, 0.45 + q(4) * 0.4));
            const kind = q(5);
            if (kind < 0.4) { const p = at2(s, top + hh / 2, d); bt('shrink', p).box(p[0], p[1], p[2], 1.0, hh, 0.27, { yaw, whole: true, col: [tone, tone, tone], skip: ['bottom'] }); } else if (kind < 0.62) {
              const p = at2(s, top + Math.min(hh, 0.7) / 2, d); bt('crate', p).box(p[0], p[1], p[2], 0.98, Math.min(hh, 0.7), 0.27, { yaw: yaw + (q(6) - 0.5) * 0.04, whole: true, col: [tone, tone, tone], skip: ['bottom'] });
            } else if (kind < 0.78) {
              const dh = Math.min(hh, 0.75);
              for (const o of q(7) < 0.5 ? [-0.25, 0.25] : [-0.33, 0, 0.33]) { const p = at2(s + o, top, d); bt('drum', p).cyl(p, [p[0], top + dh, p[2]], 0.13, { segs: 10, caps: true, col: [tone, tone, tone * 1.05] }); }
            } else {
              let y = top;
              for (let j = 0; j < 3 && y < top + hh - 0.18; j++) {
                const bh = 0.2 + q(8 + j) * 0.18; const bw = 0.9 - j * 0.12;
                const p = at2(s + (q(12 + j) - 0.5) * 0.12, y + bh / 2, d);
                bt('cardboard', p).box(p[0], p[1], p[2], bw, bh, 0.26, { yaw: yaw + (q(15 + j) - 0.5) * 0.1, whole: true, col: [tone, tone * 0.97, tone * 0.92], skip: ['bottom'] });
                y += bh;
              }
            }
          }
        }
      });
    });
    // aisle signs, hanging at the end of each row (both faces)
    let aisle = 0;
    eachShelf(map, (ax, x0, z0, len, id) => {
      const before = ax === 'x' ? map.kindH[id - 1] === M.KIND.shelf && map.wallH[id - 1] === 1 && x0 > 0.1 : map.kindV[id - 500_000 - (map.cols + 1)] === M.KIND.shelf && map.wallV[id - 500_000 - (map.cols + 1)] === 1 && z0 > 0.1;
      if (before) return;
      const y = 2.45; const uv = X.lib.aisleSigns().uv(aisle++ % 12);
      const p0 = ax === 'x' ? [x0 + 0.02, y, z0] : [x0, y, z0 + 0.02];
      const w = 0.5; const hh = 0.26;
      const P = ax === 'x' ? (u, v) => [p0[0], p0[1] + v * hh, p0[2] + u * w] : (u, v) => [p0[0] + u * w, p0[1] + v * hh, p0[2]];
      B.at('aisle', p0[0], p0[2]).quad([P(-0.5, -0.5), P(0.5, -0.5), P(0.5, 0.5), P(-0.5, 0.5)], ax === 'x' ? [-1, 0, 0] : [0, 0, -1], [[uv[0], uv[1]], [uv[2], uv[1]], [uv[2], uv[3]], [uv[0], uv[3]]]);
      B.at('steel', p0[0], p0[2]).cyl([p0[0], y + hh / 2, p0[2]], [p0[0], 3.0, p0[2]], 0.005, { segs: 3 });
      void len;
    });
  }

  /** A plant room's machine (where a pillar stands): a tank, a boiler or an air handler, piped up to the ceiling. */
  function machine(X, x, z, id) {
    const { h, B } = X;
    const t = h(id, 1);
    if (t < 0.4) {
      B.at('tank', x, z).cyl([x, 0.25, z], [x, 2.25, z], 0.42, { segs: 16, caps: true });
      B.at('tank', x, z).cyl([x, 2.25, z], [x, 2.45, z], 0.42, { r2: 0.2, segs: 16 });
      for (const [dx, dz] of [[-0.3, -0.3], [0.3, -0.3], [-0.3, 0.3], [0.3, 0.3]]) B.at('steel', x, z).box(x + dx, 0.13, z + dz, 0.06, 0.26, 0.06);
      B.at('pipe', x, z).cyl([x, 2.45, z], [x, 3.0, z], 0.07, { segs: 8, col: GREYS[0] });
      B.at('pipe', x, z).cyl([x + 0.42, 1.6, z], [x + 0.62, 1.6, z], 0.05, { segs: 8, col: GREYS[3] });
      B.at('pipe', x, z).cyl([x + 0.62, 1.6, z], [x + 0.62, 3.0, z], 0.05, { segs: 8, col: GREYS[3] });
      const f = { along: 'x', line: z + 0.43, n: [0, 1], holes: [] };
      gauge(B, f, x, 1.3, 0.0, 0.01);
    } else if (t < 0.7) {
      B.at('red', x, z).box(x, 0.95, z, 0.82, 1.9, 0.82, { col: [0.75, 0.75, 0.75] });
      B.at('steel', x, z).box(x, 0.6, z + 0.415, 0.5, 0.5, 0.01);
      B.at('pipe', x, z).cyl([x, 1.9, z], [x, 3.0, z], 0.12, { segs: 10, col: GREYS[2] });
      B.at('redLamp', x, z).box(x + 0.25, 1.55, z + 0.416, 0.05, 0.05, 0.005);
    } else {
      B.at('tank', x, z).box(x, 0.8, z, 0.9, 1.6, 0.78, { col: [0.86, 0.88, 0.86] });
      B.at('steel', x, z).box(x, 0.85, z + 0.395, 0.6, 0.6, 0.01, { col: [0.4, 0.4, 0.4] });
      B.at('alu', x, z).box(x, 2.3, z, 0.6, 1.4, 0.45, {});
    }
  }

  /** An opening between two places (a and b: rooms, or null for a corridor). */
  function opening(X, c, r, d, a, b) {
    const { map, h, B } = X;
    const hall = (a && a.hall) || (b && b.hall);
    const f = faceOf(c, r, d); // (the face on (c, r)'s side, at the line: d out of (c, r))
    const mid = (f.s0 + f.s1) / 2;
    const [dx, dz] = DIRS[d];
    const lx = (c + 0.5) * C + dx * C / 2; const lz = (r + 0.5) * C + dz * C / 2;
    const yaw = d % 2 ? Math.PI / 2 : 0;
    const y0 = hall ? 2.5 : 2.32;
    B.at('wall', lx, lz).box(lx, (y0 + 3.0) / 2, lz, C, 3.0 - y0, 0.24, { yaw, m: 3, mv: 3, v0: y0 });
    if (hall) {
      B.at('guard', lx, lz).box(lx, y0 - 0.05, lz, C, 0.1, 0.25, { yaw, m: 0.6 });
      B.at('steel', lx, lz).box(lx, 2.74, lz, C - 0.1, 0.4, 0.5, { yaw });
      return;
    }
    // a single doorway: a steel frame, and doors folded back flat against the wall inside the room (if it has a wall there)
    const along = d % 2 ? [0, 1] : [1, 0];
    for (const sg of [-1, 1]) {
      const jx = lx + along[0] * sg * (C / 2 - 0.16); const jz = lz + along[1] * sg * (C / 2 - 0.16);
      B.at('steel', jx, jz).box(jx, y0 / 2, jz, 0.07, y0, 0.3, { yaw });
    }
    B.at('steel', lx, lz).box(lx, y0 - 0.035, lz, C - 0.25, 0.07, 0.3, { yaw });
    const room = a && !a.hall ? [c, r, d] : b && !b.hall ? [c + dx, r + dz, (d + 2) % 4] : null;
    if (!room || h(c, r, d) < 0.25) return;
    const [rc, rr, rd] = room;
    // (the walls either side of the doorway, inside the room: the leaves fold back against those)
    const side = (rd + 1) % 4; const other = (rd + 3) % 4;
    for (const sd of [side, other]) {
      if (!wallAt(map, rc, rr, sd)) continue;
      const g = faceOf(rc, rr, sd);
      const sAt = rd === 0 || rd === 3 ? g.s0 + 0.12 : g.s1 - 0.12; // (the end of that wall by the doorway)
      const s = rd === 0 || rd === 3 ? sAt + 0.5 : sAt - 0.5;
      const p = onFace(g, s, 1.05, 0.03);
      B.at('door', p[0], p[2]).box(p[0], p[1], p[2], 0.98, 2.1, 0.045, { yaw: faceYaw(g), col: [0.92, 0.92, 0.92] });
      const w0 = onFace(g, s, 1.55, 0.054); B.at('glass', w0[0], w0[2]).box(w0[0], w0[1], w0[2], 0.22, 0.5, 0.004, { yaw: faceYaw(g) });
      const k0 = onFace(g, s + (rd === 0 || rd === 3 ? 0.36 : -0.36), 1.02, 0.06); B.at('alu', k0[0], k0[2]).box(k0[0], k0[1], k0[2], 0.1, 0.3, 0.012, { yaw: faceYaw(g) });
    }
  }

  /** What goes on a stretch of wall [s0, s1] of a run, in cell (c, r) of kind `kind`. */
  function dress(X, run, kind, c, r, s0, s1) {
    const { h, B } = X;
    const q = (n) => h(run.id + c * 31 + r * 17, n);
    const free = (s, half) => s - half > s0 + 0.08 && s + half < s1 - 0.08 && !inHole(run, s, half);
    const yaw = faceYaw(run);
    const signAt = (i, s, y, w = 0.36) => { if (free(s, w / 2)) plate(B, 'signs', run, s, y, w, w, 0.006, UV4(i)); };
    const mid = (s0 + s1) / 2;
    switch (kind) {
      case 'corridor': {
        if (q(1) < 0.16) { // an extinguisher point: the sign, and one on a bracket
          const s = mid + (q(2) - 0.5) * 0.6;
          if (free(s, 0.3)) {
            signAt(5, s, 1.75, 0.3);
            const p = onFace(run, s, 0.92, 0.12);
            B.at('red', p[0], p[2]).cyl([p[0], 0.62, p[2]], [p[0], 1.12, p[2]], 0.085, { segs: 10, caps: true });
            const b = onFace(run, s, 1.0, 0.02); B.at('steel', b[0], b[2]).box(b[0], b[1], b[2], 0.06, 0.08, 0.06, { yaw });
          }
        } else if (q(1) < 0.36) signAt([0, 1, 2, 3, 6, 7, 8, 9][Math.floor(q(3) * 8)], mid + (q(4) - 0.5) * 0.8, 1.7);
        if (q(5) < 0.12) { // a conduit and a switch box
          const s = s0 + 0.3 + q(6) * Math.max(0, s1 - s0 - 0.6);
          if (free(s, 0.12)) { const a = onFace(run, s, 1.3, 0.025); B.at('alu', a[0], a[2]).cyl(a, [a[0], 3.0, a[2]], 0.012, { segs: 5 }); B.at('steel', a[0], a[2]).box(a[0], 1.25, a[2], 0.09, 0.12, 0.05, { yaw }); }
        }
        break;
      }
      case 'office': case 'break': {
        if (q(1) < 0.5 && free(mid, 0.55)) plate(B, 'boards', run, mid, kind === 'break' ? 2.2 : 1.85, kind === 'break' ? 0.8 : 1.0, kind === 'break' ? 0.56 : 0.66, 0.008, kind === 'break' ? [0, 0.5, 0.5, 1] : q(7) < 0.5 ? [0, 0.5, 0.5, 1] : [0.5, 0.5, 1, 1]);
        else if (q(1) < 0.68 && free(mid, 0.18)) plate(B, 'boards', run, mid, 2.45, 0.3, 0.3, 0.008, [0, 0, 0.5, 0.5]);
        else if (kind === 'break' && q(1) < 0.85 && free(mid, 0.3)) plate(B, 'boards', run, mid, 2.15, 0.46, 0.46, 0.008, [0.5, 0, 1, 0.5]);
        if (q(2) < 0.35) signAt(kind === 'break' ? 12 : 13, s0 + 0.35, 2.1, 0.24);
        break;
      }
      case 'workshop': case 'store': {
        if (kind === 'workshop' && q(1) < 0.5 && free(mid, 0.6)) { // a tool board
          const p = onFace(run, mid, 1.55, 0.01);
          B.at('door', p[0], p[2]).box(p[0], p[1], p[2], 1.1, 0.7, 0.02, { yaw, col: [0.55, 0.42, 0.26] });
          for (let k = 0; k < 6; k++) { const t = onFace(run, mid - 0.42 + k * 0.17, 1.5 + (k % 2) * 0.12, 0.03); B.at('steel', t[0], t[2]).box(t[0], t[1], t[2], 0.03 + (k % 3) * 0.02, 0.22 + (k % 2) * 0.1, 0.02, { yaw }); }
        } else if (q(1) < 0.75) signAt(kind === 'store' ? 15 : 1, mid, 1.75, 0.3);
        break;
      }
      case 'plant': {
        const y = [0.45, 2.3, 2.6][Math.floor(q(1) * 3)];
        for (const [a, b] of spans(s0 + 0.05, s1 - 0.05, run.holes, 0.6)) wallPipe(B, 'pipe', run, a, b, y, 0.05 + q(2) * 0.04, GREYS[Math.floor(q(3) * GREYS.length)], (i, j) => h(run.id + i * 7, j));
        if (q(4) < 0.4 && free(mid, 0.2)) valve(B, run, mid, y, 0.07, 0.08);
        if (q(5) < 0.45 && free(mid + 0.5, 0.35)) { const p = onFace(run, mid + 0.5, 1.4, 0.11); B.at('tank', p[0], p[2]).box(p[0], p[1], p[2], 0.6, 0.8, 0.22, { yaw, col: [0.95, 0.97, 0.95] }); signAt(14, mid + 0.5, 1.4, 0.2); }
        break;
      }
      case 'racks': case 'dock': {
        if (q(1) < 0.3) signAt([0, 2, 9, 7, 3][Math.floor(q(2) * 5)], mid, 1.85);
        else if (q(1) < 0.42 && free(mid, 0.3)) { signAt(5, mid, 1.75, 0.3); const p = onFace(run, mid, 0.9, 0.12); B.at('red', p[0], p[2]).cyl([p[0], 0.6, p[2]], [p[0], 1.1, p[2]], 0.085, { segs: 10, caps: true }); }
        break;
      }
      case 'carpark': {
        // a painted band along the bottom of the wall, a white line on it, the bay number stencilled above; signs
        for (const [a, b] of spans(s0, s1, run.holes, 0.2)) {
          const p0 = onFace(run, a, 0, 0.004); const p1 = onFace(run, b, 0, 0.004); const p2 = onFace(run, b, 1.1, 0.004); const p3 = onFace(run, a, 1.1, 0.004);
          B.at('dado', p0[0], p0[2]).quad([p0, p1, p2, p3], [run.n[0], 0, run.n[1]], [[0, 0], [1, 0], [1, 1], [0, 1]]);
          const w0 = onFace(run, a, 1.1, 0.005); const w1 = onFace(run, b, 1.1, 0.005); const w2 = onFace(run, b, 1.16, 0.005); const w3 = onFace(run, a, 1.16, 0.005);
          B.at('white', w0[0], w0[2]).quad([w0, w1, w2, w3], [run.n[0], 0, run.n[1]], [[0, 0], [1, 0], [1, 1], [0, 1]]);
        }
        if (q(1) < 0.18) signAt(q(2) < 0.5 ? 10 : 11, mid, 1.9);
        break;
      }
      default:
    }
  }

  /** A loading bay's roller door in an outside wall (KIND.crate: the wall round it is drawn here): the door (shut, up
   *  with a trailer backed into it, or the one that rattles: the fx draws that one's curtain), rails and the barrel box,
   *  bumpers and striped guards, the leveller plate in the floor, a dock light, the traffic light, its number. */
  function dockDoor(X, k, rattles, flat) {
    const { map, B } = X;
    const f = faceOf(k.c, k.r, k.side);
    const yaw = faceYaw(f); const mid = (f.s0 + f.s1) / 2; const W = 2.0; const Hd = 2.5;
    const [dx, dz] = DIRS[k.side];
    const line = (s, y) => (f.along === 'x' ? [s, y, (k.r + 0.5) * C + dz * C / 2] : [(k.c + 0.5) * C + dx * C / 2, y, s]);
    // the wall round the opening
    for (const [a, b] of [[f.s0 - 0.12, mid - W / 2], [mid + W / 2, f.s1 + 0.12]]) { const p = line((a + b) / 2, 1.5); B.at('wall', p[0], p[2]).box(p[0], 1.5, p[2], b - a, 3.0, 0.24, { yaw: f.along === 'x' ? 0 : Math.PI / 2, m: 3, mv: 3 }); }
    { const p = line(mid, (Hd + 3) / 2); B.at('wall', p[0], p[2]).box(p[0], p[1], p[2], W, 3 - Hd, 0.24, { yaw: f.along === 'x' ? 0 : Math.PI / 2, m: 3, mv: 3, v0: Hd }); }
    // the curtain (shut), or up with the trailer beyond it
    const up = k.open ? 1.25 : 0;
    if (!rattles) {
      const a = onFace(f, mid - W / 2, up, 0.0); const b = onFace(f, mid + W / 2, up, 0.0); const c2 = onFace(f, mid + W / 2, Hd, 0.0); const d2 = onFace(f, mid - W / 2, Hd, 0.0);
      const flip = f.along === 'x' ? f.n[1] < 0 : f.n[0] > 0;
      B.at('shutter', a[0], a[2]).quad([a, b, c2, d2], [f.n[0], 0, f.n[1]], flip ? [[W / 3, up / 3], [0, up / 3], [0, Hd / 3], [W / 3, Hd / 3]] : [[0, up / 3], [W / 3, up / 3], [W / 3, Hd / 3], [0, Hd / 3]]);
      const bb = onFace(f, mid, up + 0.03, 0.03); B.at('steel', bb[0], bb[2]).box(bb[0], bb[1], bb[2], W, 0.06, 0.06, { yaw });
      if (!k.open) { const hd = onFace(f, mid, 0.9, 0.05); B.at('steel', hd[0], hd[2]).box(hd[0], hd[1], hd[2], 0.2, 0.04, 0.05, { yaw }); }
    }
    if (k.open) trailer(X, k, f, mid, W, up, line);
    for (const sg of [-1, 1]) {
      const rl = onFace(f, mid + sg * (W / 2 + 0.04), Hd / 2, 0.05); B.at('steel', rl[0], rl[2]).box(rl[0], rl[1], rl[2], 0.08, Hd, 0.1, { yaw });
      const bm = onFace(f, mid + sg * (W / 2 + 0.22), 0.3, 0.07); B.at('rubber', bm[0], bm[2]).box(bm[0], bm[1], bm[2], 0.26, 0.45, 0.14, { yaw });
      const gd = onFace(f, mid + sg * (W / 2 + 0.47), 0.6, 0.07); B.at('guard', gd[0], gd[2]).box(gd[0], gd[1], gd[2], 0.12, 1.2, 0.12, { yaw, m: 0.6 });
    }
    { const p = onFace(f, mid, Hd + 0.22, 0.2); B.at('steel', p[0], p[2]).box(p[0], p[1], p[2], W + 0.35, 0.42, 0.38, { yaw }); }
    plate(B, 'aisle', f, mid, 2.86, 0.4, 0.2, 0.012, X.lib.aisleSigns().uv(12 + ((k.n - 1) % 4)));
    // the leveller in the floor, its lip striped
    const p0 = onFace(f, mid - W / 2 + 0.05, 0, 0); const p1 = onFace(f, mid + W / 2 - 0.05, 0, 1.7);
    flat('plate', Math.min(p0[0], p1[0]), Math.min(p0[2], p1[2]), Math.max(p0[0], p1[0]), Math.max(p0[2], p1[2]), 0.005, [[0, 0], [3, 0], [3, 2.6], [0, 2.6]]);
    const h0 = onFace(f, mid - W / 2 + 0.05, 0, 1.6); const h1 = onFace(f, mid + W / 2 - 0.05, 0, 1.75);
    flat('hatch', Math.min(h0[0], h1[0]), Math.min(h0[2], h1[2]), Math.max(h0[0], h1[0]), Math.max(h0[2], h1[2]), 0.0055, [[0, 0], [8, 0], [8, 0.6], [0, 0.6]]);
    // the dock light on its arm, and the traffic light (green: one's in)
    const sl = k.n % 2 ? 1 : -1;
    const base = onFace(f, mid + sl * (W / 2 + 0.75), 2.05, 0.02); B.at('steel', base[0], base[2]).box(base[0], base[1], base[2], 0.12, 0.2, 0.04, { yaw });
    const arm = onFace(f, mid + sl * (W / 2 + 0.55), 2.0, 0.55); B.at('steel', base[0], base[2]).cyl(base, arm, 0.02, { segs: 6 });
    B.at('alu', arm[0], arm[2]).box(arm[0], arm[1] - 0.06, arm[2], 0.22, 0.16, 0.26, { yaw });
    B.at('lens', arm[0], arm[2]).box(arm[0], arm[1] - 0.142, arm[2], 0.18, 0.004, 0.22, { yaw });
    const tl = onFace(f, mid - sl * (W / 2 + 0.75), 1.7, 0.05); B.at('steel', tl[0], tl[2]).box(tl[0], tl[1], tl[2], 0.14, 0.32, 0.08, { yaw });
    const lit = onFace(f, mid - sl * (W / 2 + 0.75), k.open ? 1.62 : 1.78, 0.092); B.at(k.open ? 'green' : 'redLamp', lit[0], lit[2]).box(lit[0], lit[1], lit[2], 0.08, 0.08, 0.004, { yaw });
    void map;
  }

  /** A trailer backed up to an open door: its floor level with the dock, ribbed walls and roof, pallets left in it, dark at
   *  the far end; the black dock seal round the door; a striped bar across the opening (nobody goes out there). */
  function trailer(X, k, f, mid, W, up, line) {
    const { h, B } = X;
    const [dx, dz] = DIRS[k.side];
    const o = line(mid, 0);
    const P = (a, y, d) => (f.along === 'x' ? [o[0] + a, y, o[2] + dz * d] : [o[0] + dx * d, y, o[2] + a]);
    const n = [f.n[0], 0, f.n[1]];
    const D = 6.5; const Wt = 2.4; const Ht = 2.55;
    const dim = (d) => { const v = 0.24 * (1 - d / D) + 0.03; return [v, v, v * 1.02]; };
    for (let s = 0; s < D; s += 1.3) {
      const s1 = Math.min(D, s + 1.3);
      // (floor, two walls, roof, each 1.3 m long, darker further in)
      B.at('pallet', o[0], o[2]).quad([P(-Wt / 2, 0.002, s + 0.12), P(Wt / 2, 0.002, s + 0.12), P(Wt / 2, 0.002, s1 + 0.12), P(-Wt / 2, 0.002, s1 + 0.12)], [0, 1, 0], [[0, 0], [2, 0], [2, 1.3], [0, 1.3]], dim(s));
      for (const sg of [-1, 1]) B.at('trailer', o[0], o[2]).quad([P(sg * Wt / 2, 0, s + 0.12), P(sg * Wt / 2, 0, s1 + 0.12), P(sg * Wt / 2, Ht, s1 + 0.12), P(sg * Wt / 2, Ht, s + 0.12)], f.along === 'x' ? [-sg, 0, 0] : [0, 0, -sg], [[0, 0], [1.3, 0], [1.3, 2.5], [0, 2.5]], dim(s));
      B.at('trailer', o[0], o[2]).quad([P(-Wt / 2, Ht, s + 0.12), P(Wt / 2, Ht, s + 0.12), P(Wt / 2, Ht, s1 + 0.12), P(-Wt / 2, Ht, s1 + 0.12)], [0, -1, 0], [[0, 0], [2, 0], [2, 1.3], [0, 1.3]], dim(s));
    }
    B.at('dark', o[0], o[2]).quad([P(-Wt / 2, 0, D + 0.1), P(Wt / 2, 0, D + 0.1), P(Wt / 2, Ht, D + 0.1), P(-Wt / 2, Ht, D + 0.1)], [-n[0], 0, -n[2]], [[0, 0], [1, 0], [1, 1], [0, 1]]);
    // a pallet or two left in it
    for (let j = 0; j < 2; j++) {
      if (h(k.c, k.r, 40 + j) < 0.35) continue;
      const a = (j ? 0.55 : -0.55); const d = 1.4 + j * 1.6 + h(k.c, k.r, 42 + j) * 0.6;
      const p = P(a, 0.07, d); const tone = dim(d)[0] * 4;
      B.at('pallet', p[0], p[2]).box(p[0], 0.07, p[2], 1.0, 0.14, 1.1, { col: [tone, tone, tone] });
      const q = P(a, 0.14 + 0.5, d); B.at('shrink', q[0], q[2]).box(q[0], q[1], q[2], 0.95, 1.0, 1.05, { whole: true, col: [tone, tone, tone] });
    }
    // the seal round the opening, outside
    for (const sg of [-1, 1]) { const p = P(sg * (W / 2 + 0.1), Ht / 2, 0.25); B.at('rubber', p[0], p[2]).box(p[0], p[1], p[2], 0.2, Ht, 0.26, { yaw: f.along === 'x' ? 0 : Math.PI / 2 }); }
    // a striped bar across it, on two posts, at waist height
    const yaw = faceYaw(f);
    const bar = onFace(f, mid, 0.95, 0.12); B.at('guard', bar[0], bar[2]).box(bar[0], bar[1], bar[2], W - 0.1, 0.1, 0.08, { yaw, m: 0.6 });
    for (const sg of [-1, 1]) { const p = onFace(f, mid + sg * (W / 2 - 0.1), 0.5, 0.12); B.at('yellow', p[0], p[2]).box(p[0], p[1], p[2], 0.07, 1.0, 0.07, { yaw }); }
    void up;
  }

  /** The car park's ramp, out through its outside wall (two cells' worth: KIND.crate): concrete, up (or down) to a
   *  level that's closed off, its far end dark; a kerb, a barrier and a sign across its mouth, a lintel and bollards. */
  function ramp(X, rp, flat, flatUv) {
    const { B } = X;
    const [c0, r0] = rp.cells[0]; const [c1, r1] = rp.cells[1];
    const f0 = faceOf(c0, r0, rp.side); const f1 = faceOf(c1, r1, rp.side);
    const sA = Math.min(f0.s0, f1.s0); const sB = Math.max(f0.s1, f1.s1); const mid = (sA + sB) / 2; const W = sB - sA - 0.4;
    const [dx, dz] = DIRS[rp.side];
    const lineAt = f0.along === 'x' ? (r0 + 0.5) * C + dz * C / 2 : (c0 + 0.5) * C + dx * C / 2;
    const P = (a, y, d) => (f0.along === 'x' ? [mid + a, y, lineAt + dz * d] : [lineAt + dx * d, y, mid + a]);
    const yawL = f0.along === 'x' ? 0 : Math.PI / 2;
    const D = 9; const rise = rp.up ? 2.6 : -2.6;
    const yAt = (d) => (d <= 0.3 ? 0 : ((d - 0.3) / (D - 0.3)) * rise);
    const dim = (d) => { const v = 0.2 * (1 - d / D) ** 1.5 + 0.025; return [v, v, v]; };
    const along = f0.along === 'x';
    // the wall stubs at its sides and a lintel over it (MAX HEADROOM in stripes)
    for (const [a, b] of [[sA - 0.12, sA + 0.2], [sB - 0.2, sB + 0.12]]) { const p = P((a + b) / 2 - mid, 1.5, 0); B.at('wall', p[0], p[2]).box(p[0], 1.5, p[2], b - a, 3.0, 0.24, { yaw: yawL, m: 3, mv: 3 }); }
    { const p = P(0, 2.75, 0); B.at('wall', p[0], p[2]).box(p[0], 2.75, p[2], W, 0.5, 0.24, { yaw: yawL, m: 3, mv: 3, v0: 2.5 }); }
    { const p = onFace(f0, mid, 2.42, 0.0); B.at('guard', p[0], p[2]).box(p[0], p[1], p[2], W, 0.16, 0.26, { yaw: yawL, m: 0.6 }); }
    // the ramp, its walls and its roof, in slices
    for (let d = 0; d < D; d += 0.75) {
      const d1 = Math.min(D, d + 0.75); const ya = yAt(d); const yb = yAt(d1);
      const ca = rp.up ? ya + 3.0 : Math.min(3.0, ya + 3.0); const cb = rp.up ? yb + 3.0 : Math.min(3.0, yb + 3.0);
      const nrm = [0, 1, 0];
      B.at('ground', ...[P(0, 0, d)[0], P(0, 0, d)[2]]).quad([P(-W / 2, ya, d), P(W / 2, ya, d), P(W / 2, yb, d1), P(-W / 2, yb, d1)], nrm, along ? [[0, d / 3], [W / 3, d / 3], [W / 3, d1 / 3], [0, d1 / 3]] : [[d / 3, 0], [d / 3, W / 3], [d1 / 3, W / 3], [d1 / 3, 0]], dim(d));
      for (const sg of [-1, 1]) {
        B.at('concrete', P(sg * W / 2, 0, d)[0], P(sg * W / 2, 0, d)[2]).quad([P(sg * W / 2, Math.min(ya, yb) - 0.5, d), P(sg * W / 2, Math.min(ya, yb) - 0.5, d1), P(sg * W / 2, cb, d1), P(sg * W / 2, ca, d)], along ? [-sg, 0, 0] : [0, 0, -sg], [[0, 0], [0.75 / 2.4, 0], [0.75 / 2.4, 1.2], [0, 1.2]], dim(d));
        B.at('line', P(sg * (W / 2 - 0.3), 0, d)[0], P(sg * (W / 2 - 0.3), 0, d)[2]).quad([P(sg * (W / 2 - 0.36), ya + 0.006, d), P(sg * (W / 2 - 0.24), ya + 0.006, d), P(sg * (W / 2 - 0.24), yb + 0.006, d1), P(sg * (W / 2 - 0.36), yb + 0.006, d1)], [0, 1, 0], [[0, 0], [1, 0], [1, 1], [0, 1]], dim(d).map((v) => v * 2.5));
      }
      B.at('concrete', P(0, 0, d)[0], P(0, 0, d)[2]).quad([P(-W / 2, ca, d), P(W / 2, ca, d), P(W / 2, cb, d1), P(-W / 2, cb, d1)], [0, -1, 0], [[0, 0], [W / 2.4, 0], [W / 2.4, 0.3], [0, 0.3]], dim(d));
      if (Math.floor(d / 0.75) % 4 === 1) { const lp = P(0, (ca + cb) / 2 - 0.05, (d + d1) / 2); B.at('lens', lp[0], lp[2]).box(lp[0], lp[1], lp[2], 0.15, 0.04, 1.2, { yaw: yawL + Math.PI / 2 }); }
      if (Math.floor(d / 0.75) % 4 === 2 && d > 1) { const ap = P(0, 0, (d + d1) / 2); const cs = Math.cos(yawL); void cs; B.at('paint', ap[0], ap[2]).quad([P(-0.45, ya + 0.006, d), P(0.45, ya + 0.006, d), P(0.45, yb + 0.006, d1), P(-0.45, yb + 0.006, d1)], [0, 1, 0], ((u) => (rp.up ? [[u[0], u[1]], [u[2], u[1]], [u[2], u[3]], [u[0], u[3]]] : [[u[2], u[3]], [u[0], u[3]], [u[0], u[1]], [u[2], u[1]]]))(UV4(0)), [0.6, 0.6, 0.6]); }
    }
    B.at('dark', P(0, 0, D)[0], P(0, 0, D)[2]).quad([P(-W / 2, yAt(D) - 0.6, D), P(W / 2, yAt(D) - 0.6, D), P(W / 2, yAt(D) + 3.2, D), P(-W / 2, yAt(D) + 3.2, D)], [-dx, 0, -dz], [[0, 0], [1, 0], [1, 1], [0, 1]]);
    // across its mouth: a kerb, the barrier arm on its posts, LEVEL CLOSED, bollards either side
    const yawF = faceYaw(f0);
    { const p = onFace(f0, mid, 0.08, 0.05); B.at('concrete', p[0], p[2]).box(p[0], 0.08, p[2], W, 0.16, 0.34, { yaw: yawF }); B.at('yellow', p[0], p[2]).box(p[0], 0.162, p[2], W, 0.004, 0.34, { yaw: yawF }); }
    { const p = onFace(f0, mid, 1.0, 0.12); B.at('guard', p[0], p[2]).box(p[0], 1.0, p[2], W - 0.3, 0.09, 0.09, { yaw: yawF, m: 0.8 }); }
    for (const sg of [-1, 1]) {
      const p = onFace(f0, mid + sg * (W / 2 - 0.12), 0.55, 0.12); B.at('red', p[0], p[2]).box(p[0], p[1], p[2], 0.14, 1.1, 0.14, { yaw: yawF, col: [0.9, 0.9, 0.9] });
      const bl = onFace(f0, mid + sg * (W / 2 + 0.05), 0, 0.35); B.at('yellow', bl[0], bl[2]).cyl(bl, [bl[0], 0.95, bl[2]], 0.09, { segs: 10, caps: true });
    }
    plate(B, 'signs', f0, mid, 1.55, 0.5, 0.5, 0.13, UV4(6));
    flatUv('paint', ...[onFace(f0, mid, 0, 1.4)[0], onFace(f0, mid, 0, 1.4)[2]], 1.4, 0.7, yawF + Math.PI, UV4(2), 0.0046);
  }

  /** A conveyor's frame along its wall: two side rails, legs, rollers under the belt, and a hatch with a strip curtain in
   *  the wall at each end (the belt's surface and the boxes on it: fx). */
  function conveyor(X, belt) {
    const { B } = X;
    const ln = beltLine(belt);
    const yaw = Math.atan2(ln.nx, ln.nz);
    const P = (s, y, d) => [ln.x0 + ln.ax[0] * s + ln.nx * d, y, ln.z0 + ln.ax[1] * s + ln.nz * d];
    const L = ln.len; const Y = BELT.y;
    for (const d of [BELT.d0, BELT.d1]) {
      const a = P(0, Y, d); const b = P(L, Y, d); const mid = P(L / 2, Y, d);
      B.at('steel', mid[0], mid[2]).box(mid[0], Y, mid[2], L, 0.11, 0.04, { yaw, col: [0.25, 0.42, 0.3] });
      void a; void b;
    }
    for (let s = 0.35; s < L - 0.2; s += 1.25) for (const d of [BELT.d0 + 0.03, BELT.d1 - 0.03]) { const p = P(s, Y / 2, d); B.at('steel', p[0], p[2]).box(p[0], Y / 2, p[2], 0.05, Y, 0.05, { yaw }); }
    for (let s = 0.12; s < L - 0.05; s += 0.3) { const a = P(s, Y - 0.07, BELT.d0 + 0.02); const b = P(s, Y - 0.07, BELT.d1 - 0.02); B.at('alu', a[0], a[2]).cyl(a, b, 0.025, { segs: 5 }); }
    // the hatches at its ends (in the walls across its ends), black inside, a curtain of plastic strips
    for (const [s, sg] of [[0, 1], [L, -1]]) {
      const w = BELT.d1 - BELT.d0 + 0.1; const hh = 0.62; const dm = (BELT.d0 + BELT.d1) / 2;
      const c = P(s + sg * 0.004, Y + hh / 2 - 0.05, dm);
      const across = ln.ax[0] !== 0 ? 0 : 1; void across;
      const yawW = Math.atan2(ln.ax[0] * sg, ln.ax[1] * sg);
      B.at('dark', c[0], c[2]).box(c[0], c[1], c[2], w, hh, 0.004, { yaw: yawW });
      const fr = P(s + sg * 0.02, Y + hh - 0.02, dm); B.at('steel', fr[0], fr[2]).box(fr[0], fr[1], fr[2], w + 0.12, 0.08, 0.04, { yaw: yawW });
      for (const e of [-1, 1]) { const q = P(s + sg * 0.02, Y + hh / 2 - 0.05, dm + e * (w / 2 + 0.04)); B.at('steel', q[0], q[2]).box(q[0], q[1], q[2], 0.06, hh + 0.05, 0.04, { yaw: yawW }); }
      for (let j = 0; j < 6; j++) { const q = P(s + sg * 0.03, Y + hh / 2 - 0.04, dm - w / 2 + (j + 0.5) * (w / 6)); B.at('curtain', q[0], q[2]).box(q[0], q[1], q[2], w / 6 - 0.01, hh - 0.1, 0.004, { yaw: yawW }); }
    }
  }
}

/** The plain colours (wrapB): racking, steel, paint, rubber, the plant room's tanks… */
const HZ_PLAIN = { beam: 0xd2641c, upright: 0x2b5c9a, deck: 0x5a5d5f, back: 0x2c2e2f, drum: 0x2b57a6, steel: 0x33373b, alu: 0x9aa0a5, red: 0xb3221a, yellow: 0xd9a514, rubber: 0x151515, tank: 0x7d8a86, door: 0x5d6f7c, glass: 0x0c1218, valve: 0xa3201a };

/**
 * Plain-coloured things share one material (a colour per vertex: fewer meshes, fewer draw calls): every batch asked for
 * by one of these names goes into 'plain', tinted that colour (or into another material, tinted: [name, colour]).
 */
function wrapB(X, PLAIN) {
  if (X.B.raw) return;
  const raw = X.B; const cols = {};
  const into = {};
  for (const [k, v] of Object.entries(PLAIN)) { const [to, hex] = Array.isArray(v) ? v : ['plain', v]; const c = new X.T.Color(hex); cols[k] = [c.r, c.g, c.b]; into[k] = to; }
  const mul = (a, b) => [a[0] * b[0], a[1] * b[1], a[2] * b[2]];
  X.B = {
    raw, flush: (...a) => raw.flush(...a),
    at(mat, x, z) {
      const base = cols[mat]; const b = raw.at(base ? into[mat] : mat, x, z);
      if (!base) return b;
      return {
        box: (x1, y, z1, sx, sy, sz, o = {}) => b.box(x1, y, z1, sx, sy, sz, { ...o, col: mul(o.col || [1, 1, 1], base) }),
        cyl: (a, b2, r, o = {}) => b.cyl(a, b2, r, { ...o, col: mul(o.col || [1, 1, 1], base) }),
        quad: (p, n, uv, c = [1, 1, 1], vn = null) => b.quad(p, n, uv, mul(c, base), vn),
      };
    },
  };
}

/** The conveyors: how high the belt runs, and how far out from the wall its two edges are. */
const BELT = { y: 0.82, d0: 0.06, d1: 0.56, speed: 0.55 };

/** The shut roller door that rattles now and then (the fx draws its curtain; the props leave it out), or null. */
export function rattlerOf(map) {
  const shut = map.hz ? map.hz.docks.filter((k) => !k.open && !(map.exit && map.exit.c === k.c && map.exit.r === k.r)) : [];
  return shut.length ? shut[Math.floor(hash2(map.seed % 9973, 5, 17) * shut.length)] : null;
}

// ------------------------------------------------------------------ special effects
/** A belt's rubber, with cleats (it scrolls along). */
function beltTex(lib) {
  return lib.canvas('hz-belt', [64, 128], (g, w, h) => {
    g.fillStyle = '#1c1d1e'; g.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 32) { g.fillStyle = '#3a3c3e'; g.fillRect(2, y, w - 4, 5); g.fillStyle = '#0c0c0c'; g.fillRect(2, y + 5, w - 4, 2); }
    g.fillStyle = '#2b2c2d'; g.fillRect(0, 0, 3, h); g.fillRect(w - 3, 0, 3, h);
  }, { repeat: true });
}

/** A ripple (alpha: a soft ring). */
function ringTex(lib) {
  return lib.canvas('hz-ring', 64, (g, w) => {
    g.clearRect(0, 0, w, w);
    const grd = g.createRadialGradient(w / 2, w / 2, w * 0.38, w / 2, w / 2, w * 0.48);
    grd.addColorStop(0, 'rgba(255,255,255,0)'); grd.addColorStop(0.6, 'rgba(255,255,255,0.7)'); grd.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grd; g.fillRect(0, 0, w, w);
  }, { srgb: false });
}

/**
 * The Habitable Zone's moving parts: the conveyors (the belt runs, boxes ride it in through one hatch and out through
 * the other, a rattle and a hum near them), the roller door that rattles now and then (as if something's out there:
 * the same moment for everyone), and drips from the ceiling landing in the puddles (a drop, a ripple, a plink).
 * Nothing's done for what's far away; nothing's made while it runs.
 */
function hzFx(F) {
  const { T, map, U, lib, root } = F;
  const meshes = [];
  const add = (m) => { root.add(m); meshes.push(m); return m; };
  const A = () => (F.audio && F.audio.ctx ? F.audio : null);
  const cam = () => { const c = F.camera(); return c ? c.position : null; };
  // ---- the conveyors
  const belts = map.hz.belts.map((b) => ({ b, ln: beltLine(b) }));
  const bt = beltTex(lib); bt.wrapS = bt.wrapT = T.RepeatWrapping;
  const pos = []; const uv = []; const idx = [];
  for (const { b, ln } of belts) {
    const P = (s, d) => [ln.x0 + ln.ax[0] * s + ln.nx * d, BELT.y + 0.06, ln.z0 + ln.ax[1] * s + ln.nz * d];
    const base = pos.length / 3;
    for (const [s, d, u] of [[0, BELT.d0 + 0.03, 0], [ln.len, BELT.d0 + 0.03, 0], [ln.len, BELT.d1 - 0.03, 1], [0, BELT.d1 - 0.03, 1]]) { pos.push(...P(s, d)); uv.push(u, (s * b.dir) / 0.5); }
    // (wound to face up, whichever way the wall runs)
    const e1 = [pos[base * 3 + 3] - pos[base * 3], pos[base * 3 + 5] - pos[base * 3 + 2]]; const e2 = [pos[base * 3 + 9] - pos[base * 3], pos[base * 3 + 11] - pos[base * 3 + 2]];
    if (e1[1] * e2[0] - e1[0] * e2[1] > 0) idx.push(base, base + 1, base + 2, base, base + 2, base + 3); else idx.push(base, base + 2, base + 1, base, base + 3, base + 2);
  }
  let beltMesh = null;
  if (belts.length) {
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
    g.setAttribute('normal', new T.Float32BufferAttribute(new Array(pos.length).fill(0).map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
    g.setIndex(idx); g.computeBoundingSphere();
    beltMesh = add(new T.Mesh(g, F.cellLit(new T.MeshStandardMaterial({ map: bt, roughness: 0.85 }), U)));
    beltMesh.receiveShadow = true;
  }
  // the boxes riding them: one instanced mesh, boxes of three sizes a metre or so apart
  const riders = [];
  for (const { b, ln } of belts) {
    const n = Math.max(2, Math.floor(ln.len / 1.15));
    for (let k = 0; k < n; k++) riders.push({ b, ln, ph: (k + F.hash(b.k, k, map.seed % 997) * 0.5) / n, sx: 0.3 + F.hash(b.k, k, 2) * 0.16, sy: 0.18 + F.hash(b.k, k, 3) * 0.16, sz: 0.28 + F.hash(b.k, k, 4) * 0.12, tw: (F.hash(b.k, k, 5) - 0.5) * 0.3 });
  }
  let boxes = null;
  if (riders.length) {
    const box = lib.get('box');
    const geo = new T.BoxGeometry(1, 1, 1); geo.translate(0, 0.5, 0);
    boxes = add(new T.InstancedMesh(geo, F.cellLit(new T.MeshStandardMaterial({ map: box.map, normalMap: box.normalMap, roughness: 0.9 }), U), riders.length));
    boxes.frustumCulled = false; boxes.castShadow = true; boxes.instanceMatrix.setUsage(T.DynamicDrawUsage);
  }
  const m4 = new T.Matrix4(); const q = new T.Quaternion(); const v3 = new T.Vector3(); const sc = new T.Vector3(); const up = new T.Vector3(0, 1, 0);
  const hide = new T.Matrix4().makeScale(0, 0, 0);
  // ---- the roller door that rattles
  const rk = rattlerOf(map);
  let door = null;
  if (rk) {
    const f = faceOf(rk.c, rk.r, rk.side); const mid = (f.s0 + f.s1) / 2; const W = 2.0; const Hd = 2.5;
    const grp = new T.Group();
    const sh = lib.get('shutter');
    const mat = F.cellLit(new T.MeshStandardMaterial({ map: sh.map, normalMap: sh.normalMap, roughnessMap: sh.roughnessMap, roughness: 1, metalness: 0.5 }), U);
    const geo = new T.PlaneGeometry(W, Hd); const uvs = geo.attributes.uv; for (let i = 0; i < uvs.count; i++) uvs.setXY(i, uvs.getX(i) * (W / 3), uvs.getY(i) * (Hd / 3));
    const curtain = new T.Mesh(geo, mat); curtain.position.set(0, Hd / 2, 0); grp.add(curtain);
    const barMat = F.cellLit(new T.MeshStandardMaterial({ color: 0x33373b, metalness: 0.6, roughness: 0.45 }), U);
    const bar = new T.Mesh(new T.BoxGeometry(W, 0.06, 0.06), barMat); bar.position.set(0, 0.03, 0.03); grp.add(bar);
    const p = onFaceOf(f, mid, 0, 0.004);
    grp.position.set(p[0], 0, p[2]); grp.rotation.y = Math.atan2(f.n[0], f.n[1]);
    add(grp);
    const every = 21_000 + F.hash(map.seed % 997, 31) * 24_000;
    door = { grp, curtain, f, at: [p[0], 1.3, p[2]], every, off: F.hash(map.seed % 997, 32) * every, last: -1, n: [f.n[0], f.n[1]] };
  }
  // ---- drips into the puddles
  const pud = puddlesOf(map).filter((p) => p.drip);
  const period = pud.map((p) => 2.8 + F.hash(p.k, 7, map.seed % 997) * 4.5);
  const phase = pud.map((p) => F.hash(p.k, 8, map.seed % 997) * 10);
  const lastCycle = new Int32Array(pud.length).fill(-1);
  const ripples = pud.length ? F.sprites(ringTex(lib), 40, { flat: true, order: 2 }) : null;
  const drops = pud.length ? F.sprites(lib.dot(), 24, { order: 2 }) : null;
  if (ripples) add(ripples.mesh);
  if (drops) add(drops.mesh);
  // ---- sound: a hum and a rattle near the nearest conveyor
  let hum = null;
  const humOn = (a) => {
    const c = a.ctx; const src = a.loop(a.brown); const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 180; bp.Q.value = 1.2;
    const g = c.createGain(); g.gain.value = 0; const pan = a.panner([0, 0, 0]);
    src.connect(bp).connect(g).connect(pan); pan.connect(a.master);
    return { src, g, pan, tickAt: 0 };
  };
  return {
    door, // (the rattling door's schedule: for a test to look at it mid-rattle)
    update(dt, now) {
      const cp = cam(); if (!cp) return;
      const t = now / 1000; const fun = F.fun(); const a = A();
      // the belts: the rubber runs, the boxes ride along
      if (beltMesh) bt.offset.y = -((t * BELT.speed) / 0.5) % 1;
      let near = null; let nd = Infinity;
      if (boxes) {
        riders.forEach((rd, i) => {
          const { ln, b } = rd;
          const cx = (ln.x0 + ln.x1) / 2; const cz = (ln.z0 + ln.z1) / 2;
          const d = Math.hypot(cx - cp.x, cz - cp.z) - ln.len / 2;
          if (d < nd) { nd = d; near = rd; }
          if (d > 32 || !b.cells.every(([c, r]) => wallAt(map, c, r, b.side))) { boxes.setMatrixAt(i, hide); return; }
          const span = ln.len + 0.6;
          let s = (((t * BELT.speed) / span + rd.ph) % 1) * span - 0.3;
          if (b.dir < 0) s = ln.len - s;
          const dm = (BELT.d0 + BELT.d1) / 2;
          v3.set(ln.x0 + ln.ax[0] * s + ln.nx * dm, BELT.y + 0.062, ln.z0 + ln.ax[1] * s + ln.nz * dm);
          q.setFromAxisAngle(up, Math.atan2(ln.nx, ln.nz) + rd.tw);
          m4.compose(v3, q, sc.set(rd.sx, rd.sy, rd.sz));
          boxes.setMatrixAt(i, m4);
        });
        boxes.instanceMatrix.needsUpdate = true;
      }
      if (a && near) {
        if (!hum) hum = humOn(a);
        const ln = near.ln; const s = Math.max(0, Math.min(ln.len, (cp.x - ln.x0) * ln.ax[0] + (cp.z - ln.z0) * ln.ax[1]));
        const at = [ln.x0 + ln.ax[0] * s + ln.nx * 0.3, 0.9, ln.z0 + ln.ax[1] * s + ln.nz * 0.3];
        a.placeNode(hum.pan, at);
        const loud = nd < 14 ? (1 - nd / 14) * (1 - F.muffle(at) * 0.6) : 0;
        hum.g.gain.setTargetAtTime(loud * (fun ? 0.25 : 0.55), a.ctx.currentTime, 0.3);
        if (loud > 0.1 && now > hum.tickAt) { // (a roller knocking, a box bumping the guide)
          hum.tickAt = now + 300 + Math.random() * 900;
          if (fun) a.tone({ type: 'triangle', freq: [660, 784, 880, 988][Math.floor(Math.random() * 4)], gain: 0.02 * loud, dur: 0.12, pos: at, ref: 3 });
          else a.noise({ type: 'bandpass', freq: 900 + Math.random() * 1400, Q: 4, gain: 0.07 * loud, dur: 0.03, pos: at, ref: 3, muffle: F.muffle(at) });
        }
      }
      // the roller door: still, then rattling hard for a second and a half (the same moment for everyone)
      if (door) {
        const k = Math.floor((now + door.off) / door.every); const ph = ((now + door.off) % door.every) / 1000;
        const len = 1.6; const on = ph < len;
        const env = on ? Math.sin((ph / len) * Math.PI) : 0;
        const d = Math.hypot(door.at[0] - cp.x, door.at[2] - cp.z);
        // (it judders in and out as if something's shaking it from the other side, and bulges at the bottom)
        door.curtain.position.z = env * (0.035 + 0.06 * Math.abs(Math.sin(ph * 9))) * (0.6 + 0.4 * Math.sin(ph * 57));
        door.curtain.position.y = 1.25 + env * 0.015 * Math.sin(ph * 83);
        door.curtain.rotation.x = -env * (0.03 + 0.03 * Math.sin(ph * 31));
        if (on && k !== door.last) {
          door.last = k;
          if (a && d < 30) {
            const mf = F.muffle(door.at);
            if (fun) [72, 76, 79, 76, 72].forEach((n, j) => a.tone({ type: 'triangle', freq: 440 * 2 ** ((n - 69) / 12), gain: 0.05, dur: 0.18, delay: j * 0.12, pos: door.at, ref: 6, muffle: mf }));
            else {
              a.tone({ freq: 62, toFreq: 44, gain: 0.35, dur: 0.35, pos: door.at, ref: 6, muffle: mf }); // (a thump against it)
              for (let j = 0; j < 16; j++) a.noise({ buf: 'white', type: 'bandpass', freq: 1500 + Math.random() * 1800, Q: 3, gain: 0.22 * Math.sin(((j + 0.5) / 16) * Math.PI), dur: 0.05, delay: j * 0.095, pos: door.at, ref: 6, muffle: mf });
            }
          }
        }
      }
      // drips: a drop falls (0.75 s), lands, and a ring spreads across the puddle
      if (ripples) {
        let ri = 0; let di = 0;
        for (let j = 0; j < pud.length; j++) {
          const p = pud[j];
          const dx = p.x - cp.x; const dz = p.z - cp.z;
          if (dx * dx + dz * dz > 256) continue;
          const tt = (t + phase[j]) % period[j]; const cyc = Math.floor((t + phase[j]) / period[j]);
          if (tt < 0.75 && di < 24) { const y = 2.8 - 4.9 * tt * tt; drops.set(di++, p.x, Math.max(0.02, y), p.z, 0.035, 0.85, fun ? 0.8 : 0.6, fun ? 0.7 : 0.66, fun ? 1 : 0.72); } else if (tt < 1.95 && ri < 40) {
            const k = (tt - 0.75) / 1.2;
            ripples.set(ri++, p.x, 0.008, p.z, 0.12 + k * Math.min(1.1, p.rad * 1.6), (1 - k) * (1 - k) * 0.3, fun ? 1 : 0.6, fun ? 0.75 : 0.64, fun ? 0.95 : 0.66);
            if (cyc !== lastCycle[j]) { lastCycle[j] = cyc; if (a && dx * dx + dz * dz < 110) a.drip([p.x, 0.02, p.z], F.muffle([p.x, 0.3, p.z])); }
          }
        }
        for (let i = ri; i < 40; i++) ripples.hide(i);
        for (let i = di; i < 24; i++) drops.hide(i);
        ripples.flush(); drops.flush();
      }
      void dt;
    },
    dispose() {
      for (const m of meshes) { root.remove(m); m.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); }); }
      if (hum) { try { hum.src.stop(); hum.src.disconnect(); hum.pan.disconnect(); } catch { /* gone */ } }
    },
  };
}

/** A point on a face run (onFace without props.js's helpers: the fx has none). */
function onFaceOf(run, s, y, d) { return run.along === 'x' ? [s, y, run.line + run.n[1] * d] : [run.line + run.n[0] * d, y, s]; }
