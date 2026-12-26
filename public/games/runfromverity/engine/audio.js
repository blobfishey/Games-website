// Run from Verity — the sound of the Backrooms, synthesized with Web Audio (no sound files), on top of Verity's
// office sound engine (his hands and feet on the floor, his bones, his bellow, his scream, glitches, his song).
//
// The hum is everything: the fluorescent ballasts' mains buzz with its harmonics, slowly beating, louder where the
// panels are lit and gone where they've died (the silence is worse). Under it, the room tone of air that never
// moves. Then the floor under your feet (damp carpet, wet concrete, marble), the rifles (a crack and a flat, short
// echo off the walls), cardboard, the breakers, the exit's hum once it's open, his breathing, the ghost's wail, his
// eyes giggling, and the crunch.
//
// Each level has its own air (setLevel, before start): Level 1's car-park draught (and drips, and clangs in the
// pipes: levelfx.js plays those), Level 2's machines and the roar of the heat, Level 3's harsher buzz and the black
// stuff rushing through the pipes, and Level 5's band: a little 1930s jazz combo, played live (walking bass, piano,
// brushes, a clarinet now and then), as if off an old record in a room you can never find. The warehouse (floor 2 of a
// run: swapLevel, as the elevator gets there) has wind over a big tin roof and the metal ticking and groaning in the
// dark; and the elevator breaking down on the way there (a bang, the grind, its alarm bell, the crunch as it sticks),
// its doors being pried, the parts' tags chirping, and the parts going in.

import { OfficeAudio, Voice } from '../../verity/engine/audio.js';
import { mapOf } from './maps/index.js';

export { Voice };

export class RoomsAudio extends OfficeAudio {
  /** Which level (call before start(): the beds depend on it). theme: themes.js (its hum, its floor). */
  setLevel(id, theme = {}) {
    this.level = id || 'level0';
    this.mapTick = undefined; // (looked up again: sound.tick in the map's file)
    this.humScale = theme.hum ?? 1;
  }

  /** Where you're listening from (kept: the warehouse's far-off noises are placed round it). */
  setListener(pos, fwd) { this.listener = pos; super.setListener(pos, fwd); }

  /** A floor in another level (a three-floor run: floor 2's warehouse, and back): the old level's air goes, the new one's comes. */
  swapLevel(id, theme = {}) {
    if (id === this.level) return;
    this.setLevel(id, theme);
    if (!this.ctx || !this.bedGain) return;
    const old = this.bedGain;
    old.gain.setTargetAtTime(0, this.ctx.currentTime, 0.4);
    setTimeout(() => { try { old.disconnect(); } catch { /* gone */ } }, 3000);
    if (this.jazzOut) this.jazzOut.gain.setTargetAtTime(0, this.ctx.currentTime, 0.4);
    this.levelBeds();
  }

  /** The beds (replaces the office's rain and air handling). */
  ambience() {
    const c = this.ctx;
    const g = (v = 0) => { const n = c.createGain(); n.gain.value = v; return n; };
    const panner = () => { const p = this.panner([0, 0, 0]); p.connect(this.master); return p; };
    // the hum: 60 Hz mains and its harmonics, two ballasts slightly out of step
    this.humFilter = c.createBiquadFilter(); this.humFilter.type = 'lowpass'; this.humFilter.frequency.value = 1500; this.humFilter.Q.value = 0.6;
    this.humGain = g(0);
    for (const [f, a, type] of [[60, 0.32, 'sine'], [120, 0.5, 'sawtooth'], [120.35, 0.26, 'square'], [180, 0.16, 'sine'], [240, 0.26, 'sawtooth'], [360, 0.1, 'sine'], [480, 0.07, 'sine'], [720, 0.025, 'sine']]) {
      const o = c.createOscillator(); o.type = type; o.frequency.value = f; o.start();
      const og = g(a * 0.12); o.connect(og).connect(this.humFilter);
    }
    // a slow wobble in it (multiplied in, so silence stays silent)
    const trem = g(1);
    const wob = c.createOscillator(); wob.frequency.value = 0.11; wob.start();
    const wobG = g(0.18); wob.connect(wobG).connect(trem.gain);
    this.humFilter.connect(trem).connect(this.humGain).connect(this.master);
    // a thin whine high up, the kind you only notice when it stops
    const whine = c.createOscillator(); whine.type = 'sine'; whine.frequency.value = 7830; whine.start();
    this.whineGain = g(0);
    whine.connect(this.whineGain).connect(this.master);
    // room tone
    const rt = this.loop(this.brown);
    const rlp = c.createBiquadFilter(); rlp.type = 'lowpass'; rlp.frequency.value = 240;
    this.roomGain = g(0.05);
    rt.connect(rlp).connect(this.roomGain).connect(this.master);
    // dread
    this.dreadGain = g(0);
    const dlp = c.createBiquadFilter(); dlp.type = 'lowpass'; dlp.frequency.value = 140;
    for (const f of [41, 41.7, 61.5]) { const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; o.start(); o.connect(dlp); }
    dlp.connect(this.dreadGain).connect(this.master);
    // his breathing (where he is)
    this.monsterPanner = panner();
    this.monsterGain = g(0);
    const br = this.loop(this.pink);
    const bbp = c.createBiquadFilter(); bbp.type = 'bandpass'; bbp.frequency.value = 520; bbp.Q.value = 0.9;
    this.breathAmp = g(0);
    const blfo = c.createOscillator(); blfo.frequency.value = 0.42; blfo.start();
    const blg = g(0.5); blfo.connect(blg).connect(this.breathAmp.gain);
    br.connect(bbp).connect(this.breathAmp).connect(this.monsterGain).connect(this.monsterPanner);
    this.breathLfo = blfo;
    // the exit, once it's open: a warm, pulsing hum you can follow
    this.exitPanner = panner();
    this.exitGain = g(0);
    const etrem = g(0.65);
    for (const f of [264, 396, 528]) { const o = c.createOscillator(); o.frequency.value = f; o.start(); const og = g(0.05); o.connect(og).connect(etrem); }
    const elfo = c.createOscillator(); elfo.frequency.value = 0.8; elfo.start();
    const elg = g(0.35); elfo.connect(elg).connect(etrem.gain);
    etrem.connect(this.exitGain).connect(this.exitPanner);
    // the nearest breaker that's still off: a buzzing, crackling box
    this.breakerPanner = panner();
    this.breakerGain = g(0);
    const bz = c.createOscillator(); bz.type = 'sawtooth'; bz.frequency.value = 100; bz.start();
    const bzf = c.createBiquadFilter(); bzf.type = 'bandpass'; bzf.frequency.value = 320; bzf.Q.value = 2;
    bz.connect(bzf).connect(this.breakerGain).connect(this.breakerPanner);
    // the ghost: a wail that rises and falls
    this.ghostPanner = panner();
    this.ghostGain = g(0);
    const gf = c.createBiquadFilter(); gf.type = 'bandpass'; gf.frequency.value = 900; gf.Q.value = 3;
    for (const [f, v] of [[440, 9], [523, 7], [659, 11]]) {
      const o = c.createOscillator(); o.frequency.value = f; o.start();
      const l = c.createOscillator(); l.frequency.value = 0.3 + Math.random() * 0.5; l.start();
      const lg = g(f * 0.06); l.connect(lg).connect(o.frequency);
      const vib = c.createOscillator(); vib.frequency.value = v; vib.start();
      const vg = g(f * 0.012); vib.connect(vg).connect(o.frequency);
      const og = g(0.08); o.connect(og).connect(gf);
    }
    gf.connect(this.ghostGain).connect(this.ghostPanner);
    this.levelBeds();
  }

  /** The level's own air. */
  levelBeds() {
    const c = this.ctx;
    const g = (v = 0) => { const n = c.createGain(); n.gain.value = v; return n; };
    const lfo = (f, depth, param) => { const o = c.createOscillator(); o.frequency.value = f; o.start(); const og = g(depth); o.connect(og).connect(param); return o; };
    this.bedGain = g(0);
    this.bedGain.connect(this.master);
    const lv = this.level;
    if (lv === 'level5') {
      if (!this.jazz) this.jazzChain();
      this.bedLevel = 0;
    } else if (lv === 'warehouse') {
      // wind over a big tin roof, rising and falling, and the deep empty boom of the space under it
      const n = this.loop(this.pink); const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 420; f.Q.value = 0.5;
      lfo(0.05, 160, f.frequency);
      const amp = g(0.55); lfo(0.08, 0.35, amp.gain);
      n.connect(f).connect(amp).connect(this.bedGain);
      const b = this.loop(this.brown); const bf = c.createBiquadFilter(); bf.type = 'lowpass'; bf.frequency.value = 90;
      b.connect(bf).connect(g(0.9)).connect(this.bedGain);
      this.bedLevel = 0.55;
      this.roofAt = 0;
    } else {
      // a new map's own air (maps/<id>.js sound.bed(A, kit): A is this, kit has the context, a gain to connect to and
      // the noise loops; it returns how loud the bed sits, 0–1)
      const own = mapOf(lv) && mapOf(lv).sound;
      if (own && own.bed) this.bedLevel = own.bed(this, { c, g, lfo, out: this.bedGain, loop: (b) => this.loop(b), brown: this.brown, pink: this.pink, white: this.white }) ?? 0.5;
    }
  }

  /** The warehouse's roof and racks, now and then (called every frame there): a tick, a creak, a far-off clang. */
  warehouseTicks(dt) {
    if (!this.ctx || this.level !== 'warehouse') return;
    const now = this.ctx.currentTime;
    if (now < (this.roofAt || 0)) return;
    this.roofAt = now + 2.5 + Math.random() * 7;
    const far = [(Math.random() - 0.5) * 40, 4 + Math.random() * 1.5, (Math.random() - 0.5) * 40];
    const at = this.listener ? [this.listener[0] + far[0], far[1], this.listener[2] + far[2]] : null;
    const r = Math.random();
    if (r < 0.45) this.noise({ type: 'bandpass', freq: 2400 + Math.random() * 2000, Q: 6, gain: 0.05, dur: 0.05, pos: at, muffle: 0.3 }); // (the roof ticking as it cools)
    else if (r < 0.8) this.creak(at, 0.35, 1.4 + Math.random());
    else this.clang(at, 0.5);
  }

  // ------------------------------------------------------- floor 2's elevator
  /** It breaks: a cable snapping, a bang through the whole car, the car dropping a little. */
  liftBreak() {
    this.noise({ buf: 'white', type: 'highpass', freq: 1800, gain: 1.4, dur: 0.12, attack: 0.001 });
    this.tone({ type: 'sawtooth', freq: 1900, toFreq: 300, gain: 0.12, dur: 0.35 }); // (the snap, whipping)
    this.noise({ buf: 'brown', type: 'lowpass', freq: 260, gain: 2.2, dur: 0.7, attack: 0.002 });
    this.tone({ freq: 55, toFreq: 28, gain: 1.1, dur: 0.9 });
    for (let k = 0; k < 14; k++) this.noise({ type: 'highpass', freq: 3000 + Math.random() * 4000, gain: 0.12, dur: 0.02 + Math.random() * 0.04, delay: 0.05 + Math.random() * 0.8 }); // (sparks)
  }

  /** Metal grinding on metal (while it's breaking down: on, and off again). */
  liftGrind(on, dt = 0) {
    const c = this.ctx;
    if (!c) return;
    if (on && !this.grindG) {
      const gn = c.createGain(); gn.gain.value = 0;
      const n = this.loop(this.white); const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1700; bp.Q.value = 3;
      const lfo = c.createOscillator(); lfo.frequency.value = 3.3; lfo.start(); const lg = c.createGain(); lg.gain.value = 600; lfo.connect(lg).connect(bp.frequency);
      const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = 83; o.start(); const og = c.createGain(); og.gain.value = 0.35;
      n.connect(bp).connect(gn); o.connect(og).connect(gn); gn.connect(this.master);
      this.grindG = gn; this.grindStop = () => { try { n.stop(); o.stop(); lfo.stop(); } catch { /* gone */ } };
    }
    if (!this.grindG) return;
    this.grindG.gain.setTargetAtTime(on ? 0.11 : 0, c.currentTime, on ? 0.15 : 0.25);
    if (on && Math.random() < dt * 4) this.noise({ type: 'highpass', freq: 4000 + Math.random() * 3000, gain: 0.07, dur: 0.03 });
    if (!on && this.grindStop && !this.grindOff) { this.grindOff = setTimeout(() => { if (this.grindStop) this.grindStop(); this.grindG = null; this.grindStop = null; this.grindOff = null; }, 1500); }
    if (on && this.grindOff) { clearTimeout(this.grindOff); this.grindOff = null; }
  }

  /** The car's alarm bell: one ring (call it again for the next). */
  alarmBell() {
    for (let k = 0; k < 9; k++) { this.tone({ type: 'square', freq: 1180, gain: 0.03, dur: 0.05, delay: k * 0.07 }); this.tone({ freq: 2360, gain: 0.02, dur: 0.06, delay: k * 0.07 }); }
  }

  /** It sticks: a crunch, the cables twanging, the car settling with a groan. */
  liftStuck() {
    this.noise({ buf: 'brown', type: 'lowpass', freq: 300, gain: 1.8, dur: 0.5 });
    this.tone({ freq: 48, toFreq: 30, gain: 0.8, dur: 0.8 });
    this.noise({ type: 'bandpass', freq: 900, toFreq: 500, Q: 4, gain: 0.25, dur: 1.4, delay: 0.3 });
    this.noise({ type: 'bandpass', freq: 1600, toFreq: 800, Q: 9, gain: 0.07, dur: 0.9, delay: 0.1 });
  }

  /** The jammed doors, being pried: steel scraping and groaning (p: how far they are). */
  pryCreak(pos = null, p = 0, muffle = 0) {
    const o = { pos, ref: 5, muffle };
    this.noise({ buf: 'pink', type: 'bandpass', freq: 500 + p * 500, toFreq: 380 + p * 400, Q: 5, gain: 0.35, dur: 0.5 + Math.random() * 0.3, attack: 0.05, ...o });
    this.tone({ type: 'sawtooth', freq: 70 + p * 30, toFreq: 64 + p * 30, gain: 0.05, dur: 0.5, attack: 0.04, ...o });
    if (Math.random() < 0.4) this.noise({ type: 'bandpass', freq: 2600, Q: 8, gain: 0.08, dur: 0.06, delay: 0.2, ...o });
  }

  /** They give: a shriek of metal, the doors running back into the wall, a clang. */
  pryOpen(pos = null, muffle = 0) {
    const o = { pos, ref: 8, muffle };
    this.noise({ buf: 'white', type: 'bandpass', freq: 1400, toFreq: 2400, Q: 5, gain: 0.5, dur: 0.45, ...o });
    this.noise({ buf: 'pink', type: 'bandpass', freq: 300, toFreq: 200, Q: 1, gain: 0.6, dur: 1.1, delay: 0.25, ...o });
    this.noise({ buf: 'brown', type: 'lowpass', freq: 260, gain: 1.1, dur: 0.3, delay: 1.25, ...o });
  }

  /** A part's tag, chirping (so you can find it in the dark). */
  chirp(pos, muffle = 0) {
    const o = { pos, ref: 3, muffle };
    this.tone({ type: 'square', freq: 2900, gain: 0.025, dur: 0.05, attack: 0.002, ...o });
    this.tone({ type: 'square', freq: 3500, gain: 0.025, dur: 0.06, attack: 0.002, delay: 0.09, ...o });
  }

  /** Picking up a part: a heavy metal clank (heavy: heavier). */
  partClank(pos = null, heavy = false) {
    const o = { pos, ref: 6 };
    this.noise({ type: 'bandpass', freq: heavy ? 700 : 1200, Q: 3, gain: 0.3, dur: 0.12, ...o });
    this.tone({ type: 'triangle', freq: heavy ? 180 : 320, toFreq: heavy ? 150 : 280, gain: 0.1, dur: 0.35, ...o });
    this.noise({ buf: 'brown', type: 'lowpass', freq: 240, gain: heavy ? 0.6 : 0.3, dur: 0.15, ...o });
  }

