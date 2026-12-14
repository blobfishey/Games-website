// Run from Verity — the level: a stretch of the Backrooms, generated from a seed so the server and every browser
// build exactly the same one. Level 0 (the original): mono-yellow wallpaper, damp carpet, a drop ceiling of buzzing
// fluorescent panels, and rooms that never quite make sense: corridors that loop back on themselves, big empty
// halls held up by pillars, walls standing alone in the middle of nowhere, and stretches where the lights died.
// The other levels (levels.js says what each one is; maps/<id>.js lays each out) are laid out tighter: twisting corridors that
// turn before you can see far down them, smaller rooms, and less light.
//
// Everything is a grid of CELL-metre cells. Walls sit on the cells' edges (wallH: the north edge of a cell,
// wallV: its west edge), pillars on their corners. An edge's kind (kindH / kindV) says what the wall is made of
// where it isn't plain wall (KIND.shelf: Level 1's racks of crates). The server uses this module for the bots'
// pathfinding, sight lines, bullets and blocks; the browser uses it to build the level and to collide with it.
//
// Coordinates: x east, z south, y up (metres). A yaw of 0 looks north (−z), like the office games.

// (the maps, and what lies about in them: imported both ways round, so neither uses the other until it's called)
import { mapOf } from './maps/index.js';
import { placeObjects } from './objects.js';

export const CELL = 2.5;
export const CEIL = 3.0; // (the ceiling, on every level but the warehouse: map.ceil, ceilOf)
export const WALL_T = 0.24;
export const PILLAR = 0.66;
export const EYE = 1.62;
export const CROUCH_EYE = 1.05;
export const HIDER_R = 0.3;
export const VERITY_R = 0.55;
export const DOOR_W = 1.3;
export const DOOR_H = 2.3;
export const REACH = 2.4; // how far a hider can reach items, breakers, blocks
/**
 * A hider's sprint (× the difficulty's `stamina`): seconds of running from full, and seconds to get it all back
 * standing or walking. run was 6.5 till 2026-11-17 (×1.4 at the owner's ask); back is what it always was.
 */
export const STAMINA = { run: 9.1, back: 9.75 };
/** Cells per side for each level size. */
export const SIZES = { small: 14, medium: 18, large: 23 };
/** Wallpaper tints: plain Level 0 yellow, a paler "manila" stretch, and water-stained rooms. */
export const TINTS = [[1, 1, 1], [1.04, 1.02, 0.86], [0.8, 0.74, 0.6]];
/**
 * What a wall is (an edge's kind): plain wall, a rack of shelving full of crates (Level 1's aisles, the warehouse's
 * pallet racking), the vault's door, the elevator's doors, or a stack of big crates standing on its own (the
 * warehouse's dispatch floor).
 */
export const KIND = { wall: 0, shelf: 1, vault: 2, lift: 3, crate: 4 };
/** What a rect in map.rects is (its fifth number): see buildRects. (The vault's are drawn by engine/vault.js and the elevator's by world.js makeLift, not as wall.) */
export const RECT = { wall: 0, shelf: 1, vault: 2, lift: 3, crate: 4, deep: 5, pillar: 9 };
/**
 * Deep water, a pit, a fountain (a map's own: map.deep, a Uint8Array a cell, set by its layout's build; most maps have
 * none): 1 solid but the floor's still drawn (a fountain's basin), 2 a pit (no floor there: the map draws what's below:
 * a deep pool, a track bed). A cell like that is solid to everyone (a rect over the whole of it: RECT.deep), out of the
 * paths and the reach of everyone (neighbours never step into it, so it doesn't count as cut off), but it isn't wall:
 * sight lines and bullets go straight over it, and nothing's drawn there as wall.
 */
export const deepAt = (map, i) => Boolean(map.deep && map.deep[i]);
/**
 * The elevator car (a three-floor run: floors.js): a cell of the maze. gap: how wide its doorway is when the doors are
 * open (he gets through it); light: how lit the car is (the same on every floor, so the ride looks the same before
 * and after); pitch: the same in Lights Out.
 */
export const CAR = { gap: 1.5, light: 0.95, pitch: 0.5, stuck: 0.42 };
/** How high this map's ceiling is (the warehouse's is higher than everywhere else's). */
export const ceilOf = (map) => (map && map.ceil) || CEIL;
/**
 * A map's own hazards (its layout says where: layout.wade, layout.gas). Wading (Pipe Dreams' channels): a hider in the
 * water walks × speed (bots too), and he hears them walking from × hear of his range (as if they ran). Gas (its vents):
 * someone in a puff coughs, at most once every `every` ms, and every bot Verity within `hear` m gets a lead.
 */
export const WADE = { speed: 0.85, hear: 0.6 };
export const GAS = { every: 9000, hear: 18 };
/** Is (x, z) in water you wade through (the map's layout.wade)? */
export function wading(map, x, z) { const a = defAt(map, x, z); return Boolean(a.d && a.d.layout.wade && a.d.layout.wade(a.m, a.x, a.z)); }
/** His speed here (×): 1, or the map's layout.wadeHim where he's wading (the Poolrooms: the water slows him too, and his
 *  steps splash). */
export function wadeHim(map, x, z) {
  const a = defAt(map, x, z); const d = a.d;
  const sq = a.t ? (d && d.info.rules && d.info.rules.squeeze) || 1 : 1; // (the Glitch: his speed in a piece is that level's squeeze: maps/glitch.js)
  return sq * (d && d.layout.wadeHim && d.layout.wade && d.layout.wade(a.m, a.x, a.z) ? d.layout.wadeHim : 1);
}
/** Is (x, z) in a puff of gas at `now` (the server's clock: the map's layout.gas)? */
export function gassed(map, x, z, now) { const a = defAt(map, x, z); return Boolean(a.d && a.d.layout.gas && a.d.layout.gas(a.m, a.x, a.z, now)); }
/** Has this map any gas at all? */
export function hasGas(map) { if (map && map.tiles) return map.tiles.some((t) => Boolean(mapOf(t.level).layout.gas)); const d = map && mapOf(map.level); return Boolean(d && d.layout.gas); }

/**
 * The Glitch's maps are pieces of other maps, side by side (maps/glitch.js: map.tiles, each { level, c0, r0, n, sub: its
 * own map, as that level built it }): the piece at (x, z), or null (and on any other map).
 */
export function tileAt(map, x, z) {
  const T = map && map.tiles;
  if (!T) return null;
  const c = Math.floor(x / CELL); const r = Math.floor(z / CELL);
  for (const t of T) if (c >= t.c0 && c < t.c0 + t.n && r >= t.r0 && r < t.r0 + t.n) return t;
  return null;
}

/** Whose rules apply at (x, z): { d: the map's file, m: its map, x, z: there, t: the Glitch's piece (or null) }. */
export function defAt(map, x, z) {
  const t = tileAt(map, x, z);
  if (t) return { d: mapOf(t.level), m: t.sub, x: x - t.c0 * CELL, z: z - t.r0 * CELL, t };
  return { d: map && mapOf(map.level), m: map, x, z, t: null };
}
/** How thick a pillar looks, where that's less than the square you bump into (a map's slim columns; none now: the hotel's
 *  piers and pilasters are as thick as they look). */
