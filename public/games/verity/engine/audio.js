// Verity — the sound of the 31st floor, all synthesized with Web Audio (no sound files): air handling and
// fluorescent buzz, server fans, rain on the glass, thunder, wind through a broken window, footsteps on carpet,
// stone and vinyl; Verity's chime, hum, bounce and glitches; the tall one's hands and feet on the floor, his
// breathing, his bones, doors torn off, glass breaking; the emergency alarm he calls "the night"; the cores
// powering down; and his song: an old gramophone tune (original, in the style of the hold music from his support
// line) that plays when the tall one is near. His voice is the browser's speech synthesis (see Voice).

export class OfficeAudio {
  /** @param core the site's sound module (for the global mute switch) */
  constructor(core) {
    this.core = core;
    this.ctx = null;
    this.nextBeat = 0;
    this.nextBreath = 0;
    this.song = { on: false, next: 0, bar: 0, beat: 0, gain: null };
  }

  /** Must run from a click / key press (browsers block audio until then). */
  start() {
    if (this.ctx) { if (this.ctx.state !== 'running' && this.ctx.state !== 'closed') { const r = this.ctx.resume(); if (r && r.catch) r.catch(() => {}); } return; } // (Safari: 'interrupted' after the iPad sleeps or the tab's switched)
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
    this.songChain();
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
    s.start(0, Math.random() * 2);
    return s;
  }

  /** The beds: air handling, the lights' buzz, rain on the glass, wind (once a window's gone), server fans, dread. */
  ambience() {
    const c = this.ctx;
    const g = (v = 0) => { const n = c.createGain(); n.gain.value = v; return n; };
    // HVAC: a steady low rush through the ceiling vents
    const hv = this.loop(this.brown);
    const hlp = c.createBiquadFilter(); hlp.type = 'lowpass'; hlp.frequency.value = 520;
    this.hvacGain = g(0.06);
    hv.connect(hlp).connect(this.hvacGain).connect(this.master);
    // the fluorescent / LED driver buzz (only with the power on)
    this.buzzGain = g(0);
    const blp = c.createBiquadFilter(); blp.type = 'bandpass'; blp.frequency.value = 240; blp.Q.value = 3;
    for (const [f, a] of [[120, 1], [240, 0.5], [360, 0.25]]) {
      const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; o.start();
      const og = g(a); o.connect(og).connect(blp);
    }
    blp.connect(this.buzzGain).connect(this.master);
    // rain on the glass
    const rain = this.loop(this.pink);
    const rhp = c.createBiquadFilter(); rhp.type = 'highpass'; rhp.frequency.value = 500;
    const rlp = c.createBiquadFilter(); rlp.type = 'lowpass'; rlp.frequency.value = 7000;
    this.rainGain = g(0);
    rain.connect(rhp).connect(rlp).connect(this.rainGain).connect(this.master);
    // wind howling in through a broken pane (positional)
    const wind = this.loop(this.brown);
    const wbp = c.createBiquadFilter(); wbp.type = 'bandpass'; wbp.frequency.value = 420; wbp.Q.value = 1.4;
    const lfo = c.createOscillator(); lfo.frequency.value = 0.09;
    const lfoAmt = g(200); lfo.connect(lfoAmt).connect(wbp.frequency); lfo.start();
    this.windGain = g(0);
    this.windPanner = this.panner();
    this.windPanner.refDistance = 3;
    wind.connect(wbp).connect(this.windGain).connect(this.windPanner).connect(this.master);
    const wrain = this.loop(this.white);
    const wrhp = c.createBiquadFilter(); wrhp.type = 'highpass'; wrhp.frequency.value = 1800;
    const wrg = g(0.35);
    wrain.connect(wrhp).connect(wrg).connect(this.windGain);
    // server fans (positional, the server room)
    const fan = this.loop(this.pink);
    const fbp = c.createBiquadFilter(); fbp.type = 'bandpass'; fbp.frequency.value = 900; fbp.Q.value = 0.5;
    this.fanGain = g(0);
    this.fanPanner = this.panner();
    this.fanPanner.refDistance = 2;
    fan.connect(fbp).connect(this.fanGain).connect(this.fanPanner).connect(this.master);
    const whine = c.createOscillator(); whine.frequency.value = 4100; whine.start();
    const wg = g(0.004); whine.connect(wg).connect(this.fanGain);
    // dread: detuned low saws, filtered (his presence)
    this.dreadGain = g(0);
    const dlp = c.createBiquadFilter(); dlp.type = 'lowpass'; dlp.frequency.value = 150;
    for (const f of [41.2, 41.9, 61.7]) { const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; o.start(); o.connect(dlp); }
    dlp.connect(this.dreadGain).connect(this.master);
    // his hum as a ball: soft, electronic, positional
    this.humGain = g(0);
    this.humPanner = this.panner();
    const h1 = c.createOscillator(); h1.frequency.value = 196; h1.start();
    const h2 = c.createOscillator(); h2.type = 'triangle'; h2.frequency.value = 392.6; h2.start();
    const hlfo = c.createOscillator(); hlfo.frequency.value = 0.7; hlfo.start();
    const hlfoG = g(3); hlfo.connect(hlfoG).connect(h1.frequency);
    const hg2 = g(0.25); h2.connect(hg2).connect(this.humGain);
    h1.connect(this.humGain);
    this.humGain.connect(this.humPanner).connect(this.master);
    // the tall one breathing: slow, wet, ragged (positional)
    const br = this.loop(this.pink);
    const brbp = c.createBiquadFilter(); brbp.type = 'bandpass'; brbp.frequency.value = 520; brbp.Q.value = 1.2;
    this.breathMod = g(0);
    const brLfo = c.createOscillator(); brLfo.frequency.value = 0.38; brLfo.start();
    const brAmt = g(0.5); brLfo.connect(brAmt).connect(this.breathMod.gain);
    this.monsterGain = g(0);
    this.monsterPanner = this.panner();
    br.connect(brbp).connect(this.breathMod).connect(this.monsterGain).connect(this.monsterPanner).connect(this.master);
  }

