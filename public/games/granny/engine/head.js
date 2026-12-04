// Granny — her head, built for close-ups.
//
// The shape is a signed-distance sculpture: skull, jaw, brow, cheekbones, nose, lips, chin and eyelids. A ball of
// rays is shrink-wrapped onto it, with most of the vertices spent on the face. Real eyeballs sit behind the lids.
// The skin is painted as a front view (like a photograph) and projected straight on, with a normal map for pores
// and fine lines.
//
// Head space: metres, face toward −z, y up, origin between the eyes. The head group puts that at HEAD_Y.

const PI = Math.PI;
export const HEAD_Y = 0.13;
export const EYE = { x: 0.031, y: 0, z: -0.068, r: 0.0125 };
export const HEAD_CENTER = [0, -0.005, 0.004]; // the rays start here
const FW = 0.17; const FH = 0.25; const FY = -0.015; // the window the skin texture covers: x ±FW/2, y FY ± FH/2

// ------------------------------------------------------------------ the sculpture
const len3 = (x, y, z) => Math.sqrt(x * x + y * y + z * z);
/** Ellipsoid at the origin (a close approximation of the distance). */
function ell(x, y, z, rx, ry, rz) {
  const k0 = len3(x / rx, y / ry, z / rz);
  const k1 = len3(x / (rx * rx), y / (ry * ry), z / (rz * rz));
  return k1 > 0 ? (k0 * (k0 - 1)) / k1 : -Math.min(rx, ry, rz);
}
function capsule(x, y, z, ax, ay, az, bx, by, bz, r) {
  const px = x - ax; const py = y - ay; const pz = z - az;
  const qx = bx - ax; const qy = by - ay; const qz = bz - az;
  const h = Math.max(0, Math.min(1, (px * qx + py * qy + pz * qz) / (qx * qx + qy * qy + qz * qz)));
  return len3(px - qx * h, py - qy * h, pz - qz * h) - r;
}
const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; };
const smax = (a, b, k) => -smin(-a, -b, k);

/**
 * The eye opening seen from the front: where two circles overlap. The upper lid is an arc of one, the lower lid
 * an arc of the other. `open` > 1 is a wider, whites-showing stare.
 */
function lidParams(open) {
  const top = 0.0071 * open; const bot = -0.0055 * open; const hw = 0.0128; const cy = 0.0006;
  const a = (hw * hw + cy * cy - top * top) / (2 * (top - cy));
  const b = (hw * hw + cy * cy - bot * bot) / (2 * (cy - bot));
  return { a, ra: top + a, b, rb: b - bot, hw, cy };
}
const TILT = 0.07; // outer corners a little higher than the inner ones
function lid(L, lx, ly, lz) {
  const y = ly - lx * TILT;
  return Math.max(Math.hypot(lx, y + L.a) - L.ra, Math.hypot(lx, y - L.b) - L.rb, lz - 0.003);
}

const STILL = { key: 'still', scream: false, L: lidParams(1) };
const SCREAM = { key: 'scream', scream: true, L: lidParams(1.32) };

const mouthCarve = (x, y, z) => ell(x, y + 0.078, z + 0.092, 0.0185, 0.026, 0.042);

