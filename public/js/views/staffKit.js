// Shared building blocks for the staff panel and the in-room staff drawer.
import { h, toast, modal, menu, avatar, badges } from '../core/ui.js';
import { net, store } from '../core/net.js';
import { settingsForm } from '../core/settingsForm.js';

// --------------------------------------------------------------- api
async function call(event, data, { quiet = false } = {}) {
  const res = await net.request(event, data);
  if (!res.ok) toast(res.error || 'Failed', 'error', 4000);
  else if (!quiet && res.message) toast(res.message, 'success');
  return res;
}

export const staff = {
  call,
  bootstrap: () => call('staff:bootstrap', {}, { quiet: true }),
  overview: () => call('staff:overview', {}, { quiet: true }),
  room: (code, action, params) => call('staff:room', { code, action, params }),
  player: (playerId, action, params) => call('staff:player', { playerId, action, params }),
  fx: (target, fx) => call('staff:fx', { target, fx }),
  game: (code, actionId, params) => call('staff:gameAction', { code, actionId, params }),
  command: (gameId, cmd, params, opts) => call('staff:gameCommand', { gameId, cmd, params }, opts),
  settings: (action, params) => call('staff:settings', { action, params }),
  announce: (text, style) => call('staff:announce', { text, style }),
  account: (action, params, opts) => call('staff:account', { action, params }, opts),
};

/**
 * Set a new password for an account (staff type one, or leave it empty for a made-up one, shown here once: it's
 * never logged). Every browser signed in to it is signed out.
 */
export async function resetPassword(id, name) {
  const v = await ask(`🔑 New password for ${name}`, [
    { key: 'password', label: 'New password (empty: make one up)', placeholder: 'at least 6 characters' },
  ], { confirmLabel: 'Set password', note: 'They\'re signed out everywhere and sign in with the new one. Tell it to them in person.' });
  if (!v) return null;
  const res = await staff.account('reset', { id, password: v.password });
  if (res.ok && res.password) {
    modal({
      title: `🔑 ${name}'s new password`,
      body: h('div.form-grid', h('div.kbd.big-pass', res.password), h('p.hint', { style: { margin: 0 } }, 'Shown only now. Give it to them, and they can sign in with it.')),
      actions: [{ label: 'Done', class: 'btn-primary' }],
    });
  }
  return res;
}

export async function renameAccount(id, name) {
  const v = await ask(`Change ${name}'s username`, [{ key: 'name', label: 'New username', default: name }], { confirmLabel: 'Rename' });
  return v ? staff.account('rename', { id, name: v.name }) : null;
}

let metaPromise = null;
let metaNow = null; // (what it resolved to: for the menus, which can't wait)
/** Staff-only game metadata (cached). */
export function staffMeta() {
  if (!metaPromise) metaPromise = staff.bootstrap().then((r) => (r.ok ? (metaNow = r) : (metaPromise = null)));
  return metaPromise;
}

/** True while the user is interacting with a menu/modal — skip live re-renders then. */
export const busy = () => Boolean(document.querySelector('.menu, .modal-backdrop'));

// ------------------------------------------------------------ dialogs
/**
 * ask('Rename', [{ key, label, type: 'text'|'number'|'select'|'textarea'|'multi', options, default, placeholder }])
 * → Promise<values | null>   ('multi': pick any number of the options, in the order clicked → an array of values)
 */
