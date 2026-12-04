// Run from Verity — the Verity types: him, and the variants of him that came after (the fans' Verity Variants, each
// a colour and a nature: Lovity pink and loving, Falsity blue and lying, Cruelty red and hostile, Obesity black (his
// colour on the HUD: orange), huge and always hungry; and the Lord, purple and gold, for staff). Shared by the server
// (what each one does) and the browsers (how each looks and sounds, the armory's cards), like guns.js.
//
// Whoever plays Verity picks which one they are, in the armory (bought with the money they earn in Upgrade
// Development's 🫥 branch, engine/tree.js: in this order, each dearer than the last); a bot Verity plays whichever the
// room's setting says. A hidden type (Obesity) is in none of
// that: not the armory, not the bots' lineup, not the staff's menus; only staff chat commands (/obesity,
// /alwaysobesity: server/games/runfromverity/index.js) make someone him.
//
//   dodge: the share of the bullets that would hit her that just don't (they vanish into little hearts); blast: how much
//     of a blast's damage still lands
//   negate: the share of every hit that doesn't count
//   speed: × his crawl, lunge and ball (every type ×0.9 of what it was on 2026-11-17, at the owner's ask, but Cruelty,
//     already slowed to 0.88); kill: × how long a pin and a meal take; eat: × how long the meal takes (on top);
//     fear: × how frightening he is close up; bulk: × how wide his body is (for bullets too)
//   special: the ability on his special key ('disguise', 'jump' or 'decoys'); disguiseMs; decoys (how many)
//   hidden: only by staff command (never listed, bought or picked)
//   walls: he walks through walls (and they come down)

export const VTYPES = {
  verity: {
    id: 'verity', name: 'Verity', short: 'VERITY', icon: '🫥', color: '#e8c33a', price: 0,
    blurb: 'Himself: the 21-foot thing from the series, and his lemon-yellow ball. Everything you know about him.',
    perk: 'No tricks: just him.',
    speed: 0.9,
  },
  lovity: {
    id: 'lovity', name: 'Lovity', short: 'LOVITY', icon: '💗', color: '#ff6fb0', price: 900,
    blurb: 'Pink, and she loves you so much. About a third of the bullets that would hit her just don\'t: they turn into little hearts in the air.',
    perk: '35% of the bullets that would hit her vanish into hearts.',
    dodge: 0.35, blast: 0.65, speed: 0.9,
  },
  falsity: {
    id: 'falsity', name: 'Falsity', short: 'FALSITY', icon: '🎭', color: '#3f86ff', price: 1800,
    blurb: 'Blue, and nothing he says is true. He can look like one of them for 15 seconds, their name over his head and all, and walk right up to the others. A bullet in him ends it, and hurts a quarter more than usual.',
    perk: 'Disguise: looks like one of the hiders (their name too) for 15 s; shot in it, he takes ×1.25.',
    special: 'disguise', disguiseMs: 15_000, speed: 0.9,
  },
  cruelty: {
    id: 'cruelty', name: 'Cruelty', short: 'CRUELTY', icon: '😈', color: '#d42a1e', price: 3200,
    blurb: 'Red, and angry at everything. A little slower than him, but more frightening, and quicker to finish what he starts: a pin and a meal take three-quarters of the time. And no one-shots: a hit that would take all of his health from full leaves him on 1%.',
    perk: 'A little slower; pins and eats in ¾ of the time; no one-shots (from full health, he\'s left on 1%).',
    speed: 0.88, kill: 0.75, fear: 1.35, tough: 0.01, // (tough: from full health, a hit that would put him down leaves him on 1%: the owner's ask, 2026-12-02) // (speed was 1.1: ×0.8 at the owner's ask, 2026-11-13; his ball too, it's × his crawl. Left at 0.88 when the rest went ×0.9, 2026-11-17)
  },
  obesity: {
    id: 'obesity', name: 'Obesity', short: 'OBESITY', icon: '🍩', color: '#f08a24', price: null, hidden: true,
    blurb: 'Black from head to foot, enormous, and always hungry. He\'s slow (three-quarters of the speed), but he jumps: when he comes down, every wall within 5 m comes down too, and he lands on everyone in it: they\'re dead. And he doesn\'t chew: he swallows, in a quarter of the time.',
    perk: 'Jump: the walls within 5 m come down and he lands on everyone there; slower; swallows in ¼ of the time.',
    speed: 0.675, eat: 0.25, bulk: 1.45, special: 'jump', // (0.75 till 2026-11-17: still three-quarters of plain Verity's)
  },
  lord: {
    id: 'lord', name: 'Lord Verity', short: 'LORD VERITY', icon: '👑', color: '#9a5cff', price: null, staffOnly: true,
    blurb: 'Staff only. Crowned in gold, and the walls don\'t stop him: he walks straight through them, and they come down. Half of every hit doesn\'t count. His special calls 25 more of him all over the level (harmless: they only wander), and again sends them away.',
    perk: 'Walks through walls (they come down); half of every hit doesn\'t count; 25 decoys.',
    negate: 0.5, special: 'decoys', decoys: 25, walls: true, speed: 0.9,
  },
};

/** The order they're shown (and unlocked) in. */
export const VORDER = ['verity', 'lovity', 'falsity', 'cruelty', 'lord']; // (not the hidden ones: Obesity)
/** What a bot Verity can be (the Lord only if the staff make him one). */
export const BOT_TYPES = ['verity', 'lovity', 'falsity', 'cruelty'];
export const DEFAULT_TYPE = 'verity';
/** The most Veritys a round can have (only a room the staff made bigger than ten gets past three). */
export const MAX_VERITYS = 2;

export const typeOf = (id) => VTYPES[id] || VTYPES[DEFAULT_TYPE];

/**
 * How many Veritys a round has: one, and two once `from` or more are playing (5 by default), never more than `max`
 * (the room's settings: maxVeritys 1 or 2, twoFrom). players: everyone in the round, people and bots.
 */
export const veritysFor = (players, max = MAX_VERITYS, from = 5) => Math.max(1, Math.min(MAX_VERITYS, max | 0 || 1, (players | 0) >= from ? 2 : 1));
