// Run from Verity — Practice mode's jumpscare: the moment you hit the ground.
//
// Not his true form lunging at you (the game's other scares): his own face, the lemon-yellow ball (engine face.js's
// proportions), bursting up from below where you fell. In a blink it fills the screen, his little eyes stretch into
// tall black ovals, his smile splits into the wide crescent of gritted teeth and then opens into a scream, the picture
// tearing into red and cyan as it shakes; he lunges at you and it cuts to black. About 1.7 s. School-safe: no gore,
// one white hit at the start and one cut to black (never more than three flashes a second).
//
// The scream's made here with Web Audio: a hit (a slam, a sub drop, a dissonant stab), then a voice: buzzing saws and
// breath through moving vowel formants ("aaah" to "eeee"), pitch leaping up and wavering, through a soft clipper and
// a limiter so it's loud without crackling. volume 0..1 (0: no sound at all). out: { ac, master } (core/sound.js
// wake()): played into the site's own context and master volume, like every other sound on the site; muted(): polled
// each frame, so the 🔊 button silences it mid-scream. Without out, a context of its own (tests, a page without one).
//
//   playScare({ container, volume, touch, out, muted }) → Promise (resolves when it's over; a new call cuts off the last one)
//   drawScareFrame(g, w, h, t, seed) — one frame at time t (s), for tests

const DUR = 1.72; // (s)
const TAU = Math.PI * 2;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const ease = (x) => 1 - (1 - x) ** 3;
function rnd(seed) { let s = seed >>> 0 || 1; return () => { s = (Math.imul(s ^ (s >>> 15), 0x2c1b3c6d) + 0x6d2b79f5) >>> 0; return s / 4294967296; }; }

