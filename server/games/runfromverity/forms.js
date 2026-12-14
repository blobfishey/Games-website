'use strict';

/**
 * Run from Verity — his two forms, and his parcels (mixed into the game class: `this` is the game).
 *
 * His forms, from ThatMob's series: the lemon-yellow ball with the smiley face (what came in the parcel), and his
 * true form, the 21-foot thing. As the ball he rolls faster than anyone can run, he's a small target down on the
 * carpet, and he can't take anyone (no grabbing, no lunge, no jump scare, no tearing through boxes). Growing back
 * has no wait at all (the moment he's next to you, he can be on you); but once he's big, it's 15 seconds before he
 * can shrink again. Changing takes a moment either way: the ball's face turns, he glitches between the two, and
 * then he's the other one.
 *
 * His parcels: fifteen cardboard parcels like the one he came in (his label on the side) thump down all over the
 * level, a few round him, a few round them, the rest anywhere. They shake now and then as if something's inside, and
 * shuffle along a little. Next to one, he can climb in, and then nobody can tell which one he's in (the server never
 * tells their browsers where he is while he's in one): shoot one (an empty one just bursts, and the round's wasted)
 * or walk up and open it (an empty one has a jack-in-the-box in it, and he hears where you are). Find him and he
 * comes out flinching, giving you a moment; but walk up to the wrong box and he comes out of it at you.
 *
 * With more than one Verity, the parcels are theirs together: one lot at a time (sending for more is shared), any of
 * them can climb into any that's empty, and a parcel with one of them in it is never replaced (`vi`: which of him).
 */

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const rand = (a, b) => a + Math.random() * (b - a);
const round2 = (n) => Math.round(n * 100) / 100;
const lookDir = (yaw) => [-Math.sin(yaw), 0, -Math.cos(yaw)];
const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

/** His forms: 'big' (his true form) and 'ball'. */
const FORM = {
  shrinkCd: 15_000, // once he's big, this long before he can shrink again (growing: no wait)
  growMs: 900, shrinkMs: 700, // how long the change takes
  speed: 1.755, // the ball rolls this much faster than he crawls (1.3, then ×1.35 at the owner's ask, 2026-11-10)
  r: 0.25, hitR: 0.3, // the ball's size, and how close a bullet has to come to it
};
/** His parcels. */
const PARCEL = {
  n: 15, life: 90_000, // how many come down, and how long they last
  reach: 2.4, // how close he has to be to climb into one
  open: 2.8, // how close a hider has to be to open one
  creep: 0.85, // how fast he can shuffle along in one (m/s); the empty ones shuffle about too
  half: 0.31, h: 0.56, // its size (it's 0.62 m across)
};
/** What he can still do from inside a parcel (nothing that comes out of where he is). */
const FROM_BOX = ['flicker', 'sense', 'blackout'];
/** What the ball can't do. */
const NOT_BALL = ['lunge', 'sabotage', 'disguise', 'jump']; // (no hands to tear a breaker out with)

