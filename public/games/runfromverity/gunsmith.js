// Run from Verity — the Gunsmith: your gun up close on a workbench in a workshop, to turn round and fit with parts
// (optic, laser, magazine, muzzle, grip, stock, finish: engine/attachments.js says what each is and does; the models are
// engine/attachmodels.js). A full-screen overlay with one WebGL canvas and a side panel.
//
// The viewer: drag to turn round it (left button; the tilt is clamped), scroll or pinch to zoom, right-drag or two
// fingers to pan a little; it eases out after you let go, turns slowly by itself after a few seconds alone, and a
// double-click puts the view back. Hover a part to see it lit and named; click it for its slot (the camera moves to look
// at that part: close behind an optic, so you see its reticle). A swap slides the old part off its anchor and the new one
// on, with a click. 🔦 Laser test: the beam through the dust, its dot on the target on the far wall. 👁 Look through (an
// optic): behind the sight, zoomed as it is in a round.
//
// The panel: your money; the slots (one a gun hasn't got says so); the chosen slot's parts (yours: Fit; not yours: try it
// on first, then Buy, which asks first; a part that needs another first says which); the gun's numbers before → after
// (green better, red worse). Save, Reset to default (as it came), Cancel; Esc closes. Every key it uses goes through
// keys.js (the 'other' set). The server checks and keeps everything (wallet:gunsmith → the game's static onGunsmith).
//
// One renderer while it's open, drawing only while it's open and the tab is showing, at most 2× the pixels; everything
// it made is disposed when it closes (geometry, materials, textures, render targets, the renderer and its context).
//
// openGunsmith({ gun, onClose }) → the screen (one at a time; opened again it switches to that gun).

import { h, toast } from '/js/core/ui.js';
import { touchNow } from './touchtext.js';
import { net, store } from '/js/core/net.js';
import { GUNS, gunBlocked } from './engine/guns.js';
import { effectsOf, gunWith } from './engine/tree.js';
import * as AT from './engine/attachments.js';
import { buildGun, disposeGun } from './engine/figures.js';
import { setPart, disposeObj } from './engine/attachmodels.js';
import { SKINS, applySkin } from './engine/skins.js';
import { stripeTexture } from './skinfx.js';
import { loadKeys, keysLabel } from './keys.js';
import { traits } from './armory.js';

const THREE_URL = '/vendor/three/three.module.js';
const GID = 'runfromverity';
const PI = Math.PI;
const money = (n) => `$${Number(n || 0).toLocaleString()}`;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
/** Where the gun sits (on its cradle on the bench), and the far wall with the target on it. */
const GUN_AT = [0, 1.2, 0]; // (its bore line: high enough on its stand for a drum magazine to clear the mat)
const TARGET_X = -3.56;
/** Where the camera goes for each slot: [yaw (0: the gun's right side; +π/2 behind it), pitch, distance]. */
const VIEWS = { all: [0.32, 0.2, 0], // (0: far enough to see all of it: fitDist)
  optic: [PI / 2 - 0.22, 0.1, 0.34], laser: [-0.3, 0.12, 0.4], mag: [0.18, -0.2, 0.46], muzzle: [-0.95, 0.14, 0.4], grip: [0.05, -0.28, 0.44], stock: [0.95, 0.16, 0.52], finish: [0.32, 0.2, 0] };
/** How far a part slides as it comes off or goes on (m). */
const SLIDE_BY = { optic: 0.1, laser: 0.08, mag: 0.18, muzzle: 0.14, grip: 0.12, stock: 0.2 };

let current = null;

/** Open the Gunsmith (on a gun: its id), or switch the open one to that gun. */
export function openGunsmith(opts = {}) {
  if (current) { if (opts.gun) current.pickGun(opts.gun); return current; }
  current = new Gunsmith(opts);
  return current;
}
/** Close it, if it's open (the lobby or the game it was opened from went away). */
export function closeGunsmith() { if (current) current.close(); }