  /** A part going in: bolts ratcheting tight, a clunk, a beep from the panel. */
  partFit(pos = null, muffle = 0) {
    const o = { pos, ref: 6, muffle };
    for (let k = 0; k < 6; k++) this.noise({ type: 'bandpass', freq: 2200, Q: 6, gain: 0.08, dur: 0.02, delay: k * 0.07, ...o });
    this.noise({ buf: 'brown', type: 'lowpass', freq: 280, gain: 0.8, dur: 0.18, delay: 0.5, ...o });
    this.tone({ type: 'square', freq: 1320, gain: 0.03, dur: 0.12, delay: 0.75, ...o });
    this.tone({ type: 'square', freq: 1760, gain: 0.03, dur: 0.18, delay: 0.9, ...o });
  }

  /** It works again: the motor winding up, the lights coming on, its chime. */
  liftFixed(pos = null, muffle = 0) {
    const o = { pos, ref: 8, muffle };
    this.tone({ type: 'sawtooth', freq: 40, toFreq: 98, gain: 0.12, dur: 1.6, attack: 0.3, ...o });
    this.noise({ buf: 'pink', type: 'bandpass', freq: 200, toFreq: 600, Q: 1.2, gain: 0.25, dur: 1.4, attack: 0.3, ...o });
    this.liftDing(pos, muffle);
  }

  /** Level 5's band: everything it plays goes through an old gramophone (no lows, no highs, a wobble), far off. */
  jazzChain() {
    const c = this.ctx;
    this.jazzOut = c.createGain(); this.jazzOut.gain.value = 0;
    this.jazzIn = c.createGain(); this.jazzIn.gain.value = 1;
    const hp = c.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 240;
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2300; lp.Q.value = 1.1;
    let node = this.jazzIn.connect(hp).connect(lp);
    if (c.createStereoPanner) {
      // (it drifts: you can never quite tell where it's coming from)
      const pan = c.createStereoPanner(); node = node.connect(pan);
      const l = c.createOscillator(); l.frequency.value = 0.027; l.start(); const lg = c.createGain(); lg.gain.value = 0.75; l.connect(lg).connect(pan.pan);
    }
    node.connect(this.jazzOut).connect(this.master);
    // wow and flutter on every note
    this.wow = c.createOscillator(); this.wow.frequency.value = 0.55; this.wow.start();
    this.wowGain = c.createGain(); this.wowGain.gain.value = 11; this.wow.connect(this.wowGain);
    const fl = c.createOscillator(); fl.frequency.value = 6.3; fl.start(); const flg = c.createGain(); flg.gain.value = 3; fl.connect(flg).connect(this.wowGain);
    this.jazz = { next: c.currentTime + 0.4, beat: 0, crackleAt: c.currentTime };
  }

  /** One note for the band. type: 'bass' | 'keys' | 'reed'. */
  jazzNote(midi, t, dur, gain, type = 'keys') {
    const c = this.ctx;
    const o = c.createOscillator();
    o.type = type === 'bass' ? 'triangle' : type === 'reed' ? 'square' : 'triangle';
    o.frequency.value = 440 * 2 ** ((midi - 69) / 12);
    this.wowGain.connect(o.detune);
    const env = c.createGain();
    env.gain.setValueAtTime(0, t);
    const atk = type === 'reed' ? 0.06 : 0.008;
    env.gain.linearRampToValueAtTime(gain, t + atk);
    env.gain.exponentialRampToValueAtTime(gain * (type === 'reed' ? 0.7 : 0.3), t + Math.max(atk + 0.01, dur * 0.6));
    env.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    let src = o;
    if (type === 'reed') {
      // (a clarinet, more or less: a hollow square through a soft filter, with a little vibrato)
      const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 1400; o.connect(f); src = f;
      const v = c.createOscillator(); v.frequency.value = 5.2; const vg = c.createGain(); vg.gain.value = 9; v.connect(vg).connect(o.detune); v.start(t); v.stop(t + dur + 0.05);
    }
    src.connect(env).connect(this.jazzIn);
    o.onended = () => { try { this.wowGain.disconnect(o.detune); } catch { /* gone */ } };
    o.start(t); o.stop(t + dur + 0.05);
  }

  /** Brushes on a snare, the ride, a feathered kick (the band's drummer). */
  jazzDrum(kind, t, gain) {
    const o = { bus: this.jazzIn, delay: Math.max(0, t - this.ctx.currentTime) };
    if (kind === 'brush') this.noise({ buf: 'white', type: 'bandpass', freq: 4200, Q: 0.6, gain, dur: 0.22, attack: 0.05, ...o });
    else if (kind === 'ride') this.noise({ buf: 'white', type: 'highpass', freq: 5500, gain, dur: 0.16, attack: 0.002, ...o });
    else this.tone({ freq: 62, toFreq: 44, gain, dur: 0.18, attack: 0.005, ...o });
  }

  /** The band, a beat at a time (scheduled a little ahead). */
  updateJazz(s) {
    const c = this.ctx; const J = this.jazz;
    if (!J) return;
    // louder in the ballroom; it comes and goes everywhere else
    const now = c.currentTime;
    const want = (s.zone === 2 ? 0.16 : 0.05 * (0.65 + 0.35 * Math.sin(now * 0.045)));
    this.jazzOut.gain.setTargetAtTime(want, now, 1.5);
    const beat = 60 / 104;
    // (back from a hidden tab: pick it up from here, don't play everything it missed)
    if (J.next < now - 0.5) { J.next = now + 0.05; J.crackleAt = now; }
    const BARS = [
      { root: 38, chord: [62, 65, 68, 72], scale: [62, 63, 65, 67, 68, 70, 72] }, // Dm7♭5
      { root: 43, chord: [59, 62, 65, 68], scale: [59, 62, 65, 67, 68, 71, 74] }, // G7♭9
      { root: 36, chord: [60, 63, 67, 70], scale: [60, 62, 63, 65, 67, 70, 72] }, // Cm7
      { root: 36, chord: [60, 63, 67, 69], scale: [60, 62, 63, 67, 69, 72, 75] }, // Cm6
      { root: 41, chord: [60, 63, 65, 68], scale: [60, 63, 65, 68, 70, 72, 75] }, // Fm7
      { root: 46, chord: [62, 65, 68, 70], scale: [62, 65, 68, 70, 72, 74, 77] }, // B♭7
      { root: 39, chord: [62, 67, 70, 74], scale: [62, 63, 67, 70, 72, 74, 79] }, // E♭maj7
      { root: 43, chord: [59, 62, 65, 68], scale: [59, 62, 65, 67, 68, 71, 74] }, // G7
    ];
    while (J.next < now + 0.3) {
      const t = J.next; const b = J.beat % 4; const bar = BARS[Math.floor(J.beat / 4) % BARS.length];
      const next = BARS[(Math.floor(J.beat / 4) + 1) % BARS.length];
      // walking bass: root, a chord tone, the fifth, and a step into the next bar
      const bassNote = b === 0 ? bar.root : b === 1 ? bar.root + (Math.random() < 0.5 ? 3 : 4) : b === 2 ? bar.root + 7 : next.root + (Math.random() < 0.5 ? 1 : -1);
      this.jazzNote(bassNote, t, beat * 0.95, 0.22, 'bass');
      // the piano: the Charleston (on one, and the "and" of two, swung)
      if (b === 0) for (const n of bar.chord) this.jazzNote(n, t, beat * 0.5, 0.04, 'keys');
      if (b === 1) for (const n of bar.chord) this.jazzNote(n, t + beat * 0.66, beat * 0.4, 0.035, 'keys');
      // the drummer: brushes on every beat (two and four harder), the ride's ding-ding-a-ding, a feathered kick
      this.jazzDrum('brush', t, b % 2 ? 0.06 : 0.035);
      this.jazzDrum('ride', t, 0.03);
      if (b % 2) this.jazzDrum('ride', t + beat * 0.66, 0.022);
      this.jazzDrum('kick', t, 0.08);
      // a clarinet, now and then: a lazy, mournful line
      if (Math.random() < 0.28) {
        const n = bar.scale[Math.floor(Math.random() * bar.scale.length)] + 12;
        this.jazzNote(n, t + (Math.random() < 0.5 ? 0 : beat * 0.66), beat * (1 + Math.random() * 1.6), 0.03, 'reed');
      }
      J.next += beat; J.beat++;
    }
    // the record's crackle
    while (J.crackleAt < now + 0.3) {
      J.crackleAt += 0.03 + Math.random() * 0.14;
      this.noise({ buf: 'white', type: 'highpass', freq: 1800 + Math.random() * 3000, gain: 0.02 + Math.random() * 0.05, dur: 0.004 + Math.random() * 0.008, delay: Math.max(0, J.crackleAt - now), bus: this.jazzIn });
    }
  }

  /**
   * s: { hum (how lit it is where you are, 0..1.5), fear, dread, breath, monsterPos, monster (0..1), panting (0..1),
   *      exitPos, exit (0..1), breakerPos, breaker (0..1), ghostPos, ghost (0..1), song: { on, pos, muffle }, deaf }
   */
  update(dt, s) {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const mute = (this.core && this.core.muted) || s.deaf;
    this.master.gain.setTargetAtTime(mute ? 0 : 0.9, now, 0.1);
    const hum = Math.max(0, Math.min(1.6, s.hum || 0));
    this.humGain.gain.setTargetAtTime(0.55 * hum * (this.humScale ?? 1), now, 0.06);
    if (this.bedGain) this.bedGain.gain.setTargetAtTime((this.bedLevel || 0) * 0.12, now, 0.8);
    if (this.level === 'level5' && !mute) this.updateJazz(s);
    this.whineGain.gain.setTargetAtTime(hum > 0.2 ? 0.0016 : 0, now, 0.2);
    this.roomGain.gain.setTargetAtTime(0.04 + (1 - Math.min(1, hum)) * 0.025, now, 0.5);
    this.dreadGain.gain.setTargetAtTime((s.dread || 0) * 0.09, now, 0.6);
    this.monsterGain.gain.setTargetAtTime((s.monster || 0) * 0.55, now, 0.25);
    this.breathAmp.gain.setTargetAtTime(0.5, now, 0.5);
    this.breathLfo.frequency.setTargetAtTime(0.38 + (s.panting || 0) * 0.9, now, 0.4);
    if (s.monsterPos) this.placeNode(this.monsterPanner, s.monsterPos);
    this.exitGain.gain.setTargetAtTime((s.exit || 0) * 0.5, now, 0.5);
    if (s.exitPos) this.placeNode(this.exitPanner, s.exitPos);
    this.breakerGain.gain.setTargetAtTime((s.breaker || 0) * 0.05 * (0.6 + Math.random() * 0.8), now, 0.03);
    if (s.breakerPos) this.placeNode(this.breakerPanner, s.breakerPos);
    if (s.breaker > 0.05 && Math.random() < dt * 3) this.noise({ type: 'highpass', freq: 3000 + Math.random() * 3000, gain: 0.05 * s.breaker, dur: 0.03, pos: s.breakerPos });
    this.ghostGain.gain.setTargetAtTime((s.ghost || 0) * 0.35, now, 0.3);
    if (s.ghostPos) this.placeNode(this.ghostPanner, s.ghostPos);
    this.updateSong(s.song || {});
    if (s.ride || this.rideG) this.rideHum(Boolean(s.ride), dt); // (the elevator, on the way up)
    if (this.level === 'warehouse') this.warehouseTicks(dt);
    else if (this.mapTick !== undefined ? this.mapTick : (this.mapTick = (mapOf(this.level) && mapOf(this.level).sound && mapOf(this.level).sound.tick) || null)) this.mapTick(this, dt); // (a new map's now-and-then noises)
    // your heart, and your breathing
    const fear = s.fear || 0;
    if (fear > 0.12 && now >= this.nextBeat) {
      const bpm = 62 + fear * 92;
      this.nextBeat = now + 60 / bpm;
      const gg = 0.18 + fear * 0.6;
      this.tone({ freq: 58, toFreq: 40, gain: gg, dur: 0.16, attack: 0.008 });
      this.tone({ freq: 52, toFreq: 36, gain: gg * 0.7, dur: 0.18, attack: 0.008, delay: 0.17 });
    }
    if (s.breath > 0.15 && now >= this.nextBreath) {
      const len = 1.1 - s.breath * 0.45;
      this.nextBreath = now + len * 2.1;
      this.noise({ buf: 'pink', freq: 900, toFreq: 1400, Q: 0.7, gain: 0.05 + s.breath * 0.12, dur: len, attack: len * 0.6 });
      this.noise({ buf: 'pink', freq: 1300, toFreq: 700, Q: 0.7, gain: 0.04 + s.breath * 0.1, dur: len * 1.1, attack: 0.05, delay: len * 1.05 });
    }
  }

  // ------------------------------------------------------------ one-shots
  /**
   * A footstep on whatever the floor is (surface: 'carpet', 'concrete', 'stone'): Level 0's damp carpet, Level 5's
   * thick hotel carpet (hardly a sound), wet concrete (a splash in the puddles), the ballroom's marble.
   */
  step(pos, weight = 0.5, damp = 0.3, muffle = 0, surface = 'carpet') {
    if (surface === 'carpet') { this.carpet(pos, this.level === 'level5' ? weight * 0.55 : weight, this.level === 'level5' ? 0 : damp, muffle); return; }
    this.footstep(surface === 'stone' ? 'stone' : 'concrete', pos, weight * (surface === 'stone' ? 0.9 : 0.75), muffle);
    if (damp > 0.3 && Math.random() < 0.35 + damp * 0.6) {
      const v = 0.08 + weight * 0.22;
      this.noise({ buf: 'white', type: 'bandpass', freq: 1300 + Math.random() * 900, Q: 1.4, gain: v * 0.5 * damp, dur: 0.1, delay: 0.02, pos, muffle });
      this.tone({ freq: 900 + Math.random() * 500, toFreq: 500, gain: v * 0.05 * damp, dur: 0.06, delay: 0.03, pos, muffle });
    }
  }

  // ---------------------------------------------------------- the levels'
  /** A drop of water hitting the floor (a plink, a tiny splash). */
  drip(pos, muffle = 0) {
    const f = 1300 + Math.random() * 1400;
    this.tone({ freq: f, toFreq: f * 0.55, gain: 0.05, dur: 0.1, attack: 0.002, pos, ref: 2.5, muffle });
    this.noise({ type: 'bandpass', freq: 3500, Q: 2, gain: 0.03, dur: 0.03, pos, ref: 2.5, muffle });
  }

  /** Steam escaping a joint: a pop, then a hiss (secs). */
  steam(pos, secs = 1.5, muffle = 0) {
    this.noise({ type: 'bandpass', freq: 900, Q: 2, gain: 0.2, dur: 0.06, pos, ref: 3, muffle });
    this.noise({ buf: 'white', type: 'highpass', freq: 2600, gain: 0.32, dur: secs, attack: 0.08, pos, ref: 3, muffle });
    this.noise({ buf: 'white', type: 'bandpass', freq: 5200, Q: 0.7, gain: 0.18, dur: secs * 0.9, attack: 0.1, pos, ref: 3, muffle });
  }

  /** Someone coughing (a sewer vent's gas got them): two or three dry, rough bursts. */
  cough(pos = null, muffle = 0) {
    const n = 2 + Math.floor(Math.random() * 2);
    for (let k = 0; k < n; k++) {
      const d = k * (0.26 + Math.random() * 0.08); const f = 420 + Math.random() * 160;
      this.noise({ buf: 'pink', type: 'bandpass', freq: f, Q: 1.3, gain: 0.5, dur: 0.16, attack: 0.008, delay: d, pos, ref: 3, muffle });
      this.noise({ buf: 'white', type: 'bandpass', freq: 1900, Q: 0.9, gain: 0.12, dur: 0.1, attack: 0.005, delay: d, pos, ref: 3, muffle });
      this.tone({ type: 'sawtooth', freq: 140 + Math.random() * 40, toFreq: 110, gain: 0.05, dur: 0.12, delay: d + 0.01, pos, ref: 3, muffle });
    }
  }

  /** Something heavy knocking in the pipes, somewhere: a metal clang that rings on. */
  clang(pos, muffle = 0) {
    const k = 0.75 + Math.random() * 0.6;
    for (const [f, g, d] of [[143, 0.09, 1.8], [352, 0.06, 1.3], [701, 0.035, 0.9], [1171, 0.02, 0.6], [1730, 0.012, 0.4]]) this.tone({ freq: f * k, gain: g, dur: d, attack: 0.002, pos, ref: 6, muffle });
    this.noise({ buf: 'pink', type: 'bandpass', freq: 1200, Q: 1, gain: 0.25, dur: 0.05, pos, ref: 6, muffle });
  }

