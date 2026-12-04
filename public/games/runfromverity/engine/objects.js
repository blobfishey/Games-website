// Run from Verity — objects: the things lying about every map (boxes, chairs, cones, bins, crates, drums…). Shared by
// the server (which owns them: where each one is, held, flying, resting or broken, how many times it's been thrown,
// how much it can take) and the browsers (which draw them and walk into them). The ones a map starts with come from
// its seed (placeObjects, called by maze.js generate), so every browser builds the same set and only what changes goes
// over the wire.
//
// The rules (the owner's, and the choices made for them: RFV-HANDOFF.md, prompt 18):
//   - Hiders can't walk over or through them: each one's footprint (objRect) is as solid to a hider as a wall.
//   - He walks over them, unless some of them together close a passage to a hider: the SEALED rule (sealing). On a
//     grid of 0.25 m, the places a hider's middle fits (clear of walls, pillars, blocks and objects by a hider's
//     radius). A passage is closed when a hider can't get across a cell from one of its open sides to another (or is
//     shut in a pocket in it), or across the line between two cells, that they could with the walls alone. The objects
//     closing it are a barricade: solid to him too, so he has to break through. Everything else he walks over.
//   - Natural objects never cut anything off (checkObjects / fixObjects): no region split, no passage between two cells
//     closed, every cell, start, breaker, switch, the elevator and the vault still reachable. Players may block paths.
//
// Coordinates as maze.js (x east, z south, metres). An object: { id, k (its kind), x, z, yaw }.

import * as M from './maze.js';

/**
 * The numbers. step: the path grid's (m); reach: how far you reach to pick one up (from you to the nearest bit of it);
 * place: how far ahead you put one down; carry / heavy: your speed carrying one; throw: its speed (m/s) and lift;
 * stumble: him hit by a thrown one (ms at × slow); hit: how close to his body a thrown one hits him; attack: his
 * click reaches this far in front of his head; per: objects per cell on a map that doesn't say.
 */
export const OBJ = {
  step: 0.25, reach: 2.4, place: 2.6, carry: 0.85, heavy: 0.75,
  throw: { speed: 7.2, up: 2.4 }, stumble: { ms: 450, slow: 0.5 }, hit: 0.7, attack: 2.1, per: 0.5,
};

/**
 * Every kind: name, icon, size [w, h, d] (m: across, up, deep, before turning), hp (in gun damage: a pistol does 50,
 * the carbine 100), mat (what it's made of: its break sound and its pieces: wood | metal | plastic | glass | card),
 * heavy (slower to carry), col (its colours), parts (how it looks: objmodels.js builds them; local metres, the floor's
 * middle under it at 0):
 *   ['box', x, y, z, sx, sy, sz, colour, rx]   a box, its middle at (x, y, z), turned rx about x (radians)
 *   ['cyl', x, y, z, r, h, colour, r2, segs]   an upright cylinder from y to y + h (r2: its top's radius)
 * A map's own kinds go in its file (objects.own), in the same shape. fixed: far too big to lift (a forklift): nobody picks
 * it up (it's still solid, still stops bullets and still breaks), and a map parks those itself (objects.place).
 */