const SLIM = {};

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hash2(x, y, s) {
  let h = (s ^ Math.imul(x | 0, 0x27d4eb2d) ^ Math.imul(y | 0, 0x165667b1)) | 0;
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
/** Smooth value noise (0..1) at cell scale `sc`. */
export function vnoise(x, y, sc, s) {
  x /= sc; y /= sc;
  const xi = Math.floor(x); const yi = Math.floor(y);
  const xf = x - xi; const yf = y - yi;
  const u = xf * xf * (3 - 2 * xf); const v = yf * yf * (3 - 2 * yf);
  const a = hash2(xi, yi, s); const b = hash2(xi + 1, yi, s);
  const c = hash2(xi, yi + 1, s); const d = hash2(xi + 1, yi + 1, s);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

// ------------------------------------------------------------------ edges
// Directions: 0 north (−z), 1 east (+x), 2 south (+z), 3 west (−x).
export const DIRS = [[0, -1], [1, 0], [0, 1], [-1, 0]];

export function edgeIndex(map, c, r, dir) {
  const { cols } = map;
  if (dir === 0) return { h: true, i: r * cols + c };
  if (dir === 2) return { h: true, i: (r + 1) * cols + c };
  if (dir === 3) return { h: false, i: r * (cols + 1) + c };
  return { h: false, i: r * (cols + 1) + c + 1 };
}

/** Is there a wall on this side of cell (c, r)? (Outside the level counts as wall.) */
export function wallAt(map, c, r, dir) {
  const e = edgeIndex(map, c, r, dir);
  return (e.h ? map.wallH : map.wallV)[e.i] === 1;
}

export function setWall(map, c, r, dir, v, kind = 0) {
  const e = edgeIndex(map, c, r, dir);
  (e.h ? map.wallH : map.wallV)[e.i] = v;
  if (v && map.kindH) (e.h ? map.kindH : map.kindV)[e.i] = kind;
}

/** What the wall on this side of cell (c, r) is (KIND), if there is one. */
export function edgeKind(map, c, r, dir) {
  const e = edgeIndex(map, c, r, dir);
  return (e.h ? map.kindH : map.kindV)[e.i];
}

export const inside = (map, c, r) => c >= 0 && r >= 0 && c < map.cols && r < map.rows;
export const cellOf = (x) => Math.floor(x / CELL);
export const center = (c) => (c + 0.5) * CELL;
export const cellId = (map, c, r) => r * map.cols + c;

/** Open neighbours of a cell: [[c, r, dir], …]. */
export function neighbours(map, c, r) {
  const out = [];
  for (let d = 0; d < 4; d++) {
    const nc = c + DIRS[d][0]; const nr = r + DIRS[d][1];
    if (inside(map, nc, nr) && !wallAt(map, c, r, d) && !(map.deep && map.deep[nr * map.cols + nc])) out.push([nc, nr, d]); // (never into deep water: deepAt)
  }
  return out;
}

/** Steps from (c, r) to every cell (−1: can't get there). */
/** How far a breaker's power reaches along the corridors (cells), and how near it has to be to stay on in a blackout. */
export const POWER = { reach: 3, blackout: 1 };

/**
 * The lights the breakers that are on keep going: per cell, 0 (none) to 1 (the breaker's own cell), fading with the
 * number of cells away along the corridors. ids: the breakers that are on.
 */
export function powered(map, ids, zones = false) {
  const out = new Float32Array(map.cols * map.rows);
  if (zones) return zonePower(map, ids, out);
  for (const b of map.breakers) {
    if (!ids.includes(b.id)) continue;
    const d = distances(map, b.c, b.r);
    for (let i = 0; i < d.length; i++) if (d[i] >= 0 && d[i] <= POWER.reach) out[i] = Math.max(out[i], 1 - d[i] / (POWER.reach + 1));
  }
  return out;
}

/**
 * Warzone's lights (zones: true): every cell you can walk to belongs to the breaker nearest it along the corridors, and
 * switching that breaker on lights its whole part of the level (brightest by the breaker). With every breaker on, every
 * cell is lit. The parts are worked out once per map (not sent, not copied: the server and every browser get the same).
 */
function zonePower(map, ids, out) {
  if (!map.breakers.length) return out;
  if (!map.zoneOf) {
    const n = map.cols * map.rows;
    const zone = new Int16Array(n).fill(-1); const dist = new Int16Array(n).fill(-1);
    map.breakers.forEach((b, k) => {
      const d = distances(map, b.c, b.r);
      for (let i = 0; i < n; i++) if (d[i] >= 0 && (dist[i] < 0 || d[i] < dist[i])) { dist[i] = d[i]; zone[i] = k; }
    });
    Object.defineProperty(map, 'zoneOf', { value: { zone, dist }, configurable: true });
  }
  const { zone, dist } = map.zoneOf;
  const on = map.breakers.map((b) => ids.includes(b.id));
  for (let i = 0; i < out.length; i++) if (zone[i] >= 0 && on[zone[i]]) out[i] = dist[i] <= POWER.reach ? Math.max(0.5, 1 - dist[i] / (POWER.reach + 1)) : 0.5;
  return out;
}

/** A cell's light, with the breakers' power: lit while they're on, and the nearest still on in a blackout (dimmer). */
export function poweredLight(lv, pw, blackout) {
  if (!pw) return lv;
  if (blackout) return pw >= 1 - POWER.blackout / (POWER.reach + 1) - 1e-6 ? 0.36 + 0.3 * pw : lv;
  return Math.max(lv, 0.55 + 0.4 * pw);
}

export function distances(map, c, r) {
  const { cols, rows } = map;
  const dist = new Int16Array(cols * rows).fill(-1);
  if (!inside(map, c, r)) return dist;
  const q = [r * cols + c];
  dist[q[0]] = 0;
  for (let k = 0; k < q.length; k++) {
    const id = q[k]; const cr = Math.floor(id / cols); const cc = id - cr * cols;
    for (const [nc, nr] of neighbours(map, cc, cr)) {
      const nid = nr * cols + nc;
      if (dist[nid] >= 0) continue;
      dist[nid] = dist[id] + 1;
      q.push(nid);
    }
  }
  return dist;
}

// ------------------------------------------------------------- generating
function newMap(seed, opts) {
  const n = SIZES[opts.size] || SIZES.medium;
  const cols = opts.cols || n; const rows = opts.rows || n; // (cols, rows: a map of its own shape: the Glitch's pieces, and the whole of it: maps/glitch.js)
  const map = {
    seed, size: opts.size || 'medium', level: opts.level || 'level0', floor: opts.floor || 0, cols, rows, W: cols * CELL, D: rows * CELL, ceil: CEIL,
    wallH: new Uint8Array(cols * (rows + 1)).fill(1),
    wallV: new Uint8Array((cols + 1) * rows).fill(1),
    kindH: new Uint8Array(cols * (rows + 1)), // what each wall is (KIND)
    kindV: new Uint8Array((cols + 1) * rows),
    pillar: new Uint8Array((cols + 1) * (rows + 1)),
    light: new Float32Array(cols * rows),
    flick: new Uint8Array(cols * rows), // 1: this panel flickers on its own; 2: it's dead but sputters now and then; 3: it wavers (a lamp, a candle)
    lamp: new Uint8Array(cols * rows), // which colour of light (the level's palette: world.js)
    tint: new Uint8Array(cols * rows),
    damp: new Float32Array(cols * rows), // how wet the floor is (darker, squelchier; puddles)
    zone: new Uint8Array(cols * rows), // 0 corridor, 1 a room, 2 a hall
    rooms: [],
  };
  if (opts.outside) Object.defineProperty(map, 'outside', { value: opts.outside, configurable: true }); // (a Glitch piece: which of its sides are the whole map's outside: outsideOk)
  return map;
}

/**
 * May a map's own feature beyond its outside wall (a railing over a hangar, a platform's fence, roller doors, a blast
 * door) go on side d? Always, but on a Glitch piece only the sides that are the whole map's outside (map.outside): on
 * the others the next piece is right there (maps/glitch.js).
 */
export const outsideOk = (map, d) => !map.outside || Boolean(map.outside[d]);
/** Side s, or (a Glitch piece) the next one round that's the whole map's outside. The same rnd() drawn either way. */
export function outsideSide(map, s) {
  for (let k = 0; k < 4; k++) if (outsideOk(map, (s + k) % 4)) return (s + k) % 4;
  return s;
}

/** A randomised depth-first maze over the whole grid: every cell reachable. */
export function carveMaze(map, rnd, ri) {
  const { cols, rows } = map;
  const seen = new Uint8Array(cols * rows);
  const stack = [[ri(0, cols - 1), ri(0, rows - 1)]];
  seen[stack[0][1] * cols + stack[0][0]] = 1;
  while (stack.length) {
    const [c, r] = stack[stack.length - 1];
    const opts4 = [];
    for (let d = 0; d < 4; d++) {
      const nc = c + DIRS[d][0]; const nr = r + DIRS[d][1];
      if (inside(map, nc, nr) && !seen[nr * cols + nc]) opts4.push(d);
    }
    if (!opts4.length) { stack.pop(); continue; }
    const d = opts4[Math.floor(rnd() * opts4.length)];
    const nc = c + DIRS[d][0]; const nr = r + DIRS[d][1];
    setWall(map, c, r, d, 0);
    seen[nr * cols + nc] = 1;
    stack.push([nc, nr]);
  }
}

/** Open a rectangle of cells into one room. */
export function carveRoom(map, c0, r0, w, h) {
  for (let r = r0; r < r0 + h; r++) {
    for (let c = c0; c < c0 + w; c++) {
      if (c < c0 + w - 1) setWall(map, c, r, 1, 0);
      if (r < r0 + h - 1) setWall(map, c, r, 2, 0);
    }
  }
}

export const wallsOf = (map, c, r) => [0, 1, 2, 3].filter((d) => wallAt(map, c, r, d));
/** The plain walls round a cell (somewhere to hang a breaker). */
export const plainWalls = (map, c, r) => wallsOf(map, c, r).filter((d) => edgeKind(map, c, r, d) === KIND.wall);
/** Shut away on purpose (the elevator car with its doors shut): it doesn't count as cut off. */
const sealed = (map, i) => Boolean(map.lift && !map.lift.open && i === map.lift.r * map.cols + map.lift.c) || Boolean(map.deep && map.deep[i]); // (deep water: nobody goes there either)
/** Can every cell be reached (from the first one that isn't shut away)? */
export const allReached = (map) => {
  const n = map.cols * map.rows;
  let s = 0;
  while (s < n - 1 && sealed(map, s)) s++;
  const d = distances(map, s % map.cols, Math.floor(s / map.cols));
  for (let i = 0; i < n; i++) if (d[i] < 0 && !sealed(map, i)) return false;
  return true;
};

/**
 * Build a level. opts: { level: 'level0'…'level5', 'warehouse' (levels.js), size: 'small'|'medium'|'large', breakers: n,
 * darkness: 'normal'|'dim'|'dark'|'pitch', vault: n (switches), lift: 'leave' | 'arrive' | 'stuck' (a floor of a
 * three-floor run: the way on is an elevator; they start in one and there's no way out; they start in one, it's
 * broken, and once it's fixed it's the way on: floors.js), floor: its number }.
 * Deterministic for a seed: the server sends the seed and options, and every browser builds the same level.
 */
export function generate(seed, opts = {}) {
  const def = mapOf(opts.level) || mapOf('level0'); // (an id nobody knows: the Lobby's layout, as it always was)
  const lay = def.layout;
  if (lay.dims) opts = { ...opts, ...lay.dims(seed, opts) }; // (a map that picks its own size: the Glitch's)
  const map = lay.build ? generateBuilt(seed, opts, lay) : generateLayout(seed, opts, lay);
  map.objs = placeObjects(map, def, opts); // (the things lying about: engine/objects.js)
  return map;
}

/**
 * A map that lays out its own shape (layout.build: Level 0's loops and halls, or long corridors, rooms off them, big
 * halls, …) on the cell/edge grid: every wall starts up, build(map, X) opens what it wants (it must leave every cell
 * reachable: allReached), fills in the light, tint and damp, and returns the rooms the hiders may start in (or
 * nothing: any room that isn't a hall, 2 × 2 or more). X: { rnd, ri, ns, dk, opts, seed }. Then the same as every
 * map: the zones, where everyone starts, the way on, the breakers, the vault, and what's solid.
 */
function generateBuilt(seed, opts, lay) {
  const map = newMap(seed, opts);
  if (lay.ceil) map.ceil = lay.ceil;
  const rnd = rng(lay.plainSeed ? seed * 2654435761 : saltedSeed(seed, map.level));
  const ri = (a, b) => a + Math.floor(rnd() * (b - a + 1));
  const dk = { normal: 0, dim: 0.09, dark: 0.2 }[opts.darkness] || 0;
  const X = { rnd, ri, ns: seed % 9973, dk, opts, seed };
  const starts = lay.build(map, X);
  markZones(map);
  placeObjectives(map, rnd, opts, starts && starts.length ? starts : map.rooms.filter((rm) => !rm.hall && rm.w >= 2 && rm.h >= 2), lay);
  buildRects(map);
  return map;
}

/** A map's own stream of random numbers (the seed, salted by its id). */
function saltedSeed(seed, level) {
  let salt = 0;
  for (const ch of level) salt = Math.imul(salt ^ ch.charCodeAt(0), 0x01000193) >>> 0;
  return ((seed * 2654435761) >>> 0) ^ salt;
}

/** Which cells are in a hall, in a room, or neither. */
export function markZones(map) {
  map.zone.fill(0);
  for (const pass of [false, true]) {
    for (const rm of map.rooms) {
      if (Boolean(rm.hall) !== pass) continue;
      for (let r = rm.r0; r < rm.r0 + rm.h; r++) for (let c = rm.c0; c < rm.c0 + rm.w; c++) map.zone[r * map.cols + c] = rm.hall ? 2 : 1;
    }
  }
}

/**
 * Where the hiders start (a room, lit; or the elevator they came up in), the way on (a door in the outer wall a long
 * way from them; the elevator; or none: floors.js), where he starts (far from both), and the breakers (spread out, on
 * plain walls). Then the nuke vault, if there's one, and Lights Out, if it's that kind of round.
 */
function placeObjectives(map, rnd, opts, startRooms, lay = {}) {
  const { cols, rows } = map;
  if (lay.liftOk) Object.defineProperty(map, 'okLift', { value: lay.liftOk, configurable: true }); // (where its elevator may go: not sent, not copied)
  if (lay.vaultOk) Object.defineProperty(map, 'okVault', { value: lay.vaultOk, configurable: true });
  if (lay.breakerOk) Object.defineProperty(map, 'okBreaker', { value: lay.breakerOk, configurable: true }); // (the vault's switches go where breakers may)
  map.lift = null;
  map.exit = null;
  // (arriving: they start in the elevator; stuck: in it too, and once it's fixed it's the way on)
  const car = (opts.lift === 'arrive' || opts.lift === 'stuck') && placeLift(map, rnd, opts.lift) ? map.lift : null;
  const startRoom = car ? { c0: car.c, r0: car.r, w: 1, h: 1, lift: true }
    : startRooms.length ? startRooms[Math.floor(rnd() * startRooms.length)] : { c0: 0, r0: 0, w: 1, h: 1 };
  const sc = startRoom.c0 + Math.floor(startRoom.w / 2); const sr = startRoom.r0 + Math.floor(startRoom.h / 2);
  map.hiderSpawn = { c: sc, r: sr, x: center(sc), z: center(sr), room: startRoom, ...(car ? { lift: true } : {}) };
  // the start room is lit (you get a moment to see where you are)
  for (let r = startRoom.r0; r < startRoom.r0 + startRoom.h; r++) {
    for (let c = startRoom.c0; c < startRoom.c0 + startRoom.w; c++) { map.light[r * cols + c] = 0.95; map.flick[r * cols + c] = 0; }
  }
  const fromStart = distances(map, sc, sr);
  map.distFromStart = fromStart;
  let maxD = 1;
  for (let i = 0; i < fromStart.length; i++) maxD = Math.max(maxD, fromStart[i]);

  // the way on: the elevator (a long way from where you start), or a door in the outer wall (the same)
  let ex = null;
  if (opts.lift === 'leave' && placeLift(map, rnd, 'leave', fromStart, maxD)) ex = map.exit;
  else if (opts.lift === 'stuck') ex = map.exit; // (the cell in front of the car they're in)
  else if (!opts.lift) {
    const edgeCells = [];
    for (let c = 0; c < cols; c++) { edgeCells.push([c, 0, 0]); edgeCells.push([c, rows - 1, 2]); }
    for (let r = 0; r < rows; r++) { edgeCells.push([0, r, 3]); edgeCells.push([cols - 1, r, 1]); }
    // (a map can say where its way out may be: layout.exitOk(map, c, r, side); if nowhere it says will do, anywhere)
    const okE = lay.exitOk ? edgeCells.filter(([c, r, d]) => lay.exitOk(map, c, r, d)) : [];
    const scored = (okE.length ? okE : edgeCells).map(([c, r, d]) => {
      const ds = fromStart[r * cols + c] / maxD;
      return { c, r, d, s: -Math.abs(ds - 0.85) + rnd() * 0.2 };
    }).sort((a, b) => b.s - a.s);
    const e = scored[0];
    const [ox, oz] = DIRS[e.d];
    ex = map.exit = {
      c: e.c, r: e.r, side: e.d,
      // the middle of the doorway, on the outer wall line
      x: center(e.c) + ox * CELL / 2, z: center(e.r) + oz * CELL / 2,
      yaw: [0, -Math.PI / 2, Math.PI, Math.PI / 2][e.d], // which way you face walking out through it
      out: [ox, oz],
    };
  }
  const L = map.lift;
  const inCarCell = (i) => Boolean(L) && (i === L.r * cols + L.c || i === L.fr * cols + L.fc);
  // he starts somewhere far from both: a third corner of the level (never in the elevator, or right outside it)
  const fromExit = ex ? distances(map, ex.c, ex.r) : null;
  let vs = 0; let vsBest = -Infinity;
  for (let i = 0; i < fromStart.length; i++) {
    // (arriving in the elevator: as far from it as the crow flies, too: a wall away isn't far)
    const crow = car ? Math.hypot((i % cols) - car.c, Math.floor(i / cols) - car.r) * 1.3 : Infinity;
    const s = (fromExit ? Math.min(fromStart[i], fromExit[i] * 1.2, opts.lift === 'stuck' ? crow : Infinity) : Math.min(fromStart[i], crow)) + rnd() * 2;
    if (s > vsBest && !inCarCell(i)) { vsBest = s; vs = i; }
  }
  map.veritySpawn = { c: vs % cols, r: Math.floor(vs / cols), x: center(vs % cols), z: center(Math.floor(vs / cols)) };
  // the exit corridor is lit, and so is the cell in front of it
  if (ex) map.light[ex.r * cols + ex.c] = Math.max(map.light[ex.r * cols + ex.c], 0.7);

  // breakers: spread out (farthest-point sampling), each on a wall of its cell, away from the start and the exit
  const count = clamp(opts.breakers ?? 3, 0, 8);
  const vsp = map.veritySpawn;
  const ok = (c, r) => fromStart[r * cols + c] >= 4 && (!ex || Math.abs(c - ex.c) + Math.abs(r - ex.r) >= 3)
    && Math.abs(c - vsp.c) + Math.abs(r - vsp.r) >= 3 && plainWalls(map, c, r).length > 0 && !inCarCell(r * cols + c)
    && (!lay.breakerOk || lay.breakerOk(map, c, r)); // (a map can say where they may go: in its rooms, say)
  const picked = [];
  const cands = [];
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) if (ok(c, r)) cands.push([c, r]);
  for (let k = 0; k < count && cands.length; k++) {
    let best = null; let bs = -Infinity;
    for (const [c, r] of cands) {
      let dmin = Infinity;
      for (const p of picked) dmin = Math.min(dmin, Math.abs(p.c - c) + Math.abs(p.r - r));
      if (ex) dmin = Math.min(dmin, Math.abs(ex.c - c) + Math.abs(ex.r - r) + 2);
      let s = (picked.length ? dmin : fromStart[r * cols + c]) + rnd() * 2.5;
      if (lay.pieceOf && picked.some((p) => lay.pieceOf(map, p.c, p.r) === lay.pieceOf(map, c, r))) s -= 1000; // (the Glitch: each in a piece of its own, while there are pieces left)
      if (s > bs) { bs = s; best = [c, r]; }
    }
    const [c, r] = best;
    picked.push({ id: `b${k}`, ...breakerSpot(map, c, r, rnd) });
    const at = cands.findIndex(([a, b]) => a === c && b === r);
    cands.splice(at, 1);
  }
  map.breakers = picked;
  for (const b of picked) { const i = b.r * cols + b.c; map.light[i] = Math.max(map.light[i], 0.3); }
  // the nuke vault (if there is one), and the switches that open it
  map.vault = null;
  if ((opts.vault | 0) > 0) placeVault(map, rnd, clamp(opts.vault | 0, 1, 12), fromStart);
  if (map.vault) map.distFromStart = distances(map, sc, sr); // (it's shut: nobody gets in, nothing gets put in there)
  // Lights Out (the Event): every panel dead; the breakers and the exit glow, and there's a little light where you start
  if (opts.darkness === 'pitch') {
    for (let i = 0; i < map.light.length; i++) { map.light[i] = 0.02; map.flick[i] = 0; }
    for (let r = startRoom.r0; r < startRoom.r0 + startRoom.h; r++) for (let c = startRoom.c0; c < startRoom.c0 + startRoom.w; c++) map.light[r * cols + c] = 0.12;
    for (const b of picked) map.light[b.r * cols + b.c] = 0.3;
    if (ex) map.light[ex.r * cols + ex.c] = 0.45;
  }
  // the elevator's car is lit the same on every floor (so the ride looks the same before and after), and its doors are
  // shut (the breakers open them; or it opens once it's arrived)
  if (L) { map.light[L.r * cols + L.c] = opts.darkness === 'pitch' ? CAR.pitch : L.mode === 'stuck' ? CAR.stuck : CAR.light; sealLift(map); }
}

/**
 * Where a breaker goes in a cell: on one of its plain walls (picked with rnd), a little along it. null: no plain wall.
 * (The Closing Dark moves breakers inward with it: server events.js breakerInside.)
 */
export function breakerSpot(map, c, r, rnd = Math.random) {
  const w = plainWalls(map, c, r);
  if (!w.length) return null;
  const d = w[Math.floor(rnd() * w.length)];
  const [dx, dz] = DIRS[d];
  const along = (rnd() - 0.5) * 0.9;
  const off = CELL / 2 - WALL_T / 2 - 0.1;
  return {
    c, r, side: d,
    x: center(c) + dx * off + (dx === 0 ? along : 0), z: center(r) + dz * off + (dz === 0 ? along : 0), y: 1.35,
    yaw: [Math.PI, Math.PI / 2, 0, -Math.PI / 2][d], // the panel faces into the cell
  };
}

/**
 * The elevator car (a floor of a three-floor run): a cell, a dead end, its doors toward `side`. mode 'leave': it's
 * the way on, a long way from where they start (fromStart, maxD: as far as the exit would be), and map.exit is the
 * cell in front of it (out through the doorway is into the car); 'arrive': they start in it; 'stuck': they start in it,
 * and it's the way on too (once they've fixed it: floor 2), so map.exit is the cell in front of it. No dead end to use: one's
 * made, walling up the sides of a corridor cell but one (if everything else is still joined up after). Its doors stay
 * open while the rest of the level's laid out (so it counts as reached), then shut (sealLift). Returns false if
 * there's nowhere at all.
 */
function placeLift(map, rnd, mode, fromStart = null, maxD = 1) {
  const { cols, rows } = map;
  const start = mode === 'leave' && map.hiderSpawn ? map.hiderSpawn.room : null;
  const inStart = (c, r) => Boolean(start) && c >= start.c0 && c < start.c0 + start.w && r >= start.r0 && r < start.r0 + start.h;
  const P = (vc, vr) => map.pillar[vr * (cols + 1) + vc] === 1;
  // (loose: any cell, not just corridors: the last resort, for a map with hardly any corridors; and its own say: liftOk)
  const usable = (c, r, loose = false) => {
    const i = r * cols + c;
    return (loose || map.zone[i] === 0) && !inStart(c, r) && !(fromStart && !(fromStart[i] >= 4)) && !P(c, r) && !P(c + 1, r) && !P(c, r + 1) && !P(c + 1, r + 1)
      && [0, 1, 2, 3].every((d) => !wallAt(map, c, r, d) || edgeKind(map, c, r, d) === KIND.wall) && (!map.okLift || map.okLift(map, c, r));
  };
  const opens = (c, r) => [0, 1, 2, 3].filter((d) => !wallAt(map, c, r, d) && inside(map, c + DIRS[d][0], r + DIRS[d][1]));
  const onEdge = (c, r) => c === 0 || r === 0 || c === cols - 1 || r === rows - 1;
  const score = (c, r) => (mode === 'leave' ? -Math.abs(fromStart[r * cols + c] / maxD - 0.85) * 3 : 0) + (onEdge(c, r) ? 0.5 : 0) + rnd() * 0.6;
  let best = null; let bs = -Infinity;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (!usable(c, r)) continue;
      const o = opens(c, r);
      if (o.length !== 1 || wallsOf(map, c, r).length !== 3) continue;
      const s = score(c, r);
      if (s > bs) { bs = s; best = { c, r, side: o[0] }; }
    }
  }
  if (!best) {
    const cands = [];
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) if (usable(c, r) && opens(c, r).length >= 2) cands.push({ c, r, s: score(c, r) - opens(c, r).length * 0.4 });
    cands.sort((a, b) => b.s - a.s);
    for (const k of cands.slice(0, 30)) {
      const o = opens(k.c, k.r);
      const keep = o[Math.floor(rnd() * o.length)];
      const shut = o.filter((d) => d !== keep);
      for (const d of shut) setWall(map, k.c, k.r, d, 1, KIND.wall);
      if (allReached(map)) { best = { c: k.c, r: k.r, side: keep }; break; }
      for (const d of shut) setWall(map, k.c, k.r, d, 0);
    }
  }
  if (!best) {
    // (still nowhere: any cell at all with two or three ways out, walled up but one, if everything's still joined up)
    const cands = [];
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) if (usable(c, r, true) && opens(c, r).length >= 2 && opens(c, r).length <= 3) cands.push({ c, r, s: score(c, r) - opens(c, r).length * 0.4 });
    cands.sort((a, b) => b.s - a.s);
    for (const k of cands.slice(0, 40)) {
      const o = opens(k.c, k.r);
      const keep = o[Math.floor(rnd() * o.length)];
      const shut = o.filter((d) => d !== keep);
      for (const d of shut) setWall(map, k.c, k.r, d, 1, KIND.wall);
      if (allReached(map)) { best = { c: k.c, r: k.r, side: keep }; break; }
      for (const d of shut) setWall(map, k.c, k.r, d, 0);
    }
  }
  if (!best) return false;
  const { c, r, side } = best;
  const [dx, dz] = DIRS[side];
  map.lift = {
    c, r, side, mode, open: true,
    x: center(c) + dx * CELL / 2, z: center(r) + dz * CELL / 2, // the middle of the doorway
    yaw: [0, -Math.PI / 2, Math.PI, Math.PI / 2][side], // which way you face walking out of it
    cx: center(c), cz: center(r), // the middle of the car
    fc: c + dx, fr: r + dz, // the cell in front of its doors
  };
  const i = r * cols + c;
  map.flick[i] = 0; map.lamp[i] = 0; map.damp[i] = 0; map.tint[i] = 0;
  const fi = (r + dz) * cols + c + dx;
  map.light[fi] = Math.max(map.light[fi], 0.7);
  if (mode === 'leave' || mode === 'stuck') {
    // (the way on: out of the cell in front of it, through the doors, is into the car)
    const into = (side + 2) % 4;
    map.exit = { lift: true, c: c + dx, r: r + dz, side: into, x: map.lift.x, z: map.lift.z, yaw: [0, -Math.PI / 2, Math.PI, Math.PI / 2][into], out: DIRS[into].slice() };
  }
  return true;
}

