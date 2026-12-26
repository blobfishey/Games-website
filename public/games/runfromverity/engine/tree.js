import { GUNS, NO_SEC, NADES } from './guns.js';
import { VTYPES } from './vtypes.js';
import { GEAR } from './gear.js';
import { withKit, fromItem } from './attachments.js';

export const GID = 'runfromverity';

/** The branches: their colours and where they sit. */
export const BRANCHES = {
  guns: { id: 'guns', name: 'Guns', icon: '🔫', color: '#ff7a3d', glow: '#ffb36b' },
  veritys: { id: 'veritys', name: 'Veritys', icon: '🫥', color: '#e8c33a', glow: '#fff08a' },
  abilities: { id: 'abilities', name: 'Abilities', icon: '✨', color: '#43c9ff', glow: '#a6ecff' },
  secondaries: { id: 'secondaries', name: 'Secondaries', icon: '🔫', color: '#b98cff', glow: '#ddc8ff' },
};

/** Sights a gun can be given: zoom (the most it narrows the view; never less than it had) and ads (× how fast it comes up). */
export const SIGHTS = {
  irons: { name: 'Iron sights' },
  reddot: { name: 'Red dot', zoom: 0.35, ads: 1.1 },
  holo: { name: 'Holo sight', zoom: 0.3, ads: 1.05 },
  scope: { name: 'Scope', zoom: 0.58, ads: 0.95 },
  sniper: { name: 'Sniper scope' },
  none: { name: 'None' },
};

/** Laser colours (guns.laserTint): the beam and the dot, for everyone who sees them. */
export const LASERS = { red: { name: 'Red' }, green: { name: 'Green', rgb: [0.5, 4, 0.7], hex: 0x44ff66 } };

/**
 * Playing him: the numbers the Veritys branch changes, as they are on medium (for showing before → after; the server
 * uses its own: ABILITY, DIFFICULTY, FORM and PARCEL in server/games/runfromverity, which part Z checks these against).
 */
export const VBASE = {
  senseMs: 4000, senseFar: 1, ball: 1.755, lungeMs: 1300, lungeCd: 9000, flickerCd: 26_000, ghostCd: 30_000,
  noclipCd: 34_000, senseCd: 65_000, sabotageCd: 60_000, blackoutMs: 20_000, parcels: 15,
  crawl: 3.0, lunge: 6.4, grabMs: 1, flickerMs: 14_000, ghostMs: 20_000, blackoutCd: 140_000, boxesCd: 50_000,
  disguiseCd: 40_000,
};

/**
 * What each stat is (by its last part), how amounts add up, and how to show it (unit: 's' seconds, 'm' metres, 'x' a
 * multiplier, 'pct', 'n' a count, 'mps' m/s; none: by the field, statText). NAMES: a name for one stat in particular
 * (where the last part means different things on different abilities).
 */
const fieldOf = (stat) => stat.slice(stat.lastIndexOf('.') + 1);
export const STATS = {
  mag: { how: 'add', name: 'Magazine' },
  reloadMs: { how: 'mul', name: 'Reload' },
  climb: { how: 'mul', name: 'Kick' },
  spread: { how: 'mul', name: 'Spread' },
  fireMs: { how: 'mul', name: 'Between shots' },
  spinMs: { how: 'mul', name: 'Spin-up' },
  sight: { how: 'set', name: 'Sight' },
  kit: { how: 'set', name: 'Parts' }, // (the Gunsmith's: engine/attachments.js, not the tree's)
  laser: { how: 'mul', name: 'Spread, laser on' },
  laserTint: { how: 'set', name: 'Laser' },
  loud: { how: 'mul', name: 'He hears you from' },
  n: { how: 'add', name: 'Charges' },
  cd: { how: 'mul', name: 'Cooldown' },
  ms: { how: 'mul', name: 'Lasts' },
  every: { how: 'mul', name: 'A sweep every' },
  senseMs: { how: 'mul', name: 'Sense lasts' },
  senseFar: { how: 'mul', name: 'Sense reaches' },
  ball: { how: 'mul', name: 'Ball speed' },
  lungeMs: { how: 'mul', name: 'Lunge lasts' },
  lungeCd: { how: 'mul', name: 'Lunge cooldown' },
  flickerCd: { how: 'mul', name: 'Flicker cooldown' },
  ghostCd: { how: 'mul', name: 'Ghost cooldown' },
  noclipCd: { how: 'mul', name: 'Noclip cooldown' },
  senseCd: { how: 'mul', name: 'Sense cooldown' },
  sabotageCd: { how: 'mul', name: 'Smashing cooldown' },
  blackoutMs: { how: 'mul', name: 'Blackout lasts' },
  parcels: { how: 'add', name: 'Parcels' },
  dodge: { how: 'add', name: 'Bullets that miss her' },
  disguiseMs: { how: 'mul', name: 'Disguise lasts' },
  adsSpeed: { how: 'mul', name: 'Aiming speed', unit: 'pct' },
  speed: { how: 'mul', name: 'Your speed with it', unit: 'pct' },
  dmg: { how: 'mul', name: 'Damage a hit', unit: 'n' },
  spare: { how: 'mul', name: 'Spare rounds to start with', unit: 'pct' },
  box: { how: 'mul', name: 'Rounds from an ammo box', unit: 'pct' },
  crawl: { how: 'mul', name: 'Crawl', unit: 'mps' },
  lunge: { how: 'mul', name: 'Lunge speed', unit: 'mps' },
  grabMs: { how: 'mul', name: 'Grabbing and eating takes', unit: 'pct' },
  flickerMs: { how: 'mul', name: 'Lights stay dead' },
  ghostMs: { how: 'mul', name: 'Ghosts last' },
  blackoutCd: { how: 'mul', name: 'Blackout cooldown' },
  boxesCd: { how: 'mul', name: 'Parcels cooldown' },
  disguiseCd: { how: 'mul', name: 'Disguise cooldown' },
  mul: { how: 'mul', name: 'Strength', unit: 'x' },
  start: { how: 'mul', name: 'Spare rounds to start with', unit: 'pct' },
  fewer: { how: 'add', name: 'Blocks fewer to start with', unit: 'n' },
  range: { how: 'mul', name: 'Range', unit: 'm' },
  show: { how: 'mul', name: 'Blips stay' },
  hear: { how: 'mul', name: 'He hears it from', unit: 'm' },
  drain: { how: 'mul', name: 'Battery use', unit: 'x' },
  revive: { how: 'mul', name: 'Bringing someone back takes', unit: 'pct' },
  verity: { how: 'mul', name: 'Blinds him for' },
  radius: { how: 'mul', name: 'Reach', unit: 'm' },
  lights: { how: 'mul', name: 'Lights on for' },
  find: { how: 'mul', name: 'They show for' },
  crash: { how: 'mul', name: 'Crash lasts' },
  stun: { how: 'mul', name: 'Stuns him for' },
  safe: { how: 'mul', name: 'Nobody can take you for' },
  reach: { how: 'mul', name: 'Reach', unit: 'm' },
  blue: { how: 'add', name: 'Blue flame: hotter by', unit: 'pct' },
  shimmer: { how: 'mul', name: 'He sees a shimmer within', unit: 'm' },
  spares: { how: 'add', name: 'Spare magazines', unit: 'n' },
  magK: { how: 'mul', name: 'Magazine size', unit: 'pct' },
  drawMs: { how: 'mul', name: 'Draw time', unit: 'pct' },
  fuse: { how: 'mul', name: 'Fuse', unit: 'pct' },
};
export const NAMES = {
  'gear.excess.mul': 'Ammo from a box', 'gear.barricade.mul': 'He takes to break your blocks', 'gear.toolkit.mul': 'Your jobs go',
  'gear.stim.speed': 'Running on the rush', 'gear.shield.speed': 'Walking with it up', 'gear.tracker.hear': 'He hears the beep from',
  'gear.toolkit.hear': 'He hears the clatter from', 'gear.parcels.reach': 'Climb in from', 'type.cruelty.speed': 'Cruelty\'s speed',
  'gear.invis.ms': 'Invisible for', 'gear.stim.ms': 'Rush lasts', 'gear.decoy.ms': 'Plays for', 'gear.medkit.n': 'Times a floor',
  'gear.decoy.n': 'Noisemakers a floor', 'gear.flashbang.n': 'Flashbangs a run', 'gear.reload.cd': 'Cooldown',
  'sec.reloadMs': 'Secondary reload time', 'sec.climb': 'Secondary kick',
  'nade.n': 'Grenades a round', 'nade.fuse': 'Grenade fuse', 'nade.radius': 'Grenade reach',
};
/** A stat's name on the screen. */
export const statName = (stat) => NAMES[stat] || (STATS[fieldOf(stat)] || {}).name || stat;