export const KINDS = {
  box: {
    name: 'cardboard box', icon: '📦', size: [0.6, 0.42, 0.48], hp: 60, mat: 'card',
    col: [[0.62, 0.46, 0.28], [0.78, 0.7, 0.52]],
    parts: [['box', 0, 0.21, 0, 0.6, 0.42, 0.48, 0], ['box', 0, 0.421, 0, 0.6, 0.004, 0.08, 1]],
  },
  boxes: {
    name: 'stack of boxes', icon: '📦', size: [0.7, 0.9, 0.6], hp: 100, mat: 'card', heavy: true,
    col: [[0.6, 0.45, 0.27], [0.7, 0.53, 0.33], [0.8, 0.72, 0.55]],
    parts: [['box', 0, 0.25, 0, 0.7, 0.5, 0.6, 0], ['box', 0.04, 0.7, -0.02, 0.56, 0.4, 0.5, 1], ['box', 0.04, 0.901, -0.02, 0.56, 0.004, 0.08, 2]],
  },
  chair: {
    name: 'office chair', icon: '🪑', size: [0.6, 0.98, 0.6], hp: 140, mat: 'plastic',
    col: [[0.13, 0.13, 0.15], [0.42, 0.43, 0.46]],
    parts: [
      ['box', 0, 0.06, 0, 0.6, 0.05, 0.08, 1], ['box', 0, 0.06, 0, 0.08, 0.05, 0.6, 1], ['cyl', 0, 0.08, 0, 0.035, 0.36, 1],
      ['box', 0, 0.48, 0, 0.5, 0.09, 0.48, 0], ['box', 0, 0.74, 0.22, 0.46, 0.46, 0.07, 0], ['box', 0, 0.5, 0.24, 0.06, 0.2, 0.04, 1],
    ],
  },
  sign: {
    name: 'wet floor sign', icon: '⚠️', size: [0.32, 0.64, 0.42], hp: 40, mat: 'plastic',
    col: [[1, 0.8, 0.1], [0.12, 0.12, 0.12]],
    parts: [['box', 0, 0.31, -0.1, 0.3, 0.64, 0.025, 0, -0.33], ['box', 0, 0.31, 0.1, 0.3, 0.64, 0.025, 0, 0.33], ['box', 0, 0.36, -0.115, 0.16, 0.12, 0.004, 1, -0.33]],
  },
  bin: {
    name: 'waste bin', icon: '🗑️', size: [0.42, 0.6, 0.42], hp: 70, mat: 'metal',
    col: [[0.5, 0.52, 0.54], [0.3, 0.31, 0.33]],
    parts: [['cyl', 0, 0, 0, 0.19, 0.58, 0, 0.21, 12], ['cyl', 0, 0.56, 0, 0.215, 0.04, 1, 0.215, 12]],
  },
  cone: {
    name: 'traffic cone', icon: '🚧', size: [0.4, 0.7, 0.4], hp: 40, mat: 'plastic',
    col: [[1, 0.38, 0.06], [0.95, 0.95, 0.92], [0.15, 0.15, 0.16]],
    parts: [['box', 0, 0.02, 0, 0.4, 0.04, 0.4, 2], ['cyl', 0, 0.04, 0, 0.16, 0.2, 0, 0.125, 10], ['cyl', 0, 0.24, 0, 0.126, 0.1, 1, 0.1, 10], ['cyl', 0, 0.34, 0, 0.1, 0.34, 0, 0.025, 10]],
  },
  crate: {
    name: 'wooden crate', icon: '🧰', size: [0.74, 0.7, 0.74], hp: 220, mat: 'wood', heavy: true,
    col: [[0.66, 0.5, 0.3], [0.48, 0.34, 0.19]],
    parts: [
      ['box', 0, 0.35, 0, 0.7, 0.66, 0.7, 0],
      ['box', 0, 0.06, 0, 0.74, 0.1, 0.74, 1], ['box', 0, 0.64, 0, 0.74, 0.1, 0.74, 1],
      ['box', -0.33, 0.35, -0.33, 0.09, 0.7, 0.09, 1], ['box', 0.33, 0.35, -0.33, 0.09, 0.7, 0.09, 1],
      ['box', -0.33, 0.35, 0.33, 0.09, 0.7, 0.09, 1], ['box', 0.33, 0.35, 0.33, 0.09, 0.7, 0.09, 1],
    ],
  },
  drum: {
    name: 'oil drum', icon: '🛢️', size: [0.6, 0.9, 0.6], hp: 320, mat: 'metal', heavy: true,
    col: [[0.16, 0.34, 0.6], [0.12, 0.25, 0.45], [0.75, 0.75, 0.72]],
    parts: [['cyl', 0, 0, 0, 0.29, 0.88, 0, 0.29, 14], ['cyl', 0, 0.28, 0, 0.3, 0.04, 1, 0.3, 14], ['cyl', 0, 0.58, 0, 0.3, 0.04, 1, 0.3, 14], ['cyl', 0.12, 0.88, 0.05, 0.04, 0.02, 2, 0.04, 6]],
  },
  bucket: {
    name: 'bucket', icon: '🪣', size: [0.36, 0.36, 0.36], hp: 40, mat: 'plastic',
    col: [[0.9, 0.2, 0.15], [0.6, 0.6, 0.6]],
    parts: [['cyl', 0, 0, 0, 0.14, 0.34, 0, 0.17, 12], ['box', 0, 0.36, 0, 0.32, 0.015, 0.015, 1]],
  },
  tub: {
    name: 'storage tub', icon: '🧺', size: [0.62, 0.4, 0.46], hp: 60, mat: 'plastic',
    col: [[0.22, 0.48, 0.82], [0.88, 0.9, 0.92]],
    parts: [['box', 0, 0.18, 0, 0.58, 0.36, 0.42, 0], ['box', 0, 0.38, 0, 0.62, 0.04, 0.46, 1]],
  },
  toolbox: {
    name: 'toolbox', icon: '🧰', size: [0.56, 0.32, 0.28], hp: 120, mat: 'metal',
    col: [[0.78, 0.12, 0.1], [0.2, 0.2, 0.22]],
    parts: [['box', 0, 0.12, 0, 0.56, 0.24, 0.28, 0], ['box', 0, 0.245, 0, 0.57, 0.012, 0.29, 1], ['box', 0, 0.3, 0, 0.26, 0.03, 0.03, 1]],
  },
  spool: {
    name: 'cable drum', icon: '🧵', size: [0.78, 0.62, 0.78], hp: 200, mat: 'wood', heavy: true,
    col: [[0.6, 0.45, 0.28], [0.1, 0.1, 0.11]],
    parts: [['cyl', 0, 0, 0, 0.38, 0.06, 0, 0.38, 16], ['cyl', 0, 0.06, 0, 0.27, 0.5, 1, 0.27, 16], ['cyl', 0, 0.56, 0, 0.38, 0.06, 0, 0.38, 16]],
  },
  suitcase: {
    name: 'suitcase', icon: '🧳', size: [0.52, 0.72, 0.24], hp: 90, mat: 'plastic',
    col: [[0.42, 0.22, 0.14], [0.78, 0.62, 0.3], [0.15, 0.1, 0.08]],
    parts: [['box', 0, 0.36, 0, 0.5, 0.66, 0.22, 0], ['box', 0, 0.36, 0, 0.52, 0.02, 0.24, 1], ['box', 0, 0.71, 0, 0.18, 0.03, 0.04, 2], ['box', -0.2, 0.02, 0, 0.05, 0.04, 0.05, 2], ['box', 0.2, 0.02, 0, 0.05, 0.04, 0.05, 2]],
  },
  hchair: {
    name: 'dining chair', icon: '🪑', size: [0.48, 0.98, 0.48], hp: 110, mat: 'wood',
    col: [[0.36, 0.17, 0.1], [0.6, 0.12, 0.14]],
    parts: [
      ['box', -0.2, 0.22, -0.2, 0.05, 0.44, 0.05, 0], ['box', 0.2, 0.22, -0.2, 0.05, 0.44, 0.05, 0], ['box', -0.2, 0.22, 0.2, 0.05, 0.44, 0.05, 0], ['box', 0.2, 0.22, 0.2, 0.05, 0.44, 0.05, 0],
      ['box', 0, 0.47, 0, 0.48, 0.07, 0.48, 1], ['box', -0.2, 0.74, 0.21, 0.05, 0.5, 0.05, 0], ['box', 0.2, 0.74, 0.21, 0.05, 0.5, 0.05, 0], ['box', 0, 0.88, 0.21, 0.44, 0.16, 0.04, 0],
    ],
  },
  vase: {
    name: 'vase', icon: '🏺', size: [0.36, 0.72, 0.36], hp: 30, mat: 'glass',
    col: [[0.2, 0.42, 0.62], [0.85, 0.72, 0.3]],
    parts: [['cyl', 0, 0, 0, 0.12, 0.42, 0, 0.18, 12], ['cyl', 0, 0.42, 0, 0.18, 0.12, 0, 0.08, 12], ['cyl', 0, 0.54, 0, 0.07, 0.14, 1, 0.1, 12]],
  },
};

