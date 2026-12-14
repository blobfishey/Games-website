import { h } from '../core/ui.js';
import { net, store } from '../core/net.js';
import { saveProfile } from '../core/profile.js';
import { sound } from '../core/sound.js';
import { music } from '../core/music.js';

/** Change your name (like the home page's name box): saved in this browser and sent to the server. */
export async function setMyName(name) {
  const p = store.state.profile;
  const v = String(name || '').trim().slice(0, 20);
  // (a name staff gave you stays: see app.js adoptName; signed in, your username is your name)
  if (!p || !v || store.state.named || store.state.account) return false;
  p.name = v;
  delete p.isNew;
  saveProfile(p);
  store.set({ profile: p });
  const res = await net.request('profile:set', p);
  if (res.ok && res.profile.name !== p.name) { p.name = res.profile.name; saveProfile(p); store.set({ profile: p }); }
  return Boolean(res.ok);
}

export function soundButton() {
  const btn = h('button.btn.btn-icon.btn-ghost', {
    title: 'Toggle sound',
    'aria-label': 'Toggle sound',
    onclick: () => {
      sound.toggle();
      render();
      sound.play('click');
    },
  });
  const render = () => { btn.textContent = sound.muted ? '🔇' : '🔊'; };
  render();
  return btn;
}

/**
 * 🎵 The season's music (core/music.js): your own volume, or off. Only while a season with music is on (the staff
 * switch); the 🔊 button beside it mutes everything, this too.
 */
export function musicButton() {
  const pop = h('div.music-pop', { hidden: true });
  const btn = h('button.btn.btn-icon.btn-ghost.music-btn', { title: 'Music', 'aria-label': 'Music volume', 'aria-haspopup': 'true' });
  const wrap = h('span.music-wrap', btn, pop);
  const slider = h('input', { type: 'range', min: 0, max: 100, step: 5, value: Math.round(music.level * 100), 'aria-label': 'Music volume', oninput: () => music.setLevel(slider.value / 100) });
  const offBtn = h('button.btn.btn-sm.btn-ghost', { onclick: () => music.setLevel(music.level > 0 ? 0 : 0.45) });
  // what's playing, and ▶▶ for the next piece (core/music.js)
  const nowName = h('span.music-name');
  const skipBtn = h('button.btn.btn-sm.btn-ghost.music-skip', { title: 'Next piece', 'aria-label': 'Next piece', onclick: () => music.skip() }, '▶▶');
  pop.append(h('b', '🎵 Christmas music'), h('div.music-now', h('span.hint', 'Now playing: '), nowName, skipBtn), slider, offBtn, h('p.hint', 'Just for you. The 🔊 button mutes it with everything else.'));
  const render = () => {
    nowName.textContent = music.now || '—';
    skipBtn.disabled = !music.now;
    const on = Boolean(store.state.season && store.state.season.id);
    wrap.style.display = on ? '' : 'none';
    if (!on) pop.hidden = true;
    btn.textContent = music.level > 0 ? '🎵' : '🔕';
    btn.classList.toggle('off', !(music.level > 0));
    slider.value = Math.round(music.level * 100);
    offBtn.textContent = music.level > 0 ? 'Turn the music off' : 'Turn the music on';
  };
  btn.onclick = (e) => { e.stopPropagation(); pop.hidden = !pop.hidden; };
  const away = (e) => { if (!wrap.contains(e.target)) pop.hidden = true; };
  document.addEventListener('pointerdown', away);
  const offs = [store.on('season', render), music.onLevel(render), music.onPiece(render)];
  render();
  const obs = new MutationObserver(() => { if (!wrap.isConnected) { offs.forEach((f) => f()); document.removeEventListener('pointerdown', away); obs.disconnect(); } });
  queueMicrotask(() => obs.observe(document.body, { childList: true, subtree: true }));
  return wrap;
}

/** Top navigation bar. `center` is optional extra content (room title, etc). */
export function topbar({ navigate, center = null, right = [] }) {
  const dot = h('span.dot');
  const label = h('span');
  const render = () => {
    const { connected, stats } = store.state;
    dot.className = `dot${connected ? '' : ' off'}`;
    label.textContent = connected ? `${stats.online} online` : 'Reconnecting…';
  };
  render();
  const off1 = store.on('stats', render);
  const off2 = store.on('connected', render);
  // the ping: green when it's quick, yellow, then red
  const ping = h('div.ping-pill', { title: 'Ping: how long it takes a message to reach the server and come back' }, h('span.ping-bars', h('i'), h('i'), h('i')), h('span.ping-ms', '…'));
  const renderPing = (ms) => {
    const q = ms == null ? 'off' : ms < 80 ? 'good' : ms < 200 ? 'ok' : 'bad';
    ping.className = `ping-pill ${q}`;
    ping.lastChild.textContent = ms == null ? '—' : `${ms} ms`;
  };
  renderPing(store.state.ping ?? null);
  const off3 = store.on('ping', renderPing);

  const bar = h('header.topbar',
    h('a.logo', { href: '/', onclick: (e) => { e.preventDefault(); navigate('/'); } },
      h('div.logo-mark', '💣'), h('div.logo-text', 'Bullis ', h('span', 'Games'))),
    center,
    h('div.spacer'),
    h('div.online-pill', dot, label),
    ping,
    store.state.auth && store.state.auth.staff && !location.pathname.startsWith('/staff')
      && h('button.btn.btn-sm.staff-link', { onclick: () => navigate('/staff'), title: 'Staff panel' }, '🛡️', h('span.hide-sm', ' Staff')),
    right,
    musicButton(),
    soundButton(),
  );
  // Detach store listeners when the bar leaves the DOM.
  const obs = new MutationObserver(() => {
    if (!bar.isConnected) { off1(); off2(); off3(); obs.disconnect(); }
  });
  queueMicrotask(() => obs.observe(document.body, { childList: true, subtree: true }));
  return bar;
}
