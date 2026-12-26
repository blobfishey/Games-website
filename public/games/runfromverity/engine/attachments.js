import { GUNS } from './guns.js';

export const GID = 'runfromverity';

/** The slots, in order. */
export const SLOTS = ['optic', 'laser', 'mag', 'muzzle', 'grip', 'stock', 'finish'];
export const SLOT = {
  optic: { name: 'Optic', icon: '🔭', what: 'What you aim through: how close it brings things, and how fast it comes up.' },
  laser: { name: 'Laser', icon: '🔴', what: 'The laser on the side: how tight your shots go with it on, and who can see the beam.' },
  mag: { name: 'Magazine', icon: '📦', what: 'Rounds in each magazine, and how fast it goes in.' },
  muzzle: { name: 'Muzzle', icon: '🧯', what: 'The end of the barrel: kick, flash, and how far away he hears you.' },
  grip: { name: 'Grip', icon: '✊', what: 'Under the barrel: kick and spread, against how fast it comes up.' },
  stock: { name: 'Stock', icon: '🪵', what: 'Against your shoulder: kick, against aiming and moving.' },
  finish: { name: 'Finish', icon: '🎨', what: 'The colour of it. Looks only.' },
};
/** A slot's name on one gun (a revolver's magazine is its cylinder). */
const SLOT_NAMES = { revolver: { mag: 'Cylinder' }, shotgun: { mag: 'Tube' }, minigun: { mag: 'Ammo box' }, flamer: { mag: 'Tank', muzzle: 'Nozzle tip' }, accel: { mag: 'Energy core' } };
export const slotName = (gun, slot) => (SLOT_NAMES[gun] && SLOT_NAMES[gun][slot]) || SLOT[slot].name;

/**
 * Every part, by slot. Numbers (× against a bare gun, so the factory part's own count as ×1 on the gun it came with):
 *   zoom   how far aiming narrows the view (absolute; the factory optic keeps the gun's own)
 *   ads    × how fast it comes up        speed  × how fast you move with it    climb  × the kick
 *   spread × every spread                hip    × the spread from the hip      laser  × the spread with the laser on
 *   loud   × how far away he hears it    flash  × the muzzle flash             reload × the reload time
 *   rounds + rounds in a magazine (per gun: ROUNDS)                            light  × the flashlight's cone
 *   steady × spread and kick while you crouch (a bipod)
 *   (the flamethrower's: reach × how far the stream goes, cone × how wide it is, heat × how hot (its damage), steer ×
 *   how fast it follows a swing, shake × how much it shakes in your hands)
 *   (the Accelerator's energy core: lv, its level 0…5, bought in order; ACCEL_LEVELS has each level's numbers)
 *   sight  what aiming looks like (hud.js: irons, reddot, holo, prism, scope, sniper, canted)
 *   tint   the laser's colour (tree.js LASERS); beam: 'none' (no laser) | 'faint' (only you see it)
 * price: dollars (0: free, everyone has it); needs: a part in the same slot you must own first (on that gun).
 */
