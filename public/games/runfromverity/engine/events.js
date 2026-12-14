// Run from Verity — the Events: something different about every round. Shared by the server (which runs them) and
// the browsers (which show them, and draw the ones you can see: the mist, the dark, the blood moon, the rubble).
// Picked at random each round unless the host picks one (the Event setting); the countdown before the round reveals
// it. `text` is what hiders are told; `him` is what he's told.

export const EVENTS = {
  cardboard: {
    id: 'cardboard', name: 'Cardboard Kingdom', icon: '📦', color: '#e0a85a',
    text: 'Unlimited building. Endless boxes for everyone, and they go up in a blink: wall him out, build forts, box in the breakers. But he\'s had practice. He rips through them in a half a second.',
    him: 'They have endless boxes tonight. You rip through them in a half a second.',
  },
  crumbling: {
    id: 'crumbling', name: 'The Crumbling', icon: '🏚️', color: '#c9a978',
    text: 'The level is falling apart. Whole stretches of wall are already rubble, and every half a minute another part caves in with a roar. Listen for the rumble: it might open a way out, or open you up to him.',
    him: 'The walls are coming down all round. A collapse right on top of you stuns you for a moment.',
  },
  mist: {
    id: 'mist', name: 'The Mist', icon: '🌫️', color: '#cfc7a4',
    text: 'A thick, sour fog has rolled in. You can see a few metres, and so can he. Sound carries further in it, and a flashlight just lights up the fog.',
    him: 'You can barely see in the fog, but sound carries: you hear them from further away.',
  },
  doppel: {
    id: 'doppel', name: 'Doppelgänger', icon: '👯', color: '#a77bff',
    text: 'There are two of him. One is a hollow copy: it can\'t eat you, but it hunts like him and sounds like him, and when it reaches you it screams in your face and shows him where you are. One bullet breaks a copy (it re-forms somewhere else). Which one\'s real?',
    him: 'A hollow copy of you hunts with you. It can\'t eat them, but it scares them and shows you where they are.',
  },
  payday: {
    id: 'payday', name: 'Payday', icon: '💵', color: '#3ddc84',
    text: 'Cash is scattered all over the floor: real money for your account, if you live to spend it, and the whole round pays half as much again. But cash rustles when you pick it up, and he hears it. If he gets you, everything you were carrying spills out.',
    him: 'There\'s cash everywhere, and you hear every bill they pick up. The round pays half as much again.',
  },
  roulette: {
    id: 'roulette', name: 'Gun Roulette', icon: '🎰', color: '#ff7a3d',
    text: 'Everyone gets a random gun from the armory, and every 60 seconds the wheel spins again (fresh ammo each time). Every so often it lands on something nobody should have.',
    him: 'Their guns change every minute. Sooner or later one of them gets something terrible.',
  },
  dark: {
    id: 'dark', name: 'Lights Out', icon: '🌑', color: '#7d93d6',
    text: 'Every panel in the level is dead. All you have is the light you carry: your flashlight won\'t run out tonight, but in the dark it\'s a beacon. The breakers and the exit glow faintly.',
    him: 'Every light is dead. They\'re blind without their flashlights, and a flashlight is a beacon to you.',
  },
  bloodmoon: {
    id: 'bloodmoon', name: 'Blood Moon', icon: '🩸', color: '#ff4040',
    text: 'He\'s starving. He\'s faster and angrier, his tricks recharge in half the time, and every so often he howls and feels where you all are. But he\'s brittle: two carbine hits put him down, and he\'s back in half the time.',
    him: 'You\'re starving: faster, your tricks recharge twice as fast, and you howl to feel where they are. But two hits put you down.',
  },
  drops: {
    id: 'drops', name: 'Supply Drops', icon: '🪂', color: '#4fc3f7',
    text: 'Every 40 seconds something crashes down through the ceiling: ammo, almond water, boxes, and sometimes a gun from the armory, yours for the round if you get there first. Everyone hears where it lands. So does he.',
    him: 'Supplies crash through the ceiling every 40 seconds. You hear where. They\'ll come running.',
  },
  haunted: {
    id: 'haunted', name: 'Haunted', icon: '👻', color: '#9fe8ff',
    text: 'His ghosts don\'t fade tonight. A new one drifts in every 30 seconds (up to five) and wanders until someone shoots it, shrieking at whoever it finds and showing them to him.',
    him: 'Your ghosts don\'t fade: a new one drifts out every 30 seconds and hunts on its own.',
  },
  adrenaline: {
    id: 'adrenaline', name: 'Adrenaline', icon: '⚡', color: '#ffe14d',
    text: 'Everyone\'s wired. You never run out of breath and you run faster. He crawls and lunges faster too, and his lunge recharges sooner. Fast and loud.',
    him: 'You\'re wired: you crawl and lunge faster, and your lunge recharges sooner. So are they: they never tire.',
  },
  // ---- the big ones (Prompt 29): new rules and new ways to win. Each says the fewest players it needs (min), the
  // goal shown at the top of the screen all round (goal: { hider, him }), and what it changes about the round
  // (floors: 'one' = always the one-floor round; vault: false = no nuke vault; ammo: 'unlimited' = reserves never run
  // out, so the pay and the missions for hits are capped: CAPS; veritys: 1 = only ever one of him; breakers: 0 = no
// breakers, so no way out). See the handoff's "How a new Event plugs in".
  doubletrouble: {
    id: 'doubletrouble', name: 'Double Trouble', icon: '👥', color: '#ff5fa2', min: 3, big: true, ammo: 'unlimited',
    text: 'One of you isn\'t hiding tonight: another player has been picked to be him too, so there\'s one more of him than usual. They share their tricks and each pins on their own. But nobody runs dry: unlimited ammo for everyone (you still have to reload). Get out, or outlast them.',
    him: 'There\'s one more of you than usual: another player was picked to hunt with you. Your tricks are shared. They have unlimited ammo tonight, so don\'t stand in the open.',
    goal: { hider: '👥 One more of him · ∞ ammo · get out or survive', him: '👥 Hunt together · they have ∞ ammo' },
  },
  glitch: {
    id: 'glitch', name: 'The Glitch', icon: '👾', color: '#39ffd2', min: 1, big: true, floors: 'one',
    text: 'The Backrooms have glitched. Pieces of two to four levels (different ones every round) are stitched together into one map, a little bigger than usual: the yellow of Level 0 might run straight into the sewers, then the Poolrooms, then the mall. Each piece keeps its own rules. The seams flicker, and the glitch rifts (the tears in the air) throw you somewhere else. The breakers are spread across the pieces.',
    him: 'Several levels glitched into one. Each piece has its own rules (you squeeze through tight ones). The rifts throw you somewhere else too.',
    goal: { hider: '👾 Levels stitched together · rifts throw you elsewhere', him: '👾 Levels stitched together · rifts throw you elsewhere' },
  },
  infection: {
    id: 'infection', name: 'Infection', icon: '🧟', color: '#9be24a', min: 3, big: true, floors: 'one', vault: false, veritys: 1,
    text: 'Nobody is out tonight, and it starts with just one of him. Whoever he catches gets back up a few seconds later as a small Verity, and hunts the rest of you: smaller, weaker, slower to bite, and with none of his tricks. Shoot a small one while it has someone and they\'re free. Some get up as green zombies instead: a zombie only has to touch you to get you, but one hit knocks it down for a few seconds. You win if anyone is still themselves when time runs out, or anyone gets out.',
    him: 'Tonight it starts with just you. Everyone you catch gets up as a small Verity on your side (weaker, slower to bite, no tricks), or as a green zombie that gets them with a touch. Catch every one of them before time runs out.',
    goal: { hider: '🧟 Stay yourself: survive or get out', him: '🧟 Infect every one of them' },
  },
  // (batch 2. veritys: 1 = only ever one of him, however many play)
  dontblink: {
    id: 'dontblink', name: 'Don\'t Blink', icon: '👁️', color: '#d8e6ff', min: 3, big: true,
    text: 'He can only move while nobody is looking at him. Unseen, he\'s very fast and makes no sound. Looked at, he freezes solid and bullets bounce off him. But your eyes get tired: everyone has to blink every so often (you\'re warned first), and staring at him tires them twice as fast. Take turns watching. He has to be lit, or in your flashlight, for your eyes to hold him.',
    him: 'You can only move while none of them is looking at you, and then you\'re very fast and silent. While they look, you\'re frozen and bullets can\'t hurt you. They have to blink: that\'s your moment.',
    goal: { hider: '👁️ Keep eyes on him · take turns blinking · get out or survive', him: '👁️ Move only when nobody\'s looking' },
  },
  colossus: {
    id: 'colossus', name: 'Colossus', icon: '🗿', color: '#c98b5a', min: 2, big: true, floors: 'one', vault: false, ammo: 'unlimited', veritys: 1, breakers: 0,
    text: 'There\'s only one of him tonight, and he\'s enormous: nearly three times his size, hunched under the ceiling, with a huge health bar that grows with your team, and shooting his arms and legs out doesn\'t slow him down. He walks straight through walls and stomps the floor to knock you flat. There\'s no way out. Bring him down before he flattens three-quarters of the level: unlimited ammo, supplies crashing in, and the back of his head takes double.',
    him: 'You\'re a giant tonight: walls come down as you walk, and your attack with nobody in reach is a stomp that knocks them flat. Flatten 75% of the level\'s walls, or hold out till the clock runs out. Your health is huge, and broken arms and legs don\'t slow you down. They have unlimited ammo, and the back of your head is your weak spot.',
    goal: { hider: '🗿 Bring the giant down before the level\'s flattened', him: '🗿 Flatten the level · don\'t go down' },
  },
  hunting: {
    id: 'hunting', name: 'Hunting Season', icon: '🏹', color: '#7fc26b', min: 2, big: true, floors: 'one', vault: false, veritys: 1, breakers: 0,
    text: 'Turned upside down: tonight you hunt him. He\'s small, quick and quiet, he has three lives and all his tricks, and he can still bite. A sensor pings roughly where he is every 15 seconds. Take all three of his lives before the clock runs out. Your ammo is the usual, so make it count: crates of ammo crash in every 30 seconds (everyone hears where).',
    him: 'Tonight they hunt you. You\'re small, quick and quiet, with three lives and all your tricks. A sensor shows them roughly where you are every 15 seconds. Survive the clock.',
    goal: { hider: '🏹 Hunt him: take all three lives · 🪂 ammo drops', him: '🏹 Survive the clock' },
  },
  closing: {
    id: 'closing', name: 'The Closing Dark', icon: '🕳️', color: '#8a6cff', min: 2, big: true, floors: 'one', vault: false,
    text: 'The level is being swallowed from the outside in. A wall of nothing closes on the exit in stages: a warning, then that whole ring is gone, and anyone still in it after a few seconds goes with it. Breakers caught in it move inward. The last stage leaves a small room round the exit. He can\'t be hurt by it, but it pushes him in too.',
    him: 'The dark closes in on the exit in stages, and it pushes you in with them. Anyone it catches is yours. The last stage leaves a small room round the exit.',
    goal: { hider: '🕳️ Stay inside the dark · get out or survive', him: '🕳️ The dark herds them to you' },
  },
  // (batch 3)
  turncoat: {
    id: 'turncoat', name: 'The Turncoat', icon: '🎭', color: '#c46bd6', min: 4, big: true, floors: 'one', vault: false, veritys: 1,
    text: 'One Verity, and one of you is secretly working for him tonight. The turncoat looks like everyone else, but can quietly cut a breaker\'s power (it goes off a few seconds later, so nobody sees who), mark one of you so he sees you for a few seconds, or jam a friend\'s gun for a moment. Think you know who it is? Press your vote key to call a vote: the hunt pauses, and everyone still hiding picks a name or skips. If more than half of you pick the same person, they\'re voted out, and dead: out of the round, turncoat or not. Pick the wrong one and he also gets a few seconds of seeing all of you. He knows who the turncoat is.',
    him: 'One of them is secretly working for you tonight, and you\'re told who (they\'re marked for you whenever you can see them). Breakers will lose their power, guns will jam, and now and then one of them will be shown to you. They can stop the hunt to vote someone out: you wait while they vote, and whoever they pick is dead; if they pick wrong, you see all of them for a few seconds.',
    goal: { hider: '🎭 One of you works for him · call a vote to find them · get out or survive', him: '🎭 One of them is on your side' },
  },
  otherside: {
    id: 'otherside', name: 'The Other Side', icon: '🪞', color: '#9bb7c9', min: 2, big: true, floors: 'one', vault: false,
    text: 'There are two of this level tonight: the one you know, and a rotted copy lying right on top of it. Walk up to one of the mirrors standing around and press your use key to cross to the other side. He can only catch you on the side he\'s on, and your bullets go straight through him from the other one. He starts on the rotted side, but he uses the mirrors too. Some breakers are only on one side; a box moved on one side moves on both.',
    him: 'There are two of this level: theirs, and the rotted copy you start in. You can only catch them (and they can only shoot you) on the side you\'re on. Walk up to a mirror and press your mirror key to cross. Some of their breakers are only on one side.',
    goal: { hider: '🪞 Two sides: mirrors cross over · he only gets you on his side', him: '🪞 Two sides: cross the mirrors to find them' },
  },
  shrunk: {
    id: 'shrunk', name: 'Shrunk', icon: '🐭', color: '#f2c14e', min: 3, big: true, floors: 'one', vault: false,
    text: 'You\'re a few inches tall tonight, and the level\'s enormous. He can hardly see you, but he hears you squeak, and one grab or one swipe and you\'re gone. The little arches at the foot of the walls are mouse holes, right through: walk into one (or press your use key at it) and you crawl out the other side, where he can\'t follow. Crouch in one and he can\'t reach you, for a few seconds at a time. Each breaker is a giant lever: it takes two of you to pull. Your guns barely tickle him, but hit the same leg four times quickly and he trips.',
    him: 'They\'re tiny tonight: hard to see, but you hear them squeak, and one grab or swipe takes them. They crawl through mouse holes you can\'t follow them through, and hide in them where you can\'t reach (not for long), and their breakers take two of them to pull. Their bullets barely hurt, but four in the same leg and you trip.',
    goal: { hider: '🐭 You\'re tiny: pull the levers in pairs · get out or survive', him: '🐭 They\'re tiny: one grab gets them' },
  },
  // (the owner's: a heist. No breakers and no way out: the only way to win is to cash out. Numbers: CASHOUT)
  cashout: {
    id: 'cashout', name: 'Cashout', icon: '💰', color: '#f5c842', min: 2, big: true, floors: 'one', vault: false, breakers: 0,
    text: 'A heist. There\'s a steel vault somewhere in the level: press your use key on it and its dial starts turning (25 seconds, and it ticks loudly). Then it bursts open and the cash box inside is yours to carry (everyone can see who has it, and it slows you down). Take it to the cashout, the tall machine far across the level, and it counts the money for 60 seconds. When it\'s done, you win. If he gets to the cashout while it\'s counting and holds there for 4 seconds, he steals it and wins: shoot him off it. There\'s no exit tonight, and if time runs out before you cash out, he wins.',
    him: 'They\'re robbing a vault. When it opens, one of them carries the cash box to the cashout (the tall machine), which takes 60 seconds to count it. Catch whoever\'s carrying it (it drops where they fall), or get to the cashout while it\'s counting and hold your smash key there for 4 seconds to steal it. Hits knock you off it. If the clock runs out before they cash out, you win.',
    goal: { hider: '💰 Open the vault · carry the cash to the cashout · hold it 60 s', him: '💰 Stop the heist · steal it at the cashout' },
  },
  // (the owner's: team deathmatch. Each side shares a pool of respawns; no exit. vault: 'always' — the nuke vault's on
  // whatever the room says. Numbers: WAR; server ./warzone.js, browser warzonefx.js)
  warzone: {
    id: 'warzone', name: 'Warzone', icon: '⚔️', color: '#e0603a', min: 2, big: true, floors: 'one', vault: 'always',
    text: 'Team against team. Your side shares a pool of respawns, and so does his (the more players, the more: 6 with three of you): whenever anyone goes down (one of you, or one of him), they\'re back 5 seconds later somewhere away from the enemy, with 3 seconds of protection (shooting ends it), and their side has one respawn fewer. Tonight one touch from him and you\'re down. Once a side has no respawns left, nobody on it comes back: take down whoever\'s left and you win. You start with a carbine; better guns lie around the level, and there are always about ten ammo crates somewhere (take one and another drops from the ceiling somewhere else 15 seconds later). It starts dark: each breaker you switch on lights up its part of the level, and he can\'t switch them off. Find the nuke vault\'s switches, hold its door open and hold its button with your team: the blast takes 10 respawns off his side (and anyone near him when it lands goes down too). There\'s no exit. After 10 minutes, the side with more respawns left wins.',
    him: 'Team against team. Your side shares a pool of respawns, and so do they (the more players, the more). Catch one of them and they\'re down at once (their side has one respawn fewer); when they put you down you\'re back out of a vent 5 seconds later (yours has one fewer). Once a side has no respawns left, nobody on it comes back: take down whoever\'s left and you win. Guard the nuke vault: if they set it off, your side loses 10 respawns. After 10 minutes, the side with more respawns left wins.',
    goal: { hider: '⚔️ Take down his side · 📦 crates · ⚡ lights · ☢️ −10', him: '⚔️ Take down their side' },
  },
};