/** The elevator's doors shut (a wall of their own kind: nobody walks, sees or finds a path through them). */
function sealLift(map) {
  const L = map.lift;
  if (!L) return;
  setWall(map, L.c, L.r, L.side, 1, KIND.lift);
  L.open = false;
}

/** Its doors open (the breakers powered it, or it's arrived): the same on the server and in every browser. */
export function openLift(map) {
  const L = map.lift;
  if (!L || L.open) return false;
  L.open = true;
  setWall(map, L.c, L.r, L.side, 0);
  buildRects(map);
  return true;
}

/** ...and shut again (it's leaving). */
export function shutLift(map) {
  const L = map.lift;
  if (!L || !L.open) return false;
  sealLift(map);
  buildRects(map);
  return true;
}

/** Is (x, z) in the elevator car (margin m in from its doorway: a hider's whole body)? */
export function inCar(map, x, z, margin = 0.3) {
  const L = map.lift;
  if (!L) return false;
  const [dx, dz] = DIRS[L.side];
  const a = (x - L.cx) * dx + (z - L.cz) * dz; // toward the doors
  const b = (x - L.cx) * -dz + (z - L.cz) * dx; // across
  const inner = CELL / 2 - WALL_T / 2;
  return a < inner - margin && a > -inner && Math.abs(b) < inner;
}

