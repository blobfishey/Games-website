// Granny — client. Mounted by the core GameHost (see /js/core/gameHost.js).
//
// You walk the dark Crawford house in first person with a flashlight. The server decides where Granny is
// and whether anyone can see her; this client renders the house, the light, the sound, and makes sure you
// never see her move: while she's in your view (lit, nothing in the way) she stays exactly where she was,
// and only jumps to where the server says once she's out of sight.

import * as H from './engine/house.js';
import { TextureLib } from './engine/textures.js';
import { buildHouse } from './engine/builder.js';
import { makeGranny, makePlayer } from './engine/figures.js';
import { HorrorAudio } from './engine/audio.js';
import { Post } from './engine/post.js';

const THREE_URL = '/vendor/three/three.module.js';
const SEND_HZ = 20;
const PREFS_KEY = 'bullis.granny.prefs';
const SPEED = { walk: 1.6, run: 3.4, crouch: 0.85 };
const RADIUS = 0.28;
const BATTERY_DRAIN = 1 / 330; // a full battery lasts about five and a half minutes
const STAMINA_TIME = 6.5;
const POOL = 6; // nearest lamps that get real lights
const FLASH_POOL = 3; // other players' flashlights
const LIGHT_SCALE = 1.0;
const QUALITY = {
  high: { pr: 1.5, shadow: 1024, msaa: 4, ao: true, bloom: true, dust: true },
  medium: { pr: 1.0, shadow: 1024, msaa: 0, ao: false, bloom: true, dust: true },
  low: { pr: 0.75, shadow: 512, msaa: 0, ao: false, bloom: false, dust: false },
};
const FLASH_POWER = 210; // with a gentler falloff (decay 1.4): your eyes adjust up close, the beam still reaches across a room

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const tick = () => new Promise((r) => setTimeout(r, 0));
const lerpAngle = (a, b, t) => {
  let d = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
};
function loadPrefs() {
  const def = { sens: 0.0021, gamma: 1.0, bob: true, fov: 72, quality: 'auto' };
  try { return { ...def, ...JSON.parse(localStorage.getItem(PREFS_KEY)) }; } catch { return def; }
}
function savePrefs(p) { try { localStorage.setItem(PREFS_KEY, JSON.stringify(p)); } catch { /* ignore */ } }
function circleRect(x, z, r, [x0, z0, x1, z1]) {
  const cx = clamp(x, x0, x1); const cz = clamp(z, z0, z1);
  return (x - cx) ** 2 + (z - cz) ** 2 < r * r;
}
/** "3:24 AM" for a fraction of the night. */
function clockText(f) {
  const mins = Math.floor(clamp(f, 0, 0.9999) * 180);
  return `${3 + Math.floor(mins / 60)}:${String(mins % 60).padStart(2, '0')} AM`;
}
const SURFACE = Object.fromEntries(H.ROOMS.map((r) => [r.id, r.floor === 'carpetGrey' ? 'carpet' : /tile|checker/i.test(r.floor) ? 'tile' : 'wood']));
const RUGS = H.FURNITURE.filter((f) => f.t === 'rug').map((f) => ({ l: f.l, rect: H.footprint(f) }));

export default {
  mount(root, ctx) {
    const game = new GrannyGame(root, ctx);
    return {
      onState: (s) => game.onState(s),
      onEvent: (t, p) => game.onEvent(t, p),
      onRoom: () => game.onRoom(),
      destroy: () => game.destroy(),
    };
  },
};

class GrannyGame {
  constructor(root, ctx) {
    this.root = root;
    this.ctx = ctx;
    this.h = ctx.ui.h;
    this.prefs = loadPrefs();
    this.keys = new Set();
    this.p = {
      pos: [10.4, 0, 12.8], vel: [0, 0], yaw: 0, pitch: 0, crouch: false, eye: H.EYE, stamina: 1, battery: 1,
      flash: true, walked: 0, stepAcc: 0, running: false, moving: false,
    };
    this.status = 'loading';
    this.remotes = new Map();
    this.items = new Map();
    this.doorState = {};
    this.lightState = {};
    this.power = true;
    this.pagesFound = 0;
    this.pagesTotal = 0;
    this.exitOpen = false;
    this.granny = null;
    this.vr = null; // what we draw (only catches up with the server while you can't see her)
    this.lightning = { t: -99, strength: 0 };
    this.fear = 0;
    this.red = 0;
    this.black = 0;
    this.shake = 0;
    this.time = 0;
    this.spec = 0;
    this.sendT = 0;
    this.lastSent = '';
    this.msgTimer = null;
    this.cues = { next: 6, bed: 8, creak: 10, sting: 0 };
    this.destroyed = false;
    // Developer hook for automated testing: localStorage['bullis.debug'] = '1' exposes window.__granny.
    try { if (localStorage.getItem('bullis.debug') === '1') window.__granny = this; } catch { /* ignore */ }
    this.buildDom();
    this.ready = this.loadEngine().catch((err) => {
      console.error(err);
      this.fatal('Something went wrong starting Granny.');
    });
  }

  // =================================================================== DOM
  buildDom() {
    const h = this.h;
    this.canvas = h('canvas.vr-canvas', { tabindex: 0 });
    const bar = h('div.vr-bar-fill');
    this.el = {
      loading: h('div.vr-loading', h('div.vr-loading-title', 'GRANNY'), h('div.vr-loading-text', 'Opening the Crawford house…'), h('div.vr-bar', bar)),
      bar,
      dot: h('div.vr-dot'),
      prompt: h('div.vr-prompt'),
      pages: h('div.vr-pages'),
      clock: h('div.vr-clock'),
      battery: h('div.vr-battery', h('span.vr-bat-icon', '🔦'), h('div.vr-bat', h('div.vr-bat-fill'))),
      stamina: h('div.vr-stamina', h('div.vr-stamina-fill')),
      msg: h('div.vr-msg'),
      read: h('div.vr-read'),
      spec: h('div.vr-spec'),
      list: h('div.vr-list'),
      start: h('div.vr-overlay.vr-start'),
      dead: h('div.vr-overlay.vr-dead'),
      fade: h('div.vr-fade'),
      hideView: h('div.vr-hideview'),
    };
    this.wrap = h('div.vr',
      this.canvas, this.el.hideView, this.el.dot, this.el.prompt, this.el.pages, this.el.clock, this.el.battery, this.el.stamina,
      this.el.msg, this.el.read, this.el.spec, this.el.list, this.el.fade, this.el.start, this.el.dead, this.el.loading);
    this.root.append(this.wrap);
    this.touch = matchMedia('(pointer: coarse)').matches && !matchMedia('(pointer: fine)').matches;
    if (this.touch) this.setupTouch();

    this.onKeyDown = (e) => this.keyDown(e);
    this.onKeyUp = (e) => { this.keys.delete(e.code); if (e.code === 'Tab') this.el.list.classList.remove('on'); };
    this.onMouseMove = (e) => {
      if (!this.locked) return;
      const s = this.prefs.sens;
      this.p.yaw -= e.movementX * s;
      this.p.pitch = clamp(this.p.pitch - e.movementY * s, -1.45, 1.45);
    };
    this.onMouseDown = (e) => {
      if (!this.locked) return;
      if (this.status !== 'alive') { this.nextSpectate(); return; }
      if (e.button === 0 && this.readOpen) this.closeRead();
      else if (e.button === 0 || e.button === 2) this.interact();
    };
    this.onLock = () => {
      this.locked = document.pointerLockElement === this.canvas;
      if (!this.locked) { this.keys.clear(); if (this.house && !this.dying) this.showStart(true); } else this.el.start.classList.remove('open');
    };
    this.onResize = () => this.resize();
    this.onVisibility = () => { this.lastSent = ''; this.sendT = 1; this.network(0, true); };
    document.addEventListener('visibilitychange', this.onVisibility);
    window.addEventListener('keydown', this.onKeyDown, true);
    window.addEventListener('keyup', this.onKeyUp, true);
    document.addEventListener('mousemove', this.onMouseMove);
    document.addEventListener('mousedown', this.onMouseDown);
    document.addEventListener('pointerlockchange', this.onLock);
    document.addEventListener('fullscreenchange', this.onResize);
    this.canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    this.canvas.addEventListener('click', () => { if (!this.touch && this.house) this.begin(); });
    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(this.wrap);
  }

  fatal(text) {
    this.el.loading.querySelector('.vr-loading-text').textContent = text;
    this.el.loading.querySelector('.vr-bar').style.display = 'none';
    this.el.loading.style.display = '';
  }

  progress(text, f) {
    this.el.loading.querySelector('.vr-loading-text').textContent = text;
    this.el.bar.style.width = `${Math.round(f * 100)}%`;
  }

  /** Start playing (needs a click: pointer lock + audio). */
  begin() {
    this.audio.start();
    this.started = true;
    if (this.touch) { this.touchPlaying = true; this.el.start.classList.remove('open'); return; }
    try {
      const r = this.canvas.requestPointerLock();
      if (r && r.catch) r.catch(() => {});
    } catch { /* ignore */ }
  }

  get active() { return (this.locked || (this.touch && this.touchPlaying)) && !this.dying; }

