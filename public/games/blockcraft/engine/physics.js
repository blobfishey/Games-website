// Bullis Craft — player physics: axis-separated AABB collision against the voxel grid.

import { BLOCKS, WATER } from './blocks.js';

const LIQUID = BLOCKS.map((b) => Boolean(b.liquid));

export const HALF = 0.3; // half width
export const HEIGHT = 1.8;
export const SNEAK_HEIGHT = 1.5;
export const EYE = 1.62;
export const SNEAK_EYE = 1.32;

const E = 1e-3;

/** Does a player box at (x, y, z) with height h overlap any solid block? */
export function overlaps(world, x, y, z, h = HEIGHT, half = HALF) {
  const x0 = Math.floor(x - half + E); const x1 = Math.floor(x + half - E);
  const y0 = Math.floor(y + E); const y1 = Math.floor(y + h - E);
  const z0 = Math.floor(z - half + E); const z1 = Math.floor(z + half - E);
  for (let bx = x0; bx <= x1; bx++) {
    for (let by = y0; by <= y1; by++) {
      for (let bz = z0; bz <= z1; bz++) if (world.isSolid(bx, by, bz)) return true;
    }
  }
  return false;
}

/** Does a block cell intersect the player box? (to stop placing blocks inside yourself) */
export function cellHitsPlayer(cx, cy, cz, pos, h = HEIGHT) {
  return cx + 1 > pos[0] - HALF && cx < pos[0] + HALF && cy + 1 > pos[1] && cy < pos[1] + h
    && cz + 1 > pos[2] - HALF && cz < pos[2] + HALF;
}

export function inWater(world, pos, offset = 0.4) {
  return world.get(Math.floor(pos[0]), Math.floor(pos[1] + offset), Math.floor(pos[2])) === WATER;
}

/**
 * Move `pos` by `vel * dt`, resolving collisions one axis at a time.
 * Mutates pos/vel. Returns { onGround, hitWall }.
 */
export function step(world, pos, vel, dt, h = HEIGHT, half = HALF) {
  let onGround = false;
  let hitWall = false;
  const maxMove = Math.max(Math.abs(vel[0]), Math.abs(vel[1]), Math.abs(vel[2])) * dt;
  const n = Math.max(1, Math.ceil(maxMove / 0.3));
  const sdt = dt / n;
  for (let i = 0; i < n; i++) {
    for (const axis of [1, 0, 2]) {
      const d = vel[axis] * sdt;
      if (!d) continue;
      const before = pos[axis];
      pos[axis] += d;
      if (!overlaps(world, pos[0], pos[1], pos[2], h, half)) continue;
      // Snap flush against the block we ran into.
      if (axis === 1) {
        if (d < 0) { pos[1] = Math.floor(pos[1]) + 1; onGround = true; } else pos[1] = Math.floor(pos[1] + h) - h - E;
      } else if (d > 0) {
        pos[axis] = Math.floor(pos[axis] + half) - half - E;
      } else {
        pos[axis] = Math.floor(pos[axis] - half) + 1 + half + E;
      }
      if (overlaps(world, pos[0], pos[1], pos[2], h, half)) pos[axis] = before;
      if (axis !== 1) hitWall = true;
      vel[axis] = 0;
    }
  }
  // Standing still on a block still counts as "on the ground".
  if (!onGround && vel[1] <= 0 && overlaps(world, pos[0], pos[1] - 0.05, pos[2], 0.1, half)) onGround = true;
  return { onGround, hitWall };
}

/** Voxel raycast (Amanatides & Woo). Skips air and liquids. */
export function raycast(world, origin, dir, maxDist) {
  let x = Math.floor(origin[0]); let y = Math.floor(origin[1]); let z = Math.floor(origin[2]);
  const stepX = Math.sign(dir[0]); const stepY = Math.sign(dir[1]); const stepZ = Math.sign(dir[2]);
  const tdx = stepX ? Math.abs(1 / dir[0]) : Infinity;
  const tdy = stepY ? Math.abs(1 / dir[1]) : Infinity;
  const tdz = stepZ ? Math.abs(1 / dir[2]) : Infinity;
  const frac = (v, s) => (s > 0 ? Math.ceil(v) - v : v - Math.floor(v));
  let tx = stepX ? frac(origin[0], stepX) * tdx : Infinity;
  let ty = stepY ? frac(origin[1], stepY) * tdy : Infinity;
  let tz = stepZ ? frac(origin[2], stepZ) * tdz : Infinity;
  if (tx === 0) tx = tdx; if (ty === 0) ty = tdy; if (tz === 0) tz = tdz;
  let prev = [x, y, z];
  let t = 0;
  while (t <= maxDist) {
    const id = world.get(x, y, z);
    if (id !== 0 && !LIQUID[id] && world.inBounds(x, y, z)) return { pos: [x, y, z], prev, id, dist: t };
    prev = [x, y, z];
    if (tx < ty && tx < tz) { x += stepX; t = tx; tx += tdx; } else if (ty < tz) { y += stepY; t = ty; ty += tdy; } else { z += stepZ; t = tz; tz += tdz; }
  }
  return null;
}

/** Ray vs axis-aligned box (for hitting other players). Returns distance or null. */
export function rayBox(origin, dir, min, max) {
  let tmin = 0; let tmax = Infinity;
  for (let i = 0; i < 3; i++) {
    if (Math.abs(dir[i]) < 1e-9) {
      if (origin[i] < min[i] || origin[i] > max[i]) return null;
    } else {
      let t1 = (min[i] - origin[i]) / dir[i];
      let t2 = (max[i] - origin[i]) / dir[i];
      if (t1 > t2) [t1, t2] = [t2, t1];
      tmin = Math.max(tmin, t1);
      tmax = Math.min(tmax, t2);
      if (tmin > tmax) return null;
    }
  }
  return tmin;
}
