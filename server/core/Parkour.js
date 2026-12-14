'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { pathToFileURL } = require('url');

// 🧗 Parkour practice (Run from Verity): an endless jumping course in a quick "subserver" inside this same server. One
// shared instance per room (its own course) for people waiting in its lobby or out of its round, and one public one for
// the home page. Nothing here touches the room itself: you keep your seat, its countdown, rejoin and helpers carry on.
//
// The server decides every paid jump. Your browser sends its inputs (60 frames a second, in batches: move, jump,
// sprint, where you look); the server replays them through the same moves (engine/parkour.js step) and pays only when
// that lands you on a platform further on than you've been this run ($1 a jump, +$1 every 10). Inputs can't run ahead
// of real time (a token bucket), so a forged message can only ever be inputs: no jumping on the spot or back and forth
// for money, no teleports. Punches are the server's too (it knocks you in its own replay; your browser catches up).
//
// Saved in BULLIS_PARKOUR_FILE (else data/parkour.json): everyone's best (the leaderboard), the staff limits (all off
// to start: money a day / a run, paid jumps a run / a day, the knock-off reward and how many a day pay), whether it's
// open, and today's counts. Real wallet money (core/Wallet.js), the same for guests as the main game; nothing here
// counts for the main game's missions or stats.

const FILE = process.env.BULLIS_PARKOUR_FILE || path.join(__dirname, '..', '..', 'data', 'parkour.json');
const ENGINE = path.join(__dirname, '..', '..', 'public', 'games', 'runfromverity', 'engine', 'parkour.js');
const GID = 'runfromverity';
const HAT = 'xmas-hat';
const LIMITS = { dayMoney: null, runMoney: null, runJumps: null, dayJumps: null, knockPay: 10, knockDay: null };
const TOKENS = 45; // (frames you can be ahead by: 0.75 s, for lag that comes in bursts)
const IDLE_MS = 90_000; // (no input this long mid-run: it ends, saved)
const PULL_MS = 3000; // (the warning before the room's round takes you)
const KNOCK_MS = 4000; // (a fall this soon after a punch, without landing anywhere else since, is a knock-off)
const RATE = 40; // (input messages a second)
const E_DT = 1 / 60;

class Parkour {
  /** io and manager may be null (in-process tests); file defaults to BULLIS_PARKOUR_FILE. */
  constructor({ io = null, manager = null, wallet = null, file = null } = {}) {
    this.io = io; this.manager = manager; this.wallet = wallet || (manager && manager.wallet) || null;
    this.file = file || FILE;
    this.E = null;
    this.instances = new Map(); // key ('public' or a room code) → { key, room, seed, epoch, course, runners }
    this.bySocket = new Map(); // socket id → runner
    this.cans = new Map(); // `${code}:${id}` → what their room's toolbar was last told (pk:can)
    this.data = this.load();
    this._saveTimer = null;
  }

  async init() {
    this.E = await import(pathToFileURL(ENGINE).href);
    if (this.io) {
      this.io.on('connection', (socket) => this.wire(socket));
      this.timer = setInterval(() => this.tick(Date.now()), 100);
      if (this.timer.unref) this.timer.unref();
    }
    return this;
  }

  // ------------------------------------------------------------ the file
  load() {
    let d = {};
    try { if (fs.existsSync(this.file)) d = JSON.parse(fs.readFileSync(this.file, 'utf8')) || {}; } catch (err) {
      console.warn(`  ⚠️  ${this.file} unreadable: parkour starts fresh (${err.message})`);
      try { fs.copyFileSync(this.file, `${this.file}.unreadable-${Date.now()}`); } catch { /* ignore */ }
      d = {};
    }
    // (cs, gen: cloud-linked accounts, core/CloudSync.js: what was last synced, and board resets)
    return { best: d.best || {}, limits: { ...LIMITS, ...(d.limits || {}) }, open: d.open !== false, days: d.days || {}, ...(d.cs ? { cs: d.cs } : {}), ...(d.gen ? { gen: d.gen } : {}) };
  }

