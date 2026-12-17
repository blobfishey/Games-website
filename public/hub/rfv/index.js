import { h, clear, toast } from '../../js/core/ui.js';
import { net, store } from '../../js/core/net.js';
import { sound } from '../../js/core/sound.js';
import { setClassic, hasWebGL } from '../../js/core/hubGate.js';
import { mouse } from '../lock.js';
import { hideLoader, loaderGrowing } from '../../js/core/loader.js';
import { openTree } from '../../games/runfromverity/upgrades.js';
import { openGunsmith } from '../../games/runfromverity/gunsmith.js';
import { GUNS, gunBlocked } from '../../games/runfromverity/engine/guns.js';
import { MISSION, rewardOf } from '../../games/runfromverity/engine/missions.js';
import { mountRoom } from './scene.js';

const GID = 'runfromverity';
const SEEN = 'bullis.hub.missions';
const ON_TOP = '#modal-root > *, .advent, .update-overlay, .rv-tree, .rv-gs, .pk-root:not(.pk-embed), body > .menu';

let styled = null;
function loadStyles() {
  if (!styled) {
    styled = new Promise((resolve) => {
      const link = h('link', { rel: 'stylesheet', href: '/hub/rfv/rfv.css' });
      link.onload = () => resolve(true);
      link.onerror = () => { styled = null; link.remove(); resolve(false); };
      document.head.append(link);
    });
  }
  return styled;
}

function gameStyle() {
  const meta = store.game(GID);
  if (meta && meta.style && !document.querySelector(`link[data-game-style="${meta.id}"]`)) {
    document.head.append(h('link', { rel: 'stylesheet', href: meta.style, 'data-game-style': meta.id }));
  }
}

