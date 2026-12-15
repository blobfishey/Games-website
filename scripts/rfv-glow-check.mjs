import * as M from '../public/games/runfromverity/engine/maze.js';
import { GLOW, glowWalls, glowOrigin, glowShadow, glowSeen } from '../public/games/runfromverity/engine/glow.js';

let fails = 0;
const ok = (name, cond) => { if (!cond) fails++; console.log(`${cond ? 'ok  ' : 'FAIL'} ${name}`); };

const HW = M.WALL_T / 2;
function room(rects) {
  const cols = 6; const rows = 6;
  const map = { cols, rows, level: 'level0', rects, index: [] };
  map.index = Array.from({ length: cols * rows }, () => rects.map((_, i) => i));
  return map;
}
const data = new Float32Array(GLOW.bins * GLOW.lights * 4);
function seen(map, from, to, { extra = null, lows = null, ly = 1.1, y = 0, at = from } = {}) {
  const walls = glowWalls(map, from[0], from[1], extra);
  const o = glowOrigin(walls, from[0], from[1], at[0], at[1]);
  if (!o) return 0;
  glowShadow(data, 0, o[0], o[1], ly, walls, lows);
  return glowSeen(data, 0, o[0], o[1], ly, to[0], y, to[1]);
}

const wall = [5 - HW, 0, 5 + HW, 10, 0];
let map = room([wall]);
ok('his side of a wall is lit', seen(map, [3.5, 5], [4.2, 5]) === 1);
ok('the face of the wall on his side is lit', seen(map, [3.5, 5], [5 - HW - 0.05, 5]) === 1);
let leak = 0;
for (let z = 2; z <= 8; z += 0.05) for (let x = 5 + HW; x <= 8; x += 0.05) leak = Math.max(leak, seen(map, [3.5, 5], [x, z]));
ok('nothing on the floor across a wall', leak === 0);
leak = 0;
for (let z = 2; z <= 8; z += 0.1) leak = Math.max(leak, seen(map, [4.6, 5], [5 + HW + 0.02, z], { y: 1.5 }));
ok('nothing on the far face, right up against it', leak === 0);
leak = 0;
for (let z = 2; z <= 8; z += 0.1) leak = Math.max(leak, seen(map, [3.5, 5], [6, z], { y: M.ceilOf(map) }));
ok('nothing on the ceiling across a wall', leak === 0);

const door = [[5 - HW, 0, 5 + HW, 4.2, 0], [5 - HW, 5.8, 5 + HW, 10, 0]];
map = room(door);
ok('through a doorway', seen(map, [3.5, 5], [6.5, 5]) === 1);
ok('not beside the doorway', seen(map, [3.5, 5], [5.6, 8]) === 0);
ok('the shut door blocks it', seen(map, [3.5, 5], [6.5, 5], { extra: [[5 - 0.06, 4.2, 5 + 0.06, 5.8]] }) === 0);

let last = null; let step = 0;
map = room(door);
for (let z = 5; z <= 8; z += 0.01) { const v = seen(map, [3.5, z], [6.5, 5]); if (last != null) step = Math.max(step, Math.abs(v - last)); last = v; }
ok(`no harsh pop as he moves past an opening (biggest step ${step.toFixed(2)})`, step <= 0.41);

const deeper = room([door[0], [5 - HW, 5.85, 5 + HW, 10, 0]]);
leak = 0;
for (let z = 5.8; z <= 5.9; z += 0.005) for (let x = 5 + HW + 0.01; x <= 5 + HW + 0.1; x += 0.01) for (const fz of [3, 3.8, 4.4, 5]) if (!M.clearLine(deeper, [3.5, fz], [x, z])) leak = Math.max(leak, seen(map, [3.5, fz], [x, z], { y: 1.4 }));
ok(`nothing on the far face more than 5 cm into the shadow of a wall's end (${leak.toFixed(2)})`, leak === 0);

const corner = [[5 - HW, 0, 5 + HW, 4.2, 0], [5 - HW, 4.2 - HW, 10, 4.2 + HW, 0]];
map = room(corner);
let jump = 0; let prev = null; let through = false;
for (let a = 0; a <= Math.PI * 2; a += 0.02) {
  for (const cx of [3.6, 4.2, 4.6]) {
    const walls = glowWalls(map, cx, 4.6);
    const o = glowOrigin(walls, cx, 4.6, cx + Math.cos(a) * 1.45, 4.6 + Math.sin(a) * 1.45);
    for (const rc of walls) if (o[0] > rc[0] && o[0] < rc[2] && o[1] > rc[1] && o[1] < rc[3]) through = true;
  }
}
for (let x = 3; x <= 7; x += 0.02) {
  const o = glowOrigin(glowWalls(map, x, 5.4), x, 5.4, x, 3.95);
  if (prev) jump = Math.max(jump, Math.hypot(o[0] - prev[0], o[1] - prev[1]));
  prev = o;
}
ok(`his light never sits in or past a wall as he turns`, !through);
ok(`and never jumps as he walks past a corner (biggest ${jump.toFixed(3)} m a 2 cm step)`, jump <= 0.05);

