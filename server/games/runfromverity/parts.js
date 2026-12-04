'use strict';

/**
 * Run from Verity — floor 2, on the server (mixed into the game: `this` is the game). The elevator broke down on its
 * way up from floor 1 and stuck at the warehouse (engine/floors.js FLOORS.parts; the warehouse: maze.js LAYOUTS).
 *
 *   Its doors are jammed: whoever's in the car holds E on them to pry them open (the more of them, the faster:
 *   FL.PRY, pryRate), and if they're still shut a while into the hunt they give way by themselves.
 *   The parts it needs (engine/parts.js: as many as the room has breakers, all different) are out in the warehouse,
 *   tucked against walls and racks in the dark (items of kind 'part'). Pick one up (one at a time: it slows you down,
 *   and everyone sees it on you), carry it back and fit it in the panel at the back of the car (hold E: PART.fit).
 *   Eaten while carrying one, or gone, it's dropped where you were; the drop key puts it down.
 *   With every part in (and the doors open) the elevator works (exitOpen): someone in it presses its button, and it
 *   goes up as soon as everyone still alive is in (index.js liftCheck: floor 1's rules).
 * Everything here is loud: he hears the doors, a part being picked up, and a part going in (leads for the bots).
 */

const round2 = (n) => Math.round(n * 100) / 100;