function sdf(x, y, z, v) {
  const ax = Math.abs(x);
  let d = ell(x, y - 0.02, z - 0.012, 0.072, 0.092, 0.095); // cranium
  d = smin(d, ell(x, y + 0.045, z + 0.035, 0.055, 0.068, 0.06), 0.02); // face and jaw
  d = smax(d, Math.min((y + 0.108) * -0.88 + (z + 0.075) * 0.476, -z), 0.012); // the flat underside of the jaw
  if (z > -0.006) return d; // the features below (and their blending) don't reach this far back
  d = smin(d, ell(x, y - 0.045, z + 0.04, 0.055, 0.045, 0.045), 0.02); // forehead
  d = smin(d, ell(x, y - 0.022, z + 0.072, 0.056, 0.011, 0.02), 0.012); // brow ridge
  d = smin(d, ell(ax - 0.042, y + 0.006, z + 0.054, 0.019, 0.013, 0.027), 0.014); // cheekbones
  d = smax(d, -ell(ax - 0.048, y + 0.043, z + 0.078, 0.016, 0.02, 0.012), 0.012); // hollow cheeks
  d = smax(d, -ell(ax - 0.066, y - 0.026, z + 0.048, 0.006, 0.016, 0.014), 0.01); // temples
  d = smin(d, ell(x, y + 0.095, z + 0.079, 0.021, 0.014, 0.012), 0.016); // chin
  // nose: bridge, tip, wings, nostrils
  d = smin(d, capsule(x, y, z, 0, 0.004, -0.0845, 0, -0.033, -0.1045, 0.0058), 0.008);
  d = smin(d, len3(x, y + 0.0355, z + 0.1015) - 0.0079, 0.008);
  d = smin(d, len3(ax - 0.0112, y + 0.0415, z + 0.0915) - 0.0062, 0.006);
  d = smax(d, -ell(ax - 0.006, y + 0.0458, z + 0.0965, 0.0034, 0.0018, 0.0032), 0.002);
  // lips
  d = smin(d, ell(x, y + 0.0598, z + 0.0885, 0.0225, 0.0052, 0.0078), 0.006);
  d = smin(d, ell(x, y + 0.0702, z + 0.0868, 0.02, 0.006, 0.0084), 0.006);
  if (v.scream) d = smax(d, -mouthCarve(x, y, z), 0.005); // the mouth, gaping
  else d = smax(d, -ell(x, y + 0.0651, z + 0.1, 0.0235, 0.0011, 0.012), 0.0025); // where the lips meet
  // eyelids: skin over each eyeball, with the opening cut through it
  const ex = ax - EYE.x; const ey = y - EYE.y; const ez = z - EYE.z;
  d = smin(d, len3(ex, ey, ez) - (EYE.r + 0.0022), 0.004);
  return smax(d, -lid(v.L, ex, ey, ez), 0.0012);
}

/** How far out from HEAD_CENTER the skin is along a direction (the outermost crossing). */
function cast(dx, dy, dz, v) {
  const [cx, cy, cz] = HEAD_CENTER;
  const at = (t) => sdf(cx + dx * t, cy + dy * t, cz + dz * t, v);
  let t = 0.16; let prev = t;
  for (let i = 0; i < 240 && t > 0.01; i++) {
    const d = at(t);
    if (d < 0) break;
    prev = t;
    t -= Math.max(0.0003, d * 0.7);
  }
  let lo = Math.max(t, 0.01); let hi = prev;
  for (let i = 0; i < 10; i++) { const m = (lo + hi) / 2; if (at(m) < 0) lo = m; else hi = m; }
  return (lo + hi) / 2;
}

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

const geoCache = new Map();
/** The head mesh: group 0 is skin (the painted face), group 1 is scalp under the hair, group 2 the inside of an open mouth. */
function headGeometry(T, v) {
  if (geoCache.has(v.key)) return geoCache.get(v.key);
  const NU = 160; const NV = 120;
  const us = spread(NU, (s) => 1 + 3.2 * Math.exp(-((((s - 0.5) * 2 * PI) / 0.8) ** 2)));
  const vs = spread(NV, (t) => 1 + 2.6 * Math.exp(-(((t * PI - 1.72) / 0.62) ** 2)));
  const pos = new Float32Array((NU + 1) * (NV + 1) * 3);
  const uv = new Float32Array((NU + 1) * (NV + 1) * 2);
  let k = 0;
  for (let j = 0; j <= NV; j++) {
    const th = vs[j] * PI; const st = Math.sin(th); const ct = Math.cos(th);
    for (let i = 0; i <= NU; i++) {
      const lon = (us[i] - 0.5) * 2 * PI;
      const dx = st * Math.sin(lon); const dy = ct; const dz = -st * Math.cos(lon);
      const t = cast(dx, dy, dz, v);
      const x = HEAD_CENTER[0] + dx * t; const y = HEAD_CENTER[1] + dy * t; const z = HEAD_CENTER[2] + dz * t;
      pos[k * 3] = x; pos[k * 3 + 1] = y; pos[k * 3 + 2] = z;
      uv[k * 2] = 0.5 + x / FW; uv[k * 2 + 1] = 0.5 + (y - FY) / FH;
      k++;
    }
  }
  const skinIdx = []; const scalpIdx = []; const mouthIdx = [];
  for (let j = 0; j < NV; j++) {
    for (let i = 0; i < NU; i++) {
      const a = j * (NU + 1) + i; const b = a + NU + 1; const c = b + 1; const d = a + 1;
      const cx = (pos[a * 3] + pos[c * 3]) / 2; const cy = (pos[a * 3 + 1] + pos[c * 3 + 1]) / 2; const cz = (pos[a * 3 + 2] + pos[c * 3 + 2]) / 2;
      const mouth = v.scream && Math.abs(mouthCarve(cx, cy, cz)) < 0.0012; // inside the open mouth
      (mouth ? mouthIdx : (cz > -0.02 && cy > -0.035) || cz > 0.03 ? scalpIdx : skinIdx).push(a, d, b, d, c, b);
    }
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.BufferAttribute(pos, 3));
  g.setAttribute('uv', new T.BufferAttribute(uv, 2));
  g.setIndex(skinIdx.concat(scalpIdx, mouthIdx));
  g.addGroup(0, skinIdx.length, 0);
  g.addGroup(skinIdx.length, scalpIdx.length, 1);
  if (mouthIdx.length) g.addGroup(skinIdx.length + scalpIdx.length, mouthIdx.length, 2);
  g.computeVertexNormals();
  geoCache.set(v.key, g);
  return g;
}

