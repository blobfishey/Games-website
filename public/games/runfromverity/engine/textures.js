// Run from Verity — the Backrooms, painted in code (no image files). Level 0: mono-yellow wallpaper with its faint
// chevron stripe, water-stained and peeling at the seams; old, damp mustard carpet; a yellowed drop ceiling with
// brown water rings. Level 1: painted concrete block, discoloured and stained, a grey band along the bottom; polished
// concrete floors; a raw concrete slab overhead; pillars with worn hazard stripes; wooden crates. Level 2: filthy
// tunnel concrete, chalky, streaked black from the leaks, spalled down to the brick in places; rusty pipes. Level 3:
// sooty brick and dusty concrete. Level 5: mahogany-red damask with gold over dark panelling, a red-and-gold hotel
// carpet, cream plaster, a marble ballroom floor, panelled doors. The warehouse (floor 2 of a run): corrugated steel
// cladding over a block dado, sealed concrete with tyre marks, a ribbed roof deck, plywood crates, pallets,
// shrink-wrapped loads, roller shutters, painted steel columns. Plus the fluorescent panels, cardboard boxes, and
// the signs and labels on things. Each surface has colour, roughness and a normal map from a height field, like the
// office in Verity (whose painters this borrows).
//
// Every level's textures go by the same names (wall, floor, ceiling, and whatever else it needs), so the code that
// builds the level asks for 'wall' and gets this level's.

import {
  Surface, TextureLib, fbm, vnoise, hashi, hex, ceilingTiles, cardboard, metal, rng, woodGrain, marble, plaster,
} from '../../verity/engine/textures.js';
import { mapOf } from './maps/index.js';
import { painter } from './texcache.js';

const TAU = Math.PI * 2;
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const mix = (a, b, t) => a + (b - a) * t;
const mod = (a, n) => ((a % n) + n) % n;
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };

/** Water stains: irregular, soft blotches with a faint tide line (several overlapping blobs), wrapped so the
 *  texture still tiles. */
function stainMask(s, count, seed, yMin = 0, yMax = 1) {
  return s.mask((g, S) => {
    const r = rng(s.seed + seed);
    for (let k = 0; k < count; k++) {
      const x = r() * S; const y = S * (yMin + r() * (yMax - yMin)); const rad = S * (0.05 + r() * 0.07);
      for (let j = 0; j < 9; j++) {
        const bx = x + (r() - 0.5) * rad * 1.6; const by = y + (r() - 0.5) * rad; const rr = rad * (0.3 + r() * 0.45);
        for (const ox of [-S, 0, S]) {
          for (const oy of [-S, 0, S]) {
            const grd = g.createRadialGradient(bx + ox, by + oy, 0, bx + ox, by + oy, rr);
            grd.addColorStop(0, 'rgba(0,0,0,0.10)'); grd.addColorStop(0.75, 'rgba(0,0,0,0.16)'); grd.addColorStop(0.9, 'rgba(0,0,0,0.22)'); grd.addColorStop(1, 'rgba(0,0,0,0)');
            g.fillStyle = grd;
            g.beginPath(); g.arc(bx + ox, by + oy, rr, 0, TAU); g.fill();
          }
        }
      }
    }
  });
}

/** Faint brown streaks running down from the top (water that came through the ceiling). */
function dripMask(s, count, seed) {
  return s.mask((g, S) => {
    const r = rng(s.seed + seed);
    for (let k = 0; k < count; k++) {
      // the wall is 3 m of a 2 m texture: its top edge lands halfway down the image
      const x = r() * S; const top = S * 0.5; const len = S * (0.15 + r() * 0.35); const w = 2 + r() * 5;
      const grd = g.createLinearGradient(0, top, 0, top + len);
      grd.addColorStop(0, 'rgba(0,0,0,0.28)'); grd.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = grd;
      for (const ox of [-S, 0, S]) g.fillRect(x + ox, top, w, len);
    }
  });
}

/** Thin cracks wandering across the surface (wrapped). */
function crackMask(s, n, seed, width = 1.2) {
  return s.mask((g, S) => {
    const r = rng(s.seed + seed);
    g.strokeStyle = '#000'; g.lineCap = 'round';
    for (let k = 0; k < n; k++) {
      let x = r() * S; let y = r() * S; let a = r() * TAU;
      g.lineWidth = width * (0.6 + r());
      const pts = [[x, y]];
      for (let j = 0; j < 18; j++) { a += (r() - 0.5) * 1.1; x += Math.cos(a) * S * 0.012; y += Math.sin(a) * S * 0.012; pts.push([x, y]); }
      for (const ox of [-S, 0, S]) {
        g.beginPath(); g.moveTo(pts[0][0] + ox, pts[0][1]);
        for (const [px, py] of pts) g.lineTo(px + ox, py);
        g.stroke();
      }
    }
  });
}

// ================================================================== Level 0
/** Level 0's wallpaper: muted yellow in vertical bands, a column of faint chevrons in every other band, pinstripes. */
function wallpaper(s) {
  const { S } = s;
  const base = hex('#c8b36b'); const dark = hex('#8f7a3f'); const brown = hex('#7a6334');
  const bands = 16; const bw = S / bands; const rows = 22; const step = S / rows;
  const motif = s.mask((g) => {
    g.fillStyle = '#000';
    for (let b = 0; b < bands; b += 2) {
      const cx = b * bw + bw / 2;
      for (let k = 0; k < rows; k++) {
        const y = k * step + step * 0.2;
        g.beginPath();
        g.moveTo(cx - bw * 0.24, y + bw * 0.2); g.lineTo(cx, y); g.lineTo(cx + bw * 0.24, y + bw * 0.2);
        g.lineTo(cx + bw * 0.24, y + bw * 0.29); g.lineTo(cx, y + bw * 0.09); g.lineTo(cx - bw * 0.24, y + bw * 0.29);
        g.closePath(); g.fill();
      }
    }
    g.globalAlpha = 0.55;
    for (let b = 0; b <= bands; b++) g.fillRect(b * bw - 1.2, 0, 2.4, S);
  });
  const stains = stainMask(s, 2, 5, 0.6, 0.95);
  const drips = dripMask(s, 3, 6);
  const seams = s.mask((g) => { g.fillStyle = '#000'; for (let k = 0; k <= 4; k++) g.fillRect(k * (S / 4) - 1.5, 0, 3, S); });
  return s.each((x, y, u, v, i) => {
    const n1 = fbm(u, v, 3, s.seed + 1, 4);
    const n2 = fbm(u, v, 40, s.seed + 2, 2);
    const shade = Math.floor(x / bw) % 2 === 0 ? 1.0 : 0.968;
    const m = motif[i]; const st = Math.min(1, stains[i] + drips[i]); const sm = seams[i];
    const aged = clamp((n1 - 0.52) * 2.2) * 0.4;
    const r = mix(mix(mix(base[0], dark[0], aged), dark[0], m * 0.3), brown[0], st * 0.45);
    const gg = mix(mix(mix(base[1], dark[1], aged), dark[1], m * 0.3), brown[1], st * 0.45);
    const b = mix(mix(mix(base[2], dark[2], aged), dark[2], m * 0.3), brown[2], st * 0.45);
    const k = shade * (0.93 + n2 * 0.12) * (1 - sm * 0.12);
    s.set(i, r * k, gg * k, b * k);
    s.hgt[i] = 0.5 + m * 0.22 + n2 * 0.2 - st * 0.08 + sm * 0.3;
    s.rgh[i] = 0.84 - m * 0.05 - st * 0.06;
  });
}

/** Old commercial carpet, damp: mustard-brown loops, darker where it's wettest. */
function dampCarpet(s) {
  const base = hex('#857445'); const dark = hex('#56482a'); const light = hex('#a1905c');
  return s.each((x, y, u, v, i) => {
    const fib = hashi(x, y, s.seed);
    const loops = vnoise(u * 300, v * 300, 300, s.seed + 1);
    const n1 = fbm(u, v, 4, s.seed + 2, 5);
    const n2 = fbm(u, v, 16, s.seed + 3, 3);
    const wet = clamp((n1 - 0.5) * 2.2);
    const lit = clamp((0.4 - n1) * 2) * 0.3;
    const k = 0.78 + fib * 0.2 + loops * 0.14 + (n2 - 0.5) * 0.14;
    s.set(i,
      mix(mix(base[0], dark[0], wet * 0.6), light[0], lit) * k,
      mix(mix(base[1], dark[1], wet * 0.6), light[1], lit) * k,
      mix(mix(base[2], dark[2], wet * 0.6), light[2], lit) * k);
    s.hgt[i] = fib * 0.45 + loops * 0.55;
    s.rgh[i] = 0.95 - wet * 0.22;
  });
}

/** The drop ceiling: yellowed tiles in a T-bar grid, with brown water rings here and there. */
function ceiling(s) {
  ceilingTiles(s);
  const stains = stainMask(s, 1, 9);
  return s.each((x, y, u, v, i) => {
    const st = stains[i];
    s.col[i * 3] = mix(s.col[i * 3] * 0.98, 0.55, st * 0.35);
    s.col[i * 3 + 1] = mix(s.col[i * 3 + 1] * 0.94, 0.43, st * 0.35);
    s.col[i * 3 + 2] = mix(s.col[i * 3 + 2] * 0.8, 0.24, st * 0.35);
  });
}

