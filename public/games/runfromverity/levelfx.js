// Run from Verity — the level's own goings-on, in the browser (mixed into the game class: `this` is the game). What
// props.js put there comes alive: Level 1 and 2's pipes drip (a drop, a splash, a plink), Level 2's joints vent
// steam in bursts (you can't see through it, and it hisses), Level 3's fuse boxes spark (the light jumps), Level 5's
// doors open on their own (and slam) and its chandelier sways. The level's blackouts (Level 1's Flickering, Level
// 3's surges: levels.js, the same for everyone) get their sound and a warning. And now and then something somewhere
// near makes a noise: a clang in the pipes, a knock, a groan, a crackle, a door, a party through the walls, a whisper
// right behind you where there's nobody (Level 3 has places where you hear them more).
//
// Steam and the doors run off the server's clock, so everyone sees the same vent hissing and the same door swinging.

import * as M from './engine/maze.js';
import { levelFlicker } from './engine/levels.js';
import { mapOf } from './engine/maps/index.js';
import { fxKit } from './engine/mapfx.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const ease = (x) => x * x * (3 - 2 * x);
const hash = (a, b) => { let h = (Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263)) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const lookDir = (yaw) => [-Math.sin(yaw), 0, -Math.cos(yaw)];
const PUFFS = 140;