  panner(pos) {
    const p = this.ctx.createPanner();
    p.panningModel = 'HRTF';
    p.distanceModel = 'inverse';
    p.refDistance = 1.3;
    p.maxDistance = 60;
    p.rolloffFactor = 1.2;
    if (pos) this.placeNode(p, pos);
    return p;
  }

  placeNode(p, pos) {
    // (a bad position must never throw in the middle of a frame: it stops that frame being drawn)
    if (!pos || !Number.isFinite(pos[0]) || !Number.isFinite(pos[1]) || !Number.isFinite(pos[2])) return;
    if (p.positionX) { p.positionX.value = pos[0]; p.positionY.value = pos[1]; p.positionZ.value = pos[2]; } else p.setPosition(pos[0], pos[1], pos[2]);
  }

  /** Output chain for a one-shot: optional 3D position and muffling (walls in the way). */
  out(o = {}) {
    const c = this.ctx;
    let node = o.bus || this.master;
    if (o.pos) { const p = this.panner(o.pos); if (o.ref) p.refDistance = o.ref; p.connect(node); node = p; }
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

  tone({ type = 'sine', freq = 220, toFreq = null, gain = 0.2, dur = 0.3, attack = 0.005, delay = 0, vib = 0, vibRate = 6, detune = 0, release = null, ...o }) {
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
    if (release) { g.gain.setValueAtTime(gain, t + dur - release); g.gain.linearRampToValueAtTime(0.0001, t + dur); } else g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g).connect(this.out(o));
    osc.start(t);
    osc.stop(t + dur + 0.05);
  }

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
   * s: { power, rain, fear, dread, breath, fanPos, fanNear, windPos, wind, humPos, hum, monsterPos, monster,
   *      song: { on, pos, muffle } }
   */
  update(dt, s) {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    this.master.gain.setTargetAtTime(this.core && this.core.muted ? 0 : 0.9, now, 0.1);
    this.hvacGain.gain.setTargetAtTime(s.power ? 0.06 : 0.0, now, 0.8);
    this.buzzGain.gain.setTargetAtTime(s.power ? 0.006 : 0, now, 0.05);
    this.rainGain.gain.setTargetAtTime(0.025 + s.rain * 0.1, now, 0.4);
    this.windGain.gain.setTargetAtTime(s.wind ? 0.5 : 0, now, 0.5);
    if (s.windPos) this.placeNode(this.windPanner, s.windPos);
    this.fanGain.gain.setTargetAtTime(s.fan || 0, now, 0.4);
    if (s.fanPos) this.placeNode(this.fanPanner, s.fanPos);
    this.dreadGain.gain.setTargetAtTime(s.dread * 0.1, now, 0.6);
    this.humGain.gain.setTargetAtTime(s.hum ? 0.012 : 0, now, 0.15);
    if (s.humPos) this.placeNode(this.humPanner, s.humPos);
    this.monsterGain.gain.setTargetAtTime(s.monster ? 0.6 : 0, now, 0.3);
    if (s.monsterPos) this.placeNode(this.monsterPanner, s.monsterPos);
    this.updateSong(s.song || {});
    // heartbeat
    if (s.fear > 0.08 && now >= this.nextBeat) {
      const bpm = 58 + s.fear * 95;
      this.nextBeat = now + 60 / bpm;
      const g = 0.25 + s.fear * 0.6;
      this.tone({ freq: 58, toFreq: 40, gain: g, dur: 0.16, attack: 0.008 });
      this.tone({ freq: 52, toFreq: 36, gain: g * 0.7, dur: 0.18, attack: 0.008, delay: 0.17 });
    }
    // breathing when you're winded or terrified
    if (s.breath > 0.15 && now >= this.nextBreath) {
      const len = 1.1 - s.breath * 0.45;
      this.nextBreath = now + len * 2.1;
      this.noise({ buf: 'pink', freq: 900, toFreq: 1400, Q: 0.7, gain: 0.05 + s.breath * 0.12, dur: len, attack: len * 0.6 });
      this.noise({ buf: 'pink', freq: 1300, toFreq: 700, Q: 0.7, gain: 0.04 + s.breath * 0.1, dur: len * 1.1, attack: 0.05, delay: len * 1.05 });
    }
  }

  // ------------------------------------------------------------ his song
  /** The gramophone: a band-limited, slightly overdriven, wobbling chain with crackle, placed where he is. */
  songChain() {
    const c = this.ctx;
    this.songBus = c.createGain();
    const hp = c.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 320;
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 3200;
    const peak = c.createBiquadFilter(); peak.type = 'peaking'; peak.frequency.value = 1400; peak.gain.value = 6; peak.Q.value = 1;
    const shaper = c.createWaveShaper();
    const curve = new Float32Array(1024);
    for (let i = 0; i < 1024; i++) { const x = (i / 1023) * 2 - 1; curve[i] = Math.tanh(x * 2.2) / Math.tanh(2.2); }
    shaper.curve = curve;
    this.songGain = c.createGain(); this.songGain.gain.value = 0;
    this.songMuffle = c.createBiquadFilter(); this.songMuffle.type = 'lowpass'; this.songMuffle.frequency.value = 18000;
    this.songPanner = this.panner();
    this.songPanner.refDistance = 2.5;
    this.songPanner.rolloffFactor = 0.9;
    this.songBus.connect(hp).connect(peak).connect(shaper).connect(lp).connect(this.songMuffle).connect(this.songGain).connect(this.songPanner).connect(this.master);
    // surface noise and crackle
    const hiss = this.loop(this.white);
    const hbp = c.createBiquadFilter(); hbp.type = 'bandpass'; hbp.frequency.value = 2400; hbp.Q.value = 0.6;
    const hg = c.createGain(); hg.gain.value = 0.012;
    hiss.connect(hbp).connect(hg).connect(this.songMuffle);
  }