  save() {
    clearTimeout(this._saveTimer);
    this._saveTimer = setTimeout(() => this.saveNow(), 800);
    if (this._saveTimer.unref) this._saveTimer.unref();
  }

  saveNow() {
    clearTimeout(this._saveTimer);
    const today = dayOf(Date.now());
    for (const [id, d] of Object.entries(this.data.days)) if (d.day !== today) delete this.data.days[id]; // (yesterday's counts: gone)
    try {
      fs.mkdirSync(path.dirname(this.file), { recursive: true });
      const tmp = `${this.file}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(this.data, null, 2));
      fs.renameSync(tmp, this.file);
    } catch (err) { console.warn(`  ⚠️  couldn't save parkour: ${err.message}`); }
  }

  // ------------------------------------------------------------ entering
  /** Why they can't practise from this room right now (null: they can). */
  notNow(room, id) {
    if (room.gameId !== GID) return 'Practice is part of Run from Verity.';
    if (room.status === 'lobby' && room.countdown) return 'The round is about to start.';
    if (room.status !== 'playing' || !room.game) return null;
    const g = room.game;
    if (!g.participantIds.includes(id)) return null; // (watching this round)
    if (typeof g.outOf === 'function') {
      const o = g.outOf(id); // (runfromverity/bringin.js: eaten, escaped, nuked, gone…)
      // (a zombie, or one of him now, plays on; Warzone's dead are back in 5 s)
      if (o.ok && o.kind !== 'zombie' && o.kind !== 'verity' && !(g.eventId === 'warzone' && o.h && o.h.status === 'dead' && !o.h.warOut)) return null;
    }
    return "You're still in the round.";
  }

  instanceFor(code, now = Date.now()) {
    const key = code || 'public';
    let inst = this.instances.get(key);
    if (!inst) {
      const seed = crypto.randomInt(1, 2 ** 31 - 1);
      inst = { key, room: code || null, seed, epoch: now, course: new this.E.Course(seed), runners: new Map(), keptAt: 0 };
      this.instances.set(key, inst);
    }
    return inst;
  }

  hatOn(id, staff) {
    const S = this.manager && this.manager.season;
    const w = this.wallet;
    return Boolean(S && S.active() === 'winter' && w && w.equipped(id, GID, 'hat') === HAT && w.owns(id, GID, HAT, staff));
  }

  /** They put the Christmas hat on or took it off (wallet:equip): everyone practising with them sees it now. */
  onEquip(id) {
    for (const inst of this.instances.values()) {
      const r = inst.runners.get(id);
      if (!r) continue;
      const hat = this.hatOn(id, r.staff);
      if (hat !== r.hat) { r.hat = hat; this.players(inst); }
    }
  }

  /** pk:join { room } → the instance, your run, who's there, the board. */
  enter(sock, { room = null } = {}, now = Date.now()) {
    const p = sock.data && sock.data.profile;
    if (!p) return { ok: false, error: 'Say hello first.' };
    if (!this.data.open) return { ok: false, error: 'Parkour practice is closed right now.', closed: true };
    const code = room ? String(room).toUpperCase() : null;
    if (code) {
      const rm = this.manager && this.manager.getRoom(code);
      if (!rm || sock.data.roomCode !== rm.code || !rm.getPlayer(p.id)) return { ok: false, error: 'Join the room first.' };
      const why = this.notNow(rm, p.id);
      if (why) return { ok: false, error: why };
    } else if (this.manager && this.manager.heldBy && this.manager.heldBy(sock)) return { ok: false, error: 'Not available right now.' };
    this.leave(sock, 'switch', now);
    // (the same person in another tab: that one goes, as a room does)
    for (const other of [...this.bySocket.values()]) {
      if (other.id !== p.id) continue;
      other.sock.emit('pk:kicked', { reason: 'otherTab', text: 'You opened parkour in another tab.' });
      this.drop(other, 'otherTab', now);
    }
    const inst = this.instanceFor(code, now);
    const r = {
      id: p.id, name: p.name, color: p.color, staff: Boolean(p.staff), hat: this.hatOn(p.id, Boolean(p.staff)), sock, inst,
      s: null, seq: -1, tok: TOKENS, tokAt: now, lastIn: now, run: null, runs: 0, ended: null, pull: null, punchAt: 0,
      hit: null, pushAt: 0, pushDue: false, rate: { at: now, n: 0 }, bits: 0,
    };
    inst.runners.set(p.id, r);
    this.bySocket.set(sock.id, r);
    this.startRun(r, now);
    this.players(inst);
    return { ok: true, ...this.hello(r, now) };
  }

  hello(r, now) {
    const inst = r.inst;
    return {
      key: inst.key, seed: inst.seed, epoch: inst.epoch, now, me: r.id, run: r.run.n, st: stateOut(r.s), fly: this.mayFly(r),
      players: this.list(inst), best: this.bestOf(r.id), board: this.board(r.id), limits: this.publicLimits(),
    };
  }

  startRun(r, now) {
    const h = [...String(r.id)].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);
    r.s = this.E.newState(((h % 300) / 100) - 1.5, -1);
    r.seq = -1; r.tok = TOKENS; r.tokAt = now; r.lastIn = now; r.hit = null; r.ended = null; r.pull = null; r.punchAt = 0;
    r.run = { n: ++r.runs, at: now, best: 0, money: 0, paid: 0, knocks: 0, capped: null, flew: false };
    r.noFly = false;
  }

