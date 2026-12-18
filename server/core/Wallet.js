'use strict';

const fs = require('fs');
const path = require('path');
const { today } = require('./Advent');

const WALLET_FILE = process.env.BULLIS_WALLET_FILE || path.join(__dirname, '..', '..', 'data', 'wallets.json');
const START_MONEY = 100;
const slotKey = (gameId, slot) => (slot ? `${gameId}:${slot}` : gameId);
const MAX_MONEY = 1_000_000_000;
const pad = (n) => String(n).padStart(2, '0');
const stamp = () => new Date().toISOString().replace(/\.\d+Z$/, 'Z').replace(/:/g, '-');

class Wallet {
  constructor({ registry, file = null }) {
    this.registry = registry;
    this.file = file || WALLET_FILE;
    this.data = { players: {} };
    this._saveTimer = null;
    this.manager = null;
    this.gear = new Set();
    this.linked = false;
    this.fromFile = false;
    this.unreadable = false;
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
      let aside = null;
      try { aside = this.backupPath('unreadable'); fs.copyFileSync(this.file, aside, fs.constants.COPYFILE_EXCL); } catch { aside = null; }
      console.warn(`Could not read the wallet file, starting fresh: ${err.message}${aside ? ` (the old file is kept as ${aside})` : ''}`);
    }
  }

  backupPath(why) {
    const dir = path.dirname(this.file); const base = path.basename(this.file).replace(/\.json$/i, '');
    return path.join(dir, `${base}.backup-${stamp()}-${why}.json`);
  }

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

  lockOut(on) {
    if (on === Boolean(this._kept)) return;
    if (!on) { this.data = this._kept; this._kept = null; return; }
    if (this._saveTimer) this.saveNow();
    this._kept = this.data;
    this.data = { players: {}, versions: { ...(this.data.versions || {}) } };
  }

  save() {
    clearTimeout(this._saveTimer);
    this._saveTimer = setTimeout(() => this.saveNow(), 400);
  }

  saveNow() {
    clearTimeout(this._saveTimer);
    if (this._kept) return;
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    const tmp = `${this.file}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(this.data, null, 2));
    fs.renameSync(tmp, this.file);
  }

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

  staffName(id) {
    const e = typeof id === 'string' ? this.data.players[id] : null;
    return (e && e.staffName) || null;
  }

  setStaffName(id, name, own = null) {
    const e = this.entry(id);
    if (!e || !name) return;
    if (!e.staffName) e.ownName = own || e.name || null;
    e.staffName = name; e.name = name;
    this.saveNow();
  }

  restoreName(id) {
    const e = typeof id === 'string' ? this.data.players[id] : null;
    if (!e || !e.staffName) return null;
    const own = e.ownName || null;
    delete e.staffName; delete e.ownName;
    if (own) e.name = own;
    this.saveNow();
    return own;
  }

  forced(id, gameId, slot = null) {
    const e = typeof id === 'string' ? this.data.players[id] : null;
    return (e && e.forced && e.forced[slotKey(gameId, slot)]) || null;
  }

  setForced(id, gameId, slot, itemId) {
    const e = this.entry(id);
    if (!e) return;
    const k = slotKey(gameId, slot);
    if (itemId) (e.forced = e.forced || {})[k] = itemId;
    else if (e.forced) { delete e.forced[k]; if (!Object.keys(e.forced).length) delete e.forced; }
    this.touch(e, `forced:${k}`);
    this.saveNow();
  }

  touch(e, key) {
    if (this.linked) (e.at ||= {})[key] = Date.now();
  }

  gearOn(id, staff = true) {
    return Boolean(staff && typeof id === 'string' && this.gear.has(id));
  }

  passDay() {
    const t = today();
    return `${t.y}-${pad(t.m)}-${pad(t.d)}`;
  }

  passUntil() {
    const t = today();
    return new Date(t.y, t.m - 1, t.d + 1).getTime();
  }

  passOn(id) {
    const e = typeof id === 'string' ? this.data.players[id] : null;
    if (!e || !e.daypass) return false;
    if (e.daypass.day === this.passDay()) return true;
    this.passEnd(id, e);
    return false;
  }

  passEnd(id, e) {
    delete e.daypass;
    for (const k of Object.keys(e.equip || {})) {
      const g = k.split(':')[0];
      const it = this.item(g, e.equip[k]);
      if (it && !this.held(id, g, it.id)) { delete e.equip[k]; this.touch(e, `equip:${k}`); }
    }
    const games = this.registry && this.registry.games instanceof Map ? [...this.registry.games.values()] : [];
    for (const G of games) {
      if (typeof G.walletPassEnd !== 'function') continue;
      try { G.walletPassEnd(e, { id, wallet: this }); } catch (err) { console.warn(`💾 Wallets: ${G.meta.name} couldn't tidy ${id}: ${err.message}`); }
    }
    this.save();
    return true;
  }

  held(id, gameId, itemId, staff = false) {
    const it = this.item(gameId, itemId);
    if (!it) return false;
    if (this.gearOn(id, staff) || it.price === 0) return true;
    const e = this.data.players[id];
    return Boolean(e && e.owned[gameId] && e.owned[gameId].includes(itemId));
  }

  setGear(id, on) {
    if (on) this.gear.add(id); else this.gear.delete(id);
  }

  view(id, staff = false) {
    const e = this.entry(id);
    if (!e) return null;
    this.seenBy(id, e, staff);
    const missions = e.missions && Object.fromEntries(Object.entries(e.missions).map(([g, m]) => {
      const { recent, ...rest } = m || {};
      return [g, rest];
    }));
    const pass = this.passOn(id);
    return { money: e.money, owned: e.owned, equip: e.equip, staff: this.gearOn(id, staff), ...(pass ? { pass: { day: e.daypass.day, until: this.passUntil() } } : {}), ...(e.giftbox ? { giftbox: { from: e.giftbox.from || null } } : {}), ...(e.notes ? { notes: e.notes } : {}), ...(missions ? { missions } : {}), ...(e.attachments ? { attachments: e.attachments } : {}), ...(e.gifts ? { gifts: e.gifts } : {}), ...(e.skins ? { skins: e.skins } : {}) };
  }

  viewFor(socket) {
    const p = socket.data.profile;
    const v = this.view(p.id, p.staff);
    if (!v || p.staff || !this.manager || !this.manager.maySeeStaff(socket)) return v;
    const seen = this.manager.viewState(p.id);
    const out = { ...v, staff: this.gearOn(p.id), equip: { ...v.equip, ...seen.equip } };
    for (const [gameId, guns] of Object.entries(seen.kits)) {
      out.attachments = { ...out.attachments, [gameId]: { ...(out.attachments || {})[gameId], ...guns } };
    }
    return out;
  }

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

  seen(id, key) {
    const e = typeof id === 'string' ? this.data.players[id] : null;
    if (!e || !e.notes || !(key in e.notes)) return false;
    delete e.notes[key];
    if (!Object.keys(e.notes).length) delete e.notes;
    this.save();
    return true;
  }

  ownedIn(id, gameId) {
    const e = typeof id === 'string' ? this.data.players[id] : null;
    return (e && e.owned && e.owned[gameId]) ? e.owned[gameId].slice() : [];
  }

  item(gameId, itemId) {
    const G = this.registry.get(gameId);
    const items = (G && G.meta.shop && G.meta.shop.items) || [];
    return items.find((it) => it.id === itemId) || null;
  }

  owns(id, gameId, itemId, staff = false) {
    const it = this.item(gameId, itemId);
    if (!it) return false;
    if (this.gearOn(id, staff) || it.price === 0) return true;
    if (!it.staffOnly && this.passOn(id)) return true;
    const e = this.data.players[id];
    return Boolean(e && e.owned[gameId] && e.owned[gameId].includes(itemId));
  }

  equipped(id, gameId, slot = null) {
    const e = this.data.players[id];
    return (e && e.equip[slotKey(gameId, slot)]) || null;
  }

  attachments(id, gameId) {
    const e = typeof id === 'string' ? this.data.players[id] : null;
    return (e && e.attachments && e.attachments[gameId]) || {};
  }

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

  isOff(id, gameId, it, staff = false) {
    return Boolean(it && it.off && !this.gearOn(id, staff) && !this.gifted(id, gameId, it.off));
  }

  outOfSeason(it) {
    const S = this.manager && this.manager.season;
    return Boolean(it && it.season && (!S || S.active() !== it.season));
  }

  seasonText(it) { return `${it.name} is only around in ${it.season === 'winter' ? 'winter' : 'its season'}. It's still yours: it comes back with it.`; }

  buy(id, gameId, itemId, staff = false) {
    const it = this.item(gameId, itemId);
    if (!it) throw new Error("That isn't for sale.");
    if (it.staffOnly && !this.gearOn(id, staff)) throw new Error('Only staff can hand that out.');
    if (this.isOff(id, gameId, it, staff)) throw new Error(it.offText || "That's unavailable right now.");
    if (this.outOfSeason(it)) throw new Error(this.seasonText(it));
    if (this.held(id, gameId, itemId, staff)) throw new Error('You already have it.');
    if (!(it.price > 0)) throw new Error("That isn't for sale.");
    for (const need of [].concat(it.requires || [])) {
      const before = this.item(gameId, need);
      if (before && !this.held(id, gameId, before.id, staff)) throw new Error(`Unlock ${before.name} first.`);
    }
    const e = this.entry(id);
    if (e.money < it.price) throw new Error(`You need $${(it.price - e.money).toLocaleString()} more.`);
    e.money -= it.price;
    (e.owned[gameId] ||= []).push(itemId);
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

  moveTo(from, to) {
    const e = typeof from === 'string' ? this.data.players[from] : null;
    if (!e || from === to || this.data.players[to]) return null;
    this.data.players[to] = e;
    delete this.data.players[from];
    this.saveNow();
    return e;
  }

  accounts() {
    return Object.entries(this.data.players)
      .map(([id, e]) => ({ id, name: e.name || id.slice(0, 8), money: e.money, owned: e.owned, equip: e.equip, since: e.since || 0 }))
      .sort((a, b) => b.since - a.since);
  }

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

  push(id, extra = {}) {
    if (!this.manager || this._kept) return;
    for (const s of this.manager.socketsFor(id)) {
      s.emit('wallet', { wallet: s.data.profile && s.data.profile.id === id ? this.viewFor(s) : this.view(id), ...extra });
    }
  }

  attach(io, manager) {
    this.manager = manager;
    io.on('connection', (socket) => this._wire(socket));
  }

  _wire(socket) {
    const ack = (cb, v) => typeof cb === 'function' && cb(v);
    const who = () => socket.data.profile;
    const on = (event, fn) => socket.on(event, (data, cb) => {
      const no = this.manager && this.manager.updateRequired();
      if (no) return ack(cb, no);
      return fn(data, cb);
    });
    on('wallet:get', (_d, cb) => {
      const p = who();
      if (!p) return ack(cb, { ok: false, error: 'Say hello first.' });
      ack(cb, { ok: true, wallet: this.viewFor(socket) });
    });
    on('wallet:buy', ({ gameId, item } = {}, cb) => {
      const p = who();
      if (!p) return ack(cb, { ok: false, error: 'Say hello first.' });
      try {
        const it = this.buy(p.id, String(gameId || ''), String(item || ''), p.staff);
        this.push(p.id, { bought: it.id });
        ack(cb, { ok: true, wallet: this.viewFor(socket), item: it });
      } catch (err) {
        const it = this.item(String(gameId || ''), String(item || ''));
        if (it && !this.outOfSeason(it) && this.manager.viewOnly(socket)) return ack(cb, { ok: true, wallet: this.viewFor(socket), item: it });
        ack(cb, { ok: false, error: err.message });
      }
    });
    on('wallet:seen', ({ key } = {}, cb) => {
      const p = who();
      if (!p) return ack(cb, { ok: false, error: 'Say hello first.' });
      if (this.seen(p.id, String(key || ''))) this.push(p.id);
      ack(cb, { ok: true });
    });
    on('wallet:mission', ({ gameId, action, id } = {}, cb) => {
      const p = who();
      if (!p) return ack(cb, { ok: false, error: 'Say hello first.' });
      const G = this.registry.get(String(gameId || ''));
      if (!G || typeof G.onMission !== 'function') return ack(cb, { ok: false, error: 'That game has no missions.' });
      try {
        const r = G.onMission(String(action || ''), { id: String(id || '') }, { wallet: this, playerId: p.id, staff: this.gearOn(p.id, p.staff), manager: this.manager, socket }) || {};
        if (r.ok) this.push(p.id);
        ack(cb, { ...r, wallet: this.viewFor(socket) });
      } catch (err) {
        ack(cb, { ok: false, error: err.message });
      }
    });
    on('wallet:gunsmith', ({ gameId, action, gun, slot, part, kit } = {}, cb) => {
      const p = who();
      if (!p) return ack(cb, { ok: false, error: 'Say hello first.' });
      const G = this.registry.get(String(gameId || ''));
      if (!G || typeof G.onGunsmith !== 'function') return ack(cb, { ok: false, error: 'That game has no Gunsmith.' });
      const args = { gun: String(gun || ''), slot: String(slot || ''), part: String(part || ''), kit: kit && typeof kit === 'object' ? kit : null };
      let r; let failed = null;
      try {
        const room = this.manager && this.manager.rooms.get(socket.data.roomCode);
        const game = room && room.game && room.gameId === gameId ? room.game : null;
        r = G.onGunsmith(String(action || ''), args, { wallet: this, playerId: p.id, staff: this.gearOn(p.id, p.staff), game }) || {};
        if (r.ok) this.push(p.id, r.bought ? { bought: r.bought } : {});
      } catch (err) {
        failed = err;
      }
      if (this.manager.viewOnly(socket) && typeof G.viewGunsmith === 'function') {
        const seen = G.viewGunsmith(String(action || ''), args, { wallet: this, playerId: p.id, kits: (this.manager.viewState(p.id).kits[G.meta.id] ||= {}), real: r && r.ok ? r : null });
        if (seen) {
          this.push(p.id);
          return ack(cb, { ...seen, wallet: this.viewFor(socket) });
        }
      }
      ack(cb, failed ? { ok: false, error: failed.message, wallet: this.viewFor(socket) } : { ...r, wallet: this.viewFor(socket) });
    });
    on('wallet:equip', ({ gameId, item } = {}, cb) => {
      const p = who();
      if (!p) return ack(cb, { ok: false, error: 'Say hello first.' });
      try {
        const it = this.item(String(gameId || ''), String(item || ''));
        const key = it && slotKey(String(gameId), it.slot);
        const seen = this.manager.maySeeStaff(socket) ? this.manager.viewState(p.id) : null;
        try {
          this.equip(p.id, String(gameId || ''), String(item || ''), p.staff);
        } catch (err) {
          if (!it || it.upgrade || it.part || this.outOfSeason(it) || !this.manager.viewOnly(socket)) throw err;
          seen.equip[key] = item;
          this.push(p.id);
          return ack(cb, { ok: true, wallet: this.viewFor(socket) });
        }
        if (seen) delete seen.equip[key];
        this.push(p.id);
        const room = this.manager.rooms.get(socket.data.roomCode);
        if (room && room.game && room.gameId === gameId && typeof room.game.onEquip === 'function') room.game.onEquip(p.id, item);
        if (this.manager.parkour) this.manager.parkour.onEquip(p.id);
        ack(cb, { ok: true, wallet: this.viewFor(socket) });
      } catch (err) {
        ack(cb, { ok: false, error: err.message });
      }
    });
  }
}

module.exports = Wallet;