  /** A deep groan through the structure, far off. */
  groan(pos, muffle = 0) {
    this.tone({ type: 'sawtooth', freq: 48, toFreq: 41, gain: 0.08, dur: 2.2, attack: 0.6, vib: 2, vibRate: 4, pos, ref: 8, muffle: Math.max(muffle, 0.5) });
    this.noise({ buf: 'brown', type: 'lowpass', freq: 130, gain: 0.5, dur: 2, attack: 0.7, pos, ref: 8, muffle });
  }

  /** An outlet or a box sparking: crackles and a buzz. */
  zap(pos, muffle = 0) {
    for (let k = 0; k < 6; k++) this.noise({ buf: 'white', type: 'highpass', freq: 2800 + Math.random() * 4000, gain: 0.12 + Math.random() * 0.18, dur: 0.01 + Math.random() * 0.03, delay: Math.random() * 0.18, pos, ref: 3, muffle });
    this.tone({ type: 'sawtooth', freq: 60, toFreq: 130, gain: 0.07, dur: 0.15, pos, ref: 3, muffle });
  }

  /** Someone whispering, close behind you (there's nobody there). */
  whisper(pos) {
    let t = 0;
    const n = 8 + Math.floor(Math.random() * 8);
    for (let k = 0; k < n; k++) {
      const d = 0.07 + Math.random() * 0.14;
      this.noise({ buf: 'white', type: 'bandpass', freq: 1500 + Math.random() * 2600, Q: 3 + Math.random() * 5, gain: 0.05 + Math.random() * 0.05, dur: d, attack: d * 0.4, delay: t, pos, ref: 1.5 });
      t += d * (0.7 + Math.random() * 0.8) + (Math.random() < 0.15 ? 0.25 : 0);
    }
    this.noise({ buf: 'pink', type: 'lowpass', freq: 900, gain: 0.04, dur: t, attack: t * 0.3, pos, ref: 1.5 });
  }

  /** A door creaking open, slowly. */
  creak(pos, muffle = 0, secs = 1.1) {
    this.tone({ type: 'sawtooth', freq: 150 + Math.random() * 60, toFreq: 260 + Math.random() * 120, gain: 0.05, dur: secs, attack: 0.15, vib: 28, vibRate: 17 + Math.random() * 8, pos, ref: 4, muffle });
    this.noise({ buf: 'pink', type: 'bandpass', freq: 700, toFreq: 1100, Q: 4, gain: 0.08, dur: secs, attack: 0.2, pos, ref: 4, muffle });
  }

  /** A party, somewhere through the walls: voices you can't make out, a laugh, a glass. */
  chatter(pos, muffle = 0.8) {
    for (let k = 0; k < 12; k++) {
      const f = 450 + Math.random() * 900;
      this.noise({ buf: 'pink', type: 'bandpass', freq: f, toFreq: f * (0.8 + Math.random() * 0.5), Q: 5, gain: 0.05, dur: 0.12 + Math.random() * 0.25, attack: 0.04, delay: Math.random() * 2.4, pos, ref: 5, muffle });
    }
    if (Math.random() < 0.6) { const t0 = 0.8 + Math.random(); for (let k = 0; k < 5; k++) this.noise({ buf: 'pink', type: 'bandpass', freq: 820 - k * 30, Q: 6, gain: 0.06, dur: 0.09, attack: 0.02, delay: t0 + k * 0.16, pos, ref: 5, muffle }); }
    if (Math.random() < 0.4) this.tone({ freq: 2600 + Math.random() * 600, gain: 0.015, dur: 0.5, delay: Math.random() * 2, pos, ref: 5, muffle });
  }

  /** A stretch of the level's lights going out (Level 1's Flickering), or a surge first (Level 3). */
  powerDown(pos, surge = false, muffle = 0) {
    if (surge) {
      this.tone({ type: 'sawtooth', freq: 120, toFreq: 380, gain: 0.07, dur: 1.1, attack: 0.3, pos, ref: 7, muffle });
      for (let k = 0; k < 10; k++) this.noise({ buf: 'white', type: 'highpass', freq: 3000 + Math.random() * 4000, gain: 0.15, dur: 0.02, delay: 0.5 + Math.random() * 0.7, pos, ref: 7, muffle });
      this.noise({ buf: 'brown', type: 'lowpass', freq: 240, gain: 0.8, dur: 0.4, delay: 1.15, pos, ref: 7, muffle }); // (the bang)
    }
    this.flicker(pos);
    this.tone({ type: 'sawtooth', freq: 100, toFreq: 28, gain: 0.1, dur: 1.4, delay: surge ? 1.2 : 1.0, pos, ref: 8, muffle });
  }

  /** Footsteps on old, wet carpet: a soft thud and, where it's wettest, a squelch. */
  carpet(pos, weight = 0.5, damp = 0.3, muffle = 0) {
    const v = 0.08 + weight * 0.22;
    this.noise({ buf: 'pink', type: 'lowpass', freq: 360, gain: v * 0.8, dur: 0.11, pos, muffle });
    if (damp > 0.25 && Math.random() < 0.3 + damp * 0.6) {
      this.noise({ buf: 'pink', type: 'bandpass', freq: 1700 + Math.random() * 900, Q: 3, gain: v * 0.35 * damp, dur: 0.07, delay: 0.035, pos, muffle });
      this.tone({ freq: 600 + Math.random() * 300, toFreq: 300, gain: v * 0.06 * damp, dur: 0.05, delay: 0.04, pos, muffle });
    }
  }

  /**
   * A shot, by gun (pos: null = yours). Each has its own voice: the carbine's crack and zip, the pistol's muffled
   * thup, the magnum's boom, the shotgun's blast (and its pump), the rifle's snap, the minigun's buzz, the sniper's
   * crack, snap and rolling echo (and its bolt).
   */
  /** A grenade's pin out and the throw (a ping, a whoosh). */
  nadeThrow(pos = null, muffle = 0) {
    const o = pos ? { pos, ref: 4, muffle } : {};
    this.tone({ freq: 2600, toFreq: 2200, gain: 0.12, dur: 0.12, attack: 0.002, ...o });
    this.noise({ buf: 'pink', type: 'bandpass', freq: 700, Q: 0.8, gain: 0.3, dur: 0.25, attack: 0.04, delay: 0.12, ...o });
  }

  /** A smoke grenade going off: a long hiss. */
  smokeHiss(pos = null, muffle = 0) {
    const o = pos ? { pos, ref: 6, muffle } : {};
    this.noise({ buf: 'white', type: 'highpass', freq: 2500, gain: 0.45, dur: 2.6, attack: 0.05, ...o });
    this.noise({ buf: 'pink', type: 'lowpass', freq: 600, gain: 0.3, dur: 1.2, attack: 0.02, ...o });
  }

  gunshot(pos = null, muffle = 0, gun = 'carbine') {
    const o = pos ? { pos, ref: 5, muffle } : {};
    switch (gun) {
      // ---- the secondaries (engine/guns.js sec): an unsuppressed 9 mm crack, a buzzing machine pistol, a short fat
      // revolver boom, a sawn-off's double-wide blast with no rack after it
      case 'sidearm':
        this.noise({ buf: 'white', type: 'highpass', freq: 1800, gain: 0.85, dur: 0.05, attack: 0.001, ...o });
        this.noise({ buf: 'brown', type: 'lowpass', freq: 500, gain: 0.9, dur: 0.18, attack: 0.001, ...o });
        this.noise({ type: 'bandpass', freq: 3200, Q: 4, gain: 0.2, dur: 0.03, delay: 0.04, ...o }); // the slide
        return;
      case 'mpistol':
        this.noise({ buf: 'white', type: 'bandpass', freq: 1600, Q: 1, gain: 0.7, dur: 0.04, attack: 0.001, ...o });
        this.noise({ buf: 'brown', type: 'lowpass', freq: 380, gain: 0.6, dur: 0.1, attack: 0.001, ...o });
        return;
      case 'handcannon':
        this.noise({ buf: 'white', type: 'highpass', freq: 1200, gain: 1.3, dur: 0.06, attack: 0.001, ...o });
        this.noise({ buf: 'brown', type: 'lowpass', freq: 260, gain: 1.8, dur: 0.38, attack: 0.001, ...o });
        this.tone({ freq: 80, toFreq: 30, gain: 0.9, dur: 0.3, attack: 0.001, ...o });
        for (const [d, k] of [[0.08, 0.35], [0.18, 0.2], [0.32, 0.1]]) this.noise({ buf: 'pink', type: 'bandpass', freq: 750, Q: 0.6, gain: 0.55 * k, dur: 0.2, delay: d, ...o });
        return;
      case 'stubby':
        this.noise({ buf: 'white', type: 'highpass', freq: 700, gain: 1.6, dur: 0.12, attack: 0.001, ...o });
        this.noise({ buf: 'brown', type: 'lowpass', freq: 220, gain: 2.6, dur: 0.55, attack: 0.001, ...o });
        this.tone({ freq: 65, toFreq: 24, gain: 1.3, dur: 0.4, attack: 0.001, ...o });
        for (const [d, k] of [[0.1, 0.4], [0.24, 0.2]]) this.noise({ buf: 'pink', type: 'bandpass', freq: 650, Q: 0.6, gain: 0.7 * k, dur: 0.25, delay: d, ...o });
        return;
      case 'pistol':
        this.noise({ buf: 'pink', type: 'lowpass', freq: 900, gain: 0.55, dur: 0.07, attack: 0.001, ...o });
        this.noise({ buf: 'white', type: 'bandpass', freq: 2400, Q: 1.5, gain: 0.25, dur: 0.04, attack: 0.001, ...o });
        this.noise({ type: 'bandpass', freq: 3400, Q: 4, gain: 0.18, dur: 0.03, delay: 0.035, ...o }); // the slide
        return;
      case 'revolver':
        this.noise({ buf: 'white', type: 'highpass', freq: 1400, gain: 1.4, dur: 0.07, attack: 0.001, ...o });
        this.noise({ buf: 'brown', type: 'lowpass', freq: 300, gain: 2.0, dur: 0.5, attack: 0.001, ...o });
        this.tone({ freq: 90, toFreq: 32, gain: 1.0, dur: 0.4, attack: 0.001, ...o });
        for (const [d, k] of [[0.09, 0.4], [0.2, 0.25], [0.36, 0.14], [0.55, 0.07]]) this.noise({ buf: 'pink', type: 'bandpass', freq: 800, Q: 0.6, gain: 0.6 * k, dur: 0.22, attack: 0.002, delay: d, ...o });
        return;
      case 'shotgun':
        this.noise({ buf: 'white', type: 'highpass', freq: 900, gain: 1.4, dur: 0.1, attack: 0.001, ...o });
        this.noise({ buf: 'brown', type: 'lowpass', freq: 260, gain: 2.4, dur: 0.6, attack: 0.001, ...o });
        this.tone({ freq: 75, toFreq: 28, gain: 1.2, dur: 0.45, attack: 0.001, ...o });
        for (const [d, k] of [[0.1, 0.45], [0.22, 0.25], [0.4, 0.12]]) this.noise({ buf: 'pink', type: 'bandpass', freq: 700, Q: 0.6, gain: 0.7 * k, dur: 0.25, delay: d, ...o });
        // rack-rack
        this.noise({ type: 'bandpass', freq: 1500, Q: 2.5, gain: 0.45, dur: 0.07, delay: 0.2, ...o });
        this.noise({ buf: 'pink', type: 'bandpass', freq: 900, Q: 2, gain: 0.4, dur: 0.08, delay: 0.42, ...o });
        return;
      case 'rifle':
        this.noise({ buf: 'white', type: 'highpass', freq: 2000, gain: 0.95, dur: 0.045, attack: 0.001, ...o });
        this.noise({ buf: 'white', type: 'bandpass', freq: 1000, Q: 0.9, gain: 0.7, dur: 0.09, attack: 0.001, ...o });
        this.noise({ buf: 'brown', type: 'lowpass', freq: 420, gain: 1.0, dur: 0.18, attack: 0.001, ...o });
        this.noise({ buf: 'pink', type: 'bandpass', freq: 1100, Q: 0.7, gain: 0.22, dur: 0.14, delay: 0.06, ...o });
        return;
      case 'minigun':
        this.noise({ buf: 'white', type: 'bandpass', freq: 1700, Q: 0.8, gain: 0.7, dur: 0.035, attack: 0.001, ...o });
        this.noise({ buf: 'brown', type: 'lowpass', freq: 500, gain: 0.6, dur: 0.06, attack: 0.001, ...o });
        return;
      case 'sniper':
        this.noise({ buf: 'white', type: 'highpass', freq: 2500, gain: 1.6, dur: 0.05, attack: 0.001, ...o }); // the crack
        this.noise({ buf: 'white', type: 'bandpass', freq: 700, Q: 0.7, gain: 1.2, dur: 0.16, attack: 0.001, ...o });
        this.noise({ buf: 'brown', type: 'lowpass', freq: 240, gain: 2.4, dur: 0.9, attack: 0.001, ...o });
        this.tone({ freq: 70, toFreq: 26, gain: 1.2, dur: 0.7, attack: 0.001, ...o });
        for (const [d, k] of [[0.12, 0.5], [0.3, 0.32], [0.55, 0.2], [0.85, 0.12], [1.2, 0.06]]) this.noise({ buf: 'pink', type: 'bandpass', freq: 600, toFreq: 300, Q: 0.6, gain: 0.8 * k, dur: 0.35, delay: d, ...o });
        // the bolt: up, back, forward, down
        for (const [d, f] of [[0.55, 2600], [0.68, 1500], [0.95, 1800], [1.08, 3000]]) this.noise({ type: 'bandpass', freq: f, Q: 4, gain: 0.32, dur: 0.05, delay: d, ...o });
        return;
      case 'rpg':
        this.noise({ buf: 'brown', type: 'lowpass', freq: 320, gain: 2.6, dur: 0.7, attack: 0.001, ...o }); // the whump
        this.tone({ freq: 62, toFreq: 24, gain: 1.3, dur: 0.55, attack: 0.001, ...o });
        this.noise({ buf: 'white', type: 'bandpass', freq: 2600, toFreq: 800, Q: 0.7, gain: 0.9, dur: 1.0, attack: 0.01, ...o }); // the motor's hiss going away
        return;
      default:
    }
    this.noise({ buf: 'white', type: 'highpass', freq: 1800, gain: 1.15, dur: 0.06, attack: 0.001, ...o });
    this.noise({ buf: 'white', type: 'bandpass', freq: 900, Q: 0.8, gain: 0.9, dur: 0.12, attack: 0.001, ...o });
    this.noise({ buf: 'brown', type: 'lowpass', freq: 380, gain: 1.4, dur: 0.3, attack: 0.001, ...o });
    this.tone({ freq: 110, toFreq: 40, gain: 0.7, dur: 0.22, attack: 0.001, ...o });
    for (const [d, k] of [[0.07, 0.32], [0.15, 0.18], [0.27, 0.09]]) {
      this.noise({ buf: 'pink', type: 'bandpass', freq: 1100, Q: 0.7, gain: 0.5 * k, dur: 0.16, attack: 0.002, delay: d, ...o });
    }
    // and the laser carbine's little electric zip
    this.tone({ type: 'square', freq: 2600, toFreq: 900, gain: 0.03, dur: 0.06, delay: 0.005, ...o });
  }

  /** The rocket launcher's trigger pulled: a click, and the motor winding up (it goes half a second later). */
  rpgWind(pos = null, muffle = 0) {
    const o = pos ? { pos, ref: 4, muffle } : {};
    this.noise({ type: 'bandpass', freq: 2400, Q: 4, gain: 0.3, dur: 0.04, ...o });
    this.tone({ type: 'sawtooth', freq: 220, toFreq: 1300, gain: 0.035, dur: 0.48, attack: 0.05, ...o });
    this.noise({ buf: 'white', type: 'bandpass', freq: 1200, toFreq: 3000, Q: 1.2, gain: 0.12, dur: 0.45, attack: 0.2, ...o });
  }

  /** The quick melee: the swing (and, if it lands, the thud). pos: null = yours. */
  punch(pos = null, hit = true, muffle = 0) {
    const o = pos ? { pos, ref: 4, muffle } : {};
    this.noise({ buf: 'pink', type: 'bandpass', freq: 1500, toFreq: 500, Q: 0.8, gain: 0.22, dur: 0.12, attack: 0.02, ...o });
    if (!hit) return;
    this.noise({ buf: 'brown', type: 'lowpass', freq: 400, gain: 1.5, dur: 0.16, attack: 0.001, delay: 0.08, ...o });
    this.tone({ freq: 130, toFreq: 48, gain: 0.6, dur: 0.13, attack: 0.001, delay: 0.08, ...o });
  }

