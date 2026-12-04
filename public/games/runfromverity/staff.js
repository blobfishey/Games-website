// Run from Verity staff tools: everyone's money, guns, abilities, Verity types and upgrades (any node of the upgrade
// tree, engine/tree.js: giving one gives the way to it too; taking one takes what's after it). Mounted in the staff panel's "Game tools" tab;
// talks to RunFromVerity.onStaffCommand on the server (which reaches the site's wallet: core/Wallet.js). To hand someone
// a gun in a round that's going on right now, use the room's "Give a gun…" action instead ("Give an ability…" for an
// ability, and "Change a Verity's type…" to make one of a round's Veritys another type). And their 🎯 missions: see the
// three and how far along, reset them (three new ones), or complete one (paid, as if they'd done it): logged.

import { MISSION, TIERS, progressText, rewardOf } from './engine/missions.js';

export default {
  mount(root, { command, ui }) {
    const { h, clear, toast } = ui;
    let data = { accounts: [], guns: [], types: [], gear: [], nodes: [] };
    let filter = '';
    const list = h('div', { style: { display: 'grid', gap: '8px', marginTop: '10px' } });
    const search = h('input.input', { placeholder: 'Find a player…', 'aria-label': 'Find a player', oninput: () => { filter = search.value.trim().toLowerCase(); render(); } });

    async function load() {
      const r = await command('accounts', {}, { quiet: true });
      if (!r.ok) return;
      data = r;
      render();
    }

    async function act(cmd, params, after = load) {
      const r = await command(cmd, params, { quiet: true });
      if (!r.ok) { toast(r.error || 'That didn\'t work.', 'error'); return; }
      if (r.message) toast(r.message, 'success');
      after();
    }

    function row(a) {
      const amount = h('input.input', { type: 'number', value: 500, style: { width: '96px' }, 'aria-label': `Money for ${a.name}` });
      const gun = h('select.input', { style: { width: 'auto' }, 'aria-label': `Gun for ${a.name}` },
        data.guns.map((g) => h('option', { value: g.id }, `${g.icon} ${g.name}${g.staffOnly ? ' (staff)' : g.price ? ` ($${g.price})` : ''}`)));
      gun.value = 'orbital';
      const type = h('select.input', { style: { width: 'auto' }, 'aria-label': `Verity type for ${a.name}` },
        (data.types || []).map((t) => h('option', { value: t.id }, `${t.icon} ${t.name}${t.staffOnly ? ' (staff)' : t.price ? ` ($${t.price})` : ''}`)));
      if (data.types && data.types.length) type.value = data.types[data.types.length - 1].id;
      const gear = h('select.input', { style: { width: 'auto' }, 'aria-label': `Ability for ${a.name}` },
        (data.gear || []).map((g) => h('option', { value: g.id }, `${g.icon} ${g.name} ($${g.price})`)));
      if (data.gear && data.gear.length) gear.value = data.gear[data.gear.length - 1].id;
      const BR = { guns: '🔫', veritys: '🫥', abilities: '✨' };
      const node = h('select.input', { style: { width: 'auto' }, 'aria-label': `Upgrade for ${a.name}` },
        (data.nodes || []).map((n) => h('option', { value: n.id }, `${BR[n.branch] || ''} ${n.icon} ${n.name} ($${n.price})`)));
      const misPick = h('select.input', { style: { width: 'auto', maxWidth: '240px' }, 'aria-label': `Mission for ${a.name}` },
        Object.values(MISSION).map((m) => h('option', { value: m.id }, `${m.icon} ${m.name} (${(TIERS[m.tier] || TIERS[1]).name}, $${rewardOf(m)})`)));
      const misSlot = h('select.input', { style: { width: 'auto' }, 'aria-label': `Which of ${a.name}'s missions it replaces` }, [0, 1, 2].map((i) => h('option', { value: i }, `in place of #${i + 1}`)));
      const ups = (data.nodes || []).filter((n) => (a.nodes || []).includes(n.id));
      const gears =(data.gear || []).filter((g) => (a.gear || []).includes(g.id));
      const owned = data.guns.filter((g) => a.guns.includes(g.id));
      const types = (data.types || []).filter((t) => (a.types || []).includes(t.id));
      return h('div.card.card-pad', { style: { padding: '10px 12px' } },
        h('div.row.wrap', { style: { justifyContent: 'space-between', gap: '8px' } },
          h('div', h('b', `${a.avatar} ${a.name}`), a.online && h('span.chip.live', { style: { marginLeft: '6px' } }, 'online'), a.staff && h('span.chip', { style: { marginLeft: '6px' } }, '🛡️ staff')),
          h('span.chip.money-chip', `💵 $${a.money.toLocaleString()}`)),
        h('div.hint', { style: { margin: '6px 0' } },
          owned.length ? owned.map((g) => h('span.chip', { style: { marginRight: '4px' } }, `${g.icon} ${g.name}`, a.equipped === g.id ? ' ✓' : '',
            h('button', { title: `Take the ${g.name} away`, style: { marginLeft: '4px', background: 'none', border: 'none', cursor: 'pointer', color: 'inherit' }, onclick: () => act('revoke', { playerId: a.id, gun: g.id }) }, '×')))
            : 'Only the laser carbine (everyone has it).',
          types.length ? h('div', { style: { marginTop: '4px' } }, types.map((t) => h('span.chip', { style: { marginRight: '4px' } }, `${t.icon} ${t.name}`, a.vtype === t.id ? ' ✓' : '',
            h('button', { title: `Take ${t.name} away`, style: { marginLeft: '4px', background: 'none', border: 'none', cursor: 'pointer', color: 'inherit' }, onclick: () => act('revoke', { playerId: a.id, type: t.id }) }, '×')))) : null,
          gears.length ? h('div', { style: { marginTop: '4px' } }, gears.map((g) => h('span.chip', { style: { marginRight: '4px' } }, `${g.icon} ${g.name}`, a.ability === g.id ? ' ✓' : '',
            h('button', { title: `Take ${g.name} away`, style: { marginLeft: '4px', background: 'none', border: 'none', cursor: 'pointer', color: 'inherit' }, onclick: () => act('revoke', { playerId: a.id, gear: g.id }) }, '×')))) : null,
          ups.length ? h('div', { style: { marginTop: '4px' } }, '🧬 ', ups.map((n) => h('span.chip', { style: { marginRight: '4px' } }, `${n.icon} ${n.name}`,
            h('button', { title: `Take ${n.name} away (and anything after it)`, style: { marginLeft: '4px', background: 'none', border: 'none', cursor: 'pointer', color: 'inherit' }, onclick: () => act('revoke', { playerId: a.id, node: n.id }) }, '×')))) : null),
        h('div.row.wrap', { style: { gap: '6px' } },
          amount,
          h('button.btn.btn-sm', { onclick: () => act('money', { playerId: a.id, add: Number(amount.value) }) }, '💵 Give'),
          h('button.btn.btn-sm.btn-ghost', { onclick: () => act('money', { playerId: a.id, set: Number(amount.value) }) }, 'Set to'),
          h('span', { style: { width: '10px' } }),
          gun,
          h('button.btn.btn-sm.btn-primary', { onclick: () => act('grant', { playerId: a.id, gun: gun.value, equip: true }) }, '🔫 Give gun'),
          type,
          h('button.btn.btn-sm', { onclick: () => act('grant', { playerId: a.id, type: type.value, equip: true }) }, '🫥 Give type'),
          gear,
          h('button.btn.btn-sm', { onclick: () => act('grant', { playerId: a.id, gear: gear.value, equip: true }) }, '⭐ Give ability'),
          node,
          h('button.btn.btn-sm', { title: 'Give this upgrade (and everything on the way to it in the tree)', onclick: () => act('grant', { playerId: a.id, node: node.value }) }, '🧬 Give upgrade')),
        // 🎯 their missions: the three, how far along; complete one (✓: paid), or three new ones
        h('div.row.wrap', { style: { gap: '6px', marginTop: '6px', alignItems: 'center' } },
          h('span.hint', `🎯 Missions${a.missions ? ` (${a.missions.done} done, $${(a.missions.paid || 0).toLocaleString()} paid)` : ''}:`),
          ...((a.missions && a.missions.list) || []).map((m) => {
            const mi = MISSION[m.id];
            if (!mi) return null;
            const one = mi.over === 'round' || mi.over === 'floor';
            return h('span.chip', { title: `${mi.text} · ${(TIERS[mi.tier] || TIERS[1]).name} · $${rewardOf(mi)}`, style: { marginRight: '2px' } },
              `${mi.icon} ${mi.name} ${one ? (m.best ? `best ${progressText(mi, m.best)}` : `0/${mi.n}`) : progressText(mi, m.p)}`,
              h('button', { title: `Complete it: they're paid $${rewardOf(mi)} and get the next one`, style: { marginLeft: '4px', background: 'none', border: 'none', cursor: 'pointer', color: 'inherit' }, onclick: () => act('missionDone', { playerId: a.id, mission: m.id }) }, '✓'));
          }),
          h('button.btn.btn-sm.btn-ghost', { title: 'Three new missions, from nothing', onclick: () => act('missionReset', { playerId: a.id }) }, '🎯 Reset missions'),
          misPick, misSlot,
          h('button.btn.btn-sm.btn-ghost', { title: 'Give them this mission in place of the one in that slot (from nothing)', onclick: () => act('missionSet', { playerId: a.id, mission: misPick.value, slot: Number(misSlot.value) }) }, '🎯 Give')),
        // toggles, kept on their account (they're never told)
        h('div.row.wrap', { style: { gap: '6px', marginTop: '6px' } },
          h(`button.btn.btn-sm${a.never ? '.btn-primary' : '.btn-ghost'}`, { title: 'They always hide: never Verity, whatever the setting, a pick or the elevator', 'aria-pressed': String(Boolean(a.never)), onclick: () => act('never', { playerId: a.id, on: !a.never }) }, a.never ? '🚫 Never Verity: on' : '🚫 Never Verity: off'),
          h(`button.btn.btn-sm${a.obesity ? '.btn-primary' : '.btn-ghost'}`, { title: 'Obesity whenever they play Verity (the same as /alwaysobesity)', 'aria-pressed': String(Boolean(a.obesity)), onclick: () => act('obesity', { playerId: a.id, on: !a.obesity }) }, a.obesity ? '🍩 Always Obesity: on' : '🍩 Always Obesity: off')));
    }

    function render() {
      clear(list);
      const rows = data.accounts.filter((a) => !filter || a.name.toLowerCase().includes(filter) || a.id.toLowerCase().includes(filter));
      if (!rows.length) list.append(h('div.hint', data.accounts.length ? 'Nobody matches.' : 'No accounts yet (everyone gets one when they first connect).'));
      for (const a of rows.slice(0, 60)) list.append(row(a));
    }

    root.append(
      h('p.hint', 'Everyone earns money playing (Run from Verity pays most), and spends it in 🧬 Upgrade Development (its tree of guns, Verity types, abilities and upgrades). Give money, or give anyone any gun, ability, Verity type or upgrade to keep, the orbital strike cannon and Lord Verity too (staff always have every one). Giving one gives everything on the way to it in the tree; taking one (×) takes everything after it that needs it. Upgrades count from their next round. To hand someone a gun or an ability just for the round that\'s going on, use that room\'s "Give a gun…" or "Give an ability…" (and "Change a Verity\'s type…" for one of its Veritys). 🎯 Missions: everyone has three; ✓ completes one (they\'re paid its reward and get the next), 🎯 Reset gives them three new ones. Both are logged.'),
      h('div.row', { style: { gap: '8px' } }, search, h('button.btn.btn-sm', { onclick: load }, '↻ Refresh')),
      list);
    load();
  },
};