export const EVENT_ORDER = ['cardboard', 'crumbling', 'mist', 'doppel', 'payday', 'roulette', 'dark', 'bloodmoon', 'drops', 'haunted', 'adrenaline', 'doubletrouble', 'glitch', 'infection', 'dontblink', 'colossus', 'hunting', 'closing', 'turncoat', 'otherside', 'shrunk', 'cashout', 'warzone'];

/**
 * Cashout. open: ms from the press on the vault to its bursting open; cash: ms the cashout counts for (the hiders win at
 * the end); steal: ms he holds his key at it to steal it; reach: how close (m) he has to be to the cashout's front to steal;
 * use: how close (m) a hider has to be to the vault or the cashout to use it (the cash box: take); slow: × the carrier's
 * speed; pos: ms between where the cash box is, for everyone (it's never hidden); pay: { open, deliver, steal } $ once a
 * round to whoever did it; far: the cashout's walking distance from the vault, × the furthest it could be.
 */
export const CASHOUT = { open: 25_000, cash: 60_000, steal: 4000, reach: 2.8, use: 2.2, take: 1.8, slow: 0.8, pos: 1000, pay: { open: 25, deliver: 40, steal: 40 }, far: 0.75 };

/**
 * Warzone. lives: each side's shared respawns; respawn: ms from going down to coming back (both sides); protect: ms of
 * protection after a respawn (a hider's ends when they attack; his when he grabs or uses an ability); ms: the round's
 * clock (the hiding time's cut to hide ms); crates: ammo crates on the level at once; again: ms after one's taken till
 * another drops somewhere else; box: what one holds (carbine rounds' worth: G.boxRounds, whatever you carry); start:
 * the carbine's [loaded, spare] at the start and every respawn; guns: better guns lying about (+1 for every two hiders,
 * up to most), gunAgain: ms till a taken one is replaced somewhere else; nuke: respawns the blast takes off his side;
 * breakers: how many (each lights its part of the level); switches: the vault's, at most; need: hands on its button,
 * at most; apart: m a crate drops at least this far from another; pay: base, kill (each, up to kills), win, nuke (on
 * the button, once), cap (Verity's mission counts, each); keep: missions' and the leaderboard's count of downs.
 *
 * lives: the respawns each side shares, set as the round starts (warPool: per × everyone in it, people and bots, both
 * sides, to the nearest step, at least least; then share of that (three fifths), rounded up: the owner found the
 * rounds too long. 3 → 6, 4 → 6, 5 → 9, 6 → 12, 8 → 15, 10 → 18). Joining
 * or leaving later doesn't change it. The nuke's 10 can be all of a small game's pool: then every one of him it knocks
 * down is out, and the hiders win.
 *
 * The ammo (a carbine hit: 120 of his health to the head, 60 to the torso): at the most usual size (8 in all: 25
 * respawns) 25 + the last of him ≈ 27 downs of 500 = ~13,500 health: ~113 carbine rounds all to the head, ~225 all to
 * the torso (more for a big team: his health grows with it, and so do their guns). Everyone starts with 8 + 16 = 24 and
 * gets 24 again every respawn; ten crates of 8 are always out there, refilled 15 s after each is taken: two hiders
 * taking one each every 40 s for 10 minutes bring in 240 on top of their 48. Plenty for 25 downs with misses, and
 * nobody runs dry for long (a bigger pool comes with more of them, and more rounds).
 */
