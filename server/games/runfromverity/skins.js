'use strict';

/**
 * Run from Verity's holiday gun skins (the advent calendar gives them: core/Advent.js; what they look like:
 * public/games/runfromverity/engine/skins.js). Looks only: nothing here goes near a gun's numbers. A skin is drawn while
 * it's on and the gun is theirs (a skin for a gun they haven't got yet waits); the browsers are told `sk` on a hider's
 * snapshot entry and on their shot, rocket and flame events, and their own guns that are skinned in `mine`.
 */
const GID = 'runfromverity';

/** The skins kept on a wallet entry, { gun: { id, on, at } }. */
const of = (wallet, id) => {
  const e = wallet && wallet.data && wallet.data.players[id];
  return (e && e.skins && e.skins[GID]) || null;
};

const SkinsMixin = {
  /** Is this gun of theirs wearing its skin? (Bots: never. A test's room with no wallet: never.) */
  skinned(h, gun = h && h.gun) {
    const wallet = this.room && this.room.manager && this.room.manager.wallet;
    if (!h || h.bot || !wallet) return false;
    const s = of(wallet, h.id);
    if (!s || !s[gun] || !s[gun].on) return false;
    const p = this.player(h.id);
    return wallet.owns(h.id, GID, gun, Boolean(p && p.staff));
  },

  /** Every gun of theirs that's wearing one (for their own view). */
  skinGuns(h) {
    const wallet = this.room && this.room.manager && this.room.manager.wallet;
    const s = h && !h.bot && wallet ? of(wallet, h.id) : null;
    return s ? Object.keys(s).filter((g) => this.skinned(h, g)) : [];
  },

  /** Put on, taken off or just won, mid-round: their view and everyone's snapshot follow. */
  skinChanged(playerId) {
    const h = this.hiders && this.hiders.get(playerId);
    if (!h || h.bot) return;
    this.dirty = true;
    this.emit('mine', this.mine(h), h.id);
  },
};

/** Put a skin on or take it off (the calendar, the Gunsmith: wallet:gunsmith 'skin'). */
function toggleSkin(gun, on, { wallet, playerId, game }) {
  const s = of(wallet, playerId);
  if (!s || !s[gun]) return { ok: false, error: 'You haven\'t got that skin.' };
  s[gun] = { ...s[gun], on: Boolean(on), at: Date.now() };
  wallet.save();
  if (game && typeof game.skinChanged === 'function') game.skinChanged(playerId);
  return { ok: true };
}

module.exports = { SkinsMixin, toggleSkin };