/** One face of a cardboard box: corrugated brown, packing tape, printed arrows and "THIS SIDE UP". */
function boxFace(s) {
  cardboard(s);
  const print = s.mask((g, S) => {
    const r = rng(s.seed + 3);
    g.fillStyle = '#000';
    g.font = `bold ${Math.round(S * 0.075)}px Arial, sans-serif, "Noto Color Emoji"`;
    g.textAlign = 'center';
    g.fillText('THIS SIDE UP', S * 0.5, S * 0.3);
    for (const x of [0.38, 0.62]) {
      g.beginPath(); g.moveTo(S * x, S * 0.12); g.lineTo(S * (x - 0.045), S * 0.19); g.lineTo(S * (x + 0.045), S * 0.19); g.closePath(); g.fill();
      g.fillRect(S * (x - 0.013), S * 0.19, S * 0.026, S * 0.03);
    }
    if (r() < 0.6) {
      g.font = `bold ${Math.round(S * 0.06)}px Arial, sans-serif, "Noto Color Emoji"`;
      g.fillText('FRAGILE', S * 0.5, S * 0.78);
      g.strokeStyle = '#000'; g.lineWidth = S * 0.012;
      g.strokeRect(S * 0.28, S * 0.71, S * 0.44, S * 0.09);
    }
  });
  return s.each((x, y, u, v, i) => {
    const edge = Math.min(u, v, 1 - u, 1 - v);
    const k = (edge < 0.03 ? 0.72 + edge * 9 : 1) * (0.97 + Math.sin(u * TAU * 90) * 0.03);
    const ink = print[i];
    s.set(i, mix(s.col[i * 3] * k, 0.12, ink * 0.85), mix(s.col[i * 3 + 1] * k, 0.08, ink * 0.85), mix(s.col[i * 3 + 2] * k, 0.05, ink * 0.85));
    s.hgt[i] = s.hgt[i] * 0.6 + Math.sin(u * TAU * 90) * 0.08;
  });
}

// ================================================================== Level 1
// (wall textures here cover the whole wall: 3 m of it, floor to ceiling, so they can have a band along the bottom.
//  The image's top row is the ceiling.)

/** Level 1: painted concrete block. Off-white gone grey and yellow, a dark grey band along the bottom with a
 *  yellow line on top, brown runs from the ceiling, grime and damp rising from the floor, cracks. */
function blockWall(s) {
  const { S } = s;
  const courses = 15; const per = 8; // 0.2 m courses, 0.375 m blocks
  const ch = S / courses; const bw = S / per;
  const upper = hex('#8b8678'); const lower = hex('#4d514f'); const stripe = hex('#a08a36'); const brown = hex('#5e4c32');
  const mildew = hex('#2f3326');
  const cracks = crackMask(s, 6, 3, 1.1);
  const stains = stainMask(s, 7, 4, 0.0, 0.7);
  return s.each((x, y, u, v, i) => {
    const hgt = (1 - v) * 3; // metres up the wall
    const course = Math.floor(y / ch); const off = course % 2 ? bw / 2 : 0;
    const lx = mod(x + off, bw); const ly = y - course * ch;
    const joint = lx < 2.4 || ly < 2.4;
    const id = hashi(Math.floor(mod(x + off, S) / bw), course, s.seed);
    const n1 = fbm(u, v, 3, s.seed + 1, 4); const n2 = fbm(u, v, 32, s.seed + 2, 2);
    const pore = hashi(x, y, s.seed + 5) > 0.982;
    let c = upper;
    if (hgt < 1.0) c = lower; else if (hgt < 1.06) c = stripe;
    let k = 0.92 + id * 0.07 + (n2 - 0.5) * 0.14;
    // brown runs from the ceiling, blotches where the paint's gone yellow
    const run = vnoise(u * 70, v * 2.2, 70, s.seed + 7) * smooth(0.0, 0.9, 1 - hgt / 3 + 0.35);
    const yellowed = clamp((n1 - 0.5) * 3) * 0.7;
    const grime = smooth(0.8, 0, hgt) * 0.5 + clamp((fbm(u, v, 6, s.seed + 9, 3) - 0.5) * 2) * 0.22;
    const st = Math.min(1, stains[i] * 1.8 + clamp(run - 0.58) * 2);
    const mold = clamp((fbm(u, v, 7, s.seed + 12, 4) - 0.6) * 3) * (smooth(0.9, 0, hgt) + smooth(2.3, 3, hgt));
    let r = c[0]; let g = c[1]; let b = c[2];
    r = mix(r, r * 1.05, yellowed); b = mix(b, b * 0.66, yellowed);
    r = mix(r, brown[0], st * 0.6); g = mix(g, brown[1], st * 0.6); b = mix(b, brown[2], st * 0.6);
    r = mix(r, mildew[0], mold * 0.7); g = mix(g, mildew[1], mold * 0.7); b = mix(b, mildew[2], mold * 0.7);
    k *= 1 - grime * 0.5;
    if (joint) k *= 0.62;
    if (pore) k *= 0.7;
    if (cracks[i] > 0.3) k *= 0.5;
    s.set(i, r * k, g * k, b * k);
    s.hgt[i] = joint ? 0.2 : 0.75 + n2 * 0.18 - (pore ? 0.4 : 0) - cracks[i] * 0.5;
    s.rgh[i] = 0.82 + n2 * 0.1 - (hgt < 1 ? 0.12 : 0);
  });
}

/** Level 1: sealed concrete floor, worn: grey with mottling, saw-cut joints, oil and water stains (glossier),
 *  scuffs. */
function garageFloor(s) {
  const { S } = s;
  const base = hex('#6a6b66');
  const stains = stainMask(s, 6, 11);
  return s.each((x, y, u, v, i) => {
    const n1 = fbm(u, v, 3, s.seed + 1, 5); const n2 = fbm(u, v, 40, s.seed + 2, 2);
    const speck = hashi(x, y, s.seed) > 0.975 ? 0.82 : 1;
    const joint = Math.min(mod(x, S / 2), mod(y, S / 2)) < 2;
    const st = stains[i];
    const scuff = vnoise(u * 160, v * 9, 160, s.seed + 4) > 0.8 ? 0.94 : 1;
    let k = (0.82 + n1 * 0.22 + (n2 - 0.5) * 0.1) * speck * scuff * (1 - st * 0.55);
    if (joint) k *= 0.45;
    s.set(i, base[0] * k, base[1] * k, base[2] * k * 1.01);
    s.hgt[i] = joint ? 0 : 0.6 + n2 * 0.2;
    s.rgh[i] = clamp(0.55 + n1 * 0.2 - st * 0.5);
  });
}

/** Raw concrete overhead: the marks of the board forms it was poured in, rows of tie holes, water stains. */
function slab(s, base = '#5c5d59', stain = 2) {
  const { S } = s;
  const c = hex(base);
  const stains = stainMask(s, stain, 13);
  const boards = 8; const bh = S / boards;
  return s.each((x, y, u, v, i) => {
    const row = Math.floor(y / bh);
    const tone = 0.92 + hashi(row, 7, s.seed) * 0.12;
    const seam = mod(y, bh) < 1.5;
    const grain = vnoise(u * 90, v * 8 + row * 3.1, 90, s.seed + row) * 0.08;
    const n1 = fbm(u, v, 4, s.seed + 1, 4);
    const hx = mod(x, S / 4) - S / 8; const hy = mod(y, bh * 2) - bh;
    const tie = Math.hypot(hx, hy) < S * 0.008;
    let k = tone * (0.85 + n1 * 0.2 + grain) * (1 - stains[i] * 0.5);
    if (seam) k *= 0.8;
    if (tie) k *= 0.3;
    s.set(i, c[0] * k, c[1] * k, c[2] * k);
    s.hgt[i] = tie ? 0 : 0.6 + grain - (seam ? 0.2 : 0);
    s.rgh[i] = 0.9;
  });
}

/** A concrete pillar: painted grey, chipped, with worn yellow-and-black hazard stripes round the bottom. */
function pillarPaint(s) {
  const { S } = s;
  const grey = hex('#8d8c86'); const yellow = hex('#c9a01e'); const black = hex('#1c1b19');
  return s.each((x, y, u, v, i) => {
    const hgt = (1 - v) * 3;
    const n1 = fbm(u, v, 4, s.seed + 1, 4); const n2 = fbm(u, v, 30, s.seed + 2, 2);
    let c = grey;
    if (hgt < 0.9) c = mod(x + y * (3 / 1.32), S / 4) < S / 8 ? yellow : black; // (diagonal stripes, 45° on the pillar)
    const chip = n2 > 0.72 && hgt < 0.9;
    const k = (0.86 + n1 * 0.2) * (chip ? 0.7 : 1) * (1 - smooth(0.5, 0, hgt) * 0.35);
    const cc = chip ? hex('#77756f') : c;
    s.set(i, cc[0] * k, cc[1] * k, cc[2] * k);
    s.hgt[i] = 0.6 + n2 * 0.25 - (chip ? 0.3 : 0);
    s.rgh[i] = 0.8;
  });
}

/** A wooden supply crate's face: pine slats with dark gaps, a frame round the edge, a stencil. */
function crateFace(s) {
  const { S } = s;
  const pine = hex('#9a7a4c');
  const print = s.mask((g) => {
    const r = rng(s.seed + 5);
    g.fillStyle = '#000';
    g.font = `bold ${Math.round(S * 0.09)}px "Courier New", monospace, "Noto Color Emoji"`;
    g.textAlign = 'center';
    const t = ['SUPPLIES', 'NO. 1', 'KEEP DRY', 'HANDLE WITH CARE', 'L-1'][Math.floor(r() * 5)];
    g.fillText(t, S * 0.5, S * 0.56);
  });
  const slats = 5; const sh = S / slats;
  return s.each((x, y, u, v, i) => {
    const slat = Math.floor(y / sh);
    const frame = x < S * 0.09 || x > S * 0.91;
    const gap = !frame && mod(y, sh) < 3;
    const grain = fbm(frame ? u * 3 : u * 0.3, frame ? v * 0.3 : v * 3, 4, s.seed + slat * 3 + (frame ? 50 : 0), 4);
    const fine = vnoise(frame ? u * 12 : u * 200, frame ? v * 200 : v * 12, 200, s.seed + 2);
    let k = (0.78 + grain * 0.3 + fine * 0.1) * (0.9 + hashi(slat, frame ? 1 : 0, s.seed) * 0.2);
    if (frame) k *= 0.88;
    if (gap) k *= 0.25;
    k *= 1 - print[i] * 0.55;
    s.set(i, pine[0] * k, pine[1] * k, pine[2] * k);
    s.hgt[i] = gap ? 0 : frame ? 1 : 0.8 + fine * 0.1;
    s.rgh[i] = 0.85;
  });
}

