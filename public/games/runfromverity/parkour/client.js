// Run from Verity — 🧗 Practice: an endless jumping course, over whatever page you're on (the home page, a room's lobby,
// or a round you're out of). The server (server/core/Parkour.js) runs the same moves (../engine/parkour.js) from your
// inputs and decides every paid jump; this browser plays ahead of it (prediction) so 200–400 ms of lag still feels
// instant, and puts you back where the server has you when they differ (a punch, inputs that never arrived).
//
// An overlay, not a page: the room underneath keeps your seat, its countdown, rejoin and helpers. The browser's back
// button closes it (a history entry of its own). The round starting pulls you out after a 3 s warning.
//
//   openPractice({ room, onClose }) → the practice (one at a time); closePractice()
//
// The scenery (the tube and the levels far below) and the jumpscare at the bottom are ./scenery.js and ./scare.js;
// if either fails to load, a plain tube and a plain flash stand in.

import * as THREE from '/vendor/three/three.module.js';
import { net, store } from '/js/core/net.js';
import { sound } from '/js/core/sound.js';
import { toast } from '/js/core/ui.js';
import * as E from '../engine/parkour.js';
import { makeHider } from '../engine/figures.js';
import { ACTIONS, loadKeys, saveKeys, bindKey, keysLabel, defaultKeys } from '../keys.js';

const PK = E.PK;
const PREFS_KEY = 'bullis.runfromverity.prefs';
const CAM_KEY = 'bullis.parkour.third';
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
let cur = null;

export function openPractice(opts = {}, Kind = Practice) {
  if (cur) return cur;
  cur = new Kind(opts);
  return cur;
}
export function closePractice(reason = 'left') { if (cur) cur.close(reason); }

function el(tag, cls, text) { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
function prefs() { try { return { sens: 0.0021, fov: 74, tsens: 0.006, tinvert: false, ...JSON.parse(localStorage.getItem(PREFS_KEY)) }; } catch { return { sens: 0.0021, fov: 74, tsens: 0.006, tinvert: false }; } }
function cssOnce() {
  if (document.getElementById('pk-css')) return;
  const l = document.createElement('link');
  l.id = 'pk-css'; l.rel = 'stylesheet'; l.href = new URL('./parkour.css', import.meta.url).href;
  document.head.appendChild(l);
}

// ------------------------------------------------------------ original textures (drawn here: no outside art)
function canvasTex(draw, size = 64) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  const g = c.getContext('2d');
  draw(g, size);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.NearestFilter; t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
function noise(g, n, a, b, alpha) { for (let i = 0; i < n; i++) { g.fillStyle = `rgba(${Math.random() < 0.5 ? a : b},${alpha})`; g.fillRect((Math.random() * 64) | 0, (Math.random() * 64) | 0, 2, 2); } }
const TEX = {};
function textures() {
  if (TEX.block) return TEX;
  TEX.block = canvasTex((g) => { // (a bevelled tile, speckled)
    g.fillStyle = '#c9cfd6'; g.fillRect(0, 0, 64, 64); noise(g, 260, '255,255,255', '60,70,80', 0.18);
    g.fillStyle = 'rgba(255,255,255,0.35)'; g.fillRect(0, 0, 64, 3); g.fillRect(0, 0, 3, 64);
    g.fillStyle = 'rgba(0,0,0,0.3)'; g.fillRect(0, 61, 64, 3); g.fillRect(61, 0, 3, 64);
  });
  TEX.beam = canvasTex((g) => { // (planks)
    g.fillStyle = '#b07a43'; g.fillRect(0, 0, 64, 64);
    for (let y = 0; y < 64; y += 16) { g.fillStyle = 'rgba(60,30,10,0.55)'; g.fillRect(0, y, 64, 2); for (let k = 0; k < 6; k++) { g.fillStyle = 'rgba(90,50,20,0.25)'; g.fillRect(0, y + 3 + Math.random() * 11, 64, 1); } }
    noise(g, 120, '255,220,170', '70,40,15', 0.2);
  });
  TEX.bounce = canvasTex((g) => { // (springy, with chevrons pointing up the course)
    g.fillStyle = '#4fd65a'; g.fillRect(0, 0, 64, 64);
    g.strokeStyle = '#e8ff7a'; g.lineWidth = 6;
    for (const y of [14, 38]) { g.beginPath(); g.moveTo(8, y + 14); g.lineTo(32, y); g.lineTo(56, y + 14); g.stroke(); }
    g.strokeStyle = 'rgba(0,60,10,0.5)'; g.lineWidth = 3; g.strokeRect(1.5, 1.5, 61, 61);
  });
  TEX.move = canvasTex((g) => { // (steel, hazard edges)
    g.fillStyle = '#7d93b4'; g.fillRect(0, 0, 64, 64); noise(g, 160, '230,240,255', '30,40,60', 0.18);
    for (let x = -64; x < 64; x += 16) { g.fillStyle = '#f2c230'; g.beginPath(); g.moveTo(x, 0); g.lineTo(x + 8, 0); g.lineTo(x + 16, 8); g.lineTo(x + 8, 8); g.fill(); g.beginPath(); g.moveTo(x, 56); g.lineTo(x + 8, 56); g.lineTo(x + 16, 64); g.lineTo(x + 8, 64); g.fill(); }
    g.fillStyle = '#1c1f26'; g.fillRect(0, 8, 64, 1); g.fillRect(0, 55, 64, 1);
  });
  TEX.crumble = canvasTex((g) => { // (dry, cracked)
    g.fillStyle = '#d9b77a'; g.fillRect(0, 0, 64, 64); noise(g, 300, '255,240,200', '110,80,40', 0.25);
    g.strokeStyle = 'rgba(80,50,20,0.8)'; g.lineWidth = 1.5;
    for (let k = 0; k < 5; k++) { g.beginPath(); let x = Math.random() * 64; let y = Math.random() * 64; g.moveTo(x, y); for (let j = 0; j < 4; j++) { x += (Math.random() - 0.5) * 30; y += (Math.random() - 0.5) * 30; g.lineTo(x, y); } g.stroke(); }
  });
  TEX.start = canvasTex((g) => { // (checks)
    for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) { g.fillStyle = (x + y) % 2 ? '#1fa2a8' : '#e9f7f5'; g.fillRect(x * 16, y * 16, 16, 16); }
  });
  TEX.pillar = canvasTex((g) => { // (bricks)
    g.fillStyle = '#8b5a4a'; g.fillRect(0, 0, 64, 64);
    g.fillStyle = 'rgba(230,210,190,0.6)';
    for (let y = 0; y < 64; y += 16) { g.fillRect(0, y, 64, 2); const o = (y / 16) % 2 ? 16 : 0; for (let x = o; x < 64; x += 32) g.fillRect(x, y, 2, 16); }
    noise(g, 160, '255,200,180', '60,30,20', 0.2);
  });
  return TEX;
}
/** A box with its texture tiled once a metre on every face. */
function tiledBox(w, h, d) {
  const geo = new THREE.BoxGeometry(w, h, d);
  const uv = geo.attributes.uv;
  const dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  for (let f = 0; f < 6; f++) for (let k = 0; k < 4; k++) { const i = f * 4 + k; uv.setXY(i, uv.getX(i) * dims[f][0], uv.getY(i) * dims[f][1]); }
  return geo;
}
function textSprite(text, color = '#fff') {
  const c = document.createElement('canvas'); c.width = 256; c.height = 128;
  const g = c.getContext('2d');
  g.font = 'bold 84px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.lineWidth = 10; g.strokeStyle = 'rgba(0,0,0,0.7)'; g.strokeText(text, 128, 66); g.fillStyle = color; g.fillText(text, 128, 66);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthWrite: false }));
  s.scale.set(1.6, 0.8, 1);
  return s;
}

