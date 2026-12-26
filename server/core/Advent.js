'use strict';

const crypto = require('crypto');
const path = require('path');
const { pathToFileURL } = require('url');
const GIFTS = require('./advent-gifts');

const GID = 'runfromverity';
const FIRST_DAY = 14;
const DOORS = 12;
const MAX_MONEY = 1_000_000_000;

function today(env = process.env, now = new Date()) {
  const o = env.BULLIS_ADVENT_DATE;
  const m = o && env.BULLIS_WALLET_FILE && env.BULLIS_ACCOUNTS_FILE ? /^(\d{4})-(\d\d)-(\d\d)$/.exec(o) : null;
  if (m) return { y: Number(m[1]), m: Number(m[2]), d: Number(m[3]) };
  return { y: now.getFullYear(), m: now.getMonth() + 1, d: now.getDate() };
}
const isOpen = (t) => t.m === 12 && t.d >= FIRST_DAY;
const dayOfDoor = (door) => FIRST_DAY - 1 + door;

const seed = (s) => crypto.createHash('sha1').update(s).digest().readUInt32BE(0);

class Advent {
  constructor({ wallet, manager = null, env = process.env }) {
    this.wallet = wallet;
    this.manager = manager;
    this.env = env;
    this.TR = null; this.SK = null;
  }

  async init() {
    const dir = path.join(__dirname, '..', '..', 'public', 'games', GID, 'engine');
    this.TR = await import(pathToFileURL(path.join(dir, 'tree.js')).href);
    this.SK = await import(pathToFileURL(path.join(dir, 'skins.js')).href);
    return this;
  }

  today() { return today(this.env); }

  shown(id, rec, staff = false) {
    const out = { kind: rec.kind };
    if (rec.kind === 'money') { out.amount = rec.amount; if (rec.instead) out.instead = rec.instead; }
    if (rec.kind === 'upgrade') {
      const n = this.TR.NODE[rec.node];
      Object.assign(out, { node: rec.node, name: n ? n.name : rec.node, icon: n ? n.icon : '🧬', desc: n ? n.desc : '', branch: n && this.TR.BRANCHES[n.branch] ? this.TR.BRANCHES[n.branch].name : '', price: n ? n.price : 0 });
    }
    if (rec.kind === 'skin') {
      const s = this.SK.SKINS[rec.gun]; const mine = this.skinOf(id, rec.gun);
      Object.assign(out, { gun: rec.gun, name: s ? s.name : rec.gun, icon: s ? s.icon : '🎁', gunName: s ? s.gunName : rec.gun, desc: s ? s.desc : '', on: Boolean(mine && mine.on), hasGun: this.wallet.owns(id, GID, rec.gun, staff) });
    }
    if (rec.kind === 'wear') {
      const w = this.SK.WEARS[rec.item]; const mine = this.skinOf(id, rec.item);
      Object.assign(out, { item: rec.item, name: w ? w.name : rec.item, icon: w ? w.icon : '🎁', role: w ? w.role : '', desc: w ? w.desc : '', on: Boolean(mine && mine.on) });
    }
    if (rec.kind === 'ability') {
      const n = this.TR.SEASON_NODE[rec.item];
      Object.assign(out, { item: rec.item, name: n ? n.name : rec.item, icon: n ? n.icon : '🎁', desc: n ? n.desc : '', total: rec.n || 0, on: this.wallet.equipped(id, GID, 'ability') === rec.item });
    }
    return out;
  }

  skinOf(id, gun) {
    const e = this.wallet.data.players[id];
    return (e && e.skins && e.skins[GID] && e.skins[GID][gun]) || null;
  }

  state(id, account, staff = false) {
    const t = this.today();
    const e = account && id ? this.wallet.data.players[id] : null;
    const got = (e && e.advent && e.advent[t.y]) || {};
    const doors = [];
    let waiting = 0;
    for (let n = 1; n <= DOORS; n++) {
      const g = GIFTS[n]; const day = dayOfDoor(n);
      const door = { n, day };
      if (got[n]) { door.status = 'opened'; door.gift = this.shown(id, got[n], staff); }
      else if (!g || g.kind === 'reserved') door.status = 'reserved';
      else if (isOpen(t) && t.d >= day) { door.status = 'ready'; if (account) waiting++; }
      else if (staff) door.status = 'ready';
      else door.status = 'locked';
      doors.push(door);
    }
    return { open: staff || isOpen(t), year: t.y, date: `${t.y}-${String(t.m).padStart(2, '0')}-${String(t.d).padStart(2, '0')}`, account: account || null, doors, waiting };
  }