  /** pk:again: a new run from the start (after a fall). */
  again(sock, now = Date.now()) {
    const r = this.bySocket.get(sock.id);
    if (!r) return { ok: false, error: 'You\'re not in parkour.' };
    if (!this.data.open) return { ok: false, error: 'Parkour practice is closed right now.' };
    if (r.inst.room) {
      const rm = this.manager && this.manager.getRoom(r.inst.room);
      const why = rm ? this.notNow(rm, r.id) : 'That room has closed.';
      if (why) return { ok: false, error: why };
    }
    if (r.run) this.endRun(r, 'restart', now, { quiet: true });
    this.startRun(r, now);
    this.players(r.inst);
    return { ok: true, run: r.run.n, st: stateOut(r.s), now };
  }

  // ------------------------------------------------------------ playing
  /** pk:in { r: run, s: first frame's number, tp: its platform time (s), f: [[mx, my, yaw, bits], …] } */
  input(sock, msg, now = Date.now()) {
    const r = this.bySocket.get(sock.id);
    if (!r || !r.run || !msg || msg.r !== r.run.n || !Array.isArray(msg.f) || msg.f.length > 90) return;
    if (now - r.rate.at > 1000) { r.rate.at = now; r.rate.n = 0; }
    if (++r.rate.n > RATE) return;
    const seq0 = Math.floor(Number(msg.s));
    if (!Number.isFinite(seq0) || seq0 < 0) return;
    const nowTp = (now - r.inst.epoch) / 1000;
    let tp0 = Number(msg.tp);
    if (!Number.isFinite(tp0)) tp0 = nowTp;
    tp0 = Math.min(nowTp + 0.5, Math.max(nowTp - 3, tp0)); // (a browser's clock can be off a little, not a lot)
    if (r.s.tp != null) tp0 = Math.max(tp0, r.s.tp + E_DT); // (and never back: no rewinding a moving platform)
    r.tok = Math.min(TOKENS, r.tok + (now - r.tokAt) * 0.06);
    r.tokAt = now;
    const E = this.E; const course = r.inst.course;
    for (let k = 0; k < msg.f.length; k++) {
      const seq = seq0 + k;
      if (seq <= r.seq) continue;
      r.seq = seq;
      if (r.tok < 1) continue; // (ahead of real time: dropped; the browser is put back where it really is)
      r.tok -= 1;
      const f = cleanFrame(msg.f[k]);
      if (f[3] & 4) {
        // staff flight: only for staff (asked of the server each time: not what the browser says, or said at the start)
        if (this.mayFly(r)) r.run.flew = true;
        else { f[3] &= 3; if (!r.noFly) { r.noFly = true; r.sock.emit('pk:nofly', {}); } }
      }
      r.bits = f[3];
      const ev = E.step(r.s, f, course, tp0 + k * E.PK.DT);
      if (ev >= 0) {
        // (back on something: no knock-off now. Not a bump back down on the very platform the punch sent you skidding off,
        // a moment later: that's still their knock-off)
        if (r.hit && (ev !== r.hit.on || now - r.hit.at > 1500)) r.hit = null;
        if (ev > r.run.best) this.landed(r, ev, now);
      }
      if (r.s.dead) { this.fell(r, now); return; }
    }
    r.lastIn = now;
    this.ack(r);
  }

