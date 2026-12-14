// Run from Verity — Practice mode's scenery: the long tube the parkour course runs down, and the levels far below it.
//
// The course runs toward +Z from z = 0 (platforms within x -8..8, y -2..14). Round it, a tube (radius 28, its axis
// along Z at x 0, y 2): dark steel panels, a glowing rib every 16 m, strips of yellow chase lights racing away down the
// length, a lit ledge along each side, the level's name on the wall where each level starts, and a glow at the far end.
// Its floor is the ground you fall to (y = -12): the game's maps, roofless, seen from above, one after another in bands
// 64 m long, in a shuffled order that repeats every ten (Level 0 first), their edges interlocking like fingers with
// pieces of each strayed into the next and a seam of glitch-light wherever two levels touch. Each band is built from
// 4 m cells of that level (its walls and floor painted with the game's own painters, its signature props, its lights'
// colour baked in); a few things move: lights flicker and whole stretches go out, the pool shimmers, arcs crack in the
// Electrical Station, red beacons turn in the Military Complex, a train runs through the Night Subway, and now and then
// Verity floats along below and looks up at you. Winter: snow on everything, flakes falling down the tube, festive bulbs
// on the ribs, presents lying about, and Verity in a Santa hat.
//
// Everything decorative stays at y <= -8 (the ledge and the levels) or on the tube wall (radius 26.8+), never in the
// platforms' corridor. All of it is instanced or merged: one material for the levels (painted atlas, baked light: no
// lights at all), one for glows, a fixed set of meshes, rebuilt in place as you go (nothing grows).
//
//   createScenery(THREE, scene, { winter, low }) → { update(playerZ, dt, lookBack), dispose(), far }
//   (far: the camera's far plane needs at least this; fog: if the scene has none it gets one, put back on dispose)

import { RoomsLib } from '../engine/textures.js';
import { Surface } from '../../verity/engine/textures.js';
import { mapOf } from '../engine/maps/index.js';
import { WRAPS } from '../engine/winter.js';

const CELL = 4; const COLS = 12; const X0 = -24; const GY = -12; // (cells across x -24..24; the ground)
const BAND = 64; const RPB = BAND / CELL; // (a level's band along z, rows in it)
const AXIS_Y = 2; const R = 28; // (the tube)
const LEDGE_Y = -9; const RIB_EVERY = 16;
export const LEVELS = ['level0', 'level1', 'level2', 'level3', 'level5', 'military', 'containment', 'poolrooms', 'mall', 'subway'];
const TAU = Math.PI * 2;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

function hash(a, b = 0, c = 0) {
  let x = Math.imul(a | 0, 0x27d4eb2d) ^ Math.imul((b | 0) + 0x3c6ef372, 0x165667b1) ^ Math.imul((c | 0) + 0x5bd1e995, 0x9e3779b1);
  x = Math.imul(x ^ (x >>> 15), 0x85ebca6b); x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35); x ^= x >>> 16;
  return (x >>> 0) / 4294967296;
}

// ------------------------------------------------------------------ which level is where
function rawPerm(c) {
  const a = LEVELS.map((_, k) => k);
  for (let k = a.length - 1; k > 0; k--) { const r = Math.floor(hash(c, k, 77) * (k + 1)); const t = a[k]; a[k] = a[r]; a[r] = t; }
  if (c === 0) { const z = a.indexOf(0); a[z] = a[0]; a[0] = 0; } // (Level 0 first, as in the game)
  if (c === -1 && a[9] === 0) { a[9] = a[8]; a[8] = 0; }
  return a;
}
const perms = new Map();
function perm(c) {
  let p = perms.get(c);
  if (!p) {
    p = rawPerm(c);
    if (c !== 0 && p[0] === rawPerm(c - 1)[9]) { const t = p[0]; p[0] = p[1]; p[1] = t; } // (never the same level twice running)
    if (perms.size > 24) perms.clear();
    perms.set(c, p);
  }
  return p;
}
/** The level (index into LEVELS) of band b (z from 64b). */
export function bandLevel(b) { const c = Math.floor(b / 10); return perm(c)[b - c * 10]; }
/** Where band b starts in column i: fingers of each level reaching into the next. */
function jag(i, b) {
  const ph = Math.floor(hash(b, 3, 9) * 4);
  const f = Math.floor((i + ph) / 2) % 2 ? 1 : -1;
  return f * (hash(b, 5, 1) < 0.5 ? 8 : 12) + (hash(i, b, 4) < 0.3 ? 4 * f : 0);
}
/** The band cell (i, j) belongs to (row j: z 4j..4j+4). */
function cellBand(i, j) {
  const z = j * CELL + 2; let b = Math.floor(z / BAND);
  if (z < b * BAND + jag(i, b)) b--; else if (z >= (b + 1) * BAND + jag(i, b + 1)) b++;
  const zs = z - b * BAND; const ze = (b + 1) * BAND - z;
  if (zs < 20 && hash(i, j, 11) < 0.1) b--; else if (ze < 20 && hash(i, j, 12) < 0.1) b++; // (islands of the next)
  return b;
}

// ------------------------------------------------------------------ the atlas
const SLOT = 128; const PAD = 8; const ASZ = 1024; const PER = ASZ / SLOT;
const PAINTED = [
  ['l0wall', 'level0', 'wall'], ['l0floor', 'level0', 'floor'],
  ['l1wall', 'level1', 'wall'], ['l1floor', 'level1', 'floor'], ['l1crate', 'level1', 'crate'], ['l1shrink', 'level1', 'shrink'], ['l1pillar', 'level1', 'pillar'],
  ['l2wall', 'level2', 'wall'], ['l2floor', 'level2', 'floor'], ['l2pipe', 'level2', 'pipe'], ['l2stone', 'level2', 'stone'],
  ['l3wall', 'level3', 'wall'], ['l3floor', 'level3', 'floor'], ['l3cab', 'level3', 'cabinet'],
  ['l5wall', 'level5', 'wall'], ['l5floor', 'level5', 'floor'], ['l5hall', 'level5', 'hallFloor'], ['l5wood', 'level5', 'wood'], ['l5runner', 'level5', 'runner'], ['l5door', 'level5', 'door'], ['l5tile', 'level5', 'tile'], ['l5rug', 'level5', 'rug'],
  ['milwall', 'military', 'wall'], ['milfloor', 'military', 'floor'],
  ['labwall', 'containment', 'wall'], ['labfloor', 'containment', 'floor'],
  ['poolwall', 'poolrooms', 'wall'], ['poolfloor', 'poolrooms', 'floor'],
  ['mallwall', 'mall', 'wall'], ['mallfloor', 'mall', 'floor'],
  ['subwall', 'subway', 'wall'], ['subfloor', 'subway', 'floor'],
  ['box', 'level0', 'box'], ['steel', 'level0', 'steel'],
];
const FALLBACK = { wall: '#8a8478', floor: '#5a5650' };

function faceDraw(g, S, o = {}) {
  // Verity's face (engine face.js): a lemon-yellow ball, two small close-set black ovals, one thin U of a smile with a
  // tiny upturned tick at each end. Face units: the ball's radius = S/2, y up.
  const c = S / 2; const k = S / 2;
  const P = (x, y) => [c + x * k, c - y * k];
  const grd = g.createRadialGradient(c - k * 0.3, c - k * 0.35, k * 0.1, c, c, k * 1.05);
  grd.addColorStop(0, '#fff27a'); grd.addColorStop(0.55, '#f7d917'); grd.addColorStop(1, '#d9b000');
  g.fillStyle = grd; g.fillRect(0, 0, S, S);
  g.fillStyle = '#0a0a0a';
  const blink = o.blink || 0;
  for (const s of [-1, 1]) { const [x, y] = P(0.2 * s, 0.18); g.beginPath(); g.ellipse(x, y, 0.058 * k * (o.eyeW || 1), 0.12 * k * (1 - 0.9 * blink) * (o.eyeH || 1), 0, 0, TAU); g.fill(); }
  const m = o.mood ?? 0.8; const w = 0.42 + 0.3 * m; const kk = 0.38 * m; const cc = -0.32 - 0.13 * m;
  g.strokeStyle = '#0a0a0a'; g.lineWidth = 0.052 * k; g.lineCap = 'round';
  g.beginPath();
  for (let t = 0; t <= 40; t++) { const x = -w + (2 * w * t) / 40; const y = cc + (kk * x * x) / (w * w); const [px, py] = P(x, y); if (t) g.lineTo(px, py); else g.moveTo(px, py); }
  g.stroke();
  g.lineWidth = 0.04 * k;
  for (const s of [-1, 1]) {
    const ex = s * w; const ey = cc + kk; const tx = s; const ty = (2 * kk) / w; const tl = Math.hypot(tx, ty);
    const nx = -ty / tl; const ny = tx / tl;
    const [ax, ay] = P(ex - nx * 0.05, ey - ny * 0.05); const [bx, by] = P(ex + nx * 0.05, ey + ny * 0.05);
    g.beginPath(); g.moveTo(ax, ay); g.lineTo(bx, by); g.stroke();
  }
}
export { faceDraw };

const DRAWN = {
  white: (g, S) => { g.fillStyle = '#fff'; g.fillRect(0, 0, S, S); },
  radial: (g, S) => { const r = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2); r.addColorStop(0, '#fff'); r.addColorStop(0.25, 'rgba(255,255,255,0.55)'); r.addColorStop(0.6, 'rgba(255,255,255,0.12)'); r.addColorStop(1, '#000'); g.fillStyle = '#000'; g.fillRect(0, 0, S, S); g.fillStyle = r; g.fillRect(0, 0, S, S); },
  caustic: (g, S) => {
    g.fillStyle = '#000'; g.fillRect(0, 0, S, S); g.strokeStyle = 'rgba(200,255,255,0.8)'; g.lineWidth = 2;
    for (let k = 0; k < 9; k++) { g.beginPath(); for (let x = -4; x <= S + 4; x += 4) { const y = (k + 0.5) * S / 9 + Math.sin(x * 0.11 + k * 1.7) * 5 + Math.sin(x * 0.05 + k) * 3; if (x < 0) g.moveTo(x, y); else g.lineTo(x, y); } g.stroke(); }
    for (let k = 0; k < 9; k++) { g.beginPath(); for (let y = -4; y <= S + 4; y += 4) { const x = (k + 0.5) * S / 9 + Math.sin(y * 0.13 + k * 2.3) * 5; if (y < 0) g.moveTo(x, y); else g.lineTo(x, y); } g.stroke(); }
  },
  hazard: (g, S) => { g.fillStyle = '#e8c21e'; g.fillRect(0, 0, S, S); g.fillStyle = '#151515'; for (let k = -4; k < 8; k++) { g.beginPath(); g.moveTo(k * S / 4, 0); g.lineTo(k * S / 4 + S / 8, 0); g.lineTo(k * S / 4 + S / 8 + S, S); g.lineTo(k * S / 4 + S, S); g.fill(); } },
  water: (g, S) => {
    g.fillStyle = '#27a9c2'; g.fillRect(0, 0, S, S); g.strokeStyle = 'rgba(255,255,255,0.22)'; g.lineWidth = 1;
    for (let k = 0; k <= 8; k++) { g.beginPath(); g.moveTo(k * S / 8, 0); g.lineTo(k * S / 8, S); g.stroke(); g.beginPath(); g.moveTo(0, k * S / 8); g.lineTo(S, k * S / 8); g.stroke(); }
    g.strokeStyle = 'rgba(210,255,255,0.35)'; g.lineWidth = 2;
    for (let k = 0; k < 6; k++) { g.beginPath(); for (let x = 0; x <= S; x += 4) { const y = (k + 0.5) * S / 6 + Math.sin(x * 0.15 + k) * 3; if (x) g.lineTo(x, y); else g.moveTo(x, y); } g.stroke(); }
  },
  lane: (g, S) => { DRAWN.water(g, S); g.fillStyle = '#123a6a'; g.fillRect(S * 0.45, 0, S * 0.1, S); },
  track: (g, S) => {
    for (let y = 0; y < S; y += 2) for (let x = 0; x < S; x += 2) { const v = 40 + Math.floor(hash(x, y, 9) * 45); g.fillStyle = `rgb(${v},${v - 4},${v - 8})`; g.fillRect(x, y, 2, 2); }
    g.fillStyle = '#4a3424'; for (let k = 0; k < 6; k++) g.fillRect(S * 0.1, (k + 0.3) * S / 6, S * 0.8, S / 14);
    g.fillStyle = '#9aa0a8'; g.fillRect(S * 0.26, 0, S * 0.05, S); g.fillRect(S * 0.69, 0, S * 0.05, S);
    g.fillStyle = '#c9a040'; g.fillRect(S * 0.88, 0, S * 0.04, S);
  },
  face: (g, S) => faceDraw(g, S),
  glass: (g, S) => { const l = g.createLinearGradient(0, 0, S, S); l.addColorStop(0, 'rgba(120,200,230,0.5)'); l.addColorStop(0.5, 'rgba(40,90,120,0.3)'); l.addColorStop(1, 'rgba(120,200,230,0.45)'); g.fillStyle = '#000'; g.fillRect(0, 0, S, S); g.fillStyle = l; g.fillRect(0, 0, S, S); g.fillStyle = 'rgba(255,255,255,0.35)'; g.beginPath(); g.moveTo(S * 0.2, 0); g.lineTo(S * 0.35, 0); g.lineTo(S * 0.05, S); g.lineTo(-S * 0.1, S); g.fill(); },
  arc: (g, S) => { g.fillStyle = '#000'; g.fillRect(0, 0, S, S); for (const [w, col] of [[7, 'rgba(90,150,255,0.5)'], [2.5, '#e8f4ff']]) { g.strokeStyle = col; g.lineWidth = w; g.beginPath(); let x = S / 2; g.moveTo(x, 4); for (let y = 12; y < S - 4; y += 10) { x = S / 2 + (hash(y, 3, 1) - 0.5) * S * 0.55; g.lineTo(x, y); } g.lineTo(S / 2, S - 4); g.stroke(); } },
  beam: (g, S) => { g.fillStyle = '#000'; g.fillRect(0, 0, S, S); const l = g.createLinearGradient(0, 0, S, 0); l.addColorStop(0, '#fff'); l.addColorStop(1, '#000'); g.fillStyle = l; g.beginPath(); g.moveTo(0, S / 2 - 2); g.lineTo(S, 0); g.lineTo(S, S); g.lineTo(0, S / 2 + 2); g.fill(); },
  sandbag: (g, S) => { g.fillStyle = '#6e6046'; g.fillRect(0, 0, S, S); for (let r = 0; r < 4; r++) for (let k = -1; k < 3; k++) { const x = k * S / 2 + (r % 2) * S / 4; g.fillStyle = r % 2 ? '#a8956a' : '#9c8a60'; g.beginPath(); g.ellipse(x + S / 4, r * S / 4 + S / 8, S / 4 - 2, S / 8 - 2, 0, 0, TAU); g.fill(); } },
  ammo: (g, S) => { g.fillStyle = '#3e4a2a'; g.fillRect(0, 0, S, S); g.fillStyle = '#2c3520'; g.fillRect(0, 0, S, 8); g.fillRect(0, S - 8, S, 8); g.fillStyle = '#d4b23a'; g.fillRect(0, S * 0.42, S, S * 0.14); g.fillStyle = '#e8e0c0'; g.font = `bold ${S * 0.16}px Arial`; g.fillText('5.56', S * 0.08, S * 0.33); },
  camo: (g, S) => { g.fillStyle = '#56603a'; g.fillRect(0, 0, S, S); const cols = ['#3d4628', '#6b6b47', '#2a2f1c']; for (let k = 0; k < 26; k++) { g.fillStyle = cols[k % 3]; g.beginPath(); g.ellipse(hash(k, 1) * S, hash(k, 2) * S, 6 + hash(k, 3) * 14, 4 + hash(k, 4) * 9, hash(k, 5) * 3, 0, TAU); g.fill(); } },
  rack: (g, S) => { g.fillStyle = '#16181c'; g.fillRect(0, 0, S, S); for (let r = 0; r < 12; r++) { g.fillStyle = '#23262c'; g.fillRect(6, r * S / 12 + 2, S - 12, S / 12 - 4); g.fillStyle = hash(r, 1) < 0.5 ? '#39ff7a' : '#3aa0ff'; g.fillRect(S - 22, r * S / 12 + 4, 4, 3); g.fillStyle = '#ffb030'; if (hash(r, 2) < 0.4) g.fillRect(S - 30, r * S / 12 + 4, 4, 3); } },
  screen: (g, S) => { g.fillStyle = '#04140e'; g.fillRect(0, 0, S, S); g.strokeStyle = '#38ffb0'; g.lineWidth = 2; g.beginPath(); for (let x = 0; x <= S; x += 4) { const y = S * 0.55 + Math.sin(x * 0.12) * S * 0.18; if (x) g.lineTo(x, y); else g.moveTo(x, y); } g.stroke(); g.fillStyle = '#38ffb0'; for (let k = 0; k < 5; k++) g.fillRect(8, 8 + k * 9, 20 + hash(k, 7) * 60, 4); },
  windows: (g, S) => { g.fillStyle = '#c9ced6'; g.fillRect(0, 0, S, S); g.fillStyle = '#2a4fae'; g.fillRect(0, S * 0.72, S, S * 0.1); for (let k = 0; k < 4; k++) { g.fillStyle = '#ffeaa8'; g.fillRect(k * S / 4 + 6, S * 0.2, S / 4 - 12, S * 0.4); } },
  shopA: (g, S) => shop(g, S, '#d6304a', '#fff3d0', 'SALE'),
  shopB: (g, S) => shop(g, S, '#2a6fd6', '#ffffff', 'TOYS'),
  shopC: (g, S) => shop(g, S, '#1f9a5a', '#f8ffe8', 'FOOD'),
  shopD: (g, S) => shop(g, S, '#8a3ad6', '#ffe8ff', 'GAMES'),
  grate: (g, S) => { g.fillStyle = '#2a2c30'; g.fillRect(0, 0, S, S); g.fillStyle = '#6a6e74'; for (let k = 0; k < 16; k++) { g.fillRect(k * S / 16, 0, 2, S); g.fillRect(0, k * S / 16, S, 2); } },
  stripe: (g, S) => { g.fillStyle = '#ffffff'; g.fillRect(0, 0, S, S); g.fillStyle = '#c8102e'; for (let k = 0; k < 4; k++) g.fillRect(0, k * S / 4, S, S / 8); },
  bedding: (g, S) => { g.fillStyle = '#7a1a1e'; g.fillRect(0, 0, S, S); g.fillStyle = '#b08a3a'; g.fillRect(0, S * 0.2, S, S * 0.05); g.fillStyle = '#efe8dc'; g.fillRect(0, 0, S, S * 0.18); },
  present0: (g, S) => present(g, S, WRAPS[0]), present1: (g, S) => present(g, S, WRAPS[1]), present2: (g, S) => present(g, S, WRAPS[2]), present3: (g, S) => present(g, S, WRAPS[3]),
};
function shop(g, S, bg, fg, word) {
  g.fillStyle = bg; g.fillRect(0, 0, S, S); g.fillStyle = 'rgba(0,0,0,0.25)'; g.fillRect(0, S * 0.8, S, S * 0.2);
  g.fillStyle = fg; g.font = `bold ${Math.floor(S * 0.3)}px Arial, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(word, S / 2, S * 0.42);
}
function present(g, S, w) {
  const hx = (n) => `#${n.toString(16).padStart(6, '0')}`;
  g.fillStyle = hx(w.paper); g.fillRect(0, 0, S, S); g.fillStyle = hx(w.stripe);
  for (let k = -2; k < 8; k++) { g.beginPath(); g.moveTo(k * S / 4, 0); g.lineTo(k * S / 4 + S / 12, 0); g.lineTo(k * S / 4 + S / 12 + S / 2, S); g.lineTo(k * S / 4 + S / 2, S); g.fill(); }
  g.fillStyle = hx(w.ribbon); g.fillRect(S * 0.42, 0, S * 0.16, S); g.fillRect(0, S * 0.42, S, S * 0.16);
}

