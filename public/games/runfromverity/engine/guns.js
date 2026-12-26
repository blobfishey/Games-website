// Run from Verity — the guns. Shared by the server (which runs every shot) and the browsers (which draw them, play
// them and aim them), like maze.js.
//
// He has HP health: five "wounds" of WOUND each, and every part of him takes it off him, by where the bullet lands
// (HIT): his head the whole of a hit (the laser carbine you start with takes a wound a headshot, so five put him
// down), his torso half, an arm or a leg a little. His arms and legs also take LIMB.hp each (one carbine hit) before
// they go limp, which slows him right down until they grow back. The other guns trade that off different ways (and
// cost money: bought in Upgrade Development, engine/tree.js). Ammo is worked out from the round's carbine ammo (the
// difficulty and the ammo setting), so every gun starts with about the same amount of damage in it, and an ammo box is
// worth about a wound whatever you carry.

export const HP = 500; // (300 till 2026-11-17, when only headshots counted: his torso and limbs taking it too, the bot sims needed more)
export const WOUND = 100;
/**
 * How much of a hit comes off his health, by where it lands: his head all of it, his torso half, an arm or a leg a
 * little (a limb mostly slows him: LIMB). disguise: × all of it while Falsity looks like one of them (shooting
 * "one of them" is a risk for him to take, not a free pass), where it lands on the shape he's in.
 */
export const HIT = { head: 1, body: 0.5, limb: 0.15, disguise: 1.25 };
/** What a hit's location is called on the screen (the hit marker): his body is his torso. */
export const partName = (k, li = null) => (k === 'limb' ? LIMB.names[li] || 'limb' : k === 'body' ? 'torso' : k);
/**
 * Below a third of his health he's too hurt for most of his abilities: only his ball (form) and his kill (the lunge;
 * a grab and the meal aren't abilities) still work, until he heals back over it.
 */
export const WEAK = { below: 1 / 3, ok: ['form', 'lunge'] };
export const weak = (hp, max) => hp > 0 && hp < max * WEAK.below;
/**
 * His limbs, in the order his body keeps them (monster.js): left arm, right arm, left leg, right leg. Each takes hp
 * before it goes limp; it grows back regrow ms later. With limbs down he's slower: speed[how many are down].
 */
export const LIMB = { hp: 100, regrow: 15_000, speed: [1, 0.5, 0.3, 0.18, 0.1], names: ['left arm', 'right arm', 'left leg', 'right leg'] };
/**
 * A bullet goes through his arms, legs and body and on into whatever of him is behind them on the same line (a leg,
 * then his head); his head is where it stops. Each limb it goes through leaves it limb of its strength, his body
 * body of it (a gun with its own pierce keeps that much through anything: the sniper's round doesn't slow down).
 */
export const PIERCE = { limb: 0.7, body: 0.5 };
/** How much of a bullet from gun g is left after going through `part` ('limb' or 'body'). */
export const pierceKeep = (g, part) => (g.pierce != null ? g.pierce : PIERCE[part] ?? 1);
/** A leg down: he can't lunge (each: when it grows back, 0 if it's fine). */
export const legDown = (limbs, now) => Boolean(limbs && (limbs[2] > now || limbs[3] > now));
/** How fast he can go with these limbs (each one: when it grows back, 0 if it's fine) at time now. */
export const limbSpeed = (limbs, now) => LIMB.speed[(limbs || []).filter((u) => u > now).length];

/**
 * His shape for bullets, pose by pose, measured off his rig (public/games/verity/engine/monster.js) so a bullet finds
 * him where everyone sees him: [forward, up, out to the side] from his hips, metres. body/head: [from, to, radius];
 * arm/leg: shoulder or hip, elbow or knee, hand or foot (the left one: the right's the mirror). Crawling (and anything
 * else he's up and about doing), and eating (down over them, his face in theirs).
 */
const SHAPE = {
  crawl: {
    body: [[-1.05, 1.85], [0.85, 2.0], 0.42], head: [[1.74, 1.62], [1.78, 2.1], 0.3],
    arm: [[0.65, 2.03, -0.48], [1.51, 1.21, -1.26], [2.05, 0.05, -0.95]], leg: [[-0.97, 1.8, -0.21], [-1.9, 1.54, -1.64], [-1.95, 0.1, -0.8]],
  },
  eat: {
    body: [[-1.0, 1.45], [0.85, 1.12], 0.4], head: [[1.1, 0.3], [1.5, 0.42], 0.32],
    arm: [[0.68, 1.12, -0.48], [1.28, 0.66, -1.68], [1.33, 0.05, -0.52]], leg: [[-0.92, 1.51, -0.21], [-1.84, 1.53, -1.66], [-1.93, 0.1, -0.82]],
  },
};
/** Where his neck leaves his shoulders (crawling), and how far it stretches down to someone he's pinned. */
const NECK = { at: [0.8, 2.08], reach: 1.86 };
/** Falsity looking like one of them: a person's shape (engine/figures.js makeHider), facing the same way he is. */
const PERSON = {
  body: [[0, 0.95], [0, 1.36], 0.19], head: [[0, 1.62], [0, 1.72], 0.13], // (apart: a bullet at the face is a headshot)
  arm: [[0, 1.43, -0.2], [0.1, 1.18, -0.24], [0.22, 1.32, -0.06]], leg: [[0, 0.86, -0.09], [0.01, 0.46, -0.1], [0, 0.06, -0.09]],
};
const LIMB_R = 0.17; // (a little more than his arms and legs are thick: they're thin)
/** His ball (forms.js): its middle, and how close a bullet has to come to it. */
export const BALL_HIT = { y: 0.25, r: 0.3 };