  ack(r) { if (r.run) r.sock.emit('pk:ack', { r: r.run.n, s: r.seq, st: stateOut(r.s) }); }

  /** A platform further on than any this run: the jump's pay (and maybe a new best). */
  landed(r, i, now) {
    const was = r.run.best;
    r.run.best = i;
    // (a run that's used staff flight: no money, no best, no board, no daily counts, from then on)
    if (r.run.flew) { r.sock.emit('pk:pay', { n: i, amt: 0, run: r.run.money, cap: 'flight', rate: 0 }); return; }
    let res = { amt: 0, why: 'skip' };
    if (i <= was + 2) res = this.pay(r, 'jump', this.E.payFor(i), now); // (two at once can happen; more can't be a jump)
    r.sock.emit('pk:pay', { n: i, amt: res.amt, run: r.run.money, cap: res.why || null, rate: this.E.payFor(i + 1) });
    const b = this.data.best[r.id];
    if (!b || i > b.score) { this.data.best[r.id] = { name: r.name, score: i, at: now, ...(this.data.gen ? { gen: this.data.gen } : {}) }; this.save(); }
  }

  /** Today's counts for someone (the server's own date). */
  today(id, now) {
    const day = dayOf(now);
    let d = this.data.days[id];
    if (!d || d.day !== day) d = this.data.days[id] = { day, money: 0, jumps: 0, knocks: 0 };
    return d;
  }

  /** Pay (kind 'jump' or 'knock') inside the staff limits → { amt, why (the limit that stopped or cut it) }. */
  pay(r, kind, amt, now) {
    const L = this.data.limits; const day = this.today(r.id, now); const run = r.run;
    let a = Math.max(0, Math.round(amt)); let why = null;
    if (kind === 'jump') {
      if (L.runJumps != null && run && run.paid >= L.runJumps) { a = 0; why = 'runJumps'; }
      if (L.dayJumps != null && day.jumps >= L.dayJumps) { a = 0; why = 'dayJumps'; }
    } else if (L.knockDay != null && day.knocks >= L.knockDay) { a = 0; why = 'knockDay'; }
    if (a && L.runMoney != null && run && run.money + a > L.runMoney) { a = Math.max(0, L.runMoney - run.money); why = 'runMoney'; }
    if (a && L.dayMoney != null && day.money + a > L.dayMoney) { a = Math.max(0, L.dayMoney - day.money); why = 'dayMoney'; }
    if (a > 0) {
      if (this.wallet) this.wallet.add(r.id, a, r.name);
      day.money += a;
      if (run) run.money += a;
      r.pushDue = true;
      this.pushMoney(r, now);
    }
    if (kind === 'jump' && a > 0) { day.jumps += 1; if (run) run.paid += 1; }
    if (kind === 'knock' && a > 0) { day.knocks += 1; if (run) run.knocks += 1; }
    if (a > 0 || why) this.save();
    return { amt: a, why };
  }

  /** Their money on every tab, at most once a second (quiet: the game shows its own +$ pops). */
  pushMoney(r, now, force = false) {
    if (!r.pushDue || !this.wallet || (!force && now - r.pushAt < 1000)) return;
    r.pushDue = false; r.pushAt = now;
    this.wallet.push(r.id, { why: 'parkour', quiet: true });
  }

