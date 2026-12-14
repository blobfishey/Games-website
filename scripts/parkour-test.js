#!/usr/bin/env node
'use strict';

/**
 * 🧗 Parkour practice (Run from Verity) test.
 *
 * In-process (no server, no staff, no sockets: ONLY=MT,LG,AC,LM,PU,FA,LB,PL,LV,RC or all of them by default):
 *   LG  lag: inputs arriving 200–400 ms late and jittering still play and pay exactly; a pause on a moving platform.
 *   MT  money tiers: $1 a jump for 1–9, $2 for 10–19, $3 for 20–29…, paid only by the server's own replay.
 *   AC  anti-cheat: jumping on the spot, back and forth onto a platform you've had, inputs ahead of real time, a run
 *       number that isn't yours, forged positions in the message, skipping ahead: none of them pay.
 *   LM  every staff limit (paid jumps a run / a day, money a run / a day, the knock-off reward and its daily cap),
 *       closing parkour (everyone out, runs saved, no one in) and opening it again.
 *   PU  punching: in reach and in front knocks; behind or too far doesn't; a knock-off pays the puncher $10 and tells
 *       everyone "Sam knocked Alex off!".
 *   FA  falling: the ground ends the run (score, money, best) and Play again starts from the start.
 *   FL  staff flight: refused for non-staff (pk:fly and forged flying frames), staff fly fast far down the course and
 *       back (the course made as they go), hover, no death at the floor, no pay / best / board / daily counts after
 *       flying, flight off over nothing falls, punches don't knock a flyer, no knock-off rewards from a flown run.
 *   LB  the leaderboard: kept in the file (a new server reads it back), in order, the staff reset (with a backup),
 *       and an account made from this browser takes its best along.
 *   PL  pulled into a round: the room's countdown (a 3 s warning, the run saved, out), a cancelled countdown, back
 *       in a round you're still in; out of the round (eaten) you can practise.
 *   LV  leaving and rejoining: leaving the room, disconnecting, a second tab, joining again.
 *   RC  the course: every jump can be made, with the real moves (a careful bot, from a standstill, every moving
 *       platform at several moments), thousands of platforms on several courses; and a bot runs hundreds without
 *       stopping. Also: it starts easy (wide and close) and gets harder.
 *
 * Against a running TEST server (S): URL=http://localhost:3145 STAFF_KEY=<that server's key> ONLY=S
 *   S   real sockets: the public instance (a bot jumps, real money arrives), a room's instance and its round pulling
 *       you in, staff limits / closing / reset from the staff socket, two players seeing each other.
 *   SI  every sign-in kind (guest, account, reconnect, second tab, staff key, staff + account): pk:join's `me` is the
 *       id the server runs you under, and never among the others the browser draws; staff flight over real sockets
 *       (others see it, a guest's flying frames are refused). Makes throwaway accounts: a test server only.
 * STAFF_KEY must be given for S and SI (this never reads a key file).
 */

const path = require('path');
const fs = require('fs');
const os = require('os');
const crypto = require('crypto');
const { pathToFileURL } = require('url');

const Parkour = require('../server/core/Parkour');

