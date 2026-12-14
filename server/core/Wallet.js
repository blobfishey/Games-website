'use strict';

const fs = require('fs');
const path = require('path');

// Override with BULLIS_WALLET_FILE (e.g. to keep test runs out of everyone's real money).
const WALLET_FILE = process.env.BULLIS_WALLET_FILE || path.join(__dirname, '..', '..', 'data', 'wallets.json');
const START_MONEY = 100;
/** Where an item is equipped: the game's main slot, or one of its others ('runfromverity:verity'). */
const slotKey = (gameId, slot) => (slot ? `${gameId}:${slot}` : gameId);
const MAX_MONEY = 1_000_000_000;
/** A file name's worth of now: 2026-11-13T15-02-33Z. */
const stamp = () => new Date().toISOString().replace(/\.\d+Z$/, 'Z').replace(/:/g, '-');

/**
 * Money in everyone's account, and what they've bought with it. Keyed by player id (the browser's profile, or the
 * Google account), like the leaderboard. Every finished round pays a little (a game can pay more, and differently,
 * with results.playerMoney); games sell things with `static meta.shop = { items: [{ id, name, icon, price,
 * staffOnly, slot?, requires? }] }`. Staff own everything, and can hand out money and items (see the Run from Verity
 * staff tools). An item with a `slot` is equipped in that slot of the game (equip['<game>:<slot>']) instead of the
 * game's main one (Run from Verity: your gun, and which Verity you are); `requires`: the items you have to own first
 * (one id, or a list: all of them; Run from Verity's upgrade tree: engine/tree.js); `upgrade`: always on once it's
 * yours (never equipped).
 *
 * When a game changes what it sells, everyone's account moves on once (migrate: the game's static walletMigration,
 * the version it got to kept in the file as versions[game], a dated backup of the whole file made first).
 *
 * Socket API (the player's own account): wallet:get, wallet:buy { gameId, item }, wallet:equip { gameId, item },
 * wallet:seen { key } (a note read: notes are things a move told them, e.g. money paid back), wallet:mission
 * { gameId, action, id } (the game's missions: its static onMission), wallet:gunsmith { gameId, action, gun, slot, part,
 * kit } (the game's gun parts: its static onGunsmith; an item with `part` is bought there and fitted per gun, kept in
 * `attachments[gameId][gun]`, never equipped with wallet:equip). Pushes `wallet` { wallet, earned?, why?, title?,
 * quiet? } to every tab of a player whose account changes (why 'mission': a mission paid; quiet: the game shows it).
 *
 * Games can keep per-account data here: `missions[gameId]` (Run from Verity's missions), set up when an account is
 * first seen (a game's static walletSeen).
 */
class Wallet {
  /** file: the wallet file (default BULLIS_WALLET_FILE, else data/wallets.json): tests pass a temp one. */
  constructor({ registry, file = null }) {
    this.registry = registry;
    this.file = file || WALLET_FILE;
    this.data = { players: {} };
    this._saveTimer = null;
    this.manager = null;
    this.linked = false; // (cloud-linked accounts, core/CloudSync.js: note when settings change and what's paid)
    this.fromFile = false; // (read from a file that was there: a move has something to move)
    this.unreadable = false; // (a file was there but couldn't be read: copied aside, and nothing moves)
    this.load();
    this.migrate();
  }

  load() {
    try {
      if (fs.existsSync(this.file)) {
        this.data = JSON.parse(fs.readFileSync(this.file, 'utf8'));
        this.data.players = this.data.players || {};
        this.fromFile = true;
      }
    } catch (err) {
      this.unreadable = true;
      this.data = { players: {} };
      // (keep what was there before anything writes over it)
      let aside = null;
      try { aside = this.backupPath('unreadable'); fs.copyFileSync(this.file, aside, fs.constants.COPYFILE_EXCL); } catch { aside = null; }
      console.warn(`Could not read the wallet file, starting fresh: ${err.message}${aside ? ` (the old file is kept as ${aside})` : ''}`);
    }
  }

  /** Where a copy of the wallet file goes: next to it, dated (why: what it's for). */
  backupPath(why) {
    const dir = path.dirname(this.file); const base = path.basename(this.file).replace(/\.json$/i, '');
    return path.join(dir, `${base}.backup-${stamp()}-${why}.json`);
  }