/** A kind (a map's own first, then the shared ones). */
export function kindOf(map, k) {
  const own = map && map.objKinds;
  return (own && own[k]) || KINDS[k] || KINDS.box;
}

/** The box round an object's footprint [x0, z0, x1, z1] (turned by its yaw, then squared to the axes). */
export function objRect(map, o) {
  const [w, , d] = kindOf(map, o.k).size;
  const c = Math.abs(Math.cos(o.yaw || 0)); const s = Math.abs(Math.sin(o.yaw || 0));
  const hw = (w * c + d * s) / 2; const hd = (w * s + d * c) / 2;
  return [o.x - hw, o.z - hd, o.x + hw, o.z + hd];
}

/** Turned to the nearest quarter turn, give or take (so the footprint's box is snug round it). */
export const snapYaw = (yaw, jitter = 0) => Math.round(Math.round(yaw / (Math.PI / 2)) * (Math.PI / 2) * 1000 + jitter * 1000) / 1000;

const r2 = (v) => Math.round(v * 100) / 100;
const distRect = (x, z, rc) => Math.hypot(Math.max(rc[0] - x, 0, x - rc[2]), Math.max(rc[1] - z, 0, z - rc[3]));
const overlap = (a, b, m = 0) => a[0] < b[2] + m && a[2] > b[0] - m && a[1] < b[3] + m && a[3] > b[1] - m;

// ------------------------------------------------------------------ the path grid
/**
 * Where a hider's middle can be, with the walls alone: a grid of OBJ.step, 1 where a hider fits. Kept on the map
 * (and worked out again once its walls change: map.rects is replaced whenever they do).
 */
export function baseGrid(map) {
  const g = map._grid;
  if (g && g.rects === map.rects) return g;
  const S = OBJ.step; const R = M.HIDER_R;
  const gw = Math.ceil(map.W / S); const gh = Math.ceil(map.D / S);
  const free = new Uint8Array(gw * gh).fill(1);
  for (const rc of map.rects) stamp(free, gw, gh, rc, R, 0);
  // (the edges of the level: outside counts as wall)
  for (let i = 0; i < gw; i++) for (let j = 0; j < gh; j++) {
    const x = (i + 0.5) * S; const z = (j + 0.5) * S;
    if (x < R || z < R || x > map.W - R || z > map.D - R) free[j * gw + i] = 0;
  }
  const out = { rects: map.rects, gw, gh, free };
  Object.defineProperty(map, '_grid', { value: out, writable: true, configurable: true }); // (not sent anywhere, not copied)
  return out;
}

/** Mark (as v) every grid point within R of a rect. */
function stamp(arr, gw, gh, rc, R, v) {
  const S = OBJ.step;
  const i0 = Math.max(0, Math.floor((rc[0] - R) / S - 0.5)); const i1 = Math.min(gw - 1, Math.ceil((rc[2] + R) / S - 0.5));
  const j0 = Math.max(0, Math.floor((rc[1] - R) / S - 0.5)); const j1 = Math.min(gh - 1, Math.ceil((rc[3] + R) / S - 0.5));
  for (let j = j0; j <= j1; j++) {
    const z = (j + 0.5) * S; const dz = Math.max(rc[1] - z, 0, z - rc[3]);
    if (dz >= R) continue;
    for (let i = i0; i <= i1; i++) {
      const x = (i + 0.5) * S; const dx = Math.max(rc[0] - x, 0, x - rc[2]);
      if (dx * dx + dz * dz < R * R) arr[j * gw + i] = v;
    }
  }
}

