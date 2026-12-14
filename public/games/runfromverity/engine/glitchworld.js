// Run from Verity — The Glitch's map in three.js (the Event: engine/events.js; the map: maps/glitch.js). The whole map
// is built as any level is (world.js buildLevel: the light, breakers, cables, exit, vault, vents), then every piece
// gets its own walls, floor, ceiling and lights (in its own level's textures and fittings: each side of a seam wall
// papered by the piece it faces), and its own props (props.js, built from the piece's own map and moved to where the
// piece is). The light's colours: every piece's palette in one (glitchTheme). The seams: a flickering tear along
// every edge where two pieces meet (seamMesh). The rifts: tears in the air (riftMesh). Only the textures of the
// levels that are in it are painted (client.js loadEngine: glitchLevels).

import * as M from './maze.js';
import { themeOf } from './themes.js';
import { buildProps } from './props.js';
import { cellLit, wallGeometry, gridPlane, makeFixtures, Quads } from './world.js';
import { pieceOf, seamEdge, syncTile } from './maps/glitch.js';

/** The levels in it (for the textures to paint first), in piece order (no repeats). */
export const glitchLevels = (map) => [...new Set((map.tiles || []).map((t) => t.level))];

/**
 * The round's theme: the first piece's (the fog and the rest follow the camera: glitchfx.js), with every piece's lamp
 * colours in one palette, each already times its own level's base colour (map.lamp is moved onto its piece's part of
 * it: this browser's copy of the map only).
 */
export function glitchTheme(map) {
  const pal = []; const off = []; const len = [];
  for (const t of map.tiles) {
    const th = themeOf(t.level); const b = th.base || [1, 1, 1]; const p = th.palette || [[1, 1, 1]];
    off.push(pal.length); len.push(p.length);
    for (const c of p) pal.push([c[0] * b[0], c[1] * b[1], c[2] * b[2]]);
  }
  if (!map.lampMoved) {
    map.lampMoved = true;
    for (let r = 0; r < map.rows; r++) {
      for (let c = 0; c < map.cols; c++) {
        const k = pieceOf(map, c, r); if (k < 0) continue;
        const i = r * map.cols + c; const l = map.lamp[i];
        map.lamp[i] = off[k] + (l < len[k] ? l : 0);
      }
    }
  }
  return { ...themeOf(map.tiles[0].level), palette: pal, base: [1, 1, 1] };
}

/**
 * Every piece's own walls, floor, ceiling, lights and props, in place of the whole map's (level: buildLevel's, built
 * with glitchTheme). Sets level.pieces ({ rebuild(): walls have come down }) and level.props (all the pieces' props as
 * one: their drips, steam and doors in world places).
 */
