// The power score: roughly how much this computer can do, for picking helper computers (prompt 26) and for where a
// game's Auto graphics start. Measured quietly: a short benchmark when the site loads (a few slices of the kind of
// work that paints textures, in between frames), then a game's real frame rate and load time from its last round.
// Only coarse numbers: the score and its tier, the load time, frames per second, and the processor cores and memory
// where the browser gives them. No graphics card names or anything else that tells computers apart. Kept in memory
// only: never saved, measured afresh each visit. Sent to the server ('power:set') whenever it changes and on every
// reconnect; the room keeps each player's latest.
//
// The scale: 100 ≈ a recent laptop that runs Run from Verity on High (this project's M3 MacBook: a slice ~5 ms);
// 4× slower ≈ 25 (slow), 6× ≈ 17. Tiers: slow under 25, OK under 50, fast under 110, very fast from 110.

import { net } from './net.js';

/** The tiers, from the score (the server's core/Power.js uses the same numbers). */
export const TIERS = [[25, 'slow'], [50, 'ok'], [110, 'fast'], [Infinity, 'very fast']];
export const tierOf = (score) => TIERS.find(([max]) => score < max)[1];

const REF_SLICE = 5.0; // (ms a benchmark slice takes on the reference computer, warmed up: score 100)
const SLICES = 9;

let bench = null; // the benchmark's score
let frames = null; // from a game's last round: { score, fps }
let load = null; // its last load time (ms)
let sentKey = '';
const waiters = [];

/** One slice of the benchmark: value noise summed over octaves on a small grid, as the texture painters do. */
function slice() {
  const S = 384; const out = new Float32Array(S * S);
  const hsh = (x, y) => { let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263)) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
  const sm = (t) => t * t * (3 - 2 * t);
  const noise = (x, y) => {
    const xi = Math.floor(x); const yi = Math.floor(y); const xf = sm(x - xi); const yf = sm(y - yi);
    const a = hsh(xi, yi); const b = hsh(xi + 1, yi); const c = hsh(xi, yi + 1); const d = hsh(xi + 1, yi + 1);
    return a + (b - a) * xf + (c - a) * yf + (a - b - c + d) * xf * yf;
  };
  let sum = 0;
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      let v = 0; let amp = 0.5; let f = 4;
      for (let o = 0; o < 8; o++) { v += noise((x / S) * f, (y / S) * f) * amp; amp *= 0.5; f *= 2; }
      out[y * S + x] = v; sum += v;
    }
  }
  return sum;
}

/**
 * The benchmark: slices between frames, the fastest against the reference (the fastest is what the computer can do;
 * anything else running only makes slices slower), not counting the first two (the JIT warming up). Once a page.
 */
function runBench() {
  const times = [];
  const next = () => {
    if (document.hidden) { setTimeout(next, 1000); return; } // (a hidden tab's timing isn't the computer's)
    const t = performance.now(); slice(); times.push(performance.now() - t);
    if (times.length < SLICES) { setTimeout(next, 60); return; }
    bench = Math.round((100 * REF_SLICE) / Math.max(0.5, Math.min(...times.slice(2))));
    changed();
  };
  setTimeout(next, 2500); // (after the page has settled)
}

/** The score now: the benchmark, pulled down by a game's real frames if they were the slower part. */
export function score() {
  if (bench == null) return null;
  if (frames && frames.score < bench) return Math.round(Math.sqrt(bench * frames.score));
  return bench;
}

/** Everything that's sent: { score, tier, load, fps, cores, mem } (load, fps, cores, mem may be null). */
export function current() {
  const s = score();
  if (s == null) return null;
  const nav = typeof navigator !== 'undefined' ? navigator : {};
  return {
    score: s,
    tier: tierOf(s),
    load: load == null ? null : Math.round(load / 100) * 100, // (ms, to 0.1 s)
    fps: frames ? Math.round(frames.fps) : null,
    cores: Number.isFinite(nav.hardwareConcurrency) ? nav.hardwareConcurrency : null,
    mem: Number.isFinite(nav.deviceMemory) ? nav.deviceMemory : null, // (GB, rounded by the browser itself)
  };
}

/** The score as soon as there is one (the benchmark's done a few seconds after the site loads). */
export function ready() { return bench != null ? Promise.resolve(current()) : new Promise((r) => waiters.push(r)); }

/**
 * A game's numbers from a round: load (ms from the round starting to playing), and fps with work (how much a frame
 * was, against High on a big window = 1: the game knows its own settings).
 */
export function report({ load: ms = null, fps = null, work = null } = {}) {
  if (ms != null && ms > 0) load = ms;
  if (fps != null && fps > 0 && work != null && work > 0) frames = { fps, score: Math.round((100 * fps * work) / 60) };
  changed();
}

function changed() {
  const c = current();
  if (!c) return;
  while (waiters.length) waiters.shift()(c);
  const key = JSON.stringify(c);
  if (key !== sentKey) { sentKey = key; net.send('power:set', c); }
}

// (the server forgets with the connection: say it again on every connect)
net.on('connect', () => { sentKey = ''; changed(); });
if (typeof document !== 'undefined' && !window.bullisDrawFrame) runBench(); // (a helper's hidden frame isn't a computer of its own: core/helping.js)