const ONLY = (process.env.ONLY || 'MT,LG,AC,LM,PU,FA,FL,LB,PL,LV,RC').split(',');
const URL = process.env.URL || 'http://localhost:3145';
const STAFF_KEY = process.env.STAFF_KEY || '';
let fails = 0;
const check = (cond, msg) => { console.log(cond ? '✅' : '❌', msg); if (!cond) fails++; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let E = null;

// ------------------------------------------------------------ in-process harness
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pk-test-'));
let nfile = 0;
function world({ file = null, limits = null } = {}) {
  const wallet = {
    bal: {}, pushes: 0,
    add(id, a) { this.bal[id] = (this.bal[id] || 0) + a; },
    push() { this.pushes++; },
    equipped() { return null; }, owns() { return false; },
  };
  const manager = { rooms: new Map(), getRoom(c) { return this.rooms.get(String(c).toUpperCase()) || null; }, heldBy() { return null; }, season: { active: () => null } };
  const pk = new Parkour({ manager, wallet, file: file || path.join(tmp, `pk${++nfile}.json`) });
  pk.E = E;
  if (limits) Object.assign(pk.data.limits, limits);
  return { pk, wallet, manager };
}
let nsock = 0;
function sock(id, name, roomCode = null) {
  return { id: `sock${++nsock}`, data: { profile: { id, name, color: '#5dd' }, roomCode }, ev: [], emit(e, d) { this.ev.push([e, d]); }, got(e) { return this.ev.filter((x) => x[0] === e).map((x) => x[1]); } };
}
function room(manager, code, ids) {
  const rm = {
    code, gameId: 'runfromverity', status: 'lobby', countdown: null, game: null,
    players: ids.map((id) => ({ id, connected: true, isBot: false })),
    getPlayer(id) { return this.players.find((p) => p.id === id) || null; },
    sent: [], sendTo(id, ev, d) { this.sent.push([id, ev, d]); },
  };
  manager.rooms.set(code, rm);
  return rm;
}

/** A runner (virtual clock T.now): the bot plays from its own copy (as a browser would), sending 6 frames each 100 ms. */
function runner(pk, s) {
  const r = pk.bySocket.get(s.id);
  const T = { r, s, local: E.copyState(r.s), seq: 0, now: r.inst.epoch, run: r.run.n, ti: 1 };
  T.batch = (frames) => {
    const tp = (T.now - r.inst.epoch) / 1000;
    pk.input(s, { r: T.run, s: T.seq, tp, f: frames }, T.now + frames.length * 1000 / 60);
    T.seq += frames.length; T.now += frames.length * 1000 / 60;
    if (process.env.PK_DEBUG && r.run && Math.hypot(r.s.x - T.local.x, r.s.y - T.local.y, r.s.z - T.local.z) > 1e-6) console.log('  (diverged)', T.seq, r.s, T.local);
  };
  /** The bot to platform `to` (or until it falls): true if it got there. */
  T.play = (to, maxSecs = 60) => {
    const course = r.inst.course;
    for (let b = 0; b < maxSecs * 10; b++) {
      const tp0 = (T.now - r.inst.epoch) / 1000;
      const fr = [];
      for (let k = 0; k < 6; k++) {
        const f = E.botFrame(T.local, course, tp0 + k * E.PK.DT, T.ti);
        fr.push(f);
        const ev = E.step(T.local, f, course, tp0 + k * E.PK.DT);
        if (ev === T.ti) T.ti++;
      }
      T.batch(fr);
      if (!pk.bySocket.get(s.id).run || T.ti > to) return T.ti > to;
    }
    return false;
  };
  T.idle = (n, f = [0, 0, Math.PI, 0]) => {
    for (let i = 0; i < n; i++) {
      const tp0 = (T.now - r.inst.epoch) / 1000;
      for (let k = 0; k < 6; k++) E.step(T.local, f, r.inst.course, tp0 + k * E.PK.DT);
      T.batch(Array.from({ length: 6 }, () => f.slice()));
    }
  };
  T.fresh = () => { const rr = pk.bySocket.get(s.id); T.r = rr; T.local = E.copyState(rr.s); T.seq = 0; T.run = rr.run.n; T.ti = 1; };
  return T;
}
const sumPay = (a, b) => { let t = 0; for (let n = a; n <= b; n++) t += E.payFor(n); return t; };

async function inProcess() {
  // ---- MT
  if (ONLY.includes('MT')) {
    console.log('\n— MT money tiers');
    check([1, 9, 10, 19, 20, 29, 30, 99, 100].map(E.payFor).join() === '1,1,2,2,3,3,4,10,11', 'payFor: $1 (1–9), $2 (10–19), $3 (20–29)… no top');
    const { pk, wallet } = world();
    const a = sock('ann', 'Ann');
    const j = pk.enter(a, {}, 1_000_000);
    check(j.ok && j.seed > 0 && j.st, 'join the public instance');
    const T = runner(pk, a);
    const ok = T.play(25);
    check(ok, 'the bot (through real inputs) gets to platform 25');
    const best = pk.bySocket.get(a.id).run.best;
    check(wallet.bal.ann === sumPay(1, best), `paid exactly the tiers for 1..${best}: $${wallet.bal.ann} (want $${sumPay(1, best)})`);
    check(a.got('pk:pay').every((p) => p.amt === E.payFor(p.n)), 'every pk:pay is that platform\'s tier');
    check(pk.data.best.ann && pk.data.best.ann.score === best, 'best saved');
  }
  // ---- LG
  if (ONLY.includes('LG')) {
    console.log('\n— LG lag (inputs arriving 200–400 ms late, in bursts)');
    const { pk, wallet } = world();
    const a = sock('ann', 'Ann'); pk.enter(a, {}, 1_000_000);
    const T = runner(pk, a); const r = pk.bySocket.get(a.id);
    let lag = 300; const queue = []; let diverged = 0;
    T.batch = (frames) => { // (sent now, arrives lag ms later; delivered in order)
      queue.push({ msg: { r: T.run, s: T.seq, tp: (T.now - r.inst.epoch) / 1000, f: frames }, at: T.now + lag });
      T.seq += frames.length; T.now += frames.length * 1000 / 60;
      lag = Math.max(lag - 30, 200 + Math.round(Math.random() * 200)); // (200–400 ms, jittering)
      while (queue.length && queue[0].at <= T.now) { const q = queue.shift(); pk.input(a, q.msg, q.at); }
    };
    const ok = T.play(90, 200);
    while (queue.length) { const q = queue.shift(); pk.input(a, q.msg, q.at); }
    if (Math.hypot(r.s.x - T.local.x, r.s.y - T.local.y, r.s.z - T.local.z) > 1e-6) diverged++;
    check(ok && r.run && r.run.best >= 90, `the bot gets to platform 90 (movers, crumbles, ladders, pads) with the lag: best ${r.run && r.run.best}`);
    check(!diverged, 'the server ends up exactly where the browser predicted');
    check(wallet.bal.ann === sumPay(1, r.run.best), `paid exactly the tiers: $${wallet.bal.ann}`);
    // a pause standing on a moving platform: carried while away, still on it after
    const s = E.newState(); const c = new E.Course(9); let mi = 1; while (!c.get(mi).mv) mi++;
    const M = c.get(mi); const b0 = E.boxAt(M, 10, {});
    Object.assign(s, { x: (b0.x0 + b0.x1) / 2, y: b0.top, z: M.z, g: mi, n: mi, tp: 10 });
    E.step(s, [0, 0, 0, 0], c, 13.0); // (3 s later)
    const b1 = E.boxAt(M, 13.0, {});
    check(s.g === mi && Math.abs(s.x - (b1.x0 + b1.x1) / 2) < 1e-6 && Math.abs(s.y - b1.top) < 1e-6, 'a 3 s pause on a moving platform: still on it (carried)');
  }
  // ---- AC
  if (ONLY.includes('AC')) {
    console.log('\n— AC anti-cheat');
    const { pk, wallet } = world();
    const a = sock('ann', 'Ann');
    pk.enter(a, {}, 1_000_000);
    const T = runner(pk, a);
    T.idle(30, [0, 0, Math.PI, 1]); // (holding jump on the spot, 3 s)
    check(!wallet.bal.ann, 'jumping on the spot: $0');
    T.play(2);
    const at3 = wallet.bal.ann;
    check(at3 === sumPay(1, 2), `two platforms: $${at3}`);
    // back onto 1, then onto 2 again, twice
    const r = pk.bySocket.get(a.id);
    for (let rep = 0; rep < 2; rep++) {
      for (const goal of [1, 2]) {
        let got = false;
        for (let b = 0; b < 60 && !got; b++) {
          const tp0 = (T.now - r.inst.epoch) / 1000; const fr = [];
          for (let k = 0; k < 6; k++) { const f = E.botFrame(T.local, r.inst.course, tp0 + k * E.PK.DT, goal); fr.push(f); if (E.step(T.local, f, r.inst.course, tp0 + k * E.PK.DT) === goal) got = true; }
          T.batch(fr);
        }
      }
    }
    check(r.run && r.s.n === 2 && wallet.bal.ann === at3, `back and forth 2→1→2 twice: still $${wallet.bal.ann} (on ${r.s.n}, ${r.run ? 'running' : JSON.stringify(a.got('pk:ended'))}, here ${T.local.n})`);
    if (!r.run) return;
    // ahead of real time: 600 frames in one go at one moment
    const seq0 = r.seq;
    for (let k = 0; k < 10; k++) pk.input(a, { r: r.run.n, s: seq0 + 1 + k * 60, tp: (T.now - r.inst.epoch) / 1000, f: Array.from({ length: 60 }, () => [0, 1, Math.PI, 3]) }, T.now);
    const used = 45 - Math.floor(r.tok);
    check(r.tok < 1 && used <= 46, `600 frames sent at once: only the bucket's worth (${used}) were played`);
    // a forged message: positions, money, a platform number
    const was = { ...r.s }; const m0 = wallet.bal.ann;
    pk.input(a, { r: r.run.n, s: r.seq + 1, x: 0, y: 5, z: 500, n: 120, pay: 9999, f: [] }, T.now + 2000);
    check(r.s.z === was.z && r.s.n === was.n && wallet.bal.ann === m0, 'positions / platform / pay in a message: ignored');
    const seqB = r.seq;
    pk.input(a, { r: r.run.n + 7, s: r.seq + 1, f: [[0, 1, 0, 3]] }, T.now + 3000);
    check(r.seq === seqB, 'inputs with a run number that isn\'t yours are dropped');
    // skipping far ahead (as if teleported): the server never pays a platform it didn't see you land on
    const before = wallet.bal.ann;
    pk.landed(r, r.run.best + 6, T.now);
    check(wallet.bal.ann === before, 'a landing 6 past your best (impossible in one jump): $0');
    check(!a.got('pk:ack').some((x) => x.st.z > 400), 'the server never put you anywhere the moves can\'t');
  }
  // ---- LM
  if (ONLY.includes('LM')) {
    console.log('\n— LM limits');
    {
      const { pk, wallet } = world({ limits: { runJumps: 3 } });
      const a = sock('ann', 'Ann'); pk.enter(a, {}, 1_000_000);
      const T = runner(pk, a); T.play(6);
      check(wallet.bal.ann === 3 && pk.bySocket.get(a.id).run.best >= 6, `paid jumps a run = 3: $${wallet.bal.ann} for ${pk.bySocket.get(a.id).run.best} platforms`);
      check(a.got('pk:pay').some((p) => p.cap === 'runJumps'), 'the browser is told which limit');
      // a new run: paid again (it's per run)
      pk.again(a, T.now); T.fresh(); T.play(2);
      check(wallet.bal.ann === 5, `a new run pays again: $${wallet.bal.ann}`);
    }
    {
      const { pk, wallet } = world({ limits: { dayJumps: 4 } });
      const a = sock('ann', 'Ann'); pk.enter(a, {}, 1_000_000);
      const T = runner(pk, a); T.play(3); pk.again(a, T.now); T.fresh(); T.play(3);
      check(wallet.bal.ann === 4, `paid jumps a day = 4 across two runs: $${wallet.bal.ann}`);
    }
    {
      const { pk, wallet } = world({ limits: { runMoney: 10 } });
      const a = sock('ann', 'Ann'); pk.enter(a, {}, 1_000_000);
      const T = runner(pk, a); T.play(11);
      check(wallet.bal.ann === 10, `money a run = $10: paid $${wallet.bal.ann} (9 × 1, then 1 of jump 10's $2)`);
    }
    {
      const { pk, wallet } = world({ limits: { dayMoney: 4 } });
      const a = sock('ann', 'Ann'); pk.enter(a, {}, 1_000_000);
      const T = runner(pk, a); T.play(2); pk.again(a, T.now); T.fresh(); T.play(4);
      check(wallet.bal.ann === 4, `money a day = $4 across runs: $${wallet.bal.ann}`);
      // tomorrow: paid again
      const r = pk.bySocket.get(a.id);
      pk.data.days.ann.day = '2000-01-01';
      pk.again(a, T.now); T.fresh(); T.play(1);
      check(wallet.bal.ann === 5 && r, `a new day: paid again ($${wallet.bal.ann})`);
    }
    {
      const { pk, wallet } = world({ limits: { knockPay: 25, knockDay: 1 } });
      const out = knockOff(pk, 'ann', 'ben'); const out2 = knockOff(pk, 'ann', 'cal');
      check(out && wallet.bal.ann === 25, `knock-off reward set to $25: $${wallet.bal.ann}`);
      check(out2 && wallet.bal.ann === 25, 'knock-offs a day = 1: the second pays nothing');
    }
    {
      const { pk } = world();
      check(pk.staff('get').info.limits.dayMoney === null && pk.data.limits.knockPay === 10, 'to start: every limit off, knock-off $10');
      const s1 = pk.staff('set', { limits: { dayMoney: 500, runJumps: '40' } });
      check(pk.data.limits.dayMoney === 500 && pk.data.limits.runJumps === 40 && /dayMoney off → 500/.test(s1.log), 'staff set limits (logged)');
      let threw = false; try { pk.staff('set', { limits: { dayMoney: -3 } }); } catch { threw = true; }
      check(threw, 'a bad limit is refused');
      pk.staff('set', { limits: { dayMoney: '', runJumps: null } });
      check(pk.data.limits.dayMoney === null && pk.data.limits.runJumps === null, 'blank: no limit again');
      const a = sock('ann', 'Ann'); pk.enter(a, {}, 1_000_000);
      const c = pk.staff('open', { on: false });
      check(c.log === 'Parkour practice closed' && !pk.bySocket.size && a.got('pk:kicked').some((k) => k.reason === 'closed'), 'closing: everyone out, told why');
      check(!pk.enter(sock('ben', 'Ben'), {}, 1_000_000).ok, 'closed: no one gets in');
      pk.staff('open', { on: true });
      check(pk.enter(sock('ben', 'Ben'), {}, 1_000_000).ok, 'opened again: in');
      const pk2 = new Parkour({ file: pk.file }); pk2.E = E;
      check(pk2.data.open === true && pk2.data.limits.knockPay === 10, 'limits and open/closed kept in the file');
    }
  }
  // ---- PU
  if (ONLY.includes('PU')) {
    console.log('\n— PU punching');
    const { pk, wallet } = world();
    const a = sock('ann', 'Ann'); const b = sock('ben', 'Ben');
    pk.enter(a, {}, 1_000_000); pk.enter(b, {}, 1_000_000);
    const A = pk.bySocket.get(a.id); const B = pk.bySocket.get(b.id);
    Object.assign(A.s, { x: 0, z: -1, yaw: Math.PI / 2 }); Object.assign(B.s, { x: 1.2, z: -1 }); // (A faces −x; B is behind)
    pk.punch(a, 1_000_100);
    check(!B.hit && B.s.g === 0, 'behind you: not hit');
    Object.assign(A.s, { yaw: -Math.PI / 2 }); Object.assign(B.s, { x: 3.0 });
    pk.punch(a, 1_001_000);
    check(!B.hit, 'too far (3 m): not hit');
    Object.assign(B.s, { x: 1.4 });
    pk.punch(a, 1_001_100);
    check(!B.hit, 'too soon after a swing: nothing');
    pk.punch(a, 1_002_000);
    check(B.hit && B.s.vx > 5 && B.s.g === -1, 'in front, in reach: knocked away');
    check(a.got('pk:swing').length >= 1 && b.got('pk:hit').length === 1 && b.got('pk:ack').length >= 1, 'everyone sees the swing and the hit; Ben\'s browser is put where it sent him');
    const w2 = world(); const pk2 = w2.pk;
    check(knockOff(pk2, 'cal', 'dan', 1_100_000) && w2.wallet.bal.cal === 10 && !wallet.bal.cal, `a knock-off pays the puncher $10 ($${w2.wallet.bal.cal})`);
    const msg = pk2.bySocket.size && [...pk2.bySocket.values()].find((r) => r.id === 'dan').sock.got('pk:msg').slice(-1)[0];
    check(msg && msg.text === 'Cal knocked Dan off!', `everyone's told: "${msg && msg.text}"`);
    const ended = [...pk2.bySocket.values()].find((r) => r.id === 'dan').sock.got('pk:ended').slice(-1)[0];
    check(ended && ended.reason === 'fell' && ended.by === 'Cal', 'Dan\'s run ended: knocked off by Cal');
  }
  // ---- FA
  if (ONLY.includes('FA')) {
    console.log('\n— FA falling');
    const { pk, wallet } = world();
    const a = sock('ann', 'Ann'); pk.enter(a, {}, 1_000_000);
    const T = runner(pk, a); T.play(4);
    const money = wallet.bal.ann;
    T.idle(40, [-1, 0, Math.PI, 2]); // (run off the side)
    const e = a.got('pk:ended').slice(-1)[0];
    check(e && e.reason === 'fell' && e.score === 4 && e.money === money && e.best === 4 && e.newBest, `the ground ends the run: score ${e && e.score}, $${e && e.money}, best ${e && e.best} (new)`);
    check(e && e.board && e.board.top[0] && e.board.top[0].name === 'Ann' && e.board.top[0].me, 'the score screen gets the leaderboard');
    check(!pk.bySocket.get(a.id).run, 'no more inputs count');
    const ag = pk.again(a, T.now);
    check(ag.ok && ag.st.n === 0 && ag.st.y === 0, 'Play again: from the start');
    T.fresh(); T.play(2); T.idle(40, [-1, 0, Math.PI, 2]);
    const e2 = a.got('pk:ended').slice(-1)[0];
    check(e2.score === 2 && e2.best === 4 && !e2.newBest, 'a worse run: the best stays');
  }
  // ---- FL
  if (ONLY.includes('FL')) {
    console.log('\n— FL staff flight');
    const flyTo = (T, P, h = 1.2) => { // (fly over platform P and hover there; T.local is the browser's copy)
      for (let b = 0; b < 400; b++) {
        const s = T.local; const dx = P.x - s.x; const dz = P.z - s.z; const dy = P.y + h - s.y; const d = Math.hypot(dx, dz);
        if (d < 0.4 && Math.abs(dy) < 0.5 && Math.hypot(s.vx, s.vz) < 1) return true;
        const yaw = Math.atan2(-dx, -dz);
        T.idle(1, [0, Math.min(1, d / 6), yaw, 4 | (dy > 0.2 ? 1 : 0) | (dy < -0.2 ? 8 : 0), 0]);
      }
      return false;
    };
    // non-staff: refused, and flying frames don't fly
    {
      const { pk } = world();
      const a = sock('ann', 'Ann'); const j = pk.enter(a, {}, 1_000_000);
      check(j.ok && j.fly === false, 'non-staff: not offered flight (pk:join fly false)');
      check(pk.fly(a, { on: true }).ok === false, 'non-staff asking for flight (pk:fly): refused');
      const T = runner(pk, a);
      for (let i = 0; i < 10; i++) T.batch(Array.from({ length: 6 }, () => [0, 1, Math.PI, 4 | 1 | 2, 1.2]));
      const A = pk.bySocket.get(a.id);
      check(!A || !A.s.fly, 'their forged flying frames are played as normal moves (no flight)');
      check(a.got('pk:nofly').length === 1, 'their browser is told once (pk:nofly)');
      check(!A || !A.run || !A.run.flew, 'and the run isn\'t marked as flown');
    }
    // staff: fly far, fast, forwards and back, down to the ground and back up; nothing pays
    {
      const { pk, wallet } = world();
      const a = sock('sky', 'Sky'); a.data.profile.staff = true;
      const j = pk.enter(a, {}, 1_000_000);
      check(j.ok && j.fly === true, 'staff: offered flight (decided by the server)');
      const T = runner(pk, a);
      T.play(3);
      const paid0 = wallet.bal.sky || 0; const best0 = pk.data.best.sky ? pk.data.best.sky.score : 0; const days0 = JSON.stringify(pk.data.days.sky || null);
      check(paid0 > 0 && best0 === 3, `a normal start pays ($${paid0}, best ${best0})`);
      check(pk.fly(a, { on: true }).ok, 'staff: pk:fly on');
      const A = pk.bySocket.get(a.id);
      T.idle(1, [0, 0, Math.PI, 4 | 1, 0]); // (up a bit)
      check(A.s.fly === 1 && A.run.flew, 'flying (and the run is marked)');
      for (let i = 0; i < 20; i++) T.idle(1, [0, 1, Math.PI, 4 | 2, 0]); // (2 s, fast, straight on)
      const n1 = A.s.n; const z1 = A.s.z;
      check(z1 > 60 && n1 > 15, `fast flight goes a long way in 2 s: z ${z1.toFixed(1)}, near platform ${n1}`);
      for (let i = 0; i < 150; i++) T.idle(1, [0, 1, Math.PI, 4 | 2, 0]); // (15 s more)
      check(A.s.n > 120 && A.run, `…and on down the course (platform ${A.s.n}), still flying, not ended`);
      const P = pk.bySocket.get(a.id).inst.course.get(A.s.n);
      check(A.s.z >= P.z - P.d / 2 && A.s.z < pk.bySocket.get(a.id).inst.course.get(A.s.n + 1).z, 'the platform it says you\'re near is the one you\'re over (the course is made as you fly)');
      check(Math.hypot(A.s.x - T.local.x, A.s.y - T.local.y, A.s.z - T.local.z) < 1e-9, 'the browser\'s prediction and the server agree exactly while flying');
      // hover: nothing held, it eases to a stop and stays
      T.idle(20, [0, 0, Math.PI, 4, 0]);
      const hz = A.s.z; T.idle(10, [0, 0, Math.PI, 4, 0]);
      check(Math.abs(A.s.z - hz) < 0.01 && Math.abs(A.s.vz) < 0.01, 'nothing held: you hover');
      // down to the ground: no death while flying
      T.idle(60, [0, 0, Math.PI, 4 | 8 | 2, 0]);
      check(A.run && !A.s.dead && A.s.y > E.PK.GROUND && A.s.y < E.PK.GROUND + 1, `flying down to the floor: no fall (y ${A.s.y.toFixed(2)})`);
      check(a.got('pk:ended').length === 0, 'the run carries on');
      // backwards, past freed platforms (made again from checkpoints)
      pk.bySocket.get(a.id).inst.course.keep([[0, 5], [A.s.n - 3, A.s.n + 10]]);
      const nb = A.s.n;
      for (let i = 0; i < 100; i++) T.idle(1, [0, -1, Math.PI, 4 | 2 | 1, 0]);
      const Pb = pk.bySocket.get(a.id).inst.course.get(A.s.n);
      check(A.s.n < nb - 80 && A.s.z >= Pb.z - Pb.d / 2 && A.s.y > 0, `flying backwards: from platform ${nb} back to ${A.s.n} (freed ones made again behind)`);
      // land on a rest platform with flight off: no pay, no best, no daily counts
      const R = pk.bySocket.get(a.id).inst.course.get(100);
      check(flyTo(T, R), 'flown to just over platform 100');
      check(pk.fly(a, { on: false }).ok, 'flight off');
      T.idle(10, [0, 0, Math.PI, 0, 0]);
      check(A.s.fly === 0 && A.s.g === 100, `flight off: normal moves, landed on platform 100 (g ${A.s.g})`);
      const lp = a.got('pk:pay').slice(-1)[0];
      check(lp && lp.n === 100 && lp.amt === 0 && lp.cap === 'flight', 'that landing: $0 (cap "flight")');
      check((wallet.bal.sky || 0) === paid0, `no money from the flown run after flight ($${wallet.bal.sky})`);
      check(pk.data.best.sky.score === best0, `no best score from it (still ${pk.data.best.sky.score})`);
      check(JSON.stringify(pk.data.days.sky || null) === days0, 'no daily counts from it');
      // turning flight off over nothing: you fall as usual
      T.idle(1, [0, 1, Math.PI, 4 | 1, 0]);
      for (let i = 0; i < 6; i++) T.idle(1, [-1, 0, Math.PI, 4 | 2, 0]); // (off to the side)
      T.idle(60, [0, 0, Math.PI, 0, 0]);
      const e = a.got('pk:ended').slice(-1)[0];
      check(e && e.reason === 'fell' && e.flew === true && !e.newBest && e.best === best0, `flight off over nothing: you fall and the run ends (flew ${e && e.flew}, best ${e && e.best})`);
      check(!pk.board().top.some((b) => b.score > best0), 'the leaderboard has nothing from the flown run');
      // Play again: a normal run that pays again
      const ag = pk.again(a, T.now);
      T.fresh(); T.play(2);
      check(ag.ok && !pk.bySocket.get(a.id).run.flew && (wallet.bal.sky || 0) > paid0, 'Play again: a normal run, paid again');
    }
    // punches: a flying staff member isn't knocked; no knock-off reward either way from a flown run
    {
      const { pk, wallet } = world();
      const a = sock('ann', 'Ann'); const s = sock('sky', 'Sky'); s.data.profile.staff = true;
      pk.enter(a, {}, 1_000_000); pk.enter(s, {}, 1_000_000);
      const A = pk.bySocket.get(a.id); const S = pk.bySocket.get(s.id);
      const TS = runner(pk, s); pk.fly(s, { on: true }); TS.idle(1, [0, 0, Math.PI, 4, 0]);
      Object.assign(A.s, { x: 0, z: -1, yaw: -Math.PI / 2 }); Object.assign(S.s, { x: 1.2, z: -1, y: 0.05 });
      pk.punch(a, 1_002_000);
      check(!S.hit && S.s.fly === 1 && Math.abs(S.s.vx) < 1, 'a flying staff member: punches don\'t knock them');
      // staff (flown run) knocks Ann off: no reward
      Object.assign(S.s, { x: 1.0, z: -1, y: 0, yaw: -Math.PI / 2 }); Object.assign(A.s, { x: 2.2, z: -1, y: 0, g: 0 });
      pk.punch(s, 1_003_000);
      const TA = runner(pk, a); TA.now = 1_003_000; TA.local = E.copyState(A.s); TA.idle(30, [0, 0, Math.PI, 0]);
      const ea = a.got('pk:ended').slice(-1)[0];
      check(ea && ea.reason === 'fell' && !wallet.bal.sky, `a flown run knocks someone off: no reward ($${wallet.bal.sky || 0})`);
      // Ann knocks off a staff member whose run flew (flight now off): no reward for her
      pk.again(a, 1_010_000); TS.idle(1, [0, 0, Math.PI, 0, 0]);
      const A2 = pk.bySocket.get(a.id);
      Object.assign(A2.s, { x: 1.0, z: -1, y: 0, g: 0, yaw: -Math.PI / 2 }); Object.assign(S.s, { x: 2.2, z: -1, y: 0, g: 0, vx: 0, vy: 0, vz: 0, fly: 0 });
      TS.local = E.copyState(S.s);
      pk.punch(a, TS.now + 10);
      TS.idle(30, [0, 0, Math.PI, 0, 0]);
      const es = s.got('pk:ended').slice(-1)[0];
      check(es && es.reason === 'fell' && es.flew && !wallet.bal.ann, `knocking off someone whose run flew: no reward ($${wallet.bal.ann || 0})`);
      check(knockOff(world().pk, 'cal', 'dan'), '(normal knock-offs still work)');
      // a flown run punches, then leaves before the fall: still no reward (judged at the punch)
      {
        const w3 = world(); const p3 = w3.pk;
        const v = sock('vic', 'Vic'); const st = sock('stf', 'Stf'); st.data.profile.staff = true;
        p3.enter(v, {}, 2_000_000); p3.enter(st, {}, 2_000_000);
        const V = p3.bySocket.get(v.id); const ST = p3.bySocket.get(st.id);
        p3.fly(st, { on: true });
        Object.assign(ST.s, { x: 1.0, z: -1, y: 0, yaw: -Math.PI / 2 }); Object.assign(V.s, { x: 2.2, z: -1 });
        p3.punch(st, 2_000_500);
        p3.leave(st, 'left', 2_000_600);
        const TV = runner(p3, v); TV.now = 2_000_600; TV.local = E.copyState(V.s); TV.idle(30, [0, 0, Math.PI, 0]);
        const ev = v.got('pk:ended').slice(-1)[0];
        check(ev && ev.reason === 'fell' && ev.by === 'Stf' && !w3.wallet.bal.stf, `a flown run's punch, puncher gone before the fall: no reward ($${w3.wallet.bal.stf || 0})`);
      }
    }
  }
  // ---- LB
  if (ONLY.includes('LB')) {
    console.log('\n— LB leaderboard');
    const file = path.join(tmp, 'lb.json');
    const { pk } = world({ file });
    pk.data.best = { a: { name: 'Ann', score: 12, at: 1 }, b: { name: 'Ben', score: 30, at: 2 }, c: { name: 'Cal', score: 12, at: 0 } };
    for (let i = 0; i < 12; i++) pk.data.best[`x${i}`] = { name: `X${i}`, score: 1 + i, at: 3 };
    pk.saveNow();
    const pk2 = new Parkour({ file }); pk2.E = E;
    const bd = pk2.board('a');
    check(bd.top[0].name === 'Ben' && bd.top[1].name === 'Cal' && bd.top[2].name === 'Ann' && bd.top.length === 10, 'read back from the file, in order (ties: who got there first)');
    const low = pk2.board('x0');
    check(low.me && low.me.rank === 15 && low.me.score === 1, 'further down: your own rank too');
    pk2.moveTo('a', 'u_ann');
    check(pk2.data.best.u_ann && !pk2.data.best.a, 'a new account takes its best along');
    const res = pk2.staff('resetBoard');
    const backups = fs.readdirSync(tmp).filter((f) => f.startsWith('lb.backup-'));
    check(!Object.keys(pk2.data.best).length && backups.length === 1 && /Reset the parkour leaderboard \(15 bests/.test(res.log), 'staff reset: empty, with a backup first (logged)');
    const pk3 = new Parkour({ file });
    check(!Object.keys(pk3.data.best).length, 'the reset is saved');
  }
  // ---- PL
  if (ONLY.includes('PL')) {
    console.log('\n— PL pulled into a round');
    const { pk, manager } = world();
    const rm = room(manager, 'ABCD', ['ann', 'ben']);
    const a = sock('ann', 'Ann', 'ABCD');
    check(!pk.enter(sock('zed', 'Zed', 'ABCD'), { room: 'ABCD' }, 1e6).ok, 'not in the room: no');
    check(pk.enter(a, { room: 'abcd' }, 1_000_000).ok, 'in the lobby: in its own instance');
    const T = runner(pk, a); T.play(3);
    const t0 = T.now;
    rm.countdown = { endsAt: t0 + 5000 };
    pk.tick(t0);
    const pl = a.got('pk:pull').slice(-1)[0];
    check(pl && pl.ms === 3000, 'the countdown: a 3 s warning');
    rm.countdown = null; pk.tick(t0 + 500);
    check(a.got('pk:pull').slice(-1)[0].ms === null && pk.bySocket.get(a.id).run, 'the countdown called off: carry on');
    rm.countdown = { endsAt: t0 + 2000 }; pk.tick(t0 + 1000);
    check(a.got('pk:pull').slice(-1)[0].ms === 1000, 'a countdown with less than 3 s left: what\'s left');
    check(!pk.enter(sock('ben', 'Ben', 'ABCD'), { room: 'ABCD' }, t0 + 1000).ok, 'no getting in during a countdown');
    pk.tick(t0 + 2050);
    const end = a.got('pk:ended').slice(-1)[0];
    check(end && end.reason === 'round' && end.score === 3 && !pk.bySocket.has(a.id), 'time\'s up: the run saved (score 3), out of parkour');
    check(pk.data.best.ann.score === 3, 'its best kept');
    // a round going: in it (not out) → can't; eaten → can; back in it (brought back) → pulled
    rm.countdown = null; rm.status = 'playing';
    let out = { ok: false };
    rm.game = { participantIds: ['ann', 'ben'], outOf: () => out, eventId: 'none' };
    check(!pk.enter(a, { room: 'ABCD' }, t0 + 3000).ok, 'still in the round: no');
    out = { ok: true, kind: 'eaten', h: { status: 'eaten' } };
    check(pk.enter(a, { room: 'ABCD' }, t0 + 3000).ok, 'eaten: you can practise');
    pk.canTick();
    check(rm.sent.some(([id, ev, d]) => id === 'ann' && ev === 'pk:can' && d.ok) && rm.sent.some(([id, ev, d]) => id === 'ben' && ev === 'pk:can' && d.ok), 'the room\'s toolbar is told (pk:can)');
    out = { ok: false };
    pk.tick(t0 + 3100);
    check(a.got('pk:pull').slice(-1)[0].ms === 3000, 'brought back into the round: 3 s warning');
    pk.tick(t0 + 6200);
    check(!pk.bySocket.has(a.id), '…then out of parkour');
    rm.game = { participantIds: ['ben'], eventId: 'none' };
    check(pk.enter(a, { room: 'ABCD' }, t0 + 7000).ok, 'not in this round (watching): you can practise');
    rm.game = { participantIds: ['ann'], outOf: () => ({ ok: true, h: { status: 'dead' } }), eventId: 'warzone' };
    pk.leave(a, 'left', t0 + 7000);
    check(!pk.enter(a, { room: 'ABCD' }, t0 + 7000).ok, 'Warzone: dead means back in 5 s, so no');
    rm.game = { participantIds: ['ann'], outOf: () => ({ ok: true, kind: 'zombie', h: { status: 'zombie' } }), eventId: 'infection' };
    check(!pk.enter(a, { room: 'ABCD' }, t0 + 7000).ok, 'a zombie (still playing): no');
    rm.status = 'lobby'; rm.game = null;
    rm.gameId = 'craft';
    check(!pk.enter(a, { room: 'ABCD' }, t0 + 7000).ok, 'only Run from Verity rooms');
  }
  // ---- LV
  if (ONLY.includes('LV')) {
    console.log('\n— LV leaving and rejoining');
    const { pk, manager } = world();
    const rm = room(manager, 'WXYZ', ['ann']);
    const a = sock('ann', 'Ann', 'WXYZ');
    pk.enter(a, { room: 'WXYZ' }, 1_000_000);
    runner(pk, a).play(2);
    a.data.roomCode = null; pk.tick(1_010_000);
    check(!pk.bySocket.has(a.id) && a.got('pk:kicked').some((k) => k.reason === 'left') && pk.data.best.ann.score === 2, 'leaving the room: out of its parkour, run saved');
    check(!pk.instances.has('WXYZ'), 'an empty instance is freed');
    a.data.roomCode = 'WXYZ';
    check(pk.enter(a, { room: 'WXYZ' }, 1_020_000).ok, 'back in the room: in again');
    const a2 = sock('ann', 'Ann', 'WXYZ');
    check(pk.enter(a2, { room: 'WXYZ' }, 1_021_000).ok && a.got('pk:kicked').some((k) => k.reason === 'otherTab') && !pk.bySocket.has(a.id), 'a second tab: the first is out');
    pk.leave(a2, 'disconnect', 1_022_000);
    check(!pk.bySocket.size && !pk.instances.size, 'disconnecting: out, nothing left over');
    manager.rooms.delete('WXYZ');
    check(!pk.enter(a2, { room: 'WXYZ' }, 1_023_000).ok, 'a room that\'s gone: no');
    const p = sock('ann', 'Ann'); pk.enter(p, {}, 1_024_000);
    const r = pk.bySocket.get(p.id); pk.tick(1_024_000 + 91_000);
    check(!r.run && p.got('pk:ended').some((e) => e.reason === 'idle'), 'idle 90 s: the run ends (saved)');
    rm.status = 'lobby';
  }
  // ---- RC
  if (ONLY.includes('RC')) {
    console.log('\n— RC every jump can be made');
    const N = Number(process.env.RC_N) || 2500; const seeds = [101, 202, 303, 404, 505];
    let pairs = 0; let platforms = 0; const bad = [];
    const t0 = Date.now();
    for (const seed of seeds) {
      const c = new E.Course(seed);
      for (let i = 1; i <= N; i++) {
        const p = c.get(i); platforms++;
        if (p.bounce) continue; // (the pad's tested with the one after it)
        const prev = c.get(i - 1);
        const phases = p.mv || prev.mv || (prev.bounce && c.get(i - 2).mv) ? [0, 0.7, 1.4, 2.1, 2.8, 3.5] : [0];
        for (const ph of phases) { pairs++; const r = E.botPair(c, i, { phase: ph }); if (!r.ok) bad.push(`${seed}:${i}@${ph} ${prev.k}->${p.k} ${r.why}`); }
        if (i % 500 === 0) c.keep([[i - 10, i + 10]]); // (freed as it goes, and made again the same when needed)
      }
    }
    check(!bad.length, `${platforms} platforms on ${seeds.length} courses, ${pairs} jumps tried from a standstill: ${bad.length} can't be made ${bad.slice(0, 4).join(' | ')} (${Date.now() - t0} ms)`);
    for (const seed of [7, 8, 9]) {
      const run = E.botRun(new E.Course(seed), 0, 500);
      check(run.ok, `course ${seed}: the bot runs 500 platforms without stopping (${run.ok ? Math.round(run.t) + ' s' : 'stopped at ' + run.at})`);
    }
    // the same course everywhere (and after it's freed)
    const c1 = new E.Course(42); const c2 = new E.Course(42);
    const a = JSON.stringify(c1.get(700)); c1.keep([[0, 5]]);
    check(JSON.stringify(c1.get(700)) === a && JSON.stringify(c2.get(700)) === a && c1.map.size < 120, 'the same seed makes the same course, and freed parts come back the same');
    // easy to start, harder later
    const c = new E.Course(5); const stat = (lo, hi) => { let gap = 0; let area = 0; const kinds = new Set(); for (let i = lo; i < hi; i++) { const p = c.get(i); const q = c.get(i - 1); gap += Math.max(0, (p.z - p.d / 2) - (q.z + q.d / 2)); area += p.w * p.d; kinds.add(p.k); } return { gap: gap / (hi - lo), area: area / (hi - lo), kinds: kinds.size }; };
    const s1 = stat(1, 21); const s2 = stat(100, 120); const s3 = stat(300, 400);
    check(s1.gap < s2.gap && s2.gap <= s3.gap + 0.3 && s1.area > s3.area * 2 && s1.kinds <= 2 && s3.kinds >= 6, `it ramps: gaps ${s1.gap.toFixed(2)} → ${s2.gap.toFixed(2)} → ${s3.gap.toFixed(2)} m, platform size ${s1.area.toFixed(1)} → ${s3.area.toFixed(1)} m², kinds ${s1.kinds} → ${s3.kinds}`);
  }
}

/** ids[0] punches ids[1] off the start (both join; the victim then falls) → true if the run ended as a knock-off. */
function knockOff(pk, by, victim, now = 1_000_000) {
  const a = sock(by, by[0].toUpperCase() + by.slice(1)); const b = sock(victim, victim[0].toUpperCase() + victim.slice(1));
  pk.enter(a, {}, now); pk.enter(b, {}, now);
  const A = pk.bySocket.get(a.id); const B = pk.bySocket.get(b.id);
  Object.assign(A.s, { x: 1.0, z: -1, yaw: -Math.PI / 2 }); Object.assign(B.s, { x: 2.2, z: -1 });
  pk.punch(a, now + 500);
  const T = runner(pk, b); T.now = now + 500; T.local = E.copyState(B.s);
  T.idle(30, [0, 0, Math.PI, 0]);
  const e = b.got('pk:ended').slice(-1)[0];
  return Boolean(e && e.by === A.name);
}

// ------------------------------------------------------------ against a test server
async function sockets() {
  if (!STAFF_KEY) { console.log('❌ S needs URL and STAFF_KEY (a test server\'s throwaway key)'); fails++; return; }
  const { io } = require('socket.io-client');
  const client = async (name) => {
    const socket = io(URL, { transports: ['websocket'], forceNew: true });
    const c = { name, socket, id: `pktest_${name}_${Date.now()}`, ev: [], wallet: null };
    c.req = (ev, d) => new Promise((res) => socket.timeout(5000).emit(ev, d, (err, r) => res(err ? { ok: false, error: 'timeout' } : r)));
    socket.onAny((e, d) => c.ev.push([e, d, Date.now()]));
    socket.on('wallet', (w) => { c.wallet = w.wallet; });
    c.got = (e) => c.ev.filter((x) => x[0] === e).map((x) => x[1]);
    await new Promise((r) => socket.on('server:hello', r));
    await c.req('profile:set', { id: c.id, name, avatar: '🦊', color: '#ff5d5d' });
    return c;
  };
  const waitFor = async (fn, ms = 6000) => { const end = Date.now() + ms; while (Date.now() < end) { if (fn()) return true; await sleep(40); } return false; };
  // a browser-like bot: predicts with the shared moves, sends 6 frames every 100 ms
  const play = async (c, hello, to, ms = 30_000) => {
    const course = new E.Course(hello.seed); const off = hello.now - Date.now();
    let s = E.copyState(hello.st); let seq = 0; let ti = s.n + 1; const run = hello.run;
    const end = Date.now() + ms;
    while (Date.now() < end && ti <= to) {
      const tp0 = (Date.now() + off - hello.epoch) / 1000; const fr = [];
      for (let k = 0; k < 6; k++) { const f = E.botFrame(s, course, tp0 + k * E.PK.DT, ti); fr.push(f); if (E.step(s, f, course, tp0 + k * E.PK.DT) === ti) ti++; }
      c.socket.emit('pk:in', { r: run, s: seq, tp: tp0, f: fr }); seq += 6;
      if (s.dead) break;
      await sleep(100);
    }
    return ti - 1;
  };
  const sky = await client('Sky');
  const k = await sky.req('auth:staffKey', { key: STAFF_KEY });
  await sky.req('profile:set', { id: sky.id, name: 'Sky', avatar: '🦊', color: '#ff5d5d' });
  check(k && k.ok !== false, 'staff socket');
  const ann = await client('Ann'); const ben = await client('Ben');
  const set = (op, params = {}) => sky.req('staff:settings', { action: 'parkour', params: { op, ...params } });
  const g = await set('get');
  check(g.ok && g.parkour && g.parkour.open && g.parkour.limits.dayMoney === null, `staff: parkour settings (open, limits off) ${g.ok ? '' : g.error}`);
  // the public one, from the home page
  const h = await ann.req('pk:join', {});
  check(h.ok && h.key === 'public' && h.seed, 'home page: into the public instance');
  const hb = await ben.req('pk:join', {});
  check(hb.ok && hb.seed === h.seed, 'a second player: the same course');
  check(await waitFor(() => ann.got('pk:players').some((p) => p.list.length === 2)), 'each sees the other (pk:players)');
  const w0 = ann.wallet ? ann.wallet.money || 0 : 0;
  const got = await play(ann, h, 12);
  check(got >= 12, `the bot jumps over real sockets: platform ${got}`);
  check(await waitFor(() => ann.got('pk:pay').filter((p) => p.amt > 0).length >= 12), `paid each one (${ann.got('pk:pay').length} pays)`);
  const want = (() => { let t = 0; for (let n = 1; n <= 12; n++) t += E.payFor(n); return t; })();
  check(await waitFor(() => ann.wallet && (ann.wallet.money || 0) - w0 >= want), `real wallet money: +$${ann.wallet ? (ann.wallet.money || 0) - w0 : '?'} (want ≥ $${want})`);
  check(ben.got('pk:tick').some((t) => t.r.some((x) => x[0] === ann.id && x[3] > 10)), 'Ben sees Ann moving along (pk:tick)');
  // staff: a limit, closing, reset
  await set('set', { limits: { runJumps: 1 } });
  const ag = await ann.req('pk:again', {});
  check(ag.ok && ag.st.n === 0, 'Play again (a socket)');
  const a1 = ann.got('pk:pay').length;
  await play(ann, { ...h, st: ag.st, run: ag.run, now: ag.now }, 3);
  await waitFor(() => ann.got('pk:pay').length >= a1 + 3);
  const p3 = ann.got('pk:pay').slice(a1);
  check(p3.length >= 3 && p3[0].amt === 1 && p3[1].amt === 0 && p3[1].cap === 'runJumps', 'staff limit (1 paid jump a run): the second isn\'t paid');
  await set('set', { limits: { runJumps: null } });
  const cl = await set('open', { on: false });
  check(cl.ok && !cl.parkour.open && await waitFor(() => ann.got('pk:kicked').some((x) => x.reason === 'closed') && ben.got('pk:kicked').some((x) => x.reason === 'closed')), 'staff close it: everyone out');
  check(!(await ann.req('pk:join', {})).ok, 'closed: can\'t get in');
  await set('open', { on: true });
  const rb = await set('resetBoard');
  check(rb.ok && !rb.parkour.board.length, 'staff reset the leaderboard');
  // a room: lobby → Practice → the round pulls you in
  const { code } = await ann.req('room:create', { gameId: 'runfromverity', name: 'pk test', isPublic: false });
  await ben.req('room:join', { code });
  const rj = await ben.req('pk:join', { room: code });
  check(rj.ok && rj.key === code && rj.seed !== h.seed, 'in the lobby: the room\'s own instance (its own course)');
  check(!(await sky.req('pk:join', { room: code })).ok, 'not in that room: no');
  ann.socket.emit('room:settings', { seeker: 'host', hideTime: 5, minutes: 3, event: 'none' });
  await sleep(200);
  ann.socket.emit('room:start');
  check(await waitFor(() => ben.got('pk:pull').some((p) => p.ms > 0 && p.ms <= 3000)), 'the countdown: Ben is warned');
  check(await waitFor(() => ben.got('pk:kicked').some((x) => x.reason === 'round') || ben.got('pk:ended').some((x) => x.reason === 'round'), 9000), 'then pulled out (his run saved)');
  check(await waitFor(() => ben.got('game:state').length > 0, 9000), 'and he\'s in the round');
  for (const c of [ann, ben, sky]) { c.socket.emit('room:leave'); c.socket.close(); }
}

/**
 * SI (a test server): who "you" are in parkour, for every kind of sign-in, and staff flight over real sockets.
 * The browser draws everyone in pk:players / pk:tick except pk:join's `me`; that has to be the id the server runs you
 * under (an account's id when signed in: not the browser's own id; the "out of body" bug was that mix-up).
 */
async function signIns() {
  if (!STAFF_KEY) { console.log('❌ SI needs URL and STAFF_KEY (a test server\'s throwaway key)'); fails++; return; }
  console.log('\n— SI sign-in kinds and your own id; staff flight over sockets');
  const { io } = require('socket.io-client');
  const waitFor = async (fn, ms = 6000) => { const end = Date.now() + ms; while (Date.now() < end) { if (fn()) return true; await sleep(40); } return false; };
  const tag = Date.now().toString(36);
  const open = async (base, { staff = false, account = null } = {}) => {
    const socket = io(URL, { transports: ['websocket'], forceNew: true });
    const c = { socket, base, ev: [] };
    c.req = (ev, d) => new Promise((res) => socket.timeout(5000).emit(ev, d, (err, r) => res(err ? { ok: false, error: 'timeout' } : r)));
    socket.onAny((e, d) => c.ev.push([e, d]));
    c.got = (e) => c.ev.filter((x) => x[0] === e).map((x) => x[1]);
    await new Promise((r) => socket.on('server:hello', r));
    if (staff) await c.req('auth:staffKey', { key: STAFF_KEY });
    if (account) await c.req('auth:resume', { account });
    c.prof = await c.req('profile:set', { id: base, name: 'Pk', avatar: '🦊', color: '#ff5d5d' });
    return c;
  };
  /** Join parkour, move a little, and check: me = the server's id for you, never in "others" (as the browser works it out). */
  const mine = async (c, label) => {
    const h = await c.req('pk:join', {});
    const me = c.prof && c.prof.profile && c.prof.profile.id;
    check(h.ok && h.me === me, `${label}: pk:join's me is the id the server knows you by (${h.me === c.base ? 'the browser\'s id' : 'not the browser\'s id'})`);
    const course = new E.Course(h.seed); const s = E.copyState(h.st); const off = h.now - Date.now();
    for (let b = 0; b < 4; b++) { const tp = (Date.now() + off - h.epoch) / 1000; const f = []; for (let k = 0; k < 6; k++) { f.push([0, 1, Math.PI, 0]); E.step(s, f[k], course, tp + k * E.PK.DT); } c.socket.emit('pk:in', { r: h.run, s: b * 6, tp, f }); await sleep(100); }
    await waitFor(() => c.got('pk:tick').length >= 3);
    const lists = [h.players, ...c.got('pk:players').map((p) => p.list)];
    const others = new Set();
    for (const l of lists) for (const p of l) if (p.id !== h.me) others.add(p.id);
    for (const t of c.got('pk:tick')) for (const x of t.r) if (x[0] !== h.me) others.add(x[0]);
    check(!others.has(me) && !others.has(c.base) && c.got('pk:tick').some((t) => t.r.some((x) => x[0] === h.me)), `${label}: your own id is never among the others (others: ${others.size})`);
    return h;
  };
  const sockets = [];
  const base = (k) => `pkid${k}${tag}`.padEnd(16, 'x');
  // guest
  const g = await open(base('g')); sockets.push(g); await mine(g, 'guest'); g.socket.emit('pk:leave');
  // a signed-in account (made on this test server only)
  const pw = `T${crypto.randomBytes(9).toString('hex')}9a`;
  const a = await open(base('a')); sockets.push(a);
  const made = await a.req('account:create', { username: `pk${tag}`.slice(0, 16), password: pw });
  check(made.ok, `account made on the test server ${made.ok ? '' : made.error}`);
  a.prof = await a.req('profile:set', { id: a.base, name: 'Pk', avatar: '🦊', color: '#ff5d5d' });
  check(a.prof.profile.id !== a.base, 'signed in: the server knows you by the account\'s id, not the browser\'s');
  const ha = await mine(a, 'account');
  check(ha.fly === false, 'account (not staff): no flight offered');
  check((await a.req('pk:fly', { on: true })).ok === false, 'account (not staff): pk:fly refused');
  // reconnect (a new socket, the same browser and account)
  a.socket.close();
  const a2 = await open(base('a'), { account: made.token }); sockets.push(a2);
  check(a2.prof.profile.id === a.prof.profile.id, 'reconnected: the same account id');
  await mine(a2, 'account, reconnected');
  // two tabs: the second one takes over, and sees only others
  const a3 = await open(base('a'), { account: made.token }); sockets.push(a3);
  await mine(a3, 'account, second tab');
  check(await waitFor(() => a2.got('pk:kicked').some((k) => k.reason === 'otherTab')), 'the first tab is told it moved to the other tab');
  // staff (the test key), then staff + account
  const st = await open(base('s'), { staff: true }); sockets.push(st);
  const hs = await mine(st, 'staff key');
  check(hs.fly === true, 'staff: flight offered (the server\'s say)');
  const sa = await open(base('t'), { staff: true }); sockets.push(sa);
  const made2 = await sa.req('account:create', { username: `pks${tag}`.slice(0, 16), password: pw });
  sa.prof = await sa.req('profile:set', { id: sa.base, name: 'Pk', avatar: '🦊', color: '#ff5d5d' });
  check(made2.ok && sa.prof.profile.id !== sa.base, 'staff + account: known by the account id');
  const hsa = await mine(sa, 'staff key + account');
  // flight over real sockets: a guest watching sees the staff member fly
  const w = await open(base('w')); sockets.push(w); const hw = await w.req('pk:join', {});
  check(hw.ok && hw.fly === false, 'a guest: no flight offered');
  check((await sa.req('pk:fly', { on: true })).ok, 'staff: pk:fly on');
  { const course = new E.Course(hsa.seed); const off = hsa.now - Date.now(); let seq = 1000;
    for (let b = 0; b < 15; b++) { const tp = (Date.now() + off - hsa.epoch) / 1000; const f = Array.from({ length: 6 }, () => [0, 1, Math.PI, 4 | 1, 0.3]); sa.socket.emit('pk:in', { r: hsa.run, s: seq, tp, f }); seq += 6; await sleep(100); }
    void course; }
  check(await waitFor(() => w.got('pk:tick').some((t) => t.r.some((x) => x[0] === hsa.me && (x[5] & 8) && x[2] > 3))), 'the guest sees the staff member flying (up in the air, flying flag)');
  // a guest forging flying frames: refused, falls as usual
  let seqW = 0; const offW = hw.now - Date.now();
  for (let b = 0; b < 20; b++) { const tp = (Date.now() + offW - hw.epoch) / 1000; w.socket.emit('pk:in', { r: hw.run, s: seqW, tp, f: Array.from({ length: 6 }, () => [-1, 0, Math.PI, 4 | 1 | 2, 1.2]) }); seqW += 6; await sleep(100); }
  check(await waitFor(() => w.got('pk:nofly').length === 1), 'a guest\'s flying frames: refused (pk:nofly)');
  check(await waitFor(() => w.got('pk:ended').some((e) => e.reason === 'fell' && !e.flew)), 'and the guest falls off as usual (no flight)');
  for (const c of sockets) { c.socket.emit('pk:leave'); c.socket.close(); }
}

(async () => {
  E = await import(pathToFileURL(path.join(__dirname, '..', 'public', 'games', 'runfromverity', 'engine', 'parkour.js')).href);
  if (ONLY.some((p) => p !== 'S')) await inProcess();
  if (ONLY.includes('S')) await sockets();
  if (ONLY.includes('SI')) await signIns();
  fs.rmSync(tmp, { recursive: true, force: true });
  console.log(fails ? `\n❌ ${fails} failed` : '\n✅ all passed');
  process.exit(fails ? 1 : 0);
})().catch((err) => { console.error(err); process.exit(1); });
