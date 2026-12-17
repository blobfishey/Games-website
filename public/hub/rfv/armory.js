import { h } from '../../js/core/ui.js';
import { store } from '../../js/core/net.js';
import { buildGun, disposeGun, gunMotion } from '../../games/runfromverity/engine/figures.js';
import { GUNS, ORDER } from '../../games/runfromverity/engine/guns.js';
import { makeFlashbang, makeNoisemaker, makeShield, makeGoggles, makeLaptop } from '../../games/runfromverity/engine/gearmodels.js';
import { disposeTree } from '../kit.js';
import { C, PI, bake, sign, floorPatch, tagSprite, rugDraw } from './build.js';
import { nearest } from './uses.js';

const RACK = [['carbine', 'pistol', 'revolver'], ['shotgun', 'rifle', 'minigun'], ['flamer', 'sniper', 'rpg']];

function placeGun(ctx, id, at, kit = null) {
  const { T, batch } = ctx;
  let gun = null;
  try {
    gun = buildGun(T, null, id, kit ? { kit, lo: true } : {});
    bake(T, batch, gun.group, { lift: 1.55, ...at });
  } catch (err) {
    console.warn('armory gun', id, err);
  }
  if (gun) disposeGun(gun);
}

function floor(ctx) {
  floorPatch(ctx, -7.6, 0.6, 4.8, 9.6, (g, w, hh) => {
    g.fillStyle = '#4b4742'; g.fillRect(0, 0, w, hh);
    const tones = ['#6b655e', '#5f5952', '#747068', '#645f58'];
    for (let row = 0; row < 8; row++) {
      for (let col = -1; col < 4; col++) {
        const x = col * (w / 4) + (row % 2) * (w / 8);
        g.fillStyle = tones[(row * 3 + col + 4) % 4];
        g.fillRect(x + 2, row * (hh / 8) + 2, w / 4 - 4, hh / 8 - 4);
      }
    }
    g.strokeStyle = '#e9b65c'; g.lineWidth = 8; g.strokeRect(4, 4, w - 8, hh - 8);
  }, { size: 512 });
}

function frame(ctx) {
  const { batch, room, bulbs } = ctx;
  for (const z of [-4.2, 5.4]) {
    batch.box(0.3, 4.4, 0.3, C.woodDark, -5.3, 2.2, z);
    batch.box(0.4, 0.16, 0.4, C.iron, -5.3, 0.08, z);
    batch.box(4.55, 0.24, 0.22, C.woodDark, -7.6, 3.62, z);
    room.solid(-5.46, 0, z - 0.16, -5.14, 4.4, z + 0.16);
    for (const x of [-6.4, -7.6, -8.8]) batch.box(0.1, 0.1, 0.24, C.iron, x, 3.62, z);
  }
  batch.box(0.22, 0.26, 9.6, C.woodDark, -5.3, 3.62, 0.6);
  for (let i = 0; i <= 22; i++) {
    const z = -4.1 + i * 0.43;
    bulbs.push([-5.17, 3.42 - Math.abs(Math.sin(i * PI / 4.4)) * 0.14, z, ['#ff4d4d', '#ffd36b', '#4ddc7c', '#fff2d0'][i % 4]]);
  }
  sign(ctx, [{ text: '⚔️ THE ARMORY ⚔️', size: 78 }], { x: -5.13, y: 4.02, z: 0.6, ry: PI / 2, w: 3.1, h: 0.66, px: 760, py: 162, bg: '#2a2622' });
}

