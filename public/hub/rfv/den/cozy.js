import { sound } from '../../../js/core/sound.js';
import { BULB_COLORS } from '../../lobby/shell.js';
import { C, PI } from '../build.js';

sound.define('denwhistle', (tone, noise) => {
  [0, 0.34].forEach((delay, i) => {
    tone({ freq: 880, type: 'triangle', dur: i ? 0.5 : 0.22, gain: 0.12, delay });
    tone({ freq: 1108, type: 'triangle', dur: i ? 0.5 : 0.22, gain: 0.09, delay });
    noise({ dur: i ? 0.45 : 0.2, gain: 0.04, filterFrom: 5000, filterTo: 3000, delay });
  });
});

function hearth(ctx) {
  const { room, batch, bulbs } = ctx;
  const tones = [0x9c8b80, 0x857468, 0xab998c, 0x766558];
  for (const s of [-1, 1]) {
    batch.box(0.72, 4.4, 0.42, 0x6d5f55, s * 1.93, 2.2, -7.8);
    for (let row = 0; row < 15; row++) {
      const wide = row % 2;
      batch.box(wide ? 0.42 : 0.3, 0.26, 0.05, tones[(row + (s > 0 ? 2 : 0)) % 4], s * (wide ? 1.8 : 1.73), 0.16 + row * 0.29, -7.575);
      batch.box(wide ? 0.24 : 0.36, 0.26, 0.05, tones[(row * 3 + 1) % 4], s * (wide ? 2.15 : 2.09), 0.16 + row * 0.29, -7.575);
    }
    batch.box(0.84, 0.1, 0.56, C.woodDark, s * 1.93, 1.55, -7.73);
    batch.cyl(0.09, 0.09, 0.03, C.gold, s * 1.93, 1.62, -7.6);
    batch.box(0.13, 0.2, 0.13, 0xffd9a0, s * 1.93, 1.73, -7.6, { lit: false });
    batch.cone(0.11, 0.09, C.iron, s * 1.93, 1.88, -7.6, { seg: 8 });
    ctx.glow({ at: [s * 1.93, 1.9, -7.1], color: '#ffb054', power: 0.5, range: 2.3, group: 0 });
    ctx.halo(s * 1.93, 1.73, -7.55, '#ffc070', 0.35);
    room.solid(Math.min(s * 1.57, s * 2.3), 0, -8, Math.max(s * 1.57, s * 2.3), 4.4, -7.56);
  }
  batch.box(4.7, 0.16, 0.5, C.woodDark, 0, 3.55, -7.6);
  for (let i = 0; i <= 40; i++) {
    const u = i / 40;
    const x = -2.3 + u * 4.6;
    const y = 3.42 - Math.abs(Math.sin(u * PI * 4)) * 0.2;
    batch.ball(0.085, i % 2 ? 0x1e6b37 : 0x2a8447, x, y, -7.34, { seg: 6, rings: 4 });
    if (i % 2 === 0) bulbs.push([x, y - 0.02, -7.24, BULB_COLORS[(i / 2) % BULB_COLORS.length]]);
    if (i % 10 === 5) batch.ball(0.07, C.red, x, y - 0.11, -7.3, { seg: 8, rings: 6 });
  }

  const basket = (bx, fill) => {
    batch.cyl(0.24, 0.19, 0.3, 0x9a6b34, bx, 0.15, -7.2, { seg: 12, open: true });
    batch.cyl(0.19, 0.19, 0.03, 0x7a5024, bx, 0.03, -7.2, { seg: 12 });
    batch.torus(0.24, 0.025, 0x7a5024, bx, 0.3, -7.2, { rx: PI / 2 });
    fill(bx);
    room.solid(bx - 0.24, 0, -7.45, bx + 0.24, 0.45, -6.96);
  };
  basket(1.92, (bx) => {
    for (const [dx, y, dz, ry] of [[-0.07, 0.3, 0, 0.2], [0.08, 0.3, 0.03, -0.3], [0, 0.4, -0.02, 0.6]]) batch.cyl(0.062, 0.062, 0.34, 0x5a3418, bx + dx, y, -7.2 + dz, { rz: PI / 2, ry, seg: 8 });
  });
  basket(-1.92, (bx) => {
    [0xb8182b, 0x2b4a7a, 0xf1e4c8].forEach((color, k) => batch.cyl(0.1, 0.1, 0.38, color, bx - 0.09 + k * 0.09, 0.3 + (k === 1 ? 0.08 : 0), -7.2, { rx: PI / 2 - 0.5, seg: 10 }));
  });
}

