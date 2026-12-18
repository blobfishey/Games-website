import { h, clear, avatar, toast } from '../../js/core/ui.js';
import { net, store } from '../../js/core/net.js';
import { sound } from '../../js/core/sound.js';
import { music } from '../../js/core/music.js';
import { advent, openAdvent } from '../../js/core/advent.js';
import { HomeView } from '../../js/views/home.js';
import { makePerson } from '../people.js';
import { since, stamp } from './shared.js';

const PI = Math.PI;
const FONT = 'Fredoka, Nunito, system-ui, sans-serif, "Noto Color Emoji"';
const WOOD = 0x6b3f24;
const WOOD_DARK = 0x4a2a18;
const RED = 0xb8182b;
const GOLD = 0xd9a441;
const CREAM = 0xf1e4c8;

function leaderboard(ctx) {
  const { room, batch, kit, stage } = ctx;
  let list = [];
  let index = 0;
  let due = 0;
  let asked = 0;
  const games = () => store.state.games.filter((g) => g.leaderboard !== false);
  const draw = (game, rows, note) => (g, w, height) => {
    g.fillStyle = '#14271d'; g.fillRect(0, 0, w, height);
    g.textBaseline = 'middle'; g.textAlign = 'center';
    g.fillStyle = '#ffd36b'; g.font = `700 62px ${FONT}`;
    g.fillText('🏆 Hall of fame', w / 2, 60);
    g.fillStyle = '#f7fff9'; g.font = `600 36px ${FONT}`;
    g.fillText(game ? `${game.icon} ${game.name}` : '', w / 2, 122);
    if (note) { g.fillStyle = '#bcd6c5'; g.fillText(note, w / 2, height / 2 + 40); return; }
    rows.slice(0, 7).forEach((r, i) => {
      const y = 190 + i * 52;
      g.fillStyle = i % 2 ? 'rgba(255,255,255,0.04)' : 'rgba(255,255,255,0.09)';
      g.fillRect(50, y - 24, w - 100, 48);
      g.textAlign = 'left'; g.fillStyle = '#ffd36b'; g.font = `700 32px ${FONT}`;
      g.fillText(i < 3 ? ['🥇', '🥈', '🥉'][i] : `${i + 1}`, 74, y + 2);
      g.fillStyle = r.color || '#f7fff9';
      g.fillText(r.name, 150, y + 2, w - 520);
      g.textAlign = 'right'; g.fillStyle = '#f7fff9';
      g.fillText(`${r.wins} win${r.wins === 1 ? '' : 's'}`, w - 250, y + 2);
      g.fillStyle = '#bcd6c5';
      g.fillText(`${r.played} played`, w - 74, y + 2);
    });
  };
  const tex = kit.texture(1024, 560, draw(null, [], 'Loading…'));
  const board = kit.panel(4.4, 2.4, tex);
  board.position.set(-1.2, 2.25, 7.96);
  board.rotation.y = PI;
  room.group.add(board);
  batch.box(4.66, 0.16, 0.14, GOLD, -1.2, 3.52, 7.95);
  batch.box(4.66, 0.16, 0.14, GOLD, -1.2, 0.98, 7.95);
  for (const x of [-3.45, 1.05]) batch.box(0.16, 2.7, 0.14, GOLD, x, 2.25, 7.95);
  batch.box(4.2, 0.08, 0.28, WOOD, -1.2, 0.82, 7.86);
  for (const [x, c] of [[-2.6, GOLD], [-1.2, 0xc8ced6], [0.2, 0xc07a3c]]) {
    batch.cyl(0.11, 0.05, 0.18, c, x, 1.02, 7.86);
    batch.cyl(0.03, 0.05, 0.06, c, x, 0.9, 7.86);
    for (const s of [-1, 1]) batch.torus(0.055, 0.014, c, x + s * 0.11, 1.05, 7.86);
  }

  async function show() {
    list = games();
    if (!list.length) return;
    const game = list[index % list.length];
    const mine = ++asked;
    const res = await net.request('leaderboard:get', { gameId: game.id });
    if (mine !== asked || stage.disposed) return;
    const rows = (res && res.ok && res.rows) || [];
    tex.userData.redraw(draw(game, rows, res && res.updateRequired ? '🔒 Update required' : rows.length ? '' : 'No games recorded yet. Be the first legend!'));
  }
  const first = games().findIndex((g) => g.id === 'runfromverity');
  index = Math.max(0, first);
  stage.onDispose(stage.engine.onUpdate((_dt, time) => {
    if (time < due) return;
    if (due) index++;
    due = time + 12;
    show();
  }));
  show();

  function open() {
    const tabs = h('div.lb-tabs');
    const table = h('div.table-wrap');
    let current = (games()[index % Math.max(1, games().length)] || {}).id;
    const load = async () => {
      clear(tabs);
      for (const g of games()) tabs.append(h(`button.tab${g.id === current ? '.on' : ''}`, { type: 'button', onclick: () => { current = g.id; load(); } }, `${g.icon} ${g.name}`));
      const game = store.game(current);
      if (!game) return;
      const res = await net.request('leaderboard:get', { gameId: current });
      if (current !== game.id) return;
      clear(table);
      if (res.updateRequired) { table.append(h('div.empty', 'Update required: leaderboards are off on this server.')); return; }
      if (!res.ok || !res.rows.length) { table.append(h('div.empty', 'No games recorded yet. Be the first legend!')); return; }
      table.append(h('table.lb',
        h('thead', h('tr', h('th', '#'), h('th', 'Player'), h('th.num', 'Wins'), h('th.num', 'Played'), h('th.num', 'Win %'), game.stats.map((s) => h('th.num', s.label)))),
        h('tbody', res.rows.map((r, i) => h('tr',
          h(`td.rank.rank-${i + 1}`, i < 3 ? ['🥇', '🥈', '🥉'][i] : i + 1),
          h('td', h('div.row', avatar(r, 'xs'), h('b', r.name))),
          h('td.num', h('b', r.wins)), h('td.num', r.played), h('td.num', `${r.winRate}%`),
          game.stats.map((s) => h('td.num', r.stats[s.key] ?? 0)))))));
    };
    load();
    stage.overlay.open({ title: '🏆 Hall of fame', body: h('div', tabs, table), wide: true });
  }
  room.spot({ x: -1.2, y: 1.6, z: 7.4, r: 2.6, label: 'Look at the leaderboard', use: open });
}