  /** pk:punch: a swing; the nearest person in front of you within reach is knocked. */
  punch(sock, now = Date.now()) {
    const r = this.bySocket.get(sock.id);
    const PK = this.E && this.E.PK;
    if (!r || !r.run || now - r.punchAt < PK.PUNCH_CD * 1000) return;
    r.punchAt = now;
    const [fx, fz] = this.E.forward(r.s.yaw);
    let best = null; let bd = Infinity;
    for (const o of r.inst.runners.values()) {
      if (o === r || !o.run || o.s.fly) continue; // (staff flying: not knocked)
      const dx = o.s.x - r.s.x; const dz = o.s.z - r.s.z; const dy = o.s.y - r.s.y;
      const d = Math.sqrt(dx * dx + dz * dz);
      if (d > PK.PUNCH_REACH || Math.abs(dy) > 1.9) continue;
      if (d > 0.35 && (dx * fx + dz * fz) / d < PK.PUNCH_COS) continue;
      if (d < bd) { bd = d; best = o; }
    }
    this.toAll(r.inst, 'pk:swing', { id: r.id });
    if (!best) return;
    this.E.knock(best.s, fx, fz);
    best.hit = { by: r.id, name: r.name, at: now, on: best.s.g >= 0 ? best.s.g : best.s.n, flew: Boolean(r.run.flew) }; // (flew: the puncher's run, as it was then)
    this.ack(best); // (their browser puts them where the punch sent them)
    this.toAll(r.inst, 'pk:hit', { id: best.id, by: r.id });
  }

  /** Down at the ground: the run's over (a knock-off pays whoever did it). */
  fell(r, now) {
    let by = null;
    if (r.hit && now - r.hit.at <= KNOCK_MS) {
      by = r.hit.name;
      const k = r.inst.runners.get(r.hit.by);
      // (no knock-off reward if either run used staff flight)
      const flew = r.run.flew || r.hit.flew || Boolean(k && k.run && k.run.flew);
      const res = flew ? { amt: 0, why: 'flight' } : this.pay(k || { id: r.hit.by, name: r.hit.name, run: null, sock: { emit() {} } }, 'knock', this.data.limits.knockPay || 0, now);
      if (k) k.sock.emit('pk:pay', { knock: r.name, amt: res.amt, run: k.run ? k.run.money : 0, cap: res.why || null });
      this.toAll(r.inst, 'pk:msg', { text: `${r.hit.name} knocked ${r.name} off!`, kind: 'knock' });
    }
    this.endRun(r, 'fell', now, { by });
  }

  /** The run's over (fell, restart, idle, round, closed, left…): saved, and they're told how it went. */
  endRun(r, reason, now, { by = null, quiet = false } = {}) {
    const run = r.run;
    if (!run) return null;
    r.run = null; r.hit = null; r.pull = null;
    const b = this.data.best[r.id];
    const summary = {
      reason, by, score: run.best, money: run.money, paid: run.paid, knocks: run.knocks, secs: Math.round((now - run.at) / 1000),
      best: b ? b.score : 0, newBest: Boolean(b && b.score === run.best && b.at >= run.at && run.best > 0), capped: run.capped, flew: Boolean(run.flew),
      board: this.board(r.id),
    };
    if (b && b.name !== r.name) { b.name = r.name; this.save(); }
    r.ended = summary;
    this.pushMoney(r, now, true);
    if (!quiet) r.sock.emit('pk:ended', summary);
    this.players(r.inst);
    return summary;
  }

  /** pk:end: they give up this run (e.g. their browser saw the fall first). */
  giveUp(sock, now = Date.now()) {
    const r = this.bySocket.get(sock.id);
    if (r && r.run) this.endRun(r, 'fell', now);
  }

