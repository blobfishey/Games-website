'use strict';

/**
 * Run from Verity — objects, on the server (mixed into the game: `this` is the game). The boxes, chairs, cones, crates
 * and drums lying about every floor (engine/objects.js: the kinds, where a map's own come from, the path check and the
 * SEALED rule). The server owns them: where each is, whether it's resting, held, flying or gone, how many times it's
 * been thrown, how much more it can take. Each floor's natural set comes from its seed (every browser builds the same:
 * map.objs); only changes go over the wire (the 'obj' event, and the changed ones in getState).
 *
 *   Hiders can't walk through them (the move check, the bots, his swat's push). He walks over them, except the ones
 *   sealing a passage (objSeal: worked out again whenever one moves, or a block does), which stop him like a wall
 *   until he breaks them: his click, his swat, Obesity's landing, the Lord walking into them, blasts.
 *   A hider picks one up (one at a time: hands full, slower), puts it down where they aim (placeProblem: the same rules
 *   as their browser's ghost) or throws it (an arc: it lands and stays; the second throw breaks it; it makes him
 *   stumble if it hits him). Bullets stop at them and break them (each kind has its own health). Broken ones don't
 *   come back. Someone eaten, gone or out of the round drops theirs.
 */

const round2 = (n) => Math.round(n * 100) / 100;
const finite = (...a) => a.every((x) => Number.isFinite(x));
const lookDir = (yaw) => [-Math.sin(yaw), 0, -Math.cos(yaw)];
const distRect = (x, z, rc) => Math.hypot(Math.max(rc[0] - x, 0, x - rc[2]), Math.max(rc[1] - z, 0, z - rc[3]));
const circleIn = (x, z, rad, rc) => distRect(x, z, rc) < rad;

/** What a hider can't do with their hands full (an object): the actions, and for the held ones only starting them. */
const HANDS = new Set(['place', 'reclaim', 'breaker', 'throw', 'nuke', 'vaultDoor', 'pry', 'fit', 'revive', 'reload', 'flame', 'accel']);

