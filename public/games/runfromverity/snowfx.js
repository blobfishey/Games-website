// Winter's snow (the season: server/core/Season.js, a round keeps the one it started with: server/games/runfromverity/
// season.js). Looks only: nothing here collides, hides anything, or changes what anyone can see or do.
//  - Drifts: a low bank along the foot of every plain wall (not shelves, the vault, the elevator), deeper where two walls
//    meet in a corner, tapering off where the wall ends; plus a few thin patches on the floor. All of it one merged mesh,
//    one draw call, lit by the level's panels like everything else (world.js cellLit), no shadows. Built with the level
//    (before compileHidden, so its shader is warmed with the rest) and again when walls come down (wallsChanged).
//    At most 0.12 m high and 0.26 m out from a wall (Shrunk: 0.02 m, since everyone's tiny). Never in water or over a
//    pit, never in front of the exit, the elevator, a breaker, or a mouse hole.
//  - Flakes: one Points cloud falling round the camera (a box that follows you), tinted by the light where you are so
//    they don't glow in the dark. How many: by the graphics preset; none on Low power or when the lag check says the
//    computer's struggling (window.bullisLowGraphics: core/lag.js).
// Its own random numbers (the map's seed, offset), so it never moves anything else's.
import * as M from './engine/maze.js';
import { cellLit } from './engine/world.js';

export const SNOW = { h: 0.12, d: 0.26, shrunkH: 0.02, shrunkD: 0.15, corner: 1.4, taper: 0.35, patch: 0.3, box: [16, 16] };
const FLAKES = { high: 700, medium: 450, low: 220, lowpower: 0 };
const NU = 6; const NV = 3; // (each bank's grid: along the wall, out from it)

