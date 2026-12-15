// Run from Verity — the flamethrower in the browser (mixed into the game: `this` is the game). The server decides what
// burns (server/games/runfromverity/flame.js); this draws it, plays it and holds the trigger.
//
// Each stream (yours, and anyone else's whose snap says fl) is particles out of the nozzle toward where they're looking
// (their axis lagging a swing a little: guns.js flameSteer, as on the server), each one flying on with its own speed, so
// a swing bends the stream like a liquid: a white-yellow core near the nozzle, orange and then red further out, rising
// as it cools, sparks and embers, curling smoke off the end. Where it meets a wall, the floor, a block, an object or him
// it splashes and spreads along it, and leaves a scorch mark that fades. A "whoomp" when it lights, and when it's let go
// the stream breaks off and the last of it drifts and burns out. One real light (made at load, kept at 0: a light more
// or less would recompile every shader) flickers on the nearest stream; the screen's edges warm while yours is going;
// the nozzle's ring glows hot and the gun shakes. Fun mode: rainbow bubbles, glitter and confetti, a party blower, no
// scorch marks.
//
// Speed: four pools of pooled sprites (engine/mapfx.js sprites: instanced quads, one draw call each), made before the
// warm-up compile, so nothing compiles mid-round; how many by the graphics preset (BUDGET), shared between every stream.
// The fire itself is alpha-blended with bright (HDR) colours rather than added on: added on, over a lit wall or your
// flashlight's spot it just turned into the wall; this way it's orange over anything, and the bloom still glows.

import * as M from './engine/maze.js';
import { flameSteer, flameRadius, bodyParts } from './engine/guns.js';
import { INFECT } from './engine/events.js';
import { typeOf } from './engine/vtypes.js';
import { sprites } from './engine/mapfx.js';

/** Fire particles for every stream together, by the graphics preset. */
const BUDGET = { high: 760, medium: 540, low: 340, lowpower: 220 };
const SPARKS = 420; const SMOKE = 150; const SCORCH = 40; // (sparks: the embers, and the white-hot core near the nozzle)
const SPEED = 12.5; // m/s out of the nozzle
const SCORCH_MS = 7000;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lookDir = (yaw, pitch = 0) => [-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)];
const rnd = Math.random;

/** The colours along the stream (0: at the nozzle … 1: its end), HDR for the bloom. Normal and blue (the ★ upgrade). */
const HEAT = {
  orange: [[0, [1.8, 1.3, 0.55]], [0.06, [1.8, 0.75, 0.1]], [0.22, [1.6, 0.38, 0.02]], [0.55, [1.1, 0.14, 0.01]], [1, [0.42, 0.04, 0.01]]],
  blue: [[0, [1.4, 1.7, 2.0]], [0.12, [0.45, 1.0, 2.1]], [0.35, [0.25, 0.5, 1.8]], [0.7, [0.45, 0.22, 1.0]], [1, [0.3, 0.1, 0.35]]],
  // the Frostbite skin (looks only): white with a pale ice-cyan, nothing like the ★ blue's deep blue and violet (that
  // one hits harder, so "blue" has to keep meaning it); with the ★ blue too, a white core and still that blue
  ice: [[0, [1.9, 2.1, 2.2]], [0.12, [1.25, 1.85, 2.0]], [0.35, [0.7, 1.45, 1.6]], [0.65, [0.45, 0.95, 1.08]], [1, [0.3, 0.42, 0.48]]],
  iceblue: [[0, [1.9, 2.0, 2.2]], [0.12, [0.8, 1.5, 2.3]], [0.35, [0.25, 0.55, 2.1]], [0.7, [0.45, 0.28, 1.2]], [1, [0.32, 0.18, 0.45]]],
};
const RAMP = (blue, frost) => (frost ? (blue ? 'iceblue' : 'ice') : blue ? 'blue' : 'orange');
const FLAKES = 160; // (the Frostbite skin's snowflakes)
function heatCol(ramp, t, out) {
  const R = HEAT[ramp];
  for (let i = 1; i < R.length; i++) {
    if (t <= R[i][0] || i === R.length - 1) {
      const [t0, a] = R[i - 1]; const [t1, b] = R[i]; const k = clamp((t - t0) / Math.max(1e-3, t1 - t0), 0, 1);
      out[0] = a[0] + (b[0] - a[0]) * k; out[1] = a[1] + (b[1] - a[1]) * k; out[2] = a[2] + (b[2] - a[2]) * k;
      return out;
    }
  }
  return out;
}
/** A rainbow colour (Fun mode's bubbles and confetti) for h 0…1. */
function rainbow(h, out, v = 1) {
  const f = (n) => { const k = (n + h * 6) % 6; return v * (1 - Math.max(0, Math.min(k, 4 - k, 1)) * 0.75); };
  out[0] = f(5); out[1] = f(3); out[2] = f(1);
  return out;
}

/** Soft textures, painted once: the flame's blob, smoke, a scorch mark, a bubble, a bit of confetti. */
function paint(T, kind) {
  if (kind === 'flame') return paintFlame(T);
  const n = 64; const c = document.createElement('canvas'); c.width = c.height = n;
  const g = c.getContext('2d');
  let s = { flame: 11, smoke: 23, scorch: 37, bubble: 5, confetti: 3 }[kind] || 1;
  const r = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  const blob = (x, y, rad, a, col = '255,255,255') => { const gr = g.createRadialGradient(x, y, 0, x, y, rad); gr.addColorStop(0, `rgba(${col},${a})`); gr.addColorStop(1, `rgba(${col},0)`); g.fillStyle = gr; g.fillRect(0, 0, n, n); };
  if (kind === 'smoke') { for (let i = 0; i < 14; i++) blob(16 + r() * 32, 16 + r() * 32, 10 + r() * 14, 0.22); }
  else if (kind === 'scorch') { for (let i = 0; i < 12; i++) blob(18 + r() * 28, 18 + r() * 28, 8 + r() * 16, 0.3, '0,0,0'); }
  else if (kind === 'bubble') {
    const gr = g.createRadialGradient(32, 32, 18, 32, 32, 30); gr.addColorStop(0, 'rgba(255,255,255,0.08)'); gr.addColorStop(0.75, 'rgba(255,255,255,0.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.beginPath(); g.arc(32, 32, 30, 0, Math.PI * 2); g.fill();
    blob(23, 21, 7, 0.9);
  } else if (kind === 'confetti') { g.fillStyle = '#fff'; g.beginPath(); g.roundRect(14, 22, 36, 20, 4); g.fill(); }
  else if (kind === 'flake') {
    g.strokeStyle = '#fff'; g.lineWidth = 4; g.lineCap = 'round';
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2; const x = Math.cos(a); const y = Math.sin(a);
      g.beginPath(); g.moveTo(32, 32); g.lineTo(32 + x * 27, 32 + y * 27);
      for (const side of [-0.8, 0.8]) { g.moveTo(32 + x * 16, 32 + y * 16); g.lineTo(32 + x * 16 + Math.cos(a + side) * 9, 32 + y * 16 + Math.sin(a + side) * 9); }
      g.stroke();
    }
  }
  const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace;
  return t;
}

