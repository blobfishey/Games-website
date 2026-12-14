'use strict';

/**
 * Run from Verity — the rocket launcher and the quick melee, on the server (mixed into the game: `this` is the game).
 *
 *   The rocket launcher (engine/guns.js GUNS.rpg): a pull of the trigger is a second long; the rocket leaves the tube
 *   halfway through it (the browser holds the shot till then: hider.js), and the kick shoves you back (a short knock,
 *   like his swat's but with no stun). The rocket flies (rocket.speed m/s), stepped every tick along its line
 *   (shotHits: anything of him, an object, a parcel, a ghost, a decoy, his copy; else the wall at the end), and goes
 *   off where it lands: right in his head, 80% of his health (headFrac); anywhere else on him or near him, a blast that takes most of his
 *   health and tears out the arms and legs close to it (so he crawls slowly till they grow back). It knocks anyone of
 *   you close to it silly (you too, fired point-blank), and breaks blocks, objects, parcels and his ghosts, and the walls
 *   right by it (rocket.wallRadius: a small bite, TNT's is bigger).
 *   Ammo like the sniper's: one in the tube, hardly any spare, an ammo box gives one.
 *
 *   The melee (G.MELEE, the melee key): a punch or a shoulder at whatever of him is right in front of you, an eighth
 *   of his health, and a shove. Anyone alive can, even with their hands full (it's a shoulder then).
 */

const round2 = (n) => Math.round(n * 100) / 100;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const finite = (...v) => v.every((n) => typeof n === 'number' && Number.isFinite(n));
const lookDir = (yaw, pitch = 0) => [-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)];
/** How far point p is from the segment a→b (3D). */
function segDist3(p, a, b) {
  const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]; const l2 = d[0] * d[0] + d[1] * d[1] + d[2] * d[2];
  const t = l2 > 0 ? clamp(((p[0] - a[0]) * d[0] + (p[1] - a[1]) * d[1] + (p[2] - a[2]) * d[2]) / l2, 0, 1) : 0;
  return Math.hypot(p[0] - (a[0] + d[0] * t), p[1] - (a[1] + d[1] * t), p[2] - (a[2] + d[2] * t));
}
/** The closest point of the flat segment a→b to (x, z), and how far. */
function segNear(x, z, a, b) {
  const dx = b[0] - a[0]; const dz = b[2] - a[2]; const l2 = dx * dx + dz * dz;
  const t = l2 > 0 ? clamp(((x - a[0]) * dx + (z - a[2]) * dz) / l2, 0, 1) : 0;
  const px = a[0] + dx * t; const pz = a[2] + dz * t;
  return { d: Math.hypot(x - px, z - pz), x: px, z: pz };
}
// (the states he can be hurt in, as for TNT)
const HURTABLE = ['hunt', 'grab', 'eat', 'break', 'noclip', 'shift', 'jump', 'box'];

