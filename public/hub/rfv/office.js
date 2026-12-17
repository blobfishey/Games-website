import { h, toast, modal } from '../../js/core/ui.js';
import { net } from '../../js/core/net.js';
import { sound } from '../../js/core/sound.js';
import { C, PI, FONT, sign, floorPatch, rugDraw } from './build.js';
import { buildWindows } from '../window.js';

export const OFFICE = { x0: 10.15, x1: 16.6, z0: -3.2, z1: 4.2 };
export const OFFICE_OUT = { x: 9.1, z: 0.5 };
export const inOffice = (p) => p.x > OFFICE.x0 && p.x < OFFICE.x1 && p.z > OFFICE.z0 && p.z < OFFICE.z1;

const DOOR = { z0: -0.3, z1: 1.3, h: 2.6 };
const H = 3.4;
const PANEL = 0x6e4428;

sound.define('rvlever', (tone, noise) => {
  noise({ dur: 0.18, gain: 0.18, filterFrom: 2200, filterTo: 200 });
  tone({ freq: 90, type: 'square', dur: 0.16, gain: 0.16, delay: 0.02 });
  tone({ freq: 620, type: 'triangle', dur: 0.3, gain: 0.1, delay: 0.14 });
});

function shell(ctx) {
  const { batch, room, kit, T } = ctx;
  const wall = (x0, z0, x1, z1) => {
    batch.box(x1 - x0, H, z1 - z0, 0x5a1f28, (x0 + x1) / 2, H / 2, (z0 + z1) / 2);
    room.solid(x0, 0, z0, x1, H, z1);
  };
  wall(10.3, -3.3, 16.6, -3);
  wall(10.3, 4, 16.6, 4.3);
  wall(16.3, -3, 16.6, 4);
  batch.box(6.3, 0.2, 7.3, 0x7a5236, 13.45, H + 0.1, 0.5);
  for (const x of [11.6, 13.4, 15.2]) batch.box(0.2, 0.18, 7, C.woodDark, x, H - 0.09, 0.5);
  const panels = (cx, cz, len, ry) => {
    const place = (u, y, off, w, hh, d, color) => batch.box(w, hh, d, color, cx + Math.cos(ry) * u + Math.sin(ry) * off, y, cz - Math.sin(ry) * u + Math.cos(ry) * off, { ry });
    place(0, 0.55, 0.02, len, 1.1, 0.04, PANEL);
    place(0, 1.13, 0.05, len, 0.09, 0.1, C.trim);
    place(0, 0.09, 0.06, len, 0.18, 0.06, C.woodDark);
    for (let u = -len / 2 + 0.3; u < len / 2; u += 0.75) place(u, 0.6, 0.05, 0.05, 0.76, 0.03, C.woodDark);
  };
  panels(13.3, -3, 6, 0);
  panels(13.3, 4, 6, PI);
  panels(16.3, 0.5, 7, -PI / 2);
  floorPatch(ctx, 13.3, 0.5, 6, 7, (g, w, hh) => {
    g.fillStyle = '#4a1420'; g.fillRect(0, 0, w, hh);
    g.fillStyle = 'rgba(255,220,150,0.09)';
    for (let i = 0; i < 16; i++) for (let j = 0; j < 16; j++) if ((i + j) % 2) g.fillRect(i * w / 16, j * hh / 16, w / 16, hh / 16);
  }, { lift: 0.008 });
  floorPatch(ctx, 12.9, 0.4, 3.4, 2.8, rugDraw('#1d4a34', '#e9b65c', '#b8182b'), { lift: 0.016 });
  const clip = [10.15, -3.15, 16.45, 4.15];
  ctx.glow({ at: [13.4, 2.4, 0.5], color: '#ffa948', power: 0.85, range: 4.6, clip });
  ctx.glow({ at: [15.4, 1.3, 0.75], color: '#38e080', power: 0.9, range: 2.4, clip });
  ctx.glow({ at: [15.1, 1.3, 1.5], color: '#48d0ff', power: 0.55, range: 2.2, clip });
  ctx.glow({ at: [15.8, 2.1, -1.55], color: '#3f72ff', power: 1.2, range: 3.2, clip });
  ctx.glow({ at: [13.2, 2.6, -2.4], color: '#ff5a48', power: 0.5, range: 2.6, clip });
  ctx.glow({ at: [14.6, 1.5, 3.2], color: '#ffd36b', power: 0.55, range: 2.2, clip });
  ctx.glow({ at: [10.9, 2.2, 2.9], color: '#c070ff', power: 0.4, range: 2.4, clip });
  ctx.halo(13.4, 2.66, 0.5, '#ffd9a0', 0.7);
  batch.cyl(0.012, 0.012, 0.55, C.iron, 13.4, 3.1, 0.5);
  batch.cone(0.3, 0.24, C.gold, 13.4, 2.78, 0.5, { seg: 16 });
  batch.ball(0.1, 0xfff2c8, 13.4, 2.65, 0.5, { lit: false });

  buildWindows(ctx, [{
    x: 16.3, y: 2.1, z: -1.55, ry: -PI / 2, w: 1.7, h: 1.3, style: 'study', bars: 'casement',
    cloth: [0x124026, 0x1b5c35, 0x2a7d49], things: [['globe', -0.5], ['books', 0.52]], view: [7.6, 0.12, 0.4],
  }]);
}