// ------------------------------------------------------------------ the picture
/** The face: centre (cx, cy), radius k. e: eyes stretch 0..1, grin 0..1, open (scream) 0..1. */
function face(g, cx, cy, k, e) {
  const P = (x, y) => [cx + x * k, cy - y * k];
  // lit from below (where you are), like a torch under the chin
  const grd = g.createRadialGradient(cx, cy + k * 0.55, k * 0.05, cx, cy + k * 0.2, k * 1.25);
  grd.addColorStop(0, '#fff7a8'); grd.addColorStop(0.35, '#f5d414'); grd.addColorStop(0.75, '#b88e00'); grd.addColorStop(1, '#4a3400');
  g.fillStyle = grd; g.beginPath(); g.arc(cx, cy, k, 0, TAU); g.fill();
  // the eyes: small upright black ovals, stretching tall and a little apart
  g.fillStyle = '#050505';
  const ew = 0.058 + 0.05 * e.eyes; const eh = 0.12 + 0.2 * e.eyes;
  for (const s of [-1, 1]) { const [x, y] = P((0.2 + 0.03 * e.eyes) * s, 0.2 + 0.04 * e.eyes); g.beginPath(); g.ellipse(x, y, ew * k, eh * k, s * 0.12 * e.eyes, 0, TAU); g.fill(); }
  if (e.eyes > 0.6) { // (a pinprick of light deep in each, staring at you)
    g.fillStyle = `rgba(255,255,255,${(e.eyes - 0.6) * 2.2})`;
    for (const s of [-1, 1]) { const [x, y] = P((0.2 + 0.03 * e.eyes) * s - s * 0.012, 0.2 + 0.04 * e.eyes - 0.05); g.beginPath(); g.arc(x, y, Math.max(1, 0.016 * k), 0, TAU); g.fill(); }
    g.fillStyle = '#050505';
  }
  // the mouth: his U smile (grin 0) to the crescent of gritted teeth (grin 1), opening into a scream
  const gw = 0.76; const open = e.open;
  const yb = (x) => -0.48 - 0.16 * open + (0.43 - 0.05 * open) * (x * x) / (gw * gw); // bottom lip
  const yt = (x) => -0.19 + 0.06 * open + (0.14 + 0.04 * open) * (x * x) / (gw * gw); // top lip
  if (e.grin < 0.5) {
    const m = 1; const w = 0.72; const kk = 0.38 * m; const c = -0.45;
    g.strokeStyle = '#050505'; g.lineWidth = 0.052 * k; g.lineCap = 'round'; g.beginPath();
    for (let i = 0; i <= 40; i++) { const x = -w + (2 * w * i) / 40; const [px, py] = P(x, c + (kk * x * x) / (w * w)); if (i) g.lineTo(px, py); else g.moveTo(px, py); }
    g.stroke();
    return;
  }
  const N = 48;
  const outline = () => { g.beginPath(); for (let i = 0; i <= N; i++) { const x = -gw + (2 * gw * i) / N; const [px, py] = P(x, yt(x)); if (i) g.lineTo(px, py); else g.moveTo(px, py); } for (let i = N; i >= 0; i--) { const x = -gw + (2 * gw * i) / N; const [px, py] = P(x, yb(x)); g.lineTo(px, py); } g.closePath(); };
  // inside: dark, the teeth top and bottom with a gap that opens
  outline(); g.fillStyle = '#120404'; g.fill();
  g.save(); outline(); g.clip();
  const gap = 0.012 + 0.2 * open;
  const ym = (x) => (yt(x) + yb(x)) / 2;
  g.fillStyle = '#f6f1e4';
  g.beginPath(); for (let i = 0; i <= N; i++) { const x = -gw + (2 * gw * i) / N; const [px, py] = P(x, yt(x) + 0.01); if (i) g.lineTo(px, py); else g.moveTo(px, py); } for (let i = N; i >= 0; i--) { const x = -gw + (2 * gw * i) / N; const [px, py] = P(x, ym(x) + gap / 2); g.lineTo(px, py); } g.closePath(); g.fill();
  g.beginPath(); for (let i = 0; i <= N; i++) { const x = -gw + (2 * gw * i) / N; const [px, py] = P(x, yb(x) - 0.01); if (i) g.lineTo(px, py); else g.moveTo(px, py); } for (let i = N; i >= 0; i--) { const x = -gw + (2 * gw * i) / N; const [px, py] = P(x, ym(x) - gap / 2); g.lineTo(px, py); } g.closePath(); g.fill();
  g.strokeStyle = '#1a1208'; g.lineWidth = Math.max(1, 0.018 * k);
  for (let x = -gw + 0.105; x < gw; x += 0.105) { const [ax, ay] = P(x, yt(x)); const [bx, by] = P(x, yb(x)); g.beginPath(); g.moveTo(ax, ay); g.lineTo(bx, by); g.stroke(); }
  g.restore();
  outline(); g.strokeStyle = '#050505'; g.lineWidth = 0.04 * k; g.lineJoin = 'round'; g.stroke();
}

