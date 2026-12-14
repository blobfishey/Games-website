'use strict';

const MI = require('./missions');

const GID = 'runfromverity';

function command(cmd, params, ctx, { G, VT, GR, TR, MS, read }) {
  const { wallet, manager, state } = ctx;
  if (!wallet) return { ok: false, error: 'There is no wallet on this server.' };
  const id = typeof params.playerId === 'string' ? params.playerId : '';
  const accounts = (state.accounts ||= new Map());
  const of = (pid) => { let a = accounts.get(pid); if (!a) accounts.set(pid, (a = { add: new Set(), drop: new Set(), equip: {} })); return a; };
  const entry = (pid) => wallet.data.players[pid];
  const owned = (pid) => {
    const a = accounts.get(pid);
    const s = new Set(wallet.ownedIn(pid, GID));
    if (a) { for (const x of a.drop) s.delete(x); for (const x of a.add) s.add(x); }
    return s;
  };
  const online = (pid) => [...manager.socketsFor(pid)].map((s) => s.data.profile).find(Boolean);
  const nameOf = (pid) => (online(pid) || {}).name || (entry(pid) || {}).name || pid;
  const money = (pid) => { const a = accounts.get(pid); return a && a.money !== undefined ? a.money : (entry(pid) || {}).money || 0; };
  const missions = (pid) => {
    const a = accounts.get(pid);
    if (a && a.missions) return a.missions;
    const st = MI.storeOf(entry(pid), false);
    return { list: st ? st.active.map((x) => ({ id: x.id, p: x.p || 0, ...(x.best ? { best: x.best } : {}) })) : [], done: (st && st.done) || 0, paid: (st && st.paid) || 0 };
  };
  const draw = (list, i, not = []) => MS.drawMission(list.filter((_, k) => k !== i).map((x) => ({ id: x.id })), not, { owns: () => true });

  if (cmd === 'accounts') {
    const out = read('accounts');
    for (const row of out.accounts || []) {
      row.staff = Boolean((online(row.id) || {}).staffView);
      const a = accounts.get(row.id);
      if (!a) continue;
      const mine = [...owned(row.id)];
      Object.assign(row, {
        money: money(row.id),
        guns: mine.filter((x) => G.GUNS[x]), types: mine.filter((x) => VT.VTYPES[x]), gear: mine.filter((x) => GR.GEAR[x]),
        nodes: mine.filter((x) => TR.NODE[x] && !TR.NODE[x].item),
      });
      if (a.never !== undefined) row.never = a.never;
      if (a.obesity !== undefined) row.obesity = a.obesity;
      if (a.missions) row.missions = a.missions;
      if (a.equip.gun) row.equipped = a.equip.gun;
      if (a.equip.type) row.vtype = a.equip.type;
      if (a.equip.gear) row.ability = a.equip.gear;
    }
    return out;
  }
  if (!['money', 'grant', 'revoke', 'never', 'obesity', 'missionReset', 'missionDone', 'missionSet'].includes(cmd)) return { ok: false, error: 'Unknown command.' };
  switch (cmd) {
    case 'money': {
      if (!id) return { ok: false, error: 'Pick a player.' };
      const add = Number(params.add); const set = Number(params.set);
      let now;
      if (params.set != null && params.set !== '' && Number.isFinite(set)) now = set;
      else if (Number.isFinite(add) && add) now = money(id) + add;
      else return { ok: false, error: 'How much?' };
      now = of(id).money = Math.max(0, Math.min(1e9, Math.round(now)));
      return { ok: true, message: `${nameOf(id)} has $${now.toLocaleString()}`, log: `Run from Verity: set ${nameOf(id)}'s money to $${now}` };
    }
    case 'grant': {
      const item = String(params.node || params.gear || params.type || params.gun || '');
      const n = TR.NODE[item];
      if (!id || !n || TR.isFree(item)) return { ok: false, error: params.node ? 'Pick a player and an upgrade.' : params.gear ? 'Pick a player and an ability.' : params.type ? 'Pick a player and a Verity type.' : 'Pick a player and a gun.' };
      const had = owned(id);
      const way = [...TR.ancestors(item).filter((x) => !TR.isFree(x)).reverse(), item];
      const a = of(id);
      for (const x of way) { a.add.add(x); a.drop.delete(x); }
      if (params.equip && n.item) a.equip[n.item.kind] = item;
      const more = way.filter((x) => x !== item && !had.has(x)).map((x) => TR.NODE[x].name);
      const name = n.item && n.item.kind !== 'type' ? `the ${n.name}` : n.name;
      return { ok: true, message: `${nameOf(id)} has ${name}${more.length ? ` (and ${more.length} on the way to it)` : ''}${params.equip && n.item ? ' (equipped)' : ''}`, log: `Run from Verity: gave ${nameOf(id)} ${name}${more.length ? ` (and on the way: ${more.join(', ')})` : ''}` };
    }
    case 'revoke': {
      const item = String(params.node || params.gear || params.type || params.gun || '');
      const n = TR.NODE[item];
      if (!id || !n || TR.isFree(item)) return { ok: false, error: params.node ? 'Pick a player and an upgrade.' : params.gear ? 'Pick a player and an ability.' : 'Pick a player and a gun.' };
      const had = owned(id);
      const after = TR.descendants(item).filter((x) => had.has(x));
      const a = of(id);
      for (const x of [item, ...after]) { a.drop.add(x); a.add.delete(x); }
      const name = n.item && n.item.kind !== 'type' ? `the ${n.name}` : n.name;
      return { ok: true, message: `Took ${name} from ${nameOf(id)}${after.length ? ` (and the ${after.length} after it)` : ''}`, log: `Run from Verity: took ${name} from ${nameOf(id)}${after.length ? ` (and after it: ${after.map((x) => TR.NODE[x].name).join(', ')})` : ''}` };
    }
    case 'never': {
      if (!id) return { ok: false, error: 'Pick a player.' };
      const on = (of(id).never = Boolean(params.on));
      return on
        ? { ok: true, message: `🚫 ${nameOf(id)} never plays Verity now (from their next round).`, log: `Run from Verity: ${nameOf(id)} never plays Verity` }
        : { ok: true, message: `${nameOf(id)} can play Verity again.`, log: `Run from Verity: ${nameOf(id)} can play Verity again` };
    }
    case 'obesity': {
      if (!id) return { ok: false, error: 'Pick a player.' };
      const on = (of(id).obesity = Boolean(params.on));
      return on
        ? { ok: true, message: `🍩 ${nameOf(id)} is Obesity every time they play Verity (from their next round).`, log: `Run from Verity: ${nameOf(id)} is always Obesity` }
        : { ok: true, message: `${nameOf(id)} picks their own Verity again (from their next round).`, log: `Run from Verity: ${nameOf(id)} picks their own Verity again` };
    }
    default: {
      if (!id) return { ok: false, error: 'Pick a player.' };
      const m = missions(id);
      const list = m.list.slice();
      const keep = (extra = {}) => { of(id).missions = { ...m, ...extra, list }; };
      if (cmd === 'missionReset') {
        const was = list.map((a) => MS.MISSION[a.id]).filter(Boolean);
        list.length = 0;
        for (let i = 0; i < MS.ACTIVE; i++) { const mi = draw(list, i, was.map((x) => x.id)); if (mi) list.push({ id: mi.id, p: 0 }); }
        keep();
        const now3 = list.map((a) => MS.MISSION[a.id].name);
        return { ok: true, message: `🎯 ${nameOf(id)} has three new missions: ${now3.join(', ')}.`, log: `Run from Verity: reset ${nameOf(id)}'s missions (were ${was.map((x) => x.name).join(', ') || 'none'}; now ${now3.join(', ')})` };
      }
      if (cmd === 'missionSet') {
        const mi = MS.MISSION[String(params.mission || '')];
        if (!mi) return { ok: false, error: 'Pick a mission.' };
        if (list.some((a) => a.id === mi.id)) return { ok: false, error: `${nameOf(id)} has ${mi.name} already.` };
        const i = Math.min(list.length, Math.max(0, Math.min(MS.ACTIVE - 1, Math.round(Number(params.slot) || 0))));
        const was = list[i] && MS.MISSION[list[i].id];
        list[i] = { id: mi.id, p: 0 };
        keep();
        return { ok: true, message: `🎯 ${nameOf(id)} has ${mi.icon} ${mi.name}${was ? ` (in place of ${was.name})` : ''}.`, log: `Run from Verity: gave ${nameOf(id)} the mission ${mi.name}${was ? ` (in place of ${was.name})` : ''}` };
      }
      const i = list.findIndex((a) => a.id === String(params.mission || ''));
      const mi = i >= 0 && MS.MISSION[list[i].id];
      if (!mi) return { ok: false, error: 'They haven\'t got that mission.' };
      const reward = MS.rewardOf(mi);
      const next = draw(list, i, [mi.id]);
      if (next) list[i] = { id: next.id, p: 0 }; else list.splice(i, 1);
      of(id).money = money(id) + reward;
      keep({ done: m.done + 1, paid: m.paid + reward });
      return { ok: true, message: `🎯 ${nameOf(id)} finished ${mi.name} (+$${reward.toLocaleString()})${next ? `; next: ${next.name}` : ''}.`, log: `Run from Verity: completed ${nameOf(id)}'s mission ${mi.name} (paid $${reward})` };
    }
  }
}

function gunsmith(action, { gun, slot, part, kit }, { wallet, playerId, kits, real }, { AT }) {
  if (action === 'skin' || !AT.FITS[gun]) return null;
  if (real) { delete kits[gun]; return null; }
  const now = { ...AT.defaultKit(gun), ...wallet.attachments(playerId, GID)[gun], ...kits[gun] };
  if (action === 'reset') return { ok: true, kit: (kits[gun] = AT.defaultKit(gun)), when: null };
  if (action === 'buy' || action === 'fit') {
    if (!AT.fits(gun, slot, part)) return null;
    kits[gun] = { ...now, [slot]: part };
    return { ok: true, ...(action === 'buy' ? { bought: AT.itemId(gun, slot, part) } : {}), kit: kits[gun], when: null };
  }
  if (action === 'save') {
    const want = AT.defaultKit(gun);
    for (const sl of AT.SLOTS) if (kit && kit[sl] != null && AT.fits(gun, sl, String(kit[sl]))) want[sl] = String(kit[sl]);
    return { ok: true, kit: (kits[gun] = want), when: null };
  }
  return null;
}

module.exports = { command, gunsmith };