function blankets(ctx) {
  const { batch } = ctx;
  batch.box(0.55, 0.035, 0.34, 0x2b4a7a, 2.98, 1.16, -6.25, { ry: PI / 2 });
  for (let i = 0; i < 3; i++) batch.box(0.57, 0.038, 0.035, C.cream, 2.98, 1.162, -6.34 + i * 0.09, { ry: PI / 2 });
  const rows = [[0x8a1f2b, 0], [0xf1e4c8, 1], [0x1e6b37, 2], [0x8a1f2b, 3]];
  for (const [color, i] of rows) batch.box(0.3, 0.012, 0.95, color, -0.92 + i * 0.3, 0.02, -6.55, { ry: 0.12 });
  batch.ball(0.14, 0xf1e4c8, -0.6, 0.11, -6.4, { sy: 0.6 });
  batch.ball(0.13, C.red, 0.1, 0.11, -6.75, { sy: 0.6 });
}

function village(ctx) {
  const { T, room, batch, kit, stage } = ctx;
  const x = 2.6;
  const z = 3.2;
  const top = 0.66;
  batch.cyl(0.84, 0.84, 0.06, C.woodDark, x, top - 0.05, z, { seg: 28 });
  batch.cyl(0.8, 0.8, 0.025, C.snow, x, top - 0.01, z, { seg: 28 });
  batch.cyl(0.14, 0.2, 0.58, C.wood, x, 0.3, z);
  batch.cyl(0.48, 0.52, 0.06, C.woodDark, x, 0.03, z, { seg: 18 });
  batch.torus(0.83, 0.03, C.red, x, top - 0.05, z, { rx: PI / 2, seg: 36 });
  room.solid(x - 0.78, 0, z - 0.78, x + 0.78, 1.0, z + 0.78);
  for (const r of [0.6, 0.7]) batch.torus(r, 0.008, 0x5a5f69, x, top + 0.008, z, { rx: PI / 2, seg: 48, tubeSeg: 4 });
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * PI * 2;
    batch.box(0.15, 0.008, 0.035, C.wood, x + Math.cos(a) * 0.65, top + 0.004, z + Math.sin(a) * 0.65, { ry: -a });
  }
  const house = (dx, dz, color, ry, k) => {
    const hx = x + dx; const hz = z + dz;
    batch.box(0.2 * k, 0.15 * k, 0.16 * k, color, hx, top + 0.075 * k, hz, { ry });
    batch.cone(0.17 * k, 0.12 * k, C.snow, hx, top + 0.21 * k, hz, { seg: 4, ry: ry + PI / 4 });
    for (const s of [-1, 1]) batch.box(0.045 * k, 0.045 * k, 0.004, 0xffd36b, hx + Math.cos(ry) * s * 0.055 * k + Math.sin(ry) * 0.082 * k, top + 0.08 * k, hz - Math.sin(ry) * s * 0.055 * k + Math.cos(ry) * 0.082 * k, { ry, lit: false });
  };
  house(-0.22, -0.12, C.red, 0.3, 1.1);
  house(0.2, -0.2, 0x2b4a7a, -0.5, 0.95);
  house(0.14, 0.22, C.green, 2.6, 1);
  house(-0.2, 0.2, 0xa9652d, -2.4, 0.85);
  batch.box(0.1, 0.34, 0.1, C.stone, x + 0.01, top + 0.17, z);
  batch.cone(0.09, 0.14, C.redDark, x + 0.01, top + 0.41, z, { seg: 4, ry: PI / 4 });
  batch.ball(0.02, 0xffe58a, x + 0.01, top + 0.5, z, { lit: false });
  for (const [dx, dz, k] of [[-0.42, 0.04, 1], [0.38, 0.06, 0.8], [0.02, -0.42, 1.1], [-0.05, 0.42, 0.9], [0.34, -0.34, 0.7], [-0.34, -0.34, 0.85]]) {
    batch.cone(0.07 * k, 0.2 * k, 0x1f6b3a, x + dx, top + 0.1 * k, z + dz, { seg: 8 });
    batch.ball(0.018, C.snow, x + dx, top + 0.2 * k, z + dz, { seg: 6, rings: 4 });
  }
  ctx.glow({ at: [x, 1.5, z], color: '#ffd9a0', power: 0.55, range: 2.1 });

  const cars = [[C.red, true], [C.green, false], [0x2b4a7a, false]].map(([color, engine]) => {
    const g = new T.Group();
    const b = kit.batch();
    b.box(0.075, 0.04, 0.15, color, 0, 0.04, 0);
    if (engine) {
      b.cyl(0.033, 0.033, 0.09, color, 0, 0.085, -0.025, { rx: PI / 2 });
      b.box(0.08, 0.08, 0.055, color, 0, 0.095, 0.045);
      b.cyl(0.015, 0.01, 0.045, 0x14141a, 0, 0.135, -0.05);
      b.ball(0.012, 0xfff2a0, 0, 0.08, -0.078, { lit: false });
    } else {
      b.box(0.06, 0.055, 0.1, 0xf1e4c8, 0, 0.088, 0);
      b.box(0.02, 0.022, 0.022, C.gold, 0.012, 0.128, 0.02);
    }
    for (const s of [-1, 1]) for (const zz of [-0.045, 0.045]) b.cyl(0.02, 0.02, 0.015, 0x14141a, s * 0.042, 0.02, zz, { rz: PI / 2, seg: 8 });
    b.build(g);
    g.children.forEach((m) => { m.matrixAutoUpdate = false; });
    room.group.add(g);
    return g;
  });
  const puff = new T.Mesh(new T.SphereGeometry(0.035, 8, 6), new T.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false }));
  room.group.add(puff);
  const sync = stage.sync;
  const SLOW = 0.8;
  const FAST = 2.6;
  const RUN_FOR = 4;
  const TWO_PI = PI * 2;
  const run = () => {
    const s = sync.state('den.train', null);
    return Array.isArray(s) && s.length === 3 && s.every((n) => Number.isFinite(n)) ? s : null;
  };
  const angleAt = (t) => {
    const s = run();
    if (!s) return SLOW * t;
    const [t0, a0, until] = s;
    const fast = Math.max(0, Math.min(t, until) - t0);
    return a0 + SLOW * (t - t0) + (FAST - SLOW) * fast;
  };
  let steam = 0;
  stage.onDispose(sync.watch('den.train', (v, from) => {
    if (!from || !Array.isArray(v)) return;
    const p = stage.player;
    if (Math.hypot(p.x - x, p.z - z) < 12) sound.play('denwhistle');
  }));
  stage.onDispose(stage.engine.onUpdate((dt) => {
    const angle = angleAt(sync.now());
    cars.forEach((g, i) => {
      const a = angle - i * 0.26;
      g.position.set(x + Math.cos(a) * 0.65, top + 0.008, z + Math.sin(a) * 0.65);
      g.rotation.y = PI - a;
    });
    steam = (steam + dt * 1.6) % 1;
    puff.position.set(cars[0].position.x, top + 0.18 + steam * 0.22, cars[0].position.z);
    puff.scale.setScalar(0.6 + steam * 1.6);
    puff.material.opacity = 0.5 * (1 - steam);
  }));
  room.spot({ x, y: 1, z, r: 1.6, label: 'Blow the train whistle', use: () => {
    const now = sync.now();
    const s = run();
    if (s && s[2] - now > RUN_FOR - 3) return;
    const a = angleAt(now);
    sync.set('den.train', [Math.round(now * 100) / 100, Math.round((((a % TWO_PI) + TWO_PI) % TWO_PI) * 100) / 100, Math.round((now + RUN_FOR) * 100) / 100]);
    sound.play('denwhistle');
  } });
}