export function ask(title, fields, { confirmLabel = 'Go', danger = false, note = null } = {}) {
  return new Promise((resolve) => {
    let done = false;
    const inputs = {};
    const body = h('div.form-grid', note && h('p.muted', { style: { margin: 0 } }, note), fields.map((f) => {
      let input;
      if (f.type === 'select') {
        input = h('select.select', f.options.map((o) => h('option', { value: o.value }, o.label)));
        if (f.default != null) input.value = f.default;
      } else if (f.type === 'multi') {
        // a button per option: click to pick (numbered in the order picked), again to drop it
        const order = (f.default || []).filter((v) => f.options.some((o) => o.value === v));
        const btns = f.options.map((o) => h('button.btn.btn-sm', { type: 'button', onclick: () => { const i = order.indexOf(o.value); if (i >= 0) order.splice(i, 1); else order.push(o.value); paint(); } }));
        const paint = () => btns.forEach((b, i) => {
          const n = order.indexOf(f.options[i].value);
          b.className = `btn btn-sm${n >= 0 ? ' btn-primary' : ' btn-ghost'}`;
          b.textContent = `${n >= 0 ? `${n + 1}. ` : ''}${f.options[i].label}`;
        });
        paint();
        input = h('div.row.wrap', { style: { gap: '6px' } }, btns);
        input.pickOrder = order;
      } else if (f.type === 'textarea') {
        input = h('textarea.input', { rows: 4, placeholder: f.placeholder || '' }, f.default ?? '');
      } else {
        input = h('input.input', {
          type: f.type === 'number' ? 'number' : 'text', value: f.default ?? '', placeholder: f.placeholder || '',
          min: f.min, max: f.max, step: f.step,
        });
        input.addEventListener('keydown', (e) => {
          if (e.key === 'Enter') input.closest('.modal').querySelector('.modal-actions .btn:last-child').click();
        });
      }
      inputs[f.key] = { input, f };
      return h('div', h('label.label', f.label), input);
    }));
    modal({
      title,
      body,
      onClose: () => { if (!done) resolve(null); },
      actions: [
        { label: 'Cancel', class: 'btn-ghost' },
        {
          label: confirmLabel, class: danger ? 'btn-danger' : 'btn-primary',
          onClick: () => {
            done = true;
            const values = {};
            for (const [k, { input, f }] of Object.entries(inputs)) values[k] = f.type === 'number' ? Number(input.value) : f.type === 'multi' ? input.pickOrder.slice() : input.value;
            resolve(values);
          },
        },
      ],
    });
  });
}

export function confirm(title, note, label = 'Do it') {
  return ask(title, [], { confirmLabel: label, danger: true, note }).then((v) => v !== null);
}

// ---------------------------------------------------------------- fx
export const FX = [
  { type: 'confetti', icon: '🎉', label: 'Confetti' },
  { type: 'boom', icon: '💥', label: 'Fake explosion' },
  { type: 'flip', icon: '🙃', label: 'Flip screen' },
  { type: 'spin', icon: '🌀', label: 'Spin' },
  { type: 'drunk', icon: '🥴', label: 'Drunk mode' },
  { type: 'rainbow', icon: '🌈', label: 'Rainbow' },
  { type: 'invert', icon: '🌗', label: 'Invert' },
  { type: 'tiny', icon: '🔍', label: 'Shrink' },
  { type: 'comic', icon: '🤡', label: 'Comic Sans' },
  { type: 'disco', icon: '🪩', label: 'Disco' },
  { type: 'earthquake', icon: '🫨', label: 'Earthquake' },
  { type: 'shake', icon: '📳', label: 'Shake' },
];
export const FX_SOUNDS = [
  { sound: 'airhorn', icon: '📯', label: 'Airhorn' },
  { sound: 'fart', icon: '💨', label: 'Whoopee' },
  { sound: 'drumroll', icon: '🥁', label: 'Drumroll' },
  { sound: 'boom', icon: '💣', label: 'Boom' },
  { sound: 'win', icon: '🏆', label: 'Fanfare' },
  { sound: 'lose', icon: '🎺', label: 'Sad trombone' },
];