  /** Staff flight is for staff: this socket's sign-in now (core/Auth isStaff via RoomManager), never the browser's say. */
  mayFly(r) { const p = r && r.sock && r.sock.data && r.sock.data.profile; return Boolean(p && p.staff); }

  /**
   * pk:fly { on }: staff asking to fly (E). → { ok } (non-staff: { ok: false }, and their flying frames are refused
   * anyway). Turning it on marks the run: it earns nothing more and counts for no record. Flying itself is in the
   * frames (bit 4), so it starts and stops on the right frame.
   */
  fly(sock, { on = false } = {}) {
    const r = this.bySocket.get(sock.id);
    if (!r || !r.run) return { ok: false, error: 'You\'re not in parkour.' };
    if (!this.mayFly(r)) return { ok: false, refused: true, error: 'Flight is for staff.' };
    if (on) r.run.flew = true;
    return { ok: true, on: Boolean(on), flew: r.run.flew };
  }

  /** pk:leave / disconnect: out of parkour (a run going is saved). */
  leave(sock, reason = 'left', now = Date.now()) {
    const r = this.bySocket.get(sock.id);
    if (r) this.drop(r, reason, now);
  }

  drop(r, reason, now) {
    if (r.run) this.endRun(r, reason, now, { quiet: true });
    this.pushMoney(r, now, true);
    this.bySocket.delete(r.sock.id);
    const inst = r.inst;
    if (inst.runners.get(r.id) === r) inst.runners.delete(r.id);
    if (!inst.runners.size) this.instances.delete(inst.key);
    else this.players(inst);
  }

  // ------------------------------------------------------------ everyone in an instance
  toAll(inst, ev, data) { for (const r of inst.runners.values()) r.sock.emit(ev, data); }
  list(inst) { return [...inst.runners.values()].map((o) => ({ id: o.id, name: o.name, color: o.color, hat: o.hat, on: Boolean(o.run) })); }
  players(inst) { this.toAll(inst, 'pk:players', { list: this.list(inst) }); }

  bestOf(id) { const b = this.data.best[id]; return b ? b.score : 0; }

  /** The server's top 10 (and where you are, if you're further down). */
  board(id = null, n = 10) {
    const all = Object.entries(this.data.best).map(([pid, b]) => ({ id: pid, name: b.name || 'Player', score: b.score, at: b.at || 0 }))
      .filter((b) => b.score > 0).sort((a, b) => b.score - a.score || a.at - b.at);
    const top = all.slice(0, n).map((b, i) => ({ rank: i + 1, name: b.name, score: b.score, me: b.id === id }));
    const mine = all.findIndex((b) => b.id === id);
    return { top, me: mine >= n ? { rank: mine + 1, name: all[mine].name, score: all[mine].score } : null };
  }

  publicLimits() { return { ...this.data.limits }; }