// ================================================================== Level 2
/** Level 2: tunnel concrete gone muddy brown and black: the marks of the board forms it was poured in, chalky
 *  patches, thin black runs from the leaks above (here and there), soot along the bottom, rust where the pipes ran,
 *  and small patches where the face has come away from the old brick behind it. */
function tunnelWall(s) {
  const { S } = s;
  const base = hex('#453d34'); const black = hex('#15110d'); const chalk = hex('#7a7264'); const rust = hex('#5b3017');
  const brick = hex('#4a271b'); const mortar = hex('#2b2620'); const raw = hex('#6b6458');
  const stains = stainMask(s, 5, 17, 0.25, 0.95);
  return s.each((x, y, u, v, i) => {
    const hgt = (1 - v) * 3;
    const n1 = fbm(u, v, 3, s.seed + 1, 5); const n2 = fbm(u, v, 48, s.seed + 2, 2); const n3 = fbm(u, v, 9, s.seed + 8, 3);
    // thin black runs, in some places, from the top down
    const where = fbm(u, 0.37, 6, s.seed + 9, 3);
    const run = clamp((vnoise(u * 170, v * 4, 170, s.seed + 3) - 0.56) * 3.2) * clamp((where - 0.5) * 4) * smooth(0.1, 1.4, hgt);
    // the forms: faint horizontal board joints every 30 cm
    const board = mod(y, S / 10) < 1.6 ? 0.86 : 1;
    // spalled: small, ragged patches down to the brick
    const sp = fbm(u, v, 8, s.seed + 4, 4) + (n2 - 0.5) * 0.05;
    let r; let g; let b; let h; let rough = 0.9;
    if (sp > 0.735) {
      const bh = S / 40; const bwid = S / 12;
      const course = Math.floor(y / bh); const off = course % 2 ? bwid / 2 : 0;
      const joint = mod(x + off, bwid) < 2.5 || mod(y, bh) < 2.5;
      const id = hashi(Math.floor(mod(x + off, S) / bwid), course, s.seed);
      const c = joint ? mortar : brick;
      const k = (0.7 + id * 0.3) * (0.82 + n2 * 0.2) * (1 - clamp((n1 - 0.5) * 2) * 0.4);
      r = c[0] * k; g = c[1] * k; b = c[2] * k;
      h = joint ? 0.05 : 0.25;
      rough = 0.95;
    } else if (sp > 0.72) {
      // the broken edge: rough, a little paler (raw concrete)
      const k = 0.62 + n2 * 0.25;
      r = raw[0] * k; g = raw[1] * k; b = raw[2] * k;
      h = 0.45 + n2 * 0.3;
    } else {
      const k = (0.78 + n1 * 0.34 + (n2 - 0.5) * 0.16) * board;
      r = base[0] * k; g = base[1] * k; b = base[2] * k;
      const dark = clamp(run * 0.9 + smooth(0.7, 0, hgt) * 0.65 + clamp((n1 - 0.62) * 2.2) * 0.45);
      r = mix(r, black[0], dark); g = mix(g, black[1], dark); b = mix(b, black[2], dark);
      const rs = clamp(stains[i] * 1.4);
      r = mix(r, rust[0], rs * 0.55); g = mix(g, rust[1], rs * 0.55); b = mix(b, rust[2], rs * 0.55);
      const ch = clamp((n3 - 0.62) * 3) * 0.32 + (hashi(x, y, s.seed + 6) > 0.93 ? 0.12 : 0);
      r = mix(r, chalk[0], ch); g = mix(g, chalk[1], ch); b = mix(b, chalk[2], ch);
      h = 0.75 + n2 * 0.2 - (board < 1 ? 0.15 : 0);
      rough = 0.93 - dark * 0.12;
    }
    s.set(i, r, g, b);
    s.hgt[i] = h;
    s.rgh[i] = rough;
  });
}

/** Level 2's floor: dark, gritty concrete, black oil soaked in, a seam now and then. */
function tunnelFloor(s) {
  const { S } = s;
  const base = hex('#45403a');
  const oil = stainMask(s, 7, 21);
  return s.each((x, y, u, v, i) => {
    const n1 = fbm(u, v, 4, s.seed + 1, 5); const n2 = fbm(u, v, 50, s.seed + 2, 2);
    const grit = hashi(x, y, s.seed) > 0.93 ? 1.25 : 1;
    const seam = mod(y, S / 2) < 2;
    const o = clamp(oil[i] * 1.8);
    let k = (0.72 + n1 * 0.32 + (n2 - 0.5) * 0.12) * grit * (1 - o * 0.7);
    if (seam) k *= 0.5;
    s.set(i, base[0] * k, base[1] * k * 0.98, base[2] * k * 0.95);
    s.hgt[i] = seam ? 0 : 0.5 + n2 * 0.3 + (grit > 1 ? 0.2 : 0);
    s.rgh[i] = clamp(0.88 - o * 0.6);
  });
}

/** Painted steel pipe gone to rust: chips and blooms of orange-brown through the paint (the paint's colour comes
 *  from each pipe). */
function pipeMetal(s) {
  const rust = hex('#7a3e1a'); const dark = hex('#3a2010');
  return s.each((x, y, u, v, i) => {
    const n1 = fbm(u, v, 5, s.seed + 1, 5); const n2 = fbm(u, v, 40, s.seed + 2, 3);
    const r = clamp((n1 - 0.52) * 3.5) * 0.85 + (n2 > 0.74 ? 0.6 : 0);
    const k = 0.85 + n2 * 0.15;
    const rr = clamp(r);
    s.set(i, mix(0.8 * k, mix(rust[0], dark[0], n2), rr), mix(0.8 * k, mix(rust[1], dark[1], n2), rr), mix(0.8 * k, mix(rust[2], dark[2], n2), rr));
    s.hgt[i] = 0.6 + rr * 0.3 * n2;
    s.rgh[i] = 0.45 + rr * 0.5;
  });
}

// ================================================================== Level 3
/** Level 3: brick, every one a slightly different burnt red-brown, mortar gone dark, soot up near the ceiling, grime
 *  along the bottom, white bloom where the damp comes through. */
function brickWall(s) {
  const { S } = s;
  const courses = 40; const per = 12; // 7.5 cm courses, 25 cm bricks
  const ch = S / courses; const bw = S / per;
  const mortar = hex('#4b463e'); const soot = hex('#16120f'); const bloom = hex('#a49d8e');
  const tones = [hex('#5e2c1d'), hex('#50271b'), hex('#683722'), hex('#45241a'), hex('#583021')];
  return s.each((x, y, u, v, i) => {
    const hgt = (1 - v) * 3;
    const course = Math.floor(y / ch); const off = course % 2 ? bw / 2 : 0;
    const bi = Math.floor(mod(x + off, S) / bw);
    const lx = mod(x + off, bw); const ly = y - course * ch;
    const joint = lx < 3 || ly < 2.6;
    const id = hashi(bi, course, s.seed);
    const n1 = fbm(u, v, 3, s.seed + 1, 4); const n2 = fbm(u, v, 64, s.seed + 2, 2);
    const c = joint ? mortar : tones[Math.floor(id * tones.length)];
    let k = joint ? 0.9 + n2 * 0.2 : (0.82 + hashi(bi, course, s.seed + 1) * 0.3) * (0.88 + n2 * 0.22);
    if (!joint && id > 0.93) k *= 0.6; // (a burnt one)
    let r = c[0] * k; let g = c[1] * k; let b = c[2] * k;
    const sooty = clamp(smooth(1.5, 3, hgt) * 0.85 + clamp((n1 - 0.55) * 2) * 0.4 + smooth(0.6, 0, hgt) * 0.55);
    r = mix(r, soot[0], sooty); g = mix(g, soot[1], sooty); b = mix(b, soot[2], sooty);
    const bl = clamp((fbm(u, v, 5, s.seed + 5, 4) - 0.64) * 3) * smooth(1.6, 0.2, hgt);
    r = mix(r, bloom[0], bl * 0.55); g = mix(g, bloom[1], bl * 0.55); b = mix(b, bloom[2], bl * 0.55);
    s.set(i, r, g, b);
    s.hgt[i] = joint ? 0.05 : 0.7 + n2 * 0.25 - (lx < 6 || ly < 5 ? 0.15 : 0);
    s.rgh[i] = joint ? 0.95 : 0.86;
  });
}

/** Level 3's floor: concrete under a layer of grey dust, scuffed into paths. */
function dustFloor(s) {
  const base = hex('#5f5c56'); const dust = hex('#8a857a');
  return s.each((x, y, u, v, i) => {
    const n1 = fbm(u, v, 3, s.seed + 1, 5); const n2 = fbm(u, v, 60, s.seed + 2, 2);
    const d = clamp((fbm(u, v, 2, s.seed + 3, 4) - 0.35) * 1.8);
    const scuff = vnoise(u * 18, v * 140, 140, s.seed + 4) > 0.7 ? 0.5 : 1;
    const k = 0.8 + n1 * 0.25 + (n2 - 0.5) * 0.1;
    const dd = d * scuff;
    s.set(i, mix(base[0], dust[0], dd) * k, mix(base[1], dust[1], dd) * k, mix(base[2], dust[2], dd) * k);
    s.hgt[i] = 0.5 + n2 * 0.2;
    s.rgh[i] = 0.92;
  });
}

// ================================================================== Level 5
/**
 * Level 5's walls: mahogany-red damask wallpaper with gold, over dark panelled wainscoting with a chair rail, under
 * a cream crown moulding (floor to ceiling, 2 m wide).
 */
