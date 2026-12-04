// Run from Verity — objects, in the browser (mixed into the game class: `this` is the game). The boxes, chairs, cones,
// crates and drums lying about (engine/objects.js says what they are and the rules; the server owns them:
// server/games/runfromverity/objects.js). Every browser builds the floor's natural set from its seed (map.objs), and
// the server sends only changes (the state's `objs`, and the 'obj' events).
//
// Drawn instanced: one InstancedMesh per kind, per look (whole, cracked, and Fun mode's toy colours), per chunk of the
// level (so what's off screen isn't drawn), lit by the level's light field (cellLit) like the props: no light of
// their own. A held one is drawn in its carrier's arms (theirs: client.js updateRemotes; yours: low in front of you);
// a thrown one flies the path the server worked out; a broken one bursts into pieces (one InstancedMesh for every
// piece flying about) with the sound of what it was made of (Fun mode: a pop and confetti).
//
// Hiders walk into them (hider.js extraRects: objHiderRects); he walks over them, except the ones sealing a passage
// (seeker.js seekerRects: objSealRects), which he smashes with his click. While you carry one, a ghost shows where it
// would go down (green, or red with why not: the same rule the server checks, OB.placeProblem).

import * as M from './engine/maze.js';
import * as OB from './engine/objects.js';
import { objGeometry } from './engine/objmodels.js';
import { cellLit } from './engine/world.js';

const CHUNK = 5; // cells per chunk side (as props.js)
const PIECES = 240; // the most pieces flying about at once
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lookDir = (yaw, pitch = 0) => [-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)];
const distRect = (x, z, rc) => Math.hypot(Math.max(rc[0] - x, 0, x - rc[2]), Math.max(rc[1] - z, 0, z - rc[3]));