  dryFire() { this.noise({ type: 'bandpass', freq: 2600, Q: 4, gain: 0.25, dur: 0.03 }); this.tone({ type: 'square', freq: 900, gain: 0.03, dur: 0.03 }); }

  /** Reloading, by gun: a shell pushed in, a bolt worked, a speedloader, a belt, a magazine. */
  reloadGun(gun, pos = null) {
    const o = pos ? { pos, ref: 4 } : {};
    switch (gun) {
      case 'shotgun': // one shell
        this.noise({ type: 'bandpass', freq: 1900, Q: 3, gain: 0.3, dur: 0.05, delay: 0.25, ...o });
        this.noise({ buf: 'pink', type: 'bandpass', freq: 800, Q: 2, gain: 0.25, dur: 0.06, delay: 0.32, ...o });
        return;
      case 'sniper':
        for (const [d, f] of [[0.1, 2600], [0.3, 1500], [0.9, 1900], [1.2, 1800], [1.35, 3000]]) this.noise({ type: 'bandpass', freq: f, Q: 4, gain: 0.32, dur: 0.05, delay: d, ...o });
        return;
      case 'revolver':
        this.noise({ type: 'bandpass', freq: 2200, Q: 3, gain: 0.3, dur: 0.05, delay: 0.15, ...o });
        for (let k = 0; k < 6; k++) this.noise({ type: 'bandpass', freq: 3400 + Math.random() * 800, Q: 5, gain: 0.12, dur: 0.03, delay: 0.5 + k * 0.05, ...o }); // brass on the floor
        this.noise({ type: 'bandpass', freq: 1600, Q: 3, gain: 0.35, dur: 0.06, delay: 1.7, ...o });
        this.noise({ type: 'bandpass', freq: 2600, Q: 4, gain: 0.35, dur: 0.05, delay: 2.4, ...o });
        return;
      case 'minigun':
        for (let k = 0; k < 8; k++) this.noise({ type: 'bandpass', freq: 1200 + k * 120, Q: 3, gain: 0.2, dur: 0.06, delay: 0.6 + k * 0.32, ...o });
        this.noise({ buf: 'pink', type: 'lowpass', freq: 600, gain: 0.35, dur: 0.2, delay: 4.2, ...o });
        return;
      case 'rpg': // a rocket slid into the tube, locked
        this.noise({ buf: 'pink', type: 'bandpass', freq: 700, toFreq: 400, Q: 1.5, gain: 0.3, dur: 0.5, attack: 0.1, delay: 0.4, ...o });
        this.noise({ type: 'bandpass', freq: 1700, Q: 3, gain: 0.35, dur: 0.06, delay: 1.6, ...o });
        this.noise({ type: 'bandpass', freq: 2800, Q: 4, gain: 0.32, dur: 0.05, delay: 2.2, ...o });
        return;
      case 'pistol':
        this.noise({ type: 'bandpass', freq: 1800, Q: 3, gain: 0.28, dur: 0.05, delay: 0.1, ...o });
        this.noise({ type: 'bandpass', freq: 1300, Q: 3, gain: 0.3, dur: 0.05, delay: 0.75, ...o });
        this.noise({ type: 'bandpass', freq: 2800, Q: 4, gain: 0.32, dur: 0.05, delay: 1.1, ...o });
        return;
      default: this.reload();
    }
  }

  // ------------------------------------------------------------ the flamethrower (pos: null = yours; else theirs)
  /** The trigger: the gas catching off the pilot light, a "whoomp". */
  flameIgnite(pos = null, muffle = 0) {
    const o = pos ? { pos, ref: 4, muffle } : {};
    this.noise({ type: 'bandpass', freq: 2400, Q: 3, gain: 0.18, dur: 0.03, ...o }); // (the valve)
    this.noise({ buf: 'brown', type: 'lowpass', freq: 260, toFreq: 520, gain: 2.0, dur: 0.45, attack: 0.03, delay: 0.03, ...o }); // the whoomp
    this.tone({ freq: 55, toFreq: 90, gain: 0.7, dur: 0.35, attack: 0.02, delay: 0.03, ...o });
    this.noise({ buf: 'pink', type: 'bandpass', freq: 600, toFreq: 1800, Q: 0.7, gain: 0.5, dur: 0.4, attack: 0.05, delay: 0.04, ...o }); // the rush
  }

  /**
   * The roar while it's going, a loop: { set(pos, k, muffle) each frame (k: 0…1 how loud), stop() }. Brown noise for the
   * body of it, a pink rush, and a fluttering crackle on top. Fun mode: a party blower's squeaky raspberry instead.
   */
  flameLoop(pos = null) {
    if (!this.ctx) return null;
    const c = this.ctx; const t = c.currentTime;
    const out = c.createGain(); out.gain.value = 0;
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 18000;
    out.connect(lp);
    let pan = null;
    if (pos) { pan = this.panner(pos); pan.refDistance = 4; lp.connect(pan).connect(this.master); } else lp.connect(this.master);
    const srcs = [];
    const chain = (src, type, freq, Q, gain) => { const f = c.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = Q; const g = c.createGain(); g.gain.value = gain; src.connect(f).connect(g).connect(out); srcs.push(src); return g; };
    if (this.funOn) {
      const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = 560;
      const lfo = c.createOscillator(); lfo.frequency.value = 26; const lg = c.createGain(); lg.gain.value = 70; lfo.connect(lg).connect(o.frequency);
      chain(o, 'bandpass', 1000, 2.2, 0.07); lfo.start(t); o.start(t); srcs.push(lfo);
    } else {
      chain(this.loop(this.brown), 'lowpass', 380, 0.7, 1.1);
      chain(this.loop(this.pink), 'bandpass', 950, 0.55, 0.42);
      const crk = chain(this.loop(this.white), 'bandpass', 3400, 1.6, 0.05);
      const lfo = c.createOscillator(); lfo.type = 'square'; lfo.frequency.value = 13; const lg = c.createGain(); lg.gain.value = 0.035; lfo.connect(lg).connect(crk.gain); lfo.start(t); srcs.push(lfo);
    }
    out.gain.setTargetAtTime(pos ? 1 : 0.8, t, 0.06);
    const self = this;
    return {
      set(p, k = 1, muffle = 0) {
        const n = c.currentTime;
        if (pan && p) self.placeNode(pan, p);
        out.gain.setTargetAtTime((pos ? 1 : 0.8) * k, n, 0.08);
        lp.frequency.setTargetAtTime(18000 - 17000 * Math.min(1, muffle), n, 0.1);
      },
      stop() {
        out.gain.setTargetAtTime(0, c.currentTime, 0.1);
        setTimeout(() => { for (const s of srcs) { try { s.stop(); } catch { /* (gone) */ } } try { out.disconnect(); } catch { /* (gone) */ } }, 900);
      },
    };
  }

  /** Letting go: the stream breaking off, a few pops and a sputter, the gas hissing away. */
  flameSputter(pos = null, muffle = 0) {
    const o = pos ? { pos, ref: 4, muffle } : {};
    this.noise({ buf: 'brown', type: 'lowpass', freq: 500, toFreq: 150, gain: 0.9, dur: 0.35, ...o });
    for (let k = 0; k < 4; k++) this.noise({ buf: 'pink', type: 'bandpass', freq: 500 + Math.random() * 500, Q: 1.5, gain: 0.35, dur: 0.06, delay: 0.05 + k * 0.07 + Math.random() * 0.03, ...o });
    this.noise({ buf: 'white', type: 'highpass', freq: 3500, gain: 0.07, dur: 0.6, attack: 0.08, delay: 0.1, ...o });
  }

  /** Empty: the trigger clicks and the last of the gas hisses out of the nozzle. */
  flameDry(pos = null, muffle = 0) {
    const o = pos ? { pos, ref: 3, muffle } : {};
    this.noise({ type: 'bandpass', freq: 2600, Q: 4, gain: 0.28, dur: 0.03, ...o });
    this.noise({ buf: 'white', type: 'highpass', freq: 2800, gain: 0.12, dur: 0.7, attack: 0.04, delay: 0.04, ...o });
  }

  /** Holding it: the pilot light's gentle hiss (yours only; on while it's in your hands). */
  flameIdle(on) {
    if (!this.ctx) return;
    const c = this.ctx;
    if (!this.idleFlameG) {
      if (!on) return; // (made the first time it's wanted)
      const s = this.loop(this.white);
      const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 5200; f.Q.value = 0.8;
      this.idleFlameG = c.createGain(); this.idleFlameG.gain.value = 0;
      s.connect(f).connect(this.idleFlameG).connect(this.master);
    }
    this.idleFlameG.gain.setTargetAtTime(on && !this.funOn ? 0.012 : 0, c.currentTime, 0.3);
  }

  // ------------------------------------------------------------ the Accelerator (pos: null = yours; else theirs)
  /**
   * The wind-up: a whine climbing for ms, with a growing hum under it. { set(pos, muffle) each frame, stop(): it winds down
   * (cancelled) or just ends (the beam takes over) }.
   */
  accelWind(ms, pos = null) {
    if (!this.ctx) return null;
    const c = this.ctx; const t = c.currentTime; const secs = Math.max(0.4, ms / 1000);
    const out = c.createGain(); out.gain.value = 0;
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 18000;
    out.connect(lp);
    let pan = null;
    if (pos) { pan = this.panner(pos); pan.refDistance = 4; lp.connect(pan).connect(this.master); } else lp.connect(this.master);
    const whine = c.createOscillator(); whine.type = 'sawtooth'; whine.frequency.setValueAtTime(120, t); whine.frequency.exponentialRampToValueAtTime(1500, t + secs);
    const wf = c.createBiquadFilter(); wf.type = 'bandpass'; wf.frequency.setValueAtTime(400, t); wf.frequency.exponentialRampToValueAtTime(3200, t + secs); wf.Q.value = 3;
    const wg = c.createGain(); wg.gain.setValueAtTime(0.02, t); wg.gain.linearRampToValueAtTime(0.16, t + secs);
    whine.connect(wf).connect(wg).connect(out);
    const hum = c.createOscillator(); hum.type = 'square'; hum.frequency.setValueAtTime(48, t); hum.frequency.exponentialRampToValueAtTime(190, t + secs);
    const hf = c.createBiquadFilter(); hf.type = 'lowpass'; hf.frequency.value = 500;
    const hg = c.createGain(); hg.gain.setValueAtTime(0.01, t); hg.gain.linearRampToValueAtTime(0.1, t + secs);
    hum.connect(hf).connect(hg).connect(out);
    const hiss = this.loop(this.white); const sf = c.createBiquadFilter(); sf.type = 'highpass'; sf.frequency.setValueAtTime(2500, t); sf.frequency.exponentialRampToValueAtTime(7000, t + secs);
    const sg = c.createGain(); sg.gain.setValueAtTime(0.0, t); sg.gain.linearRampToValueAtTime(0.05, t + secs);
    hiss.connect(sf).connect(sg).connect(out);
    whine.start(t); hum.start(t);
    out.gain.setTargetAtTime(pos ? 1 : 0.85, t, 0.05);
    const self = this;
    return {
      set(p, muffle = 0) { const n = c.currentTime; if (pan && p) self.placeNode(pan, p); lp.frequency.setTargetAtTime(18000 - 17000 * Math.min(1, muffle), n, 0.1); },
      stop(fast = false) {
        const n = c.currentTime;
        out.gain.setTargetAtTime(0, n, fast ? 0.03 : 0.25);
        setTimeout(() => { for (const s of [whine, hum]) { try { s.stop(); } catch { /* (gone) */ } } try { hiss.stop(); } catch { /* (gone) */ } try { out.disconnect(); } catch { /* (gone) */ } }, fast ? 300 : 1400);
      },
    };
  }

  /** The beam breaking out: a crack of plasma and a deep thump. */
  accelFire(pos = null, muffle = 0) {
    const o = pos ? { pos, ref: 5, muffle } : {};
    this.noise({ buf: 'white', type: 'highpass', freq: 2600, gain: 0.5, dur: 0.08, attack: 0.001, ...o });
    this.tone({ type: 'sawtooth', freq: 1500, toFreq: 180, gain: 0.16, dur: 0.3, attack: 0.002, ...o });
    this.tone({ freq: 70, toFreq: 32, gain: 0.9, dur: 0.4, attack: 0.002, ...o });
    this.noise({ buf: 'brown', type: 'lowpass', freq: 500, gain: 1.2, dur: 0.35, attack: 0.002, ...o });
  }

  /** The beam while it's going, a loop: { set(pos, k, muffle) each frame, stop() }: a steady throbbing hum, a bright buzz and crackle. */
  accelBeam(pos = null) {
    if (!this.ctx) return null;
    const c = this.ctx; const t = c.currentTime;
    const out = c.createGain(); out.gain.value = 0;
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 18000;
    out.connect(lp);
    let pan = null;
    if (pos) { pan = this.panner(pos); pan.refDistance = 5; lp.connect(pan).connect(this.master); } else lp.connect(this.master);
    const srcs = [];
    const osc = (type, freq, gain, filt) => { const o = c.createOscillator(); o.type = type; o.frequency.value = freq; const f = c.createBiquadFilter(); f.type = filt[0]; f.frequency.value = filt[1]; f.Q.value = filt[2] || 0.7; const g = c.createGain(); g.gain.value = gain; o.connect(f).connect(g).connect(out); o.start(t); srcs.push(o); return o; };
    osc('sawtooth', 96, 0.2, ['lowpass', 700]);
    osc('square', 192.7, 0.07, ['bandpass', 900, 1.2]);
    const lfo = c.createOscillator(); lfo.frequency.value = 7; const lg = c.createGain(); lg.gain.value = 0.06; const th = c.createGain(); th.gain.value = 0.25; lfo.connect(lg).connect(th.gain); lfo.start(t); srcs.push(lfo);
    const src = this.loop(this.pink); const nf = c.createBiquadFilter(); nf.type = 'bandpass'; nf.frequency.value = 2200; nf.Q.value = 1.4; src.connect(nf).connect(th).connect(out); srcs.push(src);
    const crk = this.loop(this.white); const cf = c.createBiquadFilter(); cf.type = 'highpass'; cf.frequency.value = 5200; const cg = c.createGain(); cg.gain.value = 0.04; crk.connect(cf).connect(cg).connect(out); srcs.push(crk);
    const lfo2 = c.createOscillator(); lfo2.type = 'square'; lfo2.frequency.value = 23; const l2 = c.createGain(); l2.gain.value = 0.035; lfo2.connect(l2).connect(cg.gain); lfo2.start(t); srcs.push(lfo2);
    out.gain.setTargetAtTime(pos ? 1 : 0.8, t, 0.05);
    const self = this;
    return {
      set(p, k = 1, muffle = 0) { const n = c.currentTime; if (pan && p) self.placeNode(pan, p); out.gain.setTargetAtTime((pos ? 1 : 0.8) * k, n, 0.08); lp.frequency.setTargetAtTime(18000 - 17000 * Math.min(1, muffle), n, 0.1); },
      stop() { out.gain.setTargetAtTime(0, c.currentTime, 0.12); setTimeout(() => { for (const s of srcs) { try { s.stop(); } catch { /* (gone) */ } } try { out.disconnect(); } catch { /* (gone) */ } }, 900); },
    };
  }

  /** The beam cutting out: a falling whine and a hiss of vented plasma. */
  accelDown(pos = null, muffle = 0) {
    const o = pos ? { pos, ref: 5, muffle } : {};
    this.tone({ type: 'sawtooth', freq: 900, toFreq: 70, gain: 0.12, dur: 0.7, attack: 0.01, ...o });
    this.noise({ buf: 'white', type: 'highpass', freq: 3000, gain: 0.14, dur: 0.8, attack: 0.02, ...o });
    this.noise({ buf: 'brown', type: 'lowpass', freq: 300, toFreq: 120, gain: 0.8, dur: 0.5, ...o });
  }

  /** The cooldown's over: ready. A soft rising chime. */
  accelReady() {
    this.tone({ freq: 660, gain: 0.05, dur: 0.18, attack: 0.005 });
    this.tone({ freq: 990, gain: 0.05, dur: 0.3, attack: 0.005, delay: 0.1 });
  }

