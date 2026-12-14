'use strict';

/**
 * Run from Verity — the Cashout Event, on the server (mixed into the game: `this` is the game; the catalog and its
 * numbers: engine/events.js EVENTS.cashout, CASHOUT). A heist, with no breakers and no way out:
 *
 *   The vault (this.heist.vault: never the nuke's vault, which is off this round): a hider presses their use key on
 *   it and its dial turns for CASHOUT.open, then it bursts open (confetti) and the cash box is loose in front of it.
 *   The cash box: one hider carries it (slower; everyone sees it on them, and where it is every CASHOUT.pos). Caught,
 *   swatted, gone, in a parcel or invisible, and it drops where they were (always somewhere the others can reach);
 *   the drop key puts it down. Anyone can pick it up.
 *   The cashout (this.heist.out): a tall machine a long walk from the vault. The use key there with the cash box and
 *   it counts for CASHOUT.cash: then the hiders win (end 'cashed'). The clock waits for it (endsAt moves).
 *   Stealing: one of him at the cashout while it counts holds his smash key (action 'steal') for CASHOUT.steal and
 *   he wins (end 'stolen'). Letting go, moving off, stunned, any hit (flinchUntil moves) or not hunting: it's reset.
 *   Falsity in disguise can do it without dropping the disguise: the hiders are only ever told { on, p } of a steal,
 *   never which of him, nor where he is (the Veritys get vi).
 *   Time running out before they cash out is his; everyone eaten is his.
 *
 * Hooks from ./events.js: eventWorld → cashSetup, updateEvent → updateCash, eventState → cashSnap, eventEnd → cashEnd,
 * eventPay → cashPay, eventBot → cashBot, darkPull → cashPull (the hider bots), eventAnnounce. From index.js:
 * hiderAction 'cash' (cashAction) and 'drop', verityAction 'steal' (cashSteal), canPlace (cashCellWhy).
 */

