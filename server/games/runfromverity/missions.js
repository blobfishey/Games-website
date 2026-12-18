'use strict';

const GID = 'runfromverity';
let MS = null; let GR = null; let TR = null;

function setup(mods) { ({ MS, GR, TR } = mods); }

function storeOf(e, create = true) {
  if (!e || typeof e !== 'object') return null;
  if (!e.missions || typeof e.missions !== 'object') { if (!create) return null; e.missions = {}; }
  let st = e.missions[GID];
  if (!st || typeof st !== 'object') { if (!create) return null; st = e.missions[GID] = { active: [], recent: [], done: 0, paid: 0 }; }
  if (!Array.isArray(st.active)) st.active = [];
  if (!Array.isArray(st.recent)) st.recent = [];
  return st;
}

function ownsFor(e, staff = false) {
  const mine = new Set((e && e.owned && Array.isArray(e.owned[GID])) ? e.owned[GID] : []);
  return (node) => {
    if (staff) return true;
    if (node === 'ability') return [...mine].some((x) => MS.USES.includes(x));
    const off = TR && TR.offGunOf && TR.offGunOf(node);
    if (off && !(e && e.gifts && Array.isArray(e.gifts[GID]) && e.gifts[GID].includes(off))) return false;
    return mine.has(node) || Boolean(TR && TR.isFree(node));
  };
}

function drawInto(st, owns, i = st.active.length, now = Date.now(), not = []) {
  const others = st.active.filter((_, k) => k !== i);
  const mi = MS.drawMission(others, [...st.recent, ...not], { owns });
  if (!mi) return null;
  st.active[i] = { id: mi.id, p: 0, at: now };
  st.recent = [mi.id, ...st.recent.filter((x) => x !== mi.id)].slice(0, MS.RECENT);
  return mi;
}

function ensure(e, staff = false, now = Date.now()) {
  if (!MS) return false;
  const st = storeOf(e);
  let changed = false;
  const keep = st.active.filter((a) => a && MS.MISSION[a.id]);
  if (keep.length !== st.active.length) { st.active = keep; changed = true; }
  const owns = ownsFor(e, staff);
  while (st.active.length < MS.ACTIVE) { if (!drawInto(st, owns, st.active.length, now)) break; changed = true; }
  return changed;
}

function moveWallet4(data) {
  let accounts = 0;
  for (const e of Object.values(data.players || {})) {
    if (!e || typeof e !== 'object') continue;
    if (storeOf(e, false) && storeOf(e, false).active.length >= MS.ACTIVE) continue;
    if (ensure(e)) accounts++;
  }
  return { missions: accounts, text: `${accounts} account${accounts === 1 ? '' : 's'} given their first three missions (nobody's money or unlocks changed)` };
}

function roundsOf(manager, id) {
  const out = [];
  if (!manager || !manager.rooms) return out;
  for (const room of manager.rooms.values()) if (room.gameId === GID && room.status === 'playing' && room.game && room.game.msn && room.game.msn.has(id)) out.push(room.game);
  return out;
}

function complete(wallet, id, e, st, i, { staff = false, now = Date.now() } = {}) {
  const a = st.active[i];
  const mi = a && MS.MISSION[a.id];
  if (!mi) return null;
  const reward = MS.rewardOf(mi);
  st.done = (st.done || 0) + 1;
  st.paid = (st.paid || 0) + reward;
  const next = drawInto(st, ownsFor(e, staff), i, now, [mi.id]);
  if (!next) st.active.splice(i, 1);
  wallet.add(id, reward);
  return { mi, reward, next };
}

function onMission(action, params, ctx) {
  const { wallet, playerId: id, staff } = ctx;
  const e = wallet.entry(id);
  if (!e || !MS) return { ok: false, error: 'No account.' };
  const st = storeOf(e);
  if (action === 'get') { if (ensure(e, staff)) wallet.save(); return { ok: true }; }
  if (action === 'seen') { if (st.fresh) { delete st.fresh; wallet.save(); } return { ok: true }; }
  if (action === 'swap') {
    const i = st.active.findIndex((a) => a.id === params.id);
    if (i < 0) return { ok: false, error: "You haven't got that mission." };
    if (roundsOf(ctx.manager, id).length) return { ok: false, error: 'Not in the middle of a round: swap it in the lobby.' };
    const today = MS.dayOf();
    if (st.swapDay === today) return { ok: false, error: 'You\'ve had today\'s free swap. Another one tomorrow.' };
    const old = MS.MISSION[st.active[i].id];
    const next = drawInto(st, ownsFor(e, staff), i, Date.now(), [old.id]);
    if (!next) return { ok: false, error: 'There\'s nothing else to swap it for right now.' };
    st.swapDay = today;
    wallet.save();
    for (const g of roundsOf(ctx.manager, id)) g.missionsChanged(id);
    return { ok: true, message: `🔁 ${old.icon} ${old.name} swapped for ${next.icon} ${next.name}.`, next: next.id };
  }
  return { ok: false, error: 'Unknown.' };
}