export const PARTS = {
  optic: {
    irons: { name: 'Iron sights', icon: '🎯', price: 0, zoom: 0.25, ads: 1.12, sight: 'irons', desc: 'Just the irons: the quickest up, and hardly any closer.' },
    reflex: { name: 'Reflex red dot', icon: '🔴', price: 400, zoom: 0.32, ads: 1.1, sight: 'reddot', desc: 'A lit red dot on a small window: quick to come up, a little closer.' },
    holo: { name: 'Holographic', icon: '💠', price: 600, zoom: 0.4, ads: 1.05, sight: 'holo', desc: 'A ring and a dot floating in a window: easy to pick up, a touch closer.' },
    prism2: { name: '2× prism', icon: '🔍', price: 800, zoom: 0.5, ads: 1.0, sight: 'prism', desc: 'A short prism scope with an etched chevron: twice as close.' },
    scope4: { name: '4× combat scope', icon: '🔭', price: 1200, zoom: 0.75, ads: 0.88, speed: 0.99, sight: 'scope', needs: 'prism2', desc: 'Four times as close, with turrets and an eye cup: slower to come up, and heavier.' },
    scope8: { name: '8× long scope', icon: '🔭', price: 0, zoom: 0.875, ads: 0.75, speed: 0.98, sight: 'sniper', desc: 'Eight times as close: the slowest to come up.' },
    canted: { name: 'Canted backup irons', icon: '📐', price: 500, zoom: 0.2, ads: 1.25, sight: 'canted', desc: 'Irons set at 45°: tip the gun to aim. The fastest of all, with almost no zoom.' },
  },
  laser: {
    red: { name: 'Red laser module', icon: '🔴', price: 0, laser: 1, desc: 'The one it came with: a red beam and a red dot, and your shots go tighter with it on.' },
    none: { name: 'No laser', icon: '⭕', price: 0, ads: 1.04, speed: 1.01, beam: 'none', desc: 'Take it off: a little lighter, and no beam to give you away (or to steady your aim).' },
    green: { name: 'Green laser module', icon: '🟢', price: 600, laser: 0.92, ads: 0.98, tint: 'green', desc: 'Brighter and longer: your shots go tighter with it on. Everyone sees it further off, him too.' },
    combo: { name: 'Laser + flashlight combo', icon: '🔦', price: 900, laser: 0.96, light: 1.35, ads: 0.94, speed: 0.99, desc: 'A laser and a bigger torch in one box: a much wider beam of light, but it\'s heavy.' },
    faint: { name: 'Faint laser (IR-style)', icon: '🫥', price: 1500, laser: 1.05, ads: 0.99, beam: 'faint', needs: 'green', desc: 'A dim beam only you can see (and a fainter dot): he never sees it.' },
  },
  mag: {
    std: { name: 'Standard', icon: '📦', price: 0, desc: 'The magazine it came with.' },
    ext: { name: 'Extended', icon: '📏', price: 400, rounds: 'ext', reload: 1.08, ads: 0.97, desc: 'More rounds before you reload; a bit longer to change and to come up.' },
    drum: { name: 'Drum', icon: '🥁', price: 1200, rounds: 'drum', reload: 1.3, ads: 0.88, speed: 0.97, needs: 'ext', desc: 'A big round drum with a winding key: lots of rounds, but heavy and slow to change.' },
    twin: { name: 'Fast-mag (taped twin)', icon: '⚡', price: 700, reload: 0.8, ads: 0.95, speed: 0.99, desc: 'Two magazines taped together: flip it over and it\'s in. Heavier.' },
    light: { name: 'Light polymer', icon: '🪶', price: 300, rounds: 'light', reload: 0.94, ads: 1.06, speed: 1.015, desc: 'A light polymer magazine: fewer rounds, but quicker in every way.' },
    saddle: { name: 'Side saddle', icon: '🧷', price: 600, reload: 0.85, ads: 0.96, speed: 0.99, desc: 'Spare shells on the side, right where your hand goes: each one goes in faster.' },
    core: { name: 'Standard core', icon: '🔋', price: 0, lv: 0, desc: 'The void-gem core it came with (Level 0): four seconds of winding up, a 6.5 second beam (10 ticks a second, 110% of his health in all), 30 m, then six seconds to cool. Battery: about 21 seconds of winding up and beam a round (two whole bursts).' },
    lv1: { name: 'Core Lv 1: Extra Juice', icon: '🔋', price: 2000, lv: 1, desc: 'More juice through the core: a whole beam on his body hits 25% harder (138% of his health, not 110%: 4.7 seconds of it puts him down). The battery lasts 15% longer (24 s).' },
    lv2: { name: 'Core Lv 2: Second Energy Canister', icon: '🔋', price: 6000, lv: 2, needs: 'lv1', desc: 'A second canister feeds it: it winds up in 3.2 seconds (not 4), reaches 33 m, and hits twice as hard as the standard core (230% in all, 2.8 seconds puts him down). The battery lasts longer again (29 s).' },
    lv3: { name: 'Core Lv 3: Powerhouse Armor', icon: '🔋', price: 9500, lv: 3, needs: 'lv2', desc: 'A heavier, armoured housing round the core: it hits 3.4 times as hard as the standard core (370%, 1.8 seconds on his body puts him down) and cools in 2.4 seconds (not 6). Battery: 35 s.' },
    super: { name: 'Core Lv 4: Supercharger', icon: '⚡', price: 24500, lv: 4, needs: 'lv3', desc: 'Twin canisters on a heavier regulator: it winds up in 2 seconds, ticks faster, reaches 36 m, and hits six times as hard as the standard core (670%: a second on his body puts him down). Battery: 44 s.' },
    lv5: { name: 'Core Lv 5: Vessel of Infinite Destruction', icon: '💜', price: 43500, lv: 5, needs: 'super', desc: 'The top level, with purple trim: it winds up in 1.5 seconds, ticks 20 times a second, reaches 38 m, holds on to him more easily, and hits ten times as hard as the standard core (1,130%: half a second on his body puts him down). The battery lasts three times as long as the standard core\'s (63 s).' },
    moon: { name: 'Moon clips', icon: '🌙', price: 500, reload: 0.8, speed: 0.99, desc: 'All six on one ring: in at once.' },
    tank: { name: 'Standard tank', icon: '🛢️', price: 0, desc: 'The tank it came with: nearly ten seconds of fire.' },
    bigtank: { name: 'Big tank', icon: '🛢️', price: 1100, rounds: 'bigtank', reload: 1.18, speed: 0.97, desc: 'Three more seconds of fire in a fatter tank: heavier to carry, and slower to swap.' },
    lighttank: { name: 'Light tank', icon: '🪶', price: 500, rounds: 'lighttank', reload: 0.8, speed: 1.02, desc: 'A small aluminium tank: two and a half seconds less fire, but light, and quick to swap.' },
    seven: { name: 'Seven-shot cylinder', icon: '7️⃣', price: 900, rounds: 'seven', reload: 1.1, ads: 0.96, climb: 1.03, desc: 'One more round in a bigger cylinder: heavier, and slower to load.' },
    fluted: { name: 'Fluted cylinder', icon: '🌀', price: 400, ads: 1.06, speed: 1.01, climb: 1.06, desc: 'Grooves cut out of the cylinder: lighter and quicker, but it kicks more.' },
  },
  muzzle: {
    bare: { name: 'Bare muzzle', icon: '⭕', price: 0, desc: 'Nothing on the end.' },
    hider: { name: 'Flash hider', icon: '🌟', price: 300, flash: 0.45, climb: 0.98, ads: 0.99, desc: 'Prongs that break up the flash: much less of it.' },
    comp: { name: 'Compensator', icon: '🧯', price: 500, climb: 0.9, flash: 1.1, loud: 1.05, desc: 'Ports on top push the barrel down: less kick, a little louder.' },
    brake: { name: 'Muzzle brake', icon: '💨', price: 700, climb: 0.85, hip: 0.97, flash: 1.25, loud: 1.12, ads: 0.99, needs: 'comp', desc: 'Big side ports: the least kick, but a big flash and he hears it further off.' },
    supp: { name: 'Suppressor', icon: '🔇', price: 1500, loud: 0.55, flash: 0.15, climb: 0.93, ads: 0.9, speed: 0.985, needs: 'hider', desc: 'A long can: he hears your shots from about half as far, and there\'s hardly any flash. Long and heavy.' },
    nozzle: { name: 'Standard nozzle', icon: '🔥', price: 0, desc: 'The nozzle it came with: a stream that widens as it goes.' },
    jet: { name: 'Jet tip', icon: '🎯', price: 900, reach: 1.25, cone: 0.55, loud: 1.05, desc: 'A narrow tip: a tight jet that reaches a quarter further, but it\'s thin, so it\'s harder to keep on him.' },
    fan: { name: 'Fan tip', icon: '🪭', price: 700, reach: 0.72, cone: 1.55, heat: 0.9, desc: 'A flat, wide tip: a broad sheet of fire that\'s easy to land, but short, and a little cooler.' },
    supps: { name: 'Short suppressor', icon: '🔈', price: 400, loud: 0.72, flash: 0.25, climb: 0.96, ads: 0.96, speed: 0.995, desc: 'A short can: not as quiet as the long one, but lighter and quicker to aim.' },
  },
  grip: {
    none: { name: 'No grip', icon: '⭕', price: 0, desc: 'Nothing under the barrel.' },
    vert: { name: 'Vertical foregrip', icon: '✊', price: 300, climb: 0.9, ads: 0.96, desc: 'Straight down: less kick, a little slower to come up.' },
    angled: { name: 'Angled grip', icon: '📐', price: 400, climb: 0.95, ads: 1.04, desc: 'Swept back: quicker to come up, a little less kick.' },
    stubby: { name: 'Stubby grip', icon: '🍄', price: 350, hip: 0.92, climb: 0.97, ads: 0.98, desc: 'Short and stout: tighter from the hip.' },
    handle: { name: 'Front handle', icon: '✊', price: 0, desc: 'The handle it came with, under the barrel.' },
    brace: { name: 'Forearm brace', icon: '🦾', price: 600, steer: 0.75, cone: 0.9, shake: 0.6, speed: 0.98, desc: 'A heavy handle with a cuff round your forearm: a steadier, tighter stream, but slower to swing round, and heavy.' },
    pgrip: { name: 'Pistol grip', icon: '🔫', price: 450, steer: 1.35, cone: 1.1, shake: 1.3, speed: 1.02, desc: 'Just a grip: light and quick to swing round, but the stream wanders wider.' },
    bipod: { name: 'Folding bipod', icon: '🦵', price: 800, steady: 0.65, ads: 0.92, speed: 0.98, desc: 'Two legs that fold down: very steady while you crouch, but heavy.' },
  },
  stock: {
    fixed: { name: 'Fixed stock', icon: '🪵', price: 0, desc: 'The stock it came with.' },
    coll: { name: 'Collapsible stock', icon: '📏', price: 300, ads: 1.06, climb: 1.05, desc: 'Slides in and out: quicker to come up, a little more kick.' },
    skel: { name: 'Skeleton stock', icon: '🦴', price: 500, speed: 1.02, ads: 1.04, climb: 1.1, desc: 'An open frame: light to carry and quick, but it kicks.' },
    pad: { name: 'Padded heavy stock', icon: '🧱', price: 600, climb: 0.88, ads: 0.93, speed: 0.985, desc: 'A thick rubber pad: much less kick, slower to come up and to carry.' },
  },
  finish: {
    factory: { name: 'Factory', icon: '⬛', price: 0, desc: 'The colours it came in.' },
    black: { name: 'Matte black', icon: '🖤', price: 250, desc: 'All black. Looks only.' },
    tan: { name: 'Desert tan', icon: '🏜️', price: 250, desc: 'Sandy tan. Looks only.' },
    od: { name: 'Olive drab', icon: '🫒', price: 250, desc: 'Army green. Looks only.' },
    wood: { name: 'Woodland camo', icon: '🌲', price: 400, desc: 'Greens and browns in blotches. Looks only.' },
    urban: { name: 'Urban grey', icon: '🏙️', price: 300, desc: 'Concrete greys in blocks. Looks only.' },
    gold: { name: 'Gold', icon: '🥇', price: 5000, desc: 'Polished gold. Looks only, and very dear.' },
  },
};