const round2 = (n) => Math.round(n * 100) / 100;
const clock = (ms) => { const t = Math.max(0, Math.round(ms / 1000)); return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`; };
const DEPTH = { vault: 0.7, out: 0.8 }; // (how far each stands out from its wall: the browsers draw them the same: cashoutfx.js)

const CashoutMixin = {
  /** The vault and the cashout, on plain walls (a long walk apart), as the round's made. */
  cashSetup() {
    const M = this.M; const map = this.map; const C = this.E.CASHOUT;
    const ds = map.distFromStart; const max = Math.max(...ds);
    const bad = (c, r) => (map.exit && map.exit.c === c && map.exit.r === r) || this.carCell(c, r) || (map.lift && map.lift.c === c && map.lift.r === r) || map.breakers.some((b) => b.c === c && b.r === r);
    const spotAt = (c, r, depth) => {
      const b = M.breakerSpot(map, c, r, Math.random);
      if (!b) return null;
      const [dx, dz] = M.DIRS[b.side];
      const x = b.x - dx * depth / 2; const z = b.z - dz * depth / 2; // (its middle, out from the wall)
      return { c, r, side: b.side, yaw: round2(b.yaw), x: round2(x), z: round2(z), fx: round2(b.x - dx * (depth + 0.45)), fz: round2(b.z - dz * (depth + 0.45)) }; // (fx, fz: where you stand to use it)
    };
    const cells = [];
    for (let r = 0; r < map.rows; r++) for (let c = 0; c < map.cols; c++) if (ds[r * map.cols + c] >= 0 && !bad(c, r) && M.plainWalls(map, c, r).length) cells.push({ c, r, d: ds[r * map.cols + c] });
    // the vault: neither by where they start nor at the far end (somewhere in the middle of the level)
    const mid = cells.filter((k) => k.d >= max * 0.3 && k.d <= max * 0.6);
    let vault = null;
    for (let t = 0; t < 30 && !vault; t++) { const k = (mid.length ? mid : cells)[Math.floor(Math.random() * (mid.length || cells.length))]; vault = k && spotAt(k.c, k.r, DEPTH.vault); }
    if (!vault) return;
    // the cashout: a long walk from it (CASHOUT.far of as far as it could be), not where they start
    const dv = M.distances(map, vault.c, vault.r);
    const vmax = Math.max(...dv);
    let out = null; let bs = Infinity;
    for (const k of cells) {
      const d = dv[k.r * map.cols + k.c];
      if (d < 0 || k.d < 2 || (k.c === vault.c && k.r === vault.r)) continue;
      const s = Math.abs(d - vmax * C.far) + Math.random() * 2;
      if (s < bs) { const sp = spotAt(k.c, k.r, DEPTH.out); if (sp) { bs = s; out = sp; } }
    }
    if (!out) return;
    this.heist = { vault, out, st: 'shut', openAt: 0, readyAt: 0, opener: null, carrier: null, lx: vault.fx, lz: vault.fz, cashAt: 0, cashUntil: 0, by: null, steal: null, stealSent: 0, posAt: 0, stealer: null, dOut: M.distances(map, out.c, out.r) };
    for (const [k, o] of [['vault', vault], ['out', out]]) this.objBlast(o.x, o.z, k === 'out' ? 1.3 : 1.1, 'cleared'); // (nothing lying in front of them: ./objects.js)
  },

  /** What the browsers are told (the state; anyone joining late). The hiders never get which of him is stealing. */
  cashSnap(viewerId) {
    const H = this.heist;
    if (!H) return null;
    const him = Boolean(this.verityOf(viewerId));
    const S = H.steal;
    return {
      vault: H.vault, out: H.out, st: H.st, readyAt: H.readyAt, cashUntil: H.cashUntil, carrier: H.carrier, x: round2(H.lx), z: round2(H.lz), opener: H.opener, by: H.by,
      steal: S ? { on: 1, p: round2(this.stealP(S, Date.now())), ...(him ? { vi: S.vi } : {}) } : null,
      ms: { open: this.E.CASHOUT.open, cash: this.E.CASHOUT.cash, steal: this.E.CASHOUT.steal },
    };
  },

  stealP(S, now) { return Math.min(1, (now - S.at) / this.E.CASHOUT.steal); },

  /** A hider's use key on the heist (p.op: 'open' the vault, 'take' the cash box, 'deliver' it at the cashout). */
  cashAction(h, p, now) {
    const H = this.heist; const C = this.E.CASHOUT;
    if (!H || h.status !== 'alive' || this.phase !== 'hunt' || now < (h.dazedUntil || 0) || this.boxed(h)) return false;
    const near = (o, r) => Math.hypot(h.p[0] - o.fx, h.p[2] - o.fz) < r;
    const nope = (text) => { if (!h.bot) this.emit('nope', { text }, h.id); return false; };
    if (p.op === 'open') {
      if (H.st !== 'shut') return false;
      if (!near(H.vault, C.use + 0.4)) return nope('Get right up to the vault.');
      H.st = 'opening'; H.openAt = now; H.readyAt = now + C.open; H.opener = h.id;
      h.stats.cashOpen = 1;
      this.emit('cashVault', { st: 'opening', by: h.id, at: now, until: H.readyAt });
      this.announce(`💰 ${this.nameOf(h.id)} cracked the vault's dial. It bursts open in ${Math.round(C.open / 1000)} s.`);
      this.addFeed('💰', `${this.nameOf(h.id)} started the vault`);
      this.alert('noise', H.vault.x, H.vault.z, 2, 'The vault\'s dial is turning', h.id); // (he hears it: it's loud)
      this.dirty = true;
      return true;
    }
    if (p.op === 'take') {
      if (H.st !== 'loose') return false;
      if (Math.hypot(h.p[0] - H.lx, h.p[2] - H.lz) > C.take + 0.4) return nope('Get closer to the cash box.');
      if (h.obj) return nope('Your hands are full. Put it down first ({h:grab}).');
      if (this.invisible && this.invisible(h, now)) return nope('The cash box won\'t go invisible with you.');
      H.st = 'carried'; H.carrier = h.id; H.lx = h.p[0]; H.lz = h.p[2]; H.posAt = 0;
      this.emit('cashTake', { id: h.id });
      this.addFeed('💰', `${this.nameOf(h.id)} has the cash box`);
      this.alert('noise', h.p[0], h.p[2], 2, `${this.nameOf(h.id)} picked up the cash`, h.id);
      for (const hb of this.hiderBots.values()) hb.pull = null;
      this.dirty = true;
      return true;
    }
    if (p.op === 'deliver') {
      if (H.st !== 'carried' || H.carrier !== h.id) return false;
      if (!near(H.out, C.use + 0.4)) return nope('Get right up to the cashout.');
      H.st = 'cashing'; H.carrier = null; H.by = h.id; H.cashAt = now; H.cashUntil = now + C.cash; H.lx = H.out.x; H.lz = H.out.z;
      h.stats.cashIn = 1;
      if (this.endsAt < H.cashUntil + 1500) this.endsAt = H.cashUntil + 1500; // (the clock waits for it)
      this.emit('cashIn', { by: h.id, at: now, until: H.cashUntil, endsAt: this.endsAt });
      this.announce(`💰 ${this.nameOf(h.id)} put the cash in the cashout. It counts for ${Math.round(C.cash / 1000)} s: keep him away from it!`);
      this.addFeed('💰', `${this.nameOf(h.id)} started the cashout`);
      this.alert('noise', H.out.x, H.out.z, 1, 'The cashout is counting the money', h.id);
      for (const v of this.vs) if (v.bot) this.botOf(v).lead({ kind: 'exit', x: H.out.x, z: H.out.z, r: 1, at: now });
      for (const hb of this.hiderBots.values()) hb.pull = null;
      this.dirty = true;
      this.sync(); // (the clock: everyone's)
      return true;
    }
    return false;
  },

  /** The cash box goes down where they are (ahead: just in front of them, the drop key), somewhere the others can reach. */
  dropLoot(h, ahead = false, why = 'drop') {
    const H = this.heist; const M = this.M; const map = this.map;
    if (!H || H.carrier !== h.id) return;
    let x = h.p[0]; let z = h.p[2];
    if (ahead) { const yaw = h.r[0]; const nx = x - Math.sin(yaw) * 0.7; const nz = z - Math.cos(yaw) * 0.7; if (!M.blocked(map, nx, nz, 0.3, this.solid())) { x = nx; z = nz; } }
    const sp = this.lootSpot(x, z);
    H.st = 'loose'; H.carrier = null; H.lx = sp[0]; H.lz = sp[1];
    this.emit('cashDrop', { id: h.id, x: round2(H.lx), z: round2(H.lz), why });
    if (why !== 'drop') this.addFeed('💰', `${this.nameOf(h.id)} dropped the cash box`);
    for (const hb of this.hiderBots.values()) hb.pull = null;
    this.dirty = true;
  },

  /** A spot for the cash box near (x, z): clear of walls, blocks and objects, in a cell joined to the cashout. */
  lootSpot(x, z) {
    const M = this.M; const map = this.map; const H = this.heist;
    const solid = [...this.solid(), ...(this.objNear ? this.objNear(x, z, 3.5).map((o) => o.rc) : [])];
    const ok = (px, pz) => { const c = M.cellOf(px); const r = M.cellOf(pz); return M.inside(map, c, r) && H.dOut[r * map.cols + c] >= 0 && !this.blocks.has(M.cellId(map, c, r)); };
    const s = M.clearSpot(map, x, z, M.HIDER_R, solid, { maxR: 2.5 });
    if (s && ok(s[0], s[1])) return s;
    // (nowhere clear right there: the middle of the nearest cell that is)
    const c0 = M.cellOf(x); const r0 = M.cellOf(z);
    for (let k = 0; k < Math.max(map.cols, map.rows); k++) {
      let best = null; let bd = Infinity;
      for (let r = r0 - k; r <= r0 + k; r++) for (let c = c0 - k; c <= c0 + k; c++) {
        if (Math.max(Math.abs(c - c0), Math.abs(r - r0)) !== k) continue;
        const cx = M.center(c); const cz = M.center(r);
        if (!ok(cx, cz) || M.blocked(map, cx, cz, M.HIDER_R, solid)) continue;
        const d = Math.hypot(cx - x, cz - z);
        if (d < bd) { bd = d; best = [cx, cz]; }
      }
      if (best) return best;
    }
    return [H.out.fx, H.out.fz];
  },

  /** No blocks in front of the vault or the cashout, or on the cash box (index.js canPlace). */
  cashCellWhy(c, r) {
    const H = this.heist; const M = this.M;
    if (!H) return null;
    if ([H.vault, H.out].some((o) => M.cellOf(o.fx) === c && M.cellOf(o.fz) === r) || (H.vault.c === c && H.vault.r === r) || (H.out.c === c && H.out.r === r)) return 'Not in front of the vault or the cashout.';
    if (H.st === 'loose' && M.cellOf(H.lx) === c && M.cellOf(H.lz) === r) return 'Not on top of the cash box.';
    return null;
  },

  /** One of him holding (on) or letting go of his smash key at the cashout. */
  cashSteal(v, on, now) {
    const H = this.heist; const C = this.E.CASHOUT;
    if (!H) return false;
    if (!on) { if (H.steal && H.steal.vi === v.i) this.stealStop('let go', now); return false; }
    if (H.st !== 'cashing' || H.steal || this.phase !== 'hunt') return false;
    const why = this.stealWhy(v, now);
    if (why) { if (v.id && !v.bot) this.emit('cashSteal', { on: 0, why, vi: v.i, mine: 1 }, v.id); return false; }
    H.steal = { vi: v.i, at: now, fl: v.flinchUntil || 0, x: v.x, z: v.z };
    H.stealSent = now;
    this.stealSend({ on: 1, p: 0 }, v.i);
    this.dirty = true;
    return true;
  },

  /** Why he can't be stealing right now (null: he can). */
  stealWhy(v, now) {
    const H = this.heist; const C = this.E.CASHOUT; const O = H.out;
    if (v.state !== 'hunt' || v.form !== 'big' || v.stone) return 'busy';
    if (now < (v.stunUntil || 0) || now < (v.dropUntil || 0)) return 'stunned';
    if (Math.hypot(v.x - O.fx, v.z - O.fz) > C.reach || !this.M.los(this.map, [v.x, v.z], [O.fx, O.fz], this.blockRects)) return 'far';
    return null;
  },

  /** Tell everyone how a steal's going: the Veritys which of him; the hiders only that it's happening. */
  stealSend(msg, vi) {
    for (const pl of this.room.players) this.emit('cashSteal', this.verityOf(pl.id) ? { ...msg, vi } : msg, pl.id);
  },

  stealStop(why, now) {
    const H = this.heist; const S = H && H.steal;
    if (!S) return;
    H.steal = null;
    this.stealSend({ on: 0, why: why === 'shot' ? 'shot' : 'off' }, S.vi);
    const v = this.vs[S.vi];
    if (v && v.bot && why === 'shot') this.botOf(v).cashFightUntil = now + 5000; // (shot off it: deal with them first)
    this.dirty = true;
  },

  /** Every tick of the hunt. */
  updateCash(now) {
    const H = this.heist; const C = this.E.CASHOUT;
    if (!H) return;
    if (H.st === 'opening' && now >= H.readyAt) {
      H.st = 'loose'; H.lx = H.vault.fx; H.lz = H.vault.fz;
      const sp = this.lootSpot(H.lx, H.lz); H.lx = sp[0]; H.lz = sp[1];
      this.emit('cashVault', { st: 'loose', x: round2(H.lx), z: round2(H.lz) });
      this.announce('💰 The vault burst open! Grab the cash box and get it to the cashout.');
      this.alert('noise', H.vault.x, H.vault.z, 1, 'The vault burst open');
      for (const hb of this.hiderBots.values()) hb.pull = null;
      this.dirty = true;
    }
    if (H.st === 'carried') {
      const h = this.hiders.get(H.carrier);
      if (!h) { H.st = 'loose'; H.carrier = null; const sp = this.lootSpot(H.lx, H.lz); H.lx = sp[0]; H.lz = sp[1]; this.emit('cashDrop', { id: null, x: round2(H.lx), z: round2(H.lz), why: 'gone' }); return; }
      const why = h.status !== 'alive' ? (h.status === 'grabbed' || h.status === 'eaten' ? 'caught' : 'gone') : h.knock || now < (h.knockedUntil || 0) ? 'swatted'
        : h.connected === false ? 'gone' : this.boxed(h) ? 'parcel' : this.invisible && this.invisible(h, now) ? 'invisible' : null;
      if (why) { this.dropLoot(h, false, why); return; }
      H.lx = h.p[0]; H.lz = h.p[2];
      if (now - H.posAt >= C.pos) {
        H.posAt = now;
        this.emit('cashAt', { id: h.id, x: round2(H.lx), z: round2(H.lz) }); // (it's never hidden: everyone sees where the cash is)
        for (const v of this.vs) if (v.bot) this.botOf(v).lead({ kind: 'reveal', x: h.p[0], z: h.p[2], r: 0, about: h.id, at: now });
      }
    }
    if (H.st === 'cashing') {
      if (this.endsAt < H.cashUntil + 1500) { this.endsAt = H.cashUntil + 1500; this.sync(); }
      const S = H.steal;
      if (S) {
        const v = this.vs[S.vi];
        const why = !v ? 'gone' : (v.flinchUntil || 0) > S.fl ? 'shot' : this.stealWhy(v, now) || (Math.hypot(v.x - S.x, v.z - S.z) > 1.2 ? 'far' : null);
        if (why) this.stealStop(why, now);
        else if (now - S.at >= C.steal) {
          H.st = 'stolen'; H.steal = null; H.stealer = S.vi;
          this.stealSend({ on: 0, done: 1 }, S.vi);
          this.announce(`💰 ${this.vs.length > 1 ? 'One of him' : 'He'} stole the cash from the cashout!`);
          this.addFeed('💰', `${this.vName(v)} stole the cash`);
          this.end('stolen');
          return;
        } else if (now - H.stealSent >= 250) { H.stealSent = now; this.stealSend({ on: 1, p: round2(this.stealP(S, now)) }, S.vi); }
      }
      if (now >= H.cashUntil) {
        H.st = 'done';
        this.emit('cashDone', {});
        this.announce('💰 Cashed out! The heist worked.');
        this.addFeed('💰', 'They cashed out');
        this.end('cashed');
      }
    }
  },

  /** How the round ended: cashed out (theirs, everyone still in it a winner); stolen, the time, or everyone eaten (his). */
  cashEnd(info) {
    const H = this.heist;
    const { reason, lived, n } = info;
    const at = clock(Math.min(Date.now(), this.endsAt) - this.huntAt);
    const tag = (rows) => rows.map((r) => {
      const bits = [r.playerId === H.opener ? '💰 opened the vault' : '', r.playerId === H.by ? '💰 cashed it in' : ''].filter(Boolean);
      return bits.length ? { ...r, detail: `${r.detail} · ${bits.join(' · ')}` } : r;
    });
    if (reason === 'cashed') return { verityWins: false, lives: true, winners: lived.map((h) => h.id), order: (vRow, hiderRows) => [...tag(hiderRows), ...vRow], title: `💰 Cashed out at ${at} (${lived.length} of ${n} still in it)` };
    const v = H.stealer != null ? this.vs[H.stealer] : null;
    const dis = v && v.disguise ? ` (disguised as ${this.nameOf(v.disguise.as)})` : '';
    const vRowTag = (vRow) => vRow.map((r) => (v && r.playerId === v.id ? { ...r, detail: `${r.detail} · 💰 stole the cash` } : r));
    const title = reason === 'stolen' ? `💰 ${v ? this.vName(v) : 'He'} stole the cash at ${at}${dis}` : reason === 'time' ? `💰 Time ran out before they cashed out${H.st === 'shut' ? ' (the vault was never opened)' : ''}` : '💰 He ate everyone: no heist';
    return { verityWins: true, lives: false, winners: [], order: (vRow, hiderRows) => [...vRowTag(vRow), ...tag(hiderRows)], title };
  },

  /** Once a round each: opening the vault, cashing it in, stealing it (never carrying it: that could be farmed). */
  cashPay(playerMoney) {
    const H = this.heist; const P = this.E.CASHOUT.pay;
    if (!H) return;
    if (H.opener && playerMoney[H.opener] != null) playerMoney[H.opener] += P.open;
    if (H.by && playerMoney[H.by] != null) playerMoney[H.by] += P.deliver;
    const v = H.stealer != null ? this.vs[H.stealer] : null;
    if (v && v.id && playerMoney[v.id] != null) playerMoney[v.id] += P.steal;
  },

  // ------------------------------------------------------------------ bots
  /**
   * A hider bot's goal (darkPull: the 'inward' mode walks it there), or null for the usual (exploring, running, a fight).
   * The vault: everyone goes, the first there starts it, then they wait near it; loose: to it, and pick it up; carried:
   * the carrier to the cashout, the rest along with it; counting: round the cashout, guarding it. Seeing him while
   * it's carried or counting: null (they fight or run as usual).
   */
  cashPull(hb, me, now) {
    const H = this.heist; const C = this.E.CASHOUT; const h = hb.h;
    if (!H || this.phase !== 'hunt' || !h) return null;
    const goal = (x, z, k, tol = 1) => (hb.pull && hb.pull.k === k && Math.hypot(hb.pull.x - x, hb.pull.z - z) < tol ? hb.pull : (hb.pull = { x, z, k }));
    const at = (x, z, r) => Math.hypot(x - me[0], z - me[1]) < r;
    const off = hb.cashOff || (hb.cashOff = [Math.random() * Math.PI * 2, 1.2 + Math.random() * 1.8]);
    const round = (o, k) => { const x = o.fx + Math.cos(off[0]) * off[1]; const z = o.fz + Math.sin(off[0]) * off[1]; return this.M.blocked(this.map, x, z, 0.35, this.solid()) ? goal(o.fx, o.fz, k) : goal(x, z, k); };
    switch (H.st) {
      case 'shut':
        if (at(H.vault.fx, H.vault.fz, C.use - 0.3)) this.cashAction(h, { op: 'open' }, now);
        return goal(H.vault.fx, H.vault.fz, 'vault');
      case 'opening': return hb.sawAt ? null : round(H.vault, 'wait');
      case 'loose':
        if (at(H.lx, H.lz, C.take - 0.3)) this.cashAction(h, { op: 'take' }, now);
        return goal(H.lx, H.lz, 'loot');
      case 'carried':
        if (H.carrier === h.id) {
          if (at(H.out.fx, H.out.fz, C.use - 0.3)) this.cashAction(h, { op: 'deliver' }, now);
          return goal(H.out.fx, H.out.fz, 'out');
        }
        return hb.sawAt ? null : goal(H.lx, H.lz, 'escort', 3);
      case 'cashing': return hb.sawAt ? null : round(H.out, 'guard');
      default: return null;
    }
  },

  /**
   * His bot (eventBot): while it counts, to the cashout and hold his key there (anyone in grab reach first; shot off
   * it, he deals with them for a few seconds). While it's carried, he always knows where (updateCash's leads).
   */
  cashBot(b, now, dt) {
    const H = this.heist; const v = b.v;
    if (!H || H.st !== 'cashing' || v.state !== 'hunt' || now < (v.stunUntil || 0) || now < (v.dropUntil || 0) || now < b.blindUntil) return false;
    if (H.steal && H.steal.vi === v.i) { b.path = null; return true; } // (holding it)
    const close = this.aliveHiders().some((h) => Math.hypot(h.p[0] - v.x, h.p[2] - v.z) < this.diff.reach + 1.5 && !this.boxed(h));
    if ((close && !v.disguise) || now < (b.cashFightUntil || 0) || H.steal) return false;
    const O = H.out;
    if (Math.hypot(v.x - O.fx, v.z - O.fz) < this.E.CASHOUT.reach - 0.6) {
      if (v.form === 'ball') { this.ability(v, 'form', v.yaw, 0, now); return true; }
      b.path = null;
      v.yaw = Math.atan2(-(O.x - v.x), -(O.z - v.z)); this.dirty = true;
      if (now >= (v.flinchUntil || 0)) this.cashSteal(v, true, now);
      return true;
    }
    if (!b.goal || b.goal.why !== 'steal' || !b.path || now - b.pathAt > 3000) { b.setGoal(O.fx, O.fz, now, 'steal'); if (!b.path) return false; }
    if (!b.walk(now, dt, Math.hypot(O.x - v.x, O.z - v.z) < 5 ? [O.x, O.z] : null)) b.path = null;
    b.mode = 'chase';
    return true;
  },
};

module.exports = { CashoutMixin, DEPTH };