export const howOf = (stat) => (STATS[fieldOf(stat)] || {}).how || 'mul';
const r4 = (n) => Math.round(n * 10000) / 10000;

// a node: [id, parents, name, icon, price, desc, effect, rare] (items: price and the rest from their own tables; rare: a ★
// at a tip, dear)
const up = (branch, id, parents, name, icon, price, desc, stat, amount, rare = false) => ({ id, branch, parents, name, icon, price, desc, effect: { stat, amount }, ...(rare ? { rare: true } : {}) });
const item = (branch, kind, id, parents, desc = null) => ({ id, branch, parents, item: { kind, id }, desc });
/**
 * Where gun parts used to be (sights, lasers, magazines): a little link to the Gunsmith (gunsmith.js), which sells and
 * fits them now. Free, never bought, nothing to own: clicking it opens the Gunsmith on that gun.
 */
const link = (gun, parents) => ({
  id: `${gun || 'laser'}-parts`, branch: 'guns', parents, price: 0, link: { gun: gun || 'carbine' }, icon: '🔧',
  name: gun ? 'Gun parts are in the Gunsmith' : 'Lasers are in the Gunsmith',
  desc: gun ? 'Sights, lasers, magazines, muzzles, grips, stocks and finishes for this gun are bought and fitted in the Gunsmith now: turn it round on the bench and try them on.'
    : 'Every gun\'s laser (red, green, a light combo, a faint one only you see) is bought and fitted in the Gunsmith now, per gun.',
});

/** Every node, in tree order (parents before children). Prices: $250 next to the middle, dearer further out; the
 * few ★ at the tips of each branch are rare and dear (and usually need two nodes before them). */
