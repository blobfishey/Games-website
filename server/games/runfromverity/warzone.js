'use strict';

/**
 * Run from Verity — Warzone, on the server (mixed into the game: `this` is the game; the catalog and its numbers:
 * engine/events.js EVENTS.warzone, WAR). Team against team, with no exit:
 *
 *   The pools (this.war.lives { h, v }): each side shares this.war.max respawns (E.warPool: 3 for everyone in the
 *   round as it starts, people and bots, both sides, to the nearest 5, at least 5; then three fifths of that,
 *   rounded up; later joiners don't change it). Anyone going down (a hider caught, one of
 *   him put down) costs their side one and is back WAR.respawn later, away from the other side, with WAR.protect of
 *   protection (a hider's: invulnUntil, ended by attacking; his: rageUntil, ended by grabbing or an ability). Going
 *   down with none left: out for good (warOut). A side with nobody standing (alive, or counting down to a respawn)
 *   loses (end 'war-h': his side's out; 'war-v': theirs). At the end of WAR.ms the side with more respawns left wins;
 *   the same number is a draw (nobody wins).
 *   A hider down: status 'dead' (backAt: when they're back; warOut: never), from one touch of him (tryGrab), Obesity
 *   landing on them (eaten), or the nuke. No brains, no grab, no bleeding out: nothing to bring back.
 *   One of him down: knockDown as usual (COLLAPSE_MS on the floor, then the vents: his three to pick from), but back
 *   at WAR.respawn (index.js knockDown), or out for good (a far-off backAt: never Infinity, it goes in JSON).
 *   The level: pitch dark, WAR.breakers breakers, each lighting its whole part (M.powered zones); he can't switch them
 *   off (no sabotage); all on opens nothing. Ammo: crates (ammo items, `crate`), WAR.crates of them at once, each
 *   replaced WAR.again after it's gone (dropping from the ceiling somewhere else: the 'drop' event, quiet); better guns
 *   lying about, each replaced WAR.gunAgain after it's taken. Everyone (re)spawns with the carbine, WAR.start rounds.
 *   The nuke vault: always on (catalog vault 'always'), at most WAR.switches switches and WAR.need hands on the
 *   button, once a round; the blast (warNuke) takes WAR.nuke respawns off his side and knocks every one of him down
 *   (no extra cost: they come back if there are respawns left); anyone of them near him goes down as usual.
 *   Pay (warEnd): base, each takedown (up to WAR.pay.kills), winning, pressing the button: never through the respawns.
 *
 * Hooks from ./events.js: eventSetup → warSetup, eventWorld → warWorld, updateEvent → warUpdate, eventAnnounce,
 * eventCheckEnd → warCheck, eventDown → warDown, eventState → warSnap. From index.js: tryGrab and eaten (warDie),
 * knockDown (backAt), nukeBoom (warNuke), end (warEnd), tick (no 'final' minute, no end at the nuke), hiderAction
 * (attacking ends protection), verityAction (the same for him; no sabotage), breakerDone (no exit), staff revive.
 * Bots: bots.js (hunting-style: after him, restocking; the vault on their own: botsNuke), sabotageTarget none.
 */