function door(ctx) {
  const { T, batch, room, kit, stage, mine, hostName } = ctx;
  const mid = (DOOR.z0 + DOOR.z1) / 2;
  const width = DOOR.z1 - DOOR.z0;
  for (const x of [9.97, 10.33]) {
    for (const z of [DOOR.z0 - 0.07, DOOR.z1 + 0.07]) batch.box(0.08, DOOR.h + 0.08, 0.14, C.woodDark, x, (DOOR.h + 0.08) / 2, z);
    batch.box(0.08, 0.16, width + 0.3, C.woodDark, x, DOOR.h + 0.08, mid);
  }
  const leaf = new T.Group();
  leaf.position.set(10.1, 0, DOOR.z0);
  const b = kit.batch();
  b.box(0.11, DOOR.h - 0.03, width - 0.03, 0x7c1220, 0, DOOR.h / 2, width / 2);
  for (const face of [-1, 1]) {
    for (const [y, hh] of [[0.66, 0.82], [1.82, 1.0]]) {
      for (const dy of [-hh / 2, hh / 2]) b.box(0.03, 0.05, 1.12, C.gold, face * 0.065, y + dy, width / 2);
      for (const dz of [-0.54, 0.54]) b.box(0.03, hh, 0.05, C.gold, face * 0.065, y, width / 2 + dz);
    }
    b.ball(0.065, C.gold, face * 0.12, 1.15, width - 0.2);
    b.torus(0.22, 0.06, 0x22703c, face * 0.1, 1.86, width / 2, { ry: PI / 2 });
    b.ball(0.055, C.red, face * 0.13, 1.64, width / 2);
  }
  b.build(leaf);
  room.group.add(leaf);

  const tex = kit.sign([{ text: '👑 Owner\'s room', size: 56 }, { text: 'Hosts only', size: 34 }], { w: 512, h: 176 });
  const plate = kit.panel(1.75, 0.6, tex, { clear: true });
  plate.position.set(9.96, DOOR.h + 0.52, mid);
  plate.rotation.y = -PI / 2;
  room.group.add(plate);
  const lock = new T.Group();
  lock.position.set(9.98, 1.3, DOOR.z1 - 0.32);
  const lb = kit.batch();
  lb.box(0.06, 0.2, 0.22, C.gold, 0, 0, 0);
  lb.torus(0.075, 0.022, C.steel, 0, 0.11, 0, { ry: PI / 2, arc: PI });
  lb.box(0.02, 0.07, 0.035, 0x2a1a10, -0.035, -0.01, 0);
  lb.build(lock);
  room.group.add(lock);

  let shut = null;
  let open = 0;
  let was = null;
  const apply = () => {
    const host = mine();
    if (host === was) return;
    was = host;
    lock.visible = !host;
    if (host && shut) { shut(); shut = null; }
    else if (!host && !shut) shut = room.solid(10, 0, DOOR.z0, 10.3, DOOR.h, DOOR.z1);
    if (!host && inOffice(stage.player)) {
      stage.stand();
      stage.teleport(OFFICE_OUT.x, OFFICE_OUT.z, PI / 2);
      toast('👑 Only the host can be in the owner\'s room.', 'info', 3000);
    }
    tex.userData.write([{ text: '👑 Owner\'s room', size: 56 }, { text: host ? 'You\'re the host: come in' : `Locked · ${hostName()} only`, size: 34, color: host ? '#9dff9d' : '#ffd36b' }]);
  };
  ctx.watch(apply);

  room.spot({
    x: 9.8, y: 1.3, z: mid, r: 1.6,
    label: () => `Locked: only ${hostName()} can go in`,
    when: () => !mine(),
    use: () => { sound.play('click'); toast(`🔒 That's the owner's room. Only the host (${hostName()}) can go in.`, 'warn'); },
  });

  stage.onDispose(stage.engine.onUpdate((dt) => {
    const near = (x, z) => Math.hypot(x - 10.15, z - mid) < 2.1;
    const host = ctx.room_().hostId;
    let want = mine() && near(stage.player.x, stage.player.z);
    if (!want) want = [...stage.presence.others.values()].some((o) => o.pid === host && near(o.person.root.position.x, o.person.root.position.z));
    if (want && open === 0 && mine()) sound.play('click');
    open = Math.max(0, Math.min(1, open + (want ? dt : -dt) * 2.4));
    leaf.rotation.y = open * 1.65;
  }));
}

