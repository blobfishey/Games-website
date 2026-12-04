// Run from Verity — the armory: your money, every gun, and picking the one you bring; and which Verity you are when you
// play him (the types: engine/vtypes.js). Shown in the room lobby (lobby.js) and on the start screen (hud.js: guns
// while you hide, types while you count). Picking one in a round tells the game (you can only swap while you're
// hiding, or counting). And the hiders' abilities (engine/gear.js: their own slot, `ability`, beside the gun): mountGear.
//
// Buying is in Upgrade Development (upgrades.js, engine/tree.js): every card you don't have yet opens the tree at its
// node (its price, and what it needs first), and each armory has a button for the whole tree. The armory equips.
//
// Prompt 17: NOT MOUNTED anywhere for now. The owner wanted the tree to be the only place to unlock and pick things, so
// the lobby (lobby.js) and the start screen (hud.js loadoutChips: to look at only) show what you bring, and
// picking is on the tree's cards (upgrades.js: Use this). mountArmory / mountTypes / mountGear stay here to bring back;
// traits() and treeButton() are still used.

import { GUNS, ORDER, hitsToLimb, shotsToDown, fireToDown, gunBlocked, OFF_TEXT } from './engine/guns.js';
import { VTYPES, VORDER, DEFAULT_TYPE } from './engine/vtypes.js';
import { GEAR, GEAR_ORDER, DEFAULT_GEAR } from './engine/gear.js';
import { NODE, canBuy, effectsOf, gunWith } from './engine/tree.js';
import { openTree } from './upgrades.js';

const MODE = { semi: 'Semi-auto', auto: 'Full auto', pump: 'Pump action', bolt: 'Bolt action', spin: 'Spins up', orbital: 'Orbital uplink', flame: 'Hold to spray' };

/** What a gun's like, in a line or two. */
export function traits(g) {
  if (g.mode === 'flame') { const f = fireToDown(g.id); return [`Down in ${f.head} s of fire with his head in it, ${f.body} s on his torso (up close)`, `${g.reach} m of fire · he burns after`, `${f.tank} s of fuel a tank`, 'Very loud']; }
  const k = shotsToDown(g.id); const limb = hitsToLimb(g.id); const hit = g.pellets ? 'blast' : 'hit';
  const dmg = g.mode === 'orbital' ? 'Erases him (and the walls)'
    : `Down in ${k.head} to the head or ${k.body} to the torso · ${limb === 1 ? `one ${hit}` : `${limb} ${hit}s`} for a limb (−${k.limb})`;
  const noise = g.mode === 'orbital' ? 'Everyone sees it' : g.loud <= 20 ? 'Quiet' : g.loud >= 60 ? 'Very loud' : 'Loud';
  const mag = g.mag == null ? (g.fireMs < 1000 ? 'No recharge' : 'Recharges') : g.mag === 1 ? '1 round at a time' : `${g.mag} rounds`;
  return [dmg, MODE[g.mode], mag, noise];
}

/** The button that opens Upgrade Development (at a node: focus). */
export function treeButton(h, label = '🧬 Upgrade Development', focus = null, cls = 'button.btn.btn-sm.rv-tree-open') {
  return h(cls, { title: 'Unlock guns, Verity types, abilities and upgrades', onclick: (e) => { e.stopPropagation(); openTree({ focus }); } }, label);
}

/**
 * A card's button for something you haven't got: it opens the tree at it ('next' if you can buy it now: its price;
 * locked: what it needs first). w: the wallet.
 */
function unlockButton(h, w, gameId, id) {
  const n = NODE[id];
  if (!n) return h('button.btn.btn-sm', { disabled: true }, '—');
  const owned = new Set((w.owned && w.owned[gameId]) || []);
  const next = canBuy(id, owned);
  const short = Math.max(0, n.price - (w.money || 0));
  const label = next ? `🧬 Unlock · $${n.price.toLocaleString()}` : `🔒 In the tree · $${n.price.toLocaleString()}`;
  const title = next ? (short ? `You need $${short.toLocaleString()} more` : 'Open Upgrade Development to buy it') : `Unlock ${n.parents.filter((p) => !owned.has(p) && NODE[p] && NODE[p].price !== 0).map((p) => NODE[p].name).join(' and ')} first (in Upgrade Development)`;
  const btn = treeButton(h, label, id, `button.btn.btn-sm${next && !short ? '.btn-go' : ''}`);
  btn.title = title;
  return btn;
}