/**
 * A wisp of flame: turbulent value noise (a few octaves) under a soft round falloff, its contrast pushed so it breaks
 * into licks and holes; overlapping and turning, they make the fire's turbulence.
 */
function paintFlame(T) {
  const n = 96; const c = document.createElement('canvas'); c.width = c.height = n;
  const g = c.getContext('2d'); const img = g.createImageData(n, n);
  const hash = (x, y) => { const h = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return h - Math.floor(h); };
  const noise = (x, y) => {
    const xi = Math.floor(x); const yi = Math.floor(y); const xf = x - xi; const yf = y - yi;
    const u = xf * xf * (3 - 2 * xf); const v = yf * yf * (3 - 2 * yf);
    const a = hash(xi, yi); const b = hash(xi + 1, yi); const cc = hash(xi, yi + 1); const d = hash(xi + 1, yi + 1);
    return a + (b - a) * u + (cc - a) * v + (a - b - cc + d) * u * v;
  };
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const dx = (x - n / 2) / (n / 2); const dy = (y - n / 2) / (n / 2); const r = Math.hypot(dx, dy * 0.9);
      let f = 0; let amp = 0.5; let fr = 3;
      for (let o = 0; o < 4; o++) { f += noise(x / n * fr + 7, y / n * fr + 3) * amp; amp *= 0.5; fr *= 2.1; }
      const fall = Math.max(0, 1 - r); const core = fall * fall * (3 - 2 * fall);
      const a = Math.max(0, Math.min(1, (core * (0.35 + f) - 0.18) * 1.8));
      const i = (y * n + x) * 4;
      img.data[i] = 255; img.data[i + 1] = 255; img.data[i + 2] = 255; img.data[i + 3] = Math.round(a * 255);
    }
  }
  g.putImageData(img, 0, 0);
  const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace;
  return t;
}

/** A pool of particles (struct of arrays). */
function pool(n) {
  return { n, count: 0, shown: true, x: new Float32Array(n), y: new Float32Array(n), z: new Float32Array(n), vx: new Float32Array(n), vy: new Float32Array(n), vz: new Float32Array(n), age: new Float32Array(n), life: new Float32Array(n), go: new Float32Array(n), stop: new Float32Array(n), size: new Float32Array(n), seed: new Float32Array(n), kind: new Uint8Array(n), blue: new Uint8Array(n), frost: new Uint8Array(n), live: new Uint8Array(n), next: 0, alive: 0 };
}
/** A free slot (the oldest if none). */
function take(P) {
  for (let k = 0; k < P.n; k++) { const i = (P.next + k) % P.n; if (!P.live[i]) { P.next = (i + 1) % P.n; P.count++; return i; } }
  const i = P.next; P.next = (i + 1) % P.n; return i;
}
/**
 * A pool with nothing alive costs nothing: one last pass hides what was left, then it isn't looked at or drawn (its mesh
 * hidden: visibility doesn't recompile anything) till take() hands out a slot again. Returns whether to run it.
 */
function awake(P, sp) {
  if (P.count > 0) { sp.mesh.visible = true; P.shown = true; return true; }
  if (!P.shown) return false;
  P.shown = false; sp.mesh.visible = false;
  return true; // (this frame: hide the last of them, once)
}