  /**
   * Move everyone's accounts on, once per change: a game with `static walletMigration = { version, why, run(data,
   * ctx) }` whose version is newer than the one kept in the file (versions[gameId]; none is 1). The whole file is
   * copied to a dated backup next to it first (never over an existing file); if that can't be done, nothing changes and
   * it tries again next start (ctx: { gameId, from, backup, dir: the file's folder }). Each move runs on a copy of everything, and only a move that finished is kept (one that
   * throws leaves the accounts as they were). A new file (nothing in it yet) only gets the versions. run returns a
   * report (kept in the file's `migrations` list, and printed).
   */
  migrate() {
    const games = this.registry && this.registry.games instanceof Map ? [...this.registry.games.values()] : [];
    const versions = this.data.versions || {};
    const todo = games.filter((G) => G.walletMigration && (versions[G.meta.id] || 1) < G.walletMigration.version);
    if (!todo.length || this.unreadable) return;
    if (!this.fromFile) {
      this.data.versions = { ...versions };
      for (const G of todo) this.data.versions[G.meta.id] = G.walletMigration.version;
      return;
    }
    let backup;
    try {
      backup = this.backupPath(`before-${todo.map((G) => G.walletMigration.why || G.meta.id).join('-')}`);
      fs.copyFileSync(this.file, backup, fs.constants.COPYFILE_EXCL);
      if (fs.statSync(backup).size !== fs.statSync(this.file).size) throw new Error('the copy came out a different size');
    } catch (err) {
      console.warn(`💾 Wallets: couldn't make a backup (${err.message}), so nothing was moved. It tries again next start.`);
      return;
    }
    const data = JSON.parse(JSON.stringify(this.data));
    data.versions = { ...versions };
    const done = [];
    for (const G of todo) {
      const id = G.meta.id; const M = G.walletMigration;
      try {
        const report = M.run(data, { gameId: id, from: data.versions[id] || 1, backup: path.basename(backup), dir: path.dirname(this.file) }) || {};
        data.versions[id] = M.version;
        (data.migrations ||= []).push({ game: id, version: M.version, at: Date.now(), backup: path.basename(backup), ...report });
        done.push({ G, report });
      } catch (err) {
        console.warn(`💾 Wallets: moving ${G.meta.name} on failed (${err.message}). Nothing was changed; it tries again next start. Backup: ${backup}`);
        return;
      }
    }
    this.data = data;
    this.saveNow();
    for (const { G, report } of done) console.log(`💾 Wallets: ${G.meta.name} moved on to version ${G.walletMigration.version}${report.text ? `: ${report.text}` : ''}. Backup of the file from before: ${backup}`);
  }

  save() {
    clearTimeout(this._saveTimer);
    this._saveTimer = setTimeout(() => this.saveNow(), 400);
  }