function rack(ctx) {
  const { batch, room } = ctx;
  batch.box(0.14, 2.7, 6.4, 0xc7a578, -9.93, 1.95, 0.4);
  for (let i = 0; i <= 16; i++) batch.box(0.02, 2.7, 0.03, 0x9a7446, -9.85, 1.95, -2.8 + i * 0.4);
  for (const y of [0.58, 3.34]) batch.box(0.12, 0.1, 6.6, C.iron, -9.85, y, 0.4);
  const z0 = -1.75;
  RACK.forEach((row, r) => {
    const y = 2.85 - r * 0.8;
    row.forEach((id, i) => {
      if (!GUNS[id] || !ORDER.includes(id)) return;
      const z = z0 + i * 2.15;
      for (const dz of [-0.28, 0.3]) {
        batch.box(0.2, 0.04, 0.05, C.iron, -9.76, y - 0.14, z + dz);
        batch.box(0.03, 0.1, 0.05, C.iron, -9.67, y - 0.1, z + dz);
      }
      placeGun(ctx, id, { x: -9.66, y, z, scale: 1.7 });
    });
  });
  RACK.forEach((row, r) => {
    row.forEach((id, i) => {
      if (!GUNS[id]) return;
      sign(ctx, [{ text: GUNS[id].short || GUNS[id].name, size: 40 }], { x: -9.82, y: 2.5 - r * 0.8, z: z0 + i * 2.15, ry: PI / 2, w: 0.62, h: 0.15, px: 300, py: 72, bg: '#f1e4c8', fg: '#3a2416', edge: '#c9964a' });
    });
  });
  winterMount(ctx);
  room.solid(-10, 0, -2.9, -9.6, 0.9, 3.7);
  for (let i = 0; i < 6; i++) {
    const z = -2.5 + i * 1.16;
    batch.box(0.46, 0.44, 0.9, i % 2 ? 0x55603a : 0x4b5533, -9.74, 0.22, z);
    batch.box(0.48, 0.05, 0.92, C.iron, -9.74, 0.45, z);
    batch.box(0.01, 0.1, 0.4, C.gold, -9.5, 0.26, z);
  }
}

function winterMount(ctx) {
  const { T, room, stage } = ctx;
  if (!GUNS.accel) return;
  const group = new T.Group();
  group.name = 'winter-mount';
  const mat = new T.MeshStandardMaterial({ color: 0x3b3b40, roughness: 0.6, metalness: 0.4 });
  for (const dz of [-0.4, 0.4]) {
    const brace = new T.Mesh(new T.BoxGeometry(0.18, 0.05, 0.06), mat);
    brace.position.set(-9.78, 3.72, 0.4 + dz);
    group.add(brace);
  }
  let gun = null;
  try {
    gun = buildGun(T, null, 'accel', { lo: true });
    gun.group.position.set(-9.62, 3.86, 0.4);
    gun.group.scale.setScalar(1.7);
    group.add(gun.group);
  } catch (err) {
    console.warn('armory winter gun', err);
  }
  const tag = sign(ctx, [{ text: `⚡ ${GUNS.accel.short} · WINTER ❄️`, size: 36 }], { x: -9.82, y: 3.5, z: 0.4, ry: PI / 2, w: 0.9, h: 0.15, px: 480, py: 72, bg: '#1f2a44', fg: '#e8d7ff', edge: '#7e5cd6' });
  const show = () => { const on = Boolean(store.state.season && store.state.season.id === GUNS.accel.season); group.visible = on; tag.visible = on; };
  show();
  room.group.add(group);
  stage.onDispose(store.on('season', show));
  if (gun) {
    const motion = gunMotion(gun);
    stage.onDispose(stage.engine.onUpdate((dt, time) => {
      if (!group.visible) return;
      motion.accel(0.5 + Math.sin(time * 1.4) * 0.35);
      motion.update(dt);
    }));
    stage.onDispose(() => disposeGun(gun));
  }
}