export function buildPieces(T, lib, map, level) {
  const U = level.U; const root = level.root;
  // (the whole map's own: gone)
  const mats = new Set(level.materials);
  for (const o of [...root.children]) if (o.isMesh && mats.has(o.material)) { root.remove(o); o.geometry.dispose(); o.material.dispose(); }
  root.remove(level.fixtures);
  level.fixtures.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); o.material.dispose(); } });
  const H = M.ceilOf(map);
  const none = new T.Matrix4().makeScale(0, 0, 0);
  const ventCells = new Set((level.vents && level.vents.list || []).map((v) => v.r * map.cols + v.c));
  if (map.lift) ventCells.add(map.lift.r * map.cols + map.lift.c);
  const pit = (i) => Boolean(map.deep && map.deep[i] === 2);
  const pieceIdx = new Int16Array(map.cols * map.rows);
  for (let r = 0; r < map.rows; r++) for (let c = 0; c < map.cols; c++) pieceIdx[r * map.cols + c] = pieceOf(map, c, r);
  const at = (x, z) => { const c = M.cellOf(x); const r = M.cellOf(z); return M.inside(map, c, r) ? pieceIdx[r * map.cols + c] : -1; };
  const pieces = map.tiles.map((t, k) => {
    const th = themeOf(t.level); const lb = lib.forLevel(t.level);
    const mine = (i) => pieceIdx[i] === k;
    const g = new T.Group(); g.name = `piece-${t.level}`;
    root.add(g);
    // walls: only the faces that look into this piece
    const wp = lb.get('wall');
    const wallMat = cellLit(new T.MeshStandardMaterial({ map: wp.map, normalMap: wp.normalMap, roughnessMap: wp.roughnessMap, roughness: 1, vertexColors: true }), U);
    const boardMat = cellLit(new T.MeshStandardMaterial({ color: th.baseboard ? th.baseboard.color : 0x333333, roughness: 0.55 }), U);
    const wg = wallGeometry(T, lb, map, th, (x, z) => at(x, z) === k);
    const walls = new T.Mesh(wg.walls, wallMat); walls.castShadow = true; walls.receiveShadow = true;
    const boards = new T.Mesh(wg.boards, boardMat); boards.receiveShadow = true;
    g.add(walls, boards);
    // the floor (the hotel's ballroom: marble), the ceiling
    const fl = lb.get('floor'); const shade = th.floorShade || 0;
    const hallFloor = lb.has('hallFloor');
    const floorMat = cellLit(new T.MeshStandardMaterial({ map: fl.map, normalMap: fl.normalMap, roughnessMap: fl.roughnessMap, roughness: 1, vertexColors: true }), U);
    const floor = new T.Mesh(gridPlane(T, map, 0, true, fl.metres, (i) => 1 - map.damp[i] * shade - (map.tint[i] === 2 ? 0.08 : 0), (i) => mine(i) && !pit(i) && !(hallFloor && map.zone[i] === 2)), floorMat);
    floor.receiveShadow = true; g.add(floor);
    const mats2 = [wallMat, boardMat, floorMat];
    if (hallFloor) {
      const hf = lb.get('hallFloor');
      const hallMat = cellLit(new T.MeshStandardMaterial({ map: hf.map, normalMap: hf.normalMap, roughnessMap: hf.roughnessMap, roughness: 1, metalness: 0.05, vertexColors: true }), U);
      const hall = new T.Mesh(gridPlane(T, map, 0, true, hf.metres, () => 1, (i) => mine(i) && map.zone[i] === 2 && !pit(i)), hallMat);
      hall.receiveShadow = true; g.add(hall); mats2.push(hallMat);
    }
    const ce = lb.get('ceiling');
    const ceilMat = cellLit(new T.MeshStandardMaterial({ map: ce.map, normalMap: ce.normalMap, roughnessMap: ce.roughnessMap, roughness: 1, vertexColors: true }), U);
    const ceil = new T.Mesh(gridPlane(T, map, H, false, ce.metres, (i) => 1 - (map.tint[i] === 2 ? 0.16 : 0) - map.damp[i] * 0.08, mine), ceilMat);
    ceil.receiveShadow = true; g.add(ceil); mats2.push(ceilMat);
    // its lights (its own fittings; none over the other pieces, the vents or the elevator)
    const fx = makeFixtures(T, lb, U, map, th);
    fx.group.traverse((o) => {
      if (!o.isInstancedMesh) return;
      for (let i = 0; i < map.cols * map.rows; i++) if (!mine(i) || ventCells.has(i)) o.setMatrixAt(i, none);
      o.instanceMatrix.needsUpdate = true;
    });
    g.add(fx.group);
    // its props, from its own map (as the walls stand on the whole one), where the piece is; nothing of them past its
    // seams (into the next piece: trimPiece)
    const sub = syncTile(map, t);
    const props = buildProps(T, lb, U, sub, th);
    props.root.position.set(t.c0 * M.CELL, 0, t.r0 * M.CELL);
    g.add(props.root);
    const box = pieceBox(map, t);
    const p = { t, k, th, lb, g, walls, boards, props, mats: mats2, ox: t.c0 * M.CELL, oz: t.r0 * M.CELL, box, trimmed: trimPiece(T, props.root, box) };
    return p;
  });
  // all the pieces' props as one (levelfx.js: drips, steam, sparks, doors, in world places)
  const all = { root: new T.Group(), emitters: [], anim: [], rebuild() {} };
  const gather = () => {
    all.emitters = []; all.anim = [];
    for (const p of pieces) {
      for (const e of p.props.emitters) if (!outOf(p.box, e.at)) all.emitters.push({ ...e, at: [e.at[0] + p.ox, e.at[1], e.at[2] + p.oz] }); // (none on a wall that's a doorway now)
      for (const a of p.props.anim) { a.ox = p.ox; a.oz = p.oz; all.anim.push(a); }
    }
  };
  gather();
  all.rebuild = () => { for (const p of pieces) { syncTile(map, p.t); p.props.rebuild(); p.trimmed = trimPiece(T, p.props.root, p.box); } gather(); };
  level.props = all;
  level.pieces = {
    list: pieces,
    at,
    rebuild() {
      for (const p of pieces) {
        const wg = wallGeometry(T, p.lb, map, p.th, (x, z) => at(x, z) === p.k);
        p.walls.geometry.dispose(); p.walls.geometry = wg.walls;
        p.boards.geometry.dispose(); p.boards.geometry = wg.boards;
      }
    },
  };
  level.materials = pieces.flatMap((p) => p.mats);
  return level.pieces;
}

