// Run from Verity — his ball, changing between it and his true form, and his parcels' events, as everyone sees them
// (mixed into the game class: `this` is the game; the server side is server/games/runfromverity/forms.js, and the
// parcels themselves are drawn in parcels.js).
//
// The ball is the office game's: fifty centimetres of glossy lemon-yellow plastic with his face printed on. It
// rolls (his face going round with it), and when it stops it sits up and looks at you. Far off it smiles the way it
// always did; close up, the smile turns into the grin full of gritted teeth. Changing, as in the series: the face
// turns first, then he glitches between the two bodies, more and more of the new one, and then he's the other one.

import { makeVerity } from '../verity/engine/figures.js';
import { BALL_R } from '../verity/engine/office.js';
import { cellLit } from './engine/world.js';
import { ballAntlers } from './engine/wear.js';

/** What the ball can't do, and what he can still do from inside a parcel (the server says the same). */
export const NOT_BALL = ['lunge', 'sabotage', 'disguise', 'jump'];
export const FROM_BOX = ['flicker', 'sense', 'blackout'];

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const TAU = Math.PI * 2;
const lerpAngle = (a, b, t) => { let d = ((b - a + Math.PI) % TAU) - Math.PI; if (d < -Math.PI) d += TAU; return a + d * t; };

export const FormFxMixin = {
  formInit() {
    this.shiftSeen = null; // the change we've already made the noise for
  },

  /**
   * His ball, for one of him (H: his record; once the 3D engine's loaded). Its lighting is hooked up with the level's
   * (setupLevel). mine: the one you play (hidden when you look out through its face).
   */
  makeBall(H, mine = false) {
    const b = makeVerity(this.T);
    b.root.visible = false;
    b.antlers = ballAntlers(this.T, b);
    if (mine) b.root.traverse((o) => o.layers.set(1));
    this.scene.add(b.root);
    H.ball = b;
  },

  ballLit() {
    for (const H of this.vs) if (H.ball) H.ball.root.traverse((o) => { if (o.isMesh && o.material && !o.material.userData.cellLit) cellLit(o.material, this.Ufig || this.U); }); // (his own colour in Fun mode too)
  },

  /** Which of him to draw: the ball, his true form, or (mid-change) flickering from one to the other. */
  formShow(sv, now) {
    if (sv.st === 'shift' && sv.shift) {
      const s = sv.shift;
      const k = clamp((now - s.at) / Math.max(1, s.until - s.at), 0, 1);
      if (k < 0.3) return { form: s.from, k, turning: true };
      const to = Math.random() < 0.2 + 0.8 * ((k - 0.3) / 0.7);
      return { form: to ? s.to : s.from, k, flicker: true };
    }
    return { form: sv.form === 'ball' ? 'ball' : 'big', k: 1 };
  },

  /** One of him's ball, this frame (H: his record: where he's drawn, his snapshot; show: formShow). */
  updateBall(H, dt, show) {
    const b = H.ball; const R = H.vr; const sv = H.v; const S = H.bs;
    const mine = this.isMine(H);
    if (!b) return;
    b.root.visible = true;
    const down = sv.st === 'down';
    const rolling = R.speed > 0.9 && !down && sv.st !== 'shift';
    const bk = sv.sz || (H.m && H.m.root.scale.x) || 1; // (a small one of him: a small ball (his hit shape's the same size: engine/guns.js bodyParts))
    if (b.root.scale.x !== bk) b.root.scale.setScalar(bk);
    if (rolling) S.roll += (R.speed * dt) / (BALL_R * bk);
    else { const up = Math.round(S.roll / TAU) * TAU; S.roll += (up - S.roll) * Math.min(1, dt * 5); }
    // who he's looking at: you (or the nearest of them), or where you're aiming if you're him
    let tgt = null; let near = 99;
    if (mine) {
      const f = [-Math.sin(this.viewYaw || 0), -Math.cos(this.viewYaw || 0)];
      tgt = [R.x + f[0] * 6, 0.6, R.z + f[1] * 6];
    } else {
      const cam = this.camera.position;
      if (this.role === 'hider' && this.status === 'alive') { near = Math.hypot(cam.x - R.x, cam.z - R.z); tgt = [cam.x, cam.y, cam.z]; }
      for (const r of this.remotes.values()) {
        if (r.t.s !== 'alive') continue;
        const d = Math.hypot(r.cur[0] - R.x, r.cur[2] - R.z);
        if (d < near) { near = d; tgt = [r.cur[0], r.cur[1] + 1.5, r.cur[2]]; }
      }
    }
    let yaw = R.yaw; let pitch = 0;
    if (!rolling && tgt && !down) {
      yaw = Math.atan2(-(tgt[0] - R.x), -(tgt[2] - R.z));
      pitch = clamp(Math.atan2(tgt[1] - BALL_R, Math.hypot(tgt[0] - R.x, tgt[2] - R.z)), -0.3, 0.8);
    }
    S.yaw = lerpAngle(S.yaw, yaw, Math.min(1, dt * (rolling ? 10 : 6)));
    S.pitch += (pitch - S.pitch) * Math.min(1, dt * 6);
    b.place(R.x, BALL_R * bk, R.z, S.yaw, down ? 0 : S.pitch);
    // his face: the smile far off, the gritted grin close up (and changing, or hurt)
    const F = b.face;
    const changing = Boolean(show && (show.turning || show.flicker));
    const menace = this.fun ? 0 : changing || sv.rage ? 1 : down ? 0 : clamp((11 - near) / 6, 0, 1); // (Fun mode: always his big smile)
    F.uMood.value += ((down ? (this.fun ? 0.3 : -0.7) : 1) - F.uMood.value) * Math.min(1, dt * 5);
    F.uGrit.value += (menace - F.uGrit.value) * Math.min(1, dt * 4);
    F.uBrow.value += ((down && !this.fun ? -0.6 : menace > 0.6 ? 0.85 : 0) - F.uBrow.value) * Math.min(1, dt * 4);
    F.uGlitch.value = this.fun ? 0 : down ? 0.8 + Math.random() * 0.2 : changing ? 0.6 + 0.4 * Math.random() : sv.flinch ? 0.4 : 0;
    S.blinkT -= dt;
    F.uBlink.value = S.blinkT > 0 && S.blinkT < 0.12 ? 1 : 0;
    if (S.blinkT < 0) S.blinkT = 1.5 + Math.random() * 3;
    const agitation = this.fun ? 0 : down || changing ? 1 : sv.flinch ? 0.7 : menace * 0.35;
    const landed = b.update(dt, rolling ? 0 : R.speed, agitation, rolling ? 'roll' : 'ground', S.roll);
    // sounds: rolling over the carpet, the odd hop, a giggle when he's close
    const at = [R.x, 0.25, R.z];
    const d = this.camDist(at);
    if (this.audio) {
      if (rolling && (S.rollT -= dt) <= 0) { S.rollT = 0.22; if (d < 18 || mine) this.audio.roll(at, R.speed, mine ? 0.5 : this.muffle(at)); }
      if (landed && d < 10) this.audio.bounce(at, 0.25);
      if (!mine && near < 12 && !down && (S.giggleT -= dt) <= 0) { S.giggleT = 6 + Math.random() * 7; this.audio.giggle(at); }
    }
    // a little of his colour on the carpet round him (his type's: typefx.js)
    if (!down && !sv.rage) {
      H.light.position.set(R.x, 0.55 * bk, R.z);
      H.light.color.set(this.ballGlow(H));
      H.light.intensity = 0.35;
    }
    if (this.role === 'hider' && this.status === 'alive') this.nearFear = Math.max(this.nearFear || 0, clamp(1 - (near - 2) / 14, 0, 1) * 0.36);
  },

  // ------------------------------------------------------------- the events
  /** Returns true if it was one of these. */
  onFormEvent(type, p) {
    const A = this.audio; const me = this.ctx.me;
    const H = this.hOf(p.vi);
    const mine = this.isMine(H); // (it's you)
    const ours = this.role === 'verity'; // (you're one of him)
    const P = this.parcelFx;
    switch (type) {
      case 'vt': // (only the Veritys get where they are while one's in a parcel, or looks like one of them)
        this.applyVeritys(p.vs);
        return true;
      case 'shift': {
        const at = [p.x, 1.2, p.z];
        const d = this.camDist(at);
        if (A && (d < 30 || mine)) A.transform(at, p.to === 'big');
        if (mine) this.glitch = Math.max(this.glitch, 0.7);
        else if (d < 20) this.glitch = Math.max(this.glitch, 0.5 * (1 - d / 20));
        if (p.to === 'big') this.shakeNear(at, 0.5, 14);
        setTimeout(() => { if (!this.destroyed && this.sparkMat) this.addSparks([p.x, p.to === 'big' ? 1.2 : 0.4, p.z], 16, this.sparkMat); }, (p.until - this.ctx.serverNow()) * 0.35);
        if (mine) this.message(p.to === 'ball' ? `Your ball. Fast and small, but it can't take anyone. ${this.keyHint('verity', 'form')} to grow.` : 'Your true form.', 1600);
        return true;
      }
      case 'shifted':
        if (H) H.m.resetFeet();
        return true;
      case 'parcels':
        if (P) P.sync(p.list || [], true);
        this.state.parcelsUntil = p.until;
        if (!ours) this.message(`📦 Parcels are coming down all over the level. ${this.vs.length > 1 ? 'Any of them' : 'He'} can hide in any of them: shoot one, or open it (${this.keyHint('hider', 'use')}).`, 3800, 'bad');
        return true;
      case 'parcelsMine':
        if (P && p.list) P.sync(p.list, false);
        this.message(mine ? `📦 ${p.n} parcels, all over the level. ${this.keyHint('verity', 'boxes')} right next to one to climb in. ${this.clickHint('verity')} to burst out at them.` : `📦 ${this.vLabel(H)} sent for parcels: ${this.keyHint('verity', 'boxes')} right next to one to climb in.`, 3200, 'good');
        return true;
      case 'parcelsGone':
        if (P) for (const id of p.ids || []) P.gone(id, p.how === 'replaced' ? 'replaced' : 'expired');
        return true;
      case 'parcelGone':
        if (P) P.gone(p.id, p.how);
        if (p.by === me) this.message('Empty. (That round\'s gone.)', 1500);
        if (ours && p.how === 'shot') this.message(`${this.nameOf(p.by)} shot one of your parcels. It was empty.`, 1600);
        return true;
      case 'boxIn':
        if (P) P.boxIn(p);
        if (p.mine) {
          this.message('In the parcel. They can\'t tell which one.', 2600, 'good');
          this.glitch = Math.max(this.glitch, 0.3);
        } else if (this.role === 'hider') this.warn(`${this.vs.length > 1 ? this.vLabel(H) : 'He'} climbed into a parcel. You saw which one.`, 2400);
        return true;
      case 'boxOut': {
        if (P) P.gone(p.id, p.how === 'quiet' || p.how === 'expired' ? 'quiet' : 'him');
        if (H && H.vr) { H.vr.x = p.x; H.vr.z = p.z; H.vr.yaw = p.yaw; H.vr.speed = 0; }
        if (H) H.m.resetFeet();
        const at = [p.x, 1, p.z];
        const d = this.camDist(at);
        if (p.how === 'burst') {
          // out of it at you: a jump scare for anyone close
          if (A && d < 30) { A.lunge(at); A.glitch(at, 0.8); }
          this.shakeNear(at, 0.9, 10);
          if (!mine && d < 9) { this.glitch = Math.max(this.glitch, 0.6); this.red = Math.max(this.red, 0.25); }
          if (this.role === 'hider' && d < 14) this.warn('HE WAS IN THE PARCEL.', 2200);
        } else if (p.how === 'shot' || p.how === 'opened' || p.how === 'crushed') {
          if (A && d < 30) A.yell(at, true);
          if (mine) this.message(p.how === 'opened' ? `${this.nameOf(p.by)} found you.` : p.how === 'shot' ? `${this.nameOf(p.by)} shot your parcel.` : 'The ceiling came down on your parcel.', 2000, 'bad');
          else if (p.by === me) this.message(p.how === 'opened' ? 'IT\'S HIM. Get back and shoot!' : 'It was him!', 2200, 'good');
          else if (this.role === 'hider' && d < 20) this.warn('He was in one of the parcels!', 2000);
        }
        return true;
      }
      case 'boxOpened':
        if (!p.him) {
          if (P) P.gone(p.id, 'opened');
          if (p.by === me) this.message('Empty. Just a jack-in-the-box... and he heard that.', 2200, 'bad');
          if (ours) this.message(`${this.nameOf(p.by)} opened one of your parcels (it's on your map).`, 1800);
        }
        return true;
      default:
        return false;
    }
  },

  /** What he can do with his parcels right now, at the bottom of his screen. */
  formPrompt() {
    const v = this.v;
    if (!v || this.role !== 'verity') return '';
    if (v.st === 'box') return `${this.clickHint('verity')}: burst out at them · ${this.keyHint('verity', 'boxes')}: climb out quietly · ${this.moveKeys('verity')}: shuffle along`;
    if (v.st !== 'hunt' || !this.parcelFx || !this.parcelFx.size) return '';
    const big = v.form !== 'ball';
    const reach = (this.state.rules && this.state.rules.boxReach) || 2.4;
    return this.parcelFx.climbable(this.p.pos[0], this.p.pos[2], this.bodyYaw, big, reach) ? `${this.keyHint('verity', 'boxes')}: Climb into the parcel` : '';
  },
};