/** Flood-fill the free points into regions: lab[i] = region (−1: solid). */
function label(free, gw, gh) {
  const lab = new Int32Array(gw * gh).fill(-1);
  const q = new Int32Array(gw * gh);
  let n = 0;
  for (let s = 0; s < free.length; s++) {
    if (!free[s] || lab[s] >= 0) continue;
    let head = 0; let tail = 0;
    q[tail++] = s; lab[s] = n;
    while (head < tail) {
      const k = q[head++]; const i = k % gw; const j = (k - i) / gw;
      if (i > 0 && free[k - 1] && lab[k - 1] < 0) { lab[k - 1] = n; q[tail++] = k - 1; }
      if (i < gw - 1 && free[k + 1] && lab[k + 1] < 0) { lab[k + 1] = n; q[tail++] = k + 1; }
      if (j > 0 && free[k - gw] && lab[k - gw] < 0) { lab[k - gw] = n; q[tail++] = k - gw; }
      if (j < gh - 1 && free[k + gw] && lab[k + gw] < 0) { lab[k + gw] = n; q[tail++] = k + gw; }
    }
    n++;
  }
  return { lab, n };
}

/**
 * The regions with things in the way: objs (resting objects) and extra (more solid rects: blocks, the shut exit door).
 * Returns { gw, gh, free, lab, n, base (the walls-only grid), baseLab, rects (id → its rect) }.
 */
export function regions(map, objs, extra = []) {
  const B = baseGrid(map);
  const { gw, gh } = B;
  const free = B.free.slice();
  const rects = new Map();
  for (const o of objs) { const rc = objRect(map, o); rects.set(o.id, rc); stamp(free, gw, gh, rc, M.HIDER_R, 0); }
  for (const rc of extra) stamp(free, gw, gh, rc, M.HIDER_R, 0);
  const { lab, n } = label(free, gw, gh);
  if (!B.lab) Object.assign(B, label(B.free, gw, gh)); // (the walls' own regions: worked out once)
  return { gw, gh, free, lab, n, base: B, baseLab: B.lab, rects };
}

/** The regions an object touches (the grid points it covers, and their free neighbours'). */
function touches(R, rc) {
  const { gw, gh, lab, free } = R; const S = OBJ.step; const rad = M.HIDER_R;
  const out = new Set();
  const i0 = Math.max(0, Math.floor((rc[0] - rad) / S - 0.5)); const i1 = Math.min(gw - 1, Math.ceil((rc[2] + rad) / S - 0.5));
  const j0 = Math.max(0, Math.floor((rc[1] - rad) / S - 0.5)); const j1 = Math.min(gh - 1, Math.ceil((rc[3] + rad) / S - 0.5));
  for (let j = j0; j <= j1; j++) {
    for (let i = i0; i <= i1; i++) {
      const k = j * gw + i;
      if (free[k] || distRect((i + 0.5) * S, (j + 0.5) * S, rc) >= rad) continue;
      if (i > 0 && lab[k - 1] >= 0) out.add(lab[k - 1]);
      if (i < gw - 1 && lab[k + 1] >= 0) out.add(lab[k + 1]);
      if (j > 0 && lab[k - gw] >= 0) out.add(lab[k - gw]);
      if (j < gh - 1 && lab[k + gw] >= 0) out.add(lab[k + gw]);
    }
  }
  return out;
}

/**
 * THE SEALED RULE: which objects close a passage to a hider-sized body (a barricade). Passages are the ways through
 * the grid's cells: across a cell (from one of its open sides to another), and across the line between two cells.
 *   - A cell whose free points (where a hider's middle fits) fall apart into two or more parts that each reach a
 *     different open side, or into a part that reaches none (a pocket someone could be shut in), is closed across:
 *     the objects between those parts are sealing.
 *   - An open side between two cells that a hider could cross with the walls alone, and can't with the objects, is
 *     closed: the objects in the way there are sealing.
 * Sealing ones are solid to him (he has to break through); the rest he walks over. Cheap: only the cells round objects
 * are looked at (a hundred points each). (A gap narrower than about 0.85 m can read as closed: a hider is 0.6 m
 * across, and the grid's points are 0.25 m apart.) Returns { ids: Set, R (regions(): for the bots and the path
 * check), cut: Set of cells closed across, shut: Set of 'cell:dir' sides closed (both ways) }.
 */
