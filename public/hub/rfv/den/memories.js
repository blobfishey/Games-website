import { h } from '../../../js/core/ui.js';
import { sound } from '../../../js/core/sound.js';
import { makeVerity } from '../../../games/verity/engine/figures.js';
import { C, PI, FONT, sign } from '../build.js';

const LEVELS = [
  ['0', 'The Lobby', '🟨', '#d9b84a'],
  ['1', 'Habitable Zone', '🏭', '#8fb0bf'],
  ['2', 'Pipe Dreams', '🔧', '#e8803a'],
  ['3', 'Electrical Station', '⚡', '#f2c94c'],
  ['5', 'Terror Hotel', '🏨', '#c4483e'],
  ['B9', 'Military Complex', '🎖️', '#7d8b4a'],
  ['K3', 'The Larkmoor Annex', '🧪', '#5fb8c4'],
  ['37', 'The Poolrooms', '🛟', '#7fd3e3'],
  ['LG', 'The Abandoned Mall', '🛍️', '#e0a24a'],
  ['N1', 'The Night Subway', '🚇', '#5a72d6'],
];

function verity(ctx, x, y, z, yaw, scale, pitch = 0) {
  const v = makeVerity(ctx.T);
  v.ball.geometry.dispose();
  v.ball.geometry = new ctx.T.SphereGeometry(0.25, 36, 26);
  v.ball.castShadow = false;
  v.place(x, y, z, yaw, pitch);
  v.root.scale.setScalar(scale);
  ctx.room.group.add(v.root);
  return v;
}

export function drawFace(g, cx, cy, r, { tilt = 0 } = {}) {
  g.save();
  g.translate(cx, cy);
  g.rotate(tilt);
  const ball = g.createRadialGradient(-r * 0.35, -r * 0.4, r * 0.1, 0, 0, r);
  ball.addColorStop(0, '#ffe566'); ball.addColorStop(0.55, '#f2bf10'); ball.addColorStop(1, '#b98a00');
  g.fillStyle = ball; g.beginPath(); g.arc(0, 0, r, 0, PI * 2); g.fill();
  g.fillStyle = '#0d0a08';
  for (const s of [-1, 1]) { g.beginPath(); g.ellipse(s * 0.2 * r, -0.18 * r, 0.058 * r, 0.12 * r, 0, 0, PI * 2); g.fill(); }
  g.strokeStyle = '#0d0a08'; g.lineCap = 'round'; g.lineWidth = r * 0.052;
  const w = 0.72;
  const at = (x) => -(-0.45 + 0.38 * (x / w) * (x / w)) * r;
  g.beginPath();
  for (let i = 0; i <= 24; i++) { const x = -w + (i / 24) * w * 2; if (i) g.lineTo(x * r, at(x)); else g.moveTo(x * r, at(x)); }
  g.stroke();
  for (const s of [-1, 1]) { g.beginPath(); g.moveTo(s * (w + 0.02) * r, at(w) - 0.05 * r); g.lineTo(s * (w - 0.04) * r, at(w) + 0.05 * r); g.stroke(); }
  g.restore();
}

function map(g, w, height) {
  g.fillStyle = '#e8d6ac'; g.fillRect(0, 0, w, height);
  g.strokeStyle = 'rgba(120,80,30,0.25)'; g.lineWidth = 2;
  for (let x = 0; x <= w; x += 64) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, height); g.stroke(); }
  for (let y = 0; y <= height; y += 64) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); }
  g.strokeStyle = '#6b3f24'; g.lineWidth = 14; g.strokeRect(10, 10, w - 20, height - 20);
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillStyle = '#4a2410'; g.font = `700 46px ${FONT}`;
  g.fillText('THE WAY OUT (we think)', w / 2, 58);
  const at = LEVELS.map((_l, i) => [118 + (i % 5) * 197, 190 + Math.floor(i / 5) * 250 + (i % 2) * 70]);
  g.setLineDash([14, 12]); g.lineWidth = 6; g.strokeStyle = '#a8321f';
  g.beginPath();
  at.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
  g.stroke();
  g.setLineDash([]);
  LEVELS.forEach(([num, name, icon, color], i) => {
    const [x, y] = at[i];
    g.fillStyle = color; g.beginPath(); g.arc(x, y, 40, 0, PI * 2); g.fill();
    g.strokeStyle = '#4a2410'; g.lineWidth = 5; g.stroke();
    g.font = `40px ${FONT}`; g.fillStyle = '#000000'; g.fillText(icon, x, y + 2);
    g.fillStyle = '#4a2410'; g.font = `700 30px ${FONT}`;
    g.fillText(`Level ${num}`, x, y + 62);
    g.font = `600 24px ${FONT}`;
    g.fillText(name, x, y + 90, 188);
  });
  drawFace(g, w - 74, height - 74, 40, { tilt: 0.2 });
}