function crates(ctx) {
  const { batch, room } = ctx;
  const crate = (x, y, z, s, ry, color = 0x9a7446) => {
    batch.box(s, s, s, color, x, y + s / 2, z, { ry });
    for (const dy of [0.06, s - 0.06]) batch.box(s + 0.02, 0.07, s + 0.02, C.woodDark, x, y + dy, z, { ry });
  };
  crate(-9.45, 0, 4.75, 0.8, 0.1);
  crate(-8.6, 0, 4.95, 0.62, -0.25, 0x8a6a3c);
  crate(-9.4, 0.8, 4.75, 0.55, -0.15, 0x8a6a3c);
  crate(-5.95, 0, -3.65, 0.6, 0.3);
  room.solid(-9.95, 0, 4.3, -8.2, 1.4, 5.35);
  room.solid(-6.3, 0, -4, -5.6, 0.6, -3.3);
  sign(ctx, [{ text: 'VERITY-PROOF', size: 44 }, { text: 'do not shake', size: 30 }], { x: -8.6, y: 0.33, z: 5.3, ry: 0, w: 0.52, h: 0.27, px: 320, py: 168, bg: '#c7a46b', fg: '#4a1a10', edge: '#4a2a18' });
  sign(ctx, [{ text: '📦 AMMO', size: 62 }], { x: -5.95, y: 0.32, z: -3.32, ry: 0.3, w: 0.46, h: 0.16, px: 320, py: 112, bg: '#c7a46b', fg: '#4a1a10', edge: '#4a2a18' });
  for (let i = 0; i < 12; i++) batch.cyl(0.028, 0.028, 0.11, C.gold, -6.1 + (i % 4) * 0.1, 0.66, -3.75 + Math.floor(i / 4) * 0.1);
}

function range(ctx) {
  const { T, batch, room, kit, stage } = ctx;
  const target = kit.texture(256, 256, (g, w) => {
    const rings = ['#f4efe2', '#1f2630', '#2f62b8', '#c8202f', '#ffd23a'];
    rings.forEach((color, i) => { g.fillStyle = color; g.beginPath(); g.arc(w / 2, w / 2, 124 - i * 25, 0, PI * 2); g.fill(); });
    g.fillStyle = '#160b06';
    for (const [x, y] of [[96, 118], [142, 141], [151, 96], [188, 160]]) { g.beginPath(); g.arc(x, y, 6, 0, PI * 2); g.fill(); }
  });
  for (const [x, z, s] of [[-9.0, -3.9, 1.0], [-7.6, -4.05, 0.78]]) {
    const face = kit.panel(s, s, target, { lit: true, clear: true });
    face.position.set(x, 1.35, z + 0.07);
    room.group.add(face);
    batch.cyl(s / 2 + 0.03, s / 2 + 0.03, 0.08, 0xc7a46b, x, 1.35, z, { rx: PI / 2, seg: 24 });
    for (const dx of [-0.25, 0.25]) batch.box(0.06, 1.5, 0.06, C.wood, x + dx * s, 0.7, z - 0.1, { rz: dx * 0.3 });
  }
  room.solid(-9.6, 0, -4.2, -7.1, 1.9, -3.75);

  const tx = -8.35;
  batch.cyl(0.03, 0.03, 1.05, C.iron, tx, 0.52, -1.9);
  for (const a of [0, 2.1, 4.2]) batch.cyl(0.02, 0.02, 0.66, C.iron, tx + Math.sin(a) * 0.18, 0.3, -1.9 + Math.cos(a) * 0.18, { rz: -Math.sin(a) * 0.55, rx: Math.cos(a) * 0.55 });
  placeGun(ctx, 'carbine', { x: tx, y: 1.14, z: -1.9, ry: 0.3, scale: 1.15 });
  room.solid(tx - 0.3, 0, -2.2, tx + 0.3, 1.25, -1.6);

  const beam = (a, b, color, r = 0.006) => {
    const from = new T.Vector3(...a);
    const to = new T.Vector3(...b);
    const len = from.distanceTo(to);
    const mesh = new T.Mesh(new T.CylinderGeometry(r, r, len, 6, 1, true), new T.MeshBasicMaterial({ color, transparent: true, opacity: 0.85, blending: T.AdditiveBlending, depthWrite: false }));
    mesh.position.copy(from).add(to).multiplyScalar(0.5);
    mesh.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), to.sub(from).normalize());
    room.group.add(mesh);
    return mesh;
  };
  const sight = beam([tx - 0.14, 1.15, -2.45], [-8.99, 1.36, -3.8], 0xff2a2a);
  const dot = new T.Mesh(new T.SphereGeometry(0.028, 8, 6), new T.MeshBasicMaterial({ color: 0xff5a4a }));
  dot.position.set(-8.99, 1.36, -3.81);
  room.group.add(dot);

  const post = (z) => {
    batch.box(0.12, 1.5, 0.12, C.iron, -6.0, 0.75, z);
    batch.box(0.24, 0.06, 0.24, C.iron, -6.0, 0.03, z);
    for (const y of [0.45, 0.85, 1.25]) batch.box(0.14, 0.07, 0.14, C.red, -6.0, y, z, { lit: false });
    room.solid(-6.1, 0, z - 0.1, -5.9, 1.5, z + 0.1);
  };
  post(-2.9);
  post(-1.3);
  const wires = [
    beam([-6, 0.45, -2.9], [-6, 0.85, -1.3], 0xff3030),
    beam([-6, 0.85, -2.9], [-6, 1.25, -1.3], 0xff3030),
    beam([-6, 1.25, -2.9], [-6, 0.45, -1.3], 0x35ff7a),
  ];
  stage.onDispose(stage.engine.onUpdate((_dt, time) => {
    wires.forEach((w, i) => { w.material.opacity = 0.6 + Math.sin(time * 7 + i * 2) * 0.25; });
    sight.material.opacity = 0.55 + Math.sin(time * 11) * 0.2;
  }));
}