  /** The minigun's motor: spinning up (on) and down. */
  spin(on) {
    if (!this.ctx) return;
    const c = this.ctx;
    if (!this.spinOsc) {
      this.spinOsc = c.createOscillator(); this.spinOsc.type = 'sawtooth'; this.spinOsc.frequency.value = 40;
      const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 900;
      this.spinGain = c.createGain(); this.spinGain.gain.value = 0;
      this.spinOsc.connect(f).connect(this.spinGain).connect(this.master);
      this.spinOsc.start();
    }
    const t = c.currentTime;
    this.spinOsc.frequency.setTargetAtTime(on ? 210 : 30, t, on ? 0.25 : 0.5);
    this.spinGain.gain.setTargetAtTime(on ? 0.05 : 0, t, on ? 0.12 : 0.45);
  }

  /** The ceiling about to give (the Crumbling): a deep groan, creaks, grit pattering down. */
  rumble(pos, secs, muffle = 0) {
    const o = { pos, ref: 7, muffle };
    this.tone({ freq: 34, toFreq: 48, gain: 0.6, dur: secs + 0.3, attack: secs * 0.4, vib: 3, vibRate: 9, ...o });
    this.noise({ buf: 'brown', type: 'lowpass', freq: 160, gain: 1.2, dur: secs + 0.2, attack: secs * 0.5, ...o });
    for (let k = 0; k < 5; k++) this.noise({ type: 'bandpass', freq: 400 + Math.random() * 600, Q: 6, gain: 0.25, dur: 0.25, delay: Math.random() * secs, ...o }); // creaks
    for (let k = 0; k < 14; k++) this.noise({ type: 'highpass', freq: 3500, gain: 0.06, dur: 0.02, delay: Math.random() * secs, ...o }); // grit
  }

  /** Walls coming down: a roar, crumbling, chunks landing. */
  collapseWalls(pos, muffle = 0) {
    const o = { pos, ref: 8, muffle };
    this.noise({ buf: 'brown', type: 'lowpass', freq: 300, gain: 2.6, dur: 1.6, attack: 0.01, ...o });
    this.tone({ freq: 55, toFreq: 26, gain: 1.2, dur: 1.3, attack: 0.01, ...o });
    this.noise({ buf: 'pink', type: 'bandpass', freq: 800, toFreq: 300, Q: 0.7, gain: 0.8, dur: 1.2, attack: 0.02, ...o });
    for (let k = 0; k < 10; k++) this.noise({ buf: 'brown', type: 'lowpass', freq: 400, gain: 0.7, dur: 0.15, delay: 0.2 + Math.random() * 1.4, ...o });
  }

  /** A supply drop crashing through the ceiling. */
  crash(pos, muffle = 0) {
    const o = { pos, ref: 7, muffle };
    this.noise({ type: 'highpass', freq: 1800, gain: 0.8, dur: 0.25, ...o }); // the tiles
    for (let k = 0; k < 6; k++) this.noise({ type: 'bandpass', freq: 2000 + Math.random() * 2000, Q: 3, gain: 0.3, dur: 0.06, delay: Math.random() * 0.4, ...o });
    this.noise({ buf: 'brown', type: 'lowpass', freq: 260, gain: 2, dur: 0.6, delay: 0.55, ...o }); // landing
    this.tone({ freq: 70, toFreq: 40, gain: 0.8, dur: 0.4, delay: 0.55, ...o });
  }

  /** The Blood Moon: his howl, long, rising, cracking at the top. */
  howl(pos, muffle = 0) {
    const o = { pos, ref: 10, muffle };
    for (const [f, g] of [[150, 0.12], [225, 0.08], [300, 0.06]]) this.tone({ type: 'sawtooth', freq: f, toFreq: f * 2.3, gain: g, dur: 2.4, attack: 0.5, vib: f * 0.05, vibRate: 6, ...o });
    this.noise({ buf: 'pink', type: 'bandpass', freq: 600, toFreq: 1800, Q: 1.2, gain: 0.6, dur: 2.4, attack: 0.6, ...o });
    this.glitch(pos, 0.6);
  }

  /** The roulette wheel: ticking, slowing (n seconds). */
  wheel(n = 3) {
    let t = 0;
    for (let k = 0; k < 26; k++) { t += 0.04 + (k / 26) ** 2 * 0.22; if (t > n) break; this.tone({ type: 'square', freq: 1800, gain: 0.03, dur: 0.02, delay: t }); }
  }

  /** It lands: a bell (and if it's the jackpot, a fanfare). */
  jackpot(big = false) {
    this.tone({ type: 'triangle', freq: 1320, gain: 0.08, dur: 0.5 });
    if (big) for (const [f, d] of [[523, 0.1], [659, 0.22], [784, 0.34], [1047, 0.46]]) this.tone({ type: 'square', freq: f, gain: 0.05, dur: 0.3, delay: d });
  }

  /** The cannon finding its target: three rising beeps. */
  orbitalLock() {
    for (let k = 0; k < 3; k++) this.tone({ type: 'square', freq: 1400 + k * 400, gain: 0.05, dur: 0.08, delay: k * 0.12 });
    this.tone({ type: 'sine', freq: 2600, toFreq: 3400, gain: 0.04, dur: 0.4, delay: 0.38 });
  }

  /** The sky opening over pos: a whine climbing for secs, a throb under it, crackling. */
  orbitalCharge(pos, secs, muffle = 0) {
    const o = { pos, ref: 9, muffle };
    this.tone({ type: 'sawtooth', freq: 120, toFreq: 1600, gain: 0.08, dur: secs, attack: secs * 0.6, ...o });
    this.tone({ type: 'sine', freq: 45, toFreq: 90, gain: 0.35, dur: secs, attack: secs * 0.5, vib: 6, vibRate: 7, ...o });
    this.noise({ buf: 'pink', type: 'bandpass', freq: 300, toFreq: 2400, Q: 0.8, gain: 0.5, dur: secs, attack: secs * 0.8, ...o });
    for (let k = 0; k < 10; k++) this.noise({ type: 'highpass', freq: 3000 + Math.random() * 4000, gain: 0.08 + Math.random() * 0.1, dur: 0.03, delay: Math.random() * secs, ...o });
  }

  /** It lands: a world-ending boom, the beams' scream, crackling, a long sizzle. */
  orbitalImpact(pos, muffle = 0) {
    const o = { pos, ref: 12, muffle };
    this.noise({ buf: 'white', type: 'highpass', freq: 1200, gain: 1.8, dur: 0.15, attack: 0.001, ...o });
    this.noise({ buf: 'brown', type: 'lowpass', freq: 380, gain: 3.2, dur: 2.2, attack: 0.002, ...o });
    this.tone({ freq: 48, toFreq: 22, gain: 1.6, dur: 2.0, attack: 0.002, ...o });
    this.tone({ type: 'sawtooth', freq: 2200, toFreq: 300, gain: 0.08, dur: 1.2, attack: 0.01, ...o });
    for (const f of [660, 990, 1320]) this.tone({ type: 'sawtooth', freq: f, toFreq: f * 0.5, gain: 0.035, dur: 1.4, attack: 0.01, vib: f * 0.03, vibRate: 40, ...o });
    for (let k = 0; k < 18; k++) this.noise({ type: 'highpass', freq: 2500 + Math.random() * 5000, gain: 0.25, dur: 0.03 + Math.random() * 0.05, delay: 0.1 + Math.random() * 1.6, ...o });
    for (let k = 0; k < 6; k++) this.noise({ buf: 'brown', type: 'lowpass', freq: 300, gain: 0.7, dur: 0.25, delay: 0.3 + Math.random() * 1.4, ...o }); // debris coming down
    this.noise({ buf: 'white', type: 'bandpass', freq: 4200, Q: 0.8, gain: 0.25, dur: 3.2, attack: 0.3, delay: 0.4, ...o });
    this.glitch(pos, 1.2);
  }

  /** Magazine out, magazine in, charging handle. */
  reload() {
    this.noise({ type: 'bandpass', freq: 1800, Q: 3, gain: 0.3, dur: 0.05, delay: 0.1 });
    this.noise({ type: 'bandpass', freq: 900, Q: 2, gain: 0.25, dur: 0.08, delay: 0.25 });
    this.noise({ type: 'bandpass', freq: 1500, Q: 3, gain: 0.4, dur: 0.05, delay: 1.05 });
    this.noise({ buf: 'pink', type: 'lowpass', freq: 700, gain: 0.3, dur: 0.07, delay: 1.1 });
    this.noise({ type: 'bandpass', freq: 2400, Q: 4, gain: 0.35, dur: 0.06, delay: 1.55 });
    this.noise({ type: 'bandpass', freq: 3200, Q: 5, gain: 0.3, dur: 0.05, delay: 1.7 });
  }

  click(pos) { this.noise({ type: 'bandpass', freq: 3200, Q: 5, gain: 0.12, dur: 0.02, pos }); }

  beep(up = true) { this.tone({ type: 'square', freq: up ? 1800 : 1200, toFreq: up ? 2400 : 900, gain: 0.025, dur: 0.06 }); }

  /** A wall of cardboard boxes dropped into place. */
  blockDown(pos) {
    this.noise({ buf: 'brown', type: 'lowpass', freq: 300, gain: 1.1, dur: 0.35, pos, ref: 3 });
    this.tone({ freq: 80, toFreq: 50, gain: 0.4, dur: 0.25, pos, ref: 3 });
    for (let i = 0; i < 4; i++) this.noise({ buf: 'pink', type: 'bandpass', freq: 700 + Math.random() * 600, Q: 1.5, gain: 0.3, dur: 0.12, delay: 0.05 + i * 0.07, pos, ref: 3 });
  }

  /** He tears through it: thumps, cardboard ripping, boxes everywhere. */
  blockTorn(pos) {
    this.noise({ buf: 'brown', type: 'lowpass', freq: 420, gain: 1.4, dur: 0.5, pos, ref: 4 });
    for (let i = 0; i < 9; i++) {
      this.noise({ buf: 'white', type: 'bandpass', freq: 1200 + Math.random() * 2600, toFreq: 600, Q: 1.2, gain: 0.45, dur: 0.12 + Math.random() * 0.2, delay: Math.random() * 0.4, pos, ref: 4 });
    }
    for (let i = 0; i < 5; i++) this.noise({ buf: 'brown', type: 'lowpass', freq: 260, gain: 0.6, dur: 0.18, delay: 0.3 + Math.random() * 0.7, pos, ref: 3 });
    this.bones(pos);
  }

  // ------------------------------------------------------- objects (objectsfx.js)
  /** Picked up: a scrape and a knock (by what it's made of). */
  objGrab(pos, mat = 'card', muffle = 0) {
    this.noise({ buf: 'pink', type: 'bandpass', freq: mat === 'metal' ? 1600 : 700, Q: 1.5, gain: 0.25, dur: 0.12, pos, muffle, ref: 3 });
    if (mat === 'metal') this.tone({ type: 'triangle', freq: 420, toFreq: 380, gain: 0.05, dur: 0.25, pos, muffle });
  }

  /** Put down, dropped, or landing from a throw (k: how hard). */
  objLand(pos, mat = 'card', muffle = 0, k = 1) {
    const g = 0.3 + 0.5 * k;
    if (mat === 'metal') { this.noise({ buf: 'white', type: 'bandpass', freq: 2400, Q: 3, gain: 0.25 * g, dur: 0.18, pos, muffle, ref: 4 }); this.tone({ type: 'triangle', freq: 310 + Math.random() * 60, toFreq: 280, gain: 0.12 * g, dur: 0.7, pos, muffle }); }
    else if (mat === 'wood') { this.noise({ buf: 'brown', type: 'lowpass', freq: 520, gain: 1.1 * g, dur: 0.2, pos, muffle, ref: 4 }); this.tone({ freq: 150, toFreq: 95, gain: 0.18 * g, dur: 0.16, pos, muffle }); }
    else if (mat === 'glass') { this.tone({ type: 'sine', freq: 1700, toFreq: 1650, gain: 0.05 * g, dur: 0.4, pos, muffle }); this.noise({ buf: 'pink', type: 'lowpass', freq: 600, gain: 0.4 * g, dur: 0.1, pos, muffle, ref: 3 }); }
    else if (mat === 'plastic') { this.noise({ buf: 'pink', type: 'bandpass', freq: 900, Q: 2, gain: 0.5 * g, dur: 0.12, pos, muffle, ref: 3 }); this.tone({ freq: 240, toFreq: 180, gain: 0.07 * g, dur: 0.1, pos, muffle }); }
    else this.noise({ buf: 'brown', type: 'lowpass', freq: 380, gain: 0.9 * g, dur: 0.18, pos, muffle, ref: 3 }); // (cardboard: a soft thump)
  }

  /** Thrown: a whoosh. */
  objThrow(pos) { this.noise({ buf: 'pink', type: 'bandpass', freq: 500, toFreq: 1400, Q: 0.9, gain: 0.3, dur: 0.3, pos, ref: 3 }); }

  /** A bullet hit it (it holds, for now). */
  objHurt(pos, mat = 'card', muffle = 0) {
    if (mat === 'metal') this.tone({ type: 'square', freq: 1800 + Math.random() * 600, toFreq: 1200, gain: 0.04, dur: 0.12, pos, muffle });
    this.noise({ buf: 'white', type: 'bandpass', freq: mat === 'wood' ? 900 : mat === 'metal' ? 3000 : 1400, Q: 2, gain: 0.35, dur: 0.07, pos, muffle, ref: 3 });
  }

  /** Broken: splintering wood, crumpling metal, cracking plastic, shattering glass, tearing cardboard. */
  objBreak(pos, mat = 'card', muffle = 0) {
    const r = Math.random;
    if (mat === 'wood') {
      this.noise({ buf: 'brown', type: 'lowpass', freq: 600, gain: 1.4, dur: 0.3, pos, muffle, ref: 4 });
      for (let i = 0; i < 6; i++) this.noise({ buf: 'white', type: 'bandpass', freq: 900 + r() * 1800, Q: 2.5, gain: 0.4, dur: 0.05 + r() * 0.08, delay: r() * 0.25, pos, muffle, ref: 4 });
    } else if (mat === 'metal') {
      this.noise({ buf: 'white', type: 'bandpass', freq: 1800, toFreq: 700, Q: 1.5, gain: 0.7, dur: 0.35, pos, muffle, ref: 5 });
      for (let i = 0; i < 3; i++) this.tone({ type: 'triangle', freq: 260 + r() * 500, toFreq: 200, gain: 0.08, dur: 0.6 + r() * 0.5, delay: r() * 0.15, pos, muffle });
      for (let i = 0; i < 4; i++) this.noise({ buf: 'white', type: 'bandpass', freq: 3000 + r() * 2000, Q: 4, gain: 0.2, dur: 0.05, delay: 0.25 + r() * 0.6, pos, muffle, ref: 4 });
    } else if (mat === 'glass') {
      this.noise({ buf: 'white', type: 'highpass', freq: 3500, gain: 0.9, dur: 0.25, pos, muffle, ref: 4 });
      for (let i = 0; i < 9; i++) this.tone({ type: 'sine', freq: 2500 + r() * 3500, gain: 0.03, dur: 0.15 + r() * 0.3, delay: r() * 0.5, pos, muffle });
    } else if (mat === 'plastic') {
      for (let i = 0; i < 3; i++) this.noise({ buf: 'pink', type: 'bandpass', freq: 1100 + r() * 900, Q: 3, gain: 0.55, dur: 0.06, delay: i * 0.05 + r() * 0.03, pos, muffle, ref: 4 });
      this.noise({ buf: 'pink', type: 'lowpass', freq: 500, gain: 0.5, dur: 0.15, delay: 0.12, pos, muffle, ref: 3 });
    } else {
      // cardboard: tearing, and the bits landing
      this.noise({ buf: 'white', type: 'bandpass', freq: 1500, toFreq: 700, Q: 1.2, gain: 0.55, dur: 0.3, pos, muffle, ref: 4 });
      for (let i = 0; i < 4; i++) this.noise({ buf: 'brown', type: 'lowpass', freq: 300, gain: 0.4, dur: 0.12, delay: 0.2 + r() * 0.5, pos, muffle, ref: 3 });
    }
  }

  /** Claws on cardboard (while he's breaking through). */
  scratch(pos) {
    for (let i = 0; i < 3; i++) this.noise({ buf: 'white', type: 'bandpass', freq: 2200 + Math.random() * 1500, Q: 2, gain: 0.3, dur: 0.08, delay: i * 0.11, pos, ref: 3 });
  }