/**
 * The same spot in another floor's elevator car (the cars are the same; they face different ways): where someone
 * standing at (x, z) looking yaw is once it's arrived. The server moves everyone with it; their browsers too.
 */
export function liftCarry(from, to, x, z, yaw = 0) {
  const d = to.yaw - from.yaw;
  const cs = Math.cos(d); const sn = Math.sin(d);
  const lx = x - from.cx; const lz = z - from.cz;
  return { x: to.cx + lx * cs + lz * sn, z: to.cz + lz * cs - lx * sn, yaw: yaw + d };
}

/** The elevator's doorway, open: its frame either side of the gap (rects [x0, z0, x1, z1]). */
function liftRects(L) {
  const [dx, dz] = DIRS[L.side];
  const px = -dz; const pz = dx; // (along the doorway)
  const hw = WALL_T / 2; const half = CELL / 2; const gap = CAR.gap / 2;
  const box = (pts) => [Math.min(...pts.map((p) => p[0])), Math.min(...pts.map((p) => p[1])), Math.max(...pts.map((p) => p[0])), Math.max(...pts.map((p) => p[1]))];
  const at = (a, b) => [L.x + px * a + dx * b, L.z + pz * a + dz * b];
  return [box([at(-half - hw, -hw), at(-gap, hw)]), box([at(gap, -hw), at(half + hw, hw)])];
}

/**
 * The nuke vault: a dead end, its way in shut by a round steel door (a wall of its own kind: nobody sees, walks or finds
 * a path through it), well away from where you start, the exit and the breakers; and n switches (one for each hider)
 * spread out on plain walls like the breakers, but with no cables to them. With every one of them on, someone holding E
 * on the door opens it (openVault), and in there is the button. No dead end to use: one's made (one end of a stretch of corridor walled up,
 * if everything else is still joined up after). Nowhere at all: no vault this time.
 */
function placeVault(map, rnd, n, fromStart) {
  const { cols, rows } = map;
  const ex = map.exit; const vs = map.veritySpawn; const rm = map.hiderSpawn.room; const L = map.lift;
  const busy = new Set([...(ex ? [ex.r * cols + ex.c] : []), vs.r * cols + vs.c, ...map.breakers.map((b) => b.r * cols + b.c), ...(L ? [L.r * cols + L.c, L.fr * cols + L.fc] : [])]);
  const inStart = (c, r) => c >= rm.c0 && c < rm.c0 + rm.w && r >= rm.r0 && r < rm.r0 + rm.h;
  const usable = (c, r, loose = false) => {
    const i = r * cols + c;
    return !busy.has(i) && !inStart(c, r) && (loose || map.zone[i] === 0) && fromStart[i] >= 4
      && [0, 1, 2, 3].every((d) => !wallAt(map, c, r, d) || edgeKind(map, c, r, d) === KIND.wall) && (!map.okVault || map.okVault(map, c, r));
  };
  const opens = (c, r) => [0, 1, 2, 3].filter((d) => !wallAt(map, c, r, d));
  const score = (c, r) => fromStart[r * cols + c] * 0.6 + (ex ? Math.min(10, Math.abs(c - ex.c) + Math.abs(r - ex.r)) * 0.5 : 5)
    + Math.min(8, ...map.breakers.map((b) => Math.abs(b.c - c) + Math.abs(b.r - r))) * 0.3 + rnd() * 3;
  let best = null; let bs = -Infinity;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (!usable(c, r)) continue;
      const o = opens(c, r);
      if (o.length !== 1 || !inside(map, c + DIRS[o[0]][0], r + DIRS[o[0]][1])) continue;
      const s = score(c, r);
      if (s > bs) { bs = s; best = { c, r, side: o[0] }; }
    }
  }
  if (!best) {
    const cands = [];
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) if (usable(c, r) && opens(c, r).length === 2) cands.push({ c, r, s: score(c, r) });
    cands.sort((a, b) => b.s - a.s);
    for (const k of cands.slice(0, 12)) {
      const o = opens(k.c, k.r);
      const shut = o[Math.floor(rnd() * 2)];
      setWall(map, k.c, k.r, shut, 1, KIND.wall);
      const side = o.find((d) => d !== shut);
      if (allReached(map) && inside(map, k.c + DIRS[side][0], k.r + DIRS[side][1])) { best = { c: k.c, r: k.r, side }; break; }
      setWall(map, k.c, k.r, shut, 0);
    }
  }
  if (!best) {
    // (a map with hardly any corridors: any cell with two or three ways out, walled up but one, if it's all still joined up)
    const cands = [];
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) if (usable(c, r, true) && opens(c, r).length >= 2 && opens(c, r).length <= 3) cands.push({ c, r, s: score(c, r) });
    cands.sort((a, b) => b.s - a.s);
    for (const k of cands.slice(0, 30)) {
      const o = opens(k.c, k.r);
      const side = o[Math.floor(rnd() * o.length)];
      const shut = o.filter((d) => d !== side);
      for (const d of shut) setWall(map, k.c, k.r, d, 1, KIND.wall);
      if (allReached(map) && inside(map, k.c + DIRS[side][0], k.r + DIRS[side][1])) { best = { c: k.c, r: k.r, side }; break; }
      for (const d of shut) setWall(map, k.c, k.r, d, 0);
    }
  }
  if (!best) return;
  const { c, r, side } = best;
  const [dx, dz] = DIRS[side];
  setWall(map, c, r, side, 1, KIND.vault);
  // the switches: spread out (farthest-point sampling) from each other, the breakers, the vault and the exit
  const taken = new Set([...busy, r * cols + c, (r + dz) * cols + (c + dx)]);
  const cands = [];
  for (let rr = 0; rr < rows; rr++) {
    for (let cc = 0; cc < cols; cc++) {
      const i = rr * cols + cc;
      if (!taken.has(i) && fromStart[i] >= 3 && !inStart(cc, rr) && plainWalls(map, cc, rr).length && (!map.okBreaker || map.okBreaker(map, cc, rr))) cands.push([cc, rr]);
    }
  }
  const others = [...map.breakers.map((b) => [b.c, b.r]), [c, r], ...(ex ? [[ex.c, ex.r]] : []), ...(L ? [[L.c, L.r]] : [])];
  const switches = [];
  for (let k = 0; k < n && cands.length; k++) {
    let at = 0; let as = -Infinity;
    cands.forEach(([cc, rr], j) => {
      let dmin = Infinity;
      for (const [oc, or] of others) dmin = Math.min(dmin, Math.abs(oc - cc) + Math.abs(or - rr));
      const s = Math.min(dmin, 9) + rnd() * 2.5;
      if (s > as) { as = s; at = j; }
    });
    const [cc, rr] = cands.splice(at, 1)[0];
    const w = plainWalls(map, cc, rr);
    const d = w[Math.floor(rnd() * w.length)];
    const [ddx, ddz] = DIRS[d];
    const along = (rnd() - 0.5) * 0.9;
    const off = CELL / 2 - WALL_T / 2 - 0.1;
    switches.push({
      id: `n${k}`, c: cc, r: rr, side: d,
      x: center(cc) + ddx * off + (ddx === 0 ? along : 0), z: center(rr) + ddz * off + (ddz === 0 ? along : 0), y: 1.3,
      yaw: [Math.PI, Math.PI / 2, 0, -Math.PI / 2][d], // (facing into the cell, like a breaker)
    });
    others.push([cc, rr]);
  }
  map.vault = {
    c, r, side, // the vault's cell, and its way in (toward side)
    x: center(c) + dx * CELL / 2, z: center(r) + dz * CELL / 2, // the middle of the doorway
    yaw: [0, -Math.PI / 2, Math.PI, Math.PI / 2][side], // which way you face walking out of it
    bx: center(c) - dx * 0.3, bz: center(r) - dz * 0.3, // the button
    open: false,
    switches,
  };
  map.light[r * cols + c] = 0.05; map.flick[r * cols + c] = 0; // (dark in there: it has its own red light)
}

// ------------------------------------------------------- the other levels
// Each map's own layout lives in its file (maps/<id>.js, registered in maps/index.js): either the braided-maze recipe
// below (generateLayout) or a shape of its own (layout.build). The recipe: every map starts as a maze (every cell
// reachable), braided less than Level 0, so there are more corners and more dead ends; long straight runs are broken
// up (maxRun: no more than that many cells in a straight line), so nobody sees far; and each has its own rooms and
// its own light:
//   braid  the share of dead ends opened into a neighbour; holes: extra openings (per edge)
//   stubs  free-standing wall stubs (per cell)
//   rooms(map, X)  carve and furnish the rooms; light(map, X)  every cell's light, flicker, lamp colour
//   dampAt / tintAt  puddles and wall colours
//   ceil  a higher roof; shelfHalls / keepHalls: how limitRuns treats its halls
// The helpers a map file may use (carveRoom, bigHall, racks, …) are exported from here.

