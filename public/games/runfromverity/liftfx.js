// Run from Verity — the elevator and the floors, in the browser (mixed into the game class: `this` is the game). The
// server runs them (server/games/runfromverity/index.js: liftCheck, depart, arrive; parts.js; engine/floors.js);
// here they're drawn and heard: the doors opening once the breakers power it, closing (as slowly as the server
// closes them) once everyone's in, opening again if someone steps out; the ride (the doors shut, the hum, the car
// shuddering, the indicator counting up; everyone not in it sees black while the next floor's built); and the doors
// opening on it. Floor 2: the ride that breaks down on the way (a bang, the car dropping, sparks, the light dying,
// its alarm bell, the grind, the crunch as it sticks), its jammed doors (prying them: the crack widening, the steel
// groaning), the parts (their tags blinking and chirping out in the dark; the one you carry in your left hand; each
// fitted in the panel at the back of the car), and its button. The car itself: engine/lift.js. Swapping the level:
// client.js newFloor.

import * as M from './engine/maze.js';
import { floorOf } from './engine/floors.js';
import { PARTS, PART, theName } from './engine/parts.js';
import { blinkTags, makePart } from './engine/partmodels.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
/** When the ride to floor 2 breaks down (its share of the ride), and when it sticks. */
const BREAK = { at: 0.38, stick: 0.88 };