/**
 * The bits of him a bullet can hit: [a, b, radius, 'head'|'body'|'limb', li] (li: which limb, LIMB's order; each limb
 * two pieces, bent at the elbow or knee), a and b points in the world. Shared by the server (which decides) and the
 * browsers (where a shot's streak stops), so they agree. o: { x, z, yaw, st: his state, form ('ball': just the ball,
 * a head of sorts: his old face), dead: [4] true for a limb that's down (it hangs limp somewhere else: nothing of it to
 * hit where it stood), bulk: × his body's width (Obesity), pin: how far in front of his hips the one he's pinned is
 * (m: his neck stretches down to them, his arms come round either side of them), dis: Falsity looking like one of
 * them (a person's shape) }.
 */
export function bodyParts(o) {
  // (scale: a smaller one of him, Infection's: the same shape, shrunk toward his feet)
  // (ys: his height, if it's scaled differently: Colossus stoops under the ceiling; the shapes as thick as the two between)
  if ((o.scale && o.scale !== 1) || (o.ys && o.ys !== 1)) {
    const k = o.scale || 1; const ky = o.ys || k; const sp = (p) => [o.x + (p[0] - o.x) * k, p[1] * ky, o.z + (p[2] - o.z) * k];
    return bodyParts({ ...o, scale: 1, ys: 1 }).map((q) => [sp(q[0]), sp(q[1]), q[2] * Math.sqrt(k * ky), ...q.slice(3)]);
  }
  const { x, z, yaw = 0, st = 'hunt', form = 'big', dead = null, bulk = 1, pin = null, dis = false } = o;
  if (form === 'ball' && !dis) return [[[x, BALL_HIT.y, z], [x, BALL_HIT.y + 0.001, z], BALL_HIT.r, 'head']];
  const f = [-Math.sin(yaw), -Math.cos(yaw)]; const s = [-f[1], f[0]]; // (forward, and his right)
  const at = (p, flip = 1) => [x + f[0] * p[0] + s[0] * (p[2] || 0) * flip, p[1], z + f[1] * p[0] + s[1] * (p[2] || 0) * flip];
  const out = [];
  const limbs = (sh) => {
    for (let li = 0; li < 4; li++) {
      if (dead && dead[li]) continue;
      const [j0, j1, j2] = li < 2 ? sh.arm : sh.leg; const flip = li % 2 ? -1 : 1; // (0, 2: left; 1, 3: the right, mirrored)
      out.push([at(j0, flip), at(j1, flip), LIMB_R * (dis ? 0.5 : 1), 'limb', li], [at(j1, flip), at(j2, flip), LIMB_R * (dis ? 0.5 : 1), 'limb', li]);
    }
  };
  if (dis) {
    out.push([at(PERSON.body[0]), at(PERSON.body[1]), PERSON.body[2], 'body'], [at(PERSON.head[0]), at(PERSON.head[1]), PERSON.head[2], 'head']);
    limbs(PERSON);
    return out;
  }
  if (st === 'down') {
    // flat on his front: hips behind, chest and head in front, chin on the floor (he can't be hurt down there)
    return [
      [at([-1.0, 0.6]), at([0.9, 0.5]), 0.36 * bulk, 'body'], [at([1.85, 0.32]), at([2.0, 0.3]), 0.3, 'head'],
      [at([0.8, 0.5, -0.5]), at([1.4, 0.05, -1.5]), 0.13, 'limb', 0], [at([0.8, 0.5, 0.5]), at([1.8, 0.05, 1.45]), 0.13, 'limb', 1],
    ].filter((p) => !(p[3] === 'limb' && dead && dead[p[4]]));
  }
  const sh = st === 'eat' ? SHAPE.eat : SHAPE.crawl;
  out.push([at(sh.body[0]), at(sh.body[1]), sh.body[2] * bulk, 'body']);
  if (st === 'grab' && pin != null) {
    // pinning someone: his neck stretched down to them, his face at theirs, his arms either side of them
    const b = Math.max(1.2, Math.min(2.6, pin));
    const dx = b - NECK.at[0]; const dy = 0.5 - NECK.at[1]; const d = Math.hypot(dx, dy); const k = Math.min(1, NECK.reach / d);
    const P = [NECK.at[0] + dx * k, NECK.at[1] + dy * k];
    out.push([at([P[0], P[1] - 0.2]), at([P[0] + 0.25, P[1] + 0.3]), 0.3, 'head']);
    limbs({ arm: [[0.65, 2.04, -0.48], [1.0 + 0.36 * b, 1.62, -(1.95 - 0.31 * b)], [b, 0.75, -0.4]], leg: SHAPE.crawl.leg });
    return out;
  }
  out.push([at(sh.head[0]), at(sh.head[1]), sh.head[2], 'head']);
  limbs(sh);
  return out;
}

