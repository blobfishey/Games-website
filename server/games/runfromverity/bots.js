'use strict';

/**
 * Run from Verity — the bots.
 *
 * VerityBot drives one Verity when nobody plays him (or his player drops): with more than one of him, a bot each, and
 * they spread out (a lead, or a breaker to smash, that another of him is much nearer to is that one's). He patrols
 * the parts of the level he hasn't looked at lately (breakers that are still off, the exit once it's open, the dark),
 * listens (running, gunshots, screams, blocks going down, breakers), follows what his ghosts and the level tell him,
 * chases what he sees, uses his abilities, tears through blocks in his way, and backs off round a corner to heal when
 * he's being shot to pieces. Once a minute he can tear a breaker that's on out of the wall: once they're over halfway
 * he smashes any he passes, and when they're a breaker off opening the exit he goes for one (and he doesn't hang about
 * by one he's smashed). Each type plays to its strengths (useAbilities): Falsity disguises himself to walk up to someone
 * he's seen; Cruelty never backs off and lunges from further; Obesity, slow, jumps when someone's within a few metres
 * (round a corner too: the walls come down, and he lands on them); the Lord walks straight through
 * walls and calls his copies. He rolls about as his ball to get somewhere far (and grows back the moment he's near someone), and now and
 * then sends for his parcels next to a breaker they still need and waits in one for whoever comes.
 *
 * HiderBot plays a hider (bots added to the room): explores, picks things up, switches breakers, runs from him and
 * blocks corridors behind itself, shoots him (and his ghosts), shoots him off a friend, drinks almond water when it's
 * scared, fixes breakers he's smashed (once he's well away), switches vault switches on when there's a person hiding
 * too, heads for the exit when it opens, checks his parcels (a shot, or a look inside), shoots the Lord's copies, runs
 * when it hears Obesity jump close by, and only knows Falsity in disguise close up. On floor 2 (the warehouse) it
 * pries the stuck elevator's doors open with the others, fetches the parts it needs (what one bot finds, they all
 * know; one bot to a part), fits them, gets in once it's fixed and presses its button; the bot Verity watches the
 * elevator once parts are going in, and hears whoever's carrying one from further off (they clank).
 */

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const rand = (a, b) => a + Math.random() * (b - a);
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const lookDir = (yaw, pitch = 0) => [-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)];
const yawTo = (dx, dz) => Math.atan2(-dx, -dz);
const angDiff = (a, b) => { let d = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI; if (d < -Math.PI) d += Math.PI * 2; return d; };
const turn = (a, b, max) => { const d = angDiff(a, b); return a + clamp(d, -max, max); };

/**
 * Slide (dx, dz) toward `to`. Heading straight into the corner of something (where sliding gets nowhere), edge round
 * it instead: whichever way round gets closer.
 */
function edge(M, map, x, z, dx, dz, rad, solid, to) {
  const step = Math.hypot(dx, dz);
  const [nx, nz] = M.slide(map, x, z, dx, dz, rad, solid);
  if (Math.hypot(nx - x, nz - z) > step * 0.3) return [nx, nz];
  let best = [nx, nz]; let bd = Infinity;
  for (const a of [0.7, -0.7, 1.4, -1.4]) {
    const c = Math.cos(a); const s = Math.sin(a);
    const [ax, az] = M.slide(map, x, z, dx * c - dz * s, dx * s + dz * c, rad, solid);
    if (Math.hypot(ax - x, az - z) < step * 0.3) continue;
    const d = Math.hypot(to[0] - ax, to[1] - az);
    if (d < bd) { bd = d; best = [ax, az]; }
  }
  return best;
}

const LEAD = {
  breaker: [16_000, 3], scream: [12_000, 3], gunshot: [10_000, 2.5], ghost: [9000, 3], reveal: [6000, 4],
  linger: [18_000, 1.5], final: [16_000, 1.5], noise: [8000, 2], step: [4000, 1.5], exit: [25_000, 1], parcel: [10_000, 3],
  part: [12_000, 2.5], lift: [15_000, 2], // (floor 2: a part picked up or going in; the elevator's doors)
  hack: [12_000, 2.5], flashbang: [6000, 1.5], // (a hacker's laptop open somewhere about there; a flashbang went off: ./gear.js)
  tracker: [8000, 2.5], tools: [8000, 2.5], // (a motion tracker's beep; a toolkit's clatter: ./gear.js)
};

class VerityBot {
  constructor(game, v) {
    this.g = game;
    this.v = v; // (which of him: with more than one, a bot each)
    const map = game.map;
    this.M = game.M;
    this.visited = new Float64Array(map.cols * map.rows);
    this.leads = [];
    this.mode = 'patrol';
    this.path = null;
    this.pathAt = 0;
    this.goal = null;
    this.target = null;
    this.stalking = false; // creeping round the corners at someone with a loaded gun
    this.seen = new Map(); // hider id → { x, z, t, since }
    this.lastSeenAny = Date.now();
    this.nextThink = 0;
    this.retreatUntil = 0;
    this.shooter = null;
    this.shotAt = 0;
    this.lurkUntil = 0;
    this.searchUntil = 0;
    this.searchFrom = 0;
    this.moved = { x: v.x, z: v.z, t: Date.now() };
    this.sweepAt = 0;
    this.tauntAt = Date.now() + 8000;
    this.stepLeadAt = new Map();
    this.rollAt = 0; // (when he last thought about rolling somewhere as his ball)
    this.boxWant = 0; // he's sent for his parcels: until then, he's getting into one
    this.boxFor = 0; // how long he'll wait in one
    this.ambushAt = 0;
    this.boxThink = 0;
    this.sabNo = 0; // (no way to the breaker he wanted to smash: not till then)
    this.decoysAt = 0; // (the Lord: when he last called his copies)
    this.blindUntil = 0; // (a flashbang: he can't see a thing till then, and stumbles about: ./gear.js)
    this.stumbleAt = 0;
    this.openP = null; // (one of his parcels he's going to tear open: someone might be in it)
    this.checkedP = new Set();
    this.parcelThink = 0;
  }

  /** What his type does (vtypes.js). */
  get type() { return this.g.vtype(this.v); }

  lead(a) {
    if (!LEAD[a.kind]) return;
    this.leads.push({ ...a, at: a.at || Date.now() });
    if (this.leads.length > 16) this.leads.shift();
  }

  shotBy(id, now) { this.shooter = id; this.shotAt = now; } // (id null: a silenced shot; he felt it, but not where from)

  /** In a flamethrower's stream (../flame.js): he knows who, and backs off out of it once it's hurting (burnt). */
  burnt(id, now) { this.shooter = id; this.shotAt = now; this.burntAt = now; }

  /**
   * Can any of them hide in his parcels at all (Verity 2: ../gear.js)? Only then is a parcel worth tearing open (the way a
   * person playing him would remember who can); and a 'parcel' lead about one of them who can.
   */
  boxHiders() { return [...this.g.hiders.values()].some((o) => o.status === 'alive' && o.gear === 'parcels'); }

  boxLead(l, now) { const o = l.kind === 'parcel' && now - l.at < 8000 && l.about && this.g.hiders.get(l.about); return Boolean(o && o.gear === 'parcels'); }

  /** A flashbang went off in his face: everything he was after is gone, and he can't see till `until`. */
  blind(until, now) {
    this.blindUntil = Math.max(this.blindUntil, until);
    this.target = null; this.stalking = false; this.seen.clear();
    this.leads = this.leads.filter((l) => l.kind !== 'step' && l.kind !== 'reveal');
    this.path = null; this.goal = null; this.openP = null;
    this.stumbleAt = 0;
    this.mode = 'blind';
    this.lastSeenAny = now;
  }

  /** A snowball in his face (../gear.js): till `until` he can only make anyone out within `sight` m. */
  snowed(until, sight, now) {
    this.snowUntil = until; this.snowSight = sight;
    if (this.target) { const h = this.g.hiders.get(this.target); if (h && Math.hypot(h.p[0] - this.v.x, h.p[2] - this.v.z) > sight) { this.target = null; this.stalking = false; } }
    this.lastSeenAny = now;
  }

  /** They vanished from in front of him (invisible): he doesn't know where they are now. */
  lost(id) {
    this.seen.delete(id);
    if (this.target === id) { this.target = null; this.stalking = false; }
  }

  /** He tore a parcel open (h: who was in it, or nobody). */
  opened(id, h, now) {
    this.checkedP.add(id);
    this.openP = null;
    if (h) { this.target = h.id; this.seen.set(h.id, { x: h.p[0], z: h.p[2], t: now, since: now - 5000 }); }
  }

  repath() { this.pathAt = 0; }

  // ------------------------------------------------------------- senses
  canSee(h, now) {
    const g = this.g; const v = this.v; const D = g.diff; const M = this.M;
    if (h.status !== 'alive' || g.apart(h, v) || h.crawl) return false; // (The Other Side: not on his side. Shrunk: inside the wall, in a mouse hole)
    const dx = h.p[0] - v.x; const dz = h.p[2] - v.z; const d = Math.hypot(dx, dz);
    const revealed = now < h.revealedUntil;
    if (now < this.blindUntil) return false; // (a flashbang: white)
    if (now < (this.snowUntil || 0) && d > this.snowSight) return false; // (a snowball in his face: only right up close)
    if (!revealed && g.boxed(h)) return false; // (in one of his parcels: he has to open it)
    if (!revealed && d > 1.5 && g.smokeBetween(v.x, v.z, h.p[0], h.p[2])) return false; // (a smoke grenade's cloud in the way: ./secondary.js)
    if (!revealed && g.invisible(h, now)) return d < g.GR.GEAR.invis.bump; // (invisible: only if they bump into him)
    const L = g.lightAt(h.p[0], h.p[2], now);
    let range = L >= 0.6 ? D.sight : L >= 0.25 ? D.sight * 0.6 : D.dark;
    if (h.f & 1) range = Math.max(range, D.sight * 0.95); // their flashlight
    if (h.f & 16) range = Math.max(range, D.sight * 0.8); // the laser
    if (h.f & 2) range *= 0.75;
    if (!(h.f & 8)) range *= 0.85;
    range += 1.6; // measured from his hips; his head is out in front
    if (revealed) return true;
    if (d > range) return false;
    if (d > 3.2) {
      const f = lookDir(v.yaw);
      if ((dx * f[0] + dz * f[2]) / d < Math.cos((D.fov * Math.PI) / 360)) return false;
    }
    return M.los(g.map, [v.x, v.z], [h.p[0], h.p[2]], g.blockRects);
  }

  listen(now) {
    const g = this.g; const v = this.v; const D = g.diff;
    for (const h of g.aliveHiders()) {
      if (g.apart(h, v)) continue; // (The Other Side: he can't hear them over there)
      const d = Math.hypot(h.p[0] - v.x, h.p[2] - v.z);
      let heard = 0;
      const ear = g.invisible(h, now) ? g.GR.GEAR.invis.hear : 1; // (invisible: footsteps still, but they're careful)
      if ((h.f & 4) && (h.f & 8) && d < D.hear * ear) heard = 1.6;
      else if ((h.f & 8) && !(h.f & 2) && d < D.hear * ear * (h.part ? 0.6 : this.M.wading(g.map, h.p[0], h.p[2]) ? this.M.WADE.hear : 0.33)) heard = 1.2; // (carrying one of the elevator's parts: it clanks; wading: it splashes)
      else if (h.fear > 75 && d < 5) heard = 1; // breathing
      if (!heard || now - (this.stepLeadAt.get(h.id) || 0) < 500) continue;
      this.stepLeadAt.set(h.id, now);
      const a = Math.random() * Math.PI * 2;
      this.lead({ kind: 'step', x: h.p[0] + Math.cos(a) * heard, z: h.p[2] + Math.sin(a) * heard, r: heard, about: h.id, at: now });
    }
  }

  /** Mark what he can see as looked at. */
  sweep(now) {
    const g = this.g; const v = this.v; const M = this.M; const map = g.map;
    const c0 = M.cellOf(v.x); const r0 = M.cellOf(v.z);
    for (let r = r0 - 4; r <= r0 + 4; r++) {
      for (let c = c0 - 4; c <= c0 + 4; c++) {
        if (!M.inside(map, c, r)) continue;
        const x = M.center(c); const z = M.center(r);
        if (Math.hypot(x - v.x, z - v.z) < 10 && M.los(map, [v.x, v.z], [x, z], g.blockRects)) this.visited[r * map.cols + c] = now;
      }
    }
  }

  /** The rest of him that's about (with more than one: the others). */
  others() { return this.g.vs.filter((o) => o !== this.v && ['hunt', 'grab', 'eat', 'break', 'noclip', 'shift', 'jump', 'box'].includes(o.state)); }

  bestLead(now) {
    const v = this.v;
    const others = this.others();
    let best = null; let bs = -Infinity;
    this.leads = this.leads.filter((l) => now - l.at < LEAD[l.kind][0]);
    for (const l of this.leads) {
      const [life, trust] = LEAD[l.kind];
      if (l.kind === 'exit') continue;
      const fresh = 1 - (now - l.at) / life;
      const d = Math.hypot(l.x - v.x, l.z - v.z);
      let s = fresh * trust * 10 - d * 0.12;
      // (another of him is a lot nearer to it: he'll see to that one)
      if (others.some((o) => Math.hypot(l.x - o.x, l.z - o.z) < d - 6)) s -= 6;
      if (s > bs) { bs = s; best = l; }
    }
    return best;
  }

