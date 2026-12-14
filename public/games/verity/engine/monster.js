// Verity — his true form, as it appears in ThatMob's series: a 21-foot (6.5 m) humanoid with almost no meat on
// his bones. Muted, dirty yellow skin stretched over a ribcage you can count; impossibly long, thin arms and legs
// with knobbed joints and long fingers; a big, bald, egg-shaped head with hollow black eyes, a flat little nose,
// human teeth, and a mouth that hangs open far too wide, the corners pulled up into a grin.
//
// The head and torso are sculpted as signed distance functions and shrink-wrapped into meshes; limbs, fingers and
// toes are tapered tubes. A procedural rig moves him: under the office's 2.75 m ceiling he crawls on all fours,
// elbows and knees jutting up, his head hanging at your height; outside the building he clings to the glass.
//
// Coordinates: root at the floor under the middle of him; he faces −z (a yaw of 0 looks north, like everything).

const PI = Math.PI;
const len3 = (x, y, z) => Math.sqrt(x * x + y * y + z * z);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (t) => t * t * (3 - 2 * t);
function smin(a, b, k) { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; }
function smax(a, b, k) { return -smin(-a, -b, k); }
/** Ellipsoid (approximate distance; good near the surface). */
function ell(x, y, z, rx, ry, rz) {
  const k0 = len3(x / rx, y / ry, z / rz);
  const k1 = len3(x / (rx * rx), y / (ry * ry), z / (rz * rz));
  return k1 > 1e-9 ? (k0 * (k0 - 1)) / k1 : -Math.min(rx, ry, rz);
}
function capsule(px, py, pz, ax, ay, az, bx, by, bz, r) {
  const pax = px - ax; const pay = py - ay; const paz = pz - az;
  const bax = bx - ax; const bay = by - ay; const baz = bz - az;
  const h = clamp((pax * bax + pay * bay + paz * baz) / (bax * bax + bay * bay + baz * baz), 0, 1);
  return len3(pax - bax * h, pay - bay * h, paz - baz * h) - r;
}

// ------------------------------------------------------------------ the head
const G = 0.75; // how far the jaw hangs open in the sculpture (the shader breathes it more or less open)
const MW = 0.142; // half the mouth's width
const MTOP = -0.12; // the middle of the top lip
const MCURL = 0.088; // how far the corners pull up into the grin
const MH = 0.2 + 0.18 * G; // how deep the gape is, in the middle
const mouthTop = (x) => { const u = Math.min(1, Math.abs(x) / MW); return MTOP + MCURL * u * u; };
const mouthBot = (x) => { const u = Math.min(1, Math.abs(x) / MW); return mouthTop(x) - MH * Math.sqrt(Math.max(0, 1 - u * u)); };
/** < 0 inside the mouth's outline (seen from the front). */
const mouth2D = (x, y) => Math.max(y - mouthTop(x), mouthBot(x) - y, Math.abs(x) - MW);
export const EYES = [-1, 1].map((s) => ({ x: s * 0.078, y: 0.016, z: -0.168, r: 0.031 }));
/** Where the neck goes into the head (head space). */
const HEAD_ATTACH = [0, -0.25, 0.14];

/** The skull, cheeks, brow, nose and the long hanging jaw (no holes yet). */
function headBase(x, y, z) {
  let d = ell(x, y - 0.13, z - 0.035, 0.212, 0.245, 0.25); // a big smooth egg of a skull
  d = smin(d, ell(x, y + 0.2 + 0.1 * G, z + 0.035, 0.176, 0.28 + 0.1 * G, 0.19), 0.1); // face and jaw
  for (const s of [-1, 1]) d = smin(d, ell(x - s * 0.118, y + 0.02, z + 0.145, 0.055, 0.038, 0.05), 0.035); // cheekbones
  d = smin(d, capsule(x, y, z, -0.1, 0.078, -0.198, 0.1, 0.078, -0.198, 0.016), 0.05); // brow
  d = smin(d, ell(x, y + 0.04, z + 0.212, 0.016, 0.026, 0.014), 0.025); // a small, flat nose
  for (const s of [-1, 1]) d = smax(d, -ell(x - s * 0.205, y - 0.07, z + 0.06, 0.035, 0.065, 0.06), 0.03); // sunken temples
  return d;
}

function headSDF(x, y, z) {
  let d = headBase(x, y, z);
  if (z > 0.1) return d;
  for (const s of [-1, 1]) {
    // hollow sockets, drooping at the outer corners
    const ex = x - s * 0.078; const ey = y - 0.018;
    const c = Math.cos(0.32 * s); const sn = Math.sin(0.32 * s);
    d = smax(d, -ell(ex * c - ey * sn, ex * sn + ey * c, z + 0.205, 0.047, 0.03, 0.065), 0.022);
    d = smax(d, -ell(x - s * 0.012, y + 0.058, z + 0.236, 0.006, 0.011, 0.02), 0.006); // nostril slits
  }
  d = smax(d, -Math.max(mouth2D(x, y), z - 0.03), 0.014); // the mouth, deep
  return Math.min(d, ell(x, y - (mouthBot(0) + 0.05), z + 0.02, 0.085, 0.04, 0.12)); // the tongue
}

// ------------------------------------------------------------------ the torso
// Torso space: origin at the middle of the pelvis, +y up the spine to the neck, front (belly) −z.
const SHOULDER = [0.44 * 1.1, 1.52 * 1.1, 0.0];
const HIP = [0.19 * 1.1, 0.03, 0.0];
const NECK_BASE = [0, 1.66 * 1.1, -0.01];

const TK = 1.1; // the torso is sculpted at 1/1.1 scale
function torsoSDF(x, y, z) { return torsoShape(x / TK, y / TK, z / TK) * TK; }
function torsoShape(x, y, z) {
  const ax = Math.abs(x);
  let d = ell(x, y - 1.08, z, 0.31, 0.5, 0.21); // ribcage: a narrow barrel
  // every rib shows: grooves that slope down from the breastbone round the sides
  if (y > 0.6 && y < 1.5 && z < 0.12) {
    const rv = y + 0.42 * ax;
    const g = 0.5 + 0.5 * Math.cos((rv / 0.083) * 2 * PI);
    const fade = clamp((y - 0.6) / 0.15, 0, 1) * clamp((1.5 - y) / 0.2, 0, 1) * clamp((0.12 - z) / 0.12, 0, 1) * clamp((ax - 0.025) / 0.03, 0, 1);
    d += g * g * g * 0.011 * fade;
  }
  d = smin(d, capsule(x, y, z, 0, 0.82, -0.19, 0, 1.42, -0.2, 0.022), 0.03); // breastbone
  d = smin(d, ell(x, y - 0.48, z + 0.005, 0.155, 0.36, 0.11), 0.05); // a thin, sunken belly
  d = smin(d, ell(x, y - 0.05, z - 0.01, 0.23, 0.17, 0.15), 0.08); // pelvis
  for (const s of [-1, 1]) {
    d = smin(d, ell(x - s * 0.2, y - 0.17, z + 0.02, 0.05, 0.035, 0.07), 0.03); // hip bones
    d = smin(d, capsule(x, y, z, s * 0.03, 1.5, -0.13, s * 0.4, 1.56, -0.05, 0.026), 0.04); // collarbones
    d = smin(d, ell(x - s * SHOULDER[0], y - SHOULDER[1], z - SHOULDER[2], 0.085, 0.07, 0.08), 0.06); // shoulders
    d = smin(d, ell(x - s * 0.16, y - 1.3, z - 0.15, 0.11, 0.14, 0.05), 0.05); // shoulder blades
  }
  if (z > 0.12 && ax < 0.06) d -= Math.max(0, Math.cos((y / 0.07) * 2 * PI)) * 0.008 * clamp((0.06 - ax) / 0.03, 0, 1); // spine
  return smin(d, capsule(x, y, z, 0, 1.45, 0.02, 0, 1.72, -0.02, 0.078), 0.06); // the start of the neck
}

