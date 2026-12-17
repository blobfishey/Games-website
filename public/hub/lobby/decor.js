import { toast } from '../../js/core/ui.js';
import { sound } from '../../js/core/sound.js';
import { BULB_COLORS } from './shell.js';
import { buildWindows } from '../window.js';
import { since, stamp, heard } from './shared.js';
import { buildYuki } from '../yuki.js';

const PI = Math.PI;
const WOOD = 0x6b3f24;
const WOOD_DARK = 0x4a2a18;
const RED = 0xb8182b;
const RED_DARK = 0x8f1b24;
const GREEN = 0x1e6b37;
const CREAM = 0xf1e4c8;
const GOLD = 0xd9a441;
const SNOW = 0xf4fbff;

sound.define('hubpurr', (tone, _noise, v = 1) => {
  for (let i = 0; i < 14; i++) tone({ freq: 62 + (i % 2) * 7, type: 'triangle', dur: 0.09, gain: 0.12 * v, delay: i * 0.085 });
});
sound.define('hubcrackle', (_tone, noise, gain) => {
  noise({ dur: 0.03, gain, filterFrom: 5200, filterTo: 900 });
});

export function fireplace(ctx) {
  const { T, room, batch, stage, kit, bulbs } = ctx;
  const STONE = 0x8d7e72;
  batch.box(0.8, 4.4, 0.9, STONE, 8.6, 2.2, -0.65);
  batch.box(0.8, 4.4, 0.9, STONE, 8.6, 2.2, 1.65);
  batch.box(0.8, 3.2, 1.4, STONE, 8.6, 2.8, 0.5);
  batch.box(0.16, 1.2, 1.4, 0x1a1210, 8.92, 0.6, 0.5);
  batch.box(0.7, 0.06, 1.4, 0x241a16, 8.6, 0.09, 0.5);
  const tones = [0x9c6a55, 0x8a5a48, 0xa97860, 0x7d5142];
  for (let row = 0; row < 14; row++) {
    for (let col = 0; col < 8; col++) {
      const z = -1.05 + col * 0.4 + (row % 2) * 0.2;
      const y = 0.16 + row * 0.3;
      if (z > 2.05 || (z > -0.4 && z < 1.4 && y < 1.35)) continue;
      batch.box(0.04, 0.24, 0.34, tones[(row * 3 + col) % 4], 8.19, y, z);
    }
  }
  batch.box(0.46, 0.12, 3.5, WOOD_DARK, 8.02, 1.58, 0.5);
  batch.box(0.3, 0.1, 3.3, WOOD, 8.08, 1.48, 0.5);
  batch.box(0.62, 0.12, 2.5, 0x55463e, 7.88, 0.06, 0.5);
  room.solid(8.15, 0, -1.1, 9, 4.4, 2.1);
  room.solid(7.57, 0, -0.75, 8.15, 0.12, 1.75);

  for (const [z, color] of [[-0.85, RED], [-0.45, GREEN], [1.45, RED], [1.85, GREEN]]) {
    batch.box(0.08, 0.36, 0.2, color, 8.0, 1.22, z);
    batch.box(0.1, 0.16, 0.3, color, 7.99, 0.98, z - 0.05);
    batch.box(0.11, 0.11, 0.23, SNOW, 8.0, 1.4, z);
  }
  for (const [z, h] of [[-1.05, 0.32], [-0.85, 0.22], [1.9, 0.28], [2.1, 0.2]]) {
    batch.cyl(0.05, 0.05, h, CREAM, 7.95, 1.64 + h / 2, z);
    batch.cone(0.03, 0.1, 0xffc24a, 7.95, 1.64 + h + 0.06, z, { lit: false, seg: 6 });
  }
  batch.box(0.3, 0.22, 0.3, 0x2b4a7a, 7.98, 1.75, 0.1);
  batch.ball(0.14, 0xbfe4ff, 7.98, 1.98, 0.1);
  batch.cone(0.06, 0.16, GREEN, 7.98, 1.96, 0.1, { seg: 7 });
  batch.torus(0.42, 0.11, 0x22703c, 8.14, 2.75, 0.5, { ry: PI / 2, tubeSeg: 8, seg: 24 });
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * PI * 2;
    batch.ball(0.055, i % 3 ? RED : GOLD, 8.04, 2.75 + Math.sin(a) * 0.42, 0.5 + Math.cos(a) * 0.42);
  }
  batch.box(0.06, 0.18, 0.36, RED, 8.02, 2.33, 0.5);

  for (const [y, z, rz] of [[0.2, 0.3, 0.12], [0.2, 0.75, -0.1], [0.34, 0.52, 0.05]]) {
    batch.cyl(0.09, 0.1, 0.8, 0x4a2c1a, 8.55, y, z, { rx: PI / 2 + rz, seg: 8 });
  }
  const flames = [];
  const layers = [[0xff5a12, 0.2, 0.72], [0xff8c1a, 0.14, 0.56], [0xffd257, 0.08, 0.4]];
  layers.forEach(([color, r, h], layer) => {
    for (let i = 0; i < 3 - (layer === 2 ? 1 : 0); i++) {
      const geo = new T.ConeGeometry(r, h, 7, 1, true);
      geo.translate(0, h / 2, 0);
      const mesh = new T.Mesh(geo, new T.MeshBasicMaterial({ color, transparent: true, opacity: 0.72, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide }));
      mesh.position.set(8.5 - layer * 0.07, 0.24, 0.5 + (i - 1) * (0.34 - layer * 0.08) + (layer === 2 ? 0.1 : 0));
      room.group.add(mesh);
      flames.push({ mesh, seed: i * 2.1 + layer * 1.3 });
    }
  });
  const embers = new T.BufferGeometry();
  const at = new Float32Array(24 * 3);
  embers.setAttribute('position', new T.BufferAttribute(at, 3));
  const sparks = new T.Points(embers, new T.PointsMaterial({ color: 0xffb04a, size: 0.035, transparent: true, depthWrite: false, blending: T.AdditiveBlending }));
  sparks.frustumCulled = false;
  room.group.add(sparks);
  const life = Array.from({ length: 24 }, () => Math.random());
  ctx.glow({ at: [7.5, 0.8, 0.5], power: 1.0, range: 5.4, group: 0, squash: 0.85 });
  ctx.glow({ at: [6.4, 1.6, 0.5], power: 0.34, range: 6.5, group: 0 });
  ctx.glow({ at: [7.7, 1.9, -0.6], color: '#ffc468', power: 0.35, range: 2.2 });
  ctx.glow({ at: [7.7, 1.9, 1.8], color: '#ffc468', power: 0.35, range: 2.2 });
  ctx.halo(8.1, 0.75, 0.5, '#ff8a2a', 0.75);
  let crack = 1;
  stage.onDispose(stage.engine.onUpdate((dt, time) => {
    for (const f of flames) {
      f.mesh.scale.set(1 + Math.sin(time * 9 + f.seed) * 0.12, 0.85 + Math.sin(time * 7.3 + f.seed * 2) * 0.18 + Math.sin(time * 13 + f.seed) * 0.08, 1 + Math.cos(time * 8 + f.seed) * 0.12);
      f.mesh.rotation.z = Math.sin(time * 5 + f.seed) * 0.08;
    }
    for (let i = 0; i < 24; i++) {
      life[i] += dt * (0.35 + (i % 5) * 0.08);
      if (life[i] > 1) life[i] -= 1;
      at[i * 3] = 8.45 + Math.sin(i * 7 + time) * 0.12;
      at[i * 3 + 1] = 0.3 + life[i] * 0.95;
      at[i * 3 + 2] = 0.5 + Math.sin(i * 3.7 + time * 1.7) * 0.4 * (1 - life[i] * 0.5);
    }
    embers.attributes.position.needsUpdate = true;
    if ((crack -= dt) <= 0) {
      crack = 0.15 + Math.random() * 0.8;
      const [hx, hz] = ctx.hearth || [8.3, 0.5];
      const d = Math.hypot(stage.player.x - hx, stage.player.z - hz);
      if (d < 7) sound.play('hubcrackle', 0.09 * (1 - d / 7));
    }
  }));
}

