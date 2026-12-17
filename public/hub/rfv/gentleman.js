import { C, PI, FONT, sign, floorPatch, tagSprite, rugDraw } from './build.js';
import { nearest } from './uses.js';

const SKIN = 0xecc9b0;
const HAIR = 0xf2f2ee;
const VELVET = 0x6d1830;
const CHAIR = 0x2e4b3a;
const BILL = 0x5f9a5c;
const BAND = 0xf1e4c8;

function money(batch, x, y, z, layers, ry = 0) {
  for (let i = 0; i < layers; i++) {
    const turn = ry + Math.sin(i * 7.3 + x * 3) * 0.09;
    batch.box(0.24, 0.028, 0.12, i % 2 ? BILL : 0x6fae68, x, y + 0.016 + i * 0.031, z, { ry: turn });
    batch.box(0.045, 0.03, 0.122, BAND, x, y + 0.016 + i * 0.031, z, { ry: turn });
  }
}

function coins(batch, x, y, z, stacks, seed = 1) {
  for (let i = 0; i < stacks; i++) {
    const a = i * 2.4 + seed;
    const r = 0.035 + (i % 3) * 0.035;
    const n = 1 + ((i * 7 + seed * 3) % 5);
    for (let k = 0; k < n; k++) batch.cyl(0.028, 0.028, 0.011, k % 2 ? C.gold : 0xf0c252, x + Math.cos(a) * r, y + 0.006 + k * 0.012, z + Math.sin(a) * r, { seg: 10 });
  }
}

function bag(ctx, x, z, s) {
  const { batch } = ctx;
  batch.ball(0.2 * s, 0xbfa06a, x, 0.18 * s, z, { sy: 0.95, seg: 12 });
  batch.cone(0.12 * s, 0.18 * s, 0xbfa06a, x, 0.4 * s, z, { seg: 10 });
  batch.torus(0.055 * s, 0.018 * s, C.red, x, 0.42 * s, z, { rx: PI / 2 });
  batch.cone(0.07 * s, 0.08 * s, 0xa98b58, x, 0.5 * s, z, { rx: PI, seg: 8 });
  sign(ctx, [{ text: '$', size: 90 }], { x, y: 0.19 * s, z: z + 0.205 * s, w: 0.17 * s, h: 0.19 * s, px: 112, py: 128, bg: '#bfa06a', edge: '#bfa06a', fg: '#2d4a22' });
}

