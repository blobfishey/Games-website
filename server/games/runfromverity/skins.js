'use strict';

const GID = 'runfromverity';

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
    return s ? Object.keys(s).filter((g) => this.skinned(h, g)) : [];
  },

  skinChanged(playerId) {
    const h = this.hiders && this.hiders.get(playerId);
    if (!h || h.bot) return;
    this.dirty = true;
    this.emit('mine', this.mine(h), h.id);
  },
};

function toggleSkin(gun, on, { wallet, playerId, game }) {
  const s = of(wallet, playerId);
  if (!s || !s[gun]) return { ok: false, error: 'You haven\'t got that skin.' };
  s[gun] = { ...s[gun], on: Boolean(on), at: Date.now() };
  wallet.save();
  if (game && typeof game.skinChanged === 'function') game.skinChanged(playerId);
  return { ok: true };
}

module.exports = { SkinsMixin, toggleSkin };
