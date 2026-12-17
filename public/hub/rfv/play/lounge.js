import { sound } from '../../../js/core/sound.js';
import { C, PI, FONT } from '../build.js';
import { screenCanvas, screenView } from './mini.js';
import { mallowGame } from './mallow.js';
import { sorterGame } from './sorter.js';

const TV = { x: -2.6, z: -1.35, couch: 1.4 };
const CAB = { x: 6.7, z: -2.9 };

function panel(ctx, screen, w, h, x, y, z) {
  const mesh = new ctx.T.Mesh(new ctx.T.PlaneGeometry(w, h), new ctx.T.MeshBasicMaterial({ map: screen.tex }));
  mesh.position.set(x, y, z);
  ctx.room.group.add(mesh);
  mesh.updateMatrixWorld(true);
  screen.mesh = mesh;
  screen.view = screenView(ctx.T, mesh.position.clone(), 0, w, h, w > 1 ? 1.65 : 1.2);
}

function attract(ctx, mini, game, key, x, z) {
  const { stage } = ctx;
  const sync = stage.sync;
  const token = 1 + Math.floor(Math.random() * 99999);
  const live = () => {
    const v = sync.state(key, null);
    return v && typeof v === 'object' && !Array.isArray(v) && typeof v.w === 'number' ? v : null;
  };
  let first = true;
  let heardAt = 0;
  let sendIn = 0.1 + Math.random() * 0.2;
  let sending = false;
  let acc = 0;
  stage.onDispose(sync.watch(key, () => { heardAt = performance.now(); }));
  stage.onDispose(() => { if (sending && live()?.w === token) sync.set(key, null); });
  stage.onDispose(stage.engine.onUpdate((dt) => {
    if (mini.active === game) {
      const cur = live();
      if (cur && cur.w !== token) { sending = false; return; }
      sendIn -= dt;
      if (sendIn <= 0) {
        sendIn = 0.2;
        sending = true;
        sync.set(key, { ...game.snap(), w: token }, { ttl: 3 });
      }
      return;
    }
    if (sending) {
      sending = false;
      if (live()?.w === token) sync.set(key, null);
    }
    sendIn = 0.1 + Math.random() * 0.2;
    const near = Math.hypot(stage.player.x - x, stage.player.z - z) < 8.5 && stage.player.z < 8;
    if (first) { first = false; game.idle(1); return; }
    if (!near || stage.driving) return;
    const cur = live();
    if (cur) {
      acc += dt;
      if (acc >= 0.04) {
        game.spectate(cur, acc, Math.min(0.6, (performance.now() - heardAt) / 1000));
        acc = 0;
      }
    } else game.idle(dt);
  }));
}