function surroundings(ctx) {
  const { T, batch, room, kit } = ctx;
  floorPatch(ctx, 7.6, -5.9, 4.4, 3.8, rugDraw('#5c0f22', '#d9a441', '#2e4b3a'), { lift: 0.013 });

  batch.box(0.9, 1.0, 0.6, 0x3b4046, 5.75, 0.5, -7.65);
  batch.box(0.74, 0.84, 0.03, 0x24272c, 5.75, 0.5, -7.34);
  batch.box(0.05, 0.86, 0.66, 0x4b5159, 6.3, 0.5, -7.05, { ry: -0.5 });
  batch.torus(0.1, 0.022, C.gold, 6.34, 0.55, -6.99, { ry: -0.5 + PI / 2 });
  for (const [dx, y] of [[-0.18, 0.2], [0.04, 0.2], [-0.07, 0.3], [0.17, 0.2], [-0.12, 0.62], [0.1, 0.62]]) batch.box(0.2, 0.09, 0.11, 0xf0c252, 5.75 + dx, y, -7.3);
  batch.box(0.66, 0.03, 0.04, C.iron, 5.75, 0.55, -7.3);
  money(batch, 5.55, 1.0, -7.62, 5, 0.2);
  money(batch, 5.9, 1.0, -7.7, 3, -0.3);
  room.solid(5.3, 0, -8, 6.45, 1.1, -7.0);

  bag(ctx, 6.75, -7.6, 1.15);
  bag(ctx, 9.55, -5.05, 1.0);
  bag(ctx, 9.6, -4.55, 0.75);

  const portrait = kit.panel(1.05, 1.3, kit.texture(256, 320, (g, w, h) => {
    const sky = g.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, '#3a2a40'); sky.addColorStop(1, '#1c1420');
    g.fillStyle = sky; g.fillRect(0, 0, w, h);
    g.fillStyle = '#6d1830'; g.beginPath(); g.ellipse(128, 320, 110, 130, 0, 0, PI * 2); g.fill();
    g.fillStyle = '#ecc9b0'; g.beginPath(); g.ellipse(128, 140, 58, 70, 0, 0, PI * 2); g.fill();
    g.fillStyle = '#f2f2ee';
    for (const x of [66, 190]) { g.beginPath(); g.ellipse(x, 140, 20, 34, 0, 0, PI * 2); g.fill(); }
    g.beginPath(); g.ellipse(100, 180, 34, 13, 0.35, 0, PI * 2); g.ellipse(156, 180, 34, 13, -0.35, 0, PI * 2); g.fill();
    g.fillStyle = '#14100e'; g.fillRect(70, 62, 116, 14); g.fillRect(92, 14, 72, 52);
    g.fillStyle = '#2a1a10';
    for (const x of [106, 150]) { g.beginPath(); g.arc(x, 130, 5, 0, PI * 2); g.fill(); }
    g.strokeStyle = '#ffd36b'; g.lineWidth = 4; g.beginPath(); g.arc(150, 130, 17, 0, PI * 2); g.stroke();
    g.beginPath(); g.moveTo(166, 138); g.quadraticCurveTo(190, 190, 160, 250); g.stroke();
    g.fillStyle = '#ffd36b'; g.font = `600 22px ${FONT}`; g.textAlign = 'center'; g.fillText('A. PENNIWORTH', 128, 302);
  }), { lit: true });
  portrait.position.set(8.35, 2.6, -7.97);
  room.group.add(portrait);
  for (const y of [1.91, 3.29]) batch.box(1.25, 0.1, 0.07, C.gold, 8.35, y, -7.97);
  for (const x of [7.77, 8.93]) batch.box(0.1, 1.45, 0.07, C.gold, x, 2.6, -7.97);
  sign(ctx, [{ text: '💰 Missions', size: 70 }], { x: 6.3, y: 2.75, z: -7.96, w: 1.5, h: 0.46, px: 450, py: 138, bg: '#3a1020' });

  batch.cyl(0.015, 0.015, 0.8, C.gold, 7.6, 4.0, -5.9);
  batch.torus(0.42, 0.03, C.gold, 7.6, 3.52, -5.9, { rx: PI / 2, seg: 28 });
  batch.ball(0.09, C.gold, 7.6, 3.6, -5.9);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * PI * 2;
    const x = 7.6 + Math.cos(a) * 0.42;
    const z = -5.9 + Math.sin(a) * 0.42;
    batch.cyl(0.025, 0.025, 0.14, C.cream, x, 3.6, z);
    batch.cone(0.022, 0.07, 0xffc24a, x, 3.71, z, { lit: false, seg: 6 });
    batch.ball(0.028, 0xcfeaff, x, 3.42, z, { lit: false });
  }
  ctx.glow({ at: [7.6, 3, -5.8], color: '#ffc64a', power: 0.95, range: 4.6 });
  ctx.glow({ at: [6.2, 0.9, -6.9], color: '#ffd040', power: 0.45, range: 2.2 });
  ctx.glow({ at: [9.3, 0.8, -5.3], color: '#ffb030', power: 0.4, range: 2 });
  ctx.halo(7.6, 3.7, -5.9, '#ffd488', 0.8);

  batch.cyl(0.36, 0.36, 0.06, C.woodDark, 7.1, 0.66, -7.05, { seg: 18 });
  batch.cyl(0.04, 0.05, 0.64, C.wood, 7.1, 0.32, -7.05);
  batch.cyl(0.24, 0.28, 0.05, C.woodDark, 7.1, 0.03, -7.05);
  batch.cyl(0.17, 0.17, 0.025, 0x17120f, 6.98, 0.71, -7.14, { seg: 18 });
  batch.cyl(0.11, 0.11, 0.24, 0x17120f, 6.98, 0.84, -7.14, { seg: 18 });
  batch.cyl(0.114, 0.114, 0.045, C.red, 6.98, 0.76, -7.14, { seg: 18 });
  money(batch, 7.28, 0.69, -7.02, 3, 0.8);
  coins(batch, 7.08, 0.69, -6.86, 9, 2);
  room.solid(6.72, 0, -7.45, 7.45, 0.8, -6.68);

  coins(batch, 9.2, 0, -5.55, 14, 5);
  coins(batch, 6.35, 0, -6.6, 7, 9);
  money(batch, 9.35, 0, -5.9, 6, 0.4);
  money(batch, 9.05, 0, -6.05, 3, -0.2);
  money(batch, 6.1, 0, -6.85, 4, 1.2);
}