function bench(ctx) {
  const { T, batch, room, act } = ctx;
  const z = 3.75;
  batch.box(2.6, 0.12, 0.85, C.woodLight, -7.5, 0.96, z + 0.7);
  for (const dx of [-1.2, 1.2]) for (const dz of [-0.34, 0.34]) batch.box(0.12, 0.92, 0.12, C.woodDark, -7.5 + dx, 0.46, z + 0.7 + dz);
  batch.box(2.4, 0.06, 0.7, C.woodDark, -7.5, 0.34, z + 0.7);
  room.solid(-8.85, 0, z + 0.25, -6.15, 1.05, z + 1.15);
  batch.box(2.5, 1.15, 0.06, 0x3d4a3a, -7.5, 1.8, z + 1.16);
  for (let i = 0; i < 4; i++) {
    batch.box(0.05, 0.45, 0.04, C.steel, -8.4 + i * 0.22, 1.85, z + 1.1);
    batch.box(0.09, 0.14, 0.06, i % 2 ? C.red : 0xd8a83a, -8.4 + i * 0.22, 1.58, z + 1.1);
  }
  batch.torus(0.2, 0.025, C.iron, -6.8, 1.9, z + 1.1);
  batch.box(0.4, 0.09, 0.07, C.steel, -6.8, 1.6, z + 1.1, { rz: 0.5 });
  placeGun(ctx, 'rifle', { x: -7.75, y: 1.09, z: z + 0.62, ry: PI / 2, rz: PI / 2, scale: 1.05 }, { optic: 'scope4', laser: 'green', muzzle: 'supp', grip: 'vert' });
  for (let i = 0; i < 9; i++) batch.cyl(0.016, 0.016, 0.07, C.gold, -6.9 + (i % 3) * 0.07, 1.06, z + 0.5 + Math.floor(i / 3) * 0.07);
  batch.box(0.09, 0.22, 0.13, C.iron, -6.55, 1.09, z + 0.85, { rz: PI / 2, ry: 0.4 });
  batch.cyl(0.11, 0.13, 0.05, C.iron, -8.6, 1.04, z + 0.9);
  batch.cyl(0.016, 0.016, 0.4, C.iron, -8.6, 1.24, z + 0.9, { rz: -0.3 });
  batch.cone(0.13, 0.15, C.green, -8.48, 1.42, z + 0.88, { rz: 0.7 });
  batch.ball(0.045, 0xfff2c0, -8.45, 1.37, z + 0.88, { lit: false });

  batch.box(0.4, 0.06, 2.3, C.woodDark, -9.7, 1.0, 4.0);
  const shelf = [
    [makeFlashbang, { x: -9.66, y: 1.1, z: 3.1, scale: 1.9 }],
    [makeNoisemaker, { x: -9.66, y: 1.1, z: 3.55, ry: PI / 2, scale: 1.7 }],
    [makeGoggles, { x: -9.66, y: 1.12, z: 4.1, ry: PI / 2, scale: 1.5 }],
    [makeLaptop, { x: -9.66, y: 1.05, z: 4.7, ry: PI / 2, scale: 1.1 }],
  ];
  for (const [make, at] of shelf) {
    try {
      const model = make(T, null);
      bake(T, batch, model, { lift: 1.3, ...at });
      disposeTree(model);
    } catch (err) {
      console.warn('armory gear', err);
    }
  }
  try {
    const shield = makeShield(T, null);
    shield.position.set(-9.55, 0.62, -3.3);
    shield.rotation.y = -PI / 2 + 0.25;
    room.group.add(shield);
  } catch (err) {
    console.warn('armory shield', err);
  }
  sign(ctx, [{ text: '🔧 Gunsmith bench', size: 52 }], { x: -7.5, y: 2.6, z: z + 1.12, ry: PI, w: 1.7, h: 0.34, px: 560, py: 112, bg: '#2a2622' });
  room.spot({ x: -7.5, y: 1.1, z: z + 0.4, r: 1.7, label: 'Open the Gunsmith', use: act.gunsmith });
}

