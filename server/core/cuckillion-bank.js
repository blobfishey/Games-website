'use strict';

const norm = (s) => String(s == null ? '' : s)
  .normalize('NFKD').replace(/[̀-ͯ]/g, '')
  .toLowerCase().replace(/&/g, ' and ').replace(/['’`]/g, '')
  .replace(/[^a-z0-9]+/g, ' ').trim().replace(/\s+/g, ' ');
const bare = (s) => norm(s).replace(/^(the|a|an) /, '');

function distance(a, b, cap) {
  if (Math.abs(a.length - b.length) > cap) return cap + 1;
  let prev = Array.from({ length: b.length + 1 }, (_v, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    let low = i;
    for (let j = 1; j <= b.length; j++) {
      const v = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      row.push(v);
      if (v < low) low = v;
    }
    if (low > cap) return cap + 1;
    prev = row;
  }
  return prev[b.length];
}

function entry(key, label, pts, names = [], extra = {}) {
  const set = new Set([bare(label), ...names.map(bare)].filter(Boolean));
  return { key, label, pts, names: [...set], ...extra };
}

function match(entries, text) {
  const t = bare(text);
  if (!t || t.length > 80) return null;
  for (const e of entries) if (e.names.includes(t)) return e;
  const padded = ` ${t} `;
  let found = null;
  let size = 0;
  let clash = false;
  for (const e of entries) {
    for (const a of e.names) {
      if (a.length < 4 || /^[0-9 ]+$/.test(a) || !padded.includes(` ${a} `)) continue;
      if (a.length > size) { size = a.length; found = e; clash = false; } else if (a.length === size && found !== e) clash = true;
    }
  }
  if (found && !clash) return found;
  let best = null;
  let low = 99;
  let tie = false;
  for (const e of entries) {
    for (const a of e.names) {
      if (a.length < 5 || /[0-9]/.test(a)) continue;
      const cap = a.length <= 8 ? 1 : 2;
      const d = distance(t, a, cap);
      if (d > cap) continue;
      if (d < low) { low = d; best = e; tie = false; } else if (d === low && best !== e) tie = true;
    }
  }
  return best && !tie ? best : null;
}

const TIERS = [
  [120, 'Common', 'Everyone says that one.'],
  [240, 'Uncommon', 'A decent find.'],
  [420, 'Rare', 'Not many would think of that.'],
  [650, 'Very rare', 'You really know your Verity.'],
  [Infinity, 'One in a Cuckillion', 'Hardly anyone would ever say that!'],
];
const tierOf = (pts) => {
  const i = TIERS.findIndex(([max]) => pts < max);
  return { rank: i, name: TIERS[i][1], text: TIERS[i][2] };
};

function ranked(list, order, first, last) {
  const known = order.filter((id) => list.some((x) => x.id === id));
  const rest = list.filter((x) => !known.includes(x.id)).map((x) => x.id);
  const all = [...known, ...rest];
  const out = new Map();
  all.forEach((id, i) => out.set(id, Math.round(first + (last - first) * (all.length > 1 ? i / (all.length - 1) : 0))));
  return out;
}

const ALIAS = {
  level0: ['lobby', 'level 0', 'level0', 'backrooms', 'level zero', '0'],
  level1: ['habitable zone', 'level 1', 'level1', 'level one', '1'],
  level2: ['pipe dreams', 'level 2', 'level2', 'sewers', 'sewer', 'pipes', '2'],
  level3: ['electrical station', 'level 3', 'level3', 'electrical', 'power station', '3'],
  level5: ['terror hotel', 'level 5', 'level5', 'hotel', '5'],
  military: ['military complex', 'military', 'b9', 'level b9', 'military base'],
  containment: ['larkmoor annex', 'larkmoor', 'annex', 'k3', 'level k3', 'containment'],
  poolrooms: ['poolrooms', 'pool rooms', 'pools', 'level 37', '37', 'pool'],
  mall: ['abandoned mall', 'mall', 'lg', 'level lg'],
  subway: ['night subway', 'subway', 'n1', 'level n1', 'metro'],
  warehouse: ['warehouse', 'floor 2', 'floor two'],
  glitch: ['glitch', 'the glitch level'],
};
const LEVEL_ORDER = ['level0', 'poolrooms', 'level1', 'level5', 'level2', 'level3', 'mall', 'subway', 'military', 'containment', 'warehouse', 'glitch'];

const GUN_ALIAS = {
  carbine: ['laser carbine', 'carbine', 'laser', 'laser gun'],
  pistol: ['suppressed pistol', 'pistol'],
  revolver: ['magnum revolver', 'magnum', 'revolver', 'six shooter'],
  shotgun: ['pump shotgun', 'shotgun', 'pump'],
  rifle: ['assault rifle', 'rifle'],
  minigun: ['minigun', 'mini gun'],
  flamer: ['flamethrower', 'flame thrower', 'flamer'],
  sniper: ['sniper rifle', 'sniper'],
  rpg: ['rocket launcher', 'rpg', 'rocket'],
  orbital: ['orbital strike cannon', 'orbital cannon', 'orbital', 'orbital strike'],
};
const GUN_PTS = { sniper: 80, rpg: 110, revolver: 130, shotgun: 170, carbine: 330 };

const VERITY_ALIAS = { baby: ['baby verity', 'baby', 'little verity'], lord: ['lord verity', 'lord'], verity: ['verity', 'normal verity', 'regular verity', 'classic verity', 'original verity'] };
const VERITY_PTS = { verity: 30, lovity: 140, baby: 170, falsity: 210, cruelty: 260, lord: 330 };

const EVENT_ALIAS = {
  dark: ['dark', 'lights out'], bloodmoon: ['blood moon', 'bloodmoon'], dontblink: ['dont blink', 'dont blink event', 'blink'],
  roulette: ['gun roulette', 'roulette'], drops: ['supply drops', 'drops', 'supply drop'], doubletrouble: ['double trouble'],
  hunting: ['hunting season', 'hunting'], closing: ['closing dark', 'the closing dark'], turncoat: ['turncoat'],
  otherside: ['other side', 'the other side'], doppel: ['doppelganger', 'doppel'], cardboard: ['cardboard kingdom', 'cardboard'],
  crumbling: ['crumbling', 'the crumbling'], haunted: ['haunted', 'haunting'], mist: ['mist', 'the mist'], payday: ['payday', 'pay day'],
};
const EVENT_ORDER = ['dark', 'bloodmoon', 'infection', 'warzone', 'payday', 'haunted', 'colossus', 'dontblink', 'hunting', 'doubletrouble', 'mist', 'drops', 'adrenaline', 'glitch', 'roulette', 'shrunk', 'cashout', 'closing', 'turncoat', 'otherside', 'doppel', 'crumbling', 'cardboard'];

const GEAR_ALIAS = {
  flashbang: ['flashbangs', 'flashbang', 'flash bang', 'flash'], medkit: ['med kit', 'medkit', 'health kit', 'first aid'], shield: ['riot shield', 'shield'],
  invis: ['invisibility', 'invisible', 'invis', 'cloak'], hacker: ['hacker laptop', 'hacker', 'laptop', 'hack'], decoy: ['noisemaker', 'noise maker', 'decoy'],
  tracker: ['motion tracker', 'tracker', 'motion sensor'], nvg: ['night vision goggles', 'night vision', 'goggles', 'nvg'], stim: ['adrenaline shot', 'adrenaline', 'stim', 'syringe'],
  reload: ['quick reload', 'reload', 'fast reload'], toolkit: ['toolkit', 'tool kit', 'tools'], barricade: ['barricade kit', 'barricade', 'barricades'],
  silencer: ['silencer', 'suppressor'], excess: ['bullet excess', 'excess', 'extra ammo'], parcels: ['verity 2', 'verity two', 'parcels', 'parcel'],
};
const GEAR_PTS = { flashbang: 40, medkit: 55, shield: 70, invis: 80, hacker: 90, decoy: 100, tracker: 110, nvg: 125, stim: 140, reload: 170, toolkit: 190, barricade: 200, silencer: 230, excess: 260, parcels: 300 };

const MISSION_PTS = { 1: 260, 2: 380, 3: 520, 4: 680 };

const SKINS = [
  ['candy', 'Candy Cane', ['candy cane', 'candy', 'candycane'], 60],
  ['present', 'Wrapped Present', ['wrapped present', 'present'], 200],
  ['frost', 'Frostbite', ['frostbite', 'frost'], 120],
];

function build({ levels, guns, verity, events, gear, missions, players }) {
  const out = [];
  const lv = Object.values(levels).filter((l) => l && l.id);
  const lp = ranked(lv, LEVEL_ORDER, 40, 700);
  out.push({
    id: 'levels', icon: '🗺️', prompt: 'Name a level from Run from Verity.', hint: 'Even the hard ones to reach count.',
    entries: lv.map((l) => entry(l.id, l.name, lp.get(l.id), [...(ALIAS[l.id] || []), l.num && l.num !== '—' && l.num !== '?' ? `level ${l.num}` : ''])),
  });

  const gl = Object.values(guns).filter((g) => g && g.id);
  const small = gl.filter((g) => typeof g.mag === 'number' && g.mag < 10);
  out.push({
    id: 'guns', icon: '🔫', prompt: 'Name a gun that holds fewer than 10 rounds in its magazine.', hint: 'Think about the armory.',
    entries: small.map((g) => entry(g.id, g.name, GUN_PTS[g.id] || 300, GUN_ALIAS[g.id] || [])),
    decoys: gl.filter((g) => !small.includes(g)).map((g) => entry(g.id, g.name, 0, GUN_ALIAS[g.id] || [], { note: typeof g.mag === 'number' ? `The ${g.name} holds ${g.mag} rounds: too many.` : `The ${g.name} doesn't use a magazine.` })),
  });

  const vt = Object.values(verity).filter((v) => v && v.id && !v.hidden);
  out.push({
    id: 'veritys', icon: '👹', prompt: 'Name one of the Veritys.', hint: 'There is more than one of him.',
    entries: vt.map((v) => entry(v.id, v.name, VERITY_PTS[v.id] || 300, VERITY_ALIAS[v.id] || [])),
  });

  const ev = Object.values(events).filter((e) => e && e.id);
  const ep = ranked(ev, EVENT_ORDER, 40, 620);
  out.push({
    id: 'events', icon: '🎲', prompt: 'Name an Event that can happen in a round.', hint: 'The countdown reveals it.',
    entries: ev.map((e) => entry(e.id, e.name, ep.get(e.id), EVENT_ALIAS[e.id] || [])),
  });

  const gr = Object.values(gear).filter((g) => g && g.id && g.id !== 'none');
  out.push({
    id: 'gear', icon: '🎒', prompt: 'Name an ability you can bring into a round.', hint: 'The gadgets on the ability bar.',
    entries: gr.map((g) => entry(g.id, g.name, GEAR_PTS[g.id] || 300, GEAR_ALIAS[g.id] || [])),
  });

  const names = [];
  const seen = new Set();
  for (const n of players || []) {
    const k = bare(n);
    if (k && !seen.has(k)) { seen.add(k); names.push(n); }
  }
  if (names.length >= 3) {
    out.push({
      id: 'board', icon: '🏆', prompt: 'Name a player in the top 10 of the Run from Verity leaderboard.', hint: 'The #1 spot is the safest guess. Lower down is rarer.',
      entries: names.slice(0, 10).map((n, i) => entry(`rank${i + 1}`, n, 80 + i * 55, [], { note: `#${i + 1} on the leaderboard` })),
    });
  } else {
    out.push({
      id: 'skins', icon: '🎁', prompt: 'Name a holiday gun skin.', hint: 'Three of them are out there.',
      entries: SKINS.map(([key, label, names2, pts]) => entry(key, label, pts, names2)),
    });
  }

  const ms = [];
  const sawMission = new Set();
  for (const m of missions || []) {
    const k = bare(m.name);
    if (!k || sawMission.has(k)) continue;
    sawMission.add(k);
    ms.push(entry(m.id, m.name, MISSION_PTS[m.tier || 1] || 400, []));
  }
  out.push({ id: 'missions', icon: '💰', prompt: 'Name one of Mr. Penniworth\'s missions.', hint: 'There are over a hundred.', entries: ms });
  return out;
}

module.exports = { build, match, norm, bare, tierOf, TIERS };