let ATLAS = null; // (painted once a page: { canvas, rects })
function paintAtlas(THREE) {
  if (ATLAS) return ATLAS;
  const canvas = document.createElement('canvas'); canvas.width = canvas.height = ASZ;
  const g = canvas.getContext('2d');
  const rects = {}; let n = 0;
  const S = SLOT - PAD * 2;
  const tmp = document.createElement('canvas'); tmp.width = tmp.height = S; const tg = tmp.getContext('2d');
  const place = (name) => {
    const sx = (n % PER) * SLOT; const sy = Math.floor(n / PER) * SLOT; n++;
    // the tile and a wrapped border round it, inside its slot (so it filters seamlessly at its edges)
    g.save(); g.beginPath(); g.rect(sx, sy, SLOT, SLOT); g.clip();
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) g.drawImage(tmp, sx + PAD + dx * S, sy + PAD + dy * S);
    g.restore();
    rects[name] = [(sx + PAD + 0.5) / ASZ, 1 - (sy + PAD + S - 0.5) / ASZ, (sx + PAD + S - 0.5) / ASZ, 1 - (sy + PAD + 0.5) / ASZ];
  };
  const libs = new Map();
  const fakeRenderer = { capabilities: { getMaxAnisotropy: () => 1 } };
  const slots = [];
  for (const [name, level, key] of PAINTED) slots.push([name, () => {
    let lib = libs.get(level); if (!lib) { lib = new RoomsLib(THREE, fakeRenderer, level); libs.set(level, lib); }
    const spec = lib.spec(key);
    const s = new Surface(S, 1000 + name.length * 37 + name.charCodeAt(0));
    spec.paint(s);
    const img = tg.createImageData(S, S);
    for (let i = 0; i < S * S; i++) { img.data[i * 4] = clamp(s.col[i * 3], 0, 1) * 255; img.data[i * 4 + 1] = clamp(s.col[i * 3 + 1], 0, 1) * 255; img.data[i * 4 + 2] = clamp(s.col[i * 3 + 2], 0, 1) * 255; img.data[i * 4 + 3] = 255; }
    tg.putImageData(img, 0, 0);
  }, key]);
  for (const name of Object.keys(DRAWN)) slots.push([name, () => { tg.clearRect(0, 0, S, S); DRAWN[name](tg, S); }]);
  const t0 = performance.now();
  for (const [name, paint, key] of slots) {
    try { paint(); } catch { tg.fillStyle = FALLBACK[key] || '#888'; tg.fillRect(0, 0, S, S); }
    place(name);
  }
  ATLAS = { canvas, rects, ms: performance.now() - t0 };
  return ATLAS;
}

// ------------------------------------------------------------------ a cell's geometry (baked light)
const SNOW = [0.9, 0.93, 0.98];
class Tpl {
  constructor(env, lv, opts = {}) {
    this.env = env; this.lv = lv; // lv: { amb: [r,g,b] (linear), snow }
    this.P = []; this.N = []; this.UV = []; this.B = []; this.G = []; // positions, normals, uvs, base colours, glow flags
    this.lamps = []; this.glows = [];
    this.fine = opts.fine ?? 4;
  }
  col(c) { const k = this.env.color.setHex(c); return [k.r, k.g, k.b]; }
  tile(t) { return this.env.rects[t || 'white'] || this.env.rects.white; }
  vert(p, n, uv, base, glow) { this.P.push(p[0], p[1], p[2]); this.N.push(n[0], n[1], n[2]); this.UV.push(uv[0], uv[1]); this.B.push(base[0], base[1], base[2]); this.G.push(glow ? 1 : 0); }
  /** A face: corner o, edges U and V (U × V = outward), split so each piece covers at most a tile's metres. */
  face(o, U, V, n, o2) {
    const r = this.tile(o2.t); const m = o2.m || 2;
    const lu = Math.hypot(U[0], U[1], U[2]); const lv = Math.hypot(V[0], V[1], V[2]);
    const nu = o2.whole ? 1 : clamp(Math.round(lu / m), 1, 4); const nv = o2.whole ? 1 : clamp(Math.round(lv / m), 1, 4);
    const su = o2.whole ? 1 : Math.min(1, lu / nu / m); const sv = o2.whole ? 1 : Math.min(1, lv / nv / m);
    const base = this.col(o2.c ?? 0xffffff); const glow = Boolean(o2.glow);
    const P = (a, b) => [o[0] + U[0] * a + V[0] * b, o[1] + U[1] * a + V[1] * b, o[2] + U[2] * a + V[2] * b];
    const T = (a, b) => [r[0] + (r[2] - r[0]) * a, r[1] + (r[3] - r[1]) * b];
    for (let i = 0; i < nu; i++) {
      for (let j = 0; j < nv; j++) {
        const a0 = i / nu; const a1 = (i + 1) / nu; const b0 = j / nv; const b1 = (j + 1) / nv;
        const p00 = P(a0, b0); const p10 = P(a1, b0); const p11 = P(a1, b1); const p01 = P(a0, b1);
        const t00 = T(0, 0); const t10 = T(su, 0); const t11 = T(su, sv); const t01 = T(0, sv);
        this.vert(p00, n, t00, base, glow); this.vert(p10, n, t10, base, glow); this.vert(p11, n, t11, base, glow);
        this.vert(p00, n, t00, base, glow); this.vert(p11, n, t11, base, glow); this.vert(p01, n, t01, base, glow);
      }
    }
  }
  tri(a, b, c, n, o2) { const r = this.tile(o2.t); const base = this.col(o2.c ?? 0xffffff); const uv = [(r[0] + r[2]) / 2, (r[1] + r[3]) / 2]; for (const p of [a, b, c]) this.vert(p, n, uv, base, o2.glow); }
  /** A box (no bottom). o: { t tile, c colour, m metres per tile, glow, top: {t, c}, sides: false } */
  box(x0, y0, z0, x1, y1, z1, o = {}) {
    if (x0 > x1) [x0, x1] = [x1, x0]; if (z0 > z1) [z0, z1] = [z1, z0];
    const dx = x1 - x0; const dy = y1 - y0; const dz = z1 - z0;
    const top = o.top ? { ...o, ...o.top } : o;
    this.face([x0, y1, z1], [dx, 0, 0], [0, 0, -dz], [0, 1, 0], top);
    if (o.sides === false) return this;
    this.face([x0, y0, z1], [dx, 0, 0], [0, dy, 0], [0, 0, 1], o);
    this.face([x1, y0, z0], [-dx, 0, 0], [0, dy, 0], [0, 0, -1], o);
    this.face([x1, y0, z1], [0, 0, -dz], [0, dy, 0], [1, 0, 0], o);
    this.face([x0, y0, z0], [0, 0, dz], [0, dy, 0], [-1, 0, 0], o);
    if (o.bottom) this.face([x0, y0, z0], [dx, 0, 0], [0, 0, dz], [0, -1, 0], o);
    return this;
  }
  /** A prism round an axis ('y', 'x' or 'z') through (x, y, z) from a0 to a1 along it, radius r, seg sides. */
  prism(axis, x, y, z, a0, a1, r, o = {}, seg = 6) {
    const A = axis === 'y' ? [0, 1, 0] : axis === 'z' ? [0, 0, 1] : [1, 0, 0];
    const B = axis === 'y' ? [0, 0, 1] : axis === 'z' ? [1, 0, 0] : [0, 1, 0];
    const C = axis === 'y' ? [1, 0, 0] : axis === 'z' ? [0, 1, 0] : [0, 0, 1];
    const L = a1 - a0; const c0 = [x + A[0] * a0, y + A[1] * a0, z + A[2] * a0];
    if (axis === 'y') c0[1] = a0; if (axis === 'x') c0[0] = a0; if (axis === 'z') c0[2] = a0;
    const q = (a, along) => { const cs = Math.cos(a) * r; const sn = Math.sin(a) * r; return [c0[0] + B[0] * cs + C[0] * sn + A[0] * along, c0[1] + B[1] * cs + C[1] * sn + A[1] * along, c0[2] + B[2] * cs + C[2] * sn + A[2] * along]; };
    const ow = { ...o, whole: true };
    for (let k = 0; k < seg; k++) {
      const p0 = (k / seg) * TAU; const p1 = ((k + 1) / seg) * TAU; const pm = (p0 + p1) / 2;
      const s0 = q(p0, 0); const s1 = q(p1, 0);
      const n = [B[0] * Math.cos(pm) + C[0] * Math.sin(pm), B[1] * Math.cos(pm) + C[1] * Math.sin(pm), B[2] * Math.cos(pm) + C[2] * Math.sin(pm)];
      this.face(s1, [A[0] * L, A[1] * L, A[2] * L], [s0[0] - s1[0], s0[1] - s1[1], s0[2] - s1[2]], n, ow);
      if (o.cap !== false) { const ce = q(0, L); ce[0] -= B[0] * r; ce[1] -= B[1] * r; ce[2] -= B[2] * r; this.tri(ce, q(p0, L), q(p1, L), A, o.cap || o); }
    }
    return this;
  }
  floor(t, o = {}) {
    const m = o.m || 2; const n = Math.max(o.n || this.fine, Math.ceil(4 / m - 1e-6)); const y = o.y || 0; const h = 4 / n; // (a quad never spans more than one tile)
    const r = this.tile(t); const base = this.col(o.c ?? 0xffffff);
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      const xa = -2 + i * h; const za = -2 + j * h; const xb = xa + h; const zb = za + h;
      const bu = Math.floor((xa + 2) / m + 1e-6); const bv = Math.floor((za + 2) / m + 1e-6);
      const U = (x) => r[0] + (r[2] - r[0]) * ((x + 2) / m - bu); const V = (z) => r[1] + (r[3] - r[1]) * ((z + 2) / m - bv);
      // (top face, U×V = +y: corners (xa,zb) (xb,zb) (xb,za) (xa,za))
      const p = [[xa, y, zb], [xb, y, zb], [xb, y, za], [xa, y, za]]; const uv = p.map((q) => [U(q[0]), V(q[2])]);
      for (const k of [0, 1, 2, 0, 2, 3]) this.vert(p[k], [0, 1, 0], uv[k], base, false);
    }
    return this;
  }
  /** A wall along a side ('n' +z, 's' -z, 'e' +x, 'w' -x), inside the cell; gaps: [[from, to]] along it (-2..2). */
  wall(side, o = {}) {
    const h = o.h ?? 3; const th = o.th ?? 0.25; const t = o.t; const gaps = o.gaps || [];
    let s = -2; const cuts = [];
    for (const [a, b] of gaps.slice().sort((p, q) => p[0] - q[0])) { if (a > s) cuts.push([s, a]); s = b; }
    if (s < 2) cuts.push([s, 2]);
    for (const [a, b] of cuts) {
      if (side === 'n') this.box(a, 0, 2 - th, b, h, 2, { ...o, t });
      if (side === 's') this.box(a, 0, -2, b, h, -2 + th, { ...o, t });
      if (side === 'e') this.box(2 - th, 0, a, 2, h, b, { ...o, t });
      if (side === 'w') this.box(-2, 0, a, -2 + th, h, b, { ...o, t });
    }
    if (o.lintel) for (const [a, b] of gaps) { // (over a doorway)
      if (side === 'n') this.box(a, 2.3, 2 - th, b, h, 2, { ...o, t });
      if (side === 's') this.box(a, 2.3, -2, b, h, -2 + th, { ...o, t });
      if (side === 'e') this.box(2 - th, 2.3, a, 2, h, b, { ...o, t });
      if (side === 'w') this.box(-2, 2.3, a, -2 + th, h, b, { ...o, t });
    }
    return this;
  }
  /** A light: it lights the cell (baked), and is drawn (fixture: panel, batten, cage, dome, tube, none). */
  lamp(x, y, z, col, o = {}) {
    const c = this.col(col); const I = o.I ?? 1; const Rr = o.R ?? 3.2;
    this.lamps.push({ x, y, z, c, I, R: Rr });
    const f = o.fix || 'panel'; const fy = o.fy ?? 3.04;
    const lc = o.lc ?? 0xffffff;
    if (f === 'panel') this.box(x - 0.3, fy, z - 0.6, x + 0.3, fy + 0.06, z + 0.6, { c: lc, glow: true, whole: true });
    if (f === 'batten') this.box(x - 0.07, fy, z - 1.2, x + 0.07, fy + 0.06, z + 1.2, { c: lc, glow: true, whole: true });
    if (f === 'battenx') this.box(x - 1.2, fy, z - 0.07, x + 1.2, fy + 0.06, z + 0.07, { c: lc, glow: true, whole: true });
    if (f === 'cage') { this.box(x - 0.14, fy, z - 0.14, x + 0.14, fy + 0.2, z + 0.14, { c: lc, glow: true, whole: true }); this.box(x - 0.17, fy + 0.2, z - 0.17, x + 0.17, fy + 0.24, z + 0.17, { c: 0x222222 }); }
    if (f === 'dome') this.prism('y', x, 0, z, fy, fy + 0.18, 0.28, { c: lc, glow: true }, 8);
    if (f === 'bulb') this.box(x - 0.08, fy, z - 0.08, x + 0.08, fy + 0.16, z + 0.08, { c: lc, glow: true, whole: true });
    if (o.halo !== false && f !== 'none') this.glow('halo', x, fy + 0.1, z, { s: o.hs ?? 1.9, c: o.hc ?? col, k: (o.hk ?? 0.5) * 0.45 });
    return this;
  }
  glow(shape, x, y, z, o = {}) { this.glows.push({ shape, x, y, z, s: o.s ?? 1, sy: o.sy ?? o.s ?? 1, sz: o.sz ?? o.s ?? 1, ry: o.ry || 0, c: this.col(o.c ?? 0xffffff).map((v) => v * (o.k ?? 1)), anim: o.anim || 'cell', ph: o.ph ?? Math.random() }); return this; }
  /** Bake: each vertex lit by the level's ambient and this cell's lamps; snow on what faces up (winter). */
  geometry(THREE) {
    const nV = this.G.length; const col = new Float32Array(nV * 3);
    const { amb, snow } = this.lv;
    for (let v = 0; v < nV; v++) {
      const x = this.P[v * 3]; const y = this.P[v * 3 + 1]; const z = this.P[v * 3 + 2];
      const nx = this.N[v * 3]; const ny = this.N[v * 3 + 1]; const nz = this.N[v * 3 + 2];
      let r = this.B[v * 3]; let g = this.B[v * 3 + 1]; let b = this.B[v * 3 + 2];
      if (!this.G[v]) {
        const side = ny > 0.5 ? 1 : ny < -0.5 ? 0.45 : 0.74;
        const ao = ny > 0.5 ? (y < 0.3 ? 0.85 : 1) : 0.55 + 0.45 * Math.min(1, y / 2.4);
        let lr = amb[0] * side * ao; let lg = amb[1] * side * ao; let lb = amb[2] * side * ao;
        for (const L of this.lamps) {
          const dx = L.x - x; const dy = L.y - y; const dz = L.z - z; const d = Math.hypot(dx, dy, dz);
          const f = Math.max(0, 1 - d / L.R); if (f <= 0) continue;
          const dot = d > 0 ? (nx * dx + ny * dy + nz * dz) / d : 1;
          const k = L.I * f * f * (0.3 + 0.7 * Math.max(0, dot));
          lr += L.c[0] * k; lg += L.c[1] * k; lb += L.c[2] * k;
        }
        r *= lr; g *= lg; b *= lb;
        if (snow && ny > 0.5) {
          const patch = y > 0.25 ? 0.85 : clamp((Math.sin(x * 2.1 + z * 0.7) * Math.sin(z * 1.7 - x * 0.4) + 0.2) * 1.4, 0, 0.75);
          const lum = Math.max(0.35, (lr + lg + lb) / 3);
          r += (SNOW[0] * lum - r) * patch; g += (SNOW[1] * lum - g) * patch; b += (SNOW[2] * lum - b) * patch;
        }
      }
      col[v * 3] = Math.min(r, 1.2); col[v * 3 + 1] = Math.min(g, 1.2); col[v * 3 + 2] = Math.min(b, 1.2);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(this.P, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(this.UV, 2));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.computeBoundingSphere();
    return geo;
  }
}