export const GUNS = {
  carbine: {
    id: 'carbine', name: 'Laser Carbine', short: 'CARBINE', icon: '🔫', price: 0,
    blurb: 'The one you came in with. Semi-automatic with a scope: {shots}.',
    mode: 'semi', dmg: 120, perRound: 100, fireMs: 150, mag: 8, reloadMs: 1900, // (dmg ×1.2 at the owner's ask, 2026-12-03; perRound keeps the ammo as it was)
    spread: [0.032, 0.018, 0.004], bloom: [0.016, 0.005, 0.07, 0.11], climb: [0.026, 0.016],
    zoom: 0.6, sight: 'scope', adsSpeed: 5.5, loud: 48, ammo: 1, speed: 1,
  },
  pistol: {
    id: 'pistol', name: 'Suppressed Pistol', short: 'PISTOL', icon: '🤫', price: 400,
    blurb: 'Quiet: he only hears it from close by. Light and quick to aim, with plenty of rounds. {Shots}.',
    mode: 'semi', dmg: 60, perRound: 50, fireMs: 120, mag: 12, reloadMs: 1300, // (dmg ×1.2 at the owner's ask, 2026-12-03; perRound keeps the ammo as it was)
    spread: [0.026, 0.016, 0.007], bloom: [0.012, 0.006, 0.05, 0.16], climb: [0.018, 0.012],
    zoom: 0.25, sight: 'irons', adsSpeed: 9, loud: 14, ammo: 1.25, speed: 1.06,
  },
  revolver: {
    id: 'revolver', name: 'Magnum Revolver', short: 'MAGNUM', icon: '🤠', price: 900,
    blurb: 'Six heavy rounds: {shots}. It kicks like a mule and it\'s slow to reload.',
    mode: 'semi', dmg: 180, perRound: 150, fireMs: 420, mag: 6, reloadMs: 2700, // (dmg ×1.2 at the owner's ask, 2026-12-03; perRound keeps the ammo as it was)
    spread: [0.03, 0.02, 0.006], bloom: [0.03, 0.012, 0.08, 0.12], climb: [0.085, 0.06],
    zoom: 0.3, sight: 'irons', adsSpeed: 6.5, loud: 58, ammo: 1.1, speed: 1.03,
  },
  shotgun: {
    id: 'shotgun', name: 'Pump Shotgun', short: 'SHOTGUN', icon: '💥', price: 750,
    blurb: 'Eight pellets a shell: brutal up close, harmless far away. {Shots}. A close blast stops him in his tracks.',
    mode: 'pump', dmg: 24, pellets: 8, near: 7, far: 24, fireMs: 780, mag: 5, reloadMs: 520, shells: true,
    spread: [0.085, 0.075, 0.06], bloom: [0, 0, 0, 1], climb: [0.075, 0.055],
    zoom: 0.15, sight: 'irons', adsSpeed: 6, loud: 50, ammo: 1.3, perRound: 150, speed: 1, stagger: 900, // (dmg ×1.2: 20 → 24 a pellet, 2026-12-03)
  },
  rifle: {
    id: 'rifle', name: 'Assault Rifle', short: 'RIFLE', icon: '🪖', price: 1000,
    blurb: 'Fully automatic: hold the trigger down. Each hit only stings: {shots}.',
    mode: 'auto', dmg: 24, perRound: 20, fireMs: 95, mag: 30, reloadMs: 2200, // (dmg ×1.2 at the owner's ask, 2026-12-03; perRound keeps the ammo as it was)
    spread: [0.03, 0.016, 0.006], bloom: [0.007, 0.0028, 0.055, 0.14], climb: [0.011, 0.007],
    zoom: 0.45, sight: 'holo', adsSpeed: 6, loud: 52, ammo: 1.5, speed: 0.98,
  },
  minigun: {
    id: 'minigun', name: 'Minigun', short: 'MINIGUN', icon: '🌀', price: 3000,
    blurb: 'Hold to spin it up, then a wall of lead: {shots}. Heavy: you walk slowly, and you can\'t run or aim while it spins.',
    mode: 'spin', dmg: 12, perRound: 10, fireMs: 45, spinMs: 650, mag: 150, reloadMs: 4800, // (dmg ×1.2 at the owner's ask, 2026-12-03; perRound keeps the ammo as it was)
    spread: [0.05, 0.045, 0.05], bloom: [0.002, 0.002, 0.03, 0.2], climb: [0.004, 0.004],
    zoom: 0, sight: 'none', adsSpeed: 0, loud: 65, ammo: 2.2, speed: 0.72,
  },
  flamer: {
    id: 'flamer', name: 'Flamethrower', short: 'FLAMER', icon: '🔥', price: 3200,
    blurb: 'It sprays, it doesn\'t shoot: hold the trigger for a stream of fire {fire}. Walls, blocks, doors and anything on the floor stop it. Heavy (no running while it\'s going, no aiming), and loud: nothing quiets that roar.',
    mode: 'flame', dmg: 23.8, perRound: 14, ammo: 2.25, mag: 98, fullStart: true, reloadMs: 3400, fireMs: 100, // (nerfed at the owner's ask, 2026-12-07: dmg 28 → 23.8, ×0.85; ammo 3 → 2.25 and the tank 130 → 98, ×0.75 of the fuel)
    reach: 7.5, cone: [0.12, 0.11], steer: 9, shake: 1, blue: 0, // (blue: the ★ blue flame's extra heat, engine/tree.js)
    flame: { tickMs: 100, near: 2, end: 0.35, limb: 0.6, burn: 0.43, burnMs: 3000, burnEvery: 500, ignite: 200, tail: 300, alert: 1500, hitEvery: 1000 },
    spread: [0, 0, 0], bloom: [0, 0, 0, 1], climb: [0.002, 0.002],
    zoom: 0, sight: 'none', adsSpeed: 0, loud: 46, speed: 0.92, beam: 'none',
  },
  sniper: {
    id: 'sniper', name: 'Sniper Rifle', short: 'SNIPER', icon: '🎯', price: 2200, // (off: true made it unavailable 2026-12-02 to 12-03, while it was reworked)
    blurb: '{Shots}. Its round goes through an arm or a leg without slowing down. It holds one round at a time, and an ammo box only gives you one.',
    mode: 'bolt', dmg: 240, perRound: 300, headFrac: 0.8, fireMs: 1200, mag: 1, reloadMs: 1500, box: 1, pierce: 1, // (×0.8, 2026-12-03: 300 → 240, and a headshot 80% of his health, not all of it. headFrac: of his health, a headshot)
    spread: [0.1, 0.08, 0], bloom: [0, 0, 0, 1], climb: [0.11, 0.08],
    zoom: 0.86, sight: 'sniper', adsSpeed: 3.6, loud: 75, ammo: 1, speed: 0.95,
  },
  rpg: {
    id: 'rpg', name: 'Rocket Launcher', short: 'RPG', icon: '🚀', price: 3600,
    blurb: 'One rocket at a time, and hardly any of them: a rocket in his head takes 80% of his health, and one in his body, or anywhere near him, blows him apart, tearing his arms and legs out so he crawls. The blast hurts him through anything close, and knocks a hole in the walls right next to it. It takes a second to fire (it goes off halfway), and it shoves you back.',
    mode: 'rpg', dmg: 400, headFrac: 0.8, fireMs: 1000, windMs: 500, mag: 1, reloadMs: 2600, box: 1, perRound: 300,
    spread: [0.05, 0.04, 0.01], bloom: [0, 0, 0, 1], climb: [0.14, 0.1],
    zoom: 0.3, sight: 'irons', adsSpeed: 3.2, loud: 80, ammo: 1, speed: 0.9, stagger: 1400, // (ammo: as many rockets as the sniper gets rounds. ×0.8, 2026-12-03: dmg 500 → 400, a direct hit to the head 80% of his health (headFrac), the blast 0.6 → 0.48 of it and 260 → 208 to a limb)
    rocket: { speed: 38, radius: 4, hp: 0.48, limb: 208, push: 1.4, pushMs: 260, daze: 2.4, wallRadius: 0.9 }, // (wallRadius: walls within it come down; TNT's 1.7)
  },
  // The Accelerator (2026-12-17, the owner's ask: Tower Defense Simulator's tower of that name). A winter exclusive: bought for a flat
  // price, and only there while the site's winter season is on. Hold the trigger to wind it up, then a beam of plasma for a burst, then
  // it cools: no magazine, all of it by the clock. The beam only ever hurts his body (never an arm, a leg or his head: accelBody).
  accel: {
    id: 'accel', name: 'Accelerator', short: 'ACCEL', icon: '⚡', price: 10000, season: 'winter',
    blurb: 'A winter exclusive: a plasma cannon from a tower game. {accel}',
    mode: 'accel', dmg: 8.46, fireMs: 100, mag: null, reloadMs: 0, // (dmg: what a tick of the beam takes off him at 500 health: accelPerTick works it out from his real health)
    accel: { windMs: 4000, burstMs: 6500, coolMs: 6000, tickMs: 100, total: 1.1, reach: 30, assist: 0.105, hold: 0.26, steer: 11, lose: 300, grace: 250, alert: 1500, chest: 0.6, drain: 0.048 }, // (drain: of a full battery a second, winding up or beaming: about two whole bursts a charge at Level 0; ACCEL_LEVELS lowers it)
    spread: [0, 0, 0], bloom: [0, 0, 0, 1], climb: [0.002, 0.002], shake: 1,
    zoom: 0, sight: 'none', adsSpeed: 0, loud: 40, ammo: 1, speed: 0.8, beam: 'none',
  },
  orbital: {
    id: 'orbital', name: 'Orbital Strike Cannon', short: 'ORBITAL', icon: '🛰️', price: null, staffOnly: true,
    blurb: 'Staff only. Paint a target, and the sky opens: a crossfire of lasers erases whatever is there, walls and all. No recharge: call them down as fast as you can click.',
    mode: 'orbital', dmg: HP, fireMs: 120, mag: null, reloadMs: 0, delayMs: 1700, radius: 4.6, wallRadius: 3.4,
    spread: [0, 0, 0], bloom: [0, 0, 0, 1], climb: [0.03, 0.02],
    zoom: 0.4, sight: 'holo', adsSpeed: 5, loud: 0, ammo: 1, speed: 1,
  },

  // ---- secondaries (2026-12-26): a sidearm you carry as well as your gun (the swap key). Weaker than any primary, quick to
  // draw, and a fixed number of rounds a round: a full magazine and `spares` more (the Secondaries branch adds to it), no
  // refills (ammo boxes go to your main gun). sec: never in ORDER or GUN_ORDER (the armory and the Gunsmith don't list them).
  sidearm: {
    id: 'sidearm', name: 'Service Pistol', short: 'SIDEARM', icon: '🔫', price: 250, sec: true,
    blurb: 'A plain 9 mm on your hip: quick out of the holster, light, ten rounds. {Shots}.',
    mode: 'semi', dmg: 42, perRound: 42, fireMs: 150, mag: 10, reloadMs: 1150, spares: 2, drawMs: 260,
    spread: [0.03, 0.018, 0.008], bloom: [0.014, 0.006, 0.05, 0.16], climb: [0.022, 0.015],
    zoom: 0.22, sight: 'irons', adsSpeed: 9, loud: 40, ammo: 1, speed: 1.05,
  },
  mpistol: {
    id: 'mpistol', name: 'Machine Pistol', short: 'MACHINE', icon: '🔫', price: 900, sec: true,
    blurb: 'A pistol that doesn\'t stop: hold the trigger and it empties twenty rounds in a second and a half. Each one barely stings: {shots}.',
    mode: 'auto', dmg: 13, perRound: 13, fireMs: 72, mag: 20, reloadMs: 1500, spares: 2, drawMs: 300,
    spread: [0.04, 0.026, 0.012], bloom: [0.008, 0.004, 0.06, 0.12], climb: [0.016, 0.011],
    zoom: 0.15, sight: 'irons', adsSpeed: 8, loud: 44, ammo: 1, speed: 1.03,
  },
  handcannon: {
    id: 'handcannon', name: 'Snub Revolver', short: 'SNUB', icon: '🔫', price: 1200, sec: true,
    blurb: 'A short, fat five-shot revolver: {shots}. Loud, a big kick, and slow to load.',
    mode: 'semi', dmg: 110, perRound: 110, fireMs: 460, mag: 5, reloadMs: 2300, spares: 2, drawMs: 340,
    spread: [0.036, 0.024, 0.008], bloom: [0.03, 0.012, 0.08, 0.12], climb: [0.075, 0.055],
    zoom: 0.2, sight: 'irons', adsSpeed: 7, loud: 56, ammo: 1, speed: 1.03,
  },
  stubby: {
    id: 'stubby', name: 'Sawn-off', short: 'SAWN-OFF', icon: '🔫', price: 1800, sec: true,
    blurb: 'Two short barrels: six pellets a shell, savage within a few metres and useless past them. {Shots}. Both shells go in at once.',
    mode: 'pump', dmg: 17, pellets: 6, near: 4, far: 13, fireMs: 280, mag: 2, reloadMs: 1500, spares: 4, drawMs: 340, perRound: 100,
    spread: [0.11, 0.1, 0.08], bloom: [0, 0, 0, 1], climb: [0.09, 0.065],
    zoom: 0.1, sight: 'irons', adsSpeed: 7, loud: 52, ammo: 1, speed: 1.02, stagger: 500,
  },
};
/** The secondaries, cheapest first ('none': you don't carry one). */
export const SEC_ORDER = ['sidearm', 'mpistol', 'handcannon', 'stubby'];
export const NO_SEC = 'nosec';
/** ms to bring your main gun back up after your secondary (a secondary has its own, quicker: drawMs). */
export const DRAW_MS = 520;
/** What a secondary starts the round with: [loaded, spare]: a full magazine and its spare ones (g: with upgrades on). */
export const secAmmo = (g, extra = 0) => [g.mag, g.mag * Math.max(0, (g.spares || 0) + extra)];