  showStart(paused) {
    const h = this.h;
    const k = (key, what) => h('div.vr-key', h('span.kbd', key), h('span', what));
    const gamma = h('input', {
      type: 'range', min: 0.7, max: 1.8, step: 0.05, value: this.prefs.gamma,
      oninput: (e) => { this.prefs.gamma = Number(e.target.value); savePrefs(this.prefs); },
    });
    const sens = h('input', {
      type: 'range', min: 0.0006, max: 0.005, step: 0.0001, value: this.prefs.sens,
      oninput: (e) => { this.prefs.sens = Number(e.target.value); savePrefs(this.prefs); },
    });
    const total = this.pagesTotal || (this.state && this.state.pagesTotal) || 7;
    this.el.start.replaceChildren(h('div.vr-card',
      h('div.vr-title', 'GRANNY'),
      h('div.vr-sub', paused ? 'Paused' : 'The Crawford house · 3:00 AM'),
      !paused && h('p.vr-lore', 'Granny hasn\'t left her bed in years. That\'s what everyone says. She tore the pages out of her diary and hid them all over this house — the ones nobody was ever meant to read.'),
      h('div.vr-goal', `Find ${total} page${total === 1 ? '' : 's'} of her diary, then get out the front door before dawn.`),
      h('div.vr-rule', '👁️ She only moves when nobody can see her. Keep her in your light.'),
      h('div.vr-go-row',
        h('button.btn.btn-xl.vr-go', { onclick: () => this.begin() }, this.touch ? (paused ? 'Resume' : 'Tap to begin') : (paused ? 'Click to resume' : 'Click to begin')),
        this.ctx.fullscreen && h('button.btn.vr-fs', { title: 'Full screen (Esc to leave)', onclick: () => this.ctx.fullscreen.toggle() }, '⛶ Fullscreen')),
      this.touch
        ? h('div.vr-keys', k('Left stick', 'Walk'), k('Drag', 'Look'), k('✋', 'Use / take'), k('🔦', 'Flashlight'), k('🏃', 'Run'), k('⬇', 'Crouch'))
        : h('div.vr-keys', k('WASD', 'Walk'), k('Mouse', 'Look'), k('Shift', 'Run'), k('C / Ctrl', 'Crouch'), k('F', 'Flashlight'), k('E / click', 'Open · switch · take'), k('Tab', 'Who\'s still inside'), k('Esc', 'Pause')),
      h('div.vr-prefs',
        h('label', 'Brightness', gamma),
        !this.touch && h('label', 'Mouse sensitivity', sens),
        h('label', 'Graphics', h('select', {
          onchange: (e) => { this.prefs.quality = e.target.value; savePrefs(this.prefs); this.applyQuality(); },
        }, ['auto', 'high', 'medium', 'low'].map((q) => h('option', { value: q, selected: this.prefs.quality === q },
          q === 'auto' ? `Auto (${this.qualityNow || 'high'})` : q[0].toUpperCase() + q.slice(1)))))),
      h('p.vr-hint', '🎧 Headphones on. Lights off. It\'s much scarier.'),
    ));
    this.el.start.classList.add('open');
  }

  // ================================================================ engine
  async loadEngine() {
    let T;
    try {
      T = await import(THREE_URL);
    } catch (err) {
      this.fatal('Could not load the 3D engine. Restart the server after running npm install.');
      throw err;
    }
    this.T = T;
    let renderer;
    try {
      renderer = new T.WebGLRenderer({ canvas: this.canvas, antialias: false, powerPreference: 'high-performance' });
    } catch (err) {
      this.fatal('This browser or computer doesn\'t support WebGL, which Granny needs.');
      throw err;
    }
    this.renderer = renderer;
    renderer.outputColorSpace = T.LinearSRGBColorSpace;
    renderer.toneMapping = T.NoToneMapping;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = T.PCFShadowMap;
    this.pixelRatio = Math.min(window.devicePixelRatio || 1, 1.5);
    this.scene = new T.Scene();
    this.scene.background = new T.Color(0x000000);
    this.scene.fog = new T.FogExp2(0x000000, 0.035);
    this.camera = new T.PerspectiveCamera(this.prefs.fov, 1, 0.05, 140);
    this.camera.rotation.order = 'YXZ';
    this.scene.add(this.camera);
    this.post = new Post(T, renderer);
    this.lib = new TextureLib(T, renderer);
    const keys = this.lib.keys();
    for (let i = 0; i < keys.length; i++) {
      this.lib.get(keys[i]);
      this.progress('Painting the walls…', (i / keys.length) * 0.75);
      await tick();
      if (this.destroyed) return;
    }
    this.progress('Building the house…', 0.8);
    await tick();
    this.house = buildHouse(T, this.lib);
    this.scene.add(this.house.root);
    this.boxes = H.occluders();
    this.colliders = H.colliders();
    // everything the flashlight beam can land on (for eye adaptation)
    this.beamBoxes = this.boxes.concat(H.FURNITURE.filter((f) => !f.walk).map((f) => {
      const [x0, z0, x1, z1] = H.footprint(f);
      const Y = H.LEVEL_Y[f.l] + (f.y || 0);
      return [x0, Y, z0, x1, Y + f.h, z1];
    }));
    this.exposure = 0.85;
    this.progress('Turning out the lights…', 0.92);
    await tick();
    this.setupLights();
    this.setupFigures();
    this.setupDust();
    this.setupHand();
    this.itemGroup = new T.Group();
    this.scene.add(this.itemGroup);
    this.pageMat = new T.MeshStandardMaterial({ map: this.lib.page(), roughness: 0.85, side: T.DoubleSide });
    const hideMat = new T.MeshBasicMaterial({ visible: false });
    const hideBoxes = { wardrobe: [12.08, 0.1, 1.0, 12.7, 2.0, 2.2], closet: [9.18, 0.05, 4.03, 9.26, 1.55, 4.77], sheeted: [0.15, 0.05, 12.45, 0.8, 1.85, 13.75], bed: [17.8, 0.05, 11.75, 19.4, 0.62, 13.9] };
    for (const hd of H.HIDES) {
      const [x0, y0, z0, x1, y1, z1] = hideBoxes[hd.id];
      const Y = H.LEVEL_Y[hd.l];
      const m = new T.Mesh(new T.BoxGeometry(x1 - x0, y1 - y0, z1 - z0), hideMat);
      m.position.set((x0 + x1) / 2, Y + (y0 + y1) / 2, (z0 + z1) / 2);
      m.userData = { kind: 'hide', id: hd.id };
      this.scene.add(m);
      this.house.interact.push(m);
    }
    this.audio = new HorrorAudio(this.ctx.sound);
    this.raycaster = new T.Raycaster();
    this.applyQuality();
    this.el.loading.style.display = 'none';
    this.loop();
  }

  setupLights() {
    const T = this.T;
    this.hemi = new T.HemisphereLight(0x5a6a88, 0x0a0a0c, 0.05);
    this.scene.add(this.hemi);
    this.storm = new T.DirectionalLight(0xbfd0ff, 0);
    this.storm.position.set(30, 30, -10);
    this.scene.add(this.storm);
    const f = new T.SpotLight(0xfff0d8, 0, 26, 0.42, 0.5, 1.4);
    f.map = this.lib.flashCookie();
    f.castShadow = true;
    f.shadow.mapSize.set(1024, 1024);
    f.shadow.camera.near = 0.1;
    f.shadow.camera.far = 26;
    f.shadow.bias = -0.0004;
    f.shadow.normalBias = 0.02;
    f.shadow.radius = 4;
    this.flash = f;
    this.scene.add(f, f.target);
    this.flashDir = new T.Vector3(0, 0, -1);
    this.pool = [];
    for (let i = 0; i < POOL; i++) {
      const L = new T.PointLight(0xffd0a0, 0, 9, 2);
      this.scene.add(L);
      this.pool.push(L);
    }
    this.remoteFlash = [];
    for (let i = 0; i < FLASH_POOL; i++) {
      const s = new T.SpotLight(0xfff0d8, 0, 22, 0.42, 0.55, 1.4);
      s.map = f.map;
      this.scene.add(s, s.target);
      this.remoteFlash.push(s);
    }
    // a faint red light that lights her face during the jump scare
    this.scareLight = new T.PointLight(0xff6050, 0, 4, 2); // lights her face during the jump scare (your flashlight dies)
    this.camera.add(this.scareLight);
    this.scareLight.position.set(0.05, 0.28, 0.05);
  }

  setupFigures() {
    const T = this.T;
    this.figure = makeGranny(T, this.lib);
    this.scene.add(this.figure.root);
    // her blanket when she's in bed
    this.blanket = new T.Mesh(new T.BoxGeometry(0.98, 0.26, 1.2), new T.MeshStandardMaterial({ color: 0x8a96a4, roughness: 0.95 }));
    this.blanket.castShadow = true;
    this.blanket.receiveShadow = true;
    this.blanket.position.set(H.BED.x, H.UP + 0.72, H.BED.z + 0.45);
    this.scene.add(this.blanket);
    // a second Granny for the jump scare, attached to the camera
    this.scare = makeGranny(T, this.lib, { scare: true });
    this.scare.setPose('reach', 2);
    this.scare.root.visible = false;
    this.camera.add(this.scare.root);
  }