function hotelWall(s) {
  const { S } = s;
  const red = hex('#4e1314'); const deep = hex('#2c0a0b'); const gold = hex('#7d6430'); const grime = hex('#1d0d08');
  const wood = hex('#3a1e12'); const woodHi = hex('#5a3220'); const cream = hex('#cdbf9c');
  // (the image is 2 m across and 3 m up: everything drawn here is squashed by 2/3 vertically)
  const Y = (m) => S * (1 - m / 3); // pixel row at a height in metres
  const damask = s.mask((g) => {
    g.fillStyle = '#000';
    const cols = 6; const rows = 8; const cw = S / cols; const rh = (Y(1.02) - Y(2.78)) / rows;
    for (let r = -1; r <= rows; r++) {
      for (let c = -1; c <= cols; c++) {
        const cx = (c + (r % 2 ? 0.5 : 0)) * cw; const cy = Y(2.78) + (r + 0.5) * rh;
        g.save(); g.translate(cx, cy); g.scale(1, 2 / 3);
        const a = cw * 0.36;
        // a medallion: a lozenge of leaves round a small flower
        for (let k = 0; k < 4; k++) {
          g.save(); g.rotate((k * Math.PI) / 2);
          g.beginPath(); g.moveTo(0, -a * 0.18); g.bezierCurveTo(a * 0.35, -a * 0.35, a * 0.2, -a * 0.9, 0, -a * 1.05);
          g.bezierCurveTo(-a * 0.2, -a * 0.9, -a * 0.35, -a * 0.35, 0, -a * 0.18); g.fill();
          g.beginPath(); g.ellipse(a * 0.42, -a * 0.42, a * 0.13, a * 0.06, -Math.PI / 4, 0, TAU); g.fill();
          g.restore();
        }
        g.beginPath(); g.arc(0, 0, a * 0.14, 0, TAU); g.fill();
        g.restore();
      }
    }
  });
  const pinstripe = (x) => mod(x, S / 16) < 1.6;
  return s.each((x, y, u, v, i) => {
    const hgt = (1 - v) * 3;
    const n1 = fbm(u, v, 3, s.seed + 1, 4); const n2 = fbm(u, v, 48, s.seed + 2, 2);
    let r; let g; let b; let h = 0.5; let rough = 0.8;
    if (hgt < 0.95) {
      // wainscoting: raised panels in a dark rail-and-stile frame
      const pw = S / 3; const lx = mod(x, pw);
      const inPanel = lx > pw * 0.12 && lx < pw * 0.88 && hgt > 0.14 && hgt < 0.82;
      const bevel = inPanel && (lx < pw * 0.16 || lx > pw * 0.84 || hgt < 0.18 || hgt > 0.78);
      const grain = vnoise(u * 6, v * 300, 300, s.seed + 3) * 0.12 + fbm(u, v * 0.2, 6, s.seed + 4, 3) * 0.15;
      const c = bevel ? woodHi : wood;
      const k = 0.85 + grain + n2 * 0.08;
      r = c[0] * k; g = c[1] * k; b = c[2] * k;
      h = inPanel ? (bevel ? 0.75 : 1) : 0.6;
      rough = 0.4 + grain;
    } else if (hgt < 1.03) {
      // the chair rail: a round moulding catching the light
      const t = (hgt - 0.95) / 0.08; const curve = Math.sin(t * Math.PI);
      const k = 0.7 + curve * 0.5;
      r = woodHi[0] * k; g = woodHi[1] * k; b = woodHi[2] * k;
      h = 0.6 + curve * 0.4; rough = 0.35;
    } else if (hgt > 2.8) {
      // the crown moulding: cream, stepped
      const t = (hgt - 2.8) / 0.2; const step = Math.floor(t * 4);
      const k = 0.78 + (step % 2) * 0.16 + n2 * 0.06;
      r = cream[0] * k; g = cream[1] * k; b = cream[2] * k;
      h = 0.3 + step * 0.2; rough = 0.6;
    } else {
      // the damask, faded and grimy (darker up near the ceiling, where the smoke of years has settled)
      const m = damask[i] * (0.45 + clamp((fbm(u, v, 4, s.seed + 6, 3) - 0.3)) * 0.35);
      const k = 0.88 + n2 * 0.12 + (n1 - 0.5) * 0.12;
      const age = clamp(smooth(2.0, 2.8, hgt) * 0.5 + clamp((n1 - 0.58) * 2.5) * 0.35);
      r = mix(mix(mix(red[0], deep[0], clamp((n1 - 0.5) * 1.5)), gold[0], m), grime[0], age) * k;
      g = mix(mix(mix(red[1], deep[1], clamp((n1 - 0.5) * 1.5)), gold[1], m), grime[1], age) * k;
      b = mix(mix(mix(red[2], deep[2], clamp((n1 - 0.5) * 1.5)), gold[2], m), grime[2], age) * k;
      if (pinstripe(x)) { r *= 0.82; g *= 0.82; b *= 0.82; }
      h = 0.5 + m * 0.18 + n2 * 0.1;
      rough = 0.75 - m * 0.35; // (the gold's a little shiny)
    }
    s.set(i, r, g, b);
    s.hgt[i] = h;
    s.rgh[i] = rough;
  });
}

/** Level 5's carpet: deep red with a gold-and-black lattice of lozenges and little flowers, worn down the middle. */
function hotelCarpet(s) {
  const { S } = s;
  const red = hex('#430b0e'); const gold = hex('#7a5d22'); const black = hex('#140907');
  const pat = s.mask((g) => {
    const n = 4; const cw = S / n;
    g.strokeStyle = '#000'; g.lineWidth = S * 0.012;
    for (let r = -1; r <= n; r++) {
      for (let c = -1; c <= n; c++) {
        const cx = c * cw + cw / 2; const cy = r * cw + cw / 2;
        g.beginPath(); g.moveTo(cx, cy - cw / 2); g.lineTo(cx + cw / 2, cy); g.lineTo(cx, cy + cw / 2); g.lineTo(cx - cw / 2, cy); g.closePath(); g.stroke();
        g.fillStyle = '#000';
        for (let k = 0; k < 4; k++) { const a = (k * Math.PI) / 2; g.beginPath(); g.ellipse(cx + Math.cos(a) * cw * 0.13, cy + Math.sin(a) * cw * 0.13, cw * 0.07, cw * 0.035, a, 0, TAU); g.fill(); }
      }
    }
  });
  const dots = s.mask((g) => {
    const n = 4; const cw = S / n;
    g.fillStyle = '#000';
    for (let r = 0; r <= n; r++) for (let c = 0; c <= n; c++) { g.beginPath(); g.arc(c * cw, r * cw, cw * 0.08, 0, TAU); g.fill(); }
  });
  return s.each((x, y, u, v, i) => {
    const fib = hashi(x, y, s.seed); const n1 = fbm(u, v, 3, s.seed + 1, 4);
    const k = 0.78 + fib * 0.24 + (n1 - 0.5) * 0.2;
    const p = pat[i]; const d = dots[i];
    const c = d > 0.5 ? black : p > 0.5 ? gold : red;
    const m = d > 0.5 ? d : p;
    s.set(i, mix(red[0], c[0], m) * k, mix(red[1], c[1], m) * k, mix(red[2], c[2], m) * k);
    s.hgt[i] = fib * 0.6 + m * 0.2;
    s.rgh[i] = 0.97;
  });
}

/** The Beverly Room's floor: polished marble, cream and black in a checkerboard, a thin brass line between. */
function ballroomFloor(s) {
  const { S } = s;
  marble(s);
  const t = S / 4;
  return s.each((x, y, u, v, i) => {
    const cx = Math.floor(x / t); const cy = Math.floor(y / t);
    const dark = (cx + cy) % 2 === 1;
    const line = mod(x, t) < 2 || mod(y, t) < 2;
    if (line) { s.set(i, 0.5, 0.38, 0.16); s.hgt[i] = 0.3; s.rgh[i] = 0.3; return; }
    if (dark) { const k = s.col[i * 3]; s.set(i, 0.06 + k * 0.08, 0.07 + k * 0.08, 0.065 + k * 0.08); } else s.mul(i, 1.02);
    s.rgh[i] = 0.14 + vnoise(u * 20, v * 20, 20, s.seed + 1) * 0.12;
  });
}

/** A hotel room door: dark mahogany, six raised panels. */
function hotelDoor(s) {
  const { S } = s;
  const wood = hex('#3b1d10'); const hi = hex('#5c3019');
  const panels = [[0.12, 0.06, 0.44, 0.3], [0.56, 0.06, 0.88, 0.3], [0.12, 0.36, 0.44, 0.62], [0.56, 0.36, 0.88, 0.62], [0.12, 0.68, 0.44, 0.94], [0.56, 0.68, 0.88, 0.94]];
  return s.each((x, y, u, v, i) => {
    const grain = vnoise(u * 8, v * 260, 260, s.seed) * 0.12 + fbm(u, v * 0.3, 5, s.seed + 1, 3) * 0.15;
    let h = 0.5; let c = wood;
    for (const [a, b2, c2, d] of panels) {
      if (u > a && u < c2 && 1 - v > b2 && 1 - v < d) {
        const e = Math.min(u - a, c2 - u, (1 - v) - b2, d - (1 - v));
        h = e < 0.03 ? 0.5 + e * 10 : 0.85;
        if (e < 0.03) c = hi;
      }
    }
    const k = 0.85 + grain;
    s.set(i, c[0] * k, c[1] * k, c[2] * k);
    s.hgt[i] = h;
    s.rgh[i] = 0.42 + grain * 0.5;
  });
}

// =============================================================== the warehouse
// (floor 2 of a run: levels.js LEVELS.warehouse. Its walls go up 5.5 m: a wall texture covers all of it, so the image's
//  top row is the roof and its bottom row the floor.)

/** The warehouse's walls: a painted concrete-block dado (scraped by forklifts) under a yellow-and-black band, and grey
 *  corrugated steel cladding above it to the roof, rust running down from the fixings, a seam where the sheets lap. */