export const NODES = [
  { id: 'core', branch: null, parents: [], name: 'Upgrade Development', icon: '🧬', price: 0, desc: 'Where it all starts. Three branches: guns, Veritys and abilities. Buy a node to open the ones after it.' },
  { id: 'guns', branch: 'guns', parents: ['core'], name: 'Guns', icon: '🔫', price: 0, desc: 'Every gun, and the parts that make each one better. Sights, magazines, grips, lasers and ammo.' },
  { id: 'veritys', branch: 'veritys', parents: ['core'], name: 'Veritys', icon: '🫥', price: 0, desc: 'Which of him you are, and how well you play him: Sense, his ball, the lunge, his tricks.' },
  { id: 'abilities', branch: 'abilities', parents: ['core'], name: 'Abilities', icon: '✨', price: 0, desc: 'What you bring besides your gun, in five lines, and what makes each one better.' },
  { id: 'secondaries', branch: 'secondaries', parents: ['core'], name: 'Secondaries', icon: '🔫', price: 0, desc: 'A sidearm you carry as well as your gun (the swap key), or grenades. A secondary starts each round with a fixed number of rounds and never refills; these make it go further.' },

  // ------------------------------------------------------------------ 🔫 guns (per gun, and a few for every gun)
  item('guns', 'gun', 'carbine', ['guns']),
  link('carbine', ['carbine']),
  up('guns', 'carbine-grip', ['carbine'], 'Carbine: foregrip', '✊', 250, 'A grip under the barrel: each shot kicks it up 10% less.', 'gun.carbine.climb', -0.1),
  up('guns', 'carbine-trigger', ['carbine-grip'], 'Carbine: crisp trigger', '☝️', 550, 'A lighter, shorter pull: the next shot is ready 8% sooner.', 'gun.carbine.fireMs', -0.08),
  up('guns', 'carbine-reload', ['carbine'], 'Carbine: quick-change magazine', '⚡', 300, 'A pull tab on the magazine: reloads 8% faster.', 'gun.carbine.reloadMs', -0.08),
  up('guns', 'carbine-reload2', ['carbine-reload'], 'Carbine: flared magazine well', '⚡', 650, 'The magazine finds its own way in: reloads another 8% faster.', 'gun.carbine.reloadMs', -0.08),
  up('guns', 'carbine-match', ['carbine-trigger', 'carbine-reload2'], '★ Carbine: match barrel', '🏅', 5000, 'A hand-fitted barrel: every shot spreads 15% less, aimed or not.', 'gun.carbine.spread', -0.15, true),
  item('guns', 'gun', 'pistol', ['guns']),
  link('pistol', ['pistol']),
  up('guns', 'pistol-trigger', ['pistol'], 'Pistol: competition trigger', '☝️', 800, 'The next shot is ready 8% sooner.', 'gun.pistol.fireMs', -0.08),
  up('guns', 'pistol-reload', ['pistol'], 'Pistol: magazine pouch', '⚡', 800, 'The next magazine sits where your hand goes: reloads 10% faster.', 'gun.pistol.reloadMs', -0.1),
  up('guns', 'pistol-light', ['pistol'], 'Pistol: polymer frame', '🪶', 500, 'Lighter still: you walk and run 3% faster with it in your hand.', 'gun.pistol.speed', 0.03),
  item('guns', 'gun', 'revolver', ['pistol']),
  link('revolver', ['revolver']),
  up('guns', 'revolver-loader', ['revolver'], 'Revolver: speed loader', '⚡', 800, 'All six at once: reloads 10% faster.', 'gun.revolver.reloadMs', -0.1),
  up('guns', 'revolver-hammer', ['revolver-loader'], 'Revolver: smooth action', '⚙️', 1400, 'A polished action: the next shot is ready 7% sooner.', 'gun.revolver.fireMs', -0.07),
  up('guns', 'revolver-grip', ['revolver'], 'Revolver: rubber grip', '✊', 1000, 'It sits in your hand: each shot kicks 12% less.', 'gun.revolver.climb', -0.12),
  item('guns', 'gun', 'sniper', ['revolver']),
  link('sniper', ['sniper']),
  up('guns', 'sniper-bolt', ['sniper'], 'Sniper: smooth bolt', '⚙️', 1500, 'A polished bolt: the next round is in 8% sooner.', 'gun.sniper.fireMs', -0.08),
  up('guns', 'sniper-reload', ['sniper-bolt'], 'Sniper: stripper clips', '⚡', 2200, 'Reloads 8% faster.', 'gun.sniper.reloadMs', -0.08),
  up('guns', 'sniper-cheek', ['sniper'], 'Sniper: cheek rest', '🪵', 1800, 'Your face sits right on it: each shot kicks 15% less.', 'gun.sniper.climb', -0.15),
  up('guns', 'sniper-quick', ['sniper-cheek'], 'Sniper: quick scope', '🔭', 2400, 'A lighter scope: aiming comes up 10% faster.', 'gun.sniper.adsSpeed', 0.1),
  up('guns', 'sniper-straight', ['sniper-reload', 'sniper-quick'], '★ Sniper: straight-pull bolt', '🏹', 8000, 'Straight back and forward: the next round is in 12% sooner.', 'gun.sniper.fireMs', -0.12, true),
  item('guns', 'gun', 'rpg', ['sniper']),
  item('guns', 'gun', 'orbital', ['sniper']),
  item('guns', 'gun', 'shotgun', ['guns']),
  link('shotgun', ['shotgun']),
  up('guns', 'shotgun-choke', ['shotgun'], 'Shotgun: choke', '🎯', 500, 'A tighter barrel: the pellets spread 8% less.', 'gun.shotgun.spread', -0.08),
  up('guns', 'shotgun-choke2', ['shotgun-choke'], 'Shotgun: full choke', '🎯', 1600, 'Tighter again: the pellets spread another 8% less.', 'gun.shotgun.spread', -0.08),
  up('guns', 'shotgun-pump', ['shotgun-choke'], 'Shotgun: slick pump', '⚙️', 900, 'The next shell is in 7% sooner.', 'gun.shotgun.fireMs', -0.07),
  up('guns', 'shotgun-reload', ['shotgun'], 'Shotgun: shell caddy', '⚡', 900, 'Shells where your hand goes: each one goes in 10% faster.', 'gun.shotgun.reloadMs', -0.1),
  up('guns', 'shotgun-magnum', ['shotgun-choke2', 'shotgun-reload'], '★ Shotgun: magnum shells', '💥', 6000, 'Heavier shot: every pellet hits 10% harder.', 'gun.shotgun.dmg', 0.1, true),
  item('guns', 'gun', 'rifle', ['guns']),
  link('rifle', ['rifle']),
  up('guns', 'rifle-comp', ['rifle'], 'Rifle: compensator', '🧯', 550, 'Vents on the muzzle: each shot kicks 10% less.', 'gun.rifle.climb', -0.1),
  up('guns', 'rifle-grip', ['rifle-comp'], 'Rifle: angled grip', '✊', 900, 'Each shot kicks another 8% less.', 'gun.rifle.climb', -0.08),
  up('guns', 'rifle-reload', ['rifle'], 'Rifle: magazine coupler', '⚡', 900, 'Two magazines taped together: reloads 8% faster.', 'gun.rifle.reloadMs', -0.08),
  up('guns', 'rifle-ap', ['rifle-grip', 'rifle-reload'], '★ Rifle: armour-piercing rounds', '🎖️', 6000, 'Every round hits 10% harder.', 'gun.rifle.dmg', 0.1, true),
  item('guns', 'gun', 'minigun', ['rifle']),
  link('minigun', ['minigun']),
  up('guns', 'minigun-spin', ['minigun'], 'Minigun: lighter barrels', '🌀', 1600, 'Lighter barrels: it spins up 10% faster.', 'gun.minigun.spinMs', -0.1),
  up('guns', 'minigun-spin2', ['minigun-spin'], 'Minigun: bigger motor', '🔋', 3000, 'It spins up another 10% faster.', 'gun.minigun.spinMs', -0.1),
  up('guns', 'minigun-frame', ['minigun'], 'Minigun: carbon frame', '🪶', 2500, 'Lighter: you walk 5% faster carrying it.', 'gun.minigun.speed', 0.05),
  up('guns', 'minigun-tungsten', ['minigun-spin2', 'minigun-frame'], '★ Minigun: tungsten rounds', '🎖️', 9000, 'Every round hits 10% harder.', 'gun.minigun.dmg', 0.1, true),
  item('guns', 'gun', 'flamer', ['minigun']),
  link('flamer', ['flamer']),
  up('guns', 'flamer-tank', ['flamer'], 'Flamethrower: bigger tank', '🛢️', 1400, 'A fatter tank: nearly two more seconds of fire before you swap it.', 'gun.flamer.mag', 19),
  up('guns', 'flamer-swap', ['flamer-tank'], 'Flamethrower: quick-release tank', '⚡', 1200, 'Clips that let go at a pull: the tank swaps 15% faster.', 'gun.flamer.reloadMs', -0.15),
  up('guns', 'flamer-reach', ['flamer'], 'Flamethrower: longer reach', '📏', 1800, 'A higher-pressure pump: the stream reaches 10% further.', 'gun.flamer.reach', 0.1),
  up('guns', 'flamer-hot', ['flamer-reach'], 'Flamethrower: hotter flame', '🌡️', 2500, 'A richer mix: the fire burns 10% hotter (and so does he, after).', 'gun.flamer.dmg', 0.1),
  up('guns', 'flamer-blue', ['flamer-hot', 'flamer-swap'], '★ Flamethrower: blue flame', '💙', 8000, 'Burns so hot it goes blue: another 12% hotter, and everyone sees the blue.', 'gun.flamer.blue', 0.12, true),
  link(null, ['guns']), // (the lasers sat here: every gun's laser is in the Gunsmith now)
  up('guns', 'muffled', ['guns'], 'Muffled shots', '🔉', 350, 'Packed muzzles on every gun: he hears your shots from 8% less far.', 'guns.loud', -0.08),
  up('guns', 'muffled2', ['muffled'], 'Muffled shots II', '🔈', 800, 'He hears your shots from another 8% less far (every gun).', 'guns.loud', -0.08),
  up('guns', 'pouch', ['guns'], 'Ammo pouch', '👝', 300, 'You start every floor with 10% more spare rounds, whatever you carry.', 'guns.spare', 0.1),
  up('guns', 'pouch2', ['pouch'], 'Ammo pouch II', '👝', 800, 'Another 10% more spare rounds to start with.', 'guns.spare', 0.1),
  up('guns', 'scavenger', ['pouch'], 'Scavenger', '🧺', 900, 'You know where to look: every ammo box gives you 10% more.', 'guns.box', 0.1),
  up('guns', 'bandolier', ['pouch2', 'scavenger'], '★ Bandolier', '🎗️', 5000, 'Rounds across your chest: another 10% more spare rounds to start with.', 'guns.spare', 0.1, true),

  // ------------------------------------------------------------------ 🫥 Veritys (the types, and playing him)
  item('veritys', 'type', 'verity', ['veritys']),
  item('veritys', 'type', 'lovity', ['verity']),
  up('veritys', 'lovity-hearts', ['lovity'], 'Lovity: more hearts', '💗', 1100, 'Two more in every hundred bullets that would hit her turn into hearts instead.', 'type.lovity.dodge', 0.02),
  up('veritys', 'lovity-hearts2', ['lovity-hearts'], 'Lovity: more hearts II', '💖', 1800, 'Another two in every hundred.', 'type.lovity.dodge', 0.02),
  item('veritys', 'type', 'baby', ['lovity']), // (a side step off Lovity: Falsity still comes after Lovity, so nobody's way to him changed)
  item('veritys', 'type', 'falsity', ['lovity']),
  up('veritys', 'falsity-long', ['falsity'], 'Falsity: longer disguise', '🎭', 1600, 'He keeps their face 10% longer.', 'type.falsity.disguiseMs', 0.1),
  up('veritys', 'falsity-long2', ['falsity-long'], 'Falsity: longer disguise II', '🎭', 2400, 'Another 10% longer.', 'type.falsity.disguiseMs', 0.1),
  up('veritys', 'falsity-cd', ['falsity'], 'Falsity: quicker change', '🪞', 2000, 'He can put on a new face 8% sooner.', 'v.disguiseCd', -0.08),
  up('veritys', 'falsity-perfect', ['falsity-long2', 'falsity-cd'], '★ Falsity: perfect likeness', '👤', 6000, 'He keeps their face another 15% longer.', 'type.falsity.disguiseMs', 0.15, true),
  item('veritys', 'type', 'cruelty', ['falsity']),
  up('veritys', 'cruelty-quick', ['cruelty'], 'Cruelty: quicker', '😈', 3500, 'Cruelty crawls 3% faster (and so does his ball, which goes with it).', 'type.cruelty.speed', 0.03),
  item('veritys', 'type', 'lord', ['cruelty']),
  up('veritys', 'sense-long', ['veritys'], 'Sense: longer', '🧠', 250, 'Sense (seeing all of them through the walls) lasts 10% longer.', 'v.senseMs', 0.1),
  up('veritys', 'sense-long2', ['sense-long'], 'Sense: longer II', '🧠', 500, 'Sense lasts another 10% longer.', 'v.senseMs', 0.1),
  up('veritys', 'sense-long3', ['sense-long2'], 'Sense: longer III', '🧠', 1200, 'Sense lasts another 10% longer.', 'v.senseMs', 0.1),
  up('veritys', 'sense-far', ['sense-long'], 'Sense: further', '👁️', 550, 'While you Sense them, their glow carries 15% further through the dark and the fog.', 'v.senseFar', 0.15),
  up('veritys', 'sense-far2', ['sense-far'], 'Sense: further II', '👁️', 1200, 'Their glow carries another 15% further.', 'v.senseFar', 0.15),
  up('veritys', 'sense-cd', ['sense-long'], 'Sense: sooner', '🔮', 700, 'Sense is ready again 6% sooner.', 'v.senseCd', -0.06),
  up('veritys', 'sense-cd2', ['sense-cd'], 'Sense: sooner II', '🔮', 1500, 'Sense is ready again another 6% sooner.', 'v.senseCd', -0.06),
  up('veritys', 'sense-master', ['sense-long3', 'sense-cd2'], '★ Sixth sense', '🌌', 7000, 'Sense lasts another 15% longer.', 'v.senseMs', 0.15, true),
  up('veritys', 'ball-fast', ['veritys'], 'Faster ball', '🟡', 300, 'Your ball rolls 3% faster (it\'s 1.755× your crawl).', 'v.ball', 0.03),
  up('veritys', 'ball-fast2', ['ball-fast'], 'Faster ball II', '🟡', 600, 'Another 3% on your ball.', 'v.ball', 0.03),
  up('veritys', 'ball-fast3', ['ball-fast2'], 'Faster ball III', '🟠', 1300, 'Another 3% on your ball.', 'v.ball', 0.03),
  up('veritys', 'lunge-long', ['veritys'], 'Longer lunge', '💨', 300, 'Your lunge lasts 8% longer.', 'v.lungeMs', 0.08),
  up('veritys', 'lunge-cd', ['lunge-long'], 'Quicker lunge', '💨', 550, 'Your lunge is ready again 6% sooner.', 'v.lungeCd', -0.06),
  up('veritys', 'lunge-long2', ['lunge-cd'], 'Longer lunge II', '💨', 1200, 'Your lunge lasts another 8% longer.', 'v.lungeMs', 0.08),
  up('veritys', 'lunge-fast', ['lunge-long'], 'Harder lunge', '🌪️', 800, 'You lunge 4% faster.', 'v.lunge', 0.04),
  up('veritys', 'strides', ['ball-fast3', 'lunge-long2'], '★ Long strides', '🦵', 7000, 'You crawl 3% faster, whichever of him you are (your ball too: it goes with it).', 'v.crawl', 0.03, true),
  up('veritys', 'flicker-cd', ['veritys'], 'Flicker: sooner', '💡', 250, 'You can flicker the lights again 6% sooner.', 'v.flickerCd', -0.06),
  up('veritys', 'flicker-dark', ['flicker-cd'], 'Flicker: darker for longer', '🕯️', 700, 'The lights you flicker stay dead 10% longer.', 'v.flickerMs', 0.1),
  up('veritys', 'ghost-cd', ['flicker-cd'], 'Ghost: sooner', '👻', 450, 'You can send a ghost again 6% sooner.', 'v.ghostCd', -0.06),
  up('veritys', 'ghost-long', ['ghost-cd'], 'Ghost: lingers', '👻', 900, 'Your ghosts wander 10% longer before they fade.', 'v.ghostMs', 0.1),
  up('veritys', 'noclip-cd', ['veritys'], 'Noclip: sooner', '🌀', 300, 'You can walk through a wall again 6% sooner.', 'v.noclipCd', -0.06),
  up('veritys', 'noclip-cd2', ['noclip-cd'], 'Noclip: sooner II', '🌀', 900, 'Another 6% sooner.', 'v.noclipCd', -0.06),
  up('veritys', 'smash-cd', ['veritys'], 'Smashing: sooner', '💥', 400, 'You can smash a breaker again 5% sooner (never in the first 30 seconds of the hunt, as ever).', 'v.sabotageCd', -0.05),
  up('veritys', 'smash-cd2', ['smash-cd'], 'Smashing: sooner II', '💥', 900, 'Another 5% sooner.', 'v.sabotageCd', -0.05),
  up('veritys', 'blackout-long', ['smash-cd'], 'Blackout: longer', '🔌', 1100, 'Your blackout keeps every light dead 10% longer.', 'v.blackoutMs', 0.1),
  up('veritys', 'blackout-cd', ['blackout-long'], 'Blackout: sooner', '🔌', 1800, 'Your blackout is ready again 6% sooner.', 'v.blackoutCd', -0.06),
  up('veritys', 'parcels-more', ['veritys'], 'More parcels', '📦', 350, 'One more parcel comes down when you send for them.', 'v.parcels', 1),
  up('veritys', 'parcels-more2', ['parcels-more'], 'More parcels II', '📦', 900, 'Another parcel.', 'v.parcels', 1),
  up('veritys', 'boxes-cd', ['parcels-more'], 'Parcels: sooner', '🚚', 700, 'You can send for parcels again 6% sooner.', 'v.boxesCd', -0.06),
  up('veritys', 'grip', ['veritys'], 'Firm grip', '🫳', 400, 'Grabbing and eating someone takes 4% less time.', 'v.grabMs', -0.04),
  up('veritys', 'grip2', ['grip'], 'Hungry', '🍽️', 1000, 'Another 4% less.', 'v.grabMs', -0.04),

  // ------------------------------------------------------------------ 🔫 secondaries (2026-12-26: every upgrade here is for whichever sidearm you carry)
  item('secondaries', 'sec', 'sidearm', ['secondaries']),
  up('secondaries', 'sec-spare', ['sidearm'], 'Secondary: spare magazine', '🧰', 400, 'One more spare magazine for your sidearm each round.', 'sec.spares', 1),
  up('secondaries', 'sec-spare2', ['sec-spare'], 'Secondary: ammo belt', '🧰', 1200, 'Another spare magazine on top.', 'sec.spares', 1),
  up('secondaries', 'sec-draw', ['sidearm'], 'Secondary: quick-draw holster', '🤠', 500, 'Your sidearm comes out 30% quicker.', 'sec.drawMs', -0.3),
  up('secondaries', 'sec-reload', ['sec-draw'], 'Secondary: speed loader', '⚡', 600, 'Your sidearm reloads 15% faster.', 'sec.reloadMs', -0.15),
  item('secondaries', 'sec', 'mpistol', ['sidearm']),
  up('secondaries', 'sec-mag', ['mpistol'], 'Secondary: extended magazine', '📏', 700, 'A longer magazine for your sidearm: 25% more rounds in it and in every spare.', 'sec.magK', 0.25),
  item('secondaries', 'sec', 'handcannon', ['sidearm']),
  up('secondaries', 'sec-grip', ['handcannon'], 'Secondary: rubber grip', '✊', 800, 'Your sidearm kicks 20% less.', 'sec.climb', -0.2),
  item('secondaries', 'sec', 'stubby', ['handcannon']),
  // (grenades: the same slot as a sidearm, so it's one or the other: engine/guns.js NADES)
  item('secondaries', 'nade', 'smoke', ['secondaries']),
  item('secondaries', 'nade', 'frag', ['secondaries']),
  up('secondaries', 'nade-belt', ['frag'], 'Grenades: bandolier', '🎽', 900, 'One more grenade a round (frag or smoke).', 'nade.n', 1),
  up('secondaries', 'nade-fuse', ['frag'], 'Grenades: short fuse', '⏱️', 800, 'Grenades go off 25% sooner.', 'nade.fuse', -0.25),
  up('secondaries', 'nade-radius', ['nade-fuse'], 'Grenades: heavy charge', '💥', 1100, 'Grenades reach 20% further (a frag\'s blast, a smoke\'s cloud).', 'nade.radius', 0.2),

  // ------------------------------------------------------------------ ✨ abilities (five lines of three, and upgrades)
  item('abilities', 'gear', 'excess', ['abilities']),
  up('abilities', 'excess-box', ['excess'], 'Bullet Excess: deeper pouch', '🎒', 500, 'Ammo boxes give you 10% more again (×1.65 instead of ×1.5).', 'gear.excess.mul', 0.1),
  up('abilities', 'excess-start', ['excess-box'], 'Bullet Excess: packed tight', '🎒', 900, 'You set off with 15% more of your spare rounds (69%, not 60%).', 'gear.excess.start', 0.15),
  item('abilities', 'gear', 'reload', ['excess']),
  up('abilities', 'reload-cd', ['reload'], 'Quick Reload: sooner', '⏩', 700, 'Quick Reload is ready again 10% sooner.', 'gear.reload.cd', -0.1),
  up('abilities', 'reload-cd2', ['reload-cd'], 'Quick Reload: sooner II', '⏩', 1400, 'Another 10% sooner.', 'gear.reload.cd', -0.1),
  item('abilities', 'gear', 'silencer', ['reload']),
  item('abilities', 'gear', 'barricade', ['abilities']),
  up('abilities', 'barricade-mul', ['barricade'], 'Barricade Kit: steel braces', '🔩', 600, 'He takes 10% longer again to tear through your blocks.', 'gear.barricade.mul', 0.1),
  up('abilities', 'barricade-pack', ['barricade-mul'], 'Barricade Kit: packs flat', '🧳', 1500, 'The kit folds away: you don\'t start with a block fewer any more.', 'gear.barricade.fewer', -1),
  item('abilities', 'gear', 'toolkit', ['barricade']),
  up('abilities', 'toolkit-mul', ['toolkit'], 'Toolkit: power driver', '🪛', 2000, 'Breakers, switches, prying and fitting go faster again (×1.7, not ×1.6).', 'gear.toolkit.mul', 0.0625),
  up('abilities', 'toolkit-quiet', ['toolkit'], 'Toolkit: rubber grips', '🧤', 2000, 'Quieter tools: he hears the clatter from 15% less far.', 'gear.toolkit.hear', -0.15),
  item('abilities', 'gear', 'hacker', ['toolkit']),
  up('abilities', 'hacker-lights', ['hacker'], 'Hacker Laptop: root access', '💡', 2500, 'The lights you hack on stay on 15% longer.', 'gear.hacker.lights', 0.15),
  up('abilities', 'hacker-find', ['hacker-lights'], 'Hacker Laptop: deep scan', '🗺️', 3000, 'The parts or switches you hack into view show 15% longer.', 'gear.hacker.find', 0.15),
  item('abilities', 'gear', 'tracker', ['abilities']),
  up('abilities', 'tracker-fast', ['tracker'], 'Tracker: quicker sweeps', '📡', 550, 'The Motion Tracker sweeps 10% more often.', 'gear.tracker.every', -0.1),
  up('abilities', 'tracker-show', ['tracker-fast'], 'Tracker: brighter screen', '📟', 1200, 'What it finds stays on your screen 15% longer.', 'gear.tracker.show', 0.15),
  up('abilities', 'tracker-range', ['tracker'], 'Tracker: bigger antenna', '📶', 900, 'It picks him up from 15% further away.', 'gear.tracker.range', 0.15),
  up('abilities', 'tracker-quiet', ['tracker-range'], 'Tracker: quieter beep', '🔕', 1200, 'He hears its beep from 15% less far.', 'gear.tracker.hear', -0.15),
  item('abilities', 'gear', 'nvg', ['tracker']),
  up('abilities', 'nvg-drain', ['nvg'], 'Goggles: better batteries', '🔋', 1200, 'Your goggles use your battery 15% slower.', 'gear.nvg.drain', -0.15),
  item('abilities', 'gear', 'flashbang', ['nvg']),
  up('abilities', 'flash-more', ['flashbang'], 'Flashbangs: one more', '🌟', 2400, 'Four flashbangs a run, not three.', 'gear.flashbang.n', 1),
  up('abilities', 'flash-long', ['flashbang'], 'Flashbangs: brighter', '🔆', 2000, 'He stays blinded 10% longer.', 'gear.flashbang.verity', 0.1),
  up('abilities', 'flash-wide', ['flash-long'], 'Flashbangs: bigger bang', '🎆', 2500, 'They reach 10% further.', 'gear.flashbang.radius', 0.1),
  item('abilities', 'gear', 'medkit', ['abilities']),
  up('abilities', 'medkit-fast', ['medkit'], 'Med Kit: practised hands', '🩹', 1200, 'Bringing someone back takes another 10% less time.', 'gear.medkit.revive', -0.1),
  up('abilities', 'medkit-twice', ['medkit-fast'], '★ Med Kit: second wind', '❤️‍🩹', 6000, 'Twice a floor, not once: up at once from his swat.', 'gear.medkit.n', 1, true),
  item('abilities', 'gear', 'stim', ['medkit']),
  up('abilities', 'stim-long', ['stim'], 'Adrenaline: longer rush', '💉', 1200, 'The Adrenaline Shot\'s rush lasts 10% longer (the crash after it is the same).', 'gear.stim.ms', 0.1),
  up('abilities', 'stim-speed', ['stim-long'], 'Adrenaline: stronger dose', '⚡', 3000, 'You run 3% faster on the rush.', 'gear.stim.speed', 0.03),
  up('abilities', 'stim-crash', ['stim'], 'Adrenaline: softer crash', '🛌', 2500, 'The crash after it is 10% shorter.', 'gear.stim.crash', -0.1),
  item('abilities', 'gear', 'shield', ['stim']),
  up('abilities', 'shield-stun', ['shield'], 'Riot Shield: reinforced', '🛡️', 3000, 'When it breaks, he\'s stunned 10% longer.', 'gear.shield.stun', 0.1),
  up('abilities', 'shield-light', ['shield'], 'Riot Shield: lighter', '🪶', 3000, 'You walk 7% faster with it up.', 'gear.shield.speed', 0.07),
  item('abilities', 'gear', 'parcels', ['abilities']),
  up('abilities', 'parcels-safe', ['parcels'], 'Verity 2: quick exit', '🚪', 1400, 'When he tears yours open, nobody can take you for 15% longer.', 'gear.parcels.safe', 0.15),
  up('abilities', 'parcels-reach', ['parcels'], 'Verity 2: long jump', '🦘', 1400, 'You can climb into a parcel from 15% further off.', 'gear.parcels.reach', 0.15),
  item('abilities', 'gear', 'decoy', ['parcels']),
  up('abilities', 'decoy-long', ['decoy'], 'Noisemaker: longer', '📢', 1000, 'Your noisemakers play 10% longer.', 'gear.decoy.ms', 0.1),
  up('abilities', 'decoy-more', ['decoy-long'], '★ Noisemaker: three a floor', '📣', 5000, 'Three noisemakers a floor, not two.', 'gear.decoy.n', 1, true),
  item('abilities', 'gear', 'invis', ['decoy']),
  up('abilities', 'invis-long', ['invis'], 'Invisibility: longer', '🫧', 2600, 'Invisibility lasts 7% longer.', 'gear.invis.ms', 0.07),
  up('abilities', 'invis-shimmer', ['invis'], 'Invisibility: fainter shimmer', '✨', 3800, 'He sees your shimmer only from 15% closer.', 'gear.invis.shimmer', -0.15),
  up('abilities', 'invis-long2', ['invis-long', 'invis-shimmer'], '★ Invisibility: deep cloak', '🌫️', 8000, 'Invisibility lasts another 7% longer.', 'gear.invis.ms', 0.07, true),
];