/** Grid of troll buttons. `getTarget()` returns { kind: 'all'|'room'|'player', code?, playerId? }. */
export function fxGrid(getTarget, { compact = false } = {}) {
  const duration = h('input', { type: 'range', min: 3, max: 30, value: 10, 'aria-label': 'Effect duration' });
  const durLabel = h('span.muted', '10s');
  duration.oninput = () => { durLabel.textContent = `${duration.value}s`; };
  const fire = (fx) => {
    const target = getTarget();
    if (!target) return toast('Pick a target first.', 'warn');
    staff.fx(target, { ...fx, duration: Number(duration.value) });
  };
  const emoji = h('input.input.fx-emoji', { value: '🦆', maxlength: 4, 'aria-label': 'Emoji to rain' });
  const bannerText = h('input.input', { placeholder: 'Big banner message…', maxlength: 160 });
  const bannerStyle = h('select.select', { style: { width: 'auto' } },
    [['info', '📢 Info'], ['party', '🎉 Party'], ['alert', '🚨 Alert']].map(([v, l]) => h('option', { value: v }, l)));

  return h(`div.fx-panel${compact ? '.compact' : ''}`,
    h('div.fx-grid', FX.map((f) => h('button.fx-btn', { onclick: () => fire({ type: f.type }), title: f.label },
      h('span.fx-icon', f.icon), h('span', f.label)))),
    h('div.fx-grid.sounds', FX_SOUNDS.map((s) => h('button.fx-btn', { onclick: () => fire({ type: 'sound', sound: s.sound }), title: s.label },
      h('span.fx-icon', s.icon), h('span', s.label)))),
    h('div.row.wrap', { style: { marginTop: '10px' } },
      h('span.label', { style: { margin: 0 } }, 'Emoji rain'), emoji,
      h('button.btn.btn-sm', { onclick: () => fire({ type: 'emojiRain', emoji: emoji.value || '🦆' }) }, '🌧️ Make it rain'),
      h('div.grow'),
      h('span.label', { style: { margin: 0 } }, 'Duration'), duration, durLabel),
    h('div.row', { style: { marginTop: '10px' } }, bannerText, bannerStyle,
      h('button.btn.btn-sm', {
        onclick: () => {
          if (!bannerText.value.trim()) return toast('Type a message.', 'warn');
          fire({ type: 'banner', text: bannerText.value, style: bannerStyle.value });
        },
      }, 'Show banner')),
  );
}