const ObjectsMixin = {
  /** A new floor (setupFloor): its own natural set, every one resting where the map put it. */
  objSetup() {
    const OB = this.OB;
    this.objCut = null; this.objShut = null;
    this.objs = new Map();
    for (const o of this.map.objs || []) this.objs.set(o.id, { ...o, st: 'rest', n: 0, hp: OB.kindOf(this.map, o.k).hp, by: null, moved: false, rc: OB.objRect(this.map, o) });
    this.objIdx = new Map(); // cell → Set of the ids resting there (by their middle)
    for (const o of this.objs.values()) this.objIndex(o, true);
    this.objSeal = new Set(); // the ones he can't walk over (the SEALED rule)
    this.objR = null; // the regions they were worked out from (engine/objects.js regions)
    this.objDirty = true;
    if (this.hiders) for (const h of this.hiders.values()) h.obj = null; // (a new floor: nothing carried rides up)
  },

  objCell(o) { return this.M.cellOf(o.z) * this.map.cols + this.M.cellOf(o.x); },

  objIndex(o, on) {
    const k = this.objCell(o);
    if (on) { if (!this.objIdx.has(k)) this.objIdx.set(k, new Set()); this.objIdx.get(k).add(o.id); } else if (this.objIdx.has(k)) this.objIdx.get(k).delete(o.id);
  },

  /** The resting objects near (x, z): within rad of their footprints. */
  objNear(x, z, rad = 1.2) {
    const M = this.M; const map = this.map; const out = [];
    const n = Math.ceil((rad + 0.6) / M.CELL);
    const c0 = M.cellOf(x); const r0 = M.cellOf(z);
    for (let r = r0 - n; r <= r0 + n; r++) {
      for (let c = c0 - n; c <= c0 + n; c++) {
        if (!M.inside(map, c, r)) continue;
        const s = this.objIdx.get(r * map.cols + c);
        if (s) for (const id of s) { const o = this.objs.get(id); if (o && distRect(x, z, o.rc) < rad) out.push(o); }
      }
    }
    return out;
  },

  /** Every resting one. */
  objResting() { return [...this.objs.values()].filter((o) => o.st === 'rest'); },

  /**
   * Solid to a hider at (x, z), moving up to `reach` m: what solid() has, and the objects round them (not one they're
   * already well inside: they can walk out of that; one they're only touching stays solid, so nobody slips into one).
   */
  hiderSolid(x, z, reach = 1.4) {
    const out = this.solid();
    for (const o of this.objNear(x, z, reach)) if (!circleIn(x, z, this.M.HIDER_R - 0.1, o.rc)) out.push(o.rc);
    return out;
  },

  /** Solid to him at (x, z): solid(), and the objects sealing a passage (not one he's already in). */
  vSolid(x, z, rad = this.M.VERITY_R) {
    const out = this.solid();
    if (this.objSeal.size) for (const o of this.objNear(x, z, 2)) if (this.objSeal.has(o.id) && !circleIn(x, z, rad - 0.02, o.rc)) out.push(o.rc);
    return out;
  },

  /** Would a step from (fx, fz) to (x, z) walk a hider into an object? (rad: as lenient as the walls' check) */
  objStops(fx, fz, x, z, rad = 0.1) {
    for (const o of this.objNear(x, z, rad + 0.05)) if (circleIn(x, z, rad, o.rc) && !circleIn(fx, fz, rad, o.rc)) return true;
    return false;
  },

  /** …and him (only the sealing ones). */
  objStopsHim(fx, fz, x, z, rad = 0.2) {
    if (!this.objSeal.size) return false;
    for (const o of this.objNear(x, z, rad + 0.05)) if (this.objSeal.has(o.id) && circleIn(x, z, rad, o.rc) && !circleIn(fx, fz, rad, o.rc)) return true;
    return false;
  },

  /** The SEALED rule, worked out again (once a tick at most, when something moved): who's sealing now. */
  objUpdate(now) {
    // (anyone eaten, gone or out of it with one in their hands drops it)
    for (const h of this.hiders.values()) if (h.obj && (h.status !== 'alive' || (!h.connected && !h.bot))) this.objDrop(h);
    // (thrown ones landing, and hitting him on the way)
    for (const o of this.objs.values()) {
      if (o.st !== 'fly') continue;
      if (o.hit && now >= o.hit.at) { this.objHitHim(o, now); o.hit = null; }
      if (now >= o.land) this.objLand(o, now);
    }
    if (this.objWalls !== this.map.rects) { this.objWalls = this.map.rects; this.objDirty = true; } // (walls came down, or a door opened: the grid's new)
    if (!this.objDirty) return;
    this.objDirty = false;
    const extra = [...this.blockRects.values()];
    if (!this.exitOpen && this.map.exit && this.map.exit.door) extra.push(this.map.exit.door);
    const { ids, R, cut, shut } = this.OB.sealing(this.map, this.objResting(), extra);
    this.objR = R; this.objCut = cut; this.objShut = shut; // (for the hider bots' paths: cells closed across, sides closed)
    const same = ids.size === this.objSeal.size && [...ids].every((id) => this.objSeal.has(id));
    if (!same) {
      this.objSeal = ids;
      this.emit('objSeal', { ids: [...ids] });
      this.repathBots();
    }
  },

  /** The changed ones, for getState (the rest are where the seed put them). */
  objState() {
    const out = [];
    for (const o of this.objs.values()) if (o.st !== 'rest' || o.moved || o.n || o.hp < this.OB.kindOf(this.map, o.k).hp) out.push(this.objSnap(o));
    return out;
  },

  objSnap(o) {
    return { id: o.id, st: o.st, x: o.x, z: o.z, yaw: o.yaw, n: o.n, hp: Math.max(0, Math.round(o.hp)), ...(o.by ? { by: o.by } : {}), ...(o.st === 'fly' ? { land: o.land } : {}) };
  },

  /** What's about where something's going down (placeProblem's w): other objects, blocks, people, things on the floor. */
  objWorld(o, x, z, from = null) {
    const people = [];
    for (const h of this.hiders.values()) if (h.status === 'alive' || h.status === 'grabbed') people.push([h.p[0], h.p[2], this.M.HIDER_R + 0.02]);
    for (const v of this.vs) if (this.verityPresent(v)) people.push([v.x, v.z, v.form === 'ball' ? 0.35 : 0.5]);
    const items = [];
    for (const it of this.items.values()) items.push([it.x, it.z]);
    const solid = [];
    if (!this.exitOpen && this.map.exit && this.map.exit.door) solid.push(this.map.exit.door);
    return { objs: this.objNear(x, z, 1.6).filter((p) => p !== o).map((p) => p.rc), blocks: [...this.blockRects.values()], people, items, solid, ...(from ? { from } : {}) };
  },

  /** Somewhere it can come to rest, as near (x, z) as there is (within maxR), or null. */
  objRestSpot(o, x, z, maxR = 1.6) {
    const OB = this.OB; const map = this.map;
    const w = this.objWorld(o, x, z);
    const yaw = o.yaw;
    for (let r = 0; r <= maxR + 1e-6; r += 0.1) {
      const n = r === 0 ? 1 : Math.max(8, Math.ceil((Math.PI * 2 * r) / 0.12));
      for (let k = 0; k < n; k++) {
        const a = (k / n) * Math.PI * 2;
        const px = round2(x + Math.cos(a) * r); const pz = round2(z + Math.sin(a) * r);
        if (!OB.placeProblem(map, o.k, px, pz, yaw, w)) return [px, pz];
      }
    }
    return null;
  },

  /** It's resting at (x, z). */
  objRest(o, x, z, yaw = o.yaw) {
    o.st = 'rest'; o.x = round2(x); o.z = round2(z); o.yaw = yaw; o.moved = true; o.land = 0;
    o.rc = this.OB.objRect(this.map, o);
    this.objIndex(o, true);
    this.objDirty = true;
    this.dirty = true;
  },

  /** Broken: pieces, a sound, gone (and it doesn't come back). by: a hider's id; v: him. */
  objBreak(o, how, by = null, v = null) {
    if (!o || o.st === 'gone') return;
    const was = o.st;
    if (was === 'rest') this.objIndex(o, false);
    if (was === 'held') { const h = this.hiders.get(o.by); if (h && h.obj === o.id) h.obj = null; }
    const sealed = this.objSeal.has(o.id);
    o.st = 'gone'; o.hp = 0;
    this.emit('obj', { do: 'gone', id: o.id, how, x: o.x, z: o.z, k: o.k, ...(by ? { by } : {}), ...(v ? { vi: v.i } : {}) });
    if (by && (how === 'shot' || how === 'smashed')) { const h = this.hiders.get(by); if (h && h.stats) h.stats.objBroke = (h.stats.objBroke || 0) + 1; } // (missions: shot, or thrown hard; not blasts)
    if (v) {
      this.vCount(v, 'objs');
      // (a barricade he had to break through: whoever built it counts it once: missions)
      if (sealed && o.by) { const h = this.hiders.get(o.by); if (h && h.stats) h.stats.barricade = (h.stats.barricade || 0) + 1; }
    }
    if (was === 'rest') this.objDirty = true;
    for (const hb of this.hiderBots.values()) if (Math.hypot(hb.h.p[0] - o.x, hb.h.p[2] - o.z) < 14 && v) hb.heard('break', [o.x, 0, o.z]);
    this.dirty = true;
  },

  /** Everything resting within rad of (x, z) breaks (a blast, his landing, walls coming down). */
  objBlast(x, z, rad, how, by = null, v = null) {
    for (const o of this.objNear(x, z, rad)) this.objBreak(o, how, by, v);
  },

  // ------------------------------------------------------------------ hiders
  /** A hider's object actions: grab (pick up), put (down where they aim), toss (throw). */
  objAction(h, type, p, now) {
    if (h.status !== 'alive') return;
    if (type === 'objGrab') this.objPick(h, String(p.id || ''), now);
    else if (type === 'objPut') this.objPut(h, p, now);
    else if (type === 'objToss') this.objThrow(h, p.d, now);
  },

  /** Hands full (an object): this action can't happen (an emit says why). */
  objHandsFull(h, type, p) {
    if (!h.obj || !HANDS.has(type)) return false;
    if (['breaker', 'nuke', 'vaultDoor', 'pry', 'fit', 'revive', 'flame', 'accel'].includes(type) && !(p.on || p.task)) return false; // (letting go is fine)
    if (!h.bot) this.emit('nope', { text: 'Your hands are full. Put it down first ({h:grab}).' }, h.id);
    return true;
  },

  objPick(h, id, now) {
    const o = this.objs.get(id);
    const nope = (text) => { if (!h.bot) this.emit('nope', { text }, h.id); return false; };
    if (!o || o.st !== 'rest') return false;
    if (this.OB.kindOf(this.map, o.k).fixed) return nope(`The ${this.OB.kindOf(this.map, o.k).name} is far too heavy to lift.`); // (a forklift: it stays where it's parked)
    if (h.obj) return nope('One at a time.');
    if (h.part) return nope("You're carrying a part.");
    if (this.handsFull(h) || h.knock || now < (h.dazedUntil || 0)) return false;
    if (distRect(h.p[0], h.p[2], o.rc) > this.OB.OBJ.reach) return nope('Too far away.');
    if (!this.M.los(this.map, [h.p[0], h.p[2]], [o.x, o.z], this.blockRects)) return false;
    this.objIndex(o, false);
    o.st = 'held'; o.by = h.id; h.obj = o.id;
    this.stopHold(h); this.stopRevive(h);
    this.emit('obj', { do: 'grab', id: o.id, by: h.id });
    if (!h.bot) this.emit('mine', this.mine(h), h.id);
    this.objDirty = true; this.dirty = true;
    return true;
  },

  objPut(h, p, now) {
    const o = h.obj && this.objs.get(h.obj);
    if (!o || o.st !== 'held' || !finite(Number(p.x), Number(p.z))) return false;
    const x = round2(Number(p.x)); const z = round2(Number(p.z));
    const yaw = this.OB.snapYaw(Number.isFinite(Number(p.yaw)) ? Number(p.yaw) : o.yaw);
    const why = this.OB.placeProblem(this.map, o.k, x, z, yaw, this.objWorld(o, x, z, [h.p[0], h.p[2]]));
    if (why) { if (!h.bot) this.emit('nope', { text: why }, h.id); return false; }
    h.obj = null; o.by = h.id;
    this.objRest(o, x, z, yaw);
    this.emit('obj', { do: 'put', ...this.objSnap(o) });
    if (!h.bot) this.emit('mine', this.mine(h), h.id);
    void now;
    return true;
  },

  /** Put down where they stand (eaten, gone, out of it): the nearest spot it fits, or it breaks. */
  objDrop(h) {
    const o = h.obj && this.objs.get(h.obj);
    h.obj = null;
    if (!o || o.st !== 'held') return;
    const at = this.objRestSpot(o, h.p[0], h.p[2], 2);
    if (!at) { this.objBreak(o, 'dropped'); return; }
    this.objRest(o, at[0], at[1]);
    this.emit('obj', { do: 'drop', ...this.objSnap(o) });
  },

  /**
   * Where a thrown one goes (from eye along dir): like TNT (it flies, bounces off walls, blocks, other objects and the
   * ceiling, and lands), and if it passes close enough to any of him it hits him (and drops there). Returns { x, z,
   * ms, pts, hit: { vi, t } | null }.
   */
  objFlight(o, eye, dir) {
    const M = this.M; const map = this.map; const T = this.OB.OBJ.throw;
    const ceil = M.ceilOf(map);
    const solid = this.solid().concat(this.objResting().filter((x) => x !== o).map((x) => x.rc));
    const him = this.vs.filter((v) => this.verityPresent(v) && v.state !== 'box');
    const p = eye.slice();
    const vel = [dir[0] * T.speed, dir[1] * T.speed + T.up, dir[2] * T.speed];
    const pts = [[...p.map(round2), 0]];
    const dt = 0.02;
    let t = 0; let hit = null;
    const blockedAt = (x, z) => M.blocked(map, x, z, 0.15, solid) || x < 0.2 || z < 0.2 || x > map.W - 0.2 || z > map.D - 0.2;
    for (let k = 0; k < 400; k++) {
      t += dt;
      vel[1] -= 9.8 * dt;
      let nx = p[0] + vel[0] * dt; let ny = p[1] + vel[1] * dt; let nz = p[2] + vel[2] * dt;
      if (blockedAt(nx, nz)) {
        if (blockedAt(nx, p[2])) { vel[0] = -vel[0] * 0.15; nx = p[0]; }
        if (blockedAt(nx, nz)) { vel[2] = -vel[2] * 0.15; nz = p[2]; }
        vel[1] = Math.min(vel[1], 0);
      }
      if (ny > ceil - 0.2) { ny = ceil - 0.2; vel[1] = -Math.abs(vel[1]) * 0.3; }
      if (ny < 0.15) { ny = 0.15; vel[1] = Math.abs(vel[1]) > 1.6 ? Math.abs(vel[1]) * 0.25 : 0; vel[0] *= 0.45; vel[2] *= 0.45; }
      p[0] = nx; p[1] = ny; p[2] = nz;
      // (into him: it drops at his feet)
      if (!hit && t > 0.06 && ny < 2.3) {
        for (const v of him) {
          const f = lookDir(v.yaw);
          const ax = v.x - f[0] * 0.9; const az = v.z - f[2] * 0.9; const bx = v.x + f[0] * 1.6; const bz = v.z + f[2] * 1.6;
          const dx = bx - ax; const dz = bz - az; const u = Math.max(0, Math.min(1, ((nx - ax) * dx + (nz - az) * dz) / (dx * dx + dz * dz)));
          if (Math.hypot(nx - (ax + dx * u), nz - (az + dz * u)) < this.OB.OBJ.hit + (v.form === 'ball' ? -0.2 : 0)) { hit = { vi: v.i, t }; vel[0] *= 0.05; vel[2] *= 0.05; vel[1] = Math.min(vel[1], 0); break; }
        }
      }
      if (k % 4 === 3) pts.push([...p.map(round2), round2(t)]);
      if (ny <= 0.151 && vel[1] === 0 && Math.hypot(vel[0], vel[2]) < 0.3) break;
    }
    pts.push([round2(p[0]), 0, round2(p[2]), round2(t)]);
    return { x: round2(p[0]), z: round2(p[2]), ms: t * 1000, pts, hit };
  },

  objThrow(h, d, now) {
    const o = h.obj && this.objs.get(h.obj);
    if (!o || o.st !== 'held' || !Array.isArray(d) || !finite(d[0], d[1], d[2])) return false;
    if (now < (h.dazedUntil || 0) || h.knock || now - (h.objTossAt || 0) < 300) return false;
    const len = Math.hypot(d[0], d[1], d[2]);
    if (!(len > 0.5)) return false;
    const dir = [d[0] / len, d[1] / len, d[2] / len];
    const eye = [h.p[0] + dir[0] * 0.35, (h.f & 2 ? this.M.CROUCH_EYE : this.M.EYE) - 0.35, h.p[2] + dir[2] * 0.35];
    const fl = this.objFlight(o, eye, dir);
    h.obj = null; h.objTossAt = now;
    o.st = 'fly'; o.by = h.id; o.n++; o.moved = true;
    o.x = fl.x; o.z = fl.z; o.yaw = this.OB.snapYaw(Math.random() * Math.PI * 2, (Math.random() - 0.5) * 0.4);
    o.land = now + Math.round(fl.ms);
    o.hit = fl.hit ? { vi: fl.hit.vi, at: now + Math.round(fl.hit.t * 1000) } : null;
    this.endInvis(h, 'threw');
    this.emit('obj', { do: 'toss', id: o.id, by: h.id, n: o.n, pts: fl.pts, land: o.land, k: o.k });
    if (!h.bot) this.emit('mine', this.mine(h), h.id);
    this.dirty = true;
    return true;
  },

  /** A thrown one's come down: it rests (nearby, where it fits), or breaks (its second throw, or nowhere to go). */
  objLand(o, now) {
    if (o.n >= 2) { this.objBreak(o, 'smashed', o.by); return; }
    const at = this.objRestSpot(o, o.x, o.z, 1.6);
    if (!at) { this.objBreak(o, 'smashed', o.by); return; }
    this.objRest(o, at[0], at[1]);
    this.emit('obj', { do: 'land', ...this.objSnap(o) });
    void now;
  },

  /** A thrown one hit him: he stumbles (half speed, a moment), and nothing more. */
  objHitHim(o, now) {
    const v = this.vs[o.hit.vi];
    if (!v || !this.verityPresent(v)) return;
    const S = this.OB.OBJ.stumble;
    v.flinchUntil = Math.max(v.flinchUntil || 0, now + S.ms);
    const h = this.hiders.get(o.by);
    if (h && h.stats) h.stats.objHits = (h.stats.objHits || 0) + 1;
    this.emit('objHit', { id: o.id, vi: v.i, by: o.by, until: now + S.ms, slow: S.slow, x: round2(v.x), z: round2(v.z) });
    // (it drops at his feet, or breaks there if it's had its two throws)
    o.x = round2(v.x); o.z = round2(v.z);
    if (o.n >= 2) { o.land = now; this.objBreak(o, 'smashed', o.by); }
    else o.land = Math.min(o.land, now + 250);
  },

  /** A bullet found it. */
  objShot(id, dmg, h, quiet = false) {
    const o = this.objs.get(id);
    if (!o || o.st !== 'rest') return;
    const was = o.hp;
    o.hp -= dmg;
    if (o.hp <= 0) this.objBreak(o, 'shot', h ? h.id : null);
    else if (!quiet || (was > this.OB.kindOf(this.map, o.k).hp / 2) !== (o.hp > this.OB.kindOf(this.map, o.k).hp / 2) || (o.qn = (o.qn || 0) + 1) % 5 === 0) this.emit('obj', { do: 'hurt', id: o.id, hp: Math.round(o.hp) }); // (quiet: a flamethrower's ticks: told when it cracks, and every fifth)
  },

  /**
   * The nearest object a 3D ray hits before maxT (a bullet), as { t, id } or null. A box from the floor up to its
   * height round its footprint.
   */
  objRay(eye, dir, maxT) {
    let best = null; let bt = maxT;
    const ex = eye[0] + dir[0] * maxT; const ez = eye[2] + dir[2] * maxT;
    const lo = [Math.min(eye[0], ex) - 1, Math.min(eye[2], ez) - 1]; const hi = [Math.max(eye[0], ex) + 1, Math.max(eye[2], ez) + 1];
    for (const o of this.objs.values()) {
      if (o.st !== 'rest') continue;
      const rc = o.rc;
      if (rc[2] < lo[0] || rc[0] > hi[0] || rc[3] < lo[1] || rc[1] > hi[1]) continue;
      const box = [rc[0], 0, rc[1], rc[2], this.OB.kindOf(this.map, o.k).size[1], rc[3]];
      let t0 = 0; let t1 = bt;
      for (let a = 0; a < 3 && t0 <= t1; a++) {
        const d = dir[a]; const lo2 = box[a]; const hi2 = box[a + 3];
        if (Math.abs(d) < 1e-9) { if (eye[a] < lo2 || eye[a] > hi2) t0 = Infinity; continue; }
        let ta = (lo2 - eye[a]) / d; let tb = (hi2 - eye[a]) / d;
        if (ta > tb) { const s = ta; ta = tb; tb = s; }
        t0 = Math.max(t0, ta); t1 = Math.min(t1, tb);
      }
      if (t0 <= t1 && t0 < bt) { bt = t0; best = { t: t0, id: o.id }; }
    }
    return best;
  },

  // -------------------------------------------------------------------- him
  /** His click with nobody to take: everything right in front of him breaks (up to three). */
  vSmash(v, now) {
    const f = lookDir(v.yaw);
    const hx = v.x + f[0] * 1.6; const hz = v.z + f[2] * 1.6;
    const hits = this.objNear(hx, hz, this.OB.OBJ.attack)
      .filter((o) => (o.x - v.x) * f[0] + (o.z - v.z) * f[2] > -0.3)
      .sort((a, b) => distRect(hx, hz, a.rc) - distRect(hx, hz, b.rc)).slice(0, 3);
    for (const o of hits) this.objBreak(o, 'smashed', null, v);
    void now;
    return hits.length;
  },

  /** A bot of his smashing the one in its way. */
  vSmashObj(v, id, now) {
    const o = this.objs.get(id);
    if (!o || o.st !== 'rest' || v.state !== 'hunt' || now - (v.attackAt || 0) < 350) return false;
    v.attackAt = now;
    this.emit('swipe', { x: round2(v.x), z: round2(v.z), yaw: round2(v.yaw), vi: v.i });
    this.objBreak(o, 'smashed', null, v);
    return true;
  },

  // -------------------------------------------------------------------- bots
  /** A hider bot's path: can't go this way out of a cell (objects close the side, or the cell or the next one across). */
  objClosedEdge(cell, dir, goal = -1, start = -1) {
    if (!this.objCut) return false;
    const M = this.M; const cols = this.map.cols;
    const c = cell % cols; const r = (cell - c) / cols;
    const next = (r + M.DIRS[dir][1]) * cols + c + M.DIRS[dir][0];
    return this.objShut.has(`${cell}:${dir}`) || (this.objCut.has(next) && next !== goal) || (this.objCut.has(cell) && cell !== goal && cell !== start);
  },

  /** A hider bot's findPath options, with the objects in: edges they close, rects to straighten round, waypoints off them. */
  hiderPath(o) {
    if (!this.objs || !this.objIdx.size) return o;
    const R = this.M.HIDER_R + 0.08;
    return { ...o, closed: (cell, d, goal, start) => this.objClosedEdge(cell, d, goal, start), extra: this.objResting().map((x) => x.rc), at: (x, z) => (this.objNear(x, z, R).length ? this.objFreeSpot(x, z) : null) };
  },

  /** A hider bot with nothing to shoot: picks up something light within reach and throws it at him (at: where). */
  botToss(h, at, now) {
    if (h.obj || h.part || h.status !== 'alive') return false;
    const o = this.objNear(h.p[0], h.p[2], this.OB.OBJ.reach - 0.4).find((x) => !this.OB.kindOf(this.map, x.k).heavy);
    if (!o || !this.objPick(h, o.id, now)) return false;
    const eye = this.M.EYE - 0.35; const dist = Math.hypot(at[0] - h.p[0], at[2] - h.p[2]);
    return this.objThrow(h, [at[0] - h.p[0], (at[1] - eye) + dist * 0.12, at[2] - h.p[2]], now); // (lobbed a little high: it drops)
  },

  /**
   * A hider bot whose way to its next waypoint (tx, tz) runs into an object: a step round it, found on the path grid
   * (the free points with every object and block in: OB.regions), the furthest point along that way it can walk to in a
   * straight line. Returns [x, z], or null (no way round near here).
   */
  objDetour(x, z, tx, tz) {
    const R = this.objR; const M = this.M;
    if (!R) return null;
    const S = this.OB.OBJ.step; const { gw, gh, free } = R;
    const a = this.OB.freeNear(R, x, z, 0.8); const b = this.OB.freeNear(R, tx, tz, 1.2);
    if (!a || !b) return null;
    const ai = Math.floor(a[0] / S); const aj = Math.floor(a[1] / S); const bi = Math.floor(b[0] / S); const bj = Math.floor(b[1] / S);
    const pad = 10; const i0 = Math.max(0, Math.min(ai, bi) - pad); const i1 = Math.min(gw - 1, Math.max(ai, bi) + pad); const j0 = Math.max(0, Math.min(aj, bj) - pad); const j1 = Math.min(gh - 1, Math.max(aj, bj) + pad);
    const w = i1 - i0 + 1; const n = w * (j1 - j0 + 1);
    if (n > 4000) return null; // (too far: the cell path's job)
    const prev = new Int32Array(n).fill(-1); const q = new Int32Array(n);
    const start = (aj - j0) * w + ai - i0; const goal = (bj - j0) * w + bi - i0;
    prev[start] = start; let head = 0; let tail = 0; q[tail++] = start;
    while (head < tail && prev[goal] < 0) {
      const k = q[head++]; const li = k % w; const lj = (k - li) / w;
      for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const ni = li + di; const nj = lj + dj;
        if (ni < 0 || nj < 0 || ni >= w || nj > j1 - j0) continue;
        const u = nj * w + ni;
        if (prev[u] >= 0 || !free[(nj + j0) * gw + ni + i0]) continue;
        prev[u] = k; q[tail++] = u;
      }
    }
    if (prev[goal] < 0) return null;
    const pts = [];
    for (let k = goal; k !== start; k = prev[k]) pts.push(k);
    pts.reverse();
    const rects = this.objNear(x, z, 3.5).map((o) => o.rc);
    let best = null;
    for (const k of pts) {
      const px = ((k % w) + i0 + 0.5) * S; const pz = (Math.floor(k / w) + j0 + 0.5) * S;
      if (M.walkable(this.map, { x, z }, { x: px, z: pz }, M.HIDER_R, null, rects)) best = [px, pz]; else if (best) break;
    }
    return best && Math.hypot(best[0] - x, best[1] - z) > 0.2 ? best : null;
  },

  /** Somewhere a hider can stand near (x, z) (a waypoint that's ended up under an object), or null. */
  objFreeSpot(x, z) {
    if (!this.objR) return null;
    return this.OB.freeNear(this.objR, x, z, 1.25);
  },
};

module.exports = { ObjectsMixin, OBJ_HANDS: HANDS };
