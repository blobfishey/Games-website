// Verity — procedural textures for the office. Everything is painted in code (no image files): colour, roughness
// and a normal map derived from a height field, so surfaces react properly to your phone's light.

const TAU = Math.PI * 2;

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

function hashi(x, y, s) {
  let h = (s ^ Math.imul(x | 0, 0x27d4eb2d) ^ Math.imul(y | 0, 0x165667b1)) | 0;
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
const mod = (a, n) => ((a % n) + n) % n;
/** Tileable value noise with a lattice period. */
function vnoise(x, y, p, s) {
  const xi = Math.floor(x); const yi = Math.floor(y);
  const xf = x - xi; const yf = y - yi;
  const u = xf * xf * (3 - 2 * xf); const v = yf * yf * (3 - 2 * yf);
  const a = hashi(mod(xi, p), mod(yi, p), s); const b = hashi(mod(xi + 1, p), mod(yi, p), s);
  const c = hashi(mod(xi, p), mod(yi + 1, p), s); const d = hashi(mod(xi + 1, p), mod(yi + 1, p), s);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
/** Tileable fractal noise in [0, 1]; (x, y) in texture units 0..1. */
function fbm(x, y, period, s, oct = 4) {
  let sum = 0; let amp = 0.5; let p = period; let norm = 0;
  for (let i = 0; i < oct; i++) {
    sum += vnoise(x * p, y * p, p, s + i * 101) * amp;
    norm += amp; amp *= 0.5; p *= 2;
  }
  return sum / norm;
}
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const mix = (a, b, t) => a + (b - a) * t;
const hex = (h) => [parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255];

/** A texture being painted: colour (0..1 sRGB), height and roughness per pixel. */
class Surface {
  constructor(size, seed) {
    this.S = size;
    this.col = new Float32Array(size * size * 3);
    this.hgt = new Float32Array(size * size);
    this.rgh = new Float32Array(size * size).fill(0.8);
    this.r = rng(seed);
    this.seed = seed;
  }

  fill(c, rough = 0.8) {
    const [r, g, b] = typeof c === 'string' ? hex(c) : c;
    for (let i = 0; i < this.S * this.S; i++) { this.col[i * 3] = r; this.col[i * 3 + 1] = g; this.col[i * 3 + 2] = b; this.rgh[i] = rough; }
    return this;
  }

  /** Run fn(x, y, u, v, i) over every pixel (u, v in 0..1). */
  each(fn) {
    const S = this.S;
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) fn(x, y, x / S, y / S, y * S + x);
    return this;
  }

  set(i, r, g, b) { this.col[i * 3] = r; this.col[i * 3 + 1] = g; this.col[i * 3 + 2] = b; }

  mul(i, k) { this.col[i * 3] *= k; this.col[i * 3 + 1] *= k; this.col[i * 3 + 2] *= k; }

  blend(i, c, t) {
    this.col[i * 3] = mix(this.col[i * 3], c[0], t);
    this.col[i * 3 + 1] = mix(this.col[i * 3 + 1], c[1], t);
    this.col[i * 3 + 2] = mix(this.col[i * 3 + 2], c[2], t);
  }

  /** Draw with the 2D canvas API, then use the result's alpha as a mask: fn(ctx, S). */
  mask(fn) {
    const c = document.createElement('canvas');
    c.width = c.height = this.S;
    const g = c.getContext('2d');
    fn(g, this.S);
    const d = g.getImageData(0, 0, this.S, this.S).data;
    const m = new Float32Array(this.S * this.S);
    for (let i = 0; i < m.length; i++) m[i] = d[i * 4 + 3] / 255;
    return m;
  }

  /** Grunge: darken in patches. */
  grime(amount = 0.25, scale = 3) {
    return this.each((x, y, u, v, i) => {
      const n = fbm(u, v, scale, this.seed + 77, 5);
      this.mul(i, 1 - clamp((n - 0.45) * 2.4) * amount);
      this.rgh[i] = clamp(this.rgh[i] + clamp(n - 0.5) * 0.2);
    });
  }

  toTextures(T, opts = {}) {
    const { normal = 2, aniso = 4 } = opts;
    const S = this.S;
    const mk = (fill) => {
      const c = document.createElement('canvas');
      c.width = c.height = S;
      const g = c.getContext('2d');
      const img = g.createImageData(S, S);
      fill(img.data);
      g.putImageData(img, 0, 0);
      return c;
    };
    const colC = mk((d) => {
      for (let i = 0; i < S * S; i++) {
        d[i * 4] = clamp(this.col[i * 3]) * 255; d[i * 4 + 1] = clamp(this.col[i * 3 + 1]) * 255; d[i * 4 + 2] = clamp(this.col[i * 3 + 2]) * 255; d[i * 4 + 3] = 255;
      }
    });
    const tex = (c, srgb) => {
      const t = new T.CanvasTexture(c);
      t.colorSpace = srgb ? T.SRGBColorSpace : T.NoColorSpace;
      t.wrapS = t.wrapT = T.RepeatWrapping;
      t.anisotropy = aniso;
      return t;
    };
    const out = { map: tex(colC, true) };
    if (opts.rough !== false) {
      out.roughnessMap = tex(mk((d) => {
        for (let i = 0; i < S * S; i++) { const r = clamp(this.rgh[i]) * 255; d[i * 4] = r; d[i * 4 + 1] = r; d[i * 4 + 2] = r; d[i * 4 + 3] = 255; }
      }), false);
    }
    if (normal > 0) {
      const h = this.hgt;
      out.normalMap = tex(mk((d) => {
        for (let y = 0; y < S; y++) {
          for (let x = 0; x < S; x++) {
            const l = h[y * S + mod(x - 1, S)]; const r = h[y * S + mod(x + 1, S)];
            const u = h[mod(y - 1, S) * S + x]; const dn = h[mod(y + 1, S) * S + x];
            let nx = (l - r) * normal; let ny = (dn - u) * normal; const len = Math.hypot(nx, ny, 1);
            nx /= len; ny /= len;
            const i = (y * S + x) * 4;
            d[i] = (nx * 0.5 + 0.5) * 255; d[i + 1] = (ny * 0.5 + 0.5) * 255; d[i + 2] = (1 / len * 0.5 + 0.5) * 255; d[i + 3] = 255;
          }
        }
      }), false);
    }
    return out;
  }
}

// ------------------------------------------------------------- painters
/** Plank floor. One texture = 1.4 m square; planks are 0.14 m wide. */
function planks(s, base, opts = {}) {
  const { S } = s;
  const rows = 10;
  const pw = S / rows;
  const [br, bg, bb] = hex(base);
  const joints = [];
  for (let r = 0; r < rows; r++) {
    const list = [];
    let x = -s.r() * S;
    while (x < S) { list.push(x); x += S * (0.42 + s.r() * 0.6); }
    joints.push(list);
  }
  const tint = Array.from({ length: rows * 8 }, () => [0.82 + s.r() * 0.3, 0.92 + s.r() * 0.16]);
  return s.each((x, y, u, v, i) => {
    const row = Math.floor(y / pw);
    const inRow = y - row * pw;
    // which plank segment along x
    const js = joints[row];
    let seg = 0;
    for (let k = 0; k < js.length; k++) if (x >= mod(js[k], S)) seg = k;
    const [tk, sat] = tint[(row * 8 + seg) % tint.length];
    const grain = fbm(u * 0.25 + row * 0.37, v * 6 + seg * 0.13, 4, s.seed + row * 7 + seg, 4);
    const fine = vnoise(u * 240, v * 18 + row * 13.3, 240, s.seed + 3);
    const rings = Math.sin((grain * 9 + fine * 0.6 + v * 3) * TAU) * 0.5 + 0.5;
    let k = tk * (0.82 + rings * 0.14 + fine * 0.1);
    const gap = inRow < 1.6 || inRow > pw - 1.2;
    let jointGap = false;
    for (const jx of js) if (Math.abs(x - mod(jx, S)) < 1.1) jointGap = true;
    if (gap || jointGap) k *= 0.35;
    const warm = sat;
    s.set(i, br * k * (2 - warm), bg * k, bb * k * warm);
    s.hgt[i] = gap || jointGap ? 0 : 1 - fine * 0.08 - rings * 0.03;
    s.rgh[i] = clamp((opts.rough ?? 0.42) + fine * 0.12 + (gap ? 0.3 : 0) + vnoise(u * 9, v * 9, 9, s.seed + 9) * 0.18);
  });
}

function carpet(s, base) {
  const c = hex(base);
  return s.each((x, y, u, v, i) => {
    const f = s.r();
    const n2 = fbm(u, v, 6, s.seed, 4);
    const k = 0.78 + f * 0.22 + (n2 - 0.5) * 0.2;
    s.set(i, c[0] * k, c[1] * k, c[2] * k);
    s.hgt[i] = f * 0.6 + n2 * 0.4;
    s.rgh[i] = 0.97;
  });
}

function plaster(s, base, cracks = 0) {
  const c = hex(base);
  const crack = cracks ? s.mask((g, S) => {
    const rnd = rng(s.seed + 9);
    g.strokeStyle = '#000';
    g.lineWidth = Math.max(1, S / 700);
    for (let n = 0; n < cracks; n++) {
      let x = rnd() * S; let y = rnd() * S; let a = rnd() * TAU;
      g.beginPath();
      g.moveTo(x, y);
      for (let k = 0; k < 14; k++) { a += (rnd() - 0.5) * 1.2; x += Math.cos(a) * S * 0.02; y += Math.sin(a) * S * 0.02; g.lineTo(x, y); }
      g.stroke();
    }
  }) : null;
  return s.each((x, y, u, v, i) => {
    const n2 = fbm(u, v, 4, s.seed, 5);
    const fine = vnoise(u * 120, v * 120, 120, s.seed + 2);
    const k = 0.9 + n2 * 0.12 + fine * 0.04;
    s.set(i, c[0] * k, c[1] * k, c[2] * k);
    if (crack && crack[i] > 0.3) s.mul(i, 0.55);
    // water stains
    const w = fbm(u, v, 2, s.seed + 31, 4);
    if (w > 0.62) s.blend(i, [c[0] * 0.75, c[1] * 0.68, c[2] * 0.5], clamp((w - 0.62) * 4) * 0.5);
    s.hgt[i] = n2 * 0.6 + fine * 0.4 - (crack ? crack[i] : 0);
    s.rgh[i] = 0.88;
  });
}

function woodGrain(s, base, opts = {}) {
  const c = hex(base);
  const { rough = 0.55, scale = 1 } = opts;
  return s.each((x, y, u, v, i) => {
    const g = fbm(u * 0.3, v * 3 * scale, 3, s.seed, 4);
    const fine = vnoise(u * 300, v * 12, 300, s.seed + 2);
    const rings = Math.sin((g * 7 + v * 4 * scale) * TAU) * 0.5 + 0.5;
    const k = 0.78 + rings * 0.16 + fine * 0.12;
    s.set(i, c[0] * k, c[1] * k, c[2] * k);
    s.hgt[i] = fine * 0.3 + rings * 0.2;
    s.rgh[i] = rough + fine * 0.1;
  });
}

function fabric(s, base, opts = {}) {
  const c = hex(base);
  const { weave = 220, sheen = 0.15 } = opts;
  return s.each((x, y, u, v, i) => {
    const wv = (Math.sin(u * weave * TAU) * Math.sin(v * weave * TAU)) * 0.5 + 0.5;
    const n2 = fbm(u, v, 5, s.seed, 4);
    const k = 0.82 + wv * 0.1 + (n2 - 0.5) * 0.25;
    s.set(i, c[0] * k, c[1] * k, c[2] * k);
    s.hgt[i] = wv * 0.5;
    s.rgh[i] = 0.92 - sheen * n2;
  });
}

function marble(s) {
  return s.each((x, y, u, v, i) => {
    const n2 = fbm(u, v, 3, s.seed, 6);
    const vein = Math.abs(Math.sin((u * 2 + n2 * 3) * TAU));
    const k = 0.82 + vein * 0.12;
    s.set(i, k * 0.93, k * 0.92, k * 0.9);
    if (vein < 0.06) s.mul(i, 0.7);
    s.hgt[i] = 1;
    s.rgh[i] = 0.18;
  });
}

function metal(s, base, rough = 0.35) {
  const c = hex(base);
  return s.each((x, y, u, v, i) => {
    const brush = vnoise(u * 2, v * 400, 400, s.seed);
    const n2 = fbm(u, v, 4, s.seed + 1, 4);
    const k = 0.85 + brush * 0.1 + n2 * 0.08;
    s.set(i, c[0] * k, c[1] * k, c[2] * k);
    s.hgt[i] = brush * 0.2;
    s.rgh[i] = rough + brush * 0.1 + clamp(n2 - 0.6) * 0.5;
  });
}

function cardboard(s) {
  return s.each((x, y, u, v, i) => {
    const n2 = fbm(u, v, 6, s.seed, 4);
    const k = 0.85 + n2 * 0.2;
    s.set(i, 0.62 * k, 0.48 * k, 0.32 * k);
    if (Math.abs(v - 0.5) < 0.05) s.set(i, 0.7 * k, 0.62 * k, 0.45 * k); // tape
    s.hgt[i] = n2;
    s.rgh[i] = 0.9;
  });
}


/** Paint colours with the 2D canvas API, then copy them into the surface. Returns the pixel data. */
function canvasColor(s, draw) {
  const c = document.createElement('canvas');
  c.width = c.height = s.S;
  const g = c.getContext('2d');
  draw(g, s.S, s.r);
  const d = g.getImageData(0, 0, s.S, s.S).data;
  for (let i = 0; i < s.S * s.S; i++) s.set(i, d[i * 4] / 255, d[i * 4 + 1] / 255, d[i * 4 + 2] / 255);
  return d;
}

/** Commercial carpet tiles (0.5 m), laid in alternating directions so the pile catches the light differently. */
function carpetTiles(s, base, fleckCol) {
  const { S } = s;
  const t = S / 4; // the texture is 2 m: 4 × 4 tiles
  const c = hex(base); const f = hex(fleckCol);
  return s.each((x, y, u, v, i) => {
    const cx = Math.floor(x / t); const cy = Math.floor(y / t);
    const lx = x - cx * t; const ly = y - cy * t;
    const turned = (cx + cy) % 2 === 0;
    const rib = Math.sin(((turned ? lx : ly) / t) * TAU * 26) * 0.5 + 0.5; // tufted rows
    const fleck = hashi(x, y, s.seed);
    const n2 = fbm(u, v, 8, s.seed, 4);
    const col = fleck > 0.982 ? f : c;
    const k = 0.8 + rib * 0.1 + (n2 - 0.5) * 0.16 + (turned ? 0.035 : -0.035);
    s.set(i, col[0] * k, col[1] * k, col[2] * k);
    const seam = lx < 1.1 || ly < 1.1;
    if (seam) s.mul(i, 0.8);
    s.hgt[i] = rib * 0.45 + fleck * 0.3 - (seam ? 0.5 : 0);
    s.rgh[i] = 0.97;
  }).grime(0.12, 3);
}

/** Polished terrazzo: chips of stone in pale cement. */
function terrazzo(s) {
  canvasColor(s, (g, S, r) => {
    g.fillStyle = '#c4c2bc'; g.fillRect(0, 0, S, S);
    const cols = ['#f2f0ea', '#8e8c88', '#3a3a3c', '#b4785a', '#d8b860', '#e8e6e0', '#6a6866'];
    for (let n = 0; n < 5200; n++) {
      const x = r() * S; const y = r() * S; const rad = 1 + r() * r() * S * 0.012;
      const k = 5 + Math.floor(r() * 3);
      const pts = [];
      for (let j = 0; j < k; j++) { const a = (j / k) * TAU + r() * 0.6; const rr = rad * (0.6 + r() * 0.6); pts.push([Math.cos(a) * rr, Math.sin(a) * rr]); }
      g.fillStyle = cols[Math.floor(r() * cols.length)];
      for (const [dx, dy] of [[0, 0], [S, 0], [-S, 0], [0, S], [0, -S]]) { // wrap round the edges so it tiles
        g.beginPath();
        pts.forEach(([px, py], j) => (j ? g.lineTo(x + dx + px, y + dy + py) : g.moveTo(x + dx + px, y + dy + py)));
        g.closePath(); g.fill();
      }
    }
  });
  return s.each((x, y, u, v, i) => {
    const n2 = fbm(u, v, 4, s.seed, 4);
    s.mul(i, 0.92 + n2 * 0.12);
    s.hgt[i] = 0.5 + vnoise(u * 200, v * 200, 200, s.seed) * 0.05;
    s.rgh[i] = 0.16 + n2 * 0.12;
  });
}

/** Seamless epoxy (the lab): grey, glossy, faintly mottled, with flecks. */
function epoxy(s, base) {
  const c = hex(base);
  return s.each((x, y, u, v, i) => {
    const n2 = fbm(u, v, 3, s.seed, 5);
    const fleck = hashi(x, y, s.seed + 3) > 0.993 ? 0.75 : 1;
    const k = (0.9 + n2 * 0.14) * fleck;
    s.set(i, c[0] * k, c[1] * k, c[2] * k);
    s.hgt[i] = n2 * 0.1;
    s.rgh[i] = 0.2 + clamp(fbm(u, v, 6, s.seed + 5, 3) - 0.45) * 0.5;
  });
}

/** Bare sealed concrete: pores, trowel marks, a few cracks and stains. */
function concrete(s, base, cracks = 5) {
  plaster(s, base, cracks);
  return s.each((x, y, u, v, i) => {
    const pore = hashi(x, y, s.seed + 7) > 0.994;
    const trowel = Math.sin((u + fbm(u, v, 2, s.seed + 2, 3) * 0.4) * TAU * 6) * 0.5 + 0.5;
    s.mul(i, (pore ? 0.6 : 1) * (0.96 + trowel * 0.05));
    s.hgt[i] += pore ? -0.6 : trowel * 0.05;
    s.rgh[i] = 0.72 + trowel * 0.1;
  }).grime(0.3, 3);
}

/** Raised access floor: 0.6 m anti-static tiles, some of them perforated for the cold air. */
function raisedFloor(s) {
  const { S } = s;
  const t = S / 2;
  return s.each((x, y, u, v, i) => {
    const cx = Math.floor(x / t); const cy = Math.floor(y / t);
    const lx = x - cx * t; const ly = y - cy * t;
    const perforated = (cx + cy * 2) % 3 === 0;
    const hole = perforated && lx > 12 && ly > 12 && lx < t - 12 && ly < t - 12 && Math.hypot(mod(lx, 14) - 7, mod(ly, 14) - 7) < 3.2;
    const speck = hashi(x, y, s.seed) > 0.97 ? 0.85 : 1;
    const n2 = fbm(u, v, 6, s.seed, 3);
    const k = (0.62 + n2 * 0.06) * speck;
    s.set(i, k * 0.98, k, k * 1.03);
    const seam = lx < 2 || ly < 2;
    if (seam) s.mul(i, 0.45);
    if (hole) s.mul(i, 0.15);
    s.hgt[i] = seam || hole ? 0 : 1;
    s.rgh[i] = hole ? 0.9 : 0.55 + n2 * 0.1;
  });
}

/** Large-format tiles (floor or wall) with thin grout. tw × th in pixels. */
function bigTiles(s, base, tw, th, opts = {}) {
  const c = hex(base);
  return s.each((x, y, u, v, i) => {
    const row = Math.floor(y / th);
    const off = opts.offset && row % 2 ? tw / 2 : 0;
    const col = Math.floor((x + off) / tw);
    const lx = mod(x + off, tw); const ly = y - row * th;
    const grout = lx < 2 || ly < 2;
    const tint = 0.95 + hashi(col, row, s.seed) * 0.08;
    const n2 = fbm(u, v, 6, s.seed, 4);
    if (grout) s.set(i, c[0] * 0.62, c[1] * 0.62, c[2] * 0.6);
    else { const k = tint * (0.95 + n2 * 0.08); s.set(i, c[0] * k, c[1] * k, c[2] * k); }
    s.hgt[i] = grout ? 0 : 1;
    s.rgh[i] = grout ? 0.9 : (opts.rough ?? 0.22) + n2 * 0.1;
  }).grime(opts.grime ?? 0.12, 3);
}

/** Acoustic ceiling tiles (0.6 m, fissured) in a white T-bar grid. */
function ceilingTiles(s) {
  const { S } = s;
  const t = S / 2;
  const fiss = s.mask((g, SS) => {
    const r = rng(s.seed + 3);
    g.strokeStyle = '#000'; g.lineCap = 'round';
    for (let n = 0; n < 1600; n++) {
      let x = r() * SS; let y = r() * SS; let a = r() * TAU;
      g.lineWidth = 0.8 + r() * 1.4;
      g.beginPath(); g.moveTo(x, y);
      for (let k = 0; k < 3; k++) { a += (r() - 0.5) * 1.6; x += Math.cos(a) * 3; y += Math.sin(a) * 3; g.lineTo(x, y); }
      g.stroke();
    }
  });
  return s.each((x, y, u, v, i) => {
    const lx = mod(x, t); const ly = mod(y, t);
    const bar = Math.min(lx, t - lx, ly, t - ly) < 6;
    const n2 = fbm(u, v, 4, s.seed, 4);
    if (bar) { s.set(i, 0.9, 0.9, 0.88); s.hgt[i] = 1; s.rgh[i] = 0.35; return; }
    const k = (0.86 + n2 * 0.06) * (1 - fiss[i] * 0.25);
    s.set(i, k, k * 0.995, k * 0.97);
    s.hgt[i] = 0.6 - fiss[i] * 0.3;
    s.rgh[i] = 0.97;
  }).grime(0.1, 2);
}

/** Painted drywall: an eggshell roller texture. */
function drywall(s, base) {
  const c = hex(base);
  return s.each((x, y, u, v, i) => {
    const peel = vnoise(u * 160, v * 160, 160, s.seed) * 0.6 + vnoise(u * 60, v * 60, 60, s.seed + 1) * 0.4;
    const n2 = fbm(u, v, 3, s.seed + 2, 4);
    const k = 0.93 + peel * 0.05 + n2 * 0.05;
    s.set(i, c[0] * k, c[1] * k, c[2] * k);
    s.hgt[i] = peel * 0.4;
    s.rgh[i] = 0.78 - peel * 0.08;
  });
}

/** Perforated steel (server rack doors): a grid of round holes. */
function perforated(s, base, pitch = 9) {
  const c = hex(base);
  return s.each((x, y, u, v, i) => {
    const row = Math.floor(y / pitch);
    const off = row % 2 ? pitch / 2 : 0;
    const hx = mod(x + off, pitch) - pitch / 2; const hy = mod(y, pitch) - pitch / 2;
    const hole = Math.hypot(hx, hy) < pitch * 0.3;
    const n2 = fbm(u, v, 4, s.seed, 3);
    if (hole) { s.set(i, 0.01, 0.012, 0.015); s.hgt[i] = 0; s.rgh[i] = 1; return; }
    const k = 0.9 + n2 * 0.1;
    s.set(i, c[0] * k, c[1] * k, c[2] * k);
    s.hgt[i] = 1;
    s.rgh[i] = 0.42 + n2 * 0.1;
  });
}

/** Mesh chair backs: a fine dark woven grid. */
function meshFabric(s, base) {
  const c = hex(base);
  return s.each((x, y, u, v, i) => {
    const a = Math.abs(Math.sin(u * TAU * 90)); const b = Math.abs(Math.sin(v * TAU * 90));
    const thread = Math.max(a, b) > 0.78;
    const k = thread ? 1.1 : 0.45;
    s.set(i, c[0] * k, c[1] * k, c[2] * k);
    s.hgt[i] = thread ? 1 : 0;
    s.rgh[i] = 0.75;
  });
}

// ----------------------------------------------------------- the library
/** His skin: muted, dirty pale yellow, mottled and blotched, with faint veins, pores and fine wrinkles. */
function skin(s) {
  const base = hex('#bba071'); const dark = hex('#8a6e45'); const light = hex('#d3c196'); const blot = hex('#9f7f4e'); const vein = hex('#76807e');
  s.each((x, y, u, v, i) => {
    const n1 = fbm(u, v, 3, s.seed + 1, 5);
    const n2 = fbm(u, v, 10, s.seed + 2, 4);
    const n3 = fbm(u, v, 40, s.seed + 3, 3);
    let c = base.slice();
    const k1 = clamp((n1 - 0.5) * 2.4) * 0.5; const k2 = clamp((0.45 - n1) * 2.5) * 0.35; const k3 = clamp((n2 - 0.6) * 4) * 0.35;
    c = c.map((ch, j) => mix(mix(mix(ch, dark[j], k1), light[j], k2), blot[j], k3));
    const m = (n3 - 0.5) * 0.09;
    s.set(i, c[0] + m, c[1] + m, c[2] + m * 0.7);
    const pore = hashi(x, y, s.seed) < 0.05 ? -0.5 : 0;
    const wrinkle = Math.sin((u * 46 + n2 * 7 + v * 3) * TAU) * 0.12 * clamp((n1 - 0.35) * 3);
    s.hgt[i] = n3 * 0.7 + pore * 0.25 + wrinkle;
    s.rgh[i] = clamp(0.6 + (n2 - 0.5) * 0.3 + pore * -0.1);
  });
  const veins = s.mask((g, S) => {
    const r = rng(s.seed + 9);
    g.lineCap = 'round';
    for (let k = 0; k < 26; k++) {
      let x = r() * S; let y = r() * S; let a = r() * TAU;
      g.strokeStyle = `rgba(0,0,0,${0.25 + r() * 0.35})`;
      g.lineWidth = 0.8 + r() * 1.6;
      for (const ox of [-S, 0, S]) {
        for (const oy of [-S, 0, S]) {
          let px = x + ox; let py = y + oy; let pa = a;
          g.beginPath(); g.moveTo(px, py);
          const rr = rng(s.seed + k * 31);
          for (let st = 0; st < 22; st++) { pa += (rr() - 0.5) * 0.7; px += Math.cos(pa) * 7; py += Math.sin(pa) * 7; g.lineTo(px, py); }
          g.stroke();
        }
      }
      x = 0; y = 0; a = 0;
    }
  });
  s.each((x, y, u, v, i) => { if (veins[i] > 0) { s.blend(i, vein, veins[i] * 0.4); s.hgt[i] += veins[i] * 0.35; } });
  return s;
}

const SPECS = {
  carpetTile: { size: 1024, paint: (s) => carpetTiles(s, '#474e5c', '#c9a43a'), m: 2.0 },
  carpetDark: { size: 1024, paint: (s) => carpetTiles(s, '#2f3238', '#6a6f78'), m: 2.0 },
  terrazzo: { size: 1024, paint: terrazzo, m: 1.6 },
  walnut: { size: 1024, paint: (s) => planks(s, '#4e3020', { rough: 0.38 }), m: 1.4 },
  vinyl: { size: 1024, paint: (s) => planks(s, '#8c8072', { rough: 0.48 }), m: 1.4 },
  epoxy: { size: 512, paint: (s) => epoxy(s, '#6f7378'), m: 2.5 },
  concrete: { size: 1024, paint: (s) => concrete(s, '#8a8884', 6), m: 2.5 },
  raised: { size: 512, paint: raisedFloor, m: 1.2 },
  porcelain: { size: 1024, paint: (s) => bigTiles(s, '#b8b4ad', 256, 256), m: 1.2 },
  wallTile: { size: 1024, paint: (s) => bigTiles(s, '#dcdad4', 256, 128, { offset: true, rough: 0.12 }), m: 1.2 },
  ceilingTile: { size: 512, paint: ceilingTiles, m: 1.2 },
  paintWhite: { size: 512, paint: (s) => drywall(s, '#d6d3cb'), m: 1.5 },
  paintGrey: { size: 512, paint: (s) => drywall(s, '#7a7e86'), m: 1.5 },
  paintYellow: { size: 512, paint: (s) => drywall(s, '#d6a313'), m: 1.5 },
  paintNavy: { size: 512, paint: (s) => drywall(s, '#26324a'), m: 1.5 },
  concreteCol: { size: 1024, paint: (s) => concrete(s, '#9a9792', 2), m: 2.0 },
  oakLaminate: { size: 512, paint: (s) => woodGrain(s, '#b8966a', { rough: 0.38 }), m: 1.2 },
  whiteLaminate: { size: 256, paint: (s) => drywall(s, '#e6e4de').each((x, y, u, v, i) => { s.rgh[i] = 0.32; }), m: 1.0 },
  walnutVeneer: { size: 512, paint: (s) => woodGrain(s, '#5a3a24', { rough: 0.32 }), m: 1.0 },
  marble: { size: 512, paint: marble, m: 1.0 },
  fabricGrey: { size: 512, paint: (s) => fabric(s, '#3c4048', { weave: 240 }), m: 0.6 },
  fabricYellow: { size: 512, paint: (s) => fabric(s, '#c4951b', { weave: 240 }), m: 0.6 },
  fabricBlue: { size: 512, paint: (s) => fabric(s, '#2c3e5c', { weave: 240 }), m: 0.6 },
  fabricPartition: { size: 512, paint: (s) => fabric(s, '#5b616b', { weave: 160 }), m: 0.8 },
  mesh: { size: 512, paint: (s) => meshFabric(s, '#26282c'), m: 0.25 },
  leather: { size: 512, paint: (s) => fabric(s, '#1e1916', { weave: 40, sheen: 0.45 }).grime(0.2, 4), m: 0.8 },
  aluminium: { size: 512, paint: (s) => metal(s, '#a9adb3', 0.3), m: 1.0 },
  powderDark: { size: 512, paint: (s) => metal(s, '#2b2d32', 0.55), m: 1.0 },
  steel: { size: 512, paint: (s) => metal(s, '#8a8c90', 0.4), m: 1.0 },
  perforated: { size: 512, paint: (s) => perforated(s, '#1d1f23'), m: 0.35, stretch: false },
  cardboard: { size: 512, paint: cardboard, m: 0.8 },
  skin: { size: 512, paint: skin, m: 0.5 },
};

/**
 * Texture library: get(key) → { map, normalMap, roughnessMap, metres } (metres = real-world size of one tile,
 * for UVs). Generated on first use and cached.
 */
export class TextureLib {
  constructor(T, renderer) {
    this.T = T;
    this.aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    this.cache = new Map();
    this.seed = 1;
    this.painter = null; // (painter(id, paint) → textures: see get)
  }

  keys() { return Object.keys(SPECS); }

  get(key) {
    if (this.cache.has(key)) return this.cache.get(key);
    const spec = SPECS[key];
    if (!spec) throw new Error(`No texture "${key}"`);
    const seed = (this.seed++) * 7919 + key.length * 131;
    const paint = () => { const s = new Surface(spec.size, seed); spec.paint(s); return s.toTextures(this.T, { aniso: this.aniso, normal: 2.2 }); };
    // (painter: Run from Verity keeps what's painted between rounds and visits: its engine/texcache.js)
    const out = { ...(this.painter ? this.painter(`base:${key}:${spec.size}:${seed}`, paint) : paint()), metres: spec.m || 1, stretch: Boolean(spec.stretch) };
    this.cache.set(key, out);
    return out;
  }

  /** A canvas texture drawn with the 2D API. */
  canvas(key, size, draw, { srgb = true, repeat = false } = {}) {
    if (this.cache.has(key)) return this.cache.get(key);
    const c = document.createElement('canvas');
    c.width = Array.isArray(size) ? size[0] : size;
    c.height = Array.isArray(size) ? size[1] : size;
    draw(c.getContext('2d'), c.width, c.height, rng(key.length * 977 + c.width));
    const t = new this.T.CanvasTexture(c);
    t.colorSpace = srgb ? this.T.SRGBColorSpace : this.T.NoColorSpace;
    if (repeat) t.wrapS = t.wrapT = this.T.RepeatWrapping;
    t.anisotropy = this.aniso;
    this.cache.set(key, t);
    return t;
  }

  // ---------------------------------------------------------- specials
  /** A printout someone left: an A4 page of typed lines, with a yellow sticky note on it. */
  note() {
    return this.canvas('note', [256, 340], (g, w, h, r) => {
      g.fillStyle = '#eceae4'; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 1400; i++) { g.fillStyle = `rgba(60,60,70,${r() * 0.04})`; g.fillRect(r() * w, r() * h, 2, 2); }
      g.fillStyle = '#2a2c34'; g.font = 'bold 15px Helvetica, Arial, sans-serif, "Noto Color Emoji"'; g.fillText('BRIGHTWELL LABS · INTERNAL', 20, 32);
      g.fillStyle = '#c9a43a'; g.fillRect(20, 40, w - 40, 3);
      g.fillStyle = 'rgba(40,42,50,0.75)';
      for (let y = 62; y < h - 30; y += 12) {
        let x = 20;
        const end = w - 20 - r() * (y % 5 === 0 ? 90 : 16);
        while (x < end) { const wl = 8 + r() * 28; g.fillRect(x, y, Math.min(wl, end - x), 4); x += wl + 5; }
      }
      // the sticky note
      g.save(); g.translate(w * 0.62, h * 0.62); g.rotate(0.12);
      g.fillStyle = '#f4dc5c'; g.shadowColor = 'rgba(0,0,0,0.3)'; g.shadowBlur = 6; g.fillRect(-46, -46, 92, 92); g.shadowBlur = 0;
      g.strokeStyle = 'rgba(30,30,90,0.85)'; g.lineWidth = 2;
      for (let y = -28; y < 30; y += 13) { g.beginPath(); g.moveTo(-36, y); for (let x = -36; x < 32; x += 4) g.lineTo(x, y + Math.sin(x * 0.7 + y) * 2.5); g.stroke(); }
      g.restore();
    });
  }

  /** The company logo for the backlit sign: BRIGHTWELL and a smiley sun (white on transparent). */
  logo() {
    return this.canvas('logo', [1024, 256], (g, w, h) => {
      g.clearRect(0, 0, w, h);
      g.fillStyle = '#fff';
      g.beginPath(); g.arc(128, 128, 84, 0, TAU); g.fill();
      g.fillStyle = '#000';
      g.globalCompositeOperation = 'destination-out';
      g.beginPath(); g.ellipse(100, 108, 10, 16, 0, 0, TAU); g.ellipse(156, 108, 10, 16, 0, 0, TAU); g.fill();
      g.lineWidth = 12; g.lineCap = 'round'; g.strokeStyle = '#000';
      g.beginPath(); g.arc(128, 128, 46, 0.25 * Math.PI, 0.75 * Math.PI); g.stroke();
      g.globalCompositeOperation = 'source-over';
      g.fillStyle = '#fff';
      g.font = '600 112px "Helvetica Neue", Helvetica, Arial, sans-serif, "Noto Color Emoji"';
      g.textBaseline = 'middle';
      g.fillText('BRIGHTWELL', 250, 132);
    });
  }

  /** Posters on the walls. */
  poster(art) {
    return this.canvas(`poster-${art}`, [256, 360], (g, w, h, r) => {
      const smiley = (x, y, rad, col = '#f4c518', mood = 1) => {
        g.fillStyle = col; g.beginPath(); g.arc(x, y, rad, 0, TAU); g.fill();
        g.fillStyle = '#141414';
        g.beginPath(); g.ellipse(x - rad * 0.33, y - rad * 0.2, rad * 0.09, rad * 0.15, 0, 0, TAU); g.ellipse(x + rad * 0.33, y - rad * 0.2, rad * 0.09, rad * 0.15, 0, 0, TAU); g.fill();
        g.strokeStyle = '#141414'; g.lineWidth = rad * 0.09; g.lineCap = 'round';
        g.beginPath();
        if (mood > 0) g.arc(x, y + rad * 0.05, rad * 0.5, 0.2 * Math.PI, 0.8 * Math.PI); else g.arc(x, y + rad * 0.62, rad * 0.4, 1.2 * Math.PI, 1.8 * Math.PI);
        g.stroke();
      };
      const txt = (s, y, size, col = '#fff', weight = 700) => { g.fillStyle = col; g.font = `${weight} ${size}px "Helvetica Neue", Helvetica, Arial, sans-serif, "Noto Color Emoji"`; g.textAlign = 'center'; g.fillText(s, w / 2, y); };
      if (art === 'friends') {
        g.fillStyle = '#1d2333'; g.fillRect(0, 0, w, h);
        smiley(w / 2, 140, 78);
        txt('MEET VERITY', 262, 26, '#f4c518', 800);
        txt('Your new best friend.', 292, 16, '#e8e8f0', 400);
        txt('Always here. Always.', 318, 13, '#8a90a8', 400);
      } else if (art === 'bright') {
        g.fillStyle = '#f4c518'; g.fillRect(0, 0, w, h);
        txt('BE', 120, 70, '#1d2333', 900); txt('BRIGHT', 190, 56, '#1d2333', 900);
        txt('Brightwell Labs values', 260, 15, '#1d2333', 500); txt('honesty · teamwork · staying late', 282, 13, '#1d2333', 400);
      } else if (art === 'award') {
        g.fillStyle = '#efe9d8'; g.fillRect(0, 0, w, h);
        g.strokeStyle = '#a88a3a'; g.lineWidth = 6; g.strokeRect(10, 10, w - 20, h - 20);
        txt('EMPLOYEE OF THE MONTH', 70, 17, '#5a4a20', 800);
        smiley(w / 2, 170, 64);
        txt('VERITY', 278, 30, '#2a2a2a', 800);
        txt('every month', 306, 14, '#5a4a20', 400);
      } else if (art === 'safety') {
        g.fillStyle = '#e8e8e4'; g.fillRect(0, 0, w, h);
        g.fillStyle = '#1a7a3a'; g.fillRect(0, 0, w, 64);
        txt('IN CASE OF EMERGENCY', 40, 17, '#fff', 800);
        txt('1. Stay calm.', 120, 17, '#222', 600); txt('2. Ask Verity for help.', 160, 17, '#222', 600);
        txt('3. Do what Verity says.', 200, 17, '#222', 600); txt('4. Do not use the stairs.', 240, 17, '#222', 600);
        g.strokeStyle = 'rgba(200,30,30,0.85)'; g.lineWidth = 3; g.beginPath(); g.moveTo(30, 248); g.lineTo(w - 30, 232); g.stroke();
        txt('the stairs are the only way out', 300, 13, 'rgba(160,20,20,0.9)', 600);
      } else {
        g.fillStyle = '#121418'; g.fillRect(0, 0, w, h);
        smiley(w / 2, 150, 90, '#f4c518', 1);
        txt('SMILE :)', 290, 38, '#f4c518', 900);
        txt('he can see you', 322, 13, '#555a66', 400);
      }
      for (let i = 0; i < 900; i++) { g.fillStyle = `rgba(0,0,0,${r() * 0.05})`; g.fillRect(r() * w, r() * h, 2, 2); }
    });
  }

  /** Whiteboards: diagrams and scribbles in marker. */
  whiteboard(kind) {
    return this.canvas(`wb-${kind}`, [512, 256], (g, w, h, r) => {
      g.fillStyle = '#f1f1ee'; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 40; i++) { g.fillStyle = `rgba(120,130,150,${0.03 + r() * 0.04})`; g.beginPath(); g.ellipse(r() * w, r() * h, 30 + r() * 80, 6 + r() * 14, r() * 3, 0, TAU); g.fill(); } // ghosts of old writing
      const pen = (col, wdt = 3) => { g.strokeStyle = col; g.fillStyle = col; g.lineWidth = wdt; g.lineCap = 'round'; g.lineJoin = 'round'; };
      const hand = (s, x, y, size, col) => { g.fillStyle = col; g.font = `600 ${size}px "Marker Felt", "Comic Sans MS", "Chalkboard SE", cursive, "Noto Color Emoji"`; g.fillText(s, x, y); };
      if (kind === 'lab') {
        hand('VERITY — emotion model v3', 20, 36, 24, '#1a3a8a');
        pen('#1a3a8a');
        const boxes = [['HAPPY', 40, 80], ['LONELY', 160, 80], ['JEALOUS', 290, 80], ['???', 420, 80]];
        boxes.forEach(([t, x, y], i) => { g.strokeRect(x - 10, y - 26, 104, 40); hand(t, x, y, 18, i === 3 ? '#b02020' : '#1a3a8a'); if (i < 3) { g.beginPath(); g.moveTo(x + 96, y - 6); g.lineTo(x + 116, y - 6); g.stroke(); } });
        pen('#b02020', 4); g.beginPath(); g.ellipse(462, 74, 50, 30, 0, 0, TAU); g.stroke();
        hand('fix before launch!!', 330, 140, 20, '#b02020');
        hand('- remove "leave" option ✓', 30, 150, 17, '#1a6a2a');
        hand('- cameras: ALL floors', 30, 178, 17, '#1a6a2a');
        hand('- off switch??', 30, 206, 17, '#1a6a2a');
        pen('#1a6a2a', 2); g.beginPath(); g.moveTo(28, 200); g.lineTo(170, 210); g.stroke();
      } else {
        hand('Q4 PLAN', 20, 40, 28, '#1a3a8a');
        pen('#1a3a8a');
        g.beginPath(); g.moveTo(40, 220); g.lineTo(40, 70); g.moveTo(40, 220); g.lineTo(300, 220); g.stroke();
        pen('#1a6a2a', 4); g.beginPath(); g.moveTo(40, 200); g.lineTo(110, 170); g.lineTo(180, 140); g.lineTo(250, 80); g.stroke();
        hand('users ♥ Verity', 120, 110, 18, '#1a6a2a');
        hand('• launch to all staff', 320, 90, 17, '#222');
        hand('• Verity in every room', 320, 120, 17, '#222');
        hand('• nobody leaves early', 320, 150, 17, '#222');
        pen('#b02020', 3); g.beginPath(); g.ellipse(415, 145, 92, 18, 0, 0, TAU); g.stroke();
        hand('who wrote this?', 330, 200, 16, '#b02020');
      }
    });
  }

  /** Signs: room names and the green EXIT sign. */
  sign(text, exit = false) {
    return this.canvas(`sign-${text}`, [256, 96], (g, w, h) => {
      g.fillStyle = exit ? '#0e5a2a' : '#2a2d34'; g.fillRect(0, 0, w, h);
      g.fillStyle = exit ? '#d8ffe0' : '#e8e8ec';
      g.font = `${exit ? 800 : 600} ${exit ? 52 : 26}px "Helvetica Neue", Helvetica, Arial, sans-serif, "Noto Color Emoji"`;
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(text, w / 2 + (exit ? 18 : 0), h / 2 + 2);
      if (exit) { // the running figure
        g.strokeStyle = '#d8ffe0'; g.lineWidth = 6; g.lineCap = 'round';
        g.beginPath(); g.arc(40, 24, 6, 0, TAU); g.fill();
        g.beginPath(); g.moveTo(38, 34); g.lineTo(32, 56); g.lineTo(20, 74); g.moveTo(32, 56); g.lineTo(46, 70); g.moveTo(36, 40); g.lineTo(24, 46); g.moveTo(36, 40); g.lineTo(50, 48); g.stroke();
      }
    });
  }

  /** The label on the crate in storage. */
  crateLabel() {
    return this.canvas('crate', [256, 128], (g, w, h) => {
      g.fillStyle = '#d8c8a0'; g.fillRect(0, 0, w, h);
      g.strokeStyle = '#2a2a2a'; g.lineWidth = 4; g.strokeRect(6, 6, w - 12, h - 12);
      g.fillStyle = '#1a1a1a'; g.font = '800 26px Helvetica, Arial, sans-serif, "Noto Color Emoji"'; g.textAlign = 'center';
      g.fillText('VERITY UNIT 2', w / 2, 46);
      g.fillStyle = '#a01818'; g.font = '800 22px Helvetica, Arial, sans-serif, "Noto Color Emoji"'; g.fillText('DO NOT OPEN', w / 2, 82);
      g.fillStyle = '#1a1a1a'; g.font = '500 13px Helvetica, Arial, sans-serif, "Noto Color Emoji"'; g.fillText('THIS SIDE UP  ↑   FRAGILE', w / 2, 108);
    });
  }

  /** A vending machine's lit front: rows of snacks or bottles behind glass. */
  vending(kind) {
    return this.canvas(`vend-${kind}`, [256, 512], (g, w, h, r) => {
      g.fillStyle = '#0c0d10'; g.fillRect(0, 0, w, h);
      const cols = kind === 'drinks' ? ['#c81e2a', '#1e5ac8', '#e8e8e8', '#2aa040', '#f0a020', '#6a2ab0'] : ['#e8b020', '#c83a20', '#2a7ad0', '#40a040', '#a02a8a', '#e86a20'];
      for (let row = 0; row < 6; row++) {
        const y = 30 + row * 72;
        g.fillStyle = '#3a3c42'; g.fillRect(14, y + 52, 190, 6); // shelf
        for (let k = 0; k < 5; k++) {
          const x = 22 + k * 37;
          if (r() < 0.12) continue; // sold out
          g.fillStyle = cols[(row + k) % cols.length];
          if (kind === 'drinks') { g.fillRect(x + 6, y + 4, 22, 46); g.fillStyle = 'rgba(255,255,255,0.35)'; g.fillRect(x + 9, y + 8, 4, 38); } else {
            g.beginPath(); g.moveTo(x, y + 14); g.lineTo(x + 32, y + 10); g.lineTo(x + 30, y + 50); g.lineTo(x + 2, y + 50); g.fill();
            g.fillStyle = 'rgba(255,255,255,0.5)'; g.fillRect(x + 6, y + 24, 20, 8);
          }
        }
      }
      // the keypad column
      g.fillStyle = '#22252c'; g.fillRect(214, 0, 42, h);
      g.fillStyle = '#1aff6a'; g.fillRect(220, 60, 30, 14);
      g.fillStyle = '#9a9ca4';
      for (let i = 0; i < 12; i++) g.fillRect(220 + (i % 3) * 10, 100 + Math.floor(i / 3) * 12, 7, 8);
      g.fillStyle = '#000'; g.fillRect(220, 440, 30, 44);
      // glass glare
      const gl = g.createLinearGradient(0, 0, w, h);
      gl.addColorStop(0, 'rgba(255,255,255,0.08)'); gl.addColorStop(0.5, 'rgba(255,255,255,0)'); gl.addColorStop(0.55, 'rgba(255,255,255,0.06)'); gl.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gl; g.fillRect(0, 0, 210, h);
    });
  }

  /** A plain office wall clock face. */
  clockFace() {
    return this.canvas('clock', 256, (g, w) => {
      const c = w / 2;
      g.fillStyle = '#f4f4f0'; g.beginPath(); g.arc(c, c, c - 4, 0, TAU); g.fill();
      g.strokeStyle = '#1a1a1a';
      for (let i = 0; i < 60; i++) {
        const a = (i / 60) * TAU; const big = i % 5 === 0;
        g.lineWidth = big ? 6 : 2;
        g.beginPath(); g.moveTo(c + Math.sin(a) * (c - 14), c - Math.cos(a) * (c - 14)); g.lineTo(c + Math.sin(a) * (c - (big ? 34 : 22)), c - Math.cos(a) * (c - (big ? 34 : 22))); g.stroke();
      }
      g.fillStyle = '#1a1a1a'; g.font = '600 18px Helvetica, Arial, sans-serif, "Noto Color Emoji"'; g.textAlign = 'center'; g.fillText('BRIGHTWELL', c, c + 50);
    });
  }

  /** Keyboard keys (for the desks). */
  keyboard() {
    return this.canvas('keys', [512, 160], (g, w, h) => {
      g.fillStyle = '#1b1c20'; g.fillRect(0, 0, w, h);
      g.fillStyle = '#2e3036';
      const kw = w / 15.5;
      for (let row = 0; row < 5; row++) {
        let x = 4 + (row === 0 ? 0 : row * 6);
        while (x < w - kw) {
          const wid = row === 4 && x > w * 0.3 && x < w * 0.6 ? kw * 5 : kw - 4;
          g.fillRect(x, 6 + row * 30, wid, 25);
          x += wid + 4;
        }
      }
    });
  }

  /** The shipping label on his parcel. */
  parcelLabel() {
    return this.canvas('parcel', [512, 346], (g, w, h, r) => {
      g.fillStyle = '#f2efe6'; g.fillRect(0, 0, w, h);
      g.strokeStyle = '#1a1a1a'; g.lineWidth = 4; g.strokeRect(8, 8, w - 16, h - 16);
      // his face
      g.fillStyle = '#f2c40c'; g.beginPath(); g.arc(92, 96, 62, 0, TAU); g.fill();
      g.fillStyle = '#111';
      g.beginPath(); g.ellipse(80, 84, 5, 10, 0, 0, TAU); g.ellipse(104, 84, 5, 10, 0, 0, TAU); g.fill();
      g.strokeStyle = '#111'; g.lineWidth = 4; g.lineCap = 'round';
      g.beginPath(); g.moveTo(52, 98); g.quadraticCurveTo(92, 150, 132, 98); g.stroke();
      g.fillStyle = '#111';
      g.font = '900 64px "Helvetica Neue", Helvetica, Arial, sans-serif, "Noto Color Emoji"'; g.fillText('VERITY', 172, 104);
      g.font = '700 22px "Helvetica Neue", Helvetica, Arial, sans-serif, "Noto Color Emoji"'; g.fillText('™', 400, 70);
      g.font = '500 24px "Helvetica Neue", Helvetica, Arial, sans-serif, "Noto Color Emoji"'; g.fillText('Personal Helper Friend', 174, 140);
      g.fillRect(24, 176, w - 48, 3);
      g.font = '600 20px "Courier New", monospace, "Noto Color Emoji"';
      g.fillText('TO:  BRIGHTWELL LABS', 30, 212);
      g.fillText('     FLOOR 31 · NIGHT SHIFT', 30, 238);
      g.fillStyle = '#a01818'; g.font = '800 22px "Helvetica Neue", Helvetica, Arial, sans-serif, "Noto Color Emoji"';
      g.fillText('FRAGILE · THIS SIDE UP · DO NOT LEAVE ALONE', 30, 282);
      g.fillStyle = '#111';
      for (let x = 30; x < w - 30; x += 3) if (r() < 0.6) g.fillRect(x, 300, 2 + (r() < 0.3 ? 2 : 0), 34);
    });
  }

  /**
   * The wall of names in the lab: rows of wooden signs, "Name - X" for everyone he's taken. Returns the texture and
   * draw(list) to repaint it with the current players added ([{ name, x }]).
   */
  victimWall(canon) {
    const c = document.createElement('canvas');
    c.width = 2048; c.height = 560;
    const g = c.getContext('2d');
    const tex = new this.T.CanvasTexture(c);
    tex.colorSpace = this.T.SRGBColorSpace;
    tex.anisotropy = this.aniso;
    const draw = (players = []) => {
      const r = rng(4242);
      g.fillStyle = '#1b1a20'; g.fillRect(0, 0, c.width, c.height);
      const cols = 8; const rows = 6;
      const sw = c.width / cols; const sh = c.height / rows;
      const list = canon.map((n) => ({ name: n, x: true })).concat(players);
      for (let i = 0; i < cols * rows; i++) {
        const e = list[i];
        const cx = (i % cols) * sw; const cy = Math.floor(i / cols) * sh;
        const x0 = cx + 8 + r() * 6; const y0 = cy + 10 + r() * 6;
        const w0 = sw - 20; const h0 = sh - 22;
        if (!e) continue;
        // an oak sign: planks and grain
        g.fillStyle = '#b08850'; g.fillRect(x0, y0, w0, h0);
        for (let k = 0; k < 18; k++) { g.fillStyle = `rgba(${90 + r() * 40},${60 + r() * 20},${30},${0.12 + r() * 0.12})`; g.fillRect(x0, y0 + r() * h0, w0, 1 + r() * 2); }
        g.fillStyle = 'rgba(60,40,20,0.35)'; g.fillRect(x0, y0 + h0 / 2, w0, 2);
        g.strokeStyle = 'rgba(40,26,12,0.6)'; g.lineWidth = 3; g.strokeRect(x0, y0, w0, h0);
        g.fillStyle = '#16120c';
        g.font = `600 ${Math.round(h0 * 0.36)}px "Courier New", monospace, "Noto Color Emoji"`;
        g.textAlign = 'center'; g.textBaseline = 'middle';
        g.fillText(`${e.name.slice(0, 16)} -${e.x ? ' X' : ''}`, x0 + w0 / 2, y0 + h0 / 2 + 1);
      }
      tex.needsUpdate = true;
    };
    draw();
    return { tex, draw };
  }

  /** Your phone's light: a hot LED core and a wide, soft spill. */
  flashCookie() {
    return this.canvas('phonecookie', 256, (g, w) => {
      const c = w / 2;
      const grd = g.createRadialGradient(c, c, 0, c, c, c);
      grd.addColorStop(0, '#ffffff'); grd.addColorStop(0.12, '#f7f6f2'); grd.addColorStop(0.3, '#c9c7c2');
      grd.addColorStop(0.55, '#77756f'); grd.addColorStop(0.82, '#2a2926'); grd.addColorStop(1, '#000000');
      g.fillStyle = grd; g.fillRect(0, 0, w, w);
    }, { srgb: false });
  }

  /** The night sky over the city: clouds lit orange from below, darker straight up. */
  sky() {
    return this.canvas('sky', [2048, 512], (g, w, h, r) => {
      const sky = g.createLinearGradient(0, 0, 0, h);
      sky.addColorStop(0, '#05060a'); sky.addColorStop(0.45, '#151826'); sky.addColorStop(0.62, '#3a2c2a'); sky.addColorStop(0.7, '#4a3428'); sky.addColorStop(1, '#2a1e18');
      g.fillStyle = sky; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 70; i++) {
        const y = r() * h * 0.62;
        const glow = y / (h * 0.62);
        g.fillStyle = `rgba(${60 + glow * 90},${50 + glow * 50},${50 + glow * 30},${0.05 + r() * 0.08})`;
        for (const dx of [0, w, -w]) { g.beginPath(); g.ellipse(r() * w + dx, y, 80 + r() * 260, 10 + r() * 34, 0, 0, TAU); g.fill(); }
      }
    }, { repeat: true });
  }
}

// Painting helpers, shared with Run from Verity's Backrooms textures (public/games/runfromverity/engine/textures.js).
export { Surface, fbm, vnoise, hashi, hex, ceilingTiles, cardboard, metal, fabric, carpet, drywall, concrete, skin, canvasColor, planks, woodGrain, marble, bigTiles, plaster };