/**
 * Grenades (Part 2, 2026-12-26): the other kind of secondary (the same slot). Held on the secondary key they show
 * where they'd land; let go, thrown. The server bounces them (nadeFlight, below: the browser's preview uses the
 * same), and they go off fuse ms after the throw. n: a round; cd: ms between throws.
 * - frag: a blast: dmg at the middle, falling off to nothing at radius (by distance to each part of him: hurt(), as the
 *   TNT does), stopped by walls and doors; anyone of you within daze m is knocked silly a moment. No walls come down.
 * - smoke: a cloud radius m across for ms: nobody sees through it (bots can't, and his view fills with it). No damage.
 * (No flashbang here: that's an ability already: engine/gear.js.)
 */
export const NADES = {
  frag: { id: 'frag', name: 'Frag Grenade', short: 'FRAG', icon: '💣', price: 700, nade: true, n: 2, cd: 900, fuse: 2600, speed: 13, radius: 5, dmg: 260, daze: 2.4, dazeMs: 1400, bounce: 0.38,
    blurb: 'Pull the pin, throw, and it goes off 2.6 s later: a blast that tears into him within 5 m (worse the closer), stopped by walls and doors. Two a round. Mind your friends: it knocks them silly.' },
  smoke: { id: 'smoke', name: 'Smoke Grenade', short: 'SMOKE', icon: '🌫️', price: 500, nade: true, n: 2, cd: 900, fuse: 1500, speed: 13, radius: 4.5, ms: 11000, bounce: 0.3,
    blurb: 'A thick grey cloud 9 m across for 11 s: he can\'t see into it or through it. No damage; cover to run through or hide in. Two a round.' },
};
export const NADE_ORDER = ['smoke', 'frag'];

