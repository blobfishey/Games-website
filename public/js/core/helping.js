// Helper computers (prompt 26; the server's half is server/core/Helping.js). A fast computer draws a slow one's 3D
// view in a hidden frame and streams it to it as video, straight across the local network (WebRTC: no outside
// servers of any kind). This file is both halves in the browser:
//
// - Helping: asked once whether this computer may help ("Your computer is fast…"), remembered. While it's carrying
//   someone: a hidden frame each (/draw: public/js/draw.js), a small "🖥️ Helping 2 players · Stop" badge, and its own
//   frame rate sent to the server, which hands players off before this computer's own game suffers.
// - Being helped: the stream (HelpedView): the video, the data channel the game sends its camera down, and the
//   delay, measured from a key press's camera to the frame showing it (the helper writes which camera it drew in a
//   strip of blocks along the bottom of each frame, read back here). Too slow (over 120 ms for 3 s), a stutter, or
//   the helper gone: it falls back, and the game draws for itself again. Turn it off any time (the game's settings).
// Which computers are helping whom is for staff only: the staff panel's 🖥️ Computers tab (views/staffComputers.js).
//
// Games use ctx.help (gameHost.js): view() → the stream for this player (or null), onView(fn).

import { net, store } from './net.js';
import { h, add, clear, modal, toast } from './ui.js';
import { current as powerNow, ready as powerReady } from './power.js';

const AGREE_KEY = 'bullis.help.agree'; // 'yes' | 'no' (asked once)
const WANT_KEY = 'bullis.help.want'; // 'off': never stream to me
const MAX_DELAY = 120; // ms, key press to frame: over this for 3 s, it falls back
const STALL_MS = 1500; // no new frame for this long: a stutter
const FIRST_MS = 15000; // (the first frame, within this, or no direct connection)
const ASK_SCORE = 50; // (only a fast computer is asked)

const store$ = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
const keep = (k, v) => { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch { /* fine */ } };

/** What this browser can do: draw for someone (capture a canvas, WebRTC), and show a stream (WebRTC, frame callbacks). */
export const can = {
  draw: typeof HTMLCanvasElement !== 'undefined' && 'captureStream' in HTMLCanvasElement.prototype && typeof RTCPeerConnection !== 'undefined',
  view: typeof RTCPeerConnection !== 'undefined' && typeof HTMLVideoElement !== 'undefined' && 'requestVideoFrameCallback' in HTMLVideoElement.prototype,
};

let isTab = false; // (this page is a helper tab: /helper)
export const agreed = () => store$(AGREE_KEY) === 'yes';
export const wantsHelp = () => store$(WANT_KEY) !== 'off';

function say() { net.send('help:set', { agree: agreed(), want: wantsHelp(), can, tab: isTab }); }
net.on('connect', say);
if (net.socket.connected) say();

/** Let this computer help (or not): remembered, and the server told. */
export function setAgree(on) {
  keep(AGREE_KEY, on ? 'yes' : 'no');
  say();
  if (!on) for (const id of [...frames.keys()]) dropFrame(id);
  store.set({ helpAgree: on });
}

/** Be helped when this computer struggles (or never). Turning it off mid-stream falls back at once. */
export function setWant(on) {
  keep(WANT_KEY, on ? null : 'off');
  say();
  if (!on && current) current.fail('off');
  store.set({ helpWant: on });
}

/** This page is a helper tab (/helper): it only helps. */
export function setTab(on) { isTab = Boolean(on); say(); }

// ------------------------------------------------------------------ asking once

let asked = false;
/** A fast computer in a room's lobby that's never been asked: ask (once; the answer's kept in this browser). */
export function maybeAsk() {
  if (asked || !can.draw || store$(AGREE_KEY) != null) return;
  const room = store.state.room; const p = powerNow();
  if (!room || room.status !== 'lobby' || !p || p.score < ASK_SCORE) return;
  const g = store.game(room.gameId);
  if (!g || !g.helpers) return;
  asked = true;
  modal({
    title: '🖥️ Help slower computers?',
    body: h('div',
      h('p', 'Your computer is fast. Let it help slower computers in your lobby? It uses some of your computer\'s power and network. You can stop any time.'),
      h('p.hint', 'It draws their game in the background and sends it to them over the Wi-Fi, straight from your computer to theirs. It never changes the game, and you can turn it off in the game\'s Settings.')),
    actions: [
      { label: 'No thanks', class: 'btn-ghost', onClick: () => setAgree(false) },
      { label: 'Yes, help', class: 'btn-primary', onClick: () => { setAgree(true); toast('🖥️ Thanks! Your computer helps when someone needs it.', 'success'); } },
    ],
  });
}
store.on('room', () => maybeAsk());
powerReady().then(() => maybeAsk()); // (the score comes a few seconds after the page)

