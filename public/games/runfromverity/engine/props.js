// Run from Verity — everything a level has besides its walls, floor and ceiling (world.js builds those):
//   Level 1  (its map file, maps/level1.js) racking, loading-bay doors and a trailer, a car park's paint and its ramp,
//            offices and a break room, high-bays, cable trays, signs, conveyors' frames, puddles
//   Level 2  (its map file, maps/level2.js) the sewers' kerbs and bridges, vaulting, pipes on every wall, vents,
//            ladders and grates, outfalls, pumps, the maintenance rooms' pegs and signs
//   Level 3  (its map file: cables, conduit, fuse boxes, cable trays, the control room's boards, the turbine floor
//            and the transformer yard beyond the outside walls)
//   Level 5  (its map file: the loop's doorways, numbers and brass lamps, the rooms' windows and curtains, the
//            Beverly Room's pilasters and mirrors, the lift doors, the stairwell; hotelDoor / sconce below are its)
//   The warehouse (floor 2 of a run): pallet racking to near the roof, crate stacks, steel columns, roof girders,
//            yellow lines, roller shutters, emergency lamps, aisle signs
//
// Built as a few big merged meshes per material, in chunks of the level (so what's off screen isn't drawn). Nothing
// here is solid: it all hugs the walls (within 30 cm of them), the ceiling or the floor, inside what maze.js already
// counts as wall or pillar. What's on the walls is built again when walls come down (rebuild()), and every choice
// comes from a hash of where it is, so the rest stays exactly where it was (and every browser builds the same).
//
// emitters: where the level's little events happen (levelfx.js): { kind: 'drip' | 'steam' | 'spark', at: [x, y, z],
// n: [nx, ny, nz] }. anim: things that move (Level 5's doors, the chandelier).

import * as M from './maze.js';
import { WAREHOUSE } from './maze.js';
import { cellLit, glowMaterial } from './world.js';
import { mapOf } from './maps/index.js';

