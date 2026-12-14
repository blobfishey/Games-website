// Run from Verity — the map: Level 2, Pipe Dreams, rebuilt as the sewers. Its text and rules (info), how it's laid out
// (layout), what's in it besides its walls (props: decorations; objects: the things lying about), anything that moves
// (fx), and its own look and sound (theme, textures, sound). Registered in ./index.js; handoff/RFV-MAPS.md is the
// checklist for a new one.
//
// The Backrooms wiki's Level 2 is hot, narrow tunnels full of pipes, steam and machinery, with lights wired in series
// (a whole block goes dark at once). Here those tunnels are a sewer, laid out like one (not a maze): main tunnels cut
// across the level (a partition, as Level 1's corridors), and between them:
//   tunnels   bundles of parallel brick tunnels, joined by cross passages
//   chamber   junction chambers, where the channels meet round a sump
//   storm     a storm-overflow hall: brick piers in rows, a wide channel down the middle, bridges over it
//   pump      pump rooms (dry): pumps, big pipes, control panels, steam
//   maint     maintenance rooms (dry): lockers, benches, shelving, waders on pegs
// Every tunnel has a channel of murky water flowing down the middle (map.sw.chan: which ways it runs from each cell's
// middle) with a walkway either side. You can wade it (slower, and louder: maze.js WADE) or cross on a grated bridge.
// Vents in the walls puff gas now and then (map.sw.vents: the same moment on the server and in every browser); anyone
// in a puff coughs, and he can hear it (maze.js GAS). Ladders go up to grates with daylight coming through; outfall pipes
// pour into the channels; dead ends without one are dry alcoves (the elevator and the vault go in those).

import * as M from '../maze.js';
import { carveRoom, vnoise, eachCell, setWall, wallAt, edgeKind, inside, DIRS, connectAll, limitRuns, markZones, hash2, allReached } from '../maze.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const TAU = Math.PI * 2;
const C = 2.5; // (M.CELL; not read from maze.js while this file loads)
const HW = 0.12; // (half a wall)
/** The channels: how wide (a tunnel's, the storm hall's), the kerb along their edges, the water's height, a bridge's
 *  width (along the flow). */
const CH = { w: 0.8, wide: 1.25, kerb: 0.13, kerbH: 0.07, water: 0.035, bridge: 1.0 };
/** The gas vents: how often each puffs (ms, its own period in this range), how long it hisses, how long the cloud
 *  hangs, how far it grows. */
const VENT = { every: [20_000, 44_000], puff: 2600, hang: 7000, cough: 5000, rad: 1.8 };