/**
 * Where a grenade thrown from eye along dir (a unit vector) goes: it flies, bounces off walls (bounce: how much it
 * keeps), the ceiling and the floor, and rolls to a stop. blocked(x, z): a wall or a block there. CEIL: the ceiling.
 * Returns { x, y, z, ms (till it stops), pts: [[x, y, z, s], …] }.
 */
export function nadeFlight(blocked, CEIL, eye, dir, def, W = 1e9, D = 1e9) {
  const p = eye.slice();
  const v = [dir[0] * def.speed, dir[1] * def.speed + 1.6, dir[2] * def.speed];
  const r2 = (x) => Math.round(x * 100) / 100;
  const pts = [[r2(p[0]), r2(p[1]), r2(p[2]), 0]];
  const dt = 0.02; let t = 0;
  const hit = (x, z) => blocked(x, z) || x < 0.1 || z < 0.1 || x > W - 0.1 || z > D - 0.1;
  for (let k = 0; k < 400; k++) {
    t += dt;
    v[1] -= 9.8 * dt;
    let nx = p[0] + v[0] * dt; let ny = p[1] + v[1] * dt; let nz = p[2] + v[2] * dt;
    if (hit(nx, nz)) {
      if (hit(nx, p[2])) { v[0] = -v[0] * def.bounce; nx = p[0]; }
      if (hit(nx, nz)) { v[2] = -v[2] * def.bounce; nz = p[2]; }
    }
    if (ny > CEIL - 0.06) { ny = CEIL - 0.06; v[1] = -Math.abs(v[1]) * def.bounce; }
    if (ny < 0.05) { ny = 0.05; v[1] = Math.abs(v[1]) > 1.2 ? Math.abs(v[1]) * def.bounce : 0; v[0] *= 0.7; v[2] *= 0.7; }
    p[0] = nx; p[1] = ny; p[2] = nz;
    if (k % 4 === 3) pts.push([r2(p[0]), r2(p[1]), r2(p[2]), r2(t)]);
    if (ny <= 0.051 && v[1] === 0 && Math.hypot(v[0], v[2]) < 0.2) break;
  }
  pts.push([r2(p[0]), 0.05, r2(p[2]), r2(t)]);
  return { x: r2(p[0]), y: 0.05, z: r2(p[2]), ms: t * 1000, pts };
}