  // ------------------------------------------------------------- moving
  setGoal(x, z, now, why, avoid = null) {
    const g = this.g; const v = this.v;
    this.goal = { x, z, why };
    // (the Lord goes straight there: walls don't stop him)
    if (this.type.walls && v.state !== 'box') this.path = [{ x: clamp(x, 0.5, g.map.W - 0.5), z: clamp(z, 0.5, g.map.D - 0.5) }];
    else this.path = this.M.findPath(g.map, { x: v.x, z: v.z }, { x, z }, { blocks: g.blockRects, blockCost: 1.2, rad: 0.8, avoid }) || null;
    this.pathAt = now;
  }

  /** The cells someone can see from where they stand (within 26 m): a path through them costs more. */
  sightlines(h) {
    const g = this.g; const M = this.M; const map = g.map;
    const seen = new Set();
    const c0 = M.cellOf(h.p[0]); const r0 = M.cellOf(h.p[2]);
    for (let r = r0 - 10; r <= r0 + 10; r++) {
      for (let c = c0 - 10; c <= c0 + 10; c++) {
        if (!M.inside(map, c, r)) continue;
        const x = M.center(c); const z = M.center(r);
        if (Math.hypot(x - h.p[0], z - h.p[2]) < 26 && M.los(map, [h.p[0], h.p[2]], [x, z], g.blockRects)) seen.add(r * map.cols + c);
      }
    }
    return seen;
  }

  /** Once they've put him down: everything he knew is gone with him. */
  forget() {
    this.leads = [];
    this.target = null;
    this.stalking = false;
    this.seen.clear();
    this.path = null;
    this.goal = null;
    this.mode = 'patrol';
    this.retreatUntil = 0;
    this.shooter = null;
    this.lastSeenAny = Date.now();
    this.moved = { x: this.v.x, z: this.v.z, t: Date.now() };
  }

  /** Where to come back from: near a breaker they still need (or the exit, once it's open), so he's in their way. */
  pickComeback(options) {
    const g = this.g;
    const want = [...g.breakers.values()].filter((b) => !b.done).map((b) => [b.x, b.z]);
    if (g.exitOpen && g.map.exit) want.push([g.map.exit.x, g.map.exit.z]);
    if (g.vault && !g.nuke && g.botsNuke()) want.push([g.vault.dx, g.vault.dz]); // (floor 3: the vault's where they'll go)
    if (g.repair && g.map.lift && (g.repair.fitted.length || g.exitOpen)) want.push([g.map.lift.x, g.map.lift.z]); // (floor 2: where they bring the parts)
    if (!want.length) return Math.floor(Math.random() * options.length);
    let best = 0; let bd = Infinity;
    options.forEach((o, i) => {
      const d = Math.min(...want.map(([x, z]) => Math.hypot(x - o.x, z - o.z)));
      if (d < bd) { bd = d; best = i; }
    });
    return best;
  }

  speed(now) {
    const g = this.g; const v = this.v;
    let s = now < v.lungeUntil ? g.lungeOf(v) : g.crawlOf(v);
    if (v.form === 'ball') s = g.crawlOf(v) * g.FORM.speed;
    if (now < v.rageUntil) s *= 1.12;
    if (g.finalOn) s *= 1.1;
    if (now < v.flinchUntil) s *= 0.5;
    if (now < this.blindUntil) s *= 0.45; // (blind: feeling his way)
    return s * g.limbMul(v, now) * this.M.wadeHim(g.map, v.x, v.z); // (slower with limbs down; wading the Poolrooms' water)
  }

  /** Walk the path; tear through a block that's in the way. Returns false when there's nowhere to go. */
  walk(now, dt, faceAt = null) {
    const g = this.g; const v = this.v; const M = this.M; const map = g.map;
    if (!this.path || !this.path.length) return false;
    let wp = this.path[0];
    let dx = wp.x - v.x; let dz = wp.z - v.z; let d = Math.hypot(dx, dz);
    while (d < 0.35 && this.path.length > 1) {
      this.path.shift(); wp = this.path[0];
      dx = wp.x - v.x; dz = wp.z - v.z; d = Math.hypot(dx, dz);
    }
    if (d < 0.35) { this.path = null; return false; }
    const f = lookDir(v.yaw);
    const ball = v.form === 'ball';
    const lord = this.type.walls;
    if (!lord) {
      // a block ahead: his hands reach it before his hips do; tear through it (the ball can't: it grows first)
      const hr = (ball ? 0.35 : 1.3) * g.sizeOf(v); const hx = v.x + f[0] * hr; const hz = v.z + f[2] * hr; // (× his size: Baby Verity's hands are nearer)
      for (const [id, rc] of g.blockRects) {
        const near = (x, z) => Math.hypot(Math.max(rc[0] - x, 0, x - rc[2]), Math.max(rc[1] - z, 0, z - rc[3]));
        if (near(v.x, v.z) > (ball ? 0.75 : g.vRad(v) + 0.45) && near(hx, hz) > 0.35) continue;
        const cx = (rc[0] + rc[2]) / 2 - v.x; const cz = (rc[1] + rc[3]) / 2 - v.z;
        if (cx * dx + cz * dz > 0 || wp.block) {
          v.yaw = yawTo(cx, cz);
          if (ball) g.ability(v, 'form', v.yaw, 0, now); else g.startBreak(v, id, now);
          return true;
        }
      }
    }
    // a barricade of objects ahead (the ones sealing a passage: ./objects.js): smash through it
    if (!lord && g.objSeal.size) {
      const hr = (ball ? 0.35 : 1.3) * g.sizeOf(v); const hx = v.x + f[0] * hr; const hz = v.z + f[2] * hr;
      for (const o of g.objNear(v.x, v.z, 2.4)) {
        if (!g.objSeal.has(o.id)) continue;
        const rc = o.rc;
        const near = (x, z) => Math.hypot(Math.max(rc[0] - x, 0, x - rc[2]), Math.max(rc[1] - z, 0, z - rc[3]));
        if (near(v.x, v.z) > (ball ? 0.75 : g.vRad(v) + 0.45) && near(hx, hz) > 0.4) continue;
        if ((o.x - v.x) * dx + (o.z - v.z) * dz <= 0) continue;
        v.yaw = yawTo(o.x - v.x, o.z - v.z);
        if (ball) g.ability(v, 'form', v.yaw, 0, now); else g.vSmashObj(v, o.id, now);
        return true;
      }
    }
    const step = Math.min(d, this.speed(now) * dt);
    let nx; let nz;
    if (lord) { nx = clamp(v.x + (dx / d) * step, 0.4, map.W - 0.4); nz = clamp(v.z + (dz / d) * step, 0.4, map.D - 0.4); } // (straight through)
    else { const vr = ball ? 0.3 : g.vRad(v); [nx, nz] = edge(M, map, v.x, v.z, (dx / d) * step, (dz / d) * step, vr, g.vSolid(v.x, v.z, vr), [wp.x, wp.z]); } // (vRad: narrower at his size)
    if (Math.abs(nx - v.x) + Math.abs(nz - v.z) > 1e-3) v.stepAt = now;
    v.x = Math.round(nx * 100) / 100; v.z = Math.round(nz * 100) / 100;
    const want = faceAt ? yawTo(faceAt[0] - v.x, faceAt[1] - v.z) : yawTo(dx, dz);
    v.yaw = turn(v.yaw, want, dt * (now < v.lungeUntil ? 3 : 6));
    g.dirty = true;
    return true;
  }

  // ----------------------------------------------------------- deciding
  update(now, dt) {
    const g = this.g; const v = this.v; const M = this.M; const D = g.diff; const map = g.map;
    if (g.phase !== 'hunt' || v.frozen) return;
    if (g.eventBot(this, now, dt)) return; // (the big Events' own way to play him: Don't Blink frozen, Hunting Season on the run, Colossus stomping: ../events.js)
    // waiting in a parcel (he still hears)
    if (v.state === 'box') { this.listen(now); this.boxed(now); return; }
    // keep turning toward a victim while eating, otherwise nothing to decide
    if (v.state !== 'hunt') { this.path = null; return; }
    if (now < (v.stunUntil || 0) || now < (v.dropUntil || 0)) { this.path = null; return; } // (a riot shield broke on him: reeling; or dropping out of a vent)
    if (now < this.blindUntil) { this.stumble(now, dt); return; } // (a flashbang)
    if (this.mode === 'blind') { this.mode = 'patrol'; this.path = null; }
    const T = this.type;
    this.listen(now);
    if (now >= this.sweepAt) { this.sweepAt = now + 600; this.sweep(now); }
    // who can he see?
    let target = null; let td = Infinity; let noticed = null;
    for (const h of g.aliveHiders()) {
      const rec = this.seen.get(h.id);
      if (this.canSee(h, now)) {
        if (!rec || now - rec.t > 600) this.seen.set(h.id, { x: h.p[0], z: h.p[2], t: now, since: now });
        else { rec.x = h.p[0]; rec.z = h.p[2]; rec.t = now; }
        const r = this.seen.get(h.id);
        const d = Math.hypot(h.p[0] - v.x, h.p[2] - v.z);
        if (now - r.since < D.think && d > 4 && this.target !== h.id) { noticed = noticed || h; continue; } // he hasn't reacted yet
        // (one another of him is already on, a lot closer: someone else, if there's anyone)
        const taken = this.others().some((o) => (o.state === 'grab' || o.state === 'eat') && o.victim === h.id);
        const score = d - (this.target === h.id ? 4 : 0) + (taken ? 30 : 0);
        if (score < td) { td = score; target = h; }
      }
    }
    if (target) {
      if (this.target !== target.id && now - this.tauntAt > 4000 && !v.disguise) { this.tauntAt = now + rand(5000, 9000); g.taunt(v, pick([2, 3, 4, 1])); }
      this.target = target.id;
      this.lastSeenAny = now;
      this.boxWant = 0;
      // the ball found someone close: grow (growing never waits), then go for them
      if (v.form === 'ball' && Math.hypot(target.p[0] - v.x, target.p[2] - v.z) < 8.5) { g.ability(v, 'form', v.yaw, 0, now); return; }
    }
    // (someone's just climbed into one of his parcels: forget waiting in one himself)
    if (this.boxWant && this.leads.some((l) => this.boxLead(l, now))) this.boxWant = 0;
    // he's sent for his parcels: into the nearest one
    if (!target && now < this.boxWant && this.toParcel(now, dt)) return;
    // grab if he can (not anyone he doesn't know is there: invisible, unless they've bumped into him)
    for (const h of g.aliveHiders()) {
      const d = Math.hypot(h.p[0] - v.x, h.p[2] - v.z);
      if (g.invisible(h, now) && now >= h.revealedUntil && d > g.GR.GEAR.invis.bump) continue;
      // (one he knows is in a parcel, right by him: tear it open)
      if (g.boxed(h) && this.target === h.id && d < D.reach + 1.5) { v.yaw = yawTo(h.p[0] - v.x, h.p[2] - v.z); if (g.vOpenParcel(v, now)) return; }
      if (d < D.reach + 1.7 && g.tryGrab(v, h.id, now)) return;
    }
    // something moved at the edge of his sight: he stops, and his head turns toward it (a moment to get out of view)
    if (!target && noticed && now >= this.retreatUntil) {
      v.yaw = turn(v.yaw, yawTo(noticed.p[0] - v.x, noticed.p[2] - v.z), dt * 4);
      g.dirty = true;
      return;
    }
    // one more hit and he's down: get out of their sight until a wound heals (Cruelty never backs off)
    const shooter = this.shooter && g.hiders.get(this.shooter);
    const backsOff = T.id !== 'cruelty' && !v.disguise;
    if (now < this.retreatUntil) {
      if ((v.hp > g.G.WOUND && this.retreatWhy !== 'burn') || target && Math.hypot(target.p[0] - v.x, target.p[2] - v.z) < 3.5) this.retreatUntil = 0;
      else { if (!this.walk(now, dt)) this.retreatUntil = 0; this.useAbilities(now, null); return; }
    } else if (backsOff && shooter && shooter.status === 'alive' && v.hp <= g.G.WOUND && now - this.shotAt < 2500) {
      const sd = Math.hypot(shooter.p[0] - v.x, shooter.p[2] - v.z);
      if (sd > 5 && this.retreatFrom(shooter, now)) { this.retreatUntil = now + 9000; this.retreatWhy = 'shot'; return; }
    } else if (backsOff && shooter && shooter.status === 'alive' && now - (this.burntAt || 0) < 400 && v.hp <= g.maxHp * 0.45 && now >= (this.burnBackAt || 0)) {
      // (burning, and it's hurting: out of the fire and out of their sight for a few seconds, then back at them. Not every
      // time: once in a while, so a flamethrower isn't a wall he never comes through)
      this.burnBackAt = now + 14_000;
      if (this.retreatFrom(shooter, now)) { this.retreatUntil = now + 4500; this.retreatWhy = 'burn'; return; }
    }
    if (target) {
      // chase. Someone with a loaded gun and a long sightline: stalk round the corners instead of walking into it
      // (not Falsity in disguise: he's one of them, walking up; not the Lord: walls mean nothing to him)
      this.mode = 'chase';
      this.lurkUntil = 0;
      const td2 = Math.hypot(target.p[0] - v.x, target.p[2] - v.z);
      const armed = target.ammo > 0 && (g.diffName !== 'easy' || Math.random() < 0.3) && !T.walls && !v.disguise;
      const stalk = armed && td2 > 7 && now >= v.rageUntil;
      this.stalking = stalk;
      if (now - this.pathAt > (stalk ? 700 : 350) || !this.path) {
        let avoid = null;
        if (stalk) { const sl = this.sightlines(target); avoid = (id) => (sl.has(id) ? 5 : 0); }
        this.setGoal(target.p[0], target.p[2], now, 'chase', avoid);
      }
      this.useAbilities(now, target);
      if (v.state === 'hunt' && this.walk(now, dt, Math.hypot(target.p[0] - v.x, target.p[2] - v.z) < 7 ? [target.p[0], target.p[2]] : null)) this.chaseStuck(now);
      return;
    }
    // lost them: go to where he last saw them. If he broke off to creep round their gun, he remembers for longer, and
    // keeps to the corners on the way; when he gets there and they've gone, he searches.
    const last = this.target && this.seen.get(this.target);
    // (where he last saw them is one of his parcels: they're in it)
    if (last && now - last.t < 15_000 && [...g.parcels.values()].some((q) => q.vi == null && Math.hypot(q.x - last.x, q.z - last.z) < 1.2) && this.parcelCheck(now, dt, { kind: 'parcel', x: last.x, z: last.z, at: last.t })) return;
    if (last && now - last.t < (this.stalking ? 9000 : 2500)) {
      this.mode = 'chase';
      if (!this.goal || this.goal.why !== 'last' || now - this.pathAt > 1500) {
        let avoid = null;
        if (this.stalking && Math.hypot(last.x - v.x, last.z - v.z) > 7) { const sl = this.sightlines({ p: [last.x, 0, last.z] }); avoid = (id) => (sl.has(id) ? 5 : 0); }
        this.setGoal(last.x, last.z, now, 'last', avoid);
      }
      if (!this.walk(now, dt) && Math.hypot(last.x - v.x, last.z - v.z) < 1.5) {
        this.seen.delete(this.target);
        this.target = null;
        this.stalking = false;
        this.mode = 'search';
        this.searchUntil = now + rand(3000, 5500);
        this.searchFrom = now;
        this.goal = null;
        this.path = null;
      }
      this.useAbilities(now, null);
      return;
    }
    this.stalking = false;
    this.target = null;
    if (now < this.lurkUntil) { this.useAbilities(now, null); return; }
    this.useAbilities(now, null);
    if (v.state !== 'hunt') return;
    // follow the best lead; when he gets there, search around it for a few seconds
    const lead = this.bestLead(now);
    // (one of his parcels where he heard something, or now and then one he's passing: someone might be in it)
    if (this.parcelCheck(now, dt, lead)) return;
    // (first, a breaker that's on to smash: see sabotageTarget)
    const sab = this.sabotageTarget(now, lead);
    if (sab) { this.toBreaker(sab, now, dt); return; }
    const searching = this.mode === 'search' && now < this.searchUntil;
    if (lead && !(searching && lead.at <= this.searchFrom)) {
      if (!this.goal || this.goal.lead !== lead) {
        const a = Math.random() * Math.PI * 2; const r = Math.random() * (lead.r || 0);
        this.setGoal(clamp(lead.x + Math.cos(a) * r, 0.6, map.W - 0.6), clamp(lead.z + Math.sin(a) * r, 0.6, map.D - 0.6), now, 'lead');
        if (this.goal) this.goal.lead = lead;
        this.mode = 'lead';
      }
      if (!this.walk(now, dt)) {
        this.leads = this.leads.filter((l) => l !== lead && !(l.about && l.about === lead.about && l.at <= lead.at));
        this.mode = 'search';
        this.searchUntil = now + rand(3000, 5500);
        this.searchFrom = now;
        this.goal = null;
        this.path = null;
      }
      this.stuckCheck(now);
      return;
    }
    if (searching) {
      if (!this.path || !this.path.length) {
        const c = clamp(M.cellOf(v.x) + Math.round(rand(-2, 2)), 0, map.cols - 1); const r = clamp(M.cellOf(v.z) + Math.round(rand(-2, 2)), 0, map.rows - 1);
        this.setGoal(M.center(c), M.center(r), now, 'search');
      }
      this.walk(now, dt);
      this.stuckCheck(now);
      return;
    }
    // patrol
    this.mode = 'patrol';
    if (!this.path || !this.path.length || now - this.pathAt > 20_000) { this.patrolGoal(now); this.maybeRoll(now); }
    if (!this.walk(now, dt)) this.patrolGoal(now);
    this.stuckCheck(now);
    if (now > this.tauntAt && !v.disguise) { this.tauntAt = now + rand(22_000, 40_000); g.taunt(v); }
  }