/** The drifts and floor patches as one geometry (null: nothing to draw). */
export function snowGeometry(T, map, opts = {}) {
  const tiny = Boolean(opts.shrunk);
  const H = tiny ? SNOW.shrunkH : SNOW.h; const D = tiny ? SNOW.shrunkD : SNOW.d;
  const seed = ((map.seed | 0) ^ 0x5eed5) >>> 0;
  const rnd = M.rng(seed);
  const cols = map.cols; const rows = map.rows;
  const skip = new Set();
  const no = (c, r) => { if (M.inside(map, c, r)) skip.add(r * cols + c); };
  if (map.exit && !map.exit.lift) no(map.exit.c, map.exit.r);
  if (map.lift) { no(map.lift.c, map.lift.r); no(map.lift.fc, map.lift.fr); if (map.exit) no(map.exit.c, map.exit.r); }
  for (const b of map.breakers || []) no(b.c, b.r);
  for (let i = 0; i < cols * rows; i++) if (M.deepAt(map, i)) skip.add(i);
  const holes = opts.holes || [];
  const nearHole = (x, z) => holes.some((o) => Math.hypot(o.x - x, o.z - z) < 0.8 || (o.bx != null && Math.hypot(o.bx - x, o.bz - z) < 0.8)); // (both ends: Shrunk's holes go through the wall)
  const pos = []; const idx = [];
  const half = M.CELL / 2; const face = half - M.WALL_T / 2;
  const plain = (c, r, d) => M.inside(map, c, r) && M.wallAt(map, c, r, d) && M.edgeKind(map, c, r, d) === M.KIND.wall;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const i = r * cols + c;
      if (skip.has(i)) continue;
      const cx = M.center(c); const cz = M.center(r);
      if (M.wading(map, cx, cz)) continue;
      for (const d of M.wallsOf(map, c, r)) {
        if (M.edgeKind(map, c, r, d) !== M.KIND.wall) continue;
        const [dx, dz] = M.DIRS[d];
        const tx = -dz; const tz = dx; // (along the wall)
        const ox = cx + dx * face; const oz = cz + dz * face; // (the middle of the wall's face, at the floor)
        if (nearHole(cx + dx * half, cz + dz * half)) continue;
        // each end: into a corner (a wall across it, in this cell), carrying on (the next cell has this wall too), or open
        const ends = [-1, 1].map((s) => {
          const dirAlong = tx * s > 0 ? 1 : tx * s < 0 ? 3 : tz * s > 0 ? 2 : 0;
          if (plain(c, r, dirAlong)) return { kind: 'corner', at: face };
          const [ax, az] = M.DIRS[dirAlong];
          if (plain(c + ax, r + az, d) && !skip.has((r + az) * cols + c + ax)) return { kind: 'on', at: half };
          return { kind: 'open', at: half };
        });
        const u0 = -ends[0].at; const u1 = ends[1].at;
        const base = pos.length / 3;
        for (let a = 0; a <= NU; a++) {
          const u = u0 + ((u1 - u0) * a) / NU;
          const wx = ox + tx * u; const wz = oz + tz * u;
          const n = M.vnoise(wx, wz, 0.9, seed);
          let k = 0.65 + 0.35 * n;
          const dEnd = [u - u0, u1 - u];
          for (let e = 0; e < 2; e++) {
            const end = ends[e];
            if (end.kind === 'open') k *= Math.min(1, dEnd[e] / SNOW.taper) ** 0.8;
            else if (end.kind === 'corner' && !tiny) k *= 1 + (SNOW.corner - 1) * Math.max(0, 1 - dEnd[e] / 0.5);
          }
          const depth = D * (0.7 + 0.3 * M.vnoise(wx + 7.3, wz - 3.1, 0.7, seed)) * (0.6 + 0.4 * Math.min(1, k));
          for (let b = 0; b <= NV; b++) {
            const v = b / NV;
            const y = b === NV ? 0.002 : 0.002 + H * k * (1 - v) ** 1.4;
            const out = -0.015 + (depth + 0.015) * v; // (tucked a little into the wall)
            pos.push(wx - dx * out, y, wz - dz * out);
          }
        }
        for (let a = 0; a < NU; a++) {
          for (let b = 0; b < NV; b++) {
            const p = base + a * (NV + 1) + b; const q = p + NV + 1;
            idx.push(p, p + 1, q, p + 1, q + 1, q); // (facing up: out from the wall × along it)
          }
        }
      }
      // a thin patch or two on the floor
      if (rnd() < SNOW.patch) {
        const px = cx + (rnd() - 0.5) * (M.CELL - 1.0); const pz = cz + (rnd() - 0.5) * (M.CELL - 1.0);
        const rad = (tiny ? 0.12 : 0.18) + rnd() * (tiny ? 0.1 : 0.22);
        const base = pos.length / 3; const SEG = 12; const sq = 0.55 + rnd() * 0.45; const turn = rnd() * Math.PI; // (a blob, longer one way)
        pos.push(px, 0.005, pz);
        for (let s = 0; s < SEG; s++) {
          const a = (s / SEG) * Math.PI * 2; const rr = rad * (0.6 + 0.4 * M.vnoise(Math.cos(a) * 2 + px * 3, Math.sin(a) * 2 + pz * 3, 1, seed));
          const lx = Math.cos(a) * rr; const lz = Math.sin(a) * rr * sq;
          pos.push(px + lx * Math.cos(turn) - lz * Math.sin(turn), 0.002, pz + lx * Math.sin(turn) + lz * Math.cos(turn));
        }
        for (let s = 0; s < SEG; s++) idx.push(base, base + 1 + ((s + 1) % SEG), base + 1 + s);
      }
    }
  }
  if (!idx.length) return null;
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  g.computeBoundingSphere();
  return g;
}

/** A soft round dot for a flake. */
function flakeTexture(T) {
  const c = document.createElement('canvas'); c.width = c.height = 32;
  const g = c.getContext('2d');
  const gr = g.createRadialGradient(16, 16, 0, 16, 16, 16);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.45, 'rgba(255,255,255,0.8)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 32, 32);
  return new T.CanvasTexture(c);
}

