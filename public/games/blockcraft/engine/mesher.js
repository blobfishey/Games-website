// Bullis Craft — chunk mesher: visible faces only, per-vertex ambient occlusion + smooth lighting,
// special shapes (torch, bed, redstone bits, pistons, doors), liquids with lowered surfaces. 4 render passes.

import { BLOCKS, ATLAS_TILES } from './blocks.js';
import { CHUNK } from './world.js';
import {
  wireLinks, DIR4, isRepeater, repeaterDir, isPiston, pistonFacing, isSticky, isHead, headFacing, doorInfo,
} from './redstone.js';

export const PASSES = ['opaque', 'cutout', 'translucent', 'emissive'];
const RENDER = BLOCKS.map((b) => b.render);
const SHAPE = BLOCKS.map((b) => b.shape);
const FAMILY = BLOCKS.map((b) => b.liquid || null);
const FLOWING = BLOCKS.map((b) => Boolean(b.flowing));
// Full opaque cubes hide neighbouring faces and darken corners (AO).
const OCCLUDES = BLOCKS.map((b) => b.shape === 'cube' && b.solid && (b.render === 'opaque' || b.render === 'emissive'));

// Corners are listed counter-clockwise as seen from outside the block.
const FACES = [
  { n: [1, 0, 0], c: [[1, 0, 1], [1, 0, 0], [1, 1, 0], [1, 1, 1]], shade: 0.82 },
  { n: [-1, 0, 0], c: [[0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0]], shade: 0.82 },
  { n: [0, 1, 0], c: [[0, 1, 1], [1, 1, 1], [1, 1, 0], [0, 1, 0]], shade: 1 },
  { n: [0, -1, 0], c: [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]], shade: 0.55 },
  { n: [0, 0, 1], c: [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]], shade: 0.68 },
  { n: [0, 0, -1], c: [[1, 0, 0], [0, 0, 0], [0, 1, 0], [1, 1, 0]], shade: 0.68 },
];
const UV = [[0, 0], [1, 0], [1, 1], [0, 1]];
const AO = [0.45, 0.65, 0.82, 1];
const EPS = 0.5 / (ATLAS_TILES * 16);
const TS = 1 / ATLAS_TILES;

class Buf {
  constructor() { this.pos = []; this.uv = []; this.shade = []; this.light = []; this.idx = []; this.n = 0; }

  out() {
    return {
      positions: new Float32Array(this.pos), uvs: new Float32Array(this.uv), shades: new Float32Array(this.shade),
      lights: new Float32Array(this.light), indices: new Uint32Array(this.idx),
    };
  }
}

const tileUV = (tile) => [(tile % ATLAS_TILES) * TS, 1 - (Math.floor(tile / ATLAS_TILES) + 1) * TS];

/** Texture sub-rectangle (tile pixels, v from the bottom) matching a box face, so pixels line up with the block. */
function autoRect(box, f) {
  const F = FACES[f];
  const c0 = F.c[0]; const c1 = F.c[1]; const c2 = F.c[2];
  const a = c0[0] !== c1[0] ? 0 : c0[1] !== c1[1] ? 1 : 2;
  const b = c1[0] !== c2[0] ? 0 : c1[1] !== c2[1] ? 1 : 2;
  const lo = [box[0], box[1], box[2]]; const hi = [box[3], box[4], box[5]];
  const ua = c0[a] ? [1 - hi[a], 1 - lo[a]] : [lo[a], hi[a]];
  const vb = c1[b] ? [1 - hi[b], 1 - lo[b]] : [lo[b], hi[b]];
  return [ua[0] * 16, vb[0] * 16, ua[1] * 16, vb[1] * 16];
}

/** A box defined for something facing +x, turned to face DIR6 direction f. */
function orient6(box, f) {
  const [x0, y0, z0, x1, y1, z1] = box;
  switch (f) {
    case 1: return [1 - x1, y0, z0, 1 - x0, y1, z1];
    case 2: return [y0, x0, z0, y1, x1, z1];
    case 3: return [y0, 1 - x1, z0, y1, 1 - x0, z1];
    case 4: return [z0, y0, x0, z1, y1, x1];
    case 5: return [z0, y0, 1 - x1, z1, y1, 1 - x0];
    default: return box;
  }
}