// For the hair: keep strands on (and off) her skin.
export function headRay(dx, dy, dz) { return cast(dx, dy, dz, STILL); }
export function skinDistance(x, y, z) { return sdf(x, y, z, STILL); }

// ------------------------------------------------------------------ painting
/** The eye opening's outline in head space: upper lid inner → outer corner, then lower lid back. s = side (±1). */
function lensOutline(s, L, n = 18) {
  const at = (lx, y) => [s * (EYE.x + lx), EYE.y + y + lx * TILT];
  const pa = Math.asin(Math.min(1, L.hw / L.ra)); const pb = Math.asin(Math.min(1, L.hw / L.rb));
  const up = []; const lo = [];
  for (let i = 0; i <= n; i++) {
    const f = -pa + (2 * pa * i) / n;
    up.push(at(L.ra * Math.sin(f), -L.a + L.ra * Math.cos(f)));
  }
  for (let i = 0; i <= n; i++) {
    const f = pb - (2 * pb * i) / n;
    lo.push(at(L.rb * Math.sin(f), L.b - L.rb * Math.cos(f)));
  }
  return { up, lo };
}

function painter(g, W, H) {
  const X = (x) => (0.5 + x / FW) * W; const Y = (y) => (0.5 - (y - FY) / FH) * H;
  const SX = W / FW; const SY = H / FH;
  return {
    X, Y, SX, SY,
    blob(x, y, rx, ry, rgb, a) {
      g.save(); g.translate(X(x), Y(y)); g.scale(rx * SX, ry * SY);
      const gr = g.createRadialGradient(0, 0, 0, 0, 0, 1);
      gr.addColorStop(0, `rgba(${rgb},${a})`); gr.addColorStop(1, `rgba(${rgb},0)`);
      g.fillStyle = gr; g.beginPath(); g.arc(0, 0, 1, 0, PI * 2); g.fill(); g.restore();
    },
    path(pts, close = false) {
      g.beginPath();
      pts.forEach(([x, y], i) => (i ? g.lineTo(X(x), Y(y)) : g.moveTo(X(x), Y(y))));
      if (close) g.closePath();
    },
    /** A short stroke from (x, y) in direction ang (radians, 0 = +x, π/2 = up), len metres, slight curl. */
    hair(x, y, ang, len, curl = 0) {
      const mx = x + Math.cos(ang) * len * 0.5; const my = y + Math.sin(ang) * len * 0.5;
      const ex = x + Math.cos(ang + curl) * len; const ey = y + Math.sin(ang + curl) * len;
      g.beginPath(); g.moveTo(X(x), Y(y)); g.quadraticCurveTo(X(mx), Y(my), X(ex), Y(ey)); g.stroke();
    },
  };
}