  /** A breaker thrown: the lever, a deep clunk, and the power surging. */
  breaker(pos) {
    this.noise({ type: 'bandpass', freq: 1300, Q: 2, gain: 0.6, dur: 0.06, pos, ref: 5 });
    this.noise({ buf: 'brown', type: 'lowpass', freq: 220, gain: 1.5, dur: 0.5, delay: 0.04, pos, ref: 6 });
    this.tone({ freq: 55, toFreq: 38, gain: 0.8, dur: 0.6, delay: 0.04, pos, ref: 6 });
    this.tone({ type: 'sawtooth', freq: 60, toFreq: 120, gain: 0.12, dur: 1.4, attack: 0.3, delay: 0.1, pos, ref: 6 });
    this.crackle(pos);
  }

  /** The exit unlocking: a buzzer, bolts drawing back, the door sliding. */
  exitOpens(pos) {
    for (let k = 0; k < 3; k++) this.tone({ type: 'square', freq: 520, gain: 0.08, dur: 0.18, delay: k * 0.28, pos, ref: 8 });
    this.noise({ type: 'bandpass', freq: 1500, Q: 2, gain: 0.6, dur: 0.08, delay: 0.9, pos, ref: 8 });
    this.noise({ buf: 'pink', type: 'bandpass', freq: 500, toFreq: 300, Q: 0.8, gain: 0.5, dur: 1.4, attack: 0.2, delay: 1.0, pos, ref: 8 });
    for (const [f, d] of [[523, 1.2], [659, 1.35], [784, 1.5]]) this.tone({ freq: f, gain: 0.06, dur: 1.8, attack: 0.02, delay: d });
  }

  /** The lights in an area dying: zaps, a sputter, the buzz cutting out. */
  flicker(pos) {
    for (let i = 0; i < 8; i++) {
      const d = Math.random() * 1.2;
      this.noise({ type: 'highpass', freq: 2500 + Math.random() * 3000, gain: 0.2 + Math.random() * 0.2, dur: 0.02 + Math.random() * 0.05, delay: d, pos, ref: 6 });
      if (Math.random() < 0.5) this.tone({ type: 'sawtooth', freq: 120, gain: 0.06, dur: 0.06, delay: d, pos, ref: 6 });
    }
    this.tone({ type: 'sawtooth', freq: 120, toFreq: 40, gain: 0.12, dur: 0.6, delay: 1.25, pos, ref: 6 });
  }

  /** Every light going out at once. */
  blackout() {
    this.tone({ type: 'sawtooth', freq: 120, toFreq: 30, gain: 0.25, dur: 1.6, attack: 0.01, delay: 1.1 });
    this.noise({ buf: 'brown', type: 'lowpass', freq: 200, gain: 1.2, dur: 1.2, delay: 1.2 });
    this.flicker(null);
  }

  /** The lights coming back on: the ballasts striking, one after another. */
  lightsBack() {
    for (let i = 0; i < 6; i++) this.noise({ type: 'bandpass', freq: 3000, Q: 3, gain: 0.08, dur: 0.04, delay: i * 0.13 + Math.random() * 0.05 });
    this.tone({ type: 'sawtooth', freq: 60, toFreq: 120, gain: 0.08, dur: 0.8, attack: 0.3 });
  }

  /** The ghost finding you: a shriek, close, distorted. */
  ghostShriek(pos) {
    for (const f of [700, 1050, 1400]) this.tone({ type: 'sawtooth', freq: f * 0.6, toFreq: f, gain: 0.07, dur: 0.6, attack: 0.01, vib: f * 0.05, vibRate: 38, pos, ref: 3 });
    this.noise({ buf: 'white', type: 'bandpass', freq: 2400, toFreq: 1200, Q: 0.9, gain: 0.8, dur: 0.7, attack: 0.004, pos, ref: 3 });
    this.glitch(pos, 0.8);
  }

  /** A ghost dispelled by a bullet. */
  ghostGone(pos) {
    this.noise({ buf: 'white', type: 'bandpass', freq: 3000, toFreq: 400, Q: 1, gain: 0.5, dur: 0.6, pos, ref: 4 });
    this.tone({ freq: 880, toFreq: 110, gain: 0.08, dur: 0.6, pos, ref: 4 });
  }

  // ---------------------------------------------------------- his parcels
  /** A parcel landing on the carpet: a hollow cardboard thud and a rustle. */
  parcelThud(pos, muffle = 0) {
    const o = { pos, ref: 4, muffle };
    this.noise({ buf: 'brown', type: 'lowpass', freq: 380, gain: 0.9, dur: 0.22, ...o });
    this.tone({ freq: 110, toFreq: 70, gain: 0.3, dur: 0.16, ...o });
    this.noise({ buf: 'pink', type: 'bandpass', freq: 1100, Q: 1.2, gain: 0.18, dur: 0.12, delay: 0.04, ...o });
  }

  /** Something moving about in a parcel: knuckles on cardboard from the inside, and the flaps rattling. */
  boxRattle(pos, muffle = 0, n = 3) {
    const o = { pos, ref: 3, muffle };
    for (let i = 0; i < n; i++) {
      const d = i * (0.13 + Math.random() * 0.12);
      this.noise({ buf: 'brown', type: 'lowpass', freq: 600, gain: 0.55, dur: 0.1, delay: d, ...o });
      this.tone({ freq: 140 + Math.random() * 40, toFreq: 90, gain: 0.16, dur: 0.08, delay: d, ...o });
    }
    for (let i = 0; i < 4; i++) this.noise({ buf: 'pink', type: 'bandpass', freq: 1400 + Math.random() * 900, Q: 2, gain: 0.12, dur: 0.05, delay: Math.random() * 0.45, ...o });
  }

  /** A parcel bursting (shot, or him coming out of it): cardboard tearing, the flaps flying. */
  boxBurst(pos, muffle = 0, big = false) {
    const o = { pos, ref: 4, muffle };
    this.noise({ buf: 'brown', type: 'lowpass', freq: 500, gain: big ? 1.6 : 1.0, dur: 0.3, ...o });
    for (let i = 0; i < (big ? 9 : 5); i++) this.noise({ buf: 'white', type: 'bandpass', freq: 1400 + Math.random() * 2400, toFreq: 700, Q: 1.3, gain: 0.4, dur: 0.1 + Math.random() * 0.15, delay: Math.random() * 0.25, ...o });
    for (let i = 0; i < 6; i++) this.noise({ type: 'highpass', freq: 2500, gain: 0.08, dur: 0.02, delay: 0.15 + Math.random() * 0.6, ...o }); // packing peanuts
  }

  /** Opening one: the tape tearing, the flaps folding back. */
  boxOpen(pos) {
    this.noise({ buf: 'white', type: 'bandpass', freq: 2600, toFreq: 1800, Q: 2, gain: 0.35, dur: 0.35, pos, ref: 3 });
    for (let i = 0; i < 3; i++) this.noise({ buf: 'pink', type: 'bandpass', freq: 800 + i * 200, Q: 1.5, gain: 0.2, dur: 0.1, delay: 0.3 + i * 0.09, pos, ref: 3 });
  }

  /** An empty one: a jack-in-the-box. The spring, and a giggle. */
  jackInBox(pos) {
    this.tone({ type: 'triangle', freq: 220, toFreq: 880, gain: 0.12, dur: 0.18, vib: 40, vibRate: 30, pos, ref: 3 });
    this.tone({ type: 'triangle', freq: 660, toFreq: 330, gain: 0.06, dur: 0.5, delay: 0.16, vib: 25, vibRate: 22, pos, ref: 3 });
    setTimeout(() => this.giggle(pos), 260);
  }

  /** His ball rolling over the damp carpet (played every so often while it rolls). */
  roll(pos, speed = 3, muffle = 0) {
    const g = Math.min(1, speed / 4);
    this.noise({ buf: 'brown', type: 'lowpass', freq: 240 + speed * 30, gain: 0.35 * g, dur: 0.3, attack: 0.08, pos, muffle, ref: 2 });
    if (Math.random() < 0.3) this.tone({ freq: 160, toFreq: 120, gain: 0.05 * g, dur: 0.1, pos, muffle, ref: 2 });
  }

  /** A little toy giggle (his ball rolling about, a jack-in-the-box), and a click. */
  giggle(pos) {
    for (let k = 0; k < 4; k++) this.tone({ type: 'square', freq: 1200 - k * 60, toFreq: 1500 - k * 60, gain: 0.035, dur: 0.07, delay: k * 0.11, pos, ref: 3 });
    this.chime(pos);
  }

  /** His eye popping when it's shot. */
  pop(pos) {
    this.noise({ type: 'highpass', freq: 2000, gain: 0.5, dur: 0.08, pos, ref: 4 });
    this.tone({ type: 'square', freq: 1600, toFreq: 200, gain: 0.06, dur: 0.25, pos, ref: 4 });
  }

  /** Walking through a wall. */
  noclip(pos) {
    this.glitch(pos, 1.4);
    this.noise({ buf: 'pink', type: 'bandpass', freq: 300, toFreq: 1600, Q: 0.7, gain: 0.7, dur: 0.6, attack: 0.2, pos, ref: 5 });
    this.tone({ type: 'sawtooth', freq: 50, toFreq: 160, gain: 0.25, dur: 0.6, attack: 0.15, pos, ref: 5 });
  }

  /** He lunges: a roar and his limbs hammering. */
  lunge(pos, pitch = 1, gain = 1) { // (pitch, gain: a small one of him (Baby Verity): a higher, quieter shriek)
    this.bellow(pos, 0, 0.8, pitch, gain);
    this.noise({ buf: 'brown', type: 'lowpass', freq: 500 * pitch, gain: 0.9 * gain, dur: 0.5, pos, ref: 4 });
    this.bones(pos);
  }

  /** A grab that misses: claws through air. */
  swipe(pos) {
    this.noise({ buf: 'pink', type: 'bandpass', freq: 900, toFreq: 2400, Q: 0.8, gain: 0.5, dur: 0.25, pos, ref: 3 });
  }

  /** A bullet hitting him: a thick thud, and his shriek. */
  hit(pos, head) {
    this.noise({ buf: 'brown', type: 'lowpass', freq: 600, gain: 1.0, dur: 0.15, pos, ref: 5 });
    this.noise({ type: 'bandpass', freq: 2000, Q: 2, gain: 0.3, dur: 0.05, pos, ref: 5 });
    for (const f of head ? [520, 780, 1040] : [330, 495]) this.tone({ type: 'sawtooth', freq: f, toFreq: f * 0.7, gain: head ? 0.06 : 0.04, dur: head ? 0.5 : 0.3, attack: 0.01, vib: f * 0.06, vibRate: 30, pos, ref: 5 });
  }

  /** The tick you hear when your shot lands. */
  marker(head) { this.tone({ type: 'square', freq: head ? 2200 : 1500, gain: 0.05, dur: 0.05 }); }

  /** He goes down: a collapse that shakes the floor, bones, a long groan. */
  collapse(pos) {
    this.noise({ buf: 'brown', type: 'lowpass', freq: 260, gain: 1.8, dur: 0.8, pos, ref: 6 });
    this.tone({ freq: 50, toFreq: 26, gain: 1.0, dur: 1.1, pos, ref: 6 });
    this.bones(pos);
    setTimeout(() => this.bones(pos), 250);
    for (const f of [92, 138]) this.tone({ type: 'sawtooth', freq: f, toFreq: f * 0.6, gain: 0.06, dur: 2.2, attack: 0.3, delay: 0.5, vib: f * 0.04, vibRate: 5, pos, ref: 5 });
  }

  /** Up again, angrier. */
  rage(pos) {
    this.bellow(pos, 0, 1.4);
    this.transform(pos, true);
  }

  /** Him eating: wet crunching (and nothing you need to see). */
  crunch(pos, n = 6) {
    for (let i = 0; i < n; i++) {
      const d = i * 0.28 + Math.random() * 0.1;
      this.noise({ buf: 'white', type: 'bandpass', freq: 900 + Math.random() * 1600, Q: 1.4, gain: 0.55, dur: 0.07 + Math.random() * 0.06, delay: d, pos, ref: 3 });
      this.noise({ buf: 'brown', type: 'lowpass', freq: 380, gain: 0.7, dur: 0.12, delay: d + 0.02, pos, ref: 3 });
      for (let k = 0; k < 3; k++) this.noise({ type: 'highpass', freq: 3000 + Math.random() * 3000, gain: 0.18, dur: 0.012, delay: d + 0.02 + k * 0.025, pos, ref: 3 });
    }
  }

  /** Someone screaming (a hider who's had too much, or one he's caught). */
  yell(pos, long = false) {
    const dur = long ? 1.6 : 0.9;
    const f0 = 380 + Math.random() * 120;
    for (const [fm, q, gn] of [[800, 6, 0.6], [1150, 8, 0.45], [2500, 10, 0.25]]) {
      this.noise({ buf: 'white', type: 'bandpass', freq: fm, Q: q, gain: gn * 0.6, dur, attack: 0.03, pos, ref: 4 });
    }
    this.tone({ type: 'sawtooth', freq: f0, toFreq: f0 * 1.25, gain: 0.05, dur, attack: 0.04, vib: 14, vibRate: 7, pos, ref: 4 });
    this.tone({ type: 'sawtooth', freq: f0 * 2, toFreq: f0 * 2.4, gain: 0.03, dur, attack: 0.04, vib: 20, vibRate: 7, pos, ref: 4 });
  }

  /** "I see you": every hider's skin crawling when he senses them. */
  sensed() {
    this.noise({ buf: 'pink', type: 'bandpass', freq: 400, toFreq: 3000, Q: 0.6, gain: 0.35, dur: 1.4, attack: 1.1 });
    this.tone({ freq: 55, toFreq: 110, gain: 0.3, dur: 1.4, attack: 1.0 });
    this.glitch(null, 0.5);
  }

  /** A present opened (winter): paper torn, then a little bell arpeggio up (C E G C). */
  present() {
    this.noise({ type: 'bandpass', freq: 3000, Q: 0.8, gain: 0.25, dur: 0.22 });
    [1047, 1319, 1568, 2093].forEach((f, k) => { this.tone({ freq: f, gain: 0.05, dur: 0.5, delay: 0.12 + k * 0.08 }); this.tone({ freq: f * 2.76, gain: 0.012, dur: 0.25, delay: 0.12 + k * 0.08 }); });
  }

  pickup(kind) {
    if (kind === 'water') { this.noise({ buf: 'pink', type: 'bandpass', freq: 600, Q: 2, gain: 0.25, dur: 0.18 }); this.tone({ freq: 420, toFreq: 380, gain: 0.04, dur: 0.15 }); } else if (kind === 'blocks') this.noise({ buf: 'pink', type: 'bandpass', freq: 800, Q: 1, gain: 0.35, dur: 0.25 });
    else { this.noise({ type: 'bandpass', freq: 2200, Q: 3, gain: 0.3, dur: 0.05 }); this.noise({ type: 'bandpass', freq: 1500, Q: 3, gain: 0.25, dur: 0.05, delay: 0.08 }); }
  }

  /** Dynamite going off: a crack, a deep boom rolling down the corridors, things coming down after. */
  boom(pos, muffle = 0) {
    const o = { pos, ref: 10, muffle };
    this.noise({ buf: 'white', type: 'highpass', freq: 900, gain: 2.2, dur: 0.12, attack: 0.001, ...o });
    this.noise({ buf: 'brown', type: 'lowpass', freq: 260, gain: 3.6, dur: 1.8, attack: 0.002, ...o });
    this.tone({ freq: 55, toFreq: 26, gain: 1.8, dur: 1.4, attack: 0.002, ...o });
    for (let k = 0; k < 8; k++) this.noise({ buf: 'brown', type: 'lowpass', freq: 420, gain: 0.6, dur: 0.2, delay: 0.25 + Math.random() * 1.2, ...o });
    for (let k = 0; k < 10; k++) this.noise({ type: 'highpass', freq: 2000 + Math.random() * 4000, gain: 0.2, dur: 0.03, delay: 0.1 + Math.random(), ...o });
  }

  /** A lit fuse: a short fizz (call it again and again while it burns). */
  fizz(pos) {
    this.noise({ buf: 'white', type: 'bandpass', freq: 3800 + Math.random() * 1500, Q: 1.2, gain: 0.22, dur: 0.12, pos, ref: 3 });
  }