  pickNode(id, year, door, value) {
    const TR = this.TR;
    const e = this.wallet.data.players[id];
    const owned = new Set((e && e.owned && e.owned[GID]) || []);
    const all = TR.NODES.filter((n) => !n.staffOnly && n.price > 0 && !n.link && TR.canBuy(n.id, owned) && !TR.offGunOf(n.id) && this.wallet.item(GID, n.id));
    for (const [lo, hi] of [[0.6, 1.4], [0.35, 1.8]]) {
      const some = all.filter((n) => n.price >= value * lo && n.price <= value * hi).sort((a, b) => (a.id < b.id ? -1 : 1));
      if (some.length) return some[seed(`${id}:${year}:${door}`) % some.length].id;
    }
    return null;
  }

  open(id, door, staff = false) {
    const t = this.today();
    const g = Number.isInteger(door) ? GIFTS[door] : null;
    if (!g) throw new Error('There\'s no such door.');
    if (!staff && !isOpen(t)) throw new Error('The advent calendar is closed. It opens on December 14.');
    const w = this.wallet;
    const e = w.entry(id);
    const had = e.advent && e.advent[t.y] && e.advent[t.y][door];
    if (had) return { gift: this.shown(id, had, staff), already: true };
    if (g.kind === 'reserved') throw new Error('Something big is coming behind that one…');
    const day = dayOfDoor(door);
    if (!staff && t.d < day) throw new Error(`Door ${door} opens on December ${day}.`);
    const give = Advent.GIVE[g.kind];
    if (!give) throw new Error('That door is stuck. Tell a staff member.');
    const rec = { at: Date.now(), n: crypto.randomBytes(4).toString('hex'), ...give.call(this, id, e, g, { year: t.y, door }) };
    (((e.advent ||= {})[t.y] ||= {}))[door] = rec;
    w.saveNow();
    return { gift: this.shown(id, rec, staff), already: false };
  }

  attach(io, manager) {
    this.manager = manager;
    io.on('connection', (socket) => this.wire(socket));
  }

  wire(socket) {
    const ack = (cb, v) => typeof cb === 'function' && cb(v);
    const who = () => socket.data.profile;
    const locked = () => this.manager && this.manager.updateRequired();
    socket.on('advent:get', (_d, cb) => {
      if (locked()) return ack(cb, locked());
      const p = who();
      if (!p) return ack(cb, { ok: false, error: 'Say hello first.' });
      ack(cb, { ok: true, ...this.state(p.id, p.account || null, p.staff) });
    });
    socket.on('advent:open', (data, cb) => {
      if (locked()) return ack(cb, locked());
      const p = who();
      if (!p) return ack(cb, { ok: false, error: 'Say hello first.' });
      if (!p.account) return ack(cb, { ok: false, guest: true, error: 'Sign in to an account to open the doors.' });
      try {
        const r = this.open(p.id, Number(data && data.door), p.staff);
        ack(cb, { ok: true, ...r, calendar: this.state(p.id, p.account, p.staff) });
        if (!r.already) this.tell(p.id);
      } catch (err) {
        ack(cb, { ok: false, error: err.message });
      }
    });
  }

  tell(id) {
    if (!this.manager) return;
    for (const s of this.manager.socketsFor(id)) {
      const p = s.data.profile;
      if (!p) continue;
      s.emit('advent', this.state(id, p.account || null, p.staff));
      const room = this.manager.rooms.get(s.data.roomCode);
      if (room && room.game && room.gameId === GID && typeof room.game.skinChanged === 'function') room.game.skinChanged(id);
    }
    this.wallet.push(id, { why: 'advent', quiet: true });
  }
}

const pay = (e, amount) => { e.money = Math.max(0, Math.min(MAX_MONEY, Math.round((e.money || 0) + amount))); };

