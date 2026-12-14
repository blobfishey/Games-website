// Run from Verity — missions: goals that pay a lot of money when you finish them. Shared by the server (which counts
// everything from the round's real events and pays: server/games/runfromverity/missions.js) and the browsers (which
// only show them: the Tab panel in a round, hud.js; the lobby's card, lobby.js).
//
// Everyone has three at a time (`ACTIVE`); the rest are hidden. Finish one and it pays (the reward table, `TIERS`), and
// a new one is drawn in its place (`drawMission`: a mix of sides and difficulties, never one you've had lately). One
// free swap a day (`SWAP`). Kept on each account in the wallet file (core/Wallet.js: `missions.runfromverity`).
//
// A mission:
//   id, icon, name, text (what to do, in a line)
//   side   'hider' | 'verity' | 'any': who can do it (what the draw mixes; the counting goes by what's counted)
//   tier   1 easy · 2 medium · 3 hard · 4 elite: its reward (TIERS) and how often it's drawn
//   count  what's counted (COUNTS: the round's real events, or how the round ended for you)
//   n      how many
//   over   'total' (adds up over every round: the default), 'round' (all in one round), 'floor' (all on one floor),
//          'streak' (rounds in a row: a round that counts, played on that side, where it happened at least once; one
//          where it didn't starts it again)
//   if     only counts when: { level, event, floor (the floor's id: 'lift' 1, 'parts' 2 the warehouse, 'vault' 3,
//          'exit' a one-floor round), gun (yours, as it happens), gear (your ability), type (which of him you are),
//          was: true (you're one of him because he ate you before the elevator left) }
//   needs  only drawn for someone who owns this node of the upgrade tree ('ability': any of USES), so nobody's given
//          one they can't do
//
// How rounds count (anti-farming; the server's rules): a round with at least one other person in it counts in full; on
// your own with only bots, everything counts half (½ a step: a mission finished there still pays in full); while staff
// have 🚫 No rewards on for the round (BaseGame setNoRewards: by hand only, never automatic, and nobody's told) nothing
// counts (what came before stays; it neither adds to a streak nor breaks one), and a practice round doesn't count.
// A staff-picked Verity counts. Bots have no missions. Nothing the browser says counts.

/**
 * The reward table: what a mission pays, by its tier (a round pays about $15–$150; the tree's first nodes are $250).
 * share: about how many of the missions drawn are of that tier (drawMission).
 */
export const TIERS = {
  1: { id: 1, name: 'Easy', reward: 300, color: '#7fd17f', share: 0.38 },
  2: { id: 2, name: 'Medium', reward: 650, color: '#e3c55a', share: 0.36 },
  3: { id: 3, name: 'Hard', reward: 1300, color: '#ff9b4a', share: 0.19 },
  4: { id: 4, name: 'Elite', reward: 2500, color: '#ff5d8a', share: 0.07 },
};

export const ACTIVE = 3; // missions at a time
export const RECENT = 24; // ids drawn lately: none of these comes back till they've dropped off the list
export const SWAP = { free: 1, per: 'day' }; // free swaps a day (the server's day: reset at midnight)
export const SOLO = 0.5; // what a round on your own with only bots counts for
/**
 * The abilities whose use counts ("Use your ability"): the ones that cost something each time (a charge, a cooldown,
 * once a floor). Not the ones you can switch on and off as often as you like (night vision, the shield, the tracker),
 * or the ones that work by themselves. A parcel (Verity 2) counts once for each parcel you hide in.
 */
export const USES = ['reload', 'flashbang', 'decoy', 'stim', 'invis', 'hacker', 'medkit', 'parcels'];
export const GID = 'runfromverity';

/**
 * What's counted. hider: from your own play (the server's stats for you: hits, headshots, breakers…); verity: from
 * playing him (only while you're playing him: not while a bot drives him for you); end: how the round ended for you
 * (counted once, as it ends). label: for "Headshots: 2/3".
 */
