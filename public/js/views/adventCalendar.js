// 🎄 The advent calendar on screen: falling snow, a wooden cabinet strung with lights, twelve doors that swing open,
// a gift that shakes and bursts, money that counts up, an upgrade's card, or a holiday gun skin turning round in 3D.
// The server has already decided and saved what's behind a door before any of it plays (core/Advent.js): this only
// shows it, so Skip, Close or a reload never lose anything. Everything is drawn here in code (CSS, canvas, Three.js),
// every sound is made here (the site's sound kit: its mute and volume apply), and prefers-reduced-motion goes straight
// to the gift. Loaded when first opened, into the frame core/advent.js has already put up (which owns the ✕, Escape and
// closing). Nothing here may leave the screen blank: a reveal that fails ends itself and says what was given, and the 3D
// view is an extra over a plain 2D one.

import { net, store } from '../core/net.js';
import { h, clear, toast } from '../core/ui.js';
import { sound } from '../core/sound.js';
import { advent } from '../core/advent.js'; // (only what a tab opened before the last update has too)
import { openSignIn, openSignUp } from './account.js';

const GID = 'runfromverity';
const money = (n) => `$${Number(n || 0).toLocaleString()}`;
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const rnd = Math.random;
const PREVIEW_WAIT_MS = 6000; // (3D not here by then: the 2D view stops saying it's coming)

// ---------------------------------------------------------------- sounds (our own, made up of tones and noise)
function bells(tone, noise, at = 0, k = 1) { // a sleigh-bell shiver
  for (let i = 0; i < 5; i++) {
    const d = at + i * 0.018;
    tone({ freq: 2350 + (i % 3) * 420 + rnd() * 60, type: 'triangle', dur: 0.12, gain: 0.035 * k, delay: d });
    noise({ dur: 0.05, gain: 0.05 * k, filterFrom: 9000, filterTo: 5000, delay: d });
  }
}
sound.define('advOpen', (tone, noise) => { for (let i = 0; i < 3; i++) bells(tone, noise, i * 0.16, 1 - i * 0.2); });
sound.define('advCreak', (tone, noise) => {
  tone({ freq: 190, type: 'sawtooth', dur: 0.45, gain: 0.05, slideTo: 310 });
  tone({ freq: 97, type: 'square', dur: 0.4, gain: 0.025, slideTo: 140, delay: 0.05 });
  noise({ dur: 0.18, gain: 0.12, filterFrom: 900, filterTo: 300 });
  tone({ freq: 140, type: 'sine', dur: 0.14, gain: 0.16, delay: 0.5, slideTo: 80 });
});
sound.define('advRattle', (tone, noise, k = 1) => {
  noise({ dur: 0.07, gain: 0.14 * k, filterFrom: 2200, filterTo: 700 });
  tone({ freq: 220 * k + 180, type: 'square', dur: 0.04, gain: 0.04 });
  bells(tone, noise, 0.02, 0.5 * k);
});
sound.define('advBurst', (tone, noise) => {
  noise({ dur: 0.7, gain: 0.4, filterFrom: 7000, filterTo: 300 });
  tone({ freq: 150, type: 'sine', dur: 0.35, gain: 0.35, slideTo: 55 });
  // (a little tune of its own: up, a skip, and home)
  [587, 740, 880, 1175, 988, 1175].forEach((f, i) => {
    const d = 0.08 + i * 0.11 + (i === 5 ? 0.07 : 0);
    tone({ freq: f, type: 'triangle', dur: i === 5 ? 0.8 : 0.2, gain: 0.16, delay: d });
    tone({ freq: f * 2, type: 'sine', dur: i === 5 ? 0.6 : 0.12, gain: 0.05, delay: d });
  });
  bells(tone, noise, 0.1); bells(tone, noise, 0.45, 0.8); bells(tone, noise, 0.8, 0.6);
});
sound.define('advCoin', (tone, noise, k = 0) => tone({ freq: 1500 + k * 900, type: 'square', dur: 0.035, gain: 0.035 }));
sound.define('advCha', (tone) => { tone({ freq: 1568, type: 'triangle', dur: 0.14, gain: 0.14 }); tone({ freq: 2093, type: 'triangle', dur: 0.4, gain: 0.14, delay: 0.08 }); });
sound.define('advLocked', (tone, noise) => { tone({ freq: 130, type: 'square', dur: 0.08, gain: 0.08 }); tone({ freq: 110, type: 'square', dur: 0.1, gain: 0.08, delay: 0.09 }); noise({ dur: 0.06, gain: 0.12, filterFrom: 900, filterTo: 300 }); });
sound.define('advMystery', (tone, noise) => { [392, 523, 622, 784].forEach((f, i) => tone({ freq: f, type: 'sine', dur: 0.9, gain: 0.08, delay: i * 0.13 })); bells(tone, noise, 0.55, 0.7); });