export function sealing(map, objs, extra = []) {
  const R = regions(map, objs, extra);
  const ids = new Set(); const cut = new Set(); const shut = new Set();
  if (!objs.length) return { ids, R, cut, shut };
  const S = OBJ.step; const per = Math.round(M.CELL / S); const rad = M.HIDER_R;
  const { gw, gh, free } = R; const bfree = R.base.free;
  // which cells each object covers (by its rect, grown by a hider's radius)
  const cells = new Map();
  for (const o of objs) {
    const rc = R.rects.get(o.id);
    for (let r = Math.max(0, M.cellOf(rc[1] - rad)); r <= Math.min(map.rows - 1, M.cellOf(rc[3] + rad)); r++) {
      for (let c = Math.max(0, M.cellOf(rc[0] - rad)); c <= Math.min(map.cols - 1, M.cellOf(rc[2] + rad)); c++) {
        const k = r * map.cols + c;
        if (!cells.has(k)) cells.set(k, []);
        cells.get(k).push(o);
      }
    }
  }
  const lab = new Int16Array(per * per); const q = new Int16Array(per * per);
  const covers = (o, i, j) => distRect((i + 0.5) * S, (j + 0.5) * S, R.rects.get(o.id)) < rad;
  for (const [k, here] of cells) {
    const c = k % map.cols; const r = (k - c) / map.cols;
    const i0 = c * per; const j0 = r * per;
    // its free points, in parts (within the cell)
    lab.fill(-1);
    let n = 0;
    for (let s = 0; s < per * per; s++) {
      const li = s % per; const lj = (s - li) / per;
      if (lab[s] >= 0 || !free[(j0 + lj) * gw + i0 + li]) continue;
      let head = 0; let tail = 0; q[tail++] = s; lab[s] = n;
      while (head < tail) {
        const t = q[head++]; const ti = t % per; const tj = (t - ti) / per;
        for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const ni = ti + di; const nj = tj + dj;
          if (ni < 0 || nj < 0 || ni >= per || nj >= per) continue;
          const u = nj * per + ni;
          if (lab[u] < 0 && free[(j0 + nj) * gw + i0 + ni]) { lab[u] = n; q[tail++] = u; }
        }
      }
      n++;
    }
    // where each part gets out: an open side, with a free point across it
    const exits = Array.from({ length: n }, () => 0);
    let open = 0;
    for (let d = 0; d < 4; d++) {
      const nc = c + M.DIRS[d][0]; const nr = r + M.DIRS[d][1];
      if (!M.inside(map, nc, nr) || M.wallAt(map, c, r, d)) continue;
      for (let t = 0; t < per; t++) {
        const li = d === 1 ? per - 1 : d === 3 ? 0 : t; const lj = d === 2 ? per - 1 : d === 0 ? 0 : t;
        const gi = i0 + li + M.DIRS[d][0]; const gj = j0 + lj + M.DIRS[d][1];
        if (gi < 0 || gj < 0 || gi >= gw || gj >= gh) continue;
        if (bfree[(j0 + lj) * gw + i0 + li] && bfree[gj * gw + gi]) open |= 1 << d;
        const l = lab[lj * per + li];
        if (l >= 0 && free[gj * gw + gi]) exits[l] |= 1 << d;
      }
    }
    if (!open) continue; // (shut in with the walls alone: the elevator's car with its doors shut)
    const out = exits.filter((e) => e).length;
    const pockets = exits.some((e) => !e);
    // closed across: the objects here that touch two parts, or a pocket
    if (out >= 2 || pockets) {
      cut.add(k);
      for (const o of here) {
        if (ids.has(o.id)) continue;
        const parts = new Set(); let pocket = false;
        for (let lj = 0; lj < per; lj++) {
          for (let li = 0; li < per; li++) {
            const gi = i0 + li; const gj = j0 + lj;
            if (free[gj * gw + gi] || !covers(o, gi, gj)) continue;
            for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
              const ni = li + di; const nj = lj + dj;
              if (ni < 0 || nj < 0 || ni >= per || nj >= per) continue;
              const l = lab[nj * per + ni];
              if (l >= 0) { parts.add(l); if (!exits[l]) pocket = true; }
            }
          }
        }
        if (parts.size >= 2 || pocket) ids.add(o.id);
      }
    }
    // closed between two cells: an open side (east and south: each line once) crossable with the walls alone, not now
    for (const d of [1, 2]) {
      if (!(open & (1 << d)) || (exits.some((e) => e & (1 << d)) && edgeOpen(map, R, c, r, d))) continue;
      const k2 = (r + M.DIRS[d][1]) * map.cols + c + M.DIRS[d][0];
      shut.add(`${k}:${d}`); shut.add(`${k2}:${(d + 2) % 4}`);
      for (const o of here) {
        if (ids.has(o.id)) continue;
        for (let t = 0; t < per; t++) {
          const li = d === 1 ? per - 1 : t; const lj = d === 2 ? per - 1 : t;
          const a = [i0 + li, j0 + lj]; const b = [a[0] + M.DIRS[d][0], a[1] + M.DIRS[d][1]];
          if (!bfree[a[1] * gw + a[0]] || !bfree[b[1] * gw + b[0]]) continue;
          if (covers(o, a[0], a[1]) || covers(o, b[0], b[1])) { ids.add(o.id); break; }
        }
      }
    }
  }
  return { ids, R, cut, shut };
}

/** Can a hider get from cell (c, r) to the next one toward dir (0 n, 1 e, 2 s, 3 w)? (Free points either side of the edge.) */
export function edgeOpen(map, R, c, r, dir) {
  if (M.wallAt(map, c, r, dir)) return false;
  const { gw, free } = R; const S = OBJ.step; const per = Math.round(M.CELL / S);
  if (dir === 1 || dir === 3) {
    const line = (dir === 1 ? c + 1 : c) * per; // (the grid column the edge sits before)
    for (let j = r * per; j < (r + 1) * per; j++) if (free[j * gw + line - 1] && free[j * gw + line]) return true;
  } else {
    const line = (dir === 2 ? r + 1 : r) * per;
    for (let i = c * per; i < (c + 1) * per; i++) if (free[(line - 1) * gw + i] && free[line * gw + i]) return true;
  }
  return false;
}