/** Warzone's respawns for each side, for n in the round (people and bots, both sides): WAR.lives. */
export function warPool(n) { const L = WAR.lives; const full = Math.max(L.least, Math.round((L.per * Math.max(0, n | 0)) / L.step) * L.step); return Math.ceil((full * L.share[0]) / L.share[1]); }

export const WAR = {
  lives: { per: 3, step: 5, least: 5, share: [3, 5] }, respawn: 5000, protect: 3000, ms: 600_000, hide: 10_000, crates: 10, again: 15_000, box: 8, start: [8, 16],
  guns: 2, most: 6, gunAgain: 45_000, nuke: 10, breakers: 4, switches: 3, need: 3, apart: 6,
  pay: { base: 20, kill: 10, kills: 8, win: 50, nuke: 25 }, cap: 4, keep: 3,
};

/**
 * Don't Blink. every: ms between blinks (random in between); warn: ms of warning first; shut: ms your eyes are shut
 * (black); tire: how much faster the next blink comes while you're watching him; fov: how far off the middle of your
 * view he can be (radians, either way) and still be watched; far: m; lit: how bright his spot must be (or he's in your
 * flashlight's beam, within beam m); speed: × his crawl and lunge (he only moves unseen); stare: ms of eyes on him
 * while he has someone and he lets go.
 */
