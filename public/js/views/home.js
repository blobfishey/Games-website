import { h, add, clear, toast, modal, avatar, timeAgo, badges } from '../core/ui.js';
import { renderGoogleButton, signOut, signInWithStaffKey, signOutAccount, getAccountToken } from '../core/auth.js';
import { openSignUp, openSignIn } from './account.js';
import { net, store } from '../core/net.js';
import { sound } from '../core/sound.js';
import { saveProfile } from '../core/profile.js';
import { topbar } from './shared.js';
import { adventButton } from '../core/advent.js';
import { updatePanel } from '../core/update.js';

export function HomeView({ navigate, reidentify }) {
  const cleanups = [];
  const { games } = store.state;
  const el = h('div.home');

  // ------------------------------------------------------------- actions
  async function createRoom(gameId, opts = {}) {
    const res = await net.request('room:create', { gameId, ...opts });
    if (!res.ok) return toast(res.error || 'Could not create room', 'error');
    sound.play('join');
    navigate(`/room/${res.code}`);
  }

  async function quickPlay(gameId) {
    const res = await net.request('room:list');
    const rooms = (res && res.rooms) || store.state.publicRooms || [];
    const dropIn = store.game(gameId).joinInProgress;
    const open = rooms.find((r) => r.gameId === gameId && r.playerCount < r.maxPlayers
      && (r.status === 'lobby' || (dropIn && r.status === 'playing')));
    if (open) navigate(`/room/${open.code}`);
    else createRoom(gameId, { name: `${store.state.profile.name}'s ${store.game(gameId).name}`, isPublic: true });
  }

  function joinByCode(code) {
    code = code.trim().toUpperCase();
    if (!/^[A-Z]{4}$/.test(code)) return toast('Room codes are 4 letters.', 'warn');
    navigate(`/room/${code}`);
  }

  function openCreateModal(gameId = games[0]?.id) {
    const nameInput = h('input.input', { value: `${store.state.profile.name}'s room`, maxlength: 40 });
    const gameSel = h('select.select', games.map((g) => h('option', { value: g.id }, `${g.icon} ${g.name}`)));
    gameSel.value = gameId;
    const pub = h('input', { type: 'checkbox', checked: true });
    const maxInput = h('input', { type: 'number', value: 12, min: 2, max: 16 });
    const step = (d) => { maxInput.value = Math.min(16, Math.max(2, Number(maxInput.value) + d)); };
    modal({
      title: 'Create a room',
      body: h('div.form-grid',
        h('div', h('label.label', 'Room name'), nameInput),
        games.length > 1 && h('div', h('label.label', 'Game'), gameSel),
        h('div.row',
          h('div.grow', h('label.label', 'Max players'),
            h('div.stepper', { style: { maxWidth: '160px' } },
              h('button', { type: 'button', onclick: () => step(-1) }, '−'), maxInput,
              h('button', { type: 'button', onclick: () => step(1) }, '+'))),
          h('label.setting.bool.grow', { style: { marginTop: '22px' } },
            h('span.label', 'Public'), h('span.switch', pub, h('span.track')))),
        h('div.hint', 'Public rooms show up in the room browser. Private rooms are invite-only (share the code).'),
      ),
      actions: [
        { label: 'Cancel', class: 'btn-ghost' },
        {
          label: 'Create room', class: 'btn-primary',
          onClick: () => createRoom(gameSel.value, { name: nameInput.value, isPublic: pub.checked, maxPlayers: Number(maxInput.value) }),
        },
      ],
    });
  }

  function openStaffLogin() {
    if (store.state.auth && store.state.auth.staff) return navigate('/staff');
    const input = h('input.input', { type: 'password', placeholder: 'Staff key', autocomplete: 'off', 'aria-label': 'Staff key' });
    const go = async () => {
      const ok = await signInWithStaffKey(input.value, reidentify);
      if (ok) navigate('/staff');
      return ok;
    };
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') input.closest('.modal').querySelector('.btn-primary').click();
    });
    modal({
      title: '🛡️ Staff login',
      body: h('div.form-grid',
        h('p.muted', { style: { margin: 0 } }, 'Staff signed in with Google get access automatically. Otherwise, use the staff key printed in the server console (data/staff-key.txt).'),
        input),
      actions: [{ label: 'Cancel', class: 'btn-ghost' }, { label: 'Sign in', class: 'btn-primary', onClick: go }],
    });
  }

  // ------------------------------------------------------------- profile
  function profileCard() {
    const p = store.state.profile;
    const card = h('div.card.profile-card');
    let pickerOpen = Boolean(p.isNew);
    // your money (earned by playing; spent in the games' shops, like Run from Verity's Upgrade Development)
    const money = h('span.chip.money-chip', { title: 'Your money: every round you play pays a little. Spend it in Run from Verity\'s Upgrade Development.' });
    const showMoney = () => {
      const w = store.state.wallet;
      money.textContent = w ? `💵 $${w.money.toLocaleString()}` : '💵 …';
    };
    showMoney();
    cleanups.push(store.on('wallet', showMoney));

    const update = (patch) => {
      Object.assign(p, patch);
      delete p.isNew;
      saveProfile(p);
      store.set({ profile: p });
      net.request('profile:set', p).then((res) => {
        if (res.ok && res.profile.name !== p.name) {
          p.name = res.profile.name;
          saveProfile(p);
        }
      });
      render();
    };

    const render = () => {
      clear(card);
      const named = Boolean(store.state.named); // (staff gave you this name: you can't change it)
      const acct = store.state.account; // (signed in: your username is your name)
      const nameInput = h('input.input', {
        value: p.name, maxlength: 20, placeholder: 'Your name', 'aria-label': 'Your display name',
        disabled: named || Boolean(acct), title: acct ? 'Your username.' : named ? 'A staff member set your name.' : '',
        onchange: () => {
          const v = nameInput.value.trim().slice(0, 20);
          if (!v) { nameInput.value = p.name; return; }
          update({ name: v });
          toast(`Nice to meet you, ${v}! 👋`, 'success');
        },
        onkeydown: (e) => e.key === 'Enter' && nameInput.blur(),
      });
      const av = avatar(p, 'xl');
      av.title = 'Change avatar';
      av.onclick = () => { pickerOpen = !pickerOpen; render(); };

      add(card, 
        h('div.profile-top', av,
          h('div.grow',
            h('div.row', { style: { justifyContent: 'space-between', alignItems: 'center' } }, h('label.label', 'Your player'), money),
            nameInput,
            h('div.hint', acct ? '🔑 Your username. Click your avatar to customize'
              : named ? '🔒 A staff member set your name. Click your avatar to customize' : 'Click your avatar to customize'))),
        pickerOpen && h('div',
          h('label.label', 'Avatar'),
          h('div.avatar-grid', store.state.avatars.map((a) =>
            h(`button.avatar-opt${a === p.avatar ? '.on' : ''}`, { onclick: () => { sound.play('click'); update({ avatar: a }); } }, a)))),
        pickerOpen && h('div',
          h('label.label', 'Color'),
          h('div.color-row', store.state.colors.map((c) =>
            h(`button.color-opt${c === p.color ? '.on' : ''}`, {
              style: { background: c }, 'aria-label': `Color ${c}`,
              onclick: () => { sound.play('click'); update({ color: c }); },
            })))),
        accountSection(),
        h('div',
          h('label.label', 'Have a room code?'),
          (() => {
            const code = h('input.input.code-input', { placeholder: 'ABCD', maxlength: 4, 'aria-label': 'Room code',
              onkeydown: (e) => e.key === 'Enter' && joinByCode(code.value),
              oninput: () => { code.value = code.value.toUpperCase().replace(/[^A-Z]/g, ''); } });
            return h('div.join-row', code, h('button.btn.btn-go', { onclick: () => joinByCode(code.value) }, 'Join'));
          })()),
      );
    };
    const accountSection = () => {
      const user = store.state.auth;
      const acct = store.state.account;
      const googleOn = Boolean(store.state.authConfig && store.state.authConfig.googleClientId);
      // your account (a username and a password), or the buttons to make one / sign in
      const viaGoogle = acct && !getAccountToken() && user && user.kind === 'google'; // (made it while signed in with Google)
      const account = acct
        ? h('div.account-box',
          h('div.account-pic', '🔑'),
          h('div.grow', h('div', h('b', `Signed in as ${acct.name}`)), h('div.hint', viaGoogle ? 'Your account (through Google)' : 'Your money and unlocks are saved to your account.')),
          !viaGoogle && h('button.btn.btn-sm.btn-ghost', { onclick: () => signOutAccount(reidentify) }, 'Sign out'))
        : h('div',
          h('label.label', 'Your account'),
          h('div.row.account-btns',
            h('button.btn.btn-sm.btn-primary', { onclick: () => openSignUp(reidentify) }, '🔑 Create account'),
            h('button.btn.btn-sm', { onclick: () => openSignIn(reidentify) }, 'Sign in')),
          h('div.hint', 'Keep your money, unlocks and stats, and play as you on any computer.'));
      let other = null;
      if (user) {
        other = h('div.account-box',
          user.picture ? h('img.account-pic', { src: user.picture, alt: '', referrerpolicy: 'no-referrer' }) : h('div.account-pic', '🔐'),
          h('div.grow',
            h('div', h('b', user.kind === 'google' ? `Google: ${user.name}` : 'Staff (key login)'),
              user.kind === 'google' && h('span.badge-verified', '✓'), user.staff && h('span.badge-staff', '🛡️ STAFF')),
            user.email && h('div.hint', user.email)),
          user.staff && h('button.btn.btn-sm', { onclick: () => navigate('/staff') }, '🛡️ Panel'),
          h('button.btn.btn-sm.btn-ghost', { onclick: () => signOut(reidentify) }, 'Sign out'));
      } else if (googleOn) {
        const slot = h('div.google-slot');
        renderGoogleButton(slot, reidentify);
        other = h('div', h('label.label', 'Or sign in with Google'), slot, h('div.hint', 'Get a ✓ badge too.'));
      }
      return h('div.form-grid', account, other);
    };
    cleanups.push(store.on('auth', () => render()));
    cleanups.push(store.on('account', () => render()));
    cleanups.push(store.on('named', () => render())); // (staff renamed you, or let you choose again)
    render();
    return card;
  }

  // ---------------------------------------------------------------- rejoin
  // (the last room they were in, if it's still going: back with one click, into their old place if the round's on)
  const rejoinBtn = h('button.btn.btn-lg.btn-primary', { style: { display: 'none' } }, '↩ Rejoin your game');
  async function checkRejoin() {
    let last = null;
    try { last = JSON.parse(localStorage.getItem('bullis.lastRoom') || 'null'); } catch { /* ignore */ }
    if (!last || !last.code || Date.now() - last.at > 3 * 3600_000) return;
    const res = await net.request('room:canRejoin', { code: last.code });
    rejoinBtn.style.display = res && res.ok ? '' : 'none';
    if (!res || !res.ok) return;
    rejoinBtn.textContent = res.round ? `↩ Rejoin your game (${res.code})` : `↩ Back to your room (${res.code})`;
    rejoinBtn.onclick = () => navigate(`/room/${res.code}`);
  }
  checkRejoin();
  cleanups.push(store.on('identifiedAt', checkRejoin));

  // ---------------------------------------------------------------- hero
  const statsEls = { online: h('b', '0'), rooms: h('b', '0'), playing: h('b', '0') };
  const hero = h('section.hero',
    h('div.card.hero-main',
      h('div.hero-float', '💣'),
      h('div.eyebrow', '★ The office arcade'),
      h('h1.hero-title', h('span.word', 'Bullis'), h('br'), h('span.word.alt', 'Games')),
      h('p.hero-sub', 'Quick, chaotic multiplayer games for coffee breaks, team socials, and settling who\'s really the smartest person in the building.'),
      h('div.hero-actions',
        games[0] && h('button.btn.btn-primary.btn-xl', { onclick: () => quickPlay(games[0].id) }, `⚡ Quick play ${games[0].name}`),
        h('button.btn.btn-lg', { onclick: () => openCreateModal() }, '＋ Create room'),
        games.some((g) => g.id === 'runfromverity') && h('button.btn.btn-lg', {
          title: 'Run from Verity parkour practice: an endless course, $1 a jump (no room needed)',
          onclick: () => import('/games/runfromverity/parkour/client.js').then((m) => m.openPractice({})).catch(() => toast('Practice didn\'t load.', 'error')),
        }, '🧗 Practice'),
        adventButton(), // (🎄 the advent calendar, while it's on)
        rejoinBtn),
      h('div.hero-stats',
        h('div', statsEls.online, h('span', 'online now')),
        h('div', statsEls.rooms, h('span', 'live rooms')),
        h('div', statsEls.playing, h('span', 'in a game')),
        h('div', h('b', String(games.length)), h('span', games.length === 1 ? 'game' : 'games')))),
    profileCard(),
  );
  const renderStats = (s) => {
    statsEls.online.textContent = s.online;
    statsEls.rooms.textContent = s.rooms;
    statsEls.playing.textContent = s.playing;
  };
  renderStats(store.state.stats);
  cleanups.push(store.on('stats', renderStats));

  // --------------------------------------------------------------- games
  const gameCard = (g) => {
    const art = h('div.game-art', { style: { '--accent': g.accent || 'var(--red)' } },
      h('div.letters', (g.decorations && g.decorations.length ? g.decorations : Array(6).fill(g.icon)).slice(0, 6).map((l, i) =>
        h('span', { style: { left: `${8 + i * 15}%`, top: `${15 + (i % 3) * 28}%`, animationDelay: `${i * 0.6}s` } }, l))),
      h('div.big-icon', g.icon));
    art.style.setProperty('--accent', g.accent || '#ff5d5d');
    return h('article.card.game-card', art,
      h('div.game-body',
        h('h3', g.name),
        h('p', g.description),
        h('div.game-meta',
          h('span.chip', `👥 ${g.minPlayers === 1 ? 'Solo' : g.minPlayers}–${g.maxPlayers} players`),
          g.supportsBots && h('span.chip', '🤖 Bots'),
          (g.tags || []).map((t) => h('span.chip', t))),
        h('div.game-actions',
          h('button.btn.btn-primary.grow', { onclick: () => quickPlay(g.id) }, '⚡ Quick play'),
          g.minPlayers === 1 && h('button.btn', {
            title: 'Start a private game just for you',
            onclick: () => createRoom(g.id, { name: `${store.state.profile.name}'s solo ${g.name}`, isPublic: false, autoStart: true }),
          }, '👤 Solo'),
          h('button.btn', { onclick: () => openCreateModal(g.id) }, 'Create room'))));
  };
  const gamesSection = h('section.section',
    h('div.section-head', h('div', h('h2', '🎮 Games'), h('p', 'Pick one and drag your coworkers in.'))),
    h('div.games-grid',
      games.map(gameCard),
      h('div.card.game-card.soon', h('div', h('div.q', '🧩'), h('h3', 'More games coming soon'),
        h('p', { style: { maxWidth: '240px', margin: '8px auto 0' } }, 'Got an idea for the next Bullis game? Tell the team!')))));

  // --------------------------------------------------------------- rooms
  const roomsList = h('div.rooms-list');
  const renderRooms = (rooms) => {
    clear(roomsList);
    if (!rooms.length) {
      roomsList.append(h('div.empty', h('div.big', '🦗'), h('div', 'No public rooms right now.'),
        h('button.btn.btn-sm', { style: { marginTop: '12px' }, onclick: () => openCreateModal() }, 'Start one')));
      return;
    }
    for (const r of rooms) {
      const full = r.playerCount >= r.maxPlayers;
      roomsList.append(h('div.room-row',
        h('div.room-icon', r.gameIcon),
        h('div',
          h('div.room-name', r.name),
          h('div.room-sub', `${r.gameName} · hosted by ${r.host} · ${timeAgo(r.createdAt)} · `, h('b', r.code))),
        h('div.row',
          h('div.avatars-stack', r.avatars.map((a) => h('span', a))),
          h(`span.chip${r.status === 'lobby' ? '.live' : '.warn'}`, r.status === 'lobby' ? 'In lobby' : r.status === 'playing' ? 'Playing' : 'Results'),
          h('span.chip', `${r.playerCount}/${r.maxPlayers}`)),
        h('button.btn.btn-sm' + (r.status === 'lobby' || r.joinInProgress ? '.btn-go' : ''), {
          disabled: full, onclick: () => navigate(`/room/${r.code}`),
        }, full ? 'Full' : r.status === 'lobby' || r.joinInProgress ? 'Join' : 'Spectate')));
    }
  };
  renderRooms(store.state.publicRooms || []);
  cleanups.push(store.on('publicRooms', renderRooms));
  net.send('lobby:subscribe');
  cleanups.push(() => net.send('lobby:unsubscribe'));

  const roomsSection = h('section.section',
    h('div.section-head', h('div', h('h2', '🚪 Open rooms'), h('p', 'Live rooms anyone can hop into. Updates in real time.')),
      h('button.btn.btn-sm', { onclick: () => openCreateModal() }, '＋ New room')),
    roomsList);

  // ---------------------------------------------------------- leaderboard
  const lbGames = games.filter((g) => g.leaderboard !== false);
  let lbGame = lbGames[0]?.id;
  const lbTable = h('div.table-wrap');
  const lbTabs = h('div.lb-tabs');
  const renderTabs = () => {
    clear(lbTabs);
    for (const g of lbGames) {
      lbTabs.append(h(`button.tab${g.id === lbGame ? '.on' : ''}`, { onclick: () => { lbGame = g.id; renderTabs(); loadLb(); } }, `${g.icon} ${g.name}`));
    }
  };
  const loadLb = async () => {
    if (!lbGame) return;
    const res = await net.request('leaderboard:get', { gameId: lbGame });
    const g = store.game(lbGame);
    clear(lbTable);
    if (!res.ok || !res.rows.length) {
      lbTable.append(h('div.empty', h('div.big', '🏆'), 'No games recorded yet. Be the first legend!'));
      return;
    }
    const hasLongest = res.rows.some((r) => r.records && r.records.longestWord);
    lbTable.append(h('table.lb',
      h('thead', h('tr',
        h('th', '#'), h('th', 'Player'), h('th.num', 'Wins'), h('th.num', 'Played'), h('th.num', 'Win %'),
        g.stats.map((s) => h('th.num', s.label)),
        hasLongest && h('th', 'Longest word'))),
      h('tbody', res.rows.map((r, i) => h('tr',
        h(`td.rank.rank-${i + 1}`, i < 3 ? ['🥇', '🥈', '🥉'][i] : i + 1),
        h('td', h('div.row', avatar(r, 'xs'), h('b', r.name))),
        h('td.num', h('b', r.wins)), h('td.num', r.played), h('td.num', `${r.winRate}%`),
        g.stats.map((s) => h('td.num', r.stats[s.key] ?? 0)),
        hasLongest && h('td', r.records.longestWord ? h('span.chip', r.records.longestWord.value.toUpperCase()) : '—'))))));
  };
  renderTabs();
  loadLb();
  const lbTimer = setInterval(loadLb, 20_000);
  cleanups.push(() => clearInterval(lbTimer));

  const lbSection = h('section.section',
    h('div.section-head', h('div', h('h2', '🏆 Hall of fame'), h('p', 'All-time office standings (bots don\'t count).')),
      h('div.row', lbTabs, h('button.btn.btn-sm.btn-ghost', { onclick: loadLb, title: 'Refresh' }, '↻'))),
    h('div.card.card-pad', lbTable));

  el.append(
    topbar({ navigate }),
    h('main.container', hero, updatePanel(cleanups), gamesSection, roomsSection, lbSection,
      h('footer.footer', 'Bullis Games · made for the office · ',
        h('button.linkish', { onclick: openStaffLogin }, '🛡️ Staff login'),
        (store.state.network && store.state.network.shortUrl)
          ? [' · on the Wi-Fi, just type ', h('span.kbd', store.state.network.shortUrl)]
          : store.state.lanOrigin && [' · coworkers join at ', h('span.kbd', store.state.lanOrigin)])),
  );

  return { el, destroy: () => cleanups.forEach((fn) => fn()) };
}