function keeper(ctx) {
  const { T, batch, room, kit, stage, act } = ctx;
  const x = -7.75;
  const z = 0.7;

  batch.box(0.62, 1.0, 2.3, C.wood, -6.7, 0.5, z);
  batch.box(0.8, 0.09, 2.5, C.woodDark, -6.7, 1.04, z);
  for (const dz of [-0.72, 0, 0.72]) batch.box(0.03, 0.66, 0.56, C.woodDark, -6.38, 0.48, z + dz);
  room.solid(-7.08, 0, z - 1.26, -6.3, 1.1, z + 1.26);
  placeGun(ctx, 'pistol', { x: -6.62, y: 1.13, z: z - 0.75, ry: 0.5, rz: PI / 2, scale: 1.25 });
  batch.cyl(0.07, 0.06, 0.14, C.red, -6.55, 1.16, z + 0.85);
  batch.torus(0.04, 0.012, C.red, -6.55, 1.16, z + 0.93, { ry: PI / 2 });
  batch.box(0.3, 0.03, 0.4, C.cream, -6.66, 1.1, z + 0.35, { ry: 0.2 });
  batch.cyl(0.09, 0.11, 0.07, C.gold, -6.55, 1.12, z - 0.25);
  batch.ball(0.03, C.gold, -6.55, 1.18, z - 0.25);
  floorPatch(ctx, -7.75, z, 0.9, 1.5, rugDraw('#7c1220', '#f1e4c8', '#e9b65c'), { lift: 0.02 });

  const npc = new T.Group();
  npc.position.set(x, 0, z);
  npc.rotation.y = PI / 2;
  room.group.add(npc);
  const body = kit.batch();
  const SKIN = 0xe0a87e;
  const SWEATER = 0x5d6b3a;
  const APRON = 0x7a4a28;
  for (const s of [-1, 1]) {
    body.cyl(0.11, 0.12, 0.66, 0x4a3b30, s * 0.15, 0.45, 0);
    body.box(0.22, 0.16, 0.34, 0x2a1c14, s * 0.15, 0.08, 0.05);
  }
  body.cyl(0.28, 0.33, 0.66, SWEATER, 0, 1.08, 0, { seg: 14 });
  body.ball(0.3, SWEATER, 0, 1.38, 0, { sy: 0.6, seg: 14 });
  body.box(0.46, 0.72, 0.05, APRON, 0, 0.92, 0.31);
  body.box(0.3, 0.2, 0.05, APRON, 0, 1.36, 0.28);
  for (const s of [-1, 1]) body.box(0.04, 0.34, 0.03, 0x54321a, s * 0.14, 1.5, 0.23, { rx: -0.4 });
  body.box(0.34, 0.2, 0.03, 0x60381c, 0, 0.8, 0.345);
  body.box(0.03, 0.18, 0.03, C.steel, -0.09, 0.92, 0.36);
  body.box(0.03, 0.14, 0.03, 0xd8a83a, -0.02, 0.9, 0.36);
  body.cyl(0.35, 0.35, 0.07, 0x3a2414, 0, 0.86, 0, { seg: 14 });
  body.box(0.09, 0.07, 0.03, C.gold, 0.22, 0.86, 0.29, { ry: 0.6 });
  body.cyl(0.095, 0.1, 0.34, SWEATER, -0.36, 1.26, 0.04, { rz: -0.35 });
  body.cyl(0.07, 0.085, 0.36, SKIN, -0.36, 1.06, 0.22, { rx: 1.15, rz: 0.3 });
  body.ball(0.085, SKIN, -0.29, 1.08, 0.41);
  body.build(npc);

  const arm = new T.Group();
  arm.position.set(0.32, 1.38, 0.02);
  const ab = kit.batch();
  ab.cyl(0.095, 0.1, 0.34, SWEATER, 0.05, -0.11, 0.02, { rz: 0.35 });
  ab.cyl(0.07, 0.085, 0.36, SKIN, 0.04, -0.3, 0.2, { rx: -1.15, rz: -0.3 });
  ab.ball(0.085, SKIN, -0.02, -0.28, 0.39);
  ab.box(0.2, 0.03, 0.16, 0xd8d2c4, -0.07, -0.24, 0.41, { rz: 0.3 });
  ab.build(arm);
  npc.add(arm);

  const head = new T.Group();
  head.position.set(0, 1.66, 0);
  const hb = kit.batch();
  const BEARD = 0xb65a24;
  hb.ball(0.19, SKIN, 0, 0.04, 0, { seg: 16, rings: 12 });
  hb.ball(0.05, 0xd08a68, 0, 0.03, 0.19);
  for (const s of [-1, 1]) {
    hb.ball(0.04, SKIN, s * 0.19, 0.03, -0.01);
    hb.ball(0.026, 0x2a1a10, s * 0.07, 0.08, 0.172);
    hb.ball(0.008, 0xffffff, s * 0.062, 0.09, 0.196, { lit: false });
    hb.box(0.085, 0.028, 0.03, BEARD, s * 0.072, 0.135, 0.175, { rz: -s * 0.12 });
    hb.ball(0.075, BEARD, s * 0.055, -0.035, 0.175, { sx: 1.35, sy: 0.55, sz: 0.6 });
    hb.ball(0.09, BEARD, s * 0.13, -0.07, 0.07);
  }
  for (const [bx, by, bz, r] of [[0, -0.12, 0.12, 0.12], [-0.09, -0.13, 0.1, 0.09], [0.09, -0.13, 0.1, 0.09], [0, -0.21, 0.1, 0.09], [0, -0.27, 0.08, 0.055]]) hb.ball(r, BEARD, bx, by, bz);
  hb.ball(0.2, C.red, 0, 0.14, -0.015, { sy: 0.82, seg: 16 });
  hb.cyl(0.2, 0.2, 0.07, C.redDark, 0, 0.15, -0.005, { seg: 18 });
  hb.ball(0.07, C.snow, 0, 0.32, -0.03);
  for (const s of [-1, 1]) {
    hb.torus(0.05, 0.014, C.iron, s * 0.065, 0.19, 0.185);
    hb.cyl(0.042, 0.042, 0.012, 0x7fd8e8, s * 0.065, 0.19, 0.183, { rx: PI / 2 });
  }
  hb.box(0.03, 0.02, 0.02, C.iron, 0, 0.19, 0.19);
  hb.build(head);
  npc.add(head);

  const tag = tagSprite(T, 'Bramble · Armory');
  tag.position.set(x, 2.3, z);
  room.group.add(tag);
  room.solid(x - 0.4, 0, z - 0.4, x + 0.4, 1.9, z + 0.4);

  stage.onDispose(stage.engine.onUpdate((dt, time) => {
    arm.rotation.x = Math.sin(time * 5) * 0.09;
    arm.rotation.z = Math.cos(time * 5) * 0.05;
    const p = nearest(stage, x, z, 5);
    const near = Boolean(p);
    const want = near ? Math.max(-0.9, Math.min(0.9, Math.atan2(p.x - x, p.z - z) - PI / 2)) : Math.sin(time * 0.4) * 0.2;
    head.rotation.y += (want - head.rotation.y) * Math.min(1, dt * 4);
  }));

  const menu = () => {
    const pick = (fn) => () => { stage.overlay.close(); fn(); };
    const wallet = store.state.wallet;
    stage.overlay.open({
      title: '⚔️ Bramble, keeper of the armory',
      body: h('div.hub-menu',
        h('p.muted', '“Mind the lasers. What can I fix you up with before he comes looking?”'),
        h('button.btn.btn-lg.btn-go', { type: 'button', 'data-autofocus': '1', onclick: pick(act.tree) }, '🧬 Upgrade Development'),
        h('button.btn.btn-lg', { type: 'button', onclick: pick(act.gunsmith) }, '🔧 Gunsmith'),
        h('button.btn.btn-lg', { type: 'button', onclick: pick(act.loadout) }, '🎒 What you\'re bringing'),
        wallet && h('p.hint', `You have $${wallet.money.toLocaleString()} to spend.`)),
    });
  };
  room.spot({ x: -6.7, y: 1.3, z, r: 2.1, label: 'Talk to Bramble (armory)', use: menu });
  room.spot({ x: -9.2, y: 1.7, z: -1.75, r: 1.9, label: 'Browse the gun wall', use: act.tree });
  room.spot({ x: -9.2, y: 1.7, z: 2.3, r: 1.9, label: 'Browse the gun wall', use: act.tree });
}