/** The warehouse's high roof (and its racks' and crates' heights: props.js). */
export const WAREHOUSE = { ceil: 5.5, rack: 4.6, crate: [2.1, 3.4] };

/**
 * A hall of pallet racking (the warehouse): back-to-back racks along its long side, an aisle clear at each end, one way
 * through each row (two on a long one; never the same place as the row before), a row on every line (aisles a cell
 * wide) or every other (rm.wide: two cells, room for a forklift).
 */
export function warehouseRacks(map, rm, rnd) {
  const { c0, r0, w, h } = rm;
  const alongX = w > h ? true : w < h ? false : rnd() < 0.5;
  const L = alongX ? w : h; const N = alongX ? h : w;
  const k0 = 1; const k1 = L - 2;
  if (k1 - k0 < 1) return;
  rm.alongX = alongX;
  let last = [];
  for (let line = 1; line < N; line++) {
    if (rm.wide && line % 2 === 0) continue;
    const gaps = [];
    const n = k1 - k0 >= 5 ? 2 : 1;
    for (let t = 0; t < 8 && gaps.length < n; t++) {
      const g = k0 + Math.floor(rnd() * (k1 - k0 + 1));
      if (!gaps.includes(g) && !last.includes(g) && !gaps.some((x) => Math.abs(x - g) < 2)) gaps.push(g);
    }
    if (!gaps.length) gaps.push(k0 + Math.floor((k1 - k0) / 2));
    last = gaps;
    for (let k = k0; k <= k1; k++) {
      if (gaps.includes(k)) continue;
      if (alongX) setWall(map, c0 + k, r0 + line, 0, 1, KIND.shelf); else setWall(map, c0 + line, r0 + k, 3, 1, KIND.shelf);
    }
  }
}

/**
 * The warehouse's dispatch floor: a steel column on every other inside corner, and stacks of big crates standing about
 * (an edge each, never one that'd cut anywhere off, never against a column).
 */
export function dispatchFloor(map, rm, X) {
  const { cols } = map; const { rnd, ri } = X;
  const { c0, r0, w, h } = rm;
  const P = (vc, vr) => map.pillar[vr * (cols + 1) + vc] === 1;
  for (let r = r0 + 1; r < r0 + h; r++) for (let c = c0 + 1; c < c0 + w; c++) if ((c - c0) % 2 === 0 && (r - r0) % 2 === 0) map.pillar[r * (cols + 1) + c] = 1;
  const want = Math.max(2, Math.round((w * h) / 5));
  let n = 0;
  for (let t = 0; t < want * 4 && n < want; t++) {
    const c = ri(c0, c0 + w - 1); const r = ri(r0, r0 + h - 1); const d = rnd() < 0.5 ? 1 : 2;
    if ((d === 1 && c >= c0 + w - 1) || (d === 2 && r >= r0 + h - 1) || wallAt(map, c, r, d)) continue;
    const ends = d === 1 ? [[c + 1, r], [c + 1, r + 1]] : [[c, r + 1], [c + 1, r + 1]];
    if (ends.some(([vc, vr]) => P(vc, vr))) continue;
    setWall(map, c, r, d, 1, KIND.crate);
    if (!allReached(map)) { setWall(map, c, r, d, 0); continue; }
    n++;
  }
}

/**
 * One big room (two on a large level): Level 2's boiler room, Level 3's generator hall. Machines stand on every other
 * inside corner (pillars: solid, waist to ceiling), so there's some way to see across it, never a clear one.
 */
export function bigHall(map, X, kind) {
  const { cols, rows } = map; const { ri } = X;
  const n = cols * rows > 400 ? 2 : 1;
  for (let k = 0; k < n; k++) {
    const w = ri(4, 5); const h = ri(4, 5);
    const c0 = ri(0, cols - w); const r0 = ri(0, rows - h);
    carveRoom(map, c0, r0, w, h);
    map.rooms.push({ c0, r0, w, h, hall: true, kind });
    for (let r = r0 + 1; r < r0 + h; r++) for (let c = c0 + 1; c < c0 + w; c++) if ((c - c0) % 2 === 1 && (r - r0) % 2 === 1) map.pillar[r * (cols + 1) + c] = 1;
  }
}

/**
 * The vents in the ceiling (where he goes when they put him down, and drops back out of): a grate in place of the
 * cell's light, about one cell in `every`², never two closer than `every` cells, never over the vault, the elevator's
 * car or the cell in front of it, or anywhere he wouldn't fit. The seed picks them, so the server and every browser
 * agree; worked out once a map (map.vents: [{ c, r, x, z }]). size: the grate (m); drop: how long his fall takes (ms);
 * eye: how far over the grate his eye is, looking down through it.
 */
export const VENT = { every: 3, size: 1.2, drop: 550, eye: 0.24 };
export function vents(map) {
  if (map.vents) return map.vents;
  const L = map.lift; const V = map.vault;
  const cells = [];
  eachCell(map, (c, r) => {
    if ((V && V.c === c && V.r === r) || (L && ((L.c === c && L.r === r) || (L.fc === c && L.fr === r)))) return;
    if (blocked(map, center(c), center(r), VERITY_R + 0.1)) return;
    cells.push([hash2(c, r, map.seed ^ 0x5e17), c, r]);
  });
  cells.sort((a, b) => a[0] - b[0]);
  const out = [];
  for (const [, c, r] of cells) if (out.every((o) => Math.max(Math.abs(o.c - c), Math.abs(o.r - r)) >= VENT.every)) out.push({ c, r, x: center(c), z: center(r) });
  map.vents = out;
  return out;
}

export function eachCell(map, fn) {
  for (let r = 0; r < map.rows; r++) for (let c = 0; c < map.cols; c++) fn(c, r, r * map.cols + c);
}

/**
 * A warehouse floor: rows of double-sided racks along its long side, a clear aisle at each end, one gap through each
 * row somewhere along it (never the same place twice running), and a concrete pillar at the ends of every other row.
 */
export function racks(map, rm, rnd) {
  const { cols } = map;
  const { c0, r0, w, h } = rm;
  const alongX = w > h ? true : w < h ? false : rnd() < 0.5;
  const L = alongX ? w : h; const N = alongX ? h : w;
  const k0 = 1; const k1 = L - 2;
  if (k1 < k0) return;
  let lastGap = -1;
  for (let line = 1; line < N; line++) {
    if (N >= 6 && line === Math.floor(N / 2) && rnd() < 0.4) continue; // (a wider cross aisle in the middle)
    let gap = -1;
    if (k1 - k0 >= 2) { do gap = k0 + 1 + Math.floor(rnd() * (k1 - k0 - 1)); while (gap === lastGap && k1 - k0 > 2); }
    lastGap = gap;
    for (let k = k0; k <= k1; k++) {
      if (k === gap) continue;
      if (alongX) setWall(map, c0 + k, r0 + line, 0, 1, KIND.shelf); else setWall(map, c0 + line, r0 + k, 3, 1, KIND.shelf);
    }
    if (line % 2 === 1) {
      const ends = alongX ? [[c0 + k0, r0 + line], [c0 + k1 + 1, r0 + line]] : [[c0 + line, r0 + k0], [c0 + line, r0 + k1 + 1]];
      for (const [vc, vr] of ends) map.pillar[vr * (cols + 1) + vc] = 1;
    }
  }
}

/** Open walls until every cell can be reached again (from (0, 0)). */
export function connectAll(map, rnd) {
  const { cols, rows } = map;
  for (let guard = 0; guard < cols * rows; guard++) {
    const d = distances(map, 0, 0);
    const cands = [];
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        if (d[r * cols + c] >= 0 || (map.deep && map.deep[r * cols + c])) continue; // (deep water's never joined up: deepAt)
        for (let k = 0; k < 4; k++) {
          const nc = c + DIRS[k][0]; const nr = r + DIRS[k][1];
          if (inside(map, nc, nr) && d[nr * cols + nc] >= 0) cands.push([c, r, k]);
        }
      }
    }
    if (!cands.length) return;
    const [c, r, k] = cands[Math.floor(rnd() * cands.length)];
    setWall(map, c, r, k, 0);
  }
}

/**
 * Nobody sees far: any straight run of open cells longer than maxRun (along a row or a column) gets a wall across it
 * somewhere near the middle. Where that would cut something off (the only way through), the corridor jogs round
 * the wall instead, through the cells beside it. skip(i): cells that don't count (a ballroom's open). kindAt(c, r):
 * what a new wall is made of.
 */
export function limitRuns(map, maxRun, rnd, skip, kindAt) {
  const { cols, rows } = map;
  let changed = false;
  const tryClose = (cells, dir) => {
    // cells: [[c, r], …] in a line; close the edge after one of them (dir: 1 east, 2 south)
    const len = cells.length;
    if (len <= maxRun) return;
    const mid = len / 2;
    // (nearest the middle first, give or take: the jitter's drawn before sorting, so every browser sorts the same)
    const order = [];
    for (let k = 1; k < len; k++) order.push({ k, s: Math.abs(k - mid) + rnd() * 1.5 });
    order.sort((a, b) => a.s - b.s);
    const sides = dir === 1 ? [0, 2] : [1, 3];
    if (rnd() < 0.5) sides.reverse();
    for (const { k } of order) {
      if (k < 2 || len - k < 2) continue; // (no one-cell nubs)
      const [c, r] = cells[k - 1]; const [c2, r2] = cells[k];
      setWall(map, c, r, dir, 1, kindAt(c, r));
      if (allReached(map)) { changed = true; tryClose(cells.slice(0, k), dir); tryClose(cells.slice(k), dir); return; }
      // the only way through: jog round (open a way through the two cells beside it, which keeps everything joined)
      for (const sd of sides) {
        const ac = c + DIRS[sd][0]; const ar = r + DIRS[sd][1]; const bc = c2 + DIRS[sd][0]; const br = r2 + DIRS[sd][1];
        if (!inside(map, ac, ar) || !inside(map, bc, br) || skip(ar * cols + ac) || skip(br * cols + bc)) continue;
        setWall(map, c, r, sd, 0); setWall(map, ac, ar, dir, 0); setWall(map, c2, r2, sd, 0);
        changed = true;
        tryClose(cells.slice(0, k), dir); tryClose(cells.slice(k), dir);
        return;
      }
      setWall(map, c, r, dir, 0);
    }
  };
  // (a jog can make a new run beside it: go over it again until nothing changes)
  for (let pass = 0; pass < 4; pass++) {
    changed = false;
    for (const alongX of [true, false]) {
      const lines = alongX ? rows : cols; const len = alongX ? cols : rows;
      for (let l = 0; l < lines; l++) {
        let run = [];
        for (let k = 0; k < len; k++) {
          const c = alongX ? k : l; const r = alongX ? l : k;
          if (skip(r * cols + c)) { tryClose(run, alongX ? 1 : 2); run = []; continue; }
          run.push([c, r]);
          const last = k === len - 1 || wallAt(map, c, r, alongX ? 1 : 2);
          if (last) { tryClose(run, alongX ? 1 : 2); run = []; }
        }
      }
    }
    if (!changed) break;
  }
}