  /** Knocked silly by a blast: your ears ring. */
  ringing(secs = 2) {
    this.tone({ freq: 3900, gain: 0.05, dur: secs + 1, attack: 0.02 });
    this.tone({ freq: 4030, gain: 0.03, dur: secs + 0.6, attack: 0.05 });
  }

  /** A limb of his shot out: a dry crack, a thud, and him screeching. */
  crack(pos, muffle = 0) {
    const o = { pos, ref: 7, muffle };
    this.noise({ buf: 'white', type: 'bandpass', freq: 2600, Q: 1.5, gain: 1.1, dur: 0.05, attack: 0.001, ...o });
    this.noise({ buf: 'brown', type: 'lowpass', freq: 300, gain: 1.2, dur: 0.22, delay: 0.02, ...o });
    this.tone({ type: 'sawtooth', freq: 1300, toFreq: 520, gain: 0.07, dur: 0.6, attack: 0.02, delay: 0.05, vib: 60, vibRate: 22, ...o });
  }

  /** A breaker's job: a wire picked up (or pushed home: click), the wrong one (buzz), the switch ratcheting, done. */
  taskClick(home) {
    this.noise({ type: 'bandpass', freq: home ? 1800 : 2600, Q: 3, gain: home ? 0.45 : 0.2, dur: 0.04 });
    if (home) this.tone({ type: 'square', freq: 880, toFreq: 1320, gain: 0.04, dur: 0.12, delay: 0.03 });
  }

  taskBuzz() { this.tone({ type: 'sawtooth', freq: 110, gain: 0.12, dur: 0.28 }); }

  ratchet(p = 0) {
    this.noise({ type: 'bandpass', freq: 1200 + p * 900, Q: 4, gain: 0.3, dur: 0.035 });
    this.tone({ type: 'sawtooth', freq: 60 + p * 90, gain: 0.05, dur: 0.24, attack: 0.02 });
  }

  taskDone() {
    this.noise({ buf: 'brown', type: 'lowpass', freq: 240, gain: 1.1, dur: 0.35 });
    for (const [f, d] of [[523, 0], [784, 0.08], [1047, 0.16]]) this.tone({ freq: f, gain: 0.05, dur: 0.5, delay: d });
  }

  /** One of his limbs swatting someone away: the swing through the air, a heavy thud, them hitting the floor. */
  swat(pos = null, muffle = 0) {
    const o = { pos, ref: 5, muffle };
    this.noise({ buf: 'pink', type: 'bandpass', freq: 600, toFreq: 2200, Q: 0.7, gain: 0.7, dur: 0.22, ...o });
    this.noise({ buf: 'brown', type: 'lowpass', freq: 420, gain: 1.6, dur: 0.25, delay: 0.16, ...o });
    this.tone({ freq: 90, toFreq: 45, gain: 0.7, dur: 0.3, delay: 0.16, ...o });
    this.noise({ buf: 'brown', type: 'lowpass', freq: 300, gain: 0.9, dur: 0.3, delay: 0.5, ...o });
    this.bones(pos);
  }

  /** The vault's wheel turning while someone holds E on its door (a step of it; p: how far along): a ratchet clank, the bolts grinding. */
  vaultTurn(pos, p = 0, muffle = 0) {
    const o = { pos, ref: 4, muffle };
    this.noise({ type: 'bandpass', freq: 900 + p * 700, Q: 5, gain: 0.45, dur: 0.05, ...o });
    this.noise({ buf: 'brown', type: 'lowpass', freq: 260, gain: 0.35, dur: 0.18, delay: 0.02, ...o });
    this.tone({ type: 'sawtooth', freq: 55 + p * 40, gain: 0.04, dur: 0.22, attack: 0.03, ...o });
  }

  /** The vault opening: the last bolt clunking back, a klaxon, the door's weight swinging, and it settling. */
  vaultOpens(pos, muffle = 0) {
    const o = { pos, ref: 9, muffle };
    this.noise({ buf: 'brown', type: 'lowpass', freq: 300, gain: 1.2, dur: 0.3, ...o });
    this.noise({ type: 'bandpass', freq: 1500, Q: 3, gain: 0.5, dur: 0.07, ...o });
    for (let k = 0; k < 2; k++) this.tone({ type: 'sawtooth', freq: 330, toFreq: 440, gain: 0.07, dur: 0.5, delay: 0.1 + k * 0.6, ...o });
    this.noise({ buf: 'pink', type: 'bandpass', freq: 500, toFreq: 260, Q: 1, gain: 0.6, dur: 2.6, attack: 0.4, delay: 0.25, ...o });
    this.tone({ freq: 48, toFreq: 40, gain: 0.5, dur: 2.7, attack: 0.6, delay: 0.2, ...o });
    this.noise({ buf: 'brown', type: 'lowpass', freq: 240, gain: 1.4, dur: 0.6, delay: 2.7, ...o });
  }

  // ------------------------------------------------------------ the elevator
  /** Its bell: one soft chime (it has power; it's arrived). */
  liftDing(pos = null, muffle = 0) {
    const o = { pos, ref: 7, muffle };
    this.tone({ freq: 1046, gain: 0.13, dur: 1.8, attack: 0.004, ...o });
    this.tone({ type: 'triangle', freq: 2093, gain: 0.035, dur: 0.9, attack: 0.004, ...o });
    this.tone({ freq: 784, gain: 0.08, dur: 2.2, attack: 0.004, delay: 0.32, ...o });
  }

  /** Its doors sliding (open, or shut): the motor's whirr, the rollers, a soft bump at the end. */
  liftDoors(pos = null, open = true, muffle = 0) {
    const o = { pos, ref: 5, muffle };
    this.tone({ type: 'sawtooth', freq: open ? 92 : 110, toFreq: open ? 118 : 86, gain: 0.05, dur: 1.3, attack: 0.15, ...o });
    this.noise({ buf: 'pink', type: 'bandpass', freq: open ? 380 : 300, toFreq: open ? 260 : 420, Q: 1.2, gain: 0.32, dur: 1.4, attack: 0.2, ...o });
    this.noise({ buf: 'brown', type: 'lowpass', freq: 240, gain: 0.5, dur: 0.18, delay: 1.25, ...o });
  }

  /** The car lurching (leaving, arriving): a heavy clunk, the cables taking the weight. */
  liftClunk(pos = null, muffle = 0) {
    const o = { pos, ref: 8, muffle };
    this.noise({ buf: 'brown', type: 'lowpass', freq: 220, gain: 1.4, dur: 0.45, ...o });
    this.tone({ freq: 52, toFreq: 34, gain: 0.7, dur: 0.6, ...o });
    this.noise({ type: 'bandpass', freq: 1800, toFreq: 900, Q: 8, gain: 0.08, dur: 0.6, delay: 0.05, ...o }); // (a cable's twang)
  }

  /** On the way up (while you're in it): the motor's hum, and the car rattling on its rails. */
  rideHum(on, dt) {
    const c = this.ctx;
    if (on && !this.rideG) {
      const g = c.createGain(); g.gain.value = 0;
      const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 260;
      const o1 = c.createOscillator(); o1.type = 'sawtooth'; o1.frequency.value = 49;
      const o2 = c.createOscillator(); o2.type = 'sine'; o2.frequency.value = 98.4;
      o1.connect(lp); o2.connect(lp); lp.connect(g); g.connect(this.master);
      o1.start(); o2.start();
      this.rideG = g;
    }
    if (!this.rideG) return;
    this.rideG.gain.setTargetAtTime(on ? 0.2 : 0, c.currentTime, on ? 0.3 : 0.35);
    if (!on) return;
    if (Math.random() < dt * 2.4) this.noise({ buf: 'brown', type: 'bandpass', freq: 160 + Math.random() * 220, Q: 1.4, gain: 0.22 + Math.random() * 0.3, dur: 0.12 + Math.random() * 0.2 });
    if (Math.random() < dt * 0.9) this.noise({ type: 'bandpass', freq: 2400 + Math.random() * 1600, Q: 6, gain: 0.035, dur: 0.05 }); // (a cable ticking past)
  }

  /** The nuke's siren: one wail (a second's worth; called each second it counts down). urgent: higher, harsher. */
  sirenWail(urgent = false) {
    const f = urgent ? 620 : 480;
    this.tone({ type: 'sawtooth', freq: f, toFreq: f * 1.6, gain: 0.07, dur: 0.5, attack: 0.05 });
    this.tone({ type: 'sawtooth', freq: f * 1.6, toFreq: f, gain: 0.07, dur: 0.45, delay: 0.5 });
    this.tone({ type: 'square', freq: f * 2, gain: 0.02, dur: 0.08 });
  }

  /**
   * It goes off (everyone hears all of it, wherever they are: no position): a blinding crack, the deepest, longest
   * boom there is, the shockwave roaring past, thunder rolling round the level for seconds, everything coming down,
   * the fire crackling after it, and your ears ringing.
   */
  nukeBoom() {
    // the crack
    this.noise({ buf: 'white', type: 'highpass', freq: 500, gain: 3, dur: 0.35, attack: 0.001 });
    this.noise({ buf: 'white', type: 'bandpass', freq: 1800, Q: 0.6, gain: 1.6, dur: 0.6, attack: 0.001 });
    // the boom: a drop right down through the floor that takes seconds to die
    this.tone({ freq: 46, toFreq: 16, gain: 2.6, dur: 7, attack: 0.002 });
    this.tone({ freq: 70, toFreq: 24, gain: 1.4, dur: 4, attack: 0.004 });
    this.tone({ type: 'triangle', freq: 110, toFreq: 30, gain: 0.6, dur: 2.2, attack: 0.003 });
    this.swell({ buf: 'brown', freq: 320, toFreq: 90, gain: 4.5, attack: 0.004, hold: 0.6, dur: 9 });
    // the shockwave roaring past
    this.swell({ buf: 'pink', type: 'bandpass', freq: 300, toFreq: 1400, Q: 0.6, gain: 1.6, attack: 0.25, hold: 0.2, dur: 2.4, delay: 0.15 });
    this.swell({ buf: 'white', type: 'bandpass', freq: 2400, toFreq: 500, Q: 0.5, gain: 0.7, attack: 0.3, dur: 3, delay: 0.3 });
    // thunder rolling round the level
    this.swell({ buf: 'brown', freq: 180, toFreq: 70, gain: 2.2, attack: 1.2, hold: 2, dur: 10, delay: 0.8, wobble: 1.3 });
    for (let k = 0, t = 1.2; k < 6; k++, t += 0.9 + Math.random() * 0.6) this.tone({ freq: 38 + Math.random() * 20, toFreq: 22, gain: 0.9, dur: 1.6, attack: 0.05, delay: t });
    // everything coming down
    for (let k = 0; k < 34; k++) this.noise({ buf: 'brown', type: 'lowpass', freq: 300 + Math.random() * 300, gain: 0.5 + Math.random() * 0.6, dur: 0.25 + Math.random() * 0.3, delay: 0.4 + Math.random() * 6 });
    for (let k = 0; k < 26; k++) this.noise({ type: 'highpass', freq: 2000 + Math.random() * 5000, gain: 0.22, dur: 0.04, delay: 0.2 + Math.random() * 5 });
    // the fire, crackling and roaring after
    for (let k = 0; k < 60; k++) this.noise({ buf: 'white', type: 'bandpass', freq: 1500 + Math.random() * 3500, Q: 2, gain: 0.1 + Math.random() * 0.12, dur: 0.02 + Math.random() * 0.03, delay: 1.5 + Math.random() * 9 });
    this.swell({ buf: 'pink', type: 'bandpass', freq: 700, Q: 0.8, gain: 0.35, attack: 2, hold: 4, dur: 11, delay: 1 });
    this.ringing(5);
  }