export const LevelFxMixin = {
  levelFxInit() {
    this.lfx = { drops: [], puffs: [], next: new Map(), lastW: null, ambientAt: 6 + Math.random() * 6, steam: new Map() };
  },

  /** The level's built: the sprites its effects use. */
  levelFxSetup() {
    const T = this.T; const L = this.lfx;
    L.puffTex = this.lib.puff();
    L.dropMat = new T.SpriteMaterial({ map: this.lib.dot(), color: new T.Color(0.55, 0.62, 0.7), transparent: true, depthWrite: false, opacity: 0.85 });
    // the map's own special effects (maps/<id>.js fx: engine/mapfx.js), in a group of the level's (so they go with it)
    this.mapFxDispose();
    const def = mapOf(this.floorLevel || this.levelId);
    if (this.level && this.level.pieces) this.glitchMapFx(); // (the Glitch: every piece's own: glitchfx.js)
    else if (def && def.fx && this.level) {
      const root = new T.Group();
      this.level.root.add(root);
      L.mapFxRoot = root; // (its group: a test can hide it to see what the effects cost)
      try { L.mapFx = def.fx.build(fxKit(this, root)); } catch (err) { console.error('[runfromverity] map fx', err); L.mapFx = null; }
    }
    // Level 3: where the whispers are (a few cells, the same for everyone)
    L.whisperCells = new Set();
    if ((this.floorLevel || this.levelId) === 'level3') {
      const m = this.map;
      for (let i = 0; i < m.cols * m.rows; i++) if (hash(i + m.seed % 9973, 31) < 0.1) L.whisperCells.add(i);
    }
  },

  /** What the floor's made of here (for footsteps): the theme's, but the hotel's ballroom is marble. */
  floorAt(x, z) {
    const step = this.theme ? this.theme.step : 'carpet';
    const map = this.map;
    if ((this.hereLevel || this.floorLevel || this.levelId) === 'level5' && map) {
      const c = M.cellOf(x); const r = M.cellOf(z);
      if (M.inside(map, c, r) && map.zone[r * map.cols + c] === 2) return 'stone';
    }
    return step;
  },

  /** What kind of place the camera's in (0 a corridor, 1 a room, 2 a hall). */
  zoneHere() {
    const map = this.map;
    if (!map || !this.camera) return 0;
    const c = M.cellOf(this.camera.position.x); const r = M.cellOf(this.camera.position.z);
    return M.inside(map, c, r) ? map.zone[r * map.cols + c] : 0;
  },

  /** The map's own events (handled: true). 'cough': someone breathed in a vent's gas (Pipe Dreams: the server's
   *  updateGas); everyone hears it where they are, him too. */
  onLevelEvent(type, p) {
    if (type !== 'cough') return false;
    const mine = p.id === this.ctx.me;
    const pos = mine ? null : [p.x, 1.5, p.z];
    if (this.audio && (mine || this.camDist(pos) < 30)) this.audio.cough(pos, pos ? this.muffle(pos) : 0);
    if (mine) this.message(this.fun ? 'Achoo! A bubble tickled your nose.' : '*cough* You breathed in the gas. He might have heard that.', 2200, this.fun ? '' : 'bad');
    return true;
  },

  /** The map's special effects go (a new floor, or the game's torn down). */
  mapFxDispose() {
    const L = this.lfx;
    if (L && L.mapFx) { try { if (L.mapFx.dispose) L.mapFx.dispose(); } catch { /* (gone anyway) */ } L.mapFx = null; }
    if (L && L.pieceFx) { for (const e of L.pieceFx) { try { if (e.fx.dispose) e.fx.dispose(); } catch { /* (gone anyway) */ } } L.pieceFx = null; }
  },

  updateLevelFx(dt) {
    if (this.lfx.mapFx && this.lfx.mapFx.update) this.lfx.mapFx.update(dt, this.ctx.serverNow());
    if (this.lfx.pieceFx) this.updatePieceFx(dt); // (the Glitch: glitchfx.js)
    const props = this.level && this.level.props;
    if (!props || !this.lfx.dropMat) return;
    const L = this.lfx; const A = this.audio; const t = this.time; const now = this.ctx.serverNow();
    const cam = this.camera.position;
    // the emitters near you
    for (const e of props.emitters) {
      const d = Math.hypot(e.at[0] - cam.x, e.at[2] - cam.z);
      if (e.kind === 'steam') { this.updateSteam(e, d, now, dt); continue; }
      if (d > 24) continue;
      let next = L.next.get(e);
      if (next == null) { next = t + e.phase * (e.kind === 'drip' ? 4 : 9); L.next.set(e, next); }
      if (t < next) continue;
      if (e.kind === 'drip') { L.next.set(e, t + 1.2 + Math.random() * 4.5); this.spawnDrop(e); } else if (e.kind === 'spark') { L.next.set(e, t + 3.5 + Math.random() * 9); this.sparkBurst(e, d); }
    }
    // falling drops (and their splashes)
    for (const p of L.drops) {
      p.v -= 9.8 * dt;
      p.s.position.y += p.v * dt;
      if (p.s.position.y <= 0.02) {
        p.dead = true;
        this.scene.remove(p.s);
        const at = [p.s.position.x, 0.02, p.s.position.z];
        if (A && this.camDist(at) < 12) A.drip(at, this.muffle(at));
        if (this.camDist(at) < 9) this.addSparks(at, 3, L.dropMat);
      }
    }
    L.drops = L.drops.filter((p) => !p.dead);
    // steam: billowing out, slowing, spreading, thinning
    for (const p of L.puffs) {
      p.t += dt;
      const k = p.t / p.life;
      if (k >= 1) { p.dead = true; this.scene.remove(p.s); p.s.material.dispose(); continue; }
      const drag = Math.exp(-2.2 * dt);
      p.v[0] *= drag; p.v[2] *= drag; p.v[1] = p.v[1] * drag + 0.25 * dt;
      p.s.position.x += p.v[0] * dt; p.s.position.y += p.v[1] * dt; p.s.position.z += p.v[2] * dt;
      p.s.position.y = Math.min(p.s.position.y, this.ceil - 0.2);
      p.s.scale.setScalar(p.size0 + k * p.grow);
      p.s.material.opacity = (k < 0.15 ? k / 0.15 : 1 - (k - 0.15) / 0.85) * p.alpha;
      p.s.material.rotation += p.spin * dt;
    }
    L.puffs = L.puffs.filter((p) => !p.dead);
    // the hotel's doors, the chandelier
    for (const a of props.anim) {
      if (a.kind === 'chandelier') { a.obj.rotation.x = Math.sin(t * 0.45 + 1) * 0.012; a.obj.rotation.z = Math.sin(t * 0.6) * 0.01; } else if (a.kind === 'door') this.updateDoor(a, now);
    }
    // the level's blackouts (Level 1's Flickering, Level 3's surges)
    const lf = levelFlicker(this.map, now);
    if (lf && now >= lf.at && lf.w !== L.lastW) {
      L.lastW = lf.w;
      const d = Math.hypot(lf.x - cam.x, lf.z - cam.z);
      if (A && d < lf.rad + 14) A.powerDown([lf.x, 2.6, lf.z], lf.surge, d < lf.rad ? 0 : this.muffle([lf.x, 1.5, lf.z]));
      if (d < lf.rad + 2 && this.role === 'hider' && this.status === 'alive') this.message(lf.surge ? 'A surge. The lights are going.' : 'The lights are flickering out…', 2400, 'bad');
      else if (d < lf.rad + 2 && this.role === 'verity') this.message(lf.surge ? 'A surge: the lights round here are going. Your time.' : 'The lights round here are going out. Your time.', 2400, 'good');
    }
    // something, somewhere near
    if (t >= L.ambientAt) { L.ambientAt = t + 5 + Math.random() * 9; this.ambientNoise(); }
  },

  /** A drop leaving a pipe. */
  spawnDrop(e) {
    const T = this.T;
    const s = new T.Sprite(this.lfx.dropMat);
    s.position.set(e.at[0], e.at[1], e.at[2]);
    s.scale.setScalar(0.035);
    this.scene.add(s);
    this.lfx.drops.push({ s, v: 0 });
  },

  /**
   * A joint venting steam: bursts on a schedule of its own (the server's clock, so everyone sees it), a thick white
   * jet out of the wall that rolls up and spreads; it hisses.
   */
  updateSteam(e, d, now, dt) {
    const period = 8000 + e.phase * 9000; const len = 1300 + e.phase * 1500;
    const ph = (now + Math.floor(e.phase * 1e6)) % period;
    const on = ph < len;
    const st = this.lfx.steam.get(e) || { acc: 0, hissing: false };
    this.lfx.steam.set(e, st);
    if (!on) { st.hissing = false; return; }
    if (d > 26) return;
    if (!st.hissing) {
      st.hissing = true;
      if (this.audio && d < 18) this.audio.steam(e.at, (len - ph) / 1000, this.muffle(e.at));
    }
    // lit by where it is (and by your flashlight)
    const map = this.map; const c = clamp(M.cellOf(e.at[0]), 0, map.cols - 1); const r = clamp(M.cellOf(e.at[2]), 0, map.rows - 1);
    const lit = clamp(this.level.field.level[r * map.cols + c] * 0.8 + 0.08 + (this.flashLight && this.flashLight.intensity > 0 && d < 12 ? 0.25 : 0), 0.05, 1.1);
    st.acc += dt * 30;
    while (st.acc >= 1 && this.lfx.puffs.length < PUFFS) {
      st.acc -= 1;
      const T = this.T;
      const mat = new T.SpriteMaterial({ map: this.lfx.puffTex, color: new T.Color(0.86 * lit, 0.85 * lit, 0.82 * lit), transparent: true, depthWrite: false, opacity: 0 });
      mat.rotation = Math.random() * Math.PI * 2;
      const s = new T.Sprite(mat);
      s.position.set(e.at[0] + e.n[0] * 0.05, e.at[1], e.at[2] + e.n[2] * 0.05);
      const sp = 2.2 + Math.random() * 1.2;
      this.scene.add(s);
      this.lfx.puffs.push({
        s, t: 0, life: 1.4 + Math.random() * 1.1, size0: 0.15, grow: 1.3 + Math.random() * 0.8, alpha: 0.5 + Math.random() * 0.25, spin: (Math.random() - 0.5) * 0.8,
        v: [e.n[0] * sp + (Math.random() - 0.5) * 0.5, 0.3 + Math.random() * 0.3, e.n[2] * sp + (Math.random() - 0.5) * 0.5],
      });
    }
    st.acc = Math.min(st.acc, 2);
  },

  /** A fuse box sparking: a spray of sparks, a crackle, the light in that cell jumping. */
  sparkBurst(e, d) {
    this.addSparks(e.at, 6 + Math.floor(Math.random() * 8), this.sparkMat);
    if (this.audio && d < 20) this.audio.zap(e.at, this.muffle(e.at));
    const map = this.map;
    this.zapCell = clamp(M.cellOf(e.at[2]), 0, map.rows - 1) * map.cols + clamp(M.cellOf(e.at[0]), 0, map.cols - 1);
    this.zapUntil = this.time + 0.07 + Math.random() * 0.08;
    if (d < 14) { this.flashPoint.position.set(e.at[0] + e.n[0] * 0.3, e.at[1], e.at[2] + e.n[2] * 0.3); this.flashPoint.intensity = Math.max(this.flashPoint.intensity, 3); }
  },

  /**
   * A door that opens on its own: every half a minute or so (its own schedule, off the server's clock), it creaks
   * open into the corridor onto pure black, waits, and closes again; some swing shut with a slam.
   */
  updateDoor(a, now) {
    const P = 24_000 + (a.seed % 9) * 4000; const off = (a.seed * 7919) % P;
    const ph = (now + P * 100 - off) % P;
    const open = 1300; const hold = 2600 + (a.seed % 5) * 900; const slam = a.seed % 2 === 1; const close = slam ? 240 : 1500;
    let f = 0;
    if (ph < open) f = ease(ph / open);
    else if (ph < open + hold) f = 1;
    else if (ph < open + hold + close) { const k = (ph - open - hold) / close; f = slam ? 1 - k * k : 1 - ease(k); }
    const ang = (0.5 + (a.seed % 3) * 0.2) * f;
    a.pivot.rotation.y = a.yaw - ang; // (into the corridor)
    const stage = ph < open ? 1 : ph < open + hold ? 2 : ph < open + hold + close ? 3 : 0;
    if (stage !== a.stage) {
      const prev = a.stage; a.stage = stage;
      if (prev === undefined || !this.audio) return;
      const pos = [a.pivot.position.x + (a.ox || 0), 1.2, a.pivot.position.z + (a.oz || 0)]; // (ox, oz: a Glitch piece's)
      const d = this.camDist(pos);
      if (d > 26) return;
      if (stage === 1) this.audio.creak(pos, this.muffle(pos), 1.3);
      else if (stage === 3 && !slam) this.audio.creak(pos, this.muffle(pos), 1.4);
      else if (stage === 0 && prev === 3 && slam) { this.audio.slam(pos, this.muffle(pos)); this.shakeNear(pos, 0.15, 8); }
    }
  },

  /** Now and then: something, somewhere near, that belongs to the level. */
  ambientNoise() {
    const A = this.audio;
    if (!A || !A.ctx || !this.camera) return;
    const cam = this.camera.position;
    const a = Math.random() * Math.PI * 2; const dist = 9 + Math.random() * 14;
    const pos = [cam.x + Math.cos(a) * dist, 2.2, cam.z + Math.sin(a) * dist];
    const muffle = Math.max(0.35, this.muffle(pos));
    const roll = Math.random();
    switch (this.hereLevel || this.floorLevel || this.levelId) { // (hereLevel: the Glitch's piece you're in: glitchfx.js)
      case 'warehouse':
        // (the roof's own ticks and groans are the audio's: here, a pallet shifting on a rack, something rolling)
        if (roll < 0.45) A.creak(pos, muffle, 0.8 + Math.random()); else if (roll < 0.75) A.clang(pos, Math.max(0.5, muffle)); else A.drip(pos, muffle);
        break;
      case 'level1':
        if (roll < 0.55) A.clang(pos, muffle); else if (roll < 0.8) A.groan(pos, muffle); else A.drip(pos, muffle);
        break;
      case 'level2':
        if (roll < 0.4) A.knock(pos, 2 + Math.floor(Math.random() * 4), muffle); else if (roll < 0.7) A.clang(pos, muffle); else if (roll < 0.85) A.groan(pos, muffle); else A.steam(pos, 1 + Math.random(), Math.max(0.6, muffle));
        break;
      case 'level3': {
        const c = M.cellOf(cam.x); const r = M.cellOf(cam.z);
        const here = M.inside(this.map, c, r) && this.lfx.whisperCells.has(r * this.map.cols + c);
        if (here || roll < 0.12) {
          // right behind you
          const f = lookDir(this.viewYaw || 0);
          A.whisper([cam.x - f[0] * 1.6 + (Math.random() - 0.5), 1.6, cam.z - f[2] * 1.6 + (Math.random() - 0.5)]);
          if (here) this.lfx.ambientAt = this.time + 3 + Math.random() * 4;
        } else if (roll < 0.6) A.crackle(pos); else if (roll < 0.8) A.zap(pos, muffle); else A.knock(pos, 1 + Math.floor(Math.random() * 3), muffle);
        break;
      }
      case 'level5':
        if (roll < 0.3) A.creak(pos, muffle, 1 + Math.random()); else if (roll < 0.5) A.slam(pos, Math.max(0.6, muffle)); else if (roll < 0.85) A.chatter(pos, 0.85);
        else { const f = lookDir(this.viewYaw || 0); A.whisper([cam.x - f[0] * 2, 1.6, cam.z - f[2] * 2]); }
        break;
      default:
    }
  },

  levelFxDispose() {
    if (!this.lfx) return;
    this.mapFxDispose();
    for (const p of this.lfx.puffs) p.s.material.dispose();
    this.lfx.drops = []; this.lfx.puffs = [];
  },
};
