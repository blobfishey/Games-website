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
 *
 * The big ones (Prompt 29; engine/events.js: min players, goal, floors, vault, ammo):
 *   doubletrouble  one more of him than usual: a person from the hiders (a bot if that would leave no person hiding);
 *               unlimited ammo for everyone (refill), so what hits pay and count for missions is capped (payCaps)
 *   glitch      pieces of every level stitched into one map (engine/maps/glitch.js), with rifts that throw you to
 *               another rift (updateRifts); each piece's rules for him where he is (glitchRules)
 *   infection   nobody's out: whoever's caught gets up as a small Verity (infect, smallRise; INFECT's numbers): no
 *               tricks, a weak grip (any hit frees whoever it has: letGo), less health; the hiders win if anyone's still
 *               themselves at the end, or got out (eventEnd)
 *
 * The hooks index.js calls for every Event (a new one adds its cases here): eventSetup, eventWorld, eventStart,
 * updateEvent, eventAnnounce (as it starts), eventEaten (someone's been caught), eventCheckEnd (true: it ended the
 * round itself; Warzone: always, ./warzone.js), eventEnd (who won, the title, the ranking's order), eventTurnedLine (a turned player's results line),
 * payStats (a hider's stats as the pay sees them), eventPay (the money, last), refill (a reload, with unlimited ammo).
 */

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const rand = (a, b) => a + Math.random() * (b - a);
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const round2 = (n) => Math.round(n * 100) / 100;
const angDiff = (a, b) => { let d = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI; if (d < -Math.PI) d += Math.PI * 2; return d; };
const turn = (a, b, max) => a + clamp(angDiff(a, b), -max, max);
const clock = (ms) => { const t = Math.max(0, Math.round(ms / 1000)); return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`; };
const count = (w) => (w.h || []).length + (w.v || []).length + (w.p || []).length;
const lookDir = (yaw) => [-Math.sin(yaw), 0, -Math.cos(yaw)];

const ROULETTE = ['carbine', 'pistol', 'revolver', 'shotgun', 'rifle', 'minigun', 'flamer', 'sniper'];
const DROP_GUNS = ['pistol', 'revolver', 'shotgun', 'rifle', 'minigun', 'flamer', 'sniper'];
/** The Glitch's rifts: how close takes you (m), and how long before one takes you again (ms). */
const RIFT = { reach: 0.75, again: 5000 };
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
    this.payCaps = this.event && this.event.ammo === 'unlimited' ? this.E.CAPS : null; // (unlimited ammo: hits pay, and count, only so far)
    this.rifts = [];
    this.hiderK = 1; // (Shrunk: how big they are: their eyes, where their shots come from)
    this.holes = [];
    this.mirrors = []; // (The Other Side)
    this.heist = null; // (Cashout: the vault, the cash box, the cashout: ./cashout.js)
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
    else if (id === 'glitch') { this.mapOpts.level = 'glitch'; this.levelId = 'glitch'; this.levelInfo = this.LV.LEVELS.glitch; } // (every level at once: engine/maps/glitch.js)
    else if (id === 'dontblink') { this.diff.crawl *= this.E.BLINK.speed; this.diff.lunge *= this.E.BLINK.speed; } // (he only ever moves unseen: so always this fast)
    else if (id === 'colossus') { this.diff.crawl *= this.E.COLOSSUS.speed; this.diff.lunge *= this.E.COLOSSUS.speed; this.diff.heal = 1e9; } // (his wounds never heal: they have to bring him down)
    else if (id === 'hunting') { this.diff.crawl *= this.E.HUNT.speed; this.diff.lunge *= this.E.HUNT.speed; this.diff.reset = this.E.HUNT.reset; }
    else if (id === 'shrunk') {
      // (tiny: hard to see, but they squeak; and the breakers are levers that take two of them, held: no screen jobs)
      const S = this.E.SHRUNK;
      this.hiderK = S.scale; this.diff.sight *= S.sight; this.diff.dark *= S.sight; this.diff.hear *= S.hear; this.taskMode = false;
    }
    if (this.event && this.event.breakers === 0) { this.mapOpts.breakers = 0; this.breakersSet = 0; } // (Colossus, Hunting Season: no way out)
    if (id === 'warzone') this.warSetup(); // (pitch dark, its breakers, the vault's switches, the caps: ./warzone.js)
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
    else if (id === 'glitch') { this.glitchRules(); this.placeRifts(); }
    else if (id === 'dontblink') { const now = Date.now(); for (const h of this.hiders.values()) this.nextBlink(h, now, this.huntAt - now); }
    else if (id === 'colossus' && first) this.makeGiant();
    else if (id === 'hunting' && first) {
      for (const v of this.vs) { v.tiny = true; v.lives = this.E.HUNT.lives; }
      this.huntMs = Math.min(this.huntMs, this.E.HUNT.ms); this.endsAt = this.huntAt + this.huntMs; // (a shorter clock: he only has to last it)
    } else if (id === 'closing') this.darkSetup();
    else if (id === 'shrunk') this.placeHoles();
    else if (id === 'otherside' && first) this.sidesSetup();
    else if (id === 'turncoat' && first) this.pickTurncoat();
    else if (id === 'cashout' && first) this.cashSetup(); // (./cashout.js)
    else if (id === 'warzone' && first) this.warWorld(); // (the clock, the crates, the guns: ./warzone.js)
    if (this.event && this.event.ammo === 'unlimited') for (const h of this.hiders.values()) { const g = this.gunFor(h); if (g.mag != null) h.reserve = Math.max(h.reserve, g.mag); } // (a magazine's worth spare at least: it never goes down)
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
      case 'colossus': A.drop = now + 15_000; break;
      case 'hunting': A.ping = now + 8000; A.drop = now + this.E.HUNT.drops.first; A.drops = 0; break;
      case 'closing': this.darkTimes(); break;
      default:
    }
  },

  updateEvent(now, dt) {
    if (this.eventId === 'shrunk' && this.phase === 'hide') this.updateHoles(now, dt); // (the holes work while they hide too)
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
      case 'glitch': this.updateRifts(now); break;
      case 'infection': for (const h of this.hiders.values()) if (h.status === 'eaten' && h.infectAt && now >= h.infectAt) this.infect(h, now); this.updateZombies(now); break;
      case 'dontblink': this.updateBlink(now, dt); break;
      case 'colossus':
        if (now >= A.drop) { this.supplyDrop(now); A.drop = now + this.E.COLOSSUS.drops; }
        if (this.flattened() >= this.E.COLOSSUS.flatten) this.end('flattened');
        else if (now - (A.flatSent || 0) > 1000) { A.flatSent = now; this.emit('flat', { k: round2(this.flattened()) }); }
        break;
      case 'hunting':
        if (now >= A.ping) { this.sensorPing(now); A.ping = now + this.E.HUNT.ping; }
        if (now >= A.drop && A.drops < this.E.HUNT.drops.most) { if (this.huntDrop(now)) A.drops++; A.drop = now + this.E.HUNT.drops.every; }
        break;
      case 'closing': this.updateDark(now); break;
      case 'shrunk': this.updateHoles(now, dt); break;
      case 'otherside': this.updateMirrors(now); break;
      case 'turncoat': this.updateTurncoat(now); break;
      case 'cashout': this.updateCash(now); break;
      case 'warzone': this.warUpdate(now); break; // (./warzone.js)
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
  /** A supply drop (contents: [[kind, amount], …]; by default ammo, water or boxes, and often a gun). true if it came down. */
  supplyDrop(now, contents0 = null) {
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
    if (!spot) return false;
    const contents = contents0 || [['ammo', 3], Math.random() < 0.5 ? ['water', 1] : ['blocks', 1]];
    if (!contents0 && Math.random() < 0.45) contents.push(['gun', 1]);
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
    for (const hb of this.hiderBots.values()) { hb.lured = { x: spot.x, z: spot.z, t: now }; if (contents0) for (const it of items) hb.known.add(it.id); } // (an ammo drop: everyone heard where: the bots know what's in it)
    this.addFeed('🪂', `A supply drop came down (${area})`);
    return true;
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

  // ------------------------------------------------ the hooks every Event can use
  /** As the round starts (onStart): anything the Event has to say. */
  eventAnnounce() {
    const id = this.eventId;
    if (id === 'doubletrouble') {
      const extra = this.vs[this.vs.length - 1];
      this.announce(`👥 Double Trouble: ${extra && extra.id ? `${this.nameOf(extra.id)} was picked to be him too` : 'a bot is him too'}. Unlimited ammo for everyone (you still reload).`);
    } else if (id === 'infection') this.announce(`🧟 Infection: it starts with one of him. Anyone he catches gets back up as a small Verity (or a green zombie: one touch and it has you, but one hit knocks it down). Shoot a small one off a friend: one hit and they're free. Stay yourself till the end, or get out.`);
    else if (id === 'glitch') this.announce(`👾 The Glitch: ${this.map.tiles.map((t) => this.LV.LEVELS[t.level].name).join(', ')}, all at once. Step into a rift (the tears in the air) and it throws you to another one.`);
    else if (id === 'dontblink') this.announce(`👁️ Don't Blink: he only moves while none of you is looking at him (lit, or in your flashlight). You'll blink every ${Math.round(this.E.BLINK.every[0] / 1000)}–${Math.round(this.E.BLINK.every[1] / 1000)} s, sooner while you stare: take turns. Stare at him for ${this.E.BLINK.stare / 1000} s while he has someone and he lets go.`);
    else if (id === 'colossus') this.announce(`🗿 Colossus: ${this.maxHp} health, and it never heals. The back of his head takes double, and shooting his arms and legs out doesn't slow him. He wins if he flattens ${Math.round(this.E.COLOSSUS.flatten * 100)}% of the level's walls, or the clock runs out. Unlimited ammo, and supplies every ${this.E.COLOSSUS.drops / 1000} s.`);
    else if (id === 'hunting') this.announce(`🏹 Hunting Season: he has ${this.E.HUNT.lives} lives. Take them all in ${clock(this.huntMs)}. The sensor pings roughly where he is every ${this.E.HUNT.ping / 1000} s. Your ammo runs out as usual: a crate of ammo crashes in every ${this.E.HUNT.drops.every / 1000} s (${this.E.HUNT.drops.most} in all; everyone hears where), and a punch always works.`);
    else if (id === 'shrunk') this.announce(`🐭 Shrunk: you're a few inches tall. His grab or his swipe takes you at once. The little arches in the walls are mouse holes, right through: walk into one (or press your use key at it) and you crawl out the other side, where he can't follow. Crouch in one and he can't reach you, for ${this.E.SHRUNK.hole.ms / 1000} s at a time. Each breaker's a big lever: it takes two of you to pull. Your guns barely hurt him, but hit the same leg ${this.E.SHRUNK.trip.hits} times and he trips.`);
    else if (id === 'turncoat') this.announce(`🎭 The Turncoat: one Verity, and one of you is secretly working for him. They can cut a breaker's power (it goes off ${this.E.TURN.cut.delay / 1000} s later), mark you for him, or jam your gun for a moment. Think you know who? Press your vote key to call a vote: the hunt pauses while you all pick a name or skip, and more than half of you on one name votes them out: whoever it is, they're dead, out of the round, so be sure. He knows who the turncoat is.`);
    else if (id === 'otherside') this.announce(`🪞 The Other Side: there are two of this level, the one you know and a rotted copy on top of it. Walk up to a mirror and press your use key to cross. He starts on the other side, and he can only catch you (or be shot) on the same side. Some breakers are only on one side.`);
    else if (id === 'cashout') this.announce(`💰 Cashout: open the vault (your use key on it; it bursts open ${this.E.CASHOUT.open / 1000} s later), carry the cash box to the cashout (the tall machine), and keep him off it for the ${this.E.CASHOUT.cash / 1000} s it counts. He wins if he holds on at the cashout for ${this.E.CASHOUT.steal / 1000} s, catches you all, or the clock runs out first. No exit tonight.`);
    else if (id === 'warzone') this.warAnnounce(); // (./warzone.js)
    else if (id === 'closing') this.announce(`🕳️ The Closing Dark: ${this.E.CLOSING.rings.length} stages, each with ${this.E.CLOSING.warn / 1000} s of warning. Anyone left in the dark ${this.E.CLOSING.grace / 1000} s after it closes is gone. It closes in on the exit.`);
  },

  /** A reload took `take` rounds out of the reserve: with unlimited ammo, they go straight back. */
  refill(h, take) {
    if (take > 0 && this.event && this.event.ammo === 'unlimited') h.reserve += take;
  },

  /** A hider's stats as the pay sees them: with unlimited ammo, what hits pay for is capped (payCaps: engine/events.js CAPS). */
  payStats(h) {
    const C = this.payCaps;
    if (!C) return h.stats;
    const out = { ...h.stats };
    for (const k of Object.keys(C)) if (out[k] > C[k]) out[k] = C[k];
    return out;
  },

  /** Someone's been caught (eaten: the brain's his). Infection: they'll get up as one of him in a moment. */
  eventEaten(v, h, now) {
    if (this.eventId !== 'infection') return;
    this.brainGone(h.id); // (no brains to carry back tonight: nobody's out, they're one of him)
    h.infectAt = now + this.E.INFECT.fall;
    if (!h.bot) this.emit('infected', { id: h.id, at: h.infectAt, ...(this.constructor.neverVerity(this.room, h.id) ? { zombie: 1 } : {}) }, h.id); // (zombie: they get up as one of those: zombify)
  },

  /** true: the Event ended the round itself (checkEnd does nothing more). */
  eventCheckEnd() {
    if (this.eventId === 'warzone') return this.warCheck(); // (a side with nobody standing, never the usual "nobody in play": ./warzone.js)
    // (The Turncoat: once nobody but the turncoat is left in it, it's over: they don't count for either side)
    if (this.eventId === 'turncoat' && this.tc && this.phase === 'hunt') {
      const left = this.inPlay();
      if (left.length && left.every((h) => h.id === this.tc.id)) { this.end(this.someoneOut() ? 'out' : 'eaten'); return true; }
    }
    return false;
  },

  /**
   * How the round ended, if the Event has its own way to win: { verityWins?, title?, order?(vRow, hiderRows, verityWins) }.
   * info: { reason, out, lived, turned, eatenRows, lives, safe, kept, n } (end()).
   */
  eventEnd(info) {
    if (this.eventId === 'cashout' && this.heist) return this.cashEnd(info); // (./cashout.js)
    if (this.eventId === 'turncoat' && this.tc) return this.tcEnd(info); // (./turncoat.js)
    if (this.eventId === 'infection') {
      // (the hiders win if anyone's still themselves at the end of the time, or got out; he wins when everyone's infected)
      // (the zombies count for him: in the infected, and ranked with him, just after the ones playing him)
      const { safe, n, turned, eatenRows, zombies = [] } = info;
      const won = safe > 0;
      const inf = turned.length + eatenRows.length + zombies.length;
      const zIds = new Set(zombies.map((h) => h.id));
      const order = (vRow, hiderRows, vw) => {
        const z = hiderRows.filter((r) => zIds.has(r.playerId)); const rest = hiderRows.filter((r) => !zIds.has(r.playerId));
        return vw ? [...vRow, ...z, ...rest] : [...rest.slice(0, safe), ...vRow, ...z, ...rest.slice(safe)];
      };
      return { verityWins: !won, order, title: won ? `🧟 ${safe} of ${n} stayed themselves` : `🧟 Everyone was infected (${inf} of ${n})` };
    }
    const hidersFirst = (vRow, hiderRows) => [...hiderRows, ...vRow];
    const vFirst = (vRow, hiderRows) => [...vRow, ...hiderRows];
    const at = clock(Math.min(Date.now(), this.endsAt) - this.huntAt);
    if (this.eventId === 'colossus') {
      // (the hiders win only by bringing him down; time, the level flattened, or everyone eaten: his)
      const { reason, lived, n } = info;
      if (reason === 'felled') return { verityWins: false, lives: true, winners: lived.map((h) => h.id), order: hidersFirst, title: `🗿 The giant came down at ${at} (${lived.length} of ${n} still standing)` };
      const flat = Math.min(100, Math.round(this.flattened() * 100));
      return { verityWins: true, lives: false, winners: [], order: vFirst, title: reason === 'flattened' ? `🗿 The giant flattened the level (${flat}% of its walls)` : reason === 'time' ? `🗿 Time ran out: the giant still stands (${flat}% flattened)` : '🗿 The giant ate everyone' };
    }
    if (this.eventId === 'hunting') {
      const { reason, lived, n } = info;
      const v = this.vs[0]; const left = v ? v.lives : 0;
      if (reason === 'hunted') return { verityWins: false, lives: true, winners: lived.map((h) => h.id), order: hidersFirst, title: `🏹 Hunted down at ${at}: all ${this.E.HUNT.lives} of his lives taken` };
      return { verityWins: true, lives: false, winners: [], order: vFirst, title: reason === 'time' ? `🏹 He survived the hunt (${left} of ${this.E.HUNT.lives} lives left)` : `🏹 The hunted ate the hunters (${n} of ${n})` };
    }
    if (this.eventId === 'closing') {
      // (the ones the dark took count for him, like brains he kept)
      const { reason, safe, kept, n } = info;
      const dark = [...this.hiders.values()].filter((h) => h.voided && this.player(h.id)).length;
      const his = kept + dark;
      const won = reason !== 'nuke' && his > 0 && his > safe;
      return { verityWins: won, ...(won ? { title: `🕳️ The dark and him took ${his} of ${n}${dark ? ` (the dark: ${dark})` : ''}` } : {}) };
    }
    return null;
  },

  /** The results line for one of him who was one of them (null: the usual, "Eaten on floor n"). */
  eventTurnedLine(v, was) {
    if (this.eventId === 'infection' && v.small) return `🧟 Infected at ${clock((was.eatenAt || 0) - this.huntAt)}`;
    return null;
  },

  /** A zombie's results line (Infection): when they turned, and who they got. */
  zombieLine(h) {
    const got = h.zGot || 0;
    return `🧟 A zombie from ${clock((h.eatenAt || 0) - this.huntAt)}${got ? ` · got ${got}` : ''}`;
  },

  /** The money, last (playerMoney: id → $): an Event that changes it. Hunting Season: $25 for each life he kept, if he won. */
  eventPay(playerMoney, { played, verityWins }) {
    if (this.eventId === 'turncoat' && this.tc) this.tcPay(playerMoney, verityWins); // (the turncoat: paid as his side; the hiders, if they voted them out: ./turncoat.js)
    if (this.eventId === 'cashout') this.cashPay(playerMoney); // (./cashout.js)
    if (this.eventId === 'hunting' && verityWins) for (const v of played) if (playerMoney[v.id] != null) playerMoney[v.id] += 25 * Math.max(0, v.lives || 0);
    if (this.eventId === 'infection') { // (Infection's zombies: paid for whoever they got, only so many, and with him if he won; nothing for being shot)
      const Z = this.E.ZOMBIE;
      for (const h of this.hiders.values()) if (h.status === 'zombie' && playerMoney[h.id] != null) playerMoney[h.id] += Math.min(h.zGot || 0, Z.payMax) * Z.pay + (verityWins ? Z.win : 0);
    }
  },

  /** Someone's put one of him down (knockDown, after the usual). true: the Event's dealt with it (the round's over). */
  eventDown(v, byId, now) {
    if (this.eventId === 'warzone' && this.war) return this.warDown(v, byId, now); // (a respawn off his side, or out: ./warzone.js)
    if (this.eventId === 'colossus') { this.announce(`🗿 ${byId ? this.nameOf(byId) : 'They'} brought the giant down!`); this.addFeed('🗿', `${byId ? this.nameOf(byId) : 'Someone'} brought the giant down`); this.end('felled'); return true; }
    if (this.eventId === 'hunting') {
      v.lives = Math.max(0, (v.lives ?? this.E.HUNT.lives) - 1);
      this.emit('lives', { vi: v.i, lives: v.lives, by: byId });
      if (!v.lives) { this.announce(`🏹 ${byId ? this.nameOf(byId) : 'They'} took his last life!`); this.end('hunted'); return true; }
      this.announce(`🏹 ${v.lives} li${v.lives === 1 ? 'fe' : 'ves'} left.`);
    }
    return false;
  },

  /** × a hit on him, for the Event: Colossus's back of the head (the shooter behind his head) counts double. */
  hurtMul(v, byId, wound) {
    if (this.eventId === 'shrunk') { this.tripCheck(v, byId, wound); return this.E.SHRUNK.gun; }
    if (!v.giant || !(wound.head > 0)) return 1;
    const h = this.hiders.get(byId);
    if (!h) return 1;
    const f = lookDir(v.yaw); const hd = this.headOf(v);
    return (h.p[0] - hd[0]) * f[0] + (h.p[2] - hd[2]) * f[2] < 0 ? this.E.COLOSSUS.back : 1;
  },

  /** His size (y: his height): Infection's small ones, Colossus, Hunting Season's. */
  sizeOf(v, y = false) {
    if (v.small) return this.E.INFECT.scale;
    if (v.giant) return y ? this.E.COLOSSUS.tall : this.E.COLOSSUS.size;
    if (v.tiny) return this.E.HUNT.scale;
    return this.vtype(v).scale || 1; // (Baby Verity: his own, unless the Event sets it: index.js vtype)
  },

  /** What the browsers need for the Event, in the round's state (and anyone joining late). */
  eventState(viewerId) {
    const id = this.eventId;
    if (id === 'turncoat') return this.tc ? this.tcState(viewerId) : {}; // (tc: only the turncoat's own browser; the vote, everyone's: ./turncoat.js)
    if (id === 'closing' && this.dark) return { dark: this.darkSnap() };
    if (id === 'hunting') return { lives: this.vs.map((v) => v.lives ?? 0) };
    if (id === 'otherside') return { mirrors: this.mirrors.map((m) => ({ x: m.x, z: m.z, yaw: m.yaw })), bsides: Object.fromEntries([...this.breakers.values()].filter((b) => b.side != null).map((b) => [b.id, b.side])) };
    if (id === 'shrunk') return { holes: this.holes.map((o) => ({ i: o.i, x: o.fa[0], z: o.fa[1], yaw: o.ya, bx: o.fb[0], bz: o.fb[1], byaw: o.yb, a: o.a, b: o.b, c: o.c, r: o.r, d: o.d })) }; // (x, z, yaw: one face's arch; bx, bz, byaw: the other's; a, b: where you stand at each end)
    if (id === 'warzone') return this.warSnap(viewerId); // (./warzone.js)
    if (id === 'cashout') return this.heist ? { heist: this.cashSnap(viewerId) } : {}; // (the hiders' never says which of him is stealing: ./cashout.js)
    if (id === 'colossus') return { flat: round2(this.flattened()), flatWin: this.E.COLOSSUS.flatten };
    return {};
  },

  /** The bots playing him, for the Event (a VerityBot's update, first). true: it's dealt with this tick. */
  eventBot(b, now, dt) {
    const v = b.v;
    if (this.eventId === 'dontblink' && v.stone) { b.path = null; return true; } // (frozen while they look: he waits, and picks up after)
    if (this.eventId === 'hunting') return this.huntedBot(b, now, dt);
    if (this.eventId === 'otherside') return this.mirrorBot(b, now, dt);
    if (this.eventId === 'cashout') return this.cashBot(b, now, dt); // (./cashout.js)
    if (this.eventId === 'colossus' && v.state === 'hunt' && now >= (v.stompAt || 0)) {
      const r = this.E.COLOSSUS.stomp.r * 0.85;
      const f = lookDir(v.yaw); const k = this.sizeOf(v); const C = this.E.COLOSSUS; // (walls round his front feet: a stomp's worth bringing down)
      const w = this.M.wallsNear(this.map, v.x + f[0] * 0.8 * k, v.z + f[2] * 0.8 * k, C.stomp.walls, this.lordKeep || (this.lordKeep = this.M.keepWalls(this.map)));
      if (this.aliveHiders().some((h) => Math.hypot(h.p[0] - v.x, h.p[2] - v.z) < r && !this.boxed(h)) || w.h.length + w.v.length >= 3 || Math.random() < dt / 12) this.stomp(v, now);
    }
    if (this.eventId === 'colossus' && v.state === 'hunt' && b.mode === 'patrol' && (!b.goal || b.goal.why !== 'flatten' || !b.path || !b.path.length)) this.flattenGoal(b, now); // (nobody to chase: off to where the most walls still stand)
    if (this.eventId === 'closing' && this.dark && b.goal && this.outside(b.goal.x, b.goal.z, 1)) { const p = this.darkSpot(0.7); if (p) b.setGoal(p.x, p.z, now, 'patrol'); }
    return false;
  },

  // ------------------------------------------------------------------ Don't Blink
  /** When this one next blinks (from), and no warning yet. */
  nextBlink(h, now, wait = 0) {
    const B = this.E.BLINK;
    h.blinkAt = now + Math.max(0, wait) + rand(B.every[0], B.every[1]);
    h.blinkWarned = false;
  },

  /** Is this one of them watching this one of him (looking his way, nothing in between, and he's lit or in their flashlight)? */
  watching(h, v, now) {
    const B = this.E.BLINK; const M = this.M;
    if (now < (h.blinkUntil || 0) || h.knock || now < (h.blindUntil || 0) || now < (h.dazedUntil || 0) || this.boxed(h)) return false;
    if (!this.plainSight(v) || v.state === 'down') return false; // (in a parcel, or looking like one of them: they don't know it's him)
    const f = lookDir(h.r[0]);
    const far = this.eventId === 'mist' ? 9 : B.far;
    const head = this.eyesOf(v);
    for (const pt of [[v.x, v.z], [head[0], head[2]]]) {
      const dx = pt[0] - h.p[0]; const dz = pt[1] - h.p[2]; const d = Math.hypot(dx, dz);
      if (d > far) continue;
      const cos = d > 0.01 ? (dx * f[0] + dz * f[2]) / d : 1;
      if (d > 1.2 && cos < Math.cos(B.fov)) continue;
      if (!M.los(this.map, [h.p[0], h.p[2]], pt, this.blockRects)) continue;
      const beam = (h.f & 1) && d < B.beam && cos > 0.9;
      const nv = h.gear === 'nvg' && h.gs && h.gs.on; // (night vision: the dark's as good as lit)
      if (beam || nv || d < 2.5 || this.lit(pt[0], pt[1], now) >= B.lit) return true;
    }
    return false;
  },

  /**
   * Every tick: who's looking at each of him (stone: he can't move, act or be hurt; a pin or a bite in progress waits,
   * and BLINK.stare ms of it and he lets go), and everyone's eyes (blinking: BLINK; tired twice as fast while watching).
   */
  updateBlink(now, dt) {
    const B = this.E.BLINK;
    const alive = this.aliveHiders();
    const watched = new Map(this.vs.map((v) => [v, []]));
    for (const h of alive) {
      if (!h.blinkWarned && now >= h.blinkAt - B.warn) { h.blinkWarned = true; if (!h.bot) this.emit('blink', { warn: 1 }, h.id); }
      if (now >= h.blinkAt) {
        h.blinkUntil = now + B.shut;
        if (!h.bot) this.emit('blink', { shut: h.blinkUntil }, h.id);
        this.nextBlink(h, now, B.shut);
      }
      let on = false;
      for (const v of this.vs) if (this.watching(h, v, now)) { watched.get(v).push(h.id); on = true; }
      if (on) h.blinkAt -= dt * 1000 * (B.tire - 1); // (staring tires the eyes)
      h.watchingV = on;
    }
    for (const v of this.vs) {
      const ids = watched.get(v);
      const stone = ids.length > 0 && ['hunt', 'grab', 'eat', 'break', 'jump'].includes(v.state);
      v.watchers = ids;
      if (stone !== Boolean(v.stone)) {
        v.stone = stone;
        if (stone) { v.lungeUntil = 0; if (v.id && !v.bot) this.emit('stone', { vi: v.i, on: 1 }, v.id); } else if (v.id && !v.bot) this.emit('stone', { vi: v.i, on: 0 }, v.id);
        this.dirty = true;
      }
      if (!stone) { v.stareMs = 0; continue; }
      // (a pin, a bite or tearing at a block: it waits while they look; a pin or a bite stared at long enough, and he lets go)
      if (['grab', 'eat', 'break'].includes(v.state)) v.until += dt * 1000;
      if (this.killing(v)) {
        v.stareMs = (v.stareMs || 0) + dt * 1000;
        if (v.stareMs >= B.stare) { v.stareMs = 0; this.letGo(v, ids[0], now); }
      }
    }
  },

  /** A hider bot in Don't Blink: where to look (him, if it should be the one watching), or null. */
  botWatch(hb, h, v, sees, now) {
    if (this.eventId !== 'dontblink' || !v || !sees) return null;
    const others = (v.watchers || []).filter((id) => id !== h.id);
    const tired = h.blinkAt - now < 3000; // (a blink coming: let someone else watch, if anyone is)
    if (others.length && tired) return null;
    return [v.x, v.z];
  },

  // ------------------------------------------------------------------ Colossus
  /** The giant: one of him, plain Verity, nearly three times the size, with the health bar for the whole team. */
  makeGiant() {
    const C = this.E.COLOSSUS;
    this.maxHp = Math.round(this.G.HP * (C.hp + C.per * this.hiders.size) * C.mul); // (×3 since 2026-12-10: fracHp)
    for (const v of this.vs) { v.giant = true; v.type = this.VT.DEFAULT_TYPE; v.gT = null; v.hp = this.maxHp; v.forced = true; }
    // (the inside walls the level started with that can come down: how much of it is flattened is out of these. Not the
    // ones nothing brings down (keepWalls: a breaker's, the vault's, the elevator's; none in Colossus as it is), so 75%
    // always means 75% of what he can break: every inside wall of every level, measured 2026-12-10)
    const map = this.map; let n = 0;
    const keep = this.lordKeep || (this.lordKeep = this.M.keepWalls(map));
    for (let r = 1; r < map.rows; r++) for (let c = 0; c < map.cols; c++) if (map.wallH[r * map.cols + c] && !keep.has(`h${r * map.cols + c}`)) n++;
    for (let c = 1; c < map.cols; c++) for (let r = 0; r < map.rows; r++) if (map.wallV[r * (map.cols + 1) + c] && !keep.has(`v${r * (map.cols + 1) + c}`)) n++;
    this.wallsAll = Math.max(1, n);
  },

  /**
   * His health as a share of it is worked out (a sniper's or a rocket's headshot, a rocket's blast, a punch): for the
   * giant, the health he had before it was tripled (COLOSSUS.mul), so those take three times as many too.
   */
  fracHp(v) { return v && v.giant ? this.maxHp / this.E.COLOSSUS.mul : this.maxHp; },

  /** How much of the level's inside walls are down (0..1). */
  flattened() { return this.wallsAll ? Math.min(1, (this.broken.h.length + this.broken.v.length) / this.wallsAll) : 0; },

  /**
   * The giant's bot with nobody to chase: off to where the most walls are still standing (a 5 × 5 patch of cells, the
   * nearer the better). Without it he wandered, and only got to 55–70% in seven minutes on the bigger levels.
   */
  flattenGoal(b, now) {
    const map = this.map; const v = b.v; const cols = map.cols; const C = this.M.CELL;
    const walls = []; // (every inside wall still up: its middle)
    for (let r = 1; r < map.rows; r++) for (let c = 0; c < cols; c++) if (map.wallH[r * cols + c]) walls.push([(c + 0.5) * C, r * C]);
    for (let c = 1; c < cols; c++) for (let r = 0; r < map.rows; r++) if (map.wallV[r * (cols + 1) + c]) walls.push([c * C, (r + 0.5) * C]);
    let best = null; let bs = 0;
    for (const w of walls) {
      const d = Math.hypot(w[0] - v.x, w[1] - v.z);
      if (d < 1.2) continue; // (on top of it already: it's coming down)
      let n = 0; for (const o of walls) if (Math.abs(o[0] - w[0]) < 2.6 * C && Math.abs(o[1] - w[1]) < 2.6 * C) n++;
      const sc = n / (8 + d);
      if (sc > bs) { bs = sc; best = w; }
    }
    if (best) b.setGoal(best[0], best[1], now, 'flatten');
  },

  /** His stomp (his attack with nobody in reach): walls round it come down, and anyone close is knocked flat. */
  stomp(v, now) {
    const C = this.E.COLOSSUS; const M = this.M; const map = this.map;
    if (v.state !== 'hunt' || now < (v.stompAt || 0) || v.stone || now < (v.stunUntil || 0)) return false;
    v.stompAt = now + C.stomp.cd;
    const f = lookDir(v.yaw); const k = this.sizeOf(v);
    const x = v.x + f[0] * 0.8 * k; const z = v.z + f[2] * 0.8 * k; // (his front feet)
    const walls = M.wallsNear(map, x, z, C.stomp.walls, this.lordKeep || (this.lordKeep = M.keepWalls(map)));
    this.breakNow(walls);
    for (const [id, b] of [...this.blocks]) if (Math.hypot(M.center(b.c) - x, M.center(b.r) - z) < C.stomp.walls + 0.5) this.removeBlock(id, 'broken', null);
    this.objBlast(x, z, C.stomp.walls, 'smashed', null, v);
    let flat = 0;
    for (const h of this.aliveHiders()) {
      const d = Math.hypot(h.p[0] - x, h.p[2] - z);
      if (d < C.stomp.r * 2.5) this.addFear(h, 20 * (1 - d / (C.stomp.r * 2.5)), now);
      if (d < C.stomp.r && !h.knock && !this.boxed(h) && now >= (h.swatSafe || 0) && this.swat(v, h, now, [x, z])) flat++;
    }
    this.emit('stomp', { vi: v.i, x: round2(x), z: round2(z), r: C.stomp.r, walls, flat });
    if (count(walls)) { this.repathBots(); for (const hb of this.hiderBots.values()) hb.path = null; }
    this.dirty = true;
    return true;
  },

  // ------------------------------------------------------------------ Hunting Season
  /** The sensor: everyone hunting sees roughly where he is (up to HUNT.off m off); the hider bots go and look. */
  sensorPing(now) {
    const H = this.E.HUNT;
    for (const v of this.vs) {
      if (['gone', 'down', 'nuked', 'held'].includes(v.state)) continue;
      const a = Math.random() * Math.PI * 2; const r = Math.random() * H.off;
      const x = clamp(v.x + Math.cos(a) * r, 1, this.map.W - 1); const z = clamp(v.z + Math.sin(a) * r, 1, this.map.D - 1);
      this.emit('sensor', { x: round2(x), z: round2(z), r: H.off, vi: v.i, area: this.M.areaName(this.map, x, z) });
      for (const hb of this.hiderBots.values()) hb.lured = { x, z, t: now };
    }
  },

  /**
   * Hunting Season's ammo: the hunters start with the usual (the room's setting), so a crate of ammo crashes in now and
   * then (HUNT.drops): a box a hunter, × the ammo setting, at least min. Never anything else: it's what runs out.
   */
  huntDrop(now) {
    const D = this.E.HUNT.drops; const set = this.settings.ammo;
    const mul = set === 'scarce' ? 0.6 : set === 'plenty' ? 1.6 : 1;
    const n = Math.max(D.min, Math.round(this.hiders.size * D.per * mul));
    return this.supplyDrop(now, Array.from({ length: n }, () => ['ammo', set === 'plenty' ? 5 : 3]));
  },

  /**
   * Hunting Season's bot him: anyone close, or anyone with a clear look at him, and he's away round a corner they
   * can't see (biting back only if they're on top of him); otherwise somewhere a long way from all of them.
   */
  huntedBot(b, now, dt) {
    const v = b.v; const M = this.M;
    if (v.state !== 'hunt' || now < (v.stunUntil || 0) || now < (v.dropUntil || 0) || now < b.blindUntil) return false;
    let near = null; let nd = Infinity;
    for (const h of this.aliveHiders()) {
      const d = Math.hypot(h.p[0] - v.x, h.p[2] - v.z);
      if (d < nd && (d < 7 || (d < 20 && M.los(this.map, [h.p[0], h.p[2]], [v.x, v.z], this.blockRects)))) { near = h; nd = d; }
    }
    if (near && nd < this.diff.reach + 1.2) return false; // (right on top of him: he bites, as usual)
    if (near) {
      if (b.mode !== 'retreat' || !b.path || !b.path.length || now - b.pathAt > 1500) b.retreatFrom(near, now);
      b.walk(now, dt); b.useAbilities(now, null);
      return true;
    }
    if (!b.path || !b.path.length || !b.goal || b.goal.why !== 'lie' || now - b.pathAt > 15_000) {
      const sp = pick(this.comebackSpots(v));
      if (sp) b.setGoal(sp.x, sp.z, now, 'lie');
    }
    b.mode = 'patrol';
    b.walk(now, dt); b.useAbilities(now, null); b.listen(now);
    return true;
  },

  // ------------------------------------------------------------------ The Closing Dark
  /** Where it closes in on (the exit; with no way out, the middle) and how far the furthest corner is. */
  darkSetup() {
    const map = this.map; const ex = map.exit; const C = this.E.CLOSING;
    const x = ex && this.breakersNeed ? this.M.center(ex.c) : map.W / 2; const z = ex && this.breakersNeed ? this.M.center(ex.r) : map.D / 2;
    const R0 = Math.max(...[[0, 0], [map.W, 0], [0, map.D], [map.W, map.D]].map(([a, b]) => Math.hypot(a - x, b - z)));
    this.dark = { x: round2(x), z: round2(z), R: round2(R0 + 1), R0, stage: 0, rings: C.rings.map((k) => round2(Math.max(C.min, k * R0))), at: [], warned: -1 };
  },

  /** The hunt's started: when each ring closes. */
  darkTimes() { const D = this.dark; D.at = this.E.CLOSING.at.map((k) => Math.round(this.huntAt + k * this.huntMs)); },

  darkSnap() { const D = this.dark; return { x: D.x, z: D.z, R: D.R, stage: D.stage, next: D.rings[D.stage] ?? null, at: D.at[D.stage] ?? null, warn: this.E.CLOSING.warn, grace: this.E.CLOSING.grace }; },

  /** Is (x, z) in the dark (or within m of it)? */
  outside(x, z, m = 0) { const D = this.dark; return Boolean(D) && Math.hypot(x - D.x, z - D.z) > D.R - m; },

  /** A random open spot well inside what's left (k: × the radius), or null. */
  darkSpot(k = 0.6, R = this.dark.R) {
    const M = this.M; const map = this.map; const D = this.dark;
    for (let t = 0; t < 40; t++) {
      const a = Math.random() * Math.PI * 2; const r = Math.sqrt(Math.random()) * R * k;
      const c = clamp(M.cellOf(D.x + Math.cos(a) * r), 0, map.cols - 1); const rr = clamp(M.cellOf(D.z + Math.sin(a) * r), 0, map.rows - 1);
      const x = M.center(c); const z = M.center(rr);
      if (Math.hypot(x - D.x, z - D.z) < R - 1 && !M.blocked(map, x, z, M.VERITY_R + 0.05, this.solid()) && !this.carCell(c, rr)) return { x, z, c, r: rr };
    }
    return null;
  },

  updateDark(now) {
    const D = this.dark; const C = this.E.CLOSING;
    if (!D) return;
    const next = D.rings[D.stage];
    if (next != null && D.warned < D.stage && now >= D.at[D.stage] - C.warn) {
      D.warned = D.stage;
      this.emit('darkWarn', this.darkSnap());
      this.announce(`🕳️ The dark is coming: in ${Math.round((D.at[D.stage] - now) / 1000)} s everything more than ${Math.round(next)} m from the exit is gone. Get inside the line.`);
    }
    if (next != null && now >= D.at[D.stage]) this.darkClose(now);
    // (anyone in the dark: a few seconds to get out of it)
    for (const h of this.aliveHiders()) {
      if (!this.outside(h.p[0], h.p[2])) { if (h.voidAt) { h.voidAt = 0; if (!h.bot) this.emit('void', { on: 0 }, h.id); } continue; }
      if (!h.voidAt) { h.voidAt = now; if (!h.bot) this.emit('void', { on: 1, until: now + C.grace }, h.id); }
      if (now - h.voidAt >= C.grace) this.swallow(h, now);
    }
    // (him: pushed in)
    for (const v of this.vs) {
      if (!['hunt', 'break', 'jump', 'box'].includes(v.state) || !this.outside(v.x, v.z, -0.3)) continue;
      const a = Math.atan2(v.z - D.z, v.x - D.x);
      let x = D.x + Math.cos(a) * (D.R - 1.5); let z = D.z + Math.sin(a) * (D.R - 1.5);
      if (this.M.blocked(this.map, x, z, this.M.VERITY_R, this.solid())) { const sp = this.darkSpot(0.9); if (sp) { x = sp.x; z = sp.z; } }
      this.tp(v, x, z);
      if (v.bot) this.botOf(v).repath();
    }
  },

  /** A ring closes: everything in it goes (items, blocks), and the breakers that are still off move inward. */
  darkClose(now) {
    const D = this.dark; const M = this.M; const map = this.map;
    D.R = D.rings[D.stage]; D.stage++;
    for (const it of [...this.items.values()]) if (this.outside(it.x, it.z) && it.kind !== 'brain') { this.items.delete(it.id); this.emit('itemGone', { id: it.id, by: null, kind: it.kind }); }
    for (const [id, b] of [...this.blocks]) if (this.outside(M.center(b.c), M.center(b.r))) this.removeBlock(id, 'crumbled');
    const moved = [];
    for (const b of this.breakers.values()) {
      if (b.done || !this.outside(b.x, b.z, 1)) continue;
      const spot = this.breakerInside(b.id);
      if (!spot) continue;
      for (const o of this.hiders.values()) if (o.holding === b.id || (o.task && o.task.id === b.id)) this.stopHold(o);
      Object.assign(b, spot, { progress: 0, broken: false });
      const mb = map.breakers.find((x) => x.id === b.id); if (mb) Object.assign(mb, spot);
      moved.push({ id: b.id, ...spot });
    }
    this.lordKeep = null;
    this.emit('darkClose', { ...this.darkSnap(), moved });
    this.announce(`🕳️ The dark closed in. ${D.stage < D.rings.length ? 'It will come again.' : 'This is all that\'s left.'}${moved.length ? ` ${moved.length} breaker${moved.length === 1 ? '' : 's'} moved inward.` : ''}`);
    this.addFeed('🕳️', `The dark closed in (${D.stage}/${D.rings.length})`);
    this.repathBots();
    for (const hb of this.hiderBots.values()) { hb.path = null; hb.goal = null; }
    this.dirty = true;
  },

  /** A new spot for a breaker, on a plain wall of a cell well inside the dark (not by another breaker, or the exit). */
  breakerInside(id) {
    const M = this.M; const map = this.map; const D = this.dark;
    const ex = map.exit;
    for (let t = 0; t < 60; t++) {
      const sp = this.darkSpot(0.85);
      if (!sp) return null;
      if (ex && Math.abs(sp.c - ex.c) + Math.abs(sp.r - ex.r) < 2) continue;
      if ([...this.breakers.values()].some((o) => o.id !== id && Math.abs(o.c - sp.c) + Math.abs(o.r - sp.r) < 2)) continue;
      const b = M.breakerSpot(map, sp.c, sp.r, Math.random);
      if (b && Math.hypot(b.x - D.x, b.z - D.z) < D.R - 1) return b;
    }
    return null;
  },

  /** In the dark too long: gone (they count for him at the end: eventEnd). */
  swallow(h, now) {
    h.status = 'nuked'; h.voided = true; h.eatenAt = now; h.voidAt = 0;
    this.stopHold(h); this.stopRevive(h);
    if (h.brain) this.dropCarried(h);
    this.hiderBots.delete(h.id);
    this.emit('voided', { id: h.id, x: round2(h.p[0]), z: round2(h.p[2]) });
    this.announce(`🕳️ The dark took ${this.nameOf(h.id)}.`);
    this.addFeed('🕳️', `The dark took ${this.nameOf(h.id)}`);
    this.dirty = true;
    this.checkEnd();
  },

  /** A hider bot in the Closing Dark: in the dark, or outside the next ring with it coming: where to go instead (or null). */
  darkPull(hb, me, now) {
    if (this.eventId === 'shrunk') return this.holePull(hb, me, now);
    if (this.eventId === 'cashout') return this.cashPull(hb, me, now); // (the heist: ./cashout.js)
    const D = this.dark;
    if (this.eventId !== 'closing' || !D) return null;
    const next = D.rings[D.stage];
    const soon = next != null && now >= D.at[D.stage] - this.E.CLOSING.warn;
    const R = soon ? next : D.R;
    if (Math.hypot(me[0] - D.x, me[1] - D.z) < R - 1.5) return null;
    if (hb.pull && hb.pull.R === R) return hb.pull;
    const sp = this.darkSpot(0.6, R);
    hb.pull = sp ? { x: sp.x, z: sp.z, R } : null;
    return hb.pull;
  },

  // (The Turncoat: its own file, ./turncoat.js)

  // ------------------------------------------------------------------ The Other Side
  /** Two of the level (side 0, the one they know; 1, the rotted copy): the mirrors, who starts where, and which breakers are only on one side. */
  sidesSetup() {
    const O = this.E.OTHER; const M = this.M; const map = this.map; const solid = this.solid();
    for (const h of this.hiders.values()) h.side = 0;
    for (const v of this.vs) v.side = 1; // (he starts on the other side: they have a moment)
    // (the first breaker's on both; after that, every other one is only on the rotted side, the rest only on theirs)
    [...this.breakers.values()].forEach((b, i) => { b.side = i === 0 ? null : i % 2; });
    const want = Math.max(O.min, Math.round(map.cols * map.rows / O.per));
    const cells = [];
    for (let r = 0; r < map.rows; r++) for (let c = 0; c < map.cols; c++) cells.push([c, r]);
    for (let i = cells.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [cells[i], cells[j]] = [cells[j], cells[i]]; }
    const out = [];
    for (let pass = 0; pass < 2 && out.length < want; pass++) {
      const apart = pass ? O.apart / 2 : O.apart;
      for (const [c, r] of cells) {
        if (out.length >= want) break;
        const x = M.center(c); const z = M.center(r);
        if (M.blocked(map, x, z, 0.9, solid) || out.some((m) => Math.hypot(m.x - x, m.z - z) < apart)) continue;
        if (map.exit && Math.hypot(map.exit.x - x, map.exit.z - z) < 3) continue;
        if ([...this.breakers.values()].some((b) => Math.hypot(b.x - x, b.z - z) < 2)) continue;
        if ([...this.items.values()].some((it) => Math.hypot(it.x - x, it.z - z) < O.use + 0.3) || (this.objNear && this.objNear(x, z, O.use).length)) continue; // (nothing lying about in reach of it: its prompt would have to share)
        out.push({ x: round2(x), z: round2(z), yaw: round2(Math.random() * Math.PI) });
      }
    }
    this.mirrors = out;
  },

  /** Are these two (him, them, a breaker) on different sides? (Always false in any other Event.) A breaker on both: never. */
  apart(a, b) {
    if (this.eventId !== 'otherside' || !a || !b || a.side === null || b.side === null) return false;
    return (a.side | 0) !== (b.side | 0);
  },

  /** Every tick: anyone (them or him) who's stepped into a mirror goes through to the other side. */
  updateMirrors(now) {
    const O = this.E.OTHER;
    if (!this.mirrors || !this.mirrors.length) return;
    const near = (x, z) => this.mirrors.some((m) => Math.hypot(m.x - x, m.z - z) < O.reach);
    // (bots step into one; people press their use key at one: useMirror)
    for (const h of this.aliveHiders()) if (h.bot && now >= (h.mirrorAt || 0) && !h.knock && near(h.p[0], h.p[2])) this.crossOver(h, null, now);
    for (const v of this.vs) if (v.bot && now >= (v.mirrorAt || 0) && v.state === 'hunt' && near(v.x, v.z)) this.crossOver(null, v, now);
  },

  /** A person's use key (or his mirror key) at a mirror: through it, if there's one in reach. */
  useMirror(h, v, now) {
    if (this.eventId !== 'otherside' || !this.mirrors.length) return false;
    const e = h || v; const x = h ? h.p[0] : v.x; const z = h ? h.p[2] : v.z;
    if (now < (e.mirrorAt || 0) || (h && (h.status !== 'alive' || h.knock || now < (h.dazedUntil || 0))) || (v && v.state !== 'hunt')) return false; // (the same as the browser's prompt: hider.js mirrorHere, seeker.js mirrorPrompt)
    if (!this.E.mirrorNear(this.mirrors, x, z, !h, this.E.OTHER.lag)) return false;
    this.crossOver(h, v, now);
    return true;
  },

  /** Through the mirror: the other side (what they were holding or doing there, let go). */
  crossOver(h, v, now) {
    const O = this.E.OTHER;
    const e = h || v;
    e.side = (e.side | 0) ? 0 : 1;
    e.mirrorAt = now + O.again;
    if (h) {
      this.stopHold(h); this.stopRevive(h);
      const hb = this.hiderBots.get(h.id); if (hb) { hb.path = null; }
      this.emit('mirror', { id: h.id, side: h.side, x: round2(h.p[0]), z: round2(h.p[2]) });
    } else {
      const b = this.botOf(v); if (b) { b.path = null; b.goal = null; b.seen.clear(); b.target = null; }
      this.emit('mirror', { vi: v.i, side: v.side, x: round2(v.x), z: round2(v.z) });
    }
    this.dirty = true;
  },

  /**
   * The Other Side's bot him: nobody left on his side, or nobody seen on it for OTHER.lonely ms (and more of them on
   * the other side), and he goes through the nearest mirror; otherwise he hunts as ever.
   */
  mirrorBot(b, now, dt) {
    const v = b.v; const O = this.E.OTHER;
    if (v.state !== 'hunt' || now < (v.stunUntil || 0) || now < (v.dropUntil || 0) || !this.mirrors.length) return false;
    const alive = this.aliveHiders();
    const mine = alive.filter((h) => !this.apart(h, v)).length;
    const lonely = now - Math.max(b.lastSeenAny || 0, v.mirrorAt || 0, this.huntAt) > O.lonely && alive.length - mine >= mine;
    if (mine && !lonely) { if (b.goal && b.goal.why === 'mirror') { b.goal = null; b.path = null; } return false; }
    if (!b.goal || b.goal.why !== 'mirror' || !b.path || !b.path.length) {
      let best = null; let bd = Infinity;
      for (const m of this.mirrors) { const d = Math.hypot(m.x - v.x, m.z - v.z); if (d < bd) { bd = d; best = m; } }
      if (!best) return false;
      b.setGoal(best.x, best.z, now, 'mirror');
      if (b.path) b.path.push({ x: best.x, z: best.z });
    }
    b.mode = 'patrol';
    b.walk(now, dt);
    return true;
  },

  /** A hider bot in The Other Side: on the wrong side for the breaker it's after, the nearest mirror (or null). */
  mirrorVia(h, b) {
    if (this.eventId !== 'otherside' || !b || b.side == null || !this.apart(h, b) || !this.mirrors.length) return null;
    let best = null; let bd = Infinity;
    for (const m of this.mirrors) { const d = Math.hypot(m.x - h.p[0], m.z - h.p[2]); if (d < bd) { bd = d; best = m; } }
    return best;
  },

  // ------------------------------------------------------------------ Shrunk
  /**
   * The mouse holes: passages through the foot of a plain wall between two open cells, well apart, one for every
   * SHRUNK.hole.per cells (at least min). Each { i, w: the wall's middle, n: the way through (a → b), a, b: where you
   * stand at each end (a hider's width off the wall), fa, fb: each face (where the arch is drawn), ya, yb: each arch's
   * yaw }. Never on the outer wall, by deep water or a pit, somewhere nobody can get to (the vault), the exit, the
   * elevator or a breaker, a wall the level keeps clear (its layout.seamOk), or with anything solid at either end.
   */
  placeHoles() {
    const S = this.E.SHRUNK.hole; const M = this.M; const map = this.map; const cols = map.cols;
    const want = Math.max(S.min, Math.round(map.cols * map.rows / S.per));
    const solid = this.solid(); const hw = M.WALL_T / 2; const off = hw + M.HIDER_R + 0.05;
    const dist = map.distFromStart; const L = map.lift; const V = map.vault;
    const def = M.defAt(map, 0, 0).d; const seamOk = def && def.layout && def.layout.seamOk; const holeOk = def && def.layout && def.layout.holeOk; // (a wall the level keeps clear, or has something drawn along its foot)
    const bad = (c, r) => !M.inside(map, c, r) || M.deepAt(map, r * cols + c) || !(dist[r * cols + c] >= 0) || (map.exit && map.exit.c === c && map.exit.r === r)
      || (L && ((L.c === c && L.r === r) || (L.fc === c && L.fr === r))) || (V && Math.abs(V.c - c) + Math.abs(V.r - r) < 2);
    const switches = [...this.breakers.values(), ...(this.vaultSw ? this.vaultSw.values() : [])];
    const clear = (x, z) => !M.blocked(map, x, z, M.HIDER_R + 0.02, solid) && !(this.objNear && this.objNear(x, z, M.HIDER_R + 0.4).length)
      && !switches.some((b) => Math.hypot(b.x - x, b.z - z) < 1.6) && ![...this.items.values()].some((it) => Math.hypot(it.x - x, it.z - z) < 0.7);
    const cands = [];
    for (let r = 0; r < map.rows; r++) for (let c = 0; c < cols; c++) for (const d of [1, 2]) { // (every inside wall once: its right and bottom)
      const nc = c + M.DIRS[d][0]; const nr = r + M.DIRS[d][1];
      if (!M.wallAt(map, c, r, d) || M.edgeKind(map, c, r, d) !== M.KIND.wall || bad(c, r) || bad(nc, nr)) continue;
      if ((seamOk && !(seamOk(map, c, r, d) && seamOk(map, nc, nr, (d + 2) % 4))) || (holeOk && !(holeOk(map, c, r, d) && holeOk(map, nc, nr, (d + 2) % 4)))) continue;
      const n = M.DIRS[d]; const w = [d === 1 ? (c + 1) * M.CELL : M.center(c), d === 2 ? (r + 1) * M.CELL : M.center(r)];
      const a = [w[0] - n[0] * off, w[1] - n[1] * off]; const b = [w[0] + n[0] * off, w[1] + n[1] * off];
      if (!clear(a[0], a[1]) || !clear(b[0], b[1])) continue;
      if (!M.clearLine(map, [M.center(c), M.center(r)], a, solid) || !M.clearLine(map, [M.center(nc), M.center(nr)], b, solid)) continue; // (each end in the open, straight from the middle of its own cell)
      cands.push({ w, n, a, b, c, r, d });
    }
    for (let i = cands.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [cands[i], cands[j]] = [cands[j], cands[i]]; }
    const out = [];
    for (let pass = 0; pass < 2 && out.length < Math.max(S.min, pass ? 0 : want); pass++) for (const k of cands) { // (well apart; a small, crowded level: closer, to make the fewest)
      if (out.length >= (pass ? S.min : want)) break;
      if (out.some((o) => Math.hypot(o.w[0] - k.w[0], o.w[1] - k.w[1]) < (pass ? 2.4 : 6))) continue;
      const R2 = (p) => [round2(p[0]), round2(p[1])];
      out.push({ i: out.length, c: k.c, r: k.r, d: k.d, w: R2(k.w), n: k.n, a: R2(k.a), b: R2(k.b), fa: R2([k.w[0] - k.n[0] * hw, k.w[1] - k.n[1] * hw]), fb: R2([k.w[0] + k.n[0] * hw, k.w[1] + k.n[1] * hw]), ya: round2(Math.atan2(-k.n[0], -k.n[1])), yb: round2(Math.atan2(k.n[0], k.n[1])) });
    }
    this.holes = out;
  },

  /** Is this hole still a hole (its wall still standing: TNT or a rocket can bring it down)? */
  holeOpen(o) { return this.M.wallAt(this.map, o.c, o.r, o.d); },

  /**
   * The mouse hole that hides this one (or null): crawling through it, or crouched at either end of it (bots: just at
   * it) while the holes can still hide them.
   */
  inHole(h, now = Date.now()) {
    if (this.eventId !== 'shrunk' || h.status !== 'alive') return null;
    if (h.crawl) return h.crawl.o;
    if (now < (h.holeCd || 0) || !(h.bot || (h.f & 2))) return null;
    const R = this.E.SHRUNK.hole.r;
    return this.holes.find((o) => this.holeOpen(o) && (Math.hypot(o.a[0] - h.p[0], o.a[1] - h.p[2]) < R || Math.hypot(o.b[0] - h.p[0], o.b[1] - h.p[2]) < R)) || null;
  },

  /**
   * Into a mouse hole (walked into, at one end: hider.js holePush; a bot: holePull), and out of the other end
   * SHRUNK.hole.crawl ms later (updateHoles). He can't reach them in there; then not again for `again` ms. false: no.
   */
  holeCrawl(h, i, now) {
    const S = this.E.SHRUNK.hole; const M = this.M;
    const nope = (text) => { if (!h.bot && text) this.emit('nope', { text }, h.id); return false; }; // (every refusal says why: it used to be silent, and looked like the hole not working)
    if (this.eventId !== 'shrunk' || h.status !== 'alive' || h.crawl) return false;
    if (this.phase !== 'hunt' && this.phase !== 'hide') return nope('🐭 Not now.');
    if (now < (h.crawlAt || 0)) return nope(`🐭 Catching your breath: the holes take you again in ${Math.ceil((h.crawlAt - now) / 1000)} s.`);
    if (h.knock || now < (h.dazedUntil || 0)) return nope('🐭 Not while you\'re knocked silly.');
    if (this.boxed(h)) return false;
    const o = this.holes[i | 0];
    if (!o || !this.holeOpen(o)) return nope('🐭 That hole\'s gone: the wall came down.');
    // (the same catch zone as their browser's, engine/events.js holeAt, with lag m over it for where we have them: only
    // this hole's own far end is ever where they come out, so no other wall lets anyone through)
    const z = this.E.holeAt([o], h.p[0], h.p[2], S.lag);
    if (!z) return nope('🐭 Get right up to the hole first.');
    const to = z.k > 0 ? o.b : o.a;
    if (M.blocked(this.map, to[0], to[1], M.HIDER_R, this.solid()) || (this.objNear && this.objNear(to[0], to[1], M.HIDER_R + 0.2).length)) return nope('🐭 Something\'s blocking the other end of that hole.');
    this.stopHold(h); this.stopRevive(h);
    h.crawl = { o, to, until: now + S.crawl };
    h.tpSeq++; // (where their browser has them doesn't count till they're out: the 'move's wait)
    this.emit('crawl', { id: h.id, i: o.i, from: [round2(h.p[0]), round2(h.p[2])], to, until: h.crawl.until, s: h.tpSeq });
    const hb = this.hiderBots.get(h.id); if (hb) { hb.path = null; hb.goal = null; }
    this.dirty = true;
    return true;
  },

  /**
   * Every tick: out of the other end for anyone whose crawl is done; how long each has been hidden by a hole (crouched
   * at one, or crawling: too long and it pushes them out: SHRUNK.hole.ms, then cd before crouching there hides them again).
   */
  updateHoles(now, dt) {
    const S = this.E.SHRUNK.hole;
    for (const h of this.hiders.values()) {
      if (!h.crawl) continue;
      if (h.status !== 'alive') { h.crawl = null; continue; }
      if (now < h.crawl.until) continue;
      const to = h.crawl.to; h.crawl = null; h.crawlAt = now + S.again;
      this.tp(h, to[0], to[1]);
      const hb = this.hiderBots.get(h.id); if (hb) { hb.path = null; hb.goal = null; }
    }
    for (const h of this.aliveHiders()) {
      if (!this.inHole(h, now)) { h.holeMs = 0; continue; }
      h.holeMs = (h.holeMs || 0) + dt * 1000;
      if (h.holeMs >= S.ms && !h.crawl) {
        h.holeMs = 0; h.holeCd = now + S.cd;
        if (!h.bot) this.emit('nope', { text: `🐭 Too cramped: out you come. Crouching in the holes won't hide you for ${S.cd / 1000} s.` }, h.id);
        const hb = this.hiderBots.get(h.id); if (hb) { hb.path = null; hb.goal = null; hb.pull = null; }
      }
    }
  },

  /**
   * A hider bot in Shrunk: with him close, the nearest mouse hole's nearer end (the 'inward' mode goes there); at it,
   * with him closer still, through it (holeCrawl). null: nothing to go for.
   */
  holePull(hb, me, now) {
    const h = hb.h; const S = this.E.SHRUNK.hole;
    if (this.phase !== 'hunt' || h.crawl) return null;
    const near = this.nearestV(me[0], me[1], (o) => o.state === 'hunt' || o.state === 'grab' || o.state === 'eat');
    if (!near || !near.v || near.d > 12) return null;
    let best = null; let end = null; let bd = 10;
    for (const o of this.holes) {
      if (!this.holeOpen(o)) continue;
      for (const p of [o.a, o.b]) { const d = Math.hypot(p[0] - me[0], p[1] - me[1]); if (d < bd) { best = o; end = p; bd = d; } }
    }
    if (!best) return null;
    const far = end === best.a ? best.b : best.a;
    if (bd < S.enter && near.d < 8 && Math.hypot(far[0] - near.v.x, far[1] - near.v.z) > near.d && this.holeCrawl(h, best.i, now)) return null; // (he's on it: through the wall, away from him)
    if (now < (h.holeCd || 0) && now < (h.crawlAt || 0)) return null;
    return { x: end[0], z: end[1] };
  },

  /** A hit on him (Shrunk): the same leg hit SHRUNK.trip.hits times close together, and he goes over. */
  tripCheck(v, byId, wound) {
    const T = this.E.SHRUNK.trip; const now = Date.now();
    const leg = wound.limbs && (wound.limbs[2] > 0 ? 2 : wound.limbs[3] > 0 ? 3 : -1);
    if (leg == null || leg < 0 || !byId) return;
    const t = v.trip && v.trip.leg === leg && now - v.trip.at < T.window ? v.trip : (v.trip = { leg, n: 0, at: now });
    t.n++; t.at = now;
    if (t.n < T.hits || now < (v.stunUntil || 0)) return;
    v.trip = null;
    v.stunUntil = now + T.ms; v.lungeUntil = 0;
    this.emit('tripped', { vi: v.i, x: round2(v.x), z: round2(v.z), by: byId, until: v.stunUntil, leg: this.G.LIMB.names[leg] });
    this.announce(`🐭 ${this.nameOf(byId)} tripped ${this.vs.length > 1 ? this.vName(v) : 'him'} (his ${this.G.LIMB.names[leg]}): he's down for ${T.ms / 1000} s.`);
    this.addFeed('🐭', `${this.nameOf(byId)} tripped ${this.vName(v)}`);
    this.dirty = true;
  },

  // ------------------------------------------------------------- Double Trouble
  /**
   * One more of him than the room would have (n: how many it would): a person from the hiders, picked at random, as
   * long as another person still hides; otherwise a bot. (Even with "Always one" set: one more is the Event.) Never
   * more than leaves one of them hiding. Returns how many there are now.
   */
  extraVerity(chosen, all, n) {
    if (all.length - n < 2) return n; // (it'd leave nobody hiding)
    const never = (id) => this.constructor.neverVerity(this.room, id);
    const free = all.filter((p) => !p.isBot && !chosen.ids.includes(p.id) && !never(p.id));
    const people = all.filter((p) => !p.isBot && !chosen.ids.includes(p.id)); // (the people who'd hide)
    if (free.length && people.length >= 2) {
      const p = pick(free);
      while (chosen.ids.length < n) chosen.ids.push(null); // (the slots before it: bots, as they were)
      chosen.ids.push(p.id);
    }
    return n + 1;
  },

  // ------------------------------------------------------------------ The Glitch
  /**
   * Each piece's rules for him (its level's info.rules: how far he hears and sees, how soon he heals and is back, the
   * bot's reactions), worked out once. His squeeze isn't here: maze.js wadeHim has it (his speed where he is, for a
   * person playing him too).
   */
  glitchRules() {
    const base = { ...this.diff };
    this.tileRules = true;
    this.tileDiffs = this.map.tiles.map((t) => { this.useRules(t.level); return { ...this.diff, crawl: base.crawl, lunge: base.lunge }; });
    this.tileRules = false;
    this.useRules('glitch');
    this.baseDiff = this.diff;
  },

  /** The rules where this one of him is (null: back to the round's own). Every tick, round each of him (tick). */
  rulesFor(v) {
    if (!this.tileDiffs) return;
    if (!v) { this.diff = this.baseDiff; return; }
    const t = this.M.tileAt(this.map, v.x, v.z);
    this.diff = t ? this.tileDiffs[t.k] : this.baseDiff;
  },

  /**
   * The rifts: one in each piece, somewhere open: not where anyone starts, nor by a breaker, the exit, the vault, a
   * seam's doorway or anything lying about. Best in the middle of open floor (a cell with all eight round it open too,
   * so there's always a way round it); where a piece has none of that (the hotel's corridors), a junction or a room's
   * cell that isn't the only way anywhere; failing that, at least not the only way anywhere (a rift in the one corridor
   * to somewhere would be a wall nobody could pass: they'd be sent off every time).
   */
  placeRifts() {
    const M = this.M; const map = this.map; const cols = map.cols;
    const rm = map.hiderSpawn.room; const stuff = this.items ? [...this.items.values()] : [];
    const taken = (c, r) => (c >= rm.c0 - 1 && c <= rm.c0 + rm.w && r >= rm.r0 - 1 && r <= rm.r0 + rm.h) || map.breakers.some((b) => Math.abs(b.c - c) + Math.abs(b.r - r) < 2)
      || (map.exit && Math.abs(map.exit.c - c) + Math.abs(map.exit.r - r) < 3) || (map.vault && Math.abs(map.vault.c - c) + Math.abs(map.vault.r - r) < 2) || M.deepAt(map, r * cols + c)
      || (map.seams || []).some(([sc, sr, d]) => Math.min(Math.abs(sc - c) + Math.abs(sr - r), Math.abs(sc + M.DIRS[d][0] - c) + Math.abs(sr + M.DIRS[d][1] - r)) < 2)
      || stuff.some((it) => Math.hypot(it.x - M.center(c), it.z - M.center(r)) < RIFT.reach + 0.9); // (nor on anything lying about: picking it up would send you off)
    const free = (c, r) => M.inside(map, c, r) && !M.deepAt(map, r * cols + c) && !M.blocked(map, M.center(c), M.center(r), 0.8, this.solid());
    // (the 3×3 cells about it: no wall between any two of them, no deep water, nothing solid)
    const open = (c, r) => {
      for (let b = r - 1; b <= r + 1; b++) for (let a = c - 1; a <= c + 1; a++) {
        if (!free(a, b)) return false;
        if (a < c + 1 && M.wallAt(map, a, b, 1)) return false;
        if (b < r + 1 && M.wallAt(map, a, b, 2)) return false;
      }
      return true;
    };
    // (with this cell shut, does everyone still reach every other cell they could? by the walls, from where they start)
    const reach = (skip) => {
      const seen = new Uint8Array(cols * map.rows); const s = map.hiderSpawn; const q = [s.r * cols + s.c]; seen[q[0]] = 1; let n = 0;
      while (q.length) { const i = q.pop(); n++; const c = i % cols; const r = (i - c) / cols; for (let d = 0; d < 4; d++) { if (M.wallAt(map, c, r, d)) continue; const a = c + M.DIRS[d][0]; const b = r + M.DIRS[d][1]; const j = b * cols + a; if (!M.inside(map, a, b) || seen[j] || j === skip) continue; seen[j] = 1; q.push(j); } }
      return n;
    };
    const all = reach(-1);
    this.rifts = [];
    for (const t of map.tiles) {
      const tiers = [[], [], []];
      for (let r = t.r0 + 1; r < t.r0 + t.n - 1; r++) for (let c = t.c0 + 1; c < t.c0 + t.n - 1; c++) {
        const x = M.center(c); const z = M.center(r);
        if (taken(c, r) || !free(c, r) || (this.objNear && this.objNear(x, z, 1.0).length)) continue;
        if (open(c, r)) { tiers[0].push([c, r]); continue; }
        if (reach(r * cols + c) !== all - 1) continue;
        tiers[[0, 1, 2, 3].filter((d) => !M.wallAt(map, c, r, d)).length >= 3 ? 1 : 2].push([c, r]);
      }
      const got = tiers.find((l) => l.length);
      if (!got) continue;
      const [c, r] = got[Math.floor(Math.random() * got.length)];
      this.rifts.push({ id: this.rifts.length, x: M.center(c), z: M.center(r), c, r });
    }
  },

  /** Anyone (him too) who steps into a rift comes out of another, at random; then a moment before it takes them again. */
  updateRifts(now) {
    const R = this.rifts;
    if (R.length < 2) return;
    const near = (x, z) => R.find((q) => Math.hypot(q.x - x, q.z - z) < RIFT.reach);
    const send = (e, from, x, z) => {
      const to = pick(R.filter((q) => q !== from));
      // (out beside it, not in it: a free spot a metre or so off)
      const M = this.M; let at = [to.x, to.z];
      for (let a = 0; a < 8; a++) { const ang = Math.random() * Math.PI * 2; const px = to.x + Math.cos(ang) * 1.1; const pz = to.z + Math.sin(ang) * 1.1; if (!M.blocked(this.map, px, pz, 0.6, this.solid())) { at = [px, pz]; break; } }
      this.tp(e, at[0], at[1]);
      e.riftAt = now + RIFT.again;
      return { from: from.id, to: to.id, x: round2(at[0]), z: round2(at[1]), fx: round2(x), fz: round2(z) };
    };
    for (const h of this.aliveHiders()) {
      if (now < (h.riftAt || 0) || h.knock) continue;
      const q = near(h.p[0], h.p[2]);
      if (!q) continue;
      const fx = h.p[0]; const fz = h.p[2];
      this.stopHold(h); this.stopRevive(h);
      this.emit('rift', { id: h.id, ...send(h, q, fx, fz) });
      const hb = this.hiderBots.get(h.id); if (hb) hb.path = null;
    }
    for (const v of this.vs) {
      if (v.state !== 'hunt' || now < (v.riftAt || 0) || v.frozen) continue;
      const q = near(v.x, v.z);
      if (!q) continue;
      const fx = v.x; const fz = v.z;
      v.lungeUntil = 0;
      this.emit('rift', { vi: v.i, ...send(v, q, fx, fz) });
      if (v.bot) this.botOf(v).repath();
    }
  },

  // ------------------------------------------------------------------ Infection
  /** Caught a moment ago: they get up where they fell, as a small Verity (one of him now; nobody else's brain to save). */
  infect(h, now) {
    h.infectAt = 0;
    if (!h.bot && this.constructor.neverVerity(this.room, h.id)) { this.zombify(h, now); return; } // (staff set them never to play him: they get up as a zombie instead, still a person. Bots never do: they're never set to that)
    if (!h.bot && !this.player(h.id)) return; // (gone)
    const p = this.player(h.id);
    const person = !h.bot && p && !p.isBot;
    h.status = 'verity';
    h.turnedAt = now; h.turnedOn = this.floor.n;
    this.hiderBots.delete(h.id);
    const v = this.makeVerity(this.vs.length, person ? h.id : null, { x: h.p[0], z: h.p[2] }, now);
    v.type = this.VT.DEFAULT_TYPE; // (plain Verity, only small)
    v.small = true; v.was = h.id; v.turnedAt = now;
    v.state = 'held'; v.until = now + this.E.INFECT.rise; // (lying there a moment: their browser loads them in as him)
    v.yaw = h.r[0] || 0;
    if (person && !h.connected) v.bot = true;
    this.vs.push(v);
    h.vi = v.i;
    if (v.bot) this.botOf(v);
    this.emit('infect', { id: h.id, vi: v.i, x: v.x, z: v.z, until: v.until });
    this.announce(`🧟 ${this.nameOf(h.id)} is one of him now. A small one, getting up...`);
    this.addFeed('🧟', `${this.nameOf(h.id)} was infected`);
    this.dirty = true;
    this.sync(); // (everyone's browser builds one more of him; theirs starts again as him)
  },

  /** A small one gets up where they fell, and hunts. */
  smallRise(v, now) {
    v.state = 'hunt';
    v.grabCd = now + 1500; v.lastHitAt = now;
    this.emit('rise', { vi: v.i, small: 1 });
    if (v.bot) this.botOf(v).repath();
    this.dirty = true;
  },

  // ---------------------------------------------------------- Infection's zombies
  /**
   * Caught, and set never to play him (staff's 🚫 Never Verity): they get up where they fell as a zombie. Still a hider
   * (status 'zombie': their own first-person view and keys, a person's size), but on his side: nothing of a human's
   * (no gun, ability, building, breakers or exit; aliveHiders and inPlay leave them out, so nothing hunts them and the
   * win check counts them as his). They walk (zombieMove), touch the humans (updateZombies), and a hit knocks them down
   * for a moment (zombieShot). ZOMBIE: engine/events.js. A zombie who's left the room stays one, out of sight, till
   * they're back (index.js onPlayerRejoin).
   */
  zombify(h, now) {
    const Z = this.E.ZOMBIE;
    h.status = 'zombie';
    h.turnedAt = now;
    h.zDown = now + this.E.INFECT.rise; h.zSafe = 0; h.zTouch = h.zDown + 500; h.zGot = h.zGot || 0; // (lying there a moment, like a small one: then up)
    h.knock = null; h.holding = null; h.task = null; h.reviving = null; h.brain = null; h.part = null; h.reloadUntil = 0; h.revealedUntil = 0;
    h.dazedUntil = 0; h.knockedUntil = 0; h.getUp = null; h.f = 0; h.moveAt = now;
    if (h.flame && h.flame.on) this.flameOff(h, now, 'stopped');
    this.hiderBots.delete(h.id); // (never a bot's: bots aren't ever set to never play him)
    this.tp(h, h.p[0], h.p[2]); // (where they fell: and whatever their browser sent before this doesn't count)
    this.emit('zombie', { id: h.id, x: round2(h.p[0]), z: round2(h.p[2]), until: h.zDown, speed: Z.speed });
    this.announce(`🧟 ${this.nameOf(h.id)} is a zombie now, getting up... Don't let them touch you. One hit knocks a zombie down.`);
    this.addFeed('🧟', `${this.nameOf(h.id)} is a zombie`);
    this.dirty = true;
    this.sync(); // (their own browser: they're one of these now, not watching)
  },

  /** A zombie's move (their browser: hiderAction 'move'). Never faster than ZOMBIE.speed, never through a wall, still while they're down. */
  zombieMove(h, p, now) {
    const M = this.M; const map = this.map; const Z = this.E.ZOMBIE;
    if (!Array.isArray(p.p) || !Array.isArray(p.r) || ![p.p[0], p.p[2], p.r[0], p.r[1]].every(Number.isFinite)) return;
    if ((p.s | 0) !== h.tpSeq) return; // (from before we moved them)
    const back = () => { if (now - (h.tpAt || 0) > 400) { h.tpAt = now; this.tp(h, h.p[0], h.p[2]); } };
    h.r = [Math.round(p.r[0] * 1000) / 1000, clamp(Math.round(p.r[1] * 1000) / 1000, -1.55, 1.55)];
    const nx = clamp(p.p[0], -4, map.W + 4); const nz = clamp(p.p[2], -4, map.D + 4);
    const d = Math.hypot(nx - h.p[0], nz - h.p[2]);
    if (now < (h.zDown || 0)) { if (d > 0.25) back(); this.dirty = true; return; } // (knocked down: looking round is all)
    const dts = Math.max(0.05, (now - h.moveAt) / 1000);
    if (d > Z.speed * 1.6 * dts + 0.8 || M.blocked(map, nx, nz, 0.1, this.solid()) || this.objStops(h.p[0], h.p[2], nx, nz)) { back(); return; }
    h.p = [round2(nx), 0, round2(nz)];
    h.f = (p.f | 0) & 10; // (crouching, moving: nothing else of a human's)
    h.moveAt = now;
    this.dirty = true;
  },

  /**
   * Every tick (Infection): zombies getting back up, and any that's touching a human gets them: within ZOMBIE.reach, in
   * plain view (no walls, blocks or the shut exit between), and only the ones he could take himself (not in a parcel or a
   * mouse hole, not on the other side, not just freed or knocked flat). One at a time: ZOMBIE.again before the next, so a
   * lag spike that jumps a zombie through a crowd only gets one of them.
   */
  updateZombies(now) {
    const M = this.M; const Z = this.E.ZOMBIE;
    let humans = null;
    for (const z of this.hiders.values()) {
      if (z.status !== 'zombie') continue;
      if (z.zDown && now >= z.zDown) { z.zDown = 0; z.zSafe = now + Z.grace; this.emit('zup', { id: z.id }); this.dirty = true; }
      if (z.zDown || z.left || !z.connected || now < (z.zTouch || 0) || this.phase !== 'hunt') continue;
      humans = humans || this.aliveHiders();
      for (const h of humans) {
        if (h.status !== 'alive' || Math.hypot(h.p[0] - z.p[0], h.p[2] - z.p[2]) > Z.reach) continue;
        if (now < h.invulnUntil || now < (h.knockedUntil || 0) || h.knock || h.crawl || this.boxed(h) || this.inHole(h, now) || this.apart(z, h)) continue;
        const a = [z.p[0], z.p[2]]; const b = [h.p[0], h.p[2]];
        if (!M.los(this.map, a, b, this.blockRects) || !M.clearLine(this.map, a, b, this.solid())) continue;
        if (this.zombieShield(z, h, now)) break; // (a riot shield up: it breaks instead, and the zombie's knocked down)
        this.zombieGets(z, h, now);
        break;
      }
    }
  },

  /** A zombie got a human: caught, as if he had (they get up as one of his side in a moment: eventEaten). */
  zombieGets(z, h, now) {
    z.zTouch = now + this.E.ZOMBIE.again;
    z.zGot = (z.zGot || 0) + 1;
    this.endInvis(h, 'grabbed');
    if (h.gs && h.gs.hack) this.stopHack(h, true, 'grabbed');
    this.stopHold(h); this.stopRevive(h);
    h.status = 'eaten'; h.eatenAt = now; h.zBy = z.id;
    h.brain = null;
    // (what they were carrying spills out, as when he eats someone)
    if (h.part) this.dropPart(h);
    const left = this.G.toCarbine(h.gun, h.ammo + h.reserve);
    if (left > 0) this.dropItem('ammo', h.p[0], h.p[2], left);
    if (h.water > 0) this.dropItem('water', h.p[0] + 0.4, h.p[2], 1);
    if (h.cash > 0) { this.dropItem('cash', h.p[0] - 0.4, h.p[2], h.cash); h.cash = 0; }
    this.emit('eaten', { id: h.id, zi: z.id, x: h.p[0], z: h.p[2], how: 'zombie' });
    this.announce(`🧟 ${this.nameOf(z.id)} got ${this.nameOf(h.id)}.`);
    this.addFeed('🧟', `${this.nameOf(z.id)} got ${this.nameOf(h.id)}`);
    for (const o of this.aliveHiders()) if (Math.hypot(o.p[0] - h.p[0], o.p[2] - h.p[2]) < 26) this.addFear(o, 20, now);
    this.eventEaten(null, h, now); // (they get up in a moment: a small one of him, or a zombie too)
    this.dirty = true;
    this.checkEnd();
  },

  /** A riot shield up (gear.js shieldGrab's rule): it breaks, they're safe a moment, and the zombie's knocked back and down. */
  zombieShield(z, h, now) {
    if (!this.shieldUp(h, now)) return false;
    const A = this.gearDef(h, 'shield'); const M = this.M;
    h.gs.n = 0; h.gs.on = false;
    h.invulnUntil = Math.max(h.invulnUntil, now + A.safe);
    h.dazedUntil = Math.max(h.dazedUntil, now + A.jolt);
    h.stats.shields = (h.stats.shields || 0) + 1;
    let dx = z.p[0] - h.p[0]; let dz = z.p[2] - h.p[2];
    const d = Math.hypot(dx, dz) || 1; dx /= d; dz /= d;
    const [x, zz] = M.slide(this.map, z.p[0], z.p[2], dx * 1.5, dz * 1.5, M.HIDER_R, this.solid());
    this.tp(z, x, zz);
    this.zombieDown(z, now, h.id);
    this.emit('shieldBreak', { id: h.id, vi: null, zi: z.id, x: round2(h.p[0]), z: round2(h.p[2]) });
    this.addFeed('🛡️', `${this.nameOf(h.id)}'s shield stopped ${this.nameOf(z.id)}`);
    this.gearSync(h);
    return true;
  },

  /** A hit on a zombie (a bullet, the flamethrower, a punch): down for ZOMBIE.stun, unless they've only just got up. Nothing for it in the pay. */
  zombieShot(id, h, now) {
    const z = this.hiders.get(id);
    if (!z || z.status !== 'zombie' || now < (z.zDown || 0) || now < (z.zSafe || 0)) return false;
    this.zombieDown(z, now, h ? h.id : null);
    return true;
  },

  zombieDown(z, now, byId = null) {
    z.zDown = now + this.E.ZOMBIE.stun;
    this.emit('zdown', { id: z.id, by: byId, until: z.zDown, x: round2(z.p[0]), z: round2(z.p[2]) });
    this.dirty = true;
  },

  /**
   * For a hider bot (bots.js): the zombie it should worry about (the nearest up and about, within far m and in view),
   * as { z, d }, or null.
   */
  zombieNear(h, far = 10) {
    if (this.eventId !== 'infection') return null;
    let best = null; let bd = far;
    for (const z of this.hiders.values()) {
      if (z.status !== 'zombie' || z.left || (z.zDown && Date.now() < z.zDown)) continue;
      const d = Math.hypot(z.p[0] - h.p[0], z.p[2] - h.p[2]);
      if (d < bd && this.M.los(this.map, [h.p[0], h.p[2]], [z.p[0], z.p[2]], this.blockRects)) { bd = d; best = z; }
    }
    return best ? { z: best, d: bd } : null;
  },

  /** A small one with someone in its grip is hit: they're free (shot off a friend: a save). */
  letGo(v, byId, now) {
    const victim = this.hiders.get(v.victim);
    if (victim && victim.status === 'grabbed') {
      victim.status = 'alive';
      victim.invulnUntil = now + 2500;
      this.emit('freed', { id: victim.id, by: byId, vi: v.i });
      this.addFeed('🛟', `${this.nameOf(byId)} shot ${this.vName(v)} off ${this.nameOf(victim.id)}`);
      const h = this.hiders.get(byId);
      if (h && h.id !== victim.id) h.stats.saves++;
    }
    v.victim = null;
    v.state = 'hunt';
    v.grabCd = now + 2500;
    v.flinchUntil = Math.max(v.flinchUntil, now + 900);
    this.dirty = true;
  },
};

module.exports = { EventsMixin, BLOCK_LIMIT };