Advent.GIVE = {
  money(id, e, g) { pay(e, g.amount); return { kind: 'money', amount: g.amount }; },
  upgrade(id, e, g, { year, door }) {
    const node = this.pickNode(id, year, door, g.value);
    if (!node) { pay(e, g.value); return { kind: 'money', amount: g.value, instead: 'upgrade' }; }
    this.wallet.grant(id, GID, node);
    return { kind: 'upgrade', node };
  },
  skin(id, e, g) {
    if (this.skinOf(id, g.gun)) { pay(e, g.or || 0); return { kind: 'money', amount: g.or || 0, instead: 'skin' }; }
    const s = this.SK.SKINS[g.gun];
    const now = Date.now();
    (((e.skins ||= {})[GID] ||= {}))[g.gun] = { id: s.id, on: true, at: now };
    return { kind: 'skin', gun: g.gun };
  },
  wear(id, e, g) {
    if (this.skinOf(id, g.item)) { pay(e, g.or || 0); return { kind: 'money', amount: g.or || 0, instead: 'wear' }; }
    (((e.skins ||= {})[GID] ||= {}))[g.item] = { id: g.item, on: true, at: Date.now() };
    return { kind: 'wear', item: g.item };
  },
  ability(id, e, g) {
    if (((e.owned && e.owned[GID]) || []).includes(g.item)) { pay(e, g.or || 0); return { kind: 'money', amount: g.or || 0, instead: 'ability' }; }
    this.wallet.grant(id, GID, g.item);
    return { kind: 'ability', item: g.item, n: g.n };
  },
};


function mergeAdvent(base, L, R, out) {
  const B = base || {};
  const first = !base;
  const years = new Set([...Object.keys(L.advent || {}), ...Object.keys(R.advent || {})]);
  const merged = {};
  let back = 0;
  const lost = [];
  const kept = new Set();
  const gone = [];
  const worn = new Set();
  for (const y of years) {
    const l = (L.advent || {})[y] || {}; const r = (R.advent || {})[y] || {}; const b = (B.advent && B.advent[y]) || {};
    merged[y] = {};
    for (const d of new Set([...Object.keys(l), ...Object.keys(r)])) {
      const a = l[d]; const c = r[d];
      let win = a || c;
      if (a && c && a.n !== c.n) {
        win = a.at < c.at || (a.at === c.at && a.n < c.n) ? a : c;
        const lose = win === a ? c : a;
        if (!b[d] || (b[d].n !== a.n && b[d].n !== c.n)) {
          if (lose.kind === 'money' && !first) back += lose.amount || 0;
          if (lose.kind === 'upgrade') lost.push(lose.node);
          if (lose.kind === 'wear') gone.push({ item: lose.item, by: win === a ? L : R });
        }
      }
      merged[y][d] = win;
      if (win.kind === 'upgrade') kept.add(win.node);
      if (win.kind === 'wear') worn.add(win.item);
    }
  }
  if (years.size) out.advent = merged;
  if (back) out.money = Math.max(0, (out.money || 0) - back);
  if (lost.length && out.owned && out.owned[GID]) {
    const had = new Set((B.owned && B.owned[GID]) || []);
    const bought = out.buys || {};
    const drop = new Set(lost.filter((n) => !kept.has(n) && !had.has(n) && !bought[`${GID}:${n}`]));
    if (drop.size) out.owned = { ...out.owned, [GID]: out.owned[GID].filter((n) => !drop.has(n)) };
  }
  if (L.skins || R.skins) {
    const skins = {};
    for (const side of [R.skins, L.skins]) {
      for (const [game, guns] of Object.entries(side || {})) {
        for (const [gun, s] of Object.entries(guns || {})) {
          const have = (skins[game] ||= {})[gun];
          if (!have || (s.at || 0) > (have.at || 0)) skins[game][gun] = s;
        }
      }
    }
    for (const { item, by } of gone) {
      const has = (w) => Boolean(w && w.skins && w.skins[GID] && w.skins[GID][item]);
      if (!worn.has(item) && !has(by) && !has(base) && skins[GID]) delete skins[GID][item];
    }
    out.skins = skins;
  }
  return out;
}

module.exports = Advent;
module.exports.today = today;
module.exports.mergeAdvent = mergeAdvent;
module.exports.DOORS = DOORS;
module.exports.GIFTS = GIFTS;
