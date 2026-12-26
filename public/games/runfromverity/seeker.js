// Run from Verity — playing Verity (mixed into the game class: `this` is the game). He crawls (heavy, a little slow
// to turn), lunges, tears through their boxes when he walks into them, grabs, and uses his abilities. As his ball he
// rolls (fast, low down, and the ball can't grab); in a parcel he shuffles along slowly and looks out through its
// hand hole. The camera sits behind and above his back (or the ball, or the parcel), or looks out through his eyes
// (his own head hidden), and never through a wall. Whichever type he is (vtypes.js): Falsity, disguised, walks and
// looks out at their height; the Lord walks straight through walls (the server brings them down).

import * as M from './engine/maze.js';
import { ABILITIES } from './hud.js';
import { FROM_BOX, NOT_BALL } from './forms.js';
import { limbSpeed } from './engine/guns.js';
import { typeOf, vRad } from './engine/vtypes.js';
import { mirrorNear } from './engine/events.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lookDir = (yaw, pitch = 0) => [-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)];
const lerpAngle = (a, b, t) => { let d = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI; if (d < -Math.PI) d += Math.PI * 2; return a + d * t; };
const TAUNT_ORDER = [3, 2, 1, 4, 0, 6, 5, 10, 7, 9, 11, 8, 12];
const HOLD_BACK = 0.3; // s: back to his true form (out of his ball, out of Falsity's disguise) is a hold, not a tap