  /**
   * A breaker that's on worth going to smash (his claws ready, the exit not open yet): when they're one breaker off
   * opening the exit, the nearest that's on, however far; otherwise only one that's close (nearer still when there's
   * a lead to follow). With more than one of him, the nearest of him goes.
   */
  sabotageTarget(now, lead) {
    const g = this.g; const v = this.v;
    if (g.exitOpen || !g.breakersNeed || now < this.sabNo || v.disguise || g.eventId === 'warzone') return null; // (Warzone: the breakers stay on)
    const on = [...g.breakers.values()].filter((b) => b.done);
    if (!on.length) return null;
    // (one they hacked on is his to rip out any time: ../gear.js)
    const hacked = !g.canUse(v, 'sabotage') ? [] : on.filter((b) => b.hacked && !this.others().some((o) => o.form === 'big' && Math.hypot(b.x - o.x, b.z - o.z) < Math.hypot(b.x - v.x, b.z - v.z) - 4));
    if (hacked.length) return hacked.sort((a, b) => Math.hypot(a.x - v.x, a.z - v.z) - Math.hypot(b.x - v.x, b.z - v.z))[0];
    if (!g.ready(v, 'sabotage', now) || !g.canUse(v, 'sabotage')) return null;
    if (on.length < g.breakersNeed - 1) return null; // (only when they're a breaker off the exit: the rest of the time, he hunts them)
    let best = null; let bd = Infinity;
    for (const b of on) {
      const d = Math.hypot(b.x - v.x, b.z - v.z);
      if (d >= bd || this.others().some((o) => o.form === 'big' && Math.hypot(b.x - o.x, b.z - o.z) < d - 4)) continue;
      bd = d; best = b;
    }
    return best;
  }

  /** Over to that breaker (growing first, if he's his ball), and tear it out once he's up against it. */
  toBreaker(b, now, dt) {
    const g = this.g; const v = this.v;
    this.mode = 'sabotage';
    if (g.breakerInReach(v) === b) {
      if (v.form === 'ball') { g.ability(v, 'form', v.yaw, 0, now); return; }
      if (g.ability(v, 'sabotage', v.yaw, 0, now)) { this.goal = null; this.path = null; this.leads = this.leads.filter((l) => l.kind !== 'breaker' || Math.hypot(l.x - b.x, l.z - b.z) > 3); return; }
    }
    if (!this.goal || this.goal.why !== 'sabotage' || this.goal.id !== b.id || !this.path) {
      const f = lookDir(b.yaw);
      this.setGoal(b.x + f[0] * 1.3, b.z + f[2] * 1.3, now, 'sabotage');
      if (this.goal) this.goal.id = b.id;
      if (!this.path) { this.sabNo = now + 8000; this.goal = null; return; }
    }
    if (!this.walk(now, dt, Math.hypot(b.x - v.x, b.z - v.z) < 4 ? [b.x, b.z] : null)) { this.path = null; }
    this.stuckCheck(now);
  }

  /** Somewhere far to get to and nobody in sight: roll there as his ball (he grows back the moment he's near someone). */
  maybeRoll(now) {
    const g = this.g; const v = this.v;
    if (v.form !== 'big' || v.state !== 'hunt' || now < v.cds.form || now < this.rollAt || now < this.boxWant || v.disguise || this.type.walls) return false;
    this.rollAt = now + 3000;
    if (!this.path || this.path.length < 5 || now - this.lastSeenAny < 4000) return false;
    const end = this.path[this.path.length - 1];
    if (Math.hypot(end.x - v.x, end.z - v.z) < 12) return false;
    return g.ability(v, 'form', v.yaw, 0, now);
  }

  /** Where it's worth waiting in a parcel: by a breaker they still need, the open exit, or where they were just heard. */
  ambushSpot(now) {
    const g = this.g; const v = this.v;
    for (const b of g.breakers.values()) if (!b.done && Math.hypot(b.x - v.x, b.z - v.z) < 7) return b;
    if (g.exitOpen && g.map.exit && Math.hypot(g.map.exit.x - v.x, g.map.exit.z - v.z) < 9) return g.map.exit;
    if (g.repair && g.repair.fitted.length && g.map.lift && Math.hypot(g.map.lift.x - v.x, g.map.lift.z - v.z) < 9) return g.map.lift; // (floor 2: they'll be back with the next part)
    const lead = this.bestLead(now);
    if (lead && Math.hypot(lead.x - v.x, lead.z - v.z) < 8 && Math.random() < 0.3) return lead;
    return null;
  }

  /** Get into the nearest of his parcels (walking over to it first). Returns false if there isn't one near. */
  toParcel(now, dt) {
    const g = this.g; const v = this.v;
    if (!g.canUse(v, 'boxes')) { this.boxWant = 0; return false; } // (too hurt to climb into one)
    const p = g.parcelFor(v);
    if (p) { g.ability(v, 'boxes', v.yaw, 0, now); this.boxWant = 0; this.boxFor = rand(25_000, 45_000); this.path = null; this.goal = null; return true; }
    let best = null; let bd = 10;
    for (const pc of g.parcels.values()) {
      if (pc.vi != null) continue;
      const d = Math.hypot(pc.x - v.x, pc.z - v.z);
      if (d < bd) { bd = d; best = pc; }
    }
    if (!best) { this.boxWant = 0; return false; }
    if (!this.goal || this.goal.why !== 'box' || this.goal.id !== best.id) { this.setGoal(best.x, best.z, now, 'box'); if (this.goal) this.goal.id = best.id; }
    if (!this.walk(now, dt, [best.x, best.z])) this.boxWant = 0;
    return true;
  }

  /**
   * Waiting in a parcel: out at whoever comes close enough (after a moment to react); out quietly once he's waited
   * long enough, or there's something better to go after, or it's the last minute.
   */
  boxed(now) {
    const g = this.g; const v = this.v; const D = g.diff;
    if (now < this.boxThink) return;
    this.boxThink = now + 150;
    const prey = g.aliveHiders().find((h) => Math.hypot(h.p[0] - v.x, h.p[2] - v.z) < D.reach + 0.9 && this.M.los(g.map, [v.x, v.z], [h.p[0], h.p[2]], g.blockRects));
    if (prey) {
      if (!this.ambushAt) this.ambushAt = now + D.think * 0.5;
      if (now >= this.ambushAt) { this.ambushAt = 0; g.climbOut(v, now, 'burst'); }
      return;
    }
    this.ambushAt = 0;
    const waited = now - v.boxAt;
    const lead = this.bestLead(now);
    const better = lead && waited > 8000 && ['breaker', 'scream', 'exit', 'reveal', 'parcel'].includes(lead.kind) && Math.hypot(lead.x - v.x, lead.z - v.z) > 10;
    // (someone's just climbed into one of his parcels, or opened one: out, and after them)
    const parcel = this.leads.some((l) => this.boxLead(l, now)) && waited > 1500;
    if (waited > (this.boxFor || 30_000) || better || parcel || g.finalOn) { g.climbOut(v, now, 'quiet'); if (parcel) this.boxWant = 0; }
  }

  /**
   * Blind (a flashbang): he lurches about slowly, turning this way and that, and takes anyone he walks into.
   */
  stumble(now, dt) {
    const g = this.g; const v = this.v; const map = g.map;
    if (!this.path || !this.path.length || now > this.stumbleAt) {
      this.stumbleAt = now + rand(800, 1700);
      const f = lookDir(v.yaw + rand(-1.8, 1.8));
      this.path = [{ x: clamp(v.x + f[0] * 2.5, 0.6, map.W - 0.6), z: clamp(v.z + f[2] * 2.5, 0.6, map.D - 0.6) }];
    }
    if (!this.walk(now, dt)) this.path = null;
    for (const h of g.aliveHiders()) if (Math.hypot(h.p[0] - v.x, h.p[2] - v.z) < 1.3 && g.tryGrab(v, h.id, now)) return;
  }

  /**
   * His parcels: one of them could be hiding in one (Verity 2: ./gear.js). He goes and tears open one where he heard
   * something, or saw someone climb in; now and then, one he's passing. Returns true while he's on his way to one.
   */
  parcelCheck(now, dt, lead) {
    const g = this.g; const v = this.v;
    if (!g.parcels.size || v.disguise || !this.boxHiders()) { this.openP = null; return false; }
    let p = this.openP && g.parcels.get(this.openP);
    if (!p || p.vi != null) { this.openP = null; p = null; }
    if (!p && now >= this.parcelThink) {
      this.parcelThink = now + 1500;
      // (by where he heard something, or saw someone climb in: every fresh lead, not just the best one)
      const leads = this.leads.filter((l) => now - l.at < 10_000).concat(lead ? [lead] : []);
      let best = null; let bs = -Infinity;
      for (const q of g.parcels.values()) {
        if (q.vi != null || this.checkedP.has(q.id)) continue;
        const d = Math.hypot(q.x - v.x, q.z - v.z);
        let sc = -d * 0.5;
        for (const l of leads) if (Math.hypot(l.x - q.x, l.z - q.z) < 3.5) sc = Math.max(sc, (l.kind === 'parcel' ? 20 : 8) - d * 0.2);
        if (d > 14 && sc <= 0) continue;
        if (sc > bs) { bs = sc; best = q; }
      }
      // (a lead by one: nearly always; otherwise now and then, and only when one of them can hide in them at all, the
      // way a person playing him would remember who does)
      if (best && Math.random() < (bs > 0 ? 0.9 : 0.08)) { p = best; this.openP = best.id; }
    }
    if (!p) return false;
    this.mode = 'parcel';
    const d = Math.hypot(p.x - v.x, p.z - v.z);
    if (v.form === 'ball') {
      if (d < 6) { g.ability(v, 'form', v.yaw, 0, now); return true; } // (his ball can't tear anything open: grow, close by)
    } else if (d < g.diff.reach + 1.5) {
      v.yaw = yawTo(p.x - v.x, p.z - v.z);
      if (!g.vOpenParcel(v, now)) { this.checkedP.add(p.id); this.openP = null; }
      this.path = null; this.goal = null;
      return true;
    }
    // (to the middle of its cell: the parcel itself may be tucked somewhere too tight for all of him)
    if (!this.goal || this.goal.why !== 'open' || this.goal.id !== p.id || !this.path) { const M = this.M; this.setGoal(M.center(M.cellOf(p.x)), M.center(M.cellOf(p.z)), now, 'open'); if (this.goal) this.goal.id = p.id; }
    if (!this.walk(now, dt, d < 5 ? [p.x, p.z] : null)) {
      v.yaw = yawTo(p.x - v.x, p.z - v.z);
      if (!(v.form === 'big' && d < 4.2 && g.vOpenParcel(v, now))) this.checkedP.add(p.id);
      this.openP = null;
    }
    this.stuckCheck(now);
    return true;
  }