export function sofas(ctx) {
  const { room, batch } = ctx;
  const sx = 6.35; const sz = -1.95;
  batch.box(2.7, 0.34, 1.05, RED_DARK, sx, 0.25, sz);
  batch.box(2.7, 0.95, 0.32, RED_DARK, sx, 0.62, sz - 0.42);
  for (const dx of [-1.43, 1.43]) batch.box(0.24, 0.55, 1.1, RED, sx + dx, 0.45, sz);
  for (const [i, dx] of [-0.8, 0, 0.8].entries()) {
    batch.box(0.76, 0.14, 0.82, RED, sx + dx, 0.47, sz + 0.12);
    batch.box(0.72, 0.5, 0.2, RED, sx + dx, 0.78, sz - 0.22, { rx: -0.12 });
    room.seat({ id: `sofa-${i}`, x: sx + dx, y: 0.5, z: sz + 0.15, yaw: PI, r: 1.5 });
  }
  batch.box(0.4, 0.34, 0.16, CREAM, sx - 1.02, 0.72, sz - 0.1, { rx: -0.2, rz: 0.18 });
  batch.box(0.4, 0.34, 0.16, GREEN, sx + 1.05, 0.72, sz - 0.1, { rx: -0.2, rz: -0.18 });
  batch.box(0.6, 0.05, 0.7, 0x2e6b4a, sx + 0.8, 0.57, sz + 0.15, { ry: 0.1 });
  for (const dx of [-1.4, 1.4]) for (const dz of [-0.45, 0.45]) batch.cyl(0.05, 0.04, 0.1, WOOD_DARK, sx + dx, 0.05, sz + dz);
  room.solid(sx - 1.56, 0, sz - 0.58, sx + 1.56, 0.55, sz + 0.55);

  [[5.55, 3.15, 'armchair-a'], [7.25, 3.45, 'armchair-b']].forEach(([x, z, id]) => {
    batch.box(1.0, 0.34, 0.9, GREEN, x, 0.25, z);
    batch.box(1.0, 0.95, 0.26, GREEN, x, 0.66, z + 0.42);
    for (const s of [-1, 1]) batch.box(0.2, 0.55, 0.95, GREEN, x + s * 0.55, 0.45, z);
    batch.box(0.82, 0.12, 0.72, 0x2a8447, x, 0.47, z - 0.05);
    batch.box(0.4, 0.34, 0.12, CREAM, x, 0.72, z + 0.24, { rx: 0.2 });
    room.solid(x - 0.65, 0, z - 0.55, x + 0.65, 0.55, z + 0.55);
    if (id === 'armchair-b') {
      const yuki = buildYuki(ctx, { x, y: 0.53, z: z - 0.05, face: 0 });
      room.spot({ x, y: 0.5, z: z - 0.05, r: 1.5, label: 'Sit down', use: () => yuki.yip() });
      return;
    }
    room.seat({ id, x, y: 0.5, z: z - 0.05, yaw: 0, r: 1.5 });
  });

  const tx = 4.2; const tz = -1.55;
  batch.box(1.0, 0.07, 0.75, WOOD, tx, 0.5, tz);
  for (const dx of [-0.42, 0.42]) for (const dz of [-0.27, 0.27]) batch.box(0.08, 0.48, 0.08, WOOD_DARK, tx + dx, 0.24, tz + dz);
  room.solid(tx - 0.52, 0, tz - 0.4, tx + 0.52, 0.55, tz + 0.4);
  const hx = tx + 0.14;
  batch.box(0.4, 0.04, 0.3, SNOW, hx, 0.56, tz);
  batch.box(0.26, 0.18, 0.18, 0xa9652d, hx, 0.66, tz);
  for (const s of [-1, 1]) batch.box(0.3, 0.02, 0.14, 0xc07a3c, hx, 0.79, tz + s * 0.055, { rx: s * 0.7 });
  batch.box(0.02, 0.1, 0.06, SNOW, hx - 0.13, 0.62, tz);
  for (const dz of [-0.08, 0.08]) batch.ball(0.025, RED, hx, 0.83, tz + dz);
  const mugs = [[tx - 0.36, tz + 0.18, RED], [tx - 0.26, tz - 0.2, GREEN]];
  for (const [x, z, color] of mugs) {
    batch.cyl(0.065, 0.055, 0.13, color, x, 0.6, z);
    batch.cyl(0.055, 0.055, 0.01, 0x4a2410, x, 0.668, z);
    batch.torus(0.04, 0.012, color, x - 0.075, 0.6, z);
    batch.box(0.03, 0.03, 0.03, SNOW, x - 0.01, 0.678, z, { ry: 0.6 });
  }
  let sips = 0;
  room.spot({ x: tx - 0.3, y: 0.7, z: tz, r: 1.3, label: 'Sip some cocoa', use: () => { if (ctx.stage.consume({ kind: 'cocoa', color: mugs[sips % mugs.length][2] })) sips++; } });
  return mugs;
}

