import { h, toast } from './ui.js';
import { net, store } from './net.js';
import { mouse } from '../../hub/lock.js';
import { ROOM_VIEWS } from '../../hub/rooms.js';
import { showLoader, hideLoader } from './loader.js';

const PREF = 'bullis.classic';
const LOAD_MS = 20000;
let broken = false;
let gl = null;

const classicAllowed = () => Boolean(store.state.hubClassic);
const classicChosen = () => { try { return classicAllowed() && localStorage.getItem(PREF) === '1'; } catch { return false; } };
export function setClassic(v) { try { if (v) localStorage.setItem(PREF, '1'); else localStorage.removeItem(PREF); } catch {} }

export function hasWebGL() {
  if (gl == null) {
    try {
      const g = document.createElement('canvas').getContext('webgl2');
      gl = Boolean(g);
      if (g) g.getExtension('WEBGL_lose_context')?.loseContext();
    } catch { gl = false; }
  }
  return gl;
}

export const wants3d = () => Boolean(store.state.hub) && !broken && !classicChosen() && hasWebGL();

function fail(err, reroute) {
  broken = true;
  console.warn('3D lobby:', err);
  mouse.release();
  toast('The 3D lobby couldn\'t load, so here is the classic site.', 'warn', 5000);
  reroute();
}

let css = null;
function loadCss() {
  if (!css) {
    css = new Promise((resolve, reject) => {
      const link = h('link', { rel: 'stylesheet', href: '/hub/hub.css' });
      link.onload = () => resolve();
      link.onerror = () => { css = null; link.remove(); reject(new Error('stylesheet')); };
      document.head.append(link);
    });
  }
  return css;
}

function lobbyView({ navigate, reidentify, reroute }) {
  let stage = null;
  let dead = false;
  const classic = () => { if (!classicAllowed()) return; mouse.release(); setClassic(true); reroute(); };
  const loading = h('div', { style: { position: 'absolute', inset: '0', display: 'grid', placeContent: 'center', gap: '14px', textAlign: 'center', justifyItems: 'center' } },
    h('div', { style: { fontSize: '56px' } }, '🏠'),
    h('div', 'Warming up the lobby…'),
    classicAllowed() && h('button.btn.btn-sm', { type: 'button', onclick: classic }, 'Use the Classic site'));
  const el = h('div.hub-root', { style: { position: 'fixed', inset: '0', zIndex: '20', background: '#150f0c', color: '#fff6e6' } }, loading);
  mouse.lapse(LOAD_MS);
  const watchdog = setTimeout(() => { if (!dead && !stage) fail(new Error('timed out'), reroute); }, LOAD_MS);
  (async () => {
    await loadCss();
    const mod = await import('../../hub/lobby/index.js');
    if (dead) return;
    stage = mod.mountLobby(el, { navigate, reidentify, classic, onFail: (err) => { if (!dead) fail(err, reroute); } });
    clearTimeout(watchdog);
    loading.remove();
  })().catch((err) => { if (!dead) fail(err, reroute); });
  return {
    el,
    keep: () => wants3d() && location.pathname === '/' && !store.state.banned && !store.state.home,
    destroy() {
      dead = true;
      clearTimeout(watchdog);
      if (stage) stage.dispose();
      stage = null;
    },
  };
}

export function homeView({ navigate, reidentify, reroute, HomeView }) {
  if (wants3d()) return lobbyView({ navigate, reidentify, reroute });
  const view = HomeView({ navigate, reidentify });
  if (store.state.hub && hasWebGL()) {
    view.el.querySelector('.hero-actions')?.prepend(h('button.btn.btn-lg.btn-go', {
      type: 'button',
      onclick: () => { broken = false; setClassic(false); reroute(); },
    }, '🏠 Enter the 3D lobby'));
  }
  return view;
}

function withBack(view) {
  const logo = view.el.querySelector('.topbar .logo');
  if (!logo || !hasWebGL()) return view;
  const btn = h('button.btn.btn-sm.btn-go', {
    type: 'button',
    title: 'Back to the 3D lobby',
    onclick: () => { broken = false; setClassic(false); logo.click(); },
  }, '🏠', h('span.hide-sm', ' 3D lobby'));
  const show = () => { btn.style.display = store.state.hub ? '' : 'none'; };
  show();
  logo.after(btn);
  const off = store.on('hub', show);
  return { el: view.el, destroy() { off(); view.destroy(); } };
}

export function roomView({ code, navigate, reidentify, reroute, RoomView }) {
  const classicRoom = () => { hideLoader(); mouse.release(); return withBack(RoomView({ code, navigate })); };
  if (!wants3d() || !Object.keys(ROOM_VIEWS).length) return classicRoom();
  let inner = null;
  let dead = false;
  const el = h('div', { style: { display: 'contents' } });
  const show = (view) => { inner = view; el.append(view.el); };
  showLoader();
  mouse.lapse(LOAD_MS);
  (async () => {
    const info = await net.request('hub:room', { code });
    const load = info && info.ok && ROOM_VIEWS[info.gameId];
    const mod = load ? await load() : null;
    if (dead) return;
    if (!mod) { show(classicRoom()); return; }
    await loadCss();
    if (!dead) show(mod.roomView({ code, navigate, reidentify, reroute, RoomView }));
  })().catch((err) => {
    console.warn('3D room:', err);
    if (!dead && !inner) show(classicRoom());
  });
  return { el, destroy() { dead = true; if (inner) inner.destroy(); } };
}