/**
 * opts: { h, toast, net, store, gameId, title, current() → the gun you have now (or null: what you've picked),
 *   swapNow() → true while picking one hands it over straight away, onPick(id) (default: the wallet), compact }
 */
export function mountArmory(root, opts) {
  const { h, net, store, gameId = 'runfromverity' } = opts;
  const toast = opts.toast || (() => {});
  const el = h('div.rv-armory');
  root.append(el);
  let busy = false;
  const wallet = () => store.state.wallet || { money: 0, owned: {}, equip: {}, staff: false };
  const owns = (w, id) => w.staff || GUNS[id].price === 0 || ((w.owned[gameId] || []).includes(id));
  const picked = (w) => { const id = (opts.current && opts.current()) || w.equip[gameId] || 'carbine'; return gunBlocked(w, id, gameId) ? 'carbine' : id; }; // (one that's off right now: the carbine instead)

  const pick = async (id) => {
    if (busy) return;
    busy = true;
    try {
      if (opts.onPick) await opts.onPick(id);
      else {
        const r = await net.request('wallet:equip', { gameId, item: id });
        if (!r.ok) toast(r.error || "Couldn't pick that.", 'error');
        else toast(`${GUNS[id].icon} You'll bring the ${GUNS[id].name}.`, 'success');
      }
    } finally { busy = false; render(); }
  };

  const render = () => {
    const w = wallet();
    const mine = picked(w);
    // (staff-only guns aren't shown to anyone who doesn't have one: only staff, or someone staff gave one to)
    const fx = effectsOf(w.staff ? 'all' : (w.owned && w.owned[gameId]) || []);
    const cards = ORDER.filter((id) => !GUNS[id].staffOnly || owns(w, id)).map((id) => {
      const g = GUNS[id];
      const have = owns(w, id);
      const locked = (g.staffOnly && !have) || gunBlocked(w, id, gameId);
      let action;
      if (gunBlocked(w, id, gameId)) action = h('button.btn.btn-sm', { disabled: true, title: OFF_TEXT }, '⛔ Unavailable right now');
      else if (id === mine) action = h('button.btn.btn-sm.rv-arm-on', { disabled: true }, opts.swapNow && opts.swapNow() === false ? '✓ Next round' : '✓ In your hands');
      else if (have) action = h('button.btn.btn-sm.btn-primary', { onclick: () => pick(id) }, opts.swapNow && opts.swapNow() === false ? 'Bring it next round' : 'Use this');
      else if (locked) action = h('button.btn.btn-sm', { disabled: true, title: 'Only staff can hand this out.' }, '🛡️ Staff only');
      else action = unlockButton(h, w, gameId, id);
      const t = traits(have ? gunWith(g, fx) : g); // (yours: with your upgrades on it, its magazine and all)
      const later2 = !have && !locked && !canBuy(id, new Set((w.owned && w.owned[gameId]) || [])); // (not next in the tree yet)
      return h(`div.rv-arm-card${id === mine ? '.on' : ''}${locked || later2 ? '.locked' : ''}${have ? '.have' : ''}`, { title: g.blurb },
        h('div.rv-arm-top', h('span.rv-arm-icon', g.icon), h('div.rv-arm-name', h('b', g.name), h('span', t[1]))),
        h('div.rv-arm-traits', h('span.rv-arm-dmg', t[0]), h('span', `${t[2]} · ${t[3]}`)),
        !opts.compact && h('div.rv-arm-blurb', g.blurb),
        h('div.rv-arm-act', action));
    });
    el.replaceChildren(
      h('div.rv-arm-head',
        h('div', h('b', opts.title || '🔫 Armory'),
          h('span.rv-arm-sub', opts.swapNow && opts.swapNow() === false ? ' · you can swap guns while you hide; what you pick now is for next round' : ' · every round you play earns money; unlock more in Upgrade Development')),
        h('div.rv-arm-headr', !opts.noTreeButton && treeButton(h), h('span.chip.money-chip', `💵 $${(w.money || 0).toLocaleString()}`, w.staff ? ' · 🛡️ staff: everything' : ''))),
      h('div.rv-arm-grid', cards));
  };
  render();
  const off = store.on('wallet', render);
  return { el, update: render, destroy: () => { off(); el.remove(); } };
}