function staffCommand(cmd, params, ctx, nameOf) {
  const { wallet } = ctx;
  const id = typeof params.playerId === 'string' ? params.playerId : '';
  if (!id) return { ok: false, error: 'Pick a player.' };
  const e = wallet.entry(id);
  const st = storeOf(e);
  const live = () => { for (const g of roundsOf(ctx.manager, id)) g.missionsChanged(id); };
  if (cmd === 'missionReset') {
    const was = st.active.map((a) => MS.MISSION[a.id]).filter(Boolean);
    st.active = [];
    st.recent = [...was.map((x) => x.id), ...st.recent].slice(0, MS.RECENT);
    ensure(e);
    wallet.saveNow();
    wallet.push(id);
    live();
    const now3 = st.active.map((a) => MS.MISSION[a.id].name);
    return { ok: true, message: `🎯 ${nameOf(id)} has three new missions: ${now3.join(', ')}.`, log: `Run from Verity: reset ${nameOf(id)}'s missions (were ${was.map((x) => x.name).join(', ') || 'none'}; now ${now3.join(', ')})` };
  }
  if (cmd === 'missionSet') {
    const mi = MS.MISSION[String(params.mission || '')];
    if (!mi) return { ok: false, error: 'Pick a mission.' };
    if (st.active.some((a) => a.id === mi.id)) return { ok: false, error: `${nameOf(id)} has ${mi.name} already.` };
    const i = Math.min(st.active.length, Math.max(0, Math.min(MS.ACTIVE - 1, Math.round(Number(params.slot) || 0))));
    const was = st.active[i] && MS.MISSION[st.active[i].id];
    st.active[i] = { id: mi.id, p: 0, at: Date.now() };
    st.recent = [mi.id, ...st.recent.filter((x) => x !== mi.id)].slice(0, MS.RECENT);
    ensure(e);
    wallet.saveNow();
    wallet.push(id);
    live();
    return { ok: true, message: `🎯 ${nameOf(id)} has ${mi.icon} ${mi.name}${was ? ` (in place of ${was.name})` : ''}.`, log: `Run from Verity: gave ${nameOf(id)} the mission ${mi.name}${was ? ` (in place of ${was.name})` : ''}` };
  }
  if (cmd === 'missionDone') {
    const i = st.active.findIndex((a) => a.id === String(params.mission || ''));
    if (i < 0) return { ok: false, error: 'They haven\'t got that mission.' };
    const r = complete(wallet, id, e, st, i);
    (st.fresh ||= []).push({ id: r.mi.id, reward: r.reward, at: Date.now() });
    st.fresh = st.fresh.slice(-5);
    wallet.saveNow();
    wallet.push(id, { earned: r.reward, why: 'mission', title: `${r.mi.icon} ${r.mi.name}` });
    live();
    return { ok: true, message: `🎯 ${nameOf(id)} finished ${r.mi.name} (+$${r.reward.toLocaleString()})${r.next ? `; next: ${r.next.name}` : ''}.`, log: `Run from Verity: completed ${nameOf(id)}'s mission ${r.mi.name} (paid $${r.reward})` };
  }
  return { ok: false, error: 'Unknown command.' };
}

const H_KEYS = () => Object.keys(MS.COUNTS).filter((k) => MS.COUNTS[k].side === 'hider' && !MS.COUNTS[k].end);
const V_KEYS = () => Object.keys(MS.COUNTS).filter((k) => MS.COUNTS[k].side === 'verity' && !MS.COUNTS[k].end);