function lanterns(ctx) {
  const { batch } = ctx;
  [[-4.4, 3.15, 0.3, '#ffcf5a', 0xffdc80], [0.1, 3.4, 1.4, '#ff6a7a', 0xff8a94], [2.6, 3.05, 3.2, '#6ab8ff', 0x9ad0ff], [4.0, 3.2, -4.0, '#7dffb0', 0xa8ffc8], [-5.6, 3.3, 3.6, '#c88aff', 0xd8b0ff]].forEach(([x, y, z, color, paper], i) => {
    batch.box(0.01, 4.4 - y, 0.01, 0x14100e, x, (4.4 + y) / 2, z);
    batch.ball(0.09, paper, x, y, z, { lit: false, seg: 8, rings: 6 });
    for (const [dx, dy, dz, rx, rz] of [[0, 1, 0, 0, 0], [0, -1, 0, PI, 0], [1, 0, 0, 0, -PI / 2], [-1, 0, 0, 0, PI / 2], [0, 0, 1, PI / 2, 0], [0, 0, -1, -PI / 2, 0]]) {
      batch.cone(0.055, 0.17, paper, x + dx * 0.15, y + dy * 0.15, z + dz * 0.15, { seg: 4, rx, rz, lit: false });
    }
    ctx.glow({ at: [x, y - 0.5, z], color, power: 0.5, range: 2.8, group: i % 2 ? 3 : null });
    ctx.halo(x, y, z, color, 0.6);
  });
}

function garlands(ctx) {
  const { batch, bulbs } = ctx;
  const run = (x0, z0, x1, z1, n) => {
    for (let i = 0; i <= n; i++) {
      const u = i / n;
      const sag = Math.abs(Math.sin(u * PI * Math.round(n / 7))) * 0.17;
      const x = x0 + (x1 - x0) * u;
      const z = z0 + (z1 - z0) * u;
      bulbs.push([x, 3.72 - sag, z, BULB_COLORS[i % BULB_COLORS.length]]);
      if (i < n) batch.ball(0.055, i % 2 ? 0x1e6b37 : 0x2a8447, x + (x1 - x0) / n / 2, 3.75 - sag, z + (z1 - z0) / n / 2, { seg: 5, rings: 3 });
    }
  };
  run(-9.7, -7.82, -2.5, -7.82, 28);
  run(2.5, -7.82, 9.7, -7.82, 28);
  run(-9.7, 7.82, 9.7, 7.82, 70);
}

export function buildCozy(ctx) {
  hearth(ctx);
  blankets(ctx);
  village(ctx);
  lanterns(ctx);
  garlands(ctx);
}
