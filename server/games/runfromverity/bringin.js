'use strict';

const { HiderBot, VerityBot } = require('./bots');

const ENTRY_MS = 10_000;
const ENTRY_BOT_MS = 6000;

const BringInMixin = {
  paidBrains(v) { return Math.max(0, (v.brains || 0) - (v.freeBrains || 0)); },
  paidK(v) { return Math.max(0, (v.warK || 0) - (v.freeK || 0)); },

  outOf(id) {
    const p = this.player(id);
    const name = p ? p.name : 'They';
    if (!p) return { ok: false, why: 'Pick someone who is in this room.' };
    const v = this.verityOf(id);
    const h = this.hiders.get(id);
    if (v) {
      if (v.warOut) return { ok: true, h, v, kind: 'out' };
      if (v.small || v.was) return { ok: true, h, v, kind: 'verity' };
      return { ok: false, why: `${name} is playing Verity right now.` };
    }
    if (!h) return { ok: true, kind: 'watching' };
    if (h.status === 'alive') return { ok: false, why: `${name} is still in the round (hiding).` };
    if (h.status === 'grabbed') return { ok: false, why: `${name} is still in the round (he has hold of them).` };
    return { ok: true, h, kind: h.status };
  },

  staffOutIds() { return this.room.players.filter((p) => this.outOf(p.id).ok).map((p) => p.id); },

  bringWhy(as) {
    if (this.finished) return 'The round is over.';
    if (this.phase === 'ride') return "The elevator's on its way up: try again once it's arrived.";
    if (this.tv) return 'A vote is on: try again once it\'s done.';
    if (this.nuke && this.nuke.done && this.eventId !== 'warzone') return 'The nuke went off: the round is ending.';
    if (as === 'verity' && this.event && this.event.veritys === 1 && this.eventId !== 'infection') return `${this.event.icon} ${this.event.name} only ever has the one of him: bring them in as a player.`;
    return null;
  },

  safeSpot() {
    let best = null;
    for (let k = 0; k < 8; k++) {
      const sp = this.warSpot('hider');
      if (!sp) continue;
      if (!(this.outside && this.dark && this.outside(sp.x, sp.z, -1.5))) return sp;
      best = best || sp;
    }
    if (this.dark && this.darkSpot) { const d = this.darkSpot(0.5); if (d) return d; }
    if (best) return best;
    const S = this.map.hiderSpawn.room;
    return { x: this.M.center(S.c0), z: this.M.center(S.r0) };
  },

  parkV(v, now) {
    if (v.victim) {
      const o = this.hiders.get(v.victim);
      if (o && o.status === 'grabbed') { o.status = 'alive'; o.invulnUntil = now + 3000; this.emit('freed', { id: o.id, by: null, vi: v.i }); }
      v.victim = null;
    }
    if (v.state === 'box') this.climbOut(v, now, 'down', null);
    if (v.disguise) this.undisguise(v, now, 'quiet');
    if (v.type === 'lord' && this.decoys.size) this.clearDecoys(now);
    if (this.heist && this.heist.steal && this.heist.steal.vi === v.i) this.stealStop('let go', now);
    this.dropBrains(v, now);
    Object.assign(v, { state: 'gone', backAt: now + 1e9, options: null, pick: null, breaking: null, noclipTo: null, shift: null, form: 'big', box: null, lungeUntil: 0, off: true, left: true, bot: false, warOut: true });
    this.bots.delete(v.i);
    this.emit('gone', { back: v.backAt, vi: v.i });
  },

  freshHider(h, now) {
    this.brainGone(h.id);
    if (h.brain) this.dropCarried(h);
    if (h.obj && this.objDrop) this.objDrop(h);
    if (h.part && this.dropPart) this.dropPart(h);
    this.stopHold(h, false); this.stopRevive(h);
    if (h.flame && h.flame.on && this.flameOff) this.flameOff(h, now, 'down');
    if (h.gs) this.endGear(h, 'swap');
    Object.assign(h, {
      status: 'alive', left: false, connected: true, knock: null, getUp: null, holding: null, task: null, reviving: null, brain: null, part: null, obj: null,
      dazedUntil: 0, knockedUntil: 0, terrorUntil: 0, blindUntil: 0, calmUntil: 0, revealedUntil: 0, invulnUntil: now + 4000, swatSafe: 0,
      fear: 0, water: 0, tnt: 0, cash: 0, crawl: null, side: 0, jamUntil: 0, infectAt: 0, zDown: 0, zSafe: 0, zTouch: 0, zBy: null,
      votedOut: false, voided: false, leftAs: undefined, warOut: false, backAt: 0, reloadUntil: 0, revivedAt: now, lingerWarned: false, moveAt: now,
      riftAt: 0, mirrorAt: 0, vi: undefined, gs: null, gear: this.GR.DEFAULT_GEAR, blocks: this.startBlocks, staffIn: true,
    });
    if (this.eventId === 'warzone' && this.war) { h.blocks = Math.min(h.blocks, 2); this.warRespawn(h, now, true); }
    else {
      this.arm(h, this.eventId === 'roulette' ? this.spinGun(null) : this.loadoutFor(h.id), true);
      const sp = this.safeSpot();
      h.anchor = { x: sp.x, z: sp.z, t: now };
      this.tp(h, sp.x, sp.z);
    }
    this.giveGear(h, this.gearFor(h.id), true);
    if (h.bot) { let hb = this.hiderBots.get(h.id); if (!hb) { hb = new HiderBot(this, h.id, h.botLevel); this.hiderBots.set(h.id, hb); } hb.revived(); }
  },

  bringIn(staff, id, as, now = Date.now()) {
    const why = this.bringWhy(as);
    if (why) return { ok: false, message: why };
    const st = this.outOf(id);
    if (!st.ok) return { ok: false, message: st.why };
    const p = this.player(id);
    const name = p.name;
    if (as === 'verity' && !p.isBot && this.constructor.neverVerity(this.room, id)) return { ok: false, message: `${name} is set to never play Verity (the 🚫 Never Verity tool): bring them in as a player.` };
    if (as === 'verity' && st.v && !st.v.warOut) return { ok: false, message: `${name} is one of him already.` };
    if (as === 'player' && st.v && st.v.i === 0) return { ok: false, message: `${name} is the round's first Verity: bring them back in as Verity instead.` };
    if (!this.participantIds.includes(id)) this.participantIds.push(id);
    let h = st.h;
    let v = null;
    if (as === 'player') {
      if (st.v) this.parkV(st.v, now);
      if (!h) { h = this.newHider(p, this.safeSpot(), now); this.hiders.set(id, h); }
      this.freshHider(h, now);
      if (!h.bot) this.emit('mine', this.mine(h), h.id);
    } else {
      if (h) {
        this.brainGone(h.id);
        if (h.gs) this.endGear(h, 'swap');
        Object.assign(h, { status: 'verity', turnedAt: now, turnedOn: this.floor.n, brain: null, reviving: null, holding: null, knock: null, infectAt: 0, zDown: 0, votedOut: false, leftAs: undefined, backAt: 0, warOut: false });
        this.hiderBots.delete(h.id);
      }
      v = st.v || this.vs.find((o) => o.off && o.id === (p.isBot ? null : id) && o.was === (h ? h.id : undefined));
      const sp = this.comebackSpots(null, false)[0] || this.map.veritySpawn;
      if (!v) { v = this.makeVerity(this.vs.length, p.isBot ? null : id, sp, now); this.vs.push(v); }
      Object.assign(v, { off: false, left: false, bot: p.isBot || !p.connected, warOut: false, small: false, frozen: false, type: this.typeFor(p.isBot ? null : id) });
      v.warK = v.warK || 0;
      this.freshVerity(v, sp, now);
      if (h) { v.was = h.id; v.turnedAt = now; h.vi = v.i; }
      v.staffIn = true;
      if (this.phase === 'hunt') {
        v.state = 'gone'; v.backAt = now + (v.bot ? ENTRY_BOT_MS : ENTRY_MS); v.options = this.comebackSpots(v, true);
        v.pick = v.bot ? this.botOf(v).pickComeback(v.options) : 0;
      }
      if (v.bot) { if (!this.bots.has(v.i)) this.bots.set(v.i, new VerityBot(this, v)); this.botOf(v).forget(); }
    }
    const ins = this.staffIns || (this.staffIns = new Map());
    const n = ((ins.get(id) || {}).n || 0) + 1;
    ins.set(id, { n, as: as === 'verity' ? 'verity' : 'hider', at: now });
    this.emit('broughtIn', { id, as: as === 'verity' ? 'verity' : 'hider', ...(v ? { vi: v.i } : {}) });
    this.announce(as === 'verity' ? `↩ ${name} is in the round now, as one of him.` : `↩ ${name} is in the round now, hiding.`);
    this.addFeed('↩', `${name} is in the round now`);
    this.dirty = true;
    this.sync();
    if (this.room.pushState) this.room.pushState();
    if (this.eventId === 'warzone' && this.war) this.warCheck(now);
    const was = { watching: 'watching', eaten: 'eaten', escaped: 'escaped', nuked: 'nuked', dead: this.eventId === 'warzone' ? 'down' : 'out', gone: 'out', zombie: 'a zombie', verity: 'one of him', out: 'out of respawns' }[st.kind] || st.kind;
    return { ok: true, message: `${name} (was ${was}) is in as ${as === 'verity' ? `${this.vtype(v).icon} ${this.vtype(v).name}` : 'a hider'}.` };
  },
};

module.exports = { BringInMixin };