/** A part's name on one gun, if it isn't the usual (an extended shotgun magazine is a longer tube). */
const PART_NAMES = {
  shotgun: { 'mag.std': 'Standard tube', 'mag.ext': 'Extended tube' },
  minigun: { 'mag.std': 'Standard box', 'mag.ext': 'Big ammo box', 'mag.light': 'Light ammo box' },
  revolver: { 'mag.std': 'Standard cylinder' },
  pistol: { 'laser.red': 'Compact red laser', 'laser.green': 'Compact green laser', 'muzzle.supp': 'Long suppressor' },
  carbine: { 'optic.prism2': 'Compact 2× scope' },
};
export const partName = (gun, slot, id) => (PART_NAMES[gun] && PART_NAMES[gun][`${slot}.${id}`]) || ((PARTS[slot] || {})[id] || {}).name || id;

/** Rounds a magazine part adds (or takes), per gun. */
export const ROUNDS = {
  carbine: { ext: 2, drum: 7, light: -1 },
  pistol: { ext: 3, light: -2 },
  rifle: { ext: 6, drum: 20, light: -5 },
  shotgun: { ext: 1 },
  minigun: { ext: 15, light: -25 },
  flamer: { bigtank: 30, lighttank: -26 },
  revolver: { seven: 1 },
};