// items take their name, icon and price from their own tables
for (const n of NODES) {
  if (!n.item) continue;
  const it = n.item.kind === 'gun' || n.item.kind === 'sec' ? GUNS[n.id] : n.item.kind === 'nade' ? NADES[n.id] : n.item.kind === 'type' ? VTYPES[n.id] : GEAR[n.id];
  Object.assign(n, { name: it.name, icon: it.icon, price: it.price, staffOnly: Boolean(it.staffOnly), desc: n.desc || it.blurb });
}

export const NODE = Object.fromEntries(NODES.map((n) => [n.id, n]));

export const HAT = 'xmas-hat';
export const ACCEL = 'accel';
export const NO_HAT = 'nohat';
export const SNOWBALL = 'snowball';
export const SNOW_CANNON = 'snowcannon';
export const SEASON_BRANCHES = {
  winter: { id: 'winter', name: 'Winter', icon: '❄️', color: '#ff4d5e', glow: '#ffd0d5', season: 'winter' },
};
export const SEASON_NODES = [
  { id: 'winter', branch: 'winter', season: 'winter', parents: ['core'], name: 'Winter', icon: '❄️', price: 0, desc: 'Only while it\'s winter on the site: things for the season. Whatever you get here stays yours, and comes back next winter.' },
  { id: HAT, branch: 'winter', season: 'winter', parents: ['winter'], name: 'Christmas hat', icon: '🎅', price: 750, item: { kind: 'hat', id: HAT },
    desc: 'A red Christmas hat with a white bobble, on your figure for everyone to see (in the elevator too, and on Falsity when he copies you). Looks only: it doesn\'t change how you\'re hit, and you can\'t see it yourself. Wear it or take it off here.' },
  // (a winter exclusive gun: a flat price, bought with money only. Not a node of the tree proper: no discount, nothing unlocks it, no refund moves know it)
  { id: ACCEL, branch: 'winter', season: 'winter', parents: ['winter'], name: GUNS.accel.name, icon: GUNS.accel.icon, price: GUNS.accel.price, item: { kind: 'gun', id: ACCEL }, desc: GUNS.accel.blurb },
  // (the advent calendar's last door: never for sale (no price), yours once you've opened door 12; picked here)
  { id: SNOWBALL, branch: 'winter', season: 'winter', parents: ['winter'], name: GEAR.snowball.name, icon: GEAR.snowball.icon, price: null, advent: GEAR.snowball.advent, item: { kind: 'gear', id: SNOWBALL }, desc: GEAR.snowball.blurb },
  // (2026-12-26: the snowballs as a gun. Not an item of its own: always on once it's yours, like an upgrade)
  { id: SNOW_CANNON, branch: 'winter', season: 'winter', parents: [SNOWBALL], name: 'Snow Cannon', icon: '🌨️', price: 10_000,
    desc: `Your Snowballs become a gun: a pump-action snow cannon that spits ice out of its side. ${GEAR.snowball.cannon.n} snowballs a round, not ${GEAR.snowball.n}; hold your ability key and it fires one every ${GEAR.snowball.cannon.cd / 1000} s, harder and flatter than a throw. Same rule on a hit: no damage, his face white for ${GEAR.snowball.ms / 1000} s.` },
];
export const SEASON_NODE = Object.fromEntries(SEASON_NODES.map((n) => [n.id, n]));
/** Every node to draw while this season's on (null: just the tree). */
export const nodesFor = (season) => (season ? NODES.concat(SEASON_NODES.filter((n) => n.season === season)) : NODES);
/** A node of the tree, or of a season's branch. */
export const anyNode = (id) => NODE[id] || SEASON_NODE[id] || null;
export const OLD_NODES = [
  up('guns', 'carbine-mag', ['carbine'], 'Carbine: extended magazine', '📏', 250, 'A longer magazine: one more round before you reload.', 'gun.carbine.mag', 1),
  up('guns', 'carbine-mag2', ['carbine-mag'], 'Carbine: extended magazine II', '📏', 600, 'Longer still: another round in every magazine.', 'gun.carbine.mag', 1),
  up('guns', 'pistol-dot', ['pistol'], 'Pistol: red dot sight', '🔴', 450, 'A red dot on the slide: aiming shows a dot instead of the irons, a little closer, and it comes up 10% faster.', 'gun.pistol.sight', 'reddot'),
  up('guns', 'pistol-mag', ['pistol'], 'Pistol: extended magazine', '📏', 400, 'Two more rounds in every magazine.', 'gun.pistol.mag', 2),
  up('guns', 'revolver-dot', ['revolver-grip'], 'Revolver: red dot sight', '🔴', 1500, 'A red dot on the top strap: aiming shows a dot, a little closer, and comes up 10% faster.', 'gun.revolver.sight', 'reddot'),
  up('guns', 'shotgun-holo', ['shotgun-choke'], 'Shotgun: holo sight', '💠', 900, 'A holographic ring for the shotgun: aiming looks through it, a little closer.', 'gun.shotgun.sight', 'holo'),
  up('guns', 'shotgun-tube', ['shotgun'], 'Shotgun: longer tube', '📏', 600, 'One more shell in it.', 'gun.shotgun.mag', 1),
  up('guns', 'rifle-scope', ['rifle-comp'], 'Rifle: 2× scope', '🔭', 1100, 'Swap the holo sight for a scope: aiming goes in closer (and a touch slower to come up).', 'gun.rifle.sight', 'scope'),
  up('guns', 'rifle-mag', ['rifle'], 'Rifle: extended magazine', '📏', 600, 'Three more rounds in every magazine.', 'gun.rifle.mag', 3),
  up('guns', 'minigun-belt', ['minigun'], 'Minigun: longer belt', '📏', 2500, 'Fifteen more rounds before you reload.', 'gun.minigun.mag', 15),
  up('guns', 'laser-steady', ['guns'], 'Steadier laser', '🔦', 250, 'A better laser module on every gun: with the laser on, your shots spread 8% less.', 'guns.laser', -0.08),
  up('guns', 'laser-steady2', ['laser-steady'], 'Steadier laser II', '🔦', 700, 'With the laser on, your shots spread another 8% less (every gun).', 'guns.laser', -0.08),
  up('guns', 'laser-green', ['laser-steady'], 'Green laser', '🟢', 600, 'Your laser goes green, on every gun: the beam and the dot. Everyone sees it (him too). Looks only: it aims the same.', 'guns.laserTint', 'green'),
];
export const OLD_NODE = Object.fromEntries(OLD_NODES.map((n) => [n.id, n]));
/** Every node's id, in tree order. */
export const ALL_IDS = NODES.map((n) => n.id);