export const COUNTS = {
  // hiding
  hits: { side: 'hider', label: 'Hits' },
  heads: { side: 'hider', label: 'Headshots' },
  knockdowns: { side: 'hider', label: 'Taken down' },
  limbs: { side: 'hider', label: 'Limbs shot out' },
  saves: { side: 'hider', label: 'Friends saved' },
  revives: { side: 'hider', label: 'Brought back' },
  breakers: { side: 'hider', label: 'Breakers on' },
  fixes: { side: 'hider', label: 'Breakers fixed' },
  walled: { side: 'hider', label: 'Blocks he tore through' }, // (not blocks put down: you can pick yours up and put it down again)
  items: { side: 'hider', label: 'Picked up' },
  ghosts: { side: 'hider', label: 'Ghosts popped' },
  parcels: { side: 'hider', label: 'Parcels opened' },
  pried: { side: 'hider', label: 'Doors pried' },
  found: { side: 'hider', label: 'Parts found' }, // (each part once a round: not put down and picked up again)
  parts: { side: 'hider', label: 'Parts fitted' },
  vault: { side: 'hider', label: 'Switches' },
  doors: { side: 'hider', label: 'Vault opened' },
  nukes: { side: 'hider', label: 'On the button' },
  rode: { side: 'hider', label: 'Rides' },
  flashed: { side: 'hider', label: 'Blinded him' },
  hacks: { side: 'hider', label: 'Hacks' },
  medkits: { side: 'hider', label: 'Med Kit get-ups' },
  shields: { side: 'hider', label: 'Grabs blocked' },
  boxed: { side: 'hider', label: 'Hid in a parcel' },
  gear: { side: 'hider', label: 'Ability used' },
  cash: { side: 'hider', label: 'Cash', money: true },
  objBroke: { side: 'hider', label: 'Objects broken' }, // (shot to bits, or thrown a second time; not blasts: each object once, they don't come back)
  objHits: { side: 'hider', label: 'Hit him with objects' },
  barricade: { side: 'hider', label: 'Barricades he smashed' }, // (an object of a barricade you last put down or threw, broken by him while it sealed a passage)
  // playing him
  brains: { side: 'verity', label: 'Brains' },
  grabs: { side: 'verity', label: 'Pinned' },
  lunges: { side: 'verity', label: 'Lunge catches' },
  swats: { side: 'verity', label: 'Swatted' },
  smashes: { side: 'verity', label: 'Smashed' },
  ambush: { side: 'verity', label: 'Ambushes' },
  torn: { side: 'verity', label: 'Found' },
  retook: { side: 'verity', label: 'Brains taken back' },
  disguised: { side: 'verity', label: 'Disguised grabs' },
  tricks: { side: 'verity', label: 'Abilities used' },
  objs: { side: 'verity', label: 'Objects smashed' },
  // how the round ended for you
  safe: { side: 'hider', end: true, label: 'Made it' },
  escaped: { side: 'hider', end: true, label: 'Got out' },
  quiet: { side: 'hider', end: true, label: 'Made it, no shots' },
  untouched: { side: 'hider', end: true, label: 'Made it, untouched' },
  teamSafe: { side: 'hider', end: true, label: 'Everyone made it' },
  nukeWin: { side: 'hider', end: true, label: 'Nuked him' },
  floor3: { side: 'hider', end: true, label: 'Reached floor 3' },
  vWin: { side: 'verity', end: true, label: 'Won' },
  vAteAll: { side: 'verity', end: true, label: 'Ate everyone' },
  vClean: { side: 'verity', end: true, label: 'Won, never down' },
  win: { side: 'any', end: true, label: 'Won' },
};

const m = (id, icon, name, text, side, tier, count, n, over = 'total', more = {}) => ({ id, icon, name, text, side, tier, count, n, over, ...more });

