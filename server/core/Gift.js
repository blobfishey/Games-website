'use strict';

const crypto = require('crypto');

const GID = 'runfromverity';
const LOBBY = 'lobby';
const OUTFIT = ['flagshirt', 'magacap'];
const SWAP = { flagshirt: 'elf', magacap: 'crown' };
const REACH = 4.5;
const SWEEP_MS = 30_000;

function bucket(holder, key, max, windowMs) {
  const now = Date.now();
  const b = (holder[key] ||= { start: now, count: 0 });
  if (now - b.start >= windowMs) { b.start = now; b.count = 0; }
  b.count += 1;
  return b.count <= max;
}

class Gift {
  constructor({ io, manager, wallet }) {
    Object.assign(this, { io, manager, wallet });
    io.on('connection', (socket) => this.wire(socket));
    this.timer = setInterval(() => this.sweep(), SWEEP_MS);
    if (this.timer.unref) this.timer.unref();
  }

  hub() { return this.manager.hub || null; }

  member(socket) {
    const hub = this.hub();
    return (hub && hub.members.get(socket.id)) || null;
  }

  give(socket, to) {
    const p = socket.data.profile;
    if (!p || socket.data.developer !== true || !this.manager.isDeveloper(socket)) return { ok: false, error: 'Only a Developer can give gifts.' };
    const me = this.member(socket);
    if (!me || me.space !== LOBBY) return { ok: false, error: 'Gifts are given in the 3D lobby.' };
    const hub = this.hub();
    const target = typeof to === 'string' ? [...hub.members.values()].find((m) => m.id === to && m.space === LOBBY && !m.hidden) : null;
    const tp = target && target.socket.data.profile;
    if (!target || !tp) return { ok: false, error: 'They aren\'t in the lobby any more.' };
    if (tp.id === p.id) return { ok: false, error: 'You can\'t give yourself a gift.' };
    if (!tp.account) return { ok: false, error: `${tp.name} needs to sign in to an account first.` };
    if (Math.hypot(target.x - me.x, target.z - me.z) > REACH) return { ok: false, error: 'Walk up to them first.' };
    const e = this.wallet.entry(tp.id, tp.name);
    if (!e) return { ok: false, error: 'They have no account here.' };
    if (e.giftbox) return { ok: true, already: 'waiting', name: tp.name };
    if (this.wallet.passOn(tp.id)) return { ok: true, already: 'open', name: tp.name };
    e.giftbox = { from: p.name, at: Date.now(), n: crypto.randomBytes(4).toString('hex') };
    this.wallet.saveNow();
    this.wallet.push(tp.id, { gift: 'waiting' });
    this.io.to(`hub:${LOBBY}`).emit('hub:fx', { id: target.id, k: 'gft.give', d: null });
    if (hub.refresh) hub.refresh(target);
    return { ok: true, name: tp.name };
  }

  open(socket) {
    const p = socket.data.profile;
    if (!p || !p.account) return { ok: false, error: 'Sign in to open gifts.' };
    const e = this.wallet.data.players[p.id];
    if (!e || !e.giftbox) return { ok: false, error: 'There\'s no gift waiting for you.' };
    const from = e.giftbox.from || null;
    const now = Date.now();
    delete e.giftbox;
    e.daypass = { day: this.wallet.passDay(), at: now, ...(from ? { from } : {}) };
    const mine = ((e.skins ||= {})[GID] ||= {});
    const fresh = [];
    for (const item of OUTFIT) {
      if (mine[item]) continue;
      mine[item] = { id: item, on: true, at: now };
      fresh.push(item);
      const other = SWAP[item];
      if (mine[other] && mine[other].on) mine[other] = { ...mine[other], on: false, at: now };
    }
    this.wallet.saveNow();
    this.wallet.push(p.id, { gift: 'opened' });
    for (const s of this.manager.socketsFor(p.id)) {
      const room = this.manager.rooms.get(s.data.roomCode);
      if (room && room.game && room.gameId === GID && typeof room.game.skinChanged === 'function') room.game.skinChanged(p.id);
    }
    const m = this.member(socket);
    const hub = this.hub();
    if (m && m.space === LOBBY && !m.hidden) this.io.to(`hub:${LOBBY}`).emit('hub:fx', { id: m.id, k: 'gft.open', d: { f: fresh.length } });
    if (m && hub && hub.refresh) hub.refresh(m);
    return { ok: true, until: this.wallet.passUntil(), from, fresh, wallet: this.wallet.viewFor(socket) };
  }

  sweep() {
    const day = this.wallet.passDay();
    for (const [id, e] of Object.entries(this.wallet.data.players)) {
      if (!e || !e.daypass || e.daypass.day === day) continue;
      this.wallet.passOn(id);
      this.wallet.push(id, { gift: 'over' });
    }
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
    on('gift:give', 6, 10_000, (d) => this.give(socket, d.to));
    on('gift:open', 6, 10_000, () => this.open(socket));
  }
}

module.exports = Gift;