export function steam(ctx, mugs) {
  const { T, room, stage } = ctx;
  const n = mugs.length * 6;
  const geo = new T.BufferGeometry();
  const at = new Float32Array(n * 3);
  geo.setAttribute('position', new T.BufferAttribute(at, 3));
  const points = new T.Points(geo, new T.PointsMaterial({ color: 0xffffff, size: 0.03, transparent: true, opacity: 0.35, depthWrite: false }));
  points.frustumCulled = false;
  room.group.add(points);
  stage.onDispose(stage.engine.onUpdate((_dt, time) => {
    for (let i = 0; i < n; i++) {
      const [x, z] = mugs[i % mugs.length];
      const u = (time * 0.35 + i / 6) % 1;
      at[i * 3] = x + Math.sin(time * 2 + i) * 0.025 * u;
      at[i * 3 + 1] = 0.69 + u * 0.3;
      at[i * 3 + 2] = z + Math.cos(time * 1.7 + i) * 0.025 * u;
    }
    geo.attributes.position.needsUpdate = true;
  }));
}

export function cat(ctx) {
  const { T, room, stage, kit } = ctx;
  const FUR = 0xd88a3a;
  const STRIPE = 0xa85f1f;
  const spot = { x: 7.25, z: 1.75 };
  const cushion = kit.batch();
  cushion.cyl(0.46, 0.5, 0.1, 0x2b4a7a, spot.x, 0.05, spot.z, { seg: 18 });
  cushion.torus(0.42, 0.07, 0x3a5f96, spot.x, 0.1, spot.z, { rx: PI / 2 });
  cushion.build(room.group);
  const body = new T.Group();
  body.position.set(spot.x, 0.12, spot.z);
  room.group.add(body);
  const b = kit.batch();
  b.ball(0.24, FUR, 0, 0.11, 0, { sx: 1.05, sy: 0.62, sz: 1.3, seg: 14, rings: 10 });
  for (const z of [-0.1, 0.02, 0.14]) {
    const k = Math.sqrt(1 - (z / 0.312) ** 2);
    b.torus(0.2, 0.012, STRIPE, 0, 0.11, z, { arc: PI, sx: 1.26 * k, sy: 0.745 * k });
  }
  b.ball(0.14, FUR, -0.06, 0.15, -0.3, { seg: 14, rings: 10 });
  b.ball(0.07, CREAM, -0.08, 0.11, -0.41, { sy: 0.7 });
  b.ball(0.016, 0xd06a7a, -0.085, 0.135, -0.455);
  for (const s of [-1, 1]) {
    b.cone(0.05, 0.1, FUR, -0.06 + s * 0.085, 0.29, -0.29, { seg: 6, rz: -s * 0.25 });
    b.cone(0.028, 0.06, 0xe9a0a0, -0.06 + s * 0.084, 0.285, -0.315, { seg: 6, rz: -s * 0.25 });
    b.box(0.055, 0.008, 0.008, 0x3a2010, -0.075 + s * 0.055, 0.175, -0.43, { rz: s * 0.15 });
  }
  b.torus(0.25, 0.045, STRIPE, 0, 0.05, 0.08, { rx: PI / 2, rz: -0.3, arc: PI * 1.1, seg: 18 });
  b.ball(0.07, CREAM, -0.12, 0.05, -0.27, { sy: 0.6 });
  b.build(body);
  const note = kit.panel(0.34, 0.2, kit.texture(128, 76, (g) => {
    g.font = '700 34px Fredoka, sans-serif';
    g.fillStyle = '#fff6e6';
    g.fillText('z Z z', 16, 50);
  }), { clear: true, both: true });
  room.group.add(note);
  const heart = kit.texture(64, 64, (g) => {
    g.font = '48px "Noto Color Emoji", system-ui';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('❤️', 32, 36);
  });
  const hearts = Array.from({ length: 5 }, () => {
    const s = new T.Sprite(new T.SpriteMaterial({ map: heart, transparent: true, depthWrite: false }));
    s.scale.setScalar(0.14);
    s.visible = false;
    room.group.add(s);
    return s;
  });
  const sync = stage.sync;
  const PET = 2.4;
  let happy = 0;
  stage.onDispose(heard(stage, sync, 'lby.cat', spot.x, spot.z, 9, (v) => sound.play('hubpurr', v)));
  room.spot({
    x: spot.x, y: 0.4, z: spot.z, r: 1.6, label: 'Pet the cat',
    use: () => { if (stamp(sync, 'lby.cat', PET, 1.2)) { sound.play('hubpurr'); toast('🐈 Prrrrrr…', 'info', 2000); } },
  });
  stage.onDispose(stage.engine.onUpdate((dt, time) => {
    body.scale.y = 1 + Math.sin(time * 1.6) * 0.05;
    note.position.set(spot.x - 0.15, 0.68 + Math.sin(time * 1.1) * 0.05, spot.z - 0.2);
    note.lookAt(stage.engine.camera.position);
    const petted = since(sync, 'lby.cat', PET);
    happy = petted < 0 ? 0 : PET - petted;
    note.visible = happy <= 0;
    hearts.forEach((s, i) => {
      s.visible = happy > 0;
      const u = (time * 0.6 + i / 5) % 1;
      s.position.set(spot.x + Math.sin(i * 2.4) * 0.25, 0.35 + u * 0.7, spot.z + Math.cos(i * 2.4) * 0.25);
      s.material.opacity = 1 - u;
    });
  }));
}