// ------------------------------------------------------------------ helping: the hidden frames

const frames = new Map(); // link → { el, name, fps, w, h }
let badge = null;
let helpingNames = [];

net.on('help:draw', ({ link, token, name } = {}) => {
  if (frames.has(link)) return;
  if (!agreed() || !can.draw) { net.send('help:stop'); return; }
  // (all but invisible, but on the page and big enough that the browser keeps drawing it: a tiny or see-through
  // frame is throttled to a few frames a second)
  const el = h('iframe', { src: `/draw#${token}`, title: 'Helper frame', tabindex: -1, 'aria-hidden': 'true',
    style: 'position:fixed;right:0;bottom:0;width:160px;height:90px;border:0;opacity:0.01;pointer-events:none;z-index:2147483647' });
  document.body.append(el);
  frames.set(link, { el, name, fps: null });
  watchOwn();
});
net.on('help:undraw', ({ link } = {}) => dropFrame(link));
net.on('help:helping', ({ n, names } = {}) => { helpingNames = names || []; showBadge(n || 0); store.set({ helping: n || 0 }); });
net.on('disconnect', () => { for (const id of [...frames.keys()]) dropFrame(id); showBadge(0); });

function dropFrame(link) {
  const f = frames.get(link);
  if (!f) return;
  frames.delete(link);
  f.el.remove();
}

// (the frames say how they're doing)
window.addEventListener('message', (e) => {
  if (e.origin !== location.origin || !e.data || !e.data.bullisDraw) return;
  const f = frames.get(e.data.bullisDraw);
  if (f) Object.assign(f, { fps: e.data.fps ?? f.fps, w: e.data.w ?? f.w, h: e.data.h ?? f.h });
});

/** This page's own frame rate while it's helping (so the server can hand someone off before it suffers). */
let watching = false;
function watchOwn() {
  if (watching) return;
  watching = true;
  let n = 0; let t0 = performance.now();
  const count = () => { n++; if (frames.size) requestAnimationFrame(count); };
  requestAnimationFrame(count);
  const timer = setInterval(() => {
    const now = performance.now();
    const fps = (n * 1000) / Math.max(1, now - t0);
    n = 0; t0 = now;
    net.send('help:stats', { fps: Math.round(fps), hidden: document.hidden, draws: [...frames].map(([link, f]) => ({ link, fps: f.fps })) });
    if (!frames.size) { clearInterval(timer); watching = false; }
  }, 2000);
}
document.addEventListener('visibilitychange', () => { if (frames.size) net.send('help:stats', { fps: null, hidden: document.hidden }); });

function showBadge(n) {
  if (!n) { if (badge) badge.remove(); badge = null; return; }
  if (!badge) {
    badge = h('div.help-badge', { role: 'status' });
    document.body.append(badge);
  }
  clear(badge);
  add(badge, h('span', { title: helpingNames.length ? `Drawing for ${helpingNames.join(', ')}` : '' }, `🖥️ Helping ${n} player${n === 1 ? '' : 's'}`),
    h('button.btn.btn-sm.btn-ghost', { onclick: () => { net.send('help:stop'); setAgree(false); toast('Stopped. Your computer won\'t help others (turn it back on in the game\'s Settings).', 'info', 4500); } }, 'Stop'));
}

// ------------------------------------------------------------------ being helped: the stream

let current = null; // the HelpedView for this player, if a helper's drawing for them
const viewFns = new Set();

/** The stream for this player now (or null). */
export function view() { return current && !current.closed ? current : null; }

/** Called with each new stream (a helper's been paired with you). Returns an off(). */
export function onView(fn) { viewFns.add(fn); return () => viewFns.delete(fn); }

