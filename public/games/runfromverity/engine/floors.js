// Run from Verity — the floors of a run. A round is three floors with the elevator between them (unless the host
// picks the classic one-floor round). Shared by the server (which runs each floor: server/games/runfromverity/
// index.js) and the browsers (which show where you are and what the floor wants of you).
//
// What each floor is (its goal):
//   exit   the classic round: switch the breakers on and get out through the exit door (and the nuke vault, if the
//          room has it on)
//   lift   floor 1: the breakers power the elevator. Once every one of you still alive is inside, the doors close and
//          it takes you up. Anyone he's eaten by then is one of him from then on.
//   parts  floor 2: the elevator breaks down on the way up and sticks at a dark warehouse (its own level, whatever the
//          round's is: levels.js, maze.js). Pry its jammed doors open, find the parts it needs (engine/parts.js),
//          carry each one back and fit it, then press its button: it goes on up once every one of you still alive
//          is in.
//   vault  floor 3: you arrive in the elevator (it goes no further). The nuke vault is here, and only here: find its
//          switches, open its door, press the button together, and the blast wins it.
//
//   n      the number on the elevator's indicator; time: × the room's minutes, for this floor's clock
//   hide   the most seconds they get before he comes (or the room's setting, if that's less; null: the setting)
//   late   how much later (ms) the ones he ate on the floor below come for them (they take the stairs)
//   rules  for him on this floor (like a level's: levels.js, and on top of them): squeeze, × his crawl and lunge.
//          A run is three hunts one after the other, so each is a little easier on them than a one-floor round
//   lift   'leave': the exit is the elevator; 'arrive': they start in it (and there's no exit); 'stuck': they start
//          in it, its doors jammed, and once it's fixed it's the way on (maze.js placeLift)
//   level  the floor's own level (its look, its layout and its rules), instead of the round's
//   button the elevator only goes once someone's pressed its button (as well as everyone being in)
//   over   when the clock runs out: 'always' the elevator comes for them anyway and waits a minute more (floor 1);
//          'fixed' only if it's working (floor 2); otherwise the run ends there
// (time, hide, late, squeeze and BALANCE were tuned with bot sims, 3 bot hiders vs a bot Verity, medium: a run's
// noneSafe about the one-floor round's, L0 ~70%, the deeper levels within 10 points. See RFV-HANDOFF.md, prompt 11.)