export function courseMats() {
  const T = textures();
  // (lit a little from within, and a pale rim round every box: the course stands out from the busy levels below it)
  const lam = (map, color = 0xffffff) => new THREE.MeshLambertMaterial({ map, color, emissive: 0x5a5a5a, emissiveMap: map });
  return {
    start: lam(T.start), block: lam(T.block), small: lam(T.block, 0xffd9a8), beam: lam(T.beam), ladder: lam(T.pillar),
    bounce: lam(T.bounce), move: lam(T.move), crumble: lam(T.crumble), rung: new THREE.MeshLambertMaterial({ color: 0xd8d8d0 }),
    rim: new THREE.LineBasicMaterial({ color: 0xfff4c0, transparent: true, opacity: 0.8 }),
  };
}

// ------------------------------------------------------------ sounds (tiny, made here; the site's volume and mute)
function blip(freq, dur = 0.08, type = 'square', vol = 0.08, slide = 0) {
  if (sound.muted) return;
  const c = sound.wake();
  if (!c) return;
  const { ac, master } = c; const t = ac.currentTime;
  const o = ac.createOscillator(); const g = ac.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t); if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(40, freq + slide), t + dur);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(master); o.start(t); o.stop(t + dur + 0.02);
}
const SFX = {
  jump: () => blip(330, 0.09, 'triangle', 0.06, 220),
  land: () => blip(120, 0.06, 'sine', 0.08, -40),
  coin: (n) => { blip(880 + Math.min(600, n * 8), 0.07, 'square', 0.05); setTimeout(() => blip(1320 + Math.min(600, n * 8), 0.09, 'square', 0.04), 70); },
  boing: () => blip(200, 0.25, 'sine', 0.1, 500),
  swing: () => blip(600, 0.08, 'sawtooth', 0.03, -400),
  hit: () => { blip(90, 0.15, 'square', 0.12, -40); blip(160, 0.1, 'sawtooth', 0.06, -80); },
  crack: () => blip(260, 0.12, 'sawtooth', 0.04, -180),
};

// ------------------------------------------------------------ the practice
export class Practice {
  constructor(opts = {}) {
    const { room = null, onClose = null } = opts;
    cssOnce();
    this.opts = opts;
    this.ahead = 40; this.behind = 12; this.noRim = false;
    this.room = room; this.onClose = onClose;
    this.binds = loadKeys();
    this.prefs = prefs();
    this.touch = matchMedia('(pointer: coarse)').matches || ('ontouchstart' in window && navigator.maxTouchPoints > 0);
    this.third = localStorage.getItem(CAM_KEY) === '1';
    this.keys = new Set(); this.clickPunch = false;
    this.pitch = -0.15; this.yaw = Math.PI; // (looking along the course: +z)
    this.mode = 'loading'; // loading | play | paused | over | closed
    this.others = new Map();
    this.plats = new Map();
    this.pending = []; this.out = []; this.seq = 0; this.acc = 0;
    this.vis = new THREE.Vector3(); // (the smoothed difference after a correction)
    this.money = 0; this.best = 0; this.score = 0;
    this.offs = [];
    window.bullisPractice = true;
    if (!opts.embed && document.pointerLockElement) document.exitPointerLock();
    // (the back button closes it: its own history entry)
    this.skipPop = false;
    if (!opts.embed) {
      try { history.pushState({ ...(history.state || {}), pk: 1 }, ''); this.pushed = true; } catch { this.pushed = false; }
      window.bullisPopGuard = () => {
        if (this.skipPop) { this.skipPop = false; return true; }
        if (this.mode !== 'closed') { this.pushed = false; this.close('back'); return true; }
        return false;
      };
    }
    this.buildDom();
    this.buildScene();
    this.wire();
    this.join();
    if (localStorage.getItem('bullis.debug') === '1') window.__pk = this;
  }

  // ---------------------------------------------------------- the page
  buildDom() {
    const { embed } = this.opts;
    const r = this.root = el('div', `pk-root${this.touch ? ' pk-touch' : ''}${embed ? ' pk-embed' : ''}`);
    this.canvas = embed ? embed.canvas : el('canvas', 'pk-canvas');
    if (!embed) r.appendChild(this.canvas);
    const hud = el('div', 'pk-hud');
    this.hScore = el('div', 'pk-score', '0');
    this.hSub = el('div', 'pk-sub', '');
    this.hMoney = el('div', 'pk-money', '$0');
    this.hHere = el('div', 'pk-here', '');
    this.hFly = el('div', 'pk-fly', '');
    hud.append(this.hScore, this.hSub, this.hMoney, this.hHere, this.hFly);
    r.appendChild(hud);
    this.cross = el('div', 'pk-cross'); r.appendChild(this.cross);
    this.feed = el('div', 'pk-feed'); r.appendChild(this.feed);
    this.pops = el('div', 'pk-pops'); r.appendChild(this.pops);
    this.pullEl = el('div', 'pk-pull'); r.appendChild(this.pullEl);
    this.card = el('div', 'pk-card-wrap'); r.appendChild(this.card);
    const top = el('div', 'pk-top');
    const back = el('button', 'pk-btn pk-close', this.opts.backLabel || (this.room ? '← Back to the room' : '← Back'));
    back.onclick = () => this.leaveByHand();
    top.appendChild(back);
    r.appendChild(top);
    if (this.touch) this.buildTouch();
    (embed ? embed.host : document.body).appendChild(r);
  }

  grabbed() { return document.pointerLockElement === (this.opts.embed ? this.opts.embed.mouse.el : this.canvas); }
  leaveByHand() {
    if (this.opts.embed && !this.touch) this.opts.embed.mouse.request();
    this.close('left');
  }