const RpgMixin = {
  /** The rocket leaves the tube (shoot: the round's already spent): it flies, and you're shoved back. */
  fireRocket(h, g, dir, eye, now) {
    const M = this.M;
    const R = g.rocket;
    const far = M.raycast3(this.map, eye, dir, 90, this.blockRects);
    const r = { id: `r${++this.seq}`, by: h.id, p: eye.slice(), dir, t: 0, far, at: now };
    this.rockets.set(r.id, r);
    this.emit('rocket', { id: r.id, by: h.id, from: eye.map(round2), dir: dir.map((x) => Math.round(x * 1000) / 1000), speed: R.speed, far: round2(far), ...(this.skinned(h, 'rpg') ? { sk: 1 } : {}) });
    // the kick: back along the way you fired (flat), along the walls and objects, like a swat (but no stun)
    const fl = Math.hypot(dir[0], dir[2]) || 1;
    const [x, z] = M.slide(this.map, h.p[0], h.p[2], (-dir[0] / fl) * R.push, (-dir[2] / fl) * R.push, M.HIDER_R, this.hiderSolid(h.p[0], h.p[2], R.push + 1));
    if (Math.hypot(x - h.p[0], z - h.p[2]) > 0.05) {
      h.knock = { from: [h.p[0], h.p[2]], to: [round2(x), round2(z)], at: now, ms: R.pushMs };
      h.tpSeq++; // (where their browser had them doesn't count now)
      this.emit('recoil', { from: h.knock.from, to: h.knock.to, ms: R.pushMs, s: h.tpSeq }, h.id);
      const hb = this.hiderBots.get(h.id);
      if (hb) hb.path = null;
    }
    this.stepRocket(r, now, 0.05); // (point-blank: it lands this tick)
  },

  /** Every tick: each rocket in the air goes on along its line, and goes off at the first thing it meets. */
  updateRockets(now) {
    for (const r of [...this.rockets.values()]) {
      const dt = Math.max(0, (now - r.at) / 1000);
      r.at = now;
      this.stepRocket(r, now, dt);
    }
  },

  stepRocket(r, now, dt) {
    if (!this.rockets.has(r.id)) return;
    const g = this.G.GUNS.rpg;
    const step = Math.min(g.rocket.speed * dt, r.far - r.t);
    const hit = this.shotHits(r.p, r.dir, Math.max(0.01, step));
    let at = null; let direct = null;
    if (hit.parts.length) { const pt = hit.parts[0]; direct = pt; at = r.p.map((c, i) => c + r.dir[i] * pt.t); } else if (hit.kind && hit.t < step) at = r.p.map((c, i) => c + r.dir[i] * hit.t);
    else if (r.t + step >= r.far - 0.001) at = r.p.map((c, i) => c + r.dir[i] * Math.max(0, step - 0.15)); // (the wall: just in front of it)
    if (!at) { r.p = r.p.map((c, i) => c + r.dir[i] * step); r.t += step; return; }
    this.rockets.delete(r.id);
    this.rocketBoom(r, at, direct, hit, now);
  },

  /**
   * It goes off at `at`. direct: the bit of him it flew into ({ vi, part, li }), if it did: his head, and he's down;
   * anything else, the blast at its fullest there.
   */
  rocketBoom(r, at, direct, hit, now) {
    const M = this.M; const G = this.G;
    const R = G.GUNS.rpg.rocket;
    const by = this.hiders.has(r.by) ? r.by : null;
    // the walls right by it (a small bite: R.wallRadius; never the outside wall, or one with a breaker on it)
    const walls = M.wallsNear(this.map, at[0], at[2], R.wallRadius, M.keepWalls(this.map));
    const broke = walls.h.length + walls.v.length + walls.p.length;
    if (broke) {
      M.breakWalls(this.map, walls);
      this.broken.h.push(...walls.h); this.broken.v.push(...walls.v); this.broken.p.push(...walls.p);
    }
    const sees = (x, z, d) => d < 1.5 || M.los(this.map, [at[0], at[2]], [x, z], this.blockRects);
    let total = 0; let head = false;
    for (const v of this.vs) {
      if (!HURTABLE.includes(v.state)) continue;
      const mine = direct && direct.vi === v.i;
      if (mine && direct.part === 'head') {
        // right in the face: headFrac of his health (80%; the Lord: half of it doesn't count, as ever)
        const hp = Math.round(this.fracHp(v) * (G.GUNS.rpg.headFrac || 1)); // (fracHp: Colossus, the health before ×3: ./events.js)
        head = true; total += Math.min(hp, v.hp);
        this.hurt(v, by, now, { head: hp, body: 0, limbs: [0, 0, 0, 0], hp }, 'rpg');
        continue;
      }
      const parts = v.state === 'box' ? [[[v.x, 0.4, v.z], [v.x, 0.4, v.z], 0.4, 'body']] : this.parts(v);
      let close = Infinity;
      const limbs = [0, 0, 0, 0];
      const k0 = this.vtype(v).blast || 1; // (Lovity takes less of a blast)
      for (const [a, b, rad, k, li] of parts) {
        const d = mine && k === direct.part && (k !== 'limb' || li === direct.li) ? 0 : Math.max(0, segDist3(at, a, b) - rad);
        close = Math.min(close, d);
        if (k === 'limb' && d < R.radius) limbs[li] = Math.max(limbs[li], R.limb * (1 - d / R.radius) * k0);
      }
      if (close >= R.radius || !sees(v.x, v.z, close)) continue;
      const hp = this.fracHp(v) * R.hp * Math.pow(1 - close / R.radius, 0.7) * k0;
      total += Math.round(Math.min(hp, v.hp));
      this.hurt(v, by, now, { head: 0, body: hp, limbs, hp }, 'rpg');
    }
    // you: knocked silly close to it (no health to lose), and scared
    for (const o of this.aliveHiders()) {
      const d = Math.hypot(o.p[0] - at[0], o.p[2] - at[2]);
      if (d < R.daze && sees(o.p[0], o.p[2], d)) {
        const k = 1 - d / R.daze;
        o.dazedUntil = Math.max(o.dazedUntil, now + Math.round(2200 * (0.4 + 0.6 * k)));
        this.stopHold(o); this.stopRevive(o);
        this.addFear(o, 15 + 25 * k, now);
        this.emit('dazed', { until: o.dazedUntil, k: round2(k) }, o.id);
      } else if (d < 14) this.addFear(o, 10 * (1 - d / 14), now);
    }
    // blocks, objects, his ghosts, the Lord's copies, his parcels, his copy (not the walls)
    for (const [id, b] of [...this.blocks]) if (Math.hypot(M.center(b.c) - at[0], M.center(b.r) - at[2]) < 2) this.removeBlock(id, 'blasted', r.by);
    this.objBlast(at[0], at[2], 2.2, 'blasted');
    for (const gh of [...this.ghosts.values()]) if (Math.hypot(gh.x - at[0], gh.z - at[2]) < R.radius) this.removeGhost(gh.id, r.by);
    for (const dc of [...this.decoys.values()]) if (Math.hypot(dc.x - at[0], dc.z - at[2]) < R.radius) this.removeDecoy(dc.id, r.by);
    this.parcelsHit(at[0], at[2], 2, 'blasted', r.by, now);
    if (this.fake && this.fake.st === 'hunt' && Math.hypot(this.fake.x - at[0], this.fake.z - at[2]) < R.radius) {
      this.emit('fakeGone', { why: 'shot', by: r.by, x: this.fake.x, z: this.fake.z });
      this.fakeGone(now);
    }
    this.emit('rocketBoom', { id: r.id, by: r.by, x: round2(at[0]), y: round2(at[1]), z: round2(at[2]), verity: total, head, on: hit.kind || null, walls });
    this.alert('tnt', at[0], at[2], 1, 'An explosion', r.by);
    for (const hb of this.hiderBots.values()) { if (broke) hb.path = null; if (hb.h && Math.hypot(hb.h.p[0] - at[0], hb.h.p[2] - at[2]) < 20) hb.heard('shot', [at[0], 0, at[2]], r.by); }
    if (broke) this.repathBots();
    this.dirty = true;
  },

  /**
   * The quick melee: a punch or a shoulder at whatever of him is right in front of you (within MELEE.reach, inside
   * MELEE.arc either side of where you're facing). An eighth of his health, and a shove. yaw: where you were facing.
   */
  melee(h, p, now) {
    const G = this.G; const MEL = G.MELEE;
    if (h.status !== 'alive' || now < h.terrorUntil || now < h.dazedUntil || h.knock || this.boxed(h) || now - (h.meleeAt || 0) < MEL.cd * 0.9) return;
    h.meleeAt = now;
    const yaw = p && finite(p.yaw) ? p.yaw : h.r[0];
    const f = lookDir(yaw);
    let best = null;
    for (const v of this.vs) {
      if (!this.verityPresent(v) || v.state === 'down') continue;
      for (const [a, b, rad] of this.parts(v)) {
        if (Math.min(a[1], b[1]) - rad > 2.1) continue; // (out of reach overhead)
        const n = segNear(h.p[0], h.p[2], a, b);
        const d = Math.max(0, n.d - rad);
        if (d > MEL.reach || (best && d >= best.d)) continue;
        const dx = n.x - h.p[0]; const dz = n.z - h.p[2]; const l = Math.hypot(dx, dz);
        if (l > 0.35 && Math.acos(clamp((dx * f[0] + dz * f[2]) / l, -1, 1)) > MEL.arc) continue;
        best = { v, d };
      }
    }
    // (Infection: a zombie right in front of you, with none of him nearer: the punch knocks it down: ./events.js)
    if (this.eventId === 'infection') {
      for (const z of this.hiders.values()) {
        if (z.status !== 'zombie' || z.left) continue;
        const dx = z.p[0] - h.p[0]; const dz = z.p[2] - h.p[2]; const l = Math.hypot(dx, dz);
        const d = Math.max(0, l - this.M.HIDER_R);
        if (d > MEL.reach || (best && d >= best.d) || (l > 0.35 && Math.acos(clamp((dx * f[0] + dz * f[2]) / l, -1, 1)) > MEL.arc)) continue;
        best = { z, d };
      }
      if (best && best.z) { this.zombieShot(best.z.id, h, now); best = null; }
    }
    this.endInvis(h, 'shot');
    const v = best && best.v;
    if (v) {
      const amt = this.fracHp(v) * MEL.frac;
      this.hurt(v, h.id, now, { head: 0, body: amt, limbs: [0, 0, 0, 0], hp: amt }, 'melee');
      // shoved back a step (and it stops a lunge)
      v.flinchUntil = Math.max(v.flinchUntil || 0, now + MEL.flinch);
      v.lungeUntil = 0;
      const dx = v.x - h.p[0]; const dz = v.z - h.p[2]; const d = Math.hypot(dx, dz) || 1;
      const nx = v.x + (dx / d) * MEL.push; const nz = v.z + (dz / d) * MEL.push;
      if (v.state === 'hunt' && !this.blockedFor(v, nx, nz)) this.tp(v, nx, nz);
    }
    this.emit('melee', { by: h.id, hit: v ? 1 : 0, ...(v ? { vi: v.i } : {}), x: round2(h.p[0]), z: round2(h.p[2]) });
    this.dirty = true;
  },
};

module.exports = { RpgMixin };