function television(ctx, mini) {
  const { T, room, batch, stage } = ctx;
  const { x, z, couch } = TV;

  batch.box(3.6, 0.012, 3.5, 0x3a2456, x, 0.007, (z + couch) / 2 + 0.1);
  for (const [w, d, ox, oz] of [[3.3, 0.07, 0, -1.55], [3.3, 0.07, 0, 1.55], [0.07, 3.17, -1.62, 0], [0.07, 3.17, 1.62, 0]]) {
    batch.box(w, 0.004, d, C.gold, x + ox, 0.016, (z + couch) / 2 + 0.1 + oz);
  }

  batch.box(2.4, 0.5, 0.52, C.woodDark, x, 0.29, z - 0.06);
  batch.box(2.5, 0.06, 0.6, C.wood, x, 0.57, z - 0.06);
  for (const s of [-1, 0, 1]) {
    batch.box(0.72, 0.36, 0.02, C.wood, x + s * 0.77, 0.29, z + 0.205);
    batch.ball(0.025, C.gold, x + s * 0.77, 0.29, z + 0.23);
  }
  batch.box(2.18, 1.31, 0.11, 0x14141a, x, 1.3, z - 0.03);
  batch.box(0.5, 0.07, 0.2, 0x14141a, x, 0.63, z - 0.03);
  batch.box(0.04, 0.02, 0.01, 0x54ff9a, x + 0.98, 0.69, z + 0.035, { lit: false });
  batch.box(0.34, 0.09, 0.22, 0xdfe4ec, x - 0.82, 0.65, z + 0.04);
  batch.box(0.05, 0.015, 0.01, 0xff4050, x - 0.9, 0.67, z + 0.155, { lit: false });
  for (const s of [-1, 1]) {
    batch.box(0.26, 0.86, 0.3, 0x23232b, x + s * 1.34, 0.43, z - 0.06);
    for (const [yy, r] of [[0.62, 0.065], [0.32, 0.095]]) batch.torus(r, 0.016, 0x8a8f99, x + s * 1.34, yy, z + 0.095);
  }
  room.solid(x - 1.48, 0, z - 0.34, x + 1.48, 1.95, z + 0.24);

  const screen = screenCanvas(T, 640, 360);
  panel(ctx, screen, 2.04, 1.1475, x, 1.31, z + 0.034);
  const game = mallowGame(screen, { onColor: (color, k) => stage.light.screen(1, color, k) });
  attract(ctx, mini, game, 'den.tv', x, z);
  ctx.glow({ at: [x, 1.3, z + 0.75], color: '#ffffff', power: 1.05, range: 3.3, group: 1 });
  ctx.halo(x, 1.3, z + 0.12, '#6a7cff', 0.2);

  const cz = couch;
  batch.box(2.5, 0.3, 0.98, 0x2f4f8f, x, 0.24, cz);
  batch.box(2.5, 0.72, 0.28, 0x2f4f8f, x, 0.6, cz + 0.42);
  for (const s of [-1, 1]) batch.box(0.24, 0.56, 1.04, 0x3a60a8, x + s * 1.3, 0.44, cz);
  for (const [i, dx] of [-0.74, 0, 0.74].entries()) {
    batch.box(0.71, 0.13, 0.76, 0x3a60a8, x + dx, 0.45, cz - 0.1);
    batch.box(0.68, 0.42, 0.18, 0x3a60a8, x + dx, 0.72, cz + 0.22, { rx: 0.12 });
    room.seat({ id: `tv-${i}`, x: x + dx, y: 0.48, z: cz - 0.13, yaw: 0, r: 1.8, label: 'Sit on the TV couch', use: () => mini.play(game), useLabel: 'Play Marshmallow Mayday (move to stand up)' });
  }
  for (const s of [-1, 1]) for (const t of [-1, 1]) batch.cyl(0.05, 0.04, 0.1, C.woodDark, x + s * 1.3, 0.05, cz + t * 0.42);
  batch.box(0.38, 0.34, 0.14, C.cream, x - 1.02, 0.7, cz + 0.06, { rx: -0.1, rz: 0.2 });
  batch.box(0.38, 0.34, 0.14, C.red, x + 1.02, 0.7, cz + 0.06, { rx: -0.1, rz: -0.2 });
  batch.box(0.9, 0.05, 0.36, 0xb8182b, x + 0.55, 0.99, cz + 0.43);
  batch.box(0.9, 0.44, 0.04, 0xb8182b, x + 0.55, 0.77, cz + 0.575);
  for (let i = 0; i < 4; i++) batch.box(0.07, 0.46, 0.046, C.cream, x + 0.2 + i * 0.23, 0.77, cz + 0.578);
  room.solid(x - 1.42, 0, cz - 0.5, x + 1.42, 0.55, cz + 0.56);

  const tx = x + 1.82;
  batch.cyl(0.26, 0.26, 0.05, C.wood, tx, 0.55, cz, { seg: 16 });
  batch.cyl(0.04, 0.06, 0.52, C.woodDark, tx, 0.27, cz);
  batch.cyl(0.18, 0.2, 0.03, C.woodDark, tx, 0.015, cz);
  batch.cyl(0.17, 0.11, 0.14, C.red, tx, 0.65, cz, { seg: 14 });
  for (let i = 0; i < 22; i++) {
    const a = i * 2.4;
    const r = 0.12 * Math.sqrt((i % 11) / 11);
    batch.ball(0.038, i % 3 ? 0xfff2c2 : 0xffdf8a, tx + Math.cos(a) * r, 0.73 + (i % 4) * 0.012, cz + Math.sin(a) * r, { seg: 6, rings: 4 });
  }
  room.solid(tx - 0.28, 0, cz - 0.28, tx + 0.28, 0.75, cz + 0.28);
  let munch = 0;
  room.spot({ x: tx, y: 0.8, z: cz, r: 1.2, label: 'Take some popcorn', use: () => { if (!stage.consume({ kind: 'popcorn' })) return; sound.play('mgthunk'); ctx.say(['🍿 Still warm. Best seat in the house.', '🍿 Buttery! Try not to get it on the couch.', '🍿 One kernel escapes and rolls under the TV.'][munch++ % 3]); } });

  const lx = x - 1.95;
  batch.cyl(0.2, 0.24, 0.05, C.iron, lx, 0.025, z);
  batch.cyl(0.025, 0.025, 1.75, C.iron, lx, 0.9, z);
  batch.cone(0.26, 0.3, 0x8a3fb8, lx, 1.86, z, { seg: 12 });
  batch.ball(0.09, 0xffe9b0, lx, 1.71, z, { lit: false });
  room.solid(lx - 0.2, 0, z - 0.2, lx + 0.2, 1.9, z + 0.2);
  ctx.glow({ at: [lx, 1.6, z + 0.15], color: '#c46aff', power: 0.75, range: 2.8 });
  ctx.halo(lx, 1.7, z, '#d99bff', 0.55);
}