/** How far either side of a seam's doorway nothing of a piece's props stands (m: across it), and how high (y). */
export const DOORWAY = { across: 0.7, high: 2.4 };

/**
 * A piece's own ground, from its corner (its props' frame): [x0, z0, x1, z1]; open (±Infinity) on its sides that are
 * the whole map's outside (its level's railings look out over what's beyond there), and on a seam the middle of the
 * wall plus the rest of its thickness (WALL_T / 2: whatever's in the wall, hidden by it). box.doors: its seams'
 * doorways, [x0, z0, x1, z1] from the piece's corner, DOORWAY.across either side, between the walls' ends: the props
 * its level hung on that wall before it was a doorway (a cable tray, a sign, a frame) don't stand in them.
 */
export function pieceBox(map, t) {
  const L = t.n * M.CELL; const hw = M.WALL_T / 2; const ox = t.c0 * M.CELL; const oz = t.r0 * M.CELL;
  const box = [t.c0 > 0 ? -hw : -Infinity, t.r0 > 0 ? -hw : -Infinity, t.c0 + t.n < map.cols ? L + hw : Infinity, t.r0 + t.n < map.rows ? L + hw : Infinity];
  box.whole = [-ox, -oz, map.W - ox, map.D - oz]; // (the whole map, from the piece's corner: what's cut inside it was in another piece)
  const a = DOORWAY.across;
  box.doors = (map.seams || []).filter(([c, r, d]) => pieceOf(map, c, r) === t.k || pieceOf(map, c + M.DIRS[d][0], r + M.DIRS[d][1]) === t.k).map(([c, r, d]) => {
    if (d === 1) { const x = (c + 1) * M.CELL - ox; return [x - a, r * M.CELL - oz + hw, x + a, (r + 1) * M.CELL - oz - hw]; }
    const z = (r + 1) * M.CELL - oz; return [c * M.CELL - ox + hw, z - a, (c + 1) * M.CELL - ox - hw, z + a];
  });
  return box;
}

/** Is a point (from the piece's corner) past its box, or in one of its doorways? */
function outOf(box, p) {
  if (p[0] < box[0] || p[0] > box[2] || p[2] < box[1] || p[2] > box[3]) return true;
  return p[1] < DOORWAY.high && box.doors.some((q) => p[0] > q[0] && p[0] < q[2] && p[2] > q[1] && p[2] < q[3]);
}

/**
 * Nothing of a piece's props past its box (pieceBox: into the next piece): the triangles that cross it are cut at it,
 * the ones beyond it go. Every level's own sides that face another piece (maze.js outsideSide) keep its big things off
 * them, so inside the map this only takes odds and ends (a puddle's edge, a pipe's end through the wall; tests check
 * nothing is left cut in half); beyond the
 * map's outside wall, the far ends of a tunnel that runs on past its station. Returns { cut: triangles cut or gone,
 * up: those of them standing in another piece (above its floor, below its ceiling, inside the map), split: those of
 * them cut through rather than gone, by more than a pipe's end poking through a wall (half a thing left: tests want
 * none), left: meshes it couldn't cut (moved or turned: whole ones past the box are hidden), door: triangles taken out
 * of a seam doorway (names: whose), splitNames: whose were cut in half }. Also takes out of each seam's doorway
 * (box.doors) whatever stood in it: it was a wall when its level put it there.
 */