const FormsMixin = {
  formsInit() {
    this.parcels = new Map(); // id → { id, x, z, yaw, vi (which of him is in it, or null), scootAt, scoot }
    this.parcelsUntil = 0;
    this.parcelsDirty = false;
    this.parcelSeq = 0;
  },

  /** Which of his bodies a bullet meets: mid-change, whichever he's nearer to being. */
  hitForm(v, now = Date.now()) {
    if (v.state === 'shift' && v.shift) return now < (v.shift.at + v.shift.until) / 2 ? v.shift.from : v.shift.to;
    return v.form;
  },

  // ----------------------------------------------------------------- forms
  /** C: the ball ↔ his true form. */
  formAction(v, now) {
    if (v.state === 'box') return this.fail(v, 'form', 'Get out of the parcel first ({v:boxes}).');
    if (v.state !== 'hunt') return this.fail(v, 'form', "You can't change right now.");
    if (v.form === 'big') {
      if (now < v.cds.form) return this.fail(v, 'form', `Too soon: you can shrink again in ${Math.ceil((v.cds.form - now) / 1000)} s.`);
      this.startShift(v, 'ball', now);
    } else this.startShift(v, 'big', now);
    return true;
  },

  startShift(v, to, now) {
    const ms = to === 'big' ? FORM.growMs : FORM.shrinkMs;
    v.state = 'shift';
    v.shift = { from: v.form, to, at: now, until: now + ms };
    v.until = now + ms;
    v.lungeUntil = 0;
    this.emit('shift', { from: v.form, to, until: v.until, x: round2(v.x), z: round2(v.z), vi: v.i });
    this.dirty = true;
  },

  finishShift(v, now) {
    const to = v.shift ? v.shift.to : v.form;
    v.shift = null;
    v.form = to;
    v.state = 'hunt';
    if (to === 'big') {
      v.cds.form = now + FORM.shrinkCd;
      this.roomFor(v);
      if (v.id && !v.bot) this.emit('cds', { cds: v.cds, vi: v.i }, v.id);
    }
    this.emit('shifted', { form: to, vi: v.i });
    if (v.bot) this.botOf(v).repath();
    this.dirty = true;
  },

  /**
   * How wide his true form is for standing room: what he moves with (M.VERITY_R: seeker.js, the bot's walk), wider by
   * his type's bulk (Obesity).
   */
  bigR(v) {
    return this.vRad(v) * Math.max(1, this.vtype(v).bulk || 1); // (vRad: at his size: index.js)
  },

  /**
   * Grown back (or out of a parcel) somewhere tight: the ball fits where he doesn't. Out to the nearest spot he does,
   * head and all if there's one (M.clearSpot: the same test his moves use, against the same things: blocks and the
   * exit door), so he can always move off. The Lord: walls don't stop him.
   */
  roomFor(v) {
    const M = this.M; const map = this.map;
    if (this.vtype(v).walls) return;
    const rects = [...this.solid()];
    if (map.exit && map.exit.door && !rects.includes(map.exit.door)) rects.push(map.exit.door); // (shut to him even when it's open)
    const at = M.clearSpot(map, v.x, v.z, this.bigR(v), rects, { yaw: v.yaw })
      || (() => { // (nowhere near: the nearest cell centre he fits in)
        let best = null; let bd = Infinity;
        for (let r = 0; r < map.rows; r++) for (let c = 0; c < map.cols; c++) {
          const d = Math.hypot(M.center(c) - v.x, M.center(r) - v.z);
          if (d < bd && !M.blocked(map, M.center(c), M.center(r), this.bigR(v) + 0.06, rects)) { bd = d; best = [M.center(c), M.center(r)]; }
        }
        return best;
      })();
    if (!at || (Math.abs(at[0] - v.x) < 0.005 && Math.abs(at[1] - v.z) < 0.005)) return;
    this.tp(v, at[0], at[1]);
  },

  // --------------------------------------------------------------- parcels
  /**
   * B: climb into a parcel (if he's next to one), out of the one he's in, or (none near) send for a fresh lot
   * (the old ones fold away).
   */
  boxAction(v, now) {
    if (v.state === 'box') { this.climbOut(v, now, 'quiet'); return true; }
    if (v.state !== 'hunt') return this.fail(v, 'boxes', "You can't right now.");
    const near = this.parcelFor(v);
    if (near) { this.climbIn(v, near, now); return true; }
    if (!this.ready(v, 'boxes', now)) return this.fail(v, 'boxes', this.parcels.size ? 'Get right next to one of your parcels to climb in (they\'re on your map).' : 'Not ready yet.');
    this.placeParcels(v, now);
    this.spend(v, 'boxes', now);
    return true;
  },

  /** The parcel he can climb into from where he is (the nearest within reach of his middle, not through a wall). */
  parcelFor(v) {
    const big = v.form === 'big';
    const f = lookDir(v.yaw);
    const x = v.x + f[0] * (big ? 0.8 : 0); const z = v.z + f[2] * (big ? 0.8 : 0);
    let best = null; let bd = PARCEL.reach + (big ? 0.8 : 0);
    for (const p of this.parcels.values()) {
      if (p.vi != null || p.hi) continue; // (another of him is in that one; or one of them is: ../gear.js)
      const d = Math.hypot(p.x - x, p.z - z);
      if (d < bd && this.M.los(this.map, [v.x, v.z], [p.x, p.z], this.blockRects)) { bd = d; best = p; }
    }
    return best;
  },

  placeParcels(v, now) {
    const M = this.M; const map = this.map;
    // (the old ones fold away: not one with another of him in it)
    const old = [...this.parcels.values()].filter((p) => p.vi == null && !p.hi).map((p) => p.id); // (nor one with one of them in it)
    if (old.length) { for (const id of old) this.parcels.delete(id); this.emit('parcelsGone', { ids: old, how: 'replaced' }); }
    const spots = [...this.parcels.values()].map((p) => ({ x: p.x, z: p.z, kept: true }));
    const total = PARCEL.n + (this.TR ? this.TR.addOf(v.up, 'v.parcels') : 0); // (more parcels: his upgrades, engine/tree.js)
    const solid = this.solid();
    const ex = map.exit;
    const ok = (x, z) => {
      if (x < 0.7 || z < 0.7 || x > map.W - 0.7 || z > map.D - 0.7 || M.blocked(map, x, z, 0.5, solid)) return false;
      if (spots.some((s) => Math.hypot(s.x - x, s.z - z) < 2.4)) return false;
      if (this.inPlay().some((h) => Math.hypot(h.p[0] - x, h.p[2] - z) < 2.2)) return false;
      if ([...this.items.values()].some((it) => Math.hypot(it.x - x, it.z - z) < 1)) return false;
      if (map.breakers.some((b) => Math.hypot(b.x - x, b.z - z) < 1.4) || (ex && Math.hypot(ex.x - x, ex.z - z) < 2)) return false;
      if (map.lift && this.carCell(M.cellOf(x), M.cellOf(z))) return false; // (not in the elevator, or in its way)
      if (map.vault && (Math.hypot(map.vault.x - x, map.vault.z - z) < 2.2 || map.vault.switches.some((b) => Math.hypot(b.x - x, b.z - z) < 1.4))) return false;
      return true;
    };
    const tryCell = (c, r) => {
      if (!M.inside(map, c, r) || this.blocks.has(M.cellId(map, c, r))) return false;
      for (let k = 0; k < 3; k++) {
        const sp = M.spotIn(map, c, r, Math.random, 0.6);
        if (ok(sp.x, sp.z)) { spots.push(sp); return true; }
      }
      return false;
    };
    const around = (x0, z0, lo, hi, want) => {
      const c0 = M.cellOf(x0); const r0 = M.cellOf(z0);
      const cells = [];
      for (let r = r0 - hi; r <= r0 + hi; r++) {
        for (let c = c0 - hi; c <= c0 + hi; c++) {
          const k = Math.max(Math.abs(c - c0), Math.abs(r - r0));
          if (k >= lo && k <= hi) cells.push([c, r]);
        }
      }
      let n = 0;
      for (const [c, r] of shuffle(cells)) {
        if (n >= want || spots.length >= total) break;
        if (tryCell(c, r)) n++;
      }
    };
    // one right in front of him (to climb into), a few more round him, a few round them, the rest anywhere
    const f = lookDir(v.yaw);
    const reach = v.form === 'big' ? 2.3 : 1.2;
    for (const [fw, side] of [[reach, 0], [reach, 0.9], [reach, -0.9], [-1.2, 0]]) {
      const x = v.x + f[0] * fw - f[2] * side; const z = v.z + f[2] * fw + f[0] * side;
      if (ok(x, z) && M.los(map, [v.x, v.z], [x, z], this.blockRects)) { spots.push({ x, z }); break; }
    }
    around(v.x, v.z, 0, 3, 4);
    for (const h of shuffle(this.aliveHiders())) { if (spots.length >= 9) break; around(h.p[0], h.p[2], 2, 4, 1); }
    for (let k = 0; k < 600 && spots.length < total; k++) tryCell(Math.floor(Math.random() * map.cols), Math.floor(Math.random() * map.rows));
    for (const sp of spots) {
      // ids that say nothing about which is which (or which came first)
      let id;
      if (sp.kept) continue;
      do id = `p${Math.random().toString(36).slice(2, 7)}`; while (this.parcels.has(id));
      this.parcels.set(id, { id, x: round2(sp.x), z: round2(sp.z), yaw: round2(Math.random() * Math.PI * 2), vi: null, scootAt: now + rand(4000, 14_000), scoot: null });
    }
    this.parcelsUntil = now + PARCEL.life;
    this.emit('parcels', { list: this.parcelList(false), until: this.parcelsUntil, vi: v.i });
    for (const o of this.playedVs()) this.emit('parcelsMine', { n: this.parcels.size, vi: v.i, list: this.parcelList(true) }, o.id);
    this.addFeed('📦', 'Parcels came down all over the level. Some of them are shaking.');
    for (const hb of this.hiderBots.values()) hb.checked = new Set();
    this.dirty = true;
  },

  /** Into a parcel: the browsers of anyone who could see him get to watch; everyone else just sees a parcel. */
  climbIn(v, p, now) {
    v.state = 'box';
    v.box = p.id;
    v.boxAt = now;
    v.lungeUntil = 0;
    p.vi = v.i;
    p.scoot = null;
    const msg = { id: p.id, x: round2(v.x), z: round2(v.z), yaw: round2(v.yaw), form: v.form, vi: v.i };
    for (const h of this.aliveHiders()) {
      if (h.bot || Math.hypot(h.p[0] - v.x, h.p[2] - v.z) > 26) continue;
      if (this.M.los(this.map, [h.p[0], h.p[2]], [v.x, v.z], this.blockRects)) this.emit('boxIn', msg, h.id);
    }
    this.tp(v, p.x, p.z);
    for (const o of this.playedVs()) this.emit('boxIn', { ...msg, mine: o === v, ours: true }, o.id);
    this.dirty = true;
  },

  /**
   * Out of the parcel he's in. how: 'quiet' (B), 'burst' (out at someone: in his true form, mouth first), 'shot',
   * 'opened', 'crushed', 'down' (knocked down in it), 'expired'.
   */
  climbOut(v, now, how, byId = null) {
    const p = this.parcels.get(v.box);
    if (p) this.parcels.delete(p.id);
    v.box = null;
    v.state = 'hunt';
    this.parcelsDirty = true;
    let prey = null;
    if (how === 'burst') {
      if (v.form !== 'big') {
        v.form = 'big'; // (growing never waits)
        v.cds.form = now + FORM.shrinkCd;
        if (v.id && !v.bot) this.emit('cds', { cds: v.cds, vi: v.i }, v.id);
        this.roomFor(v);
      }
      let bd = 4.5;
      for (const h of this.aliveHiders()) {
        const d = Math.hypot(h.p[0] - v.x, h.p[2] - v.z);
        if (d < bd) { bd = d; prey = h; }
      }
      if (prey) v.yaw = round2(Math.atan2(-(prey.p[0] - v.x), -(prey.p[2] - v.z)));
      v.lungeUntil = now + 700;
    } else if (how === 'shot' || how === 'opened' || how === 'crushed') {
      // caught: he comes out flinching, and it's a moment before he can take anyone
      v.flinchUntil = Math.max(v.flinchUntil, now + 1200);
      v.grabCd = Math.max(v.grabCd, now + 1400);
    }
    this.emit('boxOut', { id: p ? p.id : null, how, by: byId, x: round2(v.x), z: round2(v.z), yaw: round2(v.yaw), form: v.form, vi: v.i });
    if (prey && this.tryGrab(v, prey.id, now, true) && v.victim === prey.id) this.vCount(v, 'ambush'); // (missions)
    if (v.bot) this.botOf(v).repath();
    this.dirty = true;
  },

  /** A hider opens a parcel (E). An empty one: a jack-in-the-box (and he hears where). His: he's caught. */
  openParcel(h, id, now) {
    const p = this.parcels.get(id);
    if (!p || h.status !== 'alive') return false;
    if (Math.hypot(h.p[0] - p.x, h.p[2] - p.z) > PARCEL.open || !this.M.los(this.map, [h.p[0], h.p[2]], [p.x, p.z], this.blockRects)) return false;
    const o = p.hi ? this.hiders.get(p.hi) : null;
    if (o && o !== h) { this.hiderBoxOut(o, now, 'friend'); this.emitHiders('boxOpened', { id, by: h.id, him: false, friend: o.id }); return true; } // (one of them in it: out they come: ../gear.js)
    h.stats.parcels = (h.stats.parcels || 0) + 1;
    const v = p.vi != null ? this.vs[p.vi] : null;
    if (v && v.state === 'box') {
      this.emit('boxOpened', { id, by: h.id, him: true, vi: v.i });
      this.addFeed('📦', `${this.nameOf(h.id)} opened a parcel, and ${this.vName(v)} was in it`);
      this.addFear(h, 22, now);
      this.climbOut(v, now, 'opened', h.id);
      return true;
    }
    this.parcels.delete(id);
    this.parcelsDirty = true;
    this.emit('boxOpened', { id, by: h.id, him: false });
    this.addFear(h, 8, now);
    if (this.phase === 'hunt') this.alert('parcel', p.x, p.z, 1.5, `${this.nameOf(h.id)} opened one of your parcels`, h.id);
    return true;
  },

  /** An empty parcel gone (shot, blown up, crushed). */
  parcelGone(id, how, byId = null) {
    if (!this.parcels.delete(id)) return;
    this.parcelsDirty = true;
    this.emit('parcelGone', { id, how, by: byId });
  },

  /** Parcels caught in something (a collapse, an orbital strike): the empty ones are gone; his, he's out of. */
  parcelsHit(x, z, rad, how, byId = null, now = Date.now()) {
    for (const p of [...this.parcels.values()]) {
      if (Math.hypot(p.x - x, p.z - z) >= rad) continue;
      const v = p.vi != null ? this.vs[p.vi] : null;
      const o = p.hi ? this.hiders.get(p.hi) : null;
      if (v && v.state === 'box') this.climbOut(v, now, how, byId);
      else { if (o) this.hiderBoxOut(o, now, how); this.parcelGone(p.id, how, byId); }
    }
  },

  updateParcels(now, dt) {
    if (!this.parcels.size) return;
    const M = this.M; const map = this.map;
    if (now >= this.parcelsUntil) {
      // they fold away (him too, if he's still in one)
      for (const v of this.vs) if (v.state === 'box') this.climbOut(v, now, 'expired');
      for (const h of this.hiders.values()) if (h.gs && h.gs.box) this.hiderBoxOut(h, now, 'quiet'); // (one of them in one: out beside it)
      const ids = [...this.parcels.keys()];
      this.parcels.clear();
      this.parcelsDirty = true;
      this.emit('parcelsGone', { ids, how: 'expired' });
      for (const v of this.playedVs()) this.emit('abilityFail', { k: 'boxes', why: 'Your parcels folded away.' }, v.id);
      return;
    }
    let solid = null;
    for (const p of this.parcels.values()) {
      if (p.hi) {
        // (one of them in it: it stays put while they're in it: ../gear.js)
        const o = this.hiders.get(p.hi);
        if (!o || !o.gs || o.gs.box !== p.id) p.hi = null;
        continue;
      }
      if (p.vi != null) {
        const v = this.vs[p.vi];
        if (!v || v.state !== 'box' || v.box !== p.id) { p.vi = null; continue; } // (he's out of it)
        // the one he's in goes where he goes
        if (Math.abs(p.x - v.x) > 0.004 || Math.abs(p.z - v.z) > 0.004) { p.x = round2(v.x); p.z = round2(v.z); this.parcelsDirty = true; }
        continue;
      }
      // the empty ones shuffle along a little now and then (so one moving doesn't mean it's him)
      if (p.scoot) {
        const dx = p.scoot.x - p.x; const dz = p.scoot.z - p.z; const d = Math.hypot(dx, dz);
        const step = PARCEL.creep * dt;
        if (d <= step) { p.x = p.scoot.x; p.z = p.scoot.z; p.scoot = null; } else { p.x = round2(p.x + (dx / d) * step); p.z = round2(p.z + (dz / d) * step); }
        this.parcelsDirty = true;
      } else if (now >= p.scootAt) {
        p.scootAt = now + rand(5000, 16_000);
        if (Math.random() < 0.6) {
          const a = Math.random() * Math.PI * 2; const d = rand(0.35, 1.1);
          const x = p.x + Math.cos(a) * d; const z = p.z + Math.sin(a) * d;
          solid = solid || this.solid();
          if (!M.blocked(map, x, z, 0.42, solid) && M.los(map, [p.x, p.z], [x, z], this.blockRects)
            && this.inPlay().every((h) => Math.hypot(h.p[0] - x, h.p[2] - z) > 1.2)) p.scoot = { x: round2(x), z: round2(z) };
        }
      }
    }
  },

  /** The parcels for the browsers: never which one he's in (except for the Veritys). Ordered by id: by nothing. */
  parcelList(forVerity) {
    return [...this.parcels.values()].sort((a, b) => (a.id < b.id ? -1 : 1))
      .map((p) => ({ id: p.id, x: round2(p.x), z: round2(p.z), yaw: p.yaw, ...(forVerity && p.vi != null ? { mine: true, vi: p.vi } : {}) }));
  },

  parcelSnap() {
    return [...this.parcels.values()].sort((a, b) => (a.id < b.id ? -1 : 1)).map((p) => [p.id, round2(p.x), round2(p.z), p.yaw]);
  },
};

module.exports = { FormsMixin, FORM, PARCEL, FROM_BOX, NOT_BALL };
