'use strict';

const GID = 'runfromverity';
const WEAR = new Set(['antlers', 'elf', 'crown', 'flagshirt', 'magacap']);
const SWAP = { crown: ['magacap'], magacap: ['crown'], elf: ['flagshirt'], flagshirt: ['elf'] };

const of = (wallet, id) => {
  const e = wallet && wallet.data && wallet.data.players[id];
  return (e && e.skins && e.skins[GID]) || null;
};

const SkinsMixin = {
  skinned(h, gun = h && h.gun) {
    const wallet = this.room && this.room.manager && this.room.manager.wallet;
    if (!h || h.bot || !wallet) return false;
    const s = of(wallet, h.id);
    if (!s || !s[gun] || !s[gun].on) return false;
    const p = this.player(h.id);
    return wallet.owns(h.id, GID, gun, Boolean(p && p.staff));
  },

  skinGuns(h) {
    const wallet = this.room && this.room.manager && this.room.manager.wallet;
    const s = h && !h.bot && wallet ? of(wallet, h.id) : null;
    return s ? Object.keys(s).filter((g) => !WEAR.has(g) && this.skinned(h, g)) : [];
  },

  wearing(id, item) {
    const wallet = this.room && this.room.manager && this.room.manager.wallet;
    const s = wallet ? of(wallet, id) : null;
    if (!s || !s[item] || !s[item].on) return false;
    const p = this.player(id);
    return !(p && p.isBot);
  },

  skinChanged(playerId) {
    this.dirty = true;
    const h = this.hiders && this.hiders.get(playerId);
    if (!h || h.bot) return;
    this.emit('mine', this.mine(h), h.id);
  },
};

function toggleSkin(gun, on, { wallet, playerId, game }) {
  const s = of(wallet, playerId);
  if (!s || !s[gun]) return { ok: false, error: 'You haven\'t got that one.' };
  s[gun] = { ...s[gun], on: Boolean(on), at: Date.now() };
  for (const other of on ? SWAP[gun] || [] : []) if (s[other] && s[other].on) s[other] = { ...s[other], on: false, at: Date.now() }; // (one hat and one outfit at a time)
  wallet.save();
  if (game && typeof game.skinChanged === 'function') game.skinChanged(playerId);
  return { ok: true };
}

module.exports = { SkinsMixin, toggleSkin, WEAR };