function station(ctx, { x, z, title, r = 1.7, label, use, y = 2.3, ry = 0, w = 1.5 }) {
  if (title) sign(ctx, [{ text: title, size: 52 }], { x, y, z, ry, w, h: w * 0.2, px: 560, py: 112, bg: '#2a1810' });
  ctx.room.spot({ x: x + Math.sin(ry) * 0.6, y: 1.1, z: z + Math.cos(ry) * 0.6, r, label, use, when: ctx.mine });
}

function desk(ctx) {
  const { batch, room, act } = ctx;
  const x = 15.55;
  const z = 1.45;
  batch.box(0.95, 0.09, 2.0, C.woodDark, x, 0.86, z);
  for (const dz of [-0.72, 0.72]) batch.box(0.85, 0.82, 0.48, C.wood, x, 0.41, z + dz);
  for (const dz of [-0.72, 0.72]) for (const y of [0.25, 0.58]) batch.ball(0.03, C.gold, x - 0.45, y, z + dz);
  batch.cyl(0.09, 0.11, 0.04, C.gold, x + 0.15, 0.93, z - 0.68);
  batch.cyl(0.018, 0.018, 0.3, C.gold, x + 0.15, 1.08, z - 0.68);
  batch.cyl(0.09, 0.09, 0.34, 0x2fbf71, x + 0.05, 1.24, z - 0.68, { rx: PI / 2 });
  batch.ball(0.05, 0xfff2c8, x + 0.05, 1.18, z - 0.68, { lit: false });
  for (const [dx, dz, ry] of [[-0.1, -0.1, 0.1], [-0.05, 0.18, -0.2]]) batch.box(0.3, 0.008, 0.4, C.cream, x + dx, 0.92, z + dz, { ry });
  batch.box(0.04, 0.3, 0.5, C.iron, x + 0.28, 1.14, z + 0.05);
  batch.box(0.02, 0.24, 0.44, 0x7fd8e8, x + 0.255, 1.14, z + 0.05, { lit: false });
  for (let i = 0; i < 4; i++) batch.box(0.012, 0.02, 0.3, 0x1d4a5a, x + 0.242, 1.22 - i * 0.05, z + 0.05, { lit: false });
  batch.cyl(0.06, 0.05, 0.12, C.green, x - 0.2, 0.97, z + 0.7);
  room.solid(x - 0.5, 0, z - 1.02, 16.3, 0.95, z + 1.02);

  batch.box(0.62, 0.1, 0.62, C.redDark, 14.55, 0.5, z);
  batch.box(0.1, 0.72, 0.62, C.redDark, 14.22, 0.9, z);
  batch.cyl(0.05, 0.05, 0.44, C.iron, 14.55, 0.24, z);
  batch.cyl(0.28, 0.3, 0.05, C.iron, 14.55, 0.03, z);
  room.seat({ id: 'office-chair', x: 14.55, y: 0.52, z, yaw: -PI / 2, r: 1.1, label: 'Sit in the big chair' });
  sign(ctx, [{ text: '⚙️ Room settings', size: 52 }], { x: 16.22, y: 1.95, z, ry: -PI / 2, w: 1.5, h: 0.3, px: 560, py: 112, bg: '#2a1810' });
  room.spot({ x: 15.1, y: 1.1, z, r: 2, label: 'Change the room settings', use: act.settings, when: ctx.mine });
}