/** One frame of the scare at time t (s) on a w × h canvas context. */
export function drawScareFrame(g, w, h, t, seed = 1) {
  const r = rnd(seed * 7919 + Math.floor(t * 30));
  g.save();
  g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1;
  g.fillStyle = '#000'; g.fillRect(0, 0, w, h);
  const H = Math.min(w, h); const D = Math.max(w, h);
  // the rise: from below the screen to filling it (0 .. 0.16 s), a bounce, then holding and swelling; the lunge at 1.2 s
  const rise = ease(clamp(t / 0.16, 0, 1));
  const bounce = t > 0.16 ? Math.sin(clamp((t - 0.16) / 0.22, 0, 1) * Math.PI) * 0.06 : 0;
  const lunge = t > 1.22 ? ease(clamp((t - 1.22) / 0.24, 0, 1)) : 0;
  const k = H * (0.3 + 0.32 * rise + bounce + 0.04 * clamp((t - 0.4) / 0.8, 0, 1)) * (1 + lunge * 2.6);
  const shake = (t < 0.1 ? 0 : t < 1.45 ? 1 : 0) * H * (0.012 + 0.02 * clamp((t - 0.45) / 0.6, 0, 1));
  const cx = w / 2 + (r() - 0.5) * 2 * shake; const cy = h * 0.5 + (1 - rise) * (h * 0.5 + k) + (r() - 0.5) * 2 * shake - lunge * k * 0.42; // (the lunge: into his open mouth)
  const e = { eyes: clamp((t - 0.12) / 0.25, 0, 1), grin: t > 0.1 ? 1 : 0, open: clamp((t - 0.3) / 0.3, 0, 1) * (0.85 + 0.15 * Math.sin(t * 40)) };
  // a red glow behind him
  const bg = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, D * 0.7);
  bg.addColorStop(0, `rgba(150,0,0,${0.55 * rise})`); bg.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = bg; g.fillRect(0, 0, w, h);
  // the face, its colour torn apart (red one way, cyan the other) as it screams
  const split = H * (0.006 + 0.03 * e.open) * (t > 0.3 ? 1 : 0.3);
  if (split > 0.5) {
    const L = layer(0, w, h); const lg = L.getContext('2d'); lg.setTransform(1, 0, 0, 1, 0, 0); lg.globalCompositeOperation = 'source-over'; lg.clearRect(0, 0, w, h); face(lg, cx, cy, k, e);
    for (const [n, col, dx] of [[1, '#ff1030', -split], [2, '#00e8ff', split]]) {
      const C = layer(n, w, h); const cg = C.getContext('2d'); cg.globalCompositeOperation = 'source-over'; cg.clearRect(0, 0, w, h); cg.drawImage(L, 0, 0);
      cg.globalCompositeOperation = 'source-atop'; cg.fillStyle = col; cg.fillRect(0, 0, w, h);
      g.globalCompositeOperation = 'lighter'; g.globalAlpha = 0.9; g.drawImage(C, dx, 0);
    }
    g.globalCompositeOperation = 'source-over'; g.globalAlpha = 0.9; g.drawImage(L, 0, 0); g.globalAlpha = 1;
  } else face(g, cx, cy, k, e);
  // glitch: slices of the picture slid sideways (a few, now and then)
  if (t > 0.25 && t < 1.45 && r() < 0.65) {
    const n = 2 + Math.floor(r() * 4);
    for (let i = 0; i < n; i++) {
      const sy = Math.floor(r() * h); const sh = Math.max(2, Math.floor(r() * h * 0.06)); const dx = Math.floor((r() - 0.5) * H * 0.12);
      try { g.drawImage(g.canvas, 0, sy, w, sh, dx, sy, w, sh); } catch { /* (a tainted or zero-size canvas: skip) */ }
    }
  }
  // scanlines and a dark red vignette
  g.fillStyle = 'rgba(0,0,0,0.08)'; const step = Math.max(2, Math.round(h / 180)); for (let y = 0; y < h; y += step * 2) g.fillRect(0, y, w, step);
  const vg = g.createRadialGradient(w / 2, h / 2, H * 0.35, w / 2, h / 2, D * 0.75);
  vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(60,0,0,0.85)');
  g.fillStyle = vg; g.fillRect(0, 0, w, h);
  // the hit: one white flash at the start (fading over 0.1 s); the cut to black at the end
  if (t < 0.1) { g.fillStyle = `rgba(255,250,235,${0.85 * (1 - t / 0.1)})`; g.fillRect(0, 0, w, h); }
  if (t >= 1.46) { g.fillStyle = '#000'; g.fillRect(0, 0, w, h); }
  g.restore();
}
const layers = [];
function layer(n, w, h) {
  let c = layers[n]; if (!c) { c = document.createElement('canvas'); layers[n] = c; }
  if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
  return c;
}

// ------------------------------------------------------------------ the sound
let AC = null;
function audio() {
  try {
    if (!AC) { const C = window.AudioContext || window.webkitAudioContext; if (!C) return null; AC = new C(); }
    if (AC.state === 'suspended') AC.resume();
    return AC;
  } catch { return null; }
}
// (only when no context is handed in (playScare's out): the practice hands in the site's own, already woken by a click)
let noiseBuf = null;
function noise(c) {
  if (noiseBuf && noiseBuf.sampleRate === c.sampleRate) return noiseBuf;
  const n = Math.floor(c.sampleRate * 2); noiseBuf = c.createBuffer(1, n, c.sampleRate); const d = noiseBuf.getChannelData(0);
  let b = 0; for (let i = 0; i < n; i++) { const wv = Math.random() * 2 - 1; b = b * 0.6 + wv * 0.4; d[i] = wv * 0.7 + b * 0.3; }
  return noiseBuf;
}
/**
 * The scream into dest on context c (a live one, or an OfflineAudioContext for tests): everything through a limiter,
 * then the volume (after it, so the limiter's make-up gain doesn't undo a quiet setting). Returns its nodes.
 */