// ------------------------------------------------------------------ the levels (cells: x, z -2..2, y 0 floor .. 3.2)
// Each: light (ambient, linear-ish rgb), variants (name → build(t, env)), layout(i, jl, h, h2) → [variant, rot 0-3].
const pick = (h, list) => list[Math.floor(h * list.length) % list.length];
const SIDES = ['n', 'e', 's', 'w'];
const PIPE_COLS = [0x4d6147, 0x84432a, 0x76766f, 0x2a2826, 0x9e8030, 0x47526a];

const DEF = {
  // ---- Level 0, the Lobby: mono-yellow wallpaper, damp carpet, a grid of fluorescent panels, maze walls
  level0: {
    amb: [0.62, 0.55, 0.3], fog: 0xd9b84a,
    v: {
      open: (t) => t.floor('l0floor').lamp(0, 3, 0, 0xfff1c0, { I: 0.7, hc: 0xfff0b0 }),
      wall: (t) => t.floor('l0floor').wall('n', { t: 'l0wall' }).box(-2, 0, 1.68, 2, 0.1, 1.75, { c: 0x4a3a22 }).lamp(0, 3, -0.3, 0xfff1c0, { I: 0.7, hc: 0xfff0b0 }),
      corner: (t) => t.floor('l0floor').wall('n', { t: 'l0wall' }).wall('e', { t: 'l0wall' }).lamp(-0.4, 3, -0.4, 0xfff1c0, { I: 0.7, hc: 0xfff0b0 }),
      pillar: (t) => t.floor('l0floor').box(-0.6, 0, -0.6, 0.6, 3, 0.6, { t: 'l0wall' }).lamp(-1.2, 3, 1.2, 0xfff1c0, { I: 0.5, fix: 'panel', hc: 0xfff0b0, R: 2.6 }),
      door: (t) => t.floor('l0floor').wall('w', { t: 'l0wall', gaps: [[-0.6, 0.6]], lintel: true }).lamp(0.3, 3, 0, 0xfff1c0, { I: 0.7, hc: 0xfff0b0 }),
      dark: (t) => t.floor('l0floor', { c: 0x9a9a9a }).wall('s', { t: 'l0wall' }).box(-0.3, 3.02, -0.6, 0.3, 3.08, 0.6, { c: 0x6a6a60 }),
      tee: (t) => t.floor('l0floor').wall('n', { t: 'l0wall' }).wall('s', { t: 'l0wall', gaps: [[-1, 1]] }).lamp(0, 3, 0, 0xfff1c0, { I: 0.7, hc: 0xfff0b0 }),
    },
    layout: (i, jl, h, h2) => [h < 0.26 ? 'open' : h < 0.46 ? 'wall' : h < 0.6 ? 'corner' : h < 0.7 ? 'pillar' : h < 0.82 ? 'door' : h < 0.9 ? 'tee' : 'dark', Math.floor(h2 * 4)],
  },
  // ---- Level 1, the Habitable Zone: concrete, pallet racking in aisles, forklifts, puddles, strip lights
  level1: {
    amb: [0.36, 0.4, 0.44], fog: 0x8fb0bf, stretches: true,
    v: {
      aisle: (t) => t.floor('l1floor').box(-0.9, 0.04, -1.3, 0.5, 0.06, 0.2, { c: 0x2a3440, whole: true }).lamp(0, 3, 0, 0xe6f2ff, { fix: 'batten', I: 0.8, hc: 0xd8ecff }),
      rack: (t) => {
        t.floor('l1floor');
        for (const x of [-0.75, 0.75]) for (const z of [-1.9, 0, 1.9]) t.box(x - 0.05, 0, z - 0.05, x + 0.05, 3, z + 0.05, { c: 0x2e5fa8 });
        for (const y of [0.9, 1.9, 2.9]) for (const x of [-0.75, 0.75]) t.box(x - 0.04, y, -2, x + 0.04, y + 0.12, 2, { c: 0xe0661a });
        for (const y of [0.0, 1.02, 2.02]) for (const z of [-1.4, -0.45, 0.5, 1.45]) {
          const k = hash(Math.round(y * 10), Math.round(z * 10), 7);
          if (k < 0.2) continue;
          const hh = 0.5 + k * 0.32;
          t.box(-0.62, y, z - 0.42, 0.62, y + 0.12, z + 0.42, { t: 'l5wood', c: 0xb08a60 });
          t.box(-0.55, y + 0.12, z - 0.38, 0.55, y + 0.12 + hh, z + 0.38, { t: k < 0.6 ? 'box' : 'l1shrink', m: 1 });
        }
        return t;
      },
      forklift: (t) => {
        t.floor('l1floor').lamp(0, 3, 1, 0xe6f2ff, { fix: 'batten', I: 0.7 });
        t.box(-0.5, 0.25, -0.9, 0.5, 1.1, 0.5, { c: 0xe8b818 }).box(-0.45, 1.1, -0.7, 0.45, 2.0, 0.1, { c: 0x202020, sides: true, top: { c: 0xe8b818 } });
        t.box(-0.42, 0.15, 0.5, -0.3, 2.3, 0.62, { c: 0x2a2a2a }).box(0.3, 0.15, 0.5, 0.42, 2.3, 0.62, { c: 0x2a2a2a });
        t.box(-0.35, 0.05, 0.62, -0.22, 0.1, 1.6, { c: 0x404040 }).box(0.22, 0.05, 0.62, 0.35, 0.1, 1.6, { c: 0x404040 });
        for (const [x, z] of [[-0.55, -0.6], [0.55, -0.6], [-0.55, 0.3], [0.55, 0.3]]) t.box(x - 0.1, 0, z - 0.22, x + 0.1, 0.42, z + 0.22, { c: 0x141414 });
        return t.box(-1.6, 0, -1.6, -0.6, 0.15, -0.6, { t: 'l5wood', c: 0xb08a60 });
      },
      pillar: (t) => t.floor('l1floor').box(-0.4, 0, -0.4, 0.4, 3, 0.4, { t: 'l1pillar', m: 3 }).box(0.6, 0.04, -1.5, 1.7, 0.06, 0.1, { c: 0x26303a, whole: true }).lamp(1, 3, 1, 0xe6f2ff, { fix: 'batten', I: 0.7, R: 2.8 }),
      wall: (t) => {
        t.floor('l1floor').wall('w', { t: 'l1wall', m: 3 }).lamp(0.3, 3, 0, 0xffb070, { fix: 'cage', I: 0.8, hc: 0xffa050 });
        for (const z of [-1.2, 0.2]) t.box(-1.6, 0, z - 0.5, -0.5, 0.45, z + 0.5, { t: 'l5wood', c: 0xb08a60 }).box(-1.5, 0.45, z - 0.42, -0.6, 1.1, z + 0.42, { t: 'l1crate', m: 1 });
        return t;
      },
      dock: (t) => t.floor('l1floor').wall('e', { t: 'l1wall', m: 3 }).box(1.6, 0, -1.4, 1.75, 2.8, 1.4, { c: 0x8a8f96, t: 'grate', m: 1 }).box(-0.3, 0.04, -2, -0.1, 0.06, 2, { c: 0xd8b820 }).lamp(0, 3, 0, 0xffb070, { fix: 'cage', I: 0.8, hc: 0xffa050 }),
    },
    layout: (i, jl, h, h2) => {
      const m = ((jl % 8) + 8) % 8;
      if (i % 3 === 1 && m !== 0 && i > 0 && i < 11) return ['rack', 0];
      if (i === 0 || i === 11) return [h < 0.5 ? 'dock' : 'wall', i === 0 ? 2 : 0];
      return [h < 0.14 ? 'forklift' : h < 0.32 ? 'pillar' : 'aisle', h < 0.14 ? Math.floor(h2 * 4) : 0];
    },
  },
  // ---- Level 2, Pipe Dreams: brick-vaulted tunnels (trenches from up here), pipes everywhere, orange caged lamps
  level2: {
    amb: [0.3, 0.27, 0.2], fog: 0xe8803a,
    v: {
      tunnel: (t, e) => {
        t.floor('l2floor', { c: 0x9a9080 });
        t.box(-2, 0, -2, -1.3, 3, 2, { t: 'l2wall', top: { t: 'l2stone' } }).box(1.3, 0, -2, 2, 3, 2, { t: 'l2wall', top: { t: 'l2stone' } });
        for (const [s, y, r, k] of [[-1, 2.3, 0.14, 0], [-1, 1.7, 0.09, 1], [1, 2.5, 0.12, 2], [1, 1.2, 0.18, 3]]) t.prism('z', s * (1.3 - r), y, 0, -2, 2, r, { c: PIPE_COLS[(k + e.v) % 6], t: 'l2pipe', cap: false });
        t.prism('x', 0, 3.25, 0.9, -2, 2, 0.16, { c: PIPE_COLS[(e.v + 4) % 6], t: 'l2pipe', cap: false });
        t.box(-1.32, 1.9, 0.55, -1.22, 2.3, 1.25, { c: 0x2a2a2a }).glow('halo', -1.1, 2.6, 0, { s: 0.01 });
        return t.lamp(0, 2.8, -0.6, e.v % 2 ? 0xffffff : 0xff8a30, { fix: 'cage', I: 1.0, hc: e.v % 2 ? 0xc8dcff : 0xff7a20, hk: 0.7, R: 3.4 });
      },
      cross: (t, e) => {
        t.floor('l2floor', { c: 0x9a9080 });
        for (const [x, z] of [[-1.65, -1.65], [1.65, -1.65], [-1.65, 1.65], [1.65, 1.65]]) t.box(x - 0.35, 0, z - 0.35, x + 0.35, 3, z + 0.35, { t: 'l2wall', top: { t: 'l2stone' } });
        t.prism('z', 0.9, 3.2, 0, -2, 2, 0.2, { c: PIPE_COLS[e.v % 6], t: 'l2pipe', cap: false }).prism('x', 0, 3.35, -0.5, -2, 2, 0.13, { c: PIPE_COLS[(e.v + 2) % 6], t: 'l2pipe', cap: false });
        t.box(-0.5, 0.03, -0.5, 0.5, 0.06, 0.5, { t: 'grate', whole: true });
        return t.lamp(0, 2.9, 0, 0xff8a30, { fix: 'cage', I: 1.1, hc: 0xff7a20, hk: 0.7, R: 3.6 });
      },
      rock: (t, e) => {
        t.box(-2, 0, -2, 2, 3, 2, { t: 'l2wall', top: { t: 'l2stone', m: 2, c: 0x6a6258 } });
        if (e.v % 3 !== 2) t.prism(e.v % 2 ? 'x' : 'z', e.v % 2 ? 0 : 0.6, 3.35, e.v % 2 ? -0.6 : 0, -2, 2, 0.32, { c: PIPE_COLS[e.v % 6], t: 'l2pipe', cap: false }, 8);
        if (e.v % 2) t.prism('z', -1.1, 3.15, 0, -2, 2, 0.13, { c: PIPE_COLS[(e.v + 3) % 6], t: 'l2pipe', cap: false });
        return t;
      },
      sump: (t, e) => { // (an open floor under the course: no solid rock to fall into)
        t.floor('l2floor', { c: 0x8a8070 }).box(-0.6, 0.03, -0.6, 0.6, 0.06, 0.6, { t: 'grate', whole: true });
        t.prism('z', -1.4, 0.25, 0, -2, 2, 0.22, { c: PIPE_COLS[e.v % 6], t: 'l2pipe', cap: false }).prism('x', 0, 0.18, 1.3, -2, 2, 0.15, { c: PIPE_COLS[(e.v + 2) % 6], t: 'l2pipe', cap: false });
        return t.lamp(0.6, 2.9, -0.8, e.v % 2 ? 0xff8a30 : 0xffffff, { fix: 'cage', I: 0.9, hc: e.v % 2 ? 0xff7a20 : 0xc8dcff, hk: 0.7, R: 3.4 });
      },
      tanks: (t) => {
        t.floor('l2floor', { c: 0x8a8070 }).wall('n', { t: 'l2wall' }).wall('w', { t: 'l2wall' });
        t.prism('y', 0.6, 0, -0.4, 0, 2.6, 0.95, { c: 0x6a5040, t: 'l2pipe', cap: { c: 0x8a7060 } }, 10).prism('y', -0.9, 0, 0.9, 0, 1.9, 0.55, { c: 0x4d6147, t: 'l2pipe', cap: { c: 0x5d7157 } }, 8);
        t.prism('y', 0.6, 0, -0.4, 2.6, 2.75, 0.25, { c: 0xc02020 }, 8);
        return t.lamp(-0.8, 2.8, -1.2, 0xff8a30, { fix: 'cage', I: 1.0, hc: 0xff7a20, hk: 0.7 });
      },
    },
    layout: (i, jl, h, h2) => {
      const m = ((jl % 5) + 5) % 5; const tc = i % 4 === 1;
      if (tc && m === 2) return ['cross', 0];
      if (tc) return ['tunnel', 0];
      if (m === 2) return ['tunnel', 1];
      if (i >= 3 && i <= 8) return [h < 0.3 ? 'tanks' : 'sump', Math.floor(h2 * 4)]; // (under the course: floors, not rock)
      return [h < 0.15 ? 'tanks' : 'rock', Math.floor(h2 * 4)];
    },
  },
  // ---- Level 3, the Electrical Station: switchgear rows, caged transformer yards, hazard lines, arcs
  level3: {
    amb: [0.34, 0.33, 0.27], fog: 0xf2c94c,
    v: {
      cabinets: (t) => {
        t.floor('l3floor').box(-0.35, 0.04, -2, -0.2, 0.06, 2, { t: 'hazard', m: 1 });
        for (let k = 0; k < 4; k++) {
          const z = -1.5 + k; t.box(-1.95, 0, z - 0.48, -1.2, 2.1, z + 0.48, { t: 'l3cab', m: 2, top: { c: 0x5a5e5a } });
          t.box(-1.19, 1.55, z - 0.2, -1.17, 1.65, z - 0.1, { c: k % 2 ? 0x30ff60 : 0xff3030, glow: true, whole: true });
        }
        return t.lamp(0.6, 3, 0, 0xfff0c0, { fix: 'tube', I: 0.8, hc: 0xffe8a0 }).box(0.5, 3.02, -1, 0.7, 3.08, 1, { c: 0xfff4d0, glow: true, whole: true });
      },
      yard: (t) => {
        t.floor('l3floor', { c: 0x7a7a70 }).box(-1.9, 0.04, -1.9, 1.9, 0.06, -1.75, { t: 'hazard', m: 1 });
        t.box(-1.0, 0, -0.9, 1.0, 2.0, 0.9, { c: 0x6a7a68, top: { c: 0x7a8a78 } });
        for (let k = -3; k <= 3; k++) t.box(-1.22, 0.2, k * 0.24 - 0.03, -1.0, 1.8, k * 0.24 + 0.03, { c: 0x56665a }).box(1.0, 0.2, k * 0.24 - 0.03, 1.22, 1.8, k * 0.24 + 0.03, { c: 0x56665a });
        for (const x of [-0.5, 0, 0.5]) t.prism('y', x, 0, 0.3, 2.0, 2.7, 0.1, { c: 0x7a3a20 }, 6).prism('y', x, 0, 0.3, 2.7, 2.78, 0.16, { c: 0xc8c8c0 }, 6);
        for (const [x0, z0, x1, z1] of [[-1.9, 1.85, 1.9, 1.95], [1.85, -1.9, 1.95, 1.9]]) t.box(x0, 0, z0, x1, 2.4, z1, { t: 'grate', m: 1, c: 0x9aa0a6 });
        t.glow('arc', -0.25, 2.75, 0.3, { s: 0.6, sy: 0.35, c: 0xcfe4ff, anim: 'arc' }).glow('arc', 0.25, 2.75, 0.3, { s: 0.6, sy: 0.35, c: 0xcfe4ff, anim: 'arc' });
        return t.lamp(0, 3, -1.4, 0xff9a40, { fix: 'cage', I: 0.9, hc: 0xff9030 });
      },
      corridor: (t) => t.floor('l3floor').wall('e', { t: 'l3wall' }).box(-0.08, 0.04, -2, 0.08, 0.06, 2, { c: 0xe8c21e, whole: true }).box(1.4, 2.3, -2, 1.75, 2.4, 2, { c: 0x3a3a3a }).prism('z', 1.55, 2.48, 0, -2, 2, 0.07, { c: 0xe06020, cap: false }).prism('z', 1.62, 2.48, 0, -2, 2, 0.06, { c: 0x1a1a1a, cap: false }).lamp(-0.4, 3, 0, 0xfff0c0, { fix: 'batten', I: 0.75, hc: 0xffe8a0 }),
      console: (t) => {
        t.floor('l3floor').wall('n', { t: 'l3wall' }).box(-1.6, 0, 0.6, 1.6, 1.1, 1.4, { c: 0x8a8e90, top: { c: 0x50565a } });
        for (const x of [-1.1, 0, 1.1]) t.box(x - 0.45, 1.1, 1.2, x + 0.45, 1.7, 1.3, { t: 'screen', glow: true, whole: true });
        return t.box(-0.3, 0, -0.4, 0.3, 0.5, 0.2, { c: 0x202020 }).lamp(0, 3, -0.6, 0xd8e8ff, { fix: 'panel', I: 0.6, hc: 0xb0d0ff });
      },
    },
    layout: (i, jl, h, h2) => {
      if (i <= 1 || i >= 10) return ['yard', Math.floor(h2 * 4)];
      if (i % 4 === 2) return ['corridor', 0];
      return [h < 0.55 ? 'cabinets' : h < 0.75 ? 'console' : 'corridor', h < 0.55 ? Math.floor(h2 * 4) : h < 0.75 ? Math.floor(h2 * 4) : 1];
    },
  },
  // ---- Level 5, the Terror Hotel: red runners between damask walls, rooms with beds, the ballroom's marble
  level5: {
    amb: [0.38, 0.2, 0.14], fog: 0xc4483e,
    v: {
      hall: (t, e) => {
        t.floor('l5runner', { m: 4 }).wall('e', { t: 'l5wall', gaps: e.v % 2 ? [[-0.5, 0.5]] : [], lintel: true }).wall('w', { t: 'l5wall', gaps: e.v % 2 ? [] : [[-0.5, 0.5]], lintel: true });
        for (const x of [-1.72, 1.72]) t.box(x - 0.06, 1.9, 1.2, x + 0.06, 2.1, 1.35, { c: 0xffc070, glow: true, whole: true });
        return t.lamp(0, 3, 0, 0xffb070, { fix: 'dome', I: 0.8, hc: 0xff9a50, lc: 0xffe0b0 });
      },
      room: (t, e) => {
        t.floor('l5floor').wall('s', { t: 'l5wall' }).wall('w', { t: 'l5wall' });
        t.box(-1.75, 0, -0.9, -0.15, 0.45, 0.9, { t: 'l5wood' }).box(-1.75, 0, -0.95, -1.6, 1.2, 0.95, { t: 'l5wood' });
        t.box(-1.6, 0.45, -0.85, -0.2, 0.62, 0.85, { t: 'bedding', whole: true });
        t.box(-1.55, 0.62, -0.7, -1.25, 0.72, -0.05, { c: 0xf2eee4 }).box(-1.55, 0.62, 0.05, -1.25, 0.72, 0.7, { c: 0xf2eee4 });
        t.box(-1.75, 0, 1.1, -1.35, 0.6, 1.5, { t: 'l5wood' }).box(-1.62, 0.6, 1.22, -1.48, 0.95, 1.38, { c: 0xffc070, glow: true, whole: true });
        if (e.v % 2) t.box(0.9, 0, -1.95, 1.9, 2.0, -1.4, { t: 'l5wood' }); else t.box(0.4, 0, 1.0, 1.6, 0.04, 1.8, { t: 'l5rug', c: 0xcccccc, whole: true });
        return t.lamp(-1.55, 1.2, 1.3, 0xffa860, { fix: 'none', I: 1.0, R: 3.4 }).lamp(0.5, 3, 0, 0xffc090, { fix: 'dome', I: 0.35, hc: 0xff9a50, lc: 0xffe0b0 });
      },
      bath: (t) => {
        t.floor('l5tile', { m: 1 }).wall('s', { t: 'l5wall' }).wall('w', { t: 'l5wall' });
        t.box(-1.75, 0, -1.75, -1.0, 0.6, 0.0, { c: 0xf4f0e8, top: { c: 0xbfd8e0 } }).box(1.2, 0, -1.75, 1.6, 0.8, -1.3, { c: 0xf4f0e8 });
        t.box(-1.75, 0, 0.8, -1.3, 0.9, 1.5, { c: 0xf4f0e8 });
        return t.lamp(0, 3, 0, 0xf0f4ff, { fix: 'dome', I: 0.7, hc: 0xd0e0ff });
      },
      ballroom: (t, e) => {
        t.floor('l5hall', { m: 2 });
        if (e.v % 2) {
          t.prism('y', 0, 0, 0, 0, 0.75, 0.75, { c: 0xf0ece4 }, 10);
          for (let k = 0; k < 5; k++) { const a = (k / 5) * TAU; t.box(Math.cos(a) * 1.05 - 0.15, 0, Math.sin(a) * 1.05 - 0.15, Math.cos(a) * 1.05 + 0.15, 0.85, Math.sin(a) * 1.05 + 0.15, { t: 'l5wood' }); }
        }
        t.prism('y', 0, 0, 0, 2.7, 3.0, 0.6, { c: 0xc8a040 }, 8);
        for (let k = 0; k < 8; k++) { const a = (k / 8) * TAU; t.box(Math.cos(a) * 0.6 - 0.05, 2.85, Math.sin(a) * 0.6 - 0.05, Math.cos(a) * 0.6 + 0.05, 3.0, Math.sin(a) * 0.6 + 0.05, { c: 0xfff0c0, glow: true, whole: true }); }
        return t.lamp(0, 2.6, 0, 0xffd090, { fix: 'none', I: 1.0, R: 3.6 }).glow('halo', 0, 3.05, 0, { s: 3.4, c: 0xffc070, k: 0.6 });
      },
    },
    layout: (i, jl, h, h2) => {
      const m = ((jl % 16) + 16) % 16;
      if (i === 3 || i === 8) return ['hall', 0];
      if (m >= 10 && m <= 12) return ['ballroom', 0];
      const toward = i < 3 || (i > 5 && i < 8) ? 0 : 2; // (rooms' doors toward the nearer hall)
      return [h < 0.25 ? 'bath' : 'room', toward + (h2 < 0.5 ? 1 : 0) * 0];
    },
  },
  // ---- B9, the Military Complex: a motor pool of trucks, sandbag nests, ammo crates, bunks, red beacons
  military: {
    amb: [0.3, 0.32, 0.26], fog: 0x7d8b4a,
    v: {
      truck: (t) => {
        t.floor('milfloor').box(-1.5, 0.04, -1.95, -1.4, 0.06, 1.95, { c: 0xd8c020, whole: true }).box(1.4, 0.04, -1.95, 1.5, 0.06, 1.95, { c: 0xd8c020, whole: true });
        t.box(-0.85, 0.5, 0.8, 0.85, 1.7, 1.85, { t: 'camo', m: 2 }).box(-0.8, 1.2, 1.85, 0.8, 1.6, 1.88, { c: 0x1a2028 });
        t.box(-0.85, 0.55, -1.85, 0.85, 0.75, 0.75, { c: 0x3d4628 }).box(-0.9, 0.75, -1.85, 0.9, 2.2, 0.7, { c: 0x6b6b47, top: { c: 0x75754f } });
        for (const z of [-1.4, -0.5, 1.3]) for (const s of [-1, 1]) t.box(s * 0.95 - 0.12, 0, z - 0.32, s * 0.95 + 0.12, 0.62, z + 0.32, { c: 0x161616 });
        return t.lamp(0, 3, 0, 0xffa860, { fix: 'cage', I: 0.7, hc: 0xff9040 });
      },
      nest: (t) => {
        t.floor('milfloor');
        for (let k = 0; k < 10; k++) { const a = (k / 10) * TAU + 0.3; if (k === 7) continue; const x = Math.cos(a) * 1.45; const z = Math.sin(a) * 1.45; t.box(x - 0.42, 0, z - 0.42, x + 0.42, 0.85, z + 0.42, { t: 'sandbag', m: 1 }); }
        t.box(-0.5, 0, -0.3, 0.2, 0.4, 0.1, { t: 'ammo', whole: true }).box(-0.4, 0.4, -0.25, 0.1, 0.75, 0.05, { t: 'ammo', whole: true }).box(0.2, 0, 0.2, 0.7, 0.4, 0.6, { t: 'ammo', whole: true });
        return t.lamp(0, 3, 0, 0xe0ecff, { fix: 'cage', I: 0.6 });
      },
      crates: (t, e) => {
        t.floor('milfloor').wall('n', { t: 'milwall' });
        for (let k = 0; k < 6; k++) { const x = -1.4 + (k % 3) * 1.1; const z = -1.2 + Math.floor(k / 3) * 1.4; const hh = 0.6 + hash(k, e.v) * 0.6; t.box(x - 0.45, 0, z - 0.4, x + 0.45, hh, z + 0.4, { t: k % 2 ? 'ammo' : 'box', whole: true, c: k % 2 ? 0xffffff : 0x9aa070 }); }
        t.box(1.3, 0, 1.0, 1.5, 0.5, 1.35, { c: 0x2d5a2a }).box(1.55, 0, 1.0, 1.75, 0.5, 1.35, { c: 0xa02020 });
        return t.lamp(0, 3, 0.4, 0xe0ecff, { fix: 'cage', I: 0.7 });
      },
      bunks: (t) => {
        t.floor('milfloor').wall('w', { t: 'milwall' }).wall('n', { t: 'milwall' });
        for (const z of [-1.2, 0.6]) {
          for (const y of [0.4, 1.3]) t.box(-1.75, y, z - 0.45, 0.2, y + 0.18, z + 0.45, { c: 0x4b5320, top: { c: 0x5a6430 } });
          for (const [x, dz] of [[-1.75, -0.45], [0.2, -0.45], [-1.75, 0.45], [0.2, 0.45]]) t.box(x - 0.04, 0, z + dz - 0.04, x + 0.04, 1.75, z + dz + 0.04, { c: 0x3a3e40 });
        }
        return t.box(0.7, 0, 1.3, 1.5, 0.45, 1.75, { t: 'box', c: 0x6a7050 }).lamp(0.5, 3, 0, 0xe0ecff, { fix: 'cage', I: 0.7 });
      },
      beacon: (t) => {
        t.floor('milfloor').wall('e', { t: 'milwall' }).box(-1.95, 0.04, -0.12, 1.75, 0.06, 0.12, { t: 'hazard', m: 1 });
        t.box(1.45, 2.45, -0.15, 1.75, 2.6, 0.15, { c: 0x303030 }).prism('y', 1.6, 0, 0, 2.6, 2.85, 0.12, { c: 0xff2a20, glow: true }, 8);
        t.glow('beam', 1.6, 2.72, 0, { s: 3.4, sz: 1.6, c: 0xff3020, k: 0.9, anim: 'beacon' });
        return t.lamp(1.2, 2.8, 0, 0xff3a28, { fix: 'none', I: 1.1, R: 4 }).glow('halo', 1.6, 2.9, 0, { s: 2.2, c: 0xff3020, k: 0.6, anim: 'pulse' });
      },
    },
    layout: (i, jl, h, h2) => {
      const m = ((jl % 6) + 6) % 6;
      if (i <= 3) return (i % 2 === 1 && m !== 0) ? ['truck', h2 < 0.5 ? 0 : 2] : [h < 0.6 ? 'crates' : 'beacon', Math.floor(h2 * 4)];
      if (i >= 9) return ['bunks', i === 9 ? 0 : 2];
      return [h < 0.45 ? 'nest' : h < 0.75 ? 'crates' : 'beacon', Math.floor(h2 * 4)];
    },
  },
  // ---- K3, the Larkmoor Annex: white corridors, containment cells behind glass, labs, server racks, teal light
  containment: {
    amb: [0.42, 0.48, 0.52], fog: 0x5fb8c4,
    v: {
      corridor: (t) => t.floor('labfloor').box(-0.12, 0.04, -2, 0.12, 0.06, 2, { c: 0x2aa8b8, whole: true }).lamp(0, 3, 0, 0xeaf6ff, { I: 0.8, hc: 0xd8f0ff }),
      cell: (t, e) => {
        t.floor('labfloor', { c: 0xdfe8e8 }).wall('w', { t: 'labwall' }).wall('n', { t: 'labwall' }).wall('s', { t: 'labwall' });
        t.box(1.6, 0.04, -1.8, 1.8, 0.06, 1.8, { t: 'hazard', m: 1 }).box(1.82, 2.6, -2, 2, 3, 2, { c: 0xd8dcdc });
        t.glow('glass', 1.9, 1.3, 0, { s: 3.5, sy: 2.6, ry: Math.PI / 2, c: 0x88e8ff, k: 0.55, anim: 'none' });
        if (e.v % 2) t.prism('y', -0.6, 0, 0, 0, 2.2, 0.5, { c: 0x6af0e0, glow: true }, 10).prism('y', -0.6, 0, 0, 2.2, 2.45, 0.58, { c: 0x8a9298, cap: { c: 0x9aa2a8 } }, 10);
        else t.box(-1.2, 0, -0.6, 0.2, 0.4, 0.6, { c: 0xe8ecee }).box(-1.4, 0, -0.4, -1.2, 0.8, 0.4, { c: 0xe8ecee });
        return t.lamp(-0.4, 3, 0, 0x60ffd8, { fix: 'panel', I: 0.9, hc: 0x40ffd0, lc: 0xc8fff4 });
      },
      lab: (t) => {
        t.floor('labfloor').wall('n', { t: 'labwall' });
        for (const z of [-0.9, 0.9]) { t.box(-1.6, 0, z - 0.4, 1.0, 0.9, z + 0.4, { c: 0xa8b0b4, top: { c: 0xf4f6f6 } }); t.box(-1.2, 0.9, z - 0.12, -0.95, 1.25, z + 0.12, { c: 0x303438 }).box(0.2, 0.9, z - 0.1, 0.5, 1.05, z + 0.1, { c: 0x2aa8b8 }); }
        t.box(1.3, 0, 1.2, 1.95, 2.2, 1.95, { c: 0xd8dcdc }).box(1.35, 1.0, 1.15, 1.9, 1.8, 1.2, { c: 0xa8e8f0, glow: true, whole: true });
        return t.lamp(0, 3, 0, 0xf4fbff, { I: 0.85 });
      },
      servers: (t) => {
        t.floor('labfloor', { c: 0xb0bcc0 });
        for (const x of [-1.3, 1.3]) for (const z of [-1.4, -0.45, 0.5, 1.45]) t.box(x - 0.4, 0, z - 0.46, x + 0.4, 2.0, z + 0.46, { t: 'rack', whole: true, top: { c: 0x202226 } });
        for (const x of [-0.88, 0.88]) t.box(x - 0.02, 0.2, -1.8, x + 0.02, 1.9, 1.8, { t: 'rack', glow: true, c: 0x80c0ff });
        return t.lamp(0, 3, 0, 0x6a8cff, { fix: 'batten', I: 0.8, hc: 0x5070ff, lc: 0xb8c8ff });
      },
    },
    layout: (i, jl, h, h2) => {
      if (i === 5 || i === 6) return ['corridor', 0];
      if (i === 4) return ['cell', 0];
      if (i === 7) return ['cell', 2];
      return [h < 0.55 ? 'lab' : 'servers', h < 0.55 ? Math.floor(h2 * 4) : 0];
    },
  },
  // ---- 37, the Poolrooms: white tile everywhere, pools of bright aqua water, tiled pillars, very bright
  poolrooms: {
    amb: [0.72, 0.8, 0.84], fog: 0x7fd3e3,
    v: {
      water: (t, e) => t.floor(e.v % 4 ? 'water' : 'lane', { m: 4 }).glow('shimmer', 0, 0.06, 0, { s: 4, c: 0x9ff8ff, k: 0.35, anim: 'water' }),
      wpillar: (t) => t.floor('water', { m: 4 }).box(-0.45, 0, -0.45, 0.45, 3, 0.45, { t: 'poolwall', m: 1 }).glow('shimmer', 0, 0.06, 0, { s: 4, c: 0x9ff8ff, k: 0.35, anim: 'water' }),
      deck: (t, e) => {
        t.floor('poolfloor', { m: 1 }).lamp(0, 3, 0, 0xffffff, { I: 0.45, hc: 0xe8ffff, hk: 0.3 });
        if (e.v % 3 === 0) t.box(-0.4, 0, -1.2, 0.4, 0.35, 0.8, { c: 0xf4f4f4 }).box(-0.4, 0.35, 0.5, 0.4, 0.8, 0.8, { c: 0xf4f4f4 });
        if (e.v % 3 === 1) t.box(-1.6, 0, 1.4, -1.0, 0.25, 1.8, { c: 0x3a8ad8 });
        return t;
      },
      pillar: (t) => t.floor('poolfloor', { m: 1 }).box(-0.6, 0, -0.6, 0.6, 3, 0.6, { t: 'poolwall', m: 1 }).lamp(1.2, 3, 1.2, 0xffffff, { I: 0.4, R: 2.4, hk: 0.3 }),
      arch: (t) => t.floor('poolfloor', { m: 1 }).wall('n', { t: 'poolwall', m: 1, gaps: [[-0.9, 0.9]], lintel: true }).lamp(0, 3, -0.4, 0xffffff, { I: 0.45, hk: 0.3 }),
      guard: (t) => {
        t.floor('poolfloor', { m: 1 });
        for (const [x, z] of [[-0.4, -0.4], [0.4, -0.4], [-0.4, 0.4], [0.4, 0.4]]) t.box(x - 0.05, 0, z - 0.05, x + 0.05, 1.8, z + 0.05, { c: 0xf0f0f0 });
        t.box(-0.45, 1.5, -0.45, 0.45, 1.6, 0.45, { c: 0xd83a2a }).box(-0.45, 1.6, -0.45, 0.45, 2.3, -0.35, { c: 0xd83a2a });
        return t.prism('y', 1.3, 0, -1.2, 0.05, 0.18, 0.3, { c: 0xff5a2a }, 10).lamp(0, 3, 1, 0xffffff, { I: 0.4, hk: 0.3 });
      },
    },
    layout: (i, jl, h, h2) => {
      const m = ((jl % 8) + 8) % 8;
      if (i >= 2 && i <= 9 && m >= 1 && m <= 6) return [(i % 3 === 0 && m % 3 === 0) ? 'wpillar' : 'water', 0];
      if ((i === 1 || i === 10) && m >= 1 && m <= 6 && h < 0.2) return ['guard', i === 1 ? 1 : 3];
      return [h < 0.55 ? 'deck' : h < 0.8 ? 'pillar' : 'arch', Math.floor(h2 * 4)];
    },
  },
  // ---- LG, the Abandoned Mall: a concourse of planters, kiosks and food-court tables between lit shopfronts
  mall: {
    amb: [0.3, 0.33, 0.45], fog: 0xe0a24a,
    v: {
      shop: (t, e) => {
        const sign = ['shopA', 'shopB', 'shopC', 'shopD'][e.v % 4];
        t.floor('mallfloor', { c: 0xd8c8b0 }).wall('w', { t: 'mallwall' }).wall('n', { t: 'mallwall' }).wall('s', { t: 'mallwall' });
        t.box(1.75, 2.3, -2, 2, 3, 2, { t: sign, glow: true, whole: true, top: { c: 0x3a3a3a, glow: false } });
        t.glow('glass', 1.9, 1.15, 0, { s: 3.6, sy: 2.3, ry: Math.PI / 2, c: 0xffe0b0, k: 0.4, anim: 'none' });
        const kind = Math.floor(e.v / 4) % 3;
        if (kind === 0) for (const z of [-1, 0.2, 1.3]) t.box(-1.2, 0, z - 0.3, 0.6, 1.2, z + 0.3, { c: 0xe8e0d0 }).box(-1.1, 1.2, z - 0.25, 0.5, 1.35, z + 0.25, { c: [0xe04040, 0x40a0e0, 0xf0c020][Math.floor((z + 1) * 2) % 3] });
        else if (kind === 1) for (const z of [-1, 0.6]) { t.box(-1.0, 1.4, z - 0.04, 0.4, 1.46, z + 0.04, { c: 0xb0b0b0 }); for (let k = 0; k < 5; k++) t.box(-0.95 + k * 0.27, 0.55, z - 0.22, -0.8 + k * 0.27, 1.4, z + 0.22, { c: [0xd83a5a, 0x3a6ad8, 0xe8d040, 0x40c070, 0xf0f0f0][k] }); }
        else t.box(-1.75, 0, -1.6, -1.2, 1.8, 1.6, { c: 0xc8b8a0 }).box(-0.4, 0, -0.3, 0.6, 1.0, 0.3, { c: 0x8a5a3a, top: { c: 0xd8d0c0 } });
        return t.lamp(-0.2, 3, 0, 0xffd8a0, { I: 0.9, hc: 0xffc080 });
      },
      concourse: (t, e) => {
        t.floor('mallfloor', { m: 2 });
        if (e.v % 3 === 0) { t.box(-0.7, 0, -0.7, 0.7, 0.5, 0.7, { c: 0x8a7a6a, top: { c: 0x3a2a1a } }); t.prism('y', 0, 0, 0, 0.5, 1.6, 0.08, { c: 0x6a4a2a }, 5); for (let k = 0; k < 6; k++) { const a = (k / 6) * TAU; t.box(Math.cos(a) * 0.55 - 0.32, 1.5, Math.sin(a) * 0.55 - 0.18, Math.cos(a) * 0.55 + 0.32, 1.62, Math.sin(a) * 0.55 + 0.18, { c: 0x2e8a3a }); } }
        else if (e.v % 3 === 1) t.box(-0.9, 0, -0.25, 0.9, 0.45, 0.25, { t: 'l5wood', c: 0xc0a080 }).box(-0.9, 0.45, 0.15, 0.9, 0.8, 0.25, { t: 'l5wood', c: 0xc0a080 });
        return t.lamp(0, 3, 1.2, 0x9ab0ff, { I: 0.5, hc: 0x8aa0ff, hk: 0.4 });
      },
      kiosk: (t) => {
        t.floor('mallfloor', { m: 2 }).box(-0.8, 0, -0.8, 0.8, 1.1, 0.8, { c: 0xe8e0d0, top: { c: 0x8a5a3a } }).box(-0.08, 1.1, -0.08, 0.08, 2.0, 0.08, { c: 0x888888 });
        t.box(-1.1, 2.0, -1.1, 1.1, 2.2, 1.1, { t: 'stripe', m: 2.2 });
        return t.lamp(0, 2.4, 0, 0xffd8a0, { fix: 'none', I: 0.9, R: 2.6 });
      },
      food: (t, e) => {
        t.floor('mallfloor', { m: 2 });
        for (const [x, z] of [[-1, -1], [1, 1]]) {
          t.prism('y', x, 0, z, 0, 0.75, 0.5, { c: 0xf0f0f0 }, 8);
          for (const [dx, dz] of [[0.7, 0], [-0.7, 0], [0, 0.7], [0, -0.7]]) t.box(x + dx - 0.2, 0, z + dz - 0.2, x + dx + 0.2, 0.45, z + dz + 0.2, { c: [0xe84040, 0x40a0e8, 0xf0c020, 0x40c070][(e.v + Math.round(dx * 3 + dz * 5)) & 3] });
          t.prism('y', x, 0, z, 2.0, 2.15, 1.0, { c: [0xe84040, 0x40a0e8, 0xf0c020][e.v % 3], cap: { c: [0xe84040, 0x40a0e8, 0xf0c020][e.v % 3] } }, 8).prism('y', x, 0, z, 0.75, 2.0, 0.04, { c: 0xcccccc }, 4);
        }
        return t.lamp(0, 3, 0, 0xffd8a0, { I: 0.6, hc: 0xffc080 });
      },
      rocket: (t) => {
        t.floor('mallfloor', { m: 2 }).box(-0.8, 0, -0.8, 0.8, 0.3, 0.8, { c: 0x3a6ad8 });
        t.prism('y', 0, 0, 0, 0.3, 1.5, 0.35, { c: 0xf0f0f0 }, 8).prism('y', 0, 0, 0, 1.5, 1.85, 0.2, { c: 0xe03030 }, 8);
        for (let k = 0; k < 3; k++) { const a = (k / 3) * TAU; t.box(Math.cos(a) * 0.4 - 0.08, 0.3, Math.sin(a) * 0.4 - 0.08, Math.cos(a) * 0.4 + 0.08, 0.8, Math.sin(a) * 0.4 + 0.08, { c: 0xe03030 }); }
        return t.lamp(0, 3, 0, 0xffd8a0, { I: 0.7, hc: 0xffc080 });
      },
      store: (t) => {
        t.floor('l1floor', { c: 0x8a8a8a }).wall('n', { t: 'mallwall', c: 0x9a9a9a });
        for (let k = 0; k < 5; k++) t.box(-1.6 + k * 0.7, 0, -1.4, -1.1 + k * 0.7, 0.5 + hash(k, 5) * 0.8, -0.8, { t: 'box', m: 1 });
        return t.lamp(0, 3, 0.5, 0xfff0d0, { fix: 'bulb', I: 0.5 });
      },
    },
    layout: (i, jl, h, h2) => {
      const m = ((jl % 12) + 12) % 12;
      if (i === 3) return ['shop', 0];
      if (i === 8) return ['shop', 2];
      if (i < 3 || i > 8) return (i === 2 || i === 9) ? ['shop', i === 2 ? 2 : 0] : ['store', Math.floor(h2 * 4)];
      if (m >= 7 && m <= 9) return ['food', 0];
      return [h < 0.12 ? 'rocket' : h < 0.28 ? 'kiosk' : 'concourse', 0];
    },
  },
  // ---- N1, the Night Subway: two tracks between platforms (yellow edge lines), tiled walls, strip lights, a train
  subway: {
    amb: [0.26, 0.3, 0.3], fog: 0x5a72d6,
    v: {
      track: (t) => t.floor('track', { m: 4 }).lamp(0, 2.2, 0, 0x8090a0, { fix: 'none', I: 0.2 }),
      platform: (t, e) => {
        t.floor('subfloor').box(-2, 0, -2, 2, 1.1, 2, { t: 'subfloor', top: { t: 'subfloor' }, c: 0xb8b8b0 }).box(1.5, 1.1, -2, 1.85, 1.13, 2, { c: 0xf0d020, whole: true }).box(1.85, 0.9, -2, 2, 1.1, 2, { c: 0x606060 });
        if (e.v % 3 === 0) t.box(-1.2, 1.1, -0.8, -0.6, 1.55, 0.8, { c: 0x4a6a8a });
        if (e.v % 3 === 1) t.box(-0.45, 1.1, -0.45, 0.45, 3, 0.45, { t: 'subwall' });
        return t.lamp(0.3, 3, 0, 0xe0ffe8, { fix: 'batten', I: 0.75, hc: 0xc0ffd0, lc: 0xe8fff0 });
      },
      hall: (t, e) => {
        t.floor('subfloor').wall('w', { t: 'subwall' });
        if (e.v % 2) for (let k = 0; k < 3; k++) t.box(-0.9 + k * 0.9, 0, -0.5, -0.75 + k * 0.9, 1.05, 0.5, { c: 0x8a9098, top: { c: 0xd0d4d8 } });
        else t.box(-1.75, 0, -0.5, -1.2, 1.95, 0.5, { c: 0x2a4fae }).box(-1.2, 1.1, -0.3, -1.18, 1.6, 0.3, { t: 'screen', glow: true, whole: true });
        return t.lamp(0.4, 3, 0, 0xffb060, { fix: 'cage', I: 0.8, hc: 0xffa040 });
      },
      wall: (t) => t.box(-2, 0, -2, 2, 3, 2, { t: 'subwall', top: { t: 'subwall', c: 0x8a8a84 } }),
    },
    layout: (i, jl, h, h2) => {
      if (i === 3 || i === 8) return ['track', 0];
      if (i === 2 || i === 7) return ['platform', 0];
      if (i === 4 || i === 9) return ['platform', 2];
      if (i === 0 || i === 11) return ['wall', 0];
      return [h < 0.8 || (i >= 5 && i <= 6) ? 'hall' : 'wall', i < 6 ? 0 : 2]; // (no solid cells under the course)
    },
  },
};
const TRAIN_COL = 3; // (the subway's track the train runs on)