export const ObjectsFxMixin = {
  objInit() {
    this.objs = new Map(); // id → { id, k, x, z, yaw, st, n, hp, by, rc, nat (where the seed put it), key (its chunk) }
    this.objSeal = new Set(); // the ones sealing a passage (solid to him)
    this.objChunk = new Map(); // key → { ids: Set, mesh, cap }
    this.objDirty = new Set();
    this.objIdx = new Map(); // cell → Set of resting ids
    this.objFly = new Map(); // id → { m, pts, land, spin }
    this.objBits = []; // pieces of broken ones
  },

  // ------------------------------------------------------------------ the floor
  /** A floor's level is built (setupLevel, swapLevel): its own natural set, drawn. */
  objLevel() {
    const T = this.T;
    for (const c of this.objChunk.values()) if (c.mesh) { this.objRoot.remove(c.mesh); c.mesh.dispose(); }
    for (const f of this.objFly.values()) this.scene.remove(f.m);
    this.objChunk.clear(); this.objDirty.clear(); this.objIdx.clear(); this.objFly.clear(); this.objs.clear(); this.objSeal.clear();
    this.objBits.length = 0;
    if (!this.objRoot) { this.objRoot = new T.Group(); this.scene.add(this.objRoot); }
    if (!this.objMat) {
      // (normal: lit like the level; Fun mode: their own bright colours, a little glossy, lit like people are)
      this.objMat = cellLit(new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.78, metalness: 0.05 }), this.U);
      this.objMatFun = cellLit(new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.38, metalness: 0, emissive: 0x2a2a2a }), this.Ufig || this.U);
      this.objBitMat = cellLit(new T.MeshStandardMaterial({ roughness: 0.7, metalness: 0.05 }), this.Ufig || this.U);
      this.objPieces = new T.InstancedMesh(new T.BoxGeometry(1, 1, 1), this.objBitMat, PIECES);
      this.objPieces.instanceMatrix.setUsage(T.DynamicDrawUsage);
      this.objPieces.setColorAt(0, new T.Color(1, 1, 1));
      this.objPieces.count = 0; this.objPieces.frustumCulled = false;
      this.scene.add(this.objPieces);
      this.tmpObj = { m4: new T.Matrix4(), q: new T.Quaternion(), e: new T.Euler(), v: new T.Vector3(), s: new T.Vector3(), c: new T.Color(), up: new T.Vector3(0, 1, 0) };
    }
    for (const o of this.map.objs || []) {
      const kind = OB.kindOf(this.map, o.k);
      const ob = { id: o.id, k: o.k, x: o.x, z: o.z, yaw: o.yaw, st: 'rest', n: 0, hp: kind.hp, by: null, nat: o, key: null, rc: OB.objRect(this.map, o) };
      this.objs.set(o.id, ob);
      this.objPlace(ob);
    }
    if (this.objGhostM) this.objGhostM.visible = false;
  },

  /** The state (joining, or a full update): every object as the server has it (the rest are where the seed put them). */
  objApply(s) {
    if (!this.map || !Array.isArray(s.objs)) return;
    const changed = new Map(s.objs.map((o) => [o.id, o]));
    for (const o of this.objs.values()) {
      const c = changed.get(o.id);
      const want = c || { ...o.nat, st: 'rest', n: 0, hp: OB.kindOf(this.map, o.k).hp, by: null };
      if (o.st !== want.st || o.x !== want.x || o.z !== want.z || o.yaw !== want.yaw || o.n !== want.n || (o.hp !== want.hp && want.hp != null)) this.objSet(o, want);
    }
    if (Array.isArray(s.oseal)) this.objSeal = new Set(s.oseal);
  },

  /** Which chunk mesh it's drawn in (its kind, how it looks, where), or null (not lying anywhere). */
  objKeyOf(o) {
    if (o.st !== 'rest' && o.st !== 'fly') return null;
    if (o.st === 'fly' && this.objFly.has(o.id)) return null; // (in the air: drawn on its own)
    const hp = OB.kindOf(this.map, o.k).hp;
    const cracked = o.n >= 1 || o.hp < hp * 0.5;
    const look = this.fun ? (cracked ? 'toyCracked' : 'toy') : (cracked ? 'cracked' : 'whole');
    return `${o.k}|${look}|${Math.floor(o.x / (M.CELL * CHUNK))},${Math.floor(o.z / (M.CELL * CHUNK))}`;
  },

  /** Put it in the right chunk (and the right cell, for finding the ones nearby). */
  objPlace(o) {
    const key = this.objKeyOf(o);
    if (o.key !== key) {
      if (o.key) { const c = this.objChunk.get(o.key); if (c) c.ids.delete(o.id); this.objDirty.add(o.key); }
      if (key) { let c = this.objChunk.get(key); if (!c) { c = { ids: new Set(), mesh: null, cap: 0 }; this.objChunk.set(key, c); } c.ids.add(o.id); }
      o.key = key;
    }
    if (key) this.objDirty.add(key);
    const cell = o.cell;
    const now = o.st === 'rest' ? M.cellOf(o.z) * this.map.cols + M.cellOf(o.x) : -1;
    if (cell !== now) {
      if (cell >= 0 && this.objIdx.has(cell)) this.objIdx.get(cell).delete(o.id);
      if (now >= 0) { if (!this.objIdx.has(now)) this.objIdx.set(now, new Set()); this.objIdx.get(now).add(o.id); }
      o.cell = now;
    }
  },

  /** It's somewhere else now, or in a different state. */
  objSet(o, w) {
    o.st = w.st; o.x = w.x ?? o.x; o.z = w.z ?? o.z; o.yaw = w.yaw ?? o.yaw; o.n = w.n ?? o.n; o.hp = w.hp ?? o.hp; o.by = w.by ?? o.by;
    o.rc = OB.objRect(this.map, o);
    this.objPlace(o);
    this.interactDirty = true;
  },

  /** Fun mode on or off: every chunk again, in its other colours. */
  objFunChanged() {
    if (!this.objs.size) return;
    for (const o of this.objs.values()) this.objPlace(o);
    for (const [key, c] of this.objChunk) if (c.mesh) { c.mesh.material = key.includes('|toy') ? this.objMatFun : this.objMat; }
    if (this.objHeldM) this.objHeldId = null; // (built again in its new colours)
  },

  /** The resting ones within rad of (x, z) (of their footprints). */
  objNear(x, z, rad = 1.4) {
    const out = [];
    const n = Math.ceil((rad + 0.6) / M.CELL); const c0 = M.cellOf(x); const r0 = M.cellOf(z);
    for (let r = r0 - n; r <= r0 + n; r++) {
      for (let c = c0 - n; c <= c0 + n; c++) {
        if (!M.inside(this.map, c, r)) continue;
        const s = this.objIdx.get(r * this.map.cols + c);
        if (s) for (const id of s) { const o = this.objs.get(id); if (o && distRect(x, z, o.rc) < rad) out.push(o); }
      }
    }
    return out;
  },

  /** What you (a hider) walk into round (x, z): every resting object (not one you're already well inside: you walk out). */
  objHiderRects(x, z) {
    const out = [];
    for (const o of this.objNear(x, z, 1.5)) if (distRect(x, z, o.rc) >= M.HIDER_R - 0.1) out.push(o.rc);
    return out;
  },

  /** What he walks into: only the ones sealing a passage. */
  objSealRects(x, z, rad = M.VERITY_R) {
    const out = [];
    if (!this.objSeal.size) return out;
    for (const o of this.objNear(x, z, 2.2)) if (this.objSeal.has(o.id) && distRect(x, z, o.rc) >= rad - 0.02) out.push(o.rc);
    return out;
  },

  /** The nearest object a ray hits before maxT (a bullet's tracer stops there), as { t, o }, or null. */
  objRay(eye, dir, maxT) {
    let best = null; let bt = maxT;
    for (const o of this.objs.values()) {
      if (o.st !== 'rest') continue;
      const rc = o.rc; const h = OB.kindOf(this.map, o.k).size[1];
      if (distRect(eye[0], eye[2], rc) > bt + 1) continue;
      const box = [rc[0], 0, rc[1], rc[2], h, rc[3]];
      let t0 = 0; let t1 = bt;
      for (let a = 0; a < 3 && t0 <= t1; a++) {
        const d = dir[a];
        if (Math.abs(d) < 1e-9) { if (eye[a] < box[a] || eye[a] > box[a + 3]) t0 = Infinity; continue; }
        let ta = (box[a] - eye[a]) / d; let tb = (box[a + 3] - eye[a]) / d;
        if (ta > tb) { const s = ta; ta = tb; tb = s; }
        t0 = Math.max(t0, ta); t1 = Math.min(t1, tb);
      }
      if (t0 <= t1 && t0 < bt) { bt = t0; best = { t: t0, o }; }
    }
    return best;
  },

  // ------------------------------------------------------------------ events
  onObjEvent(type, p) {
    if (type === 'objSeal') { this.objSeal = new Set(p.ids || []); return true; }
    if (type === 'objHit') { this.onObjHit(p); return true; }
    if (type !== 'obj') return false;
    const o = this.objs.get(p.id);
    if (!o) return true;
    const at = [o.x, 0.4, o.z];
    const A = this.audio; const mat = OB.kindOf(this.map, o.k).mat;
    switch (p.do) {
      case 'grab':
        this.objSet(o, { st: 'held', by: p.by });
        if (A && this.camDist(at) < 16) A.objGrab(at, mat, this.muffle(at));
        break;
      case 'put': case 'drop': case 'land': {
        const f = this.objFly.get(o.id);
        if (f) { this.scene.remove(f.m); this.objFly.delete(o.id); }
        this.objSet(o, { ...p, st: 'rest' });
        const here = [o.x, 0.3, o.z];
        if (A && this.camDist(here) < 22) A.objLand(here, mat, this.muffle(here), p.do === 'land' ? 1 : 0.5);
        if (p.do === 'land') this.objDust(o);
        break;
      }
      case 'toss': {
        o.n = p.n; o.by = p.by;
        const m = new this.T.Mesh(objGeometry(this.T, this.map, o.k, this.objLook(o)), this.fun ? this.objMatFun : this.objMat);
        m.castShadow = true;
        this.scene.add(m);
        const pts = p.pts || [[o.x, 0, o.z, 0]];
        this.objFly.set(o.id, { m, pts, land: p.land, spin: (Math.random() - 0.5) * 9, at: pts[pts.length - 1] });
        this.objSet(o, { st: 'fly', x: pts[pts.length - 1][0], z: pts[pts.length - 1][2] });
        if (A) A.objThrow([pts[0][0], pts[0][1], pts[0][2]]);
        break;
      }
      case 'hurt': {
        o.hp = p.hp;
        this.objPlace(o);
        if (A && this.camDist(at) < 22) A.objHurt(at, mat, this.muffle(at));
        break;
      }
      case 'gone': {
        const f = this.objFly.get(o.id);
        const where = f ? [f.m.position.x, Math.max(0.2, f.m.position.y), f.m.position.z] : [p.x ?? o.x, 0.3, p.z ?? o.z];
        if (f) { this.scene.remove(f.m); this.objFly.delete(o.id); }
        const was = o.st;
        this.objSet(o, { st: 'gone' });
        if (p.how === 'test' || p.how === 'cleared') break; // (quietly: a part's put down where it was)
        this.objBurst(o, where, p.vi != null && this.vs ? this.hOf(p.vi) : null);
        if (A && this.camDist(where) < 30) A.objBreak(where, mat, this.muffle(where));
        if (this.fun) this.funConfetti([where[0], where[1] + 0.3, where[2]], 26, 0.7);
        if (p.by === this.ctx.me && was === 'rest' && p.how === 'shot') this.message(`💥 Shot the ${OB.kindOf(this.map, o.k).name} to bits`, 1100);
        if (p.vi != null && this.role === 'verity' && this.isMine && this.isMine(this.hOf(p.vi))) this.shake = Math.max(this.shake || 0, 0.15);
        break;
      }
      default:
    }
    this.interactDirty = true;
    return true;
  },

  /** A thrown one hit him: he stumbles (if that's you, you're slowed a moment). */
  onObjHit(p) {
    const at = [p.x, 1, p.z];
    if (this.audio) this.audio.objLand(at, 'card', this.muffle(at), 1.4);
    const H = this.hOf(p.vi);
    if (this.role === 'verity' && this.isMine(H)) {
      this.flinchUntil = Math.max(this.flinchUntil || 0, p.until);
      this.shake = Math.max(this.shake || 0, 0.3);
      this.message(this.fun ? '🎈 Bonk!' : '💢 Something hit you: you stumble', 900, 'bad');
    }
    if (p.by === this.ctx.me) this.message(this.fun ? '🎯 Bonk! Right on him' : '🎯 Hit him: he stumbles', 1200, 'good');
  },

  /** How it looks now: whole or cracked, normal or Fun mode's toy colours. */
  objLook(o) {
    const cracked = o.n >= 1 || o.hp < OB.kindOf(this.map, o.k).hp * 0.5;
    return this.fun ? (cracked ? 'toyCracked' : 'toy') : (cracked ? 'cracked' : 'whole');
  },

  /** Landing: a little puff of dust. */
  objDust(o) {
    if (!this.dustMat || this.fun) return;
    for (let k = 0; k < 3; k++) {
      const puff = new this.T.Sprite(this.dustMat.clone());
      puff.position.set(o.x + (Math.random() - 0.5) * 0.5, 0.15, o.z + (Math.random() - 0.5) * 0.5);
      puff.scale.setScalar(0.35);
      this.scene.add(puff);
      this.fx.push({ m: puff, life: 0.9 + Math.random() * 0.4, t: 0, kind: 'puff' });
    }
  },

  /** Broken: it bursts into pieces of its own colours (away from whoever broke it), which fall, bounce and fade. */
  objBurst(o, at, H = null) {
    const K = OB.kindOf(this.map, o.k);
    const [w, h, d] = K.size;
    const n = clamp(Math.round((w * h * d) * 40) + 6, 7, 16);
    const from = H && H.vr ? [H.vr.x, H.vr.z] : null;
    for (let k = 0; k < n && this.objBits.length < PIECES; k++) {
      const col = K.col[k % K.col.length];
      const s = (0.06 + Math.random() * 0.1) * Math.cbrt(Math.max(0.05, w * h * d) / 0.15);
      let vx = (Math.random() - 0.5) * 3.2; let vz = (Math.random() - 0.5) * 3.2;
      if (from) { const dx = at[0] - from[0]; const dz = at[2] - from[1]; const l = Math.hypot(dx, dz) || 1; vx += (dx / l) * 2.2; vz += (dz / l) * 2.2; }
      this.objBits.push({
        p: [at[0] + (Math.random() - 0.5) * w * 0.6, Math.max(0.1, (at[1] || 0.3) + (Math.random() - 0.3) * h * 0.6), at[2] + (Math.random() - 0.5) * d * 0.6],
        v: [vx, 1.5 + Math.random() * 3, vz], r: [Math.random() * 6, Math.random() * 6, Math.random() * 6], w: [(Math.random() - 0.5) * 12, (Math.random() - 0.5) * 12, (Math.random() - 0.5) * 12],
        s: [s * (0.6 + Math.random() * 0.9), s * (0.3 + Math.random() * 0.5), s * (0.6 + Math.random() * 0.9)], col: this.fun ? col.map((x) => Math.min(1, x * 1.3 + 0.1)) : col, t: 0, life: 2.2 + Math.random() * 0.8,
      });
    }
  },

  // ------------------------------------------------------------------ hiders' controls
  /** Your object key (pick up / put down: V). */
  objGrabKey() {
    const mine = this.mine && this.mine.obj;
    if (mine) {
      if (!this.objGhostOk) { this.message(this.objGhostWhy || "You can't put it there.", 1400); if (this.audio) this.audio.dryFire(); return; }
      const [x, z, yaw] = this.objGhostAt;
      this.ctx.send('objPut', { x, z, yaw });
      return;
    }
    const t = this.objTarget;
    if (!t) { this.message('Look at something lying about to pick it up.', 1400); return; }
    if (this.mine && this.mine.part) { this.message("You're carrying a part.", 1400); return; }
    const tk = this.objs.get(t.id) && OB.kindOf(this.map, this.objs.get(t.id).k);
    if (tk && tk.fixed) { this.message(`The ${tk.name} is far too heavy to lift.`, 1400); return; }
    this.ctx.send('objGrab', { id: t.id });
  },

  /** Your throw key (T), or a click while you carry one: thrown where you're looking. */
  objToss() {
    if (!(this.mine && this.mine.obj)) return false;
    this.ctx.send('objToss', { d: lookDir(this.viewYaw, this.viewPitch) });
    return true;
  },

  /** How fast you walk carrying (the heavy ones slower). */
  objCarryMul() {
    const k = this.mine && this.mine.obj && this.mine.objK;
    if (!k) return 1;
    return OB.kindOf(this.map, k).heavy ? OB.OBJ.heavy : OB.OBJ.carry;
  },

  /** What the prompt says about objects (or '' for nothing): carrying one, or looking at one. */
  objPrompt(other) {
    if (this.role !== 'hider' || this.status !== 'alive') return '';
    const key = this.keyHint('hider', 'grab'); const toss = this.keyHint('hider', 'toss');
    const k = this.mine && this.mine.obj && this.mine.objK;
    if (k) {
      const name = OB.kindOf(this.map, k).name;
      return this.objGhostOk ? `${key}: Put the ${name} down here · ${toss} or ${this.touch ? '🎯' : 'click'}: throw it` : `${this.objGhostWhy || "Can't put it there"} · ${toss}: throw the ${name}`;
    }
    if (other || !this.objTarget) return '';
    const o = this.objs.get(this.objTarget.id);
    if (o && OB.kindOf(this.map, o.k).fixed) return ''; // (a forklift: nothing to pick up)
    return o ? `${key}: Pick up the ${OB.kindOf(this.map, o.k).name}${o.n ? ' (cracked: it breaks if it\'s thrown again)' : ''}` : '';
  },

  /** What you're looking at, in reach (for V), and where yours would go down (the ghost). Every frame, as a hider. */
  objAim() {
    this.objTarget = null;
    if (this.role !== 'hider' || this.status !== 'alive' || this.dying || !this.camera) { this.objGhostShow(false); return; }
    const cam = this.camera.position; const eye = [cam.x, cam.y, cam.z];
    const dir = lookDir(this.viewYaw, this.viewPitch);
    const carrying = this.mine && this.mine.obj && this.mine.objK;
    if (!carrying) {
      const hit = this.objRay(eye, dir, M.REACH + 1.2);
      if (hit && distRect(this.p.pos[0], this.p.pos[2], hit.o.rc) <= OB.OBJ.reach && M.raycast3(this.map, eye, dir, hit.t + 0.05, this.blockMap()) >= hit.t - 0.05) this.objTarget = { id: hit.o.id };
      this.objGhostShow(false);
      return;
    }
    // where it'd go: the floor where you're looking (a little short of a wall), between 0.9 m and the reach in front of you
    const h = Math.hypot(dir[0], dir[2]) || 1;
    let dist = dir[1] < -0.05 ? (eye[1] - 0.05) / -dir[1] * h : OB.OBJ.place;
    dist = clamp(dist, 0.9, OB.OBJ.place);
    const wall = M.raycast(this.map, eye[0], eye[2], dir[0], dir[2], dist + 0.6, this.blockMap());
    const K = OB.kindOf(this.map, carrying);
    const half = Math.max(K.size[0], K.size[2]) / 2;
    dist = Math.min(dist, wall - half - 0.05);
    const x = Math.round((eye[0] + (dir[0] / h) * dist) * 100) / 100; const z = Math.round((eye[2] + (dir[2] / h) * dist) * 100) / 100;
    const yaw = OB.snapYaw(this.p.yaw);
    const people = [[this.p.pos[0], this.p.pos[2], M.HIDER_R + 0.02]];
    for (const r of this.remotes.values()) if (r.t && (r.t.s === 'alive' || r.t.s === 'grabbed') && r.cur) people.push([r.cur[0], r.cur[2], M.HIDER_R + 0.02]);
    for (const H of this.vs || []) if (H.vr && H.v && !H.v.hid && !['gone', 'nuked', 'box'].includes(H.v.st)) people.push([H.vr.x, H.vr.z, H.v.form === 'ball' ? 0.35 : 0.5]);
    const w = {
      objs: this.objNear(x, z, 1.6).map((o) => o.rc), blocks: [...this.blocks.values()].map((b) => M.blockRect(b.c, b.r)), people,
      items: [...this.items.values()].map((it) => [it.x, it.z]), from: [this.p.pos[0], this.p.pos[2]], solid: !this.exitOpen && this.map.exit && this.map.exit.door ? [this.map.exit.door] : [],
    };
    const me = [this.p.pos[0], this.p.pos[2]];
    const problem = (px, pz) => OB.placeProblem(this.map, carrying, px, pz, yaw, w) || (M.los(this.map, me, [px, pz], null) ? null : "You can't reach round the wall.");
    let why = dist < 0.5 ? "There's no room in front of you." : problem(x, z);
    let gx = x; let gz = z;
    // (just off a wall or another object: the nearest spot it fits, within half a metre)
    if (why && dist >= 0.5) {
      for (let r = 0.1; r <= 0.5 + 1e-6 && why; r += 0.1) {
        for (let k = 0; k < 12; k++) {
          const px = Math.round((x + Math.cos((k / 12) * Math.PI * 2) * r) * 100) / 100; const pz = Math.round((z + Math.sin((k / 12) * Math.PI * 2) * r) * 100) / 100;
          if (!problem(px, pz)) { gx = px; gz = pz; why = null; break; }
        }
      }
    }
    this.objGhostAt = [gx, gz, yaw]; this.objGhostOk = !why; this.objGhostWhy = why;
    this.objGhostShow(true, carrying, gx, gz, yaw);
  },

  /** The ghost: a see-through copy of what you carry, where it would go (green: it can; red: it can't). */
  objGhostShow(on, k = null, x = 0, z = 0, yaw = 0) {
    if (!on) { if (this.objGhostM) this.objGhostM.visible = false; return; }
    const T = this.T;
    if (!this.objGhostMat) this.objGhostMat = new T.MeshBasicMaterial({ color: 0x40ff70, transparent: true, opacity: 0.3, depthWrite: false });
    if (!this.objGhostM || this.objGhostK !== k) {
      if (this.objGhostM) this.scene.remove(this.objGhostM);
      this.objGhostM = new T.Mesh(objGeometry(T, this.map, k, 'whole'), this.objGhostMat);
      this.objGhostM.renderOrder = 3;
      this.objGhostK = k;
      this.scene.add(this.objGhostM);
    }
    this.objGhostM.visible = true;
    this.objGhostM.position.set(x, 0.01, z);
    this.objGhostM.rotation.y = yaw;
    this.objGhostMat.color.setHex(this.objGhostOk ? 0x40ff70 : 0xff4030);
    this.objGhostMat.opacity = 0.24 + Math.sin(this.time * 6) * 0.06;
  },

  /** Yours, low in front of you while you carry it (your gun's put away: both hands full). */
  objHeldView() {
    const k = this.role === 'hider' && this.status === 'alive' && !this.dying && this.mine && this.mine.obj ? this.mine.objK : null;
    const id = k ? `${this.mine.obj}|${this.fun ? 1 : 0}` : null;
    if (id !== (this.objHeldId || null)) {
      if (this.objHeldM) { this.camera.remove(this.objHeldM); this.objHeldM = null; }
      this.objHeldId = id;
      if (k) {
        const o = this.objs.get(this.mine.obj);
        const m = new this.T.Mesh(objGeometry(this.T, this.map, k, o ? this.objLook(o) : 'whole'), this.fun ? this.objMatFun : this.objMat);
        const K = OB.kindOf(this.map, k);
        const s = 0.27 / Math.max(0.3, ...K.size); // (the same size in your arms whatever it is: low, both hands)
        m.scale.setScalar(s);
        const g = new this.T.Group(); g.add(m);
        m.position.set(0, -K.size[1] * s * 0.5, 0);
        this.camera.add(g);
        this.objHeldM = g;
      }
      if (this.gunView) this.gunView.root.visible = !k && this.status === 'alive' && !this.dying;
    }
    if (!this.objHeldM) return;
    const ph = this.p.phase || 0;
    this.objHeldM.position.set(0.04, -0.33 + Math.abs(Math.sin(ph * Math.PI)) * 0.012, -0.66);
    this.objHeldM.rotation.set(0.32 + Math.sin(ph * Math.PI) * 0.02, -0.25, 0.04);
    if (this.gunView) this.gunView.root.visible = false;
  },

  /** In someone else's arms (client.js updateRemotes: r, their tick t). */
  objOnRemote(r, t) {
    const k = (t.s === 'alive' && t.ob) || null;
    const id = k ? `${k}|${this.fun ? 1 : 0}` : null;
    if (id === (r.objId || null)) return;
    if (r.objMesh) { r.fig.root.remove(r.objMesh); r.objMesh = null; }
    r.objId = id;
    if (!k) return;
    const K = OB.kindOf(this.map, k);
    const s = Math.min(1, 0.7 / Math.max(...K.size));
    const m = new this.T.Mesh(objGeometry(this.T, this.map, k, this.fun ? 'toy' : 'whole'), this.fun ? this.objMatFun : this.objMat);
    m.castShadow = true;
    m.scale.setScalar(s);
    m.position.set(0, 1.05 - K.size[1] * s * 0.5, -0.42);
    r.fig.root.add(m);
    r.objMesh = m;
  },

  // ------------------------------------------------------------------ every frame
  objFrame(dt) {
    if (!this.map || !this.objRoot) return;
    const T = this.T; const X = this.tmpObj;
    // chunks that changed: their instances again
    for (const key of this.objDirty) {
      const c = this.objChunk.get(key);
      if (!c) continue;
      const n = c.ids.size;
      if (!n) { if (c.mesh) { this.objRoot.remove(c.mesh); c.mesh.dispose(); c.mesh = null; c.cap = 0; } continue; }
      if (!c.mesh || n > c.cap) {
        if (c.mesh) { this.objRoot.remove(c.mesh); c.mesh.dispose(); }
        const [k, look] = key.split('|');
        c.cap = Math.max(4, Math.ceil(n * 1.4));
        c.mesh = new T.InstancedMesh(objGeometry(T, this.map, k, look), look.startsWith('toy') ? this.objMatFun : this.objMat, c.cap);
        c.mesh.castShadow = true; c.mesh.receiveShadow = true;
        this.objRoot.add(c.mesh);
      }
      let i = 0;
      for (const id of c.ids) {
        const o = this.objs.get(id);
        X.m4.compose(X.v.set(o.x, 0, o.z), X.q.setFromAxisAngle(X.up, o.yaw), X.s.set(1, 1, 1));
        c.mesh.setMatrixAt(i++, X.m4);
      }
      c.mesh.count = n;
      c.mesh.instanceMatrix.needsUpdate = true;
      c.mesh.computeBoundingSphere();
    }
    this.objDirty.clear();
    // in the air: along the path the server worked out, tumbling
    if (this.objFly.size) {
      const now = this.ctx.serverNow();
      for (const f of this.objFly.values()) {
        const pts = f.pts; const total = pts[pts.length - 1][3];
        const t = clamp(total - (f.land - now) / 1000, 0, total);
        let k = 0;
        while (k < pts.length - 2 && pts[k + 1][3] < t) k++;
        const a = pts[k]; const b = pts[Math.min(k + 1, pts.length - 1)];
        const u = b[3] > a[3] ? clamp((t - a[3]) / (b[3] - a[3]), 0, 1) : 1;
        f.m.position.set(a[0] + (b[0] - a[0]) * u, Math.max(0, a[1] + (b[1] - a[1]) * u - 0.2), a[2] + (b[2] - a[2]) * u);
        if (t < total) { f.m.rotation.x += dt * f.spin; f.m.rotation.z += dt * f.spin * 0.6; }
      }
    }
    // pieces: falling, bouncing, fading
    const bits = this.objBits;
    if (bits.length || this.objPieces.count) {
      let n = 0;
      for (const b of bits) {
        b.t += dt;
        b.v[1] -= 9.8 * dt;
        for (let a = 0; a < 3; a++) { b.p[a] += b.v[a] * dt; b.r[a] += b.w[a] * dt; }
        const floor = b.s[1] / 2;
        if (b.p[1] < floor) { b.p[1] = floor; b.v[1] = Math.abs(b.v[1]) * 0.3; b.v[0] *= 0.55; b.v[2] *= 0.55; b.w = b.w.map((w) => w * 0.5); }
        const fade = b.t > b.life - 0.6 ? Math.max(0.01, (b.life - b.t) / 0.6) : 1;
        X.m4.compose(X.v.set(b.p[0], b.p[1], b.p[2]), X.q.setFromEuler(X.e.set(b.r[0], b.r[1], b.r[2])), X.s.set(b.s[0] * fade, b.s[1] * fade, b.s[2] * fade));
        this.objPieces.setMatrixAt(n, X.m4);
        this.objPieces.setColorAt(n, X.c.setRGB(b.col[0], b.col[1], b.col[2]));
        n++;
      }
      this.objPieces.count = n;
      this.objPieces.instanceMatrix.needsUpdate = true;
      if (this.objPieces.instanceColor) this.objPieces.instanceColor.needsUpdate = true;
      this.objBits = bits.filter((b) => b.t < b.life);
    }
    this.objHeldView();
    this.objAim();
    // (playing him, right up against a barricade: how to get through it)
    if (this.role === 'verity' && this.objSeal.size && this.p && this.time >= (this.objHintAt || 0)) {
      const f = lookDir(this.viewYaw || 0);
      const hx = this.p.pos[0] + f[0] * 1.4; const hz = this.p.pos[2] + f[2] * 1.4;
      if (this.objNear(hx, hz, 0.9).some((o) => this.objSeal.has(o.id))) {
        this.objHintAt = this.time + 8;
        this.message(this.fun ? `🪑 A wall of boxes! ${this.clickHint('verity')} to bonk through` : `🪑 A barricade: ${this.clickHint('verity', true)} to smash through`, 2200);
      }
    }
  },
};
