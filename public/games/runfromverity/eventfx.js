// Run from Verity — the round's Event, in the browser (mixed into the game class: `this` is the game). What it looks
// and sounds like (the server runs it: server/games/runfromverity/events.js; the catalog: engine/events.js):
// the Mist's fog, Lights Out's dead panels and endless flashlight, the Blood Moon's red light and his howl, the
// Crumbling's rubble, rumbles and collapses, the Doppelgänger's copy of him (a second body), Haunted's ghosts
// (several on screen), supply drops crashing through the ceiling, the roulette wheel, cash.

import * as M from './engine/maze.js';
import { EVENTS } from './engine/events.js';
import { gunOf } from './engine/guns.js';
import { makeMonster } from '../verity/engine/monster.js';
import { cellLit } from './engine/world.js';
import { ghostMaterial } from './engine/figures.js';
import { clipBody, makeClip, setClip } from './engine/wallclip.js';

const lerpAngle = (a, b, t) => { let d = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI; if (d < -Math.PI) d += Math.PI * 2; return a + d * t; };

export const EventFxMixin = {
  eventInit() {
    this.eventId = null;
    this.fakeT = null; // where the server says his copy is: [x, z, yaw] (null: not about)
    this.fakeR = null; // where it's drawn
    this.falling = [];
    this.spin = null; // the roulette wheel: { at } while it's about to spin
  },

  /** The event's data (or null; in Fun mode, as Fun mode tells it: funtext.js). */
  eventInfo() { return this.eventId ? this.funEventInfo(EVENTS[this.eventId]) : null; },

  /** The level's just been built: what the Event changes about how it looks. */
  eventLevel(s) {
    this.eventId = s.event || null;
    const ev = this.eventId;
    this.eventTint();
    if (ev === 'mist') {
      // thick and sour: it swallows everything a few metres off (a little less for him)
      this.flashLight.distance = 10; // (the fog itself: updateLights)
    } else if (ev === 'bloodmoon') {
      // (the light red: eventTint; and the fog: updateLights)
    } else if (ev === 'haunted') {
      this.loadGhosts(2);
    } else if (ev === 'dark') {
      this.flashLight.distance = 34;
    } else if (ev === 'crumbling' && s.broken && this.orbital) this.orbital.rubble(s.broken);
    else if (ev === 'doppel') this.loadFake();
    this.fakeT = s.fake || null;
  },

  /** The Event's colour on the level's light (the Blood Moon's red, Haunted's cold blue): a new floor gets it again. */
  eventTint() {
    const U = this.U; const ev = this.eventId;
    if (ev === 'bloodmoon') U.uCellColor.value.set(1.0, 0.16, 0.11);
    else if (ev === 'haunted') U.uCellColor.value.set(0.8, 0.92, 1.05);
  },

  /** A second body for his copy (the Doppelgänger): the same as him, made the same way. */
  async loadFake() {
    const T = this.T;
    try {
      const m = await makeMonster(T, this.lib, () => {});
      if (this.destroyed) return;
      m.root.traverse((o) => { if (o.isMesh && o.material && !o.material.userData.cellLit && o.material.isMeshStandardMaterial) cellLit(o.material, this.Ufig || this.U); });
      clipBody(T, m); // (like him: what pokes through a wall isn't there)
      m.root.visible = false;
      this.scene.add(m.root);
      this.fakeM = m;
      if (this.fun) this.befriend(m, 'verity', true);
    } catch (err) { console.warn('no copy of him', err); }
  },

  /** More ghost bodies (Haunted: several at once on screen). */
  async loadGhosts(n) {
    const T = this.T;
    for (let i = 0; i < n; i++) {
      try {
        // (each its own material, for its own wall clip; the flicker and the fade are the first one's)
        const clip = makeClip(T);
        const g = await makeMonster(T, this.lib, () => {}, { material: ghostMaterial(T, this.ghostMat.uniforms, clip), eyeMaterial: new T.MeshBasicMaterial({ color: 0x000000 }) });
        if (this.destroyed) return;
        clipBody(T, g, clip);
        g.root.visible = false;
        this.scene.add(g.root);
        (this.ghostModels ||= [this.ghost]).push(g);
        if (this.fun) this.befriend(g, null, true, true);
      } catch (err) { console.warn('no ghost', err); return; }
    }
  },

  // ------------------------------------------------------------ the events
  /** Returns true if it was the Event's. */
  onEventFx(type, p) {
    const A = this.audio; const now = this.ctx.serverNow();
    switch (type) {
      case 'rumble': {
        // the Crumbling: the ceiling's about to come down somewhere
        if (this.orbital) this.orbital.dust(p.x, p.z, 2.4, Math.max(0.5, (p.at - now) / 1000));
        const d = this.camDist([p.x, 1.5, p.z]);
        if (A) A.rumble([p.x, 2, p.z], Math.max(0.5, (p.at - now) / 1000), this.muffle([p.x, 1.5, p.z]));
        if (d < 22) this.shake = Math.max(this.shake, 0.25 * (1 - d / 22));
        if (d < 9 && this.role === 'hider') this.warn('The ceiling\'s coming down. MOVE.', 2200);
        this.rumbles = (this.rumbles || []).concat([{ ...p, t: this.time }]);
        return true;
      }
      case 'collapse': {
        const w = p.walls || {};
        const n = (w.h || []).length + (w.v || []).length + (w.p || []).length;
        if (n) { M.breakWalls(this.map, w); this.brokenN = (this.brokenN || 0) + n; this.wallsDirty = true; }
        if (this.orbital) { this.orbital.shatter(w, p.x, p.z, 0.45); this.orbital.dust(p.x, p.z, 3, 0.2); }
        if (A) A.collapseWalls([p.x, 1.5, p.z], this.muffle([p.x, 1.5, p.z]));
        const d = this.camDist([p.x, 1.5, p.z]);
        this.shake = Math.max(this.shake, Math.max(0.1, 0.9 - d / 16));
        if (p.him && this.role === 'verity') { this.flinchUntil = now + 1500; this.message('The ceiling came down on you.', 1800, 'bad'); this.red = 0.5; }
        this.rumbles = (this.rumbles || []).filter((r) => r.x !== p.x || r.z !== p.z);
        return true;
      }
      case 'spinSoon':
        this.spin = { at: p.at };
        if (A) A.wheel(3);
        return true;
      case 'spin':
        this.spin = null;
        if (A) A.jackpot(false);
        return true;
      case 'drop':
        // a supply drop: through the ceiling, onto the carpet
        for (const it of p.items || []) {
          if (!this.items.has(it.id)) this.addItem(it);
          const e = this.items.get(it.id);
          if (e) { e.g.position.y = this.ceil - 0.2; this.falling.push({ g: e.g, v: -0.5 - Math.random(), t: 0 }); }
        }
        if (this.orbital) { this.orbital.dust(p.x, p.z, 0.9, 0.05); this.orbital.tiles(p.x, p.z, 7); }
        if (A) A.crash([p.x, 2.6, p.z], this.muffle([p.x, 1.5, p.z]));
        if (this.role === 'hider') {
          this.pings.push({ x: p.x, y: 0.6, z: p.z, kind: 'drop', t: this.time, text: '🪂 Supply drop', life: 14 });
          this.message(`🪂 A supply drop came down (${p.area}).`, 2500, 'good');
        }
        return true;
      case 'howl': {
        // the Blood Moon: he howls, and for a moment he knows where everyone is
        if (A) A.howl([p.x, 2, p.z], this.muffle([p.x, 2, p.z]));
        this.red = Math.max(this.red, this.role === 'verity' ? 0.3 : 0.45);
        this.shake = Math.max(this.shake, 0.3);
        if (this.role === 'hider') this.warn('He howls. He knows where you are.', 2400);
        return true;
      }
      case 'fake':
        this.fakeT = [p.x, p.z, p.yaw];
        this.fakeR = null;
        return true;
      case 'fakeGone': {
        // his copy comes apart: glitching, sparks
        this.fakeT = null;
        const at = [p.x, 1.4, p.z];
        this.addSparks(at, 26, this.dotMatCyan || this.sparkMat);
        if (A) { A.noclip(at); A.glitch(at, 1); }
        if (p.by === this.ctx.me) this.message('It was a copy. It came apart.', 2000, 'good');
        else if (p.why === 'shot' && this.camDist(at) < 20) this.message(`${this.nameOf(p.by)} broke his copy.`, 1800);
        if (this.role === 'verity' && p.why === 'shot') this.message(`${this.nameOf(p.by)} broke your copy. It re-forms in 20 s.`, 2000, 'bad');
        return true;
      }
      default:
        return false;
    }
  },

  // -------------------------------------------------------------- per frame
  updateEventFx(dt) {
    const now = this.ctx.serverNow();
    // supplies falling through the ceiling
    for (const f of this.falling) {
      f.v -= 9.8 * dt;
      f.g.position.y += f.v * dt;
      f.g.rotation.x += dt * 2; f.g.rotation.z += dt * 1.5;
      if (f.g.position.y <= 0) {
        f.g.position.y = 0; f.g.rotation.x = 0; f.g.rotation.z = 0;
        f.done = true;
        if (this.audio) this.audio.thump([f.g.position.x, 0.1, f.g.position.z], false, this.muffle([f.g.position.x, 0.5, f.g.position.z]), 1.2);
      }
    }
    this.falling = this.falling.filter((f) => !f.done);
    // guns on the floor turn slowly
    for (const it of this.items.values()) {
      if (it.kind === 'gun' && it.g) it.g.rotation.y += dt * 0.8;
      else if (it.kind === 'brain' && it.g && it.g.bob) {
        // (a brain: turning slowly, throbbing)
        it.g.rotation.y += dt * 0.5;
        const k = Math.sin(this.time * 2.4 + it.x);
        it.g.bob.position.y = 0.12 + k * 0.02;
        it.g.bob.material.emissiveIntensity = 0.55 + Math.max(0, k) * 0.5;
      }
    }
    // his copy
    this.updateFake(dt);
    // the roulette wheel about to spin: a countdown in the middle of the screen
    if (this.spin && this.role === 'hider' && this.status === 'alive') {
      const left = Math.ceil((this.spin.at - now) / 1000);
      if (left > 0 && left !== this.spinShown) { this.spinShown = left; this.message(`🎰 The wheel spins in ${left}…`, 1000); }
    }
  },

  /** The Doppelgänger's copy: a second body, crawling where the server says it is. */
  updateFake(dt) {
    const m = this.fakeM; const t = this.fakeT;
    if (!m) return;
    if (!t) { m.root.visible = false; return; }
    if (!this.fakeR || Math.hypot(t[0] - this.fakeR.x, t[1] - this.fakeR.z) > 4) { this.fakeR = { x: t[0], z: t[1], yaw: t[2], speed: 0 }; m.resetFeet(); }
    const R = this.fakeR;
    const px = R.x; const pz = R.z;
    const k = 1 - Math.exp(-10 * dt);
    R.x += (t[0] - R.x) * k; R.z += (t[1] - R.z) * k;
    R.yaw = lerpAngle(R.yaw, t[2], Math.min(1, dt * 7));
    R.speed += (Math.hypot(R.x - px, R.z - pz) / Math.max(dt, 1e-3) - R.speed) * Math.min(1, dt * 8);
    m.root.visible = true;
    m.setMode('crawl');
    m.root.position.set(R.x, 0, R.z);
    m.root.rotation.y = R.yaw;
    setClip(m.clip, this.map, R.x, R.z, this.clipRects());
    const cam = this.camera.position;
    const near = this.camDist([R.x, 1.5, R.z]);
    let look = null;
    if (near < 13) look = new this.T.Vector3(cam.x, cam.y, cam.z);
    m.update(dt, {
      speed: R.speed, look, ceiling: this.ceil, calm: this.fun, thick: this.funThick(m),
      onStep: (pos, hand) => { if (this.audio && near < 24) this.audio.thump([pos.x, pos.y, pos.z], hand, this.muffle([pos.x, 0.5, pos.z]), 0.8); },
    });
    if (this.fun) this.funRig(m, dt);
    if (this.role === 'hider' && this.status === 'alive') this.nearFear = Math.max(this.nearFear || 0, Math.max(0, 1 - (near - 2) / 14) * 0.5);
  },
};
