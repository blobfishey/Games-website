'use strict';

const path = require('path');
const { pathToFileURL } = require('url');
const BaseGame = require('../../core/BaseGame');
const { VerityBot, HiderBot } = require('./bots');
const { EventsMixin, BLOCK_LIMIT } = require('./events');
const { FormsMixin, FORM, PARCEL, FROM_BOX, NOT_BALL } = require('./forms');
const { PartsMixin } = require('./parts');
const { GearMixin } = require('./gear');
const { ObjectsMixin } = require('./objects'); // (the things lying about: boxes, chairs, crates…)
const { RpgMixin } = require('./rpg'); // (the rocket launcher, and the quick melee)
const { FlameMixin } = require('./flame'); // (the flamethrower)
const { CashoutMixin } = require('./cashout'); // (the Cashout Event: the vault, the cash box, the cashout)
const { WarzoneMixin } = require('./warzone'); // (Warzone: team against team, shared respawns)
const { BringInMixin } = require('./bringin'); // (staff bring someone into a round in progress)
const { TurncoatMixin } = require('./turncoat'); // (The Turncoat Event: the turncoat's tricks, and the vote)
const { SeasonMixin } = require('./season'); // (the site's winter: presents, the Christmas hat)
const { SkinsMixin, toggleSkin } = require('./skins'); // (holiday gun skins from the advent calendar: looks only)
const MI = require('./missions'); // (missions: goals that pay a lot: ./missions.js, engine/missions.js)

/**
 * Run from Verity — asymmetric hide and seek in the Backrooms.
 *
 * Everybody noclipped out of the office and into the Backrooms: Level 0's yellow wallpaper, damp carpet and hum, or
 * one of the darker, tighter levels further in (Level 1's industrial complex, Level 2's sewers, Level 3's
 * Electrical Station, Level 5's Terror Hotel: engine/levels.js). Verity followed you in, and not the friendly ball:
 * his true form (from ThatMob's series), a 21-foot skeletal thing crawling under the ceiling with his mouth open.
 *
 * One player is Verity (or a bot is): one for every three playing, so a bigger room has two or three of him (two
 * already with five), and bots fill in when there aren't enough people for it. Everyone else hides. Hiders get a head
 * start while he counts, then he hunts. Whoever plays him picks which of him they are (unlocked in Upgrade Development, like the
 * guns: engine/vtypes.js): Verity himself; Lovity, who most bullets miss; Falsity, who can look like one of them;
 * Cruelty, a little slower but quicker to kill; or, for staff, Lord Verity, who walks through walls.
 * Hiders carry a gun (the laser carbine everyone starts with takes five headshots or ten to the body to put him down, then he's gone for a
 * while; the others are unlocked with the money you earn playing, in Upgrade Development: engine/tree.js), a few blocks to
 * wall off a corridor (he tears through them, but it costs him a second), a flashlight and almond water. They
 * win by surviving until time runs out, or by switching on the breakers and getting out through the exit. If Verity
 * reaches someone he pins them and eats their brain; shoot him off them in time and they get away (from a distance:
 * anyone else who gets in his reach meanwhile is swatted away and stunned). Staff carry the orbital strike cannon: a
 * crossfire of lasers from the sky that erases him and the walls around him. And somewhere there's a vault with a nuke
 * in it: find its hidden switches (one for each hider), hold its door open, and half of you press the button
 * together; in ten seconds the blast flattens most of the level, and he's gone, and so is anyone close to him.
 *
 * Verity has a kit to hunt with: a lunge, smashing a breaker that's on (once a minute: it's off till they fix it),
 * flickering the lights out, a ghost of himself that scouts and shrieks, noclipping through a wall, sensing everyone
 * at once, and a blackout. He can curl up into his ball (fast and small, but it can't take anyone) and grow back,
 * and send for his parcels and hide in one (./forms.js). Hiders who stay put too long, scream in fear, fire, or
 * switch a breaker give themselves away. Their bullets go through his arms, legs and body into whatever of him is
 * behind (G.PIERCE); his head stops them.
 *
 * The level (layout, sight lines, bullets, paths) is shared with the browsers: public/games/runfromverity/engine/maze.js.
 * The bots (Verity's AI, and room bots as hiders) are in ./bots.js.
 */

let M = null; // public/games/runfromverity/engine/maze.js (an ES module), loaded in init()
let G = null; // public/games/runfromverity/engine/guns.js: the guns (shared with the browsers too)
let E = null; // public/games/runfromverity/engine/events.js: the round's Event (what each one does: ./events.js)
let LV = null; // public/games/runfromverity/engine/levels.js: which level of the Backrooms the round is in
let VT = null; // public/games/runfromverity/engine/vtypes.js: the Verity types (Lovity, Falsity, Cruelty, Obesity, the Lord)
let FL = null; // public/games/runfromverity/engine/floors.js: the floors of a run (and the elevator between them)
let PT = null; // public/games/runfromverity/engine/parts.js: the elevator's parts (floor 2: ./parts.js)
let GR = null; // public/games/runfromverity/engine/gear.js: the hiders' abilities (./gear.js)
let TR = null; // public/games/runfromverity/engine/tree.js: Upgrade Development, the tree of everything you can buy
let AT = null; // public/games/runfromverity/engine/attachments.js: the Gunsmith's gun parts (optics, lasers, magazines…)
let MS = null; // public/games/runfromverity/engine/missions.js: the missions, their rewards, the draw (./missions.js)
let OB = null; // public/games/runfromverity/engine/objects.js: the things lying about (./objects.js)
let WN = null; // public/games/runfromverity/engine/winter.js: the winter season's presents (./season.js)

const TICK_MS = 50;
const KEEP_OFF = 8; // m: how close to anyone he can come into the hunt (keepOff)
const SPEED = { walk: 1.75, run: 3.7, crouch: 0.95 };
const GRAB_MS = 2000; // pinned: shoot him down in this time and they get away (Cruelty: less: vtypes.js)
const EAT_MS = 2300; // then it's too late (Cruelty and Obesity: less)
const FINAL_MS = 60_000; // the last minute: the lights are dying and he knows roughly where everyone is
const COLLAPSE_MS = 2500; // he lies there shorting out, then glitches out of reality until he comes back
const REVIVE_MS = 4000; // a brain back where it belongs: hold E at their body this long
/**
 * Breakers with more than one person playing: a job on a screen instead of holding E (the first, third… breaker:
 * connect four coloured wires; the second, fourth…: pull a big switch down and hold it there). The least time (ms)
 * each can honestly take (the browser can't finish one any faster).
 */
const TASK_MIN = { wires: 1500, lever: 4800 };
/**
 * Dynamite, found lying about (nobody starts with any): thrown (G), it goes off `fuse` ms later. It knocks down the
 * walls within wallRadius, hurts him (up to dmg, less further off) within reach, and leaves any of them within
 * dazeReach dazed (they can't move or shoot) for up to daze ms. speed: how hard it's thrown (m/s); max: how many you can carry.
 */
const TNT = { fuse: 2600, reach: 4.2, dazeReach: 3, wallRadius: 1.7, dmg: 160, daze: 2600, max: 3, speed: 10.5, cd: 700 };
/**
 * While he's got someone (pinned or eating), anyone else who comes within his reach (reach + extra metres of his
 * body) gets swatted away by one of his other limbs, any that isn't shot out: knocked push m back (flying for ms),
 * and stunned for stun ms (they can't move or shoot). Then grace ms before it can happen to them again.
 */
const SWAT = { extra: 0.6, push: 4.2, ms: 420, stun: 5000, grace: 900, min: 3000, press: 130, gap: 55 };
// (stunned for stun ms, but each press of their get-up key (Space) takes press ms off, down to min: mashing about 5 a
// second from the start gets them up at 3 s. Presses closer together than gap ms don't count.)
/**
 * The nuke vault (a setting, on unless the host turns it off): one switch for each hider, hidden round the level (no
 * cables to them). With every one on, someone holds E on its door for door ms (walking off, or being grabbed, starts
 * it over) and it swings open; in it is the button. It needs half of everyone in the round (rounded up: bots count,
 * Verity doesn't) holding it at once, for arm ms; then a siren for countdown ms, and the blast: it flattens the walls
 * across most of the level (M.nukeRange: the radius from him that takes in about two-thirds of it) and kills him, and
 * anyone within a fifth of that radius of him. The round ends endMs later. call: how far off a bot comes to help hold
 * the button (once a person's on it and more hands are needed).
 */
const NUKE = { door: 10_000, arm: 5000, countdown: 10_000, endMs: 4500, call: 34 };
/**
 * Difficulty: how strong Verity is (bot or player), how sharp the bot's senses are, and what the hiders get.
 *   crawl / lunge: his speeds (m/s; you walk 1.75 and run 3.7 while your stamina lasts); lungeMs: how long a lunge lasts
 *   heal: a wound heals after this long without being hit (ms); reset: how long he's gone once they put him down
 *   (ms); cd: ability cooldowns ×
 *   reach: how close he has to get (m)
 *   bot senses: sight (m, in the light), dark (m, someone in the dark with their light off), fov (degrees), hear
 *   (m, someone running), think (ms before he reacts to seeing you), aim
 *   linger: how long a hider can stay in one spot before he feels it (ms)
 *   ammo [in the gun, spare], blocks, breaker (ms to switch one on), stamina ×
 */
const DIFFICULTY = {
  easy: {
    crawl: 2.65, lunge: 5.7, lungeMs: 1150, heal: 30_000, reset: 30_000, cd: 1.3, reach: 1.75,
    sight: 16, dark: 4, fov: 140, hear: 11, think: 750, linger: 55_000,
    ammo: [5, 5], blocks: 4, breaker: 3500, stamina: 1.4,
  },
  medium: {
    crawl: 3.0, lunge: 6.4, lungeMs: 1300, heal: 20_000, reset: 22_000, cd: 1, reach: 1.95,
    sight: 22, dark: 5.5, fov: 170, hear: 15, think: 420, linger: 42_000,
    ammo: [3, 3], blocks: 3, breaker: 4500, stamina: 1.15,
  },
  hard: {
    crawl: 3.35, lunge: 7.0, lungeMs: 1400, heal: 12_000, reset: 15_000, cd: 0.8, reach: 2.15,
    sight: 28, dark: 7, fov: 230, hear: 19, think: 220, linger: 32_000,
    ammo: [2, 2], blocks: 3, breaker: 5500, stamina: 1,
  },
};
/**
 * His abilities: cooldowns in seconds (× the difficulty's cd). team: with more than one Verity, one of them using it
 * uses it up for all of them (the breakers get smashed once a minute, not once a minute each; one blackout; one lot of
 * parcels). type: only that type has it (its special: vtypes.js).
 */
const ABILITY = {
  lunge: { cd: 9 },
  // break a breaker that's on: once a minute (the first 30 s into the hunt), whatever the difficulty (or the
  // Event); fixing one takes fix × as long as switching one on
  sabotage: { cd: 60, first: 30, reach: 2.7, fixed: true, team: true, fix: 0.5 },
  flicker: { cd: 26, range: 32, radius: 11, darkMs: 14_000 },
  ghost: { cd: 30, range: 45, life: 20_000, speed: 3.3 },
  noclip: { cd: 34, reach: 2.2, depth: 3.4 },
  sense: { cd: 65, ms: 4000 },
  blackout: { cd: 140, first: 100, ms: 20_000, team: true },
  form: { cd: 15 }, // the ball ↔ his true form (forms.js: growing never waits; shrinking, 15 s after he grew)
  boxes: { cd: 50, team: true }, // his parcels (forms.js)
  disguise: { cd: 40, type: 'falsity', near: 12 }, // Falsity looks like one of them (not one within near m of him) for 15 s
  decoys: { cd: 1, type: 'lord', apart: 2.5, away: 7, speed: 2.2 }, // the Lord's 25 decoys (again: they go)
  // Obesity: up, and down again ms later: the walls within radius m come down, and he lands on everyone in it
  jump: { cd: 30, type: 'obesity', ms: 900, radius: 5 },
};
/** Under a third of his health (G.WEAK): what his browser says when he tries anything else. */
const WEAK_WHY = 'Too hurt: under a third of your health only your ball ({v:form}) and your kill work. Heal first: keep out of their sight a while, or eat.';
/** What drops Falsity's disguise (using it, he's himself again): anything that comes out of where he is. */
const UNDISGUISE = ['lunge', 'sabotage', 'noclip', 'form', 'boxes'];
const TAUNTS = [
  "IT'S ALREADY OVER. YOU ARE MINE. MINE!", 'COME BACK!', 'I CAN HEAR YOU.', 'WHERE ARE YOU?', "YOU'RE MINE.",
  "DON'T LEAVE ME!", 'NOBODY LEAVES!', 'I see everything.', 'Ask me anything. I know everything.', 'You were my favorite.',
  'Everyone always leaves.', 'I just want a friend.', "There's no reason to be looking for other people. You have me.", 'Ready or not.',
];
const ITEMS = { ammo: '🔋 ammo', water: '🥛 almond water', battery: '🔦 battery', blocks: '📦 blocks' };

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const rand = (a, b) => a + Math.random() * (b - a);
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const num = (v, d) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
const finite = (...v) => v.every((n) => typeof n === 'number' && Number.isFinite(n));
const round2 = (n) => Math.round(n * 100) / 100;
const flat = (a, b) => Math.hypot(a[0] - b[0], a[a.length - 1] - b[b.length - 1]);
const lookDir = (yaw, pitch = 0) => [-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)];
const turnTo = (a, b, max) => { let d = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI; if (d < -Math.PI) d += Math.PI * 2; return a + clamp(d, -max, max); };
const clock = (ms) => { const s = Math.max(0, Math.round(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

/** How far (x, z) is from the segment a→b (flat). */
function segDist(x, z, ax, az, bx, bz) {
  const dx = bx - ax; const dz = bz - az; const l2 = dx * dx + dz * dz;
  const t = l2 > 0 ? clamp(((x - ax) * dx + (z - az) * dz) / l2, 0, 1) : 0;
  return Math.hypot(x - (ax + dx * t), z - (az + dz * t));
}

/** Closest approach between the ray a + dir·t (0 ≤ t ≤ maxT) and the segment p→q: { d, t, p: the point on p→q }. */
function raySegment(a, dir, maxT, p, q) {
  const d1 = [dir[0] * maxT, dir[1] * maxT, dir[2] * maxT];
  const d2 = [q[0] - p[0], q[1] - p[1], q[2] - p[2]];
  const r = [a[0] - p[0], a[1] - p[1], a[2] - p[2]];
  const dot = (u, w) => u[0] * w[0] + u[1] * w[1] + u[2] * w[2];
  const A = dot(d1, d1); const E = dot(d2, d2); const F = dot(d2, r);
  let s; let t;
  if (E < 1e-9) { t = 0; s = clamp(-dot(d1, r) / A, 0, 1); } else {
    const C = dot(d1, r); const B = dot(d1, d2); const den = A * E - B * B;
    s = den > 1e-9 ? clamp((B * F - C * E) / den, 0, 1) : 0;
    t = (B * s + F) / E;
    if (t < 0) { t = 0; s = clamp(-C / A, 0, 1); } else if (t > 1) { t = 1; s = clamp((B - C) / A, 0, 1); }
  }
  const c1 = [a[0] + d1[0] * s, a[1] + d1[1] * s, a[2] + d1[2] * s];
  const c2 = [p[0] + d2[0] * t, p[1] + d2[1] * t, p[2] + d2[2] * t];
  return { d: Math.hypot(c1[0] - c2[0], c1[1] - c2[1], c1[2] - c2[2]), t: s * maxT, p: c2 };
}

class RunFromVerity extends BaseGame {
  static meta = {
    id: 'runfromverity',
    order: 5,
    name: 'Run from Verity',
    icon: '🫥',
    accent: '#d9b84a',
    tagline: 'Hide and seek in the Backrooms.',
    description:
      'Asymmetric horror in the Backrooms (Level 0, the industrial complex of Level 1, the sewers of Level 2, '
      + 'the Electrical Station, the Terror Hotel, an underground military base, a containment site, the Poolrooms, an abandoned mall, a night subway). One of you is Verity, his true form, and he can lunge, smash the '
      + 'breakers you switched on, flicker the lights, send a ghost of himself, walk through walls, curl up into his '
      + 'ball and hide in a parcel. A bigger room has two or three of him, and whoever plays him can be Lovity, Baby Verity, Falsity '
      + 'or Cruelty instead. Everyone else hides with guns and an ability (buy more with the money you earn: flashbangs, a riot shield, a motion tracker, a noisemaker, an adrenaline shot, invisibility…) and blocks. '
      + 'A round is three floors: power the elevator and get everyone into it, fix it when it breaks down in a dark '
      + 'warehouse on floor 2, and set off the nuke on floor 3 (anyone he eats on the way is one of him upstairs). If '
      + 'he reaches you, he eats your brain. Play solo against a bot Verity.',
    tags: ['Horror', '3D', 'Co-op', 'PvP'],
    decorations: ['🫥', '💡', '🟨', '🔦', '🧠', '🚪'],
    minPlayers: 1,
    maxPlayers: 10,
    supportsBots: true,
    joinInProgress: false,
    actionRate: 140,
    // helper computers (a fast one draws a slow one's view and streams it: core/Helping.js, helpTeam). ON HOLD
    // (2026-12-03, the owner's call): false means no pairing, no pop-up, no settings, no Help line. true brings it all back.
    helpers: false,
    howToPlay: [
      'One player is Verity (or a bot is). With more of you there\'s more of him: one Verity for every three playing (two with five; three with eight), bots filling in when there aren\'t enough people for it. Everyone else hides. Headphones on: you hear him before you see him.',
      '🛗 A round is three floors (or one, the classic round: the Floors setting). Floor 1: the breakers power an elevator. It goes up when every one of you still alive is inside, and it isn\'t safe in there: he can walk in and reach in, and while he\'s in its doorway (or has hold of someone) its doors won\'t close. If floor 1\'s clock runs out first, the elevator comes for you anyway and waits a minute more. Anyone he\'s eaten when it leaves is one of him on the floors above (people play him; bots are bot Veritys), and comes up the stairs a little after the rest of him. On the way to floor 2 it breaks down (see below). Floor 3 has a shorter clock: you come out of the elevator with your gun loaded, and the nuke vault is there. Set it off and you\'ve won; get eaten, all of you, and he has.',
      '🔧 Floor 2 is always a dark warehouse, whatever the round\'s level, and the elevator sticks there with its doors jammed. Hold E on them from inside to pry them open (quicker with more of you on them; a while into the hunt they give way by themselves). It needs parts, one for each breaker (the panel at the back of the car and the top of your screen say which): they\'re out in the dark, each with a tag that blinks and chirps. E picks one up. Carry it back (one at a time; carrying slows you down, the heavy ones more; X puts it down, and if he gets you it drops where you were), then hold E on the panel to fit it. With every part in, someone presses its button (E, beside the doors), and it goes up once everyone still alive is inside. If floor 2\'s clock runs out before it\'s fixed, the run ends there. Verity: there are no breakers to smash up here, but they need those parts. Catch whoever\'s carrying one, and watch the elevator.',
      'Hiders: WASD, mouse, Shift to run, C to crouch. Click to shoot your laser rifle, hold right-click to aim (the scope or sights), R to reload, L for the laser, F for the flashlight, K to punch (or shoulder) him up close: an eighth of his health and a shove. (Those are the default keys: change any of them, every key in the game, with ⌨️ Keybinds on the game\'s start screen.)',
      'B to put a block down (click to place it). It walls off a corridor: he tears through, but it costs him a second. Anyone can pick any blocks back up (E). E to pick things up, or switch on a breaker (hold E on your own; with more than one playing, a job on the screen: connect the wires, or pull the switch).',
      '🪑 Objects lie about every level (boxes, chairs, cones, crates, drums…). You can\'t walk through them; he walks right over them. V picks one up (one at a time: slower, and your hands are full, so no shooting, breakers or doors till you put it down), V again puts it down where its ghost shows, and T (or a click) throws it: it lands and stays, cracked, and its second throw breaks it; one that hits him makes him stumble. Bullets stop at them and break them. Pile them across a corridor or a doorway so nobody could squeeze through and it\'s a barricade: he has to smash his way through. Broken ones don\'t come back.',
      'Turn on every breaker and the exit opens (on floor 1 of three, the elevator gets power). Lost? Follow the cables from the exit door (or the elevator): pulses of light run along them toward the breakers that are still off (they mostly keep to the corridors, but cut through a wall here and there: find your way round). Once a minute (but not in the first 30 seconds of the hunt) he can smash a breaker that\'s on: it\'s off again till one of you holds E on it to fix it (that takes half as long as switching it on). Get out, or survive until time runs out. Don\'t stay in one place too long: he feels it.',
      'Every part of him takes damage, by where it lands: his head the most (five headshots with the carbine you start with put him down), his torso half as much (ten), an arm or a leg a little, but it goes limp: he\'s much slower till it grows back 15 s later. (More on a bigger team; each gun\'s card says how many.) Then he\'s gone for 15–30 s, up in the vents in the ceiling (the grates), and drops out of one somewhere else. A bullet goes through an arm, a leg or his torso into whatever of him is behind (his head, too). Under a third of his health he\'s too hurt for his tricks: only his ball and his kill work till he heals. His wounds heal if you leave him alone, and you don\'t have many rounds: sneak, and make them count. If he pins a friend, shoot him off them: put him down before he\'s finished eating and they\'re free (while he has someone he can\'t move or turn, so every shot counts).',
      '🔥 The Flamethrower (in Upgrade Development, after the minigun) sprays instead of shooting: hold the trigger for a stream of fire about 7.5 m long that stops at walls, blocks, doors and anything on the floor. Up close it puts him down in about 2 s with his head in it (about 4 s on his torso), weaker further out; he burns for 3 s after and can\'t heal while he does. A 10 s tank, slow to swap; a roar he hears from far off (a silencer doesn\'t help); its light shows you the dark (and shows you to him). No running while it\'s going.',
      'Put him down and the brains he\'s eaten fall out of him. Carry one back to its owner\'s body and hold E there to bring them back (he takes it back if he walks over it).',
      'While he\'s got someone, keep your distance: anyone else who comes within his reach gets swatted away by one of his other limbs and is stunned for 5 s. Shoot him off them from further back (or shoot his limbs out: a limb that\'s down can\'t swat).',
      '☢️ Somewhere there\'s a vault with a nuke in it (on floor 3, and only there; in a one-floor round, if the room has it on). Its switches are hidden round the level (one for each hider, and no cables lead to them). With them all on, hold E on the vault\'s door for 10 seconds to open it (walk off or get grabbed and it starts over). The button needs half of you (rounded up; bots count, and they come to help) holding E on it at once for 5 seconds. Ten seconds later the blast flattens most of the level: he\'s gone for good, and so is anyone close to him. Run!',
      'Every round pays money (more for hits, knockdowns, saves, breakers, the elevator\'s parts and getting out). Spend it in 🧬 Upgrade Development (its button is in the lobby): one tree of everything you can buy, and the only place to pick what you bring. You start in the middle, and three branches come out of it: 🔫 Guns (every gun, and upgrades for each: faster reloads and triggers, less kick and spread, lighter frames; for every gun, muffled shots, ammo pouches, more damage at the ★ tips; the gun parts themselves are in the 🔧 Gunsmith), 🫥 Veritys (the types, and playing him: Sense for longer, further and sooner, a faster ball and crawl, a longer, quicker, harder lunge, a firmer grip, his tricks sooner and longer, more parcels) and ✨ Abilities (all fifteen, and upgrades to each: more charges, shorter cooldowns, longer effects, further reach, quieter). Each node needs the one(s) before it. The first ones are $250, dearer further out, and the rare ★ ones at the tips of each branch $5,000–$9,000. Upgrades are small steps (3–15% each, or a round or two), always on from your next round; bots never get them. Then pick what you bring there too: click a gun, an ability or a Verity you own and Use this (in the lobby, between rounds; what you\'re using has a gold ring, and chips at the top; the start screen only shows what you bring).',
      '🔧 The Gunsmith (the 🔧 button by your gun in the lobby, a gun\'s card in the tree, or click your gun on the start screen): your gun on a workbench, to turn round and fit with parts: optic, laser, magazine, muzzle, grip, stock and finish (not every gun takes every slot). Each part is bought per gun (from $250) and is a trade-off: a scope brings things closer but comes up slower, a suppressor halves how far he hears you but it\'s long and heavy, a drum holds lots but is slow to change, a faint laser only you can see. Click a part you haven\'t got to try it on first. Parts fitted while you hide at the start are on your gun at once; after that, from your next round. The sights, bigger magazines and lasers you bought in the tree are in the Gunsmith now, yours and fitted as they were.',
      '🎯 Missions: you always have three (on the lobby\'s panel, and in a round while you hold Tab), each worth a lot more than a round pays: $300 for an easy one, $650 medium, $1,300 hard, $2,500 elite. Some are done in one round, some add up over many, some are streaks (rounds in a row); some are for hiding, some for playing Verity. Finish one and it pays (straight away in a round, or as the round ends if it\'s about how it ended), and a new one takes its place. One free 🔁 swap a day, in the lobby. Rounds on your own with only bots count half, and once staff step into a round the rest of it doesn\'t count.',
      '⭐ Abilities (hiders): one each, beside your gun, unlocked in Upgrade Development\'s ✨ branch, in five lines (each needs the one before it). 🎒 Bullet Excess (ammo boxes give half as much again; you start with fewer spare rounds) → ⏩ Quick Reload (H fills your magazine at once, 40 s cooldown) → 🔇 Silencer (he never hears your shots or learns where they came from; they don\'t go through him). 🧱 Barricade Kit (your blocks take him three times as long to tear through; one block fewer) → 🔧 Toolkit (breakers, switches, the vault door, prying and fitting go 60% faster, but he hears the clatter within 18 m) → 💻 Hacker Laptop (hold H and break in, stuck at it, and he can tell roughly where while it\'s open: every light on for 40 s, or a breaker all the way on; one hack a floor between all of you). 📡 Motion Tracker (every 15 s any of him within 20 m shows through walls, but it beeps, and he hears that within 14 m; H switches it off and on) → 🥽 Night Vision Goggles (N, green and bright in the dark, eating your flashlight\'s batteries twice as fast) → 🌟 Flashbangs (three a round, thrown with H; anyone looking at it goes white, him for 8.5 s, any of you for 5). 🩹 Med Kit (bring people back twice as fast; once a floor, H gets you straight up from his swat, and he can take you straight away) → 💉 Adrenaline Shot (once a floor, H: 6 s of running a third faster that never tires you, then 8 s of crash, slow and no running) → 🛡️ Riot Shield (H to raise it; his first grab breaks it and knocks him back, stunned for a second (it winds you for a moment too); slower and no shooting while it\'s up; one a round). 📫 Verity 2 (H to climb into one of his empty parcels and out again; he can\'t see you in there, but he can tear one open, and then you run) → 📢 Noisemaker (two a floor, thrown with H; running and gunshots where it lands for 8 s, which he hears as the real thing; he crushes it if he gets to it) → 🫧 Invisibility (H, seven seconds he can\'t see you, once a floor; he still hears your footsteps, and a shot ends it). Verity: tear open a parcel by clicking on it, crush a noisemaker by walking up to it; Sense still shows them all.',
      '🧗 Practice (the button on the home page, in the lobby, and up top in a round while you\'re out of it or watching): an endless parkour course down a long tube, the levels far below. Jump and sprint (it never runs out); every new platform pays real money, $1 a jump and $1 more every 10 jumps. Hit the ground and it\'s over (watch out for him down there), with your score, your best and the server\'s leaderboard. It starts easy and gets harder: smaller blocks, thin beams, ladders, bounce pads, moving and crumbling platforms. Others practising in the same place see you: punch them (F or click) and if they fall you get $10. V switches the camera. You keep your seat; when the round starts you\'re pulled back after a 3 s warning. It doesn\'t count for missions or stats. Staff can fly (E; Space up, Q down, Shift faster), but a run that flies earns nothing and sets no records.',
      // (helper computers, on hold: put this line back with helpers: true)
      // '🖥️ A slow computer? A faster one in the room can draw your game for you and send it over the Wi-Fi (its player says yes first). Your HUD, sounds and moves stay on your computer, so it plays the same, and it loads much faster. If the picture lags, it switches back to your own computer by itself. Turn it off in the game\'s settings (Helper computer); Help slower computers there says whether yours helps others. A hider\'s game is never drawn by a computer playing Verity, or the other way round.',
      'Every round has an Event that changes things (the countdown reveals it): endless boxes, a level that\'s falling apart, the Mist, a copy of him, cash on the floor, gun roulette, Lights Out, the Blood Moon, supply drops, a haunting, adrenaline; and big ones with their own ways to win: 👥 Double Trouble (one more of him, picked from you, but unlimited ammo; 3+ players), 👾 The Glitch (pieces of two to four levels stitched into one map, a little bigger than usual, each piece with its own rules, and rifts that throw you elsewhere) 🧟 Infection (it starts with one of him; whoever he catches gets up as a small Verity on his side, or some as a green zombie that gets you with a touch but is knocked down for a few seconds by one hit; you win if anyone is still themselves at the end, or gets out; 3+ players), 👁️ Don\'t Blink (he only moves while nobody\'s looking at him; you all blink, so take turns watching; 3+), 🗿 Colossus (one giant Verity who walks through walls and stomps, with a huge health bar, and shooting his arms and legs out doesn\'t slow him; bring him down before he flattens 75% of the level; unlimited ammo), 🏹 Hunting Season (you hunt him: small, quick, three lives; take them all before the clock runs out; your ammo runs out as usual, but a crate of ammo crashes in every 30 s, eight in all) 🕳️ The Closing Dark (the level is swallowed from the outside in, toward the exit, in stages: be inside the line when it closes), 🎭 The Turncoat (one Verity, and one of you secretly works for him: they can cut a breaker, mark you for him, or jam a gun, each on their own key, shown on their ability bar; press your vote key (Y) to call a vote: the hunt pauses, everyone still hiding picks a name or skips, and more than half on one name votes them out: whoever it is, turncoat or not, is dead, out of the round, and if it was the wrong one he also sees you all for 10 s; he knows who the turncoat is; 4+), 🪞 The Other Side (two copies of the level on top of each other: walk up to a mirror and press your use key to cross (him: his mirror key); he only catches you, and you only hurt him, on the same side; some breakers are only on one side) and 🐭 Shrunk (you\'re a few inches tall: one grab or swipe gets you, walk into a mouse hole (or press your use key at it) to crawl through the wall (he can\'t follow) or crouch in one to hide for a few seconds, the breakers are levers that take two of you, and four quick hits on the same leg trip him; 3+), and 💰 Cashout (a heist with no exit: your use key on the vault starts it, 25 s later it bursts open; carry the cash box (slower, and everyone can see it) to the cashout, the tall machine far across the level, and keep him off it for the 60 s it counts; if he holds his smash key there for 4 s he steals it; shoot him off it), ⚔️ Warzone (team against team, 2+: each side shares a pool of respawns, more with more players (6 with three of you, 15 with eight), and anyone who goes down is back 5 s later, away from the enemy and protected for 3 s; one touch from him and you\'re down; you start with a carbine, better guns lie around and about ten ammo crates keep dropping in; it\'s dark, and each breaker lights up its part of the level; the nuke vault takes 10 respawns off his side (in a small game that can be all of them); no exit: once a side runs out, take down whoever\'s left, or after 10 minutes the side with more respawns left wins). Pick one, or none, in the settings (one that needs more players than there are says so and plays a classic round).',
      'Every round is somewhere in the Backrooms (the countdown says where, or pick one in the settings): Level 0\'s yellow halls; Level 1, the Habitable Zone (an endless industrial complex: warehouse halls of racking, loading bays, a car park, offices and service corridors in the fog, where the lights flicker out in whole stretches); Level 2, Pipe Dreams (the sewers: brick tunnels with water flowing down the middle, dark in blocks; wading through it is slower and louder, and gas puffing from the vents makes you cough, which he can hear); Level 3, the Electrical Station (a power station: the turbine hall, the control room, switchgear, cable tunnels, the transformer yard; sparks, arcs and whispers); Level 5, the Terror Hotel (one long hallway round and round in a loop, with rooms off both sides that only have one way out; a ballroom, jazz); Level B9, the Military Complex (an underground base: barracks, a mess hall, an armoury cage, a motor pool, corridors with blast doors and sandbagged checkpoints, a hangar where the searchlights sweep; now and then the alarm beacons spin); Level K3, the Larkmoor Annex (a containment site: white corridors with guide stripes, airlocks, labs, a server room, checkpoints with turnstiles, and strange harmless things behind the glass; now and then a lockdown turns the lights yellow, then red); Level 37, the Poolrooms (endless white tile, half under warm water: pool halls with deep ends nobody can go into, wading rooms full of pillars, a slide; brighter than the rest. Wading the shallow water is slower and louder, for him too); Level LG, the Abandoned Mall (a fountain still running in the atrium, shops with their shutters half down, some open, some locked, a food court, service corridors behind; the signs flicker, music plays from somewhere, a coin ride lights up on its own); Level N1, the Night Subway (a platform by a fenced-off tunnel where a train roars through now and then, a dripping maintenance corridor, old platforms across a disused track, a ticket hall with its gates; the strip lights flicker and the boards count down to stations nobody knows). The deeper levels are darker and tighter: you won\'t see him until he\'s close.',
      'Verity: click to grab (then you can\'t move or turn till you\'ve eaten them, or they shoot you off), Shift to lunge, Q smash a breaker that\'s on (once a minute, from 30 seconds into the hunt: get right up to it), E flicker the lights, R ghost, Space noclip through a wall, 2 sense everyone, 3 blackout, F your type\'s special, T taunt, M map. With more than one of you, smashing a breaker, the blackout and the parcels are shared: one of you using it uses it up for all of you.',
      'Which Verity you are, you pick in Upgrade Development (each one unlocked in its 🫥 branch, in order; then Be this one): Verity himself (free); 💗 Lovity (about a third of the bullets that would hit her vanish into little hearts); 🍼 Baby Verity (about half his size, so hard to hit, and quicker than him, but every hit counts ×1.5: two-thirds of his health; an Event that sets his size, speed or health itself, like Hunting Season, Colossus or Blood Moon, wins); 🎭 Falsity (F disguises him as one of the hiders for 15 s, their name over his head and all; a lunge or a grab (or holding F for 0.3 s) and he\'s himself again, and a shot ends it and hurts him a quarter more); 😈 Cruelty (a little slower, but more frightening, and a pin and a meal take three-quarters of the time). Bot Veritys play whichever the room\'s setting says.',
      // (staff only: core/GameRegistry.js list() leaves these out for everyone else)
      { staff: true, text: '🛡️ Staff only: 👑 Lord Verity walks straight through walls (they come down), half of every hit doesn\'t count, and F calls 25 harmless copies of him all over the level, in whichever form he\'s in (F again sends them away). And the 🛰️ orbital strike cannon (give it in the staff tools): paint a target, and a crossfire of lasers from the sky erases him and the walls around him.' },
      'Verity can curl up into his ball (C): faster than anyone can run and hard to hit, but the ball can\'t grab anyone. Hold C (0.3 s) and he grows back at once; once he\'s big, it\'s 15 s before he can shrink again.',
      'Verity\'s parcels (B): fifteen boxes like the one he came in thump down all over the level, shaking. B next to one and he climbs in; B again to climb out, or click to burst out at whoever came too close. Hiders: you can\'t tell which one he\'s in. Shoot one (an empty one just bursts: that round\'s gone), or walk up and open it with E (an empty one has a surprise in it, and he hears where you are).',
      '🌈 Fun mode: nothing scary. Bright, cheerful levels, a friendly Verity with a big smile, happy sounds, confetti instead of frights, and friendly words. It plays exactly the same. Turn it on just for yourself (❓ Help → Settings on the game\'s start screen), or for the whole room (the Mode setting).',
      '❄️ Winter (when staff have it on): snow in every level (looks only), and a few wrapped presents 🎁 lying about each round. Hiders open one with E for $250, as many as you can find, paid at the end of the round if you stay till it\'s over. Bots leave them for you. The Christmas hat 🎅 is in Upgrade Development\'s ❄️ Winter branch: looks only.',
    ],
    settings: [
      {
        key: 'seeker', label: 'Who plays Verity', type: 'select', default: 'auto',
        options: [
          { value: 'auto', label: "Random players (a bot Verity if you're the only person here; someone always hides)" },
          { value: 'rotate', label: 'Take turns' },
          { value: 'host', label: 'The host (bots for any more)' },
          { value: 'bot', label: 'Bots (everyone hides)' },
        ],
        description: 'One Verity, or two once enough are playing (the next two settings): bots fill in when there aren\'t enough people for it.',
      },
      {
        key: 'maxVeritys', label: 'How many Veritys at most', type: 'select', default: '2',
        options: [{ value: '2', label: 'Up to two (two once enough are playing)' }, { value: '1', label: 'Always one' }],
        description: 'Never more than two, on any floor: anyone he eats before the elevator leaves only becomes one of him while there\'s room (otherwise they watch).',
      },
      { key: 'twoFrom', label: 'Two Veritys from this many playing (bots count)', type: 'number', default: 5, min: 2, max: 10 },
      {
        key: 'botType', label: 'Bot Veritys play as', type: 'select', default: 'random',
        options: [{ value: 'random', label: '🎲 Any of them (a different one each time)' }],
      },
      {
        key: 'difficulty', label: 'Difficulty', type: 'select', default: 'medium',
        options: [
          { value: 'easy', label: 'Easy: slower, weaker Verity; more ammo and blocks' },
          { value: 'medium', label: 'Medium' },
          { value: 'hard', label: 'Hard: fast, tough Verity; little ammo' },
        ],
      },
      { key: 'minutes', label: 'Minutes to survive (three floors: about half on floor 1, a third each on floors 2 and 3)', type: 'number', default: 7, min: 2, max: 20, description: 'One floor: the whole round. Three floors: floor 1 has about half of it, and floors 2 and 3 about a third each (if floor 1\'s runs out, the elevator comes anyway and waits a minute more; if floor 2\'s does, it waits a minute more only once it\'s fixed).' },
      { key: 'hideTime', label: 'Seconds to hide before he comes', type: 'number', default: 30, min: 5, max: 90 },
      {
        key: 'level', label: 'Level (where in the Backrooms)', type: 'select', default: 'random',
        options: [{ value: 'random', label: '🎲 A different one each round' }],
      },
      {
        key: 'size', label: 'Level size', type: 'select', default: 'auto',
        options: [{ value: 'auto', label: 'Fits the number of players' }, { value: 'small', label: 'Small' }, { value: 'medium', label: 'Medium' }, { value: 'large', label: 'Large' }],
      },
      {
        key: 'lights', label: 'Lights', type: 'select', default: 'normal',
        options: [{ value: 'normal', label: 'Mostly on' }, { value: 'dim', label: 'Dim' }, { value: 'dark', label: 'Mostly dead' }],
      },
      {
        key: 'event', label: 'Event (something different every round)', type: 'select', default: 'random',
        options: [{ value: 'random', label: '🎲 A random one each round' }, { value: 'none', label: 'None (a classic round)' }],
      },
      { key: 'breakers', label: 'Breakers to open the exit or the elevator, and parts it needs on floor 2 (0: no exit; the elevator\'s open)', type: 'number', default: 3, min: 0, max: 6 },
      {
        key: 'floors', label: '🛗 Floors', type: 'select', default: 'three',
        options: [
          { value: 'three', label: 'Three floors: the elevator, a breakdown in a dark warehouse, and the nuke on floor 3' },
          { value: 'one', label: 'One floor: the classic round (the exit, and the nuke vault if it\'s on)' },
        ],
        description: 'Floor 1: the breakers power an elevator, and when every hider still alive is inside, it goes up (anyone eaten by then is one of him on the floors above). Floor 2: it breaks down at a dark warehouse. Pry its doors open, find and fit the parts it needs (one for each breaker), and press its button. Floor 3: the nuke vault, and setting it off wins.',
      },
      {
        key: 'vault', label: '☢️ The nuke vault (one-floor rounds)', type: 'boolean', default: true,
        description: 'A vault with a nuke in it: hidden switches (one for each hider) unlock it, and holding E on its door for 10 s opens it. The button needs half the hiders on it at once. The blast flattens most of the level and kills Verity, and any hider close to him. (With three floors it\'s always on floor 3, and only there.)',
      },
      {
        key: 'ammo', label: 'Ammo', type: 'select', default: 'normal',
        options: [{ value: 'scarce', label: 'Scarce' }, { value: 'normal', label: 'Normal' }, { value: 'plenty', label: 'Plenty' }],
      },
      { key: 'blocks', label: 'Blocks each hider starts with', type: 'number', default: 3, min: 0, max: 8 },
      // (the objects lying about: always on; 'off' is for the older socket tests, whose corridors and shots were laid out
      // before there were any. hidden: GameRegistry never sends it to a browser, so nobody sees it)
      { key: 'objects', label: 'Objects lying about', type: 'select', default: 'on', hidden: true, options: [{ value: 'on', label: 'On' }, { value: 'off', label: 'Off' }] },
      {
        key: 'jumpscares', label: 'Jump scares', type: 'select', default: 'full',
        options: [{ value: 'full', label: 'Full (loud)' }, { value: 'mild', label: 'Mild (quieter, shorter)' }],
      },
      {
        key: 'mode', label: '🌈 Mode', type: 'select', default: 'normal',
        options: [{ value: 'normal', label: 'Normal' }, { value: 'fun', label: '🌈 Fun: nothing scary, for everyone' }],
        description: 'Fun: bright and cheerful, Verity is a friendly being, cheerful sounds, no jump scares. It plays exactly the same. Anyone can also turn Fun mode on just for themselves (the game\'s start screen).',
      },
    ],
    stats: [
      { key: 'brains', label: 'Brains eaten (as Verity)', mode: 'sum' },
      { key: 'knockdowns', label: 'Times you knocked him down', mode: 'sum' },
      { key: 'revives', label: 'Teammates brought back', mode: 'sum' },
      { key: 'escapes', label: 'Escapes', mode: 'sum' },
      { key: 'survived', label: 'Survived', mode: 'sum' },
    ],
    staffActions: [
      {
        id: 'pickVerity', icon: '🎯', label: 'Pick Verity for next round…', lobby: true,
        description: 'Who plays Verity next round (between rounds or during one). Pick several and they go in order: as many of the first ones still here as the round has Veritys (one for every three playing) play him, and the setting fills any left; pick nobody and the "Who plays Verity" setting decides again.',
        params: [{ key: 'playerIds', type: 'players', label: 'Who plays Verity next round' }],
      },
      { id: 'blackout', icon: '🔌', label: 'Blackout', description: 'Every light dies for 20 seconds.' },
      { id: 'reveal', icon: '👁️', label: 'Show Verity everyone', description: 'Every hider shows through the walls for him for 5 seconds.' },
      { id: 'knockdown', icon: '💥', label: 'Knock Verity down', description: 'Every Verity that\'s up.' },
      { id: 'freeze', icon: '🧊', label: 'Freeze / unfreeze Verity', description: 'Every Verity.' },
      {
        id: 'vtype', icon: '🎭', label: "Change a Verity's type…", description: 'Make one of this round\'s Veritys (a bot or a player) any type, Lord Verity too. It happens straight away.',
        params: [
          { key: 'which', type: 'select', label: 'Which Verity', options: [1, 2, 3, 4].map((n) => ({ value: String(n - 1), label: `Verity ${n}` })), default: '0' },
          { key: 'type', type: 'select', label: 'Type', options: [] },
        ],
      },
      { id: 'scare', icon: '😱', label: 'Jump scare…', params: [{ key: 'playerId', type: 'player', label: 'Player' }] },
      { id: 'ammo', icon: '🔋', label: 'Give ammo…', params: [{ key: 'playerId', type: 'player', label: 'Player' }] },
      { id: 'tnt', icon: '🧨', label: 'Give TNT…', description: 'Two sticks of dynamite (they carry up to three).', params: [{ key: 'playerId', type: 'player', label: 'Player' }] },
      {
        id: 'gun', icon: '🔫', label: 'Give a gun…', description: 'Hand a hider any gun for this round, loaded (the orbital strike cannon too).',
        params: [{ key: 'playerId', type: 'player', label: 'Player' }, { key: 'gun', type: 'select', label: 'Gun', options: [] }],
      },
      {
        id: 'gear', icon: '🎒', label: 'Give an ability…', description: 'Hand a hider any ability for this round, charged up (their own comes back next round).',
        params: [{ key: 'playerId', type: 'player', label: 'Player' }, { key: 'gear', type: 'select', label: 'Ability', options: [] }],
      },
      { id: 'revive', icon: '❤️', label: 'Bring a hider back', params: [{ key: 'playerId', type: 'player', label: 'Player' }] },
      {
        id: 'bringPlayer', icon: '🙋', label: 'Bring in as player…', playerMenu: true,
        description: 'Anyone in the room who isn\'t playing right now (joined late, watching, eaten, taken down, voted out, out of respawns, got out, a small Verity or a zombie) comes in as a hider: armed like a fresh spawn, somewhere away from him. Never uses or adds respawns.',
        params: [{ key: 'playerId', type: 'out', label: 'Who' }],
      },
      {
        id: 'bringVerity', icon: '👁️', label: 'Bring in as Verity…', playerMenu: true,
        description: 'Anyone in the room who isn\'t playing right now comes in as one of him: their own type, the usual health, out of a vent (or at a start spot while they hide). Not someone set to never play Verity, and not in Colossus, Hunting Season or The Turncoat (one of him only).',
        params: [{ key: 'playerId', type: 'out', label: 'Who' }],
      },
      { id: 'openExit', icon: '🚪', label: 'Open the exit / power the elevator', description: 'Floor 2: fixes the elevator (its doors pried open, every part fitted).' },
      { id: 'nextFloor', icon: '🛗', label: 'Send the elevator up', description: 'Everyone still alive goes up to the next floor now (anyone dead becomes one of him, as when it leaves by itself).' },
      { id: 'vault', icon: '☢️', label: 'Open the nuke vault' },
      { id: 'bot', icon: '🤖', label: 'Bot takes over Verity / give him back', description: 'Every Verity a person plays.' },
      { id: 'addTime', icon: '⏰', label: 'Add minutes', params: [{ key: 'minutes', type: 'number', label: 'Minutes (negative = less)', default: 2 }] },
    ],
    // hidden (core/Commands.js): in nobody's list, staff's either; only staff can use them (onCommand)
    commands: [
      { name: 'obesity', aliases: [], args: '<name | 1–4> [off]', description: 'Make one of this round\'s Veritys Obesity now', hidden: true },
      { name: 'alwaysobesity', aliases: [], args: '<name> [off]', description: 'Someone is Obesity whenever they play Verity', hidden: true },
    ],
  };

  /**
   * The hidden staff commands (Obesity is in no list, bought or picked: these are the only way). /obesity <name |
   * which> [off]: that Verity is Obesity right now (off: back to what they'd be). /alwaysobesity <name> [off]: whenever
   * they play Verity they're Obesity (kept on their account, where they can't see it; they aren't told: they find out
   * when a round loads with them as him). Anyone else typing them gets "Unknown command", as if they didn't exist.
   */
  static onCommand(name, args, ctx) {
    if (!ctx.isStaff) return ctx.reply(`Unknown command /${name}. Type /help for the list.`);
    const { room } = ctx;
    const manager = room.manager; const wallet = manager && manager.wallet;
    const words = args.split(/\s+/).filter(Boolean);
    const off = words.length > 1 && /^(off|no|stop)$/i.test(words[words.length - 1]);
    const who = (off ? words.slice(0, -1) : words).join(' ');
    const log = (text) => manager && manager.moderation && manager.moderation.record(`${ctx.player.name} (staff, via chat)`, text);
    if (name === 'alwaysobesity') {
      const t = ctx.findPlayer(who);
      if (!t || t.isBot) return ctx.reply(`Usage: /alwaysobesity <name> [off] (nobody here called "${who}").`);
      if (!wallet) return ctx.reply("There are no accounts on this server.");
      wallet.setForced(t.id, 'runfromverity', 'verity', off ? null : 'obesity');
      log(off ? `${t.name} picks their own Verity again` : `${t.name} is always Obesity (Run from Verity)`);
      return ctx.reply(off ? `${t.name} picks their own Verity again, from their next round.` : `🍩 ${t.name} is Obesity every time they play Verity, from their next round. They haven't been told: they'll find out when it loads.`);
    }
    // /obesity: one of this round's Veritys, now
    const g = room.game;
    if (room.status !== 'playing' || !g || !Array.isArray(g.vs)) return ctx.reply('Only during a round. (For every round they play him: /alwaysobesity <name>.)');
    let v = null;
    if (/^\d+$/.test(who)) v = g.vs[Number(who) - 1] || null;
    else if (!who && g.vs.length === 1) [v] = g.vs;
    else { const t = ctx.findPlayer(who); v = t ? g.verityOf(t.id) : null; }
    if (!v) return ctx.reply(`Usage: /obesity <name | 1–${g.vs.length}> [off]: whoever plays Verity this round${g.vs.length > 1 ? ' (or which of them)' : ''}.`);
    const back = g.typeFor(v.id);
    const type = off ? (back === 'obesity' ? VT.DEFAULT_TYPE : back) : 'obesity';
    if (v.type === type) return ctx.reply(`${g.vName(v)} is ${VT.VTYPES[type].name} already.`);
    const pl = v.id && room.players.find((p) => p.id === v.id);
    const was = pl ? pl.name : g.vName(v);
    if (off) v.forced = false;
    g.setType(v, type);
    g.markTampered();
    log(`${was} made ${VT.VTYPES[type].name} in ${room.code}`);
    return ctx.reply(`${VT.VTYPES[type].icon} ${was} is ${VT.VTYPES[type].name} now.`);
  }

  /**
   * Everyone's account moving on (core/Wallet.js runs it once, on the first start with it, after copying the wallet
   * file to a dated backup). Version 2: onto the upgrade tree (moveWallet). Version 3: every price ten times what prompt
   * 15 made it (moveWallet3). A file that never had the tree goes straight to 3 (the tree's move, at today's prices:
   * there's nothing bought at the old tree prices to pay back).
   */
  static walletMigration = {
    version: 5, why: 'gunsmith',
    run: (data, ctx = {}) => {
      // (version 4: everyone's first three missions. Version 5: the gun parts bought in the tree become the Gunsmith's
      // (moveWallet5). A file from before: the earlier moves first)
      const from = ctx.from || 1;
      const before = from < 2 ? RunFromVerity.moveWallet(data) : from < 3 ? RunFromVerity.moveWallet3(data, ctx) : null;
      const r = from < 4 ? MI.moveWallet4(data) : null;
      const r5 = RunFromVerity.moveWallet5(data);
      const base = before ? { ...before, ...(r ? { missions: r.missions } : {}) } : r || {};
      return { ...base, gunsmith: r5.accounts, parts: r5.parts, text: [before && before.text, r && r.text, r5.text].filter(Boolean).join('; ') };
    },
  };

  /**
   * Version 5 (2026-11-30): the gun parts move out of the upgrade tree into the Gunsmith (engine/attachments.js). Every
   * part node anyone bought in the tree (the sights, the bigger magazines, the lasers: TR.OLD_NODES) becomes the
   * Gunsmith part it was (attachments.js MOVED: a laser bought for every gun is that laser on every gun it fits), owned,
   * with no money changing hands either way; and what it did is what's fitted after (the red dot on the pistol, the
   * extended magazine, the green laser), so nothing changes in their next round. A note tells them (the Gunsmith shows
   * it). Nothing else on the account changes.
   */
  static moveWallet5(data) {
    const GID = 'runfromverity';
    let accounts = 0; let parts = 0;
    for (const e of Object.values(data.players || {})) {
      if (!e || typeof e !== 'object' || !e.owned || !Array.isArray(e.owned[GID])) continue;
      const had = e.owned[GID];
      const moved = had.filter((x) => AT.MOVED[x]);
      if (!moved.length) continue;
      const add = [];
      for (const node of moved) for (const [g, sl, pt] of AT.movedParts(node)) { const id = AT.itemId(g, sl, pt); if (!had.includes(id) && !add.includes(id)) add.push(id); }
      e.owned[GID] = had.filter((x) => !AT.MOVED[x]).concat(add);
      // what it did is what's fitted: the sights, the magazine they had (the carbine's second one: still the extended
      // one, a round more than they had; the drum is theirs to pick), the green laser (or the steadier one: green now)
      const kits = ((e.attachments ||= {})[GID] ||= {});
      const fit = (g, sl, pt) => { if (AT.fits(g, sl, pt)) (kits[g] ||= {})[sl] = pt; };
      const has = new Set(moved);
      for (const node of ['pistol-dot', 'revolver-dot', 'shotgun-holo', 'rifle-scope', 'carbine-mag', 'pistol-mag', 'rifle-mag', 'shotgun-tube', 'minigun-belt']) {
        if (has.has(node)) for (const [g, sl, pt] of AT.movedParts(node)) fit(g, sl, pt);
      }
      if (has.has('carbine-mag2')) fit('carbine', 'mag', 'ext');
      if (has.has('laser-green') || has.has('laser-steady')) for (const [g, sl, pt] of AT.movedParts('laser-green')) fit(g, sl, pt);
      else if (has.has('laser-steady2')) for (const [g, sl, pt] of AT.movedParts('laser-steady2')) fit(g, sl, pt);
      for (const g of Object.keys(kits)) kits[g] = { ...AT.defaultKit(g), ...kits[g] };
      if (!Object.keys(kits).length) delete e.attachments[GID];
      if (!Object.keys(e.attachments).length) delete e.attachments;
      e.notes = { ...(e.notes || {}), [`${GID}:gunsmith`]: { moved, parts: add.length } };
      accounts++; parts += add.length;
    }
    return { accounts, parts, text: `${accounts} account${accounts === 1 ? '' : 's'}' gun parts moved from the tree into the Gunsmith (${parts} part${parts === 1 ? '' : 's'}, fitted as they were; nothing paid either way)` };
  }

  /**
   * The Gunsmith (wallet:gunsmith; gunsmith.js): buy a part for a gun (the shop's own checks: its price, their money,
   * the gun and the part it needs first, not twice; and here, that it fits that gun), which fits it straight away;
   * fit one part ('fit'), a whole kit ('save') or put it back as it came ('reset'). Only parts they own that fit that
   * gun. ctx.game: the round they're in (a change while they hide at the start is theirs at once: onKit).
   */
  static onGunsmith(action, { gun, slot, part, kit }, { wallet, playerId, staff, game }) {
    const GID = 'runfromverity';
    if (!AT.FITS[gun] || !G.GUNS[gun]) return { ok: false, error: 'Pick a gun.' };
    if (action === 'skin') return toggleSkin(gun, part === 'on', { wallet, playerId, game }); // (a holiday skin on or off: ./skins.js)
    if (!RunFromVerity.gunOk(wallet, playerId, gun, staff)) return { ok: false, error: `The ${G.GUNS[gun].name} is unavailable right now: it's being reworked.` };
    const owns = (item) => wallet.owns(playerId, GID, item, staff);
    const gunName = G.GUNS[gun].name;
    const current = () => AT.cleanKit(gun, wallet.attachments(playerId, GID)[gun], owns);
    const save = (k) => { const c = AT.cleanKit(gun, k, owns); wallet.setKit(playerId, GID, gun, AT.isFactory(gun, c) ? null : c); return c; };
    const when = () => (game && typeof game.onKit === 'function' ? game.onKit(playerId, gun) : null);
    const check = (sl, pt) => {
      if (!AT.fits(gun, sl, pt)) return AT.slotsOf(gun).includes(sl) ? `That doesn't fit the ${gunName}.` : `The ${gunName} has no ${AT.SLOT[sl] ? AT.SLOT[sl].name.toLowerCase() : 'such'} slot.`;
      if (!owns(AT.itemId(gun, sl, pt))) return `${AT.partName(gun, sl, pt)} isn't yours yet: buy it first.`;
      return null;
    };
    if (action === 'buy') {
      if (!AT.fits(gun, slot, part)) return { ok: false, error: AT.slotsOf(gun).includes(slot) ? `That doesn't fit the ${gunName}.` : 'Not available on this gun.' };
      const it = wallet.buy(playerId, GID, AT.itemId(gun, slot, part), staff); // (throws: the price, the money, what it needs first, already theirs)
      const k = save({ ...current(), [slot]: part });
      return { ok: true, bought: it.id, kit: k, when: when() };
    }
    if (action === 'fit') {
      const bad = check(slot, part);
      if (bad) return { ok: false, error: bad };
      return { ok: true, kit: save({ ...current(), [slot]: part }), when: when() };
    }
    if (action === 'save') {
      const want = {};
      for (const sl of AT.SLOTS) {
        if (!kit || kit[sl] == null) continue;
        const bad = check(sl, String(kit[sl]));
        if (bad) return { ok: false, error: bad };
        want[sl] = String(kit[sl]);
      }
      return { ok: true, kit: save({ ...AT.defaultKit(gun), ...want }), when: when() };
    }
    if (action === 'reset') { wallet.setKit(playerId, GID, gun, null); return { ok: true, kit: AT.defaultKit(gun), when: when() }; }
    return { ok: false, error: "The Gunsmith can't do that." };
  }

  /** An account seen (core/Wallet.js view): its three missions, the first time (./missions.js). */
  static walletSeen(e, ctx = {}) { return MI.ensure(e, Boolean(ctx.staff)); }

  /** The player's own missions (wallet:mission): swap one (free once a day), the lobby's celebration seen. */
  static onMission(action, params, ctx) { return MI.onMission(action, params, ctx); }

  /** What someone's account comes to on the tree (moveWallet): what they own, what they've equipped, and the way to it. */
  static treeOwned(e) {
    const GID = 'runfromverity';
    const had = e && e.owned && Array.isArray(e.owned[GID]) ? e.owned[GID] : [];
    const set = new Set(had);
    const added = [];
    const add = (id) => { if (TR.NODE[id] && !TR.isFree(id) && !set.has(id)) { set.add(id); added.push(id); } };
    for (const k of [GID, `${GID}:verity`, `${GID}:ability`]) {
      const id = e && e.equip && e.equip[k];
      if (id && TR.NODE[id] && !TR.NODE[id].staffOnly) add(id);
    }
    for (const id of [...set]) for (const a of TR.ancestors(id)) add(a);
    return { had, added, set };
  }

  /**
   * Everyone's account onto the upgrade tree (engine/tree.js). Nobody loses anything: everything they own stays theirs
   * (each item is a node of the tree now, with the same id), and so is every node on the way to it in the tree, free;
   * what they've equipped counts as theirs too (but not a staff-only thing they don't own: they only had it while
   * they were staff). Prices dropped, so every item they owned is paid back the difference between what it cost
   * before (TR.OLD_PRICES) and now. There's no telling what was bought from what staff gave, so it's for all of it.
   * Their money otherwise, what they've equipped, what staff forced (Obesity, Never Verity), their names and everything
   * else stays as it was. A note on the account tells them (Upgrade Development shows it till they've read it).
   */
  static moveWallet(data) {
    const GID = 'runfromverity';
    let accounts = 0; let paid = 0; let given = 0;
    for (const e of Object.values(data.players || {})) {
      if (!e || typeof e !== 'object') continue;
      const { had, added } = RunFromVerity.treeOwned(e);
      const back = [...new Set(had)].reduce((a, id) => a + (TR.OLD_PRICES[id] && TR.NODE[id] && TR.NODE[id].price != null ? Math.max(0, TR.OLD_PRICES[id] - TR.NODE[id].price) : 0), 0);
      if (!added.length && !back) continue;
      if (!e.owned || typeof e.owned !== 'object') e.owned = {};
      e.owned[GID] = [...had, ...added];
      if (back) e.money = Math.min(1_000_000_000, Math.max(0, Math.round((Number(e.money) || 0) + back)));
      e.notes = { ...(e.notes || {}), [`${GID}:tree`]: { back, given: added } };
      accounts++; paid += back; given += added.length;
    }
    return { accounts, paid, given, text: `${accounts} account${accounts === 1 ? '' : 's'} moved onto the upgrade tree (${given} node${given === 1 ? '' : 's'} given free on the way to what they had; $${paid.toLocaleString()} paid back for the lower prices)` };
  }

  /**
   * Prompt 16: every price went up ten times (prompt 15 started them at $25 by mistake: $250 was meant). Everything
   * bought in the tree at those prices is paid back (TR.P15_PRICES) and taken off them. What they had the day before
   * (the wallet file as it was just before the tree's move: its backup, named in the file's `migrations`) stays theirs,
   * with the way to it in the tree (as the tree's move gave it: treeOwned). If that backup can't be read there's no
   * knowing what was whose before, so everything in the tree they own is paid back and taken off them (but the staff-only
   * things: no price was ever paid, and staff gave them on purpose). Their money otherwise, names, what staff forced, and
   * the tree's move's own refund stay as they are; what they had equipped of what was taken goes back to the default. A
   * note tells them (the tree shows it till they've read it). ctx.dir: the wallet file's folder (where the backup is).
   */
  static moveWallet3(data, ctx = {}) {
    const GID = 'runfromverity';
    const fs = require('fs');
    const rec = (data.migrations || []).filter((m) => m && m.game === GID && m.version === 2 && m.backup).pop();
    let before = null;
    try { if (rec && ctx.dir) before = JSON.parse(fs.readFileSync(path.join(ctx.dir, path.basename(rec.backup)), 'utf8')).players || null; } catch { before = null; }
    let accounts = 0; let paid = 0; let took = 0;
    for (const [id, e] of Object.entries(data.players || {})) {
      if (!e || typeof e !== 'object' || !e.owned || !Array.isArray(e.owned[GID])) continue;
      const keep = before ? RunFromVerity.treeOwned(before[id] || {}).set : new Set();
      const gone = []; const left = [];
      for (const x of e.owned[GID]) {
        const n = TR.NODE[x] || TR.OLD_NODE[x]; // (the part nodes that moved to the Gunsmith since: still the tree's then)
        if (!n || n.staffOnly || keep.has(x) || gone.includes(x)) left.push(x); else gone.push(x);
      }
      if (!gone.length) continue;
      const back = gone.reduce((a, x) => a + (TR.P15_PRICES[x] || 0), 0);
      e.owned[GID] = left;
      for (const k of [GID, `${GID}:verity`, `${GID}:ability`]) {
        const x = e.equip && e.equip[k];
        if (x && gone.includes(x)) delete e.equip[k]; // (only what was taken: staff equip what they don't own)
      }
      if (back) e.money = Math.min(1_000_000_000, Math.max(0, Math.round((Number(e.money) || 0) + back)));
      e.notes = { ...(e.notes || {}), [`${GID}:prices`]: { back, took: gone, known: Boolean(before) } };
      accounts++; paid += back; took += gone.length;
    }
    const how = before ? `kept what they had before the tree (${path.basename(rec.backup)})` : 'the backup from before the tree couldn\'t be read, so everything in the tree was paid back';
    return { accounts, paid, took, known: Boolean(before), text: `prices ×10: ${accounts} account${accounts === 1 ? '' : 's'} paid back $${paid.toLocaleString()} for ${took} thing${took === 1 ? '' : 's'} bought at the old tree prices and taken off them; ${how}` };
  }

  static async init() {
    const dir = path.join(__dirname, '..', '..', '..', 'public', 'games', 'runfromverity', 'engine');
    M = await import(pathToFileURL(path.join(dir, 'maze.js')).href);
    G = await import(pathToFileURL(path.join(dir, 'guns.js')).href);
    E = await import(pathToFileURL(path.join(dir, 'events.js')).href);
    LV = await import(pathToFileURL(path.join(dir, 'levels.js')).href);
    VT = await import(pathToFileURL(path.join(dir, 'vtypes.js')).href);
    FL = await import(pathToFileURL(path.join(dir, 'floors.js')).href);
    PT = await import(pathToFileURL(path.join(dir, 'parts.js')).href);
    GR = await import(pathToFileURL(path.join(dir, 'gear.js')).href);
    TR = await import(pathToFileURL(path.join(dir, 'tree.js')).href);
    AT = await import(pathToFileURL(path.join(dir, 'attachments.js')).href);
    MS = await import(pathToFileURL(path.join(dir, 'missions.js')).href);
    OB = await import(pathToFileURL(path.join(dir, 'objects.js')).href);
    WN = await import(pathToFileURL(path.join(dir, 'winter.js')).href);
    MI.setup({ MS, GR, TR });
    const evSetting = RunFromVerity.meta.settings.find((f) => f.key === 'event');
    for (const id of E.EVENT_ORDER) evSetting.options.push({ value: id, label: `${E.EVENTS[id].icon} ${E.EVENTS[id].name}` });
    const lvSetting = RunFromVerity.meta.settings.find((f) => f.key === 'level');
    for (const id of LV.LEVEL_ORDER) lvSetting.options.push({ value: id, label: `${LV.LEVELS[id].icon} Level ${LV.LEVELS[id].num}: ${LV.LEVELS[id].name}` });
    // what's for sale (see core/Wallet.js): every node of the upgrade tree (engine/tree.js): the guns, which Verity you
    // are (its own slot), the hiders' abilities (theirs), and the upgrades to each (always on); the staff's lists
    RunFromVerity.meta.shop = { items: TR.shopItems().concat(AT.partItems()) }; // (and the Gunsmith's parts, per gun: engine/attachments.js)
    // (a gun that's off right now, being reworked (G.GUNS[id].off), and its upgrades and parts: nobody buys or equips
    // them but staff and anyone staff gave the gun to: core/Wallet.js isOff)
    for (const it of RunFromVerity.meta.shop.items) { const off = TR.offGunOf(it.id); if (off) Object.assign(it, { off, offText: `The ${G.GUNS[off].name} is unavailable right now: it's being reworked.` }); }
    const give = RunFromVerity.meta.staffActions.find((a) => a.id === 'gun');
    if (give) give.params[1].options = G.ORDER.map((id) => ({ value: id, label: `${G.GUNS[id].icon} ${G.GUNS[id].name}` }));
    const giveGear = RunFromVerity.meta.staffActions.find((a) => a.id === 'gear');
    if (giveGear) giveGear.params[1].options = GR.GEAR_ORDER.map((id) => ({ value: id, label: `${GR.GEAR[id].icon} ${GR.GEAR[id].name}` }));
    const vtype = RunFromVerity.meta.staffActions.find((a) => a.id === 'vtype');
    if (vtype) vtype.params[1].options = VT.VORDER.map((id) => ({ value: id, label: `${VT.VTYPES[id].icon} ${VT.VTYPES[id].name}` }));
    const botType = RunFromVerity.meta.settings.find((f) => f.key === 'botType');
    for (const id of VT.BOT_TYPES) botType.options.push({ value: id, label: `${VT.VTYPES[id].icon} ${VT.VTYPES[id].name}` });
  }

  /**
   * The countdown before a round (core/Room.js) reveals where the round is (the level) and its Event: both picked
   * here (at random unless the host picked them; never the same twice running), and handed to the round as
   * ctx.preview.
   */
  static preview({ settings, room }) {
    const level = LV.pickLevel(settings.level || 'random', room.rfvLastLevel);
    room.rfvLastLevel = level;
    const lv = LV.LEVELS[level];
    const place = { icon: lv.icon, kicker: `Level ${lv.num}`, title: lv.name, text: lv.text, color: lv.color };
    const n = (room.players || []).filter((p) => p.isBot || p.connected).length; // (who'll play: an Event that needs more never comes up)
    const id = E.pickEvent(settings.event || 'random', room.rfvLastEvent, Math.random, n);
    if (id) room.rfvLastEvent = id;
    const why = E.EVENTS[settings.event] ? E.whyNot(settings.event, n) : null; // (the host asked for one that doesn't fit: say why)
    if (!id) return { event: null, level, place, kicker: 'Run from Verity', icon: '🫥', title: 'A classic round', text: why || 'No Event this time. Just you, the dark, and him.', color: lv.color, ...(why ? { why } : {}) };
    const e = E.EVENTS[id];
    if (id === 'glitch') Object.assign(place, { icon: e.icon, kicker: 'Levels collide', title: 'Glitched together', text: 'Pieces of two to four levels, stitched into one map.', color: e.color });
    return { event: id, level, place, kicker: "This round's Event", icon: e.icon, title: e.name, text: e.text, color: e.color };
  }

  /**
   * Staff picking who plays Verity next round (🎯, from the staff panel or the room's staff drawer; between rounds, or
   * during one for the next): any number of people in the room, in order. The first of them still here when it starts
   * play him, as many as the round has Veritys (chooseVeritys); the setting fills any left. Picking nobody clears it
   * (the "Who plays Verity" setting decides again). Kept on the room, for the next round only.
   */
  static pickVerity(room, staff, params = {}) {
    const ids = (Array.isArray(params.playerIds) ? params.playerIds : [params.playerIds]).map((x) => String(x || '')).filter(Boolean);
    const all = [...new Map(ids.map((id) => room.getPlayer(id)).filter((p) => p && !p.isBot).map((p) => [p.id, p])).values()].slice(0, 10);
    const people = all.filter((p) => !RunFromVerity.neverVerity(room, p.id));
    const skipped = all.filter((p) => !people.includes(p)).map((p) => p.name);
    const skipNote = skipped.length ? ` (${skipped.join(', ')} can't: they're set to never play Verity.)` : '';
    if (!people.length) {
      delete room.rfvPick;
      return { ok: true, message: `No pick: the "Who plays Verity" setting decides next round.${skipNote}` };
    }
    room.rfvPick = { ids: people.map((p) => p.id), by: staff && staff.name };
    const names = people.map((p) => p.name);
    const list = names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}` : names[0];
    return { ok: true, message: (names.length === 1 ? `${list} plays Verity next round.` : `Next round's Veritys: ${list}, in that order (as many of them as the round has Veritys: one for every three playing).`) + skipNote };
  }

  /**
   * Staff set this person to never play Verity (the staff panel's Game tools: 🚫 Never Verity). Kept on their account
   * (core/Wallet.js forced, slot 'never'), never shown to them. They always hide: no setting, pick or rotation makes
   * them him, and if he eats them before the elevator leaves they stay out (spectating) instead of becoming one of him.
   */
  static neverVerity(room, id) {
    const wallet = room && room.manager && room.manager.wallet;
    return Boolean(id && wallet && wallet.forced(id, 'runfromverity', 'never'));
  }

  /** For the staff panel between rounds (core/Staff.js): who they've picked to play Verity next. */
  static lobbySummary(room) {
    return room.rfvPick ? [RunFromVerity.pickLine(room)] : [];
  }

  static pickLine(room) {
    const names = room.rfvPick.ids.map((id) => (room.getPlayer(id) || {}).name).filter(Boolean);
    return `🎯 Next round's Verity (staff pick): ${names.join(', ') || 'nobody still here'}`;
  }

  /** Staff actions that work between rounds too (meta.staffActions[].lobby; core/Staff.js). */
  static onLobbyStaffAction(room, staff, actionId, params = {}) {
    if (actionId === 'pickVerity') return RunFromVerity.pickVerity(room, staff, params);
    return { ok: false, message: 'Only during a round.' };
  }

  /** How big a level fits this many hiders (the Level size setting's Auto). */
  static sizeFor(n) { return n <= 2 ? 'small' : n <= 5 ? 'medium' : 'large'; }

  /** The staff's picks (pickVerity) who are here and human, in order. Used up either way. */
  static takePicks(room, all) {
    const pick = room.rfvPick;
    delete room.rfvPick;
    if (!pick || !Array.isArray(pick.ids)) return [];
    return pick.ids.filter((id) => all.some((p) => p.id === id && !p.isBot));
  }

  /**
   * Who plays the round's n Veritys (the people: a slot with nobody in it is a bot Verity). The staff's picks first (in
   * order); then the "Who plays Verity" setting for the rest: random people ('auto') or people in turn ('rotate'), but
   * someone always hides; the host ('host'), and bots for any more; bots ('bot'). On your own you always hide.
   * Returns { ids, picked } (picked: the staff's picks are in it).
   */
  static chooseVeritys(room, s, all, n) {
    const picks = RunFromVerity.takePicks(room, all);
    const ids = [];
    if (all.length < 2) return { ids, picked: false };
    const never = (id) => RunFromVerity.neverVerity(room, id);
    for (const id of picks) if (ids.length < n && !never(id)) ids.push(id);
    const picked = ids.length > 0;
    const everyone = all.filter((p) => !p.isBot);
    const humans = everyone.filter((p) => !never(p.id)); // (the ones who can play him)
    const hidesAnyway = humans.length < everyone.length; // (someone set to never play him hides, whatever happens)
    const free = humans.filter((p) => !ids.includes(p.id));
    const mode = s.seeker || 'auto';
    if (mode === 'host') {
      const host = free.find((p) => p.id === room.hostId);
      if (host && ids.length < n) ids.push(host.id);
    } else if (mode === 'auto' || mode === 'rotate') {
      const more = Math.max(0, Math.min(n - ids.length, free.length - (hidesAnyway ? 0 : 1))); // (one of them hides, at least)
      if (mode === 'auto') ids.push(...free.slice().sort(() => Math.random() - 0.5).slice(0, more).map((p) => p.id));
      else {
        // in turn: the next ones round from where last round's left off
        const start = ((room.roundsPlayed || 0) * n) % Math.max(1, humans.length);
        let added = 0;
        for (let k = 0; k < humans.length && added < more; k++) {
          const p = humans[(start + k) % humans.length];
          if (!ids.includes(p.id)) { ids.push(p.id); added++; }
        }
      }
    }
    return { ids, picked };
  }

  /**
   * The staff panel's tools (public/games/runfromverity/staff.js): everyone's money, and any node of the upgrade tree
   * (engine/tree.js: a gun, a Verity type, an ability or an upgrade). Giving one gives everything on the way to it too,
   * and taking one away takes everything after it that needs it (the tree stays whole).
   */
  static onStaffCommand(cmd, params, ctx = {}) {
    const wallet = ctx.wallet;
    if (!wallet) return { ok: false, error: 'There is no wallet on this server.' };
    const GID = 'runfromverity';
    const id = typeof params.playerId === 'string' ? params.playerId : '';
    const online = new Map();
    if (ctx.manager) {
      for (const s of ctx.manager.io.sockets.sockets.values()) {
        const p = s.data.profile;
        if (p && !online.has(p.id)) online.set(p.id, { id: p.id, name: p.name, avatar: p.avatar, staff: Boolean(p.staff) });
      }
    }
    const nameOf = (pid) => (online.get(pid) || {}).name || (wallet.accounts().find((a) => a.id === pid) || {}).name || pid;
    const push = (pid) => wallet.push(pid);
    switch (cmd) {
      case 'accounts': {
        // (their missions too: the three, how far along, and how many they've finished: ./missions.js)
        const mis = (pid) => { const st = MI.storeOf(wallet.data.players[pid], false); return st ? { list: st.active.map((x) => ({ id: x.id, p: x.p || 0, ...(x.best ? { best: x.best } : {}) })), done: st.done || 0, paid: st.paid || 0 } : null; };
        const rows = wallet.accounts().map((a) => ({ ...a, missions: mis(a.id), never: Boolean(wallet.forced(a.id, GID, 'never')), obesity: wallet.forced(a.id, GID, 'verity') === 'obesity', online: online.has(a.id), avatar: (online.get(a.id) || {}).avatar || '👤', staff: Boolean((online.get(a.id) || {}).staff), guns: (a.owned[GID] || []).filter((x) => G.GUNS[x]), types: (a.owned[GID] || []).filter((x) => VT.VTYPES[x]), equipped: a.equip[GID] || null, vtype: a.equip[`${GID}:verity`] || null, gear: (a.owned[GID] || []).filter((x) => GR.GEAR[x]), ability: a.equip[`${GID}:ability`] || null, nodes: (a.owned[GID] || []).filter((x) => TR.NODE[x] && !TR.NODE[x].item) }));
        rows.sort((a, b) => (b.online - a.online) || b.since - a.since);
        return {
          ok: true, accounts: rows.slice(0, 200),
          guns: G.ORDER.map((g) => ({ id: g, name: G.GUNS[g].name, icon: G.GUNS[g].icon, price: G.GUNS[g].price, staffOnly: Boolean(G.GUNS[g].staffOnly) })),
          types: VT.VORDER.filter((t) => t !== VT.DEFAULT_TYPE).map((t) => ({ id: t, name: VT.VTYPES[t].name, icon: VT.VTYPES[t].icon, price: VT.VTYPES[t].price, staffOnly: Boolean(VT.VTYPES[t].staffOnly) })),
          gear: GR.GEAR_ORDER.filter((g) => g !== GR.DEFAULT_GEAR).map((g) => ({ id: g, name: GR.GEAR[g].name, icon: GR.GEAR[g].icon, price: GR.GEAR[g].price })),
          // (the upgrades: every node that isn't an item, by branch)
          nodes: TR.NODES.filter((n) => n.effect).map((n) => ({ id: n.id, name: n.name, icon: n.icon, price: n.price, branch: n.branch })),
        };
      }
      case 'money': {
        if (!id) return { ok: false, error: 'Pick a player.' };
        const add = Number(params.add); const set = Number(params.set);
        let now;
        if (params.set != null && params.set !== '' && Number.isFinite(set)) now = wallet.setMoney(id, set);
        else if (Number.isFinite(add) && add) now = wallet.add(id, add);
        else return { ok: false, error: 'How much?' };
        push(id);
        return { ok: true, message: `${nameOf(id)} has $${now.toLocaleString()}`, log: `Run from Verity: set ${nameOf(id)}'s money to $${now}` };
      }
      case 'grant': {
        // any node of the tree (params.node), or a gun, a Verity type or an ability (params.gun / type / gear), and
        // everything on the way to it (the tree stays whole)
        const item = String(params.node || params.gear || params.type || params.gun || '');
        const n = TR.NODE[item];
        if (!id || !n || TR.isFree(item)) return { ok: false, error: params.node ? 'Pick a player and an upgrade.' : params.gear ? 'Pick a player and an ability.' : params.type ? 'Pick a player and a Verity type.' : 'Pick a player and a gun.' };
        const had = new Set(wallet.ownedIn(id, GID));
        const way = [...TR.ancestors(item).filter((x) => !TR.isFree(x)).reverse(), item];
        for (const x of way) wallet.grant(id, GID, x);
        // (a gun that's off right now stays usable for whoever staff give it to: the gun itself, or the gun an upgrade is for)
        const offGun = TR.offGunOf(item);
        if (offGun) wallet.gift(id, GID, offGun);
        if (params.equip && n.item) wallet.equip(id, GID, item, true);
        push(id);
        const more = way.filter((x) => x !== item && !had.has(x)).map((x) => TR.NODE[x].name);
        const name = n.item && n.item.kind !== 'type' ? `the ${n.name}` : n.name;
        return { ok: true, message: `${nameOf(id)} has ${name}${more.length ? ` (and ${more.length} on the way to it)` : ''}${params.equip && n.item ? ' (equipped)' : ''}`, log: `Run from Verity: gave ${nameOf(id)} ${name}${more.length ? ` (and on the way: ${more.join(', ')})` : ''}` };
      }
      case 'revoke': {
        // a node, and everything after it that they have (it needed this one)
        const item = String(params.node || params.gear || params.type || params.gun || '');
        const n = TR.NODE[item];
        if (!id || !n || TR.isFree(item)) return { ok: false, error: params.node ? 'Pick a player and an upgrade.' : params.gear ? 'Pick a player and an ability.' : 'Pick a player and a gun.' };
        const had = new Set(wallet.ownedIn(id, GID));
        const after = TR.descendants(item).filter((x) => had.has(x));
        for (const x of [item, ...after]) wallet.revoke(id, GID, x);
        push(id);
        const name = n.item && n.item.kind !== 'type' ? `the ${n.name}` : n.name;
        return { ok: true, message: `Took ${name} from ${nameOf(id)}${after.length ? ` (and the ${after.length} after it)` : ''}`, log: `Run from Verity: took ${name} from ${nameOf(id)}${after.length ? ` (and after it: ${after.map((x) => TR.NODE[x].name).join(', ')})` : ''}` };
      }
      case 'never': {
        // 🚫 never plays Verity (on: true / false; kept on their account, where they can't see it: neverVerity)
        if (!id) return { ok: false, error: 'Pick a player.' };
        const on = Boolean(params.on);
        wallet.setForced(id, GID, 'never', on ? 'yes' : null);
        return on
          ? { ok: true, message: `🚫 ${nameOf(id)} never plays Verity now (from their next round).`, log: `Run from Verity: ${nameOf(id)} never plays Verity` }
          : { ok: true, message: `${nameOf(id)} can play Verity again.`, log: `Run from Verity: ${nameOf(id)} can play Verity again` };
      }
      case 'obesity': {
        // 🍩 always Obesity when they play him (the panel's toggle for /alwaysobesity)
        if (!id) return { ok: false, error: 'Pick a player.' };
        const on = Boolean(params.on);
        wallet.setForced(id, GID, 'verity', on ? 'obesity' : null);
        return on
          ? { ok: true, message: `🍩 ${nameOf(id)} is Obesity every time they play Verity (from their next round).`, log: `Run from Verity: ${nameOf(id)} is always Obesity` }
          : { ok: true, message: `${nameOf(id)} picks their own Verity again (from their next round).`, log: `Run from Verity: ${nameOf(id)} picks their own Verity again` };
      }
      case 'missionReset':
      case 'missionDone':
      case 'missionSet':
        // 🎯 three new missions (no progress), one of theirs finished and paid, or a particular one given (./missions.js)
        return MI.staffCommand(cmd, params, ctx, nameOf);
      default:
        return { ok: false, error: 'Unknown command.' };
    }
  }

  constructor(ctx) {
    super(ctx);
    const s = this.settings;
    const now = Date.now();
    this.M = M;
    this.G = G;
    this.E = E; // (the Events' shared numbers: engine/events.js)
    this.LV = LV; this.VT = VT;
    this.FL = FL;
    this.PT = PT;
    this.OB = OB;
    this.FORM = FORM;
    this.PARCEL = PARCEL;
    this.GR = GR;
    this.TR = TR; // (the upgrade tree: engine/tree.js)
    this.WN = WN;
    this.seasonInit(ctx.players); // (the site's season as the round starts: it keeps it. ./season.js)
    this.gearInit(); // (the hiders' abilities: ./gear.js)
    this.diffName = DIFFICULTY[s.difficulty] ? s.difficulty : 'medium';
    this.diff = DIFFICULTY[this.diffName];
    // the round's Event (revealed in the countdown; a round started without one picks here)
    const nAll = ctx.players.length;
    if (ctx.preview && 'event' in ctx.preview) this.eventId = E.EVENTS[ctx.preview.event] ? ctx.preview.event : null;
    else {
      this.eventId = E.pickEvent(s.event || 'random', this.room.rfvLastEvent, Math.random, nAll);
      if (this.eventId) this.room.rfvLastEvent = this.eventId;
    }
    // (an Event that needs more players than are here, e.g. someone left in the countdown: a classic round, and why)
    this.eventWhy = (ctx.preview && ctx.preview.why) || (E.EVENTS[s.event] && !this.eventId ? E.whyNot(s.event, nAll) : null);
    if (this.eventId && !E.fits(this.eventId, nAll)) { this.eventWhy = E.whyNot(this.eventId, nAll); this.eventId = null; }
    this.event = this.eventId ? E.EVENTS[this.eventId] : null;
    // where (revealed in the countdown too)
    if (ctx.preview && LV.LEVELS[ctx.preview.level]) this.levelId = ctx.preview.level;
    else {
      this.levelId = LV.pickLevel(s.level || 'random', this.room.rfvLastLevel);
      this.room.rfvLastLevel = this.levelId;
    }
    this.levelInfo = LV.LEVELS[this.levelId];
    this.mild = s.jumpscares === 'mild';
    const all = ctx.players;
    const humans = all.filter((p) => !p.isBot);
    this.taskMode = humans.length >= 2; // (on your own, it's hold E, as it always was)
    // who's Verity: one for every three playing (two with five: VT.veritysFor); whoever the staff picked (if they're
    // here), then the setting, and a bot for each one still to fill (chooseVeritys)
    this.maxV = s.maxVeritys === '1' ? 1 : VT.MAX_VERITYS;
    let nV = VT.veritysFor(all.length, this.maxV, clamp(Math.round(num(Number(s.twoFrom), 5)), 2, 10));
    const nUsual = nV; // (how many of him the room would have had: his health below, with Infection's one)
    if (this.event && this.event.veritys === 1) nV = 1; // (Colossus, Hunting Season, Infection: only ever one of him to start: engine/events.js)
    const chosen = RunFromVerity.chooseVeritys(this.room, s, all, nV);
    if (this.eventId === 'doubletrouble') nV = this.extraVerity(chosen, all, nV); // (one more of him: a person from the hiders, or a bot: ./events.js)
    this.pickedVerity = chosen.picked;
    const hiders = all.filter((p) => !chosen.ids.includes(p.id));
    // the run: three floors with the elevator between them, or the classic round (engine/floors.js)
    this.plan = FL.planFor(this.event && this.event.floors === 'one' ? 'one' : s.floors); // (some Events are the one-floor round: engine/events.js floors)
    this.floorI = 0;
    this.floorId = this.plan[0];
    this.floor = FL.floorOf(this.floorId);
    this.ride = null; // the elevator on its way up: { at, until, from, to }
    this.rides = 0;
    // the level (the same level for every floor: its look and its rules)
    this.size = ['small', 'medium', 'large'].includes(s.size) ? s.size : RunFromVerity.sizeFor(hiders.length);
    this.breakersSet = clamp(Math.round(num(Number(s.breakers), 3)), 0, 6);
    this.vaultOn = (this.event && this.event.vault === 'always') || (s.vault !== false && !(this.event && this.event.vault === false)); // (Warzone: always, whatever the room says) // (Infection: none, engine/events.js. The one-floor round only: in a three-floor run the vault's always on floor 3)
    this.darkness = ['normal', 'dim', 'dark'].includes(s.lights) ? s.lights : 'normal';
    this.mapOpts = this.floorOpts(this.floor, hiders.length);
    this.eventSetup(); // (Lights Out makes it pitch dark: every floor)
    this.darkness = this.mapOpts.darkness;
    this.baseHp = this.maxHp;
    this.eventDiff = { ...this.diff }; // (the difficulty and the Event: each floor's level's rules go on top: useRules)
    this.useRules(this.floor.level || this.levelId);
    this.feed = [];
    this.seq = 0;
    this.ticks = 0;
    this.dirty = true;
    this.lastTickSent = 0;
    this.bots = new Map(); // a VerityBot for each Verity a bot plays (index → bot)
    this.hiderBots = new Map();
    this.setupFloor(this.mapOpts);
    const map = this.map;
    // time
    this.startedAt = now;
    this.floorTimes(now);
    // hiders
    // every round counts: three hits put him down, so there aren't many
    // (the carbine's ammo; every other gun gets the same damage's worth: see guns.js)
    const ammo = s.ammo === 'scarce' ? [Math.max(1, this.diff.ammo[0] - 1), Math.max(0, this.diff.ammo[1] - 2)] : s.ammo === 'plenty' ? [8, 8] : this.diff.ammo;
    this.carbineAmmo = ammo;
    const blocks = clamp(Math.round(num(Number(s.blocks), this.diff.blocks)), 0, 20);
    this.hiders = new Map();
    const room = map.hiderSpawn.room;
    const cells = [];
    for (let r = room.r0; r < room.r0 + room.h; r++) for (let c = room.c0; c < room.c0 + room.w; c++) cells.push([c, r]);
    this.startBlocks = blocks; // (what a hider brought in later starts with too: ./bringin.js)
    hiders.forEach((p, i) => {
      const [c, r] = cells[i % cells.length];
      const sp = M.spotIn(map, c, r, Math.random, 0.7);
      this.hiders.set(p.id, this.newHider(p, sp, now));
    });
    // everyone's gun (what they picked in the armory)
    for (const h of this.hiders.values()) this.arm(h, this.loadoutFor(h.id), true);
    // and their ability (the armory's other slot; a bot, one at random)
    for (const h of this.hiders.values()) this.giveGear(h, this.gearFor(h.id), true);
    // the Veritys. A bigger team: more of each to put down (a wound more for every hider past three each, so it's about
    // the same number of hits each however many there are and however many of him)
    this.maxHp = this.baseHp + Math.max(0, Math.round(this.hiders.size / (this.eventId === 'infection' ? nUsual : nV)) - 3) * G.WOUND; // (Infection: one to start, but no tougher than the room's usual number would each be: the ones he catches join him)
    const spawns = this.veritySpawns(nV);
    this.vs = spawns.map((sp, i) => this.makeVerity(i, chosen.ids[i] || null, sp, now));
    this.items = this.placeItems(hiders.length, s.ammo);
    this.placePresents(hiders.length); // (winter: ./season.js)
    this.placeParts(); // (floor 2's: never the first floor, but in case)
    // bots
    for (const v of this.vs) if (v.bot) this.botOf(v);
    this.hiderBots = new Map(hiders.filter((p) => p.isBot).map((p) => [p.id, new HiderBot(this, p.id, p.botDifficulty)]));
    this.eventWorld(true);
    this.missionsInit(all); // (everyone's three missions, and what counts toward them: ./missions.js)
  }

  /** A hider as the round starts them (sp: where). Also staff's 'bring in' for someone with no record yet (./bringin.js). */
  newHider(p, sp, now) {
    const ammo = this.carbineAmmo; const blocks = this.startBlocks;
    return {
      id: p.id, bot: Boolean(p.isBot), botLevel: p.botDifficulty, status: 'alive', connected: true, rode: 0,
      p: [round2(sp.x), 0, round2(sp.z)], r: [Math.random() * Math.PI * 2, 0], f: 0, tpSeq: 0, moveAt: now,
      gun: G.DEFAULT_GUN, ammo: ammo[0], reserve: ammo[1], reloadUntil: 0, shotAt: 0, tokens: 1, tokAt: now, orbitalAt: 0, blocks, water: 0,
      fear: 0, fearSent: 0, calmUntil: 0, terrorUntil: 0, invulnUntil: 0, screamAt: 0, revealedUntil: 0,
      anchor: { x: sp.x, z: sp.z, t: now + this.hideMs }, lingerWarned: false, holding: null, pingAt: 0,
      brain: null, reviving: null, // whose brain they're carrying; bringing someone back ({ id, progress, sentAt })
      tnt: 0, tntAt: 0, dazedUntil: 0, // dynamite they're carrying; when they last threw one; knocked silly by a blast
      blindUntil: 0, gear: GR.DEFAULT_GEAR, gs: null, // a flashbang's white; their ability, and how it is (./gear.js)
      up: this.upsFor(p.id), guns: {}, // their upgrades (engine/tree.js: bots none), and their guns with them on
      eatenAt: 0, escapedAt: 0, grabbedAt: 0, missAt: 0, revivedAt: 0,
      stats: { shots: 0, hits: 0, heads: 0, dmg: 0, knockdowns: 0, limbs: 0, blocks: 0, breakers: 0, fixes: 0, saves: 0, items: 0, ghosts: 0, revives: 0 },
    };
  }

  // -------------------------------------------------------------- the floors
  /**
   * A level's rules for him (engine/levels.js), on top of the difficulty and the Event: in tight tunnels and corridors
   * he has to squeeze his twenty-one feet through, and where machines, the buzz or thick carpet cover their footsteps,
   * he hears them less far off. The round's level on floors 1 and 3; the warehouse's on floor 2. (Each floor's own
   * squeeze goes on top of this: floorTimes.)
   */
  useRules(levelId) {
    if (this.eventId === 'glitch' && levelId !== 'glitch' && !this.tileRules) levelId = 'glitch'; // (The Glitch: none of its own; each piece's where he is: ./events.js glitchRules)
    const rules = this.levelRules = ((LV.LEVELS[levelId] || this.levelInfo).rules) || {};
    const d = this.diff = { ...this.eventDiff };
    d.crawl *= rules.squeeze || 1; d.lunge *= rules.squeeze || 1;
    d.hear *= rules.hear || 1;
    d.sight *= rules.sight || 1; d.dark *= rules.sight || 1; // (the bot's eyes: the warehouse's dark goes up to the roof)
    d.heal = Math.round(d.heal * (rules.heal || 1)); d.reset = Math.round(d.reset * (rules.reset || 1));
    d.think += rules.think || 0;
    this.levelDiff = { ...d };
  }

  /**
   * A floor's level (engine/floors.js, maze.js): the round's level (floor 2: the warehouse) and size, its breakers
   * (the elevator's, on floor 1; the exit's, in the classic round), the nuke vault (floor 3; or the classic round, if
   * the room has it on: a switch for each hider), and the elevator ('leave': it's the way on; 'arrive': they came up
   * in it; 'stuck': they came up in it, it broke down, and once they've fixed it it's the way on).
   */
  floorOpts(fl, hiders) {
    // (floor 2's warehouse is as big as fits the ones who rode up, when the room's size is Auto)
    const size = fl.id === 'parts' && !['small', 'medium', 'large'].includes(this.settings.size) ? RunFromVerity.sizeFor(hiders) : this.size;
    const o = { level: fl.level || this.levelId, size, breakers: fl.id === 'vault' || fl.id === 'parts' ? 0 : this.breakersSet, darkness: this.darkness };
    if (fl.lift) { o.lift = fl.lift; o.floor = fl.n; }
    if (this.settings.objects === 'off') o.objects = false; // (none lying about: a test room's: engine/objects.js)
    if (fl.id === 'vault' || (fl.id === 'exit' && this.vaultOn)) o.vault = Math.max(1, hiders); // (the nuke vault: a switch for each of them)
    return o;
  }

  /**
   * A floor's level, and everything on it that belongs to the floor (the round's first; or the next one up, built as
   * the elevator leaves: depart): a new seed, its breakers or its vault, and nothing left over from the one before
   * (blocks, broken walls, parcels, ghosts, the Lord's copies, dynamite, strikes). Not the people: they're placed after.
   */
  setupFloor(opts) {
    this.seed = Math.floor(Math.random() * 1e9);
    this.mapOpts = opts;
    this.breakersNeed = opts.breakers | 0;
    this.map = M.generate(this.seed, opts);
    const map = this.map;
    this.broken = { h: [], v: [], p: [] }; // walls (and pillars) gone: the Crumbling, orbital strikes
    this.lordKeep = null; // (the walls nothing brings down: this floor's)
    this.blocks = new Map(); // cell id → { c, r, by, at }
    this.blockRects = new Map(); // cell id → rect (for the maze's sight lines and paths)
    this.objSetup(); // (this floor's objects: ./objects.js)
    this.breakers = new Map(map.breakers.map((b, i) => [b.id, { ...b, task: i % 2 ? 'lever' : 'wires', progress: 0, done: false, sentAt: 0, sent: 0 }]));
    this.exitOpen = false;
    this.power = null;
    // the elevator (a three-floor run): its doors (open: the breakers powered it, or it's arrived), closing (everyone's
    // in: { at, until }), and who it's waiting for (sent to their browsers: wait)
    // (floor 2: jammed, till they pry its doors open: pry 0..1; called: someone's pressed its button { by, at })
    this.lift = map.lift ? { closing: null, wait: '', waitAt: 0, jammed: map.lift.mode === 'stuck', pry: 0, called: null } : null;
    this.repairSetup(); // (floor 2: the parts it needs, ./parts.js; put round the warehouse once the items are: placeParts)
    // the nuke vault: its switches (a job like a breaker's: the big switch, with more than one of you), and the button
    // (x, z: the button; dx, dz: the middle of its doorway. door: someone holding E on the door { by, at, sentAt };
    // press: the button held by enough of them at once { at })
    this.vault = map.vault ? { open: false, need: map.vault.switches.length, x: map.vault.bx, z: map.vault.bz, dx: map.vault.x, dz: map.vault.z, door: null, press: null, sent: '', sentAt: 0 } : null;
    this.vaultSw = new Map(map.vault ? map.vault.switches.map((b) => [b.id, { ...b, vault: true, task: 'lever', progress: 0, done: false, sentAt: 0 }]) : []);
    this.nuke = null; // { by, at, boom } once it's launched; then { …, done, dead, endAt } once it's gone off
    this.items = new Map();
    this.ghosts = new Map();
    this.flickers = []; // { x, z, rad, at, dark, until }
    this.blackout = null; // { at, until }
    this.strikes = new Map(); // orbital strikes on their way down: id → { id, by, x, z, at, spin }
    this.tnts = new Map(); // dynamite thrown, fizzing: id → { id, by, x, z, land, at }
    this.rockets = new Map(); // rockets in the air: id → { id, by, p, dir, t, far, at } (./rpg.js)
    this.formsInit(); // his parcels
    this.decoys = new Map(); // the Lord's: id → { id, x, z, yaw, path, wanderAt }
    this.decoysDirty = false;
    this.fake = null; this.rumble = null; this.eventAt = {}; // (the Event's goings-on start again: eventStart)
    this.hSent = null; this.hFullAt = 0; // (what the browsers have been sent about the hiders: sendTick)
  }

  /**
   * This floor's clock: they hide (floor 3: a short while, as they come out of the elevator), then he hunts. And his
   * speed on it (the floor's rules, on top of the level's: engine/floors.js).
   */
  floorTimes(now) {
    const s = this.settings; const fl = this.floor;
    if (this.levelDiff) {
      const sq = (fl.rules && fl.rules.squeeze) || 1;
      this.diff.crawl = this.levelDiff.crawl * sq; this.diff.lunge = this.levelDiff.lunge * sq;
    }
    const hide = clamp(num(Number(s.hideTime), 30), 3, 600);
    this.hideMs = (fl.hide != null ? Math.min(fl.hide, hide) : hide) * 1000;
    this.huntMs = Math.round(clamp(num(Number(s.minutes), 7), 0.5, 120) * 60_000 * (fl.time || 1));
    this.huntAt = now + this.hideMs;
    this.endsAt = this.huntAt + this.huntMs;
    this.phase = 'hide'; // then 'hunt' (and 'ride': the elevator on its way up)
    this.finalOn = false;
    this.finalPingAt = 0;
    this.overtime = null; // (floor 1's clock ran out and the elevator came anyway: liftOvertime)
  }

  /** The cell the elevator's car is in, or the one in front of its doors (nothing's put there). */
  carCell(c, r) {
    const L = this.map.lift;
    return Boolean(L) && ((c === L.c && r === L.r) || (c === L.fc && r === L.fr));
  }

  /** Is the way on the elevator (floor 1)? */
  liftExit() { return Boolean(this.map.exit && this.map.exit.lift); }

  /** Is this one of him in the elevator, or with his head in its doorway (its doors won't close on him)? */
  vInCar(v) {
    if (['gone', 'nuked', 'held'].includes(v.state)) return false;
    if (M.inCar(this.map, v.x, v.z, -0.6)) return true;
    if (v.state === 'box' || v.form === 'ball' || v.disguise) return false;
    const hd = this.headOf(v);
    return M.inCar(this.map, hd[0], hd[2], 0);
  }

  /**
   * Why the elevator can't go yet, or null if it can: everyone still in it who's here (connected, or a bot) has to be
   * inside, nobody pinned or being eaten, and none of him in the car. ('out': someone's still outside; 'grabbed';
   * 'him'.) Anyone whose connection dropped comes along anyway.
   */
  liftWait() {
    const map = this.map;
    const here = [...this.hiders.values()].filter((h) => (h.status === 'alive' || h.status === 'grabbed') && (h.connected || h.bot));
    if (!here.length) return 'nobody';
    if (here.some((h) => h.status === 'grabbed')) return 'grabbed';
    if (here.some((h) => !M.inCar(map, h.p[0], h.p[2]))) return 'out';
    if (this.vs.some((v) => this.vInCar(v))) return 'him';
    return null;
  }

  /**
   * Every tick while the elevator works (floor 1: powered; floor 2: fixed): once everyone's in (and on floor 2,
   * someone's pressed its button), its doors close (FL.LIFT.close ms: anyone stepping out, being grabbed, or him
   * getting in, and they open again), and then it goes. The ones inside are told what it's waiting for.
   */
  liftCheck(now) {
    const L = this.lift;
    if (!L || !this.map.lift.open || this.ride || this.finished) return;
    let why = this.liftWait();
    if (!why && this.floor.button && !L.called) why = 'button'; // (floor 2: everyone's in, and someone has to press it)
    if (!why) {
      if (!L.closing) {
        L.closing = { at: now, until: now + FL.LIFT.close };
        this.emit('lift', { closing: true, at: now, until: L.closing.until });
        this.addFeed('🛗', 'The elevator doors are closing');
      } else if (now >= L.closing.until) { this.depart(now); return; }
    } else if (L.closing) {
      L.closing = null;
      this.emit('lift', { closing: false, why });
    }
    // (who's in, and what it's waiting for: for the HUD of everyone hiding)
    const inside = [...this.hiders.values()].filter((h) => h.status === 'alive' && M.inCar(this.map, h.p[0], h.p[2])).map((h) => h.id);
    const key = `${why || 'go'}|${inside.join()}`;
    if (key !== L.wait || now - L.waitAt > 3000) {
      L.wait = key; L.waitAt = now;
      this.emit('liftWait', { why: why || null, inside, closing: Boolean(L.closing) });
    }
  }

  /**
   * The doors shut and it goes up. Anyone dead now is one of him on the floors above (convert); everyone in it rides
   * (with whatever they're carrying), and keeps their place in the car. The next floor's level is made now, and sent,
   * so everyone's browser builds it during the ride (FL.LIFT.ride ms); then the doors open on it (arrive).
   */
  depart(now) {
    const fromLift = { ...this.map.lift };
    const fromN = this.floor.n;
    M.shutLift(this.map);
    const riders = [...this.hiders.values()].filter((h) => h.status === 'alive');
    const dead = [...this.hiders.values()].filter((h) => h.status === 'eaten');
    const places = new Map(riders.map((h) => [h.id, { x: h.p[0], z: h.p[2], yaw: h.r[0], in: M.inCar(this.map, h.p[0], h.p[2], 0) }]));
    for (const h of this.hiders.values()) { this.stopHold(h, false); this.stopRevive(h); h.part = null; } // (what they were carrying, floor 2's: it stays)
    this.flashes.clear(); this.lightsUp = null; this.found = null; this.hackedBy = null; // (the laptop's work, a flashbang in the air: this floor's)
    // up a floor (engine/floors.js RUN: floor 1, the warehouse, floor 3)
    this.floorI = Math.min(this.floorI + 1, this.plan.length - 1);
    this.floorId = this.plan[this.floorI];
    this.floor = FL.floorOf(this.floorId);
    this.rides++;
    this.setupFloor(this.floorOpts(this.floor, riders.length));
    // (to floor 2 it breaks down on the way: a longer ride, and it's stuck when it gets there)
    const stuck = this.floor.lift === 'stuck';
    this.ride = { at: now, until: now + (stuck ? FL.LIFT.stuck : FL.LIFT.ride), from: fromN, to: this.floor.n, ...(stuck ? { stuck: true } : {}) };
    this.useRules(this.floor.level || this.levelId);
    this.floorTimes(this.ride.until + FL.LIFT.open);
    this.phase = 'ride';
    const to = this.map.lift;
    // the riders: the same place in the car, on the floor they're going to (or anywhere in it: a dropped connection)
    for (const h of riders) {
      const at = places.get(h.id);
      let p;
      if (at.in) p = M.liftCarry(fromLift, to, at.x, at.z, at.yaw);
      else { const sp = M.spotIn(this.map, to.c, to.r, Math.random, 0.7); p = { x: sp.x, z: sp.z, yaw: to.yaw + Math.PI }; }
      h.p = [round2(p.x), 0, round2(p.z)];
      h.r = [Math.round(p.yaw * 1000) / 1000, h.r[1] || 0];
      h.tpSeq++;
      h.rode++;
      h.knock = null; h.dazedUntil = 0; h.knockedUntil = 0; h.terrorUntil = 0; h.swatSafe = 0; h.getUp = null;
      h.brain = null; // (brains don't go up: theirs are his for good)
      h.invulnUntil = this.huntAt + 2000;
      h.fear = Math.max(0, h.fear - 30);
      h.anchor = { x: h.p[0], z: h.p[2], t: this.huntAt }; h.lingerWarned = false;
      h.moveAt = now;
      h.blindUntil = 0;
      this.gearFloor(h); // (a new shield, the laptop and invisibility back; flashbangs left come up too: ./gear.js)
      if (FL.BALANCE.resupply) { const [a, r] = G.startAmmo(h.gun, this.carbineAmmo, this.gunFor(h).mag); h.ammo = Math.max(h.ammo, a); h.reserve = Math.max(h.reserve, this.spareOf(h, h.gun, r)); h.reloadUntil = 0; } // (a box of it in the car)
    }
    // the dead: one of him from now on
    // (except anyone staff set to never play him: they stay out, watching)
    for (const h of dead) if (!h.bot && RunFromVerity.neverVerity(this.room, h.id)) { h.brain = null; h.reviving = null; this.brainGone(h.id); }
    // (and never more than two of him, or one with "Always one": anyone past that stays out, watching)
    let room = (this.maxV || VT.MAX_VERITYS) - this.vs.filter((v) => !v.left).length;
    const cut = (h) => { h.brain = null; h.reviving = null; this.brainGone(h.id); return false; };
    const turned = dead.filter((h) => h.bot || !RunFromVerity.neverVerity(this.room, h.id)).filter((h) => (room-- > 0 ? true : cut(h))).map((h) => this.convert(h, now, fromN));
    // every one of him: in one piece, far from the elevator, counting till they come out of it (health worked out again
    // for the ones who rode up)
    this.maxHp = this.floorHp(riders.length);
    const spawns = this.veritySpawns(this.vs.length);
    this.vs.forEach((v, k) => this.freshVerity(v, spawns[k] || spawns[0], now));
    this.items = this.placeItems(riders.length, this.settings.ammo);
    this.placePresents(riders.length); // (winter: ./season.js)
    this.placeParts(); // (floor 2: the parts the elevator needs, out in the warehouse)
    // bots: new ones, for the new floor (everything they knew was about the last)
    this.bots.clear();
    for (const v of this.vs) if (v.bot) this.botOf(v);
    this.hiderBots = new Map(riders.filter((h) => h.bot && this.player(h.id)).map((h) => [h.id, new HiderBot(this, h.id, h.botLevel)]));
    this.eventWorld(false);
    const names = turned.map((v) => this.vName(v));
    this.emit('lift', { ride: true, at: now, until: this.ride.until, from: fromN, to: this.floor.n, ...(stuck ? { stuck: true } : {}), riders: riders.map((h) => h.id), turned: turned.map((v) => ({ vi: v.i, was: v.was })) });
    this.announce(`🛗 The doors close, and the elevator goes up with ${riders.length === 1 ? this.nameOf(riders[0].id) : `${riders.length} of you`}.`);
    if (turned.length) this.announce(`🫥 ${turned.map((v) => this.nameOf(v.was)).join(', ')} didn't make it, and ${turned.length === 1 ? "isn't" : "aren't"} one of you any more: ${turned.length === 1 ? 'one of him' : 'more of him'} on the floors above.`);
    this.addFeed('🛗', `The elevator left floor ${fromN}${names.length ? ` (${names.length} more of him)` : ''}`);
    this.dirty = true;
    this.sync();
  }

  /**
   * Each Verity's health on a floor after the first: a wound more for every hider past three each (as at the start);
   * and when there are more of him than of them (the ones he ate came up too), each goes down sooner, in proportion
   * (never less than one wound). FL.BALANCE.outnumbered: whether that second part's on (balance: see the sims).
   */
  floorHp(riders) {
    const n = this.vs.length;
    let hp = this.baseHp + Math.max(0, Math.round(riders / n) - 3) * G.WOUND;
    if (FL.BALANCE.outnumbered && riders < n) hp = Math.max(G.WOUND, Math.round((this.baseHp * riders) / n / G.WOUND) * G.WOUND);
    return hp;
  }

  /** Dead when the elevator left floor n: one of him from now on (a person plays him; a room bot's a bot Verity). */
  convert(h, now, n) {
    const p = this.player(h.id);
    const person = !h.bot && p && !p.isBot;
    h.status = 'verity';
    h.turnedAt = now;
    h.turnedOn = n; // (the floor they were eaten on)
    h.brain = null; h.reviving = null;
    this.brainGone(h.id);
    this.hiderBots.delete(h.id);
    const v = this.makeVerity(this.vs.length, person ? h.id : null, { x: 0, z: 0 }, now);
    v.was = h.id; // (who this one was)
    v.turnedAt = now;
    if (person && !h.connected) v.bot = true; // (a bot drives him till they're back)
    this.vs.push(v);
    h.vi = v.i;
    return v;
  }

  /** A new floor: him in one piece again, somewhere far from them, counting (as at the start of a round). */
  freshVerity(v, sp, now) {
    Object.assign(v, {
      x: round2(sp.x), z: round2(sp.z), yaw: Math.random() * Math.PI * 2, pitch: 0, state: 'held', until: this.huntAt, hp: this.maxHp,
      backAt: 0, options: null, pick: null, held: [], victim: null, breaking: null, noclipTo: null, disguise: null,
      lungeUntil: 0, flinchUntil: 0, rageUntil: 0, lastHitAt: 0, grabCd: 0, attackAt: 0, form: 'big', shift: null, box: null, boxAt: 0, wallAt: null, moveAt: now,
      stunUntil: 0, blindUntil: 0,
    });
    if (v.was && v.turnedAt === now) v.until = this.huntAt + (this.floor.late || 0); // (just turned: they take the stairs)
    this.weakCheck(v, true);
    for (const L of v.limbs) { L.hp = G.LIMB.hp; L.deadUntil = 0; }
    v.cds = Object.fromEntries(Object.keys(ABILITY).map((k) => [k, 0]));
    v.cds.blackout = this.huntAt + ABILITY.blackout.first * 1000 * this.diff.cd;
    if (ABILITY.sabotage.first) v.cds.sabotage = this.huntAt + ABILITY.sabotage.first * 1000;
    v.tpSeq++;
    if (v.id && !v.bot) this.emit('cds', { cds: v.cds, vi: v.i }, v.id);
  }

  /**
   * Floor 1's clock has run out: the elevator comes for them anyway (its doors open, breakers or not), and waits
   * FL.LIFT.over ms more for everyone still alive to get in; after that, the run ends here (whoever's alive survived).
   * Floor 2's, with the elevator working: the same minute (it goes once they're all in, whether or not anyone's
   * pressed its button); not working, and the run ends there (tick).
   */
  liftOvertime(now) {
    this.overtime = now;
    this.endsAt = now + FL.LIFT.over;
    const fixed = this.floor.over === 'fixed'; // (floor 2: it only gets here working; and it'll go once they're in, button or not)
    if (!this.exitOpen) this.openExit(now, true);
    if (this.floor.button && this.lift && !this.lift.called) this.lift.called = { by: null, at: now };
    this.emit('overtime', { until: this.endsAt, ...(fixed ? { fixed: true } : {}) });
    this.announce(fixed ? `⏳ Time's up, but the elevator waits ${Math.round(FL.LIFT.over / 1000)} seconds more. Get in, all of you: it goes as soon as you're all inside.`
      : `⏳ Time's up, but the elevator came for you anyway. Get in, all of you: it waits ${Math.round(FL.LIFT.over / 1000)} seconds more.`);
    this.sync();
  }

  /** It's arrived: the doors open on the new floor, and they've a moment to get out before he comes. */
  arrive(now) {
    this.ride = null;
    const fl = this.floor;
    const stuck = Boolean(this.lift && this.lift.jammed); // (floor 2: it's broken down, and its doors are jammed)
    if (!stuck) M.openLift(this.map);
    this.phase = 'hide';
    // (where the ride put them is where they are: a browser's first move from somewhere else is too far, not a ride's
    // worth of walking)
    for (const h of this.hiders.values()) h.moveAt = now;
    this.emit('lift', { arrive: true, floor: fl.n, at: now, ...(stuck ? { stuck: true } : {}) });
    const comes = this.vs.length > 2 ? `all ${this.vs.length} of him come` : this.vs.length > 1 ? 'both of him come' : 'he comes';
    if (stuck) {
      const left = this.repairLeft();
      this.announce(`🛗 It's broken down, and stuck: ${fl.title}, ${LV.LEVELS.warehouse.name.toLowerCase()}. The doors are jammed: hold E on them to pry them open (it's quicker with more of you). Then it needs ${left.length ? `${left.length} part${left.length === 1 ? '' : 's'} from out there (${left.map((id) => PT.PARTS[id].name.toLowerCase()).join(', ')}): carry each one back and fit it in the panel at the back of the car` : 'nothing else'}, then everyone in, and press its button. You have ${Math.round((this.huntAt - now) / 1000)} seconds before ${comes}.`);
    } else this.announce(`🛗 ${fl.title}. ${fl.goal} You have ${Math.round((this.huntAt - now) / 1000)} seconds before ${comes}.`);
    this.repathBots();
    for (const hb of this.hiderBots.values()) hb.path = null;
    this.missionFloor(); // (one-floor mission goals start again: ./missions.js)
    this.dirty = true;
    this.sync();
  }

  /**
   * Staff: the elevator goes up now, with everyone alive (wherever they are: they're carried into it). Nothing if this
   * is the last floor.
   */
  skipFloor(now) {
    if (this.floorI >= this.plan.length - 1 || this.ride || !this.map.lift) return false;
    M.openLift(this.map);
    for (const h of this.hiders.values()) if (h.status === 'grabbed') { h.status = 'alive'; for (const v of this.vs) if (v.victim === h.id) { v.state = 'hunt'; v.victim = null; } }
    this.depart(now);
    return true;
  }

  // -------------------------------------------------------------------- setup
  /**
   * One of the round's Veritys (i: which, 0 first; id: who plays him, null for a bot). Everything about him is his own:
   * where he is, what he's doing, his health and limbs, the brains in him, his cooldowns (some shared: ABILITY.team).
   */
  makeVerity(i, id, sp, now) {
    const v = {
      i, id, x: round2(sp.x), z: round2(sp.z), yaw: Math.random() * Math.PI * 2, pitch: 0, f: 0, type: this.typeFor(id),
      state: 'held', until: this.huntAt, hp: this.maxHp, backAt: 0, options: null, pick: null, brains: 0, downs: 0,
      held: [], // whose brains are in him (they spill out when he's put down)
      limbs: G.LIMB.names.map(() => ({ hp: G.LIMB.hp, deadUntil: 0 })), // left arm, right arm, left leg, right leg
      lungeUntil: 0, flinchUntil: 0, rageUntil: 0, lastHitAt: 0, grabCd: 0, attackAt: 0, tauntAt: 0,
      stunUntil: 0, blindUntil: 0, // (a riot shield broke on him; a flashbang: ./gear.js)
      victim: null, breaking: null, noclipTo: null, tpSeq: 0, moveAt: now, frozen: false, bot: !id, left: false,
      form: 'big', shift: null, box: null, boxAt: 0, // his ball or his true form; changing; the parcel he's in (forms.js)
      disguise: null, stepAt: 0, // Falsity: who he looks like { as, until }; when he last moved (for how he walks, disguised)
      cds: Object.fromEntries(Object.keys(ABILITY).map((k) => [k, 0])),
      up: id ? this.upsFor(id, true) : this.botUps('verity'), // (his upgrades: engine/tree.js; a bot's none, but in the sims)
    };
    v.forced = Boolean(id && this.room.manager && this.room.manager.wallet && this.room.manager.wallet.forced(id, 'runfromverity', 'verity'));
    v.cds.blackout = this.huntAt + ABILITY.blackout.first * 1000 * this.diff.cd;
    if (ABILITY.sabotage.first) v.cds.sabotage = this.huntAt + ABILITY.sabotage.first * 1000;
    return v;
  }

  /**
   * Which Verity someone plays: what staff have made them always be (a hidden command), else what they picked in the
   * armory (if it's theirs); a bot, what the setting says.
   */
  typeFor(id) {
    if (!id) {
      const want = this.settings.botType;
      return VT.BOT_TYPES.includes(want) ? want : pick(VT.BOT_TYPES);
    }
    const p = this.player(id);
    const wallet = this.room.manager && this.room.manager.wallet;
    if (!p || !wallet) return VT.DEFAULT_TYPE;
    const forced = wallet.forced(id, 'runfromverity', 'verity'); // (staff: /alwaysobesity)
    if (forced && VT.VTYPES[forced]) return forced;
    const want = wallet.equipped(id, 'runfromverity', 'verity');
    return want && VT.VTYPES[want] && wallet.owns(id, 'runfromverity', want, p.staff) ? want : VT.DEFAULT_TYPE;
  }

  /**
   * Where the Veritys start: the first where the level puts him (well away from where they start), the rest as far
   * from them as he is, and well apart from each other.
   */
  veritySpawns(n) {
    const map = this.map;
    const out = [map.veritySpawn];
    if (n < 2) return out;
    const far = map.distFromStart[map.veritySpawn.r * map.cols + map.veritySpawn.c] || 0;
    const cands = [];
    for (let r = 0; r < map.rows; r++) {
      for (let c = 0; c < map.cols; c++) {
        const d = map.distFromStart[r * map.cols + c];
        if (!(d >= Math.max(3, far * 0.6)) || (map.vault && map.vault.c === c && map.vault.r === r) || this.carCell(c, r)) continue;
        if (map.lift && map.lift.mode !== 'leave' && Math.hypot(M.center(c) - map.lift.cx, M.center(r) - map.lift.cz) < map.W / 3) continue; // (the elevator they came up in: far from it as the crow flies too)
        if (M.blocked(map, M.center(c), M.center(r), M.VERITY_R + 0.1)) continue;
        cands.push({ x: M.center(c), z: M.center(r), c, r, s: d + Math.random() * 3 });
      }
    }
    cands.sort((a, b) => b.s - a.s);
    for (let gap = map.W / 3; out.length < n && gap > 1; gap *= 0.7) {
      for (const p of cands) {
        if (out.length >= n) break;
        if (out.every((o) => Math.hypot(o.x - p.x, o.z - p.z) > gap)) out.push(p);
      }
    }
    while (out.length < n) out.push(map.veritySpawn);
    return out;
  }

  /** The VerityBot driving this Verity (made the first time it's needed: a bot plays him, or his player dropped). */
  botOf(v) {
    let b = this.bots.get(v.i);
    if (!b) { b = new VerityBot(this, v); this.bots.set(v.i, b); }
    return b;
  }

  /** Every VerityBot works its way again (the level changed: walls down, a block, a parcel). */
  repathBots() { for (const b of this.bots.values()) b.repath(); }

  /**
   * Helper computers (core/Helping.js): which side someone's on, so a hider's view never goes to a computer playing
   * him, or the other way round. Someone eaten before the elevator left is one of him from then on.
   */
  helpTeam(playerId) {
    if (this.verityOf(playerId)) return 'verity';
    const h = this.hiders.get(playerId);
    return h && h.status !== 'verity' ? 'hider' : null;
  }

  /** The Verity this person plays (and is still playing), or null. */
  verityOf(playerId) {
    return (playerId && this.vs.find((v) => v.id === playerId && !v.left)) || null;
  }

  /** The nearest Verity to (x, z) that `ok` lets through (default: any), and how far: { v, d }. */
  nearestV(x, z, ok = null) {
    let best = null; let bd = Infinity;
    for (const v of this.vs) {
      if (ok && !ok(v)) continue;
      const d = Math.hypot(v.x - x, v.z - z);
      if (d < bd) { bd = d; best = v; }
    }
    return { v: best, d: bd };
  }

  /** What this Verity's type does (vtypes.js). */
  vtype(v) { // (Colossus: walls come down as he walks, like the Lord: ./events.js. Baby Verity: what the Event sets of his size, speed and health is the Event's, not his: VT.plainBody)
    const T = VT.typeOf(v.type); const sets = T.scale && (v.tiny || v.giant ? ['size', 'speed', 'health'] : VT.EVENT_BODY[this.eventId]);
    const B = sets ? (v.bT && v.bT.id === T.id && v.bT.ev === this.eventId ? v.bT.t : (v.bT = { id: T.id, ev: this.eventId, t: VT.plainBody(T, sets) }).t) : T;
    return v.giant ? (v.gT || (v.gT = { ...B, walls: true })) : B;
  }
  /** How wide he is to walk, at his size (Baby Verity, Hunting Season's, Infection's small ones: narrower): VT.vRad. */
  vRad(v) { return VT.vRad(this.sizeOf(v), M.VERITY_R); }
  /** His abilities' numbers (for the bots: bots.js). */
  get ABILITY() { return ABILITY; }

  /** How he's called in the feed and the chat: his type's name (and which, if two of them are the same type). */
  vName(v) {
    if (v.small && v.was) return `small ${this.nameOf(v.was)}`; // (Infection: one of them, turned)
    const t = this.vtype(v);
    const same = this.vs.filter((o) => o.type === v.type);
    return same.length > 1 ? `${t.name} ${same.indexOf(v) + 1}` : t.name;
  }

  /** His crawl and his lunge (m/s), for his type. */
  crawlOf(v) { return this.diff.crawl * this.typeSpeed(v) * TR.mulOf(v.up, 'v.crawl') * (v.small ? E.INFECT.speed : 1) * this.squeezeOf(v); } // (Infection's small ones: slower)
  /**
   * Baby Verity in a tight level: the level's (and the floor's) squeeze is twenty-one feet of him in a narrow tunnel; at
   * his size it slows him only that much of it (× his crawl and lunge, undoing the rest of what's in this.diff). The Glitch: each piece's own, as ever.
   */
  squeezeOf(v) {
    const k = this.vtype(v).scale;
    if (!k || k >= 1 || this.eventId === 'glitch') return 1;
    const sq = ((this.levelRules && this.levelRules.squeeze) || 1) * ((this.floor && this.floor.rules && this.floor.rules.squeeze) || 1);
    return sq < 1 ? (1 - (1 - sq) * k) / sq : 1;
  }
  /** × his type's speed (Cruelty's upgraded: engine/tree.js). */
  typeSpeed(v) { return (this.vtype(v).speed || 1) * TR.mulOf(v.up, `type.${v.type}.speed`); }

  /** His ball's speed (m/s): × his crawl (FORM.speed), and his upgrades. */
  ballOf(v) { return this.crawlOf(v) * FORM.speed * TR.mulOf(v.up, 'v.ball'); }

  /**
   * Someone's upgrades for this round (engine/tree.js: { stat: amount }): everything they own (staff: every node). Bots
   * never get any. Bought mid-round, they count from the next round.
   */
  upsFor(id, seeker = false) {
    const p = id ? this.player(id) : null;
    if (p && p.isBot) return this.botUps(seeker ? 'verity' : 'hiders');
    const wallet = this.room.manager && this.room.manager.wallet;
    if (!p || p.isBot || !wallet || typeof wallet.ownedIn !== 'function') return {};
    return { ...TR.effectsOf(p.staff ? 'all' : wallet.ownedIn(id, 'runfromverity')), ...(seeker ? {} : this.kitUps(id)) };
  }

  /**
   * The parts someone's fitted in the Gunsmith, as upgrade effects ('gun.<id>.kit': engine/attachments.js; tree.js
   * gunWith puts them on the gun): only parts they own that fit (staff own them all). Bots: none.
   */
  kitUps(id) {
    const p = id ? this.player(id) : null;
    const wallet = this.room.manager && this.room.manager.wallet;
    if (!p || p.isBot || !wallet || typeof wallet.attachments !== 'function') return {};
    return AT.kitsFx(wallet.attachments(id, 'runfromverity'), (item) => wallet.owns(id, 'runfromverity', item, Boolean(p.staff)));
  }

  /**
   * They changed a gun's parts in the Gunsmith mid-round: while they're hiding at the start (like swapping guns) it's
   * on the gun at once (loaded afresh: a bigger magazine starts full); after that, from their next round. Returns
   * 'now' | 'later' (null: not hiding in this round).
   */
  onKit(playerId, gun) {
    const h = this.hiders.get(playerId);
    if (!h || h.bot) return null;
    if (this.phase !== 'hide' || this.floorI > 0 || h.status !== 'alive') return 'later';
    const up = {};
    for (const [k, v] of Object.entries(h.up || {})) if (!/^gun\.[a-z]+\.kit$/.test(k)) up[k] = v;
    h.up = { ...up, ...this.kitUps(playerId) }; h.guns = {};
    if (gun === h.gun) this.arm(h, h.gun); else this.emit('mine', this.mine(h), h.id);
    this.dirty = true;
    this.sync(h.id);
    return 'now';
  }

  /**
   * A bot's upgrades: none, as ever in real rooms. The balance sims (handoff/rfv-sims.js) hand the bot hiders, the bot
   * Veritys or both every one of them (settings.botUps: 'hiders', 'verity', 'both'; not a setting anyone can pick).
   */
  botUps(side) {
    const b = this.settings.botUps;
    return b === 'both' || b === side ? TR.effectsOf('all') : {};
  }

  /** A hider's gun (theirs, or id), with their upgrades on it: magazine, reload, kick, sights, how loud (engine/tree.js). */
  gunFor(h, id = h.gun) {
    const g = G.gunOf(id);
    if (!h.up || !Object.keys(h.up).length) return g;
    return (h.guns ||= {})[g.id] || (h.guns[g.id] = TR.gunWith(g, h.up));
  }

  lungeOf(v) { return this.diff.lunge * this.typeSpeed(v) * TR.mulOf(v.up, 'v.lunge') * (v.small ? E.INFECT.speed : 1) * this.squeezeOf(v); }

  /** The gun someone brings: what they picked in the armory (if it's theirs), or the carbine. */
  loadoutFor(id) {
    const p = this.player(id);
    const wallet = this.room.manager && this.room.manager.wallet;
    if (!p || p.isBot || !wallet) return G.DEFAULT_GUN;
    const want = wallet.equipped(id, 'runfromverity');
    return want && G.GUNS[want] && wallet.owns(id, 'runfromverity', want, p.staff) && RunFromVerity.gunOk(wallet, id, want, p.staff) ? want : G.DEFAULT_GUN;
  }

  /** Can they carry this gun? Not one that's off right now (being reworked), unless they're staff or staff gave it to them. */
  static gunOk(wallet, id, gun, staff = false) { return !G.gunOff(gun) || Boolean(staff) || Boolean(wallet && wallet.gifted(id, 'runfromverity', gun)); }

  /** Spare rounds someone starts with: more with an ammo pouch (engine/tree.js), never past what they can carry. */
  spareOf(h, gun, r) {
    const m = TR.mulOf(h.up, 'guns.spare');
    return m === 1 || !(r > 0) ? r : Math.min(G.maxReserve(gun), Math.round(r * m));
  }

  /** Hand someone a gun, loaded with this round's ammo for it. */
  arm(h, id, quiet = false) {
    const g = this.gunFor(h, id);
    const [a, r0] = G.startAmmo(g.id, this.carbineAmmo, g.mag);
    const r = this.spareOf(h, g.id, r0);
    h.gun = g.id;
    h.ammo = Number.isFinite(a) ? a : 1; // (the cannon doesn't use any)
    h.reserve = this.gearIs(h, 'excess') ? Math.round(r * this.gearDef(h, 'excess').start) : r; // (Bullet Excess: fewer to start with, if it costs that: ./gear.js)
    h.reloadUntil = 0; h.shotAt = 0; h.tokens = 1; h.orbitalAt = 0;
    if (quiet) return;
    this.dirty = true;
    this.emit('armed', { id: h.id, gun: h.gun });
    if (!h.bot) this.emit('mine', this.mine(h), h.id);
  }

  /**
   * They picked something in the armory (core/Wallet.js) mid-round: a gun (while they're hiding, it's theirs now), or
   * which Verity they are (while he counts, he's that one now).
   */
  onEquip(playerId, gunId) {
    if (gunId === TR.HAT || gunId === TR.NO_HAT) { this.hatEquip(playerId); return; } // (the Christmas hat: ./season.js)
    if (GR.GEAR[gunId]) {
      // an ability: theirs now while they're hiding at the start (after that, it's what they bring next round)
      const h = this.hiders.get(playerId);
      if (!h || h.status !== 'alive' || h.gear === gunId) return;
      if (this.phase !== 'hide' || this.floorI > 0) { this.emit('nope', { text: "You'll have it next round (you can only change your ability while you're hiding at the start)." }, h.id); return; }
      this.giveGear(h, gunId);
      return;
    }
    if (VT.VTYPES[gunId]) {
      const v = this.verityOf(playerId);
      if (!v || v.type === gunId) return;
      if (this.phase !== 'hide') { this.emit('nope', { text: "You'll be that one next round (you can only change while you count)." }, playerId); return; }
      this.setType(v, gunId);
      return;
    }
    const h = this.hiders.get(playerId);
    if (!h || h.status !== 'alive' || !G.GUNS[gunId] || h.gun === gunId) return;
    if (this.eventId === 'roulette' || this.eventId === 'warzone') return; // (Warzone: everyone starts with the carbine)
    if (this.phase !== 'hide' || this.floorI > 0) { this.emit('nope', { text: "You'll have it next round (you can only swap guns while you're hiding at the start)." }, h.id); return; }
    this.arm(h, gunId);
  }

  /**
   * He's another type now (picked while he counts, or the staff): whatever his old one was doing stops (a disguise, the
   * Lord's decoys), and everyone's told.
   */
  setType(v, type, by = null) {
    if (!VT.VTYPES[type]) return false;
    const now = Date.now();
    if (v.disguise) this.undisguise(v, now, 'quiet');
    if (v.type === 'lord' && type !== 'lord' && this.decoys.size) this.clearDecoys(now);
    v.type = type;
    v.cds.disguise = 0; v.cds.decoys = 0; v.cds.jump = 0;
    if (v.form === 'big' && v.state === 'hunt') this.roomFor(v); // (a wider one: room for him where he is)
    this.emit('vtype', { vi: v.i, type }); // (never who did it: players aren't told about staff tools)
    if (v.id && !v.bot) this.emit('cds', { cds: v.cds, vi: v.i }, v.id);
    this.dirty = true;
    this.sync();
    return true;
  }

  placeItems(n, ammoSetting) {
    const map = this.map;
    const items = new Map();
    const mul = ammoSetting === 'scarce' ? 0.6 : ammoSetting === 'plenty' ? 1.6 : 1;
    const want = [
      ['ammo', Math.round((2 + n) * mul)], ['water', 2 + n], ['battery', 2 + n], ['blocks', 1 + Math.ceil(n * 0.75)],
      ['tnt', clamp(Math.round(n * 1.2), 2, 12)], // (one or so each, if they find them)
    ];
    const taken = new Set([...(map.exit ? [map.exit.r * map.cols + map.exit.c] : []), ...(this.vs || [map.veritySpawn]).map((v) => M.cellOf(v.z) * map.cols + M.cellOf(v.x))]);
    if (map.lift) taken.add(map.lift.r * map.cols + map.lift.c).add(map.lift.fr * map.cols + map.lift.fc); // (not in the elevator, or in its way)
    for (const b of map.breakers) taken.add(b.r * map.cols + b.c);
    const cells = [];
    for (let r = 0; r < map.rows; r++) for (let c = 0; c < map.cols; c++) if (map.distFromStart[r * map.cols + c] >= 2 && !taken.has(r * map.cols + c)) cells.push([c, r]);
    for (let i = cells.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [cells[i], cells[j]] = [cells[j], cells[i]]; }
    let k = 0;
    for (const [kind, count] of want) {
      for (let i = 0; i < count && k < cells.length; i++, k++) {
        const [c, r] = cells[k];
        const sp = M.spotIn(map, c, r, Math.random, 0.6, this.objNear(M.center(c), M.center(r), 2.2).map((o) => o.rc)); // (not under an object)
        if (this.objNear(sp.x, sp.z, 0.4).length) { i--; continue; } // (nowhere clear in that cell: the next one)
        const id = `${kind[0]}${k}`;
        items.set(id, { id, kind, x: round2(sp.x), y: 0, z: round2(sp.z), rot: round2(Math.random() * Math.PI * 2), amount: kind === 'ammo' ? (ammoSetting === 'plenty' ? 5 : 3) : 1 });
      }
    }
    return items;
  }

  onStart() {
    const who = (v) => `${v.id ? this.nameOf(v.id) : 'a bot'}${v.type !== VT.DEFAULT_TYPE || this.vs.length > 1 ? ` (${this.vtype(v).icon} ${this.vtype(v).name})` : ''}`;
    if (this.vs.length === 1) {
      const v = this.vs[0];
      this.announce(`${this.levelInfo.announce} ${v.type === VT.DEFAULT_TYPE ? 'Verity' : `${this.vtype(v).icon} ${this.vtype(v).name}`} is ${v.id ? this.nameOf(v.id) : 'hunting you (a bot)'}.`);
    } else {
      const names = this.vs.map(who);
      this.announce(`${this.levelInfo.announce} There are ${this.vs.length} of him this round: ${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}.`);
    }
    if (this.liftExit()) {
      const top = FL.floorOf(this.plan[this.plan.length - 1]).n;
      this.announce(`🛗 ${FL.floorLabel(this.floorId, this.plan)}. ${this.breakersNeed ? `Switch on ${this.breakersNeed} breaker${this.breakersNeed === 1 ? '' : 's'} to power the elevator.` : 'The elevator works once he\'s hunting.'} When every one of you still alive is inside, it takes you up to floor ${top}, where the nuke is. Anyone he's eaten by then is one of him on the floors above. Or survive ${clock(this.huntMs)}.`);
    } else if (!(this.event && this.event.breakers === 0) && this.eventId !== 'warzone') { // (Colossus, Hunting Season, Warzone: their own goal: ./events.js eventAnnounce)
      this.announce(this.breakersNeed
        ? `⚡ Switch on ${this.breakersNeed} breaker${this.breakersNeed === 1 ? '' : 's'} and the exit opens. Or survive ${clock(this.huntMs)}.`
        : `⏳ There's no way out. Survive ${clock(this.huntMs)}.`);
    }
    this.announce(`🫣 You have ${Math.round(this.hideMs / 1000)} seconds to hide.`);
    if (this.event) this.announce(`${this.event.icon} This round's Event: ${this.event.name}. ${this.event.text}`);
    else if (this.eventWhy) this.announce(this.eventWhy); // (the host asked for an Event that needs more players)
    this.eventAnnounce(); // (anything an Event has to say as it starts: ./events.js)
    this.tick();
  }

  // --------------------------------------------------------------------- loop
  tick() {
    const now = Date.now();
    const dt = TICK_MS / 1000;
    this.ticks++;
    // the elevator on its way up: nothing moves (the next floor's already made: depart), till its doors open on it
    if (this.phase === 'ride') {
      if (now >= this.ride.until) this.arrive(now);
      else { this.sendTick(now); if (!this.finished) this.setTimer('tick', TICK_MS, () => this.tick()); return; }
    }
    // The Turncoat's vote: the round's stopped till it's decided and shown (nothing else runs: ./turncoat.js)
    if (this.tv) { this.voteTick(now); if (this.finished) return; this.sendTick(now); this.setTimer('tick', TICK_MS, () => this.tick()); return; }
    if (this.phase === 'hide' && now >= this.huntAt) this.startHunt(now);
    if (this.phase === 'hunt' && !this.finalOn && this.huntMs > FINAL_MS * 1.5 && now >= this.endsAt - FINAL_MS && this.eventId !== 'warzone') this.startFinal(now); // (Warzone: no dying lights, no pings)
    if (this.nuke) {
      if (!this.nuke.done && now >= this.nuke.boom && now < this.endsAt) this.nukeBoom(now);
      if (this.nuke.done && this.eventId !== 'warzone' && (now >= this.nuke.endAt || now >= this.endsAt)) { this.end('nuke'); return; } // (Warzone: it goes on: ./warzone.js)
    }
    if (now >= this.endsAt) {
      // (floor 1's clock: the elevator comes for them anyway, and waits a minute more: FL.LIFT.over; floor 2's, if
      // they've fixed it: the same minute)
      const over = this.floor.over === 'always' || (this.floor.over === 'fixed' && this.exitOpen);
      if (this.liftExit() && over && !this.overtime && this.floorI < this.plan.length - 1 && this.inPlay().length) this.liftOvertime(now);
      else { this.end('time'); return; }
    }
    this.updateHiders(now, dt);
    this.objUpdate(now); // (objects: drops, landings, what's sealing: ./objects.js)
    this.updateGear(now); // (the hiders' abilities: ./gear.js)
    if (M.hasGas(this.map)) this.updateGas(now); // (the map's gas vents: Pipe Dreams)
    if (this.repair || (this.lift && this.lift.jammed)) this.updateParts(now, dt); // (floor 2: the doors, the parts: ./parts.js)
    if (this.lift && this.exitOpen) { this.liftCheck(now); if (this.phase === 'ride') { this.sendTick(now); this.setTimer('tick', TICK_MS, () => this.tick()); return; } }
    for (const v of this.vs) { this.rulesFor(v); this.updateVerity(v, now, dt); } // (rulesFor: The Glitch's pieces' rules: ./events.js)
    this.rulesFor(null);
    if (this.parcels.size) this.updateParcels(now, dt);
    if (this.strikes.size) this.updateStrikes(now);
    if (this.tnts.size) for (const t of [...this.tnts.values()]) if (now >= t.at) { this.tnts.delete(t.id); this.tntBoom(t, now); }
    if (this.rockets.size) this.updateRockets(now); // (./rpg.js)
    this.updateFlames(now); // (the flamethrowers' streams, and him burning: ./flame.js)
    this.updateEvent(now, dt);
    if (this.finished) return;
    for (const v of this.vs) { if (v.bot) { this.rulesFor(v); this.botOf(v).update(now, dt); } if (this.finished) { this.rulesFor(null); return; } }
    this.rulesFor(null);
    for (const hb of this.hiderBots.values()) hb.update(now, dt);
    this.updateGhosts(now, dt);
    if (this.decoys.size) this.updateDecoys(now, dt);
    if (this.finalOn && now >= this.finalPingAt) this.finalPings(now);
    this.flickers = this.flickers.filter((f) => f.until > now);
    if (this.blackout && this.blackout.until <= now) this.blackout = null;
    if (this.finished) return;
    this.missionScan(now); // (what's new toward anyone's missions: ./missions.js)
    this.sendTick(now);
    if (!this.finished) this.setTimer('tick', TICK_MS, () => this.tick());
  }

  startHunt(now) {
    this.phase = 'hunt';
    for (const v of this.vs) {
      if (v.state === 'held' && now >= (v.until || 0)) { v.state = 'hunt'; this.keepOff(v); } // (the ones taking the stairs: later, updateVerity)
      v.lastHitAt = 0;
    }
    this.emit('hunt', { at: now });
    this.announce(this.vs.length > 2 ? `👁️ Ready or not. All ${this.vs.length} of him are coming.` : this.vs.length > 1 ? '👁️ Ready or not. Both of him are coming.' : '👁️ Ready or not. He\'s coming.');
    this.taunt(this.vs[0], 13, true);
    this.eventStart(now);
    if (this.liftExit() && this.floor.lift === 'leave' && !this.breakersNeed && !this.exitOpen) this.openExit(now); // (no breakers to switch on: it works from the start of the hunt)
    this.sync();
  }

  startFinal(now) {
    this.finalOn = true;
    this.finalPingAt = now + 2000;
    this.emit('final', { at: now });
    this.announce('⏳ One minute left. The lights are dying, and he can feel where you are.');
  }

  finalPings(now) {
    this.finalPingAt = now + 15_000;
    for (const h of this.aliveHiders()) {
      const a = Math.random() * Math.PI * 2; const r = Math.random() * 3;
      this.alert('final', h.p[0] + Math.cos(a) * r, h.p[2] + Math.sin(a) * r, 4, `${this.nameOf(h.id)} is around here`, h.id);
    }
  }

  // ------------------------------------------------------------------ helpers
  nameOf(id) {
    if (id === 'verity') return 'Verity';
    const p = this.player(id);
    return p ? p.name : 'someone';
  }

  aliveHiders() {
    return [...this.hiders.values()].filter((h) => h.status === 'alive' && (h.connected || h.bot));
  }

  /** Living hiders, the one being eaten included. */
  inPlay() {
    return [...this.hiders.values()].filter((h) => h.status === 'alive' || h.status === 'grabbed');
  }

  /** Solid things a hider (or Verity) can't walk through: blocks, and the exit door while it's locked. */
  solid() {
    const out = [...this.blockRects.values()];
    if (!this.exitOpen && this.map.exit && this.map.exit.door) out.push(this.map.exit.door); // (the elevator's doors, shut, are a wall)
    return out;
  }

  /** How bright it is in a cell right now (the panels, flickers, blackouts, the level's own blackouts, the last minute). */
  lightAt(x, z, now = Date.now()) { return this.lit(x, z, now); }

  lightAt0(x, z, now = Date.now()) {
    const map = this.map;
    const c = clamp(M.cellOf(x), 0, map.cols - 1); const r = clamp(M.cellOf(z), 0, map.rows - 1);
    const i = r * map.cols + c;
    const pw = this.power ? this.power[i] : 0; // (lights the breakers that are on keep going)
    let lit = M.poweredLight(map.light[i], pw, false);
    if (this.blackout && now >= this.blackout.at + 1200) return M.poweredLight(0.02, pw, true);
    for (const f of this.flickers) if (now >= f.dark && Math.hypot(x - f.x, z - f.z) < f.rad) return 0.02;
    const lf = LV.levelFlicker(map, now); // (Level 1's Flickering, Level 3's surges)
    if (lf && now >= lf.dark && now < lf.until && Math.hypot(x - lf.x, z - lf.z) < lf.rad) return 0.02;
    if (this.finalOn) lit *= 0.6;
    return lit;
  }

  /** How bright it is, with the laptop's every-light-on (./gear.js) over the top of everything else. */
  lit(x, z, now = Date.now()) {
    const L = this.lightsUp && now < this.lightsUp.until ? Math.max(0.9, this.lightAt0(x, z, now)) : this.lightAt0(x, z, now);
    return L >= 0.75 ? L : Math.max(L, this.flameLight(x, z)); // (a flamethrower going lights the cells round it: ./flame.js)
  }

  headOf(v) {
    if (v.state === 'box') return [v.x, 0.42, v.z];
    if (v.disguise) return [v.x, M.EYE, v.z]; // (looking like one of them: their eyes are about there)
    if (v.form === 'ball' && v.state !== 'shift') return [v.x, (FORM.r + 0.05) * this.sizeOf(v, true), v.z]; // (a small one's ball: small)
    const f = lookDir(v.yaw); const k = this.sizeOf(v); const ky = this.sizeOf(v, true); // (Colossus, Hunting Season: his size: ./events.js)
    if (v.state === 'down') return [v.x + f[0] * 1.9 * k, 0.35 * ky, v.z + f[2] * 1.9 * k];
    return [v.x + f[0] * 1.6 * k, 1.68 * ky, v.z + f[2] * 1.6 * k];
  }

  /**
   * Where he sees (and is seen) from: his head, unless it's poked through a wall (his body's longer than the circle he
   * walks in); then the near side of that wall, as his own view does. (What pokes through isn't there: M.clearLine.)
   */
  eyesOf(v) {
    const head = this.headOf(v); const solid = this.solid();
    const at = (k) => [v.x + (head[0] - v.x) * k, v.z + (head[2] - v.z) * k];
    if (M.clearLine(this.map, [v.x, v.z], at(1), solid)) return head;
    let k = 0.9;
    while (k > 0 && !M.clearLine(this.map, [v.x, v.z], at(k), solid)) k -= 0.1;
    const p = at(Math.max(0, k - 0.15));
    return [p[0], head[1], p[1]];
  }

  /** Is he somewhere you can shoot (and be seen by)? (Not in a parcel: then he's a parcel.) */
  verityPresent(v) {
    return ['hunt', 'grab', 'eat', 'down', 'break', 'shift', 'jump'].includes(v.state) || (v.state === 'noclip' && Date.now() < v.until - 300);
  }

  /** Is he there for everyone to see as himself (not in a parcel, not looking like one of them)? */
  plainSight(v) { return this.verityPresent(v) && !v.disguise; }

  /** The Veritys there for everyone to see as themselves. */
  seenVs() { return this.vs.filter((v) => this.plainSight(v)); }

  addFeed(icon, text) {
    const item = { icon, text, at: Date.now(), n: ++this.seq };
    this.feed.push(item);
    if (this.feed.length > 8) this.feed.shift();
    this.emit('feed', item);
  }

  /** The Veritys people play (and are playing right now: not a bot standing in for them). */
  playedVs() { return this.vs.filter((v) => v.id && !v.bot && !v.left); }

  /**
   * Something the Veritys should know about: a red mark on their maps (and a lead for the bots). They're a team: every
   * one of them hears it.
   */
  alert(kind, x, z, r, text, about = null) {
    const a = { kind, x: round2(x), z: round2(z), r, text, about, at: Date.now() };
    for (const v of this.playedVs()) this.emit('alert', a, v.id);
    for (const v of this.vs) if (v.bot) this.botOf(v).lead(a);
  }

  /**
   * The map's gas (Pipe Dreams' vents: maze.js gassed): anyone alive standing in a puff coughs (at most every GAS.every
   * ms; not in one of his parcels). Everyone's browser hears it where they are, and it's a noise for every bot Verity
   * within GAS.hear m (in the hunt).
   */
  updateGas(now) {
    for (const h of this.aliveHiders()) {
      if (now - (h.coughAt || 0) < M.GAS.every || this.boxed(h) || !M.gassed(this.map, h.p[0], h.p[2], now)) continue;
      h.coughAt = now;
      this.emit('cough', { id: h.id, x: round2(h.p[0]), z: round2(h.p[2]) });
      if (this.phase === 'hunt') this.noise(h.p[0], h.p[2], M.GAS.hear, { kind: 'step', x: h.p[0], z: h.p[2], r: 1.5, about: h.id, at: now });
    }
  }

  /** A noise only the Veritys close enough hear (within r of x, z): a lead for the bots among them. */
  noise(x, z, r, lead) {
    for (const v of this.vs) if (v.bot && Math.hypot(v.x - x, v.z - z) < r) this.botOf(v).lead({ ...lead, at: lead.at || Date.now() });
  }

  reveal(id, ms) {
    const h = this.hiders.get(id);
    if (!h || h.status !== 'alive') return;
    const now = Date.now();
    h.revealedUntil = Math.max(h.revealedUntil, now + ms);
    for (const v of this.playedVs()) this.emit('reveal', { id, until: h.revealedUntil }, v.id);
    for (const v of this.vs) if (v.bot) this.botOf(v).lead({ kind: 'reveal', x: h.p[0], z: h.p[2], r: 0, about: id, at: now });
  }

  addFear(h, amount, now = Date.now()) {
    if (!h || h.status !== 'alive') return;
    if (amount > 0 && now < h.calmUntil) amount *= 0.25;
    h.fear = clamp(h.fear + amount, 0, 100);
    if (h.fear >= 100 && now - h.screamAt > 15_000) {
      // too much: they scream, and everyone (him included) hears where
      h.screamAt = now;
      h.fear = 65;
      this.emit('scream', { id: h.id, x: h.p[0], y: 1.5, z: h.p[2] });
      this.alert('scream', h.p[0], h.p[2], 0, `${this.nameOf(h.id)} screamed`, h.id);
    }
  }

  tp(e, x, z) {
    e.tpSeq = (e.tpSeq || 0) + 1;
    if (this.vs.includes(e)) { e.x = round2(x); e.z = round2(z); if (e.id && !e.bot) this.emit('tp', { p: [e.x, 0, e.z], s: e.tpSeq, vi: e.i }, e.id); } else {
      e.p = [round2(x), 0, round2(z)];
      if (!e.bot) this.emit('tp', { p: e.p, s: e.tpSeq }, e.id);
    }
    this.dirty = true;
  }

  // ------------------------------------------------------------------ hiders
  updateHiders(now, dt) {
    const map = this.map;
    // what of him there is to be afraid of: where each of him is looking from, and how frightening he is (the ball's
    // less frightening than the rest of him; Cruelty more; Falsity, looking like one of them, not at all)
    const scary = this.phase !== 'hunt' ? [] : this.vs.filter((v) => this.plainSight(v) && v.state !== 'down')
      .map((v) => ({ v, head: this.eyesOf(v), k: (v.form === 'ball' && v.state !== 'shift' ? 0.6 : 1) * (this.vtype(v).fear || 1) }));
    const allGone = this.vs.every((v) => v.state === 'gone' || v.state === 'nuked');
    for (const h of this.hiders.values()) {
      if (h.status !== 'alive') continue;
      // flying back from a swat of his (fast, then slowing; it's the server that moves them till they land)
      if (h.knock) {
        const K = h.knock;
        const u = clamp((now - K.at) / K.ms, 0, 1); const e = 1 - (1 - u) * (1 - u);
        h.p = [round2(K.from[0] + (K.to[0] - K.from[0]) * e), 0, round2(K.from[1] + (K.to[1] - K.from[1]) * e)];
        if (u >= 1) h.knock = null;
        this.dirty = true;
      }
      // reloading
      if (h.reloadUntil && now >= h.reloadUntil) this.reloaded(h, now);
      // fear: the dark, and him
      let df = 0;
      const L = this.lightAt(h.p[0], h.p[2], now);
      for (const { v, head, k } of scary) {
        if (this.apart(v, h)) continue; // (The Other Side: he's over there)
        const d = flat(h.p, [v.x, v.z]);
        if (d < 18 && M.los(map, [h.p[0], h.p[2]], [head[0], head[2]], this.blockRects)) df += (18 - d) * 0.32 * k;
        else if (d < 10) df += 1.4 * k;
      }
      if (this.decoys.size && this.phase === 'hunt') {
        // (the Lord's copies of him: they can't hurt anyone, but nobody can tell)
        for (const dc of this.decoys.values()) {
          const fd = Math.hypot(h.p[0] - dc.x, h.p[2] - dc.z);
          if (fd < 12 && M.los(map, [h.p[0], h.p[2]], [dc.x, dc.z], this.blockRects)) { df += (12 - fd) * 0.15 * (this.decoyForm(dc) === 'ball' ? 0.6 : 1); break; }
        }
      }
      if (this.parcels.size && this.phase === 'hunt') {
        // a parcel shaking right next to you (any of them: there's no telling)
        for (const pc of this.parcels.values()) if (Math.hypot(pc.x - h.p[0], pc.z - h.p[2]) < 3) { df += 0.5; break; }
      }
      if (this.fake && this.fake.st === 'hunt' && this.phase === 'hunt') {
        // (his copy is just as frightening)
        const fd = Math.hypot(h.p[0] - this.fake.x, h.p[2] - this.fake.z);
        if (fd < 14 && M.los(map, [h.p[0], h.p[2]], [this.fake.x, this.fake.z], this.blockRects)) df += (14 - fd) * 0.25;
      }
      if (L < 0.25) df += (h.f & 1) ? 0.5 : 1.1; // (the dark: your flashlight keeps some of it off, and gives you away)
      if (df === 0) df = allGone ? -3 : -1.6; // (a breather while he's gone)
      this.addFear(h, df * dt, now);
      if (Math.abs(h.fear - h.fearSent) >= 2 || (h.fear === 0 && h.fearSent !== 0)) { h.fearSent = Math.round(h.fear); this.emit('fear', { v: h.fearSent }, h.id); }
      // staying in one place too long
      if (this.phase === 'hunt') {
        if (Math.hypot(h.p[0] - h.anchor.x, h.p[2] - h.anchor.z) > 7) { h.anchor = { x: h.p[0], z: h.p[2], t: now }; h.lingerWarned = false; }
        const L2 = this.diff.linger;
        if (!h.lingerWarned && now - h.anchor.t > L2 * 0.72) { h.lingerWarned = true; this.emit('linger', { soon: true }, h.id); }
        if (now - h.anchor.t > L2) {
          h.anchor.t = now - L2 + 20_000;
          const a = Math.random() * Math.PI * 2; const r = Math.random() * 3.5;
          this.alert('linger', h.p[0] + Math.cos(a) * r, h.p[2] + Math.sin(a) * r, 5, `He feels ${this.nameOf(h.id)} around here`, h.id);
          this.addFear(h, 10, now);
          this.emit('linger', { felt: true }, h.id);
        }
      }
      // bringing someone back
      if (h.reviving) {
        const R = h.reviving;
        const o = this.hiders.get(R.id);
        if (!o || h.brain !== R.id || !this.brainOut(R.id) || Math.hypot(h.p[0] - o.p[0], h.p[2] - o.p[2]) > M.REACH + 0.7) this.stopRevive(h);
        else {
          R.progress += dt * 1000 / this.reviveMul(h); // (the Med Kit: twice as fast: ./gear.js)
          if (R.progress >= REVIVE_MS) this.revive(o, h, now);
          else if (now - R.sentAt > 250) { R.sentAt = now; this.emit('revive', { id: R.id, by: h.id, p: round2(R.progress / REVIVE_MS), working: true }); }
        }
      }
      // doing a breaker's job (on their screen): still there?
      if (h.task) {
        const b = this.switchOf(h.task.id);
        if (!b || b.done || Math.hypot(h.p[0] - b.x, h.p[2] - b.z) > M.REACH + 0.7) this.stopHold(h);
      }
      // holding a breaker (or one of the vault's switches)
      if (h.holding) {
        const b = this.switchOf(h.holding);
        if (!b || b.done || Math.hypot(h.p[0] - b.x, h.p[2] - b.z) > M.REACH + 0.7 || this.apart(h, b)) { this.stopHold(h); continue; } // (apart: The Other Side, it's not on their side)
        const holders = [...this.hiders.values()].filter((o) => o.holding === b.id && o.status === 'alive').length;
        let pair = 1; // (Shrunk: a breaker's a big lever: it takes two of them, or the last one left, slowly)
        if (this.eventId === 'shrunk' && holders < 2) {
          pair = this.aliveHiders().length > 1 ? 0 : E.SHRUNK.solo;
          if (!pair) { for (const hb of this.hiderBots.values()) if (hb.h !== h) hb.known.add(b.id); if (!h.bot && now - (h.pairAt || 0) > 4000) { h.pairAt = now; this.emit('nope', { text: '🐭 It\'s too big to pull alone: you need someone else on it too.' }, h.id); } }
        }
        b.progress += dt * 1000 * pair * (holders > 1 ? 0.75 : 1) * this.workMul(h) / (b.broken ? ABILITY.sabotage.fix : 1); // two at once is faster (each counts 75%); mending a smashed one is quicker; the Toolkit, faster again (./gear.js)
        if (b.progress >= this.diff.breaker) this.switchDone(b, now);
        else if (now - b.sentAt > 250) {
          b.sentAt = now;
          this.emit('breaker', { id: b.id, p: round2(b.progress / this.diff.breaker), working: true });
        }
      }
    }
    if (this.vault) { this.updateDoor(now); this.updateButton(now); }
  }

  /** A breaker, or one of the nuke vault's switches (they work the same way: held, or a job on the screen). */
  switchOf(id) {
    return this.breakers.get(id) || this.vaultSw.get(id) || null;
  }

  /** One's on: a breaker (toward the exit), or a vault switch (toward the nuke). */
  switchDone(b, now, extra = []) {
    if (b.vault) this.vaultSwitchDone(b, now, extra); else this.breakerDone(b, now, extra);
  }

  /** Letting go of a breaker (or its job). tell: let their browser know (when it wasn't them letting go). */
  stopHold(h, tell = true) {
    this.stopArm(h, tell);
    this.stopDoor(h, tell);
    this.stopPry(h, tell); // (floor 2: the jammed doors, the panel)
    this.stopFit(h, tell);
    const id = h.holding || (h.task && h.task.id);
    if (!id) return;
    const b = this.switchOf(id);
    h.holding = null;
    h.task = null;
    if (tell && !h.bot && h.connected) this.emit('holdStop', { id }, h.id);
    if (b && !b.done) this.emit('breaker', { id: b.id, p: round2(b.progress / this.diff.breaker), working: [...this.hiders.values()].some((o) => o.holding === b.id || (o.task && o.task.id === b.id)) });
  }

  /** Their screen says the job's done: if it's had time to be (and they're still there), the breaker's on. */
  finishTask(h, b, now) {
    if (!b || !h.task || h.task.id !== b.id || b.done) return;
    if (now - h.task.at < TASK_MIN[h.task.kind] / this.workMul(h) - 150 || Math.hypot(h.p[0] - b.x, h.p[2] - b.z) > M.REACH + 0.7) { this.stopHold(h); return; }
    h.task = null;
    this.switchDone(b, now, [h]);
  }

  breakerDone(b, now, extra = []) {
    const fixed = Boolean(b.broken); // (one he broke, mended)
    b.done = true;
    b.broken = false;
    b.progress = this.diff.breaker;
    const by = [...new Set([...this.hiders.values()].filter((o) => o.holding === b.id).concat(extra))];
    for (const h of by) { h.holding = null; if (fixed) h.stats.fixes++; else h.stats.breakers++; }
    // (anyone else partway through its job: no need now)
    for (const o of this.hiders.values()) if (o.task && o.task.id === b.id) { o.task = null; if (!o.bot) this.emit('holdStop', { id: b.id, why: 'done' }, o.id); }
    const done = [...this.breakers.values()].filter((x) => x.done).length;
    this.repower();
    this.emit('breaker', { id: b.id, p: 1, done: true, by: by.map((h) => h.id), count: done, ...(fixed ? { fixed: true } : {}) });
    this.alert('breaker', b.x, b.z, 0, `${fixed ? 'A breaker you broke is back on' : 'A breaker came on'} (${done}/${this.breakersNeed})`);
    const names = by.map((h) => this.nameOf(h.id)).join(' and ');
    this.addFeed(fixed ? '🔧' : '⚡', `${names || 'Someone'} ${fixed ? 'fixed' : 'switched on'} a breaker (${done}/${this.breakersNeed})`);
    if (done >= this.breakersNeed && !this.exitOpen && this.eventId !== 'warzone') this.openExit(now); // (Warzone: every light on, and no way out)
  }

  /**
   * The breaker that's on nearest him that he can get his hands on: within ABILITY.sabotage.reach of his hips or his
   * head (the near side of a wall, if it's poked through one), on this side of its wall, nothing in the way.
   */
  breakerInReach(v) {
    const head = this.eyesOf(v);
    let best = null; let bd = Infinity;
    for (const b of this.breakers.values()) {
      if (!b.done) continue;
      const f = lookDir(b.yaw);
      const front = [b.x + f[0] * 0.35, b.z + f[2] * 0.35]; // (just off its face)
      const d = Math.min(Math.hypot(front[0] - v.x, front[1] - v.z), Math.hypot(front[0] - head[0], front[1] - head[2]));
      if (d > ABILITY.sabotage.reach || d >= bd || !M.los(this.map, [v.x, v.z], front, this.blockRects)) continue;
      best = b; bd = d;
    }
    return best;
  }

  /**
   * He tears a breaker that's on out of the wall: it's off again (the lights round it die, and the exit's a breaker
   * further off), and broken, till one of them holds E on it long enough to fix it (always holding E, whoever's
   * playing: a fixed breaker is on again).
   */
  breakBreaker(v, b, now) {
    b.done = false;
    b.broken = true;
    b.hacked = false;
    b.progress = 0;
    this.sabotaged = (this.sabotaged || 0) + 1;
    this.vCount(v, 'smashes');
    v.yaw = Math.atan2(-(b.x - v.x), -(b.z - v.z)); // (he turns to it)
    const done = [...this.breakers.values()].filter((x) => x.done).length;
    this.repower();
    this.emit('breaker', { id: b.id, p: 0, done: false, broken: true, count: done });
    this.emit('sabotage', { id: b.id, x: round2(b.x), z: round2(b.z), count: done, vi: v.i });
    this.announce(`💥 ${this.vName(v)} smashed a breaker (${M.areaName(this.map, b.x, b.z)}). It's off till one of you fixes it: ${done}/${this.breakersNeed} on.`);
    this.addFeed('💥', `${this.vName(v)} smashed a breaker (${done}/${this.breakersNeed})`);
    for (const hb of this.hiderBots.values()) hb.known.add(b.id); // (everyone heard where: they'll go and fix it)
    for (const o of this.aliveHiders()) { const d = flat(o.p, [b.x, 0, b.z]); if (d < 16) this.addFear(o, 18 * (1 - d / 16), now); }
    this.dirty = true;
  }

  /** The lights round the breakers that are on (lightAt; the browsers work out the same: M.powered). */
  repower() {
    this.power = M.powered(this.map, [...this.breakers.values()].filter((b) => b.done).map((b) => b.id), this.eventId === 'warzone'); // (Warzone: each breaker lights its whole part of the level)
  }

  /** Every breaker's on: the exit opens (on floor 1, the elevator has power: its doors open; late: the clock ran out). */
  openExit(now, late = false) {
    const ex = this.map.exit;
    if (!ex || this.exitOpen) return false;
    if (this.repair) return this.fixLift(now); // (floor 2: the way on works once it's fixed: ./parts.js)
    this.exitOpen = true;
    for (const b of this.breakers.values()) { b.done = true; b.broken = false; b.progress = this.diff.breaker; }
    this.repower();
    const lift = Boolean(ex.lift);
    if (lift) M.openLift(this.map);
    this.emit('exit', { open: true, at: now, lift });
    this.alert('exit', ex.x, ex.z, 0, lift ? 'The elevator has power' : 'The exit is open');
    if (lift && !late) this.announce(`🛗 The elevator has power, and its doors are open (${M.areaName(this.map, ex.x, ex.z)}). It goes up when every one of you still alive is inside. It isn't safe in there.`);
    else this.announce(`🚪 The exit is open (${M.areaName(this.map, ex.x, ex.z)}). Get out!`);
    this.addFeed(lift ? '🛗' : '🚪', lift ? 'The elevator has power' : 'The exit is open');
    if (lift) { this.repathBots(); for (const hb of this.hiderBots.values()) hb.path = null; }
    this.sync();
    return true;
  }

  // --------------------------------------------------------------- the nuke
  /** One of the vault's switches is on (and with all of them on, it opens). */
  vaultSwitchDone(b, now, extra = []) {
    b.done = true;
    b.progress = this.diff.breaker;
    const by = [...new Set([...this.hiders.values()].filter((o) => o.holding === b.id).concat(extra))];
    for (const h of by) { h.holding = null; h.stats.vault = (h.stats.vault || 0) + 1; }
    for (const o of this.hiders.values()) if (o.task && o.task.id === b.id) { o.task = null; if (!o.bot) this.emit('holdStop', { id: b.id, why: 'done' }, o.id); }
    const done = [...this.vaultSw.values()].filter((x) => x.done).length;
    const need = this.vaultSw.size;
    this.emit('breaker', { id: b.id, p: 1, done: true, vault: true, by: by.map((h) => h.id), count: done, need });
    this.alert('breaker', b.x, b.z, 0, `A strange switch clunked on (${done}/${need})`);
    const names = by.map((h) => this.nameOf(h.id)).join(' and ');
    this.addFeed('☢️', `${names || 'Someone'} found a vault switch (${done}/${need})`);
    if (done >= need) {
      this.announce(`☢️ Every vault switch is on (the vault: ${M.areaName(this.map, this.vault.dx, this.vault.dz)}). Someone has to hold its door for ${NUKE.door / 1000} seconds to open it.`);
      this.addFeed('☢️', 'The vault is unlocked');
    }
  }

  /** How many of the vault's switches are still off. */
  switchesLeft() {
    return [...this.vaultSw.values()].filter((b) => !b.done).length;
  }

  /** E on the vault's door: with every switch on, it starts opening (held door ms); otherwise it says how many are left. */
  startDoor(h, now) {
    const vt = this.vault;
    const left = vt ? this.switchesLeft() : 0;
    const why = !vt ? 'none' : vt.open ? 'open' : this.nuke ? 'gone' : h.status !== 'alive' ? 'dead' : left ? 'locked'
      : vt.door && vt.door.by !== h.id ? 'busy' : now < h.dazedUntil ? 'dazed' : Math.hypot(h.p[0] - vt.dx, h.p[2] - vt.dz) > M.REACH + 0.6 ? 'far' : null;
    if (why) { if (!h.bot) this.emit('vaultDoor', { working: false, why, left, need: vt ? vt.need : 0, by: vt && vt.door ? vt.door.by : null, mine: true }, h.id); return false; }
    if (vt.door) return true;
    this.stopHold(h, false); this.stopRevive(h);
    h.holdFrom = [h.p[0], h.p[2]];
    h.opening = true;
    vt.door = { by: h.id, at: now, sentAt: now };
    this.emit('vaultDoor', { by: h.id, p: 0, working: true });
    // the wheel turning and the bolts drawing back are loud: he hears it if he's anywhere close
    this.noise(h.p[0], h.p[2], 22, { kind: 'noise', x: h.p[0], z: h.p[2], r: 2, about: h.id, at: now });
    return true;
  }

  /** Letting go of the vault's door (or made to): it starts over. */
  stopDoor(h, tell = true) {
    if (!h.opening) return;
    h.opening = false;
    const vt = this.vault;
    if (vt && vt.door && vt.door.by === h.id) { vt.door = null; this.emit('vaultDoor', { by: h.id, p: 0, working: false }); }
    if (tell && !h.bot && h.connected) this.emit('holdStop', { id: 'vaultDoor' }, h.id);
  }

  /** Every tick: whoever's opening the vault's door, still at it (and still there)? Long enough, and it opens. */
  updateDoor(now) {
    const vt = this.vault; const D = vt.door;
    if (!D) return;
    const h = this.hiders.get(D.by);
    if (!h || !h.opening || h.status !== 'alive' || vt.open || this.nuke || now < h.dazedUntil || Math.hypot(h.p[0] - vt.dx, h.p[2] - vt.dz) > M.REACH + 0.7) {
      if (h) this.stopDoor(h); else vt.door = null;
      return;
    }
    const ms = NUKE.door / this.workMul(h); // (the Toolkit: faster: ./gear.js)
    if (now - D.at >= ms) {
      h.opening = false; vt.door = null;
      h.stats.doors = (h.stats.doors || 0) + 1;
      this.openVault(now, h);
    } else if (now - D.sentAt > 250) { D.sentAt = now; this.emit('vaultDoor', { by: h.id, p: round2((now - D.at) / ms), working: true }); }
  }

  /** The vault's door swings open (held long enough, or the staff), and the button's there for anyone who gets to it. */
  openVault(now, by = null) {
    const vt = this.vault;
    if (!vt || vt.open) return;
    vt.open = true;
    vt.door = null;
    for (const h of this.hiders.values()) h.opening = false;
    for (const b of this.vaultSw.values()) { b.done = true; b.progress = this.diff.breaker; }
    M.openVault(this.map);
    this.emit('vault', { open: true, at: now, by: by ? by.id : null });
    this.alert('vault', vt.x, vt.z, 0, 'The nuke vault is open');
    this.announce(`☢️ The nuke vault is open (${M.areaName(this.map, vt.x, vt.z)}). The button needs ${this.nukeNeed()} of you holding it down at once, for ${NUKE.arm / 1000} seconds. Then run from him.`);
    this.addFeed('☢️', `${by ? this.nameOf(by.id) : 'Someone'} opened the nuke vault`);
    this.repathBots();
    for (const hb of this.hiderBots.values()) hb.path = null;
    this.sync();
  }

  /**
   * How many have to hold the button at once: half of everyone in the round (rounded up; bots count, he doesn't): on
   * floor 3, half of the ones who came up in the elevator.
   */
  nukeNeed() {
    if (this.eventId === 'warzone') return this.warNukeNeed(); // (./warzone.js)
    return Math.max(1, Math.ceil([...this.hiders.values()].filter((h) => h.status !== 'gone' && h.status !== 'verity').length / 2));
  }

  /**
   * The bots wanted at the button (HiderBot's 'press'): once a person's holding it and more hands are needed, the
   * nearest that can come (within NUKE.call, not running from him or fighting), and those already on it.
   */
  nukeHelpers() {
    if (this.helpAt === this.ticks) return this.helpers;
    this.helpAt = this.ticks;
    const vt = this.vault; const out = this.helpers = new Set();
    if (!vt || !vt.open || this.nuke) return out;
    const on = [...this.hiders.values()].filter((h) => h.arming);
    const own = this.botsNuke(); // (floor 3: they go and press it themselves, a person on it or not, from anywhere)
    if (!own && !on.some((h) => !h.bot)) return out;
    for (const h of on) if (h.bot) out.add(h.id);
    const far = (h) => Math.hypot(h.p[0] - vt.x, h.p[2] - vt.z);
    const free = [...this.hiders.values()].filter((h) => {
      const hb = h.bot && this.hiderBots.get(h.id);
      return hb && !h.arming && h.status === 'alive' && hb.mode !== 'flee' && hb.mode !== 'fight' && (own || far(h) < NUKE.call);
    }).sort((a, b) => far(a) - far(b));
    for (const h of free.slice(0, Math.max(0, this.nukeNeed() - on.length))) out.add(h.id);
    return out;
  }

  /**
   * Can the bots use the nuke on their own (switches, the door, the button)? On floor 3, where it's the way to win;
   * not in the one-floor round (there they only lend a hand to a person on the button).
   */
  botsNuke() { return this.floorId === 'vault' || this.eventId === 'warzone'; } // (Warzone: it's one of the ways to win)

  /**
   * Floor 3, every switch on and the vault still shut: the bot that goes and holds its door (the one on it already,
   * or the nearest that's free; none while a person's on it), or null.
   */
  doorBot() {
    if (this.doorAt === this.ticks) return this.doorWho;
    this.doorAt = this.ticks; this.doorWho = null;
    const vt = this.vault;
    if (!vt || vt.open || this.nuke || !this.botsNuke() || this.switchesLeft()) return null;
    if (vt.door) { const o = this.hiders.get(vt.door.by); this.doorWho = o && o.bot ? o.id : null; return this.doorWho; }
    let bd = Infinity;
    for (const h of this.aliveHiders()) {
      const hb = h.bot && this.hiderBots.get(h.id);
      if (!hb || hb.mode === 'flee' || hb.mode === 'fight' || hb.mode === 'press') continue;
      const d = Math.hypot(h.p[0] - vt.dx, h.p[2] - vt.dz);
      if (d < bd) { bd = d; this.doorWho = h.id; }
    }
    return this.doorWho;
  }

  /** E on the button: holding it down (it goes once enough of them are). Returns why not (or null). */
  startArm(h, now) {
    const vt = this.vault;
    const why = !vt || !vt.open ? 'shut' : this.nuke ? 'gone' : h.status !== 'alive' ? 'dead' : now < h.dazedUntil ? 'dazed' : Math.hypot(h.p[0] - vt.x, h.p[2] - vt.z) > M.REACH + 0.6 ? 'far' : null;
    if (why) { if (!h.bot) this.emit('nukeArm', { why, mine: true }, h.id); return why; }
    if (h.arming) return null;
    this.stopHold(h, false); this.stopRevive(h);
    h.holdFrom = [h.p[0], h.p[2]];
    h.arming = { at: now };
    this.updateButton(now);
    return null;
  }

  /** Letting go of the button (or made to). */
  stopArm(h, tell = true) {
    if (!h.arming) return;
    h.arming = null;
    if (tell && !h.bot && h.connected) this.emit('holdStop', { id: 'nuke' }, h.id);
  }

  /**
   * Every tick: who's holding the button. Enough of them at once and it counts up (arm ms and it's launched); too few
   * (someone let go) and it stops, back to the start. Everyone hears how it's going (and who's on it). In the
   * one-floor round bots only ever hold it alongside a person (they come to help: HiderBot); on floor 3, on their own
   * too (botsNuke).
   */
  updateButton(now) {
    const vt = this.vault;
    let on = [...this.hiders.values()].filter((h) => h.arming);
    for (const h of on) if (h.status !== 'alive' || !vt.open || this.nuke || now < h.dazedUntil || Math.hypot(h.p[0] - vt.x, h.p[2] - vt.z) > M.REACH + 0.7) this.stopArm(h);
    on = on.filter((h) => h.arming);
    if (on.length && !on.some((h) => !h.bot) && !this.botsNuke()) { for (const h of on) this.stopArm(h); on = []; } // (floor 3: they can on their own)
    const need = this.nukeNeed();
    if (on.length >= need) { if (!vt.press) vt.press = { at: now }; } else vt.press = null;
    const p = vt.press ? (now - vt.press.at) / NUKE.arm : 0;
    if (p >= 1) { this.launchNuke(on, now); return; }
    const key = `${on.map((h) => h.id).join()}|${need}`;
    if (key === vt.sent && (!vt.press || now - vt.sentAt < 200)) return;
    vt.sent = key; vt.sentAt = now;
    this.emit('nukeArm', { by: on.map((h) => h.id), have: on.length, need, p: round2(p), working: on.length > 0 });
  }

  /** The button's been held down by enough of them, long enough: the siren, and ten seconds. */
  launchNuke(on, now) {
    const first = on.find((h) => !h.bot) || on[0];
    for (const h of on) { h.arming = null; h.stats.nukes = (h.stats.nukes || 0) + 1; }
    this.vault.press = null; this.vault.sent = '';
    // (how close to him is too close: it's a warhead each, and the blast reaches further from the middle of the level)
    const kills = this.vs.map((v) => M.nukeRange(this.map, v.x, v.z).kill);
    this.nuke = { by: first.id, with: on.map((h) => h.id), at: now, boom: now + NUKE.countdown, kill: Math.max(...kills), kills };
    this.emit('nukeArm', { by: [], have: 0, need: this.nukeNeed(), p: 0, working: false });
    this.emit('nuke', { ...this.nuke });
    const names = on.map((h) => this.nameOf(h.id));
    const who = names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}` : names[0];
    this.announce(`☢️ ${who} launched the nuke! Stay away from ${this.vs.length > 1 ? 'every Verity' : 'Verity'}!`);
    this.addFeed('☢️', `${who} launched the nuke`);
    this.dirty = true;
  }

  /**
   * It lands on him (a warhead for each of them): every one of him is gone for good, and so is anyone within kill of
   * any of him (M.nukeRange: a fifth of the blast's radius, which takes in about two-thirds of the level). Every wall
   * across each blast comes down (not the outside wall, nor the ones keepWalls keeps), and every block and parcel in
   * them. The round ends a few seconds later.
   */
  nukeBoom(now) {
    if (this.eventId === 'warzone' && this.war) { this.warNuke(now); return; } // (respawns off his side, and the round goes on: ./warzone.js)
    const map = this.map; const N = this.nuke;
    // (wherever each of him is: in a parcel, disguised, or glitched out of the world, it finds him)
    const at = this.vs.map((v) => ({ v, x: v.x, z: v.z, ...M.nukeRange(map, v.x, v.z) }));
    const { x, z, blast, kill } = at[0];
    const dead = this.inPlay().filter((h) => at.some((a) => Math.hypot(h.p[0] - a.x, h.p[2] - a.z) < a.kill));
    for (const h of dead) {
      if (h.brain) this.dropCarried(h);
      this.stopHold(h, false); this.stopRevive(h);
      h.knock = null;
      h.status = 'nuked';
      h.nukedAt = now;
      if (!h.bot) this.emit('mine', this.mine(h), h.id);
    }
    // him (every one of him: and every parcel in the blasts)
    for (const a of at) {
      const v = a.v;
      if (v.disguise) this.undisguise(v, now, 'quiet');
      this.parcelsHit(a.x, a.z, a.blast, 'blasted', N.by, now);
      v.state = 'nuked';
      v.victim = null; v.lungeUntil = 0; v.hp = 0; v.breaking = null; v.noclipTo = null;
    }
    for (const gh of [...this.ghosts.values()]) this.removeGhost(gh.id, null);
    if (this.decoys.size) this.clearDecoys(now, 'nuked');
    if (this.fake && this.fake.st === 'hunt') { this.emit('fakeGone', { why: 'shot', by: N.by, x: this.fake.x, z: this.fake.z }); this.fakeGone(now); }
    // the walls across the blasts, and the blocks
    const keep = M.keepWalls(map);
    const walls = { h: [], v: [], p: [] };
    for (const a of at) {
      const w = M.wallsNear(map, a.x, a.z, a.blast, keep);
      for (const k of ['h', 'v', 'p']) for (const i of w[k]) if (!walls[k].includes(i)) walls[k].push(i);
    }
    if (walls.h.length || walls.v.length || walls.p.length) {
      M.breakWalls(map, walls);
      this.broken.h.push(...walls.h); this.broken.v.push(...walls.v); this.broken.p.push(...walls.p);
    }
    for (const [id, b] of [...this.blocks]) if (at.some((a) => Math.hypot(M.center(b.c) - a.x, M.center(b.r) - a.z) < a.blast)) this.removeBlock(id, 'blasted', N.by);
    for (const a of at) this.objBlast(a.x, a.z, a.blast, 'blasted'); // (and every object in it: ./objects.js)
    for (const o of this.aliveHiders()) this.addFear(o, 40, now);
    // (the others: where each of the rest of him was, for the browsers' smaller blasts)
    const more = at.slice(1).map((a) => ({ vi: a.v.i, x: round2(a.x), z: round2(a.z), blast: a.blast, kill: a.kill }));
    Object.assign(N, { done: true, dead: dead.map((h) => h.id), x: round2(x), z: round2(z), blast, kill, more, endAt: now + NUKE.endMs });
    this.emit('nukeBoom', { x: N.x, z: N.z, dead: N.dead, by: N.by, walls, blast, kill, more });
    const names = dead.map((h) => this.nameOf(h.id));
    const them = this.vs.length > 1 ? `Every Verity is gone for good (all ${this.vs.length})` : `${this.vName(this.vs[0])} is gone for good`;
    this.announce(`☢️ The nuke went off. ${them}${names.length ? `, and so ${names.length === 1 ? 'is' : 'are'} ${names.join(', ')}` : ''}.`);
    this.addFeed('☢️', this.vs.length > 1 ? 'Every Verity was nuked' : `${this.vName(this.vs[0])} was nuked`);
    for (const hb of this.hiderBots.values()) hb.path = null;
    this.dirty = true;
    this.sync();
  }

  // --------------------------------------------------------------- his swat
  /**
   * While he's got someone, anyone else who comes within his reach (in the open) is swatted away by one of his other
   * limbs: the one on their side that still works.
   */
  swatAround(v, now) {
    if ((v.state !== 'grab' && v.state !== 'eat') || v.frozen || v.stone || v.form !== 'big') return;
    const f = lookDir(v.yaw);
    const hk = this.sizeOf(v); const hx = v.x + f[0] * 1.6 * hk; const hz = v.z + f[2] * 1.6 * hk; // (his head: he's 1.6 m of body from hips to head; × his size)
    const reach = this.diff.reach + SWAT.extra;
    for (const h of this.aliveHiders()) {
      if (h.id === v.victim || h.knock || now < (h.swatSafe || 0) || this.boxed(h)) continue;
      // the nearest bit of him
      const dx = hx - v.x; const dz = hz - v.z;
      const t = clamp(((h.p[0] - v.x) * dx + (h.p[2] - v.z) * dz) / (dx * dx + dz * dz), 0, 1);
      const at = [v.x + dx * t, v.z + dz * t];
      if (Math.hypot(h.p[0] - at[0], h.p[2] - at[1]) > reach || !M.los(this.map, [h.p[0], h.p[2]], at, this.blockRects)) continue;
      this.swat(v, h, now, at);
    }
  }

  /** Which limb he swats someone with: the arm on their side if they're ahead of his hips, the leg if behind (or any that works). -1: none works. */
  swatLimb(v, h, now) {
    const f = lookDir(v.yaw);
    const dx = h.p[0] - v.x; const dz = h.p[2] - v.z;
    const right = dx * -f[2] + dz * f[0] > 0; // (his right: −z forward, +x right, turned by his yaw)
    const ahead = dx * f[0] + dz * f[2] > 0.4;
    const [arm, leg, arm2, leg2] = right ? [1, 3, 0, 2] : [0, 2, 1, 3];
    const order = ahead ? [arm, leg, arm2, leg2] : [leg, arm, leg2, arm2];
    const dead = this.limbSnap(v);
    const i = order.find((k) => !(dead[k] > now));
    return i == null ? -1 : i;
  }

  /** Swatted: knocked back (sliding along walls) and left stunned. at: the bit of him that hit them. */
  swat(v, h, now, at) {
    const limb = this.swatLimb(v, h, now);
    if (limb < 0 || this.apart(v, h)) return false; // (every limb's shot out: nothing to swat with. The Other Side: they're not on his side)
    if (this.eventId === 'shrunk') { if (this.inHole(h, now)) return false; this.stopHold(h); v.grabCd = Math.max(v.grabCd || 0, now + E.SHRUNK.chew); this.eaten(v, h, now); return true; } // (Shrunk: one swipe gets them, unless they're in a mouse hole: ./events.js)
    let dx = h.p[0] - at[0]; let dz = h.p[2] - at[1];
    let d = Math.hypot(dx, dz);
    if (d < 0.05) { const f = lookDir(v.yaw); dx = -f[2]; dz = f[0]; d = 1; } // (right under him: off to one side)
    dx /= d; dz /= d;
    const [x, z] = M.slide(this.map, h.p[0], h.p[2], dx * SWAT.push, dz * SWAT.push, M.HIDER_R, this.hiderSolid(h.p[0], h.p[2], SWAT.push + 1)); // (objects stop them too, all the way)
    this.objBlast(at[0], at[1], 0.9, 'smashed', null, v); // (and what's by his hand breaks: ./objects.js)
    this.stopHold(h); this.stopRevive(h);
    this.shieldKnocked(h); // (a riot shield doesn't stop a swat: it's knocked down)
    if (h.gs && h.gs.hack) this.stopHack(h, true, 'swat');
    h.knock = { from: [h.p[0], h.p[2]], to: [round2(x), round2(z)], at: now, ms: SWAT.ms };
    // stunned (and while they are, he can't take them): 5 s, or as little as 3 if they mash their get-up key (getup). A
    // bot gets up somewhere in between, as if it mashed too.
    h.knockedUntil = now + (h.bot ? Math.round(rand(SWAT.min + 200, SWAT.stun - 400)) : SWAT.stun);
    h.getUp = { min: now + SWAT.min, last: 0 };
    h.dazedUntil = Math.max(h.dazedUntil, h.knockedUntil);
    h.swatSafe = h.knockedUntil + SWAT.grace;
    h.tpSeq++; // (where their browser had them doesn't count now)
    h.stats.swatted = (h.stats.swatted || 0) + 1;
    this.vCount(v, 'swats');
    this.addFear(h, 25, now);
    this.emit('swat', { id: h.id, vi: v.i, limb, x: round2(v.x), z: round2(v.z), from: h.knock.from, to: h.knock.to, ms: SWAT.ms, until: h.dazedUntil, min: h.getUp.min, press: SWAT.press, s: h.tpSeq });
    const hb = this.hiderBots.get(h.id);
    if (hb) { hb.path = null; hb.goal = null; }
    this.dirty = true;
    return true;
  }

  escape(h, now) {
    if (h.status !== 'alive' || !this.exitOpen) return false;
    const ex = this.map.exit;
    if (!ex || ex.lift) return false; // (the elevator: you get in and wait for the others: liftCheck)
    const out = ex.out[0] === 0 ? (h.p[2] - ex.z) * ex.out[1] : (h.p[0] - ex.x) * ex.out[0];
    const along = ex.out[0] === 0 ? Math.abs(h.p[0] - ex.x) : Math.abs(h.p[2] - ex.z);
    if (out < 0.8 || along > M.DOOR_W) return false;
    h.status = 'escaped';
    h.escapedAt = now;
    this.stopHold(h);
    if (h.brain) this.dropCarried(h, M.center(ex.c), M.center(ex.r)); // (it can't go with them: it stays just inside)
    this.emit('escaped', { id: h.id });
    this.announce(`🏃 ${this.nameOf(h.id)} got out!`);
    this.addFeed('🏃', `${this.nameOf(h.id)} escaped`);
    this.taunt(this.nearestV(h.p[0], h.p[2], (v) => v.state !== 'nuked').v || this.vs[0], pick([1, 5, 6]));
    this.dirty = true;
    this.checkEnd();
    return true;
  }

  // ------------------------------------------------------------------ Verity
  updateVerity(v, now, dt) {
    switch (v.state) {
      case 'held':
        // (one he ate on the floor below, coming up the stairs after them: here now)
        if (v.small) { if (now >= (v.until || 0)) this.smallRise(v, now); break; } // (Infection: a small one getting up where they fell: ./events.js)
        if (this.phase === 'hunt' && now >= (v.until || 0)) { v.state = 'hunt'; this.keepOff(v); this.emit('rise', { vi: v.i }); this.announce(`🫥 ${v.was ? this.nameOf(v.was) : this.vName(v)} came up the stairs. ${this.vName(v)} is hunting too.`); this.dirty = true; }
        break;
      case 'grab': {
        const h = this.hiders.get(v.victim);
        if (!h || h.status !== 'grabbed') { v.state = 'hunt'; v.victim = null; break; }
        if (now >= v.until) {
          v.state = 'eat';
          v.until = now + Math.round(EAT_MS * (this.vtype(v).kill || 1) * (this.vtype(v).eat || 1) * TR.mulOf(v.up, 'v.grabMs') * (v.small ? E.INFECT.bite : 1)); // (Obesity: one swallow; his upgrades: engine/tree.js; Infection's small ones: a weak bite)
          this.emit('eat', { id: h.id, vi: v.i, until: v.until });
        }
        break;
      }
      case 'eat': {
        if (now < v.until) break;
        const h = this.hiders.get(v.victim);
        v.state = 'hunt';
        v.victim = null;
        v.grabCd = now + 1200;
        if (h && h.status === 'grabbed') this.eaten(v, h, now);
        break;
      }
      case 'down':
        if (now >= v.until) this.vanish(v, now);
        break;
      case 'gone':
        if (now >= v.backAt) this.comeBack(v, now);
        break;
      case 'break':
        if (now >= v.until) {
          const id = v.breaking;
          v.breaking = null;
          v.state = 'hunt';
          const b = this.blocks.get(id);
          if (b) this.removeBlock(id, 'broken');
        }
        break;
      case 'shift':
        if (now >= v.until) this.finishShift(v, now);
        break;
      case 'jump':
        if (now >= v.until) this.jumpLand(v, now);
        break;
      case 'noclip':
        if (now >= v.until) {
          v.state = 'hunt';
          if (v.noclipTo) this.tp(v, v.noclipTo.x, v.noclipTo.z);
          v.noclipTo = null;
          v.grabCd = Math.max(v.grabCd, now + 1500); // out of the wall: a moment before he can take anyone (time to shoot, or run)
          if (v.bot) this.botOf(v).repath();
        }
        break;
      default:
    }
    if (v.disguise && (now >= v.disguise.until || v.state !== 'hunt' || !this.hiders.has(v.disguise.as) || this.hiders.get(v.disguise.as).status === 'zombie')) this.undisguise(v, now, now >= v.disguise.until ? 'time' : 'quiet'); // (whoever he looks like is a zombie now: a human copy of them would give him away)
    if (v.state === 'grab' || v.state === 'eat') this.swatAround(v, now); // (anyone else who gets in reach)
    if (v.state === 'hunt' && !v.frozen && this.phase === 'hunt') this.retakeBrains(v, now);
    if (this.vtype(v).walls && this.phase === 'hunt') this.lordWalls(v, now); // (the Lord: the walls in his way come down)
    // his limbs grow back (and ones that were only hurt mend, when they leave him alone)
    v.limbs.forEach((L, i) => {
      if (L.deadUntil && now >= L.deadUntil) {
        L.deadUntil = 0; L.hp = G.LIMB.hp;
        this.emit('limbBack', { i, vi: v.i, limbs: this.limbSnap(v) });
        this.dirty = true;
      } else if (!L.deadUntil && L.hp < G.LIMB.hp && now - v.lastHitAt > this.diff.heal && !this.burning(v, now)) L.hp = G.LIMB.hp;
    });
    // a wound heals if they leave him alone long enough (so it takes shots close together to put him down)
    if (v.state === 'hunt' && v.hp < this.maxHp && now - v.lastHitAt > this.diff.heal && !this.burning(v, now)) { // (not while he's burning: ./flame.js)
      v.hp = Math.min(this.maxHp, v.hp + G.WOUND);
      v.lastHitAt = now;
      this.emit('heal', { hp: v.hp, vi: v.i });
      this.weakCheck(v); // (back over a third: his abilities are back)
      this.dirty = true;
    }
    // a lunge that lands is a grab
    if (v.state === 'hunt' && now < v.lungeUntil) {
      const f = lookDir(v.yaw); const sc = this.sizeOf(v);
      const mouth = [v.x + f[0] * 1.5 * sc, v.z + f[2] * 1.5 * sc];
      for (const h of this.aliveHiders()) {
        if (Math.hypot(h.p[0] - mouth[0], h.p[2] - mouth[1]) < 1.25 * Math.min(1, 0.4 + 0.6 * sc)) { this.tryGrab(v, h.id, now, true); break; } // (a small one's jaws: a smaller bite of the air)
      }
    }
  }

  /** Grab someone if he can reach them. Returns true if he did (Falsity: that's the end of his disguise). */
  tryGrab(v, id, now, lunging = false) {
    const h = this.hiders.get(id);
    if (!h || h.status !== 'alive' || v.state !== 'hunt' || this.phase !== 'hunt' || v.frozen || v.stone || v.form !== 'big') return false; // (stone: Don't Blink, someone's looking: ./events.js)
    if (now < h.invulnUntil || now < v.grabCd || now < (h.knockedUntil || 0) || (!h.connected && !h.bot) || now < (v.stunUntil || 0)) return false;
    if (this.boxed(h)) return false; // (in one of his parcels: he has to tear it open first: vOpenParcel)
    if (this.inHole(h, now) || this.apart(v, h)) return false; // (Shrunk: crouched in a mouse hole; The Other Side: not on his side: ./events.js)
    const f = lookDir(v.yaw);
    const sc = this.sizeOf(v); // (a small one's mouth is nearer; Colossus's further: ./events.js)
    const d = Math.hypot(h.p[0] - v.x, h.p[2] - v.z);
    const mouth = Math.hypot(h.p[0] - (v.x + f[0] * 1.5 * sc), h.p[2] - (v.z + f[2] * 1.5 * sc));
    const ang = Math.acos(clamp(((h.p[0] - v.x) * f[0] + (h.p[2] - v.z) * f[2]) / Math.max(d, 1e-3), -1, 1));
    const reach = this.diff.reach + (lunging ? 0.4 : 0.25);
    const rk = Math.min(1, 0.4 + 0.6 * sc); // (a small one reaches less far: Baby Verity, Hunting Season's)
    if (!(mouth < 1.4 * rk || (d < (reach + 0.6) * rk && ang < 1.35) || d < 1.2 * rk)) return false;
    if (!this.inFullView(v, h)) return false; // all of him, out in the open: no reaching through a wall or round a corner
    const disguised = Boolean(v.disguise);
    if (v.disguise) this.undisguise(v, now, 'grab'); // (he's himself again: and he's got them)
    if (this.shieldGrab(v, h, now)) return true; // (a riot shield up: it breaks instead, and he's thrown back: ./gear.js)
    if (this.eventId === 'shrunk') { this.endInvis(h, 'grabbed'); this.stopHold(h); v.grabCd = now + E.SHRUNK.chew; if (!h.staffIn) this.vCount(v, 'grabs'); this.eaten(v, h, now); return true; } // (Shrunk: they're tiny: one grab and they're gone)
    if (this.eventId === 'warzone' && this.war) { this.warDie(h, now, v, 'caught'); return true; } // (Warzone: one touch and they're down: ./warzone.js)
    // pinned
    this.endInvis(h, 'grabbed');
    if (h.gs && h.gs.hack) this.stopHack(h, true, 'grabbed');
    this.stopHold(h);
    this.stopRevive(h);
    h.status = 'grabbed';
    h.grabbedAt = now;
    h.grabbedBy = v.i;
    if (!h.staffIn) { this.vCount(v, 'grabs'); if (lunging || now < v.lungeUntil) this.vCount(v, 'lunges'); if (disguised) this.vCount(v, 'disguised'); } // (missions: ./missions.js. staffIn: staff brought them in, nothing counts: ./bringin.js)
    v.state = 'grab';
    v.until = now + Math.round(GRAB_MS * (this.vtype(v).kill || 1) * TR.mulOf(v.up, 'v.grabMs') * (v.small ? E.INFECT.bite : 1)); // (Cruelty: quicker; a firm grip: engine/tree.js; a small one's: weak)
    v.victim = id;
    v.lungeUntil = 0;
    v.yaw = Math.atan2(-(h.p[0] - v.x), -(h.p[2] - v.z));
    // he settles over them: they're under his face (his head is 1.6 m in front of his hips)
    for (const back of [2.15 * sc, 1.9 * sc, 1.65 * sc]) {
      const nx = h.p[0] + Math.sin(v.yaw) * back; const nz = h.p[2] + Math.cos(v.yaw) * back;
      if (!M.blocked(this.map, nx, nz, 0.3, this.solid()) && M.los(this.map, [nx, nz], [h.p[0], h.p[2]], this.blockRects)) { this.tp(v, nx, nz); break; }
    }
    this.emit('grab', { id, vi: v.i, x: round2(v.x), z: round2(v.z), yaw: round2(v.yaw), until: v.until });
    this.taunt(v, pick([0, 4]), true);
    this.swatAround(v, now); // (the others round him: out of his way)
    this.dirty = true;
    return true;
  }

  /**
   * Is all of him in plain view of this hider: his hips, his middle and his head, with nothing (a wall, a pillar, a
   * block) in between? His head is 1.6 m in front of his hips; if it's poking through a wall, or he's half round a
   * corner, he can't take them yet. Once he's right on top of them, the part of him that's past them (over their
   * head) doesn't count, so backing into a corner doesn't make anyone safe.
   */
  inFullView(v, h) {
    const f = lookDir(v.yaw);
    const dx = h.p[0] - v.x; const dz = h.p[2] - v.z;
    const d = Math.hypot(dx, dz);
    const toward = d > 1e-3 ? (dx * f[0] + dz * f[2]) / d : 0;
    const L = 1.6 * this.sizeOf(v); // (× his size: Baby Verity's head is nearer)
    const len = toward > 0.05 ? Math.min(L, Math.max(0, d - 0.35) / toward) : L;
    for (const k of [0, 0.5, 1]) {
      if (!M.los(this.map, [h.p[0], h.p[2]], [v.x + f[0] * len * k, v.z + f[2] * len * k], this.blockRects)) return false;
    }
    return true;
  }

  eaten(v, h, now, how = 'eaten') {
    if (this.eventId === 'warzone' && this.war) { this.warDie(h, now, v, how); return; } // (Warzone: down, not eaten (Obesity landing on them too): ./warzone.js)
    h.status = 'eaten';
    h.eatenAt = now;
    this.stopRevive(h);
    v.brains++;
    if (h.staffIn) v.freeBrains = (v.freeBrains || 0) + 1; // (staff brought them in: no pay, leaderboard or missions for it: ./bringin.js)
    v.held.push(h.id);
    v.hp = Math.min(this.maxHp, v.hp + G.WOUND); // feeding heals a wound
    this.weakCheck(v);
    this.emit('eaten', { id: h.id, vi: v.i, x: h.p[0], z: h.p[2], yaw: v.yaw, ...(how !== 'eaten' ? { how } : {}) });
    // (the brain they were bringing back goes too)
    const carried = h.brain;
    h.brain = null;
    if (carried && this.brainOut(carried)) v.held.push(carried);
    const did = how === 'crushed' ? `landed on ${this.nameOf(h.id)}` : `ate ${this.nameOf(h.id)}'s brain`; // (Obesity's jump)
    this.announce(`${how === 'crushed' ? '🍩' : '🧠'} ${this.vName(v)} ${did}${carried ? ` (and took ${this.nameOf(carried)}'s brain back)` : ''}.`);
    this.addFeed(how === 'crushed' ? '🍩' : '🧠', `${this.vName(v)} ${did}`);
    // what they were carrying spills out (floor 2: the part they were bringing back, too)
    if (h.part) this.dropPart(h);
    const left = G.toCarbine(h.gun, h.ammo + h.reserve);
    if (left > 0) this.dropItem('ammo', h.p[0], h.p[2], left);
    if (h.water > 0) this.dropItem('water', h.p[0] + 0.4, h.p[2], 1);
    if (h.cash > 0) { this.dropItem('cash', h.p[0] - 0.4, h.p[2], h.cash); h.cash = 0; }
    // everyone near enough heard it
    for (const o of this.aliveHiders()) if (flat(o.p, h.p) < 26) this.addFear(o, 20, now);
    this.eventEaten(v, h, now); // (Infection: they'll get up as one of him: ./events.js)
    this.dirty = true;
    this.checkEnd();
  }

  dropItem(kind, x, z, amount, extra = null) {
    let px = x; let pz = z;
    if (M.blocked(this.map, px, pz, 0.25, this.solid())) { const c = M.cellOf(x); const r = M.cellOf(z); px = M.center(c); pz = M.center(r); }
    const id = `d${++this.seq}`;
    const it = { id, kind, x: round2(px), y: 0, z: round2(pz), rot: round2(Math.random() * 6.28), amount, ...extra };
    this.items.set(id, it);
    this.emit('item', it);
    return it;
  }

  // ---------------------------------------------------------------- brains
  /** Could this brain still bring someone back? (They were eaten, and they're still in the room.) */
  brainOut(id) {
    const o = this.hiders.get(id);
    return Boolean(o && o.status === 'eaten' && !o.left && (o.connected || o.bot));
  }

  /** Put down: every brain in him spills out onto the floor in front of him. */
  dropBrains(v, now) {
    const ids = [...new Set(v.held)].filter((id) => this.brainOut(id));
    v.held = [];
    if (!ids.length) return;
    const f = lookDir(v.yaw);
    const solid = this.solid();
    ids.forEach((id, i) => {
      // in front of him, fanned out (somewhere clear: never in a wall or a block)
      const a0 = Math.atan2(f[2], f[0]) + (i - (ids.length - 1) / 2) * 0.8;
      let at = [v.x, v.z];
      for (const [da, d] of [[0, 1.1], [0.6, 1.0], [-0.6, 1.0], [0, 0.6], [Math.PI, 0.9]]) {
        const x = v.x + Math.cos(a0 + da) * d; const z = v.z + Math.sin(a0 + da) * d;
        if (!M.blocked(this.map, x, z, 0.25, solid) && M.clearLine(this.map, [v.x, v.z], [x, z], solid)) { at = [x, z]; break; }
      }
      const it = this.dropItem('brain', at[0], at[1], 1, { owner: id });
      for (const hb of this.hiderBots.values()) hb.known.add(it.id); // (everyone heard where)
    });
    const names = ids.map((id) => this.nameOf(id));
    const list = names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}` : names[0];
    this.emit('brainDrop', { owners: ids, vi: v.i, x: round2(v.x), z: round2(v.z) });
    this.announce(`🧠 He dropped ${list}'s brain${ids.length > 1 ? 's' : ''}! Take ${ids.length > 1 ? 'each one' : 'it'} back to ${ids.length > 1 ? 'its owner' : names[0]} to bring them back.`);
    this.addFeed('🧠', `Verity dropped ${list}'s brain${ids.length > 1 ? 's' : ''}`);
    this.dirty = true;
  }

  /** He's walked over a brain on the floor: it's his again. */
  retakeBrains(v, now) {
    const f = lookDir(v.yaw);
    for (const it of [...this.items.values()]) {
      if (it.kind !== 'brain') continue;
      if (Math.hypot(it.x - v.x, it.z - v.z) > 1.5 && Math.hypot(it.x - (v.x + f[0] * 1.5), it.z - (v.z + f[2] * 1.5)) > 0.9) continue;
      this.items.delete(it.id);
      this.emit('itemGone', { id: it.id, by: 'verity', vi: v.i, kind: 'brain', owner: it.owner });
      if (!this.brainOut(it.owner)) continue;
      v.held.push(it.owner);
      this.vCount(v, 'retook');
      this.announce(`🧠 ${this.vName(v)} took ${this.nameOf(it.owner)}'s brain back.`);
      this.addFeed('🧠', `${this.vName(v)} took ${this.nameOf(it.owner)}'s brain back`);
      this.dirty = true;
    }
  }

  /** A brain that can't bring anyone back any more (they left, or staff brought them back): it's gone. */
  brainGone(id) {
    for (const v of this.vs) v.held = v.held.filter((x) => x !== id);
    for (const it of [...this.items.values()]) {
      if (it.kind === 'brain' && it.owner === id) { this.items.delete(it.id); this.emit('itemGone', { id: it.id, by: null, kind: 'brain', owner: id }); }
    }
    for (const h of this.hiders.values()) {
      if (h.brain !== id) continue;
      h.brain = null;
      this.stopRevive(h);
      if (!h.bot) this.emit('mine', this.mine(h), h.id);
    }
  }

  /** Someone carrying a brain who can't any more (got out, left): it goes down where they are. */
  dropCarried(h, x = h.p[0], z = h.p[2]) {
    const id = h.brain;
    if (!id) return;
    h.brain = null;
    this.stopRevive(h);
    if (!this.brainOut(id)) return;
    const it = this.dropItem('brain', x, z, 1, { owner: id });
    for (const hb of this.hiderBots.values()) hb.known.add(it.id);
    this.addFeed('🧠', `${this.nameOf(id)}'s brain is on the floor`);
    if (!h.bot && this.player(h.id)) this.emit('mine', this.mine(h), h.id);
    this.dirty = true;
  }

  /** Holding E at their body with their brain: start (or stop) bringing them back. */
  startRevive(h, id, now) {
    const o = this.hiders.get(id);
    if (h.status !== 'alive' || !o || h.brain !== id || !this.brainOut(id)) return false;
    if (Math.hypot(h.p[0] - o.p[0], h.p[2] - o.p[2]) > M.REACH + 0.6) return false;
    if (h.reviving && h.reviving.id === id) return true;
    this.stopHold(h, false);
    h.holdFrom = [h.p[0], h.p[2]];
    h.reviving = { id, progress: 0, sentAt: now };
    this.emit('revive', { id, by: h.id, p: 0, working: true });
    // it isn't quiet: he hears it if he's anywhere close
    if (this.nearestV(h.p[0], h.p[2]).d < 22) this.alert('revive', o.p[0], o.p[2], 2, `Someone's bringing ${this.nameOf(id)} back`, h.id);
    return true;
  }

  stopRevive(h) {
    if (!h.reviving) return;
    const R = h.reviving;
    h.reviving = null;
    this.emit('revive', { id: R.id, by: h.id, p: round2(R.progress / REVIVE_MS), working: false });
  }

  // --------------------------------------------------------------- dynamite
  /**
   * Where dynamite thrown from eye along dir ends up: it flies, bounces off walls, blocks and the ceiling, lands and
   * skids to a stop. Returns { x, z, ms (till it stops), pts: [[x, y, z, s], …] (the way it went, for the browsers) }.
   */
  tntFlight(eye, dir, speed = TNT.speed) {
    const map = this.map; const solid = this.solid();
    const p = eye.slice();
    const v = [dir[0] * speed, dir[1] * speed + 2.0, dir[2] * speed]; // (lobbed: a little up; a flashbang's thrown a little harder)
    const pts = [[...p.map(round2), 0]];
    const dt = 0.02;
    let t = 0;
    const hit = (x, z) => M.blocked(map, x, z, 0.08, solid) || x < 0.1 || z < 0.1 || x > map.W - 0.1 || z > map.D - 0.1;
    for (let k = 0; k < 300; k++) {
      t += dt;
      v[1] -= 9.8 * dt;
      let nx = p[0] + v[0] * dt; let ny = p[1] + v[1] * dt; let nz = p[2] + v[2] * dt;
      if (hit(nx, nz)) {
        // off a wall: it drops at the foot of it (so it takes the wall down)
        if (hit(nx, p[2])) { v[0] = -v[0] * 0.1; nx = p[0]; }
        if (hit(nx, nz)) { v[2] = -v[2] * 0.1; nz = p[2]; }
        v[1] = Math.min(v[1], 0);
      }
      if (ny > M.CEIL - 0.08) { ny = M.CEIL - 0.08; v[1] = -Math.abs(v[1]) * 0.3; }
      if (ny < 0.05) { ny = 0.05; v[1] = Math.abs(v[1]) > 1.5 ? Math.abs(v[1]) * 0.3 : 0; v[0] *= 0.6; v[2] *= 0.6; }
      p[0] = nx; p[1] = ny; p[2] = nz;
      if (k % 5 === 4) pts.push([...p.map(round2), round2(t)]);
      if (ny <= 0.051 && v[1] === 0 && Math.hypot(v[0], v[2]) < 0.25) break;
    }
    pts.push([round2(p[0]), 0.05, round2(p[2]), round2(t)]);
    return { x: round2(p[0]), z: round2(p[2]), ms: t * 1000, pts };
  }

  /** G: throw a stick of it where you're looking (d: that way). */
  throwTnt(h, d, now) {
    if (h.tnt <= 0 || now - h.tntAt < TNT.cd || now < h.terrorUntil || now < h.dazedUntil || this.handsFull(h)) return false;
    if (!Array.isArray(d) || !finite(d[0], d[1], d[2])) return false;
    const len = Math.hypot(d[0], d[1], d[2]);
    if (!(len > 0.5)) return false;
    const dir = [d[0] / len, d[1] / len, d[2] / len];
    const eye = [h.p[0] + dir[0] * 0.3, (h.f & 2 ? M.CROUCH_EYE : M.EYE) - 0.3, h.p[2] + dir[2] * 0.3];
    const fl = this.tntFlight(eye, dir);
    h.tnt--;
    h.tntAt = now;
    this.endInvis(h, 'threw');
    this.stopHold(h); this.stopRevive(h);
    const t = { id: `t${++this.seq}`, by: h.id, x: fl.x, z: fl.z, land: now + Math.round(fl.ms), at: now + Math.max(TNT.fuse, Math.round(fl.ms) + 500) };
    this.tnts.set(t.id, t);
    this.emit('tnt', { ...t, pts: fl.pts, from: eye.map(round2) });
    if (!h.bot) this.emit('mine', this.mine(h), h.id);
    this.addFeed('🧨', `${this.nameOf(h.id)} threw some TNT`);
    // (a lit fuse fizzes: he hears it if he's close)
    if (this.nearestV(fl.x, fl.z).d < 9) this.alert('tnt', fl.x, fl.z, 1, 'A fuse fizzing', h.id);
    this.dirty = true;
    return true;
  }

  /** It goes off: the walls round it come down; it hurts him, and knocks anyone close silly. */
  tntBoom(t, now) {
    const map = this.map;
    // the walls (never the outside wall, or one with a breaker on it)
    const keep = M.keepWalls(map);
    const walls = M.wallsNear(map, t.x, t.z, TNT.wallRadius, keep);
    if (walls.h.length || walls.v.length || walls.p.length) {
      M.breakWalls(map, walls);
      this.broken.h.push(...walls.h); this.broken.v.push(...walls.v); this.broken.p.push(...walls.p);
    }
    const sees = (x, z, d) => d < 1.5 || M.los(map, [t.x, t.z], [x, z], this.blockRects);
    // each of him, part by part (in the open): limbs close to it are torn out; his head, if it's close, takes a lot
    // (Lovity takes less of a blast; the Lord, half of anything)
    let hurt = 0;
    for (const v of this.vs) {
      if (!['hunt', 'grab', 'eat', 'break', 'noclip', 'shift', 'jump', 'box'].includes(v.state)) continue;
      const f = lookDir(v.yaw);
      const len = v.form === 'ball' || v.state === 'box' || v.disguise ? 0 : 1.6 * this.sizeOf(v); // (hips to head, × his size)
      const d0 = segDist(t.x, t.z, v.x, v.z, v.x + f[0] * len, v.z + f[2] * len);
      if (d0 >= TNT.reach || !sees(v.x, v.z, d0)) continue;
      if (v.disguise) this.undisguise(v, now, 'blast');
      const wound = { head: 0, body: 0, limbs: [0, 0, 0, 0] };
      const parts = v.state === 'box' ? [[[v.x, 0.4, v.z], [v.x, 0.4, v.z], 0.4, 'head']] : this.parts(v);
      const k0 = this.vtype(v).blast || 1;
      for (const [a, b, r, k, li] of parts) {
        const d = Math.max(0, segDist(t.x, t.z, a[0], a[2], b[0], b[2]) - r);
        if (d >= TNT.reach) continue;
        const amt = TNT.dmg * Math.pow(1 - d / TNT.reach, 0.7) * k0;
        if (k === 'head') wound.head = Math.max(wound.head, amt); else if (k === 'limb') wound.limbs[li] = Math.max(wound.limbs[li], amt * 1.5); else wound.body = Math.max(wound.body, amt);
      }
      wound.hp = wound.head; // (a blast takes his health by how close his head is, as it always has: G.HIT is for bullets)
      hurt += Math.round(wound.head + wound.limbs.reduce((x, y) => x + y, 0));
      this.hurt(v, this.hiders.has(t.by) ? t.by : null, now, wound, 'tnt');
    }
    // them: knocked silly (they've no health to lose), and scared
    for (const o of this.aliveHiders()) {
      const d = Math.hypot(o.p[0] - t.x, o.p[2] - t.z);
      if (d < TNT.dazeReach && sees(o.p[0], o.p[2], d)) {
        const k = 1 - d / TNT.dazeReach;
        o.dazedUntil = Math.max(o.dazedUntil, now + Math.round(TNT.daze * (0.4 + 0.6 * k)));
        this.stopHold(o); this.stopRevive(o);
        this.addFear(o, 20 + 30 * k, now);
        this.emit('dazed', { until: o.dazedUntil, k: round2(k) }, o.id);
      } else if (d < 16) this.addFear(o, 12 * (1 - d / 16), now);
    }
    // blocks, his ghosts, the Lord's copies, his parcels, his copy
    for (const [id, b] of [...this.blocks]) if (Math.hypot(M.center(b.c) - t.x, M.center(b.r) - t.z) < 2.4) this.removeBlock(id, 'blasted', t.by);
    this.objBlast(t.x, t.z, 2.4, 'blasted');
    for (const gh of [...this.ghosts.values()]) if (Math.hypot(gh.x - t.x, gh.z - t.z) < TNT.reach) this.removeGhost(gh.id, t.by);
    for (const dc of [...this.decoys.values()]) if (Math.hypot(dc.x - t.x, dc.z - t.z) < TNT.reach) this.removeDecoy(dc.id, t.by);
    this.parcelsHit(t.x, t.z, 2.2, 'blasted', t.by, now);
    if (this.fake && this.fake.st === 'hunt' && Math.hypot(this.fake.x - t.x, this.fake.z - t.z) < TNT.reach) {
      this.emit('fakeGone', { why: 'shot', by: t.by, x: this.fake.x, z: this.fake.z });
      this.fakeGone(now);
    }
    this.emit('tntBoom', { id: t.id, by: t.by, x: t.x, z: t.z, walls, verity: hurt });
    this.alert('tnt', t.x, t.z, 1, 'An explosion', t.by);
    for (const hb of this.hiderBots.values()) { hb.path = null; if (hb.h && flat(hb.h.p, [t.x, 0, t.z]) < 20) hb.heard('shot', [t.x, 0, t.z], t.by); }
    this.repathBots();
    this.dirty = true;
  }

  /** Back: on their feet where they fell, a magazine in their gun (what they carried spilled out when he ate them). */
  revive(o, by, now) {
    by.reviving = null;
    by.brain = null;
    by.stats.revives++;
    o.status = 'alive';
    o.revivedAt = now;
    o.fear = 35;
    o.invulnUntil = now + 3000;
    o.reloadUntil = 0;
    const [a] = G.startAmmo(o.gun, this.carbineAmmo, this.gunFor(o).mag);
    o.ammo = a; o.reserve = 0; o.water = 0;
    o.anchor = { x: o.p[0], z: o.p[2], t: now };
    o.lingerWarned = false;
    this.tp(o, o.p[0], o.p[2]);
    const hb = this.hiderBots.get(o.id);
    if (hb) hb.revived();
    this.emit('revived', { id: o.id, by: by.id });
    this.announce(`🧠 ${this.nameOf(by.id)} brought ${this.nameOf(o.id)} back!`);
    this.addFeed('🧠', `${this.nameOf(by.id)} brought ${this.nameOf(o.id)} back`);
    if (!by.bot) this.emit('mine', this.mine(by), by.id);
    this.sync();
    this.dirty = true;
  }

  /** His limbs as the browsers get them: when each grows back (0: it's fine). */
  limbSnap(v) {
    return v.limbs.map((L) => L.deadUntil || 0);
  }

  /** How fast he can go, with the limbs he's got (1: all four). */
  limbMul(v, now = Date.now()) {
    if (v.giant) return 1; // (Colossus: broken limbs don't slow the giant, 2026-12-10: they hang limp, and count, but that's all)
    return G.limbSpeed(this.limbSnap(v), now);
  }

  /**
   * Shots (or a blast) landing on him, part by part (wound: { head, body, limbs: [4], hp? }). Every part of him takes
   * it off his health, by where it landed (G.HIT: his head all of it, his torso half, a limb a little; wound.hp, if
   * it's there, says how much instead: a blast); a limb that takes LIMB.hp goes limp till it grows back (he's slower
   * for every one that's down). Falsity caught in disguise takes ×HIT.disguise of all of it; the Lord: half of all of
   * it doesn't count. Pinning someone or eating them, it's the same as ever: every hit counts. Returns true if it put
   * him down.
   */
  hurt(v, byId, now, wound, gunId = null) {
    // (apart: The Other Side, a shot from the other side goes straight through him: ./events.js)
    const head = wound.head > 0;
    const where = head ? 'head' : wound.body > 0 ? 'torso' : 'limb';
    if (this.apart(v, this.hiders.get(byId))) return false;
    if (v.state === 'down' || v.state === 'gone' || v.state === 'held' || v.state === 'nuked' || now < v.rageUntil || v.stone) { this.emitHit({ by: byId, vi: v.i, dmg: 0, head, part: where, killed: [], limbs: this.limbSnap(v), hp: v.hp, gun: gunId }); return false; }
    const keep = (1 - (this.vtype(v).negate || 0)) * (v.disguise ? G.HIT.disguise : 1) * (v.small ? E.INFECT.hurt : 1) * (this.vtype(v).frail || 1) * this.hurtMul(v, byId, wound); // (Baby Verity: fragile (not when the Event sets his health). Colossus: the back of his head: ./events.js. The Lord: half doesn't count; Falsity shot in disguise: more; Infection's small ones: less health, so every hit counts more)
    if (keep !== 1) {
      wound = { ...wound, head: wound.head * keep, body: wound.body * keep, limbs: wound.limbs.map((x) => x * keep), ...(wound.hp != null ? { hp: wound.hp * keep } : {}) };
      if (head && wound.head < 1) wound.head = 1; // (still a hit to the head, for the marker)
    }
    const dis = Boolean(v.disguise);
    if (v.state === 'box') this.climbOut(v, now, 'shot', byId);
    if (v.disguise) this.undisguise(v, now, 'shot', byId);
    // the limbs
    const killed = [];
    wound.limbs.forEach((amt, i) => {
      const L = v.limbs[i];
      if (!(amt > 0) || L.deadUntil > now) return;
      L.hp -= amt;
      if (L.hp <= 0) { L.hp = 0; L.deadUntil = now + G.LIMB.regrow; killed.push(i); }
    });
    if (killed.length) {
      const what = killed.map((i) => G.LIMB.names[i]).join(' and ');
      this.addFeed('🦴', `${byId ? this.nameOf(byId) : 'The blast'} took out ${this.vs.length > 1 ? `${this.vName(v)}'s` : 'his'} ${what}`);
      v.lungeUntil = 0; // (and that ends a lunge)
      this.dirty = true;
    }
    // his health: by where it landed
    const loss = wound.hp != null ? wound.hp : wound.head * G.HIT.head + wound.body * G.HIT.body + wound.limbs.reduce((a, b) => a + b, 0) * G.HIT.limb;
    return this.damageHead(v, byId, now, loss, head, gunId, wound, killed, where, dis);
  }

  /** A hit on him, for everyone (a silenced shot's: the Veritys aren't told who, or with what). */
  emitHit(hit) {
    if (!this.quietShot) { this.emit('hit', hit); return; }
    const blind = { ...hit, by: null, gun: null };
    for (const pl of this.room.players) this.emit('hit', this.verityOf(pl.id) ? blind : hit, pl.id);
  }

  /** He's been hit in the head for `amount` (out of his HP: at none he's down). Returns true if it put him down. */
  damage(v, byId, now, amount, head = true, gunId = null) {
    return this.hurt(v, byId, now, { head: amount, body: 0, limbs: [0, 0, 0, 0] }, gunId);
  }

  /**
   * `amount` off his health (out of his HP: at none he's down; hurt works it out, part by part), and the hit for
   * everyone: dmg (what came off his health), part (where it mattered most: 'head', 'torso' or 'limb'), parts (what
   * one bullet went through on its way, e.g. ['right leg', 'head']: see shoot), dis (it was Falsity in disguise).
   * Returns true if it put him down.
   */
  damageHead(v, byId, now, amount, head, gunId, wound, killed, part = head ? 'head' : 'torso', dis = false) {
    const h = this.hiders.get(byId);
    // (fire is many small ticks: what rounding takes or adds goes into the next one, so a second of it is what it says)
    if ((wound.flame || wound.burn) && amount > 0) { const owed = amount + (v.fireCarry || 0); amount = Math.round(owed); v.fireCarry = owed - amount; }
    amount = Math.max(0, Math.round(amount));
    const tough = this.vtype(v).tough; // (Cruelty: no one-shots. From full health, a hit that would put him down leaves him on 1%)
    if (tough && v.hp >= this.maxHp && amount >= v.hp) amount = v.hp - Math.max(1, Math.round(this.maxHp * tough));
    const total = wound.head + wound.body + wound.limbs.reduce((a, b) => a + b, 0);
    if (amount) v.hp = Math.max(0, v.hp - amount);
    if (amount || total > 0) v.lastHitAt = now; // (any hit stops him healing for a while)
    const g = gunId && G.GUNS[gunId];
    const staggered = Boolean(g && g.stagger && total >= 60);
    if (!wound.burn) v.flinchUntil = Math.max(v.flinchUntil, now + (staggered ? g.stagger : 350)); // (burning after the flames: no flinch)
    if (staggered && h) {
      // a shotgun blast at close range stops him dead, and knocks him back a step
      v.lungeUntil = 0;
      const dx = v.x - h.p[0]; const dz = v.z - h.p[2]; const d = Math.hypot(dx, dz) || 1;
      const nx = v.x + (dx / d) * 0.6; const nz = v.z + (dz / d) * 0.6;
      if (v.state === 'hunt' && !this.blockedFor(v, nx, nz)) this.tp(v, nx, nz);
    }
    // (pinning or eating someone, it counts like any other hit: put him down and they're free: knockDown)
    const limbDmg = Math.round(wound.limbs.reduce((a, b) => a + b, 0));
    // (the flamethrower: a hit at most once a second for each of him, never a headshot; him burning after: the damage only: ./flame.js)
    if (h) { if (wound.burn ? false : wound.flame ? wound.count : true) h.stats.hits++; h.stats.dmg += amount + limbDmg; if (head && !wound.flame) h.stats.heads++; h.stats.limbs += killed.length; }
    this.emitHit({ by: byId, vi: v.i, dmg: amount, head, part, killed, limbs: this.limbSnap(v), hp: v.hp, gun: gunId, stagger: staggered, ...(dis ? { dis: 1 } : {}), ...(wound.parts && wound.parts.length ? { parts: wound.parts } : {}), ...(wound.burn ? { burn: 1 } : {}) });
    if (v.bot) this.botOf(v).shotBy(this.quietShot ? null : byId, now); // (silenced: he feels it, but not where from)
    if (v.hp <= 0) { this.knockDown(v, byId, now, wound.flame || wound.burn ? 'flame' : null); return true; }
    if (v.small && this.killing(v) && (amount > 0 || total > 0)) this.letGo(v, byId, now); // (a small one's grip: any hit and they're free: ./events.js)
    this.weakCheck(v);
    return false;
  }

  /**
   * Below a third of his health (G.weak) most of his abilities won't work (ability), till he heals back over it: he's
   * told once each way (event weak, to his own browser). Called wherever his health changes.
   */
  weakCheck(v, quiet = false) {
    const w = v.hp > 0 && G.weak(v.hp, this.maxHp);
    if (w === Boolean(v.weak)) return;
    v.weak = w;
    if (!quiet && v.id && !v.bot) this.emit('weak', { vi: v.i, on: w, hp: v.hp, max: this.maxHp }, v.id);
    this.dirty = true;
  }

  /** Is he in the middle of a kill (pinning someone, or eating them)? He can't turn or move till it's over. */
  killing(v) { return v.state === 'grab' || v.state === 'eat'; }

  /** Can he use this ability with the health he has (G.WEAK)? */
  canUse(v, k) { if (v.giant) return false; if (v.small) return k === 'lunge'; return !(v.hp > 0 && G.weak(v.hp, this.maxHp)) || G.WEAK.ok.includes(k); } // (Infection's small ones: none of his tricks, but they lunge)

  knockDown(v, byId, now, how = null) {
    const h = this.hiders.get(byId);
    if (v.state === 'box') this.climbOut(v, now, 'down', byId);
    if (v.disguise) this.undisguise(v, now, 'quiet');
    if (v.state === 'shift') { v.form = this.hitForm(v, now); v.shift = null; }
    if (v.state === 'grab' || v.state === 'eat') {
      const victim = this.hiders.get(v.victim);
      if (victim && victim.status === 'grabbed') {
        victim.status = 'alive';
        victim.invulnUntil = now + 3000;
        victim.fear = Math.max(victim.fear, 75);
        this.emit('freed', { id: victim.id, by: byId, vi: v.i });
        this.addFeed('🛟', `${this.nameOf(byId)} shot ${this.vName(v)} off ${this.nameOf(victim.id)}`);
        if (h && h.id !== victim.id) h.stats.saves++;
      }
      v.victim = null;
    }
    if (v.state === 'break') v.breaking = null;
    if (v.state === 'noclip') v.noclipTo = null;
    v.state = 'down';
    v.until = now + COLLAPSE_MS;
    v.backAt = this.eventId === 'warzone' ? now + E.WAR.respawn : v.until + this.diff.reset; // (Warzone: back 5 s after going down: ./warzone.js)
    v.hp = 0;
    this.weakCheck(v, true); // (down: that's not "too hurt", it's down)
    v.lungeUntil = 0;
    v.downs++;
    if (h) h.stats.knockdowns++;
    this.emit('down', { by: byId, vi: v.i, until: v.until, back: v.backAt, how });
    this.dropBrains(v, now);
    if (this.eventDown(v, byId, now)) { this.dirty = true; return; } // (Colossus, Hunting Season: a down that ends the round, or costs a life: ./events.js)
    const secs = Math.round((v.backAt - now) / 1000);
    const him = this.vName(v);
    if (byId && how === 'orbital') {
      this.announce(`🛰️ ${this.nameOf(byId)} erased ${him} from orbit! Back in ${secs} s, out of a vent somewhere.`);
      this.addFeed('🛰️', `${this.nameOf(byId)} erased ${him} from orbit`);
    } else if (byId && how === 'flame') {
      this.announce(`🔥 ${this.nameOf(byId)} burned ${him} down! Back in ${secs} s, out of a vent somewhere. Move.`);
      this.addFeed('🔥', `${this.nameOf(byId)} burned ${him} down`);
    } else if (byId) {
      this.announce(`💥 ${this.nameOf(byId)} put ${him} down! Back in ${secs} s, out of a vent somewhere. Move.`);
      this.addFeed('💥', `${this.nameOf(byId)} put ${him} down`);
    } else this.announce(`💥 ${him} is down. Back in ${secs} s.`);
    this.dirty = true;
  }

  /**
   * Down long enough: he glitches out of reality, up into the vents in the ceiling (M.vents). Three he might drop out
   * of (he picks, or the bot does): he starts over the first (the furthest from everyone) and watches through its grate.
   */
  vanish(v, now) {
    v.state = 'gone';
    v.options = this.comebackSpots(v, true);
    v.pick = v.bot ? this.botOf(v).pickComeback(v.options) : 0;
    this.emit('gone', { back: v.backAt, vi: v.i });
    if (v.id && !v.bot) this.emit('comeback', { options: v.options, back: v.backAt, pick: v.pick, vi: v.i }, v.id);
    this.dirty = true;
  }

  /** Spots a long way from everyone still in (and from the rest of him), well apart from each other. vents: only under a vent (M.vents). */
  comebackSpots(v = null, vents = false) {
    const map = this.map;
    const hs = this.inPlay();
    const others = v ? this.vs.filter((o) => o !== v && !['gone', 'nuked'].includes(o.state)) : [];
    const solid = this.solid();
    const cands = [];
    const cells = vents ? M.vents(map) : null;
    for (let r = 0; r < map.rows; r++) {
      for (let c = 0; c < map.cols; c++) {
        if (cells && !cells.some((o) => o.c === c && o.r === r)) continue;
        const x = M.center(c); const z = M.center(r);
        if (M.blocked(map, x, z, M.VERITY_R + 0.1, solid) || (map.vault && map.vault.c === c && map.vault.r === r) || this.carCell(c, r)) continue;
        let d = Infinity;
        for (const h of hs) d = Math.min(d, Math.hypot(h.p[0] - x, h.p[2] - z));
        for (const o of others) d = Math.min(d, Math.hypot(o.x - x, o.z - z) + 6); // (not on top of another of him)
        cands.push({ x, z, d: d + Math.random() * 2 });
      }
    }
    cands.sort((a, b) => b.d - a.d);
    const pool = cands.slice(0, Math.max(3, Math.floor(cands.length / 3)));
    const out = [];
    for (const p of pool) {
      if (out.every((o) => Math.hypot(o.x - p.x, o.z - p.z) > map.W / 3.5)) out.push(p);
      if (out.length === 3) break;
    }
    for (const p of pool) { if (out.length >= 3) break; if (!out.includes(p)) out.push(p); }
    return out.map((p) => ({ x: round2(p.x), z: round2(p.z), area: M.areaName(map, p.x, p.z) }));
  }

  /**
   * He never appears on top of anyone: coming into the hunt (after the hiding time, up the stairs, back from being
   * down), if anyone still in is within KEEP_OFF m of him, he comes in at the best of comebackSpots instead (a long way
   * from all of them). Returns whether he moved.
   */
  keepOff(v, repath = true, vents = false) {
    const near = (x, z) => this.inPlay().some((h) => Math.hypot(h.p[0] - x, h.p[2] - z) < KEEP_OFF);
    if (!near(v.x, v.z)) return false;
    const spots = [...(vents && v.options ? v.options : []), ...this.comebackSpots(v, vents)]; // (out of the vents: another of his three first)
    const at = spots.find((p) => !near(p.x, p.z)) || spots[0];
    if (!at) return false;
    this.tp(v, at.x, at.z);
    this.roomFor(v);
    if (repath && v.bot) this.botOf(v).repath();
    return true;
  }

  /** Back from the vents: he drops out of the one he picked (VENT.drop ms falling), in one piece, forgetting what he knew, a long way from everyone. */
  comeBack(v, now) {
    const opts = v.options && v.options.length ? v.options : this.comebackSpots(v, true);
    const at = opts[v.pick != null && opts[v.pick] ? v.pick : Math.floor(Math.random() * opts.length)];
    v.state = 'hunt';
    v.form = 'big';
    v.shift = null;
    v.box = null;
    v.hp = this.maxHp;
    this.weakCheck(v, true);
    for (const L of v.limbs) { L.hp = G.LIMB.hp; L.deadUntil = 0; }
    v.lastHitAt = now;
    v.rageUntil = now + 3000;
    v.grabCd = now + 1500;
    v.yaw = Math.random() * Math.PI * 2;
    this.tp(v, at.x, at.z);
    this.keepOff(v, false, true); // (they've moved since he picked it: never on top of anyone; another vent)
    v.options = null;
    v.pick = null;
    this.roomFor(v); // (a cell centre fits him, but not always a wider one's head: forms.js)
    v.dropUntil = now + M.VENT.drop; // (falling: he can't move or swipe till he lands)
    if (v.bot) { this.botOf(v).forget(); this.botOf(v).repath(); }
    this.emit('back', { x: v.x, z: v.z, rage: v.rageUntil, vi: v.i, drop: v.dropUntil });
    this.announce(this.vs.length > 1 ? `👁️ ${this.vName(v)} is back. Somewhere.` : "👁️ He's back. Somewhere.");
    this.taunt(v, pick([0, 4, 6, 1]), true);
    this.dirty = true;
  }

  /**
   * The parts of him a bullet can hit, for the pose he's in: [a, b, radius, 'head'|'body'|'limb', li]
   * (G.bodyParts: the shape everyone sees him in, pinning someone and eating included). Disguised (Falsity), he's the
   * shape of one of them, head, torso, arms and legs (a bullet in any of it is the end of the disguise, and it hurts).
   */
  parts(v) {
    const now = Date.now();
    const victim = v.state === 'grab' && v.victim ? this.hiders.get(v.victim) : null;
    return G.bodyParts({
      x: v.x, z: v.z, yaw: v.yaw, st: v.state, form: this.hitForm(v, now), bulk: this.vtype(v).bulk || 1, dis: Boolean(v.disguise), scale: this.sizeOf(v), ys: this.sizeOf(v, true),
      dead: v.limbs.map((L) => L.deadUntil > now), pin: victim ? Math.hypot(victim.p[0] - v.x, victim.p[2] - v.z) : null,
    });
  }

  /** The same for a body at (x, z) facing yaw (his copy's, the Lord's decoys'); form 'ball': just the ball, on the carpet. */
  partsOf(x, z, yaw, state, form = 'big') {
    return G.bodyParts({ x, z, yaw, st: state, form });
  }

  /**
   * What a bullet hits: { t: where it stops, kind: what stops it ('verity': a head of his; 'ghost', 'parcel', 'fake',
   * 'decoy', or null: a wall), id, parts }. It goes through his arms, legs and body (G.PIERCE) and on, into whatever
   * of him (or of another of him) is behind, and stops at a head (Falsity's disguise's too); parts: the bits of him it
   * went through on the way, nearest first ({ t, part: 'head'|'body'|'limb', li, vi: which of him }). A bit
   * of a body that's poked through a wall (out of plain view of the middle of it) isn't there: the browsers don't draw
   * it (wallclip.js), and a bullet goes straight through it.
   */
  shotHits(eye, dir, far) {
    let best = { t: far, kind: null, parts: [] };
    // an object in the way stops it, and nothing behind it is hit (./objects.js)
    const ob = this.objRay(eye, dir, far);
    if (ob) best = { t: ob.t, kind: 'obj', id: ob.id, parts: [] };
    const solid = this.solid();
    const there = (x, z, c) => M.clearLine(this.map, [x, z], [c.p[0], c.p[2]], solid);
    for (const g of this.ghosts.values()) {
      const f = lookDir(g.yaw);
      const c = raySegment(eye, dir, far, [g.x - f[0] * 0.9, 1.7, g.z - f[2] * 0.9], [g.x + f[0] * 1.6, 1.7, g.z + f[2] * 1.6]);
      if (c.d <= 0.6 && c.t < best.t && there(g.x, g.z, c)) best = { t: c.t, kind: 'ghost', id: g.id, parts: [] };
    }
    // his parcels (one of them might be him)
    for (const p of this.parcels.values()) {
      const c = raySegment(eye, dir, far, [p.x, 0.04, p.z], [p.x, PARCEL.h - 0.06, p.z]);
      if (c.d <= PARCEL.half + 0.04 && c.t < best.t) best = { t: c.t, kind: 'parcel', id: p.id, parts: [] };
    }
    // the Doppelgänger's copy
    if (this.fake && this.fake.st === 'hunt') {
      for (const [a, b, r] of this.partsOf(this.fake.x, this.fake.z, this.fake.yaw, 'hunt')) {
        const c = raySegment(eye, dir, far, a, b);
        if (c.d <= r + 0.04 && c.t < best.t && there(this.fake.x, this.fake.z, c)) best = { t: c.t, kind: 'fake', parts: [] };
      }
    }
    // the Lord's copies of him (anywhere near the line: a quick look first)
    for (const dc of this.decoys.values()) {
      if (raySegment(eye, dir, far, [dc.x, 1, dc.z], [dc.x, 1.01, dc.z]).d > 2.6) continue;
      for (const [a, b, r] of this.partsOf(dc.x, dc.z, dc.yaw, 'hunt', this.decoyForm(dc))) {
        const c = raySegment(eye, dir, far, a, b);
        if (c.d <= r + 0.04 && c.t < best.t && there(dc.x, dc.z, c)) best = { t: c.t, kind: 'decoy', id: dc.id, parts: [] };
      }
    }
    // Infection's zombies: a person's shape, and the bullet stops in them (./events.js zombieShot)
    if (this.eventId === 'infection') {
      for (const z of this.hiders.values()) {
        if (z.status !== 'zombie' || z.left) continue;
        const c = raySegment(eye, dir, far, [z.p[0], 0.15, z.p[2]], [z.p[0], (z.zDown && Date.now() < z.zDown ? 0.3 : 1.65), z.p[2]]); // (down: lying there)
        if (c.d <= M.HIDER_R + 0.04 && c.t < best.t && there(z.p[0], z.p[2], c)) best = { t: c.t, kind: 'zombie', id: z.id, parts: [] };
      }
    }
    // every one of him, this side of whatever stops it: every bit on the line, up to a head (where it stops)
    const on = [];
    for (const v of this.vs) {
      if (!this.verityPresent(v)) continue;
      for (const [a, b, r, k, li] of this.parts(v)) {
        const c = raySegment(eye, dir, far, a, b);
        if (c.d <= r + 0.04 && c.t < best.t && there(v.x, v.z, c)) on.push({ t: c.t, part: k, li, vi: v.i });
      }
    }
    if (on.length) {
      on.sort((x, y) => x.t - y.t);
      const seen = new Set(); // (a limb is two pieces, bent at the elbow or knee: a bullet through both is one hit on it)
      on.splice(0, on.length, ...on.filter((x) => { const key = `${x.vi}:${x.part}:${x.li}`; if (seen.has(key)) return false; seen.add(key); return true; }));
      const stop = on.findIndex((x) => x.part === 'head');
      if (stop >= 0) best = { t: on[stop].t, kind: 'verity', vi: on[stop].vi, parts: on.slice(0, stop + 1) };
      else best.parts = on;
    }
    return best;
  }

  /**
   * A shot (p.d: where it went; p.ds: where each pellet went, for a shotgun). Every gun has its own rate of fire,
   * damage, pellets, fall off and loudness (guns.js); the orbital strike cannon paints a target instead. A bullet that
   * would hit Lovity might just not (vtypes.js: it vanishes into hearts, there, and goes no further).
   */
  shoot(h, p, now) {
    const g = this.gunFor(h); // (their upgrades on it: how fast it fires, how loud: engine/tree.js)
    if (h.status !== 'alive' || now < h.terrorUntil || now < h.dazedUntil || this.handsFull(h)) return; // (the riot shield up, in a parcel, at the laptop: ./gear.js)
    if (g.mode === 'orbital') { this.endInvis(h, 'shot'); this.orbitalFire(h, p.d, now); return; }
    if (g.mode === 'flame') return; // (it sprays, it doesn't shoot: the 'flame' action, ./flame.js)
    // a shotgun can be fired mid-reload (that stops it); a magazine can't
    if (h.reloadUntil) { if (g.shells && h.ammo > 0) h.reloadUntil = 0; else return; }
    // how fast it fires: on average its rate, with some slack (shots sometimes arrive bunched up)
    const cap = g.mode === 'auto' || g.mode === 'spin' ? 2.5 : 1.3;
    h.tokens = Math.min(cap, (h.tokens ?? 1) + (now - (h.tokAt || now)) / g.fireMs);
    h.tokAt = now;
    if (h.tokens < 0.7) return;
    if (h.ammo <= 0) { this.emit('dry', {}, h.id); return; }
    if (now < (h.jamUntil || 0)) { if (!h.bot) this.emit('jammed', { until: h.jamUntil }, h.id); return; } // (The Turncoat jammed it: ./events.js)
    const unit = (d) => {
      if (!Array.isArray(d) || !finite(d[0], d[1], d[2])) return null;
      const l = Math.hypot(d[0], d[1], d[2]);
      return l > 0.5 ? [d[0] / l, d[1] / l, d[2] / l] : null;
    };
    const dir = unit(p.d);
    if (!dir) return;
    h.tokens -= 1;
    h.ammo--;
    h.shotAt = now;
    h.stats.shots++;
    this.endInvis(h, 'shot');
    const quiet = this.gearIs(h, 'silencer'); // (his browsers never hear it, and it doesn't go through him: ./gear.js)
    const eye = [h.p[0], (h.f & 2 ? M.CROUCH_EYE : M.EYE) * this.hiderK - 0.06 * this.hiderK, h.p[2]]; // (hiderK: Shrunk, ./events.js)
    if (g.mode === 'rpg') {
      // a rocket: it flies, and goes off where it lands (./rpg.js); you hear a launcher, silencer or not
      this.fireRocket(h, g, dir, eye, now);
      if (h.ammo === 0 && h.reserve > 0) this.reload(h, now);
      if (this.phase === 'hunt' && this.nearestV(h.p[0], h.p[2]).d < g.loud) this.alert('gunshot', h.p[0], h.p[2], 3, `Gunshot (${this.nameOf(h.id)})`, h.id);
      for (const hb of this.hiderBots.values()) if (flat(hb.h ? hb.h.p : h.p, h.p) < g.loud) hb.heard('shot', h.p, h.id);
      return;
    }
    // pellets: where the browser says each went (if they're in the cone), or a fresh pattern
    let dirs = [dir];
    const n = g.pellets || 1;
    if (n > 1) {
      const cone = g.spread[0] * 1.7 + 0.03;
      const sent = (Array.isArray(p.ds) ? p.ds.slice(0, n) : []).map(unit)
        .filter((x) => x && Math.acos(clamp(x[0] * dir[0] + x[1] * dir[1] + x[2] * dir[2], -1, 1)) <= cone);
      dirs = sent.length === n ? sent : G.pelletDirs(dir, n, g.spread[0]);
    }
    // what landed on each of him, part by part
    const wounds = new Map();
    const woundOf = (vi) => { if (!wounds.has(vi)) wounds.set(vi, { head: 0, body: 0, limbs: [0, 0, 0, 0], parts: [] }); return wounds.get(vi); };
    const tos = []; const hits = []; const hearts = [];
    let head = false;
    for (const pd of dirs) {
      const far = M.raycast3(this.map, eye, pd, 70, this.blockRects);
      const hit = this.shotHits(eye, pd, far);
      let endT = hit.t; let kind = hit.parts.length ? 'verity' : hit.kind;
      // through his limbs and his body, losing some of its strength in each, to a head (G.PIERCE)
      let keep = 1;
      const went = new Map(); // (what it went through, for each of him: for the hit marker)
      const dodged = new Set();
      for (const pt of hit.parts) {
        const v = this.vs[pt.vi];
        if (!dodged.has(pt.vi) && this.vtype(v).dodge) {
          dodged.add(pt.vi); // (one chance for each of her a bullet meets)
          if (Math.random() < this.vtype(v).dodge + TR.addOf(v.up, `type.${v.type}.dodge`)) { // (more hearts: engine/tree.js)
            // it just doesn't: little hearts in the air where it would have hit her, and that's the end of it
            hearts.push({ vi: pt.vi, at: eye.map((c, i) => round2(c + pd[i] * pt.t)) });
            endT = pt.t; kind = 'hearts';
            break;
          }
        }
        const w = woundOf(pt.vi);
        const amt = this.gunDmg(g, pt.part, v) * G.falloff(g.id, pt.t) * keep;
        if (pt.part === 'head') { w.head += amt; head = true; } else if (pt.part === 'limb') w.limbs[pt.li] += amt; else w.body += amt;
        if (!went.has(pt.vi)) went.set(pt.vi, []);
        went.get(pt.vi).push(G.partName(pt.part, pt.li));
        keep *= G.pierceKeep(g, pt.part);
        if (quiet) break; // (subsonic: it stops at the first bit of him it meets)
      }
      for (const [vi, list] of went) if (list.length > woundOf(vi).parts.length) woundOf(vi).parts = list; // (the marker shows the bullet that went through the most)
      tos.push(eye.map((c, i) => round2(c + pd[i] * endT)));
      hits.push(kind);
      if (kind !== 'hearts' && hit.kind === 'ghost' && this.ghosts.has(hit.id)) {
        h.stats.ghosts++;
        this.removeGhost(hit.id, h.id);
      } else if (kind !== 'hearts' && hit.kind === 'decoy' && this.decoys.has(hit.id)) {
        h.stats.ghosts++;
        this.removeDecoy(hit.id, h.id);
      } else if (hit.kind === 'parcel' && this.parcels.has(hit.id)) {
        // a parcel: an empty one bursts (that round's gone); his, and he's out of it, hurt
        const pc = this.parcels.get(hit.id);
        const v = pc.vi != null ? this.vs[pc.vi] : null;
        if (v && v.state === 'box') {
          // (curled up in there, it's a limb the bullet finds)
          this.climbOut(v, now, 'shot', h.id);
          const up = v.limbs.map((L, i) => i).filter((i) => !(v.limbs[i].deadUntil > now));
          if (up.length) woundOf(v.i).limbs[up[Math.floor(Math.random() * up.length)]] += Math.max(G.LIMB.hp, this.gunDmg(g, 'limb') * G.falloff(g.id, hit.t));
          hits[hits.length - 1] = 'verity';
        } else {
          // (one of them in it: they're out of it, unhurt: ./gear.js)
          const o = pc.hi ? this.hiders.get(pc.hi) : null;
          if (o) this.hiderBoxOut(o, now, 'shot');
          this.parcelGone(pc.id, 'shot', h.id);
        }
      } else if (hit.kind === 'zombie') {
        this.zombieShot(hit.id, h, now); // (Infection: knocked down for a moment: ./events.js)
      } else if (hit.kind === 'obj') {
        this.objShot(hit.id, g.dmg * G.falloff(g.id, hit.t), h); // (it takes the bullet: ./objects.js)
      } else if (hit.kind === 'fake' && this.fake && this.fake.st === 'hunt') {
        // one bullet breaks his copy
        h.stats.ghosts++;
        this.emit('fakeGone', { why: 'shot', by: h.id, x: this.fake.x, z: this.fake.z });
        this.addFeed('👯', `${this.nameOf(h.id)} broke his copy`);
        this.fakeGone(now);
      }
    }
    const first = Math.max(0, hits.findIndex((k) => k === 'verity' || k === 'hearts'));
    const sup = g.id !== 'pistol' && g.kit && /^supp/.test(g.kit.muzzle); // (a suppressor from the Gunsmith: it sounds like one, and he hears it from less far: g.loud)
    const shot = { by: h.id, gun: g.id, from: eye.map(round2), to: tos[first], hit: hits[first], head, ...(n > 1 ? { tos, hits } : {}), ...(hearts.length ? { hearts } : {}), ...(sup ? { sp: 1 } : {}), ...(g.flash && g.flash !== 1 ? { fl: Math.round(g.flash * 100) / 100 } : {}), ...(this.skinned(h, g.id) ? { sk: 1 } : {}) };
    if (quiet) { for (const pl of this.room.players) if (!this.verityOf(pl.id)) this.emit('shot', { ...shot, sil: 1 }, pl.id); } else this.emit('shot', shot); // (silenced: none of him gets it at all)
    this.quietShot = quiet; // (and the hits on him don't say who: damageHead)
    for (const [vi, w] of wounds) if (w.head || w.body || w.limbs.some(Boolean)) this.hurt(this.vs[vi], h.id, now, w, g.id);
    this.quietShot = false;
    // a bot reloads by itself; a bolt action chambers the next round by itself
    if (h.ammo === 0 && h.reserve > 0 && (h.bot || g.mode === 'bolt')) this.reload(h, now);
    // gunshots are loud (the pistol isn't; a silenced one never reaches him at all)
    if (!quiet && this.phase === 'hunt' && this.nearestV(h.p[0], h.p[2]).d < g.loud) this.alert('gunshot', h.p[0], h.p[2], 3, `Gunshot (${this.nameOf(h.id)})`, h.id);
    for (const hb of this.hiderBots.values()) if (flat(hb.h ? hb.h.p : h.p, h.p) < (quiet ? GR.GEAR.silencer.near : Math.max(14, g.loud))) hb.heard('shot', h.p, h.id);
  }

  /** What a hit with this gun takes off him (a sniper headshot: headFrac of his health (80%), however big the team). */
  gunDmg(g, part = 'head', v = null) {
    return g.headFrac && g.mode === 'bolt' && part === 'head' ? Math.max(g.dmg, Math.round(this.fracHp(v) * g.headFrac)) : g.dmg; // (fracHp: Colossus, the health before it was tripled: ./events.js)
  }

  reload(h, now) {
    const g = this.gunFor(h);
    if (h.status !== 'alive' || h.reloadUntil || g.mag == null || h.ammo >= g.mag || h.reserve <= 0 || this.handsFull(h)) return; // (not with a riot shield up, in a parcel or at the laptop)
    h.reloadUntil = now + g.reloadMs;
    this.emit('reloading', { id: h.id, until: h.reloadUntil, gun: g.id });
  }

  /** A reload done: the magazine in (or one more shell: a shotgun keeps going till it's full, or they shoot). */
  reloaded(h, now) {
    const g = this.gunFor(h);
    const take = Math.min(g.shells ? 1 : g.mag - h.ammo, h.reserve);
    h.ammo += take; h.reserve -= take;
    this.refill(h, take); // (unlimited ammo, an Event's: the reserve never goes down: ./events.js)
    h.reloadUntil = g.shells && h.ammo < g.mag && h.reserve > 0 ? now + g.reloadMs : 0;
    this.emit('ammo', { ammo: h.ammo, reserve: h.reserve, reloading: h.reloadUntil, shell: Boolean(g.shells) }, h.id);
  }

  // ------------------------------------------------------- the orbital strike
  /** Paint a target: delayMs later, the sky opens over it. */
  orbitalFire(h, d, now) {
    const g = G.GUNS.orbital;
    if (now < h.orbitalAt) return; // (a click's worth apart: there's no recharge)
    if (!Array.isArray(d) || !finite(d[0], d[1], d[2])) return;
    const len = Math.hypot(d[0], d[1], d[2]);
    if (!(len > 0.5)) return;
    const dir = [d[0] / len, d[1] / len, d[2] / len];
    const eye = [h.p[0], (h.f & 2 ? M.CROUCH_EYE : M.EYE) - 0.06, h.p[2]];
    const far = M.raycast3(this.map, eye, dir, 90, this.blockRects);
    const hit = this.shotHits(eye, dir, far);
    let x; let z;
    if (hit.parts.length) { const v = this.vs[hit.parts[0].vi]; x = v.x; z = v.z; } else {
      const t = Math.max(0, hit.t - 0.3); // (on the floor in front of a wall, so the wall goes too)
      x = eye[0] + dir[0] * t; z = eye[2] + dir[2] * t;
    }
    x = clamp(x, 0.4, this.map.W - 0.4); z = clamp(z, 0.4, this.map.D - 0.4);
    h.orbitalAt = now + g.fireMs;
    h.shotAt = now;
    h.stats.shots++;
    const s = { id: `o${++this.seq}`, by: h.id, x: round2(x), z: round2(z), at: now + g.delayMs, spin: round2(Math.random() * Math.PI * 2) };
    this.strikes.set(s.id, s);
    this.emit('orbital', { ...s, from: eye.map(round2), delay: g.delayMs, radius: g.radius });
    if (!h.bot) this.emit('mine', this.mine(h), h.id);
    this.addFeed('🛰️', `${this.nameOf(h.id)} called down an orbital strike`);
    this.alert('orbital', s.x, s.z, g.radius, 'The sky is opening', h.id);
    this.dirty = true;
  }

  updateStrikes(now) {
    for (const s of [...this.strikes.values()]) if (now >= s.at) { this.strikes.delete(s.id); this.strikeLands(s, now); }
  }

  /**
   * The beams land: every one of him in it (erased; the Lord only loses half his health: half of anything doesn't
   * count), the walls round it, and any blocks, ghosts, decoys and parcels.
   */
  strikeLands(s, now) {
    const g = G.GUNS.orbital;
    const map = this.map;
    const by = this.hiders.get(s.by);
    let hitV = false;
    for (const v of this.vs) {
      if (!['hunt', 'grab', 'eat', 'break', 'noclip', 'shift', 'jump', 'box'].includes(v.state)) continue;
      // anywhere in the blast, hips to head (the ball, the parcel he's in, his disguise: just where he is)
      const f = lookDir(v.yaw);
      const len = v.form === 'ball' || v.state === 'box' || v.disguise ? 0 : 1.6 * this.sizeOf(v); // (hips to head, × his size)
      if (segDist(s.x, s.z, v.x, v.z, v.x + f[0] * len, v.z + f[2] * len) >= g.radius) continue;
      hitV = true;
      if (v.disguise) this.undisguise(v, now, 'blast');
      const keep = 1 - (this.vtype(v).negate || 0);
      const dmg = keep < 1 ? Math.round(this.maxHp * keep) : v.hp;
      if (by) { by.stats.hits++; by.stats.dmg += Math.min(dmg, v.hp); }
      if (dmg < v.hp) {
        v.hp -= dmg; v.lastHitAt = now; v.flinchUntil = Math.max(v.flinchUntil, now + 1200);
        this.emit('hit', { by: s.by, vi: v.i, dmg, head: false, part: 'torso', hp: v.hp, gun: 'orbital', limbs: this.limbSnap(v) });
        this.weakCheck(v);
        continue;
      }
      this.emit('hit', { by: s.by, vi: v.i, dmg: v.hp, head: false, hp: 0, gun: 'orbital', limbs: this.limbSnap(v) });
      v.hp = 0;
      this.knockDown(v, s.by, now, 'orbital');
    }
    // the walls round it (never the outside wall, or one with a breaker on it)
    const keep = M.keepWalls(map);
    const walls = M.wallsNear(map, s.x, s.z, g.wallRadius, keep);
    if (walls.h.length || walls.v.length || walls.p.length) {
      M.breakWalls(map, walls);
      this.broken.h.push(...walls.h); this.broken.v.push(...walls.v); this.broken.p.push(...walls.p);
    }
    for (const [id, b] of [...this.blocks]) if (Math.hypot(M.center(b.c) - s.x, M.center(b.r) - s.z) < g.radius) this.removeBlock(id, 'blasted', s.by);
    this.objBlast(s.x, s.z, g.radius, 'blasted');
    for (const gh of [...this.ghosts.values()]) if (Math.hypot(gh.x - s.x, gh.z - s.z) < g.radius) this.removeGhost(gh.id, s.by);
    for (const dc of [...this.decoys.values()]) if (Math.hypot(dc.x - s.x, dc.z - s.z) < g.radius) this.removeDecoy(dc.id, s.by);
    this.parcelsHit(s.x, s.z, g.radius, 'blasted', s.by, now);
    // everyone near it felt that
    for (const o of this.aliveHiders()) {
      const d = Math.hypot(o.p[0] - s.x, o.p[2] - s.z);
      if (d < 16) this.addFear(o, 30 * (1 - d / 16), now);
    }
    this.emit('orbitalHit', { id: s.id, by: s.by, x: s.x, z: s.z, walls, verity: hitV });
    this.repathBots();
    for (const hb of this.hiderBots.values()) hb.path = null;
    this.dirty = true;
  }

  // -------------------------------------------------------------- abilities
  ready(v, k, now) { return now >= v.cds[k]; }

  /** Used: cooling down (for all of them, if it's one they share: ABILITY.team). */
  spend(v, k, now) {
    this.vCount(v, 'tricks'); // (an ability used: missions)
    const at = now + ABILITY[k].cd * 1000 * (ABILITY[k].fixed ? 1 : this.diff.cd * (this.cdMul[k] || 1)) * TR.mulOf(v.up, `v.${k}Cd`); // (his upgrades: engine/tree.js)
    for (const o of ABILITY[k].team ? this.vs : [v]) {
      o.cds[k] = at;
      if (o.id && !o.bot && !o.left) this.emit('cds', { cds: o.cds, vi: o.i }, o.id);
    }
  }

  fail(v, k, why) {
    if (v.id && !v.bot) this.emit('abilityFail', { k, why }, v.id);
    return false;
  }

  /** Where he's aiming (yaw/pitch from his head), on the floor or the first wall, up to range. */
  aimPoint(v, yaw, pitch, range) {
    const head = this.headOf(v);
    const f = lookDir(yaw, 0);
    const hl = 1.6 * this.sizeOf(v); // (his head's this far in front of his hips: × his size)
    let t = M.raycast(this.map, v.x, v.z, f[0], f[2], range + hl, this.blockRects) - hl;
    if (pitch < -0.05) t = Math.min(t, head[1] / Math.tan(-pitch) + hl);
    t = clamp(t - 0.4, 0.5, range);
    return { x: v.x + f[0] * (t + hl), z: v.z + f[2] * (t + hl) };
  }

  /** Use an ability. yaw/pitch: where he's looking. Returns true if it happened. */
  ability(v, k, yaw, pitch, now, target = null) {
    if (!ABILITY[k]) return false;
    if (ABILITY[k].type && ABILITY[k].type !== v.type) return this.fail(v, k, `Only ${VT.VTYPES[ABILITY[k].type].name} can do that.`);
    if (this.phase !== 'hunt') return this.fail(v, k, "They're still hiding. Count.");
    if (v.frozen) return this.fail(v, k, "You can't move.");
    if (v.stone) return this.fail(v, k, '👁️ They\'re looking at you. Wait till nobody is.'); // (Don't Blink: ./events.js)
    if (v.state === 'nuked') return false;
    if (now < (v.stunUntil || 0)) return this.fail(v, k, 'You\'re stunned.'); // (a riot shield broke on him)
    if (v.small && k !== 'lunge') return this.fail(v, k, '🧟 A small one has none of his tricks. Lunge, and bite.');
    if (v.giant) return this.fail(v, k, '🗿 Too big for tricks tonight. Walk through the walls, and stomp: attack with nobody in reach.'); // (Colossus: ./events.js)
    // too hurt (under a third of his health: G.WEAK): only his ball and his kill (climbing out of a parcel, or dropping a
    // disguise, isn't using anything)
    if (!this.canUse(v, k) && !(k === 'boxes' && v.state === 'box') && !(k === 'disguise' && v.disguise)) return this.fail(v, k, WEAK_WHY);
    if (k === 'decoys') return this.decoyAction(v, now); // (the Lord's: summoning them, or sending them away, any time)
    if (v.disguise && k === 'disguise') { this.undisguise(v, now, 'quiet'); return true; } // (again: himself again)
    if (v.disguise && UNDISGUISE.includes(k)) this.undisguise(v, now, 'quiet');
    if (k === 'form') return this.formAction(v, now); // (forms.js)
    if (k === 'boxes') return this.boxAction(v, now);
    // ({v:boxes}: his key for it, filled in by his browser: keys.js)
    if (v.state === 'box') { if (!FROM_BOX.includes(k)) return this.fail(v, k, 'Not from inside a parcel. Get out first ({v:boxes}).'); } else if (v.state !== 'hunt') return this.fail(v, k, "You can't do that right now.");
    if (v.form === 'ball' && NOT_BALL.includes(k)) return this.fail(v, k, 'Not as a ball. Grow first ({v:form}).');
    const forced = k === 'sabotage' && v.form === 'big' && (this.breakerInReach(v) || {}).hacked; // (a hacked breaker: he can rip it out any time: ./gear.js)
    if (!forced && !this.ready(v, k, now)) return this.fail(v, k, k === 'sabotage' && now < this.huntAt + ABILITY.sabotage.first * 1000 ? 'Not yet: the breakers are safe for the first 30 seconds of the hunt.' : 'Not ready yet.');
    if (k === 'lunge' && G.legDown(this.limbSnap(v), now)) return this.fail(v, k, 'Not with a leg down. It grows back soon.');
    yaw = num(yaw, v.yaw); pitch = clamp(num(pitch, 0), -1.5, 1.5);
    const map = this.map;
    switch (k) {
      case 'lunge':
        v.lungeUntil = now + Math.round(this.diff.lungeMs * TR.mulOf(v.up, 'v.lungeMs'));
        this.emit('lunge', { until: v.lungeUntil, vi: v.i });
        break;
      case 'sabotage': {
        if (this.eventId === 'warzone') return this.fail(v, k, "Not in Warzone: the breakers stay on."); // (he can't switch the lights off: ./warzone.js)
        if (!this.breakers.size) return this.fail(v, k, "There are no breakers on this floor.");
        if (this.exitOpen) return this.fail(v, k, "The exit's open: too late for that.");
        const b = this.breakerInReach(v);
        if (!b) return this.fail(v, k, "Get right up to a breaker that's on.");
        this.breakBreaker(v, b, now);
        break;
      }
      case 'flicker': {
        const A = ABILITY.flicker;
        const pt = target || this.aimPoint(v, yaw, pitch, A.range);
        const fl = { x: round2(pt.x), z: round2(pt.z), rad: A.radius, at: now, dark: now + 1300, until: now + 1300 + Math.round(A.darkMs * TR.mulOf(v.up, 'v.flickerMs')) };
        this.flickers.push(fl);
        this.emit('flicker', fl);
        for (const h of this.aliveHiders()) {
          if (Math.hypot(h.p[0] - fl.x, h.p[2] - fl.z) < fl.rad) {
            this.addFear(h, 12, now);
            this.emit('flashOut', { ms: 2500 }, h.id);
          }
        }
        break;
      }
      case 'ghost': {
        const A = ABILITY.ghost;
        const pt = target || this.aimPoint(v, yaw, pitch, A.range);
        const f = lookDir(v.yaw);
        let gx = v.x + f[0] * 1.2; let gz = v.z + f[2] * 1.2;
        if (M.blocked(map, gx, gz, 0.3)) { gx = v.x; gz = v.z; }
        const id = `g${++this.seq}`;
        const g = { id, x: gx, z: gz, yaw: v.yaw, until: now + Math.round(A.life * TR.mulOf(v.up, 'v.ghostMs')), path: null, goal: pt, wanderAt: 0, vi: v.i };
        g.path = M.findPath(map, { x: gx, z: gz }, pt, { rad: 0.4 }) || [];
        this.ghosts.set(id, g);
        this.emit('ghost', { id, x: round2(gx), z: round2(gz), yaw: round2(g.yaw), until: g.until, vi: v.i });
        break;
      }
      case 'noclip': {
        const A = ABILITY.noclip;
        const f = lookDir(yaw, 0);
        const t = M.raycast(map, v.x, v.z, f[0], f[2], A.reach + 0.6, null);
        if (t >= A.reach + 0.6) return this.fail(v, k, 'Get right up against a wall first.');
        let to = null;
        for (let d = t + M.WALL_T + 0.6; d <= t + A.depth + 0.6 && !to; d += 0.2) {
          const x = v.x + f[0] * d; const z = v.z + f[2] * d;
          if (x > 0.4 && z > 0.4 && x < map.W - 0.4 && z < map.D - 0.4 && !M.blocked(map, x, z, M.VERITY_R, this.solid())
            && this.aliveHiders().every((h) => Math.hypot(h.p[0] - x, h.p[2] - z) > 1.1)) to = { x, z }; // (not on top of anyone)
        }
        if (!to) return this.fail(v, k, "There's nothing on the other side.");
        v.state = 'noclip';
        v.until = now + 650;
        v.noclipTo = to;
        v.yaw = yaw;
        this.emit('noclip', { from: [round2(v.x), round2(v.z)], to: [round2(to.x), round2(to.z)], until: v.until, vi: v.i });
        break;
      }
      case 'sense': {
        const ms = Math.round(ABILITY.sense.ms * TR.mulOf(v.up, 'v.senseMs')); // (longer: engine/tree.js)
        for (const h of this.aliveHiders()) {
          this.reveal(h.id, ms);
          this.addFear(h, 12, now);
          this.emit('sensed', {}, h.id);
        }
        this.emit('sense', { until: now + ms, vi: v.i });
        break;
      }
      case 'blackout': {
        const A = ABILITY.blackout;
        this.blackout = { at: now, until: now + Math.round(A.ms * TR.mulOf(v.up, 'v.blackoutMs')) };
        this.emit('blackout', this.blackout);
        for (const h of this.aliveHiders()) this.addFear(h, 15, now);
        this.announce('🔌 The lights went out.');
        break;
      }
      case 'disguise':
        if (v.form !== 'big') return this.fail(v, k, 'Not as a ball. Grow first ({v:form}).');
        if (!this.disguise(v, now)) return this.fail(v, k, "There's nobody to look like.");
        break;
      case 'jump':
        this.jump(v, now);
        break;
      default:
        return false;
    }
    this.spend(v, k, now);
    this.dirty = true;
    return true;
  }

  // ------------------------------------------------------------ the types
  /**
   * Falsity looks like one of them for disguiseMs: their name, their gun, their walk (a living hider, never one right
   * by him: they'd see themselves). Their browsers just get one more of them (hiderSnap: '~' and his number) and
   * nothing about him; the other Veritys see him as he is. Returns false if there's nobody to look like.
   */
  disguise(v, now) {
    const near = ABILITY.disguise.near;
    const alive = this.aliveHiders();
    const far = alive.filter((h) => Math.hypot(h.p[0] - v.x, h.p[2] - v.z) > near);
    const pool = far.length ? far : alive;
    if (!pool.length) return false;
    const as = pick(pool);
    v.disguise = { as: as.id, until: now + Math.round(this.vtype(v).disguiseMs * TR.mulOf(v.up, `type.${v.type}.disguiseMs`)) };
    v.lungeUntil = 0;
    // (the rest of him know; of them, only whoever can see him right now gets to watch him change)
    const msg = { vi: v.i, on: true, as: as.id, x: round2(v.x), z: round2(v.z), until: v.disguise.until };
    for (const o of this.playedVs()) this.emit('disguise', msg, o.id);
    for (const h of this.aliveHiders()) {
      if (h.bot || Math.hypot(h.p[0] - v.x, h.p[2] - v.z) > 26) continue;
      if (M.los(this.map, [h.p[0], h.p[2]], [v.x, v.z], this.blockRects)) this.emit('disguise', { ...msg, until: 0, seen: true }, h.id);
    }
    this.dirty = true;
    return true;
  }

  /**
   * Himself again (why: 'time', 'quiet' (he dropped it, or anything else he did), 'grab', 'shot' (a bullet in it),
   * 'blast'). Everyone sees one of them turn into him.
   */
  undisguise(v, now, why = 'quiet', byId = null) {
    if (!v.disguise) return;
    const as = v.disguise.as;
    v.disguise = null;
    v.grabCd = why === 'shot' || why === 'blast' ? Math.max(v.grabCd, now + 1000) : v.grabCd; // (caught out: a moment)
    if (why === 'shot' || why === 'blast') v.flinchUntil = Math.max(v.flinchUntil, now + 900);
    this.emit('disguise', { vi: v.i, on: false, as, why, by: byId, x: round2(v.x), z: round2(v.z) });
    if (why === 'shot' && byId) this.addFeed('🎭', `${this.nameOf(byId)} shot ${this.nameOf(as)}... and it was ${this.vName(v)}`);
    for (const hb of this.hiderBots.values()) hb.heard('break', [v.x, 0, v.z]);
    this.dirty = true;
  }

  /**
   * Obesity's special: he crouches and jumps (he's in the air till ms later: no moving, no grabbing; a bullet still
   * finds him), and everyone close enough to hear it knows something's coming.
   */
  jump(v, now) {
    v.state = 'jump';
    v.until = now + ABILITY.jump.ms;
    v.lungeUntil = 0;
    this.emit('jump', { vi: v.i, x: round2(v.x), z: round2(v.z), until: v.until, r: ABILITY.jump.radius });
    for (const hb of this.hiderBots.values()) hb.heard('jump', [v.x, 0, v.z]);
  }

  /**
   * ...and down. Every wall within radius comes down (not the outside wall, nor the ones with a breaker or a switch on
   * them, nor the vault's), and every block and empty parcel; and everyone in it is crushed: dead, as if he'd eaten
   * them (their brain's in him: put him down and it falls out, so they can still be brought back). Not anyone he or
   * another of him has hold of, nor anyone just brought back. The other Veritys stay on their feet.
   */
  jumpLand(v, now) {
    const A = ABILITY.jump; const map = this.map;
    v.state = 'hunt';
    v.until = 0;
    v.grabCd = Math.min(v.grabCd, now);
    const keep = this.lordKeep || (this.lordKeep = M.keepWalls(map));
    const walls = M.wallsNear(map, v.x, v.z, A.radius, keep);
    if (walls.h.length || walls.v.length || walls.p.length) {
      M.breakWalls(map, walls);
      this.broken.h.push(...walls.h); this.broken.v.push(...walls.v); this.broken.p.push(...walls.p);
    }
    // (a riot shield that's up takes it instead: it breaks, and they live: ./gear.js)
    const crushed = this.aliveHiders().filter((h) => Math.hypot(h.p[0] - v.x, h.p[2] - v.z) < A.radius && now >= (h.invulnUntil || 0) && !this.shieldCrush(h, now));
    for (const h of crushed) if (this.boxed(h)) this.hiderBoxOut(h, now, 'crushed');
    for (const h of this.aliveHiders()) { const d = Math.hypot(h.p[0] - v.x, h.p[2] - v.z); if (d >= A.radius && d < A.radius * 3) this.addFear(h, 15 * (3 - d / A.radius), now); }
    for (const [id, b] of [...this.blocks]) if (Math.hypot(M.center(b.c) - v.x, M.center(b.r) - v.z) < A.radius) this.removeBlock(id, 'broken', null);
    this.objBlast(v.x, v.z, A.radius, 'crushed', null, v);
    for (const p of [...this.parcels.values()]) if (p.vi == null && !p.hi && Math.hypot(p.x - v.x, p.z - v.z) < A.radius) this.parcelGone(p.id, 'crushed');
    this.emit('jumpLand', { vi: v.i, x: round2(v.x), z: round2(v.z), r: A.radius, walls, crushed: crushed.map((h) => h.id) });
    for (const h of crushed) { this.stopHold(h); this.eaten(v, h, now, 'crushed'); }
    this.repathBots();
    for (const hb of this.hiderBots.values()) { hb.path = null; hb.heard('break', [v.x, 0, v.z]); }
    this.dirty = true;
  }

  /** Can a Verity stand here? (The Lord anywhere inside the level: walls don't stop him.) */
  blockedFor(v, x, z, rad = this.vRad(v)) {
    const map = this.map;
    if (this.vtype(v).walls && v.state !== 'box') return x < 0.35 || z < 0.35 || x > map.W - 0.35 || z > map.D - 0.35;
    return M.blocked(map, x, z, rad, this.solid());
  }

  /**
   * The Lord walking through the level: every wall he walks into comes down (not the outside one, nor the ones with a
   * breaker or a switch on them, nor the vault's: he goes through those, and they stay), and every block and empty
   * parcel in his way. Checked as he moves: round his hips and his head.
   */
  lordWalls(v, now) {
    if (!['hunt', 'grab', 'eat', 'break', 'noclip', 'shift', 'jump'].includes(v.state)) return;
    const last = v.wallAt || [NaN, NaN];
    if (Math.hypot(v.x - last[0], v.z - last[1]) < 0.25) return;
    v.wallAt = [v.x, v.z];
    const f = lookDir(v.yaw);
    const big = v.form === 'big' && !v.disguise;
    const k = v.giant ? E.COLOSSUS.walk : 1; const kh = this.sizeOf(v); // (Colossus: a much wider path: engine/events.js)
    const spots = big ? [[v.x, v.z, 1.0 * k], [v.x + f[0] * 1.5 * kh, v.z + f[2] * 1.5 * kh, 0.75 * k]] : [[v.x, v.z, 0.5]];
    const keep = this.lordKeep || (this.lordKeep = M.keepWalls(this.map));
    const walls = { h: [], v: [], p: [] };
    for (const [x, z, r] of spots) {
      const w = M.wallsNear(this.map, x, z, r, keep);
      for (const k of ['h', 'v', 'p']) for (const i of w[k]) if (!walls[k].includes(i)) walls[k].push(i);
    }
    if (walls.h.length || walls.v.length || walls.p.length) {
      M.breakWalls(this.map, walls);
      this.broken.h.push(...walls.h); this.broken.v.push(...walls.v); this.broken.p.push(...walls.p);
      this.emit('lordWalls', { vi: v.i, walls, x: round2(v.x), z: round2(v.z) });
      for (const o of this.aliveHiders()) { const d = Math.hypot(o.p[0] - v.x, o.p[2] - v.z); if (d < 12) this.addFear(o, 6 * (1 - d / 12), now); }
      this.repathBots();
      for (const hb of this.hiderBots.values()) hb.path = null;
    }
    for (const [id, b] of [...this.blocks]) {
      if (spots.some(([x, z, r]) => Math.hypot(M.center(b.c) - x, M.center(b.r) - z) < r + 1.0)) this.removeBlock(id, 'broken', null);
    }
    for (const [x, z, r] of spots) this.objBlast(x, z, r + 0.5, 'smashed', null, v); // (objects he walks into: ./objects.js)
    for (const p of [...this.parcels.values()]) if (p.vi == null && spots.some(([x, z, r]) => Math.hypot(p.x - x, p.z - z) < r + 0.3)) this.parcelGone(p.id, 'crushed');
  }

  /** The Lord's special: 25 copies of him all over the level (or, with them out, they go). */
  decoyAction(v, now) {
    if (this.decoys.size) { this.clearDecoys(now, 'sent'); return true; }
    if (v.state === 'box') return this.fail(v, 'decoys', 'Not from inside a parcel. Get out first ({v:boxes}).');
    const n = this.vtype(v).decoys || 25;
    const map = this.map; const solid = this.solid();
    const A = ABILITY.decoys;
    const cells = [];
    for (let r = 0; r < map.rows; r++) for (let c = 0; c < map.cols; c++) cells.push([c, r]);
    for (let i = cells.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [cells[i], cells[j]] = [cells[j], cells[i]]; }
    const spots = [];
    for (const away of [A.away, A.away * 0.5, 0]) {
      for (const [c, r] of cells) {
        if (spots.length >= n) break;
        const x = M.center(c); const z = M.center(r);
        if (M.blocked(map, x, z, M.VERITY_R + 0.05, solid) || (map.vault && map.vault.c === c && map.vault.r === r) || this.carCell(c, r)) continue;
        if (this.inPlay().some((h) => Math.hypot(h.p[0] - x, h.p[2] - z) < away)) continue;
        if (spots.some((p) => Math.hypot(p.x - x, p.z - z) < A.apart) || Math.hypot(v.x - x, v.z - z) < A.apart) continue;
        spots.push({ x, z });
      }
    }
    for (const sp of spots) {
      const id = `d${++this.seq}`;
      this.decoys.set(id, { id, x: sp.x, z: sp.z, yaw: Math.random() * Math.PI * 2, path: null, wanderAt: now + Math.random() * 3000, by: v.i });
    }
    this.decoysDirty = true;
    this.emit('decoys', { on: true, vi: v.i, list: this.decoySnap() });
    this.announce(`👑 ${this.vName(v)} called ${spots.length} more of himself. Only one of them is real.`);
    this.addFeed('👑', `${this.vName(v)} called ${spots.length} copies of himself`);
    this.spend(v, 'decoys', now);
    this.dirty = true;
    return true;
  }

  /** The Lord's copies go (sent away: why 'sent'; or the nuke, or he's not the Lord any more). */
  clearDecoys(now, why = 'sent') {
    const ids = [...this.decoys.keys()];
    this.decoys.clear();
    this.decoysDirty = true;
    this.emit('decoys', { on: false, ids, why });
    this.dirty = true;
  }

  /** One of them shot (or blasted): it glitches out of the world. */
  removeDecoy(id, byId = null) {
    const d = this.decoys.get(id);
    if (!d) return;
    this.decoys.delete(id);
    this.decoysDirty = true;
    this.emit('decoyGone', { id, by: byId, x: round2(d.x), z: round2(d.z) });
    this.dirty = true;
  }

  /** They wander, slowly, somewhere a few cells off, and again (no aim at all: they're harmless). */
  updateDecoys(now, dt) {
    const map = this.map;
    for (const d of this.decoys.values()) {
      if (!d.path || !d.path.length) {
        if (now < d.wanderAt) continue;
        d.wanderAt = now + 1500 + Math.random() * 4000;
        const c = clamp(M.cellOf(d.x) + Math.round(rand(-3, 3)), 0, map.cols - 1); const r = clamp(M.cellOf(d.z) + Math.round(rand(-3, 3)), 0, map.rows - 1);
        d.path = M.findPath(map, { x: d.x, z: d.z }, { x: M.center(c), z: M.center(r) }, { rad: 0.8, blocks: this.blockRects }) || [];
        continue;
      }
      const wp = d.path[0];
      const dx = wp.x - d.x; const dz = wp.z - d.z; const l = Math.hypot(dx, dz);
      const step = ABILITY.decoys.speed * (this.decoyForm(d) === 'ball' ? FORM.speed : 1) * dt; // (his ball rolls faster)
      if (l <= step) { d.x = wp.x; d.z = wp.z; d.path.shift(); } else { d.x += (dx / l) * step; d.z += (dz / l) * step; }
      if (l > 0.05) d.yaw = turnTo(d.yaw, Math.atan2(-dx, -dz), dt * 5);
      this.decoysDirty = true;
    }
  }

  /** Which form the Lord's copies are in: his (his ball, they're balls; grown, they're grown; mid-change, as he is). */
  decoyForm(d) {
    const v = this.vs[d.by];
    return v ? this.hitForm(v) : 'big';
  }

  decoySnap() {
    return [...this.decoys.values()].map((d) => [d.id, round2(d.x), round2(d.z), round2(d.yaw)]);
  }

  /** A jump scare: his face, his scream, and for a moment you can't aim. */
  scare(h, kind, now) {
    if (!h || h.status !== 'alive') return;
    h.terrorUntil = now + (kind === 'ghost' ? 1200 : 1500);
    this.stopHold(h);
    this.addFear(h, kind === 'ghost' ? 25 : 35, now);
    this.emit('scared', { kind, until: h.terrorUntil }, h.id);
    this.emit('scaredNear', { id: h.id, kind, x: h.p[0], z: h.p[2] });
  }

  updateGhosts(now, dt) {
    const map = this.map;
    for (const g of [...this.ghosts.values()]) {
      if (now >= g.until) { this.removeGhost(g.id, null); continue; }
      // walk (through blocks: it's a ghost)
      if (!g.path || !g.path.length) {
        if (now >= g.wanderAt) {
          g.wanderAt = now + 4000;
          const prey = g.haunt && Math.random() < 0.55 ? this.aliveHiders() : [];
          if (prey.length) {
            // a Haunted ghost drifts toward someone (roughly)
            const h = prey[Math.floor(Math.random() * prey.length)];
            const to = { x: clamp(h.p[0] + rand(-3, 3), 1, map.W - 1), z: clamp(h.p[2] + rand(-3, 3), 1, map.D - 1) };
            g.path = M.findPath(map, g, to, { rad: 0.4 }) || [];
          } else {
            const c = clamp(M.cellOf(g.x) + Math.round(rand(-3, 3)), 0, map.cols - 1); const r = clamp(M.cellOf(g.z) + Math.round(rand(-3, 3)), 0, map.rows - 1);
            g.path = M.findPath(map, g, { x: M.center(c), z: M.center(r) }, { rad: 0.4 }) || [];
          }
        }
      } else {
        const wp = g.path[0];
        const dx = wp.x - g.x; const dz = wp.z - g.z; const d = Math.hypot(dx, dz);
        const step = ABILITY.ghost.speed * dt;
        if (d <= step) { g.x = wp.x; g.z = wp.z; g.path.shift(); } else { g.x += (dx / d) * step; g.z += (dz / d) * step; }
        if (d > 0.05) g.yaw = Math.atan2(-dx, -dz);
      }
      // it finds someone: a shriek, and he knows where they are
      for (const h of this.aliveHiders()) {
        const d = Math.hypot(h.p[0] - g.x, h.p[2] - g.z);
        if (d < 2.2 || (d < 5.5 && M.los(map, [g.x, g.z], [h.p[0], h.p[2]], this.blockRects))) {
          this.scare(h, 'ghost', now);
          this.reveal(h.id, 6000);
          this.alert('ghost', h.p[0], h.p[2], 0, `Your ghost found ${this.nameOf(h.id)}`, h.id);
          this.emit('ghostScream', { id: g.id, victim: h.id, x: round2(g.x), z: round2(g.z) });
          this.ghosts.delete(g.id);
          this.dirty = true;
          break;
        }
      }
    }
  }

  removeGhost(id, byId) {
    if (!this.ghosts.has(id)) return;
    this.ghosts.delete(id);
    this.emit('ghostGone', { id, by: byId });
    this.dirty = true;
  }

  /**
   * Something he shouts (from wherever he is: so never by itself while he's hiding in a parcel, or looking like one of
   * them; his player shouting gives away where he is, and that's the end of a disguise).
   */
  taunt(v, i = null, loud = false, byPlayer = false) {
    const now = Date.now();
    if ((v.state === 'box' || v.disguise) && !byPlayer) return false;
    if (v.state === 'nuked' || v.state === 'gone') return false;
    if (this.eventId === 'dontblink') return false; // (Don't Blink: he makes no sound)
    if (!loud && now - v.tauntAt < 3500) return false;
    if (v.disguise) this.undisguise(v, now, 'quiet');
    v.tauntAt = now;
    const idx = i == null ? Math.floor(Math.random() * TAUNTS.length) : clamp(i | 0, 0, TAUNTS.length - 1);
    this.emit('taunt', { i: idx, text: TAUNTS[idx], x: round2(v.x), z: round2(v.z), loud, vi: v.i, type: v.type });
    return true;
  }

  // ------------------------------------------------------------------ blocks
  canPlace(h, c, r) {
    const map = this.map;
    if (!M.inside(map, c, r)) return 'Not there.';
    const id = M.cellId(map, c, r);
    if (this.blocks.has(id)) return "There's already a block there.";
    const cx = M.center(c); const cz = M.center(r);
    if (Math.hypot(h.p[0] - cx, h.p[2] - cz) > M.CELL * 1.75) return 'Too far away.';
    const rc = M.blockRect(c, r);
    const touches = (x, z, rad) => x + rad > rc[0] && x - rad < rc[2] && z + rad > rc[1] && z - rad < rc[3];
    if (touches(h.p[0], h.p[2], M.HIDER_R)) return "You're standing there.";
    for (const o of this.hiders.values()) if ((o.status === 'alive' || o.status === 'grabbed') && touches(o.p[0], o.p[2], M.HIDER_R)) return 'Someone is standing there.';
    for (const pc of this.parcels.values()) if (touches(pc.x, pc.z, PARCEL.half)) return "There's a parcel there."; // (the one he's in too: same words)
    for (const v of this.vs) if (v.state !== 'box' && !['gone', 'nuked'].includes(v.state) && touches(v.x, v.z, v.form === 'ball' || v.disguise ? 0.4 : 1.2)) return "He's right there.";
    if (map.lift && map.lift.c === c && map.lift.r === r) return 'Not in the elevator.';
    if (map.exit && map.exit.c === c && map.exit.r === r) return map.exit.lift ? 'Not in front of the elevator.' : 'Not in front of the exit.';
    if (map.breakers.some((b) => b.c === c && b.r === r)) return 'Not on top of a breaker.';
    if (map.vault && ((map.vault.c === c && map.vault.r === r) || map.vault.switches.some((b) => b.c === c && b.r === r))) return map.vault.c === c && map.vault.r === r ? 'Not in the vault.' : 'Not on top of a switch.';
    for (const it of this.items.values()) if (touches(it.x, it.z, 0.1)) return "There's something on the floor there.";
    const cw = this.cashCellWhy(c, r); if (cw) return cw; // (Cashout: ./cashout.js)
    // pillars poke into cells: fine, the block is cardboard (it fits round them)
    return null;
  }

  removeBlock(id, how, byId = null) {
    const b = this.blocks.get(id);
    if (!b) return;
    this.blocks.delete(id);
    this.blockRects.delete(id);
    this.objDirty = true;
    this.emit('blockGone', { c: b.c, r: b.r, how, by: byId });
    if (how === 'broken') for (const hb of this.hiderBots.values()) hb.heard('break', [M.center(b.c), 0, M.center(b.r)]);
    const owner = how === 'broken' && this.hiders.get(b.by);
    if (owner) owner.stats.walled = (owner.stats.walled || 0) + 1; // (he had to tear through it: missions)
    this.repathBots();
    this.dirty = true;
  }

  startBreak(v, id, now) {
    const b = this.blocks.get(id);
    if (!b || v.state !== 'hunt' || v.form !== 'big') return false; // (the ball just bumps into them)
    if (this.vtype(v).walls) { this.removeBlock(id, 'broken'); return true; } // (the Lord doesn't even slow down)
    if (v.disguise) this.undisguise(v, now, 'quiet');
    const rc = M.blockRect(b.c, b.r);
    const dx = Math.max(rc[0] - v.x, 0, v.x - rc[2]); const dz = Math.max(rc[1] - v.z, 0, v.z - rc[3]);
    if (Math.hypot(dx, dz) > M.VERITY_R + 1.5) return false;
    v.state = 'break';
    v.until = now + this.breakMs * (b.kit ? (typeof b.kit === 'number' ? b.kit : GR.GEAR.barricade.mul) : 1); // (one of a Barricade Kit's: built properly: ./gear.js)
    v.breaking = id;
    v.lungeUntil = 0;
    this.emit('breaking', { c: b.c, r: b.r, until: v.until, vi: v.i });
    return true;
  }

  // ------------------------------------------------------------------ actions
  onAction(playerId, type, p) {
    if (!p || typeof p !== 'object') p = {};
    if (type === 'resync') { // (a browser still waiting to hear which round it's in: client.js rush)
      const seen = this.resyncAt || (this.resyncAt = new Map());
      if (Date.now() - (seen.get(playerId) || 0) > 2000) { seen.set(playerId, Date.now()); this.sync(playerId); }
      return;
    }
    if (this.phase === 'ride') return; // (in the elevator, on the way up: nothing to do but wait)
    if (this.tv && type !== 'vote') return; // (The Turncoat: a vote's on, the round's stopped: voting's all anyone can do: ./turncoat.js)
    const now = Date.now();
    const v = this.verityOf(playerId);
    if (v) { if (!v.bot) this.verityAction(v, type, p, now); return; }
    const h = this.hiders.get(playerId);
    if (!h || h.bot) return;
    this.hiderAction(h, type, p, now);
  }

  hiderAction(h, type, p, now) {
    if (h.status === 'zombie') { if (type === 'move') this.zombieMove(h, p, now); return; } // (Infection's zombies: walking is all they do; touching's the server's: ./events.js)
    const alive = h.status === 'alive';
    const map = this.map;
    // in one of his parcels (./gear.js): looking round, their ability key (out again), and nothing else
    if (alive && this.boxed(h) && !['gear', 'getup', 'ping', 'vote'].includes(type)) {
      if (type === 'move' && Array.isArray(p.r) && finite(p.r[0], p.r[1])) {
        h.r = [Math.round(p.r[0] * 1000) / 1000, clamp(Math.round(p.r[1] * 1000) / 1000, -1.55, 1.55)];
        h.moveAt = now;
        if ((p.s | 0) === h.tpSeq && Array.isArray(p.p) && finite(p.p[0], p.p[2]) && Math.hypot(p.p[0] - h.p[0], p.p[2] - h.p[2]) > 0.3 && now - (h.tpAt || 0) > 400) { h.tpAt = now; this.tp(h, h.p[0], h.p[2]); }
        this.dirty = true;
      }
      return;
    }
    if (this.objHandsFull(h, type, p)) return; // (carrying an object: both hands full: ./objects.js)
    if (this.eventId === 'warzone' && now < h.invulnUntil && ['shoot', 'flame', 'melee', 'throw'].includes(type)) h.invulnUntil = now; // (Warzone: attacking ends your protection)
    switch (type) {
      case 'objGrab': case 'objPut': case 'objToss':
        this.objAction(h, type, p, now);
        return;
      case 'gear': {
        // their ability (the armory's other slot: ./gear.js)
        const was = h.gs ? { on: Boolean(h.gs.on), box: Boolean(h.gs.box), hack: Boolean(h.gs.hack) } : null; // (missions: what they set off)
        if (this.gearAction(h, p, now) === true && was) this.gearUsed(h, was);
        return;
      }
      case 'getup': {
        // swatted: every press of their get-up key gets them up sooner (SWAT: 5 s, 3 at the soonest)
        const G = h.getUp;
        if (!alive || !G || now >= (h.knockedUntil || 0) || now - G.last < SWAT.gap) return;
        G.last = now;
        const was = h.knockedUntil;
        h.knockedUntil = Math.max(G.min, was - SWAT.press);
        if (h.dazedUntil === was) h.dazedUntil = h.knockedUntil; // (unless a blast has them dazed for longer)
        h.swatSafe = h.knockedUntil + SWAT.grace;
        this.emit('getup', { until: h.dazedUntil }, h.id);
        return;
      }
      case 'move': {
        if (!alive || !Array.isArray(p.p) || !Array.isArray(p.r) || !finite(p.p[0], p.p[2], p.r[0], p.r[1])) return;
        if ((p.s | 0) !== h.tpSeq) return; // from before we moved them
        if (h.knock || h.crawl) return; // (flying back from his swat: the server has them till they land. Shrunk: in a mouse hole, till they're out the other end)
        if (now < h.dazedUntil && Math.hypot(p.p[0] - h.p[0], p.p[2] - h.p[2]) > 0.25) { if (now - (h.tpAt || 0) > 400) { h.tpAt = now; this.tp(h, h.p[0], h.p[2]); } return; } // (knocked silly)
        const nx = clamp(p.p[0], -4, map.W + 4); const nz = clamp(p.p[2], -4, map.D + 4);
        const dts = Math.max(0.05, (now - h.moveAt) / 1000);
        const d = Math.hypot(nx - h.p[0], nz - h.p[2]);
        if (d > SPEED.run * this.runMul * 1.6 * dts + 0.8 || M.blocked(map, nx, nz, 0.1, this.solid()) || this.objStops(h.p[0], h.p[2], nx, nz)) { // (objects: ./objects.js)
          if (now - (h.tpAt || 0) > 400) { h.tpAt = now; this.tp(h, h.p[0], h.p[2]); }
          return;
        }
        h.p = [round2(nx), 0, round2(nz)];
        h.r = [Math.round(p.r[0] * 1000) / 1000, clamp(Math.round(p.r[1] * 1000) / 1000, -1.55, 1.55)];
        h.f = (p.f | 0) & 255; // 1 light, 2 crouch, 4 run, 8 moving, 16 laser, 32 scope, 64 reloading, 128 placing
        h.moveAt = now;
        // (holding a breaker, doing its job or bringing someone back: walking off lets go of it, just coming to a stop
        // doesn't: the first press of E used to slip because of that)
        if ((h.holding || h.task || h.reviving || h.arming || h.opening || h.prying || h.fitting) && h.holdFrom && Math.hypot(h.p[0] - h.holdFrom[0], h.p[2] - h.holdFrom[1]) > 0.6) { this.stopHold(h); this.stopRevive(h); }
        this.dirty = true;
        if (this.exitOpen) this.escape(h, now);
        break;
      }
      case 'shoot':
        if (Array.isArray(p.d) && finite(p.d[0], p.d[1], p.d[2])) this.shoot(h, p, now);
        break;
      case 'flame': // (the flamethrower's trigger, down or up: ./flame.js)
        this.flameAction(h, p, now);
        break;
      case 'melee': // (a punch or a shoulder: ./rpg.js)
        this.melee(h, p, now);
        break;
      case 'gun': {
        // swapping guns (one they own): only while they're hiding; it's what they bring next time either way
        const id = String(p.id || '');
        if (!alive || !G.GUNS[id]) return;
        if (this.eventId === 'roulette') { this.emit('nope', { text: '🎰 The wheel picks your gun this round.' }, h.id); return; }
        if (this.eventId === 'warzone') { this.emit('nope', { text: '⚔️ Everyone starts with the carbine tonight: better guns are lying around the level.' }, h.id); return; }
        const wallet = this.room.manager && this.room.manager.wallet;
        const pl = this.player(h.id);
        const staff = Boolean(pl && pl.staff);
        if (!wallet || !wallet.owns(h.id, 'runfromverity', id, staff)) { this.emit('nope', { text: "That one isn't yours yet. Unlock it in Upgrade Development." }, h.id); return; }
        if (!RunFromVerity.gunOk(wallet, h.id, id, staff)) { this.emit('nope', { text: `The ${G.GUNS[id].name} is unavailable right now: it's being reworked.` }, h.id); return; }
        try { wallet.equip(h.id, 'runfromverity', id, staff); wallet.push(h.id); } catch { /* (it's theirs: can't fail) */ }
        if (this.phase !== 'hide' || this.floorI > 0) { this.emit('nope', { text: "You'll have it next round (you can only swap guns while you're hiding at the start)." }, h.id); return; }
        if (h.gun !== id) this.arm(h, id);
        break;
      }
      case 'reload':
        this.reload(h, now);
        break;
      case 'place': {
        if (!alive) return;
        if (h.blocks <= 0) { this.emit('nope', { text: 'No blocks left.' }, h.id); return; }
        if (this.eventId === 'cardboard' && now - (h.placeAt || 0) < 650) return; // (endless, but a moment apart)
        const c = p.c | 0; const r = p.r | 0;
        const why = this.canPlace(h, c, r);
        if (why) { this.emit('nope', { text: why }, h.id); return; }
        this.placeBlock(h, c, r, now);
        break;
      }
      case 'reclaim': {
        if (!alive) return;
        const id = M.cellId(map, p.c | 0, p.r | 0);
        const b = this.blocks.get(id);
        if (!b || !M.inside(map, p.c | 0, p.r | 0)) return;
        // (anyone's: whoever put it down, any of them can pick it up, owner's ask 2026-11-17)
        if (Math.hypot(h.p[0] - M.center(b.c), h.p[2] - M.center(b.r)) > M.CELL * 1.6) return;
        h.blocks = Math.max(h.blocks, Math.min(8, h.blocks + 1)); // (never fewer: Cardboard Kingdom's endless boxes stay endless)
        this.removeBlock(id, 'reclaimed', h.id);
        this.emit('mine', this.mine(h), h.id);
        break;
      }
      case 'pickup': {
        const it = this.items.get(String(p.id || ''));
        if (!alive || !it || Math.hypot(h.p[0] - it.x, h.p[2] - it.z) > M.REACH + 0.3) return;
        this.pickup(h, it);
        break;
      }
      case 'breaker': {
        if (!alive) return;
        const b = this.switchOf(String(p.id || ''));
        if (p.done) { this.finishTask(h, b, now); break; }
        if (p.on || p.task) {
          if (!b || b.done || Math.hypot(h.p[0] - b.x, h.p[2] - b.z) > M.REACH + 0.6) {
            if (!h.bot) this.emit('holdStop', { id: b ? b.id : null, why: b && b.done ? 'done' : 'far' }, h.id);
            return;
          }
          this.stopHold(h, false);
          h.holdFrom = [h.p[0], h.p[2]];
          if (p.task && !b.broken) h.task = { id: b.id, kind: b.task, at: now }; else h.holding = b.id; // (fixing one he broke: always holding E)
          this.emit('breaker', { id: b.id, p: round2(b.progress / this.diff.breaker), working: true });
          // switching a breaker is loud: he hears it if he's anywhere close
          this.noise(h.p[0], h.p[2], 22, { kind: 'noise', x: h.p[0], z: h.p[2], r: 2, about: h.id, at: now });
        } else this.stopHold(h, false);
        break;
      }
      case 'throw':
        if (alive) this.throwTnt(h, p.d, now);
        break;
      case 'nuke':
        // the button in the vault: held down (E) by enough of them at once, it launches
        if (!p.on) { this.stopArm(h, false); if (this.vault) this.updateButton(now); break; }
        this.startArm(h, now);
        break;
      case 'vaultDoor':
        // the vault's door: held (E) for ten seconds with every switch on, it opens
        if (p.on) this.startDoor(h, now); else this.stopDoor(h, false);
        break;
      case 'pry':
        // floor 2: the elevator's jammed doors, from inside (held, E: ./parts.js)
        if (p.on) this.startPry(h, now); else this.stopPry(h, false);
        break;
      case 'fit':
        // floor 2: the part you're carrying, into the panel at the back of the car (held, E)
        if (p.on) this.startFit(h, now); else this.stopFit(h, false);
        break;
      case 'liftGo':
        // floor 2: its button (once it's fixed): it goes when everyone still alive is in
        this.pressButton(h, now);
        break;
      case 'drop':
        // putting down what you're carrying (a part; Cashout's cash box: ./cashout.js)
        if (alive && h.part) this.dropPart(h, true);
        else if (alive && this.heist && this.heist.carrier === h.id) this.dropLoot(h, true);
        break;
      case 'revive':
        if (p.on) { if (!this.startRevive(h, String(p.id || ''), now)) this.emit('revive', { id: String(p.id || ''), by: h.id, p: 0, working: false }, h.id); } // (refused: so their browser stops waiting)
        else this.stopRevive(h);
        break;
      case 'drink':
        this.drink(h, now);
        break;
      case 'open': // a parcel (forms.js)
        if (alive) this.openParcel(h, String(p.id || ''), now);
        break;
      case 'escape':
        this.escape(h, now);
        break;
      case 'mirror': // (The Other Side: their use key at a mirror: ./events.js)
        if (alive) this.useMirror(h, null, now);
        break;
      case 'hole': // (Shrunk: they walked into a mouse hole: through it: ./events.js)
        if (alive && Number.isInteger(p.i)) this.holeCrawl(h, p.i, now);
        break;
      case 'cash': // (Cashout: their use key on the vault, the cash box, the cashout: ./cashout.js)
        if (alive && this.eventId === 'cashout') this.cashAction(h, { op: String(p.op || '') }, now);
        break;
      case 'turn': // (The Turncoat: the turncoat's tricks: ./turncoat.js)
        this.turnAction(h, p || {}, now);
        break;
      case 'vote': // (The Turncoat: calling a vote, and voting: ./turncoat.js)
        this.voteAction(h, p || {}, now);
        break;
      case 'ping': {
        if (!alive || now - h.pingAt < 900 || !finite(p.x, p.y, p.z)) return;
        h.pingAt = now;
        const pt = { by: h.id, x: round2(clamp(p.x, -4, map.W + 4)), y: round2(clamp(p.y, 0, M.CEIL)), z: round2(clamp(p.z, -4, map.D + 4)), kind: p.kind === 'verity' ? 'verity' : 'here' };
        for (const pl of this.room.players) if (!this.verityOf(pl.id)) this.emit('teamPing', pt, pl.id);
        break;
      }
      default:
    }
  }

  placeBlock(h, c, r, now) {
    const id = M.cellId(this.map, c, r);
    h.placeAt = now;
    if (this.eventId === 'cardboard') {
      // endless boxes: past the limit, the oldest one on the level crumbles
      if (this.blocks.size >= BLOCK_LIMIT) {
        const oldest = [...this.blocks.entries()].sort((a, b) => a[1].at - b[1].at)[0];
        if (oldest) this.removeBlock(oldest[0], 'crumbled');
      }
    } else h.blocks--;
    h.stats.blocks++;
    this.blocks.set(id, { c, r, by: h.id, at: now, ...(this.gearIs(h, 'barricade') ? { kit: this.gearDef(h, 'barricade').mul } : {}) }); // (a Barricade Kit's: sturdier, by its own ×: ./gear.js)
    this.blockRects.set(id, M.blockRect(c, r));
    this.objDirty = true;
    this.emit('block', { c, r, by: h.id, ...(this.blocks.get(id).kit ? { kit: 1 } : {}) });
    if (!h.bot) this.emit('mine', this.mine(h), h.id);
    if (this.phase === 'hunt') this.noise(h.p[0], h.p[2], 24, { kind: 'noise', x: M.center(c), z: M.center(r), r: 3, about: h.id, at: now });
    this.repathBots();
    this.dirty = true;
  }

  pickup(h, it) {
    if (it.kind === 'present') { this.openPresent(h, it); return; } // (winter: ./season.js. Not an item picked up, for the missions)
    if (h.obj && it.kind === 'part') { if (!h.bot) this.emit('nope', { text: 'Your hands are full. Put it down first ({h:grab}).' }, h.id); return; } // (an object in their arms: ./objects.js)
    switch (it.kind) {
      case 'ammo': {
        // a box is worth about a wound whatever you carry (a sniper round: one)
        let add = G.boxRounds(h.gun, it.amount);
        if (this.gearIs(h, 'excess')) add = Math.ceil(add * this.gearDef(h, 'excess').mul); // (Bullet Excess: half as much again)
        if (add && TR.mulOf(h.up, 'guns.box') !== 1) add = Math.ceil(add * TR.mulOf(h.up, 'guns.box')); // (a scavenger: engine/tree.js)
        if (!add) { this.emit('nope', { text: "Your gun doesn't need ammo." }, h.id); return; }
        if (h.reserve >= G.maxReserve(h.gun)) { this.emit('nope', { text: "You can't carry any more." }, h.id); return; }
        h.reserve = Math.min(G.maxReserve(h.gun), h.reserve + add);
        h.stats.items++;
        this.items.delete(it.id);
        this.emit('itemGone', { id: it.id, by: h.id, kind: it.kind, amount: add });
        if (!h.bot) this.emit('mine', this.mine(h), h.id);
        return;
      }
      case 'water': if (h.water >= 3) { this.emit('nope', { text: "You can't carry any more." }, h.id); return; } h.water++; break;
      case 'blocks': if (h.blocks >= 8) { this.emit('nope', { text: "You can't carry any more." }, h.id); return; } h.blocks = Math.min(8, h.blocks + 2); break;
      case 'battery': break; // the flashlight's battery lives in their browser
      case 'tnt': if (h.tnt >= TNT.max) { this.emit('nope', { text: "You can't carry any more." }, h.id); return; } h.tnt++; break;
      case 'brain':
        if (!this.brainOut(it.owner)) { this.items.delete(it.id); this.emit('itemGone', { id: it.id, by: null, kind: 'brain', owner: it.owner }); return; }
        if (h.brain) { this.emit('nope', { text: "You've already got a brain to take back." }, h.id); return; }
        h.brain = it.owner;
        this.addFeed('🧠', `${this.nameOf(h.id)} has ${this.nameOf(it.owner)}'s brain`);
        break;
      case 'cash':
        // Payday: theirs if they live; he hears it
        h.cash = (h.cash || 0) + it.amount;
        h.stats.cash = (h.stats.cash || 0) + it.amount; // (picked up in all: missions)
        if (this.phase === 'hunt') this.alert('cash', h.p[0], h.p[2], 2, `Cash rustling (${this.nameOf(h.id)})`, h.id);
        break;
      case 'part':
        // floor 2: one of the elevator's parts (one at a time: ./parts.js)
        if (!PT.PARTS[it.part] || !this.takePart(h, it)) return;
        break;
      case 'gun':
        // a supply drop's gun: theirs for the round (the same gun again: its ammo)
        if (!G.GUNS[it.gun]) return;
        if (h.gun === it.gun) { const [a, r] = G.startAmmo(it.gun, this.carbineAmmo, this.gunFor(h).mag); h.reserve = Math.min(G.maxReserve(it.gun), h.reserve + a + r); } else this.arm(h, it.gun);
        break;
      default: return;
    }
    h.stats.items++;
    this.items.delete(it.id);
    this.emit('itemGone', { id: it.id, by: h.id, kind: it.kind, amount: it.amount, gun: it.gun || null, owner: it.owner || null, ...(it.part ? { part: it.part } : {}) });
    if (!h.bot) this.emit('mine', this.mine(h), h.id);
  }

  drink(h, now) {
    if (h.status !== 'alive' || h.water <= 0) return;
    h.water--;
    h.fear = Math.max(0, h.fear - 55);
    h.calmUntil = now + 8000;
    this.emit('drank', { id: h.id });
    if (!h.bot) this.emit('mine', this.mine(h), h.id);
  }

  verityAction(v, type, p, now) {
    const map = this.map;
    if (v.state === 'nuked') return; // (gone for good)
    switch (type) {
      case 'move': {
        if (!Array.isArray(p.p) || !Array.isArray(p.r) || !finite(p.p[0], p.p[2], p.r[0], p.r[1])) return;
        if ((p.s | 0) !== v.tpSeq) return;
        // (pinning or eating someone, he's frozen over them: no turning, no aiming his head, so his hit parts stay where
        // everyone sees him; his browser holds still too: seeker.js)
        if (!this.killing(v)) {
          v.yaw = Math.round(p.r[0] * 1000) / 1000;
          v.pitch = clamp(Math.round(p.r[1] * 1000) / 1000, -1.5, 1.5);
        }
        v.f = (p.f | 0) & 15; // 1 first-person, 2 map open
        this.dirty = true;
        if (v.state === 'box' && !v.frozen) {
          // shuffling along in a parcel (slowly)
          const nx = clamp(p.p[0], 0.4, map.W - 0.4); const nz = clamp(p.p[2], 0.4, map.D - 0.4);
          const dts = Math.max(0.05, (now - v.moveAt) / 1000);
          if (Math.hypot(nx - v.x, nz - v.z) > PARCEL.creep * 1.6 * dts + 0.35 || M.blocked(map, nx, nz, 0.25, this.solid())) {
            if (now - (v.tpAt || 0) > 400) { v.tpAt = now; this.tp(v, v.x, v.z); }
            return;
          }
          v.x = round2(nx); v.z = round2(nz); v.moveAt = now;
          return;
        }
        if (v.state !== 'hunt' || v.frozen || v.stone || now < (v.stunUntil || 0) || now < (v.dropUntil || 0)) { // (stone: Don't Blink; a riot shield broke on him: stunned; dropping out of a vent)
          if (Math.hypot(p.p[0] - v.x, p.p[2] - v.z) > 0.6 && now - (v.tpAt || 0) > 400) { v.tpAt = now; this.tp(v, v.x, v.z); }
          return;
        }
        const nx = clamp(p.p[0], 0.3, map.W - 0.3); const nz = clamp(p.p[2], 0.3, map.D - 0.3);
        const dts = Math.max(0.05, (now - v.moveAt) / 1000);
        const sp = Math.max(this.lungeOf(v), v.form === 'ball' ? this.ballOf(v) : this.crawlOf(v) * 1.25) * this.limbMul(v, now); // (slower with limbs down; his ball rolls faster)
        const d = Math.hypot(nx - v.x, nz - v.z);
        if (d > sp * 1.5 * dts + 0.9 || (this.vtype(v).walls ? this.blockedFor(v, nx, nz) : M.blocked(map, nx, nz, 0.2, this.solid()) || this.objStopsHim(v.x, v.z, nx, nz))) { // (a barricade of objects: ./objects.js)
          if (now - (v.tpAt || 0) > 400) { v.tpAt = now; this.tp(v, v.x, v.z); }
          return;
        }
        if (d > 0.01) v.stepAt = now;
        v.x = round2(nx); v.z = round2(nz); v.moveAt = now;
        break;
      }
      case 'attack': {
        if (this.eventId === 'warzone' && v.state === 'hunt') v.rageUntil = Math.min(v.rageUntil, now); // (Warzone: attacking ends his protection)
        // in a parcel: out of it, at them
        if (v.state === 'box') { if (this.phase === 'hunt' && !v.frozen) this.climbOut(v, now, 'burst'); return; }
        if (v.state !== 'hunt' || now - v.attackAt < 700 || this.phase !== 'hunt' || v.form !== 'big' || v.stone || now < (v.stunUntil || 0) || now < (v.dropUntil || 0)) return;
        v.attackAt = now;
        let best = null; let bd = Infinity;
        for (const h of this.aliveHiders()) {
          if (this.boxed(h)) continue; // (in a parcel: tear it open first)
          const d = Math.hypot(h.p[0] - v.x, h.p[2] - v.z);
          if (d < bd) { bd = d; best = h; }
        }
        if (!(best && this.tryGrab(v, best.id, now))) {
          if (this.vOpenParcel(v, now)) break; // (nobody to take, but a parcel in reach: he tears it open: ./gear.js)
          if (v.giant && this.stomp(v, now)) break; // (Colossus: a stomp instead of a swipe: ./events.js)
          this.vSmash(v, now); // (and anything lying right in front of him: ./objects.js)
          if (v.disguise) this.undisguise(v, now, 'quiet'); // (a swipe at nothing: that's him, all right)
          this.emit('swipe', { x: round2(v.x), z: round2(v.z), yaw: round2(v.yaw), vi: v.i });
        }
        break;
      }
      case 'ability':
        if (this.eventId === 'warzone' && v.state === 'hunt') v.rageUntil = Math.min(v.rageUntil, now); // (an ability ends his protection)
        if (typeof p.k === 'string' && Array.isArray(p.r)) this.ability(v, p.k, Number(p.r[0]), Number(p.r[1]), now);
        break;
      case 'break': {
        const id = M.cellId(map, p.c | 0, p.r | 0);
        if (M.inside(map, p.c | 0, p.r | 0)) this.startBreak(v, id, now);
        break;
      }
      case 'taunt':
        this.taunt(v, Number.isFinite(p.i) ? p.i : null, false, true);
        break;
      case 'steal': // (Cashout: his smash key held at the cashout while it counts: ./cashout.js)
        if (this.eventId === 'cashout') this.cashSteal(v, Boolean(p.on), now);
        break;
      case 'mirror': // (The Other Side: his mirror key: ./events.js)
        if (v.state === 'hunt') this.useMirror(null, v, now);
        break;
      case 'comeback':
        if (v.state === 'gone' && v.options && Number.isInteger(p.i) && v.options[p.i]) {
          v.pick = p.i;
          this.emit('comeback', { options: v.options, back: v.backAt, pick: v.pick, vi: v.i }, v.id);
        }
        break;
      case 'vtype': {
        // which of him: picked while he counts (it has to be his: the armory)
        const t = String(p.type || '');
        if (!VT.VTYPES[t] || VT.VTYPES[t].hidden || t === v.type) return;
        if (v.forced) { this.emit('nope', { text: `You're ${VT.VTYPES[v.type].name} this round.` }, v.id); return; }
        const pl = this.player(v.id);
        const wallet = this.room.manager && this.room.manager.wallet;
        if (!wallet || !wallet.owns(v.id, 'runfromverity', t, Boolean(pl && pl.staff))) { this.emit('nope', { text: "That one isn't yours yet. Unlock it in Upgrade Development." }, v.id); return; }
        try { wallet.equip(v.id, 'runfromverity', t, Boolean(pl && pl.staff)); wallet.push(v.id); } catch { /* (it's theirs) */ }
        if (this.phase !== 'hide') { this.emit('nope', { text: "You'll be that one next round (you can only change while you count)." }, v.id); return; }
        this.setType(v, t);
        break;
      }
      default:
    }
  }

  // ---------------------------------------------------------------- the end
  checkEnd() {
    if (this.finished) return;
    if (this.eventCheckEnd()) return; // (an Event with its own way to end: ./events.js)
    if (this.inPlay().length === 0) this.end(this.nuke && this.nuke.done ? 'nuke' : this.someoneOut() ? 'out' : 'eaten');
  }

  someoneOut() { return [...this.hiders.values()].some((h) => h.status === 'escaped'); }

  /**
   * The end of the round (or of the run: the floor they got to). The Veritys win or lose together: they win if they've
   * kept more brains than got out (or, at the end of the time or with the nuke, lived): the ones eaten before the
   * elevator left are his for good. Each one's row says what that one did, and each is paid for their own brains; a
   * hider who became one of him (convert) wins or loses with him, and is paid for both.
   */
  end(reason) {
    if (this.finished) return;
    if (this.eventId === 'warzone' && this.war) { this.warEnd(reason); return; } // (its own winners, rows and pay: ./warzone.js)
    const now = Date.now();
    const many = this.plan.length > 1; // (a three-floor run)
    const all = [...this.hiders.values()].filter((h) => this.player(h.id));
    const turned = all.filter((h) => h.status === 'verity'); // (eaten before the elevator left: one of him since)
    const rows = all.filter((h) => h.status !== 'verity');
    const out = rows.filter((h) => h.status === 'escaped').sort((a, b) => a.escapedAt - b.escapedAt);
    const lived = rows.filter((h) => h.status === 'alive' || h.status === 'grabbed');
    const eatenRows = rows.filter((h) => h.status === 'eaten').sort((a, b) => b.eatenAt - a.eatenAt);
    const nukedRows = rows.filter((h) => h.status === 'nuked');
    const gone = rows.filter((h) => h.status === 'gone');
    const zombies = rows.filter((h) => h.status === 'zombie'); // (Infection's: his side, still people: ./events.js)
    const lives = reason === 'time' || reason === 'nuke'; // (those still in it made it)
    const safe = out.length + (lives ? lived.length : 0);
    const kept = eatenRows.length + turned.length; // (brains he still has: one brought back doesn't count)
    let verityWins = reason !== 'nuke' && kept > 0 && kept > safe; // (nuked: he's gone, he can't win)
    // (an Event with its own way to win: who won, the title, the order of the ranking: ./events.js eventEnd)
    const evEnd = this.eventEnd({ reason, out, lived, turned, eatenRows, zombies, lives, safe, kept, n: all.length }) || {};
    if ('verityWins' in evEnd) verityWins = evEnd.verityWins;
    const lived2 = 'lives' in evEnd ? evEnd.lives : lives; // (an Event's: do the ones still in it count as having made it, for the winners and the pay)
    const t = (ms) => clock(ms - this.huntAt);
    const bitsOf = (h) => {
      const bits = [];
      if (h.stats.hits) bits.push(`${h.stats.hits} hit${h.stats.hits === 1 ? '' : 's'}`);
      if (h.stats.knockdowns) bits.push(`💥 ${h.stats.knockdowns}`);
      if (h.stats.limbs) bits.push(`🦴 ${h.stats.limbs}`);
      if (h.stats.breakers) bits.push(`⚡ ${h.stats.breakers}`);
      if (h.stats.saves) bits.push(`🛟 ${h.stats.saves}`);
      if (h.stats.revives) bits.push(`🧠 brought back ${h.stats.revives}`);
      if (h.rode) bits.push(`🛗 rode the elevator${h.rode > 1 ? ` ×${h.rode}` : ''}`);
      if (h.stats.pried) bits.push('🛗 pried the doors');
      if (h.stats.parts) bits.push(`🔧 ${h.stats.parts} part${h.stats.parts === 1 ? '' : 's'}`);
      if (h.stats.vault) bits.push(`☢️ ${h.stats.vault} switch${h.stats.vault === 1 ? '' : 'es'}`);
      if (h.stats.doors) bits.push('☢️ opened the vault');
      if (h.stats.nukes) bits.push('☢️ pressed the button');
      if (h.gifts) bits.push(`🎁 ${h.gifts}`);
      return bits;
    };
    const detail = (h) => {
      const head = h.status === 'escaped' ? `🏃 Escaped at ${t(h.escapedAt)}` : h.status === 'eaten' ? (h.zBy ? `🧟 Got by a zombie at ${t(h.eatenAt)}` : `🧠 Brain eaten at ${t(h.eatenAt)}`) : h.status === 'zombie' ? this.zombieLine(h)
        : h.status === 'nuked' ? (h.voided ? '🕳️ Swallowed by the dark' : '☢️ Caught in the blast') : h.status === 'gone' ? '👋 Left' : lived2 ? '🫣 Survived' : lives ? '🏹 Still hunting' : '🫣 Still hiding'; // (voided: the Closing Dark's: ./events.js)
      return [head, ...bitsOf(h)].join(' · ');
    };
    const played = this.vs.filter((v) => v.id && this.player(v.id) && !v.left);
    const vDetail = (v) => {
      const was = v.was && this.hiders.get(v.was);
      const lead = `${this.vtype(v).icon} ${this.vtype(v).name} · 🧠 ${v.brains} brain${v.brains === 1 ? '' : 's'} · put down ${v.downs}×`;
      return was ? [(v.staffIn ? '↩ Brought back in as one of him' : null) || this.eventTurnedLine(v, was) || `🫥 Eaten on floor ${was.turnedOn}, then one of him`, lead, ...bitsOf(was)].join(' · ') : lead;
    };
    const vRow = played.slice().sort((a, b) => b.brains - a.brains).map((v) => ({ playerId: v.id, detail: vDetail(v) }));
    const hiderRows = [...out, ...(lives ? lived : []), ...(lives ? [] : lived), ...eatenRows, ...zombies, ...nukedRows, ...gone].map((h) => ({ playerId: h.id, detail: detail(h) }));
    const order = evEnd.order ? evEnd.order(vRow, hiderRows, verityWins) : verityWins ? [...vRow, ...hiderRows] : (() => {
      const head = hiderRows.slice(0, safe); const tail = hiderRows.slice(safe);
      return [...head, ...vRow, ...tail];
    })();
    const ranking = order.map((r, i) => ({ ...r, place: i + 1 }));
    const winnerIds = evEnd.winners ? [...evEnd.winners] : [...out.map((h) => h.id), ...(lived2 ? lived.map((h) => h.id) : [])]; // (an Event's own winners: ./events.js eventEnd)
    if (verityWins) winnerIds.push(...played.map((v) => v.id), ...zombies.map((h) => h.id)); // (Infection's zombies win with him)
    const highlights = [];
    const top = (key) => all.slice().sort((a, b) => b.stats[key] - a.stats[key])[0];
    const kd = top('knockdowns');
    if (kd && kd.stats.knockdowns) highlights.push({ icon: '💥', label: 'Put him down', value: `${kd.stats.knockdowns}×`, playerId: kd.id });
    const lm = top('limbs');
    if (lm && lm.stats.limbs) highlights.push({ icon: '🦴', label: 'Limbs taken out', value: `${lm.stats.limbs}`, playerId: lm.id });
    const sv = top('saves');
    if (sv && sv.stats.saves) highlights.push({ icon: '🛟', label: 'Shot him off a friend', value: `${sv.stats.saves}×`, playerId: sv.id });
    const hits = top('hits');
    if (hits && hits.stats.hits) highlights.push({ icon: '🎯', label: 'Most hits', value: `${hits.stats.hits} (${hits.stats.heads} to the head)`, playerId: hits.id });
    const eater = this.vs.slice().sort((a, b) => b.brains - a.brains)[0];
    if (eater && eater.brains) highlights.push({ icon: '🧠', label: this.vs.length > 1 ? `Brains eaten (${this.vName(eater)})` : 'Brains eaten', value: `${eater.brains}`, playerId: eater.id && this.player(eater.id) ? eater.id : undefined });
    const rv = top('revives');
    if (rv && rv.stats.revives) highlights.push({ icon: '🧠', label: 'Brought someone back', value: `${rv.stats.revives}×`, playerId: rv.id });
    if (out.length) highlights.push({ icon: '🚪', label: 'First out', value: t(out[0].escapedAt), playerId: out[0].id });
    const rode = all.filter((h) => h.rode).length;
    if (many && this.rides) highlights.push({ icon: '🛗', label: `Rode up to floor ${this.floor.n}`, value: `${rode} of ${all.length}` });
    if (this.nuke && this.nuke.done) highlights.push({ icon: '☢️', label: 'Pressed the button', value: 'Verity: gone', playerId: this.nuke.by });
    const bl = top('blocks');
    if (bl && bl.stats.blocks >= 2) highlights.push({ icon: '📦', label: 'Blocks put down', value: `${bl.stats.blocks}`, playerId: bl.id });
    const n = all.length;
    const him = this.vs.length > 1 ? 'The Veritys' : this.vName(this.vs[0]);
    const at = many ? ` on floor ${this.floor.n}` : ''; // (how far up they got)
    const title = evEnd.title || (verityWins
      ? (kept >= n ? `${him} ate everyone${at}` : `${him} win${this.vs.length > 1 ? '' : 's'}${at}: ${kept} of ${n} brains`)
      : reason === 'nuke' ? `☢️ ${him} ${this.vs.length > 1 ? 'were' : 'was'} nuked${at}: ${safe} of ${n} made it`
      : reason === 'time' ? (safe === n ? `Everyone survived${at}` : `${safe} of ${n} survived${at}`)
        : reason === 'out' ? (out.length === n ? 'Everyone got out' : `${out.length} of ${n} got out`) : 'Round over');
    const playerStats = {};
    for (const h of all) {
      playerStats[h.id] = { knockdowns: h.stats.knockdowns, revives: h.stats.revives, escapes: h.status === 'escaped' ? 1 : 0, survived: lived2 && h.status === 'alive' ? 1 : 0 };
    }
    for (const v of played) playerStats[v.id] = { ...(playerStats[v.id] || {}), brains: this.paidBrains(v) };
    // what everyone earned (into their account: see core/Wallet.js; spent in the armory)
    const hiderPay = (h0) => { const h = { ...h0, stats: this.payStats(h0) }; return Math.round(h.stats.dmg / 10) + h.stats.knockdowns * 60 + h.stats.limbs * 10 + h.stats.saves * 35 + h.stats.breakers * 25 + h.stats.revives * 50
      + h.stats.ghosts * 8 + h.stats.fixes * 15 + (h.stats.vault || 0) * 25 + (h.stats.doors ? 25 : 0) + (h.stats.nukes ? 50 : 0) + (h.rode || 0) * 40
      + (h.stats.parts || 0) * 25 + (h.stats.pried ? 10 : 0); }; // (payStats: an Event with unlimited ammo caps what the hits pay: ./events.js)
    const playerMoney = {};
    for (const h of rows) {
      if (h.bot) continue;
      playerMoney[h.id] = 15 + hiderPay(h) + (h.status === 'escaped' ? 60 : 0) + (lived2 && h.status === 'alive' ? 60 : 0) + (evEnd.winners && evEnd.winners.includes(h.id) && !(lived2 && h.status === 'alive') ? 60 : 0); // (an Event's winners: the same as making it)
    }
    for (const v of played) {
      const was = v.was && this.hiders.get(v.was);
      playerMoney[v.id] = 20 + this.paidBrains(v) * 50 + (verityWins ? 40 : 0) + (was ? hiderPay(was) : 0); // (and what they did while they hid)
    }
    if (this.eventId === 'payday') {
      // half as much again, and the cash they carried out (or lived with)
      for (const id of Object.keys(playerMoney)) playerMoney[id] = Math.round(playerMoney[id] * 1.5);
      for (const h of rows) if (!h.bot && h.cash && (h.status === 'escaped' || h.status === 'alive')) playerMoney[h.id] += h.cash;
    }
    this.eventPay(playerMoney, { rows, played, verityWins });
    this.presentsPay(all, playerMoney); // (winter: what they opened, if they're still here: ./season.js)
    for (const r of ranking) if (playerMoney[r.playerId]) r.detail = `${r.detail} · 💵 +$${playerMoney[r.playerId]}`;
    this.missionsEnd({ reason, lives: lived2, verityWins, kept, safe, n, winnerIds, ranking }); // (how it ended for each, toward their missions: ./missions.js)
    this.endReason = reason; this.verityWon = verityWins; // (for the tests and the balance sims)
    this.emit('over', { reason, verityWins, floor: this.floor.n });
    const when = many ? `${clock(now - this.startedAt)} in all` : `${clock(Math.min(now, this.endsAt) - this.huntAt)} of ${clock(this.huntMs)}`;
    this.finish({
      winnerIds,
      ranking,
      playerStats,
      playerMoney,
      summary: { title, subtitle: `${this.levelInfo.icon} Level ${this.levelInfo.num} · ${many ? `🛗 ${FL.floorLabel(this.floorId, this.plan)} · ` : ''}${this.event ? `${this.event.icon} ${this.event.name} · ` : ''}${this.whoWas()} · ${when}`, highlights, floor: this.floor.n },
      showForMs: 12_000,
    });
  }

  /**
   * Who played him, for the results: "Ann was Verity", "Verity was a bot", "Ann was Lovity, and a bot Cruelty"; and
   * (a three-floor run) "…, and Ben (eaten on floor 1), Cal (eaten on floor 2)".
   */
  whoWas() {
    const one = (v) => `${v.id && this.player(v.id) && !v.left ? this.nameOf(v.id) : 'a bot'} ${this.vtype(v).icon} ${this.vtype(v).name}`;
    const first = this.vs.filter((v) => !v.was);
    const later = this.vs.filter((v) => v.was && !v.off);
    const then = later.length ? `, and ${later.map((v) => `${this.nameOf(v.was)} (${v.staffIn ? 'brought in' : v.small ? 'infected' : `eaten on floor ${(this.hiders.get(v.was) || {}).turnedOn || 1}`})`).join(', ')}` : '';
    if (first.length === 1) {
      const v = first[0];
      return `${v.id && this.player(v.id) && !v.left ? `${this.nameOf(v.id)} was ${this.vtype(v).name}` : `${this.vtype(v).name} was a bot`}${then}`;
    }
    const names = first.map(one);
    return `Veritys: ${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}${then}`;
  }

  // ------------------------------------------------------------ snapshots
  /**
   * Him (one of him), for the browsers. full: false while he's hidden (in a parcel, or looking like one of them), for
   * everyone but the Veritys: then they don't get where he is, or which form he's in (just that he's somewhere: their
   * browser draws nothing; a disguise looks the same as a parcel).
   */
  verSnap(v, full = true) {
    const now = Date.now();
    const base = { i: v.i, ...(v.side ? { sd: v.side } : {}), type: v.type, hp: v.hp, max: this.maxHp, back: v.backAt, bot: v.bot ? 1 : 0, frozen: v.frozen ? 1 : 0, id: v.id, ...(v.small ? { sm: 1, was: v.was } : {}), ...(this.sizeOf(v) !== 1 ? { sz: this.sizeOf(v), ys: this.sizeOf(v, true) } : {}), ...(v.stone ? { stone: 1 } : {}) }; // (sm: Infection's small one; sz/ys: his size (Colossus, Hunting Season); stone: Don't Blink, someone's looking)
    if (!full && this.hidden(v)) return { ...base, st: 'box', hid: 1 };
    return {
      ...base, x: v.x, z: v.z, yaw: round2(v.yaw), pitch: round2(v.pitch), st: v.state,
      lunge: now < v.lungeUntil ? 1 : 0, rage: now < v.rageUntil ? 1 : 0, flinch: now < v.flinchUntil ? 1 : 0,
      ...(now < (v.stunUntil || 0) ? { stun: 1 } : {}), ...(now < (v.blindUntil || 0) ? { blind: 1 } : {}),
      until: v.until, victim: v.victim, fp: v.f & 1, limbs: this.limbSnap(v),
      form: v.form, shift: v.shift ? { from: v.shift.from, to: v.shift.to, at: v.shift.at, until: v.shift.until } : null,
      ...(v.box ? { box: v.box } : {}),
      ...(v.disguise ? { dis: v.disguise.as, disUntil: v.disguise.until } : {}),
    };
  }

  /** Is he hidden from everyone but the Veritys (in a parcel, or disguised)? */
  hidden(v) { return v.state === 'box' || Boolean(v.disguise); }

  /**
   * The hiders, for the browsers. Falsity disguised is one more of them for anyone who isn't a Verity: '~' and his
   * number, the shape of whoever he looks like (as: whose name and colour; g: their gun).
   */
  hiderSnap(forVerity = false, v = null) {
    const out = {};
    const now = Date.now();
    for (const h of this.hiders.values()) {
      // (one of him doesn't get anyone his eyes can't find: in a parcel, or invisible and not right by him: ./gear.js)
      if (forVerity && (this.hiddenFrom(h, v, now) || this.apart(h, v) || h.crawl)) { out[h.id] = { s: h.status, hid: 1 }; continue; } // (apart: The Other Side, not on his side. crawl: Shrunk, in a mouse hole)
      if (h.status === 'zombie') { out[h.id] = { s: 'zombie', p: h.p, r: h.r, f: h.f & 10, ...(h.zDown && now < h.zDown ? { zd: 1 } : {}), ...(h.left ? { hid: 1 } : {}) }; continue; } // (Infection's zombies: where, and down (zd); no gun, nothing else. Away: not drawn)
      const gf = this.gearFlags(h, now); // (what they've got on: goggles, the shield up, invisible, in a parcel, the laptop open)
      const gn = this.gunFor(h); // (their parts: engine/attachments.js)
      const lc = gn.laserTint; // (their laser's colour, if it isn't red)
      const k = gn.kit ? AT.kitCode(h.gun, gn.kit) : ''; // (what's on their gun, for drawing it)
      const f = gn.beam && (h.f & 16) ? h.f & ~16 : h.f; // (a faint laser only they see; no laser, no beam)
      out[h.id] = { s: h.status, ...(h.side ? { sd: h.side } : {}), p: h.p, r: h.r, f, g: h.gun, ...(h.brain ? { b: h.brain } : {}), ...(h.part ? { pt: h.part } : {}), ...(h.obj && this.objs.has(h.obj) ? { ob: this.objs.get(h.obj).k } : {}), ...(gf ? { gf } : {}), ...(lc ? { lc } : {}), ...(k ? { k } : {}), ...(h.flame && h.flame.on ? { fl: h.flame.blue ? 3 : 1 } : {}), ...(h.crawl ? { cw: 1 } : {}), ...(this.skinned(h) ? { sk: 1 } : {}) }; // (sk: their gun's holiday skin, ./skins.js. fl: their flamethrower going, 3 a blue one: ./flame.js. cw: Shrunk, in a mouse hole: not drawn)
    }
    if (!forVerity) {
      for (const v of this.vs) {
        if (!v.disguise) continue;
        const o = this.hiders.get(v.disguise.as);
        const dark = this.lightAt(v.x, v.z, now) < 0.3;
        out[`~${v.i}`] = { s: 'alive', p: [v.x, 0, v.z], r: [round2(v.yaw), 0], f: (dark ? 1 : 0) | (now - v.stepAt < 250 ? 8 : 0), g: o ? o.gun : G.DEFAULT_GUN, as: v.disguise.as, ...(o && this.skinned(o) ? { sk: 1 } : {}) };
      }
    }
    return out;
  }

  /**
   * Two 'tick's as one, for a player whose connection is behind (core/Lag.js): the newest of everything, plus what only
   * the older one carried (a hider who changed in it, parcels or copies that changed). Disguised ones ('~') are only
   * ever the newest's (browsers drop one that's missing).
   */
  static mergeTick(a, b) {
    const old = Object.fromEntries(Object.entries(a.h).filter(([id]) => id[0] !== '~'));
    return { ...a, ...b, h: b.hf ? b.h : { ...old, ...b.h }, ...(a.hf || b.hf ? { hf: 1 } : {}) };
  }

  /**
   * A flamethrower is ten 'hit's a second each: a player whose connection is behind gets three a second of other
   * people's (their own, and any that takes a limb, always: core/Lag.js). His health comes in every tick anyway.
   */
  static lagSkips(msg, playerId, seen, now) {
    const p = msg.payload;
    if (msg.type !== 'hit' || p.gun !== 'flamer' || p.by === playerId || (p.killed && p.killed.length)) return false;
    const key = `${p.vi}:${p.by}`;
    if (now - (seen.get(key) || 0) < 300) return true;
    seen.set(key, now);
    return false;
  }

  sendTick(now) {
    if (!this.dirty && !this.parcelsDirty && !this.decoysDirty && now - this.lastTickSent < 500) return;
    this.dirty = false;
    this.lastTickSent = now;
    const hid = this.vs.some((v) => this.hidden(v));
    // the hiders: only the ones that changed since the last tick (most stand still, or are out), and every one of them
    // once a second (hf), for anyone who missed one; a disguised Falsity ('~') every time (browsers drop one that's
    // missing). (Every hider in every tick to every browser was most of what a round sent: it grows with players².)
    const all = this.hiderSnap(false);
    const full = now - (this.hFullAt || 0) >= 1000;
    if (full) this.hFullAt = now;
    const sent = this.hSent || (this.hSent = new Map());
    const h = full ? all : {};
    for (const id of Object.keys(all)) {
      const key = JSON.stringify(all[id]);
      if (!full && (id[0] === '~' || sent.get(id) !== key)) h[id] = all[id];
      sent.set(id, key);
    }
    const tick = {
      h,
      ...(full ? { hf: 1 } : {}),
      vs: this.vs.map((v) => this.verSnap(v, !this.hidden(v))),
      g: [...this.ghosts.values()].map((g) => [g.id, round2(g.x), round2(g.z), round2(g.yaw)]),
      fk: this.fakeSnap(),
      ...(this.parcelsDirty ? { pc: this.parcelSnap() } : {}),
      ...(this.decoysDirty ? { dc: this.decoySnap() } : {}),
    };
    // (someone hidden from him, in a parcel or invisible: ./gear.js. Every one of him gets a tick of his own without
    // them, and everyone else the whole thing)
    const hiding = [...this.hiders.values()].some((o) => this.hiddenFrom(o, null, now));
    if (!hiding) this.emit('tick', tick);
    else {
      const played = this.playedVs();
      const vIds = new Set(played.map((v) => v.id));
      for (const pl of this.room.players) if (!vIds.has(pl.id)) this.emit('tick', tick, pl.id);
      for (const v of played) {
        const hv = {};
        for (const id of Object.keys(h)) { const o = this.hiders.get(id); hv[id] = o && this.hiddenFrom(o, v, now) ? { s: o.status, hid: 1 } : h[id]; }
        this.emit('tick', { ...tick, h: hv }, v.id);
      }
    }
    this.parcelsDirty = false;
    this.decoysDirty = false;
    // (hidden, only the Veritys get where he is)
    if (hid) for (const v of this.playedVs()) this.emit('vt', { vs: this.vs.map((o) => this.verSnap(o, true)) }, v.id);
  }

  mine(h) {
    return {
      status: h.status, gun: h.gun, ammo: h.ammo, reserve: h.reserve, blocks: h.blocks, water: h.water, fear: Math.round(h.fear),
      reloading: h.reloadUntil || 0, uplink: h.orbitalAt || 0, cash: h.cash || 0, brain: h.brain || null, tnt: h.tnt || 0, part: h.part || null, obj: h.obj || null, objK: h.obj && this.objs.has(h.obj) ? this.objs.get(h.obj).k : null,
      gear: this.gearMine(h), blind: h.blindUntil || 0, // (their ability: ./gear.js)
      sk: this.skinGuns(h), // (which of their guns are in a holiday skin: ./skins.js)
    };
  }

  roster() {
    const out = [...this.hiders.values()].map((h) => ({ id: h.id, status: h.status, bot: h.bot }));
    return out;
  }

  getState(viewerId) {
    const h = this.hiders.get(viewerId);
    const mineV = this.verityOf(viewerId);
    const role = mineV ? 'verity' : h ? 'hider' : 'spectator';
    const v = mineV || this.vs[0];
    const veritys = this.vs.map((o) => this.verSnap(o, role === 'verity' || !this.hidden(o)));
    return {
      isParticipant: this.isParticipant(viewerId),
      role,
      seed: this.seed,
      mapOpts: this.mapOpts,
      season: this.season, // (the site's season as this round started: snow, presents, hats. ./season.js)
      hats: [...this.hats],
      level: this.levelId,
      // the floors (engine/floors.js): which this is, the run's plan, the elevator (its doors, closing, the ride up)
      floor: this.floor.n,
      floorId: this.floorId,
      plan: this.plan,
      lift: this.lift ? { open: Boolean(this.map.lift.open), closing: this.lift.closing, exit: this.liftExit(), ...(this.map.lift.mode === 'stuck' ? { jammed: this.lift.jammed, pry: round2(this.lift.pry), called: this.lift.called } : {}) } : null,
      parts: this.repair ? { need: this.repair.need, fitted: this.repair.fitted } : null, // (floor 2: what the elevator needs, and what's in)
      ride: this.ride,
      turned: [...this.hiders.values()].filter((o) => o.status === 'verity').map((o) => ({ id: o.id, vi: o.vi, on: o.turnedOn })),
      veritys, // (every one of him: the one you play is myV)
      myV: mineV ? mineV.i : null,
      up: (mineV && mineV.up) || (h && h.up) || {}, // (your upgrades: engine/tree.js. Your browser aims, sights and draws with them; the rest is the server's)
      ...(mineV && mineV.forced ? { vForced: 1 } : {}), // (staff made you this one: you find out now, as the round loads)
      verityIds: this.vs.map((o) => o.id),
      verityId: this.vs[0].id, // (the first of him, and the one you play: for anything that only knows about one)
      verityBot: this.vs[0].bot,
      phase: this.phase,
      startedAt: this.startedAt,
      huntAt: this.huntAt,
      endsAt: this.endsAt,
      finalOn: this.finalOn,
      difficulty: this.diffName,
      rules: {
        stamina: this.diff.stamina, crawl: round2(this.crawlOf(v)), lunge: round2(this.lungeOf(v)), breaker: this.diff.breaker, reach: this.diff.reach,
        ball: round2(this.ballOf(v)), creep: PARCEL.creep, shrinkCd: FORM.shrinkCd, boxReach: PARCEL.reach, open: PARCEL.open,
      },
      carbineAmmo: this.carbineAmmo,
      broken: this.broken,
      strikes: [...this.strikes.values()].map((s) => ({ ...s, delay: G.GUNS.orbital.delayMs, radius: G.GUNS.orbital.radius })),
      tnts: [...this.tnts.values()],
      breakersNeed: this.breakersNeed,
      breakers: Object.fromEntries([...this.breakers.values()].map((b) => [b.id, { p: round2(b.progress / this.diff.breaker), done: b.done, task: b.task, ...(b.broken ? { broken: true } : {}), ...(b.hacked && role === 'verity' ? { hacked: true } : {}) }])),
      breakerMode: this.taskMode ? 'task' : 'hold',
      exitOpen: this.exitOpen,
      vault: this.vault ? {
        open: this.vault.open, need: this.vaultSw.size, press: this.nukeNeed(),
        door: this.vault.door ? { by: this.vault.door.by, p: round2((Date.now() - this.vault.door.at) / (NUKE.door / this.workMul(this.hiders.get(this.vault.door.by)))) } : null,
        switches: Object.fromEntries([...this.vaultSw.values()].map((b) => [b.id, { p: round2(b.progress / this.diff.breaker), done: b.done, task: b.task }])),
      } : null,
      nuke: this.nuke,
      items: [...this.items.values()],
      blocks: [...this.blocks.values()].map((b) => ({ c: b.c, r: b.r, by: b.by, ...(b.kit ? { kit: 1 } : {}) })),
      objs: this.objState(), oseal: [...this.objSeal], // (objects that aren't where the seed put them, and the ones sealing a passage: ./objects.js)
      ghosts: [...this.ghosts.values()].map((g) => ({ id: g.id, x: round2(g.x), z: round2(g.z), yaw: round2(g.yaw), until: g.until })),
      flickers: this.flickers,
      blackout: this.blackout,
      hiders: this.hiderSnap(role === 'verity', mineV),
      lightsUp: this.lightsUp, // (the laptop: every light on: ./gear.js)
      found: role === 'verity' ? null : this.found, // (the laptop: where the parts or the vault's switches are, for them)
      verity: veritys[v.i],
      decoys: this.decoySnap(),
      parcels: this.parcelList(role === 'verity'),
      parcelsUntil: this.parcelsUntil,
      roster: this.roster(),
      feed: this.feed.slice(-5),
      me: h && !mineV ? this.mine(h) : null,
      cds: mineV ? mineV.cds : null,
      comeback: mineV && mineV.state === 'gone' ? { options: mineV.options, back: mineV.backAt, pick: mineV.pick } : null,
      brains: this.vs.reduce((n, o) => n + o.brains, 0),
      tpSeq: mineV ? mineV.tpSeq : h ? h.tpSeq : 0,
      event: this.eventId,
      ...(this.rifts.length ? { rifts: this.rifts } : {}), // (The Glitch's rifts: ./events.js)
      ...this.eventState(viewerId), // (the batch-2 Events' own: ./events.js)
      fake: this.fakeSnap(),
      rumble: this.rumble,
      spinAt: this.eventAt.spin || 0,
      jumpscares: this.mild ? 'mild' : 'full',
      mode: this.settings.mode === 'fun' ? 'fun' : 'normal', // (🌈 Fun mode for the whole room: the browsers do the rest)
      missions: this.missionList(viewerId), // (yours, as they stand this round: ./missions.js; the Tab panel)
      ...(this.staffIns && this.staffIns.has(viewerId) ? { staffIn: this.staffIns.get(viewerId) } : {}), // (staff brought you in: { n, as, at }, your browser says so once: ./bringin.js)
    };
  }

  // ---------------------------------------------------------------- players
  onPlayerDisconnect(player) {
    const h = this.hiders.get(player.id);
    if (h) { h.connected = false; this.stopHold(h); this.stopRevive(h); }
    const v = this.verityOf(player.id);
    if (v && !v.bot) {
      // the bot keeps him going until they're back
      v.bot = true;
      this.botOf(v).forget();
      this.announce(`🤖 ${this.vName(v)}'s player dropped. A bot is driving ${this.vs.length > 1 ? 'that one' : 'him'} until they're back.`);
    }
  }

  onPlayerReconnect(player) {
    const h = this.hiders.get(player.id);
    if (h) h.connected = true;
    const v = this.verityOf(player.id);
    if (v && v.bot && !v.botForced) {
      v.bot = false;
      v.tpSeq++;
      this.announce(`🫥 ${this.vName(v)}'s player is back.`);
      this.sync(player.id);
    }
  }

  /** Left the round (closed the tab, Leave, timed out) and back in the room: is their place still theirs? (core/Room.js) */
  canRejoin(id) {
    if (this.finished || (this.outForGood && this.outForGood.has(id))) return false;
    const h = this.hiders.get(id);
    return Boolean((h && h.left) || this.vs.some((v) => v.id === id && v.left && !v.off)); // (off: a body staff took them out of: ./bringin.js)
  }

  /** Removed by the host or staff: not back into this round. */
  noRejoin(id) { (this.outForGood || (this.outForGood = new Set())).add(id); }

  /**
   * Back in their old place: hiding as they were, or the Verity a bot was minding. Leaving is no way out of his hands:
   * gone while he had them, they stay out and watch.
   */
  onPlayerRejoin(player) {
    const now = Date.now();
    const h = this.hiders.get(player.id);
    let out = false;
    if (h && h.left) {
      h.left = false;
      h.connected = true;
      if (h.status === 'gone' && (h.leftAs === 'grabbed' || h.votedOut)) out = true; // (votedOut: The Turncoat, voted out: out for the round)
      else if (h.status === 'zombie') { h.moveAt = now; h.tpSeq++; h.zTouch = now + this.E.ZOMBIE.again; } // (Infection: a zombie still, where they were; a moment before they can touch anyone)
      else if (h.status === 'gone') {
        h.status = 'alive';
        if (h.leftRides !== this.rides) { // (the elevator went up without them: into this floor's car, or where they started)
          const L = this.map.lift; const S = this.map.hiderSpawn && this.map.hiderSpawn.room;
          const sp = M.spotIn(this.map, L ? L.c : S.c0, L ? L.r : S.r0, Math.random, 0.7);
          h.p = [round2(sp.x), 0, round2(sp.z)];
          h.part = null; h.brain = null;
        }
        h.knock = null; h.dazedUntil = 0; h.knockedUntil = 0; h.getUp = null;
        h.moveAt = now;
        h.tpSeq++;
      }
    }
    const v = this.vs.find((o) => o.id === player.id && o.left && !o.off);
    if (v) {
      v.left = false;
      if (v.bot && !v.botForced) { v.bot = false; v.tpSeq++; }
    }
    if (out) this.room.sendTo(player.id, 'toast', { type: 'warn', text: h.votedOut ? 'You were voted out, so you\'re watching till the next round.' : 'You left while he had hold of you, so you\'re watching till the next round.' });
    else this.announce(`↩ ${this.nameOf(player.id)} is back.`);
    this.dirty = true;
    this.sync();
  }

  onPlayerLeave(player) {
    const h = this.hiders.get(player.id);
    if (h && !h.left && h.status !== 'gone') { h.leftAs = h.status; h.leftRides = this.rides; } // (for onPlayerRejoin; already out: what they were stays)
    if (h && (h.status === 'alive' || h.status === 'grabbed')) {
      if (h.status === 'grabbed') for (const v of this.vs) if (v.victim === h.id) { v.state = 'hunt'; v.victim = null; }
      this.dropCarried(h);
      this.dropPart(h); // (floor 2: it stays where they were)
      h.status = 'gone';
      this.stopHold(h);
    }
    if (h) h.left = true;
    if (h && h.status === 'eaten') this.brainGone(h.id); // (nobody left to bring back)
    // (whoever Falsity looked like has gone: so has his disguise)
    for (const v of this.vs) if (v.disguise && v.disguise.as === player.id) this.undisguise(v, Date.now(), 'quiet');
    this.hiderBots.delete(player.id);
    const v = this.verityOf(player.id);
    if (v) {
      v.left = true;
      v.bot = true;
      this.botOf(v).forget();
      this.announce(`🤖 ${this.vName(v)}'s player left. A bot has ${this.vs.length > 1 ? 'that one' : 'him'} now.`);
    }
    this.emit('left', { id: player.id });
    this.dirty = true;
    this.checkEnd();
  }

  // ------------------------------------------------------------------ staff
  /**
   * Staff's 🚫 No rewards (core/BaseGame.js setNoRewards; never automatic): no money, off the leaderboard, and nothing
   * more counts toward missions until it's off again. Silent: their browsers aren't told.
   */
  setNoRewards(on) {
    super.setNoRewards(on);
    this.missionsOff(on ? 'staff' : null);
  }

  staffSummary() {
    const now = Date.now();
    const alive = this.aliveHiders().length;
    const done = [...this.breakers.values()].filter((b) => b.done).length;
    const broken = [...this.breakers.values()].filter((b) => b.broken).length;
    const line = (v) => `${this.vs.length > 1 ? `Verity ${v.i + 1}` : 'Verity'}: ${this.vtype(v).icon} ${this.vtype(v).name} · ${v.id ? this.nameOf(v.id) : 'bot'}${v.bot && v.id ? ' (bot driving)' : ''} · ${v.state === 'box' ? 'hiding in a parcel' : v.disguise ? `disguised as ${this.nameOf(v.disguise.as)}` : v.state} · ${v.form === 'ball' ? 'ball' : 'true form'} · ${v.hp}/${this.maxHp} health · ${v.brains} brains${v.frozen ? ' · frozen' : ''}`;
    return [
      ...this.vs.filter((v) => !v.off).map(line),
      ...(this.parcels.size || this.decoys.size ? [`${this.parcels.size ? `📦 ${this.parcels.size} parcels out` : ''}${this.parcels.size && this.decoys.size ? ' · ' : ''}${this.decoys.size ? `👑 ${this.decoys.size} decoys` : ''}`] : []),
      `Guns: ${[...this.hiders.values()].map((h) => `${this.nameOf(h.id)} ${G.gunOf(h.gun).icon}`).join(' · ') || '—'}`,
      `Abilities: ${[...this.hiders.values()].filter((h) => h.gear && h.gear !== GR.DEFAULT_GEAR).map((h) => `${this.nameOf(h.id)} ${GR.GEAR[h.gear].icon}${h.gs && h.gs.box ? ' (in a parcel)' : this.invisible(h, now) ? ' (invisible)' : h.gs && h.gs.hack ? ' (hacking)' : ''}`).join(' · ') || '—'}`,
      ...(this.plan.length > 1 ? [`🛗 ${FL.floorLabel(this.floorId, this.plan)}${this.ride ? ' · the elevator is on its way up' : this.lift && this.exitOpen ? ` · the elevator ${this.repair ? 'works' : 'has power'}${this.lift.called ? ' (its button pressed)' : ''}${this.lift.closing ? ' (doors closing)' : ''}` : ''}${this.vs.some((v) => v.was) ? ` · ${this.vs.filter((v) => v.was).length} eaten on the way became Veritys` : ''}`] : []),
      ...(this.repair ? [`🔧 ${this.lift && this.lift.jammed ? `Doors jammed (${Math.round(this.lift.pry * 100)}% pried) · ` : ''}parts ${this.repair.fitted.length}/${this.repair.need.length} in${this.repairLeft().length ? ` (still needed: ${this.repairLeft().map((id) => PT.PARTS[id].name.toLowerCase()).join(', ')})` : ''}${[...this.hiders.values()].some((h) => h.part) ? ` · carrying: ${[...this.hiders.values()].filter((h) => h.part).map((h) => `${this.nameOf(h.id)} ${PT.PARTS[h.part].icon}`).join(', ')}` : ''}`] : []),
      `${this.phase === 'ride' ? 'Riding up' : this.phase === 'hide' ? `Hiding: ${Math.ceil((this.huntAt - now) / 1000)} s` : `${clock(this.endsAt - now)} left`} · ${alive} hiding · ${this.repair ? `parts ${this.repair.fitted.length}/${this.repair.need.length}${this.exitOpen ? ' · fixed' : ''}` : this.vault && !this.breakersNeed ? `vault switches ${[...this.vaultSw.values()].filter((b) => b.done).length}/${this.vaultSw.size}${this.vault.open ? ' · vault open' : ''}` : `breakers ${done}/${this.breakersNeed}${broken ? ` (${broken} smashed)` : ''}${this.exitOpen ? (this.liftExit() ? '' : ' · exit open') : ''}`}`,
      `Level ${this.levelInfo.num} (${this.levelInfo.name}) · ${this.mapOpts.size} · lights ${this.mapOpts.darkness} · difficulty: ${this.diffName}`,
      `Event: ${this.event ? `${this.event.icon} ${this.event.name}` : 'none'}`,
      ...(this.room.rfvPick ? [RunFromVerity.pickLine(this.room)] : []),
    ];
  }

  onStaffAction(staff, actionId, params = {}) {
    const now = Date.now();
    const target = () => this.hiders.get(String(params.playerId || ''));
    switch (actionId) {
      case 'pickVerity':
        return RunFromVerity.pickVerity(this.room, staff, params);
      case 'blackout':
        this.blackout = { at: now, until: now + ABILITY.blackout.ms };
        this.emit('blackout', this.blackout);
        this.markTampered();
        return { ok: true, message: 'Lights out for 20 s.' };
      case 'reveal':
        for (const h of this.aliveHiders()) this.reveal(h.id, 5000);
        this.markTampered();
        return { ok: true, message: 'He can see everyone for 5 s.' };
      case 'knockdown': {
        const up = this.vs.filter((v) => !['down', 'gone', 'nuked'].includes(v.state));
        if (!up.length) return { ok: false, message: this.vs.length > 1 ? "They're all down already." : "He's already down." };
        for (const v of up) this.knockDown(v, null, now);
        this.markTampered();
        return { ok: true, message: `Down ${up.length > 1 ? `they go (all ${up.length})` : 'he goes'} (back in ${Math.round((up[0].backAt - now) / 1000)} s).` };
      }
      case 'freeze': {
        const freeze = !this.vs.every((v) => v.frozen);
        for (const v of this.vs) v.frozen = freeze;
        this.dirty = true;
        this.markTampered();
        return { ok: true, message: freeze ? `${this.vs.length > 1 ? 'Every Verity is' : 'Verity is'} frozen.` : `${this.vs.length > 1 ? 'They' : 'Verity'} can move again.` };
      }
      case 'vtype': {
        const v = this.vs[clamp(Number(params.which) | 0, 0, this.vs.length - 1)];
        const t = String(params.type || '');
        if (!VT.VTYPES[t] || VT.VTYPES[t].hidden) return { ok: false, message: 'Pick a type.' };
        if (Number(params.which) >= this.vs.length) return { ok: false, message: `This round only has ${this.vs.length} Verity${this.vs.length === 1 ? '' : 's'}.` };
        if (v.type === t) return { ok: false, message: `That one's already ${VT.VTYPES[t].name}.` };
        const was = this.vName(v);
        this.setType(v, t, staff && staff.name);
        this.markTampered();
        return { ok: true, message: `${was} is ${VT.VTYPES[t].name} now.` };
      }
      case 'scare': {
        const h = target();
        if (!h || h.status !== 'alive') return { ok: false, message: 'Pick a hider who is still in.' };
        this.scare(h, 'jumpscare', now);
        return { ok: true, message: `Scared ${this.nameOf(h.id)}.` };
      }
      case 'ammo': {
        const h = target();
        if (!h || h.status !== 'alive') return { ok: false, message: 'Pick a hider who is still in.' };
        const g = this.gunFor(h);
        if (g.mag == null) return { ok: false, message: `${this.nameOf(h.id)}'s ${g.name} doesn't use ammo.` };
        const add = G.roundsFor(g.id, 16);
        h.reserve = Math.min(G.maxReserve(g.id), h.reserve + add);
        // (and the gun's full)
        const top = Math.min(g.mag - h.ammo, h.reserve);
        if (top > 0 && !h.reloadUntil) { h.ammo += top; h.reserve -= top; }
        if (!h.bot) this.emit('mine', this.mine(h), h.id);
        this.markTampered();
        return { ok: true, message: `Gave ${this.nameOf(h.id)} ${add} rounds.` };
      }
      case 'tnt': {
        const h = target();
        if (!h || h.status !== 'alive') return { ok: false, message: 'Pick a hider who is still in.' };
        h.tnt = Math.min(TNT.max, h.tnt + 2);
        if (!h.bot) this.emit('mine', this.mine(h), h.id);
        this.markTampered();
        return { ok: true, message: `${this.nameOf(h.id)} has ${h.tnt} TNT.` };
      }
      case 'gun': {
        const h = target();
        const id = String(params.gun || '');
        if (!h || h.status !== 'alive') return { ok: false, message: 'Pick a hider who is still in.' };
        if (!G.GUNS[id]) return { ok: false, message: 'Pick a gun.' };
        this.arm(h, id);
        this.markTampered();
        return { ok: true, message: `${this.nameOf(h.id)} has the ${G.GUNS[id].name}.` };
      }
      case 'gear': {
        // an ability for this round (./gear.js), charged up
        const h = target();
        const id = String(params.gear || '');
        if (!h || h.status !== 'alive') return { ok: false, message: 'Pick a hider who is still in.' };
        if (!GR.GEAR[id]) return { ok: false, message: 'Pick an ability.' };
        this.giveGear(h, id);
        this.markTampered();
        return { ok: true, message: id === GR.DEFAULT_GEAR ? `${this.nameOf(h.id)} has no ability this round.` : `${this.nameOf(h.id)} has ${GR.GEAR[id].icon} ${GR.GEAR[id].name} this round.` };
      }
      case 'revive': {
        const h = target();
        if (this.eventId === 'warzone' && h && h.status === 'dead') { h.staffIn = true; this.warRespawn(h, now, true); this.markTampered(); return { ok: true, message: `${this.nameOf(h.id)} is back (no respawn used).` }; } // (Warzone: ./warzone.js)
        if (!h || h.status !== 'eaten') return { ok: false, message: 'Pick someone whose brain he ate.' };
        // somewhere far from him (from every one of him)
        const ds = this.vs.map((v) => M.distances(this.map, M.cellOf(v.x), M.cellOf(v.z)));
        const far = (i) => Math.min(...ds.map((d) => d[i]));
        let best = 0;
        for (let i = 0; i < ds[0].length; i++) if (far(i) > far(best)) best = i;
        const c = best % this.map.cols; const r = Math.floor(best / this.map.cols);
        this.brainGone(h.id);
        h.status = 'alive';
        h.staffIn = true; // (eaten again: that brain doesn't pay: ./bringin.js)
        h.fear = 30;
        h.invulnUntil = now + 4000;
        h.anchor = { x: M.center(c), z: M.center(r), t: now };
        this.tp(h, M.center(c), M.center(r));
        this.emit('revived', { id: h.id });
        this.sync();
        this.markTampered();
        return { ok: true, message: `${this.nameOf(h.id)} is back.` };
      }
      case 'bringPlayer':
      case 'bringVerity':
        return this.bringIn(staff, String(params.playerId || ''), actionId === 'bringVerity' ? 'verity' : 'player', now); // (./bringin.js)
      case 'vault':
        if (!this.vault) return { ok: false, message: "There's no vault this round (it's off in the settings, or there was nowhere for it)." };
        if (this.vault.open) return { ok: false, message: 'The vault is already open.' };
        this.openVault(now);
        this.markTampered();
        return { ok: true, message: 'The nuke vault is open.' };
      case 'openExit':
        if (this.eventId === 'warzone') return { ok: false, message: 'Warzone has no exit.' };
        if (!this.map.exit) return { ok: false, message: "There's no way out on this floor (the nuke is the way)." };
        if (this.exitOpen) return { ok: false, message: this.repair ? 'The elevator already works.' : this.liftExit() ? 'The elevator already has power.' : 'The exit is already open.' };
        this.openExit(now);
        this.markTampered();
        return { ok: true, message: this.repair ? 'The elevator is fixed: its doors are open and every part is in (someone still has to press its button).' : this.liftExit() ? 'The elevator has power: its doors are open.' : 'The exit is open.' };
      case 'nextFloor':
        if (this.plan.length < 2) return { ok: false, message: 'This is a one-floor round (the Floors setting).' };
        if (this.ride) return { ok: false, message: "It's already on its way up." };
        if (this.floorI >= this.plan.length - 1) return { ok: false, message: `This is the top floor (floor ${this.floor.n}).` };
        if (this.phase !== 'hunt' && this.phase !== 'hide') return { ok: false, message: 'Not right now.' };
        this.skipFloor(now);
        this.markTampered();
        return { ok: true, message: `The elevator's going up to floor ${this.floor.n}.` };
      case 'bot': {
        const people = this.vs.filter((v) => v.id && !v.left);
        if (!people.length) return { ok: false, message: this.vs.length > 1 ? 'They\'re all bots already.' : 'Verity is already a bot.' };
        const toBot = people.some((v) => !v.bot);
        for (const v of people) {
          v.botForced = toBot;
          v.bot = toBot;
          if (toBot) this.botOf(v).forget(); else { v.tpSeq++; this.sync(v.id); }
        }
        this.markTampered();
        return { ok: true, message: toBot ? `The bot is driving ${people.length > 1 ? 'every Verity' : 'Verity'}.` : `${people.map((v) => this.nameOf(v.id)).join(' and ')} ${people.length > 1 ? 'have them' : 'has Verity'} back.` };
      }
      case 'addTime': {
        const mins = Number(params.minutes);
        if (!Number.isFinite(mins) || mins === 0) return { ok: false, message: 'How many minutes?' };
        this.endsAt = Math.max(now + 15_000, this.endsAt + clamp(mins, -120, 120) * 60_000);
        this.sync();
        this.markTampered();
        return { ok: true, message: `${clock(this.endsAt - now)} left.` };
      }
      default:
        return { ok: false, message: 'Unknown action.' };
    }
  }
}

Object.assign(RunFromVerity.prototype, EventsMixin, FormsMixin, PartsMixin, GearMixin, ObjectsMixin, MI.MissionsMixin, RpgMixin, FlameMixin, CashoutMixin, SeasonMixin, TurncoatMixin, WarzoneMixin, BringInMixin, SkinsMixin);

module.exports = RunFromVerity;
module.exports.ABILITY = ABILITY;
module.exports.DIFFICULTY = DIFFICULTY;
module.exports.TAUNTS = TAUNTS;
