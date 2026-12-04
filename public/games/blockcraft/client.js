// Bullis Craft — client. Mounted by the core GameHost (see /js/core/gameHost.js).
//
// World = seed + server op log. We generate terrain + lighting locally, replay ops, mesh 16×16 chunks
// and render with Three.js (served locally from /vendor/three). One player (the server-picked
// "world host") also simulates mobs, flowing liquids, falling sand and redstone for everyone.

import {
  BLOCKS, ITEMS, buildAtlas, DEFAULT_HOTBAR, CREATIVE_ORDER, RECIPES, FUEL, ATLAS_TILES,
  AIR, TNT, TORCH, BED, nameOf, isItem, stackable, dropsFor, mineTime, matches,
} from './engine/blocks.js';
import {
  Redstone, RS, DIR4, DIR6, OPP6, isRepeater, repeaterDir, repeaterId, isPiston, isHead, headFacing, pistonFacing, isDoor, doorInfo, doorId,
} from './engine/redstone.js';
import { World, CHUNK } from './engine/world.js';
import { meshChunk, PASSES } from './engine/mesher.js';
import * as phys from './engine/physics.js';
import { makeAvatar } from './engine/avatars.js';
import { makeVoxelUniforms, makeVoxelMaterial, brightnessAt } from './engine/material.js';
import { FluidSim } from './engine/fluids.js';
import { Mobs } from './engine/mobs.js';
import { isTouchDevice, setupTouch } from './engine/touch.js';

const THREE_URL = '/vendor/three/three.module.js';
const SEND_HZ = 10;
const REACH = { creative: 7, survival: 5 };
const MAX_HEALTH = 20;
const MAX_FOOD = 20;
const MAX_AIR = 10;
const PREFS_KEY = 'bullis.craft.prefs';
const DEATH_TEXT = {
  fall: 'You hit the ground too hard', tnt: 'You blew up', player: 'You were slain', void: 'You fell out of the world',
  smite: 'You were struck by lightning', kill: 'You gave up on life', drown: 'You drowned', lava: 'You tried to swim in lava',
  zombie: 'You were eaten by a zombie', arrow: 'You were shot by a skeleton', starve: 'You starved', creeper: 'You were blown up by a creeper',
  spider: 'You were bitten by a spider', slime: 'You were squished by a slime', bow: 'You were shot',
};
const LIQ = BLOCKS.map((b) => b.liquid || null);
const SUPPORTED = BLOCKS.map((b) => Boolean(b.support)); // pops off when the block under it goes
// Armor and shields help against these; not against falling, drowning, starving, lava or /kill.
const ARMOR_HELPS = new Set(['zombie', 'arrow', 'player', 'bow', 'tnt', 'creeper', 'spider', 'slime', 'mob']);
const HAND_SPEED = 4; // attacks per second with no weapon
const GRAVITY = 28;
/** Material family of a block, for step / dig / place sounds. */
const SOUND_MAT = BLOCKS.map((b, id) => {
  if ([10, 18].includes(id)) return 'glass';
  if (id >= 51 && id <= 62) return 'wool';
  if ([5, 6, 37].includes(id)) return 'sand';
  if ([40, 41, 42, 43, 80].includes(id)) return 'metal';
  if (b.tool === 'pickaxe') return 'stone';
  if (b.tool === 'axe') return 'wood';
  if (b.render === 'cutout' && b.shape === 'cube') return 'grass';
  if (b.tool === 'shovel' || id === 44) return 'grass';
  return 'stone';
});

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const tick = () => new Promise((r) => setTimeout(r, 0));
const lerpAngle = (a, b, t) => {
  let d = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
};

function loadPrefs() {
  try { return { sens: 0.0022, fov: 75, bob: true, ...JSON.parse(localStorage.getItem(PREFS_KEY)) }; } catch { return { sens: 0.0022, fov: 75, bob: true }; }
}
function savePrefs(p) {
  try { localStorage.setItem(PREFS_KEY, JSON.stringify(p)); } catch { /* ignore */ }
}

export default {
  mount(root, ctx) {
    const game = new Craft(root, ctx);
    return {
      onState: (s) => game.onState(s),
      onEvent: (t, p) => game.onEvent(t, p),
      onRoom: () => game.onRoom(),
      destroy: () => game.destroy(),
    };
  },
};

class Craft {
  constructor(root, ctx) {
    this.root = root;
    this.ctx = ctx;
    this.h = ctx.ui.h;
    this.prefs = loadPrefs();
    this.keys = new Set();
    this.mouse = { left: false, right: false };
    this.chunks = new Map();
    this.dirty = new Set();
    this.remotes = new Map();
    this.particles = [];
    this.litTnt = new Map();
    this.chatLines = [];
    this.pendingOps = [];
    this.lightBox = null;
    this.applied = 0;
    this.mode = null;
    this.hotbars = { creative: DEFAULT_HOTBAR.slice(), survival: Array(9).fill(null) };
    this.inv = new Map();
    this.wear = new Map(); // tool/bow/shield id -> uses left on the one you're using
    this.offhands = { creative: 145, survival: null }; // F swaps it with your hand
    this.armor = [0, 0, 0, 0]; // helmet, chestplate, leggings, boots (item ids)
    this.armorWear = [0, 0, 0, 0];
    this.drops = []; // item entities on the ground (only you see and pick up yours)
    this.arrows = [];
    this.atkT = 10; // seconds since you last swung (attack cooldown)
    this.bowT = 0; // seconds the bow has been drawn
    this.hurtTilt = 0;
    this.walkDist = 0;
    this.fuel = 0;
    this.sel = 0;
    this.swingCount = 0;
    this.swingT = 0;
    this.shake = 0;
    this.sendT = 0;
    this.lastSent = '';
    this.touchMove = [0, 0];
    this.p = {
      pos: [0, 80, 0], vel: [0, 0, 0], yaw: 0, pitch: 0, onGround: false, fly: false, sneak: false,
      water: false, lava: false, health: MAX_HEALTH, food: MAX_FOOD, exhaustion: 0, air: MAX_AIR,
      airY: null, dead: false, stepDist: 0, regen: 0, hurtT: 0, sleeping: false,
    };
    this.timeState = { fraction: 0.1, at: Date.now(), frozen: false, dayLength: 10 };
    this.destroyed = false;
    this.fps = 0;
    this.buildDom();
    this.defineSounds();
    this.offChat = ctx.onChat((m) => this.pushChat(m));
    // Developer hook for automated testing: localStorage['bullis.debug'] = '1' exposes window.__craft.
    try { if (localStorage.getItem('bullis.debug') === '1') window.__craft = this; } catch { /* ignore */ }
    this.ready = this.loadEngine().catch((err) => {
      console.error(err);
      if (!this.fatalShown) this.fatal('Something went wrong starting Bullis Craft.');
    });
  }

