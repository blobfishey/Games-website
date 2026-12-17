import { BULB_COLORS } from '../../lobby/shell.js';
import { C, PI } from '../build.js';
import { ORIGIN } from './plan.js';

const SPAN = 32;
const COUNT = 7;
const GROUND = -12;
const FIRST = ORIGIN.z + 8;

export function buildNight(ctx, group) {
  const { T, kit, touch } = ctx;
  const rand = (() => { let s = 11; return () => { s = (s * 16807) % 2147483647; return s / 2147483647; }; })();

  const b = kit.batch();
  b.box(130, 0.2, SPAN, 0xc9dbee, ORIGIN.x, GROUND - 0.1, SPAN / 2);
  const trees = touch ? 18 : 30;
  for (let i = 0; i < trees; i++) {
    const side = i % 2 ? 1 : -1;
    const x = ORIGIN.x + side * (10 + rand() * 24);
    const z = rand() * (SPAN - 2) + 1;
    const s = 1.4 + rand() * 2.1;
    b.cyl(0.14 * s, 0.18 * s, 0.6 * s, 0x4a2a18, x, GROUND + 0.3 * s, z, { seg: 5 });
    b.cone(0.95 * s, 1.5 * s, 0x1a4a30, x, GROUND + 1.2 * s, z, { seg: 7 });
    b.cone(0.68 * s, 1.3 * s, 0x1f5a38, x, GROUND + 2.0 * s, z, { seg: 7 });
    b.cone(0.3 * s, 0.56 * s, C.snow, x, GROUND + 2.45 * s, z, { seg: 7 });
    if (i % 5 === 0) b.box(0.3 * s, 0.3 * s, 0.05, 0xffd36b, x - side * 0.5 * s, GROUND + 1.0 * s, z, { lit: false, ry: PI / 4 });
  }
  for (let i = 0; i < 4; i++) {
    const side = i % 2 ? 1 : -1;
    const x = ORIGIN.x + side * (48 + rand() * 12);
    const h = 16 + rand() * 16;
    const r = 11 + rand() * 6;
    const z = 4 + i * 8;
    b.cone(r, h, 0x33456e, x, GROUND + h / 2, z, { seg: 6 });
    b.cone(r * 0.34, h * 0.34, 0xdce8f8, x, GROUND + h * 0.84, z, { seg: 6 });
  }
  for (let i = 0; i < 2; i++) {
    const x = ORIGIN.x + (i ? 1 : -1) * (12 + rand() * 5);
    const z = 6 + i * 17;
    b.box(3.2, 2.0, 2.8, 0x6b3f24, x, GROUND + 1.0, z);
    b.cone(2.7, 1.5, C.snow, x, GROUND + 2.75, z, { seg: 4, ry: PI / 4 });
    for (const dz of [-1.41, 1.41]) b.box(0.6, 0.6, 0.02, 0xffd36b, x, GROUND + 1.1, z + dz, { lit: false });
  }
  const R = 19;
  for (const x of [-R, R]) {
    b.cyl(0.2, 0.26, 18, 0x4a2a18, ORIGIN.x + x, GROUND + 9, 2, { seg: 6 });
    b.ball(0.45, C.red, ORIGIN.x + x, 6.3, 2, { seg: 8, rings: 6 });
  }
  for (let i = 0; i <= 44; i++) {
    const u = i / 44;
    const x = ORIGIN.x - R + u * R * 2;
    const y = 6 + Math.sin(u * PI) * 11;
    b.ball(0.2, BULB_COLORS[i % BULB_COLORS.length], x, y, 2, { seg: 5, rings: 4, lit: false });
  }
  const first = new T.Group();
  b.build(first);
  const segments = Array.from({ length: COUNT }, (_, i) => (i ? first.clone() : first));
  for (const seg of segments) group.add(seg);

  const points = (n, place, size, color, opacity, fog) => {
    const at = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) place(at, i * 3);
    const geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.BufferAttribute(at, 3));
    const p = new T.Points(geo, new T.PointsMaterial({ color, size, transparent: true, opacity, depthWrite: false, fog }));
    p.frustumCulled = false;
    p.renderOrder = -1;
    group.add(p);
    return p;
  };
  const stars = points(touch ? 180 : 420, (a, k) => {
    const yaw = rand() * PI * 2;
    const up = 0.06 + rand() * 1.4;
    a[k] = Math.cos(yaw) * Math.cos(up) * 180;
    a[k + 1] = Math.sin(up) * 180;
    a[k + 2] = Math.sin(yaw) * Math.cos(up) * 180;
  }, 1.1, 0xfff6e0, 0.9, false);
  const moon = new T.Mesh(new T.CircleGeometry(9, 28), new T.MeshBasicMaterial({ color: 0xfff1c4, fog: false }));
  group.add(moon);

  const flakes = touch ? 220 : 520;
  const spread = (a, k, z) => {
    a[k] = ORIGIN.x + (Math.random() - 0.5) * 44;
    a[k + 1] = GROUND + Math.random() * 34;
    a[k + 2] = z + Math.random() * 56;
  };
  const snow = points(flakes, (a, k) => spread(a, k, ORIGIN.z + 2), 0.09, 0xffffff, 0.85, true);

  return {
    update(dt, time, z) {
      const base = Math.max(0, Math.floor((z - FIRST) / SPAN) - 1);
      segments.forEach((seg, i) => { seg.position.z = FIRST + (base + i) * SPAN; });
      stars.position.set(ORIGIN.x, GROUND, z);
      moon.position.set(ORIGIN.x - 52, 62, z + 165);
      moon.lookAt(ORIGIN.x, 2, z);
      const at = snow.geometry.attributes.position.array;
      const near = Math.max(ORIGIN.z + 1, z - 6);
      for (let i = 0; i < flakes; i++) {
        const k = i * 3;
        at[k + 1] -= (1 + (i % 7) * 0.18) * dt;
        at[k] += Math.sin(time * 0.8 + i) * dt * 0.35;
        if (at[k + 1] < GROUND) at[k + 1] += 34;
        if (at[k + 2] < near || at[k + 2] > near + 60) spread(at, k, near);
      }
      snow.geometry.attributes.position.needsUpdate = true;
    },
  };
}