// ---------------------------------------------------------------- the snow and the confetti (two canvases)
function canvasLoop(canvas, step) {
  const g = canvas.getContext('2d');
  if (!g) return () => {};
  let raf = 0; let last = performance.now(); let dead = false;
  const tick = (now) => {
    if (dead) return;
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = canvas.clientWidth; const hh = canvas.clientHeight;
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(hh * dpr)) { canvas.width = Math.round(w * dpr); canvas.height = Math.round(hh * dpr); }
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, hh);
    step(g, dt, w, hh, now / 1000);
    raf = requestAnimationFrame(tick);
  };
  raf = requestAnimationFrame(tick);
  return () => { dead = true; cancelAnimationFrame(raf); };
}

function snow(canvas) {
  const flakes = [];
  return canvasLoop(canvas, (g, dt, w, hh, t) => {
    const want = Math.min(170, Math.round((w * hh) / 6500));
    while (flakes.length < want) flakes.push({ x: rnd() * w, y: rnd() * hh, r: 0.7 + rnd() ** 2 * 3, v: 14 + rnd() * 34, s: rnd() * 40 });
    g.fillStyle = '#fff';
    for (const f of flakes) {
      f.y += f.v * (0.5 + f.r / 4) * dt; f.x += Math.sin(t * 0.7 + f.s) * 12 * dt;
      if (f.y > hh + 4) { f.y = -4; f.x = rnd() * w; }
      g.globalAlpha = 0.25 + f.r / 5;
      g.beginPath(); g.arc(f.x, f.y, f.r, 0, Math.PI * 2); g.fill();
    }
    g.globalAlpha = 1;
  });
}

function confettiCanvas(canvas) {
  let bits = [];
  const stop = canvasLoop(canvas, (g, dt, w, hh) => {
    bits = bits.filter((p) => p.y < hh + 30 && p.t < 6);
    for (const p of bits) {
      p.t += dt; p.vy += 520 * dt; p.vx *= Math.exp(-1.4 * dt); p.vy *= Math.exp(-1.2 * dt);
      p.x += (p.vx + Math.sin(p.t * 7 + p.s) * 40) * dt; p.y += p.vy * dt; p.a += p.va * dt;
      g.save(); g.translate(p.x, p.y); g.rotate(p.a); g.scale(1, Math.abs(Math.sin(p.t * 9 + p.s)) * 0.8 + 0.2);
      g.fillStyle = p.c; g.globalAlpha = Math.min(1, (6 - p.t) / 1.2);
      if (p.star) { g.beginPath(); for (let i = 0; i < 10; i++) { const a = (i / 10) * Math.PI * 2; const r = i % 2 ? p.w * 0.35 : p.w * 0.8; g.lineTo(Math.cos(a) * r, Math.sin(a) * r); } g.fill(); } else g.fillRect(-p.w / 2, -p.w / 4, p.w, p.w / 2);
      g.restore();
    }
  });
  return {
    stop,
    burst(x, y, n = 170) {
      const colors = ['#e8293f', '#27b060', '#ffc83d', '#ffffff', '#66c7ff', '#ff7ab8'];
      for (let i = 0; i < n; i++) {
        const a = rnd() * Math.PI * 2; const v = 120 + rnd() * 780;
        bits.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 320, a: rnd() * 6, va: (rnd() - 0.5) * 12, w: 6 + rnd() * 9, c: colors[i % colors.length], t: 0, s: rnd() * 9, star: i % 9 === 0 });
      }
    },
    clear() { bits = []; },
  };
}

