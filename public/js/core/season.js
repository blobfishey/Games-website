// The site's season (server/core/Season.js; a staff switch): html.season-<id> turns its look on (public/css/winter.css),
// a few decorations go in behind the page, and its music plays (core/music.js). Off: none of it, the site as it always was.
// It follows the switch at once for everyone connected (the 'season' event: app.js), no refresh. Games read
// store.state.season too, but a round keeps what it started with (the game's own state says).

import { store } from './net.js';
import { music } from './music.js';

let deco = null;
let now = null;

/** Behind everything (like .bg-decor): falling snow; nothing here ever takes a click. */
function decorations(id) {
  if (deco) { deco.remove(); deco = null; }
  if (id !== 'winter') return;
  deco = document.createElement('div');
  deco.className = 'season-deco';
  deco.setAttribute('aria-hidden', 'true');
  deco.innerHTML = '<div class="season-snow s1"></div><div class="season-snow s2"></div><div class="season-snow s3"></div><div class="season-drift"></div>';
  document.body.append(deco); // (after .bg-decor, both at z-index -1: so it's drawn over that, and under everything else)
}

function apply(info) {
  const id = (info && info.id) || null;
  if (id === now) return;
  const html = document.documentElement;
  for (const c of [...html.classList]) if (c.startsWith('season-')) html.classList.remove(c);
  if (id) html.classList.add(`season-${id}`);
  if (id) html.dataset.season = id; else delete html.dataset.season;
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.content = id === 'winter' ? '#0c2418' : '#0d0e1f';
  decorations(id);
  music.setSeason(id);
  now = id;
}

store.on('season', apply);
if (store.state.season) apply(store.state.season);

/** The season that's on now ('winter'), or null. */
export const seasonNow = () => now;
