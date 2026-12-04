// Run from Verity — the levels of the Backrooms a round can be played in. Shared by the server (which picks one and
// generates it: maze.js) and the browsers (which build it and show what it is). Picked at random each round unless
// the host picks one (the Level setting); the countdown before the round reveals it with the Event.
//
// Each is drawn from the Backrooms wiki's version of it (backrooms-wiki.wikidot.com), dark and close: corridors that
// turn before you can see far, walls between you and him.
//   level0  The Lobby: mono-yellow wallpaper, damp carpet, the hum (the original)
//   level1  Habitable Zone: an endless industrial complex: warehouse halls of racking, loading bays, a car park,
//           offices and a break room, service corridors; pipes dripping from the ceiling, puddles, fog, conveyors, and
//           the Flickering (whole stretches of light die at once)
//   level2  Pipe Dreams, the sewers: brick tunnels with water flowing down the middle, pipes on every wall, steam,
//           gas from the vents, pumps and machinery, and lights wired in series (when one goes, a whole block goes dark)
//   level3  Electrical Station: a power station: the turbine hall (the turbines spinning beyond its railing), the
//           control room, switchgear and battery rooms, cable tunnels, the transformer yard behind its fence; arcs,
//           sparks, the hum, the pipes rushing, whispers
//   level5  Terror Hotel: a 1930s hotel that's one long hallway in a loop, furnished rooms off both sides, the
//           Beverly Room's chandelier, the elevator lobby and the stairs, and jazz from somewhere you can never find
//   military, containment  (our own, prompt 21) the Military Complex (B9) and the Larkmoor Annex (K3)
//   poolrooms  Level 37, the Poolrooms: white tile half under warm water, pool halls with deep ends, wading rooms, a slide
//   mall       (our own) the Abandoned Mall (LG): the atrium's fountain, shops with their shutters half down, a food court
//   subway     (our own) the Night Subway (N1): a platform by a tunnel where trains roar through, a ticket hall
// They're darker and tighter than Level 0, which suits him; `rules` evens it up (the server applies them):
//   squeeze  his crawl and lunge × (twenty-one feet of him in a narrow tunnel)
//   hear     how far he hears them run × (machinery, the buzz and thick carpet cover footsteps)
//   heal / reset  how long a wound takes to heal, and how long he's gone once they put him down ×
//   think    + ms before the bot reacts to someone it glimpses (round a corner, in the dark)
//   sight    how far the bot sees ×, in the light and in the dark (the warehouse: dark all the way up to the roof)
//   hearBreaker / beam  room bots hear a breaker that's still off this far away, and see him in their flashlight's
//            beam (as a person would)
// And one that's never a round's level: the warehouse, floor 2 of a three-floor run (floors.js), whatever the round's
// level is. The elevator breaks down on the way up and sticks there.

import { MAPS } from './maps/index.js';

// What each one is lives in its map's file (maps/<id>.js: info), registered in maps/index.js.
export const LEVELS = Object.fromEntries(Object.values(MAPS).map((m) => [m.id, m.info]));

/** The levels a round can be played in, in order (not the floor-only ones: the warehouse). */
export const LEVEL_ORDER = Object.values(MAPS).filter((m) => !m.info.floorOnly).map((m) => m.id);

/** The round's level: the one asked for, or a random one (not the same as last round). Never the warehouse (floor 2's). */
export function pickLevel(setting, last = null, rnd = Math.random) {
  if (LEVEL_ORDER.includes(setting)) return setting;
  const pool = LEVEL_ORDER.filter((id) => id !== last);
  return pool[Math.floor(rnd() * pool.length)];
}

const hashN = (a, b, c = 0) => {
  let h = (Math.imul(a | 0, 0x27d4eb2d) ^ Math.imul(b | 0, 0x165667b1) ^ Math.imul(c | 0, 0x2c1b3c6d)) | 0;
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};

/**
 * The level's own blackouts (Level 1's Flickering, Level 3's surges): every so often the lights over a whole stretch
 * of it stutter and die for a few seconds. Worked out from the seed and the clock alone, so the server and every
 * browser agree on where and when. Returns { x, z, rad, at, dark, until, surge } (the shape of his flickers: lights
 * stutter from `at`, are dead from `dark` to `until`) or null.
 */
export function levelFlicker(map, now) {
  const L = LEVELS[map.level];
  const F = L && L.flicker;
  if (!F) return null;
  const s = map.seed % 1000003;
  // (this window's, or the last one's if it's still going)
  for (const w of [Math.floor(now / F.every), Math.floor(now / F.every) - 1]) {
    if (hashN(s, w, 1) > F.chance) continue;
    const len = F.len[0] + hashN(s, w, 2) * (F.len[1] - F.len[0]);
    const at = w * F.every + 4000 + hashN(s, w, 3) * (F.every - len - 9000);
    if (now < at || now > at + 1200 + len + 1500) continue;
    const x = (0.08 + hashN(s, w, 4) * 0.84) * map.W; const z = (0.08 + hashN(s, w, 5) * 0.84) * map.D;
    const rad = F.rad[0] + hashN(s, w, 6) * (F.rad[1] - F.rad[0]);
    return { x, z, rad, at, dark: at + 1200, until: at + 1200 + len, surge: Boolean(F.surge), w };
  }
  return null;
}