  updateSong(o) {
    const c = this.ctx;
    const now = c.currentTime;
    const on = Boolean(o.on);
    this.songGain.gain.setTargetAtTime(on ? (o.gain ?? 1) * 0.55 : 0, now, on ? 0.4 : 0.6);
    if (o.pos) this.placeNode(this.songPanner, o.pos);
    this.songMuffle.frequency.setTargetAtTime(18000 - 15000 * Math.min(1, o.muffle || 0), now, 0.2);
    if (!on && !this.song.on) return;
    if (on && !this.song.on) { this.song.next = now + 0.1; this.song.step = 0; }
    this.song.on = on;
    if (!on) return;
    // schedule the next half second of notes
    const beat = 60 / 104;
    while (this.song.next < now + 0.5) {
      this.songStep(this.song.step, this.song.next, beat);
      this.song.next += beat / 2;
      this.song.step = (this.song.step + 1) % (SONG_BARS * 8);
      if (Math.random() < 0.18) this.songCrackle(this.song.next - now);
    }
  }

  /** One eighth-note step of the tune: melody, an oom-pah bass and chords, a little wow on the pitch. */
  songStep(step, t, beat) {
    const bar = Math.floor(step / 8); const pos = step % 8;
    const wow = 1 + Math.sin(t * 0.55 * 2 * Math.PI) * 0.004;
    const mel = MELODY_AT.get(step);
    if (mel) {
      const f = 261.63 * 2 ** (mel.n / 12) * wow;
      const d = mel.len * beat;
      this.songNote(f, d, t, 0.13, 'triangle', 5.5);
      this.songNote(f * 2.003, d, t, 0.03, 'sine', 5.5);
    }
    const ch = CHORDS[bar % CHORDS.length];
    if (pos === 0 || pos === 4) this.songNote(65.41 * 2 ** (ch[pos === 0 ? 0 : 1] / 12) * wow, beat * 0.9, t, 0.16, 'triangle', 0, true);
    if (pos === 2 || pos === 6) for (const n of ch.slice(2)) this.songNote(261.63 * 2 ** (n / 12) * wow, beat * 0.4, t, 0.04, 'square', 0, true);
  }