// ------------------------------------------------------------- shrink-wrapping
/** n + 1 samples of 0..1, packed together where dens() is high. */
function spread(n, dens) {
  const M = 4096; const cum = new Float64Array(M + 1);
  for (let i = 1; i <= M; i++) cum[i] = cum[i - 1] + dens((i - 0.5) / M);
  const out = []; let j = 0;
  for (let i = 0; i <= n; i++) {
    const target = (i / n) * cum[M];
    while (j < M - 1 && cum[j + 1] < target) j++;
    out.push(Math.min(1, (j + (target - cum[j]) / (cum[j + 1] - cum[j])) / M));
  }
  return out;
}

/** From far out along a ray towards its origin: where it first enters the shape (the outermost surface). */
function cast(sdf, ox, oy, oz, dx, dy, dz, tmax) {
  const at = (t) => sdf(ox + dx * t, oy + dy * t, oz + dz * t);
  let t = tmax; let prev = t;
  for (let i = 0; i < 400 && t > 0.002; i++) {
    const d = at(t);
    if (d < 0) break;
    prev = t;
    t -= Math.max(0.0006, d * 0.75);
  }
  let lo = Math.max(t, 0.002); let hi = prev;
  for (let i = 0; i < 12; i++) { const m = (lo + hi) / 2; if (at(m) < 0) lo = m; else hi = m; }
  return (lo + hi) / 2;
}

/**
 * Wrap a grid of rays around the shape. rows: [{ c: [x, y, z] (ray origin), phi }], cols: angles 0..1.
 * The direction for (phi, theta): theta = 0 faces −z.
 */
function wrap(T, sdf, rows, cols, tmax) {
  const NU = cols.length - 1; const NV = rows.length - 1;
  const n = (NU + 1) * (NV + 1);
  const pos = new Float32Array(n * 3); const uv = new Float32Array(n * 2);
  let k = 0;
  for (let j = 0; j <= NV; j++) {
    const { c, phi } = rows[j];
    const sp = Math.sin(phi); const cp = Math.cos(phi);
    for (let i = 0; i <= NU; i++) {
      const th = (cols[i] - 0.5) * 2 * PI;
      const dx = sp * Math.sin(th); const dy = cp; const dz = -sp * Math.cos(th);
      const t = cast(sdf, c[0], c[1], c[2], dx, dy, dz, tmax);
      pos[k * 3] = c[0] + dx * t; pos[k * 3 + 1] = c[1] + dy * t; pos[k * 3 + 2] = c[2] + dz * t;
      uv[k * 2] = cols[i] * 3; uv[k * 2 + 1] = j / NV * 3;
      k++;
    }
  }
  const idx = [];
  for (let j = 0; j < NV; j++) {
    for (let i = 0; i < NU; i++) {
      const a = j * (NU + 1) + i; const b = a + NU + 1;
      idx.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.BufferAttribute(pos, 3));
  g.setAttribute('uv', new T.BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** Ambient occlusion from the distance field: creases and hollows go dark. Returns per-vertex 0..1. */
function occlusion(sdf, g) {
  const p = g.attributes.position; const nr = g.attributes.normal;
  const out = new Float32Array(p.count);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i); const y = p.getY(i); const z = p.getZ(i);
    const nx = nr.getX(i); const ny = nr.getY(i); const nz = nr.getZ(i);
    let occ = 0;
    for (const [s, w] of [[0.012, 1], [0.035, 0.6], [0.08, 0.3]]) occ += (s - Math.min(s, sdf(x + nx * s, y + ny * s, z + nz * s))) / s * w;
    out[i] = clamp(1 - occ * 0.5, 0.18, 1);
  }
  return out;
}

/**
 * Surface nets: a watertight mesh of the zero surface of sdf inside a box, on a grid of cell size h. Only cells
 * near the surface are sampled (a coarse pass finds them), so deep holes like the mouth come out right.
 */
function surfaceNets(T, sdf, box, h) {
  const [x0, y0, z0, x1, y1, z1] = box;
  const nx = Math.ceil((x1 - x0) / h); const ny = Math.ceil((y1 - y0) / h); const nz = Math.ceil((z1 - z0) / h);
  const B = 4;
  const vals = new Map();
  const key = (i, j, k) => i + (nx + 1) * (j + (ny + 1) * k);
  const val = (i, j, k) => {
    const kk = key(i, j, k);
    let v = vals.get(kk);
    if (v === undefined) { v = sdf(x0 + i * h, y0 + j * h, z0 + k * h); vals.set(kk, v); }
    return v;
  };
  // which cells to look at: blocks of B³ cells whose middle is near the surface
  const cells = [];
  const reach = B * h * 1.4;
  for (let bk = 0; bk < nz; bk += B) {
    for (let bj = 0; bj < ny; bj += B) {
      for (let bi = 0; bi < nx; bi += B) {
        const d = sdf(x0 + (bi + B / 2) * h, y0 + (bj + B / 2) * h, z0 + (bk + B / 2) * h);
        if (Math.abs(d) > reach) continue;
        for (let k = bk; k < Math.min(nz, bk + B); k++) for (let j = bj; j < Math.min(ny, bj + B); j++) for (let i = bi; i < Math.min(nx, bi + B); i++) cells.push(i, j, k);
      }
    }
  }
  // one vertex per cell the surface passes through: the average of where it crosses the cell's edges
  const index = new Map();
  const pos = [];
  const E = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
  const C = [[0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0], [0, 0, 1], [1, 0, 1], [0, 1, 1], [1, 1, 1]];
  const v = new Float64Array(8);
  for (let c = 0; c < cells.length; c += 3) {
    const i = cells[c]; const j = cells[c + 1]; const k = cells[c + 2];
    let mask = 0;
    for (let q = 0; q < 8; q++) { v[q] = val(i + C[q][0], j + C[q][1], k + C[q][2]); if (v[q] < 0) mask |= 1 << q; }
    if (mask === 0 || mask === 255) continue;
    let sx = 0; let sy = 0; let sz = 0; let n = 0;
    for (const [a, b] of E) {
      if ((v[a] < 0) === (v[b] < 0)) continue;
      const t = v[a] / (v[a] - v[b]);
      sx += C[a][0] + (C[b][0] - C[a][0]) * t; sy += C[a][1] + (C[b][1] - C[a][1]) * t; sz += C[a][2] + (C[b][2] - C[a][2]) * t;
      n++;
    }
    index.set(key(i, j, k), pos.length / 3);
    pos.push(x0 + (i + sx / n) * h, y0 + (j + sy / n) * h, z0 + (k + sz / n) * h);
  }
  // a quad across every grid edge the surface crosses, joining the four cells round it
  const idx = [];
  const quad = (a, b, c2, d, flip) => {
    if (a === undefined || b === undefined || c2 === undefined || d === undefined) return;
    if (flip) idx.push(a, c2, b, a, d, c2); else idx.push(a, b, c2, a, c2, d);
  };
  for (const [kk] of index) {
    const i = kk % (nx + 1); const j = Math.floor(kk / (nx + 1)) % (ny + 1); const k = Math.floor(kk / ((nx + 1) * (ny + 1)));
    const s0 = val(i, j, k) < 0;
    if (j > 0 && k > 0 && s0 !== (val(i + 1, j, k) < 0)) quad(index.get(key(i, j - 1, k - 1)), index.get(key(i, j, k - 1)), index.get(key(i, j, k)), index.get(key(i, j - 1, k)), !s0);
    if (i > 0 && k > 0 && s0 !== (val(i, j + 1, k) < 0)) quad(index.get(key(i - 1, j, k - 1)), index.get(key(i - 1, j, k)), index.get(key(i, j, k)), index.get(key(i, j, k - 1)), !s0);
    if (i > 0 && j > 0 && s0 !== (val(i, j, k + 1) < 0)) quad(index.get(key(i - 1, j - 1, k)), index.get(key(i, j - 1, k)), index.get(key(i, j, k)), index.get(key(i - 1, j, k)), !s0);
  }
  const g = new T.BufferGeometry();
  const P = new Float32Array(pos);
  g.setAttribute('position', new T.BufferAttribute(P, 3));
  // smooth normals from the field itself
  const N = new Float32Array(P.length);
  const e = h * 0.75;
  for (let q = 0; q < P.length; q += 3) {
    const x = P[q]; const y = P[q + 1]; const z = P[q + 2];
    let gx = sdf(x + e, y, z) - sdf(x - e, y, z); let gy = sdf(x, y + e, z) - sdf(x, y - e, z); let gz = sdf(x, y, z + e) - sdf(x, y, z - e);
    const l = Math.hypot(gx, gy, gz) || 1;
    gx /= l; gy /= l; gz /= l;
    N[q] = gx; N[q + 1] = gy; N[q + 2] = gz;
  }
  g.setAttribute('normal', new T.BufferAttribute(N, 3));
  const UV = new Float32Array((P.length / 3) * 2);
  for (let q = 0, w = 0; q < P.length; q += 3, w += 2) { UV[w] = (Math.atan2(P[q], -P[q + 2]) / (2 * PI) + 0.5) * 3; UV[w + 1] = P[q + 1] * 3; }
  g.setAttribute('uv', new T.BufferAttribute(UV, 2));
  g.setIndex(idx);
  return g;
}

function buildHeadGeometry(T, h = 0.0048) {
  const g = surfaceNets(T, headSDF, [-0.27, -0.72, -0.3, 0.27, 0.42, 0.33], h);
  // colour: skin, darkened in the hollows; lips and the inside of the mouth dark red; sockets bruised
  const ao = occlusion(headSDF, g);
  const p = g.attributes.position;
  const col = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i); const y = p.getY(i); const z = p.getZ(i);
    let r = 1; let gg = 1; let b = 1;
    const m = mouth2D(x, y);
    if (z < 0.06) {
      const lip = clamp(1 - Math.abs(m + 0.004) / 0.016, 0, 1) * (z < -0.12 ? 1 : 0);
      const inside = m < -0.002 && z > -0.2 ? clamp((z + 0.2) / 0.08, 0, 1) : 0;
      r = lerp(r, 0.45, lip * 0.85); gg = lerp(gg, 0.17, lip * 0.85); b = lerp(b, 0.16, lip * 0.85);
      r = lerp(r, 0.34, inside); gg = lerp(gg, 0.06, inside); b = lerp(b, 0.07, inside);
      for (const e of EYES) {
        const de = len3(x - e.x, y - e.y, (z - e.z) * 0.7);
        const sock = clamp(1 - (de - 0.035) / 0.04, 0, 1);
        r = lerp(r, 0.46, sock * 0.7); gg = lerp(gg, 0.36, sock * 0.7); b = lerp(b, 0.36, sock * 0.7);
      }
    }
    const a = ao[i];
    col[i * 3] = r * a; col[i * 3 + 1] = gg * a; col[i * 3 + 2] = b * a;
  }
  g.setAttribute('color', new T.BufferAttribute(col, 3));
  return g;
}

