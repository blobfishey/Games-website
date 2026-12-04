'use strict';

/**
 * Run from Verity — the round's Event, on the server (mixed into the game: `this` is the game). The catalog (names,
 * what everyone's told) is public/games/runfromverity/engine/events.js; this is what each one does:
 *
 *   cardboard   unlimited blocks for everyone (a moment between each; the oldest crumble past a limit), and he rips
 *               through them in half a second
 *   crumbling   stretches of wall already down when the round starts; a section caves in every 30–40 s (a rumble
 *               2.5 s before, often near someone); a collapse on top of him stuns him
 *   mist        he can't see far (nor can the hider bots), but he hears further
 *   doppel      a hollow copy of him hunts too: it can't eat anyone, but it screams in their face and shows them to
 *               him; one bullet breaks it, and it re-forms 20 s later somewhere else
 *   payday      cash on the floor (into your account if you live; he hears every pickup; it spills out if he gets
 *               you), and the round pays half as much again
 *   roulette    a random gun each, spun again every 60 s (never the orbital strike cannon: that's staff only)
 *   dark        every panel dead (the level's built that way: maze.js 'pitch'); flashlights don't run out
 *   bloodmoon   he's faster, his tricks recharge twice as fast, and he howls (everyone shows for a moment) every
 *               50 s; but two carbine hits put him down and he's back in half the time
 *   drops       a supply drop every 40 s: ammo, almond water or boxes, and often a gun from the armory
 *   haunted     a wandering ghost every 30 s (up to five) that lasts till it's shot; his ghosts recharge faster
 *   adrenaline  hiders never tire and run faster; he crawls and lunges faster, and lunges more often
 */

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const rand = (a, b) => a + Math.random() * (b - a);
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const round2 = (n) => Math.round(n * 100) / 100;
const angDiff = (a, b) => { let d = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI; if (d < -Math.PI) d += Math.PI * 2; return d; };
const turn = (a, b, max) => a + clamp(angDiff(a, b), -max, max);
const count = (w) => (w.h || []).length + (w.v || []).length + (w.p || []).length;

const ROULETTE = ['carbine', 'pistol', 'revolver', 'shotgun', 'rifle', 'minigun', 'flamer', 'sniper'];
const DROP_GUNS = ['pistol', 'revolver', 'shotgun', 'rifle', 'minigun', 'flamer', 'sniper'];
const BLOCK_LIMIT = 45; // Cardboard Kingdom: past this many on the level, the oldest crumbles