export function trimPiece(T, root, box) {
  const out = { cut: 0, up: 0, split: 0, left: 0, door: 0, names: new Set(), splitNames: new Set() };
  root.updateMatrixWorld(true);
  const inv = new T.Matrix4().copy(root.matrixWorld).invert(); const rel = new T.Matrix4(); const bb = new T.Box3();
  root.traverse((o) => {
    if (!o.isMesh || !o.geometry || !o.geometry.attributes.position || !o.visible) return;
    rel.multiplyMatrices(inv, o.matrixWorld);
    if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
    bb.copy(o.geometry.boundingBox).applyMatrix4(rel);
    const inDoor = bb.min.y < DOORWAY.high && box.doors.some((q) => bb.max.x > q[0] && bb.min.x < q[2] && bb.max.z > q[1] && bb.min.z < q[3]);
    if (!inDoor && bb.min.x >= box[0] && bb.max.x <= box[2] && bb.min.z >= box[1] && bb.max.z <= box[3]) return; // (all inside, none in a doorway)
    if (bb.max.x <= box[0] || bb.min.x >= box[2] || bb.max.z <= box[1] || bb.min.z >= box[3]) {
      o.visible = false; out.cut++;
      const m = box.whole; if (bb.max.y > 0.03 && bb.min.y < M.CEIL && bb.max.x > m[0] && bb.min.x < m[2] && bb.max.z > m[1] && bb.min.z < m[3]) out.up++;
      return;
    }
    if (!rel.equals(new T.Matrix4()) || o.isInstancedMesh) { out.left++; if (inDoor) out.names.add(`${o.name || '?'} (whole)`); return; }
    const r = clipGeometry(T, o.geometry, box);
    if (!r) return;
    o.geometry.dispose(); o.geometry = r.geo;
    out.cut += r.cut; out.up += r.up; out.split += r.split; out.door += r.door; if (r.door) out.names.add(o.name || '?'); if (r.split) out.splitNames.add(o.name || '?');
  });
  return out;
}

/** A geometry cut to x0 ≤ x ≤ x1, z0 ≤ z ≤ z1 (every attribute carried along the cut edges): { geo, cut, up, split } or null. */
function clipGeometry(T, geo, box) {
  const names = Object.keys(geo.attributes); const A = names.map((n) => geo.attributes[n]);
  if (A.some((a) => a.isInterleavedBufferAttribute)) return null;
  const idx = geo.index ? geo.index.array : null; const nt = Math.floor((idx ? idx.length : A[0].count) / 3);
  const vert = (i) => A.map((a) => Array.from(a.array.subarray(i * a.itemSize, (i + 1) * a.itemSize)));
  const lerp = (a, b, f) => a.map((va, j) => va.map((x, k) => x + (b[j][k] - x) * f));
  const planes = [[0, 1, box[0]], [0, -1, box[2]], [2, 1, box[1]], [2, -1, box[3]]].filter((p) => Number.isFinite(p[2]));
  const out = names.map(() => []); let cut = 0; let up = 0; let split = 0; let door = 0;
  const doors = box.doors || []; const hi = DOORWAY.high;
  for (let t = 0; t < nt; t++) {
    let poly = [0, 1, 2].map((k) => vert(idx ? idx[t * 3 + k] : t * 3 + k));
    let changed = false;
    for (const [ax, sg, v] of planes) {
      const d = (p) => sg * (p[0][ax] - v);
      if (poly.every((p) => d(p) >= -1e-6)) continue;
      changed = true;
      const next = [];
      for (let i = 0; i < poly.length; i++) {
        const a = poly[i]; const b = poly[(i + 1) % poly.length]; const da = d(a); const db = d(b);
        if (da >= 0) next.push(a);
        if ((da >= 0) !== (db >= 0)) next.push(lerp(a, b, da / (da - db)));
      }
      poly = next;
      if (poly.length < 3) break;
    }
    if (changed) {
      cut++;
      const past = () => Math.max(...[0, 1, 2].map((k) => { const p = vert(idx ? idx[t * 3 + k] : t * 3 + k)[0]; return Math.max(box[0] - p[0], p[0] - box[2], box[1] - p[2], p[2] - box[3]); }));
      const m = box.whole; const inOther = (p) => p[1] > 0.03 && p[1] < M.CEIL && p[0] > m[0] + 0.01 && p[0] < m[2] - 0.01 && p[2] > m[1] + 0.01 && p[2] < m[3] - 0.01 && (p[0] < box[0] || p[0] > box[2] || p[2] < box[1] || p[2] > box[3]);
      if ([0, 1, 2].some((k) => inOther(vert(idx ? idx[t * 3 + k] : t * 3 + k)[0]))) { up++; if (poly.length >= 3 && past() > 0.05) split++; } // (a pipe's end poking a few cm through the wall's far face, cut flush with it, isn't half a thing)
    }
    if (poly.length < 3) continue;
    // (and nothing in a doorway: the bits of it outside each doorway's box kept, the bit inside gone)
    let frags = [poly];
    for (const q of doors) {
      const next = [];
      for (const f of frags) {
        if (f.every((p) => p[0][1] >= hi) || f.every((p) => p[0][0] <= q[0]) || f.every((p) => p[0][0] >= q[2]) || f.every((p) => p[0][2] <= q[1]) || f.every((p) => p[0][2] >= q[3])) { next.push(f); continue; }
        let rest = f;
        for (const [ax, sg, v] of [[0, -1, q[0]], [0, 1, q[2]], [2, -1, q[1]], [2, 1, q[3]], [1, 1, hi]]) {
          const o2 = []; const i2 = [];
          for (let i = 0; i < rest.length; i++) {
            const a = rest[i]; const b = rest[(i + 1) % rest.length]; const da = sg * (a[0][ax] - v); const db = sg * (b[0][ax] - v);
            if (da > 0) o2.push(a); else i2.push(a);
            if ((da > 0) !== (db > 0)) { const m = lerp(a, b, da / (da - db)); o2.push(m); i2.push(m); }
          }
          if (o2.length >= 3) next.push(o2);
          rest = i2;
          if (rest.length < 3) break;
        }
        if (rest.length >= 3 && rest.some((p) => p[0][1] > 0.03)) door++; // (a puddle's edge isn't counted)
      }
      frags = next;
    }
    for (const f of frags) for (let i = 1; i + 1 < f.length; i++) for (const p of [f[0], f[i], f[i + 1]]) p.forEach((v, j) => out[j].push(...v));
  }
  if (!cut && !door) return null;
  const g2 = new T.BufferGeometry();
  names.forEach((n, j) => g2.setAttribute(n, new T.Float32BufferAttribute(out[j], A[j].itemSize)));
  g2.computeBoundingSphere();
  return { geo: g2, cut, up, split, door };
}