const FIN = ['factory', 'black', 'tan', 'od', 'wood', 'urban', 'gold'];
/**
 * What fits each gun: per slot, its parts (the first: what it comes with). A slot it hasn't got is "not available on
 * this gun" (the minigun has no optic, the handguns no grip or stock, the launcher only an optic, a laser and a finish,
 * the flamethrower a nozzle tip, a tank, a grip and a finish, the orbital cannon nothing).
 */
export const FITS = {
  carbine: { optic: ['prism2', 'irons', 'reflex', 'holo', 'scope4', 'canted'], laser: ['red', 'none', 'green', 'combo', 'faint'], mag: ['std', 'ext', 'drum', 'twin', 'light'], muzzle: ['brake', 'bare', 'hider', 'comp', 'supp'], grip: ['none', 'vert', 'angled', 'stubby'], stock: ['fixed', 'coll', 'skel', 'pad'], finish: FIN },
  pistol: { optic: ['irons', 'reflex'], laser: ['red', 'none', 'green'], mag: ['std', 'ext', 'light'], muzzle: ['supp', 'supps'], finish: FIN },
  revolver: { optic: ['irons', 'reflex'], laser: ['red', 'none', 'green'], mag: ['std', 'moon', 'seven', 'fluted'], muzzle: ['bare', 'comp'], finish: FIN },
  shotgun: { optic: ['irons', 'reflex', 'holo'], laser: ['red', 'none', 'green', 'combo'], mag: ['std', 'ext', 'saddle'], muzzle: ['bare', 'comp', 'brake'], stock: ['fixed', 'coll', 'skel', 'pad'], finish: FIN },
  rifle: { optic: ['holo', 'irons', 'reflex', 'prism2', 'scope4', 'canted'], laser: ['red', 'none', 'green', 'combo', 'faint'], mag: ['std', 'ext', 'drum', 'twin', 'light'], muzzle: ['hider', 'bare', 'comp', 'brake', 'supp'], grip: ['none', 'vert', 'angled', 'stubby', 'bipod'], stock: ['fixed', 'coll', 'skel', 'pad'], finish: FIN },
  minigun: { laser: ['red', 'none', 'green', 'combo'], mag: ['std', 'ext', 'light'], grip: ['none', 'bipod'], finish: FIN },
  flamer: { mag: ['tank', 'bigtank', 'lighttank'], muzzle: ['nozzle', 'jet', 'fan'], grip: ['handle', 'brace', 'pgrip'], finish: FIN },
  accel: { mag: ['core', 'lv1', 'lv2', 'lv3', 'super', 'lv5'], finish: FIN },
  sniper: { optic: ['scope8', 'scope4', 'canted'], laser: ['red', 'none', 'green', 'combo', 'faint'], muzzle: ['brake', 'bare', 'hider', 'comp', 'supp'], grip: ['bipod', 'none'], stock: ['fixed', 'skel', 'pad'], finish: FIN },
  rpg: { optic: ['irons', 'reflex'], laser: ['red', 'none'], finish: FIN },
  orbital: {},
};
/** The guns the Gunsmith works on, in the order they're shown (guns.js ORDER). */
export const GUN_ORDER = ['carbine', 'pistol', 'revolver', 'shotgun', 'rifle', 'minigun', 'flamer', 'sniper', 'rpg', 'accel', 'orbital'];

