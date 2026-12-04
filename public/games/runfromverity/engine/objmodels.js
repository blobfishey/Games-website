// Run from Verity — how the objects look (engine/objects.js says what they are). Each kind is one merged geometry
// built from its parts (boxes and upright cylinders, coloured per vertex), in three versions: whole, cracked (thrown
// once, or badly knocked about: dark cracks across it and a dent), and toy (Fun mode: bright, saturated colours).
// They're drawn instanced (objectsfx.js), lit by the level's light field like everything else (cellLit): no light of
// their own.

import { kindOf } from './objects.js';

const cache = new Map(); // `${map kinds' owner}|${k}|${look}` → BufferGeometry

/** Brighter and more saturated (Fun mode's toy colours). */
function toy(c) {
  const m = Math.max(...c); const lo = Math.min(...c);
  const sat = c.map((x) => (m - lo < 0.02 ? x : lo * 0.35 + ((x - lo) / (m - lo)) * (m - lo * 0.35)));
  const k = 1 / Math.max(0.2, Math.max(...sat));
  return sat.map((x) => Math.min(1, x * k * 0.92 + 0.06));
}

/**
 * The geometry of kind k (look: 'whole' | 'cracked' | 'toy' | 'toyCracked'). Built once and kept. Its origin is on
 * the floor under its middle; +y up.
 */
