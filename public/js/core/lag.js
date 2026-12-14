// A ping that stays high: ask the player to let the game check why, measure, and ease things for them only. Works in
// every game (app.js imports it). The server's half, and what the numbers mean: server/core/Lag.js.
//
// Without asking: when the ping's high the server is told ('lag:slow'), so it stops queueing old snapshots for this
// connection. With a yes: about 20 s of measuring beside the game, a verdict in a line or two, and fixes (fewer
// updates, lower graphics, trying WebSocket again) that can be undone, and come off again if things recover.

import { net, store } from './net.js';

const HIGH = 200; // (ms)
const KEY = 'bullis.lag'; // (this tab's answer: 'no' or 'yes': never asked twice in a session)
const answered = () => { try { return sessionStorage.getItem(KEY); } catch { return null; } };
const remember = (v) => { try { sessionStorage.setItem(KEY, v); } catch { /* (fine) */ } };
const median = (a, q = 0.5) => (a.length ? a.slice().sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(a.length * q))] : undefined);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const inRound = () => store.state.room?.status === 'playing';
const wire = () => net.socket.io.engine;

const recent = [];
let slow = false; // (the server's been told)
let calm = 0; // (when the ping last became fine)
let applied = null; // the fixes on now: { lite, graphics, websocket }
let verdictFix = null; // what the check chose
let eased = false; // (taken off once already: a relapse puts them back for good)
let busy = false;
let card = null;

store.on('pingSample', (ms) => {
  recent.push(ms);
  if (recent.length > 6) recent.shift();
  const bad = recent.slice(-5).filter((x) => x > HIGH).length;
  if (!slow && (ms > 700 || (recent.length > 1 && recent.slice(-2).every((x) => x > 350)))) { slow = true; net.send('lag:slow', { on: true }); }
  if (bad >= 4 && !busy && !card && !answered() && !document.hidden) ask();
  if (ms > HIGH) calm = 0; else calm ||= Date.now();
  // recovered for a minute and a half: take the changes off (once; if it comes back, they stay)
  if (applied && !eased && calm && Date.now() - calm > 90_000) { eased = true; apply(null); note('Your connection recovered, so the lag changes are off again.'); }
  else if (!applied && eased && verdictFix && bad >= 4) { apply(verdictFix); note('The lag is back, so the changes are on again.'); }
});
// (the server forgets with the connection)
net.on('connect', () => { if (slow) net.send('lag:slow', { on: true }); if (applied) apply(applied); });
let drops = 0;
net.on('disconnect', () => { drops++; });

// ------------------------------------------------------------ the card (never takes the mouse or the keys)

const style = document.createElement('style');
style.textContent = `
.lag-card { position: fixed; z-index: 100000; right: 12px; top: 64px; width: min(310px, calc(100vw - 24px)); padding: 12px 14px;
  border-radius: 12px; background: rgba(18, 20, 40, 0.95); color: #fff; font: 14px/1.4 system-ui, sans-serif;
  border: 1px solid rgba(255, 255, 255, 0.18); box-shadow: 0 8px 28px rgba(0, 0, 0, 0.4); touch-action: manipulation; }
.lag-card b { display: block; margin-bottom: 4px; }
.lag-card .lag-row { display: flex; gap: 8px; margin-top: 10px; }
.lag-card button { flex: 1; min-height: 40px; border: 0; border-radius: 8px; font: inherit; font-weight: 600; cursor: pointer; background: #3a3f6b; color: #fff; }
.lag-card button.go { background: #3ddc84; color: #08210f; }
.lag-card .lag-wait { display: none; margin-top: 8px; opacity: 0.75; font-size: 12px; }
.lag-card.locked { pointer-events: none; opacity: 0.85; width: min(240px, 60vw); font-size: 12px; }
.lag-card.locked .lag-row { display: none; }
.lag-card.locked .lag-wait { display: block; }`;
document.head.append(style);

const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
/** In a full-screen game only what's inside it shows. */
const place = () => {
  if (!card) return;
  const home = document.fullscreenElement || document.webkitFullscreenElement || document.body;
  if (card.parentNode !== home) home.append(card);
  card.classList.toggle('locked', Boolean(document.pointerLockElement));
};
for (const ev of ['fullscreenchange', 'webkitfullscreenchange', 'pointerlockchange']) document.addEventListener(ev, place);

function close() { if (card) card.remove(); card = null; }

