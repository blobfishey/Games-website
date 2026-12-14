// 🎄 The Christmas advent calendar, the light part that's always loaded: what's waiting (the server says: core/Advent.js),
// the buttons (home page, Run from Verity's lobby) with their badge, and opening it by itself once a day when a gift is
// waiting: signed-in accounts only, on the home page or in a Run from Verity lobby, never over a round, practice or
// anything else that's open.
//
// The calendar's frame is here too, so it's on screen the moment it's asked for, with its ✕, Escape and a watchdog: the
// calendar itself (views/adventCalendar.js) and the server's answer load into it. Whatever fails or never answers, the
// frame says so, offers Try again, and closes.

import { net, store } from './net.js';
import { h } from './ui.js';

const SEEN = 'bullis.advent.seen'; // (the last day it was shown to this account on this browser)
const ASK_MS = 6000; // (one request to the server)
const POP_RETRY_MS = 60_000; // (it didn't come up, or was closed while loading: not again straight away)

let state = null; // the server's advent:get
let ui = null; // the open frame
let deps = {}; // { reidentify, load?, watchMs? } (load, watchMs: the test's)
const listeners = new Set();

let ready = false; // (the server knows who we are, on this connection)
const readyWaiters = new Set();
const online = () => ready && Boolean(net.socket.connected);
const watchMs = () => deps.watchMs || 8000; // (the whole load: then it says it's stuck)

export const advent = {
  get state() { return state; },
  get online() { return online(); },
  on(fn) { listeners.add(fn); return () => listeners.delete(fn); },
  set,
  refresh,
};

function set(next) {
  if (!next) return;
  state = next;
  paintAll();
  for (const fn of listeners) { try { fn(state); } catch (err) { console.error(err); } }
}

let pending = null; let askedAt = 0;
/** Ask for the calendar (one request at a time, shared by everyone asking). Resolves with the answer; never rejects. */
function refresh() {
  if (pending) return pending;
  if (!online()) return Promise.resolve({ ok: false, offline: true }); // (not sent: it'd arrive before we've said who we are)
  askedAt = Date.now();
  pending = net.request('advent:get', undefined, ASK_MS)
    .then((r) => { if (r && r.ok) set(r); return r || { ok: false }; })
    .catch((err) => { console.error(err); return { ok: false }; })
    .finally(() => { pending = null; });
  return pending;
}

/** Is what we hold about whoever's signed in now? */
const mine = () => Boolean(state) && (state.account || null) === ((store.state.account && store.state.account.name) || null);

// ---------------------------------------------------------------- the buttons
function paint(el) {
  const open = Boolean(state && state.open);
  el.hidden = !open;
  const n = open ? state.waiting : 0;
  const badge = el.querySelector('.adv-badge');
  badge.hidden = !n;
  badge.textContent = String(n);
  el.setAttribute('aria-label', `Advent calendar${n ? `: ${n} gift${n === 1 ? '' : 's'} waiting` : ''}`);
  el.classList.toggle('waiting', Boolean(n));
}
const paintAll = () => document.querySelectorAll('.advent-btn').forEach(paint);

/** A "🎄 Advent calendar" button with its badge (hidden outside December 14–31). small: the lobby's size. */
export function adventButton({ small = false } = {}) {
  const el = h(`button.btn.advent-btn${small ? '' : '.btn-lg'}`, { type: 'button', onclick: () => openAdvent() },
    h('span', '🎄 Advent calendar'), h('span.adv-badge', { 'aria-hidden': 'true' }));
  paint(el);
  if (!state) refresh();
  return el;
}

// ---------------------------------------------------------------- loading the calendar
let modulePromise = null; let moduleLoaded = false; let moduleTries = 0;
/** views/adventCalendar.js. After a failure (or a hang), under a new address: a browser may remember the old one. */
function loadModule() {
  if (!modulePromise) {
    const n = moduleTries;
    const load = deps.load || (() => import(`../views/adventCalendar.js${n ? `?try=${n}` : ''}`));
    const p = Promise.resolve().then(load);
    modulePromise = p;
    p.then(() => { moduleLoaded = true; }, () => { if (modulePromise === p) { modulePromise = null; moduleTries++; } });
  }
  return modulePromise;
}
function dropModule() { if (!moduleLoaded && modulePromise) { modulePromise = null; moduleTries++; } }

function within(promise, ms) {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('timed out')), ms);
    promise.then((v) => { clearTimeout(t); resolve(v); }, (err) => { clearTimeout(t); reject(err); });
  });
}