export const LiftFxMixin = {
  /** The elevator's events (true: it was one of them). */
  onLiftEvent(type, p) {
    switch (type) {
      case 'lift': this.onLift(p); return true;
      case 'liftWait': this.liftWait = p; return true;
      case 'overtime':
        if (p.fixed) this.message(this.role === 'verity' ? "⏳ Their time's up, but the elevator waits a minute more for them. Stop them getting in it." : "⏳ Time's up, but the elevator waits a minute more. Get in, all of you: it goes as soon as you're all inside.", 5000, this.role === 'verity' ? 'bad' : 'good');
        else this.message(this.role === 'verity' ? "⏳ Their time's up, but the elevator came for them anyway. Stop them getting in it." : "⏳ Time's up, but the elevator came for you anyway. Get in, all of you: it waits a minute more.", 5000, this.role === 'verity' ? 'bad' : 'good');
        return true;
      case 'rise': {
        const H = this.hOf(p.vi);
        if (this.isMine(H)) this.message("You're up the stairs. Hunt them.", 2500, 'good');
        else if (this.role === 'hider') this.message(`🫥 ${H && H.v && H.v.id ? this.nameOf(H.v.id) : 'Another of him'} came up the stairs. One more of him is hunting.`, 3200, 'bad');
        return true;
      }
      case 'pry': this.onPry(p); return true;
      case 'fit': this.onFit(p); return true;
      case 'part': this.onPart(p); return true;
      case 'liftButton': {
        const left = (p.left || []).map((id) => (PARTS[id] || {}).name.toLowerCase()).join(', ');
        const why = { broken: `It won't go yet: it still needs ${left || 'its parts'}.`, out: "The button's inside the car.", jammed: 'Pry its doors open first.' }[p.why];
        if (why) { this.message(`🛗 ${why}`, 2200); if (this.audio) this.audio.beep(false); }
        return true;
      }
      default: return false;
    }
  },

  /** Is the one you are (or watch) in the elevator's car? */
  inCarNow(m = -0.2) {
    const map = this.map;
    if (!map || !map.lift) return false;
    if (this.role === 'hider' && this.status === 'alive') return M.inCar(map, this.p.pos[0], this.p.pos[2], m);
    const c = this.camera.position;
    return M.inCar(map, c.x, c.z, m);
  },

  onLift(p) {
    const A = this.audio; const lf = this.map.lift; const L = this.level.lift;
    const at = lf ? [lf.x, 1.4, lf.z] : null;
    const inside = this.inCarNow();
    if (p.closing === true) {
      this.liftClose = { at: p.at, until: p.until };
      if (A && at) A.liftDoors(at, false, inside ? 0 : this.muffle(at));
      if (inside) this.message("🛗 Everyone's in. The doors are closing…", 2200, 'good');
    } else if (p.closing === false) {
      this.liftClose = null;
      if (A && at) A.liftDoors(at, true, inside ? 0 : this.muffle(at));
      if (inside || (this.role === 'hider' && this.status === 'alive' && at && this.camDist(at) < 12)) {
        const why = { him: "🛗 The doors won't close: something's in the doorway with you.", grabbed: "🛗 He's got someone! The doors open again.", out: '🛗 Someone stepped out: the doors open again.' }[p.why];
        if (why) this.message(why, 2400, 'bad');
      }
    } else if (p.ride) {
      // the doors shut, and it goes (the next floor's state comes straight after: client.js newFloor)
      this.liftClose = null;
      this.ride = { at: p.at, until: p.until, from: p.from, to: p.to, ...(p.stuck ? { stuck: true } : {}) };
      this.rideBroke = false; this.rideStuck = false; this.camDip = 0; this.dipAt = null;
      if (M.shutLift(this.map)) this.level.field.reopen();
      if (L) L.setOpen(false, true);
      this.p.vel = [0, 0];
      if (this.role === 'hider') this.releaseBreaker();
      this.placing = false;
      if (A) A.liftClunk(inside ? null : at, inside ? 0 : this.muffle(at));
      if (this.role === 'hider' && this.status === 'alive') this.message(`🛗 Going up to floor ${p.to}…`, 3000);
      else if (this.role === 'verity') this.message(`⬆️ They're going up to floor ${p.to}. So are you.`, 3500, 'bad');
      else this.message(`🛗 The elevator's going up to floor ${p.to}.`, 3000);
    } else if (p.arrive) {
      this.ride = null; this.rideBroke = false; this.camDip = 0;
      if (A) A.liftGrind(false);
      const F = floorOf(this.state && this.state.floorId);
      if (p.stuck) {
        // (floor 2: it's stuck, its doors jammed; no chime)
        if (L) { L.setFloor(p.floor); L.setJammed(true); }
        this.liftJammed = true;
        this.interactDirty = true;
        const use = this.keyHint('hider', 'use');
        if (this.role === 'verity') this.message(`${F.title}: the warehouse. ${F.him}`, 5500, 'bad');
        else this.message(`🛗 It's broken down, and the doors are jammed. Hold ${use} on them to pry them open (quicker with more of you).`, 6500, 'bad');
        return;
      }
      if (M.openLift(this.map)) { this.level.field.reopen(); this.mapBases = {}; }
      if (L) { L.setOpen(true); L.setPower(true); L.setFloor(p.floor); }
      if (A) { A.liftClunk(inside ? null : at, inside ? 0 : this.muffle(at)); A.liftDing(at, inside ? 0 : this.muffle(at)); A.liftDoors(at, true, inside ? 0 : this.muffle(at)); }
      if (this.role === 'verity') this.message(`${F.title}. ${F.him}`, 5000, 'bad');
      else this.message(`🛗 ${F.title}. ${F.goal}`, 6000, 'good');
    } else if (p.pried) {
      // (floor 2: the jammed doors are open: pried, or they gave way)
      this.liftJammed = false;
      if (M.openLift(this.map)) { this.level.field.reopen(); this.mapBases = {}; }
      if (L) { L.setJammed(false); L.setOpen(true); }
      this.prying = false; this.pryP = 1;
      this.interactDirty = true;
      if (A && at) A.pryOpen(inside ? null : at, inside ? 0 : this.muffle(at));
      this.shakeNear(at || [0, 0, 0], 0.4, 6);
      const left = this.partsLeft();
      if (this.role === 'hider') {
        const names = (p.by || []).filter((id) => id !== this.ctx.me).map((id) => this.nameOf(id));
        const who = p.self ? 'The doors gave way.' : (p.by || []).includes(this.ctx.me) ? (names.length ? `You and ${names.join(' and ')} got the doors open.` : 'You got the doors open.') : `${names.join(' and ')} got the doors open.`;
        this.message(`🛗 ${who}${left.length ? ` It needs ${left.map((id) => `${PARTS[id].icon} ${PARTS[id].name.toLowerCase()}`).join(', ')}: they're out in the warehouse. Listen for their tags.` : ''}`, 5500, 'good');
      } else if (this.role === 'verity') this.message("The elevator's doors are open: they're coming out.", 3000, 'bad');
    } else if (p.called) {
      this.liftCalled = true;
      if (L) L.setCalled(true);
      if (A && at) A.beep(true);
      if (this.role === 'hider') this.message(`🛗 ${p.by === this.ctx.me ? 'You pressed' : `${this.nameOf(p.by)} pressed`} the button: it goes as soon as everyone still alive is in.`, 3500, 'good');
    }
  },

  /** The parts still needed (floor 2), in order. */
  partsLeft() {
    const P = this.liftParts;
    return P ? P.need.filter((id) => !P.fitted.includes(id)) : [];
  },

  /** How the jammed doors are going: the crack widening, the steel groaning (and whether it's still you on them). */
  onPry(p) {
    if (p.mine && p.why) {
      const why = { out: 'Pry them from inside the car.', open: "They're open.", dazed: "You can't, not yet.", dead: '' }[p.why];
      if (why) this.message(why, 1600);
      this.prying = false;
      return;
    }
    this.pryP = p.p ?? this.pryP;
    if (this.level.lift) this.level.lift.setPry(this.pryP || 0);
    if (this.prying && p.working === false) this.prying = false;
    this.pryWorking = Boolean(p.working);
  },

  /** Fitting a part: how far along (yours), or what's in the way. */
  onFit(p) {
    if (p.mine && p.why) {
      const left = (p.left || []).map((id) => (PARTS[id] || {}).name.toLowerCase()).join(', ');
      const why = { empty: `You've nothing to fit. It needs ${left || 'nothing more'}: find them out in the warehouse.`, out: 'The panel is at the back of the car.', far: 'Get closer to the panel.', none: '', dazed: "You can't, not yet." }[p.why];
      if (why) this.message(`🔧 ${why}`, 2400);
      this.fitting = false;
      return;
    }
    if (p.by === this.ctx.me) {
      this.fitP = p.p || 0;
      if (p.working === false) this.fitting = false;
      if (p.working && p.p === 0 && this.audio) this.audio.ratchet(0.2);
    }
  },

  /** A part's in (floor 2): the panel, the count, everyone told. */
  onPart(p) {
    const P = this.liftParts || (this.liftParts = { need: [], fitted: [] });
    if (p.fitted && !P.fitted.includes(p.fitted)) P.fitted.push(p.fitted);
    if (p.fitted == null) P.fitted = P.need.slice(); // (staff fixed it)
    if (this.level.lift) this.level.lift.setParts(P.need, P.fitted);
    const lf = this.map.lift; const at = lf ? [lf.cx, 1.4, lf.cz] : null;
    if (this.audio && at && p.fitted) this.audio.partFit(at, this.inCarNow() ? 0 : this.muffle(at));
    if (!p.fitted) return;
    const left = this.partsLeft().map((id) => `${PARTS[id].icon} ${PARTS[id].name.toLowerCase()}`).join(', ');
    const what = `${PARTS[p.fitted].icon} ${theName(p.fitted)}`;
    if (this.role === 'verity') this.message(`They fitted a part in their elevator (${p.count}/${p.need}).`, 2600, 'bad');
    else if (p.by === this.ctx.me) this.message(`🔧 ${what} is in (${p.count}/${p.need}).${left ? ` Still needed: ${left}.` : ''}`, 3200, 'good');
    else this.message(`🔧 ${this.nameOf(p.by)} fitted ${what} (${p.count}/${p.need}).${left ? ` Still needed: ${left}.` : ''}`, 3200, 'good');
  },

  /** Every frame: the car (its doors, its light, its indicator), and the ride (the shudder; black for everyone else). */
  updateLift(dt) {
    const L = this.level && this.level.lift; const lf = this.map && this.map.lift;
    if (!L || !lf) return;
    const now = this.ctx.serverNow(); const C = this.liftClose; const R = this.ride;
    const closing = C ? clamp((now - C.at) / Math.max(1, C.until - C.at), 0, 1) : null;
    const ride = R ? clamp((now - R.at) / Math.max(1, R.until - R.at), 0, 1) : null;
    const inside = this.inCarNow();
    // (the indicator counts up on the way; breaking down, it stops at 2)
    if (R) L.setFloor(R.stuck ? (ride >= BREAK.at ? R.to : R.from) : R.from + Math.min(R.to - R.from, Math.floor(ride * (R.to - R.from + 1))));
    const stuck = lf.mode === 'stuck' && !this.exitOpen && !R;
    L.update(dt, this.time, { closing, ride, breaking: R && R.stuck ? ride : null, dead: lf.mode === 'arrive' && !R, stuck, inside, fun: this.fun });
    if (R && R.stuck) this.breakingRide(dt, ride, inside, lf);
    // (floor 2, in the stuck car: the doors groaning while they're being pried)
    if (!R && this.liftJammed && this.pryWorking && this.time >= (this.pryAt || 0)) {
      this.pryAt = this.time + 0.55 + Math.random() * 0.3;
      const at = [lf.x, 1.3, lf.z];
      if (this.audio) this.audio.pryCreak(inside ? null : at, this.pryP || 0, inside ? 0 : this.muffle(at));
    }
    if (!R) return;
    if (inside) this.shake = Math.max(this.shake, 0.09 + 0.05 * Math.abs(Math.sin(this.time * 7.3)) + (ride < 0.05 || ride > 0.95 ? 0.3 : 0));
    else this.black = Math.max(this.black, ride < 0.1 ? ride / 0.1 : ride > 0.82 ? Math.max(0, (1 - ride) / 0.18) : 1);
  },

  /**
   * The ride to floor 2, breaking down (for whoever's in it): the motor humming as usual, then a cable snapping (a
   * bang, the car dropping, sparks out of the ceiling, the light dying), its alarm bell and the grind of the brakes on
   * the rails while it shudders down to a stop, and a crunch: stuck.
   */
  breakingRide(dt, u, inside, lf) {
    const A = this.audio;
    if (u >= BREAK.at && !this.rideBroke) {
      this.rideBroke = true; this.dipAt = this.time; this.bellAt = this.time + 0.4; this.sparkAt = this.time;
      if (inside) {
        if (A) A.liftBreak();
        this.shake = Math.max(this.shake, 1.5);
        this.flash = Math.max(this.flash, 0.35);
        for (let k = 0; k < 4; k++) this.addSparks([lf.cx + (Math.random() - 0.5) * 1.6, M.CEIL - 0.1, lf.cz + (Math.random() - 0.5) * 1.6], 10, this.sparkMat);
        if (this.role === 'hider' && this.status === 'alive') this.message('⚠️ Something snapped!', 1800, 'bad');
      }
    }
    // (the drop: down half a metre in an instant, the cables catching it, a bounce)
    if (this.dipAt != null) {
      const t = this.time - this.dipAt;
      this.camDip = inside ? (t < 0.14 ? -0.55 * (t / 0.14) : t < 0.6 ? -0.55 + 0.35 * Math.sin(((t - 0.14) / 0.46) * Math.PI * 0.5) : -0.2 * Math.max(0, 1 - (t - 0.6) / 0.8)) : 0;
    }
    if (this.rideBroke && u < BREAK.stick) {
      if (A && inside) A.liftGrind(true, dt);
      if (inside) this.shake = Math.max(this.shake, 0.25 + 0.15 * Math.random());
      if (inside && this.time >= (this.bellAt || 0)) { this.bellAt = this.time + 1.1; if (A) A.alarmBell(); }
      if (inside && this.time >= (this.sparkAt || 0)) {
        this.sparkAt = this.time + 0.18 + Math.random() * 0.35;
        const [dx, dz] = M.DIRS[lf.side];
        const along = (Math.random() - 0.5) * 1.4;
        this.addSparks([lf.x - dz * along - dx * 0.15, 2.1 + Math.random() * 0.8, lf.z + dx * along - dz * 0.15], 5 + Math.floor(Math.random() * 6), this.sparkMat);
      }
    }
    if (u >= BREAK.stick && !this.rideStuck) {
      this.rideStuck = true;
      if (A) { A.liftGrind(false); if (inside) A.liftStuck(); }
      if (inside) { this.shake = Math.max(this.shake, 0.9); if (this.role === 'hider' && this.status === 'alive') this.message('🛗 …and it stuck.', 2200, 'bad'); }
    }
  },

  /** Floor 2, every frame: the parts' tags (blinking, chirping now and then), and the one you're carrying. */
  updateParts(dt) {
    const lf = this.map && this.map.lift;
    const here = Boolean(lf && lf.mode === 'stuck');
    this.updateHeldPart(here);
    if (!here) return;
    blinkTags(this.T, this.time);
    const A = this.audio;
    if (!A || !A.ctx) return;
    const cam = this.camera.position;
    for (const it of this.items.values()) {
      if (it.kind !== 'part') continue;
      if (this.time < (it.chirpAt || 0)) continue;
      it.chirpAt = this.time + (PART.chirpMs / 1000) * (0.85 + Math.random() * 0.3);
      if (!it.chirped) { it.chirped = true; it.chirpAt = this.time + Math.random() * (PART.chirpMs / 1000); continue; } // (out of step with each other)
      const at = [it.x, 0.3, it.z];
      if (Math.hypot(at[0] - cam.x, at[2] - cam.z) < 32) A.chirp(at, this.muffle(at) * 0.6);
    }
    void dt;
  },

  /** The part you're carrying, in your left hand (rocking a little as you walk). */
  updateHeldPart(here) {
    const id = here && this.role === 'hider' && this.status === 'alive' && !this.dying ? (this.mine && this.mine.part) || null : null;
    if (id !== (this.heldId || null)) {
      if (this.heldPart) { this.camera.remove(this.heldPart); this.heldPart.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); }); this.heldPart = null; }
      this.heldId = id;
      if (id) {
        // (whatever it is, the same size in your hand and centred on it; and a little light of its own, or in the dark
        // you'd be carrying a black shape)
        const T = this.T;
        const m = makePart(T, this.U, id, { tag: false });
        const box = new T.Box3().setFromObject(m);
        const k = 0.17 / Math.max(0.05, ...box.getSize(new T.Vector3()).toArray());
        m.scale.setScalar(k); m.position.copy(box.getCenter(new T.Vector3())).multiplyScalar(-k);
        m.traverse((o) => { o.castShadow = false; o.receiveShadow = false; if (o.material && o.material.emissive) o.material.emissive.copy(o.material.color).multiplyScalar(0.2); });
        const held = new T.Group(); held.add(m);
        this.camera.add(held);
        this.heldPart = held;
      }
    }
    if (!this.heldPart) return;
    const ph = this.p.phase || 0;
    this.heldPart.position.set(-0.24 * Math.min(1, this.camera.aspect || 1), -0.25 + Math.abs(Math.sin(ph * Math.PI)) * 0.012 - (this.lowerT || 0) * 0.04, -0.6); // (low on the left, all of it in view, even on a phone held upright)
    this.heldPart.rotation.set(0.35 + Math.sin(ph * Math.PI) * 0.03, 0.55, 0.05);
  },

  /**
   * What the elevator's waiting for, for a hider (the prompt): who's still outside, why the doors won't close, or
   * that they're closing; floor 2: that its doors are jammed, what it still needs, that its button wants pressing.
   * '' when there's nothing to say.
   */
  liftPrompt() {
    const lf = this.map && this.map.lift;
    if (!lf || this.role !== 'hider' || this.status !== 'alive' || this.ride) return '';
    if (!this.inCarNow(0)) {
      // (carrying a part out there: where it goes)
      if (lf.mode === 'stuck' && this.mine && this.mine.part && !this.exitOpen) return `🔧 ${PARTS[this.mine.part].icon} Take ${theName(this.mine.part)} back to the elevator (${this.keyHint('hider', 'drop')} puts it down)`;
      return '';
    }
    const use = this.keyHint('hider', 'use');
    if (lf.mode === 'stuck') {
      if (this.liftJammed) return `🛗 The doors are jammed: hold ${use} on them to pry them open`;
      if (!this.exitOpen) {
        const left = this.partsLeft();
        return this.mine && this.mine.part ? `🔧 Hold ${use} on the panel at the back to fit ${theName(this.mine.part)}` : `🛗 It still needs: ${left.map((id) => `${PARTS[id].icon} ${PARTS[id].name.toLowerCase()}`).join(' · ')} (out in the warehouse)`;
      }
    }
    if (!this.exitOpen || !(this.map.exit && this.map.exit.lift)) return '';
    const W = this.liftWait || {};
    if (this.liftClose) return "🛗 The doors are closing…";
    if (W.why === 'him') return "🛗 The doors won't close: something's in the doorway with you!";
    if (W.why === 'grabbed') return "🛗 He's got someone: the doors won't close till they're free (or gone).";
    if (lf.mode === 'stuck' && !this.liftCalled) return `🛗 It works: press its button (${use} on the buttons by the doors)`;
    const inside = new Set(W.inside || []);
    const out = (this.roster || []).filter((r) => r.id !== this.ctx.me && !inside.has(r.id) && (() => { const t = this.remotes.get(r.id); const st = t ? t.t.s : r.status; return st === 'alive' || st === 'grabbed'; })());
    if (!out.length) return '🛗 Everyone\'s in…';
    const names = out.map((r) => this.nameOf(r.id));
    return `🛗 Waiting for ${names.length > 2 ? `${names.slice(0, 2).join(', ')} and ${names.length - 2} more` : names.join(' and ')} (it goes when everyone still alive is in)`;
  },
};