function planning(ctx) {
  const { T, room, batch, kit, stage } = ctx;
  const x = -3.0;
  const z = 4.5;
  batch.box(1.9, 0.1, 1.24, C.wood, x, 0.8, z);
  batch.box(1.98, 0.05, 1.32, C.woodDark, x, 0.735, z);
  for (const s of [-1, 1]) for (const t of [-1, 1]) batch.cyl(0.06, 0.08, 0.74, C.woodDark, x + s * 0.82, 0.37, z + t * 0.5);
  batch.box(1.6, 0.05, 0.06, C.woodDark, x, 0.24, z);
  room.solid(x - 0.98, 0, z - 0.66, x + 0.98, 0.95, z + 0.66);
  const sheet = kit.panel(1.72, 1.08, kit.texture(1024, 640, map), { lit: true });
  sheet.rotation.x = -PI / 2;
  sheet.position.set(x, 0.853, z);
  room.group.add(sheet);
  [[-0.6, -0.2, C.red], [-0.2, 0.12, C.red], [0.25, -0.1, 0x2fbf63], [0.55, 0.22, 0x3f8cff]].forEach(([dx, dz, color]) => {
    batch.cyl(0.006, 0.006, 0.09, C.steel, x + dx, 0.9, z + dz, { seg: 5 });
    batch.ball(0.025, color, x + dx, 0.95, z + dz, { seg: 8, rings: 6 });
  });
  batch.cyl(0.045, 0.045, 0.4, C.cream, x - 0.66, 0.89, z + 0.58, { rz: PI / 2, ry: 0.04 });
  batch.cyl(0.07, 0.07, 0.03, C.gold, x + 0.78, 0.87, z - 0.44);
  batch.cyl(0.025, 0.025, 0.16, C.cream, x + 0.78, 0.96, z - 0.44);
  batch.cone(0.022, 0.07, 0xffc24a, x + 0.78, 1.07, z - 0.44, { lit: false, seg: 6 });
  batch.torus(0.06, 0.011, C.steel, x + 0.62, 0.875, z + 0.56, { rx: PI / 2 });
  batch.box(0.14, 0.02, 0.025, C.woodDark, x + 0.74, 0.875, z + 0.58, { ry: -0.2 });
  verity(ctx, x - 0.74, 0.97, z - 0.4, -PI * 0.75, 0.46);
  for (const [sx, sz] of [[-1.35, 0.1], [1.35, -0.2]]) {
    batch.cyl(0.21, 0.19, 0.09, C.redDark, x + sx, 0.46, z + sz, { seg: 14 });
    batch.cyl(0.05, 0.14, 0.44, C.woodDark, x + sx, 0.22, z + sz);
    room.solid(x + sx - 0.21, 0, z + sz - 0.21, x + sx + 0.21, 0.5, z + sz + 0.21);
  }
  batch.box(0.012, 4.4 - 2.7, 0.012, 0x14100e, x, (4.4 + 2.7) / 2, z);
  batch.cone(0.34, 0.26, 0x2b4a7a, x, 2.62, z, { seg: 8 });
  batch.torus(0.33, 0.022, C.gold, x, 2.49, z, { rx: PI / 2, seg: 8 });
  batch.ball(0.085, 0xffd9a0, x, 2.47, z, { lit: false });
  ctx.glow({ at: [x, 1.9, z], color: '#ffc474', power: 0.85, range: 2.8 });
  ctx.halo(x, 2.45, z, '#ffd08a', 0.55);

  function open() {
    stage.controls.unlock();
    sound.play('click');
    stage.overlay.open({
      title: '🗺️ The escape map',
      body: h('div.form-grid',
        h('p.hint', 'Every level he has chased people through so far. Scribbled at the bottom: "He is always smiling. Keep moving."'),
        ...LEVELS.map(([num, name, icon]) => h('div.row', h('span', icon), h('b', `Level ${num}`), h('span.grow', name)))),
    });
  }
  room.spot({ x, y: 1, z, r: 1.9, label: 'Study the escape map', use: open });
}