export const BLINK = { every: [8000, 12_000], warn: 1500, shut: 500, tire: 2, fov: 0.85, far: 30, lit: 0.22, beam: 16, speed: 1.9, stare: 3000 };

/**
 * Colossus. size: × his length and width (and his reach); tall: × his height (a stoop: he stays under the ceiling);
 * hp: his health, × the usual (HP), plus per for each of them; speed: × his crawl and lunge; back: × a hit to the back
 * of his head; flatten: the share of the level's inside walls down and he wins; stomp: { r: who's knocked flat (m),
 * walls: m of wall it brings down, cd: ms }; drops: ms between supply drops; walk: × how wide the walls he walks into come down.
 * mul: × all of that (the owner, 2026-12-10: three times the health; what takes a share of his health, a sniper's or a
 * rocket's headshot, a rocket's blast, a punch, takes that share of the health before ×mul, so everything takes three
 * times as many). flatten was 0.4 till 2026-12-10 (of the walls that can come down: every inside wall, in every level).
 * Broken limbs don't slow him (server limbMul, seeker.js).
 */
export const COLOSSUS = { size: 2.6, tall: 1.38, hp: 6, per: 2.5, mul: 3, speed: 0.9, back: 2, flatten: 0.75, stomp: { r: 4.2, walls: 2.6, cd: 7000 }, drops: 30_000, walk: 2 };

