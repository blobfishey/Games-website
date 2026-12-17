import { sound } from '../../../js/core/sound.js';
import { C, PI } from '../build.js';

sound.define('denfridge', (tone, noise) => {
  noise({ dur: 0.12, gain: 0.14, filterFrom: 700, filterTo: 200 });
  tone({ freq: 92, type: 'sine', dur: 0.6, gain: 0.09, delay: 0.08 });
});
sound.define('denpour', (tone, noise) => {
  noise({ dur: 1.3, gain: 0.08, filterFrom: 900, filterTo: 2600, delay: 0.1 });
  tone({ freq: 210, type: 'sawtooth', dur: 0.25, gain: 0.05 });
  tone({ freq: 988, type: 'sine', dur: 0.3, gain: 0.12, delay: 1.5 });
});

function floor(ctx) {
  const { batch } = ctx;
  for (let i = 0; i < 8; i++) {
    for (let j = 0; j < 8; j++) batch.box(0.47, 0.008, 0.49, (i + j) % 2 ? 0x9c3b32 : 0xe6d8bc, 6.4 + i * 0.47, 0.004, 1.95 + j * 0.49);
  }
}

function fridge(ctx) {
  const { T, room, batch, kit, stage, say } = ctx;
  const x = 9.56;
  const z = 2.26;
  const body = 0xdfe8ee;
  batch.box(0.07, 1.95, 0.8, body, 9.95, 0.975, z);
  for (const s of [-1, 1]) batch.box(0.72, 1.95, 0.05, body, x, 0.975, z + s * 0.385);
  batch.box(0.76, 0.08, 0.8, body, x, 1.93, z);
  batch.box(0.76, 0.14, 0.8, body, x, 0.07, z);
  batch.box(0.012, 1.74, 0.7, 0x7fb8d8, 9.9, 1.02, z, { lit: false });
  for (const y of [0.55, 1.0, 1.45]) batch.box(0.68, 0.025, 0.72, C.snow, x + 0.02, y, z, { lit: false });
  batch.box(0.16, 0.3, 0.16, 0xffffff, 9.55, 1.63, z - 0.2, { lit: false });
  batch.box(0.165, 0.09, 0.165, C.red, 9.55, 1.6, z - 0.2, { lit: false });
  batch.cyl(0.09, 0.09, 0.2, 0xd8313f, 9.55, 1.57, z + 0.14, { lit: false });
  batch.cyl(0.19, 0.19, 0.13, 0xf4fbff, 9.55, 1.09, z, { lit: false, seg: 16 });
  for (let i = 0; i < 5; i++) batch.ball(0.03, C.red, 9.55 + Math.cos(i * 1.26) * 0.12, 1.17, z + Math.sin(i * 1.26) * 0.12, { lit: false });
  for (let i = 0; i < 6; i++) batch.ball(0.07, i % 2 ? 0xff9a2a : 0x8fd14f, 9.5 + (i % 2) * 0.14, 0.63, z - 0.22 + Math.floor(i / 2) * 0.22, { lit: false });
  batch.box(0.3, 0.2, 0.4, 0xffd36b, 9.55, 0.3, z, { lit: false });
  room.solid(9.14, 0, z - 0.41, 10, 1.97, z + 0.41);

  const door = new T.Group();
  door.position.set(9.19, 0, z - 0.4);
  room.group.add(door);
  const parts = kit.batch();
  parts.box(0.09, 1.93, 0.8, body, -0.045, 0.975, 0.4);
  parts.box(0.04, 0.5, 0.045, C.steel, -0.12, 1.12, 0.68);
  parts.box(0.005, 0.02, 0.79, 0x9aa7b0, -0.093, 1.42, 0.4);
  for (const [y, zz, color] of [[1.7, 0.22, C.red], [1.62, 0.46, 0x2fbf63], [1.76, 0.6, 0x3f8cff], [0.9, 0.3, C.gold]]) parts.box(0.015, 0.09, 0.09, color, -0.098, y, zz);
  parts.box(0.008, 0.26, 0.22, C.cream, -0.096, 0.98, 0.3);
  parts.build(door);

  const sync = stage.sync;
  const isOpen = () => typeof sync.state('den.fridge', null) === 'number';
  let mineOpen = false;
  let shutIn = 0;
  let heard = false;
  stage.onDispose(sync.watch('den.fridge', (v, from) => {
    const now = typeof v === 'number';
    if (from && now !== heard && Math.hypot(stage.player.x - x, stage.player.z - z) < 12) sound.play(now ? 'denfridge' : 'mgthunk');
    heard = now;
  }));
  const shut = () => { sync.set('den.fridge', null); sound.play('mgthunk'); };
  room.spot({
    x: 9.0, y: 1.1, z, r: 1.4,
    label: () => (isOpen() ? 'Have some milk' : 'Open the fridge'),
    use: () => {
      if (isOpen()) {
        if (shutIn > 0 || !stage.consume({ kind: 'milk', color: 0xbfe4ff })) return;
        shutIn = 2.7;
        say('🥛 Ice cold. Santa will not miss one glass.');
        return;
      }
      mineOpen = true;
      heard = true;
      sync.set('den.fridge', Math.round(sync.now() * 100) / 100, { ttl: 40 });
      sound.play('denfridge');
      say('🥛 Milk, cake, carrots for the reindeer, and a very suspicious cheese.');
    },
  });
  stage.onDispose(stage.engine.onUpdate((dt) => {
    const open = isOpen();
    if (!open) { mineOpen = false; heard = false; }
    if (shutIn > 0) {
      shutIn -= dt;
      if (shutIn <= 0 && open) { heard = false; shut(); }
    }
    door.rotation.y += ((open ? -1.75 : 0) - door.rotation.y) * Math.min(1, dt * 8);
    if (open && mineOpen && Math.hypot(stage.player.x - x, stage.player.z - z) > 3) { mineOpen = false; heard = false; shut(); }
  }));
}

