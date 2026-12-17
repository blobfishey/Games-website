// The season's music: carols played live with Web Audio, like every other sound on the site (core/sound.js), no audio
// files. The tunes are in core/carols.js: public-domain carols and hymn tunes in arrangements made here, and original
// pieces written for the site. Each is a melody (a music box, or a bell, a warm voice or a harp), soft chords, a bass
// and, for some, sleigh bells. They come in a shuffled order (a new shuffle each time round, never the same piece
// twice in a row), each ending on its home chord with a beat's breath before the next (no harsh seam).
//
// It starts after your first click or key (the browsers' rule), follows the 🔊 mute button, has its own volume (or off)
// for each player (the 🎵 button in the top bar: localStorage 'bullis.music'; it shows what's playing and ▶▶ skips),
// pauses while the tab is hidden, and a game can push it down under its own sounds: music.duck(key, { gain, lp }) (Run
// from Verity does, hard, in a round), music.duck(key, null) to let go. Another season: its pieces in PIECES under its
// id (server/core/Season.js).

import { sound } from './sound.js';
import { WINTER, freq, chordNotes } from './carols.js';

/** The pieces, by season (core/carols.js). */
const PIECES = { winter: WINTER };

const KEY = 'bullis.music';
let level = (() => { try { const v = localStorage.getItem(KEY); return v == null ? 0.45 : Math.max(0, Math.min(1, Number(v) || 0)); } catch { return 0.45; } })();
let season = null;
let bus = null; let lp = null; let out = null; let bellBuf = null;
let timer = null;
let cued = null;
const spans = new Map();
// { list, order (a shuffle of its indexes), pos, start (the context's time the piece began), ev: its notes, len,
//   k: the next one to schedule, gain: the piece's own gain (a skip fades just it), nodes: what it has playing }
let play = null;
let live = 0; // (oscillators and bell bursts sounding or waiting to: for a test)
const ducks = new Map();
const levelFns = new Set();
const pieceFns = new Set();
let shown = null; let shownT = null;

/** What the music's volume is now: yours × the mute button × anything a game asked for. */
function target() {
  let g = level * (sound.muted ? 0 : 1) * (document.hidden ? 0 : 1);
  let hz = 16000;
  for (const d of ducks.values()) { g *= d.gain; if (d.lp) hz = Math.min(hz, d.lp); }
  return { g: g * 0.55, hz };
}