  stuckCheck(now) {
    const v = this.v;
    if (Math.hypot(v.x - this.moved.x, v.z - this.moved.z) > 0.6) { this.moved = { x: v.x, z: v.z, t: now }; return; }
    if (now - this.moved.t > 3000 && v.state === 'hunt') {
      this.moved.t = now;
      this.path = null;
      this.goal = null;
      this.leads = this.leads.filter((l) => Math.hypot(l.x - v.x, l.z - v.z) > 3);
      this.patrolGoal(now);
    }
  }

  /** Chasing and getting nowhere (caught on something): back to the middle of the cell, then work out the way again. */
  chaseStuck(now) {
    const v = this.v; const M = this.M;
    if (Math.hypot(v.x - this.moved.x, v.z - this.moved.z) > 0.6) { this.moved = { x: v.x, z: v.z, t: now }; return; }
    if (now - this.moved.t < 2500) return;
    this.moved = { x: v.x, z: v.z, t: now };
    this.path = [{ x: M.center(M.cellOf(v.x)), z: M.center(M.cellOf(v.z)) }];
    this.pathAt = now + 800;
  }

  patrolGoal(now) {
    const g = this.g; const v = this.v; const M = this.M; const map = g.map;
    // a brain he dropped, lying there: go and get it back (most of the time)
    let brain = null; let bd = Infinity;
    for (const it of g.items.values()) {
      if (it.kind !== 'brain') continue;
      const d = Math.hypot(it.x - v.x, it.z - v.z);
      if (d < bd) { bd = d; brain = it; }
    }
    if (brain && Math.random() < 0.7) { this.setGoal(brain.x, brain.z, now, 'patrol'); if (this.path) return; }
    // where they'll bring a brain back to: their bodies
    const bodies = [...g.hiders.values()].filter((o) => o.status === 'eaten' && [...g.hiders.values()].some((x) => x.brain === o.id));
    let best = null; let bs = -Infinity;
    const breakers = [...g.breakers.values()];
    const ex = map.exit;
    const guard = Boolean(ex) && (g.exitOpen || breakers.filter((b) => b.done).length >= g.breakersNeed - 1 && g.breakersNeed > 0);
    const vt = g.botsNuke() && map.vault; const vsw = [...g.vaultSw.values()]; // (floor 3 only: the one-floor round's vault is the people's business)
    const unlocked = vt && vsw.filter((b) => !b.done).length <= 1;
    // (floor 2: the elevator, once parts are going in; and the parts still lying out there: they'll come for them)
    const P = g.repair; const lf = map.lift;
    const fitting = Boolean(P && lf && !g.exitOpen && P.fitted.length);
    const loose = P ? [...g.items.values()].filter((it) => it.kind === 'part') : [];
    const others = this.others();
    for (let k = 0; k < 18; k++) {
      const c = Math.floor(Math.random() * map.cols); const r = Math.floor(Math.random() * map.rows);
      const i = r * map.cols + c;
      const x = M.center(c); const z = M.center(r);
      const d = Math.hypot(x - v.x, z - v.z);
      let s = Math.min(90, (now - this.visited[i]) / 1000) * 0.12 - d * 0.06 + Math.random() * 3;
      if (breakers.some((b) => !b.done && !b.broken && Math.abs(b.c - c) + Math.abs(b.r - r) <= 1)) s += 6; // (not one he smashed: he's done with that)
      if (guard && Math.abs(ex.c - c) + Math.abs(ex.r - r) <= 3) s += g.exitOpen ? 9 : 4;
      if (vt && !g.nuke) {
        // (floor 3: the vault's switches they still need, and the vault itself once they're nearly all on)
        if (vsw.some((b) => !b.done && Math.abs(b.c - c) + Math.abs(b.r - r) <= 1)) s += 4;
        if (Math.abs(vt.c - c) + Math.abs(vt.r - r) <= 2) s += vt.open || unlocked ? 8 : 1.5;
      }
      if (g.lightAt(x, z, now) < 0.25) s += 1.5;
      if (fitting && Math.abs(lf.fc - c) + Math.abs(lf.fr - r) <= 3) s += 2.5 + P.fitted.length * 1.5;
      if (loose.length && loose.some((it) => Math.abs(M.cellOf(it.x) - c) + Math.abs(M.cellOf(it.z) - r) <= 1)) s += 3;
      if (bodies.some((o) => M.cellOf(o.p[0]) === c && M.cellOf(o.p[2]) === r)) s += 8;
      if (d < 5) s -= 6;
      // (spread out: not where another of him is already)
      for (const o of others) { const od = Math.hypot(x - o.x, z - o.z); if (od < 12) s -= (12 - od) * 0.6; }
      if (s > bs) { bs = s; best = { x, z }; }
    }
    if (best) this.setGoal(best.x, best.z, now, 'patrol');
  }

  /** Somewhere a few cells away that the shooter can't see. */
  retreatFrom(shooter, now) {
    const g = this.g; const v = this.v; const M = this.M; const map = g.map;
    const dist = M.distances(map, M.cellOf(v.x), M.cellOf(v.z));
    let best = null; let bs = -Infinity;
    for (let i = 0; i < dist.length; i++) {
      if (dist[i] < 2 || dist[i] > 6) continue;
      const c = i % map.cols; const r = Math.floor(i / map.cols);
      const x = M.center(c); const z = M.center(r);
      if (M.los(map, [shooter.p[0], shooter.p[2]], [x, z], g.blockRects)) continue;
      const s = Math.hypot(x - shooter.p[0], z - shooter.p[2]) - dist[i] * 0.8 + Math.random();
      if (s > bs) { bs = s; best = { x, z }; }
    }
    if (!best) return false;
    this.setGoal(best.x, best.z, now, 'retreat');
    this.mode = 'retreat';
    return Boolean(this.path);
  }

  // ---------------------------------------------------------- abilities
  useAbilities(now, target) {
    const g = this.g; const v = this.v; const M = this.M; const map = g.map; const T = this.type;
    if (now < this.nextThink || v.state !== 'hunt') return;
    this.nextThink = now + 250;
    const ready = (k) => g.ready(v, k, now) && g.canUse(v, k); // (too hurt, under a third of his health: only his ball and his kill)
    const alive = g.aliveHiders();
    // the Lord: his copies, all over the level, once the hunt's on (and now and then sent away and called again, so
    // they're somewhere else)
    if (T.special === 'decoys' && ready('decoys')) {
      if (!g.decoys.size && now - g.huntAt > 6000 && now - this.decoysAt > 4000) { this.decoysAt = now; g.ability(v, 'decoys', v.yaw, 0, now); return; }
      if (g.decoys.size && now - this.decoysAt > 80_000 && !target) { this.decoysAt = now - 76_000; g.ability(v, 'decoys', v.yaw, 0, now); return; }
    }
    // a breaker that's on, right by him, with them over halfway to the exit: tear it out (it costs him nothing, even mid-chase)
    const halfway = [...g.breakers.values()].filter((b) => b.done).length * 2 >= g.breakersNeed;
    if (v.form === 'big' && !v.disguise && halfway && ready('sabotage') && !g.exitOpen && g.breakerInReach(v) && g.ability(v, 'sabotage', v.yaw, 0, now)) return;
    if (target) {
      const dx = target.p[0] - v.x; const dz = target.p[2] - v.z; const d = Math.hypot(dx, dz);
      const yaw = yawTo(dx, dz);
      // Falsity: someone he can see, a way off: he's one of them now, walking up (the grab is the end of it)
      if (T.special === 'disguise' && !v.disguise && v.form === 'big' && ready('disguise') && d > 6 && d < 30 && alive.length >= 2) { if (g.ability(v, 'disguise', v.yaw, 0, now)) return; }
      if (v.disguise) return; // (no lunging, no walking through walls: he's walking up like one of them)
      // Obesity (too slow to run anyone down): someone well inside where he'd land (it's the end of them, walls or no
      // walls), jump
      if (T.special === 'jump' && v.form === 'big' && ready('jump') && d < g.ABILITY.jump.radius - 0.6) { if (g.ability(v, 'jump', yaw, 0, now)) return; }
      const lungeFrom = T.id === 'cruelty' ? 11 : 9; // (Cruelty goes for it from further off)
      if (v.form === 'big' && ready('lunge') && !g.G.legDown(g.limbSnap(v), now) && d > 2.6 && d < lungeFrom && (T.walls || M.walkable(map, { x: v.x, z: v.z }, { x: target.p[0], z: target.p[2] }, 0.45, g.blockRects))
        && Math.abs(angDiff(v.yaw, yaw)) < 0.5) { g.ability(v, 'lunge', yaw, 0, now); return; }
      if (!T.walls && ready('noclip') && d < 5.5 && !M.los(map, [v.x, v.z], [target.p[0], target.p[2]], null)) {
        const pathLen = this.path ? this.path.length * 2.5 : 99;
        if (pathLen > 10 && M.raycast(map, v.x, v.z, dx / d, dz / d, 2.6, null) < 2.6) { v.yaw = yaw; if (g.ability(v, 'noclip', yaw, 0, now)) return; }
      }
      if (ready('blackout') && alive.length >= 2 && (target.f & 1) === 0 && g.lightAt(target.p[0], target.p[2], now) > 0.6 && d > 10) { g.ability(v, 'blackout', yaw, 0, now); return; }
      return;
    }
    const since = now - this.lastSeenAny;
    const lead = this.bestLead(now);
    // Obesity: something he's just heard, close, behind the walls: jump (they come down, and whoever it was is stunned)
    if (T.special === 'jump' && v.form === 'big' && ready('jump') && lead && now - lead.at < 2000 && Math.hypot(lead.x - v.x, lead.z - v.z) < g.ABILITY.jump.radius - 0.8) {
      if (g.ability(v, 'jump', v.yaw, 0, now)) return;
    }
    // his parcels: somewhere they'll come (a breaker they need, the exit), nobody about: send for them, and wait in one
    if (ready('boxes') && since > 9000 && !g.parcels.size && now >= this.boxWant && !v.disguise && this.ambushSpot(now)) {
      if (g.ability(v, 'boxes', v.yaw, 0, now)) { this.boxWant = now + 9000; this.path = null; this.goal = null; return; }
    }
    if (ready('sense') && since > 25_000 && alive.length) { g.ability(v, 'sense', v.yaw, 0, now); return; }
    if (ready('ghost') && since > 10_000) {
      const to = lead || this.farGuess(now);
      if (to) { g.ability(v, 'ghost', v.yaw, 0, now, { x: to.x, z: to.z }); return; }
    }
    if (lead && ready('flicker')) {
      const d = Math.hypot(lead.x - v.x, lead.z - v.z);
      if (d < 26 && g.lightAt(lead.x, lead.z, now) > 0.6) { g.ability(v, 'flicker', v.yaw, 0, now, { x: lead.x, z: lead.z }); return; }
    }
    if (ready('blackout') && (g.finalOn || alive.length >= 3) && since > 15_000) { g.ability(v, 'blackout', v.yaw, 0, now); return; }
  }

  /** Where he'd guess someone is when he has nothing to go on: somewhere he hasn't looked in a while. */
  farGuess(now) {
    const g = this.g; const v = this.v; const M = this.M; const map = g.map;
    let best = null; let bs = -Infinity;
    for (let k = 0; k < 14; k++) {
      const c = Math.floor(Math.random() * map.cols); const r = Math.floor(Math.random() * map.rows);
      const x = M.center(c); const z = M.center(r);
      const d = Math.hypot(x - v.x, z - v.z);
      if (d < 8 || d > 40) continue;
      const s = (now - this.visited[r * map.cols + c]) / 1000 + Math.random() * 10;
      if (s > bs) { bs = s; best = { x, z }; }
    }
    return best;
  }
}

// =================================================================== hiders
const AIM = { easy: 0.085, normal: 0.05, hard: 0.025, hacker: 0.008 };
const REACT = { easy: 950, normal: 600, hard: 320, hacker: 120 };
/** How close Falsity, looking like one of them, can get before a bot sees it isn't (m). */
const SPOT_FALSITY = 4;
/** How close he has to be before a bot opens up, with each gun (every round counts: wait till he's close). */
const RANGE = { carbine: 13, pistol: 13, revolver: 15, shotgun: 8, rifle: 17, minigun: 15, flamer: 6.8, sniper: 30, orbital: 40 };

/**
 * Where in the elevator car a bot waits (k: its place in the queue): spread round the car, the back first, out of the
 * doorway (car-local: along, toward its doors; across).
 */