function claddingWall(s) {
  const { S } = s;
  const H = 5.5; // metres up the wall the image covers (3 m across)
  const ribs = 15; const rw = S / ribs; // (a rib every 0.2 m)
  const block = hex('#4f5560'); const blockHi = hex('#5d6470'); const sheet = hex('#6f767c'); const sheetDk = hex('#545a60');
  const yellow = hex('#c9a227'); const black = hex('#1b1a18'); const rust = hex('#6b3a1c'); const grime = hex('#25221e');
  const courses = 7; const cw = S / 8; // (the dado's blocks: 0.2 m courses, 0.375 m blocks)
  return s.each((x, y, u, v, i) => {
    const hgt = (1 - v) * H;
    const n1 = fbm(u, v, 3, s.seed + 1, 4); const n2 = fbm(u, v, 40, s.seed + 2, 2);
    let r; let g; let b; let h; let rough;
    if (hgt < 1.2) {
      // the dado: painted block, joints, scrapes and grime from below
      const ch = (1.2 / H) * S / courses;
      const yy = S - y; const course = Math.floor(yy / ch); const off = course % 2 ? cw / 2 : 0;
      const lx = mod(x + off, cw); const ly = yy - course * ch;
      const joint = lx < 2.2 || ly < 1.6;
      const id = hashi(Math.floor(mod(x + off, S) / cw), course, s.seed);
      const scrape = vnoise(u * 60, v * 8, 60, s.seed + 5) > 0.74 && hgt > 0.25 && hgt < 0.7;
      const c = scrape ? blockHi : block;
      const k = (0.86 + id * 0.08 + (n2 - 0.5) * 0.12) * (joint ? 0.62 : 1) * (1 - smooth(0.4, 0, hgt) * 0.3);
      r = c[0] * k; g = c[1] * k; b = c[2] * k;
      if (scrape) { r = mix(r, 0.62, 0.35); g = mix(g, 0.6, 0.35); b = mix(b, 0.56, 0.35); }
      h = joint ? 0.2 : 0.7 + n2 * 0.15; rough = 0.85;
    } else if (hgt < 1.34) {
      // the hazard band
      const diag = mod(x + y * 1.2, S / 12) < S / 24;
      const c = diag ? yellow : black;
      const k = 0.85 + n2 * 0.15 - clamp((n1 - 0.55) * 2) * 0.25;
      r = c[0] * k; g = c[1] * k; b = c[2] * k;
      h = 0.75; rough = 0.6;
    } else {
      // the cladding: a trapezoid rib every 0.2 m (flat crest, sloping sides, wide pan), screws along the purlins
      const t = mod(x, rw) / rw;
      const crest = t > 0.42 && t < 0.58; const side = (t > 0.34 && t <= 0.42) || (t >= 0.58 && t < 0.66);
      const prof = crest ? 1 : side ? (t < 0.5 ? (t - 0.34) / 0.08 : (0.66 - t) / 0.08) : 0;
      const shade = side ? (t < 0.5 ? 1.12 : 0.78) : crest ? 1.04 : 1;
      const lapAt = mod(hgt - 1.34, 2.05);
      const lap = lapAt < 0.03;
      const below = mod(hgt - 1.34, 1.5); // (metres above the fixing line below, every 1.5 m: the screws are at 0.75)
      const screwCol = Math.abs(t - 0.17) < 0.02 && !crest && !side;
      const purlin = Math.abs(below - 0.75) < 0.012 && screwCol;
      // rust: a thin run down from some of the screws, fading as it goes
      const col = Math.floor(x / rw); const row = Math.floor((hgt - 1.34) / 1.5);
      const runs = hashi(col, row, s.seed + 7) < 0.3 && Math.abs(t - 0.17) < 0.012 + (0.75 - below) * 0.006;
      const streak = runs && below < 0.75 && below > 0.75 - (0.25 + hashi(col, row, s.seed + 8) * 0.6) ? (1 - (0.75 - below) / 0.85) * 0.8 : 0;
      const tone = smooth(0.42, 0.78, n1) * 0.55; // (some sheets duller than others: a soft change, no edges)
      const k = shade * (0.9 + n2 * 0.14) * (lap ? 0.6 : 1);
      r = mix(sheet[0], sheetDk[0], tone) * k; g = mix(sheet[1], sheetDk[1], tone) * k; b = mix(sheet[2], sheetDk[2], tone) * k;
      r = mix(r, rust[0], streak * 0.55); g = mix(g, rust[1], streak * 0.55); b = mix(b, rust[2], streak * 0.55);
      const dirt = clamp(smooth(2.2, 1.34, hgt) * 0.3 + smooth(0.55, 0.85, fbm(u, v, 4, s.seed + 9, 3)) * 0.12);
      r = mix(r, grime[0], dirt); g = mix(g, grime[1], dirt); b = mix(b, grime[2], dirt);
      if (purlin) { r *= 0.4; g *= 0.4; b *= 0.4; }
      h = 0.3 + prof * 0.6 + (purlin ? 0.3 : 0); rough = 0.5 + n2 * 0.2 + streak * 0.3;
    }
    s.set(i, r, g, b);
    s.hgt[i] = h;
    s.rgh[i] = rough;
  });
}

/** The warehouse floor: sealed concrete, dark grey-green, saw cuts every 2 m, black tyre marks swinging round, oil
 *  stains (glossier), dust in the corners of the pattern. */
function warehouseFloor(s) {
  const { S } = s;
  const base = hex('#4c524f'); const dust = hex('#6e6c64');
  const stains = stainMask(s, 5, 21);
  // (tyre marks: arcs and straight runs, the pairs of a forklift's wheels)
  const tyres = s.mask((g, SS) => {
    const r = rng(s.seed + 31);
    g.strokeStyle = 'rgba(0,0,0,0.5)'; g.lineCap = 'round';
    for (let k = 0; k < 7; k++) {
      const x0 = r() * SS; const y0 = r() * SS; const rad = SS * (0.25 + r() * 0.6); const a0 = r() * TAU; const a1 = a0 + (0.4 + r()) * (r() < 0.5 ? 1 : -1);
      for (const off of [0, SS * 0.045]) {
        g.lineWidth = SS * (0.012 + r() * 0.008);
        for (const ox of [-SS, 0, SS]) for (const oy of [-SS, 0, SS]) { g.beginPath(); g.arc(x0 + ox, y0 + oy, rad + off, Math.min(a0, a1), Math.max(a0, a1)); g.stroke(); }
      }
    }
  });
  return s.each((x, y, u, v, i) => {
    const n1 = fbm(u, v, 3, s.seed + 1, 4); const n2 = fbm(u, v, 48, s.seed + 2, 2);
    const cut = Math.min(mod(x, S / 2), mod(y, S / 2)) < 1.6; // (4 m of it a texture: a cut every 2 m)
    const d = clamp((fbm(u, v, 4, s.seed + 3, 3) - 0.55) * 2.2);
    const st = stains[i]; const ty = tyres[i] * (0.55 + n2 * 0.5);
    let k = (0.8 + n1 * 0.24 + (n2 - 0.5) * 0.1) * (1 - st * 0.5) * (1 - ty * 0.45);
    if (cut) k *= 0.42;
    s.set(i, mix(base[0], dust[0], d * 0.6) * k, mix(base[1], dust[1], d * 0.6) * k, mix(base[2], dust[2], d * 0.6) * k);
    s.hgt[i] = cut ? 0 : 0.6 + n2 * 0.15;
    s.rgh[i] = clamp(0.5 + n1 * 0.25 + d * 0.2 - st * 0.4);
  });
}

/** The roof from below: a dark corrugated steel deck, its ribs one way, with a skylight panel here and there (pale,
 *  milky plastic: at night, just a lighter grey). */
function roofDeck(s) {
  const { S } = s;
  const deck = hex('#3a3e42'); const sky = hex('#5d6670');
  const ribs = 12; const rw = S / ribs;
  return s.each((x, y, u, v, i) => {
    const t = mod(x, rw) / rw;
    const crest = t > 0.4 && t < 0.6; const side = (t > 0.3 && t <= 0.4) || (t >= 0.6 && t < 0.7);
    const skylight = Math.floor(x / (S / 3)) === 1 && v > 0.3 && v < 0.7;
    const n1 = fbm(u, v, 3, s.seed + 1, 3); const n2 = fbm(u, v, 32, s.seed + 2, 2);
    const c = skylight ? sky : deck;
    const k = (side ? (t < 0.5 ? 1.15 : 0.75) : crest ? 1.05 : 1) * (0.86 + n2 * 0.14) * (1 - clamp((n1 - 0.6) * 2) * 0.3);
    s.set(i, c[0] * k, c[1] * k, c[2] * k);
    s.hgt[i] = 0.3 + (crest ? 0.6 : side ? 0.3 : 0);
    s.rgh[i] = skylight ? 0.35 : 0.6;
  });
}

/** One face of a big plywood shipping crate: pale ply in a frame of battens, nails, a stencil. */
function plyCrate(s) {
  const { S } = s;
  const ply = hex('#b08d5c'); const batten = hex('#8e6c42');
  const words = ['FRAGILE', 'THIS WAY UP', 'LOT 14', 'NO. 3-B', 'HANDLE WITH CARE', 'KEEP DRY', 'SPARES'];
  const print = s.mask((g) => {
    const r = rng(s.seed + 9);
    g.fillStyle = '#000'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = `bold ${Math.round(S * 0.085)}px "Courier New", monospace, "Noto Color Emoji"`;
    g.fillText(words[Math.floor(r() * words.length)], S * 0.5, S * 0.42);
    g.font = `bold ${Math.round(S * 0.05)}px "Courier New", monospace, "Noto Color Emoji"`;
    g.fillText(`${Math.floor(r() * 90 + 10)} KG · ${['A', 'B', 'C', 'D'][Math.floor(r() * 4)]}-${Math.floor(r() * 900 + 100)}`, S * 0.5, S * 0.6);
    // the up arrows
    for (const ax of [0.25, 0.75]) { g.beginPath(); g.moveTo(S * ax, S * 0.18); g.lineTo(S * (ax - 0.05), S * 0.26); g.lineTo(S * (ax + 0.05), S * 0.26); g.closePath(); g.fill(); g.fillRect(S * (ax - 0.015), S * 0.26, S * 0.03, S * 0.05); }
  });
  const edge = S * 0.085;
  return s.each((x, y, u, v, i) => {
    const frame = x < edge || x > S - edge || y < edge || y > S - edge || Math.abs(y - S / 2) < edge * 0.45;
    const grain = fbm(frame ? u * 3 : u, frame ? v * 0.4 : v * 2.5, 5, s.seed + (frame ? 40 : 0), 4);
    const veneer = vnoise(u * 7, v * 90, 90, s.seed + 3);
    const nail = frame && (Math.hypot(mod(x, S / 6) - S / 12, mod(y, S / 2 - edge) - edge * 0.5) < 2.4);
    const c = frame ? batten : ply;
    let k = (0.82 + grain * 0.28 + veneer * 0.08) * (1 - print[i] * 0.62);
    if (nail) k *= 0.35;
    s.set(i, c[0] * k, c[1] * k, c[2] * k);
    s.hgt[i] = frame ? 0.95 : 0.6 + veneer * 0.05;
    s.rgh[i] = 0.82;
  });
}