  // ------------------------------------------------------------ every 100 ms
  tick(now = Date.now()) {
    for (const inst of [...this.instances.values()]) {
      const rm = inst.room ? this.manager && this.manager.getRoom(inst.room) : null;
      for (const r of [...inst.runners.values()]) {
        if (inst.room) {
          // left the room (or another tab has it now): out of its parkour too
          if (!rm || r.sock.data.roomCode !== rm.code || !rm.getPlayer(r.id)) { r.sock.emit('pk:kicked', { reason: 'left', text: 'You left the room.' }); this.drop(r, 'left', now); continue; }
          // the room's round is coming (or they're back in it): a 3 s warning, then the run's saved and they go
          const want = rm.status === 'lobby' && rm.countdown ? Math.max(0, rm.countdown.endsAt - now)
            : rm.status === 'playing' && this.notNow(rm, r.id) ? PULL_MS : null;
          if (want == null) { if (r.pull) { r.pull = null; r.sock.emit('pk:pull', { ms: null }); } } else if (!r.run) {
            r.sock.emit('pk:kicked', { reason: 'round', text: 'The round is starting!' });
            this.drop(r, 'round', now);
            continue;
          } else if (!r.pull) {
            r.pull = { at: now + Math.min(PULL_MS, want) };
            r.sock.emit('pk:pull', { ms: r.pull.at - now });
          } else if (now >= r.pull.at) {
            this.endRun(r, 'round', now);
            this.drop(r, 'round', now);
            continue;
          }
        }
        if (r.run && now - r.lastIn > IDLE_MS) this.endRun(r, 'idle', now);
        if (r.pushDue) this.pushMoney(r, now);
      }
      if (!this.instances.has(inst.key)) continue;
      // where everyone is (10 a second)
      const list = [];
      for (const o of inst.runners.values()) {
        if (!o.run) continue;
        const s = o.s;
        list.push([o.id, r2(s.x), r2(s.y), r2(s.z), Math.round(s.yaw * 1000) / 1000, (s.g >= 0 ? 1 : 0) | (o.bits & 2) | (s.lad ? 4 : 0) | (s.fly ? 8 : 0)]);
      }
      if (list.length) this.toAll(inst, 'pk:tick', { t: now, r: list });
      // free the course behind everyone (kept: a little behind the slowest, the start, ahead of the fastest)
      if (now - inst.keptAt > 5000) {
        inst.keptAt = now;
        inst.course.keep([[0, 40], ...[...inst.runners.values()].filter((o) => o.run).map((o) => [o.s.n - 20, o.s.n + 60])]);
      }
    }
    if (!this._canAt || now - this._canAt >= 500) { this._canAt = now; this.canTick(); }
  }

  /** Mid-round, each person's room toolbar is told when Practice becomes possible for them (eaten, out…) or not. */
  canTick() {
    if (!this.manager) return;
    const seen = new Set();
    for (const rm of this.manager.rooms.values()) {
      if (rm.gameId !== GID || rm.status !== 'playing' || !rm.game) continue;
      for (const p of rm.players) {
        if (p.isBot || !p.connected) continue;
        const key = `${rm.code}:${p.id}`;
        seen.add(key);
        const ok = this.data.open && !this.notNow(rm, p.id);
        if (this.cans.get(key) !== ok) { this.cans.set(key, ok); rm.sendTo(p.id, 'pk:can', { code: rm.code, ok }); }
      }
    }
    for (const k of this.cans.keys()) if (!seen.has(k)) this.cans.delete(k);
  }

  // ------------------------------------------------------------ staff (Settings → 🧗 Parkour practice)
  /** op: 'get' | 'set' { limits } | 'open' { on } | 'resetBoard'. → { log, info } */
  staff(op, params = {}) {
    const info = () => ({
      open: this.data.open, limits: { ...this.data.limits },
      live: [...this.instances.values()].reduce((n, i) => n + [...i.runners.values()].filter((r) => r.run).length, 0),
      instances: this.instances.size, board: this.board().top,
    });
    if (op === 'get') return { log: null, info: info() };
    if (op === 'set') {
      const L = params.limits || {};
      const next = { ...this.data.limits };
      for (const k of Object.keys(LIMITS)) {
        if (!(k in L)) continue;
        const v = L[k];
        if (v === null || v === '' || v === undefined) { next[k] = k === 'knockPay' ? 0 : null; continue; }
        const n = Math.floor(Number(v));
        if (!Number.isFinite(n) || n < 0 || n > 1_000_000) throw new Error(`${k} has to be a whole number (or blank for no limit).`);
        next[k] = n;
      }
      const was = this.data.limits;
      this.data.limits = next;
      this.saveNow();
      const changed = Object.keys(LIMITS).filter((k) => was[k] !== next[k]).map((k) => `${k} ${was[k] == null ? 'off' : was[k]} → ${next[k] == null ? 'off' : next[k]}`);
      return { log: changed.length ? `Parkour limits: ${changed.join(', ')}` : null, info: info() };
    }
    if (op === 'open') {
      const on = Boolean(params.on);
      if (on === this.data.open) return { log: null, info: info() };
      this.data.open = on;
      this.saveNow();
      if (!on) {
        const now = Date.now();
        for (const r of [...this.bySocket.values()]) {
          r.sock.emit('pk:kicked', { reason: 'closed', text: 'Parkour practice was closed by staff. Your run was saved.' });
          this.drop(r, 'closed', now);
        }
      }
      return { log: `Parkour practice ${on ? 'opened' : 'closed'}`, info: info() };
    }
    if (op === 'resetBoard') {
      const n = Object.keys(this.data.best).length;
      const backup = `${this.file.replace(/\.json$/i, '')}.backup-${new Date().toISOString().replace(/\.\d+Z$/, 'Z').replace(/:/g, '-')}-board.json`;
      try { fs.writeFileSync(backup, JSON.stringify({ best: this.data.best }, null, 2)); } catch (err) { throw new Error(`Couldn't make a backup first (${err.message}): nothing was reset.`); }
      this.data.best = {};
      if (this.linked) this.data.gen = (this.data.gen || 0) + 1;
      this.saveNow();
      return { log: `Reset the parkour leaderboard (${n} best${n === 1 ? '' : 's'}; backup: ${path.basename(backup)})`, info: info() };
    }
    throw new Error('Unknown parkour setting.');
  }

