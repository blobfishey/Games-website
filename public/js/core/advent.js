// 🎄 The Christmas advent calendar, the light part that's always loaded: what's waiting (the server says: core/Advent.js),
// the buttons (home page, Run from Verity's lobby) with their badge, and opening it by itself once a day when a gift is
// waiting: signed-in accounts only, on the home page or in a Run from Verity lobby, never over a round, practice or
// anything else that's open. The calendar itself (views/adventCalendar.js) is loaded when it's first opened.

import { net, store } from './net.js';
import { h, toast } from './ui.js';

const SEEN = 'bullis.advent.seen'; // (the last day it was shown to this account on this browser)

let state = null; // the server's advent:get
let ui = null; // the open calendar ({ close, update })
let opening = false;
let deps = {};
const listeners = new Set();

export const advent = {
  get state() { return state; },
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

let asking = false; let askedAt = 0;
async function refresh() {
  if (asking || !store.state.identifiedAt || !net.socket.connected) return;
  asking = true; askedAt = Date.now();
  try {
    const r = await net.request('advent:get');
    if (r && r.ok) set(r);
  } finally { asking = false; }
}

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

// ---------------------------------------------------------------- opening it
const today = () => `${state.account}:${state.date}`;
function seen() { try { return localStorage.getItem(SEEN); } catch { return null; } }
function markSeen() { if (state && state.account) { try { localStorage.setItem(SEEN, today()); } catch { /* private browsing */ } } }

export async function openAdvent({ auto = false } = {}) {
  if (ui || opening) return;
  opening = true;
  try {
    if (!state) await refresh();
    if (!state || !state.open) { if (!auto) toast('The advent calendar is closed. It opens on December 14. 🎄', 'info'); return; }
    const { openCalendar } = await import('../views/adventCalendar.js');
    if (auto && !mayPop()) return; // (something came up while it was loading)
    markSeen();
    ui = openCalendar({ state, reidentify: deps.reidentify, onClose: () => { ui = null; } });
  } catch (err) {
    console.error(err);
    if (!auto) toast('The advent calendar couldn\'t open. Try again.', 'error');
  } finally { opening = false; }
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

function maybePop() {
  if (ui || opening || !state || !state.open || !state.account || !state.waiting || !store.state.account) return;
  if (seen() === today() || !mayPop()) return;
  openAdvent({ auto: true });
}

/** A round's starting (or started) under it: out of the way. */
function watchRoom(r) {
  if (ui && r && (r.status === 'playing' || r.countdown)) ui.close();
}

export function initAdvent({ reidentify } = {}) {
  deps = { reidentify };
  store.on('identifiedAt', () => { askedAt = 0; refresh(); }); // (signed in or out: someone else's doors)
  store.on('account', (account) => { if (ui && state && (state.account || null) !== ((account && account.name) || null)) ui.close(); });
  store.on('room', watchRoom);
  net.on('advent', (next) => set(next));
  window.addEventListener('popstate', () => { if (ui) ui.close(); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden && Date.now() - askedAt > 60_000) refresh(); });
  // (the server's day turns over while a page sits open)
  setInterval(() => { if (!document.hidden && Date.now() - askedAt > 5 * 60_000) refresh(); maybePop(); }, 1200);
}