const CAR_SPOTS = [[-0.62, -0.55], [-0.62, 0.55], [-0.62, 0], [0, -0.6], [0, 0.6], [0, 0], [0.4, -0.55], [0.4, 0.55], [0.4, 0]];
function carSpot(M, L, k) {
  const [a, b] = CAR_SPOTS[k % CAR_SPOTS.length];
  const [dx, dz] = M.DIRS[L.side];
  return { x: L.cx + dx * a - dz * b, z: L.cz + dz * a + dx * b };
}

class HiderBot {
  constructor(game, id, level = 'normal') {
    this.g = game;
    this.M = game.M;
    this.id = id;
    this.level = AIM[level] ? level : 'normal';
    const map = game.map;
    this.visited = new Float64Array(map.cols * map.rows);
    this.path = null;
    this.goal = null;
    this.mode = 'explore';
    this.stamina = 1;
    this.known = new Set(); // breakers and items it has seen
    this.threat = null; // { x, z, t }
    this.sawAt = 0;
    this.nextShot = 0;
    this.lastBlockAt = 0;
    this.hideUntil = 0;
    this.lookAt = 0;
    this.thinkAt = 0;
    this.lastCell = -1;
    this.prevCell = -1;
    this.moved = { x: 0, z: 0, t: Date.now() };
    this.wantYaw = Math.random() * 6.28;
    this.lured = null;
    this.checked = new Set(); // his parcels it's dealt with (shot, looked in, or let be)
    this.noPress = 0; // (no way to the nuke's button just now: not till then)
    this.wantPart = null; // (floor 2: the part it's on its way to get)
    this.gearAt = 0; // (when it last thought about its ability: ./gear.js)
    this.lookAway = null; // (a flashbang it threw: it looks away from where it'll go off, till then)
    this.boxSince = 0; this.calmSince = 0; // (in one of his parcels: since when, and since when he's been far off)
    this.hackFor = 0; // (at the laptop: when it'll be done)
  }

  get h() { return this.g.hiders.get(this.id); }

  /** Brought back: on its feet where it fell, knowing nothing new. */
  revived() {
    this.path = null; this.goal = null; this.mode = 'explore'; this.threat = null; this.sawAt = 0; this.moved = { x: this.h.p[0], z: this.h.p[2], t: Date.now() };
  }

  /** Its motion tracker swept (./gear.js): any of him close on it is a threat to keep clear of. */
  tracked(pts, now) {
    const h = this.h;
    if (!h) return;
    let best = null; let bd = 14;
    for (const q of pts) { const d = Math.hypot(q.x - h.p[0], q.z - h.p[2]); if (d < bd) { bd = d; best = q; } }
    if (best) this.threat = { x: best.x, z: best.z, t: now };
  }

  heard(kind, p, by) {
    const now = Date.now();
    const h = this.h;
    if (!h || h.status !== 'alive') return;
    const d = Math.hypot(p[0] - h.p[0], p[2] - h.p[2]);
    if (kind === 'break' && d < 18) this.threat = { x: p[0], z: p[2], t: now };
    if (kind === 'jump' && d < 9) { this.threat = { x: p[0], z: p[2], t: now }; this.path = null; this.goal = null; } // (Obesity, about to land: get away)
    if (kind === 'shot' && by !== this.id && d < 20 && !this.threat) this.lookAt = now; // someone's shooting at something
  }

  setGoal(x, z, why) {
    const g = this.g; const h = this.h;
    this.goal = { x, z, why };
    this.path = this.M.findPath(g.map, { x: h.p[0], z: h.p[2] }, { x, z }, g.hiderPath({ blocks: g.blockRects, rad: 0.36 })) || null; // (round objects: ./objects.js)
  }

  /**
   * Which of him to worry about: one that's got someone (to shoot him off them), or the nearest that it can tell is
   * him (Falsity looking like one of them gives himself away close up: SPOT_FALSITY m).
   */
  foe(me) {
    const g = this.g;
    const known = g.vs.filter((o) => g.verityPresent(o) && !g.apart(o, this.h) && (!o.disguise || Math.hypot(o.x - me[0], o.z - me[1]) < SPOT_FALSITY));
    const grabbing = known.find((o) => o.state === 'grab' && o.victim !== this.id && Math.hypot(o.x - me[0], o.z - me[1]) < 22);
    if (grabbing) return grabbing;
    let best = null; let bd = Infinity;
    for (const o of known.length ? known : g.vs) { const d = Math.hypot(o.x - me[0], o.z - me[1]); if (d < bd) { bd = d; best = o; } }
    return best;
  }

