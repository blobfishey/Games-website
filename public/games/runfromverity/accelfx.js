// Run from Verity — the Accelerator in the browser (mixed into the game: `this` is the game). The server decides what the
// beam hurts (server/games/runfromverity/accel.js); this draws it, plays it and holds the trigger.
//
// Modelled on Tower Defense Simulator's Accelerator: hold the trigger and the cannon winds up (its void-gem core swells and
// brightens, the coils spin up, the claws open, a whine climbs, energy is drawn in toward the muzzle), then a thick beam of
// purple plasma (a white-hot core, a violet halo, crackling arcs along it) runs from the muzzle to where you aim, or bends
// onto his body when the server says it's locked on him (the same soft aim assist: engine/guns.js accelPick), with a flare
// and sparks where it ends. Then it cools. The look is approximated from the tower's colours (purple, the "void" gem); the
// wiki describes no beam art.
//
// Speed: the beam is a chain of additive soft sprites from two instanced pools made at load (before the warm-up compile),
// so nothing compiles mid-round; one PointLight made at load and kept at 0 when idle.

import * as M from './engine/maze.js';
import { flameSteer, accelChest, GUNS } from './engine/guns.js';
import { sprites } from './engine/mapfx.js';
import { kitFromCode, accelLevel, ACCEL_LEVELS } from './engine/attachments.js';

const A = GUNS.accel.accel;
const HALO = 420; const CORE = 420; const SPARKS = 160;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lookDir = (yaw, pitch = 0) => [-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)];
const rnd = Math.random;
const QUALITY = { high: 1, medium: 0.8, low: 0.6, lowpower: 0.45 };