  songNote(f, dur, t, gain, type, vibRate, pluck = false) {
    const c = this.ctx;
    const osc = c.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(f, t);
    if (vibRate) {
      const l = c.createOscillator(); l.frequency.value = vibRate;
      const lg = c.createGain(); lg.gain.value = f * 0.006;
      l.connect(lg).connect(osc.frequency); l.start(t); l.stop(t + dur + 0.1);
    }
    const g = c.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(gain, t + (pluck ? 0.004 : 0.03));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur * (pluck ? 0.9 : 1.05));
    osc.connect(g).connect(this.songBus);
    osc.start(t);
    osc.stop(t + dur * 1.1 + 0.05);
  }

  /** The record's crackle, through the song's speaker (was also called crackle: the shorting-out one below won). */
  songCrackle(delay) {
    const c = this.ctx;
    const t = c.currentTime + Math.max(0, delay);
    const s = c.createBufferSource(); s.buffer = this.white;
    const g = c.createGain(); g.gain.setValueAtTime(0.2 + Math.random() * 0.3, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.004 + Math.random() * 0.01);
    s.connect(g).connect(this.songMuffle);
    s.start(t, Math.random() * 2); s.stop(t + 0.03);
  }

  // ------------------------------------------------------------ one-shots
  /** surface: 'carpet' | 'stone' | 'vinyl' | 'concrete' | 'raised' | 'tile'. weight: 0..1 (sneaking → running). */
  footstep(surface, pos, weight = 0.5, muffle = 0) {
    const v = 0.08 + weight * 0.2;
    if (surface === 'carpet') { this.noise({ buf: 'pink', type: 'lowpass', freq: 380, gain: v * 0.75, dur: 0.11, pos, muffle }); return; }
    if (surface === 'raised') { // hollow floor tiles over cables
      this.noise({ buf: 'pink', freq: 300, Q: 2, gain: v * 1.1, dur: 0.14, pos, muffle });
      this.tone({ freq: 140 + Math.random() * 30, toFreq: 90, gain: v * 0.6, dur: 0.12, pos, muffle });
      return;
    }
    const hard = surface === 'stone' || surface === 'tile' || surface === 'concrete';
    this.noise({ type: 'highpass', freq: hard ? 1600 : 1100, gain: v * (hard ? 0.9 : 0.6), dur: 0.05, pos, muffle });
    this.noise({ freq: hard ? 700 : 500, Q: 2, gain: v * 0.6, dur: 0.07, pos, muffle });
    if (surface === 'vinyl' && Math.random() < 0.3) this.noise({ type: 'bandpass', freq: 3500, Q: 4, gain: v * 0.25, dur: 0.04, delay: 0.03, pos, muffle }); // squeak
  }

  /** The tall one's hand or foot coming down: a heavy, flat slap and a thud. */
  thump(pos, hand, muffle = 0, heavy = 1, pitch = 1) { // (pitch: × every frequency; a small one of him patters higher)
    this.noise({ buf: 'brown', type: 'lowpass', freq: (hand ? 300 : 220) * pitch, gain: 0.55 * heavy, dur: 0.22 / Math.sqrt(pitch), pos, muffle, ref: 2 });
    this.tone({ freq: (hand ? 70 : 55) * pitch, toFreq: 38 * pitch, gain: 0.32 * heavy, dur: 0.2 / Math.sqrt(pitch), pos, muffle, ref: 2 });
    if (hand) this.noise({ buf: 'pink', type: 'bandpass', freq: 1500 * pitch, Q: 1.5, gain: 0.12 * heavy, dur: 0.05, pos, muffle, ref: 2 });
    if (Math.random() < 0.25) this.bones(pos, muffle);
  }

  bones(pos, muffle = 0) {
    for (let i = 0; i < 2 + Math.floor(Math.random() * 4); i++) {
      this.noise({ type: 'highpass', freq: 1800 + Math.random() * 2600, gain: 0.3, dur: 0.012 + Math.random() * 0.012, delay: i * (0.03 + Math.random() * 0.08), pos, muffle });
    }
  }

  /** A shout from the tall one: a low, distorted bellow under his words. */
  bellow(pos, muffle = 0, len = 1, pitch = 1, gain = 1) { // (pitch: × every frequency; gain: × how loud)
    for (const f0 of [92, 138, 184]) { const f = f0 * pitch; this.tone({ type: 'sawtooth', freq: f, toFreq: f * 0.8, gain: 0.07 * gain, dur: 0.9 * len, attack: 0.04, vib: f * 0.05, vibRate: 9, pos, muffle, ref: 3 }); }
    this.noise({ buf: 'pink', type: 'bandpass', freq: 700 * pitch, Q: 1.2, gain: 0.25 * gain, dur: 0.9 * len, attack: 0.05, pos, muffle, ref: 3 });
  }

  /** A door torn off its hinges. */
  doorBreak(pos, muffle = 0) {
    this.noise({ buf: 'brown', type: 'lowpass', freq: 600, gain: 1.6, dur: 0.6, pos, muffle, ref: 3 });
    this.tone({ freq: 60, toFreq: 30, gain: 0.9, dur: 0.5, pos, muffle, ref: 3 });
    for (let i = 0; i < 7; i++) this.noise({ type: 'bandpass', freq: 900 + Math.random() * 2400, Q: 3, gain: 0.35, dur: 0.05 + Math.random() * 0.08, delay: Math.random() * 0.25, pos, muffle, ref: 3 }); // splinters
    this.noise({ buf: 'brown', type: 'lowpass', freq: 300, gain: 1.0, dur: 0.4, delay: 0.55, pos, muffle, ref: 3 }); // it hits the floor
    this.noise({ type: 'bandpass', freq: 2600, Q: 2, gain: 0.3, dur: 0.3, delay: 0.1, pos, muffle, ref: 3 }); // hinge screws
  }

  /** A window pane breaking: a crack, then the glass coming down. */
  glass(pos) {
    this.noise({ type: 'highpass', freq: 2500, gain: 1.2, dur: 0.12, pos, ref: 4 });
    this.noise({ buf: 'brown', type: 'lowpass', freq: 400, gain: 1.1, dur: 0.5, pos, ref: 4 });
    for (let i = 0; i < 26; i++) {
      const d = 0.05 + Math.random() * 1.1;
      this.tone({ freq: 2600 + Math.random() * 5000, gain: 0.04 + Math.random() * 0.06, dur: 0.05 + Math.random() * 0.25, delay: d, pos, ref: 4 });
      this.noise({ type: 'bandpass', freq: 4000 + Math.random() * 4000, Q: 6, gain: 0.1, dur: 0.04, delay: d, pos, ref: 4 });
    }
  }

  /** "The night": a blaring two-tone emergency alert, then data chirps. long: the full thing at three. */
  alarm(long = false) {
    const dur = long ? 7 : 3.2;
    const step = 0.24;
    for (let t = 0; t < dur; t += step) {
      const hi = Math.round(t / step) % 2 === 0;
      this.tone({ type: 'square', freq: hi ? 960 : 720, gain: 0.09, dur: step, attack: 0.004, release: 0.01, delay: t });
      this.tone({ type: 'sine', freq: hi ? 1920 : 1440, gain: 0.04, dur: step, attack: 0.004, release: 0.01, delay: t });
    }
    for (let i = 0; i < 18; i++) this.tone({ type: 'square', freq: Math.random() < 0.5 ? 2083 : 1563, gain: 0.05, dur: 0.035, attack: 0.002, release: 0.005, delay: dur + 0.15 + i * 0.04 });
  }

  /** His little assistant chime before he speaks. */
  chime(pos) {
    for (const [f, d] of [[659.25, 0], [880, 0.12]]) {
      this.tone({ freq: f, gain: 0.06, dur: 0.6, attack: 0.004, delay: d, pos });
      this.tone({ freq: f * 2.76, gain: 0.012, dur: 0.3, attack: 0.002, delay: d, pos });
    }
  }

  /** A rubber ball bouncing (out of the box). */
  bounce(pos, h = 1) {
    this.tone({ freq: 150, toFreq: 90, gain: 0.35 * h, dur: 0.12, pos });
    this.noise({ buf: 'pink', type: 'bandpass', freq: 700, Q: 1, gain: 0.15 * h, dur: 0.06, pos });
  }

  /** He pops up somewhere new. */
  pop(pos) {
    this.tone({ type: 'square', freq: 300, toFreq: 1400, gain: 0.04, dur: 0.12, pos });
    this.glitch(pos, 0.4);
  }

  /** Digital tearing: when he changes form, or the screens glitch. */
  glitch(pos, len = 1) {
    for (let i = 0; i < 10 * len; i++) {
      const d = Math.random() * 0.5 * len;
      this.tone({ type: 'square', freq: 80 + Math.random() * 1800, gain: 0.05, dur: 0.02 + Math.random() * 0.05, attack: 0.001, release: 0.005, delay: d, pos });
      if (Math.random() < 0.4) this.noise({ type: 'highpass', freq: 3000, gain: 0.12, dur: 0.03, delay: d, pos });
    }
  }

  /** The change: a rising, tearing roar. */
  transform(pos, toMonster) {
    this.glitch(pos, 1.6);
    if (toMonster) {
      this.tone({ type: 'sawtooth', freq: 70, toFreq: 220, gain: 0.25, dur: 1.4, attack: 0.3, pos, ref: 3 });
      this.noise({ buf: 'brown', type: 'lowpass', freq: 200, toFreq: 900, gain: 0.8, dur: 1.5, attack: 0.4, pos, ref: 3 });
      this.bones(pos);
      setTimeout(() => this.bones(pos), 400);
      setTimeout(() => this.bones(pos), 900);
    } else this.tone({ freq: 880, toFreq: 220, gain: 0.08, dur: 0.6, pos });
  }

  /** The jump scare. mild: quieter and shorter. */
  scream(mild = false) {
    const v = mild ? 0.35 : 1;
    const dur = mild ? 0.7 : 1.5;
    for (const f of [180, 240, 330, 460]) this.tone({ type: 'sawtooth', freq: f, toFreq: f * 0.6, gain: 0.12 * v, dur, attack: 0.01, vib: f * 0.08, vibRate: 30 + Math.random() * 12 });
    this.noise({ buf: 'white', type: 'bandpass', freq: 1800, Q: 0.7, gain: 0.5 * v, dur: dur * 0.9, attack: 0.005 });
    this.noise({ buf: 'brown', type: 'lowpass', freq: 160, gain: 1.0 * v, dur: 1.2, attack: 0.005 });
    this.tone({ freq: 44, toFreq: 24, gain: 0.8 * v, dur: 1.4 });
  }

  /**
   * Being caught: a hit, then his shriek coming out of something electronic (clipped, and chopping up like a
   * broken speaker halfway through), a metal screech, and a sub drop you feel. mild: a lot quieter and shorter.
   */
  jumpscare(mild = false) {
    if (!this.ctx) return;
    const c = this.ctx;
    const t = c.currentTime;
    const v = mild ? 0.35 : 1;
    const dur = mild ? 0.9 : 1.55;
    const shaper = c.createWaveShaper();
    const curve = new Float32Array(1024);
    for (let i = 0; i < curve.length; i++) curve[i] = Math.tanh((i / (curve.length - 1) * 2 - 1) * 7);
    shaper.curve = curve;
    shaper.oversample = '2x';
    const gate = c.createGain();
    gate.gain.setValueAtTime(1, t);
    if (!mild) {
      for (let k = 0; k < 12; k++) gate.gain.setValueAtTime(k % 2 ? 1 : 0.12, t + 0.55 + k * 0.05);
      gate.gain.setValueAtTime(1, t + 1.15);
    }
    const bus = c.createGain();
    bus.gain.value = 0.5 * v;
    shaper.connect(gate).connect(bus).connect(this.master);
    // the shriek: detuned saws that leap up, then sag, with a fast ugly wobble
    for (const [f, det] of [[640, 0], [960, 11], [1280, -9], [480, 5], [1720, 3]]) {
      const o = c.createOscillator();
      o.type = 'sawtooth';
      o.detune.value = det * 3;
      o.frequency.setValueAtTime(f * 0.5, t);
      o.frequency.exponentialRampToValueAtTime(f, t + 0.09);
      o.frequency.exponentialRampToValueAtTime(f * 0.72, t + dur);
      const l = c.createOscillator(); l.frequency.value = 34 + Math.random() * 10;
      const lg = c.createGain(); lg.gain.value = f * 0.07;
      l.connect(lg).connect(o.frequency);
      const g = c.createGain();
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(0.2, t + 0.012);
      g.gain.setValueAtTime(0.2, t + dur * 0.6);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g).connect(shaper);
      o.start(t); l.start(t); o.stop(t + dur + 0.05); l.stop(t + dur + 0.05);
    }
    this.noise({ buf: 'white', type: 'bandpass', freq: 2600, toFreq: 1400, Q: 1.1, gain: 0.8, dur: dur * 0.95, attack: 0.004, bus: shaper }); // the rasp in it
    // the hit
    this.noise({ buf: 'white', type: 'highpass', freq: 2200, gain: 1.0 * v, dur: 0.14, attack: 0.001 });
    this.noise({ buf: 'brown', type: 'lowpass', freq: 240, gain: 1.6 * v, dur: 0.8, attack: 0.002 });
    this.tone({ freq: 72, toFreq: 24, gain: 1.1 * v, dur: 1.4, attack: 0.002 });
    // metal on metal underneath
    this.noise({ buf: 'white', type: 'bandpass', freq: 5600, toFreq: 2900, Q: 10, gain: 0.6 * v, dur: 1.2, attack: 0.03 });
  }

  /** The pulse pistol going off: a whine as it charges, a hard electric crack, and a thump. pos: null = yours. */
  pulseShot(pos = null) {
    const o = pos ? { pos, ref: 4 } : {};
    this.tone({ type: 'sawtooth', freq: 900, toFreq: 3400, gain: 0.07, dur: 0.07, attack: 0.005, ...o });
    this.noise({ buf: 'white', type: 'highpass', freq: 1800, gain: 1.0, dur: 0.09, attack: 0.001, delay: 0.06, ...o });
    this.tone({ type: 'square', freq: 1900, toFreq: 160, gain: 0.16, dur: 0.32, attack: 0.002, delay: 0.06, ...o });
    this.noise({ buf: 'brown', type: 'lowpass', freq: 260, gain: 1.3, dur: 0.4, attack: 0.002, delay: 0.06, ...o });
    this.tone({ freq: 90, toFreq: 40, gain: 0.7, dur: 0.35, attack: 0.002, delay: 0.06, ...o });
  }

  /** The pulse hitting him: a burst of electricity and a boom. */
  pulseHit(pos) {
    const o = { pos, ref: 5 };
    this.noise({ buf: 'white', type: 'bandpass', freq: 4200, toFreq: 900, Q: 0.8, gain: 1.1, dur: 0.6, attack: 0.002, ...o });
    this.noise({ buf: 'brown', type: 'lowpass', freq: 200, gain: 1.4, dur: 0.9, attack: 0.002, ...o });
    this.tone({ freq: 60, toFreq: 28, gain: 0.9, dur: 1.0, attack: 0.002, ...o });
    this.glitch(pos, 1.4);
  }

  /** Him on the floor, shorting out: a crackle (call it now and then). */
  crackle(pos) {
    const n = 2 + Math.floor(Math.random() * 4);
    for (let i = 0; i < n; i++) {
      const d = Math.random() * 0.25;
      this.noise({ buf: 'white', type: 'highpass', freq: 2500 + Math.random() * 3000, gain: 0.2 + Math.random() * 0.25, dur: 0.02 + Math.random() * 0.04, attack: 0.001, delay: d, pos });
      if (Math.random() < 0.4) this.tone({ type: 'square', freq: 120 + Math.random() * 200, gain: 0.05, dur: 0.05, attack: 0.001, delay: d, pos });
    }
  }

  /** The cut to black at the end of a jump scare. */
  scareCut() {
    this.slam(null, 0);
    this.glitch(null, 0.6);
  }

  sting(vol = 1) {
    for (const [r, d] of [[1, 0], [1.059, 7], [1.5, -5], [2.12, 3], [0.5, 0]]) this.tone({ type: 'sawtooth', freq: 110 * r, gain: 0.07 * vol, dur: 2.2, attack: 0.01, detune: d * 4 });
    this.noise({ buf: 'white', type: 'highpass', freq: 3000, gain: 0.18 * vol, dur: 0.6, attack: 0.005 });
    this.tone({ freq: 55, toFreq: 30, gain: 0.5 * vol, dur: 1.4 });
  }

  door(pos, open, muffle = 0) {
    this.noise({ type: 'bandpass', freq: open ? 1600 : 1300, Q: 3, gain: 0.16, dur: 0.05, pos, muffle }); // the latch
    if (open) this.noise({ buf: 'pink', freq: 500, toFreq: 300, Q: 1, gain: 0.08, dur: 0.6, attack: 0.1, pos, muffle });
    else {
      this.noise({ buf: 'brown', type: 'lowpass', freq: 260, gain: 0.7, dur: 0.28, delay: 0.05, pos, muffle });
      this.tone({ freq: 70, toFreq: 45, gain: 0.3, dur: 0.22, delay: 0.05, pos, muffle });
    }
  }

  slam(pos, muffle = 0) {
    this.noise({ buf: 'brown', type: 'lowpass', freq: 420, gain: 1.3, dur: 0.5, pos, muffle });
    this.tone({ freq: 62, toFreq: 38, gain: 0.7, dur: 0.45, pos, muffle });
  }

  knock(pos, n = 3, muffle = 0) {
    for (let i = 0; i < n; i++) {
      const d = i * (0.5 + Math.random() * 0.2);
      this.noise({ buf: 'brown', type: 'lowpass', freq: 520, gain: 0.9, dur: 0.16, delay: d, pos, muffle });
      this.tone({ freq: 95, toFreq: 60, gain: 0.35, dur: 0.15, delay: d, pos, muffle });
    }
  }

  locked(pos) {
    this.noise({ type: 'bandpass', freq: 900, Q: 2, gain: 0.3, dur: 0.08, pos });
    this.tone({ type: 'square', freq: 180, gain: 0.04, dur: 0.25, pos }); // the maglock's buzz
  }

  /** The maglock letting go: a heavy relay and the hum stopping. */
  maglock(pos) {
    this.noise({ buf: 'brown', type: 'lowpass', freq: 500, gain: 1.1, dur: 0.3, pos, ref: 3 });
    this.noise({ type: 'bandpass', freq: 1800, Q: 4, gain: 0.4, dur: 0.06, pos, ref: 3 });
    this.tone({ type: 'sawtooth', freq: 120, toFreq: 40, gain: 0.08, dur: 0.6, pos, ref: 3 });
  }

  /** A core shutting down: the handle, a relay, fans spinning down, a falling whine. */
  coreDown(pos) {
    this.noise({ type: 'bandpass', freq: 1200, Q: 3, gain: 0.5, dur: 0.07, pos, ref: 2 });
    this.noise({ buf: 'brown', type: 'lowpass', freq: 400, gain: 0.8, dur: 0.25, delay: 0.08, pos, ref: 2 });
    this.tone({ type: 'sawtooth', freq: 900, toFreq: 60, gain: 0.08, dur: 2.2, delay: 0.1, pos, ref: 2 });
    this.noise({ buf: 'pink', freq: 1200, toFreq: 150, Q: 0.7, gain: 0.3, dur: 2.6, attack: 0.05, delay: 0.1, pos, ref: 2 });
  }

  /** The handle being pulled while you hold E: a rising strain. f: 0..1. */
  strain(pos, f) {
    this.noise({ type: 'bandpass', freq: 400 + f * 1600, Q: 6, gain: 0.05 + f * 0.06, dur: 0.12, pos });
  }

  /** A phone buzzing (he's talking to you through yours). */
  buzz() {
    for (const d of [0, 0.22]) this.tone({ type: 'square', freq: 170, gain: 0.03, dur: 0.15, delay: d });
  }

  click(pos) {
    this.noise({ type: 'highpass', freq: 3000, gain: 0.3, dur: 0.02, pos });
    this.tone({ freq: 900, gain: 0.04, dur: 0.03, pos });
  }

  flashlight(on) {
    this.noise({ type: 'highpass', freq: on ? 2600 : 2000, gain: 0.25, dur: 0.02 });
    this.tone({ freq: on ? 1800 : 1400, gain: 0.03, dur: 0.04 });
  }

  paper() {
    for (let i = 0; i < 6; i++) this.noise({ type: 'highpass', freq: 2500 + Math.random() * 3000, gain: 0.08 + Math.random() * 0.08, dur: 0.06 + Math.random() * 0.08, delay: i * 0.05 + Math.random() * 0.03 });
  }

  battery() {
    this.tone({ freq: 880, gain: 0.05, dur: 0.12 });
    this.tone({ freq: 1320, gain: 0.05, dur: 0.18, delay: 0.1 });
  }

  thunder(strength = 1, delay = 1) {
    const g = 0.5 + strength * 0.6;
    if (strength > 0.8) this.noise({ buf: 'white', type: 'highpass', freq: 1200, gain: g * 0.35, dur: 0.4, delay: delay * 0.3 });
    for (let k = 0; k < 4; k++) this.noise({ buf: 'brown', type: 'lowpass', freq: 220 - k * 30, gain: g * (1 - k * 0.18), dur: 2.6 + k * 0.8, attack: 0.08 + k * 0.1, delay: delay + k * 0.35 + Math.random() * 0.3 });
  }

  power(on) {
    if (on) { this.tone({ freq: 60, toFreq: 120, gain: 0.08, dur: 0.6 }); this.noise({ type: 'highpass', freq: 3000, gain: 0.1, dur: 0.05 }); return; }
    this.tone({ type: 'sawtooth', freq: 120, toFreq: 30, gain: 0.12, dur: 1.4 });
    this.noise({ buf: 'brown', type: 'lowpass', freq: 300, gain: 0.6, dur: 0.6 });
    this.noise({ type: 'highpass', freq: 2500, gain: 0.15, dur: 0.04 });
  }

  /** The elevator call button: it lights, and nothing comes. */
  ding(pos) {
    this.tone({ freq: 1046.5, gain: 0.06, dur: 1.2, pos });
    this.tone({ freq: 784, gain: 0.06, dur: 1.4, delay: 0.25, pos });
  }

  dispose() {
    if (this.ctx) this.ctx.close().catch(() => {});
    this.ctx = null;
  }
}