const round2 = (n) => Math.round(n * 100) / 100;
const clock = (ms) => { const t = Math.max(0, Math.round(ms / 1000)); return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`; };
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const WAR_GUNS = ['revolver', 'shotgun', 'rifle', 'minigun', 'flamer', 'sniper']; // (better than the carbine: never the cannon or the rocket launcher)
const OUT_MS = 1e9; // (out for good: a backAt that never comes; finite, so it survives JSON)

const WarzoneMixin = {
  /** In eventSetup (before the level's made): pitch dark, its breakers, a few vault switches, what counts capped. */
  warSetup() {
    const W = this.E.WAR;
    this.mapOpts.darkness = 'pitch';
    this.mapOpts.breakers = W.breakers; this.breakersSet = W.breakers;
    if (this.mapOpts.vault) this.mapOpts.vault = Math.min(this.mapOpts.vault, W.switches);
    // (missions and pay: crates refill forever and everyone keeps coming back, so what any of it counts stops early)
    this.payCaps = { ...this.E.CAPS, items: 10, blocks: 6, gear: 6, ghosts: 2, fixes: 0, revives: 0, saves: 0, breakers: W.breakers, vault: W.switches, doors: 1, nukes: 1 };
    this.vCapAll = W.cap; // (his mission counts: missions.js missionScan)
    this.war = null;
  },

  /** At the end of the constructor: the clock, everyone's carbine, the crates and the guns. */
  warWorld() {
    const W = this.E.WAR; const now = Date.now();
    this.hideMs = Math.min(this.hideMs, W.hide);
    this.huntAt = this.startedAt + this.hideMs;
    this.huntMs = W.ms; this.endsAt = this.huntAt + this.huntMs;
    this.carbineAmmo = W.start.slice();
    const max = this.E.warPool(this.hiders.size + this.vs.length); // (3 → 10, 5 → 15, 6 → 20, 8 → 25, 10 → 30)
    this.war = { max, lives: { h: max, v: max }, crates: new Set(), crateQ: [], guns: new Set(), gunQ: [], nuked: 0, lureAt: 0, sent: '' };
    for (const h of this.hiders.values()) { this.arm(h, this.G.DEFAULT_GUN, true); h.warK = 0; h.warD = 0; h.blocks = Math.min(h.blocks, 2); }
    for (const v of this.vs) { v.warK = 0; v.warOut = false; if (v.state === 'held') v.until = this.huntAt; } // (he counts the shorter hiding time too)
    for (const [id, it] of [...this.items]) if (it.kind === 'ammo' || it.kind === 'gun') this.items.delete(id); // (its own crates instead)
    for (let i = 0; i < W.crates; i++) this.warCrate(now, false);
    const guns = Math.min(W.most, W.guns + Math.floor(this.hiders.size / 2));
    for (let i = 0; i < guns; i++) this.warGun(false);
  },

  warAnnounce() {
    const W = this.E.WAR;
    this.announce(`⚔️ Warzone: each side has ${this.war.max} respawns. Anyone who goes down is back ${W.respawn / 1000} s later, and it costs their side one. One touch from him and you're down. When a side has none left, take down whoever's still standing. ${this.breakersNeed} breakers each light up part of the level; the nuke vault takes ${W.nuke} respawns off his side. No exit: after ${clock(W.ms)}, the side with more respawns left wins.`);
  },

  /** The respawns left: { h, v }. */
  warLives() { return { h: this.war.lives.h, v: this.war.lives.v }; },

  /**
   * A clear spot. kind 'crate': anywhere you can walk to, 10 m from him, apart from the other crates; 'gun': the same,
   * apart from the guns; 'hider': as far from every one of him still in as can be (a little random).
   */
  warSpot(kind) {
    const M = this.M; const map = this.map; const W = this.E.WAR;
    const solid = this.solid();
    const foes = this.vs.filter((v) => !v.warOut && !['gone', 'nuked', 'down'].includes(v.state));
    const near = kind === 'crate' ? [...this.war.crates] : kind === 'gun' ? [...this.war.guns] : [];
    const others = near.map((id) => this.items.get(id)).filter(Boolean);
    let best = null; let bs = -Infinity;
    for (let k = 0; k < (kind === 'hider' ? 90 : 50); k++) {
      const c = Math.floor(Math.random() * map.cols); const r = Math.floor(Math.random() * map.rows);
      const i = r * map.cols + c;
      if (!(map.distFromStart[i] >= 0)) continue; // (somewhere you can walk to: not the shut vault)
      if ((map.exit && map.exit.c === c && map.exit.r === r) || this.carCell(c, r) || map.breakers.some((b) => b.c === c && b.r === r) || this.blocks.has(M.cellId(map, c, r))) continue;
      if (map.vault && map.vault.c === c && map.vault.r === r) continue;
      const x = M.center(c) + (Math.random() - 0.5) * 0.8; const z = M.center(r) + (Math.random() - 0.5) * 0.8;
      if (M.blocked(map, x, z, 0.6, solid) || (this.objNear && this.objNear(x, z, 1.1).length)) continue;
      let fd = Infinity;
      for (const v of foes) fd = Math.min(fd, Math.hypot(v.x - x, v.z - z));
      if (kind === 'hider') {
        const s = Math.min(fd, 40) + Math.random() * 6;
        if (s > bs) { bs = s; best = { x, z }; }
        continue;
      }
      if (fd < 10 || others.some((o) => Math.hypot(o.x - x, o.z - z) < W.apart)) continue;
      return { x, z };
    }
    return best;
  },

  /** A crate of ammo: put there (the start), or dropping from the ceiling (fall: everyone sees it come down, quietly). */
  warCrate(now, fall = true) {
    const sp = this.warSpot('crate');
    if (!sp) return false;
    const it = { id: `w${++this.seq}`, kind: 'ammo', x: round2(sp.x), y: 0, z: round2(sp.z), rot: round2(Math.random() * 6.28), amount: this.E.WAR.box, crate: 1 };
    this.items.set(it.id, it);
    this.war.crates.add(it.id);
    if (fall) this.emit('drop', { x: it.x, z: it.z, items: [it], area: this.M.areaName(this.map, it.x, it.z), quiet: 1 });
    return true;
  },

  /** A better gun lying about (and one put back somewhere else after one's taken). */
  warGun(fall = true) {
    const sp = this.warSpot('gun');
    const list = WAR_GUNS.filter((g) => this.G.GUNS[g] && !this.G.gunOff(g));
    if (!sp || !list.length) return false;
    const it = { id: `w${++this.seq}`, kind: 'gun', gun: pick(list), x: round2(sp.x), y: 0, z: round2(sp.z), rot: round2(Math.random() * 6.28), amount: 1 };
    this.items.set(it.id, it);
    this.war.guns.add(it.id);
    if (fall) this.emit('drop', { x: it.x, z: it.z, items: [it], area: this.M.areaName(this.map, it.x, it.z), quiet: 1 });
    return true;
  },

  /** Every tick of the hunt: crates and guns put back, respawns, the bots pointed at the fight, the end. */
  warUpdate(now) {
    const W = this.E.WAR; const S = this.war;
    if (!S) return;
    for (const [set, q, ms] of [[S.crates, S.crateQ, W.again], [S.guns, S.gunQ, W.gunAgain]]) {
      for (const id of [...set]) if (!this.items.has(id)) { set.delete(id); q.push(now + ms); } // (however it went: picked up, blown up)
      while (q.length && now >= q[0]) { q.shift(); if (!(set === S.crates ? this.warCrate(now) : this.warGun())) q.push(now + 3000); } // (nowhere just now: in a moment)
    }
    for (const h of this.hiders.values()) {
      if (h.status === 'dead' && !h.warOut && !h.left && (h.connected || h.bot) && now >= h.backAt) this.warRespawn(h, now);
    }
    // (the hider bots: every 15 s, toward the nearest of him: it's a fight, not a hiding game)
    if (now >= S.lureAt) {
      S.lureAt = now + 15_000;
      for (const hb of this.hiderBots.values()) {
        const h = hb.h;
        if (!h || h.status !== 'alive') continue;
        const o = this.nearestV(h.p[0], h.p[2], (v) => v.state === 'hunt' && !v.warOut);
        if (o.v) hb.lured = { x: o.v.x + (Math.random() - 0.5) * 6, z: o.v.z + (Math.random() - 0.5) * 6, t: now };
      }
    }
    this.warCheck(now);
  },

  /**
   * A hider's down (caught, landed on, the nuke): out of it for WAR.respawn (their side one respawn fewer), or for good
   * if their side had none left. by: the one of him that did it (null: the blast).
   */
  warDie(h, now, v = null, how = 'caught', check = true) {
    if (h.status !== 'alive' && h.status !== 'grabbed') return;
    const S = this.war;
    this.endInvis(h, 'grabbed');
    if (h.gs && h.gs.hack) this.stopHack(h, true, 'grabbed');
    this.stopHold(h); this.stopRevive(h);
    if (h.flame && h.flame.on) this.flameOff(h, now, 'down');
    if (h.obj) this.objDrop(h);
    if (h.brain) this.dropCarried(h);
    h.knock = null; h.getUp = null;
    h.status = 'dead'; h.eatenAt = now; h.warD = (h.warD || 0) + 1;
    const out = S.lives.h <= 0;
    if (out) { h.warOut = true; h.backAt = now + OUT_MS; } else { S.lives.h--; h.backAt = now + this.E.WAR.respawn; }
    if (v) { v.warK = (v.warK || 0) + 1; if (h.staffIn) v.freeK = (v.freeK || 0) + 1; else this.vCount(v, 'grabs'); v.grabCd = Math.max(v.grabCd || 0, now + 1000); v.rageUntil = 0; }
    const who = v ? this.vName(v) : how === 'nuked' ? 'The nuke' : 'Something';
    this.emit('warDead', { id: h.id, vi: v ? v.i : -1, how, back: h.backAt, out: out ? 1 : 0, lives: this.warLives(), x: h.p[0], z: h.p[2] });
    if (!h.bot) this.emit('mine', this.mine(h), h.id);
    this.addFeed(how === 'nuked' ? '☢️' : how === 'crushed' ? '🍩' : '⚔️', `${who} took down ${this.nameOf(h.id)}${out ? ' (out: no respawns left)' : ''}`);
    for (const o of this.aliveHiders()) if (Math.hypot(o.p[0] - h.p[0], o.p[2] - h.p[2]) < 20) this.addFear(o, 12, now);
    this.dirty = true;
    if (check) this.warCheck(now);
  },

  /** Back in it: away from him, the carbine and its rounds again, WAR.protect of protection. */
  warRespawn(h, now, staff = false) {
    const sp = this.warSpot('hider') || { x: this.M.center(this.map.hiderSpawn.room.c0), z: this.M.center(this.map.hiderSpawn.room.r0) };
    h.status = 'alive'; h.backAt = 0; h.warOut = false;
    h.invulnUntil = now + this.E.WAR.protect;
    h.fear = 0; h.dazedUntil = 0; h.knockedUntil = 0; h.terrorUntil = 0; h.blindUntil = 0; h.swatSafe = 0;
    this.arm(h, this.G.DEFAULT_GUN, true); // (the carbine: whatever they'd found is where they fell, or gone)
    h.anchor = { x: sp.x, z: sp.z, t: now }; h.lingerWarned = false; h.moveAt = now;
    this.tp(h, sp.x, sp.z);
    const hb = this.hiderBots.get(h.id);
    if (hb) hb.revived();
    this.emit('warBack', { id: h.id, x: h.p[0], z: h.p[2], until: h.invulnUntil, lives: this.warLives(), ...(staff ? { staff: 1 } : {}) });
    if (!h.bot) this.emit('mine', this.mine(h), h.id);
    this.dirty = true;
  },

  /** One of him's down (knockDown, after the usual): his side's respawn, or out for good. true: handled. */
  warDown(v, byId, now) {
    const S = this.war;
    if (!this.warNuking) { if (S.lives.v > 0) S.lives.v--; else v.warOut = true; } else if (S.lives.v <= 0) v.warOut = true; // (the nuke's own downs cost nothing more: the WAR.nuke it takes is the cost)
    if (v.warOut) v.backAt = now + OUT_MS;
    const by = this.hiders.get(byId);
    if (by) by.warK = (by.warK || 0) + 1;
    this.emit('warDown', { vi: v.i, by: byId || null, out: v.warOut ? 1 : 0, back: v.backAt, lives: this.warLives() });
    if (!this.warNuking) {
      const him = this.vName(v);
      this.addFeed('⚔️', `${byId ? this.nameOf(byId) : 'Someone'} took down ${him}${v.warOut ? ' (out: no respawns left)' : ''}`);
    }
    this.dirty = true;
    if (!this.warNuking) this.warCheck(now);
    return true;
  },

  /** Is the round over? A side with nobody standing loses. true always (Warzone ends its own way: eventCheckEnd). */
  warCheck(now = Date.now()) {
    if (this.finished || !this.war || this.phase === 'ride') return true;
    const hs = [...this.hiders.values()];
    const hUp = hs.some((h) => (h.status === 'alive' && (h.connected || h.bot)) || (h.status === 'grabbed') || (h.status === 'dead' && !h.warOut && !h.left));
    const vUp = this.vs.some((v) => !v.warOut);
    if (!hUp) this.end('war-v');
    else if (!vUp) this.end('war-h');
    return true;
  },

  /**
   * The nuke lands (nukeBoom, in Warzone): WAR.nuke respawns off his side; every one of him knocked down (no more off
   * for that: back if there are respawns left), anyone of them within its reach of him down as usual, the walls across
   * it gone. The round goes on (unless that leaves a side with nobody).
   */
  warNuke(now) {
    const M = this.M; const map = this.map; const N = this.nuke; const S = this.war;
    const at = this.vs.map((v) => ({ v, x: v.x, z: v.z, ...M.nukeRange(map, v.x, v.z) }));
    const { x, z, blast, kill } = at[0];
    const took = Math.min(S.lives.v, this.E.WAR.nuke);
    S.lives.v -= took; S.nuked = took;
    const dead = this.inPlay().filter((h) => now >= h.invulnUntil && at.some((a) => Math.hypot(h.p[0] - a.x, h.p[2] - a.z) < a.kill));
    for (const h of dead) this.warDie(h, now, null, 'nuked', false);
    this.warNuking = true;
    for (const a of at) {
      const v = a.v;
      if (v.disguise) this.undisguise(v, now, 'quiet');
      this.parcelsHit(a.x, a.z, a.blast, 'blasted', N.by, now);
      if (v.state === 'down' || v.state === 'gone') continue; // (already down: his respawn's paid for)
      this.knockDown(v, null, now, 'nuke');
    }
    this.warNuking = false;
    for (const gh of [...this.ghosts.values()]) this.removeGhost(gh.id, null);
    if (this.decoys.size) this.clearDecoys(now, 'nuked');
    const keep = M.keepWalls(map);
    const walls = { h: [], v: [], p: [] };
    for (const a of at) {
      const w = M.wallsNear(map, a.x, a.z, a.blast, keep);
      for (const k of ['h', 'v', 'p']) for (const i of w[k]) if (!walls[k].includes(i)) walls[k].push(i);
    }
    if (walls.h.length || walls.v.length || walls.p.length) {
      M.breakWalls(map, walls);
      this.broken.h.push(...walls.h); this.broken.v.push(...walls.v); this.broken.p.push(...walls.p);
    }
    for (const [id, b] of [...this.blocks]) if (at.some((a) => Math.hypot(M.center(b.c) - a.x, M.center(b.r) - a.z) < a.blast)) this.removeBlock(id, 'blasted', N.by);
    for (const a of at) this.objBlast(a.x, a.z, a.blast, 'blasted');
    const more = at.slice(1).map((a) => ({ vi: a.v.i, x: round2(a.x), z: round2(a.z), blast: a.blast, kill: a.kill }));
    Object.assign(N, { done: true, dead: dead.map((h) => h.id), x: round2(x), z: round2(z), blast, kill, more, endAt: Infinity });
    this.emit('nukeBoom', { x: N.x, z: N.z, dead: N.dead, by: N.by, walls, blast, kill, more, war: { took, lives: this.warLives() } });
    const names = dead.map((h) => this.nameOf(h.id));
    this.announce(`☢️ The nuke went off: ${took} respawn${took === 1 ? '' : 's'} gone from ${this.vs.length > 1 ? 'the Veritys' : 'his'} side (${S.lives.v} left)${names.length ? `, and it took down ${names.join(', ')}` : ''}.`);
    this.addFeed('☢️', `The nuke took ${took} respawns off ${this.vs.length > 1 ? 'the Veritys' : 'Verity'}`);
    for (const hb of this.hiderBots.values()) hb.path = null;
    this.repathBots();
    this.dirty = true;
    this.sync();
    this.warCheck(now);
  },

  /** What the browsers need (and anyone joining late): the pools, and when you're back. */
  warSnap(viewerId) {
    const S = this.war;
    if (!S) return {};
    const h = this.hiders.get(viewerId);
    return { war: { max: S.max, lives: this.warLives(), nuked: S.nuked, out: this.vs.map((v) => (v.warOut ? 1 : 0)), ...(h ? { back: h.backAt || 0, gone: h.warOut ? 1 : 0 } : {}) } };
  },

  /** How many to hold the button down (in Warzone): half of their side still in it, at most WAR.need. */
  warNukeNeed() {
    const n = [...this.hiders.values()].filter((h) => !h.warOut && !h.left && h.status !== 'gone' && h.status !== 'verity').length;
    return Math.max(1, Math.min(this.E.WAR.need, Math.ceil(n / 2)));
  },

  /**
   * The end: who won (a side out of everyone, or more respawns left when the clock ran out; the same is a draw), each
   * side's takedowns and downs, and the pay (never through the respawns: capped).
   */
  warEnd(reason) {
    if (this.finished) return;
    const now = Date.now(); const S = this.war; const W = this.E.WAR; const P = W.pay;
    const all = [...this.hiders.values()].filter((h) => this.player(h.id) && h.status !== 'verity'); // ('verity': staff brought them in as one of him: their row is his (./bringin.js))
    const played = this.vs.filter((v) => v.id && this.player(v.id) && !v.left);
    const side = reason === 'war-h' ? 'h' : reason === 'war-v' ? 'v' : S.lives.h > S.lives.v ? 'h' : S.lives.v > S.lives.h ? 'v' : null;
    const kOf = (h) => h.stats.knockdowns || 0;
    const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
    const hRows = all.slice().sort((a, b) => kOf(b) - kOf(a) || (a.warD || 0) - (b.warD || 0))
      .map((h) => ({ playerId: h.id, k: kOf(h), detail: [`⚔️ ${plural(kOf(h), 'takedown')}`, `⬇️ down ${h.warD || 0}×`, ...(h.stats.nukes ? ['☢️ pressed the button'] : []), ...(h.stats.breakers ? [`⚡ ${h.stats.breakers}`] : []), ...(h.status === 'gone' ? ['👋 Left'] : h.warOut ? ['out of respawns'] : [])].join(' · ') }));
    const vRows = played.slice().sort((a, b) => (b.warK || 0) - (a.warK || 0) || a.downs - b.downs)
      .map((v) => ({ playerId: v.id, k: v.warK || 0, detail: [`${this.vtype(v).icon} ${this.vtype(v).name}`, `⚔️ ${plural(v.warK || 0, 'takedown')}`, `⬇️ down ${v.downs}×`, ...(v.warOut ? ['out of respawns'] : [])].join(' · ') }));
    const order = side === 'h' ? [...hRows, ...vRows] : side === 'v' ? [...vRows, ...hRows] : [...hRows, ...vRows].sort((a, b) => b.k - a.k);
    const ranking = order.map(({ playerId, detail }, i) => ({ playerId, detail, place: i + 1 }));
    const winnerIds = side === 'h' ? all.filter((h) => h.status !== 'gone').map((h) => h.id) : side === 'v' ? played.map((v) => v.id) : [];
    const him = this.vs.length > 1 ? 'the Veritys' : this.vName(this.vs[0]);
    const at = clock(Math.min(now, this.endsAt) - this.huntAt);
    const title = reason === 'war-h' ? `⚔️ They took down the last of ${him} at ${at}`
      : reason === 'war-v' ? `⚔️ ${him[0].toUpperCase()}${him.slice(1)} took down the last of them at ${at}`
        : side ? `⚔️ Time: ${side === 'h' ? 'the hiders win' : `${him[0].toUpperCase()}${him.slice(1)} win${this.vs.length > 1 ? '' : 's'}`} with ${S.lives[side]} respawns left to ${S.lives[side === 'h' ? 'v' : 'h']}`
          : `⚔️ A draw: ${S.lives.h} respawns left each`;
    const highlights = [];
    const topH = hRows[0] && all.find((h) => h.id === hRows.slice().sort((a, b) => b.k - a.k)[0].playerId);
    if (topH && kOf(topH)) highlights.push({ icon: '⚔️', label: 'Most takedowns (hiders)', value: `${kOf(topH)}`, playerId: topH.id });
    const topV = this.vs.slice().sort((a, b) => (b.warK || 0) - (a.warK || 0))[0];
    if (topV && topV.warK) highlights.push({ icon: '⚔️', label: this.vs.length > 1 ? `Most takedowns (${this.vName(topV)})` : 'His takedowns', value: `${topV.warK}`, playerId: topV.id && this.player(topV.id) ? topV.id : undefined });
    highlights.push({ icon: '❤️', label: 'Respawns left', value: `Hiders ${S.lives.h} · ${this.vs.length > 1 ? 'Veritys' : 'Verity'} ${S.lives.v}` });
    if (this.nuke && this.nuke.done) highlights.push({ icon: '☢️', label: 'Pressed the button', value: `−${S.nuked} for him`, playerId: this.nuke.by });
    const playerStats = {};
    for (const h of all) playerStats[h.id] = { knockdowns: Math.min(kOf(h), W.keep), revives: 0, escapes: 0, survived: 0 };
    for (const v of played) playerStats[v.id] = { ...(playerStats[v.id] || {}), brains: Math.min(this.paidK(v), W.keep) }; // (paidK: not the ones staff brought back in: ./bringin.js)
    const playerMoney = {};
    for (const h of all) if (!h.bot) playerMoney[h.id] = P.base + Math.min(kOf(h), P.kills) * P.kill + (side === 'h' && winnerIds.includes(h.id) ? P.win : 0) + (h.stats.nukes ? P.nuke : 0);
    for (const v of played) playerMoney[v.id] = (playerMoney[v.id] || 0) + P.base + Math.min(this.paidK(v), P.kills) * P.kill + (side === 'v' ? P.win : 0);
    this.presentsPay(all, playerMoney); // (winter: what they opened: ./season.js)
    for (const r of ranking) if (playerMoney[r.playerId]) r.detail = `${r.detail} · 💵 +$${playerMoney[r.playerId]}`;
    this.missionsEnd({ reason, lives: false, verityWins: side === 'v', kept: 0, safe: 0, n: all.length, winnerIds, ranking });
    this.endReason = reason; this.verityWon = side === 'v'; this.warWinner = side;
    this.emit('over', { reason, verityWins: side === 'v', floor: this.floor.n, war: { side, lives: this.warLives() } });
    this.finish({
      winnerIds, ranking, playerStats, playerMoney,
      summary: { title, subtitle: `${this.levelInfo.icon} Level ${this.levelInfo.num} · ${this.event.icon} ${this.event.name} · ${this.whoWas()} · ${at} of ${clock(this.huntMs)}`, highlights, floor: this.floor.n },
      showForMs: 12_000,
    });
  },
};

module.exports = { WarzoneMixin };