export const AccelFxMixin = {
  /** At load, before the warm-up compile (client.js build): the sprite pools, the light, the screen's glow. */
  accelSetup() {
    const T = this.T;
    const dot = this.lib.dot();
    this.accelHaloSp = sprites(T, this.U, dot, HALO, { blend: 'add', lit: false, order: 8 });
    this.accelCoreSp = sprites(T, this.U, dot, CORE, { blend: 'add', lit: false, order: 9 });
    this.accelSparkSp = sprites(T, this.U, dot, SPARKS, { blend: 'add', lit: false, order: 9 });
    for (const sp of [this.accelHaloSp, this.accelCoreSp, this.accelSparkSp]) this.scene.add(sp.mesh);
    this.accels = new Map();
    this.accelSparks = { x: new Float32Array(SPARKS), y: new Float32Array(SPARKS), z: new Float32Array(SPARKS), vx: new Float32Array(SPARKS), vy: new Float32Array(SPARKS), vz: new Float32Array(SPARKS), age: new Float32Array(SPARKS), life: new Float32Array(SPARKS), live: new Uint8Array(SPARKS), next: 0, count: 0 };
    this.accelLight = new T.PointLight(0xa56bff, 0, 11, 2);
    this.scene.add(this.accelLight);
    const el = document.createElement('div'); el.className = 'rv-acc'; (this.wrap || this.root).appendChild(el);
    this.accelGlowEl = el; this.accelGlowK = 0; this.accelGlowOp = 0;
    this.accelUsed = [0, 0];
  },

  /**
   * Someone's Accelerator numbers and its core level (0…5, the Gunsmith's Energy core): yours from your gun, theirs from
   * the parts in their snap (kitCode). { A, lv }.
   */
  accelStats(id) {
    if (id === this.ctx.me) {
      const g = this.role === 'hider' ? this.myGun() : null;
      return g && g.mode === 'accel' ? { A: g.accel, lv: g.accelLv || 0 } : { A, lv: 0 };
    }
    const r = this.remotes && this.remotes.get(id);
    const kc = (r && r.kc) || '';
    const c = (this.accelLvCache ||= new Map());
    if (!c.has(kc)) { const lv = kc ? accelLevel(kitFromCode('accel', kc)) : 0; c.set(kc, { A: { ...A, ...ACCEL_LEVELS[lv] }, lv }); }
    return c.get(kc);
  },

  /** Yours, as this browser knows it (null: nothing winding, going or cooling). */
  myAccel() { return (this.accels && this.accels.get(this.ctx.me)) || null; },

  /**
   * For the HUD: { st: 'idle' | 'wind' | 'burst' | 'cool', k: 0…1 how far along, left: seconds left, ms }. The wind-up and
   * the beam and the cooldown each run by the server's clock (their event says how long).
   */
  accelHud() {
    const S = this.myAccel();
    if (!S) return { st: 'idle', k: 1, left: 0, ms: 0 };
    const el = Math.max(0, this.time - S.t0) * 1000;
    const k = clamp(el / Math.max(1, S.ms), 0, 1);
    return { st: S.st, k, left: Math.max(0, (S.ms - el) / 1000), ms: S.ms };
  },

  /** Your Accelerator's battery, 0…1 (the server's: 'mine' and 'accelBatt'). */
  accelBatt() { return this.mine && this.mine.batt != null ? this.mine.batt : 1; },

  /** Is yours winding up or going (no running, no aiming, slower)? */
  accelBusy() { const S = this.myAccel(); return Boolean(S && (S.st === 'wind' || S.st === 'burst')); },

  /** The trigger (hider.js): down starts the wind-up (unless it's cooling), up lets go. The server says for sure. */
  accelTrigger(down) {
    const g = this.myGun();
    if (g.mode !== 'accel') return;
    const me = this.ctx.me; const now = this.ctx.serverNow();
    let S = this.myAccel();
    if (!down) {
      if (!S || S.st === 'cool') return;
      this.ctx.send('accel', { on: 0 });
      if (S.st === 'wind') { S.held = false; S.heldAt = this.time; } else if (S.st === 'burst') this.accelSet(me, { st: 'cool', ms: g.accel.coolMs, why: 'let go' });
      return;
    }
    if (this.status !== 'alive' || this.dying) return;
    if (this.terrorUntil > now || now < (this.dazedUntil || 0) || this.ride || this.shieldOn() || this.inParcel() || this.hackOpen || (this.mine && this.mine.obj)) return;
    if (this.accelBatt() <= 0) {
      if (this.time - (this.accelNoteAt || 0) > 1.2) { this.accelNoteAt = this.time; this.message('🔋 Battery dead: the Accelerator is out for the rest of this round.', 1400, 'bad'); if (this.audio) this.audio.dryFire(); }
      this.trigger = false;
      return;
    }
    if (S && S.st === 'cool') {
      if (this.time - (this.accelNoteAt || 0) > 1.2) { this.accelNoteAt = this.time; this.message(`Cooling down: ${this.accelHud().left.toFixed(1)} s`, 900); if (this.audio) this.audio.dryFire(); }
      this.trigger = false;
      return;
    }
    this.ctx.send('accel', { on: 1 }); this.warAttacked();
    if (S) { S.held = true; return; }
    this.accelSet(me, { st: 'wind', ms: g.accel.windMs, prog: 0 });
    S = this.myAccel();
    if (S) S.held = true;
  },

  /** Stop yours, whatever the reason (the mouse let go, the tab hidden, swatted, a swap…). */
  accelStopMine(why = 'stopped') {
    const S = this.myAccel();
    if (!S || S.st === 'cool') return;
    this.ctx.send('accel', { on: 0 });
    this.accelSet(this.ctx.me, S.st === 'burst' ? { st: 'cool', ms: this.accelStats(this.ctx.me).A.coolMs, why } : { st: 'idle', why });
    this.trigger = false;
  },

  /** The server's word ('accel' and 'accelLock' events). */
  onAccelEvent(type, p) {
    if (type === 'accelBatt') {
      // (your battery, the server's figure; flat: it cut out, and it won't wind up again this round)
      if (this.mine) this.mine = { ...this.mine, batt: p.b };
      if (p.dead && this.time - (this.accelDeadAt || -9) > 2) { this.accelDeadAt = this.time; this.message('🔋 Battery dead: the Accelerator is out for the rest of this round.', 2600, 'bad'); if (this.audio) this.audio.dryFire(); }
      return;
    }
    if (!this.accels) return;
    if (type === 'accelLock') { const S = this.accels.get(p.id); if (S) S.lock = p.vi == null ? null : p.vi; return; }
    const mine = p.id === this.ctx.me;
    const S = this.accels.get(p.id);
    if (mine && S) {
      // (your own browser started it already: the server's agreeing, or ending it for its own reasons)
      if (p.st === 'wind') { S.ms = p.ms; return; }
      if (p.st === 'idle' && (p.why === 'let go' || p.why === 'cancel') && S.st !== 'wind') return;
      if (p.st === 'idle' && p.why === 'let go' && S.held) return;
    }
    this.accelSet(p.id, p);
  },

  /** Put someone's beam in a state (the one thing that changes it: sounds start and stop here). */
  accelSet(id, p) {
    const mine = id === this.ctx.me;
    let S = this.accels.get(id);
    const src = this.accelSource(id);
    const pos = !mine && src ? src.nozzle : null; const mu = pos ? this.muffle(pos) : 0;
    const stopSounds = (fast) => { if (S && S.windH) { S.windH.stop(fast); S.windH = null; } if (S && S.loop) { S.loop.stop(); S.loop = null; } };
    if (p.st === 'idle') {
      if (S) {
        const was = S.st; stopSounds(true);
        if (this.audio && was === 'wind' && p.why !== 'ready' && (S.prog || this.time - S.t0) > 0.4) this.audio.accelDown(pos, mu);
        if (this.audio && p.why === 'ready' && mine) this.audio.accelReady();
        this.accels.delete(id);
      } else if (this.audio && p.why === 'ready' && mine) this.audio.accelReady();
      return;
    }
    if (p.st === 'wind') {
      if (S && S.st === 'wind') { S.ms = p.ms || S.ms; return; }
      stopSounds(true);
      S = { id, mine, st: 'wind', t0: this.time - (p.prog || 0) / 1000, ms: p.ms || this.accelStats(id).A.windMs, d: src ? src.dir.slice() : [0, 0, -1], lock: null, far: 6, windH: null, loop: null, held: mine, heldAt: 0, fade: 0, arc: [], arcAt: 0, sparkAcc: 0, sk: p.sk || 0, end: null };
      this.accels.set(id, S);
      if (this.audio) S.windH = this.audio.accelWind(S.ms, pos);
      return;
    }
    if (!S) { S = { id, mine, st: p.st, t0: this.time, ms: p.ms, d: src ? src.dir.slice() : [0, 0, -1], lock: null, far: 6, windH: null, loop: null, held: false, heldAt: 0, fade: 0, arc: [], arcAt: 0, sparkAcc: 0, end: null }; this.accels.set(id, S); }
    if (p.st === 'burst') {
      if (S.windH) { S.windH.stop(true); S.windH = null; }
      S.st = 'burst'; S.t0 = this.time; S.ms = p.ms; S.start = this.time;
      if (this.audio) { this.audio.accelFire(pos, mu); if (S.loop) S.loop.stop(); S.loop = this.audio.accelBeam(pos); }
      if (mine) { this.accelFlash = 1; this.shake = Math.max(this.shake, 0.05); }
    } else if (p.st === 'cool') {
      const was = S.st; stopSounds(true);
      S.st = 'cool'; S.t0 = this.time; S.ms = p.ms; S.fade = was === 'burst' ? 0.25 : 0; S.lock = null;
      if (this.audio && was === 'burst') this.audio.accelDown(pos, mu);
    }
  },

  /**
   * Where someone's beam comes from and where it's going: { nozzle, eye, dir, mine }. Yours: your gun's muzzle; theirs:
   * their figure's.
   */
  accelSource(id) {
    const mine = id === this.ctx.me;
    if (mine) {
      if (!this.gunView || !this.gunView.rifle || this.gunView.id !== 'accel') return null;
      const nozzle = this.worldOf(this.gunView.rifle.muzzle).slice();
      const cam = this.camera.position;
      return { nozzle, eye: [cam.x, cam.y, cam.z], dir: lookDir(this.viewYaw ?? this.p.yaw, this.viewPitch ?? this.p.pitch), mine };
    }
    const r = this.remotes.get(id);
    if (!r || !r.fig.rifle || r.fig.rifle.id !== 'accel' || !(r.t && ['alive', 'grabbed'].includes(r.t.s))) return null;
    const nozzle = this.worldOf(r.fig.rifle.muzzle).slice();
    return { nozzle, eye: [r.cur[0], (r.t.f & 2 ? M.CROUCH_EYE : M.EYE) - 0.16, r.cur[2]], dir: lookDir(r.yaw, r.pitch), mine: false };
  },

  /** His chest (what the beam sticks to), if he's where we can see him: [x, y, z] or null. */
  accelChestOf(vi) {
    const H = this.hOf ? this.hOf(vi) : null;
    const shape = H && this.hitShape ? this.hitShape(H) : null;
    if (!shape) return null;
    const b = shape.find((p) => p[3] === 'body') || (shape.length === 1 ? shape[0] : null);
    return b ? accelChest(GUNS.accel, b[0], b[1]) : null;
  },

  /** One spark off the end of the beam. */
  accelSpark(x, y, z, vx, vy, vz, life) {
    const P = this.accelSparks; let i = -1;
    for (let k = 0; k < SPARKS; k++) { const j = (P.next + k) % SPARKS; if (!P.live[j]) { i = j; break; } }
    if (i < 0) i = P.next;
    P.next = (i + 1) % SPARKS;
    if (!P.live[i]) P.count++;
    P.x[i] = x; P.y[i] = y; P.z[i] = z; P.vx[i] = vx; P.vy[i] = vy; P.vz[i] = vz; P.age[i] = 0; P.life[i] = life; P.live[i] = 1;
  },

  /** Every frame. */
  accelFrame(dt) {
    if (!this.accels) return;
    const me = this.ctx.me;
    const g = this.role === 'hider' ? this.myGun() : null;
    const mineS = this.accels.get(me);
    // yours: still the right gun, still able?
    if (mineS && mineS.st !== 'cool') {
      const now = this.ctx.serverNow();
      const stop = !g || g.mode !== 'accel' || this.status !== 'alive' || this.dying || this.terrorUntil > now || now < (this.dazedUntil || 0) || this.ride || this.knock || (this.mine && this.mine.obj) || this.shieldOn() || this.inParcel() || this.hackOpen;
      if (stop) this.accelStopMine('stopped');
      else if (mineS.st === 'wind' && !mineS.held && this.time - mineS.heldAt > (A.grace + 60) / 1000) { this.accels.delete(me); if (mineS.windH) mineS.windH.stop(); if (this.audio) this.audio.accelDown(); }
    } else if (mineS && mineS.st === 'cool' && (!g || g.mode !== 'accel')) this.accels.delete(me);
    // other people's: from their snap, in case an event was missed (a reconnect, a late view)
    for (const [id, r] of this.remotes) {
      const ac = r.t && r.t.s === 'alive' && r.t.ac;
      const S = this.accels.get(id);
      if (ac && (!S || (ac === 2 && S.st === 'wind') || (ac === 1 && S.st === 'cool'))) { if (!S || this.time - S.t0 > 0.5) { const RA = this.accelStats(id).A; this.accelSet(id, ac === 1 ? { st: 'wind', ms: RA.windMs, prog: 0 } : ac === 2 ? { st: 'burst', ms: RA.burstMs } : { st: 'cool', ms: RA.coolMs }); } }
      else if (!ac && S && S.st !== 'cool' && this.time - S.t0 > 0.6) this.accelSet(id, { st: 'idle', why: 'snap' });
      else if (!ac && S && S.st === 'cool' && this.time - S.t0 > S.ms / 1000 + 0.3) this.accels.delete(id);
      if (r.t && S && S.st === 'burst') S.lock = r.t.av != null ? r.t.av : null;
      const mo = r.fig && r.fig.motion;
      if (mo && mo.accel) mo.accel(S ? (S.st === 'wind' ? clamp((this.time - S.t0) / Math.max(0.1, S.ms / 1000), 0, 1) : S.st === 'burst' ? 1.3 : 0) : 0);
    }
    if (mineS && this.gunView && this.gunView.motion && this.gunView.motion.accel) {
      const el = this.time - mineS.t0;
      this.gunView.motion.accel(mineS.st === 'wind' ? clamp(el / Math.max(0.1, mineS.ms / 1000), 0, 1) : mineS.st === 'burst' ? 1.3 : 0);
    } else if (this.gunView && this.gunView.motion && this.gunView.motion.accel) this.gunView.motion.accel(0);
    // each beam
    const q = QUALITY[this.qualityNow] || 1;
    const cam = this.camera.position;
    let hi = 0; let ci = 0; let lit = null; let ld = Infinity;
    const H = this.accelHaloSp; const C = this.accelCoreSp;
    const fun = Boolean(this.fun);
    for (const [id, S] of this.accels) {
      if (S.st === 'cool' && S.fade <= 0) { if (this.time - S.t0 > S.ms / 1000 + 1) this.accels.delete(id); continue; }
      const src = this.accelSource(id);
      if (!src) { if (!S.mine && S.st !== 'cool') this.accelSet(id, { st: 'idle', why: 'gone' }); continue; }
      const el = this.time - S.t0;
      const { A: SA, lv } = this.accelStats(id);
      // the way it points: the middle of their view (or his chest, if the server's locked it there), as far as it reaches
      const wallT = Math.min(SA.reach, this.localHit(src.eye, src.dir, SA.reach));
      const aimP = [src.eye[0] + src.dir[0] * wallT, src.eye[1] + src.dir[1] * wallT, src.eye[2] + src.dir[2] * wallT];
      let want = [aimP[0] - src.nozzle[0], aimP[1] - src.nozzle[1], aimP[2] - src.nozzle[2]];
      let chest = null;
      if (S.lock != null) { chest = this.accelChestOf(S.lock); if (chest) want = [chest[0] - src.nozzle[0], chest[1] - src.nozzle[1], chest[2] - src.nozzle[2]]; }
      const wl = Math.hypot(want[0], want[1], want[2]) || 1;
      S.d = flameSteer(S.d, [want[0] / wl, want[1] / wl, want[2] / wl], dt, SA.steer);
      const d = S.d;
      // where it ends: the wall along it, or his chest if it's on him
      let far = Math.min(SA.reach, M.raycast3(this.map, src.nozzle, d, SA.reach + 0.5, this.blockMap()));
      const ob = this.objs && this.objRay ? this.objRay(src.nozzle, d, far) : null;
      if (ob) far = ob.t;
      let onHim = false;
      if (chest) {
        const cd = [chest[0] - src.nozzle[0], chest[1] - src.nozzle[1], chest[2] - src.nozzle[2]]; const cl = Math.hypot(cd[0], cd[1], cd[2]) || 1;
        const dot = (cd[0] * d[0] + cd[1] * d[1] + cd[2] * d[2]) / cl;
        if (dot > 0.985 && cl < far + 0.4) { far = cl + 0.1; onHim = true; }
      }
      S.far += (far - S.far) * Math.min(1, dt * 30); S.far = Math.min(S.far, far + 3);
      const end = [src.nozzle[0] + d[0] * S.far, src.nozzle[1] + d[1] * S.far, src.nozzle[2] + d[2] * S.far];
      const mu = S.mine ? 0 : this.muffle(src.nozzle);
      if (S.st === 'wind') {
        const k = clamp(el / Math.max(0.1, S.ms / 1000), 0, 1);
        // energy drawn in toward the muzzle, and the glow swelling at it
        S.sparkAcc += dt * (14 + k * 60) * q;
        while (S.sparkAcc >= 1) {
          S.sparkAcc -= 1;
          const a = rnd() * Math.PI * 2; const b = (rnd() - 0.5) * 2; const rr = 0.25 + rnd() * 0.5;
          const px = src.nozzle[0] + (Math.cos(a) * rr); const py = src.nozzle[1] + b * rr * 0.7; const pz = src.nozzle[2] + Math.sin(a) * rr;
          const life = 0.3 + rnd() * 0.25; this.accelSpark(px, py, pz, (src.nozzle[0] - px) / life, (src.nozzle[1] - py) / life, (src.nozzle[2] - pz) / life, life);
        }
        if (hi < HALO - 2) { H.set(hi++, src.nozzle[0], src.nozzle[1], src.nozzle[2], (0.1 + k * k * 0.4 + Math.sin(this.time * (20 + k * 50)) * 0.02 * k) * (S.mine ? 0.55 : 1), 0.5 + k * 0.5, 0.7 + k, 0.2 + k * 0.3, 1.5 + k * 1.2); }
        if (ci < CORE - 2) { C.set(ci++, src.nozzle[0], src.nozzle[1], src.nozzle[2], 0.04 + k * 0.1, 0.4 + k * 0.6, 1.2 + k, 0.9 + k, 1.6 + k); }
        if (S.mine) { this.accelGlowK = Math.max(this.accelGlowK, k * 0.35); if (k > 0.6) this.shake = Math.max(this.shake, (k - 0.6) * 0.03); }
        const mid = src.nozzle;
        const cd2 = Math.hypot(mid[0] - cam.x, mid[1] - cam.y, mid[2] - cam.z);
        if (cd2 < ld) { ld = cd2; lit = { p: mid, i: k * 1.2, S }; }
        if (S.windH) S.windH.set(S.mine ? null : src.nozzle, mu);
        continue;
      }
      // the beam: a chain of halo blobs, a bright core down the middle, arcs crackling along it
      const grow = S.st === 'burst' ? clamp((this.time - S.start) / 0.12, 0.25, 1) : clamp(S.fade / 0.25, 0, 1) * 0.8;
      if (S.st === 'cool') S.fade = Math.max(0, S.fade - dt);
      const len = S.far;
      const n = clamp(Math.ceil(len / (0.34 / q)), 4, 90);
      const ax = Math.abs(d[1]) > 0.95 ? [1, 0, 0] : [d[2], 0, -d[0]]; const al = Math.hypot(ax[0], ax[1], ax[2]) || 1;
      const u = [ax[0] / al, ax[1] / al, ax[2] / al]; const w = [d[1] * u[2] - d[2] * u[1], d[2] * u[0] - d[0] * u[2], d[0] * u[1] - d[1] * u[0]];
      const th = 1 + Math.sin(this.time * 41) * 0.09 + Math.sin(this.time * 97 + id.length) * 0.05;
      // (your own beam starts inches from your eyes: what's near the camera is drawn smaller, or it fills the screen)
      const nearK = (x, y, z) => (S.mine ? clamp(Math.hypot(x - cam.x, y - cam.y, z - cam.z) / 2.2, 0.18, 1) : 1);
      const hue = fun ? (this.time * 0.4) % 1 : 0;
      // (the core level: thicker and brighter as it climbs; Level 5's halo a deeper violet, its core tinged with it)
      const lk = 1 + lv * 0.08; const top = lv >= 5;
      const hc = fun ? this.accelRainbow(hue, 1.4) : top ? [1.3, 0.16, 2.3] : [0.95 * lk, 0.24 * lk, 1.75 * lk]; const cc = fun ? this.accelRainbow(hue + 0.08, 1.8) : top ? [2.5, 1.5, 3.1] : [2.2, 1.7, 2.8];
      for (let i = 0; i < n && hi < HALO - 3; i++) {
        const t = ((i + 0.5) / n) * len;
        const ph = this.time * 14 + i * 1.7; const j = 0.028 * Math.sin(ph) * (0.4 + Math.min(1, t / 3));
        const j2 = 0.028 * Math.cos(ph * 1.3 + 2);
        const x = src.nozzle[0] + d[0] * t + u[0] * j + w[0] * j2; const y = src.nozzle[1] + d[1] * t + u[1] * j + w[1] * j2; const z = src.nozzle[2] + d[2] * t + u[2] * j + w[2] * j2;
        const near = Math.min(1, t / 0.25); // (a hot start at the muzzle)
        H.set(hi++, x, y, z, (0.3 + 0.05 * Math.sin(ph * 0.7)) * lk * th * grow * (0.7 + 0.3 * near) * nearK(x, y, z), 0.55 * grow, hc[0], hc[1], hc[2]);
      }
      const nc = clamp(Math.ceil(len / (0.2 / q)), 4, 130);
      for (let i = 0; i < nc && ci < CORE - 12; i++) {
        const t = ((i + 0.5) / nc) * len;
        { const x = src.nozzle[0] + d[0] * t; const y = src.nozzle[1] + d[1] * t; const z = src.nozzle[2] + d[2] * t; C.set(ci++, x, y, z, 0.085 * lk * th * grow * nearK(x, y, z), 0.9 * grow, cc[0], cc[1], cc[2]); }
      }
      // the arcs: a few jagged strokes along it, redrawn about thirty times a second
      if (S.st === 'burst') {
        if (this.time - S.arcAt > 0.034) {
          S.arcAt = this.time; S.arc.length = 0;
          const arcs = (q >= 0.8 ? 3 : 2) + (lv >= 4 ? 1 : 0);
          for (let a = 0; a < arcs; a++) {
            const t0 = rnd() * Math.max(0.1, len - 1.4); const span = Math.min(len - t0, 0.9 + rnd() * 1.4); const segs = 7; let sw = (rnd() - 0.5) * 0.3; let sh = (rnd() - 0.5) * 0.3;
            for (let s = 0; s <= segs; s++) { sw += (rnd() - 0.5) * 0.22; sh += (rnd() - 0.5) * 0.22; const t = t0 + (span * s) / segs; S.arc.push([src.nozzle[0] + d[0] * t + u[0] * sw + w[0] * sh, src.nozzle[1] + d[1] * t + u[1] * sw + w[1] * sh, src.nozzle[2] + d[2] * t + u[2] * sw + w[2] * sh]); }
            S.arc.push(null);
          }
        }
        let last = null;
        for (const p of S.arc) {
          if (!p) { last = null; continue; }
          if (ci < CORE - 2) C.set(ci++, p[0], p[1], p[2], 0.06, 0.75, cc[0] * 0.8, cc[1] * 0.9, cc[2]);
          if (last && ci < CORE - 2) C.set(ci++, (p[0] + last[0]) / 2, (p[1] + last[1]) / 2, (p[2] + last[2]) / 2, 0.045, 0.6, cc[0] * 0.8, cc[1] * 0.9, cc[2]);
          last = p;
        }
      }
      // the muzzle flare and the flare where it ends (bigger on a wall; on him a violet shock round his chest)
      if (hi < HALO - 2) H.set(hi++, src.nozzle[0], src.nozzle[1], src.nozzle[2], 0.4 * th * grow * nearK(src.nozzle[0], src.nozzle[1], src.nozzle[2]), 0.8 * grow, hc[0] * 1.2, hc[1] * 1.2, hc[2] * 1.2);
      if (hi < HALO - 2) H.set(hi++, end[0], end[1], end[2], (onHim ? 0.85 : 0.7 + 0.12 * Math.sin(this.time * 33)) * grow, 0.85 * grow, hc[0] * 1.3, hc[1] * 1.3, hc[2] * 1.3);
      if (ci < CORE - 2) C.set(ci++, end[0], end[1], end[2], (onHim ? 0.34 : 0.28) * grow, 0.95 * grow, cc[0], cc[1], cc[2]);
      if (S.st === 'burst') {
        // sparks off the end, back along the beam and out (on him: round his chest)
        S.sparkAcc += dt * (onHim ? 70 : 46) * q;
        while (S.sparkAcc >= 1) {
          S.sparkAcc -= 1;
          const sp = 2 + rnd() * 5;
          this.accelSpark(end[0], end[1], end[2], -d[0] * sp * 0.5 + (rnd() - 0.5) * sp, -d[1] * sp * 0.3 + (rnd() - 0.2) * sp, -d[2] * sp * 0.5 + (rnd() - 0.5) * sp, 0.3 + rnd() * 0.4);
        }
        if (onHim && rnd() < dt * 14 && ci < CORE - 8) { // (a little lightning round his chest)
          let sw = end[0]; let sh = end[1]; let sz = end[2];
          for (let s = 0; s < 6; s++) { sw += (rnd() - 0.5) * 0.35; sh += (rnd() - 0.5) * 0.35; sz += (rnd() - 0.5) * 0.35; C.set(ci++, sw, sh, sz, 0.05, 0.8, cc[0], cc[1], cc[2]); }
        }
        const mid = [(src.nozzle[0] + end[0]) / 2, (src.nozzle[1] + end[1]) / 2, (src.nozzle[2] + end[2]) / 2];
        const md = Math.hypot(mid[0] - cam.x, mid[1] - cam.y, mid[2] - cam.z);
        if (md < ld) { ld = md; lit = { p: S.far > 8 ? [src.nozzle[0] + d[0] * 4, src.nozzle[1] + d[1] * 4, src.nozzle[2] + d[2] * 4] : mid, i: 3.2, S }; }
        if (S.loop) S.loop.set(S.mine ? null : mid, 1, S.mine ? 0 : this.muffle(mid));
        if (S.mine) { this.accelGlowK = Math.max(this.accelGlowK, 0.7); this.shake = Math.max(this.shake, 0.02); this.kick = Math.max(this.kick, 0.03 + rnd() * 0.03); }
      }
    }
    // the sparks: fly, fall, fade (drawn from the same instanced pool style: its own sprites)
    const P = this.accelSparks; const SP = this.accelSparkSp;
    if (P.count > 0 || this.accelSparkShown) {
      let any = false;
      for (let i = 0; i < SPARKS; i++) {
        if (!P.live[i]) { SP.hide(i); continue; }
        P.age[i] += dt;
        if (P.age[i] >= P.life[i]) { P.live[i] = 0; P.count--; SP.hide(i); continue; }
        any = true;
        P.x[i] += P.vx[i] * dt; P.y[i] += P.vy[i] * dt; P.z[i] += P.vz[i] * dt; P.vy[i] -= 4 * dt;
        if (P.y[i] < 0.02) { P.y[i] = 0.02; P.vy[i] *= -0.3; }
        const k = 1 - P.age[i] / P.life[i];
        SP.set(i, P.x[i], P.y[i], P.z[i], 0.035 + 0.03 * k, k, 1.4, 0.9, 2.4);
      }
      SP.flush(); this.accelSparkShown = any;
    }
    // hide what was drawn last frame and isn't now
    for (let i = hi; i < this.accelUsed[0]; i++) H.hide(i);
    for (let i = ci; i < this.accelUsed[1]; i++) C.hide(i);
    if (hi || ci || this.accelUsed[0] || this.accelUsed[1]) { H.flush(); C.flush(); }
    this.accelUsed = [hi, ci];
    // the light, on the nearest, and the screen's glow while yours is going
    const Lt = this.accelLight;
    if (lit) { Lt.position.set(lit.p[0], lit.p[1], lit.p[2]); Lt.intensity = lit.i * (0.9 + rnd() * 0.2) * (fun ? 0.7 : 1); if (fun) Lt.color.setHSL((this.time * 0.4) % 1, 0.8, 0.6); else Lt.color.setRGB(0.65, 0.4, 1); } else Lt.intensity = 0;
    this.accelFlash = Math.max(0, (this.accelFlash || 0) - dt * 4);
    const want = mineS && mineS.st !== 'cool' ? Math.max(this.accelGlowK, 0) + this.accelFlash * 0.5 : this.accelFlash * 0.5;
    this.accelGlowOp += (want - this.accelGlowOp) * Math.min(1, dt * 6);
    this.accelGlowK = 0;
    if (Math.abs(this.accelGlowOp - (this.accelGlowShown || 0)) > 0.01) { this.accelGlowShown = this.accelGlowOp; this.accelGlowEl.style.opacity = clamp(this.accelGlowOp, 0, 1).toFixed(2); }
  },

  /** His ticks: a marker and a sound a few times a second, not ten (what's landed since is added up for the next). */
  accelHitGate(p) {
    const A = this.accelHitAcc || (this.accelHitAcc = { dmg: 0, killed: [], dis: false, at: 0, soundAt: 0, otherAt: 0 });
    const now = this.time;
    if (p.by !== this.ctx.me) return { mark: false, sound: now - A.otherAt > 0.35 && ((A.otherAt = now), true) };
    A.dmg += p.dmg || 0;
    if (p.killed && p.killed.length) A.killed.push(...p.killed);
    A.dis = A.dis || Boolean(p.dis);
    let mark = false;
    if (now - A.at > 0.28 || (p.killed && p.killed.length)) { mark = true; A.at = now; }
    const sound = now - A.soundAt > 0.3 && ((A.soundAt = now), true);
    return { mark, sound };
  },

  accelMark() {
    const A = this.accelHitAcc;
    this.hitMark('torso', ['⚡ torso'], Math.round(A.dmg), A.killed.slice(), A.dis);
    A.dmg = 0; A.killed.length = 0; A.dis = false;
  },

  /** A rainbow colour (Fun mode's beam), h 0…1, bright. */
  accelRainbow(h, v = 1) {
    const f = (n) => { const k = (n + h * 6) % 6; return v * (1 - Math.max(0, Math.min(k, 4 - k, 1)) * 0.75); };
    return [f(5), f(3), f(1)];
  },

  /** A new floor (or the round's over): every beam out. */
  accelClear() {
    if (!this.accels) return;
    for (const S of this.accels.values()) { if (S.windH) S.windH.stop(true); if (S.loop) S.loop.stop(); }
    this.accels.clear();
    const P = this.accelSparks; P.live.fill(0); P.count = 0;
    for (let i = 0; i < SPARKS; i++) this.accelSparkSp.hide(i);
    for (let i = 0; i < HALO; i++) this.accelHaloSp.hide(i);
    for (let i = 0; i < CORE; i++) this.accelCoreSp.hide(i);
    for (const sp of [this.accelHaloSp, this.accelCoreSp, this.accelSparkSp]) sp.flush();
    this.accelUsed = [0, 0];
    this.accelLight.intensity = 0;
  },
};