/** Every mission (104: the first 100, and four for the objects). */
export const MISSIONS = [
  // ---- hiding: shooting him
  m('h-heads3r', '🎯', 'Headhunter', 'Land 3 headshots in one round', 'hider', 1, 'heads', 3, 'round'),
  m('h-heads25', '🎯', 'Between the Eyes', 'Land 25 headshots', 'hider', 2, 'heads', 25),
  m('h-heads80', '🎯', 'Head Collector', 'Land 80 headshots', 'hider', 3, 'heads', 80),
  m('h-headstreak', '🎯', 'Steady Hand', 'Land a headshot in 3 rounds in a row', 'hider', 2, 'heads', 3, 'streak'),
  m('h-down1', '💥', 'Down He Goes', 'Take Verity down', 'hider', 1, 'knockdowns', 1),
  m('h-down3', '💥', 'Take Him Down', 'Take Verity down 3 times', 'hider', 2, 'knockdowns', 3),
  m('h-down12', '💥', "Verity's Nightmare", 'Take Verity down 12 times', 'hider', 3, 'knockdowns', 12),
  m('h-down2r', '💥', 'Double Tap', 'Take him down twice in one round', 'hider', 3, 'knockdowns', 2, 'round'),
  m('h-down3r', '💥', 'Triple Threat', 'Take him down 3 times in one round', 'hider', 4, 'knockdowns', 3, 'round'),
  m('h-limbs8', '🦴', 'Limb by Limb', 'Shoot out 8 of his arms and legs', 'hider', 1, 'limbs', 8),
  m('h-limbs4r', '🦴', 'Hobbled', 'Shoot out 4 of his limbs in one round', 'hider', 2, 'limbs', 4, 'round'),
  m('h-hits40', '🔫', 'Lead Rain', 'Hit him 40 times', 'hider', 1, 'hits', 40),
  m('h-hits150', '🔫', 'Bullet Sponge', 'Hit him 150 times', 'hider', 2, 'hits', 150),
  m('h-hits15r', '🔫', 'Unload', 'Hit him 15 times in one round', 'hider', 2, 'hits', 15, 'round'),
  m('h-save1', '🛟', 'Not Today', 'Shoot him off a friend he has pinned', 'hider', 2, 'saves', 1),
  m('h-save4', '🛟', 'Guardian Angel', 'Shoot him off a friend 4 times', 'hider', 3, 'saves', 4),
  m('h-ghosts4', '👻', 'Ghostbuster', 'Pop 4 of his ghosts', 'hider', 1, 'ghosts', 4),
  m('h-carbine', '🔫', 'Old Faithful', 'Take him down 3 times with the Laser Carbine', 'hider', 2, 'knockdowns', 3, 'total', { if: { gun: 'carbine' } }),
  m('h-pistol', '🤫', 'Quiet Professional', 'Land 10 headshots with the Suppressed Pistol', 'hider', 2, 'heads', 10, 'total', { if: { gun: 'pistol' }, needs: 'pistol' }),
  m('h-magnum', '🤠', 'Six Shooter', 'Take him down 3 times with the Magnum Revolver', 'hider', 2, 'knockdowns', 3, 'total', { if: { gun: 'revolver' }, needs: 'revolver' }),
  m('h-shotgun', '💥', 'Up Close', 'Take him down twice with the Pump Shotgun', 'hider', 2, 'knockdowns', 2, 'total', { if: { gun: 'shotgun' }, needs: 'shotgun' }),
  m('h-rifle', '🪖', 'Covering Fire', 'Shoot out 12 limbs with the Assault Rifle', 'hider', 2, 'limbs', 12, 'total', { if: { gun: 'rifle' }, needs: 'rifle' }),
  m('h-minigun', '🌀', 'Spin to Win', 'Hit him 120 times with the Minigun', 'hider', 2, 'hits', 120, 'total', { if: { gun: 'minigun' }, needs: 'minigun' }),
  m('h-flamer', '🔥', 'Hot Stuff', 'Keep the Flamethrower on him: 40 hits (a second of fire on him is one)', 'hider', 2, 'hits', 40, 'total', { if: { gun: 'flamer' }, needs: 'flamer' }),
  m('h-flamerdown', '🧯', 'Crispy', 'Burn him down with the Flamethrower twice', 'hider', 3, 'knockdowns', 2, 'total', { if: { gun: 'flamer' }, needs: 'flamer' }),
  m('h-sniper', '🎯', 'One Shot', 'Land 6 headshots with the Sniper Rifle', 'hider', 2, 'heads', 6, 'total', { if: { gun: 'sniper' }, needs: 'sniper' }),
  // ---- hiding: the team
  m('h-revive1', '🧠', 'Brain Surgeon', 'Bring a teammate back (carry their brain to them)', 'hider', 2, 'revives', 1),
  m('h-revive5', '🧠', 'Bring Them Home', 'Bring back 5 teammates', 'hider', 3, 'revives', 5),
  m('h-revive2r', '🧠', 'Medic!', 'Bring back 2 teammates in one round', 'hider', 3, 'revives', 2, 'round'),
  m('h-walled3', '📦', 'Fort Builder', 'Make him tear through 3 of your blocks', 'hider', 1, 'walled', 3),
  // ---- objects (the boxes, chairs and crates lying about)
  m('h-objs25', '💥', 'Clutter Clearer', 'Break 25 objects (shoot them, or throw one twice)', 'hider', 1, 'objBroke', 25),
  m('h-objhit5', '🎳', 'Bowled Over', 'Hit him with 5 thrown objects', 'hider', 2, 'objHits', 5),
  m('h-barr3', '🚧', 'Barricade', 'Make him smash through 3 objects of a barricade you built', 'hider', 2, 'barricade', 3),
  m('h-items12', '🔋', 'Scavenger', 'Pick up 12 things (ammo, almond water, batteries, blocks…)', 'hider', 1, 'items', 12),
  m('h-team', '🤝', 'Nobody Left Behind', 'Every hider makes it through a round (you too)', 'hider', 3, 'teamSafe', 1),
  // ---- hiding: the breakers, the elevator, the parts, the vault
  m('h-breakers5', '⚡', 'Electrician', 'Switch on 5 breakers', 'hider', 1, 'breakers', 5),
  m('h-breakers20', '⚡', 'Power Grid', 'Switch on 20 breakers', 'hider', 2, 'breakers', 20),
  m('h-breakers3f', '⚡', 'One-Person Grid', 'Switch on 3 breakers on one floor', 'hider', 2, 'breakers', 3, 'floor'),
  m('h-fixes3', '🔧', 'Repair Crew', 'Fix 3 breakers he smashed', 'hider', 2, 'fixes', 3),
  m('h-ride1', '🛗', 'Going Up', 'Ride the elevator up a floor', 'hider', 1, 'rode', 1),
  m('h-ride8', '🛗', 'Frequent Rider', 'Ride the elevator up 8 times', 'hider', 2, 'rode', 8),
  m('h-floor3', '🏢', 'Top Floor', 'Reach floor 3', 'hider', 2, 'floor3', 1),
  m('h-floor3x3', '🏢', 'Penthouse Regular', 'Reach floor 3 in 3 runs', 'hider', 3, 'floor3', 3),
  m('h-pry2', '🚪', 'Crowbar', 'Be on the jammed elevator doors when they give, twice', 'hider', 1, 'pried', 2),
  m('h-carry4', '📦', 'Delivery Run', 'Find 4 of the elevator\'s parts in the warehouse (each one counts once)', 'hider', 1, 'found', 4),
  m('h-parts3', '🔩', 'Spare Parts', 'Fit 3 parts into the elevator', 'hider', 1, 'parts', 3),
  m('h-parts10', '🔩', 'Mechanic', 'Fit 10 parts into the elevator', 'hider', 2, 'parts', 10),
  m('h-parts2f', '🔩', 'Pit Crew', 'Fit 2 parts on one floor', 'hider', 2, 'parts', 2, 'floor'),
  m('h-vault4', '☢️', 'Switch Hunter', 'Flip 4 of the nuke vault\'s switches', 'hider', 2, 'vault', 4),
  m('h-door', '🔓', 'Safecracker', 'Open the nuke vault\'s door', 'hider', 2, 'doors', 1),
  m('h-button', '☢️', 'Press the Button', 'Be on the button when the nuke launches', 'hider', 3, 'nukes', 1),
  m('h-nukewin', '☢️', 'Nuclear Option', 'Make it through a round the nuke ends', 'hider', 3, 'nukeWin', 1),
  m('h-nukewin3', '☢️', 'Mutually Assured', 'Make it through 3 rounds the nuke ends', 'hider', 4, 'nukeWin', 3),
  // ---- hiding: making it
  m('h-safe1', '🫣', 'Made It', 'Make it through a round (get out, or be alive at the end)', 'hider', 1, 'safe', 1),
  m('h-safe5', '🫣', 'Survivor', 'Make it through 5 rounds', 'hider', 2, 'safe', 5),
  m('h-safe15', '🫣', 'Unkillable', 'Make it through 15 rounds', 'hider', 4, 'safe', 15),
  m('h-streak3', '🔥', 'Hot Streak', 'Make it through 3 rounds in a row', 'hider', 3, 'safe', 3, 'streak'),
  m('h-streak5', '🔥', 'Untouchable', 'Make it through 5 rounds in a row', 'hider', 4, 'safe', 5, 'streak'),
  m('h-quiet', '🤐', 'Pacifist', 'Make it through a round without firing a shot', 'hider', 2, 'quiet', 1),
  m('h-untouched', '🪶', 'Not a Scratch', 'Make it through a round without being pinned or swatted', 'hider', 2, 'untouched', 1),
  m('h-escape', '🚪', 'Exit Stage Left', 'Get out through the exit (a one-floor round)', 'hider', 2, 'escaped', 1),
  m('h-born', '🫥', 'Born Again', 'Get eaten before the elevator leaves, then eat someone as one of him upstairs', 'hider', 2, 'brains', 1, 'total', { if: { was: true } }),
  // ---- hiding: abilities
  m('h-gear8', '✨', 'Gadgeteer', 'Use your ability 8 times (one you set off: Quick Reload, a flashbang, a noisemaker, the Adrenaline Shot, invisibility, the laptop, the Med Kit, or hiding in a parcel)', 'hider', 1, 'gear', 8, 'total', { needs: 'ability' }),
  m('h-parcels4', '📦', 'Special Delivery', 'Open 4 of his parcels', 'hider', 1, 'parcels', 4),
  m('h-flash3', '🌟', 'Flash Bang', 'Blind him with a flashbang 3 times', 'hider', 2, 'flashed', 3, 'total', { needs: 'flashbang' }),
  m('h-hack2', '💻', 'Hacker', 'Finish 2 hacks with the Hacker Laptop', 'hider', 2, 'hacks', 2, 'total', { needs: 'hacker' }),
  m('h-shield1', '🛡️', 'Shield Wall', 'Stop his grab with the Riot Shield', 'hider', 2, 'shields', 1, 'total', { needs: 'shield' }),
  m('h-medkit2', '🩹', 'Back on My Feet', 'Get straight up from his swat with the Med Kit twice', 'hider', 1, 'medkits', 2, 'total', { needs: 'medkit' }),
  m('h-boxed4', '📫', 'Box Ninja', 'Hide in his parcels 4 times (Verity 2)', 'hider', 1, 'boxed', 4, 'total', { needs: 'parcels' }),
  m('h-invis5', '🫧', 'Now You See Me', 'Go invisible 5 times', 'hider', 1, 'gear', 5, 'total', { if: { gear: 'invis' }, needs: 'invis' }),
  m('h-stim4', '💉', 'Second Wind', 'Use the Adrenaline Shot 4 times', 'hider', 1, 'gear', 4, 'total', { if: { gear: 'stim' }, needs: 'stim' }),
  // ---- hiding: Events and levels
  m('h-payday', '💵', 'Payday', 'Pick up $100 of cash (the Payday Event)', 'hider', 2, 'cash', 100, 'total', { if: { event: 'payday' } }),
  m('h-bloodmoon', '🌕', 'Once in a Blood Moon', 'Make it through a round of the Blood Moon', 'hider', 2, 'safe', 1, 'total', { if: { event: 'bloodmoon' } }),
  m('h-dark', '🌑', 'Afraid of the Dark', 'Make it through a round of Lights Out', 'hider', 2, 'safe', 1, 'total', { if: { event: 'dark' } }),
  m('h-haunted', '👻', 'Exorcist', 'Pop 3 ghosts in a Haunted round', 'hider', 2, 'ghosts', 3, 'total', { if: { event: 'haunted' } }),
  m('h-hotel', '🏨', 'Checked Out', 'Make it through a round on Level 5, the Terror Hotel', 'hider', 2, 'safe', 1, 'total', { if: { level: 'level5' } }),
  m('h-pipes', '🔥', 'Pipe Dreams', 'Take him down on Level 2', 'hider', 2, 'knockdowns', 1, 'total', { if: { level: 'level2' } }),
  m('h-station', '🔌', 'Live Wire', 'Switch on 4 breakers on Level 3, the Electrical Station', 'hider', 1, 'breakers', 4, 'total', { if: { level: 'level3' } }),
  m('h-warehouse', '🏭', 'Graveyard Shift', 'Take him down in the dark warehouse (floor 2)', 'hider', 3, 'knockdowns', 1, 'total', { if: { floor: 'parts' } }),
  // ---- playing him
  m('v-eat1', '🧠', 'First Bite', 'Eat a brain', 'verity', 1, 'brains', 1),
  m('v-eat10', '🧠', 'Brain Food', 'Eat 10 brains', 'verity', 2, 'brains', 10),
  m('v-eat30', '🧠', 'Brain Glutton', 'Eat 30 brains', 'verity', 3, 'brains', 30),
  m('v-eat3r', '🍽️', 'Feast', 'Eat 3 brains in one round', 'verity', 2, 'brains', 3, 'round'),
  m('v-ateall', '🍽️', 'Clean Plate', 'Eat everyone (a round where nobody makes it)', 'verity', 3, 'vAteAll', 1),
  m('v-win1', '🫥', 'Apex', 'Win a round as Verity', 'verity', 1, 'vWin', 1),
  m('v-win5', '🫥', 'Predator', 'Win 5 rounds as Verity', 'verity', 3, 'vWin', 5),
  m('v-winstreak', '🔥', 'Unstoppable', 'Win 3 rounds in a row as Verity', 'verity', 4, 'vWin', 3, 'streak'),
  m('v-clean', '😶', 'Not a Mark on Him', 'Win a round as Verity without being taken down', 'verity', 3, 'vClean', 1),
  m('v-grabs8', '🫳', 'Got You', 'Pin 8 hiders', 'verity', 1, 'grabs', 8),
  m('v-lunge4', '💨', 'Pounce', 'Catch 4 hiders with a lunge', 'verity', 2, 'lunges', 4),
  m('v-swats5', '👋', 'Swat Team', 'Swat 5 hiders out of your way', 'verity', 1, 'swats', 5),
  m('v-smash3', '🔨', 'Power Cut', 'Smash 3 breakers', 'verity', 1, 'smashes', 3),
  m('v-objs30', '🪑', 'Bull in a China Shop', 'Smash 30 objects lying about', 'verity', 1, 'objs', 30),
  m('v-smash2r', '🔨', 'Wrecking Ball', 'Smash 2 breakers in one round', 'verity', 2, 'smashes', 2, 'round'),
  m('v-ambush', '📦', 'Surprise!', 'Burst out of a parcel and take someone', 'verity', 2, 'ambush', 1),
  m('v-torn', '📫', 'Return to Sender', 'Tear open a parcel with a hider in it', 'verity', 3, 'torn', 1),
  m('v-retake', '🧠', 'Finders Keepers', 'Take back 2 brains they dropped', 'verity', 2, 'retook', 2),
  m('v-tricks20', '🌀', 'Bag of Tricks', 'Use your abilities 20 times (Sense, the blackout, a ghost, noclip…)', 'verity', 1, 'tricks', 20),
  m('v-lovity', '💗', 'Heartbreaker', 'Eat 3 brains as Lovity', 'verity', 2, 'brains', 3, 'total', { if: { type: 'lovity' }, needs: 'lovity' }),
  m('v-falsity', '🎭', 'Wolf in Sheep\'s Clothing', 'Grab someone while you\'re disguised as Falsity', 'verity', 2, 'disguised', 1, 'total', { needs: 'falsity' }),
  m('v-baby', '🍼', 'Little Terror', 'Pin 5 hiders as Baby Verity', 'verity', 2, 'grabs', 5, 'total', { if: { type: 'baby' }, needs: 'baby' }),
  m('v-cruelty', '😈', 'Cruel Victory', 'Win a run as Cruelty', 'verity', 2, 'vWin', 1, 'total', { if: { type: 'cruelty' }, needs: 'cruelty' }),
  m('v-warehouse', '🏭', 'Night Shift', 'Eat a brain in the dark warehouse (floor 2)', 'verity', 2, 'brains', 1, 'total', { if: { floor: 'parts' } }),
  m('v-floor3', '🏢', 'Top Floor Service', 'Eat a brain on floor 3', 'verity', 2, 'brains', 1, 'total', { if: { floor: 'vault' } }),
  m('v-hotel', '🏨', 'Room Service', 'Eat 3 brains on Level 5, the Terror Hotel', 'verity', 2, 'brains', 3, 'total', { if: { level: 'level5' } }),
  // ---- either side
  m('a-win5', '🏆', 'Winner', 'Win 5 rounds (hiding or as Verity)', 'any', 2, 'win', 5),
  m('a-winstreak', '🔥', 'On a Roll', 'Win 3 rounds in a row (hiding or as Verity)', 'any', 3, 'win', 3, 'streak'),
];