/** A box defined for DIR4 facing 0 (+x), turned to DIR4 direction d (quarter turns about the block centre). */
function rotY(box, d) {
  let [x0, y0, z0, x1, y1, z1] = box;
  for (let i = 0; i < d; i++) [x0, z0, x1, z1] = [1 - z1, x0, 1 - z0, x1]; // (x, z) → (1 - z, x)
  return [x0, y0, z0, x1, y1, z1];
}

/**
 * Axis-aligned box (min/max in 0..1 block space). `rect(f)` returns the UV sub-rectangle [u0, v0, u1, v1] in
 * tile pixels (0–16, v from the bottom) for face f, or null to match the box. `skip(f)` culls a face.
 * `tile(f)` can override the tile per face; rotTop turns the top texture in quarter turns.
 */
function addBox(buf, ox, oy, oz, box, tiles, rect, skip, sky, blk, rotTop = 0) {
  const [x0, y0, z0, x1, y1, z1] = box;
  for (let f = 0; f < 6; f++) {
    if (skip && skip(f)) continue;
    const F = FACES[f];
    const [tu, tv] = tileUV(typeof tiles === 'function' ? tiles(f) : tiles[f]);
    const r = (rect && rect(f)) || autoRect(box, f);
    const base = buf.n;
    for (let k = 0; k < 4; k++) {
      const c = F.c[k];
      const uv = UV[f === 2 ? (k + rotTop) % 4 : k];
      buf.pos.push(ox + (c[0] ? x1 : x0), oy + (c[1] ? y1 : y0), oz + (c[2] ? z1 : z0));
      buf.uv.push(tu + ((uv[0] ? r[2] : r[0]) / 16) * TS, tv + ((uv[1] ? r[3] : r[1]) / 16) * TS);
      buf.shade.push(F.shade);
      buf.light.push(sky, blk);
    }
    buf.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
    buf.n += 4;
  }
}

const P = 1 / 16;
const ONLY_TOP = (f) => f !== 2;

/** Redstone dust: a flat cross / lines toward whatever it connects to, climbing walls where it steps up. */
function addWire(buf, get, lx, y, lz, x, z, tiles, sky, blk) {
  const { mask, up } = wireLinks(get, x, y, z);
  const H = 0.02;
  const arms = mask === 0 ? 15 : mask === 1 || mask === 4 ? 5 : mask === 2 || mask === 8 ? 10 : mask;
  addBox(buf, lx, y, lz, [5 * P, 0, 5 * P, 11 * P, H, 11 * P], tiles, null, ONLY_TOP, sky, blk);
  const armBox = [
    [11 * P, 0, 5 * P, 1, H, 11 * P], [5 * P, 0, 11 * P, 11 * P, H, 1],
    [0, 0, 5 * P, 5 * P, H, 11 * P], [5 * P, 0, 0, 11 * P, H, 5 * P],
  ];
  for (let d = 0; d < 4; d++) if (arms & (1 << d)) addBox(buf, lx, y, lz, armBox[d], tiles, null, ONLY_TOP, sky, blk);
  // Up the side of the block next door (drawn just in front of its face).
  const wall = [
    [[1 - 0.02, 0, 5 * P, 1 - 0.01, 1, 11 * P], 1], [[5 * P, 0, 1 - 0.02, 11 * P, 1, 1 - 0.01], 5],
    [[0.01, 0, 5 * P, 0.02, 1, 11 * P], 0], [[5 * P, 0, 0.01, 11 * P, 1, 0.02], 4],
  ];
  for (let d = 0; d < 4; d++) if (up & (1 << d)) addBox(buf, lx, y, lz, wall[d][0], tiles, null, (f) => f !== wall[d][1], sky, blk);
}

/**
 * @param {import('./world.js').World} world
 * @param {number[][]} faces  per-block [+x,-x,+y,-y,+z,-z] tile indices
 */
