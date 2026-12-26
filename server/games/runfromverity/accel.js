'use strict';

/**
 * Run from Verity — the Accelerator, on the server (mixed into the game: `this` is the game).
 *
 *   A winter exclusive (engine/guns.js GUNS.accel, mode 'accel'; modelled on Tower Defense Simulator's tower of that name).
 *   It has no magazine, it works by the clock. The browser says when the trigger goes down and comes up (the action
 *   `accel { on }`); where it's pointed is where they're looking (h.r, from every move).
 *
 *     wind-up  accel.windMs (4 s at core Level 0, down to 1.5 s at Level 5: engine/attachments.js ACCEL_LEVELS, from the
 *              Gunsmith's Energy core, through gunFor) of holding the trigger. Let go and it starts over, unless you
 *              pick it up again within accel.grace (a flicker). No beam yet.
 *     burst    accel.burstMs (6.5 s) of beam, a tick every accel.tickMs (100 ms; 50 ms at Level 5) (by the clock, at most six ticks of catch-up). Let go
 *              and it ends early (and cools).
 *     cooling  accel.coolMs (6 s; 4 s at Level 5), then it can wind up again.
 *
 *   The beam follows the crosshair, with soft aim assist: of the Veritys in sight (a clear line to his chest: walls, blocks,
 *   shut doors and objects stop it, as for the flamethrower) within accel.assist of where you aim and accel.reach metres,
 *   the nearest to the crosshair is the lock, and the beam bends onto his chest (G.flameSteer: it turns by at most
 *   accel.steer rad/s) and keeps to him while he stays in sight within accel.hold of the crosshair. Lose sight of him for
 *   accel.lose ms and it lets go back to the crosshair. Never a disguised Falsity, one in a parcel, down or gone, or one
 *   on the other side: aim assist would give him away.
 *
 *   It only ever hurts his BODY: a tick on his torso (his ball counts as his body: he has nothing else then), never his
 *   head (never a headshot), never an arm or a leg (the beam goes through them, they take nothing). A whole burst on him is
 *   accel.total (110% at core Level 0, up to 1,130% at Level 5) of his health, whatever team he's facing (G.accelPerTick, from his real health: fracHp, the health
 *   before Colossus's tripling). Everything that applies to a bullet applies (hurt): Falsity in disguise ×1.25 (and the
 *   disguise ends), the Lord half, Cruelty's no-one-shot, too hurt under a third, down/gone/held/nuked/rage/stone take
 *   nothing, a pin and a meal. Lovity's hearts: each tick that reaches her has her dodge chance of being hearts instead.
 *   Objects stop the beam and take nothing; parcels, ghosts and copies are not touched.
 *
 *   For the stats: a burst is one shot; a tick on him counts as a hit at most once a second for each of him.
 */

const { axisSeg } = require('./flame');

const round2 = (n) => Math.round(n * 100) / 100;
const lookDir = (yaw, pitch = 0) => [-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)];
const HURTABLE = ['hunt', 'grab', 'eat', 'break', 'noclip', 'shift', 'jump'];