// ---------------------------------------------------------------- textures (painted once per opening)
function rnd(seed) { let s = seed % 2147483647; if (s <= 0) s += 2147483646; return () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; }; }
function paint(T, w, hgt, draw, repeat = [1, 1], srgb = true) {
  const c = document.createElement('canvas'); c.width = w; c.height = hgt;
  draw(c.getContext('2d'), w, hgt);
  const t = new T.CanvasTexture(c); t.colorSpace = srgb ? T.SRGBColorSpace : T.NoColorSpace;
  t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(repeat[0], repeat[1]); t.anisotropy = 8;
  return t;
}
const blotch = (g, r, x, y, rad, col, a) => { const gr = g.createRadialGradient(x, y, 0, x, y, rad); gr.addColorStop(0, col.replace('A', a)); gr.addColorStop(1, col.replace('A', 0)); g.fillStyle = gr; g.fillRect(x - rad, y - rad, rad * 2, rad * 2); };
function concrete(g, w, hh) {
  const r = rnd(11);
  g.fillStyle = '#6a675f'; g.fillRect(0, 0, w, hh);
  for (let i = 0; i < 60; i++) blotch(g, r, r() * w, r() * hh, 40 + r() * 140, r() < 0.5 ? 'rgba(40,38,34,A)' : 'rgba(150,146,136,A)', 0.08 + r() * 0.1);
  for (let i = 0; i < 14; i++) blotch(g, r, r() * w, r() * hh, 20 + r() * 60, 'rgba(20,18,14,A)', 0.25); // (oil)
  for (let i = 0; i < 5000; i++) { g.fillStyle = r() < 0.5 ? 'rgba(30,28,25,0.25)' : 'rgba(170,166,156,0.2)'; g.fillRect(r() * w, r() * hh, 1 + r() * 1.5, 1 + r() * 1.5); }
  g.strokeStyle = 'rgba(25,23,20,0.55)'; g.lineWidth = 3;
  for (const x of [w / 2]) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, hh); g.stroke(); }
  g.beginPath(); g.moveTo(0, hh / 2); g.lineTo(w, hh / 2); g.stroke();
  g.lineWidth = 1; g.strokeStyle = 'rgba(25,23,20,0.45)';
  for (let i = 0; i < 6; i++) { let x = r() * w; let y = r() * hh; g.beginPath(); g.moveTo(x, y); for (let k = 0; k < 30; k++) { x += (r() - 0.5) * 18; y += (r() - 0.3) * 14; g.lineTo(x, y); } g.stroke(); }
}
function bricks(g, w, hh) {
  const r = rnd(23); const rows = 24; const per = 8; const bh = hh / rows; const bw = w / per;
  g.fillStyle = '#4a443b'; g.fillRect(0, 0, w, hh);
  const tones = ['#6b3324', '#5e2c1f', '#74402a', '#55291d', '#7a4630', '#633022'];
  for (let row = 0; row < rows; row++) {
    const off = row % 2 ? bw / 2 : 0;
    for (let k = -1; k <= per; k++) {
      const x = k * bw + off + 2; const y = row * bh + 2;
      g.fillStyle = tones[Math.floor(r() * tones.length)]; g.fillRect(x, y, bw - 4, bh - 4);
      for (let i = 0; i < 10; i++) { g.fillStyle = r() < 0.5 ? 'rgba(0,0,0,0.12)' : 'rgba(255,220,190,0.07)'; g.fillRect(x + r() * (bw - 6), y + r() * (bh - 6), 2 + r() * 5, 1 + r() * 3); }
    }
  }
  const gr = g.createLinearGradient(0, 0, 0, hh); gr.addColorStop(0, 'rgba(10,8,6,0.35)'); gr.addColorStop(0.4, 'rgba(10,8,6,0)'); g.fillStyle = gr; g.fillRect(0, 0, w, hh);
}
function blocks(g, w, hh) {
  const r = rnd(37); const rows = 8; const per = 4; const bh = hh / rows; const bw = w / per;
  g.fillStyle = '#9fa393'; g.fillRect(0, 0, w, hh);
  for (let row = 0; row < rows; row++) {
    const off = row % 2 ? bw / 2 : 0; const low = row >= rows - 3;
    for (let k = -1; k <= per; k++) {
      const x = k * bw + off + 3; const y = row * bh + 3;
      g.fillStyle = low ? '#5f6b5c' : `rgb(${168 + r() * 10},${172 + r() * 10},${156 + r() * 10})`; g.fillRect(x, y, bw - 6, bh - 6);
      for (let i = 0; i < 40; i++) { g.fillStyle = 'rgba(60,60,50,0.12)'; g.fillRect(x + r() * (bw - 8), y + r() * (bh - 8), 2, 2); }
    }
  }
  for (let i = 0; i < 10; i++) blotch(g, r, r() * w, hh * (0.6 + r() * 0.4), 30 + r() * 60, 'rgba(40,36,28,A)', 0.12);
}
function woodTop(g, w, hh) {
  const r = rnd(5);
  g.fillStyle = '#8b5b33'; g.fillRect(0, 0, w, hh);
  for (let i = 0; i < 9; i++) { g.fillStyle = `rgba(${90 + r() * 40},${55 + r() * 20},${25 + r() * 15},0.35)`; g.fillRect(0, i * hh / 9, w, hh / 9); } // (the boards)
  for (let i = 0; i < 260; i++) {
    const y0 = r() * hh; const amp = 2 + r() * 6; const f = 0.004 + r() * 0.01; const ph = r() * 9;
    g.strokeStyle = r() < 0.6 ? `rgba(60,34,16,${0.12 + r() * 0.2})` : `rgba(190,140,90,${0.08 + r() * 0.12})`; g.lineWidth = 0.6 + r() * 1.6;
    g.beginPath(); for (let x = 0; x <= w; x += 8) g.lineTo(x, y0 + Math.sin(x * f + ph) * amp + Math.sin(x * f * 3.1) * amp * 0.3); g.stroke();
  }
  for (let i = 0; i < 9; i++) { g.strokeStyle = 'rgba(30,18,8,0.5)'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(0, i * hh / 9); g.lineTo(w, i * hh / 9); g.stroke(); }
  for (let i = 0; i < 4; i++) { const x = r() * w; const y = r() * hh; for (let k = 1; k < 6; k++) { g.strokeStyle = `rgba(50,28,12,${0.4 - k * 0.05})`; g.beginPath(); g.ellipse(x, y, k * 5, k * 2.2, 0, 0, PI * 2); g.stroke(); } }
  for (let i = 0; i < 40; i++) { g.strokeStyle = 'rgba(230,200,160,0.15)'; g.lineWidth = 1; const x = r() * w; const y = r() * hh; g.beginPath(); g.moveTo(x, y); g.lineTo(x + (r() - 0.5) * 80, y + (r() - 0.5) * 12); g.stroke(); }
  for (let i = 0; i < 6; i++) blotch(g, r, r() * w, r() * hh, 20 + r() * 50, 'rgba(40,22,10,A)', 0.3);
}
/** The tools on the pegboard, in its own 0..1 coordinates: [kind, u, v, size, angle]. Drawn as outlines and as models. */
const TOOLS = [['wrench', 0.08, 0.3, 0.22, 0], ['wrench', 0.13, 0.32, 0.18, 0], ['wrench', 0.17, 0.34, 0.15, 0], ['driver', 0.26, 0.3, 0.2, 0], ['driver', 0.3, 0.32, 0.17, 0], ['driver', 0.34, 0.33, 0.15, 0], ['hex', 0.44, 0.28, 0.1, 0], ['hex', 0.48, 0.28, 0.085, 0], ['hex', 0.52, 0.28, 0.07, 0], ['hammer', 0.63, 0.32, 0.22, 0], ['pliers', 0.75, 0.32, 0.2, 0], ['wrench', 0.86, 0.3, 0.26, 0], ['driver', 0.92, 0.32, 0.19, 0]];
function pegboard(g, w, hh) {
  const r = rnd(41);
  g.fillStyle = '#9c7650'; g.fillRect(0, 0, w, hh);
  for (let i = 0; i < 3000; i++) { g.fillStyle = r() < 0.5 ? 'rgba(80,55,30,0.18)' : 'rgba(200,160,110,0.12)'; g.fillRect(r() * w, r() * hh, 1.5, 1.5); }
  const step = w / 48;
  g.fillStyle = '#2a1c10';
  for (let y = step / 2; y < hh; y += step) for (let x = step / 2; x < w; x += step) { g.beginPath(); g.arc(x, y, step * 0.17, 0, PI * 2); g.fill(); }
  // the outlines painted round where each tool hangs
  g.strokeStyle = '#f2eee2'; g.lineWidth = 5; g.lineJoin = 'round';
  for (const [kind, u, v, s] of TOOLS) {
    const x = u * w; const y = v * hh; const L = s * hh;
    g.beginPath();
    if (kind === 'wrench') { g.rect(x - L * 0.05, y, L * 0.1, L); g.moveTo(x + L * 0.12, y); g.arc(x, y, L * 0.12, 0, PI * 2); g.moveTo(x + L * 0.1, y + L); g.arc(x, y + L, L * 0.1, 0, PI * 2); } else if (kind === 'driver') { g.rect(x - L * 0.07, y, L * 0.14, L * 0.42); g.rect(x - L * 0.018, y + L * 0.42, L * 0.036, L * 0.58); } else if (kind === 'hex') { g.moveTo(x, y); g.lineTo(x, y + L); g.lineTo(x + L * 0.35, y + L); } else if (kind === 'hammer') { g.rect(x - L * 0.25, y, L * 0.5, L * 0.16); g.rect(x - L * 0.045, y + L * 0.16, L * 0.09, L * 0.84); } else { g.moveTo(x - L * 0.12, y); g.lineTo(x + L * 0.03, y + L * 0.45); g.lineTo(x - L * 0.08, y + L); g.moveTo(x + L * 0.12, y); g.lineTo(x - L * 0.03, y + L * 0.45); g.lineTo(x + L * 0.08, y + L); }
    g.stroke();
  }
}
function mat(g, w, hh) {
  g.fillStyle = '#1d352c'; g.fillRect(0, 0, w, hh);
  const step = w / 56;
  g.strokeStyle = 'rgba(120,180,150,0.16)'; g.lineWidth = 1;
  for (let x = 0; x < w; x += step) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, hh); g.stroke(); }
  for (let y = 0; y < hh; y += step) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); }
  g.strokeStyle = 'rgba(200,230,210,0.5)'; g.lineWidth = 2;
  for (let x = 0; x < w; x += step) { g.beginPath(); g.moveTo(x, hh - 4); g.lineTo(x, hh - (Math.round(x / step) % 5 ? 14 : 26)); g.stroke(); } // (a ruler along the edge)
  g.beginPath(); g.arc(w * 0.9, hh * 0.18, hh * 0.13, PI * 0.5, PI); g.stroke();
  for (let a = 0; a <= 9; a++) { const t = PI * 0.5 + (a / 9) * PI * 0.5; g.beginPath(); g.moveTo(w * 0.9 + Math.cos(t) * hh * 0.13, hh * 0.18 + Math.sin(t) * hh * 0.13); g.lineTo(w * 0.9 + Math.cos(t) * hh * 0.11, hh * 0.18 + Math.sin(t) * hh * 0.11); g.stroke(); }
  g.fillStyle = 'rgba(200,230,210,0.55)'; g.font = `bold ${Math.round(hh * 0.05)}px Helvetica, Arial, sans-serif`; g.fillText('GUNSMITH · PARTS MAT', w * 0.04, hh * 0.1);
}
function target(g, w, hh) {
  g.fillStyle = '#efeadc'; g.fillRect(0, 0, w, hh);
  const cx = w / 2; const cy = hh * 0.48;
  for (let k = 10; k >= 1; k--) { g.beginPath(); g.arc(cx, cy, k * w * 0.042, 0, PI * 2); g.fillStyle = k <= 4 ? '#161616' : '#efeadc'; g.fill(); g.strokeStyle = k <= 4 ? '#efeadc' : '#161616'; g.lineWidth = 2; g.stroke(); }
  g.fillStyle = '#c23a2a'; g.beginPath(); g.arc(cx, cy, w * 0.018, 0, PI * 2); g.fill();
  g.font = `bold ${Math.round(w * 0.03)}px Helvetica, Arial, sans-serif`; g.textAlign = 'center';
  for (let k = 5; k <= 9; k++) { g.fillStyle = k <= 6 ? '#efeadc' : '#161616'; g.fillText(String(11 - k), cx + (k - 0.5) * w * 0.042, cy + w * 0.01); }
  g.fillStyle = '#161616'; g.fillText('PRACTICE TARGET · 25 M', cx, hh * 0.95);
  for (let i = 0; i < 9; i++) { const a = i * 2.4; const d = (0.04 + (i % 4) * 0.05) * w; g.fillStyle = '#000'; g.beginPath(); g.arc(cx + Math.cos(a) * d, cy + Math.sin(a) * d, 2.5, 0, PI * 2); g.fill(); }
}
function soft(g, w, hh) { const gr = g.createRadialGradient(w / 2, hh / 2, 0, w / 2, hh / 2, w / 2); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.35, 'rgba(255,255,255,0.45)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, w, hh); }
function shaft(g, w, hh) { const gr = g.createLinearGradient(0, 0, 0, hh); gr.addColorStop(0, 'rgba(255,255,255,0.9)'); gr.addColorStop(0.6, 'rgba(255,255,255,0.25)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, w, hh); const gx = g.createLinearGradient(0, 0, w, 0); gx.addColorStop(0, 'rgba(0,0,0,1)'); gx.addColorStop(0.2, 'rgba(0,0,0,0)'); gx.addColorStop(0.8, 'rgba(0,0,0,0)'); gx.addColorStop(1, 'rgba(0,0,0,1)'); g.globalCompositeOperation = 'destination-out'; g.fillStyle = gx; g.fillRect(0, 0, w, hh); }

// ---------------------------------------------------------------- the screen
class Gunsmith {
  constructor(opts) {
    this.opts = opts;
    const w = this.wallet();
    const eq = (w.equip || {})[GID];
    this.gun = opts.gun && AT.FITS[opts.gun] ? opts.gun : eq && GUNS[eq] && !gunBlocked(w, eq) ? eq : 'carbine';
    this.sel = null; this.hover = null; this.busy = false; this.confirm = null;
    this.draft = {}; // (per gun: what's on it here, saved or not)
    this.anims = []; this.laser = false; this.look = false; this.closed = false;
    this.keys = loadKeys().other;
    this.build();
    this.renderPanel();
    this.offWallet = store.on('wallet', () => { this.syncSaved(); this.renderPanel(); this.renderTop(); if (this.ready && this.gunObj && Boolean(this.gunObj.skin) !== this.skinOn(this.gun)) this.placeGun(false); }); // (or a holiday skin put on or off)
    this.start().catch((err) => { console.error(err); this.fail('The 3D view couldn\'t start on this computer.'); });
  }

  // ------------------------------------------------------------ the wallet
  wallet() { return store.state.wallet || { money: 0, owned: {}, equip: {}, staff: false }; }
  ownedList() { const w = this.wallet(); return (w.owned && w.owned[GID]) || []; }
  ownsGun(id) { const g = GUNS[id]; const w = this.wallet(); return Boolean(g) && (g.price === 0 || w.staff || this.ownedList().includes(id)); }
  ownsPart(gun, slot, part) { const w = this.wallet(); return AT.priceOf(gun, slot, part) === 0 || Boolean(w.staff) || this.ownedList().includes(AT.itemId(gun, slot, part)); }
  saved(gun) { const w = this.wallet(); const a = (w.attachments && w.attachments[GID]) || {}; return AT.cleanKit(gun, a[gun], (item) => { const f = AT.fromItem(item); return f ? this.ownsPart(f.gun, f.slot, f.part) : false; }); }
  kit(gun = this.gun) { return this.draft[gun] || (this.draft[gun] = { ...this.saved(gun) }); }
  /** The wallet changed (a buy, another tab): parts not tried on follow what's saved. */
  syncSaved() { for (const g of Object.keys(this.draft)) if (!this.dirty(g)) this.draft[g] = { ...this.saved(g) }; }
  dirty(gun = this.gun) { const d = this.draft[gun]; if (!d) return false; const s = this.saved(gun); return AT.slotsOf(gun).some((sl) => d[sl] !== s[sl]); }
  unowned(gun = this.gun) { const d = this.kit(gun); return AT.slotsOf(gun).filter((sl) => !this.ownsPart(gun, sl, d[sl])); }
  /** The gun with your tree upgrades and a kit on it (for the numbers). */
  statGun(gun, kit) { const w = this.wallet(); const fx = { ...effectsOf(w.staff ? 'all' : this.ownedList()) }; if (kit) fx[`gun.${gun}.kit`] = kit; return gunWith(GUNS[gun], fx); }

  // ------------------------------------------------------------ the page
  build() {
    const root = h('div.rv-gs', { role: 'dialog', 'aria-label': 'Gunsmith' });
    this.view = h('div.rv-gs-view');
    this.canvas = h('canvas.rv-gs-canvas', { tabindex: '0', 'aria-label': 'Your gun on the bench: drag to turn it, scroll to zoom, click a part' });
    this.tag = h('div.rv-gs-tag.hidden');
    this.scope = h('div.rv-scope.rv-gs-scope', h('div.rv-scope-cross'));
    this.loading = h('div.rv-gs-loading', 'Setting out the bench…');
    this.tools = h('div.rv-gs-tools');
    this.hint = h('div.rv-gs-hint', touchNow() ? 'Drag to turn it · pinch to zoom · two fingers to move it · ⟲ View to reset · tap a part' : 'Drag to turn it · scroll to zoom · right-drag to pan · double-click to reset · click a part'); // (a touch screen: touchtext.js)
    this.view.append(this.canvas, this.scope, this.tag, this.loading, this.tools, this.hint);
    this.topEl = h('div.rv-gs-top');
    this.panel = h('div.rv-gs-panel');
    root.append(this.view, this.topEl, this.panel);
    this.root = root;
    (document.fullscreenElement || document.body).append(root);
    this.renderTop();
    this.renderTools();
    // keys: Esc closes; the rest are keys.js's (laser test, look through, reset the view); nothing reaches the game under it
    this.onKey = (e) => {
      if (!this.root.isConnected) return;
      const typing = e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA');
      e.stopPropagation();
      if (e.type !== 'keydown' || typing || e.repeat) return;
      const is = (id) => (this.keys[id] || []).includes(e.code);
      if (e.key === 'Escape') { e.preventDefault(); if (this.confirm) { this.confirm = null; this.renderPanel(); } else if (this.look) this.setLook(false); else this.close(); } else if (is('gsLaser')) { e.preventDefault(); this.setLaser(!this.laser); } else if (is('gsLook')) { e.preventDefault(); this.setLook(!this.look); } else if (is('gsView')) { e.preventDefault(); this.resetView(); }
    };
    window.addEventListener('keydown', this.onKey, true);
    window.addEventListener('keyup', this.onKey, true);
    this.onResize = () => this.resize();
    window.addEventListener('resize', this.onResize);
    this.onVis = () => { if (!document.hidden && !this.closed && this.ready) { this.last = performance.now(); this.raf = requestAnimationFrame(this.frame); } };
    document.addEventListener('visibilitychange', this.onVis);
  }

  fail(text) { this.loading.textContent = text; this.loading.classList.add('bad'); }

  renderTop() {
    const w = this.wallet();
    const guns = AT.GUN_ORDER.filter((id) => GUNS[id] && (!GUNS[id].staffOnly || w.staff || this.ownedList().includes(id)));
    this.topEl.replaceChildren(
      h('div.rv-gs-title', h('b', '🔧 GUNSMITH'), h('span', 'Run from Verity · parts for each gun')),
      h('div.rv-gs-guns', ...guns.map((id) => h(`button.rv-gs-gun${id === this.gun ? '.on' : ''}${this.ownsGun(id) ? '' : '.locked'}`, { title: this.ownsGun(id) ? GUNS[id].name : `${GUNS[id].name}: not yours yet (unlock it in Upgrade Development); you can still look and try parts on`, onclick: () => this.pickGun(id) }, `${gunBlocked(w, id) ? '⛔' : this.ownsGun(id) ? GUNS[id].icon : '🔒'} ${GUNS[id].short}`))),
      h('div.rv-gs-right', h('span.rv-gs-money', `💵 ${money(w.money)}`, w.staff ? ' · 🛡️ staff' : ''),
        h('button.rv-gs-btn.close', { title: 'Close (Esc)', 'aria-label': 'Close', onclick: () => this.close() }, '✕')));
  }

  renderTools() {
    const g = this.statGun(this.gun, this.kit());
    const opt = AT.slotsOf(this.gun).includes('optic');
    const hasLaser = AT.slotsOf(this.gun).includes('laser') && g.beam !== 'none';
    const k = (id) => keysLabel(this.keys[id] || []);
    this.tools.replaceChildren(
      h(`button.rv-gs-tool${this.laser ? '.on' : ''}`, { disabled: !hasLaser, title: hasLaser ? `Laser test (${k('gsLaser')})` : 'No laser on this gun', onclick: () => this.setLaser(!this.laser) }, `🔦 Laser test${this.laser ? ': on' : ''}`),
      opt && h(`button.rv-gs-tool${this.look ? '.on' : ''}`, { title: `Look through the sight (${k('gsLook')})`, onclick: () => this.setLook(!this.look) }, this.look ? '👁 Looking through' : '👁 Look through'),
      h('button.rv-gs-tool', { title: `Reset the view (${k('gsView')}, or double-click)`, onclick: () => this.resetView() }, '⟲ View'));
  }

  // ------------------------------------------------------------ the panel
  renderPanel() {
    const gun = this.gun; const G0 = GUNS[gun]; const kit = this.kit(); const w = this.wallet();
    if (gunBlocked(w, gun)) { this.panel.replaceChildren(h('div.rv-gs-note', h('b', `⛔ ${G0.name}`), h('p', 'Unavailable right now: it\'s being reworked. You can\'t change its parts or buy any for it till it\'s back.'))); return; }
    const slots = AT.slotsOf(gun);
    const kids = [];
    const note = w.notes && w.notes[`${GID}:gunsmith`];
    if (note) {
      kids.push(h('div.rv-gs-note', h('b', '🔧 Your gun parts moved here'),
        h('p', 'Sights, bigger magazines and lasers are bought and fitted in the Gunsmith now, not the tree. What you bought there is yours here, fitted just as it was: nothing paid, nothing lost.'),
        h('button.btn.btn-sm.btn-go', { onclick: async () => { await net.request('wallet:seen', { key: `${GID}:gunsmith` }); } }, 'Got it')));
    }
    const t = traits(G0);
    kids.push(h('div.rv-gs-gunname', h('span.rv-gs-gunicon', G0.icon), h('div', h('b', G0.name), h('span', `${t[1]} · ${t[2]} · ${t[3]}`))));
    if (!this.ownsGun(gun)) kids.push(h('p.rv-gs-locked', `🔒 The ${G0.name} isn't yours yet: unlock it in Upgrade Development. You can still try parts on here.`));
    if (!slots.length) kids.push(h('p.rv-gs-locked', 'Nothing fits this one: not available on this gun.'));
    const skin = w.skins && w.skins[GID] && w.skins[GID][gun];
    if (skin && SKINS[gun]) { // (a holiday skin you have for it: engine/skins.js; put on or taken off here, or in the advent calendar)
      kids.push(h('div.rv-gs-skin', h('span.rv-gs-skin-n', h('b', `${SKINS[gun].icon} ${SKINS[gun].name} skin`), h('small', skin.on ? (this.ownsGun(gun) ? 'On: it covers the finish. Looks only.' : 'On: it shows in rounds once the gun is yours.') : 'Off.')),
        h('button.btn.btn-sm', { disabled: this.busy, onclick: () => this.setSkin(!skin.on) }, skin.on ? 'Take it off' : 'Put it on')));
    }
    // the slots (every slot, so a gun without one says so)
    kids.push(h('div.rv-gs-slots', ...AT.SLOTS.map((sl) => {
      const has = slots.includes(sl);
      const on = has && kit[sl] !== AT.factoryOf(gun, sl);
      return h(`button.rv-gs-slot${this.sel === sl ? '.on' : ''}${has ? '' : '.na'}${on ? '.changed' : ''}`, { disabled: !has, title: has ? AT.SLOT[sl].what : 'Not available on this gun', onclick: () => this.pickSlot(sl) },
        h('span.rv-gs-slot-i', AT.SLOT[sl].icon), h('span.rv-gs-slot-n', AT.slotName(gun, sl)), h('span.rv-gs-slot-v', has ? AT.partName(gun, sl, kit[sl]) : 'Not available on this gun'));
    })));
    // the chosen slot's parts
    if (this.sel && slots.includes(this.sel)) {
      const sl = this.sel;
      kids.push(h('div.rv-gs-what', AT.SLOT[sl].what));
      kids.push(h('div.rv-gs-parts', ...AT.FITS[gun][sl].map((p) => this.partCard(gun, sl, p))));
    } else if (slots.length) kids.push(h('p.rv-gs-pick', 'Pick a slot, or click a part on the gun.'));
    // the numbers, before → after
    kids.push(this.statsEl());
    // save, reset, cancel
    const dirty = this.dirty(); const un = this.unowned();
    kids.push(h('div.rv-gs-actions',
      h('button.btn.btn-go', { disabled: !dirty || un.length > 0 || this.busy, title: un.length ? 'Buy the parts you\'re trying on first (or put them back)' : 'Keep these parts on it', onclick: () => this.save() }, '💾 Save'),
      h('button.btn', { disabled: !slots.length || AT.isFactory(gun, kit) || this.busy, title: 'Everything back as it came (Save to keep it)', onclick: () => this.resetKit() }, '↺ Reset to default'),
      h('button.btn', { onclick: () => this.close() }, 'Cancel')));
    if (un.length) kids.push(h('p.rv-gs-warn', `Trying on: ${un.map((sl) => AT.partName(gun, sl, kit[sl])).join(', ')}. Buy ${un.length === 1 ? 'it' : 'them'} to keep ${un.length === 1 ? 'it' : 'them'}, or put back what you had.`));
    else if (dirty) kids.push(h('p.rv-gs-sub', 'Not saved yet: Save keeps it on your gun.'));
    const top = this.panel.scrollTop;
    this.panel.replaceChildren(...kids);
    this.panel.scrollTop = top;
  }

  /** Is this gun's holiday skin on? (Yours or not yet: it's shown here either way.) */
  skinOn(id) {
    const s = this.wallet().skins;
    return Boolean(s && s[GID] && s[GID][id] && s[GID][id].on);
  }

  async setSkin(on) {
    if (this.busy) return;
    this.busy = true; this.renderPanel();
    try {
      const r = await net.request('wallet:gunsmith', { gameId: GID, action: 'skin', gun: this.gun, part: on ? 'on' : 'off' });
      if (!r.ok) { this.say(r.error || "Couldn't do that.", 'error'); return; }
      if (r.wallet) store.set({ wallet: r.wallet });
      this.clack(0.9);
    } finally { this.busy = false; this.renderPanel(); }
  }

  /** One part in the chosen slot: its name, what it costs or that it's yours, what it does, and its button. */
  partCard(gun, sl, p) {
    const def = AT.PARTS[sl][p]; const kit = this.kit(); const w = this.wallet();
    const own = this.ownsPart(gun, sl, p); const price = AT.priceOf(gun, sl, p); const need = AT.needsOf(gun, sl, p);
    const fitted = kit[sl] === p; const savedOn = this.saved(gun)[sl] === p;
    const needOwned = !need || this.ownsPart(gun, sl, need);
    let act;
    if (this.confirm && this.confirm.slot === sl && this.confirm.part === p) {
      act = h('div.rv-gs-confirm', h('span', `Buy the ${AT.partName(gun, sl, p)} for the ${GUNS[gun].name} for ${money(price)}? It goes on straight away.`),
        h('button.btn.btn-sm.btn-go', { disabled: this.busy, onclick: (e) => { e.stopPropagation(); this.buy(sl, p); } }, `Buy · ${money(price)}`),
        h('button.btn.btn-sm', { onclick: (e) => { e.stopPropagation(); this.confirm = null; this.renderPanel(); } }, 'Not now'));
    } else if (own) act = h('span.rv-gs-own', fitted ? (savedOn ? '✓ On your gun' : '✓ Fitted (not saved)') : price === 0 ? 'Free' : '✓ Yours');
    else if (!this.ownsGun(gun)) act = h('span.rv-gs-need', `${money(price)} · unlock the ${GUNS[gun].name} first`);
    else if (!needOwned) act = h('span.rv-gs-need', `Needs the ${AT.partName(gun, sl, need)} first`);
    else {
      const short = Math.max(0, price - (w.money || 0));
      act = h(`button.btn.btn-sm.rv-gs-buy${short ? '' : '.btn-go'}`, { disabled: Boolean(short) || this.busy, onclick: (e) => { e.stopPropagation(); this.fit(sl, p); this.confirm = { slot: sl, part: p }; this.renderPanel(); } }, short ? `${money(price)} · ${money(short)} more` : `Buy · ${money(price)}`);
    }
    // what it does, against what the gun came with (green better, red worse)
    const fac = this.statGun(gun, { [sl]: AT.factoryOf(gun, sl) }); const one = this.statGun(gun, { [sl]: p });
    const chips = [];
    for (const [key, name, val, better] of this.rowsFor(gun)) {
      const a = val(fac); const b = val(one);
      if (!(a > 0 || b > 0) || Math.abs(b - a) < Math.max(1e-6, Math.abs(a) * 0.004)) continue;
      const pct = a ? Math.round(((b - a) / a) * 100) : 0;
      const good = (b > a) === (better === 'up');
      chips.push(h(`span.rv-gs-chip${good ? '.good' : '.bad'}`, key === 'mag' ? `${name} ${b > a ? '+' : ''}${Math.round(b - a)}` : key === 'fuel' ? `${name} ${b > a ? '+' : ''}${(b - a).toFixed(1)} s` : key === 'zoom' ? `${name} ×${b.toFixed(1)}` : `${name} ${pct > 0 ? '+' : ''}${pct}%`));
    }
    const rel = (k, name, up) => { const x = fac[k] || 1; const y = one[k] || 1; if (Math.abs(y - x) > 0.005) { const p = Math.round(((y - x) / x) * 100); chips.push(h(`span.rv-gs-chip${(y > x) === up ? '.good' : '.bad'}`, `${name} ${p > 0 ? '+' : ''}${p}%`)); } };
    rel('flash', 'Flash', false); rel('light', 'Torch beam', true);
    if (one.beam === 'faint') chips.push(h('span.rv-gs-chip.good', 'Only you see the beam'));
    if (one.beam === 'none') chips.push(h('span.rv-gs-chip.bad', 'No laser'));
    if (one.laserTint === 'green' && sl === 'laser') chips.push(h('span.rv-gs-chip.bad', 'Seen from further off'));
    if (sl === 'grip' && p === 'bipod') chips.push(h('span.rv-gs-chip.good', 'Crouched: −35% spread and kick'));
    if (sl === 'finish' && p !== 'factory') chips.push(h('span.rv-gs-chip', 'Looks only'));
    return h(`div.rv-gs-part${fitted ? '.on' : ''}${own ? '.own' : ''}`, { role: 'button', tabindex: '0', title: own ? 'Fit it' : 'Try it on (you can buy it after)', onclick: () => this.fit(sl, p) },
      h('div.rv-gs-part-head', h('span.rv-gs-part-i', def.icon), h('b', AT.partName(gun, sl, p)), p === AT.factoryOf(gun, sl) && h('span.rv-gs-factory', 'came with it'), h('span.rv-gs-part-price', own ? '' : money(price))),
      h('p', def.desc), chips.length > 0 && h('div.rv-gs-chips', ...chips), h('div.rv-gs-part-act', act));
  }

  /** The rows a gun's numbers are shown in (the flamethrower's own: a stream, not shots: engine/attachments.js FLAME_ROWS). */
  rowsFor(gun) { return GUNS[gun] && GUNS[gun].mode === 'flame' ? AT.FLAME_ROWS : AT.STAT_ROWS; }

  /** The gun's numbers: as it's saved → as it is here (bars; green better, red worse). */
  statsEl() {
    const gun = this.gun;
    const a = this.statGun(gun, this.saved(gun)); const b = this.statGun(gun, this.kit());
    if (!this.maxes) { // (the bars' full lengths: the most any gun gets, with room)
      this.maxes = {};
      for (const [key, , val] of AT.STAT_ROWS) this.maxes[key] = Math.max(...AT.GUN_ORDER.filter((id) => GUNS[id].mode !== 'orbital' && GUNS[id].mode !== 'flame').map((id) => val(this.statGun(id, null)) || 0)) * 1.35 || 1;
      for (const [key, , val] of AT.FLAME_ROWS) if (!this.maxes[`fl.${key}`]) this.maxes[`fl.${key}`] = (val(this.statGun('flamer', null)) || 1) * 1.6; // (the flamethrower's bars: against its own numbers)
    }
    const rows = [];
    const fl = this.rowsFor(gun) === AT.FLAME_ROWS;
    for (const [key, name, val, better, text] of this.rowsFor(gun)) {
      const x = val(a); const y = val(b);
      if (!(x > 0) && !(y > 0)) continue;
      if (key === 'zoom' && a.sight === 'none') continue;
      const diff = Math.abs(y - x) > Math.max(1e-6, Math.abs(x) * 0.004);
      const good = (y > x) === (better === 'up');
      const m = this.maxes[fl ? `fl.${key}` : key];
      rows.push(h(`div.rv-gs-stat${diff ? (good ? '.good' : '.bad') : ''}`, h('span.rv-gs-stat-n', name),
        h('span.rv-gs-bar', h('i.was', { style: { width: `${clamp((x / m) * 100, 2, 100)}%` } }), h('i.now', { style: { width: `${clamp((y / m) * 100, 2, 100)}%` } })),
        h('span.rv-gs-stat-v', diff ? `${text(x)} → ${text(y)}` : text(y))));
    }
    return h('div.rv-gs-stats', h('div.rv-gs-stats-h', 'Its numbers', h('span', ' (with your upgrades): saved → here')), ...rows);
  }

  pickSlot(sl) {
    if (!AT.slotsOf(this.gun).includes(sl)) return;
    this.sel = this.sel === sl ? null : sl; this.confirm = null;
    this.renderPanel();
    if (this.sel) this.focusSlot(sl); else this.resetView();
  }

  pickGun(id) {
    if (!AT.FITS[id] || !GUNS[id] || id === this.gun) return;
    this.gun = id; this.sel = null; this.confirm = null;
    if (this.look) this.setLook(false);
    this.renderTop(); this.renderPanel(); this.renderTools();
    if (this.ready) { this.placeGun(true); this.resetView(); }
  }

  // ------------------------------------------------------------ parts on and off
  /** Put a part on (tried on: it's not saved till Save; a buy saves it). */
  fit(sl, p) {
    const kit = this.kit();
    if (kit[sl] === p) { if (this.sel !== sl) this.pickSlot(sl); return; }
    if (this.confirm && !(this.confirm.slot === sl && this.confirm.part === p)) this.confirm = null;
    kit[sl] = p;
    if (this.ready && this.gunObj) {
      const res = setPart(this.gunObj, sl, p, { keep: true, alwaysMap: true });
      if (this.gunObj.skin) applySkin(this.gunObj); // (the new part wears the holiday skin too)
      this.slide(sl, res);
      if (sl === 'finish') this.clack(0.6);
      this.afterParts();
    }
    this.renderPanel(); this.renderTools();
  }

  /** Everything back as it came (not saved till Save). */
  resetKit() {
    const def = AT.defaultKit(this.gun);
    for (const sl of AT.slotsOf(this.gun)) if (this.kit()[sl] !== def[sl]) this.fit(sl, def[sl]);
  }

  async buy(sl, p) {
    if (this.busy) return;
    this.busy = true; this.renderPanel();
    try {
      const r = await net.request('wallet:gunsmith', { gameId: GID, action: 'buy', gun: this.gun, slot: sl, part: p });
      if (!r.ok) { this.say(r.error || "Couldn't buy that.", 'error'); return; }
      this.confirm = null;
      if (r.wallet) store.set({ wallet: r.wallet });
      this.kit()[sl] = p;
      this.say(`${AT.PARTS[sl][p].icon} ${AT.partName(this.gun, sl, p)} bought and fitted${r.when === 'later' ? ': on your gun from your next round' : ''}.`, 'success');
      this.clack(1.2);
    } finally { this.busy = false; this.renderPanel(); this.renderTop(); }
  }

  async save() {
    if (this.busy || this.unowned().length) return;
    this.busy = true; this.renderPanel();
    try {
      const r = await net.request('wallet:gunsmith', { gameId: GID, action: 'save', gun: this.gun, kit: this.kit() });
      if (!r.ok) { this.say(r.error || "Couldn't save that.", 'error'); return; }
      if (r.wallet) store.set({ wallet: r.wallet });
      this.draft[this.gun] = { ...this.saved(this.gun) };
      this.say(`${GUNS[this.gun].icon} Saved${r.when === 'later' ? ': on your gun from your next round' : r.when === 'now' ? ': on your gun now' : ''}.`, 'success');
    } finally { this.busy = false; this.renderPanel(); }
  }

  say(text, type) {
    toast(text, type);
    if (document.fullscreenElement) { const el = h(`div.rv-tree-toast.${type}`, text); this.root.append(el); setTimeout(() => el.remove(), 2600); }
  }

  // ------------------------------------------------------------ 3D
  async start() {
    const T = await import(THREE_URL);
    if (this.closed) return;
    this.T = T;
    const r = new T.WebGLRenderer({ canvas: this.canvas, antialias: false, powerPreference: 'high-performance' });
    this.renderer = r;
    r.outputColorSpace = T.SRGBColorSpace;
    r.toneMapping = T.ACESFilmicToneMapping; r.toneMappingExposure = 1.05; // (the game's tone mapping: filmic, ACES)
    r.shadowMap.enabled = true; r.shadowMap.type = T.PCFSoftShadowMap;
    this.scene = new T.Scene();
    this.scene.background = new T.Color(0x0d0b09);
    this.scene.fog = new T.FogExp2(0x16130f, 0.075);
    this.camera = new T.PerspectiveCamera(42, 1, 0.01, 40);
    this.disposables = [];
    this.keep = (x) => { this.disposables.push(x); return x; };
    this.room();
    this.lights();
    this.environment();
    this.dust();
    this.laserFx();
    this.post();
    this.cam = { yaw: VIEWS.all[0], pitch: VIEWS.all[1], dist: 1.6, tx: GUN_AT[0], ty: GUN_AT[1], tz: GUN_AT[2], fov: 42 };
    this.want = { ...this.cam };
    this.vel = { yaw: 0, pitch: 0 };
    this.lastInput = performance.now();
    this.placeGun(false);
    this.wire();
    this.resize();
    this.ready = true;
    this.loading.remove();
    this.time = 0;
    this.last = performance.now();
    this.frame = this.frame.bind(this);
    this.raf = requestAnimationFrame(this.frame);
    if (localStorage.getItem('bullis.debug') === '1') window.__gs = this;
  }

  /** The workshop round the bench: built once per opening, all of it disposed on close. */
  room() {
    const T = this.T; const S = this.scene; const K = this.keep;
    const std = (o) => K(new T.MeshStandardMaterial(o));
    const add = (geo, m, x, y, z, rx = 0, ry = 0, rz = 0, cast = false, recv = true, parent = S) => {
      const o = new T.Mesh(K(geo), m); o.position.set(x, y, z); o.rotation.set(rx, ry, rz); o.castShadow = cast; o.receiveShadow = recv; parent.add(o); return o;
    };
    const tex = (w, hh, fn, rep, srgb) => K(paint(T, w, hh, fn, rep, srgb));
    // floor, walls, ceiling
    const W = 7.2; const D = 6.4; const H = 3.2;
    add(new T.PlaneGeometry(W, D), std({ map: tex(1024, 1024, concrete, [2, 2]), roughness: 0.82, metalness: 0 }), 0, 0, 0, -PI / 2);
    const brick = std({ map: tex(1024, 1024, bricks, [3, 1.4]), roughness: 0.9 });
    const block = std({ map: tex(512, 512, blocks, [3, 1.5]), roughness: 0.85 });
    add(new T.PlaneGeometry(D, H), brick, -W / 2, H / 2, 0, 0, PI / 2); // (the far wall, with the target)
    add(new T.PlaneGeometry(D, H), block, W / 2, H / 2, 0, 0, -PI / 2); // (the gun rack's)
    add(new T.PlaneGeometry(W, H), block, 0, H / 2, D / 2, 0, PI); // (the pegboard's)
    add(new T.PlaneGeometry(W, H), brick, 0, H / 2, -D / 2); // (the window's)
    add(new T.PlaneGeometry(W, D), std({ color: 0x1b1a18, roughness: 0.95 }), 0, H, 0, PI / 2);
    for (let k = -2; k <= 2; k++) add(new T.BoxGeometry(0.12, 0.2, D), std({ color: 0x2a2826, roughness: 0.8, metalness: 0.3 }), k * 1.5, H - 0.1, 0); // (beams)
    // the workbench: a thick wooden top on a steel frame, a shelf under it, a parts mat, the cradle the gun sits in
    const steel = std({ color: 0x3b4046, roughness: 0.45, metalness: 0.75 });
    const top = std({ map: tex(1024, 512, woodTop, [1, 1]), roughness: 0.62 });
    add(new T.BoxGeometry(2.3, 0.07, 1.05), top, 0, 0.885, 0.05, 0, 0, 0, true, true);
    for (const x of [-1.05, 1.05]) for (const z of [-0.4, 0.5]) add(new T.BoxGeometry(0.06, 0.85, 0.06), steel, x, 0.425, z, 0, 0, 0, true);
    add(new T.BoxGeometry(2.2, 0.04, 0.9), steel, 0, 0.22, 0.05, 0, 0, 0, false);
    for (let k = 0; k < 4; k++) add(new T.BoxGeometry(0.34, 0.24, 0.32), std({ color: [0x7a2a20, 0x2c4f7a, 0x6b6b2a, 0x3b3b3b][k], roughness: 0.6, metalness: 0.4 }), -0.8 + k * 0.5, 0.36, 0.1);
    add(new T.BoxGeometry(1.5, 0.008, 0.62), std({ map: tex(1024, 512, mat, [1, 1]), roughness: 0.92 }), 0, 0.924, 0.0, 0, 0, 0, false, true);
    // the stand the gun rests on: two posts with padded V-blocks (moved to fit each gun: placeGun)
    const pad = std({ color: 0x24201c, roughness: 0.95 });
    this.cradle = [-1, 1].map(() => {
      const g = new T.Group(); S.add(g);
      add(new T.BoxGeometry(0.09, 0.012, 0.09), steel, 0, 0.934, 0, 0, 0, 0, true, true, g);
      const post = add(new T.CylinderGeometry(0.009, 0.009, 1, 10), steel, 0, 0, 0, 0, 0, 0, true, true, g);
      const v = new T.Group(); g.add(v);
      add(new T.BoxGeometry(0.05, 0.014, 0.06), steel, 0, -0.012, 0, 0, 0, 0, true, true, v);
      add(new T.BoxGeometry(0.06, 0.012, 0.05), pad, 0, 0.0, -0.022, -0.6, 0, 0, true, true, v);
      add(new T.BoxGeometry(0.06, 0.012, 0.05), pad, 0, 0.0, 0.022, 0.6, 0, 0, true, true, v);
      return { g, post, v };
    });
    // a vice clamped to the end of the bench
    const vice = std({ color: 0x2d4c6e, roughness: 0.5, metalness: 0.6 });
    add(new T.BoxGeometry(0.22, 0.06, 0.16), vice, 0.95, 0.95, 0.2, 0, 0, 0, true);
    add(new T.BoxGeometry(0.06, 0.12, 0.16), vice, 0.88, 1.03, 0.2, 0, 0, 0, true); add(new T.BoxGeometry(0.06, 0.12, 0.16), vice, 1.02, 1.03, 0.2, 0, 0, 0, true);
    add(new T.BoxGeometry(0.012, 0.05, 0.15), steel, 0.915, 1.06, 0.2, 0, 0, 0, true); add(new T.BoxGeometry(0.012, 0.05, 0.15), steel, 0.985, 1.06, 0.2, 0, 0, 0, true);
    add(new T.CylinderGeometry(0.012, 0.012, 0.3, 12), steel, 1.12, 1.0, 0.2, 0, 0, PI / 2, true);
    add(new T.CylinderGeometry(0.008, 0.008, 0.2, 10), steel, 1.25, 1.0, 0.2, 0, 0, 0, true);
    // a cleaning kit, open; spent brass; a coffee mug
    const case_ = std({ color: 0x5a2e1a, roughness: 0.7 });
    add(new T.BoxGeometry(0.36, 0.04, 0.2), case_, -0.82, 0.94, 0.33, 0, 0.1, 0, true);
    add(new T.BoxGeometry(0.36, 0.2, 0.012), case_, -0.82, 1.03, 0.44, -0.25, 0.1, 0, true);
    add(new T.BoxGeometry(0.34, 0.012, 0.18), std({ color: 0x6e1414, roughness: 0.9 }), -0.82, 0.962, 0.33, 0, 0.1, 0);
    add(new T.CylinderGeometry(0.004, 0.004, 0.3, 8), steel, -0.82, 0.972, 0.3, 0, 0.1, PI / 2, true);
    add(new T.CylinderGeometry(0.018, 0.018, 0.1, 16), std({ color: 0x2b5d2a, roughness: 0.4 }), -0.65, 0.98, 0.18, 0, 0, 0, true);
    add(new T.CylinderGeometry(0.008, 0.012, 0.03, 12), std({ color: 0xd4c33a, roughness: 0.4 }), -0.65, 1.045, 0.18, 0, 0, 0, true);
    for (let k = 0; k < 5; k++) add(new T.BoxGeometry(0.04, 0.004, 0.04), std({ color: 0xe8e4da, roughness: 0.95 }), -0.92 + k * 0.012, 0.962 + k * 0.004, 0.36, 0, k * 0.3, 0);
    const brass = std({ color: 0xc09040, roughness: 0.3, metalness: 0.95 });
    const rs = rnd(77);
    const shells = new T.InstancedMesh(K(new T.CylinderGeometry(0.0055, 0.0055, 0.045, 12)), brass, 16);
    const m4 = new T.Matrix4(); const q = new T.Quaternion(); const e = new T.Euler();
    for (let i = 0; i < 16; i++) {
      e.set(PI / 2, rs() * PI * 2, 0, 'YXZ'); q.setFromEuler(e);
      m4.compose(new T.Vector3(-0.55 + rs() * 1.1, 0.934, -0.28 + rs() * 0.14 + (rs() < 0.5 ? 0 : 0.5)), q, new T.Vector3(1, 1, 1));
      shells.setMatrixAt(i, m4);
    }
    shells.castShadow = true; shells.receiveShadow = true; S.add(shells);
    const mug = std({ color: 0x2f5f86, roughness: 0.35 });
    const cup = new T.LatheGeometry([[0.001, 0], [0.036, 0], [0.04, 0.005], [0.042, 0.1], [0.038, 0.1], [0.036, 0.008], [0.001, 0.008]].map(([x, y]) => new T.Vector2(x, y)), 24);
    add(cup, mug, 0.62, 0.92, 0.38, 0, 0, 0, true);
    add(new T.TorusGeometry(0.025, 0.007, 8, 16, PI), mug, 0.662, 0.97, 0.38, 0, 0, -PI / 2, true);
    add(new T.CircleGeometry(0.036, 20), std({ color: 0x2a1408, roughness: 0.15 }), 0.62, 1.005, 0.38, -PI / 2);
    // the lamp on its arm, clamped to the back of the bench (the key light comes from its bulb)
    add(new T.BoxGeometry(0.08, 0.04, 0.08), steel, 0.55, 0.94, 0.5, 0, 0, 0, true);
    const arm1 = add(new T.CylinderGeometry(0.008, 0.008, 0.55, 10), steel, 0.52, 1.2, 0.38, -0.45, 0, 0.05, true);
    add(new T.SphereGeometry(0.016, 12, 10), steel, 0.5, 1.45, 0.26);
    add(new T.CylinderGeometry(0.008, 0.008, 0.48, 10), steel, 0.42, 1.55, 0.04, 1.15, 0, 0.18, true);
    const shade = new T.LatheGeometry([[0.012, 0], [0.02, 0.02], [0.055, 0.09], [0.06, 0.1]].map(([x, y]) => new T.Vector2(x, y)), 20);
    this.bulbAt = new T.Vector3(0.31, 1.56, -0.22);
    const aim = new T.Vector3(...GUN_AT).sub(this.bulbAt).normalize();
    const sh = add(shade, K(new T.MeshStandardMaterial({ color: 0x8a1f18, roughness: 0.4, metalness: 0.5, side: T.DoubleSide })), 0, 0, 0, 0, 0, 0, true);
    sh.position.copy(this.bulbAt).addScaledVector(aim, -0.06); // (the bulb just inside its opening)
    sh.lookAt(new T.Vector3(...GUN_AT)); sh.rotateX(PI / 2);
    void arm1;
    add(new T.SphereGeometry(0.022, 14, 10), new T.MeshBasicMaterial({ color: new T.Color(6, 4.6, 3) }), this.bulbAt.x, this.bulbAt.y, this.bulbAt.z);
    this.disposables.push(S.children[S.children.length - 1].material);
    // the pegboard and its tools (each hangs over its painted outline)
    const pw = 2.6; const ph = 1.3; const pz = D / 2 - 0.03; const py0 = 1.15;
    add(new T.BoxGeometry(pw, ph, 0.012), std({ map: tex(1024, 512, pegboard, [1, 1]), roughness: 0.8 }), 0, py0 + ph / 2, pz, 0, PI, 0);
    const chrome = std({ color: 0xb8bcc2, roughness: 0.25, metalness: 0.95 });
    const handles = [0xc0261c, 0x1f5fb0, 0xe0a81c, 0x1a1a1a].map((c) => std({ color: c, roughness: 0.5 }));
    TOOLS.forEach(([kind, u, v, s], i) => {
      const x = pw / 2 - u * pw; const y = py0 + ph - v * ph; const L = s * ph; const z = pz - 0.02;
      const g = new T.Group(); g.position.set(x, y, z); S.add(g);
      if (kind === 'wrench') { add(new T.BoxGeometry(L * 0.09, L, 0.008), chrome, 0, -L / 2, 0, 0, 0, 0, true, false, g); add(new T.TorusGeometry(L * 0.09, L * 0.03, 6, 12), chrome, 0, 0, 0, 0, 0, 0, true, false, g); add(new T.TorusGeometry(L * 0.075, L * 0.025, 6, 12, PI * 1.4), chrome, 0, -L, 0, 0, 0, PI * 1.3, true, false, g); } else if (kind === 'driver') { add(new T.CylinderGeometry(L * 0.06, L * 0.07, L * 0.42, 10), handles[i % 4], 0, -L * 0.21, 0, 0, 0, 0, true, false, g); add(new T.CylinderGeometry(L * 0.016, L * 0.016, L * 0.58, 8), chrome, 0, -L * 0.71, 0, 0, 0, 0, true, false, g); } else if (kind === 'hex') { add(new T.BoxGeometry(L * 0.07, L, L * 0.07), chrome, 0, -L / 2, 0, 0, 0, 0, true, false, g); add(new T.BoxGeometry(L * 0.35, L * 0.07, L * 0.07), chrome, -L * 0.17, -L, 0, 0, 0, 0, true, false, g); } else if (kind === 'hammer') { add(new T.BoxGeometry(L * 0.5, L * 0.15, 0.03), steel, 0, -L * 0.08, 0, 0, 0, 0, true, false, g); add(new T.CylinderGeometry(L * 0.04, L * 0.045, L * 0.84, 10), handles[0], 0, -L * 0.58, 0, 0, 0, 0, true, false, g); } else { add(new T.BoxGeometry(L * 0.05, L, 0.012), chrome, -0.012, -L / 2, 0, 0, 0, 0.12, true, false, g); add(new T.BoxGeometry(L * 0.05, L, 0.012), chrome, 0.012, -L / 2, 0.006, 0, 0, -0.12, true, false, g); add(new T.BoxGeometry(L * 0.07, L * 0.5, 0.016), handles[1], -0.02, -L * 0.75, 0.003, 0, 0, 0.12, true, false, g); add(new T.BoxGeometry(L * 0.07, L * 0.5, 0.016), handles[1], 0.02, -L * 0.75, 0.009, 0, 0, -0.12, true, false, g); }
      add(new T.CylinderGeometry(0.003, 0.003, 0.04, 6), chrome, 0, 0.02, 0.01, PI / 2, 0, 0, false, false, g); // (its peg)
    });
    // metal parts drawers beside it
    const cab = std({ color: 0x4f5a63, roughness: 0.5, metalness: 0.55 });
    const handle = std({ color: 0xbfc3c7, roughness: 0.3, metalness: 0.9 });
    const label = std({ color: 0xe6e0cf, roughness: 0.9 });
    add(new T.BoxGeometry(0.9, 1.0, 0.4), cab, 2.3, 0.5, D / 2 - 0.22, 0, 0, 0, true);
    for (let rr = 0; rr < 8; rr++) for (let c = 0; c < 4; c++) {
      const x = 2.3 + 0.33 - c * 0.22; const y = 0.1 + rr * 0.115;
      add(new T.BoxGeometry(0.2, 0.1, 0.012), cab, x, y + 0.05, D / 2 - 0.425, 0, 0, 0, false);
      add(new T.BoxGeometry(0.07, 0.012, 0.016), handle, x, y + 0.03, D / 2 - 0.437);
      add(new T.BoxGeometry(0.08, 0.026, 0.004), label, x, y + 0.068, D / 2 - 0.432);
    }
    // the gun rack on the right-hand wall (the other guns, cheap versions: click one to work on it)
    const rack = std({ color: 0x5a3a20, roughness: 0.7 });
    add(new T.BoxGeometry(0.06, 1.6, 2.6), rack, W / 2 - 0.05, 1.5, 0, 0, 0, 0, true);
    add(new T.BoxGeometry(0.16, 0.05, 2.6), rack, W / 2 - 0.12, 0.85, 0, 0, 0, 0, true);
    add(new T.BoxGeometry(0.16, 0.05, 2.6), rack, W / 2 - 0.12, 2.15, 0, 0, 0, 0, true);
    this.rackAt = { x: W / 2 - 0.14, y: 1.5, z0: -1.05, dz: 0.3 };
    this.rack = [];
    // the high window, its light coming in in shafts through the dust
    const frame = std({ color: 0x2c2e30, roughness: 0.6, metalness: 0.5 });
    const glow = new T.MeshBasicMaterial({ color: new T.Color(2.2, 2.6, 3.2) }); K(glow);
    add(new T.PlaneGeometry(1.8, 0.7), glow, -0.6, 2.55, -D / 2 + 0.02);
    for (let k = 0; k <= 3; k++) add(new T.BoxGeometry(0.04, 0.74, 0.06), frame, -1.5 + k * 0.6, 2.55, -D / 2 + 0.04);
    for (const y of [2.2, 2.55, 2.9]) add(new T.BoxGeometry(1.84, 0.04, 0.06), frame, -0.6, y, -D / 2 + 0.04);
    const shaftM = K(new T.MeshBasicMaterial({ map: tex(64, 256, shaft, [1, 1]), color: new T.Color(0.55, 0.62, 0.75), transparent: true, opacity: 0.16, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide, fog: false }));
    for (let k = 0; k < 3; k++) {
      const s = add(new T.PlaneGeometry(0.5, 3.4), shaftM, -1.2 + k * 0.6, 1.45, -D / 2 + 1.05, -0.62, 0, 0, false, false);
      s.renderOrder = 2;
    }
    // the target on the far wall (the laser's dot lands on it)
    add(new T.BoxGeometry(0.02, 0.9, 0.7), std({ color: 0x9c7d52, roughness: 0.95 }), TARGET_X + 0.02, 1.15, 0, 0, 0, 0, false);
    add(new T.PlaneGeometry(0.56, 0.74), std({ map: tex(512, 680, target, [1, 1]), roughness: 0.95 }), TARGET_X + 0.035, 1.15, 0, 0, PI / 2, 0);
    // the hanging lamp over the bench, a strip light along the ceiling
    add(new T.CylinderGeometry(0.004, 0.004, 1.2, 6), steel, 0, H - 0.6, 0.1);
    const lampShade = new T.LatheGeometry([[0.02, 0.18], [0.05, 0.14], [0.22, 0.0], [0.225, -0.005]].map(([x, y]) => new T.Vector2(x, y)), 28);
    add(lampShade, K(new T.MeshStandardMaterial({ color: 0x33463a, roughness: 0.45, metalness: 0.6, side: T.DoubleSide })), 0, H - 1.38, 0.1, 0, 0, 0, true);
    add(new T.SphereGeometry(0.05, 14, 10), K(new T.MeshBasicMaterial({ color: new T.Color(5, 3.8, 2.4) })), 0, H - 1.33, 0.1);
    add(new T.BoxGeometry(1.4, 0.05, 0.12), steel, -1.6, H - 0.04, 1.4);
    add(new T.CylinderGeometry(0.016, 0.016, 1.3, 10), K(new T.MeshBasicMaterial({ color: new T.Color(3, 3.2, 3.4) })), -1.6, H - 0.08, 1.4, 0, 0, PI / 2);
  }

  /** The lights: made once, never added or taken away (that recompiles every shader). */
  lights() {
    const T = this.T; const S = this.scene; const G = new T.Vector3(...GUN_AT);
    const key = new T.SpotLight(0xffd6a0, 22, 6, 0.62, 0.65, 1.6); // (the bench lamp: warm, soft shadows of the gun on the mat)
    key.position.copy(this.bulbAt); key.target.position.copy(G); key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048); key.shadow.camera.near = 0.1; key.shadow.camera.far = 4; key.shadow.bias = -0.0002; key.shadow.normalBias = 0.012; key.shadow.radius = 4;
    S.add(key, key.target);
    const fill = new T.DirectionalLight(0x9fb6e0, 0.9); // (the window: cool)
    fill.position.set(-1.2, 3.2, -3.2); fill.target.position.copy(G); S.add(fill, fill.target);
    const rim = new T.SpotLight(0xd8e6ff, 30, 6, 0.45, 0.8, 1.4); // (behind it, high: an edge of light along the gun)
    rim.position.set(-0.4, 2.0, 1.4); rim.target.position.copy(G); S.add(rim, rim.target);
    const hang = new T.PointLight(0xffcf8a, 5, 6, 1.6); hang.position.set(0, 1.85, 0.1); S.add(hang);
    S.add(new T.HemisphereLight(0x4a5462, 0x2a2018, 0.55));
    // the laser test: its dot lighting the target a little, and the flashlight on the gun (off till then)
    this.dotLight = new T.PointLight(0xff3020, 0, 0.6, 2); S.add(this.dotLight);
    this.torch = new T.SpotLight(0xfff2dc, 0, 7, 0.32, 0.5, 1.4); S.add(this.torch, this.torch.target);
  }

  /** Something for the metal to reflect: a dim room with a bright window and a warm lamp in it, rendered once. */
  environment() {
    const T = this.T;
    const env = new T.Scene();
    const room = new T.Mesh(new T.BoxGeometry(10, 6, 10), new T.MeshBasicMaterial({ color: 0x1a1816, side: T.BackSide })); env.add(room);
    const win = new T.Mesh(new T.PlaneGeometry(4, 1.6), new T.MeshBasicMaterial({ color: new T.Color(3, 3.4, 4) })); win.position.set(-1, 2.2, -4.9); env.add(win);
    const lamp = new T.Mesh(new T.SphereGeometry(0.4, 12, 8), new T.MeshBasicMaterial({ color: new T.Color(8, 6, 3.6) })); lamp.position.set(1.5, 2.6, -1.5); env.add(lamp);
    const strip = new T.Mesh(new T.BoxGeometry(3, 0.1, 0.3), new T.MeshBasicMaterial({ color: new T.Color(3, 3.2, 3.4) })); strip.position.set(-1.6, 2.9, 1.4); env.add(strip);
    const pm = new T.PMREMGenerator(this.renderer);
    this.envRT = pm.fromScene(env, 0.04);
    pm.dispose();
    env.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); });
    this.scene.environment = this.envRT.texture;
    this.scene.environmentIntensity = 0.55;
  }

  /** Dust in the air: slowly drifting motes, lit up where the laser passes through them. */
  dust() {
    const T = this.T; const r = rnd(99); const N = 2200;
    const pos = new Float32Array(N * 3); const seed = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      const near = i < 1400; // (most along the bench and the beam's way to the target; the rest round the room)
      pos[i * 3] = near ? -3.4 + r() * 4.6 : -3.4 + r() * 6.8;
      pos[i * 3 + 1] = near ? 0.75 + r() * 0.75 : 0.3 + r() * 2.8;
      pos[i * 3 + 2] = near ? -0.6 + r() * 1.2 : -3 + r() * 6;
      seed[i] = r();
    }
    const g = this.keep(new T.BufferGeometry());
    g.setAttribute('position', new T.BufferAttribute(pos, 3)); g.setAttribute('aSeed', new T.BufferAttribute(seed, 1));
    const map = this.keep(paint(T, 64, 64, soft));
    this.dustU = { uTime: { value: 0 }, uMap: { value: map }, uA: { value: new T.Vector3() }, uB: { value: new T.Vector3(1, 0, 0) }, uBeam: { value: 0 }, uBeamColor: { value: new T.Color(1, 0.08, 0.05) }, uPx: { value: 1 } };
    const m = this.keep(new T.ShaderMaterial({
      uniforms: this.dustU, transparent: true, depthWrite: false, blending: T.AdditiveBlending,
      vertexShader: `uniform float uTime; uniform vec3 uA; uniform vec3 uB; uniform float uBeam; uniform float uPx; attribute float aSeed; varying float vGlow; varying float vA;
        void main() {
          vec3 p = position;
          p.x += sin(uTime * 0.09 + aSeed * 37.0) * 0.12; p.y += sin(uTime * 0.06 + aSeed * 61.0) * 0.08 - mod(uTime * 0.004 * (0.4 + aSeed), 0.2); p.z += cos(uTime * 0.08 + aSeed * 23.0) * 0.12;
          vec3 ab = uB - uA; float t = clamp(dot(p - uA, ab) / max(1e-5, dot(ab, ab)), 0.0, 1.0);
          float d = length(p - (uA + ab * t));
          vGlow = uBeam * exp(-d * d / 0.00018) * step(0.001, t);
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          vA = 0.05 + 0.1 * aSeed;
          gl_PointSize = uPx * (2.0 + aSeed * 3.0 + vGlow * 9.0) / max(0.3, -mv.z);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `uniform sampler2D uMap; uniform vec3 uBeamColor; varying float vGlow; varying float vA;
        void main() { float a = texture2D(uMap, gl_PointCoord).a; vec3 c = vec3(1.0, 0.92, 0.78) * vA + uBeamColor * vGlow * 5.0; gl_FragColor = vec4(c * a, a); }`,
    }));
    const pts = new T.Points(g, m); pts.frustumCulled = false; pts.renderOrder = 3;
    this.scene.add(pts);
  }

  /** The laser test's beam (a fine line and a soft glow round it) and its dot. */
  laserFx() {
    const T = this.T;
    const line = this.keep(new T.CylinderGeometry(0.0009, 0.0009, 1, 6, 1, true)); line.translate(0, 0.5, 0);
    const glowG = this.keep(new T.CylinderGeometry(0.004, 0.004, 1, 8, 1, true)); glowG.translate(0, 0.5, 0);
    this.beamM = this.keep(new T.MeshBasicMaterial({ color: new T.Color(4, 0.3, 0.2), transparent: true, opacity: 0.7, blending: T.AdditiveBlending, depthWrite: false, fog: false }));
    this.glowM = this.keep(new T.MeshBasicMaterial({ color: new T.Color(1.5, 0.1, 0.06), transparent: true, opacity: 0.1, blending: T.AdditiveBlending, depthWrite: false, fog: false }));
    this.beam = new T.Group(); this.beam.add(new T.Mesh(line, this.beamM), new T.Mesh(glowG, this.glowM)); this.beam.visible = false; this.scene.add(this.beam);
    this.dotM = this.keep(new T.SpriteMaterial({ map: this.keep(paint(T, 64, 64, soft)), color: new T.Color(6, 0.5, 0.3), transparent: true, blending: T.AdditiveBlending, depthWrite: false, fog: false }));
    this.dot = new T.Sprite(this.dotM); this.dot.visible = false; this.scene.add(this.dot);
  }

  /** A depth of field pass (the room soft, the gun sharp), then the tone mapping. */
  post() {
    const T = this.T;
    this.rt = new T.WebGLRenderTarget(4, 4, { type: T.HalfFloatType, samples: 4, depthTexture: new T.DepthTexture(4, 4) });
    this.postU = { tColor: { value: this.rt.texture }, tDepth: { value: this.rt.depthTexture }, uNear: { value: 0.01 }, uFar: { value: 40 }, uFocus: { value: 1 }, uPx: { value: new T.Vector2(1, 1) }, uBlur: { value: 1 } };
    this.postM = new T.ShaderMaterial({
      uniforms: this.postU, depthTest: false, depthWrite: false,
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: `uniform sampler2D tColor; uniform sampler2D tDepth; uniform float uNear; uniform float uFar; uniform float uFocus; uniform vec2 uPx; uniform float uBlur; varying vec2 vUv;
        float lin(float d) { float z = d * 2.0 - 1.0; return 2.0 * uNear * uFar / (uFar + uNear - z * (uFar - uNear)); }
        float coc(float z) { return clamp((abs(z - uFocus) - 0.35) / max(z, 0.05) * 2.6, 0.0, 1.0) * uBlur; } // (the gun, within ~35 cm of the focus, stays sharp)
        void main() {
          float z = lin(texture2D(tDepth, vUv).r);
          float c = coc(z);
          vec3 sum = texture2D(tColor, vUv).rgb; float wsum = 1.0;
          if (c > 0.02) {
            for (int i = 0; i < 24; i++) {
              float a = float(i) * 2.39996; float r = sqrt(float(i) + 0.5) / sqrt(24.0);
              vec2 o = vec2(cos(a), sin(a)) * r * c * 9.0 * uPx;
              float zs = lin(texture2D(tDepth, vUv + o).r);
              float w = smoothstep(0.0, 0.2, coc(zs) + 0.05) ; // (sharp things in front don't smear into the blur)
              sum += texture2D(tColor, vUv + o).rgb * w; wsum += w;
            }
          }
          gl_FragColor = vec4(sum / wsum, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    this.quad = new T.Mesh(new T.PlaneGeometry(2, 2), this.postM); this.quad.frustumCulled = false;
    this.postScene = new T.Scene(); this.postScene.add(this.quad);
    this.postCam = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  }

  /** The gun on its cradle (again: another gun, or fresh); the rack's guns. */
  placeGun(swap) {
    const T = this.T;
    if (this.gunObj) { this.scene.remove(this.gunObj.group); disposeGun(this.gunObj); this.gunObj = null; }
    const gun = buildGun(T, null, this.gun, { kit: this.kit(), alwaysMap: true, skin: this.skinOn(this.gun) });
    gun.group.rotation.y = PI / 2; // (the muzzle toward the target on the far wall)
    gun.group.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    // its bore at the stand's height, centred along the bench whatever its length; the stand's posts under it
    gun.group.position.set(0, GUN_AT[1], 0);
    gun.group.updateMatrixWorld(true);
    const box = new T.Box3().setFromObject(gun.group);
    const c = box.getCenter(new T.Vector3());
    gun.group.position.x = GUN_AT[0] - c.x;
    this.scene.add(gun.group);
    const len = box.max.x - box.min.x; this.gunLen = len; this.fitView();
    const under = { minigun: 0.045, pistol: 0.004, revolver: 0.016, rpg: 0.024, shotgun: 0.03, flamer: 0.12 }[this.gun] ?? 0.036; // (the flamethrower's bottle hangs under its wand)
    this.cradle.forEach((cr, i) => {
      const x = GUN_AT[0] + (i ? 0.26 : -0.26) * len; const top = GUN_AT[1] - under - 0.008;
      cr.g.position.set(x, 0, 0); cr.post.scale.y = top - 0.94; cr.post.position.y = 0.94 + (top - 0.94) / 2; cr.v.position.y = top;
      cr.g.visible = this.gun !== 'pistol' && this.gun !== 'revolver' || i === 1;
    });
    this.gunObj = gun;
    if (swap) { gun.group.scale.setScalar(0.001); this.anims.push({ t: 0, d: 0.35, run: (k) => gun.group.scale.setScalar(0.4 + 0.6 * (1 - (1 - k) ** 3)) }); this.clack(0.8); }
    this.afterParts();
    this.placeRack();
  }

  placeRack() {
    const T = this.T; const R = this.rackAt;
    for (const g of this.rack) { this.scene.remove(g.group); disposeGun(g); }
    this.rack = [];
    const ids = AT.GUN_ORDER.filter((id) => id !== this.gun && GUNS[id] && !GUNS[id].staffOnly).slice(0, 8);
    ids.forEach((id, i) => {
      const g = buildGun(T, null, id, { kit: this.kit(id), lo: true, skin: this.skinOn(id) });
      // (standing in the rack, muzzle up, its right side to the room)
      g.group.quaternion.setFromRotationMatrix(new T.Matrix4().makeBasis(new T.Vector3(-1, 0, 0), new T.Vector3(0, 0, -1), new T.Vector3(0, -1, 0)));
      g.group.position.set(R.x, R.y, R.z0 + i * R.dz);
      g.group.updateMatrixWorld(true);
      const b = new T.Box3().setFromObject(g.group);
      g.group.position.y += 0.9 - b.min.y; g.group.position.x += R.x - (b.max.x + b.min.x) / 2;
      g.group.userData.rackGun = id;
      g.group.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.userData.rackGun = id; } });
      this.scene.add(g.group); this.rack.push(g);
    });
  }

  /** The parts changed: the laser's beam, the light, the look-through, and the panel's tools. */
  afterParts() {
    if (this.laser && this.gunObj && this.statGun(this.gun, this.kit()).beam === 'none') this.setLaser(false);
    if (this.look) this.aimLook();
  }

  /** Slide what came off away and what went on into place (then the old is thrown away), with a click as it seats. */
  slide(sl, res) {
    const T = this.T; const by = SLIDE_BY[sl] || 0.1;
    const dirFor = (o) => { const d = res.dir.clone(); if (o.name && o.name.startsWith('factory-')) { const a = this.gunObj.anchors[{ optic: 'rail', laser: 'side', mag: 'magwell', muzzle: 'bore', grip: 'under', stock: 'stock' }[sl]]; if (a) d.applyEuler(a.rotation); } return d; };
    for (const o of res.removed) {
      const home = o.userData.home ? o.userData.home.clone() : o.position.clone(); const d = dirFor(o);
      this.anims.push({ t: 0, d: 0.32, run: (k) => { o.position.copy(home).addScaledVector(d, by * k * k); }, done: () => disposeObj(o) });
    }
    for (const o of res.added) {
      const home = o.userData.home ? o.userData.home.clone() : o.position.clone(); const d = dirFor(o);
      if (!o.userData.home && !(o.name && o.name.startsWith('factory-'))) o.userData.home = home;
      o.position.copy(home).addScaledVector(d, by);
      this.anims.push({ t: -0.18, d: 0.36, run: (k) => { const e = 1 - (1 - k) ** 3; o.position.copy(home).addScaledVector(d, by * (1 - e)); }, done: () => { o.position.copy(home); this.clack(1); } });
    }
    if (!res.added.length && res.removed.length) this.anims.push({ t: 0, d: 0.3, run: () => {}, done: () => this.clack(0.7) });
  }

  /** A small metallic click (WebAudio, made here). k: how hard. */
  clack(k = 1) {
    try {
      const A = this.audio || (this.audio = new (window.AudioContext || window.webkitAudioContext)());
      const now = A.currentTime; const len = 0.06;
      const buf = A.createBuffer(1, Math.floor(A.sampleRate * len), A.sampleRate); const d = buf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.exp(-i / (A.sampleRate * 0.008));
      const src = A.createBufferSource(); src.buffer = buf;
      const bp = A.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 2600 + Math.random() * 900; bp.Q.value = 4;
      const gn = A.createGain(); gn.gain.value = 0.25 * k;
      src.connect(bp).connect(gn).connect(A.destination); src.start(now);
      const o = A.createOscillator(); o.frequency.setValueAtTime(190, now + 0.012); o.frequency.exponentialRampToValueAtTime(70, now + 0.08);
      const og = A.createGain(); og.gain.setValueAtTime(0.0001, now); og.gain.exponentialRampToValueAtTime(0.18 * k, now + 0.014); og.gain.exponentialRampToValueAtTime(0.0001, now + 0.1);
      o.connect(og).connect(A.destination); o.start(now); o.stop(now + 0.12);
    } catch { /* (no sound: fine) */ }
  }

  // ------------------------------------------------------------ the camera
  wire() {
    const c = this.canvas; const T = this.T;
    this.ray = new T.Raycaster(); this.ndc = new T.Vector2();
    this.pointers = new Map();
    const touched = () => { this.lastInput = performance.now(); };
    c.addEventListener('contextmenu', (e) => e.preventDefault());
    c.addEventListener('pointerdown', (e) => {
      c.setPointerCapture(e.pointerId); touched();
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, b: e.button });
      this.vel.yaw = 0; this.vel.pitch = 0;
      if (this.look && e.button === 0 && this.pointers.size === 1) this.setLook(false);
    });
    c.addEventListener('pointermove', (e) => {
      const p = this.pointers.get(e.pointerId);
      if (!p) { this.hoverAt(e.clientX, e.clientY); return; }
      touched();
      const dx = e.clientX - p.x; const dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY;
      const tNow = performance.now(); const dtE = Math.max(16, tNow - (p.t || tNow - 16)) / 1000; p.t = tNow;
      if (this.pointers.size === 2) { // pinch: zoom; both moving: pan
        const [a, b] = [...this.pointers.values()];
        const dist = Math.hypot(a.x - b.x, a.y - b.y);
        if (this.pinch) { this.want.dist = clamp(this.want.dist * (this.pinch / dist), 0.22, 1.9); this.pan(dx * 0.5, dy * 0.5); }
        this.pinch = dist;
        return;
      }
      if (p.b === 2 || p.b === 1 || e.shiftKey) this.pan(dx, dy);
      else {
        const k = 0.0062;
        this.want.yaw += dx * k; this.want.pitch = clamp(this.want.pitch + dy * k, -0.4, 1.25); // (swipe left to right: the gun turns with your finger)
        // (how fast it was turning when you let go: it carries on a little, easing out)
        this.vel.yaw = clamp(this.vel.yaw * 0.4 + (dx * k / dtE) * 0.6, -2.2, 2.2); this.vel.pitch = clamp(this.vel.pitch * 0.4 + (dy * k / dtE) * 0.6, -0.8, 0.8);
      }
    });
    const up = (e) => {
      const p = this.pointers.get(e.pointerId);
      if (p && performance.now() - (p.t || 0) > 90) { this.vel.yaw = 0; this.vel.pitch = 0; } // (held still before letting go: no fling)
      this.pointers.delete(e.pointerId); this.pinch = null;
      if (p && Math.hypot(e.clientX - p.sx, e.clientY - p.sy) < 5 && p.b === 0) this.clickAt(e.clientX, e.clientY);
    };
    c.addEventListener('pointerup', up);
    c.addEventListener('pointercancel', (e) => { this.pointers.delete(e.pointerId); this.pinch = null; });
    c.addEventListener('pointerleave', () => { if (!this.pointers.size) this.setHover(null); });
    c.addEventListener('wheel', (e) => { e.preventDefault(); touched(); this.want.dist = clamp(this.want.dist * Math.exp(e.deltaY * 0.0012), 0.22, 1.9); }, { passive: false });
    c.addEventListener('dblclick', () => { touched(); this.resetView(); });
    setTimeout(() => c.focus({ preventScroll: true }), 0);
  }

  /** Move what the camera looks at a little (it stays near the gun). */
  pan(dx, dy) {
    const k = this.want.dist * 0.0016; const y = this.cam.yaw;
    const rx = Math.cos(y); const rz = Math.sin(y); // (the camera's right, flat)
    this.want.tx = clamp(this.want.tx - dx * k * rx, GUN_AT[0] - 0.45, GUN_AT[0] + 0.45);
    this.want.tz = clamp(this.want.tz - dx * k * rz, GUN_AT[2] - 0.3, GUN_AT[2] + 0.3);
    this.want.ty = clamp(this.want.ty + dy * k, GUN_AT[1] - 0.2, GUN_AT[1] + 0.25);
  }

  resetView() {
    if (this.look) { this.setLook(false); return; }
    const v = VIEWS.all; Object.assign(this.want, { yaw: v[0], pitch: v[1], dist: this.fitDist || 1.2, tx: GUN_AT[0], ty: GUN_AT[1] - 0.03, tz: GUN_AT[2], fov: 42 });
    this.vel.yaw = 0; this.vel.pitch = 0;
  }

  /** Look at a slot's part (the camera moves there; an optic from close behind it). */
  focusSlot(sl) {
    if (!this.ready || !this.gunObj) return;
    if (this.look) this.setLook(false);
    const T = this.T; const g = this.gunObj;
    const part = g.parts && g.parts[sl]; const fac = g.slots[sl];
    const obj = part ? part.objs[0] : fac && fac.visible ? fac : g.anchors[{ optic: 'rail', laser: 'side', mag: 'magwell', muzzle: 'bore', grip: 'under', stock: 'stock' }[sl]] || g.group;
    g.group.updateMatrixWorld(true);
    const box = new T.Box3().setFromObject(obj); const at = box.isEmpty() ? obj.getWorldPosition(new T.Vector3()) : box.getCenter(new T.Vector3());
    const v = VIEWS[sl] || VIEWS.all;
    Object.assign(this.want, { yaw: v[0], pitch: v[1], dist: v[2] || this.fitDist || 1.2, tx: at.x, ty: at.y, tz: at.z, fov: 42 });
    this.lastInput = performance.now();
  }

  /** Behind the sights, zoomed in as it is in a round (an optic: its reticle over the view). */
  setLook(on) {
    if (on && !AT.slotsOf(this.gun).includes('optic')) return;
    this.look = on;
    if (on) this.aimLook(); else { this.scope.classList.remove('on'); this.resetView(); }
    this.renderTools();
  }
  aimLook() {
    const T = this.T; const g = this.gunObj; if (!g) return;
    const G = this.statGun(this.gun, this.kit());
    const pt = g.adsPt || g.sightPt || [0, 0.07];
    g.group.updateMatrixWorld(true);
    const eye = new T.Vector3(pt[0], pt[1], 0.36).applyMatrix4(g.group.matrixWorld);
    const ahead = new T.Vector3(pt[0], pt[1], -3).applyMatrix4(g.group.matrixWorld);
    this.lookAt = { eye, ahead, roll: g.canted ? -PI / 4 : 0 };
    this.want.fov = 42 * (1 - (G.zoom || 0) * 0.92);
    const scoped = ['reddot', 'holo', 'prism', 'scope', 'sniper'].includes(G.sight);
    this.scope.dataset.sight = G.sight;
    this.scope.classList.toggle('on', scoped);
    this.lookHide = scoped; // (through an optic you see through it, as in a round: the gun out of the way)
  }

  /** The laser test: the beam from its module through the dust to the target, the dot on it. */
  setLaser(on) {
    if (on && (!AT.slotsOf(this.gun).includes('laser') || this.statGun(this.gun, this.kit()).beam === 'none')) { this.say('No laser on this gun.', 'error'); return; }
    this.laser = on;
    this.renderTools();
  }

  updateLaser() {
    const T = this.T; const g = this.gunObj;
    const on = this.laser && g && g.laserTip;
    this.beam.visible = Boolean(on); this.dot.visible = Boolean(on);
    const G = on ? this.statGun(this.gun, this.kit()) : null;
    this.dustU.uBeam.value = on ? (G.beam === 'faint' ? 0.35 : 1) : 0;
    this.torch.intensity = on ? 18 * (G.light || 1) : 0;
    g.laserMat.color.setRGB(...(on ? (G.laserTint === 'green' ? [0.5, 4, 0.7] : G.beam === 'faint' ? [1.4, 0.15, 0.1] : [4, 0.32, 0.16]) : [0.19, 0, 0]));
    g.lightMat.color.setScalar(on ? 6 : 0.13);
    if (!on) { this.dotLight.intensity = 0; return; }
    g.group.updateMatrixWorld(true);
    const from = g.laserTip.getWorldPosition(this.tmpA || (this.tmpA = new T.Vector3()));
    const q = g.group.getWorldQuaternion(this.tmpQ || (this.tmpQ = new T.Quaternion()));
    const dir = (this.tmpD || (this.tmpD = new T.Vector3())).set(0, 0, -1).applyQuaternion(q);
    const t = (TARGET_X + 0.04 - from.x) / dir.x;
    const to = (this.tmpB || (this.tmpB = new T.Vector3())).copy(from).addScaledVector(dir, t);
    const col = G.laserTint === 'green' ? [0.3, 3.2, 0.45] : [4, 0.3, 0.2];
    const k = G.beam === 'faint' ? 0.3 : G.laserTint === 'green' ? 1.3 : 1;
    this.beamM.color.setRGB(col[0] * k, col[1] * k, col[2] * k); this.glowM.color.setRGB(col[0] * 0.4 * k, col[1] * 0.4 * k, col[2] * 0.4 * k);
    this.dotM.color.setRGB(col[0] * 1.6 * k, col[1] * 1.6 * k, col[2] * 1.6 * k);
    this.dustU.uBeamColor.value.setRGB(col[0] * 0.25, col[1] * 0.25, col[2] * 0.25);
    this.beam.position.copy(from); this.beam.quaternion.setFromUnitVectors(this.UP || (this.UP = new T.Vector3(0, 1, 0)), dir); this.beam.scale.set(1, t, 1);
    this.dot.position.copy(to); this.dot.scale.setScalar(G.beam === 'faint' ? 0.025 : 0.05);
    // (the Candy Cane skin's laser: stripes winding along it, the dot turning red and green: skinfx.js)
    const candy = g.skin === 'candy' && G.beam !== 'faint';
    if (candy && !this.stripes) { this.stripes = stripeTexture(T); (this.disposables ||= []).push(this.stripes); }
    const map = candy ? this.stripes : null;
    if (this.beamM.map !== map) { this.beamM.map = map; this.beamM.needsUpdate = true; }
    if (candy) {
      this.stripes.repeat.set(1, t / 0.5); this.stripes.offset.y = -(this.time * 1.4) % 1;
      const green = Math.floor(this.time * 1.5) % 2;
      this.beamM.color.setRGB(2.8, 2.8, 2.8); this.glowM.color.setRGB(...(green ? [0.1, 1.2, 0.2] : [1.4, 0.1, 0.08]));
      this.dotM.color.setRGB(...(green ? [0.5, 5, 0.7] : [6.4, 0.5, 0.3]));
    }
    this.dotLight.position.copy(to).x += 0.08; this.dotLight.color.setRGB(col[0] / 4, col[1] / 4, col[2] / 4); this.dotLight.intensity = 0.25 * k;
    this.dustU.uA.value.copy(from); this.dustU.uB.value.copy(to);
    const lt = g.lightTip.getWorldPosition(this.tmpL || (this.tmpL = new T.Vector3()));
    this.torch.position.copy(lt); this.torch.target.position.copy(lt).addScaledVector(dir, 4); this.torch.angle = 0.32 * (G.light || 1);
  }

  // ------------------------------------------------------------ hover and click
  pick(x, y) {
    const r = this.canvas.getBoundingClientRect();
    this.ndc.set(((x - r.left) / r.width) * 2 - 1, -((y - r.top) / r.height) * 2 + 1);
    this.ray.setFromCamera(this.ndc, this.camera);
    const objs = [this.gunObj.group, ...this.rack.map((g) => g.group)];
    for (const hit of this.ray.intersectObjects(objs, true)) {
      let vis = true; let slot = null; let rackGun = null;
      for (let o = hit.object; o; o = o.parent) {
        if (o.visible === false) vis = false;
        if (!slot && o.userData && o.userData.slot) slot = o.userData.slot;
        if (!slot && o.name && o.name.startsWith('factory-')) slot = o.name.slice(8);
        if (!slot && this.gunObj.irons.includes(o)) slot = 'optic';
        if (o.userData && o.userData.rackGun) rackGun = o.userData.rackGun;
      }
      if (!vis) continue;
      if (rackGun) return { rackGun, mesh: hit.object };
      return { slot: slot && AT.slotsOf(this.gun).includes(slot) ? slot : 'finish', mesh: hit.object, body: !slot };
    }
    return null;
  }

  hoverAt(x, y) {
    if (!this.ready || !this.gunObj || this.look) return;
    const p = this.pick(x, y);
    this.setHover(p, x, y);
  }

  setHover(p, x = 0, y = 0) {
    const key = p ? (p.rackGun ? `rack:${p.rackGun}` : p.slot) : null;
    if (key !== this.hoverKey) {
      this.hoverKey = key;
      this.outline(p);
      this.canvas.style.cursor = p ? 'pointer' : 'grab';
    }
    if (!p) { this.tag.classList.add('hidden'); return; }
    const kit = this.kit();
    const text = p.rackGun ? `${GUNS[p.rackGun].icon} ${GUNS[p.rackGun].name}: click to work on it` : p.body ? `${GUNS[this.gun].icon} ${GUNS[this.gun].name} · ${AT.SLOT.finish.icon} ${AT.partName(this.gun, 'finish', kit.finish || 'factory')}` : `${AT.SLOT[p.slot].icon} ${AT.slotName(this.gun, p.slot)}: ${AT.partName(this.gun, p.slot, kit[p.slot])}`;
    this.tag.textContent = text;
    const r = this.view.getBoundingClientRect();
    this.tag.style.transform = `translate(${Math.round(x - r.left + 14)}px, ${Math.round(y - r.top + 14)}px)`;
    this.tag.classList.remove('hidden');
  }

  /** A soft glow round the part under the cursor (its meshes again, a touch bigger, glowing, from behind). */
  outline(p) {
    const T = this.T;
    if (this.glowParts) { for (const m of this.glowParts) m.parent && m.parent.remove(m); this.glowParts = null; }
    if (!p) return;
    if (!this.glowMat) {
      this.glowMat = new T.MeshBasicMaterial({ color: new T.Color(1.6, 1.0, 0.35), transparent: true, opacity: 0.55, side: T.BackSide, blending: T.AdditiveBlending, depthWrite: false });
      this.glowMat.onBeforeCompile = (sh) => { sh.vertexShader = sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed += normal * 0.0016;'); };
      this.glowMat.customProgramCacheKey = () => 'gs-outline';
    }
    let root = null;
    if (p.rackGun) root = (this.rack.find((g) => g.group.userData.rackGun === p.rackGun) || {}).group;
    else if (p.body) root = this.gunObj.group;
    else {
      const part = this.gunObj.parts[p.slot];
      root = part ? part.objs : this.gunObj.slots[p.slot] ? [this.gunObj.slots[p.slot]] : null;
      if (p.slot === 'optic' && !part) root = [this.gunObj.slots.optic, ...this.gunObj.irons].filter(Boolean);
    }
    if (!root) return;
    const out = [];
    const meshes = [];
    for (const r of [].concat(root)) r.traverse((m) => { if (m.isMesh && !m.isInstancedMesh && m.material !== this.glowMat && meshes.length < 400) meshes.push(m); });
    for (const m of meshes) {
      let vis = true; for (let o = m; o; o = o.parent) if (o.visible === false) vis = false;
      if (!vis) continue;
      const gm = new T.Mesh(m.geometry, this.glowMat); gm.renderOrder = 5; m.add(gm); out.push(gm);
    }
    this.glowParts = out;
  }

  clickAt(x, y) {
    if (!this.ready || !this.gunObj) return;
    const p = this.pick(x, y);
    if (!p) return;
    if (p.rackGun) { this.pickGun(p.rackGun); return; }
    if (this.sel !== p.slot) this.pickSlot(p.slot); else this.focusSlot(p.slot);
  }

  // ------------------------------------------------------------ every frame
  /** How far back to stand to see the whole gun (its length across the view, with room round it). */
  fitView() {
    if (!this.camera || !this.gunLen) return;
    const vf = (42 * PI) / 180; const hf = 2 * Math.atan(Math.tan(vf / 2) * this.camera.aspect);
    this.fitDist = clamp((this.gunLen * 0.62) / Math.tan(Math.min(vf, hf) / 2), 0.5, 1.85);
    if (!this.sel && !this.look) this.want.dist = this.fitDist;
  }

  resize() {
    if (!this.renderer) return;
    const r = this.view.getBoundingClientRect();
    const w = Math.max(1, Math.round(r.width)); const hh = Math.max(1, Math.round(r.height));
    const pr = Math.min(window.devicePixelRatio || 1, 2);
    this.renderer.setPixelRatio(pr);
    this.renderer.setSize(w, hh, false);
    this.camera.aspect = w / hh; this.camera.updateProjectionMatrix();
    const bw = Math.round(w * pr); const bh = Math.round(hh * pr);
    this.rt.setSize(bw, bh);
    this.postU.uPx.value.set(1 / bw, 1 / bh);
    this.dustU.uPx.value = bh / 900 * 1.3;
    this.fitView();
  }

  frame(now) {
    if (this.closed) return;
    if (document.hidden) { this.raf = 0; return; } // (stops while the tab's hidden: visibilitychange starts it again)
    this.raf = requestAnimationFrame(this.frame);
    const dt = Math.min(0.05, (now - this.last) / 1000); this.last = now; this.time += dt;
    this.update(dt, now);
    const r = this.renderer;
    r.setRenderTarget(this.rt); r.render(this.scene, this.camera);
    r.setRenderTarget(null); r.render(this.postScene, this.postCam);
  }

  update(dt, now) {
    const T = this.T; const c = this.cam; const w = this.want;
    // after letting go it eases on; left alone a few seconds it turns slowly by itself
    if (!this.pointers.size) {
      const decay = Math.exp(-dt * 6);
      if (Math.abs(this.vel.yaw) > 0.001 || Math.abs(this.vel.pitch) > 0.001) { w.yaw += this.vel.yaw * dt; w.pitch = clamp(w.pitch + this.vel.pitch * dt, -0.4, 1.25); this.vel.yaw *= decay; this.vel.pitch *= decay; }
      if (now - this.lastInput > 4500 && !this.look && !this.sel) w.yaw += dt * 0.14 * Math.min(1, (now - this.lastInput - 4500) / 2000);
    }
    const k = 1 - Math.exp(-dt * 7);
    for (const f of ['yaw', 'pitch', 'dist', 'tx', 'ty', 'tz', 'fov']) c[f] += (w[f] - c[f]) * k;
    if (this.look && this.lookAt) {
      // behind the sights: the camera eases onto the eye point, looking down the gun
      const L = this.lookAt;
      this.lookPos = this.lookPos || this.camera.position.clone();
      this.lookPos.lerp(L.eye, 1 - Math.exp(-dt * 6));
      this.camera.position.copy(this.lookPos); this.camera.up.set(0, 1, 0);
      this.camera.lookAt(L.ahead);
      this.camera.rotateZ(L.roll);
      this.postU.uFocus.value = 3.6; this.postU.uBlur.value = 0.6;
    } else {
      this.lookPos = null;
      const cp = Math.cos(c.pitch);
      this.camera.position.set(c.tx + Math.sin(c.yaw) * cp * c.dist, c.ty + Math.sin(c.pitch) * c.dist, c.tz - Math.cos(c.yaw) * cp * c.dist);
      this.camera.position.y = Math.max(0.95, this.camera.position.y); // (never down through the bench)
      this.camera.up.set(0, 1, 0);
      this.camera.lookAt(c.tx, c.ty, c.tz);
      this.postU.uFocus.value = this.camera.position.distanceTo(new T.Vector3(c.tx, c.ty, c.tz)); this.postU.uBlur.value = 1;
    }
    if (Math.abs(this.camera.fov - c.fov) > 0.01) { this.camera.fov = c.fov; this.camera.updateProjectionMatrix(); }
    if (this.gunObj) this.gunObj.group.visible = !(this.look && this.lookHide && this.lookPos && this.lookPos.distanceTo(this.lookAt.eye) < 0.05);
    // part swaps
    for (const a of this.anims) {
      a.t += dt;
      if (a.t < 0) continue;
      const kk = Math.min(1, a.t / a.d);
      a.run(kk);
      if (kk >= 1) { a.finished = true; if (a.done) a.done(); }
    }
    if (this.anims.length) this.anims = this.anims.filter((a) => !a.finished);
    this.dustU.uTime.value = this.time;
    this.updateLaser();
  }

  // ------------------------------------------------------------ closing
  close() {
    if (this.closed) return;
    this.closed = true;
    cancelAnimationFrame(this.raf);
    window.removeEventListener('keydown', this.onKey, true);
    window.removeEventListener('keyup', this.onKey, true);
    window.removeEventListener('resize', this.onResize);
    document.removeEventListener('visibilitychange', this.onVis);
    if (this.offWallet) this.offWallet();
    if (this.renderer) {
      if (this.gunObj) disposeGun(this.gunObj);
      for (const g of this.rack || []) disposeGun(g);
      for (const a of this.anims) if (a.done) a.done();
      this.scene.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material && !o.isPoints) [].concat(o.material).forEach((m) => { m.dispose(); for (const k of ['map', 'normalMap', 'roughnessMap']) if (m[k]) m[k].dispose(); }); });
      for (const x of this.disposables || []) if (x && x.dispose) x.dispose();
      if (this.glowMat) this.glowMat.dispose();
      if (this.envRT) this.envRT.dispose();
      this.rt.dispose(); this.rt.depthTexture.dispose(); this.postM.dispose(); this.quad.geometry.dispose();
      this.scene.environment = null;
      this.renderer.dispose();
      this.renderer.forceContextLoss();
      this.renderer = null;
    }
    if (this.audio) { this.audio.close().catch(() => {}); this.audio = null; }
    if (window.__gs === this) window.__gs = null;
    this.root.remove();
    if (current === this) current = null;
    if (this.opts.onClose) this.opts.onClose();
  }
}
