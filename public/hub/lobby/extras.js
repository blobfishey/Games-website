import { toast } from '../../js/core/ui.js';
import { sound } from '../../js/core/sound.js';
import { since, stamp, heard } from './shared.js';

const PI = Math.PI;

sound.define('lobbyglobe', (tone, _noise, v = 1) => [1318, 1568, 1976, 2349, 1976].forEach((f, i) => tone({ freq: f, type: 'sine', dur: 0.22, gain: 0.07 * v, delay: i * 0.09 })));
sound.define('lobbyfish', (tone, _noise, v = 1) => [0, 0.14, 0.22, 0.4].forEach((delay, i) => tone({ freq: 300 + i * 70, type: 'sine', dur: 0.08, gain: 0.1 * v, delay, slideTo: 760 + i * 60 })));

function aquarium(ctx) {
  const { T, room, batch, stage } = ctx;
  const x = -8.62;
  const z = -0.6;
  batch.box(0.66, 0.66, 1.86, 0x4a2a18, x, 0.33, z);
  batch.box(0.7, 0.07, 1.92, 0x6b3f24, x, 0.695, z);
  for (const dz of [-0.46, 0.46]) {
    batch.box(0.02, 0.48, 0.8, 0x6b3f24, x + 0.34, 0.34, z + dz);
    batch.ball(0.028, 0xd9a441, x + 0.37, 0.34, z + dz * 0.2);
  }
  batch.box(0.03, 0.58, 1.72, 0x1556a8, x - 0.26, 1.02, z, { lit: false });
  batch.box(0.54, 0.07, 1.7, 0xd9b87a, x, 0.765, z);
  for (let i = 0; i < 24; i++) batch.ball(0.028, [0xe8424f, 0xffd36b, 0x8fd1ff, 0xf1e4c8][i % 4], x - 0.16 + ((i * 7) % 9) * 0.045, 0.8, z - 0.78 + i * 0.067, { seg: 6, rings: 4 });
  for (const [dz, h] of [[-0.66, 0.36], [-0.55, 0.24], [0.6, 0.42], [0.7, 0.26], [0.1, 0.18]]) {
    batch.cone(0.04, h, 0x2fbf63, x - 0.14, 0.8 + h / 2, z + dz, { seg: 6 });
    batch.cone(0.03, h * 0.7, 0x1e8a46, x - 0.08, 0.8 + h * 0.35, z + dz + 0.06, { seg: 6 });
  }
  batch.box(0.12, 0.15, 0.2, 0x9aa0aa, x - 0.12, 0.875, z + 0.34);
  for (const s of [-1, 1]) {
    batch.cyl(0.045, 0.045, 0.2, 0x8a909a, x - 0.12, 0.9, z + 0.34 + s * 0.12);
    batch.cone(0.06, 0.09, 0xb8182b, x - 0.12, 1.04, z + 0.34 + s * 0.12, { seg: 8 });
  }
  for (const s of [-1, 1]) for (const t of [-1, 1]) batch.box(0.035, 0.62, 0.035, 0x30343a, x + s * 0.28, 1.04, z + t * 0.87);
  batch.box(0.62, 0.09, 1.8, 0x30343a, x, 1.37, z);
  batch.box(0.44, 0.012, 1.6, 0xbff4ff, x, 1.322, z, { lit: false });
  room.solid(-9, 0, z - 0.97, x + 0.37, 1.45, z + 0.97);

  const water = new T.Mesh(new T.BoxGeometry(0.55, 0.53, 1.72), new T.MeshBasicMaterial({ color: 0x4ac4ff, transparent: true, opacity: 0.16, depthWrite: false }));
  water.position.set(x + 0.005, 1.04, z);
  room.group.add(water);

  const COUNT = 8;
  const colors = [0xff8c1a, 0xffd23a, 0xff5a7a, 0xf4fbff, 0x9a7cff, 0xff8c1a, 0x4dffb0, 0xff6a3a];
  const bodies = new T.InstancedMesh(new T.SphereGeometry(0.05, 8, 6), new T.MeshBasicMaterial(), COUNT);
  const tails = new T.InstancedMesh(new T.ConeGeometry(0.038, 0.06, 4), new T.MeshBasicMaterial(), COUNT);
  bodies.frustumCulled = false;
  tails.frustumCulled = false;
  const tint = new T.Color();
  colors.forEach((c, i) => { bodies.setColorAt(i, tint.set(c)); tails.setColorAt(i, tint.set(c).multiplyScalar(0.8)); });
  room.group.add(bodies, tails);
  const flakes = new Float32Array(14 * 3);
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.BufferAttribute(flakes, 3));
  const food = new T.Points(geo, new T.PointsMaterial({ color: 0xffc070, size: 0.025 }));
  food.frustumCulled = false;
  food.visible = false;
  room.group.add(food);

  const fish = colors.map((_c, i) => ({ p: i * 1.9, v: 0.35 + (i % 4) * 0.11, y: 0.9 + ((i * 3) % 8) * 0.045, dx: -0.14 + (i % 3) * 0.13, z: z + Math.sin(i * 2.4) * 0.6, dir: i % 2 ? 1 : -1 }));
  const dummy = new T.Object3D();
  const sync = stage.sync;
  const FEED = 5;
  const LAP = 1.52;
  let away = true;
  stage.onDispose(heard(stage, sync, 'lby.fish', x, z, 12, (v) => sound.play('lobbyfish', v)));
  stage.onDispose(stage.engine.onUpdate((dt, time) => {
    if (Math.hypot(stage.player.x - x, stage.player.z - z) > 14) { away = true; return; }
    const T0 = sync.now();
    const eaten = since(sync, 'lby.fish', FEED);
    const fed = eaten < 0 ? 0 : FEED - eaten;
    food.visible = fed > 0;
    if (fed > 0) {
      for (let i = 0; i < 14; i++) {
        flakes[i * 3] = x - 0.1 + (i % 4) * 0.07;
        flakes[i * 3 + 1] = Math.max(0.84, 1.29 - eaten * (0.08 + (i % 5) * 0.012));
        flakes[i * 3 + 2] = z - 0.22 + ((i * 5) % 14) * 0.032 + Math.sin(T0 * 2 + i) * 0.015;
      }
      geo.attributes.position.needsUpdate = true;
    }
    fish.forEach((f, i) => {
      let goal;
      let way;
      if (fed > 0) {
        goal = z + Math.sin(i * 1.7 + T0 * 2) * 0.24;
        way = goal > f.z ? 1 : -1;
      } else {
        const m = ((i * 0.9 + f.v * 0.55 * T0) % (LAP * 2) + LAP * 2) % (LAP * 2);
        goal = z - 0.76 + (m < LAP ? m : LAP * 2 - m);
        way = m < LAP ? 1 : -1;
      }
      if (away) f.z = goal;
      else f.z += Math.max(-dt * 0.8, Math.min(dt * 0.8, goal - f.z));
      f.dir = fed > 0 || Math.abs(goal - f.z) < 0.05 ? way : (goal > f.z ? 1 : -1);
      const yy = f.y + Math.sin(time * 1.3 + f.p) * 0.035 + (fed > 0 ? (1.18 - f.y) * 0.6 : 0);
      const wag = Math.sin(time * 9 + f.p) * 0.35;
      dummy.position.set(x + f.dx, yy, f.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(0.5, 0.75, 1.25);
      dummy.updateMatrix();
      bodies.setMatrixAt(i, dummy.matrix);
      dummy.position.set(x + f.dx + wag * 0.02, yy, f.z - f.dir * 0.082);
      dummy.rotation.set(f.dir * PI / 2, wag, 0, 'YXZ');
      dummy.scale.set(0.3, 1, 1);
      dummy.updateMatrix();
      tails.setMatrixAt(i, dummy.matrix);
    });
    away = false;
    bodies.instanceMatrix.needsUpdate = true;
    tails.instanceMatrix.needsUpdate = true;
  }));
  ctx.glow({ at: [-7.7, 1.1, z], color: '#22d8ff', power: 0.95, range: 3, group: 3 });
  ctx.glow({ at: [-8.0, 1.6, z], color: '#40e0ff', power: 0.5, range: 2 });
  room.spot({ x: -8.0, y: 1.1, z, r: 1.6, label: 'Feed the fish', use: () => { if (since(sync, 'lby.fish', FEED) >= 0) return; stamp(sync, 'lby.fish', FEED); sound.play('lobbyfish'); toast('🐠 Dinner time!', 'info', 1800); } });
}

