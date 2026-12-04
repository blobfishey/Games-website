// Granny — the sound of the house, all synthesized with Web Audio (no sound files): rain on the roof and
// windows, wind, thunder, the grandfather clock, creaking floors and doors, your heartbeat, her footsteps
// (positioned in 3D and muffled through walls), whispers, the baby monitor, and the scream.

export class HorrorAudio {
  /** @param core the site's sound module (for the global mute switch) */
  constructor(core) {
    this.core = core;
    this.ctx = null;
    this.fear = 0;
    this.nextBeat = 0;
    this.breath = 0;
    this.nextBreath = 0;
    this.nextTick = 0;
    this.tickFlip = false;
  }

  /** Must run from a click / key press (browsers block audio until then). */
  start() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const c = new AC();
    this.ctx = c;
    this.master = c.createGain();
    this.master.gain.value = 0.9;
    const comp = c.createDynamicsCompressor();
    comp.threshold.value = -14; comp.ratio.value = 4; comp.attack.value = 0.003; comp.release.value = 0.25;
    this.master.connect(comp).connect(c.destination);
    this.white = this.noiseBuffer('white');
    this.pink = this.noiseBuffer('pink');
    this.brown = this.noiseBuffer('brown');
    this.ambience();
  }

  noiseBuffer(kind) {
    const c = this.ctx;
    const len = c.sampleRate * 3;
    const buf = c.createBuffer(1, len, c.sampleRate);
    const d = buf.getChannelData(0);
    let b0 = 0; let b1 = 0; let b2 = 0; let last = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      if (kind === 'white') d[i] = w;
      else if (kind === 'pink') { b0 = 0.99765 * b0 + w * 0.099046; b1 = 0.963 * b1 + w * 0.2965164; b2 = 0.57 * b2 + w * 1.0526913; d[i] = (b0 + b1 + b2 + w * 0.1848) * 0.2; } else { last = (last + 0.02 * w) / 1.02; d[i] = last * 3.5; }
    }
    return buf;
  }

  loop(buf) {
    const s = this.ctx.createBufferSource();
    s.buffer = buf;
    s.loop = true;
    s.loopStart = Math.random();
    s.start(0, Math.random() * 2);
    return s;
  }

  /** Continuous beds: rain (windows + roof), wind, a low dread drone. */
  ambience() {
    const c = this.ctx;
    // rain on glass / outside
    const rain = this.loop(this.pink);
    const rhp = c.createBiquadFilter(); rhp.type = 'highpass'; rhp.frequency.value = 400;
    const rlp = c.createBiquadFilter(); rlp.type = 'lowpass'; rlp.frequency.value = 6500;
    this.rainGain = c.createGain(); this.rainGain.gain.value = 0;
    rain.connect(rhp).connect(rlp).connect(this.rainGain).connect(this.master);
    // the roof (a low drumming, louder upstairs)
    const roof = this.loop(this.brown);
    const roofLp = c.createBiquadFilter(); roofLp.type = 'lowpass'; roofLp.frequency.value = 380;
    this.roofGain = c.createGain(); this.roofGain.gain.value = 0;
    roof.connect(roofLp).connect(this.roofGain).connect(this.master);
    // wind: band-passed noise swept by a slow LFO
    const wind = this.loop(this.brown);
    const wbp = c.createBiquadFilter(); wbp.type = 'bandpass'; wbp.frequency.value = 380; wbp.Q.value = 1.6;
    const lfo = c.createOscillator(); lfo.frequency.value = 0.06;
    const lfoAmt = c.createGain(); lfoAmt.gain.value = 180;
    lfo.connect(lfoAmt).connect(wbp.frequency); lfo.start();
    this.windGain = c.createGain(); this.windGain.gain.value = 0.05;
    const wlfo = c.createOscillator(); wlfo.frequency.value = 0.045;
    const wlfoAmt = c.createGain(); wlfoAmt.gain.value = 0.035;
    wlfo.connect(wlfoAmt).connect(this.windGain.gain); wlfo.start();
    wind.connect(wbp).connect(this.windGain).connect(this.master);
    // dread: two detuned low saws, filtered
    this.dreadGain = c.createGain(); this.dreadGain.gain.value = 0;
    const dlp = c.createBiquadFilter(); dlp.type = 'lowpass'; dlp.frequency.value = 140;
    for (const f of [43.65, 44.2, 65.4]) {
      const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; o.start();
      o.connect(dlp);
    }
    dlp.connect(this.dreadGain).connect(this.master);
    // baby monitor static (positional, switched on when she's out of bed)
    const st = this.loop(this.white);
    const sbp = c.createBiquadFilter(); sbp.type = 'bandpass'; sbp.frequency.value = 2400; sbp.Q.value = 0.8;
    this.monitorGain = c.createGain(); this.monitorGain.gain.value = 0;
    this.monitorPanner = this.panner();
    st.connect(sbp).connect(this.monitorGain).connect(this.monitorPanner);
    this.monitorPanner.connect(this.master);
  }

  panner(pos) {
    const p = this.ctx.createPanner();
    p.panningModel = 'HRTF';
    p.distanceModel = 'inverse';
    p.refDistance = 1.3;
    p.maxDistance = 50;
    p.rolloffFactor = 1.3;
    if (pos) this.placeNode(p, pos);
    return p;
  }

  placeNode(p, pos) {
    if (p.positionX) { p.positionX.value = pos[0]; p.positionY.value = pos[1]; p.positionZ.value = pos[2]; } else p.setPosition(pos[0], pos[1], pos[2]);
  }

  /** Output chain for a one-shot: optional 3D position and muffling (walls in the way). */
  out(o = {}) {
    const c = this.ctx;
    let node = this.master;
    if (o.pos) { const p = this.panner(o.pos); p.connect(node); node = p; }
    if (o.muffle) {
      const lp = c.createBiquadFilter(); lp.type = 'lowpass';
      lp.frequency.value = 18000 - 17000 * Math.min(1, o.muffle);
      lp.connect(node); node = lp;
    }
    return node;
  }

  noise({ buf = 'white', dur = 0.2, gain = 0.3, type = 'bandpass', freq = 1000, toFreq = null, Q = 1, attack = 0.002, delay = 0, rate = 1, ...o }) {
    if (!this.ctx) return;
    const c = this.ctx;
    const t = c.currentTime + delay;
    const s = c.createBufferSource();
    s.buffer = this[buf];
    s.playbackRate.value = rate;
    const f = c.createBiquadFilter();
    f.type = type; f.Q.value = Q;
    f.frequency.setValueAtTime(freq, t);
    if (toFreq) f.frequency.exponentialRampToValueAtTime(toFreq, t + dur);
    const g = c.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(gain, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f).connect(g).connect(this.out(o));
    s.start(t, Math.random() * 2);
    s.stop(t + dur + 0.05);
  }

  tone({ type = 'sine', freq = 220, toFreq = null, gain = 0.2, dur = 0.3, attack = 0.005, delay = 0, vib = 0, vibRate = 6, detune = 0, ...o }) {
    if (!this.ctx) return;
    const c = this.ctx;
    const t = c.currentTime + delay;
    const osc = c.createOscillator();
    osc.type = type;
    osc.detune.value = detune;
    osc.frequency.setValueAtTime(freq, t);
    if (toFreq) osc.frequency.exponentialRampToValueAtTime(toFreq, t + dur);
    if (vib) {
      const l = c.createOscillator(); l.frequency.value = vibRate;
      const lg = c.createGain(); lg.gain.value = vib;
      l.connect(lg).connect(osc.frequency); l.start(t); l.stop(t + dur + 0.05);
    }
    const g = c.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(gain, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g).connect(this.out(o));
    osc.start(t);
    osc.stop(t + dur + 0.05);
  }

  // ---------------------------------------------------------- per frame
  setListener(pos, fwd) {
    if (!this.ctx) return;
    const L = this.ctx.listener;
    if (L.positionX) {
      L.positionX.value = pos[0]; L.positionY.value = pos[1]; L.positionZ.value = pos[2];
      L.forwardX.value = fwd[0]; L.forwardY.value = fwd[1]; L.forwardZ.value = fwd[2];
      L.upX.value = 0; L.upY.value = 1; L.upZ.value = 0;
    } else {
      L.setPosition(pos[0], pos[1], pos[2]);
      L.setOrientation(fwd[0], fwd[1], fwd[2], 0, 1, 0);
    }
  }

  /**
   * s: { rain 0..1, roof 0..1, fear 0..1, dread 0..1, breath 0..1, clockPos, clockMuffle, monitor 0..1, monitorPos }
   */
  update(dt, s) {
    if (!this.ctx) return;
    const c = this.ctx;
    const now = c.currentTime;
    this.master.gain.setTargetAtTime(this.core && this.core.muted ? 0 : 0.9, now, 0.1);
    this.rainGain.gain.setTargetAtTime(0.03 + s.rain * 0.13, now, 0.4);
    this.roofGain.gain.setTargetAtTime(0.05 + s.roof * 0.18, now, 0.4);
    this.dreadGain.gain.setTargetAtTime(s.dread * 0.09, now, 0.6);
    this.monitorGain.gain.setTargetAtTime(s.monitor * (0.05 + Math.random() * 0.08), now, 0.05);
    if (s.monitorPos) this.placeNode(this.monitorPanner, s.monitorPos);
    // heartbeat
    this.fear = s.fear;
    if (s.fear > 0.08 && now >= this.nextBeat) {
      const bpm = 58 + s.fear * 92;
      this.nextBeat = now + 60 / bpm;
      const g = 0.25 + s.fear * 0.6;
      this.tone({ freq: 58, toFreq: 40, gain: g, dur: 0.16, attack: 0.008 });
      this.tone({ freq: 52, toFreq: 36, gain: g * 0.7, dur: 0.18, attack: 0.008, delay: 0.17 });
    }
    // breathing when you're out of breath or terrified
    if (s.breath > 0.15 && now >= this.nextBreath) {
      const len = 1.1 - s.breath * 0.45;
      this.nextBreath = now + len * 2.1;
      this.noise({ buf: 'pink', freq: 900, toFreq: 1400, Q: 0.7, gain: 0.05 + s.breath * 0.12, dur: len, attack: len * 0.6 });
      this.noise({ buf: 'pink', freq: 1300, toFreq: 700, Q: 0.7, gain: 0.04 + s.breath * 0.1, dur: len * 1.1, attack: 0.05, delay: len * 1.05 });
    }
    // the grandfather clock in the hall
    if (s.clockPos && now >= this.nextTick) {
      this.nextTick = now + 1;
      this.tickFlip = !this.tickFlip;
      this.noise({ freq: this.tickFlip ? 3200 : 2600, Q: 6, gain: 0.22, dur: 0.05, pos: s.clockPos, muffle: s.clockMuffle });
      this.tone({ freq: this.tickFlip ? 1900 : 1600, gain: 0.05, dur: 0.04, pos: s.clockPos, muffle: s.clockMuffle });
    }
  }

  // ------------------------------------------------------------ one-shots
  /** surface: 'wood' | 'carpet' | 'tile'. weight: 0..1 (sneaking → running). */
  footstep(surface, pos, weight = 0.5, muffle = 0, bare = false) {
    const v = 0.08 + weight * 0.2;
    if (surface === 'carpet') { this.noise({ buf: 'pink', type: 'lowpass', freq: 420, gain: v * 0.8, dur: 0.12, pos, muffle }); return; }
    if (surface === 'tile') {
      this.noise({ type: 'highpass', freq: bare ? 900 : 1800, gain: v * (bare ? 0.6 : 1), dur: 0.05, pos, muffle });
      this.noise({ freq: 600, Q: 2, gain: v * 0.6, dur: 0.07, pos, muffle });
      return;
    }
    this.noise({ buf: 'pink', freq: bare ? 380 : 520 + Math.random() * 200, Q: 1.4, gain: v, dur: 0.09, pos, muffle });
    this.tone({ freq: 72 + Math.random() * 12, toFreq: 48, gain: v * 0.9, dur: 0.1, pos, muffle });
    if (Math.random() < 0.18) this.creak(pos, 0.5 + weight * 0.5, muffle);
  }

  /** An old floorboard (or the whole house) creaking. */
  creak(pos, vol = 1, muffle = 0) {
    const f = 160 + Math.random() * 160;
    const dur = 0.25 + Math.random() * 0.6;
    this.noise({ buf: 'white', freq: f, toFreq: f * (0.7 + Math.random() * 0.5), Q: 28, gain: 0.5 * vol, dur, attack: 0.03, pos, muffle });
    this.tone({ type: 'sawtooth', freq: f * 0.5, toFreq: f * 0.42, gain: 0.025 * vol, dur, vib: 6, vibRate: 22, pos, muffle });
  }

  door(pos, open, slow = false, muffle = 0) {
    if (open || Math.random() < 0.5) {
      const dur = slow ? 1.6 : 0.8;
      this.tone({ type: 'sawtooth', freq: 120 + Math.random() * 40, toFreq: 260 + Math.random() * 80, gain: 0.05, dur, attack: 0.05, vib: 18, vibRate: 31, pos, muffle });
      this.noise({ freq: 700, toFreq: 1300, Q: 18, gain: 0.25, dur, attack: 0.08, pos, muffle });
    }
    if (!open) {
      this.noise({ buf: 'brown', type: 'lowpass', freq: 260, gain: 0.8, dur: 0.3, delay: slow ? 0.2 : 0.05, pos, muffle });
      this.tone({ freq: 70, toFreq: 45, gain: 0.35, dur: 0.25, delay: slow ? 0.2 : 0.05, pos, muffle });
    }
    this.noise({ type: 'highpass', freq: 2500, gain: 0.12, dur: 0.03, delay: open ? 0 : 0.08, pos, muffle }); // latch
  }

  /** A door slammed hard (or a hiding place thrown open). */
  slam(pos, muffle = 0) {
    this.noise({ buf: 'brown', type: 'lowpass', freq: 420, gain: 1.4, dur: 0.5, pos, muffle });
    this.tone({ freq: 62, toFreq: 38, gain: 0.8, dur: 0.45, pos, muffle });
    this.noise({ type: 'bandpass', freq: 1800, Q: 2, gain: 0.35, dur: 0.08, pos, muffle });
    this.noise({ buf: 'pink', type: 'bandpass', freq: 900, Q: 3, gain: 0.15, dur: 0.6, delay: 0.05, pos, muffle }); // rattle
  }

  /** Slow knocks on a door. */
  knock(pos, n = 3, muffle = 0) {
    for (let i = 0; i < n; i++) {
      const d = i * (0.55 + Math.random() * 0.25);
      this.noise({ buf: 'brown', type: 'lowpass', freq: 520, gain: 0.9, dur: 0.16, delay: d, pos, muffle });
      this.tone({ freq: 95, toFreq: 60, gain: 0.35, dur: 0.15, delay: d, pos, muffle });
    }
  }

  /** A low piano note or two, as if someone leaned on the keys. */
  piano(pos, muffle = 0) {
    const notes = [[55, 0], [58.27, 0.02], [82.41, 0.3]];
    for (const [f, d] of notes.slice(0, 2 + Math.floor(Math.random() * 2))) {
      for (const [k, g] of [[1, 0.3], [2.003, 0.12], [3.01, 0.06], [4.02, 0.03]]) {
        this.tone({ type: k === 1 ? 'triangle' : 'sine', freq: f * k, gain: g, dur: 3.5 / k + 1, attack: 0.004, delay: d, pos, muffle });
      }
      this.noise({ freq: 1200, Q: 1, gain: 0.05, dur: 0.05, delay: d, pos, muffle }); // hammer
    }
  }

  locked(pos) {
    for (const d of [0, 0.12, 0.22]) this.noise({ type: 'bandpass', freq: 1400, Q: 3, gain: 0.25, dur: 0.06, delay: d, pos });
    this.noise({ buf: 'brown', type: 'lowpass', freq: 200, gain: 0.4, dur: 0.2, delay: 0.05, pos });
  }

  click(pos) {
    this.noise({ type: 'highpass', freq: 3000, gain: 0.3, dur: 0.02, pos });
    this.tone({ freq: 900, gain: 0.04, dur: 0.03, pos });
  }

  flashlight(on) {
    this.noise({ type: 'highpass', freq: on ? 2600 : 2000, gain: 0.35, dur: 0.025 });
    this.noise({ type: 'bandpass', freq: 1200, Q: 4, gain: 0.15, dur: 0.04, delay: 0.015 });
  }

  paper() {
    for (let i = 0; i < 6; i++) this.noise({ type: 'highpass', freq: 2500 + Math.random() * 3000, gain: 0.08 + Math.random() * 0.08, dur: 0.06 + Math.random() * 0.08, delay: i * 0.05 + Math.random() * 0.03 });
  }

  battery() {
    this.noise({ type: 'bandpass', freq: 3000, Q: 3, gain: 0.3, dur: 0.04 });
    this.noise({ type: 'bandpass', freq: 2200, Q: 3, gain: 0.25, dur: 0.05, delay: 0.12 });
  }

  thunder(strength = 1, delay = 1) {
    const g = 0.5 + strength * 0.6;
    if (strength > 0.8) this.noise({ buf: 'white', type: 'highpass', freq: 1200, gain: g * 0.4, dur: 0.4, delay: delay * 0.3 });
    for (let k = 0; k < 4; k++) this.noise({ buf: 'brown', type: 'lowpass', freq: 220 - k * 30, gain: g * (1 - k * 0.18), dur: 2.6 + k * 0.8, attack: 0.08 + k * 0.1, delay: delay + k * 0.35 + Math.random() * 0.3 });
  }

  /** Hushed whispering from somewhere (formant-filtered noise, chopped into syllables). */
  whisper(pos, muffle = 0) {
    const n = 5 + Math.floor(Math.random() * 6);
    let t = 0;
    for (let i = 0; i < n; i++) {
      const dur = 0.08 + Math.random() * 0.18;
      const f1 = 600 + Math.random() * 900; const f2 = 1800 + Math.random() * 1400;
      this.noise({ freq: f1, Q: 8, gain: 0.12, dur, attack: dur * 0.4, delay: t, pos, muffle });
      this.noise({ freq: f2, Q: 10, gain: 0.08, dur, attack: dur * 0.4, delay: t, pos, muffle });
      if (Math.random() < 0.3) this.noise({ type: 'highpass', freq: 5000, gain: 0.1, dur: 0.12, delay: t + dur, pos, muffle }); // "sss"
      t += dur + 0.03 + Math.random() * 0.12;
    }
  }

  /** A slow hummed tune, from her room. */
  hum(pos, muffle = 0) {
    const notes = [0, 3, 7, 5, 3, 2, 0, -2];
    let t = 0;
    for (const n of notes.slice(0, 4 + Math.floor(Math.random() * 4))) {
      const f = 196 * 2 ** (n / 12);
      const dur = 0.5 + Math.random() * 0.4;
      this.tone({ freq: f, gain: 0.06, dur, attack: 0.15, delay: t, vib: 3, vibRate: 5, pos, muffle });
      this.tone({ type: 'triangle', freq: f * 2, gain: 0.015, dur, attack: 0.15, delay: t, pos, muffle });
      t += dur * 0.9;
    }
  }

  /** Joints cracking as she rearranges herself. */
  bones(pos, muffle = 0) {
    for (let i = 0; i < 3 + Math.floor(Math.random() * 3); i++) {
      this.noise({ type: 'highpass', freq: 2000 + Math.random() * 2500, gain: 0.25, dur: 0.012 + Math.random() * 0.01, delay: i * (0.04 + Math.random() * 0.08), pos, muffle });
    }
  }

  /** Musical sting: you turn around and she's right there. */
  sting(vol = 1) {
    const base = 110;
    for (const [r, d] of [[1, 0], [1.059, 7], [1.5, -5], [2.12, 3], [0.5, 0]]) {
      this.tone({ type: 'sawtooth', freq: base * r, gain: 0.07 * vol, dur: 2.2, attack: 0.01, detune: d * 4 });
    }
    this.noise({ buf: 'white', type: 'highpass', freq: 3000, gain: 0.18 * vol, dur: 0.6, attack: 0.005 });
    this.tone({ freq: 55, toFreq: 30, gain: 0.5 * vol, dur: 1.4 });
  }

  /** The jump scare. mild: quieter and shorter. */
  scream(mild = false) {
    const v = mild ? 0.35 : 1;
    const dur = mild ? 0.7 : 1.5;
    for (const f of [520, 690, 830, 1100]) {
      this.tone({ type: 'sawtooth', freq: f, toFreq: f * 0.72, gain: 0.09 * v, dur, attack: 0.01, vib: f * 0.06, vibRate: 34 + Math.random() * 10 });
    }
    this.noise({ buf: 'white', type: 'bandpass', freq: 2500, Q: 0.8, gain: 0.45 * v, dur: dur * 0.9, attack: 0.005 });
    this.noise({ buf: 'brown', type: 'lowpass', freq: 180, gain: 0.9 * v, dur: 1.2, attack: 0.005 });
    this.tone({ freq: 48, toFreq: 26, gain: 0.7 * v, dur: 1.4 });
  }

  /** Bell for the grandfather clock striking the hour. */
  chime(count, pos, muffle = 0) {
    for (let i = 0; i < count; i++) {
      for (const [r, g] of [[1, 0.2], [2.76, 0.06], [5.4, 0.03]]) this.tone({ freq: 392 * r, gain: g, dur: 2.6, attack: 0.004, delay: i * 1.6, pos, muffle });
    }
  }

  /** Power going down / coming back. */
  power(on) {
    if (on) { this.tone({ freq: 60, toFreq: 120, gain: 0.08, dur: 0.6 }); this.noise({ type: 'highpass', freq: 3000, gain: 0.1, dur: 0.05 }); } else {
      this.tone({ type: 'sawtooth', freq: 120, toFreq: 40, gain: 0.08, dur: 0.9 });
      this.noise({ type: 'highpass', freq: 2500, gain: 0.15, dur: 0.04 });
    }
  }

  dispose() {
    if (this.ctx) this.ctx.close().catch(() => {});
    this.ctx = null;
  }
}