/**
 * Hunting Season. scale: his size; speed: × his crawl and lunge; lives; ping: ms between sensor pings; off: how far off
 * one can be (m); ms: the clock, at most; reset: ms till he's back after a life. drops: the hunters' ammo is the usual
 * (the room's setting), so crates of it crash in: the first at first ms, then every `every` ms, `most` in a round, each
 * with per boxes a hunter (× the ammo setting: scarce 0.6, plenty 1.6), at least min.
 */
export const HUNT = { scale: 0.55, speed: 1.15, lives: 3, ping: 15_000, off: 5, ms: 300_000, reset: 8000, drops: { first: 20_000, every: 30_000, most: 8, per: 1, min: 2 } };

/**
 * The Closing Dark. rings: the radius left after each stage (× the furthest corner from the middle, but never less
 * than min m); at: when each closes (× the hunt's time); warn: ms of warning; grace: ms you can be in the dark before
 * it takes you.
 */
export const CLOSING = { rings: [0.78, 0.58, 0.4, 0.24], at: [0.18, 0.36, 0.54, 0.72], warn: 20_000, grace: 4000, min: 6 };

/**
 * Infection's small ones: everything about them × these. scale: their size (and their hit shapes, and their reach);
 * speed: crawl and lunge; bite: how long a pin and a bite take (longer: easier to shoot them off); hurt: every hit on
 * them counts this much more (less health); fall: ms from being caught to lying there as one of him; rise: ms more
 * till they get up and hunt.
 */