export function buildArmory(ctx) {
  ctx.glow({ at: [-7.3, 3, 0.6], color: '#cfe0ff', power: 0.34, range: 5.2 });
  for (const z of [-1.8, 2.6]) {
    ctx.glow({ at: [-7.6, 2.6, z], color: '#dfeaff', power: 0.55, range: 3.4 });
    ctx.halo(-7.6, 3.3, z, '#fff2c8', 0.55);
  }
  ctx.glow({ at: [-9.2, 1.9, 0.4], color: '#ffb060', power: 0.4, range: 3.2 });
  ctx.glow({ at: [-6, 0.9, -2.1], color: '#ff2a2a', power: 1, range: 2.2 });
  ctx.glow({ at: [-7.6, 1.9, 4.3], color: '#ffb466', power: 0.5, range: 2.6 });
  for (const z of [-1.8, 2.6]) {
    ctx.batch.cyl(0.012, 0.012, 0.9, C.iron, -7.6, 3.95, z);
    ctx.batch.cone(0.24, 0.2, C.green, -7.6, 3.44, z, { seg: 14 });
    ctx.batch.ball(0.09, 0xfff2c8, -7.6, 3.34, z, { lit: false });
  }
  floor(ctx);
  frame(ctx);
  rack(ctx);
  crates(ctx);
  range(ctx);
  bench(ctx);
  keeper(ctx);
}