/**
 * Which Verity you are when you play him: a card for each type, bought in order (each needs the one before; the Lord
 * is staff only), and the one you've picked (its own slot in your account: it's not instead of your gun).
 * opts: as mountArmory's (current() → the type you are now, or null: what you've picked).
 */
export function mountTypes(root, opts) {
  const { h, net, store, gameId = 'runfromverity' } = opts;
  const toast = opts.toast || (() => {});
  const el = h('div.rv-armory.rv-types');
  root.append(el);
  let busy = false;
  const slot = `${gameId}:verity`;
  const wallet = () => store.state.wallet || { money: 0, owned: {}, equip: {}, staff: false };
  const owns = (w, id) => w.staff || VTYPES[id].price === 0 || ((w.owned[gameId] || []).includes(id));
  const picked = (w) => (opts.current && opts.current()) || w.equip[slot] || DEFAULT_TYPE;

  const pick = async (id) => {
    if (busy) return;
    busy = true;
    try {
      if (opts.onPick) await opts.onPick(id);
      else {
        const r = await net.request('wallet:equip', { gameId, item: id });
        if (!r.ok) toast(r.error || "Couldn't pick that.", 'error');
        else toast(`${VTYPES[id].icon} When you're Verity, you'll be ${VTYPES[id].name}.`, 'success');
      }
    } finally { busy = false; render(); }
  };

  const render = () => {
    const w = wallet();
    const mine = picked(w);
    const later = opts.swapNow && opts.swapNow() === false;
    const cards = VORDER.filter((id) => !VTYPES[id].staffOnly || owns(w, id)).map((id) => {
      const t = VTYPES[id];
      const have = owns(w, id);
      const locked = (t.staffOnly && !have) || (!have && !canBuy(id, new Set((w.owned && w.owned[gameId]) || [])));
      let action;
      if (id === mine) action = h('button.btn.btn-sm.rv-arm-on', { disabled: true }, later ? '✓ Next round' : '✓ You');
      else if (have) action = h('button.btn.btn-sm.btn-primary', { onclick: () => pick(id) }, later ? 'Be this next round' : 'Be this one');
      else if (t.staffOnly) action = h('button.btn.btn-sm', { disabled: true, title: 'Only staff can be this one (or hand it out).' }, '🛡️ Staff only');
      else action = unlockButton(h, w, gameId, id);
      return h(`div.rv-arm-card.rv-type${id === mine ? '.on' : ''}${locked ? '.locked' : ''}${have ? '.have' : ''}`, { title: t.blurb, style: { '--vt': t.color } },
        h('div.rv-arm-top', h('span.rv-arm-icon', t.icon), h('div.rv-arm-name', h('b', t.name), h('span', t.staffOnly ? 'Staff only' : t.price ? `$${t.price.toLocaleString()}` : 'Free'))),
        h('div.rv-arm-traits', h('span.rv-arm-dmg', t.perk)),
        !opts.compact && h('div.rv-arm-blurb', t.blurb),
        h('div.rv-arm-act', action));
    });
    el.replaceChildren(
      h('div.rv-arm-head',
        h('div', h('b', opts.title || '🫥 Which Verity you are'),
          h('span.rv-arm-sub', later ? ' · you can change while you count; what you pick now is for next round' : ' · when you play him (unlocked in Upgrade Development, each after the one before)')),
        h('div.rv-arm-headr', !opts.noTreeButton && treeButton(h), h('span.chip.money-chip', `💵 $${(w.money || 0).toLocaleString()}`, w.staff ? ' · 🛡️ staff: every one' : ''))),
      h('div.rv-arm-grid', cards));
  };
  render();
  const off = store.on('wallet', render);
  return { el, update: render, destroy: () => { off(); el.remove(); } };
}