function show(title, text, buttons = []) {
  close();
  card = el('div', 'lag-card');
  card.setAttribute('role', 'status');
  card.append(el('b', '', title), el('div', '', text));
  if (buttons.length) {
    const row = el('div', 'lag-row');
    for (const [label, fn, cls] of buttons) {
      const b = el('button', cls, label);
      b.type = 'button';
      b.tabIndex = -1; // (Space and Enter belong to the game)
      b.onclick = () => { close(); fn(); };
      row.append(b);
    }
    card.append(row, el('div', 'lag-wait', 'No need to stop: answer when your mouse is free (Esc, or after the round).'));
  }
  // (a tap or click on it stays on it: not a shot, not a look round)
  for (const ev of ['pointerdown', 'mousedown', 'mouseup', 'touchstart', 'click']) card.addEventListener(ev, (e) => e.stopPropagation());
  place();
}

/** A line that goes away by itself. */
function note(text) {
  show('📶 Connection', text);
  const mine = card;
  setTimeout(() => { if (card === mine) close(); }, 7000);
}

function ask() {
  show('📶 Your ping is high', 'Run a 20 second check to find out why? It looks at technical performance only (connection speed and delay, how busy this computer is, browser and graphics chip), and the result is saved for the game\'s staff with your player name.', [
    ['Run the check', () => { remember('yes'); check(); }, 'go'],
    ['No thanks', () => remember('no')],
  ]);
}

// ------------------------------------------------------------ measuring

/** Round trips outside the game's connection, timed off the main thread (so a busy page doesn't count against them). */
function httpPings() {
  const times = [];
  let worker = null;
  let url = null;
  try {
    const src = 'onmessage=(e)=>{const go=async()=>{const t=performance.now();try{const r=await fetch(e.data,{cache:"no-store",signal:AbortSignal.timeout(8000)});if(r.ok)postMessage(performance.now()-t)}catch(x){if(x.name==="TimeoutError")postMessage(8000)}setTimeout(go,700)};go()}';
    url = URL.createObjectURL(new Blob([src], { type: 'text/javascript' }));
    worker = new Worker(url);
    worker.onmessage = (e) => times.push(e.data);
    worker.postMessage(`${location.origin}/api/lag/echo`);
  } catch { /* (no workers: without it) */ }
  // (the script's link is let go with the worker, not straight away: released at once, it sometimes never loads)
  return { times, stop: () => { if (worker) worker.terminate(); if (url) URL.revokeObjectURL(url); } };
}

function machine() {
  const out = { cores: navigator.hardwareConcurrency, mem: navigator.deviceMemory };
  const c = navigator.connection;
  if (c) Object.assign(out, { effective: c.effectiveType, netType: c.type, downlink: c.downlink, netRtt: c.rtt });
  try {
    const gl = document.createElement('canvas').getContext('webgl');
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    out.gpu = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
    out.software = /swiftshader|llvmpipe|software|basic render/i.test(out.gpu);
    const lose = gl.getExtension('WEBGL_lose_context');
    if (lose) lose.loseContext();
  } catch { /* (no WebGL) */ }
  const ua = navigator.userAgent;
  out.browser = /Edg\//.test(ua) ? 'Edge' : /Firefox\//.test(ua) ? 'Firefox' : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : 'other';
  out.os = /CrOS/.test(ua) ? 'ChromeOS' : /Windows/.test(ua) ? 'Windows' : /iPad|iPhone/.test(ua) || (/Mac/.test(ua) && navigator.maxTouchPoints > 1) ? 'iPad/iPhone' : /Mac/.test(ua) ? 'Mac' : /Android/.test(ua) ? 'Android' : /Linux/.test(ua) ? 'Linux' : 'other';
  out.view = `${window.innerWidth}x${window.innerHeight}`;
  return out;
}