  setupDust() {
    const T = this.T;
    const N = 520;
    const pos = new Float32Array(N * 3);
    for (let i = 0; i < N * 3; i++) pos[i] = Math.random() * 7;
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.BufferAttribute(pos, 3));
    this.dustMat = new T.ShaderMaterial({
      transparent: true, depthWrite: false, blending: T.AdditiveBlending,
      uniforms: { cam: { value: new T.Vector3() }, lp: { value: new T.Vector3() }, ld: { value: new T.Vector3(0, 0, -1) }, on: { value: 0 }, time: { value: 0 } },
      vertexShader: `
        uniform vec3 cam; uniform vec3 lp; uniform vec3 ld; uniform float on; uniform float time; varying float vA;
        void main(){
          vec3 p = mod(position + vec3(sin(time * 0.1 + position.y * 3.0), cos(time * 0.07 + position.x * 2.0), sin(time * 0.09 + position.z)) * 0.15 - cam + 3.5, 7.0) + cam - 3.5;
          vec3 v = p - lp; float d = length(v);
          float c = dot(v / max(d, 0.001), ld);
          vA = on * smoothstep(0.9, 0.97, c) * clamp(1.0 - d / 7.0, 0.0, 1.0) * smoothstep(0.2, 0.8, d);
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_PointSize = clamp(5.0 / -mv.z, 1.0, 4.0);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: 'varying float vA; void main(){ vec2 c = gl_PointCoord - 0.5; float a = smoothstep(0.5, 0.0, length(c)) * vA; gl_FragColor = vec4(vec3(1.0, 0.95, 0.85) * a * 0.5, a); }',
    });
    const pts = new T.Points(g, this.dustMat);
    pts.frustumCulled = false;
    this.scene.add(pts);
    this.dust = pts;
  }

  /** Your flashlight in your hand (bottom right of the screen). */
  setupHand() {
    const T = this.T;
    const g = new T.Group();
    const body = new T.Mesh(new T.CylinderGeometry(0.018, 0.022, 0.2, 14), new T.MeshStandardMaterial({ color: 0x1b1b1d, roughness: 0.45, metalness: 0.7 }));
    body.rotation.x = Math.PI / 2;
    const head = new T.Mesh(new T.CylinderGeometry(0.03, 0.022, 0.05, 16), body.material);
    head.rotation.x = Math.PI / 2;
    head.position.z = -0.12;
    this.lensMat = new T.MeshStandardMaterial({ color: 0x222222, emissive: 0xfff2dd, emissiveIntensity: 0 });
    const lens = new T.Mesh(new T.CircleGeometry(0.027, 16), this.lensMat);
    lens.position.z = -0.146;
    lens.rotation.y = Math.PI;
    const hand = new T.Mesh(new T.CapsuleGeometry(0.035, 0.07, 4, 10), new T.MeshStandardMaterial({ color: 0x4a3a32, roughness: 0.8 }));
    hand.rotation.z = Math.PI / 2;
    hand.position.set(0.0, -0.02, 0.0);
    g.add(body, head, lens, hand);
    g.position.set(0.2, -0.2, -0.38);
    this.hand = g;
    this.camera.add(g);
  }

  /** Graphics quality: 'auto' starts high (medium on phones) and steps down if the frame rate drops. */
  applyQuality(level = null) {
    if (level) this.qualityNow = level;
    else this.qualityNow = this.prefs.quality === 'auto' ? (this.touch ? 'medium' : 'high') : this.prefs.quality;
    const Q = QUALITY[this.qualityNow] || QUALITY.high;
    this.pixelRatio = Math.min(window.devicePixelRatio || 1, Q.pr);
    if (this.flash.shadow.mapSize.x !== Q.shadow) {
      this.flash.shadow.mapSize.set(Q.shadow, Q.shadow);
      if (this.flash.shadow.map) { this.flash.shadow.map.dispose(); this.flash.shadow.map = null; }
    }
    this.post.setQuality({ msaa: Q.msaa, ao: Q.ao, bloom: Q.bloom });
    if (this.dust) this.dust.visible = Q.dust;
    this.fpsLog = [];
    this.resize();
  }

  /** On 'auto', drop a level if the game can't keep ~30 fps. */
  watchFps(dt) {
    if (this.prefs.quality !== 'auto' || this.qualityNow === 'low' || !this.active) return;
    this.fpsLog = this.fpsLog || [];
    this.fpsLog.push(dt);
    if (this.fpsLog.length < 240) return;
    const avg = this.fpsLog.reduce((a, b) => a + b, 0) / this.fpsLog.length;
    this.fpsLog = [];
    if (1 / avg < 30) {
      this.applyQuality(this.qualityNow === 'high' ? 'medium' : 'low');
      this.message(`Graphics lowered to ${this.qualityNow} for smoother play.`, 2500);
    }
  }

  resize() {
    if (!this.renderer) return;
    const w = this.wrap.clientWidth || 800;
    const hgt = this.wrap.clientHeight || 500;
    this.renderer.setPixelRatio(this.pixelRatio);
    this.renderer.setSize(w, hgt, false);
    this.post.setSize(w, hgt, this.pixelRatio);
    this.camera.aspect = w / hgt;
    this.camera.updateProjectionMatrix();
  }

  // ================================================================= state
  async onState(s) {
    await this.ready;
    if (this.destroyed || !this.house) return;
    this.state = s;
    this.pagesFound = s.pagesFound;
    this.pagesTotal = s.pagesTotal;
    this.exitOpen = s.exitOpen;
    this.power = s.power;
    this.lightState = { ...s.lights };
    this.startedAt = s.startedAt;
    this.endsAt = s.endsAt;
    this.nightMs = s.nightMs;
    this.syncItems(s.items);
    for (const [id, open] of Object.entries(s.doors)) this.setDoor(id, open, !this.setup);
    this.sightCache = null;
    this.granny = s.granny;
    if (!this.vr) { this.vr = { ...s.granny }; this.applyFigure(true); }
    this.applyPlayers(s.players);
    if (!this.setup) {
      this.setup = true;
      if (s.me) {
        this.p.pos = s.me.p.slice();
        this.p.yaw = s.me.r[0];
        this.status = s.me.status === 'alive' ? 'alive' : s.me.status;
        if (s.me.hide) this.enterHide(s.me.hide, true);
      } else {
        this.status = 'spectator';
      }
      this.p.battery = 1;
      this.showStart(false);
      this.lastHour = 3;
    } else if (s.me && s.me.status !== 'alive' && this.status === 'alive') {
      this.status = s.me.status;
    }
    this.updateHudNow();
  }

  syncItems(list) {
    const T = this.T;
    const keep = new Set(list.map((i) => i.id));
    for (const [id, m] of this.items) if (!keep.has(id)) { this.itemGroup.remove(m); this.items.delete(id); }
    for (const it of list) {
      if (this.items.has(it.id)) continue;
      let m;
      const y = H.LEVEL_Y[it.l] + it.y;
      if (it.kind === 'page') {
        const g = new T.PlaneGeometry(0.21, 0.297, 4, 4);
        const p = g.attributes.position;
        for (let i = 0; i < p.count; i++) p.setZ(i, Math.sin((p.getX(i) + 0.105) * 15) * 0.004 + p.getY(i) * p.getY(i) * 0.05);
        g.computeVertexNormals();
        g.rotateX(-Math.PI / 2);
        m = new T.Mesh(g, this.pageMat);
        m.position.set(it.x, y + 0.004, it.z);
        m.rotation.y = it.rot;
      } else {
        m = new T.Group();
        const cellMat = new T.MeshStandardMaterial({ color: 0x1a1a1a, roughness: 0.4, metalness: 0.5 });
        const capMat = new T.MeshStandardMaterial({ color: 0xb87333, roughness: 0.3, metalness: 0.9 });
        for (const dx of [-0.016, 0.016]) {
          const c = new T.Mesh(new T.CylinderGeometry(0.0145, 0.0145, 0.05, 14), cellMat);
          c.rotation.z = Math.PI / 2; c.position.set(0, 0.0145, dx);
          const cap = new T.Mesh(new T.CylinderGeometry(0.0145, 0.0145, 0.012, 14), capMat);
          cap.rotation.z = Math.PI / 2; cap.position.set(0.031, 0.0145, dx);
          m.add(c, cap);
        }
        m.position.set(it.x, y, it.z);
        m.rotation.y = it.rot;
      }
      m.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; o.userData = { kind: 'item', id: it.id, itemKind: it.kind }; } });
      m.userData = { kind: 'item', id: it.id, itemKind: it.kind };
      this.itemGroup.add(m);
      this.items.set(it.id, m);
    }
  }

  setDoor(id, open, snap = false, byGranny = false) {
    const d = this.house.doors.get(id);
    if (!d) return;
    const was = this.doorState[id];
    this.doorState[id] = open;
    d.target = open ? 1 : 0;
    d.slow = byGranny;
    if (snap) { d.angle = d.target; this.poseDoor(d); } // (the model too, or it looks shut while it's open)
    this.sightCache = null;
    if (!snap && was !== undefined && was !== open && this.audio) this.audio.door([d.center.x, d.center.y, d.center.z], open, byGranny, this.muffle([d.center.x, d.center.y, d.center.z]));
  }

  applyPlayers(players) {
    const me = this.ctx.me;
    for (const [id, v] of Object.entries(players || {})) {
      if (id === me) {
        if (v.s !== 'alive' && this.status === 'alive') this.status = v.s;
        continue;
      }
      let r = this.remotes.get(id);
      if (!r) {
        const pl = this.ctx.player(id) || { name: 'Player', color: '#777' };
        const av = makePlayer(this.T, pl);
        this.scene.add(av.root);
        r = { av, cur: v.p.slice(), yaw: v.r[0], pitch: v.r[1], t: v, stepAcc: 0, name: pl.name };
        this.remotes.set(id, r);
      }
      r.t = v;
      r.av.root.visible = v.s === 'alive';
    }
  }

  onRoom() {}

  // ================================================================ events
  onEvent(type, p) {
    if (!this.house || this.destroyed) return;
    const me = this.ctx.me;
    switch (type) {
      case 'players': this.applyPlayers(p); break;
      case 'granny': {
        const wasAwake = this.granny && this.granny.awake;
        this.granny = p;
        if (p.awake && !wasAwake) this.monitorOn = true;
        break;
      }
      case 'door':
        this.setDoor(p.id, p.open, false, p.by === 'granny');
        if (p.slam) {
          const c = this.doorCenter(p.id);
          this.audio.slam(c, this.muffle(c));
          if (c && this.distTo(c) < 6) this.shake = Math.max(this.shake, 0.35);
        }
        break;
      case 'hidden':
        if (p.id === this.ctx.me) {
          if (p.hide) this.enterHide(p.hide); else this.leaveHide(p.p);
        }
        break;
      case 'hideFull': this.message('Someone is already hiding in there.'); break;
      case 'locked': {
        const d = H.DOOR[p.id];
        this.audio.locked(this.doorCenter(p.id));
        this.message(d && d.locked === 'exit' ? `Locked. Find all ${this.pagesTotal} pages first.` : 'It won\'t budge.');
        break;
      }
      case 'light': {
        this.lightState[p.id] = p.on;
        const sw = this.house.switches.get(p.id);
        if (sw) this.audio.click([sw.plate.position.x, sw.plate.position.y, sw.plate.position.z]);
        break;
      }
      case 'nopower': this.audio.click(); this.message('Nothing. The power\'s out.'); break;
      case 'power':
        this.power = p.on;
        this.audio.power(p.on);
        if (!p.on) this.message('The power just went out.', 2500);
        break;
      case 'lightning':
        this.lightning = { t: this.time, strength: p.strength || 1, seed: p.seed || 1 };
        this.audio.thunder(p.strength || 1, 0.4 + Math.random() * 2.2);
        break;
      case 'taken': this.taken(p); break;
      case 'exit':
        this.exitOpen = true;
        this.message('Somewhere downstairs, the front door clicks open. GET OUT.', 5000);
        this.audio.sting(0.5);
        this.audio.click(this.doorCenter('front'));
        break;
      case 'awake': this.monitorOn = true; break;
      case 'caught':
        if (p.hide && this.audio) this.audio.slam(null, 0);
        if (p.id === me) { this.hide = null; this.el.hideView.className = 'vr-hideview'; this.jumpScare(true); }
        else {
          const r = this.remotes.get(p.id);
          if (r && this.status === 'alive') this.audio.scream(true);
          this.message(`${this.nameOf(p.id)} is gone.`, 3000);
        }
        break;
      case 'escaped':
        if (p.id === me) {
          this.status = 'escaped';
          this.deadScreen('escaped');
        } else this.message(`${this.nameOf(p.id)} got out.`, 3000);
        break;
      case 'scare': this.jumpScare(false); break;
      case 'revived':
        if (p.id === me) {
          this.status = 'alive';
          this.p.pos = p.p.slice();
          this.el.dead.classList.remove('open');
          this.black = 0;
          this.message('You\'re back. Don\'t let her get you again.');
        }
        break;
      case 'clock': this.endsAt = p.endsAt; this.nightMs = p.nightMs; break;
      case 'left': {
        const r = this.remotes.get(p.id);
        if (r) { this.scene.remove(r.av.root); r.av.dispose(); this.remotes.delete(p.id); }
        break;
      }
      default: break;
    }
  }

  setText(el, text) { if (el.textContent !== text) el.textContent = text; }

  nameOf(id) {
    const pl = this.ctx.player(id);
    return pl ? pl.name : 'Someone';
  }

  doorCenter(id) {
    const d = this.house.doors.get(id);
    return d ? [d.center.x, d.center.y, d.center.z] : null;
  }

  taken(p) {
    const m = this.items.get(p.id);
    if (m) { this.itemGroup.remove(m); this.items.delete(p.id); }
    if (p.kind === 'page') {
      this.pagesFound = p.found;
      this.pagesTotal = p.total;
      if (p.by === this.ctx.me) {
        this.audio.paper();
        this.showRead(H.PAGES[p.text] || '…');
      } else this.message(`${this.nameOf(p.by)} found a page. ${p.found} of ${p.total}.`, 2600);
    } else if (p.kind === 'battery' && p.by === this.ctx.me) {
      this.audio.battery();
      this.p.battery = Math.min(1, this.p.battery + 0.55);
      this.message('Fresh batteries.', 1500);
    }
    this.updateHudNow();
  }

  // ============================================================== messages
  message(text, ms = 2200) {
    const el = this.el.msg;
    el.textContent = text;
    el.classList.add('on');
    clearTimeout(this.msgTimer);
    this.msgTimer = setTimeout(() => el.classList.remove('on'), ms);
  }

  showRead(text) {
    const h = this.h;
    this.readOpen = true;
    this.el.read.replaceChildren(h('div.vr-paper', h('div.vr-paper-text', text), h('div.vr-paper-hint', `Page ${this.pagesFound} of ${this.pagesTotal} · click or E to put it away`)));
    this.el.read.classList.add('on');
    clearTimeout(this.readTimer);
    this.readTimer = setTimeout(() => this.closeRead(), 9000);
  }

  closeRead() {
    this.readOpen = false;
    this.el.read.classList.remove('on');
  }

  deadScreen(kind) {
    const h = this.h;
    this.el.dead.replaceChildren(h('div.vr-card.vr-dead-card',
      h('div.vr-title', kind === 'escaped' ? 'YOU GOT OUT' : 'SHE FOUND YOU'),
      h('p.vr-lore', kind === 'escaped' ? 'Cold rain. Fresh air. You don\'t look back at the house.' : 'You looked away.'),
      h('p.vr-hint', 'Watching through the others\' eyes. Click to switch.'),
      h('button.btn.vr-go', { onclick: () => { this.el.dead.classList.remove('open'); this.begin(); } }, 'Watch')));
    this.el.dead.classList.add('open');
    if (document.pointerLockElement) document.exitPointerLock();
  }

  /** The jump scare: her face rushes at you, red flash, scream. real=false is a staff prank (you live). */
  jumpScare(real) {
    if (this.dying) return;
    const mild = this.state && this.state.jumpscares === 'mild';
    this.dying = true;
    this.scareT = 0;
    this.scareReal = real;
    this.scareMild = mild;
    this.scare.root.visible = true;
    this.audio.scream(mild);
    this.shake = mild ? 0.4 : 1;
    if (real) this.status = 'caught';
  }

  updateScare(dt) {
    if (!this.dying) return;
    this.scareT += dt;
    const t = this.scareT;
    const dur = this.scareMild ? 0.9 : 1.35;
    const s = this.scare.root;
    const k = clamp(t / 0.22, 0, 1);
    s.position.set(Math.sin(t * 60) * 0.01, -1.6 + Math.sin(t * 40) * 0.01, -1.25 + k * 0.85);
    s.rotation.set(0, Math.PI, Math.sin(t * 50) * 0.04);
    this.scareLight.intensity = 3.2 * (0.85 + Math.random() * 0.3);
    this.red = clamp(1 - t / dur, 0, 1) * (this.scareMild ? 0.4 : 0.8);
    if (t > dur * 0.75) this.black = clamp((t - dur * 0.75) / (dur * 0.25), 0, 1);
    if (t >= dur) {
      s.visible = false;
      this.scareLight.intensity = 0;
      this.dying = false;
      this.red = 0;
      if (this.scareReal) {
        this.black = 0.0;
        this.deadScreen('caught');
      } else {
        this.black = 0;
      }
    }
  }

  // ================================================================= input
  keyDown(e) {
    if (this.destroyed) return;
    const t = document.activeElement;
    if (t && /INPUT|TEXTAREA|SELECT/.test(t.tagName) && t !== this.canvas) return;
    if (!this.locked) return;
    const code = e.code;
    e.preventDefault();
    e.stopPropagation();
    if (code === 'Tab') { this.renderList(); this.el.list.classList.add('on'); return; }
    if (e.repeat) { this.keys.add(code); return; }
    this.keys.add(code);
    if (this.status !== 'alive') { if (code === 'Space' || code === 'KeyE') this.nextSpectate(); return; }
    if (code === 'KeyF') this.toggleFlash();
    if (code === 'KeyE') { if (this.readOpen) this.closeRead(); else this.interact(); }
    if (code === 'KeyC' || code === 'ControlLeft') this.p.crouch = !this.p.crouch;
  }

  enterHide(id, quiet = false) {
    const h = H.HIDE[id];
    if (!h) return;
    this.hide = id;
    this.p.flash = false;
    this.p.yaw = h.yaw;
    this.p.pitch = 0;
    this.p.vel = [0, 0];
    this.el.hideView.className = `vr-hideview on ${h.view}`;
    if (!quiet && this.audio) { this.audio.door(this.hideEye(), true, false, 0); this.message(h.watch ? 'Hold your breath.' : 'Through the gap you can see out. She can\'t see in.', 2600); }
  }

  leaveHide(pos) {
    const id = this.hide;
    this.hide = null;
    this.el.hideView.className = 'vr-hideview';
    if (pos) this.p.pos = pos.slice();
    if (id && this.audio) this.audio.door(this.hideEye(id), false, false, 0);
  }

  hideEye(id = this.hide) {
    const h = H.HIDE[id];
    return h ? [h.eye.x, H.LEVEL_Y[h.l] + h.eye.y, h.eye.z] : null;
  }

  toggleFlash() {
    if (this.hide) { this.message('Not in here. She\'d see the light.'); return; }
    if (this.p.battery <= 0.001 && this.state && this.state.battery !== 'infinite') { this.audio.flashlight(false); this.message('Dead. You need batteries.'); return; }
    this.p.flash = !this.p.flash;
    this.audio.flashlight(this.p.flash);
  }

  /** What's under the crosshair (door, switch, page, battery) within reach and not behind a wall. */
  pickTarget() {
    const T = this.T;
    const eye = this.camera.position;
    const dir = new T.Vector3();
    this.camera.getWorldDirection(dir);
    this.raycaster.set(eye, dir);
    this.raycaster.far = H.REACH + 0.4;
    const objs = [...this.house.interact, ...this.itemGroup.children];
    const hits = this.raycaster.intersectObjects(objs, true);
    for (const hit of hits) {
      let o = hit.object;
      while (o && !(o.userData && o.userData.kind)) o = o.parent;
      if (!o) continue;
      const pt = [hit.point.x - dir.x * 0.05, hit.point.y - dir.y * 0.05, hit.point.z - dir.z * 0.05];
      if (!H.clearLine([eye.x, eye.y, eye.z], pt, this.sightBoxes())) continue;
      return { ...o.userData, point: hit.point, dist: hit.distance };
    }
    return null;
  }

  interact() {
    if (this.status !== 'alive' || !this.active) return;
    if (this.hide) { this.ctx.send('unhide', {}); return; }
    const t = this.target;
    if (!t) return;
    if (t.kind === 'hide') { this.ctx.send('hide', { id: t.id }); return; }
    if (t.kind === 'door') this.ctx.send('door', { id: t.id });
    else if (t.kind === 'switch') this.ctx.send('light', { id: t.id });
    else if (t.kind === 'item') this.ctx.send('take', { id: t.id });
  }

  // ================================================================ update
  loop() {
    if (this.destroyed) return;
    this.raf = requestAnimationFrame(() => this.loop());
    const now = performance.now();
    const dt = Math.min(0.05, (now - (this.last || now)) / 1000);
    this.last = now;
    this.time += dt;
    if (!this.house || !this.setup) return;
    this.updatePlayer(dt);
    this.updateCamera(dt);
    this.updateDoors(dt);
    this.updateRemotes(dt);
    this.updateGranny(dt);
    this.updateLights(dt);
    this.updateFlashlight(dt);
    this.updateWorld(dt);
    this.updateScare(dt);
    this.updateAudio(dt);
    this.updateHud(dt);
    this.network(dt);
    if (this.touchUi) this.touchUi.update();
    const flashSky = this.lightningLevel();
    this.adaptExposure(dt);
    this.watchFps(dt);
    this.post.render(this.scene, this.camera, {
      time: this.time, exposure: this.exposure, fear: this.fear * (this.granny && this.granny.awake ? 0.85 : 0.3), flash: flashSky * 0.06,
      red: this.red, black: this.black, gamma: this.prefs.gamma,
    });
  }

  /**
   * Eye adaptation: how far does the beam go before it lands on something? A wall a metre away lit by your
   * flashlight is blinding, so the "camera" stops down; pointing into the dark it opens back up.
   */
  adaptExposure(dt) {
    if (this.dying) { this.exposure = 0.9; return; } // the jump scare is lit on its own (see updateScare)
    let target = 0.95;
    if (this.flashOn && this.flash.intensity > 1) {
      const o = this.flash.position; const d = this.flashDir;
      let best = 26;
      const ox = o.x; const oy = o.y; const oz = o.z; const dx = d.x; const dy = d.y; const dz = d.z;
      // people stand in the beam too
      const people = [];
      if (this.vr && this.vr.pose !== 'bed') people.push([this.vr.x - 0.25, this.vr.y, this.vr.z - 0.25, this.vr.x + 0.25, this.vr.y + 1.7, this.vr.z + 0.25]);
      for (const r of this.remotes.values()) if (r.t.s === 'alive') people.push([r.cur[0] - 0.25, r.cur[1], r.cur[2] - 0.25, r.cur[0] + 0.25, r.cur[1] + 1.8, r.cur[2] + 0.25]);
      for (const b of people.length ? this.beamBoxes.concat(people) : this.beamBoxes) {
        let t0 = 0.05; let t1 = best;
        let ok = true;
        for (let i = 0; i < 3 && ok; i++) {
          const oo = i === 0 ? ox : i === 1 ? oy : oz; const dd = i === 0 ? dx : i === 1 ? dy : dz;
          if (Math.abs(dd) < 1e-9) { if (oo < b[i] || oo > b[i + 3]) ok = false; continue; }
          let a = (b[i] - oo) / dd; let c = (b[i + 3] - oo) / dd;
          if (a > c) { const tmp = a; a = c; c = tmp; }
          if (a > t0) t0 = a;
          if (c < t1) t1 = c;
          if (t0 > t1) ok = false;
        }
        if (ok && t0 < best) best = t0;
      }
      const lvl = H.LEVEL_Y[H.levelOf(oy - 1)];
      if (dy < -1e-3) best = Math.min(best, (lvl - oy) / dy);
      if (dy > 1e-3) best = Math.min(best, (lvl + H.CEIL - oy) / dy);
      const E = this.flash.intensity / Math.max(0.35, best) ** 1.4; // lux on what you're pointing at
      target = clamp(0.95 * (28 / (E + 4)) ** 0.7, 0.1, 1.05);
    }
    this.exposure += (target - this.exposure) * Math.min(1, dt * (target < this.exposure ? 3 : 1.2));
  }

  /** Solid things on a storey: walls, furniture, and doors that are shut. */
  blocked(level, x, z, y) {
    for (const r of this.colliders[level]) if (circleRect(x, z, RADIUS, r)) return true;
    for (const d of H.DOORS) if (d.l === level && !this.doorState[d.id] && circleRect(x, z, RADIUS * 0.9, H.doorRect(d))) return true;
    const g = H.groundAt(x, z, y);
    if (g - y > 0.45) return true;
    return false;
  }

  updatePlayer(dt) {
    const p = this.p;
    if (this.status !== 'alive' || this.dying) { p.moving = false; return; }
    if (this.hide) {
      // you can only look around a little from in there
      const h = H.HIDE[this.hide];
      let d = ((p.yaw - h.yaw + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI;
      d = clamp(d, -0.75, 0.75);
      p.yaw = h.yaw + d;
      p.pitch = clamp(p.pitch, -0.4, 0.35);
      p.moving = false;
      p.running = false;
      p.stamina = Math.min(1, p.stamina + dt / STAMINA_TIME);
      return;
    }
    const k = this.keys;
    const act = this.active && !this.readOpen;
    let fwd = act ? (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0) - (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0) : 0;
    let str = act ? (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0) - (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0) : 0;
    if (act && this.touch) { fwd += this.touchMove[1]; str += this.touchMove[0]; }
    const len = Math.hypot(fwd, str);
    const wantRun = act && (k.has('ShiftLeft') || k.has('ShiftRight') || (this.touch && this.touchRun)) && fwd > 0 && !p.crouch;
    p.running = wantRun && p.stamina > 0.02 && len > 0.1;
    p.stamina = clamp(p.stamina + (p.running ? -dt / STAMINA_TIME : dt / (STAMINA_TIME * 1.6)), 0, 1);
    if (p.stamina < 0.02) this.winded = 2.5;
    this.winded = Math.max(0, (this.winded || 0) - dt);
    const speed = p.crouch ? SPEED.crouch : p.running && !this.winded ? SPEED.run : SPEED.walk;
    const sy = Math.sin(p.yaw); const cy = Math.cos(p.yaw);
    let wx = -sy * fwd + cy * str; let wz = -cy * fwd - sy * str;
    if (len > 0) { const m = Math.min(1, len) / len; wx *= m * speed; wz *= m * speed; }
    const a = Math.min(1, dt * 10);
    p.vel[0] += (wx - p.vel[0]) * a;
    p.vel[1] += (wz - p.vel[1]) * a;
    const level = H.levelOf(p.pos[1] + 0.05);
    const before = p.pos.slice();
    const steps = Math.max(1, Math.ceil(Math.hypot(p.vel[0], p.vel[1]) * dt / 0.1));
    for (let i = 0; i < steps; i++) {
      const nx = p.pos[0] + (p.vel[0] * dt) / steps;
      if (!this.blocked(level, nx, p.pos[2], p.pos[1])) p.pos[0] = nx; else p.vel[0] *= 0.3;
      const nz = p.pos[2] + (p.vel[1] * dt) / steps;
      if (!this.blocked(level, p.pos[0], nz, p.pos[1])) p.pos[2] = nz; else p.vel[1] *= 0.3;
      p.pos[1] = H.groundAt(p.pos[0], p.pos[2], p.pos[1]);
    }
    const moved = Math.hypot(p.pos[0] - before[0], p.pos[2] - before[2]);
    p.moving = moved > 0.002;
    p.walked += moved;
    p.stepAcc += moved;
    const stride = p.crouch ? 0.55 : p.running ? 0.95 : 0.72;
    if (p.stepAcc > stride) {
      p.stepAcc = 0;
      this.audio.footstep(this.surfaceAt(p.pos), null, p.crouch ? 0.15 : p.running ? 0.9 : 0.45);
    }
    // through the open front door: out!
    if (this.exitOpen && this.doorState.front && p.pos[2] > H.EXIT_Z && !this.escapeSent) {
      this.escapeSent = true;
      this.ctx.send('escape', {});
    }
  }

  surfaceAt(pos) {
    const l = H.levelOf(pos[1] + 0.05);
    for (const r of RUGS) if (r.l === l && circleRect(pos[0], pos[2], 0.01, r.rect)) return 'carpet';
    const room = H.roomAt(l, pos[0], pos[2]);
    return room ? SURFACE[room.id] : 'wood';
  }

  /** Where the camera is: you, or the player you're watching. */
  viewSource() {
    if (this.status === 'alive' || this.dying) return null;
    const alive = [...this.remotes.entries()].filter(([, r]) => r.t.s === 'alive');
    if (!alive.length) return null;
    const [id, r] = alive[((this.spec % alive.length) + alive.length) % alive.length];
    return { id, r };
  }

  nextSpectate() {
    this.spec++;
    const v = this.viewSource();
    if (v) this.el.spec.textContent = `Watching ${this.nameOf(v.id)} · click to switch`;
  }

  updateCamera(dt) {
    const p = this.p;
    const cam = this.camera;
    const src = this.viewSource();
    let eye; let yaw; let pitch;
    if (src) {
      const r = src.r;
      eye = r.t.h ? this.hideEye(r.t.h) : [r.cur[0], r.cur[1] + ((r.t.f & 2) ? H.CROUCH_EYE : H.EYE), r.cur[2]];
      this.el.hideView.className = r.t.h ? `vr-hideview on ${H.HIDE[r.t.h].view}` : this.hide ? this.el.hideView.className : 'vr-hideview';
      yaw = r.yaw; pitch = r.pitch;
      this.el.spec.classList.add('on');
      this.setText(this.el.spec, `Watching ${this.nameOf(src.id)}${this.touch ? '' : ' · click to switch'}`);
    } else {
      this.el.spec.classList.toggle('on', this.status !== 'alive' && !this.dying);
      if (this.status !== 'alive' && !this.dying) this.setText(this.el.spec, 'Nobody left inside.');
      const target = p.crouch ? H.CROUCH_EYE : H.EYE;
      p.eye += (target - p.eye) * Math.min(1, dt * 8);
      eye = this.hide ? this.hideEye() : [p.pos[0], p.pos[1] + p.eye, p.pos[2]];
      yaw = p.yaw; pitch = p.pitch;
    }
    // head bob (walking), breathing sway (standing), shake (scares)
    const speed = Math.hypot(p.vel[0], p.vel[1]);
    const bobAmt = this.prefs.bob && !src ? Math.min(1, speed / 1.6) : 0;
    const ph = p.walked * (Math.PI / (p.running ? 0.95 : 0.72));
    const bobY = Math.abs(Math.sin(ph)) * 0.045 * bobAmt + Math.sin(this.time * 1.7) * 0.004;
    const bobX = Math.cos(ph) * 0.025 * bobAmt;
    this.shake = Math.max(0, this.shake - dt * 1.4);
    const sh = this.shake * 0.05;
    const rx = Math.cos(yaw); const rz = -Math.sin(yaw);
    cam.position.set(eye[0] + rx * bobX + (Math.random() - 0.5) * sh, eye[1] + bobY + (Math.random() - 0.5) * sh, eye[2] + rz * bobX + (Math.random() - 0.5) * sh);
    cam.rotation.set(pitch + (Math.random() - 0.5) * sh * 0.5, yaw, Math.sin(ph) * 0.004 * bobAmt + (Math.random() - 0.5) * sh * 0.3);
    const fov = this.prefs.fov * (p.running && !src ? 1.06 : 1);
    if (Math.abs(cam.fov - fov) > 0.05) { cam.fov += (fov - cam.fov) * Math.min(1, dt * 6); cam.updateProjectionMatrix(); }
    this.viewEye = eye;
    this.viewYaw = yaw;
    this.viewPitch = pitch;
    // the flashlight in your hand
    this.hand.visible = !src && this.status === 'alive' && !this.hide;
    this.hand.position.set(0.2 + bobX * 0.6, -0.2 - bobY * 0.5, -0.38);
    if (this.audio) {
      const fwd = H.lookDir(yaw, pitch);
      this.audio.setListener([cam.position.x, cam.position.y, cam.position.z], fwd);
    }
  }

  updateDoors(dt) {
    for (const d of this.house.doors.values()) {
      if (d.angle === d.target) continue;
      const sp = d.slow ? 0.7 : 1.8;
      d.angle = d.target > d.angle ? Math.min(d.target, d.angle + dt * sp) : Math.max(d.target, d.angle - dt * sp);
      this.poseDoor(d);
    }
  }

  poseDoor(d) {
    const e = d.angle * d.angle * (3 - 2 * d.angle);
    d.pivot.rotation.y = d.baseAngle + d.openAngle * e;
  }

  updateRemotes(dt) {
    const k = 1 - Math.exp(-14 * dt);
    const watching = this.viewSource();
    for (const [id, r] of this.remotes) {
      const t = r.t;
      r.av.root.visible = t.s === 'alive' && !t.h && !(watching && watching.id === id); // hidden, or the body we're looking out of
      const prev = r.cur.slice();
      for (let i = 0; i < 3; i++) r.cur[i] += (t.p[i] - r.cur[i]) * k;
      if (Math.hypot(t.p[0] - r.cur[0], t.p[2] - r.cur[2]) > 4) r.cur = t.p.slice();
      r.yaw = lerpAngle(r.yaw, t.r[0], k);
      r.pitch += (t.r[1] - r.pitch) * k;
      const sp = Math.hypot(r.cur[0] - prev[0], r.cur[2] - prev[2]) / Math.max(dt, 1e-3);
      r.av.root.position.set(r.cur[0], r.cur[1], r.cur[2]);
      r.av.root.rotation.y = r.yaw;
      r.av.animate(dt, sp, r.pitch, t.f || 0);
      const d = Math.hypot(r.cur[0] - this.camera.position.x, r.cur[2] - this.camera.position.z);
      r.av.tint(d < 7 ? 0.75 : 0);
      r.stepAcc += sp * dt;
      if (r.stepAcc > ((t.f & 4) ? 0.95 : 0.72) && t.s === 'alive') {
        r.stepAcc = 0;
        const pos = [r.cur[0], r.cur[1] + 0.05, r.cur[2]];
        if (d < 18) this.audio.footstep(this.surfaceAt(r.cur), pos, (t.f & 2) ? 0.15 : (t.f & 4) ? 0.9 : 0.45, this.muffle(pos));
      }
    }
  }

  /** Static sight blockers + doors that are currently shut. */
  sightBoxes() {
    if (!this.sightCache) this.sightCache = this.boxes.concat(H.DOORS.filter((d) => !this.doorState[d.id]).map((d) => H.doorBox(d)));
    return this.sightCache;
  }

  /** How muffled a sound at pos is (walls in the way). */
  muffle(pos) {
    if (!pos) return 0;
    const c = this.camera.position;
    return H.clearLine([c.x, c.y, c.z], pos, this.sightBoxes()) ? 0 : 0.75;
  }

  /** All flashlight beams that are on right now: mine + everyone else's. */
  beams() {
    const out = [];
    if (this.status === 'alive' && this.flashOn) out.push({ eye: this.viewEye, dir: this.flashDir.toArray() });
    for (const [, r] of this.remotes) if (r.t.s === 'alive' && (r.t.f & 1) && !r.t.h) out.push({ eye: [r.cur[0], r.cur[1] + H.EYE, r.cur[2]], dir: H.lookDir(r.yaw, r.pitch) });
    return out;
  }

  lightningLevel() {
    const t = this.time - this.lightning.t;
    if (t < 0 || t > 1.2) return 0;
    const s = this.lightning.strength;
    const pulse = t < 0.07 ? 1 : t < 0.13 ? 0.15 : t < 0.22 ? 0.85 : Math.exp(-(t - 0.22) * 7) * 0.6;
    return s * pulse;
  }

  /** Can the current view see her (same rules as the server)? */
  canSeeGranny(v) {
    const env = {
      boxes: this.sightBoxes(), flashes: this.beams(), lightning: this.time - this.lightning.t < 0.38,
      lit: (pt) => H.isLit(pt, this.lightState, this.power),
    };
    return H.canSee({ eye: this.viewEye, dir: H.lookDir(this.viewYaw, this.viewPitch) }, H.grannyPoints(v), env);
  }

  applyFigure(force) {
    const v = this.vr;
    if (force || this.figure.pose !== v.pose || this.figure.variant !== v.variant) this.figure.setPose(v.pose, v.variant);
    this.figure.place(v.x, v.y, v.z, v.yaw);
    this.blanket.visible = v.pose === 'bed';
  }

  updateGranny(dt) {
    const sv = this.granny;
    const R = this.vr;
    if (!sv || !R) return;
    const mine = !this.viewSource();
    const visible = mine && (this.blind || (this.hide && !H.HIDE[this.hide].watch)) ? false : this.canSeeGranny(R);
    if (!visible) {
      const moved = Math.hypot(sv.x - R.x, sv.z - R.z) + Math.abs(sv.y - R.y);
      if (moved > 0.0005 || sv.pose !== R.pose || sv.variant !== R.variant || sv.yaw !== R.yaw) {
        const posePrev = R.pose;
        Object.assign(R, sv);
        this.applyFigure(false);
        if (moved < 3 && R.pose !== 'bed') {
          R.stepAcc = (R.stepAcc || 0) + moved;
          if (R.stepAcc > 0.62) {
            R.stepAcc = 0;
            const pos = [R.x, R.y + 0.05, R.z];
            if (this.distTo(pos) < 16) this.audio.footstep(this.surfaceAt([R.x, R.y, R.z]), pos, 0.3, this.muffle(pos), true);
          }
        }
        if (posePrev === 'bed' && R.pose !== 'bed') this.audio.creak([R.x, R.y + 0.6, R.z], 1.2, this.muffle([R.x, R.y + 0.6, R.z]));
      }
    }
    // first sight of her up close: sting
    const d = this.distTo([R.x, R.y + 1, R.z]);
    this.cues.sting -= dt;
    if (visible && !R.wasVisible && sv.awake && d < 5.5 && this.cues.sting <= 0 && this.status === 'alive') {
      this.cues.sting = 9;
      this.audio.sting(clamp(1.3 - d / 6, 0.4, 1));
      this.shake = Math.max(this.shake, 0.25);
    }
    // staring at her for a long time: a tiny twitch
    R.seenT = visible ? (R.seenT || 0) + dt : 0;
    if (R.seenT > 7 && Math.random() < dt * 0.15 && R.pose !== 'bed') {
      this.figure.doTwitch();
      this.audio.bones([R.x, R.y + 1.5, R.z], 0);
    }
    R.wasVisible = visible;
    this.grannyVisible = visible;
    this.figure.update(dt, false);
    // fear
    const awake = sv.awake;
    const level = Math.abs((this.viewEye ? this.viewEye[1] : 0) - (R.y + 1.5)) > 2 ? 4 : 0;
    const near = clamp(1 - (d + level - 1.5) / 9, 0, 1);
    const want = awake ? near * (visible ? 1 : 0.8) : near * 0.25;
    this.fear += (want - this.fear) * Math.min(1, dt * 2);
  }

  distTo(pos) {
    const c = this.camera.position;
    return Math.hypot(pos[0] - c.x, pos[1] - c.y, pos[2] - c.z);
  }

  /** Real lights for the nearest lamps that are on; bulbs glow; lights near Granny flicker. */
  updateLights(dt) {
    const cam = this.camera.position;
    const R = this.vr;
    const level = H.levelOf(this.viewEye ? this.viewEye[1] - 1 : 0);
    const cands = [];
    for (const f of this.house.fixtures) {
      const on = this.power && (f.always || this.lightState[f.id]);
      let flick = 1;
      if (f.flicker === 'fire') flick = 0.75 + Math.sin(this.time * 9.1 + f.pos.x) * 0.1 + Math.sin(this.time * 23.7) * 0.07 + Math.random() * 0.08;
      if (R && this.granny && this.granny.awake && Math.hypot(f.pos.x - R.x, f.pos.z - R.z) < 5 && Math.abs(f.pos.y - R.y) < 3.5) flick *= Math.random() < 0.18 ? 0.15 : 1;
      if (on && f.restore && this.time < f.restore) flick *= Math.random() < 0.5 ? 0.1 : 1;
      for (const m of f.mats) m.mat.emissiveIntensity = on ? m.on * flick : 0;
      if (!on) { f.wasOn = false; continue; }
      if (!f.wasOn) { f.wasOn = true; f.restore = this.time + 0.4; }
      const d = f.pos.distanceTo(cam) + (f.level !== level ? 7 : 0);
      if (d < 20) cands.push([d, f, flick]);
    }
    cands.sort((a, b) => a[0] - b[0]);
    for (let i = 0; i < POOL; i++) {
      const L = this.pool[i];
      const c = cands[i];
      if (c) {
        const f = c[1];
        if (L.userData.f !== f) { L.userData.f = f; L.intensity = 0; }
        L.position.copy(f.pos);
        L.color.setRGB(f.color[0], f.color[1], f.color[2]);
        L.distance = f.range;
        const target = f.power * LIGHT_SCALE * c[2];
        L.intensity += (target - L.intensity) * Math.min(1, dt * 14);
      } else {
        L.intensity += (0 - L.intensity) * Math.min(1, dt * 14);
        L.userData.f = null;
      }
    }
  }

  updateFlashlight(dt) {
    const T = this.T;
    const f = this.flash;
    const src = this.viewSource();
    const cam = this.camera;
    const look = new T.Vector3();
    cam.getWorldDirection(look);
    // your hand lags a little behind where you look
    this.flashDir.lerp(look, Math.min(1, dt * (src ? 12 : 9))).normalize();
    const right = new T.Vector3().crossVectors(look, cam.up).normalize();
    // the beam starts just in front of the flashlight in your hand (so it doesn't light up your own hand)
    const origin = cam.position.clone().addScaledVector(right, src ? 0.1 : 0.17).add(new T.Vector3(0, -0.15, 0)).addScaledVector(look, 0.48);
    f.position.copy(origin);
    f.target.position.copy(origin).addScaledVector(this.flashDir, 6);
    let on; let level = 1;
    if (src) on = Boolean(src.r.t.f & 1);
    else {
      on = this.status === 'alive' && this.p.flash;
      if (on && this.state && this.state.battery !== 'infinite') {
        this.p.battery = Math.max(0, this.p.battery - dt * BATTERY_DRAIN);
        if (this.p.battery <= 0) { this.p.flash = false; on = false; this.audio.flashlight(false); this.message('Your flashlight died.', 2500); }
        level = this.p.battery < 0.15 ? 0.45 + this.p.battery * 3 : 0.8 + this.p.battery * 0.2;
        if (this.p.battery < 0.12 && Math.random() < dt * 4) level *= 0.2;
      }
    }
    // she messes with lights when she's close, and your flashlight dies when she gets you
    if (this.granny && this.granny.awake && this.vr && this.distTo([this.vr.x, this.vr.y + 1, this.vr.z]) < 4.5 && Math.random() < dt * 6) level *= 0.25;
    if (this.dying) level = 0;
    this.flashOn = on;
    const want = on ? FLASH_POWER * level : 0;
    f.intensity += (want - f.intensity) * Math.min(1, dt * 30);
    this.lensMat.emissiveIntensity = on ? 1.4 * level : 0;
    this.dustMat.uniforms.cam.value.copy(cam.position);
    this.dustMat.uniforms.lp.value.copy(origin);
    this.dustMat.uniforms.ld.value.copy(this.flashDir);
    this.dustMat.uniforms.on.value = on ? level : 0;
    this.dustMat.uniforms.time.value = this.time;
    // other people's flashlights (not the one we're watching through)
    const others = [...this.remotes.entries()]
      .filter(([id, r]) => r.t.s === 'alive' && (r.t.f & 1) && !r.t.h && (!src || src.id !== id))
      .map(([, r]) => r)
      .sort((a, b) => this.distTo(a.cur) - this.distTo(b.cur));
    for (let i = 0; i < FLASH_POOL; i++) {
      const s = this.remoteFlash[i];
      const r = others[i];
      if (r && this.distTo(r.cur) < 24) {
        const tip = new T.Vector3();
        r.av.tip.getWorldPosition(tip);
        s.position.copy(tip);
        const d = H.lookDir(r.yaw, r.pitch);
        s.target.position.set(tip.x + d[0] * 6, tip.y + d[1] * 6, tip.z + d[2] * 6);
        s.intensity = FLASH_POWER * 0.85;
      } else s.intensity = 0;
    }
  }

  /** Clock, fire, monitor light, rocking chair, lightning on the windows. */
  updateWorld(dt) {
    const house = this.house;
    const nightF = this.nightFraction();
    if (house.clock) {
      house.clock.pendulum.rotation.z = Math.sin(this.time * Math.PI) * 0.12;
      const mins = nightF * 180;
      house.clock.minute.rotation.z = -((mins % 60) / 60) * Math.PI * 2;
      house.clock.hour.rotation.z = -((3 + mins / 60) / 12) * Math.PI * 2;
      const hour = 3 + Math.floor(mins / 60);
      if (this.lastHour && hour > this.lastHour && hour < 6) {
        const c = house.clock.pos;
        this.audio.chime(hour, [c.x, c.y, c.z], this.muffle([c.x, c.y, c.z]));
      }
      this.lastHour = hour;
    }
    for (const m of house.monitorLeds) m.emissiveIntensity = this.monitorOn && this.granny && !this.granny.frozen && this.power ? (Math.sin(this.time * 9) > 0 ? 4 : 0.5) : 0;
    if (house.rocker) {
      const r = house.rocker;
      const near = this.vr && Math.hypot(this.vr.x - 6.2, this.vr.z - 9.0) < 4 && this.vr.y > 2;
      if (near || Math.random() < dt / 50) r.push = Math.max(r.push || 0, near ? 1 : 0.6);
      r.push = Math.max(0, (r.push || 0) - dt * 0.12);
      r.phase += dt * 2.6;
      r.group.rotation.x = r.base + Math.sin(r.phase) * 0.09 * r.push;
    }
    const L = this.lightningLevel();
    house.glassMat.uniforms.time.value = this.time;
    house.glassMat.uniforms.flash.value = L;
    house.rain.uniforms.time.value = this.time;
    house.rain.uniforms.flash.value = L * 0.6;
    house.backdropMat.color.setScalar(0.55 + L * 7);
    house.groundMat.color.setRGB(0.04 + L * 0.5, 0.05 + L * 0.55, 0.05 + L * 0.6);
    this.hemi.intensity = 0.05 + L * 0.9;
    this.storm.intensity = L * 2.2;
  }

  nightFraction() {
    if (!this.endsAt) return 0;
    const now = this.ctx.serverNow();
    return clamp((now - this.startedAt) / Math.max(1, this.endsAt - this.startedAt), 0, 1);
  }

  updateAudio(dt) {
    const a = this.audio;
    if (!a || !a.ctx) return;
    const pos = this.viewEye || [10, 1.6, 12];
    const up = pos[1] > H.UP;
    // rain is louder near windows and upstairs under the roof
    let nearWin = 9;
    for (const w of H.WALLS) {
      if (!w.ext || w.l !== H.levelOf(pos[1] - 1)) continue;
      for (const o of w.open || []) {
        if (o.kind !== 'window') continue;
        const mid = (o.a + o.b) / 2;
        const [wx, wz] = w.axis === 'x' ? [mid, w.at] : [w.at, mid];
        nearWin = Math.min(nearWin, Math.hypot(pos[0] - wx, pos[2] - wz));
      }
    }
    const R = this.vr;
    const sv = this.granny;
    const awake = sv && sv.awake;
    const d = R ? this.distTo([R.x, R.y + 1, R.z]) : 99;
    const c = this.house.clock ? this.house.clock.pos : null;
    a.update(dt, {
      rain: clamp(1 - nearWin / 6, 0, 1),
      roof: up ? 1 : 0.25,
      fear: this.status === 'alive' ? this.fear : 0,
      dread: awake ? clamp(this.fear * 1.2, 0, 1) : 0.15,
      breath: this.status === 'alive' ? Math.max(1 - this.p.stamina, this.fear * 0.7) : 0,
      clockPos: c ? [c.x, c.y, c.z] : null,
      clockMuffle: c ? this.muffle([c.x, c.y, c.z]) : 0,
      monitor: this.monitorOn && sv && !sv.frozen && this.power && this.house.monitorPos && this.house.monitorPos.distanceTo(this.camera.position) < 9 ? 1 : 0,
      monitorPos: this.house.monitorPos ? [this.house.monitorPos.x, this.house.monitorPos.y, this.house.monitorPos.z] : null,
    });
    // her little noises, only when she's out of sight
    this.cues.next -= dt;
    if (R && awake && !this.grannyVisible && d < 10 && this.cues.next <= 0) {
      this.cues.next = 7 + Math.random() * 14;
      const hp = [R.x, R.y + 1.5, R.z];
      const r = Math.random();
      if (r < 0.4) a.whisper(hp, this.muffle(hp)); else if (r < 0.7) a.bones(hp, this.muffle(hp)); else a.creak(hp, 0.9, this.muffle(hp));
    }
    // she knocks on a shut door between you
    this.cues.knock = (this.cues.knock ?? 6) - dt;
    if (R && awake && !this.grannyVisible && this.cues.knock <= 0 && this.status === 'alive') {
      for (const d of H.DOORS) {
        if (this.doorState[d.id] || d.locked) continue;
        const c = this.doorCenter(d.id);
        if (this.distTo(c) < 4 && Math.hypot(R.x - c[0], R.z - c[2]) < 2.2 && Math.abs(R.y + 1.1 - c[1]) < 1.5 && this.muffle([R.x, R.y + 1.4, R.z]) > 0) {
          this.audio.knock(c, 2 + Math.floor(Math.random() * 3), 0.35);
          this.cues.knock = 18 + Math.random() * 15;
          break;
        }
      }
    }
    // passing the piano in the dark
    this.cues.piano = (this.cues.piano ?? 0) - dt;
    if (R && awake && !this.grannyVisible && this.cues.piano <= 0 && R.y < 1 && Math.hypot(R.x - 7.4, R.z - 8.6) < 1.3) {
      this.cues.piano = 40;
      this.audio.piano([7.63, 1.0, 8.4], this.muffle([7.63, 1.0, 8.4]));
    }
    // humming from her bed before she wakes
    this.cues.bed -= dt;
    if (R && !awake && d < 9 && this.cues.bed <= 0) {
      this.cues.bed = 12 + Math.random() * 16;
      a.hum([R.x, R.y + 0.4, R.z], this.muffle([R.x, R.y + 0.4, R.z]));
    }
    // the house settling around you
    this.cues.creak -= dt;
    if (this.cues.creak <= 0) {
      this.cues.creak = 6 + Math.random() * 14;
      const ang = Math.random() * Math.PI * 2;
      const p2 = [pos[0] + Math.cos(ang) * (3 + Math.random() * 6), pos[1] + (Math.random() - 0.3) * 2, pos[2] + Math.sin(ang) * (3 + Math.random() * 6)];
      a.creak(p2, 0.5, 0.4);
    }
  }

  // =================================================================== HUD
  updateHudNow() {
    this.el.pages.textContent = `📄 ${this.pagesFound} / ${this.pagesTotal}${this.exitOpen ? ' · the front door is open' : ''}`;
    this.el.pages.classList.toggle('done', this.exitOpen);
  }

  updateHud() {
    const clock = clockText(this.nightFraction());
    if (this.el.clock.textContent !== clock) this.el.clock.textContent = clock;
    const alive = this.status === 'alive' && !this.dying;
    this.el.battery.style.display = alive ? '' : 'none';
    const infinite = this.state && this.state.battery === 'infinite';
    this.el.battery.querySelector('.vr-bat-fill').style.width = `${Math.round((infinite ? 1 : this.p.battery) * 100)}%`;
    this.el.battery.classList.toggle('low', !infinite && this.p.battery < 0.2);
    this.el.battery.classList.toggle('off', !this.flashOn);
    this.el.stamina.classList.toggle('on', alive && this.p.stamina < 0.98);
    this.el.stamina.firstChild.style.width = `${Math.round(this.p.stamina * 100)}%`;
    // interaction prompt
    this.target = alive && this.active && !this.hide ? this.pickTarget() : null;
    let prompt = '';
    const t = this.target;
    if (t) {
      const key = this.touch ? '✋' : 'E';
      if (t.kind === 'door') {
        const d = H.DOOR[t.id];
        prompt = `${key} · ${this.doorState[t.id] ? 'Close' : 'Open'} the ${d && d.name ? d.name : 'door'}`;
      } else if (t.kind === 'switch') prompt = `${key} · Light switch`;
      else if (t.kind === 'hide') prompt = `${key} · Hide ${t.id === 'bed' ? 'under the bed' : `in the ${H.HIDE[t.id].name}`}`;
      else if (t.kind === 'item') prompt = `${key} · ${t.itemKind === 'page' ? 'Take the page' : 'Take the batteries'}`;
    }
    if (this.hide && alive) prompt = `${this.touch ? '✋' : 'E'} · Get out`;
    if (this.el.prompt.textContent !== prompt) this.el.prompt.textContent = prompt;
    this.el.prompt.classList.toggle('on', Boolean(prompt));
    this.el.dot.classList.toggle('on', Boolean(prompt));
  }

  renderList() {
    const h = this.h;
    const room = this.ctx.room();
    const rows = (room ? room.participantIds || [] : []).map((id) => {
      const st = id === this.ctx.me ? this.status : (this.remotes.get(id) && this.remotes.get(id).t.s) || 'alive';
      const label = { alive: 'inside', caught: 'taken', escaped: 'got out', dawn: 'inside at dawn', gone: 'left' }[st] || st;
      return h(`div.vr-list-row.${st}`, h('span', this.nameOf(id)), h('span.vr-list-st', label));
    });
    this.el.list.replaceChildren(h('div.vr-list-title', `📄 ${this.pagesFound} / ${this.pagesTotal} pages`), ...rows);
  }

  // =============================================================== network
  /** Are your eyes off the house right now? (paused, another tab, reading a page) */
  get blind() { return !this.active || document.hidden || this.readOpen; }

  network(dt, force = false) {
    this.sendT += dt;
    if ((!force && this.sendT < 1 / SEND_HZ) || this.status !== 'alive') return;
    this.sendT = 0;
    const p = this.p;
    const f = (this.flashOn ? 1 : 0) | (p.crouch ? 2 : 0) | (p.running ? 4 : 0) | (p.moving ? 8 : 0) | (this.blind ? 16 : 0);
    const msg = { p: p.pos.map((n) => Math.round(n * 100) / 100), r: [Math.round(p.yaw * 1000) / 1000, Math.round(p.pitch * 1000) / 1000], f };
    const key = JSON.stringify(msg);
    if (key === this.lastSent) return;
    this.lastSent = key;
    this.ctx.send('move', msg);
  }

  // ================================================================= touch
  setupTouch() {
    const h = this.h;
    this.touchMove = [0, 0];
    const knob = h('div.vr-stick-knob');
    const stick = h('div.vr-stick', knob);
    const btn = (label, cls, fn) => {
      const b = h(`button.vr-tbtn.${cls}`, { type: 'button' }, label);
      b.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); fn(b); });
      return b;
    };
    const use = btn('✋', 'use', () => { if (this.readOpen) this.closeRead(); else if (this.status !== 'alive') this.nextSpectate(); else this.interact(); });
    const light = btn('🔦', 'light', () => this.toggleFlash());
    const run = btn('🏃', 'run', (b) => { this.touchRun = !this.touchRun; b.classList.toggle('on', this.touchRun); });
    const crouch = btn('⬇', 'crouch', (b) => { this.p.crouch = !this.p.crouch; b.classList.toggle('on', this.p.crouch); });
    const pause = btn('⏸', 'pause', () => { this.touchPlaying = false; this.showStart(true); });
    const ui = h('div.vr-touch', stick, use, light, run, crouch, pause);
    this.wrap.append(ui);
    let stickId = null; let origin = null;
    stick.addEventListener('pointerdown', (e) => {
      e.preventDefault(); stickId = e.pointerId; stick.setPointerCapture(e.pointerId);
      const r = stick.getBoundingClientRect(); origin = [r.left + r.width / 2, r.top + r.height / 2];
    });
    stick.addEventListener('pointermove', (e) => {
      if (e.pointerId !== stickId) return;
      let dx = e.clientX - origin[0]; let dy = e.clientY - origin[1];
      const len = Math.hypot(dx, dy); const max = 46;
      if (len > max) { dx = (dx / len) * max; dy = (dy / len) * max; }
      knob.style.transform = `translate(${dx}px, ${dy}px)`;
      this.touchMove = [dx / max, -dy / max];
    });
    const release = () => { stickId = null; knob.style.transform = ''; this.touchMove = [0, 0]; };
    stick.addEventListener('pointerup', release);
    stick.addEventListener('pointercancel', release);
    const looks = new Map();
    this.canvas.style.touchAction = 'none';
    this.canvas.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse' || !this.touchPlaying) return;
      e.preventDefault();
      this.canvas.setPointerCapture(e.pointerId);
      looks.set(e.pointerId, { x: e.clientX, y: e.clientY });
    });
    this.canvas.addEventListener('pointermove', (e) => {
      const s = looks.get(e.pointerId);
      if (!s) return;
      this.p.yaw -= (e.clientX - s.x) * 0.006;
      this.p.pitch = clamp(this.p.pitch - (e.clientY - s.y) * 0.006, -1.45, 1.45);
      s.x = e.clientX; s.y = e.clientY;
    });
    const end = (e) => looks.delete(e.pointerId);
    this.canvas.addEventListener('pointerup', end);
    this.canvas.addEventListener('pointercancel', end);
    this.touchUi = { update: () => { ui.style.display = this.touchPlaying && !this.dying ? '' : 'none'; } };
  }

  // =============================================================== cleanup
  destroy() {
    this.destroyed = true;
    cancelAnimationFrame(this.raf);
    window.removeEventListener('keydown', this.onKeyDown, true);
    window.removeEventListener('keyup', this.onKeyUp, true);
    document.removeEventListener('mousemove', this.onMouseMove);
    document.removeEventListener('mousedown', this.onMouseDown);
    document.removeEventListener('pointerlockchange', this.onLock);
    document.removeEventListener('fullscreenchange', this.onResize);
    document.removeEventListener('visibilitychange', this.onVisibility);
    if (document.pointerLockElement === this.canvas) document.exitPointerLock();
    if (this.ro) this.ro.disconnect();
    clearTimeout(this.msgTimer);
    clearTimeout(this.readTimer);
    if (this.audio) this.audio.dispose();
    if (this.scene) {
      this.scene.traverse((o) => {
        if (o.geometry) o.geometry.dispose();
        if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => m.dispose());
      });
    }
    if (this.post) this.post.dispose();
    if (this.renderer) {
      this.renderer.dispose();
      if (this.renderer.forceContextLoss) this.renderer.forceContextLoss();
    }
  }
}