/** Shrink-wrapped boxes on a pallet: brown cartons in rows under a glossy film (white glints, wrinkles). */
function shrinkWrap(s) {
  const { S } = s;
  const card = hex('#9a7a50'); const film = [0.86, 0.88, 0.9];
  return s.each((x, y, u, v, i) => {
    const bx = mod(x, S / 3); const by = mod(y, S / 3);
    const seam = bx < 3 || by < 3;
    const tape = Math.abs(bx - S / 6) < S * 0.025;
    const wr = vnoise(u * 6, v * 30, 30, s.seed + 2) * 0.6 + vnoise(u * 14, v * 4, 14, s.seed + 3) * 0.4;
    const glint = clamp((wr - 0.68) * 5);
    const n2 = fbm(u, v, 24, s.seed + 4, 2);
    const k = (0.8 + n2 * 0.2) * (seam ? 0.55 : 1) * (tape ? 1.12 : 1);
    s.set(i, mix(card[0] * k, film[0], 0.18 + glint * 0.55), mix(card[1] * k, film[1], 0.18 + glint * 0.55), mix(card[2] * k, film[2], 0.2 + glint * 0.55));
    s.hgt[i] = 0.5 + wr * 0.3 - (seam ? 0.3 : 0);
    s.rgh[i] = 0.18 + (1 - glint) * 0.3;
  });
}

/** A roller shutter door: grey steel slats, a bottom rail, KEEP CLEAR across it, dents. (3 m across, 3.5 m up.) */
function rollerShutter(s) {
  const { S } = s;
  const steel = hex('#7d8389'); const rail = hex('#3d4044');
  const word = s.mask((g) => { g.fillStyle = '#000'; g.font = `bold ${Math.round(S * 0.07)}px Arial, sans-serif, "Noto Color Emoji"`; g.textAlign = 'center'; g.fillText('KEEP CLEAR', S / 2, S * 0.8); });
  const slat = S / 40;
  return s.each((x, y, u, v, i) => {
    const ly = mod(y, slat) / slat;
    const bottom = v > 0.96;
    const n1 = fbm(u, v, 3, s.seed + 1, 4); const n2 = fbm(u, v, 40, s.seed + 2, 2);
    const ridge = Math.sin(ly * Math.PI);
    const c = bottom ? rail : steel;
    const k = (0.75 + ridge * 0.35) * (0.88 + n2 * 0.14) * (1 - clamp((n1 - 0.62) * 2) * 0.35) * (1 - word[i] * 0.7);
    s.set(i, c[0] * k * (word[i] > 0.5 ? 1.6 : 1), c[1] * k * (word[i] > 0.5 ? 1.4 : 1), c[2] * k * (word[i] > 0.5 ? 0.5 : 1));
    s.hgt[i] = bottom ? 0.9 : 0.3 + ridge * 0.5;
    s.rgh[i] = 0.55;
  });
}

/** A steel column: blue-grey paint, worn, and a hazard-striped guard round its foot (5.5 m of it up the image). */
function steelColumn(s) {
  const { S } = s;
  const paint = hex('#4a5b6c'); const yellow = hex('#d0a51f'); const black = hex('#1a1917');
  return s.each((x, y, u, v, i) => {
    const hgt = (1 - v) * 5.5;
    const n1 = fbm(u, v, 3, s.seed + 1, 4); const n2 = fbm(u, v, 40, s.seed + 2, 2);
    let c = paint;
    if (hgt < 1.1) c = mod(x + y * 3.6, S / 4) < S / 8 ? yellow : black;
    const chip = n2 > 0.74;
    const k = (0.84 + n1 * 0.2) * (chip ? 0.7 : 1);
    s.set(i, c[0] * k, c[1] * k, c[2] * k);
    s.hgt[i] = 0.6 + n2 * 0.2 - (chip ? 0.25 : 0);
    s.rgh[i] = 0.6;
  });
}

// ===================================================================== specs
/** What every level shares. */
const COMMON = {
  box: { size: 512, paint: boxFace, m: 1.0, normal: 1.4 },
  steel: { size: 512, paint: (s) => metal(s, '#7c8187', 0.42), m: 1.0 },
  doorSteel: { size: 512, paint: (s) => metal(s, '#5d6268', 0.5).grime(0.3, 3), m: 1.2 },
  painted: { size: 512, paint: (s) => metal(s, '#d9d5c9', 0.6), m: 1.5 },
};

/**
 * Each level's own (m: metres of wall/floor per texture across; mv: metres up the wall it covers, if it isn't m).
 * wall, floor and ceiling every level has; the rest are its fittings.
 */
const LEVEL_SPECS = {
  level0: {
    wall: { size: 1024, paint: wallpaper, m: 2.0 },
    floor: { size: 1024, paint: dampCarpet, m: 2.0 },
    ceiling: { size: 512, paint: ceiling, m: 1.2 },
  },
  // (level1: the Habitable Zone paints its own, maps/level1.js textures)
  // (level2: Pipe Dreams paints its own, maps/level2.js textures)
  // (level3: the Electrical Station paints its own, maps/level3.js textures)
  // (level5: the Terror Hotel paints its own, maps/level5.js textures)
  // floor 2 of a run (levels.js LEVELS.warehouse: never a round's level)
  warehouse: {
    wall: { size: 1024, paint: claddingWall, m: 3.0, mv: 5.5, normal: 2.6 },
    floor: { size: 1024, paint: warehouseFloor, m: 4.0, normal: 1.2 },
    ceiling: { size: 512, paint: roofDeck, m: 3.0, normal: 2 },
    crate: { size: 512, paint: plyCrate, m: 1.2, normal: 1.6 },
    pallet: { size: 256, paint: (s) => woodGrain(s, '#8a6a42', { rough: 0.85 }), m: 1.0 },
    shrink: { size: 512, paint: shrinkWrap, m: 1.2, normal: 1.2 },
    shutter: { size: 512, paint: rollerShutter, m: 3.0, normal: 2.4 },
    column: { size: 256, paint: steelColumn, m: 0.6, mv: 5.5 },
  },
};

/**
 * The Backrooms' textures: get(key) → { map, normalMap, roughnessMap, metres, vMetres } (generated on first use,
 * cached). `level` picks whose wall, floor and ceiling ('wallpaper' and 'carpet' still mean Level 0's). Anything it
 * doesn't paint itself (his skin) comes from Verity's texture library.
 */
/** What a map file's own textures are painted with (maps/<id>.js: textures(P) → specs shaped like LEVEL_SPECS'). */
const PAINT = {
  clamp, mix, mod, smooth, stainMask, dripMask, crackMask, wallpaper, dampCarpet, ceiling, boxFace, blockWall, garageFloor, slab, pillarPaint,
  crateFace, tunnelWall, tunnelFloor, pipeMetal, brickWall, dustFloor, hotelWall, hotelCarpet, ballroomFloor, hotelDoor, claddingWall,
  warehouseFloor, roofDeck, plyCrate, shrinkWrap, rollerShutter, steelColumn,
  Surface, fbm, vnoise, hashi, hex, ceilingTiles, cardboard, metal, rng, woodGrain, marble, plaster,
};
const ownSpecs = new Map();
/** A level's textures: its entry here, or what its map file paints (a new map), or null. */
function specsOf(level) {
  if (LEVEL_SPECS[level]) return LEVEL_SPECS[level];
  if (!ownSpecs.has(level)) { const def = mapOf(level); ownSpecs.set(level, def && def.textures ? def.textures(PAINT) : null); }
  return ownSpecs.get(level);
}

export class RoomsLib {
  /** share: another level's library (a run's floor in another level): the same base library and common textures. */
  constructor(T, renderer, level = 'level0', share = null) {
    this.T = T;
    this.renderer = renderer;
    this.level = specsOf(level) ? level : 'level0';
    this.base = share ? share.base : new TextureLib(T, renderer);
    this.aniso = this.base.aniso;
    this.paintKept = share ? share.paintKept : painter(T, this.aniso); // (painted textures kept: texcache.js)
    if (!share) this.base.painter = this.paintKept; // (his skin and the rest from Verity's library too)
    this.cache = new Map();
    this.common = share ? share.common : new Map(); // (box, steel, painted…: every level's the same)
    this.levels = share ? share.levels : new Map([[this.level, this]]);
    this.seed = 11;
  }

  /** The library for another level (floor 2's warehouse), sharing this one's base and common textures. */
  forLevel(level) {
    const id = specsOf(level) ? level : 'level0';
    let lib = this.levels.get(id);
    if (!lib) { lib = new RoomsLib(this.T, this.renderer, id, this); this.levels.set(id, lib); }
    return lib;
  }

  spec(key) {
    if (key === 'wallpaper') return LEVEL_SPECS.level0.wall;
    if (key === 'carpet') return LEVEL_SPECS.level0.floor;
    return specsOf(this.level)[key] || COMMON[key] || null;
  }

