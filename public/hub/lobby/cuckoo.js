import { sound } from '../../js/core/sound.js';
import { cuckoo, cuckillionPanel, clockText } from '../../js/views/cuckillion.js';
import { since, stamp } from './shared.js';

const PI = Math.PI;
const WOOD = 0x7a4a28;
const DARK = 0x4a2a18;
const GOLD = 0xd9a441;
const CREAM = 0xfff3dc;

function rowsFor() {
  const s = cuckoo.state;
  const head = { text: '🐦 CUCKILLION', size: 60 };
  if (!s) return [head, { text: 'One day only', size: 32, color: '#ffd36b' }];
  const phase = cuckoo.phase();
  if (phase === 'before') return [head, { text: 'Dec 17 · one day only', size: 30, color: '#ffd36b' }, { text: `Opens in ${clockText(s.opensAt - cuckoo.now())}`, size: 32 }];
  if (phase === 'open') return [head, { text: 'OPEN NOW · cash prizes!', size: 32, color: '#7fe3a0' }, { text: `${clockText(s.closesAt - cuckoo.now())} left`, size: 30 }];
  return [head, { text: 'Closed', size: 30, color: '#ffd36b' }, { text: s.winner ? `Winner: ${s.winner.name}` : 'Thanks for playing', size: 30 }];
}

const labelFor = () => {
  const phase = cuckoo.phase();
  if (phase === 'open') return 'Play Cuckillion (one day only!)';
  if (phase === 'before') return 'Cuckillion: opens at midnight';
  if (phase === 'closed') return 'Cuckillion: see the results';
  return 'Cuckillion';
};