  /**
   * A long swell of filtered noise (looped, so it can outlast the noise buffers): up over attack, held for hold, then
   * dying away over the rest of dur. wobble (Hz): rolling, like thunder going round the corridors.
   */
  swell({ buf = 'brown', type = 'lowpass', freq = 300, toFreq = null, Q = 0.7, gain = 1, attack = 0.01, hold = 0, dur = 4, delay = 0, wobble = 0, ...o }) {
    if (!this.ctx) return;
    const c = this.ctx;
    const t = c.currentTime + delay;
    const s = c.createBufferSource();
    s.buffer = this[buf]; s.loop = true;
    const f = c.createBiquadFilter();
    f.type = type; f.Q.value = Q;
    f.frequency.setValueAtTime(freq, t);
    if (toFreq) f.frequency.exponentialRampToValueAtTime(toFreq, t + dur);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gain, t + attack);
    g.gain.setValueAtTime(gain, t + attack + hold);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f).connect(g);
    let end = g;
    if (wobble) {
      const am = c.createGain(); am.gain.value = 0.6;
      const l = c.createOscillator(); l.frequency.value = wobble;
      const lg = c.createGain(); lg.gain.value = 0.45;
      l.connect(lg).connect(am.gain); l.start(t); l.stop(t + dur + 0.05);
      g.connect(am); end = am;
    }
    end.connect(this.out(o));
    s.start(t, Math.random() * 2);
    s.stop(t + dur + 0.05);
  }

  // ------------------------------------------------------------- the types
  /** Lovity: a bullet that never got to her, a soft pop and a little two-note chime. */
  heartPop(pos, muffle = 0) {
    const o = { pos, ref: 4, muffle };
    this.noise({ type: 'bandpass', freq: 1800, Q: 2, gain: 0.18, dur: 0.05, ...o });
    this.tone({ freq: 1320, toFreq: 1760, gain: 0.05, dur: 0.16, attack: 0.005, ...o });
    this.tone({ freq: 1976, gain: 0.035, dur: 0.22, attack: 0.005, delay: 0.07, ...o });
  }

  /** Cruelty: a snarl under his roar (low, ragged, rising). */
  snarl(pos, muffle = 0) {
    const o = { pos, ref: 6, muffle };
    for (const f of [70, 105]) this.tone({ type: 'sawtooth', freq: f, toFreq: f * 1.6, gain: 0.12, dur: 0.7, attack: 0.04, vib: f * 0.12, vibRate: 34, ...o });
    this.noise({ buf: 'pink', type: 'bandpass', freq: 380, toFreq: 900, Q: 1.4, gain: 0.7, dur: 0.6, attack: 0.03, ...o });
  }

  /** Falsity changing into one of them (on) or back: a glassy shimmer, rising or falling, and a glitch. */
  shimmer(pos, on = true, muffle = 0) {
    const o = { pos, ref: 5, muffle };
    for (const [f, d] of [[880, 0], [1320, 0.05], [1760, 0.1]]) this.tone({ freq: on ? f : f * 1.5, toFreq: on ? f * 1.5 : f, gain: 0.04, dur: 0.6, attack: 0.05, delay: d, vib: f * 0.02, vibRate: 12, ...o });
    this.noise({ buf: 'pink', type: 'bandpass', freq: on ? 2400 : 5000, toFreq: on ? 5000 : 2400, Q: 3, gain: 0.25, dur: 0.6, attack: 0.1, ...o });
    this.glitch(pos, 0.5);
  }

  /** The Lord calling his copies: a deep bell, tolling twice, and everything humming with it. */
  toll(pos = null) {
    for (const d of [0, 1.4]) {
      for (const [f, g] of [[55, 0.5], [110, 0.22], [138.6, 0.14], [220, 0.1], [293, 0.06]]) this.tone({ freq: f, gain: g, dur: 3.2, attack: 0.005, delay: d, pos, ref: 14 });
      this.noise({ type: 'bandpass', freq: 600, Q: 4, gain: 0.25, dur: 0.08, delay: d, pos, ref: 14 });
    }
    this.glitch(pos, 0.8);
  }

  /** The Lord walking through a wall: it gives way (cracking, crumbling, chunks landing). */
  crumble(pos, muffle = 0) {
    const o = { pos, ref: 7, muffle };
    this.noise({ buf: 'white', type: 'bandpass', freq: 2200, Q: 1.2, gain: 0.6, dur: 0.08, attack: 0.002, ...o });
    this.noise({ buf: 'brown', type: 'lowpass', freq: 320, gain: 1.4, dur: 0.9, attack: 0.01, ...o });
    this.tone({ freq: 60, toFreq: 32, gain: 0.5, dur: 0.6, attack: 0.01, ...o });
    for (let k = 0; k < 5; k++) this.noise({ buf: 'brown', type: 'lowpass', freq: 450, gain: 0.5, dur: 0.12, delay: 0.15 + Math.random() * 0.6, ...o });
  }

  /** Obesity getting ready to jump: a deep straining groan, the floor creaking under him, a rush of air going up. */
  heave(pos = null, muffle = 0) {
    const o = { pos, ref: 8, muffle };
    for (const f of [58, 87]) this.tone({ type: 'sawtooth', freq: f, toFreq: f * 1.35, gain: 0.13, dur: 0.45, attack: 0.08, vib: f * 0.05, vibRate: 9, ...o });
    this.noise({ buf: 'brown', type: 'lowpass', freq: 220, gain: 0.8, dur: 0.3, attack: 0.05, ...o });
    this.noise({ buf: 'pink', type: 'bandpass', freq: 500, toFreq: 1600, Q: 0.8, gain: 0.35, dur: 0.45, attack: 0.2, delay: 0.22, ...o });
  }

  /** Obesity landing: a huge thud through the floor (felt more than heard), a crack, and everything rattling. */
  slam(pos = null, muffle = 0) {
    const o = { pos, ref: 14, muffle };
    this.tone({ freq: 48, toFreq: 22, gain: 1.1, dur: 0.9, attack: 0.003, ...o });
    this.noise({ buf: 'brown', type: 'lowpass', freq: 180, gain: 2.0, dur: 0.7, attack: 0.002, ...o });
    this.noise({ buf: 'white', type: 'bandpass', freq: 1400, Q: 0.9, gain: 0.7, dur: 0.06, attack: 0.001, ...o });
    for (let k = 0; k < 6; k++) this.noise({ type: 'bandpass', freq: 2500 + Math.random() * 2500, Q: 6, gain: 0.12, dur: 0.05, delay: 0.1 + Math.random() * 0.5, ...o });
  }

  /** Obesity eating: no chewing, one huge wet swallow (a gulp going down, a deep satisfied rumble after). */
  gulp(pos = null) {
    const o = { pos, ref: 4 };
    this.noise({ buf: 'brown', type: 'lowpass', freq: 600, toFreq: 140, gain: 1.1, dur: 0.28, attack: 0.01, ...o });
    this.tone({ freq: 260, toFreq: 60, gain: 0.3, dur: 0.3, attack: 0.01, ...o });
    this.noise({ buf: 'pink', type: 'bandpass', freq: 700, toFreq: 300, Q: 2.5, gain: 0.3, dur: 0.18, delay: 0.12, ...o });
    this.tone({ type: 'sawtooth', freq: 46, toFreq: 40, gain: 0.12, dur: 0.8, attack: 0.1, delay: 0.32, vib: 3, vibRate: 11, ...o });
  }

  /** A brain: wet, heavy, picked up or dropped (or spilling out of him). */
  squelch(pos = null) {
    this.noise({ buf: 'brown', type: 'lowpass', freq: 500, toFreq: 180, gain: 0.9, dur: 0.22, pos, ref: 4 });
    this.noise({ buf: 'pink', type: 'bandpass', freq: 900, Q: 3, gain: 0.25, dur: 0.12, delay: 0.05, pos, ref: 4 });
    this.tone({ freq: 140, toFreq: 70, gain: 0.18, dur: 0.25, pos, ref: 4 });
  }

  /** Someone brought back: two heartbeats, then a breath in and a rising chord. */
  revived(pos = null) {
    for (const d of [0, 0.32]) { this.tone({ freq: 62, toFreq: 42, gain: 0.9, dur: 0.16, delay: d, pos, ref: 6 }); this.noise({ buf: 'brown', type: 'lowpass', freq: 160, gain: 0.8, dur: 0.12, delay: d, pos, ref: 6 }); }
    this.noise({ buf: 'pink', type: 'bandpass', freq: 1400, toFreq: 2600, Q: 0.9, gain: 0.3, dur: 0.7, attack: 0.25, delay: 0.7, pos, ref: 6 });
    for (const [f, d] of [[392, 0.8], [494, 0.95], [587, 1.1]]) this.tone({ freq: f, gain: 0.05, dur: 1.4, attack: 0.05, delay: d });
  }

  /** Almond water: a cap, glugs, a breath out. */
  drink() {
    this.noise({ type: 'bandpass', freq: 2800, Q: 4, gain: 0.2, dur: 0.04 });
    for (let i = 0; i < 4; i++) this.tone({ freq: 180 + Math.random() * 60, toFreq: 120, gain: 0.12, dur: 0.12, delay: 0.25 + i * 0.22 });
    this.noise({ buf: 'pink', type: 'bandpass', freq: 700, Q: 0.6, gain: 0.12, dur: 0.9, attack: 0.1, delay: 1.2 });
  }

  // ------------------------------------------------- the hiders' abilities (engine/gear.js, gearfx.js, hacker.js)
  /** A silenced shot: a cough and the action cycling, not a bang (the others hear it, quietly; he never does). */
  silencedShot(pos = null, muffle = 0, gun = 'carbine') {
    const o = pos ? { pos, ref: 2.5, muffle } : {};
    const big = { revolver: 1.3, shotgun: 1.5, sniper: 1.4, minigun: 0.7 }[gun] || 1;
    this.noise({ buf: 'pink', type: 'lowpass', freq: 700 * big, gain: 0.32 * big, dur: 0.06, attack: 0.001, ...o });
    this.noise({ buf: 'white', type: 'bandpass', freq: 1800, Q: 2, gain: 0.08, dur: 0.035, attack: 0.001, ...o });
    this.noise({ type: 'bandpass', freq: 3200, Q: 4, gain: 0.12, dur: 0.025, delay: 0.04, ...o }); // (the action)
  }

  /** Quick Reload: a magazine slammed home, fast. */
  quickReload(pos = null) {
    const o = pos ? { pos, ref: 3 } : {};
    this.noise({ type: 'bandpass', freq: 1700, Q: 3, gain: 0.35, dur: 0.04, ...o });
    this.noise({ buf: 'pink', type: 'bandpass', freq: 900, Q: 2, gain: 0.4, dur: 0.06, delay: 0.06, ...o });
    this.noise({ type: 'bandpass', freq: 2600, Q: 4, gain: 0.3, dur: 0.03, delay: 0.12, ...o });
  }

  /** Night vision coming on (a rising whine) or going off. */
  nvWhine(on = true) {
    this.tone({ freq: on ? 2400 : 7600, toFreq: on ? 7800 : 2200, gain: 0.025, dur: on ? 0.9 : 0.4, attack: 0.05 });
    this.noise({ type: 'bandpass', freq: 3000, Q: 6, gain: 0.08, dur: 0.03 });
  }

  /** A riot shield going up (a clack and a scrape) or down. */
  shieldUp(up = true, pos = null, muffle = 0) {
    const o = pos ? { pos, ref: 4, muffle } : {};
    this.noise({ buf: 'pink', type: 'bandpass', freq: up ? 900 : 700, toFreq: up ? 1400 : 500, Q: 1.2, gain: 0.3, dur: 0.18, ...o });
    this.noise({ type: 'bandpass', freq: 2200, Q: 5, gain: 0.18, dur: 0.04, delay: up ? 0.16 : 0.12, ...o });
  }

  /** It breaks: a hard crack, a thump, and the bits skittering off. */
  shieldBreak(pos = null, muffle = 0) {
    const o = pos ? { pos, ref: 6, muffle } : {};
    this.noise({ buf: 'white', type: 'highpass', freq: 1800, gain: 1.1, dur: 0.08, attack: 0.001, ...o });
    this.noise({ buf: 'brown', type: 'lowpass', freq: 380, gain: 1.1, dur: 0.3, ...o });
    for (let i = 0; i < 10; i++) this.noise({ type: 'bandpass', freq: 3000 + Math.random() * 3000, Q: 6, gain: 0.12, dur: 0.03, delay: 0.05 + Math.random() * 0.5, ...o });
  }

  /** A flashbang's pin coming out. */
  pinPull(pos = null) {
    const o = pos ? { pos, ref: 2 } : {};
    this.tone({ type: 'triangle', freq: 3400, toFreq: 2900, gain: 0.05, dur: 0.12, ...o });
    this.noise({ type: 'bandpass', freq: 2400, Q: 4, gain: 0.15, dur: 0.03, delay: 0.05, ...o });
  }

  /** It lands: a metal tink and a roll. */
  tink(pos, muffle = 0) {
    const o = { pos, ref: 3, muffle };
    this.tone({ type: 'triangle', freq: 2900, gain: 0.06, dur: 0.18, ...o });
    this.tone({ type: 'triangle', freq: 3700, gain: 0.04, dur: 0.12, delay: 0.14, ...o });
    this.noise({ type: 'bandpass', freq: 1800, Q: 2, gain: 0.1, dur: 0.4, delay: 0.2, ...o });
  }

  /** A snowball thrown: a quick soft swish. */
  snowThrow(pos = null, muffle = 0) {
    this.noise({ buf: 'pink', type: 'bandpass', freq: 900, Q: 1.2, gain: 0.25, dur: 0.16, attack: 0.03, pos, ref: 3, muffle });
  }

  /** A snowball bursts: a wet, crunchy splat (big = in his face: louder, closer). */
  snowSplat(pos = null, muffle = 0, big = false) {
    const o = { pos, ref: big ? 6 : 4, muffle };
    this.noise({ buf: 'brown', type: 'lowpass', freq: 700, gain: big ? 1.1 : 0.6, dur: 0.12, attack: 0.001, ...o });
    this.noise({ buf: 'white', type: 'bandpass', freq: 2400, Q: 0.7, gain: big ? 0.5 : 0.3, dur: 0.22, attack: 0.002, delay: 0.01, ...o });
    this.noise({ buf: 'pink', type: 'highpass', freq: 3500, gain: 0.15, dur: 0.35, delay: 0.05, ...o });
  }

  /** It goes off: a sharp, flat bang (no rumble). Fun mode: a big soft pop and a sparkle instead. */
  flashBang(pos, muffle = 0, fun = false) {
    const o = { pos, ref: 9, muffle };
    if (fun) {
      this.noise({ buf: 'pink', type: 'lowpass', freq: 900, gain: 0.8, dur: 0.18, ...o });
      for (const [f, d] of [[1568, 0.05], [2093, 0.12], [2637, 0.2], [3136, 0.28]]) this.tone({ type: 'triangle', freq: f, gain: 0.05, dur: 0.5, delay: d, ...o });
      return;
    }
    this.noise({ buf: 'white', type: 'highpass', freq: 1200, gain: 2.6, dur: 0.09, attack: 0.001, ...o });
    this.noise({ buf: 'white', type: 'bandpass', freq: 2600, Q: 0.8, gain: 1.4, dur: 0.16, attack: 0.001, ...o });
    this.noise({ buf: 'brown', type: 'lowpass', freq: 600, gain: 1.4, dur: 0.35, attack: 0.001, ...o });
  }

  /** Fun mode's flashbang, for whoever it got: a soft chime that fades (no ringing). */
  flashChime() {
    for (const [f, d] of [[1046, 0], [1318, 0.15], [1568, 0.3], [2093, 0.45]]) this.tone({ type: 'sine', freq: f, gain: 0.04, dur: 1.4, attack: 0.05, delay: d });
  }

  /** Someone typing at a laptop. */
  keys(pos = null) {
    const o = pos ? { pos, ref: 2 } : {};
    for (let i = 0; i < 9; i++) this.noise({ type: 'bandpass', freq: 2400 + Math.random() * 1600, Q: 5, gain: 0.07, dur: 0.02, delay: i * 0.09 + Math.random() * 0.05, ...o });
  }

  /** The laptop starting up. */
  hackBoot() {
    this.tone({ type: 'square', freq: 660, gain: 0.02, dur: 0.08 });
    this.tone({ type: 'square', freq: 990, gain: 0.02, dur: 0.12, delay: 0.1 });
    this.keys(null);
  }

  /** Through a firewall (ok) or not. */
  hackBlip(ok = true) {
    this.tone({ type: 'square', freq: ok ? 1320 : 300, toFreq: ok ? 1980 : 200, gain: 0.03, dur: 0.1 });
  }

  /** A motion tracker's sweep: a rising chirp and two beeps (loud enough to carry: that's its cost). */
  trackerBeep(pos = null, muffle = 0) {
    const o = pos ? { pos, ref: 6, muffle } : {};
    this.tone({ type: 'sine', freq: 900, toFreq: 2200, gain: 0.05, dur: 0.25, ...o });
    this.tone({ type: 'square', freq: 2200, gain: 0.03, dur: 0.07, delay: 0.3, ...o });
    this.tone({ type: 'square', freq: 2200, gain: 0.03, dur: 0.07, delay: 0.42, ...o });
  }

  /** A blip on the tracker (something of his close by). */
  trackerBlip() { this.tone({ type: 'sine', freq: 520, toFreq: 380, gain: 0.05, dur: 0.22 }); }

  /** A noisemaker being wound up and thrown (a ratchet), or landing (a plastic clack). */
  windUp(pos = null, land = false) {
    const o = pos ? { pos, ref: 3 } : {};
    if (land) { this.noise({ type: 'bandpass', freq: 1400, Q: 3, gain: 0.2, dur: 0.05, ...o }); this.noise({ type: 'bandpass', freq: 1100, Q: 3, gain: 0.1, dur: 0.04, delay: 0.12, ...o }); return; }
    for (let i = 0; i < 6; i++) this.noise({ type: 'bandpass', freq: 3000, Q: 6, gain: 0.08, dur: 0.015, delay: i * 0.05, ...o });
  }

  /** A toolbox at work: clinks, a ratchet and a clunk. */
  clatter(pos = null, muffle = 0) {
    const o = pos ? { pos, ref: 4, muffle } : {};
    for (let i = 0; i < 4; i++) this.tone({ type: 'triangle', freq: 2200 + Math.random() * 1800, gain: 0.04, dur: 0.1, delay: i * 0.13 + Math.random() * 0.05, ...o });
    for (let i = 0; i < 5; i++) this.noise({ type: 'bandpass', freq: 2600, Q: 5, gain: 0.08, dur: 0.012, delay: 0.5 + i * 0.045, ...o });
    this.noise({ buf: 'pink', type: 'lowpass', freq: 500, gain: 0.25, dur: 0.08, delay: 0.75, ...o });
  }

  /** The adrenaline shot: a click and a hiss, then your heart going. */
  stimJab() {
    this.noise({ type: 'bandpass', freq: 3000, Q: 4, gain: 0.12, dur: 0.02 });
    this.noise({ buf: 'white', type: 'highpass', freq: 4000, gain: 0.08, dur: 0.25, delay: 0.03 });
    for (let i = 0; i < 6; i++) { this.tone({ type: 'sine', freq: 62, gain: 0.22, dur: 0.09, delay: 0.3 + i * 0.36 }); this.tone({ type: 'sine', freq: 55, gain: 0.16, dur: 0.08, delay: 0.42 + i * 0.36 }); }
  }

  /** It wears off: one long, ragged breath. */
  stimCrash() {
    this.noise({ buf: 'pink', type: 'bandpass', freq: 700, toFreq: 400, Q: 0.8, gain: 0.18, dur: 1.1, attack: 0.3 });
    this.noise({ buf: 'pink', type: 'bandpass', freq: 500, toFreq: 800, Q: 0.8, gain: 0.12, dur: 0.9, attack: 0.2, delay: 1.3 });
  }

  /** A med kit: tape ripped off the roll, and a snap. */
  medkit(pos = null, muffle = 0) {
    const o = pos ? { pos, ref: 3, muffle } : {};
    this.noise({ buf: 'white', type: 'bandpass', freq: 1800, toFreq: 3400, Q: 1, gain: 0.18, dur: 0.3, ...o });
    this.noise({ type: 'bandpass', freq: 2400, Q: 4, gain: 0.2, dur: 0.02, delay: 0.38, ...o });
  }

  /** A teammate's ping. */
  ping(pos) {
    this.tone({ freq: 1320, gain: 0.05, dur: 0.18, pos, ref: 8 });
    this.tone({ freq: 1760, gain: 0.04, dur: 0.22, delay: 0.1, pos, ref: 8 });
  }

  /** The hunt starting: something far off screams, and the level answers. */
  huntStarts() {
    this.scream(true);
    this.sting(0.7);
  }

  /** The time ticking out (the last minute). */
  final() {
    this.tone({ type: 'sawtooth', freq: 55, gain: 0.25, dur: 3, attack: 0.5 });
    this.tone({ type: 'sawtooth', freq: 55 * 1.06, gain: 0.2, dur: 3, attack: 0.5 });
    this.flicker(null);
  }
}