function trophies(ctx) {
  const { T, room, batch, kit, stage, say } = ctx;
  const x = -9.68;
  const z = 6.8;
  batch.box(0.06, 2.3, 2.06, C.woodDark, -9.95, 1.15, z);
  batch.box(0.62, 0.62, 2.1, C.wood, x, 0.31, z);
  batch.box(0.66, 0.08, 2.18, C.woodDark, x, 2.32, z);
  batch.box(0.7, 0.06, 2.22, C.gold, x, 2.39, z);
  for (const s of [-1, 1]) batch.box(0.6, 1.66, 0.07, C.wood, x, 1.46, z + s * 1.02);
  batch.box(0.02, 1.64, 1.98, 0x4a1420, -9.91, 1.46, z);
  for (const y of [0.64, 1.46]) batch.box(0.54, 0.035, 1.98, C.woodLight, x, y, z);
  for (const dz of [-0.5, 0.5]) {
    batch.box(0.02, 0.4, 0.86, C.woodDark, -9.36, 0.3, z + dz);
    batch.ball(0.03, C.gold, -9.34, 0.34, z + dz * 0.2);
  }
  const cup = (cz, y, color, k) => {
    batch.box(0.16 * k, 0.07 * k, 0.16 * k, C.woodDark, x, y + 0.035 * k, cz);
    batch.cyl(0.025 * k, 0.045 * k, 0.1 * k, color, x, y + 0.12 * k, cz);
    batch.cyl(0.12 * k, 0.05 * k, 0.15 * k, color, x, y + 0.24 * k, cz, { seg: 14 });
    for (const s of [-1, 1]) batch.torus(0.055 * k, 0.012 * k, color, x, y + 0.25 * k, cz + s * 0.12 * k, { ry: PI / 2 });
  };
  cup(z - 0.66, 1.48, C.gold, 1.35);
  cup(z + 0.66, 1.48, 0xc9d2dc, 1.15);
  cup(z - 0.3, 0.66, 0xb5793f, 1.1);
  cup(z + 0.34, 0.66, C.gold, 0.9);
  for (const [cz, color] of [[z - 0.74, C.red], [z + 0.74, 0x2b4a7a]]) {
    batch.cyl(0.11, 0.11, 0.025, C.gold, x - 0.05, 0.86, cz, { rz: PI / 2, seg: 16 });
    for (const s of [-1, 1]) batch.box(0.015, 0.14, 0.045, color, x - 0.05, 0.97, cz + s * 0.035, { rx: s * 0.4 });
    batch.box(0.1, 0.13, 0.1, C.woodDark, x - 0.08, 0.72, cz);
  }
  batch.cyl(0.13, 0.15, 0.06, C.woodDark, x, 1.51, z + 0.22, { seg: 16 });
  verity(ctx, x + 0.02, 1.69, z + 0.22, -PI / 2, 0.62);
  batch.box(0.02, 0.05, 1.9, 0xfff2c8, -9.45, 2.24, z, { lit: false });
  room.solid(-10, 0, z - 1.1, -9.34, 2.42, z + 1.1);
  sign(ctx, [{ text: '🏆 Trophy case', size: 66 }], { x: -9.93, y: 2.75, z, ry: PI / 2, w: 1.6, h: 0.4, px: 460, py: 116 });
  ctx.glow({ at: [-9.1, 2.0, z], color: '#ffd36b', power: 0.8, range: 2.6 });
  ctx.halo(-9.42, 2.2, z, '#ffe0a0', 0.4);

  const glass = new T.MeshBasicMaterial({ color: 0xbfe4ff, transparent: true, opacity: 0.14, depthWrite: false });
  const doors = [-1, 1].map((s) => {
    const door = new T.Group();
    door.position.set(-9.37, 0, z + s * 0.99);
    const pane = new T.Mesh(new T.BoxGeometry(0.02, 1.62, 0.98), glass);
    pane.position.set(0, 1.46, -s * 0.49);
    const parts = kit.batch();
    for (const y of [0.67, 2.25]) parts.box(0.035, 0.05, 0.98, C.gold, 0, y, -s * 0.49);
    for (const zz of [0.02, 0.96]) parts.box(0.035, 1.62, 0.04, C.gold, 0, 1.46, -s * zz);
    parts.ball(0.028, C.gold, 0.04, 1.4, -s * 0.9);
    parts.build(door);
    door.add(pane);
    room.group.add(door);
    return { door, s };
  });
  const sync = stage.sync;
  const isOpen = () => typeof sync.state('den.case', null) === 'number';
  let mineOpen = false;
  let heard = false;
  stage.onDispose(sync.watch('den.case', (v, from) => {
    const now = typeof v === 'number';
    if (from && now !== heard && Math.hypot(stage.player.x + 9, stage.player.z - z) < 12) sound.play(now ? 'mggoal' : 'mgthunk');
    heard = now;
  }));
  room.spot({
    x: -8.85, y: 1.3, z, r: 1.6,
    label: () => (isOpen() ? 'Close the trophy case' : 'Open the trophy case'),
    use: () => {
      const open = !isOpen();
      mineOpen = open;
      heard = open;
      sync.set('den.case', open ? Math.round(sync.now() * 100) / 100 : null, { ttl: 90 });
      sound.play(open ? 'mggoal' : 'mgthunk');
      if (open) say('🏆 Trophies from everyone who got out. The little yellow statue was not put there by anyone.');
    },
  });
  stage.onDispose(stage.engine.onUpdate((dt) => {
    const open = isOpen();
    if (!open) { mineOpen = false; heard = false; }
    for (const { door, s } of doors) door.rotation.y += ((open ? -s * 1.9 : 0) - door.rotation.y) * Math.min(1, dt * 7);
    if (open && mineOpen && Math.hypot(stage.player.x + 8.9, stage.player.z - z) > 3.2) { mineOpen = false; heard = false; sync.set('den.case', null); }
  }));
}