/** Where the front of the face is at (x, y): the lips' surface, before the mouth was cut. */
function faceZ(x, y) {
  let z = -0.5;
  for (let i = 0; i < 200; i++) {
    const d = headBase(x, y, z);
    if (d < 0.0005) break;
    z += Math.max(0.0005, d * 0.8);
  }
  return z;
}

/** Human teeth along the top lip (pointing down) and the bottom of the gape (pointing up). */
function buildTeeth(T) {
  const upper = []; const lower = [];
  let seed = 11;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const tooth = (w, h, d, kind) => {
    const g = new T.CapsuleGeometry(0.5, 0.7, 4, 10).toNonIndexed();
    g.scale(w, h / 1.7, d);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const y = p.getY(i) / h; // −0.5 (tip) .. 0.5 (root)
      let sx = 1;
      if (kind === 'canine') sx = 1 - Math.max(0, -y - 0.05) * 1.1;
      else if (kind === 'incisor') sx = 1 + Math.max(0, -y) * 0.15;
      else sx = 1 - Math.max(0, -y - 0.2) * 0.5;
      p.setX(i, p.getX(i) * sx);
    }
    g.translate(0, -h / 2 + 0.006, 0); // the root at the gum, the tip hanging down
    return g;
  };
  const kindAt = (u) => (u < 0.18 ? 'incisor' : u < 0.3 ? 'incisor' : u < 0.42 ? 'canine' : 'premolar');
  const place = (list, curve, u0, u1, upperRow) => {
    // equal spacing along the curve
    const N = 400; const pts = [];
    for (let i = 0; i <= N; i++) { const u = u0 + ((u1 - u0) * i) / N; const x = u * MW; pts.push([x, curve(x)]); }
    const L = [0];
    for (let i = 1; i <= N; i++) L.push(L[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
    const total = L[N]; const step = 0.0275; const count = Math.floor(total / step);
    for (let k = 0; k < count; k++) {
      const s = (k + 0.5) * (total / count);
      let i = 1; while (i < N && L[i] < s) i++;
      const f = (s - L[i - 1]) / (L[i] - L[i - 1]);
      const x = lerp(pts[i - 1][0], pts[i][0], f); const y = lerp(pts[i - 1][1], pts[i][1], f);
      const tx = pts[i][0] - pts[i - 1][0]; const ty = pts[i][1] - pts[i - 1][1];
      const ang = Math.atan2(ty, tx); // along the lip
      const u = Math.abs(x) / MW;
      const kind = kindAt(u);
      const w = (kind === 'incisor' ? 0.027 : kind === 'canine' ? 0.022 : 0.024) * (0.94 + rnd() * 0.12);
      const h = (kind === 'incisor' ? 0.046 : kind === 'canine' ? 0.05 : 0.036) * (upperRow ? 1 : 0.86) * (1 - u * 0.25) * (0.93 + rnd() * 0.14);
      const g = tooth(w, h, w * 0.62, kind);
      if (!upperRow) g.rotateZ(PI);
      g.rotateZ(ang + (rnd() - 0.5) * 0.12);
      g.rotateX((rnd() - 0.5) * 0.18 + (upperRow ? 0.12 : -0.1));
      g.translate(x, y + (upperRow ? 0.006 : -0.006), faceZ(x, y + (upperRow ? 0.012 : -0.012)) + 0.02);
      list.push(g);
    }
  };
  place(upper, mouthTop, -0.93, 0.93, true);
  place(lower, mouthBot, -0.8, 0.8, false);
  return { upper: merge(T, upper), lower: merge(T, lower) };
}

function buildTorsoGeometry(T, kr = 1, kc = kr) {
  // a capsule of rays round the spine: a cap under the pelvis, the sides, a cap over the shoulders (kr, kc: how fine
  // up and down, and round: the ribs need the rows)
  const y0 = 0.12 * 1.1; const y1 = 1.5 * 1.1;
  const rows = [];
  const n = (a, k) => Math.max(4, Math.round(a * k));
  for (const t of spread(n(16, kr), () => 1)) rows.push({ c: [0, y0, 0], phi: PI - (t * PI) / 2 });
  for (const t of spread(n(120, kr), (s) => 1 + 1.5 * Math.exp(-(((s - 0.68) / 0.22) ** 2))).slice(1, -1)) rows.push({ c: [0, y0 + (y1 - y0) * t, 0], phi: PI / 2 });
  for (const t of spread(n(20, kr), () => 1)) rows.push({ c: [0, y1, 0], phi: PI / 2 - (t * PI) / 2 });
  const cols = spread(n(120, kc), (s) => 1 + 0.8 * Math.exp(-((((s - 0.5) * 2 * PI) / 1.2) ** 2)));
  const g = wrap(T, torsoSDF, rows, cols, 0.85);
  const ao = occlusion(torsoSDF, g);
  const col = new Float32Array(ao.length * 3);
  for (let i = 0; i < ao.length; i++) col[i * 3] = col[i * 3 + 1] = col[i * 3 + 2] = ao[i];
  g.setAttribute('color', new T.BufferAttribute(col, 3));
  return g;
}

// ------------------------------------------------------------------- tubes
function merge(T, list) {
  let n = 0;
  const geos = list.map((g) => (g.index ? g.toNonIndexed() : g));
  for (const g of geos) { if (!g.attributes.normal) g.computeVertexNormals(); n += g.attributes.position.count; }
  const pos = new Float32Array(n * 3); const nor = new Float32Array(n * 3); const uv = new Float32Array(n * 2); const col = new Float32Array(n * 3).fill(1);
  let o = 0;
  for (const g of geos) {
    pos.set(g.attributes.position.array, o * 3);
    nor.set(g.attributes.normal.array, o * 3);
    if (g.attributes.uv) uv.set(g.attributes.uv.array, o * 2);
    if (g.attributes.color) col.set(g.attributes.color.array, o * 3);
    o += g.attributes.position.count;
    g.dispose();
  }
  const out = new T.BufferGeometry();
  out.setAttribute('position', new T.BufferAttribute(pos, 3));
  out.setAttribute('normal', new T.BufferAttribute(nor, 3));
  out.setAttribute('uv', new T.BufferAttribute(uv, 2));
  out.setAttribute('color', new T.BufferAttribute(col, 3));
  return out;
}

/** A tube along a curve with a radius that changes along it (r(t, angle)), shaded darker in its creases. */
function tube(T, curve, segs, radial, r, scaleUV = 1) {
  const g = new T.TubeGeometry(curve, segs, 1, radial, false);
  const p = g.attributes.position; const uv = g.attributes.uv;
  const col = new Float32Array(p.count * 3);
  const c = new T.Vector3();
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    curve.getPointAt(t, c);
    for (let j = 0; j <= radial; j++) {
      const k = i * (radial + 1) + j;
      const dx = p.getX(k) - c.x; const dy = p.getY(k) - c.y; const dz = p.getZ(k) - c.z;
      const rr = r(t, (j / radial) * 2 * PI);
      p.setXYZ(k, c.x + dx * rr, c.y + dy * rr, c.z + dz * rr);
      uv.setXY(k, uv.getX(k) * scaleUV * 4, uv.getY(k) * 0.6);
      const shade = 0.82 + 0.18 * Math.min(1, rr / 0.05);
      col[k * 3] = col[k * 3 + 1] = col[k * 3 + 2] = shade;
    }
  }
  g.setAttribute('color', new T.BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}
const bump = (t, at, w) => Math.exp(-(((t - at) / w) ** 2));
const line = (T, ax, ay, az, bx, by, bz) => new T.LineCurve3(new T.Vector3(ax, ay, az), new T.Vector3(bx, by, bz));

/** A long bone with a knob at each end, built along +y from 0 to L. */
function bone(T, L, r0, rMid, r1, flat = 1, ridge = 0, bow = 0.02) {
  const path = new T.CatmullRomCurve3([new T.Vector3(0, 0, 0), new T.Vector3(bow, L * 0.5, bow * 0.5), new T.Vector3(0, L, 0)]);
  return tube(T, path, 40, 16, (t, a) => {
    let r = rMid + (r0 - rMid) * bump(t, 0, 0.14) + (r1 - rMid) * bump(t, 1, 0.09) + rMid * 0.12 * bump(t, 0.3, 0.12);
    r *= 1 + 0.06 * Math.sin(t * 9.3 + 1.7) * bump(t, 0.5, 0.35); // not perfectly even
    r *= 1 + ridge * bump(Math.cos(a), 1, 0.3) * bump(t, 0.5, 0.4); // a shin / forearm ridge
    return r * (Math.abs(Math.cos(a)) * (flat - 1) + 1);
  }, L * 2);
}

/** A finger (or toe) along a slightly curled path: knuckles bulge, the tip rounds off. */
function digit(T, base, dir, lens, radius, curl, side) {
  const pts = [base.clone()];
  const d = dir.clone();
  const axis = new T.Vector3(1, 0, 0).applyAxisAngle(new T.Vector3(0, 1, 0), Math.atan2(-d.x, -d.z));
  let p = base.clone();
  for (const L of lens) {
    d.applyAxisAngle(axis, -curl).normalize();
    p = p.clone().addScaledVector(d, L);
    pts.push(p);
  }
  const total = lens.reduce((a, b) => a + b, 0);
  const knuckles = []; let acc = 0;
  for (const L of lens.slice(0, -1)) { acc += L; knuckles.push(acc / total); }
  const curve = new T.CatmullRomCurve3(pts, false, 'centripetal');
  return tube(T, curve, 26, 10, (t, a) => {
    let r = radius * (1 - t * 0.35);
    for (const k of knuckles) r += radius * 0.22 * bump(t, k, 0.06);
    if (t > 0.88) r *= Math.sqrt(Math.max(0, 1 - ((t - 0.88) / 0.12) ** 2));
    return r * (side ? 1 : 1);
  }, 0.4);
}

/** A long, thin hand, flat on the ground: wrist at the origin, fingers along −z, back of the hand up (+y). */
function buildHand(T, mirror) {
  const parts = [];
  const s = mirror ? -1 : 1;
  parts.push(tube(T, line(T, 0, 0.005, 0.02, 0, 0.0, -0.2), 16, 16, (t, a) => {
    const wide = 0.024 + 0.04 * Math.sin(Math.min(1, t * 1.25) * PI * 0.5);
    return wide * (0.42 + 0.58 * Math.abs(Math.cos(a)));
  }, 0.4));
  const fingers = [[-0.048, -0.42, 0.28], [-0.016, -0.14, 0.34], [0.017, 0.12, 0.33], [0.048, 0.38, 0.27]];
  for (const [x, spreadA, L] of fingers) {
    const dir = new T.Vector3(Math.sin(spreadA) * s, -0.05, -Math.cos(spreadA)).normalize();
    parts.push(digit(T, new T.Vector3(x * s, 0.0, -0.19), dir, [L * 0.42, L * 0.33, L * 0.25], 0.017, 0.12));
  }
  // the thumb, off the side of the palm
  parts.push(digit(T, new T.Vector3(-0.045 * s, -0.004, -0.05), new T.Vector3(-0.75 * s, -0.08, -0.65).normalize(), [0.075, 0.065, 0.055], 0.017, 0.1));
  for (const x of [-0.048, -0.016, 0.017, 0.048]) { // knuckles
    const k = new T.SphereGeometry(0.019, 10, 8);
    k.translate(x * s, 0.004, -0.185);
    parts.push(k);
  }
  return merge(T, parts);
}

/** A long bony foot: ankle at the origin, toes along −z, sole down. */
function buildFoot(T, mirror) {
  const parts = [];
  const s = mirror ? -1 : 1;
  parts.push(tube(T, new T.CatmullRomCurve3([new T.Vector3(0, -0.07, 0.1), new T.Vector3(0, -0.07, -0.05), new T.Vector3(0, -0.095, -0.3)]), 20, 16, (t, a) => {
    const wide = 0.045 + 0.02 * t;
    return wide * (0.55 + 0.45 * Math.abs(Math.cos(a)));
  }, 0.5));
  const toes = [[-0.045, 0.1], [-0.02, 0.11], [0.004, 0.1], [0.026, 0.085], [0.046, 0.07]];
  toes.forEach(([x, L], i) => {
    const dir = new T.Vector3((i - 2) * 0.12 * s, -0.1, -1).normalize();
    parts.push(digit(T, new T.Vector3(x * s, -0.095, -0.29), dir, [L * 0.5, L * 0.3, L * 0.2], i === 0 ? 0.018 : 0.012, 0.25));
  });
  return merge(T, parts);
}

// ---------------------------------------------------------------- materials
function skinMaterial(T, lib) {
  const t = lib.get('skin');
  const m = new T.MeshPhysicalMaterial({
    map: t.map, normalMap: t.normalMap, roughnessMap: t.roughnessMap, normalScale: new T.Vector2(0.9, 0.9),
    color: 0xc9b58c, roughness: 0.62, vertexColors: true, clearcoat: 0.12, clearcoatRoughness: 0.55,
    sheen: 0.5, sheenRoughness: 0.75, sheenColor: new T.Color(0xc8b080),
  });
  return m;
}

/** Breathe the jaw open and shut: everything below the top lip (in head space) slides down by uGape. */
function jawShader(T, mat, key) {
  const u = { uGape: { value: 0 } };
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uGape = u.uGape;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uGape;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        float jw = smoothstep(-0.14, -0.32, position.y) * smoothstep(0.17, 0.02, position.z) * smoothstep(0.3, 0.13, abs(position.x));
        transformed.y -= uGape * jw * 0.28;`);
  };
  mat.customProgramCacheKey = () => key;
  return u;
}

// --------------------------------------------------------------------- rig
const ARM = [1.42, 1.32];
const LEG = [1.72, 1.66];
const LIMBS = [
  { name: 'LH', arm: true, side: -1 }, { name: 'RH', arm: true, side: 1 },
  { name: 'LF', arm: false, side: -1 }, { name: 'RF', arm: false, side: 1 },
];
const NEIGHBOURS = [[1, 2], [0, 3], [0, 3], [1, 2]];

/**
 * Poses (root space, metres). P: pelvis; C: where the torso aims (its shoulder line is TORSO_LEN up from P);
 * neck: the neck's direction; homes: where hands/feet rest; poles: which way elbows/knees point.
 */
const POSES = {
  crawl: {
    P: [0, 1.8, 1.0], C: [0, 2.05, -0.6], neck: [0, -0.38, -1], neckLen: 0.86,
    homes: [[-0.95, 0, -2.05], [0.95, 0, -2.05], [-0.8, 0, 1.95], [0.8, 0, 1.95]],
    poles: [[-1, 0.55, -0.15], [1, 0.55, -0.15], [-1, 0.75, 0.3], [1, 0.75, 0.3]],
  },
  eat: {
    P: [0, 1.5, 0.95], C: [0, 1.15, -0.45], neck: [0, -1, -0.45], neckLen: 0.75,
    homes: [[-0.42, 0, -1.25], [0.42, 0, -1.25], [-0.85, 0, 1.9], [0.85, 0, 1.9]],
    poles: [[-1, 0.8, 0.2], [1, 0.8, 0.2], [-1, 0.75, 0.3], [1, 0.75, 0.3]],
  },
  // knocked flat by the pulse pistol: sprawled on his front, chin on the floor, limbs splayed (and twitching)
  down: {
    P: [0, 0.62, 1.05], C: [0, 0.5, -0.95], neck: [0.15, -0.55, -1], neckLen: 0.66,
    homes: [[-1.55, 0, -1.35], [1.45, 0, -1.8], [-1.25, 0, 2.15], [1.05, 0, 2.35]],
    poles: [[-1, 0.35, -0.2], [1, 0.35, -0.2], [-1, 0.6, 0.35], [1, 0.6, 0.35]],
  },
  outside: {
    P: [0, -1.2, 0.08], C: [0, 0.45, -0.02], neck: [0, 0.75, -0.65], neckLen: 0.8,
    homes: [[-1.55, 2.05, -0.6], [1.55, 2.0, -0.6], [-0.55, -4.0, -0.5], [0.6, -4.1, -0.5]],
    poles: [[-1, -0.25, 0.45], [1, -0.25, 0.45], [-0.3, 0, -1], [0.3, 0, -1]],
  },
};

/** The sculpted head, teeth and torso: the slow part, built once and shared by every copy of him. */
let SCULPT = null;
let SCULPT_LO = null; // (the same head and body, far lighter: for him further off. See detail())

/** A geometry as plain arrays (structured-cloneable), and back. */
const geoData = (g) => ({ index: g.index ? g.index.array : null, attrs: Object.fromEntries(Object.entries(g.attributes).map(([k, a]) => [k, [a.array, a.itemSize, a.normalized]])) });
function geoFrom(T, d) {
  const g = new T.BufferGeometry();
  if (d.index) g.setIndex(new T.BufferAttribute(d.index, 1));
  for (const [k, [arr, size, norm]] of Object.entries(d.attrs)) g.setAttribute(k, new T.BufferAttribute(arr, size, norm));
  return g;
}

/**
 * The sculpture as plain arrays, once it's built (null before): Run from Verity keeps it between visits (its
 * engine/texcache.js), and useSculpt(T, data) hands it back before the first one's built, so it isn't sculpted again.
 */
export function sculptData() {
  if (!SCULPT || !SCULPT_LO) return null;
  return { head: geoData(SCULPT.headGeo), upper: geoData(SCULPT.teethGeo.upper), lower: geoData(SCULPT.teethGeo.lower), torso: geoData(SCULPT.torsoGeo), headLo: geoData(SCULPT_LO.headGeo), torsoLo: geoData(SCULPT_LO.torsoGeo) };
}
export function useSculpt(T, d) {
  if (SCULPT || !d) return;
  SCULPT = { headGeo: geoFrom(T, d.head), teethGeo: { upper: geoFrom(T, d.upper), lower: geoFrom(T, d.lower) }, torsoGeo: geoFrom(T, d.torso) };
  SCULPT_LO = { headGeo: geoFrom(T, d.headLo), torsoGeo: geoFrom(T, d.torsoLo) };
}

/**
 * Build the tall one. The first one is heavy (sculpting takes a moment); later copies reuse the sculpture.
 * progress(f) is called as it goes. opts.material: draw every part with this one material (his ghost);
 * opts.eyeMaterial: and the eyes with this one. opts.quick: if he isn't sculpted yet, use the lighter head and body
 * and leave the fine sculpting for another time (a computer that's slow to load).
 * Returns { root, headPivot, setMode, update, headWorld, dispose }, and for anything that wants to dress him differently
 * (Run from Verity's types): mats { skin, headSkin, eye }, torso, headG (the head, in head space), limbParts.
 */
export async function makeMonster(T, lib, progress = () => {}, opts = {}) {
  const tick = () => new Promise((r) => setTimeout(r, 0));
  const root = new T.Group();
  root.visible = false;
  const ghost = opts.material || null;
  const noJaw = { uGape: { value: 0 } };
  const skin = ghost || skinMaterial(T, lib);
  const headSkin = ghost || skin.clone();
  const jawHead = ghost ? noJaw : jawShader(T, headSkin, 'verity-head');
  progress(0.05); await tick();
  if (!SCULPT && !opts.quick) {
    const headGeo = buildHeadGeometry(T);
    progress(0.45); await tick();
    SCULPT = { headGeo, teethGeo: buildTeeth(T), torsoGeo: buildTorsoGeometry(T) };
  }
  if (!SCULPT_LO) SCULPT_LO = { headGeo: buildHeadGeometry(T, 0.013), torsoGeo: buildTorsoGeometry(T, 0.8, 0.35) };
  const { headGeo, teethGeo, torsoGeo } = SCULPT || { headGeo: SCULPT_LO.headGeo, teethGeo: buildTeeth(T), torsoGeo: SCULPT_LO.torsoGeo };
  const shared = new Set([headGeo, teethGeo.upper, teethGeo.lower, torsoGeo, SCULPT_LO.headGeo, SCULPT_LO.torsoGeo]);
  progress(0.75); await tick();

  // head: skull + jaw, teeth, the black spheres for eyes
  const headPivot = new T.Group(); // at the top of the neck
  root.add(headPivot);
  const headG = new T.Group();
  headG.position.set(-HEAD_ATTACH[0], -HEAD_ATTACH[1], -HEAD_ATTACH[2]);
  headPivot.add(headG);
  const headMesh = new T.Mesh(headGeo, headSkin);
  headG.add(headMesh);
  const faceParts = [headMesh]; // (the sculpted head, its teeth and its eyes: Run from Verity's Fun mode swaps them out)
  const toothMat = ghost || new T.MeshPhysicalMaterial({ color: 0xd9ceb4, roughness: 0.3, clearcoat: 0.6, clearcoatRoughness: 0.2, vertexColors: true });
  const lowerToothMat = ghost || toothMat.clone();
  const jawTeeth = ghost ? noJaw : jawShader(T, lowerToothMat, 'verity-teeth');
  for (const g of [teethGeo.upper, teethGeo.lower]) { const tm = new T.Mesh(g, g === teethGeo.upper ? toothMat : lowerToothMat); headG.add(tm); faceParts.push(tm); }
  const eyeMat = ghost ? opts.eyeMaterial || ghost : new T.MeshPhysicalMaterial({ color: 0x020202, roughness: 0.06, clearcoat: 1, clearcoatRoughness: 0.02 });
  for (const e of EYES) {
    const m = new T.Mesh(new T.SphereGeometry(e.r, 24, 16), eyeMat);
    m.position.set(e.x, e.y, e.z);
    headG.add(m);
    faceParts.push(m);
  }

  // torso
  const torso = new T.Mesh(torsoGeo, skin);
  root.add(torso);
  const neck = new T.Mesh(tube(T, line(T, 0, 0, 0, 0, 1, 0), 20, 14, (t, a) => {
    const r = 0.082 - 0.014 * Math.sin(t * PI);
    return r * (1 + 0.16 * bump(Math.cos(a - 0.9), 1, 0.25) + 0.16 * bump(Math.cos(a + 0.9), 1, 0.25)); // the tendons
  }, 0.6), skin);
  root.add(neck);

  // limbs
  const joint = (r) => {
    // (the skin material reads vertex colours: give the joints some, or they render black)
    const geo = new T.SphereGeometry(r, 16, 12);
    geo.setAttribute('color', new T.Float32BufferAttribute(new Float32Array(geo.attributes.position.count * 3).fill(0.82), 3));
    const m = new T.Mesh(geo, skin); root.add(m); return m;
  };
  const limbs = LIMBS.map((L, i) => {
    const lens = L.arm ? ARM : LEG;
    const upper = new T.Mesh(L.arm ? bone(T, lens[0], 0.074, 0.05, 0.07, 1.05, 0, 0.025) : bone(T, lens[0], 0.105, 0.076, 0.1, 1.05, 0, 0.03), skin);
    const lower = new T.Mesh(L.arm ? bone(T, lens[1], 0.064, 0.043, 0.037, 1.3, 0.14, -0.02) : bone(T, lens[1], 0.085, 0.056, 0.05, 1.15, 0.2, 0.025), skin);
    const end = new T.Mesh(L.arm ? buildHand(T, L.side < 0) : buildFoot(T, L.side < 0), skin);
    for (const m of [upper, lower, end]) root.add(m);
    return {
      ...L, i, lens, upper, lower, end,
      j0: joint(L.arm ? 0.085 : 0.11), j1: joint(L.arm ? 0.074 : 0.104), j2: joint(L.arm ? 0.042 : 0.056),
      plant: null, stepping: false, from: new T.Vector3(), to: new T.Vector3(), t: 0, dur: 0.2, limp: 0, // (0: fine … 1: dead, hanging)
    };
  });
  root.traverse((o) => { if (o.isMesh) { o.castShadow = !ghost; o.receiveShadow = !ghost; o.frustumCulled = false; } });
  let detailK = 0;
  progress(1);

  // ------------------------------------------------------------ animation
  const V = (a) => new T.Vector3(a[0], a[1], a[2]);
  const pose = { P: new T.Vector3(), C: new T.Vector3(), neck: new T.Vector3(), homes: LIMBS.map(() => new T.Vector3()), poles: LIMBS.map(() => new T.Vector3()) };
  const setPose = (name) => {
    const p = POSES[name];
    pose.P.copy(V(p.P)); pose.C.copy(V(p.C)); pose.neck.copy(V(p.neck)).normalize();
    p.homes.forEach((h, i) => pose.homes[i].copy(V(h)));
    p.poles.forEach((h, i) => pose.poles[i].copy(V(h)));
  };
  setPose('crawl');
  let mode = 'crawl';
  let blend = 1;
  const from = { P: new T.Vector3(), C: new T.Vector3(), neck: new T.Vector3() };
  const target = POSES.crawl;
  let tgt = target;
  const look = { yaw: 0, pitch: 0, roll: 0.2, twYaw: 0, twPitch: 0, twRoll: 0, nextTwitch: 1, rollTarget: 0.2 };
  let time = 0; let modeTime = 0; let gape = 0; let lastPos = null; let bob = 0;
  const tmp = { a: new T.Vector3(), b: new T.Vector3(), c: new T.Vector3(), d: new T.Vector3(), q: new T.Quaternion(), m: new T.Matrix4() };
  const UP = new T.Vector3(0, 1, 0);
  const rootInv = new T.Matrix4();
  const torsoBasis = new T.Matrix4();

  /** Two-bone IK: joint position for a limb from A to the target with lengths l1, l2, bending toward pole. */
  function solve(A, Tg, l1, l2, pole, maxY, outJ, outT) {
    const d = tmp.a.subVectors(Tg, A);
    let len = d.length();
    const reach = l1 + l2 - 0.002;
    if (len > reach) { d.multiplyScalar(reach / len); len = reach; }
    len = Math.max(len, Math.abs(l1 - l2) + 0.01);
    const dir = d.clone().normalize();
    outT.copy(A).addScaledVector(dir, len);
    const a = (l1 * l1 - l2 * l2 + len * len) / (2 * len);
    const h = Math.sqrt(Math.max(0, l1 * l1 - a * a));
    const bend = pole.clone().addScaledVector(dir, -pole.dot(dir));
    if (bend.lengthSq() < 1e-6) bend.set(0, 1, 0).addScaledVector(dir, -dir.y);
    bend.normalize();
    outJ.copy(A).addScaledVector(dir, a).addScaledVector(bend, h);
    if (maxY !== null && outJ.y > maxY) {
      // keep elbows and knees under the ceiling: bend more sideways instead
      const side = new T.Vector3(pole.x, 0, pole.z).normalize();
      const b2 = side.addScaledVector(dir, -side.dot(dir)).normalize();
      for (let k = 1; k <= 6 && outJ.y > maxY; k++) {
        const t2 = k / 6;
        const bb = bend.clone().lerp(b2, t2).normalize();
        outJ.copy(A).addScaledVector(dir, a).addScaledVector(bb, h);
      }
    }
  }

  /** Put a segment mesh (built along +y) between two points. */
  function span(mesh, P, Q, len) {
    const d = tmp.b.subVectors(Q, P);
    const l = d.length() || 1e-4;
    mesh.position.copy(P);
    mesh.quaternion.setFromUnitVectors(UP, d.divideScalar(l));
    mesh.scale.set(1, l / len, 1);
  }

  /** Orient a hand/foot: fingers along fwd, back of the hand toward up. */
  function orient(mesh, at, fwd, up) {
    const z = fwd.clone().negate().normalize();
    const x = new T.Vector3().crossVectors(up, z).normalize();
    const y = new T.Vector3().crossVectors(z, x);
    tmp.m.makeBasis(x, y, z);
    mesh.quaternion.setFromRotationMatrix(tmp.m);
    mesh.position.copy(at);
  }

  return {
    root,
    headPivot,
    mats: { skin, headSkin, eye: eyeMat },
    torso,
    headG,
    faceParts,
    neck,
    limbParts: limbs.map((L) => ({ upper: L.upper, lower: L.lower, end: L.end, joints: [L.j0, L.j1, L.j2] })),
    get mode() { return mode; },
    /** 'crawl' | 'eat' | 'outside' | 'lunge' | 'down' */
    setMode(m) {
      if (m === mode) return;
      const key = m === 'lunge' ? 'crawl' : m;
      from.P.copy(pose.P); from.C.copy(pose.C); from.neck.copy(pose.neck);
      tgt = POSES[key];
      mode = m;
      modeTime = 0;
      blend = 0;
      for (const L of limbs) { L.plant = null; L.stepping = false; }
    },
    /**
     * How much of him to draw: 0, all of it; 1, the lighter head and body (about a seventh of the triangles: the
     * sculpted head alone is 180k), for when he's a few metres off and it can't be told apart.
     */
    detail(lo) {
      const k = lo ? 1 : 0;
      if (k === detailK) return;
      detailK = k;
      headMesh.geometry = k ? SCULPT_LO.headGeo : headGeo;
      torso.geometry = k ? SCULPT_LO.torsoGeo : torsoGeo;
    },
    /** Forget where hands and feet were planted (after he jumps somewhere). */
    resetFeet() { for (const L of limbs) { L.plant = null; L.stepping = false; } },
    /** Where a limb's elbow or knee is (world space): i: 0 left arm, 1 right arm, 2 left leg, 3 right leg. */
    limbWorld(i, out = new T.Vector3()) { return limbs[i] ? limbs[i].j1.getWorldPosition(out) : headPivot.getWorldPosition(out); },
    /**
     * o: { speed (m/s), look: world point to stare at (or null), gapeAdd, burst, ceiling (max y for joints or null),
     *      lunge: world point his head goes for (the jump scare), onStep(pos, hand),
     *      limp: [4 booleans]: limbs that are dead (they hang limp and drag, withered, till they're not),
     *      swats: [{ i: limb, at: world point, u: 0..1 }]: limbs swinging at someone,
     *      thick: × how thick his arms and legs are (Run from Verity's Obesity), air: 0..1, off the floor (his hands and
     *      feet come up under him), swallow: 0..1 through one gulp while he eats (no chewing: Obesity),
     *      calm: gentle (Run from Verity's Fun mode: no twitching, tilting, shuddering or spasms, his neck never
     *      stretches out at you, a slow happy bob), wave: 0..1, one arm up waving hello (calm only) }
     */
    update(dt, o = {}) {
      time += dt;
      modeTime += dt;
      root.updateMatrixWorld();
      rootInv.copy(root.matrixWorld).invert();
      const yawQ = root.quaternion;
      // blend toward the mode's pose
      blend = Math.min(1, blend + dt / 0.45);
      const e = smooth(blend);
      pose.P.lerpVectors(from.P, V(tgt.P), e);
      pose.C.lerpVectors(from.C, V(tgt.C), e);
      pose.neck.lerpVectors(from.neck, V(tgt.neck), e).normalize();
      tgt.homes.forEach((h, i) => pose.homes[i].lerp(V(h), Math.min(1, dt * 6)));
      tgt.poles.forEach((h, i) => pose.poles[i].lerp(V(h), Math.min(1, dt * 6)));
      const speed = o.speed || 0;
      // breathing, and the body dipping as limbs move
      const stepping = limbs.filter((L) => L.stepping).length;
      bob += ((stepping ? -0.06 * stepping : 0) - bob) * Math.min(1, dt * 8);
      const gulp = mode === 'eat' && o.swallow != null ? clamp(o.swallow, 0, 1) : null; // (one swallow: no chewing)
      const breath = o.calm ? Math.sin(time * 2.2) * 0.05 : Math.sin(time * (mode === 'eat' && gulp == null ? 3.2 : 1.4)) * 0.025;
      const P = pose.P.clone(); P.y += bob + breath * 0.5;
      const Cg = pose.C.clone(); Cg.y += bob * 0.6 + breath;
      if (mode === 'down' && !o.calm) {
        // shuddering, with the odd violent jerk
        const jerk = Math.random() < dt * 2.5 ? 0.12 : 0;
        P.y += (Math.random() - 0.5) * 0.03 + jerk; Cg.y += (Math.random() - 0.5) * 0.04 + jerk * 1.4; Cg.x += (Math.random() - 0.5) * 0.05;
      }
      if (mode === 'outside') { P.x += Math.sin(time * 0.6) * 0.05; Cg.x += Math.sin(time * 0.6 + 0.4) * 0.07; }
      // the torso: from the pelvis toward C, back up toward the ceiling (or out, when he's on the glass)
      const yAxis = tmp.c.subVectors(Cg, P).normalize();
      const backHint = mode === 'outside' ? new T.Vector3(0, 0, 1) : new T.Vector3(0, 1, 0.25);
      const zAxis = backHint.addScaledVector(yAxis, -backHint.dot(yAxis)).normalize();
      const xAxis = new T.Vector3().crossVectors(yAxis, zAxis);
      torsoBasis.makeBasis(xAxis, yAxis, zAxis).setPosition(P);
      torso.position.copy(P);
      torso.quaternion.setFromRotationMatrix(torsoBasis);
      const toRoot = (a) => V(a).applyMatrix4(torsoBasis);
      // the neck and head
      const nb = toRoot(NECK_BASE);
      let neckDir = pose.neck.clone();
      if (mode === 'lunge' && o.lunge) {
        const lp = o.lunge.clone().applyMatrix4(rootInv);
        neckDir = lp.sub(nb).normalize();
      }
      const neckLen = mode === 'lunge' ? 0.86 + (o.calm ? 0 : Math.min(1.0, modeTime * 3)) : POSES[mode].neckLen;
      const nt = nb.clone().addScaledVector(neckDir, neckLen);
      span(neck, nb, nt, 1);
      if (gulp != null && gulp > 0.4) { const b = 1 + 0.45 * Math.sin(PI * clamp((gulp - 0.4) / 0.6, 0, 1)); neck.scale.x = b; neck.scale.z = b; } // (it going down)
      // where he's looking: at you, with sudden twitches and a tilt
      let wantYaw = 0; let wantPitch = mode === 'eat' ? (gulp != null && gulp > 0.45 ? 0.45 : -0.9) : mode === 'outside' ? -0.1 : mode === 'down' ? -0.45 : 0.15;
      if (mode === 'down') wantYaw = Math.sin(time * 0.6) * (o.calm ? 0.35 : 0.7); // dazed, lolling
      else if (o.look && mode !== 'eat') {
        const lp = o.look.clone().applyMatrix4(rootInv).sub(nt);
        wantYaw = clamp(Math.atan2(-lp.x, -lp.z), -1.3, 1.3);
        wantPitch = clamp(Math.atan2(lp.y, Math.hypot(lp.x, lp.z)), -0.7, 0.9);
      }
      if (!Number.isFinite(wantYaw + wantPitch)) { wantYaw = 0; wantPitch = 0.15; } // (a look at nowhere: once NaN, it'd stick)
      const k = Math.min(1, dt * (o.burst ? 9 : 5));
      look.yaw += (wantYaw - look.yaw) * k;
      look.pitch += (wantPitch - look.pitch) * k;
      look.nextTwitch -= dt;
      if (o.calm) { look.nextTwitch = Math.max(look.nextTwitch, 0.5); look.rollTarget = Math.sin(time * 0.9) * 0.12; } // (a gentle tilt this way and that)
      if (look.nextTwitch <= 0) {
        look.nextTwitch = mode === 'down' ? 0.15 + Math.random() * 0.5 : 0.8 + Math.random() * 2.8;
        look.twYaw = (Math.random() - 0.5) * 0.7; look.twPitch = (Math.random() - 0.5) * 0.4; look.twRoll = (Math.random() - 0.5) * 0.9;
        if (Math.random() < 0.3) look.rollTarget = (Math.random() - 0.5) * 0.9;
      }
      for (const key of ['twYaw', 'twPitch', 'twRoll']) look[key] *= Math.exp(-dt * 7);
      look.roll += (look.rollTarget - look.roll) * Math.min(1, dt * 1.5);
      headPivot.position.copy(nt);
      headPivot.rotation.set(look.pitch + look.twPitch + (mode === 'eat' && gulp == null ? Math.sin(time * (o.calm ? 3 : 6)) * 0.12 : 0), look.yaw + look.twYaw, look.roll + look.twRoll, 'YXZ');
      // the jaw (chewing; or, swallowing, wide open and then shut, once)
      const chew = gulp == null ? Math.sin(time * 7) * 0.22 - 0.05 : gulp < 0.4 ? 0.2 + 0.85 * smooth(gulp / 0.4) : gulp < 0.5 ? 1.05 - 1.1 * smooth((gulp - 0.4) / 0.1) : -0.05;
      const wantGape = (mode === 'eat' ? chew : 0.04 * Math.sin(time * 1.3)) + (o.gapeAdd || 0) + (mode === 'lunge' ? 0.3 : mode === 'down' ? 0.22 : o.burst ? 0.12 : 0);
      gape += (wantGape - gape) * Math.min(1, dt * (gulp != null ? 22 : 10));
      jawHead.uGape.value = gape; jawTeeth.uGape.value = gape;
      // legs and arms: hands and feet stay planted on the ground, and step when the body gets ahead of them
      const worldPos = root.position;
      if (lastPos && worldPos.distanceTo(lastPos) > 3) for (const L of limbs) L.plant = null;
      lastPos = (lastPos || new T.Vector3()).copy(worldPos);
      const lead = Math.min(0.9, speed * 0.22);
      const fwdW = new T.Vector3(0, 0, -1).applyQuaternion(yawQ);
      for (const L of limbs) {
        // dead: it goes limp (fast); growing back: it fills out again (slower)
        const dead = Boolean(o.limp && o.limp[L.i]);
        L.limp = clamp(L.limp + (dead ? dt * 4 : -dt * 1.5), 0, 1);
        const homeW = pose.homes[L.i].clone().applyQuaternion(yawQ).add(worldPos);
        if (mode !== 'outside') homeW.y = Math.max(0, worldPos.y) + (L.arm ? 0.05 : 0.11) + (o.air ? o.air * 0.55 : 0); // (in the air: tucked up under him)
        if (speed > 0.05 && mode !== 'outside') homeW.addScaledVector(fwdW, lead);
        if (!L.plant || mode === 'outside' || mode === 'lunge' || mode === 'down' || o.air > 0) { L.plant = (L.plant || new T.Vector3()).copy(homeW); L.stepping = false; }
        const thresh = 0.42 + speed * 0.1;
        if (!L.stepping && L.plant.distanceTo(homeW) > thresh && !NEIGHBOURS[L.i].some((n) => limbs[n].stepping)) {
          L.stepping = true; L.t = 0; L.from.copy(L.plant); L.to.copy(homeW);
          L.to.x += (Math.random() - 0.5) * 0.15; L.to.z += (Math.random() - 0.5) * 0.15;
          L.dur = clamp(0.34 - speed * 0.045, 0.11, 0.32);
        }
        let targetW;
        if (L.stepping) {
          L.t += dt / L.dur;
          const f = smooth(Math.min(1, L.t));
          targetW = L.from.clone().lerp(L.to, f);
          targetW.y += Math.sin(Math.min(1, L.t) * PI) * (L.arm ? 0.45 : 0.35);
          if (L.t >= 1) { L.stepping = false; L.plant.copy(L.to); if (o.onStep) o.onStep(L.plant, L.arm); }
        } else targetW = L.plant.clone();
        if (mode === 'outside') {
          // fingers creeping on the glass
          targetW.y += Math.sin(time * 0.7 + L.i * 1.7) * (L.arm ? 0.05 : 0.02);
        }
        if (mode === 'down' && !o.calm) {
          // a limb spasms now and then
          if (!(L.spasm > 0) && Math.random() < dt * 0.9) L.spasm = 0.3 + Math.random() * 0.25;
          if (L.spasm > 0) { L.spasm -= dt; targetW.y += Math.max(0, Math.sin((L.spasm / 0.55) * PI)) * (L.arm ? 0.45 : 0.3); }
        }
        if (mode === 'lunge' && L.arm && o.lunge) {
          // the arms come round to either side of you
          const side = new T.Vector3(1, 0, 0).applyQuaternion(yawQ).multiplyScalar(L.side * (1.1 - Math.min(0.7, modeTime * 0.8)));
          targetW = o.lunge.clone().add(side).add(new T.Vector3(0, 0.25, 0));
        }
        // waving hello (calm only): his right arm reaching right out in front of him for a high five, waving side to
        // side (all the way out: bent, his long arm's elbow would go out sideways into the nearest wall)
        if (o.calm && o.wave > 0 && L.i === 1 && mode === 'crawl' && L.limp < 0.5) {
          const sideW = new T.Vector3(1, 0, 0).applyQuaternion(yawQ);
          const up = worldPos.clone().addScaledVector(fwdW, 3.1).addScaledVector(sideW, 0.3 + Math.sin(time * 6) * 0.3);
          up.y = Math.max(0, worldPos.y) + 2.3;
          targetW = targetW.lerp(up, smooth(clamp(o.wave, 0, 1)));
          L.plant = null; L.stepping = false;
        }
        // a swat (Run from Verity: someone came too close while he had someone): the limb goes up and back, then through
        // where they were and out past them, then back down to the floor
        const S = o.swats && o.swats.find((sw) => sw.i === L.i);
        if (S && L.limp < 0.5) {
          const u = clamp(S.u, 0, 1);
          const rest = targetW.clone();
          const out = S.at.clone().sub(worldPos); out.y = 0;
          if (out.lengthSq() < 1e-4) out.set(L.side, 0, 0);
          out.normalize();
          const wind = rest.clone().lerp(S.at, 0.25).addScaledVector(out, -0.4); wind.y = rest.y + 1.5;
          const thru = S.at.clone().addScaledVector(out, 0.9); thru.y = S.at.y + 0.2;
          if (u < 0.3) targetW = rest.lerp(wind, smooth(u / 0.3));
          else if (u < 0.5) { const k = (u - 0.3) / 0.2; targetW = k < 0.6 ? wind.lerp(S.at, k / 0.6) : S.at.clone().lerp(thru, (k - 0.6) / 0.4); } else targetW = thru.lerp(rest, smooth((u - 0.5) / 0.5));
          L.plant = null; L.stepping = false;
        }
        const tL = targetW.applyMatrix4(rootInv);
        const A = toRoot(L.arm ? [L.side * SHOULDER[0], SHOULDER[1], SHOULDER[2]] : [L.side * HIP[0], HIP[1], HIP[2]]);
        if (L.limp > 0 && mode !== 'outside') {
          // hanging off him, dragging along the floor behind the shoulder or hip, swinging a little
          const hang = new T.Vector3(A.x + L.side * 0.22 + Math.sin(time * 2.3 + L.i) * 0.06, 0.06, A.z + 0.62 + Math.sin(time * 1.7 + L.i * 2) * 0.05);
          tL.lerp(hang, smooth(L.limp));
          if (dead) { L.plant = null; L.stepping = false; }
        }
        const J = new T.Vector3(); const E = new T.Vector3();
        const maxY = o.ceiling == null ? null : o.ceiling - worldPos.y - 0.12;
        solve(A, tL, L.lens[0], L.lens[1], pose.poles[L.i], maxY, J, E);
        span(L.upper, A, J, L.lens[0]);
        span(L.lower, J, E, L.lens[1]);
        L.j0.position.copy(A); L.j1.position.copy(J); L.j2.position.copy(E);
        // a dead one's withered (thinner, all of it)
        const th = (1 - 0.42 * smooth(L.limp)) * (o.thick || 1);
        L.upper.scale.x = th; L.upper.scale.z = th; L.lower.scale.x = th; L.lower.scale.z = th;
        L.j0.scale.setScalar(th); L.j1.scale.setScalar(th); L.j2.scale.setScalar(th); L.end.scale.setScalar(th);
        // the hand / foot: flat on the floor pointing outward-forward, or flat on the glass
        if (mode === 'outside' && L.arm) {
          orient(L.end, E, new T.Vector3(L.side * 0.35, 1, 0).normalize(), new T.Vector3(0, 0, 1));
        } else if (mode === 'outside') {
          orient(L.end, E, new T.Vector3(0, 0, -1), new T.Vector3(0, 1, 0));
        } else if (mode === 'lunge' && L.arm) {
          const fw = tmp.d.subVectors(E, J).normalize();
          orient(L.end, E, fw, new T.Vector3(-L.side, 0.4, 0).normalize());
        } else {
          const fw = new T.Vector3(E.x - J.x, 0, E.z - J.z);
          if (fw.lengthSq() < 1e-4) fw.set(0, 0, -1);
          fw.normalize();
          fw.x += L.side * (L.arm ? 0.45 : 0.25); // fingers splay outward
          orient(L.end, E, fw.normalize(), new T.Vector3(0, 1, 0));
        }
      }
    },
    /** His head in world space (for the jump scare camera, and sounds). */
    headWorld(out = new T.Vector3()) { return headPivot.getWorldPosition(out); },
    dispose() {
      root.traverse((o) => { if (o.geometry && !shared.has(o.geometry)) o.geometry.dispose(); });
      if (!ghost) [skin, headSkin, toothMat, lowerToothMat, eyeMat].forEach((m) => m.dispose());
    },
  };
}
