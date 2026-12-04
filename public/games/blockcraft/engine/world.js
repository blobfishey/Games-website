// Bullis Craft — voxel storage + deterministic world generation.
// Every client generates the exact same terrain from the seed (pure integer hashing, no Math.random).

import { BLOCKS, AIR, WATER, BEDROCK, LAVA, TORCH, BED } from './blocks.js';

export const CHUNK = 16;
export const SEA = 30;

const imul = Math.imul;
function hash2(x, z, s) {
  let h = (s ^ imul(x | 0, 0x27d4eb2d) ^ imul(z | 0, 0x165667b1)) | 0;
  h = imul(h ^ (h >>> 15), 0x85ebca6b);
  h = imul(h ^ (h >>> 13), 0xc2b2ae35);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
const hash3 = (x, y, z, s) => hash2(x ^ imul(y | 0, 0x9e3779b1), z, s ^ 0x5bd1e995);
const smooth = (t) => t * t * (3 - 2 * t);

function noise2(x, z, s) {
  const xi = Math.floor(x); const zi = Math.floor(z);
  const u = smooth(x - xi); const v = smooth(z - zi);
  const a = hash2(xi, zi, s); const b = hash2(xi + 1, zi, s);
  const c = hash2(xi, zi + 1, s); const d = hash2(xi + 1, zi + 1, s);
  return (a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v) * 2 - 1;
}
function noise3(x, y, z, s) {
  const xi = Math.floor(x); const yi = Math.floor(y); const zi = Math.floor(z);
  const u = smooth(x - xi); const v = smooth(y - yi); const w = smooth(z - zi);
  const l = (a, b, t) => a + (b - a) * t;
  const c = (dx, dy, dz) => hash3(xi + dx, yi + dy, zi + dz, s);
  return l(
    l(l(c(0, 0, 0), c(1, 0, 0), u), l(c(0, 1, 0), c(1, 1, 0), u), v),
    l(l(c(0, 0, 1), c(1, 0, 1), u), l(c(0, 1, 1), c(1, 1, 1), u), v), w,
  ) * 2 - 1;
}
function fbm2(x, z, s, oct = 4) {
  let sum = 0; let amp = 1; let f = 1; let norm = 0;
  for (let i = 0; i < oct; i++) {
    sum += noise2(x * f, z * f, s + i * 1013) * amp;
    norm += amp; amp *= 0.5; f *= 2;
  }
  return sum / norm;
}

const SOLID = BLOCKS.map((b) => b.solid);
// Lighting tables: which blocks stop light, how much extra they dim it, and what they emit.
const LIGHT_BLOCK = BLOCKS.map((b) => b.shape === 'cube' && b.solid && (b.render === 'opaque' || b.render === 'emissive'));
const LIGHT_ATTEN = BLOCKS.map((b) => (b.liquid === 'water' ? 2 : b.render === 'cutout' && b.shape === 'cube' && b.id !== 10 ? 1 : 0));
const EMIT = BLOCKS.map((b) => b.light || 0);
export const LIGHT_RADIUS = 15;

export class World {
  constructor({ size, height, seed, terrain }) {
    this.W = size; this.D = size; this.H = height;
    this.seed = seed | 0;
    this.terrain = terrain;
    this.data = new Uint8Array(this.W * this.H * this.D);
    this.heights = new Int16Array(this.W * this.D);
    this.sky = new Uint8Array(this.W * this.H * this.D); // 0–15 sunlight
    this.blk = new Uint8Array(this.W * this.H * this.D); // 0–15 torch/lava/glowstone light
    this.villages = [];
  }

  idx(x, y, z) { return (y * this.D + z) * this.W + x; }

  inBounds(x, y, z) {
    return x >= 0 && z >= 0 && y >= 0 && x < this.W && z < this.D && y < this.H;
  }

  get(x, y, z) {
    if (x < 0 || z < 0 || y < 0 || x >= this.W || z >= this.D || y >= this.H) return AIR;
    return this.data[(y * this.D + z) * this.W + x];
  }

  set(x, y, z, id) {
    if (!this.inBounds(x, y, z)) return false;
    const i = this.idx(x, y, z);
    if (this.data[i] === id) return false;
    this.data[i] = id;
    return true;
  }

  /** For physics: the world edges and floor are walls. */
  isSolid(x, y, z) {
    if (y < 0 || x < 0 || z < 0 || x >= this.W || z >= this.D) return true;
    if (y >= this.H) return false;
    return SOLID[this.data[(y * this.D + z) * this.W + x]];
  }

  // ------------------------------------------------------------- terrain
  heightAt(x, z) {
    const s = this.seed;
    const n = fbm2(x * 0.012, z * 0.012, s, 5);
    const m = fbm2(x * 0.005, z * 0.005, s + 77, 3);
    let h;
    switch (this.terrain) {
      case 'flat': h = 20; break;
      case 'amplified': h = 36 + n * 20 + Math.max(0, m) * 75; break;
      case 'islands': {
        const d = Math.hypot(x - this.W / 2, z - this.D / 2) / (this.W / 2);
        const blobs = fbm2(x * 0.02, z * 0.02, s + 31, 3);
        h = 24 + n * 10 + blobs * 14 + (0.72 - d) * 26;
        break;
      }
      default: h = 33 + n * 12 + Math.max(0, m - 0.08) * 46;
    }
    return Math.max(4, Math.min(this.H - 12, Math.round(h)));
  }

  biomeAt(x, z, h) {
    if (this.terrain === 'flat') return 'plains';
    const temp = fbm2(x * 0.004, z * 0.004, this.seed + 500, 3);
    const humid = fbm2(x * 0.005, z * 0.005, this.seed + 900, 3);
    if (temp < -0.25 || h > 70) return 'snowy';
    if (temp > 0.28 && humid < 0.05) return 'desert';
    return humid > 0.08 ? 'forest' : 'plains';
  }

  /** Generate everything. `onProgress(0..1)` is awaited so the page can repaint. */
  async generate(onProgress = () => {}) {
    const { W, D, H } = this;
    const s = this.seed;
    const flat = this.terrain === 'flat';
    const biomes = new Array(W * D);
    for (let x = 0; x < W; x++) {
      for (let z = 0; z < D; z++) {
        const h = this.heightAt(x, z);
        const biome = this.biomeAt(x, z, h);
        this.heights[z * W + x] = h;
        biomes[z * W + x] = biome;
        const under = h < SEA;
        const beach = !under && h <= SEA + 1 && biome !== 'snowy';
        for (let y = 0; y <= h; y++) {
          let id;
          if (y === 0 || (y <= 2 && hash3(x, y, z, s + 1) < 0.5)) id = BEDROCK;
          else if (flat) id = y === h ? 1 : y > h - 4 ? 2 : 3;
          else if (y < h - 3) id = this.ore(x, y, z);
          else if (y < h) id = biome === 'desert' || beach || under ? (y < h - 1 ? 25 : 5) : 2;
          else if (under) { const r = hash2(x, z, s + 5); id = r < 0.25 ? 6 : r < 0.32 ? 37 : 5; }
          else if (beach || biome === 'desert') id = 5;
          else id = biome === 'snowy' ? 17 : 1;
          this.data[this.idx(x, y, z)] = id;
        }
        if (!flat) {
          for (let y = h + 1; y <= SEA; y++) this.data[this.idx(x, y, z)] = biome === 'snowy' && y === SEA ? 18 : WATER;
          // Spaghetti caves: where two 3D noise fields both cross zero.
          for (let y = 3; y < h - 4; y++) {
            const a = noise3(x * 0.07, y * 0.1, z * 0.07, s + 3);
            if (a * a > 0.02) continue;
            const b = noise3(x * 0.07, y * 0.1, z * 0.07, s + 4);
            // Deep caves fill with lava (Minecraft-style lava level).
            if (a * a + b * b < 0.016) this.data[this.idx(x, y, z)] = y <= 10 ? LAVA : AIR;
          }
        }
      }
      if (x % 16 === 15) await onProgress((x + 1) / W);
    }
    this.decorate(biomes);
    this.buildVillages(biomes);
    await onProgress(1);
    this.computeLight();
  }

  ore(x, y, z) {
    const r = hash3(x, y, z, this.seed + 11);
    if (y < 64 && r < 0.011) return 13;
    if (y < 48 && r < 0.0185) return 14;
    if (y < 26 && r < 0.0215) return 15;
    if (y < 16 && r < 0.0245) return 47;
    if (y < 26 && r < 0.0265) return 48;
    if (y < 14 && r < 0.0281) return 16;
    if (y < 30 && r < 0.0289) return 46;
    return 3;
  }

  decorate(biomes) {
    const { W, D } = this;
    const s = this.seed;
    for (let x = 2; x < W - 2; x++) {
      for (let z = 2; z < D - 2; z++) {
        const h = this.heights[z * W + x];
        const top = this.get(x, h, z);
        const biome = biomes[z * W + x];
        const r = hash2(x, z, s + 21);
        const r2 = hash2(x, z, s + 22);
        if (top === 1 || top === 17) {
          const density = biome === 'forest' ? 0.04 : biome === 'snowy' ? 0.022 : this.terrain === 'flat' ? 0.004 : 0.008;
          if (r < density) {
            if (biome === 'snowy') this.spruce(x, h + 1, z, r2);
            else if (biome === 'forest' && r2 < 0.35) this.oak(x, h + 1, z, r2, 21, 22);
            else this.oak(x, h + 1, z, r2, 7, 8);
          } else if (top === 1 && r < density + 0.0016) {
            this.set(x, h + 1, z, r2 < 0.5 ? 32 : 33);
          }
        } else if (top === 5 && biome === 'desert' && r < 0.007) {
          const tall = 1 + Math.floor(r2 * 3);
          for (let i = 1; i <= tall; i++) this.set(x, h + i, z, 26);
        }
      }
    }
  }

  oak(x, y, z, r, log, leaf) {
    const t = 4 + Math.floor(r * 3);
    for (let dy = t - 3; dy <= t; dy++) {
      const rad = dy >= t - 1 ? 1 : 2;
      for (let dx = -rad; dx <= rad; dx++) {
        for (let dz = -rad; dz <= rad; dz++) {
          if (rad === 2 && Math.abs(dx) === 2 && Math.abs(dz) === 2 && hash3(x + dx, y + dy, z + dz, this.seed) < 0.6) continue;
          if (dy === t && Math.abs(dx) + Math.abs(dz) > 1) continue;
          if (this.get(x + dx, y + dy, z + dz) === AIR) this.set(x + dx, y + dy, z + dz, leaf);
        }
      }
    }
    for (let i = 0; i < t; i++) this.set(x, y + i, z, log);
  }

  spruce(x, y, z, r) {
    const t = 6 + Math.floor(r * 3);
    for (let dy = 2; dy <= t; dy++) {
      const rad = dy === t ? 0 : Math.max(1, Math.round(((t - dy) / (t - 2)) * 2.6 + ((dy % 2) ? -0.6 : 0)));
      for (let dx = -rad; dx <= rad; dx++) {
        for (let dz = -rad; dz <= rad; dz++) {
          if (Math.abs(dx) + Math.abs(dz) > rad + 1) continue;
          if (this.get(x + dx, y + dy, z + dz) === AIR) this.set(x + dx, y + dy, z + dz, 24);
        }
      }
    }
    this.set(x, y + t + 1, z, 24);
    for (let i = 0; i < t; i++) this.set(x, y + i, z, 23);
  }

  /** Highest non-air, non-water block. */
  surface(x, z) {
    for (let y = this.H - 1; y > 0; y--) {
      const id = this.get(x, y, z);
      if (id !== AIR && !BLOCKS[id].liquid && id !== TORCH) return { y, id };
    }
    return { y: 0, id: BEDROCK };
  }

  /** A dry spot near the middle of the map (same for everyone). */
  spawnPoint() {
    const cx = Math.floor(this.W / 2); const cz = Math.floor(this.D / 2);
    for (let r = 0; r < this.W / 2; r += 2) {
      for (let a = 0; a < 16; a++) {
        const x = Math.round(cx + Math.cos((a / 16) * Math.PI * 2) * r);
        const z = Math.round(cz + Math.sin((a / 16) * Math.PI * 2) * r);
        if (!this.inBounds(x, 1, z)) continue;
        const { y, id } = this.surface(x, z);
        const above = this.get(x, y + 1, z);
        if ((y >= SEA || this.terrain === 'flat') && above !== WATER && id !== 8 && id !== 22 && id !== 24 && id !== 26) return [x + 0.5, y + 1.01, z + 0.5];
      }
    }
    return [cx + 0.5, this.H - 4, cz + 0.5];
  }

  // -------------------------------------------------------------- lighting
  /** Sky + block light for a cell as [sky, block] (0–15). Above the world = full sky. */
  lightAt(x, y, z) {
    if (y >= this.H) return [15, 0];
    if (x < 0 || z < 0 || y < 0 || x >= this.W || z >= this.D) return [15, 0];
    const i = this.idx(x, y, z);
    return [this.sky[i], this.blk[i]];
  }

  /** Light-propagation BFS limited to a box. queue: flat array of cell indices. */
  _flood(arr, queue, box) {
    const { W, D } = this;
    const WD = W * D;
    for (let q = 0; q < queue.length; q++) {
      const i = queue[q];
      const L = arr[i];
      if (L <= 1) continue;
      const y = Math.floor(i / WD);
      const r = i - y * WD;
      const z = Math.floor(r / W);
      const x = r - z * W;
      for (let f = 0; f < 6; f++) {
        const nx = x + (f === 0) - (f === 1);
        const ny = y + (f === 2) - (f === 3);
        const nz = z + (f === 4) - (f === 5);
        if (nx < box[0] || nx > box[1] || nz < box[2] || nz > box[3] || ny < 0 || ny >= this.H) continue;
        const n = (ny * D + nz) * W + nx;
        const id = this.data[n];
        if (LIGHT_BLOCK[id]) continue;
        const nl = L - 1 - LIGHT_ATTEN[id];
        if (nl > arr[n]) { arr[n] = nl; queue.push(n); }
      }
    }
  }

  /** Light the box [x0..x1] × [z0..z1] (full height) from scratch, pulling light in from just outside it. */
  _lightBox(x0, x1, z0, z1) {
    const { W, H, D } = this;
    const box = [x0, x1, z0, z1];
    const skyQ = [];
    const blkQ = [];
    // Highest non-air cell per column: open sky above every neighbour's top is plain 15 and needs no spreading.
    const tops = new Int16Array((x1 - x0 + 3) * (z1 - z0 + 3));
    const tw = x1 - x0 + 3;
    for (let x = x0 - 1; x <= x1 + 1; x++) {
      for (let z = z0 - 1; z <= z1 + 1; z++) {
        let t = -1;
        if (x >= 0 && z >= 0 && x < W && z < D) {
          for (let y = H - 1; y >= 0; y--) if (this.data[(y * D + z) * W + x] !== AIR) { t = y; break; }
        }
        tops[(z - z0 + 1) * tw + (x - x0 + 1)] = t;
      }
    }
    const topAt = (x, z) => tops[(z - z0 + 1) * tw + (x - x0 + 1)];
    for (let x = x0; x <= x1; x++) {
      for (let z = z0; z <= z1; z++) {
        const limit = Math.max(topAt(x, z), topAt(x - 1, z), topAt(x + 1, z), topAt(x, z - 1), topAt(x, z + 1)) + 1;
        let s = 15;
        for (let y = H - 1; y >= 0; y--) {
          const i = (y * D + z) * W + x;
          const id = this.data[i];
          if (LIGHT_BLOCK[id]) s = 0;
          else s = Math.max(0, s - LIGHT_ATTEN[id]);
          this.sky[i] = s;
          this.blk[i] = EMIT[id];
          if (s > 1 && y <= limit) skyQ.push(i);
          if (EMIT[id] > 1) blkQ.push(i);
        }
      }
    }
    // Light flowing in across the box edges.
    const edge = (x, z) => {
      if (x < 0 || z < 0 || x >= W || z >= D) return;
      for (let y = 0; y < H; y++) {
        const o = (y * D + z) * W + x;
        const ix = Math.max(x0, Math.min(x1, x)); const iz = Math.max(z0, Math.min(z1, z));
        const i = (y * D + iz) * W + ix;
        if (LIGHT_BLOCK[this.data[i]]) continue;
        const ss = this.sky[o] - 1 - LIGHT_ATTEN[this.data[i]];
        if (ss > this.sky[i]) { this.sky[i] = ss; skyQ.push(i); }
        const bb = this.blk[o] - 1 - LIGHT_ATTEN[this.data[i]];
        if (bb > this.blk[i]) { this.blk[i] = bb; blkQ.push(i); }
      }
    };
    if (x0 > 0 || x1 < W - 1 || z0 > 0 || z1 < D - 1) {
      for (let x = x0; x <= x1; x++) { edge(x, z0 - 1); edge(x, z1 + 1); }
      for (let z = z0; z <= z1; z++) { edge(x0 - 1, z); edge(x1 + 1, z); }
    }
    this._flood(this.sky, skyQ, box);
    this._flood(this.blk, blkQ, box);
  }

  computeLight() {
    this._lightBox(0, this.W - 1, 0, this.D - 1);
  }

  /**
   * Re-light around a change. Returns the [x0, x1, z0, z1] box whose light actually changed
   * (or null), so only those chunks get remeshed.
   */
  relight(x0, x1, z0, z1) {
    const R = LIGHT_RADIUS;
    x0 = Math.max(0, x0 - R); x1 = Math.min(this.W - 1, x1 + R);
    z0 = Math.max(0, z0 - R); z1 = Math.min(this.D - 1, z1 + R);
    const { W, H, D } = this;
    const w = x1 - x0 + 1; const d = z1 - z0 + 1;
    const oldS = new Uint8Array(w * d * H); const oldB = new Uint8Array(w * d * H);
    let k = 0;
    for (let y = 0; y < H; y++) for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++, k++) {
      const i = (y * D + z) * W + x; oldS[k] = this.sky[i]; oldB[k] = this.blk[i];
    }
    this._lightBox(x0, x1, z0, z1);
    let cx0 = Infinity; let cx1 = -1; let cz0 = Infinity; let cz1 = -1;
    k = 0;
    for (let y = 0; y < H; y++) for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++, k++) {
      const i = (y * D + z) * W + x;
      if (oldS[k] !== this.sky[i] || oldB[k] !== this.blk[i]) {
        if (x < cx0) cx0 = x; if (x > cx1) cx1 = x; if (z < cz0) cz0 = z; if (z > cz1) cz1 = z;
      }
    }
    return cx1 < 0 ? null : [cx0, cx1, cz0, cz1];
  }

  // -------------------------------------------------------------- villages
  /** Small deterministic villages on flat plains/desert ground: houses, a well, paths, torches, beds. */
  buildVillages(biomes) {
    if (this.terrain === 'flat' && this.W < 128) return;
    const s = this.seed;
    const { W, D } = this;
    const cell = 72;
    for (let gx = 0; gx * cell < W; gx++) {
      for (let gz = 0; gz * cell < D; gz++) {
        if (hash2(gx, gz, s + 801) > 0.55) continue;
        const cx = Math.floor(gx * cell + 22 + hash2(gx, gz, s + 802) * (cell - 44));
        const cz = Math.floor(gz * cell + 22 + hash2(gx, gz, s + 803) * (cell - 44));
        if (cx < 20 || cz < 20 || cx > W - 20 || cz > D - 20) continue;
        const biome = biomes[cz * W + cx];
        if (biome === 'snowy') continue;
        const h0 = this.heights[cz * W + cx];
        if (h0 < SEA + 1 && this.terrain !== 'flat') continue;
        let flat = true;
        for (let dx = -12; dx <= 12 && flat; dx += 4) for (let dz = -12; dz <= 12; dz += 4) {
          if (Math.abs(this.heights[(cz + dz) * W + cx + dx] - h0) > 5) { flat = false; break; }
        }
        if (!flat) continue;
        this.clearTreesNear(cx, cz);
        this.village(cx, cz, biome === 'desert', gx * 31 + gz);
      }
    }
  }

  /** Forest villages: knock down trees growing through the houses. */
  clearTreesNear(cx, cz) {
    const TREE = new Set([7, 8, 21, 22, 23, 24, 32, 33]);
    for (let x = cx - 20; x <= cx + 20; x++) for (let z = cz - 20; z <= cz + 20; z++) {
      for (let y = SEA - 2; y < this.H; y++) if (TREE.has(this.get(x, y, z))) this.set(x, y, z, AIR);
    }
  }

  village(cx, cz, desert, salt) {
    const s = this.seed + salt * 977;
    const wall = desert ? 25 : 9; const floor = desert ? 25 : 4; const corner = desert ? 25 : 7; const roof = desert ? 25 : 9;
    const ground = (x, z) => this.heights[z * this.W + x];
    // well
    const wy = ground(cx, cz);
    for (let dx = -2; dx <= 2; dx++) for (let dz = -2; dz <= 2; dz++) {
      for (let y = wy - 2; y <= wy; y++) this.set(cx + dx, y, cz + dz, Math.abs(dx) === 2 || Math.abs(dz) === 2 || y < wy - 1 ? 4 : WATER);
      for (let y = wy + 1; y <= wy + 4; y++) this.set(cx + dx, y, cz + dz, AIR);
    }
    for (const [dx, dz] of [[-2, -2], [2, -2], [-2, 2], [2, 2]]) for (let y = wy + 1; y <= wy + 3; y++) this.set(cx + dx, y, cz + dz, 7);
    for (let dx = -2; dx <= 2; dx++) for (let dz = -2; dz <= 2; dz++) this.set(cx + dx, wy + 4, cz + dz, roof);
    const houses = 3 + Math.floor(hash2(cx, cz, s) * 4);
    for (let i = 0; i < houses; i++) {
      const ang = (i / houses) * Math.PI * 2 + hash2(i, cz, s) * 0.6;
      const dist = 11 + Math.floor(hash2(cx, i, s) * 5);
      const hx = Math.round(cx + Math.cos(ang) * dist);
      const hz = Math.round(cz + Math.sin(ang) * dist);
      const w = 5 + (hash2(i, i, s) < 0.5 ? 0 : 2);
      const d = 5;
      const x0 = hx - Math.floor(w / 2); const z0 = hz - Math.floor(d / 2);
      if (x0 < 2 || z0 < 2 || x0 + w > this.W - 2 || z0 + d > this.D - 2) continue;
      const by = ground(hx, hz);
      // door faces the well
      const doorSide = Math.abs(cx - hx) > Math.abs(cz - hz) ? (cx < hx ? 'w' : 'e') : (cz < hz ? 'n' : 's');
      for (let x = x0 - 1; x <= x0 + w; x++) for (let z = z0 - 1; z <= z0 + d; z++) {
        for (let y = by - 3; y <= by; y++) this.set(x, y, z, y === by ? floor : 2);
        for (let y = by + 1; y <= by + 7; y++) this.set(x, y, z, AIR);
      }
      for (let x = x0; x < x0 + w; x++) for (let z = z0; z < z0 + d; z++) {
        const edgeX = x === x0 || x === x0 + w - 1; const edgeZ = z === z0 || z === z0 + d - 1;
        for (let y = by + 1; y <= by + 3; y++) {
          if (edgeX && edgeZ) this.set(x, y, z, corner);
          else if (edgeX || edgeZ) this.set(x, y, z, y === by + 2 && (x === hx || z === hz) ? 10 : wall);
        }
        this.set(x, by + 4, z, roof);
      }
      for (let x = x0 + 1; x < x0 + w - 1; x++) for (let z = z0 + 1; z < z0 + d - 1; z++) this.set(x, by + 5, z, roof);
      const door = { n: [hx, z0], s: [hx, z0 + d - 1], w: [x0, hz], e: [x0 + w - 1, hz] }[doorSide];
      this.set(door[0], by + 1, door[1], AIR);
      this.set(door[0], by + 2, door[1], AIR);
      this.set(x0 + 1, by + 1, z0 + 1, BED);
      this.set(x0 + w - 2, by + 1, z0 + d - 2, 34);
      this.set(x0 + w - 2, by + 3, z0 + 1, TORCH);
      // gravel path to the well
      const steps = Math.max(Math.abs(door[0] - cx), Math.abs(door[1] - cz));
      for (let k = 1; k < steps; k++) {
        const px = Math.round(door[0] + ((cx - door[0]) * k) / steps);
        const pz = Math.round(door[1] + ((cz - door[1]) * k) / steps);
        if (Math.abs(px - cx) <= 2 && Math.abs(pz - cz) <= 2) break;
        const gy = this.surface(px, pz).y;
        const top = this.get(px, gy, pz);
        if (top === 1 || top === 2 || top === 5 || top === 17) this.set(px, gy, pz, desert ? 25 : 6);
      }
    }
    // lamp posts
    for (const [dx, dz] of [[4, 0], [-4, 0], [0, 4], [0, -4]]) {
      const x = cx + dx; const z = cz + dz;
      const gy = this.surface(x, z).y;
      this.set(x, gy + 1, z, 7); this.set(x, gy + 2, z, 7); this.set(x, gy + 3, z, TORCH);
    }
    this.villages.push({ x: cx + 0.5, y: wy + 1, z: cz + 0.5 });
  }

  /**
   * Apply a server op. Returns the list of changed [x, y, z] (for remeshing / effects).
   *   { t: 'set', x, y, z, id }   { t: 'boom', x, y, z, r }
   */
  applyOp(op) {
    if (op.t === 'set') return this.set(op.x, op.y, op.z, op.id) ? [[op.x, op.y, op.z]] : [];
    if (op.t === 'boom') {
      const changed = [];
      const r = op.r; const r2 = r * r;
      for (let dx = -r; dx <= r; dx++) {
        for (let dy = -r; dy <= r; dy++) {
          for (let dz = -r; dz <= r; dz++) {
            if (dx * dx + dy * dy + dz * dz > r2) continue;
            const x = op.x + dx; const y = op.y + dy; const z = op.z + dz;
            const id = this.get(x, y, z);
            if (id === AIR || id === BEDROCK || BLOCKS[id].liquid) continue;
            // Ragged edges, but deterministic so every client carves the same crater.
            if (dx * dx + dy * dy + dz * dz > r2 * 0.6 && hash3(x, y, z, this.seed + op.x) < 0.35) continue;
            this.set(x, y, z, AIR);
            changed.push([x, y, z]);
          }
        }
      }
      return changed;
    }
    return [];
  }
}