/**
 * The quick melee (the melee key, any gun): a punch, or a shoulder with your hands full, at whatever of him is right in
 * front of you. reach (m, from you to the nearest bit of him) and arc (radians either side of where you face); frac: of
 * his health it takes (an eighth); push: m he's shoved back; flinch ms; cd: ms between swings; ms: how long the swing
 * looks (the browser).
 */
export const MELEE = { reach: 1.5, arc: 1.1, frac: 1 / 8, push: 0.5, flinch: 500, cd: 800, ms: 380 };

/** The order they're shown in. */
export const ORDER = ['carbine', 'pistol', 'revolver', 'shotgun', 'rifle', 'minigun', 'flamer', 'sniper', 'rpg', 'accel', 'orbital'];
export const DEFAULT_GUN = 'carbine';

export const gunOf = (id) => GUNS[id] || GUNS[DEFAULT_GUN];

/** Is it unavailable right now (off: being reworked)? Nobody can buy, pick, upgrade or carry it: they get the carbine. */
export const gunOff = (id) => Boolean(GUNS[id] && GUNS[id].off);
export const OFF_TEXT = 'Unavailable right now: it\'s being reworked.';
/** The season the site's in right now, as a browser knows it (set by the app; undefined: not known yet). */
export const seasonNow = { id: undefined };
/** A seasonal gun, and it isn't its season (nobody can pick or carry it; an owner keeps owning it). */
export const gunOutOfSeason = (id) => Boolean(GUNS[id] && GUNS[id].season && seasonNow.id !== undefined && seasonNow.id !== GUNS[id].season);
export const gunBlocked = (w, id, gameId = 'runfromverity') => (gunOff(id) && !(w && (w.staff || ((w.gifts || {})[gameId] || []).includes(id)))) || gunOutOfSeason(id);
/** Why it's blocked (for a button or a note). */
export const blockText = (id) => (gunOutOfSeason(id) ? `${GUNS[id].name}: winter only. It's still yours, and it's back with the season.` : OFF_TEXT);

/** The damage one round of this gun is worth (for working out how much ammo it gets). */
const worth = (g) => g.perRound || g.dmg * (g.pellets || 1);

/** This gun's rounds for the same damage as `carbine` carbine rounds (at least one, if there were any). */
export function roundsFor(id, carbine) {
  const g = gunOf(id);
  if (g.mag == null) return Infinity;
  if (!(carbine > 0)) return 0;
  return Math.max(1, Math.round((carbine * WOUND) / worth(g) * g.ammo));
}

/**
 * What you start the round with: [loaded, spare]. carbine: the round's carbine ammo [loaded, spare] (from the
 * difficulty and the ammo setting); the same share of it starts in the gun. mag: a bigger magazine than the gun's own
 * (an upgrade: engine/tree.js), and its extra rounds start in it too (out of the same total).
 */
export function startAmmo(id, carbine, mag = null) {
  const g = gunOf(id);
  if (g.mag == null) return [Infinity, 0];
  const cap = mag == null ? g.mag : mag;
  const total = roundsFor(id, carbine[0] + carbine[1]);
  if (g.fullStart) { const l = Math.min(cap, total); return [l, total - l]; } // (a tank: you come in with it full, as far as the round's fuel goes)
  const share = carbine[0] + carbine[1] > 0 ? carbine[0] / (carbine[0] + carbine[1]) : 1;
  const loaded = Math.min(cap, total, Math.max(1, Math.round(total * share)) + Math.max(0, cap - g.mag));
  return [loaded, total - loaded];
}

/** Rounds in an ammo box for this gun (a box is worth `carbine` carbine rounds). */
export function boxRounds(id, carbine) {
  const g = gunOf(id);
  if (g.mag == null) return 0;
  return g.box || roundsFor(id, carbine);
}

/** How many carbine rounds this gun's rounds are worth (what's left in a gun spills out as an ammo box). */
export function toCarbine(id, rounds) {
  const g = gunOf(id);
  if (g.mag == null || !(rounds > 0)) return 0;
  return Math.round((rounds * worth(g)) / WOUND / g.ammo);
}

/** The most spare rounds you can carry. */
export function maxReserve(id) {
  const g = gunOf(id);
  return g.mag == null ? 0 : Math.min(999, roundsFor(id, 96));
}