function posters(ctx) {
  const { room, kit, stage, say, uses } = ctx;
  const z = -1.6;
  const tex = kit.texture(1024, 500, (g) => {
    const sheets = [
      ['WANTED', 'Answers to "Verity"', 'Do not let him say hello'],
      ['HAVE YOU SEEN HIM?', 'Small. Round. Yellow.', 'Last seen: The Poolrooms'],
      ['NO BALL GAMES', 'He counts as one', 'Last seen: The Night Subway'],
    ];
    sheets.forEach(([head, line, last], i) => {
      g.save();
      g.translate(20 + i * 338 + 154, 250);
      g.rotate([-0.035, 0.02, -0.015][i]);
      g.fillStyle = ['#ecd9a8', '#f1e4c8', '#e6cf9c'][i]; g.fillRect(-154, -232, 308, 464);
      g.strokeStyle = 'rgba(100,60,20,0.5)'; g.lineWidth = 4; g.strokeRect(-140, -218, 280, 436);
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillStyle = '#5a1710'; g.font = `700 46px ${FONT}`;
      g.fillText(head, 0, -172, 268);
      drawFace(g, 0, -22, 100, { tilt: [0, -0.18, 0.14][i] });
      g.fillStyle = '#3a2010'; g.font = `700 30px ${FONT}`;
      g.fillText(line, 0, 118, 268);
      g.font = `600 24px ${FONT}`;
      g.fillText(last, 0, 160, 268);
      g.fillText('Reward: one marshmallow', 0, 196, 268);
      g.fillStyle = '#b8182b'; g.beginPath(); g.arc(0, -214, 11, 0, PI * 2); g.fill();
      g.restore();
    });
  });
  const mesh = kit.panel(1.38, 0.674, tex, { lit: true, clear: true });
  mesh.rotation.y = -PI / 2;
  mesh.position.set(2.69, 1.6, z);
  room.group.add(mesh);
  ctx.glow({ at: [2.0, 2.3, z], color: '#ffe0b0', power: 0.6, range: 2.2 });
  let n = 0;
  let flutter = 0;
  const read = uses.add('poster', {
    x: 2.3, z, range: 12,
    run: (i, remote) => {
      flutter = 1;
      if (remote) sound.play('click');
    },
  });
  stage.onDispose(stage.engine.onUpdate((dt, time) => {
    if (flutter <= 0 && !mesh.rotation.z) return;
    flutter = Math.max(0, flutter - dt * 1.4);
    mesh.rotation.z = flutter > 0 ? Math.sin(time * 22) * 0.035 * flutter : 0;
  }));
  room.spot({
    x: 2.3, y: 1.4, z, r: 1.5, label: 'Read the wanted posters',
    use: () => { sound.play('click'); read(n % 3); say(['📜 "If he smiles wider, you are too close."', '📜 Someone has drawn a tiny Santa hat on him, then crossed it out.', '📜 "Do not answer if he asks your name."'][n++ % 3]); },
  });
}