// ------------------------------------------------------------------ the tube
function tubeTexture(THREE) {
  const S = 256; const c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d');
  g.fillStyle = '#1c2034'; g.fillRect(0, 0, S, S);
  for (let y = 0; y < S; y += 4) for (let x = 0; x < S; x += 4) { const v = hash(x, y, 31) * 10; g.fillStyle = `rgba(255,255,255,${v / 400})`; g.fillRect(x, y, 4, 4); }
  const panel = (x, y, w, h) => {
    g.fillStyle = '#262b44'; g.fillRect(x + 3, y + 3, w - 6, h - 6);
    g.fillStyle = 'rgba(255,255,255,0.08)'; g.fillRect(x + 3, y + 3, w - 6, 2); g.fillRect(x + 3, y + 3, 2, h - 6);
    g.fillStyle = 'rgba(0,0,0,0.35)'; g.fillRect(x + 3, y + h - 5, w - 6, 2); g.fillRect(x + w - 5, y + 3, 2, h - 6);
    g.fillStyle = '#4a5070'; for (const [px, py] of [[x + 8, y + 8], [x + w - 10, y + 8], [x + 8, y + h - 10], [x + w - 10, y + h - 10]]) g.fillRect(px, py, 2, 2);
  };
  panel(0, 0, 128, 128); panel(128, 0, 128, 128); panel(0, 128, 256, 64); panel(0, 192, 128, 64); panel(128, 192, 128, 64);
  g.fillStyle = '#121528'; for (let k = 0; k < 6; k++) g.fillRect(150 + k * 14, 140, 8, 40);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4;
  return t;
}
function chaseTexture(THREE) {
  const c = document.createElement('canvas'); c.width = 8; c.height = 128; const g = c.getContext('2d');
  g.fillStyle = '#000'; g.fillRect(0, 0, 8, 128);
  const l = g.createLinearGradient(0, 0, 0, 128); l.addColorStop(0, '#000'); l.addColorStop(0.7, '#5a4200'); l.addColorStop(0.95, '#ffe680'); l.addColorStop(1, '#000');
  g.fillStyle = l; g.fillRect(0, 0, 8, 128);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}
