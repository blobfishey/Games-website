import { h, add, clear, toast, avatar, badges, timeAgo, copyText } from '../core/ui.js';
import { net, store } from '../core/net.js';
import { topbar } from './shared.js';
import {
  staff, staffMeta, busy, ask, confirm, fxGrid, playerMenu, playerChip, roomControls, gameActions, resetPassword, renameAccount,
} from './staffKit.js';
import { computersTab } from './staffComputers.js';

const TABS = [
  ['dashboard', '📊', 'Dashboard'],
  ['rooms', '🚪', 'Rooms'],
  ['computers', '🖥️', 'Computers'],
  ['players', '👥', 'Players'],
  ['troll', '😈', 'Troll zone'],
  ['tools', '🧩', 'Game tools'],
  ['settings', '⚙️', 'Settings'],
  ['lag', '📶', 'Lag'],
  ['log', '📜', 'Audit log'],
];

export function StaffView({ navigate }) {
  const cleanups = [];
  let tab = (() => { try { return localStorage.getItem('bullis.staffTab') || 'dashboard'; } catch { return 'dashboard'; } })();
  let boot = null;
  let data = null;
  const openChats = new Set();

  const nav = h('nav.staff-nav');
  const content = h('section.staff-content');
  const el = h('div.staff-page',
    topbar({ navigate, center: h('div.room-title', h('h1', '🛡️ Staff panel')) }),
    h('div.staff-layout', nav, content));

  // ------------------------------------------------------------ data
  let fetching = false;
  let queued = false;
  async function refresh() {
    if (fetching) { queued = true; return; }
    fetching = true;
    const res = await staff.overview();
    fetching = false;
    if (res.ok) {
      data = res;
      if (!busy()) renderLive();
    }
    if (queued) { queued = false; refresh(); }
  }
  cleanups.push(net.on('staff:dirty', () => refresh()));
  const poll = setInterval(() => (tab === 'rooms' || tab === 'dashboard' || tab === 'players') && refresh(), 3000);
  cleanups.push(() => clearInterval(poll));

  // ------------------------------------------------------------ tabs
  function renderNav() {
    clear(nav);
    for (const [id, icon, label] of TABS) {
      nav.append(h(`button.staff-tab${id === tab ? '.on' : ''}`, {
        onclick: () => {
          tab = id;
          try { localStorage.setItem('bullis.staffTab', id); } catch { /* ignore */ }
          renderNav();
          renderTab();
        },
      }, h('span', icon), h('span.staff-tab-label', label)));
    }
  }

  // Each tab has static parts (forms) and a live part re-rendered when data changes.
  let live = null;
  let liveRender = null;
  let stopTab = null; // (a tab with live parts of its own: the Computers tab)
  cleanups.push(() => stopTab && stopTab());
  function renderTab() {
    if (stopTab) { stopTab(); stopTab = null; }
    clear(content);
    live = h('div.staff-live');
    liveRender = null;
    const views = { dashboard, rooms, computers, players, troll, tools, settings, lag, log };
    views[tab]();
    renderLive();
  }
  function renderLive() {
    if (!live || !liveRender || !data) return;
    clear(live);
    liveRender(live);
  }
  const head = (title, sub) => h('div.section-head', h('div', h('h2', title), sub && h('p', sub)));

  // ------------------------------------------------------ dashboard
  function dashboard() {
    const text = h('input.input', { placeholder: 'Announcement to everyone online…', maxlength: 160 });
    const style = h('select.select', { style: { width: 'auto' } },
      [['info', '📢 Info'], ['party', '🎉 Party'], ['alert', '🚨 Alert']].map(([v, l]) => h('option', { value: v }, l)));
    add(content,
      head('📊 Dashboard', 'Live view of Bullis Games.'),
      live,
      h('div.card.card-pad', { style: { marginTop: '16px' } },
        h('h3', { style: { marginBottom: '10px' } }, '📣 Announce to everyone'),
        h('div.row', text, style, h('button.btn.btn-primary', {
          onclick: async () => {
            if (!text.value.trim()) return toast('Type a message.', 'warn');
            const r = await staff.announce(text.value, style.value);
            if (r.ok) text.value = '';
          },
        }, 'Send'))));
    liveRender = (root) => {
      const s = data.stats;
      const tile = (n, label, icon) => h('div.stat-tile', h('div.stat-icon', icon), h('b', String(n)), h('span', label));
      add(root,
        h('div.stat-tiles',
          tile(s.online, 'connections', '🟢'),
          tile(data.players.length, 'players identified', '👥'),
          tile(data.rooms.length, 'rooms', '🚪'),
          tile(s.playing, 'in a game', '🎮'),
          tile(data.bans.length, 'active bans', '⛔'),
          tile(data.mutes.length, 'muted', '🔇')),
        h('div.card.card-pad', { style: { marginTop: '16px' } },
          h('h3', { style: { marginBottom: '10px' } }, '📜 Recent staff activity'),
          logList(data.log.slice(0, 8))),
        data.absolute && h('div.card.card-pad', { style: { marginTop: '16px' } },
          h('b', `🧲 Absolute is on: ${data.absolute.by} is holding everyone in room ${data.absolute.code}. `),
          h('button.btn.btn-sm', { onclick: () => staff.room(data.absolute.code, 'absolute', { on: false }).then(refresh) }, 'Turn it off')));
    };
  }

  // ------------------------------------------------------ computers (helper computers: staffComputers.js)
  function computers() {
    add(content, head('🖥️ Computers', 'Every computer in rooms that use helper computers: how powerful it is, whether its player agreed to help, and who\'s drawing for whom. Only staff see this.'));
    stopTab = computersTab(content);
  }

  // ------------------------------------------------------ lag (what the lag checks found: server core/Lag.js)
  function lag() {
    const list = h('div');
    const load = async () => {
      const res = await net.request('staff:lagReports', {});
      clear(list);
      if (!res.ok) return;
      if (!res.reports.length) { list.append(h('div.empty', h('div.big', '📶'), 'No lag reports yet. A player whose ping stays high is asked to run a check; what it finds shows here.')); return; }
      for (const r of res.reports) {
        const c = r.client || {};
        const s = r.server || {};
        list.append(h('div.card.card-pad', { style: { marginBottom: '10px' } },
          h('div', h('b', `${r.name}: ${r.cause}`), h('span.muted', ` · ${new Date(r.at).toLocaleString()}${r.game ? ` · ${r.game}` : ''}`)),
          h('div', { style: { margin: '4px 0' } }, r.summary),
          h('div.hint', Object.entries({ ...c, ...s }).map(([k, v]) => `${k} ${v}`).join(' · '))));
      }
    };
    add(content, head('📶 Lag', 'Why someone\'s ping was high. Times in ms. ping: over the game\'s connection; http: a separate request; lighter: ping while sent fewer updates; mainLag/frame: how busy their computer was; held/behindMs: updates the server held back for them; route: how they got here.'),
      h('button.btn.btn-sm', { onclick: load, style: { marginBottom: '10px' } }, 'Refresh'), list);
    load();
  }

  // ---------------------------------------------------------- rooms
  function rooms() {
    add(content, head('🚪 Rooms', 'Every room, including private ones. Force-join, rig games, close rooms.'), live);
    liveRender = (root) => {
      if (!data.rooms.length) {
        root.append(h('div.empty', h('div.big', '🦗'), 'No rooms right now.'));
        return;
      }
      for (const room of data.rooms) {
        const gm = boot && boot.games.find((g) => g.id === room.gameId);
        const chat = h('details.staff-chat', {
          open: openChats.has(room.code),
          ontoggle: (e) => (e.target.open ? openChats.add(room.code) : openChats.delete(room.code)),
        }, h('summary', `💬 Recent chat (${room.chat.length})`),
        room.chat.length ? room.chat.map((m) => h('div.chat-msg' + (m.system ? '.system' : ''), m.system ? m.text : [h('b', m.name), ': ', m.text]))
          : h('div.hint', 'No messages yet.'));
        root.append(h('div.card.staff-room',
          h('div.staff-room-head',
            h('div.room-icon', room.gameIcon),
            h('div.grow',
              h('div.room-name', room.name, ' ', h('span.chip', room.code)),
              h('div.row.wrap', { style: { gap: '6px', marginTop: '4px' } },
                h(`span.chip${room.status === 'playing' ? '.warn' : '.live'}`, room.status),
                h('span.chip', room.isPublic ? '🌐 public' : '🙈 private'),
                room.locked && h('span.chip.warn', '🔒 locked'),
                room.absolute && h('span.chip.warn', { title: `${room.absolute.by} is holding everyone on the site here` }, '🧲 Absolute'),
                room.tampered && h('span.chip.warn', { title: 'No money, no leaderboard, no missions this round. Only staff can see this.' }, '🚫 no rewards'),
                h('span.chip', `${room.players.length}/${room.maxPlayers}`),
                h('span.chip', `created ${timeAgo(room.createdAt)}`))),
          ),
          room.summary.length > 0 && h('div.staff-summary', room.summary.map((l) => h('span', l))),
          h('div.staff-room-body',
            h('div.staff-room-players', room.players.map((p) => playerChip(p, room))),
            h('div.grow', roomControls(room), gameActions(room, gm), chat)),
        ));
      }
    };
  }

  // -------------------------------------------------------- players
  function players() {
    // accounts (usernames and passwords), online or not: find one to set a new password or change the username
    const q = h('input.input', { placeholder: 'Find an account by username…', maxlength: 20, 'aria-label': 'Find an account' });
    const found = h('div.staff-accounts');
    const search = async () => {
      const res = await staff.account('search', { q: q.value }, { quiet: true });
      clear(found);
      if (!res.ok) return;
      if (!res.accounts.length) { found.append(h('div.hint', q.value ? 'No account with that in its name.' : 'No accounts yet.')); return; }
      for (const a of res.accounts) {
        found.append(h('div.row.staff-list-row',
          h('b', `🔑 ${a.name}`), a.google && h('span.chip', 'Google'),
          h('span.muted.grow', `made ${timeAgo(a.since)} · last sign-in ${a.last ? timeAgo(a.last) : 'never'}`),
          h('button.btn.btn-sm', { onclick: () => resetPassword(a.id, a.name) }, 'New password…'),
          h('button.btn.btn-sm.btn-ghost', { onclick: async () => { const r = await renameAccount(a.id, a.name); if (r && r.ok) search(); } }, 'Rename…')));
      }
    };
    q.onkeydown = (e) => e.key === 'Enter' && search();
    add(content, head('👥 Players', 'Everyone connected right now. Click ⋯ for actions.'), live,
      h('div.card.card-pad', { style: { marginTop: '16px' } },
        h('h3', { style: { marginBottom: '10px' } }, '🔑 Accounts'),
        h('div.row', q, h('button.btn', { onclick: search }, 'Find')),
        h('div.hint', { style: { marginBottom: '8px' } }, 'Forgot their password? Set a new one here (it\'s logged, the password isn\'t).'),
        found));
    search();
    liveRender = (root) => {
      const rows = data.players;
      root.append(h('div.card.card-pad.table-wrap', rows.length ? h('table.lb',
        h('thead', h('tr', h('th', 'Player'), h('th', 'Account'), h('th', 'Where'), h('th', 'Status'), h('th', ''))),
        h('tbody', rows.map((p) => {
          const room = p.room && data.rooms.find((r) => r.code === p.room.code);
          return h('tr',
            h('td', h('div.row', avatar(p, 'xs'), h('b', p.name), badges(p))),
            h('td', p.account && h('span.chip', `🔑 ${p.account}`), p.email ? h('span.muted', ` ${p.email}`) : !p.account && h('span.hint', 'guest')),
            h('td', p.room ? h('span', `${p.room.name} `, h('span.chip', p.room.code)) : h('span.hint', 'home page')),
            h('td', p.banned ? h('span.chip.warn', 'banned') : p.mutedUntil ? h('span.chip.warn', '🔇 muted') : h('span.chip.live', 'online'),
              p.tabs > 1 && h('span.chip', `${p.tabs} tabs`)),
            h('td', h('button.btn.btn-sm.btn-ghost', { onclick: (e) => playerMenu(e.currentTarget, p, room) }, '⋯')));
        }))) : h('div.empty', 'Nobody online.')));

      if (data.bans.length) {
        root.append(h('div.card.card-pad', { style: { marginTop: '16px' } },
          h('h3', { style: { marginBottom: '10px' } }, '⛔ Active bans'),
          data.bans.map((b) => h('div.row.staff-list-row',
            h('b', b.name), h('span.muted.grow', `${b.until ? `until ${new Date(b.until).toLocaleString()}` : 'permanent'}${b.reason ? ` · ${b.reason}` : ''} · by ${b.by}`),
            h('button.btn.btn-sm', { onclick: () => staff.player(b.playerId, 'unban').then(refresh) }, 'Unban')))));
      }
    };
  }

  // ---------------------------------------------------------- troll
  function troll() {
    const kind = h('select.select', { style: { width: 'auto' } },
      h('option', { value: 'all' }, '🌍 Everyone online'), h('option', { value: 'room' }, '🚪 A room'), h('option', { value: 'player' }, '👤 A player'));
    const pickRoom = h('select.select', { style: { width: 'auto' } });
    const pickPlayer = h('select.select', { style: { width: 'auto' } });
    const sync = () => {
      pickRoom.style.display = kind.value === 'room' ? '' : 'none';
      pickPlayer.style.display = kind.value === 'player' ? '' : 'none';
    };
    kind.onchange = sync;
    sync();
    const getTarget = () => {
      if (kind.value === 'all') return { kind: 'all' };
      if (kind.value === 'room') return pickRoom.value ? { kind: 'room', code: pickRoom.value } : null;
      return pickPlayer.value ? { kind: 'player', playerId: pickPlayer.value } : null;
    };
    add(content,
      head('😈 Troll zone', 'Harmless, temporary chaos. Everything is logged.'),
      h('div.card.card-pad',
        h('div.row.wrap', h('span.label', { style: { margin: 0 } }, 'Target'), kind, pickRoom, pickPlayer),
        h('div', { style: { marginTop: '14px' } }, fxGrid(getTarget))),
      live);
    liveRender = () => {
      const keep = (sel, items) => {
        const v = sel.value;
        clear(sel);
        items.forEach(([value, label]) => sel.append(h('option', { value }, label)));
        if ([...sel.options].some((o) => o.value === v)) sel.value = v;
      };
      keep(pickRoom, data.rooms.map((r) => [r.code, `${r.gameIcon} ${r.name} (${r.code})`]));
      keep(pickPlayer, data.players.map((p) => [p.id, `${p.avatar} ${p.name}`]));
    };
  }

  // ---------------------------------------------------------- tools
  function tools() {
    add(content, head('🧩 Game tools', 'Per-game staff tools, like Word Bomb\'s dictionary.'));
    const games = (boot && boot.games.filter((g) => g.staffTools)) || [];
    if (!games.length) content.append(h('div.empty', 'No game tools installed.'));
    for (const g of games) {
      const slot = h('div');
      content.append(h('div.card.card-pad', { style: { marginBottom: '16px' } }, h('h3', { style: { marginBottom: '12px' } }, `${g.icon} ${g.name}`), slot));
      import(g.staffTools).then((m) => m.default.mount(slot, {
        command: (cmd, params, opts) => staff.command(g.id, cmd, params, opts),
        ui: { h, clear, toast, ask, confirm },
      })).catch((err) => { slot.textContent = `Could not load tools: ${err.message}`; });
    }
  }

  // ------------------------------------------------------- settings
  function settings() {
    // Rendered once (not live) so typing isn't wiped by refreshes.
    const root = h('div');
    add(content, head('⚙️ Settings', 'Sign-in, staff access, and data.'), root);
    {
      // the season (server/core/Season.js): winter's colours, decorations, music, and in Run from Verity snow, presents
      // and the Christmas hat. Everyone connected follows at once; a round already going keeps what it started with.
      const box = h('div');
      const show = () => {
        const on = Boolean(store.state.season && store.state.season.id);
        clear(box);
        add(box,
          h('p', on ? '🎄 On: red, green and white everywhere, decorations, Christmas music, and in Run from Verity snow on every level, presents to find and the 🎅 Christmas hat in Upgrade Development.' : '⚪ Off: the site and the games as they always are.'),
          h(`button.btn.btn-sm${on ? '' : '.btn-primary'}`, {
            onclick: async () => {
              const r = await staff.settings('season', { on: !on, id: 'winter' });
              if (r.ok && r.season) store.set({ season: r.season });
            },
          }, on ? 'Turn the winter season off' : 'Turn the winter season on'));
      };
      cleanups.push(store.on('season', show));
      add(root, h('div.card.card-pad', { style: { marginBottom: '16px' } },
        h('h3', '❄️ Winter season'),
        h('p.hint', 'For everyone, straight away (no refresh). A round already going keeps what it started with; the next round follows. Off, nobody loses anything: hats bought stay theirs and come back when it\'s on again.'),
        box));
      show();
    }
    {
      // 🧗 Run from Verity parkour practice (server/core/Parkour.js): open or closed, its money limits (all off to
      // start: blank is no limit), the knock-off reward, and resetting its leaderboard
      const box = h('div');
      const FIELDS = [['dayMoney', 'Money a day ($)'], ['runMoney', 'Money a run ($)'], ['dayJumps', 'Paid jumps a day'], ['runJumps', 'Paid jumps a run'], ['knockPay', 'Knock-off reward ($)'], ['knockDay', 'Paid knock-offs a day']];
      const show = async (r0 = null) => {
        const r = r0 && r0.ok ? r0 : await staff.settings('parkour', { op: 'get' });
        const P = r && r.parkour;
        clear(box);
        if (!P) { add(box, h('p.muted', 'Not running on this server.')); return; }
        const inputs = {};
        add(box,
          h('p', P.open ? `✅ Open · ${P.live} playing now` : '⛔ Closed: nobody can practise (the buttons say so).'),
          h(`button.btn.btn-sm${P.open ? '' : '.btn-primary'}`, { onclick: async () => show(await staff.settings('parkour', { op: 'open', on: !P.open })) }, P.open ? 'Close parkour practice' : 'Open parkour practice'),
          h('div.settings-form', { style: { marginTop: '12px' } }, FIELDS.map(([k, label]) => {
            inputs[k] = h('input.input', { type: 'number', min: 0, placeholder: k === 'knockPay' ? '0' : 'no limit', value: P.limits[k] == null ? '' : P.limits[k] });
            return h('div.setting', h('label.label', label), inputs[k]);
          })),
          h('div.row', { style: { gap: '8px', marginTop: '8px' } },
            h('button.btn.btn-sm.btn-primary', { onclick: async () => show(await staff.settings('parkour', { op: 'set', limits: Object.fromEntries(FIELDS.map(([k]) => [k, inputs[k].value.trim()])) })) }, 'Save limits'),
            h('button.btn.btn-sm.btn-danger', {
              onclick: async () => { if (await confirm('Reset the parkour leaderboard?', 'Everyone\'s best goes (a backup is saved to data/ first).', 'Reset')) show(await staff.settings('parkour', { op: 'resetBoard' })); },
            }, 'Reset leaderboard')),
          P.board.length ? h('p.hint', `Top: ${P.board.slice(0, 5).map((b) => `${b.name} ${b.score}`).join(' · ')}`) : h('p.hint', 'No scores yet.'));
      };
      add(root, h('div.card.card-pad', { style: { marginBottom: '16px' } },
        h('h3', '🧗 Parkour practice (Run from Verity)'),
        h('p.hint', '$1 a jump, +$1 every 10 jumps; $10 for knocking someone off. Blank boxes are no limit (all off to start). Days go by this server\'s clock.'),
        box));
      show();
    }
    {
      // the internet link (ngrok): for people whose devices can't reach this computer over the Wi-Fi
      const box = h('div');
      const show = async () => {
        const r = await staff.settings('tunnelStatus', {}, { quiet: true });
        const t = (r && r.tunnel) || { state: 'off' };
        clear(box);
        add(box,
          t.state === 'on' && h('p', '✅ On: ', h('a', { href: t.url, target: '_blank', rel: 'noopener' }, t.url), ' (also in every room\'s 📨 Invite dialog)'),
          t.state === 'starting' && h('p', '⏳ Starting…'),
          t.state === 'error' && h('p', '⚠️ ', t.error),
          t.state === 'off' && h('p.muted', 'Off.'),
          h('button.btn.btn-sm', { onclick: async () => { await staff.settings('tunnel', { on: t.state !== 'on' && t.state !== 'starting' }); setTimeout(show, 600); setTimeout(show, 4000); } },
            t.state === 'on' || t.state === 'starting' ? 'Turn it off' : 'Start the internet link'));
      };
      add(root, h('div.card.card-pad', { style: { marginBottom: '16px' } },
        h('h3', '🌍 Internet link'),
        h('p.hint', 'For people who can\'t reach this computer over the Wi-Fi (a guest network, a VPN, a web filter, phone data): an https link through ngrok that works from anywhere. Anyone with it can join while it\'s on. Needs ngrok set up once: see the README.'),
        box));
      show();
    }
    {
      const a = boot.auth;
      const emailInput = h('input.input', { placeholder: 'coworker@company.com', type: 'email' });
      const keyBox = h('div');
      add(root,
        h('div.card.card-pad',
          h('h3', '🔐 Google sign-in'),
          a.googleClientId
            ? h('p', '✅ Enabled', a.allowedDomain && ` — only @${a.allowedDomain} accounts`, '.')
            : h('p.muted', '⚪ Off. Add your OAuth client ID as "googleClientId" in data/config.json and restart. See README → Google sign-in.'),
          h('p.hint', `You are signed in with ${a.signedInWith === 'google' ? `Google (${a.email})` : 'the staff key'}.`)),
        h('div.card.card-pad', { style: { marginTop: '16px' } },
          h('h3', '🛡️ Staff accounts'),
          h('p.muted', 'Google accounts on this list get staff powers when they sign in.'),
          a.staffEmails.length ? a.staffEmails.map((s) => h('div.row.staff-list-row', h('span.grow', s.email),
            s.locked ? h('span.chip', 'from STAFF_EMAILS env') : h('button.btn.btn-sm.btn-danger', {
              onclick: async () => {
                if (await confirm(`Remove ${s.email}?`, 'They lose staff powers immediately.', 'Remove')) {
                  const r = await staff.settings('removeStaff', { email: s.email });
                  if (r.ok) reboot();
                }
              },
            }, 'Remove'))) : h('div.hint', 'No staff emails yet.'),
          h('div.row', { style: { marginTop: '10px' } }, emailInput, h('button.btn.btn-primary', {
            onclick: async () => {
              const r = await staff.settings('addStaff', { email: emailInput.value });
              if (r.ok) { toast('Staff added', 'success'); reboot(); }
            },
          }, 'Add staff'))),
        h('div.card.card-pad', { style: { marginTop: '16px' } },
          h('h3', '🔑 Staff key'),
          h('p.muted', 'Anyone with this key gets staff powers (no Google needed). Regenerating it signs out everyone using the old key — including you if you used it.'),
          keyBox,
          h('div.row',
            h('button.btn', {
              onclick: async () => {
                const r = await staff.settings('showKey');
                if (r.ok) showKey(keyBox, r.key);
              },
            }, '👁 Reveal key'),
            h('button.btn.btn-danger', {
              onclick: async () => {
                if (!(await confirm('Regenerate the staff key?', 'The old key stops working right away.', 'Regenerate'))) return;
                const r = await staff.settings('regenKey');
                if (r.ok) showKey(keyBox, r.key);
              },
            }, '♻️ Regenerate'))),
        h('div.card.card-pad', { style: { marginTop: '16px' } },
          h('h3', '🥷 Incognito'),
          h('label.setting.bool', { style: { marginTop: '10px' } }, h('span.label', 'Hide my 🛡️ STAFF badge from players'),
            h('span.switch', h('input', {
              type: 'checkbox', checked: boot.incognito,
              onchange: async (e) => {
                const r = await staff.settings('incognito', { value: e.target.checked });
                if (r.ok) boot.incognito = e.target.checked;
              },
            }), h('span.track')))),
        h('div.card.card-pad', { style: { marginTop: '16px' } },
          h('h3', '🗄️ Data'),
          h('div.row.wrap', { style: { marginTop: '10px' } },
            store.state.games.map((g) => h('button.btn.btn-danger', {
              onclick: async () => {
                if (await confirm(`Reset the ${g.name} leaderboard?`, 'A backup is saved to data/ first.', 'Reset')) staff.settings('resetLeaderboard', { gameId: g.id });
              },
            }, `🧹 Reset ${g.name} leaderboard`)),
            h('button.btn', { onclick: async () => { const r = await staff.settings('reloadConfig'); if (r.ok) reboot(); } }, '🔄 Reload config.json'))),
      );
    }
  }

  function showKey(box, key) {
    clear(box);
    box.append(h('div.row', { style: { margin: '10px 0' } },
      h('code.staff-key', key), h('button.btn.btn-sm', { onclick: () => { copyText(key); toast('Copied', 'success'); } }, 'Copy')));
  }

  // ------------------------------------------------------------- log
  function log() {
    add(content, head('📜 Audit log', 'Every staff action, newest first (also saved to data/staff-log.jsonl).'), live);
    liveRender = (root) => root.append(h('div.card.card-pad', logList(data.log)));
  }

  function logList(entries) {
    if (!entries.length) return h('div.hint', 'Nothing yet.');
    return h('div.staff-log', entries.map((e) => h('div.staff-log-row',
      h('span.muted', new Date(e.t).toLocaleTimeString()), h('b', e.by.replace(/ <.*>$/, '')), h('span', e.action))));
  }

  // ------------------------------------------------------------ boot
  async function reboot() {
    const b = await staff.bootstrap();
    if (!b.ok) {
      toast('Staff access required.', 'error');
      navigate('/');
      return;
    }
    boot = b;
    await refresh();
    renderTab();
  }

  renderNav();
  content.append(h('div.boot', { style: { minHeight: '300px' } }, h('div.boot-bomb', '🛡️'), 'Loading staff panel…'));
  staffMeta();
  reboot();

  return { el, destroy: () => cleanups.forEach((fn) => fn()) };
}
