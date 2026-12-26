export const GEAR = {
  none: {
    id: 'none', name: 'No ability', icon: '▫️', price: 0,
    blurb: 'Nothing extra: just you, your gun and your wits.',
    perk: 'Nothing.', cost: 'Nothing.',
  },
  excess: {
    id: 'excess', name: 'Bullet Excess', icon: '🎒', price: 250,
    blurb: 'A bigger pouch, and you know how to pack it. Every ammo box you pick up gives you half as much again. But you set off light: fewer spare rounds to start with.',
    perk: 'Ammo boxes give you 50% more.', cost: 'You start with fewer spare rounds (60%): you live off what you find.',
    mul: 1.5, // × the rounds in a box (rounded up)
    start: 0.6, // × the spare rounds you start with (its cost; nothing at all made bot hiders 8 points better off: the sims)
  },
  barricade: {
    id: 'barricade', name: 'Barricade Kit', icon: '🧱', price: 350,
    blurb: 'Steel braces and cable ties: the blocks you put down are built properly, and he takes three times as long to tear through one of yours. But the kit takes up room in your pack.',
    perk: 'Your blocks hold him three times as long (3 s, not 1 s).', cost: 'You start with one block fewer.',
    mul: 3, // (×4 was 6 points kind to bot hiders: the sims) × how long he takes to tear through one of your blocks (his own time: a second, half a second in Endless Boxes)
    fewer: 1, // blocks fewer to start with
  },
  reload: {
    id: 'reload', name: 'Quick Reload', icon: '⏩', price: 450, key: 'gear',
    blurb: 'Practised hands. Your ability key slams a full magazine in at once (from your spare rounds, as a reload does).',
    perk: 'Reloads you instantly (from your spare rounds).', cost: 'A 40 s cooldown.',
    cd: 40_000, // (25 s made bot hiders 6 points better off: the sims)
  },
  silencer: {
    id: 'silencer', name: 'Silencer', icon: '🔇', price: 650,
    blurb: 'A suppressor on whatever you carry. He doesn\'t hear your shots, doesn\'t see where they came from, and nothing points him your way. He still feels them land. The others hear it, quietly. (Not the flamethrower: nothing quiets that roar.)',
    perk: 'Verity never hears your shots or learns where they came from (not a flamethrower\'s roar).', cost: 'Subsonic rounds: they don\'t go through him (no shooting through a limb into his head).',
    pierce: false, // (the cost: a bullet stops at the first bit of him it meets)
    near: 14, // m: hider bots hear it this far off
  },
  tracker: {
    id: 'tracker', name: 'Motion Tracker', icon: '📡', price: 750, key: 'gear',
    blurb: 'A handheld scanner. Every 15 s it sweeps: anything of his up and about within 20 m shows up for a few seconds, through walls (it can\'t tell him from the Lord\'s copies, or from Falsity in disguise). It beeps when it sweeps, and he can hear that. Switch it off to keep quiet.',
    perk: 'Every 15 s, any of him within 20 m shows (through walls) for 3 s.', cost: 'Each sweep beeps out loud: any of him within 14 m hears where you are. Off (your ability key) is quiet, and blind.',
    every: 15_000, // ms between sweeps
    range: 20, // m: what it picks up
    show: 3000, // ms the blips stay on your screen and map
    hear: 14, // m: any of him this close hears the beep (an alert where you are)
  },
  nvg: {
    id: 'nvg', name: 'Night Vision Goggles', icon: '🥽', price: 850, key: 'nvg',
    blurb: 'Green, grainy, and bright as day: you see in the dark. Lights and his glow bloom in them. They run off your flashlight\'s batteries, twice as fast.',
    perk: 'See in the dark (on and off).', cost: 'Eats your flashlight\'s battery twice as fast as the flashlight; off when it\'s flat.',
    drain: 2, // × the flashlight's drain (the battery lives in the browser: hider.js)
    exposure: 4.6, // (how much brighter the camera makes it: no extra lights)
  },
  medkit: {
    id: 'medkit', name: 'Med Kit', icon: '🩹', price: 1000, key: 'gear',
    blurb: 'Smelling salts, a splint and a lot of tape. You bring people back twice as fast, and once a floor, knocked flat by his swat, your ability key gets you straight back on your feet.',
    perk: 'Bring people back in half the time; once a floor, up at once from his swat.', cost: 'Up at once means his swat\'s safety ends too: he can take you straight away. Once a floor.',
    per: 'floor', n: 1,
    revive: 0.5, // × how long bringing someone back takes
  },
  parcels: {
    id: 'parcels', name: 'Verity 2', icon: '📫', price: 1200, key: 'gear',
    blurb: 'His parcels work for you too. Climb into any empty one and climb out whenever you like: in there, he can\'t see you. But he can open them, and if it\'s yours you tumble out at his feet.',
    perk: 'Hide in his parcels (in and out with your ability key).', cost: 'Only when he\'s sent for them; if he opens yours you tumble out at his feet and have to run for it.',
    reach: 2.2, // m: how close to a parcel to climb in
    dazed: 600, // ms: tumbling out when he tears it open
    safe: 3000, // ms (from when it's torn open): nobody can take you till then, a moment to scramble away (dazed 1.3 s
    // and no safety, being found was being eaten: 12 points worse for bot hiders than no ability at all: the sims)
  },
  decoy: {
    id: 'decoy', name: 'Noisemaker', icon: '📢', price: 1400, key: 'gear',
    blurb: 'A wind-up toy with a speaker in it. Throw it, and a moment after it lands it plays someone running and shooting for 8 s. To him it sounds like the real thing.',
    perk: 'Two a floor: thrown; running and gunshots where it lands, for 8 s.', cost: 'Two a floor; it\'s only noise (if he gets to it, he crushes it), and a bad throw brings him your way.',
    per: 'floor', n: 2,
    speed: 12, cd: 1500, // m/s thrown; ms between throws
    fuse: 1000, // ms after it lands before it starts
    ms: 8000, // ms it plays
    every: 1600, // ms between bursts (a shot or two, and footsteps)
    crush: 2.5, // m: any of him this close crushes it
  },
  flashbang: {
    id: 'flashbang', name: 'Flashbangs', icon: '🌟', price: 1600, key: 'gear',
    blurb: 'Thrown like TNT. A blinding flash: anyone looking its way goes white (him for 8.5 s, any of you for 5 s), then it fades back.',
    perk: '3 flashbangs a round: blinds whoever\'s looking.', cost: 'Three a round; look away, or it gets you too (and he hears the bang).',
    n: 3, per: 'run', // three for the whole run (what's left goes up the floors with you)
    fuse: 1500, cd: 1200, speed: 11, // ms after it's thrown (at least 300 after it lands); ms between throws; m/s
    radius: 20, // m: it has to be in view, and this close
    face: 0.3, // cos of how far off your view it can be and still get you (about 73°)
    near: 2.5, // m: this close, it gets you whichever way you're looking (half as long)
    hider: 5000, verity: 8500, // ms of white
    fade: 2500, // ms: then it fades back (in the browser)
  },
  toolkit: {
    id: 'toolkit', name: 'Toolkit', icon: '🔧', price: 1800,
    blurb: 'Proper tools. Breakers (and fixing the ones he smashed), the vault\'s switches and its door, the jammed elevator and its parts: you get through all of it faster. But a toolbox is never quiet.',
    perk: 'Breakers, switches, the vault door, prying and fitting all go 60% faster.', cost: 'Loud: while you work, any of him within 18 m hears the clatter (on his map, every 2 s).',
    mul: 1.6, // × how fast those jobs go (the lever job's pull too; the wires are as quick as your hands)
    hear: 18, every: 2000, // m: any of him this close hears it; ms between clatters
  },
  hacker: {
    id: 'hacker', name: 'Hacker Laptop', icon: '💻', price: 2000, key: 'gear', hold: true,
    blurb: 'Open it up (hold your ability key), break in, and take over the level: every light on for a while, or a breaker all the way on from wherever you are. You\'re stuck at the screen while you do it, and the level only takes one hack a floor, whoever does it.',
    perk: 'Once a floor: lights on for everyone (40 s), or a breaker all the way on.', cost: 'One hack a floor between all of you; stuck at it about 11 s, and he can trace roughly where it is while it\'s open (every 5 s).',
    per: 'floor', n: 1,
    team: true, // one hack a floor for the whole team (each with their own laptop made the elevator's breakers a formality: the sims)
    ms: 10_000, // the least time a hack can honestly take (the browser's job can't be done any sooner)
    lights: 40_000, // ms every light's on
    find: 30_000, // ms the parts (floor 2) or the vault switches (floor 3) show
    move: 0.6, // m: walk off further and it shuts
    trace: 8, // m: while it's open, he's told it's somewhere about here (an alert this wide round it)
    ping: 5000, // ms: and again this often while it stays open (0: only when it opens)
    part: 1, // how far on a hacked breaker goes (1: all the way, an override he could smash at once; less, and the
    // rest is by hand). All the way, at the owner's ask 2026-11-30 (it was 0.5: all the way was 23 points kind to bot
    // hiders in the sims)
  },
  stim: {
    id: 'stim', name: 'Adrenaline Shot', icon: '💉', price: 2300, key: 'gear',
    blurb: 'One jab and you\'re flying: 6 s of running a third faster that never tires you. Then it wears off all at once, and for 8 s you can barely walk.',
    perk: 'Once a floor: 6 s of running ×1.3, no stamina used (even winded).', cost: 'Then 8 s of crash: slow (×0.6) and no running. Once a floor.',
    per: 'floor', n: 1,
    ms: 6000, speed: 1.3, // ms of rush; × your running speed
    crash: 8000, slow: 0.6, // ms of crash after it; × how fast you go (and no running)
  },
  shield: {
    id: 'shield', name: 'Riot Shield', icon: '🛡️', price: 2600, key: 'gear',
    blurb: 'A clear riot shield. Raise it and the first time he grabs you, it breaks instead: he\'s knocked back and stunned for a moment, and you get away (just). One a round.',
    perk: 'Up, it takes his first grab: he\'s knocked back and stunned 1 s.', cost: 'While it\'s up you\'re slower and can\'t shoot or run; the break winds you for a moment; one a round.',
    per: 'run', n: 1, // (a new one every floor was an extra life a floor: the sims)
    speed: 0.7, // × how fast you walk with it up (and no running)
    raise: 350, // ms to raise or lower
    stun: 1000, push: 1.5, // ms he's stunned; m he's thrown back (1.5 s and 2.4 m were 10 points kind to bot hiders)
    safe: 500, // ms nobody can take you after it breaks
    jolt: 900, // ms the break knocks the wind out of you (dazed: you can't move): you get away, but only just
    dazed: 1200, // ms you're dazed when Obesity lands on it
  },
  invis: {
    id: 'invis', name: 'Invisibility', icon: '🫧', price: 3200, key: 'gear',
    blurb: 'Seven seconds where he can\'t see you at all (a faint shimmer, right up close). He can still hear your footsteps, bump into you and grab you. Shooting or throwing anything ends it.',
    perk: 'Invisible to him for 7 s, once a floor.', cost: 'Once a floor; your footsteps, a bump, or a shot give you away.',
    per: 'floor', n: 1,
    ms: 7000, // (10 s was 7 points kind to bot hiders: the sims)
    shimmer: 3.5, // m: this close, he sees a shimmer
    hear: 1, // × how far off he hears you run while it's on (you're invisible, not silent)
    bump: 3, // m: the bot Verity knows you're there this close (1.8 was a few points kinder to bot hiders: the sims)
  },
  // (the advent calendar's last door, 2026: not for sale, never a bot's. 15 a round, every round (2026-12-26: it was 15
  // in all); the Snow Cannon (the Winter branch, $10,000) makes it a gun of it: cannon's numbers, held down to fire)
  snowball: {
    id: 'snowball', name: 'Snowballs', icon: '❄️', price: null, key: 'gear', advent: 12, season: 'winter',
    blurb: 'Door 12 of the advent calendar: fifteen hard-packed snowballs every round. Throw one at him (your ability key): a hit, head or body, plasters his face white for 4 s and he can barely see past the end of his nose. No damage; it\'s snow.',
    perk: 'A hit blinds him with snow for 4 s: a white splat over his view, white fog, no names or outlines.', cost: '15 a round; he still hears you, and a miss is wasted.',
    n: 15, per: 'run', total: 15,
    speed: 17, cd: 700, // m/s thrown; ms between throws
    ms: 4000, // ms he's snowed (a second hit starts it again: it never stacks)
    sight: 3.5, // m: as far as he (a bot) can make anyone out while snowed
    cannon: { n: 30, total: 30, cd: 280, speed: 26, // the 🌨️ Snow Cannon: 30 a round, held down: one every 0.28 s, faster and flatter
      slow: { r: 2, cos: 0.707, k: 0.45, ms: 2000 } }, // its burst: anyone within r m of the muzzle, inside a 45° cone, with nothing between, moves at k for ms (a new shot starts it again; never deeper)
    // (2026-12-26: the ability key takes them out into your hand (held like a gun: a click throws or fires); the main weapon key puts them away)
    r: 0.11, // m: the snowball (added to the part of him it hits)
  },
};

/** The order the armory shows them in (cheapest first; what unlocks what is the tree's: engine/tree.js). */
export const GEAR_ORDER = ['none', 'excess', 'barricade', 'reload', 'silencer', 'tracker', 'nvg', 'medkit', 'parcels', 'decoy', 'flashbang', 'toolkit', 'hacker', 'stim', 'shield', 'invis'];
/** What a bot can be given (all of them; the armory's list, so never the advent's snowballs). */
export const BOT_GEAR = GEAR_ORDER.filter((id) => id !== 'none');
/** Abilities you're given, not bought (the advent calendar's), never a bot's. */
export const EARNED_GEAR = ['snowball'];
export const DEFAULT_GEAR = 'none';

export const gearOf = (id) => GEAR[id] || GEAR[DEFAULT_GEAR];

/** Charges you start a floor (or the run) with: null if it doesn't have any. */
export const chargesOf = (id) => (GEAR[id] && GEAR[id].n) || null;