map = room([wall]);
leak = 0;
for (const lx of [5 - HW - 0.02, 5 - HW - 0.08, 5 - HW - 0.4]) for (const lz of [0.6, 3, 5, 7, 9.4]) for (let z = 0.6; z <= 9.4; z += 0.1) for (const x of [5 + HW + 0.02, 5.6, 7]) leak = Math.max(leak, seen(map, [lx, lz], [x, z], { y: 0.3 }));
ok(`right up against a long wall, nothing on its far side (${leak.toFixed(2)})`, leak === 0);

let wrong = 0; let tries = 0;
for (let s = 1; s <= 6; s++) {
  const level = M.generate(s * 977, { level: 'level0' });
  for (let k = 0; k < 400; k++) {
    const hash = (n) => { const v = Math.sin(s * 13.13 + k * 7.77 + n * 3.33) * 43758.5453; return v - Math.floor(v); };
    const x = 2 + hash(1) * (level.W - 4); const z = 2 + hash(2) * (level.D - 4);
    if (M.blocked(level, x, z, 0.15)) continue;
    const walls = glowWalls(level, x, z);
    glowShadow(data, 0, x, z, 1.1, walls);
    for (let q = 0; q < 60; q++) {
      const a = hash(100 + q) * Math.PI * 2; const r = 0.3 + hash(200 + q) * 4.5;
      const px = x + Math.cos(a) * r; const pz = z + Math.sin(a) * r;
      const clear = (b) => M.clearLine(level, [x, z], [px + Math.cos(b) * 0.15, pz + Math.sin(b) * 0.15]);
      if (M.blocked(level, px, pz, 0.05) || M.clearLine(level, [x, z], [px, pz]) || [0, 1.57, 3.14, 4.71].some(clear)) continue;
      tries++;
      if (glowSeen(data, 0, x, z, 1.1, px, 0, pz) > 0) wrong++;
    }
  }
}
ok(`real levels: none of ${tries} points well behind walls is lit (${wrong})`, wrong === 0 && tries > 1000);

map = room([wall]);
let w = glowWalls(map, 3.5, 5);
glowShadow(data, 0, 7, 5, 1.1, w);
glowShadow(data, 1, 3.5, 5, 1.1, w);
ok('the second light has its own shadows', glowSeen(data, 1, 3.5, 5, 1.1, 4.2, 0, 5) === 1 && glowSeen(data, 1, 3.5, 5, 1.1, 6, 0, 5) === 0 && glowSeen(data, 0, 7, 5, 1.1, 6, 0, 5) === 1 && glowSeen(data, 0, 7, 5, 1.1, 4.2, 0, 5) === 0);

map = room([wall]);
ok('a block shadows what is behind it', seen(map, [1.5, 5], [4, 5], { extra: [[2.5, 4, 3.5, 6]] }) === 0);
ok('and lights again once it is gone', seen(map, [1.5, 5], [4, 5]) === 1);
ok('inside a wall (noclip): dark', seen(map, [5, 5], [3, 5]) === 0 && seen(map, [5, 5], [7, 5]) === 0);
ok('his head through a wall does not light the other side', seen(map, [4.5, 5], [6, 5], { at: [5.9, 5] }) === 0);
ok('but still lights his own side', seen(map, [4.5, 5], [3.5, 5], { at: [5.9, 5] }) === 1);

const low = [[5, 4.5, 5.6, 5.5, 0.56]];
map = room([]);
ok('a parcel shades the floor behind it', seen(map, [3.5, 5], [6, 5], { ly: 0.55, lows: low }) === 0);
ok('but not the ceiling above it', seen(map, [3.5, 5], [6, 5], { ly: 0.55, lows: low, y: 3 }) === 1);
ok('a sealed barricade shades the ceiling too', seen(map, [3.5, 5], [6, 5], { lows: [[5, 4.5, 5.6, 5.5, 3]], y: 3 }) === 0);

const broken = M.generate(12345, { level: 'level0' });
let found = null;
for (let r = 1; r < broken.rows - 1 && !found; r++) for (let c = 1; c < broken.cols - 2; c++) if (M.wallAt(broken, c, r, 1)) { found = [c, r]; break; }
const [c, r] = found;
const from = [M.center(c) + 0.4, M.center(r)]; const to = [M.center(c + 1) - 0.4, M.center(r)];
ok('a real level: blocked by a wall', seen(broken, from, to) === 0);
M.breakWalls(broken, { h: [], v: [M.edgeIndex(broken, c, r, 1).i], p: [] });
ok('a real level: lit once that wall is down', seen(broken, from, to) === 1);

const walls = glowWalls(broken, from[0], from[1]);
const t0 = performance.now();
for (let i = 0; i < 500; i++) glowShadow(data, 0, from[0], from[1], 1.1, walls);
console.log(`one light's shadow map: ${((performance.now() - t0) / 500).toFixed(3)} ms (${walls.length} walls)`);

process.exit(fails ? 1 : 0);