export function objGeometry(T, map, k, look = 'whole') {
  const owner = (map && map.objKinds && map.objKinds[k]) ? map.level : '';
  const key = `${owner}|${k}|${look}`;
  if (cache.has(key)) return cache.get(key);
  const K = kindOf(map, k);
  const cracked = look === 'cracked' || look === 'toyCracked';
  const fun = look === 'toy' || look === 'toyCracked';
  const pos = []; const nor = []; const col = []; const idx = [];
  const colour = (i) => { const c = K.col[i] || K.col[0]; return fun ? toy(c) : c; };
  // (a dent: cracked ones lean and squash a little)
  const dent = (x, y, z) => (cracked ? [x + y * 0.04, y * (1 - 0.05 * Math.max(0, x / (K.size[0] || 1) + 0.5)), z - y * 0.02] : [x, y, z]);
  // (wound to face along n, whichever way round the corners come)
  const facing = (a, b2, c2, n) => {
    const e1 = [b2[0] - a[0], b2[1] - a[1], b2[2] - a[2]]; const e2 = [c2[0] - a[0], c2[1] - a[1], c2[2] - a[2]];
    return (e1[1] * e2[2] - e1[2] * e2[1]) * n[0] + (e1[2] * e2[0] - e1[0] * e2[2]) * n[1] + (e1[0] * e2[1] - e1[1] * e2[0]) * n[2] >= 0;
  };
  const quad = (p, n, c) => {
    const b = pos.length / 3;
    for (const q of p) { const d = dent(q[0], q[1], q[2]); pos.push(d[0], d[1], d[2]); nor.push(n[0], n[1], n[2]); col.push(c[0], c[1], c[2]); }
    if (facing(p[0], p[1], p[2], n)) idx.push(b, b + 1, b + 2, b, b + 2, b + 3); else idx.push(b, b + 2, b + 1, b, b + 3, b + 2);
  };
  const box = (x, y, z, sx, sy, sz, c, rx = 0) => {
    const cs = Math.cos(rx); const sn = Math.sin(rx);
    const P = (lx, ly, lz) => [x + lx, y + ly * cs - lz * sn, z + ly * sn + lz * cs];
    const N = (lx, ly, lz) => [lx, ly * cs - lz * sn, ly * sn + lz * cs];
    const hx = sx / 2; const hy = sy / 2; const hz = sz / 2;
    quad([P(-hx, -hy, hz), P(hx, -hy, hz), P(hx, hy, hz), P(-hx, hy, hz)], N(0, 0, 1), c);
    quad([P(hx, -hy, -hz), P(-hx, -hy, -hz), P(-hx, hy, -hz), P(hx, hy, -hz)], N(0, 0, -1), c);
    quad([P(hx, -hy, hz), P(hx, -hy, -hz), P(hx, hy, -hz), P(hx, hy, hz)], N(1, 0, 0), c);
    quad([P(-hx, -hy, -hz), P(-hx, -hy, hz), P(-hx, hy, hz), P(-hx, hy, -hz)], N(-1, 0, 0), c);
    quad([P(-hx, hy, hz), P(hx, hy, hz), P(hx, hy, -hz), P(-hx, hy, -hz)], N(0, 1, 0), c.map((v) => v * 1.06));
    quad([P(-hx, -hy, -hz), P(hx, -hy, -hz), P(hx, -hy, hz), P(-hx, -hy, hz)], N(0, -1, 0), c.map((v) => v * 0.7));
  };
  const cyl = (x, y, z, r, h, c, r2 = r, segs = 12) => {
    for (let s = 0; s < segs; s++) {
      const a0 = (s / segs) * Math.PI * 2; const a1 = ((s + 1) / segs) * Math.PI * 2;
      const p0 = [Math.cos(a0), Math.sin(a0)]; const p1 = [Math.cos(a1), Math.sin(a1)];
      const slope = (r - r2) / Math.max(0.01, h);
      const nm = [(p0[0] + p1[0]) / 2, slope, (p0[1] + p1[1]) / 2]; const l = Math.hypot(...nm);
      const shade = 0.82 + 0.18 * Math.max(0, (p0[0] + p1[0]) / 2 * 0.6 + 0.4);
      quad([[x + p0[0] * r, y, z + p0[1] * r], [x + p1[0] * r, y, z + p1[1] * r], [x + p1[0] * r2, y + h, z + p1[1] * r2], [x + p0[0] * r2, y + h, z + p0[1] * r2]], nm.map((v) => v / l), c.map((v) => v * shade));
      if (r2 > 0.01) { const b = pos.length / 3; const top = [[x, y + h, z], [x + p1[0] * r2, y + h, z + p1[1] * r2], [x + p0[0] * r2, y + h, z + p0[1] * r2]]; for (const q of top) { const d = dent(...q); pos.push(...d); nor.push(0, 1, 0); col.push(...c.map((v) => v * 1.05)); } if (facing(top[0], top[1], top[2], [0, 1, 0])) idx.push(b, b + 1, b + 2); else idx.push(b, b + 2, b + 1); }
    }
  };
  for (const p of K.parts) {
    if (p[0] === 'box') box(p[1], p[2], p[3], p[4], p[5], p[6], colour(p[7]), p[8] || 0);
    else if (p[0] === 'cyl') cyl(p[1], p[2], p[3], p[4], p[5], colour(p[6]), p[7] ?? p[4], p[8] || 12);
  }
  if (cracked) {
    // dark cracks across its faces (thin strips just proud of them)
    const [w, h, d] = K.size; const dark = [0.06, 0.05, 0.05];
    const hx = w / 2 + 0.006; const hz = d / 2 + 0.006;
    const strip = (pts, n) => quad(pts, n, dark);
    strip([[-hx * 0.6, h * 0.25, hz], [-hx * 0.1, h * 0.62, hz], [-hx * 0.05, h * 0.66, hz], [-hx * 0.55, h * 0.29, hz]], [0, 0, 1]);
    strip([[-hx * 0.1, h * 0.62, hz], [hx * 0.45, h * 0.8, hz], [hx * 0.47, h * 0.84, hz], [-hx * 0.05, h * 0.66, hz]], [0, 0, 1]);
    strip([[hx, h * 0.2, -hz * 0.5], [hx, h * 0.55, hz * 0.1], [hx, h * 0.58, hz * 0.06], [hx, h * 0.23, -hz * 0.54]], [1, 0, 0]);
    strip([[-hx * 0.3, h + 0.006, -hz * 0.4], [hx * 0.35, h + 0.006, hz * 0.3], [hx * 0.3, h + 0.006, hz * 0.36], [-hx * 0.36, h + 0.006, -hz * 0.34]], [0, 1, 0]);
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new T.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new T.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeBoundingSphere();
  cache.set(key, g);
  return g;
}

/** Forget the geometries (the game's torn down). */
export function disposeObjGeometries() {
  for (const g of cache.values()) g.dispose();
  cache.clear();
}

/** A piece of a broken one (a small box: objectsfx.js instances it for every piece flying about). */
export function pieceGeometry(T) {
  const g = new T.BoxGeometry(1, 1, 1);
  return g;
}