net.on('help:link', ({ link, helper } = {}) => {
  if (!can.view || !wantsHelp()) { net.send('help:report', { link, state: 'fell back', why: 'off' }); return; }
  if (current) current.end('closed');
  current = new HelpedView(link, helper);
  for (const fn of viewFns) { try { fn(current); } catch (err) { console.error(err); } }
});
net.on('help:unlink', ({ link, why } = {}) => { if (current && current.link === link) current.end(why || 'closed'); });
net.on('help:signal', ({ link, data } = {}) => { if (current && current.link === link) current.signal(data); });

/** A tiny event emitter. */
class Emitter {
  constructor() { this.fns = new Map(); }
  on(t, fn) { if (!this.fns.has(t)) this.fns.set(t, new Set()); this.fns.get(t).add(fn); return () => this.fns.get(t).delete(fn); }
  emit(t, ...a) { for (const fn of this.fns.get(t) || []) { try { fn(...a); } catch (err) { console.error(err); } } }
}

/**
 * One helper's stream to this page. video: the element (the game puts it under its HUD); send(packet): the camera
 * for the next frame (sent unreliably and unordered: only the newest matters); 'live' once frames arrive,
 * 'fallback' (why) when it's over. delay / fps: as measured.
 */
export class HelpedView extends Emitter {
  constructor(link, helper) {
    super();
    this.link = link; this.helper = helper || 'a computer';
    this.live = false; this.closed = false;
    this.video = h('video.help-video', { muted: true, autoplay: true, playsinline: true, disablepictureinpicture: true });
    this.video.muted = true;
    this.sentAt = new Float64Array(256); this.seq = 0; this.lastQ = -1;
    this.delays = []; // [at, ms]
    this.frameTimes = [];
    this.pending = [];
    this.strip = document.createElement('canvas'); this.strip.width = 40; this.strip.height = 2;
    this.sctx = this.strip.getContext('2d', { willReadFrequently: true });
    const pc = this.pc = new RTCPeerConnection({ iceServers: [] }); // (no STUN, no TURN: only direct, local)
    pc.ontrack = (e) => { this.video.srcObject = e.streams[0] || new MediaStream([e.track]); this.video.play().catch(() => {}); this.watch(); };
    pc.ondatachannel = (e) => { this.dc = e.channel; };
    pc.onicecandidate = (e) => net.send('help:signal', { link, data: { cand: e.candidate ? e.candidate.toJSON() : { candidate: '' } } });
    pc.onconnectionstatechange = () => {
      const st = pc.connectionState;
      if (st === 'failed' || st === 'closed') this.fail(this.live ? 'closed' : 'failed');
      else if (st === 'disconnected') { clearTimeout(this.dropT); this.dropT = setTimeout(() => { if (pc.connectionState === 'disconnected') this.fail('closed'); }, 2500); }
    };
    this.firstT = setTimeout(() => { if (!this.live) this.fail('failed'); }, FIRST_MS);
    this.checkT = setInterval(() => this.check(), 500);
    this.reportT = setInterval(() => this.report(), 2000);
    this.lastCheck = performance.now();
  }

  /** The handshake (from the helper's frame, through the server). */
  async signal(data) {
    try {
      if (data.sdp) {
        await this.pc.setRemoteDescription(data.sdp);
        if (data.sdp.type === 'offer') {
          await this.pc.setLocalDescription(await this.pc.createAnswer());
          net.send('help:signal', { link: this.link, data: { sdp: this.pc.localDescription.toJSON() } });
        }
        for (const c of this.pending.splice(0)) await this.pc.addIceCandidate(c).catch(() => {});
      }
      for (const c of data.cands || []) {
        if (this.pc.remoteDescription) await this.pc.addIceCandidate(c).catch(() => {});
        else this.pending.push(c);
      }
    } catch (err) { console.warn('[help] handshake', err); }
  }

  /** The camera (and whatever the game's helper needs to draw it), for the next frame. */
  send(pkt) {
    const dc = this.dc;
    if (this.closed || !dc || dc.readyState !== 'open' || dc.bufferedAmount > 65536) return;
    const q = this.seq = (this.seq + 1) & 255;
    this.sentAt[q] = performance.now();
    pkt.q = q;
    try { dc.send(JSON.stringify(pkt)); } catch { /* (closing) */ }
  }

