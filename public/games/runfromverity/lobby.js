// Run from Verity — the room lobby's panel: 🧬 Upgrade Development (upgrades.js: spend what you've earned on guns,
// Verity types, abilities and upgrades to each, and pick what you bring: prompt 17 made the tree the only place for
// both, for now, so the armory's sections aren't shown here any more), what you're bringing (a chip each: click one to
// see it in the tree), then 🎯 your three missions (missionsCard). (Fun mode for you is in a round's Help → Settings.) Mounted by the room view (/js/views/room.js) for games that have
// a lobby.js. It also hands the room view Fun mode's words for the chat and the results (funtext.js).

import { openTree, closeTree } from './upgrades.js';
import { openGunsmith, closeGunsmith } from './gunsmith.js';
import { NODES, NODE, isFree, GID } from './engine/tree.js';
import { GUNS, gunBlocked } from './engine/guns.js';
import { VTYPES, DEFAULT_TYPE } from './engine/vtypes.js';
import { GEAR, DEFAULT_GEAR } from './engine/gear.js';
import { registerRoomText } from './funtext.js';
import { MISSION, TIERS, progressText, rewardOf, dayOf, SWAP } from './engine/missions.js';
import { sound } from '/js/core/sound.js';
import { confetti } from '/js/core/ui.js';
import { adventButton } from '/js/core/advent.js'; // (🎄 the advent calendar, while it's on)

// 🎯 a mission finished: a rising chime and coins (the site's sound kit: the lobby has no game audio)
sound.define('rvMission', (tone) => {
  [523, 659, 784, 1047].forEach((f, i) => tone({ freq: f, type: 'triangle', dur: 0.22, gain: 0.16, delay: i * 0.09 }));
  for (let k = 0; k < 10; k++) tone({ freq: 2400 + (k % 3) * 300, type: 'square', dur: 0.04, gain: 0.03, delay: 0.4 + k * 0.1 });
});

/**
 * 🎯 Your missions, on the lobby's panel: the three (what to do, how far along, the reward), a free swap a day, and a
 * celebration for any finished as a round ended (the wallet's `fresh`: the money counting up, a chime, confetti; then
 * the server's told it's been seen). The server counts and pays (server/games/runfromverity/missions.js).
 */
function missionsCard({ net, store, ui, gameId }) {
  const h = ui.h;
  const el = h('div.rv-missions');
  let asked = false; let busy = false; const shown = new Set();
  const stOf = () => { const w = store.state.wallet; return w && w.missions && w.missions[gameId]; };
  async function swap(id) {
    if (busy) return;
    busy = true;
    const r = await net.request('wallet:mission', { gameId, action: 'swap', id });
    busy = false;
    if (r && r.wallet) store.set({ wallet: r.wallet });
    ui.toast(r && r.ok ? r.message : (r && r.error) || "Couldn't swap it.", r && r.ok ? 'success' : 'error');
  }
  /** A finished one's tile: its name, the money counting up. Gone after a few seconds (then the server's told). */
  function wonTile(f) {
    const mi = MISSION[f.id];
    if (!mi) return null;
    const money = h('b', '+$0');
    const tile = h('div.rv-mcard.done', { style: { '--mt': (TIERS[mi.tier] || TIERS[1]).color } },
      h('div.rv-mcard-top', h('span.rv-mcard-icon', mi.icon), h('span.rv-mcard-name', mi.name)), h('div.rv-mcard-text', mi.text),
      h('div.rv-mcard-won', h('span', '🎯 MISSION COMPLETE'), money, h('div', `${mi.icon} ${mi.name}`)));
    const t0 = performance.now(); const reward = f.reward || rewardOf(mi);
    const count = () => { const k = Math.min(1, (performance.now() - t0) / 1400); money.textContent = `+$${Math.round(reward * (1 - (1 - k) ** 3)).toLocaleString()}`; if (k < 1 && tile.isConnected) requestAnimationFrame(count); };
    requestAnimationFrame(count);
    return tile;
  }
  function render() {
    const st = stOf();
    if (!st) {
      el.replaceChildren(h('div.rv-missions-head', h('b', '🎯 Missions')), h('div.rv-missions-note', 'Your three missions are on their way…'));
      if (!asked) { asked = true; net.request('wallet:mission', { gameId, action: 'get' }).then((r) => { if (r && r.wallet) store.set({ wallet: r.wallet }); }); }
      return;
    }
    const fresh = (st.fresh || []).filter((f) => !shown.has(`${f.id}@${f.at}`));
    const swapped = st.swapDay === dayOf();
    const cards = st.active.map((a) => {
      const mi = MISSION[a.id];
      if (!mi) return null;
      const T = TIERS[mi.tier] || TIERS[1];
      const one = mi.over === 'round' || mi.over === 'floor';
      const p = one ? a.best || 0 : a.p || 0;
      return h(`div.rv-mcard${fresh.length ? '.fresh' : ''}`, { style: { '--mt': T.color } },
        h('div.rv-mcard-top', h('span.rv-mcard-icon', mi.icon), h('span.rv-mcard-name', mi.name), h('span.rv-mcard-tier', T.name)),
        h('div.rv-mcard-text', `${mi.text}.${mi.side === 'verity' ? ' As Verity.' : ''}`), // (the text says "in one round", "in a row"…)
        h('span.rv-mcard-bar', h('i', { style: { width: `${Math.round(Math.min(1, p / mi.n) * 100)}%` } })),
        h('div.rv-mcard-foot',
          h('span.rv-mcard-p', one ? (a.best ? `Best ${progressText(mi, a.best)}` : `0/${mi.n}`) : `${progressText(mi, p)}${mi.over === 'streak' ? ' in a row' : ''}`),
          !swapped && SWAP.free > 0 ? h('button.rv-mcard-swap', { title: 'Swap it for another one (one free swap a day)', onclick: () => swap(a.id) }, '🔁 Swap') : null,
          h('span.rv-mcard-reward', `$${rewardOf(mi).toLocaleString()}`)));
    }).filter(Boolean);
    const won = fresh.map(wonTile).filter(Boolean);
    el.replaceChildren(
      h('div.rv-missions-head', h('b', '🎯 Missions'), h('span.rv-missions-sum', st.done ? `${st.done} done · $${(st.paid || 0).toLocaleString()} earned` : 'Finish one and it pays')),
      h('div.rv-mcards', ...won, ...cards),
      h('div.rv-missions-note', `Finish one and it pays (in a round, straight away; anything decided by how a round ends, as it ends), and a new one takes its place. ${swapped ? 'You\'ve had today\'s free swap: another tomorrow.' : 'One free 🔁 swap a day.'} On your own with only bots, everything counts half.`));
    if (fresh.length) {
      for (const f of fresh) shown.add(`${f.id}@${f.at}`);
      sound.play('rvMission');
      try { confetti({ count: 90, originY: 0.3 }); } catch { /* (best effort) */ }
      setTimeout(() => { for (const t of won) t.remove(); net.request('wallet:mission', { gameId, action: 'seen' }); }, 4200);
    }
  }
  render();
  return { el, render };
}