  // =================================================================== DOM
  buildDom() {
    const h = this.h;
    this.canvas = h('canvas.bc-canvas', { tabindex: 0 });
    const bar = h('div.bc-bar-fill');
    this.el = {
      loading: h('div.bc-loading', h('div.bc-loading-icon', '⛏️'), h('div.bc-loading-text', 'Loading Bullis Craft…'), h('div.bc-bar', bar)),
      bar,
      crosshair: h('div.bc-crosshair'),
      mine: h('div.bc-mine'),
      hotbar: h('div.bc-hotbar'),
      hearts: h('div.bc-hearts'),
      food: h('div.bc-food'),
      armorBar: h('div.bc-armor'),
      air: h('div.bc-air'),
      attack: h('div.bc-attack', h('div.bc-attack-fill')),
      offhand: h('div.bc-offhand'),
      badge: h('div.bc-badge'),
      clock: h('div.bc-clock'),
      debug: h('pre.bc-debug'),
      chat: h('div.bc-chat-lines'),
      chatInput: h('input.bc-chat-input', { maxlength: 300, placeholder: 'Chat, or /help — Enter to send, Esc to close', autocomplete: 'off' }),
      pause: h('div.bc-overlay.bc-pause'),
      inventory: h('div.bc-overlay.bc-inventory'),
      death: h('div.bc-overlay.bc-death'),
      hurt: h('div.bc-hurt'),
      water: h('div.bc-underwater'),
      lavaTint: h('div.bc-inlava'),
      sleep: h('div.bc-sleep'),
      toast: h('div.bc-toast'),
    };
    this.wrap = h('div.bc',
      this.canvas, this.el.water, this.el.lavaTint, this.el.hurt, this.el.sleep, this.el.crosshair, this.el.mine, this.el.attack, this.el.badge,
      this.el.clock, this.el.debug, h('div.bc-chat', this.el.chat, this.el.chatInput), this.el.toast,
      h('div.bc-status', h('div.bc-status-left', this.el.armorBar, this.el.hearts), this.el.food), this.el.air, this.el.offhand, this.el.hotbar,
      this.el.pause, this.el.inventory, this.el.death, this.el.loading);
    this.root.append(this.wrap);

    this.touch = isTouchDevice() && !matchMedia('(pointer: fine)').matches;
    if (this.touch) this.touchUi = setupTouch(this);

    this.onKeyDown = (e) => this.keyDown(e);
    this.onKeyUp = (e) => this.keys.delete(e.code);
    this.onMouseDown = (e) => this.mouseDown(e);
    this.onMouseUp = (e) => {
      if (e.button === 0) this.mouse.left = false;
      if (e.button === 2) this.mouse.right = false;
    };
    this.onMouseMove = (e) => {
      if (!this.locked) return;
      const s = this.prefs.sens;
      this.p.yaw -= e.movementX * s;
      this.p.pitch = clamp(this.p.pitch - e.movementY * s, -1.55, 1.55);
    };
    this.onWheel = (e) => {
      if (!this.locked) return;
      e.preventDefault();
      this.select((this.sel + (e.deltaY > 0 ? 1 : -1) + 9) % 9);
    };
    this.onLockChange = () => {
      this.locked = document.pointerLockElement === this.canvas;
      if (!this.locked) {
        this.keys.clear();
        this.mouse.left = this.mouse.right = false;
        if (!this.chatOpen && !this.invOpen && !this.p.dead && this.world && !this.building) this.showPause();
      } else {
        this.el.pause.classList.remove('open');
      }
    };
    this.onFullscreen = () => this.resize();
    // Tell the server when this tab is hidden, so someone else can run the world (hidden tabs are paused).
    this.onVisibility = () => { if (this.world) this.ctx.send('visible', { visible: !document.hidden }); };
    document.addEventListener('visibilitychange', this.onVisibility);
    window.addEventListener('keydown', this.onKeyDown, true);
    window.addEventListener('keyup', this.onKeyUp, true);
    document.addEventListener('mousedown', this.onMouseDown);
    document.addEventListener('mouseup', this.onMouseUp);
    document.addEventListener('mousemove', this.onMouseMove);
    document.addEventListener('pointerlockchange', this.onLockChange);
    document.addEventListener('fullscreenchange', this.onFullscreen);
    this.canvas.addEventListener('wheel', this.onWheel, { passive: false });
    this.canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    this.canvas.addEventListener('click', () => { if (!this.touch) this.lock(); });
    this.el.chatInput.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') {
        const text = this.el.chatInput.value.trim();
        if (text) this.ctx.sendChat(text);
        this.closeChat(true);
      } else if (e.key === 'Escape') {
        this.closeChat(true);
      }
    });
    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(this.wrap);
  }

  /** Is the player in control (mouse locked, or playing on touch)? */
  get active() { return this.locked || (this.touch && this.touchPlaying && !this.invOpen && !this.chatOpen); }

  lock() {
    if (!this.world || this.building || this.p.dead || this.invOpen) return;
    if (this.touch) {
      this.touchPlaying = true;
      this.el.pause.classList.remove('open');
      return;
    }
    try {
      const r = this.canvas.requestPointerLock();
      if (r && r.catch) r.catch(() => {});
    } catch { /* ignore */ }
  }

  toast(text, ms = 2200) {
    const t = this.el.toast;
    t.textContent = text;
    t.classList.add('show');
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => t.classList.remove('show'), ms);
  }

  fatal(text) {
    this.fatalShown = true;
    this.el.loading.querySelector('.bc-loading-text').textContent = text;
    this.el.loading.querySelector('.bc-bar').style.display = 'none';
    this.el.loading.classList.add('error');
  }

  showLoading(text, p) {
    this.el.loading.style.display = '';
    this.el.loading.querySelector('.bc-loading-text').textContent = text;
    this.el.bar.style.width = `${Math.round(p * 100)}%`;
  }

  defineSounds() {
    const s = this.ctx.sound;
    // Material sounds: (tone, noise, volume)
    const mat = {
      stone: (tone, noise, v, k) => { noise({ dur: 0.07 * k, gain: 0.2 * v, filterFrom: 3200, filterTo: 900 }); tone({ freq: 190 + Math.random() * 40, type: 'square', dur: 0.03, gain: 0.04 * v }); },
      wood: (tone, noise, v, k) => { tone({ freq: 150 + Math.random() * 30, type: 'triangle', dur: 0.09 * k, gain: 0.22 * v, slideTo: 110 }); noise({ dur: 0.05, gain: 0.1 * v, filterFrom: 1500, filterTo: 400 }); },
      grass: (tone, noise, v, k) => noise({ dur: 0.1 * k, gain: 0.16 * v, filterFrom: 1400, filterTo: 250 }),
      sand: (tone, noise, v, k) => noise({ dur: 0.12 * k, gain: 0.14 * v, filterFrom: 5000, filterTo: 1500 }),
      glass: (tone, noise, v, k) => { tone({ freq: 1800 + Math.random() * 600, type: 'triangle', dur: 0.08 * k, gain: 0.1 * v }); noise({ dur: 0.06, gain: 0.1 * v, filterFrom: 8000, filterTo: 3000 }); },
      wool: (tone, noise, v, k) => noise({ dur: 0.08 * k, gain: 0.1 * v, filterFrom: 700, filterTo: 200 }),
      metal: (tone, noise, v, k) => { tone({ freq: 520, type: 'square', dur: 0.06 * k, gain: 0.08 * v }); noise({ dur: 0.06, gain: 0.1 * v, filterFrom: 6000, filterTo: 2000 }); },
    };
    for (const [m, fn] of Object.entries(mat)) {
      s.define(`bc-step-${m}`, (tone, noise, v = 1) => fn(tone, noise, v * 0.45, 0.8));
      s.define(`bc-dig-${m}`, (tone, noise, v = 1) => fn(tone, noise, v, 1));
      s.define(`bc-break-${m}`, (tone, noise, v = 1) => { fn(tone, noise, v * 1.3, 1.8); if (m === 'glass') [0.05, 0.1].forEach((d) => tone({ freq: 2400 + Math.random() * 900, type: 'sine', dur: 0.1, gain: 0.07 * v, delay: d })); });
    }
    // Combat
    s.define('bc-hit', (tone, noise, v = 1) => { noise({ dur: 0.1, gain: 0.35 * v, filterFrom: 1200, filterTo: 200 }); tone({ freq: 110, type: 'sine', dur: 0.1, gain: 0.25 * v }); });
    s.define('bc-crit', (tone, noise, v = 1) => { noise({ dur: 0.14, gain: 0.4 * v, filterFrom: 4000, filterTo: 400 }); tone({ freq: 900, type: 'square', dur: 0.08, gain: 0.07 * v, slideTo: 1500 }); });
    s.define('bc-sweep', (tone, noise, v = 1) => noise({ dur: 0.22, gain: 0.22 * v, filterFrom: 6000, filterTo: 900 }));
    s.define('bc-weak', (tone, noise, v = 1) => noise({ dur: 0.06, gain: 0.15 * v, filterFrom: 900, filterTo: 300 }));
    s.define('bc-whoosh', (tone, noise, v = 1) => noise({ dur: 0.12, gain: 0.08 * v, filterFrom: 3000, filterTo: 1200 }));
    s.define('bc-shield', (tone, noise, v = 1) => { tone({ freq: 140, type: 'triangle', dur: 0.14, gain: 0.35 * v, slideTo: 90 }); noise({ dur: 0.1, gain: 0.2 * v, filterFrom: 1800, filterTo: 300 }); });
    s.define('bc-draw', (tone, noise, v = 1) => tone({ freq: 220, type: 'sawtooth', dur: 0.5, gain: 0.025 * v, slideTo: 330 }));
    s.define('bc-arrowhit', (tone, noise, v = 1) => { tone({ freq: 320, type: 'square', dur: 0.05, gain: 0.08 * v, slideTo: 200 }); noise({ dur: 0.05, gain: 0.12 * v, filterFrom: 2500, filterTo: 600 }); });
    s.define('bc-armor', (tone, noise, v = 1) => { tone({ freq: 700, type: 'square', dur: 0.05, gain: 0.06 * v }); tone({ freq: 950, type: 'square', dur: 0.06, gain: 0.05 * v, delay: 0.05 }); });
    s.define('bc-levelup', (tone) => [523, 659, 784].forEach((f, i) => tone({ freq: f, type: 'triangle', dur: 0.12, gain: 0.1, delay: i * 0.06 })));
    // Redstone
    s.define('bc-click', (tone, noise, v = 1) => { tone({ freq: 1500, type: 'square', dur: 0.025, gain: 0.08 * v }); tone({ freq: 900, type: 'square', dur: 0.02, gain: 0.05 * v, delay: 0.03 }); });
    s.define('bc-piston', (tone, noise, v = 1) => { noise({ dur: 0.18, gain: 0.25 * v, filterFrom: 2200, filterTo: 300 }); tone({ freq: 90, type: 'sawtooth', dur: 0.12, gain: 0.12 * v, slideTo: 60 }); });
    s.define('bc-door', (tone, noise, v = 1) => { tone({ freq: 200, type: 'triangle', dur: 0.18, gain: 0.18 * v, slideTo: 140 }); noise({ dur: 0.12, gain: 0.08 * v, filterFrom: 1200, filterTo: 300 }); });
    // Mobs: (tone, noise, volume, hurt?)
    s.define('bc-pig', (tone, noise, v = 1, hurt) => { tone({ freq: hurt ? 520 : 330, type: 'square', dur: 0.12, gain: 0.06 * v, slideTo: hurt ? 380 : 260 }); tone({ freq: 300, type: 'square', dur: 0.1, gain: 0.05 * v, delay: 0.12, slideTo: 240 }); });
    s.define('bc-cow', (tone, noise, v = 1, hurt) => tone({ freq: hurt ? 220 : 150, type: 'sawtooth', dur: hurt ? 0.3 : 0.75, gain: 0.07 * v, slideTo: hurt ? 160 : 105 }));
    s.define('bc-sheep', (tone, noise, v = 1) => { for (let i = 0; i < 4; i++) tone({ freq: 400 + (i % 2) * 30, type: 'sawtooth', dur: 0.09, gain: 0.04 * v, delay: i * 0.08 }); });
    s.define('bc-chicken', (tone, noise, v = 1) => { [0, 0.09, 0.2].forEach((d, i) => tone({ freq: 900 + i * 150, type: 'triangle', dur: 0.06, gain: 0.05 * v, delay: d, slideTo: 1300 })); });
    s.define('bc-villager', (tone, noise, v = 1) => { tone({ freq: 260, type: 'sawtooth', dur: 0.12, gain: 0.05 * v, slideTo: 320 }); tone({ freq: 300, type: 'sawtooth', dur: 0.16, gain: 0.05 * v, delay: 0.13, slideTo: 230 }); });
    s.define('bc-zombie', (tone, noise, v = 1, hurt) => { tone({ freq: hurt ? 160 : 95, type: 'sawtooth', dur: hurt ? 0.25 : 0.9, gain: 0.08 * v, slideTo: hurt ? 110 : 70 }); noise({ dur: 0.5, gain: 0.05 * v, filterFrom: 600, filterTo: 150 }); });
    s.define('bc-skeleton', (tone, noise, v = 1) => { for (let i = 0; i < 5; i++) tone({ freq: 1100 + Math.random() * 600, type: 'square', dur: 0.02, gain: 0.05 * v, delay: i * 0.05 }); });
    s.define('bc-spider', (tone, noise, v = 1) => { noise({ dur: 0.35, gain: 0.12 * v, filterFrom: 5500, filterTo: 2500 }); tone({ freq: 140, type: 'sawtooth', dur: 0.2, gain: 0.04 * v }); });
    s.define('bc-slime', (tone, noise, v = 1) => { tone({ freq: 180, type: 'sine', dur: 0.12, gain: 0.2 * v, slideTo: 90 }); noise({ dur: 0.08, gain: 0.1 * v, filterFrom: 900, filterTo: 200 }); });
    s.define('bc-dig', (tone, noise) => noise({ dur: 0.12, gain: 0.22, filterFrom: 1800, filterTo: 300 }));
    s.define('bc-place', (tone, noise) => {
      noise({ dur: 0.08, gain: 0.25, filterFrom: 900, filterTo: 200 });
      tone({ freq: 140, type: 'sine', dur: 0.08, gain: 0.15 });
    });
    s.define('bc-step', (tone, noise) => noise({ dur: 0.06, gain: 0.06, filterFrom: 1200, filterTo: 300 }));
    s.define('bc-hurt', (tone) => tone({ freq: 240, type: 'square', dur: 0.16, gain: 0.12, slideTo: 130 }));
    s.define('bc-pop', (tone) => tone({ freq: 900, type: 'sine', dur: 0.07, gain: 0.08, slideTo: 1400 }));
    s.define('bc-fuse', (tone, noise) => noise({ dur: 1, gain: 0.12, filterFrom: 6000, filterTo: 2500 }));
    s.define('bc-splash', (tone, noise) => noise({ dur: 0.3, gain: 0.15, filterFrom: 2500, filterTo: 400 }));
    s.define('bc-eat', (tone, noise) => { [0, 0.12, 0.24].forEach((d) => noise({ dur: 0.08, gain: 0.2, filterFrom: 1400, filterTo: 500, delay: d })); });
    s.define('bc-break', (tone) => { tone({ freq: 500, type: 'square', dur: 0.1, gain: 0.12, slideTo: 200 }); tone({ freq: 300, type: 'square', dur: 0.15, gain: 0.1, delay: 0.08 }); });
    s.define('bc-bow', (tone, noise) => noise({ dur: 0.15, gain: 0.12, filterFrom: 3000, filterTo: 800 }));
    s.define('bc-sizzle', (tone, noise) => noise({ dur: 0.4, gain: 0.14, filterFrom: 7000, filterTo: 3000 }));
  }

  // ================================================================ engine
  async loadEngine() {
    try {
      this.T = await import(THREE_URL);
    } catch (err) {
      this.fatal('Could not load the 3D engine. Restart the server after running npm install.');
      throw err;
    }
    const T = this.T;
    T.ColorManagement.enabled = false; // raw colours: our textures and shading are hand-tuned
    try {
      this.renderer = new T.WebGLRenderer({ canvas: this.canvas, antialias: false, powerPreference: 'high-performance' });
    } catch (err) {
      this.fatal('This browser or computer doesn\'t support WebGL, which Bullis Craft needs.');
      throw err;
    }
    this.renderer.outputColorSpace = T.LinearSRGBColorSpace;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    this.scene = new T.Scene();
    this.camera = new T.PerspectiveCamera(this.prefs.fov, 1, 0.08, 1400);
    this.camera.rotation.order = 'YXZ';
    this.scene.add(this.camera);
    this.scene.fog = new T.Fog(0x8ec5ff, 60, 170);
    this.scene.background = new T.Color(0x8ec5ff);

    this.atlas = buildAtlas();
    const tex = new T.CanvasTexture(this.atlas.canvas);
    tex.magFilter = T.NearestFilter;
    tex.minFilter = T.NearestFilter;
    tex.generateMipmaps = false;
    tex.colorSpace = T.NoColorSpace;
    this.tex = tex;
    this.uniforms = makeVoxelUniforms(T);
    this.mats = {
      opaque: makeVoxelMaterial(T, tex, this.uniforms),
      cutout: makeVoxelMaterial(T, tex, this.uniforms, { alphaTest: 0.5, doubleSide: true }),
      translucent: makeVoxelMaterial(T, tex, this.uniforms, { transparent: true, doubleSide: true }),
      emissive: makeVoxelMaterial(T, tex, this.uniforms, { bright: 1, alphaTest: 0.5 }),
    };
    this.mobs = new Mobs(this);
    this.buildSky();
    this.buildHighlight();
    this.buildCracks();
    this.buildShadows();
    this.buildHeld();
    this.resize();
    this.loop();
  }

  resize() {
    if (!this.renderer) return;
    const w = this.wrap.clientWidth || 800;
    const hgt = this.wrap.clientHeight || 500;
    this.renderer.setSize(w, hgt, false);
    this.camera.aspect = w / hgt;
    this.camera.updateProjectionMatrix();
  }

  buildSky() {
    const T = this.T;
    const sprite = (draw, size) => {
      const c = document.createElement('canvas');
      c.width = 64; c.height = 64;
      draw(c.getContext('2d'));
      const m = new T.SpriteMaterial({ map: new T.CanvasTexture(c), fog: false, depthWrite: false, transparent: true });
      const s = new T.Sprite(m);
      s.scale.set(size, size, 1);
      s.renderOrder = -10;
      return s;
    };
    this.sun = sprite((g) => {
      g.fillStyle = 'rgba(255,240,180,0.35)'; g.fillRect(6, 6, 52, 52);
      g.fillStyle = '#fff6c8'; g.fillRect(16, 16, 32, 32);
    }, 70);
    this.moon = sprite((g) => {
      g.fillStyle = '#e8ecf5'; g.fillRect(18, 18, 28, 28);
      g.fillStyle = '#c2c8d6'; g.fillRect(22, 24, 7, 7); g.fillRect(34, 33, 6, 6); g.fillRect(27, 37, 4, 4);
    }, 50);
    this.scene.add(this.sun, this.moon);

    const starPos = [];
    for (let i = 0; i < 900; i++) {
      const u = Math.random() * 2 - 1; const a = Math.random() * Math.PI * 2;
      const r = Math.sqrt(1 - u * u);
      starPos.push(Math.cos(a) * r * 600, Math.abs(u) * 600 + 20, Math.sin(a) * r * 600);
    }
    const sg = new T.BufferGeometry();
    sg.setAttribute('position', new T.Float32BufferAttribute(starPos, 3));
    this.stars = new T.Points(sg, new T.PointsMaterial({ color: 0xffffff, size: 2, sizeAttenuation: false, transparent: true, fog: false, depthWrite: false }));
    this.scene.add(this.stars);

    const c = document.createElement('canvas');
    c.width = 128; c.height = 128;
    const g = c.getContext('2d');
    for (let i = 0; i < 26; i++) {
      g.fillStyle = 'rgba(255,255,255,0.9)';
      const x = Math.floor(Math.random() * 120); const y = Math.floor(Math.random() * 120);
      g.fillRect(x, y, 6 + Math.floor(Math.random() * 18), 4 + Math.floor(Math.random() * 10));
    }
    const ct = new T.CanvasTexture(c);
    ct.magFilter = T.NearestFilter;
    ct.wrapS = ct.wrapT = T.RepeatWrapping;
    ct.repeat.set(10, 10);
    ct.colorSpace = T.NoColorSpace;
    this.clouds = new T.Mesh(new T.PlaneGeometry(2400, 2400),
      new T.MeshBasicMaterial({ map: ct, transparent: true, opacity: 0.8, depthWrite: false, side: T.DoubleSide }));
    this.clouds.rotation.x = -Math.PI / 2;
    this.clouds.position.y = 110;
    this.scene.add(this.clouds);
  }

  buildHighlight() {
    const T = this.T;
    this.highlight = new T.LineSegments(
      new T.EdgesGeometry(new T.BoxGeometry(1.004, 1.004, 1.004)),
      new T.LineBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.55 }),
    );
    this.highlight.visible = false;
    this.scene.add(this.highlight);
  }

  /** Minecraft-style cracks that grow on the block you're mining (10 stages, drawn in code). */
  buildCracks() {
    const T = this.T;
    const c = document.createElement('canvas');
    c.width = 160; c.height = 16;
    const g = c.getContext('2d');
    let seed = 7;
    const r = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    const lines = Array.from({ length: 22 }, () => {
      const pts = [[r() * 16, r() * 16]];
      for (let i = 0; i < 4; i++) pts.push([pts[i][0] + (r() - 0.5) * 7, pts[i][1] + (r() - 0.5) * 7]);
      return pts;
    });
    for (let st = 0; st < 10; st++) {
      g.fillStyle = 'rgba(0,0,0,0.75)';
      lines.slice(0, 2 + st * 2).forEach((pts) => pts.forEach(([x, y], i) => {
        if (i && i > 1 + st / 3) return;
        g.fillRect(st * 16 + Math.floor(Math.min(15, Math.max(0, x))), Math.floor(Math.min(15, Math.max(0, y))), 1, 1);
        const [px, py] = pts[Math.max(0, i - 1)];
        for (let k = 0; k <= 4; k++) g.fillRect(st * 16 + Math.floor(Math.min(15, Math.max(0, px + (x - px) * k / 4))), Math.floor(Math.min(15, Math.max(0, py + (y - py) * k / 4))), 1, 1);
      }));
    }
    const tex = new T.CanvasTexture(c);
    tex.magFilter = T.NearestFilter;
    tex.minFilter = T.NearestFilter;
    tex.colorSpace = T.NoColorSpace;
    tex.repeat.set(0.1, 1);
    this.crack = new T.Mesh(new T.BoxGeometry(1.006, 1.006, 1.006),
      new T.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1 }));
    this.crack.visible = false;
    this.scene.add(this.crack);
  }

  /** Soft round shadows under mobs, players and dropped items. */
  buildShadows() {
    const T = this.T;
    const c = document.createElement('canvas');
    c.width = 64; c.height = 64;
    const g = c.getContext('2d');
    const grad = g.createRadialGradient(32, 32, 4, 32, 32, 31);
    grad.addColorStop(0, 'rgba(0,0,0,0.55)');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 64, 64);
    const tex = new T.CanvasTexture(c);
    this.shadowGeo = new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    this.shadowMat = new T.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
  }

  makeShadow(size) {
    const m = new this.T.Mesh(this.shadowGeo, this.shadowMat.clone());
    m.scale.set(size, 1, size);
    m.renderOrder = 2;
    this.scene.add(m);
    return m;
  }

  removeShadow(m) {
    this.scene.remove(m);
    m.material.dispose();
  }

  /** Put a shadow on the first solid block under pos (fading with height). */
  placeShadow(m, pos, strength = 1) {
    if (!m || !this.world) return;
    const x = Math.floor(pos[0]); const z = Math.floor(pos[2]);
    let y = Math.floor(pos[1] + 0.01);
    let found = false;
    for (let i = 0; i < 5; i++, y--) {
      if (this.world.isSolid(x, y - 1, z) && !this.world.isSolid(x, y, z)) { found = true; break; }
    }
    m.visible = found && strength > 0;
    if (!found) return;
    const h = pos[1] - y;
    m.position.set(pos[0], y + 0.015, pos[2]);
    m.material.opacity = Math.max(0, (1 - h / 5)) * strength * Math.min(1, this.light * 1.2 + 0.2);
  }

  /** BoxGeometry with each face mapped to the block's atlas tile. */
  blockGeometry(id, size) {
    const T = this.T;
    const g = new T.BoxGeometry(size, size, size);
    const uv = g.attributes.uv;
    const faces = this.atlas.faces[id];
    const ts = 1 / ATLAS_TILES;
    for (let f = 0; f < 6; f++) {
      const tile = faces[f];
      const tu = (tile % ATLAS_TILES) * ts;
      const tv = 1 - (Math.floor(tile / ATLAS_TILES) + 1) * ts;
      for (let k = 0; k < 4; k++) {
        const i = f * 4 + k;
        uv.setXY(i, tu + uv.getX(i) * ts, tv + uv.getY(i) * ts);
      }
    }
    uv.needsUpdate = true;
    return g;
  }

  /** Flat sprite geometry for items (and torches) using the item's atlas tile. */
  itemGeometry(id, size) {
    const T = this.T;
    const g = new T.PlaneGeometry(size, size);
    const tile = this.atlas.flatTile(id);
    const ts = 1 / ATLAS_TILES;
    const tu = (tile % ATLAS_TILES) * ts;
    const tv = 1 - (Math.floor(tile / ATLAS_TILES) + 1) * ts;
    const uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, tu + uv.getX(i) * ts, tv + uv.getY(i) * ts);
    uv.needsUpdate = true;
    return g;
  }

  /** A mesh to hold in a hand: a mini block, or a flat item sprite. */
  heldMesh(id, size, mat) {
    const flat = isItem(id) || BLOCKS[id].flatIcon;
    const m = new this.T.Mesh(flat ? this.itemGeometry(id, size * 1.6) : this.blockGeometry(id, size), mat);
    m.userData.flat = flat;
    return m;
  }

  buildHeld() {
    const T = this.T;
    this.heldMat = new T.MeshBasicMaterial({ map: this.tex, alphaTest: 0.5, depthTest: false, transparent: true, side: T.DoubleSide });
    this.heldGroup = new T.Group();
    this.heldGroup.position.set(0.56, -0.46, -0.85);
    this.camera.add(this.heldGroup);
    this.heldId = -1;
    // Your own arm, shown when your hand is empty.
    this.armMat = new T.MeshBasicMaterial({ color: 0xe2b48c, depthTest: false, transparent: true });
    this.arm = new T.Mesh(new T.BoxGeometry(0.16, 0.16, 0.62), this.armMat);
    this.arm.position.set(0.06, -0.08, 0.12);
    this.arm.rotation.set(0.25, 0.12, 0.05);
    this.arm.renderOrder = 998;
    this.heldGroup.add(this.arm);
    // The off-hand (shield) on the left.
    this.offGroup = new T.Group();
    this.offGroup.position.set(-0.6, -0.5, -0.8);
    this.camera.add(this.offGroup);
    this.offId = -1;
  }

  setHeld(id) {
    if (id === this.heldId) return;
    this.heldId = id;
    for (const c of [...this.heldGroup.children]) { if (c !== this.arm) { this.heldGroup.remove(c); c.geometry.dispose(); } }
    this.arm.visible = !id;
    if (!id) return;
    const m = this.heldMesh(id, 0.3, this.heldMat);
    m.renderOrder = 999;
    if (m.userData.flat) m.rotation.set(0, -0.6, 0.35);
    else m.rotation.set(0.15, 0.75, 0);
    this.heldGroup.add(m);
  }

  setOffhand(id) {
    if (id === this.offId) return;
    this.offId = id;
    for (const c of [...this.offGroup.children]) { this.offGroup.remove(c); c.geometry.dispose(); }
    if (!id) return;
    const m = this.heldMesh(id, 0.32, this.heldMat);
    m.renderOrder = 999;
    m.rotation.set(0, 0.5, 0);
    this.offGroup.add(m);
  }

  // ================================================================= world
  async onState(s) {
    await this.ready;
    if (this.destroyed || !this.T) return;
    this.state = s;
    this.timeState = s.time;
    this.setMode(s.mode, this.mode === null);
    this.setWorldHost(s.mobHost);
    if (!this.world || this.worldId !== s.worldId) {
      if (!this.building || this.worldId !== s.worldId) await this.buildWorld(s);
      return;
    }
    if (this.building) return;
    this.catchUp(s.ops, true);
    this.applyPlayers(s.players);
    this.mobs.applySnapshot(s.mobSnap);
  }

  async buildWorld(s) {
    this.building = true;
    this.worldId = s.worldId;
    this.el.pause.classList.remove('open');
    this.showLoading('Generating terrain…', 0);
    for (const c of this.chunks.values()) for (const m of Object.values(c)) { this.scene.remove(m); m.geometry.dispose(); }
    this.chunks.clear();
    this.dirty.clear();
    this.mobs.clear();
    const world = new World({ size: s.size, height: s.height, seed: s.seed, terrain: s.terrain });
    await world.generate(async (p) => { this.showLoading(p < 1 ? 'Generating terrain…' : 'Lighting the world…', p * 0.6); await tick(); });
    if (this.destroyed || this.worldId !== s.worldId) return;
    this.world = world;
    this.applied = 0;
    // Replay saved edits, then light the whole world once.
    for (const op of this.state.ops) world.applyOp(op);
    this.applied = this.state.ops.length;
    if (this.state.ops.length) world.computeLight();
    const n = s.size / CHUNK;
    let done = 0;
    for (let cx = 0; cx < n; cx++) {
      for (let cz = 0; cz < n; cz++) {
        this.buildChunk(cx, cz);
        if (++done % 6 === 0) { this.showLoading('Building the world…', 0.6 + 0.4 * (done / (n * n))); await tick(); }
        if (this.destroyed || this.worldId !== s.worldId) return;
      }
    }
    this.clouds.position.y = world.H + 16;
    const far = Math.min(230, s.size * 0.95);
    this.fogFar = far;
    this.spawn = world.spawnPoint();
    this.bedSpawn = null;
    this.respawn(false);
    this.building = false;
    this.startSims(this.mobs.authority);
    const pending = this.pendingOps.splice(0);
    this.catchUp(this.state.ops, true);
    for (const { i, op } of pending) if (i === this.applied) { this.applyOp(op, true, true); this.applied++; }
    this.applyPlayers(this.state.players || {});
    this.mobs.applySnapshot(this.state.mobSnap);
    this.el.loading.style.display = 'none';
    this.renderHotbar();
    this.renderStatus();
    this.showPause();
    if (document.hidden) this.ctx.send('visible', { visible: false });
  }

  setWorldHost(id) {
    const mine = id === this.ctx.me;
    if (mine === this.mobs.authority) return;
    this.mobs.setAuthority(mine);
    this.startSims(mine);
  }

  /** The world host runs liquids, falling blocks and redstone for everyone. */
  startSims(on) {
    if (!on || !this.world || this.building) { this.fluids = null; this.redstone = null; return; }
    const commit = (list) => this.commitEdits(list);
    this.fluids = new FluidSim(this.world, commit);
    this.redstone = new Redstone(this.world, commit, {
      entityOn: (x, y, z) => this.entityOn(x, y, z),
      ignite: (x, y, z) => this.ctx.send('ignite', { x, y, z }),
      sound: (name, x, y, z) => this.soundAt(name, x + 0.5, y + 0.5, z + 0.5),
    });
  }

  /** Is a player or mob standing in this cell? (pressure plates) */
  entityOn(x, y, z) {
    const inCell = (p) => p[0] >= x && p[0] < x + 1 && p[2] >= z && p[2] < z + 1 && p[1] >= y - 0.05 && p[1] < y + 0.7;
    if (!this.p.dead && inCell(this.p.pos)) return true;
    for (const r of this.remotes.values()) if (!((r.target.f || 0) & 16) && inCell(r.cur)) return true;
    for (const m of this.mobs.list.values()) if (m.dying === undefined && inCell(m.pos)) return true;
    return false;
  }

  /** Play a sound at a world position (quieter further away). */
  soundAt(name, x, y, z, range = 24, ...extra) {
    const d = Math.hypot(x - this.p.pos[0], y - this.p.pos[1] - 1, z - this.p.pos[2]);
    if (d < range) this.ctx.sound.play(name, Math.max(0.05, 1 - d / range), ...extra);
  }

  catchUp(ops, remesh) {
    for (let i = this.applied; i < ops.length; i++) this.applyOp(ops[i], remesh, false);
    this.applied = Math.max(this.applied, ops.length);
  }

  applyOp(op, remesh, fx) {
    const old = op.t === 'set' ? this.world.get(op.x, op.y, op.z) : 0;
    const changed = this.world.applyOp(op);
    if (remesh) {
      for (const [x, y, z] of changed) this.changed(x, y, z);
    }
    if (fx && op.t === 'set' && changed.length) this.blockFx(op.x, op.y, op.z, old, op.id);
    if (op.t === 'boom') {
      for (const [k, v] of this.litTnt) {
        if ((v.x - op.x) ** 2 + (v.y - op.y) ** 2 + (v.z - op.z) ** 2 <= op.r * op.r + 1) this.unlight(k);
      }
      if (fx) this.explosionFx(op);
    }
  }

  /** A cell changed: remesh, relight, and wake up the world-host simulations around it. */
  changed(x, y, z) {
    this.markDirty(x, y, z);
    // Redstone dust's shape depends on its neighbours (including one block up/down).
    if (y > 0) this.markDirty(x, y - 1, z);
    this.queueLight(x, z);
    if (this.fluids) this.fluids.notify(x, y, z);
    if (this.redstone) this.redstone.notify(x, y, z);
  }

  /** Sounds/particles for a block someone else (or the world host) changed. */
  blockFx(x, y, z, old, id) {
    const near = Math.hypot(x - this.p.pos[0], y - this.p.pos[1], z - this.p.pos[2]) < 24;
    if (!near) return;
    if (isHead(id) || (isHead(old) && !id)) this.soundAt('bc-piston', x, y, z);
    else if (isDoor(id) && isDoor(old) && !doorInfo(id).upper) this.soundAt('bc-door', x, y, z);
    else if ((id === RS.LEVER) !== (old === RS.LEVER) && (old === RS.LEVER_ON || id === RS.LEVER_ON)) this.soundAt('bc-click', x, y, z);
    else if (id === AIR && old && !LIQ[old] && !isHead(old) && BLOCKS[old].solid && BLOCKS[old].falls === undefined) {
      this.soundAt(`bc-break-${SOUND_MAT[old]}`, x, y, z, 20);
      this.spawnParticles(x + 0.5, y + 0.5, z + 0.5, this.atlas.avgColor[old], 8, 3);
    }
  }

  /** Local edit (optimistic) + tell the server. */
  edit(x, y, z, id) {
    if (!this.world.set(x, y, z, id)) return;
    this.changed(x, y, z);
    this.ctx.send('set', { x, y, z, id });
  }

  /** Batch of edits from the world-host simulations (liquids, falling sand, redstone). */
  commitEdits(list) {
    const sent = [];
    for (const [x, y, z, id] of list) {
      if (!this.world.set(x, y, z, id)) continue; // (redstone plays its own sounds here)
      this.changed(x, y, z);
      sent.push([x, y, z, id]);
    }
    // Sent with the next network tick, so liquids + sand + redstone share one message.
    this.outbox = (this.outbox || []).concat(sent);
  }

  /** Send queued world-host edits (≤ 200 per message). */
  flushEdits() {
    if (!this.outbox || !this.outbox.length) return;
    const list = this.outbox;
    this.outbox = [];
    for (let i = 0; i < list.length; i += 200) this.ctx.send('setMany', { list: list.slice(i, i + 200) });
  }

  queueLight(x, z) {
    const b = this.lightBox;
    this.lightBox = b ? [Math.min(b[0], x), Math.max(b[1], x), Math.min(b[2], z), Math.max(b[3], z)] : [x, x, z, z];
  }

  processLight() {
    if (!this.lightBox) return;
    const b = this.lightBox;
    this.lightBox = null;
    const changed = this.world.relight(b[0], b[1], b[2], b[3]);
    if (!changed) return;
    const n = this.world.W / CHUNK;
    // Faces sample light one block out, so pad the changed box by one block.
    const cx0 = Math.max(0, Math.floor((changed[0] - 1) / CHUNK)); const cx1 = Math.min(n - 1, Math.floor((changed[1] + 1) / CHUNK));
    const cz0 = Math.max(0, Math.floor((changed[2] - 1) / CHUNK)); const cz1 = Math.min(n - 1, Math.floor((changed[3] + 1) / CHUNK));
    for (let cx = cx0; cx <= cx1; cx++) for (let cz = cz0; cz <= cz1; cz++) this.dirty.add(`${cx},${cz}`);
  }

  buildChunk(cx, cz) {
    const T = this.T;
    const data = meshChunk(this.world, cx, cz, this.atlas.faces);
    const key = `${cx},${cz}`;
    let c = this.chunks.get(key);
    if (!c) { c = {}; this.chunks.set(key, c); }
    for (const pass of PASSES) {
      const d = data[pass];
      if (c[pass]) { this.scene.remove(c[pass]); c[pass].geometry.dispose(); delete c[pass]; }
      if (!d.indices.length) continue;
      const g = new T.BufferGeometry();
      g.setAttribute('position', new T.BufferAttribute(d.positions, 3));
      g.setAttribute('uv', new T.BufferAttribute(d.uvs, 2));
      g.setAttribute('shade', new T.BufferAttribute(d.shades, 1));
      g.setAttribute('light', new T.BufferAttribute(d.lights, 2));
      g.setIndex(new T.BufferAttribute(d.indices, 1));
      g.computeBoundingSphere();
      const m = new T.Mesh(g, this.mats[pass]);
      m.position.set(cx * CHUNK, 0, cz * CHUNK);
      m.matrixAutoUpdate = false;
      m.updateMatrix();
      if (pass === 'translucent') m.renderOrder = 1;
      this.scene.add(m);
      c[pass] = m;
    }
  }

  markDirty(x, y, z) {
    const n = this.world.W / CHUNK;
    const cx = Math.floor(x / CHUNK); const cz = Math.floor(z / CHUNK);
    const add = (a, b) => { if (a >= 0 && b >= 0 && a < n && b < n) this.dirty.add(`${a},${b}`); };
    add(cx, cz);
    const lx = x - cx * CHUNK; const lz = z - cz * CHUNK;
    if (lx === 0) add(cx - 1, cz);
    if (lx === CHUNK - 1) add(cx + 1, cz);
    if (lz === 0) add(cx, cz - 1);
    if (lz === CHUNK - 1) add(cx, cz + 1);
  }

  processDirty(max = 5) {
    if (!this.dirty.size) return;
    // Closest chunks first, so what you're looking at updates immediately.
    const px = this.p.pos[0] / CHUNK; const pz = this.p.pos[2] / CHUNK;
    const list = [...this.dirty].map((k) => { const [a, b] = k.split(',').map(Number); return [k, a, b, (a + 0.5 - px) ** 2 + (b + 0.5 - pz) ** 2]; })
      .sort((u, v) => u[3] - v[3]);
    let n = 0;
    for (const [key, cx, cz] of list) {
      this.dirty.delete(key);
      this.buildChunk(cx, cz);
      if (++n >= max) break;
    }
  }

  // ================================================================ player
  respawn(announce = true) {
    const p = this.p;
    const bedOk = this.bedSpawn && this.world.get(Math.floor(this.bedSpawn[0]), Math.floor(this.bedSpawn[1]) - 1, Math.floor(this.bedSpawn[2])) === BED;
    p.pos = (bedOk ? this.bedSpawn : this.spawn).slice();
    p.vel = [0, 0, 0];
    p.health = MAX_HEALTH;
    p.food = MAX_FOOD;
    p.air = MAX_AIR;
    p.exhaustion = 0;
    p.dead = false;
    p.airY = null;
    p.fly = false;
    this.bowT = 0;
    this.shieldUp = false;
    this.atkT = 10;
    let guard = 0;
    while (phys.overlaps(this.world, p.pos[0], p.pos[1], p.pos[2]) && guard++ < 100) p.pos[1] += 1;
    this.el.death.classList.remove('open');
    this.renderStatus();
    if (announce) this.lock();
  }

  setMode(mode, silent) {
    if (mode !== 'creative' && mode !== 'survival') mode = 'creative';
    if (mode === this.mode) return;
    this.mode = mode;
    if (mode === 'survival') this.p.fly = false;
    if (this.world) {
      this.renderHotbar();
      this.renderStatus();
    }
    if (!silent) this.toast(mode === 'creative' ? '🎨 Creative mode' : '⛏️ Survival mode');
  }

  hotbar() { return this.hotbars[this.mode || 'creative']; }

  heldThing() {
    const id = this.hotbar()[this.sel];
    if (!id) return 0;
    if (this.mode === 'survival' && !(this.inv.get(id) > 0)) return 0;
    return id;
  }

  /** What's in your off-hand (left hand). A survival item has to still be in your inventory. */
  offhandThing() {
    const id = this.offhands[this.mode || 'creative'];
    if (!id) return 0;
    if (this.mode === 'survival' && !(this.inv.get(id) > 0)) return 0;
    if (this.mode === 'survival' && id === this.heldThing() && (this.inv.get(id) || 0) < 2 && !stackable(id)) return 0;
    return id;
  }

  /** F: swap the item in your hand with your off-hand. */
  swapHands() {
    const bar = this.hotbar();
    const m = this.mode || 'creative';
    const a = bar[this.sel] || null;
    bar[this.sel] = this.offhands[m] || null;
    this.offhands[m] = a;
    this.renderHotbar();
    this.ctx.sound.play('bc-whoosh');
  }

  /** Total armor points (each is half a chestplate icon; 20 = full diamond). */
  armorPoints() {
    if (this.mode !== 'survival') return 0;
    return this.armor.reduce((n, id) => n + (ITEMS[id] ? ITEMS[id].armor : 0), 0);
  }

  /** Put on armor from your inventory (swapping out what's in that slot). */
  equip(id) {
    const it = ITEMS[id];
    if (!it || it.kind !== 'armor' || this.mode !== 'survival') return false;
    const slot = it.slot;
    const wearLeft = this.wear.get(id) ?? it.uses;
    this.useItem(id);
    if (this.armor[slot]) this.unequip(slot, true);
    this.armor[slot] = id;
    this.armorWear[slot] = wearLeft;
    this.ctx.sound.play('bc-armor');
    this.renderStatus();
    return true;
  }

  unequip(slot, quiet = false) {
    const id = this.armor[slot];
    if (!id) return;
    this.armor[slot] = 0;
    this.addItem(id, 1, true);
    this.wear.set(id, this.armorWear[slot]);
    if (!quiet) this.ctx.sound.play('bc-armor');
    this.renderStatus();
    this.renderHotbar();
  }

  select(i) {
    this.sel = i;
    this.renderHotbar();
    const id = this.heldThing();
    if (id) this.toast(nameOf(id), 1200);
  }

  addItem(id, n = 1, quiet = false) {
    if (!id || n <= 0) return;
    if (this.mode === 'creative') return;
    this.inv.set(id, (this.inv.get(id) || 0) + n);
    if (ITEMS[id] && ITEMS[id].uses && !this.wear.has(id)) this.wear.set(id, ITEMS[id].uses);
    const bar = this.hotbars.survival;
    if (!bar.includes(id) && this.offhands.survival !== id && !(ITEMS[id] && ITEMS[id].kind === 'armor')) {
      const free = bar.indexOf(null);
      if (free !== -1) bar[free] = id;
    }
    if (!quiet) this.ctx.sound.play('bc-pop');
    this.renderHotbar();
    if (this.invOpen) this.renderInventory();
  }

  useItem(id, n = 1) {
    const left = (this.inv.get(id) || 0) - n;
    if (left > 0) this.inv.set(id, left);
    else {
      this.inv.delete(id);
      this.wear.delete(id);
      this.hotbars.survival = this.hotbars.survival.map((x) => (x === id ? null : x));
      if (this.offhands.survival === id) this.offhands.survival = null;
    }
    this.renderHotbar();
  }

  /** Wear down a tool / bow / shield by one use. */
  wearTool(id, n = 1) {
    if (this.mode !== 'survival' || !ITEMS[id] || !ITEMS[id].uses) return;
    if (n > 1) { for (let i = 0; i < n; i++) this.wearTool(id); return; }
    const left = (this.wear.get(id) ?? ITEMS[id].uses) - 1;
    if (left > 0) { this.wear.set(id, left); this.renderHotbar(); return; }
    this.ctx.sound.play('bc-break');
    this.toast(`💥 Your ${ITEMS[id].name} broke!`);
    this.wear.delete(id);
    this.useItem(id);
    if (this.inv.get(id)) this.wear.set(id, ITEMS[id].uses);
  }

  /** Your shield, if you're holding one in either hand. */
  shieldId() {
    if (ITEMS[this.offhandThing()] && ITEMS[this.offhandThing()].kind === 'shield') return this.offhandThing();
    if (ITEMS[this.heldThing()] && ITEMS[this.heldThing()].kind === 'shield') return this.heldThing();
    return 0;
  }

  /** Give items to a player as drops at `pos`: me directly, or via the server (mob drops from the world host). */
  giveTo(playerId, items, pos) {
    if (playerId === this.ctx.me) items.forEach(([id, n]) => this.dropItem(id, n, pos));
    else this.ctx.send('give', { to: playerId, items, pos: pos && pos.map((v) => Math.round(v * 100) / 100) });
  }

  exhaust(amount) {
    if (this.mode !== 'survival') return;
    const p = this.p;
    p.exhaustion += amount;
    while (p.exhaustion >= 4) {
      p.exhaustion -= 4;
      p.food = Math.max(0, p.food - 1);
      this.renderStatus();
    }
  }

  /** Are you holding up a shield toward `dir` (the direction the hit travels)? */
  blocking(dir) {
    if (!this.shieldUp || !dir) return false;
    const look = this.look();
    const len = Math.hypot(dir[0], dir[2]) || 1;
    // The attacker is in front of you if the hit travels against where you look.
    return -(dir[0] * look[0] + dir[2] * look[2]) / len > 0.1;
  }

  damage(amount, cause, dir, knock = 0, info = {}) {
    const p = this.p;
    if (p.dead) return;
    const always = ['kill', 'smite', 'void'].includes(cause);
    if (this.mode === 'creative' && !always) return;
    if (p.hurtT > 0 && !always && cause !== 'lava') return; // brief invulnerability after a hit
    if (ARMOR_HELPS.has(cause) && this.blocking(dir)) {
      // A raised shield stops the hit completely (explosions get through a little).
      this.ctx.sound.play('bc-shield');
      const sh = this.shieldId();
      this.wearTool(sh, Math.max(1, Math.floor(amount / 2)));
      p.hurtT = 0.25;
      if (dir) { p.vel[0] += dir[0] * knock * 0.3; p.vel[2] += dir[2] * knock * 0.3; }
      if (cause !== 'tnt' && cause !== 'creeper') return;
      amount = Math.ceil(amount * 0.25);
    }
    p.hurtT = 0.5;
    if (p.sleeping) { p.sleeping = false; this.el.sleep.classList.remove('on'); this.ctx.send('wake', {}); }
    if (dir && knock) {
      p.vel[0] += dir[0] * knock;
      p.vel[1] = Math.max(p.vel[1], (dir[1] || 0.4) * knock * 0.6);
      p.vel[2] += dir[2] * knock;
      p.fly = false;
    }
    // Armor soaks up to 80% of the damage, and wears down as it does.
    if (ARMOR_HELPS.has(cause)) {
      const pts = this.armorPoints();
      if (pts) {
        amount *= 1 - Math.min(20, pts) / 25;
        const wear = Math.max(1, Math.floor(amount / 4));
        this.armor.forEach((id, slot) => {
          if (!id) return;
          this.armorWear[slot] -= wear;
          if (this.armorWear[slot] <= 0) {
            this.armor[slot] = 0;
            this.ctx.sound.play('bc-break-metal');
            this.toast(`💥 Your ${ITEMS[id].name} broke!`);
          }
        });
      }
    }
    // Keep half-hearts precise but don't lose fractions forever.
    amount = Math.round(amount * 2) / 2;
    if (amount <= 0) { this.renderStatus(); return; }
    p.health = Math.max(0, p.health - amount);
    this.exhaust(0.3);
    this.ctx.sound.play('bc-hurt');
    this.flash();
    // Tilt the camera away from the hit, like Minecraft.
    const look = this.look();
    this.hurtTilt = dir ? Math.sign(dir[0] * look[2] - dir[2] * look[0]) || 1 : (Math.random() < 0.5 ? -1 : 1);
    this.hurtTiltT = 1;
    this.renderStatus();
    if (p.health <= 0) this.die(cause, info.byName);
  }

  die(cause, byName) {
    const p = this.p;
    p.dead = true;
    p.sleeping = false;
    this.shieldUp = false;
    this.bowT = 0;
    this.el.sleep.classList.remove('on');
    this.ctx.send('died', { cause, byName: byName || undefined });
    const lose = this.mode === 'survival' && this.state && this.state.keepInventory === false;
    if (lose) {
      // Everything spills on the ground where you died — run back to get it!
      const at = [p.pos[0], p.pos[1] + 1, p.pos[2]];
      for (const [id, n] of this.inv) this.dropItem(id, n, at, true);
      this.armor.forEach((id) => { if (id) this.dropItem(id, 1, at, true); });
      this.inv.clear();
      this.wear.clear();
      this.armor = [0, 0, 0, 0];
      this.hotbars.survival = Array(9).fill(null);
      this.offhands.survival = null;
      this.renderHotbar();
    }
    if (document.pointerLockElement) document.exitPointerLock();
    const h = this.h;
    const text = cause === 'player' && byName ? `You were slain by ${byName}` : cause === 'bow' && byName ? `You were shot by ${byName}` : DEATH_TEXT[cause] || 'You died';
    this.el.death.replaceChildren(h('div.bc-panel.bc-death-panel',
      h('h2', '💀 You died!'),
      h('p', text),
      lose && h('p.hint', 'Your stuff fell on the ground where you died. Go get it back!'),
      h('button.btn.btn-primary.btn-lg', { onclick: () => this.respawn(true) }, 'Respawn')));
    this.el.death.classList.add('open');
  }

  flash() {
    const el = this.el.hurt;
    el.classList.remove('on');
    void el.offsetWidth;
    el.classList.add('on');
  }

  eye() {
    const p = this.p;
    return [p.pos[0], p.pos[1] + (p.sneak && !p.fly ? phys.SNEAK_EYE : phys.EYE), p.pos[2]];
  }

  look() {
    const { yaw, pitch } = this.p;
    return [-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)];
  }

  isNight() {
    const f = this.dayFraction();
    return f > 0.52 && f < 0.97;
  }

  brightness(x, y, z) {
    return brightnessAt(this.world, x, y, z, this.light || 1);
  }

  // ================================================================= input
  keyDown(e) {
    if (this.destroyed || this.chatOpen) return;
    const t = document.activeElement;
    if (t && t !== this.canvas && /INPUT|TEXTAREA|SELECT/.test(t.tagName)) return;
    if (!this.locked) {
      if (this.invOpen && (e.code === 'KeyE' || e.code === 'Escape')) {
        e.preventDefault();
        e.stopPropagation();
        this.closeInventory(e.code === 'KeyE');
      }
      return;
    }
    const code = e.code;
    const stop = () => { e.preventDefault(); e.stopPropagation(); };
    if (code === 'KeyT' || code === 'Slash' || code === 'Enter') {
      stop();
      this.openChat(code === 'Slash' ? '/' : '');
      return;
    }
    if (code === 'KeyE') { stop(); this.openInventory(); return; }
    if (code === 'KeyF' && !e.repeat) { stop(); this.swapHands(); return; }
    if (/^Digit[1-9]$/.test(code)) this.select(Number(code.slice(5)) - 1);
    if (code === 'F3') this.debugOn = !this.debugOn;
    if (code === 'Space' && !e.repeat) {
      const now = performance.now();
      if (this.mode === 'creative' && now - (this.lastSpace || 0) < 280) {
        this.p.fly = !this.p.fly;
        this.p.vel[1] = 0;
        this.toast(this.p.fly ? '🕊️ Flying' : 'Walking', 900);
        this.lastSpace = 0;
      } else {
        this.lastSpace = now;
      }
    }
    this.keys.add(code);
    stop();
  }

  mouseDown(e) {
    if (!this.locked) return;
    e.preventDefault();
    if (e.button === 0) { this.mouse.left = true; this.leftClick = true; }
    if (e.button === 2) { this.mouse.right = true; this.rightClick = true; }
    if (e.button === 1 && this.target && this.mode === 'creative') {
      this.hotbar()[this.sel] = this.target.id;
      this.renderHotbar();
      this.toast(nameOf(this.target.id), 1000);
    }
  }

  // ================================================================ update
  loop() {
    if (this.destroyed) return;
    this.raf = requestAnimationFrame(() => this.loop());
    const now = performance.now();
    const dt = Math.min(0.05, (now - (this.last || now)) / 1000);
    this.last = now;
    this.fps = this.fps * 0.95 + (dt ? 1 / dt : 60) * 0.05;
    if (!this.world || this.building) return;
    this.updatePlayer(dt);
    this.interact(dt);
    if (this.fluids) this.fluids.tick(dt);
    if (this.redstone) this.redstone.tick(dt);
    this.uniforms.time.value = now / 1000;
    this.processLight();
    this.processDirty();
    this.updateSky();
    this.updateRemotes(dt);
    this.mobs.update(dt);
    this.updateParticles(dt);
    this.updateDrops(dt);
    this.updateArrows(dt);
    this.updateTnt(now);
    this.updateHud(dt);
    if (this.touchUi) this.touchUi.update();
    this.network(dt);
    this.renderer.render(this.scene, this.camera);
  }

  updatePlayer(dt) {
    const p = this.p;
    const w = this.world;
    const k = this.keys;
    if (p.dead) return;
    p.hurtT = Math.max(0, p.hurtT - dt);
    const active = this.active && !p.sleeping;
    let fwd = active ? (k.has('KeyW') ? 1 : 0) - (k.has('KeyS') ? 1 : 0) : 0;
    let str = active ? (k.has('KeyD') ? 1 : 0) - (k.has('KeyA') ? 1 : 0) : 0;
    if (active && this.touch) { fwd += this.touchMove[1]; str += this.touchMove[0]; }
    const jump = active && k.has('Space');
    const shift = active && (k.has('ShiftLeft') || k.has('ShiftRight') || (this.touch && this.touchSneak));
    const tooHungry = this.mode === 'survival' && p.food <= 6;
    const sprint = active && !tooHungry && (k.has('ControlLeft') || k.has('ControlRight') || k.has('KeyR') || (this.touch && Math.hypot(fwd, str) > 0.95));
    if (this.mode !== 'creative') p.fly = false;

    const feet = w.get(Math.floor(p.pos[0]), Math.floor(p.pos[1] + 0.2), Math.floor(p.pos[2]));
    const body = w.get(Math.floor(p.pos[0]), Math.floor(p.pos[1] + 1.1), Math.floor(p.pos[2]));
    const eyeCell = this.eye().map(Math.floor);
    const head = w.get(eyeCell[0], eyeCell[1], eyeCell[2]);
    const wasWater = p.water;
    p.water = LIQ[feet] === 'water' || LIQ[body] === 'water';
    p.lava = LIQ[feet] === 'lava' || LIQ[body] === 'lava';
    if (p.water && !wasWater && p.vel[1] < -6) this.ctx.sound.play('bc-splash');
    const liquid = p.water || p.lava;
    p.sneak = shift && !p.fly && !liquid;

    const slowed = this.shieldUp || this.bowT > 0; // raising a shield or drawing a bow slows you right down
    const sprinting = sprint && !slowed;
    p.sprinting = sprinting && (fwd > 0 || (this.touch && Math.hypot(fwd, str) > 0.95));
    const speed = p.fly ? (sprint ? 21 : 10.9) : p.lava ? 1.2 : p.water ? 2.6 : p.sneak || slowed ? 1.3 : sprinting ? 5.8 : 4.3;
    const sy = Math.sin(p.yaw); const cy = Math.cos(p.yaw);
    let wx = -sy * fwd + cy * str;
    let wz = -cy * fwd - sy * str;
    const len = Math.hypot(wx, wz);
    if (len > 0) { const m = Math.min(1, len); wx = (wx / len) * speed * m; wz = (wz / len) * speed * m; }
    const accel = p.onGround || p.fly ? 16 : liquid ? 6 : 4;
    const a = Math.min(1, accel * dt);
    p.vel[0] += (wx - p.vel[0]) * a;
    p.vel[2] += (wz - p.vel[2]) * a;

    if (p.fly) {
      const target = jump ? speed : shift ? -speed : 0;
      p.vel[1] += (target - p.vel[1]) * Math.min(1, 10 * dt);
    } else if (liquid) {
      p.vel[1] -= (p.lava ? 4 : 7) * dt;
      if (jump) p.vel[1] = Math.min(p.vel[1] + 24 * dt, p.lava ? 2 : 4);
      p.vel[1] = Math.max(p.vel[1], p.lava ? -1.5 : -3.5);
    } else {
      p.vel[1] = Math.max(p.vel[1] - 28 * dt, -60);
      if (jump && p.onGround) { p.vel[1] = 8.6; this.exhaust(sprint ? 0.2 : 0.05); }
    }

    // Sneaking stops you walking off edges.
    const before = p.pos.slice();
    const h = p.sneak ? phys.SNEAK_HEIGHT : phys.HEIGHT;
    const res = phys.step(w, p.pos, p.vel, dt, h);
    if (p.sneak && p.onGround && !res.onGround && !jump) {
      const supported = (x, z) => phys.overlaps(w, x, before[1] - 0.1, z, 0.1);
      if (!supported(p.pos[0], before[2])) { p.pos[0] = before[0]; p.vel[0] = 0; }
      if (!supported(p.pos[0], p.pos[2])) { p.pos[2] = before[2]; p.vel[2] = 0; }
      p.pos[1] = before[1];
      p.vel[1] = 0;
      res.onGround = true;
    }
    const landed = res.onGround && !p.onGround;
    p.onGround = res.onGround;
    if (p.fly && p.onGround && !jump && p.vel[1] <= 0) p.fly = false;
    const moved = Math.hypot(p.pos[0] - before[0], p.pos[2] - before[2]);
    if (sprinting && moved) this.exhaust(moved * 0.1);

    // Fall damage
    if (p.onGround || liquid || p.fly) {
      if (landed && p.airY !== null && this.mode === 'survival' && !liquid) {
        const fell = p.airY - p.pos[1];
        if (fell > 3.4) this.damage(Math.floor(fell - 3), 'fall');
      }
      p.airY = null;
    } else {
      p.airY = p.airY === null ? p.pos[1] : Math.max(p.airY, p.pos[1]);
    }
    if (p.pos[1] < -24) this.damage(999, 'void');

    // Lava burns, water drowns
    if (p.lava && this.mode === 'survival') {
      p.lavaT = (p.lavaT || 0) - dt;
      if (p.lavaT <= 0) { p.lavaT = 0.5; this.damage(4, 'lava'); this.ctx.sound.play('bc-sizzle'); }
    }
    if (LIQ[head] === 'water' && this.mode === 'survival') {
      p.air -= dt;
      if (p.air < 0) { p.air = 0; p.drownT = (p.drownT || 0) - dt; if (p.drownT <= 0) { p.drownT = 1; this.damage(2, 'drown'); } }
    } else {
      p.air = Math.min(MAX_AIR, p.air + dt * 4);
    }

    // Footsteps (the sound depends on what you're walking on)
    if (p.onGround && !p.fly) {
      p.stepDist += moved;
      this.walkDist += moved;
      if (p.stepDist > (p.sneak ? 1.2 : 2.1)) {
        p.stepDist = 0;
        const under = w.get(Math.floor(p.pos[0]), Math.floor(p.pos[1] - 0.2), Math.floor(p.pos[2]));
        if (under) this.ctx.sound.play(`bc-step-${SOUND_MAT[under]}`, p.sneak ? 0.4 : 1);
      }
    }
    // Hunger: heal when well fed, starve when empty
    if (this.mode === 'survival') {
      p.regen += dt;
      if (p.food >= 18 && p.health < MAX_HEALTH && p.regen > 2.5) {
        p.regen = 0; p.health += 1; this.exhaust(3); this.renderStatus();
      } else if (p.food === 0 && p.regen > 4) {
        p.regen = 0;
        if (p.health > 2) this.damage(1, 'starve');
      }
      p.idleHunger = (p.idleHunger || 0) + dt;
      if (p.idleHunger > 8) { p.idleHunger = 0; this.exhaust(0.6); }
    }

    // Camera: shake, view bobbing while walking, and a tilt when you get hurt
    const eye = this.eye();
    this.shake = Math.max(0, this.shake - dt * 1.8);
    const s = this.shake * 0.35;
    const walking = p.onGround && !p.fly ? Math.min(1, Math.hypot(p.vel[0], p.vel[2]) / 4.3) : 0;
    this.bobAmt = (this.bobAmt || 0) + (walking - (this.bobAmt || 0)) * Math.min(1, dt * 10);
    const bobOn = this.prefs.bob !== false ? this.bobAmt : 0;
    const ph = this.walkDist * Math.PI / 2.1;
    const bobY = Math.abs(Math.sin(ph)) * 0.06 * bobOn;
    const bobX = Math.cos(ph) * 0.035 * bobOn;
    const right = [Math.cos(p.yaw), 0, -Math.sin(p.yaw)];
    this.camera.position.set(
      eye[0] + right[0] * bobX + (Math.random() - 0.5) * s,
      eye[1] + bobY + (Math.random() - 0.5) * s,
      eye[2] + right[2] * bobX + (Math.random() - 0.5) * s);
    this.hurtTiltT = Math.max(0, (this.hurtTiltT || 0) - dt * 3);
    const tilt = Math.sin((this.hurtTiltT || 0) * Math.PI) * 0.14 * (this.hurtTilt || 1) * (this.hurtTiltT > 0 ? 1 : 0);
    this.camera.rotation.set(p.pitch, p.yaw, tilt + Math.sin(ph) * 0.006 * bobOn);
    const draw = this.bowT > 0 ? Math.min(1, this.bowT) : 0;
    const wantFov = this.prefs.fov * (p.sprinting ? 1.1 : 1) * (1 - draw * 0.15);
    if (Math.abs(this.camera.fov - wantFov) > 0.1) {
      this.camera.fov += (wantFov - this.camera.fov) * Math.min(1, dt * 8);
      this.camera.updateProjectionMatrix();
    }
    // Held item bob + swing (and the bow pulled back / shield raised)
    this.setHeld(this.heldThing());
    this.setOffhand(this.offhandThing());
    this.swingT = Math.max(0, this.swingT - dt * 4);
    const bob = Math.sin(ph) * 0.012 * bobOn;
    const sw = Math.sin(this.swingT * Math.PI);
    const pull = draw ? 0.08 + draw * 0.1 : 0;
    const usingShieldInHand = this.shieldUp && ITEMS[this.heldThing()] && ITEMS[this.heldThing()].kind === 'shield';
    this.heldGroup.position.set(0.56 - sw * 0.15 - (draw ? 0.28 : 0) - (usingShieldInHand ? 0.3 : 0), -0.46 + bob - sw * 0.1 + (draw ? 0.12 : 0) + (usingShieldInHand ? 0.12 : 0), -0.85 - sw * 0.1 + pull);
    this.heldGroup.rotation.set(-sw * 0.9, draw ? 0.5 : 0, draw ? -0.4 : 0);
    const raised = this.shieldUp && !usingShieldInHand;
    this.offGroup.position.set(raised ? -0.3 : -0.6, raised ? -0.32 : -0.5 + bob, raised ? -0.6 : -0.8);
    this.offGroup.rotation.set(0, raised ? 0.15 : 0, 0);
    const lit = this.brightness(eye[0], eye[1], eye[2]);
    this.heldMat.color.setScalar(lit);
    this.armMat.color.setRGB(0.886 * lit, 0.706 * lit, 0.549 * lit);
  }

  swing() {
    this.swingT = 1;
    this.swingCount = (this.swingCount + 1) & 1023;
  }

  interact(dt) {
    const w = this.world;
    const p = this.p;
    const eye = this.eye();
    const dir = this.look();
    const reach = REACH[this.mode];
    const can = this.active && !p.dead && !p.sleeping;
    const hit = can ? phys.raycast(w, eye, dir, reach) : null;
    this.target = hit;
    this.highlight.visible = Boolean(hit);
    if (hit) this.highlight.position.set(hit.pos[0] + 0.5, hit.pos[1] + 0.5, hit.pos[2] + 0.5);
    const held = this.heldThing();
    const item = ITEMS[held];
    this.atkT += dt;

    // Hold right click: draw a bow, or raise a shield.
    const bowHeld = item && item.kind === 'bow';
    const hasArrow = this.mode === 'creative' || this.inv.get(144) > 0;
    if (bowHeld && can && this.mouse.right && hasArrow) {
      if (!this.bowT) this.ctx.sound.play('bc-draw');
      this.bowT += dt;
    } else {
      if (this.bowT > 0 && bowHeld && can) this.fireBow();
      this.bowT = 0;
    }
    const shield = this.shieldId();
    const mainUse = held && held !== shield && !bowHeld && (!isItem(held) || (item && (item.places || item.kind === 'food' || item.kind === 'armor')));
    this.shieldUp = Boolean(shield) && can && this.mouse.right && !bowHeld && !mainUse && !this.rightUsed;

    if (this.leftClick) {
      this.leftClick = false;
      if (can) {
        const mob = this.mobs.pick(eye, dir, hit ? hit.dist : reach);
        const victim = !mob && this.mode === 'survival' && this.state && this.state.pvp ? this.pickPlayer(eye, dir, hit ? hit.dist : reach) : null;
        if (mob || victim) {
          this.attack(mob, victim, held, dir);
          this.mouse.left = false;
        } else {
          this.swing();
          if (!hit) { this.atkT = 0; this.ctx.sound.play('bc-whoosh', 0.6); }
          if (hit && hit.id === TNT) {
            this.ctx.send('ignite', { x: hit.pos[0], y: hit.pos[1], z: hit.pos[2] });
            this.mouse.left = false;
          } else if (hit && this.mode === 'creative') {
            this.breakBlock(hit, held);
            this.repeatT = 0.28;
          }
        }
      }
    } else if (this.mouse.left && hit && can) {
      if (this.mode === 'creative') {
        this.repeatT -= dt;
        if (this.repeatT <= 0) { this.breakBlock(hit, held); this.repeatT = 0.22; this.swing(); }
      } else {
        const key = hit.pos.join(',');
        if (key !== this.mineKey) { this.mineKey = key; this.mineProgress = 0; this.digT = 0; }
        let time = mineTime(hit.id, held);
        // Like Minecraft: mining while jumping/falling or with your head underwater is 5× slower.
        if (!p.onGround && !p.fly) time *= 5;
        if (LIQ[w.get(Math.floor(eye[0]), Math.floor(eye[1]), Math.floor(eye[2]))] === 'water') time *= 5;
        if (Number.isFinite(time)) {
          this.mineProgress += dt / Math.max(0.05, time);
          this.digT -= dt;
          if (this.digT <= 0) {
            this.digT = 0.25;
            this.ctx.sound.play(`bc-dig-${SOUND_MAT[hit.id]}`, 0.8);
            this.swing();
            this.spawnParticles(hit.pos[0] + 0.5, hit.pos[1] + 0.5, hit.pos[2] + 0.5, this.atlas.avgColor[hit.id], 2, 2);
          }
          if (this.mineProgress >= 1) { this.breakBlock(hit, held); this.mineProgress = 0; this.mineKey = null; }
        }
      }
    }
    if (!this.mouse.left || !hit) { this.mineProgress = 0; this.mineKey = null; }
    // Cracks on the block you're mining
    const stage = Math.min(9, Math.floor((this.mineProgress || 0) * 10));
    this.crack.visible = Boolean(hit && this.mineProgress > 0);
    if (this.crack.visible) {
      this.crack.position.set(hit.pos[0] + 0.5, hit.pos[1] + 0.5, hit.pos[2] + 0.5);
      this.crack.material.map.offset.x = stage / 10;
    }

    if (this.rightClick) {
      this.rightClick = false;
      this.rightUsed = can ? Boolean(this.use(hit, held)) : false;
      this.placeT = 0.28;
    } else if (this.mouse.right && can && !this.shieldUp && !bowHeld && (!isItem(held) || (item && item.places))) {
      this.placeT -= dt;
      if (this.placeT <= 0) { this.use(hit, held, true); this.placeT = 0.22; }
    }
    if (!this.mouse.right) this.rightUsed = false;
  }

  /** How charged your next hit is (0–1). Full strength needs 1/attack-speed seconds since the last swing. */
  attackCharge() {
    const item = ITEMS[this.heldThing()];
    const speed = item && item.atkSpeed ? item.atkSpeed : HAND_SPEED;
    return clamp(this.atkT * speed, 0, 1);
  }

  /**
   * Melee hit (Minecraft 1.9+ rules): damage scales with how charged the swing is; falling onto a target
   * with a full swing is a critical hit (×1.5); sprint-hits knock further; a full sword swing on the
   * ground sweeps mobs next to the target.
   */
  attack(mob, victim, held, dir) {
    const p = this.p;
    const item = ITEMS[held];
    const base = item && item.damage ? item.damage : 1;
    const charge = this.attackCharge();
    this.atkT = 0;
    this.swing();
    let dmg = base * (0.2 + charge * charge * 0.8);
    const crit = charge > 0.9 && !p.onGround && p.vel[1] < 0 && !p.water && !p.fly && !p.lava;
    if (crit) dmg *= 1.5;
    const sprintHit = charge > 0.9 && p.sprinting;
    const knock = (sprintHit ? 1.6 : 0.8) * (0.4 + charge * 0.6);
    const len = Math.hypot(dir[0], dir[2]) || 1;
    const kdir = [dir[0] / len, 0, dir[2] / len];
    dmg = Math.round(dmg * 10) / 10;
    let at;
    if (mob) {
      const m = this.mobs.list.get(mob.id);
      at = m ? [m.pos[0], m.pos[1] + 0.8, m.pos[2]] : null;
      this.hitMob(mob.id, dmg, kdir, knock);
      // Sweep attack
      if (item && item.tool === 'sword' && charge > 0.9 && p.onGround && !p.sprinting && !crit && m) {
        const others = this.mobs.near(m.pos, 1.8, mob.id);
        for (const o of others) this.hitMob(o.id, 1 + Math.floor(base * 0.25), kdir, 0.5);
        this.ctx.sound.play('bc-sweep');
        this.spawnParticles(m.pos[0] + kdir[0] * 0.3, m.pos[1] + 1, m.pos[2] + kdir[2] * 0.3, [0.92, 0.92, 0.92], 10, 4);
      }
    } else if (victim) {
      const r = this.remotes.get(victim);
      at = r ? [r.cur[0], r.cur[1] + 1, r.cur[2]] : null;
      this.ctx.send('attack', { target: victim, dmg, knock, crit });
    }
    this.ctx.sound.play(crit ? 'bc-crit' : charge > 0.85 ? 'bc-hit' : 'bc-weak');
    if (at) {
      if (crit) this.spawnParticles(at[0], at[1], at[2], [1, 0.95, 0.55], 14, 4);
      // little dark-red "damage" puffs, more for bigger hits
      this.spawnParticles(at[0], at[1], at[2], [0.45, 0.05, 0.05], Math.min(10, Math.ceil(dmg)), 2.2);
    }
    if (item && item.kind === 'tool') this.wearTool(held, item.tool === 'sword' ? 1 : 2);
    this.exhaust(0.1);
  }

  hitMob(id, dmg, dir, knock) {
    if (this.mobs.authority) this.mobs.hit(id, dmg, dir, this.ctx.me, knock);
    else this.ctx.send('hitMob', { id, dmg, dir, knock });
  }

  /** Let go of a drawn bow: the longer you pulled, the faster and harder the arrow. */
  fireBow() {
    const t = this.bowT;
    const power = Math.min(1, (t * t + 2 * t) / 3);
    if (power < 0.1) return;
    const dir = this.look();
    const eye = this.eye();
    const from = [eye[0] + dir[0] * 0.4, eye[1] - 0.1 + dir[1] * 0.4, eye[2] + dir[2] * 0.4];
    const speed = 42 * power;
    const vel = dir.map((n) => n * speed);
    const crit = power >= 1;
    const dmg = Math.round(2 + 7 * power) + (crit ? Math.floor(Math.random() * 3) : 0);
    this.shootArrow(from, vel, { owner: 'me', dmg, crit });
    this.ctx.send('arrow', { p: from.map((n) => Math.round(n * 100) / 100), v: vel.map((n) => Math.round(n * 100) / 100) });
    if (this.mode === 'survival') this.useItem(144);
    this.wearTool(this.heldThing());
    this.ctx.sound.play('bc-bow');
    this.swing();
  }

  pickPlayer(eye, dir, maxDist) {
    let best = null; let bestD = maxDist;
    for (const [id, r] of this.remotes) {
      const [x, y, z] = r.cur;
      const d = phys.rayBox(eye, dir, [x - 0.35, y, z - 0.35], [x + 0.35, y + 1.85, z + 0.35]);
      if (d !== null && d < bestD) { best = id; bestD = d; }
    }
    return best;
  }

  breakBlock(hit, held) {
    const [x, y, z] = hit.pos;
    const w = this.world;
    const id = w.get(x, y, z);
    if (!id) return;
    const survival = this.mode === 'survival';
    const at = [x + 0.5, y + 0.4, z + 0.5];
    // Two-block things come apart together.
    if (isDoor(id)) {
      const other = doorInfo(id).upper ? y - 1 : y + 1;
      if (isDoor(w.get(x, other, z))) this.edit(x, other, z, AIR);
      if (survival) this.dropItem(218, 1, at);
    }
    if (isHead(id)) {
      const [dx, dy, dz] = DIR6[headFacing(id)];
      const base = w.get(x - dx, y - dy, z - dz);
      if (isPiston(base)) { this.edit(x - dx, y - dy, z - dz, AIR); if (survival) this.dropItem(BLOCKS[base].drop, 1, at); }
    }
    if (isPiston(id)) {
      const [dx, dy, dz] = DIR6[pistonFacing(id)];
      if (isHead(w.get(x + dx, y + dy, z + dz))) this.edit(x + dx, y + dy, z + dz, AIR);
    }
    this.edit(x, y, z, AIR);
    this.ctx.sound.play(`bc-break-${SOUND_MAT[id]}`);
    this.spawnParticles(x + 0.5, y + 0.5, z + 0.5, this.atlas.avgColor[id], 14, 3.5);
    // Torches, redstone, levers, doors… resting on this block pop off too.
    const above = w.get(x, y + 1, z);
    if (SUPPORTED[above] || (isDoor(above) && !doorInfo(above).upper)) {
      if (isDoor(above)) { this.edit(x, y + 2, z, AIR); if (survival) this.dropItem(218, 1, [x + 0.5, y + 1.4, z + 0.5]); } else if (survival) {
        for (const [d, n] of dropsFor(above, 0)) this.dropItem(d, n, [x + 0.5, y + 1.3, z + 0.5]);
      }
      this.edit(x, y + 1, z, AIR);
    }
    if (survival) {
      if (!isDoor(id)) for (const [d, n] of dropsFor(id, held)) this.dropItem(d, n, at);
      const tool = ITEMS[held];
      if (tool && tool.kind === 'tool' && BLOCKS[id].hardness > 0) this.wearTool(held, tool.tool === 'sword' ? 2 : 1);
      this.exhaust(0.005);
    }
  }

  /** Blocks you can right-click to use. */
  interactive(id) {
    return id === BED || id === RS.LEVER || id === RS.LEVER_ON || id === RS.BUTTON || id === RS.BUTTON_ON || isDoor(id) || id === 34 || id === 35;
  }

  /** Which DIR4 way are you looking? */
  lookDir4() {
    const l = this.look();
    let best = 0; let bd = -Infinity;
    DIR4.forEach(([dx, dz], i) => { const d = dx * l[0] + dz * l[2]; if (d > bd) { bd = d; best = i; } });
    return best;
  }

  /**
   * Right click: use a block (lever, button, door, bed, crafting table), eat, put on armor, or place a block.
   * Returns true if something happened.
   */
  use(hit, held, repeat = false) {
    const w = this.world;
    const p = this.p;
    if (hit && !p.sneak && !repeat && this.interactive(hit.id)) {
      const id = hit.id;
      const [x, y, z] = hit.pos;
      this.swing();
      if (id === BED) this.sleep(hit.pos);
      else if (id === RS.LEVER || id === RS.LEVER_ON) { this.edit(x, y, z, id === RS.LEVER ? RS.LEVER_ON : RS.LEVER); this.ctx.sound.play('bc-click'); } else if (id === RS.BUTTON) { this.edit(x, y, z, RS.BUTTON_ON); this.ctx.sound.play('bc-click'); } else if (isDoor(id)) {
        const { dir, open, upper } = doorInfo(id);
        const by = upper ? y - 1 : y;
        this.edit(x, by, z, doorId(dir, !open, 0));
        if (isDoor(w.get(x, by + 1, z))) this.edit(x, by + 1, z, doorId(dir, !open, 1));
        this.ctx.sound.play('bc-door');
      } else if (id === 34 || id === 35) this.openInventory();
      return true;
    }
    const item = ITEMS[held];
    if (item && item.kind === 'food') {
      if (this.mode === 'creative' || p.food >= MAX_FOOD) { if (!repeat) this.toast("You're not hungry.", 900); return false; }
      p.food = Math.min(MAX_FOOD, p.food + item.food);
      this.useItem(held);
      this.ctx.sound.play('bc-eat');
      this.swing();
      this.renderStatus();
      return true;
    }
    if (item && item.kind === 'armor') {
      if (repeat) return false;
      if (this.mode !== 'survival') { this.toast('Armor only matters in Survival.', 1200); return false; }
      return this.equip(held);
    }
    let place = isItem(held) ? (item && item.places) || 0 : held;
    if (!hit || !place) return false;
    const [x, y, z] = hit.prev;
    if (!w.inBounds(x, y, z)) return false;
    const cur = w.get(x, y, z);
    if (cur !== AIR && !LIQ[cur]) return false;
    const def = BLOCKS[place];
    if (def.support && !w.isSolid(x, y - 1, z)) {
      if (!repeat) this.toast(`${def.name} needs a block underneath.`, 1200);
      return false;
    }
    const d4 = this.lookDir4();
    let upper = 0;
    if (isRepeater(place)) place = repeaterId(d4, false); // the signal travels the way you face
    else if (isPiston(place)) {
      // The pushing face points back at you.
      const l = this.look();
      const f = l[1] > 0.75 ? 3 : l[1] < -0.75 ? 2 : [1, 5, 0, 4][d4]; // DIR4 look → opposite DIR6 face
      place = (place >= 206 ? 206 : 200) + f;
    } else if (isDoor(place)) {
      if (!w.isSolid(x, y - 1, z)) { if (!repeat) this.toast('Doors need a block underneath.', 1200); return false; }
      const above = w.get(x, y + 1, z);
      if (!w.inBounds(x, y + 1, z) || (above !== AIR && !LIQ[above])) return false;
      place = doorId(d4, 0, 0);
      upper = doorId(d4, 0, 1);
    }
    const h = p.sneak ? phys.SNEAK_HEIGHT : phys.HEIGHT;
    if (BLOCKS[place].solid && (phys.cellHitsPlayer(x, y, z, p.pos, h) || (upper && phys.cellHitsPlayer(x, y + 1, z, p.pos, h)))) return false;
    this.edit(x, y, z, place);
    if (upper) this.edit(x, y + 1, z, upper);
    this.ctx.sound.play(`bc-dig-${SOUND_MAT[place]}`, 1);
    this.swing();
    if (this.mode === 'survival') this.useItem(held);
    return true;
  }

  sleep(pos) {
    this.bedSpawn = [pos[0] + 0.5, pos[1] + 1.01, pos[2] + 0.5];
    if (!this.isNight()) { this.toast('🛏️ Spawn point set. You can only sleep at night.'); return; }
    const monsters = [...this.mobs.list.values()].some((m) => ['zombie', 'skeleton', 'creeper'].includes(m.type)
      && Math.hypot(m.pos[0] - pos[0], m.pos[2] - pos[2]) < 8);
    if (monsters) { this.toast('You may not rest now; there are monsters nearby.'); return; }
    this.p.sleeping = true;
    this.p.pos = [pos[0] + 0.5, pos[1] + 0.6, pos[2] + 0.5];
    this.p.vel = [0, 0, 0];
    this.el.sleep.classList.add('on');
    this.ctx.send('sleep', {});
    this.toast('🛏️ Sleeping… spawn point set', 1800);
  }

  network(dt) {
    this.sendT += dt;
    if (this.sendT < 1 / SEND_HZ) return;
    this.sendT = 0;
    this.flushEdits();
    const p = this.p;
    if (p.sleeping && !this.isNight()) { p.sleeping = false; this.el.sleep.classList.remove('on'); this.ctx.send('wake', {}); }
    const flags = (p.sneak ? 1 : 0) | (p.fly ? 2 : 0) | (p.water ? 4 : 0) | (this.mode === 'creative' ? 8 : 0) | (p.dead ? 16 : 0)
      | (this.shieldUp ? 32 : 0) | (this.bowT > 0 ? 64 : 0);
    const msg = {
      pos: p.pos.map((n) => Math.round(n * 100) / 100), rot: [Math.round(p.yaw * 1000) / 1000, Math.round(p.pitch * 1000) / 1000],
      flags, held: this.heldThing(), off: this.offhandThing(), swing: this.swingCount,
      armor: this.mode === 'survival' ? this.armor : [0, 0, 0, 0],
    };
    const key = JSON.stringify(msg);
    if (key === this.lastSent) return;
    this.lastSent = key;
    this.ctx.send('move', msg);
  }

  // =================================================================== sky
  dayFraction() {
    const t = this.timeState;
    if (t.frozen) return t.fraction;
    const len = Math.max(0.1, t.dayLength || 10) * 60_000;
    return ((t.fraction + (this.ctx.serverNow() - t.at) / len) % 1 + 1) % 1;
  }

  updateSky() {
    const T = this.T;
    const f = this.dayFraction();
    const ang = f * Math.PI * 2;
    const sunY = Math.sin(ang); const sunX = Math.cos(ang);
    const day = clamp((sunY + 0.18) / 0.4, 0, 1);
    const light = 0.2 + 0.8 * day * day * (3 - 2 * day);
    const nightC = new T.Color(0x0a0f24); const dayC = new T.Color(0x8ec5ff);
    const sky = nightC.clone().lerp(dayC, light);
    const sunset = Math.exp(-((sunY * 5) ** 2));
    sky.lerp(new T.Color(0xf08c4a), sunset * 0.45);
    const eye = this.camera.position;
    const ex = Math.floor(eye.x); const ey = Math.floor(eye.y); const ez = Math.floor(eye.z);
    const inside = LIQ[this.world.get(ex, ey, ez)];
    // Underground (no sky light where you stand) the fog goes dark instead of sky blue.
    const [skyHere] = this.world.lightAt(ex, ey, ez);
    const fogC = sky.clone().multiplyScalar(clamp(skyHere / 12, 0.08, 1));
    let near = this.fogFar * 0.4; let far = this.fogFar;
    if (inside === 'water') { fogC.set(0x1d3f7a).multiplyScalar(light * 0.9 + 0.1); near = 0.5; far = 14; }
    if (inside === 'lava') { fogC.set(0xd04a10); near = 0.1; far = 2.5; }
    this.el.water.classList.toggle('on', inside === 'water');
    this.el.lavaTint.classList.toggle('on', inside === 'lava');
    this.scene.background.copy(inside ? fogC : sky);
    this.scene.fog.color.copy(fogC);
    this.scene.fog.near = near; this.scene.fog.far = far;
    this.uniforms.fogColor.value.copy(fogC);
    this.uniforms.fogNear.value = near;
    this.uniforms.fogFar.value = far;
    this.uniforms.daylight.value = light;
    this.sun.position.set(eye.x + sunX * 400, eye.y + sunY * 400, eye.z + 90);
    this.moon.position.set(eye.x - sunX * 400, eye.y - sunY * 400, eye.z - 90);
    this.stars.position.copy(eye);
    this.stars.material.opacity = clamp(1 - light * 1.6, 0, 1);
    this.clouds.material.opacity = 0.25 + 0.55 * light;
    this.clouds.material.map.offset.x = (performance.now() / 600000) % 1;
    this.clouds.position.x = eye.x;
    this.clouds.position.z = eye.z;
    this.light = light;
  }

  // =============================================================== remotes
  applyPlayers(players) {
    const me = this.ctx.me;
    for (const [id, v] of Object.entries(players || {})) {
      if (id === me) continue;
      let r = this.remotes.get(id);
      if (!r) r = this.addRemote(id, v);
      r.target = v;
    }
    for (const id of [...this.remotes.keys()]) if (!players || !(id in players)) this.removeRemote(id);
  }

  addRemote(id, v) {
    const pl = this.ctx.player(id) || { name: 'Player', color: '#888' };
    const av = makeAvatar(this.T, pl);
    this.scene.add(av.root);
    const r = {
      av, cur: v.p.slice(), yaw: v.r[0], pitch: v.r[1], target: v, held: -1, off: -1, armor: '', swing: v.s, name: pl.name, color: pl.color,
      shadow: this.makeShadow(0.8),
    };
    this.remotes.set(id, r);
    return r;
  }

  removeRemote(id) {
    const r = this.remotes.get(id);
    if (!r) return;
    this.scene.remove(r.av.root);
    r.av.dispose();
    this.removeShadow(r.shadow);
    this.remotes.delete(id);
  }

  updateRemotes(dt) {
    const k = 1 - Math.exp(-12 * dt);
    for (const r of this.remotes.values()) {
      const t = r.target;
      const prev = r.cur.slice();
      for (let i = 0; i < 3; i++) r.cur[i] += (t.p[i] - r.cur[i]) * k;
      if (Math.hypot(t.p[0] - r.cur[0], t.p[1] - r.cur[1], t.p[2] - r.cur[2]) > 12) r.cur = t.p.slice();
      r.yaw = lerpAngle(r.yaw, t.r[0], k);
      r.pitch += (t.r[1] - r.pitch) * k;
      const speed = Math.hypot(r.cur[0] - prev[0], r.cur[2] - prev[2]) / Math.max(dt, 1e-3);
      r.av.root.position.set(r.cur[0], r.cur[1], r.cur[2]);
      r.av.root.rotation.y = r.yaw;
      r.av.root.visible = !((t.f || 0) & 16);
      r.av.animate(dt, speed, r.pitch, t.f || 0);
      r.av.tint(this.brightness(r.cur[0], r.cur[1] + 1.5, r.cur[2]));
      if (t.s !== r.swing) { r.swing = t.s; r.av.swing(); }
      if ((t.h || 0) !== r.held) {
        r.held = t.h || 0;
        r.av.held.clear();
        if (r.held && (BLOCKS[r.held] || ITEMS[r.held])) {
          const m = this.heldMesh(r.held, 0.26, this.heldMat.clone());
          if (m.userData.flat) m.rotation.set(0, Math.PI / 2, -0.8);
          r.av.held.add(m);
        }
      }
      if ((t.o || 0) !== r.off) {
        r.off = t.o || 0;
        r.av.offhand.clear();
        if (r.off && ITEMS[r.off]) {
          const m = this.heldMesh(r.off, 0.3, this.heldMat.clone());
          m.rotation.set(0, Math.PI / 2, 0);
          r.av.offhand.add(m);
        }
      }
      const armorKey = (t.a || []).join();
      if (armorKey !== r.armor) {
        r.armor = armorKey;
        r.av.setArmor([0, 1, 2, 3].map((i) => (ITEMS[(t.a || [])[i]] ? ITEMS[(t.a || [])[i]].color : null)));
      }
      this.placeShadow(r.shadow, r.cur, r.av.root.visible ? 1 : 0);
    }
  }

  onRoom() {
    for (const [id, r] of this.remotes) {
      const pl = this.ctx.player(id);
      if (pl && (pl.name !== r.name || pl.color !== r.color)) {
        r.name = pl.name; r.color = pl.color;
        r.av.setName(pl.name, pl.color);
      }
    }
  }

  // ============================================================== effects
  spawnParticles(x, y, z, color, n = 12, speed = 3) {
    const T = this.T;
    if (!this.pgeo) { this.pgeo = new T.BoxGeometry(0.12, 0.12, 0.12); this.pmats = new Map(); }
    const key = color.map((c) => c.toFixed(2)).join();
    let mat = this.pmats.get(key);
    if (!mat) { mat = new T.MeshBasicMaterial({ color: new T.Color(...color) }); this.pmats.set(key, mat); }
    for (let i = 0; i < n && this.particles.length < 320; i++) {
      const m = new T.Mesh(this.pgeo, mat);
      m.position.set(x + (Math.random() - 0.5) * 0.6, y + (Math.random() - 0.5) * 0.6, z + (Math.random() - 0.5) * 0.6);
      this.scene.add(m);
      this.particles.push({
        m, life: 0.5 + Math.random() * 0.6,
        v: [(Math.random() - 0.5) * speed, Math.random() * speed, (Math.random() - 0.5) * speed],
      });
    }
  }

  updateParticles(dt) {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const q = this.particles[i];
      q.life -= dt;
      q.v[1] -= 16 * dt;
      const pos = q.m.position;
      pos.x += q.v[0] * dt; pos.y += q.v[1] * dt; pos.z += q.v[2] * dt;
      if (this.world.isSolid(Math.floor(pos.x), Math.floor(pos.y), Math.floor(pos.z))) { q.v[0] *= 0.3; q.v[1] = 0; q.v[2] *= 0.3; pos.y = Math.floor(pos.y) + 1.05; }
      q.m.scale.setScalar(Math.max(0.2, q.life));
      if (q.life <= 0) { this.scene.remove(q.m); this.particles.splice(i, 1); }
    }
  }

  // ---------------------------------------------------------- item drops
  /**
   * An item pops out into the world. Walk over it to pick it up (only you see the items you drop — mined
   * blocks, mob loot and, without keepInventory, your stuff when you die).
   */
  dropItem(id, n = 1, pos = null, scatter = false) {
    if (!id || n <= 0 || this.mode !== 'survival') return;
    const at = pos || [this.p.pos[0], this.p.pos[1] + 1, this.p.pos[2]];
    const mat = this.heldMat.clone();
    mat.depthTest = true;
    mat.transparent = false;
    const mesh = this.heldMesh(id, 0.25, mat);
    this.scene.add(mesh);
    const sp = scatter ? 3.5 : 1.6;
    this.drops.push({
      id, n, mesh, pos: at.slice(), age: 0, spin: Math.random() * 6,
      vel: [(Math.random() - 0.5) * sp, 3 + Math.random() * 1.5, (Math.random() - 0.5) * sp],
      shadow: this.makeShadow(0.35),
    });
    // Too many lying around: the oldest disappear.
    while (this.drops.length > 300) this.removeDrop(0);
  }

  removeDrop(i) {
    const d = this.drops[i];
    this.scene.remove(d.mesh);
    d.mesh.geometry.dispose();
    d.mesh.material.dispose();
    this.removeShadow(d.shadow);
    this.drops.splice(i, 1);
  }

  updateDrops(dt) {
    const p = this.p;
    for (let i = this.drops.length - 1; i >= 0; i--) {
      const d = this.drops[i];
      d.age += dt;
      if (d.age > 300 || d.pos[1] < -20) { this.removeDrop(i); continue; }
      const dx = p.pos[0] - d.pos[0]; const dy = p.pos[1] + 0.6 - d.pos[1]; const dz = p.pos[2] - d.pos[2];
      const dist = Math.hypot(dx, dy, dz);
      if (!p.dead && d.age > 0.6 && this.mode === 'survival') {
        if (dist < 1.4) {
          this.addItem(d.id, d.n);
          this.removeDrop(i);
          continue;
        }
        // Items near you get pulled in.
        if (dist < 2.6) { const k = (1 - dist / 2.6) * 30 * dt; d.vel[0] += (dx / dist) * k; d.vel[1] += (dy / dist) * k; d.vel[2] += (dz / dist) * k; }
      }
      d.vel[1] -= 18 * dt;
      const res = phys.step(this.world, d.pos, d.vel, dt, 0.25, 0.12);
      if (res.onGround) { d.vel[0] *= Math.max(0, 1 - 8 * dt); d.vel[2] *= Math.max(0, 1 - 8 * dt); }
      if (phys.overlaps(this.world, d.pos[0], d.pos[1], d.pos[2], 0.25, 0.12)) d.pos[1] += dt * 4; // pushed out of blocks
      d.spin += dt * 1.8;
      const bob = res.onGround ? Math.sin(d.age * 2.5 + d.spin) * 0.06 + 0.14 : 0.14;
      d.mesh.position.set(d.pos[0], d.pos[1] + bob, d.pos[2]);
      d.mesh.rotation.y = d.spin;
      d.mesh.material.color.setScalar(this.brightness(d.pos[0], d.pos[1] + 0.3, d.pos[2]));
      this.placeShadow(d.shadow, d.pos, 0.7);
    }
  }

  // ------------------------------------------------------------- arrows
  /**
   * A flying arrow with gravity. owner 'me' (your bow: hits mobs and, with PvP, players), 'mob' (a skeleton
   * simulated by this world host: hits players), or 'remote' (someone else's — just for show).
   */
  shootArrow(from, vel, opts = {}) {
    const T = this.T;
    if (!this.arrowGeo) {
      this.arrowGeo = new T.BoxGeometry(0.05, 0.05, 0.62);
      this.arrowMat = new T.MeshBasicMaterial({ color: 0xc8b48a });
    }
    const mesh = new T.Mesh(this.arrowGeo, this.arrowMat);
    mesh.position.set(...from);
    this.scene.add(mesh);
    this.arrows.push({ pos: from.slice(), vel: vel.slice(), mesh, age: 0, stuck: 0, ...opts });
    if (opts.owner !== 'me') this.soundAt('bc-bow', from[0], from[1], from[2], 20);
    while (this.arrows.length > 120) this.removeArrow(0);
  }

  removeArrow(i) {
    this.scene.remove(this.arrows[i].mesh);
    this.arrows.splice(i, 1);
  }

  updateArrows(dt) {
    for (let i = this.arrows.length - 1; i >= 0; i--) {
      const a = this.arrows[i];
      a.age += dt;
      if (a.stuck) {
        a.stuck -= dt;
        if (a.stuck <= 0 || !this.world.isSolid(...a.hitCell)) this.removeArrow(i);
        continue;
      }
      if (a.age > 8) { this.removeArrow(i); continue; }
      a.vel[1] -= 20 * dt;
      const speed = Math.hypot(...a.vel);
      const step = speed * dt;
      const dir = a.vel.map((n) => n / (speed || 1));
      // what does it hit first: a block, a mob or a player?
      const block = phys.raycast(this.world, a.pos, dir, step);
      let maxD = block ? block.dist : step;
      let victim = null;
      if (a.owner === 'me' || a.owner === 'mob') {
        if (a.owner === 'me') {
          const mob = this.mobs.pick(a.pos, dir, maxD);
          if (mob) { victim = { mob: mob.id }; maxD = mob.dist; }
          if (this.mode === 'survival' && this.state && this.state.pvp) {
            const pl = this.pickPlayer(a.pos, dir, maxD);
            if (pl) victim = { player: pl };
          }
        } else {
          for (const pl of this.mobs.players()) {
            if (pl.creative) continue;
            const d = phys.rayBox(a.pos, dir, [pl.pos[0] - 0.35, pl.pos[1], pl.pos[2] - 0.35], [pl.pos[0] + 0.35, pl.pos[1] + 1.85, pl.pos[2] + 0.35]);
            if (d !== null && d <= maxD) { victim = { player: pl.id, self: pl.self }; maxD = d; }
          }
        }
      }
      if (victim) {
        const kdir = [dir[0], 0.3, dir[2]];
        const dmg = Math.round(a.dmg * Math.min(1.2, speed / 30)) || 1;
        if (victim.mob) this.hitMob(victim.mob, dmg, kdir, 0.6);
        else if (a.owner === 'me') this.ctx.send('attack', { target: victim.player, dmg, knock: 0.6, ranged: true });
        else if (victim.self) this.damage(dmg, 'arrow', kdir, 5);
        else this.ctx.send('mobAttack', { target: victim.player, amount: dmg, dir: kdir, cause: 'arrow' });
        if (a.owner === 'me') this.ctx.sound.play('bc-arrowhit');
        this.removeArrow(i);
        continue;
      }
      if (block) {
        a.pos = a.pos.map((n, k) => n + dir[k] * Math.max(0, block.dist - 0.05));
        a.stuck = 6;
        a.hitCell = block.pos;
        a.mesh.position.set(...a.pos);
        this.soundAt('bc-arrowhit', a.pos[0], a.pos[1], a.pos[2], 16);
        continue;
      }
      a.pos = a.pos.map((n, k) => n + a.vel[k] * dt);
      a.mesh.position.set(...a.pos);
      a.mesh.lookAt(a.pos[0] + dir[0], a.pos[1] + dir[1], a.pos[2] + dir[2]);
      if (a.crit && Math.random() < 0.5) this.spawnParticles(a.pos[0], a.pos[1], a.pos[2], [1, 0.95, 0.6], 1, 0.5);
    }
  }

  explosionFx(op) {
    const d = Math.hypot(op.x + 0.5 - this.p.pos[0], op.y + 0.5 - this.p.pos[1], op.z + 0.5 - this.p.pos[2]);
    if (d > 64) return;
    this.ctx.sound.play('boom');
    this.spawnParticles(op.x + 0.5, op.y + 0.5, op.z + 0.5, [0.55, 0.55, 0.55], 26, 9);
    this.spawnParticles(op.x + 0.5, op.y + 0.5, op.z + 0.5, [1, 0.6, 0.2], 18, 7);
    this.shake = Math.max(this.shake, clamp(1 - d / 28, 0, 1));
  }

  lightTnt({ x, y, z, ms }) {
    const T = this.T;
    const key = `${x},${y},${z}`;
    if (this.litTnt.has(key)) return;
    const m = new T.Mesh(new T.BoxGeometry(1.02, 1.02, 1.02), new T.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false }));
    m.position.set(x + 0.5, y + 0.5, z + 0.5);
    this.scene.add(m);
    this.litTnt.set(key, { x, y, z, m, until: performance.now() + ms + 1500 });
    const d = Math.hypot(x - this.p.pos[0], y - this.p.pos[1], z - this.p.pos[2]);
    if (d < 40) this.ctx.sound.play('bc-fuse');
  }

  unlight(key) {
    const v = this.litTnt.get(key);
    if (!v) return;
    this.scene.remove(v.m);
    v.m.geometry.dispose();
    v.m.material.dispose();
    this.litTnt.delete(key);
  }

  updateTnt(now) {
    for (const [k, v] of this.litTnt) {
      if (now > v.until || this.world.get(v.x, v.y, v.z) !== TNT) { this.unlight(k); continue; }
      v.m.material.opacity = Math.sin(now / 70) > 0 ? 0.55 : 0;
    }
  }

  lightning(pos) {
    const T = this.T;
    const m = new T.Mesh(new T.BoxGeometry(0.35, 80, 0.35), new T.MeshBasicMaterial({ color: 0xe8f0ff, fog: false }));
    m.position.set(pos[0], pos[1] + 40, pos[2]);
    this.scene.add(m);
    setTimeout(() => { this.scene.remove(m); m.geometry.dispose(); m.material.dispose(); }, 260);
    this.wrap.classList.remove('bc-strike');
    void this.wrap.offsetWidth;
    this.wrap.classList.add('bc-strike');
    this.ctx.sound.play('boom');
    this.shake = Math.max(this.shake, 0.6);
  }

  // ================================================================ events
  onEvent(type, p) {
    if (!this.world || this.destroyed) {
      if (type === 'op') this.pendingOps.push(p);
      if (type === 'mobhost' && this.mobs) this.setWorldHost(p.id);
      return;
    }
    switch (type) {
      case 'op':
        if (this.building) { this.pendingOps.push(p); break; }
        if (p.i < this.applied) break;
        if (p.i > this.applied) { this.ctx.send('resync', {}); break; }
        this.applyOp(p.op, true, true);
        this.applied++;
        break;
      case 'players': this.applyPlayers(p); break;
      case 'left': this.removeRemote(p.id); break;
      case 'time': this.timeState = p; break;
      case 'mode': this.setMode(p.mode, false); break;
      case 'teleport':
        this.p.pos = [p.pos[0], p.pos[1] + 0.05, p.pos[2]];
        this.p.vel = [0, 0, 0];
        this.p.airY = null;
        break;
      case 'tospawn':
        this.p.pos = (this.bedSpawn || this.spawn).slice();
        this.p.vel = [0, 0, 0];
        this.p.airY = null;
        this.toast('🏠 Back at spawn');
        break;
      case 'damage': this.damage(p.amount, p.cause, p.dir, p.knock, { byName: p.byName }); break;
      case 'arrow':
        if (p.by !== this.ctx.me && Array.isArray(p.p) && Array.isArray(p.v)) this.shootArrow(p.p, p.v, { owner: 'remote', dmg: 0 });
        break;
      case 'heal':
        this.p.health = MAX_HEALTH;
        this.p.food = MAX_FOOD;
        this.renderStatus();
        this.toast('❤️ Healed!');
        break;
      case 'launch':
        this.p.vel[1] = p.vy || 30;
        this.p.fly = false;
        this.p.airY = null;
        this.toast('🚀 Wheeeee!');
        break;
      case 'tntlit': this.lightTnt(p); break;
      case 'lightning': this.lightning(p.pos); break;
      case 'mobhost': this.setWorldHost(p.id); break;
      case 'mobs': this.mobs.applySnapshot(p.list); break;
      case 'mobHit': if (this.mobs.authority) this.mobs.hit(p.id, p.dmg, p.dir, p.by, p.knock ?? 1); break;
      case 'give': (p.items || []).forEach(([id, n]) => this.dropItem(id, n, Array.isArray(p.pos) ? p.pos : null)); break;
      case 'spawnMob':
        if (this.mobs.authority) {
          for (let i = 0; i < p.count; i++) this.mobs.spawn(p.type, p.pos[0] + (Math.random() - 0.5) * 6, p.pos[1] + 1, p.pos[2] + (Math.random() - 0.5) * 6);
        }
        break;
      case 'sleepFail':
        this.p.sleeping = false;
        this.el.sleep.classList.remove('on');
        this.toast(p.reason || "Can't sleep now");
        break;
      default:
        break;
    }
  }

  // =================================================================== HUD
  renderHotbar() {
    const h = this.h;
    const bar = this.hotbar();
    const els = bar.map((id, i) => {
      const count = this.mode === 'survival' && id ? this.inv.get(id) || 0 : null;
      const tool = ITEMS[id] && ITEMS[id].uses && this.mode === 'survival';
      const wear = tool ? (this.wear.get(id) ?? ITEMS[id].uses) / ITEMS[id].uses : 1;
      return h(`div.bc-slot${i === this.sel ? '.on' : ''}`, { title: id ? nameOf(id) : '' },
        id && h('img', { src: this.atlas.icon(id), alt: '', draggable: false }),
        count !== null && (stackable(id) || count > 1) && h('span.bc-count', String(count)),
        tool && wear < 1 && h('span.bc-wear', { style: { width: `${Math.round(wear * 80)}%`, background: `hsl(${Math.round(wear * 120)},80%,50%)` } }),
        h('span.bc-key', String(i + 1)));
    });
    this.el.hotbar.replaceChildren(...els);
    const off = this.offhands[this.mode || 'creative'];
    const offN = this.mode === 'survival' && off ? this.inv.get(off) || 0 : null;
    this.el.offhand.replaceChildren(h('div.bc-slot', { title: off ? `Off-hand: ${nameOf(off)} (F to swap)` : 'Off-hand (F to swap)' },
      off && (offN === null || offN > 0) ? h('img', { src: this.atlas.icon(off), alt: '', draggable: false }) : h('span.bc-off-hint', 'F'),
      offN !== null && off && stackable(off) && h('span.bc-count', String(offN))));
  }

  renderStatus() {
    const h = this.h;
    const show = this.mode === 'survival';
    this.el.hearts.style.display = show ? '' : 'none';
    this.el.food.style.display = show ? '' : 'none';
    const hp = this.p.health;
    const hearts = [];
    for (let i = 0; i < MAX_HEALTH / 2; i++) {
      const v = hp - i * 2;
      hearts.push(h(`span.bc-heart${v >= 2 ? '.full' : v === 1 ? '.half' : ''}`));
    }
    this.el.hearts.replaceChildren(...hearts);
    this.el.hearts.classList.toggle('low', hp <= 6);
    const food = [];
    for (let i = 0; i < MAX_FOOD / 2; i++) {
      const v = this.p.food - (MAX_FOOD / 2 - 1 - i) * 2;
      food.push(h(`span.bc-drum${v >= 2 ? '.full' : v === 1 ? '.half' : ''}`));
    }
    this.el.food.replaceChildren(...food);
    this.el.food.classList.toggle('low', this.p.food <= 6);
    const pts = this.armorPoints();
    this.el.armorBar.style.visibility = show && pts > 0 ? 'visible' : 'hidden';
    const armor = [];
    for (let i = 0; i < 10; i++) {
      const v = pts - i * 2;
      armor.push(h(`span.bc-shirt${v >= 2 ? '.full' : v === 1 ? '.half' : ''}`));
    }
    this.el.armorBar.replaceChildren(...armor);
  }

  updateHud() {
    const p = this.p;
    const modeText = this.mode === 'creative' ? '🎨 Creative' : '⛏️ Survival';
    const host = this.mobs.authority ? ' · 🌍 world host' : '';
    const badge = `${modeText}${p.fly ? ' · 🕊️ flying' : ''}${this.state && this.state.saveName ? ` · 💾 ${this.state.saveName}` : ''}${host}`;
    if (this.el.badge.textContent !== badge) this.el.badge.textContent = badge;
    const f = this.dayFraction();
    const mins = Math.floor(((f * 24 + 6) % 24) * 60);
    const clock = `${f < 0.5 ? '☀️' : '🌙'} ${String(Math.floor(mins / 60)).padStart(2, '0')}:${String(mins % 60).padStart(2, '0')}`;
    if (this.el.clock.textContent !== clock) this.el.clock.textContent = clock;
    // Attack-strength meter under the crosshair (and how far the bow is drawn)
    const charge = this.bowT > 0 ? Math.min(1, (this.bowT * this.bowT + 2 * this.bowT) / 3) : this.attackCharge();
    const showCharge = this.mode === 'survival' && (this.bowT > 0 || charge < 1);
    this.el.attack.classList.toggle('on', showCharge);
    if (showCharge) this.el.attack.firstChild.style.width = `${Math.round(charge * 100)}%`;
    this.el.attack.classList.toggle('full', this.bowT > 0 && charge >= 1);
    // air bubbles
    const showAir = this.mode === 'survival' && p.air < MAX_AIR - 0.05;
    this.el.air.style.display = showAir ? '' : 'none';
    if (showAir) {
      const n = Math.ceil(p.air);
      if (this.el.air.childElementCount !== n) this.el.air.replaceChildren(...Array.from({ length: n }, () => this.h('span.bc-bubble')));
    }
    this.el.debug.style.display = this.debugOn ? '' : 'none';
    if (this.debugOn) {
      const dirs = ['N', 'NW', 'W', 'SW', 'S', 'SE', 'E', 'NE'];
      const facing = dirs[Math.round((((this.p.yaw % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2)) / (Math.PI / 4)) % 8];
      const cell = p.pos.map(Math.floor);
      const [sl, bl] = this.world.lightAt(cell[0], cell[1], cell[2]);
      this.el.debug.textContent = [
        `Bullis Craft · ${Math.round(this.fps)} fps`,
        `XYZ ${p.pos.map((n) => n.toFixed(2)).join(' / ')}`,
        `Block ${cell.join(' ')} · facing ${facing} · light sky ${sl} block ${bl}`,
        `Looking at ${this.target ? `${nameOf(this.target.id)} (${this.target.pos.join(' ')})` : '—'}`,
        `Seed ${this.state.seed} · ${this.state.terrain} ${this.world.W}² · ${this.applied} edits · ${this.world.villages.length} villages`,
        `Players ${this.remotes.size + 1} · mobs ${this.mobs.list.size}${this.mobs.authority ? ' (simulating)' : ''} · chunk queue ${this.dirty.size}`,
      ].join('\n');
    }
    const now = Date.now();
    if (!this.chatOpen && now - (this.chatFadeAt || 0) > 1000) {
      this.chatFadeAt = now;
      this.renderChat();
    }
  }

  // ================================================================== chat
  pushChat(m) {
    this.chatLines.push({ m, at: Date.now() });
    if (this.chatLines.length > 60) this.chatLines.shift();
    this.renderChat();
  }

  renderChat() {
    const h = this.h;
    const now = Date.now();
    const lines = this.chatOpen ? this.chatLines.slice(-14) : this.chatLines.filter((l) => now - l.at < 10000).slice(-7);
    this.el.chat.replaceChildren(...lines.map(({ m, at }) => {
      const fade = this.chatOpen ? 1 : clamp((10000 - (now - at)) / 1500, 0, 1);
      if (m.system) return h(`div.bc-line.sys${m.private ? '.priv' : ''}`, { style: { opacity: fade } }, m.text);
      return h('div.bc-line', { style: { opacity: fade } }, h('b', { style: { color: m.color } }, m.name), ' ', m.text);
    }));
  }

  openChat(prefix) {
    this.chatOpen = true;
    if (document.pointerLockElement) document.exitPointerLock();
    this.wrap.classList.add('chatting');
    this.el.chatInput.value = prefix;
    setTimeout(() => this.el.chatInput.focus(), 0);
    this.renderChat();
  }

  closeChat(relock) {
    this.chatOpen = false;
    this.wrap.classList.remove('chatting');
    this.el.chatInput.blur();
    this.renderChat();
    if (relock) this.lock();
  }

  // ============================================================= overlays
  showPause() {
    const h = this.h;
    const s = this.state || {};
    const sens = h('input', {
      type: 'range', min: 0.0006, max: 0.006, step: 0.0002, value: this.prefs.sens,
      oninput: (e) => { this.prefs.sens = Number(e.target.value); savePrefs(this.prefs); },
    });
    const fov = h('input', {
      type: 'range', min: 50, max: 110, step: 1, value: this.prefs.fov,
      oninput: (e) => { this.prefs.fov = Number(e.target.value); savePrefs(this.prefs); fovLabel.textContent = `${this.prefs.fov}°`; },
    });
    const fovLabel = h('span', `${this.prefs.fov}°`);
    const k = (key, what) => h('div.bc-key-row', h('span.kbd', key), h('span', what));
    this.el.pause.replaceChildren(h('div.bc-panel',
      h('div.bc-title', '⛏️ Bullis Craft'),
      h('p.muted', `${this.mode === 'creative' ? '🎨 Creative' : '⛏️ Survival'} · ${s.terrain || ''} world · seed ${s.seed ?? ''}${s.saveName ? ` · saving as "${s.saveName}"` : ''}`),
      h('button.btn.btn-go.btn-xl.bc-play', { onclick: () => this.lock() }, this.touch ? '▶ Tap to play' : '▶ Click to play'),
      this.touch
        ? h('div.bc-keys',
          k('Left stick', 'Move'), k('Drag', 'Look'), k('Tap', 'Place block · eat · sleep'), k('Hold', 'Break · attack'),
          k('⤒', 'Jump / swim'), k('⇩', 'Sneak (fly down)'), k('🕊️', 'Fly (creative)'), k('🎒', 'Inventory & crafting'))
        : h('div.bc-keys',
          k('WASD', 'Move'), k('Mouse', 'Look'), k('Space', 'Jump · double-tap to fly (creative)'), k('Shift', 'Sneak · fly down'),
          k('Ctrl / R', 'Sprint'), k('Left click', 'Break · attack · light TNT'), k('Right click', 'Place · use (doors, levers, beds) · eat'),
          k('Hold right', 'Draw a bow · raise a shield'), k('F', 'Swap hands (off-hand shield)'), k('Middle click', 'Pick block'),
          k('1–9 / wheel', 'Choose item'), k('E', 'Inventory & crafting'), k('T or /', 'Chat & commands'), k('F3', 'Debug info')),
      !this.touch && h('div.bc-prefs',
        h('label', 'Mouse sensitivity', sens),
        h('label', 'Field of view ', fovLabel, fov),
        h('label.bc-check', h('input', {
          type: 'checkbox', checked: this.prefs.bob !== false,
          onchange: (e) => { this.prefs.bob = e.target.checked; savePrefs(this.prefs); },
        }), 'View bobbing')),
      h('div.row', { style: { justifyContent: 'center', gap: '8px', marginTop: '6px' } },
        h('button.btn.btn-sm', { onclick: () => this.toggleFullscreen() }, document.fullscreenElement ? '⤢ Exit fullscreen' : '⛶ Fullscreen'),
        !this.touch && h('button.btn.btn-sm', { onclick: () => { this.debugOn = !this.debugOn; } }, 'F3 info')),
      h('p.hint', 'Survival tips: punch a tree → planks → crafting table → wooden pickaxe → stone tools. Torches keep monsters away. '
        + 'Swing when the meter under the crosshair is full for full damage; hit while falling for a critical. Sleep in a bed to skip the night.'),
    ));
    this.el.pause.classList.add('open');
  }

  toggleFullscreen() {
    // the whole game area (same as the button in the room bar above the game)
    if (this.ctx.fullscreen) this.ctx.fullscreen.toggle();
    else if (document.fullscreenElement) document.exitFullscreen();
    else this.wrap.requestFullscreen().catch(() => this.toast('Fullscreen is blocked here.'));
    setTimeout(() => this.showPause(), 200);
  }

  openInventory() {
    this.invOpen = true;
    if (document.pointerLockElement) document.exitPointerLock();
    this.el.pause.classList.remove('open');
    this.renderInventory();
    this.el.inventory.classList.add('open');
  }

  closeInventory(relock) {
    this.invOpen = false;
    this.el.inventory.classList.remove('open');
    if (relock || this.touch) this.lock();
    else if (!this.locked) this.showPause();
  }

  /** Is a crafting table / furnace in your inventory or within 4 blocks? */
  near(blockId) {
    if (this.inv.get(blockId) > 0) return true;
    const [px, py, pz] = this.p.pos.map(Math.floor);
    for (let x = px - 4; x <= px + 4; x++) for (let y = py - 2; y <= py + 3; y++) for (let z = pz - 4; z <= pz + 4; z++) {
      if (this.world.get(x, y, z) === blockId) return true;
    }
    return false;
  }

  /** How many of an ingredient you have (groups add up). */
  have(ing) {
    if (typeof ing === 'number') return this.inv.get(ing) || 0;
    let n = 0;
    for (const [id, c] of this.inv) if (matches(ing, id)) n += c;
    return n;
  }

  take(ing, n) {
    if (typeof ing === 'number') { this.useItem(ing, n); return; }
    for (const [id, c] of [...this.inv]) {
      if (!n) break;
      if (!matches(ing, id)) continue;
      const k = Math.min(c, n);
      this.useItem(id, k);
      n -= k;
    }
  }

  fuelAvailable() {
    let units = this.fuel;
    for (const [id, f] of Object.entries(FUEL)) units += (this.inv.get(Number(id)) || 0) * f;
    return units;
  }

  burnFuel() {
    if (this.fuel >= 1) { this.fuel -= 1; return; }
    for (const id of [121, 7, 21, 23, 9, 49, 50, 120]) {
      if (this.inv.get(id) > 0) { this.useItem(id); this.fuel += FUEL[id] - 1; return; }
    }
  }

  renderInventory() {
    const h = this.h;
    const icon = (id, n) => h('span.bc-inv-icon', h('img', { src: this.atlas.icon(id), alt: '' }), n != null && h('span.bc-count', String(n)));
    const assign = (id) => {
      this.hotbar()[this.sel] = id;
      this.renderHotbar();
      this.renderInventory();
    };
    let body;
    if (this.mode === 'creative') {
      const q = (this.invQuery || '').toLowerCase();
      const search = h('input.input.bc-search', {
        placeholder: 'Search blocks & items…', value: this.invQuery || '',
        oninput: (e) => { this.invQuery = e.target.value; this.renderInventory(); const el = this.el.inventory.querySelector('.bc-search'); el.focus(); el.setSelectionRange(el.value.length, el.value.length); },
      });
      body = [
        h('div.row', h('h3', '🎨 Everything'), h('div.grow'), search),
        h('div.bc-grid', CREATIVE_ORDER.filter((id) => !q || nameOf(id).toLowerCase().includes(q)).map((id) => h('button.bc-cell', {
          title: nameOf(id), onclick: () => assign(id),
        }, icon(id)))),
      ];
    } else {
      const owned = [...this.inv.entries()].filter(([, n]) => n > 0);
      const table = this.near(34);
      const furnace = this.near(35);
      const fuel = this.fuelAvailable();
      const status = (r) => {
        if (r.station === 'table' && !table) return 'needs a crafting table nearby';
        if (r.station === 'furnace' && !furnace) return 'needs a furnace nearby';
        if (r.station === 'furnace' && fuel < 1) return 'needs fuel (coal or wood)';
        if (!r.in.every(([ing, n]) => this.have(ing) >= n)) return 'missing ingredients';
        return null;
      };
      const label = (ing) => (typeof ing === 'string' ? `any ${ing}` : nameOf(ing));
      const ingIcon = (ing, n) => {
        if (typeof ing === 'number') return icon(ing, n);
        const have = [...this.inv.keys()].find((id) => matches(ing, id));
        return h('span', { title: label(ing) }, icon(have || ({ planks: 9, log: 7, wool: 51 })[ing], n));
      };
      const recipes = RECIPES.map((r) => ({ r, why: status(r) })).sort((a, b) => (a.why ? 1 : 0) - (b.why ? 1 : 0));
      const slotNames = ['Helmet', 'Chestplate', 'Leggings', 'Boots'];
      body = [
        h('div.row', { style: { gap: '10px', alignItems: 'center' } },
          h('h3', '🛡️ Armor'),
          h('span.hint', `${this.armorPoints()} armor · click a piece below to wear it, or a slot to take it off`)),
        h('div.bc-grid.bc-armor-slots', this.armor.map((id, i) => h(`button.bc-cell${id ? '.on' : ''}`, {
          title: id ? `${ITEMS[id].name} — click to take off` : `${slotNames[i]} (empty)`,
          onclick: () => { this.unequip(i); this.renderInventory(); },
        }, id ? icon(id) : h('span.muted', slotNames[i][0])))),
        h('h3', { style: { marginTop: '10px' } }, '🎒 Your stuff'),
        owned.length
          ? h('div.bc-grid', owned.map(([id, n]) => h('button.bc-cell', {
            title: ITEMS[id] && ITEMS[id].kind === 'armor' ? `${nameOf(id)} — click to wear` : nameOf(id),
            onclick: () => { if (ITEMS[id] && ITEMS[id].kind === 'armor') { this.equip(id); this.renderInventory(); } else assign(id); },
          }, icon(id, n))))
          : h('p.muted', 'Nothing yet — punch a tree to start!'),
        h('div.row', { style: { marginTop: '14px', gap: '10px' } },
          h('h3', '🔨 Crafting'), h('span.chip', table ? '✓ crafting table' : '✗ no crafting table'),
          h('span.chip', furnace ? `✓ furnace · fuel ${Math.floor(fuel)}` : '✗ no furnace')),
        h('div.bc-recipes', recipes.map(({ r, why }) => h(`div.bc-recipe${why ? '' : '.ok'}`, { title: why || '' },
          h('span.bc-recipe-in', r.in.map(([ing, n]) => ingIcon(ing, n))),
          h('span.bc-arrow', r.station === 'furnace' ? '🔥' : '→'),
          icon(r.out[0], r.out[1]),
          h('span.bc-recipe-name', nameOf(r.out[0]), why && h('span.hint', ` · ${why}`)),
          h('button.btn.btn-sm', {
            disabled: Boolean(why),
            onclick: () => {
              r.in.forEach(([ing, n]) => this.take(ing, n));
              if (r.station === 'furnace') this.burnFuel();
              this.addItem(r.out[0], r.out[1]);
              this.renderInventory();
            },
          }, r.station === 'furnace' ? 'Smelt' : 'Craft')))),
      ];
    }
    const bar = this.hotbar();
    this.el.inventory.replaceChildren(h('div.bc-panel.bc-inv-panel',
      ...body,
      h('h3', { style: { marginTop: '14px' } }, 'Hotbar — click a slot, then an item · ⇄ = off-hand (F)'),
      h('div.bc-grid.bc-inv-hotbar', ...bar.map((id, i) => h(`button.bc-cell${i === this.sel ? '.on' : ''}`, {
        onclick: () => { this.sel = i; this.renderHotbar(); this.renderInventory(); },
      }, id ? icon(id, this.mode === 'survival' ? this.inv.get(id) || 0 : null) : h('span.muted', '·'))),
      h('button.bc-cell.bc-off-cell', {
        title: 'Off-hand: swap with the selected hotbar slot',
        onclick: () => { this.swapHands(); this.renderInventory(); },
      }, this.offhands[this.mode] ? icon(this.offhands[this.mode]) : h('span.muted', '⇄'))),
      h('div.row', { style: { justifyContent: 'flex-end', marginTop: '12px' } },
        h('button.btn.btn-primary', { onclick: () => this.closeInventory(true) }, 'Done (E)'))));
  }

  // =============================================================== cleanup
  destroy() {
    this.destroyed = true;
    cancelAnimationFrame(this.raf);
    window.removeEventListener('keydown', this.onKeyDown, true);
    window.removeEventListener('keyup', this.onKeyUp, true);
    document.removeEventListener('mousedown', this.onMouseDown);
    document.removeEventListener('mouseup', this.onMouseUp);
    document.removeEventListener('mousemove', this.onMouseMove);
    document.removeEventListener('pointerlockchange', this.onLockChange);
    document.removeEventListener('fullscreenchange', this.onFullscreen);
    document.removeEventListener('visibilitychange', this.onVisibility);
    if (document.pointerLockElement === this.canvas) document.exitPointerLock();
    if (document.fullscreenElement === this.wrap || (document.fullscreenElement && document.fullscreenElement.contains(this.wrap))) document.exitFullscreen().catch(() => {});
    if (this.ro) this.ro.disconnect();
    clearTimeout(this.toastTimer);
    if (this.offChat) this.offChat();
    if (this.mobs) this.mobs.clear();
    for (const id of [...this.remotes.keys()]) this.removeRemote(id);
    for (const c of this.chunks.values()) for (const m of Object.values(c)) m.geometry.dispose();
    if (this.mats) Object.values(this.mats).forEach((m) => m.dispose());
    if (this.tex) this.tex.dispose();
    if (this.renderer) {
      this.renderer.dispose();
      if (this.renderer.forceContextLoss) this.renderer.forceContextLoss();
    }
  }
}