  /** An account was made from this browser: its best and today's counts go with it (RoomManager._createAccount). */
  moveTo(from, to) {
    if (!from || from === to) return;
    if (this.data.best[from] && !this.data.best[to]) this.data.best[to] = this.data.best[from];
    delete this.data.best[from];
    if (this.data.days[from] && !this.data.days[to]) this.data.days[to] = this.data.days[from];
    delete this.data.days[from];
    this.save();
  }

  // ------------------------------------------------------------ sockets
  wire(socket) {
    const ack = (cb, v) => typeof cb === 'function' && cb(v);
    const safe = (fn) => (...a) => { try { fn(...a); } catch (err) { console.error('[parkour]', err); } };
    socket.on('pk:join', safe((d, cb) => ack(cb, this.enter(socket, d && typeof d === 'object' ? d : {}, Date.now()))));
    socket.on('pk:in', safe((d) => this.input(socket, d, Date.now())));
    socket.on('pk:punch', safe(() => this.punch(socket, Date.now())));
    socket.on('pk:again', safe((_d, cb) => ack(cb, this.again(socket, Date.now()))));
    socket.on('pk:end', safe(() => this.giveUp(socket, Date.now())));
    socket.on('pk:fly', safe((d, cb) => ack(cb, this.fly(socket, d && typeof d === 'object' ? d : {}))));
    socket.on('pk:leave', safe(() => this.leave(socket, 'left', Date.now())));
    // (a room's toolbar asking: can I practise now?)
    socket.on('pk:check', safe((d, cb) => {
      const p = socket.data.profile;
      const rm = p && d && this.manager && this.manager.getRoom(String(d.room || ''));
      ack(cb, { ok: Boolean(rm && this.data.open && socket.data.roomCode === rm.code && !this.notNow(rm, p.id)), open: this.data.open });
    }));
    socket.on('disconnect', safe(() => this.leave(socket, 'disconnect', Date.now())));
  }
}

function cleanFrame(f) {
  const a = Array.isArray(f) ? f : [];
  const num = (v, lo, hi) => { const n = Number(v); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : 0; };
  return [num(a[0], -1, 1), num(a[1], -1, 1), num(a[2], -1e6, 1e6), (Number(a[3]) | 0) & 15, num(a[4], -1.5, 1.5)];
}
function stateOut(s) { return { tp: s.tp, x: s.x, y: s.y, z: s.z, vx: s.vx, vy: s.vy, vz: s.vz, g: s.g, n: s.n, t: s.t, kn: s.kn, lad: s.lad, yaw: s.yaw, cr: s.cr, fly: s.fly || 0 }; }
function r2(v) { return Math.round(v * 100) / 100; }
function dayOf(now) { const d = new Date(now); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }

Parkour.LIMITS = LIMITS;
Parkour.dayOf = dayOf;
module.exports = Parkour;