export function buildGentleman(ctx) {
  surroundings(ctx);
  const { T, room, kit, stage, act, news } = ctx;
  const at = { x: 8.35, z: -6.45 };
  const turn = -PI / 4;
  const seat = new T.Group();
  seat.position.set(at.x, 0, at.z);
  seat.rotation.y = turn;
  room.group.add(seat);

  const b = kit.batch();
  b.box(1.15, 0.28, 0.95, CHAIR, 0, 0.34, 0);
  b.box(0.92, 0.13, 0.75, 0x3d6350, 0, 0.52, 0.04);
  b.box(1.0, 1.35, 0.22, CHAIR, 0, 1.12, -0.46, { rx: -0.08 });
  b.cyl(0.11, 0.11, 1.02, CHAIR, 0, 1.82, -0.53, { rz: PI / 2 });
  for (const s of [-1, 1]) {
    b.box(0.16, 0.6, 0.34, CHAIR, s * 0.58, 1.42, -0.34, { ry: -s * 0.45 });
    b.box(0.2, 0.46, 0.9, CHAIR, s * 0.62, 0.6, -0.02);
    b.cyl(0.12, 0.12, 0.9, CHAIR, s * 0.62, 0.84, -0.02, { rx: PI / 2 });
    b.ball(0.035, C.gold, s * 0.62, 0.84, 0.44);
    for (const z of [-0.38, 0.38]) b.cyl(0.05, 0.035, 0.2, C.woodDark, s * 0.48, 0.1, z);
  }
  for (let i = 0; i < 9; i++) b.ball(0.022, C.gold, -0.32 + (i % 3) * 0.32, 1.25 + Math.floor(i / 3) * 0.22, -0.33 - Math.floor(i / 3) * 0.017);

  for (const s of [-1, 1]) {
    b.cyl(0.085, 0.095, 0.48, 0x6a6a72, s * 0.14, 0.66, 0.2, { rx: PI / 2 });
    b.cyl(0.06, 0.075, 0.5, 0x6a6a72, s * 0.14, 0.4, 0.46);
    b.box(0.15, 0.1, 0.27, C.red, s * 0.14, 0.09, 0.53);
    b.box(0.152, 0.104, 0.05, C.green, s * 0.14, 0.09, 0.53);
    b.ball(0.035, C.gold, s * 0.14, 0.15, 0.6);
  }
  b.box(0.46, 0.56, 0.28, VELVET, 0, 0.9, -0.1, { rx: 0.1 });
  b.ball(0.24, VELVET, 0, 1.13, -0.07, { sy: 0.55, sx: 1.05 });
  b.box(0.17, 0.42, 0.03, C.cream, 0, 0.94, 0.07, { rx: 0.1 });
  for (const s of [-1, 1]) b.box(0.07, 0.46, 0.035, C.gold, s * 0.12, 0.96, 0.072, { rx: 0.1, rz: -s * 0.18 });
  for (let i = 0; i < 3; i++) b.ball(0.018, C.gold, 0, 1.0 - i * 0.11, 0.1 - i * 0.011);
  b.box(0.1, 0.05, 0.04, C.green, 0, 1.17, 0.1);
  b.ball(0.028, C.green, 0, 1.17, 0.11);
  b.cyl(0.07, 0.08, 0.32, VELVET, -0.3, 0.98, -0.03, { rz: -0.35 });
  b.cyl(0.06, 0.068, 0.34, VELVET, -0.39, 0.88, 0.17, { rx: 1.35 });
  b.cyl(0.066, 0.066, 0.05, C.gold, -0.39, 0.91, 0.32, { rx: 1.35 });
  b.ball(0.062, SKIN, -0.39, 0.93, 0.39);
  b.cyl(0.022, 0.022, 1.0, 0x1c1210, -0.42, 0.52, 0.45, { rx: 0.08 });
  b.ball(0.055, C.gold, -0.41, 1.04, 0.41);
  b.cyl(0.07, 0.08, 0.32, VELVET, 0.3, 0.98, -0.03, { rz: 0.35 });
  b.cyl(0.06, 0.068, 0.32, VELVET, 0.36, 0.9, 0.16, { rx: 1.15, rz: 0.2 });
  b.cyl(0.066, 0.066, 0.05, C.gold, 0.33, 0.96, 0.29, { rx: 1.15 });
  b.ball(0.062, SKIN, 0.32, 0.99, 0.35);
  for (let i = 0; i < 5; i++) {
    const a = (i - 2) * 0.24;
    b.box(0.09, 0.2, 0.008, i % 2 ? BILL : 0x6fae68, 0.32 + Math.sin(a) * 0.1, 1.07 + Math.cos(a) * 0.04, 0.37 + i * 0.006, { rz: -a });
  }
  b.build(seat);

  const head = new T.Group();
  head.position.set(0, 1.4, -0.03);
  const hb = kit.batch();
  hb.cyl(0.055, 0.065, 0.1, SKIN, 0, -0.13, 0);
  hb.ball(0.16, SKIN, 0, 0.04, 0, { sy: 1.12, seg: 18, rings: 14 });
  hb.ball(0.046, 0xe0ac94, 0, 0.02, 0.165, { sy: 1.25 });
  for (const s of [-1, 1]) {
    hb.ball(0.045, SKIN, s * 0.162, 0.03, -0.01, { sx: 0.6, sy: 1.3 });
    hb.ball(0.018, 0x2a2420, s * 0.056, 0.075, 0.145);
    hb.box(0.085, 0.03, 0.035, HAIR, s * 0.064, 0.125, 0.142, { rz: s * 0.28 });
    hb.ball(0.07, HAIR, s * 0.068, -0.045, 0.15, { sx: 1.45, sy: 0.55, sz: 0.55 });
    hb.cone(0.028, 0.09, HAIR, s * 0.175, -0.035, 0.125, { rz: -s * 1.9, seg: 8 });
    for (const [dx, dy, dz, r] of [[0.14, 0.06, -0.05, 0.062], [0.155, 0.0, -0.06, 0.05], [0.11, 0.09, -0.11, 0.055]]) hb.ball(r, HAIR, s * dx, dy, dz);
  }
  hb.ball(0.075, HAIR, 0, 0.0, -0.14);
  for (const [x, y] of [[-0.03, 0.17], [0.025, 0.185], [-0.01, 0.15]]) hb.box(0.09, 0.005, 0.005, 0xcf9f86, x, y, 0.13);
  hb.box(0.06, 0.012, 0.01, 0x9a5a50, 0, -0.082, 0.147);
  hb.ball(0.045, HAIR, 0, -0.135, 0.11, { sy: 0.7 });
  hb.torus(0.042, 0.008, C.gold, 0.058, 0.074, 0.172);
  for (let i = 0; i < 11; i++) hb.ball(0.008, C.gold, 0.1 + Math.sin(i * 0.28) * 0.05, 0.06 - i * 0.028, 0.16 - i * 0.004);
  hb.build(head);
  seat.add(head);

  room.solid(at.x - 0.75, 0, at.z - 0.75, at.x + 0.75, 1.9, at.z + 0.75);
  const tag = tagSprite(T, 'Mr. Penniworth · Missions', { width: 1.5 });
  tag.position.set(at.x - 0.1, 2.18, at.z + 0.1);
  room.group.add(tag);

  const mark = (text, color) => kit.texture(128, 128, (g) => {
    g.fillStyle = color; g.beginPath(); g.arc(64, 64, 58, 0, PI * 2); g.fill();
    g.lineWidth = 8; g.strokeStyle = '#fff6e6'; g.stroke();
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#3a1608'; g.font = `800 74px ${FONT}`;
    g.fillText(text, 64, 70);
  });
  const done = mark('$', '#ffd23a');
  const fresh = mark('!', '#ffb347');
  const marker = new T.Sprite(new T.SpriteMaterial({ map: fresh, transparent: true, depthWrite: false }));
  marker.scale.setScalar(0.42);
  marker.visible = false;
  room.group.add(marker);
  stage.onDispose(() => { done.dispose(); fresh.dispose(); });

  stage.onDispose(stage.engine.onUpdate((dt, time) => {
    const state = news();
    marker.visible = Boolean(state);
    if (state) {
      const map = state === 'done' ? done : fresh;
      if (marker.material.map !== map) marker.material.map = map;
      marker.position.set(at.x - 0.1, 2.6 + Math.sin(time * 3) * 0.08, at.z + 0.1);
    }
    const p = nearest(stage, at.x, at.z, 5);
    const near = Boolean(p);
    const want = near ? Math.max(-0.8, Math.min(0.8, Math.atan2(p.x - at.x, p.z - at.z) - turn)) : Math.sin(time * 0.3) * 0.15;
    head.rotation.y += (want - head.rotation.y) * Math.min(1, dt * 1.8);
    head.rotation.x = near ? 0 : 0.14 + Math.sin(time * 1.1) * 0.05;
  }));

  room.spot({ x: at.x - 0.35, y: 1.2, z: at.z + 0.35, r: 2.4, label: () => (news() === 'done' ? 'Mr. Penniworth owes you money!' : 'Talk to Mr. Penniworth (missions)'), use: act.missions });
}
