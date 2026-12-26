'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const FILE = process.env.BULLIS_CASINO_FILE || path.join(__dirname, '..', '..', 'data', 'casino.json');
const LOBBY = 'lobby';
const BETS = [10, 50, 250];
const MACHINES = [{ x: -7.3, z: 7.6 }, { x: -6.35, z: 7.6 }];
const CASHBOX = { x: -8.15, z: 7.75 };
const REACH = 2.2;
const SPIN_MS = 1200;
const SYMBOLS = ['cherry', 'lemon', 'bell', 'star', 'seven', 'diamond'];
const PAYS = [
  { sym: 'diamond', x: 50, p: 0.002 },
  { sym: 'seven', x: 20, p: 0.006 },
  { sym: 'star', x: 10, p: 0.012 },
  { sym: 'bell', x: 5, p: 0.03 },
  { sym: 'lemon', x: 3, p: 0.05 },
  { sym: 'cherry', x: 2, p: 0.08 },
  { sym: 'cherry', x: 1, p: 0.1, pair: true },
];
const RTP = PAYS.reduce((s, r) => s + r.x * r.p, 0);

function bucket(holder, key, max, windowMs) {
  const now = Date.now();
  const b = (holder[key] ||= { start: now, count: 0 });
  if (now - b.start >= windowMs) { b.start = now; b.count = 0; }
  b.count += 1;
  return b.count <= max;
}

function roll() {
  const u = crypto.randomInt(0, 1_000_000) / 1_000_000;
  let acc = 0;
  for (const r of PAYS) {
    acc += r.p;
    if (u < acc) {
      const i = SYMBOLS.indexOf(r.sym);
      if (!r.pair) return { reels: [i, i, i], x: r.x };
      let k = crypto.randomInt(0, SYMBOLS.length);
      while (k === i) k = crypto.randomInt(0, SYMBOLS.length);
      return { reels: [i, i, k], x: r.x };
    }
  }
  const c = SYMBOLS.indexOf('cherry');
  for (;;) {
    const reels = [0, 1, 2].map(() => crypto.randomInt(0, SYMBOLS.length));
    if (reels[0] === reels[1] && reels[1] === reels[2]) continue;
    if (reels[0] === c && reels[1] === c) continue;
    return { reels, x: 0 };
  }
}

class Casino {
  constructor({ io, manager, wallet, file = FILE }) {
    Object.assign(this, { io, manager, wallet, file });
    this.data = { house: 0, bets: 0, wins: 0, spins: 0, paid: 0, collects: [] };
    this.load();
    this.busy = new Map();
    io.on('connection', (socket) => this.wire(socket));
  }

  load() {
    try {
      if (fs.existsSync(this.file)) {
        const d = JSON.parse(fs.readFileSync(this.file, 'utf8'));
        if (d && typeof d === 'object') this.data = { ...this.data, ...d, house: Math.max(0, Math.round(Number(d.house) || 0)) };
      }
    } catch (err) {
      console.warn(`Could not read the casino file: ${err.message}`);
    }
  }

