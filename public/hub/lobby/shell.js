export const HALL = { west: -9, east: 9, north: -7, south: 8, height: 4.4, arch: 2.5, archTop: 3.6 };
export const BULB_COLORS = ['#ff4d4d', '#ffd36b', '#4ddc7c', '#6bb8ff', '#fff2d0'];

const WALL = 0x23523c;
const STRIPE = 0x2a5f46;
const WOOD = 0x6b3f24;
const WOOD_DARK = 0x4a2a18;
const TRIM = 0xc9964a;

export function plankTexture(kit, repeat) {
  return kit.texture(256, 256, (g, w, h) => {
    const tones = ['#9a6339', '#8d5830', '#a56d40', '#855029'];
    for (let i = 0; i < 4; i++) {
      g.fillStyle = tones[i];
      g.fillRect(i * 64, 0, 64, h);
      g.fillStyle = 'rgba(40,20,8,0.55)';
      g.fillRect(i * 64, 0, 2, h);
      g.fillRect(i * 64, (i * 97) % h, 64, 2);
      g.strokeStyle = 'rgba(60,30,10,0.22)';
      for (let k = 0; k < 6; k++) {
        g.beginPath();
        const x = i * 64 + 8 + ((k * 23 + i * 11) % 48);
        g.moveTo(x, 0);
        g.bezierCurveTo(x + 6, h * 0.3, x - 6, h * 0.6, x + 2, h);
        g.stroke();
      }
    }
  }, { repeat });
}

function rug(ctx, x, z, w, d, base, rim, inner) {
  const { kit, room, T } = ctx;
  const tex = kit.texture(256, 256, (g, cw, ch) => {
    g.fillStyle = base; g.fillRect(0, 0, cw, ch);
    g.strokeStyle = rim; g.lineWidth = 14; g.strokeRect(14, 14, cw - 28, ch - 28);
    g.lineWidth = 4; g.strokeRect(36, 36, cw - 72, ch - 72);
    g.fillStyle = inner;
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
      const px = 60 + i * 45; const py = 60 + j * 45;
      g.beginPath(); g.moveTo(px, py - 12); g.lineTo(px + 12, py); g.lineTo(px, py + 12); g.lineTo(px - 12, py); g.fill();
    }
  });
  const mesh = kit.panel(w, d, tex, { lit: true });
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.set(x, 0.012 + Math.random() * 0.004, z);
  room.group.add(mesh);
  return new T.Vector3(x, 0, z);
}

