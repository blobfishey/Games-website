// Run from Verity — the vents in the ceiling, in the browser (mixed into the game class: `this` is the game). When
// they put him down and he glitches away (the server's 'gone'), he's up in the vents (engine/maze.js vents; the
// grates and the duct: engine/world.js makeVents). He can't crawl about up there: of the three vents the server
// offers (comebackSpots), he picks one (a click on its button, or its key: keys.js 'other' back1–3), and he's over it,
// looking down through the grate's slats (about half of what's under it; more straight down, less sideways). When
// his time's up (the 'back' event), the grate swings open and he drops out of it to the floor (VENT.drop ms).
// The mouse is free while he's up there (to click a vent): drag on the view to look round; a click on the view takes
// the mouse back (and looking round with it), ready to drop.

import * as M from './engine/maze.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export const VentFxMixin = {
  ventInit() {
    this.ventWas = false; // up in the vents last frame
    this.ventK = -1; // which of the level's vents he's over
    this.ventBlink = 0; // crawling across to another vent: the view goes dark for a moment
    this.ventDrag = null; // looking round with the mouse free: { x, y, moved }
    this.ventOpenFx = []; // grates swinging open (and shut again): { k, t }
  },

  /** You're him, and up in the vents (gone: the server's offered where you'll drop from). */
  inVent() {
    const v = this.v;
    return Boolean(this.role === 'verity' && v && this.myI != null && v.i === this.myI && v.st === 'gone' && this.comeback && this.comeback.options && this.comeback.options.length && this.level && this.level.vents);
  },

  /** The spot he'd drop on: the vent he's picked (the first, till he does). */
  ventSpot() {
    const cb = this.comeback;
    return cb.options[cb.pick != null && cb.options[cb.pick] ? cb.pick : 0];
  },

  /** Pick vent i (0–2) to drop from. */
  pickVent(i) {
    if (!this.inVent() || !this.comeback.options[i] || this.comeback.pick === i) return;
    this.ctx.send('comeback', { i });
  },

  /** Keys while the mouse is free up there: only his three vents (keys.js 'other'). */
  ventKey(e) {
    if (e.repeat) return;
    const i = ['back1', 'back2', 'back3'].indexOf(this.actionOf('other', e.code));
    if (i >= 0) this.pickVent(i);
  },

  /** Looking round with the mouse free: drag on the view. Returns true if it was ours. */
  ventMouse(e, kind) {
    if (!this.inVent() || this.locked) { this.ventDrag = null; return false; }
    if (kind === 'down') { if (e.target === this.canvas) this.ventDrag = { x: e.clientX, y: e.clientY, moved: 0 }; return true; }
    if (kind === 'up') { const d = this.ventDrag; setTimeout(() => { if (this.ventDrag === d) this.ventDrag = null; }, 0); return true; } // (kept till the click that follows has seen it)
    const d = this.ventDrag;
    if (!d || !(e.buttons & 1)) return true;
    const dx = e.clientX - d.x; const dy = e.clientY - d.y;
    d.x = e.clientX; d.y = e.clientY; d.moved += Math.abs(dx) + Math.abs(dy);
    const s = this.prefs.sens * 1.6;
    this.p.yaw -= dx * s;
    this.p.pitch = clamp(this.p.pitch - dy * s, -1.55, -0.2);
    return true;
  },

  /** Was that click on the view the end of a drag (so not a click to take the mouse back)? */
  ventDragged() { return Boolean(this.inVent() && this.ventDrag && this.ventDrag.moved > 6); },

  /**
   * Over the vent: his eye just above the grate, looking down through it, inside the duct (only he sees it). Moving
   * to another vent, the view blinks dark. Nothing he does up here moves him: the server has him where he went down.
   */
  ventCamera(dt) {
    const L = this.level.vents;
    const o = this.ventSpot();
    const k = L.at(o.x, o.z);
    if (!this.ventWas) {
      // just up here: the mouse is let go (to click a vent), looking straight down
      this.ventWas = true;
      this.ventK = k;
      this.ventBlink = 1;
      this.p.pitch = -1.3;
      if (document.pointerLockElement === this.canvas) document.exitPointerLock();
    } else if (k !== this.ventK) {
      this.ventK = k;
      this.ventBlink = 1;
      if (this.audio) this.audio.clang(null, 0.55); // (crawling along the duct to it)
    }
    this.ventBlink = Math.max(0, this.ventBlink - dt * 2.2);
    this.black = this.ventBlink;
    this.p.pitch = clamp(this.p.pitch, -1.55, -0.2); // (looking down through it: not up at the inside of the duct)
    L.duct.visible = true;
    L.duct.position.set(o.x, L.y, o.z);
    this.camera.layers.disable(1);
    this.fpEye = null;
    return { eye: [o.x, L.y + M.VENT.eye, o.z], yaw: this.p.yaw, pitch: this.p.pitch, fov: this.prefs.fov + 6, roll: 0 };
  },

  /** Every frame: out of the vents (the duct hidden, the dark gone); the grates swinging. */
  updateVents(dt) {
    const L = this.level && this.level.vents;
    if (!L) return;
    if (this.ventWas && !this.inVent()) {
      this.ventWas = false; this.ventK = -1; this.ventDrag = null;
      L.duct.visible = false;
      this.ventBlink = 0; this.black = 0;
      this.ventMouseOff = !this.locked && !this.touch; // (dropped with the mouse still free: 'click to hunt', hud.js)
    }
    if (this.locked) this.ventMouseOff = false;
    if (!this.ventWas) L.duct.visible = false;
    for (const f of this.ventOpenFx) {
      f.t += dt;
      // (bangs open, hangs, then swings shut)
      const a = f.t < 0.18 ? f.t / 0.18 : f.t < 3.2 ? 1 + Math.sin(f.t * 9) * Math.exp(-(f.t - 0.18) * 3) * 0.12 : Math.max(0, 1 - (f.t - 3.2) / 0.6);
      L.set(f.k, clamp(a, 0, 1.1));
      if (f.t > 3.8) { L.set(f.k, 0); f.dead = true; }
    }
    if (this.ventOpenFx.some((f) => f.dead)) this.ventOpenFx = this.ventOpenFx.filter((f) => !f.dead);
  },

  /** He's back ('back' with drop): the grate over him bangs open, and he falls out of it. */
  ventDrop(H, p, mine) {
    const L = this.level && this.level.vents;
    const now = this.ctx.serverNow();
    const dur = clamp(((p.drop || now) - now) / 1000, 0.3, M.VENT.drop / 1000); // (however late the event got here, a fall you can see)
    H.dropFx = { t: 0, dur, land: false };
    if (H.v) H.v.st = 'hunt'; // (drawn from now: not when the next tick says so)
    if (mine) this.dropUntil = p.drop;
    const k = L ? L.at(p.x, p.z) : -1;
    if (k >= 0) { this.ventOpenFx = this.ventOpenFx.filter((f) => f.k !== k); this.ventOpenFx.push({ k, t: 0 }); }
    const at = [p.x, this.ceil - 0.1, p.z];
    if (this.audio) this.audio.clang(mine ? null : at, mine ? 0 : this.muffle(at));
  },

  /** How far up he is, falling out of a vent ([y, air]: air for his pose, like Obesity's jump); lands with a thud. */
  dropHeight(H, R, dt, mine) {
    const D = H.dropFx;
    if (!D) return [0, 0];
    D.t += dt;
    const u = clamp(D.t / D.dur, 0, 1);
    if (u >= 1 && !D.land) {
      D.land = true;
      H.dropFx = null;
      H.m.resetFeet();
      const at = [R.x, 0.3, R.z];
      if (this.audio) this.audio.slam(mine ? null : at, mine ? 0 : this.muffle(at));
      if (this.dustMat) {
        for (let k = 0; k < 8; k++) {
          const a = (k / 8) * Math.PI * 2 + Math.random() * 0.4; const r = 0.6 + Math.random() * 1.2;
          const puff = new this.T.Sprite(this.dustMat.clone());
          puff.position.set(R.x + Math.cos(a) * r, 0.15 + Math.random() * 0.4, R.z + Math.sin(a) * r);
          puff.scale.setScalar(0.4);
          this.scene.add(puff);
          this.fx.push({ m: puff, life: 1 + Math.random() * 0.6, t: 0, kind: 'puff', big: true });
        }
      }
      this.shakeNear([R.x, 0.5, R.z], mine ? 0.6 : 0.8, 9);
      return [0, 0];
    }
    return [(this.ceil - 0.2) * (1 - u * u), 1 - u]; // (falling: faster and faster)
  },
};
