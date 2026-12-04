// A helper computer's hidden frame (prompt 26; core/helping.js made it, server/core/Helping.js runs it). It joins with
// the one-time token in its address and from then on gets exactly what the helped player gets of the round (it can't
// send anything to the game: it isn't a player, and ctx.send does nothing). It mounts the game in its "draw for" mode
// (only the 3D world, at a set size: ctx.drawFor) and streams the canvas to the helped player's page over WebRTC, the
// two computers connected directly on the local network (no STUN, no TURN). Their camera comes back on a data
// channel, one packet a frame; the game draws with the newest, and writes its number in the strip along the bottom of
// the frame so the helped page can measure the delay (core/helping.js readStrip).

import { net } from './core/net.js';
import { h, clear, esc, avatar } from './core/ui.js';

const token = location.hash.slice(1);
history.replaceState(null, '', location.pathname); // (used once: not left lying in the address)
const root = document.getElementById('app');
let joined = null; let instance = null; let room = null; let offset = 0;
const pending = [];
let pc = null; let dc = null; let sender = null; let track = null; let latest = null;
let frames = 0; let frameAt = performance.now();
const cands = [];

const tell = (msg) => { try { if (joined) parent.postMessage({ bullisDraw: joined.link, ...msg }, location.origin); } catch { /* fine */ } };

async function join() {
  const res = await net.request('help:join', { token });
  if (!res.ok) { root.textContent = res.error || 'That link has ended.'; return; }
  joined = res; room = res.room; offset = res.serverNow - Date.now();
  const meta = res.game;
  if (meta.style) document.head.append(h('link', { rel: 'stylesheet', href: meta.style }));
  const mod = (await import(meta.client)).default;
  const ctx = {
    me: res.me, // (whose view it is)
    meta,
    settings: () => (room && room.settings) || {},
    send: () => {}, // (never: the helped player's own page sends their moves)
    room: () => room,
    player: (id) => (room && room.players.find((p) => p.id === id)) || null,
    isHost: () => false,
    serverNow: () => Date.now() + offset,
    sound: { play() {}, define() {}, muted: true, setMuted() {}, toggle() { return true; } }, // (silent: their page plays the sounds)
    ui: { h, clear, esc, avatar, toast() {}, confetti() {} },
    onChat: () => () => {},
    sendChat() {},
    fullscreen: { toggle() {}, active: () => false },
    drawFor: {
      quality: res.quality, // { h, fps, preset }
      attach, // (the game's canvas: streamed from now on)
      pose: () => latest, // (their newest camera packet, or null)
      frame, // (a frame's drawn: send it)
    },
  };
  instance = mod.mount(root, ctx) || {};
  for (const [kind, a, b] of pending.splice(0)) deliver(kind, a, b);
}

function deliver(kind, a, b) {
  if (!instance) { pending.push([kind, a, b]); return; }
  try {
    if (kind === 'state') instance.onState && instance.onState(a);
    else if (kind === 'event') instance.onEvent && instance.onEvent(a, b);
    else if (kind === 'room') instance.onRoom && instance.onRoom(a);
  } catch (err) { console.error('[draw]', kind, err); }
}

net.on('game:state', (s) => { if (s && s.serverNow) offset = s.serverNow - Date.now(); deliver('state', s); });
net.on('game:event', ({ type, payload } = {}) => deliver('event', type, payload));
net.on('room:state', (r) => { room = r; deliver('room', r); });
// (the link's over: the server cut this frame off; the page that made it removes it)
net.on('disconnect', () => { if (instance && instance.destroy) { try { instance.destroy(); } catch { /* fine */ } } instance = null; if (pc) pc.close(); });

/** The game's canvas: its frames go down the stream (a new canvas, the game started again: the same stream). */
function attach(canvas) {
  const t = canvas.captureStream(0).getVideoTracks()[0]; // (0: a frame only when the game says: frame())
  if (!t) return;
  t.contentHint = 'motion';
  const old = track;
  track = t;
  if (sender) { sender.replaceTrack(t).catch(() => {}); if (old) old.stop(); return; }
  start(t);
}

async function start(t) {
  pc = new RTCPeerConnection({ iceServers: [] }); // (direct, on the local network only)
  sender = pc.addTrack(t, new MediaStream([t]));
  dc = pc.createDataChannel('look', { ordered: false, maxRetransmits: 0 });
  dc.onmessage = (e) => { try { latest = JSON.parse(e.data); } catch { /* bad packet */ } };
  pc.onicecandidate = (e) => net.send('help:signal', { link: joined.link, data: { cand: e.candidate ? e.candidate.toJSON() : { candidate: '' } } });
  const offer = await pc.createOffer();
  await pc.setLocalDescription(offer);
  try {
    const p = sender.getParameters();
    p.encodings = p.encodings && p.encodings.length ? p.encodings : [{}];
    p.encodings[0].maxBitrate = 8_000_000; // (a local network: plenty)
    p.encodings[0].maxFramerate = joined.quality.fps;
    p.degradationPreference = 'maintain-resolution'; // (fewer frames before a blurrier picture: the strip has to stay readable)
    await sender.setParameters(p);
  } catch { /* (the browser's own choices) */ }
  net.send('help:signal', { link: joined.link, data: { sdp: pc.localDescription.toJSON() } });
}

net.on('help:signal', async ({ data } = {}) => {
  if (!pc || !data) return;
  try {
    if (data.sdp) {
      await pc.setRemoteDescription(data.sdp);
      for (const c of cands.splice(0)) await pc.addIceCandidate(c).catch(() => {});
    }
    for (const c of data.cands || []) {
      if (pc.remoteDescription) await pc.addIceCandidate(c).catch(() => {});
      else cands.push(c);
    }
  } catch (err) { console.warn('[draw] handshake', err); }
});

/** The game drew a frame (strip and all): send it. */
function frame() {
  if (track && track.readyState === 'live' && track.requestFrame) track.requestFrame();
  frames++;
  const now = performance.now();
  if (now - frameAt > 2000) { tell({ fps: Math.round((frames * 1000) / (now - frameAt)) }); frames = 0; frameAt = now; }
}

if (!token) root.textContent = 'Nothing to draw.';
else if (net.socket.connected) join();
else net.socket.once('connect', join);