/** Sleigh bells: a short burst of bright noise, made once per context. */
function makeBells(ac) {
  const len = Math.floor(ac.sampleRate * 0.12);
  const buf = ac.createBuffer(1, len, ac.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 3 * (0.6 + 0.4 * Math.sin(i * 0.9));
  return buf;
}

function wire() {
  const c = sound.context() || sound.wake();
  if (!c) return null;
  if (!out) {
    const { ac, master } = c;
    bus = ac.createGain(); bus.gain.value = 1;
    lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 16000;
    out = ac.createGain(); out.gain.value = 0;
    bus.connect(lp).connect(out).connect(master);
    bellBuf = makeBells(ac);
  }
  return c.ac;
}

/** Turn the volume and the filter toward where they should be (smoothly: no clicks). */
function settle(fast = false) {
  const ac = sound.context() && sound.context().ac;
  if (!ac || !out) return;
  const { g, hz } = target();
  out.gain.setTargetAtTime(g, ac.currentTime, fast ? 0.05 : 0.6);
  lp.frequency.setTargetAtTime(hz, ac.currentTime, 0.4);
}

/** One piece's notes, in beats from its start: the tune, chords (soft pad), a bass, and bells; `times` over. */
function notesOf(p) {
  const ev = []; let t = 0;
  const shift = 2 ** ((p.up || 0) / 12);
  const step = (p.beats || 4) === 3 ? 3 : 2; // (the bass: every bar of 3, or every 2 beats)
  for (let r = 0; r < (p.times || 1); r++) {
    const t0 = t;
    for (const [n, b] of p.tune) { if (n) ev.push({ t, d: b, kind: 'tune', f: freq(n) * shift, vo: p.voice }); t += b; }
    let c = t0;
    for (const [ch, b] of p.chords) {
      const fs = chordNotes(ch);
      ev.push({ t: c, d: b, kind: 'pad', fs });
      for (let k = 0; k < b; k += step) ev.push({ t: c + k, d: Math.min(step, b - k) * 0.9, kind: 'bass', f: fs[0] / 2 });
      if (p.bells) for (let k = 0; k < b; k++) ev.push({ t: c + k, kind: 'bell', v: k % 2 ? 0.5 : 0.8 });
      c += b;
    }
    t = Math.max(t, c);
  }
  ev.sort((a, b) => a.t - b.t);
  return { ev, len: t };
}

/** Sound one note at `at` (seconds) into the piece's own gain P.gain, keeping its sources in P.nodes. */
function strike(ac, e, at, spb, P) {
  const dur = (e.d || 0.5) * spb;
  const keep = (s) => { P.nodes.add(s); if (!P.off) live++; };
  if (e.kind === 'bell') {
    const s = ac.createBufferSource(); s.buffer = P.bb || bellBuf;
    const f = ac.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 6500;
    const g = ac.createGain(); g.gain.value = 0.07 * e.v;
    s.connect(f).connect(g).connect(P.gain); keep(s);
    s.onended = () => { P.nodes.delete(s); if (!P.off) live--; try { g.disconnect(); } catch { /* ignore */ } };
    s.start(at);
    return;
  }
  const g = ac.createGain();
  g.connect(P.gain);
  const oscs = [];
  const osc = (type, f, gain) => { const o = ac.createOscillator(); o.type = type; o.frequency.value = f; const og = ac.createGain(); og.gain.value = gain; o.connect(og).connect(g); oscs.push(o); };
  let end = at + dur + 0.6;
  if (e.kind === 'tune' && e.vo === 'bell') {
    // a small bell: the inharmonic partials of a struck bell, ringing on past the note
    osc('sine', e.f, 0.55); osc('sine', e.f * 2.76, 0.12); osc('sine', e.f * 5.4, 0.04);
    g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(0.15, at + 0.006);
    g.gain.exponentialRampToValueAtTime(0.04, at + 0.35); g.gain.exponentialRampToValueAtTime(0.0001, at + dur + 1);
    end = at + dur + 1.05;
  } else if (e.kind === 'tune' && e.vo === 'warm') {
    // a warm, breathy voice (a soft flute or a choir's "oo"): it swells in and holds for the note
    osc('triangle', e.f, 0.5); osc('sine', e.f * 1.003, 0.35); osc('sine', e.f * 2, 0.05);
    const hold = Math.max(0.1, dur * 0.92);
    g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(0.09, at + 0.07);
    g.gain.setValueAtTime(0.09, at + hold); g.gain.linearRampToValueAtTime(0.0001, at + hold + 0.3);
    end = at + hold + 0.35;
  } else if (e.kind === 'tune' && e.vo === 'harp') {
    // a harp: a quick pluck that dies away sooner than the music box
    osc('triangle', e.f, 0.55); osc('sine', e.f * 2, 0.22); osc('sine', e.f * 4, 0.04);
    const tail = Math.min(dur + 0.5, 1.8);
    g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(0.17, at + 0.004);
    g.gain.exponentialRampToValueAtTime(0.03, at + 0.3); g.gain.exponentialRampToValueAtTime(0.0001, at + tail);
    end = at + tail + 0.05;
  } else if (e.kind === 'tune') {
    // a music box / celesta: a bright strike that rings away
    osc('triangle', e.f, 0.5); osc('sine', e.f * 2, 0.16); osc('sine', e.f * 3.01, 0.05);
    g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(0.16, at + 0.012);
    g.gain.exponentialRampToValueAtTime(0.05, at + Math.min(dur, 0.5)); g.gain.exponentialRampToValueAtTime(0.0001, at + dur + 0.45);
  } else if (e.kind === 'pad') {
    for (const f of e.fs) { osc('sine', f, 0.3); osc('triangle', f * 2, 0.06); }
    g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(0.05, at + 0.25);
    g.gain.setValueAtTime(0.05, at + Math.max(0.3, dur - 0.2)); g.gain.linearRampToValueAtTime(0.0001, at + dur + 0.25);
  } else {
    osc('sine', e.f, 1); osc('triangle', e.f * 2, 0.12);
    g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(0.13, at + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, at + dur + 0.1);
  }
  for (const o of oscs) { keep(o); o.onended = () => { P.nodes.delete(o); if (!P.off) live--; }; o.start(at); o.stop(end); }
  oscs[0].addEventListener('ended', () => { try { g.disconnect(); } catch { /* ignore */ } });
}

/** A shuffled order of n pieces; it doesn't start with `last` (no piece twice in a row across a reshuffle). */
function shuffled(n, last) {
  const a = [...Array(n).keys()];
  for (let i = n - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  if (n > 1 && a[0] === last) [a[0], a[1]] = [a[1], a[0]];
  return a;
}
const piece = () => play.list[play.order[play.pos]];

/** Tell the 🎵 popover (and anyone else) what's playing once it's heard: `delay` seconds from now. */
function announce(name, delay = 0) {
  clearTimeout(shownT);
  const go = () => { shown = name; for (const fn of pieceFns) fn(name); };
  if (delay > 0.02) shownT = setTimeout(go, delay * 1000); else go();
}

/** Start the current piece at `at`, on a gain of its own (the last one's tail rings out on its own). */
function begin(ac, at) {
  const old = play.gain;
  if (old) setTimeout(() => { try { old.disconnect(); } catch { /* ignore */ } }, (at - ac.currentTime + 4) * 1000);
  play.prev = old ? { gain: old, nodes: play.nodes } : null; // (its last notes, still to sound: a skip now stops them too)
  const gain = ac.createGain(); gain.connect(bus);
  const n = notesOf(piece());
  Object.assign(play, { start: at, ev: n.ev, len: n.len, k: 0, gain, nodes: new Set() });
  announce(piece().name, at - ac.currentTime);
}

/** Start the cued piece so that it is `cued.at` seconds in by now (every piece after it follows in order: the same everywhere). */
function aim(ac, at) {
  const n = play.list.length;
  const first = Math.max(0, Math.min(n - 1, Math.floor(cued.idx) || 0));
  play.order = Array.from({ length: n }, (_v, k) => (first + k) % n);
  play.pos = 0;
  play.fixed = true;
  const span = (p) => { if (!spans.has(p)) spans.set(p, (notesOf(p).len + 1) * 60 / p.bpm); return spans.get(p); };
  const cycle = play.order.reduce((a, i) => a + span(play.list[i]), 0);
  let el = Math.max(0, performance.now() / 1000 - cued.wall) % cycle;
  while (play.pos < n - 1 && el >= span(piece())) { el -= span(piece()); play.pos++; }
  begin(ac, at - Math.min(el, span(piece())));
}

/** Fade the piece out over `fade` s and stop whatever it has playing or waiting (a skip, or the music stopping). */
function release(ac, fade) {
  if (!play || !play.gain) return;
  const now = ac.currentTime;
  for (const { gain, nodes } of [play, play.prev || {}]) {
    if (!gain) continue;
    gain.gain.cancelScheduledValues(now); gain.gain.setValueAtTime(gain.gain.value, now); gain.gain.linearRampToValueAtTime(0, now + fade);
    for (const s of nodes) { try { s.stop(now + fade + 0.02); } catch { /* ignore */ } }
    setTimeout(() => { try { gain.disconnect(); } catch { /* ignore */ } }, (fade + 0.5) * 1000);
  }
  Object.assign(play, { gain: null, nodes: new Set(), prev: null });
}

/** On to the next in the order; a fresh shuffle when it's been round them all. */
function advance() {
  play.pos++;
  if (play.pos >= play.order.length) { if (!play.fixed) play.order = shuffled(play.list.length, play.order[play.order.length - 1]); play.pos = 0; }
}

/** Put the next notes in (about a second ahead), and the next piece when one ends. */
function pump() {
  const ac = sound.context() && sound.context().ac;
  if (!ac || !play || !play.gain) return;
  const ahead = ac.currentTime + 1.2;
  for (let guard = 0; guard < 3000; guard++) {
    const spb = 60 / piece().bpm;
    const e = play.ev[play.k];
    if (!e) {
      // (the end: a beat's rest, then the next one)
      const next = play.start + (play.len + 1) * spb;
      advance();
      begin(ac, next);
      continue;
    }
    const at = play.start + e.t * spb;
    if (at > ahead) break;
    if (at >= ac.currentTime - 0.05) strike(ac, e, Math.max(at, ac.currentTime), spb, play);
    play.k++;
  }
}

function start() {
  if (timer || !season || !PIECES[season] || level <= 0 || document.hidden) return;
  if (!(gestured || (navigator.userActivation && navigator.userActivation.hasBeenActive))) return; // (no sound before a click or key)
  const ac = wire();
  if (!ac) return;
  if (ac.state !== 'running') { ac.resume().then(() => { if (ac.state === 'running') refresh(); }, () => {}); return; }
  const list = PIECES[season];
  if (!play || play.list !== list) play = { list, order: shuffled(list.length, -1), pos: 0, gain: null };
  if (cued) aim(ac, ac.currentTime + 0.3); else begin(ac, ac.currentTime + 0.3); // (from the top of the piece it was on)
  settle();
  pump();
  timer = setInterval(pump, 250);
}

function stop(fade = true) {
  if (timer) { clearInterval(timer); timer = null; }
  const ac = sound.context() && sound.context().ac;
  if (out && ac) out.gain.setTargetAtTime(0, ac.currentTime, fade ? 0.4 : 0.03);
  if (ac) release(ac, fade ? 1 : 0.05); // (it fades under the master fade, then what was waiting is stopped)
  announce(null);
}

function refresh() {
  settle();
  if (season && level > 0 && !document.hidden && !sound.muted) start(); else stop();
}

// the first click or key: browsers only let sound start after one
let gestured = false;
for (const ev of ['pointerdown', 'keydown']) window.addEventListener(ev, () => { gestured = true; if (season) refresh(); }, { capture: true });
document.addEventListener('visibilitychange', refresh);
sound.onMute(refresh);

export const music = {
  /** The season changed (core/season.js): its music, or none. */
  setSeason(id) {
    if (id === season) return;
    season = id && PIECES[id] ? id : null;
    stop(); play = null;
    refresh();
  },
  get season() { return season; },
  /** Your music volume, 0 (off) to 1; saved in this browser. */
  get level() { return level; },
  setLevel(v) {
    level = Math.max(0, Math.min(1, Number(v) || 0));
    try { localStorage.setItem(KEY, String(level)); } catch { /* ignore */ }
    refresh();
    for (const fn of levelFns) fn(level);
  },
  onLevel(fn) { levelFns.add(fn); return () => levelFns.delete(fn); },
  /** A game pushing the music down under its own sounds ({ gain 0–1, lp: a low-pass in Hz }), or null to let go. */
  duck(key, d) {
    if (d) ducks.set(key, d); else ducks.delete(key);
    settle();
  },
  /** The piece you can hear now (its name), or null; onPiece(fn) is told each time it changes. */
  get now() { return shown; },
  onPiece(fn) { pieceFns.add(fn); return () => pieceFns.delete(fn); },
  /** On to the next piece (a quick fade, no overlap). False when nothing's playing. */
  skip() {
    const ac = sound.context() && sound.context().ac;
    if (!ac || !timer || !play || !play.gain) return false;
    release(ac, 0.08);
    advance();
    begin(ac, ac.currentTime + 0.2);
    pump();
    return true;
  },
  /** Everyone cued to the same piece and moment hears the same music: piece `idx` of the season's list began `elapsed` s ago, and the rest follow in order. Only sounds if your music is on. */
  cue(idx, elapsed = 0) {
    cued = { idx: Number(idx) || 0, wall: performance.now() / 1000 - Math.max(0, Number(elapsed) || 0) };
    const ac = sound.context() && sound.context().ac;
    if (!ac || !timer || !play || !play.gain) return;
    release(ac, 0.25);
    aim(ac, ac.currentTime + 0.1);
    pump();
  },
  /** Back to your own shuffle (what's playing finishes first). */
  uncue() { cued = null; if (play) play.fixed = false; },
  /** Which piece (its place in the season's list) is playing, or -1. */
  get index() { return timer && play && play.gain ? play.order[play.pos] : -1; },
  /** What's playing (for a test): its name, or null. */
  get playing() { return timer && play ? piece().name : null; },
  /** (For a test: the season's piece names, and how many sources are sounding or waiting.) */
  get pieces() { return season ? PIECES[season].map((p) => p.name) : []; },
  get live() { return live; },
  /** (For a test: one piece rendered offline, as it would sound, from the top, for `secs` s. Resolves to its AudioBuffer.) */
  render(name, secs = 20) {
    const p = (PIECES[season] || PIECES.winter).find((x) => x.name === name);
    const ac = new OfflineAudioContext(1, Math.ceil(22050 * secs), 22050);
    const P = { gain: ac.createGain(), nodes: new Set(), bb: makeBells(ac), off: true };
    P.gain.gain.value = 0.55 * 0.45; P.gain.connect(ac.destination); // (the default volume)
    const spb = 60 / p.bpm;
    for (const e of notesOf(p).ev) if (e.t * spb < secs) strike(ac, e, 0.1 + e.t * spb, spb, P);
    return ac.startRendering();
  },
};