export function windows(ctx) {
  const cloth = [0x7d1520, 0xa31a2b, 0xc92838];
  const shared = { y: 2.375, ry: PI / 2, w: 2.2, h: 1.75, style: 'cottage', cloth };
  buildWindows(ctx, [
    { ...shared, x: -9, z: -0.6, bars: 'cross', things: [['bird', -0.62]], view: [0, 0.17, 0.37] },
    { ...shared, x: -9, z: 3.6, bars: 'six', things: [['pine', -0.74], ['mug', 0.62]], view: [6.9, -0.2, 0.33] },
  ]);
  for (const z of [-0.6, 3.6]) {
    ctx.glow({ at: [-8.0, 2.3, z], color: '#3f72ff', power: 1.35, range: 3.6 });
    ctx.glow({ at: [-6.8, 0.3, z], color: '#4a7cff', power: 0.6, range: 3 });
  }
}

export function tree(ctx) {
  const { T, room, batch, bulbs, kit, stage } = ctx;
  const cx = -6.6; const cz = -4.4;
  batch.cyl(0.18, 0.24, 0.5, WOOD_DARK, cx, 0.25, cz);
  batch.cyl(0.55, 0.45, 0.12, RED, cx, 0.06, cz, { seg: 14 });
  const tiers = [[1.35, 1.2, 0.45], [1.12, 1.1, 1.05], [0.86, 1.0, 1.65], [0.6, 0.9, 2.2], [0.36, 0.7, 2.75]];
  tiers.forEach(([r, h, y], t) => {
    batch.cone(r, h, t % 2 ? 0x1f6b3a : 0x185a30, cx, y + h / 2, cz, { seg: 14 });
    const n = Math.round(r * 9);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * PI * 2 + t * 0.7;
      const rr = r * 0.82;
      batch.ball(0.075, [RED, GOLD, 0x3a7bd5, SNOW][(i + t) % 4], cx + Math.cos(a) * rr, y + h * 0.18, cz + Math.sin(a) * rr);
    }
    const m = Math.round(r * 14);
    for (let i = 0; i < m; i++) {
      const u = i / m;
      const a = u * PI * 2 + t;
      const rr = r * (0.97 - u * 0.3);
      bulbs.push([cx + Math.cos(a) * rr, y + 0.04 + u * h * 0.3, cz + Math.sin(a) * rr, BULB_COLORS[(i + t) % BULB_COLORS.length]]);
    }
  });
  for (let k = 0; k < 2; k++) batch.box(0.34, 0.12, 0.06, 0xffd257, cx, 3.55, cz, { rz: k * PI / 2, lit: false });
  batch.box(0.24, 0.24, 0.07, 0xffe58a, cx, 3.55, cz, { rz: PI / 4, lit: false });
  ctx.glow({ at: [cx + 1.4, 1.1, cz + 0.6], color: '#35e070', power: 0.5, range: 3.4 });
  ctx.glow({ at: [cx + 0.2, 0.9, cz + 1.6], color: '#ff4a48', power: 0.55, range: 3.2 });
  ctx.glow({ at: [cx + 1.1, 2.7, cz + 1.1], color: '#ffd978', power: 0.55, range: 3.4 });
  ctx.halo(cx, 3.55, cz + 0.15, '#ffe58a', 0.7);

  const gifts = [[-0.95, 0.75, 0.55, 0.36, RED, GOLD], [0.1, 1.2, 0.4, 0.3, 0x1f4fa8, SNOW], [0.95, 0.75, 0.5, 0.42, GREEN, RED], [1.1, -0.1, 0.36, 0.24, SNOW, RED], [-1.15, -0.2, 0.42, 0.5, GOLD, GREEN], [-0.35, 1.0, 0.3, 0.22, 0x6a2c91, GOLD]];
  for (const [dx, dz, s, h, paper, ribbon] of gifts) {
    const x = cx + dx; const z = cz + dz;
    batch.box(s, h, s, paper, x, h / 2, z, { ry: dx });
    batch.box(s + 0.012, h + 0.012, s * 0.18, ribbon, x, h / 2, z, { ry: dx });
    batch.box(s * 0.18, h + 0.014, s + 0.012, ribbon, x, h / 2, z, { ry: dx });
    for (const side of [-1, 1]) batch.torus(s * 0.13, 0.018, ribbon, x + side * s * 0.11, h + 0.04, z, { ry: dx, rz: side * 0.5 });
  }
  room.solid(cx - 0.95, 0, cz - 0.95, cx + 0.95, 3, cz + 0.95);

  for (const r of [1.72, 1.92]) batch.torus(r, 0.016, 0x8a8f99, cx, 0.035, cz, { rx: PI / 2, seg: 48, tubeSeg: 4 });
  for (let i = 0; i < 32; i++) {
    const a = (i / 32) * PI * 2;
    batch.box(0.3, 0.02, 0.07, WOOD_DARK, cx + Math.cos(a) * 1.82, 0.02, cz + Math.sin(a) * 1.82, { ry: -a });
  }
  const cars = [[RED, true], [GREEN, false], [0x1f4fa8, false], [GOLD, false]].map(([color, engine]) => {
    const g = new T.Group();
    const b = kit.batch();
    b.box(0.16, 0.08, 0.3, color, 0, 0.11, 0);
    if (engine) {
      b.cyl(0.07, 0.07, 0.17, color, 0, 0.2, -0.05, { rx: PI / 2 });
      b.box(0.16, 0.16, 0.11, color, 0, 0.23, 0.09);
      b.cyl(0.03, 0.02, 0.09, 0x1a1a1a, 0, 0.3, -0.09);
    } else {
      b.box(0.12, 0.09, 0.14, CREAM, 0, 0.19, -0.02);
      b.ball(0.045, SNOW, 0.01, 0.25, 0.07);
    }
    for (const s of [-1, 1]) for (const z of [-0.09, 0.09]) b.cyl(0.04, 0.04, 0.03, 0x1a1a1a, s * 0.09, 0.07, z, { rz: PI / 2, seg: 10 });
    b.build(g);
    room.group.add(g);
    return g;
  });
  stage.onDispose(stage.engine.onUpdate(() => {
    const angle = stage.sync.now() * 0.55;
    cars.forEach((g, i) => {
      const a = angle - i * 0.19;
      g.position.set(cx + Math.cos(a) * 1.82, 0, cz + Math.sin(a) * 1.82);
      g.rotation.y = PI - a;
    });
  }));
}