function globe(ctx) {
  const { T, room, batch, stage } = ctx;
  const x = -3.0;
  const z = 4.4;
  batch.cyl(0.36, 0.4, 0.08, 0x4a2a18, x, 0.04, z, { seg: 18 });
  batch.cyl(0.09, 0.12, 0.68, 0x6b3f24, x, 0.4, z);
  batch.cyl(0.42, 0.34, 0.08, 0x9a6339, x, 0.76, z, { seg: 20 });
  batch.cyl(0.25, 0.3, 0.14, 0xb8182b, x, 0.87, z, { seg: 20 });
  batch.torus(0.265, 0.02, 0xd9a441, x, 0.93, z, { rx: PI / 2, seg: 24 });
  batch.cyl(0.24, 0.24, 0.035, 0xf4fbff, x, 0.955, z, { seg: 20 });
  batch.box(0.13, 0.11, 0.11, 0x2b4a7a, x - 0.06, 1.03, z);
  batch.cone(0.11, 0.09, 0xf4fbff, x - 0.06, 1.13, z, { seg: 4, ry: PI / 4 });
  batch.box(0.035, 0.035, 0.004, 0xffd36b, x - 0.06, 1.03, z + 0.058, { lit: false });
  batch.cone(0.06, 0.2, 0x1f6b3a, x + 0.1, 1.07, z - 0.03, { seg: 8 });
  batch.ball(0.016, 0xffd36b, x + 0.1, 1.18, z - 0.03, { lit: false });
  room.solid(x - 0.4, 0, z - 0.4, x + 0.4, 1.4, z + 0.4);

  const glass = new T.Mesh(new T.SphereGeometry(0.29, 22, 16), new T.MeshBasicMaterial({ color: 0xbfe4ff, transparent: true, opacity: 0.14, depthWrite: false }));
  glass.position.set(x, 1.17, z);
  room.group.add(glass);
  const shine = new T.Mesh(new T.TorusGeometry(0.22, 0.008, 4, 16, PI * 0.45), new T.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.6, depthWrite: false }));
  shine.position.set(x, 1.19, z + 0.19);
  shine.rotation.z = PI * 0.55;
  room.group.add(shine);

  const COUNT = 70;
  const at = new Float32Array(COUNT * 3);
  const seeds = Array.from({ length: COUNT }, (_v, i) => ({ a: i * 2.4, r: 0.04 + ((i * 7) % 19) / 19 * 0.18, f: 0.97 + ((i * 3) % 7) * 0.004, y: ((i * 11) % 23) / 23 }));
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.BufferAttribute(at, 3));
  const snow = new T.Points(geo, new T.PointsMaterial({ color: 0xffffff, size: 0.018 }));
  snow.frustumCulled = false;
  room.group.add(snow);
  const sync = stage.sync;
  const SHAKE = 3.4;
  let swirl = 0;
  let spinning = false;
  const place = (time) => {
    const k = Math.min(1, swirl / 2.5);
    seeds.forEach((s, i) => {
      const spin = s.a + time * (0.2 + k * 4) * (i % 2 ? 1 : 0.7);
      const low = 0.975 + (i % 5) * 0.004;
      at[i * 3] = x + Math.cos(spin) * s.r;
      at[i * 3 + 1] = low + (s.y * 0.36 + Math.sin(time * 3 + i) * 0.02) * k;
      at[i * 3 + 2] = z + Math.sin(spin) * s.r;
    });
    geo.attributes.position.needsUpdate = true;
  };
  place(0);
  stage.onDispose(heard(stage, sync, 'lby.globe', x, z, 12, (v) => sound.play('lobbyglobe', v)));
  stage.onDispose(stage.engine.onUpdate(() => {
    const e = since(sync, 'lby.globe', SHAKE / 0.55);
    swirl = e < 0 ? 0 : Math.max(0, SHAKE - e * 0.55);
    if (swirl <= 0 && !spinning) return;
    spinning = swirl > 0;
    place(sync.now());
  }));
  ctx.glow({ at: [x, 1.6, z + 0.2], color: '#a8d8ff', power: 0.45, range: 1.9 });
  room.spot({ x, y: 1.1, z, r: 1.4, label: 'Shake the snow globe', use: () => { if (stamp(sync, 'lby.globe', SHAKE / 0.55, 1.5)) sound.play('lobbyglobe'); } });
}