// ---------------------------------------------------------------- the song
// An original old-timey tune (C major, 4/4, ~104 bpm). Notes: [semitones from middle C, length in beats].
const MELODY = [
  [[4, 1], [7, 1], [12, 2]], [[11, 1], [9, 1], [7, 2]], [[9, 1], [7, 0.5], [4, 0.5], [5, 1], [9, 1]], [[7, 4]],
  [[4, 1], [7, 1], [12, 1], [16, 1]], [[14, 1.5], [12, 0.5], [9, 2]], [[7, 1], [4, 1], [2, 1], [6, 1]], [[7, 4]],
  [[12, 1], [11, 1], [9, 1], [7, 1]], [[5, 1], [9, 1], [14, 2]], [[12, 1], [9, 1], [7, 1], [4, 1]], [[2, 3], [7, 1]],
  [[4, 1], [7, 1], [12, 2]], [[16, 1], [14, 1], [12, 1], [9, 1]], [[7, 1.5], [4, 0.5], [2, 1], [7, 1]], [[0, 4]],
];
const SONG_BARS = MELODY.length;
const MELODY_AT = new Map();
MELODY.forEach((bar, b) => {
  let at = 0;
  for (const [n, len] of bar) { MELODY_AT.set(b * 8 + Math.round(at * 2), { n, len }); at += len; }
});
/** Per bar: bass on 1, bass on 3, then the chord tones (semitones from middle C). */
const CHORDS = [
  [0, 7, 4, 7, 12], [7, 2, 5, 7, 11], [5, 0, 5, 9, 12], [0, 7, 4, 7, 12],
  [0, 7, 4, 7, 12], [2, 9, 6, 9, 12], [7, 2, 5, 7, 11], [7, 2, 5, 7, 11],
  [4, 11, 4, 8, 11], [5, 0, 5, 9, 12], [9, 4, 4, 9, 12], [7, 2, 5, 7, 11],
  [0, 7, 4, 7, 12], [5, 0, 5, 8, 12], [7, 2, 5, 7, 11], [0, 7, 4, 7, 12],
];