/**
 * Your ability (engine/gear.js): a card for each, bought up the ladder (each needs the one before), and the one you've
 * picked (its own slot in your account, `ability`: beside your gun, not instead of it). Each card says what it does and
 * what it costs you. opts: as mountArmory's (current() → the one you have now, or null: what you've picked).
 */
export function mountGear(root, opts) {
  const { h, net, store, gameId = 'runfromverity' } = opts;
  const toast = opts.toast || (() => {});
  const el = h('div.rv-armory.rv-gear');
  root.append(el);
  let busy = false;
  const slot = `${gameId}:ability`;
  const wallet = () => store.state.wallet || { money: 0, owned: {}, equip: {}, staff: false };
  const owns = (w, id) => w.staff || GEAR[id].price === 0 || ((w.owned[gameId] || []).includes(id));
  const picked = (w) => (opts.current && opts.current()) || w.equip[slot] || DEFAULT_GEAR;

  const pick = async (id) => {
    if (busy) return;
    busy = true;
    try {
      if (opts.onPick) await opts.onPick(id);
      else {
        const r = await net.request('wallet:equip', { gameId, item: id });
        if (!r.ok) toast(r.error || "Couldn't pick that.", 'error');
        else toast(id === DEFAULT_GEAR ? 'No ability next round.' : `${GEAR[id].icon} You'll bring ${GEAR[id].name}.`, 'success');
      }
    } finally { busy = false; render(); }
  };

  const render = () => {
    const w = wallet();
    const mine = picked(w);
    const later = opts.swapNow && opts.swapNow() === false;
    const cards = GEAR_ORDER.map((id) => {
      const g = GEAR[id];
      const have = owns(w, id);
      const before = !have && !canBuy(id, new Set((w.owned && w.owned[gameId]) || []));
      let action;
      if (id === mine) action = h('button.btn.btn-sm.rv-arm-on', { disabled: true }, later ? '✓ Next round' : id === DEFAULT_GEAR ? '✓ None' : '✓ Yours');
      else if (have) action = h('button.btn.btn-sm.btn-primary', { onclick: () => pick(id) }, later ? 'Bring it next round' : id === DEFAULT_GEAR ? 'Go without' : 'Use this');
      else action = unlockButton(h, w, gameId, id);
      return h(`div.rv-arm-card.rv-gear-item${id === mine ? '.on' : ''}${before ? '.locked' : ''}${have ? '.have' : ''}`, { title: g.blurb },
        h('div.rv-arm-top', h('span.rv-arm-icon', g.icon), h('div.rv-arm-name', h('b', g.name), h('span', g.price ? `$${g.price.toLocaleString()}` : 'Free'))),
        h('div.rv-arm-traits', h('span.rv-arm-dmg', g.perk), id !== DEFAULT_GEAR && h('span.rv-arm-cost', `⚖️ ${g.cost}`)),
        !opts.compact && h('div.rv-arm-blurb', g.blurb),
        h('div.rv-arm-act', action));
    });
    el.replaceChildren(
      h('div.rv-arm-head',
        h('div', h('b', opts.title || '⭐ Abilities'),
          h('span.rv-arm-sub', later ? ' · you can change while you hide at the start; what you pick now is for next round' : ' · for hiding: one at a time, beside your gun (unlocked in Upgrade Development)')),
        h('div.rv-arm-headr', !opts.noTreeButton && treeButton(h), h('span.chip.money-chip', `💵 $${(w.money || 0).toLocaleString()}`, w.staff ? ' · 🛡️ staff: every one' : ''))),
      h('div.rv-arm-grid', cards));
  };
  render();
  const off = store.on('wallet', render);
  return { el, update: render, destroy: () => { off(); el.remove(); } };
}