function souvenirs(ctx) {
  const { T, room, batch, kit, stage, say, uses } = ctx;
  const x = -3.65;
  const z = -7.76;
  batch.box(1.94, 0.6, 0.44, C.woodDark, x, 0.3, z);
  batch.box(2.0, 0.05, 0.5, C.wood, x, 0.625, z);
  for (const s of [-1, 1]) batch.box(0.07, 1.9, 0.42, C.wood, x + s * 0.97, 0.95, z - 0.01);
  batch.box(1.96, 1.3, 0.04, 0x1c3a2c, x, 1.28, -7.97);
  for (const y of [1.26, 1.9]) batch.box(1.94, 0.045, 0.42, C.wood, x, y, z - 0.01);
  room.solid(x - 1.02, 0, -8, x + 1.02, 1.95, -7.5);

  const at = (i) => x - 0.76 + (i % 5) * 0.38;
  const top = (i) => (i < 5 ? 1.285 : 0.65);
  let i = 0;
  let px = at(i); let py = top(i);
  batch.box(0.22, 0.26, 0.03, 0xd9b84a, px, py + 0.13, z - 0.06);
  for (let k = 0; k < 4; k++) batch.box(0.015, 0.24, 0.005, 0xb8942f, px - 0.075 + k * 0.05, py + 0.13, z - 0.042);
  batch.box(0.14, 0.03, 0.06, 0xfff6c0, px, py + 0.29, z - 0.04, { lit: false });
  px = at(++i); py = top(i);
  batch.ball(0.11, 0xffc21a, px, py + 0.02, z, { sy: 0.85 });
  batch.cyl(0.15, 0.15, 0.02, 0xffc21a, px, py + 0.02, z, { seg: 16 });
  px = at(++i); py = top(i);
  batch.cyl(0.045, 0.045, 0.2, 0xb87333, px - 0.05, py + 0.1, z);
  batch.cyl(0.045, 0.045, 0.16, 0xb87333, px + 0.03, py + 0.2, z, { rz: PI / 2 });
  batch.torus(0.055, 0.012, C.red, px - 0.05, py + 0.29, z, { rx: PI / 2 });
  px = at(++i); py = top(i);
  batch.cyl(0.07, 0.07, 0.09, C.steel, px, py + 0.045, z);
  batch.ball(0.085, 0xfff2a0, px, py + 0.17, z, { lit: false });
  px = at(++i); py = top(i);
  batch.box(0.12, 0.17, 0.035, C.redDark, px - 0.04, py + 0.085, z);
  batch.torus(0.04, 0.012, C.gold, px + 0.08, py + 0.16, z);
  batch.box(0.02, 0.13, 0.015, C.gold, px + 0.08, py + 0.06, z);
  batch.box(0.05, 0.02, 0.015, C.gold, px + 0.1, py + 0.02, z);
  px = at(++i); py = top(i);
  batch.ball(0.13, 0x6d7a40, px, py + 0.01, z, { sy: 0.9 });
  batch.box(0.28, 0.03, 0.24, 0x55602f, px, py + 0.02, z);
  px = at(++i); py = top(i);
  batch.cone(0.11, 0.2, 0xbfe4ff, px, py + 0.1, z, { seg: 14 });
  batch.cone(0.085, 0.1, 0x4ff0a0, px, py + 0.052, z + 0.012, { seg: 14, lit: false });
  batch.cyl(0.028, 0.028, 0.09, 0xbfe4ff, px, py + 0.22, z);
  px = at(++i); py = top(i);
  batch.torus(0.1, 0.04, 0xff6a3a, px, py + 0.05, z, { rx: PI / 2 });
  batch.ball(0.06, 0xffd21a, px, py + 0.1, z);
  batch.ball(0.038, 0xffd21a, px + 0.035, py + 0.17, z);
  batch.cone(0.016, 0.04, 0xff8a1a, px + 0.085, py + 0.165, z, { rz: -PI / 2 });
  px = at(++i); py = top(i);
  batch.box(0.2, 0.22, 0.12, 0xe0567a, px, py + 0.11, z);
  batch.torus(0.055, 0.009, C.cream, px, py + 0.22, z, { arc: PI });
  px = at(++i); py = top(i);
  batch.cyl(0.02, 0.02, 0.16, C.steel, px, py + 0.08, z);
  batch.cyl(0.11, 0.11, 0.03, 0x3a54c0, px, py + 0.24, z, { rx: PI / 2, seg: 18 });
  batch.box(0.15, 0.035, 0.008, C.snow, px, py + 0.24, z + 0.02, { lit: false });

  const tex = kit.texture(1024, 128, (g) => {
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `700 24px ${FONT}`;
    LEVELS.forEach(([num, name, , color], k) => {
      const cx = 102 + (k % 5) * 205; const cy = 32 + Math.floor(k / 5) * 64;
      g.fillStyle = '#f1e4c8'; g.beginPath(); g.roundRect(cx - 96, cy - 26, 192, 52, 10); g.fill();
      g.fillStyle = color; g.fillRect(cx - 90, cy - 20, 8, 40);
      g.fillStyle = '#3a2010';
      g.fillText(`${num} · ${name}`, cx + 5, cy + 1, 164);
    });
  });
  [[1.22, 1], [0.59, 0]].forEach(([y, row]) => {
    const card = kit.panel(1.9, 0.119, tex, { clear: true });
    const uv = card.geometry.attributes.uv;
    for (let k = 0; k < uv.count; k++) uv.setY(k, uv.getY(k) * 0.5 + row * 0.5);
    card.position.set(x, y - 0.03, row ? -7.545 : -7.5);
    room.group.add(card);
  });
  sign(ctx, [{ text: '🧳 Souvenirs', size: 66 }], { x, y: 2.24, z: -7.96, w: 1.3, h: 0.36, px: 420, py: 116 });
  ctx.glow({ at: [x, 2.0, -6.9], color: '#8fe8d0', power: 0.7, range: 2.5 });
  let n = 0;
  const glow = new T.Mesh(new T.SphereGeometry(0.16, 10, 8), new T.MeshBasicMaterial({ color: 0xfff2b0, transparent: true, opacity: 0, depthWrite: false }));
  glow.visible = false;
  room.group.add(glow);
  let shine = 0;
  const look = uses.add('souvenir', {
    x, z: -7.0, range: 12,
    run: (k, remote) => {
      const slot = k % 10;
      glow.position.set(at(slot), top(slot) + 0.14, z + 0.02);
      shine = 1;
      if (remote) sound.play('click');
    },
  });
  stage.onDispose(stage.engine.onUpdate((dt) => {
    if (shine <= 0) { glow.visible = false; return; }
    shine = Math.max(0, shine - dt * 1.2);
    glow.visible = shine > 0;
    glow.material.opacity = 0.55 * Math.sin(shine * Math.PI);
    glow.scale.setScalar(1 + (1 - shine) * 0.5);
  }));
  room.spot({
    x, y: 1.2, z: -7.0, r: 1.7, label: 'Look at the souvenirs',
    use: () => { sound.play('click'); look(n % 10); say(['🧳 One from every level. The hotel key still has a tag: "do not knock".', '🧳 The pool float squeaks if you even look at it.', '🧳 The subway token is somehow still warm.'][n++ % 3]); },
  });
}

export function buildMemories(ctx) {
  planning(ctx);
  trophies(ctx);
  posters(ctx);
  souvenirs(ctx);
}