function cabinet(ctx, mini) {
  const { T, room, batch, kit, stage } = ctx;
  const { x, z } = CAB;
  const SIDE = 0x5a1f86;
  for (const s of [-1, 1]) {
    batch.box(0.07, 2.05, 0.74, SIDE, x + s * 0.4, 1.025, z - 0.02);
    batch.box(0.075, 0.09, 0.76, 0x30d0ff, x + s * 0.4, 2.06, z - 0.02, { lit: false });
    for (let i = 0; i < 3; i++) batch.box(0.012, 1.5 - i * 0.3, 0.07, [0xff3a80, 0x30d0ff, 0xffd36b][i], x + s * 0.44, 1.0, z - 0.24 + i * 0.16, { rx: 0.22 });
  }
  batch.box(0.74, 1.95, 0.44, 0x17121f, x, 0.975, z - 0.16);
  batch.box(0.74, 0.72, 0.14, 0x241a30, x, 0.38, z + 0.17);
  batch.box(0.3, 0.24, 0.02, 0x0c0a10, x, 0.45, z + 0.245);
  batch.box(0.03, 0.09, 0.012, 0xffd36b, x, 0.45, z + 0.262, { lit: false });
  batch.box(0.74, 0.07, 0.36, 0x2c2040, x, 0.73, z + 0.27, { rx: 0.2 });
  batch.cyl(0.013, 0.013, 0.09, 0xc8ccd4, x - 0.2, 0.8, z + 0.28);
  batch.ball(0.038, C.red, x - 0.2, 0.855, z + 0.29);
  [0xe8424f, 0x2fbf63, 0x3f8cff].forEach((color, i) => batch.cyl(0.036, 0.036, 0.035, color, x + 0.04 + i * 0.11, 0.775, z + 0.29, { lit: false, rx: 0.2 }));
  batch.box(0.74, 0.3, 0.14, 0x241a30, x, 1.93, z + 0.13);
  batch.box(0.74, 0.07, 0.12, 0x17121f, x, 1.74, z + 0.11);
  room.solid(x - 0.45, 0, z - 0.42, x + 0.45, 2.1, z + 0.4);

  const screen = screenCanvas(T, 360, 480);
  panel(ctx, screen, 0.6, 0.8, x, 1.33, z + 0.075);
  const game = sorterGame(screen, { onColor: (color, k) => stage.light.screen(2, color, k) });
  attract(ctx, mini, game, 'den.cab', x, z);
  const marquee = kit.panel(0.72, 0.26, kit.texture(360, 130, (g, w, h) => {
    g.fillStyle = '#1a0f2c'; g.fillRect(0, 0, w, h);
    g.strokeStyle = '#30d0ff'; g.lineWidth = 8; g.strokeRect(6, 6, w - 12, h - 12);
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillStyle = '#ffd36b'; g.font = `700 52px ${FONT}`;
    g.fillText('SLEIGH', w / 2, 40);
    g.fillStyle = '#ff6aa8'; g.fillText('SORTER', w / 2, 93);
  }));
  marquee.position.set(x, 1.93, z + 0.205);
  room.group.add(marquee);

  ctx.glow({ at: [x, 1.35, z + 0.7], color: '#ffffff', power: 0.95, range: 2.7, group: 2 });
  ctx.glow({ at: [x - 0.9, 2.2, z + 0.3], color: '#30b0ff', power: 0.45, range: 2.2 });
  ctx.halo(x, 2.12, z + 0.15, '#7ad8ff', 0.45);
  room.spot({ x, y: 1.2, z: z + 0.65, r: 1.6, label: 'Play Sleigh Sorter', use: () => mini.play(game) });
}

export function buildLounge(ctx, mini) {
  television(ctx, mini);
  cabinet(ctx, mini);
}