function guests(ctx) {
  const { batch, room, act } = ctx;
  const x = 11.45;
  const z = -2.45;
  batch.cyl(0.07, 0.09, 1.0, C.woodDark, x, 0.5, z);
  batch.cyl(0.28, 0.32, 0.07, C.woodDark, x, 0.035, z);
  batch.box(0.72, 0.06, 0.5, C.wood, x, 1.05, z, { rx: 0.35 });
  for (const s of [-1, 1]) batch.box(0.3, 0.03, 0.38, C.cream, x + s * 0.16, 1.1, z, { rx: 0.35, rz: s * 0.06 });
  batch.box(0.02, 0.05, 0.4, C.red, x, 1.11, z, { rx: 0.35 });
  room.solid(x - 0.35, 0, z - 0.3, x + 0.35, 1.15, z + 0.3);
  station(ctx, { x, z: -2.96, title: '🏠 Name & invite', label: 'Room name, players and invite link', use: act.options, y: 2.15, w: 1.6 });
}

function reset(ctx) {
  const { batch, room } = ctx;
  const x = 13.3;
  batch.box(0.6, 0.6, 0.08, C.wood, x, 1.55, -2.96);
  batch.cyl(0.19, 0.19, 0.06, C.gold, x, 1.55, -2.9, { rx: PI / 2, seg: 24 });
  batch.cyl(0.13, 0.13, 0.08, C.red, x, 1.55, -2.87, { rx: PI / 2, seg: 24 });
  sign(ctx, [{ text: '↺ Reset', size: 62 }], { x, y: 2.1, z: -2.96, w: 0.8, h: 0.26, px: 320, py: 104, bg: '#2a1810' });
  room.spot({
    x, y: 1.5, z: -2.6, r: 1.3, label: 'Reset the game settings', when: ctx.mine,
    use: () => modal({
      title: 'Reset the settings?',
      body: h('p.muted', 'Every game setting goes back to how it starts.'),
      actions: [{ label: 'Keep them', class: 'btn-ghost' }, { label: 'Reset', class: 'btn-danger', onClick: () => { net.send('room:resetSettings'); toast('↺ Settings reset.', 'success', 1800); } }],
    }),
  });
}

function bots(ctx) {
  const { batch, room, act } = ctx;
  const x = 12.1;
  const z = 3.6;
  batch.box(1.6, 0.09, 0.7, C.woodLight, x, 0.82, z);
  for (const dx of [-0.72, 0.72]) batch.box(0.09, 0.8, 0.6, C.woodDark, x + dx, 0.4, z);
  room.solid(x - 0.82, 0, z - 0.38, x + 0.82, 0.9, 4);
  const robot = (rx, color, s) => {
    batch.box(0.2 * s, 0.24 * s, 0.14 * s, color, rx, 0.87 + 0.2 * s, z);
    batch.box(0.16 * s, 0.13 * s, 0.13 * s, C.steel, rx, 0.87 + 0.4 * s, z);
    for (const d of [-1, 1]) {
      batch.ball(0.022 * s, 0x7fffd4, rx + d * 0.04 * s, 0.87 + 0.41 * s, z - 0.07 * s, { lit: false });
      batch.box(0.05 * s, 0.09 * s, 0.07 * s, C.iron, rx + d * 0.06 * s, 0.87 + 0.04 * s, z);
      batch.box(0.04 * s, 0.17 * s, 0.05 * s, C.steel, rx + d * 0.13 * s, 0.87 + 0.19 * s, z);
    }
    batch.cyl(0.006, 0.006, 0.09 * s, C.iron, rx, 0.87 + 0.51 * s, z);
    batch.ball(0.02 * s, C.red, rx, 0.87 + 0.56 * s, z, { lit: false });
  };
  robot(x - 0.48, C.green, 1);
  robot(x, C.gold, 1.25);
  robot(x + 0.5, C.red, 0.85);
  sign(ctx, [{ text: '🤖 Players & bots', size: 52 }], { x, y: 2.05, z: 3.96, ry: PI, w: 1.6, h: 0.32, px: 560, py: 112, bg: '#2a1810' });
  room.spot({ x, y: 1.1, z: 3.1, r: 1.6, label: 'Add bots, or manage players', use: act.seats, when: ctx.mine });
}

