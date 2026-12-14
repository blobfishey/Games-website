// Run from Verity — The Glitch, in the browser (mixed into the game class: `this` is the game). The pieces are built
// by engine/glitchworld.js (client.js setupLevel); this is what moves: the seams flickering, the rifts, the air (fog,
// how far you see, the level's sounds and its floor underfoot) following whichever piece you're in, and every piece's
// own special effects (its map's fx: engine/mapfx.js), each given its own map and moved to where its piece is.
// The server runs the Event: server/games/runfromverity/events.js (glitchRules, placeRifts, updateRifts).

import { mapOf } from './engine/maps/index.js';
import { themeOf } from './engine/themes.js';
import { fxKit } from './engine/mapfx.js';
import { seamMesh, riftMesh } from './engine/glitchworld.js';

/** A point in a piece (x, z from its corner) → where it is on the whole map; anything else as it was. */
const shifter = (ox, oz) => (v) => (Array.isArray(v) && v.length === 3 && typeof v[0] === 'number' && typeof v[2] === 'number' ? [v[0] + ox, v[1], v[2] + oz] : v);

export const GlitchFxMixin = {
  /** The level's built (eventfx.js eventLevel): the seams and the rifts (in the level: compiled with the rest). */
  glitchSetup(s) {
    if (!this.level || !this.level.pieces) return;
    const T = this.T;
    const seams = seamMesh(T, this.map);
    this.level.root.add(seams.mesh);
    const rifts = riftMesh(T, s.rifts || []);
    this.level.root.add(rifts.group);
    this.gl = { seams, rifts, piece: -2, checkAt: 0 };
  },

  /** Every piece's own special effects (levelfx.js levelFxSetup), each in a group where its piece is. */
  glitchMapFx() {
    const T = this.T; const L = this.lfx; const map = this.map;
    L.pieceFx = [];
    for (const p of this.level.pieces.list) {
      const def = mapOf(p.t.level);
      if (!def || !def.fx) continue;
      const { ox, oz } = p; const n = p.t.n; const sub = p.t.sub;
      const root = new T.Group(); root.position.set(ox, 0, oz); root.name = `piece-fx-${p.t.level}`;
      this.level.root.add(root);
      const shift = shifter(ox, oz);
      const light = new Float32Array(n * n);
      const e = { p, light, mul: null, fx: null, root };
      // (where you are, as the piece sees it: from its corner)
      const camPos = new T.Vector3();
      const cam = new Proxy(this.camera, { get: (c, k) => { if (k === 'position') return camPos.set(c.position.x - ox, c.position.y, c.position.z - oz); const v = c[k]; return typeof v === 'function' ? v.bind(c) : v; } });
      // (its sounds: placed where they are on the whole map)
      const shiftArg = (x) => (x && typeof x === 'object' && !Array.isArray(x) && Array.isArray(x.pos) ? { ...x, pos: shift(x.pos) } : shift(x));
      const audio = this.audio ? new Proxy(this.audio, { get: (a, k) => { const v = a[k]; return typeof v === 'function' ? (...args) => v.apply(a, args.map(shiftArg)) : v; } }) : null;
      // (its objects: the whole map's, found by where the piece's own one was put)
      const ids = new Map();
      const objOf = (id) => {
        if (!ids.has(id)) {
          const o = (sub.objs || []).find((q) => q.id === id);
          const w = o && (map.objs || []).find((q) => Math.abs(q.x - (o.x + ox)) < 0.05 && Math.abs(q.z - (o.z + oz)) < 0.05);
          ids.set(id, w ? w.id : null);
        }
        const wid = ids.get(id);
        const o = wid && this.objs && this.objs.get(wid);
        return o ? { ...o, x: o.x - ox, z: o.z - oz } : null;
      };
      const kit = Object.assign(fxKit(this, root), {
        map: sub, lib: p.lb, theme: p.th, audio,
        camera: () => cam,
        muffle: (q) => (this.muffle ? this.muffle(shift(q)) : 0),
        light: () => light,
        tint: () => (e.mul ||= new Float32Array(n * n * 3).fill(1)),
        untint: () => { e.mul = null; this.pieceTint(p, null); },
        say: (text, ms = 3200, cls = '') => { if (this.gl && this.gl.piece === p.k && this.message) this.message(text, ms, cls); }, // (only in it)
        shake: (pos, amt, range) => { if (this.shakeNear) this.shakeNear(shift(pos), amt, range); },
        obj: objOf,
      });
      try { e.fx = def.fx.build(kit); } catch (err) { console.error('[runfromverity] glitch piece fx', p.t.level, err); continue; }
      L.pieceFx.push(e);
    }
  },

  /** A piece's colour on the light (its alarm's red: mul, n × n × 3), or back to plain (null). */
  pieceTint(p, mul) {
    const f = this.level && this.level.field; if (!f) return;
    if (!f.mul) { if (!mul) return; f.mul = new Float32Array(f.level.length * 3).fill(1); }
    const { c0, r0, n } = p.t; const cols = this.map.cols;
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        const i = ((r0 + r) * cols + c0 + c) * 3; const j = (r * n + c) * 3;
        f.mul[i] = mul ? mul[j] : 1; f.mul[i + 1] = mul ? mul[j + 1] : 1; f.mul[i + 2] = mul ? mul[j + 2] : 1;
      }
    }
  },

  /** Every frame (levelfx.js): each piece's effects, with its own light as it is now, and its colour back on the whole. */
  updatePieceFx(dt) {
    const f = this.level && this.level.field; const now = this.ctx.serverNow(); const cols = this.map.cols;
    for (const e of this.lfx.pieceFx) {
      const { c0, r0, n } = e.p.t;
      if (f) for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) e.light[r * n + c] = f.level[(r0 + r) * cols + c0 + c];
      try { if (e.fx && e.fx.update) e.fx.update(dt, now); } catch (err) { console.error('[runfromverity] glitch piece fx', e.p.t.level, err); e.fx = null; }
      if (e.mul) this.pieceTint(e.p, e.mul);
    }
  },

  /** Every frame (eventfx.js): the seams and rifts flicker; the air follows the piece you're in. */
  updateGlitch(dt) {
    const G = this.gl; if (!G) return;
    G.seams.U.uTime.value = this.time; G.rifts.U.uTime.value = this.time;
    G.seams.U.uFun.value = this.fun ? 1 : 0;
    const cam = this.camera.position;
    for (const r of G.rifts.list) r.m.rotation.y = Math.atan2(cam.x - r.r.x, cam.z - r.r.z);
    if (this.time < G.checkAt) return;
    G.checkAt = this.time + 0.4;
    const k = this.level.pieces.at(cam.x, cam.z);
    if (k < 0 || k === G.piece) return;
    G.piece = k;
    const t = this.map.tiles[k];
    const th = themeOf(t.level);
    // (the piece's air: its fog, how far you see, its floor underfoot, its hum; the light's colours stay everyone's)
    const { palette, base, ...air } = th; void palette; void base;
    Object.assign(this.theme, air);
    this.hereLevel = t.level;
    this.camera.far = th.far || 200; this.camera.updateProjectionMatrix();
    if (this.audio) this.audio.swapLevel(t.level, th); // (no word on screen as you cross: the owner found it clunky)
  },

  /** Someone (or one of him) went into a rift and came out of another (the server's updateRifts). */
  onRift(p) {
    const A = this.audio;
    const from = [p.fx, 1.2, p.fz]; const to = [p.x, 1.2, p.z];
    const mine = p.id ? p.id === this.ctx.me : this.myI != null && p.vi === this.myI;
    if (mine) {
      this.glitch = Math.max(this.glitch || 0, 1);
      this.shake = Math.max(this.shake || 0, 0.3);
      if (A) { A.noclip(to); A.glitch(to, 1); }
      this.message(this.fun ? '👾 Whee! The rift popped you out somewhere else.' : '👾 The rift threw you somewhere else.', 1800);
      return;
    }
    for (const at of [from, to]) {
      if (this.camDist(at) > 24) continue;
      if (A) A.glitch(at, 0.6);
      this.addSparks(at, 14, this.dotMatCyan || this.sparkMat);
    }
    if (p.vi != null && this.role === 'hider' && this.camDist(to) < 14) this.warn('He came out of a rift near you.', 1800);
  },
};