  update(now, dt) {
    const g = this.g; const h = this.h; const M = this.M; const map = g.map;
    if (!h || h.status !== 'alive') return;
    // (a Med Kit, swatted flat: straight back up, if he isn't right there to take it the moment it is: ./gear.js)
    if (h.gear === 'medkit' && h.gs && h.gs.n > 0 && !h.knock && now < (h.knockedUntil || 0) && now >= this.gearAt) {
      this.gearAt = now + 300;
      const o = g.nearestV(h.p[0], h.p[2]);
      if (!o.v || o.d > 5 || o.v.state !== 'hunt') g.gearAction(h, { k: 'use' }, now);
    }
    if (h.flame && h.flame.on && now > (this.flameUntil || 0)) g.flameOff(h, now, 'let go'); // (its flamethrower: off once it stops wanting it)
    if (h.knock || now < h.dazedUntil || h.crawl) { this.path = null; h.f &= ~12; return; } // (swatted, or knocked silly: it can't do a thing. Shrunk: crawling through a mouse hole)
    if (now < (h.blindUntil || 0)) { this.path = null; h.f &= ~12; h.r = [h.r[0] + rand(-0.06, 0.06), 0]; return; } // (a flashbang: white, for a few seconds)
    const me = [h.p[0], h.p[2]];
    const v = this.v = this.foe(me);
    if (g.boxed(h)) { this.inBox(now, v); return; } // (in one of his parcels: ./gear.js)
    if (h.gs && h.gs.hack) { this.atLaptop(now, v); return; }
    // what it notices
    const present = g.verityPresent(v) && (!v.disguise || Math.hypot(v.x - me[0], v.z - me[1]) < SPOT_FALSITY) && g.phase === 'hunt';
    const vd = Math.hypot(v.x - me[0], v.z - me[1]);
    let sees = false;
    if (present) {
      const lit = g.lightAt(v.x, v.z, now) > 0.25;
      // (in the Mist, nobody sees far; in the deeper levels' dark, as far as your flashlight, if he's in its beam)
      const beam = g.levelRules.beam && (h.f & 1) && vd > 0.1 && ((v.x - me[0]) * lookDir(h.r[0])[0] + (v.z - me[1]) * lookDir(h.r[0])[2]) / vd > 0.7;
      const nv = h.gear === 'nvg' && h.gs && h.gs.on; // (night vision: the dark's as good as lit)
      const far = g.eventId === 'mist' ? 8 : lit ? 26 : nv ? 22 : beam ? 17 : 9;
      if (vd < far && M.los(map, me, [v.x, v.z], g.blockRects)) sees = true;
      else if (vd < (M.wadeHim(map, v.x, v.z) < 1 ? 11 : 7) || (now < v.lungeUntil && vd < 14)) this.threat = { x: v.x, z: v.z, t: now }; // heard him (further, splashing through the Poolrooms' water)
    }
    if (sees) { if (!this.sawAt) this.sawAt = now; this.threat = { x: v.x, z: v.z, t: now }; } else this.sawAt = 0;
    const reacted = sees && now - this.sawAt > REACT[this.level];
    if (now >= this.thinkAt) {
      this.thinkAt = now + 500;
      this.discover(now);
      if (h.fear > 75 && h.water > 0) g.drink(h, now);
      if (h.ammo === 0 && h.reserve > 0) g.reload(h, now);
      if (g.parcels.size && g.phase === 'hunt' && !sees) this.parcels(now);
    }
    // a ghost in view: shoot it (if there's ammo to spare); one of the Lord's copies close by, the same
    if (h.ammo > 0 && now >= this.nextShot && !sees) {
      for (const gh of g.ghosts.values()) {
        const d = Math.hypot(gh.x - me[0], gh.z - me[1]);
        if (d < 14 && M.los(map, me, [gh.x, gh.z], g.blockRects)) { this.fire([gh.x, 1.7, gh.z], now); break; }
      }
      if (now >= this.nextShot && h.ammo + h.reserve > g.G.roundsFor(h.gun, 6)) {
        for (const dc of g.decoys.values()) {
          const f = lookDir(dc.yaw); const d = Math.hypot(dc.x - me[0], dc.z - me[1]);
          if (d < 9 && M.los(map, me, [dc.x, dc.z], g.blockRects)) { this.fire(g.decoyForm(dc) === 'ball' ? [dc.x, 0.25, dc.z] : [dc.x + f[0] * 1.6, 1.5, dc.z + f[2] * 1.6], now); break; }
        }
      }
    }
    // Infection's zombies: shoot one that's coming (one hit knocks it down), and get away from one that's close (../events.js)
    const zt = g.zombieNear(h, 10);
    if (zt && h.ammo > 0 && now >= this.nextShot && !(sees && vd < zt.d)) this.fire([zt.z.p[0], 1.1, zt.z.p[2]], now);
    this.fleeFrom = zt && zt.d < 4.5 ? { x: zt.z.p[0], z: zt.z.p[2] } : null;
    // decide
    const victim = present && v.state === 'grab' && v.victim !== this.id ? g.hiders.get(v.victim) : null;
    const flamer = g.gunFor(h).mode === 'flame'; // (a flamethrower: it only works close, and it backs off with the tank nearly dry)
    const brave = flamer ? 2.6 : { easy: 6.5, normal: 5, hard: 4, hacker: 3.5 }[this.level];
    const dry = flamer ? h.ammo + h.reserve < 15 : h.ammo + h.reserve === 0;
    // (in the elevator, waiting for the others: it holds on in there and shoots, rather than run out past him; not
    // with him in there too)
    const lift = g.exitOpen && g.liftExit();
    const inCar = lift && M.inCar(map, me[0], me[1], 0);
    const holdCar = inCar && !g.vInCar(v) && (vd > 2.6 || v.state === 'down');
    // (floor 2: shut in the stuck car, pry its doors; carrying a part, take it back and fit it)
    const jammed = Boolean(g.lift && g.lift.jammed) && M.inCar(map, me[0], me[1], 0);
    const fetched = Boolean(g.repair && h.part && !g.exitOpen && g.lift && !g.lift.jammed);
    // (the nuke's on its way: away from every one of him, whether it can see him or not: the siren says it all)
    const blast = g.nuke && !g.nuke.done ? g.nearestV(me[0], me[1], (o) => !['gone', 'nuked'].includes(o.state)) : null;
    let mode;
    const war = g.eventId === 'warzone'; // (Warzone: a fight: after him, restocking, but backing off when he's right there: ../warzone.js)
    const hunting = g.eventId === 'hunting'; // (Hunting Season: they hunt him: never flee, go after him: ./events.js)
    const pull = g.darkPull(this, me, now); // (the Closing Dark: in it, or it's coming: inside the line first)
    const box = (hunting || war) && h.gun !== 'orbital' && (flamer ? h.ammo + h.reserve < 15 : h.ammo + h.reserve < g.G.roundsFor(h.gun, 2)) ? this.ammoBox() : null; // (Hunting Season: nearly dry: a box it knows of first)
    if (victim && sees && h.ammo + h.reserve > 0 && vd < 22) mode = 'fight';
    else if (this.fleeFrom) mode = 'flee'; // (a zombie within reach of a lunge: away from it)
    else if (box) { mode = 'restock'; if (!this.goal || this.goal.why !== 'item' || this.goal.x !== box.x || this.goal.z !== box.z || !this.path || !this.path.length) this.setGoal(box.x, box.z, 'item'); }
    else if (pull && (g.eventId === 'shrunk' || !(reacted && vd < brave))) mode = 'inward'; // (Shrunk: the pull's a mouse hole: in it, he can't reach them)
    else if (holdCar && reacted && v.state !== 'down' && h.ammo + h.reserve > 0) mode = 'fight';
    else if (holdCar) mode = 'lift';
    else if (!hunting && reacted && v.state !== 'down' && (vd < brave * (war ? 0.6 : 1) || dry || (!war && now < v.rageUntil))) mode = 'flee';
    else if (reacted && v.state !== 'down' && h.ammo > 0 && vd < (RANGE[h.gun] || 13)) mode = 'fight'; // (every round counts: wait till he's close)
    else if (!hunting && !war && this.threat && now - this.threat.t < 3500 && vd < 12 && v.state !== 'down') mode = 'flee';
    else if ((hunting || war) && this.threat && now - this.threat.t < 6000 && v.state !== 'down') { mode = 'explore'; this.lured = { x: this.threat.x, z: this.threat.z, t: now }; }
    else if (blast && blast.v && blast.d < g.nuke.kill + 5) { mode = 'flee'; this.v = blast.v; } // (it's coming: not this close to him)
    else if (now >= this.noPress && g.nukeHelpers().has(this.id)) mode = 'press'; // (a person's on the button, and more hands are needed; on floor 3, theirs)
    else if (g.doorBot() === this.id) mode = 'door'; // (floor 3: every switch on, and it's the nearest to the vault's door)
    else if (jammed) mode = 'pry'; // (floor 2: shut in the car it came up in)
    else if (fetched) mode = 'fit'; // (floor 2: a part for the elevator, back to its panel)
    else if (lift) mode = 'lift';
    else if (g.exitOpen) mode = 'escape';
    else mode = ['flee', 'fight', 'press', 'lift', 'door', 'pry', 'fit', 'inward', 'restock'].includes(this.mode) ? 'explore' : this.mode;
    if (mode !== this.mode) { this.mode = mode; this.path = null; this.goal = null; if (h.holding) g.stopHold(h); if (h.reviving) g.stopRevive(h); if (h.arming) g.stopArm(h); if (h.opening) g.stopDoor(h); if (h.prying) g.stopPry(h); if (h.fitting) g.stopFit(h); this.wantPart = null; }
    // its ability (./gear.js)
    if (h.gear && h.gear !== 'none' && h.gs) { if (this.useGear(now, v, vd, sees, reacted)) return; }
    // walking up to one of his parcels to look inside
    if (this.goal && this.goal.why === 'parcel') {
      const pc = g.parcels.get(this.goal.parcel);
      if (!pc) { this.goal = null; this.path = null; } else if (Math.hypot(pc.x - me[0], pc.z - me[1]) < 2.2) { g.openParcel(h, pc.id, now); this.goal = null; this.path = null; }
    }
    let speed = 1.75; let crouch = false; let run = false; let face = null; let laser = false;
    switch (this.mode) {
      case 'fight': {
        if (sees) this.maybeTnt(now, vd);
        const aimAt = this.aimPoint();
        face = [aimAt[0], aimAt[2]];
        laser = true;
        if (h.ammo > 0 && now >= this.nextShot && Math.abs(angDiff(h.r[0], yawTo(aimAt[0] - me[0], aimAt[2] - me[1]))) < 0.25) this.fire(aimAt, now);
        else if (h.ammo === 0 && sees && vd < 9 && vd > 2.2 && now - (this.tossAt || 0) > 1500) { this.tossAt = now; g.botToss(h, aimAt, now); } // (nothing to shoot: an object at him: ./objects.js)
        // keep some distance (not from in the elevator: there's nowhere to go but past him; a flamethrower: just out of his reach)
        // (Hunting Season: after him, to a few metres off)
        if (hunting) { if (vd > 5 && (!this.path || !this.path.length || now - (this.chaseAt || 0) > 700)) { this.chaseAt = now; this.setGoal(v.x, v.z, 'hunt'); } else if (vd <= 5) this.path = null; } else if (holdCar) this.path = null;
        else if (flamer) { if (vd < 3.6 && (!this.path || !this.path.length)) this.fleeGoal(now); else if (vd >= 3.6) this.path = null; }
        else if (vd < 9 && (!this.path || !this.path.length)) this.fleeGoal(now);
        else if (vd >= 9) this.path = null;
        speed = 1.75;
        break;
      }
      case 'lift': {
        // the elevator's open: in, to a place of its own in the car, and wait there (facing the doors) for the others
        const L = map.lift;
        const k = this.slot ?? (this.slot = Math.max(0, [...g.hiders.keys()].indexOf(this.id)));
        const spot = carSpot(M, L, k);
        if (inCar && Math.hypot(spot.x - me[0], spot.z - me[1]) < 0.4) {
          this.path = null; face = [L.x, L.z];
          if (g.repair && g.lift && !g.lift.called) g.pressButton(h, now); // (floor 2: its button, so it goes once they're all in)
        } else if (!this.path || !this.goal || this.goal.why !== 'lift') {
          this.setGoal(spot.x, spot.z, 'lift');
          if (!this.path) this.setGoal(M.center(L.c), M.center(L.r), 'lift');
          if (!this.path) this.unblock(L, now); // (a block in the way: one of its own, it picks back up)
        }
        run = !inCar && this.stamina > 0.3 && vd < 20;
        speed = run ? 3.7 * g.runMul : 1.75;
        break;
      }
      case 'pry': {
        // floor 2: shut in the car it came up in, with the others: push at the jammed doors till they give
        const L = map.lift;
        this.path = null;
        face = [L.x, L.z];
        if (!h.prying) g.startPry(h, now);
        break;
      }
      case 'fit': {
        // floor 2: the part it's carrying, back to the elevator and into the panel at the back of the car
        const L = map.lift; const pa = g.panelAt();
        const spot = carSpot(M, L, 2); // (the back of the car, in the middle)
        const there = M.inCar(map, me[0], me[1], 0) && Math.hypot(pa.x - me[0], pa.z - me[1]) < g.PT.PART.reach - 0.6;
        if (there) { this.path = null; face = [pa.x, pa.z]; if (!h.fitting) g.startFit(h, now); } else if (!this.path || !this.goal || this.goal.why !== 'fit') {
          this.setGoal(spot.x, spot.z, 'fit');
          if (!this.path) this.unblock(L, now);
        }
        run = !h.fitting && this.stamina > 0.3; // (back with it as fast as it can: a person would sprint)
        speed = run ? 3.7 * g.runMul : 1.75;
        break;
      }
      case 'door': {
        // floor 3, every switch on: to the vault's door, and hold it (ten seconds) till it swings open
        const vt = g.vault; const mv = map.vault;
        if (!vt || vt.open || g.nuke) { this.mode = 'explore'; this.path = null; this.goal = null; break; }
        const [dx, dz] = M.DIRS[mv.side];
        const sx = mv.x + dx * 0.9; const sz = mv.z + dz * 0.9;
        if (Math.hypot(sx - me[0], sz - me[1]) < 0.5 || Math.hypot(vt.dx - me[0], vt.dz - me[1]) < M.REACH - 0.4) {
          this.path = null;
          face = [vt.dx, vt.dz];
          if (!h.opening && !(vt.door && vt.door.by !== h.id)) g.startDoor(h, now);
        } else if (!this.path) { this.setGoal(sx, sz, 'door'); if (!this.path) { this.mode = 'explore'; this.goal = null; } }
        run = !h.opening && this.stamina > 0.3;
        speed = run ? 3.7 * g.runMul : 1.75;
        break;
      }
      case 'flee': {
        const toBox = this.goal && this.goal.why === 'box' && this.path && this.path.length; // (making for one of his parcels to hide in)
        const from = this.fleeFrom || v; // (a zombie, or him)
        if (!toBox && (!this.path || !this.path.length || (this.goal && Math.hypot(this.goal.x - from.x, this.goal.z - from.z) < 6))) this.fleeGoal(now);
        run = this.stamina > 0.05;
        speed = run ? 3.7 * g.runMul : 1.75;
        this.maybeBlock(now, vd);
        if (sees) this.maybeTnt(now, vd);
        // a shot over the shoulder now and then
        if (sees && h.ammo > 0 && vd < Math.min(12, RANGE[h.gun] || 12) && now >= this.nextShot && Math.random() < 0.35) {
          this.fire(this.aimPoint(true), now, 1.8);
          this.nextShot = now + rand(700, 1200);
        }
        break;
      }
      case 'inward': {
        // the Closing Dark: inside the line, quick
        if (pull && (!this.path || !this.goal || this.goal.why !== 'inward' || Math.hypot(this.goal.x - pull.x, this.goal.z - pull.z) > 0.5)) this.setGoal(pull.x, pull.z, 'inward');
        run = this.stamina > 0.05;
        speed = run ? 3.7 * g.runMul : 1.75;
        break;
      }
      case 'escape': {
        const ex = map.exit;
        const ox = ex.x + ex.out[0] * 1.6; const oz = ex.z + ex.out[1] * 1.6;
        if (!this.goal || this.goal.why !== 'exit') {
          const inX = ex.x - ex.out[0] * 1.2; const inZ = ex.z - ex.out[1] * 1.2;
          this.setGoal(inX, inZ, 'exit');
          if (this.path) this.path.push({ x: ox, z: oz });
        }
        run = this.stamina > 0.3 && vd < 20;
        speed = run ? 3.7 * g.runMul : 1.75;
        g.escape(h, now);
        break;
      }
      case 'breaker': {
        const b = this.goal && g.switchOf(this.goal.id);
        if (!b || b.done) { this.mode = 'explore'; this.path = null; this.goal = null; break; }
        const via = g.mirrorVia(h, b); // (The Other Side: it's on the other side: through the nearest mirror first)
        if (via) { if (!this.path || !this.goal || this.goal.why !== 'mirror') { this.setGoal(via.x, via.z, 'mirror'); if (this.goal) this.goal.id = b.id; else { this.mode = 'explore'; this.goal = null; } if (this.path) this.path.push({ x: via.x, z: via.z }); } break; }
        const f = lookDir(b.yaw);
        const sx = b.x + f[0] * 1.0; const sz = b.z + f[2] * 1.0;
        if (Math.hypot(sx - me[0], sz - me[1]) < 0.5 || Math.hypot(b.x - me[0], b.z - me[1]) < M.REACH - 0.5) {
          this.path = null;
          face = [b.x, b.z];
          if (h.holding !== b.id) h.holding = b.id;
        } else if (!this.path) { this.setGoal(sx, sz, 'breaker'); if (this.goal) this.goal.id = b.id; }
        break;
      }
      case 'press': {
        // helping hold the nuke's button: into the vault, and hold it down (till it goes, or they let go)
        const vt = g.vault;
        if (Math.hypot(vt.x - me[0], vt.z - me[1]) < M.REACH - 0.6) {
          this.path = null;
          face = [vt.x, vt.z];
          if (!h.arming) g.startArm(h, now);
        } else if (!this.path) {
          this.setGoal(M.center(map.vault.c) + rand(-0.3, 0.3), M.center(map.vault.r) + rand(-0.3, 0.3), 'press');
          if (!this.path) { this.mode = 'explore'; this.goal = null; this.noPress = now + 3000; }
        }
        run = this.stamina > 0.3 && !h.arming;
        speed = run ? 3.7 * g.runMul : 1.75;
        break;
      }
      case 'revive': {
        // a brain to take back: to their body, then hold it there till they're up
        const o = h.brain && g.hiders.get(h.brain);
        if (!o || !g.brainOut(o.id)) { this.mode = 'explore'; this.path = null; this.goal = null; break; }
        if (Math.hypot(o.p[0] - me[0], o.p[2] - me[1]) < M.REACH - 0.5) {
          this.path = null;
          face = [o.p[0], o.p[2]];
          crouch = true;
          if (!h.reviving) g.startRevive(h, o.id, now);
        } else if (!this.path) { this.setGoal(o.p[0], o.p[2], 'revive'); if (!this.path) { this.mode = 'explore'; this.goal = null; } }
        break;
      }
      case 'restock': run = this.stamina > 0.3; speed = run ? 3.7 * g.runMul : 1.75; break; // (Hunting Season: to the box: picked up as it passes)
      case 'hide': {
        crouch = true; speed = 0.95;
        if (now > this.hideUntil || now - h.anchor.t > g.diff.linger * 0.6) { this.mode = 'explore'; this.path = null; this.goal = null; }
        break;
      }
      default: { // explore
        if (this.lured && now - this.lured.t < 15_000 && (!this.goal || this.goal.why !== 'lured')) { this.setGoal(this.lured.x, this.lured.z, 'lured'); this.lured = null; }
        if (!this.path || !this.path.length) this.exploreGoal(now);
        // (floor 2: on its way to a part it knows about: hurry)
        if (this.wantPart && this.stamina > 0.5) { run = true; speed = 3.7 * g.runMul; }
      }
    }
    // move (slower with one of the elevator's parts: g.PT carrySpeed; wading a channel: M.WADE)
    if (h.part) speed *= g.PT.carrySpeed(h.part);
    if (g.heist && g.heist.carrier === this.id) speed *= g.E.CASHOUT.slow; // (Cashout: the cash box is heavy: ../cashout.js)
    if (this.M.wading(g.map, me[0], me[1])) speed *= this.M.WADE.speed;
    if (h.gear === 'shield' && h.gs && h.gs.on) { run = false; speed = Math.min(speed, 1.75) * g.gearDef(h, 'shield').speed; } // (the shield up: slow, and no running)
    const stim = g.stimState(h, now); // (the Adrenaline Shot: flying, then the crash: ./gear.js)
    if (stim === 'rush' && (run || this.mode === 'flee')) { run = true; speed = 3.7 * g.runMul * g.gearDef(h, 'stim').speed; } else if (stim === 'crash') { run = false; speed = Math.min(speed, 1.75) * g.GR.GEAR.stim.slow; }
    let moving = false;
    if (this.path && this.path.length && (this.mode !== 'breaker' || h.holding !== (this.goal && this.goal.id)) && !h.reviving && !h.arming && !h.opening && !h.prying && !h.fitting) {
      let wp = this.path[0];
      let dx = wp.x - me[0]; let dz = wp.z - me[1]; let d = Math.hypot(dx, dz);
      while (d < 0.3 && this.path.length > 1) { this.path.shift(); wp = this.path[0]; dx = wp.x - me[0]; dz = wp.z - me[1]; d = Math.hypot(dx, dz); }
      // (an object in the straight way to it: a step round it first, on the path grid: ./objects.js)
      if (d >= 0.3 && g.objIdx && g.objIdx.size && now >= (this.detourAt || 0)) {
        const near = g.objNear(me[0], me[1], Math.min(d, 3) + 0.6).map((o) => o.rc);
        if (near.length && !M.walkable(map, { x: me[0], z: me[1] }, wp, M.HIDER_R, null, near)) {
          this.detourAt = now + 400;
          const dt2 = g.objDetour(me[0], me[1], wp.x, wp.z);
          if (dt2) { this.path.unshift({ x: dt2[0], z: dt2[1], detour: true }); wp = this.path[0]; dx = wp.x - me[0]; dz = wp.z - me[1]; d = Math.hypot(dx, dz); }
        }
      }
      if (d < 0.3) { this.path = null; this.onArrive(now); } else {
        const step = Math.min(d, speed * dt);
        const [nx, nz] = edge(M, map, me[0], me[1], (dx / d) * step, (dz / d) * step, M.HIDER_R, g.hiderSolid(me[0], me[1]), [wp.x, wp.z]); // (objects are solid to them)
        if (Math.abs(nx - me[0]) + Math.abs(nz - me[1]) > 1e-3) moving = true;
        h.p = [Math.round(nx * 100) / 100, 0, Math.round(nz * 100) / 100];
        if (!face) this.wantYaw = yawTo(dx, dz);
      }
    }
    if (face) this.wantYaw = yawTo(face[0] - h.p[0], face[1] - h.p[2]);
    const watch = g.botWatch(this, h, v, sees, now); // (Don't Blink: eyes on him, taking turns: ./events.js)
    if (watch) this.wantYaw = yawTo(watch[0] - h.p[0], watch[1] - h.p[2]);
    if (this.lookAway && now < this.lookAway.until) this.wantYaw = yawTo(h.p[0] - this.lookAway.x, h.p[2] - this.lookAway.z); // (its own flashbang: eyes away)
    if (!moving && !face && now > this.lookAt) { this.lookAt = now + rand(1500, 3500); this.wantYaw += rand(-1.6, 1.6); }
    h.r = [Math.round(turn(h.r[0], this.wantYaw, dt * 7) * 1000) / 1000, this.mode === 'fight' ? 0.05 : 0];
    // stamina
    if (run && moving && g.eventId !== 'adrenaline' && stim !== 'rush') this.stamina = Math.max(0, this.stamina - dt / (this.M.STAMINA.run * g.diff.stamina)); // (Adrenaline: never tires)
    else this.stamina = Math.min(1, this.stamina + dt / (10 * g.diff.stamina));
    const dark = g.lightAt(h.p[0], h.p[2], now) < 0.3;
    h.f = (dark && this.mode !== 'hide' ? 1 : 0) | (crouch ? 2 : 0) | (run && moving ? 4 : 0) | (moving ? 8 : 0) | (laser ? 16 : 0) | (laser ? 32 : 0);
    h.moveAt = now;
    // where it's been
    const cell = M.cellOf(h.p[2]) * map.cols + M.cellOf(h.p[0]);
    if (cell !== this.lastCell) { this.prevCell = this.lastCell; this.lastCell = cell; }
    if (cell >= 0 && cell < this.visited.length) this.visited[cell] = now;
    // stuck?
    if (Math.hypot(h.p[0] - this.moved.x, h.p[2] - this.moved.z) > 0.5) this.moved = { x: h.p[0], z: h.p[2], t: now };
    else if (now - this.moved.t > 4000 && !['hide', 'breaker', 'fight', 'lift', 'door', 'pry', 'fit'].includes(this.mode) && !h.reviving && !h.arming && !h.opening) { this.moved.t = now; this.path = null; this.goal = null; }
    // pick things up as it passes
    for (const it of g.items.values()) {
      if ((it.kind === 'brain' && h.brain) || (it.kind === 'part' && h.part) || it.kind === 'present') continue; // (presents: people's, never a bot's: ./season.js)
      if (Math.hypot(it.x - h.p[0], it.z - h.p[2]) < 1.3) { g.pickup(h, it); break; }
    }
    if (g.exitOpen) g.escape(h, now);
    g.dirty = true;
  }