function machine(ctx) {
  const { T, room, batch, stage, say } = ctx;
  const z = 5.2;
  batch.box(0.85, 1.0, 1.0, C.wood, 9.5, 0.5, z);
  batch.box(1.0, 0.08, 1.06, C.woodDark, 9.47, 1.04, z);
  for (const dz of [-0.24, 0.24]) {
    batch.box(0.03, 0.66, 0.4, C.woodDark, 9.06, 0.48, z + dz);
    batch.ball(0.025, C.gold, 9.03, 0.68, z + dz * 0.3);
  }
  room.solid(8.96, 0, z - 0.52, 10, 1.1, z + 0.52);
  batch.box(0.32, 0.72, 0.52, C.red, 9.72, 1.44, z);
  batch.box(0.46, 0.2, 0.52, C.red, 9.5, 1.72, z);
  batch.box(0.44, 0.07, 0.52, 0xc8ccd4, 9.49, 1.115, z);
  batch.box(0.02, 0.18, 0.3, 0x1a1a1f, 9.26, 1.72, z);
  batch.box(0.01, 0.05, 0.05, 0x54ff9a, 9.248, 1.75, z - 0.08, { lit: false });
  batch.box(0.01, 0.05, 0.05, 0xffd36b, 9.248, 1.75, z + 0.08, { lit: false });
  batch.cyl(0.04, 0.03, 0.1, 0xc8ccd4, 9.4, 1.57, z);
  batch.cyl(0.14, 0.16, 0.22, 0xbfe4ff, 9.6, 1.93, z, { seg: 14 });
  batch.cyl(0.13, 0.15, 0.12, 0x4a2410, 9.6, 1.89, z, { seg: 14 });
  batch.cyl(0.075, 0.065, 0.14, C.cream, 9.4, 1.22, z);
  batch.torus(0.045, 0.013, C.cream, 9.4, 1.22, z + 0.085, { ry: PI / 2 });
  for (const dz of [-0.36, 0.36]) {
    batch.cyl(0.07, 0.06, 0.15, C.green, 9.3, 1.155, z + dz);
    batch.cyl(0.072, 0.072, 0.02, C.snow, 9.3, 1.19, z + dz);
  }
  batch.box(0.3, 0.05, 1.3, C.woodDark, 9.85, 2.5, 4.9);
  for (let i = 0; i < 6; i++) {
    batch.cyl(0.075, 0.075, 0.2, [0xbfe4ff, 0xffe2b0, 0xffc4d0][i % 3], 9.85, 2.63, 4.4 + i * 0.2);
    batch.cyl(0.08, 0.08, 0.03, [C.red, C.green, C.gold][i % 3], 9.85, 2.745, 4.4 + i * 0.2);
  }

  const stream = new T.Mesh(new T.CylinderGeometry(0.012, 0.012, 0.24, 6), new T.MeshBasicMaterial({ color: 0x7a4320 }));
  stream.position.set(9.4, 1.4, z);
  stream.visible = false;
  room.group.add(stream);
  const sync = stage.sync;
  let pouring = 0;
  let ready = false;
  const drink = () => {
    if (!stage.consume({ kind: 'cocoa', color: C.cream })) return false;
    ready = false;
    say('☕ One cocoa with far too much foam.');
    return true;
  };
  stage.onDispose(sync.watch('den.cocoa', (v, from) => {
    if (from && typeof v === 'number' && Math.hypot(stage.player.x - 9, stage.player.z - z) < 12) sound.play('denpour');
  }));
  stage.onDispose(stage.engine.onUpdate((dt) => {
    if (pouring > 0) {
      pouring -= dt;
      stream.visible = pouring > 0.25;
      stream.scale.x = stream.scale.z = 1 + Math.sin(pouring * 40) * 0.3;
      if (pouring <= 0) {
        ready = true;
        if (Math.hypot(stage.player.x - 8.95, stage.player.z - z) > 1.8 || !drink()) say('☕ Ding! Your cocoa is ready.');
      }
      return;
    }
    const t0 = sync.state('den.cocoa', null);
    const age = typeof t0 === 'number' ? sync.now() - t0 : -1;
    const on = age >= -0.2 && age < 1.35;
    stream.visible = on;
    if (on) stream.scale.x = stream.scale.z = 1 + Math.sin(age * 40) * 0.3;
  }));
  room.spot({
    x: 8.95, y: 1.2, z, r: 1.3, label: () => (ready ? 'Drink your cocoa' : 'Run the cocoa machine'),
    use: () => {
      if (pouring > 0 || stage.hands.busy) return;
      if (ready) { drink(); return; }
      pouring = 1.6;
      sync.set('den.cocoa', Math.round(sync.now() * 100) / 100, { ttl: 3 });
      sound.play('denpour');
    },
  });
}

