'use strict';
// Run from Verity — secondaries (2026-12-26): a sidearm a hider carries as well as their gun. They swap between the two
// with the swap key ('swap'); the one put away waits in h.sec ({ gun, ammo, reserve }) and h.onSec says which is out.
// Every shot, hit and reload goes through index.js's own shoot/reload (so every Verity type treats a sidearm's hits
// as gun hits: hurt()). A sidearm starts the round with its magazine and its spares (engine/guns.js secAmmo, plus the
// Secondaries branch: engine/tree.js) and never refills: ammo boxes, a floor's resupply, an Event's unlimited ammo all
// go to the main gun. Bots never carry one. The browser: hider.js (the key), hud.js (the count), lobby/upgrades (the chip).

const SecondaryMixin = {
  /** The secondary someone brings: what's in their wallet's 'secondary' slot, if it's theirs (or none). */
  secFor(id) {
    const G = this.G;
    const p = this.player(id);
    const wallet = this.room.manager && this.room.manager.wallet;
    if (!p || p.isBot || !wallet) return null;
    const want = wallet.equipped(id, 'runfromverity', 'secondary');
    if (!want || want === G.NO_SEC || !((G.GUNS[want] && G.GUNS[want].sec) || G.NADES[want])) return null;
    return wallet.owns(id, 'runfromverity', want, p.staff) ? want : null;
  },

  /** Give someone their secondary for the round, holstered, full (or take it away: id null). */
  armSec(h, id, quiet = false) {
    const G = this.G;
    if (h.onSec) this.holster(h, true);
    if (id && G.NADES[id]) { h.sec = { nade: id, n: this.nadeDef(h, id).n }; h.onSec = false; h.nadeAt = 0; } else if (!id || !G.GUNS[id] || !G.GUNS[id].sec) { h.sec = null; h.onSec = false; } else {
      const g = this.gunFor(h, id);
      const [a, r] = G.secAmmo(g);
      h.sec = { gun: g.id, ammo: a, reserve: r };
      h.onSec = false;
    }
    if (quiet) return;
    if (!h.bot) this.emit('mine', this.mine(h), h.id);
  },

  /** The main gun's ammo record, wherever it is (in their hands, or put away while the sidearm's out). */
  mainOf(h) { return h.onSec && h.sec && !h.sec.nade ? h.sec : h; },

  /** The swap key: the sidearm out (or the main gun back), after a quick draw. */
  swapSec(h, now, quiet = false) {
    const G = this.G;
    if (!h.sec || h.status !== 'alive') { if (!h.sec && !h.bot && !quiet) this.emit('nope', { text: 'No secondary. Pick one in Upgrade Development (Secondaries).' }, h.id); return false; }
    if (h.sec.nade) return false; // (grenades are thrown, not drawn: 'nade')
    if (this.handsFull(h)) return false;
    if (h.acc) { if (h.acc.st === 'burst') this.accelEndBurst(h, now, 'swap'); h.acc = null; }
    if (h.flame && h.flame.on) this.flameOff(h, now, 'swap');
    const put = { gun: h.gun, ammo: h.ammo, reserve: h.reserve };
    h.gun = h.sec.gun; h.ammo = h.sec.ammo; h.reserve = h.sec.reserve;
    h.sec = put;
    h.onSec = !h.onSec;
    h.reloadUntil = 0; h.tokens = 1; h.shotAt = 0;
    const g = this.gunFor(h);
    h.drawUntil = now + (h.onSec ? g.drawMs || 300 : G.DRAW_MS);
    this.dirty = true;
    this.emit('armed', { id: h.id, gun: h.gun, sec: h.onSec ? 1 : 0, draw: h.drawUntil });
    if (!h.bot) this.emit('mine', this.mine(h), h.id);
    return true;
  },

  /** Put the sidearm away, main gun out (before anything that's about the main gun: a new gun, a pickup). */
  holster(h, quiet = false) {
    if (!h.onSec || !h.sec) return;
    const put = { gun: h.gun, ammo: h.ammo, reserve: h.reserve };
    h.gun = h.sec.gun; h.ammo = h.sec.ammo; h.reserve = h.sec.reserve;
    h.sec = put; h.onSec = false; h.reloadUntil = 0; h.drawUntil = 0;
    if (quiet) return;
    this.dirty = true;
    this.emit('armed', { id: h.id, gun: h.gun, sec: 0 });
  },

  /** Their secondary, for their own browser ('mine'). */
  secMine(h) {
    if (!h.sec) return null;
    if (h.sec.nade) { const d = this.nadeDef(h, h.sec.nade); return { nade: h.sec.nade, n: h.sec.n, of: d.n, cd: (h.nadeAt || 0) + d.cd }; }
    const out = h.onSec ? { gun: h.gun, ammo: h.ammo, reserve: h.reserve } : { ...h.sec };
    return { ...out, on: h.onSec ? 1 : 0, main: h.onSec ? { ...h.sec } : null, draw: h.drawUntil || 0 };
  },

  // --------------------------------------------------------------- grenades (Part 2)
  /** A grenade as it is for them (their upgrades on: engine/tree.js nadeWith). */
  nadeDef(h, id) { const d = this.G.NADES[id]; return h && h.up ? this.TR.nadeWith(d, h.up) : d; },

  nadeInit() { this.nades = new Map(); this.smokes = new Map(); },

  /** The secondary key let go with grenades: one thrown where they're looking (d). */
  throwNade(h, d, now) {
    const S = h.sec;
    if (!S || !S.nade || h.status !== 'alive' || !(S.n > 0)) return false;
    const def = this.nadeDef(h, S.nade);
    if (now - (h.nadeAt || 0) < def.cd || now < h.terrorUntil || now < h.dazedUntil || this.handsFull(h)) return false;
    if (!Array.isArray(d) || !d.slice(0, 3).every(Number.isFinite)) return false;
    const len = Math.hypot(d[0], d[1], d[2]);
    if (!(len > 0.5)) return false;
    const dir = [d[0] / len, d[1] / len, d[2] / len];
    const M = this.M; const map = this.map; const solid = this.solid();
    const eye = [h.p[0] + dir[0] * 0.3, (h.f & 2 ? M.CROUCH_EYE : M.EYE) - 0.25, h.p[2] + dir[2] * 0.3];
    const fl = this.G.nadeFlight((x, z) => M.blocked(map, x, z, 0.06, solid), M.CEIL, eye, dir, def, map.W, map.D);
    S.n--;
    h.nadeAt = now;
    this.endInvis(h, 'threw');
    this.stopHold(h); this.stopRevive(h);
    const n = { id: `n${++this.seq}`, by: h.id, kind: S.nade, x: fl.x, z: fl.z, t0: now, land: now + Math.round(fl.ms), at: now + Math.max(def.fuse, Math.round(fl.ms) + 150), r: def.radius };
    this.nades.set(n.id, n);
    this.emit('nade', { ...n, pts: fl.pts, from: eye.map((x) => Math.round(x * 100) / 100) });
    if (!h.bot) this.emit('mine', this.mine(h), h.id);
    this.addFeed(def.icon, `${this.nameOf(h.id)} threw a ${S.nade === 'frag' ? 'grenade' : 'smoke grenade'}`);
    if (S.nade === 'frag' && this.nearestV(fl.x, fl.z).d < 8) this.alert('tnt', fl.x, fl.z, 1, 'A grenade clattering', h.id);
    this.dirty = true;
    return true;
  },

  /** Every tick: grenades going off, smoke thinning out. */
  nadeTick(now) {
    for (const n of [...this.nades.values()]) if (now >= n.at) { this.nades.delete(n.id); this.nadeBoom(n, now); }
    for (const c of [...this.smokes.values()]) if (now >= c.until) { this.smokes.delete(c.id); this.emit('smokeGone', { id: c.id }); }
  },

  nadeBoom(n, now) {
    const by = this.hiders.get(n.by) || null;
    const def = this.nadeDef(by, n.kind);
    if (n.kind === 'smoke') {
      const c = { id: n.id, x: n.x, z: n.z, r: def.radius, at: now, until: now + def.ms };
      this.smokes.set(c.id, c);
      this.emit('smoke', c);
      this.dirty = true;
      return;
    }
    const M = this.M; const map = this.map;
    const at = [n.x, 0.35, n.z];
    const sees = (x, z, d) => d < 1.2 || M.los(map, [n.x, n.z], [x, z], this.blockRects);
    const segD = (p, a, b) => {
      const ab = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]; const l2 = ab[0] * ab[0] + ab[1] * ab[1] + ab[2] * ab[2];
      const t = l2 > 0 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * ab[0] + (p[1] - a[1]) * ab[1] + (p[2] - a[2]) * ab[2]) / l2)) : 0;
      return Math.hypot(p[0] - a[0] - ab[0] * t, p[1] - a[1] - ab[1] * t, p[2] - a[2] - ab[2] * t);
    };
    let hurt = 0;
    const R = def.radius;
    for (const v of this.vs) {
      if (!['hunt', 'grab', 'eat', 'break', 'noclip', 'shift', 'jump', 'box'].includes(v.state)) continue;
      const parts = v.state === 'box' ? [[[v.x, 0.4, v.z], [v.x, 0.4, v.z], 0.4, 'head']] : this.parts(v);
      const near = Math.min(...parts.map(([a, b, r]) => Math.max(0, segD(at, a, b) - r)));
      if (near >= R || !sees(v.x, v.z, near)) continue;
      if (v.disguise) this.undisguise(v, now, 'blast');
      const wound = { head: 0, body: 0, limbs: [0, 0, 0, 0] };
      const k0 = this.vtype(v).blast || 1;
      for (const [a, b, r, k, li] of parts) {
        const d = Math.max(0, segD(at, a, b) - r);
        if (d >= R) continue;
        const amt = def.dmg * Math.pow(1 - d / R, 0.8) * k0;
        if (k === 'head') wound.head = Math.max(wound.head, amt * 0.5); else if (k === 'limb') wound.limbs[li] = Math.max(wound.limbs[li], amt * 0.6); else wound.body = Math.max(wound.body, amt * 0.5);
      }
      hurt += Math.round(wound.head + wound.body + wound.limbs.reduce((x, y) => x + y, 0));
      this.hurt(v, by ? by.id : null, now, wound, 'frag');
    }
    for (const o of this.aliveHiders()) {
      const d = Math.hypot(o.p[0] - n.x, o.p[2] - n.z);
      if (d < def.daze && sees(o.p[0], o.p[2], d)) {
        const k = 1 - d / def.daze;
        o.dazedUntil = Math.max(o.dazedUntil, now + Math.round(def.dazeMs * (0.4 + 0.6 * k)));
        this.stopHold(o); this.stopRevive(o);
        this.addFear(o, 15 + 20 * k, now);
        this.emit('dazed', { until: o.dazedUntil, k: Math.round(k * 100) / 100 }, o.id);
      }
    }
    for (const gh of [...this.ghosts.values()]) if (Math.hypot(gh.x - n.x, gh.z - n.z) < R * 0.6) this.removeGhost(gh.id, n.by);
    for (const dc of [...this.decoys.values()]) if (Math.hypot(dc.x - n.x, dc.z - n.z) < R * 0.6) this.removeDecoy(dc.id, n.by);
    this.emit('nadeBoom', { id: n.id, by: n.by, kind: 'frag', x: n.x, z: n.z, r: R, verity: hurt });
    this.alert('tnt', n.x, n.z, 1, 'An explosion', n.by);
    for (const hb of this.hiderBots.values()) if (hb.h && Math.hypot(hb.h.p[0] - n.x, hb.h.p[2] - n.z) < 20) hb.heard('shot', [n.x, 0, n.z], n.by);
    this.dirty = true;
  },

  /** Does smoke stand between these two points (or is either inside a cloud)? For bots' eyes: bots.js. */
  smokeBetween(ax, az, bx, bz) {
    if (!this.smokes || !this.smokes.size) return false;
    for (const c of this.smokes.values()) {
      const dx = bx - ax; const dz = bz - az; const l2 = dx * dx + dz * dz;
      const t = l2 > 0 ? Math.max(0, Math.min(1, ((c.x - ax) * dx + (c.z - az) * dz) / l2)) : 0;
      if (Math.hypot(ax + dx * t - c.x, az + dz * t - c.z) < c.r * 0.85) return true;
    }
    return false;
  },
};

module.exports = { SecondaryMixin };