export const MISSION = Object.fromEntries(MISSIONS.map((x) => [x.id, x]));
const IN_TIER = MISSIONS.reduce((o, x) => { o[x.tier] = (o[x.tier] || 0) + 1; return o; }, {});
export const rewardOf = (mi) => (mi && (mi.reward || (TIERS[mi.tier] || TIERS[1]).reward)) || 0;
export const tierOf = (mi) => TIERS[(mi && mi.tier) || 1] || TIERS[1];

/** Does what's going on match a mission's `if`? ctx: { level, event, floor, gun, gear, type, was } */
export function matches(mi, ctx = {}) {
  const c = mi.if;
  if (!c) return true;
  for (const k of Object.keys(c)) {
    if (k === 'was') { if (Boolean(ctx.was) !== Boolean(c.was)) return false; } else if (ctx[k] !== c[k]) return false;
  }
  return true;
}

/** "1½" (halves from rounds on your own) or "12". */
export function amount(p) {
  const w = Math.floor(p + 1e-9); const half = p - w > 0.25;
  return half ? (w ? `${w}½` : '½') : `${w}`;
}

/** "Headshots: 2/3", "$40/$100", "In a row: 1/3". p: progress (the round's, for one-round goals). */
export function progressText(mi, p) {
  const n = mi.n;
  if (COUNTS[mi.count] && COUNTS[mi.count].money) return `$${amount(p)}/$${n}`;
  return `${amount(Math.min(p, n))}/${n}`;
}