/** The calendar to show: what we have (brought up to date behind it), or else asked for, once we're connected. */
async function calendarState() {
  if (state && state.open && mine()) { refresh(); return state; }
  if (!ready) await new Promise((resolve) => readyWaiters.add(resolve)); // (the watchdog covers a wait with no end)
  const r = await refresh();
  if (r.ok && state) return state;
  throw Object.assign(new Error(r.error || 'The server didn\'t answer. Check your connection.'), { plain: true }); // (fit to show)
}

// ---------------------------------------------------------------- the frame
/** A string of lights. */
const bulbs = (n) => h('div.adv-lights', { 'aria-hidden': 'true' }, ...Array.from({ length: n }, (_v, i) => { const el = h('i'); el.style.setProperty('--i', String(i)); return el; }));

/**
 * The overlay, its cabinet, ✕, keys and closing. The calendar fills the cabinet and sets hooks: escape() (true: it used
 * the key) and dispose(). close() takes it off the screen before anything else, so nothing after can leave it there.
 */
function makeFrame(onClosed) {
  const opener = document.activeElement;
  const x = (cls) => h(`button.adv-x${cls}`, { type: 'button', 'aria-label': 'Close the advent calendar', title: 'Close (Esc)', onclick: () => close() }, '✕');
  const closeBtn = x('');
  const topBtn = x('.adv-x-top'); // (over a reveal, which covers the cabinet's own)
  const box = h('div.adv-box');
  const scroll = h('div.adv-scroll', box);
  const root = h('div.advent', { role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'adv-title' }, scroll, topBtn);
  const frame = { root, scroll, box, closeBtn, hooks: {}, closed: false, mounted: false, attempt: 0, close, reset, message };

  function hook(name) {
    try { return frame.hooks[name] ? frame.hooks[name]() : false; } catch (err) { console.error(err); return false; }
  }

  /** Back to an empty cabinet (before a message: after a calendar that failed half-way, too). */
  function reset() {
    hook('dispose');
    frame.hooks = {};
    frame.mounted = false;
    for (const el of [...root.children]) if (el !== scroll && el !== topBtn) el.remove();
    root.classList.remove('staged');
    scroll.inert = false;
  }

  /** The cabinet with a line in it: loading (a wrapped box bobbing), or a problem with what to do about it. */
  function message(text, { loading = false, buttons = [] } = {}) {
    reset();
    box.replaceChildren(closeBtn,
      h('header.adv-head', h('h2', { id: 'adv-title' }, h('span', { 'aria-hidden': 'true' }, '🎄 '), 'Advent Calendar')),
      bulbs(18),
      h('div.adv-wait', { role: loading ? 'status' : 'alert' },
        loading && h('div.adv-wait-gift', { 'aria-hidden': 'true' }, '🎁'),
        h('p', text),
        buttons.length > 0 && h('div.adv-row', ...buttons)),
      bulbs(18));
  }

  // (a sign-in box over it takes the keys; an empty or hidden leftover there doesn't)
  const modalUp = () => [...document.querySelectorAll('#modal-root > *')].some((el) => el.getClientRects().length > 0);
  function onKey(e) {
    if (modalUp()) return;
    if (e.key === 'Escape') {
      e.preventDefault(); e.stopPropagation();
      if (!hook('escape')) close();
      return;
    }
    if (e.key === 'Tab') {
      const all = [...root.querySelectorAll('button:not([disabled])')].filter((b) => !b.closest('[inert]') && !b.closest('[hidden]') && b.offsetParent !== null);
      if (all.length) {
        const i = all.indexOf(document.activeElement);
        const next = e.shiftKey ? (i <= 0 ? all.length - 1 : i - 1) : (i + 1) % all.length;
        e.preventDefault(); all[next].focus();
      }
    }
    e.stopPropagation(); // (nothing typed here reaches the page underneath)
  }

  function close() {
    if (frame.closed) return;
    frame.closed = true;
    window.removeEventListener('keydown', onKey, true);
    root.remove();
    document.body.classList.remove('advent-open');
    hook('dispose');
    try { if (opener && opener.isConnected && opener.focus) opener.focus(); } catch { /* it's gone */ }
    onClosed(frame);
  }

  window.addEventListener('keydown', onKey, true);
  document.body.append(root);
  document.body.classList.add('advent-open');
  return frame;
}

// ---------------------------------------------------------------- opening it
const today = () => `${state.account}:${state.date}`;
function seen() { try { return localStorage.getItem(SEEN); } catch { return null; } }
function markSeen() { if (state && state.account && mine()) { try { localStorage.setItem(SEEN, today()); } catch { /* private browsing */ } } }