  /** Straight to disk (a staff rename shouldn't wait: the server could be stopped a moment later). */
  saveNow() {
    clearTimeout(this._saveTimer);
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    const tmp = `${this.file}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(this.data, null, 2));
    fs.renameSync(tmp, this.file);
  }

  // ------------------------------------------------------------ accounts
  entry(id, name = null) {
    if (typeof id !== 'string' || !id) return null;
    let e = this.data.players[id];
    if (!e) {
      e = this.data.players[id] = { money: START_MONEY, owned: {}, equip: {}, name: name || null, since: Date.now() };
      this.save();
    }
    if (name && e.name !== name) { e.name = name; this.save(); }
    return e;
  }

  /**
   * The name staff gave them (Force rename), or null: it's their name everywhere, every visit and through restarts,
   * whatever their browser has saved (RoomManager._effectiveProfile), till staff give them their own back.
   */
  staffName(id) {
    const e = typeof id === 'string' ? this.data.players[id] : null;
    return (e && e.staffName) || null;
  }

  /** Staff renamed them. own: the name they had (kept through more renames: restoreName gives it back). */
  setStaffName(id, name, own = null) {
    const e = this.entry(id);
    if (!e || !name) return;
    if (!e.staffName) e.ownName = own || e.name || null;
    e.staffName = name; e.name = name;
    this.saveNow();
  }

  /** Staff gave them their own name back: returns it (null if they hadn't renamed them). */
  restoreName(id) {
    const e = typeof id === 'string' ? this.data.players[id] : null;
    if (!e || !e.staffName) return null;
    const own = e.ownName || null;
    delete e.staffName; delete e.ownName;
    if (own) e.name = own;
    this.saveNow();
    return own;
  }

  /**
   * What staff have made a player always use in a slot (a game's hidden command: Run from Verity's /alwaysobesity), or
   * null. Kept on their account but never in what they see of it (view), so they find out when it happens.
   */
  forced(id, gameId, slot = null) {
    const e = typeof id === 'string' ? this.data.players[id] : null;
    return (e && e.forced && e.forced[slotKey(gameId, slot)]) || null;
  }

  /** Staff: always this item in that slot (itemId null: back to whatever they pick). */
  setForced(id, gameId, slot, itemId) {
    const e = this.entry(id);
    if (!e) return;
    const k = slotKey(gameId, slot);
    if (itemId) (e.forced = e.forced || {})[k] = itemId;
    else if (e.forced) { delete e.forced[k]; if (!Object.keys(e.forced).length) delete e.forced; }
    this.touch(e, `forced:${k}`);
    this.saveNow();
  }

  /** Cloud-linked: when a setting was last changed (both servers changed it: the later one wins). */
  touch(e, key) {
    if (this.linked) (e.at ||= {})[key] = Date.now();
  }

  /**
   * What a player sees of their account. staff: they own everything. notes: what a move told them (until read).
   * missions: each game's (Run from Verity's: its three, their progress; never `recent`, the ones they've had lately).
   */
  view(id, staff = false) {
    const e = this.entry(id);
    if (!e) return null;
    this.seenBy(id, e, staff);
    const missions = e.missions && Object.fromEntries(Object.entries(e.missions).map(([g, m]) => {
      const { recent, ...rest } = m || {};
      return [g, rest];
    }));
    return { money: e.money, owned: e.owned, equip: e.equip, staff: Boolean(staff), ...(e.notes ? { notes: e.notes } : {}), ...(missions ? { missions } : {}), ...(e.attachments ? { attachments: e.attachments } : {}), ...(e.gifts ? { gifts: e.gifts } : {}), ...(e.skins ? { skins: e.skins } : {}) };
  }

  /**
   * An account seen (its view asked for: a visit, a round, a push): each game with `static walletSeen(e, ctx)` can set
   * it up the first time (Run from Verity: three missions). Returns true if one changed it (and it's saved).
   */
  seenBy(id, e, staff = false) {
    const games = this.registry && this.registry.games instanceof Map ? [...this.registry.games.values()] : [];
    let changed = false;
    for (const G of games) {
      if (typeof G.walletSeen !== 'function') continue;
      try { if (G.walletSeen(e, { id, staff, wallet: this })) changed = true; } catch (err) { console.warn(`💾 Wallets: ${G.meta.name} couldn't set up ${id}: ${err.message}`); }
    }
    if (changed) this.save();
    return changed;
  }

  /** They've read a note (wallet:seen). */
  seen(id, key) {
    const e = typeof id === 'string' ? this.data.players[id] : null;
    if (!e || !e.notes || !(key in e.notes)) return false;
    delete e.notes[key];
    if (!Object.keys(e.notes).length) delete e.notes;
    this.save();
    return true;
  }

  /** Everything they own in a game (its ids; not counting what's free, or what staff have by being staff). */
  ownedIn(id, gameId) {
    const e = typeof id === 'string' ? this.data.players[id] : null;
    return (e && e.owned && e.owned[gameId]) ? e.owned[gameId].slice() : [];
  }

  /** The shop item, or null. */
  item(gameId, itemId) {
    const G = this.registry.get(gameId);
    const items = (G && G.meta.shop && G.meta.shop.items) || [];
    return items.find((it) => it.id === itemId) || null;
  }

  owns(id, gameId, itemId, staff = false) {
    const it = this.item(gameId, itemId);
    if (!it) return false;
    if (staff || it.price === 0) return true;
    const e = this.data.players[id];
    return Boolean(e && e.owned[gameId] && e.owned[gameId].includes(itemId));
  }

  /** What a player has equipped in a game (slot: one of its other slots, e.g. Run from Verity's 'verity'). */
  equipped(id, gameId, slot = null) {
    const e = this.data.players[id];
    return (e && e.equip[slotKey(gameId, slot)]) || null;
  }

  /** What they've fitted to each gun in a game ({ gun: { slot: part } }: a game's Gunsmith), or {}. */
  attachments(id, gameId) {
    const e = typeof id === 'string' ? this.data.players[id] : null;
    return (e && e.attachments && e.attachments[gameId]) || {};
  }

  /** Keep what's fitted to one gun (kit: { slot: part }; null: back to how it came). The game checks it first. */
  setKit(id, gameId, gun, kit) {
    const e = this.entry(id);
    if (!e) return;
    const all = ((e.attachments ||= {})[gameId] ||= {});
    if (kit && Object.keys(kit).length) all[gun] = { ...kit }; else delete all[gun];
    if (!Object.keys(all).length) delete e.attachments[gameId];
    if (!Object.keys(e.attachments).length) delete e.attachments;
    this.touch(e, `kit:${gameId}:${gun}`);
    this.save();
  }

  /** Change a player's money (staff, or a round's pay). Returns the new balance. */
  add(id, amount, name = null) {
    const e = this.entry(id, name);
    if (!e) return 0;
    e.money = Math.max(0, Math.min(MAX_MONEY, Math.round(e.money + (Number(amount) || 0))));
    this.save();
    return e.money;
  }

  setMoney(id, amount) {
    const e = this.entry(id);
    if (!e) return 0;
    e.money = Math.max(0, Math.min(MAX_MONEY, Math.round(Number(amount) || 0)));
    this.save();
    return e.money;
  }

  grant(id, gameId, itemId) {
    const e = this.entry(id);
    if (!e || !this.item(gameId, itemId)) return false;
    const list = (e.owned[gameId] ||= []);
    if (!list.includes(itemId)) list.push(itemId);
    this.save();
    return true;
  }

  revoke(id, gameId, itemId) {
    const e = this.entry(id);
    if (!e || !e.owned[gameId]) return false;
    e.owned[gameId] = e.owned[gameId].filter((x) => x !== itemId);
    const it = this.item(gameId, itemId);
    const key = slotKey(gameId, it && it.slot);
    if (e.equip[key] === itemId) { delete e.equip[key]; this.touch(e, `equip:${key}`); }
    if (e.buys) delete e.buys[`${gameId}:${itemId}`];
    if (e.gifts && e.gifts[gameId]) e.gifts[gameId] = e.gifts[gameId].filter((x) => x !== itemId);
    this.save();
    return true;
  }

  /** Staff gave them this (so an item that's off right now, it.off, is still theirs to use): gifts[gameId]. */
  gift(id, gameId, itemId) {
    const e = this.entry(id);
    if (!e) return;
    const list = ((e.gifts ||= {})[gameId] ||= []);
    if (!list.includes(itemId)) { list.push(itemId); this.save(); }
  }

  gifted(id, gameId, itemId) {
    const e = typeof id === 'string' ? this.data.players[id] : null;
    return Boolean(e && e.gifts && e.gifts[gameId] && e.gifts[gameId].includes(itemId));
  }

  /**
   * Is this item off-limits to them right now? An item marked off (it.off: the thing it belongs to, e.g. a gun being
   * reworked) is, except for staff and anyone staff gave that thing to.
   */
  isOff(id, gameId, it, staff = false) {
    return Boolean(it && it.off && !staff && !this.gifted(id, gameId, it.off));
  }

  /**
   * A season's item (it.season: the Christmas hat) while that season's off (core/Season.js, a staff switch): nobody buys
   * or puts it on (staff neither). Whoever has it keeps it, and what they wore, for when it's back.
   */
  outOfSeason(it) {
    const S = this.manager && this.manager.season;
    return Boolean(it && it.season && (!S || S.active() !== it.season));
  }

  seasonText(it) { return `${it.name} is only around in ${it.season === 'winter' ? 'winter' : 'its season'}. It's still yours: it comes back with it.`; }

  /** Buy something. Throws a message the player can read if they can't. */
  buy(id, gameId, itemId, staff = false) {
    const it = this.item(gameId, itemId);
    if (!it) throw new Error("That isn't for sale.");
    if (it.staffOnly && !staff) throw new Error('Only staff can hand that out.');
    if (this.isOff(id, gameId, it, staff)) throw new Error(it.offText || "That's unavailable right now.");
    if (this.outOfSeason(it)) throw new Error(this.seasonText(it));
    if (this.owns(id, gameId, itemId, staff)) throw new Error('You already have it.');
    if (!(it.price > 0)) throw new Error("That isn't for sale.");
    // (everything it needs first: one item, or a list)
    for (const need of [].concat(it.requires || [])) {
      const before = this.item(gameId, need);
      if (before && !this.owns(id, gameId, before.id, staff)) throw new Error(`Unlock ${before.name} first.`);
    }
    const e = this.entry(id);
    if (e.money < it.price) throw new Error(`You need $${(it.price - e.money).toLocaleString()} more.`);
    e.money -= it.price;
    (e.owned[gameId] ||= []).push(itemId);
    // (cloud-linked: bought on both servers before they synced, one price comes back: CloudMerge)
    if (this.linked) (e.buys ||= {})[`${gameId}:${itemId}`] = { p: it.price, n: Math.random().toString(36).slice(2, 10) };
    this.save();
    return it;
  }

  equip(id, gameId, itemId, staff = false) {
    if (!this.owns(id, gameId, itemId, staff)) throw new Error("You don't have that.");
    if (this.item(gameId, itemId).upgrade) throw new Error("That's an upgrade: it's always on once it's yours.");
    if (this.item(gameId, itemId).part) throw new Error('Gun parts are fitted in the Gunsmith.');
    if (this.isOff(id, gameId, this.item(gameId, itemId), staff)) throw new Error(this.item(gameId, itemId).offText || "That's unavailable right now.");
    if (this.outOfSeason(this.item(gameId, itemId))) throw new Error(this.seasonText(this.item(gameId, itemId)));
    const e = this.entry(id);
    const key = slotKey(gameId, this.item(gameId, itemId).slot);
    e.equip[key] = itemId;
    this.touch(e, `equip:${key}`);
    this.save();
  }

  /**
   * Hand everything on one id over to another (a browser's money and unlocks going into the account they just made).
   * The old id is left with nothing: it starts again like a new browser.
   */
  moveTo(from, to) {
    const e = typeof from === 'string' ? this.data.players[from] : null;
    if (!e || from === to || this.data.players[to]) return null;
    this.data.players[to] = e;
    delete this.data.players[from];
    this.saveNow();
    return e;
  }

  /** Everyone with an account (for staff), newest first. */
  accounts() {
    return Object.entries(this.data.players)
      .map(([id, e]) => ({ id, name: e.name || id.slice(0, 8), money: e.money, owned: e.owned, equip: e.equip, since: e.since || 0 }))
      .sort((a, b) => b.since - a.since);
  }

  // -------------------------------------------------------------- rounds
  /**
   * Pay everyone who played a round. results.playerMoney: { playerId: dollars } (the game decides); otherwise a
   * little for playing, more for winning (practice rounds pay nothing).
   */
  payRound(gameId, participants, results) {
    const wins = new Set(results.winnerIds || []);
    for (const p of participants) {
      if (!p || p.isBot) continue;
      let amount;
      if (results.playerMoney && typeof results.playerMoney[p.id] === 'number') amount = results.playerMoney[p.id];
      else amount = results.practice ? 0 : 10 + (wins.has(p.id) ? 15 : 0);
      amount = Math.max(0, Math.round(amount));
      if (!amount) continue;
      this.add(p.id, amount, p.name);
      this.push(p.id, { earned: amount, why: 'round' });
    }
  }

  // ------------------------------------------------------------- sockets
  /** Tell every tab of this player what's in their account now. */
  push(id, extra = {}) {
    if (!this.manager) return;
    for (const s of this.manager.socketsFor(id)) {
      const staff = Boolean(s.data.profile && s.data.profile.staff);
      s.emit('wallet', { wallet: this.view(id, staff), ...extra });
    }
  }

  attach(io, manager) {
    this.manager = manager;
    io.on('connection', (socket) => this._wire(socket));
  }

  _wire(socket) {
    const ack = (cb, v) => typeof cb === 'function' && cb(v);
    const who = () => socket.data.profile;
    socket.on('wallet:get', (_d, cb) => {
      const p = who();
      if (!p) return ack(cb, { ok: false, error: 'Say hello first.' });
      ack(cb, { ok: true, wallet: this.view(p.id, p.staff) });
    });
    socket.on('wallet:buy', ({ gameId, item } = {}, cb) => {
      const p = who();
      if (!p) return ack(cb, { ok: false, error: 'Say hello first.' });
      try {
        const it = this.buy(p.id, String(gameId || ''), String(item || ''), p.staff);
        this.push(p.id, { bought: it.id });
        ack(cb, { ok: true, wallet: this.view(p.id, p.staff), item: it });
      } catch (err) {
        ack(cb, { ok: false, error: err.message });
      }
    });
    socket.on('wallet:seen', ({ key } = {}, cb) => {
      const p = who();
      if (!p) return ack(cb, { ok: false, error: 'Say hello first.' });
      if (this.seen(p.id, String(key || ''))) this.push(p.id);
      ack(cb, { ok: true });
    });
    // a game's missions (Run from Verity's: swap one, a celebration seen): the game's static onMission decides
    socket.on('wallet:mission', ({ gameId, action, id } = {}, cb) => {
      const p = who();
      if (!p) return ack(cb, { ok: false, error: 'Say hello first.' });
      const G = this.registry.get(String(gameId || ''));
      if (!G || typeof G.onMission !== 'function') return ack(cb, { ok: false, error: 'That game has no missions.' });
      try {
        const r = G.onMission(String(action || ''), { id: String(id || '') }, { wallet: this, playerId: p.id, staff: Boolean(p.staff), manager: this.manager, socket }) || {};
        if (r.ok) this.push(p.id);
        ack(cb, { ...r, wallet: this.view(p.id, p.staff) });
      } catch (err) {
        ack(cb, { ok: false, error: err.message });
      }
    });
    // a game's gun parts (Run from Verity's Gunsmith: buy one, fit one or a whole kit): the game's static onGunsmith
    socket.on('wallet:gunsmith', ({ gameId, action, gun, slot, part, kit } = {}, cb) => {
      const p = who();
      if (!p) return ack(cb, { ok: false, error: 'Say hello first.' });
      const G = this.registry.get(String(gameId || ''));
      if (!G || typeof G.onGunsmith !== 'function') return ack(cb, { ok: false, error: 'That game has no Gunsmith.' });
      try {
        const room = this.manager && this.manager.rooms.get(socket.data.roomCode);
        const game = room && room.game && room.gameId === gameId ? room.game : null;
        const r = G.onGunsmith(String(action || ''), { gun: String(gun || ''), slot: String(slot || ''), part: String(part || ''), kit: kit && typeof kit === 'object' ? kit : null }, { wallet: this, playerId: p.id, staff: Boolean(p.staff), game }) || {};
        if (r.ok) this.push(p.id, r.bought ? { bought: r.bought } : {});
        ack(cb, { ...r, wallet: this.view(p.id, p.staff) });
      } catch (err) {
        ack(cb, { ok: false, error: err.message, wallet: this.view(p.id, p.staff) });
      }
    });
    socket.on('wallet:equip', ({ gameId, item } = {}, cb) => {
      const p = who();
      if (!p) return ack(cb, { ok: false, error: 'Say hello first.' });
      try {
        this.equip(p.id, String(gameId || ''), String(item || ''), p.staff);
        this.push(p.id);
        // in a round of that game right now: it may want to hand it over straight away
        const room = this.manager.rooms.get(socket.data.roomCode);
        if (room && room.game && room.gameId === gameId && typeof room.game.onEquip === 'function') room.game.onEquip(p.id, item);
        if (this.manager.parkour) this.manager.parkour.onEquip(p.id); // (🧗 practising: the Christmas hat on or off there too)
        ack(cb, { ok: true, wallet: this.view(p.id, p.staff) });
      } catch (err) {
        ack(cb, { ok: false, error: err.message });
      }
    });
  }
}

module.exports = Wallet;
