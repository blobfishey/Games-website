// Run from Verity's winter (the site's season: server/core/Season.js, a staff switch; a round keeps what it started
// with: state.season). Shared by the server (presents: server/games/runfromverity/season.js) and the browsers (the
// presents' look and words, and the snow: snowfx.js).

/**
 * Presents: wrapped boxes lying about each floor, opened with the use key by hiders (people; bots leave them), paying
 * at the end of the round to whoever's still in it. No limit on how many one player opens (the owner's ask,
 * 2026-12-08: $250 each, no cap).
 *   pay       each
 *   count(n)  how many on a floor, for n hiders
 */
export const PRESENT = {
  pay: 250,
  count: (n) => Math.max(3, Math.min(8, 2 + n)),
};

/** The wrapping papers and ribbons (look: the server picks one for each present; the browsers draw it). */
export const WRAPS = [
  { paper: 0xc8102e, stripe: 0xf4f4f4, ribbon: 0xf2c14e }, // red, white stripes, gold ribbon
  { paper: 0x146b3a, stripe: 0xd9283a, ribbon: 0xf4f4f4 }, // green, red stripes, white ribbon
  { paper: 0xf4f4f4, stripe: 0xc8102e, ribbon: 0x1d8a4a }, // white, red stripes, green ribbon
  { paper: 0x1f4fa8, stripe: 0xf4f4f4, ribbon: 0xe8394a }, // blue, white snowflakes, red ribbon
];