/** Does this part fit this gun, in this slot? */
export const fits = (gun, slot, part) => Boolean(FITS[gun] && FITS[gun][slot] && FITS[gun][slot].includes(part));
/** The slots this gun has. */
export const slotsOf = (gun) => SLOTS.filter((s) => FITS[gun] && FITS[gun][s] && FITS[gun][s].length);
/** What the gun comes with in a slot (null: it hasn't got that slot). */
export const factoryOf = (gun, slot) => (FITS[gun] && FITS[gun][slot] && FITS[gun][slot][0]) || null;
/** The gun with nothing changed: every slot's factory part. */
export function defaultKit(gun) {
  const out = {};
  for (const s of slotsOf(gun)) out[s] = factoryOf(gun, s);
  return out;
}
/** The shop's id for a part on a gun. */
export const itemId = (gun, slot, part) => `gs.${gun}.${slot}.${part}`;
/** A shop id back to { gun, slot, part } (or null). */
export function fromItem(id) {
  const m = /^gs\.([a-z0-9]+)\.([a-z]+)\.([a-z0-9]+)$/.exec(String(id || ''));
  return m && fits(m[1], m[2], m[3]) ? { gun: m[1], slot: m[2], part: m[3] } : null;
}
/** A part's price on a gun: the factory part (and anything priced 0) is free. */
export const priceOf = (gun, slot, part) => (factoryOf(gun, slot) === part ? 0 : ((PARTS[slot] || {})[part] || {}).price || 0);
/** The part this one needs first, on this gun (null: none, or what it needs doesn't fit this gun). */
export function needsOf(gun, slot, part) {
  const n = ((PARTS[slot] || {})[part] || {}).needs;
  return n && factoryOf(gun, slot) !== part && fits(gun, slot, n) && factoryOf(gun, slot) !== n ? n : null;
}

export function partItems() {
  const out = [];
  for (const gun of GUN_ORDER) {
    for (const slot of slotsOf(gun)) {
      for (const part of FITS[gun][slot]) {
        const price = priceOf(gun, slot, part); const need = needsOf(gun, slot, part);
        out.push({
          id: itemId(gun, slot, part), name: `${GUNS[gun].name}: ${partName(gun, slot, part)}`, icon: PARTS[slot][part].icon, price, staffOnly: false,
          requires: [gun, ...(need ? [itemId(gun, slot, need)] : [])], part: { gun, slot, id: part }, ...(GUNS[gun].season ? { season: GUNS[gun].season } : {}),
        });
      }
    }
  }
  return out;
}