export function meshChunk(world, cx, cz, faces) {
  const bufs = { opaque: new Buf(), cutout: new Buf(), translucent: new Buf(), emissive: new Buf() };
  const { W, D, H, data } = world;
  const x0 = cx * CHUNK; const z0 = cz * CHUNK;
  const get = (x, y, z) => (x < 0 || z < 0 || y < 0 || x >= W || z >= D || y >= H ? 0 : data[(y * D + z) * W + x]);
  const occ = (x, y, z) => (y < 0 ? 1 : OCCLUDES[get(x, y, z)] ? 1 : 0);
  // Packed light lookup: sky in the high nibble, block light in the low nibble. Off-world = open sky.
  const light = (x, y, z) => {
    if (x < 0 || z < 0 || x >= W || z >= D || y >= H) return 0xf0;
    if (y < 0) return 0;
    const i = (y * D + z) * W + x;
    return (world.sky[i] << 4) | world.blk[i];
  };
  const liquidHeight = (id, x, y, z) => (FAMILY[get(x, y + 1, z)] === FAMILY[id] ? 1 : FLOWING[id] ? 0.72 : 0.88);

  for (let y = 0; y < H; y++) {
    for (let lz = 0; lz < CHUNK; lz++) {
      for (let lx = 0; lx < CHUNK; lx++) {
        const x = x0 + lx; const z = z0 + lz;
        const id = data[(y * D + z) * W + x];
        if (!id) continue;
        const render = RENDER[id];
        const buf = bufs[render];
        const tiles = faces[id];
        const shape = SHAPE[id];

        if (shape !== 'cube') {
          const l = light(x, y, z);
          const sky = (l >> 4) / 15; const blk = (l & 15) / 15;
          if (shape === 'torch') {
            addBox(buf, lx, y, lz, [7 * P, 0, 7 * P, 9 * P, 13 * P, 9 * P], tiles,
              (f) => (f === 2 ? [7, 10, 9, 12] : f === 3 ? [7, 0, 9, 2] : [7, 0, 9, 13]), null, sky, blk);
          } else if (shape === 'bed') {
            addBox(buf, lx, y, lz, [0, 0, 0, 1, 9 * P, 1], tiles,
              (f) => (f === 2 || f === 3 ? [0, 0, 16, 16] : [0, 0, 16, 9]),
              (f) => (f === 3 && occ(x, y - 1, z)) || (f !== 2 && f !== 3 && occ(x + FACES[f].n[0], y, z + FACES[f].n[2])), sky, blk);
          } else if (shape === 'wire') {
            addWire(buf, get, lx, y, lz, x, z, tiles, sky, blk);
          } else if (shape === 'lever') {
            const on = id === 73;
            addBox(buf, lx, y, lz, [5 * P, 0, 4 * P, 11 * P, 3 * P, 12 * P], tiles, () => [4, 0, 12, 4], null, sky, blk);
            const lean = on ? 2 * P : -2 * P;
            addBox(buf, lx, y, lz, [7 * P, 3 * P, 7 * P, 9 * P, 7 * P, 9 * P], tiles, () => [7, 6, 9, 10], null, sky, blk);
            addBox(buf, lx, y, lz, [7 * P, 7 * P, 7 * P + lean, 9 * P, 11 * P, 9 * P + lean], tiles, () => [7, 10, 9, 14], null, sky, blk);
          } else if (shape === 'button') {
            const h = id === 75 ? 1 * P : 2 * P;
            addBox(buf, lx, y, lz, [5 * P, 0, 6 * P, 11 * P, h, 10 * P], tiles, () => [5, 6, 11, 10], null, sky, blk);
          } else if (shape === 'plate') {
            const h = id === 77 ? 0.5 * P : 1 * P;
            addBox(buf, lx, y, lz, [1 * P, 0, 1 * P, 15 * P, h, 15 * P], tiles, null, null, sky, blk);
          } else if (isRepeater(id)) {
            const d = repeaterDir(id);
            addBox(buf, lx, y, lz, [0, 0, 0, 1, 2 * P, 1], tiles, null, (f) => f === 3 && occ(x, y - 1, z), sky, blk, (d + 1) % 4);
            // two little torches along the signal's path (the front one marks the output)
            const torch = (f) => (f === 2 ? tiles[6] : tiles[6]);
            for (const along of [4 * P, 11 * P]) {
              const b = rotY([along, 2 * P, 7 * P, along + 2 * P, 7 * P, 9 * P], d);
              addBox(buf, lx, y, lz, b, torch, (f) => (f === 2 ? [7, 10, 9, 12] : [7, 7, 9, 12]), (f) => f === 3, sky, blk);
            }
          } else if (isPiston(id)) {
            const f = pistonFacing(id);
            const n = FACES[f].n;
            const head = get(x + n[0], y + n[1], z + n[2]);
            const extended = isHead(head) && headFacing(head) === f;
            if (extended) {
              addBox(buf, lx, y, lz, orient6([0, 0, 0, 12 * P, 1, 1], f), (k) => (k === f ? tiles[6] : tiles[k]), null, null, sky, blk);
            } else {
              addBox(buf, lx, y, lz, [0, 0, 0, 1, 1, 1], tiles, null,
                (k) => occ(x + FACES[k].n[0], y + FACES[k].n[1], z + FACES[k].n[2]), sky, blk);
            }
          } else if (isHead(id)) {
            const f = headFacing(id);
            const n = FACES[f].n;
            const sticky = isSticky(get(x - n[0], y - n[1], z - n[2]));
            const t = (k) => (k === f && sticky ? tiles[6] : tiles[k]);
            addBox(buf, lx, y, lz, orient6([12 * P, 0, 0, 1, 1, 1], f), t, null, null, sky, blk);
            addBox(buf, lx, y, lz, orient6([0, 6 * P, 6 * P, 12 * P, 10 * P, 10 * P], f), t, null, (k) => k === f, sky, blk);
          } else if (shape === 'door') {
            const { dir, open } = doorInfo(id);
            const box = rotY(open ? [0, 0, 0, 1, 1, 3 * P] : [0, 0, 0, 3 * P, 1, 1], dir);
            addBox(buf, lx, y, lz, box, tiles, null, null, sky, blk);
          }
          continue;
        }

        const fam = FAMILY[id];
        const top = fam ? liquidHeight(id, x, y, z) : 1;
        for (let f = 0; f < 6; f++) {
          const F = FACES[f];
          const nx = x + F.n[0]; const ny = y + F.n[1]; const nz = z + F.n[2];
          if (ny < 0) continue;
          const nb = get(nx, ny, nz);
          let visible;
          if (fam) visible = !OCCLUDES[nb] && FAMILY[nb] !== fam;
          else if (render === 'cutout') visible = !OCCLUDES[nb] && nb !== id;
          else visible = !OCCLUDES[nb];
          if (fam && f === 2) visible = top < 1 || (!OCCLUDES[nb] && FAMILY[nb] !== fam);
          if (!visible) continue;

          const [tu, tv] = tileUV(tiles[f]);
          const na = F.n[0] ? 0 : F.n[1] ? 1 : 2;
          const a = na === 0 ? 1 : 0; const b = na === 2 ? 1 : 2;
          const ao = [0, 0, 0, 0];
          const base = buf.n;
          for (let k = 0; k < 4; k++) {
            const c = F.c[k];
            // Smooth light: average of the open cells around this corner on the face's side.
            const o = [nx, ny, nz];
            const sa = c[a] ? 1 : -1; const sb = c[b] ? 1 : -1;
            const p1 = o.slice(); p1[a] += sa;
            const p2 = o.slice(); p2[b] += sb;
            const p3 = o.slice(); p3[a] += sa; p3[b] += sb;
            const s1 = occ(p1[0], p1[1], p1[2]); const s2 = occ(p2[0], p2[1], p2[2]);
            const s3 = s1 && s2 ? 1 : occ(p3[0], p3[1], p3[2]);
            let sky = 0; let blk = 0; let cnt = 0;
            const sample = (p, blocked) => {
              if (blocked) return;
              const l = light(p[0], p[1], p[2]);
              sky += l >> 4; blk += l & 15; cnt++;
            };
            sample(o, false);
            sample(p1, s1);
            sample(p2, s2);
            sample(p3, s3);
            const lit = render !== 'emissive' && !fam;
            ao[k] = lit ? AO[s1 && s2 ? 0 : 3 - (s1 + s2 + s3)] : 1;
            let vy = y + c[1];
            if (fam && c[1] === 1) vy = y + top;
            buf.pos.push(lx + c[0], vy, lz + c[2]);
            buf.uv.push(tu + (UV[k][0] ? TS - EPS : EPS), tv + (UV[k][1] ? TS - EPS : EPS));
            buf.shade.push(F.shade * ao[k]);
            buf.light.push(sky / cnt / 15 + (fam ? 2 : 0), blk / cnt / 15);
          }
          // Flip the quad's diagonal so AO gradients don't look wrong.
          if (ao[0] + ao[2] < ao[1] + ao[3]) buf.idx.push(base + 1, base + 2, base + 3, base + 1, base + 3, base);
          else buf.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
          buf.n += 4;
        }
      }
    }
  }
  const out = {};
  for (const p of Object.keys(bufs)) out[p] = bufs[p].out();
  return out;
}
