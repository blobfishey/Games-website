// Run from Verity — the round's Event, in the browser (mixed into the game class: `this` is the game). What it looks
// and sounds like (the server runs it: server/games/runfromverity/events.js; the catalog: engine/events.js):
// the Mist's fog, Lights Out's dead panels and endless flashlight, the Blood Moon's red light and his howl, the
// Crumbling's rubble, rumbles and collapses, the Doppelgänger's copy of him (a second body), Haunted's ghosts
// (several on screen), supply drops crashing through the ceiling, the roulette wheel, cash. Batch 2's: Don't Blink's
// blinks (a black frame, after a warning) and him frozen while looked at; Colossus's stomps and how flat the level is;
// Hunting Season's sensor pings and his lives; the Closing Dark's wall of nothing, its warning ring, and moving breakers.

import * as M from './engine/maze.js';
import { EVENTS, OTHER, SHRUNK, mirrorNear } from './engine/events.js';
import { gunOf } from './engine/guns.js';
import { makeMonster } from '../verity/engine/monster.js';
import { cellLit } from './engine/world.js';
import { ghostMaterial } from './engine/figures.js';
import { headAntlers } from './engine/wear.js';
import { clipBody, makeClip, setClip } from './engine/wallclip.js';

const lerpAngle = (a, b, t) => { let d = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI; if (d < -Math.PI) d += Math.PI * 2; return a + d * t; };