// ----------------------------------------------------------- players
/** Menu of staff actions for one player. `room` is the room they're in (if any). */
export function playerMenu(anchor, player, room = null) {
  const id = player.id;
  const myRoom = store.state.room && store.state.room.code;
  const fx = (type, extra = {}) => staff.fx({ kind: 'player', playerId: id }, { type, duration: 10, ...extra });
  const items = [];
  if (myRoom && (!room || room.code !== myRoom) && !player.isBot) {
    items.push({ label: '🪄 Summon to my room', onClick: () => staff.player(id, 'summon', { code: myRoom }) });
  }
  if (!player.isBot) {
    items.push({
      label: '🪄 Summon to room…',
      onClick: async () => {
        const v = await ask(`Summon ${player.name}`, [{ key: 'code', label: 'Room code', placeholder: 'ABCD' }]);
        if (v) staff.player(id, 'summon', { code: v.code.toUpperCase() });
      },
    });
  }
  if (room) {
    items.push(
      {
        label: '✏️ Force rename',
        onClick: async () => {
          const v = await ask(`Rename ${player.name}`, [{ key: 'name', label: 'New name', default: player.name }]);
          if (v) staff.player(id, 'rename', v);
        },
      },
      {
        label: '🎭 Change avatar',
        onClick: async () => {
          const v = await ask(`New avatar for ${player.name}`, [{ key: 'avatar', label: 'Any emoji', default: '🤡' }]);
          if (v) staff.player(id, 'avatar', v);
        },
      },
      { label: '↩️ Restore their name/avatar', onClick: () => staff.player(id, 'unforce') },
    );
    if (!player.isBot) items.push({ label: '👑 Make host', onClick: () => staff.player(id, 'makeHost') });
  }
  // (a game's actions on one person mid-round, flagged playerMenu: Run from Verity's 'bring in')
  const gm = room && room.status === 'playing' && metaNow && metaNow.games.find((g) => g.id === room.gameId);
  if (gm) for (const a of gm.staffActions.filter((x) => x.playerMenu)) items.push({ label: `${a.icon} ${a.label.replace(/…$/, '')}`, onClick: () => staff.game(room.code, a.id, { playerId: id }) });
  if (!player.isBot) {
    items.push(
      { label: '🙃 Flip their screen', onClick: () => fx('flip') },
      { label: '🥴 Drunk mode', onClick: () => fx('drunk') },
      { label: '🤡 Comic Sans them', onClick: () => fx('comic', { duration: 30 }) },
      { label: '📯 Airhorn', onClick: () => fx('sound', { sound: 'airhorn' }) },
      { label: '🔇 Mute chat 5 min', onClick: () => staff.player(id, 'mute', { minutes: 5 }) },
      { label: '🔊 Unmute', onClick: () => staff.player(id, 'unmute') },
    );
  }
  if (player.account) items.push({ label: '🔑 New password…', onClick: () => resetPassword(id, player.account) });
  if (room) items.push({ label: '🏠 Send to lobby', onClick: () => staff.player(id, 'sendHome') });
  if (room) {
    items.push({
      label: player.isBot ? '🗑 Remove bot' : '🚫 Kick', danger: true,
      onClick: () => staff.player(id, 'kick'),
    });
  }
  if (!player.isBot && !player.staff) {
    items.push({
      label: '⛔ Ban…', danger: true,
      onClick: async () => {
        const v = await ask(`Ban ${player.name}`, [
          { key: 'minutes', label: 'Duration', type: 'select', default: '10', options: [
            { value: '1', label: '1 minute (timeout)' }, { value: '10', label: '10 minutes' }, { value: '60', label: '1 hour' },
            { value: '1440', label: '1 day' }, { value: '0', label: 'Permanent' }] },
          { key: 'reason', label: 'Reason (shown to them)', placeholder: 'optional' },
        ], { confirmLabel: 'Ban', danger: true });
        if (v) staff.player(id, 'ban', { minutes: Number(v.minutes), reason: v.reason });
      },
    });
  }
  menu(anchor, items);
}

export function playerChip(p, room) {
  return h(`div.staff-player${p.connected === false ? '.offline' : ''}`,
    avatar(p, 'xs'), h('span.grow', p.name, badges(p), p.isBot && h('span.tag', ' BOT')),
    h('button.btn.btn-sm.btn-ghost', {
      'aria-label': `Staff actions for ${p.name}`,
      onclick: (e) => { e.stopPropagation(); playerMenu(e.currentTarget, p, room); },
    }, '⋯'));
}

// ---------------------------------------------------------- settings
/** The room's game settings with all limits removed. Changes apply instantly, even mid-round. */
export function staffSettings(room, { idPrefix = 'staffset' } = {}) {
  const meta = store.game(room.gameId);
  if (!meta) return h('div.hint', 'Unknown game.');
  const form = settingsForm(meta.settings, room.settings, {
    editable: true,
    unbounded: true,
    idPrefix,
    onChange: (key, value) => staff.room(room.code, 'settings', { settings: { [key]: value } }),
  });
  return h('div.staff-settings',
    h('div.hint', { style: { marginBottom: '10px' } },
      '🛡️ No limits: type any number (e.g. a 0.1s fuse, 50 hearts). ',
      room.status === 'playing' ? 'Changes hit the current round immediately.' : 'Applies to the next round.'),
    form.el);
}

export function openStaffSettings(room) {
  modal({
    title: `⚙️ ${room.name} settings`,
    body: staffSettings(room, { idPrefix: 'modalset' }),
    actions: [{ label: 'Done', class: 'btn-primary' }],
  });
}