  /** The textures this level needs (painted while it loads). */
  keys() { return Object.keys(specsOf(this.level)).concat(Object.keys(COMMON)); }

  has(key) { return Boolean(this.spec(key)); }

  get(key) {
    const own = Boolean(specsOf(this.level)[key]) || key === 'wallpaper' || key === 'carpet';
    const cache = own ? this.cache : this.common;
    if (cache.has(key)) return cache.get(key);
    const spec = this.spec(key);
    if (!spec) return this.base.get(key);
    const seed = (this.seed++) * 7919 + key.length * 131;
    const paint = () => { const s = new Surface(spec.size, seed); spec.paint(s); return s.toTextures(this.T, { aniso: this.aniso, normal: spec.normal ?? 2.2 }); };
    // (kept between rounds and visits, exactly as painted: texcache.js)
    const out = { ...this.paintKept(`${own ? this.level : 'common'}:${key}:${spec.size}:${seed}`, paint), metres: spec.m || 1, vMetres: spec.mv || spec.m || 1 };
    cache.set(key, out);
    return out;
  }

  /** Has this texture been painted yet? */
  painted(key) { return this.cache.has(key) || this.common.has(key); }

  /**
   * Done with this level (floor 2's warehouse, once the elevator's left it): its own textures off the graphics card
   * (the shared ones stay). Painted again from texcache's copy if it's ever needed (an iPad hasn't the memory to spare).
   */
  release() {
    for (const out of this.cache.values()) for (const t of Object.values(out)) if (t && t.isTexture) t.dispose();
    this.cache.clear();
    if (this.levels.get(this.level) === this) this.levels.delete(this.level);
  }

  canvas(key, size, draw, opts) { return this.base.canvas(key, size, draw, opts); }

  /** A fluorescent troffer: the prismatic diffuser over two tubes, in a white steel frame (0.6 × 1.2 m). */
  panel() {
    return this.canvas('panel', [128, 256], (g, w, h) => {
      g.fillStyle = '#9a9a96'; g.fillRect(0, 0, w, h);
      g.fillStyle = '#d8d8d2'; g.fillRect(4, 4, w - 8, h - 8);
      const grd = g.createLinearGradient(10, 0, w - 10, 0);
      grd.addColorStop(0, '#e6e8e2'); grd.addColorStop(0.28, '#ffffff'); grd.addColorStop(0.5, '#eef0ea'); grd.addColorStop(0.72, '#ffffff'); grd.addColorStop(1, '#e6e8e2');
      g.fillStyle = grd; g.fillRect(10, 10, w - 20, h - 20);
      g.strokeStyle = 'rgba(150,158,160,0.35)'; g.lineWidth = 1;
      for (let y = 12; y < h - 10; y += 5) { g.beginPath(); g.moveTo(10, y); g.lineTo(w - 10, y + 3); g.stroke(); }
      for (let x = 12; x < w - 10; x += 5) { g.beginPath(); g.moveTo(x, 10); g.lineTo(x + 2, h - 10); g.stroke(); }
    });
  }

  /** A bare fluorescent tube's glow (white in the middle, falling off at the ends): any fitting's lit part. */
  tube() {
    return this.canvas('tube', [32, 128], (g, w, h) => {
      g.fillStyle = '#7a7a76'; g.fillRect(0, 0, w, h);
      const grd = g.createLinearGradient(0, 0, w, 0);
      grd.addColorStop(0, '#bdbdb8'); grd.addColorStop(0.5, '#ffffff'); grd.addColorStop(1, '#bdbdb8');
      g.fillStyle = grd; g.fillRect(2, 6, w - 4, h - 12);
      g.fillStyle = '#5a5a56'; g.fillRect(0, 0, w, 6); g.fillRect(0, h - 6, w, 6);
    });
  }

  /** A frosted glass shade (a wall lamp, a ceiling bowl, a bulb): soft, brightest in the middle. */
  frost() {
    return this.canvas('frost', 64, (g, w) => {
      const grd = g.createRadialGradient(w / 2, w / 2, 2, w / 2, w / 2, w * 0.7);
      grd.addColorStop(0, '#ffffff'); grd.addColorStop(0.6, '#e8e2d4'); grd.addColorStop(1, '#a89f8c');
      g.fillStyle = grd; g.fillRect(0, 0, w, w);
    });
  }

  /** The EXIT sign above the door: lit green once the way is open, dead and grey until then. */
  exitSign(on) {
    return this.canvas(on ? 'exitOn' : 'exitOff', [256, 96], (g, w, h) => {
      g.fillStyle = on ? '#08140b' : '#1a1a1a'; g.fillRect(0, 0, w, h);
      g.fillStyle = on ? '#3dff6e' : '#3a3d3a';
      g.font = 'bold 64px Arial, sans-serif, "Noto Color Emoji"'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText('EXIT', w * 0.58, h * 0.54);
      // the little running man
      g.save(); g.translate(w * 0.13, h * 0.5); g.lineWidth = 7; g.lineCap = 'round'; g.strokeStyle = g.fillStyle;
      g.beginPath(); g.arc(4, -26, 7, 0, TAU); g.fill();
      g.beginPath(); g.moveTo(2, -16); g.lineTo(-4, 6); g.lineTo(-16, 26); g.moveTo(-4, 6); g.lineTo(10, 18); g.lineTo(6, 30);
      g.moveTo(1, -10); g.lineTo(16, -2); g.moveTo(1, -10); g.lineTo(-14, -4); g.stroke();
      g.restore();
    });
  }

