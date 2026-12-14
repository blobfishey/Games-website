'use strict';

/**
 * Run from Verity — the flamethrower, on the server (mixed into the game: `this` is the game).
 *
 *   It sprays, it doesn't shoot (engine/guns.js GUNS.flamer, mode 'flame'). The browser says when the trigger goes down
 *   and comes up (the action `flame { on }`); where it's pointed is where they're looking (h.r, from every move). Every
 *   flame.tickMs (by the clock, not by ticks) the stream's axis turns toward their aim (G.flameSteer: it lags a swing a
 *   little), a tick of fuel goes, and the fire finds what's in it: a cone (G.flameRadius) out to its reach, cut short
 *   by the first wall, block, shut door, floor, ceiling or object on its axis, and only what the nozzle can see (a clear
 *   line to each bit of him: it never goes round a corner or through anything). Its heat falls off along it
 *   (G.flameHeat), comes up over the first moment (G.flameIgnite) and dies away for a moment after they let go.
 *
 *   On him: of the bits of him in it, the best one counts (his head the whole of a tick, his torso half, a limb a
 *   little: G.HIT, as for a bullet), and every limb in it takes flame.limb of a tick on its own health (they go limp).
 *   He burns for flame.burnMs after the last tick that touched him (a little every flame.burnEvery, no flinch, and no
 *   healing while it lasts). Everything that applies to a bullet applies (hurt): Falsity in disguise ×1.25, the Lord
 *   half, Cruelty's no-one-shot, too hurt under a third, a pin and a meal. Lovity's hearts: each tick that reaches her
 *   has her dodge chance of turning into hearts instead (and no burning from it).
 *
 *   Objects in it take each tick like a bullet (they break), his parcels catch and burst (him in one: out, hurt), his
 *   ghosts, the Lord's copies and his copy go up. Blocks stop it and come to no harm. Other hiders: nothing.
 *
 *   For the stats: a spray (each press) is a shot; a tick on him is a hit at most once every flame.hitEvery for each of
 *   him; never a headshot; the damage and the limbs as ever (the pay). It's loud: a gunshot alert every flame.alert ms
 *   (a silencer doesn't touch it), and the cells round a burning stream count as lit (lit()).
 */

const round2 = (n) => Math.round(n * 100) / 100;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lookDir = (yaw, pitch = 0) => [-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)];
// (the states he can be hurt in, as for TNT and a rocket; in a parcel it's the parcel that catches)
const HURTABLE = ['hunt', 'grab', 'eat', 'break', 'noclip', 'shift', 'jump'];
const PART_NAMES = ['left arm', 'right arm', 'left leg', 'right leg'];

/**
 * The closest the axis (eye + dir·t, 0 ≤ t ≤ T) comes to the segment a→b: { t: along the axis, d: how far apart, p:
 * the point on the segment }.
 */
function axisSeg(eye, dir, T, a, b) {
  const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const w = [eye[0] - a[0], eye[1] - a[1], eye[2] - a[2]];
  const A = 1; const B = dir[0] * u[0] + dir[1] * u[1] + dir[2] * u[2]; const C = u[0] * u[0] + u[1] * u[1] + u[2] * u[2];
  const D = dir[0] * w[0] + dir[1] * w[1] + dir[2] * w[2]; const E = u[0] * w[0] + u[1] * w[1] + u[2] * w[2];
  const den = A * C - B * B;
  let t = den > 1e-9 ? (B * E - C * D) / den : 0;
  t = clamp(t, 0, T);
  let s = C > 1e-9 ? clamp((B * t + E) / C, 0, 1) : 0;
  t = clamp(B * s - D, 0, T); // (back along the axis for that point of the segment)
  s = C > 1e-9 ? clamp((B * t + E) / C, 0, 1) : 0;
  const p = [a[0] + u[0] * s, a[1] + u[1] * s, a[2] + u[2] * s];
  const q = [eye[0] + dir[0] * t, eye[1] + dir[1] * t, eye[2] + dir[2] * t];
  return { t, d: Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]), p };
}
/** How far along (ox, oz) + (dx, dz)·t a flat rect is first met (null: it isn't). */
function rayRect2(ox, oz, dx, dz, rc) {
  let t0 = 0; let t1 = Infinity;
  for (const [o, d, lo, hi] of [[ox, dx, rc[0], rc[2]], [oz, dz, rc[1], rc[3]]]) {
    if (Math.abs(d) < 1e-9) { if (o < lo || o > hi) return null; continue; }
    let a = (lo - o) / d; let b = (hi - o) / d;
    if (a > b) { const s = a; a = b; b = s; }
    t0 = Math.max(t0, a); t1 = Math.min(t1, b);
    if (t0 > t1) return null;
  }
  return t0;
}