  onArrive(now) {
    const g = this.g; const h = this.h; const map = g.map;
    if (this.goal && this.goal.why === 'item') this.goal = null;
    else if (this.mode === 'explore' && Math.random() < 0.25 && g.phase === 'hunt') {
      // sit tight in the dark for a while
      if (g.lightAt(h.p[0], h.p[2], now) < 0.3 || this.M.neighbours(map, this.M.cellOf(h.p[0]), this.M.cellOf(h.p[2])).length <= 1) {
        this.mode = 'hide';
        this.hideUntil = now + rand(9000, 18_000);
      }
    }
    if (this.mode === 'explore') this.goal = null;
  }

  /** The nearest ammo box it knows of (an ammo drop's: everyone heard it come down), or null. */
  ammoBox() {
    const h = this.h; let best = null; let bd = Infinity;
    for (const id of this.known) { const it = this.g.items.get(id); if (!it || it.kind !== 'ammo') continue; const d = Math.hypot(it.x - h.p[0], it.z - h.p[2]); if (d < bd) { bd = d; best = it; } }
    return best;
  }

  /** Breakers and items it can see (or is right next to). */
  discover(now) {
    const g = this.g; const h = this.h; const M = this.M; const map = g.map;
    const me = [h.p[0], h.p[2]];
    for (const b of [...g.breakers.values(), ...g.vaultSw.values()]) {
      if (this.known.has(b.id)) continue;
      const d = Math.hypot(b.x - me[0], b.z - me[1]);
      // (seen; or, in the deeper levels, heard: a breaker that's still off buzzes, and the sound carries down the corridors)
      if (d < 4 || (d < 13 && M.los(map, me, [b.x, b.z], g.blockRects)) || (!b.done && d < (g.levelRules.hearBreaker || 0))) this.known.add(b.id);
    }
    for (const it of g.items.values()) {
      if (this.known.has(it.id)) continue;
      const d = Math.hypot(it.x - me[0], it.z - me[1]);
      // (one of the elevator's parts: its tag blinks in the dark, so it's seen further, and it chirps, so it's heard
      // round corners too; and what one bot finds, they all know)
      const part = it.kind === 'part';
      if (d < 3 || (part && d < g.PT.PART.chirp) || (d < (part ? 22 : 10) && M.los(map, me, [it.x, it.z], g.blockRects))) {
        this.known.add(it.id);
        if (it.kind === 'part') for (const hb of g.hiderBots.values()) hb.known.add(it.id);
      }
    }
    if (h.brain && (this.mode === 'explore' || this.mode === 'hide' || this.mode === 'breaker') && g.phase === 'hunt' && g.nearestV(h.p[0], h.p[2]).d > 8) {
      this.mode = 'revive';
      this.goal = null;
      this.path = null;
      if (h.holding) g.stopHold(h);
      return;
    }
    // a known breaker that's still off: go and switch it on (unless he's close); then any of the vault's switches it's
    // found, if there's a person hiding too (bots never press the nuke's button on their own: for them it's no use)
    if (this.mode === 'explore' && g.phase === 'hunt' && !g.isTurncoat(h)) { // (The Turncoat: it never switches one on)
      const person = [...g.hiders.values()].some((o) => !o.bot && o.status === 'alive' && o.connected) || g.botsNuke(); // (floor 3: the nuke's the way, people or not)
      const known = [...this.known].map((id) => g.switchOf(id)).filter((b) => b && !b.done && (!b.vault || person)).sort((a, b) => (a.vault ? 1 : 0) - (b.vault ? 1 : 0));
      if (g.eventId === 'shrunk') { const held = (b) => [...g.hiders.values()].some((o) => o !== h && o.holding === b.id && o.status === 'alive'); known.sort((a, b) => (held(b) ? 1 : 0) - (held(a) ? 1 : 0) || (a.vault ? 1 : 0) - (b.vault ? 1 : 0) || String(a.id).localeCompare(String(b.id))); } // (Shrunk: it takes two: one someone's on first, then all the same one)

      for (const b of known) {
        if (g.nearestV(b.x, b.z).d < (b.broken ? 18 : 10)) continue; // (one he's just smashed: not till he's well away from it)
        this.mode = 'breaker';
        this.goal = { id: b.id, why: 'breaker' };
        this.path = null;
        break;
      }
    }
  }

  exploreGoal(now) {
    const g = this.g; const h = this.h; const M = this.M; const map = g.map;
    // (floor 2: a part the elevator still needs that it knows of and no other bot's after: go and get it, however far)
    if (g.repair && !h.part && !g.exitOpen) {
      const taken = new Set([...g.hiderBots.values()].filter((o) => o !== this && o.wantPart).map((o) => o.wantPart));
      let part = null; let pd = Infinity;
      for (const id of this.known) {
        const it = g.items.get(id);
        if (!it || it.kind !== 'part' || taken.has(id)) continue;
        const d = Math.hypot(it.x - h.p[0], it.z - h.p[2]);
        if (d < pd) { pd = d; part = it; }
      }
      if (part) { this.wantPart = part.id; this.setGoal(part.x, part.z, 'item'); if (this.path) return; }
      this.wantPart = null;
    }
    // something it wants that it knows about
    const want = (it) => (it.kind === 'ammo' && h.gun !== 'orbital' && h.reserve < g.G.roundsFor(h.gun, 12)) || (it.kind === 'water' && h.water < 1) || (it.kind === 'blocks' && h.blocks < 2) || it.kind === 'battery'
      || it.kind === 'cash' || (it.kind === 'gun' && h.gun === 'carbine') || (it.kind === 'brain' && !h.brain) || (it.kind === 'tnt' && h.tnt < 2);
    let best = null; let bs = -Infinity;
    for (const id of this.known) {
      const it = g.items.get(id);
      if (!it || !want(it)) continue;
      const s = -Math.hypot(it.x - h.p[0], it.z - h.p[2]);
      if (s > bs) { bs = s; best = it; }
    }
    if (best && bs > -25) { this.setGoal(best.x, best.z, 'item'); return; }
    // somewhere it hasn't been, away from him
    let spot = null; let ss = -Infinity;
    for (let k = 0; k < 14; k++) {
      const c = Math.floor(Math.random() * map.cols); const r = Math.floor(Math.random() * map.rows);
      const x = M.center(c); const z = M.center(r);
      const d = Math.hypot(x - h.p[0], z - h.p[2]);
      const vd = g.nearestV(x, z).d;
      const s = Math.min(60, (now - this.visited[r * map.cols + c]) / 1000) * 0.2 - d * 0.08 + Math.min(vd, 20) * 0.15 + Math.random() * 2;
      if (d > 3 && s > ss) { ss = s; spot = { x, z }; }
    }
    if (spot) this.setGoal(spot.x, spot.z, 'explore');
  }

  fleeGoal(now) {
    const g = this.g; const h = this.h; const M = this.M; const map = g.map; const v = this.fleeFrom || this.v || g.vs[0]; // (fleeFrom: an Infection zombie close by)
    const near = g.vs.filter((o) => o !== v && g.plainSight(o) && Math.hypot(o.x - h.p[0], o.z - h.p[2]) < 16); // (and the rest of him close by)
    const dist = M.distances(map, M.cellOf(h.p[0]), M.cellOf(h.p[2]));
    let best = null; let bs = -Infinity;
    for (let i = 0; i < dist.length; i++) {
      if (dist[i] < 2 || dist[i] > 7) continue;
      const c = i % map.cols; const r = Math.floor(i / map.cols);
      const x = M.center(c); const z = M.center(r);
      const vd = Math.min(Math.hypot(x - v.x, z - v.z), ...near.map((o) => Math.hypot(x - o.x, z - o.z)));
      // away from him, and not past him
      const toward = ((x - h.p[0]) * (v.x - h.p[0]) + (z - h.p[2]) * (v.z - h.p[2])) > 0;
      const s = vd - dist[i] * 0.6 - (toward ? 12 : 0) + (g.exitOpen ? -Math.hypot(x - map.exit.x, z - map.exit.z) * 0.3 : 0) + Math.random();
      if (s > bs) { bs = s; best = { x, z }; }
    }
    if (best) this.setGoal(best.x, best.z, 'flee');
  }

  /**
   * No way to the elevator: there's a block in the way. One of its own, it walks up to it and picks it back up; anyone
   * else's, it waits for them to (they're on their way too).
   */
  unblock(L, now) {
    const g = this.g; const h = this.h; const M = this.M;
    const p = M.findPath(g.map, { x: h.p[0], z: h.p[2] }, { x: L.cx, z: L.cz }, g.hiderPath({ blocks: g.blockRects, blockCost: 3, rad: 0.36 }));
    const at = p ? p.findIndex((w) => w.block) : -1;
    if (at < 0) return;
    const blk = g.blocks.get(p[at].cell);
    if (!blk || blk.by !== h.id) return;
    if (Math.hypot(M.center(blk.c) - h.p[0], M.center(blk.r) - h.p[2]) < M.CELL * 1.5) { g.hiderAction(h, 'reclaim', { c: blk.c, r: blk.r }, now); this.path = null; return; }
    this.path = p.slice(0, at);
    if (!this.path.length) this.path = null;
    this.goal = { x: M.center(blk.c), z: M.center(blk.r), why: 'lift' };
  }

  /** His parcels it can see: shoot one now and then (with rounds to spare), or walk up and look inside. */
  parcels(now) {
    const g = this.g; const h = this.h; const M = this.M;
    if (this.mode !== 'explore' && this.mode !== 'hide') return;
    for (const p of g.parcels.values()) {
      if (this.checked.has(p.id) || p.hi) continue; // (a friend's in that one)
      const d = Math.hypot(p.x - h.p[0], p.z - h.p[2]);
      if (d > 11 || !M.los(g.map, [h.p[0], h.p[2]], [p.x, p.z], g.blockRects)) continue;
      this.checked.add(p.id);
      const spare = h.gun !== 'orbital' && h.ammo > 0 && h.ammo + h.reserve > g.G.roundsFor(h.gun, 10);
      if (spare && now >= this.nextShot && Math.random() < 0.4) { this.fire([p.x, 0.3, p.z], now); return; }
      if (d < 8 && Math.random() < 0.45) { this.mode = 'explore'; this.setGoal(p.x, p.z, 'parcel'); if (this.goal) this.goal.parcel = p.id; return; }
    }
  }