function radio(ctx) {
  const { batch, room, act } = ctx;
  const x = 14.6;
  const z = 3.65;
  batch.box(0.9, 0.8, 0.5, C.wood, x, 0.4, z);
  batch.box(0.66, 0.42, 0.36, 0x8a4a2a, x, 1.02, z);
  batch.cyl(0.33, 0.33, 0.36, 0x8a4a2a, x, 1.18, z, { rx: PI / 2, seg: 20 });
  batch.cyl(0.13, 0.13, 0.02, 0x2a1a10, x - 0.14, 1.06, z - 0.19, { rx: PI / 2, seg: 18 });
  batch.box(0.2, 0.09, 0.02, 0xffd36b, x + 0.15, 1.12, z - 0.19, { lit: false });
  for (const d of [0.09, 0.21]) batch.ball(0.028, C.gold, x + d, 0.97, z - 0.19);
  batch.cyl(0.008, 0.008, 0.7, C.steel, x + 0.24, 1.75, z, { rz: -0.35 });
  batch.ball(0.03, C.red, x + 0.36, 2.08, z, { lit: false });
  room.solid(x - 0.48, 0, z - 0.28, x + 0.48, 1.5, 4);
  sign(ctx, [{ text: '📨 Invite & links', size: 52 }], { x, y: 2.45, z: 3.96, ry: PI, w: 1.5, h: 0.3, px: 560, py: 112, bg: '#2a1810' });
  room.spot({ x, y: 1.1, z: 3.15, r: 1.5, label: 'Invite people and internet links', use: act.invite, when: ctx.mine });
}

function lever(ctx) {
  const { T, batch, room, kit, stage, act, mine } = ctx;
  const x = 13.2;
  const z = -1.25;
  batch.cyl(0.62, 0.72, 0.14, C.stone, x, 0.07, z, { seg: 20 });
  batch.box(0.62, 0.62, 0.72, C.iron, x, 0.45, z);
  batch.box(0.68, 0.07, 0.78, C.gold, x, 0.78, z);
  batch.box(0.1, 0.012, 0.6, 0x0d0d0f, x, 0.822, z);
  for (const s of [-1, 1]) {
    batch.box(0.06, 0.16, 0.3, C.steel, x + s * 0.12, 0.88, z);
    batch.box(0.07, 0.42, 0.02, 0xffd23a, x + s * 0.22, 0.45, z + 0.37);
    for (let i = 0; i < 3; i++) batch.box(0.09, 0.05, 0.02, 0x17120f, x + s * 0.22, 0.31 + i * 0.14, z + 0.376, { rz: 0.6 });
  }
  room.solid(x - 0.4, 0, z - 0.42, x + 0.4, 0.9, z + 0.42);

  const stick = new T.Group();
  stick.position.set(x, 0.82, z);
  const b = kit.batch();
  b.cyl(0.035, 0.045, 0.85, C.steel, 0, 0.42, 0);
  b.cyl(0.055, 0.055, 0.2, 0x17120f, 0, 0.8, 0);
  b.ball(0.12, C.red, 0, 0.98, 0, { seg: 16, rings: 12 });
  b.cyl(0.07, 0.07, 0.34, C.iron, 0, 0, 0, { rz: PI / 2 });
  b.build(stick);
  stick.rotation.x = -0.65;
  room.group.add(stick);

  const lamp = new T.Mesh(new T.SphereGeometry(0.09, 12, 10), new T.MeshBasicMaterial({ color: 0x3a1010 }));
  lamp.position.set(x, 2.75, -2.93);
  room.group.add(lamp);
  const tex = kit.sign([{ text: 'START THE ROUND', size: 54 }], { w: 640, h: 144, bg: '#2a1810' });
  const plate = kit.panel(2.0, 0.45, tex, { clear: true });
  plate.position.set(x, 2.42, -2.96);
  room.group.add(plate);
  let last = null;
  ctx.watch((state) => {
    const counting = Boolean(state.countdown);
    if (counting === last) return;
    if (last !== null) sound.play('rvlever');
    last = counting;
    tex.userData.write([{ text: counting ? '⏳ STARTING…' : 'START THE ROUND', size: 54 }], counting ? { bg: '#6d1220' } : {});
  });
  stage.onDispose(stage.engine.onUpdate((dt, time) => {
    const want = last ? 0.65 : -0.65;
    stick.rotation.x += (want - stick.rotation.x) * Math.min(1, dt * 9);
    lamp.material.color.set(last ? (Math.sin(time * 9) > 0 ? 0xff3030 : 0x60100c) : 0x2fbf71);
  }));
  room.spot({ x, y: 1.3, z, r: 2, label: () => (last ? 'Push the lever back: cancel the start' : 'Pull the lever: start the round!'), use: () => act.lever(), when: mine });
}