// ---------------------------------------------------------------- his voice
const VOICE_PREFS = ['Daniel', 'Arthur', 'Microsoft Guy Online', 'Microsoft Ryan Online', 'Microsoft Andrew Online', 'Google UK English Male', 'Aaron', 'Evan', 'Nathan', 'Tom', 'Alex', 'Microsoft David', 'Microsoft Mark', 'Fred', 'Male'];
const MOOD_VOICE = {
  happy: [1.3, 1.04], excited: [1.45, 1.1], neutral: [1.05, 0.98], thinking: [1.0, 0.92], suspicious: [0.9, 0.9], jealous: [0.85, 0.9],
  hurt: [0.95, 0.86], sad: [0.85, 0.82], angry: [0.6, 1.08], creepy: [0.7, 0.82], furious: [0.45, 1.12],
};

/**
 * Verity's voice: the browser's speech synthesis, with a male voice if there is one, pitched by his mood. Lines
 * queue; onWord fires as he talks (to move his mouth).
 */
export class Voice {
  constructor() {
    this.ok = typeof window !== 'undefined' && 'speechSynthesis' in window;
    this.enabled = true;
    this.voices = [];
    this.queue = [];
    this.speaking = false;
    this.onStart = null; this.onEnd = null; this.onWord = null;
    if (this.ok) {
      const pickAll = () => { this.voices = window.speechSynthesis.getVoices() || []; this.pick(); };
      pickAll();
      window.speechSynthesis.addEventListener?.('voiceschanged', pickAll);
    }
  }