  /** Each frame as it's shown: which camera it was drawn with (the strip), so how long since that was sent. */
  watch() {
    const v = this.video;
    const onFrame = (now, meta) => {
      if (this.closed) return;
      const at = performance.now();
      this.lastFrame = at;
      this.frameTimes.push(at);
      if (this.frameTimes.length > 240) this.frameTimes.splice(0, 120);
      const q = this.readStrip();
      if (q != null && q !== this.lastQ && this.sentAt[q] > 0) {
        this.lastQ = q;
        const d = ((meta && meta.expectedDisplayTime) || now) - this.sentAt[q];
        if (d >= 0 && d < 5000) this.delays.push([at, d]);
        if (this.delays.length > 400) this.delays.splice(0, 200);
      }
      if (!this.live && v.videoWidth) { this.live = true; this.liveAt = at; clearTimeout(this.firstT); this.emit('live'); this.report(); }
      v.requestVideoFrameCallback(onFrame);
    };
    v.requestVideoFrameCallback(onFrame);
  }

  /** The strip along the bottom of a frame: a white block, eight bits of the camera's number, a black block. */
  readStrip() {
    const v = this.video; const H = v.videoHeight; const W = v.videoWidth;
    if (!H || !W) return null;
    const cell = H / 90;
    try {
      this.sctx.drawImage(v, 0, H - cell, cell * 20, cell, 0, 0, 40, 2);
      const d = this.sctx.getImageData(0, 0, 40, 2).data;
      const lum = (i) => { const o = (40 + i * 4 + 2) * 4; return d[o] * 0.3 + d[o + 1] * 0.59 + d[o + 2] * 0.11; };
      if (lum(0) < 150 || lum(9) > 105) return null; // (not a strip: an old frame, or one drawn before the camera came)
      let q = 0;
      for (let i = 1; i <= 8; i++) q = (q << 1) | (lum(i) > 128 ? 1 : 0);
      return q;
    } catch { return null; }
  }

  /** The delay now: the median over the last 2 s (ms), or null. */
  get delay() {
    const now = performance.now();
    const ds = this.delays.filter(([at]) => now - at < 2000).map(([, d]) => d).sort((a, b) => a - b);
    return ds.length >= 5 ? Math.round(ds[ds.length >> 1]) : null;
  }

  /** Frames a second shown, over the last 3 s. */
  get fps() {
    const now = performance.now();
    const n = this.frameTimes.filter((t) => now - t < 3000).length;
    return Math.round(n / 3);
  }

  check() {
    const now = performance.now();
    const stalledHere = now - this.lastCheck > 900; // (this page itself was held up: not the stream's fault)
    this.lastCheck = now;
    if (this.closed || !this.live || document.hidden || stalledHere) { this.overSince = null; return; }
    if (now - this.lastFrame > STALL_MS) { this.fail('stutter'); return; }
    if (now - this.liveAt > 4000 && this.fps < 12) { this.fail('stutter'); return; }
    const d = this.delay;
    if (d != null && d > MAX_DELAY) {
      this.overSince ??= now;
      if (now - this.overSince > 3000) this.fail('delay');
    } else this.overSince = null;
  }

  report() {
    if (this.closed || !this.live) return;
    net.send('help:report', { link: this.link, state: 'streaming', delay: this.delay, fps: this.fps, w: this.video.videoWidth, h: this.video.videoHeight });
  }

  /** It's over from this end (why: delay, stutter, closed, failed, off): the server's told, the game falls back. */
  fail(why) {
    if (this.closed) return;
    net.send('help:report', { link: this.link, state: 'fell back', why });
    this.end(why);
  }

  /** It's over (the server ended it, or fail): the game falls back. */
  end(why) {
    if (this.closed) return;
    this.closed = true;
    clearTimeout(this.firstT); clearTimeout(this.dropT); clearInterval(this.checkT); clearInterval(this.reportT);
    try { this.pc.close(); } catch { /* fine */ }
    this.video.srcObject = null;
    if (current === this) current = null;
    this.emit('fallback', why);
  }
}

/** Why it fell back, in words for the player. */
export function whyText(why) {
  return {
    delay: 'the stream was lagging', stutter: 'the stream stuttered', closed: 'the helper computer left', failed: 'your computers couldn\'t connect directly',
    off: 'you turned helping off', 'they left': 'the helper computer left', 'the helper left': 'the helper computer left',
  }[why] || why || 'the helper computer stopped';
}