export function buildCuckoo(ctx) {
  const { T, room, batch, kit, stage } = ctx;
  const x = 3.0;
  const z = 7.7;
  const front = z - 0.26;

  batch.box(1.2, 1.5, 0.5, WOOD, x, 1.45, z);
  for (const s of [-1, 1]) batch.box(0.07, 1.54, 0.06, DARK, x + s * 0.6, 1.45, front - 0.01);
  batch.box(1.28, 0.07, 0.06, DARK, x, 2.2, front - 0.01);
  batch.box(1.28, 0.07, 0.06, DARK, x, 0.7, front - 0.01);
  batch.cone(0.98, 0.8, DARK, x, 2.6, z, { seg: 4, ry: PI / 4 });
  batch.box(1.1, 0.05, 0.56, 0x3a2010, x, 2.24, z);
  batch.ball(0.07, GOLD, x, 3.03, z);
  for (const s of [-1, 1]) batch.ball(0.05, 0xb8182b, x + s * 0.47, 2.27, front - 0.02);
  batch.box(0.4, 0.46, 0.02, 0x1d0e05, x, 1.95, front - 0.005);
  batch.box(0.46, 0.04, 0.04, GOLD, x, 2.2, front - 0.02);
  batch.cyl(0.3, 0.3, 0.04, CREAM, x, 1.2, front - 0.01, { rx: PI / 2, seg: 24 });
  batch.torus(0.31, 0.025, GOLD, x, 1.2, front - 0.02, { seg: 24 });
  for (let i = 0; i < 12; i++) {
    const a = i * PI / 6;
    batch.box(0.02, i % 3 === 0 ? 0.07 : 0.04, 0.012, 0x3a2010, x + Math.sin(a) * 0.25, 1.2 + Math.cos(a) * 0.25, front - 0.032, { rz: -a });
  }
  batch.ball(0.025, GOLD, x, 1.2, front - 0.04);
  for (const s of [-1, 1]) {
    batch.box(0.012, 0.5, 0.012, 0x30343a, x + s * 0.4, 0.5, z - 0.1);
    batch.ball(0.09, 0x8a5230, x + s * 0.4, 0.2, z - 0.1, { sy: 1.5 });
    batch.cone(0.07, 0.1, 0x6e4020, x + s * 0.4, 0.31, z - 0.1, { seg: 6 });
  }
  room.solid(x - 0.7, 0, 7.4, x + 0.7, 3.1, 8.0);

  const hands = new T.Group();
  hands.position.set(x, 1.2, front - 0.05);
  const hb = kit.batch();
  hb.box(0.026, 0.22, 0.012, 0x1d0e05, 0, 0.09, 0);
  const longHand = new T.Group();
  hb.build(longHand);
  hands.add(longHand);
  const sb = kit.batch();
  sb.box(0.032, 0.15, 0.012, 0x1d0e05, 0, 0.06, -0.012);
  const shortHand = new T.Group();
  sb.build(shortHand);
  hands.add(shortHand);
  room.group.add(hands);

  const pend = new T.Group();
  pend.position.set(x, 0.7, z - 0.1);
  const pb = kit.batch();
  pb.box(0.02, 0.5, 0.012, 0x4a2a18, 0, -0.25, 0);
  pb.cyl(0.1, 0.1, 0.03, GOLD, 0, -0.52, 0, { rx: PI / 2, seg: 16 });
  pb.cyl(0.05, 0.05, 0.035, 0xb8182b, 0, -0.52, 0, { rx: PI / 2, seg: 12 });
  pb.build(pend);
  room.group.add(pend);

  const leaves = [-1, 1].map((s) => {
    const g = new T.Group();
    g.position.set(x + s * 0.2, 1.95, front - 0.02);
    const b = kit.batch();
    b.box(0.2, 0.42, 0.02, 0x6a3c1c, -s * 0.1, 0, 0);
    b.ball(0.015, GOLD, -s * 0.17, 0, -0.015);
    b.build(g);
    room.group.add(g);
    return { g, s };
  });
  const bird = new T.Group();
  bird.position.set(x, 1.9, z - 0.15);
  const bb = kit.batch();
  bb.ball(0.1, 0xf2c14e, 0, 0, 0, { sx: 0.9, sy: 0.95, sz: 1.2 });
  bb.ball(0.065, 0xf2c14e, 0, 0.12, -0.07);
  bb.cone(0.028, 0.08, 0xff8a2a, 0, 0.12, -0.15, { seg: 6, rx: -PI / 2 });
  for (const s of [-1, 1]) {
    bb.ball(0.012, 0x14100e, s * 0.035, 0.145, -0.115, { seg: 6, rings: 4 });
    bb.box(0.02, 0.1, 0.13, 0xd9a02a, s * 0.095, 0.0, 0.0, { rz: s * 0.4 });
  }
  bb.box(0.06, 0.03, 0.14, 0xd9a02a, 0, -0.03, 0.14, { rx: 0.4 });
  bb.build(bird);
  room.group.add(bird);

  const board = kit.sign(rowsFor(), { w: 800, h: 230, bg: '#2a1608', edge: '#e9b65c' });
  const plaque = kit.panel(2.3, 0.66, board);
  plaque.position.set(x, 3.68, 7.86);
  plaque.rotation.y = PI;
  room.group.add(plaque);
  batch.box(2.46, 0.07, 0.08, GOLD, x, 4.04, 7.87);
  batch.box(2.46, 0.07, 0.08, GOLD, x, 3.33, 7.87);
  for (const s of [-1, 1]) batch.box(0.07, 0.78, 0.08, GOLD, x + s * 1.19, 3.685, 7.87);
  ctx.glow({ at: [x, 2.3, 6.9], color: '#ffcf7a', power: 0.8, range: 3.2 });
  ctx.halo(x, 1.95, 7.2, '#ffe0a0', 0.5);

  let key = '';
  const paint = () => {
    const rows = rowsFor();
    const k = JSON.stringify(rows);
    if (k === key) return;
    key = k;
    board.userData.write(rows);
  };
  const sync = stage.sync;
  const SHOW = 3.1;
  const EVERY = 14;
  let nextAsk = 0;
  let pop = -1;
  let nextPaint = 0;
  stage.onDispose(stage.engine.onUpdate((dt, time) => {
    if (time >= nextAsk) {
      nextAsk = time + 45;
      cuckoo.refresh().then(() => { if (!stage.disposed) paint(); });
    }
    if (time >= nextPaint) { nextPaint = time + 1; paint(); }
    const now = new Date();
    longHand.rotation.z = -(now.getMinutes() + now.getSeconds() / 60) * PI / 30;
    shortHand.rotation.z = -((now.getHours() % 12) + now.getMinutes() / 60) * PI / 6;
    const clock = sync.now();
    pend.rotation.z = Math.sin(clock * 3.4) * 0.32;
    const rung = since(sync, 'lby.cuckoo', SHOW);
    const cycle = (((clock - 4) % EVERY) + EVERY) % EVERY;
    const next = cycle < SHOW ? cycle : rung;
    if (next >= 0 && pop < 0 && next < 0.6) {
      const dx = stage.player.x - x;
      const dz = stage.player.z - z;
      if (Math.hypot(dx, dz) < 8) sound.play('cuckoo');
    }
    if (next >= 0 || pop >= 0) {
      pop = next;
      const open = Math.min(1, Math.max(0, pop < 2.6 ? pop / 0.35 : (3.0 - pop) / 0.4));
      const out = Math.min(1, Math.max(0, pop < 2.4 ? (pop - 0.2) / 0.4 : (2.8 - pop) / 0.4));
      for (const l of leaves) l.g.rotation.y = l.s * open * 1.9;
      bird.position.z = z - 0.15 - 0.32 * out;
      bird.position.y = 1.9 + Math.sin(pop * 14) * 0.015 * out;
      bird.rotation.x = Math.sin(pop * 12) * 0.12 * out;
      if (pop < 0 || pop > 3.1) { pop = -1; for (const l of leaves) l.g.rotation.y = 0; bird.position.z = z - 0.15; bird.rotation.x = 0; }
    }
  }));
  paint();

  function open() {
    stamp(sync, 'lby.cuckoo', SHOW, SHOW);
    const panel = cuckillionPanel({ reidentify: stage.reidentify, close: () => stage.overlay.close() });
    stage.overlay.open({
      title: '🐦 Cuckillion',
      wide: true,
      body: panel.el,
      onClose: () => { panel.destroy(); cuckoo.refresh().then(() => { if (!stage.disposed) paint(); }); },
    });
  }
  room.spot({ x, y: 1.4, z: 6.9, r: 2.3, label: labelFor, use: open });
}