function island(ctx) {
  const { T, room, batch, stage, say } = ctx;
  const x = 7.1;
  const z = 4.1;
  batch.box(0.72, 0.86, 1.7, C.green, x, 0.43, z);
  batch.box(0.74, 0.1, 1.72, C.woodDark, x, 0.05, z);
  batch.box(0.92, 0.08, 1.9, C.woodLight, x, 0.9, z);
  for (const s of [-1, 1]) for (const dz of [-0.55, 0, 0.55]) {
    batch.box(0.02, 0.56, 0.44, 0x2a8447, x + s * 0.37, 0.48, z + dz);
    batch.ball(0.025, C.gold, x + s * 0.39, 0.68, z + dz);
  }
  room.solid(x - 0.46, 0, z - 0.95, x + 0.46, 0.96, z + 0.95);
  for (const dz of [-0.5, 0.5]) {
    const sx = 6.34;
    batch.cyl(0.19, 0.17, 0.08, C.red, sx, 0.62, z + dz, { seg: 14 });
    for (const a of [0, 1, 2, 3]) batch.cyl(0.022, 0.028, 0.6, C.woodDark, sx + Math.cos(a * PI / 2 + PI / 4) * 0.13, 0.29, z + dz + Math.sin(a * PI / 2 + PI / 4) * 0.13, { seg: 6 });
    batch.torus(0.13, 0.014, C.woodDark, sx, 0.22, z + dz, { rx: PI / 2 });
    room.solid(sx - 0.18, 0, z + dz - 0.18, sx + 0.18, 0.66, z + dz + 0.18);
  }

  const cz = z - 0.45;
  batch.cyl(0.3, 0.27, 0.035, C.snow, x, 0.96, cz, { seg: 20 });
  batch.torus(0.285, 0.014, C.red, x, 0.98, cz, { rx: PI / 2, seg: 24 });
  const TOTAL = 10;
  const spots = [[-0.15, -0.08], [0, -0.16], [0.15, -0.07], [-0.14, 0.1], [0.02, 0.15], [0.15, 0.1], [0, -0.01], [-0.07, 0.02], [0.08, 0.02], [0, 0.04]];
  const cookie = new T.InstancedMesh(new T.CylinderGeometry(0.075, 0.075, 0.028, 10), new T.MeshLambertMaterial({ color: 0xc88a45 }), TOTAL);
  const chips = new T.InstancedMesh(new T.SphereGeometry(0.014, 5, 4), new T.MeshLambertMaterial({ color: 0x3a1e10 }), TOTAL * 4);
  const m = new T.Matrix4();
  spots.forEach(([dx, dz], i) => {
    const y = 0.995 + (i >= 6 ? 0.028 : 0) + (i === 9 ? 0.028 : 0);
    cookie.setMatrixAt(i, m.makeTranslation(x + dx, y, cz + dz));
    for (let k = 0; k < 4; k++) chips.setMatrixAt(i * 4 + k, m.makeTranslation(x + dx + Math.cos(k * 1.7 + i) * 0.04, y + 0.017, cz + dz + Math.sin(k * 1.7 + i) * 0.04));
  });
  cookie.frustumCulled = false;
  chips.frustumCulled = false;
  room.group.add(cookie, chips);
  const sync = stage.sync;
  const count = () => {
    const v = sync.state('den.cookie', null);
    return typeof v === 'number' ? Math.max(0, Math.min(TOTAL, Math.round(v))) : TOTAL;
  };
  let shown = -1;
  let eaten = 0;
  const lines = ['🍪 Chocolate chip. Excellent choice.', '🍪 Still warm from the oven!', '🍪 Crunchy on the edges, soft in the middle.', '🍪 You are now slightly faster. Probably not.'];
  room.spot({
    x, y: 1, z: cz, r: 1.6,
    label: () => (count() ? `Grab a cookie (${count()} left)` : 'The plate is empty. More are baking.'),
    use: () => {
      const had = count();
      if (!had || !stage.consume({ kind: 'cookie' })) return;
      const left = had - 1;
      sync.set('den.cookie', left, { ttl: left ? 90 : 6 });
      say(left ? lines[eaten++ % lines.length] : '🍪 You took the last one. Someone is already baking more.');
    },
  });
  stage.onDispose(stage.engine.onUpdate(() => {
    const n = count();
    if (n === shown) return;
    const refilled = shown === 0 && n === TOTAL;
    shown = n;
    cookie.count = n;
    chips.count = n * 4;
    if (refilled && Math.hypot(stage.player.x - x, stage.player.z - cz) < 10) sound.play('mgpick');
  }));

  batch.cyl(0.2, 0.2, 0.025, C.gold, x, 1.11, z + 0.45, { seg: 18 });
  batch.cyl(0.035, 0.07, 0.15, C.gold, x, 1.02, z + 0.45);
  batch.cyl(0.085, 0.085, 0.34, 0x5a2f18, x, 1.21, z + 0.45, { rz: PI / 2, ry: 0.5, seg: 14 });
  for (let i = 0; i < 6; i++) batch.ball(0.026, i % 2 ? C.red : C.green, x - 0.1 + i * 0.04, 1.3, z + 0.53 - i * 0.03);
  batch.cyl(0.07, 0.085, 0.24, C.snow, x + 0.18, 1.06, z + 0.05);
  batch.cyl(0.05, 0.07, 0.07, C.snow, x + 0.18, 1.21, z + 0.05);
  batch.torus(0.055, 0.016, C.snow, x + 0.18, 1.07, z - 0.04, { ry: PI / 2 });

  [[z - 0.45, 0xb8182b], [z + 0.45, 0x1e6b37]].forEach(([lz, color]) => {
    batch.box(0.012, 4.4 - 2.55, 0.012, 0x14100e, x, (4.4 + 2.55) / 2, lz);
    batch.cone(0.24, 0.22, color, x, 2.48, lz, { seg: 14 });
    batch.torus(0.235, 0.018, C.gold, x, 2.37, lz, { rx: PI / 2 });
    batch.ball(0.075, 0xffe9b0, x, 2.36, lz, { lit: false });
    ctx.glow({ at: [x, 2.0, lz], color: '#ffb862', power: 0.7, range: 3 });
    ctx.halo(x, 2.34, lz, '#ffd08a', 0.55);
  });
}

export function buildKitchen(ctx) {
  floor(ctx);
  fridge(ctx);
  machine(ctx);
  island(ctx);
}
