// Run from Verity — 🌈 Fun mode's sounds (nothing scary), on top of the game's own (audio.js). setFun(on) puts
// these in place of the scary ones on that one RoomsAudio (and takes them away again): the hum, the dread, his
// breathing, the groans, whispers, creaks and howls, the screams, the crunch, the heartbeat and your breathing, the
// siren and the stings all go; in their place a bright little band, boings, pops, squeaks, chimes, giggles, a
// music-box jingle when he's near (instead of his song), soft pews for the guns, and fireworks for the blasts.
// Everything that tells you something (where a breaker is, where he is, a gun going off) still does.
//
// Every sound here is `this`'s: the same tone()/noise()/chime() as the rest (Web Audio, made on the spot).

const hz = (midi) => 440 * 2 ** ((midi - 69) / 12);

// the band: C, G, A minor, F (one bar each), and a little tune over it, an eighth at a time (null: a rest)
const PROG = [[48, 60, 64, 67], [43, 59, 62, 67], [45, 60, 64, 69], [41, 60, 65, 69]];
const TUNE = [
  76, null, 79, null, 84, null, 79, null,
  74, null, 79, null, 83, null, 81, null,
  76, null, 72, null, 76, 79, 81, null,
  77, null, 76, null, 74, null, 72, null,
];
const BPM = 116;

