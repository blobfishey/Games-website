// 🎄 The advent calendar on screen: falling snow, a wooden cabinet strung with lights, twelve doors that swing open,
// a gift that shakes and bursts, money that counts up, an upgrade's card, or a holiday gun skin turning round in 3D.
// The server has already decided and saved what's behind a door before any of it plays (core/Advent.js): this only
// shows it, so Skip, Close or a reload never lose anything. Everything is drawn here in code (CSS, canvas, Three.js),
// every sound is made here (the site's sound kit: its mute and volume apply), and prefers-reduced-motion goes straight
// to the gift. Loaded when first opened (core/advent.js).

import { net, store } from '../core/net.js';
import { h, clear } from '../core/ui.js';
import { sound } from '../core/sound.js';
import { advent } from '../core/advent.js';
import { openSignIn, openSignUp } from './account.js';

const GID = 'runfromverity';
const money = (n) => `$${Number(n || 0).toLocaleString()}`;
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const rnd = Math.random;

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

const DOOR_WOODS = 4;
const summary = (g) => (g.kind === 'money' ? money(g.amount) : g.kind === 'upgrade' ? `${g.name} upgrade` : `${g.name} skin for the ${g.gunName}`);

export function openCalendar({ state, reidentify, onClose }) {
  let cal = state;
  let closed = false; let busy = false;
  let run = null; // the reveal that's playing: { timers, finish, preview }
  let stopSnow = null;
  const opener = document.activeElement;

  const live = h('div.adv-sr', { 'aria-live': 'polite' });
  const snowCv = h('canvas.adv-snow', { 'aria-hidden': 'true' });
  const fxCv = h('canvas.adv-confetti', { 'aria-hidden': 'true' });
  const doorsEl = h('div.adv-doors');
  const foot = h('div.adv-foot');
  const sub = h('p.adv-sub');
  const closeBtn = h('button.adv-x', { type: 'button', 'aria-label': 'Close the advent calendar', title: 'Close (Esc)', onclick: () => close() }, '✕');
  const bulbs = (n) => h('div.adv-lights', { 'aria-hidden': 'true' }, ...Array.from({ length: n }, (_v, i) => h('i', { style: { '--i': String(i) } })));
  const box = h('div.adv-box',
    closeBtn,
    h('header.adv-head', h('h2', { id: 'adv-title' }, h('span', { 'aria-hidden': 'true' }, '🎄 '), 'Advent Calendar'), sub),
    bulbs(18), doorsEl, bulbs(18), foot);
  const scroll = h('div.adv-scroll', box);
  const stage = h('div.adv-stage', { hidden: true });
  const root = h('div.advent', { role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'adv-title' }, snowCv, scroll, stage, fxCv, live);
  document.body.append(root);
  document.body.classList.add('advent-open');
  if (!calm()) stopSnow = snow(snowCv);
  const fx = calm() ? null : confettiCanvas(fxCv);
  sound.wake(); sound.play('advOpen');

  // ------------------------------------------------------------ the doors
  function peek(g) {
    if (!g) return null;
    if (g.kind === 'money') return [h('b.adv-peek-i', '💵'), h('span', money(g.amount))];
    if (g.kind === 'upgrade') return [h('b.adv-peek-i', g.icon), h('span', g.name)];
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
    clear(doorsEl);
    doorsEl.append(...cal.doors.map(doorEl));
    sub.textContent = !cal.account ? 'A gift behind every door till Christmas. Sign in to an account to open yours.'
      : cal.waiting ? `${cal.waiting === 1 ? 'A gift is' : `${cal.waiting} gifts are`} waiting. Missed doors stay open till December 31.`
        : 'A new door every day till Christmas. Missed one? It waits for you till December 31.';
    clear(foot);
    if (!cal.account) {
      foot.append(h('div.adv-signin', h('span', 'Gifts are kept on your account.'),
        h('button.btn.btn-go', { type: 'button', onclick: () => { close(); openSignIn(reidentify); } }, 'Sign in'),
        h('button.btn', { type: 'button', onclick: () => { close(); openSignUp(reidentify); } }, 'Create an account')));
    }
    const skins = Object.entries((store.state.wallet && store.state.wallet.skins && store.state.wallet.skins[GID]) || {});
    if (cal.account && skins.length) {
      foot.append(h('div.adv-skins', h('span.adv-skins-h', 'Your holiday skins'), ...skins.map(([gun, s]) => {
        const door = cal.doors.find((d) => d.gift && d.gift.kind === 'skin' && d.gift.gun === gun);
        const name = door ? `${door.gift.icon} ${door.gift.name}` : gun;
        return h(`button.adv-skin${s.on ? '.on' : ''}`, { type: 'button', 'aria-pressed': String(Boolean(s.on)), title: s.on ? 'Take it off' : 'Put it on', onclick: () => setSkin(gun, !s.on) },
          h('span', name), h('small', s.on ? 'on' : 'off'));
      })));
    }
    if (focused) { const el = doorsEl.querySelector(`[data-door="${focused}"]`); if (el) el.focus(); }
  }

  async function setSkin(gun, on) {
    const r = await net.request('wallet:gunsmith', { gameId: GID, action: 'skin', gun, part: on ? 'on' : 'off' });
    if (closed) return false;
    if (!r || !r.ok) { live.textContent = (r && r.error) || "Couldn't change that."; return false; }
    if (r.wallet) store.set({ wallet: r.wallet });
    for (const d of cal.doors) if (d.gift && d.gift.kind === 'skin' && d.gift.gun === gun) d.gift.on = on;
    sound.play('click');
    render();
    return true;
  }

  function shake(el) { el.classList.remove('adv-no'); void el.offsetWidth; el.classList.add('adv-no'); }

  async function pick(n) {
    const d = cal.doors.find((x) => x.n === n);
    const el = doorsEl.querySelector(`[data-door="${n}"]`);
    if (!d || busy || run) return;
    sound.wake();
    if (d.status === 'reserved') { shake(el); sound.play('advMystery'); live.textContent = 'Door 12: something big is coming.'; el.classList.add('glint'); setTimeout(() => el.classList.remove('glint'), 1400); return; }
    if (d.status === 'locked') { shake(el); sound.play('advLocked'); live.textContent = `Door ${n} opens on December ${d.day}.`; return; }
    if (d.status === 'opened') { reveal(d, { again: true }); return; }
    if (!cal.account) { shake(el); sound.play('advLocked'); live.textContent = 'Sign in to an account to open the doors.'; const b = foot.querySelector('button'); if (b) b.focus(); return; }
    busy = true; el.classList.add('asking');
    const r = await net.request('advent:open', { door: n });
    busy = false;
    if (closed) return;
    el.classList.remove('asking');
    if (!r || !r.ok) {
      shake(el); sound.play('advLocked'); live.textContent = (r && r.error) || "Couldn't open it.";
      sub.textContent = live.textContent;
      return;
    }
    cal = r.calendar; advent.set(r.calendar);
    const door = { ...d, status: 'opened', gift: r.gift };
    if (calm()) { render(); reveal(door, {}); return; }
    el.classList.add('swing'); sound.play('advCreak');
    el.querySelector('.adv-inside').replaceChildren(h('span.adv-glow'));
    run = { timers: [], finish: () => { render(); reveal(door, { instant: true }); } };
    showSkip();
    run.timers.push(setTimeout(() => { run = null; reveal(door, {}); }, 950));
  }

  // ------------------------------------------------------------ the gift
  const skipBtn = h('button.btn.adv-skip', { type: 'button', onclick: () => skip() }, 'Skip ⏭');
  function showSkip() { if (!skipBtn.isConnected) root.append(skipBtn); skipBtn.focus(); }
  function hideSkip() { skipBtn.remove(); }
  function skip() {
    if (!run) return;
    const r = run; run = null;
    r.timers.forEach(clearTimeout);
    r.finish();
  }

  function endStage() {
    if (run) { run.timers.forEach(clearTimeout); run = null; }
    hideSkip();
    for (const c of stage.cleanups || []) c();
    stage.cleanups = [];
    stage.hidden = true; clear(stage);
    scroll.inert = false;
    if (fx) fx.clear();
  }

  function reveal(door, { again = false, instant = false } = {}) {
    for (const c of stage.cleanups || []) c();
    stage.cleanups = [];
    clear(stage);
    stage.hidden = false; scroll.inert = true;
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
    run = { timers: [], finish: () => { still = true; show(); } }; // (skipped: straight to the gift, the money already counted)
    showSkip();
    const later = (ms, fn) => run.timers.push(setTimeout(fn, ms));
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
    stage.cleanups.push(() => cancelAnimationFrame(raf));
  }

  /** What was behind the door. */
  function fill(card, door, still) {
    const g = door.gift;
    const kids = [h('div.adv-kicker', `Door ${door.n} · December ${door.day}`)];
    if (g.kind === 'money') {
      const amount = h('div.adv-money', '+$0');
      countUp(amount, g.amount, still);
      kids.push(h('div.adv-coins', { 'aria-hidden': 'true' }, '💰'), amount,
        h('p', g.instead === 'skin' ? 'You already have that skin, so here\'s money instead.' : g.instead === 'upgrade' ? 'No upgrade left to give you at this level, so here\'s money instead.' : 'Spend it in Upgrade Development, in Run from Verity.'));
    } else if (g.kind === 'upgrade') {
      kids.push(h('div.adv-up', h('div.adv-up-i', g.icon), h('div.adv-up-t', g.name), g.branch && h('div.adv-up-b', g.branch)),
        h('p', g.desc), h('p.adv-note', `Yours now: ${money(g.price)} of upgrade, free. It's in Upgrade Development.`));
    } else if (g.kind === 'skin') {
      const view = h('div.adv-preview', h('canvas', { role: 'img', 'aria-label': `The ${g.gunName} with its ${g.name} skin, turning round` }));
      const toggle = h('button.btn', { type: 'button' });
      const status = h('p.adv-note');
      let preview = null;
      const paintToggle = () => {
        toggle.textContent = g.on ? 'Take it off' : 'Put it on';
        status.textContent = !g.hasGun ? `Kept for you: it goes on your ${g.gunName} as soon as you unlock the gun.`
          : g.on ? `It's on your ${g.gunName} now.` : `It's off. Your ${g.gunName} looks as before.`;
      };
      toggle.onclick = async () => {
        toggle.disabled = true;
        const ok = await setSkin(g.gun, !g.on);
        toggle.disabled = false;
        if (!ok) return;
        g.on = !g.on; // (setSkin's done the calendar's own copy; this one's the reveal's)
        const real = cal.doors.find((d) => d.n === door.n);
        if (real && real.gift) g.on = real.gift.on;
        paintToggle();
        if (preview) preview.setSkin(g.on);
      };
      paintToggle();
      kids.push(h('div.adv-skin-name', `${g.icon} ${g.name}`), h('div.adv-skin-gun', `${g.gunName} skin`), view, h('p', g.desc), status);
      let gone = false;
      stage.cleanups.push(() => { gone = true; if (preview) preview.dispose(); preview = null; });
      import('./adventScene.js').then((m) => m.gunPreview(view.querySelector('canvas'), g.gun, { skin: g.on, spin: !calm() })).then((p) => {
        if (gone) p.dispose(); else preview = p;
      }).catch((err) => { console.error(err); view.replaceChildren(h('div.adv-up-i', g.icon)); });
      kids.push(h('div.adv-row', toggle, h('button.btn.btn-go.adv-ok', { type: 'button', onclick: () => done(door.n) }, 'Lovely!')));
    }
    if (g.kind !== 'skin') kids.push(h('div.adv-row', h('button.btn.btn-go.adv-ok', { type: 'button', onclick: () => done(door.n) }, 'Lovely!')));
    clear(card);
    card.append(...kids.filter(Boolean));
  }

  function done(n) {
    endStage(); render();
    const el = doorsEl.querySelector(`[data-door="${n}"]`);
    if (el) el.focus();
  }

  // ------------------------------------------------------------ keys, closing
  const onKey = (e) => {
    if (document.querySelector('#modal-root > *')) return; // (a sign-in box over it: its keys)
    if (e.key === 'Escape') {
      e.preventDefault(); e.stopPropagation();
      if (run) skip(); else if (!stage.hidden) done((stage.querySelector('.adv-kicker') || { textContent: '' }).textContent.match(/\d+/)?.[0]); else close();
      return;
    }
    if (e.key === 'Tab') {
      const all = [...root.querySelectorAll('button:not([disabled])')].filter((b) => !b.closest('[inert]') && !b.closest('[hidden]') && b.offsetParent !== null);
      if (!all.length) return;
      const i = all.indexOf(document.activeElement);
      const next = e.shiftKey ? (i <= 0 ? all.length - 1 : i - 1) : (i + 1) % all.length;
      e.preventDefault(); all[next].focus();
    }
    e.stopPropagation(); // (nothing typed here reaches the page underneath)
  };
  window.addEventListener('keydown', onKey, true);

  const offState = advent.on((next) => { cal = next; if (!busy && !run) render(); });
  const offWallet = store.on('wallet', () => { if (!busy && !run) render(); });

  function close() {
    if (closed) return;
    closed = true;
    endStage();
    window.removeEventListener('keydown', onKey, true);
    offState(); offWallet();
    if (stopSnow) stopSnow();
    if (fx) fx.stop();
    root.remove();
    document.body.classList.remove('advent-open');
    if (opener && opener.isConnected && opener.focus) opener.focus();
    if (onClose) onClose();
  }

  render();
  setTimeout(() => {
    if (closed) return;
    const first = doorsEl.querySelector('.adv-door.ready') || closeBtn;
    first.focus({ preventScroll: true });
  }, 60);
  return { close };
}