/**
 * A kit (what's on the gun: { slot: part }) made safe: every slot the gun has, filled; a part that doesn't fit, or that
 * isn't theirs (owns(itemId) false), goes back to the factory one. owns: null = anything.
 */
export function cleanKit(gun, kit, owns = null) {
  const out = {};
  for (const s of slotsOf(gun)) {
    const want = kit && kit[s];
    out[s] = want && fits(gun, s, want) && (priceOf(gun, s, want) === 0 || !owns || owns(itemId(gun, s, want))) ? want : factoryOf(gun, s);
  }
  return out;
}
/** Is this the gun as it came (nothing changed)? */
export const isFactory = (gun, kit) => slotsOf(gun).every((s) => !kit || !kit[s] || kit[s] === factoryOf(gun, s));

export function kitsFx(attachments, owns = null) {
  const fx = {};
  for (const gun of Object.keys(attachments || {})) {
    if (!FITS[gun]) continue;
    const k = cleanKit(gun, attachments[gun], owns);
    if (!isFactory(gun, k)) fx[`gun.${gun}.kit`] = k;
  }
  return fx;
}

const num = (p, k) => (p && typeof p[k] === 'number' ? p[k] : 1);
const r4 = (n) => Math.round(n * 10000) / 10000;
/**
 * A gun (guns.js, maybe with tree upgrades) with a kit on it: a copy with its numbers changed (each part against the
 * gun's factory part), plus what the browsers draw with: kit (the full kit), sight, laserTint, beam, flash, light,
 * steady.
 */
export function withKit(g, kit) {
  const gun = g.id;
  if (!FITS[gun]) return g;
  const k = cleanKit(gun, kit);
  const o = { ...g, spread: g.spread.slice(), climb: g.climb.slice(), kit: k, flash: g.flash || 1, light: g.light || 1, steady: g.steady || 1 };
  let ads = 1; let speed = 1; let climb = 1; let spread = 1; let hip = 1; let laser = 1; let loud = 1; let flash = 1; let reload = 1; let light = 1; let steady = 1;
  let reach = 1; let cone = 1; let heat = 1; let steer = 1; let shake = 1; // (the flamethrower's)
  let wind = 1; // (the Accelerator's)
  for (const s of slotsOf(gun)) {
    const p = PARTS[s][k[s]]; const f = PARTS[s][factoryOf(gun, s)];
    if (p === f || s === 'finish') continue;
    ads *= num(p, 'ads') / num(f, 'ads'); speed *= num(p, 'speed') / num(f, 'speed'); climb *= num(p, 'climb') / num(f, 'climb');
    spread *= num(p, 'spread') / num(f, 'spread'); hip *= num(p, 'hip') / num(f, 'hip'); loud *= num(p, 'loud') / num(f, 'loud');
    flash *= num(p, 'flash') / num(f, 'flash'); reload *= num(p, 'reload') / num(f, 'reload'); light *= num(p, 'light') / num(f, 'light');
    steady *= num(p, 'steady') / num(f, 'steady');
    reach *= num(p, 'reach') / num(f, 'reach'); cone *= num(p, 'cone') / num(f, 'cone'); heat *= num(p, 'heat') / num(f, 'heat');
    steer *= num(p, 'steer') / num(f, 'steer'); shake *= num(p, 'shake') / num(f, 'shake'); wind *= num(p, 'wind') / num(f, 'wind');
    if (s === 'laser') laser *= num(p, 'laser') / num(f, 'laser');
    if (s === 'mag' && o.mag != null) {
      const add = (x) => (x && x.rounds ? (ROUNDS[gun] || {})[x.rounds] || 0 : 0);
      o.mag = Math.max(1, o.mag + add(p) - add(f));
    }
    if (s === 'optic') { o.zoom = p.zoom; o.sight = p.sight; }
  }
  const lz = PARTS.laser[k.laser || 'red'] || PARTS.laser.red;
  o.adsSpeed = r4(o.adsSpeed * ads); o.speed = r4((o.speed || 1) * speed);
  o.climb = o.climb.map((c) => c * climb);
  o.spread = o.spread.map((x, i) => x * spread * (i === 0 ? hip : i === 1 ? laser : 1));
  if (lz.beam === 'none') o.spread[1] = o.spread[0]; // (no laser: nothing to steady your aim)
  if (o.loud) o.loud = r4(o.loud * loud);
  if (o.reloadMs) o.reloadMs = Math.round(o.reloadMs * reload);
  o.flash = r4(o.flash * flash); o.light = r4(o.light * light); o.steady = r4(o.steady * steady);
  if (FITS[gun].laser) { o.beam = lz.beam || null; if (lz.tint) o.laserTint = lz.tint; else if (k.laser) delete o.laserTint; } // (no laser slot: what the gun has)
  if (o.mode === 'flame') { o.reach = r4(o.reach * reach); o.cone = o.cone.map((c) => r4(c * cone)); o.dmg = r4(o.dmg * heat); o.steer = r4(o.steer * steer); o.shake = r4((o.shake || 1) * shake); }
  if (o.mode === 'accel') {
    const lv = accelLevel(k);
    o.accel = { ...o.accel, windMs: Math.round(o.accel.windMs * wind), ...ACCEL_LEVELS[lv] };
    o.accelLv = lv;
  }
  return o;
}

