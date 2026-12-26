'use strict';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const round2 = (n) => Math.round(n * 100) / 100;
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const lookDir = (yaw, pitch = 0) => [-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)];
const finite = (...v) => v.every((n) => typeof n === 'number' && Number.isFinite(n));
/** How far point p is from the segment a–b (3D). */
const segDist3 = (p, a, b) => {
  const ab = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]; const ap = [p[0] - a[0], p[1] - a[1], p[2] - a[2]];
  const L = ab[0] * ab[0] + ab[1] * ab[1] + ab[2] * ab[2];
  const t = L > 0 ? clamp((ap[0] * ab[0] + ap[1] * ab[1] + ap[2] * ab[2]) / L, 0, 1) : 0;
  return Math.hypot(ap[0] - ab[0] * t, ap[1] - ab[1] * t, ap[2] - ab[2] * t);
};

const GearMixin = {
  gearInit() {
    this.flashes = new Map(); // flashbangs in the air or on the floor: id → { id, by, x, z, y, land, at }
    this.lightsUp = null; // the laptop put every light on: { at, until, by }
    this.found = null; // the laptop showed them where things are: { kind: 'parts' | 'switches', until }
    this.hackedBy = null; // who's hacked this floor (GEAR.hacker.team: one hack a floor between them)
    this.noisy = new Map(); // noisemakers thrown or playing: id → { id, by, x, z, land, start, end, next }
    this.snows = new Map(); // snowballs in the air: id → { id, by, pts (every step), t0, k }
  },

  /** What someone brings: what they picked in the armory (if it's theirs); a bot, one at random (or the test's). */
  gearFor(id) {
    const GR = this.GR;
    const p = this.player(id);
    if (!p) return GR.DEFAULT_GEAR;
    if (p.isBot) {
      const s = this.settings.botGear; // (tests and the sims: one for every bot, 'none', or 'random')
      if (GR.GEAR[s]) return s;
      return pick(GR.BOT_GEAR);
    }
    const wallet = this.room.manager && this.room.manager.wallet;
    if (!wallet) return GR.DEFAULT_GEAR;
    const want = wallet.equipped(id, 'runfromverity', 'ability');
    if (want && GR.EARNED_GEAR.includes(want) && GR.GEAR[want].season && this.season !== GR.GEAR[want].season) return GR.DEFAULT_GEAR; // (the advent's snowballs: winter only, like the hat)
    if (want && GR.EARNED_GEAR.includes(want)) return wallet.held(id, 'runfromverity', want, p.staff) ? want : GR.DEFAULT_GEAR; // (door 12 unlocks it: a day pass alone doesn't; staff and Dev mode do)
    return want && GR.GEAR[want] && wallet.owns(id, 'runfromverity', want, p.staff) ? want : GR.DEFAULT_GEAR;
  },

  /**
   * Someone's ability as it is for them: gear.js's numbers with their upgrades on (engine/tree.js: more charges,
   * shorter cooldowns, longer effects; bots have none). id: theirs, unless another.
   */
  gearDef(h, id = h.gear) {
    const g = this.GR.gearOf(id);
    if (!h || !h.up || !Object.keys(h.up).length) return g;
    return (h.gd ||= {})[g.id] || (h.gd[g.id] = this.TR.gearWith(g, h.up));
  },

  /** A fresh state for it (h: whose, for their upgrades): everything charged, nothing on. */
  freshGear(id, h = null) {
    const n = id === 'snowball' ? this.snowsLeft(h) : (h ? this.gearDef(h, id) : this.GR.gearOf(id)).n || null;
    return { n, cd: 0, on: id === 'tracker', at: 0, until: 0, box: null, hack: null, rush: 0, crash: 0 }; // (the tracker starts switched on)
  },

  giveGear(h, id, quiet = false) {
    const was = h.gs ? h.gear : null;
    if (h.gs) { this.endGear(h, 'swap'); }
    h.gear = this.GR.GEAR[id] ? id : this.GR.DEFAULT_GEAR;
    h.snowCannon = h.gear === 'snowball' && !h.bot && this.ownsCannon(h.id); // (the Snow Cannon: owned, this round)
    h.snowOut = false;
    h.gs = this.freshGear(h.gear, h);
    // (the Barricade Kit takes up room: a block fewer; swapping off it gives it back)
    const BK = this.gearDef(h, 'barricade'); const EX = this.gearDef(h, 'excess'); // (their upgrades on: engine/tree.js)
    // (Bullet Excess: fewer spare rounds to start with, if it costs that: arm in index.js too)
    if (was !== 'excess' && h.gear === 'excess') h.reserve = Math.round(h.reserve * EX.start);
    else if (was === 'excess' && h.gear !== 'excess') h.reserve = Math.round(h.reserve / EX.start);
    if (was === 'barricade' && h.gear !== 'barricade') h.blocks += BK.fewer;
    else if (was !== 'barricade' && h.gear === 'barricade') h.blocks = Math.max(0, h.blocks - BK.fewer);
    if (quiet) return;
    this.dirty = true;
    this.emitHiders('gearSet', { id: h.id, gear: h.gear });
    if (!h.bot) this.emit('mine', this.mine(h), h.id);
  },

  /** Whatever it's doing stops (swapped, eaten, a new floor): out of a parcel, the shield down, the laptop shut. */
  endGear(h, why) {
    const S = h.gs;
    if (!S) return;
    if (S.box) this.hiderBoxOut(h, Date.now(), 'quiet');
    if (S.hack) this.stopHack(h, false, why);
    if (h.gear !== 'tracker') S.on = false; // (the tracker's switch is theirs)
    S.until = 0;
    S.rush = 0; S.crash = 0;
  },

  /** Up a floor: per-floor charges back (a new shield, the laptop, invisibility); flashbangs left go up with them. */
  gearFloor(h) {
    if (!h.gs) return;
    const g = this.GR.gearOf(h.gear);
    const on = (h.gear === 'nvg' || h.gear === 'tracker') && h.gs.on; // (your goggles stay on; the tracker stays as it was)
    this.endGear(h, 'floor');
    const n = g.per === 'run' ? h.gs.n : this.gearDef(h).n || null;
    h.gs = { ...this.freshGear(h.gear, h), n, on };
  },

  /** Theirs, for their own browser ('mine'). */
  gearMine(h) {
    const S = h.gs || {};
    return { id: h.gear || 'none', ...(h.snowCannon ? { can: 1 } : {}), ...(h.snowOut ? { out: 1 } : {}), n: S.n, cd: S.cd || 0, on: Boolean(S.on), until: S.until || 0, box: S.box || null, hack: S.hack ? S.hack.at : 0, ...(S.rush ? { rush: S.rush, crash: S.crash } : {}) };
  },

  /** What everyone sees of it on them (hiderSnap 'gf'): 1 goggles on, 2 shield up, 8 invisible, 16 in a parcel, 32 the laptop open, 64 on adrenaline (rushing). */
  gearFlags(h, now = Date.now()) {
    const S = h.gs;
    if (!S || h.status !== 'alive') return 0;
    return (h.gear === 'nvg' && S.on ? 1 : 0) | (h.gear === 'shield' && S.on ? 2 : 0) | (now < S.until ? 8 : 0) | (S.box ? 16 : 0) | (S.hack ? 32 : 0) | (now < (S.rush || 0) ? 64 : 0);
  },

  /** To everyone but the Veritys (what they shouldn't know: who's in a parcel, who's gone invisible…). */
  emitHiders(type, payload) {
    for (const pl of this.room.players) if (!this.verityOf(pl.id)) this.emit(type, payload, pl.id);
  },

  /** A sound at (x, z): every hider's browser, and only the Veritys within r of it (a far one mustn't learn where). */
  emitHeard(type, payload, x, z, r) {
    for (const pl of this.room.players) {
      const v = this.verityOf(pl.id);
      if (!v || Math.hypot(v.x - x, v.z - z) <= r) this.emit(type, payload, pl.id);
    }
  },

  gearIs(h, id) { return Boolean(h && h.gear === id && h.gs); },
  /** × how fast their jobs go (the Toolkit): breakers, fixes, switches, the vault's door, prying, fitting. */
  workMul(h) { return this.gearIs(h, 'toolkit') ? this.gearDef(h).mul : 1; },
  /** × how long bringing someone back takes them (the Med Kit). */
  reviveMul(h) { return this.gearIs(h, 'medkit') ? this.gearDef(h).revive : 1; },
  /** On adrenaline (rush), or crashing after it (crash)? */
  stimState(h, now = Date.now()) { const S = h.gs; if (!S || h.gear !== 'stim') return null; return now < S.rush ? 'rush' : now < S.crash ? 'crash' : null; },
  invisible(h, now = Date.now()) { return Boolean(h.gs && now < h.gs.until); },
  boxed(h) { return Boolean(h.gs && h.gs.box); },
  shieldUp(h, now = Date.now()) { const S = h.gs; return Boolean(h.gear === 'shield' && S && S.on && S.n > 0 && now - S.at >= this.gearDef(h, 'shield').raise); },

  /**
   * Is this hider hidden from that Verity (v: null for "any of him")? In a parcel, or invisible and not right by him;
   * not while his Sense shows them.
   */
  hiddenFrom(h, v = null, now = Date.now()) {
    if (h.status !== 'alive' || now < h.revealedUntil) return false;
    if (this.boxed(h)) return true;
    if (!this.invisible(h, now)) return false;
    if (!v) return true;
    return Math.hypot(h.p[0] - v.x, h.p[2] - v.z) > this.gearDef(h, 'invis').shimmer;
  },

  /** Can this hider use their ability right now? (Why not, for their screen.) */
  gearWhyNot(h, now) {
    if (h.status !== 'alive') return 'You\'re out.';
    if (now < h.dazedUntil || h.knock) return 'Not while you\'re knocked silly.';
    if (now < h.terrorUntil) return 'Not while he\'s in your head.';
    return null;
  },

  // ------------------------------------------------------------- the key
  /** The 'gear' action: k 'use' (the ability key), 'nv' (the goggles' key: on), 'hack' (the laptop: on/done/pick). */
  gearAction(h, p, now) {
    const GR = this.GR;
    if (!h.gs || h.gear === 'none') return;
    const k = String(p.k || 'use');
    if (k === 'nv') { if (h.gear === 'nvg') this.nightVision(h, Boolean(p.on)); return; }
    if (k === 'hack') { this.hackAction(h, p, now); return; }
    const nope = (text) => { if (!h.bot) this.emit('gearNope', { text }, h.id); return false; };
    if (h.gear === 'medkit') return this.medkitUp(h, now); // (it's for when you're knocked flat)
    if (h.gear === 'tracker') return this.trackerSwitch(h, !h.gs.on); // (on and off, whatever's happening)
    const why = this.gearWhyNot(h, now);
    if (why && !(h.gear === 'shield' && h.gs.on)) return nope(why); // (you can always lower it)
    switch (h.gear) {
      case 'reload': return this.quickReload(h, now) || false;
      case 'nvg': return this.nightVision(h, !h.gs.on);
      case 'shield': return this.raiseShield(h, !h.gs.on, now);
      case 'flashbang': return this.throwFlash(h, p.d, now);
      case 'parcels': return h.gs.box ? this.hiderBoxOut(h, now, 'quiet') : this.hiderBoxIn(h, now);
      case 'invis': return this.goInvisible(h, now);
      case 'hacker': return this.startHack(h, now);
      case 'decoy': return this.throwDecoy(h, p.d, now);
      case 'stim': return this.takeStim(h, now);
      case 'snowball': return p.k === 'throw' ? this.throwSnow(h, p.d, now) : this.snowOutNow(h, true, now);
      default: return nope(`${GR.gearOf(h.gear).name} works by itself.`);
    }
  },

  /** Tell their browser how it is (and everyone else what they can see of it). */
  gearSync(h) {
    this.dirty = true;
    if (!h.bot) this.emit('gear', this.gearMine(h), h.id);
  },

  // ------------------------------------------------------------ quick reload
  quickReload(h, now) {
    const g = this.gunFor(h); // (their magazine, upgrades and all: engine/tree.js)
    const S = h.gs;
    const nope = (text) => { if (!h.bot) this.emit('gearNope', { text }, h.id); return false; };
    if (now < S.cd) return nope(`Not yet: ${Math.ceil((S.cd - now) / 1000)} s.`);
    if (g.mag == null) return nope("Your gun doesn't use ammo.");
    if (h.ammo >= g.mag) return nope("It's full.");
    if (h.reserve <= 0) return nope('No spare rounds.');
    const take = Math.min(g.mag - h.ammo, h.reserve);
    h.ammo += take; h.reserve -= take;
    this.refill(h, take); // (unlimited ammo: ./events.js)
    h.reloadUntil = 0;
    S.cd = now + this.gearDef(h).cd; // (sooner, upgraded: engine/tree.js)
    this.emit('quickReload', { id: h.id, gun: g.id });
    this.emit('ammo', { ammo: h.ammo, reserve: h.reserve, reloading: 0 }, h.id);
    this.gearSync(h);
    return true;
  },

  // ----------------------------------------------------------- night vision
  nightVision(h, on) {
    if (h.gear !== 'nvg' || h.status !== 'alive') return false;
    if (h.gs.on === on) return true;
    h.gs.on = on;
    this.gearSync(h);
    return true;
  },

  // ------------------------------------------------------------------ shield
  raiseShield(h, up, now) {
    const S = h.gs;
    if (up && S.n <= 0) { if (!h.bot) this.emit('gearNope', { text: 'Your shield broke. You get a new one on the next floor.' }, h.id); return false; }
    if (up && S.box) return false;
    if (S.on === up) return true;
    S.on = up;
    S.at = now;
    if (up) { h.reloadUntil = 0; this.stopHold(h); } // (both hands on it)
    this.emit('shield', { id: h.id, up });
    this.gearSync(h);
    return true;
  },

  /** His swat knocks it out of the way (down, not broken). */
  shieldKnocked(h) {
    if (h.gear !== 'shield' || !h.gs.on) return;
    h.gs.on = false;
    this.emit('shield', { id: h.id, up: false, knocked: true });
    this.gearSync(h);
  },

  /**
   * He tried to take them (tryGrab: everything else said yes) and the shield's up: it breaks instead. He's thrown back
   * and stunned; they get away. Returns true if it did.
   */
  shieldGrab(v, h, now) {
    if (!this.shieldUp(h, now)) return false;
    const A = this.gearDef(h, 'shield'); const M = this.M;
    const S = h.gs;
    S.n = 0; S.on = false;
    h.invulnUntil = Math.max(h.invulnUntil, now + A.safe);
    h.dazedUntil = Math.max(h.dazedUntil, now + A.jolt); // (it knocks the wind out of them too)
    h.stats.shields = (h.stats.shields || 0) + 1;
    // thrown back, away from them (sliding along walls), and stunned
    let dx = v.x - h.p[0]; let dz = v.z - h.p[2];
    const d = Math.hypot(dx, dz) || 1; dx /= d; dz /= d;
    const [x, z] = this.vtype(v).walls ? [clamp(v.x + dx * A.push, 0.5, this.map.W - 0.5), clamp(v.z + dz * A.push, 0.5, this.map.D - 0.5)] : M.slide(this.map, v.x, v.z, dx * A.push, dz * A.push, M.VERITY_R, this.solid());
    this.tp(v, x, z);
    v.stunUntil = now + A.stun;
    v.flinchUntil = Math.max(v.flinchUntil, now + A.stun);
    v.lungeUntil = 0;
    v.grabCd = Math.max(v.grabCd, now + A.stun + 300);
    this.emit('shieldBreak', { id: h.id, vi: v.i, x: round2(h.p[0]), z: round2(h.p[2]), to: [round2(x), round2(z)], until: v.stunUntil });
    this.addFeed('🛡️', `${this.nameOf(h.id)}'s shield took ${this.vName(v)}'s grab`);
    if (v.bot) this.botOf(v).repath();
    this.gearSync(h);
    return true;
  },

  /** Obesity lands on them with it up: it breaks, and they live (dazed). Returns true if it saved them. */
  shieldCrush(h, now) {
    if (!this.shieldUp(h, now)) return false;
    const A = this.gearDef(h, 'shield');
    h.gs.n = 0; h.gs.on = false;
    h.dazedUntil = Math.max(h.dazedUntil, now + A.dazed);
    h.invulnUntil = Math.max(h.invulnUntil, now + A.safe);
    this.emit('shieldBreak', { id: h.id, vi: null, x: round2(h.p[0]), z: round2(h.p[2]), crushed: true });
    this.emit('dazed', { until: h.dazedUntil, k: 0.8 }, h.id);
    this.addFeed('🛡️', `${this.nameOf(h.id)}'s shield took the landing`);
    this.gearSync(h);
    return true;
  },

  // ---------------------------------------------------------------- invisible
  goInvisible(h, now) {
    const A = this.gearDef(h, 'invis'); const S = h.gs;
    if (S.n <= 0) { if (!h.bot) this.emit('gearNope', { text: 'Used on this floor. Again on the next one.' }, h.id); return false; }
    if (S.box) return false;
    S.n = 0;
    S.until = now + A.ms;
    this.emitHiders('invis', { id: h.id, on: true, until: S.until });
    for (const v of this.vs) if (v.bot) this.botOf(v).lost(h.id); // (gone from in front of him)
    this.gearSync(h);
    return true;
  },

  /** It's over early (shot, threw something, grabbed). */
  endInvis(h, why) {
    if (!this.invisible(h)) return;
    h.gs.until = 0;
    this.emitHiders('invis', { id: h.id, on: false, why });
    this.gearSync(h);
  },

  // --------------------------------------------------------------- flashbangs
  throwFlash(h, d, now) {
    const A = this.gearDef(h, 'flashbang'); const M = this.M; const S = h.gs;
    const nope = (text) => { if (!h.bot) this.emit('gearNope', { text }, h.id); return false; };
    if (S.n <= 0) return nope('No flashbangs left.');
    if (now < S.cd || S.box) return false;
    if (!Array.isArray(d) || !finite(d[0], d[1], d[2])) return false;
    const len = Math.hypot(d[0], d[1], d[2]);
    if (!(len > 0.5)) return false;
    const dir = [d[0] / len, d[1] / len, d[2] / len];
    const eye = [h.p[0] + dir[0] * 0.3, (h.f & 2 ? M.CROUCH_EYE : M.EYE) - 0.3, h.p[2] + dir[2] * 0.3];
    const fl = this.tntFlight(eye, dir, A.speed);
    S.n--;
    S.cd = now + A.cd;
    this.endInvis(h, 'threw');
    this.stopHold(h); this.stopRevive(h);
    const f = { id: `f${++this.seq}`, by: h.id, x: fl.x, z: fl.z, land: now + Math.round(fl.ms), at: now + Math.max(A.fuse, Math.round(fl.ms) + 300) };
    this.flashes.set(f.id, f);
    this.emit('flashbang', { ...f, pts: fl.pts, from: eye.map(round2) });
    this.addFeed('🌟', `${this.nameOf(h.id)} threw a flashbang`);
    this.gearSync(h);
    return true;
  },

  /** How much of the flash at (x, y, z) reaches eyes at `eye` looking along `look` (unit): 0, 0.5 (close) or 1. */
  flashK(x, y, z, eye, look, A = this.GR.GEAR.flashbang) {
    const M = this.M;
    const dx = x - eye[0]; const dy = y - eye[1]; const dz = z - eye[2];
    const d = Math.hypot(dx, dy, dz);
    if (d > A.radius) return 0;
    if (d > 0.4 && !M.los(this.map, [eye[0], eye[2]], [x, z], this.blockRects)) return 0;
    const facing = d < 0.4 || (dx * look[0] + dy * look[1] + dz * look[2]) / d >= A.face;
    if (facing) return 1;
    return d < A.near ? 0.5 : 0;
  },

  /** It goes off: everyone looking at it goes white (him longer than them). */
  flashBoom(f, now) {
    const A = this.gearDef(this.hiders.get(f.by) || null, 'flashbang'); const M = this.M; // (the thrower's: brighter, bigger: engine/tree.js)
    const y = 0.25;
    const blinded = [];
    for (const h of this.aliveHiders()) {
      if (this.boxed(h)) continue; // (in a parcel: in the dark)
      const eye = [h.p[0], (h.f & 2 ? M.CROUCH_EYE : M.EYE), h.p[2]];
      const k = this.flashK(f.x, y, f.z, eye, lookDir(h.r[0], h.r[1]), A);
      if (!k) continue;
      const until = now + Math.round(A.hider * k);
      h.blindUntil = Math.max(h.blindUntil || 0, until);
      this.stopHold(h); this.stopRevive(h);
      if (h.gs && h.gs.hack) this.stopHack(h, true, 'blind');
      this.addFear(h, 15 * k, now);
      blinded.push(h.id);
      if (!h.bot) this.emit('blind', { until: h.blindUntil, k, fade: A.fade, x: f.x, z: f.z }, h.id);
    }
    const vs = [];
    for (const v of this.vs) {
      if (!this.verityPresent(v) || v.state === 'down') continue; // (in a parcel, down, gone: nothing to see with)
      const eye = this.eyesOf(v);
      const look = v.bot ? lookDir(v.yaw, 0) : lookDir(v.yaw, v.pitch || 0);
      const k = this.flashK(f.x, y, f.z, eye, look, A);
      if (!k) continue;
      const until = now + Math.round(A.verity * k);
      v.blindUntil = Math.max(v.blindUntil || 0, until);
      vs.push(v.i);
      if (v.bot) this.botOf(v).blind(v.blindUntil, now);
      else if (v.id) this.emit('blind', { until: v.blindUntil, k, fade: A.fade, x: f.x, z: f.z, vi: v.i }, v.id);
    }
    const by = this.hiders.get(f.by);
    if (by && vs.length) by.stats.flashed = (by.stats.flashed || 0) + vs.length;
    if (vs.length) this.addFeed('🌟', `${this.nameOf(f.by)} blinded ${vs.length > 1 ? `${vs.length} of him` : this.vName(this.vs[vs[0]])}`);
    this.emit('flashBoom', { id: f.id, by: f.by, x: f.x, z: f.z, blinded, vs });
    // (it's a bang: he hears where it went off, not who threw it)
    if (this.phase === 'hunt') this.alert('flashbang', f.x, f.z, 1.5, 'A flashbang went off');
    for (const hb of this.hiderBots.values()) if (hb.h && Math.hypot(hb.h.p[0] - f.x, hb.h.p[2] - f.z) < 20) hb.heard('shot', [f.x, 0, f.z], f.by);
    this.dirty = true;
  },

  // --------------------------------------------------------------- snowballs
  /**
   * Their snowballs as they are for them: 15 a round, or, with the ❄️ Snow Cannon (the Winter branch's $10,000 upgrade,
   * wallet.owns: so staff, Dev mode and a day pass too), a gun of it: 30 a round, held down to fire. Bots: plain ones.
   */
  snowDef(h) {
    const A = this.gearDef(h, 'snowball');
    return h && h.snowCannon ? { ...A, ...A.cannon, cannon: true } : { ...A, cannon: false }; // (cannon: GEAR's holds the cannon's numbers; here, whether it is one)
  },

  /** Does this player own the Snow Cannon (the server's word, every round)? */
  ownsCannon(id) {
    const p = this.player(id);
    const wallet = this.room.manager && this.room.manager.wallet;
    return Boolean(p && !p.isBot && wallet && wallet.owns(id, 'runfromverity', 'snowcannon', p.staff));
  },

  /** A full round's worth (15, or 30 with the cannon): every round starts with them, nothing carries over. */
  snowsLeft(h) {
    if (!h) return 0;
    return this.snowDef(h).n;
  },

  /**
   * The way a snowball goes from eye along dir: a fast, flat lob that stops at the first wall, block, the floor or the
   * ceiling (it bursts; no bounce). Every step (for the hit test as it flies), the time with each: [x, y, z, t].
   */
  snowFlight(eye, dir, A) {
    const map = this.map; const solid = this.solid(); const M = this.M;
    const p = eye.slice();
    const v = [dir[0] * A.speed, dir[1] * A.speed + 1.2, dir[2] * A.speed];
    const pts = [[p[0], p[1], p[2], 0]];
    const dt = 0.01;
    const wall = (x, z) => M.blocked(map, x, z, 0.06, solid) || x < 0.1 || z < 0.1 || x > map.W - 0.1 || z > map.D - 0.1;
    for (let k = 1; k <= 250; k++) {
      v[1] -= 9.8 * dt;
      const nx = p[0] + v[0] * dt; const ny = p[1] + v[1] * dt; const nz = p[2] + v[2] * dt;
      if (wall(nx, nz) || ny < 0.05 || ny > M.CEIL - 0.05) { pts.push([p[0], clamp(ny, 0.05, M.CEIL - 0.05), p[2], k * dt]); break; }
      p[0] = nx; p[1] = ny; p[2] = nz;
      pts.push([p[0], p[1], p[2], k * dt]);
    }
    return pts;
  },

  /** Snowballs (or the cannon) in their hand, or put away (the main weapon back exactly as it was). */
  snowOutNow(h, on, now = Date.now()) {
    on = Boolean(on) && h.gear === 'snowball' && h.status === 'alive';
    if (Boolean(h.snowOut) === on) return on;
    if (on && h.onSec) this.holster(h); // (the sidearm away: it's the snow in your hand now)
    if (on) { h.reloadUntil = 0; if (h.acc) { if (h.acc.st === 'burst') this.accelEndBurst(h, now, 'swap'); h.acc = null; } if (h.flame && h.flame.on) this.flameOff(h, now, 'swap'); }
    h.snowOut = on;
    h.drawUntil = now + (on ? 350 : this.G.DRAW_MS);
    this.emit('snowOut', { id: h.id, on: on ? 1 : 0, can: h.snowCannon ? 1 : 0 });
    if (!h.bot) this.emit('mine', this.mine(h), h.id);
    this.dirty = true;
    return on;
  },

  throwSnow(h, d, now) {
    const A = this.snowDef(h); const M = this.M; const S = h.gs;
    const nope = (text) => { if (!h.bot) this.emit('gearNope', { text }, h.id); return false; };
    if (!h.snowOut || h.status !== 'alive') return false; // (it has to be in their hand: the ability key)
    if (now < (h.drawUntil || 0)) return false;
    if (!(S.n > 0)) { this.gearSync(h); return nope(`No snowballs left this round: ${A.n} more next round.`); }
    if (now < S.cd || S.box) return false;
    if (!Array.isArray(d) || !finite(d[0], d[1], d[2])) return false;
    const len = Math.hypot(d[0], d[1], d[2]);
    if (!(len > 0.5)) return false;
    const dir = [d[0] / len, d[1] / len, d[2] / len];
    const eye = [h.p[0] + dir[0] * 0.3, (h.f & 2 ? M.CROUCH_EYE : M.EYE) - 0.15, h.p[2] + dir[2] * 0.3];
    const pts = this.snowFlight(eye, dir, A);
    S.n--;
    S.cd = now + A.cd;
    this.endInvis(h, 'threw');
    this.stopHold(h); this.stopRevive(h);
    const s = { id: `s${++this.seq}`, by: h.id, pts, t0: now, k: 0 };
    this.snows.set(s.id, s);
    const show = pts.filter((q, i) => i % 4 === 0 || i === pts.length - 1).map((q) => [round2(q[0]), round2(q[1]), round2(q[2]), round2(q[3])]);
    const o = [round2(eye[0] + dir[0] * 0.5), round2(eye[1] + dir[1] * 0.5), round2(eye[2] + dir[2] * 0.5)];
    this.emit('snowball', { id: s.id, by: h.id, at: now, pts: show, ...(A.cannon ? { can: 1, o, d: dir.map(round2) } : {}) });
    if (A.cannon) this.snowBurst(h, o, dir, A.slow, now);
    h.stats.snowballs = (h.stats.snowballs || 0) + 1;
    this.gearSync(h);
    return true;
  },

  /**
   * The cannon's burst: everyone (not the shooter) within S.r m of its muzzle o, inside the cone along dir, with no wall
   * between, is slowed to S.k for S.ms (a new shot starts it again; it never goes deeper). Verity bots: typeSpeed (index.js).
   */
  snowBurst(h, o, dir, S, now) {
    const M = this.M; const map = this.map;
    const inBurst = (x, y, z) => {
      const v = [x - o[0], y - o[1], z - o[2]]; const d = Math.hypot(v[0], v[1], v[2]);
      if (d > S.r) return false;
      if (d > 0.35 && (v[0] * dir[0] + v[1] * dir[1] + v[2] * dir[2]) / d < S.cos) return false;
      return M.los(map, [o[0], o[2]], [x, z], this.blockRects);
    };
    const until = now + S.ms;
    for (const o2 of this.aliveHiders()) {
      if (o2 === h || !inBurst(o2.p[0], 1.0, o2.p[2])) continue;
      o2.slowUntil = until;
      this.emit('slowed', { id: o2.id, until, k: S.k });
    }
    for (const v of this.vs) {
      if (!this.verityPresent(v) || !inBurst(v.x, 1.0, v.z)) continue;
      v.slowUntil = until;
      this.emit('slowed', { vi: v.i, ...(v.id ? { id: v.id } : {}), until, k: S.k });
    }
  },

  /** Can a snowball hit this one of him (the flashbang's rule: there, and not down)? */
  snowable(v) { return this.verityPresent(v) && v.state !== 'down'; },

  /** A snowball's flight up to now: it hits the first of him in its way (head or body), or bursts where it stops. */
  snowStep(s, now) {
    const A = this.snowDef(this.hiders.get(s.by) || null);
    const t = (now - s.t0) / 1000;
    const vs = this.vs.filter((v) => this.snowable(v));
    const parts = vs.map((v) => [v, this.parts(v)]);
    while (s.k < s.pts.length - 1 && s.pts[s.k + 1][3] <= t) {
      s.k++;
      const q = s.pts[s.k];
      for (const [v, ps] of parts) {
        for (const [a, b, r, kind] of ps) {
          if (segDist3(q, a, b) > r + A.r) continue;
          this.snows.delete(s.id);
          this.snowHit(v, s, kind === 'head', q, now, A);
          return;
        }
      }
    }
    if (s.k >= s.pts.length - 1) {
      this.snows.delete(s.id);
      const q = s.pts[s.pts.length - 1];
      this.emit('snowSplat', { id: s.id, x: round2(q[0]), y: round2(q[1]), z: round2(q[2]) });
    }
  },

  /** It got him: snow in his face for A.ms (a second one starts the 4 s again; it never stacks). No damage. */
  snowHit(v, s, head, q, now, A) {
    v.snowUntil = now + A.ms;
    if (v.bot) this.botOf(v).snowed(v.snowUntil, A.sight, now);
    else if (v.id) this.emit('snowed', { until: v.snowUntil, ms: A.ms, head, vi: v.i }, v.id);
    const by = this.hiders.get(s.by);
    if (by) by.stats.snowHits = (by.stats.snowHits || 0) + 1;
    const at = { id: s.id, x: round2(q[0]), y: round2(q[1]), z: round2(q[2]) };
    if (!v.disguise) this.emit('snowSplat', { ...at, vi: v.i, head: head ? 1 : 0, by: s.by, until: v.snowUntil });
    else for (const pl of this.room.players) this.emit('snowSplat', this.verityOf(pl.id) ? { ...at, vi: v.i, head: head ? 1 : 0, until: v.snowUntil } : at, pl.id); // (Falsity in disguise: to the hiders it's just a splat)
    if (!v.disguise) this.addFeed('❄️', `${this.nameOf(s.by)} hit ${this.vName(v)} with a snowball`);
    this.dirty = true;
  },

  // ------------------------------------------------------------------ parcels
  /** The empty parcel nearest them, within reach (not through a wall). */
  parcelForHider(h) {
    const A = this.gearDef(h, 'parcels');
    let best = null; let bd = A.reach;
    for (const p of this.parcels.values()) {
      if (p.vi != null || p.hi) continue; // (one of him, or one of them, is in that one)
      const d = Math.hypot(p.x - h.p[0], p.z - h.p[2]);
      if (d < bd && this.M.los(this.map, [h.p[0], h.p[2]], [p.x, p.z], this.blockRects)) { bd = d; best = p; }
    }
    return best;
  },

  hiderBoxIn(h, now, p = null) {
    p = p || this.parcelForHider(h);
    const nope = (text) => { if (!h.bot) this.emit('gearNope', { text }, h.id); return false; };
    if (!this.parcels.size) return nope('None of his parcels are out. They come when he sends for them.');
    if (!p) return nope('Get right next to one of his empty parcels.');
    if (h.part) this.dropPart(h, true); // (floor 2: it won't fit in there with you)
    this.stopHold(h); this.stopRevive(h);
    if (h.gs.hack) this.stopHack(h, false, 'box');
    h.gs.box = p.id;
    h.reloadUntil = 0;
    p.hi = h.id;
    p.scoot = null;
    this.parcelsDirty = true;
    this.tp(h, p.x, p.z);
    h.anchor = { x: h.p[0], z: h.p[2], t: Math.min(now, h.anchor.t) }; // (staying put in a box still counts as staying put)
    // (any of him who can see them right now sees them do it)
    for (const v of this.vs) {
      if (!this.verityPresent(v) || Math.hypot(v.x - p.x, v.z - p.z) > 26) continue;
      const eye = this.eyesOf(v);
      if (!this.M.los(this.map, [eye[0], eye[2]], [p.x, p.z], this.blockRects)) continue;
      if (v.bot) this.botOf(v).lead({ kind: 'parcel', x: p.x, z: p.z, r: 0, about: h.id, at: now });
      else if (v.id) this.emit('boxSeen', { id: p.id, who: h.id, x: p.x, z: p.z }, v.id);
    }
    this.emitHiders('hiderBox', { id: h.id, box: p.id, in: true });
    this.gearSync(h);
    return true;
  },

  /**
   * Out of the parcel they're in. how: 'quiet' (their key), 'opened' (he tore it open: dazed at his feet), 'friend'
   * (another of them opened it), 'shot', 'blasted', 'crushed', 'expired'.
   */
  hiderBoxOut(h, now, how = 'quiet', v = null) {
    const S = h.gs;
    if (!S || !S.box) return false;
    const p = this.parcels.get(S.box);
    S.box = null;
    if (p) {
      p.hi = null;
      if (how === 'quiet') {
        // out beside it (the parcel stays, empty)
        const M = this.M; const f = lookDir(h.r[0]);
        let at = null;
        for (const k of [0.75, -0.75]) {
          for (const a of [0, 0.8, -0.8, 1.6, -1.6, Math.PI]) {
            const c = Math.cos(a); const s = Math.sin(a);
            const x = p.x + (f[0] * c - f[2] * s) * Math.abs(k); const z = p.z + (f[2] * c + f[0] * s) * Math.abs(k);
            if (!M.blocked(this.map, x, z, M.HIDER_R + 0.02, this.solid()) && M.los(this.map, [p.x, p.z], [x, z], this.blockRects)) { at = [x, z]; break; }
          }
          if (at) break;
        }
        if (at) this.tp(h, at[0], at[1]);
      } else if (how === 'opened' || how === 'friend' || how === 'expired') this.parcelGone(p.id, how === 'expired' ? 'expired' : 'opened', v ? null : h.id);
    }
    if (how === 'opened') {
      const A = this.gearDef(h, 'parcels');
      h.dazedUntil = Math.max(h.dazedUntil, now + A.dazed);
      if (A.safe) h.invulnUntil = Math.max(h.invulnUntil, now + A.safe); // (a moment to scramble away)
      if (v) { // (at his feet, in front of him)
        const f = lookDir(v.yaw);
        const x = v.x + f[0] * 1.4; const z = v.z + f[2] * 1.4;
        if (!this.M.blocked(this.map, x, z, this.M.HIDER_R, this.solid())) this.tp(h, x, z);
      }
      this.addFear(h, 30, now);
      if (!h.bot) this.emit('dazed', { until: h.dazedUntil, k: 0.6 }, h.id);
    }
    this.parcelsDirty = true;
    const out = { id: h.id, box: p ? p.id : null, in: false, how, ...(v ? { vi: v.i } : {}) };
    if (how === 'opened' && v) this.emit('hiderBox', out); else this.emitHiders('hiderBox', out); // (found: everyone sees it)
    this.gearSync(h);
    return true;
  },

  /**
   * He tears a parcel open (his grab, at a parcel in reach with nobody to grab): one of them in it tumbles out dazed in
   * front of him (he can take them); an empty one's just gone. Returns true if there was one to open.
   */
  vOpenParcel(v, now) {
    if (v.state !== 'hunt' || v.form !== 'big' || v.frozen || v.stone || now < (v.stunUntil || 0)) return false; // (stone: Don't Blink)
    const f = lookDir(v.yaw);
    const x = v.x + f[0] * 1.5; const z = v.z + f[2] * 1.5; // (his hands: about where his mouth is)
    let best = null; let bd = this.diff.reach + 0.6;
    for (const p of this.parcels.values()) {
      if (p.vi != null) continue;
      const d = Math.hypot(p.x - x, p.z - z);
      if (d < bd && this.M.los(this.map, [v.x, v.z], [p.x, p.z], this.blockRects)) { bd = d; best = p; }
    }
    if (!best) return false;
    const h = best.hi ? this.hiders.get(best.hi) : null;
    if (v.disguise) this.undisguise(v, now, 'quiet');
    if (h && h.status === 'alive') {
      this.vCount(v, 'torn'); // (missions: ./missions.js)
      this.hiderBoxOut(h, now, 'opened', v);
      this.addFeed('📫', `${this.vName(v)} tore open a parcel, and ${this.nameOf(h.id)} was in it`);
      v.grabCd = Math.min(v.grabCd, now + 250);
    } else this.parcelGone(best.id, 'opened', null);
    this.emit('vOpen', { id: best.id, vi: v.i, found: h ? h.id : null, x: round2(best.x), z: round2(best.z) });
    if (v.bot) this.botOf(v).opened(best.id, h, now);
    return true;
  },

  // ------------------------------------------------------------------- laptop
  /** What the laptop can do on this floor: lights, plus a breaker, the parts, or the vault's switches. */
  hackOptions() {
    const out = ['lights'];
    if ([...this.breakers.values()].some((b) => !b.done) && !this.exitOpen) out.push('breaker');
    else if (this.repair && [...this.items.values()].some((it) => it.kind === 'part')) out.push('parts');
    else if (this.vault && !this.vault.open && [...this.vaultSw.values()].some((b) => !b.done)) out.push('switches');
    return out;
  },

  startHack(h, now) {
    const S = h.gs;
    const nope = (text) => { if (!h.bot) this.emit('gearNope', { text }, h.id); return false; };
    if (S.n <= 0) return nope('You\'ve used it on this floor. Again on the next one.');
    if (this.hackedBy && this.GR.GEAR.hacker.team) return nope(`${this.hackedBy === h.id ? 'You\'ve' : `${this.nameOf(this.hackedBy)} has`} hacked this floor already: it only takes one. Again on the next floor.`);
    if (S.box || h.part) return nope(h.part ? 'Put the part down first.' : 'Not from in there.');
    if (S.hack) return true;
    this.stopHold(h); this.stopRevive(h);
    h.reloadUntil = 0;
    S.hack = { at: now, from: [h.p[0], h.p[2]], pingAt: 0 };
    this.hackTrace(h, now);
    this.emitHiders('hack', { id: h.id, on: true, at: now, ms: this.GR.GEAR.hacker.ms, options: this.hackOptions() });
    this.gearSync(h);
    return true;
  },

  /** Its signal: he's told it's somewhere about here (when it opens, and every so often while it stays open: `ping`). */
  hackTrace(h, now) {
    const A = this.gearDef(h, 'hacker'); const S = h.gs;
    if (A.ping) S.hack.pingAt = now + A.ping;
    const a = Math.random() * Math.PI * 2; const r = Math.random() * A.trace * 0.5;
    if (this.phase === 'hunt') this.alert('hack', h.p[0] + Math.cos(a) * r, h.p[2] + Math.sin(a) * r, A.trace, 'A laptop\'s signal, somewhere about here', h.id);
  },

  /** The laptop shuts (tell: their browser too; why: 'left', 'moved', 'grabbed', 'swat', 'blind', 'floor'…). */
  stopHack(h, tell = true, why = 'left') {
    if (!h.gs || !h.gs.hack) return;
    h.gs.hack = null;
    this.emitHiders('hack', { id: h.id, on: false, why, tell: Boolean(tell) });
    this.gearSync(h);
  },

  /** p: { on: false } (shut it), { done: true, pick: 'lights' | 'breaker' | 'parts' | 'switches', id } (finished). */
  hackAction(h, p, now) {
    const S = h.gs;
    if (h.gear !== 'hacker' || !S) return;
    if (p.on === true) { this.startHack(h, now); return; }
    if (!p.done) { this.stopHack(h, false, 'left'); return; }
    if (!S.hack || h.status !== 'alive') return;
    const A = this.gearDef(h, 'hacker');
    if (now - S.hack.at < A.ms - 150) { if (!h.bot) this.emit('gearNope', { text: 'Not so fast.' }, h.id); return; }
    const opts = this.hackOptions();
    const what = opts.includes(p.pick) ? p.pick : 'lights';
    let b = null;
    if (what === 'breaker') {
      const off = [...this.breakers.values()].filter((x) => !x.done);
      b = off.find((x) => x.id === String(p.id || '')) || off[0];
      if (!b) return;
    }
    S.hack = null;
    S.n = 0;
    this.hackedBy = h.id;
    h.stats.hacks = (h.stats.hacks || 0) + 1;
    this.hackDone(h, what, b, now);
    this.gearSync(h);
  },

  /** It worked. */
  hackDone(h, what, b, now) {
    const A = this.gearDef(h, 'hacker'); // (lights on longer, things shown longer: engine/tree.js)
    const who = this.nameOf(h.id);
    if (what === 'lights') {
      this.lightsUp = { at: now, until: now + A.lights, by: h.id };
      this.blackout = null; // (and that's the end of a blackout)
      this.flickers = [];
      this.emit('lightsUp', this.lightsUp);
      this.announce(`💻 ${who} hacked the lights: every light's on for ${Math.round(A.lights / 1000)} s.`);
      for (const v of this.playedVs()) this.emit('hacked', { what, text: 'They hacked the lights. Every light\'s on.' }, v.id);
    } else if (what === 'breaker' && (this.eventId === 'shrunk' || (A.part < 1 && b.progress < A.part * this.diff.breaker))) {
      // (only part of the way on: the rest is by hand, as ever. Shrunk: half at most, the lever takes two: ./events.js)
      const part = Math.min(A.part, this.eventId === 'shrunk' ? 0.5 : 1);
      b.progress = Math.max(b.progress, part * this.diff.breaker);
      this.emit('breaker', { id: b.id, p: round2(b.progress / this.diff.breaker), working: [...this.hiders.values()].some((o) => o.holding === b.id || (o.task && o.task.id === b.id)) });
      this.announce(`💻 ${who} hacked a breaker ${Math.round(part * 100)}% of the way on (${this.M.areaName(this.map, b.x, b.z)}): finish it by hand.`);
      for (const v of this.playedVs()) this.emit('hacked', { what, id: b.id, x: b.x, z: b.z, text: 'They hacked a breaker partway on.' }, v.id);
      for (const hb of this.hiderBots.values()) hb.known.add(b.id);
    } else if (what === 'breaker') {
      this.breakerDone(b, now, [h]);
      b.hacked = true; // (a forced override: he can rip it out at once, cooldown or not: ability() in index.js)
      this.announce(`💻 ${who} hacked a breaker on (${this.M.areaName(this.map, b.x, b.z)}).`);
      for (const v of this.playedVs()) this.emit('hacked', { what, id: b.id, x: b.x, z: b.z, text: 'They hacked a breaker on. It\'s an override: you can smash it straight away.' }, v.id);
    } else {
      // (where the parts are, or the vault's switches: for them, not him)
      const pts = what === 'parts'
        ? [...this.items.values()].filter((it) => it.kind === 'part').map((it) => ({ x: it.x, z: it.z, icon: '🔧' }))
        : [...this.vaultSw.values()].filter((x) => !x.done).map((x) => ({ x: x.x, z: x.z, icon: '☢️' }));
      this.found = { kind: what, until: now + A.find, pts };
      for (const pl of this.room.players) if (!this.verityOf(pl.id)) this.emit('found', this.found, pl.id);
      this.announce(`💻 ${who} hacked in: ${what === 'parts' ? 'where every part still out there is' : 'where the vault\'s switches are'} shows for ${Math.round(A.find / 1000)} s.`);
      for (const v of this.playedVs()) this.emit('hacked', { what, text: 'They hacked into something.' }, v.id);
    }
    this.emitHiders('hackDone', { id: h.id, what, ...(b ? { b: b.id } : {}) });
    this.addFeed('💻', `${who} hacked ${what === 'lights' ? 'the lights' : what === 'breaker' ? 'a breaker on' : what === 'parts' ? 'the parts\' tags' : 'the vault\'s switches'}`);
    for (const v of this.vs) if (v.bot && what !== 'parts' && what !== 'switches') this.botOf(v).lead({ kind: what === 'breaker' ? 'breaker' : 'noise', x: b ? b.x : v.x, z: b ? b.z : v.z, r: b ? 0 : 30, at: now });
    this.dirty = true;
  },

  // ----------------------------------------------------------------- med kit
  /** Knocked flat by his swat (and landed): up at once, once a floor. His swat's safety goes with it. */
  medkitUp(h, now) {
    const S = h.gs;
    const nope = (text) => { if (!h.bot) this.emit('gearNope', { text }, h.id); return false; };
    if (h.status !== 'alive') return false;
    if (!(now < (h.knockedUntil || 0)) || h.knock) return nope(h.knock ? 'Land first.' : 'It\'s for when his swat knocks you flat: your ability key gets you straight up. (It also brings people back twice as fast.)');
    if (S.n <= 0) return nope('Used on this floor. Again on the next one.');
    S.n = 0;
    const was = h.knockedUntil;
    h.knockedUntil = now;
    if (h.dazedUntil === was) h.dazedUntil = now; // (unless a blast has them dazed for longer)
    h.swatSafe = now; // (the cost: he can take them straight away)
    h.getUp = null;
    h.stats.medkits = (h.stats.medkits || 0) + 1;
    if (!h.bot) this.emit('getup', { until: h.dazedUntil }, h.id);
    this.emitHeard('medkit', { id: h.id, x: round2(h.p[0]), z: round2(h.p[2]) }, h.p[0], h.p[2], 12);
    this.gearSync(h);
    return true;
  },

  // ------------------------------------------------------------ adrenaline
  takeStim(h, now) {
    const A = this.gearDef(h, 'stim'); const S = h.gs;
    if (S.n <= 0) { if (!h.bot) this.emit('gearNope', { text: 'Used on this floor. Again on the next one.' }, h.id); return false; }
    if (S.box) return false;
    S.n = 0;
    S.rush = now + A.ms;
    S.crash = S.rush + A.crash;
    this.emit('stim', { id: h.id, rush: S.rush, crash: S.crash });
    this.gearSync(h);
    return true;
  },

  // ---------------------------------------------------------- motion tracker
  trackerSwitch(h, on) {
    if (h.gear !== 'tracker') return false;
    h.gs.on = on;
    if (on) h.gs.cd = Math.min(h.gs.cd || 0, Date.now() + 1500); // (a sweep soon after it's back on)
    this.gearSync(h);
    return true;
  },

  /** A sweep: any of him (and the Lord's copies) up and about within range shows; and it beeps, out loud. */
  trackSweep(h, now) {
    const A = this.gearDef(h, 'tracker'); // (further, longer on screen, a quieter beep: engine/tree.js)
    const pts = [];
    for (const v of this.vs) {
      if (!this.verityPresent(v) || v.state === 'box' || v.state === 'down') continue;
      if (Math.hypot(v.x - h.p[0], v.z - h.p[2]) <= A.range) pts.push({ x: round2(v.x), z: round2(v.z) });
    }
    for (const dc of this.decoys.values()) if (Math.hypot(dc.x - h.p[0], dc.z - h.p[2]) <= A.range) pts.push({ x: round2(dc.x), z: round2(dc.z) }); // (it can't tell)
    if (!h.bot) this.emit('track', { pts, until: now + A.show, r: A.range }, h.id);
    else { const hb = this.hiderBots.get(h.id); if (hb) hb.tracked(pts, now); }
    this.emitHeard('trackBeep', { id: h.id, x: round2(h.p[0]), z: round2(h.p[2]) }, h.p[0], h.p[2], A.hear);
    // (the beep: any of him close enough hears where it came from)
    for (const v of this.vs) {
      if (!this.verityPresent(v) || Math.hypot(v.x - h.p[0], v.z - h.p[2]) > A.hear) continue;
      const a = { kind: 'tracker', x: round2(h.p[0]), z: round2(h.p[2]), r: 2, text: 'A beep: a motion tracker', about: h.id, at: now };
      if (v.bot) this.botOf(v).lead(a); else if (v.id && !v.left) this.emit('alert', a, v.id);
    }
  },

  // -------------------------------------------------------------- noisemaker
  throwDecoy(h, d, now) {
    const A = this.gearDef(h, 'decoy'); const M = this.M; const S = h.gs;
    const nope = (text) => { if (!h.bot) this.emit('gearNope', { text }, h.id); return false; };
    if (S.n <= 0) return nope('No noisemakers left on this floor.');
    if (now < S.cd || S.box) return false;
    if (!Array.isArray(d) || !finite(d[0], d[1], d[2])) return false;
    const len = Math.hypot(d[0], d[1], d[2]);
    if (!(len > 0.5)) return false;
    const dir = [d[0] / len, d[1] / len, d[2] / len];
    const eye = [h.p[0] + dir[0] * 0.3, (h.f & 2 ? M.CROUCH_EYE : M.EYE) - 0.3, h.p[2] + dir[2] * 0.3];
    const fl = this.tntFlight(eye, dir, A.speed);
    S.n--;
    S.cd = now + A.cd;
    this.endInvis(h, 'threw');
    this.stopHold(h); this.stopRevive(h);
    const land = now + Math.round(fl.ms);
    const n = { id: `n${++this.seq}`, by: h.id, x: fl.x, z: fl.z, land, start: land + A.fuse, end: land + A.fuse + A.ms, next: land + A.fuse };
    this.noisy.set(n.id, n);
    // (the rest of them see it thrown; his browser only sees it land: not who threw it, or from where)
    this.emitHiders('noisemaker', { id: n.id, by: h.id, x: n.x, z: n.z, land, start: n.start, end: n.end, pts: fl.pts, from: eye.map(round2) });
    for (const v of this.playedVs()) this.emit('noisemaker', { id: n.id, x: n.x, z: n.z, land, start: n.start, end: n.end }, v.id);
    this.addFeed('📢', `${this.nameOf(h.id)} threw a noisemaker`);
    this.gearSync(h);
    return true;
  },

  /** A burst from a noisemaker: a shot or two and running feet, where it lies. To him, the real thing. */
  decoyBurst(n, now) {
    const by = this.hiders.get(n.by);
    const loud = this.G.gunOf((by && by.gun) || this.G.DEFAULT_GUN).loud || 40;
    this.emit('decoyNoise', { id: n.id, x: n.x, z: n.z, gun: (by && by.gun) || this.G.DEFAULT_GUN });
    if (this.phase !== 'hunt') return;
    if (this.nearestV(n.x, n.z).d < loud) this.alert('gunshot', n.x, n.z, 3, `Gunshot (${this.nameOf(n.by)})`, n.by);
    const a = Math.random() * Math.PI * 2;
    this.noise(n.x, n.z, this.diff.hear, { kind: 'step', x: n.x + Math.cos(a) * 1.6, z: n.z + Math.sin(a) * 1.6, r: 1.6, about: n.by, at: now });
  },

  /** It's over: played out, or he got to it ('crushed'). */
  decoyEnd(n, how, v = null) {
    this.noisy.delete(n.id);
    this.emit('decoyEnd', { id: n.id, how, ...(v ? { vi: v.i } : {}) });
    if (how === 'crushed') this.addFeed('📢', `${v ? this.vName(v) : 'He'} crushed ${this.nameOf(n.by)}'s noisemaker`);
  },

  // ------------------------------------------------------------------- tick
  updateGear(now) {
    for (const h of this.hiders.values()) if (h.snowOut && (h.status !== 'alive' || h.gear !== 'snowball')) { h.snowOut = false; this.emit('snowOut', { id: h.id, on: 0 }); if (!h.bot) this.emit('mine', this.mine(h), h.id); } // (downed, eaten, gone: put away)
    if (this.flashes.size) for (const f of [...this.flashes.values()]) if (now >= f.at) { this.flashes.delete(f.id); this.flashBoom(f, now); }
    if (this.snows.size) for (const s of [...this.snows.values()]) this.snowStep(s, now);
    if (this.lightsUp && now >= this.lightsUp.until) this.lightsUp = null;
    if (this.found && now >= this.found.until) this.found = null;
    const A = this.GR.GEAR;
    // noisemakers: a burst every so often once they're going, crushed by any of him who gets to one
    for (const n of [...this.noisy.values()]) {
      if (now >= n.end) { this.decoyEnd(n, 'done'); continue; }
      if (now < n.land) continue;
      const v = this.vs.find((o) => this.verityPresent(o) && o.form === 'big' && Math.hypot(o.x - n.x, o.z - n.z) < A.decoy.crush);
      if (v) { this.decoyEnd(n, 'crushed', v); continue; }
      if (now >= n.next) { n.next = now + A.decoy.every; this.decoyBurst(n, now); }
    }
    for (const h of this.hiders.values()) {
      const S = h.gs;
      if (!S || h.gear === 'none') continue;
      if (h.status !== 'alive') {
        if (S.box || S.hack || (S.on && h.gear !== 'tracker') || S.until || S.rush) this.endGear(h, h.status);
        continue;
      }
      if (S.until && now >= S.until) { S.until = 0; this.emitHiders('invis', { id: h.id, on: false, why: 'time' }); this.gearSync(h); }
      if (S.crash && now >= S.crash) { S.rush = 0; S.crash = 0; this.gearSync(h); }
      // the tracker sweeps (switched on, while he hunts)
      if (h.gear === 'tracker' && S.on && this.phase === 'hunt' && now >= S.cd) { S.cd = now + this.gearDef(h).every; this.trackSweep(h, now); this.gearSync(h); } // (the slot counts down to the next)
      // the toolkit's clatter, while they're at a job
      if (h.gear === 'toolkit' && (h.holding || h.task || h.opening || h.prying || h.fitting) && this.phase === 'hunt' && now >= S.cd) {
        const TK = this.gearDef(h, 'toolkit'); // (rubber grips: quieter: engine/tree.js)
        S.cd = now + TK.every;
        for (const v of this.vs) {
          if (!this.verityPresent(v) || Math.hypot(v.x - h.p[0], v.z - h.p[2]) > TK.hear) continue;
          const a = { kind: 'tools', x: round2(h.p[0]), z: round2(h.p[2]), r: 2, text: 'Tools clattering', about: h.id, at: now };
          if (v.bot) this.botOf(v).lead(a); else if (v.id && !v.left) this.emit('alert', a, v.id);
        }
        this.emitHeard('clatter', { id: h.id, x: round2(h.p[0]), z: round2(h.p[2]) }, h.p[0], h.p[2], TK.hear);
      }
      if (S.hack) {
        const far = Math.hypot(h.p[0] - S.hack.from[0], h.p[2] - S.hack.from[1]) > A.hacker.move;
        if (far || h.knock || now < h.dazedUntil || now < (h.blindUntil || 0)) this.stopHack(h, true, far ? 'moved' : 'knocked');
        else if (S.hack.pingAt && now >= S.hack.pingAt) this.hackTrace(h, now);
      }
      if (S.box) {
        const p = this.parcels.get(S.box);
        if (!p || p.hi !== h.id) { S.box = null; this.gearSync(h); } else if (Math.abs(p.x - h.p[0]) + Math.abs(p.z - h.p[2]) > 0.02) { h.p = [p.x, 0, p.z]; this.dirty = true; }
      }
    }
  },

  /** Is a shot (or a throw) out of the question for them right now? (The shield's up, in a parcel, the laptop open.) */
  handsFull(h) {
    const S = h.gs;
    return Boolean(h.obj) || Boolean(S && ((h.gear === 'shield' && S.on) || S.box || S.hack)); // (or an object in their arms: ./objects.js)
  },
};

module.exports = { GearMixin };