function wardrobe(ctx) {
  const { T, room, batch, kit, stage } = ctx;
  batch.box(1.9, 0.1, 0.85, WOOD_DARK, 5.6, 1.02, 7.45);
  batch.box(1.8, 0.98, 0.7, WOOD, 5.6, 0.49, 7.5);
  for (const x of [5.15, 6.05]) {
    batch.box(0.7, 0.6, 0.03, WOOD_DARK, x, 0.52, 7.13);
    batch.ball(0.03, GOLD, x, 0.62, 7.1);
  }
  batch.box(0.55, 0.05, 0.4, CREAM, 5.45, 1.1, 7.35, { ry: 0.15 });
  batch.box(0.02, 0.06, 0.4, 0x6a2c91, 5.45, 1.11, 7.35, { ry: 0.15 });
  batch.cyl(0.07, 0.09, 0.06, GOLD, 4.9, 1.1, 7.35);
  batch.ball(0.025, GOLD, 4.9, 1.16, 7.35);
  batch.cyl(0.02, 0.02, 0.35, GOLD, 6.25, 1.25, 7.55);
  batch.cone(0.16, 0.18, 0x2fbf71, 6.25, 1.5, 7.55, { seg: 12 });
  batch.ball(0.05, 0xfff2d0, 6.25, 1.42, 7.55, { lit: false });
  room.solid(4.65, 0, 7.02, 6.55, 1.07, 8);
  const sign = kit.panel(2.2, 0.66, kit.sign([{ text: '🧥 Wardrobe', size: 74 }, { text: 'and accounts', size: 40 }], { w: 640, h: 192 }), { clear: true });
  sign.position.set(5.6, 2.35, 7.95);
  sign.rotation.y = PI;
  room.group.add(sign);

  batch.box(0.62, 2.45, 1.7, WOOD, 8.68, 1.22, 5.75);
  batch.box(0.72, 0.12, 1.84, WOOD_DARK, 8.66, 2.5, 5.75);
  batch.box(0.04, 2.15, 0.74, WOOD_DARK, 8.36, 1.2, 5.34);
  batch.box(0.04, 2.15, 0.74, GOLD, 8.36, 1.2, 6.16);
  batch.box(0.02, 1.95, 0.6, 0xaecbe0, 8.335, 1.22, 6.16, { lit: false });
  batch.box(0.012, 1.5, 0.07, 0xe8f6ff, 8.32, 1.3, 6.04, { rx: 0.35, lit: false });
  for (const z of [5.62, 5.88]) batch.ball(0.04, GOLD, 8.33, 1.15, z);
  room.solid(8.3, 0, 4.85, 9, 2.6, 6.65);

  const at = { x: 7.45, z: 7.2 };
  batch.cyl(0.46, 0.52, 0.12, RED, at.x, 0.06, at.z, { seg: 18 });
  batch.torus(0.47, 0.02, GOLD, at.x, 0.12, at.z, { rx: PI / 2 });
  room.solid(at.x - 0.45, 0, at.z - 0.45, at.x + 0.45, 1.9, at.z + 0.45);
  const look = () => {
    const p = store.state.profile;
    const skins = (store.state.wallet && store.state.wallet.skins && store.state.wallet.skins.runfromverity) || {};
    return { name: 'You', color: p.color, elf: Boolean(skins.elf && skins.elf.on), crown: Boolean(skins.crown && skins.crown.on), shirt: Boolean(skins.flagshirt && skins.flagshirt.on), cap: Boolean(skins.magacap && skins.magacap.on), staff: false, who: p.name };
  };
  const you = makePerson(T, look());
  you.root.position.set(at.x, 0.12, at.z);
  you.root.rotation.y = 1.15;
  room.group.add(you.root);
  const redress = () => { you.set(look()); stage.light.adopt(you.root); };
  stage.onDispose(store.on('wallet', redress));
  stage.onDispose(store.on('profile', redress));
  stage.onDispose(stage.engine.onUpdate((dt) => you.update(dt, 0)));
  stage.onDispose(() => you.dispose());

  function open() {
    const parts = HomeView({ navigate: stage.navigate, reidentify: stage.reidentify, parts: true });
    const extras = h('div.card.card-pad.hub-wear');
    const paint = () => {
      const skins = (store.state.wallet && store.state.wallet.skins && store.state.wallet.skins.runfromverity) || {};
      clear(extras);
      extras.append(h('h3', '🎁 Holiday outfits'));
      for (const [item, label] of [['elf', '🧝 Elf outfit (when you hide)'], ['antlers', '🦌 Reindeer antlers (when you play Verity)'], ['crown', '👑 Cuck Crown (when you hide)'], ['flagshirt', '🇮🇱 Israel flag shirt (when you hide)'], ['magacap', '🧢 MAGA cap (when you hide)']]) {
        const have = skins[item];
        extras.append(h('div.row.hub-wear-row',
          h('span.grow', label),
          have
            ? h('button.btn.btn-sm' + (have.on ? '' : '.btn-go'), {
              type: 'button',
              onclick: async (e) => {
                e.currentTarget.disabled = true;
                const res = await net.request('wallet:gunsmith', { gameId: 'runfromverity', action: 'skin', gun: item, part: have.on ? 'off' : 'on' });
                if (res && res.wallet) store.set({ wallet: res.wallet });
                if (!res || !res.ok) toast((res && res.error) || 'Couldn\'t change that.', 'error');
                else sound.play('click');
                paint();
                redress();
              },
            }, have.on ? 'Take it off' : 'Put it on')
            : h('span.hint', item === 'crown' ? 'The top Cuckillion score wins it' : item === 'flagshirt' || item === 'magacap' ? 'Comes in a Developer\'s gift' : 'Found in the advent calendar')));
      }
    };
    paint();
    const off = store.on('wallet', paint);
    stage.overlay.open({
      title: '🧥 Wardrobe and account',
      body: h('div.hub-desk', parts.profileCard(true), extras),
      onClose: () => { off(); parts.destroy(); },
    });
  }
  room.spot({ x: 5.6, y: 1.1, z: 7.1, r: 1.9, label: 'Wardrobe and account desk', use: open });
  room.spot({ x: 8.3, y: 1.2, z: 5.75, r: 1.9, label: 'Open the wardrobe', use: open });
  room.spot({ x: at.x, y: 1.2, z: at.z, r: 1.6, label: 'Change your look', use: open });
}