  saveNow() {
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    const tmp = `${this.file}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(this.data, null, 2));
    fs.renameSync(tmp, this.file);
  }

  hub() { return this.manager.hub || null; }

  member(socket) {
    const hub = this.hub();
    return (hub && hub.members.get(socket.id)) || null;
  }

  isDev(socket) { return socket.data.developer === true && this.manager.isDeveloper(socket); }

  near(m, at) { return Boolean(m && m.space === LOBBY && Math.hypot(m.x - at.x, m.z - at.z) <= REACH); }

  state(socket) {
    const out = { bets: BETS, rtp: Math.round(RTP * 1000) / 1000 };
    if (this.isDev(socket)) out.house = this.data.house;
    return { ok: true, ...out };
  }

  spin(socket, d) {
    const p = socket.data.profile;
    if (!p || !(p.account || p.staff)) return { ok: false, error: 'Sign in to an account to play the slots.' };
    const bet = Number(d.bet);
    if (!BETS.includes(bet)) return { ok: false, error: 'Bets are $10, $50 or $250.' };
    const mi = Number(d.m);
    const mach = Number.isInteger(mi) ? MACHINES[mi] : null;
    if (!mach) return { ok: false, error: 'That isn\'t a machine.' };
    const m = this.member(socket);
    if (!this.near(m, mach)) return { ok: false, error: 'Walk up to the machine first.' };
    const now = Date.now();
    if (now - (this.busy.get(p.id) || 0) < SPIN_MS) return { ok: false, error: 'Wait for the reels to stop.' };
    const e = this.wallet.entry(p.id, p.name);
    if (!e) return { ok: false, error: 'You have no account here.' };
    if (e.money < bet) return { ok: false, error: `You need $${bet - e.money} more.` };
    this.busy.set(p.id, now);
    const r = roll();
    const win = bet * r.x;
    this.wallet.add(p.id, win - bet);
    this.data.house = Math.max(0, this.data.house + bet - win);
    this.data.bets += bet; this.data.wins += win; this.data.spins += 1;
    this.saveNow();
    this.wallet.push(p.id);
    this.io.to(`hub:${LOBBY}`).emit('hub:fx', { id: m.id, k: 'slt.spin', d: { m: mi, r: r.reels, w: win, b: bet } });
    this.tellDevs();
    return { ok: true, reels: r.reels, win, bet, money: e.money };
  }

  collect(socket) {
    const p = socket.data.profile;
    if (!p || !this.isDev(socket)) return { ok: false, error: 'Only a Developer can open the cash box.' };
    if (!(p.account || p.staff)) return { ok: false, error: 'Sign in to an account first.' };
    const m = this.member(socket);
    if (!this.near(m, CASHBOX)) return { ok: false, error: 'Walk up to the cash box first.' };
    const amount = this.data.house;
    if (!(amount > 0)) return { ok: true, amount: 0 };
    this.data.house = 0;
    this.data.paid += amount;
    this.data.collects = [...(this.data.collects || []).slice(-49), { by: p.id, n: amount, at: Date.now() }];
    this.saveNow();
    this.wallet.add(p.id, amount, p.name);
    this.wallet.saveNow();
    this.wallet.push(p.id);
    this.io.to(`hub:${LOBBY}`).emit('hub:fx', { id: m.id, k: 'slt.cash', d: { n: amount } });
    this.tellDevs();
    return { ok: true, amount };
  }

  tellDevs() {
    const hub = this.hub();
    if (!hub) return;
    for (const m of hub.members.values()) if (m.space === LOBBY && m.socket && this.isDev(m.socket)) m.socket.emit('slot:house', { house: this.data.house });
  }

  wire(socket) {
    const ack = (cb, v) => typeof cb === 'function' && cb(v);
    const rates = {};
    const on = (event, max, windowMs, fn) => socket.on(event, (data, cb) => {
      const no = this.manager.updateRequired();
      if (no) return ack(cb, no);
      if (!bucket(rates, event, max, windowMs)) return ack(cb, { ok: false, error: 'Slow down.' });
      try { return ack(cb, fn(data && typeof data === 'object' ? data : {})); } catch { return ack(cb, { ok: false, error: 'That didn\'t work.' }); }
    });
    on('slot:state', 10, 10_000, () => this.state(socket));
    on('slot:spin', 30, 60_000, (d) => this.spin(socket, d));
    on('slot:collect', 4, 10_000, () => this.collect(socket));
  }
}

Casino.BETS = BETS;
Casino.MACHINES = MACHINES;
Casino.CASHBOX = CASHBOX;
Casino.SYMBOLS = SYMBOLS;
Casino.PAYS = PAYS;
Casino.RTP = RTP;
Casino.roll = roll;

module.exports = Casino;
