'use strict';

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');
const Advent = require('./Advent');
const bank = require('./cuckillion-bank');

const GID = 'runfromverity';
const DAY = { y: 2026, m: 12, d: 17 };
const DAY_KEY = '2026-12-17';
const DAY_NUM = DAY.y * 10000 + DAY.m * 100 + DAY.d;
const END = { y: 2026, m: 12, d: 18, h: 12, min: 45 };
const END_NUM = END.y * 10000 + END.m * 100 + END.d;
const END_AT = () => new Date(END.y, END.m - 1, END.d, END.h, END.min).getTime();
const QUESTIONS = 7;
const ANSWER_MS = 25000;
const GRACE_MS = 1500;
const MAX_TRIES = 12;
const MAX_MONEY = 1_000_000_000;
const WINNER_BONUS = 2500;
const FILE = path.join(__dirname, '..', '..', 'data', 'cuckillion.json');

const pay = (e, amount) => { e.money = Math.max(0, Math.min(MAX_MONEY, Math.round((e.money || 0) + amount))); };
const cashFor = (score) => Math.min(2500, 250 + Math.round((score * 0.55) / 10) * 10);
const fail = (error, more = {}) => Object.assign(new Error(error), more);

class Cuckillion {
  constructor({ wallet, stats, manager = null, env = process.env }) {
    this.wallet = wallet;
    this.stats = stats;
    this.manager = manager;
    this.env = env;
    this.file = env.BULLIS_CUCK_FILE || FILE;
    this.runs = new Map();
    this.snap = null;
    this.cache = null;
    this.settled = false;
    this.timer = null;
    this.data = null;
  }

  async init() {
    const dir = path.join(__dirname, '..', '..', 'public', 'games', GID, 'engine');
    const load = (f) => import(pathToFileURL(path.join(dir, f)).href);
    const [L, G, V, E, R, M] = await Promise.all([load('levels.js'), load('guns.js'), load('vtypes.js'), load('events.js'), load('gear.js'), load('missions.js')]);
    this.data = { levels: L.LEVELS, guns: G.GUNS, verity: V.VTYPES, events: E.EVENTS, gear: R.GEAR, missions: M.MISSIONS };
    try { this.snap = JSON.parse(fs.readFileSync(this.file, 'utf8')); } catch { this.snap = null; }
    this.settle();
    this.timer = setInterval(() => this.settle(), 60_000);
    if (this.timer.unref) this.timer.unref();
    return this;
  }

  today() { return Advent.today(this.env); }

  phase() {
    const t = this.today();
    const n = t.y * 10000 + t.m * 100 + t.d;
    if (n < DAY_NUM) return 'before';
    if (n < END_NUM) return 'open';
    if (n === END_NUM) return Date.now() < END_AT() ? 'open' : 'closed';
    return 'closed';
  }

  window() { return { opensAt: new Date(DAY.y, DAY.m - 1, DAY.d).getTime(), closesAt: END_AT() }; }

  liveNames() {
    try { return this.stats.leaderboard(GID, 10).map((r) => r.name).filter(Boolean); } catch { return []; }
  }