/** What everything cost before the tree (2026-11-13): the move pays back the difference (see moveWallet). */
export const OLD_PRICES = {
  pistol: 300, revolver: 550, shotgun: 650, rifle: 900, minigun: 2500, sniper: 1600,
  lovity: 800, falsity: 1600, cruelty: 3000,
  excess: 200, barricade: 275, reload: 350, silencer: 500, tracker: 600, nvg: 700, medkit: 850, parcels: 1000,
  decoy: 1150, flashbang: 1300, toolkit: 1500, hacker: 1700, stim: 1950, shield: 2200, invis: 2800,
};

/**
 * What each node cost from prompt 15 (2026-11-13) till prompt 16 put every price up ten times (a slip: they were meant
 * to start at $250, not $25). What was bought in that time is paid back at these prices (moveWallet3 in the server).
 */
export const P15_PRICES = {
  'carbine-mag': 25, 'carbine-grip': 25, 'carbine-reload': 30, pistol: 40, 'pistol-dot': 45, 'pistol-mag': 40, revolver: 90,
  'revolver-loader': 80, sniper: 220, 'sniper-bolt': 150, shotgun: 75, 'shotgun-choke': 50, 'shotgun-holo': 90, rifle: 100,
  'rifle-comp': 55, 'rifle-scope': 110, minigun: 300, 'minigun-spin': 160, 'laser-steady': 25, 'laser-green': 60, muffled: 35,
  lovity: 90, 'lovity-hearts': 110, falsity: 180, 'falsity-long': 160, cruelty: 320, 'sense-long': 25, 'sense-long2': 50,
  'sense-far': 55, 'ball-fast': 30, 'ball-fast2': 60, 'lunge-long': 30, 'lunge-cd': 55, 'flicker-cd': 25, 'ghost-cd': 45,
  'smash-cd': 40, 'parcels-more': 35, excess: 25, reload: 45, 'reload-cd': 70, silencer: 65, barricade: 35, toolkit: 180,
  hacker: 200, tracker: 75, 'tracker-fast': 55, nvg: 85, flashbang: 160, 'flash-more': 240, medkit: 100, stim: 230,
  'stim-long': 120, shield: 260, parcels: 120, decoy: 140, 'decoy-long': 100, invis: 320, 'invis-long': 260,
};