/** How much a pellet (or a bullet) still hurts at distance t (the shotgun's fall off; nothing else does). */
export function falloff(id, t) {
  const g = gunOf(id);
  if (!g.near) return 1;
  if (t <= g.near) return 1;
  if (t >= g.far) return 0;
  return 1 - ((t - g.near) / (g.far - g.near)) * 0.8;
}

/** Headshots to put him down (for the armory: on a small team; a bigger one gives him more). */
export const hitsToDown = (id) => shotsToDown(id).head;
/** Hits (blasts, for a shotgun: about half its pellets land on a limb) to take out a limb. */
export const hitsToLimb = (id) => { const g = gunOf(id); return Math.ceil(LIMB.hp / (g.dmg * (g.pellets ? Math.ceil(g.pellets / 2) : 1))); };

/**
 * Hits to put him down by where they land (on a small team: a bigger one gives him more; a shotgun's: blasts with every
 * pellet in), and what a hit on an arm or a leg takes off his health (it's mostly there to slow him: hitsToLimb takes
 * one out). From HP and HIT, so the guns' blurbs and the guide stay right if either changes.
 */
export function shotsToDown(id, hp = HP) {
  const g = gunOf(id); const hit = g.dmg * (g.pellets || 1);
  return { head: Math.ceil(hp / Math.max(hit * HIT.head, g.headFrac ? hp * g.headFrac : 0)), body: Math.ceil(hp / (hit * HIT.body)), limb: Math.round(hit * HIT.limb) };
}
const WORDS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
const say = (n) => WORDS[n] || String(n);
/** "five headshots or ten to the torso put him down, and one hit on an arm or a leg takes it out (and 15 of his 500 health)". */
export function shotsText(id) {
  const g = gunOf(id); const k = shotsToDown(id); const limb = hitsToLimb(id); const hit = g.pellets ? 'blast' : 'hit';
  const head = k.head === 1 ? `one ${g.pellets ? 'blast to the head' : 'headshot'}` : `${say(k.head)} ${g.pellets ? 'blasts to the head' : 'headshots'}`;
  return `${head} or ${say(k.body)} to the torso put${k.head === 1 && k.body === 1 ? 's' : ''} him down, and ${limb === 1 ? `one ${hit}` : `${say(limb)} ${hit}s`} on an arm or a leg take${limb === 1 ? 's' : ''} it out (and ${k.limb} of his ${HP} health)`;
}

// ------------------------------------------------------------ the flamethrower's stream (shared: the server hurts with
// it, the browsers draw it and say its numbers)
/** How hot the stream is t m along it: 1 within flame.near, falling straight to flame.end at its reach (0 past it). */
export function flameHeat(g, t) {
  const F = g.flame;
  if (t <= F.near) return 1;
  if (t > g.reach) return 0;
  return 1 - ((t - F.near) / Math.max(0.01, g.reach - F.near)) * (1 - F.end);
}
/** How wide the stream is (its radius, m) t m along it. */
export const flameRadius = (g, t) => g.cone[0] + g.cone[1] * t;
/** Coming up to heat: the first flame.ignite ms after the trigger's pulled, 0.4 → 1. */
export const flameIgnite = (g, ms) => Math.min(1, 0.4 + 0.6 * Math.max(0, ms) / Math.max(1, g.flame.ignite));
/**
 * The stream's axis turning toward where you aim (dir, aim: unit vectors) by at most steer rad/s over dt s: it lags a
 * swing a little, like a liquid would. Returns a new unit vector.
 */
export function flameSteer(dir, aim, dt, steer) {
  const dot = Math.max(-1, Math.min(1, dir[0] * aim[0] + dir[1] * aim[1] + dir[2] * aim[2]));
  const ang = Math.acos(dot); const most = steer * dt;
  if (ang <= most || ang < 1e-4) return aim.slice();
  const k = most / ang; // (a straight blend: close enough over a tick)
  const out = [dir[0] + (aim[0] - dir[0]) * k, dir[1] + (aim[1] - dir[1]) * k, dir[2] + (aim[2] - dir[2]) * k];
  const l = Math.hypot(out[0], out[1], out[2]) || 1;
  return [out[0] / l, out[1] / l, out[2] / l];
}
/** Health off him a second of full-on fire with this part of him the best in it ('head' | 'body' | 'limb'), at heat. */
export const flamePerSec = (id, part = 'head', heat = 1) => { const g = gunOf(id); return g.dmg * HIT[part] * heat * (1000 / g.flame.tickMs); };
/**
 * Seconds of full-on fire to put him down (a small team: hp), with his head in it or only his torso, up close and at
 * the far end; and the tank's seconds.
 */
export function fireToDown(id, hp = HP) {
  const g = gunOf(id); const t = (part, heat) => Math.round((hp / flamePerSec(id, part, heat)) * 10) / 10;
  return { head: t('head', 1), body: t('body', 1), headFar: t('head', g.flame.end), bodyFar: t('body', g.flame.end), tank: Math.round((g.mag * g.flame.tickMs) / 100) / 10 };
}
const secs = (n) => `${n % 1 ? n.toFixed(1) : n} second${n === 1 ? '' : 's'}`;
/** "7.5 m long: up close about 1.8 seconds on his head or 3.6 on his torso put him down…" (the blurb's {fire}). */
export function fireText(id) {
  const g = gunOf(id); const k = fireToDown(id);
  return `${g.reach} m long that widens as it goes and cools toward the end: up close about ${secs(k.head)} with his head in it or ${k.body} on his torso put him down (${k.headFar} and ${k.bodyFar} at the far end), an arm or a leg in it goes limp in under a second, and he burns for ${g.flame.burnMs / 1000} more after. A tank lasts ${secs(k.tank)}; swapping it takes a while`;
}