/** What the "over" means, for the card: "in one round", "on one floor", "in a row", "". */
export const overText = (mi) => (mi.over === 'round' ? 'in one round' : mi.over === 'floor' ? 'on one floor' : mi.over === 'streak' ? 'rounds in a row' : 'over any rounds');

/**
 * Draw a new mission: one that isn't active or recent, that they can do (needs), weighted toward a mix: at most one
 * for playing him (most rounds you hide), at most one elite, no two hard ones beside another hard one, and not the same
 * thing counted twice (two headshot missions at once). opts: { owns(node) → bool, rand }.
 */
export function drawMission(active = [], recent = [], opts = {}) {
  const rand = opts.rand || Math.random;
  const owns = opts.owns || (() => false);
  const have = active.map((a) => MISSION[a.id]).filter(Boolean);
  const taken = new Set(have.map((x) => x.id));
  const counts = new Set(have.map((x) => x.count));
  const vNow = have.filter((x) => x.side === 'verity').length;
  const hard = have.filter((x) => x.tier >= 3).length;
  const elite = have.some((x) => x.tier === 4);
  const tiersNow = new Set(have.map((x) => x.tier));
  const can = (x) => !x.needs || (x.needs === 'ability' ? owns('ability') : owns(x.needs));
  const weigh = (x) => {
    let w = (TIERS[x.tier] || TIERS[1]).share / (IN_TIER[x.tier] || 1);
    if (x.tier === 4 && elite) return 0;
    if (x.tier >= 3 && hard >= 2) return 0;
    if (x.side === 'verity') { if (vNow >= 1) return 0; w *= 0.45; }
    if (x.side === 'any') w *= 0.6;
    if (tiersNow.has(x.tier)) w *= 0.6;
    return w;
  };
  const pickFrom = (pool) => {
    const ws = pool.map(weigh);
    const sum = ws.reduce((a, b) => a + b, 0);
    if (!(sum > 0)) return null;
    let r = rand() * sum;
    for (let i = 0; i < pool.length; i++) { r -= ws[i]; if (r <= 0 && ws[i] > 0) return pool[i]; }
    return pool[pool.length - 1];
  };
  const fresh = MISSIONS.filter((x) => !taken.has(x.id) && can(x) && !counts.has(x.count));
  return pickFrom(fresh.filter((x) => !recent.includes(x.id))) || pickFrom(fresh) || pickFrom(MISSIONS.filter((x) => !taken.has(x.id) && can(x))) || null;
}

/** The server's day ('2026-11-15'): free swaps come back at midnight. */
export const dayOf = (t = Date.now()) => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