/**
 * The Accelerator's core levels (Tower Defense Simulator's Accelerator, tds.wiki, Solar Requiem Night II, 16 Oct 2026),
 * bought in order in the Gunsmith's Energy core slot: what each level sets on GUNS.accel.accel (a level keeps everything
 * the ones below it gave). The beam's total stays exact whatever the tick (guns.js accelPerTick).
 */
export const ACCEL_LEVELS = [
  {},
  { total: 1.38, drain: 0.0418 },
  { total: 2.3, reach: 33, windMs: 3200, drain: 0.035 },
  { total: 3.7, reach: 33, windMs: 3200, coolMs: 2400, drain: 0.0288 },
  { total: 6.7, reach: 36, windMs: 2000, coolMs: 2400, tickMs: 70, drain: 0.0226 },
  { total: 11.3, reach: 38, windMs: 1500, coolMs: 2400, tickMs: 50, assist: 0.13, hold: 0.3, drain: 0.016 },
];
// (drain: the battery, 2026-12-25: Level 0 0.048 of a charge a second (guns.js), × 0.87 / 0.73 / 0.6 / 0.47 / 0.33 up the levels)
/** The core level (0…5) in a kit. */
export const accelLevel = (kit) => { const p = kit && PARTS.mag[kit.mag]; return p && typeof p.lv === 'number' ? p.lv : 0; };
/** The core parts that owning this one also makes yours (the levels under it). */
export function accelBelow(part) {
  const l = FITS.accel.mag; const i = l.indexOf(part);
  return i > 1 ? l.slice(1, i) : [];
}

/** A gun's kit as a few characters (each slot: which of its parts, 0 = factory), for the hiders' snap ('' if factory). */
export function kitCode(gun, kit) {
  if (!FITS[gun] || !kit) return '';
  const c = SLOTS.map((s) => { const l = FITS[gun][s] || []; return Math.max(0, l.indexOf(kit[s])).toString(36); }).join('');
  return /^0+$/.test(c) ? '' : c;
}
/** kitCode back to a kit. */
export function kitFromCode(gun, code) {
  const out = defaultKit(gun);
  if (!code || !FITS[gun]) return out;
  SLOTS.forEach((s, i) => { const l = FITS[gun][s]; const n = parseInt(code[i] || '0', 36); if (l && l[n]) out[s] = l[n]; });
  return out;
}

export const MOVED = {
  'pistol-dot': [['pistol', 'optic', 'reflex']],
  'revolver-dot': [['revolver', 'optic', 'reflex']],
  'shotgun-holo': [['shotgun', 'optic', 'holo']],
  'rifle-scope': [['rifle', 'optic', 'prism2']],
  'carbine-mag': [['carbine', 'mag', 'ext']],
  'carbine-mag2': [['carbine', 'mag', 'drum']],
  'pistol-mag': [['pistol', 'mag', 'ext']],
  'rifle-mag': [['rifle', 'mag', 'ext']],
  'shotgun-tube': [['shotgun', 'mag', 'ext']],
  'minigun-belt': [['minigun', 'mag', 'ext']],
  'laser-steady': [['*', 'laser', 'green']],
  'laser-green': [['*', 'laser', 'green']],
  'laser-steady2': [['*', 'laser', 'combo']],
};
/** MOVED, every gun spelled out: node → [[gun, slot, part]]. */
export function movedParts(node) {
  const out = [];
  for (const [gun, slot, part] of MOVED[node] || []) {
    for (const g of gun === '*' ? GUN_ORDER : [gun]) if (fits(g, slot, part) && priceOf(g, slot, part) > 0) out.push([g, slot, part]);
  }
  return out;
}

