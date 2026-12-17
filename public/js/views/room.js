import { h, add, clear, toast, modal, menu, avatar, copyText, confetti, stopConfetti, badges } from '../core/ui.js';
import { net, store } from '../core/net.js';
import { sound } from '../core/sound.js';
import { settingsForm } from '../core/settingsForm.js';
import { GameHost, toggleFullscreen } from '../core/gameHost.js';
import { topbar, setMyName } from './shared.js';
import { maybeAsk } from '../core/helping.js';
import { showLoader, hideLoader, holdLoader, releaseLoader, loaderGrowing } from '../core/loader.js';

export function RoomView({ code, navigate }) {
  const me = store.state.me;
  const cleanups = [];
  let room = null;
  let gameHost = null;
  let stageMode = null; // lobby | playing | results
  let lobbyUi = null;
  let resultsTimer = null;
  let left = false;
  let pkCan = false; // (🧗 parkour practice: may I, mid-round? the server says: pk:can)
  const practice = () => import('/games/runfromverity/parkour/client.js').then((m) => m.openPractice({ room: code })).catch((err) => { console.error(err); toast('Practice didn\'t load.', 'error'); });

  // ------------------------------------------------------------ skeleton
  const titleEl = h('h1', `Room ${code}`);
  const codeChip = h('button.code-chip', { title: 'Copy invite link', onclick: () => copyInvite() }, code, h('span', '🔗'));
  const holdSlot = h('span');
  const stage = h('section.stage');
  const playerList = h('div.player-list');
  const playerCount = h('span.count');
  const chatLog = h('div.chat-log', { 'aria-live': 'polite' });
  const chatInput = h('input.input', {
    placeholder: 'Chat… (type / for commands)', maxlength: 300, 'aria-label': 'Chat message', autocomplete: 'off',
  });
  const cmdMenu = h('div.cmd-menu', { role: 'listbox', 'aria-label': 'Commands' });
  const chatForm = h('form.chat-form', {
    onsubmit: (e) => {
      e.preventDefault();
      const text = chatInput.value.trim();
      if (!text) return;
      net.send('room:chat', text);
      chatInput.value = '';
      hideCmdMenu();
    },
  }, cmdMenu, chatInput, h('button.btn.btn-sm', { type: 'submit' }, 'Send'));

  // ---- "/" command menu: type "/" to browse, Tab to complete, ↑↓ to pick, Esc to close.
  let cmdMatches = [];
  let cmdIndex = 0;
  function availableCommands() {
    const cat = store.state.commands || { core: [], staff: [], games: {} };
    const g = room && store.game(room.gameId);
    const tag = (list, group) => list.map((c) => ({ ...c, aliases: c.aliases || [], group }));
    return [
      ...tag((room && cat.games[room.gameId]) || [], g ? `${g.icon} ${g.name}` : 'Game'),
      ...tag(cat.core, 'General'),
      ...(store.state.auth && store.state.auth.staff ? tag(cat.staff, '🛡️ Staff') : []),
    ];
  }
  function hideCmdMenu() {
    cmdMatches = [];
    cmdMenu.classList.remove('open');
  }
  function renderCmdMenu() {
    const v = chatInput.value;
    if (!v.startsWith('/') || /\s/.test(v)) return hideCmdMenu();
    const q = v.slice(1).toLowerCase();
    cmdMatches = availableCommands().filter((c) => c.name.startsWith(q) || c.aliases.some((a) => a.startsWith(q))).slice(0, 9);
    if (!cmdMatches.length) return hideCmdMenu();
    cmdIndex = Math.min(cmdIndex, cmdMatches.length - 1);
    clear(cmdMenu);
    cmdMatches.forEach((c, i) => cmdMenu.append(h(`button.cmd-item${i === cmdIndex ? '.on' : ''}`, {
      type: 'button', role: 'option',
      onmousedown: (e) => { e.preventDefault(); completeCmd(c); },
    },
    h('span.cmd-name', `/${c.name}`, c.args && h('span.cmd-args', ` ${c.args}`)),
    h('span.cmd-desc', c.description, c.aliases.length > 0 && h('span.cmd-alias', `  /${c.aliases.join(' /')}`)),
    h('span.cmd-group', c.group))));
    cmdMenu.classList.add('open');
  }
  function completeCmd(c) {
    chatInput.value = `/${c.name}${c.args ? ' ' : ''}`;
    chatInput.focus();
    hideCmdMenu();
  }
  chatInput.addEventListener('input', () => { cmdIndex = 0; renderCmdMenu(); });
  chatInput.addEventListener('blur', () => setTimeout(hideCmdMenu, 100));
  chatInput.addEventListener('keydown', (e) => {
    if (!cmdMatches.length) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      cmdIndex = (cmdIndex + (e.key === 'ArrowDown' ? 1 : cmdMatches.length - 1)) % cmdMatches.length;
      renderCmdMenu();
    } else if (e.key === 'Tab') {
      e.preventDefault();
      completeCmd(cmdMatches[cmdIndex]);
    } else if (e.key === 'Escape') {
      hideCmdMenu();
    }
  });

  const leaveBtn = h('button.btn.btn-sm.btn-danger', { onclick: () => leave('/') }, 'Leave');
  const gameMenuBtn = h('button.btn.btn-sm.game-menu-btn', { type: 'button', title: 'Fullscreen, end round, practice', 'aria-label': 'Game menu', style: { display: 'none' }, onclick: () => openGameMenu() }, '⋯');
  const spectateChip = h('span.chip.warn.game-spectate', { style: { display: 'none' } }, '👀', h('span.hide-sm', ' Spectating'));
  // (when you can't get back to the home page's name box, you change your name here)
  const nameBtn = h('button.btn.btn-sm', { onclick: () => renameMe(), title: 'Change your name' }, '✏️', h('span.hide-sm', ' Name'));
  const el = h('div.room',
    topbar({
      navigate: (to) => leave(to),
      center: h('div.room-title', titleEl, codeChip, holdSlot),
      right: [store.state.auth && store.state.auth.staff && h('button.btn.btn-sm.staff-link', {
        onclick: () => toggleDrawer(), title: 'Staff controls for this room',
      }, '🛡️', h('span.hide-sm', ' Controls')),
      h('button.btn.btn-sm', { onclick: () => openInvite() }, '📨 Invite'),
        nameBtn, leaveBtn, spectateChip, gameMenuBtn],
    }),
    h('div.room-layout',
      stage,
      h('aside.sidebar',
        h('div.panel.players-panel', h('div.panel-head', 'Players', playerCount), playerList),
        h('div.panel.chat-panel', h('div.panel-head', 'Chat', h('span.count', 'Enter to send')), chatLog, chatForm))),
  );

  stage.append(h('div.boot', { style: { minHeight: '400px' } }, h('div.boot-bomb', '🚪'), `Joining room ${code}…`));

  // ------------------------------------------------------------- countdown
  // The host pressed start: 5…4…3…2…1 in a small bar at the top (you can keep walking and clicking), then the bar's
  // darkness widens over the whole screen and that is the loading screen (core/loader.js) until the game is up.
  const cdEl = h('div.cd-pill', { role: 'timer', 'aria-live': 'polite' });
  el.append(cdEl);
  let cdTimer = null;
  let cdKey = '';
  let curtainOn = false;
  let curtainAt = 0;
  let curtainTimer = null;
  function renderCountdown() {
    const cd = room && room.status === 'lobby' && room.countdown;
    if (!cd) {
      if (cdTimer) { clearInterval(cdTimer); cdTimer = null; }
      cdKey = '';
      if (cdEl.classList.contains('on') && room && room.status === 'playing') { startCurtain(); return; }
      if (!curtainOn) cdEl.classList.remove('on');
      return;
    }
    const endsAt = Date.now() + cd.msLeft;
    const key = JSON.stringify(cd.preview || {});
    if (cdKey === key && cdTimer) return; // (already counting)
    cdKey = key;
    const p = cd.preview;
    const num = h('div.cd-num');
    clear(cdEl);
    cdEl.classList.remove('away');
    cdEl.style.removeProperty('--cd-accent');
    const where = [p && p.place && p.place.title && `${p.place.icon || ''} ${p.place.title}`.trim(), p && p.title && `${p.icon || ''} ${p.title}`.trim()].filter(Boolean).join(' · ');
    add(cdEl,
      num,
      h('div.cd-label', 'Starting in'),
      where && h('div.cd-where', where),
      isHost() && h('button.btn.btn-sm.btn-ghost.cd-cancel', { onclick: () => net.send('room:cancelStart') }, 'Cancel'));
    if (p && p.color) cdEl.style.setProperty('--cd-accent', p.color); // (the game's colour for it: each Event has its own)
    cdEl.classList.add('on');
    let shown = -1;
    const tick = () => {
      const left = Math.max(0, Math.ceil((endsAt - Date.now()) / 1000));
      if (left !== shown) {
        shown = left;
        num.textContent = String(left);
        num.classList.remove('pop'); void num.offsetWidth; num.classList.add('pop'); // (restart the pop)
        if (left > 0) sound.play('countdown'); else sound.play('go');
        if (left === 0) startCurtain();
      }
    };
    tick();
    clearInterval(cdTimer);
    cdTimer = setInterval(tick, 100);
  }
  function startCurtain() {
    if (curtainOn) return;
    curtainOn = true;
    curtainAt = Date.now();
    const r = cdEl.classList.contains('on') ? cdEl.getBoundingClientRect() : null;
    holdLoader();
    showLoader('Starting', r && r.width ? { from: r } : {});
    cdEl.classList.add('away');
    clearInterval(curtainTimer);
    curtainTimer = setInterval(settleCurtain, 120);
  }
  function gameUp() {
    if (!room || room.status !== 'playing' || !gameHost || !gameHost.instance || gameHost.pending) return false;
    const mount = stage.querySelector('.game-mount');
    if (!mount || mount.querySelector('.boot')) return false;
    const load = mount.querySelector('.rv-loading');
    return !load || getComputedStyle(load).display === 'none';
  }
  function settleCurtain() {
    if (!curtainOn) return;
    const age = Date.now() - curtainAt;
    const aborted = room && room.status !== 'playing' && !room.countdown && age > 2500;
    if ((!gameUp() || age < 800) && !aborted) return;
    curtainOn = false;
    clearInterval(curtainTimer);
    cdEl.classList.remove('on', 'away');
    requestAnimationFrame(() => requestAnimationFrame(() => releaseLoader()));
  }
  cleanups.push(() => {
    clearInterval(cdTimer);
    clearInterval(curtainTimer);
    if (curtainOn) { curtainOn = false; hideLoader(true); }
  });

  let drawer = null;
  let drawerSettingsOpen = false;
  let drawerLive = null;
  let kit = null;
  async function toggleDrawer() {
    if (drawer) {
      drawer.remove();
      drawer = null;
      return;
    }
    kit = kit || (await import('./staffKit.js'));
    const meta = await kit.staffMeta();
    if (!meta) return;
    drawerLive = h('div');
    drawer = h('aside.staff-drawer', { 'aria-label': 'Staff controls' },
      h('div.staff-drawer-head', h('b', '🛡️ Staff controls'), h('button.btn.btn-sm.btn-ghost', { onclick: toggleDrawer, 'aria-label': 'Close' }, '✕')),
      drawerLive,
      h('h4', '😈 Troll this room'),
      kit.fxGrid(() => ({ kind: 'room', code }), { compact: true }));
    document.body.append(drawer);
    renderDrawer();
  }
  function renderDrawer() {
    if (!drawer || !room || !kit || kit.busy()) return;
    if (drawer.contains(document.activeElement) && /INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName)) return;
    kit.staffMeta().then((meta) => {
      if (!drawer || !meta) return;
      clear(drawerLive);
      const gm = meta.games.find((g) => g.id === room.gameId);
      add(drawerLive,
        kit.autopilotControl(store.state.autopilot ?? meta.autopilot),
        h('h4', '🚪 Room'), kit.roomControls(room, { inRoom: true, hold: store.state.hold && store.state.hold.code === code ? store.state.hold : null }),
        h('h4', `${gm ? gm.icon : '🎮'} Rig the game`), kit.gameActions(room, gm),
        h('details.staff-live-settings', { open: drawerSettingsOpen, ontoggle: (e) => { drawerSettingsOpen = e.target.open; } },
          h('summary', '⚙️ Live settings (no limits)'), kit.staffSettings(room, { idPrefix: 'drawerset' })),
        h('h4', '👥 Players'), h('div.staff-room-players', room.players.map((p) => kit.playerChip(p, room))));
    });
  }
  cleanups.push(() => drawer && drawer.remove());
  cleanups.push(() => document.documentElement.classList.remove('room-playing'));

  // --------------------------------------------------------------- helpers
  const isHost = () => room && room.hostId === me;
  const meta = () => room && store.game(room.gameId);
  // a game's own words for its lines in the chat, the results and its how-to-play (Run from Verity's 🌈 Fun mode:
  // the game registers window.bullisGameText[gameId] = (text, room) => text: public/games/runfromverity/funtext.js)
  const gameText = (t) => { const f = room && window.bullisGameText && window.bullisGameText[room.gameId]; return f && typeof t === 'string' ? f(t, room) : t; };
  const onGameText = () => {
    if (lobbyUi) lobbyUi.update();
    for (const el of document.querySelectorAll('.chat-msg.system .sys-text[data-raw]')) el.textContent = gameText(el.dataset.raw); // (lines from before the game's words loaded)
  };
  window.addEventListener('bullis:gametext', onGameText);
  cleanups.push(() => window.removeEventListener('bullis:gametext', onGameText));
  const inviteUrl = () => {
    const local = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
    const origin = local && store.state.lanOrigin ? store.state.lanOrigin : location.origin;
    return `${origin}/room/${code}`;
  };
  function copyInvite() {
    copyText(inviteUrl());
    toast(`Invite link copied! ${inviteUrl()}`, 'success');
  }

  /**
   * Invite dialog: short Wi-Fi name to type, QR code for phones, and the full link; the internet link (while it's
   * on: for devices that can't reach this computer over the Wi-Fi); and what to try when someone can't get in.
   */
  function openInvite() {
    const nw = store.state.network || {};
    const link = inviteUrl();
    const qrSrc = `/api/qr?text=${encodeURIComponent(link)}`;
    const staffMe = Boolean(store.state.auth && store.state.auth.staff);
    const devMe = Boolean(store.state.developer);
    const webSlot = h('div');
    const renderWeb = () => {
      const n = store.state.network || {};
      clear(webSlot);
      if (n.publicOrigin) {
        const web = `${n.publicOrigin}/room/${code}`;
        add(webSlot, h('div.invite-step.invite-web',
          h('div.label', '🌍 Internet link (works from any network, even if the Wi-Fi link doesn\'t)'),
          h('div.invite-row',
            h('img.invite-qr', { src: `/api/qr?text=${encodeURIComponent(web)}`, alt: `QR code for ${web}`, width: 120, height: 120 }),
            h('div.grow',
              h('div.invite-box', h('input.input', { value: web, readonly: true, onclick: (e) => e.target.select() }),
                h('button.btn.btn-sm', { onclick: () => { copyText(web); toast('Internet link copied!', 'success'); } }, 'Copy')),
              h('div.hint', n.tunnelProvider === 'ngrok' ? 'The first time, ngrok shows a page saying who runs the site: click "Visit Site". ' : '', 'Anyone with this link can join, so share it with people you know.'),
              devMe && h('button.btn.btn-sm.btn-ghost', { style: { marginTop: '6px' }, onclick: () => net0('tunnel', { on: false }) }, 'Turn the internet link off')))));
      } else if (devMe) {
        add(webSlot, h('div.invite-step',
          h('div.label', '🌍 Someone can\'t get in?'),
          h('button.btn.btn-sm', { onclick: () => net0('tunnel', { on: true }) }, 'Start an internet link'),
          h('div.hint', 'An https link through ngrok that works from any network (a guest Wi-Fi, a VPN, a web filter, phone data).')));
      }
    };
    const net0 = async (action, params) => {
      const r = await net.request('staff:settings', { action, params });
      if (!r.ok) toast(r.error || 'That didn\'t work.', 'error');
      else if (params.on) toast('Starting the internet link… (a few seconds)', 'success');
    };
    renderWeb();
    const offNet = store.on('network', renderWeb);
    modal({
      title: '📨 Invite coworkers',
      onClose: offNet,
      body: h('div.invite-modal',
        nw.shortUrl && h('div.invite-step',
          h('div.label', 'On the office Wi-Fi, type this into any browser'),
          h('div.invite-big', nw.shortUrl),
          h('div.hint', 'then enter room code ', h('b.invite-code', code), ' on the home page. ',
            'If the browser searches instead of opening it, type ', h('span.kbd', `http://${nw.shortUrl}`), '.')),
        h('div.invite-row',
          h('img.invite-qr', { src: qrSrc, alt: `QR code for ${link}`, width: 150, height: 150 }),
          h('div.grow',
            h('div.label', 'Phones: scan to jump straight in'),
            h('div.label', { style: { marginTop: '14px' } }, 'Or share the link'),
            h('div.invite-box', h('input.input', { value: link, readonly: true, onclick: (e) => e.target.select() }),
              h('button.btn.btn-sm', { onclick: copyInvite }, 'Copy')))),
        webSlot,
        h('details.invite-help',
          h('summary', 'Can\'t get in with the link? Things to try'),
          h('ul',
            h('li', 'Type the whole link, starting ', h('b', 'http://'), ' (not https). Some browsers try https first and give up.'),
            h('li', h('b', 'Mac: '), 'System Settings → Privacy & Security → ', h('b', 'Local Network'), ': turn it on for your browser (Chrome, Edge, Firefox, Arc…), then reload. Safari doesn\'t need it.'),
            h('li', 'Turn off any ', h('b', 'VPN'), ' (they hide the local network).'),
            h('li', 'Be on the same Wi-Fi as the host, not a ', h('b', 'guest'), ' or "personal devices" network (those are often walled off).'),
            h('li', 'Still stuck? Use the ', h('b', 'internet link'), ' above', staffMe ? '' : ' (the host can start one)', '.'))),
      ),
      actions: [{ label: 'Done', class: 'btn-primary' }],
    });
  }

  // this browser has to stay in this room for now: no Leave button, and nothing leads out
  const heldHere = () => store.state.home === code;
  const showLeave = () => { leaveBtn.style.display = heldHere() ? 'none' : ''; nameBtn.style.display = heldHere() ? '' : 'none'; };
  showLeave();
  cleanups.push(store.on('home', showLeave));
  const showHold = async () => {
    clear(holdSlot);
    const hold = store.state.hold;
    if (!(hold && hold.code === code && store.state.auth && store.state.auth.staff)) return;
    kit = kit || (await import('./staffKit.js'));
    clear(holdSlot);
    if (store.state.hold === hold) holdSlot.append(kit.holdChip(hold));
  };
  showHold();
  cleanups.push(store.on('hold', () => { showHold(); renderDrawer(); }));

  function renameMe() {
    const acct = store.state.account;
    const named = Boolean(store.state.named) || Boolean(acct);
    const input = h('input.input', {
      value: (store.state.profile || {}).name || '', maxlength: 20, placeholder: 'Your name', 'aria-label': 'Your name', disabled: named,
    });
    const save = async () => {
      const v = input.value.trim();
      if (!v) { input.focus(); return false; }
      if (v === store.state.profile.name) return true;
      if (await setMyName(v)) toast(`Nice to meet you, ${store.state.profile.name}! 👋`, 'success');
      return true;
    };
    input.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); save().then((ok) => ok && close()); } };
    const close = modal({
      title: '✏️ Your name',
      body: h('div', input, named && h('div.hint', { style: { marginTop: '6px' } }, acct ? '🔑 That\'s your username.' : '🔒 A staff member set your name.')),
      actions: named ? [{ label: 'OK', class: 'btn-primary' }] : [{ label: 'Cancel', class: 'btn-ghost' }, { label: 'Save', class: 'btn-primary', onClick: save }],
    });
  }

  function leave(to = '/') {
    if (heldHere()) return;
    if (room && room.status === 'playing' && room.participantIds.includes(me)) {
      modal({
        title: 'Leave the game?',
        body: h('p.muted', 'You\'re in the middle of a round. Leaving will knock you out of it.'),
        actions: [
          { label: 'Stay', class: 'btn-ghost' },
          { label: 'Leave', class: 'btn-danger', onClick: () => { doLeave(); navigate(to); } },
        ],
      });
      return;
    }
    doLeave();
    navigate(to);
  }
  function doLeave() {
    if (left) return;
    left = true;
    net.send('room:leave');
  }

  // ------------------------------------------------------------------ join
  async function join() {
    const res = await net.request('room:join', { code });
    if (left) return;
    if (!res.ok) {
      if (res.home) { store.set({ home: res.home }); navigate(`/room/${res.home}`, { replace: true }); return; }
      clear(stage);
      add(stage, h('div.card.card-pad.empty', { style: { margin: '40px auto', maxWidth: '520px' } },
        h('div.big', '🤷'), h('h3', res.error || 'Could not join room'),
        h('p.muted', 'The room may have closed, or the code is wrong.'),
        h('button.btn.btn-primary', { onclick: () => navigate('/') }, 'Back to home')));
      return;
    }
    sound.play('join');
    try { localStorage.setItem('bullis.lastRoom', JSON.stringify({ code, at: Date.now() })); } catch { /* ignore */ } // (the home page's Rejoin)
  }

  // ---------------------------------------------------------------- render
  function onRoomState(next) {
    const prev = room;
    room = next;
    store.set({ room });
    titleEl.textContent = room.name;
    document.title = `${room.name} · Bullis Games`;
    renderPlayers();
    renderDrawer();

    if (prev && prev.players.length !== room.players.length && stageMode !== 'playing') {
      sound.play(room.players.length > prev.players.length ? 'join' : 'leave');
    }
    if (prev && prev.hostId !== room.hostId && room.hostId === me) toast('You are now the host 👑', 'success');
    if (room.status === 'lobby') maybeAsk(); // (a fast computer that's never been asked: may it help? Once)

    const mode = room.status;
    renderCountdown();
    if (mode !== stageMode || (mode === 'playing' && gameHost && gameHost.meta.id !== room.gameId)) {
      if (mode === 'playing' && loaderGrowing()) {
        if (!stageWait) { stageWait = true; window.addEventListener('bullis:loader-covered', afterCover, { once: true }); }
      } else switchStage(mode);
    } else if (mode === 'lobby') {
      lobbyUi.update();
    } else if (mode === 'playing') {
      gameHost && gameHost.room(room);
      renderGameToolbar();
    }
  }

  let stageWait = false;
  function afterCover() {
    stageWait = false;
    if (room && !left) onRoomState(room);
  }
  cleanups.push(() => window.removeEventListener('bullis:loader-covered', afterCover));

  function switchStage(mode) {
    if (mode === 'playing' && stageMode === 'lobby') startCurtain();
    stageMode = mode;
    el.classList.toggle('playing', mode === 'playing');
    document.documentElement.classList.toggle('room-playing', mode === 'playing');
    pkCan = false;
    if (gameHost) { gameHost.destroy(); gameHost = null; }
    clearInterval(resultsTimer);
    stopConfetti(); // (the results' celebration doesn't carry on over the lobby or the next round)
    if (lobbyUi) lobbyUi.destroy();
    lobbyUi = null;
    clear(stage);
    if (mode === 'lobby') {
      lobbyUi = buildLobby();
      add(stage, lobbyUi.el);
    } else if (mode === 'playing') {
      const mount = h('div.game-mount');
      add(stage, mount);
      renderGameToolbar();
      gameHost = new GameHost(mount, meta());
      gameHost.start();
      if (pendingGameState) {
        gameHost.state(pendingGameState);
        pendingGameState = null;
      }
    } else if (mode === 'results') {
      add(stage, buildResults());
    }
    renderGameToolbar();
  }

  function renderGameToolbar() {
    const playing = stageMode === 'playing' && room && meta();
    gameMenuBtn.style.display = playing ? '' : 'none';
    spectateChip.style.display = playing && !room.participantIds.includes(me) ? '' : 'none';
    gameMenuBtn.textContent = '⋯';
  }

  function openGameMenu() {
    if (stageMode !== 'playing' || !room) return;
    const spectating = !room.participantIds.includes(me);
    menu(gameMenuBtn, [
      { label: document.fullscreenElement ? '⤢ Exit fullscreen' : '⛶ Fullscreen', onClick: () => toggleFullscreen(stage.querySelector('.game-mount')) },
      room.gameId === 'runfromverity' && (spectating || pkCan) && { label: '🧗 Practice', onClick: practice },
      isHost() && { label: '⏹ End round', danger: true, onClick: () => modal({
        title: 'End this round?',
        body: h('p.muted', 'Everyone goes back to the lobby. No stats are recorded.'),
        actions: [{ label: 'Keep playing', class: 'btn-ghost' }, { label: 'End round', class: 'btn-danger', onClick: () => net.send('room:stop') }],
      }) },
    ].filter(Boolean));
  }

  // ----------------------------------------------------------------- lobby
  function buildLobby() {
    const root = h('div.lobby');
    const heroSlot = h('div');
    // the game's own lobby panel, if it has one (public/games/<id>/lobby.js: e.g. Run from Verity's armory)
    const widgetSlot = h('div');
    let widgetFor = null;
    let widget = null;
    const seatsSlot = h('div.seat-grid');
    const settingsSlot = h('div');
    const roomOptsSlot = h('div');
    const startSlot = h('div.start-bar');
    let form = null;
    let formKey = '';

    const isStaff = () => Boolean(store.state.auth && store.state.auth.staff);
    const sendSetting = (key, value) => {
      sound.play('click');
      if (isStaff()) {
        net.request('staff:room', { code, action: 'settings', params: { settings: { [key]: value } } })
          .then((r) => !r.ok && toast(r.error || 'Could not change that.', 'error'));
      } else {
        net.send('room:settings', { [key]: value }); // partial update; the server merges
      }
    };

    add(root, 
      heroSlot,
      widgetSlot,
      h('div.lobby-grid',
        h('div.card.card-pad', h('div.section-head', h('h3', '👥 Players'), h('span.muted', { id: 'seat-count' })), seatsSlot),
        h('div.card.card-pad', h('div.section-head', h('h3', '⚙️ Game settings'),
          h('button.btn.btn-sm.btn-ghost', { id: 'reset-btn', onclick: () => net.send('room:resetSettings') }, 'Reset')), settingsSlot)),
      h('div.card.card-pad', h('div.section-head', h('h3', '🏠 Room')), roomOptsSlot),
      startSlot,
    );

    const update = () => {
      const m = meta();
      const host = isHost();

      // Hero / how to play
      clear(heroSlot);
      add(heroSlot, h('div.card.lobby-hero',
        h('div.gicon', m.icon),
        h('div', h('h2', m.name), h('p', gameText(m.tagline)), h('div.row.wrap', { style: { marginTop: '10px' } },
          h('span.chip', `Round ${room.roundsPlayed + 1}`),
          h('span.chip', room.isPublic ? '🌐 Public' : '🔒 Private'),
          h('span.chip', `${m.minPlayers === 1 ? 'Solo OK' : `Min ${m.minPlayers}`} · max ${room.maxPlayers}`))),
        h('details', { style: { maxWidth: '360px' } },
          h('summary', { style: { cursor: 'pointer', fontWeight: 800 } }, '📖 How to play'),
          h('ol.howto', { style: { marginTop: '10px' } }, m.howToPlay.filter((t) => !t.startsWith('❄️') || (store.state.season && store.state.season.id === 'winter')).map((t) => h('li', gameText(t)))))));

      // the game's lobby panel (mounted once per game)
      if ((m.lobby || null) !== widgetFor) {
        widgetFor = m.lobby || null;
        if (widget && widget.destroy) widget.destroy();
        widget = null;
        clear(widgetSlot);
        if (m.lobby) {
          const card = h('div.card.card-pad.lobby-widget');
          widgetSlot.append(card);
          const want = m.lobby;
          import(want).then((mod) => {
            if (widgetFor !== want) return;
            widget = mod.default.mount(card, { gameId: m.id, meta: m, net, store, ui: { h, clear, toast, modal } });
          }).catch((err) => { card.textContent = `Could not load this game's panel: ${err.message}`; });
        }
      }

      // Seats
      clear(seatsSlot);
      root.querySelector('#seat-count').textContent = `${room.players.length}/${room.maxPlayers}`;
      for (const p of room.players) {
        const seat = h('div.seat', { style: { opacity: p.connected ? 1 : 0.5 } },
          p.id === room.hostId && h('span.crown-badge', { title: 'Host' }, '👑'),
          avatar(p),
          h('div.sname', p.name, p.verified && h('span.badge-verified', '✓'), p.id === me && h('span.you-tag', 'YOU')),
          p.staff && h('span.badge-staff', '🛡️ STAFF'),
          h('div.sub', p.isBot ? `🤖 ${p.botDifficulty} bot` : p.connected ? 'Ready' : 'Reconnecting…'));
        if (host && p.id !== me) {
          seat.style.cursor = 'pointer';
          seat.title = 'Click for options';
          seat.onclick = (e) => playerMenu(e.currentTarget, p);
        }
        add(seatsSlot, seat);
      }
      if (host && m.supportsBots && room.players.length < room.maxPlayers) {
        add(seatsSlot, h('div.seat.empty-seat.bot-add', {
          role: 'button', tabindex: 0,
          onclick: (e) => menu(e.currentTarget, [
            ...['easy', 'normal', 'hard'].map((d) => ({ label: `🤖 Add ${d} bot`, onClick: () => net.send('room:addBot', d) })),
            ...(isStaff() ? [{
              label: '💻 Add hacker bot (staff)',
              onClick: () => net.request('staff:room', { code, action: 'addBot', params: { difficulty: 'hacker' } }),
            }] : []),
          ]),
        }, h('div', { style: { fontSize: '30px' } }, '🤖'), h('div.sub', '+ Add bot')));
      }
      const openSeats = Math.min(3, room.maxPlayers - room.players.length - (host && m.supportsBots ? 1 : 0));
      for (let i = 0; i < openSeats; i++) {
        add(seatsSlot, h('div.seat.empty-seat', h('div', { style: { fontSize: '26px' } }, '🪑'), h('div.sub', 'Open seat')));
      }

      // Settings (patched in place so the host's focus isn't lost)
      const staffMode = isStaff();
      const key = `${room.gameId}:${host}:${staffMode}`;
      if (key !== formKey) {
        formKey = key;
        form = settingsForm(m.settings, room.settings, { editable: host || staffMode, unbounded: staffMode, onChange: sendSetting });
        clear(settingsSlot);
        add(settingsSlot,
          staffMode && h('div.hint.staff-hint', '🛡️ Staff: no limits — type any number (e.g. a 0.1s fuse).'),
          form.el,
          !host && !staffMode && h('div.hint', { style: { marginTop: '12px' } }, 'Only the host can change settings.'));
      } else {
        form.update(room.settings);
      }
      root.querySelector('#reset-btn').style.display = host ? '' : 'none';

      // Room options
      renderRoomOptions(roomOptsSlot, host);

      // Start bar
      clear(startSlot);
      const ready = room.players.filter((p) => p.connected).length;
      const enough = ready >= m.minPlayers;
      add(startSlot, 
        h('div', h('b', host ? (enough ? 'Ready when you are!' : `Need ${m.minPlayers - ready} more player(s)`) : 'Waiting for the host to start'),
          !host && h('span.waiting-dots'),
          h('div.hint', room.players.length === 1 && m.minPlayers === 1
            ? 'Solo practice — or invite coworkers / add bots for a real match.'
            : `${room.players.length} player${room.players.length === 1 ? '' : 's'} in the room`)),
        h('div.row', { style: { gap: '8px', flexWrap: 'wrap', justifyContent: 'flex-end' } },
          room.gameId === 'runfromverity' && !room.countdown && h('button.btn.btn-lg', { title: 'Parkour practice while you wait (you keep your seat)', onclick: practice }, '🧗 Practice'),
          host
            ? h('button.btn.btn-go.btn-xl', { disabled: !enough, onclick: () => { sound.play('go'); net.send('room:start'); } }, '▶ Start game')
            : h('button.btn', { onclick: openInvite }, '📨 Invite friends')),
      );
    };

    update();
    return { el: root, update, destroy: () => { if (widget && widget.destroy) widget.destroy(); widget = null; widgetFor = null; } };
  }

  let roomOptsKey = '';
  function renderRoomOptions(slot, host) {
    const key = `${host}:${room.name}:${room.isPublic}:${room.maxPlayers}:${room.gameId}`;
    if (key === roomOptsKey && slot.firstChild) return;
    roomOptsKey = key;
    clear(slot);
    const nameInput = h('input.input', { value: room.name, maxlength: 40, disabled: !host,
      onchange: () => net.send('room:options', { name: nameInput.value }) });
    const pub = h('input', { type: 'checkbox', checked: room.isPublic, disabled: !host,
      onchange: () => net.send('room:options', { isPublic: pub.checked }) });
    const maxP = h('input', { type: 'number', value: room.maxPlayers, disabled: !host,
      onchange: () => net.send('room:options', { maxPlayers: Number(maxP.value) }) });
    const stepMax = (d) => net.send('room:options', { maxPlayers: room.maxPlayers + d });
    const games = store.state.games;

    slot.append(h('div.settings-form',
      h('div.setting', h('label.label', 'Room name'), nameInput),
      h('div.setting', h('label.label', 'Max players'), h('div.stepper',
        h('button', { type: 'button', disabled: !host, onclick: () => stepMax(-1) }, '−'), maxP,
        h('button', { type: 'button', disabled: !host, onclick: () => stepMax(1) }, '+'))),
      h('label.setting.bool', h('span.label', 'Public room'), h('span.switch', pub, h('span.track'))),
      h('div.setting', h('label.label', 'Invite link'), h('div.invite-box',
        h('input.input', { value: inviteUrl(), readonly: true, onclick: (e) => e.target.select() }),
        h('button.btn.btn-sm', { onclick: copyInvite }, 'Copy'))),
    ),
    h('div', { style: { marginTop: '16px' } }, h('label.label', 'Game'),
      h('div.game-picker', games.map((g) => h(`button.game-pick${g.id === room.gameId ? '.on' : ''}`, {
        disabled: !host, onclick: () => net.send('room:setGame', g.id),
      }, g.icon, g.name)),
      h('span.chip', { style: { alignSelf: 'center' } }, '🧩 More soon'))));
  }

  function playerMenu(anchor, p) {
    const items = [];
    if (!p.isBot) items.push({ label: '👑 Make host', onClick: () => net.send('room:transferHost', p.id) });
    items.push({ label: p.isBot ? '🗑 Remove bot' : '🚫 Kick', danger: true, onClick: () => net.send('room:kick', p.id) });
    menu(anchor, items);
  }

  // --------------------------------------------------------------- results
  function buildResults() {
    const r = room.results;
    const root = h('div.card.results');
    if (!r) return root;
    const top = r.ranking.slice(0, 3);
    const iWon = r.winnerIds.includes(me);
    const amIn = r.ranking.some((x) => x.playerId === me);
    if (iWon) {
      sound.play('win');
      confetti({ count: 220 });
    } else if (amIn) {
      sound.play('lose');
      if (r.winnerIds.length) confetti({ count: 60 });
    }

    const countdown = h('span');
    const tick = () => {
      const s = Math.max(0, Math.ceil((r.endsAt - Date.now()) / 1000));
      countdown.textContent = `Back to lobby in ${s}s`;
    };
    tick();
    resultsTimer = setInterval(tick, 250);

    add(root, 
      h('div', { style: { fontSize: '54px' } }, iWon ? '🏆' : (r.winnerIds.length ? '🎉' : '🏁')),
      h('h2', iWon ? 'You win!' : gameText(r.summary.title) || 'Game over'),
      r.summary.subtitle && h('p.muted', { style: { margin: 0 } }, gameText(r.summary.subtitle)),
      top.length > 1 && h('div.podium', top.map((x, i) => h(`div.podium-spot.p${i + 1}`,
        avatar(x), h('div.pname', x.name), h('div.podium-block', i + 1)))),
      r.summary.highlights?.length > 0 && h('div.highlights', r.summary.highlights.map((hl) => {
        const p = r.ranking.find((x) => x.playerId === hl.playerId);
        return h('div.highlight', h('div.hi-icon', gameText(hl.icon) || '⭐'),
          h('div', { style: { minWidth: 0 } }, h('div.hi-label', gameText(hl.label)), h('div.hi-value', gameText(hl.value)),
            p && h('div.muted', { style: { fontSize: '13px' } }, p.name)));
      })),
      h('div.ranking', r.ranking.map((x) => h('div.rank-row',
        h('span.place', `#${x.place}`), avatar(x, 'sm'), h('b', x.name, x.playerId === me && h('span.you-tag', 'YOU')),
        x.isBot && h('span.chip', 'bot'), h('span.detail', gameText(x.detail) || '')))),
      h('div.row', h('span.muted', countdown),
        isHost() && h('button.btn.btn-go', { onclick: () => net.send('room:backToLobby') }, 'Back to lobby now')),
    );
    return root;
  }

  // ---------------------------------------------------------- players list
  function renderPlayers() {
    clear(playerList);
    playerCount.textContent = `${room.players.length}/${room.maxPlayers}`;
    const inGame = room.status === 'playing';
    for (const p of room.players) {
      const row = h(`div.player-row${p.connected ? '' : '.offline'}`,
        avatar(p, 'sm'),
        h('span.pname', p.name, badges(p), p.id === me && h('span.you-tag', 'YOU')),
        p.id === room.hostId && h('span.crown', { title: 'Host' }, '👑'),
        p.isBot && h('span.tag', 'BOT'),
        !p.connected && h('span.tag', 'offline'),
        inGame && !room.participantIds.includes(p.id) && h('span.tag', '👀'),
      );
      if (isHost() && p.id !== me) {
        add(row, h('button.btn.btn-sm.btn-ghost.menu-btn', {
          'aria-label': `Options for ${p.name}`,
          onclick: (e) => { e.stopPropagation(); playerMenu(e.currentTarget, p); },
        }, '⋯'));
      }
      add(playerList, row);
    }
  }

  // ----------------------------------------------------------------- chat
  function addChat(msg, silent = false) {
    const atBottom = chatLog.scrollHeight - chatLog.scrollTop - chatLog.clientHeight < 40;
    let line;
    if (msg.system) {
      line = h(`div.chat-msg.system.${msg.kind || 'info'}${msg.private ? '.private' : ''}`,
        msg.private && h('span.private-tag', { title: 'Only you can see this' }, '👁 only you'), h('span.sys-text', { 'data-raw': msg.text }, gameText(msg.text)));
    } else {
      line = h('div.chat-msg', h('span', msg.avatar, ' '), h('b', { style: { color: msg.color } }, msg.name),
        badges(msg), ': ', msg.text);
      if (msg.playerId !== me && !silent) sound.play('message');
    }
    add(chatLog, line);
    while (chatLog.children.length > 150) chatLog.firstChild.remove();
    if (atBottom || msg.playerId === me) chatLog.scrollTop = chatLog.scrollHeight;
  }

  // -------------------------------------------------------------- sockets
  let pendingGameState = null;
  cleanups.push(
    net.on('room:state', (s) => s.code === code && onRoomState(s)),
    net.on('room:chat', (m) => addChat(m)),
    net.on('room:chatClear', () => {
      clear(chatLog);
      addChat({ system: true, kind: 'info', text: '🧹 Chat cleared (just for you).' }, true);
    }),
    net.on('room:chatHistory', (msgs) => {
      clear(chatLog);
      msgs.forEach((m) => addChat(m, true));
      chatLog.scrollTop = chatLog.scrollHeight;
    }),
    net.on('game:state', (s) => {
      if (gameHost) gameHost.state(s);
      else pendingGameState = s;
    }),
    net.on('game:event', ({ type, payload }) => gameHost && gameHost.event(type, payload)),
    net.on('room:kicked', ({ reason, otherTab }) => {
      left = true;
      if (otherTab && heldHere()) store.set({ otherTab: true }); // (no tab tug-of-war while it has to stay here)
      toast(reason || 'You were removed from the room.', 'error', 5000);
      navigate('/');
    }),
    net.on('toast', ({ text, type }) => toast(text, type || 'info')),
    net.on('pk:can', ({ code: c, ok }) => { if (c === code && pkCan !== ok) { pkCan = ok; renderGameToolbar(); } }),
  );
  // (leaving the room: its practice closes too)
  cleanups.push(() => { if (window.bullisPractice) import('/games/runfromverity/parkour/client.js').then((m) => m.closePractice('left')).catch(() => {}); });
  // Re-join automatically after a dropped connection.
  cleanups.push(store.on('identifiedAt', () => { if (!left) join(); }));

  // Typing anywhere (outside inputs) focuses chat, unless a game wants the keys.
  const onKey = (e) => {
    if (window.bullisPractice || stageMode === 'playing') return; // (🧗 practice open over the room, or the chat is hidden while playing: the game's keys)
    // Enter (or "/") anywhere outside an input jumps into chat — during games too, when it isn't your turn.
    const idle = !document.activeElement || document.activeElement === document.body;
    if (idle && e.key === '/') {
      chatInput.focus();
      return;
    }
    if (e.key === 'Enter' && idle) {
      chatInput.focus();
      e.preventDefault();
    }
  };
  document.addEventListener('keydown', onKey);
  cleanups.push(() => document.removeEventListener('keydown', onKey));
  const onFullscreen = () => renderGameToolbar();
  document.addEventListener('fullscreenchange', onFullscreen);
  cleanups.push(() => document.removeEventListener('fullscreenchange', onFullscreen));

  join();

  return {
    el,
    destroy() {
      doLeave();
      cleanups.forEach((fn) => fn());
      clearInterval(resultsTimer);
      stopConfetti();
      if (lobbyUi) lobbyUi.destroy();
      if (gameHost) gameHost.destroy();
      store.set({ room: null });
      document.title = 'Bullis Games';
    },
  };
}