/** The check: counters beside the game (nothing heavy: no copying or re-reading of what arrives). */
async function measure() {
  const before = median(recent);
  const sock = []; const frames = []; const lags = [];
  let timeouts = 0; let bytes = 0; let ticks = 0; let longTasks = 0; let stall = 0; let hiddenMs = 0;
  const dropsAt = drops;
  const engine = wire();
  const onData = (d) => { bytes += d.length || d.byteLength || 0; };
  const onAny = (ev, msg) => { if (ev === 'game:event' && msg && msg.type === 'tick') ticks++; };
  engine.on('data', onData);
  net.socket.onAny(onAny);
  let last = performance.now(); let raf = 0;
  const frame = (t) => { if (!document.hidden) frames.push(t - last); last = t; raf = requestAnimationFrame(frame); };
  raf = requestAnimationFrame(frame);
  let at = performance.now();
  const beat = setInterval(() => {
    const now = performance.now(); const late = now - at - 100; at = now;
    if (document.hidden) { hiddenMs += late + 100; return; }
    lags.push(Math.max(0, late)); stall = Math.max(stall, late);
  }, 100);
  let po = null;
  try { po = new PerformanceObserver((l) => { longTasks += l.getEntries().length; }); po.observe({ entryTypes: ['longtask'] }); } catch { /* (Chrome only) */ }
  const http = httpPings();
  let canLighten = false; // (does this game have lighter updates to compare with?)
  const ping = (into) => {
    const t0 = performance.now();
    net.socket.timeout(8000).emit('lag:ping', null, (err, server) => { if (err) timeouts++; else canLighten = Boolean(server && server.lighter); into.push(err ? 8000 : performance.now() - t0); });
  };
  const run = async (ms, into) => { for (let t = 0; t < ms; t += 700) { ping(into); await sleep(700); } };

  const t0 = performance.now();
  await run(12_000, sock);
  const secs = (performance.now() - t0) / 1000;
  const rate = { kbps: (bytes * 8) / 1000 / secs, ticks: ticks / secs };
  const full = sock.slice();
  // then again while the server sends fewer updates: if the ping drops, they were queueing
  const lighter = [];
  const playing = inRound() && canLighten;
  if (playing) { net.send('lag:ease', { on: true, ms: 250 }); await run(7000, lighter); net.send('lag:ease', { on: Boolean(applied && applied.lite), ms: 100 }); }
  await sleep(800);

  clearInterval(beat); cancelAnimationFrame(raf); if (po) po.disconnect();
  http.stop(); engine.off('data', onData); net.socket.offAny(onAny);
  const jitter = full.length > 1 ? full.slice(1).reduce((a, x, i) => a + Math.abs(x - full[i]), 0) / (full.length - 1) : 0;
  return {
    before, ping: median(full) ?? 8000, ping90: median(full, 0.9), jitter, timeouts, drops: drops - dropsAt,
    lighter: playing ? median(lighter.slice(Math.floor(lighter.length / 2))) : undefined,
    http: median(http.times), http90: median(http.times, 0.9),
    frame: median(frames), frame90: median(frames, 0.9), mainLag: median(lags, 0.9), stall, longTasks,
    hidden: Math.min(100, (100 * hiddenMs) / (performance.now() - t0)),
    ...rate, transport: wire().transport.name, inRound: inRound(), ...machine(),
  };
}

const report = (data) => net.request('lag:report', data, 10_000);

async function check() {
  busy = true;
  note('Checking… keep playing.');
  const data = await measure();
  let res = await report(data);
  if (!res.ok) { await sleep(5000); res = await report(data); }
  busy = false;
  if (!res.ok) { note('The check couldn\'t send its result.'); return; }
  const fix = res.fix || {};
  const any = fix.lite || fix.graphics || fix.websocket;
  verdictFix = any ? fix : null;
  apply(verdictFix);
  show('📶 Check done', res.text, any ? [['OK', () => {}, 'go'], ['Undo changes', undo]] : [['OK', () => {}, 'go']]);
  if (any) setTimeout(() => report({ before: data.ping, after: median(recent) ?? 8000 }), 60_000);
}

// ------------------------------------------------------------ the fixes (this browser's only)

let retry = null;
function apply(fix) {
  applied = fix;
  net.send('lag:ease', { on: Boolean(fix && fix.lite), ms: 100 });
  const low = Boolean(fix && fix.graphics);
  if (Boolean(window.bullisLowGraphics) !== low) { window.bullisLowGraphics = low; window.dispatchEvent(new CustomEvent('bullis:graphics')); }
  clearInterval(retry);
  // (WebSocket again, but only between rounds: reconnecting in one would drop them out of it for a moment)
  if (fix && fix.websocket) retry = setInterval(() => {
    if (inRound() || wire().transport.name !== 'polling') return;
    clearInterval(retry);
    net.socket.disconnect().connect();
  }, 5000);
}

function undo() {
  verdictFix = null; eased = true; slow = false;
  apply(null);
  net.send('lag:slow', { on: false });
  note('Changes undone.');
}
