import { plankTexture, BULB_COLORS } from '../../lobby/shell.js';
import { buildGun, disposeGun } from '../../../games/runfromverity/engine/figures.js';
import { GUNS } from '../../../games/runfromverity/engine/guns.js';
import { C, PI, FONT, bake, sign, floorPatch, rugDraw } from '../build.js';
import { DOOR, HEIGHT, WING, GATE, ORIGIN, EDGE, LINE, LANES, LANE_WIDTH } from './plan.js';
import { buildWindows } from '../../window.js';

const LOG = 0x5a371f;
const LOG_LIGHT = 0x6e452a;
const PINE = 0x1b5c33;

function shell(ctx) {
  const { room, batch, kit, bulbs } = ctx;
  const { west, east, north, south } = WING;
  const solid = (x0, y0, z0, x1, y1, z1, color) => {
    batch.box(x1 - x0, y1 - y0, z1 - z0, color, (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
    room.solid(x0, y0, z0, x1, y1, z1);
  };
  const g0 = GATE.x - GATE.half;
  const g1 = GATE.x + GATE.half;
  solid(west - 0.3, 0, DOOR.z, west, HEIGHT, south + 0.3, C.wall);
  solid(east, 0, DOOR.z, east + 0.3, HEIGHT, south + 0.3, C.wall);
  solid(west, 0, DOOR.z, -10, HEIGHT, north, C.wall);
  solid(10, 0, DOOR.z, east, HEIGHT, north, C.wall);
  solid(west, 0, south, g0, HEIGHT, south + 0.3, C.wall);
  solid(g1, 0, south, east, HEIGHT, south + 0.3, C.wall);
  solid(g0, GATE.height, south, g1, HEIGHT, south + 0.3, C.wall);
  batch.box(east - west, 0.2, south - north, 0x7a5236, (west + east) / 2, HEIGHT + 0.1, (north + south) / 2);
  room.solid(west, HEIGHT, north, east, HEIGHT + 0.3, south);

  const lodgeW = east - LINE;
  const floor = kit.panel(lodgeW, EDGE - DOOR.z, plankTexture(kit, [lodgeW / 3, (EDGE - DOOR.z) / 3]), { lit: true });
  floor.rotation.x = -PI / 2;
  floor.position.set((LINE + east) / 2, 0.004, (DOOR.z + EDGE) / 2);
  room.group.add(floor);
  batch.box(lodgeW, 0.1, EDGE - DOOR.z, 0x3a2414, (LINE + east) / 2, -0.05, (DOOR.z + EDGE) / 2);

  const gap0 = DOOR.x - 0.8;
  const gap1 = DOOR.x + 0.8;
  const lining = (x0, x1) => {
    const x = (x0 + x1) / 2;
    batch.box(x1 - x0, HEIGHT, 0.04, C.wall, x, HEIGHT / 2, north + 0.02);
    batch.box(x1 - x0, 1.1, 0.05, C.wood, x, 0.55, north + 0.05);
    batch.box(x1 - x0, 0.09, 0.1, C.trim, x, 1.13, north + 0.07);
    batch.box(x1 - x0, 0.18, 0.08, C.woodDark, x, 0.09, north + 0.07);
  };
  lining(west, gap0);
  lining(gap1, east);
  batch.box(1.6, HEIGHT - 2.7, 0.04, C.wall, DOOR.x, (HEIGHT + 2.7) / 2, north + 0.02);
  for (const s of [-1, 1]) batch.box(0.16, 2.72, 0.08, C.wood, DOOR.x + s * 0.86, 1.36, north + 0.06);
  batch.box(1.9, 0.18, 0.08, C.wood, DOOR.x, 2.76, north + 0.06);
  sign(ctx, [{ text: '🚪 Back to the room', size: 62 }], { x: DOOR.x, y: 3.2, z: north + 0.09, w: 1.9, h: 0.5, px: 512, py: 136, bg: '#1d5c38' });

  const run = (len, cx, cz, ry) => {
    const place = (u, y, off, w, h, d, color) => batch.box(w, h, d, color, cx + Math.cos(ry) * u + Math.sin(ry) * off, y, cz - Math.sin(ry) * u + Math.cos(ry) * off, { ry });
    place(0, 0.55, 0.03, len, 1.1, 0.06, C.wood);
    place(0, 1.13, 0.05, len, 0.09, 0.1, C.trim);
    place(0, HEIGHT - 0.4, 0.05, len, 0.08, 0.1, C.trim);
  };
  run(south - north, east, (north + south) / 2, -PI / 2);
  run(south - north, west, (north + south) / 2, PI / 2);
  run(g0 - LINE, (LINE + g0) / 2, south, PI);
  run(east - g1, (east + g1) / 2, south, PI);

  const span = east - west;
  for (const z of [11.6, 15.6, 19.6]) {
    batch.box(span, 0.24, 0.28, C.woodDark, (west + east) / 2, HEIGHT - 0.12, z);
    const spans = 8;
    for (let s = 0; s < spans; s++) {
      for (let i = 0; i < 7; i++) {
        const u = i / 7;
        const x = west + ((s + u) * span) / spans;
        const y = HEIGHT - 0.32 - Math.sin(u * PI) * 0.2;
        bulbs.push([x, y, z + 0.16, BULB_COLORS[(i + s) % BULB_COLORS.length]]);
        if (i === 3 && x > LINE) ctx.glow({ at: [x, y - 0.5, z + 0.2], color: BULB_COLORS[(s + Math.round(z)) % 4], power: 0.34, range: 2.8, group: s % 3 === 0 ? 3 : null });
      }
    }
  }
}

function pine(batch, x, y, z, s, snow = true) {
  batch.cyl(0.09 * s, 0.12 * s, 0.4 * s, LOG, x, y + 0.2 * s, z);
  [[0.75, 0.9, 0.35], [0.58, 0.8, 0.85], [0.4, 0.7, 1.35]].forEach(([r, h, at], i) => {
    batch.cone(r * s, h * s, PINE, x, y + (at + h / 2) * s, z, { seg: 9 });
    if (snow) batch.cone(r * 0.42 * s, h * 0.3 * s, C.snow, x, y + (at + h * 0.86) * s, z, { seg: 9 });
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * PI * 2 + i;
      batch.ball(0.055 * s, [C.red, C.gold, 0x3a7bd5][(k + i) % 3], x + Math.cos(a) * r * 0.78 * s, y + (at + h * 0.2) * s, z + Math.sin(a) * r * 0.78 * s, { seg: 6, rings: 4 });
    }
  });
  batch.ball(0.09 * s, 0xffe58a, x, y + 2.12 * s, z, { lit: false });
}

function present(batch, x, z, s, paper, ribbon) {
  batch.box(s, s * 0.8, s, paper, x, s * 0.4, z, { ry: x });
  batch.box(s + 0.012, s * 0.8 + 0.012, s * 0.18, ribbon, x, s * 0.4, z, { ry: x });
  batch.box(s * 0.18, s * 0.8 + 0.014, s + 0.012, ribbon, x, s * 0.4, z, { ry: x });
}

function cosy(ctx) {
  const { room, batch, bulbs } = ctx;
  ctx.glow({ at: [5.6, 3.2, 12.4], color: '#ffb060', power: 0.6, range: 5.4 });
  ctx.glow({ at: [5.6, 3.2, 18.4], color: '#ffa850', power: 0.55, range: 5.4 });
  ctx.glow({ at: [9.5, 1.2, 9.6], color: '#38e070', power: 0.75, range: 3 });
  ctx.glow({ at: [9.6, 1, 22], color: '#ff5a50', power: 0.7, range: 3 });
  ctx.glow({ at: [9.3, 1.4, 19.6], color: '#ffc468', power: 0.5, range: 2.4 });
  for (const z of [11.2, 15.3, 19.4]) ctx.glow({ at: [10.2, 2.2, z], color: '#3f72ff', power: 0.9, range: 2.7 });
  ctx.glow({ at: [0.6, 2.2, 22], color: '#ff70c0', power: 0.45, range: 2.6 });
  ctx.halo(10.1, 3.1, 9.4, '#ffe58a', 0.6);
  ctx.halo(10.2, 2.55, 21.8, '#ffe58a', 0.55);
  floorPatch(ctx, 5.6, 15.6, 5.4, 6.4, rugDraw('#7c1220', '#f1e4c8', '#e9b65c'), { lift: 0.016 });
  floorPatch(ctx, -1.2, 15.6, 2.4, 12, rugDraw('#1d4a34', '#e9b65c', '#b8182b'), { lift: 0.014 });

  pine(batch, 10.1, 0, 9.4, 1.45);
  present(batch, 9.2, 9.2, 0.42, C.red, C.gold);
  present(batch, 10.3, 10.6, 0.34, 0x1f4fa8, C.snow);
  present(batch, 9.4, 10.1, 0.26, C.green, C.red);
  room.solid(9, 0, 8.3, 11, 2.6, 10.8);
  pine(batch, 10.2, 0, 21.8, 1.2);
  room.solid(9.5, 0, 21.2, 11, 2.4, 23);

  [[13.2, 'wing-bench-1'], [17.4, 'wing-bench-2']].forEach(([z, id]) => {
    batch.box(0.62, 0.1, 2.2, C.woodLight, 10.55, 0.5, z);
    batch.box(0.1, 0.55, 2.2, C.wood, 10.88, 0.86, z);
    for (const dz of [-0.95, 0.95]) batch.box(0.5, 0.46, 0.12, C.woodDark, 10.55, 0.23, z + dz);
    for (const dz of [-0.52, 0.52]) batch.box(0.5, 0.12, 0.62, C.red, 10.52, 0.6, z + dz);
    room.solid(10.2, 0, z - 1.1, 11, 0.56, z + 1.1);
    room.seat({ id, x: 10.45, y: 0.56, z, yaw: PI / 2, r: 1.5 });
  });

  const pane = { x: 11, y: 2.35, ry: -PI / 2, w: 1.5, h: 1.3, style: 'cabin' };
  buildWindows(ctx, [
    { ...pane, z: 11.2, bars: 'cross', shutter: 0x8f1b24, things: [['pine', 0.45]], view: [0, -0.14, 0.35] },
    { ...pane, z: 15.3, bars: 'six', shutter: 0x1e6b37, things: [['candle', -0.5], ['bird', 0.4]], view: [6.9, 0.15, 0.4] },
    { ...pane, z: 19.4, bars: 'cross', shutter: 0x8f1b24, things: [['mug', -0.42]], view: [1.6, -9, 0] },
  ]);
  for (const z of [11.2, 15.3, 19.4]) {
    for (let i = 0; i < 14; i++) batch.ball(0.078, i % 2 ? 0x1e6b37 : 0x2a8447, 10.72, 3.24 - Math.sin((i / 13) * PI) * 0.1, z - 0.9 + i * 0.138, { seg: 5, rings: 3 });
    for (let i = 0; i < 4; i++) bulbs.push([10.63, 3.19, z - 0.6 + i * 0.4, BULB_COLORS[i % BULB_COLORS.length]]);
  }

  const sx = 0.6;
  const sz = 22.6;
  batch.box(2.2, 0.08, 0.3, C.woodDark, sx, 0.9, sz);
  batch.box(2.2, 0.08, 0.3, C.woodDark, sx, 0.08, sz);
  for (const dx of [-1.1, 1.1]) batch.box(0.1, 1.4, 0.3, C.wood, sx + dx, 0.7, sz);
  [[C.red, -0.75], [0x1f4fa8, -0.45], [C.green, -0.05], [C.gold, 0.25], [C.redDark, 0.65]].forEach(([color, dx], i) => {
    batch.box(0.09, 1.7, 0.04, color, sx + dx, 0.95, sz - 0.12, { rz: (i % 2 ? 0.05 : -0.04) });
    batch.box(0.09, 0.14, 0.05, color, sx + dx, 1.84, sz - 0.14, { rx: -0.5 });
  });
  room.solid(sx - 1.2, 0, sz - 0.25, sx + 1.2, 1.6, 23);

  const bx = 9.9;
  const bz = 19.6;
  batch.cyl(0.34, 0.3, 0.8, C.wood, bx, 0.4, bz);
  for (const y of [0.14, 0.66]) batch.torus(0.34, 0.025, C.iron, bx, y, bz, { rx: PI / 2 });
  batch.cyl(0.36, 0.36, 0.05, C.woodLight, bx, 0.83, bz);
  for (const [dx, dz, color] of [[-0.14, 0, C.red], [0.12, 0.12, C.green], [0.08, -0.15, C.cream]]) batch.cyl(0.07, 0.06, 0.14, color, bx + dx, 0.93, bz + dz);
  room.solid(bx - 0.4, 0, bz - 0.4, bx + 0.4, 0.95, bz + 0.4);
}

function rack(ctx, act) {
  const { T, room, batch } = ctx;
  const z = WING.north;
  batch.box(5.2, 2.6, 0.08, 0xc7a578, -0.9, 1.95, z + 0.1);
  ctx.glow({ at: [-2.2, 2.9, z + 1.2], color: '#ffd6a0', power: 0.55, range: 2.9 });
  ctx.glow({ at: [0.6, 2.9, z + 1.2], color: '#ffd6a0', power: 0.55, range: 2.9 });
  ctx.glow({ at: [3.35, 3, z + 1], color: '#53e0a8', power: 0.4, range: 2.4 });
  for (let i = 0; i <= 13; i++) batch.box(0.03, 2.6, 0.02, 0x9a7446, -3.5 + i * 0.4, 1.95, z + 0.15);
  for (const y of [0.62, 3.28]) batch.box(5.4, 0.1, 0.14, C.iron, -0.9, y, z + 0.12);
  [['carbine', 'pistol', 'revolver'], ['shotgun', 'rifle', 'minigun'], ['flamer', 'sniper', 'rpg']].forEach((row, r) => {
    const y = 2.82 - r * 0.78;
    row.forEach((id, i) => {
      const x = -2.55 + i * 1.65;
      for (const dx of [-0.3, 0.28]) batch.box(0.05, 0.04, 0.2, C.iron, x + dx, y - 0.14, z + 0.22);
      let gun = null;
      try {
        gun = buildGun(T, null, id, {});
        bake(T, batch, gun.group, { x, y, z: z + 0.3, ry: PI / 2, scale: 1.45, lift: 1.55 });
      } catch (err) {
        console.warn('range rack', id, err);
      }
      if (gun) disposeGun(gun);
      sign(ctx, [{ text: GUNS[id].short, size: 40 }], { x, y: y - 0.32, z: z + 0.19, w: 0.6, h: 0.14, px: 300, py: 70, bg: '#f1e4c8', fg: '#3a2416', edge: '#c9964a' });
    });
  });
  batch.box(5.2, 0.6, 0.45, C.woodDark, -0.9, 0.3, z + 0.3);
  for (let i = 0; i < 5; i++) batch.box(0.8, 0.02, 0.3, i % 2 ? 0x55603a : 0x4b5533, -2.9 + i * 1.0, 0.62, z + 0.33);
  room.solid(-3.55, 0, z, 1.75, 0.65, z + 0.55);
  sign(ctx, [{ text: '🔫 Gun rack', size: 70 }], { x: -0.9, y: 3.62, z: z + 0.12, w: 1.9, h: 0.46, px: 512, py: 124, bg: '#2a2622' });
  room.spot({ x: -2.3, y: 1.5, z: z + 0.9, r: 1.9, label: 'Pick a gun from the rack', use: act.menu });
  room.spot({ x: 0.4, y: 1.5, z: z + 0.9, r: 1.9, label: 'Pick a gun from the rack', use: act.menu });
}

function firingLine(ctx, act) {
  const { room, batch, kit, bulbs } = ctx;
  const { north, south, west } = WING;
  batch.box(0.34, 0.08, south - north, C.woodDark, LINE, 1.04, (north + south) / 2);
  batch.box(0.22, 1.0, south - north, C.wood, LINE, 0.5, (north + south) / 2);
  batch.box(0.02, 0.07, south - north, C.gold, LINE + 0.12, 0.86, (north + south) / 2);
  room.solid(LINE - 0.17, 0, north, LINE + 0.17, HEIGHT, south);

  const lane = LINE - west - 0.17;
  LANES.forEach((z, i) => {
    ctx.glow({ at: [-11.5, 3.4, z], color: ['#dfeaff', '#ffe0b0', '#dfeaff', '#ffe0b0'][i], power: 0.6, range: 4.4 });
    ctx.glow({ at: [-17.6, 2.8, z], color: ['#ff6a50', '#4a8cff', '#50e090', '#c070ff'][i], power: 0.7, range: 3.6 });
    ctx.glow({ at: [LINE - 0.7, 3.1, z], color: '#ff5a48', power: 0.3, range: 2 });
  });
  ctx.glow({ at: [-2.6, 2.4, 12.4], color: '#4a8cff', power: 0.35, range: 2.2 });
  ctx.glow({ at: [-1, 3.4, 15.8], color: '#ffc080', power: 0.4, range: 4.6 });
  const stone = kit.texture(256, 256, (g, w, h) => {
    g.fillStyle = '#4b4742'; g.fillRect(0, 0, w, h);
    const tones = ['#5e5852', '#544f49', '#66615a', '#58534d'];
    for (let row = 0; row < 4; row++) {
      for (let col = -1; col < 4; col++) {
        g.fillStyle = tones[(row * 3 + col + 4) % 4];
        g.fillRect(col * 64 + (row % 2) * 32 + 2, row * 64 + 2, 60, 60);
      }
    }
  }, { repeat: [lane / 3, (south - DOOR.z) / 3] });
  const floor = kit.panel(lane, south - DOOR.z, stone, { lit: true });
  floor.rotation.x = -PI / 2;
  floor.position.set(west + lane / 2, 0.004, (DOOR.z + south) / 2);
  room.group.add(floor);

  LANES.forEach((z, i) => {
    for (let k = 0; k < 2; k++) batch.box(lane - 0.6, 0.012, 0.05, C.gold, west + lane / 2, 0.012, z - LANE_WIDTH / 2 + 0.06 + k * (LANE_WIDTH - 0.12), { lit: false });
    sign(ctx, [{ text: `${i + 1}`, size: 100 }], { x: LINE - 0.4, y: 3.15, z, ry: PI / 2, w: 0.5, h: 0.5, px: 160, py: 160, bg: '#b8182b' });
    batch.box(0.02, 0.8, 0.02, C.iron, LINE - 0.4, 3.8, z);
    batch.torus(0.11, 0.025, C.red, LINE - 0.02, 1.2, z + 0.9, { arc: PI, ry: PI / 2 });
    for (const s of [-1, 1]) batch.cyl(0.065, 0.065, 0.07, C.red, LINE - 0.02, 1.14, z + 0.9 + s * 0.11, { rx: PI / 2 });
    for (let k = 0; k < 6; k++) batch.cyl(0.014, 0.014, 0.07, C.gold, LINE - 0.06 + (k % 3) * 0.05, 1.11, z - 0.95 + Math.floor(k / 3) * 0.05);
    for (const x of [-10, -15]) {
      batch.box(0.1, 0.1, LANE_WIDTH - 0.5, C.woodDark, x - 0.08, 0.34, z);
      for (const dz of [-1.35, 1.35]) batch.box(0.14, 0.34, 0.14, C.woodDark, x - 0.08, 0.17, z + dz);
    }
    batch.box(0.1, 0.07, LANE_WIDTH - 0.3, C.iron, -12.6, 0.62, z);
    batch.box(0.1, 0.07, LANE_WIDTH - 0.3, C.iron, -12.6, 0.05, z);
  });
  for (let i = 0; i <= LANES.length; i++) {
    const z = LANES[0] - LANE_WIDTH / 2 + i * LANE_WIDTH;
    batch.box(1.4, 1.5, 0.08, 0x2a5f46, LINE - 0.85, 0.75, z);
    batch.box(1.46, 0.08, 0.12, C.trim, LINE - 0.85, 1.54, z);
  }

  for (let k = 0; k < 9; k++) {
    const z = north + 0.9 + k * 1.6;
    for (let y = 0; y < 2; y++) {
      batch.box(0.6, 0.5, 1.5, y % 2 ? 0xc99a3c : 0xd9ac48, west + 0.34, 0.25 + y * 0.52, z + (y % 2) * 0.1);
      for (const dz of [-0.4, 0.4]) batch.box(0.62, 0.52, 0.05, 0x8a6a2a, west + 0.34, 0.25 + y * 0.52, z + dz + (y % 2) * 0.1);
    }
  }
  room.solid(west, 0, north, west + 0.66, 1.05, south);
  pine(batch, west + 0.9, 0.9, 9.3, 0.8);
  pine(batch, west + 0.9, 0.9, 22.3, 0.8);
  for (let i = 0; i < 40; i++) bulbs.push([west + 0.08, 2.9 - Math.abs(Math.sin((i * PI) / 5)) * 0.2, north + 0.4 + i * 0.362, BULB_COLORS[i % BULB_COLORS.length]]);
  sign(ctx, [{ text: '🎯 Shooting range', size: 76 }], { x: west + 0.06, y: 3.55, z: (north + south) / 2, ry: PI / 2, w: 4.2, h: 0.82, px: 720, py: 140, bg: '#2a2622' });
  sign(ctx, [{ text: '🎯 Shooting range', size: 66 }], { x: LINE + 0.02, y: 4.0, z: 15.85, ry: PI / 2, w: 2.6, h: 0.52, px: 640, py: 128, bg: '#7c1220' });
  sign(ctx, [{ text: 'Targets only · nobody can be hit', size: 34 }], { x: LINE + 0.19, y: 0.6, z: 15.85, ry: PI / 2, w: 2.0, h: 0.3, px: 640, py: 96, bg: '#f1e4c8', fg: '#3a2416', edge: '#c9964a' });

  const px = -3.2;
  const pz = 12.4;
  batch.cyl(0.06, 0.08, 1.0, C.woodDark, px, 0.5, pz);
  batch.cyl(0.24, 0.28, 0.06, C.woodDark, px, 0.03, pz);
  batch.cyl(0.19, 0.21, 0.1, C.iron, px, 1.05, pz);
  batch.cyl(0.13, 0.13, 0.1, C.red, px, 1.13, pz, { lit: false });
  room.solid(px - 0.25, 0, pz - 0.25, px + 0.25, 1.2, pz + 0.25);
  sign(ctx, [{ text: '⏱️ 30 s round', size: 56 }], { x: px + 0.1, y: 1.55, z: pz, ry: PI / 2, w: 0.9, h: 0.26, px: 420, py: 120, bg: '#2b4a7a' });
  room.spot({ x: px + 0.3, y: 1.1, z: pz, r: 1.5, label: 'Start a 30-second round', use: act.round });
  for (const z of LANES.slice(1)) room.spot({ x: LINE + 0.6, y: 1.1, z, r: 1.2, label: 'Take your gun to this lane', when: act.unarmed, use: act.take });
}

function canvasBoard(ctx, x, y, z, ry, w, h, px, py) {
  const { room, batch, kit } = ctx;
  const tex = kit.texture(px, py, (g) => { g.fillStyle = '#1d2b25'; g.fillRect(0, 0, px, py); });
  const face = kit.panel(w, h, tex);
  face.position.set(x, y, z);
  face.rotation.y = ry;
  room.group.add(face);
  const fx = Math.sin(ry);
  const fz = Math.cos(ry);
  const place = (u, dy, bw, bh) => batch.box(bw, bh, 0.12, C.wood, x + Math.cos(ry) * u - fx * 0.03, y + dy, z - Math.sin(ry) * u - fz * 0.03, { ry });
  place(0, h / 2 + 0.05, w + 0.2, 0.1);
  place(0, -h / 2 - 0.05, w + 0.2, 0.1);
  place(-w / 2 - 0.05, 0, 0.1, h);
  place(w / 2 + 0.05, 0, 0.1, h);
  return (draw) => tex.userData.redraw((g) => {
    g.fillStyle = '#1d2b25'; g.fillRect(0, 0, px, py);
    g.textBaseline = 'middle';
    draw(g, px, py);
  });
}

function gate(ctx) {
  const { T, room, batch, kit, bulbs } = ctx;
  ctx.glow({ at: [GATE.x, 2.8, WING.south - 0.9], color: '#6aa8ff', power: 0.8, range: 3.4 });
  ctx.glow({ at: [9.1, 3.3, WING.south - 0.9], color: '#ffd9a0', power: 0.55, range: 3 });
  const g0 = GATE.x - GATE.half;
  const g1 = GATE.x + GATE.half;
  const z = WING.south;
  for (const x of [g0 - 0.06, g1 + 0.06]) {
    batch.box(0.26, GATE.height + 0.2, 0.44, LOG, x, (GATE.height + 0.2) / 2, z + 0.15);
    for (let i = 0; i < 9; i++) batch.ball(0.1, i % 2 ? 0x1e6b37 : 0x2a8447, x, 0.35 + i * 0.35, z - 0.08, { seg: 6, rings: 4 });
  }
  batch.box(GATE.half * 2 + 0.5, 0.26, 0.44, LOG, GATE.x, GATE.height + 0.1, z + 0.15);
  for (let i = 0; i <= 20; i++) {
    const u = i / 20;
    const x = g0 + u * GATE.half * 2;
    batch.ball(0.11, i % 2 ? 0x1e6b37 : 0x2a8447, x, GATE.height - 0.06 - Math.sin(u * PI) * 0.16, z - 0.08, { seg: 6, rings: 4 });
    bulbs.push([x, GATE.height - 0.14 - Math.sin(u * PI) * 0.16, z - 0.18, BULB_COLORS[i % BULB_COLORS.length]]);
  }
  sign(ctx, [{ text: '🧗 Parkour', size: 84 }], { x: GATE.x, y: 3.78, z: z - 0.05, ry: PI, w: 2.4, h: 0.62, px: 560, py: 146, bg: '#2b4a7a' });
  const mat = floorPatch(ctx, GATE.x, z - 0.55, 3.0, 0.9, (g, w, h) => {
    g.fillStyle = '#6b3f24'; g.fillRect(0, 0, w, h);
    g.strokeStyle = '#e9b65c'; g.lineWidth = 10; g.strokeRect(8, 8, w - 16, h - 16);
    g.fillStyle = '#fff6e6'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `700 54px ${FONT}`;
    g.fillText('⬆ Walk on to start ⬆', w / 2, h / 2, w - 40);
  }, { size: 512, lift: 0.02 });
  mat.rotation.z = PI;

  const rail = (x0, z0, x1, z1) => room.solid(x0, -1, z0, x1, HEIGHT, z1);
  rail(GATE.x - 2.1, EDGE, GATE.x - 1.8, ORIGIN.z + 2.1);
  rail(GATE.x + 1.8, EDGE, GATE.x + 2.1, ORIGIN.z + 2.1);
  rail(GATE.x - 2.1, ORIGIN.z + 1.8, GATE.x + 2.1, ORIGIN.z + 2.1);

  const shut = new T.Group();
  room.group.add(shut);
  const b = kit.batch();
  for (const x of [g0 + 0.25, g1 - 0.25]) {
    b.cyl(0.07, 0.07, 1.1, C.gold, x, 0.55, z - 0.3);
    b.cyl(0.2, 0.24, 0.07, C.iron, x, 0.035, z - 0.3);
    b.ball(0.11, C.gold, x, 1.15, z - 0.3);
  }
  for (let i = 0; i < 16; i++) {
    const u = (i + 0.5) / 16;
    b.box((GATE.half * 2 - 0.5) / 16 + 0.02, 0.09, 0.09, C.red, g0 + 0.25 + u * (GATE.half * 2 - 0.5), 1.02 - Math.sin(u * PI) * 0.22, z - 0.3, { rz: -Math.cos(u * PI) * 0.22 });
  }
  b.build(shut);
  sign({ ...ctx, room: { group: shut } }, [{ text: '⛔ Parkour is closed', size: 58 }, { text: 'by staff, for now', size: 34 }], { x: GATE.x, y: 1.75, z: z - 0.34, ry: PI, w: 2.2, h: 0.8, px: 640, py: 232, bg: '#7c1220' });
  shut.visible = false;
  let block = null;

  return (closed) => {
    if (closed === shut.visible) return;
    shut.visible = closed;
    if (closed) block = room.solid(g0, 0, z - 0.42, g1, HEIGHT, z - 0.1);
    else if (block) { block(); block = null; }
  };
}

function outside(ctx) {
  const { batch, bulbs } = ctx;
  const { west, east, south } = WING;
  const g0 = GATE.x - GATE.half - 0.2;
  const g1 = GATE.x + GATE.half + 0.2;
  const z = south + 0.3;
  const x0 = west - 0.4;
  const x1 = east + 0.4;
  for (let i = 0; i < 12; i++) {
    const y = 0.2 + i * 0.4;
    const color = i % 2 ? LOG : LOG_LIGHT;
    const top = y > GATE.height + 0.2;
    for (const [a, b] of top ? [[x0, x1]] : [[x0, g0], [g1, x1]]) batch.cyl(0.2, 0.2, b - a, color, (a + b) / 2, y, z + 0.06, { rz: PI / 2, seg: 8 });
  }
  batch.box(x1 - x0, 0.5, south - 8 + 0.9, C.snow, (x0 + x1) / 2, HEIGHT + 0.42, (8 + south) / 2 + 0.25);
  batch.box(x1 - x0 + 0.3, 0.14, 0.5, C.woodDark, (x0 + x1) / 2, HEIGHT + 0.16, z + 0.4);
  for (let i = 0; i < 46; i++) {
    const x = x0 + 0.3 + i * 0.69;
    const len = 0.16 + ((i * 7) % 5) * 0.07;
    batch.cone(0.05, len, 0xd8efff, x, HEIGHT + 0.09 - len / 2, z + 0.6, { rx: PI, seg: 5 });
    bulbs.push([x + 0.3, HEIGHT + 0.1, z + 0.66, BULB_COLORS[i % BULB_COLORS.length]]);
  }
  batch.box(x1 - x0, 0.3, 0.5, C.woodDark, (x0 + x1) / 2, -0.2, z + 0.1);
  for (const x of [west + 1, -12, -4, GATE.x - 2.6, GATE.x + 2.6, east - 0.6]) {
    batch.cyl(0.32, 0.4, 12, LOG, x, -6.2, z - 0.2, { seg: 9 });
    batch.box(0.16, 3.4, 0.16, LOG_LIGHT, x + 0.9, -1.7, z - 0.2, { rz: -0.55 });
  }
  buildWindows(ctx, [[-15, 0, -0.3], [-9, 1.7, 0.35], [0, 3.1, 0.25], [9.4, 0.6, -0.22]].map(([x, shift, lean]) => ({
    x, y: 2.1, z: z + 0.27, ry: 0, w: 1.45, h: 1.05, style: 'outside', view: [shift, lean, 0],
  })));
  sign(ctx, [{ text: '🏠 Lodge: walk back this way', size: 46 }], { x: GATE.x, y: 3.78, z: z + 0.3, w: 3, h: 0.56, px: 720, py: 134, bg: '#1d5c38' });
}

export function buildLodge(ctx, act) {
  shell(ctx);
  cosy(ctx);
  rack(ctx, act);
  firingLine(ctx, act);
  const setClosed = gate(ctx);
  outside(ctx);

  const parkour = canvasBoard(ctx, 9.1, 2.3, WING.south - 0.08, PI, 2.9, 2.2, 768, 584);
  sign(ctx, [{ text: '🏅 Best climbers', size: 54 }], { x: 9.1, y: 3.72, z: WING.south - 0.07, ry: PI, w: 1.9, h: 0.38, px: 540, py: 108 });
  const range = canvasBoard(ctx, 3.35, 2.25, WING.north + 0.13, 0, 2.7, 2.0, 720, 534);
  sign(ctx, [{ text: '⏱️ Range scores', size: 54 }], { x: 3.35, y: 3.55, z: WING.north + 0.12, w: 1.8, h: 0.38, px: 512, py: 108 });
  return { setClosed, parkour, range };
}
