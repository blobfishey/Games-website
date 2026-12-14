// Tiny synthesized sound kit (no audio files needed). Games: ctx.sound.play('boom').

let ac = null;
let master = null;
let muted = false;
try { muted = localStorage.getItem('bullis.muted') === '1'; } catch { /* ignore */ }
let volume = 0.5;
const muteFns = new Set();

function ctx() {
  if (!ac) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ac = new AC();
    master = ac.createGain();
    master.gain.value = volume;
    master.connect(ac.destination);
  }
  if (ac.state === 'suspended') ac.resume();
  return ac;
}

// Browsers only allow audio after a user gesture.
['pointerdown', 'keydown'].forEach((ev) => window.addEventListener(ev, () => ctx(), { once: true, capture: true }));

function tone({ freq = 440, type = 'sine', dur = 0.15, gain = 0.3, attack = 0.005, slideTo = null, delay = 0 }) {
  const a = ctx();
  if (!a || muted) return;
  const t = a.currentTime + delay;
  const osc = a.createOscillator();
  const g = a.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(gain, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  osc.connect(g).connect(master);
  osc.start(t);
  osc.stop(t + dur + 0.05);
}

function noise({ dur = 0.5, gain = 0.5, filterFrom = 4000, filterTo = 100, delay = 0 }) {
  const a = ctx();
  if (!a || muted) return;
  const t = a.currentTime + delay;
  const len = Math.floor(a.sampleRate * dur);
  const buf = a.createBuffer(1, len, a.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 2;
  const src = a.createBufferSource();
  src.buffer = buf;
  const f = a.createBiquadFilter();
  f.type = 'lowpass';
  f.frequency.setValueAtTime(filterFrom, t);
  f.frequency.exponentialRampToValueAtTime(filterTo, t + dur);
  const g = a.createGain();
  g.gain.setValueAtTime(gain, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(f).connect(g).connect(master);
  src.start(t);
}

const SOUNDS = {
  click: () => tone({ freq: 660, type: 'triangle', dur: 0.05, gain: 0.12 }),
  key: () => tone({ freq: 900 + Math.random() * 300, type: 'square', dur: 0.025, gain: 0.025 }),
  tick: (urgent = false) => tone({ freq: urgent ? 1400 : 1000, type: 'square', dur: 0.03, gain: urgent ? 0.07 : 0.035 }),
  tock: () => tone({ freq: 700, type: 'square', dur: 0.03, gain: 0.03 }),
  correct: () => {
    tone({ freq: 660, type: 'triangle', dur: 0.12, gain: 0.2 });
    tone({ freq: 990, type: 'triangle', dur: 0.18, gain: 0.2, delay: 0.07 });
  },
  wrong: () => {
    tone({ freq: 200, type: 'sawtooth', dur: 0.18, gain: 0.12 });
    tone({ freq: 150, type: 'sawtooth', dur: 0.22, gain: 0.12, delay: 0.08 });
  },
  boom: () => {
    noise({ dur: 1.1, gain: 0.9, filterFrom: 3000, filterTo: 60 });
    tone({ freq: 120, type: 'sine', dur: 0.8, gain: 0.6, slideTo: 30 });
  },
  heart: () => [523, 659, 784, 1047].forEach((f, i) => tone({ freq: f, type: 'triangle', dur: 0.2, gain: 0.18, delay: i * 0.08 })),
  join: () => {
    tone({ freq: 520, type: 'sine', dur: 0.1, gain: 0.15 });
    tone({ freq: 780, type: 'sine', dur: 0.14, gain: 0.15, delay: 0.08 });
  },
  leave: () => {
    tone({ freq: 600, type: 'sine', dur: 0.1, gain: 0.12 });
    tone({ freq: 400, type: 'sine', dur: 0.14, gain: 0.12, delay: 0.08 });
  },
  message: () => tone({ freq: 880, type: 'sine', dur: 0.08, gain: 0.08 }),
  countdown: () => tone({ freq: 440, type: 'square', dur: 0.12, gain: 0.12 }),
  go: () => tone({ freq: 880, type: 'square', dur: 0.3, gain: 0.15 }),
  turn: () => {
    tone({ freq: 740, type: 'triangle', dur: 0.08, gain: 0.15 });
    tone({ freq: 1110, type: 'triangle', dur: 0.12, gain: 0.15, delay: 0.06 });
  },
  win: () => [523, 659, 784, 1047, 784, 1047].forEach((f, i) =>
    tone({ freq: f, type: 'triangle', dur: i === 5 ? 0.5 : 0.16, gain: 0.2, delay: i * 0.12 })),
  lose: () => [392, 330, 262].forEach((f, i) => tone({ freq: f, type: 'triangle', dur: 0.25, gain: 0.18, delay: i * 0.18 })),
  // troll-zone extras
  airhorn: () => [0, 0.32, 0.64].forEach((d, i) => {
    tone({ freq: 466, type: 'sawtooth', dur: i === 2 ? 0.9 : 0.26, gain: 0.22, delay: d });
    tone({ freq: 587, type: 'sawtooth', dur: i === 2 ? 0.9 : 0.26, gain: 0.16, delay: d });
  }),
  fart: () => {
    tone({ freq: 95, type: 'sawtooth', dur: 0.55, gain: 0.35, slideTo: 55 });
    noise({ dur: 0.5, gain: 0.25, filterFrom: 400, filterTo: 80 });
  },
  drumroll: () => {
    for (let i = 0; i < 24; i++) noise({ dur: 0.05, gain: 0.25 + i * 0.01, filterFrom: 1800, filterTo: 600, delay: i * 0.05 });
    noise({ dur: 0.9, gain: 0.6, filterFrom: 6000, filterTo: 300, delay: 1.25 });
  },
};

export const sound = {
  play(name, ...args) {
    try {
      SOUNDS[name] && SOUNDS[name](...args);
    } catch { /* audio is best effort */ }
  },
  /** Register extra sounds from a game: sound.define('ding', (tone, noise, ...args) => tone({...})).
   *  Extra play() arguments (e.g. a volume) are passed through. */
  define(name, fn) {
    SOUNDS[name] = (...args) => fn(tone, noise, ...args);
  },
  get muted() { return muted; },
  setMuted(v) {
    muted = v;
    try { localStorage.setItem('bullis.muted', v ? '1' : '0'); } catch { /* ignore */ }
    for (const fn of muteFns) { try { fn(muted); } catch { /* ignore */ } }
  },
  /** The mute button changed (core/music.js follows it). */
  onMute(fn) { muteFns.add(fn); return () => muteFns.delete(fn); },
  /** The site's audio context and its master volume (null till the first click or key: browsers' rule). */
  context() { const a = ac && ac.state !== 'closed' ? ctx() : null; return a ? { ac: a, master } : null; },
  /** Make the audio context now (from a click or key). */
  wake() { const a = ctx(); return a ? { ac: a, master } : null; },
  toggle() {
    this.setMuted(!muted);
    return muted;
  },
};