/** The wrapped box that shakes and bursts (drawn in SVG; the lid's its own group so it can fly off). */
const GIFT_SVG = `<svg viewBox="0 0 200 200" aria-hidden="true">
  <defs>
    <linearGradient id="advBox" x1="0" x2="1"><stop offset="0" stop-color="#9d0f22"/><stop offset="0.45" stop-color="#e0283c"/><stop offset="1" stop-color="#8a0c1d"/></linearGradient>
    <linearGradient id="advRib" x1="0" x2="1"><stop offset="0" stop-color="#c98a14"/><stop offset="0.5" stop-color="#ffe08a"/><stop offset="1" stop-color="#c98a14"/></linearGradient>
    <pattern id="advDots" width="26" height="26" patternUnits="userSpaceOnUse"><circle cx="6" cy="7" r="2.4" fill="#fff" opacity="0.75"/><circle cx="19" cy="20" r="1.6" fill="#fff" opacity="0.55"/></pattern>
  </defs>
  <ellipse cx="100" cy="185" rx="70" ry="9" fill="#000" opacity="0.35"/>
  <g class="adv-gift-body"><rect x="42" y="92" width="116" height="90" rx="6" fill="url(#advBox)"/><rect x="42" y="92" width="116" height="90" rx="6" fill="url(#advDots)"/><rect x="88" y="92" width="24" height="90" fill="url(#advRib)"/></g>
  <g class="adv-gift-lid">
    <rect x="34" y="68" width="132" height="30" rx="6" fill="url(#advBox)"/><rect x="34" y="68" width="132" height="30" rx="6" fill="url(#advDots)"/><rect x="88" y="68" width="24" height="30" fill="url(#advRib)"/>
    <path d="M100 68 C 70 30 38 40 52 58 C 62 70 86 70 100 68 Z" fill="url(#advRib)" stroke="#a9700c" stroke-width="2"/>
    <path d="M100 68 C 130 30 162 40 148 58 C 138 70 114 70 100 68 Z" fill="url(#advRib)" stroke="#a9700c" stroke-width="2"/>
    <rect x="90" y="56" width="20" height="16" rx="5" fill="#ffd45e" stroke="#a9700c" stroke-width="2"/>
  </g>
</svg>`;

const BELL = (x, y, r) => `<circle cx="${x}" cy="${y}" r="${r}" fill="#ffd04a" stroke="#8a610c" stroke-width="1.2"/><path d="M${x - r * 0.7} ${y + r * 0.35}H${x + r * 0.7}" stroke="#8a610c" stroke-width="1.2"/>`;
const ART = {
  antlers: `<svg viewBox="0 0 100 100" aria-hidden="true">
    <g fill="none" stroke="#a96f3a" stroke-linecap="round" stroke-linejoin="round"><path d="M37 46C28 36 22 30 20 12M28 33L34 14M23 24L8 19M63 46C72 36 78 30 80 12M72 33L66 14M77 24L92 19" stroke-width="5.5"/></g>
    <circle cx="50" cy="66" r="28" fill="#f5c518" stroke="#a9800c" stroke-width="1.5"/>
    <path d="M27 49C38 34 62 34 73 49" fill="none" stroke="#b3122a" stroke-width="4" stroke-linecap="round"/>
    <ellipse cx="41" cy="59" rx="2.6" ry="5" fill="#141008"/><ellipse cx="59" cy="59" rx="2.6" ry="5" fill="#141008"/>
    <path d="M34 74C40 90 60 90 66 74" fill="none" stroke="#141008" stroke-width="2.6" stroke-linecap="round"/>
    <circle cx="50" cy="69" r="10" fill="#ff2a1a" opacity="0.3"/><circle cx="50" cy="69" r="6.5" fill="#e0121c"/><circle cx="48" cy="67" r="1.8" fill="#ffd9d2"/>
    ${BELL(8, 26, 4.5)}${BELL(34, 21, 4.5)}${BELL(66, 21, 4.5)}${BELL(92, 26, 4.5)}
  </svg>`,
  elf: `<svg viewBox="0 0 100 100" aria-hidden="true">
    <path d="M36 26C40 10 52 2 66 4C74 5 79 10 81 15C74 12 68 14 66 26Z" fill="#228043" stroke="#0f4522" stroke-width="1.2"/>
    <rect x="34" y="23" width="34" height="7" rx="3.5" fill="#c4202c"/>${BELL(81, 18, 4.5)}
    <circle cx="51" cy="39" r="12" fill="#d9a988"/><circle cx="46.5" cy="38" r="1.7" fill="#141008"/><circle cx="55.5" cy="38" r="1.7" fill="#141008"/><path d="M46 44Q51 48 56 44" fill="none" stroke="#141008" stroke-width="1.5" stroke-linecap="round"/>
    <path d="M37 51H65L69 74H33Z" fill="#228043"/><path d="M37 50L43 61L47 52L51 63L55 52L59 61L65 50Z" fill="#c4202c"/>
    <path d="M37 53L24 68M65 53L78 68" stroke="#228043" stroke-width="7" stroke-linecap="round"/><circle cx="23" cy="70" r="4" fill="#7a1620"/><circle cx="79" cy="70" r="4" fill="#7a1620"/>
    <rect x="34" y="68" width="34" height="6" fill="#241a14"/><rect x="47" y="67" width="8" height="8" fill="none" stroke="#ffd04a" stroke-width="2"/>
    <path d="M39 74H49L47 90H40ZM53 74H63L62 90H55Z" fill="#a31d27"/>
    <path d="M47 89H38C32 90 28 88 25 82C26 92 30 96 40 96H47ZM55 89H64C70 90 74 88 77 82C76 92 72 96 62 96H55Z" fill="#228043" stroke="#0f4522" stroke-width="1.2"/>
    ${BELL(25, 81, 3.5)}${BELL(77, 81, 3.5)}
  </svg>`,
  snowball: `<svg viewBox="0 0 100 100" aria-hidden="true">
    <ellipse cx="50" cy="90" rx="34" ry="6" fill="#bcd3ea" opacity="0.6"/>
    <circle cx="34" cy="68" r="17" fill="#f4f8ff" stroke="#9fb8d4" stroke-width="1.5"/><circle cx="66" cy="68" r="17" fill="#f4f8ff" stroke="#9fb8d4" stroke-width="1.5"/>
    <circle cx="50" cy="44" r="19" fill="#ffffff" stroke="#9fb8d4" stroke-width="1.5"/>
    <path d="M40 36C44 32 49 31 54 33M28 62C31 58 35 57 39 58M60 62C63 58 67 57 71 58" fill="none" stroke="#dce8f5" stroke-width="3" stroke-linecap="round"/>
    <g stroke="#7fb2e5" stroke-width="2" stroke-linecap="round"><path d="M82 14V30M74 22H90M76.5 16.5L87.5 27.5M87.5 16.5L76.5 27.5"/><path d="M16 12V24M10 18H22M12 14L20 22M20 14L12 22"/></g>
    <text x="50" y="50" text-anchor="middle" font-size="13" font-weight="800" fill="#3d6ea8" font-family="system-ui,sans-serif">15</text>
  </svg>`,
};
const WEAR_NAMES = { antlers: '🦌 Reindeer antlers', elf: '🧝 Elf outfit', crown: '👑 Cuck Crown', flagshirt: '🇮🇱 Israel flag shirt', magacap: '🧢 MAGA cap' };
const art = (item) => h('span.adv-art', { html: ART[item] || '', 'aria-hidden': 'true' });
const keyOf = (g) => (g && g.kind === 'skin' ? g.gun : g && g.kind === 'wear' ? g.item : null);