/** The free grid point nearest (x, z) within maxD (m), as [x, z], or null. */
export function freeNear(R, x, z, maxD = 1.2) {
  const { gw, gh, free } = R; const S = OBJ.step;
  const ci = Math.floor(x / S); const cj = Math.floor(z / S); const n = Math.ceil(maxD / S);
  let best = null; let bd = maxD * maxD;
  for (let j = Math.max(0, cj - n); j <= Math.min(gh - 1, cj + n); j++) {
    for (let i = Math.max(0, ci - n); i <= Math.min(gw - 1, ci + n); i++) {
      if (!free[j * gw + i]) continue;
      const px = (i + 0.5) * S; const pz = (j + 0.5) * S; const d = (px - x) ** 2 + (pz - z) ** 2;
      if (d < bd) { bd = d; best = [px, pz]; }
    }
  }
  return best;
}

/** Where everything that matters is (a hider has to be able to get to each): { what, x, z }. */
export function keyPlaces(map) {
  const out = [];
  const front = (b, d = 0.75) => { const [dx, dz] = M.DIRS[b.side]; return { x: b.x - dx * d, z: b.z - dz * d }; };
  if (map.hiderSpawn) out.push({ what: 'start', x: map.hiderSpawn.x, z: map.hiderSpawn.z });
  if (map.veritySpawn) out.push({ what: 'his start', x: map.veritySpawn.x, z: map.veritySpawn.z });
  for (const b of map.breakers) out.push({ what: `breaker ${b.id}`, ...front(b) });
  if (map.vault) {
    const v = map.vault; const [dx, dz] = M.DIRS[v.side];
    out.push({ what: 'the vault', x: v.x + dx * 0.9, z: v.z + dz * 0.9 });
    for (const s of v.switches) out.push({ what: `switch ${s.id}`, ...front(s) });
  }
  if (map.lift) { const L = map.lift; out.push({ what: 'the elevator', x: M.center(L.fc), z: M.center(L.fr) }, { what: 'in the elevator', x: L.cx, z: L.cz }); }
  if (map.exit && !map.exit.lift) out.push({ what: 'the exit', x: M.center(map.exit.c), z: M.center(map.exit.r) });
  return out;
}

/**
 * THE PATH CHECK (every map's objects go through it; tests run it over many seeds): with these objects (and extra
 * solid rects) in the way, is everything still as reachable as it is with the walls alone? Problems:
 *   split   a region of the walls' is cut in two (ids: the objects doing it)
 *   passage a way between two cells is closed (c, r, dir; ids: the objects in it)
 *   cell    a cell a hider could stand in has nowhere left to stand (c, r; ids)
 *   place   somewhere that matters has nowhere free near it (what; ids)
 * Returns { ok, problems, sealing (ids), R }.
 */
export function checkObjects(map, objs, extra = []) {
  const { ids, R } = sealing(map, objs, extra);
  const problems = [];
  const S = OBJ.step; const per = Math.round(M.CELL / S); const { gw, base } = R;
  const inside = (o, rc) => objs.filter((x) => overlap(R.rects.get(x.id), rc, M.HIDER_R));
  // a region of the walls' in two (or more)
  if (ids.size) problems.push({ kind: 'sealed', ids: [...ids] }); // (a passage closed)
  else {
    const seen = new Map();
    for (let k = 0; k < R.lab.length; k++) {
      if (R.lab[k] < 0) continue;
      const b = R.baseLab[k];
      if (!seen.has(b)) seen.set(b, R.lab[k]);
      else if (seen.get(b) !== R.lab[k]) { problems.push({ kind: 'split', ids: [] }); break; }
    }
  }
  // every way between two cells that's open with the walls alone
  for (let r = 0; r < map.rows; r++) {
    for (let c = 0; c < map.cols; c++) {
      for (const d of [1, 2]) {
        if (!M.inside(map, c + M.DIRS[d][0], r + M.DIRS[d][1]) || !edgeOpen(map, base, c, r, d) || edgeOpen(map, R, c, r, d)) continue;
        const ex = d === 1 ? (c + 1) * M.CELL : M.center(c); const ez = d === 2 ? (r + 1) * M.CELL : M.center(r);
        const rc = d === 1 ? [ex - 0.5, ez - M.CELL / 2, ex + 0.5, ez + M.CELL / 2] : [ex - M.CELL / 2, ez - 0.5, ex + M.CELL / 2, ez + 0.5];
        problems.push({ kind: 'passage', c, r, dir: d, ids: inside(null, rc).map((o) => o.id) });
      }
      // every cell somewhere to stand
      let had = false; let has = false;
      for (let j = r * per; j < (r + 1) * per && !has; j++) {
        for (let i = c * per; i < (c + 1) * per; i++) { const k = j * gw + i; if (base.free[k]) had = true; if (R.free[k]) { has = true; break; } }
      }
      if (had && !has) problems.push({ kind: 'cell', c, r, ids: inside(null, [c * M.CELL, r * M.CELL, (c + 1) * M.CELL, (r + 1) * M.CELL]).map((o) => o.id) });
    }
  }
  // the places that matter
  for (const p of keyPlaces(map)) {
    if (!freeNear(base, p.x, p.z, 1.2)) continue; // (not somewhere anyone stands even without objects: the shut car's insides)
    if (!freeNear(R, p.x, p.z, 1.2)) problems.push({ kind: 'place', what: p.what, ids: inside(null, [p.x - 1.2, p.z - 1.2, p.x + 1.2, p.z + 1.2]).map((o) => o.id) });
  }
  return { ok: problems.length === 0, problems, sealing: ids, R };
}