/** "Bot mode" for yourself — the server plays your turns. */
export function autopilotControl(current) {
  const sel = h('select.select', { 'aria-label': 'Autopilot level' },
    [['', 'Off — I\'ll play myself'], ['easy', '🐢 Easy bot'], ['normal', '🤖 Normal bot'], ['hard', '🦾 Hard bot'], ['godlike', '⚡ Godlike (instant)'], ['hacker', '💻 Hacker (instant, longest word)']]
      .map(([v, l]) => h('option', { value: v }, l)));
  sel.value = current || '';
  sel.onchange = async () => {
    const r = await staff.settings('autopilot', { level: sel.value || null });
    if (r.ok) store.set({ autopilot: r.level || null });
  };
  return h('div.autopilot-row', h('label.label', { style: { margin: 0 } }, '🤖 Autopilot (plays your turns)'), sel);
}

// -------------------------------------------------------------- rooms
/** Staff-only chip by a room's name while Absolute holds everyone there (only staff ever see it). */
export function holdChip(hold) {
  return h('span.chip.warn', { title: `Absolute: ${hold.by} is keeping everyone in this room (only staff can see this, and staff can still leave).` }, '🧲 Absolute');
}

/** room.absolute / hold: { by } while Absolute holds everyone there (staff overview / the in-room drawer). */
export function roomControls(room, { inRoom = false, hold = null } = {}) {
  const held = hold || room.absolute;
  const r = (action, params) => staff.room(room.code, action, params);
  const btn = (label, fn, cls = '') => h(`button.btn.btn-sm${cls}`, { onclick: fn }, label);
  return h('div.staff-controls',
    !inRoom && btn('🚪 Force join', () => { location.pathname !== `/room/${room.code}` && history.pushState({}, '', `/room/${room.code}`); dispatchEvent(new PopStateEvent('popstate')); }, '.btn-go'),
    inRoom && btn('👑 Take host', () => r('takeHost')),
    room.status === 'playing'
      ? btn('⏹ End round', () => r('forceEnd'))
      : btn('▶ Force start', () => r('forceStart')),
    btn(room.locked ? '🔓 Unlock' : '🔒 Lock', () => r(room.locked ? 'unlock' : 'lock')),
    // no rewards this round (by hand only; silent: the players aren't told). The overview knows if it's on; in the room
    // (the players' snapshot doesn't carry it, on purpose) it's a menu of both
    room.status === 'playing' && ('tampered' in room
      ? btn(room.tampered ? '💰 Rewards back on' : '🚫 No rewards', () => r('noRewards', { value: !room.tampered }))
      : btn('🚫 Rewards…', (e) => menu(e.currentTarget, [
        { label: '🚫 No rewards this round (silent)', onClick: () => r('noRewards', { value: true }) },
        { label: '💰 Rewards back on', onClick: () => r('noRewards', { value: false }) },
      ]))),
    btn(room.isPublic ? '🙈 Make private' : '🌐 Make public', () => r('setPublic', { value: !room.isPublic })),
    btn('🤖 Add bot', (e) => menu(e.currentTarget, [
      ...['easy', 'normal', 'hard'].map((d) => ({ label: `🤖 ${d} bot`, onClick: () => r('addBot', { difficulty: d }) })),
      { label: '💻 Hacker bot (instant, longest word)', onClick: () => r('addBot', { difficulty: 'hacker' }) },
    ])),
    btn('📢 Say…', async () => {
      const v = await ask(`Announce in ${room.name}`, [{ key: 'text', label: 'Message', placeholder: 'Shows in chat as a staff announcement' }]);
      if (v) r('say', v);
    }),
    btn('⚙️ Settings (no limits)', () => openStaffSettings(room)),
    btn('✏️ Rename', async () => {
      const v = await ask('Rename room', [{ key: 'name', label: 'Room name', default: room.name }]);
      if (v) r('rename', v);
    }),
    btn('👥 Max players', async () => {
      const v = await ask('Max players', [{ key: 'value', label: 'Max (up to 64)', type: 'number', default: room.maxPlayers, min: 1, max: 64 }]);
      if (v) r('setMax', v);
    }),
    // Absolute: hold everyone on the site in this room (turned on from inside it; staff aren't held)
    held
      ? btn('🧲 Absolute off', () => r('absolute', { on: false }), '.btn-go')
      : inRoom && btn('🧲 Absolute', async () => {
        if (await confirm('Turn on Absolute?', `Everyone on the site (and anyone who opens it) is pulled into "${room.name}" and can't leave until you turn it off. It also ends if this room closes or you leave it.`, 'Absolute')) r('absolute', { on: true });
      }),
    btn('📣 Summon everyone here', async () => {
      if (await confirm('Summon everyone?', `Every online player gets pulled into "${room.name}".`, 'Summon')) r('summonEveryone');
    }),
    btn('💣 Close room', async () => {
      if (await confirm('Close this room?', 'Everyone inside is sent back to the home page.', 'Close room')) r('close');
    }, '.btn-danger'),
  );
}