  /**
   * Its ability (./gear.js), used about as a person would. Returns true if that's all it's doing this tick.
   */
  useGear(now, v, vd, sees, reacted) {
    const g = this.g; const h = this.h; const S = h.gs; const GG = g.GR.GEAR; const M = this.M;
    const use = (extra = {}) => g.gearAction(h, { k: 'use', ...extra }, now);
    const hunting = g.phase === 'hunt' && v && g.verityPresent(v) && v.state !== 'down';
    switch (h.gear) {
      case 'reload':
        // out, mid-fight, spare rounds: slam one in
        if (h.ammo === 0 && h.reserve > 0 && now >= S.cd && (this.mode === 'fight' || this.mode === 'flee')) use();
        return false;
      case 'nvg': {
        // on in the dark (bots don't run out), off in the light
        const dark = g.lightAt(h.p[0], h.p[2], now) < 0.3;
        if (dark !== S.on && now >= this.gearAt) { this.gearAt = now + 2000; g.gearAction(h, { k: 'nv', on: dark }, now); }
        return false;
      }
      case 'shield':
        // up when he's on it and close (it's slow, but his grab breaks it); down to fight, or when he's off
        if (S.n > 0 && !S.on && hunting && reacted && vd < 5.5 && this.mode !== 'fight') use();
        else if (S.on && (!hunting || vd > 11 || (this.mode === 'fight' && h.ammo > 0 && vd > 6))) use();
        return false;
      case 'invis':
        // he's on it: gone (and run)
        if (S.n > 0 && hunting && reacted && vd < 9 && this.mode === 'flee') { use(); this.fleeGoal(now); }
        return false;
      case 'flashbang': {
        // at him, when he's coming (not so close it gets it too), then look away
        if (S.n <= 0 || now < S.cd || now < this.gearAt || !hunting || !sees || vd < 4 || vd > 13) return false;
        // (only when he's coming at it, facing this way: otherwise the flash is behind him, and the bang just brings him)
        const vf = lookDir(v.yaw); if ((vf[0] * (h.p[0] - v.x) + vf[2] * (h.p[2] - v.z)) / Math.max(vd, 0.1) < 0.55) return false;
        this.gearAt = now + rand(3000, 7000);
        if (Math.random() < 0.4) return false;
        const eye = [h.p[0], M.EYE - 0.3, h.p[2]];
        const yaw = yawTo(v.x - h.p[0], v.z - h.p[2]);
        let best = null; let bd = Infinity;
        for (const pitch of [-0.2, -0.05, 0.1, 0.25, 0.4]) {
          const d = lookDir(yaw, pitch);
          const fl = g.tntFlight(eye, d, GG.flashbang.speed);
          const miss = Math.hypot(fl.x - v.x, fl.z - v.z);
          if (miss < bd && Math.hypot(fl.x - h.p[0], fl.z - h.p[2]) > 3) { bd = miss; best = { d, x: fl.x, z: fl.z }; }
        }
        if (best && bd < 4 && use({ d: best.d })) this.lookAway = { x: best.x, z: best.z, until: now + GG.flashbang.fuse + 400 };
        return false;
      }
      case 'parcels': {
        // somewhere to sit tight while he's not after it (never mid-chase: he'd see, or come straight to it): the
        // nearest empty parcel, out of his sight
        if (!g.parcels.size || g.phase !== 'hunt' || now < this.gearAt || h.part) return false;
        const calm = (this.mode === 'hide' || this.mode === 'explore') && !reacted && (!this.threat || now - this.threat.t > 6000);
        if (!calm || (v && g.verityPresent(v) && vd < 10)) return false;
        this.gearAt = now + 2000;
        const unseen = (q) => !v || !g.verityPresent(v) || vd > 26 || (!M.los(g.map, [v.x, v.z], [q.x, q.z], g.blockRects) && !M.los(g.map, [v.x, v.z], [h.p[0], h.p[2]], g.blockRects));
        const p = g.parcelForHider(h);
        if (p) {
          if (!unseen(p)) return false;
          if (g.hiderBoxIn(h, now, p)) { this.boxSince = now; this.calmSince = 0; this.path = null; this.goal = null; return true; }
          return false;
        }
        if (this.mode !== 'hide' || (this.goal && this.goal.why === 'box')) return false;
        let best = null; let bd = 6;
        for (const q of g.parcels.values()) {
          if (q.vi != null || q.hi) continue;
          const d = Math.hypot(q.x - h.p[0], q.z - h.p[2]);
          if (d < bd && unseen(q)) { bd = d; best = q; }
        }
        if (best) { this.mode = 'explore'; this.setGoal(best.x, best.z, 'box'); if (!this.path) this.goal = null; }
        return false;
      }
      case 'stim':
        // he's close and on it: the jab, and run (the crash comes after: best when there's a corner to get round first)
        if (S.n > 0 && hunting && reacted && vd < 7 && this.mode === 'flee' && this.stamina < 0.85) { use(); this.fleeGoal(now); }
        return false;
      case 'decoy': {
        // he's after it (or close, and it's out of his sight): throw it well away, so the noise draws him off
        if (S.n <= 0 || now < S.cd || now < this.gearAt || !hunting) return false;
        const chased = (this.mode === 'flee' && vd < 16) || (this.threat && now - this.threat.t < 3000 && vd < 14 && !sees);
        if (!chased) return false;
        this.gearAt = now + rand(2500, 5000);
        if (Math.random() < 0.3) return false;
        const eye = [h.p[0], M.EYE - 0.3, h.p[2]];
        let best = null; let bs = -Infinity;
        for (let k = 0; k < 8; k++) {
          const d = lookDir(k * (Math.PI / 4) + rand(-0.3, 0.3), 0.35);
          const fl = g.tntFlight(eye, d, GG.decoy.speed);
          const self = Math.hypot(fl.x - h.p[0], fl.z - h.p[2]); const him = Math.hypot(fl.x - v.x, fl.z - v.z);
          if (self < 6 || him > 22) continue;
          const sc = self - him * 0.35 + rand(0, 2);
          if (sc > bs) { bs = sc; best = d; }
        }
        if (best) use({ d: best });
        return false;
      }
      case 'hacker': {
        // nobody about, something worth hacking: open it up
        if (S.n <= 0 || g.phase !== 'hunt' || h.part || this.mode !== 'explore' || now < this.gearAt || g.hackedBy) return false;
        this.gearAt = now + 3000;
        if (g.nearestV(h.p[0], h.p[2]).d < 18 || (this.threat && now - this.threat.t < 8000)) return false;
        const opts = g.hackOptions();
        const worth = opts.length > 1 || g.blackout || (g.eventId === 'dark');
        if (!worth) return false;
        if (g.startHack(h, now)) { this.hackFor = now + GG.hacker.ms + rand(600, 2500); this.path = null; return true; }
        return false;
      }
      default: return false;
    }
  }

  /** In one of his parcels: sit tight while he's about; out once he's been well away for a while (or it's been long). */
  inBox(now, v) {
    const g = this.g; const h = this.h;
    h.f &= ~13;
    const far = !v || !g.verityPresent(v) || Math.hypot(v.x - h.p[0], v.z - h.p[2]) > 14;
    if (!far) this.calmSince = 0; else if (!this.calmSince) this.calmSince = now;
    if ((this.calmSince && now - this.calmSince > 4000 && now - this.boxSince > 9000) || now - this.boxSince > 30_000 || g.exitOpen) { g.hiderBoxOut(h, now, 'quiet'); this.path = null; this.goal = null; this.mode = 'explore'; }
  }

  /** At the laptop: done after a while (a breaker if it can, else what's on offer), or shut if he turns up. */
  atLaptop(now, v) {
    const g = this.g; const h = this.h;
    h.f &= ~12;
    this.path = null;
    if (v && g.verityPresent(v) && v.state !== 'down' && Math.hypot(v.x - h.p[0], v.z - h.p[2]) < 12) { g.stopHack(h, true, 'left'); this.mode = 'flee'; return; }
    if (now < this.hackFor) return;
    const opts = g.hackOptions();
    const what = opts.includes('breaker') ? 'breaker' : opts.find((o) => o !== 'lights') || 'lights';
    let id = null;
    if (what === 'breaker') {
      // (the one furthest from him: it's the one they'd have the hardest time with)
      let best = -1;
      for (const b of g.breakers.values()) { if (b.done) continue; const d = g.nearestV(b.x, b.z).d; if (d > best) { best = d; id = b.id; } }
    }
    g.gearAction(h, { k: 'hack', done: true, pick: what, id }, now);
    if (what === 'parts' || what === 'switches') for (const it of [...g.items.values(), ...g.vaultSw.values()]) if (it.kind === 'part' || it.vault) for (const hb of g.hiderBots.values()) hb.known.add(it.id);
  }

  /** Running from him through a corridor: drop a block behind (not on the way to the elevator: it's a dead end). */
  maybeBlock(now, vd) {
    const g = this.g; const h = this.h; const M = this.M; const map = g.map;
    if (h.blocks <= 0 || now - this.lastBlockAt < (g.eventId === 'cardboard' ? 2000 : 5000) || vd < 3.5 || vd > 15 || this.prevCell < 0) return;
    const c = this.prevCell % map.cols; const r = Math.floor(this.prevCell / map.cols);
    if (M.neighbours(map, c, r).length > 2) return; // only in a corridor
    if (map.lift && g.liftExit()) {
      const d = this.carD || (this.carD = M.distances(map, map.lift.fc, map.lift.fr));
      if (d[r * map.cols + c] >= 0 && d[r * map.cols + c] <= 3) return;
    }
    if (g.canPlace(h, c, r)) return;
    this.lastBlockAt = now;
    g.placeBlock(h, c, r, now);
  }

  /** Dynamite: at him, when he's coming and not so close it'd get them too (a few lobs tried: the nearest to him). */
  maybeTnt(now, vd) {
    const g = this.g; const h = this.h; const v = this.v;
    if (!h.tnt || now < (this.tntAt || 0) || vd < 4.5 || vd > 12 || now < h.dazedUntil) return;
    this.tntAt = now + rand(2500, 6000);
    if (Math.random() < 0.35) return;
    const eye = [h.p[0], this.M.EYE - 0.3, h.p[2]];
    const yaw = yawTo(v.x - h.p[0], v.z - h.p[2]);
    let best = null; let bd = Infinity;
    for (const pitch of [-0.25, -0.1, 0.05, 0.2, 0.35, 0.5]) {
      const d = lookDir(yaw, pitch);
      const fl = g.tntFlight(eye, d);
      if (Math.hypot(fl.x - h.p[0], fl.z - h.p[2]) < 3.6) continue;
      const miss = Math.hypot(fl.x - v.x, fl.z - v.z);
      if (miss < bd) { bd = miss; best = d; }
    }
    if (best && bd < 2.5) g.throwTnt(h, best, now);
  }

  /**
   * Where to aim at him: his head (it takes the most), his torso (half as much, and the biggest thing to hit), or a limb
   * (a little, but it slows him: what they go for when they're running). A limb is two pieces: the thick of it.
   */
  aimPoint(slow = false) {
    const parts = this.g.parts(this.v);
    const head = parts.find((p) => p[3] === 'head') || parts[0];
    const torso = parts.find((p) => p[3] === 'body');
    const limbs = parts.filter((p) => p[3] === 'limb');
    if (this.g.eventId === 'shrunk') { const leg = limbs.filter((p) => p[4] === 3); if (leg.length && Math.random() < 0.75) { const [a, b] = leg[0]; return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2]; } } // (Shrunk: the same leg, to trip him)
    const headOdds = slow ? 0.1 : { easy: 0.25, normal: 0.35, hard: 0.6, hacker: 0.75 }[this.level] || 0.35;
    const r = Math.random();
    const part = r < headOdds || (!limbs.length && !torso) ? head : torso && r < headOdds + (slow ? 0.15 : 0.3) * (1 - headOdds) / 0.65 ? torso : limbs.length ? limbs[Math.floor(Math.random() * limbs.length)] : torso;
    const [a, b] = part;
    const k = part[3] === 'limb' ? 0.6 : 0.5; // (a limb: nearer the elbow or knee than the hand or foot)
    return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
  }

  fire(at, now, sloppy = 1) {
    const g = this.g; const h = this.h;
    const eye = [h.p[0], ((h.f & 2 ? this.M.CROUCH_EYE : this.M.EYE) - 0.06) * (this.g.hiderK || 1), h.p[2]]; // (Shrunk: tiny)
    let dx = at[0] - eye[0]; let dy = at[1] - eye[1]; let dz = at[2] - eye[2];
    const d = Math.hypot(dx, dy, dz);
    const err = AIM[this.level] * sloppy * (1 + h.fear / 100) * (h.f & 8 ? 1.4 : 1);
    dx = dx / d + rand(-err, err); dy = dy / d + rand(-err, err) * 0.7; dz = dz / d + rand(-err, err);
    h.r = [yawTo(at[0] - eye[0], at[2] - eye[2]), Math.atan2(at[1] - eye[1], Math.hypot(at[0] - eye[0], at[2] - eye[2]))];
    // how soon the next one goes: an automatic in bursts, the rest about as fast as a person would
    const gun = g.G.gunOf(h.gun);
    const slow = this.level === 'easy' ? 250 : 0;
    if (gun.mode === 'flame') {
      // a flamethrower: the stream on while it's in reach (where it's looking is where it goes: h.r, set above)
      this.nextShot = now + 100;
      if (d < g.gunFor(h).reach - 0.3) { this.flameUntil = now + 450; if (!h.flame || !h.flame.on) g.flameAction(h, { on: 1 }, now); }
      return;
    }
    if (gun.mode === 'auto' || gun.mode === 'spin') {
      this.burst = (this.burst || 0) + 1;
      if (this.burst >= (gun.mode === 'spin' ? 24 : 7) + Math.floor(Math.random() * 5)) { this.burst = 0; this.nextShot = now + rand(380, 700) + slow; } else this.nextShot = now + gun.fireMs + 5;
    } else this.nextShot = now + Math.max(gun.fireMs + 40, rand(330, 520)) + slow;
    g.shoot(h, { d: [dx, dy, dz] }, now);
  }
}

module.exports = { VerityBot, HiderBot };