export function jukebox(ctx) {
  const { T, room, batch, kit, stage } = ctx;
  const x = -8.55; const z = 6.2;
  ctx.glow({ at: [x + 0.9, 1.3, z], color: '#ff48c0', power: 0.6, range: 3.4 });
  ctx.glow({ at: [x + 0.8, 0.7, z - 0.5], power: 0.8, range: 3, group: 3 });
  ctx.halo(x + 0.45, 1.7, z, '#ff70d0', 0.45);
  batch.box(0.6, 1.25, 1.1, RED, x, 0.72, z);
  batch.cyl(0.55, 0.55, 0.6, RED, x, 1.34, z, { rz: PI / 2, seg: 24 });
  batch.box(0.7, 0.14, 1.2, WOOD_DARK, x, 0.07, z);
  batch.torus(0.46, 0.04, 0xffd36b, x + 0.31, 1.36, z, { ry: PI / 2, arc: PI, lit: false, seg: 24 });
  batch.torus(0.34, 0.03, 0x4ddc7c, x + 0.32, 1.36, z, { ry: PI / 2, arc: PI, lit: false, seg: 24 });
  for (const s of [-1, 1]) batch.box(0.02, 1.1, 0.07, 0xffd36b, x + 0.31, 0.78, z + s * 0.47, { lit: false });
  batch.box(0.02, 0.34, 0.66, 0xffe9b0, x + 0.31, 1.28, z, { lit: false });
  for (let i = 0; i < 6; i++) batch.box(0.03, 0.08, 0.08, CREAM, x + 0.32, 0.98, z - 0.3 + i * 0.12);
  for (let i = 0; i < 5; i++) batch.box(0.02, 0.05, 0.68, GOLD, x + 0.31, 0.35 + i * 0.11, z);
  room.solid(-9, 0, z - 0.62, x + 0.34, 2, z + 0.62);

  const note = kit.texture(64, 64, (g) => {
    g.font = `48px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#ffd36b';
    g.fillText('♫', 32, 34);
  });
  const notes = Array.from({ length: 4 }, () => {
    const s = new T.Sprite(new T.SpriteMaterial({ map: note, transparent: true, depthWrite: false }));
    s.scale.setScalar(0.22);
    room.group.add(s);
    return s;
  });
  const sync = stage.sync;
  const JUKE = 'lby.juke';
  const TELL = 3;
  let told = 0;
  let near = 1;
  const pick = (v) => {
    if (!Array.isArray(v)) return null;
    const idx = Math.floor(Number(v[0]));
    const t = Number(v[1]);
    if (!Number.isFinite(idx) || !Number.isFinite(t) || idx < 0 || idx > 64) return null;
    return { idx, t };
  };
  let latest = null;
  let applied = 0;
  let later = null;
  const cueNow = () => {
    later = null;
    applied = Date.now();
    if (latest) music.cue(latest.idx, Math.max(0, sync.now() - latest.t));
  };
  if (ctx.lobby) {
    stage.onDispose(sync.watch(JUKE, (v, from) => {
      latest = pick(v);
      if (!latest) { music.uncue(); music.duck('lobby-jukebox', null); return; }
      const wait = applied + 2000 - Date.now();
      if (wait <= 0) cueNow(); else if (!later) later = setTimeout(cueNow, wait);
      if (from && Date.now() - told > TELL * 1000) {
        told = Date.now();
        toast(`🎵 ${from.name || 'Someone'} changed the jukebox`, 'info', 2200);
      }
    }));
    stage.onDispose(() => { clearTimeout(later); music.uncue(); music.duck('lobby-jukebox', null); });
  }
  stage.onDispose(stage.engine.onUpdate((_dt, time) => {
    const on = ctx.lobby && Boolean(pick(sync.state(JUKE, null)));
    const away = Math.hypot(stage.player.x - x, stage.player.z - z);
    const want = on ? Math.max(0.35, Math.min(1, 1 - (away - 5) / 11 * 0.65)) : 1;
    if (Math.abs(want - near) > 0.03) { near = want; music.duck('lobby-jukebox', on ? { gain: want } : null); }
    const playing = on || (Boolean(music.playing) && !sound.muted);
    notes.forEach((s, i) => {
      s.visible = playing;
      const u = (time * 0.3 + i / 4) % 1;
      s.position.set(x + 0.4 + u * 0.3, 1.5 + u * 1.1, z + Math.sin(i * 2.2 + time) * 0.45);
      s.material.opacity = 1 - u;
    });
  }));

  let pressed = 0;
  function next() {
    if (!ctx.lobby) { if (!music.skip()) toast('Nothing is playing yet.', 'info'); return; }
    if (Date.now() - pressed < 2000) return;
    pressed = Date.now();
    const n = music.pieces.length;
    if (!n) { toast('Nothing is playing yet.', 'info'); return; }
    const known = pick(sync.state(JUKE, null));
    const here = music.index >= 0 ? music.index : known ? known.idx : -1;
    const idx = (here + 1) % n;
    music.cue(idx, 0);
    sync.set(JUKE, [idx, Math.round(sync.now() * 100) / 100], { ttl: 600 });
  }

  function open() {
    const name = h('b', music.now || music.playing || '—');
    const slider = h('input', { type: 'range', min: 0, max: 100, step: 5, value: Math.round(music.level * 100), 'aria-label': 'Music volume', 'data-autofocus': '1', oninput: () => music.setLevel(slider.value / 100) });
    const toggle = h('button.btn.btn-sm', { type: 'button', onclick: () => music.setLevel(music.level > 0 ? 0 : 0.45) });
    const muted = h('p.hint', 'Everything is muted: the 🔊 button turns sound back on.');
    const paint = () => {
      toggle.textContent = music.level > 0 ? 'Turn the music off' : 'Turn the music on';
      slider.value = Math.round(music.level * 100);
      muted.hidden = !sound.muted;
    };
    paint();
    const offs = [music.onLevel(paint), music.onPiece((n) => { name.textContent = n || '—'; }), sound.onMute(paint)];
    stage.overlay.open({
      title: '🎵 Jukebox',
      body: h('div.form-grid',
        h('div.row', h('span.grow', 'Now playing: ', name), h('button.btn.btn-sm.btn-go', { type: 'button', onclick: next }, '▶▶ Next')),
        slider, toggle, muted,
        h('p.hint', ctx.lobby ? 'Everyone in the lobby hears the same music. Their own volume still decides how loud, and it is a little quieter far from the jukebox.' : 'Just for you. Nobody else hears your jukebox.')),
      onClose: () => offs.forEach((off) => off()),
    });
  }
  room.spot({ x: x + 0.4, y: 1.1, z, r: 1.9, label: 'Use the jukebox', use: open });
}

export function calendar(ctx) {
  const { T, room, batch, kit, stage } = ctx;
  const x = -4.2; const z = -3.7;
  const draw = (g, w, height) => {
    const state = advent.state;
    g.fillStyle = '#111c42'; g.fillRect(0, 0, w, height);
    g.lineWidth = 12; g.strokeStyle = '#e9b65c'; g.strokeRect(6, 6, w - 12, height - 12);
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillStyle = '#fff6e6'; g.font = `700 36px ${FONT}`;
    g.fillText('🎄 Advent', w / 2, 46);
    const doors = (state && state.doors) || Array.from({ length: 12 }, (_v, i) => ({ n: i + 1, day: 14 + i, status: 'locked' }));
    doors.forEach((d, i) => {
      const px = 18 + (i % 3) * 78; const py = 82 + Math.floor(i / 3) * 66;
      g.fillStyle = d.status === 'opened' ? '#f1e4c8' : d.status === 'ready' ? '#c8102e' : i % 2 ? '#1e6b37' : '#7c1220';
      g.beginPath(); g.roundRect(px, py, 72, 56, 9); g.fill();
      if (d.status === 'ready') { g.lineWidth = 5; g.strokeStyle = '#ffd36b'; g.stroke(); }
      g.fillStyle = d.status === 'opened' ? '#7c1220' : '#fff6e6';
      g.font = `700 30px ${FONT}`;
      g.fillText(d.status === 'opened' ? '✓' : String(d.n), px + 36, py + 30);
    });
  };
  const tex = kit.texture(264, 360, draw);
  const face = kit.panel(0.66, 0.9, tex);
  face.position.set(x, 1.18, z + 0.04);
  face.rotation.x = -0.1;
  room.group.add(face);
  batch.box(0.74, 0.98, 0.05, WOOD, x, 1.18, z, { rx: -0.1 });
  for (const s of [-1, 1]) batch.box(0.05, 1.7, 0.05, WOOD_DARK, x + s * 0.3, 0.84, z - 0.04, { rz: s * 0.08, rx: -0.1 });
  batch.box(0.05, 1.6, 0.05, WOOD_DARK, x, 0.78, z - 0.32, { rx: 0.3 });
  batch.box(0.8, 0.05, 0.12, WOOD_DARK, x, 0.66, z + 0.06);
  room.solid(x - 0.42, 0, z - 0.4, x + 0.42, 1.7, z + 0.1);
  const star = new T.Mesh(new T.OctahedronGeometry(0.09), new T.MeshBasicMaterial({ color: 0xffd36b }));
  star.position.set(x, 1.86, z);
  room.group.add(star);

  const sync = stage.sync;
  const LOOK = 2.4;
  stage.onDispose(advent.on(() => tex.userData.redraw()));
  stage.onDispose(stage.engine.onUpdate((dt, time) => {
    const looked = since(sync, 'lby.advent', LOOK);
    const pulse = looked < 0 ? 0 : Math.sin(Math.min(1, looked / LOOK) * Math.PI);
    star.rotation.y += dt * (1.5 + pulse * 7);
    star.visible = pulse > 0.02 || Boolean(advent.state && advent.state.waiting);
    star.scale.setScalar(1 + pulse * 0.9);
    star.position.y = 1.86 + Math.sin(time * 2) * 0.05 + pulse * 0.12;
  }));
  advent.refresh().then(() => { if (!stage.disposed) tex.userData.redraw(); });

  function open() {
    stamp(sync, 'lby.advent', LOOK, 1.2);
    stage.controls.unlock();
    const p = face.getWorldPosition(new T.Vector3()).project(stage.engine.camera);
    openAdvent();
    const el = document.querySelector('.advent');
    if (!el) return;
    el.style.setProperty('--hub-x', `${Math.max(0, Math.min(100, (p.x + 1) * 50))}%`);
    el.style.setProperty('--hub-y', `${Math.max(0, Math.min(100, (1 - p.y) * 50))}%`);
    el.classList.add('from-hub');
    el.addEventListener('animationend', () => el.classList.remove('from-hub'), { once: true });
  }
  room.spot({
    x, y: 1.2, z: z + 0.2, r: 2,
    label: () => (advent.state && !advent.state.open ? 'Advent calendar (closed until December 14)' : 'Open the advent calendar'),
    use: open,
  });
}

export function buildStations(ctx) {
  leaderboard(ctx);
  wardrobe(ctx);
  jukebox(ctx);
  calendar(ctx);
}