/** Take objects away until checkObjects is happy (the ones causing each problem; the nearest to it if none says). */
export function fixObjects(map, objs, extra = []) {
  let list = objs.slice();
  for (let pass = 0; pass < 12; pass++) {
    const chk = checkObjects(map, list, extra);
    if (chk.ok) return list;
    const drop = new Set();
    for (const p of chk.problems) for (const id of p.ids) drop.add(id);
    if (!drop.size) {
      // (a split nobody's own: take the ones touching the smallest region)
      const size = new Map();
      for (const l of chk.R.lab) if (l >= 0) size.set(l, (size.get(l) || 0) + 1);
      const small = [...size.entries()].sort((a, b) => a[1] - b[1])[0][0];
      for (const o of list) if (touches(chk.R, chk.R.rects.get(o.id)).has(small)) drop.add(o.id);
      if (!drop.size) return [];
    }
    list = list.filter((o) => !drop.has(o.id));
  }
  return checkObjects(map, list, extra).ok ? list : [];
}

// ------------------------------------------------------------- the natural set
/**
 * The objects a map starts with (from its seed: every browser builds the same). Mostly against walls and in corners,
 * a few standing out in rooms and halls; never in the hiders' start room, his start, a breaker's or a switch's cell,
 * the elevator or the cell in front of it, the vault or the cell in front of it, the exit's cell; never on both sides
 * of a corridor; never across an open way between two cells. Then the path check takes away any that cut something
 * off. def: the map (maps/<id>.js: objects { kinds: { id: weight }, per, own }).
 */
export function placeObjects(map, def, opts = {}) {
  const spec = (def && def.objects) || null;
  Object.defineProperty(map, 'objKinds', { value: (spec && spec.own) || null, writable: true, configurable: true });
  if (!spec || opts.objects === false) return [];
  const weights = Object.entries(spec.kinds || {}).filter(([k, w]) => w > 0 && kindOf(map, k));
  if (!weights.length) return [];
  const total = weights.reduce((a, [, w]) => a + w, 0);
  const rnd = M.rng((map.seed * 2246822519) ^ 0x0b1ec75);
  const pickKind = () => { let x = rnd() * total; for (const [k, w] of weights) { x -= w; if (x <= 0) return k; } return weights[0][0]; };
  const { cols, rows } = map;
  const keep = new Set();
  const no = (c, r) => { if (M.inside(map, c, r)) keep.add(r * cols + c); };
  const rm = map.hiderSpawn && map.hiderSpawn.room;
  if (rm) for (let r = rm.r0; r < rm.r0 + rm.h; r++) for (let c = rm.c0; c < rm.c0 + rm.w; c++) no(c, r);
  if (map.hiderSpawn) no(map.hiderSpawn.c, map.hiderSpawn.r);
  if (map.veritySpawn) { const v = map.veritySpawn; no(v.c, v.r); for (const [dx, dz] of M.DIRS) no(v.c + dx, v.r + dz); }
  for (const b of map.breakers) no(b.c, b.r);
  if (map.vault) { const v = map.vault; no(v.c, v.r); no(v.c + M.DIRS[v.side][0], v.r + M.DIRS[v.side][1]); for (const s of v.switches) no(s.c, s.r); }
  if (map.lift) { no(map.lift.c, map.lift.r); no(map.lift.fc, map.lift.fr); }
  if (map.exit) no(map.exit.c, map.exit.r);
  const per = spec.per ?? OBJ.per;
  const out = [];
  const rectsNear = (rc) => {
    const c0 = Math.max(0, M.cellOf(rc[0]) - 1); const c1 = Math.min(cols - 1, M.cellOf(rc[2]) + 1);
    const r0 = Math.max(0, M.cellOf(rc[1]) - 1); const r1 = Math.min(rows - 1, M.cellOf(rc[3]) + 1);
    for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) for (const k of map.index[r * cols + c]) if (overlap(rc, map.rects[k], 0.02)) return true;
    return false;
  };
  let n = 0;
  // (a map's own spots first: objects.place(map, rnd) → [{ k, x, z, yaw }], forklifts parked in its loading bays; and
  // objects.ok(map, o, rect) → false: not there, in front of a dock door, in a channel)
  const cellsOf = (rc) => { const out2 = []; for (let r = M.cellOf(rc[1]); r <= M.cellOf(rc[3]); r++) for (let c = M.cellOf(rc[0]); c <= M.cellOf(rc[2]); c++) out2.push([c, r]); return out2; };
  for (const p of (spec.place && spec.place(map, rnd)) || []) {
    const o = { id: '', k: p.k, x: r2(p.x), z: r2(p.z), yaw: p.yaw || 0 }; const rc = objRect(map, o);
    if (cellsOf(rc).some(([c, r]) => !M.inside(map, c, r) || keep.has(r * cols + c)) || rectsNear(rc) || out.some((q) => overlap(objRect(map, q), rc, 0.06))) continue;
    o.id = `o${n++}`;
    out.push(o);
  }
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const i = r * cols + c;
      if (keep.has(i)) continue;
      const zone = map.zone[i];
      // how many here: walls to put them against (corners best), more in rooms and halls
      const walls = [0, 1, 2, 3].filter((d) => M.wallAt(map, c, r, d) && [M.KIND.wall, M.KIND.shelf, M.KIND.crate].includes(M.edgeKind(map, c, r, d)));
      const want = per * (zone === 0 ? 0.8 : 1.3) * (walls.length ? 1 : 0.5);
      let count = Math.floor(want) + (rnd() < want - Math.floor(want) ? 1 : 0);
      const sides = new Set();
      for (let t = 0; t < 6 && count > 0; t++) {
        const k = pickKind(); const K = kindOf(map, k);
        let x; let z; let yaw;
        const standing = !walls.length || (zone > 0 && rnd() < 0.25);
        if (standing) {
          if (zone === 0) continue; // (out in the middle of a corridor: never)
          x = M.center(c) + (rnd() - 0.5) * 0.9; z = M.center(r) + (rnd() - 0.5) * 0.9;
          yaw = snapYaw(rnd() * Math.PI * 2, (rnd() - 0.5) * 0.5);
        } else {
          const d = walls[Math.floor(rnd() * walls.length)];
          if (zone === 0 && sides.has((d + 2) % 4)) continue; // (never both sides of a corridor)
          const [dx, dz] = M.DIRS[d];
          const along = [-0.62, 0, 0.62][Math.floor(rnd() * 3)] + (rnd() - 0.5) * 0.12;
          yaw = snapYaw([0, -Math.PI / 2, Math.PI, Math.PI / 2][d] + (rnd() < 0.3 ? Math.PI / 2 : 0), (rnd() - 0.5) * 0.24);
          const o0 = { k, x: 0, z: 0, yaw }; const rc0 = objRect(map, o0);
          const deep = dx ? (rc0[2] - rc0[0]) / 2 : (rc0[3] - rc0[1]) / 2;
          const off = M.CELL / 2 - M.WALL_T / 2 - deep - 0.04;
          x = M.center(c) + dx * off + (dx === 0 ? along : 0); z = M.center(r) + dz * off + (dz === 0 ? along : 0);
          sides.add(d);
        }
        const o = { id: '', k, x: r2(x), z: r2(z), yaw };
        const rc = objRect(map, o);
        // (inside its cell, clear of walls, pillars and the others; one standing out in a room keeps off the cell's middle,
        // where the ways through it cross)
        if (standing && distRect(M.center(c), M.center(r), rc) < 0.55) continue;
        if (rc[0] < c * M.CELL + 0.05 || rc[2] > (c + 1) * M.CELL - 0.05 || rc[1] < r * M.CELL + 0.05 || rc[3] > (r + 1) * M.CELL - 0.05) continue;
        if (rectsNear(rc) || out.some((p) => overlap(objRect(map, p), rc, 0.06))) continue;
        if (spec.ok && !spec.ok(map, o, rc)) continue;
        o.id = `o${n++}`;
        out.push(o);
        count--;
        void K;
      }
    }
  }
  return fixObjects(map, out);
}