export const FLOORS = {
  exit: {
    id: 'exit', n: 1, time: 1, hide: null, lift: null, title: 'The way out',
    goal: 'Switch on the breakers and get out through the exit, or survive.',
    him: 'Eat their brains before they get out (or the time runs out).',
  },
  lift: {
    id: 'lift', n: 1, time: 0.45, hide: null, lift: 'leave', over: 'always', title: 'Floor 1', rules: { squeeze: 0.8 },
    goal: 'Switch on the breakers to power the elevator. When every one of you still alive is inside, it takes you up. It isn\'t safe in there: he can still get you.',
    him: 'Their way up is the elevator. Stop them getting in it: anyone you eat before it leaves is one of you on the floors above.',
  },
  parts: {
    id: 'parts', n: 2, time: 0.32, hide: 20, late: 90_000, lift: 'stuck', level: 'warehouse', button: true, over: 'fixed', title: 'Floor 2', rules: { squeeze: 0.8 },
    goal: 'The elevator broke down. Pry its doors open, then find the parts it needs out in the warehouse: carry each one back and fit it in the panel at the back of the car. Then everyone in, and press its button.',
    him: 'Their elevator broke down in your warehouse. They need parts for it from all over the dark: catch them carrying one, and watch the elevator.',
  },
  vault: {
    id: 'vault', n: 3, time: 0.3, hide: 20, late: 45_000, lift: 'arrive', title: 'Floor 3', rules: { squeeze: 0.8 },
    goal: 'The nuke vault is on this floor. Find its switches, open its door, and press the button together: set it off and you win.',
    him: 'The nuke is up here. If they set it off, you\'re all gone. Hunt them down first.',
  },

  // The Descent (Developer-only, room setting 'floors': 'descent'): the same three floor types as a normal
  // three-floor run (same id, so every id-keyed check elsewhere — breakers, nuke switches, botsNuke — treats them
  // the same), just dialled up: tighter squeeze each floor, and the last one is "Verity Prime" — the finale, with
  // extra HP on top of squeeze (hpMul, read only here, in index.js depart()) so he's a real boss fight, not just a
  // faster version of floor 3.
  dLift: {
    id: 'lift', n: 1, time: 0.32, hide: null, lift: 'leave', over: 'always', title: 'Floor 1', rules: { squeeze: 0.95 },
    goal: 'Switch on the breakers to power the elevator. When every one of you still alive is inside, it takes you up. It isn\'t safe in there: he can still get you.',
    him: 'Their way up is the elevator. Stop them getting in it: anyone you eat before it leaves is one of you on the floors above.',
  },
  dParts: {
    id: 'parts', n: 2, time: 0.24, hide: 16, late: 80_000, lift: 'stuck', level: 'warehouse', button: true, over: 'fixed', title: 'Floor 2', rules: { squeeze: 1.05 },
    goal: 'The elevator broke down. Pry its doors open, then find the parts it needs out in the warehouse: carry each one back and fit it in the panel at the back of the car. Then everyone in, and press its button.',
    him: 'Their elevator broke down in your warehouse. They need parts for it from all over the dark: catch them carrying one, and watch the elevator.',
  },
  dPrime: {
    id: 'vault', n: 3, time: 0.22, hide: 10, late: 30_000, lift: 'arrive', title: 'Verity Prime', rules: { squeeze: 1.3 }, hpMul: 1.5,
    goal: 'This is him at his worst. The nuke vault is here: find its switches, open its door, and press the button together before he finds you first.',
    him: 'This is your floor. Faster, tougher, and starving. Finish them before they finish you.',
  },
};

/** The floors of a three-floor run, in order. */
export const RUN = ['lift', 'parts', 'vault'];

/** The Descent: the same shape as RUN, escalated, ending in the Verity Prime finale (floors.js dPrime). */
export const DESCENT = ['dLift', 'dParts', 'dPrime'];

/** The run for the room's Floors setting: 'three' the three floors, 'descent' the Developer-only escalation, anything else (or none) the classic round. */
export function planFor(setting) {
  if (setting === 'descent') return DESCENT.slice();
  return setting === 'three' ? RUN.slice() : ['exit'];
}

/**
 * The elevator: how long its doors take to close (anyone stepping out stops them), the ride, the ride that breaks
 * down (floor 1 to floor 2: stuck), and arriving; and over: once a floor's clock runs out (floor 1; floor 2 once it's
 * fixed), it waits this long more before the run ends there (whoever's still alive survived).
 */
export const LIFT = { close: 2500, ride: 6000, stuck: 8500, open: 1400, over: 60_000 };

/**
 * Prying its jammed doors open (floor 2): ms, with one of them on it (more of them: ms / n^help); give: still shut this
 * long into the hunt and they give way by themselves.
 */
export const PRY = { ms: 9000, help: 0.75, give: 25_000 };

/**
 * Balance knobs for the floors after the first (the server's: index.js depart, floorHp). outnumbered: with more of him
 * than of them, each of him goes down sooner (in proportion). resupply: the ones who ride up arrive with their gun full.
 */
export const BALANCE = { outnumbered: true, resupply: true };

export const floorOf = (id) => FLOORS[id] || FLOORS.exit;

/** "Floor 1 of 3" (by the number on the doors), or '' for the classic round. */
export function floorLabel(id, plan) {
  if (!plan || plan.length < 2) return '';
  const last = floorOf(plan[plan.length - 1]).n;
  return `Floor ${floorOf(id).n} of ${last}`;
}

/** How fast n of them pry the doors (× one of them on their own). */
export const pryRate = (n) => (n > 0 ? n ** PRY.help : 0);