function furniture(ctx) {
  const { T, room, batch, kit, stage, bulbs } = ctx;
  batch.box(0.45, 3.0, 2.1, WOOD_DARK, 8.77, 1.5, -5.1);
  for (let shelf = 0; shelf < 4; shelf++) {
    const y = 0.35 + shelf * 0.7;
    batch.box(0.05, 0.05, 1.96, WOOD, 8.52, y, -5.1);
    let z = -6.02;
    for (let i = 0; z < -4.22; i++) {
      const t = 0.07 + ((i * 7 + shelf * 3) % 5) * 0.018;
      const h = 0.34 + ((i * 5 + shelf) % 4) * 0.06;
      if ((i + shelf) % 9 !== 4) batch.box(0.1, h, t, [RED, GREEN, 0x2b4a7a, GOLD, 0x6a2c91, CREAM][(i + shelf * 2) % 6], 8.52, y + h / 2 + 0.03, z + t / 2);
      z += t + 0.012;
    }
  }
  batch.ball(0.13, 0xbfe4ff, 8.5, 3.16, -5.6);
  batch.cyl(0.11, 0.13, 0.09, RED, 8.5, 3.04, -5.6);
  room.solid(8.5, 0, -6.2, 9, 3, -4.0);

  const lampAt = (x, z) => {
    batch.cyl(0.22, 0.26, 0.06, WOOD_DARK, x, 0.03, z);
    batch.cyl(0.028, 0.028, 1.65, GOLD, x, 0.85, z);
    batch.cyl(0.18, 0.33, 0.38, 0xffd9a0, x, 1.82, z, { seg: 14, open: true, lit: false });
    batch.torus(0.33, 0.015, RED, x, 1.63, z, { rx: PI / 2 });
    batch.ball(0.08, 0xfff2d0, x, 1.74, z, { lit: false });
    room.solid(x - 0.2, 0, z - 0.2, x + 0.2, 1.9, z + 0.2);
    ctx.glow({ at: [x, 1.75, z], color: '#ffac55', power: 0.9, range: 3.9, squash: 0.8 });
    ctx.halo(x, 1.78, z, '#ffd9a0', 0.6);
  };
  lampAt(4.45, -2.75);
  lampAt(-8.45, 1.5);

  batch.cyl(0.04, 0.05, 1.8, WOOD, -4.7, 0.9, 7.55);
  batch.cyl(0.3, 0.34, 0.06, WOOD_DARK, -4.7, 0.03, 7.55);
  for (const [dx, dz, color] of [[-0.14, 0, RED], [0.14, 0, GREEN], [0, -0.14, 0x2b4a7a]]) {
    batch.box(0.24, 0.6, 0.2, color, -4.7 + dx, 1.32, 7.55 + dz);
    batch.box(0.1, 0.55, 0.12, color === RED ? CREAM : RED, -4.7 + dx * 1.3, 1.25, 7.55 + dz * 1.6);
  }
  batch.ball(0.13, RED, -4.7, 1.86, 7.55);
  batch.ball(0.05, SNOW, -4.7, 1.99, 7.55);
  room.solid(-4.95, 0, 7.3, -4.45, 2, 7.8);

  batch.box(0.66, 2.3, 0.4, WOOD, 7.55, 1.15, -6.76);
  batch.box(0.76, 0.16, 0.48, WOOD_DARK, 7.55, 2.36, -6.74);
  batch.box(0.76, 0.2, 0.48, WOOD_DARK, 7.55, 0.1, -6.74);
  batch.box(0.34, 0.9, 0.02, 0x2a1a10, 7.55, 0.95, -6.55);
  const hands = (g) => {
    const now = new Date();
    g.clearRect(0, 0, 128, 128);
    g.fillStyle = '#f7ecd2'; g.beginPath(); g.arc(64, 64, 60, 0, PI * 2); g.fill();
    g.lineWidth = 6; g.strokeStyle = '#c9964a'; g.stroke();
    g.strokeStyle = '#3a2416'; g.lineCap = 'round';
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * PI * 2;
      g.lineWidth = 3; g.beginPath(); g.moveTo(64 + Math.sin(a) * 46, 64 - Math.cos(a) * 46); g.lineTo(64 + Math.sin(a) * 53, 64 - Math.cos(a) * 53); g.stroke();
    }
    const hand = (a, len, w) => { g.lineWidth = w; g.beginPath(); g.moveTo(64, 64); g.lineTo(64 + Math.sin(a) * len, 64 - Math.cos(a) * len); g.stroke(); };
    hand(((now.getHours() % 12) + now.getMinutes() / 60) / 12 * PI * 2, 28, 7);
    hand(now.getMinutes() / 60 * PI * 2, 42, 4);
  };
  const face = kit.texture(128, 128, hands);
  const dial = kit.panel(0.48, 0.48, face, { clear: true });
  dial.position.set(7.55, 1.9, -6.54);
  room.group.add(dial);
  const pendulum = new T.Group();
  pendulum.position.set(7.55, 1.35, -6.52);
  const p = kit.batch();
  p.box(0.025, 0.6, 0.015, GOLD, 0, -0.3, 0);
  p.cyl(0.09, 0.09, 0.03, GOLD, 0, -0.62, 0, { rx: PI / 2, seg: 16 });
  p.build(pendulum);
  room.group.add(pendulum);
  room.solid(7.15, 0, -7, 7.95, 2.5, -6.5);
  let due = 0;
  stage.onDispose(stage.engine.onUpdate((_dt, time) => {
    pendulum.rotation.z = Math.sin(stage.sync.now() * PI) * 0.22;
    if (time > due) { due = time + 10; face.userData.redraw(); }
  }));

  const sx = 4.1; const sz = 7.55;
  batch.ball(0.3, SNOW, sx, 0.28, sz);
  batch.ball(0.21, SNOW, sx, 0.68, sz);
  batch.ball(0.15, SNOW, sx, 0.98, sz);
  batch.cone(0.03, 0.16, 0xff8c1a, sx, 0.98, sz - 0.2, { rx: -PI / 2, seg: 8 });
  for (const s of [-1, 1]) batch.ball(0.022, 0x1a1a1a, sx + s * 0.055, 1.04, sz - 0.13);
  batch.cyl(0.11, 0.11, 0.17, 0x1a1a1a, sx, 1.18, sz);
  batch.cyl(0.17, 0.17, 0.02, 0x1a1a1a, sx, 1.1, sz);
  batch.torus(0.16, 0.04, RED, sx, 0.85, sz, { rx: PI / 2 });
  room.solid(sx - 0.3, 0, sz - 0.3, sx + 0.3, 1.2, sz + 0.3);

  for (const [x, z, ry] of [[-6.4, 7.93, PI], [4.6, 7.93, PI], [-8.93, 6.0, PI / 2]]) {
    const y = z > 7 ? 3.1 : 3.0;
    batch.torus(0.34, 0.09, 0x22703c, x, y, z, { ry, tubeSeg: 8, seg: 22 });
    batch.box(0.26, 0.12, 0.08, RED, x, y - 0.34, z, { ry });
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * PI * 2 + 0.4;
      bulbs.push([x + Math.cos(a) * 0.34 * Math.cos(ry), y + Math.sin(a) * 0.34, z - Math.cos(a) * 0.34 * Math.sin(ry) + Math.cos(ry) * 0.11, BULB_COLORS[i % BULB_COLORS.length]]);
    }
  }
}