export const SnowFxMixin = {
  /** With the level (setupLevel, swapLevel; before compileHidden): the drifts and the flakes, if this round's in winter. */
  snowBuild(s) {
    this.snowDrop();
    if (!s || s.season !== 'winter' || !this.level) return;
    const T = this.T;
    this.snowHoles = s.holes || this.snowHoles || null;
    const mat = cellLit(new T.MeshStandardMaterial({ color: 0xf2f6fb, roughness: 0.95, metalness: 0, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 }), this.U || this.level.U);
    this.snow = { mat, mesh: null, pts: null };
    this.snowWalls();
    // the flakes: as many as the preset allows (the most there'll be: snowQuality shows fewer)
    const N = FLAKES.high;
    const p = new Float32Array(N * 3); const v = new Float32Array(N * 2);
    const [W, Dz] = SNOW.box; const ceil = M.ceilOf(this.map);
    const rnd = M.rng(((this.map.seed | 0) ^ 0xf1a4e) >>> 0);
    for (let i = 0; i < N; i++) { p[i * 3] = (rnd() - 0.5) * W; p[i * 3 + 1] = rnd() * ceil; p[i * 3 + 2] = (rnd() - 0.5) * Dz; v[i * 2] = 0.35 + rnd() * 0.35; v[i * 2 + 1] = rnd() * 6.283; }
    const geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.BufferAttribute(p, 3));
    const pmat = new T.PointsMaterial({ map: flakeTexture(T), size: 0.045, sizeAttenuation: true, transparent: true, depthWrite: false, color: 0xffffff, fog: true });
    const pts = new T.Points(geo, pmat);
    pts.frustumCulled = false; pts.renderOrder = 2;
    this.level.root.add(pts);
    Object.assign(this.snow, { pts, rel: p.slice(), vel: v, ceil });
    this.snowQuality();
  },

  /** The drifts again, for the walls as they are now (built, or some came down: wallsChanged). */
  snowWalls() {
    const S = this.snow;
    if (!S || !this.level) return;
    if (S.mesh) { S.mesh.parent && S.mesh.parent.remove(S.mesh); S.mesh.geometry.dispose(); S.mesh = null; }
    const geo = snowGeometry(this.T, this.map, { shrunk: this.eventId === 'shrunk', holes: this.snowHoles });
    if (!geo) return;
    const mesh = new this.T.Mesh(geo, S.mat);
    mesh.castShadow = false; mesh.receiveShadow = true; mesh.matrixAutoUpdate = false; mesh.updateMatrix();
    mesh.userData.snow = true;
    this.level.root.add(mesh);
    S.mesh = mesh;
  },

  /** How many flakes: the preset's (none on Low power, or when the computer's struggling). */
  snowQuality() {
    const S = this.snow;
    if (!S || !S.pts) return;
    const n = window.bullisLowGraphics ? 0 : FLAKES[this.qualityNow] ?? FLAKES.medium;
    S.pts.geometry.setDrawRange(0, n);
    S.pts.visible = n > 0;
    S.n = n;
  },

  /** Every frame: the flakes falling, drifting, wrapped round the camera, as light as where you stand. */
  snowFrame(dt) {
    const S = this.snow;
    if (!S || !S.pts || !S.n) return;
    const cam = this.camera.position; const [W, Dz] = SNOW.box; const ceil = S.ceil;
    const a = S.pts.geometry.attributes.position; const out = a.array; const rel = S.rel; const vel = S.vel;
    const t = this.time || 0; const tiny = this.eventId === 'shrunk' ? 0.5 : 1;
    for (let i = 0; i < S.n; i++) {
      const j = i * 3;
      rel[j + 1] -= vel[i * 2] * dt * tiny;
      if (rel[j + 1] < 0) rel[j + 1] += ceil;
      rel[j] += Math.sin(t * 0.7 + vel[i * 2 + 1]) * 0.12 * dt;
      // (a box round you: each flake where it is, wrapped into the box)
      const x = rel[j] - cam.x; const z = rel[j + 2] - cam.z;
      out[j] = cam.x + x - W * Math.floor(x / W + 0.5);
      out[j + 1] = rel[j + 1];
      out[j + 2] = cam.z + z - Dz * Math.floor(z / Dz + 0.5);
    }
    a.needsUpdate = true;
    // (lit like where you are: no glowing flakes in the dark)
    const f = this.level && this.level.field;
    const c = M.cellOf(cam.x); const r = M.cellOf(cam.z);
    const lv = f && M.inside(this.map, c, r) ? f.level[r * this.map.cols + c] : 0.6;
    const k = 0.15 + 0.85 * Math.min(1, Math.max(0, lv));
    S.pts.material.color.setRGB(k, k, k * 1.03);
  },

  /** Gone (a new level's coming, or the round's over: what's in level.root goes with it anyway). */
  snowDrop() {
    const S = this.snow;
    if (!S) return;
    if (S.mesh) { S.mesh.parent && S.mesh.parent.remove(S.mesh); S.mesh.geometry.dispose(); }
    if (S.pts) { S.pts.parent && S.pts.parent.remove(S.pts); S.pts.geometry.dispose(); if (S.pts.material.map) S.pts.material.map.dispose(); S.pts.material.dispose(); }
    S.mat.dispose();
    this.snow = null;
  },
};