/** Pale, bloodless skin with dark hollows round the eyes, cracked lips and the hairline. */
function paintSkin(g, W, H, r, v) {
  const P = painter(g, W, H);
  const { X, Y, blob } = P;
  g.fillStyle = 'rgb(152,141,135)'; g.fillRect(0, 0, W, H);
  for (let i = 0; i < 1600; i++) { // mottling, cool and warm
    const s = 0.002 + r() * 0.01;
    blob((r() - 0.5) * FW, FY + (r() - 0.5) * FH, s, s * (0.7 + r() * 0.6), r() < 0.55 ? '122,108,116' : '196,186,176', 0.05 + r() * 0.06);
  }
  for (let i = 0; i < 9000; i++) { // freckle-fine speckle
    g.fillStyle = r() < 0.5 ? 'rgba(110,92,96,0.16)' : 'rgba(205,196,188,0.12)';
    g.fillRect(r() * W, r() * H, 1.5, 1.5);
  }
  for (const s of [-1, 1]) {
    blob(s * 0.058, 0.02, 0.022, 0.045, '118,118,134', 0.28); // grey-blue temples
    blob(s * 0.045, -0.078, 0.028, 0.032, '112,106,118', 0.24); // and jaw
    blob(s * 0.04, -0.03, 0.02, 0.016, '150,120,124', 0.12); // the last of the colour in her cheeks
  }
  blob(0, 0.048, 0.05, 0.022, '186,172,150', 0.14); // forehead, a little yellow
  for (let i = 0; i < 26; i++) { // age spots
    const s = r() < 0.5 ? -1 : 1;
    blob(s * (0.02 + r() * 0.045), -0.03 + r() * 0.09, 0.002 + r() * 0.003, 0.002 + r() * 0.003, '128,96,74', 0.25 + r() * 0.25);
  }
  blob(0, -0.125, 0.06, 0.03, '104,96,104', 0.4); // under the jaw

  // veins showing through: temples, eyelids, forehead
  g.lineCap = 'round';
  const vein = (x, y, ang, n, w) => {
    g.strokeStyle = `rgba(86,98,140,${0.1 + r() * 0.1})`; g.lineWidth = w;
    g.beginPath(); g.moveTo(X(x), Y(y));
    for (let i = 0; i < n; i++) {
      ang += (r() - 0.5) * 0.9; x += Math.cos(ang) * 0.0035; y += Math.sin(ang) * 0.0035;
      g.lineTo(X(x), Y(y));
      if (r() < 0.15 && w > 0.8) { g.stroke(); vein(x, y, ang + (r() < 0.5 ? 0.9 : -0.9), n - i - 1, w * 0.6); g.strokeStyle = `rgba(86,98,140,${0.1 + r() * 0.1})`; g.lineWidth = w; g.beginPath(); g.moveTo(X(x), Y(y)); }
    }
    g.stroke();
  };
  for (const s of [-1, 1]) {
    vein(s * 0.06, 0.005, PI / 2 + s * 0.4, 9, 2.2);
    vein(s * 0.045, 0.045, PI / 2 + s * 0.2, 6, 1.6);
    vein(s * 0.04, 0.012, s > 0 ? 0 : PI, 4, 1.1);
  }

  // eyes: sunken, bruised-looking hollows all round
  for (const s of [-1, 1]) {
    const ex = s * EYE.x;
    blob(ex, 0.001, 0.027, 0.02, '86,62,74', 0.5);
    blob(ex - s * 0.004, -0.0125, 0.018, 0.0085, '74,50,62', 0.55); // under-eye
    blob(s * 0.0165, 0.002, 0.0075, 0.0095, '66,44,52', 0.5); // inner corner, by the nose
    blob(ex + s * 0.002, 0.0125, 0.018, 0.0055, '92,68,78', 0.4); // lid crease
  }

  // nose: a little redness at the wings and the tip; nostrils
  for (const s of [-1, 1]) {
    blob(s * 0.0115, -0.0415, 0.0065, 0.0055, '140,104,108', 0.2);
    blob(s * 0.006, -0.0462, 0.0032, 0.0017, '62,38,42', 0.6);
  }
  blob(0, -0.0375, 0.0075, 0.007, '150,116,118', 0.1);
  // philtrum
  blob(0, -0.052, 0.0045, 0.006, '120,100,106', 0.25);

  // lips: pale, faintly blue, dry and cracked
  const upper = [[-0.0228, -0.0648], [-0.016, -0.0608], [-0.0085, -0.0562], [-0.0038, -0.0563], [0, -0.0577], [0.0038, -0.0563], [0.0085, -0.0562], [0.016, -0.0608], [0.0228, -0.0648]];
  const line = [[0.0228, -0.0648], [0.012, -0.0653], [0, -0.0657], [-0.012, -0.0653], [-0.0228, -0.0648]];
  const lower = [[-0.0228, -0.0648], [-0.017, -0.0706], [-0.0085, -0.0752], [0, -0.0761], [0.0085, -0.0752], [0.017, -0.0706], [0.0228, -0.0648]];
  P.path(upper.concat(line)); g.fillStyle = 'rgb(122,102,108)'; g.fill();
  P.path(lower.concat(line.slice().reverse())); g.fillStyle = 'rgb(130,108,113)'; g.fill();
  blob(0, -0.071, 0.011, 0.0035, '150,128,132', 0.25); // the lower lip catches the light
  g.strokeStyle = 'rgba(70,46,52,0.6)'; g.lineWidth = 1;
  for (let i = 0; i < 60; i++) { // cracks
    const x = (r() - 0.5) * 0.04; const top = r() < 0.5;
    const y0 = top ? -0.0575 - r() * 0.006 : -0.0665 - r() * 0.008;
    g.beginPath(); g.moveTo(X(x), Y(y0)); g.lineTo(X(x + (r() - 0.5) * 0.001), Y(y0 - 0.0015 - r() * 0.0025)); g.stroke();
  }
  if (v.scream) {
    // the open mouth: dark all the way in (its teeth are real geometry, see makeHead)
    // (the inside walls of the mouth project onto its rim, so the dark runs right out to the edge)
    g.save(); g.translate(X(0), Y(-0.078)); g.scale(0.0195 * P.SX, 0.0272 * P.SY);
    const m = g.createRadialGradient(0, 0.15, 0, 0, 0, 1);
    m.addColorStop(0, '#000'); m.addColorStop(0.75, '#070102'); m.addColorStop(1, '#1e0709');
    g.fillStyle = m; g.beginPath(); g.arc(0, 0, 1, 0, PI * 2); g.fill(); g.restore();
  } else {
    P.path(line); g.strokeStyle = 'rgba(48,26,32,0.95)'; g.lineWidth = 2.2; g.stroke();
    for (const s of [-1, 1]) blob(s * 0.0232, -0.0652, 0.003, 0.002, '50,30,34', 0.7); // mouth corners
  }

  // the eyes themselves: wet pink inside (seen at the corners), reddened lower rims, dark lash lines
  for (const s of [-1, 1]) {
    const { up, lo } = lensOutline(s, v.L);
    P.path(up.concat(lo), true); g.fillStyle = 'rgb(126,58,64)'; g.fill();
    blob(s * (EYE.x - v.L.hw + 0.002), EYE.y + v.L.cy, 0.003, 0.0022, '196,112,116', 0.95); // the caruncle
    P.path(lo); g.strokeStyle = 'rgba(158,86,92,0.9)'; g.lineWidth = 3.5; g.stroke();
    // upper lid crease, following the lid
    P.path(up.map(([x, y], i) => [x, y + 0.0042 * Math.sin((i / (up.length - 1)) * PI) + 0.0012])); g.strokeStyle = 'rgba(74,52,60,0.45)'; g.lineWidth = 2; g.stroke();
    P.path(up); g.strokeStyle = 'rgba(22,15,15,0.95)'; g.lineWidth = 4.5; g.stroke();
    // lashes: denser and longer toward the outer corner
    g.lineWidth = 1.2;
    for (let i = 0; i < 70; i++) {
      const f = Math.sqrt(r()); const k = Math.min(up.length - 2, Math.floor(f * (up.length - 1)));
      const [x, y] = up[k];
      const ang = PI / 2 + s * (-0.3 - f * 0.9) + (r() - 0.5) * 0.3;
      g.strokeStyle = `rgba(18,12,12,${0.55 + r() * 0.4})`;
      P.hair(x, y, ang, 0.0016 + f * 0.0022 + r() * 0.0008, -s * 0.25);
    }
    g.lineWidth = 0.9;
    for (let i = 0; i < 22; i++) {
      const k = 2 + Math.floor(r() * (lo.length - 4)); const [x, y] = lo[k];
      g.strokeStyle = `rgba(30,20,20,${0.3 + r() * 0.3})`;
      P.hair(x, y, -PI / 2 + s * 0.4 + (r() - 0.5) * 0.4, 0.0008 + r() * 0.0012);
    }
    // brows: thin and sparse, hair by hair
    const brow = (t) => [s * (0.012 + t * 0.042), 0.0195 + Math.sin(Math.min(1, t * 1.35) * PI * 0.5) * 0.0075 - Math.max(0, t - 0.74) * 0.026];
    for (let i = 0; i < 170; i++) {
      const t = r(); const [bx, by] = brow(t);
      const th = 0.0042 * (1 - t * 0.7);
      const y = by + (r() - 0.5) * th;
      const ang = t < 0.18 ? PI / 2 + s * -0.25 : (s > 0 ? 0.35 - t * 0.45 : PI - 0.35 + t * 0.45);
      g.strokeStyle = r() < 0.6 ? `rgba(${150 + r() * 40},${145 + r() * 38},${138 + r() * 34},${0.35 + r() * 0.45})` : `rgba(${60 + r() * 20},${54 + r() * 16},${50 + r() * 14},${0.3 + r() * 0.4})`;
      g.lineWidth = 1 + r() * 0.8;
      P.hair(bx, y, ang + (r() - 0.5) * 0.35, 0.0028 + r() * 0.003, -s * 0.15);
    }
  }

  // hair: everything above the hairline, parted in the middle
  const hl = [[-0.09, -0.03], [-0.071, -0.022], [-0.065, 0.012], [-0.061, 0.04], [-0.05, 0.059], [-0.032, 0.0685], [-0.012, 0.0735], [0, 0.0745]];
  const outline = hl.concat(hl.slice(0, -1).reverse().map(([x, y]) => [-x, y])).concat([[0.09, 0.2], [-0.09, 0.2]]);
  P.path(outline, true); g.fillStyle = '#6e6a64'; g.fill();
  g.save(); P.path(outline, true); g.clip();
  for (let i = 0; i < 900; i++) { // strands sweeping down and out from the parting
    const s = r() < 0.5 ? -1 : 1;
    let x = s * r() * 0.004; let y = 0.075 + r() * 0.12;
    g.strokeStyle = r() < 0.5 ? `rgba(196,190,182,${0.25 + r() * 0.3})` : `rgba(64,60,56,${0.3 + r() * 0.3})`;
    g.lineWidth = 0.8 + r() * 1.2;
    g.beginPath(); g.moveTo(X(x), Y(y));
    const drop = 0.4 + r() * 0.5;
    for (let k = 0; k < 10; k++) { x += s * 0.009; y -= 0.009 * drop * (k / 4); g.lineTo(X(x), Y(y)); }
    g.stroke();
  }
  g.restore();
  // the parting: a thin line of scalp
  g.strokeStyle = 'rgba(150,132,124,0.8)'; g.lineWidth = 3;
  g.beginPath(); g.moveTo(X(0), Y(0.0745)); for (let y = 0.08; y < 0.2; y += 0.006) g.lineTo(X((r() - 0.5) * 0.0007), Y(y)); g.stroke();
  // fine hairs breaking up the hairline
  g.lineWidth = 0.9;
  for (let i = 0; i < 420; i++) {
    const k = Math.floor(r() * (outline.length - 3));
    const [x0, y0] = outline[k]; const [x1, y1] = outline[k + 1];
    if (y0 > 0.1 || y1 > 0.1) continue;
    const f = r(); const x = x0 + (x1 - x0) * f; const y = y0 + (y1 - y0) * f;
    const ang = Math.atan2(-(x1 - x0), y1 - y0); // outward, into the skin
    g.strokeStyle = `rgba(150,145,138,${0.25 + r() * 0.45})`;
    P.hair(x, y, ang + PI + (r() - 0.5) * 0.6, 0.002 + r() * 0.004);
  }
}