export const SeekerMixin = {
  seekerInit() {
    this.bodyYaw = this.p.yaw;
    this.lungeUntil = 0;
    this.flinchUntil = 0;
    this.breakAt = 0;
    this.tauntI = 0;
    this.bigMap = false;
    this.fpEye = null;
    this.swipeT = 0;
  },

  /** A key (whichever does what: keys.js). */
  seekerKey(e, down) {
    if (!down || e.repeat) return;
    const c = e.code;
    // gone: 1, 2 or 3 picks where he comes back from (their own keys: keys.js 'other', so they can share a key with his)
    const back = this.v && this.v.st === 'gone' ? ['back1', 'back2', 'back3'].indexOf(this.actionOf('other', c)) : -1; // (not false: false >= 0 is true, and every key would go here)
    if (back >= 0) { this.ctx.send('comeback', { i: back }); return; }
    const act = this.actionOf('verity', c);
    if (act === 'sabotage' && this.eventId === 'cashout') { this.stealPress(c); return; } // (Cashout: held at the cashout, it steals: cashoutfx.js)
    if (this.needsHold(act)) { this.backHold = { act, code: c, t: 0 }; return; } // (held HOLD_BACK s: seekerUpdate)
    if (ABILITIES.some((a) => a.k === act)) { this.useAbility(act); return; } // (the special too: useAbility works out which)
    if (act === 'taunt') this.taunt();
    else if (act === 'mirror') { if (this.eventId === 'otherside') this.ctx.send('mirror', {}); } // (The Other Side)
    else if (act === 'camera') { this.prefs.third = !this.prefs.third; this.save(); this.message(this.prefs.third ? 'Camera: behind him' : 'Camera: through his eyes', 1200); } else if (act === 'map') this.bigMap = !this.bigMap;
  },

  /** Is this key turning him back into his true form (his ball → him; Falsity's disguise off)? Those take a hold. */
  needsHold(act) {
    return this.role === 'verity' && ((act === 'form' && this.isBall() && this.v.st !== 'shift') || (act === 'special' && Boolean(this.v && this.v.dis)));
  },

  /** Holding it (a key: still down in this.keys; an ability button: hold.down till the pointer's up): HOLD_BACK s and it goes. */
  updateBackHold(dt) {
    const B = this.backHold;
    if (!B) return;
    if (!this.needsHold(B.act)) { this.backHold = null; return; } // (it's over anyway: the server ended it)
    if (B.code ? !this.keys.has(B.code) : !B.down) {
      this.backHold = null;
      this.message(`Hold ${B.code ? this.keyHint('verity', B.act) : 'it'} to ${B.act === 'form' ? 'grow back' : 'drop the disguise'}.`, 1300);
      return;
    }
    B.t += dt;
    if (B.t >= HOLD_BACK) { this.backHold = null; this.useAbility(B.act); }
  },

  seekerMouse(button, down) {
    if (down && button === 0) this.attack();
  },

  /**
   * In the middle of a kill (pinning someone, or eating them): he's frozen over them till it's over (no moving, no
   * turning, no aiming his head; the server holds him too), so his hit parts stay where everyone sees him.
   */
  killing() {
    const v = this.role === 'verity' && this.v;
    return Boolean(v && this.myI != null && v.i === this.myI && (v.st === 'grab' || v.st === 'eat'));
  },

  /** Can he move and act right now? */
  free() {
    const v = this.v; const s = this.state;
    return Boolean(v && s && v.st === 'hunt' && !v.frozen && !v.stone && !v.stun && this.ctx.serverNow() >= s.huntAt && !this.ride && !(this.ctx.serverNow() < (this.dropUntil || 0))); // (stun: a riot shield broke on him: gearfx.js; dropUntil: falling out of a vent: ventfx.js)
  },

  /** In a parcel (and able to shuffle along in it). */
  boxed() {
    const v = this.v;
    return Boolean(v && v.st === 'box' && !v.frozen);
  },

  /** His ball (not mid-change). */
  isBall() { return Boolean(this.v && this.v.form === 'ball'); },

  /** Which type you are (vtypes.js). */
  myType() { return typeOf(this.v && this.v.type); },

  /** How big you are (the server's sz: Baby Verity, Hunting Season's, Infection's small ones; Colossus over 1). */
  mySize() { return (this.v && this.v.sz) || (this.v && this.v.sm ? 0.6 : 1); },
  /** How wide you are to walk, at your size (the server's the same: index.js vRad). */
  myRad() { return vRad(this.mySize(), M.VERITY_R); },

  /** The Lord (not in a parcel): walls don't stop him. */
  throughWalls() { return Boolean((this.myType().walls || (this.v && this.v.sz > 1)) && !this.boxed()); }, // (Colossus too: walls come down as he walks)

  seekerRects() {
    const out = [];
    if (this.throughWalls()) return out;
    for (const b of this.blocks.values()) out.push(M.blockRect(b.c, b.r));
    if (this.map.exit && this.map.exit.door) out.push(this.map.exit.door); // the way out isn't for him
    if (this.objs) out.push(...this.objSealRects(this.p.pos[0], this.p.pos[2], this.isBall() || this.boxed() ? 0.3 : this.myRad())); // (objects sealing a passage: smash through: objectsfx.js)
    // (his ball, or the parcel he's in, bumps into the other parcels: his true form just steps over them)
    if ((this.isBall() || this.boxed()) && this.parcelFx) out.push(...this.parcelFx.rects(this.p.pos[0], this.p.pos[2], 0.3));
    return out;
  },

  seekerUpdate(dt) {
    const p = this.p; const v = this.v; const s = this.state;
    const now = this.ctx.serverNow();
    this.updateBackHold(dt);
    const boxed = this.boxed();
    const ball = this.isBall();
    const free = this.free() || boxed;
    const rules = s.rules || {};
    // his body turns after the camera, a little slowly (he's big)
    this.bodyYaw = lerpAngle(this.bodyYaw, p.yaw, Math.min(1, dt * (now < this.lungeUntil ? 3.5 : 7)));
    if (this.killing()) {
      // frozen over them: his body where the server has it, the camera turned to them and looking down at them
      this.bodyYaw = lerpAngle(this.bodyYaw, v.yaw, Math.min(1, dt * 12));
      p.yaw = lerpAngle(p.yaw, v.yaw, Math.min(1, dt * 6));
      p.pitch += (-0.32 - p.pitch) * Math.min(1, dt * 4);
    }
    if (!free) { p.vel[0] *= 0.8; p.vel[1] *= 0.8; p.moving = false; return; }
    const act = this.active;
    const held = (id) => this.held('verity', id);
    let fwd = act ? (held('forward') ? 1 : 0) - (held('back') ? 1 : 0) : 0;
    let str = act ? (held('right') ? 1 : 0) - (held('left') ? 1 : 0) : 0;
    if (act && this.touch) { fwd += this.touchMove[1]; str += this.touchMove[0]; }
    const lunging = now < this.lungeUntil && !ball && !boxed;
    if (lunging) { fwd = Math.max(fwd, 1); }
    const len = Math.hypot(fwd, str);
    let speed = lunging ? (rules.lunge || 6.4) : ball ? (rules.ball || (rules.crawl || 3.0) * 1.3) : (rules.crawl || 3.0);
    if (boxed) speed = (rules.creep || 0.85) * 0.92; // (shuffling along in a parcel)
    else {
      if (v.rage) speed *= 1.12;
      if (this.final) speed *= 1.1;
      if (now < this.flinchUntil) speed *= 0.5;
      speed *= this.slowMul(); // (the Snow Cannon's burst: gearfx.js)
      if (fwd < 0 && !ball) speed *= 0.7;
      if (this.eventId !== 'colossus') speed *= limbSpeed(v && v.limbs, now); // (limbs they've shot out: much slower till they grow back. Colossus: the giant isn't slowed, as on the server: limbMul)
    }
    speed *= M.wadeHim(this.map, p.pos[0], p.pos[2]); // (wading: the Poolrooms' water slows him too)
    const sy = Math.sin(p.yaw); const cy = Math.cos(p.yaw);
    let wx = -sy * fwd + cy * str * 0.8; let wz = -cy * fwd - sy * str * 0.8;
    if (len > 0) { const m = Math.min(1, len) / len; wx *= m * speed; wz *= m * speed; }
    const a = Math.min(1, dt * (lunging ? 8 : 5));
    p.vel[0] += (wx - p.vel[0]) * a;
    p.vel[1] += (wz - p.vel[1]) * a;
    const rects = this.seekerRects();
    const bx = p.pos[0]; const bz = p.pos[2];
    const small = ball || boxed || Boolean(v && v.dis);
    const lord = this.throughWalls();
    // (the Lord: straight through, walls and all)
    let [nx, nz] = lord ? [bx + p.vel[0] * dt, bz + p.vel[1] * dt] : M.slide(this.map, bx, bz, p.vel[0] * dt, p.vel[1] * dt, small ? 0.3 : this.myRad(), rects);
    nx = clamp(nx, 0.45, this.map.W - 0.45); nz = clamp(nz, 0.45, this.map.D - 0.45);
    // his face stops at a wall instead of going through it (his head is well out in front of his hips)
    const hf = lookDir(this.bodyYaw);
    const hs = Math.min(1, this.mySize()); // (a small one's face is nearer, and smaller)
    const headIn = (x, z) => M.blocked(this.map, x + hf[0] * M.HEAD_REACH * hs, z + hf[2] * M.HEAD_REACH * hs, M.HEAD_R * hs, rects);
    if (!small && !lord && headIn(nx, nz) && !headIn(bx, bz)) {
      // slide along it if one way's clear
      if (!headIn(nx, bz)) { nz = bz; p.vel[1] *= 0.3; } else if (!headIn(bx, nz)) { nx = bx; p.vel[0] *= 0.3; } else { nx = bx; nz = bz; p.vel[0] *= 0.3; p.vel[1] *= 0.3; }
    }
    p.pos[0] = nx; p.pos[2] = nz;
    p.moving = Math.hypot(nx - bx, nz - bz) > 0.002;
    // walked into their boxes: tear through (his true form: the ball just bumps into them; the Lord doesn't notice them)
    if (!small && !lord && len > 0.1 && now - this.breakAt > 400) {
      const f = lookDir(this.bodyYaw);
      const hx = p.pos[0] + f[0] * 1.3 * hs; const hz = p.pos[2] + f[2] * 1.3 * hs;
      for (const [, b] of this.blocks) {
        const rc = M.blockRect(b.c, b.r);
        const near = (x, z) => Math.hypot(Math.max(rc[0] - x, 0, x - rc[2]), Math.max(rc[1] - z, 0, z - rc[3]));
        const ahead = ((rc[0] + rc[2]) / 2 - p.pos[0]) * wx + ((rc[1] + rc[3]) / 2 - p.pos[2]) * wz > 0;
        if (ahead && (near(hx, hz) < 0.4 || near(p.pos[0], p.pos[2]) < this.myRad() + 0.2)) {
          this.breakAt = now;
          this.ctx.send('break', { c: b.c, r: b.r });
          break;
        }
      }
    }
  },

  seekerCamera(dt) {
    if (this.inVent()) return this.ventCamera(dt); // (up in the vents, looking down through a grate: ventfx.js)
    const p = this.p; const v = this.v; const map = this.map;
    let yaw = p.yaw; let pitch = p.pitch;
    let eye;
    const down = v && v.st === 'down';
    const boxed = v && v.st === 'box';
    if (v && v.dis && !down) {
      // Falsity, looking like one of them: their eyes (or just behind, at their height)
      this.fpEye = null;
      if (!this.prefs.third) { this.camera.layers.disable(1); return { eye: [p.pos[0], M.EYE, p.pos[2]], yaw, pitch, fov: this.prefs.fov, roll: 0 }; }
      this.camera.layers.enable(1);
      const dir = lookDir(yaw, pitch);
      const pivot = [p.pos[0], 1.75, p.pos[2]];
      let dist = 2.2;
      const hz = Math.hypot(dir[0], dir[2]);
      if (hz > 0.05) { const t = M.raycast(map, pivot[0], pivot[2], -dir[0], -dir[2], dist * hz + 0.35, null); dist = Math.min(dist, Math.max(0.2, (t - 0.3) / hz)); }
      return { eye: [pivot[0] - dir[0] * dist, clamp(pivot[1] - dir[1] * dist, 0.4, this.ceil - 0.1), pivot[2] - dir[2] * dist], yaw, pitch, fov: this.prefs.fov, roll: 0 };
    }
    if ((boxed || (v && v.form === 'ball' && v.st !== 'shift')) && !down) {
      this.fpEye = null;
      if (!this.prefs.third) {
        // out through the parcel's hand hole, or the ball's face: down on the carpet
        this.camera.layers.disable(1);
        return { eye: [p.pos[0], boxed ? 0.42 : 0.42 * Math.min(1, this.mySize()), p.pos[2]], yaw, pitch, fov: this.prefs.fov + (boxed ? -6 : 8), roll: 0 };
      }
      // behind and above it, low (pulled in when a wall's in the way)
      this.camera.layers.enable(1);
      const dir = lookDir(yaw, pitch);
      const bk = boxed ? 1 : Math.min(1, this.mySize()); // (a small one's ball: small, the camera nearer)
      const pivot = [p.pos[0], boxed ? 1.15 : 0.95 * (0.5 + 0.5 * bk), p.pos[2]];
      let dist = boxed ? 2.0 : 1.9 * (0.5 + 0.5 * bk);
      const hz = Math.hypot(dir[0], dir[2]);
      if (hz > 0.05) {
        const t = M.raycast(map, pivot[0], pivot[2], -dir[0], -dir[2], dist * hz + 0.35, null);
        dist = Math.min(dist, Math.max(0.2, (t - 0.3) / hz));
      }
      eye = [pivot[0] - dir[0] * dist, clamp(pivot[1] - dir[1] * dist, 0.3, this.ceil - 0.1), pivot[2] - dir[2] * dist];
      return { eye, yaw, pitch, fov: this.prefs.fov, roll: 0 };
    }
    if (!this.prefs.third && this.monster && !down) {
      // through his eyes (kept on this side of any wall his head pokes into)
      const head = this.monster.headWorld(this.tmpHead || (this.tmpHead = new this.T.Vector3()));
      let hx = head.x; let hz = head.z;
      const dx = hx - p.pos[0]; const dz = hz - p.pos[2]; const d = Math.hypot(dx, dz);
      if (d > 0.05) {
        const t = M.raycast(map, p.pos[0], p.pos[2], dx, dz, d + 0.3, this.blockMap());
        if (t < d + 0.3) { const k = Math.max(0, t - 0.3) / d; hx = p.pos[0] + dx * k; hz = p.pos[2] + dz * k; }
      }
      const want = [hx, clamp(head.y + 0.05, 0.5, this.ceil - 0.12), hz];
      if (!this.fpEye) this.fpEye = want.slice();
      const kk = 1 - Math.exp(-16 * dt);
      for (let i = 0; i < 3; i++) this.fpEye[i] += (want[i] - this.fpEye[i]) * kk;
      eye = this.fpEye.slice();
      this.camera.layers.disable(1);
    } else {
      // up under the ceiling, just behind his shoulders, in the middle of the corridor: looking down it over his
      // head, his back and arms low in the view (pulled in when a wall's in the way, and eased back out)
      this.fpEye = null;
      this.camera.layers.enable(1);
      const f = lookDir(yaw);
      const sz = this.mySize(); // (Colossus: further forward and further back, over that great back. A small one (Baby Verity, Hunting Season's): lower, and nearer)
      const lo = Math.min(1, sz); const pivot = down ? [p.pos[0], 1.4 * (0.4 + 0.6 * lo), p.pos[2]] : [p.pos[0] + f[0] * 0.5 * sz, 2.64 * (0.35 + 0.65 * lo), p.pos[2] + f[2] * 0.5 * sz];
      const dir = lookDir(yaw, pitch);
      let want = (down ? 3.4 : 1.7) * Math.max(0.4 + 0.6 * lo, Math.min(sz, 1.8));
      const hz = Math.hypot(dir[0], dir[2]);
      if (hz > 0.05) {
        const t = M.raycast(map, pivot[0], pivot[2], -dir[0], -dir[2], want * hz + 0.35, this.blockMap());
        want = Math.min(want, Math.max(0.2, (t - 0.3) / hz));
      }
      // (straight in when a wall comes between; back out gently, so the view doesn't jump about in the corridors)
      this.camPull = this.camPull == null || want < this.camPull ? want : this.camPull + (want - this.camPull) * Math.min(1, dt * 3);
      const dist = this.camPull;
      eye = [pivot[0] - dir[0] * dist, clamp(pivot[1] - dir[1] * dist, 0.45, this.ceil - 0.08), pivot[2] - dir[2] * dist];
    }
    if (down) { pitch = -0.25 + Math.sin(this.time * 2) * 0.03; }
    const fov = this.prefs.fov + (this.prefs.third ? 5 : 8) + (this.ctx.serverNow() < this.lungeUntil ? 9 : 0);
    return { eye, yaw, pitch, fov, roll: down ? 0.25 : 0 };
  },

  useAbility(k) {
    if (this.role !== 'verity') return;
    if (k === 'special') {
      // whichever his type has (vtypes.js): Falsity's disguise, Obesity's jump, the Lord's copies; the others have none
      const T = this.myType();
      if (!T.special) { this.message(`${T.name} has no special: ${T.perk}`, 2200); return; }
      k = T.special;
      if (k === 'decoys' || (k === 'disguise' && this.v && this.v.dis)) { this.ctx.send('ability', { k, r: [this.viewYaw, this.viewPitch] }); return; } // (calling them, sending them away, dropping it: any time)
    }
    const boxed = this.boxed();
    if (boxed && k !== 'boxes' && !FROM_BOX.includes(k)) { this.message(`Not from inside a parcel. Get out first (${this.keyHint('verity', 'boxes')}).`, 1400); this.audio.beep(false); return; }
    if (!this.free() && !boxed) { this.message(this.ctx.serverNow() < (this.state.huntAt || 0) ? "You can't yet. They're still hiding." : "You can't right now.", 1200); return; }
    if (this.isBall() && NOT_BALL.includes(k)) { this.message(`Not as a ball. Grow first (${this.keyHint('verity', 'form')}).`, 1400); this.audio.beep(false); return; }
    if (k === 'sabotage' && !this.breakerNear()) { this.message(this.exitOpen ? "The exit's open: too late for that." : "Get right up to a breaker that's on.", 1400); this.audio.beep(false); return; }
    // (changing form and the parcels have their own rules: the server says if it's too soon)
    const at = (this.cds && this.cds[k]) || 0;
    if (k !== 'form' && k !== 'boxes' && at > this.ctx.serverNow()) { this.audio.beep(false); return; }
    this.ctx.send('ability', { k, r: [this.viewYaw, this.viewPitch] });
  },

  attack() {
    if (this.boxed()) { this.ctx.send('attack', {}); return; } // out of the parcel, at them
    if (!this.free()) return;
    if (this.v && this.v.dis) { this.ctx.send('attack', {}); return; } // (out of the disguise, at them)
    if (this.isBall()) { this.message(`The ball can't grab anyone. ${this.keyHint('verity', 'form')} to grow.`, 1400); return; }
    this.swipeT = 0.45;
    this.ctx.send('attack', {});
  },

  taunt() {
    const i = TAUNT_ORDER[this.tauntI++ % TAUNT_ORDER.length];
    this.ctx.send('taunt', { i });
  },

  /**
   * A breaker that's on, right by him (within reach of his hips or his head, this side of its wall): the one he'd
   * smash. The server decides for sure (breakerInReach); this is for the prompt and the button.
   */
  breakerNear() {
    if (!this.map || this.exitOpen || this.isBall() || this.boxed()) return null;
    const p = this.p.pos; const f = lookDir(this.bodyYaw);
    const head = [p[0] + f[0] * 1.6, p[2] + f[2] * 1.6];
    let best = null; let bd = 2.7;
    for (const b of this.map.breakers) {
      if (!(this.breakerState[b.id] || {}).done) continue;
      const bf = lookDir(b.yaw); const front = [b.x + bf[0] * 0.35, b.z + bf[2] * 0.35];
      const d = Math.min(Math.hypot(front[0] - p[0], front[1] - p[2]), Math.hypot(front[0] - head[0], front[1] - head[1]));
      if (d < bd && M.los(this.map, [p[0], p[2]], front, this.blockMap())) { bd = d; best = b; }
    }
    return best;
  },

  /** The Other Side: what his mirror key does here (the same rule as the server's useMirror: engine/events.js mirrorNear), or ''. */
  mirrorPrompt() {
    if (this.eventId !== 'otherside' || !this.mirrorSpots || this.role !== 'verity' || !this.v || this.v.st !== 'hunt' || !mirrorNear(this.mirrorSpots, this.p.pos[0], this.p.pos[2], true)) return '';
    const left = Math.ceil(((this.mirrorAt || 0) - this.ctx.serverNow()) / 1000);
    return left > 0 ? `🪞 The mirror will take you again in ${left} s` : `${this.keyHint('verity', 'mirror')}: 🪞 Step through the mirror (${this.v.sd ? 'to their side' : this.fun ? 'to the gloomy side' : 'to the rotted side'})`;
  },

  /** What he can do to the breaker he's next to (for the prompt). */
  sabotagePrompt() {
    if (this.eventId === 'cashout') return this.free() ? this.stealPrompt() : ''; // (Cashout: cashoutfx.js)
    if (this.eventId === 'warzone') return ''; // (Warzone: the breakers stay on)
    if (!this.free() || !this.breakerNear()) return '';
    const left = Math.ceil((((this.cds && this.cds.sabotage) || 0) - this.ctx.serverNow()) / 1000);
    return left > 0 ? `💥 You can smash this breaker in ${left} s` : `${this.keyHint('verity', 'sabotage')}: 💥 Smash the breaker`;
  },
};