export function buildShell(ctx) {
  const { T, room, kit, batch, stage, bulbs } = ctx;
  const { west, east, north, south, height, arch, archTop } = HALL;
  const width = east - west;
  const depth = south - north;

  stage.engine.scene.background = new T.Color(0x0e0a09);
  stage.engine.scene.fog = new T.Fog(0x140e0c, 20, 60);
  room.group.add(new T.HemisphereLight(0xffeccf, 0x7a5238, 1.85));
  const sun = new T.DirectionalLight(0xfff0da, 0.75);
  sun.position.set(-4, 8, 6);
  room.group.add(sun);
  ctx.glow({ at: [3.4, 2.4, 5], color: '#ffb466', power: 0.62, range: 5.4 });
  ctx.glow({ at: [-3.2, 2.5, 4.6], color: '#ffa04a', power: 0.34, range: 4.2 });
  ctx.glow({ at: [0, 3.2, -6.4], color: '#ffc070', power: 0.55, range: 4 });
  ctx.glow({ at: [4.3, 2.6, -6.3], color: '#ffd9a0', power: 0.42, range: 3 });
  ctx.glow({ at: [-4.3, 2.8, -6.3], color: '#46e08a', power: 0.45, range: 3.2 });
  ctx.glow({ at: [-1.2, 2.4, 7.1], color: '#53e0a8', power: 0.34, range: 3.4 });
  ctx.glow({ at: [5.6, 2.3, 7], color: '#ff6a9a', power: 0.4, range: 3.2 });

  const floor = kit.panel(width, depth, plankTexture(kit, [width / 3, depth / 3]), { lit: true });
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(0, 0, (north + south) / 2);
  room.group.add(floor);
  room.solid(-40, -1, -200, 40, 0, south + 1);

  const wall = (x0, z0, x1, z1, y0 = 0, y1 = height) => {
    batch.box(x1 - x0, y1 - y0, z1 - z0, WALL, (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
    room.solid(x0, y0, z0, x1, y1, z1);
  };
  wall(west - 0.3, north - 0.3, west, south + 0.3);
  wall(east, north - 0.3, east + 0.3, south + 0.3);
  wall(west, south, east, south + 0.3);
  wall(west, north - 0.3, -arch, north);
  wall(arch, north - 0.3, east, north);
  wall(-arch, north - 0.3, arch, north, archTop, height);

  batch.box(width, 0.2, depth, 0x7a5236, 0, height + 0.1, (north + south) / 2);
  room.solid(west, height, north, east, height + 0.3, south);
  for (const z of [-4.6, -1.2, 2.2, 5.6]) {
    batch.box(width, 0.26, 0.3, WOOD_DARK, 0, height - 0.13, z);
    for (const x of [-7.6, -3.8, 0, 3.8, 7.6]) batch.box(0.34, 0.1, 0.34, WOOD, x, height - 0.29, z);
    const spans = 6;
    for (let s = 0; s < spans; s++) {
      for (let i = 0; i < 8; i++) {
        const u = i / 8;
        const x = west + ((s + u) * width) / spans;
        const y = height - 0.34 - Math.sin(u * Math.PI) * 0.22;
        bulbs.push([x, y, z + 0.17, BULB_COLORS[(i + s) % BULB_COLORS.length]]);
        if (i === 4) ctx.glow({ at: [x, y - 0.45, z + 0.2], color: BULB_COLORS[(s + Math.round(z + 5)) % 4], power: 0.34, range: 2.7, group: (s + Math.round(z)) % 3 === 0 ? 3 : null });
        batch.box(width / spans / 8 + 0.02, 0.012, 0.012, 0x14261a, x + width / spans / 16, y + 0.035, z + 0.17, { rz: -Math.cos((u + 0.06) * Math.PI) * 0.34 });
      }
    }
  }

  const run = (len, cx, cz, ry) => {
    const place = (u, y, off, w, h, d, color) => {
      batch.box(w, h, d, color, cx + Math.cos(ry) * u + Math.sin(ry) * off, y, cz - Math.sin(ry) * u + Math.cos(ry) * off, { ry });
    };
    place(0, 0.55, 0.03, len, 1.1, 0.06, WOOD);
    place(0, 1.13, 0.06, len, 0.09, 0.12, TRIM);
    place(0, 0.09, 0.07, len, 0.18, 0.08, WOOD_DARK);
    place(0, height - 0.45, 0.05, len, 0.08, 0.1, TRIM);
    const n = Math.floor(len / 0.9);
    for (let i = 0; i <= n; i++) {
      const u = -len / 2 + 0.2 + (i * (len - 0.4)) / Math.max(1, n);
      place(u, 0.6, 0.08, 0.06, 0.78, 0.04, WOOD_DARK);
      place(u, (height - 0.45 + 1.18) / 2, 0.012, 0.16, height - 0.45 - 1.18, 0.012, STRIPE);
    }
  };
  run(depth, west, (north + south) / 2, Math.PI / 2);
  run(depth, east, (north + south) / 2, -Math.PI / 2);
  run(width, 0, south, Math.PI);
  run(east - arch, (east + arch) / 2, north, 0);
  run(-arch - west, (west - arch) / 2, north, 0);

  for (const s of [-1, 1]) {
    batch.box(0.34, archTop, 0.5, WOOD, s * (arch + 0.1), archTop / 2, north - 0.1);
    batch.box(0.44, 0.24, 0.6, WOOD_DARK, s * (arch + 0.1), 0.12, north - 0.1);
  }
  batch.box(arch * 2 + 0.6, 0.34, 0.5, WOOD, 0, archTop + 0.05, north - 0.1);
  for (let i = 0; i <= 44; i++) {
    const u = i / 44;
    const x = -arch - 0.2 + u * (arch * 2 + 0.4);
    const y = archTop - 0.12 - Math.abs(Math.sin(u * Math.PI * 3)) * 0.18;
    batch.ball(0.13, i % 2 ? 0x1e6b37 : 0x2a8447, x, y, north + 0.14, { seg: 6, rings: 4, sy: 0.8 });
    if (i % 4 === 2) bulbs.push([x, y - 0.06, north + 0.28, BULB_COLORS[(i / 4 | 0) % BULB_COLORS.length]]);
  }
  for (const u of [0, 1 / 3, 2 / 3, 1]) {
    const x = -arch - 0.2 + u * (arch * 2 + 0.4);
    batch.ball(0.09, 0xc8182b, x, archTop - 0.08, north + 0.27);
    batch.box(0.07, 0.24, 0.02, 0xc8182b, x - 0.06, archTop - 0.24, north + 0.27, { rz: -0.3 });
    batch.box(0.07, 0.24, 0.02, 0xc8182b, x + 0.06, archTop - 0.24, north + 0.27, { rz: 0.3 });
  }
  const title = kit.panel(2.6, 0.62, kit.sign([{ text: '❄️ Game rooms ❄️', size: 74 }], { w: 640, h: 152 }), { clear: true });
  title.position.set(0, archTop + 0.45, north + 0.17);
  room.group.add(title);

  rug(ctx, 6.1, 0.7, 3.0, 3.8, '#8f1b24', '#e9b65c', '#f1e4c8');
  rug(ctx, 0, 2.2, 4.6, 3.6, '#1d4a34', '#e9b65c', '#b8182b');
  rug(ctx, -6.6, -4.4, 4.4, 4.4, '#7c1220', '#f1e4c8', '#e9b65c');
}
