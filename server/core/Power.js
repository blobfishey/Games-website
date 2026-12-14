const TIERS = [[25, 'slow'], [50, 'ok'], [110, 'fast'], [Infinity, 'very fast']];
const tierOf = (score) => TIERS.find(([max]) => score < max)[1];

const num = (v, lo, hi, round = 1) => {
  const n = Number(v);
  if (!Number.isFinite(n)) return null;
  return Math.round(Math.min(hi, Math.max(lo, n)) / round) * round;
};

function clean(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const score = num(raw.score, 1, 1000);
  if (score == null) return null;
  return {
    score,
    tier: tierOf(score),
    load: num(raw.load, 0, 600000, 100),
    fps: num(raw.fps, 0, 500),
    cores: num(raw.cores, 1, 256),
    mem: num(raw.mem, 0.25, 1024, 0.25),
    at: Date.now(),
  };
}

module.exports = { TIERS, tierOf, clean };