export const INFECT = { scale: 0.6, speed: 0.9, bite: 1.6, hurt: 2.5, fall: 2500, rise: 2500 };

/**
 * Infection's zombies: someone caught who can't play him (staff's "never Verity") gets up as one of these instead,
 * still a person (first-person, their own keys) on his side. speed: m/s, always (a human walks 1.75 and sprints 3.7,
 * so a sprint gets away); reach: m from them to a human (their middles), in plain view, to get them; again: ms before
 * they can get anyone else; stun: ms a hit (a bullet, the flamethrower, a punch, a shield) knocks them down for;
 * grace: ms after they're up before another hit downs them again; pay: $ for each one they get, at most payMax of
 * them; win: $ more if his side wins (and nothing for being shot).
 */
export const ZOMBIE = { speed: 2.9, reach: 1.0, again: 2000, stun: 4000, grace: 1500, pay: 30, payMax: 3, win: 40 };

/**
 * Shrunk. scale: the hiders' size (their eyes, their figures, where their shots come from); gun: × every hit on him;
 * sight: × how far he sees (they're tiny); hear: × how far he hears them (they squeak); trip: the same leg hit `hits`
 * times within `window` ms and he goes over, stunned for `ms`; hole: the mouse holes, passages through the foot of a
 * wall (crouch at either end, within r m, and he can't reach you, for ms at a time, then cd ms before that works again;
 * walk into one (anywhere in its catch zone, holeAt: wide m either side of it along the wall, deep m out from the
 * wall's face; moving into the wall, within about 75° of straight at it: cos) for push ms (it counts down, not back to
 * nothing, when you wobble), or press your use key there, and you crawl through it and out of the other end crawl ms
 * later, out of his reach meanwhile, then again ms before the next; lag: what the server allows over the zone, for
 * where it has you; one for every `per` cells, at least min. enter: a bot's reach. Was a 0.55 m circle round one point,
 * 53° and 200 ms that a wobble set back to nothing, till 2026-12-10: people kept sliding past them);
 * solo: how fast a breaker goes with only one of them left to work it (two are needed otherwise); chew: ms after he
 * takes one before he can grab again.
 */