/** Height for the normal map: pores, fine lines round the eyes and forehead, nose-to-mouth folds, cracked lips. */
function paintHeight(g, W, H, r) {
  const P = painter(g, W, H);
  const { X, Y } = P;
  g.fillStyle = 'rgb(128,128,128)'; g.fillRect(0, 0, W, H);
  for (let i = 0; i < 30000; i++) { // pores
    const x = (r() - 0.5) * 0.1; const y = -0.09 + r() * 0.16;
    g.fillStyle = `rgba(70,70,70,${0.2 + r() * 0.3})`; g.fillRect(X(x), Y(y), 1.4, 1.2);
  }
  g.lineCap = 'round';
  const crease = (pts, w, a) => { P.path(pts); g.strokeStyle = `rgba(60,60,60,${a})`; g.lineWidth = w; g.stroke(); };
  for (let k = 0; k < 5; k++) { // forehead
    const y = 0.034 + k * 0.007 + (r() - 0.5) * 0.002;
    crease([[-0.036, y + 0.001], [-0.012, y - 0.0012], [0.01, y + 0.0005], [0.035, y - 0.001]], 2.6, 0.55);
  }
  for (const s of [-1, 1]) {
    for (let k = 0; k < 3; k++) { // crow's feet
      const a = -0.35 + k * 0.32;
      const x0 = s * 0.046; const y0 = 0.002;
      crease([[x0, y0], [x0 + s * Math.cos(a) * 0.012, y0 + Math.sin(a) * 0.012]], 2.0, 0.6);
    }
    crease([[s * 0.022, -0.0125], [s * 0.031, -0.0155], [s * 0.041, -0.0125]], 2.4, 0.6); // under the eye
    crease([[s * 0.02, -0.018], [s * 0.031, -0.022], [s * 0.044, -0.017]], 2.0, 0.45);
    crease([[s * 0.017, -0.044], [s * 0.022, -0.054], [s * 0.026, -0.064], [s * 0.028, -0.072]], 3.6, 0.7); // nose to mouth
    crease([[s * 0.025, -0.07], [s * 0.026, -0.082], [s * 0.022, -0.094]], 3.0, 0.5); // marionette lines
    for (let k = 0; k < 4; k++) crease([[s * (0.003 + k * 0.004), -0.0545], [s * (0.0035 + k * 0.004), -0.0505]], 1.4, 0.45); // lines above the lip
    crease([[s * 0.012, 0.016], [s * 0.016, 0.009]], 2.6, 0.55); // a frown line
  }
  for (let i = 0; i < 70; i++) { // lips
    const x = (r() - 0.5) * 0.04; const y0 = r() < 0.5 ? -0.0575 - r() * 0.006 : -0.0665 - r() * 0.008;
    crease([[x, y0], [x + (r() - 0.5) * 0.001, y0 - 0.0015 - r() * 0.0025]], 1.2, 0.5);
  }
}