/** The sounds that replace the scary ones (each called as the original would be: same name, same arguments). */
export const FUN_SOUNDS = {
  // ------------------------------------------------------------- the beds
  /** Every frame (the game's update): the scary beds silent, the band playing, the cues that matter made friendly. */
  update(dt, s) {
    if (!this.ctx) return;
    const c = this.ctx; const now = c.currentTime;
    const mute = (this.core && this.core.muted) || s.deaf;
    this.master.gain.setTargetAtTime(mute ? 0 : 0.9, now, 0.1);
    for (const g of [this.humGain, this.whineGain, this.dreadGain, this.monsterGain, this.breakerGain, this.ghostGain, this.bedGain, this.jazzOut]) if (g) g.gain.setTargetAtTime(0, now, 0.3);
    if (this.roomGain) this.roomGain.gain.setTargetAtTime(0.012, now, 0.5);
    this.exitGain.gain.setTargetAtTime((s.exit || 0) * 0.5, now, 0.5); // (the exit's warm hum: something to follow)
    if (s.exitPos) this.placeNode(this.exitPanner, s.exitPos);
    this.updateSong({ on: false });
    if (s.ride || this.rideG) this.rideHum(Boolean(s.ride), dt);
    if (!mute) this.funBand();
    // him near: a music-box jingle where he is (his song, in normal mode)
    if (s.song && s.song.on && now >= (this.funNearAt || 0)) {
      this.funNearAt = now + 2.4;
      [84, 88, 91, 96, 91].forEach((n, k) => this.bell(s.song.pos, hz(n), 0.05, k * 0.13, s.song.muffle));
    }
    // the nearest breaker still off: a twinkle now and then (it buzzes in normal mode), so you can still find it by ear
    if (s.breaker > 0.08 && now >= (this.funBreakerAt || 0)) {
      this.funBreakerAt = now + 1.4 + Math.random();
      [91, 95].forEach((n, k) => this.bell(s.breakerPos, hz(n), 0.035 * s.breaker, k * 0.09));
    }
    // a ghost about: a friendly "woo-hoo"
    if (s.ghost > 0.1 && now >= (this.funGhostAt || 0)) {
      this.funGhostAt = now + 2.6 + Math.random() * 2;
      this.tone({ freq: 520, toFreq: 760, gain: 0.05 * s.ghost, dur: 0.35, attack: 0.08, vib: 18, vibRate: 6, pos: s.ghostPos, ref: 4 });
      this.tone({ freq: 760, toFreq: 520, gain: 0.05 * s.ghost, dur: 0.4, attack: 0.05, delay: 0.32, vib: 18, vibRate: 6, pos: s.ghostPos, ref: 4 });
    }
  },

  /** The band (instead of the level's air): bass, a strum on the off-beats, a shaker, a soft kick and a glockenspiel tune. */
  funBand() {
    const c = this.ctx;
    if (!this.funBus) {
      this.funBus = c.createGain(); this.funBus.gain.value = 0;
      const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 6000;
      this.funBus.connect(lp).connect(this.master);
      this.funM = { next: c.currentTime + 0.1, step: 0 };
    }
    const now = c.currentTime; const M = this.funM;
    this.funBus.gain.setTargetAtTime(1, now, 1.2);
    if (M.next < now - 0.5) M.next = now + 0.05; // (back from a hidden tab: carry on from here)
    const e = 30 / BPM; // (an eighth)
    const o = { bus: this.funBus };
    while (M.next < now + 0.35) {
      const t = M.next - now; const st = M.step % 32; const pos = st % 8; const ch = PROG[Math.floor(st / 8)];
      if (pos === 0 || pos === 4) {
        this.tone({ type: 'triangle', freq: hz(ch[0] + (pos === 4 ? 7 : 0)), gain: 0.07, dur: e * 1.8, delay: t, ...o });
        this.tone({ freq: 110, toFreq: 48, gain: 0.07, dur: 0.12, delay: t, ...o });
      }
      if (pos === 2 || pos === 6) for (const n of ch.slice(1)) this.tone({ type: 'triangle', freq: hz(n), gain: 0.016, dur: e * 0.9, attack: 0.004, delay: t, ...o });
      this.noise({ type: 'highpass', freq: 7000, gain: pos % 2 ? 0.02 : 0.01, dur: 0.04, delay: t, ...o });
      const n = TUNE[st];
      if (n) { this.tone({ freq: hz(n), gain: 0.03, dur: 0.45, attack: 0.003, delay: t, ...o }); this.tone({ freq: hz(n) * 4, gain: 0.006, dur: 0.2, attack: 0.002, delay: t, ...o }); }
      M.next += e; M.step++;
    }
  },

  // ---------------------------------------------------------- the toolkit
  /** A glockenspiel / music-box note. */
  bell(pos, f, gain = 0.05, delay = 0, muffle = 0) {
    this.tone({ freq: f, gain, dur: 0.6, attack: 0.003, delay, pos, muffle, ref: 3 });
    this.tone({ freq: f * 2.76, gain: gain * 0.2, dur: 0.25, attack: 0.002, delay, pos, muffle, ref: 3 });
  },
  /** Doing! */
  boing(pos, f = 200, gain = 0.12, muffle = 0) {
    this.tone({ freq: f, toFreq: f * 2.6, gain, dur: 0.32, attack: 0.004, vib: f * 0.15, vibRate: 22, pos, muffle, ref: 3 });
  },
  /** A rubber duck. */
  squeak(pos, muffle = 0, f = 1300) {
    this.tone({ freq: f, toFreq: f * 1.35, gain: 0.05, dur: 0.12, vib: 40, vibRate: 30, pos, muffle, ref: 3 });
    this.tone({ freq: f * 1.35, toFreq: f * 0.95, gain: 0.04, dur: 0.14, delay: 0.11, vib: 40, vibRate: 30, pos, muffle, ref: 3 });
  },
  /** A woodblock. */
  bonk(pos, muffle = 0, f = 700, gain = 0.12, delay = 0) {
    this.tone({ freq: f, toFreq: f * 0.92, gain, dur: 0.09, attack: 0.001, delay, pos, muffle, ref: 4 });
    this.noise({ type: 'bandpass', freq: f * 2, Q: 4, gain: gain * 0.8, dur: 0.02, delay, pos, muffle, ref: 4 });
  },
  /** Hee hee hee! */
  funGiggle(pos, gain = 0.045, muffle = 0) {
    for (let k = 0; k < 5; k++) this.tone({ freq: 1250 - k * 70, toFreq: 1450 - k * 70, gain, dur: 0.07, vib: 30, vibRate: 25, delay: k * 0.1, pos, muffle, ref: 3 });
  },
  /** A slide whistle (up, or down). */
  slide(pos, up = true, gain = 0.06, muffle = 0) {
    this.tone({ freq: up ? 380 : 1300, toFreq: up ? 1300 : 380, gain, dur: 0.45, attack: 0.02, vib: 8, vibRate: 6, pos, muffle, ref: 4 });
  },
  /** Ta-da! */
  fanfare(gain = 0.05) {
    if (!Number.isFinite(gain)) gain = 0.05;
    [72, 76, 79, 84].forEach((n, k) => { this.tone({ type: 'triangle', freq: hz(n), gain, dur: k === 3 ? 0.6 : 0.16, delay: k * 0.12 }); this.tone({ type: 'square', freq: hz(n), gain: gain * 0.25, dur: k === 3 ? 0.5 : 0.12, delay: k * 0.12 }); });
  },
  /** A party horn. */
  toot(pos = null, f = 520, len = 0.35, gain = 0.06) {
    this.tone({ type: 'sawtooth', freq: f, toFreq: f * 1.04, gain: gain * 0.5, dur: len, attack: 0.02, vib: 12, vibRate: 9, pos, ref: 4 });
    this.tone({ type: 'square', freq: f * 2, gain: gain * 0.15, dur: len, attack: 0.02, pos, ref: 4 });
  },
  /** A sparkle: a few quick high notes. */
  sparkle(pos, gain = 0.035, muffle = 0) {
    for (let k = 0; k < 4; k++) this.bell(pos, hz(88 + [0, 4, 7, 12][k] + (Math.random() < 0.5 ? 0 : 2)), gain, k * 0.06, muffle);
  },
  /** A party popper: a pop and a shower of tinkles. */
  popper(pos, muffle = 0, gain = 1) {
    this.noise({ type: 'bandpass', freq: 1800, Q: 1.2, gain: 0.5 * gain, dur: 0.06, attack: 0.001, pos, muffle, ref: 5 });
    this.tone({ freq: 300, toFreq: 1200, gain: 0.05 * gain, dur: 0.1, pos, muffle, ref: 5 });
    for (let k = 0; k < 8; k++) this.bell(pos, hz(84 + Math.floor(Math.random() * 14)), 0.02 * gain, 0.05 + Math.random() * 0.5, muffle);
  },
  /** A firework: the whistle up, the pop, the crackle, and a sparkle of notes. big: the nuke's. */
  firework(pos, muffle = 0, big = false) {
    const o = { pos, muffle, ref: big ? 14 : 8 };
    const k = big ? 1.6 : 1;
    this.tone({ freq: 700, toFreq: 2100, gain: 0.03 * k, dur: 0.3, attack: 0.02, ...o });
    this.noise({ buf: 'pink', type: 'lowpass', freq: 900, gain: 1.2 * k, dur: 0.5, attack: 0.002, delay: 0.28, ...o });
    this.tone({ freq: 140, toFreq: 60, gain: 0.25 * k, dur: 0.35, delay: 0.28, ...o });
    for (let i = 0; i < (big ? 40 : 18); i++) this.noise({ type: 'highpass', freq: 3500 + Math.random() * 3500, gain: 0.08 * k, dur: 0.015, delay: 0.35 + Math.random() * (big ? 1.6 : 0.8), ...o });
    for (let i = 0; i < (big ? 10 : 5); i++) this.bell(pos, hz(79 + Math.floor(Math.random() * 17)), 0.025 * k, 0.4 + Math.random() * (big ? 1.4 : 0.6), muffle);
  },
  /** A little "yay": a cheer from a crowd of toys. */
  yay(pos = null, gain = 0.05) {
    for (let k = 0; k < 3; k++) this.tone({ type: 'triangle', freq: 500 + k * 130, toFreq: 800 + k * 160, gain, dur: 0.5, attack: 0.05, vib: 14, vibRate: 7, delay: k * 0.03, pos, ref: 4 });
    this.noise({ buf: 'pink', type: 'bandpass', freq: 1600, Q: 0.8, gain: 0.12, dur: 0.6, attack: 0.08, pos, ref: 4 });
  },
  /** A warm "aww": a hug. */
  aww(pos = null, gain = 0.05) {
    for (const n of [64, 67, 72]) this.tone({ freq: hz(n), toFreq: hz(n) * 0.97, gain, dur: 0.9, attack: 0.15, vib: 4, vibRate: 5, pos, ref: 3 });
  },

  // ------------------------------------------------------ in place of the scary ones
  clang(pos, muffle = 0) { this.bonk(pos, muffle, 500 + Math.random() * 300, 0.08); },
  cough(pos = null, muffle = 0) { this.tone({ type: 'triangle', freq: 700, toFreq: 1100, gain: 0.05, dur: 0.18, pos, ref: 3, muffle }); this.tone({ type: 'triangle', freq: 1300, toFreq: 600, gain: 0.06, dur: 0.22, delay: 0.22, pos, ref: 3, muffle }); this.sparkle(pos, 0.025, muffle); }, // (achoo!)
  // (objects: a soft pop and a little sparkle when one breaks; boops for the rest)
  objBreak(pos, mat, muffle = 0) { this.popper(pos, muffle, 0.6); this.sparkle(pos, 0.03, muffle); },
  objLand(pos, mat, muffle = 0, k = 1) { this.boing(pos, 260 + Math.random() * 80, 0.05 * k, muffle); },
  objHurt(pos, mat, muffle = 0) { this.squeak(pos, muffle, 1500 + Math.random() * 400); },
  groan(pos, muffle = 0) { this.boing(pos, 140, 0.05, muffle); },
  zap(pos, muffle = 0) { this.sparkle(pos, 0.03, muffle); },
  whisper(pos) { this.funGiggle(pos, 0.025, 0.3); },
  creak(pos, muffle = 0) { this.squeak(pos, muffle, 900 + Math.random() * 500); },
  chatter(pos, muffle = 0.8) { this.funGiggle(pos, 0.03, muffle); },
  knock(pos, n = 3, muffle = 0) { for (let k = 0; k < n; k++) this.bonk(pos, muffle, 900, 0.08, k * 0.16); },
  slam(pos, muffle = 0) { this.boing(pos, 110, 0.12, muffle); this.bonk(pos, muffle, 300, 0.1); },
  powerDown(pos, surge = false, muffle = 0) { [79, 76, 72].forEach((n, k) => this.bell(pos, hz(n), 0.04, k * 0.1, muffle)); },
  flicker(pos) { this.sparkle(pos, 0.02); },
  blackout() { this.slide(null, false, 0.05); this.aww(null, 0.03); },
  lightsBack() { [72, 76, 79, 84].forEach((n, k) => this.bell(null, hz(n), 0.04, k * 0.08)); },
  ghostShriek(pos) { this.toot(pos, 620, 0.25); this.funGiggle(pos, 0.04); },
  ghostGone(pos) { this.popper(pos, 0, 0.6); },
  jackInBox(pos) { this.boing(pos, 260, 0.1); this.funGiggle(pos); },
  giggle(pos) { this.funGiggle(pos); },
  pop(pos) { this.tone({ freq: 400, toFreq: 1300, gain: 0.06, dur: 0.1, pos, ref: 4 }); this.noise({ type: 'bandpass', freq: 2200, Q: 2, gain: 0.2, dur: 0.04, pos, ref: 4 }); },
  noclip(pos) { this.noise({ buf: 'pink', type: 'bandpass', freq: 400, toFreq: 2400, Q: 1, gain: 0.25, dur: 0.5, attack: 0.15, pos, ref: 5 }); this.sparkle(pos); },
  lunge(pos) { this.tone({ freq: 500, toFreq: 1100, gain: 0.07, dur: 0.4, vib: 30, vibRate: 10, pos, ref: 4 }); },
  swipe(pos) { this.noise({ buf: 'pink', type: 'bandpass', freq: 900, toFreq: 2400, Q: 0.8, gain: 0.2, dur: 0.2, pos, ref: 3 }); },
  hit(pos, head) { if (head) this.boing(pos, 300, 0.1); else this.bonk(pos, 0, 600, 0.1); },
  // (the flamethrower: a party blower. Its loop checks funOn itself: audio.js flameLoop)
  flameIgnite(pos = null, muffle = 0) { this.popper(pos, muffle, 0.6); this.toot(pos, 700, 0.2, 0.05); },
  flameSputter(pos = null, muffle = 0) { this.slide(pos, false, 0.05, muffle); this.sparkle(pos, 0.03, muffle); },
  flameDry(pos = null, muffle = 0) { this.squeak(pos, muffle, 1700); },
  collapse(pos) { this.slide(pos, false, 0.07); this.tone({ type: 'triangle', freq: 300, toFreq: 240, gain: 0.06, dur: 0.4, delay: 0.5, vib: 10, vibRate: 5, pos, ref: 5 }); this.tone({ type: 'triangle', freq: 240, toFreq: 180, gain: 0.06, dur: 0.7, delay: 0.95, vib: 10, vibRate: 5, pos, ref: 5 }); },
  rage(pos) { this.funGiggle(pos); },
  crunch(pos) { this.aww(pos); this.squeak(pos, 0, 1500); },
  gulp(pos = null) { this.aww(pos); this.boing(pos, 220, 0.06); },
  yell(pos) { this.tone({ freq: 600, toFreq: 1100, gain: 0.05, dur: 0.45, vib: 20, vibRate: 8, pos, ref: 4 }); },
  sensed() { [84, 88, 91, 96].forEach((n, k) => this.bell(null, hz(n), 0.04, k * 0.1)); },
  scream() { this.fanfare(0.04); },
  jumpscare() { this.popper(null, 0, 1); this.fanfare(0.04); },
  scareCut() {},
  sting() { this.sparkle(null, 0.03); },
  ringing() {},
  gunshot(pos = null, muffle = 0, gun = 'carbine') {
    // pew! (foam darts and lasers: a little softer for each)
    const o = { pos, muffle, ref: 6 };
    const n = gun === 'shotgun' ? 3 : 1;
    const f = { pistol: 1700, revolver: 1200, sniper: 900, minigun: 2000, rifle: 1500, orbital: 600 }[gun] || 1500;
    for (let k = 0; k < n; k++) this.tone({ type: 'square', freq: f * (1 + k * 0.15), toFreq: f * 0.22, gain: (gun === 'minigun' ? 0.025 : 0.04), dur: gun === 'sniper' ? 0.22 : 0.12, attack: 0.002, delay: k * 0.03, ...o });
    this.noise({ type: 'bandpass', freq: 3000, Q: 2, gain: 0.1, dur: 0.03, ...o });
  },
  boom(pos, muffle = 0) { this.firework(pos, muffle); },
  crack(pos, muffle = 0) { this.popper(pos, muffle, 0.6); },
  rumble(pos, secs = 1, muffle = 0) { for (let t = 0; t < secs; t += 0.09) this.bonk(pos, Math.max(0.4, muffle), 160 + Math.random() * 60, 0.05, t); },
  collapseWalls(pos, muffle = 0) { for (let k = 0; k < 7; k++) this.bonk(pos, muffle, 700 - k * 60, 0.1, k * 0.09); },
  crumble(pos, muffle = 0) { for (let k = 0; k < 4; k++) this.bonk(pos, muffle, 600 - k * 70, 0.08, k * 0.08); },
  crash(pos, muffle = 0) { this.boing(pos, 180, 0.1, muffle); this.bonk(pos, muffle, 400, 0.12, 0.05); },
  howl(pos) { [72, 76, 79, 76, 84].forEach((n, k) => this.tone({ type: 'triangle', freq: hz(n), gain: 0.05, dur: 0.3, attack: 0.03, vib: 6, vibRate: 6, delay: k * 0.22, pos, ref: 8 })); },
  orbitalCharge(pos, secs = 1, muffle = 0) {
    for (let t = 0; t < secs; t += 0.18) this.bell(pos, hz(72 + Math.round((t / secs) * 24)), 0.03, t, muffle);
  },
  orbitalImpact(pos, muffle = 0) { this.firework(pos, muffle, true); },
  nukeBoom() { this.firework(null, 0, true); setTimeout(() => this.yay(null, 0.06), 900); setTimeout(() => this.fanfare(0.05), 1400); },
  sirenWail(urgent = false) { this.toot(null, urgent ? 700 : 520, 0.3, 0.06); },
  heave(pos = null, muffle = 0) { this.tone({ freq: 300, toFreq: 700, gain: 0.07, dur: 0.3, pos, muffle, ref: 5 }); },
  squelch(pos = null) { this.sparkle(pos, 0.04); },
  snarl(pos, muffle = 0) { this.squeak(pos, muffle, 700); },
  toll(pos = null) { [60, 67, 72].forEach((n, k) => this.bell(pos, hz(n), 0.06, k * 0.25)); },
  thump(pos, hand, muffle = 0, heavy = 1) { this.tone({ freq: hand ? 170 : 140, toFreq: 95, gain: 0.06 * Math.min(1.5, heavy), dur: 0.07, pos, muffle, ref: 2 }); },
  bones(pos) { this.pop(pos); },
  bellow(pos) { this.toot(pos, 440, 0.4); },
  glitch(pos) { this.sparkle(pos, 0.025); },
  transform(pos, toMonster) { this.slide(pos, Boolean(toMonster), 0.06); this.sparkle(pos, 0.025); },
  crackle(pos) { if (Math.random() < 0.3) this.bell(pos, hz(91 + Math.floor(Math.random() * 6)), 0.02); },
  liftBreak() { this.boing(null, 150, 0.12); this.bonk(null, 0, 300, 0.15, 0.05); },
  liftGrind() {},
  alarmBell() { this.bell(null, 2600, 0.04); this.bell(null, 3300, 0.035, 0.06); },
  liftStuck() { this.tone({ type: 'triangle', freq: 330, toFreq: 300, gain: 0.06, dur: 0.35, vib: 8, vibRate: 5 }); this.tone({ type: 'triangle', freq: 290, toFreq: 220, gain: 0.06, dur: 0.6, delay: 0.38, vib: 8, vibRate: 5 }); },
  pryCreak(pos = null, p = 0, muffle = 0) { this.squeak(pos, muffle, 700 + p * 600); },
  swat(pos = null, muffle = 0) { this.boing(pos, 240, 0.1, muffle); },
  scratch(pos) { this.bonk(pos, 0, 1100, 0.04); this.bonk(pos, 0, 1000, 0.04, 0.12); },
  huntStarts() { this.fanfare(0.05); },
  final() { [72, 74, 76, 77, 79, 81, 83, 84].forEach((n, k) => this.bell(null, hz(n), 0.04, k * 0.07)); },
  taskBuzz() { this.bonk(null, 0, 250, 0.08); },
};

/** Fun mode's sounds on (this one audio engine) or off again. */
export function setFunSounds(audio, on) {
  if (!audio || Boolean(audio.funOn) === Boolean(on)) return;
  audio.funOn = Boolean(on);
  for (const [k, fn] of Object.entries(FUN_SOUNDS)) { if (on) audio[k] = fn; else delete audio[k]; }
  if (on && audio.ctx && audio.grindG) { const off = Object.getPrototypeOf(audio).liftGrind; if (off) off.call(audio, false); } // (the brakes' grind, if it was going)
  if (!on && audio.funBus && audio.ctx) audio.funBus.gain.setTargetAtTime(0, audio.ctx.currentTime, 0.3);
}