  pick() {
    const en = this.voices.filter((v) => /^en(-|_|$)/i.test(v.lang));
    this.his = null;
    for (const name of VOICE_PREFS) {
      const v = en.find((x) => x.name.includes(name));
      if (v) { this.his = v; break; }
    }
    if (!this.his) this.his = en.find((v) => /male/i.test(v.name) && !/female/i.test(v.name)) || en[0] || this.voices[0] || null;
    this.others = en.filter((v) => v !== this.his);
  }

  /** A different voice for someone he's imitating (stable per name). */
  voiceFor(name) {
    const list = this.others && this.others.length ? this.others : this.voices;
    if (!list.length) return null;
    let h = 0;
    for (const ch of String(name)) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
    return list[h % list.length];
  }

  /** o: { mood, kind: 'talk' | 'shout' | 'muffled' | 'mimic', volume 0..1, as: name, pitch: × his pitch (1) } */
  say(text, o = {}) {
    if (!this.ok || !this.enabled || !text) return;
    if (this.queue.length > 3) this.queue.shift();
    this.queue.push({ text, o });
    if (!this.speaking) this.next();
  }

  next() {
    const item = this.queue.shift();
    if (!item) { this.speaking = false; return; }
    this.speaking = true;
    const { text, o } = item;
    const u = new SpeechSynthesisUtterance(text);
    const [pitch, rate] = MOOD_VOICE[o.mood] || MOOD_VOICE.neutral;
    if (o.kind === 'mimic') {
      u.voice = this.voiceFor(o.as || 'x');
      u.pitch = 0.9 + ((text.length % 5) * 0.08);
      u.rate = 0.95;
    } else {
      u.voice = this.his;
      u.pitch = Math.min(2, (o.kind === 'shout' ? Math.min(pitch, 0.35) : o.kind === 'muffled' ? 1.15 : pitch) * (o.pitch || 1)); // (o.pitch: × it, for a small one of him)
      u.rate = o.kind === 'shout' ? 1.05 : rate;
    }
    u.volume = Math.max(0, Math.min(1, (o.volume ?? 1) * (o.kind === 'muffled' ? 0.45 : 1)));
    u.onstart = () => this.onStart && this.onStart(o);
    u.onboundary = () => this.onWord && this.onWord(o);
    const done = () => { if (this.onEnd) this.onEnd(o); this.next(); };
    u.onend = done;
    u.onerror = done;
    try { window.speechSynthesis.speak(u); } catch { done(); }
  }