export function roomView({ code, navigate, reidentify, RoomView }) {
  const me = store.state.me;
  const view = RoomView({ code, navigate });
  const el = h('div', { style: { display: 'contents' } }, view.el);
  const offs = [];
  const chat = [];
  const finished = new Map();
  let room = null;
  let scene = null;
  let root = null;
  let pose = null;
  let lens = null;
  let back = null;
  let extras = null;
  let chosen = false;
  let broken = false;
  let dead = false;
  let ready = false;

  const top = (text) => [...view.el.querySelectorAll('.topbar button')].find((b) => b.textContent.includes(text));
  const words = (msg) => {
    const f = window.bullisGameText && window.bullisGameText[GID];
    const text = msg.system && f && room && typeof msg.text === 'string' ? f(msg.text, room) : msg.text;
    return msg.private ? `👁 ${text}` : text;
  };
  const isHost = () => Boolean(room) && room.hostId === me;
  const held = () => store.state.home === code;
  const inviteUrl = () => {
    const local = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
    const origin = local && store.state.lanOrigin ? store.state.lanOrigin : location.origin;
    return `${origin}/room/${code}`;
  };
  const settingRows = () => {
    const meta = room && store.game(room.gameId);
    if (!meta) return [];
    const f = window.bullisGameText && window.bullisGameText[GID];
    const say = (t) => (f ? f(t, room) : t);
    return meta.settings.map((s) => {
      const v = room.settings[s.key];
      const value = s.type === 'boolean' ? (v ? 'On' : 'Off') : s.type === 'select' ? (s.options.find((o) => o.value === v)?.label || String(v ?? '')) : String(v ?? '');
      return [say(s.label), say(value)];
    });
  };

  const missions = () => store.state.wallet?.missions?.[GID];
  const seenMissions = () => { try { return new Set(JSON.parse(localStorage.getItem(SEEN) || '[]')); } catch { return new Set(); } };
  let seen = seenMissions();
  const collect = () => {
    for (const f of missions()?.fresh || []) finished.set(`${f.id}@${f.at}`, f);
  };
  const news = () => {
    if (finished.size) return 'done';
    const st = missions();
    return st && st.active.some((a) => !seen.has(a.id)) ? 'new' : '';
  };
  const readMissions = () => {
    const st = missions();
    seen = new Set((st?.active || []).map((a) => a.id));
    try { localStorage.setItem(SEEN, JSON.stringify([...seen])); } catch {}
    finished.clear();
  };

  const unlock = () => { if (scene) { scene.stage.controls.unlock(); scene.stage.controls.clear(); } };

  function onLensKey(e) {
    if (e.key !== 'Escape' || document.querySelector(ON_TOP)) return;
    e.preventDefault();
    e.stopPropagation();
    dismiss();
  }

  function onLensClick(e) {
    if (e.target === view.el || e.target.matches('.room-layout, .stage, .lobby, .lobby-grid, .sidebar')) dismiss();
  }

  function closeLens() {
    if (!lens) return;
    const was = lens;
    lens = null;
    was.head.remove();
    view.el.classList.remove('hub-lens', `lens-${was.kind}`);
    view.el.removeEventListener('click', onLensClick);
    window.removeEventListener('keydown', onLensKey, true);
  }

  function dismiss() {
    closeLens();
    scene?.stage.relock();
  }

  function openLens(kind, title, note = null) {
    if (!scene) return;
    closeLens();
    scene.stage.overlay.close(true);
    unlock();
    const x = h('button.btn.btn-sm.btn-ghost', { type: 'button', 'aria-label': 'Close', title: 'Close (Esc)', onclick: dismiss }, '✕ Close');
    const head = h('div.hub-lens-head', h('div.hub-lens-bar', h('h3', title), x), note);
    view.el.prepend(head);
    view.el.classList.add('hub-lens', `lens-${kind}`);
    view.el.addEventListener('click', onLensClick);
    window.addEventListener('keydown', onLensKey, true);
    view.el.scrollTop = 0;
    lens = { kind, head };
    if (kind === 'howto') {
      const details = view.el.querySelector('.lobby-hero details');
      if (details) details.open = true;
    }
    if (kind === 'chat') {
      const log = view.el.querySelector('.chat-log');
      if (log) log.scrollTop = log.scrollHeight;
      view.el.querySelector('.chat-form input')?.focus();
    } else x.focus({ preventScroll: true });
  }

  const openInvite = () => { unlock(); top('Invite')?.click(); };

  const act = {
    tree: () => { unlock(); gameStyle(); openTree({}); },
    gunsmith: () => {
      unlock();
      gameStyle();
      const w = store.state.wallet || {};
      const mine = w.equip?.[GID];
      openGunsmith({ gun: mine && GUNS[mine] && !gunBlocked(w, mine) ? mine : 'carbine' });
    },
    loadout: () => openLens('armory', '🎒 What you\'re bringing'),
    missions: () => {
      const won = [...finished.values()].map((f) => MISSION[f.id] && h('div.hub-won', `🎯 You finished ${MISSION[f.id].name}: +$${(f.reward || rewardOf(MISSION[f.id])).toLocaleString()}`)).filter(Boolean);
      readMissions();
      openLens('missions', '💰 Mr. Penniworth\'s missions', h('div.hub-lens-note', h('p.muted', '“In my day we ran from things for free. Now I pay handsomely for it.”'), won));
    },
    board: () => openLens('board', '📋 Room board', h('div.hub-lens-note', h('button.btn.btn-sm', { type: 'button', onclick: openInvite }, '📨 Invite people'))),
    settings: () => openLens('settings', '⚙️ Room settings'),
    seats: () => openLens('seats', '🤖 Players and bots', h('div.hub-lens-note', h('p.muted', 'Click a player to kick them or make them the host.'))),
    options: () => openLens('options', '🏠 Name, players and invite link'),
    howto: () => openLens('howto', '📖 How to play'),
    invite: openInvite,
    leave: () => {
      if (held()) { toast('You can\'t leave this room right now.', 'warn'); return; }
      unlock();
      top('Leave')?.click();
    },
    practice: () => {
      if (room?.countdown) { toast('The round is about to start!', 'info'); return; }
      unlock();
      import('../../games/runfromverity/parkour/client.js').then((m) => m.openPractice({ room: code })).catch((err) => { console.error(err); toast('Practice didn\'t load.', 'error'); });
    },
    lever: () => {
      if (!isHost()) return;
      net.send(room.countdown ? 'room:cancelStart' : 'room:start');
    },
  };

  function paintExtras() {
    if (!extras || !room) return;
    const meta = store.game(room.gameId);
    const need = meta ? meta.minPlayers - room.players.filter((p) => p.connected).length : 0;
    const counting = Boolean(room.countdown);
    const key = JSON.stringify([isHost(), counting, need > 0, held()]);
    if (extras.key === key) return;
    extras.key = key;
    clear(extras.el);
    if (isHost()) {
      extras.el.append(counting
        ? h('button.btn.btn-sm.btn-danger', { type: 'button', onclick: () => net.send('room:cancelStart') }, '✕ Cancel start')
        : h('button.btn.btn-sm.btn-go', { type: 'button', disabled: need > 0, title: need > 0 ? `Need ${need} more player(s)` : 'Start the round', onclick: (e) => { e.currentTarget.blur(); sound.play('go'); net.send('room:start'); } }, '▶ Start'));
    }
    extras.el.append(h('button.btn.btn-sm.hub-btn', { type: 'button', title: 'Invite people', onclick: openInvite }, '📨', h('span.hide-sm', ' Invite')));
    if (held()) extras.el.append(h('button.btn.btn-sm.hub-btn', { type: 'button', title: 'Change your name', onclick: () => { unlock(); top('Name')?.click(); } }, '✏️', h('span.hide-sm', ' Name')));
    else extras.el.append(h('button.btn.btn-sm.hub-btn', { type: 'button', title: 'Leave the room', onclick: act.leave }, '🚪', h('span.hide-sm', ' Leave')));
  }

  const chooseClassic = () => {
    if (!store.state.hubClassic) return;
    chosen = true;
    setClassic(true);
    sync();
  };

  const failed = (err) => {
    console.warn('3D room:', err);
    hideLoader();
    broken = true;
    toast('The 3D room couldn\'t load, so here is the classic room.', 'warn', 5000);
    sync();
  };

  function enter() {
    root = h('div.hub-root.hub-room', { style: { position: 'fixed', inset: '0', zIndex: '20', background: '#150f0c', color: '#fff6e6' } });
    el.append(root);
    view.el.classList.add('hub-under');
    gameStyle();
    const hubNavigate = (to) => {
      if (to !== '/staff') { navigate(to); return; }
      unlock();
      top('Controls')?.click();
    };
    scene = mountRoom(root, {
      code, me, state: room, act, news, settingRows, inviteUrl, words, pose,
      navigate: hubNavigate, reidentify, classic: chooseClassic,
      onFail: (err) => queueMicrotask(() => { if (!dead) failed(err); }),
    });
    const first = scene.stage.engine.onUpdate(() => {
      first();
      requestAnimationFrame(() => requestAnimationFrame(() => hideLoader()));
    });
    scene.stage.hud.history(chat);
    extras = { el: scene.stage.hud.extra, key: '' };
    paintExtras();
    try { if (localStorage.getItem('bullis.debug')) window.__rfvroom = { act, scene, view, openLens, closeLens }; } catch {}
  }

  function exit() {
    closeLens();
    if (scene) {
      pose = scene.pose() || pose;
      scene.dispose();
      scene = null;
    }
    extras = null;
    if (root) root.remove();
    root = null;
    view.el.classList.remove('hub-under');
    delete window.__rfvroom;
  }

  function backButton(on) {
    if (on === Boolean(back)) return;
    if (!on) { back.remove(); back = null; return; }
    const logo = view.el.querySelector('.topbar .logo');
    if (!logo) return;
    back = h('button.btn.btn-sm.btn-go', {
      type: 'button', title: 'Back to the 3D room',
      onclick: () => { chosen = false; broken = false; setClassic(false); sync(); },
    }, '🏠', h('span.hide-sm', ' 3D room'));
    logo.after(back);
  }

  function sync() {
    if (dead) return;
    const possible = ready && Boolean(store.state.hub) && room && room.gameId === GID && hasWebGL();
    const classic = chosen && Boolean(store.state.hubClassic);
    const want = possible && !classic && !broken && room.status === 'lobby';
    backButton(Boolean(possible && (classic || broken)));
    if (!want) {
      if (scene && loaderGrowing()) { window.addEventListener('bullis:loader-covered', sync, { once: true }); return; }
      if (ready && room) hideLoader();
      const was = Boolean(scene || root);
      if (was) exit();
      if (possible && !classic && !broken && room.status === 'playing') { if (was) mouse.lapse(20000); }
      else if (was || (ready && room)) mouse.release();
      return;
    }
    if (scene) { scene.update(room); paintExtras(); return; }
    try { enter(); } catch (err) { exit(); failed(err); }
  }

  const slash = (e) => {
    if (e.key !== '/' || !scene || lens || scene.stage.overlay.blocked()) return;
    if (e.target && e.target.closest && e.target.closest('input, textarea, select')) return;
    e.preventDefault();
    openLens('chat', '💬 Room chat');
  };
  window.addEventListener('keydown', slash);
  offs.push(() => window.removeEventListener('keydown', slash));

  const rewrite = () => { if (scene) { scene.stage.hud.history(chat); scene.update(room); } };
  window.addEventListener('bullis:gametext', rewrite);
  offs.push(() => window.removeEventListener('bullis:gametext', rewrite));

  offs.push(net.on('room:state', (s) => {
    if (s.code !== code) return;
    room = s;
    sync();
  }));
  offs.push(net.on('room:chat', (m) => { chat.push(m); if (chat.length > 60) chat.shift(); }));
  offs.push(net.on('room:chatHistory', (msgs) => {
    chat.length = 0;
    chat.push(...(msgs || []).slice(-60));
    if (scene) scene.stage.hud.history(chat);
  }));
  offs.push(net.on('room:chatClear', () => { chat.length = 0; if (scene) scene.stage.hud.history(chat); }));
  offs.push(store.on('hub', sync));
  offs.push(store.on('hubClassic', sync));
  offs.push(store.on('home', paintExtras));
  offs.push(store.on('wallet', collect));
  collect();

  const stageEl = view.el.querySelector('.stage');
  const watch = new MutationObserver(() => {
    if (!stageEl.querySelector(':scope > .card.empty')) return;
    hideLoader();
    room = null;
    mouse.release();
    sync();
  });
  watch.observe(stageEl, { childList: true });
  offs.push(() => watch.disconnect());

  loadStyles().then((ok) => {
    if (dead) return;
    if (!ok) hideLoader();
    ready = ok;
    sync();
  });

  return {
    el,
    destroy() {
      dead = true;
      exit();
      for (const off of offs) off();
      view.destroy();
    },
  };
}