const DOOR_WOODS = 4;
const summary = (g) => (g.kind === 'money' ? money(g.amount) : g.kind === 'upgrade' ? `${g.name} upgrade` : g.kind === 'wear' ? g.name : g.kind === 'ability' ? `${g.name} (an ability, ${g.total || 15} a round)` : `${g.name} skin for the ${g.gunName}`);

/** A tab still running the loader from before an update asks for this: it can't open the new calendar, only say so. */
export function openCalendar() {
  toast('The site was updated. Reload the page to open the advent calendar.', 'warn', 8000);
  return null;
}

/** A string of lights. */
const bulbs = (n) => h('div.adv-lights', { 'aria-hidden': 'true' }, ...Array.from({ length: n }, (_v, i) => { const el = h('i'); el.style.setProperty('--i', String(i)); return el; }));

/** Is there WebGL to draw with? (Asked before the 3D code is even loaded.) */
function webglOk() {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return false;
    const lose = gl.getExtension('WEBGL_lose_context'); if (lose) lose.loseContext(); // (given straight back)
    return true;
  } catch { return false; }
}

/** frame: core/advent.js's overlay (root, scroll, box, closeBtn, hooks, close). */
export function mountCalendar(frame, { state, reidentify }) {
  let cal = state;
  let busy = false;
  let run = null; // the reveal that's playing: { door, timers, finish }
  let onStage = null; // the door whose reveal is up
  let stopSnow = null; let fx = null;
  let offState = null; let offWallet = null;
  let disposed = false;
  const { root, scroll, box, closeBtn } = frame;
  const gone = () => disposed || frame.closed;
  const close = () => frame.close();
  frame.hooks.dispose = dispose; // (first: whatever fails below is cleaned up)
  frame.hooks.escape = escape;

  const live = h('div.adv-sr', { 'aria-live': 'polite' });
  const snowCv = h('canvas.adv-snow', { 'aria-hidden': 'true' });
  const fxCv = h('canvas.adv-confetti', { 'aria-hidden': 'true' });
  const doorsEl = h('div.adv-doors');
  const foot = h('div.adv-foot');
  const sub = h('p.adv-sub');
  const stage = h('div.adv-stage', { hidden: true });
  const alertText = h('span');
  const alertRetry = h('button.btn.btn-go.btn-sm', { type: 'button' }, 'Try again');
  const alertBar = h('div.adv-alert', { role: 'alert', hidden: true }, alertText, alertRetry,
    h('button.btn.btn-sm', { type: 'button', onclick: () => hideAlert() }, 'OK'));
  box.replaceChildren(closeBtn,
    h('header.adv-head', h('h2', { id: 'adv-title' }, h('span', { 'aria-hidden': 'true' }, '🎄 '), 'Advent Calendar'), sub),
    bulbs(18), doorsEl, bulbs(18), foot);
  root.prepend(snowCv);
  root.append(stage, alertBar, fxCv, live);

  /** Something went wrong: said where it can't be scrolled out of sight. retry: what Try again does. */
  function warn(text, retry = null) {
    alertText.textContent = text;
    alertRetry.hidden = !retry;
    alertRetry.onclick = retry ? () => { hideAlert(); retry(); } : null;
    alertBar.hidden = false;
  }
  function hideAlert() { alertBar.hidden = true; }

  // ------------------------------------------------------------ the doors
  function peek(g) {
    if (!g) return null;
    if (g.kind === 'money') return [h('b.adv-peek-i', '💵'), h('span', money(g.amount))];
    if (g.kind === 'upgrade') return [h('b.adv-peek-i', g.icon), h('span', g.name)];
    if (g.kind === 'wear') return [art(g.item), h('span', g.name)];
    if (g.kind === 'ability') return [art(g.item), h('span', `${g.name} · ${g.total} a round`)];
    return [h('b.adv-peek-i', g.icon), h('span', g.name)];
  }

  function doorEl(d) {
    const reserved = d.status === 'reserved';
    const opened = d.status === 'opened';
    const ready = d.status === 'ready';
    const label = reserved ? `Door ${d.n}, Christmas Day: something big is coming`
      : opened ? `Door ${d.n}, opened: ${summary(d.gift)}. Show it again`
        : ready ? `Open door ${d.n}` : `Door ${d.n}, opens December ${d.day}`;
    const flap = h('span.adv-flap', { 'aria-hidden': 'true' },
      h('span.adv-num', String(d.n)),
      reserved ? h('span.adv-tag', 'Something big is coming') : h('span.adv-tag', opened ? '' : ready ? (cal.account ? 'Open me!' : 'Sign in') : `Dec ${d.day}`),
      reserved ? h('span.adv-star', '★') : h('span.adv-knob'),
      !ready && !reserved && !opened && h('span.adv-lock', '🔒'));
    const inside = h('span.adv-inside', { 'aria-hidden': 'true' }, opened ? [h('small.adv-peek-n', String(d.n)), peek(d.gift)] : null);
    return h(`button.adv-door.${d.status}.wood${d.n % DOOR_WOODS}${d.n === 12 ? '.grand' : ''}`, { // (Christmas Day's is the grand one)
      type: 'button', 'aria-label': label, dataset: { door: String(d.n) }, onclick: () => pick(d.n),
    }, inside, flap);
  }

  function render() {
    const focused = document.activeElement && document.activeElement.dataset ? document.activeElement.dataset.door : null;
    const doors = cal.doors.map(doorEl); // (made before the old ones go: a fault leaves those, not a blank)
    clear(doorsEl);
    doorsEl.append(...doors);
    sub.textContent = !cal.account ? 'A gift behind every door till Christmas. Sign in to an account to open yours.'
      : cal.waiting ? `${cal.waiting === 1 ? 'A gift is' : `${cal.waiting} gifts are`} waiting. Missed doors stay open till December 31.`
        : 'A new door every day till Christmas. Missed one? It waits for you till December 31.';
    clear(foot);
    if (!cal.account) {
      foot.append(h('div.adv-signin', h('span', 'Gifts are kept on your account.'),
        h('button.btn.btn-go', { type: 'button', onclick: () => { close(); openSignIn(reidentify); } }, 'Sign in'),
        h('button.btn', { type: 'button', onclick: () => { close(); openSignUp(reidentify); } }, 'Create an account')));
    }
    const skins = Object.entries((store.state.wallet && store.state.wallet.skins && store.state.wallet.skins[GID]) || {}).filter(([, s]) => s);
    if (cal.account && skins.length) {
      foot.append(h('div.adv-skins', h('span.adv-skins-h', 'Your holiday looks'), ...skins.map(([gun, s]) => {
        const door = cal.doors.find((d) => keyOf(d.gift) === gun);
        const name = door ? `${door.gift.icon} ${door.gift.name}` : WEAR_NAMES[gun] || gun;
        return h(`button.adv-skin${s.on ? '.on' : ''}`, { type: 'button', 'aria-pressed': String(Boolean(s.on)), title: s.on ? 'Take it off' : 'Put it on', onclick: () => setSkin(gun, !s.on) },
          h('span', name), h('small', s.on ? 'on' : 'off'));
      })));
    }
    if (focused) { const el = doorsEl.querySelector(`[data-door="${focused}"]`); if (el) el.focus(); }
  }

  async function setSkin(gun, on) {
    hideAlert();
    if (!advent.online) { warn('Reconnecting to the server… Try again in a moment.', () => setSkin(gun, on)); return false; }
    const r = await net.request('wallet:gunsmith', { gameId: GID, action: 'skin', gun, part: on ? 'on' : 'off' });
    if (gone()) return false;
    if (!r || !r.ok) { warn((r && r.error) || "Couldn't change that.", () => setSkin(gun, on)); return false; }
    if (r.wallet) store.set({ wallet: r.wallet });
    for (const d of cal.doors) if (keyOf(d.gift) === gun) d.gift.on = on;
    sound.play('click');
    render();
    return true;
  }

  function shake(el) { el.classList.remove('adv-no'); void el.offsetWidth; el.classList.add('adv-no'); }

  const doorOf = (n) => doorsEl.querySelector(`[data-door="${n}"]`);

  /** A claim that didn't come off. Asking again is safe: the server never pays a door twice. */
  function refused(n, text) {
    render();
    const el = doorOf(n);
    if (el) shake(el);
    sound.play('advLocked');
    live.textContent = text;
    warn(text, () => pick(n));
  }

  async function pick(n) {
    const d = cal.doors.find((x) => x.n === n);
    const el = doorOf(n);
    if (!d || !el || busy || run || !stage.hidden) return;
    wake();
    if (d.status === 'reserved') { shake(el); sound.play('advMystery'); live.textContent = 'Door 12: something big is coming.'; el.classList.add('glint'); setTimeout(() => el.classList.remove('glint'), 1400); return; }
    if (d.status === 'locked') { shake(el); sound.play('advLocked'); live.textContent = `Door ${n} opens on December ${d.day}.`; return; }
    if (d.status === 'opened') { hideAlert(); guard(d, () => reveal(d, { again: true })); return; }
    if (!cal.account) { shake(el); sound.play('advLocked'); live.textContent = 'Sign in to an account to open the doors.'; const b = foot.querySelector('button'); if (b) b.focus(); return; }
    hideAlert();
    // (not sent while disconnected: it'd arrive later, before the server knows who we are)
    if (!advent.online) { refused(n, 'Reconnecting to the server… Try again in a moment.'); return; }
    busy = true; el.classList.add('asking'); el.setAttribute('aria-busy', 'true');
    live.textContent = `Opening door ${n}…`;
    const r = await net.request('advent:open', { door: n });
    if (gone()) return;
    if (!r || !r.ok || !r.gift || !r.calendar) {
      busy = false;
      refused(n, (r && r.error) || "Couldn't open it.");
      advent.refresh(); // (the door may have opened and only the answer got lost)
      return;
    }
    const door = { ...d, status: 'opened', gift: r.gift };
    const moving = !calm();
    // (playing first, so what's told about the new calendar doesn't redraw the door that's about to swing)
    if (moving) run = { door, timers: [], finish: () => { render(); reveal(door, { instant: true }); } };
    busy = false;
    cal = r.calendar; advent.set(r.calendar);
    el.classList.remove('asking'); el.removeAttribute('aria-busy');
    if (!moving) { render(); guard(door, () => reveal(door, {})); return; }
    guard(door, () => {
      el.classList.add('swing'); sound.play('advCreak');
      el.querySelector('.adv-inside').replaceChildren(h('span.adv-glow'));
      showSkip();
      run.timers.push(setTimeout(() => { run = null; guard(door, () => reveal(door, {})); }, 950));
    });
  }

  /** A step of a reveal. It fails: the reveal ends and what was given is said (it's saved already). */
  function guard(door, fn) {
    try { fn(); } catch (err) {
      console.error(err);
      endStage();
      try { render(); } catch (e) { console.error(e); } // (the doors may be what's failing: still say what was given)
      let what = 'your gift';
      try { what = summary(door.gift); } catch { /* not even that */ }
      warn(`Door ${door.n} gave ${what}. It's saved to your account.`);
    }
  }

  // ------------------------------------------------------------ the gift
  const skipBtn = h('button.btn.adv-skip', { type: 'button', onclick: () => skip() }, 'Skip ⏭');
  function showSkip() { if (!skipBtn.isConnected) root.append(skipBtn); skipBtn.focus(); }
  function hideSkip() { skipBtn.remove(); }
  function skip() {
    if (!run) return;
    const r = run; run = null;
    r.timers.forEach(clearTimeout);
    guard(r.door, r.finish);
  }

  function cleanStage() {
    for (const c of stage.cleanups || []) { try { c(); } catch (err) { console.error(err); } }
    stage.cleanups = [];
  }

  function endStage() {
    if (run) { run.timers.forEach(clearTimeout); run = null; }
    onStage = null;
    hideSkip();
    stage.hidden = true; scroll.inert = false; root.classList.remove('staged');
    cleanStage(); clear(stage);
    if (fx) fx.clear();
  }

  /** Escape: skips what's playing, then puts the gift away; false: nothing of ours to end (the frame closes). */
  function escape() {
    if (run) { skip(); return true; }
    if (!stage.hidden) { done(onStage); return true; }
    return false;
  }

  function reveal(door, { again = false, instant = false } = {}) {
    cleanStage();
    clear(stage);
    onStage = door.n;
    stage.hidden = false; scroll.inert = true; root.classList.add('staged');
    let still = again || instant || calm();
    const rays = h('div.adv-rays', { 'aria-hidden': 'true' });
    const card = h('div.adv-reward');
    const present = h('div.adv-gift', { html: GIFT_SVG, 'aria-hidden': 'true' });
    stage.append(rays, h('div.adv-stage-in', present, card));
    const show = () => {
      run = null; hideSkip();
      present.remove();
      rays.classList.add('on');
      fill(card, door, still);
      card.classList.add('in');
      live.textContent = `Door ${door.n}: ${summary(door.gift)}.`;
      if (!again && !calm()) {
        stage.classList.add('flash'); setTimeout(() => stage.classList.remove('flash'), 600);
        if (fx) fx.burst(window.innerWidth / 2, window.innerHeight * 0.4);
      }
      if (!again) sound.play('advBurst');
      card.querySelector('.adv-ok').focus();
    };
    if (still) { show(); return; }
    present.classList.add('drop');
    run = { door, timers: [], finish: () => { still = true; show(); } }; // (skipped: straight to the gift, the money already counted)
    showSkip();
    const later = (ms, fn) => run.timers.push(setTimeout(() => guard(door, fn), ms));
    later(520, () => { present.classList.add('shake1'); sound.play('advRattle', 0.6); });
    later(900, () => sound.play('advRattle', 0.8));
    later(1200, () => { present.classList.add('shake2'); sound.play('advRattle', 1); });
    later(1450, () => sound.play('advRattle', 1.2));
    later(1700, () => sound.play('advRattle', 1.4));
    later(1950, () => { present.classList.add('burst'); });
    later(2250, () => show());
  }

  function countUp(el, amount, still) {
    if (still) { el.textContent = `+${money(amount)}`; return; }
    const t0 = performance.now(); let lastTick = 0; let raf = 0;
    const step = (now) => {
      const k = Math.min(1, (now - t0) / 1500);
      el.textContent = `+${money(Math.round(amount * (1 - (1 - k) ** 3)))}`;
      if (now - lastTick > 70 && k < 0.98) { lastTick = now; sound.play('advCoin', k); }
      if (k < 1) raf = requestAnimationFrame(step); else { sound.play('advCha'); el.classList.add('done'); }
    };
    raf = requestAnimationFrame(step);
    // (no animation frames, e.g. a background tab: the figure's there anyway)
    const last = setTimeout(() => { el.textContent = `+${money(amount)}`; }, 2000);
    stage.cleanups.push(() => { cancelAnimationFrame(raf); clearTimeout(last); });
  }

  /** What was behind the door. */
  function fill(card, door, still) {
    const g = door.gift;
    const kids = [h('div.adv-kicker', `Door ${door.n} · December ${door.day}`)];
    if (g.kind === 'money') {
      const amount = h('div.adv-money', '+$0');
      countUp(amount, g.amount, still);
      kids.push(h('div.adv-coins', { 'aria-hidden': 'true' }, '💰'), amount,
        h('p', g.instead === 'skin' ? 'You already have that skin, so here\'s money instead.' : g.instead === 'wear' ? 'You already have that one, so here\'s money instead.' : g.instead === 'upgrade' ? 'No upgrade left to give you at this level, so here\'s money instead.' : g.instead === 'ability' ? 'You already have the Snowballs, so here\'s money instead.' : 'Spend it in Upgrade Development, in Run from Verity.'));
    } else if (g.kind === 'upgrade') {
      kids.push(h('div.adv-up', h('div.adv-up-i', g.icon), h('div.adv-up-t', g.name), g.branch && h('div.adv-up-b', g.branch)),
        h('p', g.desc), h('p.adv-note', `Yours now: ${money(g.price)} of upgrade, free. It's in Upgrade Development.`));
    } else if (g.kind === 'ability') {
      kids.push(h('div.adv-up', h('div.adv-flat', art(g.item)), h('div.adv-up-t', g.name), h('div.adv-up-b', 'A new ability · Run from Verity')),
        h('p', g.desc),
        h('p.adv-note', `${g.total} every round, all winter. Pick ❄️ Snowballs as your ability in Upgrade Development (Winter branch); the 🌨️ Snow Cannon there turns them into a gun.`));
    } else if (keyOf(g)) {
      const wear = g.kind === 'wear';
      const canvas = h('canvas', { role: 'img', 'aria-label': wear ? `${g.name}, on show` : `The ${g.gunName} with its ${g.name} skin, turning round` });
      const coming = h('small', 'Loading the 3D view…');
      const view = h('div.adv-preview', canvas, h('div.adv-flat', wear ? art(g.item) : h('div.adv-up-i', g.icon), coming));
      const toggle = h('button.btn', { type: 'button' });
      const status = h('p.adv-note');
      let preview = null;
      const paintToggle = () => {
        toggle.textContent = g.on ? 'Take it off' : 'Put it on';
        if (wear) status.textContent = !g.on ? 'It\'s off. Put it back on whenever you like.' : g.item === 'antlers' ? 'It\'s on. You\'ll wear them whenever you play Verity.' : 'It\'s on. You\'ll wear it whenever you hide.';
        else status.textContent = !g.hasGun ? `Kept for you: it goes on your ${g.gunName} as soon as you unlock the gun.`
          : g.on ? `It's on your ${g.gunName} now.` : `It's off. Your ${g.gunName} looks as before.`;
      };
      toggle.onclick = async () => {
        toggle.disabled = true;
        let ok = false;
        try { ok = await setSkin(keyOf(g), !g.on); } finally { toggle.disabled = false; }
        if (!ok) return;
        g.on = !g.on; // (setSkin's done the calendar's own copy; this one's the reveal's)
        const real = cal.doors.find((d) => d.n === door.n);
        if (real && real.gift) g.on = real.gift.on;
        paintToggle();
        if (preview) preview.setSkin(g.on);
      };
      paintToggle();
      kids.push(h('div.adv-skin-name', `${g.icon} ${g.name}`), h('div.adv-skin-gun', wear ? (g.item === 'antlers' ? 'Verity accessory' : 'Player skin') : `${g.gunName} skin`), view, h('p', g.desc), status);
      let over = false; let slow = null; let begin = null;
      const flat = () => {
        clearTimeout(slow); coming.textContent = '';
        view.classList.remove('live');
        if (preview) { const p = preview; preview = null; p.dispose(); }
      };
      stage.cleanups.push(() => { over = true; clearTimeout(begin); flat(); });
      if (!webglOk()) coming.textContent = '';
      else {
        slow = setTimeout(() => { coming.textContent = ''; }, PREVIEW_WAIT_MS);
        // (after the card's on screen: building the scene holds everything up for a moment)
        begin = setTimeout(() => {
          import('./adventScene.js').then((m) => (over ? null : (wear ? m.wearPreview : m.gunPreview)(canvas, keyOf(g), { skin: g.on, spin: !calm(), onFail: flat }))).then((p) => {
            if (!p) return;
            if (over) { p.dispose(); return; }
            clearTimeout(slow);
            preview = p;
            preview.setSkin(g.on); // (put on or taken off while it was loading)
            view.classList.add('live');
          }).catch((err) => { console.warn('advent preview:', err); if (!over) flat(); });
        }, 450);
      }
      kids.push(h('div.adv-row', toggle, h('button.btn.btn-go.adv-ok', { type: 'button', onclick: () => done(door.n) }, 'Lovely!')));
    }
    if (!keyOf(g)) kids.push(h('div.adv-row', h('button.btn.btn-go.adv-ok', { type: 'button', onclick: () => done(door.n) }, 'Lovely!')));
    clear(card);
    card.append(...kids.filter(Boolean));
  }

  function done(n) {
    endStage(); render();
    const el = doorsEl.querySelector(`[data-door="${n}"]`);
    if (el) el.focus();
  }

  // ------------------------------------------------------------ starting, clearing up
  /** The sound kit (a browser that refuses one only costs the sounds). */
  function wake() { try { sound.wake(); } catch (err) { console.warn(err); } }

  function dispose() {
    if (disposed) return;
    disposed = true;
    for (const fn of [endStage, offState, offWallet, stopSnow, fx && fx.stop]) {
      try { if (fn) fn(); } catch (err) { console.error(err); }
    }
  }

  render();
  offState = advent.on((next) => { cal = next; if (!busy && !run) render(); });
  offWallet = store.on('wallet', () => { if (!busy && !run) render(); });
  // (the extras, after the doors are there: none of them is needed to open one)
  try {
    if (!calm()) { stopSnow = snow(snowCv); fx = confettiCanvas(fxCv); }
    wake(); sound.play('advOpen');
  } catch (err) { console.warn(err); }
  setTimeout(() => {
    if (gone()) return;
    const first = doorsEl.querySelector('.adv-door.ready') || closeBtn;
    first.focus({ preventScroll: true });
  }, 60);
}