  names() {
    if (this.phase() === 'before') return this.liveNames();
    if (this.snap && this.snap.day === DAY_KEY && Array.isArray(this.snap.names)) return this.snap.names;
    const names = this.liveNames();
    this.snap = { day: DAY_KEY, names };
    try {
      const tmp = `${this.file}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(this.snap));
      fs.renameSync(tmp, this.file);
    } catch (err) { console.warn('Cuckillion: could not save the leaderboard snapshot:', err.message); }
    return names;
  }

  questions() {
    const names = this.names();
    const key = JSON.stringify(names);
    if (!this.cache || this.cache.key !== key) this.cache = { key, list: bank.build({ ...this.data, players: names }) };
    return this.cache.list;
  }

  recOf(id) {
    const e = this.wallet.data.players[id];
    return (e && e.cuck && e.cuck[DAY_KEY]) || null;
  }

  rows() {
    const rows = [];
    for (const [id, e] of Object.entries(this.wallet.data.players)) {
      const r = e.cuck && e.cuck[DAY_KEY];
      if (e.cuckStaff || (r && r.staff)) continue;
      if (r && r.done) rows.push({ id, name: r.name || e.name || 'Player', score: r.score || 0, fin: r.fin || 0, n: r.n || '', won: Boolean(r.won) });
    }
    rows.sort((a, b) => b.score - a.score || a.fin - b.fin || (a.n < b.n ? -1 : 1));
    return rows;
  }

  board(limit = 10, id = null) {
    const rows = this.rows();
    const top = rows.slice(0, limit).map((r, i) => ({ rank: i + 1, name: r.name, score: r.score, won: r.won, you: r.id === id }));
    const at = id ? rows.findIndex((r) => r.id === id) : -1;
    return { top, total: rows.length, rank: at >= 0 ? at + 1 : null };
  }

  summary(r, id) {
    const q = this.questions();
    const rows = (r.a || []).map((a) => ({ prompt: (q[a.i] || {}).prompt || '', icon: (q[a.i] || {}).icon || '', said: a.t, label: a.l || '', pts: a.p, tier: a.p ? bank.tierOf(a.p).name : '' }));
    const b = this.board(10, id);
    return { score: r.score || 0, cash: r.cash || 0, bonus: r.bonus || 0, rows, rank: b.rank, total: b.total, won: Boolean(r.won) };
  }

  state(p) {
    const phase = this.phase();
    const out = { ok: true, phase, day: DAY_KEY, now: Date.now(), ...this.window(), questions: QUESTIONS, seconds: ANSWER_MS / 1000, account: p.account || null, staff: Boolean(p.staff) };
    const mine = this.recOf(p.id);
    if (mine && mine.done) out.result = this.summary(mine, p.id);
    else if (mine) out.started = true;
    out.board = this.board(10, p.id);
    if (phase === 'closed') {
      const first = this.rows()[0];
      out.winner = first ? { name: first.name, score: first.score } : null;
    }
    return out;
  }

  runOf(p, practice) {
    if (practice) return { run: this.runs.get(p.id) || null, save: () => {} };
    const r = this.recOf(p.id);
    return { run: r && !r.done ? r : null, save: () => this.wallet.save() };
  }

  present(run) {
    const q = this.questions()[run.q];
    if (!q) throw fail('That question has gone missing. Tell a staff member.');
    return { index: run.q, total: QUESTIONS, prompt: q.prompt, hint: q.hint, icon: q.icon, ms: Math.max(0, run.qAt + ANSWER_MS - Date.now()), seconds: ANSWER_MS / 1000 };
  }

  start(p, practice = false) {
    const phase = this.phase();
    const staff = Boolean(p.staff);
    if (practice && !staff) throw fail('Only staff can practise.');
    if (!practice) {
      if (!p.account) throw fail('Sign in to an account to play Cuckillion.', { guest: true });
      if (phase === 'before') throw fail('Cuckillion opens at midnight.');
      if (phase === 'closed') throw fail('Cuckillion has closed. Thanks for playing!');
    }
    let run;
    let fresh = false;
    if (practice) {
      run = { practice: true, q: 0, qAt: 0, wait: true, a: [], score: 0, done: false, n: crypto.randomBytes(4).toString('hex') };
      this.runs.set(p.id, run);
      fresh = true;
    } else {
      const have = this.recOf(p.id);
      if (have && have.done) throw fail('You have already played Cuckillion. One try each!', { result: this.summary(have, p.id) });
      run = have;
      if (!run) {
        const e = this.wallet.entry(p.id, p.name);
        run = { n: crypto.randomBytes(4).toString('hex'), at: Date.now(), name: String(p.name || 'Player').slice(0, 24), q: 0, qAt: 0, wait: true, a: [], score: 0, done: false };
        ((e.cuck ||= {}))[DAY_KEY] = run;
        this.wallet.saveNow();
        fresh = true;
      }
    }
    let notice = null;
    if (!fresh && !run.wait) {
      if (Date.now() > run.qAt + ANSWER_MS + GRACE_MS) {
        this.score(run, '', true);
        notice = 'The last question timed out while you were away.';
        this.wallet.save();
      } else return { ...this.present(run), resumed: true };
    }
    if (run.q >= QUESTIONS) return this.finish(p, run, practice, notice);
    run.wait = false;
    run.qAt = Date.now();
    this.wallet.save();
    return { ...this.present(run), notice };
  }

  score(run, text, late) {
    const q = this.questions()[run.q];
    const said = String(text == null ? '' : text).slice(0, 60);
    let hit = null;
    let miss = null;
    if (!late && said.trim()) {
      hit = bank.match(q.entries, said);
      if (!hit && q.decoys) { const d = bank.match(q.decoys, said); if (d) miss = d.note; }
    }
    const pts = hit ? hit.pts : 0;
    const tier = hit ? bank.tierOf(pts) : null;
    const a = { i: run.q, t: said.trim().slice(0, 40), l: hit ? hit.label : '', p: pts, ms: Math.max(0, Date.now() - run.qAt) };
    run.a.push(a);
    run.score = (run.score || 0) + pts;
    run.tries = 0;
    run.q += 1;
    run.wait = true;
    return { pts, label: hit ? hit.label : '', note: hit && hit.note ? hit.note : miss, tier: tier ? { rank: tier.rank, name: tier.name, text: tier.text } : null, said: a.t, late: Boolean(late), blank: !said.trim() && !late };
  }

  finish(p, run, practice, notice = null) {
    let cash = 0;
    if (!run.done) {
      run.done = true;
      run.fin = Date.now();
      if (!practice) {
        cash = cashFor(run.score);
        run.cash = cash;
        pay(this.wallet.entry(p.id, p.name), cash);
        this.wallet.saveNow();
        this.wallet.push(p.id, { why: 'cuckillion', quiet: true });
      }
    }
    const result = practice ? { score: run.score, cash: 0, bonus: 0, rows: run.a.map((a) => ({ prompt: (this.questions()[a.i] || {}).prompt || '', icon: (this.questions()[a.i] || {}).icon || '', said: a.t, label: a.l, pts: a.p, tier: a.p ? bank.tierOf(a.p).name : '' })), rank: null, total: this.rows().length, practice: true } : this.summary(run, p.id);
    return { final: result, notice };
  }

  retry(run, text) {
    const q = this.questions()[run.q];
    const said = String(text == null ? '' : text).slice(0, 60);
    if (!said.trim()) return 'Type an answer first!';
    if (bank.match(q.entries, said)) return null;
    const tries = (run.tries || 0) + 1;
    if (tries >= MAX_TRIES) return null;
    run.tries = tries;
    const d = q.decoys ? bank.match(q.decoys, said) : null;
    return (d && d.note) || 'Not on the list. Try another!';
  }

  answer(p, text, practice = false, final = false) {
    const { run } = this.runOf(p, practice);
    if (!run || run.wait) throw fail('There is no question waiting.');
    const late = Date.now() > run.qAt + ANSWER_MS + GRACE_MS;
    if (!late && !final) {
      const note = this.retry(run, text);
      if (note) {
        if (!practice) this.wallet.save();
        return { retry: true, note };
      }
    }
    const result = this.score(run, text, late);
    if (!practice) this.wallet.save();
    const done = run.q >= QUESTIONS;
    const out = { result, score: run.score, index: run.q - 1, total: QUESTIONS, last: done };
    if (done) Object.assign(out, this.finish(p, run, practice));
    return out;
  }

  next(p, practice = false) {
    const { run } = this.runOf(p, practice);
    if (!run) throw fail('Start the quiz first.');
    if (run.q >= QUESTIONS) return this.finish(p, run, practice);
    if (!run.wait) return { ...this.present(run), resumed: true };
    run.wait = false;
    run.qAt = Date.now();
    this.wallet.save();
    return this.present(run);
  }

  markStaff() {
    if (!this.manager || !this.manager.io) return false;
    let changed = false;
    for (const s of this.manager.io.sockets.sockets.values()) {
      const p = s.data && s.data.profile;
      if (!p || !p.id || !(p.staff || p.staffView)) continue;
      const e = this.wallet.data.players[p.id];
      if (!e) continue;
      if (!e.cuckStaff) { e.cuckStaff = true; changed = true; }
      const r = e.cuck && e.cuck[DAY_KEY];
      if (r && !r.staff) { r.staff = true; changed = true; }
    }
    if (changed) this.wallet.saveNow();
    return changed;
  }

  settle() {
    this.markStaff();
    if (this.settled || this.phase() !== 'closed' || !this.data) return;
    let had = false;
    for (const e of Object.values(this.wallet.data.players)) {
      const r = e.cuck && e.cuck[DAY_KEY];
      if (r && r.won) had = true;
    }
    if (had) { this.settled = true; return; }
    const first = this.rows()[0];
    if (!first) { this.settled = true; return; }
    const e = this.wallet.data.players[first.id];
    const r = e.cuck[DAY_KEY];
    r.won = true;
    r.bonus = WINNER_BONUS;
    pay(e, WINNER_BONUS);
    const mine = (((e.skins ||= {})[GID] ||= {}));
    if (!mine.crown) mine.crown = { id: 'crown', on: true, at: Date.now() };
    this.wallet.saveNow();
    this.settled = true;
    this.tell(first.id);
  }

  tell(id) {
    if (this.manager) {
      for (const s of this.manager.socketsFor(id)) {
        s.emit('cuck:won', { score: (this.recOf(id) || {}).score || 0, bonus: WINNER_BONUS });
        const room = this.manager.rooms.get(s.data.roomCode);
        if (room && room.game && room.gameId === GID && typeof room.game.skinChanged === 'function') room.game.skinChanged(id);
      }
    }
    this.wallet.push(id, { why: 'cuckillion', quiet: true });
  }

  attach(io, manager) {
    this.manager = manager;
    io.on('connection', (socket) => this.wire(socket));
  }

  wire(socket) {
    const ack = (cb, v) => typeof cb === 'function' && cb(v);
    const hits = [];
    const calm = () => {
      const now = Date.now();
      while (hits.length && now - hits[0] > 10_000) hits.shift();
      hits.push(now);
      return hits.length <= 40;
    };
    const guard = (cb, fn) => {
      const locked = this.manager && this.manager.updateRequired();
      if (locked) return ack(cb, locked);
      const p = socket.data.profile;
      if (!p) return ack(cb, { ok: false, error: 'Say hello first.' });
      if (!calm()) return ack(cb, { ok: false, error: 'Slow down a little.' });
      try {
        this.settle();
        ack(cb, { ok: true, ...fn(p) });
      } catch (err) {
        ack(cb, { ok: false, error: err.message, guest: err.guest || undefined, result: err.result || undefined });
      }
      return null;
    };
    socket.on('cuck:get', (_d, cb) => guard(cb, (p) => this.state(p)));
    socket.on('cuck:start', (d, cb) => guard(cb, (p) => this.start(p, Boolean(d && d.practice))));
    socket.on('cuck:answer', (d, cb) => guard(cb, (p) => this.answer(p, d && d.text, Boolean(d && d.practice), Boolean(d && d.final))));
    socket.on('cuck:next', (d, cb) => guard(cb, (p) => this.next(p, Boolean(d && d.practice))));
  }
}

function mergeCuck(base, L, R, out) {
  const years = new Set([...Object.keys(L.cuck || {}), ...Object.keys(R.cuck || {})]);
  if (!years.size) return out;
  const merged = {};
  let back = 0;
  for (const d of years) {
    const a = (L.cuck || {})[d];
    const c = (R.cuck || {})[d];
    const b = base && base.cuck && base.cuck[d];
    let win = a || c;
    if (a && c && a.n !== c.n) {
      win = a.at < c.at || (a.at === c.at && a.n < c.n) ? a : c;
      const lose = win === a ? c : a;
      if (!b || (b.n !== a.n && b.n !== c.n)) back += (lose.cash || 0) + (lose.bonus || 0);
    } else if (a && c) {
      win = a.done && c.done ? Object.assign({}, a.fin <= c.fin ? a : c, { won: Boolean(a.won || c.won) }) : c.done ? c : a;
    }
    merged[d] = (a && a.staff) || (c && c.staff) ? { ...win, staff: true } : win;
  }
  out.cuck = merged;
  if (back) out.money = Math.max(0, (out.money || 0) - back);
  return out;
}

module.exports = Cuckillion;
module.exports.mergeCuck = mergeCuck;
module.exports.DAY_KEY = DAY_KEY;
module.exports.cashFor = cashFor;