function cozy(ctx) {
  const { batch, room, kit } = ctx;
  batch.box(0.4, 2.4, 1.5, C.woodDark, 10.55, 1.2, 2.95);
  for (let shelf = 0; shelf < 3; shelf++) {
    const y = 0.35 + shelf * 0.7;
    batch.box(0.06, 0.05, 1.4, C.wood, 10.76, y, 2.95);
    let z = 2.3;
    for (let i = 0; z < 3.6; i++) {
      const t = 0.08 + ((i * 7 + shelf * 3) % 5) * 0.015;
      const hh = 0.34 + ((i * 5 + shelf) % 4) * 0.05;
      batch.box(0.09, hh, t, [C.red, C.green, 0x2b4a7a, C.gold, 0x6a2c91, C.cream][(i + shelf * 2) % 6], 10.76, y + hh / 2 + 0.03, z + t / 2);
      z += t + 0.012;
    }
  }
  room.solid(10.3, 0, 2.15, 10.8, 2.4, 3.75);
  batch.box(0.86, 0.3, 0.86, C.green, 15.45, 0.25, -2.35);
  batch.box(0.86, 0.85, 0.22, C.green, 15.45, 0.68, -2.75);
  for (const s of [-1, 1]) batch.box(0.18, 0.5, 0.86, C.green, 15.45 + s * 0.5, 0.45, -2.35);
  batch.box(0.66, 0.12, 0.66, 0x2a8447, 15.45, 0.45, -2.3);
  batch.box(0.38, 0.32, 0.12, C.cream, 15.45, 0.68, -2.56, { rx: -0.2 });
  room.solid(14.85, 0, -2.9, 16.05, 0.55, -1.92);
  room.seat({ id: 'office-armchair', x: 15.45, y: 0.48, z: -2.3, yaw: PI, r: 1.2 });

  const photo = kit.panel(1.2, 0.8, kit.texture(256, 170, (g, w, hh) => {
    g.fillStyle = '#20130c'; g.fillRect(0, 0, w, hh);
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = `70px "Noto Color Emoji", system-ui`;
    g.fillText('🏆', w / 2, 64);
    g.fillStyle = '#ffd36b'; g.font = `700 26px ${FONT}`;
    g.fillText('World\'s Okayest Host', w / 2, 136);
  }), { lit: true });
  photo.position.set(10.32, 2.1, -1.7);
  photo.rotation.y = PI / 2;
  room.group.add(photo);
  batch.box(0.05, 0.9, 1.3, C.gold, 10.3, 2.1, -1.7);
}

export function buildOffice(ctx) {
  shell(ctx);
  door(ctx);
  lever(ctx);
  desk(ctx);
  guests(ctx);
  reset(ctx);
  bots(ctx);
  radio(ctx);
  cozy(ctx);
}