export function scream(c, dest, volume) {
  const t = c.currentTime + 0.005; const nodes = [];
  const vol = c.createGain(); vol.gain.value = clamp(volume, 0, 1); vol.connect(dest); nodes.push(vol);
  const lim = c.createDynamicsCompressor();
  lim.threshold.value = -8; lim.knee.value = 4; lim.ratio.value = 14; lim.attack.value = 0.002; lim.release.value = 0.2;
  lim.connect(vol); nodes.push(lim);
  const bus = c.createGain(); bus.gain.value = 0.9; bus.connect(lim); nodes.push(bus);
  const shaper = c.createWaveShaper(); const curve = new Float32Array(1024);
  for (let i = 0; i < curve.length; i++) { const x = (i / 1023) * 2 - 1; curve[i] = Math.tanh(x * 2.6) / Math.tanh(2.6); }
  shaper.curve = curve; shaper.connect(bus); nodes.push(shaper);
  const osc = (type, f, at = t) => { const o = c.createOscillator(); o.type = type; o.frequency.setValueAtTime(f, at); nodes.push(o); return o; };
  const env = (pts, dest) => { const gn = c.createGain(); gn.gain.setValueAtTime(0, t); for (const [dt, v] of pts) gn.gain.linearRampToValueAtTime(v, t + dt); gn.connect(dest); nodes.push(gn); return gn; };
  // 1. the hit: a slam of noise, a sub drop you feel, a stab of clashing notes
  const nz = c.createBufferSource(); nz.buffer = noise(c); nodes.push(nz);
  const hp = c.createBiquadFilter(); hp.type = 'lowpass'; hp.frequency.setValueAtTime(9000, t); hp.frequency.exponentialRampToValueAtTime(300, t + 0.35); nodes.push(hp);
  nz.connect(hp).connect(env([[0.003, 1.1], [0.4, 0]], shaper)); nz.start(t); nz.stop(t + 0.5);
  const sub = osc('sine', 95); sub.frequency.exponentialRampToValueAtTime(28, t + 0.9);
  sub.connect(env([[0.004, 1.2], [0.9, 0]], bus)); sub.start(t); sub.stop(t + 1);
  for (const f of [233, 247, 349, 370, 523, 554]) { const o = osc('square', f); o.connect(env([[0.004, 0.09], [0.12, 0.06], [0.7, 0]], shaper)); o.start(t); o.stop(t + 0.75); }
  // 2. the voice: buzzing saws + breath, pitch leaping 300 → 760 Hz and wavering, through formants moving aah → eee
  const vt = t + 0.05; const vEnd = t + 1.45;
  const src = c.createGain(); src.gain.value = 1; nodes.push(src);
  const pitch = [[0, 300], [0.12, 760], [0.5, 690], [0.9, 820], [1.3, 600], [1.4, 420]];
  for (const [mul, det, type] of [[1, 0, 'sawtooth'], [1.006, 7, 'sawtooth'], [0.5, -4, 'square'], [2.01, 3, 'sawtooth']]) {
    const o = osc(type, pitch[0][1] * mul, vt); o.detune.value = det;
    for (const [dt, f] of pitch.slice(1)) o.frequency.exponentialRampToValueAtTime(f * mul, vt + dt);
    const vib = osc('sine', 7.5 + Math.random() * 2); const vg = c.createGain(); vg.gain.value = 26 * mul; vib.connect(vg).connect(o.frequency); nodes.push(vg);
    const jit = osc('square', 31 + Math.random() * 6); const jg = c.createGain(); jg.gain.value = 9 * mul; jit.connect(jg).connect(o.frequency); nodes.push(jg);
    const lv = c.createGain(); lv.gain.value = type === 'square' ? 0.25 : mul > 1.5 ? 0.18 : 0.4; o.connect(lv).connect(src); nodes.push(lv);
    for (const x of [o, vib, jit]) { x.start(vt); x.stop(vEnd + 0.1); }
  }
  const br = c.createBufferSource(); br.buffer = noise(c); br.loop = true; nodes.push(br);
  const brg = c.createGain(); brg.gain.value = 0.35; br.connect(brg).connect(src); nodes.push(brg); br.start(vt); br.stop(vEnd + 0.1);
  const voice = env([[0.04, 0.9], [0.9, 0.8], [1.25, 0.75], [1.4, 0]], shaper);
  const F = [[[800, 0], [700, 0.5], [450, 1.2]], [[1200, 0], [1900, 0.5], [2300, 1.2]], [[2700, 0], [3000, 0.6], [3200, 1.2]]];
  F.forEach((track, k) => {
    const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = [6, 9, 10][k]; nodes.push(bp);
    bp.frequency.setValueAtTime(track[0][0], vt); for (const [f, dt] of track.slice(1)) bp.frequency.linearRampToValueAtTime(f, vt + dt);
    const fg = c.createGain(); fg.gain.value = [1.6, 1.1, 0.7][k]; nodes.push(fg);
    src.connect(bp).connect(fg).connect(voice);
  });
  return nodes;
}