/** Free for everyone (the middle, the branches, the carbine, plain Verity). */
export const isFree = (id) => Boolean(anyNode(id)) && anyNode(id).price === 0; // (a season's branch too)
/** How far out a node is (the middle 0, the branches 1). */
export const depthOf = (id) => { let d = 0; for (let n = NODE[id]; n && n.parents.length; n = NODE[n.parents[0]]) d++; return d; };

/** Every node on the way to this one (all its parents, theirs, and so on), nearest first. */
export function ancestors(id) {
  const out = []; const seen = new Set([id]); const todo = [...((NODE[id] || {}).parents || [])];
  while (todo.length) { const p = todo.shift(); if (seen.has(p) || !NODE[p]) continue; seen.add(p); out.push(p); todo.push(...NODE[p].parents); }
  return out;
}

/** Every node that needs this one, however far on. */
export function descendants(id) {
  const out = []; const seen = new Set([id]);
  let grew = true;
  while (grew) {
    grew = false;
    for (const n of NODES) if (!seen.has(n.id) && n.parents.some((p) => seen.has(p))) { seen.add(n.id); out.push(n.id); grew = true; }
  }
  return out;
}

/** Can this node be bought next with what you own (ids, or a Set)? (Not whether you can afford it.) */
export function canBuy(id, owned) {
  const has = owned instanceof Set ? owned : new Set(owned);
  const n = anyNode(id);
  return Boolean(n) && !has.has(id) && !isFree(id) && n.price != null && n.parents.every((p) => has.has(p) || isFree(p));
}