/**
 * Buttons for a game's meta.staffActions, for a room that is mid-round (and, between rounds, the ones flagged
 * `lobby: true`, e.g. picking who plays a role next round).
 */
export function gameActions(room, gameMeta) {
  const wrap = h('div.staff-game-actions');
  if (!gameMeta || !gameMeta.staffActions.length) return wrap;
  const playing = room.status === 'playing';
  const actions = playing ? gameMeta.staffActions : gameMeta.staffActions.filter((a) => a.lobby);
  if (!playing) wrap.append(h('div.hint', `${gameMeta.icon} ${gameMeta.name}'s other staff actions appear here while a round is running.`));
  if (!actions.length) return wrap;
  const participants = room.players.filter((p) => (room.participantIds || []).includes(p.id));
  const spectators = room.players.filter((p) => !(room.participantIds || []).includes(p.id));
  const people = room.players.filter((p) => !p.isBot); // ('players': anyone in the room, for the next round)

  const run = async (action) => {
    const params = {};
    const fields = (action.params || []).map((p) => {
      if (p.type === 'player' || p.type === 'spectator') {
        const pool = p.type === 'player' ? participants : spectators;
        return { key: p.key, label: p.label, type: 'select', options: pool.map((x) => ({ value: x.id, label: `${x.avatar} ${x.name}` })), _empty: !pool.length };
      }
      if (p.type === 'out') { // (anyone in the room who isn't playing right now: the game says who (the staff panel's overview); without that list, everyone, and the game says no)
        const pool = Array.isArray(room.outIds) ? room.players.filter((x) => room.outIds.includes(x.id)) : room.players;
        return { key: p.key, label: p.label, type: 'select', options: pool.map((x) => ({ value: x.id, label: `${x.avatar} ${x.name}${x.isBot ? ' (bot)' : ''}${(room.participantIds || []).includes(x.id) ? '' : ' (watching)'}` })), _empty: !pool.length };
      }
      if (p.type === 'players') return { key: p.key, label: `${p.label} (click in order; none: back to the setting)`, type: 'multi', options: people.map((x) => ({ value: x.id, label: `${x.avatar} ${x.name}` })), _empty: !people.length };
      if (p.type === 'select') return { key: p.key, label: p.label, type: 'select', options: p.options, default: p.default };
      return { key: p.key, label: p.label, type: p.type === 'number' ? 'number' : 'text', default: p.default, placeholder: p.placeholder, min: p.min, max: p.max, step: p.step };
    });
    if (fields.some((f) => f._empty)) return toast('Nobody to pick for that.', 'warn');
    if (fields.length) {
      const v = await ask(`${action.icon} ${action.label}`, fields, { note: action.description || null });
      if (!v) return;
      Object.assign(params, v);
    }
    staff.game(room.code, action.id, params);
  };

  wrap.append(h('div.staff-action-grid', actions.map((a) =>
    h('button.btn.btn-sm.staff-action', { onclick: () => run(a), title: a.description || a.label }, h('span', a.icon), a.label))));
  if (playing) wrap.append(h('div.hint', '🤫 Rounds touched by staff actions are kept off the leaderboard.'));
  return wrap;
}