// ------------------------------------------------------------------ playing it
let current = null;
/** The scare: an overlay in container (drawn each frame), the scream, and a Promise for when it's over. */
export function playScare({ container, volume = 1, touch = false, out = null, muted = null } = {}) {
  if (current) current.stop();
  const host = container || document.body;
  const wrap = document.createElement('div');
  const fixed = host === document.body || getComputedStyle(host).position === 'static';
  wrap.style.cssText = `position:${fixed ? 'fixed' : 'absolute'};inset:0;z-index:2147483000;pointer-events:none;background:#000;overflow:hidden`;
  const cv = document.createElement('canvas'); cv.style.cssText = 'width:100%;height:100%;display:block';
  wrap.appendChild(cv); host.appendChild(wrap);
  const rect = wrap.getBoundingClientRect();
  const dpr = Math.min(touch ? 1 : 1.5, window.devicePixelRatio || 1);
  cv.width = Math.max(64, Math.round((rect.width || window.innerWidth) * dpr)); cv.height = Math.max(64, Math.round((rect.height || window.innerHeight) * dpr));
  const g = cv.getContext('2d');
  const seed = Math.floor(Math.random() * 1e6);
  const start = performance.now();
  let raf = 0; let done = false; let resolveFn; let timer = 0; let nodes = [];
  const draw = () => {
    if (done) return;
    drawScareFrame(g, cv.width, cv.height, (performance.now() - start) / 1000, seed);
    if (muted && nodes[0] && muted()) { try { nodes[0].gain.value = 0; } catch { /* ignore */ } } // (nodes[0]: its volume)
    raf = requestAnimationFrame(draw);
  };
  if (volume > 0) {
    try {
      if (out && out.ac && out.master) { if (out.ac.state === 'suspended') out.ac.resume(); nodes = scream(out.ac, out.master, volume); } else { const c = audio(); nodes = c ? scream(c, c.destination, volume) : []; }
    } catch { nodes = []; }
  }
  draw();
  if (touch && navigator.vibrate) { try { navigator.vibrate([90, 40, 220, 60, 120]); } catch { /* ignore */ } }
  const stop = () => {
    if (done) return; done = true;
    cancelAnimationFrame(raf); clearTimeout(timer);
    for (const n of nodes) { try { if (n.stop) n.stop(); } catch { /* already stopped */ } try { n.disconnect(); } catch { /* ignore */ } }
    nodes = [];
    wrap.remove(); cv.width = cv.height = 0;
    for (const c of layers) if (c) c.width = c.height = 0; // (the colour-split layers' memory)
    if (current && current.stop === stop) current = null;
    resolveFn();
  };
  const promise = new Promise((res) => { resolveFn = res; });
  timer = setTimeout(stop, DUR * 1000); // (not rAF: a hidden tab still finishes)
  current = { stop };
  return promise;
}
export const SCARE_MS = DUR * 1000;