/** Normal map from paintHeight (tangent space: +x = u, +y = v, which is up the canvas). */
function paintNormal(g, W, H, r) {
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  paintHeight(c.getContext('2d'), W, H, r);
  const h = c.getContext('2d').getImageData(0, 0, W, H).data;
  const out = g.createImageData(W, H); const o = out.data;
  const k = 2.2 / 255;
  const at = (x, y) => h[(Math.min(H - 1, Math.max(0, y)) * W + Math.min(W - 1, Math.max(0, x))) * 4];
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const du = (at(x + 1, y) - at(x - 1, y)) * k; const dv = (at(x, y - 1) - at(x, y + 1)) * k;
      const il = 1 / Math.sqrt(du * du + dv * dv + 1);
      const i = (y * W + x) * 4;
      o[i] = (-du * il * 0.5 + 0.5) * 255; o[i + 1] = (-dv * il * 0.5 + 0.5) * 255; o[i + 2] = (il * 0.5 + 0.5) * 255; o[i + 3] = 255;
    }
  }
  g.putImageData(out, 0, 0);
}

/** Eyeball: an equirectangular map with the iris at u = 0.75 (which faces −z on a default SphereGeometry). */
function paintEye(g, w, h, r) {
  g.fillStyle = '#bdb09c'; g.fillRect(0, 0, w, h);
  const cx = w * 0.75; const cy = h * 0.5; const ir = w * 0.077;
  const sh = g.createRadialGradient(cx, cy, ir, cx, cy, w * 0.3); // a little darker away from the front
  sh.addColorStop(0, 'rgba(0,0,0,0)'); sh.addColorStop(1, 'rgba(80,60,50,0.4)');
  g.fillStyle = sh; g.fillRect(0, 0, w, h);
  g.lineCap = 'round';
  for (let i = 0; i < 60; i++) { // bloodshot: veins creeping in from the corners
    const side = r() < 0.5 ? -1 : 1;
    let x = cx + side * (ir * 1.5 + r() * w * 0.12); let y = cy + (r() - 0.5) * h * 0.5;
    g.strokeStyle = `rgba(${150 + r() * 50},${34 + r() * 30},${34 + r() * 24},${0.25 + r() * 0.5})`;
    g.lineWidth = 0.6 + r() * 1.4;
    g.beginPath(); g.moveTo(x, y);
    for (let k = 0; k < 9; k++) { x -= side * (3 + r() * 6); y += (r() - 0.5) * 7; g.lineTo(x, y); if (Math.abs(x - cx) < ir * 1.12) break; }
    g.stroke();
  }
  const ig = g.createRadialGradient(cx, cy, ir * 0.3, cx, cy, ir);
  ig.addColorStop(0, '#3a3029'); ig.addColorStop(0.65, '#251d18'); ig.addColorStop(1, '#0c0908');
  g.fillStyle = ig; g.beginPath(); g.arc(cx, cy, ir, 0, PI * 2); g.fill();
  for (let i = 0; i < 220; i++) { // iris fibres
    const a = r() * PI * 2; const r0 = ir * (0.42 + r() * 0.1); const r1 = ir * (0.7 + r() * 0.27); const a1 = a + (r() - 0.5) * 0.12;
    g.strokeStyle = r() < 0.5 ? `rgba(96,84,72,${0.12 + r() * 0.2})` : `rgba(12,8,7,${0.2 + r() * 0.3})`;
    g.lineWidth = 0.6 + r() * 0.9;
    g.beginPath(); g.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0); g.lineTo(cx + Math.cos(a1) * r1, cy + Math.sin(a1) * r1); g.stroke();
  }
  g.strokeStyle = 'rgba(10,7,6,0.85)'; g.lineWidth = ir * 0.12; g.beginPath(); g.arc(cx, cy, ir * 0.95, 0, PI * 2); g.stroke();
  g.fillStyle = '#050404'; g.beginPath(); g.arc(cx, cy, ir * 0.47, 0, PI * 2); g.fill(); // wide pupil: it's dark
}

