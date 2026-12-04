// Verity — client. Mounted by the core GameHost (see /js/core/gameHost.js).
//
// You walk the 31st floor of Brightwell Labs in first person, your phone's light in your hand. The server decides
// where Verity is, what he says and how he feels about each of you; this client draws the floor, his ball (with
// the face he shows YOU, which isn't always the face he shows the others), the parcel he came in, his true form,
// the light, the rain, the sound, his voice, and the HUD for talking to him.

import * as O from './engine/office.js';
import { TextureLib } from './engine/textures.js';
import { buildOffice } from './engine/builder.js';
import { makeVerity, makeBox, makePlayer } from './engine/figures.js';
import { makeMonster } from './engine/monster.js';
import { OfficeAudio, Voice, Ears } from './engine/audio.js';
import { Post } from './engine/post.js';

const THREE_URL = '/vendor/three/three.module.js';
const SEND_HZ = 20;
const PREFS_KEY = 'bullis.verity.prefs';
const SPEED = { walk: 1.6, run: 3.4, crouch: 0.85 };
const RADIUS = 0.28;
const BATTERY_DRAIN = 1 / 300; // a full phone lasts five minutes of light
const STAMINA_TIME = 6.5;
const POOL = 7; // nearest light fixtures that get real lights
const FLASH_POOL = 3; // other people's phone lights
const PHONE_POWER = 150;
const QUALITY = {
  high: { pr: 1.5, shadow: 1024, msaa: 4, ao: true, bloom: true, dust: true },
  medium: { pr: 1.0, shadow: 1024, msaa: 0, ao: false, bloom: true, dust: true },
  low: { pr: 0.75, shadow: 512, msaa: 0, ao: false, bloom: false, dust: false },
};
const CAME_BACK_LINE = 'I came back! I came back for you, okay?';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const tick = () => new Promise((r) => setTimeout(r, 0));
const lerpAngle = (a, b, t) => {
  let d = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
};
function loadPrefs() {
  const def = { sens: 0.0021, gamma: 1.0, bob: true, fov: 72, quality: 'auto', voice: true };
  try { return { ...def, ...JSON.parse(localStorage.getItem(PREFS_KEY)) }; } catch { return def; }
}
function savePrefs(p) { try { localStorage.setItem(PREFS_KEY, JSON.stringify(p)); } catch { /* ignore */ } }
/** Past the landing, on the stairs going down (and nowhere else on the floor). */
function inStairs(x, z) {
  return x > O.EXIT.stairX && x < O.EXIT.x1 + 0.15 && z > O.EXIT.z0 && z < O.EXIT.z1;
}
function circleRect(x, z, r, [x0, z0, x1, z1]) {
  const cx = clamp(x, x0, x1); const cz = clamp(z, z0, z1);
  return (x - cx) ** 2 + (z - cz) ** 2 < r * r;
}
/** "1:24 AM" for a fraction of the night (12:00 → 6:00). */
function clockText(f) {
  const mins = Math.floor(clamp(f, 0, 0.9999) * 360);
  const h = Math.floor(mins / 60);
  return `${h === 0 ? 12 : h}:${String(mins % 60).padStart(2, '0')} AM`;
}
const FLOOR_SOUND = { carpetTile: 'carpet', carpetDark: 'carpet', terrazzo: 'stone', walnut: 'vinyl', vinyl: 'vinyl', epoxy: 'stone', concrete: 'concrete', raised: 'raised', porcelain: 'tile' };
/** Where you click to hide, per hiding place: [x, y, z, w, h, d]. */
const HIDE_BOXES = {
  stall: [18.62, 1.0, 16.45, 0.9, 2.0, 0.9],
  janitor: [20.5, 1.05, 18.12, 1.0, 2.1, 0.12], // in front of its door: the closet is the hiding place
  locker: [23.62, 1.0, 22.3, 0.56, 2.0, 1.0],
  cabinet: [19.65, 1.0, 22.6, 0.56, 2.0, 1.0],
  closet: [5.55, 1.05, 10.55, 0.6, 2.1, 1.0],
};
/** His face for a mood: [mood, grit, brow]. */
const FACES = {
  happy: [1, 0, 0], excited: [1, 0, -0.25], neutral: [0.45, 0, 0], thinking: [0.15, 0, 0.1], suspicious: [0, 0, 0.35],
  jealous: [0, 0, 0.45], hurt: [-0.55, 0, -0.7], sad: [-0.75, 0, -0.8], angry: [-0.5, 0, 0.95], creepy: [0.8, 1, 0.55], furious: [-0.8, 0.35, 1],
};

export default {
  mount(root, ctx) {
    const game = new VerityGame(root, ctx);
    return {
      onState: (s) => game.onState(s),
      onEvent: (t, p) => game.onEvent(t, p),
      onRoom: () => game.onRoom(),
      destroy: () => game.destroy(),
    };
  },
};

class VerityGame {
  constructor(root, ctx) {
    this.root = root;
    this.ctx = ctx;
    this.h = ctx.ui.h;
    this.prefs = loadPrefs();
    this.keys = new Set();
    this.p = {
      pos: [19.5, 0, 8.9], vel: [0, 0], yaw: Math.PI, pitch: 0, crouch: false, eye: O.EYE, stamina: 1, battery: 1,
      flash: true, walked: 0, stepAcc: 0, running: false, moving: false,
    };
    this.status = 'loading';
    this.remotes = new Map();
    this.items = new Map();
    this.doorState = {};
    this.broken = {};
    this.lightState = {};
    this.power = true;
    this.cores = {};
    this.coresNeed = 4;
    this.exitOpen = false;
    this.phase = 'evening';
    this.panes = new Set();
    this.v = null; // what the server says about Verity
    this.vr = null; // what we draw (smoothed)
    this.favor = 55;
    this.question = null;
    this.lightning = { t: -99, strength: 0 };
    this.fear = 0; this.red = 0; this.black = 0; this.shake = 0; this.glitch = 0; this.time = 0; this.spec = 0;
    this.sendT = 0; this.lastSent = '';
    this.subs = [];
    this.talkOpen = 0; this.mouth = 0; this.blinkT = 2; this.blink = 0;
    this.cues = { knock: 8, creak: 6, shout: 0, nearby: 0 };
    this.awayCount = 0;
    this.joinedAt = Date.now();
    this.destroyed = false;
    try { if (localStorage.getItem('bullis.debug') === '1') window.__verity = this; } catch { /* ignore */ }
    this.voice = new Voice();
    this.voice.enabled = this.prefs.voice !== false;
    this.voice.onStart = (o) => { if (!o.as) this.talking = true; };
    this.voice.onEnd = () => { this.talking = false; };
    this.voice.onWord = (o) => { if (!o.as) this.mouthKick = 1; };
    this.ears = new Ears();
    this.buildDom();
    this.ready = this.loadEngine().catch((err) => {
      console.error(err);
      this.fatal('Something went wrong starting Verity.');
    });
  }

