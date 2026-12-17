import { stringBulbs } from '../lobby/index.js';

export const PI = Math.PI;
export const C = {
  wood: 0x6b3f24, woodDark: 0x4a2a18, woodLight: 0x9a6339, trim: 0xc9964a, gold: 0xd9a441, red: 0xb8182b, redDark: 0x7c1220,
  green: 0x1e6b37, wall: 0x23523c, stripe: 0x2a5f46, cream: 0xf1e4c8, snow: 0xf4fbff, steel: 0x6d747d, iron: 0x30343a, stone: 0x8d7e72,
};
export const FONT = 'Fredoka, Nunito, system-ui, sans-serif, "Noto Color Emoji"';

export function turned(ctx, quarter, ox = 0, oz = 0) {
  const { T, stage, kit, base } = ctx;
  const angle = quarter * PI / 2;
  const cos = Math.round(Math.cos(angle));
  const sin = Math.round(Math.sin(angle));
  const group = new T.Group();
  group.position.set(ox, 0, oz);
  group.rotation.y = angle;
  base.group.add(group);
  const at = (x, z) => [x * cos + z * sin + ox, -x * sin + z * cos + oz];
  const room = {
    group,
    solid(x0, y0, z0, x1, y1, z1) {
      const a = at(x0, z0);
      const b = at(x1, z1);
      return base.solid(Math.min(a[0], b[0]), y0, Math.min(a[1], b[1]), Math.max(a[0], b[0]), y1, Math.max(a[1], b[1]));
    },
    spot(o) {
      const [x, z] = at(o.x, o.z);
      return base.spot({ ...o, x, z });
    },
    seat(o) {
      const [x, z] = at(o.x, o.z);
      return base.seat({ ...o, x, z, yaw: o.yaw + angle });
    },
  };
  const glow = (o) => {
    const [x, z] = at(o.at[0], o.at[2]);
    return ctx.glow({ ...o, at: [x, o.at[1], z] });
  };
  const halo = (x, y, z, color, k) => {
    const [wx, wz] = at(x, z);
    ctx.halo(wx, y, wz, color, k);
  };
  return { ...ctx, stage, room, at, glow, halo, batch: kit.batch(), bulbs: [] };
}

export function finish(ctx) {
  ctx.batch.build(ctx.room.group);
  if (ctx.bulbs.length) stringBulbs(ctx);
}

export function sign(ctx, lines, { x, y, z, ry = 0, w = 1.8, h = 0.56, px = 512, py = 160, bg, edge, fg } = {}) {
  const tex = ctx.kit.sign(lines, { w: px, h: py, ...(bg ? { bg } : {}), ...(edge ? { edge } : {}), ...(fg ? { fg } : {}) });
  const mesh = ctx.kit.panel(w, h, tex, { clear: true });
  mesh.position.set(x, y, z);
  mesh.rotation.y = ry;
  ctx.room.group.add(mesh);
  return mesh;
}

export function floorPatch(ctx, x, z, w, d, draw, { size = 256, lift = 0.01 } = {}) {
  const mesh = ctx.kit.panel(w, d, ctx.kit.texture(size, size, draw), { lit: true });
  mesh.rotation.x = -PI / 2;
  mesh.position.set(x, lift, z);
  ctx.room.group.add(mesh);
  return mesh;
}

export const rugDraw = (base, rim, inner) => (g, w, h) => {
  g.fillStyle = base; g.fillRect(0, 0, w, h);
  g.strokeStyle = rim; g.lineWidth = 14; g.strokeRect(14, 14, w - 28, h - 28);
  g.lineWidth = 4; g.strokeRect(36, 36, w - 72, h - 72);
  g.fillStyle = inner;
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
    const px = 60 + i * 45; const py = 60 + j * 45;
    g.beginPath(); g.moveTo(px, py - 12); g.lineTo(px + 12, py); g.lineTo(px, py + 12); g.lineTo(px - 12, py); g.fill();
  }
};

export function tagSprite(T, text, { color = '#ffd36b', width = 1.3 } = {}) {
  const canvas = document.createElement('canvas');
  canvas.width = 512; canvas.height = 112;
  const g = canvas.getContext('2d');
  g.font = `700 46px ${FONT}`;
  const w = Math.min(500, g.measureText(text).width + 44);
  g.fillStyle = 'rgba(28,16,10,0.82)';
  g.beginPath(); g.roundRect((512 - w) / 2, 14, w, 84, 40); g.fill();
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillStyle = color;
  g.fillText(text, 256, 58, 470);
  const tex = new T.CanvasTexture(canvas);
  tex.colorSpace = T.SRGBColorSpace;
  const sprite = new T.Sprite(new T.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }));
  sprite.scale.set(width, width * 112 / 512, 1);
  return sprite;
}

export function bake(T, batch, object, { x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, scale = 1, lift = 1 } = {}) {
  const holder = new T.Group();
  holder.position.set(x, y, z);
  holder.rotation.set(rx, ry, rz, 'YXZ');
  holder.scale.setScalar(scale);
  holder.add(object);
  holder.updateMatrixWorld(true);
  const color = new T.Color();
  object.traverseVisible((o) => {
    if (!o.isMesh) return;
    const m = Array.isArray(o.material) ? o.material[0] : o.material;
    if (m.transparent && m.opacity < 0.6) return;
    const g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
    if (!g.attributes.normal) g.computeVertexNormals();
    g.applyMatrix4(o.matrixWorld);
    color.copy(m.color || color.set(0x888888)).multiplyScalar(lift);
    color.r = Math.min(1, color.r + 0.015); color.g = Math.min(1, color.g + 0.015); color.b = Math.min(1, color.b + 0.015);
    batch.add(g, color.getHex(), 0, 0, 0);
  });
  holder.remove(object);
}