// ------------------------------------------------------------- putting one down
/**
 * Why an object of kind k can't go at (x, z) turned yaw (a message), or null if it can. The same in the browser (its
 * ghost) and on the server. w: what else is about { objs: [rects], blocks: [rects], people: [[x, z, r]], items:
 * [[x, z]], from: [x, z] (who's putting it down), solid: [rects] (the shut exit door…) }.
 */
export function placeProblem(map, k, x, z, yaw, w = {}) {
  const o = { k, x, z, yaw };
  const rc = objRect(map, o);
  if (rc[0] < 0.1 || rc[1] < 0.1 || rc[2] > map.W - 0.1 || rc[3] > map.D - 0.1) return 'Not there.';
  if (w.from && Math.hypot(x - w.from[0], z - w.from[1]) > OBJ.place + 0.6) return 'Too far away.';
  const c0 = Math.max(0, M.cellOf(rc[0])); const c1 = Math.min(map.cols - 1, M.cellOf(rc[2]));
  const r0 = Math.max(0, M.cellOf(rc[1])); const r1 = Math.min(map.rows - 1, M.cellOf(rc[3]));
  for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) for (const kk of map.index[r * map.cols + c]) if (overlap(rc, map.rects[kk], -0.01)) return "There's a wall in the way.";
  for (const b of w.blocks || []) if (overlap(rc, b, -0.01)) return "There's a block there.";
  for (const s of w.solid || []) if (overlap(rc, s, 0)) return 'Not there.';
  for (const p of w.objs || []) if (overlap(rc, p, -0.01)) return "There's something there already.";
  for (const [px, pz, pr] of w.people || []) if (distRect(px, pz, rc) < pr) return 'Someone is standing there.';
  for (const [ix, iz] of w.items || []) if (distRect(ix, iz, rc) < 0.35) return "There's something on the floor there.";
  const near = (b, d) => distRect(b.x, b.z, rc) < d;
  if (map.breakers.some((b) => near(b, 1.0))) return 'Not in front of a breaker.';
  if (map.vault) {
    const v = map.vault;
    if (v.switches.some((s) => near(s, 1.0))) return 'Not in front of a switch.';
    if ((M.cellOf(x) === v.c && M.cellOf(z) === v.r) || distRect(v.x, v.z, rc) < 1.0) return 'Not in the way of the vault.';
  }
  if (map.lift) {
    const L = map.lift;
    if (M.inCar(map, x, z, -0.6) || distRect(L.x, L.z, rc) < 1.0) return 'Not in the elevator or its doorway.';
  }
  if (map.exit && !map.exit.lift && distRect(map.exit.x, map.exit.z, rc) < 1.0) return 'Not in front of the exit.';
  return null;
}