  /** Labels and stencils: 'water' (Almond Water), 'ammo', 'breaker', 'battery'. */
  label(kind) {
    return this.canvas(`label-${kind}`, [256, 128], (g, w, h) => {
      if (kind === 'water') {
        g.fillStyle = '#f2efe6'; g.fillRect(0, 0, w, h);
        g.fillStyle = '#2c5aa0'; g.fillRect(0, 0, w, 18); g.fillRect(0, h - 18, w, 18);
        g.fillStyle = '#20406f'; g.font = 'bold 34px Georgia, serif, "Noto Color Emoji"'; g.textAlign = 'center';
        g.fillText('Almond', w / 2, 60); g.fillText('Water', w / 2, 96);
        g.fillStyle = '#b07a3c'; g.beginPath(); g.ellipse(34, 64, 12, 20, 0.4, 0, TAU); g.fill();
      } else if (kind === 'ammo') {
        g.fillStyle = '#4b5232'; g.fillRect(0, 0, w, h);
        g.fillStyle = '#e8d24a'; g.font = 'bold 30px "Courier New", monospace, "Noto Color Emoji"'; g.textAlign = 'center';
        g.fillText('CARTRIDGES', w / 2, 52); g.font = 'bold 22px "Courier New", monospace, "Noto Color Emoji"'; g.fillText('8 RDS · LASER CARBINE', w / 2, 88);
        g.fillRect(14, 104, w - 28, 6);
      } else if (kind === 'vault') {
        g.fillStyle = '#c21d14'; g.fillRect(0, 0, w, h);
        g.fillStyle = '#111';
        for (let x = -h; x < w; x += 28) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x + 14, 0); g.lineTo(x + 14 + h * 0.25, h * 0.25); g.lineTo(x + h * 0.25, h * 0.25); g.fill(); }
        g.fillStyle = '#f4e9c8'; g.font = 'bold 28px Arial, sans-serif, "Noto Color Emoji"'; g.textAlign = 'center'; g.fillText('☢ VAULT LOCK', w / 2, 80);
        g.font = 'bold 15px Arial, sans-serif, "Noto Color Emoji"'; g.fillText('EVERY LOCK OPENS THE VAULT', w / 2, 106);
      } else if (kind === 'breaker') {
        g.fillStyle = '#e8c21e'; g.fillRect(0, 0, w, h);
        g.fillStyle = '#111';
        for (let x = -h; x < w; x += 28) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x + 14, 0); g.lineTo(x + 14 + h * 0.25, h * 0.25); g.lineTo(x + h * 0.25, h * 0.25); g.fill(); }
        g.font = 'bold 30px Arial, sans-serif, "Noto Color Emoji"'; g.textAlign = 'center'; g.fillText('⚡ BREAKER', w / 2, 78);
        g.font = 'bold 16px Arial, sans-serif, "Noto Color Emoji"'; g.fillText('MAIN POWER · EXIT CIRCUIT', w / 2, 104);
      } else {
        g.fillStyle = '#1b1b1d'; g.fillRect(0, 0, w, h);
        g.fillStyle = '#d4a017'; g.fillRect(0, 0, w * 0.3, h);
        g.fillStyle = '#eee'; g.font = 'bold 36px Arial, sans-serif, "Noto Color Emoji"'; g.textAlign = 'center'; g.fillText('D CELL', w * 0.62, 76);
      }
    });
  }

  /** Signs on the walls: 'volt' (DANGER: HIGH VOLTAGE), 'fuse' (a fuse box's front), 'nosmoke', 'steam' (HOT
   *  PIPES), 'aisle' (an aisle number, Level 1). */
  sign(kind, n = 0) {
    return this.canvas(`sign-${kind}-${n}`, kind === 'fuse' ? [128, 160] : [256, 160], (g, w, h) => {
      if (kind === 'fuse') {
        g.fillStyle = '#7b7f78'; g.fillRect(0, 0, w, h);
        g.fillStyle = '#6a6e68'; g.fillRect(8, 8, w - 16, h - 16);
        g.strokeStyle = '#3d403c'; g.lineWidth = 3; g.strokeRect(8, 8, w - 16, h - 16);
        g.fillStyle = '#e2c21c'; g.beginPath(); g.moveTo(w / 2, 26); g.lineTo(w / 2 + 26, 70); g.lineTo(w / 2 - 26, 70); g.closePath(); g.fill();
        g.fillStyle = '#111'; g.font = 'bold 30px Arial, sans-serif, "Noto Color Emoji"'; g.textAlign = 'center'; g.fillText('⚡', w / 2, 64);
        g.fillStyle = '#c9c4b4'; g.fillRect(w * 0.25, 96, w * 0.5, 20);
        g.fillStyle = '#333'; g.font = 'bold 13px "Courier New", monospace, "Noto Color Emoji"'; g.fillText(`DB-${100 + (n * 37) % 900}`, w / 2, 111);
        g.fillStyle = '#2b2b29'; g.fillRect(w - 26, h / 2 - 12, 8, 24); // the latch
        return;
      }
      const [bg, fg, title, line] = {
        volt: ['#e3e0d4', '#b4171c', 'DANGER', 'HIGH VOLTAGE'],
        steam: ['#e1c21e', '#141414', 'CAUTION', 'HOT PIPES · STEAM'],
        nosmoke: ['#e3e0d4', '#b4171c', 'NO SMOKING', 'FLAMMABLE'],
        aisle: ['#1d3f7a', '#f2f2ee', `AISLE ${n}`, 'NO STACKING ABOVE LINE'],
      }[kind] || ['#ddd', '#222', '', ''];
      g.fillStyle = bg; g.fillRect(0, 0, w, h);
      if (kind !== 'aisle') { g.fillStyle = fg; g.fillRect(0, 0, w, 54); }
      g.fillStyle = kind === 'aisle' ? fg : bg; g.font = 'bold 40px Arial, sans-serif, "Noto Color Emoji"'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(title, w / 2, kind === 'aisle' ? 62 : 29);
      g.fillStyle = kind === 'aisle' ? fg : fg; g.font = 'bold 24px Arial, sans-serif, "Noto Color Emoji"';
      g.fillText(line, w / 2, kind === 'aisle' ? 118 : 104);
      if (kind === 'volt') { g.font = 'bold 36px Arial, sans-serif, "Noto Color Emoji"'; g.fillText('⚡', w / 2, 140); }
      // grime
      const grd = g.createLinearGradient(0, 0, 0, h); grd.addColorStop(0, 'rgba(40,30,20,0)'); grd.addColorStop(1, 'rgba(40,30,20,0.35)');
      g.fillStyle = grd; g.fillRect(0, 0, w, h);
    });
  }

  /**
   * The brass number plates on the hotel's doors: an atlas of 16 (4 × 4), numbers that make no sense. Returns
   * { tex, uv(k) → [u0, v0, u1, v1] }.
   */
  placards() {
    const tex = this.canvas('placards', [512, 256], (g, w, h, r) => {
      const cw = w / 4; const chh = h / 4;
      for (let k = 0; k < 16; k++) {
        const x = (k % 4) * cw; const y = Math.floor(k / 4) * chh;
        const grd = g.createLinearGradient(x, y, x, y + chh);
        grd.addColorStop(0, '#d8b45c'); grd.addColorStop(0.5, '#a7842f'); grd.addColorStop(1, '#6e5418');
        g.fillStyle = grd; g.fillRect(x, y, cw, chh);
        g.strokeStyle = '#4a370e'; g.lineWidth = 4; g.strokeRect(x + 5, y + 5, cw - 10, chh - 10);
        const num = [Math.floor(r() * 900) + 100, Math.floor(r() * 90) + 10, Math.floor(r() * 9000) + 1000][Math.floor(r() * 3)];
        const odd = r() < 0.15 ? ['∞', '0', '-1', '13½', '???'][Math.floor(r() * 5)] : String(num);
        g.fillStyle = '#2a1d05'; g.font = 'bold 34px Georgia, serif, "Noto Color Emoji"'; g.textAlign = 'center'; g.textBaseline = 'middle';
        g.fillText(odd, x + cw / 2, y + chh / 2 + 2);
      }
    });
    return { tex, uv: (k) => { const c = k % 4; const rr = Math.floor(k / 4) % 4; return [c / 4, 1 - (rr + 1) / 4, (c + 1) / 4, 1 - rr / 4]; } };
  }

  /**
   * The warehouse's signs, an atlas of 16 (4 × 4): AISLE 1–12 (hanging at the ends of the racks), then DOCK 1–4 (over the
   * roller shutters). Returns { tex, uv(k) → [u0, v0, u1, v1] }.
   */
  aisleSigns() {
    const tex = this.canvas('aisleSigns', [512, 256], (g, w, h) => {
      const cw = w / 4; const ch = h / 4;
      for (let k = 0; k < 16; k++) {
        const x = (k % 4) * cw; const y = Math.floor(k / 4) * ch;
        const dock = k >= 12;
        g.fillStyle = dock ? '#e3c22b' : '#1d4f8f'; g.fillRect(x, y, cw, ch);
        g.strokeStyle = dock ? '#1a1814' : '#e8ecf0'; g.lineWidth = 3; g.strokeRect(x + 4, y + 4, cw - 8, ch - 8);
        g.fillStyle = dock ? '#1a1814' : '#f2f4f6'; g.textAlign = 'center'; g.textBaseline = 'middle';
        g.font = 'bold 15px Arial, sans-serif, "Noto Color Emoji"'; g.fillText(dock ? 'DOCK' : 'AISLE', x + cw / 2, y + ch * 0.32);
        g.font = 'bold 26px Arial, sans-serif, "Noto Color Emoji"'; g.fillText(String(dock ? k - 11 : k + 1), x + cw / 2, y + ch * 0.68);
        // (grime)
        const grd = g.createLinearGradient(0, y, 0, y + ch); grd.addColorStop(0, 'rgba(20,16,10,0)'); grd.addColorStop(1, 'rgba(20,16,10,0.3)');
        g.fillStyle = grd; g.fillRect(x, y, cw, ch);
      }
    });
    return { tex, uv: (k) => { const c = k % 4; const rr = Math.floor(k / 4) % 4; return [c / 4, 1 - (rr + 1) / 4, (c + 1) / 4, 1 - rr / 4]; } };
  }

  /** A puddle (an alpha map: white is water): a soft-edged irregular blob. n: which of four shapes. */
  puddle(n = 0) {
    return this.canvas(`puddle-${n}`, 128, (g, w) => {
      g.fillStyle = '#000'; g.fillRect(0, 0, w, w);
      const r = rng(n * 131 + 7);
      for (let k = 0; k < 7; k++) {
        const x = w * (0.3 + r() * 0.4); const y = w * (0.3 + r() * 0.4); const rad = w * (0.12 + r() * 0.16);
        const grd = g.createRadialGradient(x, y, 0, x, y, rad);
        grd.addColorStop(0, 'rgba(255,255,255,1)'); grd.addColorStop(0.7, 'rgba(255,255,255,0.9)'); grd.addColorStop(1, 'rgba(255,255,255,0)');
        g.fillStyle = grd; g.beginPath(); g.arc(x, y, rad, 0, TAU); g.fill();
      }
    }, { srgb: false });
  }

  /** A scrap of paper on the floor (Level 2's litter): an off-white sheet with a few lines on it. */
  scrap() {
    return this.canvas('scrap', [64, 80], (g, w, h) => {
      g.fillStyle = '#cfc8b4'; g.fillRect(0, 0, w, h);
      g.strokeStyle = 'rgba(40,40,60,0.5)'; g.lineWidth = 1.2;
      for (let y = 14; y < h - 6; y += 7) { g.beginPath(); g.moveTo(6, y); g.lineTo(w - 6 - (y % 3) * 6, y); g.stroke(); }
      const grd = g.createRadialGradient(w * 0.7, h * 0.7, 2, w * 0.7, h * 0.7, w);
      grd.addColorStop(0, 'rgba(70,50,20,0.35)'); grd.addColorStop(1, 'rgba(70,50,20,0)');
      g.fillStyle = grd; g.fillRect(0, 0, w, h);
    });
  }

  /** A wet shoe print (alpha), for the trails he can see. */
  footprint() {
    return this.canvas('footprint', [64, 128], (g, w, h) => {
      g.clearRect(0, 0, w, h);
      const grd = g.createRadialGradient(w / 2, h * 0.3, 2, w / 2, h * 0.3, w * 0.45);
      grd.addColorStop(0, 'rgba(255,255,255,0.95)'); grd.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = grd; g.beginPath(); g.ellipse(w / 2, h * 0.3, w * 0.36, h * 0.26, 0, 0, TAU); g.fill();
      const grd2 = g.createRadialGradient(w / 2, h * 0.78, 2, w / 2, h * 0.78, w * 0.32);
      grd2.addColorStop(0, 'rgba(255,255,255,0.85)'); grd2.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = grd2; g.beginPath(); g.ellipse(w / 2, h * 0.78, w * 0.28, h * 0.16, 0, 0, TAU); g.fill();
    }, { srgb: false });
  }

  /** A soft round dot (lasers, sparks, glows). */
  dot() {
    return this.canvas('dot', 64, (g, w) => {
      const grd = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2);
      grd.addColorStop(0, 'rgba(255,255,255,1)'); grd.addColorStop(0.25, 'rgba(255,255,255,0.8)'); grd.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = grd; g.fillRect(0, 0, w, w);
    }, { srgb: false });
  }

  /** A soft, ragged puff (steam, dust): alpha. */
  puff() {
    return this.canvas('puff', 128, (g, w) => {
      g.clearRect(0, 0, w, w);
      const r = rng(77);
      for (let k = 0; k < 14; k++) {
        const x = w * (0.25 + r() * 0.5); const y = w * (0.25 + r() * 0.5); const rad = w * (0.1 + r() * 0.2);
        const grd = g.createRadialGradient(x, y, 0, x, y, rad);
        grd.addColorStop(0, 'rgba(255,255,255,0.32)'); grd.addColorStop(1, 'rgba(255,255,255,0)');
        g.fillStyle = grd; g.beginPath(); g.arc(x, y, rad, 0, TAU); g.fill();
      }
    }, { srgb: false });
  }

  flashCookie() { return this.base.flashCookie(); }

  /** The shipping label on his parcels (the office game's: his face, "VERITY™ Personal Helper Friend"). */
  parcelLabel() { return this.base.parcelLabel(); }
}