export const SHRUNK = { scale: 0.15, gun: 0.35, sight: 0.4, hear: 1.25, trip: { hits: 4, window: 5000, ms: 4000 }, hole: { r: 0.8, ms: 8000, cd: 15_000, per: 14, min: 6, enter: 0.55, wide: 0.8, deep: 0.9, cos: 0.25, push: 120, lag: 0.6, crawl: 900, again: 2500 }, solo: 0.4, chew: 8000 };

/**
 * Shrunk: the mouse hole whose catch zone (x, z) is in, or null: { o, k: 1 at its a end (-1: b), n: [x, z] the way
 * through from there (into the wall), t: m along the wall from the hole's middle, dep: m out from the wall's face }.
 * The zone, each side: within hole.wide m of the hole along the wall, from the wall's face out to hole.deep m (+ slack:
 * the server's allowance for where it has you). Works on the server's holes and the browser's (both have a and b, the
 * ends: a hider's width and 5 cm off each face). ok(o): a hole still there (its wall standing). The nearest wins. One
 * rule for the prompt, walking in, the use key and the server.
 */
export function holeAt(holes, x, z, slack = 0, ok = null) {
  const H = SHRUNK.hole; let best = null; let bd = Infinity;
  for (const o of holes || []) {
    if (!o || !o.a || !o.b || (ok && !ok(o))) continue;
    let nx = o.b[0] - o.a[0]; let nz = o.b[1] - o.a[1]; const L = Math.hypot(nx, nz) || 1; nx /= L; nz /= L;
    const px = x - (o.a[0] + o.b[0]) / 2; const pz = z - (o.a[1] + o.b[1]) / 2;
    const s = px * nx + pz * nz; const t = Math.abs(pz * nx - px * nz); const dep = Math.abs(s) - (L / 2 - 0.35); // (0.35: a hider's width and 5 cm: the face)
    if (t > H.wide + slack || dep > H.deep + slack || dep < -0.15 - slack) continue;
    const sc = t + Math.max(0, dep);
    if (sc < bd) { bd = sc; best = { o, k: s < 0 ? 1 : -1, n: s < 0 ? [nx, nz] : [-nx, -nz], t, dep }; }
  }
  return best;
}

/**
 * The Other Side. mirrors: how many (one for every per cells, at least min, apart m from each other); reach: a bot
 * this close steps through; use: how close a person is to a mirror for their use key to take them through (the prompt
 * shows then), useHim: him, with his mirror key; lag: what the server allows over that (where their browser had them a
 * moment ago); again: ms before a mirror takes you again; rot: the light on the rotted side (× the level's); lonely: ms
 * the bot him goes without seeing anyone on his side before he tries a mirror.
 */
export const OTHER = { per: 30, min: 4, apart: 8, reach: 0.8, use: 1.6, useHim: 2.2, lag: 0.4, again: 2000, rot: [0.55, 0.72, 0.5], lonely: 20_000 };

