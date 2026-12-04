// Each computer's power score (prompt 25), as its browser measured it (public/js/core/power.js): a score and its
// tier, the last load time, frames per second, processor cores and memory. Coarse numbers only, cleaned here so
// nothing else can ride along; kept in memory only (the socket, and the room's player entry: Room.setPower), never
// saved. Prompt 26 picks helper computers by it.

/** The tiers, from the score (the browser's power.js uses the same numbers). */
const TIERS = [[25, 'slow'], [50, 'ok'], [110, 'fast'], [Infinity, 'very fast']];
const tierOf = (score) => TIERS.find(([max]) => score < max)[1];

const num = (v, lo, hi, round = 1) => {
  const n = Number(v);
  if (!Number.isFinite(n)) return null;
  return Math.round(Math.min(hi, Math.max(lo, n)) / round) * round;
};

/** What a browser sent, cleaned: { score, tier, load, fps, cores, mem, at }, or null if there's no score. */
function clean(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const score = num(raw.score, 1, 1000);
  if (score == null) return null;
  return {
    score,
    tier: tierOf(score), // (worked out here, not taken from the browser)
    load: num(raw.load, 0, 600000, 100), // ms
    fps: num(raw.fps, 0, 500),
    cores: num(raw.cores, 1, 256),
    mem: num(raw.mem, 0.25, 1024, 0.25), // GB
    at: Date.now(),
  };
}

module.exports = { TIERS, tierOf, clean };
