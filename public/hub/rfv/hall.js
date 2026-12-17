import { toast } from '../../js/core/ui.js';
import { sound } from '../../js/core/sound.js';
import { plankTexture, BULB_COLORS } from '../lobby/shell.js';
import { fireplace, sofas, steam, cat, tree } from '../lobby/decor.js';
import { buildWindows } from '../window.js';
import { jukebox, calendar } from '../lobby/stations.js';
import { C, PI, FONT, turned, finish, sign, floorPatch, rugDraw } from './build.js';

export const HALL = { west: -10, east: 10, north: -8, south: 8, height: 4.4 };
export const PRACTICE = { x: 6.5, z: 8, width: 1.6, height: 2.7 };

const TRIM = C.trim;

function fit(g, text, width) {
  if (g.measureText(text).width <= width) return text;
  let cut = text;
  while (cut.length > 1 && g.measureText(`${cut}…`).width > width) cut = cut.slice(0, -1);
  return `${cut.trimEnd()}…`;
}

sound.define('rvsip', (tone) => {
  [520, 420, 330].forEach((f, i) => tone({ freq: f, type: 'sine', dur: 0.09, gain: 0.12, delay: i * 0.11 }));
});

function shell(ctx) {
  const { T, room, kit, batch, stage, bulbs } = ctx;
  const { west, east, north, south, height } = HALL;
  const width = east - west;
  const depth = south - north;
  stage.engine.scene.background = new T.Color(0x0e0a09);
  stage.engine.scene.fog = new T.Fog(0x140e0c, 22, 64);
  room.group.add(new T.HemisphereLight(0xffeccf, 0x7a5238, 1.75));
  const sun = new T.DirectionalLight(0xfff0da, 0.7);
  sun.position.set(-4, 8, 6);
  room.group.add(sun);

  const floor = kit.panel(width, depth, plankTexture(kit, [width / 3, depth / 3]), { lit: true });
  floor.rotation.x = -PI / 2;
  floor.position.set(0, 0, 0);
  room.group.add(floor);
  room.solid(-60, -1, -60, 60, 0, 200);

  const wall = (x0, z0, x1, z1, y0 = 0, y1 = height) => {
    batch.box(x1 - x0, y1 - y0, z1 - z0, C.wall, (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
    room.solid(x0, y0, z0, x1, y1, z1);
  };
  const gap0 = PRACTICE.x - PRACTICE.width / 2;
  const gap1 = PRACTICE.x + PRACTICE.width / 2;
  wall(west - 0.3, north - 0.3, west, south + 0.3);
  wall(west, north - 0.3, east, north);
  wall(west, south, gap0, south + 0.3);
  wall(gap1, south, east, south + 0.3);
  wall(gap0, south, gap1, south + 0.3, PRACTICE.height, height);
  wall(east, north - 0.3, east + 0.3, -0.3);
  wall(east, 1.3, east + 0.3, south + 0.3);
  wall(east, -0.3, east + 0.3, 1.3, 2.6, height);

  batch.box(width, 0.2, depth, 0x7a5236, 0, height + 0.1, 0);
  room.solid(west, height, north, east, height + 0.3, south);
  for (const z of [-5.2, -1.8, 1.8, 5.4]) {
    batch.box(width, 0.26, 0.3, C.woodDark, 0, height - 0.13, z);
    for (const x of [-8, -4, 0, 4, 8]) batch.box(0.34, 0.1, 0.34, C.wood, x, height - 0.29, z);
    const spans = 6;
    for (let s = 0; s < spans; s++) {
      for (let i = 0; i < 8; i++) {
        const u = i / 8;
        const x = west + ((s + u) * width) / spans;
        const y = height - 0.34 - Math.sin(u * PI) * 0.22;
        bulbs.push([x, y, z + 0.17, BULB_COLORS[(i + s) % BULB_COLORS.length]]);
        if (i === 4) ctx.glow({ at: [x, y - 0.45, z + 0.2], color: BULB_COLORS[(s + Math.round(z + 6)) % 4], power: 0.32, range: 2.7, group: (s + Math.round(z + 6)) % 3 === 0 ? 3 : null });
        batch.box(width / spans / 8 + 0.02, 0.012, 0.012, 0x14261a, x + width / spans / 16, y + 0.035, z + 0.17, { rz: -Math.cos((u + 0.06) * PI) * 0.34 });
      }
    }
  }

  const run = (len, cx, cz, ry) => {
    const place = (u, y, off, w, h, d, color) => batch.box(w, h, d, color, cx + Math.cos(ry) * u + Math.sin(ry) * off, y, cz - Math.sin(ry) * u + Math.cos(ry) * off, { ry });
    place(0, 0.55, 0.03, len, 1.1, 0.06, C.wood);
    place(0, 1.13, 0.06, len, 0.09, 0.12, TRIM);
    place(0, 0.09, 0.07, len, 0.18, 0.08, C.woodDark);
    place(0, height - 0.45, 0.05, len, 0.08, 0.1, TRIM);
    const n = Math.floor(len / 0.9);
    for (let i = 0; i <= n; i++) {
      const u = -len / 2 + 0.2 + (i * (len - 0.4)) / Math.max(1, n);
      place(u, 0.6, 0.08, 0.06, 0.78, 0.04, C.woodDark);
      place(u, (height - 0.45 + 1.18) / 2, 0.012, 0.16, height - 0.45 - 1.18, 0.012, C.stripe);
    }
  };
  run(depth, west, 0, PI / 2);
  run(8 - 0.3, east, (north - 0.3) / 2, -PI / 2);
  run(south - 1.3, east, (south + 1.3) / 2, -PI / 2);
  run(width, 0, north, 0);
  run(gap0 - west, (west + gap0) / 2, south, PI);
  run(east - gap1, (east + gap1) / 2, south, PI);
}

function lounge(ctx) {
  floorPatch(ctx, 0, -5.1, 5.6, 4.6, rugDraw('#1d4a34', '#e9b65c', '#b8182b'), { lift: 0.012 });
  const sub = turned(ctx, 1, -0.5, 1);
  sub.hearth = [0, -7.3];
  fireplace(sub);
  const mugs = sofas(sub);
  steam(sub, mugs);
  cat(sub);
  finish(sub);

  const pane = { y: 2.375, z: HALL.south, ry: PI, w: 1.9, h: 1.75, style: 'cottage', cloth: [0x7d1520, 0xa31a2b, 0xc92838] };
  buildWindows(ctx, [
    { ...pane, x: -2.1, bars: 'six', things: [['soldier', -0.6], ['canes', 0.58]], view: [6.6, -9, 0] },
    { ...pane, x: 2.1, bars: 'cross', things: [['candle', 0.6], ['pine', -0.62]], view: [0.4, -0.16, 0.36] },
  ]);
  for (const x of [-2.1, 2.1]) {
    ctx.glow({ at: [x, 2.3, 7.0], color: '#3f72ff', power: 1.35, range: 3.6 });
    ctx.glow({ at: [x, 0.3, 5.8], color: '#4a7cff', power: 0.6, range: 3 });
  }

  const spruce = turned(ctx, 0, -1.2, -1.6);
  floorPatch(ctx, -7.8, -6.0, 4.1, 3.9, rugDraw('#7c1220', '#f1e4c8', '#e9b65c'), { lift: 0.014 });
  tree(spruce);
  finish(spruce);

  const advent = turned(ctx, 0, -1.1, -3.45);
  calendar(advent);
  finish(advent);
  sign(ctx, [{ text: '🎄 Advent', size: 64 }], { x: -5.3, y: 2.35, z: -7.96, w: 1.2, h: 0.38, px: 380, py: 120, bg: '#1d5c38' });

  const music = turned(ctx, 2, 1.0, 12.6);
  jukebox(music);
  finish(music);
}

function door(ctx, x, color, z = HALL.south, frame = ctx.batch) {
  const { batch } = ctx;
  for (const s of [-1, 1]) frame.box(0.16, 2.72, 0.2, C.wood, x + s * 0.86, 1.36, z - 0.08);
  frame.box(1.9, 0.18, 0.2, C.wood, x, 2.76, z - 0.08);
  batch.box(1.58, 2.64, 0.1, color, x, 1.32, z - 0.02);
  for (const [y, hh] of [[0.68, 0.8], [1.88, 0.98]]) {
    for (const dy of [-hh / 2, hh / 2]) batch.box(1.1, 0.05, 0.04, C.gold, x, y + dy, z - 0.09);
    for (const dx of [-0.53, 0.53]) batch.box(0.05, hh, 0.04, C.gold, x + dx, y, z - 0.09);
  }
  batch.ball(0.07, C.gold, x - 0.6, 1.2, z - 0.13);
}

function exits(ctx) {
  const { T, room, batch, kit, act } = ctx;
  ctx.glow({ at: [0, 2.8, 7.2], color: '#4be08e', power: 0.5, range: 3 });
  ctx.glow({ at: [PRACTICE.x, 2.8, 7.1], color: '#4a8cff', power: 0.7, range: 3 });
  ctx.glow({ at: [-6.5, 3.1, 7.2], color: '#ffd9a0', power: 0.55, range: 3 });
  door(ctx, 0, 0x2a6b45);
  batch.torus(0.26, 0.07, 0x22703c, 0, 1.9, 7.86);
  batch.ball(0.06, C.red, 0, 1.62, 7.84);
  sign(ctx, [{ text: '🚪 Main lobby', size: 70 }], { x: 0, y: 3.18, z: 7.95, ry: PI, w: 1.9, h: 0.54, px: 512, py: 150, bg: '#1d5c38' });
  const mat = floorPatch(ctx, 0, 7.25, 1.7, 1.0, (g, w, h) => {
    g.fillStyle = '#6b3f24'; g.fillRect(0, 0, w, h);
    g.strokeStyle = '#e9b65c'; g.lineWidth = 10; g.strokeRect(10, 10, w - 20, h - 20);
    g.fillStyle = '#fff6e6'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `700 46px ${FONT}`;
    g.fillText('Stay warm!', w / 2, h / 2);
  }, { lift: 0.018 });
  mat.rotation.z = PI;
  room.spot({ x: 0, y: 1.2, z: 7.6, r: 1.6, label: 'Leave the room (back to the main lobby)', use: act.leave });

  const leaf = new T.Group();
  room.group.add(leaf);
  const sub = { ...ctx, batch: kit.batch() };
  door(sub, PRACTICE.x, 0x2b4a7a, HALL.south, batch);
  sub.batch.box(0.6, 0.6, 0.03, C.snow, PRACTICE.x, 1.88, 7.9);
  sub.batch.torus(0.19, 0.035, C.red, PRACTICE.x, 1.88, 7.87);
  sub.batch.torus(0.09, 0.03, C.red, PRACTICE.x, 1.88, 7.87);
  sub.batch.build(leaf);
  const unblock = room.solid(PRACTICE.x - PRACTICE.width / 2, 0, HALL.south - 0.14, PRACTICE.x + PRACTICE.width / 2, PRACTICE.height, HALL.south + 0.3);
  sign(ctx, [{ text: '🧗 Practice', size: 76 }], { x: PRACTICE.x, y: 3.2, z: 7.95, ry: PI, w: 1.9, h: 0.54, px: 512, py: 150, bg: '#2b4a7a' });
  let custom = null;
  room.spot({
    x: PRACTICE.x, y: 1.2, z: 7.6, r: 1.7,
    when: () => !ctx.practiceDoor.walkIn,
    label: () => (custom ? custom.label : 'Practice (parkour)'),
    use: (stage) => (custom ? custom.use(stage) : act.practice()),
  });
  ctx.practiceDoor = {
    ...PRACTICE,
    leaf,
    unblock,
    handle(label, use) { custom = { label, use }; },
  };
}

function board(ctx) {
  const { room, batch, kit, act } = ctx;
  const x = -6.5;
  const tex = kit.texture(1024, 704, () => {});
  const face = kit.panel(2.72, 1.87, tex);
  face.position.set(x, 2.15, 7.9);
  face.rotation.y = PI;
  room.group.add(face);
  batch.box(2.94, 0.11, 0.14, C.wood, x, 3.14, 7.93);
  batch.box(2.94, 0.11, 0.18, C.wood, x, 1.16, 7.91);
  for (const s of [-1, 1]) batch.box(0.11, 2.08, 0.14, C.wood, x + s * 1.42, 2.15, 7.93);
  for (const s of [-1, 1]) batch.ball(0.09, C.red, x + s * 1.36, 3.14, 7.82);
  let key = '';
  ctx.watch((state) => {
    const rows = ctx.settingRows();
    const url = ctx.inviteUrl();
    const players = state.players.map((p) => [p.name, p.id === state.hostId, p.isBot, p.connected]);
    const next = JSON.stringify([state.code, state.name, url, players, state.maxPlayers, rows]);
    if (next === key) return;
    key = next;
    tex.userData.redraw((g, w, h) => {
      g.fillStyle = '#1d2b25'; g.fillRect(0, 0, w, h);
      g.textBaseline = 'middle'; g.textAlign = 'center';
      g.fillStyle = '#ffd36b'; g.font = `700 60px ${FONT}`;
      g.fillText(state.name, w / 2, 52, w - 60);
      g.fillStyle = '#fff6e6'; g.font = `700 46px ${FONT}`;
      g.fillText(`Room code  ${state.code}`, w / 2, 118);
      g.fillStyle = '#bcd6c5'; g.font = `600 30px ${FONT}`;
      g.fillText(url.replace(/^https?:\/\//, ''), w / 2, 166, w - 60);
      g.strokeStyle = 'rgba(255,214,150,0.4)'; g.lineWidth = 3;
      g.beginPath(); g.moveTo(40, 196); g.lineTo(w - 40, 196); g.moveTo(350, 214); g.lineTo(350, h - 70); g.stroke();
      g.textAlign = 'left';
      g.fillStyle = '#ffd36b'; g.font = `700 34px ${FONT}`;
      g.fillText(`Players ${state.players.length}/${state.maxPlayers}`, 44, 232);
      g.fillText('Settings', 374, 232);
      g.font = `600 30px ${FONT}`;
      players.slice(0, 9).forEach(([name, host, bot, on], i) => {
        g.fillStyle = on || bot ? '#f7fff9' : '#8aa296';
        g.fillText(`${host ? '👑' : bot ? '🤖' : '🙂'} ${name}`, 44, 280 + i * 40, 290);
      });
      if (players.length > 9) { g.fillStyle = '#bcd6c5'; g.fillText(`+${players.length - 9} more`, 44, 280 + 9 * 40); }
      rows.slice(0, 9).forEach(([label, value], i) => {
        const y = 280 + i * 40;
        g.textAlign = 'left'; g.fillStyle = '#bcd6c5'; g.fillText(fit(g, label.replace(/\s*\(.*$/, ''), 320), 374, y);
        g.textAlign = 'right'; g.fillStyle = '#f7fff9'; g.fillText(fit(g, value.replace(/\s*\(.*$/, ''), 270), w - 40, y);
        g.textAlign = 'left';
      });
      g.textAlign = 'center'; g.fillStyle = '#ffd36b'; g.font = `600 28px ${FONT}`;
      g.fillText(rows.length > 9 ? 'Press E to see everything' : 'Press E to look closer', w / 2, h - 30);
    });
  });
  room.spot({ x, y: 1.6, z: 7.4, r: 2.1, label: 'Read the room board', use: act.board });

  const lx = -4.3;
  const lz = 7.3;
  batch.cyl(0.06, 0.08, 1.0, C.woodDark, lx, 0.5, lz);
  batch.cyl(0.26, 0.3, 0.07, C.woodDark, lx, 0.035, lz);
  batch.box(0.66, 0.06, 0.46, C.wood, lx, 1.04, lz, { rx: -0.35 });
  for (const s of [-1, 1]) batch.box(0.28, 0.035, 0.36, C.cream, lx + s * 0.15, 1.09, lz, { rx: -0.35, rz: s * 0.06 });
  sign(ctx, [{ text: '📖 How to play', size: 60 }], { x: lx, y: 1.55, z: 7.95, ry: PI, w: 1.1, h: 0.26, px: 440, py: 104 });
  room.solid(lx - 0.32, 0, lz - 0.28, lx + 0.32, 1.15, lz + 0.28);
  room.spot({ x: lx, y: 1.1, z: lz - 0.3, r: 1.3, label: 'How to play', use: act.howto });
}

function stockings(ctx) {
  const { room, batch, kit } = ctx;
  const z = -2.6;
  const tex = kit.texture(1024, 300, () => {});
  const face = kit.panel(3.2, 0.94, tex, { clear: true });
  face.position.set(9.88, 1.9, z);
  face.rotation.y = -PI / 2;
  room.group.add(face);
  batch.box(0.1, 0.09, 3.4, C.woodDark, 9.95, 2.4, z);
  for (let i = 0; i < 26; i++) batch.ball(0.08, i % 2 ? 0x1e6b37 : 0x2a8447, 9.9, 2.46 - Math.abs(Math.sin(i * PI / 6)) * 0.05, z - 1.62 + i * 0.13, { seg: 6, rings: 4 });
  let key = '';
  ctx.watch((state) => {
    const list = state.players.slice(0, 8).map((p) => [p.name, p.color]);
    const next = JSON.stringify(list);
    if (next === key) return;
    key = next;
    tex.userData.redraw((g, w) => {
      const step = w / 8;
      const from = (w - step * list.length) / 2;
      list.forEach(([name, color], i) => {
        const cx = from + step * i + step / 2;
        g.fillStyle = color;
        g.beginPath();
        g.moveTo(cx - 28, 30); g.lineTo(cx + 26, 30); g.lineTo(cx + 26, 140);
        g.quadraticCurveTo(cx + 24, 205, cx - 30, 204);
        g.quadraticCurveTo(cx - 62, 200, cx - 54, 166);
        g.quadraticCurveTo(cx - 48, 146, cx - 28, 138);
        g.closePath(); g.fill();
        g.fillStyle = '#f4fbff'; g.beginPath(); g.roundRect(cx - 34, 16, 66, 34, 14); g.fill();
        g.textAlign = 'center'; g.textBaseline = 'middle';
        g.fillStyle = 'rgba(20,12,8,0.8)'; g.beginPath(); g.roundRect(cx - step / 2 + 4, 224, step - 8, 46, 20); g.fill();
        g.fillStyle = '#fff6e6'; g.font = `700 24px ${FONT}`;
        g.fillText(name.length > 10 ? `${name.slice(0, 9)}…` : name, cx, 249, step - 16);
      });
    });
  });
  ctx.glow({ at: [9.3, 2.9, z], color: '#ff8060', power: 0.45, range: 2.8 });
  sign(ctx, [{ text: '🧦 Everyone\'s stockings', size: 54 }], { x: 9.96, y: 2.82, z, ry: -PI / 2, w: 1.8, h: 0.36, px: 560, py: 112 });
}

function treats(ctx) {
  const { T, room, batch, stage, uses } = ctx;
  const x = 9.45;
  const z = 3.7;
  batch.box(0.85, 1.0, 1.7, C.wood, x, 0.5, z);
  batch.box(1.0, 0.08, 1.85, C.woodDark, x - 0.03, 1.04, z);
  for (const dz of [-0.45, 0.45]) batch.box(0.03, 0.66, 0.7, C.woodDark, x - 0.44, 0.48, z + dz);
  batch.cyl(0.2, 0.23, 0.36, 0xb87333, x + 0.1, 1.26, z - 0.45, { seg: 16 });
  batch.cyl(0.21, 0.21, 0.05, C.woodDark, x + 0.1, 1.47, z - 0.45, { seg: 16 });
  batch.ball(0.04, C.gold, x + 0.1, 1.52, z - 0.45);
  batch.box(0.16, 0.05, 0.05, C.woodDark, x - 0.16, 1.2, z - 0.45);
  const mugs = [[x - 0.2, z + 0.02, C.red], [x - 0.15, z + 0.32, C.green], [x - 0.26, z + 0.62, C.cream]];
  for (const [mx, mz, color] of mugs) {
    batch.cyl(0.07, 0.06, 0.14, color, mx, 1.15, mz);
    batch.cyl(0.058, 0.058, 0.01, 0x4a2410, mx, 1.222, mz);
    batch.torus(0.042, 0.013, color, mx - 0.08, 1.15, mz);
    batch.box(0.032, 0.03, 0.032, C.snow, mx, 1.232, mz, { ry: 0.5 });
  }
  batch.cyl(0.11, 0.09, 0.24, 0xbfe4ff, x + 0.15, 1.2, z + 0.55);
  for (let i = 0; i < 4; i++) batch.torus(0.04, 0.012, C.red, x + 0.12 + (i % 2) * 0.06, 1.34, z + 0.5 + i * 0.03, { arc: PI, ry: i });
  room.solid(x - 0.55, 0, z - 0.95, 10, 1.1, z + 0.95);
  sign(ctx, [{ text: '☕ Hot cocoa', size: 64 }], { x: 9.96, y: 2.05, z, ry: -PI / 2, w: 1.3, h: 0.36, px: 420, py: 120 });

  const n = mugs.length * 6;
  const at = new Float32Array(n * 3);
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.BufferAttribute(at, 3));
  const points = new T.Points(geo, new T.PointsMaterial({ color: 0xffffff, size: 0.035, transparent: true, opacity: 0.35, depthWrite: false }));
  points.frustumCulled = false;
  room.group.add(points);
  stage.onDispose(stage.engine.onUpdate((_dt, time) => {
    for (let i = 0; i < n; i++) {
      const [mx, mz] = mugs[i % mugs.length];
      const u = (time * 0.35 + i / 6) % 1;
      at[i * 3] = mx + Math.sin(time * 2 + i) * 0.025 * u;
      at[i * 3 + 1] = 1.24 + u * 0.32;
      at[i * 3 + 2] = mz + Math.cos(time * 1.7 + i) * 0.025 * u;
    }
    geo.attributes.position.needsUpdate = true;
  }));
  let cup = 0;
  const lines = ['☕ Warm cocoa. You feel braver already.', '☕ Extra marshmallows this time.', '☕ Careful, it\'s hot!', '☕ Liquid courage, peppermint flavour.'];
  room.spot({ x: x - 0.4, y: 1.1, z, r: 1.6, label: 'Have some hot cocoa', use: () => { if (!stage.consume({ kind: 'cocoa', color: mugs[cup % mugs.length][2] })) return; sound.play('rvsip'); toast(lines[cup++ % lines.length], 'info', 2200); } });

  const gx = 3.9;
  const gz = 7.25;
  batch.cyl(0.55, 0.55, 0.07, C.woodLight, gx, 0.7, gz, { seg: 20 });
  batch.cyl(0.07, 0.09, 0.68, C.woodDark, gx, 0.34, gz);
  batch.cyl(0.3, 0.34, 0.05, C.woodDark, gx, 0.03, gz);
  batch.cyl(0.46, 0.46, 0.04, C.snow, gx, 0.755, gz, { seg: 20 });
  batch.box(0.42, 0.26, 0.3, 0xa9652d, gx, 0.9, gz);
  for (const s of [-1, 1]) batch.box(0.5, 0.03, 0.24, 0x8a4a22, gx, 1.11, gz + s * 0.1, { rx: s * 0.75 });
  for (const s of [-1, 1]) batch.box(0.52, 0.035, 0.03, C.snow, gx, 1.04, gz + s * 0.19);
  batch.box(0.52, 0.035, 0.035, C.snow, gx, 1.195, gz);
  batch.box(0.09, 0.15, 0.012, 0x5a2f18, gx, 0.85, gz - 0.152);
  for (const dx of [-0.14, 0.14]) batch.box(0.08, 0.08, 0.012, 0xffd36b, gx + dx, 0.92, gz - 0.152, { lit: false });
  for (let i = 0; i < 7; i++) batch.ball(0.028, [C.red, C.green, C.gold][i % 3], gx - 0.18 + i * 0.06, 1.215, gz);
  for (const dx of [-0.34, 0.34]) {
    batch.cyl(0.012, 0.012, 0.22, C.snow, gx + dx, 0.88, gz - 0.14);
    batch.torus(0.035, 0.012, C.red, gx + dx + 0.035, 0.99, gz - 0.14, { arc: PI });
  }
  room.solid(gx - 0.55, 0, gz - 0.55, gx + 0.55, 1.2, gz + 0.55);
  const candy = new T.Mesh(new T.SphereGeometry(0.2, 10, 8), new T.MeshBasicMaterial({ color: 0xffe2a0, transparent: true, opacity: 0, depthWrite: false }));
  candy.position.set(gx, 1.05, gz);
  candy.visible = false;
  room.group.add(candy);
  let twinkle = 0;
  const admire = uses.add('ginger', {
    x: gx, z: gz, range: 12,
    run: (i, remote) => { twinkle = 1; if (remote) sound.play('click'); },
  });
  stage.onDispose(stage.engine.onUpdate((dt) => {
    if (twinkle <= 0) { candy.visible = false; return; }
    twinkle = Math.max(0, twinkle - dt * 1.2);
    candy.visible = twinkle > 0;
    candy.material.opacity = 0.5 * Math.sin(twinkle * PI);
    candy.scale.setScalar(1 + (1 - twinkle) * 0.4);
  }));
  room.spot({ x: gx, y: 1, z: gz - 0.4, r: 1.3, label: 'Admire the gingerbread house', use: () => { sound.play('click'); admire(0); toast('🍪 It smells amazing. A tiny sign says: NO NIBBLING.', 'info', 2400); } });
}

export function buildHall(ctx) {
  shell(ctx);
  lounge(ctx);
  exits(ctx);
  board(ctx);
  stockings(ctx);
  treats(ctx);
}