function generateLayout(seed, opts, lay) {
  const map = newMap(seed, opts);
  if (lay.ceil) map.ceil = lay.ceil;
  const { cols, rows } = map;
  const rnd = rng(saltedSeed(seed, map.level));
  const ri = (a, b) => a + Math.floor(rnd() * (b - a + 1));
  const area = cols * rows;
  const ns = seed % 9973;
  const dk = { normal: 0, dim: 0.09, dark: 0.2 }[opts.darkness] || 0;
  const X = { rnd, ri, ns, dk };
  // 1. the maze, braided less than Level 0 (more corners, a few more dead ends)
  carveMaze(map, rnd, ri);
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const w = wallsOf(map, c, r);
      if (w.length < 3 || rnd() > lay.braid) continue;
      const can = w.filter((d) => inside(map, c + DIRS[d][0], r + DIRS[d][1]));
      if (can.length) setWall(map, c, r, can[Math.floor(rnd() * can.length)], 0);
    }
  }
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      for (const d of [1, 2]) if (inside(map, c + DIRS[d][0], r + DIRS[d][1]) && wallAt(map, c, r, d) && rnd() < lay.holes) setWall(map, c, r, d, 0);
    }
  }
  // 2. its rooms
  lay.rooms(map, X);
  markZones(map);
  connectAll(map, rnd);
  if (X.later) X.later(); // (what has to wait till everything's joined up: the warehouse's crates)
  // 3. wall stubs standing on their own (kept only if nothing gets cut off; never in a hall)
  const hallKind = (c, r) => (lay.shelfHalls && map.zone[r * cols + c] === 2 ? KIND.shelf : KIND.wall);
  for (let k = 0; k < Math.round(area * lay.stubs); k++) {
    const c = ri(0, cols - 2); const r = ri(0, rows - 2); const d = rnd() < 0.5 ? 1 : 2;
    if (wallAt(map, c, r, d) || map.zone[r * cols + c] === 2) continue;
    setWall(map, c, r, d, 1);
    if (!allReached(map)) setWall(map, c, r, d, 0);
  }
  // 4. no long straight views
  limitRuns(map, lay.maxRun, rnd, (i) => Boolean(lay.keepHalls && map.zone[i] === 2), hallKind);
  // 5. light, wall colours, wet floors
  lay.light(map, X);
  eachCell(map, (c, r, i) => {
    map.tint[i] = lay.tintAt(vnoise(c + 50, r + 50, 5, ns + 3));
    map.damp[i] = lay.dampAt(vnoise(c + 90, r, 3, ns + 11));
  });
  // 6. where everyone starts, the exit, the breakers (the hiders start in a room with no pillar in the middle)
  const starts = map.rooms.filter((rm) => !rm.hall && rm.w >= 2 && rm.h >= 2);
  const clear = starts.filter((rm) => {
    for (let r = rm.r0 + 1; r < rm.r0 + rm.h; r++) for (let c = rm.c0 + 1; c < rm.c0 + rm.w; c++) if (map.pillar[r * (cols + 1) + c]) return false;
    return true;
  });
  placeObjectives(map, rnd, opts, lay.starts ? lay.starts(map) : clear.length ? clear : starts, lay);
  buildRects(map);
  return map;
}

// ------------------------------------------------------------ breaking
/**
 * The walls and pillars within rad of (x, z) that can be blown away (the orbital strike): never the outside wall
 * (the level stays shut), and none in `keep` (keys 'h<i>' / 'v<i>': walls with a breaker on them). Returns
 * { h: [wallH indices], v: [wallV indices], p: [pillar indices] }.
 */
export function wallsNear(map, x, z, rad, keep = null) {
  const { cols, rows } = map;
  const out = { h: [], v: [], p: [] };
  const segDist = (ax, az, bx, bz) => {
    const dx = bx - ax; const dz = bz - az; const l2 = dx * dx + dz * dz;
    const t = l2 > 0 ? clamp(((x - ax) * dx + (z - az) * dz) / l2, 0, 1) : 0;
    return Math.hypot(x - (ax + dx * t), z - (az + dz * t));
  };
  const c0 = clamp(Math.floor((x - rad) / CELL) - 1, 0, cols); const c1 = clamp(Math.ceil((x + rad) / CELL) + 1, 0, cols);
  const r0 = clamp(Math.floor((z - rad) / CELL) - 1, 0, rows); const r1 = clamp(Math.ceil((z + rad) / CELL) + 1, 0, rows);
  // walls along x (on row lines 1 … rows − 1)
  for (let r = Math.max(1, r0); r <= Math.min(rows - 1, r1); r++) {
    for (let c = c0; c < Math.min(cols, c1); c++) {
      const i = r * cols + c;
      if (map.wallH[i] && !(keep && keep.has(`h${i}`)) && segDist(c * CELL, r * CELL, (c + 1) * CELL, r * CELL) < rad) out.h.push(i);
    }
  }
  // walls along z (on column lines 1 … cols − 1)
  for (let c = Math.max(1, c0); c <= Math.min(cols - 1, c1); c++) {
    for (let r = r0; r < Math.min(rows, r1); r++) {
      const i = r * (cols + 1) + c;
      if (map.wallV[i] && !(keep && keep.has(`v${i}`)) && segDist(c * CELL, r * CELL, c * CELL, (r + 1) * CELL) < rad) out.v.push(i);
    }
  }
  // pillars (inside only)
  for (let r = Math.max(1, r0); r <= Math.min(rows - 1, r1); r++) {
    for (let c = Math.max(1, c0); c <= Math.min(cols - 1, c1); c++) {
      const i = r * (cols + 1) + c;
      if (map.pillar[i] && Math.hypot(c * CELL - x, r * CELL - z) < rad + PILLAR / 2) out.p.push(i);
    }
  }
  return out;
}

/** Take walls and pillars out of the level ({ h, v, p } from wallsNear), and redo what's solid. */
export function breakWalls(map, b) {
  for (const i of b.h || []) if (i >= 0 && i < map.wallH.length) map.wallH[i] = 0;
  for (const i of b.v || []) if (i >= 0 && i < map.wallV.length) map.wallV[i] = 0;
  for (const i of b.p || []) if (i >= 0 && i < map.pillar.length) map.pillar[i] = 0;
  buildRects(map);
}

/**
 * The walls nothing brings down (keys 'h<i>' / 'v<i>', as wallsNear takes them): the ones a breaker or a vault switch
 * is on, and the vault's own four (blowing a way in isn't the way in).
 */
export function keepWalls(map) {
  const out = new Set();
  const add = (c, r, d) => { const e = edgeIndex(map, c, r, d); out.add(`${e.h ? 'h' : 'v'}${e.i}`); };
  for (const b of map.breakers) add(b.c, b.r, b.side);
  const vt = map.vault;
  if (vt) {
    for (const s of vt.switches) add(s.c, s.r, s.side);
    for (let d = 0; d < 4; d++) add(vt.c, vt.r, d);
  }
  // (and the elevator's: its shaft, and its doors)
  const L = map.lift;
  if (L) for (let d = 0; d < 4; d++) add(L.c, L.r, d);
  return out;
}

/** The nuke: its blast takes in this much of the level (its cells), and it kills within this much of the blast's radius. */
export const BLAST = { area: 0.68, kill: 0.2 };

/**
 * How far the nuke reaches from (x, z): blast, the radius that takes in BLAST.area of the level (that share of its cells'
 * middles; further from the middle of the level it has to reach further), and kill, BLAST.kill of that. The same on
 * the server and in every browser.
 */
export function nukeRange(map, x, z) {
  const d = [];
  for (let r = 0; r < map.rows; r++) for (let c = 0; c < map.cols; c++) d.push(Math.hypot(center(c) - x, center(r) - z));
  d.sort((a, b) => a - b);
  const blast = d[clamp(Math.ceil(d.length * BLAST.area) - 1, 0, d.length - 1)] + 0.01;
  return { blast: Math.round(blast * 100) / 100, kill: Math.round(blast * BLAST.kill * 100) / 100 };
}

/** The vault's door: how wide the way through it is, its frame, the door (a disc), and where its hinge is. */
export const VAULT = { gap: 1.3, frame: 0.36, radius: 1.05, mid: 1.08, hinge: 0.95, leaf: 0.3, deep: 2.1 };

/**
 * What's solid about the vault once it's open (rects [x0, z0, x1, z1]): its frame either side of the doorway, and the
 * door swung in against the wall on its hinge side.
 */
function vaultRects(vt) {
  const [dx, dz] = DIRS[vt.side];
  const px = -dz; const pz = dx; // (along the doorway: the hinge is this way)
  const ft = VAULT.frame / 2; const gap = VAULT.gap / 2; const hw = WALL_T / 2; const half = CELL / 2;
  const box = (pts) => [Math.min(...pts.map((p) => p[0])), Math.min(...pts.map((p) => p[1])), Math.max(...pts.map((p) => p[0])), Math.max(...pts.map((p) => p[1]))];
  const at = (a, b) => [vt.x + px * a + dx * b, vt.z + pz * a + dz * b]; // a: along the doorway; b: out of the vault
  const h = VAULT.hinge; const t = VAULT.leaf / 2;
  return [
    box([at(-half - hw, -ft), at(-gap, ft)]),
    box([at(gap, -ft), at(half + hw, ft)]),
    box([at(h - t, -ft), at(h + t, -VAULT.deep)]),
  ];
}

/** The vault's door opens (every switch on, and someone held E on it long enough): the same on the server and in every browser. */
export function openVault(map) {
  const vt = map.vault;
  if (!vt || vt.open) return false;
  vt.open = true;
  setWall(map, vt.c, vt.r, vt.side, 0);
  buildRects(map);
  return true;
}

// ------------------------------------------------------------- collision
/**
 * Solid rectangles [x0, z0, x1, z1, what] for walls (runs of edges of one kind merged), pillars and the doorframe
 * (`what`: RECT), plus a spatial index (rects per cell, with a margin) for quick lookups.
 */