const FlameMixin = {
  /** Where the fire comes from (a little under the eye: the nozzle's at your hip, but the stream's where you look). */
  flameEye(h) { const k = this.hiderK || 1; return [h.p[0], ((h.f & 2 ? this.M.CROUCH_EYE : this.M.EYE) - 0.16) * k, h.p[2]]; },

  /** The trigger: down (on) or up. The server keeps it going till they let go, run dry, or can't any more. */
  flameAction(h, p, now) {
    const on = Boolean(p && p.on);
    if (!on) { this.flameOff(h, now, 'let go'); return; }
    const g = this.gunFor(h);
    if (g.mode !== 'flame' || h.status !== 'alive' || (h.flame && h.flame.on)) return;
    if (now < h.terrorUntil || now < h.dazedUntil || h.knock || this.handsFull(h) || h.reloadUntil || this.phase === 'ride') return;
    if (h.ammo <= 0) { this.emit('dry', { flame: 1 }, h.id); if (h.reserve > 0 && h.bot) this.reload(h, now); return; }
    if (now < (h.jamUntil || 0)) { if (!h.bot) this.emit('jammed', { until: h.jamUntil }, h.id); return; } // (The Turncoat jammed it)
    const old = h.flame;
    h.flame = { on: true, since: now, at: now, d: lookDir(h.r[0], h.r[1]), offAt: 0, alertAt: 0, blue: g.blue ? 1 : 0, hit: old ? old.hit : {}, cook: new Map(), heartAt: 0, sync: now };
    h.shotAt = now;
    h.stats.shots++; // (a spray is a shot: "no shots" missions)
    this.endInvis(h, 'shot');
    this.emit('flame', { id: h.id, on: 1, ...(h.flame.blue ? { blue: 1 } : {}), ...(this.skinned(h, 'flamer') ? { sk: 1 } : {}) });
    this.flameNoise(h, g, now);
    this.dirty = true;
  },

  /** It stops (they let go, it's empty, they were swatted or grabbed or swapped guns…): the tail dies away. */
  flameOff(h, now, why = 'let go') {
    const F = h.flame;
    if (!F || !F.on) return;
    F.on = false; F.offAt = now;
    this.emit('flame', { id: h.id, on: 0, why });
    if (!h.bot) this.emit('ammo', { ammo: h.ammo, reserve: h.reserve, reloading: h.reloadUntil || 0 }, h.id);
    this.dirty = true;
  },

  /** He hears it (a roar, from fairly far: g.loud), and so do the hider bots: a gunshot alert, now and then. */
  flameNoise(h, g, now) {
    h.flame.alertAt = now;
    if (this.phase === 'hunt' && this.nearestV(h.p[0], h.p[2]).d < g.loud) this.alert('gunshot', h.p[0], h.p[2], 3, `A flamethrower roaring (${this.nameOf(h.id)})`, h.id);
    for (const hb of this.hiderBots.values()) if (hb.h && hb.h !== h && Math.hypot(hb.h.p[0] - h.p[0], hb.h.p[2] - h.p[2]) < Math.max(14, g.loud)) hb.heard('shot', h.p, h.id);
  },

  /** Every tick: the streams (their fuel, what they burn) and him burning. */
  updateFlames(now) {
    for (const h of this.hiders.values()) {
      const F = h.flame;
      if (!F) continue;
      const g = this.gunFor(h);
      if (F.on && (g.mode !== 'flame' || h.status !== 'alive' || (!h.connected && !h.bot) || now < h.terrorUntil || now < h.dazedUntil || h.knock
        || this.handsFull(h) || h.reloadUntil || this.phase === 'ride')) this.flameOff(h, now, 'stopped');
      if (g.mode !== 'flame') { h.flame = null; continue; }
      const tick = g.flame.tickMs;
      if (now - F.at > tick * 6) F.at = now - tick * 6; // (a hold-up on the server: never more than six ticks at once)
      const aim = lookDir(h.r[0], h.r[1]);
      while (now - F.at >= tick) {
        F.at += tick;
        F.d = this.G.flameSteer(F.d, aim, tick / 1000, g.steer);
        let heat;
        if (F.on) {
          if (h.ammo <= 0) {
            this.flameOff(h, F.at, 'empty');
            this.emit('dry', { flame: 1 }, h.id);
            if (h.reserve > 0 && h.bot) this.reload(h, now);
            heat = 0.6;
          } else {
            h.ammo--;
            heat = this.G.flameIgnite(g, F.at - F.since);
          }
        } else heat = 0.6 * (1 - (F.at - F.offAt) / g.flame.tail);
        if (heat <= 0) break;
        this.flameTick(h, g, F, heat, F.at);
      }
      if (!F.on && now - F.offAt >= g.flame.tail) { h.flame = null; continue; }
      if (F.on && now - F.alertAt >= g.flame.alert) this.flameNoise(h, g, now);
      if (F.on && !h.bot && now - F.sync >= 1000) { F.sync = now; this.emit('ammo', { ammo: h.ammo, reserve: h.reserve, reloading: 0 }, h.id); } // (the browser counts it down itself: this keeps it honest)
    }
    for (const v of this.vs) if (v.burn) this.burnTick(v, now);
  },

  /** Is the line from the nozzle to p clear (walls, blocks, a shut door, and any object but `skip`)? */
  flameClear(eye, p, solid, skip = null) {
    const M = this.M;
    if (!M.clearLine(this.map, [eye[0], eye[2]], [p[0], p[2]], solid)) return false;
    const dx = p[0] - eye[0]; const dy = p[1] - eye[1]; const dz = p[2] - eye[2]; const l = Math.hypot(dx, dy, dz);
    if (l < 0.05) return true;
    const ob = this.objRay(eye, [dx / l, dy / l, dz / l], l - 0.05);
    return !ob || ob.id === skip;
  },

  /** How far the stream goes along d before something stops it: { far, obj } (obj: the object on its axis, if that's it). */
  flameFar(eye, d, reach) {
    const M = this.M;
    let far = M.raycast3(this.map, eye, d, reach, this.blockRects); // (walls, blocks, the floor and the ceiling)
    const door = !this.exitOpen && this.map.exit && this.map.exit.door; // (the shut exit, or the elevator's doors)
    if (door) { const hl = Math.hypot(d[0], d[2]); const t = hl > 1e-6 ? rayRect2(eye[0], eye[2], d[0], d[2], door) : null; if (t != null && t / hl < far) far = t / hl; }
    const ob = this.objRay(eye, d, far);
    return ob ? { far: ob.t, obj: ob.id } : { far, obj: null };
  },

  /**
   * One tick of fire (heat: × the stream's own, 0…1). What's in the cone, this side of whatever stops it and in plain
   * view of the nozzle, burns.
   */
  flameTick(h, g, F, heat, now) {
    const G = this.G; const M = this.M;
    const eye = this.flameEye(h); const d = F.d;
    const { far, obj } = this.flameFar(eye, d, g.reach);
    const solid = this.solid();
    // (in the cone: the bit's nearest point to the axis, along the axis no further than where it stops (and no nearer
    // than the nozzle), and no further from it than the stream is wide there; tp: how far along it that is)
    const along = (p) => (p[0] - eye[0]) * d[0] + (p[1] - eye[1]) * d[1] + (p[2] - eye[2]) * d[2];
    const inCone = (c, rad) => {
      const tp = along(c.p);
      if (tp < -rad || tp > far + rad) return false;
      const t = clamp(tp, 0, far);
      c.tp = t;
      return Math.hypot(c.p[0] - eye[0] - d[0] * t, c.p[1] - eye[1] - d[1] * t, c.p[2] - eye[2] - d[2] * t) <= G.flameRadius(g, t) + rad;
    };
    // him (each of him)
    for (const v of this.vs) {
      if (!this.verityPresent(v) || !HURTABLE.includes(v.state)) continue;
      if (Math.hypot(v.x - eye[0], v.z - eye[2]) > g.reach + 4) continue;
      let best = null; const limbs = [0, 0, 0, 0]; const on = new Set();
      // (the fire splashes on the first bit of him its axis runs into: nothing of him behind that, his own body's in the way)
      const ps = this.parts(v).map((p) => [p, axisSeg(eye, d, far, p[0], p[1])]);
      let stop = far;
      for (const [p, c] of ps) if (c.d <= p[2] && c.t < stop && this.flameClear(eye, c.p, solid)) stop = c.t;
      for (const [[, , rad, k, li], c] of ps) {
        if (c.t > stop + 0.15 + rad || !inCone(c, rad) || !this.flameClear(eye, c.p, solid)) continue;
        const amt = g.dmg * heat * G.flameHeat(g, Math.min(c.tp, g.reach));
        if (!(amt > 0)) continue;
        on.add(k === 'limb' ? PART_NAMES[li] : G.partName(k));
        if (k === 'limb') limbs[li] = Math.max(limbs[li], amt * g.flame.limb);
        const loss = amt * G.HIT[k];
        if (!best || loss > best.loss) best = { loss, k, li, amt };
      }
      if (!best) continue;
      // Lovity: a tick that would reach her might just turn into hearts instead
      const dodge = this.vtype(v).dodge ? this.vtype(v).dodge + this.TR.addOf(v.up, `type.${v.type}.dodge`) : 0;
      if (dodge && Math.random() < dodge) {
        if (now - F.heartAt > 350) { F.heartAt = now; const [hx, hy, hz] = [v.x, 1.6, v.z]; this.emit('flameHearts', { vi: v.i, at: [round2(hx), hy, round2(hz)], by: h.id }); }
        continue;
      }
      const count = now - (F.hit[v.i] || 0) >= g.flame.hitEvery;
      if (count) F.hit[v.i] = now;
      const wound = { head: best.k === 'head' ? best.amt : 0, body: best.k === 'body' ? best.amt : 0, limbs, hp: best.loss, flame: true, count, parts: [G.partName(best.k, best.li)] };
      const burn = { until: now + g.flame.burnMs, by: h.id, dps: g.dmg * g.flame.burn, every: g.flame.burnEvery, parts: [...on] };
      const was = v.burn;
      this.hurt(v, h.id, now, wound, g.id);
      if (this.verityPresent(v) && HURTABLE.includes(v.state)) {
        v.burn = { ...burn, next: now + burn.every, sent: was ? was.sent : 0, blue: F.blue }; // (it only ticks once the flames are off him: burnTick)
        if (!was || now - was.sent > 700 || burn.parts.some((x) => !was.parts.includes(x))) { v.burn.sent = now; v.burn.parts = [...new Set([...(was ? was.parts : []), ...burn.parts])]; this.emit('burning', { vi: v.i, until: v.burn.until, parts: v.burn.parts, ...(F.blue ? { blue: 1 } : {}) }); }
      }
      if (v.bot) this.botOf(v).burnt(h.id, now);
    }
    // objects: the one that stops it, and any others in it in plain view
    const R = far + 0.6;
    for (const o of this.objs.values()) {
      if (o.st !== 'rest') continue;
      const cx = (o.rc[0] + o.rc[2]) / 2; const cz = (o.rc[1] + o.rc[3]) / 2;
      if (Math.abs(cx - eye[0]) > R + 1 || Math.abs(cz - eye[2]) > R + 1) continue;
      const size = this.OB.kindOf(this.map, o.k).size;
      const half = Math.max(o.rc[2] - o.rc[0], o.rc[3] - o.rc[1]) / 2;
      const c = axisSeg(eye, d, far + half, [cx, 0.05, cz], [cx, Math.max(0.1, size[1] - 0.05), cz]);
      if (o.id !== obj && (!inCone(c, half) || !this.flameClear(eye, c.p, solid, o.id))) continue;
      this.objShot(o.id, g.dmg * heat * G.flameHeat(g, Math.min(c.tp ?? c.t, g.reach)), h, true); // (it catches, and breaks like a shot breaks it; quiet: ./objects.js)
    }
    // his parcels: they catch, and burst (him in one: he's out, hurt)
    for (const pc of [...this.parcels.values()]) {
      const c = axisSeg(eye, d, far, [pc.x, 0.05, pc.z], [pc.x, 0.75, pc.z]);
      if (!inCone(c, 0.35) || !this.flameClear(eye, c.p, solid)) continue;
      const k = (F.cook.get(pc.id) || 0) + heat * G.flameHeat(g, Math.min(c.tp, g.reach));
      F.cook.set(pc.id, k);
      if (k < 1.5) continue; // (a moment in the fire first: it chars, then it goes)
      F.cook.delete(pc.id);
      const v = pc.vi != null ? this.vs[pc.vi] : null;
      if (v && v.state === 'box') {
        this.climbOut(v, now, 'shot', h.id);
        const up = v.limbs.map((L, i) => i).filter((i) => !(v.limbs[i].deadUntil > now));
        const li = up.length ? up[Math.floor(Math.random() * up.length)] : 0;
        const limbs = [0, 0, 0, 0]; limbs[li] = this.G.LIMB.hp;
        this.hurt(v, h.id, now, { head: 0, body: 0, limbs, flame: true, count: true, parts: [PART_NAMES[li]] }, g.id);
      } else {
        const o = pc.hi ? this.hiders.get(pc.hi) : null;
        if (o) this.hiderBoxOut(o, now, 'shot');
        this.parcelGone(pc.id, 'burnt', h.id);
      }
    }
    // Infection's zombies: the fire knocks them down (./events.js zombieShot)
    if (this.eventId === 'infection') {
      for (const z of this.hiders.values()) {
        if (z.status !== 'zombie' || z.left) continue;
        const c = axisSeg(eye, d, far, [z.p[0], 0.2, z.p[2]], [z.p[0], 1.6, z.p[2]]);
        if (inCone(c, M.HIDER_R) && this.flameClear(eye, c.p, solid)) this.zombieShot(z.id, h, now);
      }
    }
    // his ghosts, the Lord's copies, his copy: they go up
    for (const gh of [...this.ghosts.values()]) {
      const f = lookDir(gh.yaw);
      const c = axisSeg(eye, d, far, [gh.x - f[0] * 0.9, 1.7, gh.z - f[2] * 0.9], [gh.x + f[0] * 1.6, 1.7, gh.z + f[2] * 1.6]);
      if (inCone(c, 0.6) && this.flameClear(eye, c.p, solid)) { h.stats.ghosts++; this.removeGhost(gh.id, h.id); }
    }
    for (const dc of [...this.decoys.values()]) {
      if (Math.hypot(dc.x - eye[0], dc.z - eye[2]) > far + 3) continue;
      if (this.partsOf(dc.x, dc.z, dc.yaw, 'hunt', this.decoyForm(dc)).some(([a, b, r]) => { const c = axisSeg(eye, d, far, a, b); return inCone(c, r) && this.flameClear(eye, c.p, solid); })) { h.stats.ghosts++; this.removeDecoy(dc.id, h.id); }
    }
    if (this.fake && this.fake.st === 'hunt' && Math.hypot(this.fake.x - eye[0], this.fake.z - eye[2]) < far + 3) {
      if (this.partsOf(this.fake.x, this.fake.z, this.fake.yaw, 'hunt').some(([a, b, r]) => { const c = axisSeg(eye, d, far, a, b); return inCone(c, r) && this.flameClear(eye, c.p, solid); })) {
        h.stats.ghosts++;
        this.emit('fakeGone', { why: 'shot', by: h.id, x: this.fake.x, z: this.fake.z });
        this.addFeed('👯', `${this.nameOf(h.id)} burned his copy`);
        this.fakeGone(now);
      }
    }
    F.far = far; // (how far it went this tick: lit())
    void M;
  },

  /** Him burning after the flames: a little every burn.every, no flinch; it's over at burn.until (or once he's down). */
  burnTick(v, now) {
    const B = v.burn;
    if (HURTABLE.includes(v.state) && now >= B.next && B.next <= B.until) {
      B.next += B.every;
      const amt = (B.dps * B.every) / 1000;
      this.hurt(v, this.hiders.has(B.by) ? B.by : null, now, { head: 0, body: 0, limbs: [0, 0, 0, 0], hp: amt, burn: true, parts: ['burning'] }, 'flamer');
    }
    if (!HURTABLE.includes(v.state) || (now >= B.until && B.next > B.until)) {
      if (v.burn === B) v.burn = null;
      this.emit('burning', { vi: v.i, until: 0 });
    }
  },

  /** Is he burning (no healing while he is)? */
  burning(v, now) { return Boolean(v.burn && now < v.burn.until); },

  /** The light from any stream that's burning near (x, z): the cells round it are lit (≥ 0.75), for fear and his eyes. */
  flameLight(x, z) {
    for (const h of this.hiders.values()) {
      const F = h.flame;
      if (!F || !F.on) continue;
      const k = Math.min(3, (F.far || 3) * 0.5);
      const mx = h.p[0] + F.d[0] * k; const mz = h.p[2] + F.d[2] * k;
      if (Math.hypot(x - mx, z - mz) < 4.5) return 0.75;
    }
    return 0;
  },
};

module.exports = { FlameMixin, axisSeg };