  stop() {
    this.queue = [];
    this.speaking = false;
    if (this.ok) try { window.speechSynthesis.cancel(); } catch { /* ignore */ }
  }
}

/**
 * Speech to text (hold V): the browser's own recognizer, where there is one. onText(final), onPartial(text).
 * (Chrome sends the audio to its speech service; Safari uses Apple's.)
 */
export class Ears {
  constructor() {
    const SR = typeof window !== 'undefined' && (window.SpeechRecognition || window.webkitSpeechRecognition);
    this.ok = Boolean(SR);
    this.SR = SR;
    this.listening = false;
    this.onText = null; this.onPartial = null; this.onState = null;
  }

  start() {
    if (!this.ok || this.listening) return;
    const r = new this.SR();
    r.lang = navigator.language || 'en-US';
    r.interimResults = true;
    r.continuous = true;
    r.maxAlternatives = 1;
    let finalText = '';
    r.onresult = (e) => {
      let partial = '';
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const res = e.results[i];
        if (res.isFinal) finalText += res[0].transcript; else partial += res[0].transcript;
      }
      if (this.onPartial) this.onPartial((finalText + ' ' + partial).trim());
    };
    r.onerror = (e) => { if (this.onState) this.onState('error', e.error); };
    r.onend = () => {
      this.listening = false;
      if (this.onState) this.onState('end');
      const t = finalText.trim();
      if (t && this.onText) this.onText(t);
    };
    this.rec = r;
    try {
      r.start();
      this.listening = true;
      if (this.onState) this.onState('start');
    } catch {
      this.listening = false;
    }
  }

  stop() {
    if (this.rec && this.listening) try { this.rec.stop(); } catch { /* ignore */ }
  }
}