const PartsMixin = {
  /** A new floor (setupFloor): the parts it needs (floor 2), or none. */
  repairSetup() {
    const fl = this.floor;
    this.repair = fl && fl.lift === 'stuck' ? { need: this.PT.pickParts(this.breakersSet), fitted: [] } : null;
  },

  /** Where the panel the parts go in is: the middle of the car's back wall (a little in from it). */
  panelAt() {
    const L = this.map.lift; const [dx, dz] = this.M.DIRS[L.side];
    return { x: L.cx - dx * 0.95, z: L.cz - dz * 0.95 };
  },

  /** The parts still to go in. */
  repairLeft() {
    const P = this.repair;
    return P ? P.need.filter((id) => !P.fitted.includes(id)) : [];
  },

  /**
   * The floor's parts, out in the warehouse (after placeItems): far from the car, spread out, mostly in the dark, in
   * dead ends and up against racks and crates, each tucked against one of its cell's walls.
   */
  placeParts() {
    const P = this.repair;
    if (!P || !P.need.length) return;
    const M = this.M; const map = this.map; const { cols } = map; const far = this.PT.PART.far;
    const taken = new Set([...this.items.values()].map((it) => M.cellOf(it.z) * cols + M.cellOf(it.x)));
    for (const v of this.vs || []) taken.add(M.cellOf(v.z) * cols + M.cellOf(v.x));
    const cands = [];
    for (let r = 0; r < map.rows; r++) {
      for (let c = 0; c < cols; c++) {
        const i = r * cols + c;
        const d = map.distFromStart[i];
        if (!(d >= far) || taken.has(i) || this.carCell(c, r)) continue;
        const walls = [0, 1, 2, 3].filter((k) => M.wallAt(map, c, r, k));
        if (!walls.length) continue;
        const kinds = walls.map((k) => M.edgeKind(map, c, r, k));
        // (where it's worth hiding something: the dark, a dead end, against a rack or a stack of crates)
        const hid = (map.light[i] < 0.2 ? 1.5 : 0) + (walls.length >= 3 ? 2 : 0) + (kinds.some((k) => k === M.KIND.shelf || k === M.KIND.crate) ? 1 : 0);
        cands.push({ c, r, i, d, walls, hid });
      }
    }
    const picked = [];
    for (const part of P.need) {
      let best = null; let bs = -Infinity;
      for (const k of cands) {
        if (picked.includes(k)) continue;
        // (spread out: from each other and from the car, as far as they can be, give or take)
        let gap = k.d * 0.8;
        for (const p of picked) gap = Math.min(gap, Math.abs(p.c - k.c) + Math.abs(p.r - k.r));
        const s = Math.min(gap, 9) + k.hid + Math.random() * 2.5;
        if (s > bs) { bs = s; best = k; }
      }
      if (!best) break;
      picked.push(best);
      // tucked against one of its walls (in the middle of that side, give or take)
      const side = best.walls[Math.floor(Math.random() * best.walls.length)];
      const [dx, dz] = M.DIRS[side];
      const along = (Math.random() - 0.5) * 1.1;
      let x = M.center(best.c) + dx * 0.72 + (dx === 0 ? along : 0); let z = M.center(best.r) + dz * 0.72 + (dz === 0 ? along : 0);
      const objs = this.objNear(M.center(best.c), M.center(best.r), 2.2).map((o) => o.rc); // (never under an object: ./objects.js)
      if (M.blocked(map, x, z, 0.3, objs)) { const sp = M.spotIn(map, best.c, best.r, Math.random, 0.6, objs); x = sp.x; z = sp.z; }
      if (this.objNear(x, z, 0.3).length) this.objBlast(x, z, 0.3, 'cleared'); // (still under one: that one goes)
      const id = `q${picked.length}`;
      this.items.set(id, { id, kind: 'part', part, x: round2(x), y: 0, z: round2(z), rot: round2(Math.random() * Math.PI * 2), amount: 1 });
    }
  },

  // ------------------------------------------------------------- the doors
  /** E on the jammed doors, from inside the car: pushing at them. Returns why not (or null). */
  startPry(h, now) {
    const L = this.lift;
    const why = !L || !L.jammed ? 'open' : h.status !== 'alive' ? 'dead' : !this.M.inCar(this.map, h.p[0], h.p[2], 0) ? 'out' : now < h.dazedUntil ? 'dazed' : null;
    if (why) { if (!h.bot) this.emit('pry', { why, mine: true, p: L ? round2(L.pry) : 1 }, h.id); return why; }
    if (h.prying) return null;
    this.stopHold(h, false); this.stopRevive(h);
    h.holdFrom = [h.p[0], h.p[2]];
    h.prying = true;
    L.prySent = 0;
    return null;
  },

  /** Letting go of the doors (or made to). */
  stopPry(h, tell = true) {
    if (!h.prying) return;
    h.prying = false;
    if (this.lift) this.lift.prySent = 0;
    if (tell && !h.bot && h.connected) this.emit('holdStop', { id: 'pry' }, h.id);
  },

  /**
   * Every tick while they're jammed: whoever's pushing at them (still alive, still in the car), and how far they've
   * got (shared: more of them, faster). Long enough and they're open; and a while into the hunt they give way by
   * themselves.
   */
  updatePry(now, dt) {
    const L = this.lift; const M = this.M; const map = this.map;
    if (!L || !L.jammed) return;
    const on = [];
    for (const h of this.hiders.values()) {
      if (!h.prying) continue;
      if (h.status !== 'alive' || now < h.dazedUntil || !M.inCar(map, h.p[0], h.p[2], 0)) { this.stopPry(h); continue; }
      on.push(h);
    }
    const tools = on.reduce((a, h) => a + this.workMul(h), 0) / Math.max(1, on.length); // (the Toolkit: faster: ./gear.js)
    if (on.length) L.pry = Math.min(1, L.pry + (dt * 1000 * this.FL.pryRate(on.length) * tools) / this.FL.PRY.ms);
    if (L.pry >= 1) { this.pried(now, on); return; }
    if (this.phase === 'hunt' && now >= this.huntAt + this.FL.PRY.give) { this.pried(now, []); return; }
    const key = on.map((h) => h.id).join();
    if (key !== L.pryKey || (on.length && now - (L.prySent || 0) > 250)) {
      L.pryKey = key; L.prySent = now;
      this.emit('pry', { p: round2(L.pry), by: on.map((h) => h.id), working: on.length > 0 });
      // (metal grinding on metal: he hears it from a long way off)
      if (on.length && this.phase === 'hunt' && now - (L.noiseAt || 0) > 1500) { L.noiseAt = now; this.noise(map.lift.x, map.lift.z, 30, { kind: 'noise', x: map.lift.x, z: map.lift.z, r: 2, about: on[0].id, at: now }); }
    }
  },

  /** They're open (pried, by: whoever did it; or by themselves). Then, with no parts to fit, it works already. */
  pried(now, by = []) {
    const L = this.lift; const map = this.map;
    L.jammed = false; L.pry = 1;
    for (const h of this.hiders.values()) h.prying = false;
    this.M.openLift(map);
    for (const h of by) h.stats.pried = (h.stats.pried || 0) + 1;
    const names = by.map((h) => this.nameOf(h.id));
    this.emit('lift', { pried: true, by: by.map((h) => h.id), self: !by.length });
    this.emit('pry', { p: 1, by: [], working: false, done: true });
    this.announce(by.length ? `🛗 ${names.join(' and ')} pried the elevator's doors open.${this.repairLeft().length ? ` It needs ${this.repairLeft().length} part${this.repairLeft().length === 1 ? '' : 's'} from out there before it'll go.` : ''}` : '🛗 With a shriek of metal, the elevator\'s jammed doors gave way.');
    this.addFeed('🛗', by.length ? `${names.join(' and ')} pried the doors open` : 'The elevator doors gave way');
    this.alert('lift', map.lift.x, map.lift.z, 1, "The elevator's doors screeched open");
    this.repathBots();
    for (const hb of this.hiderBots.values()) hb.path = null;
    this.liftReady(now);
    this.dirty = true;
    this.sync();
  },

  // ------------------------------------------------------------- the parts
  /** Picking one up (pickup): one at a time. Returns false if they can't. */
  takePart(h, it) {
    if (h.part) { if (!h.bot) this.emit('nope', { text: `You're already carrying ${this.PT.theName(h.part)}. Fit it in the elevator, or put it down ({h:drop}).` }, h.id); return false; }
    h.part = it.part;
    h.stats.carried = (h.stats.carried || 0) + 1;
    if (!(h.msParts ||= new Set()).has(it.part)) { h.msParts.add(it.part); h.stats.found = (h.stats.found || 0) + 1; } // (missions: each part once, not put down and picked up again)
    this.addFeed('🔧', `${this.nameOf(h.id)} found ${this.PT.theName(it.part)}`);
    // (it clanks: he hears that if he's anywhere close)
    if (this.phase === 'hunt') this.alert('part', h.p[0], h.p[2], 2, `Something heavy picked up (${this.nameOf(h.id)})`, h.id);
    for (const hb of this.hiderBots.values()) { if (hb.wantPart === it.id) hb.wantPart = null; }
    return true;
  },

  /** What they're carrying goes down where they are (or just in front of them: drop). */
  dropPart(h, ahead = false) {
    const part = h.part;
    if (!part) return null;
    h.part = null;
    this.stopFit(h, false);
    let x = h.p[0]; let z = h.p[2];
    if (ahead) { const yaw = h.r[0]; const nx = x - Math.sin(yaw) * 0.7; const nz = z - Math.cos(yaw) * 0.7; if (!this.M.blocked(this.map, nx, nz, 0.25, this.solid())) { x = nx; z = nz; } }
    const it = this.dropItem('part', x, z, 1, { part });
    for (const hb of this.hiderBots.values()) hb.known.add(it.id); // (everyone heard it go down)
    if (!h.bot && this.player(h.id)) this.emit('mine', this.mine(h), h.id);
    this.dirty = true;
    return it;
  },

  /** E at the panel at the back of the car, carrying a part: fitting it (held: PART.fit). Returns why not (or null). */
  startFit(h, now) {
    const P = this.repair; const M = this.M;
    const pa = P && this.map.lift && this.panelAt();
    const why = !P ? 'none' : h.status !== 'alive' ? 'dead' : !h.part ? 'empty' : !M.inCar(this.map, h.p[0], h.p[2], 0) ? 'out'
      : Math.hypot(h.p[0] - pa.x, h.p[2] - pa.z) > this.PT.PART.reach ? 'far' : now < h.dazedUntil ? 'dazed' : null;
    if (why) { if (!h.bot) this.emit('fit', { why, mine: true, left: this.repairLeft() }, h.id); return why; }
    if (h.fitting) return null;
    this.stopHold(h, false); this.stopRevive(h);
    h.holdFrom = [h.p[0], h.p[2]];
    h.fitting = { at: now, part: h.part, sentAt: now };
    this.emit('fit', { by: h.id, part: h.part, p: 0, working: true });
    if (this.phase === 'hunt') this.noise(h.p[0], h.p[2], 24, { kind: 'noise', x: h.p[0], z: h.p[2], r: 2, about: h.id, at: now });
    return null;
  },

  /** Letting go of the panel (or made to). */
  stopFit(h, tell = true) {
    if (!h.fitting) return;
    const F = h.fitting;
    h.fitting = null;
    this.emit('fit', { by: h.id, part: F.part, p: 0, working: false });
    if (tell && !h.bot && h.connected) this.emit('holdStop', { id: 'fit' }, h.id);
  },

  /** Every tick: whoever's fitting a part, still at it (still in the car, still holding it)? Long enough and it's in. */
  updateFit(now) {
    const M = this.M;
    for (const h of this.hiders.values()) {
      const F = h.fitting;
      if (!F) continue;
      if (h.status !== 'alive' || h.part !== F.part || now < h.dazedUntil || !M.inCar(this.map, h.p[0], h.p[2], 0)) { this.stopFit(h); continue; }
      const ms = this.PT.PART.fit / this.workMul(h); // (the Toolkit: faster: ./gear.js)
      if (now - F.at >= ms) this.fitPart(h, now);
      else if (now - F.sentAt > 250) { F.sentAt = now; this.emit('fit', { by: h.id, part: F.part, p: round2((now - F.at) / ms), working: true }); }
    }
  },

  /** It's in. All of them in, and the elevator works. */
  fitPart(h, now) {
    const P = this.repair; const part = h.part;
    h.fitting = null;
    h.part = null;
    if (!P.fitted.includes(part)) P.fitted.push(part);
    h.stats.parts = (h.stats.parts || 0) + 1;
    const left = this.repairLeft();
    this.emit('part', { fitted: part, by: h.id, count: P.fitted.length, need: P.need.length, left });
    this.emit('fit', { by: h.id, part, p: 1, working: false, done: true });
    if (!h.bot) this.emit('mine', this.mine(h), h.id);
    this.announce(`🔧 ${this.nameOf(h.id)} fitted ${this.PT.theName(part)} (${P.fitted.length}/${P.need.length}).${left.length ? ` Still needed: ${left.map((id) => this.PT.PARTS[id].name.toLowerCase()).join(', ')}.` : ''}`);
    this.addFeed('🔧', `${this.nameOf(h.id)} fitted ${this.PT.theName(part)} (${P.fitted.length}/${P.need.length})`);
    this.alert('part', this.map.lift.x, this.map.lift.z, 1, `A part went into the elevator (${P.fitted.length}/${P.need.length})`, h.id);
    this.liftReady(now);
    this.dirty = true;
  },

  /** Every part in and the doors open: the elevator works (its button does something now). */
  liftReady(now) {
    if (!this.repair || this.exitOpen || (this.lift && this.lift.jammed) || this.repairLeft().length) return false;
    this.exitOpen = true;
    const lf = this.map.lift;
    this.emit('exit', { open: true, at: now, lift: true, fixed: true });
    this.alert('exit', lf.x, lf.z, 0, 'The elevator works again');
    this.announce(`🛗 The elevator works again. Get in, all of you, and press its button: it goes up to floor ${this.FL.floorOf(this.plan[this.floorI + 1]).n} when everyone still alive is inside.`);
    this.addFeed('🛗', 'The elevator works again');
    this.repathBots();
    for (const hb of this.hiderBots.values()) hb.path = null;
    this.sync();
    return true;
  },

  /** Staff: fix it now (the doors pried, every part in). */
  fixLift(now) {
    if (!this.repair || this.exitOpen) return false;
    if (this.lift && this.lift.jammed) this.pried(now, []);
    for (const id of this.repair.need) if (!this.repair.fitted.includes(id)) this.repair.fitted.push(id);
    // (anyone still carrying one, and the ones lying about: not needed now)
    for (const h of this.hiders.values()) { h.part = null; h.fitting = null; if (!h.bot && this.player(h.id)) this.emit('mine', this.mine(h), h.id); }
    for (const it of [...this.items.values()]) if (it.kind === 'part') { this.items.delete(it.id); this.emit('itemGone', { id: it.id, by: null, kind: 'part', part: it.part }); }
    this.emit('part', { fitted: null, count: this.repair.fitted.length, need: this.repair.need.length, left: [] });
    return this.liftReady(now);
  },

  // ------------------------------------------------------------- the button
  /** E on the button in the car: it goes as soon as everyone still alive is in. Returns why not (or null). */
  pressButton(h, now) {
    const L = this.lift; const M = this.M;
    const why = !L || !this.floor.button ? 'none' : h.status !== 'alive' ? 'dead' : !M.inCar(this.map, h.p[0], h.p[2], 0) ? 'out'
      : L.jammed ? 'jammed' : !this.exitOpen ? 'broken' : this.ride ? 'going' : null;
    if (why) { if (!h.bot) this.emit('liftButton', { why, mine: true, left: this.repairLeft() }, h.id); return why; }
    if (L.called) return null;
    L.called = { by: h.id, at: now };
    this.emit('lift', { called: true, by: h.id });
    this.addFeed('🛗', `${this.nameOf(h.id)} pressed the elevator's button`);
    this.announce(`🛗 ${this.nameOf(h.id)} pressed the button: the elevator goes as soon as every one of you still alive is in.`);
    this.dirty = true;
    return null;
  },

  /** Floor 2's goings-on, every tick (the doors, the fitting). */
  updateParts(now, dt) {
    if (this.lift && this.lift.jammed) this.updatePry(now, dt);
    if (this.repair) this.updateFit(now);
  },
};

module.exports = { PartsMixin };