function signTexture(THREE) {
  const W = 1024; const H = 1024; const c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d');
  g.fillStyle = '#000'; g.fillRect(0, 0, W, H);
  LEVELS.forEach((id, k) => {
    const info = (mapOf(id) && mapOf(id).info) || { num: '?', name: id, color: '#ffffff' };
    const y = k * (H / 10);
    g.strokeStyle = info.color; g.lineWidth = 4; g.strokeRect(8, y + 8, W - 16, H / 10 - 16);
    g.fillStyle = info.color; g.font = 'bold 54px Arial, sans-serif'; g.textBaseline = 'middle'; g.textAlign = 'left';
    g.fillText(`LEVEL ${info.num}`, 32, y + H / 20 + 2);
    g.fillStyle = '#ffffff'; g.textAlign = 'right'; g.font = 'bold 50px Arial, sans-serif';
    g.fillText(String(info.name).toUpperCase(), W - 32, y + H / 20 + 2, W - 360);
  });
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}
function spriteTexture(THREE, soft) {
  const S = 64; const c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d');
  const r = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  if (soft) { r.addColorStop(0, '#fff'); r.addColorStop(0.15, 'rgba(255,255,255,0.6)'); r.addColorStop(0.45, 'rgba(255,255,255,0.18)'); r.addColorStop(1, 'rgba(255,255,255,0)'); } else { r.addColorStop(0, '#fff'); r.addColorStop(0.4, 'rgba(255,255,255,0.9)'); r.addColorStop(1, 'rgba(255,255,255,0)'); }
  g.fillStyle = r; g.fillRect(0, 0, S, S);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** The tube: L metres of it from z 0 (moved in steps of RIB_EVERY), panels + ribs + the ledges, one geometry. */
function tubeGeometry(THREE, L, low, winter) {
  const P = []; const UV = []; const C = []; const color = new THREE.Color();
  const th0 = (66 / 180) * Math.PI; const th1 = TAU - th0; // (from the ledge on one side over the top to the other)
  const seg = low ? 28 : 44; const segZ = RIB_EVERY / 2;
  const at = (th, r, z) => [Math.sin(th) * r, AXIS_Y - Math.cos(th) * r, z];
  const push = (p, uv, c) => { P.push(p[0], p[1], p[2]); UV.push(uv[0], uv[1]); C.push(c[0], c[1], c[2]); };
  const quad = (a, b, c2, d, ua, ub, uc, ud, ca, cb, cc, cd) => { push(a, ua, ca); push(b, ub, cb); push(c2, uc, cc); push(a, ua, ca); push(c2, uc, cc); push(d, ud, cd); };
  const shadeAt = (th) => { const up = -Math.cos(th); const k = 0.55 + 0.45 * (up * 0.5 + 0.5); color.setRGB(k, k, k * 1.05); return [color.r, color.g, color.b]; };
  // the panels (inside face: seen from the axis)
  for (let zi = 0; zi < L / segZ; zi++) {
    const z0 = zi * segZ; const z1 = z0 + segZ;
    for (let k = 0; k < seg; k++) {
      const a0 = th0 + ((th1 - th0) * k) / seg; const a1 = th0 + ((th1 - th0) * (k + 1)) / seg;
      const u0 = (k / seg) * 18; const u1 = ((k + 1) / seg) * 18; const v0 = z0 / 8; const v1 = z1 / 8;
      const c0 = shadeAt(a0); const c1 = shadeAt(a1);
      quad(at(a0, R, z0), at(a0, R, z1), at(a1, R, z1), at(a1, R, z0), [u0, v0], [u0, v1], [u1, v1], [u1, v0], c0, c0, c1, c1);
    }
  }
  // the ribs: a ring every RIB_EVERY, its inner face a band of light (winter: bulbs red, green, gold)
  const ribIn = R - 1.1; const hw = 0.35; const wu = [0.97, 0.97];
  const bulbs = [[1, 0.12, 0.1], [0.15, 1, 0.3], [1, 0.8, 0.2]].map((c) => { color.setRGB(c[0], c[1], c[2]); return [color.r, color.g, color.b]; });
  color.setHex(0x9fd8ff); const ribGlow = [color.r, color.g, color.b];
  for (let zi = 0; zi < L / RIB_EVERY; zi++) {
    const zc = zi * RIB_EVERY; const z0 = zc - hw; const z1 = zc + hw;
    for (let k = 0; k < seg; k++) {
      const a0 = th0 + ((th1 - th0) * k) / seg; const a1 = th0 + ((th1 - th0) * (k + 1)) / seg;
      const g = winter ? bulbs[k % 3] : ribGlow; const sh0 = shadeAt(a0).map((v) => v * 0.7); const sh1 = shadeAt(a1).map((v) => v * 0.7);
      quad(at(a0, ribIn, z1), at(a0, ribIn, z0), at(a1, ribIn, z0), at(a1, ribIn, z1), wu, wu, wu, wu, g, g, g, g); // inner (faces the axis)
      quad(at(a0, ribIn, z0), at(a0, R, z0), at(a1, R, z0), at(a1, ribIn, z0), wu, wu, wu, wu, sh0, sh0, sh1, sh1); // front (faces -z)
      quad(at(a1, ribIn, z1), at(a1, R, z1), at(a0, R, z1), at(a0, ribIn, z1), wu, wu, wu, wu, sh1, sh1, sh0, sh0); // back
    }
    if (winter) for (let k = 0; k < seg; k += 2) { const a = th0 + ((th1 - th0) * (k + 0.5)) / seg; const p = at(a, ribIn - 0.05, zc); const c = bulbs[(k / 2) % 3]; quad([p[0] - 0.25, p[1] - 0.25, z0 - 0.02], [p[0] + 0.25, p[1] - 0.25, z0 - 0.02], [p[0] + 0.25, p[1] + 0.25, z0 - 0.02], [p[0] - 0.25, p[1] + 0.25, z0 - 0.02], wu, wu, wu, wu, c, c, c, c); }
  }
  // the ledges along each side (y -9, from the levels' outer wall to the tube), a lit edge on each
  color.setHex(0x2a2e40); const ledge = [color.r, color.g, color.b]; color.setHex(0x323856); const ledgeTop = [color.r, color.g, color.b];
  color.setHex(0xffd84a); const edgeLit = [color.r, color.g, color.b];
  for (const s of [-1, 1]) {
    const xi = s * 23.6; const xo = s * 26.2; const y = LEDGE_Y;
    for (let zi = 0; zi < L / segZ; zi++) {
      const z0 = zi * segZ; const z1 = z0 + segZ; const uA = [0.1, z0 / 8]; const uB = [0.1, z1 / 8]; const uC = [0.6, z1 / 8]; const uD = [0.6, z0 / 8];
      const a = [xi, y, z0]; const b = [xi, y, z1]; const c2 = [xo, y, z1]; const d = [xo, y, z0];
      if (s > 0) quad(a, b, c2, d, uA, uB, uC, uD, ledgeTop, ledgeTop, ledgeTop, ledgeTop); else quad(a, d, c2, b, uA, uD, uC, uB, ledgeTop, ledgeTop, ledgeTop, ledgeTop);
      const fa = [xi, y - 0.6, z0]; const fb = [xi, y - 0.6, z1]; // (its face toward the levels, and the strip of light on it)
      if (s > 0) quad(fa, [xi, y, z0], [xi, y, z1], fb, uA, uA, uB, uB, ledge, ledge, ledge, ledge); else quad(fb, [xi, y, z1], [xi, y, z0], fa, uB, uB, uA, uA, ledge, ledge, ledge, ledge);
      const ea = [xi - s * 0.01, y - 0.42, z0]; const eb = [xi - s * 0.01, y - 0.42, z1]; const ec = [xi - s * 0.01, y - 0.3, z1]; const ed = [xi - s * 0.01, y - 0.3, z0];
      if (s > 0) quad(ea, ed, ec, eb, wu, wu, wu, wu, edgeLit, edgeLit, edgeLit, edgeLit); else quad(eb, ec, ed, ea, wu, wu, wu, wu, edgeLit, edgeLit, edgeLit, edgeLit);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(UV, 2));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(C, 3));
  geo.computeBoundingSphere();
  return geo;
}
/** The chase-light strips running down the tube (on the wall, and along the ledges' tops). */
function stripGeometry(THREE, L) {
  const P = []; const UV = [];
  const angles = [118, 150, 180, 210, 242].map((d) => (d / 180) * Math.PI);
  const r = R - 0.15; const w = 0.32;
  for (const th of angles) {
    const n = [Math.sin(th), -Math.cos(th)]; const tg = [Math.cos(th), Math.sin(th)];
    const cx = n[0] * r; const cy = AXIS_Y + n[1] * r;
    const a = [cx - tg[0] * w, cy - tg[1] * w]; const b = [cx + tg[0] * w, cy + tg[1] * w];
    const v1 = L / 12; // (a pulse every 12 m)
    P.push(a[0], a[1], 0, b[0], b[1], 0, b[0], b[1], L, a[0], a[1], 0, b[0], b[1], L, a[0], a[1], L);
    UV.push(0, 0, 1, 0, 1, v1, 0, 0, 1, v1, 0, v1);
  }
  for (const s of [-1, 1]) { // (along the ledges)
    const x0 = s * 24.4; const x1 = s * 24.8; const y = LEDGE_Y + 0.02; const v1 = L / 12;
    if (s < 0) P.push(x0, y, 0, x0, y, L, x1, y, L, x0, y, 0, x1, y, L, x1, y, 0); else P.push(x0, y, 0, x1, y, 0, x1, y, L, x0, y, 0, x1, y, L, x0, y, L);
    if (s < 0) UV.push(0, 0, 0, v1, 1, v1, 0, 0, 1, v1, 1, 0); else UV.push(0, 0, 1, 0, 1, v1, 0, 0, 1, v1, 0, v1);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(UV, 2));
  geo.computeBoundingSphere();
  return geo;
}

// ------------------------------------------------------------------ glows (additive, instanced)
function glowGeometries(THREE, rects) {
  const flat = (t, w, d) => { const g = new THREE.PlaneGeometry(w, d); g.rotateX(-Math.PI / 2); uvTo(g, rects[t]); return g; };
  const upright = (t) => { const g = new THREE.PlaneGeometry(1, 1); uvTo(g, rects[t]); return g; };
  const beam = new THREE.PlaneGeometry(1, 1); beam.rotateX(-Math.PI / 2); beam.translate(0.5, 0, 0); uvTo(beam, rects.beam);
  const seam = new THREE.BoxGeometry(1, 0.08, 0.22); uvTo(seam, rects.white);
  const arc = upright('arc'); const arc2 = upright('arc'); arc2.rotateY(Math.PI / 2);
  const arcG = mergeSimple(THREE, [arc, arc2]); arc.dispose(); arc2.dispose();
  const glassG = new THREE.PlaneGeometry(1, 1); uvTo(glassG, rects.glass);
  return { halo: flat('radial', 1, 1), shimmer: flat('caustic', 1, 1), beam, arc: arcG, glass: glassG, seam };
}
function uvTo(g, r) { const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, r[0] + (r[2] - r[0]) * uv.getX(i), r[1] + (r[3] - r[1]) * uv.getY(i)); }
function mergeSimple(THREE, list) {
  const P = []; const U = []; const I = []; let off = 0;
  for (const g of list) { const p = g.attributes.position; const u = g.attributes.uv; for (let i = 0; i < p.count; i++) { P.push(p.getX(i), p.getY(i), p.getZ(i)); U.push(u.getX(i), u.getY(i)); } const idx = g.index; for (let i = 0; i < idx.count; i++) I.push(idx.getX(i) + off); off += p.count; }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); geo.setIndex(I); return geo;
}