const TAU = Math.PI * 2;
const HW = M.WALL_T / 2;
const CHUNK = 5; // cells per chunk side

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/** A stateless hash: the same place always gets the same answer. */
function hasher(seed) {
  return (a, b = 0, c = 0) => {
    let h = (Math.imul((a | 0) ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul((b | 0) + 0x632be5ab, 0xc2b2ae35) ^ Math.imul((c | 0) + seed, 0x27d4eb2d)) | 0;
    h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
    h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
    return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
  };
}

// ------------------------------------------------------------------ geometry
/** Merged geometry: quads, boxes, cylinders (position, normal, uv, colour). */
class Batch {
  constructor() { this.pos = []; this.nor = []; this.uv = []; this.col = []; this.idx = []; }

  get empty() { return this.idx.length === 0; }

  /** p: 4 corners; n: the face's normal (fixes the winding); uv: 4; c: colour; vn: 4 vertex normals (smooth). */
  quad(p, n, uv, c = [1, 1, 1], vn = null) {
    const e1 = [p[1][0] - p[0][0], p[1][1] - p[0][1], p[1][2] - p[0][2]];
    const e2 = [p[3][0] - p[0][0], p[3][1] - p[0][1], p[3][2] - p[0][2]];
    const cx = e1[1] * e2[2] - e1[2] * e2[1]; const cy = e1[2] * e2[0] - e1[0] * e2[2]; const cz = e1[0] * e2[1] - e1[1] * e2[0];
    const order = cx * n[0] + cy * n[1] + cz * n[2] < 0 ? [0, 3, 2, 1] : [0, 1, 2, 3];
    const base = this.pos.length / 3;
    for (const k of order) {
      this.pos.push(p[k][0], p[k][1], p[k][2]);
      const nn = vn ? vn[k] : n;
      this.nor.push(nn[0], nn[1], nn[2]);
      this.uv.push(uv[k][0], uv[k][1]);
      this.col.push(c[0], c[1], c[2]);
    }
    this.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }

  /**
   * A box: centre (x, y, z), size (sx, sy, sz) before turning yaw about y. o: { col, m (metres per texture across),
   * whole (each face shows the whole texture), skip: faces to leave out ('top', 'bottom', '-x', '+x', '-z', '+z') }.
   */
  box(x, y, z, sx, sy, sz, o = {}) {
    const yaw = o.yaw || 0; const cs = Math.cos(yaw); const sn = Math.sin(yaw);
    const P = (lx, ly, lz) => [x + lx * cs + lz * sn, y + ly, z - lx * sn + lz * cs];
    const N = (lx, ly, lz) => [lx * cs + lz * sn, ly, -lx * sn + lz * cs];
    const hx = sx / 2; const hy = sy / 2; const hz = sz / 2; const m = o.m || 1; const mv = o.mv || m; const c = o.col || [1, 1, 1];
    const skip = o.skip || [];
    const uvf = (w, h) => (o.whole ? [[0, 0], [1, 0], [1, 1], [0, 1]] : [[0, 0], [w / m, 0], [w / m, h / m], [0, h / m]]);
    const v0 = (o.v0 || 0) / mv;
    const uvy = (w, h) => (o.whole ? [[0, 0], [1, 0], [1, 1], [0, 1]] : [[0, v0], [w / m, v0], [w / m, v0 + h / mv], [0, v0 + h / mv]]);
    if (!skip.includes('+z')) this.quad([P(-hx, -hy, hz), P(hx, -hy, hz), P(hx, hy, hz), P(-hx, hy, hz)], N(0, 0, 1), uvy(sx, sy), c);
    if (!skip.includes('-z')) this.quad([P(hx, -hy, -hz), P(-hx, -hy, -hz), P(-hx, hy, -hz), P(hx, hy, -hz)], N(0, 0, -1), uvy(sx, sy), c);
    if (!skip.includes('+x')) this.quad([P(hx, -hy, hz), P(hx, -hy, -hz), P(hx, hy, -hz), P(hx, hy, hz)], N(1, 0, 0), uvy(sz, sy), c);
    if (!skip.includes('-x')) this.quad([P(-hx, -hy, -hz), P(-hx, -hy, hz), P(-hx, hy, hz), P(-hx, hy, -hz)], N(-1, 0, 0), uvy(sz, sy), c);
    if (!skip.includes('top')) this.quad([P(-hx, hy, hz), P(hx, hy, hz), P(hx, hy, -hz), P(-hx, hy, -hz)], [0, 1, 0], uvf(sx, sz), c);
    if (!skip.includes('bottom')) this.quad([P(-hx, -hy, -hz), P(hx, -hy, -hz), P(hx, -hy, hz), P(-hx, -hy, hz)], [0, -1, 0], uvf(sx, sz), c);
  }

  /** A cylinder from a to b ([x, y, z]), radius r. o: { segs, col, caps, m (metres per texture), r2 (radius at b) }. */
  cyl(a, b, r, o = {}) {
    const segs = o.segs || 10; const c = o.col || [1, 1, 1]; const m = o.m || 0.6; const r2 = o.r2 ?? r;
    const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const L = Math.hypot(d[0], d[1], d[2]);
    if (L < 1e-5) return;
    const ax = [d[0] / L, d[1] / L, d[2] / L];
    // two directions across it
    const ref = Math.abs(ax[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
    let u = [ax[1] * ref[2] - ax[2] * ref[1], ax[2] * ref[0] - ax[0] * ref[2], ax[0] * ref[1] - ax[1] * ref[0]];
    const ul = Math.hypot(u[0], u[1], u[2]); u = [u[0] / ul, u[1] / ul, u[2] / ul];
    const w = [ax[1] * u[2] - ax[2] * u[1], ax[2] * u[0] - ax[0] * u[2], ax[0] * u[1] - ax[1] * u[0]];
    const ring = (k) => { const t = (k / segs) * TAU; const cs = Math.cos(t); const sn = Math.sin(t); return [u[0] * cs + w[0] * sn, u[1] * cs + w[1] * sn, u[2] * cs + w[2] * sn]; };
    const circ = TAU * r;
    for (let k = 0; k < segs; k++) {
      const n0 = ring(k); const n1 = ring(k + 1);
      const p = [
        [a[0] + n0[0] * r, a[1] + n0[1] * r, a[2] + n0[2] * r], [a[0] + n1[0] * r, a[1] + n1[1] * r, a[2] + n1[2] * r],
        [b[0] + n1[0] * r2, b[1] + n1[1] * r2, b[2] + n1[2] * r2], [b[0] + n0[0] * r2, b[1] + n0[1] * r2, b[2] + n0[2] * r2],
      ];
      const nm = ring(k + 0.5);
      const u0 = (k / segs) * circ / m; const u1 = ((k + 1) / segs) * circ / m;
      this.quad(p, nm, [[u0, 0], [u1, 0], [u1, L / m], [u0, L / m]], c, [n0, n1, n1, n0]);
    }
    if (o.caps) {
      for (const [at, rr, sg] of [[a, r, -1], [b, r2, 1]]) {
        const n = [ax[0] * sg, ax[1] * sg, ax[2] * sg];
        for (let k = 0; k < segs; k += 2) {
          const pts = [0, 1, 2].map((j) => ring(k + j));
          const pp = pts.map((q) => [at[0] + q[0] * rr, at[1] + q[1] * rr, at[2] + q[2] * rr]);
          this.quad([at, pp[0], pp[1], pp[2]], n, [[0.5, 0.5], [0, 0], [0.5, 0], [1, 0]], c);
        }
      }
    }
  }

  build(T) {
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new T.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('uv', new T.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('color', new T.Float32BufferAttribute(this.col, 3));
    g.setIndex(this.idx);
    g.computeBoundingSphere();
    return g;
  }
}

/** Batches by material and chunk of the level, made into meshes at the end. */
class Batches {
  constructor(T, mats) { this.T = T; this.mats = mats; this.map = new Map(); }

  /** The batch for material `mat` near (x, z). */
  at(mat, x, z) {
    const key = `${mat}|${Math.floor(x / (M.CELL * CHUNK))},${Math.floor(z / (M.CELL * CHUNK))}`;
    let b = this.map.get(key);
    if (!b) { b = new Batch(); this.map.set(key, b); }
    return b;
  }

  flush(group, shadows = true) {
    for (const [key, b] of this.map) {
      if (b.empty) continue;
      const mat = this.mats[key.split('|')[0]];
      const mesh = new this.T.Mesh(b.build(this.T), mat.m);
      mesh.name = key.split('|')[0]; // (its material's name: the Glitch's checks say what's where)
      mesh.receiveShadow = true;
      mesh.castShadow = shadows && Boolean(mat.shadow);
      if (mat.order) mesh.renderOrder = mat.order;
      group.add(mesh);
    }
    this.map.clear();
  }
}

// --------------------------------------------------------------- the walls
/**
 * Every run of plain wall face, as long as it goes without anything meeting it (a wall from this side, a pillar),
 * on the inside of the level: { along: 'x'|'z', line (its x or z), s0, s1 (from, to along it), n: [nx, nz] (into
 * the room), cells: [[c, r], …], id, holes: [[a, b], …] (where a breaker is: keep clear) }.
 */
export function faceRuns(map) {
  const { cols, rows } = map;
  const runs = [];
  const ex = map.exit; const exitE = ex ? M.edgeIndex(map, ex.c, ex.r, ex.side) : { h: null, i: -1 };
  const holesOn = (along, line, sg) => map.breakers
    .filter((b) => {
      const d = b.side;
      if (along === 'x') return (d === 0 && line === b.r && sg > 0) || (d === 2 && line === b.r + 1 && sg < 0);
      return (d === 3 && line === b.c && sg > 0) || (d === 1 && line === b.c + 1 && sg < 0);
    })
    .map((b) => { const p = along === 'x' ? b.x : b.z; return [p - 0.45, p + 0.45]; });
  const pillarAt = (vc, vr) => vc > 0 && vr > 0 && vc < cols && vr < rows && map.pillar[vr * (cols + 1) + vc] === 1;
  // walls along x, on row lines; their faces look north (cells above) and south (cells below)
  for (let r = 0; r <= rows; r++) {
    for (const sg of [-1, 1]) {
      const cr = sg < 0 ? r - 1 : r;
      if (cr < 0 || cr >= rows) continue;
      let start = -1;
      for (let c = 0; c <= cols; c++) {
        const i = r * cols + c;
        const on = c < cols && map.wallH[i] === 1 && map.kindH[i] === M.KIND.wall && !(exitE.h && exitE.i === i);
        const corner = c > 0 && c < cols && (map.wallV[cr * (cols + 1) + c] === 1 || pillarAt(c, r));
        if (start >= 0 && (!on || corner)) {
          const z = r * M.CELL + sg * HW;
          const s0 = start * M.CELL + Math.max(start > 0 && map.wallV[cr * (cols + 1) + start] === 1 ? HW : 0, pillarAt(start, r) ? M.PILLAR / 2 : 0);
          const s1 = c * M.CELL - Math.max(c < cols && map.wallV[cr * (cols + 1) + c] === 1 ? HW : 0, pillarAt(c, r) ? M.PILLAR / 2 : 0);
          const cells = []; for (let k = start; k < c; k++) cells.push([k, cr]);
          if (s1 - s0 > 0.3) runs.push({ along: 'x', line: z, s0, s1, n: [0, sg], cells, id: (r * (cols + 1) + start) * 2 + (sg > 0 ? 1 : 0), holes: holesOn('x', r, sg) });
          start = -1;
        }
        if (on && start < 0) start = c;
      }
    }
  }
  // walls along z, on column lines; their faces look west and east
  for (let c = 0; c <= cols; c++) {
    for (const sg of [-1, 1]) {
      const cc = sg < 0 ? c - 1 : c;
      if (cc < 0 || cc >= cols) continue;
      let start = -1;
      for (let r = 0; r <= rows; r++) {
        const i = r * (cols + 1) + c;
        const on = r < rows && map.wallV[i] === 1 && map.kindV[i] === M.KIND.wall && !(!exitE.h && exitE.i === i);
        const corner = r > 0 && r < rows && (map.wallH[r * cols + cc] === 1 || pillarAt(c, r));
        if (start >= 0 && (!on || corner)) {
          const x = c * M.CELL + sg * HW;
          const s0 = start * M.CELL + Math.max(start > 0 && map.wallH[start * cols + cc] === 1 ? HW : 0, pillarAt(c, start) ? M.PILLAR / 2 : 0);
          const s1 = r * M.CELL - Math.max(r < rows && map.wallH[r * cols + cc] === 1 ? HW : 0, pillarAt(c, r) ? M.PILLAR / 2 : 0);
          const cells = []; for (let k = start; k < r; k++) cells.push([cc, k]);
          if (s1 - s0 > 0.3) runs.push({ along: 'z', line: x, s0, s1, n: [sg, 0], cells, id: 1_000_000 + (c * (rows + 1) + start) * 2 + (sg > 0 ? 1 : 0), holes: holesOn('z', c, sg) });
          start = -1;
        }
        if (on && start < 0) start = r;
      }
    }
  }
  // (nothing on the walls inside the elevator: it's steel in there)
  const L = map.lift;
  return L ? runs.filter((run) => !run.cells.some(([c, r]) => c === L.c && r === L.r)) : runs;
}

/** Is (x, z) in the elevator's car (nothing of the level's goes in there)? */
const inCarCell = (map, x, z) => Boolean(map.lift) && M.cellOf(x) === map.lift.c && M.cellOf(z) === map.lift.r;

/** A point on a run's face: s along it, y up, d out from the wall face (into the room). */
const onFace = (run, s, y, d) => (run.along === 'x' ? [s, y, run.line + run.n[1] * d] : [run.line + run.n[0] * d, y, s]);
/** The yaw that turns a box's +z toward the room. */
const faceYaw = (run) => Math.atan2(run.n[0], run.n[1]);
/** [a, b] split round the holes (each kept at least `min` long). */
function spans(a, b, holes, min = 0.25) {
  let out = [[a, b]];
  for (const [h0, h1] of holes) {
    const next = [];
    for (const [x0, x1] of out) {
      if (h1 <= x0 || h0 >= x1) { next.push([x0, x1]); continue; }
      if (h0 - x0 >= min) next.push([x0, h0]);
      if (x1 - h1 >= min) next.push([h1, x1]);
    }
    out = next;
  }
  return out.filter(([x0, x1]) => x1 - x0 >= min);
}
const inHole = (run, s, pad = 0) => run.holes.some(([a, b]) => s > a - pad && s < b + pad);

/** A pipe along a run's face from s0 to s1 at height y, radius r, standing off the wall: flanges, elbows into the
 *  wall at both ends. Returns the flange positions. */
function wallPipe(B, mat, run, s0, s1, y, r, col, h, flangeEvery = 1.6) {
  const d = 0.012 + r;
  const a = onFace(run, s0, y, d); const b = onFace(run, s1, y, d);
  const mid = [(a[0] + b[0]) / 2, 0, (a[2] + b[2]) / 2];
  const bt = B.at(mat, mid[0], mid[2]);
  const segs = r > 0.07 ? 10 : 7;
  bt.cyl(a, b, r, { col, segs });
  // into the wall at each end, with a collar
  for (const s of [s0, s1]) {
    bt.cyl(onFace(run, s, y, d), onFace(run, s, y, -0.02), r, { col, segs });
    bt.cyl(onFace(run, s, y, d + r * 0.2), onFace(run, s, y, d - r * 1.2), r * 1.25, { col: col.map((x) => x * 0.8), segs: 8, caps: true });
  }
  const flanges = [];
  const n = Math.floor((s1 - s0) / flangeEvery);
  for (let k = 1; k <= n; k++) {
    const s = s0 + ((s1 - s0) * k) / (n + 1) + (h(k, 3) - 0.5) * 0.3;
    const p = onFace(run, s, y, d);
    const ax = run.along === 'x' ? [0.03, 0, 0] : [0, 0, 0.03];
    bt.cyl([p[0] - ax[0], p[1], p[2] - ax[2]], [p[0] + ax[0], p[1], p[2] + ax[2]], r + 0.022, { col: col.map((x) => x * 0.85), segs: 8, caps: true });
    flanges.push({ s, at: p });
  }
  return flanges;
}

// ------------------------------------------------------------ the levels
// Each map's decorations are in its own file (maps/<id>.js: props), a factory given these helpers (K), so map files
// never import this one (the server loads the maps too). props(K) returns { materials(T, lib, U), fixed(X), walls(X) }.
const PIPE_COLS = [[0.3, 0.38, 0.28], [0.52, 0.26, 0.16], [0.46, 0.46, 0.44], [0.16, 0.15, 0.14], [0.62, 0.5, 0.18], [0.28, 0.32, 0.4]];

// ----------------------------------------------------------------- helpers
/** Every edge of a kind (a rack, a crate stack): fn(along, x0, z0, length, id) (id: wallH index, or 500 000 + wallV's). */
function eachEdgeOf(map, kind, fn) {
  const { cols, rows } = map;
  for (let r = 0; r <= rows; r++) for (let c = 0; c < cols; c++) { const i = r * cols + c; if (map.wallH[i] && map.kindH[i] === kind) fn('x', c * M.CELL, r * M.CELL, M.CELL, i); }
  for (let c = 0; c <= cols; c++) for (let r = 0; r < rows; r++) { const i = r * (cols + 1) + c; if (map.wallV[i] && map.kindV[i] === kind) fn('z', c * M.CELL, r * M.CELL, M.CELL, 500_000 + i); }
}

function eachShelf(map, fn) { eachEdgeOf(map, M.KIND.shelf, fn); }

/** Yellow-and-black hazard stripes (a floor marking, a guard). */
function hatchTex(lib) {
  return lib.canvas('hatch', 128, (g, w) => {
    g.fillStyle = '#c9a227'; g.fillRect(0, 0, w, w);
    g.fillStyle = '#161513';
    for (let k = -w; k < w * 2; k += w / 2) { g.beginPath(); g.moveTo(k, 0); g.lineTo(k + w / 4, 0); g.lineTo(k + w / 4 - w, w); g.lineTo(k - w, w); g.closePath(); g.fill(); }
  }, { repeat: true });
}

function eachPillar(map, fn) {
  const { cols, rows } = map;
  for (let r = 0; r <= rows; r++) for (let c = 0; c <= cols; c++) { const i = r * (cols + 1) + c; if (map.pillar[i]) fn(c * M.CELL, r * M.CELL, i); }
}

function puddleMat(T, lib, U, color, opacity) {
  const m = new T.MeshStandardMaterial({
    color, roughness: 0.05, metalness: 0.1, transparent: true, opacity, alphaMap: lib.puddle(0), depthWrite: false,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4,
  });
  return cellLit(m, U);
}

/** Puddles where the floor's wet (damp over `at`): one or two soft blobs a cell. */
function puddles(X, mat, at) {
  const { map, h, B } = X;
  for (let r = 0; r < map.rows; r++) {
    for (let c = 0; c < map.cols; c++) {
      const i = r * map.cols + c;
      if (map.damp[i] < at) continue;
      const n = 1 + (h(i, 1) < map.damp[i] * 0.6 ? 1 : 0);
      for (let k = 0; k < n; k++) {
        const x = (c + 0.2 + h(i, 2, k) * 0.6) * M.CELL; const z = (r + 0.2 + h(i, 3, k) * 0.6) * M.CELL;
        const rad = 0.45 + h(i, 4, k) * 0.7 * map.damp[i]; const a = h(i, 5, k) * TAU;
        const ca = Math.cos(a) * rad; const sa = Math.sin(a) * rad;
        const y = 0.003;
        B.at(mat, x, z).quad([[x - ca + sa, y, z - sa - ca], [x + ca + sa, y, z + sa - ca], [x + ca - sa, y, z + sa + ca], [x - ca - sa, y, z - sa + ca]], [0, 1, 0], [[0, 0], [1, 0], [1, 1], [0, 1]]);
      }
    }
  }
}

/** Paper and rubbish on the floor (share of cells that get some). */
function litter(X, mat, share) {
  const { map, h, B } = X;
  for (let r = 0; r < map.rows; r++) {
    for (let c = 0; c < map.cols; c++) {
      const i = r * map.cols + c;
      if (h(i, 11) > share || (map.lift && c === map.lift.c && r === map.lift.r)) continue;
      const n = 1 + Math.floor(h(i, 12) * 3);
      for (let k = 0; k < n; k++) {
        const x = (c + 0.15 + h(i, 13, k) * 0.7) * M.CELL; const z = (r + 0.15 + h(i, 14, k) * 0.7) * M.CELL;
        const a = h(i, 15, k) * TAU; const w = 0.11; const l = 0.14;
        const cs = Math.cos(a); const sn = Math.sin(a); const y = 0.005 + k * 0.001;
        const P = (u, v) => [x + u * cs - v * sn, y + Math.abs(u) * 0.02 * h(i, 16, k), z + u * sn + v * cs];
        B.at(mat, x, z).quad([P(-w, -l), P(w, -l), P(w, l), P(-w, l)], [0, 1, 0], [[0, 0], [1, 0], [1, 1], [0, 1]]);
      }
    }
  }
}

/**
 * Pipes overhead, straight across the level (through the walls, as pipes do): on a share of the rows and columns,
 * at a random height and size; hangers every cell; drips where the floor's wet; ducts on some lines.
 */
function ceilingPipes(X, o) {
  const { map, h, B, emitters } = X;
  const lines = [];
  for (let r = 0; r < map.rows; r++) if (h(r, 101) < o.lines) lines.push({ ax: 'x', at: (r + 0.2 + h(r, 102) * 0.6) * M.CELL, k: r });
  for (let c = 0; c < map.cols; c++) if (h(c, 201) < o.lines) lines.push({ ax: 'z', at: (c + 0.2 + h(c, 202) * 0.6) * M.CELL, k: 1000 + c });
  for (const ln of lines) {
    const duct = o.ducts && h(ln.k, 301) < o.ducts;
    const r = o.r[0] + h(ln.k, 302) * (o.r[1] - o.r[0]);
    const y = (duct ? M.CEIL - 0.18 : o.y[0] + h(ln.k, 303) * (o.y[1] - o.y[0]));
    const col = o.cols[Math.floor(h(ln.k, 304) * o.cols.length)];
    const len = ln.ax === 'x' ? map.W : map.D;
    // in pieces a cell long (so each chunk has its own), with a hanger at each joint
    for (let s = 0; s < len; s += M.CELL) {
      const a = ln.ax === 'x' ? [s, y, ln.at] : [ln.at, y, s];
      const b = ln.ax === 'x' ? [s + M.CELL, y, ln.at] : [ln.at, y, s + M.CELL];
      if (inCarCell(map, (a[0] + b[0]) / 2, (a[2] + b[2]) / 2)) continue; // (not through the elevator's car)
      const bt = B.at(duct ? 'duct' : 'pipe', (a[0] + b[0]) / 2, (a[2] + b[2]) / 2);
      if (duct) {
        const mid = [(a[0] + b[0]) / 2, y, (a[2] + b[2]) / 2];
        bt.box(mid[0], mid[1], mid[2], M.CELL, 0.28, 0.46, { yaw: ln.ax === 'x' ? 0 : Math.PI / 2, col: [0.85, 0.85, 0.82] });
      } else {
        bt.cyl(a, b, r, { col, segs: r > 0.09 ? 10 : 7 });
        const ha = ln.ax === 'x' ? [s, y + r, ln.at] : [ln.at, y + r, s];
        B.at('pipe', ha[0], ha[2]).cyl(ha, [ha[0], M.CEIL, ha[2]], 0.008, { col: [0.3, 0.3, 0.3], segs: 4 });
      }
      // a drip, where it's wet underneath
      const mx = ln.ax === 'x' ? s + M.CELL * (0.2 + h(ln.k, Math.round(s), 5) * 0.6) : ln.at;
      const mz = ln.ax === 'x' ? ln.at : s + M.CELL * (0.2 + h(ln.k, Math.round(s), 5) * 0.6);
      const cell = M.cellOf(mz) * map.cols + M.cellOf(mx);
      if (!duct && cell >= 0 && cell < map.damp.length && map.damp[cell] > o.drip && h(ln.k, Math.round(s), 6) < 0.7) emitters.push({ kind: 'drip', at: [mx, y - r, mz], n: [0, -1, 0], phase: h(ln.k, Math.round(s), 7) });
    }
  }
}

/** A plate on a wall (a sign, a fuse box's door): a quad facing the room, at d out from the face. */
function plate(B, mat, run, s, y, w, hh, d = 0.006, box = null) {
  const n = [run.n[0], 0, run.n[1]];
  const a = onFace(run, s - w / 2, y - hh / 2, d); const b = onFace(run, s + w / 2, y - hh / 2, d);
  const c = onFace(run, s + w / 2, y + hh / 2, d); const e = onFace(run, s - w / 2, y + hh / 2, d);
  // (the texture reads left to right as you face it; box: [u0, v0, u1, v1], a piece of an atlas)
  const flip = run.along === 'x' ? run.n[1] < 0 : run.n[0] > 0;
  const [u0, v0, u1, v1] = box || [0, 0, 1, 1];
  const uv = flip ? [[u1, v0], [u0, v0], [u0, v1], [u1, v1]] : [[u0, v0], [u1, v0], [u1, v1], [u0, v1]];
  B.at(mat, a[0], a[2]).quad([a, b, c, e], n, uv);
}

/** A red handwheel on a stem, out from a pipe. */
function valve(B, run, s, y, r, d) {
  const stem0 = onFace(run, s, y, d); const stem1 = onFace(run, s, y, d + r + 0.12);
  const bt = B.at('valve', stem0[0], stem0[2]);
  bt.cyl(stem0, stem1, 0.015, { segs: 6 });
  const R = 0.1; const segs = 10;
  const ring = (k) => { const t = (k / segs) * TAU; return onFace(run, s + Math.cos(t) * R, y + Math.sin(t) * R, d + r + 0.12); };
  for (let k = 0; k < segs; k++) bt.cyl(ring(k), ring(k + 1), 0.012, { segs: 5 });
  for (const t of [0, Math.PI / 2]) bt.cyl(onFace(run, s + Math.cos(t) * R, y + Math.sin(t) * R, d + r + 0.12), onFace(run, s - Math.cos(t) * R, y - Math.sin(t) * R, d + r + 0.12), 0.008, { segs: 4 });
}

/** A pressure gauge on a stem: a dial facing the room. */
function gauge(B, run, s, y, r, d) {
  const p0 = onFace(run, s, y + r, d); const p1 = onFace(run, s, y + r + 0.1, d);
  B.at('valve', p0[0], p0[2]).cyl(p0, p1, 0.01, { segs: 5 });
  const c0 = onFace(run, s, y + r + 0.16, d - 0.015); const c1 = onFace(run, s, y + r + 0.16, d + 0.015);
  B.at('valve', c0[0], c0[2]).cyl(c0, c1, 0.065, { segs: 14 });
  plate(B, 'gauge', run, s, y + r + 0.16, 0.11, 0.11, d + 0.016);
}

function gaugeTex(lib) {
  return lib.canvas('gauge', 64, (g, w) => {
    g.fillStyle = '#1a1a1a'; g.fillRect(0, 0, w, w);
    g.fillStyle = '#e8e4d8'; g.beginPath(); g.arc(w / 2, w / 2, w * 0.44, 0, TAU); g.fill();
    g.strokeStyle = '#222'; g.lineWidth = 1.5;
    for (let k = 0; k <= 10; k++) { const a = Math.PI * 0.75 + (k / 10) * Math.PI * 1.5; g.beginPath(); g.moveTo(w / 2 + Math.cos(a) * w * 0.32, w / 2 + Math.sin(a) * w * 0.32); g.lineTo(w / 2 + Math.cos(a) * w * 0.4, w / 2 + Math.sin(a) * w * 0.4); g.stroke(); }
    g.fillStyle = '#b4171c'; g.beginPath(); g.arc(w * 0.72, w * 0.7, w * 0.08, 0, TAU); g.fill();
    g.strokeStyle = '#b4171c'; g.lineWidth = 2.5; g.beginPath(); g.moveTo(w / 2, w / 2); g.lineTo(w * 0.78, w * 0.3); g.stroke();
  });
}

/** A hotel room door on a run's face, centred at s: a wooden frame, the door (unless it's one that moves), a brass
 *  knob, its number. */
function hotelDoor(B, run, s, uv, living) {
  const yaw = faceYaw(run);
  const W = 0.92; const H = 2.12;
  // the frame: two jambs and a head, standing a little proud of the wall
  for (const sx of [-1, 1]) { const p = onFace(run, s + sx * (W / 2 + 0.04), H / 2 + 0.03, 0.025); B.at('frame', p[0], p[2]).box(p[0], p[1], p[2], 0.08, H + 0.06, 0.05, { yaw, m: 0.6 }); }
  { const p = onFace(run, s, H + 0.08, 0.03); B.at('frame', p[0], p[2]).box(p[0], p[1], p[2], W + 0.2, 0.1, 0.06, { yaw, m: 0.6 }); }
  if (living) return;
  // the door itself, its knob and its number
  const n = [run.n[0], 0, run.n[1]];
  const a = onFace(run, s - W / 2, 0, 0.008); const b = onFace(run, s + W / 2, 0, 0.008);
  const c = onFace(run, s + W / 2, H, 0.008); const e = onFace(run, s - W / 2, H, 0.008);
  B.at('door', a[0], a[2]).quad([a, b, c, e], n, [[0, 0], [1, 0], [1, 1], [0, 1]]);
  const k0 = onFace(run, s + W * 0.38, 1.0, 0.008); const k1 = onFace(run, s + W * 0.38, 1.0, 0.07);
  B.at('brass', k0[0], k0[2]).cyl(k0, k1, 0.012, { segs: 6 });
  B.at('brass', k0[0], k0[2]).cyl(k1, onFace(run, s + W * 0.38, 1.0, 0.085), 0.03, { segs: 10, caps: true });
  const pa = onFace(run, s - 0.09, 1.56, 0.012); const pb = onFace(run, s + 0.09, 1.56, 0.012);
  const pc = onFace(run, s + 0.09, 1.66, 0.012); const pd = onFace(run, s - 0.09, 1.66, 0.012);
  const flip = run.along === 'x' ? run.n[1] < 0 : run.n[0] > 0;
  const [u0, v0, u1, v1] = uv;
  B.at('placard', pa[0], pa[2]).quad([pa, pb, pc, pd], n, flip ? [[u1, v0], [u0, v0], [u0, v1], [u1, v1]] : [[u0, v0], [u1, v0], [u1, v1], [u0, v1]]);
}

/** A door that opens on its own: its own leaf on a hinge, and the black behind it. Returns { pivot, leaf }. */
function hotelDoorLeaf(T, mats, run, s, group) {
  const W = 0.92; const H = 2.12;
  const yaw = faceYaw(run);
  // (the pivot's x runs along the wall one way or the other, depending on which way the wall faces)
  const dir = run.along === 'x' ? Math.cos(yaw) : -Math.sin(yaw);
  const hinge = onFace(run, s - (W / 2) * dir, 0, 0.008);
  const pivot = new T.Group();
  pivot.position.set(hinge[0], 0, hinge[2]);
  pivot.rotation.y = yaw;
  group.add(pivot);
  // (in the pivot's frame: x along the wall away from the hinge, z out into the room; the materials are the
  //  batches', which take a colour per vertex: white)
  const white = (geo) => { geo.setAttribute('color', new T.Float32BufferAttribute(new Float32Array(geo.attributes.position.count * 3).fill(1), 3)); return geo; };
  const leaf = new T.Mesh(white(new T.BoxGeometry(W, H, 0.04)), [mats.edge.m, mats.edge.m, mats.edge.m, mats.edge.m, mats.door.m, mats.door.m]);
  leaf.position.set(W / 2, H / 2, 0.02);
  leaf.castShadow = true;
  pivot.add(leaf);
  const knob = new T.Mesh(white(new T.SphereGeometry(0.03, 10, 8)), mats.brass.m);
  knob.position.set(W * 0.88 - W / 2, 1.0 - H / 2, 0.06);
  leaf.add(knob);
  // the nothing behind it: black, a little way into the wall
  const voidQ = new T.Mesh(new T.PlaneGeometry(W, H), mats.void.m);
  voidQ.position.set(hinge[0], H / 2, hinge[2]);
  voidQ.rotation.y = yaw;
  voidQ.translateX(W / 2); voidQ.translateZ(-0.004);
  group.add(voidQ);
  return { pivot, leaf, yaw };
}

/** A brass wall lamp with a frosted shade, at s along a run's face. */
function sconce(B, run, s, y) {
  const yaw = faceYaw(run);
  const plateP = onFace(run, s, y - 0.12, 0.012);
  B.at('brass', plateP[0], plateP[2]).box(plateP[0], plateP[1], plateP[2], 0.09, 0.16, 0.024, { yaw });
  const arm0 = onFace(run, s, y - 0.12, 0.02); const arm1 = onFace(run, s, y - 0.06, 0.15);
  B.at('brass', arm0[0], arm0[2]).cyl(arm0, arm1, 0.011, { segs: 6 });
  const cup = onFace(run, s, y - 0.06, 0.15);
  B.at('brass', cup[0], cup[2]).cyl([cup[0], y - 0.08, cup[2]], [cup[0], y - 0.04, cup[2]], 0.025, { segs: 10, caps: true });
  // the shade: a frosted tulip, open at the top
  B.at('shade', cup[0], cup[2]).cyl([cup[0], y - 0.05, cup[2]], [cup[0], y + 0.1, cup[2]], 0.035, { r2: 0.075, segs: 14 });
}

/** The Beverly Room's chandelier: brass rings and arms, a candle bulb on each, a crown of drops, hung close to the
 *  ceiling. (A group: it sways a little.) */
function chandelier(T, U, lib, mats) {
  const g = new T.Group();
  const B = new Batch(); const G = new Batch(); const D = new Batch();
  B.cyl([0, 0, 0], [0, -0.3, 0], 0.02, { segs: 8 }); // the rod
  B.cyl([0, -0.28, 0], [0, -0.4, 0], 0.08, { r2: 0.05, segs: 14, caps: true }); // the boss
  for (const [R, y, n] of [[0.62, -0.36, 12], [0.36, -0.24, 8]]) {
    for (let k = 0; k < 24; k++) { const a0 = (k / 24) * TAU; const a1 = ((k + 1) / 24) * TAU; B.cyl([Math.cos(a0) * R, y, Math.sin(a0) * R], [Math.cos(a1) * R, y, Math.sin(a1) * R], 0.014, { segs: 5 }); }
    for (let k = 0; k < n; k++) {
      const a = (k / n) * TAU + (R < 0.5 ? 0.2 : 0); const x = Math.cos(a) * R; const z = Math.sin(a) * R;
      B.cyl([x * 0.15, y + 0.02, z * 0.15], [x, y, z], 0.01, { segs: 5 });
      B.cyl([x, y, z], [x, y + 0.05, z], 0.022, { segs: 8, caps: true }); // the cup
      G.cyl([x, y + 0.05, z], [x, y + 0.13, z], 0.013, { segs: 8, caps: true }); // the candle bulb
      for (let j = 0; j < 2; j++) { const ang = a + (j - 0.5) * 0.18; D.cyl([Math.cos(ang) * (R + 0.04), y - 0.02, Math.sin(ang) * (R + 0.04)], [Math.cos(ang) * (R + 0.04), y - 0.12, Math.sin(ang) * (R + 0.04)], 0.012, { r2: 0.001, segs: 4 }); }
    }
  }
  g.add(new T.Mesh(B.build(T), mats.brass.m));
  g.add(new T.Mesh(G.build(T), glowMaterial(T, U, lib.frost(), { gain: 4.4, dim: [0.3, 0.28, 0.24] })));
  g.add(new T.Mesh(D.build(T), mats.shade.m));
  return g;
}

/** What a map file's decorations get to work with (maps/<id>.js: props(K)). */
const KIT = {
  clamp, onFace, faceYaw, spans, inHole, wallPipe, PIPE_COLS, eachEdgeOf, eachShelf, hatchTex, eachPillar, puddleMat, puddles, litter,
  ceilingPipes, plate, valve, gauge, gaugeTex, hotelDoor, hotelDoorLeaf, sconce, chandelier, cellLit, glowMaterial, WAREHOUSE, faceRuns, hasher,
};
const builders = new Map();
/** A map's decorations ({ materials, fixed, walls }), or null (Level 0 has none). */
function buildersOf(id) {
  if (!builders.has(id)) { const def = mapOf(id); builders.set(id, def && def.props ? def.props(KIT) : null); }
  return builders.get(id);
}

/**
 * Build a level's props. Returns { root, rebuild(), emitters, anim } (rebuild: walls have come down; emitters and
 * anim are rebuilt with them).
 */
export function buildProps(T, lib, U, map, theme) {
  const root = new T.Group();
  const lvl = buildersOf(map.level);
  const out = { root, rebuild() {}, emitters: [], anim: [] };
  if (!lvl) return out;
  const mats = lvl.materials(T, lib, U);
  const fixedGroup = new T.Group(); const dynGroup = new T.Group();
  root.add(fixedGroup, dynGroup);
  const h = hasher((map.seed % 100003) + 17);
  const fixedEmitters = []; const fixedAnim = [];
  const X = { T, lib, U, map, theme, mats, h, fixedGroup, dynGroup, emitters: fixedEmitters, anim: fixedAnim, wallEmitters: [], runs: null };
  X.B = new Batches(T, mats);
  lvl.fixed(X);
  X.B.flush(fixedGroup);
  const build = () => {
    for (const o of [...dynGroup.children]) {
      dynGroup.remove(o);
      o.traverse((m) => { if (m.geometry) m.geometry.dispose(); });
    }
    X.runs = faceRuns(map);
    X.wallEmitters = [];
    X.anim = [];
    X.B = new Batches(T, mats);
    lvl.walls(X);
    X.B.flush(dynGroup);
    out.emitters = fixedEmitters.concat(X.wallEmitters);
    out.anim = fixedAnim.concat(X.anim);
  };
  build();
  out.rebuild = build;
  return out;
}