for (const g of Object.values(GUNS)) {
  if (!g.blurb.includes('{')) continue;
  if (g.mode === 'accel') { g.blurb = g.blurb.replace('{accel}', accelText(g.id)); continue; }
  if (g.mode === 'flame') { g.blurb = g.blurb.replace('{fire}', fireText(g.id)); continue; }
  const t = shotsText(g.id);
  g.blurb = g.blurb.replace('{shots}', t).replace('{Shots}', t[0].toUpperCase() + t.slice(1));
}

// ------------------------------------------------------------ the Accelerator's beam (shared: the server hurts with it, the
// browsers draw it and say its numbers)
/** Ticks in a burst. */
export function accelTicks(g) { return Math.max(1, Math.round(g.accel.burstMs / g.accel.tickMs)); }
/** What one tick takes off him (health), out of his health hp: the whole burst takes accel.total of it (110%). */
export function accelPerTick(g, hp = HP) { return (g.accel.total * hp) / accelTicks(g); }
/** Seconds of the whole burst on his body to put him down (hp his health, 500 on a small team). */
export function accelToDown(g, hp = HP) { return Math.round((hp / accelPerTick(g, hp)) * g.accel.tickMs) / 1000; }
/** The point on his body the beam sticks to: his chest (a→b: his body's two ends; chest: how far along it). */
export const accelChest = (g, a, b) => { const k = g.accel.chest; return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k]; };
/**
 * Soft aim assist: of the bodies c ({ id, p: where on him the beam would stick, [x, y, z] }, already known to be in sight and
 * in range), the one nearest where the crosshair is (aim: unit vector from eye) within accel.assist radians; the one it's
 * already on (lockId) keeps it out to accel.hold. Returns that body's id, or null.
 */
export function accelPick(g, eye, aim, cands, lockId = null) {
  let best = null; let bestA = Infinity;
  for (const c of cands) {
    const d = [c.p[0] - eye[0], c.p[1] - eye[1], c.p[2] - eye[2]]; const l = Math.hypot(d[0], d[1], d[2]);
    if (l < 0.3 || l > g.accel.reach) continue;
    const ang = Math.acos(Math.max(-1, Math.min(1, (d[0] * aim[0] + d[1] * aim[1] + d[2] * aim[2]) / l)));
    const lim = c.id === lockId ? g.accel.hold : g.accel.assist;
    if (ang <= lim && ang < bestA) { best = c.id; bestA = ang; }
  }
  return best;
}
/** Seconds of winding up and beaming a full battery gives (accel.drain: of a charge a second). */
export function accelBattSecs(g) { return 1 / Math.max(1e-6, g.accel.drain || 0); }
/** Whole bursts (wind-up and the full beam) a full battery gives. */
export function accelBursts(g) { return accelBattSecs(g) / ((g.accel.windMs + g.accel.burstMs) / 1000); }
/** "Winds up for 4 seconds, then a 6.5 second beam…" (the blurb's {accel}). */
export function accelText(id) {
  const g = gunOf(id); const A = g.accel; const s = (ms) => `${ms / 1000 % 1 ? (ms / 1000).toFixed(1) : ms / 1000} seconds`;
  return `Hold the trigger: it winds up for ${s(A.windMs)} (you can't run or aim while it does), then a beam of plasma for ${s(A.burstMs)} follows your crosshair, and bends onto his body if he's in sight within a few degrees of it (${A.reach} m). Only his body takes it, never an arm, a leg or his head: a whole beam on him is ${Math.round(A.total * 100)}% of his health (${accelToDown(g).toFixed(1)} seconds of it puts him down), if he stays in sight. Then it cools down for ${s(A.coolMs)}. Walls, doors and blocks stop it. No ammo, but a battery: winding up and the beam drain it fast (a full one is ${accelBattSecs(g).toFixed(0)} seconds of it, about ${accelBursts(g).toFixed(1)} whole bursts), it doesn't recharge during a round, and when it's flat the Accelerator is dead till the next round. Its Energy core has five levels in the Gunsmith, bought in order, like the tower's upgrades (up to a 1.5 second wind-up, and a battery that lasts three times as long).`;
}

/** Directions for a shot's pellets: `n` directions in a cone of `spread` around `dir` (unit). */
export function pelletDirs(dir, n, spread, rnd = Math.random) {
  const out = [];
  // two axes across the shot
  const up = Math.abs(dir[1]) > 0.95 ? [1, 0, 0] : [0, 1, 0];
  let ax = [dir[1] * up[2] - dir[2] * up[1], dir[2] * up[0] - dir[0] * up[2], dir[0] * up[1] - dir[1] * up[0]];
  const al = Math.hypot(...ax) || 1;
  ax = ax.map((v) => v / al);
  const ay = [dir[1] * ax[2] - dir[2] * ax[1], dir[2] * ax[0] - dir[0] * ax[2], dir[0] * ax[1] - dir[1] * ax[0]];
  for (let i = 0; i < n; i++) {
    // spread evenly round a ring, a little random, so a shell's pattern is a pattern
    const a = (i / n) * Math.PI * 2 + rnd() * 0.8;
    const r = spread * (i === 0 ? rnd() * 0.25 : 0.45 + rnd() * 0.55);
    const d = dir.map((v, k) => v + ax[k] * Math.cos(a) * r + ay[k] * Math.sin(a) * r);
    const l = Math.hypot(...d);
    out.push(d.map((v) => v / l));
  }
  return out;
}