// ------------------------------------------------------------------ the scenery
export function createScenery(THREE, scene, { winter = false, low = false } = {}) {
  const AHEAD = low ? 150 : 250; const BEHIND = low ? 24 : 40;
  const FAR = AHEAD + 30;
  const root = new THREE.Group(); root.name = 'parkour-scenery';
  scene.add(root);
  const disposables = [];
  const keep = (x) => { disposables.push(x); return x; };

  // the atlas and the levels' material (light's baked in: MeshBasic, vertex colours)
  const { canvas, rects } = paintAtlas(THREE);
  const atlas = keep(new THREE.CanvasTexture(canvas)); atlas.colorSpace = THREE.SRGBColorSpace; atlas.anisotropy = 4;
  const levelMat = keep(new THREE.MeshBasicMaterial({ map: atlas, vertexColors: true }));
  const glowMat = keep(new THREE.MeshBasicMaterial({ map: atlas, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));

  // ---- the cells' templates: for each level, each variant in 3 versions (v: small differences), one InstancedMesh each
  const env = { rects, color: new THREE.Color() };
  const VERSIONS = low ? 1 : 2;
  const kinds = new Map(); // `${level}:${variant}:${v}` → { mesh, glows: [...], n }
  const meshes = [];
  const rowsMax = Math.ceil((AHEAD + BEHIND) / CELL) + 2;
  const cellsMax = rowsMax * COLS;
  const capOf = Math.min(cellsMax, 2 * (RPB + 8) * COLS);
  LEVELS.forEach((id) => {
    const D = DEF[id]; const lv = { amb: D.amb, snow: winter };
    for (const name of Object.keys(D.v)) {
      for (let v = 0; v < VERSIONS; v++) {
        const t = new Tpl(env, lv, { fine: low ? 2 : 4 });
        D.v[name](t, { v: v * 3 + (name.length % 3) });
        if (winter && hash(name.length, v, id.length) < 0.5 && name !== 'rock' && name !== 'wall') { // (a present or two)
          const x = (hash(v, 1, id.length) - 0.5) * 2.6; const z = (hash(v, 2, name.length) - 0.5) * 2.6; const s = 0.22 + hash(v, 3) * 0.16;
          const base = name === 'platform' ? 1.1 : 0;
          t.box(x - s, base, z - s, x + s, base + s * 1.6, z + s, { t: `present${(v + name.length) % 4}`, whole: true, glow: false });
        }
        const geo = keep(t.geometry(THREE));
        const mesh = new THREE.InstancedMesh(geo, levelMat, capOf);
        mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(capOf * 3).fill(1), 3);
        mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
        mesh.count = 0; mesh.visible = false; mesh.frustumCulled = false; mesh.matrixAutoUpdate = false;
        root.add(mesh); meshes.push(mesh);
        kinds.set(`${id}:${name}:${v}`, { mesh, glows: t.glows, n: 0 });
      }
    }
  });

  // ---- glow meshes
  const gGeo = glowGeometries(THREE, rects); for (const g of Object.values(gGeo)) keep(g);
  const GCAP = { halo: low ? 700 : 1300, shimmer: 260, beam: 90, arc: 160, glass: 200, seam: 400 };
  const glow = {};
  for (const [shape, geo] of Object.entries(gGeo)) {
    const m = new THREE.InstancedMesh(geo, glowMat, GCAP[shape]);
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(GCAP[shape] * 3), 3); m.instanceColor.setUsage(THREE.DynamicDrawUsage);
    m.count = 0; m.visible = false; m.frustumCulled = false; m.matrixAutoUpdate = false; m.renderOrder = 2;
    root.add(m); glow[shape] = { mesh: m, n: 0, base: new Float32Array(GCAP[shape] * 3), anim: [] };
  }

  // ---- the tube, its chase lights, the end glow, the level signs
  const TL = Math.ceil((AHEAD + BEHIND + RIB_EVERY * 2) / RIB_EVERY) * RIB_EVERY;
  const tubeTex = keep(tubeTexture(THREE));
  const tubeMat = keep(new THREE.MeshBasicMaterial({ map: tubeTex, vertexColors: true, side: THREE.DoubleSide }));
  const tube = new THREE.Mesh(keep(tubeGeometry(THREE, TL, low, winter)), tubeMat); tube.frustumCulled = false; root.add(tube);
  const chaseTex = keep(chaseTexture(THREE));
  const chaseMat = keep(new THREE.MeshBasicMaterial({ map: chaseTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, color: winter ? 0xffd0c0 : 0xffffff }));
  const strips = new THREE.Mesh(keep(stripGeometry(THREE, TL)), chaseMat); strips.frustumCulled = false; strips.renderOrder = 1; root.add(strips);
  const endTex = keep(spriteTexture(THREE, true));
  const endMat = keep(new THREE.MeshBasicMaterial({ map: endTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, color: 0x8a78ff }));
  const endGlow = new THREE.Mesh(keep(new THREE.PlaneGeometry(52, 52)), endMat); endGlow.renderOrder = 0; root.add(endGlow);
  // (behind you the tube's closed: a dark end wall where it stops, not its open mouth onto the empty sky)
  const backMat = keep(new THREE.MeshBasicMaterial({ color: 0x12162a }));
  const back = new THREE.Mesh(keep(new THREE.CircleGeometry(R + 1, low ? 28 : 44)), backMat); root.add(back);
  // signs: on the wall where each level starts, both sides, angled toward you (one merged geometry, redrawn per band)
  const signTex = keep(signTexture(THREE));
  const signMat = keep(new THREE.MeshBasicMaterial({ map: signTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
  const SIGNS = Math.ceil((AHEAD + BEHIND) / BAND) + 2;
  const signGeo = keep(new THREE.BufferGeometry());
  const signPos = new Float32Array(SIGNS * 2 * 6 * 3); const signUV = new Float32Array(SIGNS * 2 * 6 * 2);
  signGeo.setAttribute('position', new THREE.BufferAttribute(signPos, 3)); signGeo.setAttribute('uv', new THREE.BufferAttribute(signUV, 2));
  const signs = new THREE.Mesh(signGeo, signMat); signs.frustumCulled = false; root.add(signs);

  // ---- snow falling down the tube (winter)
  let flakes = null; let flakeTex = null;
  if (winter) {
    const N = low ? 260 : 700;
    const pos = new Float32Array(N * 3); const vel = new Float32Array(N);
    for (let k = 0; k < N; k++) { pos[k * 3] = (Math.random() - 0.5) * 48; pos[k * 3 + 1] = -12 + Math.random() * 40; pos[k * 3 + 2] = Math.random() * 120 - 20; vel[k] = 1 + Math.random() * 1.6; }
    const geo = keep(new THREE.BufferGeometry()); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    flakeTex = keep(spriteTexture(THREE, false));
    const mat = keep(new THREE.PointsMaterial({ map: flakeTex, size: 0.32, transparent: true, depthWrite: false, color: 0xe8f0ff, opacity: 0.85 }));
    flakes = new THREE.Points(geo, mat); flakes.frustumCulled = false; root.add(flakes);
    flakes.userData = { pos, vel, N };
  }

  // ---- actors: Verity, glimpsed now and then; the subway's train
  const actor = (build) => { const t = new Tpl(env, { amb: [1, 1, 1], snow: false }, { fine: 1 }); build(t); const m = new THREE.Mesh(keep(t.geometry(THREE)), levelMat); m.visible = false; root.add(m); return m; };
  const verity = new THREE.Mesh(keep(verityGeometry(THREE, rects, winter)), levelMat); verity.visible = false; root.add(verity);
  const car = (t) => { t.box(-1.35, 0.3, 0, 1.35, 3.0, 12, { t: 'windows', m: 3, top: { t: 'steel', c: 0x9aa0a8 } }); t.box(-1.2, 0.0, 1, 1.2, 0.3, 11, { c: 0x202020 }); };
  const cars = [actor(car), null, actor((t) => { car(t); t.box(-1.36, 2.2, 11.75, 1.36, 2.6, 12.2, { c: 0xffffe0, glow: true }).box(-1.36, 0.6, 11.75, 1.36, 2.2, 12.25, { c: 0x2a4fae }); })];
  cars[1] = new THREE.Mesh(cars[0].geometry, levelMat); cars[1].visible = false; root.add(cars[1]);

  // ---- the window of rows: which cell's what
  let r0 = null; let lastBandSigns = null;
  const mat4 = new THREE.Matrix4(); const m2 = new THREE.Matrix4(); const q = new THREE.Quaternion(); const e3 = new THREE.Euler(); const vS = new THREE.Vector3(); const vP = new THREE.Vector3();
  const Y = new THREE.Vector3(0, 1, 0);
  const cells = []; // lit cells (for flickers): { mesh, idx, glows: [[shape, idx]], level, j }
  let subwayBands = [];
  const levelOfCell = (i, j) => { const b = cellBand(i, j); return { b, L: bandLevel(b) }; };

  function rebuild(rowStart) {
    r0 = rowStart; const rows = rowsMax;
    for (const k of kinds.values()) k.n = 0;
    for (const g of Object.values(glow)) { g.n = 0; g.anim.length = 0; }
    cells.length = 0; flick.length = 0;
    const lvGrid = new Int16Array((rows + 1) * COLS); const bGrid = new Int32Array((rows + 1) * COLS);
    for (let rr = 0; rr <= rows; rr++) for (let i = 0; i < COLS; i++) { const { b, L } = levelOfCell(i, r0 + rr); lvGrid[rr * COLS + i] = L; bGrid[rr * COLS + i] = b; }
    const sub = new Set();
    for (let rr = 0; rr < rows; rr++) {
      const j = r0 + rr; const z = j * CELL + 2;
      for (let i = 0; i < COLS; i++) {
        const L = lvGrid[rr * COLS + i]; const b = bGrid[rr * COLS + i]; const id = LEVELS[L]; const D = DEF[id];
        const jl = j - b * RPB; const h = hash(i, j, 21); const h2 = hash(i, j, 22);
        const [name, rot] = D.layout(i, jl, h, h2);
        if (id === 'subway') sub.add(b);
        const k = kinds.get(`${id}:${name}:${Math.floor(hash(i, j, 23) * VERSIONS)}`) || kinds.get(`${id}:${name}:0`);
        if (!k || k.n >= capOf) continue;
        const x = X0 + i * CELL + 2;
        q.setFromAxisAngle(Y, (rot & 3) * (Math.PI / 2)); vS.set(1, 1, 1); vP.set(x, GY, z);
        mat4.compose(vP, q, vS);
        const idx = k.n++; k.mesh.setMatrixAt(idx, mat4);
        let dim = 1;
        if (D.stretches && hash(i >> 2, j >> 2, 33) < 0.12) dim = 0.35; // (Level 1: whole stretches with their lights out)
        k.mesh.instanceColor.setXYZ(idx, dim, dim, dim);
        const rec = { mesh: k.mesh, idx, glows: [], L, j, i, dim };
        for (const gl of k.glows) {
          const G = glow[gl.shape]; if (!G || G.n >= GCAP[gl.shape]) continue;
          e3.set(0, gl.ry, 0); q.setFromEuler(e3); vS.set(gl.s, gl.sy, gl.sz); vP.set(gl.x, gl.y, gl.z);
          m2.compose(vP, q, vS); m2.premultiply(mat4);
          const gi = G.n++; G.mesh.setMatrixAt(gi, m2);
          G.base[gi * 3] = gl.c[0] * dim; G.base[gi * 3 + 1] = gl.c[1] * dim; G.base[gi * 3 + 2] = gl.c[2] * dim;
          G.mesh.instanceColor.setXYZ(gi, G.base[gi * 3], G.base[gi * 3 + 1], G.base[gi * 3 + 2]);
          if (gl.anim !== 'cell' && gl.anim !== 'none') G.anim.push({ gi, kind: gl.anim, ph: hash(i, j, gi), m: m2.clone(), x: x, z });
          rec.glows.push([G, gi]);
        }
        if (k.glows.length || name !== 'wall') cells.push(rec);
        // seams where two levels meet (the edge to the next column, and to the next row)
        if (i < COLS - 1 && lvGrid[rr * COLS + i + 1] !== L) addSeam(x + 2, z, Math.PI / 2, i, j);
        if (lvGrid[(rr + 1) * COLS + i] !== L) addSeam(x, z + 2, 0, i, j + 0.5);
      }
    }
    for (const k of kinds.values()) {
      const m = k.mesh; m.count = k.n; m.visible = k.n > 0;
      if (k.n) { m.instanceMatrix.clearUpdateRanges(); m.instanceMatrix.addUpdateRange(0, k.n * 16); m.instanceMatrix.needsUpdate = true; m.instanceColor.clearUpdateRanges(); m.instanceColor.addUpdateRange(0, k.n * 3); m.instanceColor.needsUpdate = true; }
    }
    for (const G of Object.values(glow)) {
      const m = G.mesh; m.count = G.n; m.visible = G.n > 0;
      if (G.n) { m.instanceMatrix.needsUpdate = true; m.instanceColor.needsUpdate = true; }
    }
    subwayBands = [...sub];
  }
  function addSeam(x, z, ry, i, j) {
    const G = glow.seam; if (G.n >= GCAP.seam) return;
    e3.set(0, ry, 0); q.setFromEuler(e3); vS.set(4, 1, 1); vP.set(x, GY + 0.02, z); m2.compose(vP, q, vS);
    const gi = G.n++; G.mesh.setMatrixAt(gi, m2);
    G.base[gi * 3] = 0.2; G.base[gi * 3 + 1] = 1; G.base[gi * 3 + 2] = 0.82;
    G.anim.push({ gi, kind: 'seam', ph: hash(i, Math.floor(j * 2), 5) });
  }

  // ---- the signs, for the bands in view
  function placeSigns(pz) {
    const b0 = Math.floor((pz - BEHIND) / BAND); let n = 0;
    for (let b = b0; b <= b0 + SIGNS - 1; b++) {
      const L = bandLevel(b); const zs = b * BAND + 6;
      for (const s of [-1, 1]) {
        if (n >= SIGNS * 2) break;
        // a 16 × 1.6 m board on the wall (around 120° up from the bottom), turned 30° toward you
        const th = (s > 0 ? 112 : 248) / 180 * Math.PI; const rr = R - 1.4;
        const cx = Math.sin(th) * rr; const cy = AXIS_Y - Math.cos(th) * rr;
        const len = 16; const hh = 1.6; const ang = 0.5; // (radians it's turned toward -z)
        const dx = -s * Math.sin(ang) * len; const dz = Math.cos(ang) * len;
        const pA = [cx, cy - hh / 2, zs]; const pB = [cx + dx, cy - hh / 2, zs + dz]; const pC = [cx + dx, cy + hh / 2, zs + dz]; const pD = [cx, cy + hh / 2, zs];
        const v0 = 1 - (L + 1) / 10; const v1 = 1 - L / 10;
        const uA = s > 0 ? [0, v0] : [1, v0]; const uB = s > 0 ? [1, v0] : [0, v0]; const uC = s > 0 ? [1, v1] : [0, v1]; const uD = s > 0 ? [0, v1] : [1, v1];
        const o = n * 18; const ou = n * 12;
        [pA, pB, pC, pA, pC, pD].forEach((p, k) => { signPos[o + k * 3] = p[0]; signPos[o + k * 3 + 1] = p[1]; signPos[o + k * 3 + 2] = p[2]; });
        [uA, uB, uC, uA, uC, uD].forEach((u, k) => { signUV[ou + k * 2] = u[0]; signUV[ou + k * 2 + 1] = u[1]; });
        n++;
      }
    }
    signGeo.setDrawRange(0, n * 6); signGeo.attributes.position.needsUpdate = true; signGeo.attributes.uv.needsUpdate = true;
  }

  // ---- fog (only if the scene has none: put back on dispose)
  const hadFog = scene.fog;
  if (!scene.fog) scene.fog = new THREE.Fog(0x0b0d1c, low ? 40 : 60, AHEAD);
  const myBg = scene.background ? null : new THREE.Color(0x0b0d1c);
  if (myBg) scene.background = myBg;
  const fogTint = new THREE.Color(); const fogBase = new THREE.Color(0x0b0d1c); const ownFog = !hadFog ? scene.fog : null;

  // ---- living things
  const flick = []; // { rec, t, dur, kind }
  let flickClock = 0; let time = 0;
  const V = { state: 'wait', t: 6 + Math.random() * 6, x: 0, z: 0, vx: 0, vz: 0, s: 0 };
  const TR = { band: null, z: 0 };

  function setCell(rec, k) {
    rec.mesh.instanceColor.setXYZ(rec.idx, k * rec.dim, k * rec.dim, k * rec.dim);
    rec.mesh.instanceColor.needsUpdate = true;
    for (const [G, gi] of rec.glows) { G.mesh.instanceColor.setXYZ(gi, G.base[gi * 3] * k, G.base[gi * 3 + 1] * k, G.base[gi * 3 + 2] * k); G.mesh.instanceColor.needsUpdate = true; }
  }

  function update(playerZ, dt = 0.016, lookBack = false) {
    dt = Math.min(Math.max(dt || 0, 0), 0.1); time += dt;
    const pz = Number.isFinite(playerZ) ? playerZ : 0;
    // (staff flying back down the course, looking back: the window of rows reaches back instead of ahead)
    const wz = lookBack ? pz - (AHEAD - BEHIND) : pz;
    const want = Math.floor((wz - BEHIND) / CELL);
    if (r0 === null || want !== r0) { rebuild(want); placeSigns(wz); }
    // the tube (its texture's repeats line up with the steps it moves in)
    const tz = Math.floor((wz - BEHIND) / RIB_EVERY) * RIB_EVERY;
    tube.position.z = tz; strips.position.z = tz;
    chaseTex.offset.y = -((time * 2.2) % 1) + (tz / 12) % 1; // (pulses race away from you; steady as the strip moves)
    endGlow.position.set(0, AXIS_Y, pz + AHEAD * 0.95); endGlow.rotation.y = Math.PI; endGlow.visible = !lookBack;
    back.position.set(0, AXIS_Y, tz + 0.5); // (faces +z, toward you)
    // fog drifts toward the colour of the level under you
    if (ownFog) {
      const L = bandLevel(Math.floor((pz + 20) / BAND));
      fogTint.setHex(DEF[LEVELS[L]].fog); fogTint.lerp(fogBase, 0.86);
      ownFog.color.lerp(fogTint, Math.min(1, dt * 0.8));
      if (myBg && scene.background === myBg) myBg.copy(ownFog.color);
    }
    // flickers: a light buzzes, stutters or dies for a moment (Level 0 and 1: whole stretches)
    flickClock -= dt;
    if (flickClock <= 0 && cells.length) {
      flickClock = low ? 0.25 : 0.12;
      const rec = cells[Math.floor(Math.random() * cells.length)];
      if (rec && rec.j * CELL > pz - 10 && flick.length < 24 && !flick.some((f) => f.rec === rec)) {
        const id = LEVELS[rec.L];
        const kind = Math.random() < 0.5 ? 'stutter' : 'out';
        flick.push({ rec, t: 0, dur: kind === 'out' ? 0.6 + Math.random() * 1.6 : 0.4 + Math.random() * 0.6, kind });
        if (id === 'level1' || id === 'level0') for (const o of cells) if (o !== rec && o.L === rec.L && Math.abs(o.j - rec.j) <= 1 && Math.abs(o.i - rec.i) <= 2 && flick.length < 24 && !flick.some((f) => f.rec === o)) flick.push({ rec: o, t: 0, dur: flick[flick.length - 1].dur, kind });
      }
    }
    for (let k = flick.length - 1; k >= 0; k--) {
      const f = flick[k]; f.t += dt;
      if (f.t >= f.dur) { setCell(f.rec, 1); flick.splice(k, 1); continue; }
      const on = f.kind === 'out' ? (f.t < 0.12 ? (Math.random() < 0.5 ? 1 : 0.4) : 0.4) : (Math.random() < 0.45 ? 0.45 : 1);
      setCell(f.rec, on);
    }
    // glow animations
    for (const G of Object.values(glow)) {
      if (!G.anim.length) continue;
      const c = G.mesh.instanceColor; let touched = false;
      for (const a of G.anim) {
        const b = a.gi * 3; let k = 1;
        if (a.kind === 'seam') k = 0.55 + 0.45 * Math.sin(time * 3 + a.ph * 20) * Math.sin(time * 7.3 + a.ph * 9) + (Math.random() < 0.01 ? 0.8 : 0);
        else if (a.kind === 'water') k = 0.55 + 0.45 * Math.sin(time * 1.6 + a.x * 0.35 + a.z * 0.22) * Math.sin(time * 1.1 - a.z * 0.3);
        else if (a.kind === 'arc') { const p = (time * 0.7 + a.ph * 7) % 3; k = p < 0.25 ? (Math.random() < 0.6 ? 1.3 : 0) : 0; }
        else if (a.kind === 'pulse') k = 0.4 + 0.6 * Math.max(0, Math.sin(time * 6 + a.ph * 6));
        else if (a.kind === 'beacon') { e3.set(0, time * 4 + a.ph * 6, 0); q.setFromEuler(e3); m2.makeRotationFromQuaternion(q); mat4.copy(a.m).multiply(m2); G.mesh.setMatrixAt(a.gi, mat4); G.mesh.instanceMatrix.needsUpdate = true; }
        c.setXYZ(a.gi, G.base[b] * k, G.base[b + 1] * k, G.base[b + 2] * k); touched = true;
      }
      if (touched) c.needsUpdate = true;
    }
    updateVerity(pz, dt);
    updateTrain(pz, dt);
    if (flakes) {
      const { pos, vel, N } = flakes.userData;
      for (let k = 0; k < N; k++) {
        pos[k * 3 + 1] -= vel[k] * dt; pos[k * 3] += Math.sin(time * 0.8 + k) * dt * 0.4;
        if (pos[k * 3 + 1] < -12 || pos[k * 3 + 2] < pz - 20 || pos[k * 3 + 2] > pz + 110) { pos[k * 3] = (Math.random() - 0.5) * 48; pos[k * 3 + 1] = pos[k * 3 + 1] < -12 ? 26 : -12 + Math.random() * 38; pos[k * 3 + 2] = pz - 20 + Math.random() * 130; }
      }
      flakes.geometry.attributes.position.needsUpdate = true;
    }
  }

  // Verity: floats out of nowhere below you, drifts, turns to look up at you, and pops out of sight
  function updateVerity(pz, dt) {
    V.t -= dt;
    if (V.state === 'wait') {
      if (V.t <= 0) {
        V.state = 'in'; V.t = 0.35; V.z = pz + 18 + Math.random() * 30; V.x = (Math.random() < 0.5 ? -1 : 1) * (4 + Math.random() * 14);
        const a = Math.random() * TAU; V.vx = Math.cos(a) * 1.2; V.vz = Math.sin(a) * 1.2; V.life = 3.5 + Math.random() * 3;
        verity.visible = true;
      } else { verity.visible = false; return; }
    }
    V.x = clamp(V.x + V.vx * dt, -21, 21); V.z += V.vz * dt;
    let s = 1;
    if (V.state === 'in') { s = 1 - Math.max(0, V.t) / 0.35; if (V.t <= 0) { V.state = 'stay'; V.t = V.life; } }
    else if (V.state === 'stay') { if (V.t <= 0 || V.z < pz + 6) { V.state = 'out'; V.t = 0.25; } }
    else if (V.state === 'out') { s = Math.max(0, V.t / 0.25); if (V.t <= 0) { V.state = 'wait'; V.t = 10 + Math.random() * 16; verity.visible = false; return; } }
    const y = GY + 1.55 + Math.sin(time * 2.2) * 0.08; // (the ball's top -9.0, a winter hat's tip -8.1: under -8)
    verity.position.set(V.x, y, V.z);
    verity.scale.set(s, V.state === 'out' ? s * s : s, s);
    // look at you (you're up on the course, about x 0, y 3)
    const dx = 0 - V.x; const dy = 3 - y; const dz = pz - V.z;
    verity.rotation.set(-Math.atan2(dy, Math.hypot(dx, dz)) * 0.8, Math.atan2(dx, dz), 0, 'YXZ');
  }
  // the train: three cars down the subway's track (column 3) through a band in view, again and again; each car shows
  // only while it's over that band's own track (it comes out of the level before and goes into the next, as if
  // through a tunnel mouth)
  function updateTrain(pz, dt) {
    const near = subwayBands.filter((b) => (b + 1) * BAND > pz - 20).sort((a, b) => a - b)[0];
    const hide = () => { for (const c of cars) c.visible = false; };
    if (near === undefined) { hide(); TR.band = null; return; }
    if (TR.band !== near) { TR.band = near; TR.z = -40; TR.wait = 0; }
    if (TR.wait > 0) { TR.wait -= dt; hide(); return; }
    TR.z += dt * 14;
    if (TR.z > BAND + 16) { TR.z = -40; TR.wait = 2 + Math.random() * 3; }
    const x = X0 + TRAIN_COL * CELL + 2;
    cars.forEach((c, k) => {
      const z0 = near * BAND + TR.z + k * 12.4;
      c.position.set(x, GY + 0.02, z0);
      c.visible = cellBand(TRAIN_COL, Math.floor(z0 / CELL)) === near && cellBand(TRAIN_COL, Math.floor((z0 + 12) / CELL)) === near;
    });
  }

  function dispose() {
    scene.remove(root);
    root.traverse((o) => { if (o.isInstancedMesh) o.dispose(); });
    for (const d of disposables) if (d && d.dispose) d.dispose();
    if (ownFog && scene.fog === ownFog) scene.fog = hadFog || null;
    if (myBg && scene.background === myBg) scene.background = null;
    cells.length = 0; flick.length = 0;
  }

  update(0, 0);
  return { update, dispose, far: FAR + 10, root, debug: { V, TR } }; // (debug: Verity's and the train's state, for tests)
}

/** Verity's ball (radius 0.9): the face on the front, yellow all round, shaded from above; winter: a Santa hat. */
function verityGeometry(THREE, rects, winter) {
  const VR = 1.35; const r = rects.face; const sph = new THREE.SphereGeometry(VR, 20, 14).toNonIndexed();
  const p = sph.attributes.position; const n = p.count;
  const uv = new Float32Array(n * 2); const col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const x = p.getX(i) / VR; const y = p.getY(i) / VR; const z = p.getZ(i) / VR;
    let u; let v;
    if (z >= 0) { u = 0.5 + x * 0.5; v = 0.5 + y * 0.5; } else { const l = Math.hypot(x, y) || 1; u = 0.5 + (x / l) * 0.49; v = 0.5 + (y / l) * 0.49; }
    uv[i * 2] = r[0] + (r[2] - r[0]) * u; uv[i * 2 + 1] = r[1] + (r[3] - r[1]) * v;
    const k = 0.75 + 0.35 * Math.max(0, y) + 0.1 * z; col[i * 3] = k; col[i * 3 + 1] = k; col[i * 3 + 2] = k;
  }
  const P = Array.from(p.array); const U = Array.from(uv); const C = Array.from(col);
  sph.dispose();
  if (winter) { // the hat: a red cone tipped back, a white brim and bobble
    const wr = rects.white; const wu = [(wr[0] + wr[2]) / 2, (wr[1] + wr[3]) / 2];
    const add = (geo, c, m) => { geo.applyMatrix4(m); const g2 = geo.toNonIndexed(); const q = g2.attributes.position; for (let i = 0; i < q.count; i++) { P.push(q.getX(i), q.getY(i), q.getZ(i)); U.push(wu[0], wu[1]); C.push(c[0], c[1], c[2]); } geo.dispose(); g2.dispose(); };
    const red = new THREE.Color(0xc8102e); const wh = new THREE.Color(0xf4f4f4);
    const tilt = new THREE.Matrix4().makeRotationX(-0.35).premultiply(new THREE.Matrix4().makeScale(VR, VR, VR));
    add(new THREE.ConeGeometry(0.6, 1.0, 10), [red.r, red.g, red.b], new THREE.Matrix4().makeTranslation(0, 1.15, -0.1).premultiply(tilt));
    add(new THREE.TorusGeometry(0.6, 0.12, 6, 14), [wh.r, wh.g, wh.b], new THREE.Matrix4().makeRotationX(Math.PI / 2).premultiply(new THREE.Matrix4().makeTranslation(0, 0.66, -0.1)).premultiply(tilt));
    add(new THREE.SphereGeometry(0.15, 8, 6), [wh.r, wh.g, wh.b], new THREE.Matrix4().makeTranslation(0, 1.68, -0.1).premultiply(tilt));
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(C, 3));
  geo.computeBoundingSphere();
  return geo;
}