/**
 * Build her head: { group, mesh, dispose }. group goes in the figure's head group (it sits at HEAD_Y).
 * opts.scream: the jump-scare face — mouth gaping, lids pulled wide, eyes gone black.
 */
export function makeHead(T, lib, opts = {}) {
  const v = opts.scream ? SCREAM : STILL;
  const group = new T.Group();
  group.position.y = HEAD_Y;
  const skinMap = lib.canvas(`granny-skin-${v.key}`, 1024, (g, w, h, r) => paintSkin(g, w, h, r, v));
  const normalMap = lib.canvas('granny-skin-normal', 1024, paintNormal, { srgb: false });
  const skin = new T.MeshStandardMaterial({ map: skinMap, normalMap, roughness: 0.56 });
  skin.normalScale.set(0.55, 0.55);
  const scalp = new T.MeshStandardMaterial({ color: 0x5e5a55, roughness: 0.88 });
  const mouth = new T.MeshStandardMaterial({ color: 0x0b0304, roughness: 0.3 });
  const mesh = new T.Mesh(headGeometry(T, v), [skin, scalp, mouth]);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  group.add(mesh);
  const eyeMat = v.scream
    ? new T.MeshPhysicalMaterial({ color: 0x020101, roughness: 0.1, clearcoat: 1, clearcoatRoughness: 0.015 })
    : new T.MeshPhysicalMaterial({ map: lib.canvas('granny-eye', [512, 256], paintEye), roughness: 0.32, clearcoat: 1, clearcoatRoughness: 0.03 });
  const eyeGeo = new T.SphereGeometry(EYE.r, 40, 28);
  for (const s of [-1, 1]) {
    const eye = new T.Mesh(eyeGeo, eyeMat);
    eye.position.set(s * EYE.x, EYE.y, EYE.z);
    eye.rotation.y = -s * 0.045; // a fraction wall-eyed: never quite looking at you
    group.add(eye);
  }
  const extra = [];
  if (v.scream) {
    // upper teeth, just behind the lip, on a curve
    const toothMat = new T.MeshStandardMaterial({ color: 0xb9ab90, roughness: 0.38 });
    const toothGeo = new T.CapsuleGeometry(0.0019, 0.0042, 3, 8);
    toothGeo.scale(1, 1, 0.62);
    extra.push(toothMat, toothGeo);
    [[0, 0.0022, 1.2], [1, 0.0022, 1.2], [-1, 0.0063, 1], [1, 0.0063, 1], [-1, 0.0101, 1.15], [1, 0.0101, 1.15], [-1, 0.0136, 0.95], [1, 0.0136, 0.95]].forEach(([sx, ax, len], i) => {
      const t = new T.Mesh(toothGeo, toothMat);
      const x = (i < 2 ? (i === 0 ? -1 : 1) : sx) * ax;
      t.position.set(x, -0.0566 - (len - 1) * 0.002, -0.0895 + (ax / 0.014) ** 2 * 0.0075);
      t.scale.set(1, len, 1);
      t.rotation.y = x * 22; // follow the curve of the jaw
      group.add(t);
    });
  }
  return {
    group,
    mesh,
    dispose() { eyeGeo.dispose(); [skin, scalp, mouth, eyeMat, ...extra].forEach((m) => m.dispose()); },
  };
}