const EventsMixin = {
  /** In the constructor, before the level's made: what the Event changes about him, them and the level. */
  eventSetup() {
    const id = this.eventId;
    this.diff = { ...this.diff };
    this.maxHp = this.G.HP;
    this.cdMul = {};
    this.runMul = 1;
    this.breakMs = 1000; // (how long he takes to tear through a block: was 500, ×2 at the owner's ask 2026-11-17)
    this.eventAt = {};
    this.fake = null;
    this.rumble = null;
    if (id === 'bloodmoon') {
      this.maxHp = Math.round(this.G.HP * 2 / 3); // (two-thirds of his health)
      this.diff.crawl *= 1.18; this.diff.lunge *= 1.12; this.diff.cd *= 0.5;
      this.diff.reset = Math.round(this.diff.reset * 0.5);
    } else if (id === 'adrenaline') {
      this.diff.crawl *= 1.12; this.diff.lunge *= 1.1;
      this.cdMul.lunge = 0.6;
      this.runMul = 1.22;
    } else if (id === 'mist') {
      this.diff.sight = Math.min(this.diff.sight, 9); this.diff.dark = Math.min(this.diff.dark, 5); this.diff.hear *= 1.45;
    } else if (id === 'haunted') this.cdMul.ghost = 0.5;
    else if (id === 'cardboard') this.breakMs = 500; // (was 250: ×2 with the rest)
    else if (id === 'dark') this.mapOpts.darkness = 'pitch';
  },

  /**
   * At the end of the constructor (first), and on each floor after (the elevator: depart): the level and the hiders,
   * as the Event has them. (The guns and the boxes they carry up with them; each floor has its own ruins and cash.)
   */
  eventWorld(first = true) {
    const id = this.eventId;
    if (id === 'crumbling') this.preBreak();
    else if (id === 'roulette' && first) for (const h of this.hiders.values()) this.arm(h, this.spinGun(null), true);
    else if (id === 'cardboard' && first) for (const h of this.hiders.values()) h.blocks = 99;
    else if (id === 'payday') this.scatterCash();
  },

  /** The hunt starts: the clocks for the Event's goings-on. */
  eventStart(now) {
    const A = this.eventAt;
    switch (this.eventId) {
      case 'crumbling': A.collapse = now + rand(18_000, 26_000); break;
      case 'roulette': A.spin = now + 60_000; break;
      case 'drops': A.drop = now + 14_000; break;
      case 'haunted': A.haunt = now + 6_000; break;
      case 'bloodmoon': A.howl = now + 35_000; break;
      case 'doppel': this.spawnFake(now); break;
      default:
    }
  },

  updateEvent(now, dt) {
    if (this.phase !== 'hunt' || !this.eventId) return;
    const A = this.eventAt;
    switch (this.eventId) {
      case 'crumbling':
        if (!this.rumble && now >= A.collapse - 2500) this.startRumble(now, A.collapse);
        if (this.rumble && now >= this.rumble.at) { this.collapse(this.rumble, now); this.rumble = null; A.collapse = now + rand(28_000, 40_000); }
        break;
      case 'roulette':
        if (!A.spinWarned && now >= A.spin - 3000) { A.spinWarned = true; this.emit('spinSoon', { at: A.spin }); }
        if (now >= A.spin) { this.spinAll(); A.spin = now + 60_000; A.spinWarned = false; }
        break;
      case 'drops': if (now >= A.drop) { this.supplyDrop(now); A.drop = now + 40_000; } break;
      case 'haunted': if (now >= A.haunt) { this.hauntSpawn(now); A.haunt = now + 30_000; } break;
      case 'bloodmoon': if (now >= A.howl) { this.howl(now); A.howl = now + 50_000; } break;
      case 'doppel': this.updateFake(now, dt); break;
      default:
    }
  },

  // ------------------------------------------------------------ crumbling
  /** Walls with a breaker (or a vault switch) on them never come down, and nor do the vault's. */
  keepWalls() {
    return this.M.keepWalls(this.map);
  },

  /** Take walls out of the level (and remember them for anyone joining late). */
  breakNow(walls) {
    if (!count(walls)) return false;
    this.M.breakWalls(this.map, walls);
    this.broken.h.push(...(walls.h || [])); this.broken.v.push(...(walls.v || [])); this.broken.p.push(...(walls.p || []));
    return true;
  },

  /** The ruins it starts as: clusters of wall already down. */
  preBreak() {
    const map = this.map; const keep = this.keepWalls();
    const n = Math.round((map.cols * map.rows) / 24);
    for (let k = 0; k < n; k++) this.breakNow(this.M.wallsNear(map, rand(3, map.W - 3), rand(3, map.D - 3), rand(1.3, 2.5), keep));
  },

  /** A rumble (2.5 s of warning), over somewhere with walls to bring down: more often than not near someone. */
  startRumble(now, at) {
    const M = this.M; const map = this.map; const keep = this.keepWalls();
    const alive = this.aliveHiders();
    for (let k = 0; k < 16; k++) {
      let x; let z;
      const near = alive.length && Math.random() < 0.55 ? pick(alive) : null;
      if (near) { const a = Math.random() * Math.PI * 2; const r = rand(3, 8); x = near.p[0] + Math.cos(a) * r; z = near.p[2] + Math.sin(a) * r; } else { x = rand(2, map.W - 2); z = rand(2, map.D - 2); }
      x = clamp(x, 1.5, map.W - 1.5); z = clamp(z, 1.5, map.D - 1.5);
      const n = count(M.wallsNear(map, x, z, 2.4, keep));
      if (n >= 2 || (k > 10 && n)) {
        this.rumble = { x: round2(x), z: round2(z), at };
        this.emit('rumble', this.rumble);
        return;
      }
    }
    this.eventAt.collapse = now + 15_000; // (nothing left to bring down nearby: later)
  },

  collapse(r, now) {
    const M = this.M;
    const walls = M.wallsNear(this.map, r.x, r.z, 2.4, this.keepWalls());
    this.breakNow(walls);
    for (const [id, b] of [...this.blocks]) if (Math.hypot(M.center(b.c) - r.x, M.center(b.r) - r.z) < 2.6) this.removeBlock(id, 'crumbled');
    this.objBlast(r.x, r.z, 2.6, 'crumbled'); // (and the objects under it: ./objects.js)
    // (a collapse on top of any of him stuns him; the Lord walks through walls, and shrugs a ceiling off too)
    let him = false;
    for (const v of this.vs) {
      if (!['hunt', 'break', 'shift'].includes(v.state) || Math.hypot(v.x - r.x, v.z - r.z) >= 2.8 || this.vtype(v).walls) continue;
      v.flinchUntil = Math.max(v.flinchUntil, now + 1500); v.lungeUntil = 0;
      him = true;
    }
    this.parcelsHit(r.x, r.z, 2.6, 'crushed', null, now); // (his parcels too: if he's in one, he's out, dazed)
    for (const h of this.aliveHiders()) {
      const d = Math.hypot(h.p[0] - r.x, h.p[2] - r.z);
      if (d < 9) this.addFear(h, 25 * (1 - d / 9), now);
    }
    this.emit('collapse', { x: r.x, z: r.z, walls, him });
    this.repathBots();
    for (const hb of this.hiderBots.values()) hb.path = null;
    this.dirty = true;
  },

  // ------------------------------------------------------------- roulette
  /** A random gun (not the one they have). */
  spinGun(not) {
    return pick(ROULETTE.filter((g) => g !== not && !this.G.gunOff(g))); // (not one that's off right now: being reworked)
  },

  spinAll() {
    const guns = {};
    for (const h of this.aliveHiders()) { this.arm(h, this.spinGun(h.gun)); guns[h.id] = h.gun; }
    this.emit('spin', { guns });
  },

  // -------------------------------------------------------------- drops
  supplyDrop(now) {
    const M = this.M; const map = this.map;
    let spot = null;
    for (let k = 0; k < 40 && !spot; k++) {
      const c = Math.floor(Math.random() * map.cols); const r = Math.floor(Math.random() * map.rows);
      const x = M.center(c); const z = M.center(r);
      if (this.nearestV(x, z).d < 10) continue;
      if (this.blocks.has(M.cellId(map, c, r)) || (map.exit && map.exit.c === c && map.exit.r === r) || this.carCell(c, r) || map.breakers.some((b) => b.c === c && b.r === r)) continue;
      if (M.blocked(map, x, z, 0.7, this.solid()) || (this.objNear && this.objNear(x, z, 1.1).length)) continue; // (not on top of the objects lying about: ./objects.js)
      spot = { x, z };
    }
    if (!spot) return;
    const contents = [['ammo', 3], Math.random() < 0.5 ? ['water', 1] : ['blocks', 1]];
    if (Math.random() < 0.45) contents.push(['gun', 1]);
    const items = contents.map(([kind, amount], i) => {
      const a = (i / contents.length) * Math.PI * 2 + Math.random() * 0.6;
      const it = { id: `s${++this.seq}`, kind, x: round2(spot.x + Math.cos(a) * 0.5), y: 0, z: round2(spot.z + Math.sin(a) * 0.5), rot: round2(Math.random() * 6.28), amount };
      if (kind === 'gun') it.gun = pick(DROP_GUNS.filter((g) => !this.G.gunOff(g))); // (not one that's off right now)
      this.items.set(it.id, it);
      return it;
    });
    const area = M.areaName(map, spot.x, spot.z);
    this.emit('drop', { x: round2(spot.x), z: round2(spot.z), items, area });
    this.alert('drop', spot.x, spot.z, 2, `Something crashed down (${area})`);
    for (const hb of this.hiderBots.values()) hb.lured = { x: spot.x, z: spot.z, t: now };
    this.addFeed('🪂', `A supply drop came down (${area})`);
  },

  // -------------------------------------------------------------- payday
  scatterCash() {
    const M = this.M; const map = this.map;
    const n = 8 + 3 * this.hiders.size;
    const taken = new Set([...this.items.values()].map((it) => M.cellOf(it.z) * map.cols + M.cellOf(it.x)));
    for (let k = 0, made = 0; k < n * 6 && made < n; k++) {
      const c = Math.floor(Math.random() * map.cols); const r = Math.floor(Math.random() * map.rows);
      if (taken.has(r * map.cols + c) || (map.distFromStart[r * map.cols + c] ?? 0) < 1 || this.carCell(c, r)) continue;
      taken.add(r * map.cols + c);
      const sp = M.spotIn(map, c, r, Math.random, 0.6);
      const id = `c${++this.seq}`;
      this.items.set(id, { id, kind: 'cash', x: round2(sp.x), y: 0, z: round2(sp.z), rot: round2(Math.random() * 6.28), amount: 5 * Math.round(rand(3, 9)) });
      made++;
    }
  },

  // ------------------------------------------------------------- haunted
  hauntSpawn(now) {
    if (this.ghosts.size >= 5) return;
    const sp = pick(this.comebackSpots());
    const id = `g${++this.seq}`;
    const g = { id, x: sp.x, z: sp.z, yaw: Math.random() * Math.PI * 2, until: now + 600_000, path: [], goal: null, wanderAt: 0, haunt: true };
    this.ghosts.set(id, g);
    this.emit('ghost', { id, x: round2(g.x), z: round2(g.z), yaw: round2(g.yaw), until: g.until, haunt: true });
    this.dirty = true;
  },

  // ----------------------------------------------------------- blood moon
  howl(now) {
    // (one howl, from one of him that's about: with more than one, any of them)
    const up = this.vs.filter((v) => ['hunt', 'break'].includes(v.state) && !v.disguise);
    if (!up.length) return;
    const v = pick(up);
    this.emit('howl', { x: round2(v.x), z: round2(v.z), vi: v.i });
    for (const h of this.aliveHiders()) { this.reveal(h.id, 1500); this.addFear(h, 15, now); }
  },

  // -------------------------------------------------------- doppelgänger
  /** His copy, somewhere a long way from everyone. */
  spawnFake() {
    const sp = pick(this.comebackSpots());
    this.fake = { x: sp.x, z: sp.z, yaw: Math.random() * Math.PI * 2, st: 'hunt', backAt: 0, path: null, pathAt: 0, wanderAt: 0 };
    this.emit('fake', { x: sp.x, z: sp.z, yaw: round2(this.fake.yaw) });
    this.dirty = true;
  },

  /** The copy hunts: whoever it can see (or hear running), else it drifts toward someone. */
  updateFake(now, dt) {
    const M = this.M; const map = this.map; const f = this.fake;
    if (!f) { this.spawnFake(now); return; }
    if (f.st === 'gone') { if (now >= f.backAt) this.spawnFake(now); return; }
    let target = null; let td = Infinity;
    for (const h of this.aliveHiders()) {
      const d = Math.hypot(h.p[0] - f.x, h.p[2] - f.z);
      const sees = d < 18 && M.los(map, [f.x, f.z], [h.p[0], h.p[2]], this.blockRects);
      const hears = d < 10 && (h.f & 4) && (h.f & 8);
      if ((sees || hears) && d < td) { td = d; target = h; }
    }
    const opts = { blocks: this.blockRects, blockCost: 4, rad: 0.8 };
    if (target) {
      if (!f.path || now - f.pathAt > 500) { f.path = M.findPath(map, { x: f.x, z: f.z }, { x: target.p[0], z: target.p[2] }, opts); f.pathAt = now; }
    } else if ((!f.path || !f.path.length) && now >= f.wanderAt) {
      f.wanderAt = now + 5000;
      const prey = this.aliveHiders();
      let to;
      if (prey.length && Math.random() < 0.6) {
        const h = pick(prey); const a = Math.random() * Math.PI * 2;
        to = { x: clamp(h.p[0] + Math.cos(a) * 5, 1, map.W - 1), z: clamp(h.p[2] + Math.sin(a) * 5, 1, map.D - 1) };
      } else to = { x: rand(1, map.W - 1), z: rand(1, map.D - 1) };
      f.path = M.findPath(map, { x: f.x, z: f.z }, to, opts);
    }
    if (f.path && f.path.length) {
      let wp = f.path[0]; let dx = wp.x - f.x; let dz = wp.z - f.z; let d = Math.hypot(dx, dz);
      while (d < 0.35 && f.path.length > 1) { f.path.shift(); wp = f.path[0]; dx = wp.x - f.x; dz = wp.z - f.z; d = Math.hypot(dx, dz); }
      if (d < 0.35) f.path = null;
      else {
        const step = Math.min(d, this.diff.crawl * 0.92 * dt);
        const [nx, nz] = M.slide(map, f.x, f.z, (dx / d) * step, (dz / d) * step, M.VERITY_R, this.solid());
        f.x = round2(nx); f.z = round2(nz);
        const want = target ? Math.atan2(-(target.p[0] - f.x), -(target.p[2] - f.z)) : Math.atan2(-dx, -dz);
        f.yaw = turn(f.yaw, want, dt * 6);
        this.dirty = true;
      }
    }
    // it reaches someone: a scream in their face, and he knows where they are
    for (const h of this.aliveHiders()) {
      if (now < h.invulnUntil) continue;
      const d = Math.hypot(h.p[0] - f.x, h.p[2] - f.z);
      if (d < 2.3 && M.los(map, [f.x, f.z], [h.p[0], h.p[2]], this.blockRects)) {
        this.scare(h, 'jumpscare', now);
        this.reveal(h.id, 5000);
        this.alert('fake', h.p[0], h.p[2], 0, `Your copy found ${this.nameOf(h.id)}`, h.id);
        this.emit('fakeGone', { why: 'scream', victim: h.id, x: f.x, z: f.z });
        this.fakeGone(now);
        return;
      }
    }
  },

  fakeGone(now) {
    const f = this.fake;
    f.st = 'gone'; f.backAt = now + 20_000; f.path = null;
    this.dirty = true;
  },

  /** For the snapshots: where the copy is, if it's about. */
  fakeSnap() {
    const f = this.fake;
    return f && f.st === 'hunt' ? [round2(f.x), round2(f.z), round2(f.yaw)] : null;
  },
};

module.exports = { EventsMixin, BLOCK_LIMIT };
