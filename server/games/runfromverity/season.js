'use strict';

const GID = 'runfromverity';

const SeasonMixin = {
  /** The season as the round starts. (A test's or a sim's room has no manager: off, so nothing there changes.) */
  seasonInit(all) {
    const S = this.room && this.room.manager && this.room.manager.season;
    this.season = (S && S.active()) || null;
    this.presentSeq = 0;
    this.hats = new Set(this.season === 'winter' ? all.filter((p) => this.hatOn(p.id)).map((p) => p.id) : []);
  },

  /** Wearing the hat (theirs, picked in Upgrade Development)? People only. */
  hatOn(id) {
    const p = this.player(id);
    const wallet = this.room.manager && this.room.manager.wallet;
    if (!p || p.isBot || !wallet) return false;
    return wallet.equipped(id, GID, 'hat') === this.TR.HAT && wallet.owns(id, GID, this.TR.HAT, Boolean(p.staff));
  },

  hatEquip(playerId) {
    if (this.season !== 'winter') return;
    const on = this.hatOn(playerId);
    if (on === this.hats.has(playerId)) return;
    if (on) this.hats.add(playerId); else this.hats.delete(playerId);
    this.emit('hats', { ids: [...this.hats] });
  },

  /** This floor's presents (in this.items, which the floor has just filled). n: hiders. */
  placePresents(n) {
    if (this.season !== 'winter' || !this.items) return;
    const { PRESENT, WRAPS } = this.WN; const M = this.M; const map = this.map;
    const taken = new Set([...this.items.values()].map((it) => M.cellOf(it.z) * map.cols + M.cellOf(it.x)));
    if (map.exit) taken.add(map.exit.r * map.cols + map.exit.c);
    if (map.lift) taken.add(map.lift.r * map.cols + map.lift.c).add(map.lift.fr * map.cols + map.lift.fc);
    for (const b of map.breakers) taken.add(b.r * map.cols + b.c);
    for (const v of this.vs || [map.veritySpawn]) taken.add(M.cellOf(v.z) * map.cols + M.cellOf(v.x));
    const cells = [];
    for (let r = 0; r < map.rows; r++) for (let c = 0; c < map.cols; c++) if (map.distFromStart[r * map.cols + c] >= 2 && !taken.has(r * map.cols + c)) cells.push([c, r]);
    for (let i = cells.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [cells[i], cells[j]] = [cells[j], cells[i]]; }
    const want = PRESENT.count(n);
    let made = 0;
    for (const [c, r] of cells) {
      if (made >= want) break;
      const sp = M.spotIn(map, c, r, Math.random, 0.6, this.objNear(M.center(c), M.center(r), 2.2).map((o) => o.rc)); // (not under an object)
      if (this.objNear(sp.x, sp.z, 0.4).length) continue;
      const id = `present${this.presentSeq++}`;
      this.items.set(id, { id, kind: 'present', x: Math.round(sp.x * 100) / 100, y: 0, z: Math.round(sp.z * 100) / 100, rot: Math.round(Math.random() * 628) / 100, amount: PRESENT.pay, wrap: Math.floor(Math.random() * WRAPS.length) });
      made++;
    }
  },

  /** Opening one (pickup, from the use key). Paid at the end of the round (presentsPay). */
  openPresent(h, it) {
    if (h.bot || this.season !== 'winter') return;
    h.gifts = (h.gifts || 0) + 1;
    this.items.delete(it.id);
    this.emit('itemGone', { id: it.id, by: h.id, kind: 'present', amount: it.amount, wrap: it.wrap, n: h.gifts });
  },

  presentsPay(all, playerMoney) {
    if (this.season !== 'winter') return;
    for (const h of all) {
      if (h.bot || !h.gifts || h.status === 'gone' || !this.player(h.id)) continue;
      const id = h.status === 'verity' ? (this.vs.find((v) => v.was === h.id) || {}).id || h.id : h.id; // (eaten, then one of him: the same person)
      playerMoney[id] = (playerMoney[id] || 0) + h.gifts * this.WN.PRESENT.pay;
      h.giftsPaid = h.gifts;
    }
  },
};

module.exports = { SeasonMixin };