export function buildRects(map) {
  const { cols, rows } = map;
  const hw = WALL_T / 2;
  const rects = [];
  const ex = map.exit && !map.exit.lift ? map.exit : null; // (the elevator isn't a door in the outer wall: its own rects, below)
  const exitEdge = ex ? edgeIndex(map, ex.c, ex.r, ex.side) : null;
  const isExit = (h, i) => exitEdge && exitEdge.h === h && exitEdge.i === i;
  for (let r = 0; r <= rows; r++) {
    let start = -1; let kind = 0;
    for (let c = 0; c <= cols; c++) {
      const i = r * cols + c;
      const on = c < cols && map.wallH[i] === 1 && !isExit(true, i);
      const k = on ? map.kindH[i] : -1;
      if (start >= 0 && k !== kind) { rects.push([start * CELL - hw, r * CELL - hw, c * CELL + hw, r * CELL + hw, kind]); start = -1; }
      if (on && start < 0) { start = c; kind = k; }
    }
  }
  for (let c = 0; c <= cols; c++) {
    let start = -1; let kind = 0;
    for (let r = 0; r <= rows; r++) {
      const i = r * (cols + 1) + c;
      const on = r < rows && map.wallV[i] === 1 && !isExit(false, i);
      const k = on ? map.kindV[i] : -1;
      if (start >= 0 && k !== kind) { rects.push([c * CELL - hw, start * CELL - hw, c * CELL + hw, r * CELL + hw, kind]); start = -1; }
      if (on && start < 0) { start = r; kind = k; }
    }
  }
  const p = PILLAR / 2;
  for (let r = 0; r <= rows; r++) {
    for (let c = 0; c <= cols; c++) if (map.pillar[r * (cols + 1) + c]) rects.push([c * CELL - p, r * CELL - p, c * CELL + p, r * CELL + p, RECT.pillar]);
  }
  // deep water, pits, a fountain (deepAt): the whole cell's solid
  if (map.deep) for (let i = 0; i < cols * rows; i++) if (map.deep[i]) { const c = i % cols; const r = (i - c) / cols; rects.push([c * CELL, r * CELL, (c + 1) * CELL, (r + 1) * CELL, RECT.deep]); }
  // the exit: the outer wall either side of the doorway, and a short lit corridor beyond it
  map.outer = [];
  if (ex) {
    const [ox, oz] = ex.out;
    const half = DOOR_W / 2;
    const L = 3.2; // how far the corridor goes out
    if (ox === 0) {
      const z = ex.z; const c0 = ex.c * CELL; const c1 = (ex.c + 1) * CELL;
      rects.push([c0 - hw, z - hw, ex.x - half, z + hw, RECT.wall], [ex.x + half, z - hw, c1 + hw, z + hw, RECT.wall]);
      const z2 = z + oz * L;
      map.outer.push([ex.x - half - 0.3, Math.min(z, z2), ex.x - half, Math.max(z, z2)], [ex.x + half, Math.min(z, z2), ex.x + half + 0.3, Math.max(z, z2)]);
      map.outer.push([ex.x - half - 0.3, z2 - 0.15, ex.x + half + 0.3, z2 + 0.15]);
      ex.door = [ex.x - half, z - 0.06, ex.x + half, z + 0.06];
    } else {
      const x = ex.x; const r0 = ex.r * CELL; const r1 = (ex.r + 1) * CELL;
      rects.push([x - hw, r0 - hw, x + hw, ex.z - half, RECT.wall], [x - hw, ex.z + half, x + hw, r1 + hw, RECT.wall]);
      const x2 = x + ox * L;
      map.outer.push([Math.min(x, x2), ex.z - half - 0.3, Math.max(x, x2), ex.z - half], [Math.min(x, x2), ex.z + half, Math.max(x, x2), ex.z + half + 0.3]);
      map.outer.push([x2 - 0.15, ex.z - half - 0.3, x2 + 0.15, ex.z + half + 0.3]);
      ex.door = [x - 0.06, ex.z - half, x + 0.06, ex.z + half];
    }
    ex.corridor = L;
  }
  // the vault: shut, all of it is solid (its door's a wall, and nothing's ever put or found in there); open, the frame
  // either side of the round doorway, and the door swung back against the wall inside
  const vt = map.vault;
  if (vt && !vt.open) rects.push([vt.c * CELL + hw, vt.r * CELL + hw, (vt.c + 1) * CELL - hw, (vt.r + 1) * CELL - hw, RECT.vault]);
  else if (vt) for (const rc of vaultRects(vt)) rects.push([...rc, RECT.vault]);
  // the elevator: shut, its doors are a wall of their own (a rect of kind lift, from the walls above); open, the frame
  // either side of its doorway
  if (map.lift && map.lift.open) for (const rc of liftRects(map.lift)) rects.push([...rc, RECT.lift]);
  map.rects = rects.concat(map.outer);
  map.index = Array.from({ length: cols * rows }, () => []);
  const m = 0.75;
  map.rects.forEach((rc, k) => {
    const c0 = clamp(Math.floor((rc[0] - m) / CELL), 0, cols - 1); const c1 = clamp(Math.floor((rc[2] + m) / CELL), 0, cols - 1);
    const r0 = clamp(Math.floor((rc[1] - m) / CELL), 0, rows - 1); const r1 = clamp(Math.floor((rc[3] + m) / CELL), 0, rows - 1);
    for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) map.index[r * cols + c].push(k);
  });
}

function circleRect(x, z, rad, rc) {
  const cx = clamp(x, rc[0], rc[2]); const cz = clamp(z, rc[1], rc[3]);
  return (x - cx) * (x - cx) + (z - cz) * (z - cz) < rad * rad;
}

/** Is a circle of radius rad at (x, z) inside anything solid? extra: more rects (blocks, the locked exit door). */
export function blocked(map, x, z, rad, extra = null) {
  const c = clamp(cellOf(x), 0, map.cols - 1); const r = clamp(cellOf(z), 0, map.rows - 1);
  const outside = x < 0 || z < 0 || x > map.W || z > map.D;
  if (outside) {
    // only the exit corridor is out here (there's nothing outside a floor with an elevator)
    const ex = map.exit;
    if (!ex || ex.lift) return true;
    const half = DOOR_W / 2;
    const along = ex.out[0] === 0 ? Math.abs(x - ex.x) : Math.abs(z - ex.z);
    const out = ex.out[0] === 0 ? (z - ex.z) * ex.out[1] : (x - ex.x) * ex.out[0];
    if (along > half - rad + 0.02 || out > ex.corridor - rad) return true;
  }
  for (const k of map.index[r * map.cols + c]) if (circleRect(x, z, rad, map.rects[k])) return true;
  if (extra) for (const rc of extra) if (circleRect(x, z, rad, rc)) return true;
  return false;
}

/** Move a circle by (dx, dz), sliding along walls. Returns the new [x, z]. */
export function slide(map, x, z, dx, dz, rad, extra = null) {
  const steps = Math.max(1, Math.ceil(Math.hypot(dx, dz) / 0.1));
  for (let i = 0; i < steps; i++) {
    const nx = x + dx / steps;
    if (!blocked(map, nx, z, rad, extra)) x = nx;
    const nz = z + dz / steps;
    if (!blocked(map, x, nz, rad, extra)) z = nz;
  }
  return [x, z];
}

/** His true form's head: this far out in front of his hips, this big (seeker.js stops it at walls). */
export const HEAD_REACH = 1.45;
export const HEAD_R = 0.22;

/**
 * Somewhere a body of radius rad fits, as near (x, z) as there is, that it can get to in a straight line: (x, z) itself
 * if it's clear. Clear means the same test movement uses (blocked, with a little to spare: slide() can't move a circle
 * that starts inside something). yaw: his head (HEAD_REACH out in front) has to be clear too, if there's anywhere
 * within maxR it is; else just the body. Returns [x, z], or null (nowhere within maxR: try a cell centre).
 */
export function clearSpot(map, x, z, rad, extra = null, { yaw = null, maxR = 3, spare = 0.06 } = {}) {
  const r0 = rad + spare;
  const edge = r0 + 0.05;
  const fits = (px, pz) => px > edge && pz > edge && px < map.W - edge && pz < map.D - edge && !blocked(map, px, pz, r0, extra);
  const headOk = (px, pz) => yaw == null || !blocked(map, px - Math.sin(yaw) * HEAD_REACH, pz - Math.cos(yaw) * HEAD_REACH, HEAD_R, extra);
  for (const head of yaw == null ? [false] : [true, false]) {
    for (let r = 0; r <= maxR + 1e-6; r += 0.1) {
      const n = r === 0 ? 1 : Math.max(8, Math.ceil((Math.PI * 2 * r) / 0.1));
      for (let k = 0; k < n; k++) {
        const a = (k / n) * Math.PI * 2;
        const px = x + Math.cos(a) * r; const pz = z + Math.sin(a) * r;
        if (!fits(px, pz) || (head && !headOk(px, pz))) continue;
        if (r === 0 || clearLine(map, [x, z], [px, pz], extra)) return [px, pz];
      }
    }
  }
  return null;
}

// --------------------------------------------------------------- blocks
/** The solid part of a block standing in cell (c, r) (it fills the cell, short of the walls). */
export function blockRect(c, r) {
  const m = WALL_T / 2 + 0.05;
  return [c * CELL + m, r * CELL + m, (c + 1) * CELL - m, (r + 1) * CELL - m];
}
export const BLOCK_H = 2.25;

// ----------------------------------------------------------- sight lines
/** Where a ray (2D) enters a rect, or null. Starting inside counts as 0. */
function rayRect(ox, oz, dx, dz, rc) {
  let t0 = 0; let t1 = Infinity;
  const o = [ox, oz]; const d = [dx, dz];
  for (let i = 0; i < 2; i++) {
    const lo = rc[i]; const hi = rc[i + 2];
    if (Math.abs(d[i]) < 1e-12) { if (o[i] < lo || o[i] > hi) return null; continue; }
    let a = (lo - o[i]) / d[i]; let b = (hi - o[i]) / d[i];
    if (a > b) { const s = a; a = b; b = s; }
    if (a > t0) t0 = a;
    if (b < t1) t1 = b;
    if (t0 > t1) return null;
  }
  return t0;
}

/**
 * How far a ray goes (2D, from (ox, oz) along (dx, dz)) before it hits a wall, a pillar or a block, up to maxT.
 * blocks: a Map of cell id → rect (or null). Walls are thin lines on the edges, stopped at their faces.
 */
export function raycast(map, ox, oz, dx, dz, maxT, blocks = null) {
  const len = Math.hypot(dx, dz);
  if (len < 1e-9) return maxT;
  dx /= len; dz /= len;
  const { cols, rows } = map;
  let c = cellOf(ox); let r = cellOf(oz);
  if (!inside(map, c, r)) return 0;
  const sc = dx > 0 ? 1 : -1; const sr = dz > 0 ? 1 : -1;
  const adx = Math.abs(dx); const adz = Math.abs(dz);
  const tdc = adx > 1e-12 ? CELL / adx : Infinity;
  const tdr = adz > 1e-12 ? CELL / adz : Infinity;
  let tmc = adx > 1e-12 ? (dx > 0 ? (c + 1) * CELL - ox : ox - c * CELL) / adx : Infinity;
  let tmr = adz > 1e-12 ? (dz > 0 ? (r + 1) * CELL - oz : oz - r * CELL) / adz : Infinity;
  let t = 0;
  let best = maxT;
  const hw = WALL_T / 2; const p = PILLAR / 2;
  for (let guard = 0; guard < 600; guard++) {
    const tExit = Math.min(tmc, tmr);
    if (blocks) {
      const b = blocks.get(r * cols + c);
      if (b) { const h = rayRect(ox, oz, dx, dz, b); if (h != null && h < best) best = h; }
    }
    for (let k = 0; k < 4; k++) {
      const vc = c + (k & 1); const vr = r + (k >> 1);
      if (!map.pillar[vr * (cols + 1) + vc]) continue;
      const h = rayRect(ox, oz, dx, dz, [vc * CELL - p, vr * CELL - p, vc * CELL + p, vr * CELL + p]);
      if (h != null && h < best) best = h;
    }
    if (best <= tExit || tExit >= maxT) return Math.min(best, maxT);
    if (tmc < tmr) {
      const ec = c + (sc > 0 ? 1 : 0);
      if (map.wallV[r * (cols + 1) + ec]) return Math.min(best, Math.max(t, tmc - hw / adx));
      c += sc; t = tmc; tmc += tdc;
    } else {
      const er = r + (sr > 0 ? 1 : 0);
      if (map.wallH[er * cols + c]) return Math.min(best, Math.max(t, tmr - hw / adz));
      r += sr; t = tmr; tmr += tdr;
    }
    if (!inside(map, c, r)) return Math.min(best, t);
  }
  return best;
}

/** Can you see from a to b ([x, z] or [x, y, z]; walls are floor to ceiling)? */
export function los(map, a, b, blocks = null) {
  const ax = a[0]; const az = a.length > 2 ? a[2] : a[1];
  const bx = b[0]; const bz = b.length > 2 ? b[2] : b[1];
  const d = Math.hypot(bx - ax, bz - az);
  if (d < 1e-6) return true;
  return raycast(map, ax, az, bx - ax, bz - az, d, blocks) >= d - 0.05;
}