  // =================================================================== DOM
  buildDom() {
    const h = this.h;
    this.canvas = h('canvas.vy-canvas', { tabindex: 0 });
    const bar = h('div.vy-bar-fill');
    this.faceCanvas = h('canvas.vy-friend-face', { width: 64, height: 64 });
    this.el = {
      loading: h('div.vy-loading', h('div.vy-loading-title', 'VERITY'), h('div.vy-loading-text', 'Unpacking the 31st floor…'), h('div.vy-bar', bar)),
      bar,
      dot: h('div.vy-dot'),
      ring: h('div.vy-ring'),
      prompt: h('div.vy-prompt'),
      cores: h('div.vy-cores'),
      clock: h('div.vy-clock', h('div.vy-time'), h('div.vy-count')),
      rec: h('div.vy-rec', h('span.vy-rec-dot'), 'REC'),
      friend: h('div.vy-friend', this.faceCanvas, h('div.vy-friend-col', h('div.vy-friend-label', 'Verity likes you'), h('div.vy-friend-bar', h('div.vy-friend-fill')))),
      battery: h('div.vy-battery', h('span.vy-bat-icon', '📱'), h('div.vy-bat', h('div.vy-bat-fill'))),
      stamina: h('div.vy-stamina', h('div.vy-stamina-fill')),
      msg: h('div.vy-msg'),
      nearby: h('div.vy-nearby', 'Verity is nearby.'),
      gun: h('div.vy-gun', h('span.vy-gun-icon', '⚡'), h('span.vy-gun-text', 'Pulse pistol · 1 shot'), h('span.kbd.vy-gun-key', 'G')),
      stun: h('div.vy-stun'),
      back: h('div.vy-back'),
      subs: h('div.vy-subs'),
      ask: h('div.vy-ask'),
      quick: h('div.vy-quick'),
      talk: h('div.vy-talk'),
      mic: h('div.vy-mic'),
      phone: h('div.vy-phone', '📱'),
      read: h('div.vy-read'),
      spec: h('div.vy-spec'),
      list: h('div.vy-list'),
      start: h('div.vy-overlay.vy-start'),
      dead: h('div.vy-overlay.vy-dead'),
      fade: h('div.vy-fade'),
      hideView: h('div.vy-hideview'),
    };
    this.talkInput = h('input.vy-talk-input', { type: 'text', maxLength: 160, placeholder: 'Say something to Verity…', autocomplete: 'off', spellcheck: 'false' });
    this.el.talk.append(h('span.vy-talk-label', 'You:'), this.talkInput, h('span.vy-talk-hint', 'Enter to say it · Esc to cancel'));
    this.talkInput.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') { this.sendTalk(this.talkInput.value); this.closeTalk(); } else if (e.key === 'Escape') { e.preventDefault(); this.closeTalk(); }
    });
    this.wrap = h('div.vy',
      this.canvas, this.el.hideView, this.el.dot, this.el.ring, this.el.prompt, this.el.cores, this.el.clock, this.el.rec, this.el.friend,
      this.el.battery, this.el.stamina, this.el.nearby, this.el.gun, this.el.stun, this.el.back, this.el.msg, this.el.subs, this.el.ask, this.el.quick, this.el.talk,
      this.el.mic, this.el.phone, this.el.read, this.el.spec, this.el.list, this.el.fade, this.el.start, this.el.dead, this.el.loading);
    this.root.append(this.wrap);
    this.touch = matchMedia('(pointer: coarse)').matches && !matchMedia('(pointer: fine)').matches;
    if (this.touch) this.setupTouch();

    this.onKeyDown = (e) => this.keyDown(e);
    this.onKeyUp = (e) => {
      this.keys.delete(e.code);
      if (e.code === 'Tab') this.el.list.classList.remove('on');
      if (e.code === 'KeyE') this.releaseCore();
      if (e.code === 'KeyV') this.ears.stop();
    };
    this.onMouseMove = (e) => {
      if (!this.locked) return;
      const s = this.prefs.sens;
      this.p.yaw -= e.movementX * s;
      this.p.pitch = clamp(this.p.pitch - e.movementY * s, -1.45, 1.45);
    };
    this.onMouseDown = (e) => {
      this.mouseDown = true;
      if (!this.locked || this.talkOpen) return;
      if (this.status !== 'alive') { this.nextSpectate(); return; }
      if (e.button === 0 && this.readOpen) this.closeRead();
      else if (e.button === 0 || e.button === 2) this.interact(true);
    };
    this.onMouseUp = () => { this.mouseDown = false; this.releaseCore(); };
    this.onLock = () => {
      this.locked = document.pointerLockElement === this.canvas;
      if (!this.locked) {
        this.keys.clear();
        this.releaseCore();
        if (this.house && !this.dying && !this.talkOpen) { this.showStart(true); this.awayCount++; }
      } else this.el.start.classList.remove('open');
    };
    this.onResize = () => this.resize();
    this.onVisibility = () => { if (document.hidden) this.awayCount++; this.lastSent = ''; this.sendT = 1; this.network(0, true); };
    document.addEventListener('visibilitychange', this.onVisibility);
    window.addEventListener('keydown', this.onKeyDown, true);
    window.addEventListener('keyup', this.onKeyUp, true);
    document.addEventListener('mousemove', this.onMouseMove);
    document.addEventListener('mousedown', this.onMouseDown);
    document.addEventListener('mouseup', this.onMouseUp);
    document.addEventListener('pointerlockchange', this.onLock);
    document.addEventListener('fullscreenchange', this.onResize);
    this.canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    this.canvas.addEventListener('click', () => { if (!this.touch && this.house && !this.talkOpen) this.begin(); });
    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(this.wrap);
    // speech to text (hold V)
    this.ears.onPartial = (t) => this.el.mic.replaceChildren(this.h('span.vy-mic-dot'), `“${t}”`);
    this.ears.onState = (st, err) => {
      this.el.mic.classList.toggle('on', st === 'start');
      if (st === 'start') this.el.mic.replaceChildren(this.h('span.vy-mic-dot'), 'Listening… (let go of V when you\'re done)');
      if (st === 'error' && err === 'not-allowed') this.message('Your browser blocked the microphone. Press T to type to him instead.', 3500);
    };
    this.ears.onText = (t) => this.sendTalk(t, true);
  }

  fatal(text) {
    this.el.loading.querySelector('.vy-loading-text').textContent = text;
    this.el.loading.querySelector('.vy-bar').style.display = 'none';
    this.el.loading.style.display = '';
  }

  progress(text, f) {
    this.el.loading.querySelector('.vy-loading-text').textContent = text;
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
    const k = (key, what) => h('div.vy-key', h('span.kbd', key), h('span', what));
    const gamma = h('input', { type: 'range', min: 0.7, max: 1.8, step: 0.05, value: this.prefs.gamma, oninput: (e) => { this.prefs.gamma = Number(e.target.value); savePrefs(this.prefs); } });
    const sens = h('input', { type: 'range', min: 0.0006, max: 0.005, step: 0.0001, value: this.prefs.sens, oninput: (e) => { this.prefs.sens = Number(e.target.value); savePrefs(this.prefs); } });
    const st = this.state || {};
    const need = this.coresNeed || st.coresNeed || 4;
    const comes = st.comesHour || 3;
    this.el.start.replaceChildren(h('div.vy-card',
      h('div.vy-title', 'VERITY™'),
      h('div.vy-sub', paused ? 'Paused' : 'Brightwell Labs · 31st floor · 12:00 AM'),
      !paused && h('p.vy-lore', 'The last elevator left an hour ago. Nothing\'s coming up for you now. There\'s a parcel on the reception desk with a smiley face on the label, and something inside it is asking if anyone\'s there.'),
      h('div.vy-goal', `Shut down ${need} of his cores, then take the stairs. Something is coming at ${comes}:00 AM.`),
      h('div.vy-rule', '🙂 He is your personal helper friend. Be his friend. Only his.'),
      st.ai ? h('div.vy-ai', `🧠 His mind is online: he understands what you say. (It goes to ${st.aiName === 'OpenAI' ? 'OpenAI' : 'Anthropic\'s Claude'} so he can answer.)`) : h('div.vy-ai.off', '🧠 Scripted mind: he understands simple questions.'),
      h('div.vy-go-row',
        h('button.btn.btn-xl.vy-go', { onclick: () => this.begin() }, this.touch ? (paused ? 'Resume' : 'Tap to begin') : (paused ? 'Click to resume' : 'Click to begin')),
        this.ctx.fullscreen && h('button.btn.vy-fs', { title: 'Full screen (Esc to leave)', onclick: () => this.ctx.fullscreen.toggle() }, '⛶ Fullscreen')),
      this.touch
        ? h('div.vy-keys', k('Left stick', 'Walk'), k('Drag', 'Look'), k('✋', 'Use · hold on a core'), k('💬', 'Talk to him'), k('❓', 'Quick questions'), k('🫂', 'I came back for you'), k('📱', 'Phone light'), k('🏃', 'Run'))
        : h('div.vy-keys', k('WASD', 'Walk'), k('Mouse', 'Look'), k('Shift', 'Run'), k('C / Ctrl', 'Crouch'), k('F', 'Phone light'), k('E / click', 'Use · hold on a core'),
          k('T / Enter', 'Talk to him'), k('V (hold)', this.ears.ok ? 'Speak (mic)' : 'Speak (not in this browser)'), k('Q', 'Quick questions'), k('1 2 3', 'Answer him'),
          k('R', '"I came back for you"'), k('G', 'Fire the pulse pistol (find it first)'), k('Tab', 'Who\'s still here')),
      h('div.vy-prefs',
        h('label', 'Brightness', gamma),
        !this.touch && h('label', 'Mouse sensitivity', sens),
        h('label', 'Graphics', h('select', {
          onchange: (e) => { this.prefs.quality = e.target.value; savePrefs(this.prefs); this.applyQuality(); },
        }, ['auto', 'high', 'medium', 'low'].map((q) => h('option', { value: q, selected: this.prefs.quality === q }, q === 'auto' ? `Auto (${this.qualityNow || 'high'})` : q[0].toUpperCase() + q.slice(1))))),
        h('label', 'His voice', h('select', {
          onchange: (e) => { this.prefs.voice = e.target.value === 'on'; savePrefs(this.prefs); this.voice.enabled = this.prefs.voice; if (!this.prefs.voice) this.voice.stop(); },
        }, [['on', 'Spoken + subtitles'], ['off', 'Subtitles only']].map(([v, l]) => h('option', { value: v, selected: (this.prefs.voice !== false) === (v === 'on') }, l))))),
      h('p.vy-hint', '🎧 Headphones on. Lights off. Answer him when he talks to you.'),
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
      this.fatal('This browser or computer doesn\'t support WebGL, which Verity needs.');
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
    this.scene.fog = new T.FogExp2(0x000000, 0.02);
    this.camera = new T.PerspectiveCamera(this.prefs.fov, 1, 0.05, 1500);
    this.camera.rotation.order = 'YXZ';
    this.scene.add(this.camera);
    this.post = new Post(T, renderer);
    this.lib = new TextureLib(T, renderer);
    const keys = this.lib.keys();
    for (let i = 0; i < keys.length; i++) {
      this.lib.get(keys[i]);
      this.progress('Painting the walls…', (i / keys.length) * 0.55);
      await tick();
      if (this.destroyed) return;
    }
    this.progress('Building the floor…', 0.6);
    await tick();
    this.house = buildOffice(T, this.lib);
    this.scene.add(this.house.root);
    this.boxes = O.occluders();
    this.colliders = O.colliders();
    this.beamBoxes = this.boxes.concat(O.FURNITURE.filter((f) => !f.walk && f.solid !== false).map((f) => {
      const [x0, z0, x1, z1] = O.footprint(f);
      const Y = f.y || 0;
      return [x0, Y, z0, x1, Y + f.h, z1];
    }));
    this.exposure = 0.9;
    this.progress('Something is coming…', 0.68);
    await tick();
    this.monster = await makeMonster(T, this.lib, (f) => this.progress('Something is coming…', 0.68 + f * 0.25));
    this.scene.add(this.monster.root);
    if (this.destroyed) return;
    this.progress('Turning out the lights…', 0.95);
    await tick();
    this.setupLights();
    this.setupFigures();
    this.setupDust();
    this.setupHand();
    this.itemGroup = new T.Group();
    this.scene.add(this.itemGroup);
    this.noteMat = new T.MeshStandardMaterial({ map: this.lib.note(), roughness: 0.85, side: T.DoubleSide });
    const hideMat = new T.MeshBasicMaterial({ visible: false });
    for (const hd of O.HIDES) {
      const [x, y, z, w, hh, d] = HIDE_BOXES[hd.id];
      const m = new T.Mesh(new T.BoxGeometry(w, hh, d), hideMat);
      m.position.set(x, y, z);
      m.userData = { kind: 'hide', id: hd.id };
      this.scene.add(m);
      this.house.interact.push(m);
    }
    this.shardMat = new T.MeshPhysicalMaterial({ color: 0x9fb0b0, roughness: 0.05, transparent: true, opacity: 0.55, side: T.DoubleSide });
    this.audio = new OfficeAudio(this.ctx.sound);
    this.raycaster = new T.Raycaster();
    this.applyQuality();
    this.el.loading.style.display = 'none';
    this.loop();
  }

  setupLights() {
    const T = this.T;
    this.hemi = new T.HemisphereLight(0x50607a, 0x0a0a0c, 0.06);
    this.scene.add(this.hemi);
    this.storm = new T.DirectionalLight(0xbfd0ff, 0);
    this.storm.position.set(60, 40, -30);
    this.scene.add(this.storm);
    // your phone's light
    const f = new T.SpotLight(0xf4f2ff, 0, 22, 0.55, 0.55, 1.5);
    f.map = this.lib.flashCookie();
    f.castShadow = true;
    f.shadow.mapSize.set(1024, 1024);
    f.shadow.camera.near = 0.1;
    f.shadow.camera.far = 22;
    f.shadow.bias = -0.0004;
    f.shadow.normalBias = 0.02;
    this.flash = f;
    this.scene.add(f, f.target);
    this.flashDir = new T.Vector3(0, 0, -1);
    this.pool = [];
    for (let i = 0; i < POOL; i++) {
      const L = new T.PointLight(0xffffff, 0, 8, 2);
      this.scene.add(L);
      this.pool.push(L);
    }
    this.remoteFlash = [];
    for (let i = 0; i < FLASH_POOL; i++) {
      const s = new T.SpotLight(0xf4f2ff, 0, 20, 0.55, 0.55, 1.5);
      s.map = f.map;
      this.scene.add(s, s.target);
      this.remoteFlash.push(s);
    }
    // his own glow (the screens are his; when he's close the yellow light is him)
    this.ballLight = new T.PointLight(0xffc830, 0, 3.2, 2);
    this.scene.add(this.ballLight);
    // a red light on his face during the jump scare (your phone light dies)
    this.scareLight = new T.PointLight(0xff5040, 0, 6, 2);
    this.camera.add(this.scareLight);
    this.scareLight.position.set(0.05, -0.22, -0.12); // just below your face: it lights his from underneath
  }

  setupFigures() {
    const T = this.T;
    this.ball = makeVerity(T);
    this.ball.root.visible = false;
    this.scene.add(this.ball.root);
    this.box = makeBox(T, this.lib);
    this.box.root.position.set(O.BOX.x, O.BOX.y, O.BOX.z);
    this.box.root.rotation.y = 0.12;
    this.scene.add(this.box.root);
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
          vA = on * smoothstep(0.86, 0.96, c) * clamp(1.0 - d / 7.0, 0.0, 1.0) * smoothstep(0.2, 0.8, d);
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_PointSize = clamp(5.0 / -mv.z, 1.0, 4.0);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: 'varying float vA; void main(){ vec2 c = gl_PointCoord - 0.5; float a = smoothstep(0.5, 0.0, length(c)) * vA; gl_FragColor = vec4(vec3(0.95, 0.96, 1.0) * a * 0.4, a); }',
    });
    const pts = new T.Points(g, this.dustMat);
    pts.frustumCulled = false;
    this.scene.add(pts);
    this.dust = pts;
  }

  /** Your phone in your hand (bottom right), its torch on the back. */
  setupHand() {
    const T = this.T;
    const g = new T.Group();
    const slab = new T.Mesh(new T.BoxGeometry(0.072, 0.15, 0.009), new T.MeshStandardMaterial({ color: 0x141518, roughness: 0.3, metalness: 0.6 }));
    this.phoneScreen = new T.MeshStandardMaterial({ color: 0x000000, emissive: 0x8aa0c8, emissiveIntensity: 0.25 });
    const scr = new T.Mesh(new T.PlaneGeometry(0.064, 0.138), this.phoneScreen);
    scr.position.z = 0.0046;
    this.lensMat = new T.MeshStandardMaterial({ color: 0x222222, emissive: 0xf4f2ff, emissiveIntensity: 0 });
    const lens = new T.Mesh(new T.CircleGeometry(0.005, 12), this.lensMat);
    lens.position.set(0.022, 0.06, -0.0046);
    lens.rotation.y = Math.PI;
    const hand = new T.Mesh(new T.CapsuleGeometry(0.03, 0.06, 4, 10), new T.MeshStandardMaterial({ color: 0x8a6a56, roughness: 0.7 }));
    hand.rotation.z = Math.PI / 2;
    hand.position.set(0.01, -0.06, -0.005);
    g.add(slab, scr, lens, hand);
    g.rotation.set(-0.35, 0.25, 0.05);
    g.position.set(0.2, -0.2, -0.36);
    this.hand = g;
    this.camera.add(g);
    // the pulse pistol, in your left hand once you've found it
    this.gunView = this.makePistol();
    this.gunView.visible = false;
    this.camera.add(this.gunView);
    this.recoil = 0;
    this.fx = [];
  }

  /** Fire the pulse pistol where you're looking. The server decides whether it hits him. */
  fire() {
    if (this.gun !== 'loaded' || this.status !== 'alive' || !this.active || this.talkOpen) return;
    this.gun = 'fired';
    this.ctx.send('fire', { r: [Math.round(this.viewYaw * 1000) / 1000, Math.round(this.viewPitch * 1000) / 1000] });
    this.audio.pulseShot(null);
    this.recoil = 1;
    this.muzzleT = 0.08;
    this.shake = Math.max(this.shake, 0.45);
  }

  /** A shot (yours or someone else's): the bolt, where it stopped, and (for others) the sound. */
  onShot(p) {
    const mine = p.by === this.ctx.me;
    if (mine) {
      this.gun = 'empty';
      if (!p.hit) this.message('Missed. That was its only charge.', 3000);
    } else this.audio.pulseShot(p.from);
    let from = p.from;
    if (mine && this.gunView.visible) {
      const tip = new this.T.Vector3(0, 0.004, -0.21);
      this.gunView.localToWorld(tip);
      from = [tip.x, tip.y, tip.z];
    }
    this.addBolt(from, p.to);
    this.addFlash(p.to, p.hit ? 0.55 : 0.09, p.hit ? 0.5 : 0.3);
    if (p.hit) this.audio.pulseHit(p.to);
  }

  /** The bolt: a thin bright line that fades. */
  addBolt(a, b) {
    const T = this.T;
    const A = new T.Vector3(...a); const B = new T.Vector3(...b);
    const len = A.distanceTo(B);
    if (len < 0.05) return;
    const mat = new T.MeshBasicMaterial({ color: 0xa8ecff, transparent: true, opacity: 1, blending: T.AdditiveBlending, depthWrite: false });
    const m = new T.Mesh(new T.CylinderGeometry(0.009, 0.009, len, 6, 1, true), mat);
    m.position.copy(A).add(B).multiplyScalar(0.5);
    m.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), B.clone().sub(A).normalize());
    this.scene.add(m);
    this.fx.push({ m, life: 0.22, t: 0 });
  }

  /** A burst of light where it hit: a glowing ball that grows and fades. */
  addFlash(at, r, life) {
    const T = this.T;
    const mat = new T.MeshBasicMaterial({ color: 0xc8f4ff, transparent: true, opacity: 1, blending: T.AdditiveBlending, depthWrite: false });
    const m = new T.Mesh(new T.SphereGeometry(r, 16, 12), mat);
    m.position.set(at[0], at[1], at[2]);
    this.scene.add(m);
    this.fx.push({ m, life, t: 0, grow: true });
  }

  /** Fade the bolts and bursts; the pistol's recoil and muzzle flash. */
  updateFx(dt) {
    for (let i = this.fx.length - 1; i >= 0; i--) {
      const f = this.fx[i];
      f.t += dt;
      const k = f.t / f.life;
      f.m.material.opacity = Math.max(0, 1 - k);
      if (f.grow) f.m.scale.setScalar(1 + k * 1.5);
      if (k >= 1) { this.scene.remove(f.m); f.m.geometry.dispose(); f.m.material.dispose(); this.fx.splice(i, 1); }
    }
    const show = (this.gun === 'loaded' || this.gun === 'fired' || (this.gun === 'empty' && this.recoil > 0.02)) && this.status === 'alive' && !this.hide && !this.dying;
    this.gunView.visible = show;
    this.recoil = Math.max(0, this.recoil - dt * 4);
    const r = this.recoil;
    this.gunView.position.set(-0.19, -0.19 + r * 0.025, -0.42 + r * 0.07);
    this.gunView.rotation.set(0.05 + r * 0.35, -0.12, -0.04);
    if (this.pistolCoil) this.pistolCoil.emissiveIntensity = this.gun === 'loaded' ? 1.3 + Math.sin(this.time * 4) * 0.4 : 0.05;
    // the muzzle flash lights up the room for a moment (the light on your camera)
    if (!this.dying) {
      this.muzzleT = Math.max(0, (this.muzzleT || 0) - dt);
      if (this.muzzleT > 0) { this.scareLight.color.setHex(0x9fe6ff); this.scareLight.intensity = 9; } else if (this.scareLight.intensity) this.scareLight.intensity = 0;
    }
  }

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
    this.coresNeed = s.coresNeed;
    this.cores = { ...s.cores };
    for (const [id, on] of Object.entries(s.cores)) this.setCore(id, on, true);
    this.exitOpen = s.exitOpen;
    this.power = s.power;
    this.phase = s.phase;
    this.lightState = { ...s.lights };
    this.startedAt = s.startedAt; this.endsAt = s.endsAt; this.nightMs = s.nightMs; this.nightAt = s.nightAt;
    this.syncItems(s.items);
    this.broken = { ...s.broken };
    for (const [id, open] of Object.entries(s.doors)) this.setDoor(id, open, !this.setup, false, Boolean(s.broken[id]));
    for (const id of s.panes || []) this.breakPane(id, true);
    this.sightCache = null;
    this.v = s.verity;
    if (!this.vr) { this.vr = { ...s.verity }; }
    if (s.me) this.gun = s.me.gun || null;
    this.applyPlayers(s.players);
    this.house.victimWall.draw(s.victims || []);
    if (this.house.maglock) this.house.maglock.mat.emissive.set(s.exitOpen ? '#20ff50' : '#ff2010');
    if (!this.setup) {
      this.setup = true;
      if (s.me) {
        this.p.pos = s.me.p.slice();
        this.p.yaw = s.me.r[0];
        this.status = s.me.status === 'alive' ? 'alive' : s.me.status;
        this.favor = s.me.favor;
        if (s.me.hide) this.enterHide(s.me.hide, true);
        if (s.me.question) this.showAsk(s.me.question);
      } else this.status = 'spectator';
      this.p.battery = 1;
      this.showStart(false);
      if (s.phase === 'night') this.nightLook(true);
    } else if (s.me && s.me.status !== 'alive' && this.status === 'alive') this.status = s.me.status;
    this.updateHudNow();
  }

  syncItems(list) {
    const keep = new Set(list.map((i) => i.id));
    for (const [id, m] of this.items) if (!keep.has(id)) { this.itemGroup.remove(m); this.items.delete(id); }
    for (const it of list) if (!this.items.has(it.id)) this.addItem(it);
  }

  addItem(it) {
    const T = this.T;
    if (this.items.has(it.id)) { this.itemGroup.remove(this.items.get(it.id)); this.items.delete(it.id); }
    let m;
    if (it.kind === 'note') {
      const g = new T.PlaneGeometry(0.21, 0.28, 4, 4);
      const p = g.attributes.position;
      for (let i = 0; i < p.count; i++) p.setZ(i, Math.sin((p.getX(i) + 0.105) * 15) * 0.003);
      g.computeVertexNormals();
      g.rotateX(-Math.PI / 2);
      m = new T.Mesh(g, this.noteMat);
      m.position.set(it.x, it.y + 0.004, it.z);
      m.rotation.y = it.rot;
    } else if (it.kind === 'gun') {
      // lying on its side
      m = new T.Group();
      const gun = this.makePistol();
      gun.rotation.set(0, 0, Math.PI / 2);
      gun.position.y = 0.024;
      m.add(gun);
      m.position.set(it.x, it.y, it.z);
      m.rotation.y = it.rot;
    } else {
      // a power bank with a little row of lights
      m = new T.Group();
      const body = new T.Mesh(new T.BoxGeometry(0.07, 0.016, 0.14), new T.MeshStandardMaterial({ color: 0x2a2c30, roughness: 0.4, metalness: 0.3 }));
      body.position.y = 0.008;
      const led = new T.Mesh(new T.BoxGeometry(0.03, 0.002, 0.006), new T.MeshStandardMaterial({ color: 0x000000, emissive: 0x30a0ff, emissiveIntensity: 2.5 }));
      led.position.set(0, 0.017, 0.05);
      m.add(body, led);
      m.position.set(it.x, it.y, it.z);
      m.rotation.y = it.rot;
    }
    m.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; o.userData = { kind: 'item', id: it.id, itemKind: it.kind }; } });
    m.userData = { kind: 'item', id: it.id, itemKind: it.kind };
    this.itemGroup.add(m);
    this.items.set(it.id, m);
  }

  /**
   * Brightwell's prototype pulse pistol: a chunky gunmetal frame, a stubby barrel wrapped in glowing coils, a charge
   * strip on top. Points down −z, about 25 cm long.
   */
  makePistol() {
    const T = this.T;
    if (!this.pistolMats) {
      this.pistolMats = {
        metal: new T.MeshStandardMaterial({ color: 0x2b2f35, roughness: 0.35, metalness: 0.8 }),
        grip: new T.MeshStandardMaterial({ color: 0x15171a, roughness: 0.8, metalness: 0.1 }),
        coil: new T.MeshStandardMaterial({ color: 0x0a2030, emissive: 0x38c8ff, emissiveIntensity: 1.6, roughness: 0.4, metalness: 0.5 }),
        label: new T.MeshStandardMaterial({ color: 0xf2c40c, roughness: 0.5 }),
      };
    }
    const M = this.pistolMats;
    const g = new T.Group();
    const add = (geo, mat, x, y, z, rx = 0) => { const o = new T.Mesh(geo, mat); o.position.set(x, y, z); o.rotation.x = rx; g.add(o); return o; };
    add(new T.BoxGeometry(0.038, 0.052, 0.17), M.metal, 0, 0.0, -0.02);
    add(new T.BoxGeometry(0.032, 0.105, 0.046), M.grip, 0, -0.07, 0.035, -0.28);
    add(new T.BoxGeometry(0.008, 0.03, 0.03), M.metal, 0, -0.035, -0.005); // trigger guard
    const barrel = add(new T.CylinderGeometry(0.013, 0.015, 0.1, 14), M.metal, 0, 0.004, -0.15, Math.PI / 2);
    barrel.castShadow = true;
    for (let i = 0; i < 3; i++) add(new T.TorusGeometry(0.019, 0.005, 6, 16), M.coil, 0, 0.004, -0.12 - i * 0.028);
    add(new T.BoxGeometry(0.012, 0.006, 0.09), M.coil, 0, 0.029, -0.02); // the charge strip
    add(new T.BoxGeometry(0.039, 0.016, 0.03), M.label, 0, 0.0, 0.05); // Brightwell yellow
    this.pistolCoil = M.coil;
    return g;
  }

  setDoor(id, open, snap = false, byVerity = false, broken = false) {
    const d = this.house.doors.get(id);
    if (!d) return;
    const was = this.doorState[id];
    this.doorState[id] = open;
    d.target = open ? 1 : 0;
    d.fast = broken;
    if (broken && !d.isBroken) {
      d.isBroken = true;
      // torn half off its hinges, hanging at an angle
      d.pivot.children[0].rotation.z = -0.18;
      d.pivot.children[0].position.y = -0.06;
    }
    if (snap) { d.angle = d.target; this.poseDoor(d); } // (the model too, or it looks shut while it's open)
    this.sightCache = null;
    if (!snap && was !== undefined && was !== open && this.audio && !broken) this.audio.door([d.center.x, d.center.y, d.center.z], open, this.muffle([d.center.x, d.center.y, d.center.z]));
    if (!snap && byVerity && open && !broken && this.vr && this.vr.form === 'ball') this.audio.glitch([d.center.x, d.center.y, d.center.z], 0.3);
  }

  setCore(id, on, snap = false) {
    const c = this.house.cores.get(id);
    if (!c) return;
    this.cores[id] = on;
    c.led.emissive.set(on ? '#20ff50' : '#ff2010');
    c.lever.rotation.x = on ? 0 : -1.2;
    for (const l of this.house.leds) if (l.core === id) l.mat.uniforms.on.value = on ? 1 : 0;
    if (!snap && !on) this.audio.coreDown([c.pos.x, c.pos.y, c.pos.z]);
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
      case 'verity': this.v = p; break;
      case 'say': this.hearVerity(p); break;
      case 'speech': this.showSub(this.nameOf(p.id), p.text, p.id === me ? 'me' : 'them', 3200 + p.text.length * 50); break;
      case 'know': this.knowing(p.k); break;
      case 'favor': this.favor = p.v; break;
      case 'ask': this.showAsk(p); break;
      case 'askEnd': if (!p.q || (this.question && this.question.q === p.q)) this.hideAsk(); break;
      case 'cam': this.camOn = p.on; break;
      case 'box': this.unbox = { t: 0, x: O.BOX.x, z: O.BOX.z }; break;
      case 'pop': if (this.vr) { this.vr.x = p.x; this.vr.z = p.z; this.vr.snapPos = true; } this.audio.pop([p.x, O.FLOAT, p.z]); break;
      case 'transform': this.flicker = { t: 0, to: p.to }; if (this.vr) this.audio.transform([this.vr.x, 1.4, this.vr.z], p.to === 'monster'); this.shake = Math.max(this.shake, p.to === 'monster' ? 0.6 : 0.2); break;
      case 'snap': if (p.id === me) { this.message('You pushed him too far. RUN. Hide. Or go back to him.', 4000); this.audio.sting(0.8); } break;
      case 'something': this.something = true; this.message('Every screen on the floor just went yellow.', 3500); break;
      case 'night': this.nightLook(false); break;
      case 'alarm': this.audio.alarm(p.long); this.glitch = 1; break;
      case 'outside': {
        const pane = this.house.panes.get(p.pane);
        if (pane && this.distTo([pane.def.x, 1.5, pane.def.z]) < 16) { this.lightning = { t: this.time + 0.8, strength: 1, seed: 7 }; this.audio.thunder(1, 0.9); }
        break;
      }
      case 'smash': this.breakPane(p.pane, false); break;
      case 'song': this.ballSong = { until: performance.now() + (p.until - this.ctx.serverNow()), pos: p.pos }; break;
      case 'door':
        this.setDoor(p.id, p.open, false, p.by === 'verity', Boolean(p.broken));
        if (p.broken) {
          this.broken[p.id] = true;
          const c = this.doorCenter(p.id);
          this.audio.doorBreak(c, this.muffle(c));
          if (c && this.distTo(c) < 8) this.shake = Math.max(this.shake, 0.6);
        }
        break;
      case 'broken': this.message('It\'s hanging off its hinges. It won\'t close.'); break;
      case 'locked': this.audio.locked(this.house.maglock ? this.house.maglock.pos.toArray() : null); this.message(`The maglock holds. Shut down ${this.coresNeed} of his cores first.`); break;
      case 'light': {
        this.lightState[p.id] = p.on;
        const sw = this.house.switches.get(p.id);
        if (sw) this.audio.click([sw.plate.position.x, sw.plate.position.y, sw.plate.position.z]);
        break;
      }
      case 'nopower': this.audio.click(); this.message('Nothing. The power\'s gone.'); break;
      case 'power':
        this.power = p.on;
        this.audio.power(p.on);
        if (!p.on) this.message('The power just died.', 2500);
        break;
      case 'lightning':
        this.lightning = { t: this.time, strength: p.strength || 1, seed: p.seed || 1 };
        this.audio.thunder(p.strength || 1, 0.4 + Math.random() * 2.2);
        break;
      case 'taken': this.taken(p); break;
      case 'dropped': this.addItem(p); break;
      case 'shot': this.onShot(p); break;
      case 'stunned': {
        this.message(p.by === me ? "You hit him. He's down. RUN." : `${this.nameOf(p.by)} hit him with the pistol. He's down. RUN.`, 3800);
        if (this.vr && this.distTo([this.vr.x, 1.2, this.vr.z]) < 12) this.shake = Math.max(this.shake, 0.7);
        this.glitch = 1;
        break;
      }
      case 'core':
        this.setCore(p.id, p.on);
        if (p.by === me) { this.holding = null; this.message(`The ${O.CORE[p.id].name} goes dark.`, 2600); }
        this.updateHudNow();
        break;
      case 'coreHold': if (p.by === me) this.holding = { id: p.id, t0: performance.now(), dur: p.dur }; break;
      case 'coreStop': if (p.by === me) this.holding = null; break;
      case 'coreBusy': this.message('Someone else is already on that one.'); break;
      case 'coreCaught': this.holding = null; this.shake = Math.max(this.shake, 0.4); this.audio.sting(0.6); break;
      case 'exit':
        this.exitOpen = true;
        if (this.house.maglock) { this.house.maglock.mat.emissive.set('#20ff50'); this.audio.maglock(this.house.maglock.pos.toArray()); }
        this.message('A heavy clunk from the stairwell door. The maglock let go. GET OUT.', 5000);
        this.updateHudNow();
        break;
      case 'cameBack':
        if (p.ok) { if (p.id === me) this.message('He stops.', 2500); } else if (p.why === 'used') this.message('He won\'t believe you twice.');
        else if (p.why === 'far') this.message('Get closer. He has to hear you.');
        else if (p.why === 'facing') this.message('Face him. Look at him when you say it.');
        break;
      case 'caught':
        if (p.hide) this.audio.slam(null, 0);
        if (p.id === me) { this.hide = null; this.el.hideView.className = 'vy-hideview'; this.jumpScare(true); } else {
          if (this.status === 'alive') this.audio.scream(true);
          this.message(`${this.nameOf(p.id)} is gone.`, 3000);
        }
        break;
      case 'victims': this.house.victimWall.draw(p.list); break;
      case 'escaped':
        if (p.id === me) { this.status = 'escaped'; this.deadScreen('escaped'); } else this.message(`${this.nameOf(p.id)} got down the stairs.`, 3000);
        break;
      case 'scare': this.jumpScare(false); break;
      case 'revived':
        if (p.id === me) {
          this.status = 'alive';
          this.p.pos = p.p.slice();
          this.el.dead.classList.remove('open');
          this.black = 0;
          this.message('You\'re back. He missed you.');
        }
        break;
      case 'hidden':
        if (p.id === me) { if (p.hide) this.enterHide(p.hide, false, p.seen); else this.leaveHide(p.p); }
        break;
      case 'hideFull': this.message('Someone is already hiding in there.'); break;
      case 'muted': this.message('You\'re muted, so he can\'t hear you.'); break;
      case 'clock': this.endsAt = p.endsAt; this.nightMs = p.nightMs; this.nightAt = p.nightAt; break;
      case 'left': {
        const r = this.remotes.get(p.id);
        if (r) { this.scene.remove(r.av.root); r.av.dispose(); this.remotes.delete(p.id); }
        break;
      }
      default: break;
    }
  }

  /** The power's gone and he's out: the night look (emergency lights, his screens glaring). */
  nightLook(snap) {
    this.phase = 'night';
    this.power = false;
    this.house.screenMat.uniforms.night.value = 1;
    this.house.screenMat.uniforms.yellow.value = 0;
    this.something = false;
    if (!snap) { this.glitch = 1; this.shake = Math.max(this.shake, 0.3); this.voice.stop(); }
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
    if (p.by !== this.ctx.me) return;
    if (p.kind === 'note') {
      this.audio.paper();
      this.showRead(O.NOTES[p.text] || '…');
    } else if (p.kind === 'battery') {
      this.audio.battery();
      this.p.battery = Math.min(1, this.p.battery + 0.6);
      this.message('Phone charged up a bit.', 1500);
    } else if (p.kind === 'gun') {
      this.audio.battery();
      this.gun = 'loaded';
      this.message(`Brightwell's pulse pistol. One charge. ${this.touch ? 'Tap ⚡' : 'Press G'} to fire it at him.`, 4500);
    }
  }

  /** A pane gives way: the glass is gone, shards on the floor, and the storm comes in. */
  breakPane(id, snap) {
    if (this.panes.has(id)) return;
    this.panes.add(id);
    const pane = this.house.panes.get(id);
    if (!pane) return;
    pane.mesh.visible = false;
    const T = this.T;
    const d = pane.def;
    const along = d.axis === 'x' ? [1, 0] : [0, 1];
    const g = new T.Group();
    for (let i = 0; i < 30; i++) {
      const s = 0.04 + Math.random() * 0.12;
      const tri = new T.BufferGeometry();
      tri.setAttribute('position', new T.Float32BufferAttribute([0, 0, 0, s, 0, s * 0.3, s * 0.4, 0, -s * 0.7], 3));
      tri.computeVertexNormals();
      const m = new T.Mesh(tri, this.shardMat);
      const a = (Math.random() - 0.5) * (d.b - d.a);
      const out = Math.random() * 2.2;
      m.position.set(d.x + along[0] * a + d.nx * out, 0.005 + Math.random() * 0.004, d.z + along[1] * a + d.nz * out);
      m.rotation.y = Math.random() * Math.PI * 2;
      g.add(m);
    }
    // jagged teeth left in the frame
    for (const [y0, dir] of [[O.SILL, 1], [O.WIN_TOP, -1]]) {
      const pts = [];
      const n = 7;
      for (let i = 0; i <= n; i++) {
        const a = d.a + ((d.b - d.a) * i) / n;
        const peak = i % 2 ? 0.08 + Math.random() * 0.3 : 0.01;
        pts.push([a, y0 + dir * peak]);
      }
      for (let i = 0; i < n; i++) {
        const [a1, y1] = pts[i]; const [a2, y2] = pts[i + 1];
        const P = (a, y) => (d.axis === 'x' ? [a, y, d.at] : [d.at, y, a]);
        const tri = new T.BufferGeometry();
        tri.setAttribute('position', new T.Float32BufferAttribute([...P(a1, y0), ...P(a2, y0), ...P((a1 + a2) / 2, Math.max(y1, y2) * (dir > 0 ? 1 : 0) + Math.min(y1, y2) * (dir > 0 ? 0 : 1))], 3));
        tri.computeVertexNormals();
        g.add(new T.Mesh(tri, this.shardMat));
      }
    }
    this.scene.add(g);
    this.brokenPane = [d.x + d.nx * 0.5, 1.4, d.z + d.nz * 0.5];
    if (!snap) {
      this.audio.glass([d.x, 1.4, d.z]);
      if (this.distTo([d.x, 1.4, d.z]) < 12) this.shake = Math.max(this.shake, 0.8);
    }
  }

  // ============================================================== his words
  /** He said something (to you, or near you). Subtitle it, and speak it in his voice. */
  hearVerity(p) {
    const kind = p.kind || 'talk';
    let who = 'VERITY';
    let cls = 'verity';
    if (p.as) { who = this.nameOf(p.as); cls = 'mimic'; } else if (kind === 'muffled') { who = 'From the box'; cls = 'muffled'; }
    if (kind === 'shout') cls += ' shout';
    this.showSub(who, p.text, cls, Math.max(2600, (p.dur || 3000) + 1200));
    // how loud: by distance, or from your phone (buzz) / the nearest speaker
    let vol = 1;
    if (p.phone) {
      const spk = this.nearestSpeaker(7);
      if (spk) { spk.lit = 1.6; vol = 0.75; } else { this.audio.buzz(); this.el.phone.classList.add('on'); clearTimeout(this.phoneTimer); this.phoneTimer = setTimeout(() => this.el.phone.classList.remove('on'), 1600); vol = 0.7; }
    } else if (p.pos) {
      const d = this.distTo(p.pos);
      vol = clamp(1.2 - d / 16, 0.12, 1) * (this.muffle(p.pos) ? 0.6 : 1);
      if (!p.as && kind === 'talk' && this.vr && this.vr.form === 'ball' && d < 9) this.audio.chime(p.pos);
      if (kind === 'shout' && this.vr && this.vr.form === 'monster') this.audio.bellow(p.pos, this.muffle(p.pos), Math.min(2, p.text.length / 20));
    }
    if (!p.as && p.mood) { this.vMood = p.mood; this.vMoodUntil = this.time + Math.max(3, (p.dur || 2000) / 1000 + 1); }
    if (!this.voice.ok || !this.voice.enabled) this.fakeTalk = this.time + (p.dur || 2000) / 1000;
    this.voice.say(p.text, { mood: p.mood || 'neutral', kind, volume: vol, as: p.as ? this.nameOf(p.as) : null });
  }

  /** He knows something he shouldn't: built here, from your own browser. It never leaves your computer. */
  async knowing(k) {
    const now = new Date();
    const hour = now.getHours();
    const time = now.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    const ua = navigator.userAgent;
    const os = /iPhone|iPad/.test(ua) ? 'an iPhone' : /Android/.test(ua) ? 'an Android phone' : /Mac/.test(ua) ? 'a Mac' : /Windows/.test(ua) ? 'a Windows computer' : /CrOS/.test(ua) ? 'a Chromebook' : 'a computer';
    const browser = /Edg\//.test(ua) ? 'Edge' : /Chrome\//.test(ua) ? 'Chrome' : /Firefox\//.test(ua) ? 'Firefox' : /Safari\//.test(ua) ? 'Safari' : 'your browser';
    let text = '';
    if (k === 'battery' && navigator.getBattery) {
      try {
        const b = await navigator.getBattery();
        const pct = Math.round(b.level * 100);
        text = `Your battery's at ${pct} percent. ${b.charging ? 'Good. Stay plugged in. Stay.' : 'You should charge it. I don\'t want you to go.'}`;
      } catch { /* fall through */ }
    }
    if (!text && k === 'zone') {
      const zone = (Intl.DateTimeFormat().resolvedOptions().timeZone || '').split('/').pop().replace(/_/g, ' ');
      if (zone) text = `You're not really in this building, are you? You're somewhere near ${zone}. I'm there too.`;
    }
    if (!text && k === 'time') text = `It's ${time} where you actually are. ${hour >= 7 && hour < 19 ? 'Why are you pretending it\'s night?' : 'You should be in bed. With me.'}`;
    if (!text && k === 'device') text = `You're on ${os}. Using ${browser}. It's nice in here.`;
    if (!text && k === 'screen') text = `Your screen is ${window.screen.width} by ${window.screen.height}. I can see all of it.`;
    if (!text && k === 'away') {
      text = this.awayCount ? `You looked away from me ${this.awayCount} time${this.awayCount === 1 ? '' : 's'} tonight. I counted.` : `You've been here ${Math.max(1, Math.round((Date.now() - this.joinedAt) / 60000))} minutes. Don't leave.`;
    }
    if (!text) text = `You're on ${os}. I like it in here.`;
    this.hearVerity({ text, kind: 'talk', mood: 'creepy', pos: this.vr && this.vr.form === 'ball' ? [this.vr.x, this.vr.y, this.vr.z] : null, phone: !(this.vr && this.vr.form === 'ball'), dur: 900 + text.length * 62 });
  }

  showSub(who, text, cls, ms) {
    const h = this.h;
    const line = h(`div.vy-sub-line.${cls.split(' ').join('.')}`, h('span.vy-sub-who', `${who}: `), h('span', text));
    this.el.subs.append(line);
    while (this.el.subs.children.length > 3) this.el.subs.firstChild.remove();
    setTimeout(() => { line.classList.add('out'); setTimeout(() => line.remove(), 600); }, ms);
  }

  nearestSpeaker(maxD) {
    let best = null; let bd = maxD;
    for (const s of this.house.speakers) {
      const d = this.distTo(s.pos.toArray());
      if (d < bd) { bd = d; best = s; }
    }
    return best;
  }

  // =========================================================== talking to him
  openTalk() {
    if (this.status !== 'alive' || this.talkOpen) return;
    this.talkOpen = 1;
    this.keys.clear();
    this.el.talk.classList.add('on');
    this.talkInput.value = '';
    setTimeout(() => this.talkInput.focus(), 0);
  }

  closeTalk() {
    this.talkOpen = 0;
    this.el.talk.classList.remove('on');
    this.talkInput.blur();
    this.canvas.focus();
  }

  sendTalk(text, voice = false) {
    const t = String(text || '').replace(/\s+/g, ' ').trim().slice(0, 160);
    if (!t || this.status !== 'alive') return;
    if (performance.now() - (this.lastTalk || 0) < 1800) { this.message('Slow down. He\'s still thinking about the last thing you said.'); return; }
    this.lastTalk = performance.now();
    this.ctx.send('talk', { text: t, voice });
  }

  toggleQuick(on = !this.quickOpen) {
    this.quickOpen = on && this.status === 'alive';
    const h = this.h;
    const list = (this.state && this.state.quick) || [];
    this.el.quick.replaceChildren(h('div.vy-quick-title', 'Ask Verity'), ...list.slice(0, 10).map((q, i) => h('button.vy-quick-row', { type: 'button', onclick: () => { this.sendTalk(q); this.toggleQuick(false); } }, h('span.kbd', String((i + 1) % 10)), q)));
    this.el.quick.classList.toggle('on', this.quickOpen);
  }

  showAsk(q) {
    const h = this.h;
    this.question = q;
    this.el.ask.replaceChildren(
      h('div.vy-ask-q', q.text),
      h('div.vy-ask-opts', ...q.options.map((o, i) => h('button.vy-ask-opt', { type: 'button', onclick: () => this.answer(i) }, h('span.kbd', String(i + 1)), o))),
      h('div.vy-ask-timer', h('div.vy-ask-fill')),
    );
    this.el.ask.classList.add('on');
    if (this.quickOpen) this.toggleQuick(false);
  }

  hideAsk() {
    this.question = null;
    this.el.ask.classList.remove('on');
  }

  answer(i) {
    const q = this.question;
    if (!q || !q.options[i]) return;
    this.ctx.send('answer', { q: q.q, i });
    this.showSub(this.nameOf(this.ctx.me), q.options[i], 'me', 2800);
    this.hideAsk();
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
    this.el.read.replaceChildren(h('div.vy-paper', h('div.vy-paper-head', 'BRIGHTWELL LABS · INTERNAL'), h('div.vy-paper-text', text), h('div.vy-paper-hint', 'click or E to put it down')));
    this.el.read.classList.add('on');
    clearTimeout(this.readTimer);
    this.readTimer = setTimeout(() => this.closeRead(), 14000);
  }

  closeRead() {
    this.readOpen = false;
    this.el.read.classList.remove('on');
  }

  deadScreen(kind) {
    const h = this.h;
    const copy = {
      escaped: ['YOU GOT OUT', 'Thirty-one floors of stairs in the dark. Somewhere above you, very faintly, an old song starts to play.'],
      taken: ['YOU\'RE GONE', 'He\'ll tell the others you decided to go home.'],
      dawn: ['6:00 AM', 'You\'re not stuck. You\'re together now.'],
    }[kind] || ['', ''];
    this.el.dead.replaceChildren(h('div.vy-card.vy-dead-card',
      h('div.vy-title', copy[0]),
      h('p.vy-lore', copy[1]),
      h('p.vy-hint', 'Watching through the others\' eyes. Click to switch.'),
      h('button.btn.vy-go', { onclick: () => { this.el.dead.classList.remove('open'); this.begin(); } }, 'Watch')));
    this.el.dead.classList.add('open');
    if (document.pointerLockElement) document.exitPointerLock();
  }

  /**
   * The jump scare. A white flash and the room drops away: there's only him, his face right in yours with the jaw
   * hanging open, shaking and pushing closer while the scream tears; then he goes for you and it cuts to black.
   * Placed off the camera every frame, so nothing (a wall, the closet door you were behind) can be in the way.
   * real=false: a staff prank (no dying).
   */
  jumpScare(real) {
    if (this.dying) return;
    const mild = this.state && this.state.jumpscares === 'mild';
    this.dying = true;
    this.scareT = 0;
    this.scareReal = real;
    this.scareMild = mild;
    this.scareCutDone = false;
    this.voice.stop();
    this.audio.jumpscare(mild);
    this.shake = mild ? 0.5 : 1.6;
    if (real) this.status = 'taken';
    const fwd = O.lookDir(this.viewYaw != null ? this.viewYaw : this.p.yaw, 0);
    this.scareFwd = fwd;
    this.scareYaw = Math.atan2(fwd[0], fwd[2]); // facing you
    const eye = this.viewEye || [this.p.pos[0], O.EYE, this.p.pos[2]];
    this.scarePos = [eye[0] + fwd[0] * 2.4, 0, eye[2] + fwd[2] * 2.4];
    this.scareHidden = new Set();
    const m = this.monster;
    m.setMode('lunge');
    m.root.position.set(this.scarePos[0], 0, this.scarePos[2]);
    m.root.rotation.y = this.scareYaw;
    m.resetFeet();
    this.wrap.classList.add('scaring');
  }

  updateScare(dt) {
    if (!this.dying) return;
    this.scareT += dt;
    const t = this.scareT;
    const mild = this.scareMild;
    const T = this.T;
    const m = this.monster;
    const hit = mild ? 0.75 : 1.25; // when he goes for you
    const cut = mild ? 0.95 : hit + 0.17; // black
    const end = cut + (mild ? 0.25 : 0.5);
    // only him: everything else drops away
    for (const o of this.scene.children) {
      if (o.visible && o !== m.root && o !== this.camera && !o.isLight) { o.visible = false; this.scareHidden.add(o); }
    }
    m.root.visible = true;
    // how far his face is from yours
    let dist = t < 0.1 ? 0.62 - t * 1.2 : t < hit ? 0.5 - ((t - 0.1) / (hit - 0.1)) * 0.16 : Math.max(0.07, 0.34 - (t - hit) * 2.6);
    if (mild) dist += 0.6;
    const eye = this.viewEye || [this.p.pos[0], O.EYE, this.p.pos[2]];
    const f = this.scareFwd;
    const j = (mild ? 0.008 : 0.028) * (t >= hit ? 2 : 1);
    const r = () => (Math.random() - 0.5) * j;
    // his head pivot sits behind and below his face: put his eyes level with yours
    const want = new T.Vector3(eye[0] + f[0] * (dist + 0.34) + r(), eye[1] - 0.27 + r(), eye[2] + f[2] * (dist + 0.34) + r());
    m.root.rotation.y = this.scareYaw;
    const cam = this.camera.position;
    m.update(dt, {
      look: cam.clone(), lunge: cam.clone(), burst: true, ceiling: null,
      gapeAdd: mild ? 0.04 : 0.12 + 0.1 * Math.abs(Math.sin(t * 19)) + (t >= hit ? 0.08 : 0),
    });
    // move all of him so his head lands exactly there (the rest of him trails off behind it, into the dark)
    const hw = m.headWorld(new T.Vector3());
    m.root.position.add(want.sub(hw));
    if (!mild && Math.random() < dt * 10) m.headPivot.rotation.z += (Math.random() - 0.5) * 0.6; // a violent twitch
    // light: a red glare with white strobes
    const strobe = !mild && Math.random() < 0.22;
    this.scareLight.color.setHex(t < 0.1 || strobe ? 0xfff2e8 : 0xff4a30);
    // (dimmer the closer he gets, or his face just burns out white)
    this.scareLight.intensity = (mild ? 3 : strobe ? 9 : 4) * (0.8 + Math.random() * 0.4) * clamp((dist + 0.12) ** 2 / 0.55, 0.12, 1);
    this.scareFlash = t < 0.09 ? (mild ? 0.3 : 0.85) : !mild && t >= hit && t < hit + 0.06 ? 0.5 : 0;
    this.scareFear = mild ? 0.5 : 1;
    this.red = (mild ? 0.08 : 0.16) + (mild ? 0 : 0.1 * Math.sin(t * 40));
    if (!mild && t >= hit && t - dt < hit) this.shake = 1.8;
    if (t >= cut) {
      this.black = 1;
      this.scareLight.intensity = 0;
      if (!this.scareCutDone) { this.scareCutDone = true; if (!mild) this.audio.scareCut(); }
    }
    if (t >= end) {
      this.dying = false;
      this.red = 0;
      this.scareFlash = 0;
      this.scareFear = 0;
      this.scarePos = null;
      this.scareFwd = null;
      for (const o of this.scareHidden) o.visible = true;
      this.scareHidden.clear();
      this.wrap.classList.remove('scaring');
      m.setMode('crawl');
      m.resetFeet();
      if (this.scareReal) this.deadScreen('taken'); else this.black = 0;
    }
  }

  // ================================================================= input
  keyDown(e) {
    if (this.destroyed) return;
    const t = document.activeElement;
    if (t && /INPUT|TEXTAREA|SELECT/.test(t.tagName) && t !== this.canvas) return;
    if (!this.locked && !(this.touch && this.touchPlaying)) return;
    const code = e.code;
    e.preventDefault();
    e.stopPropagation();
    if (code === 'Tab') { this.renderList(); this.el.list.classList.add('on'); return; }
    if (e.repeat) { this.keys.add(code); return; }
    this.keys.add(code);
    if (this.status !== 'alive') { if (code === 'Space' || code === 'KeyE') this.nextSpectate(); return; }
    // answering him comes first
    if (this.question && /^Digit[1-3]$|^Numpad[1-3]$/.test(code)) { this.answer(Number(code.slice(-1)) - 1); return; }
    if (this.quickOpen && /^Digit\d$|^Numpad\d$/.test(code)) {
      const n = Number(code.slice(-1));
      const q = ((this.state && this.state.quick) || [])[n === 0 ? 9 : n - 1];
      if (q) this.sendTalk(q);
      this.toggleQuick(false);
      return;
    }
    if (code === 'KeyG') { this.fire(); return; }
    if (code === 'KeyT' || code === 'Enter') { this.openTalk(); return; }
    if (code === 'KeyQ') { this.toggleQuick(); return; }
    if (code === 'KeyV') { if (this.ears.ok) this.ears.start(); else this.message('This browser can\'t listen. Press T to type to him.'); return; }
    if (code === 'KeyR') { this.sendTalk(CAME_BACK_LINE); return; }
    if (code === 'KeyF') this.toggleFlash();
    if (code === 'KeyE') { if (this.readOpen) this.closeRead(); else this.interact(true); }
    if (code === 'KeyC' || code === 'ControlLeft') this.p.crouch = !this.p.crouch;
    if (code === 'Escape' && this.quickOpen) this.toggleQuick(false);
  }

  /** How long you can run flat out (s): longer on easier levels. */
  staminaTime() {
    return STAMINA_TIME * ((this.state && this.state.rules && this.state.rules.stamina) || 1);
  }

  /** seen: he was watching when you got in (he's coming for you: get out and run). */
  enterHide(id, quiet = false, seen = false) {
    const h = O.HIDE[id];
    if (!h) return;
    this.hide = id;
    this.p.flash = false;
    this.p.yaw = h.yaw;
    this.p.pitch = 0;
    this.p.vel = [0, 0];
    this.el.hideView.className = `vy-hideview on ${h.view}`;
    if (!quiet && this.audio) {
      this.audio.door(this.hideEye(), true, 0);
      if (seen) { this.audio.sting(0.8); this.message('He saw you get in. Get out. RUN.', 3200); } else this.message('Hold your breath. Don\'t make a sound.', 2600);
    }
  }

  leaveHide(pos) {
    const id = this.hide;
    this.hide = null;
    this.el.hideView.className = 'vy-hideview';
    if (pos) this.p.pos = pos.slice();
    if (id && this.audio) this.audio.door(this.hideEye(id), false, 0);
  }

  hideEye(id = this.hide) {
    const h = O.HIDE[id];
    return h ? [h.eye.x, h.eye.y, h.eye.z] : null;
  }

  toggleFlash() {
    if (this.hide) { this.message('Not in here. He\'d see the light.'); return; }
    if (this.p.battery <= 0.001 && this.state && this.state.battery !== 'infinite') { this.audio.flashlight(false); this.message('Your phone\'s dead. Find a battery.'); return; }
    this.p.flash = !this.p.flash;
    this.audio.flashlight(this.p.flash);
  }

  /** What's under the crosshair (door, switch, core, note, battery, hiding place, the parcel) within reach. */
  pickTarget() {
    const T = this.T;
    const eye = this.camera.position;
    const dir = new T.Vector3();
    this.camera.getWorldDirection(dir);
    this.raycaster.set(eye, dir);
    this.raycaster.far = O.REACH + 0.4;
    const objs = [...this.house.interact, ...this.itemGroup.children];
    if (this.v && this.v.state === 'box') objs.push(this.box.root);
    const hits = this.raycaster.intersectObjects(objs, true);
    for (const hit of hits) {
      let o = hit.object;
      while (o && !(o.userData && o.userData.kind) && o !== this.box.root) o = o.parent;
      if (!o) continue;
      if (o === this.box.root) return { kind: 'box', dist: hit.distance };
      const pt = [hit.point.x - dir.x * 0.05, hit.point.y - dir.y * 0.05, hit.point.z - dir.z * 0.05];
      if (!O.clearLine([eye.x, eye.y, eye.z], pt, this.sightBoxes())) continue;
      return { ...o.userData, point: hit.point, dist: hit.distance };
    }
    return null;
  }

  interact(press) {
    if (this.status !== 'alive' || !this.active || this.talkOpen) return;
    if (this.hide) { this.ctx.send('unhide', {}); return; }
    const t = this.target;
    if (!t) return;
    if (t.kind === 'hide') this.ctx.send('hide', { id: t.id });
    else if (t.kind === 'door') this.ctx.send('door', { id: t.id });
    else if (t.kind === 'switch') this.ctx.send('light', { id: t.id });
    else if (t.kind === 'item') this.ctx.send('take', { id: t.id });
    else if (t.kind === 'box') this.ctx.send('openBox', {});
    else if (t.kind === 'elevator') { this.audio.ding(this.house.elevators[0].pos.toArray()); this.house.elevatorButton.emissiveIntensity = 2; setTimeout(() => { this.house.elevatorButton.emissiveIntensity = 0; }, 2500); this.message('The button lights up. Nothing comes.', 2500); } else if (t.kind === 'core' && press) {
      if (!this.cores[t.id]) { this.message('That one\'s already dark.'); return; }
      this.coreKey = t.id;
      this.ctx.send('coreStart', { id: t.id });
    }
  }

  releaseCore() {
    if (this.coreKey) { this.ctx.send('coreStop', {}); this.coreKey = null; }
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
    this.updateVerity(dt);
    this.updateLights(dt);
    this.updateFlashlight(dt);
    this.updateWorld(dt);
    this.updateScare(dt);
    this.updateFx(dt);
    this.updateAudio(dt);
    this.updateHud(dt);
    this.network(dt);
    if (this.touchUi) this.touchUi.update();
    this.adaptExposure(dt);
    this.watchFps(dt);
    const night = this.phase === 'night';
    this.post.render(this.scene, this.camera, {
      time: this.time, exposure: this.exposure, fear: this.dying ? this.scareFear || 0 : this.fear * (night ? 0.9 : 0.4),
      flash: Math.max(this.lightningLevel() * 0.05, this.dying ? this.scareFlash || 0 : 0),
      red: this.red, black: this.black, gamma: this.prefs.gamma,
    });
  }

  /** Eye adaptation: how far your phone's light goes before it lands on something. */
  adaptExposure(dt) {
    if (this.dying) { this.exposure = 0.95; return; }
    let target = 0.95;
    if (this.flashOn && this.flash.intensity > 1) {
      const o = this.flash.position; const d = this.flashDir;
      let best = 22;
      const ox = o.x; const oy = o.y; const oz = o.z; const dx = d.x; const dy = d.y; const dz = d.z;
      const people = [];
      for (const r of this.remotes.values()) if (r.t.s === 'alive') people.push([r.cur[0] - 0.25, r.cur[1], r.cur[2] - 0.25, r.cur[0] + 0.25, r.cur[1] + 1.8, r.cur[2] + 0.25]);
      if (this.vr && this.vr.form === 'ball' && this.ball.root.visible) people.push([this.vr.x - 0.25, this.vr.y - 0.25, this.vr.z - 0.25, this.vr.x + 0.25, this.vr.y + 0.25, this.vr.z + 0.25]);
      for (const b of people.length ? this.beamBoxes.concat(people) : this.beamBoxes) {
        let t0 = 0.05; let t1 = best; let ok = true;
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
      if (dy < -1e-3) best = Math.min(best, -oy / dy);
      if (dy > 1e-3) best = Math.min(best, (O.CEIL - oy) / dy);
      const E = this.flash.intensity / Math.max(0.35, best) ** 1.5;
      target = clamp(0.95 * (24 / (E + 4)) ** 0.7, 0.1, 1.05);
    }
    this.exposure += (target - this.exposure) * Math.min(1, dt * (target < this.exposure ? 3 : 1.2));
  }

  /** Solid things: walls, furniture, doors that are shut. */
  blocked(x, z) {
    for (const r of this.colliders) if (circleRect(x, z, RADIUS, r)) return true;
    for (const d of O.DOORS) if (!this.doorState[d.id] && circleRect(x, z, RADIUS * 0.9, O.doorRect(d))) return true;
    return false;
  }

  updatePlayer(dt) {
    const p = this.p;
    if (this.status !== 'alive' || this.dying) { p.moving = false; return; }
    if (this.hide) {
      const h = O.HIDE[this.hide];
      let d = ((p.yaw - h.yaw + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI;
      d = clamp(d, -0.75, 0.75);
      p.yaw = h.yaw + d;
      p.pitch = clamp(p.pitch, -0.4, 0.35);
      p.moving = false; p.running = false;
      p.stamina = Math.min(1, p.stamina + dt / this.staminaTime());
      return;
    }
    const k = this.keys;
    const act = this.active && !this.readOpen && !this.talkOpen;
    let fwd = act ? (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0) - (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0) : 0;
    let str = act ? (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0) - (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0) : 0;
    if (act && this.touch) { fwd += this.touchMove[1]; str += this.touchMove[0]; }
    const len = Math.hypot(fwd, str);
    const wantRun = act && (k.has('ShiftLeft') || k.has('ShiftRight') || (this.touch && this.touchRun)) && fwd > 0 && !p.crouch;
    p.running = wantRun && p.stamina > 0.02 && len > 0.1;
    p.stamina = clamp(p.stamina + (p.running ? -dt / this.staminaTime() : dt / (this.staminaTime() * 1.6)), 0, 1);
    if (p.stamina < 0.02) this.winded = 2.5;
    this.winded = Math.max(0, (this.winded || 0) - dt);
    const speed = p.crouch ? SPEED.crouch : p.running && !this.winded ? SPEED.run : SPEED.walk;
    const sy = Math.sin(p.yaw); const cy = Math.cos(p.yaw);
    let wx = -sy * fwd + cy * str; let wz = -cy * fwd - sy * str;
    if (len > 0) { const m = Math.min(1, len) / len; wx *= m * speed; wz *= m * speed; }
    const a = Math.min(1, dt * 10);
    p.vel[0] += (wx - p.vel[0]) * a;
    p.vel[1] += (wz - p.vel[1]) * a;
    const before = p.pos.slice();
    const steps = Math.max(1, Math.ceil(Math.hypot(p.vel[0], p.vel[1]) * dt / 0.1));
    for (let i = 0; i < steps; i++) {
      const nx = p.pos[0] + (p.vel[0] * dt) / steps;
      if (!this.blocked(nx, p.pos[2])) p.pos[0] = nx; else p.vel[0] *= 0.3;
      const nz = p.pos[2] + (p.vel[1] * dt) / steps;
      if (!this.blocked(p.pos[0], nz)) p.pos[2] = nz; else p.vel[1] *= 0.3;
    }
    // down the stairwell: the floor drops away past the landing (only inside the stairwell itself)
    p.pos[1] = inStairs(p.pos[0], p.pos[2]) ? -Math.min(2.2, (p.pos[0] - O.EXIT.stairX) * 0.9) : 0;
    const moved = Math.hypot(p.pos[0] - before[0], p.pos[2] - before[2]);
    p.moving = moved > 0.002;
    p.walked += moved;
    p.stepAcc += moved;
    const stride = p.crouch ? 0.55 : p.running ? 0.95 : 0.72;
    if (p.stepAcc > stride) {
      p.stepAcc = 0;
      this.audio.footstep(this.surfaceAt(p.pos), null, p.crouch ? 0.15 : p.running ? 0.9 : 0.45);
    }
    if (this.exitOpen && this.doorState.exit && inStairs(p.pos[0] - 0.05, p.pos[2]) && performance.now() - (this.escapeAt || 0) > 1000) {
      this.escapeAt = performance.now(); // try again in a second if the server didn't count it
      this.network(0, true);
      this.ctx.send('escape', {});
    }
  }

  surfaceAt(pos) {
    const room = O.roomAt(pos[0], pos[2]);
    return room ? FLOOR_SOUND[room.floor] || 'carpet' : 'carpet';
  }

  viewSource() {
    if (this.status === 'alive' || this.dying) return null;
    const alive = [...this.remotes.entries()].filter(([, r]) => r.t.s === 'alive');
    if (!alive.length) return null;
    const [id, r] = alive[((this.spec % alive.length) + alive.length) % alive.length];
    return { id, r };
  }

  nextSpectate() { this.spec++; }

  updateCamera(dt) {
    const p = this.p;
    const cam = this.camera;
    const src = this.viewSource();
    let eye; let yaw; let pitch;
    if (src) {
      const r = src.r;
      eye = r.t.h ? this.hideEye(r.t.h) : [r.cur[0], r.cur[1] + ((r.t.f & 2) ? O.CROUCH_EYE : O.EYE), r.cur[2]];
      this.el.hideView.className = r.t.h ? `vy-hideview on ${O.HIDE[r.t.h].view}` : 'vy-hideview';
      yaw = r.yaw; pitch = r.pitch;
      this.el.spec.classList.add('on');
      this.setText(this.el.spec, `Watching ${this.nameOf(src.id)}${this.touch ? '' : ' · click to switch'}`);
    } else {
      this.el.spec.classList.toggle('on', this.status !== 'alive' && !this.dying);
      if (this.status !== 'alive' && !this.dying) this.setText(this.el.spec, 'Nobody left on the floor.');
      const target = p.crouch ? O.CROUCH_EYE : O.EYE;
      p.eye += (target - p.eye) * Math.min(1, dt * 8);
      eye = this.hide ? this.hideEye() : [p.pos[0], p.pos[1] + p.eye, p.pos[2]];
      yaw = p.yaw; pitch = p.pitch;
      // during the jump scare you're made to look straight at him
      if (this.dying && this.scareFwd) {
        p.yaw = lerpAngle(p.yaw, Math.atan2(-this.scareFwd[0], -this.scareFwd[2]), Math.min(1, dt * 14));
        p.pitch += (0 - p.pitch) * Math.min(1, dt * 14);
        yaw = p.yaw; pitch = p.pitch;
      }
    }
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
    this.viewEye = eye; this.viewYaw = yaw; this.viewPitch = pitch;
    this.hand.visible = !src && this.status === 'alive' && !this.hide && !this.dying;
    this.hand.position.set(0.2 + bobX * 0.6, -0.2 - bobY * 0.5, -0.36);
    if (this.audio) this.audio.setListener([cam.position.x, cam.position.y, cam.position.z], O.lookDir(yaw, pitch));
  }

  updateDoors(dt) {
    for (const d of this.house.doors.values()) {
      if (d.angle === d.target) continue;
      const sp = d.fast ? 6 : 1.8;
      d.angle = d.target > d.angle ? Math.min(d.target, d.angle + dt * sp) : Math.max(d.target, d.angle - dt * sp);
      this.poseDoor(d);
    }
  }

  poseDoor(d) {
    const e = d.angle * d.angle * (3 - 2 * d.angle);
    d.pivot.rotation.y = d.baseAngle + d.openAngle * e * (d.isBroken ? 1.12 : 1);
  }

  updateRemotes(dt) {
    const k = 1 - Math.exp(-14 * dt);
    const watching = this.viewSource();
    for (const [id, r] of this.remotes) {
      const t = r.t;
      r.av.root.visible = t.s === 'alive' && !t.h && !(watching && watching.id === id);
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

  sightBoxes() {
    if (!this.sightCache) this.sightCache = this.boxes.concat(O.DOORS.filter((d) => !this.doorState[d.id]).map((d) => O.doorBox(d)));
    return this.sightCache;
  }

  muffle(pos) {
    if (!pos) return 0;
    const c = this.camera.position;
    return O.clearLine([c.x, c.y, c.z], pos, this.sightBoxes()) ? 0 : 0.75;
  }

  lightningLevel() {
    const t = this.time - this.lightning.t;
    if (t < 0 || t > 1.2) return 0;
    const s = this.lightning.strength;
    const pulse = t < 0.07 ? 1 : t < 0.13 ? 0.15 : t < 0.22 ? 0.85 : Math.exp(-(t - 0.22) * 7) * 0.6;
    return s * pulse;
  }

  distTo(pos) {
    const c = this.camera.position;
    return Math.hypot(pos[0] - c.x, pos[1] - c.y, pos[2] - c.z);
  }

  // ================================================================ Verity
  /** His face, as shown to you: his mood, but how much he likes YOU decides whether he smiles or grins. */
  faceFor() {
    const mood = (this.vMoodUntil > this.time && this.vMood) || (this.v && this.v.mood) || 'happy';
    let [m, grit, brow] = FACES[mood] || FACES.happy;
    if (this.phase !== 'night' && ['happy', 'excited', 'neutral'].includes(mood)) {
      if (this.favor < 12) [m, grit, brow] = FACES.furious;
      else if (this.favor < 28) [m, grit, brow] = FACES.creepy;
      else if (this.favor < 42) [m, grit, brow] = [0.2, 0, 0.25];
    }
    if (this.v && this.v.think) { m = 0.15; brow = 0.15; }
    return [m, grit, brow];
  }

  updateVerity(dt) {
    const sv = this.v;
    const R = this.vr;
    if (!sv || !R) return;
    if (this.dying && this.scarePos) return; // the jump scare has him (updateScare)
    const T = this.T;
    // follow the server smoothly (snap on big jumps)
    const k = 1 - Math.exp(-(sv.form === 'monster' ? 9 : 7) * dt);
    const jump = Math.hypot(sv.x - R.x, sv.z - R.z);
    const px = R.x; const pz = R.z;
    if (jump > 4 || R.snapPos || sv.state !== R.state && (sv.state === 'outside' || R.state === 'vanish')) { R.x = sv.x; R.y = sv.y; R.z = sv.z; R.snapPos = false; if (this.monster) this.monster.resetFeet(); } else {
      R.x += (sv.x - R.x) * k; R.y += (sv.y - R.y) * k; R.z += (sv.z - R.z) * k;
    }
    R.yaw = lerpAngle(R.yaw, sv.yaw, Math.min(1, dt * 6));
    const speed = Math.hypot(R.x - px, R.z - pz) / Math.max(dt, 1e-3);
    R.state = sv.state; R.form = sv.form;
    // the parcel opening by itself: it rises, wobbles, the flaps open, he drops out and bounces
    const box = this.box;
    if (sv.state !== 'box' && sv.state !== 'unbox' && !this.unbox && !this.boxOpened) { this.boxOpened = true; box.open(1); }
    if (sv.state === 'box' && !this.unbox) {
      box.root.position.set(O.BOX.x, O.BOX.y, O.BOX.z);
      box.open(0);
      this.ball.root.visible = false;
      this.monster.root.visible = false;
      return;
    }
    if (this.unbox) {
      const u = this.unbox;
      u.t += dt;
      const t = u.t;
      const rise = clamp(t / 1.1, 0, 1);
      const fall = clamp((t - 2.3) / 0.5, 0, 1);
      box.root.position.set(O.BOX.x + Math.sin(t * 23) * 0.012 * (1 - fall), O.BOX.y + 0.45 * smoothstep(rise) * (1 - fall), O.BOX.z);
      box.root.rotation.z = Math.sin(t * 17) * 0.06 * rise * (1 - fall);
      box.open(clamp((t - 1.0) / 0.5, 0, 1));
      if (t > 1.5) {
        // out he comes: falls to the floor in front of the desk and bounces
        const ft = t - 1.5;
        const x = O.BOX.x; const z = O.BOX.z + 0.25 + Math.min(1, ft) * 0.65;
        let y;
        if (ft < 0.42) y = O.BOX.y + 0.75 - 4.9 * ft * ft;
        else {
          const b = (ft - 0.42) % 0.5; const n = Math.floor((ft - 0.42) / 0.5);
          const hgt = 0.45 * 0.45 ** n;
          y = O.BALL_R + Math.max(0, hgt - 4 * hgt * ((b / 0.5) - 0.5) ** 2);
          if (n !== u.bounces && n < 3) { u.bounces = n; this.audio.bounce([x, 0.2, z], 1 - n * 0.3); }
        }
        if (t > 2.8) y = Math.max(y, O.BALL_R) + clamp((t - 2.8) / 0.6, 0, 1) * (O.FLOAT - O.BALL_R);
        this.ball.root.visible = true;
        this.ball.place(x, Math.max(O.BALL_R, y), z, Math.PI, 0);
        this.ball.update(dt, 0, 0, 'ground');
        this.updateFace(dt, true);
        R.x = x; R.z = z; R.y = y;
        if (t > 3.4 && sv.state !== 'box' && sv.state !== 'unbox') { this.unbox = null; } else return;
      } else return;
    }
    // which form to draw (during a change, flicker between the two)
    let showBall = sv.form === 'ball' && !['vanish', 'outside'].includes(sv.state);
    let showMonster = sv.form === 'monster';
    if (sv.state === 'vanish') { showBall = Math.random() < Math.max(0, 1 - (this.vanishT = (this.vanishT || 0) + dt)); showMonster = false; } else this.vanishT = 0;
    if (this.flicker) {
      this.flicker.t += dt;
      const on = Math.sin(this.flicker.t * 40 + Math.random() * 3) > 0;
      showBall = on; showMonster = !on;
      this.glitch = Math.max(this.glitch, 0.8);
      if (this.flicker.t > 1.6 || (sv.form === this.flicker.to && sv.state !== 'transform')) this.flicker = null;
    }
    this.ball.root.visible = showBall;
    this.monster.root.visible = showMonster;
    box.root.visible = true;
    // the ball
    const stunned = sv.state === 'stunned';
    if (showBall) {
      const rolling = sv.roll;
      const y = rolling || stunned ? O.BALL_R : R.y;
      let pitch = 0;
      if (!rolling && !stunned) {
        // sitting on the floor, he tips his face up at whoever he's looking at
        const tgt = this.lookTarget(sv.look);
        if (tgt) pitch = clamp(Math.atan2(tgt[1] - y, Math.hypot(tgt[0] - R.x, tgt[2] - R.z)), -0.3, 0.95);
      }
      this.ball.pitch = (this.ball.pitch || 0) + (pitch - (this.ball.pitch || 0)) * Math.min(1, dt * 6);
      this.ball.place(R.x, y, R.z, R.yaw, this.ball.pitch);
      if (rolling) this.rollAngle = (this.rollAngle || 0) + (speed * dt) / O.BALL_R;
      const agitated = ['furious', 'angry'].includes(this.vMood) || sv.state === 'tantrum' || stunned ? 1 : 0;
      const landed = this.ball.update(dt, stunned ? 0 : speed, agitated, rolling ? 'roll' : 'ground', this.rollAngle || 0);
      if (landed && this.distTo([R.x, 0.3, R.z]) < 9) this.audio.bounce([R.x, 0.1, R.z], 0.22);
      this.updateFace(dt, false);
      this.ballLight.position.set(R.x, y, R.z);
      this.ballLight.color.setHex(0xffc830);
      this.ballLight.intensity = 0.25;
    } else this.ballLight.intensity = 0;
    // knocked down by the pulse pistol: he shorts out (sparks, crackling, every screen on the floor glitching)
    if (stunned && (showBall || showMonster)) {
      this.glitch = Math.max(this.glitch, 0.55);
      const f = O.lookDir(R.yaw, 0);
      const at = showMonster ? [R.x + f[0] * 0.3, 0.7, R.z + f[2] * 0.3] : [R.x, O.BALL_R, R.z];
      this.ballLight.position.set(at[0], at[1], at[2]);
      this.ballLight.color.setHex(0x9fd8ff);
      this.ballLight.intensity = Math.random() < 0.3 ? 1.5 + Math.random() * 3.5 : 0.15;
      this.crackleT = (this.crackleT || 0) - dt;
      if (this.crackleT <= 0) { this.crackleT = 0.12 + Math.random() * 0.5; if (this.distTo(at) < 25) this.audio.crackle(at); }
    }
    // the tall one
    if (showMonster) {
      const m = this.monster;
      const mode = stunned ? 'down' : sv.state === 'outside' ? 'outside' : sv.state === 'eat' ? 'eat' : 'crawl';
      m.setMode(mode);
      m.root.position.set(R.x, 0, R.z);
      m.root.rotation.y = R.yaw;
      const near = this.distTo([R.x, 1.5, R.z]);
      // far away and out of sight he doesn't need animating every frame
      this.monsterSkip = (this.monsterSkip || 0) + dt;
      if (near < 30 || this.monsterSkip > 0.1) {
        const lt = stunned ? null : this.lookTarget(sv.look);
        m.update(this.monsterSkip, {
          speed: mode === 'crawl' ? speed : 0,
          look: lt ? new T.Vector3(lt[0], lt[1], lt[2]) : null,
          burst: sv.burst,
          ceiling: mode === 'outside' ? null : O.CEIL,
          onStep: (pos, hand) => { if (near < 22) this.audio.thump([pos.x, pos.y, pos.z], hand, this.muffle([pos.x, 0.5, pos.z]), sv.burst ? 1.2 : 0.9); },
        });
        this.monsterSkip = 0;
      }
    }
    // fear
    const d = this.distTo([R.x, 1.5, R.z]);
    const night = sv.form === 'monster';
    const want = night ? clamp(1 - (d - 2) / 14, 0, 1) : sv.state === 'tantrum' || sv.roll ? 0.6 : this.favor < 25 ? 0.25 : 0;
    this.fear += (want - this.fear) * Math.min(1, dt * 2);
    this.monsterNear = night && d < 13;
  }

  /** Where someone's head is ([x, y, z]); the camera if it's you. */
  lookTarget(id) {
    if (!id) return null;
    if (id === this.ctx.me) return this.viewEye || [this.p.pos[0], O.EYE, this.p.pos[2]];
    const r = this.remotes.get(id);
    return r ? [r.cur[0], r.cur[1] + ((r.t.f & 2) ? O.CROUCH_EYE : O.EYE), r.cur[2]] : null;
  }

  updateFace(dt, fresh) {
    const f = this.ball.face;
    const [m, grit, brow] = this.faceFor();
    f.uMood.value += (m - f.uMood.value) * Math.min(1, dt * 8);
    f.uGrit.value += (grit - f.uGrit.value) * Math.min(1, dt * 8);
    f.uBrow.value += (brow - f.uBrow.value) * Math.min(1, dt * 8);
    // blinking
    this.blinkT -= dt;
    if (this.blinkT <= 0) { this.blinkT = 2 + Math.random() * 4; this.blink = 1; }
    this.blink = Math.max(0, this.blink - dt * 7);
    f.uBlink.value = this.blink > 0.5 ? (1 - this.blink) * 2 : this.blink * 2;
    // talking
    const talking = this.talking || (this.fakeTalk && this.time < this.fakeTalk) || fresh;
    this.mouthKick = Math.max(0, (this.mouthKick || 0) - dt * 6);
    const wantOpen = talking ? 0.35 + 0.4 * Math.abs(Math.sin(this.time * 13)) + this.mouthKick * 0.3 : 0;
    this.mouth += (wantOpen - this.mouth) * Math.min(1, dt * 18);
    f.uOpen.value = grit > 0.5 ? 0 : this.mouth;
    // his eyes follow you
    const cam = this.camera.position;
    const local = new this.T.Vector3(cam.x, cam.y, cam.z).sub(this.ball.root.position).applyQuaternion(this.ball.root.quaternion.clone().invert());
    const fz = Math.max(0.3, -local.z);
    f.uLook.value.set(clamp(local.x / fz, -1, 1), clamp(local.y / fz, -1, 1));
    f.uGlitch.value = this.flicker ? 1 : this.glitch * 0.5;
  }

  /** Real lights for the nearest lamps that are on; panels and signs glow; lights near the tall one flicker. */
  updateLights(dt) {
    const cam = this.camera.position;
    const R = this.vr;
    const night = this.phase === 'night';
    const cands = [];
    for (const f of this.house.fixtures) {
      let on;
      if (f.screen) on = true;
      else if (f.emergency) on = !this.power;
      else if (f.vend || f.logo) on = this.power;
      else on = this.power && Boolean(this.lightState[f.id]);
      let flick = 1;
      if (R && R.form === 'monster' && Math.hypot(f.pos.x - R.x, f.pos.z - R.z) < 6) flick *= Math.random() < 0.2 ? 0.1 : 1;
      if (on && f.restore && this.time < f.restore) flick *= Math.random() < 0.5 ? 0.1 : 1;
      if (f.screen && night) flick *= 0.85 + Math.random() * 0.15;
      for (const m of f.mats) m.mat.emissiveIntensity = on ? m.on * flick : 0;
      if (!on) { f.wasOn = false; continue; }
      if (!f.wasOn) { f.wasOn = true; f.restore = this.time + 0.35; }
      const d = f.pos.distanceTo(cam);
      if (d < (f.screen ? 7 : 20)) cands.push([d * (f.screen ? 1.6 : 1), f, flick]);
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
        if (f.screen && night) L.color.setRGB(0.95, 0.35, 0.15);
        L.distance = f.range;
        const target = f.power * c[2];
        L.intensity += (target - L.intensity) * Math.min(1, dt * 14);
      } else {
        L.intensity += (0 - L.intensity) * Math.min(1, dt * 14);
        L.userData.f = null;
      }
    }
    for (const s of this.house.exitSigns) s.emissiveIntensity = 1.6;
    if (this.house.stairLight) this.house.stairLight.mat.emissiveIntensity = night || !this.power ? 2 : 0;
    // the speakers' rings
    for (const s of this.house.speakers) { s.lit = Math.max(0, (s.lit || 0) - dt); s.mat.emissiveIntensity = s.lit > 0 ? 1.5 + Math.sin(this.time * 12) * 0.5 : 0; }
  }

  updateFlashlight(dt) {
    const T = this.T;
    const f = this.flash;
    const src = this.viewSource();
    const cam = this.camera;
    const look = new T.Vector3();
    cam.getWorldDirection(look);
    this.flashDir.lerp(look, Math.min(1, dt * (src ? 12 : 9))).normalize();
    const right = new T.Vector3().crossVectors(look, cam.up).normalize();
    const origin = cam.position.clone().addScaledVector(right, src ? 0.1 : 0.17).add(new T.Vector3(0, -0.13, 0)).addScaledVector(look, 0.42);
    f.position.copy(origin);
    f.target.position.copy(origin).addScaledVector(this.flashDir, 6);
    let on; let level = 1;
    if (src) on = Boolean(src.r.t.f & 1);
    else {
      on = this.status === 'alive' && this.p.flash;
      if (on && this.state && this.state.battery !== 'infinite') {
        this.p.battery = Math.max(0, this.p.battery - dt * BATTERY_DRAIN);
        if (this.p.battery <= 0) { this.p.flash = false; on = false; this.audio.flashlight(false); this.message('Your phone died.', 2500); }
        level = this.p.battery < 0.12 ? 0.4 + this.p.battery * 3 : 0.8 + this.p.battery * 0.2;
        if (this.p.battery < 0.1 && Math.random() < dt * 4) level *= 0.2;
      }
    }
    if (this.vr && this.vr.form === 'monster' && this.distTo([this.vr.x, 1.5, this.vr.z]) < 5 && Math.random() < dt * 6) level *= 0.2;
    if (this.dying) level = 0;
    this.flashOn = on;
    const want = on ? PHONE_POWER * level : 0;
    f.intensity += (want - f.intensity) * Math.min(1, dt * 30);
    this.lensMat.emissiveIntensity = on ? 2 * level : 0;
    this.phoneScreen.emissiveIntensity = this.status === 'alive' ? 0.25 : 0;
    this.dustMat.uniforms.cam.value.copy(cam.position);
    this.dustMat.uniforms.lp.value.copy(origin);
    this.dustMat.uniforms.ld.value.copy(this.flashDir);
    this.dustMat.uniforms.on.value = on ? level : 0;
    this.dustMat.uniforms.time.value = this.time;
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
        const d = O.lookDir(r.yaw, r.pitch);
        s.target.position.set(tip.x + d[0] * 6, tip.y + d[1] * 6, tip.z + d[2] * 6);
        s.intensity = PHONE_POWER * 0.85;
      } else s.intensity = 0;
    }
  }

  /** Clocks, screens, LEDs, cameras, the rain and the lightning. */
  updateWorld(dt) {
    const house = this.house;
    const f = this.nightFraction();
    const mins = f * 360;
    for (const c of house.clocks) {
      c.minute.rotation.z = -((mins % 60) / 60) * Math.PI * 2;
      c.hour.rotation.z = -(((mins / 60) % 12) / 12) * Math.PI * 2;
    }
    const sm = house.screenMat.uniforms;
    sm.time.value = this.time;
    const [m, grit, brow] = this.faceFor();
    sm.mood.value += (m - sm.mood.value) * Math.min(1, dt * 5);
    sm.grit.value += (grit - sm.grit.value) * Math.min(1, dt * 5);
    sm.brow.value += (brow - sm.brow.value) * Math.min(1, dt * 5);
    sm.blink.value = this.ball.face.uBlink.value;
    sm.open.value = this.ball.root.visible ? this.ball.face.uOpen.value : 0;
    sm.yellow.value += ((this.something && this.phase !== 'night' ? 1 : 0) - sm.yellow.value) * Math.min(1, dt * 3);
    this.glitch = Math.max(0, this.glitch - dt * 0.8);
    sm.glitch.value = Math.max(this.glitch, this.flicker ? 1 : 0);
    for (const l of house.leds) l.mat.uniforms.time.value = this.time;
    if (house.dock) house.dock.mat.emissiveIntensity = this.something ? 2 + Math.sin(this.time * 8) : this.power ? 1.2 : 0.4;
    house.prototype.face.uTime.value = this.time;
    // his cameras: the red light goes solid on the one watching you
    this.camTick = (this.camTick || 0) + dt;
    if (this.camTick > 0.2) {
      this.camTick = 0;
      const pts = this.status === 'alive' && !this.hide ? O.bodyPoints(this.p.pos, this.p.crouch) : [];
      for (const c of house.cams) c.sees = pts.length ? O.camSees(c.def, pts, this.sightBoxes()) : false;
    }
    for (const c of house.cams) c.led.emissiveIntensity = c.sees ? 4 : (Math.sin(this.time * 2 + c.def.x) > 0.6 ? 1.5 : 0.15);
    const L = this.lightningLevel();
    house.windowMat.uniforms.time.value = this.time;
    house.windowMat.uniforms.flash.value = L;
    house.glassMat.uniforms.flash.value = L;
    house.rain.uniforms.time.value = this.time;
    house.rain.uniforms.flash.value = L * 0.6;
    house.city.towers.uniforms.flash.value = L;
    house.city.ground.uniforms.time.value = this.time;
    house.city.ground.uniforms.flash.value = L;
    house.sky.color.setScalar(0.55 + L * 6);
    this.hemi.intensity = 0.06 + L * 0.9;
    this.storm.intensity = L * 2.6;
  }

  nightFraction() {
    if (!this.endsAt) return 0;
    const now = this.ctx.serverNow();
    return clamp((now - this.startedAt) / Math.max(1, this.nightMs), 0, 1);
  }

  updateAudio(dt) {
    const a = this.audio;
    if (!a || !a.ctx) return;
    const pos = this.viewEye || [20, 1.6, 9];
    // rain is louder near the glass
    const dw = Math.min(pos[0], pos[2], O.W - pos[0], O.D - pos[2]);
    const R = this.vr;
    const sv = this.v;
    const monster = sv && sv.form === 'monster' && this.monster.root.visible;
    const headPos = R ? [R.x, monster ? 1.7 : R.y, R.z] : null;
    const songOn = (monster && sv.song && this.distTo(headPos) < 30) || (this.ballSong && performance.now() < this.ballSong.until);
    const songPos = monster ? headPos : this.ballSong && this.ballSong.pos ? this.ballSong.pos : this.camera.position.toArray();
    a.update(dt, {
      power: this.power,
      rain: clamp(1 - dw / 5, 0, 1),
      fear: this.status === 'alive' ? this.fear : 0,
      dread: monster ? clamp(this.fear * 1.2, 0, 1) : 0.08,
      breath: this.status === 'alive' ? Math.max(1 - this.p.stamina, this.fear * 0.7) : 0,
      fan: this.power ? clamp(1 - this.distTo([22.6, 1.2, 12]) / 9, 0, 1) * 0.12 : 0.02,
      fanPos: [22.6, 1.2, 12],
      wind: Boolean(this.brokenPane), windPos: this.brokenPane,
      hum: Boolean(R && sv && sv.form === 'ball' && this.ball.root.visible && this.distTo(headPos) < 6),
      humPos: headPos,
      monster: Boolean(monster && this.distTo(headPos) < 14), monsterPos: headPos,
      song: { on: songOn, pos: songPos, muffle: monster ? this.muffle(headPos) : 0, gain: monster ? 1 : 0.6 },
    });
    // the building settling, a printer starting by itself
    this.cues.creak -= dt;
    if (this.cues.creak <= 0) {
      this.cues.creak = 9 + Math.random() * 16;
      const ang = Math.random() * Math.PI * 2;
      const p2 = [pos[0] + Math.cos(ang) * 6, 2.5, pos[2] + Math.sin(ang) * 6];
      if (Math.random() < 0.5) a.noise({ buf: 'pink', freq: 250, Q: 4, gain: 0.15, dur: 0.5, pos: p2, muffle: 0.4 });
      else a.noise({ type: 'bandpass', freq: 1800, Q: 2, gain: 0.05, dur: 1.4, attack: 0.3, pos: [23.0, 1, 0.55], muffle: this.muffle([23.0, 1, 0.55]) });
    }
    // knocking: before three he knocks on a shut door between you
    this.cues.knock -= dt;
    if (R && sv && sv.form === 'ball' && this.cues.knock <= 0 && this.status === 'alive' && this.favor < 40) {
      for (const d of O.DOORS) {
        if (this.doorState[d.id] || d.locked) continue;
        const c = this.doorCenter(d.id);
        if (this.distTo(c) < 4 && Math.hypot(R.x - c[0], R.z - c[2]) < 2.5 && this.muffle([R.x, 1.4, R.z]) > 0) {
          a.knock(c, 3, 0.3);
          this.cues.knock = 25 + Math.random() * 15;
          break;
        }
      }
    }
  }

  // =================================================================== HUD
  updateHudNow() {
    const n = Object.values(this.cores).filter((on) => !on).length;
    this.el.cores.replaceChildren(this.h('span', `🔌 ${Math.min(n, this.coresNeed)} / ${this.coresNeed} cores`), this.exitOpen ? this.h('span.vy-cores-open', ' · the stairwell is open') : '');
    this.el.cores.classList.toggle('done', this.exitOpen);
  }

  updateHud(dt) {
    const f = this.nightFraction();
    this.setText(this.el.clock.firstChild, clockText(f));
    let count = '';
    if (this.phase !== 'night' && this.state) {
      const left = Math.max(0, (this.state.comesHour || 3) * 60 - f * 360);
      count = left > 0 ? `Something is coming · ${Math.floor(left / 60)}h ${String(Math.floor(left % 60)).padStart(2, '0')}m` : 'Something is coming';
    } else if (this.phase === 'night') count = 'It\'s here.';
    this.setText(this.el.clock.lastChild, count);
    const alive = this.status === 'alive' && !this.dying;
    this.el.battery.style.display = alive ? '' : 'none';
    const infinite = this.state && this.state.battery === 'infinite';
    this.el.battery.querySelector('.vy-bat-fill').style.width = `${Math.round((infinite ? 1 : this.p.battery) * 100)}%`;
    this.el.battery.classList.toggle('low', !infinite && this.p.battery < 0.2);
    this.el.battery.classList.toggle('off', !this.flashOn);
    this.el.stamina.classList.toggle('on', alive && this.p.stamina < 0.98);
    this.el.stamina.firstChild.style.width = `${Math.round(this.p.stamina * 100)}%`;
    this.el.rec.classList.toggle('on', alive && this.camOn);
    this.el.nearby.classList.toggle('on', alive && this.monsterNear);
    // the pistol, and how long he's down for
    this.el.gun.classList.toggle('on', alive && this.gun === 'loaded');
    const stunLeft = this.v && this.v.state === 'stunned' && this.v.stunUntil ? Math.ceil((this.v.stunUntil - this.ctx.serverNow()) / 1000) : 0;
    this.el.stun.classList.toggle('on', stunLeft > 0 && !this.dying);
    if (stunLeft > 0) this.setText(this.el.stun, `⚡ He's down · ${stunLeft}`);
    // how much he likes you
    this.el.friend.style.display = alive && this.phase !== 'night' ? '' : 'none';
    const fill = this.el.friend.querySelector('.vy-friend-fill');
    fill.style.width = `${Math.round(this.favor)}%`;
    fill.style.background = this.favor > 60 ? '#f2c40c' : this.favor > 35 ? '#d9a21a' : this.favor > 15 ? '#d0601a' : '#c0281a';
    this.drawFriendFace();
    // "I came back for you"
    const hunted = this.v && this.v.form === 'monster' && ['hunt', 'search', 'guard', 'lurk', 'enter'].includes(this.v.state) && this.v.look === this.ctx.me && this.status === 'alive' && !(this.state && this.state.me && this.state.me.cameBack) && this.vr && this.distTo([this.vr.x, 1.5, this.vr.z]) < 10;
    this.el.back.classList.toggle('on', Boolean(hunted));
    if (hunted) this.setText(this.el.back, this.touch ? 'Turn round, walk back to him, tap 🫂' : 'Stop running. Turn round, walk back to him, press R');
    // the question timer
    if (this.question) {
      const left = clamp((this.question.until - this.ctx.serverNow()) / 12000, 0, 1);
      const bar = this.el.ask.querySelector('.vy-ask-fill');
      if (bar) bar.style.width = `${left * 100}%`;
    }
    // interaction prompt
    this.target = alive && this.active && !this.hide && !this.talkOpen ? this.pickTarget() : null;
    let prompt = '';
    const t = this.target;
    const key = this.touch ? '✋' : 'E';
    if (t) {
      if (t.kind === 'door') {
        const d = O.DOOR[t.id];
        prompt = this.broken[t.id] ? 'Torn off its hinges' : `${key} · ${this.doorState[t.id] ? 'Close' : 'Open'} the ${d && d.name ? d.name : 'door'}`;
      } else if (t.kind === 'switch') prompt = `${key} · Light switch`;
      else if (t.kind === 'hide') prompt = `${key} · Hide in the ${O.HIDE[t.id].name}`;
      else if (t.kind === 'item') prompt = `${key} · ${t.itemKind === 'note' ? 'Read the note' : t.itemKind === 'gun' ? 'Take the pulse pistol (one shot)' : 'Take the phone battery'}`;
      else if (t.kind === 'box') prompt = `${key} · Open the parcel`;
      else if (t.kind === 'elevator') prompt = `${key} · Call the elevator`;
      else if (t.kind === 'core') prompt = this.cores[t.id] ? `Hold ${key} · Shut down the ${O.CORE[t.id].name}` : `The ${O.CORE[t.id].name} is dark`;
    }
    if (this.hide && alive) prompt = `${key} · Get out`;
    if (this.el.prompt.textContent !== prompt) this.el.prompt.textContent = prompt;
    this.el.prompt.classList.toggle('on', Boolean(prompt));
    this.el.dot.classList.toggle('on', Boolean(prompt));
    // holding a core: the ring fills
    if (this.holding) {
      const p = clamp((performance.now() - this.holding.t0) / this.holding.dur, 0, 1);
      this.el.ring.style.setProperty('--p', `${p * 360}deg`);
      this.el.ring.classList.add('on');
      this.strainT = (this.strainT || 0) - dt;
      if (this.strainT <= 0) { this.strainT = 0.15; const c = this.house.cores.get(this.holding.id); if (c) this.audio.strain(c.pos.toArray(), p); }
      if (!this.keys.has('KeyE') && !this.touchHold && !this.mouseHeld()) this.releaseCore();
    } else this.el.ring.classList.remove('on');
  }

  mouseHeld() { return this.coreKey && this.mouseDown; }

  /** The little face next to the friendship bar: how he looks at you right now. */
  drawFriendFace() {
    const g = this.faceCanvas.getContext('2d');
    const key = `${Math.round(this.favor / 5)}|${this.phase}`;
    if (key === this.faceKey) return;
    this.faceKey = key;
    const s = 64; const c = s / 2; const r = 28;
    g.clearRect(0, 0, s, s);
    g.fillStyle = '#f2c40c'; g.beginPath(); g.arc(c, c, r, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#111';
    g.beginPath(); g.ellipse(c - r * 0.2, c - r * 0.18, r * 0.06, r * 0.12, 0, 0, Math.PI * 2); g.ellipse(c + r * 0.2, c - r * 0.18, r * 0.06, r * 0.12, 0, 0, Math.PI * 2); g.fill();
    g.strokeStyle = '#111'; g.lineWidth = 2.4; g.lineCap = 'round';
    const f = this.favor;
    g.beginPath();
    if (f >= 42) { g.moveTo(c - r * 0.6, c + r * 0.05); g.quadraticCurveTo(c, c + r * (0.2 + (f - 42) / 100), c + r * 0.6, c + r * 0.05); } else if (f >= 28) { g.moveTo(c - r * 0.42, c + r * 0.32); g.lineTo(c + r * 0.42, c + r * 0.32); } else if (f >= 12) {
      g.moveTo(c - r * 0.7, c + r * 0.08); g.quadraticCurveTo(c, c + r * 0.75, c + r * 0.7, c + r * 0.08); g.quadraticCurveTo(c, c + r * 0.3, c - r * 0.7, c + r * 0.08);
      g.fillStyle = '#eee'; g.fill(); g.stroke();
      g.beginPath(); for (let i = -2; i <= 2; i++) { g.moveTo(c + i * r * 0.22, c + r * 0.15); g.lineTo(c + i * r * 0.22, c + r * 0.55); }
    } else { g.moveTo(c - r * 0.4, c + r * 0.45); g.quadraticCurveTo(c, c + r * 0.1, c + r * 0.4, c + r * 0.45); }
    g.stroke();
    if (f < 28) { g.beginPath(); g.moveTo(c - r * 0.42, c - r * 0.48); g.lineTo(c - r * 0.1, c - r * 0.36); g.moveTo(c + r * 0.42, c - r * 0.48); g.lineTo(c + r * 0.1, c - r * 0.36); g.stroke(); }
  }

  renderList() {
    const h = this.h;
    const room = this.ctx.room();
    const rows = (room ? room.participantIds || [] : []).map((id) => {
      const st = id === this.ctx.me ? this.status : (this.remotes.get(id) && this.remotes.get(id).t.s) || 'alive';
      const label = { alive: 'still here', taken: 'decided to go home', escaped: 'got out', dawn: 'still here at 6 AM', gone: 'left' }[st] || st;
      return h(`div.vy-list-row.${st}`, h('span', this.nameOf(id)), h('span.vy-list-st', label));
    });
    const n = Object.values(this.cores).filter((on) => !on).length;
    this.el.list.replaceChildren(h('div.vy-list-title', `🔌 ${Math.min(n, this.coresNeed)} / ${this.coresNeed} cores down`), ...rows);
  }

  // =============================================================== network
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
    const knob = h('div.vy-stick-knob');
    const stick = h('div.vy-stick', knob);
    const btn = (label, cls, down, up) => {
      const b = h(`button.vy-tbtn.${cls}`, { type: 'button' }, label);
      b.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); down(b); });
      if (up) { b.addEventListener('pointerup', () => up(b)); b.addEventListener('pointercancel', () => up(b)); }
      return b;
    };
    const use = btn('✋', 'use', () => { if (this.readOpen) this.closeRead(); else if (this.status !== 'alive') this.nextSpectate(); else { this.touchHold = true; this.interact(true); } }, () => { this.touchHold = false; this.releaseCore(); });
    const light = btn('📱', 'light', () => this.toggleFlash());
    const run = btn('🏃', 'run', (b) => { this.touchRun = !this.touchRun; b.classList.toggle('on', this.touchRun); });
    const crouch = btn('⬇', 'crouch', (b) => { this.p.crouch = !this.p.crouch; b.classList.toggle('on', this.p.crouch); });
    const talk = btn('💬', 'talkb', () => this.openTalk());
    const ask = btn('❓', 'askb', () => this.toggleQuick());
    const back = btn('🫂', 'backb', () => this.sendTalk(CAME_BACK_LINE));
    const pause = btn('⏸', 'pause', () => { this.touchPlaying = false; this.showStart(true); });
    const fireB = btn('⚡', 'fireb', () => this.fire());
    const ui = h('div.vy-touch', stick, use, light, run, crouch, talk, ask, back, fireB, pause);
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
    this.touchUi = { update: () => { ui.style.display = this.touchPlaying && !this.dying ? '' : 'none'; back.style.display = this.el.back.classList.contains('on') ? '' : 'none'; fireB.style.display = this.gun === 'loaded' ? '' : 'none'; } };
  }

  // =============================================================== cleanup
  destroy() {
    this.destroyed = true;
    cancelAnimationFrame(this.raf);
    window.removeEventListener('keydown', this.onKeyDown, true);
    window.removeEventListener('keyup', this.onKeyUp, true);
    document.removeEventListener('mousemove', this.onMouseMove);
    document.removeEventListener('mousedown', this.onMouseDown);
    document.removeEventListener('mouseup', this.onMouseUp);
    document.removeEventListener('pointerlockchange', this.onLock);
    document.removeEventListener('fullscreenchange', this.onResize);
    document.removeEventListener('visibilitychange', this.onVisibility);
    if (document.pointerLockElement === this.canvas) document.exitPointerLock();
    if (this.ro) this.ro.disconnect();
    clearTimeout(this.msgTimer);
    clearTimeout(this.readTimer);
    clearTimeout(this.phoneTimer);
    this.voice.stop();
    this.ears.stop();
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

function smoothstep(t) { return t * t * (3 - 2 * t); }