export const FlameFxMixin = {
  /** At load, before the warm-up compile (client.js build): the pools, the light, the screen's warm edges. */
  flameSetup() {
    const T = this.T;
    this.flameTex = { flame: paint(T, 'flame'), smoke: paint(T, 'smoke'), scorch: paint(T, 'scorch'), bubble: paint(T, 'bubble'), confetti: paint(T, 'confetti'), flake: paint(T, 'flake'), dot: this.lib.dot() };
    const n = BUDGET.high;
    this.flameFire = sprites(T, this.U, this.flameTex.flame, n, { blend: 'normal', lit: false, order: 7 }); // (not added on: over a bright wall that would just be the wall)
    this.flameSpark = sprites(T, this.U, this.flameTex.dot, SPARKS, { blend: 'add', lit: false, order: 8 });
    this.flameSmoke = sprites(T, this.U, this.flameTex.smoke, SMOKE, { blend: 'normal', lit: true, order: 6 });
    this.flameScorch = sprites(T, this.U, this.flameTex.scorch, SCORCH, { flat: true, lit: true, blend: 'normal', order: 1 });
    this.flameFlake = sprites(T, this.U, this.flameTex.flake, FLAKES, { blend: 'add', lit: false, order: 9 });
    for (const sp of [this.flameFire, this.flameSpark, this.flameSmoke, this.flameScorch, this.flameFlake]) this.scene.add(sp.mesh);
    this.flameP = { fire: pool(n), spark: pool(SPARKS), smoke: pool(SMOKE), flake: pool(FLAKES) };
    this.scorches = { at: new Float32Array(SCORCH * 8), live: new Uint8Array(SCORCH), next: 0 };
    this.flames = new Map(); // id → a stream: { id, mine, on, at, offAt, d, blue, acc, loop, eye, far }
    this.flameLight = new T.PointLight(0xff8a3a, 0, 9, 2);
    this.scene.add(this.flameLight);
    const heat = document.createElement('div'); heat.className = 'rv-heat'; (this.wrap || this.root).appendChild(heat);
    this.flameHeatEl = heat; this.flameHeatK = 0;
    this.flameTmp = [0, 0, 0]; this.flameCol = [0, 0, 0];
    this.flameHitAcc = { dmg: 0, at: 0, kind: '', part: '', killed: [], dis: false, soundAt: 0 };
  },

  /** Is your own flamethrower going (as far as this browser knows)? */
  myFlame() { const S = this.flames && this.flames.get(this.ctx.me); return Boolean(S && S.on); },

  /**
   * The trigger (hider.js): down starts it (if there's fuel), up stops it. The server says for sure (the 'flame' event),
   * but your browser shows it at once.
   */
  flameTrigger(down) {
    const me = this.ctx.me; const now = this.ctx.serverNow();
    const g = this.myGun();
    if (g.mode !== 'flame') return;
    if (!down) { if (this.myFlame()) { this.ctx.send('flame', { on: 0 }); this.flameOff(me, 'let go'); } return; }
    if (this.myFlame() || this.status !== 'alive' || this.dying) return;
    if (this.terrorUntil > now || now < (this.dazedUntil || 0) || this.ride || this.shieldOn() || this.inParcel() || this.hackOpen || (this.mine && this.mine.obj)) return;
    if (this.reloadUntil > now) return;
    const me2 = this.mine || {};
    if ((me2.ammo ?? 0) <= 0) {
      if (now - (this.dryAt || 0) > 400) { this.dryAt = now; if (this.audio) this.audio.flameDry(); }
      if ((me2.reserve ?? 0) > 0) this.reload(); else this.message('Out of fuel.', 1400);
      this.trigger = false;
      return;
    }
    this.ctx.send('flame', { on: 1 }); this.warAttacked();
    this.flameOn(me, { blue: g.blue ? 1 : 0 });
    this.fuelT = 0;
  },

  /** Stop yours, whatever the reason (the mouse let go, the tab hidden, swatted, a swap…). */
  flameStopMine(why = 'stopped') {
    if (!this.flames || !this.myFlame()) return;
    this.ctx.send('flame', { on: 0 });
    this.flameOff(this.ctx.me, why);
    this.trigger = false;
  },

  /** A stream lights (id: whose). */
  flameOn(id, p = {}) {
    const mine = id === this.ctx.me;
    let S = this.flames.get(id);
    if (S && S.on) { S.blue = p.blue ? 1 : S.blue; return; }
    const src = this.flameSource(id);
    if (!src) return;
    // (the Frostbite skin: as the gun you see it coming out of is painted)
    const rifle = mine ? this.gunView.rifle : this.remotes.get(id).fig.rifle;
    S = { id, mine, on: true, at: this.time, offAt: 0, d: src.dir.slice(), blue: p.blue ? 1 : 0, frost: p.sk || rifle.skin === 'frost' ? 1 : 0, acc: 0, loop: null, eye: src.eye, far: 3 };
    this.flames.set(id, S);
    // the whoomp: a puff of fire round the nozzle, a flash of light, the sound
    for (let k = 0; k < 26; k++) this.flameEmit(S, src, 0.18 + rnd() * 0.25, true);
    this.flameFlash = 1;
    if (this.audio) {
      const pos = mine ? null : src.nozzle;
      this.audio.flameIgnite(pos, mine ? 0 : this.muffle(src.nozzle));
      S.loop = this.audio.flameLoop(pos);
    }
  },

  /** A stream stops: it breaks off, the last of it drifts and burns out (and a sputter). */
  flameOff(id, why = '') {
    const S = this.flames.get(id);
    if (!S || !S.on) return;
    S.on = false; S.offAt = this.time;
    if (S.loop) { S.loop.stop(); S.loop = null; }
    const src = this.flameSource(id);
    if (this.audio && src) { if (why === 'empty') this.audio.flameDry(S.mine ? null : src.nozzle, S.mine ? 0 : this.muffle(src.nozzle)); this.audio.flameSputter(S.mine ? null : src.nozzle, S.mine ? 0 : this.muffle(src.nozzle)); }
  },

  /**
   * Where someone's stream comes from and where it's going: { nozzle, eye, dir } (dir: from the nozzle to where they
   * aim, so it meets what's in the middle of their view). Yours: your gun's nozzle; theirs: their figure's.
   */
  flameSource(id) {
    const mine = id === this.ctx.me;
    if (mine) {
      if (!this.gunView || !this.gunView.rifle || this.gunView.id !== 'flamer') return null;
      const nozzle = this.worldOf(this.gunView.rifle.muzzle).slice();
      const cam = this.camera.position;
      return { nozzle, eye: [cam.x, cam.y, cam.z], dir: lookDir(this.viewYaw ?? this.p.yaw, this.viewPitch ?? this.p.pitch), mine };
    }
    const r = this.remotes.get(id);
    if (!r || !r.fig.rifle || r.fig.rifle.id !== 'flamer' || !(r.t && ['alive', 'grabbed'].includes(r.t.s))) return null; // (not root.visible: the one you're watching has theirs hidden, and still sprays)
    const nozzle = this.worldOf(r.fig.rifle.muzzle).slice();
    return { nozzle, eye: [r.cur[0], (r.t.f & 2 ? M.CROUCH_EYE : M.EYE) - 0.16, r.cur[2]], dir: lookDir(r.yaw, r.pitch), mine: false };
  },

  /** One fire particle out of the nozzle (puff: the whoomp's, slower and every way). */
  flameEmit(S, src, size = 0.08, puff = false) {
    const P = this.flameP.fire; const i = take(P);
    const g = this.myGun && S.mine ? this.myGun() : null;
    const cone = (g && g.cone) || [0.12, 0.11];
    const d = S.d;
    // across the stream: two axes
    const ax = Math.abs(d[1]) > 0.95 ? [1, 0, 0] : [d[2], 0, -d[0]]; const al = Math.hypot(ax[0], ax[1], ax[2]) || 1;
    const u = [ax[0] / al, ax[1] / al, ax[2] / al]; const w = [d[1] * u[2] - d[2] * u[1], d[2] * u[0] - d[0] * u[2], d[0] * u[1] - d[1] * u[0]];
    const a = rnd() * Math.PI * 2; const sp = puff ? 2 + rnd() * 3 : SPEED * cone[1] * 0.85 * Math.sqrt(rnd());
    const fwd = puff ? 3 + rnd() * 3 : SPEED * (0.86 + rnd() * 0.22);
    P.x[i] = src.nozzle[0] + (rnd() - 0.5) * 0.03; P.y[i] = src.nozzle[1] + (rnd() - 0.5) * 0.03; P.z[i] = src.nozzle[2] + (rnd() - 0.5) * 0.03;
    P.vx[i] = d[0] * fwd + (u[0] * Math.cos(a) + w[0] * Math.sin(a)) * sp;
    P.vy[i] = d[1] * fwd + (u[1] * Math.cos(a) + w[1] * Math.sin(a)) * sp;
    P.vz[i] = d[2] * fwd + (u[2] * Math.cos(a) + w[2] * Math.sin(a)) * sp;
    P.age[i] = 0; P.life[i] = puff ? 0.3 + rnd() * 0.15 : 0.5 + rnd() * 0.22; P.go[i] = 0; P.stop[i] = puff ? 99 : S.far + rnd() * 0.3;
    P.size[i] = size; P.seed[i] = rnd(); P.kind[i] = puff ? 3 : 0; P.blue[i] = S.blue; P.frost[i] = S.frost || 0; P.live[i] = 1;
  },

  /** A spark or an ember (kind 0), or a bit of the white-hot core (kind 1). */
  spark(x, y, z, vx, vy, vz, life, blue = 0, kind = 0, frost = 0) {
    const P = this.flameP.spark; const i = take(P);
    P.x[i] = x; P.y[i] = y; P.z[i] = z; P.vx[i] = vx; P.vy[i] = vy; P.vz[i] = vz; P.age[i] = 0; P.life[i] = life; P.seed[i] = rnd(); P.blue[i] = blue; P.frost[i] = frost; P.live[i] = 1; P.kind[i] = kind;
  },

  /** A snowflake off the Frostbite skin's stream: it drifts, tumbles and melts away. */
  flake(x, y, z, vx, vy, vz) {
    const P = this.flameP.flake; const i = take(P);
    P.x[i] = x; P.y[i] = y; P.z[i] = z; P.vx[i] = vx; P.vy[i] = vy; P.vz[i] = vz; P.age[i] = 0; P.life[i] = 0.7 + rnd() * 0.8; P.seed[i] = rnd(); P.size[i] = 0.05 + rnd() * 0.08; P.live[i] = 1;
  },

  smoke(x, y, z, size = 0.35, frost = 0) {
    const P = this.flameP.smoke; const i = take(P);
    P.frost[i] = frost;
    P.x[i] = x; P.y[i] = y; P.z[i] = z; P.vx[i] = (rnd() - 0.5) * 0.4; P.vy[i] = 0.5 + rnd() * 0.5; P.vz[i] = (rnd() - 0.5) * 0.4;
    P.age[i] = 0; P.life[i] = 1.5 + rnd() * 1.1; P.size[i] = size; P.seed[i] = rnd(); P.live[i] = 1;
  },

  /** A scorch mark where it splashed: on the floor (flat), or on a wall (n: which way the wall faces). Not in Fun mode. */
  scorch(x, y, z, n = null) {
    if (this.fun) return;
    const S = this.scorches; const i = S.next; S.next = (S.next + 1) % SCORCH;
    const o = i * 8;
    S.at[o] = x; S.at[o + 1] = y; S.at[o + 2] = z; S.at[o + 3] = n ? n[0] : 0; S.at[o + 4] = n ? n[2] : 0; S.at[o + 5] = n ? 1 : 0; S.at[o + 6] = this.time; S.at[o + 7] = 0.45 + rnd() * 0.5;
    S.live[i] = 1;
  },

  /** The server's word on the flamethrowers ('flame', 'burning', 'flameHearts'). */
  onFlameEvent(type, p) {
    if (!this.flames) return;
    const me = this.ctx.me;
    if (type === 'flame') {
      if (p.id === me) {
        // (yours: your browser started and stopped it already. The server's own stops (empty, swatted, a swap…) count;
        // an echo of a press or a let-go of yours that's been overtaken by the next one doesn't)
        if (p.on) { if (this.myFlame() && p.blue) this.flames.get(me).blue = 1; else if (!this.myFlame() && this.trigger) this.flameOn(me, p); }
        else if (p.why !== 'let go') { this.flameOff(me, p.why); this.trigger = false; }
        return;
      }
      if (p.on) this.flameOn(p.id, p); else this.flameOff(p.id, p.why);
      return;
    }
    if (type === 'burning') {
      const H = this.hOf ? this.hOf(p.vi) : null;
      if (H) { H.burn = p.until ? { until: p.until, parts: p.parts || [], blue: p.blue ? 1 : 0 } : null; }
      return;
    }
    if (type === 'flameHearts') {
      if (this.heartBurst) this.heartBurst(p.at); // (Lovity: her hearts, puffing out of the fire: typefx.js)
    }
  },

  /** A tick of the fire on him (the hit event, gun 'flamer'): the marker and the sound, a few times a second, not ten. */
  flameHitGate(p) {
    const A = this.flameHitAcc; const now = this.time;
    if (p.by !== this.ctx.me) return { mark: false, sound: !p.burn && now - (A.otherAt || 0) > 0.35 && ((A.otherAt = now), true) };
    A.dmg += p.dmg || 0;
    if (p.killed && p.killed.length) A.killed.push(...p.killed);
    const rank = { head: 3, torso: 2, limb: 1, '': 0 };
    const part = p.burn ? 'burning' : p.part || '';
    if (!A.part || (rank[part] || 0) > (rank[A.part] || 0)) A.part = part;
    A.dis = A.dis || Boolean(p.dis);
    let mark = false;
    if (now - A.at > (p.burn ? 0.5 : 0.28) || (p.killed && p.killed.length)) { mark = true; A.at = now; }
    const sound = !p.burn && now - A.soundAt > 0.3 && ((A.soundAt = now), true);
    return { mark, sound };
  },
  /** The marker for what the fire's done since the last one: "🔥 HEAD −84", then start counting again. */
  flameMark() {
    const A = this.flameHitAcc;
    const kind = A.part === 'burning' ? 'torso' : A.part === 'torso' ? 'torso' : A.part || 'torso';
    this.hitMark(kind, [`🔥 ${A.part === 'burning' ? 'burning' : A.part}`], Math.round(A.dmg), A.killed.slice(), A.dis);
    A.dmg = 0; A.killed.length = 0; A.part = ''; A.dis = false;
  },

  /** Every frame. */
  flameFrame(dt) {
    if (!this.flames) return;
    if (Boolean(this.fun) !== Boolean(this.flameFunOn)) { this.flameFunOn = Boolean(this.fun); this.flameFun(this.flameFunOn); }
    const me = this.ctx.me;
    const g = this.role === 'hider' ? this.myGun() : null;
    const flamer = Boolean(g && g.mode === 'flame' && this.status === 'alive' && !this.dying);
    // yours: the trigger held (or not), and the fuel going down as you watch (the server's count corrects it)
    if (this.myFlame()) {
      const now = this.ctx.serverNow();
      const stop = !flamer || !this.trigger || this.terrorUntil > now || now < (this.dazedUntil || 0) || this.ride || this.knock || this.reloadUntil > now || (this.mine && this.mine.obj) || this.shieldOn() || this.inParcel() || this.hackOpen;
      if (stop) this.flameStopMine('stopped');
      else if (this.mine) {
        this.fuelT = (this.fuelT || 0) + dt;
        while (this.fuelT >= g.flame.tickMs / 1000) { this.fuelT -= g.flame.tickMs / 1000; this.mine.ammo = Math.max(0, (this.mine.ammo || 0) - 1); }
        if (this.mine.ammo <= 0) { this.ctx.send('flame', { on: 0 }); this.flameOff(me, 'empty'); this.message((this.mine.reserve || 0) > 0 ? `Tank's empty: ${this.keyHint('hider', 'reload')} to swap it.` : 'Out of fuel.', 1600); }
      }
    }
    const idle = flamer && !this.myFlame();
    if (idle !== Boolean(this.flameIdleOn) && this.audio && this.audio.flameIdle) { this.flameIdleOn = idle; this.audio.flameIdle(idle); } // (the pilot light's hiss: only when it changes)
    // other people's: on and off from their snap (in case an event was missed: a reconnect, a late view)
    for (const [id, r] of this.remotes) {
      const fl = r.t && r.t.s === 'alive' && r.t.fl;
      const S = this.flames.get(id);
      if (fl && (!S || !S.on)) this.flameOn(id, { blue: fl & 2 ? 1 : 0, sk: r.t.sk });
      else if (!fl && S && S.on && this.time - S.at > 0.4) this.flameOff(id);
      if (r.fig.motion && r.fig.motion.burning) r.fig.motion.burning(Boolean(fl));
    }
    if (this.gunView && this.gunView.motion && this.gunView.motion.burning) this.gunView.motion.burning(this.myFlame());
    // each stream: its axis following the aim, its fire coming out, its sound where it is
    const q = BUDGET[this.qualityNow] || BUDGET.high;
    let lit = 0; let nearest = null; let nd = Infinity;
    const cam = this.camera.position;
    const going = [...this.flames.values()].filter((S) => S.on).length;
    for (const [id, S] of this.flames) {
      if (!S.on) { if (this.time - S.offAt > 2) this.flames.delete(id); continue; }
      const src = this.flameSource(id);
      if (!src) { if (!S.mine) this.flameOff(id); continue; }
      const gg = S.mine && g ? g : null;
      const steer = gg ? gg.steer : 9;
      const reach = gg ? gg.reach : 7.5;
      // (the stream points from the nozzle to what's in the middle of their view, as far as it reaches)
      const aimT = Math.min(reach, this.localHit(src.eye, src.dir, reach) + 0.05);
      const aimP = [src.eye[0] + src.dir[0] * aimT, src.eye[1] + src.dir[1] * aimT, src.eye[2] + src.dir[2] * aimT];
      const want = [aimP[0] - src.nozzle[0], aimP[1] - src.nozzle[1], aimP[2] - src.nozzle[2]]; const wl = Math.hypot(want[0], want[1], want[2]) || 1;
      S.d = flameSteer(S.d, [want[0] / wl, want[1] / wl, want[2] / wl], dt, steer);
      S.far = Math.min(reach, this.localHit(src.nozzle, S.d, reach + 0.5));
      // fire out of the nozzle: as many as the budget allows, shared between every stream going
      const rate = Math.min(480, (q / Math.max(1, going)) / 0.62) * (this.fun ? 0.6 : 1);
      S.acc += rate * dt * Math.min(1, 0.4 + (this.time - S.at) * 3);
      while (S.acc >= 1) { S.acc -= 1; this.flameEmit(S, src); }
      // the white-hot core: short-lived, added-on glows along the first couple of metres (the spark pool's)
      if (!this.fun) {
        S.core = (S.core || 0) + dt * Math.min(260, rate * 0.55);
        while (S.core >= 1) { S.core -= 1; const v = SPEED * (0.9 + rnd() * 0.2); this.spark(src.nozzle[0], src.nozzle[1], src.nozzle[2], S.d[0] * v + (rnd() - 0.5) * 0.6, S.d[1] * v + (rnd() - 0.5) * 0.6, S.d[2] * v + (rnd() - 0.5) * 0.6, 0.09 + rnd() * 0.08, S.blue, 1, S.frost); }
      }
      if (rnd() < dt * (this.fun ? 26 : 16)) { const k = rnd() * Math.min(S.far, 4); this.spark(src.nozzle[0] + S.d[0] * k, src.nozzle[1] + S.d[1] * k, src.nozzle[2] + S.d[2] * k, S.d[0] * 6 + (rnd() - 0.5) * 3, S.d[1] * 6 + 1.5 + rnd() * 2, S.d[2] * 6 + (rnd() - 0.5) * 3, 0.5 + rnd() * 0.7, S.blue, 0, S.frost); }
      // snowflakes off the Frostbite skin's (in Fun mode too)
      if (S.frost) {
        S.snow = (S.snow || 0) + dt * 46;
        while (S.snow >= 1) { S.snow -= 1; const k = 0.2 + rnd() * Math.max(0.2, Math.min(S.far, 5) - 0.2); const w = 0.15 + k * 0.28; this.flake(src.nozzle[0] + S.d[0] * k + (rnd() - 0.5) * w, src.nozzle[1] + S.d[1] * k + (rnd() - 0.5) * w, src.nozzle[2] + S.d[2] * k + (rnd() - 0.5) * w, S.d[0] * 2.5 + (rnd() - 0.5) * 1.4, S.d[1] * 2.5 + (rnd() - 0.3) * 1.2, S.d[2] * 2.5 + (rnd() - 0.5) * 1.4); }
      }
      // the light: on the nearest stream, a little way along it
      const L = Math.min(S.far, 3) * 0.5;
      const mid = [src.nozzle[0] + S.d[0] * L, src.nozzle[1] + S.d[1] * L, src.nozzle[2] + S.d[2] * L];
      const cd = Math.hypot(mid[0] - cam.x, mid[1] - cam.y, mid[2] - cam.z);
      if (cd < nd) { nd = cd; nearest = { mid, S }; }
      lit++;
      if (S.loop) S.loop.set(S.mine ? null : mid, 1, S.mine ? 0 : this.muffle(mid));
      if (S.mine) { this.kick = Math.max(this.kick, 0.08 + rnd() * 0.08 * ((g && g.shake) || 1)); this.shake = Math.max(this.shake, 0.035 * ((g && g.shake) || 1)); }
    }
    this.flameSim(dt);
    // the light (the nearest stream's, flickering; a moment's flash when one lights)
    this.flameFlash = Math.max(0, (this.flameFlash || 0) - dt * 5);
    const Lt = this.flameLight;
    if (nearest) {
      Lt.position.set(nearest.mid[0], nearest.mid[1], nearest.mid[2]);
      const fl = 0.85 + Math.sin(this.time * 31) * 0.08 + Math.sin(this.time * 17.3 + 1) * 0.07 + rnd() * 0.06;
      Lt.intensity = (2.6 + this.flameFlash * 3) * fl * (this.fun ? 0.6 : 1);
      if (this.fun) Lt.color.setHSL((this.time * 0.35) % 1, 0.8, 0.6); else if (nearest.S.blue) Lt.color.setRGB(0.45, 0.65, 1); else if (nearest.S.frost) Lt.color.setRGB(0.72, 0.87, 1); else Lt.color.setRGB(1, 0.55, 0.22);
    } else Lt.intensity = 0;
    // the screen's edges warm while yours is going (or you're right by someone's)
    const warm = this.myFlame() ? 1 : nearest && nd < 3 ? 0.4 : 0;
    this.flameHeatK += (warm - this.flameHeatK) * Math.min(1, dt * (warm > this.flameHeatK ? 3 : 1.5));
    const op = this.fun ? this.flameHeatK * 0.35 : this.flameHeatK * 0.55;
    if (Math.abs(op - (this.flameHeatOp || 0)) > 0.01) { this.flameHeatOp = op; this.flameHeatEl.style.opacity = op.toFixed(2); this.flameHeatEl.classList.toggle('fun', Boolean(this.fun)); }
    const mineS = this.flames.get(me);
    if (mineS && mineS.on && this.flameHeatIce !== Boolean(mineS.frost)) { this.flameHeatIce = Boolean(mineS.frost); this.flameHeatEl.classList.toggle('ice', this.flameHeatIce); } // (frost at the edges, not heat)
    this.burnFx(dt);
  },

  /** The particles: fly, slow, rise, splash, burn out; then into the instanced sprites. */
  flameSim(dt) {
    const T = this.flameP; const F = T.fire; const fire = this.flameFire; const fun = Boolean(this.fun);
    const map = this.map; const ceil = this.ceil || M.ceilOf(map);
    const col = this.flameCol;
    const drag = Math.exp(-0.75 * dt);
    let n = 0;
    const fireOn = awake(F, fire);
    for (let i = 0; fireOn && i < F.n; i++) {
      if (!F.live[i]) { fire.hide(i); continue; }
      F.age[i] += dt;
      if (F.age[i] >= F.life[i]) {
        F.live[i] = 0; F.count--; fire.hide(i);
        if (!fun && rnd() < 0.22 && F.kind[i] !== 3) this.smoke(F.x[i], F.y[i], F.z[i], 0.3 + rnd() * 0.3, F.frost[i]);
        continue;
      }
      const vx = F.vx[i]; const vy = F.vy[i]; const vz = F.vz[i];
      const sp = Math.hypot(vx, vy, vz);
      F.x[i] += vx * dt; F.y[i] += vy * dt; F.z[i] += vz * dt;
      F.go[i] += sp * dt;
      const kk = F.age[i] / F.life[i];
      F.vx[i] *= drag; F.vz[i] *= drag; F.vy[i] = F.vy[i] * drag + (fun ? 0.4 : 0.4 + 3.2 * kk * kk) * dt; // (a jet first, then it rises as it cools; bubbles float)
      // it meets something: it splashes and spreads along it
      if (F.kind[i] === 0 && (F.go[i] >= F.stop[i] || F.y[i] < 0.03 || F.y[i] > ceil - 0.05)) {
        const floor = F.y[i] < 0.12 || (vy < -0.5 && F.y[i] < 0.45 && Math.abs(vy) > Math.hypot(vx, vz) * 0.25); const roof = F.y[i] > ceil - 0.15; // (the floor: low and going down into it)
        F.kind[i] = 2; F.age[i] = Math.min(F.age[i], F.life[i] * 0.55); F.life[i] += 0.12;
        if (floor || roof) { F.vy[i] = floor ? 0.4 + rnd() * 0.5 : -0.2; F.vx[i] = vx * 0.35 + (rnd() - 0.5) * 2.4; F.vz[i] = vz * 0.35 + (rnd() - 0.5) * 2.4; F.y[i] = floor ? Math.max(F.y[i], 0.05) : ceil - 0.08; } else {
          // a wall (or him, or a block): back off it a little and spread sideways and up
          const h = Math.hypot(vx, vz) || 1;
          F.x[i] -= (vx / h) * 0.08; F.z[i] -= (vz / h) * 0.08;
          F.vx[i] = (-vz / h) * (rnd() - 0.5) * 4.5 - (vx / h) * 0.6; F.vz[i] = (vx / h) * (rnd() - 0.5) * 4.5 - (vz / h) * 0.6; F.vy[i] = (rnd() - 0.3) * 2.4;
        }
        if (!fun && rnd() < 0.035) this.scorch(F.x[i], floor ? 0.012 : F.y[i], F.z[i], floor || roof ? null : [-(vx / (Math.hypot(vx, vz) || 1)), 0, -(vz / (Math.hypot(vx, vz) || 1))]);
        if (rnd() < 0.08) this.spark(F.x[i], F.y[i], F.z[i], (rnd() - 0.5) * 4, 1 + rnd() * 3, (rnd() - 0.5) * 4, 0.4 + rnd() * 0.5, F.blue[i], 0, F.frost[i]);
      }
      const k = F.age[i] / F.life[i];
      const along = clamp(F.go[i] / 7.5, 0, 1);
      let size; let a;
      if (fun) {
        size = (0.14 + F.seed[i] * 0.24) * (0.6 + Math.min(1, F.age[i] * 6) * 0.4);
        rainbow((F.seed[i] + this.time * 0.15) % 1, col, 1.2);
        a = (1 - k * k) * 0.85;
        F.vx[i] += Math.sin(this.time * 7 + F.seed[i] * 40) * dt * 2;
      } else {
        size = F.kind[i] === 3 ? F.size[i] * (1 + k * 2.5) : Math.max(0.08, flameRadius({ cone: [0.08, 0.12] }, F.go[i]) * 1.6) * (0.7 + F.seed[i] * 0.6) * (F.kind[i] === 2 ? 1.35 : 1);
        heatCol(RAMP(F.blue[i], F.frost[i]), Math.max(along, k * 0.85), col);
        a = (1 - k * k) * (k < 0.05 ? k / 0.05 : 1) * (F.kind[i] === 2 ? 0.7 : F.kind[i] === 3 ? 0.5 : 0.62);
      }
      fire.set(i, F.x[i], F.y[i], F.z[i], size, a, col[0], col[1], col[2], F.seed[i] * 6.28 + F.age[i] * (F.seed[i] - 0.5) * 6);
      n++;
    }
    if (fireOn) fire.flush(); F.alive = n;
    // sparks, embers (Fun mode: glitter and confetti)
    const S = T.spark; const sp = this.flameSpark;
    const sparkOn = awake(S, sp);
    for (let i = 0; sparkOn && i < S.n; i++) {
      if (!S.live[i]) { sp.hide(i); continue; }
      S.age[i] += dt;
      if (S.age[i] >= S.life[i]) { S.live[i] = 0; S.count--; sp.hide(i); continue; }
      S.x[i] += S.vx[i] * dt; S.y[i] += S.vy[i] * dt; S.z[i] += S.vz[i] * dt;
      const k = S.age[i] / S.life[i];
      if (S.kind[i] === 1) {
        // the core: straight out, a hot glow that swells and dies in a moment
        if (S.frost[i] && !S.blue[i]) { col[0] = 1.9; col[1] = 2.5; col[2] = 3.1; } else if (S.blue[i]) { col[0] = 0.9; col[1] = 1.6; col[2] = 3.2; } else { col[0] = 2.6; col[1] = 1.7 - k * 0.8; col[2] = 0.7 - k * 0.5; }
        sp.set(i, S.x[i], S.y[i], S.z[i], 0.05 + k * 0.22 + S.seed[i] * 0.05, (1 - k) * 0.5, col[0], col[1], col[2], S.seed[i] * 6);
        continue;
      }
      S.vx[i] *= Math.exp(-1.5 * dt); S.vz[i] *= Math.exp(-1.5 * dt); S.vy[i] += (fun ? -0.8 : 0.6 - S.age[i] * 2.4) * dt;
      if (S.y[i] < 0.02) { S.y[i] = 0.02; S.vy[i] = Math.abs(S.vy[i]) * 0.3; }
      if (fun) rainbow(S.seed[i], col, 1.6); else if (S.frost[i] && !S.blue[i]) { col[0] = 2.6; col[1] = 3.2; col[2] = 4; } else if (S.blue[i]) { col[0] = 1.2; col[1] = 2; col[2] = 4; } else { col[0] = 4; col[1] = 2.2 - k; col[2] = 0.5; }
      const tw = 0.7 + Math.sin(this.time * 30 + S.seed[i] * 50) * 0.3;
      sp.set(i, S.x[i], S.y[i], S.z[i], fun ? 0.07 : 0.035 + S.seed[i] * 0.02, (1 - k) * tw, col[0], col[1], col[2], S.seed[i] * 6 + S.age[i] * 9);
    }
    if (sparkOn) sp.flush();
    // smoke: curling up off the end, spreading, fading (lit by the cells it's in)
    const K = T.smoke; const sm = this.flameSmoke;
    const smokeOn = awake(K, sm);
    for (let i = 0; smokeOn && i < K.n; i++) {
      if (!K.live[i]) { sm.hide(i); continue; }
      K.age[i] += dt;
      if (K.age[i] >= K.life[i]) { K.live[i] = 0; K.count--; sm.hide(i); continue; }
      const curl = Math.sin(this.time * 1.7 + K.seed[i] * 20) * 0.35;
      K.x[i] += (K.vx[i] + curl) * dt; K.y[i] += K.vy[i] * dt; K.z[i] += (K.vz[i] + Math.cos(this.time * 1.3 + K.seed[i] * 17) * 0.3) * dt;
      K.vy[i] *= Math.exp(-0.4 * dt);
      if (K.y[i] > ceil - 0.3) K.y[i] = ceil - 0.3;
      const k = K.age[i] / K.life[i];
      const c = fun ? 0.9 : 0.16;
      if (fun) rainbow(K.seed[i], col, 1); else if (K.frost[i]) { col[0] = 0.13; col[1] = 0.2; col[2] = 0.3; } else { col[0] = c; col[1] = c * 0.95; col[2] = c * 0.9; }
      sm.set(i, K.x[i], K.y[i], K.z[i], K.size[i] * (1 + k * 2.4), (fun ? 0.3 : 0.42) * (1 - k) * Math.min(1, k * 6), col[0], col[1], col[2], K.seed[i] * 6 + K.age[i] * 0.4);
    }
    if (smokeOn) sm.flush();
    // snowflakes (the Frostbite skin): drifting down, tumbling
    const N = T.flake; const nf = this.flameFlake;
    const flakesOn = awake(N, nf);
    for (let i = 0; flakesOn && i < N.n; i++) {
      if (!N.live[i]) { nf.hide(i); continue; }
      N.age[i] += dt;
      if (N.age[i] >= N.life[i]) { N.live[i] = 0; N.count--; nf.hide(i); continue; }
      const d = Math.exp(-1.6 * dt);
      N.vx[i] *= d; N.vz[i] *= d; N.vy[i] = N.vy[i] * d - 0.7 * dt;
      N.x[i] += (N.vx[i] + Math.sin(this.time * 3 + N.seed[i] * 30) * 0.2) * dt; N.y[i] = Math.max(0.02, N.y[i] + N.vy[i] * dt); N.z[i] += N.vz[i] * dt;
      const k = N.age[i] / N.life[i];
      nf.set(i, N.x[i], N.y[i], N.z[i], N.size[i], Math.min(1, k * 8) * (1 - k * k), 2.6, 3.1, 3.6, N.seed[i] * 6 + N.age[i] * (N.seed[i] - 0.5) * 7);
    }
    if (flakesOn) nf.flush();
    // scorch marks, fading
    const Z = this.scorches; const sc = this.flameScorch; const m4 = this.flameM4 || (this.flameM4 = new this.T.Matrix4()); const q = this.flameQ || (this.flameQ = new this.T.Quaternion()); const v3 = this.flameV3 || (this.flameV3 = new this.T.Vector3()); const s3 = this.flameS3 || (this.flameS3 = new this.T.Vector3());
    const up = this.flameUp || (this.flameUp = new this.T.Vector3(0, 1, 0));
    let changed = false; let any = false;
    for (let i = 0; i < SCORCH; i++) {
      if (!Z.live[i]) continue;
      const o = i * 8; const age = (this.time - Z.at[o + 6]) * 1000;
      if (age > SCORCH_MS || this.fun) { Z.live[i] = 0; sc.hide(i); changed = true; continue; }
      any = true;
      const a = 0.75 * (1 - age / SCORCH_MS) * Math.min(1, age / 300);
      const size = Z.at[o + 7];
      if (Z.at[o + 5]) {
        // on a wall: stood up to face back the way it came
        v3.set(Z.at[o + 3], 0, Z.at[o + 4]); q.setFromUnitVectors(up, v3);
        m4.compose(v3.set(Z.at[o], Z.at[o + 1], Z.at[o + 2]), q, s3.set(size, size, size));
        sc.mesh.setMatrixAt(i, m4);
        sc.set(i, Z.at[o], Z.at[o + 1], Z.at[o + 2], size, a, 1, 1, 1, 0);
        sc.mesh.setMatrixAt(i, m4);
      } else sc.set(i, Z.at[o], Z.at[o + 1], Z.at[o + 2], size, a, 1, 1, 1, i * 1.7);
      changed = true;
    }
    if (changed) sc.flush();
    sc.mesh.visible = any; // (none left: not drawn)
  },

  /**
   * Him burning (the server's 'burning'): flames licking off the parts of him the fire found, till it's out. Drawn out
   * of the same pools: a few particles a frame off those bits of his rig.
   */
  burnFx(dt) {
    const now = this.ctx.serverNow();
    for (const H of this.vs || []) {
      const B = H.burn;
      if (!B) continue;
      if (now >= B.until || !H.v || ['down', 'gone', 'held', 'nuked'].includes(H.v.st)) { H.burn = null; continue; }
      if (!H.m || !H.m.root.visible) continue;
      const left = clamp((B.until - now) / 3000, 0, 1);
      H.burnAcc = (H.burnAcc || 0) + dt * (24 + left * 46) * (this.qualityNow === 'lowpower' ? 0.4 : this.qualityNow === 'low' ? 0.6 : 1);
      const at = H.vr || H.v; const walls = this.clipRects();
      const pts = this.burnPoints(H, B.parts).filter((p) => M.clearLine(this.map, [at.x, at.z], [p[0], p[2]], walls));
      if (!pts.length) continue;
      while (H.burnAcc >= 1) {
        H.burnAcc -= 1;
        const p = pts[Math.floor(rnd() * pts.length)];
        const P = this.flameP.fire; const i = take(P);
        P.x[i] = p[0] + (rnd() - 0.5) * 0.25; P.y[i] = p[1] + (rnd() - 0.3) * 0.2; P.z[i] = p[2] + (rnd() - 0.5) * 0.25;
        P.vx[i] = (rnd() - 0.5) * 0.5; P.vy[i] = 0.8 + rnd() * 1.2; P.vz[i] = (rnd() - 0.5) * 0.5;
        P.age[i] = 0; P.life[i] = 0.4 + rnd() * 0.35; P.go[i] = 1 + rnd() * 2.5; P.stop[i] = 99; P.size[i] = 0.16 + rnd() * 0.2; P.seed[i] = rnd(); P.kind[i] = 3; P.blue[i] = B.blue || 0; P.frost[i] = 0; P.live[i] = 1;
        if (rnd() < 0.12 && !this.fun) this.smoke(p[0], p[1] + 0.2, p[2], 0.2);
      }
    }
  },

  /** Points on the parts of him that are burning ('head', 'torso', 'left arm'…), from the shared shape (G.bodyParts). */
  burnPoints(H, parts) {
    const v = H.vr || H.v;
    const shape = this.hitShape ? this.hitShape(H) : null;
    if (!shape) return v ? [[v.x, 1.8, v.z]] : [];
    const out = [];
    const names = { head: 'head', body: 'torso' };
    for (const [a, b, , k, li] of shape) {
      const name = k === 'limb' ? ['left arm', 'right arm', 'left leg', 'right leg'][li] : names[k];
      if (parts && parts.length && !parts.includes(name) && !(parts.includes('burning'))) continue;
      const t = rnd();
      out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]);
    }
    return out;
  },

  /** His shape as the server has it (engine/guns.js bodyParts), where he's drawn: for the flames on him. */
  hitShape(H) {
    const v = H.v; const R = H.vr;
    if (!v || !R || v.hid) return null;
    const now = this.ctx.serverNow();
    return bodyParts({ x: R.x, z: R.z, yaw: R.yaw, st: v.st, form: v.form === 'ball' && ['hunt', 'down', 'noclip'].includes(v.st) ? 'ball' : 'big', bulk: typeOf(v.type).bulk || 1, dead: v.limbs ? v.limbs.map((u) => u > now) : null, dis: Boolean(v.dis), scale: v.sz || (v.sm ? INFECT.scale : 1), ys: v.ys || v.sz || (v.sm ? INFECT.scale : 1) }); // (sz/ys: Colossus, Hunting Season)
  },

  /** Fun mode on or off: the pools' textures swapped (each keeps a map: nothing recompiles). */
  flameFun(on) {
    if (!this.flameFire) return;
    const swap = (sp, tex) => { const m = sp.mesh.material; if (m.map !== tex) { m.map = tex; } };
    swap(this.flameFire, on ? this.flameTex.bubble : this.flameTex.flame);
    swap(this.flameSpark, on ? this.flameTex.confetti : this.flameTex.dot);
    swap(this.flameSmoke, on ? this.flameTex.bubble : this.flameTex.smoke);
  },

  /** A new floor (or the round's over): every stream out, the particles and scorch marks gone. */
  flameClear() {
    if (!this.flames) return;
    for (const S of this.flames.values()) if (S.loop) S.loop.stop();
    this.flames.clear();
    for (const P of Object.values(this.flameP)) { P.live.fill(0); P.count = 0; P.shown = true; }
    this.scorches.live.fill(0);
    for (let i = 0; i < SCORCH; i++) this.flameScorch.hide(i);
    this.flameScorch.flush();
    for (const H of this.vs || []) H.burn = null;
    if (this.audio && this.audio.flameIdle) this.audio.flameIdle(false);
  },
};