/** The Other Side: the mirror (of mirrors: [{ x, z }]) a person (him: true for him) at (x, z) can step through, or null. Shared: the prompt and the server agree. */
export function mirrorNear(mirrors, x, z, him = false, slack = 0) {
  const R = (him ? OTHER.useHim : OTHER.use) + slack; let best = null; let bd = R;
  for (const m of mirrors || []) { const d = Math.hypot(m.x - x, m.z - z); if (d < bd) { bd = d; best = m; } }
  return best;
}

/**
 * The Turncoat. cut: a breaker that's on, within reach m, goes off delay ms later (cd: ms before they can again); mark:
 * whoever they mark is shown to him for ms, delay ms later (within far m, in plain view); jam: a friend's gun won't fire
 * for ms (within far m). slack: the server's allowance (m) over what the browser shows, for lag.
 * vote: any hider still in it calls one (first ms into the hunt at the soonest; cd ms after the last; per calls each a
 * round; min hiders still in it). The hunt stops for up to ms while they pick (bots after botMin..botMax ms); more than
 * half of the voters on one name and they're out; then reveal ms of the result before it goes on, everyone safe for
 * safe ms. Wrong: he sees every hider for wrong ms. Right: the turncoat's out; pay: +payAll to every other hider, and
 * +pay more to each who voted for them (once a round: there's one turncoat).
 */
export const TURN = {
  cut: { delay: 8000, cd: 45_000, reach: 3.0 }, mark: { delay: 2500, ms: 6000, cd: 35_000, far: 20 }, jam: { ms: 4000, cd: 30_000, far: 15 }, slack: 1.5,
  vote: { ms: 25_000, first: 30_000, cd: 45_000, per: 2, min: 3, reveal: 4500, safe: 2000, wrong: 10_000, botMin: 2500, botMax: 8000, pay: 20, payAll: 10 },
};

/** The Turncoat's abilities, in order on the bar: [what, key id (keys.js), icon, name, one plain line]. */
export const TC_ABILITIES = [
  ['cut', 'tcCut', '✂️', 'Cut', 'Stand at a breaker that\'s on: it loses its power 8 s later.'],
  ['mark', 'tcMark', '🎯', 'Mark', 'Look at a hider (20 m): he sees them for 6 s, a moment later.'],
  ['jam', 'tcJam', '🔧', 'Jam', 'Look at a hider (15 m): their gun won\'t fire for 4 s.'],
];

/** The Turncoat: the breaker that's on (done(id) says) within TURN.cut.reach (+ slack) of (x, z), nearest; or null. Shared: the prompt and the server agree. */
export function tcBreakerNear(breakers, done, x, z, slack = 0) {
  let best = null; let bd = TURN.cut.reach + slack;
  for (const b of breakers || []) { if (!done(b.id)) continue; const d = Math.hypot(b.x - x, b.z - z); if (d < bd) { bd = d; best = b; } }
  return best;
}

/** With unlimited ammo (an Event's ammo: 'unlimited'): the most each hider is paid for, and counts toward missions, in a round. */
export const CAPS = { dmg: 2000, hits: 40, heads: 12, knockdowns: 3, limbs: 8, saves: 4 };

/** Does this Event fit a round of n players (everyone: people and room bots)? */
export const fits = (id, n) => !EVENTS[id] || n >= (EVENTS[id].min || 1);

/** Why it doesn't (for the countdown and the chat), or null. */
export const whyNot = (id, n) => (fits(id, n) ? null : `${EVENTS[id].icon} ${EVENTS[id].name} needs at least ${EVENTS[id].min} players (there ${n === 1 ? 'is 1' : `are ${n}`}), so this is a classic round.`);

/**
 * The round's Event: the one asked for, or a random one (not the same as last round, and only ones that fit n players:
 * fits). 'none': a classic round. One asked for that doesn't fit n: null (a classic round; whyNot says why).
 */
export function pickEvent(setting, last = null, rnd = Math.random, n = Infinity) {
  if (setting === 'none') return null;
  if (EVENTS[setting]) return fits(setting, n) ? setting : null;
  const pool = EVENT_ORDER.filter((id) => id !== last && fits(id, n));
  return pool[Math.floor(rnd() * pool.length)];
}