// ---------------------------------------------------------------- showing it
/** The flamethrower's rows (a stream, not shots: no fire rate, spread, aiming or zoom). */
export const FLAME_ROWS = [
  ['heat', 'Heat (up close)', (g) => g.dmg * 1000 / g.flame.tickMs, 'up', (v) => `${Math.round(v)}/s`],
  ['reach', 'Reach', (g) => g.reach, 'up', (v) => `${v.toFixed(1)} m`],
  ['cone', 'Width at the end', (g) => (g.cone[0] + g.cone[1] * g.reach) * 2, 'up', (v) => `${v.toFixed(2)} m`],
  ['steer', 'Swing', (g) => g.steer, 'up', (v) => `${Math.round(v * 57.3)}°/s`],
  ['fuel', 'Fuel a tank', (g) => g.mag * g.flame.tickMs / 1000, 'up', (v) => `${v.toFixed(1)} s`],
  ['reload', 'Tank swap', (g) => (g.reloadMs || 0) / 1000, 'down', (v) => `${v.toFixed(2)} s`],
  ['shake', 'Shake', (g) => (g.shake || 1) * 100, 'down', (v) => `${Math.round(v)}%`],
  ['speed', 'Move speed', (g) => (g.speed || 1) * 100, 'up', (v) => `${Math.round(v)}%`],
  ['loud', 'Loudness', (g) => g.loud || 0, 'down', (v) => `${Math.round(v)} m`],
];
/** The Accelerator's rows (a timed beam: no fire rate, spread, aiming or zoom). */
export const ACCEL_ROWS = [
  ['wind', 'Wind-up', (g) => g.accel.windMs / 1000, 'down', (v) => `${v.toFixed(1)} s`],
  ['burst', 'Beam lasts', (g) => g.accel.burstMs / 1000, 'up', (v) => `${v.toFixed(1)} s`],
  ['total', 'A whole beam', (g) => g.accel.total * 100, 'up', (v) => `${Math.round(v)}% of his health`],
  ['tick', 'Ticks', (g) => 1000 / g.accel.tickMs, 'up', (v) => `${Math.round(v)}/s`],
  ['cool', 'Cools for', (g) => g.accel.coolMs / 1000, 'down', (v) => `${v.toFixed(1)} s`],
  ['batt', 'Battery', (g) => 1 / Math.max(1e-6, g.accel.drain || 0), 'up', (v) => `${Math.round(v)} s of use`],
  ['reach', 'Reach', (g) => g.accel.reach, 'up', (v) => `${Math.round(v)} m`],
  ['speed', 'Move speed', (g) => (g.speed || 1) * 100, 'up', (v) => `${Math.round(v)}%`],
  ['loud', 'Loudness', (g) => g.loud || 0, 'down', (v) => `${Math.round(v)} m`],
];
/** The numbers the Gunsmith shows (before → after bars): [key, name, value(g), better: 'up' | 'down', text]. */
export const STAT_ROWS = [
  ['dmg', 'Damage', (g) => g.dmg * (g.pellets || 1), 'up', (v) => String(Math.round(v))],
  ['rate', 'Fire rate', (g) => 60000 / g.fireMs, 'up', (v) => `${Math.round(v)}/min`],
  ['recoil', 'Recoil', (g) => g.climb[0] * 1000, 'down', (v) => (v).toFixed(1)],
  ['spread', 'Spread', (g) => g.spread[0] * 1000, 'down', (v) => (v).toFixed(1)],
  ['ads', 'Aim speed', (g) => g.adsSpeed, 'up', (v) => (v).toFixed(2)],
  ['zoom', 'Zoom', (g) => 1 / Math.max(0.05, 1 - (g.zoom || 0)), 'up', (v) => `×${v.toFixed(1)}`],
  ['mag', 'Magazine', (g) => (g.mag == null ? 0 : g.mag), 'up', (v) => String(Math.round(v))],
  ['reload', 'Reload', (g) => (g.reloadMs || 0) / 1000, 'down', (v) => `${v.toFixed(2)} s`],
  ['speed', 'Move speed', (g) => (g.speed || 1) * 100, 'up', (v) => `${Math.round(v)}%`],
  ['loud', 'Loudness', (g) => g.loud || 0, 'down', (v) => `${Math.round(v)} m`],
];