// ------------------------------------------------------------------ the plan
/** Cut the level into blocks with tunnels between (as Level 1's partition). */
function partition(map, X, o) {
  const { cols, rows } = map; const { rnd } = X;
  const corr = new Uint8Array(cols * rows); const leaves = [];
  let bigs = o.bigs;
  const go = (c0, r0, w, h, d) => {
    const area = w * h;
    if (Math.min(w, h) >= 4 && area >= 16 && area <= o.bigMax && bigs > 0 && d >= 1 && rnd() < 0.6) { bigs--; leaves.push({ c0, r0, w, h, big: true }); return; }
    const vert = w > h * 1.25 ? true : h > w * 1.25 ? false : rnd() < 0.5;
    const L = vert ? w : h;
    const cor = L >= 2 * o.min + 1 && rnd() < o.corridor(area, d);
    const lo = o.min; const hi = L - o.min - (cor ? 1 : 0);
    if (hi < lo || area <= o.leaf || (area <= o.leaf * 2.4 && d >= 2 && rnd() < 0.5)) { leaves.push({ c0, r0, w, h }); return; }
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

function rimOf(rm) {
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

function roomIndex(map) {
  const at = new Int16Array(map.cols * map.rows).fill(-1);
  map.rooms.forEach((rm, k) => { for (let r = rm.r0; r < rm.r0 + rm.h; r++) for (let c = rm.c0; c < rm.c0 + rm.w; c++) at[r * map.cols + c] = k; });
  return at;
}

/** Bits of a cell's channel: 1 north, 2 east, 4 south, 8 west (the ways it runs from the cell's middle). */
const BIT = [1, 2, 4, 8];

/**
 * The sewer's plan (see the top of the file). Returns where they may start (the dry rooms).
 */
function buildSewer(map, X) {
  const { cols, rows } = map; const { rnd, ri } = X;
  const n = cols; const N = cols * rows;
  const plan = partition(map, X, { min: 2, leaf: 6, bigMax: 42, bigs: n >= 23 ? 2 : 1, corridor: (area, d) => (d === 0 ? 1 : d === 1 ? 0.9 : area > 24 ? 0.65 : 0.35) });
  const tunnel = plan.corr.slice(); // (1: a tunnel cell)
  const sw = { chan: new Uint8Array(N), ext: new Uint8Array(N), wide: new Uint8Array(N), bridge: new Uint8Array(N), flow: new Int16Array(N).fill(-1), down: new Int8Array(N).fill(-1), vents: [], grates: [], outfalls: [], sinks: [], dry: [] };
  map.sw = sw;
  // what each block is
  const used = new Set();
  const bigs = plan.leaves.filter((l) => l.big);
  for (const l of bigs) l.kind = 'storm';
  const rest = plan.leaves.filter((l) => !l.big).map((l) => ({ l, s: rnd() })).sort((a, b) => a.s - b.s).map((a) => a.l);
  rest.forEach((l, k) => {
    const area = l.w * l.h; const x = rnd();
    if (area >= 9 && Math.min(l.w, l.h) >= 3) l.kind = x < 0.4 ? 'pump' : x < 0.65 ? 'chamber' : 'tunnels';
    else if (area <= 6) l.kind = x < 0.42 ? 'maint' : x < 0.7 ? 'chamber' : 'tunnels';
    else l.kind = x < 0.3 ? 'maint' : x < 0.5 ? 'chamber' : 'tunnels';
    void k;
  });
  // (at least one of each dry room, if it can: somewhere to start, somewhere for a pump)
  if (!rest.some((l) => l.kind === 'maint')) { const l = rest.find((x) => x.kind !== 'pump'); if (l) l.kind = 'maint'; }
  if (!rest.some((l) => l.kind === 'pump')) { const l = rest.find((x) => x.kind === 'tunnels' && Math.min(x.w, x.h) >= 2 && x.w * x.h >= 6); if (l) l.kind = 'pump'; }
  void used;
  for (const l of plan.leaves) {
    if (l.kind === 'tunnels') {
      // parallel tunnels along it, a cross passage or two between them
      const alongX = l.w >= l.h; const L = alongX ? l.w : l.h; const W = alongX ? l.h : l.w;
      for (let j = 0; j < W; j++) for (let k = 0; k < L - 1; k++) { const c = alongX ? l.c0 + k : l.c0 + j; const r = alongX ? l.r0 + j : l.r0 + k; setWall(map, c, r, alongX ? 1 : 2, 0); tunnel[r * cols + c] = 1; }
      for (let j = 0; j < W; j++) { const c = alongX ? l.c0 + L - 1 : l.c0 + j; const r = alongX ? l.r0 + j : l.r0 + L - 1; tunnel[r * cols + c] = 1; }
      for (let j = 0; j < W - 1; j++) {
        const crossings = L >= 6 ? 2 : 1;
        for (let t = 0; t < crossings; t++) { const k = ri(0, L - 1); const c = alongX ? l.c0 + k : l.c0 + j; const r = alongX ? l.r0 + j : l.r0 + k; setWall(map, c, r, alongX ? 2 : 1, 0); }
      }
      continue;
    }
    carveRoom(map, l.c0, l.r0, l.w, l.h);
    map.rooms.push({ c0: l.c0, r0: l.r0, w: l.w, h: l.h, hall: l.kind === 'storm', kind: l.kind });
  }
  // the main tunnels
  eachCell(map, (c, r, i) => {
    if (!plan.corr[i]) return;
    if (c + 1 < cols && plan.corr[i + 1]) setWall(map, c, r, 1, 0);
    if (r + 1 < rows && plan.corr[i + cols]) setWall(map, c, r, 2, 0);
  });
  // the tunnel bundles open onto the main tunnels at their ends (most of them)
  for (const l of plan.leaves) {
    if (l.kind !== 'tunnels') continue;
    const rim = rimOf(l).filter((e) => inside(map, e.out[0], e.out[1]) && plan.corr[e.out[1] * cols + e.out[0]]);
    const alongX = l.w >= l.h;
    const ends = rim.filter((e) => (alongX ? e.d % 2 === 1 : e.d % 2 === 0));
    let opened = 0;
    for (const e of ends) if (rnd() < 0.7) { setWall(map, e.c, e.r, e.d, 0); opened++; }
    if (!opened && rim.length) { const e = rim[Math.floor(rnd() * rim.length)]; setWall(map, e.c, e.r, e.d, 0); }
  }
  // the rooms' ways in: onto the tunnels (the chambers on their middle lines, where the channels run), several for a
  // chamber and the storm hall, one for a dry room
  const at = roomIndex(map);
  const spread = (cands, k) => {
    const out = [];
    for (const e of cands.map((x) => ({ x, s: rnd() })).sort((a, b) => a.s - b.s).map((a) => a.x)) {
      if (out.length >= k) break;
      if (out.some((o) => Math.abs(o.c - e.c) + Math.abs(o.r - e.r) < 2)) continue;
      out.push(e);
    }
    return out;
  };
  map.rooms.forEach((rm) => {
    const rim = rimOf(rm).filter((e) => inside(map, e.out[0], e.out[1]) && tunnel[e.out[1] * cols + e.out[0]]);
    const onLine = rim.filter((e) => wetIn(rm, e.c, e.r));
    const want = { chamber: 3, storm: 3, pump: 1 + (rnd() < 0.4 ? 1 : 0), maint: 1 }[rm.kind];
    let doors = spread(rm.kind === 'chamber' || rm.kind === 'storm' ? (onLine.length ? onLine : rim) : rim, want);
    if (!doors.length) {
      const other = rimOf(rm).filter((e) => inside(map, e.out[0], e.out[1]));
      doors = other.length ? [other[Math.floor(rnd() * other.length)]] : [];
    }
    for (const e of doors) setWall(map, e.c, e.r, e.d, 0);
  });
  connectAll(map, rnd);
  markZones(map);
  // (a tunnel never runs straight for ever: walled across where there's another way round)
  limitRuns(map, 7, rnd, (i) => !tunnel[i], () => M.KIND.wall);
  // the storm hall's brick piers, the pump rooms' pumps (pillars)
  for (const rm of map.rooms) {
    if (rm.kind === 'storm') {
      // (piers in rows along it, every other corner, kept back from the channel down its middle)
      const alongX = rm.w >= rm.h; rm.alongX = alongX;
      const mid = alongX ? Math.floor(rm.h / 2) : Math.floor(rm.w / 2);
      for (let r = rm.r0 + 1; r < rm.r0 + rm.h; r++) for (let c = rm.c0 + 1; c < rm.c0 + rm.w; c++) {
        const k = alongX ? c - rm.c0 : r - rm.r0; const j = alongX ? r - rm.r0 : c - rm.c0;
        if (k % 2 === 0 && j !== mid && j !== mid + 1) map.pillar[r * (cols + 1) + c] = 1;
      }
    }
    if (rm.kind === 'pump') for (let r = rm.r0 + 1; r < rm.r0 + rm.h; r++) for (let c = rm.c0 + 1; c < rm.c0 + rm.w; c++) if ((c - rm.c0) % 2 === 1 && (r - rm.r0) % 2 === 1) map.pillar[r * (cols + 1) + c] = 1;
  }
  // ---- the water
  const wet = new Uint8Array(N);
  eachCell(map, (c, r, i) => {
    const k = at[i];
    if (k < 0) { if (tunnel[i]) wet[i] = 1; return; }
    const rm = map.rooms[k];
    if (wetIn(rm, c, r)) { wet[i] = 1; if (rm.kind === 'storm') sw.wide[i] = 1; }
  });
  const link = () => {
    sw.chan.fill(0);
    eachCell(map, (c, r, i) => {
      if (!wet[i]) return;
      for (let d = 0; d < 4; d++) {
        const c2 = c + DIRS[d][0]; const r2 = r + DIRS[d][1];
        if (!inside(map, c2, r2) || wallAt(map, c, r, d) || !wet[r2 * cols + c2]) continue;
        // (a chamber's or the hall's channel only runs along its own lines: not sideways between two wet cells of it)
        if (at[i] >= 0 && at[i] === at[r2 * cols + c2] && !lineOf(map.rooms[at[i]], c, r, d)) continue;
        sw.chan[i] |= BIT[d];
      }
    });
  };
  link();
  // the dead ends: an outfall pipe pouring into the channel (the end wall), or dry (the channel stops short: an alcove,
  // where the elevator and the vault may go); enough dry ones that there's room for both
  const deadEnds = [];
  eachCell(map, (c, r, i) => { if (map.zone[i] === 0 && [0, 1, 2, 3].filter((d) => !wallAt(map, c, r, d)).length === 1) deadEnds.push([c, r, i]); });
  const order = deadEnds.map((x) => ({ x, s: rnd() })).sort((a, b) => a.s - b.s).map((a) => a.x);
  order.forEach(([c, r, i], k) => {
    const open = [0, 1, 2, 3].find((d) => !wallAt(map, c, r, d));
    if (wet[i] && k % 2 === 1) {
      const back = (open + 2) % 4;
      sw.ext[i] |= BIT[back]; sw.outfalls.push({ c, r, side: back, big: true });
    } else { wet[i] = 0; sw.dry.push([c, r]); }
  });
  // (too few dry alcoves: wall a tunnel cell across at one end and make it one, while everything stays joined up)
  for (let t = 0; t < 40 && sw.dry.length < 3; t++) {
    const c = ri(0, cols - 1); const r = ri(0, rows - 1); const i = r * cols + c;
    if (map.zone[i] !== 0) continue;
    const open = [0, 1, 2, 3].filter((d) => !wallAt(map, c, r, d) && inside(map, c + DIRS[d][0], r + DIRS[d][1]));
    if (open.length !== 2) continue;
    setWall(map, c, r, open[0], 1);
    if (!allReached(map)) { setWall(map, c, r, open[0], 0); continue; }
    wet[i] = 0; sw.dry.push([c, r]);
  }
  link();
  // the hall's channel goes out through the wall at its ends where there's no way on (a culvert): wading on into it
  // isn't possible, but the water has somewhere to go
  // ---- where it flows: toward a sump in each stretch of water (a chamber's middle, the hall's, or as far from the
  // outfalls as it gets), every cell's way downstream
  const seen = new Uint8Array(N);
  eachCell(map, (c, r, i) => {
    if (!sw.chan[i] || seen[i]) return;
    const comp = []; const q = [i]; seen[i] = 1;
    while (q.length) { const j = q.pop(); comp.push(j); const cj = j % cols; const rj = (j - cj) / cols; for (let d = 0; d < 4; d++) if (sw.chan[j] & BIT[d]) { const k = (rj + DIRS[d][1]) * cols + cj + DIRS[d][0]; if (!seen[k]) { seen[k] = 1; q.push(k); } } }
    let sink = comp.find((j) => { const k = at[j]; if (k < 0) return false; const rm = map.rooms[k]; return rm.kind === 'chamber' && j % cols === rm.c0 + Math.floor((rm.w - 1) / 2) && Math.floor(j / cols) === rm.r0 + Math.floor((rm.h - 1) / 2); });
    if (sink === undefined) {
      // (as far from the outfalls as it gets)
      const src = comp.filter((j) => sw.ext[j]);
      const dist = bfs(map, sw.chan, src.length ? src : [comp[0]]);
      sink = comp.reduce((b, j) => (dist[j] > dist[b] ? j : b), comp[0]);
    }
    sw.sinks.push(sink);
  });
  const fd = bfs(map, sw.chan, sw.sinks);
  sw.flow.set(fd);
  eachCell(map, (c, r, i) => {
    if (!sw.chan[i]) return;
    for (let d = 0; d < 4; d++) if ((sw.chan[i] & BIT[d]) && fd[(r + DIRS[d][1]) * cols + c + DIRS[d][0]] === fd[i] - 1) { sw.down[i] = d; break; }
  });
  // ---- bridges: across a straight stretch where a way in comes from the side, and every so often anyway
  eachCell(map, (c, r, i) => {
    const b = sw.chan[i] | sw.ext[i];
    if (!(b === 5 || b === 10) || sw.wide[i]) return;
    const side = b === 5 ? [1, 3] : [0, 2];
    const doorBeside = side.some((d) => !wallAt(map, c, r, d));
    if (doorBeside || hash2(c, r, map.seed + 41) < 0.16) sw.bridge[i] = 1;
  });
  for (const rm of map.rooms) if (rm.kind === 'storm') {
    const L = rm.alongX ? rm.w : rm.h;
    for (let k = 1; k < L - 1; k += 2) { const c = rm.alongX ? rm.c0 + k : rm.c0 + Math.floor(rm.w / 2); const r = rm.alongX ? rm.r0 + Math.floor(rm.h / 2) : rm.r0 + k; sw.bridge[r * cols + c] = 1; }
  }
  // ---- the walls' own things: gas vents low down, ladders up to grates, side inlets (pipes pouring in high up), spread
  // out along the straight stretches of tunnel
  const taken = new Set(sw.outfalls.map((o) => o.r * cols + o.c).concat(sw.dry.map(([c, r]) => r * cols + c)));
  const straight = [];
  eachCell(map, (c, r, i) => { const b = sw.chan[i]; if ((b === 5 || b === 10) && map.zone[i] === 0 && !sw.bridge[i]) straight.push([c, r, i, b === 5 ? [1, 3] : [0, 2]]); });
  const far = (list, c, r, d) => list.every((o) => Math.abs(o.c - c) + Math.abs(o.r - r) >= d);
  // (The Glitch: no ladder up to daylight on a side that's another piece's wall, its shaft of light would show through)
  const shut = (c, r, d) => !M.inside(map, c + DIRS[d][0], r + DIRS[d][1]) && !M.outsideOk(map, d);
  const pickWall = (c, r, sides) => { const w = sides.filter((d) => wallAt(map, c, r, d) && edgeKind(map, c, r, d) === M.KIND.wall); return w.length ? w[Math.floor(rnd() * w.length)] : -1; };
  for (const [c, r, i, sides] of straight.map((x) => ({ x, s: rnd() })).sort((a, b) => a.s - b.s).map((a) => a.x)) {
    if (taken.has(i)) continue;
    const want = sw.vents.length < Math.round(N / 30) ? 'vent' : sw.grates.length < Math.max(2, Math.round(N / 70)) ? 'grate' : sw.outfalls.filter((o) => !o.big).length < Math.round(N / 60) ? 'inlet' : null;
    if (!want) break;
    const side = pickWall(c, r, sides);
    if (side < 0) continue;
    if (want === 'vent' && far(sw.vents, c, r, 4)) { sw.vents.push({ c, r, side, k: sw.vents.length }); taken.add(i); } else if (want === 'grate' && far(sw.grates, c, r, 6) && !shut(c, r, side)) { sw.grates.push({ c, r, side }); taken.add(i); } else if (want === 'inlet') { sw.outfalls.push({ c, r, side, big: false }); taken.add(i); }
  }
  for (const v of sw.vents) { const [dx, dz] = DIRS[v.side]; v.x = (v.c + 0.5) * C + dx * (C / 2 - HW); v.z = (v.r + 0.5) * C + dz * (C / 2 - HW); v.nx = -dx; v.nz = -dz; v.every = VENT.every[0] + hash2(v.c, v.r, map.seed % 9973 + 7) * (VENT.every[1] - VENT.every[0]); v.off = hash2(v.r, v.c, map.seed % 9973 + 8) * v.every; }
  sewerLight(map, X);
  return map.rooms.filter((rm) => (rm.kind === 'maint' || rm.kind === 'pump') && rm.w >= 2 && rm.h >= 2);
}

/** Is cell (c, r) on one of a room's channel lines (a chamber's middle row and column; the storm hall's middle line)? */
function wetIn(rm, c, r) {
  if (rm.kind === 'chamber') return rm.w <= 2 && rm.h <= 2 ? true : c === rm.c0 + Math.floor((rm.w - 1) / 2) || r === rm.r0 + Math.floor((rm.h - 1) / 2);
  if (rm.kind === 'storm') return (rm.w >= rm.h) ? r === rm.r0 + Math.floor(rm.h / 2) : c === rm.c0 + Math.floor(rm.w / 2);
  return false;
}

/** Does a room's channel run from (c, r) toward d (along one of its lines)? */
function lineOf(rm, c, r, d) {
  if (rm.kind === 'chamber' && rm.w <= 2 && rm.h <= 2) return true;
  const mc = rm.c0 + Math.floor((rm.w - 1) / 2); const mr = rm.r0 + Math.floor((rm.h - 1) / 2);
  if (rm.kind === 'storm') return rm.w >= rm.h ? d % 2 === 1 : d % 2 === 0;
  return d % 2 === 1 ? r === mr : c === mc;
}

/** Steps along the channels from `from` (cell ids) to every cell (−1: not on that water). */
function bfs(map, chan, from) {
  const { cols } = map; const dist = new Int16Array(map.cols * map.rows).fill(-1);
  const q = []; for (const f of from) { dist[f] = 0; q.push(f); }
  for (let h = 0; h < q.length; h++) {
    const j = q[h]; const c = j % cols; const r = (j - c) / cols;
    for (let d = 0; d < 4; d++) if (chan[j] & BIT[d]) { const k = (r + DIRS[d][1]) * cols + c + DIRS[d][0]; if (dist[k] < 0) { dist[k] = dist[j] + 1; q.push(k); } }
  }
  return dist;
}

/**
 * The light: wired in series, as it always was here (blocks of tunnel 3–6 cells a side all lit, in white or orange, or
 * all dead), the pump rooms lit orange, the maintenance rooms white or dead, grey daylight down every grate.
 */
function sewerLight(map, X) {
  const { cols, rows } = map; const { rnd, ri, dk, ns } = X;
  const block = new Int16Array(cols * rows).fill(-1);
  const state = [];
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    if (block[r * cols + c] >= 0) continue;
    const bw = ri(3, 6); const bh = ri(3, 6); const id = state.length;
    for (let rr = r; rr < Math.min(rows, r + bh); rr++) for (let cc = c; cc < Math.min(cols, c + bw); cc++) if (block[rr * cols + cc] < 0) block[rr * cols + cc] = id;
    state.push({ dead: rnd() < 0.36 + dk, lamp: rnd() < 0.62 ? 1 : 0, base: 0.4 + rnd() * 0.2, flicky: rnd() < 0.3 });
  }
  const at = roomIndex(map);
  const rooms = map.rooms.map(() => ({ on: rnd() < 0.7 - dk, base: 0.5 + rnd() * 0.15 }));
  eachCell(map, (c, r, i) => {
    const rm = at[i] >= 0 ? map.rooms[at[i]] : null;
    if (rm && (rm.kind === 'pump' || rm.kind === 'maint')) {
      const R = rooms[at[i]];
      map.light[i] = R.on ? R.base : 0.04; map.flick[i] = R.on && rnd() < 0.15 ? 1 : 0; map.lamp[i] = rm.kind === 'pump' ? 1 : 0;
    } else {
      const b = state[block[i]];
      if (b.dead) { map.light[i] = 0.03; map.flick[i] = rnd() < 0.08 ? 2 : 0; } else { map.light[i] = rnd() < 0.06 ? 0.05 : b.base + (rnd() - 0.5) * 0.06; map.flick[i] = map.light[i] < 0.1 ? 2 : b.flicky && rnd() < 0.55 ? 1 : 0; }
      map.lamp[i] = b.lamp;
    }
    // wet everywhere (dripping brick), wettest by the water; never in the dry rooms
    const w = map.sw.chan[i] ? 1 : rm && (rm.kind === 'pump' || rm.kind === 'maint') ? 0.25 : 0.8;
    map.damp[i] = clamp(0.25 + (vnoise(c + 90, r, 3, ns + 11) - 0.4) * 2.2, 0, 1) * w;
    const t = vnoise(c + 50, r + 50, 5, ns + 3);
    map.tint[i] = t > 0.66 ? 1 : t < 0.26 ? 2 : 0;
  });
  for (const g of map.sw.grates) { const i = g.r * cols + g.c; map.light[i] = Math.max(map.light[i], 0.72); map.lamp[i] = 2; map.flick[i] = 0; }
}

// ------------------------------------------------------------------ shared: the water, the gas
/** The rects of water in cell i: [[x0, z0, x1, z1, d], …] (d: the arm's way, or -1: the middle). */
export function waterOf(map, i) {
  const sw = map.sw; const b = sw.chan[i] | sw.ext[i];
  if (!b) return [];
  const c = i % map.cols; const r = (i - c) / map.cols;
  const x = (c + 0.5) * C; const z = (r + 0.5) * C; const w = (sw.wide[i] ? CH.wide : CH.w) / 2;
  const end = C / 2 - ((sw.ext[i] && !sw.chan[i]) ? HW : 0); // (an arm into the wall stops at its face)
  const out = [[x - w, z - w, x + w, z + w, -1]];
  for (let d = 0; d < 4; d++) {
    if (!(b & BIT[d])) continue;
    const e = (sw.ext[i] & BIT[d]) ? C / 2 - HW : end;
    if (d === 0) out.push([x - w, z - e, x + w, z - w, 0]); else if (d === 2) out.push([x - w, z + w, x + w, z + e, 2]);
    else if (d === 1) out.push([x + w, z - w, x + e, z + w, 1]); else out.push([x - e, z - w, x - w, z + w, 3]);
  }
  return out;
}

/** Is (x, z) in the water (not on a bridge)? */
function inWater(map, x, z) {
  const sw = map.sw; if (!sw) return false;
  const c = Math.floor(x / C); const r = Math.floor(z / C);
  if (c < 0 || r < 0 || c >= map.cols || r >= map.rows) return false;
  const i = r * map.cols + c;
  if (!(sw.chan[i] | sw.ext[i])) return false;
  const cx = (c + 0.5) * C; const cz = (r + 0.5) * C;
  if (sw.bridge[i]) { const b = sw.chan[i]; const along = b === 5 ? Math.abs(z - cz) : Math.abs(x - cx); if (along < CH.bridge / 2) return false; }
  // (the same shapes as waterOf, without making them: this runs every frame and every bot's every tick)
  const b = sw.chan[i] | sw.ext[i]; const w = (sw.wide[i] ? CH.wide : CH.w) / 2; const dx = x - cx; const dz = z - cz;
  if (Math.abs(dx) <= w && Math.abs(dz) <= w) return true;
  if (Math.abs(dx) <= w) return (dz < 0 && (b & 1) !== 0) || (dz > 0 && (b & 4) !== 0);
  if (Math.abs(dz) <= w) return (dx > 0 && (b & 2) !== 0) || (dx < 0 && (b & 8) !== 0);
  return false;
}

/** A vent's puff at `now`: { t (ms since it started), on (still hissing), x, z (the cloud's middle), rad, a (how thick,
 *  0–1) }, or null (quiet, or its wall's come down). The same on the server (the coughs) and in the browser (what it looks
 *  like). */
export function ventPuff(map, v, now) {
  if (!wallAt(map, v.c, v.r, v.side)) return null;
  const t = (now + v.off) % v.every;
  if (t > VENT.hang) return null;
  const k = Math.min(1, t / VENT.puff);
  const out = 0.25 + k * 0.85;
  return { t, on: t < VENT.puff, x: v.x + v.nx * out, z: v.z + v.nz * out, rad: 0.45 + k * (VENT.rad - 0.45), a: t < VENT.puff ? 0.3 + k * 0.7 : 1 - (t - VENT.puff) / (VENT.hang - VENT.puff) };
}

/** Is (x, z) in gas at `now` (thick enough to make you cough)? */
function inGas(map, x, z, now) {
  const sw = map.sw; if (!sw) return false;
  for (const v of sw.vents) {
    if (Math.abs(v.x - x) > 3 || Math.abs(v.z - z) > 3) continue;
    const p = ventPuff(map, v, now);
    if (p && p.t > 250 && p.t < VENT.cough && Math.hypot(p.x - x, p.z - z) < p.rad * 0.85) return true;
  }
  return false;
}

/** Is a rect [x0, z0, x1, z1] in the way of the water or the walls' own things (for the objects)? */
function inTheWay(map, rc) {
  const sw = map.sw; if (!sw) return false;
  for (const [x, z] of [[rc[0], rc[1]], [rc[2], rc[1]], [rc[0], rc[3]], [rc[2], rc[3]], [(rc[0] + rc[2]) / 2, (rc[1] + rc[3]) / 2], [(rc[0] + rc[2]) / 2, rc[1]], [(rc[0] + rc[2]) / 2, rc[3]], [rc[0], (rc[1] + rc[3]) / 2], [rc[2], (rc[1] + rc[3]) / 2]]) {
    const c = Math.floor(x / C); const r = Math.floor(z / C);
    if (c < 0 || r < 0 || c >= map.cols || r >= map.rows) continue;
    const i = r * map.cols + c;
    for (const w of waterOf(map, i)) if (x >= w[0] - CH.kerb && x <= w[2] + CH.kerb && z >= w[1] - CH.kerb && z <= w[3] + CH.kerb) return true;
  }
  const near = (list, deep) => list.some((o) => {
    const x0 = o.c * C; const z0 = o.r * C;
    const s = o.side === 0 ? [x0, z0, x0 + C, z0 + deep] : o.side === 2 ? [x0, z0 + C - deep, x0 + C, z0 + C] : o.side === 3 ? [x0, z0, x0 + deep, z0 + C] : [x0 + C - deep, z0, x0 + C, z0 + C];
    return rc[0] < s[2] && rc[2] > s[0] && rc[1] < s[3] && rc[3] > s[1];
  });
  return near(sw.vents, 0.9) || near(sw.grates, 0.9) || near(sw.outfalls, 1.0);
}

// ------------------------------------------------------------------ objects of its own
const OWN = {
  sandbags: {
    name: 'sandbags', icon: '🧱', size: [0.8, 0.46, 0.46], hp: 240, mat: 'card', heavy: true,
    col: [[0.66, 0.58, 0.42], [0.58, 0.5, 0.36], [0.5, 0.44, 0.32]],
    parts: [['box', -0.2, 0.08, 0, 0.4, 0.16, 0.44, 0], ['box', 0.2, 0.08, 0, 0.4, 0.16, 0.44, 1], ['box', 0, 0.23, 0, 0.42, 0.15, 0.42, 2], ['box', -0.2, 0.24, 0, 0.36, 0.14, 0.38, 1], ['box', 0.2, 0.38, 0, 0.38, 0.15, 0.4, 0]],
  },
  pipe: {
    name: 'length of pipe', icon: '🪈', size: [0.92, 0.36, 0.36], hp: 260, mat: 'metal', heavy: true,
    col: [[0.42, 0.44, 0.45], [0.5, 0.3, 0.18], [0.06, 0.06, 0.06]],
    parts: [['box', 0, 0.17, 0, 0.82, 0.24, 0.24, 0], ['box', 0, 0.17, 0, 0.82, 0.24, 0.24, 0, 0.785], ['box', -0.43, 0.18, 0, 0.06, 0.34, 0.34, 1], ['box', -0.43, 0.18, 0, 0.06, 0.34, 0.34, 1, 0.785], ['box', 0.43, 0.18, 0, 0.06, 0.34, 0.34, 1], ['box', 0.43, 0.18, 0, 0.06, 0.34, 0.34, 1, 0.785], ['box', 0.462, 0.18, 0, 0.004, 0.2, 0.2, 2]],
  },
  lantern: {
    name: 'site lantern', icon: '🏮', size: [0.22, 0.42, 0.22], hp: 50, mat: 'plastic',
    col: [[0.95, 0.62, 0.1], [0.98, 0.9, 0.55], [0.15, 0.15, 0.15]],
    parts: [['box', 0, 0.07, 0, 0.2, 0.14, 0.2, 0], ['cyl', 0, 0.14, 0, 0.075, 0.16, 1, 0.075, 10], ['box', 0, 0.31, 0, 0.18, 0.03, 0.18, 0], ['box', 0, 0.38, 0, 0.02, 0.1, 0.12, 2], ['box', 0, 0.42, 0, 0.02, 0.02, 0.14, 2]],
  },
  wsign: {
    name: 'warning sign', icon: '⚠️', size: [0.46, 0.92, 0.5], hp: 50, mat: 'plastic',
    col: [[0.95, 0.75, 0.08], [0.12, 0.12, 0.12], [0.82, 0.12, 0.08]],
    parts: [['box', 0, 0.45, -0.12, 0.44, 0.9, 0.025, 0, -0.27], ['box', 0, 0.45, 0.12, 0.44, 0.9, 0.025, 0, 0.27], ['box', 0, 0.56, -0.137, 0.3, 0.22, 0.004, 1, -0.27], ['box', 0, 0.56, -0.139, 0.2, 0.14, 0.004, 0, -0.27], ['box', 0, 0.28, -0.093, 0.34, 0.08, 0.004, 2, -0.27]],
  },
  pcrate: {
    name: 'plastic crate', icon: '🧺', size: [0.6, 0.34, 0.4], hp: 70, mat: 'plastic',
    col: [[0.2, 0.5, 0.28], [0.12, 0.3, 0.17], [0.82, 0.82, 0.78]],
    parts: [['box', 0, 0.17, 0, 0.58, 0.32, 0.38, 0], ['box', 0, 0.33, 0, 0.6, 0.03, 0.4, 1], ['box', 0, 0.25, -0.191, 0.16, 0.05, 0.004, 1], ['box', 0, 0.25, 0.191, 0.16, 0.05, 0.004, 1]],
  },
  // (the maintenance rooms' furniture: far too big to carry, so it stays where it is)
  lockers: {
    name: 'lockers', icon: '🚪', size: [0.9, 1.85, 0.45], hp: 450, mat: 'metal', heavy: true, fixed: true,
    col: [[0.24, 0.36, 0.3], [0.28, 0.42, 0.35], [0.08, 0.08, 0.09], [0.72, 0.72, 0.7]],
    parts: [['box', 0, 0.925, 0, 0.9, 1.85, 0.45, 0], ...[-0.3, 0, 0.3].flatMap((x) => [['box', x, 0.95, 0.227, 0.28, 1.72, 0.004, 1], ['box', x, 1.68, 0.23, 0.18, 0.12, 0.004, 2], ['box', x, 0.22, 0.23, 0.18, 0.12, 0.004, 2], ['box', x + 0.1, 1.0, 0.235, 0.025, 0.12, 0.014, 3]])],
  },
  bench: {
    name: 'workbench', icon: '🛠️', size: [1.6, 1.0, 0.7], hp: 380, mat: 'wood', heavy: true, fixed: true,
    col: [[0.52, 0.4, 0.26], [0.3, 0.32, 0.3], [0.3, 0.3, 0.32], [0.85, 0.55, 0.1], [0.55, 0.55, 0.55]],
    parts: [
      ['box', 0, 0.88, 0, 1.6, 0.07, 0.7, 0], ['box', -0.74, 0.42, -0.3, 0.06, 0.84, 0.06, 1], ['box', 0.74, 0.42, -0.3, 0.06, 0.84, 0.06, 1], ['box', -0.74, 0.42, 0.3, 0.06, 0.84, 0.06, 1], ['box', 0.74, 0.42, 0.3, 0.06, 0.84, 0.06, 1],
      ['box', 0, 0.2, 0, 1.5, 0.03, 0.62, 1], ['box', 0.66, 0.98, 0.28, 0.14, 0.13, 0.2, 2], ['box', -0.3, 0.935, 0.06, 0.32, 0.03, 0.08, 4], ['box', 0.1, 0.94, -0.1, 0.24, 0.06, 0.12, 3], ['box', -0.55, 0.3, 0.02, 0.4, 0.18, 0.3, 3],
    ],
  },
  shelf: {
    name: 'shelving unit', icon: '🗃️', size: [1.0, 1.9, 0.45], hp: 350, mat: 'metal', heavy: true, fixed: true,
    col: [[0.3, 0.33, 0.36], [0.55, 0.58, 0.6], [0.85, 0.65, 0.12], [0.2, 0.42, 0.7], [0.12, 0.12, 0.12]],
    parts: [
      ...[[-0.48, -0.2], [0.48, -0.2], [-0.48, 0.2], [0.48, 0.2]].map(([x, z]) => ['box', x, 0.95, z, 0.04, 1.9, 0.04, 0]),
      ...[0.1, 0.65, 1.2, 1.75].map((y) => ['box', 0, y, 0, 1.0, 0.025, 0.44, 1]),
      ['box', -0.25, 0.25, 0, 0.36, 0.28, 0.34, 2], ['box', 0.22, 0.22, 0.02, 0.3, 0.22, 0.3, 4], ['box', -0.2, 0.8, 0, 0.4, 0.26, 0.34, 3], ['box', 0.3, 0.76, 0, 0.26, 0.2, 0.3, 2], ['box', 0.15, 1.33, 0, 0.5, 0.24, 0.34, 4], ['box', -0.3, 1.86, 0, 0.3, 0.2, 0.3, 3],
    ],
  },
};

// ------------------------------------------------------------------ the map
export default {
  id: 'level2',
  info: {
    id: 'level2', num: '2', name: 'Pipe Dreams', icon: '🔧', color: '#e8803a',
    text: 'The sewers under it all: brick tunnels with murky water flowing down the middle and narrow walkways either side, pipes on every wall, pumps thumping, steam hissing from the joints and gas puffing out of the walls. The lights are wired in series: when one goes, a whole block of tunnel goes dark.',
    him: 'Brick tunnels with the water rushing down the middle and walkways barely wide enough for them. Wading is slow and loud, and the gas makes them cough. The dark comes in blocks.',
    lore: 'You came down a ladder into the sewers. Warm, damp brick, the rush of water down the channel, pipes knocking on every wall and steam hissing from the joints. Grates far overhead let in a little grey light. Somewhere a pump thumps, and between the thumps there\'s something else: long fingers on wet brick, coming through the dark after you.',
    loreHim: 'Down into the tunnels, where the water rushes and the dark comes in blocks. They can wade the channels if they like: you\'ll hear the splashing. The gas will make them cough. Every bend is a corner they can\'t see round.',
    announce: '🔧 Level 2. Pipe Dreams: the sewers. Murky water, steam and gas, and whole blocks of lights are dead.',
    rules: { squeeze: 0.6, hear: 0.42, sight: 0.78, heal: 1.9, reset: 1.35, think: 460, hearBreaker: 11, beam: true }, // (tuned with the sims: RFV-HANDOFF.md, prompt 19)
  },
  layout: {
    build: (map, X) => buildSewer(map, X),
    // (breakers and the vault's switches: on a plain wall, not where a vent, a ladder or a pipe pouring in is)
    breakerOk(map, c, r) {
      const sw = map.sw; if (!sw) return true;
      return !sw.vents.some((o) => o.c === c && o.r === r) && !sw.grates.some((o) => o.c === c && o.r === r) && !sw.outfalls.some((o) => o.c === c && o.r === r);
    },
    // (The Glitch: no doorway knocked through a wall with a vent, a ladder or a pipe pouring in on it)
    seamOk(map, c, r, d) {
      const sw = map.sw; if (!sw) return true;
      const on = (o) => o.c === c && o.r === r && o.side === d;
      return !sw.vents.some(on) && !sw.grates.some(on) && !sw.outfalls.some(on);
    },
    // (the elevator and the vault: in a dry alcove at the end of a tunnel)
    liftOk: (map, c, r) => !map.sw || map.sw.dry.some(([a, b]) => a === c && b === r),
    vaultOk: (map, c, r) => !map.sw || map.sw.dry.some(([a, b]) => a === c && b === r),
    wade: (map, x, z) => inWater(map, x, z),
    gas: (map, x, z, now) => inGas(map, x, z, now),
  },
  props: (K) => sewerProps(K),
  objects: {
    kinds: { bucket: 1.5, crate: 1, cone: 1.4, wsign: 1.4, sandbags: 1.3, pipe: 1.2, toolbox: 1, lantern: 1, drum: 0.9, pcrate: 0.8 },
    per: 0.42, own: OWN,
    place: (map, rnd) => furnish(map, rnd),
    ok: (map, o, rc) => !inTheWay(map, rc),
  },
  fx: { build: (F) => sewerFx(F) },
  // its look: bulkhead lamps in cages, cold white and orange, a little grey daylight down the grates; brick, stone kerbs,
  // a murky green-brown haze
  theme: {
    base: [1, 1, 1], palette: [[0.78, 0.88, 1.0], [1.0, 0.5, 0.16], [0.7, 0.8, 1.0]],
    tints: [[1, 1, 1], [1.1, 1.04, 0.94], [0.62, 0.6, 0.52]],
    floorShade: 0.45, baseboard: null, pillars: 'brick', fixture: 'cage', roll: 0.6,
    fog: { color: [0.075, 0.072, 0.048], density: 0.07, dark: 0.026 }, mist: [0.28, 0.27, 0.2],
    step: 'concrete', hum: 0.3, far: 48,
    loading: ['Laying the bricks…', 'Running the water…', 'Laying the pipes…', 'Wiring the lights in series…', 'Priming the pumps…', 'Leaking the steam…', 'Bolting the grates…', 'Bolting the breakers…'],
  },
  textures: (P) => ({
    // stock brick gone dark with damp, black-green slime along the bottom, white bloom where water seeps through
    wall: { size: 1024, m: 3.0, mv: 3.0, normal: 2.8, paint: (s) => {
      const { S } = s; const courses = 40; const per = 12; const ch = S / courses; const bw = S / per;
      const mortar = P.hex('#3d3a33'); const slime = P.hex('#1c2614'); const bloom = P.hex('#a7a291');
      const tones = [P.hex('#6b5232'), P.hex('#5c4428'), P.hex('#755c38'), P.hex('#4c3a24'), P.hex('#64472b')];
      return s.each((x, y, u, v, i) => {
        const hgt = (1 - v) * 3;
        const course = Math.floor(y / ch); const off = course % 2 ? bw / 2 : 0;
        const bi = Math.floor(P.mod(x + off, S) / bw); const lx = P.mod(x + off, bw); const ly = y - course * ch;
        const joint = lx < 3 || ly < 2.6;
        const id = P.hashi(bi, course, s.seed);
        const n1 = P.fbm(u, v, 3, s.seed + 1, 4); const n2 = P.fbm(u, v, 64, s.seed + 2, 2);
        const c = joint ? mortar : tones[Math.floor(id * tones.length)];
        let k = joint ? 0.85 + n2 * 0.2 : (0.8 + P.hashi(bi, course, s.seed + 1) * 0.3) * (0.86 + n2 * 0.22);
        let r = c[0] * k; let g = c[1] * k; let b = c[2] * k;
        const sl = P.clamp(P.smooth(0.65, 0.05, hgt) + (P.fbm(u, v, 9, s.seed + 4, 3) - 0.5) * 0.5 * P.smooth(1.0, 0.2, hgt));
        r = P.mix(r, slime[0], sl * 0.85); g = P.mix(g, slime[1], sl * 0.85); b = P.mix(b, slime[2], sl * 0.85);
        const wet = P.clamp((P.vnoise(u * 50, v * 3, 50, s.seed + 6) - 0.55) * 3) * 0.35;
        const bl = P.clamp((P.fbm(u, v, 5, s.seed + 5, 4) - 0.66) * 3) * P.smooth(2.4, 1.0, hgt);
        r = P.mix(r, bloom[0], bl * 0.45); g = P.mix(g, bloom[1], bl * 0.45); b = P.mix(b, bloom[2], bl * 0.45);
        k = 1 - wet - n1 * 0.08;
        s.set(i, r * k, g * k, b * k);
        s.hgt[i] = joint ? 0.05 : 0.7 + n2 * 0.25 - (lx < 6 || ly < 5 ? 0.15 : 0);
        s.rgh[i] = joint ? 0.9 : P.clamp(0.75 - wet * 1.2 - sl * 0.4, 0.2, 1);
      });
    } },
    // blue engineering bricks underfoot, wet and shining, moss in the joints
    floor: { size: 1024, m: 2.5, normal: 2.2, paint: (s) => {
      const { S } = s; const per = 10; const bw = S / per; const bh = bw / 2;
      const tones = [P.hex('#34383c'), P.hex('#2c3034'), P.hex('#3b3e40'), P.hex('#303438')]; const moss = P.hex('#2b3a1c');
      return s.each((x, y, u, v, i) => {
        const row = Math.floor(y / bh); const off = row % 2 ? bw / 2 : 0;
        const lx = P.mod(x + off, bw); const ly = P.mod(y, bh);
        const joint = lx < 3 || ly < 3;
        const id = P.hashi(Math.floor(P.mod(x + off, S) / bw), row, s.seed);
        const n = P.fbm(u, v, 40, s.seed + 1, 2); const wet = P.clamp((P.fbm(u, v, 4, s.seed + 2, 3) - 0.4) * 2);
        const c = joint ? moss : tones[Math.floor(id * tones.length)];
        const k = (joint ? 0.7 : 0.85 + n * 0.25) * (1 - wet * 0.25);
        s.set(i, c[0] * k, c[1] * k, c[2] * k);
        s.hgt[i] = joint ? 0.05 : 0.65 + n * 0.2; s.rgh[i] = joint ? 0.9 : P.clamp(0.5 - wet * 0.38, 0.1, 1);
      });
    } },
    ceiling: { size: 512, m: 2.4, normal: 2, paint: (s) => P.brickWall(s) },
    // granite kerbs, worn smooth
    stone: { size: 256, m: 0.8, normal: 1, paint: (s) => {
      const base = P.hex('#7d7c76');
      return s.each((x, y, u, v, i) => { const n = P.fbm(u, v, 30, s.seed + 1, 3); const sp = P.hashi(x, y, s.seed) > 0.9 ? 0.75 : P.hashi(x, y, s.seed + 1) > 0.95 ? 1.2 : 1; const k = (0.85 + n * 0.2) * sp; s.set(i, base[0] * k, base[1] * k, base[2] * k); s.hgt[i] = 0.6 + n * 0.2; s.rgh[i] = 0.55; });
    } },
    pipe: { size: 512, paint: P.pipeMetal, m: 0.6 },
  }),
  // its sound: the water rushing in the channels, the machines in the walls, and everything echoing; now and then a drip
  // that rings on down the tunnel, a knock in the pipes, a pump far off, a gurgle
  sound: {
    bed(A, k) {
      const n = k.loop(k.pink); const bp = k.c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 480; bp.Q.value = 0.5;
      const amp = k.g(0.5); k.lfo(0.13, 0.15, amp.gain);
      n.connect(bp).connect(amp).connect(k.out);
      const lp = k.c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 240;
      const mach = k.g(0.55); k.lfo(0.23, 0.2, mach.gain);
      for (const [f, a] of [[47, 0.28], [47.6, 0.22], [94.5, 0.12]]) { const o = k.c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; o.start(); const og = k.g(a); o.connect(og).connect(lp); }
      lp.connect(mach).connect(k.out);
      const r = k.loop(k.brown); const rf = k.c.createBiquadFilter(); rf.type = 'lowpass'; rf.frequency.value = 200;
      r.connect(rf).connect(k.g(0.6)).connect(k.out);
      return 0.55;
    },
    tick(A, dt) {
      if (!A.ctx) return;
      const now = A.ctx.currentTime;
      if (now < (A.swAt || 0)) return;
      A.swAt = now + 3 + Math.random() * 7;
      const L = A.listener;
      const at = L ? [L[0] + (Math.random() - 0.5) * 36, 1.8, L[2] + (Math.random() - 0.5) * 36] : null;
      const r = Math.random();
      // (an echo: the same again, quieter and duller, a few times over, as it comes back down the tunnels)
      const echo = (fn) => { for (let j = 0; j < 4; j++) fn(j * (0.17 + Math.random() * 0.03), 0.55 ** j, 0.3 + j * 0.15); };
      if (r < 0.4) { const f = 1200 + Math.random() * 1300; echo((d, g, mf) => A.tone({ freq: f, toFreq: f * 0.55, gain: 0.05 * g, dur: 0.12, attack: 0.002, delay: d, pos: at, ref: 4, muffle: mf })); } else if (r < 0.62) echo((d, g, mf) => A.noise({ buf: 'pink', type: 'bandpass', freq: 700, Q: 2, gain: 0.3 * g, dur: 0.06, delay: d, pos: at, ref: 6, muffle: mf }));
      else if (r < 0.78) A.knock(at, 2 + Math.floor(Math.random() * 3), 0.5);
      else if (r < 0.9) A.tone({ type: 'sine', freq: 180, toFreq: 90, gain: 0.05, dur: 0.6, vib: 18, vibRate: 9, pos: at, ref: 6, muffle: 0.4 }); // (a gurgle)
      else A.clang(at, 0.55);
      void dt;
    },
  },
};

/** The maintenance rooms' furniture, against their walls (objects.place). */
function furnish(map, rnd) {
  const out = [];
  for (const rm of map.rooms) {
    if (rm.kind !== 'maint') continue;
    let j = 0;
    for (let d = 0; d < 4; d++) {
      for (let k = 0; k < (d % 2 ? rm.h : rm.w); k++) {
        const c = d === 1 ? rm.c0 + rm.w - 1 : d === 3 ? rm.c0 : rm.c0 + k; const r = d === 0 ? rm.r0 : d === 2 ? rm.r0 + rm.h - 1 : rm.r0 + k;
        if (!wallAt(map, c, r, d) || edgeKind(map, c, r, d) !== M.KIND.wall || rnd() < 0.45) continue;
        const kind = ['lockers', 'bench', 'shelf'][j++ % 3];
        const deep = OWN[kind].size[2]; const [dx, dz] = DIRS[d]; const off = C / 2 - HW - deep / 2 - 0.04; const along = (rnd() - 0.5) * 0.5;
        out.push({ k: kind, x: (c + 0.5) * C + dx * off + (d % 2 ? 0 : along), z: (r + 0.5) * C + dz * off + (d % 2 ? along : 0), yaw: [0, -Math.PI / 2, Math.PI, Math.PI / 2][d] });
      }
    }
  }
  return out;
}

// ------------------------------------------------------------------ decorations
// (a factory: props.js hands it its helpers, K, so this file never imports the browser's modules)

/** The inside face of wall d of cell (c, r), as a run (for onFace / plate). */
function faceOf(c, r, d) {
  const [dx, dz] = DIRS[d];
  if (d % 2 === 0) return { along: 'x', line: (r + (d === 2 ? 1 : 0)) * C - dz * HW, s0: c * C, s1: (c + 1) * C, n: [0, -dz], holes: [], id: (r * 997 + c) * 4 + d, cells: [[c, r]] };
  return { along: 'z', line: (c + (d === 1 ? 1 : 0)) * C - dx * HW, s0: r * C, s1: (r + 1) * C, n: [-dx, 0], holes: [], id: (r * 997 + c) * 4 + d, cells: [[c, r]] };
}
const onFaceOf = (run, s, y, d) => (run.along === 'x' ? [s, y, run.line + run.n[1] * d] : [run.line + run.n[0] * d, y, s]);
const atlasUv = (k) => (i) => { const c = i % k; const r = Math.floor(i / k) % k; return [c / k, 1 - (r + 1) / k, (c + 1) / k, 1 - r / k]; };
const UV4 = atlasUv(4);

/** The puddles on the walkways (where it's wet, never in the water): the props draw them, the fx ripples them. */
export function puddlesOf(map) {
  if (map._swPuddles) return map._swPuddles;
  const out = [];
  eachCell(map, (c, r, i) => {
    const d = map.damp[i];
    if (d < 0.35 || (map.lift && c === map.lift.c && r === map.lift.r) || (map.vault && c === map.vault.c && r === map.vault.r)) return;
    for (let k = 0; k < 2; k++) {
      if (hash2(c * 5 + k, r, map.seed + 1) > d * 0.7) continue;
      const x = (c + 0.18 + hash2(c * 3 + k, r, map.seed + 2) * 0.64) * C; const z = (r + 0.18 + hash2(c, r * 3 + k, map.seed + 3) * 0.64) * C;
      const rad = 0.3 + hash2(c + k, r + 7, map.seed + 4) * 0.35;
      if (inTheWay(map, [x - rad * 0.7, z - rad * 0.7, x + rad * 0.7, z + rad * 0.7])) continue;
      out.push({ x, z, rad, a: hash2(c, r + k, map.seed + 5) * TAU, k: out.length, drip: hash2(c + 3, r + k, map.seed + 6) < 0.5 });
    }
  });
  Object.defineProperty(map, '_swPuddles', { value: out, configurable: true });
  return out;
}

/** The signs (an atlas of 16): warnings, the tunnels' names, a depth gauge. */
const SIGNS = [
  ['danger', 'DANGER', 'DEEP WATER'], ['danger', 'DANGER', 'TOXIC GAS'], ['warn', 'CONFINED', 'SPACE'], ['warn', 'CAUTION', 'SLIPPERY'],
  ['name', 'TUNNEL 7B', 'N. INTERCEPTOR'], ['name', 'TUNNEL 12', 'STORM RELIEF'], ['name', 'TUNNEL 3', 'HIGH LEVEL'], ['name', 'OUTFALL', 'NO. 4'],
  ['ban', 'NO ENTRY', 'WITHOUT PERMIT'], ['must', 'GAS MONITOR', 'MUST BE WORN'], ['info', 'PUMP', 'STATION 2'], ['info', 'MAINTENANCE', 'STAFF ONLY'],
  ['aid', 'FIRST AID', ''], ['warn', 'MIND YOUR', 'HEAD'], ['gauge', '', ''], ['name', 'JUNCTION', 'CHAMBER 9'],
];
function signsTex(lib) {
  return lib.canvas('sw-signs', 512, (g, w) => {
    const S = w / 4;
    SIGNS.forEach(([kind, a, b], i) => {
      const x = (i % 4) * S; const y = Math.floor(i / 4) * S; const cx = x + S / 2;
      if (kind === 'gauge') {
        g.fillStyle = '#f0ece0'; g.fillRect(x + 40, y, 48, S); g.fillStyle = '#1b1b1b';
        for (let k = 0; k < 10; k++) { g.fillRect(x + 40, y + k * (S / 10), k % 2 ? 18 : 30, 3); g.font = 'bold 13px Arial, sans-serif, "Noto Color Emoji"'; if (k % 2 === 0) g.fillText(`${(1 - k / 10).toFixed(1)}`, x + 72, y + k * (S / 10) + 12); }
        return;
      }
      const bg = { danger: '#efece4', warn: '#e8c21e', name: '#1d3550', ban: '#efece4', must: '#1f5fae', info: '#e6e3da', aid: '#1c8a3c' }[kind];
      g.fillStyle = bg; g.fillRect(x + 2, y + 2, S - 4, S - 4);
      if (kind === 'danger') { g.fillStyle = '#c21d14'; g.fillRect(x + 2, y + 2, S - 4, 44); }
      g.strokeStyle = kind === 'name' || kind === 'must' || kind === 'aid' ? '#e8e8e2' : '#333'; g.lineWidth = 3; g.strokeRect(x + 6, y + 6, S - 12, S - 12);
      if (kind === 'aid') { g.fillStyle = '#f4f4f0'; g.fillRect(cx - 9, y + 26, 18, 56); g.fillRect(cx - 28, y + 45, 56, 18); }
      if (kind === 'warn') { g.fillStyle = '#141414'; g.beginPath(); g.moveTo(cx, y + 16); g.lineTo(cx + 30, y + 66); g.lineTo(cx - 30, y + 66); g.closePath(); g.fill(); g.fillStyle = '#e8c21e'; g.fillRect(cx - 3, y + 34, 6, 16); g.fillRect(cx - 3, y + 54, 6, 5); }
      if (kind === 'ban') { g.strokeStyle = '#c21d14'; g.lineWidth = 7; g.beginPath(); g.arc(cx, y + 44, 26, 0, TAU); g.stroke(); g.beginPath(); g.moveTo(cx - 18, y + 26); g.lineTo(cx + 18, y + 62); g.stroke(); }
      if (kind === 'must') { g.fillStyle = '#f4f4f0'; g.beginPath(); g.arc(cx, y + 44, 26, 0, TAU); g.fill(); }
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillStyle = kind === 'danger' ? '#f4f4f0' : kind === 'name' || kind === 'must' || kind === 'aid' ? '#f2f2ee' : '#151515';
      g.font = `bold ${a.length > 9 ? 16 : 20}px Arial, sans-serif, "Noto Color Emoji"`; g.fillText(a, cx, y + (kind === 'danger' ? 25 : kind === 'name' || kind === 'info' ? S * 0.4 : S * 0.75));
      g.fillStyle = kind === 'danger' ? '#151515' : g.fillStyle;
      g.font = `bold ${b.length > 12 ? 12 : 15}px Arial, sans-serif, "Noto Color Emoji"`; g.fillText(b, cx, y + (kind === 'danger' ? S * 0.62 : kind === 'name' || kind === 'info' ? S * 0.6 : S * 0.89));
      const grd = g.createLinearGradient(0, y, 0, y + S); grd.addColorStop(0, 'rgba(40,46,24,0)'); grd.addColorStop(1, 'rgba(40,46,24,0.4)');
      g.fillStyle = grd; g.fillRect(x, y, S, S);
    });
  });
}

/** A grating (steel bars: what's under a bridge's deck, a sump's grate), light let through the ceiling grates. */
function grateTex(lib, light = false) {
  return lib.canvas(light ? 'sw-grate-sky' : 'sw-grate', 128, (g, w) => {
    g.fillStyle = light ? '#cfd8e0' : '#1a1b1b'; g.fillRect(0, 0, w, w);
    g.fillStyle = light ? '#1c1d1e' : '#6c7175';
    for (let k = 0; k < w; k += 16) { g.fillRect(k, 0, 5, w); g.fillRect(0, k, w, 3); }
    if (light) { const grd = g.createRadialGradient(w / 2, w / 2, 4, w / 2, w / 2, w * 0.7); grd.addColorStop(0, 'rgba(255,255,255,0.35)'); grd.addColorStop(1, 'rgba(0,0,0,0.25)'); g.fillStyle = grd; g.fillRect(0, 0, w, w); }
  }, { repeat: true });
}

function sewerProps(K) {
  const { onFace, faceYaw, spans, inHole, eachPillar, puddleMat, ceilingPipes, plate, cellLit, glowMaterial, wallPipe, valve, gauge, gaugeTex, PIPE_COLS } = K;
  return {
    materials(T, lib, U) {
      const tex = (k, o = {}) => { const t = lib.get(k); return cellLit(new T.MeshStandardMaterial({ map: t.map, normalMap: t.normalMap, roughnessMap: t.roughnessMap, roughness: 1, vertexColors: true, ...o }), U); };
      const col = (c, o = {}) => cellLit(new T.MeshStandardMaterial({ color: c, roughness: 0.6, metalness: 0.2, vertexColors: true, ...o }), U);
      const decal = (o) => cellLit(new T.MeshStandardMaterial({ roughness: 0.8, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2, vertexColors: true, ...o }), U);
      const sign = (map, o = {}) => cellLit(new T.MeshStandardMaterial({ map, roughness: 0.6, vertexColors: true, ...o }), U);
      const gr = grateTex(lib);
      return {
        brick: { m: tex('wall'), shadow: true },
        cove: { m: tex('wall') }, // (the vaulting and the lintels: no shadows)
        stone: { m: tex('stone') },
        plain: { m: col(0xffffff, { metalness: 0.4, roughness: 0.55 }), shadow: true }, // (everything plain-coloured: SW_PLAIN)
        pipe: { m: tex('pipe', { metalness: 0.5 }), shadow: true },
        concrete: { m: tex('ceiling') },
        grating: { m: cellLit(new T.MeshStandardMaterial({ map: gr, roughness: 0.5, metalness: 0.6, vertexColors: true }), U) },
        gauge: { m: sign(gaugeTex(lib), { roughness: 0.3 }) },
        signs: { m: sign(signsTex(lib)) },
        slime: { m: decal({ color: 0x2c3a1c, roughness: 0.3, transparent: true, opacity: 0.75, depthWrite: false }), order: 1 },
        stain: { m: decal({ color: 0x3c4418, roughness: 0.5, transparent: true, opacity: 0.32, depthWrite: false }), order: 1 },
        dark: { m: new T.MeshBasicMaterial({ color: 0x030303 }) },
        sky: { m: glowMaterial(T, U, grateTex(lib, true), { gain: 2.6, dim: [0.2, 0.22, 0.24] }) },
        lamp: { m: glowMaterial(T, U, null, { color: 0x6dff6a, gain: 2.2, dim: [0.1, 0.3, 0.1] }) },
        redLamp: { m: glowMaterial(T, U, null, { color: 0xff3a1a, gain: 2.2, dim: [0.3, 0.06, 0.05] }) },
        puddle: { m: puddleMat(T, lib, U, 0x0c1008, 0.65), order: 1 },
      };
    },

    fixed(X) {
      wrapB(X, SW_PLAIN);
      const { map, h, B, emitters } = X;
      const sw = map.sw; const { cols } = map;
      // pipes and ducts overhead, dripping where it's wet
      ceilingPipes(X, { lines: 0.42, r: [0.06, 0.14], y: [2.62, 2.84], cols: PIPE_COLS, drip: 0.4, ducts: 0.2 });
      // the channels' stone kerbs; grated bridges across them; a sump where each stretch of water drains away
      eachCell(map, (c, r, i) => {
        const rects = waterOf(map, i); if (!rects.length) return;
        const k = CH.kerb; const y = CH.kerbH / 2;
        const b = sw.chan[i] | sw.ext[i];
        for (const [x0, z0, x1, z1, d] of rects) {
          if (d < 0) {
            // (the middle: a kerb along each side the water doesn't go on through)
            if (!(b & 1)) B.at('stone', x0, z0).box((x0 + x1) / 2, y, z0 - k / 2, x1 - x0 + 2 * k, CH.kerbH, k, { m: 0.8 });
            if (!(b & 4)) B.at('stone', x0, z1).box((x0 + x1) / 2, y, z1 + k / 2, x1 - x0 + 2 * k, CH.kerbH, k, { m: 0.8 });
            if (!(b & 8)) B.at('stone', x0, z0).box(x0 - k / 2, y, (z0 + z1) / 2, k, CH.kerbH, z1 - z0, { m: 0.8 });
            if (!(b & 2)) B.at('stone', x1, z0).box(x1 + k / 2, y, (z0 + z1) / 2, k, CH.kerbH, z1 - z0, { m: 0.8 });
            continue;
          }
          if (d % 2 === 0) for (const xx of [x0 - k / 2, x1 + k / 2]) B.at('stone', xx, (z0 + z1) / 2).box(xx, y, (z0 + z1) / 2, k, CH.kerbH, z1 - z0, { m: 0.8 });
          else for (const zz of [z0 - k / 2, z1 + k / 2]) B.at('stone', (x0 + x1) / 2, zz).box((x0 + x1) / 2, y, zz, x1 - x0, CH.kerbH, k, { m: 0.8 });
          // (green slime down the inside of the kerbs)
        }
        if (sw.bridge[i]) {
          const x = (c + 0.5) * C; const z = (r + 0.5) * C; const across = sw.chan[i] === 5 ? 'x' : 'z';
          const w = (sw.wide[i] ? CH.wide : CH.w) + 2 * k + 0.2; const L = CH.bridge;
          const sx = across === 'x' ? w : L; const sz = across === 'x' ? L : w;
          B.at('grating', x, z).box(x, CH.kerbH + 0.035, z, sx, 0.03, sz, { m: 0.5, col: [0.9, 0.9, 0.9] });
          for (const sg of [-1, 1]) { const ox = across === 'x' ? 0 : sg * (sx / 2); const oz = across === 'x' ? sg * (sz / 2) : 0; B.at('steel', x + ox, z + oz).box(x + ox, CH.kerbH + 0.03, z + oz, across === 'x' ? sx : 0.04, 0.08, across === 'x' ? 0.04 : sz); }
        }
        if (sw.sinks.includes(i)) {
          const x = (c + 0.5) * C; const z = (r + 0.5) * C; const R = (sw.wide[i] ? CH.wide : CH.w) * 0.42;
          B.at('grating', x, z).cyl([x, CH.water + 0.012, z], [x, CH.water + 0.02, z], R, { segs: 16, caps: true, m: 0.4 });
          B.at('rusty', x, z).cyl([x, CH.water - 0.02, z], [x, CH.water + 0.03, z], R + 0.04, { segs: 16 });
        }
        void h;
      });
      // puddles on the walkways (the fx ripples the ones under a drip)
      for (const p of puddlesOf(map)) {
        const ca = Math.cos(p.a) * p.rad; const sa = Math.sin(p.a) * p.rad; const y = 0.003;
        B.at('puddle', p.x, p.z).quad([[p.x - ca + sa, y, p.z - sa - ca], [p.x + ca + sa, y, p.z + sa - ca], [p.x + ca - sa, y, p.z + sa + ca], [p.x - ca - sa, y, p.z - sa + ca]], [0, 1, 0], [[0, 0], [1, 0], [1, 1], [0, 1]]);
      }
      // daylight through the grates: a grating in the ceiling, its frame (and the shaft: the fx's light beam)
      for (const g of sw.grates) {
        const f = faceOf(g.c, g.r, g.side); const p = onFaceOf(f, (f.s0 + f.s1) / 2, 2.995, 0.5);
        B.at('sky', p[0], p[2]).quad([[p[0] - 0.42, 2.995, p[2] - 0.42], [p[0] + 0.42, 2.995, p[2] - 0.42], [p[0] + 0.42, 2.995, p[2] + 0.42], [p[0] - 0.42, 2.995, p[2] + 0.42]], [0, -1, 0], [[0, 0], [2, 0], [2, 2], [0, 2]]);
        for (const [ox, oz, sx, sz] of [[0, -0.46, 0.96, 0.08], [0, 0.46, 0.96, 0.08], [-0.46, 0, 0.08, 0.96], [0.46, 0, 0.08, 0.96]]) B.at('rusty', p[0] + ox, p[2] + oz).box(p[0] + ox, 2.97, p[2] + oz, sx, 0.06, sz);
      }
      void emitters; void cols;
    },

    walls(X) {
      wrapB(X, SW_PLAIN);
      const { map, h, B, wallEmitters } = X;
      const sw = map.sw; const { cols } = map;
      const at = roomIndex(map);
      const kindAt = (c, r) => (M.inside(map, c, r) ? (at[r * cols + c] < 0 ? 'tunnel' : map.rooms[at[r * cols + c]].kind) : null);
      const L = map.lift; const V = map.vault;
      const special = (c, r) => (L && c === L.c && r === L.r) || (V && c === V.c && r === V.r);
      if (V) for (const run of X.runs) for (const s of V.switches) {
        const on = run.along === 'x' ? (s.side === 0 || s.side === 2) && Math.abs(run.line - (s.z + (s.side === 0 ? -0.1 : 0.1))) < 0.1 : (s.side === 1 || s.side === 3) && Math.abs(run.line - (s.x + (s.side === 3 ? -0.1 : 0.1))) < 0.1;
        if (on) { const p = run.along === 'x' ? s.x : s.z; if (p > run.s0 - 0.5 && p < run.s1 + 0.5) run.holes.push([p - 0.45, p + 0.45]); }
      }
      // (the walls' own things: keep the pipes off them)
      const own = [...sw.vents.map((o) => [o, 0.5]), ...sw.grates.map((o) => [o, 0.6]), ...sw.outfalls.map((o) => [o, o.big ? 0.7 : 0.4])];
      for (const run of X.runs) for (const [o, half] of own) {
        const f = faceOf(o.c, o.r, o.side);
        if (f.along !== run.along || Math.abs(f.line - run.line) > 0.05) continue;
        const mid = (f.s0 + f.s1) / 2; if (mid > run.s0 - 0.5 && mid < run.s1 + 0.5) run.holes.push([mid - half, mid + half]);
      }
      // pillars: the storm hall's brick piers; the pump rooms' pumps
      eachPillar(map, (x, z, id) => {
        const c = Math.min(cols - 1, Math.floor((x + 0.01) / C)); const r = Math.min(map.rows - 1, Math.floor((z + 0.01) / C));
        if (kindAt(c, r) === 'pump') { pump(X, x, z, id); return; }
        B.at('brick', x, z).box(x, 1.5, z, 0.66, 3.0, 0.66, { m: 3, mv: 3, skip: ['top', 'bottom'] });
        B.at('stone', x, z).box(x, 0.12, z, 0.78, 0.24, 0.78, { m: 0.8, skip: ['bottom'] });
        B.at('stone', x, z).box(x, 2.88, z, 0.78, 0.18, 0.78, { m: 0.8, skip: ['top'] });
      });
      // openings into the rooms: a brick lintel with a stone keystone
      for (let r = 0; r < map.rows; r++) for (let c = 0; c < cols; c++) for (const d of [1, 2]) {
        const c2 = c + DIRS[d][0]; const r2 = r + DIRS[d][1];
        if (!M.inside(map, c2, r2) || wallAt(map, c, r, d) || special(c, r) || special(c2, r2) || at[r * cols + c] === at[r2 * cols + c2]) continue;
        const lx = (c + 0.5) * C + DIRS[d][0] * C / 2; const lz = (r + 0.5) * C + DIRS[d][1] * C / 2; const yaw = d % 2 ? Math.PI / 2 : 0;
        B.at('cove', lx, lz).box(lx, 2.7, lz, C, 0.6, 0.3, { yaw, m: 3, mv: 3, v0: 2.4 });
        B.at('stone', lx, lz).box(lx, 2.48, lz, 0.32, 0.22, 0.34, { yaw });
      }
      for (const run of X.runs) {
        const c0 = run.cells[0][0]; const r0 = run.cells[0][1];
        if (run.cells.some(([c, r]) => special(c, r))) continue;
        const k = kindAt(c0, r0);
        const yaw = faceYaw(run);
        // the tunnels: vaulted (a brick cove up into the ceiling along each wall), slime along the bottom
        if (k === 'tunnel' || k === 'chamber' || k === 'storm') {
          const a = onFace(run, run.s0, 2.15, 0); const b = onFace(run, run.s1, 2.15, 0);
          const pts = [[0, 2.15], [0.12, 2.55], [0.32, 2.82], [0.62, 3.0]];
          for (let j = 0; j < 3; j++) {
            const [d0, y0] = pts[j]; const [d1, y1] = pts[j + 1];
            const p0 = onFace(run, run.s0, y0, d0); const p1 = onFace(run, run.s1, y0, d0); const p2 = onFace(run, run.s1, y1, d1); const p3 = onFace(run, run.s0, y1, d1);
            const ny = (d1 - d0); const nn = (y1 - y0); const L2 = Math.hypot(ny, nn);
            const nrm = [run.n[0] * nn / L2, -ny / L2, run.n[1] * nn / L2];
            B.at('cove', (p0[0] + p2[0]) / 2, (p0[2] + p2[2]) / 2).quad([p0, p1, p2, p3], nrm, [[run.s0 / 3, (2.15 + j * 0.3) / 3], [run.s1 / 3, (2.15 + j * 0.3) / 3], [run.s1 / 3, (2.45 + j * 0.3) / 3], [run.s0 / 3, (2.45 + j * 0.3) / 3]], [0.86, 0.84, 0.8]);
          }
          const s0 = onFace(run, run.s0, 0, 0.004); const s1 = onFace(run, run.s1, 0, 0.004); const s2 = onFace(run, run.s1, 0.42, 0.004); const s3 = onFace(run, run.s0, 0.42, 0.004);
          B.at('slime', s0[0], s0[2]).quad([s0, s1, s2, s3], [run.n[0], 0, run.n[1]], [[0, 0], [1, 0], [1, 1], [0, 1]]);
          void a; void b;
        }
        // pipes along the walls (as there always were here): one to three, flanges, valves, gauges, steam from the joints
        const nP = k === 'maint' ? (h(run.id, 1) < 0.5 ? 1 : 0) : 1 + Math.floor(h(run.id, 1) * 2.6);
        const slots = [0.55, 0.78, 1.95, 2.3, 2.05];
        const used = [];
        for (let j = 0; j < nP; j++) {
          let y = slots[Math.floor(h(run.id, 10 + j) * slots.length)]; if (used.includes(y)) y = slots.find((v) => !used.includes(v)); used.push(y);
          const rr = (k === 'pump' ? 0.08 : 0.035) + h(run.id, 20 + j) * (k === 'pump' ? 0.09 : 0.06);
          const colr = PIPE_COLS[Math.floor(h(run.id, 30 + j) * PIPE_COLS.length)];
          for (const [a, b] of spans(run.s0 + 0.05, run.s1 - 0.05, run.holes, 0.6)) {
            const fl = wallPipe(B, 'pipe', run, a, b, y, rr, colr, (i2, j2) => h(run.id + i2 * 7, j2 + j * 5));
            for (const f of fl) if (h(run.id, Math.round(f.s * 10), j) < 0.1) wallEmitters.push({ kind: 'steam', at: f.at, n: [run.n[0], 0, run.n[1]], phase: h(run.id, 77, j) });
          }
          if (h(run.id, 40 + j) < 0.2) { const s = run.s0 + 0.3 + h(run.id, 41 + j) * Math.max(0, run.s1 - run.s0 - 0.6); if (!inHole(run, s, 0.2)) valve(B, run, s, y, rr, 0.012 + rr); }
          if (h(run.id, 50 + j) < 0.12) { const s = run.s0 + 0.3 + h(run.id, 51 + j) * Math.max(0, run.s1 - run.s0 - 0.6); if (!inHole(run, s, 0.2)) gauge(B, run, s, y, rr, 0.012 + rr); }
        }
        // signs, a depth gauge by the water, the rooms' own things
        const mid = (run.s0 + run.s1) / 2; const free = (s, half) => s - half > run.s0 + 0.05 && s + half < run.s1 - 0.05 && !inHole(run, s, half);
        const q = (n) => h(run.id, 90 + n);
        if (k === 'tunnel' || k === 'chamber' || k === 'storm') {
          if (q(1) < 0.14 && free(mid, 0.2)) plate(B, 'signs', run, mid, 1.5, 0.36, 0.36, 0.006, UV4([0, 1, 2, 3, 8, 9, 13][Math.floor(q(2) * 7)]));
          else if (q(1) < 0.24 && free(mid, 0.3)) plate(B, 'signs', run, mid, 1.65, 0.5, 0.36, 0.006, UV4(k === 'chamber' ? 15 : [4, 5, 6][Math.floor(q(2) * 3)]));
        } else if (k === 'pump') {
          if (q(1) < 0.55 && free(mid, 0.4)) { // a control panel: gauges, a lamp lit green
            const p = onFace(run, mid, 1.35, 0.11); B.at('steel', p[0], p[2]).box(p[0], p[1], p[2], 0.7, 0.9, 0.22, { yaw, col: [0.55, 0.6, 0.62] });
            for (const o of [-0.18, 0.18]) gauge(B, run, mid + o, 1.3, 0, 0.23);
            const l = onFace(run, mid, 1.65, 0.222); B.at(q(3) < 0.75 ? 'lamp' : 'redLamp', l[0], l[2]).box(l[0], l[1], l[2], 0.07, 0.07, 0.004, { yaw });
            plate(B, 'signs', run, mid, 2.0, 0.34, 0.34, 0.006, UV4(10));
          }
        } else if (k === 'maint') {
          if (q(1) < 0.45 && free(mid, 0.45)) { // pegs: waders, a hard hat or two
            for (let j = 0; j < 3; j++) {
              const s = mid - 0.3 + j * 0.3; const p = onFace(run, s, 1.55, 0.05); B.at('steel', p[0], p[2]).box(p[0], p[1], p[2], 0.03, 0.03, 0.1, { yaw });
              if (j % 2 === 0) { const w = onFace(run, s, 1.05, 0.09); B.at('boots', w[0], w[2]).box(w[0], w[1], w[2], 0.26, 0.95, 0.12, { yaw }); } else { const hh = onFace(run, s, 1.5, 0.13); B.at('yellow', hh[0], hh[2]).cyl([hh[0], 1.42, hh[2]], [hh[0], 1.55, hh[2]], 0.13, { r2: 0.09, segs: 12, caps: true }); }
            }
          } else if (q(1) < 0.7 && free(mid, 0.2)) { plate(B, 'signs', run, mid, 1.5, 0.3, 0.3, 0.006, UV4(12)); const p = onFace(run, mid, 1.1, 0.07); B.at('green', p[0], p[2]).box(p[0], p[1], p[2], 0.34, 0.26, 0.12, { yaw }); }
          else if (free(mid, 0.2)) plate(B, 'signs', run, mid, 1.7, 0.36, 0.36, 0.006, UV4(11));
        }
      }
      // gas vents, low on the walls: a louvred grille, the brick round it stained yellow-green
      for (const v of sw.vents) {
        if (!wallAt(map, v.c, v.r, v.side)) continue;
        const f = faceOf(v.c, v.r, v.side); const mid = (f.s0 + f.s1) / 2; const yaw = faceYaw(f);
        const p = onFace(f, mid, 0.45, 0.04); B.at('rusty', p[0], p[2]).box(p[0], p[1], p[2], 0.56, 0.4, 0.08, { yaw });
        for (let j = 0; j < 5; j++) { const s = onFace(f, mid, 0.31 + j * 0.07, 0.085); B.at('dark', s[0], s[2]).box(s[0], s[1], s[2], 0.46, 0.025, 0.004, { yaw }); }
        const a = onFace(f, mid - 0.55, 0.15, 0.003); const b = onFace(f, mid + 0.55, 0.15, 0.003); const c2 = onFace(f, mid + 0.4, 1.15, 0.003); const d2 = onFace(f, mid - 0.4, 1.15, 0.003);
        B.at('stain', a[0], a[2]).quad([a, b, c2, d2], [f.n[0], 0, f.n[1]], [[0, 0], [1, 0], [1, 1], [0, 1]]);
      }
      // ladders up to the grates: two rails, rungs every 30 cm, a hoop at the top
      for (const g of sw.grates) {
        if (!wallAt(map, g.c, g.r, g.side)) continue;
        const f = faceOf(g.c, g.r, g.side); const mid = (f.s0 + f.s1) / 2;
        for (const o of [-0.22, 0.22]) { const a = onFace(f, mid + o, 0, 0.16); B.at('rusty', a[0], a[2]).cyl(a, [a[0], 3.0, a[2]], 0.022, { segs: 6 }); const br = onFace(f, mid + o, 1.6, 0.08); B.at('steel', br[0], br[2]).box(br[0], br[1], br[2], 0.03, 0.04, 0.16, { yaw: faceYaw(f) }); }
        for (let y = 0.3; y < 2.95; y += 0.3) { const a = onFace(f, mid - 0.22, y, 0.16); const b = onFace(f, mid + 0.22, y, 0.16); B.at('rusty', a[0], a[2]).cyl(a, b, 0.014, { segs: 5 }); }
        plate(B, 'signs', f, mid + 0.6, 1.6, 0.3, 0.3, 0.006, UV4(2));
      }
      // outfall pipes in the dead ends (a big concrete mouth, low), inlets in the walls (smaller, high up, turning down)
      for (const o of sw.outfalls) {
        if (!wallAt(map, o.c, o.r, o.side)) continue;
        const f = faceOf(o.c, o.r, o.side); const mid = (f.s0 + f.s1) / 2;
        if (o.big) {
          const a = onFace(f, mid, 0.5, -0.05); const b = onFace(f, mid, 0.5, 0.42);
          B.at('concrete', a[0], a[2]).cyl(a, b, 0.36, { segs: 14 });
          const m0 = onFace(f, mid, 0.5, 0.425); B.at('dark', m0[0], m0[2]).cyl(m0, onFace(f, mid, 0.5, 0.43), 0.29, { segs: 14, caps: true });
          const st = onFace(f, mid, 0.5, 0.3); B.at('rusty', st[0], st[2]).cyl(st, onFace(f, mid, 0.5, 0.44), 0.375, { segs: 14 });
          plate(B, 'signs', f, mid, 1.95, 0.24, 0.6, 0.006, UV4(14)); // (a depth gauge)
        } else {
          const y = INLET.y; const a = onFace(f, mid, y, -0.02); const b = onFace(f, mid, y, INLET.out); const rr = 0.09 + h(o.c, o.r, 3) * 0.05;
          B.at('pipe', a[0], a[2]).cyl(a, b, rr, { segs: 10, col: PIPE_COLS[Math.floor(h(o.c, o.r, 4) * PIPE_COLS.length)] });
          B.at('pipe', b[0], b[2]).cyl(b, [b[0], y - INLET.drop, b[2]], rr, { segs: 10, col: PIPE_COLS[Math.floor(h(o.c, o.r, 4) * PIPE_COLS.length)] });
          B.at('dark', b[0], b[2]).cyl([b[0], y - INLET.drop - 0.001, b[2]], [b[0], y - INLET.drop - 0.005, b[2]], rr * 0.85, { segs: 10, caps: true });
        }
      }
    },
  };

  /** A pump (where a pillar stands in a pump room): a motor on a pump body, the big pipes into it from the floor and up
   *  to the ceiling, a guard rail round it. */
  function pump(X, x, z, id) {
    const { h, B } = X;
    const col = PIPE_COLS[Math.floor(h(id, 1) * PIPE_COLS.length)];
    B.at('concrete', x, z).box(x, 0.1, z, 1.0, 0.2, 1.0, { m: 1, skip: ['bottom'] });
    B.at('pipe', x, z).cyl([x, 0.2, z], [x, 0.95, z], 0.38, { segs: 16, caps: true, col: [0.25, 0.33, 0.45] });
    B.at('pipe', x, z).cyl([x, 0.95, z], [x, 1.85, z], 0.26, { segs: 14, caps: true, col: [0.3, 0.42, 0.55] });
    for (let k = 0; k < 8; k++) { const a = (k / 8) * TAU; B.at('steel', x, z).box(x + Math.cos(a) * 0.27, 1.4, z + Math.sin(a) * 0.27, 0.04, 0.8, 0.04); }
    B.at('pipe', x, z).cyl([x, 1.85, z], [x, 3.0, z], 0.07, { segs: 8, col: [0.4, 0.4, 0.4] }); // (its cable conduit)
    B.at('pipe', x, z).cyl([x + 0.3, 0.55, z], [x + 0.8, 0.55, z], 0.16, { segs: 12, col });
    B.at('pipe', x, z).cyl([x + 0.8, 0.55, z], [x + 0.8, 3.0, z], 0.16, { segs: 12, col });
    B.at('valve', x, z).cyl([x + 0.8, 1.5, z - 0.16], [x + 0.8, 1.5, z - 0.3], 0.02, { segs: 6 });
  }
}

/** The plain colours (wrapB): ducts, steel, valves, the maintenance room's things. */
const SW_PLAIN = { duct: 0x6e706c, steel: 0x3a3e40, valve: 0xa3201a, yellow: 0xd9a514, green: 0x2f6a3a, cloth: 0x2d3a52, boots: 0x1d3a22, rusty: ['pipe', 0x8a6a52] };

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

/** The inlets: how high their pipes come out of the wall, how far, and how far they turn down (the water falls from there
 *  into the channel, past the walkway). The outfalls: how high their mouths are, how far out. */
const INLET = { y: 2.2, out: 0.84, drop: 0.16 };
const OUTFALL = { y: 0.5, out: 0.43 };

// ------------------------------------------------------------------ special effects
/** Murky water (it flows along v), foam streaks (alpha), floating bits (alpha), a light shaft (alpha, soft-edged). */
function waterTex(lib) {
  return lib.canvas('sw-water', 256, (g, w) => {
    const r = (k) => { const s = Math.sin(k * 91.7) * 43758.5453; return s - Math.floor(s); };
    g.fillStyle = '#3b4527'; g.fillRect(0, 0, w, w);
    for (let k = 0; k < 900; k++) {
      const x = r(k) * w; const y = r(k + 0.37) * w; const len = 6 + r(k + 0.71) * 30; const a = 0.04 + r(k + 1.3) * 0.1;
      g.fillStyle = r(k + 2.1) < 0.55 ? `rgba(112,126,76,${a})` : `rgba(22,26,14,${a * 1.3})`;
      for (const oy of [-w, 0, w]) g.fillRect(x, y + oy, 1.5 + r(k + 3.3) * 3, len);
    }
    for (let k = 0; k < 140; k++) { g.fillStyle = `rgba(150,160,120,${0.05 + r(k + 9) * 0.1})`; g.fillRect(r(k + 4) * w, r(k + 5) * w, 1.5, 4 + r(k + 6) * 10); }
  }, { repeat: true });
}
function foamTex(lib) {
  return lib.canvas('sw-foam', 128, (g, w) => {
    const r = (k) => { const s = Math.sin(k * 37.13) * 43758.5453; return s - Math.floor(s); };
    g.fillStyle = '#000'; g.fillRect(0, 0, w, w);
    for (let k = 0; k < 45; k++) {
      const x = r(k) * w; const y = r(k + 0.5) * w; const len = 6 + r(k + 0.9) * 26; const a = 0.08 + r(k + 1.7) * 0.3;
      g.fillStyle = `rgba(255,255,255,${a})`;
      for (const oy of [-w, 0, w]) { g.beginPath(); g.ellipse(x, y + oy, 1 + r(k + 2) * 2.5, len / 2, 0, 0, TAU); g.fill(); }
    }
  }, { repeat: true, srgb: false });
}
function bitTex(lib) {
  return lib.canvas('sw-bit', 64, (g, w) => {
    g.clearRect(0, 0, w, w);
    const r = (k) => { const s = Math.sin(k * 12.3) * 43758.5453; return s - Math.floor(s); };
    for (let k = 0; k < 9; k++) { const x = w * (0.3 + r(k) * 0.4); const y = w * (0.3 + r(k + 1) * 0.4); const rad = w * (0.08 + r(k + 2) * 0.14); const grd = g.createRadialGradient(x, y, 0, x, y, rad); grd.addColorStop(0, 'rgba(255,255,255,0.9)'); grd.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = grd; g.beginPath(); g.arc(x, y, rad, 0, TAU); g.fill(); }
  }, { srgb: false });
}
/** A puff of gas (alpha: thick in the middle, ragged at the edges). */
function gasTex(lib) {
  return lib.canvas('sw-gas', 128, (g, w) => {
    g.clearRect(0, 0, w, w);
    const r = (k) => { const s = Math.sin(k * 51.3) * 43758.5453; return s - Math.floor(s); };
    const grd = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w * 0.45);
    grd.addColorStop(0, 'rgba(255,255,255,0.7)'); grd.addColorStop(0.5, 'rgba(255,255,255,0.35)'); grd.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grd; g.fillRect(0, 0, w, w);
    for (let k = 0; k < 10; k++) { const x = w * (0.3 + r(k) * 0.4); const y = w * (0.3 + r(k + 1) * 0.4); const rad = w * (0.1 + r(k + 2) * 0.16); const gg = g.createRadialGradient(x, y, 0, x, y, rad); gg.addColorStop(0, 'rgba(255,255,255,0.35)'); gg.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gg; g.beginPath(); g.arc(x, y, rad, 0, TAU); g.fill(); }
  }, { srgb: false });
}
function shaftTex(lib) {
  return lib.canvas('sw-shaft', [64, 128], (g, w, h) => {
    const img = g.createImageData(w, h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const u = Math.abs(x / (w - 1) - 0.5) * 2; const v = y / (h - 1);
      const a = Math.max(0, 1 - u * u) * (0.25 + 0.75 * (1 - v)) * (0.85 + 0.15 * Math.sin(x * 0.9 + y * 0.05));
      const i = (y * w + x) * 4; img.data[i] = img.data[i + 1] = img.data[i + 2] = 255; img.data[i + 3] = Math.round(a * 255);
    }
    g.putImageData(img, 0, 0);
  }, { srgb: false });
}

/**
 * The sewer's moving parts: the water flowing down the channels (murky, foam streaks running on it, bits floating
 * along to the sumps), the outfalls and inlets pouring in (a falling stream, splashing), the gas puffing out of the vents
 * (green-yellow haze, a hiss: when it does is the server's too, for the coughs), grey daylight down the grates with dust
 * turning in it, drips rippling the puddles; and the sound of it all near you: the water, the pouring, the pumps.
 * Nothing's done for what's far away; nothing's made while it runs.
 */
function sewerFx(F) {
  const { T, map, U, lib, root } = F;
  const sw = map.sw; const { cols } = map;
  const meshes = [];
  const add = (m) => { root.add(m); meshes.push(m); return m; };
  const A = () => (F.audio && F.audio.ctx ? F.audio : null);
  // ---- the water: every channel's water as quads, its texture's v along the flow (so one scroll moves it all
  // downstream), in chunks of the level
  const wt = waterTex(lib); const ft = foamTex(lib);
  for (const t of [wt, ft]) t.wrapS = t.wrapT = T.RepeatWrapping;
  const chunks = new Map();
  const flowDir = (i, d) => { // (which way the water in this bit of the cell runs: [fx, fz])
    const down = sw.down[i];
    if (d < 0) { const k = down >= 0 ? down : [0, 1, 2, 3].find((j) => sw.chan[i] & BIT[j]) ?? 0; return [DIRS[k][0], DIRS[k][1]]; }
    if ((sw.ext[i] & BIT[d]) || down !== d) return [-DIRS[d][0], -DIRS[d][1]];
    return [DIRS[d][0], DIRS[d][1]];
  };
  eachCell(map, (c, r, i) => {
    const rects = waterOf(map, i); if (!rects.length) return;
    const key = `${Math.floor(c / 5)},${Math.floor(r / 5)}`;
    if (!chunks.has(key)) chunks.set(key, { pos: [], uv: [], uv2: [], idx: [] });
    const ch = chunks.get(key);
    for (const [x0, z0, x1, z1, d] of rects) {
      const [fx, fz] = flowDir(i, d);
      const base = ch.pos.length / 3; const y = CH.water;
      for (const [x, z] of [[x0, z0], [x1, z0], [x1, z1], [x0, z1]]) {
        ch.pos.push(x, y, z);
        const v = x * fx + z * fz; const u = x * -fz + z * fx;
        ch.uv.push(u / 1.4, v / 1.4); ch.uv2.push(u / 0.9, v / 0.9);
      }
      ch.idx.push(base, base + 3, base + 2, base, base + 2, base + 1);
    }
  });
  const waterMat = F.cellLit(new T.MeshStandardMaterial({ map: wt, color: 0xc4ccaa, roughness: 0.14, metalness: 0.05 }), U);
  const foamMat = F.cellLit(new T.MeshStandardMaterial({ color: 0xb9bea8, alphaMap: ft, transparent: true, opacity: 0.55, depthWrite: false, roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 }), U);
  const foamTexMoving = ft;
  for (const ch of chunks.values()) {
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(ch.pos, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(ch.uv, 2));
    g.setAttribute('normal', new T.Float32BufferAttribute(ch.pos.map((_, k) => (k % 3 === 1 ? 1 : 0)), 3));
    g.setIndex(ch.idx); g.computeBoundingSphere();
    const w = add(new T.Mesh(g, waterMat)); w.receiveShadow = true;
    const g2 = g.clone(); g2.setAttribute('uv', new T.Float32BufferAttribute(ch.uv2, 2));
    const f = add(new T.Mesh(g2, foamMat)); f.renderOrder = 2; f.position.y = 0.002;
  }
  // ---- what floats along: bits of foam and leaves, cell to cell downstream, to the sumps
  const wetCells = []; eachCell(map, (c, r, i) => { if (sw.chan[i]) wetCells.push(i); });
  const NB = Math.min(80, Math.max(10, Math.round(wetCells.length * 0.5)));
  const bits = wetCells.length ? F.sprites(bitTex(lib), NB, { flat: true, order: 3 }) : null;
  if (bits) add(bits.mesh);
  const bitState = []; for (let k = 0; k < NB; k++) bitState.push({ i: wetCells[Math.floor(F.hash(k, 3, map.seed % 997) * wetCells.length)], t: F.hash(k, 4), side: (F.hash(k, 5) - 0.5) * 0.5, sp: 0.35 + F.hash(k, 6) * 0.25, s: 0.07 + F.hash(k, 7) * 0.12, leaf: F.hash(k, 8) < 0.35, rot: F.hash(k, 9) * TAU });
  // ---- the outfalls and inlets pouring in: a falling stream each (two crossed ribbons), a splash where it lands
  const pours = sw.outfalls.map((o) => {
    const f = faceOfFx(o.c, o.r, o.side); const mid = (f.s0 + f.s1) / 2;
    const top = o.big ? onFaceFx(f, mid, OUTFALL.y - 0.18, OUTFALL.out) : onFaceFx(f, mid, INLET.y - INLET.drop, INLET.out);
    const land = o.big ? onFaceFx(f, mid, CH.water, OUTFALL.out + 0.3) : onFaceFx(f, mid, CH.water, INLET.out);
    return { o, f, top, land, w: o.big ? 0.5 : 0.11, n: f.n };
  });
  let pourMesh = null;
  const pourTex = waterTex(lib).clone(); pourTex.wrapS = pourTex.wrapT = T.RepeatWrapping; pourTex.needsUpdate = true;
  if (pours.length) {
    const pos = []; const uv = []; const idx = [];
    for (const p of pours) {
      const steps = 6;
      // (a sheet across the mouth of an outfall; a round stream from an inlet: two ribbons crossed)
      for (const [ax, az] of p.o.big ? [[-p.n[1], p.n[0]]] : [[-p.n[1], p.n[0]], [p.n[0], p.n[1]]]) {
        const base = pos.length / 3; const hw = p.w / 2;
        for (let k = 0; k <= steps; k++) {
          const t = k / steps; // (an arc: out of the mouth, falling)
          const x = p.top[0] + (p.land[0] - p.top[0]) * Math.sqrt(t); const z = p.top[2] + (p.land[2] - p.top[2]) * Math.sqrt(t); const y = p.top[1] + (p.land[1] - p.top[1]) * t * t;
          const sp = hw * (1 + t * 0.4);
          pos.push(x - ax * sp, y, z - az * sp, x + ax * sp, y, z + az * sp);
          uv.push(0, -t * 2.2, 1, -t * 2.2);
        }
        for (let k = 0; k < steps; k++) { const a = base + k * 2; idx.push(a, a + 1, a + 3, a, a + 3, a + 2); }
      }
    }
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); g.computeBoundingSphere();
    pourMesh = add(new T.Mesh(g, F.cellLit(new T.MeshStandardMaterial({ map: pourTex, color: 0xd8dcc8, transparent: true, opacity: 0.82, depthWrite: false, roughness: 0.2, side: T.DoubleSide }), U)));
    pourMesh.renderOrder = 2;
  }
  const splash = pours.length ? F.sprites(lib.puff(), 36, { order: 3 }) : null;
  if (splash) add(splash.mesh);
  // ---- the gas
  // (not lit like everything else: its own colour, dimmer in the dark but never gone, so a puff in a dead block still shows)
  const gas = sw.vents.length ? F.sprites(gasTex(lib), 100, { order: 4, lit: false }) : null;
  if (gas) add(gas.mesh);
  const ventLast = new Int32Array(sw.vents.length).fill(-1);
  // ---- daylight down the grates: a soft shaft of light (it lights nothing: the cell's own light does), dust turning in it
  const shafts = [];
  const shaftMat = new T.MeshBasicMaterial({ map: shaftTex(lib), transparent: true, depthWrite: false, blending: T.AdditiveBlending, side: T.DoubleSide, color: 0x9fb2c4, fog: true, opacity: 0.32 });
  if (sw.grates.length) {
    const pos = []; const uv = []; const idx = [];
    for (const gr of sw.grates) {
      const f = faceOfFx(gr.c, gr.r, gr.side); const p = onFaceFx(f, (f.s0 + f.s1) / 2, 0, 0.5); shafts.push(p);
      for (const ang of [0, Math.PI / 3, (2 * Math.PI) / 3]) {
        const cs = Math.cos(ang); const sn = Math.sin(ang); const base = pos.length / 3;
        pos.push(p[0] - cs * 0.42, 2.99, p[2] - sn * 0.42, p[0] + cs * 0.42, 2.99, p[2] + sn * 0.42, p[0] + cs * 0.75 + 0.15, 0.0, p[2] + sn * 0.75 + 0.1, p[0] - cs * 0.75 + 0.15, 0.0, p[2] - sn * 0.75 + 0.1);
        uv.push(0, 0, 1, 0, 1, 1, 0, 1); idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
      }
    }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeBoundingSphere();
    const m = add(new T.Mesh(g, shaftMat)); m.renderOrder = 5;
  }
  const motes = shafts.length ? F.sprites(lib.dot(), 48, { order: 5, blend: 'add', lit: false }) : null;
  if (motes) add(motes.mesh);
  // ---- drips into the puddles
  const pud = puddlesOf(map).filter((p) => p.drip);
  const period = pud.map((p) => 2.6 + F.hash(p.k, 7, map.seed % 997) * 4);
  const phase = pud.map((p) => F.hash(p.k, 8, map.seed % 997) * 10);
  const lastCycle = new Int32Array(pud.length).fill(-1);
  const ripples = pud.length ? F.sprites(ringTex(lib), 32, { flat: true, order: 2 }) : null;
  const drops = pud.length ? F.sprites(lib.dot(), 20, { order: 2 }) : null;
  if (ripples) add(ripples.mesh);
  if (drops) add(drops.mesh);
  const pumps = map.rooms.filter((rm) => rm.kind === 'pump').map((rm) => ({ x: (rm.c0 + rm.w / 2) * C, z: (rm.r0 + rm.h / 2) * C, next: 0 }));
  // ---- sound: the water nearest you, the nearest pouring
  let snd = null;
  const sndOn = (a) => {
    const c = a.ctx;
    const mk = (buf, type, freq, Q) => { const src = a.loop(buf); const f = c.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = Q; const g = c.createGain(); g.gain.value = 0; const pan = a.panner([0, 0, 0]); src.connect(f).connect(g).connect(pan); pan.connect(a.master); return { src, g, pan }; };
    return { flow: mk(a.pink, 'bandpass', 520, 0.6), pour: mk(a.white, 'bandpass', 1300, 0.8) };
  };
  const m4 = new T.Matrix4(); void m4;
  return {
    update(dt, now) {
      const camObj = F.camera(); if (!camObj) return;
      const cp = camObj.position; const t = now / 1000; const fun = F.fun(); const a = A();
      // the water runs, the foam faster
      wt.offset.y = -(t * 0.42 / 1.4) % 1; foamTexMoving.offset.y = -(t * 0.55 / 0.9) % 1; pourTex.offset.y = (t * 1.6) % 1;
      // the bits drift downstream (respawning near you when they're far off or reach a sump)
      if (bits) {
        for (let k = 0; k < NB; k++) {
          const b = bitState[k];
          const c = b.i % cols; const r = (b.i - c) / cols;
          const x0 = (c + 0.5) * C; const z0 = (r + 0.5) * C;
          if (Math.abs(x0 - cp.x) > 20 || Math.abs(z0 - cp.z) > 20 || sw.down[b.i] < 0) {
            const near = wetCells[Math.floor(Math.random() * wetCells.length)];
            const nc = near % cols; const nr = (near - nc) / cols;
            if (Math.abs((nc + 0.5) * C - cp.x) < 20 && Math.abs((nr + 0.5) * C - cp.z) < 20 && sw.down[near] >= 0) { b.i = near; b.t = Math.random(); }
            bits.hide(k); continue;
          }
          const d = sw.down[b.i]; const [dx, dz] = DIRS[d];
          b.t += (dt * b.sp) / C;
          if (b.t >= 1) { b.t -= 1; b.i += dz * cols + dx; continue; }
          const w = (sw.wide[b.i] ? CH.wide : CH.w) * 0.5 - 0.08;
          const x = x0 + dx * b.t * C + -dz * b.side * w * 2; const z = z0 + dz * b.t * C + dx * b.side * w * 2;
          b.rot += dt * 0.6 * (b.side > 0 ? 1 : -1);
          const lc = b.leaf ? (fun ? [1, 0.6, 0.8] : [0.42, 0.36, 0.18]) : (fun ? [0.8, 0.95, 1] : [0.82, 0.84, 0.74]);
          bits.set(k, x, CH.water + 0.006, z, b.s, b.leaf ? 0.95 : 0.6, lc[0], lc[1], lc[2], b.rot);
        }
        bits.flush();
      }
      // splashes where the streams land
      if (splash) {
        let si = 0;
        for (const p of pours) {
          if (Math.abs(p.land[0] - cp.x) > 18 || Math.abs(p.land[2] - cp.z) > 18) continue;
          for (let j = 0; j < 3 && si < 36; j++) {
            const ph = (t * (1.4 + j * 0.3) + j * 0.33) % 1;
            const s = (p.o.big ? 0.35 : 0.14) * (0.6 + ph * 0.8);
            splash.set(si++, p.land[0] + Math.sin(j * 2.1 + t) * 0.05, CH.water + 0.05 + ph * (p.o.big ? 0.25 : 0.12), p.land[2] + Math.cos(j * 1.7 + t) * 0.05, s, (1 - ph) * 0.45, fun ? 0.9 : 0.85, fun ? 0.95 : 0.88, fun ? 1 : 0.8, (j + t) % TAU);
          }
        }
        for (let i = si; i < 36; i++) splash.hide(i);
        splash.flush();
      }
      // the gas: each vent near you, puffing on its own schedule (the server's clock)
      if (gas) {
        let gi = 0;
        sw.vents.forEach((v, k) => {
          if (Math.abs(v.x - cp.x) > 24 || Math.abs(v.z - cp.z) > 24) return;
          const p = ventPuff(map, v, now);
          if (!p) return;
          const cyc = Math.floor((now + v.off) / v.every);
          if (cyc !== ventLast[k] && p.on) {
            ventLast[k] = cyc;
            const at = [v.x + v.nx * 0.2, 0.45, v.z + v.nz * 0.2]; const d = Math.hypot(at[0] - cp.x, at[2] - cp.z);
            if (a && d < 22) {
              const mf = F.muffle(at);
              if (fun) { a.tone({ type: 'sine', freq: 520, toFreq: 1040, gain: 0.04, dur: 0.6, pos: at, ref: 4, muffle: mf }); a.noise({ buf: 'pink', type: 'bandpass', freq: 2400, Q: 1, gain: 0.08, dur: 1.2, attack: 0.2, pos: at, ref: 4, muffle: mf }); } else {
                a.noise({ type: 'bandpass', freq: 700, Q: 1.5, gain: 0.25, dur: 0.1, pos: at, ref: 4, muffle: mf }); // (the pop as it gives)
                a.noise({ buf: 'white', type: 'highpass', freq: 3200, gain: 0.3, dur: 2.4, attack: 0.15, pos: at, ref: 4, muffle: mf });
                a.noise({ buf: 'brown', type: 'lowpass', freq: 260, gain: 0.3, dur: 1.6, attack: 0.3, pos: at, ref: 4, muffle: mf });
              }
            }
          }
          const lv = F.light()[v.r * cols + v.c] || 0; const lk = 0.3 + 0.55 * Math.min(1, lv * 1.5);
          for (let j = 0; j < 10 && gi < 100; j++) {
            const ang = F.hash(k, j, 1) * TAU + t * 0.15 * (j % 2 ? 1 : -1); const rr = F.hash(k, j, 2) * p.rad * 0.8;
            const rise = (p.t / 1000) * (0.1 + F.hash(k, j, 3) * 0.12);
            const size = (0.8 + F.hash(k, j, 4) * 0.8) * (0.6 + p.rad * 0.6);
            const col = (fun ? [[1, 0.65, 0.9], [0.75, 0.7, 1], [1, 0.85, 0.6]][j % 3] : [0.62 + F.hash(k, j, 5) * 0.14, 0.78, 0.16]).map((x) => x * (fun ? 0.4 + lk * 0.6 : lk));
            gas.set(gi++, p.x + Math.cos(ang) * rr, 0.3 + F.hash(k, j, 6) * 0.8 + rise, p.z + Math.sin(ang) * rr, size, Math.min(1, p.a * (fun ? 0.6 : 0.5)), col[0], col[1], col[2], (F.hash(k, j, 7) * TAU + t * 0.3) % TAU);
          }
        });
        for (let i = gi; i < 100; i++) gas.hide(i);
        gas.flush();
      }
      // dust turning slowly in the shafts of daylight
      if (motes) {
        shaftMat.color.setRGB(fun ? 1 : 0.62, fun ? 0.86 : 0.7, fun ? 0.72 : 0.77);
        shaftMat.opacity = 0.26 + Math.sin(t * 0.7) * 0.05;
        let mi = 0;
        for (const p of shafts) {
          if (Math.abs(p[0] - cp.x) > 16 || Math.abs(p[2] - cp.z) > 16) continue;
          for (let j = 0; j < 12 && mi < 48; j++) {
            const y = (F.hash(j, p[0] * 10, 1) * 2.9 + t * 0.05 * (j % 3 + 1)) % 2.9;
            const ang = F.hash(j, p[2] * 10, 2) * TAU + t * 0.1; const rr = (0.15 + F.hash(j, 3) * 0.4) * (0.6 + (1 - y / 3) * 0.6);
            motes.set(mi++, p[0] + Math.cos(ang) * rr + 0.05 * (1 - y / 3), y + 0.05, p[2] + Math.sin(ang) * rr, 0.025, 0.5 + 0.4 * Math.sin(t * 2 + j), fun ? 1 : 0.85, fun ? 0.85 : 0.9, fun ? 0.6 : 1);
          }
        }
        for (let i = mi; i < 48; i++) motes.hide(i);
        motes.flush();
      }
      // drips into the puddles
      if (ripples) {
        let ri = 0; let di = 0;
        for (let j = 0; j < pud.length; j++) {
          const p = pud[j]; const dx = p.x - cp.x; const dz = p.z - cp.z;
          if (dx * dx + dz * dz > 225) continue;
          const tt = (t + phase[j]) % period[j]; const cyc = Math.floor((t + phase[j]) / period[j]);
          if (tt < 0.75 && di < 20) drops.set(di++, p.x, Math.max(0.02, 2.8 - 4.9 * tt * tt), p.z, 0.03, 0.85, 0.6, 0.66, 0.6);
          else if (tt < 1.95 && ri < 32) {
            const k = (tt - 0.75) / 1.2;
            ripples.set(ri++, p.x, 0.008, p.z, 0.1 + k * p.rad * 1.4, (1 - k) * (1 - k) * 0.3, fun ? 1 : 0.55, fun ? 0.8 : 0.6, fun ? 0.95 : 0.5);
            if (cyc !== lastCycle[j]) { lastCycle[j] = cyc; if (a && dx * dx + dz * dz < 100) { const at = [p.x, 0.02, p.z]; a.drip(at, F.muffle(at)); } }
          }
        }
        for (let i = ri; i < 32; i++) ripples.hide(i);
        for (let i = di; i < 20; i++) drops.hide(i);
        ripples.flush(); drops.flush();
      }
      // the sound of it: the water nearest you, the nearest outfall pouring, the pumps thumping
      if (a) {
        if (!snd) snd = sndOn(a);
        const ci = Math.floor(cp.x / C); const rr = Math.floor(cp.z / C);
        let best = null; let bd = 9;
        for (let r2 = rr - 3; r2 <= rr + 3; r2++) for (let c2 = ci - 3; c2 <= ci + 3; c2++) {
          if (c2 < 0 || r2 < 0 || c2 >= cols || r2 >= map.rows || !sw.chan[r2 * cols + c2]) continue;
          const d = Math.hypot((c2 + 0.5) * C - cp.x, (r2 + 0.5) * C - cp.z); if (d < bd) { bd = d; best = [(c2 + 0.5) * C, 0.2, (r2 + 0.5) * C]; }
        }
        if (best) a.placeNode(snd.flow.pan, best);
        snd.flow.g.gain.setTargetAtTime(best ? (1 - bd / 9) * (fun ? 0.18 : 0.3) * (1 - F.muffle(best) * 0.7) : 0, a.ctx.currentTime, 0.4);
        let pb = null; let pd = 14;
        for (const p of pours) { const d = Math.hypot(p.land[0] - cp.x, p.land[2] - cp.z) * (p.o.big ? 0.75 : 1); if (d < pd) { pd = d; pb = p; } }
        if (pb) a.placeNode(snd.pour.pan, pb.land);
        snd.pour.g.gain.setTargetAtTime(pb ? (1 - pd / 14) * (pb.o.big ? 0.32 : 0.16) * (fun ? 0.6 : 1) * (1 - F.muffle(pb.land) * 0.7) : 0, a.ctx.currentTime, 0.4);
        for (const pm of pumps) {
          if (now < pm.next) continue;
          pm.next = now + 1350;
          const d = Math.hypot(pm.x - cp.x, pm.z - cp.z);
          if (d > 20) continue;
          const at = [pm.x, 0.8, pm.z]; const mf = F.muffle(at);
          if (fun) a.tone({ type: 'triangle', freq: 196, gain: 0.03, dur: 0.15, pos: at, ref: 5, muffle: mf }); else { a.tone({ freq: 46, toFreq: 38, gain: 0.32, dur: 0.32, pos: at, ref: 5, muffle: mf }); a.noise({ buf: 'brown', type: 'lowpass', freq: 180, gain: 0.25, dur: 0.18, pos: at, ref: 5, muffle: mf }); }
        }
      }
    },
    dispose() {
      for (const m of meshes) { root.remove(m); m.traverse((o) => { if (o.geometry) o.geometry.dispose(); }); }
      for (const mt of [waterMat, foamMat, shaftMat]) mt.dispose();
      if (pourMesh) pourMesh.material.dispose();
      pourTex.dispose();
      if (snd) for (const s of [snd.flow, snd.pour]) { try { s.src.stop(); s.src.disconnect(); s.pan.disconnect(); } catch { /* gone */ } }
    },
  };
}

/** A ripple (alpha: a soft ring). */
function ringTex(lib) {
  return lib.canvas('sw-ring', 64, (g, w) => {
    g.clearRect(0, 0, w, w);
    const grd = g.createRadialGradient(w / 2, w / 2, w * 0.38, w / 2, w / 2, w * 0.48);
    grd.addColorStop(0, 'rgba(255,255,255,0)'); grd.addColorStop(0.6, 'rgba(255,255,255,0.7)'); grd.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grd; g.fillRect(0, 0, w, w);
  }, { srgb: false });
}
const faceOfFx = (c, r, d) => faceOf(c, r, d);
const onFaceFx = (run, s, y, d) => onFaceOf(run, s, y, d);