export const EventFxMixin = {
  eventInit() {
    this.eventId = null;
    this.fakeT = null; // where the server says his copy is: [x, z, yaw] (null: not about)
    this.fakeR = null; // where it's drawn
    this.falling = [];
    this.spin = null; // the roulette wheel: { at } while it's about to spin
    this.blinkShut = 0; this.blinkWarnAt = 0; // (Don't Blink: your eyes shut till; warned at)
    this.dark = null; this.voidOn = 0; this.voidedMe = false; // (the Closing Dark: the ring, from the server; you're in it till; it took you)
    this.flat = 0; this.lives = null; // (Colossus: how much of the level's flattened; Hunting Season: his lives)
  },

  /** The event's data (or null; in Fun mode, as Fun mode tells it: funtext.js). */
  eventInfo() { return this.eventId ? this.funEventInfo(EVENTS[this.eventId]) : null; },

  /** The level's just been built: what the Event changes about how it looks. */
  eventLevel(s) {
    this.eventId = s.event || null;
    const ev = this.eventId;
    this.holes = null; this.holeMeshes = null; this.holeNear = null; this.crawl = null; this.mirrorSpots = null; // (Shrunk's, The Other Side's: only this round's)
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
    else if (ev === 'glitch') this.glitchSetup(s); // (the seams, the rifts: glitchfx.js)
    else if (ev === 'closing' && s.dark) this.darkMake(s.dark);
    else if (ev === 'shrunk' && s.holes) this.holesMake(s.holes);
    else if (ev === 'otherside' && s.mirrors) this.mirrorsMake(s);
    else if (ev === 'cashout' && s.heist) this.cashMake(s.heist); // (the vault, the cash box, the cashout: cashoutfx.js)
    this.warApply(s); // (Warzone: the respawns left, yours: warzonefx.js)
    this.tcMe = s.tc || null; // (The Turncoat: only ever set in the turncoat's own browser)
    this.fakeT = s.fake || null;
    if (s.lives) this.lives = s.lives;
    if (s.flat != null) { this.flat = s.flat; this.flatWin = s.flatWin; }
  },

  /**
   * The Closing Dark: a wall of nothing (a black cylinder round the exit, floor to ceiling: it hides everything past
   * it) and the next ring, faint and flickering, once it's coming. Plain unlit materials, made with the level: no
   * mid-round compiles.
   */
  darkMake(d) {
    const T = this.T; const h = (this.ceil || M.CEIL) + 0.4;
    const geo = new T.CylinderGeometry(1, 1, h, 96, 1, true);
    const wall = new T.Mesh(geo, new T.MeshBasicMaterial({ color: 0x000000, side: T.DoubleSide, fog: false }));
    const warn = new T.Mesh(geo, new T.MeshBasicMaterial({ color: 0x8a6cff, side: T.DoubleSide, transparent: true, opacity: 0.2, depthWrite: false, fog: false }));
    for (const m of [wall, warn]) { m.position.set(d.x, h / 2 - 0.2, d.z); m.frustumCulled = false; this.scene.add(m); }
    warn.visible = false;
    this.darkFx = { wall, warn };
    this.dark = { ...d, shown: d.R };
  },

  /**
   * Shrunk: the mouse holes, little dark arches at the foot of the walls (to you, tiny, a doorway; to him, a crack),
   * one on each face of the wall: they go right through it (walk into one: hider.js holePush). One plain unlit
   * material, made with the level: no mid-round compiles. A wall that comes down takes its arches with it (holesFrame).
   */
  holesMake(holes) {
    const T = this.T;
    const shape = new T.Shape(); const w = 0.13; const hgt = 0.12;
    shape.moveTo(-w, 0); shape.lineTo(-w, hgt); shape.absarc(0, hgt, w, Math.PI, 0, true); shape.lineTo(w, 0); shape.lineTo(-w, 0);
    const geo = new T.ShapeGeometry(shape, 8);
    const mat = new T.MeshBasicMaterial({ color: 0x050403, side: T.DoubleSide });
    this.holeMeshes = [];
    for (const o of holes) {
      const ms = [];
      for (const [x, z, yaw] of [[o.x, o.z, o.yaw], [o.bx, o.bz, o.byaw]]) {
        if (x == null) continue;
        const m = new T.Mesh(geo, mat);
        m.position.set(x + Math.sin(yaw) * 0.022, 0.002, z + Math.cos(yaw) * 0.022); // (just off the wall's face: in front of its skirting board, 1.4 cm proud, and any decal)
        m.rotation.y = yaw;
        this.scene.add(m); ms.push(m);
      }
      this.holeMeshes.push({ o, ms });
    }
    this.holes = holes;
  },

  /** Shrunk, every frame: whoever's crawling through a hole isn't drawn; a hole whose wall came down is gone. */
  holesFrame() {
    for (const r of this.remotes.values()) if (r.t.cw) r.fig.root.visible = false;
    for (const H of this.holeMeshes || []) { const on = H.o.c == null || M.wallAt(this.map, H.o.c, H.o.r, H.o.d); for (const m of H.ms) m.visible = on; }
  },

  /**
   * The Other Side: the mirrors (tall pale glass in a dark frame, standing in the open), and which breakers are only on
   * one side. Plain unlit materials, made with the level: no mid-round compiles. What you see of the other side is
   * hidden each frame (sidesFrame).
   */
  mirrorsMake(s) {
    const T = this.T;
    const glass = new T.MeshBasicMaterial({ color: 0xb8c8d8, transparent: true, opacity: 0.55, side: T.DoubleSide, depthWrite: false });
    const frame = new T.MeshBasicMaterial({ color: 0x1b1612 });
    const gGeo = new T.PlaneGeometry(0.9, 2.0); const fGeo = new T.BoxGeometry(1.04, 2.14, 0.06);
    // (and a faint ring on the floor round each, as far out as your use key reaches it: easy to see it's something to use)
    const R = this.role === 'verity' ? OTHER.useHim : OTHER.use;
    const rGeo = new T.RingGeometry(R - 0.07, R, 48); rGeo.rotateX(-Math.PI / 2);
    this.mirrorMeshes = [];
    for (const m of s.mirrors) {
      const g = new T.Group();
      const f = new T.Mesh(fGeo, frame); f.position.y = 1.07; g.add(f);
      const gm = glass.clone(); // (its own, so the one in reach can light up)
      for (const k of [1, -1]) { const p = new T.Mesh(gGeo, gm); p.position.set(0, 1.07, 0.035 * k); g.add(p); }
      g.position.set(m.x, 0, m.z); g.rotation.y = m.yaw;
      const ring = new T.Mesh(rGeo, new T.MeshBasicMaterial({ color: 0x9bd0ff, transparent: true, opacity: 0.22, depthWrite: false }));
      ring.position.set(m.x, 0.015, m.z);
      this.scene.add(g, ring);
      this.mirrorMeshes.push({ g, glass: g.children.slice(1), gm, ring, m });
    }
    this.mirrorSpots = s.mirrors;
    this.bsides = s.bsides || {};
    this.sides = true;
    this.mySide = this.mySide | 0;
    this.sideShown = -1;
  },

  /** The Other Side, every frame: your side's look (the rotted one's sick and dim), and nothing from the other side shows. */
  sidesFrame() {
    const mine = this.role === 'verity' ? ((this.vs[this.myI] && this.vs[this.myI].v && this.vs[this.myI].v.sd) | 0) : (this.mySide | 0);
    if (mine !== this.sideShown) {
      this.sideShown = mine;
      const B = (this.theme && this.theme.base) || [1, 1, 1]; const K = mine ? OTHER.rot : [1, 1, 1];
      if (!this.fun) { this.U.uCellColor.value.set(B[0] * K[0], B[1] * K[1], B[2] * K[2]); this.eventTint(); }
      for (const [id, br] of this.level.breakers) if (this.bsides[id] != null) br.root.visible = this.bsides[id] === mine;
    }
    // (updateRemotes and updateMonster set who's shown every frame, before this: so this only ever hides)
    for (const r of this.remotes.values()) if ((r.t.sd | 0) !== mine) r.fig.root.visible = false;
    this.vs.forEach((H, i) => {
      if (!H || !H.m || i === this.myI || (((H.v && H.v.sd) | 0) === mine)) return;
      H.m.root.visible = false;
      if (H.ball) H.ball.root.visible = false;
      if (H.fig) H.fig.root.visible = false;
    });
    // (the one your key would take you through lights up, and its ring: mirrorNear, the same as the prompt)
    const me = this.p && this.p.pos ? { x: this.p.pos[0], z: this.p.pos[2] } : null;
    const near = me ? mirrorNear(this.mirrorSpots, me.x, me.z, this.role === 'verity') : null;
    const ready = this.ctx.serverNow() >= (this.mirrorAt || 0);
    for (const M of this.mirrorMeshes || []) {
      const on = M.m === near;
      M.gm.opacity = (on ? 0.72 : 0.45) + 0.12 * Math.sin(this.time * (on ? 4 : 1.7));
      M.gm.color.setHex(on && ready ? 0xdff2ff : 0xb8c8d8);
      M.ring.material.opacity = on ? (ready ? 0.6 : 0.3) : 0.22 + 0.06 * Math.sin(this.time * 1.7);
    }
  },

  /** What the goal line under the clock adds for an Event (hud.js): his lives, how flat the level is, the dark's next stage. */
  goalExtra() {
    const ev = this.eventId; const now = this.ctx.serverNow();
    if (ev === 'turncoat' && this.tcMe && this.role === 'hider') return this.tcMe.caught ? ' · 🗳️ voted out' : ' · 🎭 YOU are the turncoat: you win if he does';
    if (ev === 'hunting' && this.lives) return ` · ❤️ ${this.lives[0] ?? 0} li${this.lives[0] === 1 ? 'fe' : 'ves'} left`;
    if (ev === 'colossus') return ` · ${Math.round((this.flat || 0) * 100)}% flattened (${Math.round((this.flatWin || 0.75) * 100)}% and he wins)`;
    if (ev === 'closing' && this.dark) {
      const D = this.dark;
      if (D.next == null) return ' · the last stage';
      const left = Math.max(0, Math.ceil((D.at - now) / 1000));
      return D.at && left <= Math.round(D.warn / 1000) ? ` · ⚠️ the dark closes in ${left} s` : ` · stage ${D.stage + 1} of 4`;
    }
    if (ev === 'cashout') return this.cashGoal(); // (cashoutfx.js)
    if (ev === 'warzone') return this.warGoal(); // (warzonefx.js)
    if (ev === 'dontblink' && this.role === 'hider') return now < this.blinkShut ? ' · 😑 blinking' : this.blinkWarnAt && now - this.blinkWarnAt < 2000 ? ' · 😣 blink coming' : '';
    return '';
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
      const m = await makeMonster(T, this.lib, () => {}, { quick: this.rushed });
      if (this.destroyed) return;
      m.antlers = headAntlers(T, m.headG);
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
        const g = await makeMonster(T, this.lib, () => {}, { material: ghostMaterial(T, this.ghostMat.uniforms, clip), eyeMaterial: new T.MeshBasicMaterial({ color: 0x000000 }), quick: this.rushed });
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
    if (type.startsWith('cash') && this.cash) return this.cashFx(type, p); // (Cashout's: cashoutfx.js)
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
        if (p.quiet) { // (Warzone's crates and guns, put back one at a time: a marker where it lands, no message)
          if (this.role === 'hider') this.pings.push({ x: p.x, y: 0.6, z: p.z, kind: 'drop', t: this.time, text: (p.items || []).some((it) => it.kind === 'gun') ? '🔫 Gun' : '📦 Ammo', life: 8 });
        } else if (this.role === 'hider') {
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
      case 'rift': // (the Glitch: glitchfx.js)
        this.onRift(p);
        return true;
      case 'infected': // (Infection: you were caught; you get up as one of him)
        this.red = Math.max(this.red || 0, 0.5);
        this.message(this.fun ? '🧟 Tagged! In a moment you\'re on his team.' : '🧟 You\'re infected. In a moment you get up as one of him.', 2600, 'bad');
        return true;
      case 'infect': { // (someone got up as a small one of him)
        const at = [p.x, 1, p.z];
        if (A && this.camDist(at) < 26) A.glitch(at, 0.5);
        if (p.id !== this.ctx.me) this.message(this.fun ? `🧟 ${this.nameOf(p.id)} joined his team.` : `🧟 ${this.nameOf(p.id)} got up as a small one of him.`, 2200, this.role === 'hider' ? 'bad' : 'good');
        return true;
      }
      // ---- Don't Blink
      case 'blink':
        if (p.warn) { this.blinkWarnAt = now; this.message('😣 Your eyes are tired: you\'re about to blink. Someone else watch him!', 1500, 'bad'); }
        if (p.shut) this.blinkShut = p.shut;
        return true;
      case 'stone':
        if (this.role === 'verity') this.message(p.on ? '👁️ They\'re looking at you. You can\'t move.' : '👁️ Nobody\'s looking. Go.', 1200, p.on ? 'bad' : 'good');
        return true;
      // ---- Colossus
      case 'stomp': {
        const w = p.walls || {};
        const n = (w.h || []).length + (w.v || []).length + (w.p || []).length;
        if (n) { M.breakWalls(this.map, w); this.brokenN = (this.brokenN || 0) + n; this.wallsDirty = true; }
        if (this.orbital) { if (n) this.orbital.shatter(w, p.x, p.z, 0.6); this.orbital.dust(p.x, p.z, p.r * 0.8, 0.15); }
        const at = [p.x, 0.3, p.z]; const d = this.camDist(at);
        if (A) { A.collapseWalls(at, this.muffle(at)); A.thump(at, false, this.muffle(at), 2.2); }
        this.shake = Math.max(this.shake, Math.max(0.15, 1.1 - d / 14));
        return true;
      }
      case 'flat': this.flat = p.k; return true;
      // ---- Hunting Season
      // (The Turncoat's own: turncoatfx.js)
      case 'jammed': if (this.role === 'hider') { this.message('🔧 Your gun\'s jammed!', 1500, 'bad'); if (A) A.click(null); } return true;
      case 'marked': this.message('🎭 Someone marked you: he can see you for a few seconds. Move!', 2500, 'bad'); return true;
      case 'mirror': {
        const mine = p.id ? p.id === this.ctx.me : this.role === 'verity' && p.vi === this.myI;
        if (mine) {
          if (p.id) this.mySide = p.side;
          this.mirrorAt = now + OTHER.again; // (for the prompt: it won't take you again till then)
          this.glitch = Math.max(this.glitch || 0, 0.5); this.black = Math.max(this.black || 0, 0.6);
          if (!p.id) this.message(p.side ? '🪞 Back through the mirror: your own side, the rotted one.' : '🪞 Through the mirror: their side. Go find them.', 2200, p.side ? 'bad' : 'good'); // (him: the rotted side is his)
          else this.message(p.side ? '🪞 Through the mirror: the other side. Everything here has rotted.' : '🪞 Back through the mirror: your own side.', 2200, p.side ? 'bad' : 'good');
        }
        if (A) A.ping([p.x, 1, p.z]);
        return true;
      }
      case 'crawl': { // (Shrunk: someone's gone into a mouse hole; you: through the wall, out the other end: hider.js crawlPos)
        if (p.id === this.ctx.me) {
          this.tpSeq = p.s; this.p.vel = [0, 0];
          this.crawl = { from: p.from, to: p.to, at: now, until: p.until, s: p.s };
          this.crawlAgain = p.until + SHRUNK.hole.again;
        }
        if (A && this.camDist([p.from[0], 0.1, p.from[1]]) < 12) A.click([p.from[0], 0.1, p.from[1]]);
        return true;
      }
      case 'tripped': {
        const at = [p.x || 0, 0.3, p.z || 0];
        if (A) A.thump(at, false, 0, 1.4);
        if (this.role === 'verity') { this.message(`🐭 They tripped you (your ${p.leg}). You're down a moment.`, 2200, 'bad'); this.shake = Math.max(this.shake || 0, 0.5); } else this.message(`🐭 He tripped over! (his ${p.leg})`, 2000, 'good');
        return true;
      }
      case 'sensor':
        if (this.role === 'hider') {
          this.pings.push({ x: p.x, y: 0.6, z: p.z, kind: 'verity', t: this.time, text: this.fun ? '🏹 He\'s around here' : '🏹 Sensor: around here' });
          if (this.pings.length > 12) this.pings.shift();
          this.message(`🏹 The sensor has him somewhere round ${p.area}.`, 2000, 'good');
          if (A) A.ping([p.x, 1, p.z]);
        } else if (this.role === 'verity') this.message('🏹 Their sensor just pinged near you. Move.', 1800, 'bad');
        return true;
      case 'lives':
        this.lives = this.lives || [];
        this.lives[p.vi] = p.lives;
        if (p.lives) this.message(this.role === 'verity' ? `🏹 A life gone: ${p.lives} left.` : `🏹 A life taken! ${p.lives} left.`, 2200, this.role === 'verity' ? 'bad' : 'good');
        return true;
      // ---- The Closing Dark
      case 'darkWarn':
        this.dark = { ...(this.dark || {}), ...p, shown: (this.dark && this.dark.shown) || p.R };
        if (this.role !== 'spectator') this.warn(`🕳️ The dark closes in ${Math.round(p.warn / 1000)} s. Get inside the purple line.`, 3500);
        if (A) A.rumble([p.x, 2, p.z], 2, 0.5);
        return true;
      case 'darkClose': {
        this.dark = { ...(this.dark || {}), ...p, shown: (this.dark && this.dark.shown) || p.R };
        for (const b of p.moved || []) {
          const mb = this.map.breakers.find((x) => x.id === b.id); if (mb) Object.assign(mb, b);
          const br = this.level && this.level.breakers.get(b.id);
          if (br) { br.root.position.set(b.x, b.y, b.z); br.root.rotation.y = b.yaw; }
          const st = this.breakerState[b.id]; if (st) st.p = 0;
        }
        if ((p.moved || []).length && this.level && this.level.cables) this.level.cables.group.visible = false; // (the cables led to where they were)
        this.shake = Math.max(this.shake, 0.4);
        if (A) A.collapse([p.x, 2, p.z]);
        if (this.role === 'hider' && (p.moved || []).length) this.message(`🕳️ ${p.moved.length} breaker${p.moved.length === 1 ? '' : 's'} moved inward.`, 2400);
        return true;
      }
      case 'void':
        this.voidOn = p.on ? p.until : 0;
        if (p.on) this.warn('🕳️ You\'re in the dark! Get back inside the line, now.', 2500);
        return true;
      case 'voided':
        if (p.id === this.ctx.me) this.voidedMe = true;
        else if (this.role !== 'spectator') this.message(`🕳️ The dark took ${this.nameOf(p.id)}.`, 2200, this.role === 'verity' ? 'good' : 'bad');
        if (A) A.noclip([p.x, 1, p.z]);
        return true;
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
    if (this.sides) this.sidesFrame(); // (The Other Side)
    if (this.holeMeshes) this.holesFrame(); // (Shrunk)
    if (this.cash) this.cashFrame(dt); // (Cashout: cashoutfx.js)
    // his copy
    this.updateFake(dt);
    if (this.gl) this.updateGlitch(dt); // (the Glitch: glitchfx.js)
    // Don't Blink: your eyes shut (black)
    if (now < this.blinkShut && this.role === 'hider' && this.status === 'alive') this.black = Math.max(this.black, 1);
    // the Closing Dark: the wall of nothing closing in (it slides in over a second and a half), the next ring flickering
    if (this.darkFx && this.dark) {
      const D = this.dark; const F = this.darkFx;
      D.shown += (D.R - D.shown) * Math.min(1, dt * 2);
      F.wall.scale.set(D.shown, 1, D.shown);
      const coming = D.next != null && D.at && now >= D.at - D.warn;
      F.warn.visible = coming;
      if (coming) { F.warn.scale.set(D.next, 1, D.next); F.warn.material.opacity = 0.14 + 0.1 * Math.sin(this.time * 9); }
      // (in it: everything going dark, faster as it's about to take you)
      if (this.voidOn && this.role === 'hider' && this.status === 'alive') this.black = Math.max(this.black, 0.35 + 0.5 * Math.min(1, 1 - (this.voidOn - now) / 4000));
    }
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
    m.antlers.show(Boolean(this.vs[0] && this.vs[0].antlers));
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