/** Load into the open frame: the calendar's code and the server's answer, side by side, with a watchdog. */
function load(frame) {
  const attempt = ++frame.attempt;
  const stale = () => frame.closed || frame.attempt !== attempt;
  const retry = () => load(frame);
  const fail = (text, { reload = false } = {}) => {
    frame.message(text, {
      buttons: [
        h('button.btn.btn-go.adv-retry', { type: 'button', onclick: retry }, 'Try again'),
        (reload || attempt > 1) && h('button.btn', { type: 'button', onclick: () => location.reload() }, 'Reload the page'),
        h('button.btn', { type: 'button', onclick: () => frame.close() }, 'Close'),
      ].filter(Boolean),
    });
    popAfter = Date.now() + POP_RETRY_MS;
    const b = frame.box.querySelector('.adv-retry'); if (b) b.focus();
  };
  frame.message(net.socket.connected ? 'Unwrapping the calendar…' : 'Reconnecting to the server…', { loading: true });
  frame.closeBtn.focus({ preventScroll: true });
  // (slow isn't broken: if it does arrive after this, and they haven't tried again, it opens)
  const dog = setTimeout(() => {
    if (stale() || frame.mounted) return;
    dropModule();
    fail(net.socket.connected ? 'This is taking too long.' : 'Can\'t reach the server.');
  }, watchMs());
  Promise.all([loadModule(), calendarState()]).then(([mod, cal]) => {
    if (stale() || frame.mounted) return;
    clearTimeout(dog);
    if (!cal.open) {
      frame.message('The advent calendar is closed. It opens on December 14. 🎄', { buttons: [h('button.btn', { type: 'button', onclick: () => frame.close() }, 'Close')] });
      return;
    }
    mod.mountCalendar(frame, { state: cal, reidentify: deps.reidentify });
    frame.mounted = true;
    markSeen();
  }).catch((err) => {
    if (stale()) return;
    clearTimeout(dog);
    console.warn('advent calendar:', err);
    // (a code error from files that don't fit together: the site changed under an open tab)
    const changed = err && err.name === 'SyntaxError';
    fail(changed ? 'The site was updated while this page was open. Reload the page to open the calendar.'
      : err && err.plain ? err.message : 'The calendar couldn\'t open.', { reload: changed });
  });
}

export function openAdvent() {
  if (ui) return;
  ui = makeFrame((frame) => {
    if (!frame.mounted) popAfter = Date.now() + POP_RETRY_MS;
    if (ui === frame) ui = null;
  });
  markSeen(); // (asked for, or popped: it doesn't pop again today, however the loading goes)
  load(ui);
}

/** Is this a quiet enough moment to open by itself? */
function mayPop() {
  if (document.hidden || window.bullisPractice || store.state.banned || store.state.otherTab) return false;
  if (document.querySelector('#modal-root > *, .rv-gs, .rv-tree, .gate-card, .ban-screen')) return false;
  const a = document.activeElement;
  if (a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA' || a.tagName === 'SELECT')) return false;
  const path = location.pathname;
  if (path === '/') return !store.state.profile || !store.state.profile.isNew;
  if (/^\/room\/[A-Za-z]{4}\/?$/.test(path)) {
    const r = store.state.room;
    return Boolean(r && r.gameId === 'runfromverity' && r.status === 'lobby' && !r.countdown);
  }
  return false;
}

let popping = false; let popAfter = 0;
async function maybePop() {
  if (ui || popping || Date.now() < popAfter || !online() || !store.state.account) return;
  if (!state || !state.open || !state.account || !state.waiting || !mine()) return;
  if (seen() === today() || !mayPop()) return;
  popping = true;
  try {
    await within(loadModule(), watchMs()); // (opened unasked: nothing on screen till there's something to show)
    if (!ui && mayPop()) openAdvent();
  } catch (err) {
    console.warn('advent calendar:', err);
    dropModule();
    popAfter = Date.now() + POP_RETRY_MS;
  } finally { popping = false; }
}

/** A round's starting (or started) under it: out of the way. */
function watchRoom(r) {
  if (ui && r && (r.status === 'playing' || r.countdown)) ui.close();
}

export function initAdvent(options = {}) {
  deps = options;
  net.socket.on('disconnect', () => { ready = false; });
  store.on('identifiedAt', () => { // (signed in or out, or reconnected: someone else's doors, maybe)
    ready = true;
    askedAt = 0;
    for (const resolve of readyWaiters) resolve();
    readyWaiters.clear();
    refresh();
  });
  store.on('account', (account) => { if (ui && ui.mounted && state && (state.account || null) !== ((account && account.name) || null)) ui.close(); });
  store.on('room', watchRoom);
  net.on('advent', (next) => set(next));
  window.addEventListener('popstate', () => { if (ui) ui.close(); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden && Date.now() - askedAt > 60_000) refresh(); });
  // (the server's day turns over while a page sits open)
  setInterval(() => { if (!document.hidden && Date.now() - askedAt > 5 * 60_000) refresh(); maybePop(); }, 1200);
}