const MissionsMixin = {
  missionsInit(players) {
    this.msn = new Map();
    const wallet = this.room && this.room.manager && this.room.manager.wallet;
    this.mWallet = wallet || null;
    if (!wallet || !MS) return;
    const humans = players.filter((p) => !p.isBot);
    this.mWeight = this.practice ? 0 : humans.length >= 2 ? 1 : MS.SOLO;
    this.mOff = null;
    this.hKeys = H_KEYS(); this.vKeys = V_KEYS();
    for (const p of humans) {
      const e = wallet.entry(p.id, p.name);
      if (!e) continue;
      const gear = wallet.gearOn(p.id, p.staff);
      if (ensure(e, gear)) wallet.save();
      this.msn.set(p.id, { id: p.id, staff: gear, pass: Boolean(wallet.passOn && wallet.passOn(p.id)), start: this.hiders.has(p.id) ? 'hider' : 'verity', last: {}, round: {}, floor: {}, done: [] });
    }
  },

  missionList(id) {
    const t = this.msn && this.msn.get(id);
    const st = t && this.mWallet && storeOf(this.mWallet.entry(id), false);
    if (!st) return null;
    return {
      ...(this.mOff && this.mOff !== 'staff' ? { off: 1 } : {}), ...(this.mWeight < 1 ? { half: 1 } : {}),
      list: st.active.map((a) => ({ id: a.id, p: this.missionShown(t, a), ...(a.best ? { best: a.best } : {}) })),
    };
  },

  missionShown(t, a) {
    const mi = MS.MISSION[a.id];
    if (!mi) return 0;
    return mi.over === 'round' ? t.round[a.id] || 0 : mi.over === 'floor' ? t.floor[a.id] || 0 : a.p || 0;
  },

  missionsChanged(id) {
    const m = this.missionList(id);
    if (m) this.emit('missions', m, id);
  },

  missionsOff(why) {
    if (!this.msn || !this.msn.size || (this.mOff || null) === (why || null)) return;
    this.missionScan(Date.now());
    this.mOff = why || null;
  },

  missionScan(now = Date.now()) {
    if (!this.msn || !this.msn.size) return;
    for (const t of this.msn.values()) {
      const h = this.hiders.get(t.id);
      if (h) {
        const ctx = { level: this.levelId, event: this.eventId, floor: this.floorId, gun: h.gun, gear: h.gear };
        for (const k of this.hKeys) {
          const cur = k === 'rode' ? h.rode || 0 : Math.min(h.stats[k] || 0, (this.payCaps && this.payCaps[k]) ?? Infinity);
          const was = t.last[k] || 0;
          if (cur > was) { t.last[k] = cur; this.missionCount(t, k, cur - was, ctx, now); }
        }
      }
      const v = this.vs.find((o) => o.id === t.id && !o.off);
      if (v) {
        const ctx = { level: this.levelId, event: this.eventId, floor: this.floorId, type: v.type, was: Boolean(v.was) };
        for (const k of this.vKeys) {
          const cur = Math.min(k === 'brains' ? this.paidBrains(v) : (v.ms && v.ms[k]) || 0, this.vCapAll ?? Infinity);
          const was = t.last[`v.${k}`] || 0;
          if (cur > was) { t.last[`v.${k}`] = cur; if (!v.bot) this.missionCount(t, k, cur - was, ctx, now); }
        }
      }
    }
  },

  gearUsed(h, was) {
    const S = h.gs || {};
    const turnedOn = (k) => !was[k] && Boolean(S[k]);
    if (!MS.USES.includes(h.gear)) return;
    if (h.gear === 'parcels') {
      if (!turnedOn('box')) return;
      const seen = (h.msBoxes ||= new Set());
      if (seen.has(S.box)) return;
      seen.add(S.box);
      h.stats.boxed = (h.stats.boxed || 0) + 1;
    }
    if (h.gear === 'hacker' && !turnedOn('hack')) return;
    h.stats.gear = (h.stats.gear || 0) + 1;
  },

  vCount(v, k, n = 1) {
    if (!v.id) return;
    (v.ms ||= {})[k] = (v.ms[k] || 0) + n;
  },

  missionCount(t, key, n, ctx, now = Date.now(), end = false) {
    if (!this.mWeight || this.mOff || !(n > 0) || t.pass) return; // (a Developer's day pass: everything's on loan, so no mission counts that round)
    const wallet = this.mWallet;
    const e = wallet.entry(t.id);
    const st = storeOf(e, false);
    if (!st) return;
    let changed = false;
    for (const a of st.active.slice()) {
      const mi = MS.MISSION[a.id];
      if (!mi || mi.count !== key || !MS.matches(mi, ctx)) continue;
      changed = true;
      if (mi.over === 'streak') { t.round[a.id] = (t.round[a.id] || 0) + n; continue; }
      const w = n * this.mWeight;
      let p;
      if (mi.over === 'round') p = t.round[a.id] = (t.round[a.id] || 0) + w;
      else if (mi.over === 'floor') p = t.floor[a.id] = (t.floor[a.id] || 0) + w;
      else p = a.p = Math.min(mi.n, (a.p || 0) + w);
      if (p >= mi.n - 1e-9) this.missionDone(t, a, now, end);
      else if (!end) this.emit('mission', { id: a.id, p, n: mi.n, by: w }, t.id);
    }
    if (changed) wallet.save();
  },

  missionDone(t, a, now, end) {
    const wallet = this.mWallet;
    const e = wallet.entry(t.id);
    const st = storeOf(e, false);
    const i = st.active.indexOf(a);
    if (i < 0) return;
    const r = complete(wallet, t.id, e, st, i, { staff: t.staff, now });
    if (!r) return;
    t.done.push({ id: r.mi.id, reward: r.reward });
    const h = this.hiders.get(t.id);
    const here = !end && this.room.players.some((p) => p.id === t.id && p.connected !== false) && (!h || h.connected !== false);
    if (!here) { (st.fresh ||= []).push({ id: r.mi.id, reward: r.reward, at: now }); st.fresh = st.fresh.slice(-5); }
    wallet.save();
    wallet.push(t.id, { earned: r.reward, why: 'mission', title: `${r.mi.icon} ${r.mi.name}`, ...(here ? { quiet: true } : {}) });
    if (here) this.emit('missionDone', { id: r.mi.id, reward: r.reward, next: r.next ? r.next.id : null, missions: this.missionList(t.id) }, t.id);
    this.addFeed('🎯', `${this.nameOf(t.id)} finished a mission: ${r.mi.name}`);
  },

  missionFloor() {
    if (!this.msn || !this.msn.size) return;
    this.missionScan(Date.now());
    for (const t of this.msn.values()) {
      const st = storeOf(this.mWallet.entry(t.id), false);
      for (const a of (st && st.active) || []) if (t.floor[a.id]) a.best = Math.max(a.best || 0, t.floor[a.id]);
      t.floor = {};
      this.missionsChanged(t.id);
    }
  },

  missionsEnd(info) {
    if (!this.msn || !this.msn.size) return;
    const now = Date.now();
    this.missionScan(now);
    const counting = this.mWeight > 0 && !this.mOff;
    for (const t of this.msn.values()) {
      if (t.pass) continue;
      const h = this.hiders.get(t.id);
      const v = this.vs.find((o) => o.id === t.id && !o.left);
      const sides = new Set();
      if (counting) {
        if (h && h.status !== 'verity') {
          sides.add('hider');
          const safe = h.status === 'escaped' || (info.lives && (h.status === 'alive' || h.status === 'grabbed'));
          const ctx = { level: this.levelId, event: this.eventId, floor: this.floorId, gun: h.gun, gear: h.gear };
          const facts = {
            safe, escaped: h.status === 'escaped', quiet: safe && !h.stats.shots, untouched: safe && !h.grabbedAt && !h.stats.swatted,
            teamSafe: safe && info.safe === info.n, nukeWin: safe && info.reason === 'nuke', floor3: (h.rode || 0) >= 2,
          };
          for (const [k, yes] of Object.entries(facts)) if (yes) this.missionCount(t, k, 1, ctx, now, true);
        } else if (h) sides.add('hider');
        if (v) {
          sides.add('verity');
          const ctx = { level: this.levelId, event: this.eventId, floor: this.floorId, type: v.type, was: Boolean(v.was) };
          const facts = { vWin: info.verityWins, vAteAll: info.verityWins && info.kept >= info.n, vClean: info.verityWins && !v.downs };
          for (const [k, yes] of Object.entries(facts)) if (yes) this.missionCount(t, k, 1, ctx, now, true);
        }
        if (info.winnerIds.includes(t.id)) this.missionCount(t, 'win', 1, { level: this.levelId, event: this.eventId, floor: this.floorId }, now, true);
      }
      const st = storeOf(this.mWallet.entry(t.id), false);
      for (const a of (st && st.active.slice()) || []) {
        const mi = MS.MISSION[a.id];
        if (!mi) continue;
        if (mi.over === 'round' && t.round[a.id]) a.best = Math.max(a.best || 0, t.round[a.id]);
        if (mi.over === 'floor' && t.floor[a.id]) a.best = Math.max(a.best || 0, t.floor[a.id]);
        if (mi.over !== 'streak' || !counting) continue;
        if (mi.side !== 'any' && !sides.has(mi.side)) continue;
        if ((t.round[a.id] || 0) >= 1) {
          a.p = Math.min(mi.n, (a.p || 0) + this.mWeight);
          if (a.p >= mi.n - 1e-9) this.missionDone(t, a, now, true);
        } else a.p = 0;
      }
      if (t.done.length && info.ranking) {
        const row = info.ranking.find((r) => r.playerId === t.id);
        const paid = t.done.reduce((s, d) => s + d.reward, 0);
        if (row) row.detail = `${row.detail} · 🎯 mission${t.done.length > 1 ? `s ×${t.done.length}` : ''} +$${paid.toLocaleString()}`;
      }
    }
    this.mWallet.save();
  },
};

module.exports = { MissionsMixin, setup, ensure, storeOf, moveWallet4, onMission, staffCommand, roundsOf, complete };