/** Everything a Developer's day pass opens up (every node but the staff-only ones): kept by nobody. */
export const passOwned = () => NODES.filter((n) => !n.staffOnly).map((n) => n.id);

export function effectsOf(owned) {
  const has = owned === 'all' ? null : owned instanceof Set ? owned : new Set(owned || []);
  const fx = {};
  for (const n of NODES) {
    if (!n.effect || (has && !has.has(n.id))) continue;
    const { stat, amount } = n.effect;
    if (howOf(stat) === 'set') fx[stat] = amount; else fx[stat] = r4((fx[stat] || 0) + amount);
  }
  return fx;
}

/** A stat with these effects: base, changed (×, + or set). */
export function applyStat(stat, base, fx) {
  const a = fx && fx[stat];
  if (a == null) return base;
  const how = howOf(stat);
  return how === 'set' ? a : how === 'add' ? base + a : base * (1 + a);
}
/** × for a 'mul' stat (1 if they haven't got it). */
export const mulOf = (fx, stat) => 1 + ((fx && fx[stat]) || 0);
/** + for an 'add' stat (0 if they haven't got it). */
export const addOf = (fx, stat) => (fx && fx[stat]) || 0;

/** A grenade (guns.js NADES) with someone's upgrades on it (the Secondaries branch). */
export function nadeWith(d, fx) {
  if (!d || !fx || (fx['nade.n'] == null && fx['nade.fuse'] == null && fx['nade.radius'] == null)) return d;
  return { ...d, n: d.n + Math.round(addOf(fx, 'nade.n')), fuse: Math.round(d.fuse * mulOf(fx, 'nade.fuse')), radius: Math.round(d.radius * mulOf(fx, 'nade.radius') * 100) / 100 };
}

/** A gun (guns.js) with someone's upgrades on it: a copy if anything changed, else the same gun. */
export function gunWith(g, fx) {
  if (!g || !fx) return g;
  let out = null;
  const edit = () => (out ||= { ...g, spread: g.spread.slice(), climb: g.climb.slice() });
  const k = (f) => `gun.${g.id}.${f}`;
  for (const f of ['reloadMs', 'fireMs', 'spinMs']) if (fx[k(f)] != null && g[f] != null) edit()[f] = Math.round(applyStat(k(f), g[f], fx));
  for (const f of ['adsSpeed', 'speed', 'dmg', 'reach']) if (fx[k(f)] != null && g[f] != null) edit()[f] = r4(applyStat(k(f), g[f], fx));
  if (fx[k('blue')] && g.mode === 'flame') { const o = edit(); o.blue = fx[k('blue')]; o.dmg = r4(o.dmg * (1 + o.blue)); } // (the ★ blue flame: hotter, and it looks it)
  if (fx[k('mag')] != null && g.mag != null) edit().mag = Math.round(applyStat(k('mag'), g.mag, fx));
  if (fx[k('climb')] != null) { const m = mulOf(fx, k('climb')); edit().climb = g.climb.map((c) => c * m); }
  if (fx[k('spread')] != null) { const m = mulOf(fx, k('spread')); edit().spread = g.spread.map((s) => s * m); }
  if (fx['guns.laser'] != null && g.mode !== 'orbital') edit().spread[1] *= mulOf(fx, 'guns.laser');
  if (fx['guns.loud'] != null && g.loud) edit().loud = g.loud * mulOf(fx, 'guns.loud');
  const s = fx[k('sight')];
  if (s && SIGHTS[s] && s !== g.sight) {
    const S = SIGHTS[s]; const o = edit();
    o.sight = s; o.zoom = Math.max(g.zoom, S.zoom || 0); o.adsSpeed = g.adsSpeed * (S.ads || 1);
  }
  if (fx['guns.laserTint'] && LASERS[fx['guns.laserTint']] && g.mode !== 'orbital') edit().laserTint = fx['guns.laserTint'];
  if (g.sec) {
    if (fx['sec.reloadMs'] != null) edit().reloadMs = Math.round(applyStat('sec.reloadMs', g.reloadMs, fx));
    if (fx['sec.drawMs'] != null) edit().drawMs = Math.round(applyStat('sec.drawMs', g.drawMs, fx));
    if (fx['sec.magK'] != null && g.mag > 2) edit().mag = Math.max(g.mag, Math.round(applyStat('sec.magK', g.mag, fx)));
    if (fx['sec.climb'] != null) { const m = mulOf(fx, 'sec.climb'); edit().climb = g.climb.map((c) => c * m); }
    if (fx['sec.spares'] != null) edit().spares = (g.spares || 0) + addOf(fx, 'sec.spares');
  }
  // the parts fitted in the Gunsmith (engine/attachments.js: the server puts them in your upgrades as 'gun.<id>.kit')
  if (fx[k('kit')]) return withKit(out || g, fx[k('kit')]);
  return out || g;
}