/**
 * Is the straight line from a to b ([x, z]) clear of every wall and pillar, and of the extra rects (blocks, the shut
 * exit door)? A rect a is inside doesn't count. It decides which bits of his body are there: only the ones in plain
 * view of the middle of him. (His body's far longer than the circle he walks in, so on corners his hands, elbows and
 * head go into walls and out the other side: those bits aren't drawn, and bullets go straight through them.)
 */
export function clearLine(map, a, b, extra = null) {
  const dx = b[0] - a[0]; const dz = b[1] - a[1];
  const hits = (rc0) => {
    const rc = seenRect(map, rc0);
    if (a[0] >= rc[0] && a[0] <= rc[2] && a[1] >= rc[1] && a[1] <= rc[3]) return false;
    const t = rayRect(a[0], a[1], dx, dz, rc);
    return t != null && t <= 1;
  };
  const c0 = clamp(cellOf(Math.min(a[0], b[0])), 0, map.cols - 1); const c1 = clamp(cellOf(Math.max(a[0], b[0])), 0, map.cols - 1);
  const r0 = clamp(cellOf(Math.min(a[1], b[1])), 0, map.rows - 1); const r1 = clamp(cellOf(Math.max(a[1], b[1])), 0, map.rows - 1);
  for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) for (const k of map.index[r * map.cols + c]) if (hits(map.rects[k])) return false;
  if (extra) for (const rc of extra) if (hits(rc)) return false;
  return true;
}

const NOWHERE = [-99, -99, -99, -99, RECT.deep];
/** A rect as solid as it looks: itself, or a slim pillar's shaft (there's a gap round a marble column to see through),
 *  or nothing at all (deep water). */
export function seenRect(map, rc) {
  if (rc[4] === RECT.deep) return NOWHERE; // (deep water: you see straight over it)
  const s = rc[4] === RECT.pillar && SLIM[map.level];
  if (!s) return rc;
  const x = (rc[0] + rc[2]) / 2; const z = (rc[1] + rc[3]) / 2;
  return [x - s, z - s, x + s, z + s, rc[4]];
}

/**
 * A 3D ray (a bullet, a laser): distance to the first wall, block, floor or ceiling, up to maxT.
 * dir: unit [x, y, z].
 */
export function raycast3(map, eye, dir, maxT, blocks = null) {
  const h = Math.hypot(dir[0], dir[2]);
  let far = maxT;
  if (dir[1] < -1e-4) far = Math.min(far, -eye[1] / dir[1]);
  if (dir[1] > 1e-4) far = Math.min(far, (ceilOf(map) - eye[1]) / dir[1]);
  if (h < 1e-6) return far;
  const t2 = raycast(map, eye[0], eye[2], dir[0], dir[2], far * h, blocks);
  return Math.min(far, t2 / h);
}

/** How far along a→a+(dx, dz) (0…1) a circle of radius rad first touches a rect, or null if it doesn't. */
function sweepRect(ax, az, dx, dz, rad, rc) {
  let best = null;
  const take = (t) => { if (t != null && (best == null || t < best)) best = t; };
  // the rect fattened by rad: two crossed rects and a circle on each corner
  take(rayRect(ax, az, dx, dz, [rc[0] - rad, rc[1], rc[2] + rad, rc[3]]));
  take(rayRect(ax, az, dx, dz, [rc[0], rc[1] - rad, rc[2], rc[3] + rad]));
  const A = dx * dx + dz * dz;
  for (const cx of [rc[0], rc[2]]) {
    for (const cz of [rc[1], rc[3]]) {
      const fx = ax - cx; const fz = az - cz;
      const B = fx * dx + fz * dz; const C = fx * fx + fz * fz - rad * rad;
      if (C <= 0) { take(0); continue; }
      const disc = B * B - A * C;
      if (disc >= 0 && B < 0) take((-B - Math.sqrt(disc)) / A);
    }
  }
  return best != null && best <= 1 ? best : null;
}

/**
 * Could something radius `rad` walk straight from a to b without catching on a wall, a pillar or a block? Starting
 * up against something is fine as long as the way doesn't lead into it, and the last `rad` of the way doesn't count
 * (b may be up against a wall). Every rect near the way counts, so a wall running alongside it can't slip between
 * sight lines.
 */
export function walkable(map, a, b, rad, blocks = null, extra = null) {
  const dx = b.x - a.x; const dz = b.z - a.z; const d = Math.hypot(dx, dz);
  if (d < 1e-6) return true;
  const upTo = Math.max(0, d - rad) / d;
  const clear = (rc) => {
    const nx = a.x - clamp(a.x, rc[0], rc[2]); const nz = a.z - clamp(a.z, rc[1], rc[3]);
    if (nx * nx + nz * nz < rad * rad) return nx * dx + nz * dz >= 0;
    const t = sweepRect(a.x, a.z, dx, dz, rad, rc);
    return t == null || t >= upTo;
  };
  const c0 = clamp(cellOf(Math.min(a.x, b.x) - rad), 0, map.cols - 1); const c1 = clamp(cellOf(Math.max(a.x, b.x) + rad), 0, map.cols - 1);
  const r0 = clamp(cellOf(Math.min(a.z, b.z) - rad), 0, map.rows - 1); const r1 = clamp(cellOf(Math.max(a.z, b.z) + rad), 0, map.rows - 1);
  const done = new Set();
  for (let r = r0; r <= r1; r++) {
    for (let c = c0; c <= c1; c++) {
      for (const k of map.index[r * map.cols + c]) {
        if (done.has(k)) continue;
        done.add(k);
        if (!clear(map.rects[k])) return false;
      }
      const bl = blocks && blocks.get(r * map.cols + c);
      if (bl && !clear(bl)) return false;
    }
  }
  if (extra) {
    // (more rects: objects in a hider's way; only the ones near the way)
    const x0 = Math.min(a.x, b.x) - rad; const x1 = Math.max(a.x, b.x) + rad; const z0 = Math.min(a.z, b.z) - rad; const z1 = Math.max(a.z, b.z) + rad;
    for (const rc of extra) if (rc[2] > x0 && rc[0] < x1 && rc[3] > z0 && rc[1] < z1 && !clear(rc)) return false;
  }
  return true;
}

// --------------------------------------------------------------- paths
class Heap {
  constructor() { this.a = []; }

  push(n, f) {
    const a = this.a;
    a.push([f, n]);
    let i = a.length - 1;
    while (i > 0) {
      const pi = (i - 1) >> 1;
      if (a[pi][0] <= a[i][0]) break;
      [a[pi], a[i]] = [a[i], a[pi]];
      i = pi;
    }
  }

  pop() {
    const a = this.a;
    const top = a[0];
    const last = a.pop();
    if (a.length) {
      a[0] = last;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1; const rr = l + 1;
        let m = i;
        if (l < a.length && a[l][0] < a[m][0]) m = l;
        if (rr < a.length && a[rr][0] < a[m][0]) m = rr;
        if (m === i) break;
        [a[m], a[i]] = [a[i], a[m]];
        i = m;
      }
    }
    return top[1];
  }

  get size() { return this.a.length; }
}

/**
 * A* over the cells, then pulled straight where it can be walked. from/to: { x, z }.
 * o: { blocks: Map cell → rect (cells with a block), blockCost: extra cost of going through one (Infinity: can't),
 *      rad: who's walking (for straightening), avoid: (cellId) → extra cost, closed: (cellId, dir, goal, start) → true
 *      if that way out of the cell is shut (objects closing it, for a hider), extra: more rects to straighten round (objects),
 *      at: (x, z, cellId) → [x, z] or null (somewhere better to aim for in a cell than its middle: one under an object) }
 * Returns [{ x, z, cell }, …] from the first step to `to` (with the block cells it goes through marked), or null.
 */
export function findPath(map, from, to, o = {}) {
  const { cols } = map;
  const sc = clamp(cellOf(from.x), 0, map.cols - 1); const sr = clamp(cellOf(from.z), 0, map.rows - 1);
  const gc = clamp(cellOf(to.x), 0, map.cols - 1); const gr = clamp(cellOf(to.z), 0, map.rows - 1);
  const start = sr * cols + sc; const goal = gr * cols + gc;
  const blockCost = o.blockCost ?? Infinity;
  const cost = new Map([[start, 0]]);
  const prev = new Map();
  const open = new Heap();
  const hh = (c, r) => Math.abs(c - gc) + Math.abs(r - gr);
  open.push(start, hh(sc, sr));
  let n = 0;
  while (open.size && n++ < 6000) {
    const cur = open.pop();
    if (cur === goal) break;
    const r = Math.floor(cur / cols); const c = cur - r * cols;
    for (const [nc, nr, nd] of neighbours(map, c, r)) {
      const nid = nr * cols + nc;
      if (o.closed && o.closed(cur, nd, goal, start)) continue;
      let step = 1;
      if (o.blocks && o.blocks.get(nid) && nid !== goal) { if (blockCost === Infinity) continue; step += blockCost; }
      if (o.avoid) step += o.avoid(nid);
      const ng = cost.get(cur) + step;
      if (ng < (cost.get(nid) ?? Infinity)) {
        cost.set(nid, ng);
        prev.set(nid, cur);
        open.push(nid, ng + hh(nc, nr));
      }
    }
  }
  if (start !== goal && !prev.has(goal)) return null;
  const cells = [];
  for (let k = goal; k !== undefined; k = prev.get(k)) { cells.push(k); if (k === start) break; }
  cells.reverse();
  const pts = cells.map((id) => {
    const r = Math.floor(id / cols); const c = id - r * cols;
    const p = o.at ? o.at(center(c), center(r), id) : null;
    return { x: p ? p[0] : center(c), z: p ? p[1] : center(r), cell: id, block: Boolean(o.blocks && o.blocks.get(id)) };
  });
  // the goal itself, after the middle of its cell (kept only if the way straight to the goal would catch on a pillar)
  pts.push({ ...pts[pts.length - 1], x: to.x, z: to.z });
  // pull it straight (never past a block: he has to stop and break it)
  const rad = o.rad ?? 0.4;
  const out = [];
  let i = 0;
  let here = { x: from.x, z: from.z };
  while (i < pts.length) {
    let j = pts.length - 1;
    for (; j > i; j--) {
      let okBlock = true;
      for (let k = i; k < j; k++) if (pts[k].block) { okBlock = false; break; }
      if (okBlock && walkable(map, here, pts[j], rad, o.blocks, o.extra)) break;
    }
    out.push(pts[j]);
    here = pts[j];
    i = j + 1;
  }
  return out;
}

/** A random open spot in cell (c, r), clear of pillars by `pad` (and of extra rects: objects). */
export function spotIn(map, c, r, rnd = Math.random, pad = 0.55, extra = null) {
  for (let k = 0; k < 12; k++) {
    const x = c * CELL + pad + rnd() * (CELL - 2 * pad); const z = r * CELL + pad + rnd() * (CELL - 2 * pad);
    if (!blocked(map, x, z, 0.35, extra)) return { x, z };
  }
  return { x: center(c), z: center(r) };
}

/** A short text name for where a cell is ("the north-east"), for alerts. */
export function areaName(map, x, z) {
  const fx = x / map.W; const fz = z / map.D;
  const ns = fz < 0.36 ? 'north' : fz > 0.64 ? 'south' : '';
  const ew = fx < 0.36 ? 'west' : fx > 0.64 ? 'east' : '';
  return ns || ew ? `the ${ns}${ns && ew ? '-' : ''}${ew}` : 'the middle';
}
