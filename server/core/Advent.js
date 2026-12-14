'use strict';

// The Christmas advent calendar: 12 doors, December 14 to 25, one gift a door a year for each account. The server's own
// date decides what's open; the server picks and pays; the browsers only show it (public/js/views/adventCalendar.js).
// What a door gave is kept in the player's wallet entry: advent[year][door] = { at, n, kind, amount | node | gun }. A
// door already there is never paid again (a second click, another tab, a reconnect). The gifts: advent-gifts.js.
//
// Socket API (signed in to an account): advent:get → the calendar; advent:open { door } → { gift, already }. Pushes
// `advent` (the calendar) to every tab of a player who opens one.
//
// Two servers sharing accounts (core/CloudSync.js): mergeAdvent below makes a door opened on both pay once.

const crypto = require('crypto');
const path = require('path');
const { pathToFileURL } = require('url');
const GIFTS = require('./advent-gifts');

const GID = 'runfromverity';
const FIRST_DAY = 14; // (December: door 1)
const DOORS = 12;
const MAX_MONEY = 1_000_000_000;

/**
 * Today, by the server's own clock: { y, m, d }. Tests only: BULLIS_ADVENT_DATE=2026-12-20, honoured only while the
 * wallet and accounts files are overridden too (never on the real data).
 */
function today(env = process.env, now = new Date()) {
  const o = env.BULLIS_ADVENT_DATE;
  const m = o && env.BULLIS_WALLET_FILE && env.BULLIS_ACCOUNTS_FILE ? /^(\d{4})-(\d\d)-(\d\d)$/.exec(o) : null;
  if (m) return { y: Number(m[1]), m: Number(m[2]), d: Number(m[3]) };
  return { y: now.getFullYear(), m: now.getMonth() + 1, d: now.getDate() };
}
const isOpen = (t) => t.m === 12 && t.d >= FIRST_DAY; // (till the 31st)
const dayOfDoor = (door) => FIRST_DAY - 1 + door;

/** A number from a string (the same on every server: two linked ones pick the same upgrade for a door). */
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

  // -------------------------------------------------------------- showing it
  /** A door's record, as the player sees it. */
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
    return out;
  }

  skinOf(id, gun) {
    const e = this.wallet.data.players[id];
    return (e && e.skins && e.skins[GID] && e.skins[GID][gun]) || null;
  }

  /**
   * The calendar for one player (account: their username, or null: a guest, who can look but not open). Nothing about
   * what's behind a door that hasn't been opened.
   */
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
      else door.status = 'locked';
      doors.push(door);
    }
    return { open: isOpen(t), year: t.y, date: `${t.y}-${String(t.m).padStart(2, '0')}-${String(t.d).padStart(2, '0')}`, account: account || null, doors, waiting };
  }

  // -------------------------------------------------------------- opening
  /**
   * The upgrade a door gives them: a node of the tree they don't own, priced about `value`, with everything it needs
   * already theirs (never staff-only, never a season's, never a gun that's being reworked). null: none fits.
   */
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

  /**
   * Open a door (all in one go: nothing can happen between the check and the record). Returns { gift, already }; throws
   * what to tell them.
   */
  open(id, door, staff = false) {
    const t = this.today();
    const g = Number.isInteger(door) ? GIFTS[door] : null;
    if (!g) throw new Error('There\'s no such door.');
    if (!isOpen(t)) throw new Error('The advent calendar is closed. It opens on December 14.');
    const w = this.wallet;
    const e = w.entry(id);
    const had = e.advent && e.advent[t.y] && e.advent[t.y][door];
    if (had) return { gift: this.shown(id, had, staff), already: true };
    if (g.kind === 'reserved') throw new Error('Something big is coming behind that one…');
    const day = dayOfDoor(door);
    if (t.d < day) throw new Error(`Door ${door} opens on December ${day}.`);
    const give = Advent.GIVE[g.kind];
    if (!give) throw new Error('That door is stuck. Tell a staff member.');
    const rec = { at: Date.now(), n: crypto.randomBytes(4).toString('hex'), ...give.call(this, id, e, g, { year: t.y, door }) };
    (((e.advent ||= {})[t.y] ||= {}))[door] = rec;
    w.saveNow();
    return { gift: this.shown(id, rec, staff), already: false };
  }

  // -------------------------------------------------------------- sockets
  attach(io, manager) {
    this.manager = manager;
    io.on('connection', (socket) => this.wire(socket));
  }

  wire(socket) {
    const ack = (cb, v) => typeof cb === 'function' && cb(v);
    const who = () => socket.data.profile;
    socket.on('advent:get', (_d, cb) => {
      const p = who();
      if (!p) return ack(cb, { ok: false, error: 'Say hello first.' });
      ack(cb, { ok: true, ...this.state(p.id, p.account || null, p.staff) });
    });
    socket.on('advent:open', (data, cb) => {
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

  /** A door's been opened: every tab of theirs hears, and a round of theirs picks up a new skin. */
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

/** Money into an account (inside open: saved with the record). */
const pay = (e, amount) => { e.money = Math.max(0, Math.min(MAX_MONEY, Math.round((e.money || 0) + amount))); };

/** What each kind of gift does: (id, entry, gift, { year, door }) → the record of what was given. */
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
    (((e.skins ||= {})[GID] ||= {}))[g.gun] = { id: s.id, on: true, at: now }; // (put on straight away; taken off in the calendar or the Gunsmith)
    return { kind: 'skin', gun: g.gun };
  },
};

// ---------------------------------------------------------------- two linked servers (core/CloudMerge.js)
/**
 * Merging two servers' copies of an account (base: what they last agreed on, or null: never). Opened doors are a union.
 * A door both opened while apart counts once: the earlier opening stays, and the other's gift comes back off (its money,
 * unless this is the first sync, when the money wasn't added up anyway; its upgrade, unless they have it some other
 * way). Skins: every one either has; on or off: the latest change. out: the merged wallet entry, changed here.
 */
function mergeAdvent(base, L, R, out) {
  const B = base || {};
  const first = !base;
  const years = new Set([...Object.keys(L.advent || {}), ...Object.keys(R.advent || {})]);
  const merged = {};
  let back = 0;
  const lost = [];
  const kept = new Set();
  for (const y of years) {
    const l = (L.advent || {})[y] || {}; const r = (R.advent || {})[y] || {}; const b = (B.advent && B.advent[y]) || {};
    merged[y] = {};
    for (const d of new Set([...Object.keys(l), ...Object.keys(r)])) {
      const a = l[d]; const c = r[d];
      let win = a || c;
      if (a && c && a.n !== c.n) {
        win = a.at < c.at || (a.at === c.at && a.n < c.n) ? a : c;
        const lose = win === a ? c : a;
        // (only an opening neither side had at the last sync was paid on top of the other)
        if (!b[d] || (b[d].n !== a.n && b[d].n !== c.n)) {
          if (lose.kind === 'money' && !first) back += lose.amount || 0;
          if (lose.kind === 'upgrade') lost.push(lose.node);
        }
      }
      merged[y][d] = win;
      if (win.kind === 'upgrade') kept.add(win.node);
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
    out.skins = skins;
  }
  return out;
}

module.exports = Advent;
module.exports.today = today;
module.exports.mergeAdvent = mergeAdvent;
module.exports.DOORS = DOORS;
module.exports.GIFTS = GIFTS;