/** An ability (gear.js) with someone's upgrades on it: a copy if anything changed, else the same one. */
export function gearWith(def, fx) {
  if (!def || !fx) return def;
  let out = null;
  const pre = `gear.${def.id}.`;
  for (const stat of Object.keys(fx)) {
    if (!stat.startsWith(pre)) continue;
    const f = stat.slice(pre.length);
    if (typeof def[f] !== 'number') continue;
    (out ||= { ...def })[f] = applyStat(stat, def[f], fx);
    // (counts and times in whole numbers; multipliers and metres as they are: ×3.3, 23 m, 0.45)
    out[f] = f === 'n' || f === 'fewer' || Math.abs(def[f]) >= 100 ? Math.max(0, Math.round(out[f])) : r4(out[f]);
  }
  return out || def;
}

export function shopItems() {
  const slots = { gun: null, type: 'verity', gear: 'ability', sec: 'secondary', nade: 'secondary' };
  const out = NODES.filter((n) => !n.link).map((n) => ({
    id: n.id, name: n.name, icon: n.icon, price: n.price, staffOnly: Boolean(n.staffOnly), requires: n.parents.slice(),
    ...(n.item ? (slots[n.item.kind] ? { slot: slots[n.item.kind] } : {}) : { upgrade: true }),
  }));
  // (going without an ability: free, never drawn in the tree)
  out.push({ id: 'none', name: GEAR.none.name, icon: GEAR.none.icon, price: 0, staffOnly: false, slot: 'ability', requires: [] });
  out.push({ id: NO_SEC, name: 'No secondary', icon: '▫️', price: 0, staffOnly: false, slot: 'secondary', requires: [] });
  const hat = SEASON_NODE[HAT];
  out.push({ id: HAT, name: hat.name, icon: hat.icon, price: hat.price, staffOnly: false, slot: 'hat', season: 'winter', cosmetic: true, requires: [] });
  out.push({ id: NO_HAT, name: 'No hat', icon: '🙅', price: 0, staffOnly: false, slot: 'hat', season: 'winter', cosmetic: true, requires: [] });
  out.push({ id: ACCEL, name: GUNS.accel.name, icon: GUNS.accel.icon, price: GUNS.accel.price, staffOnly: false, season: GUNS.accel.season, requires: [] });
  out.push({ id: SNOWBALL, name: GEAR.snowball.name, icon: GEAR.snowball.icon, price: null, staffOnly: false, slot: 'ability', season: 'winter', advent: GEAR.snowball.advent, requires: [] }); // (no price: never for sale; the advent calendar grants it)
  out.push({ id: SNOW_CANNON, name: 'Snow Cannon', icon: '🌨️', price: 10_000, staffOnly: false, season: 'winter', upgrade: true, requires: [SNOWBALL] });
  return out;
}

// ---------------------------------------------------------------- showing it
const sec = (ms) => `${+(ms / 1000 + 1e-9).toFixed(ms < 10_000 ? 2 : 1)} s`;
const pct = (v) => `${Math.round(v * 100)}%`;

/** A stat's value right now (for these effects), with its base from the right table. */
export function statValue(stat, fx) {
  const parts = stat.split('.');
  const f = parts[parts.length - 1];
  if (parts[0] === 'gun') {
    const g = GUNS[parts[1]];
    if (f === 'climb' || f === 'spread' || f === 'adsSpeed') return mulOf(fx, stat);
    if (f === 'sight') return (fx && fx[stat]) || g.sight;
    return applyStat(stat, g[f], fx);
  }
  if (parts[0] === 'sec') return f === 'spares' ? addOf(fx, stat) : mulOf(fx, stat);
  if (parts[0] === 'nade') return f === 'n' ? addOf(fx, stat) : mulOf(fx, stat);
  if (parts[0] === 'guns') return f === 'laserTint' ? (fx && fx[stat]) || 'red' : mulOf(fx, stat);
  if (parts[0] === 'type' && f === 'speed') return applyStat(stat, VTYPES[parts[1]].speed || 1, fx);
  if (parts[0] === 'v' && f === 'crawl') return applyStat(stat, VBASE.crawl, fx);
  if (parts[0] === 'gear') return applyStat(stat, GEAR[parts[1]][f], fx);
  if (parts[0] === 'type') return applyStat(stat, VTYPES[parts[1]][f], fx);
  return applyStat(stat, VBASE[f], fx);
}

/** A stat's value, as it reads. */
export function statText(stat, v) {
  const parts = stat.split('.');
  const f = parts[parts.length - 1];
  const unit = (STATS[f] || {}).unit;
  if (stat === 'type.cruelty.speed') return `×${(v + 1e-9).toFixed(2)}`;
  if (parts[0] === 'sec') return f === 'spares' ? `+${Math.round(v)}` : pct(v);
  if (parts[0] === 'nade') return f === 'n' ? `+${Math.round(v)}` : pct(v);
  if (unit === 'pct') return pct(v);
  if (unit === 'x') return `×${+(v + 1e-9).toFixed(2)}`;
  if (unit === 'm') return `${+(v + 1e-9).toFixed(1)} m`;
  if (unit === 'mps') return `${(v + 1e-9).toFixed(2)} m/s`;
  if (unit === 'n') return String(Math.round(v * 10) / 10);
  const fg = parts[0] === 'gun' && GUNS[parts[1]] && GUNS[parts[1]].mode === 'flame' ? GUNS[parts[1]] : null; // (the flamethrower: fuel in seconds, heat a second)
  if (fg && f === 'mag') return `${+(v * fg.flame.tickMs / 1000 + 1e-9).toFixed(1)} s of fire`;
  if (fg && f === 'dmg') return `${Math.round(v * 1000 / fg.flame.tickMs)} a second up close`;
  if (f === 'mag') return `${Math.round(v)} ${GUNS[parts[1]] && GUNS[parts[1]].shells ? 'shells' : 'rounds'}`;
  if (f === 'sight') return (SIGHTS[v] || { name: v }).name;
  if (f === 'laserTint') return (LASERS[v] || { name: v }).name;
  if (['climb', 'spread', 'laser', 'loud', 'senseFar'].includes(f)) return pct(v);
  if (f === 'ball') return `${(v + 1e-9).toFixed(2)}× his crawl`;
  if (f === 'dodge') return pct(v);
  if (f === 'n' || f === 'parcels') return String(Math.round(v));
  return sec(v);
}

/**
 * What a node changes, before → after: [{ name, stat, before, after, text }] (an item: none). fx: the effects of what
 * they own; owned: whether this node is one of them (then it's what it was without it → what it is now).
 */
export function nodeLines(id, fx, owned = false) {
  const n = NODE[id];
  if (!n || !n.effect) return [];
  const { stat, amount } = n.effect;
  const now = { ...(fx || {}) }; const other = { ...now };
  if (howOf(stat) === 'set') { if (owned) delete other[stat]; else other[stat] = amount; } else {
    other[stat] = r4((other[stat] || 0) + (owned ? -amount : amount));
    if (!other[stat]) delete other[stat];
  }
  const before = statValue(stat, owned ? other : now); const after = statValue(stat, owned ? now : other);
  const name = statName(stat);
  return [{ name, stat, before, after, text: `${name}: ${statText(stat, before)} → ${statText(stat, after)}` }];
}

export function offGunOf(id) {
  const p = fromItem(id);
  const n = NODE[id];
  const m = n && n.effect && /^gun\.([a-z0-9]+)\./.exec(String(n.effect.stat || ''));
  const gun = p ? p.gun : GUNS[id] ? id : m ? m[1] : null;
  return gun && GUNS[gun] && GUNS[gun].off ? gun : null;
}