function balls(ctx) {
  const { T, room, stage, kit } = ctx;
  const R = 0.24;
  const start = [[-2.4, 1.2], [-3.6, 2.6], [-1.8, -1.6]];
  const list = start.map(([x, z], i) => {
    const tex = kit.texture(128, 64, (g) => {
      const stripes = [['#e8394a', '#f4fbff'], ['#2fbf71', '#ffd36b'], ['#3a7bd5', '#f4fbff']][i];
      for (let k = 0; k < 8; k++) { g.fillStyle = stripes[k % 2]; g.fillRect(k * 16, 0, 16, 64); }
    });
    const mesh = new T.Mesh(new T.SphereGeometry(R, 14, 10), new T.MeshLambertMaterial({ map: tex }));
    mesh.position.set(x, R, z);
    room.group.add(mesh);
    return { mesh, x, z, vx: 0, vz: 0, sent: 0, mine: false };
  });
  const sync = stage.sync;
  let shared = 0;
  const axis = new T.Vector3();
  const spin = new T.Quaternion();
  stage.presence.on('ball', ({ i, x, z, vx, vz }) => {
    const b = list[i];
    if (b) Object.assign(b, { x, z, vx, vz, mine: false });
  });
  stage.onDispose(sync.watch('lby.balls', (v, from) => {
    if (!Array.isArray(v)) return;
    list.forEach((b, i) => {
      const p = v[i];
      if (!Array.isArray(p)) return;
      const nx = Number(p[0]); const nz = Number(p[1]);
      if (!Number.isFinite(nx) || !Number.isFinite(nz)) return;
      if (from && Math.hypot(b.vx, b.vz) > 0.6) return;
      Object.assign(b, { x: Math.max(-8.7, Math.min(8.7, nx)), z: Math.max(-6.7, Math.min(7.7, nz)), vx: 0, vz: 0, mine: false });
    });
  }));
  stage.onDispose(stage.engine.onUpdate((dt, time) => {
    const pushers = [{ x: stage.player.x, z: stage.player.z, mine: true }];
    for (const o of stage.presence.others.values()) pushers.push({ x: o.person.root.position.x, z: o.person.root.position.z, mine: false });
    let share = false;
    list.forEach((b, i) => {
      for (const p of pushers) {
        const dx = b.x - p.x; const dz = b.z - p.z;
        const d = Math.hypot(dx, dz) || 0.01;
        const min = R + stage.world.radius;
        if (d >= min) continue;
        const speed = Math.max(2.2, Math.hypot(b.vx, b.vz), p.mine ? 3.6 : 3);
        b.vx = (dx / d) * speed;
        b.vz = (dz / d) * speed;
        if (p.mine) b.mine = true;
        if (p.mine && time - b.sent > 0.18) {
          b.sent = time;
          stage.presence.ball({ i, x: b.x, z: b.z, vx: b.vx, vz: b.vz });
        }
      }
      const nx = b.x + b.vx * dt;
      if (stage.world.blocked(nx, 0.01, b.z, R) || Math.abs(nx) > 8.75) b.vx *= -0.7; else b.x = nx;
      const nz = b.z + b.vz * dt;
      if (stage.world.blocked(b.x, 0.01, nz, R) || nz > 7.75 || nz < -6.75) b.vz *= -0.7; else b.z = nz;
      const v = Math.hypot(b.vx, b.vz);
      if (v > 0.02) {
        axis.set(b.vz / v, 0, -b.vx / v);
        b.mesh.quaternion.premultiply(spin.setFromAxisAngle(axis, (v * dt) / R));
      }
      const drag = Math.max(0, 1 - dt * 1.3);
      b.vx *= drag; b.vz *= drag;
      b.mesh.position.set(b.x, R, b.z);
      if (b.mine && v < 0.05) share = true;
    });
    if (share && time - shared > 1) {
      shared = time;
      for (const b of list) if (b.mine && Math.hypot(b.vx, b.vz) < 0.05) { b.mine = false; b.vx = 0; b.vz = 0; }
      sync.set('lby.balls', list.map((b) => [Math.round(b.x * 100) / 100, Math.round(b.z * 100) / 100]));
    }
  }));
}

export function buildDecor(ctx) {
  fireplace(ctx);
  steam(ctx, sofas(ctx).map(([x, z]) => [x, z]));
  cat(ctx);
  windows(ctx);
  tree(ctx);
  furniture(ctx);
  balls(ctx);
}