/**
 * The seams: along every edge where two pieces meet, a tear that won't hold still (blocks of colour flickering in and
 * out, now and then a burst all along it), on both faces of the wall. A doorway through one: only its edges glow (the
 * ends of the wall either side), so nothing seems to stand in the way. uTime: seconds.
 */
export function seamMesh(T, map) {
  const q = new Quads(); const H = M.ceilOf(map); const off = M.WALL_T / 2 + 0.012;
  let n = 0;
  for (let r = 0; r < map.rows; r++) {
    for (let c = 0; c < map.cols; c++) {
      for (const d of [1, 2]) {
        if (!seamEdge(map, c, r, d)) continue;
        const wall = M.wallAt(map, c, r, d); const seed = ((n++ * 0.6180339) % 1);
        const col = [seed, wall ? 0 : 1, 0];
        if (!wall) {
          // (a doorway: the ends of the wall either side of it, facing into it)
          const hw = M.WALL_T / 2; const e = hw + 0.006;
          for (const sg of [-1, 1]) {
            const [ac, ar] = d === 1 ? [c, r + sg] : [c + sg, r]; // (the next cell along the seam)
            if (!M.inside(map, ac, ar) || !M.wallAt(map, ac, ar, d)) continue;
            if (d === 1) {
              const x = (c + 1) * M.CELL; const z = (sg < 0 ? r * M.CELL : (r + 1) * M.CELL) - sg * e;
              q.add([[x - hw, 0, z], [x + hw, 0, z], [x + hw, H, z], [x - hw, H, z]], [0, 0, -sg], [[0, 0], [M.WALL_T, 0], [M.WALL_T, H], [0, H]], [col, col, col, col]);
            } else {
              const z = (r + 1) * M.CELL; const x = (sg < 0 ? c * M.CELL : (c + 1) * M.CELL) - sg * e;
              q.add([[x, 0, z - hw], [x, 0, z + hw], [x, H, z + hw], [x, H, z - hw]], [-sg, 0, 0], [[0, 0], [M.WALL_T, 0], [M.WALL_T, H], [0, H]], [col, col, col, col]);
            }
          }
          continue;
        }
        for (const o of [-off, off]) {
          if (d === 1) {
            const x = (c + 1) * M.CELL + o; const z0 = r * M.CELL; const z1 = z0 + M.CELL;
            q.add([[x, 0, z0], [x, 0, z1], [x, H, z1], [x, H, z0]], [o < 0 ? -1 : 1, 0, 0], [[z0, 0], [z1, 0], [z1, H], [z0, H]], [col, col, col, col]);
          } else {
            const z = (r + 1) * M.CELL + o; const x0 = c * M.CELL; const x1 = x0 + M.CELL;
            q.add([[x0, 0, z], [x1, 0, z], [x1, H, z], [x0, H, z]], [0, 0, o < 0 ? -1 : 1], [[x0, 0], [x1, 0], [x1, H], [x0, H]], [col, col, col, col]);
          }
        }
      }
    }
  }
  const U = { uTime: { value: 0 }, uFun: { value: 0 } };
  const mat = new T.ShaderMaterial({
    uniforms: U, transparent: true, depthWrite: false, blending: T.AdditiveBlending, side: T.DoubleSide,
    vertexShader: `
      attribute vec3 color; varying vec2 vUv; varying vec3 vC;
      void main() { vUv = uv; vC = color; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `
      uniform float uTime; uniform float uFun; varying vec2 vUv; varying vec3 vC;
      float h(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
      void main() {
        float t = floor(uTime * 14.0);
        vec2 b = floor(vec2(vUv.x * 5.0, vUv.y * 9.0));
        float burst = step(0.9, h(vec2(floor(uTime * 1.7), vC.x * 91.0)));
        float on = step(0.92 - burst * 0.27, h(b + vec2(t, vC.x * 13.0)));
        float scan = 0.5 + 0.5 * sin(vUv.y * 60.0 + uTime * 20.0);
        vec3 a = mix(vec3(0.1, 1.0, 0.82), vec3(1.0, 0.2, 0.85), h(b + t + 3.7));
        float edge = 0.10 + 0.06 * scan;
        float alpha = (on * (0.55 + 0.45 * burst) + edge * (1.0 - vC.y) + 0.3 * vC.y) * 0.8; // (vC.y: a doorway's edge, always a little lit)
        gl_FragColor = vec4(mix(a, vec3(1.0, 0.75, 0.9), uFun) * alpha, 1.0);
      }`,
  });
  const mesh = new T.Mesh(q.build(T), mat);
  mesh.frustumCulled = false; mesh.renderOrder = 3; mesh.name = 'glitch-seams';
  return { mesh, U };
}

/** The rifts: a tear in the air at each (1.3 m wide, 2.3 high, turned to face you every frame: glitchfx.js). */
export function riftMesh(T, rifts) {
  const U = { uTime: { value: 0 } };
  const mat = new T.ShaderMaterial({
    uniforms: U, transparent: true, depthWrite: false, blending: T.AdditiveBlending, side: T.DoubleSide,
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `
      uniform float uTime; varying vec2 vUv;
      float h(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
      void main() {
        vec2 p = (vUv - 0.5) * vec2(2.0, 2.0);
        float t = uTime;
        float jag = (h(vec2(floor(p.y * 18.0), floor(t * 12.0))) - 0.5) * 0.35;
        float w = (1.0 - p.y * p.y) * (0.34 + 0.08 * sin(t * 3.0 + p.y * 7.0));
        float d = abs(p.x - jag * (1.0 - p.y * p.y)) / max(w, 0.001);
        float core = smoothstep(1.0, 0.0, d);
        float glow = smoothstep(2.6, 0.0, d) * 0.45;
        float blocks = step(0.8, h(floor(vUv * vec2(9.0, 16.0)) + floor(t * 10.0))) * smoothstep(2.4, 0.6, d);
        vec3 c = mix(vec3(0.15, 1.0, 0.85), vec3(1.0, 0.25, 0.9), 0.5 + 0.5 * sin(p.y * 6.0 + t * 4.0));
        float a = core * 1.2 + glow + blocks * 0.6;
        gl_FragColor = vec4(mix(c, vec3(1.0), core * 0.6) * a, 1.0);
      }`,
  });
  const geo = new T.PlaneGeometry(1.3, 2.3); geo.translate(0, 1.2, 0);
  const group = new T.Group(); group.name = 'glitch-rifts';
  const list = rifts.map((r) => {
    const m = new T.Mesh(geo, mat); m.position.set(r.x, 0, r.z); m.renderOrder = 4; m.frustumCulled = false;
    group.add(m);
    return { r, m };
  });
  return { group, list, U };
}