export default {
  mount(root, { net, store, ui, meta }) {
    registerRoomText();
    // the game's stylesheet (the lobby panel's look lives there); the game itself loads it the same way
    if (meta && meta.style && !document.querySelector(`link[data-game-style="${meta.id}"]`)) {
      document.head.append(ui.h('link', { rel: 'stylesheet', href: meta.style, 'data-game-style': meta.id }));
    }
    root.classList.add('rv-lobby-armory');
    // (🌈 Fun mode just for you isn't here any more: it's in a round's ❓ Help → Settings; the room's Mode setting too)
    // 🧬 Upgrade Development: its own button (how much of it you've unlocked, and what you've got)
    const count = ui.h('span.rv-tree-count');
    const tree = ui.h('button.rv-tree-launch', { onclick: () => openTree({}) },
      ui.h('span.rv-tree-launch-icon', '🧬'),
      ui.h('span.rv-tree-launch-text', ui.h('b', 'Upgrade Development'), ui.h('span', 'Unlock guns, Veritys, abilities and upgrades, and pick what you bring')),
      count);
    // what you're bringing: your gun, your ability, and which of him you are (picked in the tree)
    const using = ui.h('div.rv-lobby-using');
    const counted = () => {
      const w = store.state.wallet || { owned: {}, equip: {}, staff: false };
      const all = NODES.filter((n) => !isFree(n.id) && !n.staffOnly);
      const mine = w.staff ? all.length : all.filter((n) => ((w.owned && w.owned[GID]) || []).includes(n.id)).length;
      count.textContent = `${mine}/${all.length}`;
      const eq = w.equip || {};
      const gun = (!gunBlocked(w, eq[GID]) && GUNS[eq[GID]]) || GUNS.carbine; // (one that's off right now: the carbine)
      const gear = GEAR[eq[`${GID}:ability`]] || GEAR[DEFAULT_GEAR];
      const type = VTYPES[eq[`${GID}:verity`]] || VTYPES[DEFAULT_TYPE];
      const chip = (k, it, focus) => ui.h('button.rv-loadout-chip', { title: 'See it in Upgrade Development', onclick: () => openTree({ focus: NODE[focus] ? focus : 'abilities' }) },
        ui.h('span.rv-loadout-k', k), `${it.icon} ${it.name}`);
      using.replaceChildren(ui.h('span.rv-lobby-using-k', 'You bring'),
        chip('Gun', gun, gun.id), ui.h('button.rv-loadout-chip.gs', { title: 'Its parts: optics, lasers, magazines, muzzles, grips, stocks, finishes', onclick: () => openGunsmith({ gun: gun.id }) }, '🔧 Gunsmith'),
        chip('Ability', gear, gear.id), chip('As Verity', type, type.id));
    };
    counted();
    const offCount = store.on('wallet', counted);
    // 🎯 your three missions (missionsCard, above), under the tree and what you bring
    const missions = missionsCard({ net, store, ui, gameId: GID });
    const offMissions = store.on('wallet', missions.render);
    root.append(tree, using, adventButton({ small: true }), missions.el);
    return { el: root, update: () => { counted(); }, destroy: () => { offCount(); offMissions(); closeTree(); closeGunsmith(); } };
  },
};