function lanterns(ctx) {
  const { batch } = ctx;
  [[-3.6, 3.05, -0.8, '#ff5aa8', 0xff7ab8, 0xffd36b], [3.4, 3.1, -4.2, '#3fd8c0', 0x6af0d8, 0xffa04a], [3.1, 3.15, 2.6, '#8a7aff', 0xa89cff, 0xff6a6a]].forEach(([x, y, z, color, a, b], i) => {
    batch.box(0.012, 4.4 - y - 0.2, 0.012, 0x14100e, x, (4.4 + y + 0.2) / 2, z);
    batch.cone(0.2, 0.14, 0x30343a, x, y + 0.23, z, { seg: 8 });
    for (let k = 0; k < 8; k++) {
      const t = k * PI / 4;
      batch.box(0.11, 0.27, 0.012, k % 2 ? a : b, x + Math.sin(t) * 0.14, y + 0.02, z + Math.cos(t) * 0.14, { ry: t, lit: false });
      batch.box(0.012, 0.29, 0.012, 0x30343a, x + Math.sin(t + PI / 8) * 0.152, y + 0.02, z + Math.cos(t + PI / 8) * 0.152);
    }
    batch.torus(0.15, 0.014, 0x30343a, x, y - 0.13, z, { rx: PI / 2, seg: 8 });
    batch.cone(0.06, 0.1, 0x30343a, x, y - 0.19, z, { seg: 8, rx: PI });
    ctx.glow({ at: [x, y - 0.3, z], color, power: 0.6, range: 2.9, group: i === 1 ? 3 : null });
    ctx.halo(x, y, z, color, 0.55);
  });
}

export function buildExtras(ctx) {
  aquarium(ctx);
  globe(ctx);
  lanterns(ctx);
}