// ------------------------------------------------------------ helper computers (the staff panel's 🖥️ Computers tab)
/** Staff's switch for a room's helper computers (staffComputers.js). v: that room's view (server Helping.view). */
export function helpRoomControls(code, v) {
  return h('div.row.wrap', { style: { gap: '6px' } },
    h('button.btn.btn-sm', { onclick: () => staff.room(code, 'helpRoom', { on: !v.on }) }, v.on ? '⏸ Helpers off in this room' : '▶ Helpers on in this room'));
}

/**
 * Staff's controls for one computer: pick it for particular players (over automatic pairing: the supercomputer for
 * the slowest), prefer it, set how many it may carry, trust it across sides, stop its links, and (a trusted helper
 * tab) send it to another room. Only a computer whose player agreed can be picked: that's theirs to switch on.
 */
export function helperMenu(anchor, code, v, c) {
  const r = (action, params) => staff.room(code, action, { computer: c.id, ...params });
  const people = (v.people || []).filter((p) => p.id !== c.playerId);
  const picked = (v.picks || []).filter((p) => p.computer === c.id).map((p) => p.player);
  const pickPlayers = async (title, extra = []) => {
    const opts = people.length ? people : v.computers.filter((x) => !x.tab && x.playerId !== c.playerId).map((x) => ({ id: x.playerId, name: x.name, avatar: '🖥️' }));
    if (!opts.length && !extra.length) { toast('Nobody here for it to carry.', 'warn'); return null; }
    return ask(title, [...extra, { key: 'players', label: 'Players it carries (click in order; none: drop its picks)', type: 'multi', default: picked, options: opts.map((p) => ({ value: p.id, label: `${p.avatar || ''} ${p.name}` })) }],
      { confirmLabel: 'Pick', note: c.agreed ? 'This overrides automatic pairing for them (never across sides unless it\'s trusted).' : `${c.name} hasn't agreed to help: only they can switch that on.` });
  };
  const links = v.links.filter((l) => l.from === c.id && !l.ago);
  menu(anchor, [
    { label: '🎯 Pick for players…', onClick: async () => { const x = await pickPlayers(`🎯 ${c.name} carries…`); if (x) r('helpPick', { players: x.players }); } },
    { label: c.prefer ? '☆ Stop preferring it' : '⭐ Prefer this computer', onClick: () => r('helpPrefer', { value: !c.prefer }) },
    {
      label: `⚖️ Set its load… (now ${c.cap})`,
      onClick: async () => {
        const x = await ask(`⚖️ How many can ${c.name} carry?`, [{ key: 'value', label: 'Players (0–4; empty: as its power allows)', default: c.capSet ? String(c.cap) : '', placeholder: 'auto' }], { confirmLabel: 'Set' });
        if (x) r('helpLoad', { value: x.value === '' ? null : Number(x.value) });
      },
    },
    { label: c.trusted ? '🔓 Untrust (same side only)' : '🔐 Trust (may help across sides)', onClick: () => r('helpTrust', { value: !c.trusted }) },
    links.length && { label: `⏹ Stop its link${links.length === 1 ? '' : 's'} (${links.map((l) => l.toName).join(', ')})`, onClick: () => links.forEach((l) => staff.room(code, 'helpStop', { link: l.id })) },
    c.tab && c.trusted && {
      label: '🚚 Send to another room…',
      onClick: async () => {
        const x = await ask(`🚚 Send ${c.name} to another room`, [{ key: 'code', label: 'Room code', placeholder: 'ABCD' }, { key: 'players', label: 'Who it carries there: names, comma-separated (or pick them later with its ⋯ there)', placeholder: 'optional' }], { confirmLabel: 'Send' });
        if (x) staff.room(code, 'helpTab', { computer: c.id, code: x.code.toUpperCase(), players: x.players.split(',').map((s) => s.trim()).filter(Boolean) });
      },
    },
  ].filter(Boolean));
}