const AccelMixin = {
  /** Can this hider work the trigger at all right now? */
  accelCan(h, now) {
    return h.status === 'alive' && !(now < h.terrorUntil || now < h.dazedUntil || h.knock || this.handsFull(h) || this.phase === 'ride' || (!h.connected && !h.bot));
  },

  /** The trigger: down (on) or up. */
  accelAction(h, p, now) {
    const on = Boolean(p && p.on);
    const A = h.acc;
    if (!on) {
      if (!A) return;
      A.on = false; A.offAt = now;
      if (A.st === 'burst') this.accelEndBurst(h, now, 'let go');
      return;
    }
    const g = this.gunFor(h);
    if (g.mode !== 'accel' || !this.accelCan(h, now)) return;
    if (now < (h.jamUntil || 0)) { if (!h.bot) this.emit('jammed', { until: h.jamUntil }, h.id); return; }
    if ((h.batt ?? 1) <= 0) { if (!h.bot) this.emit('accelBatt', { b: 0, dead: 1 }, h.id); return; } // (flat: it won't wind up)
    if (A) {
      A.on = true;
      if (A.st === 'wind') A.offAt = 0;
      return;
    }
    h.acc = { st: 'wind', on: true, since: now, last: now, prog: 0, offAt: 0, at: now, d: lookDir(h.r[0], h.r[1]), lock: null, lockP: null, lostAt: 0, hit: {}, downed: new Set(), ticks: 0, alertAt: 0, sync: now, until: 0, battAt: now };
    this.emit('accel', { id: h.id, st: 'wind', ms: g.accel.windMs, prog: 0, ...(this.skinned(h, 'accel') ? { sk: 1 } : {}) });
    this.dirty = true;
  },

  /** The beam stops (by the trigger, or because it can't go on): it cools for accel.coolMs. */
  accelEndBurst(h, now, why = 'done') {
    const A = h.acc; const g = this.gunFor(h);
    if (!A || A.st !== 'burst') return;
    A.st = 'cool'; A.on = false; A.until = now + g.accel.coolMs; A.since = now;
    if (A.lock != null) { A.lock = null; this.emit('accelLock', { id: h.id, vi: null }); }
    this.emit('accel', { id: h.id, st: 'cool', ms: g.accel.coolMs, why });
    if (!h.bot) this.emit('accelBatt', { b: Math.round((h.batt ?? 1) * 1000) / 1000, ...(h.batt <= 0 ? { dead: 1 } : {}) }, h.id);
    this.dirty = true;
  },

  /** Back to nothing (cancelled, or cooled): `why` goes to the browsers. */
  accelClear(h, why = 'cancel') {
    const A = h.acc;
    if (!A) return;
    if (A.lock != null) this.emit('accelLock', { id: h.id, vi: null });
    h.acc = null;
    this.emit('accel', { id: h.id, st: 'idle', why });
    this.dirty = true;
  },

  /** He hears the beam (a roar of plasma, from fairly far: g.loud), and so do the hider bots. */
  accelNoise(h, g, now) {
    h.acc.alertAt = now;
    if (this.phase === 'hunt' && this.nearestV(h.p[0], h.p[2]).d < g.loud) this.alert('gunshot', h.p[0], h.p[2], 3, `A plasma beam (${this.nameOf(h.id)})`, h.id);
    for (const hb of this.hiderBots.values()) if (hb.h && hb.h !== h && Math.hypot(hb.h.p[0] - h.p[0], hb.h.p[2] - h.p[2]) < Math.max(14, g.loud)) hb.heard('shot', h.p, h.id);
  },

  /** Every tick: the wind-ups, the beams, the cooling. */
  updateAccel(now) {
    for (const h of this.hiders.values()) {
      const A = h.acc;
      if (!A) continue;
      const g = this.gunFor(h);
      if (g.mode !== 'accel' || !this.accelSeasonOk(g)) { this.accelClear(h, 'gun'); continue; }
      const can = this.accelCan(h, now) && !h.reloadUntil;
      if (A.st === 'cool') {
        if (now >= A.until) this.accelClear(h, 'ready');
        continue;
      }
      // the battery: drains while it winds up (trigger held) and while the beam's on; flat, and it cuts out
      if ((A.st === 'wind' && A.on) || A.st === 'burst') h.batt = Math.max(0, (h.batt ?? 1) - (g.accel.drain || 0) * Math.max(0, now - (A.battAt || now)) / 1000);
      A.battAt = now;
      if (h.batt <= 0) {
        if (A.st === 'burst') this.accelEndBurst(h, now, 'battery'); else this.accelClear(h, 'battery');
        if (!h.bot) this.emit('accelBatt', { b: 0, dead: 1 }, h.id);
        continue;
      }
      if (!h.bot && now - (A.battSync || 0) >= 500) { A.battSync = now; this.emit('accelBatt', { b: Math.round(h.batt * 1000) / 1000 }, h.id); }
      if (!can) {
        if (A.st === 'burst') this.accelEndBurst(h, now, 'stopped'); else this.accelClear(h, 'stopped');
        continue;
      }
      if (A.st === 'wind') {
        if (A.on) A.prog += now - A.last;
        else if (now - A.offAt > g.accel.grace) { this.accelClear(h, 'let go'); continue; }
        A.last = now;
        A.d = this.G.flameSteer(A.d, lookDir(h.r[0], h.r[1]), 0.05, g.accel.steer);
        if (A.prog >= g.accel.windMs) {
          A.st = 'burst'; A.since = now; A.at = now; A.ticks = 0; A.hit = {}; A.downed = new Set();
          h.shotAt = now; h.stats.shots++;
          this.endInvis(h, 'shot');
          this.emit('accel', { id: h.id, st: 'burst', ms: g.accel.burstMs });
          this.accelNoise(h, g, now);
          this.dirty = true;
        }
        continue;
      }
      const tick = g.accel.tickMs;
      if (now - A.at > tick * 6) A.at = now - tick * 6;
      while (now - A.at >= tick && A.st === 'burst') {
        A.at += tick; A.ticks++;
        this.accelTick(h, g, A, A.at);
        if (A.ticks >= this.G.accelTicks(g)) this.accelEndBurst(h, A.at, 'done');
      }
      if (A.st === 'burst') {
        if (now - A.alertAt >= g.accel.alert) this.accelNoise(h, g, now);
        if (!h.bot && now - A.sync >= 1000) A.sync = now;
      }
    }
  },

  /** The gun's season (winter) is on right now? */
  accelSeasonOk(g) {
    if (!g.season) return true;
    const S = this.room && this.room.manager && this.room.manager.season;
    return Boolean(S && S.active() === g.season);
  },

  /** Where on him the beam would stick (his chest, or his ball), or null if he's not a body for it. */
  accelBody(v, now) {
    if (!HURTABLE.includes(v.state)) return null;
    const ball = !v.disguise && this.hitForm(v, now) === 'ball';
    const ps = this.parts(v);
    for (const p of ps) {
      if (p[3] === 'body' || (ball && p[3] === 'head')) return { a: p[0], b: p[1], rad: p[2] };
    }
    return null;
  },

  /** One tick of the beam: aim assist, steer, find him, hurt his body. */
  accelTick(h, g, A, now) {
    const G = this.G;
    const eye = this.flameEye(h);
    const aim = lookDir(h.r[0], h.r[1]);
    const solid = this.solid();
    // aim assist: who's in sight near the crosshair
    const cands = [];
    for (const v of this.vs) {
      if (!this.verityPresent(v) || v.disguise || this.apart(v, h) || Math.hypot(v.x - eye[0], v.z - eye[2]) > g.accel.reach + 3) continue;
      const body = this.accelBody(v, now);
      if (!body) continue;
      const p = G.accelChest(g, body.a, body.b);
      if (this.flameClear(eye, p, solid)) cands.push({ id: v.i, p });
    }
    const pick = G.accelPick(g, eye, aim, cands, A.lock);
    if (pick != null) {
      const c = cands.find((x) => x.id === pick);
      A.lockP = c.p; A.lostAt = 0;
      if (A.lock !== pick) { A.lock = pick; this.emit('accelLock', { id: h.id, vi: pick }); }
    } else if (A.lock != null) {
      if (!A.lostAt) A.lostAt = now;
      if (now - A.lostAt > g.accel.lose) { A.lock = null; A.lockP = null; A.lostAt = 0; this.emit('accelLock', { id: h.id, vi: null }); }
    }
    let want = aim;
    if (A.lock != null && A.lockP) {
      const d = [A.lockP[0] - eye[0], A.lockP[1] - eye[1], A.lockP[2] - eye[2]]; const l = Math.hypot(d[0], d[1], d[2]) || 1;
      want = [d[0] / l, d[1] / l, d[2] / l];
    }
    A.d = G.flameSteer(A.d, want, g.accel.tickMs / 1000, g.accel.steer);
    const d = A.d;
    const { far } = this.flameFar(eye, d, g.accel.reach);
    A.far = far;
    // whoever's body the beam is on: straight along it, in plain view of the muzzle, this side of what stops it
    for (const v of this.vs) {
      if (A.downed.has(v.i) || !this.verityPresent(v) || Math.hypot(v.x - eye[0], v.z - eye[2]) > far + 4) continue;
      const body = this.accelBody(v, now);
      if (!body) continue;
      const c = axisSeg(eye, d, far, body.a, body.b);
      if (c.d > body.rad + 0.1 || !this.flameClear(eye, c.p, solid)) continue;
      const dodge = this.vtype(v).dodge ? this.vtype(v).dodge + this.TR.addOf(v.up, `type.${v.type}.dodge`) : 0;
      if (dodge && Math.random() < dodge) {
        if (now - (A.heartAt || 0) > 350) { A.heartAt = now; this.emit('flameHearts', { vi: v.i, at: [round2(v.x), 1.6, round2(v.z)], by: h.id }); }
        continue;
      }
      const loss = G.accelPerTick(g, this.fracHp(v));
      const count = now - (A.hit[v.i] || 0) >= 1000;
      if (count) A.hit[v.i] = now;
      const wound = { head: 0, body: loss, limbs: [0, 0, 0, 0], hp: loss, accel: true, count, parts: ['torso'] };
      if (this.hurt(v, h.id, now, wound, g.id)) A.downed.add(v.i);
    }
  },

  /** Their beam as the browsers get it: 1 winding up, 2 the beam, 3 cooling (0: nothing). */
  accelCode(h) {
    const A = h.acc;
    return A ? { wind: 1, burst: 2, cool: 3 }[A.st] || 0 : 0;
  },
};

module.exports = { AccelMixin };