  buildTouch() {
    const t = el('div', 'pk-tc');
    this.stickBase = el('div', 'pk-stick'); this.stickKnob = el('div', 'pk-knob'); this.stickBase.appendChild(this.stickKnob);
    const btn = (cls, icon, title) => { const b = el('button', `pk-tb ${cls}`, icon); b.title = title; b.setAttribute('aria-label', title); t.appendChild(b); return b; };
    this.tJump = btn('pk-tjump', '⤒', 'Jump');
    this.tPunch = btn('pk-tpunch', '👊', 'Punch');
    this.tCam = btn('pk-tcam', '🎥', 'First / third person');
    this.tPause = btn('pk-tpause', '⏸', 'Pause');
    this.tFly = btn('pk-tfly', '🕊️', 'Fly on / off (staff)'); this.tFly.style.display = 'none';
    this.tDown = btn('pk-tdown', '⤓', 'Fly down'); this.tDown.style.display = 'none'; // (while flying)
    t.appendChild(this.stickBase);
    this.root.appendChild(t);
    this.tc = { stick: null, look: null, mx: 0, my: 0, sprint: false, jump: false, down: false };
    const hold = (b, on, off) => {
      // (pointer events: a finger, or a mouse on a touch-screen laptop)
      b.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); on(); });
      for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) b.addEventListener(ev, (e) => { e.stopPropagation(); if (off) off(); });
      b.addEventListener('touchstart', (e) => { e.preventDefault(); e.stopPropagation(); }, { passive: false });
    };
    hold(this.tJump, () => { this.tc.jump = true; this.jumpQ = performance.now(); }, () => { this.tc.jump = false; });
    hold(this.tPunch, () => this.doPunch());
    hold(this.tCam, () => this.toggleCam());
    hold(this.tPause, () => this.pause());
    hold(this.tFly, () => this.toggleFly());
    hold(this.tDown, () => { this.tc.down = true; }, () => { this.tc.down = false; });
    const R = 56;
    this.onTouchStart = (e) => {
      if (this.mode !== 'play') return;
      for (const tt of e.changedTouches) {
        if (tt.target.closest && tt.target.closest('button')) continue;
        if (!this.tc.stick && tt.clientX < window.innerWidth * 0.45 && tt.clientY > window.innerHeight * 0.35) {
          this.tc.stick = { id: tt.identifier, x: tt.clientX, y: tt.clientY };
          this.stickBase.style.left = `${tt.clientX}px`; this.stickBase.style.top = `${tt.clientY}px`; this.stickBase.classList.add('on');
        } else if (!this.tc.look) this.tc.look = { id: tt.identifier, x: tt.clientX, y: tt.clientY };
      }
      e.preventDefault();
    };
    this.onTouchMove = (e) => {
      for (const tt of e.changedTouches) {
        const s = this.tc.stick;
        if (s && tt.identifier === s.id) {
          let dx = tt.clientX - s.x; let dy = tt.clientY - s.y; const d = Math.hypot(dx, dy);
          this.tc.sprint = d > R * 1.05;
          if (d > R) { dx *= R / d; dy *= R / d; }
          this.tc.mx = dx / R; this.tc.my = -dy / R;
          this.stickKnob.style.transform = `translate(${dx}px, ${dy}px)`;
          this.stickBase.classList.toggle('sprint', this.tc.sprint);
        }
        const l = this.tc.look;
        if (l && tt.identifier === l.id) {
          const k = this.prefs.tsens || 0.006;
          this.yaw -= (tt.clientX - l.x) * k;
          this.pitch = clamp(this.pitch - (tt.clientY - l.y) * k * (this.prefs.tinvert ? -1 : 1), -1.45, 1.45);
          l.x = tt.clientX; l.y = tt.clientY;
        }
      }
      e.preventDefault();
    };
    this.onTouchEnd = (e) => {
      for (const tt of e.changedTouches) {
        if (this.tc.stick && tt.identifier === this.tc.stick.id) { this.tc.stick = null; this.tc.mx = this.tc.my = 0; this.tc.sprint = false; this.stickKnob.style.transform = ''; this.stickBase.classList.remove('on', 'sprint'); }
        if (this.tc.look && tt.identifier === this.tc.look.id) this.tc.look = null;
      }
    };
    this.canvas.addEventListener('touchstart', this.onTouchStart, { passive: false });
    this.canvas.addEventListener('touchmove', this.onTouchMove, { passive: false });
    this.canvas.addEventListener('touchend', this.onTouchEnd);
    this.canvas.addEventListener('touchcancel', this.onTouchEnd);
  }

  // ---------------------------------------------------------- the 3D
  buildScene() {
    const low = this.touch;
    const R = this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: !low, powerPreference: 'high-performance', preserveDrawingBuffer: localStorage.getItem('bullis.debug') === '1' });
    R.setPixelRatio(Math.min(low ? 1.25 : 1.75, window.devicePixelRatio || 1));
    R.outputColorSpace = THREE.SRGBColorSpace;
    const S = this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(this.prefs.fov || 74, 1, 0.05, 300);
    S.add(this.camera);
    S.add(new THREE.HemisphereLight(0xdfe8ff, 0x3a3040, 1.6));
    const sun = new THREE.DirectionalLight(0xfff2dd, 1.8); sun.position.set(-4, 10, -3); S.add(sun); S.add(sun.target);
    this.sun = sun;
    this.buildProps();
    // the scenery (./scenery.js), or a plain tube if it won't load
    this.scenery = null; this.far = 200;
    this.loadScenery(low);
    this.resize();
  }

  buildProps() {
    const S = this.scene;
    // (what the figures' lit materials want: an even light, no level map)
    const one = new THREE.DataTexture(new Uint8Array([128, 128, 128, 255]), 1, 1); one.needsUpdate = true;
    this.U = { uCellTex: { value: one }, uCellSize: { value: new THREE.Vector2(1, 1) }, uCellColor: { value: new THREE.Vector3(0.5, 0.5, 0.52) }, uCellGain: { value: 1 }, uCellFloor: { value: 0.02 }, uCellCeil: { value: 4 }, uFun: { value: 0 } };
    this.mats = courseMats();
    this.blob = new THREE.Mesh(new THREE.CircleGeometry(0.32, 20), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.35, depthWrite: false }));
    this.blob.rotation.x = -Math.PI / 2; S.add(this.blob);
    // first person: a fist that jabs
    const fist = this.fist = new THREE.Group();
    const skin = new THREE.MeshLambertMaterial({ color: 0xc89a7c }); const sleeve = new THREE.MeshLambertMaterial({ color: 0x3b4a66 });
    const hand = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.08, 0.1), skin); fist.add(hand);
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.075, 0.3), sleeve); arm.position.z = 0.19; fist.add(arm);
    fist.scale.setScalar(0.7); fist.position.set(0.26, -0.25, -0.55); this.camera.add(fist);
    this.fistT = 0;
  }

  loadScenery(low) {
    const S = this.scene;
    const winter = Boolean(store.state.season && store.state.season.id === 'winter');
    import('./scenery.js').then((m) => {
      if (this.mode === 'closed') return;
      this.scenery = m.createScenery(THREE, S, { winter, low });
      this.far = Math.max(this.far, this.scenery.far || 0);
    }).catch((err) => {
      console.warn('[parkour] scenery fallback', err);
      if (this.mode === 'closed') return;
      const tube = new THREE.Mesh(new THREE.CylinderGeometry(28, 28, 400, 32, 1, true), new THREE.MeshBasicMaterial({ color: 0x1b2230, side: THREE.BackSide }));
      tube.rotation.x = Math.PI / 2; tube.position.y = 2; S.add(tube);
      const ground = new THREE.Mesh(new THREE.PlaneGeometry(60, 400), new THREE.MeshBasicMaterial({ color: 0x2c2a22 }));
      ground.rotation.x = -Math.PI / 2; ground.position.y = PK.GROUND; S.add(ground);
      S.fog = new THREE.Fog(0x10141c, 30, 160); S.background = new THREE.Color(0x10141c);
      this.scenery = { update(z) { tube.position.z = z + 150; ground.position.z = z + 150; }, dispose() { tube.geometry.dispose(); ground.geometry.dispose(); }, far: 200 };
    });
  }

  meshFor(p) {
    const g = new THREE.Group();
    const mat = this.mats[p.k] || this.mats.block;
    const box = new THREE.Mesh(tiledBox(p.w, p.h, p.d), mat);
    box.position.y = -p.h / 2;
    g.add(box);
    if (!this.noRim) {
      const rim = new THREE.LineSegments(new THREE.EdgesGeometry(box.geometry), this.mats.rim);
      rim.position.y = -p.h / 2; rim.scale.setScalar(1.003); g.add(rim);
    }
    if (p.ladder) { // (rungs up its near face)
      for (let y = 0.25; y < p.h - 0.1; y += 0.35) {
        const r = new THREE.Mesh(new THREE.BoxGeometry(Math.min(0.9, p.w - 0.2), 0.05, 0.06), this.mats.rung);
        r.position.set(0, -p.h + y, -p.d / 2 - 0.04); g.add(r);
      }
      for (const sx of [-1, 1]) {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(0.06, p.h, 0.06), this.mats.rung);
        rail.position.set(sx * Math.min(0.48, p.w / 2 - 0.08), -p.h / 2, -p.d / 2 - 0.04); g.add(rail);
      }
    }
    if (p.rest || p.i === 0) { const s = textSprite(p.i === 0 ? 'START' : String(p.rest), p.i === 0 ? '#7ff' : '#ffd84a'); s.position.set(0, 3.2, p.d / 2 - 0.3); if (p.i === 0) s.scale.set(1.2, 0.6, 1); g.add(s); }
    g.userData.p = p;
    this.scene.add(g);
    return g;
  }

  syncPlatforms(tp) {
    const course = this.course; const n = this.s ? this.s.n : 0;
    const lo = Math.max(0, n - (this.lookBack ? this.ahead : this.behind)); const hi = n + (this.lookBack ? this.behind : this.ahead); // (flying back, looking back: the course behind)
    for (const [i, g] of this.plats) {
      if (i >= lo && i <= hi) continue;
      g.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.isSprite) { o.material.map.dispose(); o.material.dispose(); } });
      this.scene.remove(g); this.plats.delete(i);
    }
    const b = {};
    for (let i = lo; i <= hi; i++) {
      const p = course.get(i);
      let g = this.plats.get(i);
      if (!g) { g = this.meshFor(p); this.plats.set(i, g); }
      E.boxAt(p, tp, b);
      g.position.set((b.x0 + b.x1) / 2, b.top, p.z);
      if (p.crumble && this.s) {
        const c = this.s.cr[i]; const age = c === undefined ? -1 : this.s.t - c;
        g.visible = !E.crumbled(this.s, i);
        if (age >= 0 && age < PK.CRUMBLE) { g.position.x += Math.sin(age * 70) * 0.03; g.position.y -= age * 0.08; }
      }
    }
    if (n > 30 && this.lastKeep !== Math.floor(n / 20)) { this.lastKeep = Math.floor(n / 20); course.keep([[0, 5], [lo - 5, hi + 60]]); }
  }

  // ---------------------------------------------------------- the server
  async join() {
    const at = this.opts.embed?.x;
    const res = await net.request('pk:join', { ...(this.room ? { room: this.room } : {}), ...(Number.isFinite(at) ? { x: at } : {}) });
    if (this.mode === 'closed') { if (res && res.ok) net.send('pk:leave'); return; }
    if (!res || !res.ok) { toast((res && res.error) || 'Practice isn\'t available right now.', 'warn', 4000); this.close('refused', true); return; }
    this.hello = res;
    this.canFly = Boolean(res.fly);
    if (this.tFly) this.tFly.style.display = this.canFly ? '' : 'none';
    this.course = new E.Course(res.seed);
    this.epoch = res.epoch;
    this.best = res.best || 0;
    this.newRun(res.run, res.st, res.now);
    this.setPlayers(res.players);
    this.mode = 'paused';
    this.showCard('start'); // (the how-to first, on a phone too: ▶ Play starts it)
    this.raf = requestAnimationFrame((t) => this.frame(t));
  }

  newRun(run, st, now) {
    this.run = run; this.off = now - Date.now();
    this.s = { ...st, cr: { ...(st.cr || {}) } };
    this.seq = 0; this.ackSeq = -1; this.pending = []; this.out = []; this.acc = 0; this.vis.set(0, 0, 0);
    this.tp = this.serverTp(); this.dead = false; this.ended = null; this.scared = null; clearTimeout(this.giveUp);
    this.money = 0; this.score = 0; this.wasG = this.s.g;
    this.flying = false; this.flew = false; this.s.fly = 0; // (Play again: a normal run)
    if (this.tDown) this.tDown.style.display = 'none';
    this.yaw = Math.PI; this.pitch = -0.15;
    this.updateHud();
  }
  serverNow() { return Date.now() + (this.off || 0); }
  serverTp() { return (this.serverNow() - this.epoch) / 1000; }

  wire() {
    const on = (ev, fn) => this.offs.push(net.on(ev, fn));
    on('pk:ack', (a) => this.onAck(a));
    on('pk:tick', (t) => this.onTick(t));
    on('pk:players', ({ list }) => this.setPlayers(list));
    on('pk:pay', (p) => this.onPay(p));
    on('pk:swing', ({ id }) => { const o = this.others.get(id); if (o) { o.fig.punch(); } });
    on('pk:nofly', () => { this.canFly = false; this.flying = false; if (this.tFly) this.tFly.style.display = 'none'; if (this.tDown) this.tDown.style.display = 'none'; this.updateHud(); });
    on('pk:hit', ({ id }) => { if (!this.hello) return; if (id === this.me()) { SFX.hit(); this.shake = 0.35; } else { const o = this.others.get(id); if (o) o.hitT = 0.3; } });
    on('pk:msg', ({ text }) => this.say(text, 'knock'));
    on('pk:ended', (sum) => this.onEnded(sum));
    on('pk:pull', ({ ms }) => this.onPull(ms));
    on('pk:kicked', ({ reason, text }) => { if (text) toast(text, reason === 'closed' ? 'warn' : 'info', 4000); this.close(reason, true); });
    on('disconnect', () => { toast('Connection lost: practice closed.', 'warn'); this.close('disconnect', true); });
    // keys and mouse
    this.onKeyDown = (e) => {
      if (this.mode === 'closed' || this.binding) return;
      const tag = e.target && e.target.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      const act = this.actionOf(e.code);
      if (this.mode === 'play' && e.code === 'Escape' && this.free) { this.pause(); return; }
      if (this.mode === 'play') {
        this.keys.add(e.code);
        if (act === 'jump' && !e.repeat) this.jumpQ = performance.now(); // (a tap shorter than a frame still jumps: kept a moment)
        if (act === 'punch' && !e.repeat) this.doPunch();
        if (act === 'camera' && !e.repeat) this.toggleCam();
        if (act === 'fly' && !e.repeat) this.toggleFly();
        if (act || e.code === 'Space') e.preventDefault();
      } else if (this.mode === 'over' && this.scoreUp && (e.code === 'Enter' || act === 'jump') && !e.repeat) { e.preventDefault(); this.again(); } // (only once the score's up: not a jump still held through the scare)
      e.stopPropagation();
    };
    this.onKeyUp = (e) => { this.keys.delete(e.code); };
    this.onMouseMove = (e) => {
      if (this.mode !== 'play' || (!this.grabbed() && !(this.free && e.buttons))) return;
      const k = this.prefs.sens || 0.0021;
      this.yaw -= e.movementX * k; this.pitch = clamp(this.pitch - e.movementY * k, -1.45, 1.45);
    };
    this.onMouseDown = (e) => {
      if (this.mode !== 'play' || (!this.grabbed() && !(this.free && e.target === this.canvas))) return;
      if (e.button === 0 && this.free) this.press = { x: e.clientX, y: e.clientY }; // (dragging to look: a punch only if it was a click, on the way up)
      else if (e.button === 0) this.doPunch(); else this.onKeyDown({ code: `Mouse${e.button}`, target: null, repeat: false, preventDefault() {}, stopPropagation() {} });
    };
    this.onMouseUp = (e) => {
      if (e.button !== 0) { this.keys.delete(`Mouse${e.button}`); return; }
      const pr = this.press; this.press = null;
      if (pr && this.free && Math.hypot(e.clientX - pr.x, e.clientY - pr.y) < 8) this.doPunch();
    };
    this.onLock = () => {
      if (this.mode === 'closed') return;
      if (this.grabbed()) { this.free = false; if (this.mode === 'paused') { this.mode = 'play'; this.showCard(null); this.tp = this.serverTp(); } } else { this.unlockedAt = performance.now(); if (this.mode === 'play' && !this.touch) { if (this.opts.embed) this.free = true; else this.pause(); } }
    };
    this.onVis = () => { if (document.hidden && this.mode === 'play' && !this.opts.embed) this.pause(); };
    this.onBlur = () => { this.keys.clear(); if (this.mode === 'play' && !this.touch && !this.opts.embed) this.pause(); }; // (another window took the keys: no key-ups come, so nothing stays held)
    this.onResize = () => this.resize();
    this.onCanvasClick = () => { if (this.mode === 'paused' && !this.touch) this.lock(); };
    this.onCanvasMenu = (e) => e.preventDefault();
    this.canvas.addEventListener('click', this.onCanvasClick);
    this.canvas.addEventListener('contextmenu', this.onCanvasMenu);
    window.addEventListener('keydown', this.onKeyDown, true);
    window.addEventListener('keyup', this.onKeyUp, true);
    document.addEventListener('mousemove', this.onMouseMove);
    document.addEventListener('mousedown', this.onMouseDown);
    document.addEventListener('mouseup', this.onMouseUp);
    document.addEventListener('pointerlockchange', this.onLock);
    this.onLockErr = () => this.lockRefused();
    document.addEventListener('pointerlockerror', this.onLockErr);
    document.addEventListener('visibilitychange', this.onVis);
    window.addEventListener('blur', this.onBlur);
    window.addEventListener('resize', this.onResize);
    if (window.visualViewport) { window.visualViewport.addEventListener('resize', this.onResize); window.visualViewport.addEventListener('scroll', this.onResize); }
  }

  me() { return this.hello ? this.hello.me : null; }
  actionOf(code) { for (const [id, codes] of Object.entries(this.binds.parkour || {})) if (codes.includes(code)) return id; return null; }
  held(id) { return (this.binds.parkour[id] || []).some((c) => this.keys.has(c)); }
  lock() {
    // (a browser that won't lock the mouse: play anyway, dragging to look, Esc to pause)
    const target = this.opts.embed ? this.opts.embed.mouse.el : this.canvas;
    try { const p = target.requestPointerLock(); if (p && p.catch) p.catch(() => this.lockRefused()); } catch { this.lockRefused(); }
  }
  /** The browser said no. Just after Esc it always does for a moment (Chrome: about a second): stay paused, try again on
   *  the next click. Otherwise it won't lock at all here: play anyway, dragging to look. */
  lockRefused() {
    if (this.mode !== 'paused' || this.touch || this.grabbed()) return;
    if (performance.now() - (this.unlockedAt || -1e9) < 1600) { this.say('One more click to play (the browser needs a moment after Esc).'); return; }
    this.free = true; this.mode = 'play'; this.showCard(null); this.tp = this.serverTp();
  }
  pause() {
    if (this.mode !== 'play') return;
    this.mode = 'paused'; this.keys.clear();
    if (this.tc) { this.tc.jump = false; }
    this.flush();
    if (this.grabbed()) document.exitPointerLock();
    this.showCard('pause');
  }
  resume() {
    if (this.mode !== 'paused') return;
    if (this.touch || this.opts.embed) {
      this.mode = 'play'; this.tp = this.serverTp(); this.showCard(null);
      if (!this.touch) { this.free = !this.grabbed(); this.lock(); }
    } else this.lock();
  }
  toggleFly() {
    if (!this.canFly || this.mode !== 'play' || this.dead) return;
    this.flush();
    this.flying = !this.flying;
    if (this.flying) this.flew = true;
    if (this.tDown) this.tDown.style.display = this.flying ? '' : 'none';
    net.request('pk:fly', { on: this.flying }).then((res) => {
      if (res && res.ok) return;
      if (!res || !res.refused) return; // (no answer in time: the server still decides each frame, and says pk:nofly)
      this.flying = false; this.canFly = false;
      if (this.tFly) this.tFly.style.display = 'none';
      if (res && res.error) this.say(res.error);
      this.updateHud();
    });
    SFX.boing();
    this.updateHud();
  }
  toggleCam() { this.third = !this.third; try { localStorage.setItem(CAM_KEY, this.third ? '1' : '0'); } catch { /* ignore */ } }
  doPunch() {
    if (this.mode !== 'play' || this.punchAt && performance.now() - this.punchAt < PK.PUNCH_CD * 1000) return;
    this.punchAt = performance.now();
    this.fistT = 0.25; if (this.myFig) this.myFig.punch();
    SFX.swing();
    net.send('pk:punch');
  }

  // ---------------------------------------------------------- moves (60 a second, sent 6 at a time)
  input() {
    let mx = 0; let my = 0; let jump = false; let sprint = false;
    if (this.held('forward')) my += 1; if (this.held('back')) my -= 1;
    if (this.held('right')) mx += 1; if (this.held('left')) mx -= 1;
    jump = this.held('jump') || performance.now() - (this.jumpQ || 0) < 150; sprint = this.held('sprint');
    if (this.tc) { if (this.tc.stick) { mx = this.tc.mx; my = this.tc.my; sprint = sprint || this.tc.sprint; } jump = jump || this.tc.jump; }
    if (!this.flying) return [Math.round(mx * 100) / 100, Math.round(my * 100) / 100, Math.round(this.yaw * 10000) / 10000, (jump ? 1 : 0) | (sprint ? 2 : 0)];
    const down = this.held('down') || Boolean(this.tc && this.tc.down);
    return [Math.round(mx * 100) / 100, Math.round(my * 100) / 100, Math.round(this.yaw * 10000) / 10000, (this.held('jump') || (this.tc && this.tc.jump) ? 1 : 0) | (sprint ? 2 : 0) | 4 | (down ? 8 : 0), Math.round(this.pitch * 10000) / 10000];
  }

  stepOnce() {
    const f = this.input();
    const tp = this.tp;
    const s = this.s;
    const wasG = s.g; const vy = s.vy;
    const ev = E.step(s, f, this.course, tp);
    this.pending.push({ seq: this.seq, f, tp });
    this.out.push(f);
    if (this.out.length === 1) this.outAt = { seq: this.seq, tp };
    this.seq++; this.tp += PK.DT;
    if (wasG >= 0 && s.g < 0 && s.vy > 0 && !s.lad && vy <= 0) { SFX.jump(); this.jumpQ = 0; }
    if (ev >= 0) { const p = this.course.get(ev); if (p.bounce) SFX.boing(); else SFX.land(); if (p.crumble) SFX.crack(); }
    if (this.out.length >= 6) this.flush();
    if (s.y <= PK.GROUND && !this.dead) { s.y = PK.GROUND; this.fall(); }
  }
  flush() {
    if (!this.out.length || this.run == null) return;
    net.send('pk:in', { r: this.run, s: this.outAt.seq, tp: this.outAt.tp, f: this.out });
    this.out = [];
  }

  onAck({ r, s: seq, st }) {
    if (r !== this.run || this.dead || seq < this.ackSeq) return; // (an older answer than one already used: nothing new)
    this.ackSeq = seq;
    this.pending = this.pending.filter((p) => p.seq > seq);
    const x = { ...st, cr: { ...(st.cr || {}) } };
    for (const p of this.pending) E.step(x, p.f, this.course, p.tp);
    const s = this.s;
    const dx = s.x - x.x; const dy = s.y - x.y; const dz = s.z - x.z;
    if (Math.abs(dx) + Math.abs(dy) + Math.abs(dz) + Math.abs(s.vx - x.vx) + Math.abs(s.vy - x.vy) + Math.abs(s.vz - x.vz) > 1e-3 || s.g !== x.g || (s.fly | 0) !== (x.fly | 0)) {
      this.vis.x += dx; this.vis.y += dy; this.vis.z += dz; // (seen moving there smoothly, not jumping)
      if (this.vis.length() > 4) this.vis.set(0, 0, 0);
      x.yaw = s.yaw;
      this.s = x;
      this.corrections = (this.corrections || 0) + 1;
    }
  }

  onPay(p) {
    if (p.knock) { this.money = p.run || this.money; this.pop(p.amt ? `+$${p.amt} 👊` : '👊 knock-off', 'knock'); if (p.cap) this.say(this.capText(p.cap)); this.updateHud(); return; }
    this.score = Math.max(this.score, p.n); this.money = p.run;
    if (p.amt > 0) { this.pop(`+$${p.amt}`); SFX.coin(p.n); }
    if (p.cap && p.cap !== 'flight' && !this.capSaid) { this.capSaid = p.cap; this.say(this.capText(p.cap)); } // (flight: the HUD line says it)
    this.rate = p.rate;
    this.updateHud();
  }
  capText(c) {
    return ({ runJumps: 'That\'s the most paid jumps for one run: keep going for your score!', dayJumps: 'That\'s today\'s paid jumps: jumps still count for your score.', runMoney: 'That\'s the most money for one run.', dayMoney: 'That\'s today\'s practice money: jumps still count for your score.', knockDay: 'That\'s today\'s paid knock-offs.' })[c] || 'A limit was reached.';
  }

  onTick({ t, r }) {
    if (!this.hello) return; // (before pk:join's answer we don't know which one's you)
    const me = this.me(); const seen = new Set();
    for (const [id, x, y, z, yaw, fl] of r) {
      if (id === me) continue;
      seen.add(id);
      const o = this.others.get(id);
      if (!o) continue;
      o.snaps.push({ t, x, y, z, yaw, fl });
      if (o.snaps.length > 30) o.snaps.shift();
      o.on = true;
    }
    for (const [id, o] of this.others) if (!seen.has(id)) o.on = false;
  }

  setPlayers(list) {
    if (!this.hello) return; // (pk:players comes just before pk:join's answer: that answer's list is used instead)
    const me = this.me();
    const ids = new Set(list.map((p) => p.id));
    for (const [id, o] of this.others) if (!ids.has(id) || id === me) { this.scene.remove(o.fig.root); o.fig.dispose(); this.others.delete(id); }
    for (const p of list) {
      if (p.id === me) {
        if (!this.myFig) { this.myFig = makeHider(THREE, this.U, { name: p.name, color: p.color, hat: p.hat, unarmed: true }); this.myFig.tag.visible = false; this.scene.add(this.myFig.root); }
        this.myFig.setHat(p.hat); // (put on or taken off while practising)
        continue;
      }
      if (this.others.has(p.id)) { this.others.get(p.id).fig.setHat(p.hat); continue; }
      const fig = makeHider(THREE, this.U, { name: p.name, color: p.color, hat: p.hat, unarmed: true });
      fig.tint(1);
      this.scene.add(fig.root);
      this.others.set(p.id, { fig, snaps: [], name: p.name, on: p.on, px: 0, pz: 0 });
    }
    this.here = list.length;
    this.updateHud();
  }

  onPull(ms) {
    clearInterval(this.pullTimer);
    if (ms == null) { this.pullEl.classList.remove('on'); return; }
    const end = Date.now() + ms;
    const show = () => { const s = Math.max(0, Math.ceil((end - Date.now()) / 1000)); this.pullEl.textContent = `⏱️ The round's starting! Back to the room in ${s}…`; };
    show(); this.pullEl.classList.add('on');
    this.pullTimer = setInterval(show, 200);
  }

  // ---------------------------------------------------------- falling, the scare, the score
  fall() {
    this.dead = true;
    this.flush();
    this.keys.clear();
    if (document.pointerLockElement === this.canvas) document.exitPointerLock();
    this.mode = 'over';
    this.scared = import('./scare.js').then((m) => this.playScare(m))
      .catch(() => new Promise((res) => { const f = el('div', 'pk-flash'); this.root.appendChild(f); setTimeout(() => { f.remove(); res(); }, 1200); }));
    // (the server replays the same inputs and sees the same fall; if it doesn't, the run's given up)
    this.giveUp = setTimeout(() => { if (!this.ended) net.send('pk:end'); }, 2500);
  }

  /** The scare (./scare.js), through the site's own sound (core/sound.js: its volume, and the 🔊 mute, even mid-scream). */
  playScare(m) {
    const muted = sound.muted;
    return m.playScare({ container: this.root, volume: muted ? 0 : 1, touch: this.touch, out: muted ? null : sound.wake(), muted: () => sound.muted });
  }

  async onEnded(sum) {
    clearTimeout(this.giveUp);
    this.ended = sum;
    this.best = Math.max(this.best, sum.best || 0);
    if (sum.reason === 'round' || sum.reason === 'closed') { if (sum.reason === 'round') toast('The round is starting!', 'info'); this.close(sum.reason, true); return; }
    if (!this.dead) { this.dead = true; this.mode = 'over'; if (document.pointerLockElement === this.canvas) document.exitPointerLock(); if (sum.reason === 'fell') { this.scared = import('./scare.js').then((m) => this.playScare(m)).catch(() => {}); } }
    if (this.scared) await this.scared;
    if (this.mode === 'closed') return;
    this.mode = 'over';
    this.showCard('score', sum);
  }

  async again() {
    if (this.againing || this.mode !== 'over') return;
    this.againing = true;
    if (this.opts.embed && !this.touch) this.lock();
    const res = await net.request('pk:again', {});
    this.againing = false;
    if (this.mode === 'closed') return;
    if (!res || !res.ok) { if (this.opts.embed) this.opts.embed.mouse.release(); toast((res && res.error) || 'Couldn\'t start again.', 'warn'); return; }
    this.capSaid = null;
    this.newRun(res.run, res.st, res.now);
    if (this.touch) { this.mode = 'play'; this.showCard(null); } else { this.mode = 'paused'; this.showCard('start'); this.lock(); }
  }

  // ---------------------------------------------------------- cards (start, pause, keys, score)
  showCard(kind, data) {
    const c = this.card; c.innerHTML = ''; c.classList.toggle('on', Boolean(kind));
    this.scoreUp = kind === 'score';
    this.cross.style.display = kind ? 'none' : '';
    if (!kind) return;
    const card = el('div', 'pk-card'); c.appendChild(card);
    const btn = (label, cls, fn) => { const b = el('button', `pk-btn ${cls || ''}`, label); b.onclick = fn; return b; };
    const backLabel = this.opts.cardBack || (this.room ? '🚪 Back to lobby' : '🏠 Back to home');
    if (kind === 'start' || kind === 'pause') {
      card.appendChild(el('h2', null, kind === 'start' ? '🧗 Parkour practice' : '⏸ Paused'));
      const b = this.binds.parkour;
      card.appendChild(el('p', 'pk-how', this.touch
        ? 'Left thumb: move (push past the ring to sprint). Drag to look. ⤒ jumps, 👊 punches, 🎥 switches the camera.'
        : `${keysLabel(b.forward)} ${keysLabel(b.left)} ${keysLabel(b.back)} ${keysLabel(b.right)} to move · ${keysLabel(b.jump)} jump · hold ${keysLabel(b.sprint)} to sprint (it never runs out) · ${keysLabel(b.punch)} or click to punch · ${keysLabel(b.camera)} camera.`));
      card.appendChild(el('p', 'pk-how', `Every new platform pays: $1 a jump, $1 more every 10 jumps. Hit the ground and it's over. Punch other players off for $${(this.hello && this.hello.limits && this.hello.limits.knockPay) || 10}!`));
      if (this.canFly) card.appendChild(el('p', 'pk-how pk-flyhow', this.touch
        ? '🛡️ Staff: 🕊️ flies (look to steer, ⤒ up, ⤓ down, push past the ring to go faster). A run that flies earns nothing and sets no records.'
        : `🛡️ Staff: ${keysLabel(b.fly)} flies (look to steer, ${keysLabel(b.jump)} up, ${keysLabel(b.down)} down, ${keysLabel(b.sprint)} faster, ${keysLabel(b.fly)} again to land). A run that flies earns nothing and sets no records.`));
      const row = el('div', 'pk-row');
      row.append(btn(kind === 'start' ? (this.touch ? '▶ Play' : '▶ Click to play') : '▶ Resume', 'pk-go', () => this.resume()));
      if (!this.touch) row.append(btn('⌨️ Keys', '', () => this.showCard('keys')));
      row.append(btn(backLabel, '', () => this.leaveByHand()));
      card.appendChild(row);
    } else if (kind === 'keys') {
      card.appendChild(el('h2', null, '⌨️ Practice keys'));
      const list = el('div', 'pk-binds');
      for (const [id, label] of ACTIONS.parkour) {
        if ((id === 'fly' || id === 'down') && !this.canFly) continue;
        const r = el('div', 'pk-bind'); r.appendChild(el('span', null, label));
        const k = btn(keysLabel(this.binds.parkour[id]), 'pk-key', () => this.capture(id, k));
        r.appendChild(k); list.appendChild(r);
      }
      card.appendChild(list);
      card.appendChild(el('p', 'pk-how', 'Click a key, then press the new one (Esc keeps it). A left click always punches. Kept in this browser.'));
      const row = el('div', 'pk-row');
      row.append(btn('↺ Defaults', '', () => { this.binds.parkour = defaultKeys().parkour; saveKeys(this.binds); this.showCard('keys'); }), btn('← Back', 'pk-go', () => this.showCard('pause')));
      card.appendChild(row);
    } else if (kind === 'score') {
      const s = data;
      card.appendChild(el('h2', null, s.reason === 'idle' ? '💤 Run over (no moves for a while)' : s.by ? `👊 ${s.by} knocked you off!` : '💥 You fell!'));
      const stats = el('div', 'pk-stats');
      const stat = (big, small) => { const d = el('div', 'pk-stat'); d.append(el('b', null, big), el('span', null, small)); stats.appendChild(d); };
      stat(String(s.score), 'this run'); stat(String(s.best), s.newBest && !s.flew ? '🏆 new best!' : 'your best'); stat(`$${s.money}`, 'earned');
      card.appendChild(stats);
      if (s.flew) card.appendChild(el('p', 'pk-how pk-flyhow', '🕊️ Flight used: this run doesn\'t count (no money after it, no best, no leaderboard).'));
      if (s.board && s.board.updateRequired) card.appendChild(el('p', 'pk-how', '🔒 Update required: no pay or records on this server till it\'s updated.'));
      if (s.board && s.board.top.length) {
        card.appendChild(el('div', 'pk-k', '🏅 This server\'s best'));
        const ol = el('ol', 'pk-board');
        for (const b of s.board.top) { const li = el('li', b.me ? 'me' : null); li.append(el('span', null, `${b.rank}. ${b.name}`), el('b', null, String(b.score))); ol.appendChild(li); }
        if (s.board.me) { const li = el('li', 'me'); li.append(el('span', null, `${s.board.me.rank}. ${s.board.me.name}`), el('b', null, String(s.board.me.score))); ol.appendChild(li); }
        card.appendChild(ol);
      }
      const row = el('div', 'pk-row');
      row.append(btn('🔁 Play again', 'pk-go', () => this.again()), btn(backLabel, '', () => this.leaveByHand()));
      card.appendChild(row);
    }
  }

  capture(id, b) {
    b.textContent = 'Press a key…';
    this.binding = true;
    const done = (code) => {
      window.removeEventListener('keydown', onKey, true); window.removeEventListener('mousedown', onBtn, true);
      setTimeout(() => { this.binding = false; }, 0);
      if (code && code !== 'Escape') { bindKey(this.binds, 'parkour', id, code); saveKeys(this.binds); }
      this.showCard('keys');
    };
    const onKey = (e) => { e.preventDefault(); e.stopPropagation(); done(e.code); };
    const onBtn = (e) => { if (e.button !== 0) { e.preventDefault(); done(`Mouse${e.button}`); } };
    window.addEventListener('keydown', onKey, true); window.addEventListener('mousedown', onBtn, true);
  }

  // ---------------------------------------------------------- the screen
  updateHud() {
    this.hScore.textContent = String(this.score);
    this.hSub.textContent = `best ${Math.max(this.best, this.score)} · next jump $${E.payFor(this.score + 1)}`;
    this.hMoney.textContent = `$${this.money} this run`;
    this.hHere.textContent = this.here > 1 ? `👥 ${this.here} practising here` : '';
    this.hFly.textContent = this.flew ? `${this.flying ? '🕊️ Flying · ' : ''}Flight used: this run doesn't count` : '';
  }
  pop(text, cls = '') {
    const p = el('div', `pk-pop ${cls}`, text); this.pops.appendChild(p);
    setTimeout(() => p.remove(), 1200);
  }
  say(text, cls = '') {
    const p = el('div', `pk-msg ${cls}`, text); this.feed.appendChild(p);
    while (this.feed.children.length > 4) this.feed.firstChild.remove();
    setTimeout(() => p.remove(), 5000);
  }
  resize() {
    // (on a phone whose page is zoomed out or scrolled, cover what's actually on the screen: the visual viewport)
    const vv = window.visualViewport;
    let w = window.innerWidth; let h = window.innerHeight;
    if (vv && this.touch) {
      w = Math.round(vv.width); h = Math.round(vv.height);
      Object.assign(this.root.style, { left: `${vv.offsetLeft}px`, top: `${vv.offsetTop}px`, width: `${w}px`, height: `${h}px`, right: 'auto', bottom: 'auto' });
    }
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
  }

  /** One drawn frame (requestAnimationFrame; tests call it straight). */
  frame(t, dtOverride = null) {
    if (this.mode === 'closed') return;
    if (dtOverride == null) this.raf = requestAnimationFrame((x) => this.frame(x));
    const now = t || performance.now();
    const dt = dtOverride != null ? dtOverride : Math.min(0.1, (now - (this.last || now)) / 1000);
    this.last = now;
    if (!this.s) return;
    if (this.mode === 'play' && !this.dead) {
      // (a long gap, a pause, a hidden tab: carry on from the server's clock now, not with a burst of catching up)
      if (Math.abs(this.tp + this.acc - this.serverTp()) > 0.3) { this.tp = this.serverTp(); this.acc = 0; }
      this.acc += dt;
      let n = 0;
      while (this.acc >= PK.DT && n < 12) { this.acc -= PK.DT; this.stepOnce(); n++; if (this.dead) break; }
    } else if (this.dead && this.s.y > PK.GROUND) { E.step(this.s, [0, 0, this.yaw, 0], this.course, this.serverTp()); if (this.s.y < PK.GROUND) this.s.y = PK.GROUND; } // (on down to the floor)
    const tpNow = this.mode === 'play' ? this.tp + this.acc : this.serverTp();
    this.syncPlatforms(tpNow);
    // you (and the smoothing after a correction)
    this.vis.multiplyScalar(Math.exp(-dt * 12));
    const s = this.s;
    const px = s.x + this.vis.x; const py = s.y + this.vis.y; const pz = s.z + this.vis.z;
    if (s.n > this.score && s.g === s.n) { /* (pk:pay sets the score: the server's say) */ }
    // the camera
    const cam = this.camera;
    let shakeX = 0; let shakeY = 0;
    if (this.shake > 0) { this.shake -= dt; shakeX = (Math.random() - 0.5) * this.shake * 0.4; shakeY = (Math.random() - 0.5) * this.shake * 0.4; }
    cam.rotation.set(0, 0, 0); cam.rotation.order = 'YXZ';
    cam.rotation.y = this.yaw + shakeX; cam.rotation.x = this.pitch + shakeY;
    if (this.third && s.fly) { // (flying through things: no pulling in at every platform you pass)
      const fx = -Math.sin(this.yaw) * Math.cos(this.pitch); const fz = -Math.cos(this.yaw) * Math.cos(this.pitch); const fy = Math.sin(this.pitch);
      cam.position.set(px - fx * 3.4, py + 1.6 - fy * 3.4 + 0.3, pz - fz * 3.4);
      this.camD = 3.4;
    } else if (this.third) {
      const fx = -Math.sin(this.yaw) * Math.cos(this.pitch); const fz = -Math.cos(this.yaw) * Math.cos(this.pitch); const fy = Math.sin(this.pitch);
      // (pulled in rather than through a platform, a ladder's pillar or the floor you're on: the first box along the way)
      const hy = py + 1.6; let d = 3.4; const b = {}; const M = 0.18;
      for (let k = 1; k <= 28 && d === 3.4; k++) {
        const t = (3.4 * k) / 28; const x = px - fx * t; const y = hy - fy * t + 0.3 * (t / 3.4); const z = pz - fz * t;
        for (let i = Math.max(0, s.n - 4); i <= s.n + 6; i++) {
          const p = this.course.get(i); if (p.crumble && E.crumbled(s, i)) continue;
          E.boxAt(p, tpNow, b);
          if (x > b.x0 - M && x < b.x1 + M && z > b.z0 - M && z < b.z1 + M && y > b.bot - M && y < b.top + M) { d = Math.max(0.35, t - 0.25); break; }
        }
      }
      cam.position.set(px - fx * d, hy - fy * d + 0.3 * (d / 3.4), pz - fz * d);
      this.camD = d;
    } else cam.position.set(px, py + PK.EYE, pz);
    cam.far = Math.max(this.far, 200); cam.updateProjectionMatrix();
    this.fist.visible = !this.third && !this.dead;
    if (this.fistT > 0) this.fistT = Math.max(0, this.fistT - dt);
    const j = Math.sin(Math.min(1, (0.25 - this.fistT) / 0.25) * Math.PI) * (this.fistT > 0 ? 1 : 0);
    const bob = s.g >= 0 ? Math.sin(performance.now() / 120) * Math.min(1, Math.hypot(s.vx, s.vz) / 6) * 0.015 : 0;
    this.fist.position.set(0.26 - j * 0.14, -0.25 + bob + j * 0.08, -0.55 - j * 0.3);
    if (this.myFig) {
      const f = this.myFig;
      f.root.visible = this.third && (this.camD || 9) > 0.9; // (the camera pulled right in: not the inside of your own head)
      f.root.position.set(px, py, pz); f.root.rotation.y = this.yaw;
      f.animate(dt, s.g >= 0 && !s.fly ? Math.hypot(s.vx, s.vz) : 0, this.pitch, this.held('sprint') && !s.fly ? 4 : 0);
    }
    // your shadow on what's under you
    this.blob.visible = false;
    { const b = {}; let top = -Infinity;
      for (let i = Math.max(0, s.n - 3); i <= s.n + 4; i++) { const p = this.course.get(i); if (p.crumble && E.crumbled(s, i)) continue; E.boxAt(p, tpNow, b); if (px > b.x0 && px < b.x1 && pz > b.z0 && pz < b.z1 && b.top <= py + 0.05 && b.top > top) top = b.top; }
      if (top > -Infinity) { this.blob.visible = true; this.blob.position.set(px, top + 0.02, pz); this.blob.material.opacity = clamp(0.4 - (py - top) * 0.05, 0.08, 0.4); } }
    // everyone else, a little in the past (smooth between the server's updates)
    const rt = this.serverNow() - 130;
    for (const o of this.others.values()) {
      const sn = o.snaps; const f = o.fig;
      f.root.visible = o.on && sn.length > 0;
      if (!sn.length) continue;
      let a = sn[0]; let b = sn[sn.length - 1];
      for (let i = 0; i < sn.length - 1; i++) if (sn[i].t <= rt && sn[i + 1].t >= rt) { a = sn[i]; b = sn[i + 1]; break; }
      const k = b.t > a.t ? clamp((rt - a.t) / (b.t - a.t), 0, 1) : 1;
      const x = a.x + (b.x - a.x) * k; const y = a.y + (b.y - a.y) * k; const z = a.z + (b.z - a.z) * k;
      let dy = b.yaw - a.yaw; while (dy > Math.PI) dy -= 2 * Math.PI; while (dy < -Math.PI) dy += 2 * Math.PI;
      const sp = dt > 0 ? Math.hypot(x - o.px, z - o.pz) / dt : 0; o.px = x; o.pz = z;
      f.root.position.set(x, y, z); f.root.rotation.y = a.yaw + dy * k;
      f.animate(dt, (b.fl & 1) ? Math.min(7, sp) : 0, 0, b.fl & 2 && !(b.fl & 8) ? 4 : 0);
      if (b.fl & 8) f.root.position.y += Math.sin(performance.now() / 300) * 0.08;
      if (o.hitT > 0) { o.hitT -= dt; f.root.position.y += Math.sin(o.hitT * 40) * 0.05; }
    }
    // (flying and looking back down the course: the scenery reaches back instead of ahead; a margin, so it doesn't flap)
    const cy = Math.cos(this.yaw);
    this.lookBack = Boolean(s.fly) && (this.lookBack ? cy > -0.35 : cy > 0.35);
    if (this.scenery) this.scenery.update(pz, dt, this.lookBack);
    this.sun.position.set(px - 4, py + 10, pz - 3); this.sun.target.position.set(px, py, pz + 4);
    this.renderer.render(this.scene, cam);
  }

  // ---------------------------------------------------------- closing
  close(reason = 'left', serverSaid = false) {
    if (this.mode === 'closed') return;
    this.mode = 'closed';
    if (!serverSaid || reason !== 'refused') net.send('pk:leave');
    cancelAnimationFrame(this.raf);
    clearInterval(this.pullTimer); clearTimeout(this.giveUp);
    for (const off of this.offs) off();
    window.removeEventListener('keydown', this.onKeyDown, true);
    window.removeEventListener('keyup', this.onKeyUp, true);
    document.removeEventListener('mousemove', this.onMouseMove);
    document.removeEventListener('mousedown', this.onMouseDown);
    document.removeEventListener('mouseup', this.onMouseUp);
    document.removeEventListener('pointerlockchange', this.onLock);
    document.removeEventListener('pointerlockerror', this.onLockErr);
    document.removeEventListener('visibilitychange', this.onVis);
    window.removeEventListener('blur', this.onBlur);
    window.removeEventListener('resize', this.onResize);
    if (window.visualViewport) { window.visualViewport.removeEventListener('resize', this.onResize); window.visualViewport.removeEventListener('scroll', this.onResize); }
    if (!this.opts.embed && document.pointerLockElement === this.canvas) document.exitPointerLock();
    this.canvas.removeEventListener('click', this.onCanvasClick);
    this.canvas.removeEventListener('contextmenu', this.onCanvasMenu);
    if (this.touch) {
      this.canvas.removeEventListener('touchstart', this.onTouchStart);
      this.canvas.removeEventListener('touchmove', this.onTouchMove);
      this.canvas.removeEventListener('touchend', this.onTouchEnd);
      this.canvas.removeEventListener('touchcancel', this.onTouchEnd);
    }
    try { if (this.scenery) this.scenery.dispose(); } catch { /* ignore */ }
    for (const o of this.others.values()) o.fig.dispose();
    if (this.myFig) this.myFig.dispose();
    this.scene.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
    for (const m of Object.values(this.mats)) m.dispose();
    this.renderer.dispose();
    try { this.renderer.forceContextLoss(); } catch { /* ignore */ }
    this.root.remove();
    window.bullisPractice = false;
    // (back off our own history entry, only if we're still on it: a page that navigated away under us keeps its place)
    if (this.pushed && history.state && history.state.pk) { this.skipPop = true; try { history.back(); } catch { this.skipPop = false; } }
    setTimeout(() => { if (window.bullisPopGuard && cur === null) window.bullisPopGuard = null; }, 500);
    if (window.__pk === this) window.__pk = null;
    cur = null;
    if (this.onClose) { try { this.onClose(reason); } catch { /* ignore */ } }
  }
}
