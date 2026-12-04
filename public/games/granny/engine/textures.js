// Granny — procedural textures. Everything is painted in code (no image files): colour, roughness and a
// normal map derived from a height field, so surfaces react properly to the flashlight.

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

function tilesChecker(s) {
  const { S } = s;
  const n = 6; const t = S / n; // 6 tiles across (0.3 m each, texture = 1.8 m)
  return s.each((x, y, u, v, i) => {
    const cx = Math.floor(x / t); const cy = Math.floor(y / t);
    const lx = x - cx * t; const ly = y - cy * t;
    const grout = lx < 2 || ly < 2;
    const white = (cx + cy) % 2 === 0;
    const n2 = fbm(u, v, 6, s.seed, 4);
    const c = white ? [0.86, 0.85, 0.8] : [0.08, 0.08, 0.085];
    const k = 0.92 + n2 * 0.12;
    if (grout) s.set(i, 0.42, 0.4, 0.36); else s.set(i, c[0] * k, c[1] * k, c[2] * k);
    s.hgt[i] = grout ? 0 : 1;
    s.rgh[i] = grout ? 0.95 : 0.18 + n2 * 0.25;
  }).grime(0.35, 4);
}

function hexTiles(s) {
  const { S } = s;
  const R = S / 20;
  const w = Math.sqrt(3) * R;
  return s.each((x, y, u, v, i) => {
    // nearest hex centre
    const row = Math.round(y / (1.5 * R));
    let best = Infinity;
    for (let dr = -1; dr <= 1; dr++) {
      const rr = row + dr;
      const off = mod(rr, 2) ? w / 2 : 0;
      const col = Math.round((x - off) / w);
      for (let dc = -1; dc <= 1; dc++) {
        const cx = (col + dc) * w + off; const cy = rr * 1.5 * R;
        const d = Math.hypot(x - cx, y - cy);
        if (d < best) best = d;
      }
    }
    const edge = best > R * 0.82;
    const n2 = fbm(u, v, 8, s.seed, 3);
    if (edge) s.set(i, 0.5, 0.5, 0.47); else s.set(i, 0.88 + n2 * 0.06, 0.88 + n2 * 0.06, 0.85 + n2 * 0.05);
    s.hgt[i] = edge ? 0 : 1;
    s.rgh[i] = edge ? 0.9 : 0.15;
  }).grime(0.3, 3);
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

/** Wallpaper with a repeated ornament (damask / floral / stripes) + seams + ageing. */
function wallpaper(s, base, ink, kind) {
  const { S } = s;
  const b = hex(base); const k = hex(ink);
  const m = s.mask((g) => {
    g.fillStyle = '#000';
    const cell = S / 2;
    if (kind === 'damask') {
      for (let cy = -1; cy < 3; cy++) {
        for (let cx = -1; cx < 3; cx++) {
          const ox = cx * cell + (cy % 2 ? cell / 2 : 0); const oy = cy * cell;
          g.save();
          g.translate(ox + cell / 2, oy + cell / 2);
          for (const side of [1, -1]) {
            g.save();
            g.scale(side, 1);
            g.beginPath();
            g.moveTo(0, -cell * 0.42);
            g.bezierCurveTo(cell * 0.16, -cell * 0.3, cell * 0.06, -cell * 0.12, cell * 0.2, -cell * 0.05);
            g.bezierCurveTo(cell * 0.34, cell * 0.02, cell * 0.3, cell * 0.24, cell * 0.12, cell * 0.22);
            g.bezierCurveTo(cell * 0.2, cell * 0.32, cell * 0.08, cell * 0.42, 0, cell * 0.44);
            g.lineTo(0, -cell * 0.42);
            g.fill();
            g.beginPath();
            g.ellipse(cell * 0.3, -cell * 0.3, cell * 0.05, cell * 0.11, 0.6, 0, TAU);
            g.fill();
            g.restore();
          }
          g.globalCompositeOperation = 'destination-out';
          g.beginPath();
          g.ellipse(0, 0, cell * 0.07, cell * 0.16, 0, 0, TAU);
          g.fill();
          g.globalCompositeOperation = 'source-over';
          g.restore();
        }
      }
    } else if (kind === 'floral') {
      const rnd = rng(s.seed + 5);
      for (let n = 0; n < 60; n++) {
        const x = rnd() * S; const y = rnd() * S;
        for (const [dx, dy] of [[0, 0], [S, 0], [-S, 0], [0, S], [0, -S]]) {
          g.save();
          g.translate(x + dx, y + dy);
          for (let p = 0; p < 5; p++) {
            g.rotate(TAU / 5);
            g.beginPath();
            g.ellipse(S * 0.012, 0, S * 0.012, S * 0.006, 0, 0, TAU);
            g.fill();
          }
          g.restore();
        }
      }
    } else if (kind === 'stripe') {
      for (let x = 0; x < S; x += S / 8) { g.fillRect(x, 0, S / 26, S); g.fillRect(x + S / 16, 0, S / 90, S); }
    } else if (kind === 'pinstripe') {
      for (let x = 0; x < S; x += S / 24) g.fillRect(x, 0, Math.max(1, S / 400), S);
    }
  });
  return s.each((x, y, u, v, i) => {
    const n2 = fbm(u, v, 3, s.seed, 5);
    const paper = 0.94 + vnoise(u * 180, v * 180, 180, s.seed + 1) * 0.06;
    const t = m[i] * 0.85;
    s.set(i, mix(b[0], k[0], t) * paper, mix(b[1], k[1], t) * paper, mix(b[2], k[2], t) * paper);
    // seams every half texture, stains, darker near the bottom
    const seam = Math.abs(mod(x, S / 2)) < 1.2 ? 0.8 : 1;
    const stain = clamp((fbm(u, v, 2, s.seed + 40, 4) - 0.6) * 3) * 0.25;
    s.mul(i, seam * (1 - stain) * (0.92 + n2 * 0.12));
    s.hgt[i] = t * 0.5 + paper * 0.5;
    s.rgh[i] = 0.75 - t * 0.25;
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

function subwayTile(s) {
  const { S } = s;
  const rowsN = 16; const th = S / rowsN; const tw = th * 2;
  return s.each((x, y, u, v, i) => {
    const row = Math.floor(y / th);
    const off = row % 2 ? tw / 2 : 0;
    const lx = mod(x + off, tw); const ly = y - row * th;
    const grout = lx < 2 || ly < 2;
    const n2 = fbm(u, v, 8, s.seed, 3);
    if (grout) s.set(i, 0.55, 0.54, 0.5); else s.set(i, 0.9 + n2 * 0.05, 0.9 + n2 * 0.05, 0.88 + n2 * 0.04);
    const bevel = Math.min(lx, tw - lx, ly, th - ly);
    s.hgt[i] = grout ? 0 : clamp(bevel / 5);
    s.rgh[i] = grout ? 0.9 : 0.12;
  }).grime(0.28, 3);
}

function peeling(s) {
  wallpaper(s, '#c9b77a', '#a8955a', 'floral');
  const plasterC = [0.78, 0.75, 0.68];
  return s.each((x, y, u, v, i) => {
    const p = fbm(u, v, 3, s.seed + 50, 5);
    if (p > 0.58) {
      s.set(i, plasterC[0], plasterC[1], plasterC[2]);
      s.mul(i, 0.85 + vnoise(u * 60, v * 60, 60, s.seed) * 0.15);
      s.hgt[i] = 0.2;
    } else if (p > 0.55) { s.mul(i, 0.6); s.hgt[i] = 1.2; } // curled edge
    const mold = fbm(u, v, 5, s.seed + 60, 4);
    if (mold > 0.66 && v > 0.4) s.blend(i, [0.18, 0.2, 0.12], clamp((mold - 0.66) * 5) * 0.6);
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

function paintedWood(s, base) {
  woodGrain(s, '#9a7a52');
  const c = hex(base);
  return s.each((x, y, u, v, i) => {
    const chip = fbm(u, v, 8, s.seed + 11, 5);
    const n2 = vnoise(u * 90, v * 90, 90, s.seed);
    if (chip < 0.7) {
      const k = 0.93 + n2 * 0.07;
      s.set(i, c[0] * k, c[1] * k, c[2] * k);
      s.hgt[i] = 1 + n2 * 0.05;
      s.rgh[i] = 0.5;
    }
  }).grime(0.18, 4);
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

function brick(s) {
  const { S } = s;
  const rowsN = 12; const bh = S / rowsN; const bw = bh * 2.6;
  return s.each((x, y, u, v, i) => {
    const row = Math.floor(y / bh);
    const off = row % 2 ? bw / 2 : 0;
    const bx = Math.floor((x + off) / bw);
    const lx = mod(x + off, bw); const ly = y - row * bh;
    const mortar = lx < 3 || ly < 3;
    const n2 = fbm(u, v, 8, s.seed, 4);
    const t = hashi(bx, row, s.seed);
    const soot = clamp(1 - v * 1.3) * 0.0 + clamp((fbm(u, v, 2, s.seed + 3, 3) - 0.4) * 2) * 0.5;
    if (mortar) s.set(i, 0.42, 0.4, 0.36);
    else s.set(i, (0.45 + t * 0.15) * (0.85 + n2 * 0.3), (0.2 + t * 0.06) * (0.85 + n2 * 0.3), (0.15 + t * 0.04) * (0.85 + n2 * 0.3));
    s.mul(i, 1 - soot * 0.6);
    s.hgt[i] = mortar ? 0 : 0.8 + n2 * 0.2;
    s.rgh[i] = 0.9;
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

function rug(s, kind) {
  const { S } = s;
  const pal = {
    persian: ['#5a1414', '#1d2a4a', '#b08a4a', '#2a1a10'],
    persian2: ['#1e3a3a', '#6a1a1a', '#c0a060', '#141414'],
    runner: ['#4a1010', '#2a2a40', '#a08040', '#1a1010'],
    plain: ['#5a5a62', '#4a4a52', '#6a6a72', '#3a3a40'],
  }[kind].map(hex);
  return s.each((x, y, u, v, i) => {
    const bx = Math.min(u, 1 - u); const by = Math.min(v, 1 - v);
    const b = Math.min(bx, by);
    let c = pal[0];
    if (kind !== 'plain') {
      if (b < 0.03) c = pal[3];
      else if (b < 0.09) c = (Math.floor((u + v) * 60) % 2) ? pal[2] : pal[1];
      else if (b < 0.11) c = pal[2];
      else {
        const cu = u - 0.5; const cv = v - 0.5;
        const r = Math.hypot(cu * 1.4, cv);
        const petal = Math.sin(Math.atan2(cv, cu) * 8) * 0.03;
        if (r < 0.12 + petal) c = pal[1];
        else if (r < 0.15 + petal) c = pal[2];
        else if ((Math.floor(u * 22) + Math.floor(v * 22)) % 7 === 0) c = pal[1];
      }
    }
    const n2 = fbm(u, v, 5, s.seed, 4);
    const pile = 0.85 + s.r() * 0.15;
    const wear = 1 - clamp((fbm(u, v, 2, s.seed + 9, 3) - 0.55) * 2) * 0.3;
    const k = pile * (0.85 + n2 * 0.2) * wear;
    s.set(i, c[0] * k, c[1] * k, c[2] * k);
    s.hgt[i] = pile;
    s.rgh[i] = 0.97;
  });
}

// ----------------------------------------------------------- the library
const SPECS = {
  oak: { size: 1024, paint: (s) => planks(s, '#7a5432'), m: 1.4 },
  oakDusty: { size: 1024, paint: (s) => planks(s, '#7e6a56', { rough: 0.7 }).grime(0.3, 3), m: 1.4 },
  walnut: { size: 1024, paint: (s) => planks(s, '#4e3020', { rough: 0.38 }), m: 1.4 },
  checker: { size: 1024, paint: tilesChecker, m: 1.8 },
  hexTile: { size: 1024, paint: hexTiles, m: 1.2 },
  carpetGrey: { size: 512, paint: (s) => carpet(s, '#585862'), m: 1.0 },
  damaskGreen: { size: 1024, paint: (s) => wallpaper(s, '#2c3d30', '#3e5442', 'damask'), m: 1.06 },
  damaskRed: { size: 1024, paint: (s) => wallpaper(s, '#4a1618', '#6a2526', 'damask'), m: 1.06 },
  stripe: { size: 1024, paint: (s) => wallpaper(s, '#b9b393', '#7c8667', 'stripe'), m: 1.06 },
  paintCream: { size: 512, paint: (s) => plaster(s, '#cfc4a6', 6).grime(0.25, 3), m: 1.6 },
  navy: { size: 1024, paint: (s) => wallpaper(s, '#1c2236', '#2c3450', 'pinstripe'), m: 1.06 },
  floral: { size: 1024, paint: (s) => wallpaper(s, '#8f8468', '#5e5240', 'floral'), m: 1.06 },
  floralBeige: { size: 1024, paint: (s) => wallpaper(s, '#b7a888', '#8c6e64', 'floral'), m: 1.06 },
  paleBlue: { size: 512, paint: (s) => plaster(s, '#8e9aa4', 4), m: 1.6 },
  tileWall: { size: 1024, paint: subwayTile, m: 1.2 },
  peeling: { size: 1024, paint: peeling, m: 1.06 },
  ceiling: { size: 512, paint: (s) => plaster(s, '#cdc9c0', 10), m: 2.0 },
  woodDark: { size: 512, paint: (s) => woodGrain(s, '#3a2416', { rough: 0.45 }), m: 1.0 },
  woodMid: { size: 512, paint: (s) => woodGrain(s, '#6e4a2c', { rough: 0.5 }), m: 1.0 },
  woodBlack: { size: 512, paint: (s) => woodGrain(s, '#161210', { rough: 0.35 }), m: 1.0 },
  painted: { size: 512, paint: (s) => paintedWood(s, '#d8d2c2'), m: 1.0 },
  paintedDark: { size: 512, paint: (s) => paintedWood(s, '#2b2f2a'), m: 1.0 },
  brick: { size: 1024, paint: brick, m: 1.2 },
  marble: { size: 512, paint: marble, m: 1.0 },
  velvetRed: { size: 512, paint: (s) => fabric(s, '#4a0f14', { weave: 300, sheen: 0.35 }), m: 0.6 },
  velvetGreen: { size: 512, paint: (s) => fabric(s, '#1e3326', { weave: 300, sheen: 0.35 }), m: 0.6 },
  leather: { size: 512, paint: (s) => fabric(s, '#4a2c1a', { weave: 40, sheen: 0.4 }).grime(0.3, 4), m: 0.8 },
  linen: { size: 512, paint: (s) => fabric(s, '#b9b1a3', { weave: 260 }), m: 0.8 },
  sheet: { size: 512, paint: (s) => fabric(s, '#cfc8b8', { weave: 200 }).grime(0.35, 3), m: 1.2 },
  steel: { size: 512, paint: (s) => metal(s, '#8a8c90', 0.4), m: 1.0 },
  brass: { size: 512, paint: (s) => metal(s, '#9c7a3c', 0.3), m: 0.5 },
  enamel: { size: 512, paint: (s) => metal(s, '#d8d6cc', 0.25).grime(0.25, 3), m: 1.0 },
  porcelain: { size: 256, paint: (s) => s.fill('#e6e4dc', 0.12).grime(0.12, 3), m: 1.0 },
  cardboard: { size: 512, paint: cardboard, m: 0.8 },
  rugPersian: { size: 1024, paint: (s) => rug(s, 'persian'), stretch: true },
  rugPersian2: { size: 1024, paint: (s) => rug(s, 'persian2'), stretch: true },
  rugRunner: { size: 1024, paint: (s) => rug(s, 'runner'), stretch: true },
  rugPlain: { size: 512, paint: (s) => rug(s, 'plain'), stretch: true },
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
  }

  keys() { return Object.keys(SPECS); }

  get(key) {
    if (this.cache.has(key)) return this.cache.get(key);
    const spec = SPECS[key];
    if (!spec) throw new Error(`No texture "${key}"`);
    const s = new Surface(spec.size, (this.seed++) * 7919 + key.length * 131);
    spec.paint(s);
    const out = { ...s.toTextures(this.T, { aniso: this.aniso, normal: 2.2 }), metres: spec.m || 1, stretch: Boolean(spec.stretch) };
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
  /** A diary page: aged paper with lines of handwriting. */
  page() {
    return this.canvas('page', [256, 340], (g, w, h, r) => {
      const grd = g.createLinearGradient(0, 0, w, h);
      grd.addColorStop(0, '#e9e1cc'); grd.addColorStop(1, '#d6c9a8');
      g.fillStyle = grd; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 2200; i++) { g.fillStyle = `rgba(90,70,40,${r() * 0.05})`; g.fillRect(r() * w, r() * h, 2, 2); }
      g.strokeStyle = 'rgba(30,25,40,0.82)';
      g.lineWidth = 1.3;
      for (let y = 34; y < h - 24; y += 15) {
        let x = 20 + r() * 6;
        const end = w - 18 - r() * (y > h - 60 ? 120 : 20);
        g.beginPath();
        g.moveTo(x, y);
        while (x < end) {
          const wl = 6 + r() * 16;
          for (let k = 0; k < wl; k += 2) g.lineTo(x + k, y + Math.sin((x + k) * 0.9 + r()) * 2.6 - (r() < 0.1 ? 5 : 0));
          x += wl + 5;
          g.moveTo(x, y);
        }
        g.stroke();
      }
      // a coffee ring and torn-ish edge shading
      g.strokeStyle = 'rgba(110,70,30,0.18)'; g.lineWidth = 5;
      g.beginPath(); g.arc(w * 0.72, h * 0.8, 26, 0, TAU); g.stroke();
      const v = g.createRadialGradient(w / 2, h / 2, w * 0.3, w / 2, h / 2, w * 0.8);
      v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(70,50,20,0.35)');
      g.fillStyle = v; g.fillRect(0, 0, w, h);
    });
  }

  /** Book spines for shelves. */
  books() {
    return this.canvas('books', [512, 256], (g, w, h, r) => {
      g.fillStyle = '#120c08'; g.fillRect(0, 0, w, h);
      const cols = ['#5a1a1a', '#1a2a4a', '#2a3a1a', '#4a3a1a', '#3a1a3a', '#6a5a3a', '#1a1a1a', '#5a4030', '#2a4040', '#7a6a50'];
      for (const [y0, y1] of [[0, 126], [130, 256]]) {
        let x = 0;
        while (x < w) {
          const bw = 8 + r() * 16; const bh = (y1 - y0) * (0.72 + r() * 0.28);
          const c = cols[Math.floor(r() * cols.length)];
          g.fillStyle = c;
          g.fillRect(x, y1 - bh, bw - 1, bh);
          g.fillStyle = 'rgba(255,255,255,0.08)'; g.fillRect(x + 1, y1 - bh, 2, bh);
          g.fillStyle = 'rgba(200,170,90,0.6)';
          if (r() < 0.6) { g.fillRect(x + 1, y1 - bh + 8, bw - 3, 2); g.fillRect(x + 1, y1 - 12, bw - 3, 2); }
          x += bw;
        }
      }
    });
  }

  painting(style) {
    return this.canvas(`painting-${style}`, [256, 320], (g, w, h, r) => {
      const oil = () => { for (let i = 0; i < 1600; i++) { g.fillStyle = `rgba(${r() * 40},${r() * 30},${r() * 20},0.05)`; g.fillRect(r() * w, r() * h, 3, 3); } };
      if (style === 'landscape' || style === 'sea') {
        const sky = g.createLinearGradient(0, 0, 0, h);
        sky.addColorStop(0, style === 'sea' ? '#2a3038' : '#3a3a30'); sky.addColorStop(0.55, style === 'sea' ? '#4a5048' : '#5a5040'); sky.addColorStop(1, '#1a1a14');
        g.fillStyle = sky; g.fillRect(0, 0, w, h);
        g.fillStyle = style === 'sea' ? '#1c262a' : '#202418';
        g.beginPath(); g.moveTo(0, h * 0.62);
        for (let x = 0; x <= w; x += 16) g.lineTo(x, h * 0.6 + Math.sin(x * 0.05) * 12 + r() * 6);
        g.lineTo(w, h); g.lineTo(0, h); g.fill();
        if (style === 'sea') { g.strokeStyle = 'rgba(200,200,190,0.25)'; for (let i = 0; i < 30; i++) { g.beginPath(); const y = h * 0.62 + r() * h * 0.35; g.moveTo(r() * w, y); g.lineTo(r() * w, y + 2); g.stroke(); } }
        else { g.fillStyle = '#121410'; g.fillRect(w * 0.7, h * 0.3, 6, h * 0.3); g.beginPath(); g.arc(w * 0.71, h * 0.3, 30, 0, TAU); g.fill(); }
      } else if (style === 'cover' || style === 'cover2') {
        g.fillStyle = style === 'cover' ? '#14161c' : '#2a1010'; g.fillRect(0, 0, w, h);
        g.fillStyle = '#d8d0c0'; g.textAlign = 'center';
        g.font = 'bold 30px Georgia, serif, "Noto Color Emoji"';
        const [a, b] = style === 'cover' ? ['THE', 'STILLNESS'] : ['BEFORE', 'SHE WAKES'];
        g.fillText(a, w / 2, 80); g.fillText(b, w / 2, 116);
        g.font = 'italic 18px Georgia, serif, "Noto Color Emoji"'; g.fillText('a novel', w / 2, 150);
        g.font = 'bold 20px Georgia, serif, "Noto Color Emoji"'; g.fillText('M. CRAWFORD', w / 2, h - 30);
        g.fillStyle = 'rgba(220,210,190,0.15)'; g.beginPath(); g.ellipse(w / 2, h * 0.62, 40, 60, 0, 0, TAU); g.fill();
      } else {
        // portraits — the 'granny' one is the lady of the house: pale face, long grey hair
        const bg = g.createRadialGradient(w / 2, h * 0.35, 10, w / 2, h / 2, h * 0.7);
        bg.addColorStop(0, '#3a3226'); bg.addColorStop(1, '#0e0c0a');
        g.fillStyle = bg; g.fillRect(0, 0, w, h);
        const hairCol = style === 'granny' ? '#8f8a84' : '#100c0a';
        g.fillStyle = hairCol;
        g.beginPath(); g.ellipse(w / 2, h * 0.5, 70, 110, 0, 0, TAU); g.fill(); // hair
        g.fillStyle = style === 'granny' ? '#c8b8a8' : '#8a7a68';
        g.beginPath(); g.ellipse(w / 2, h * 0.4, 38, 50, 0, 0, TAU); g.fill(); // face
        g.fillStyle = hairCol;
        g.fillRect(w / 2 - 44, h * 0.28, 22, 120); g.fillRect(w / 2 + 22, h * 0.28, 22, 120);
        g.fillStyle = style === 'granny' ? '#1a1214' : '#2a2018';
        g.beginPath(); g.ellipse(w / 2 - 14, h * 0.38, 7, 4, 0, 0, TAU); g.ellipse(w / 2 + 14, h * 0.38, 7, 4, 0, 0, TAU); g.fill();
        g.fillStyle = '#5a3a3a'; g.fillRect(w / 2 - 9, h * 0.47, 18, 3);
        g.fillStyle = style === 'granny' ? '#d8d0c4' : '#3a3a40';
        g.beginPath(); g.moveTo(w / 2 - 60, h); g.quadraticCurveTo(w / 2, h * 0.55, w / 2 + 60, h); g.fill(); // shoulders
      }
      oil();
    });
  }

  /** Night outside: sky, distant tree line, wet lawn. Seen through the windows. */
  night() {
    return this.canvas('night', [2048, 512], (g, w, h, r) => {
      const sky = g.createLinearGradient(0, 0, 0, h);
      sky.addColorStop(0, '#05070c'); sky.addColorStop(0.55, '#121a26'); sky.addColorStop(0.62, '#0b0f14'); sky.addColorStop(1, '#030405');
      g.fillStyle = sky; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 40; i++) {
        g.fillStyle = `rgba(80,90,110,${0.05 + r() * 0.07})`;
        g.beginPath(); g.ellipse(r() * w, r() * h * 0.45, 60 + r() * 160, 14 + r() * 30, 0, 0, TAU); g.fill();
      }
      g.fillStyle = '#020304';
      g.beginPath(); g.moveTo(0, h * 0.62);
      for (let x = 0; x <= w; x += 6) {
        const tree = Math.sin(x * 0.013) * 18 + Math.sin(x * 0.051) * 10 + (r() < 0.12 ? -r() * 50 : 0);
        g.lineTo(x, h * 0.56 + tree);
      }
      g.lineTo(w, h); g.lineTo(0, h); g.fill();
      for (let i = 0; i < 18; i++) { // bare trees
        const x = r() * w; const base = h * 0.62; const th = 60 + r() * 140;
        g.strokeStyle = '#010101'; g.lineWidth = 3 + r() * 4;
        g.beginPath(); g.moveTo(x, base); g.lineTo(x + (r() - 0.5) * 20, base - th); g.stroke();
        for (let b = 0; b < 6; b++) { const y = base - th * (0.4 + r() * 0.6); g.lineWidth = 1 + r() * 2; g.beginPath(); g.moveTo(x, y); g.lineTo(x + (r() - 0.5) * 80, y - 20 - r() * 40); g.stroke(); }
      }
    }, { repeat: true });
  }

  /** The flashlight's projected pattern: hot centre, a soft ring, a dim halo (like a real reflector). */
  flashCookie() {
    return this.canvas('flashcookie', 256, (g, w) => {
      const c = w / 2;
      const grd = g.createRadialGradient(c, c, 0, c, c, c);
      grd.addColorStop(0, '#ffffff'); grd.addColorStop(0.18, '#f4f1ea'); grd.addColorStop(0.32, '#b9b4ab');
      grd.addColorStop(0.42, '#d8d3ca'); grd.addColorStop(0.5, '#6a6660'); grd.addColorStop(0.85, '#1e1c1a'); grd.addColorStop(1, '#000000');
      g.fillStyle = grd; g.fillRect(0, 0, w, w);
      for (let i = 0; i < 6; i++) { // faint lens imperfections
        g.strokeStyle = `rgba(0,0,0,${0.04 + i * 0.01})`; g.lineWidth = 2;
        g.beginPath(); g.arc(c + 3, c - 2, w * (0.1 + i * 0.07), 0, TAU); g.stroke();
      }
    }, { srgb: false });
  }

  /** A lock of long, lank grey hair on a transparent background: thick down the middle, single strands at the edges. */
  hair() {
    return this.canvas('hair', [128, 512], (g, w, h, r) => {
      g.clearRect(0, 0, w, h);
      g.lineCap = 'round';
      for (let i = 0; i < 230; i++) {
        const c = (r() + r() + r()) / 3; // clustered toward the middle
        const x = w * (0.04 + c * 0.92); const edge = Math.abs(c - 0.5) * 2;
        const wave = 1 + r() * 5; const ph = r() * 6;
        const lit = r() < 0.18;
        // grey and white, with a few darker strands left
        const v = lit ? 205 + r() * 35 : r() < 0.15 ? 70 + r() * 30 : 140 + r() * 50;
        g.strokeStyle = `rgba(${v},${v * 0.97},${v * 0.93},${(lit ? 0.6 + r() * 0.4 : 0.55 + r() * 0.45) * (1 - edge * 0.45)})`;
        g.lineWidth = 0.5 + r() * (1.3 - edge * 0.6);
        g.beginPath(); g.moveTo(x, 0);
        const len = h * (0.55 + r() * 0.45) * (1 - edge * 0.25);
        for (let y = 0; y < len; y += 8) g.lineTo(x + Math.sin(y * 0.018 + ph) * wave + (y / h) * (c - 0.5) * 10, y);
        g.stroke();
      }
    });
  }

  /** Her nightgown: dirty off-white cotton with stains toward the hem. */
  gown() {
    if (this.cache.has('gown')) return this.cache.get('gown');
    const s = new Surface(512, 4242);
    fabric(s, '#a8a196', { weave: 180 });
    s.each((x, y, u, v, i) => {
      const dirt = clamp((v - 0.6) * 2.2) * (0.5 + fbm(u, v, 4, 99, 4) * 0.6);
      s.blend(i, [0.42, 0.38, 0.3], dirt * 0.6);
      const fold = Math.sin(u * TAU * 12 + fbm(u, v, 2, 5, 3) * 6) * 0.5 + 0.5;
      s.hgt[i] += fold * 1.5;
      s.mul(i, 0.85 + fold * 0.15);
    });
    const out = { ...s.toTextures(this.T, { aniso: this.aniso, normal: 3 }), metres: 1 };
    this.cache.set('gown', out);
    return out;
  }
}
