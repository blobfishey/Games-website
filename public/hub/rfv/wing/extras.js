import { toast } from '../../../js/core/ui.js';
import { sound } from '../../../js/core/sound.js';
import { C, PI } from '../build.js';

sound.define('wingbell', (tone, _noise, vol = 1) => {
  [[988, 0.2], [1480, 0.09], [2470, 0.04]].forEach(([freq, gain]) => tone({ freq, type: 'sine', dur: 1.2, gain: gain * vol }));
});

function stove(ctx) {
  const { T, room, batch, stage, uses } = ctx;
  const x = 10.3;
  const z = 15.3;
  batch.box(0.86, 0.06, 0.98, C.stone, x, 0.04, z);
  for (const s of [-1, 1]) for (const t of [-1, 1]) batch.cyl(0.03, 0.045, 0.14, C.iron, x + s * 0.18, 0.13, z + t * 0.2, { seg: 6 });
  batch.cyl(0.3, 0.26, 0.56, 0x25282e, x, 0.48, z, { seg: 14 });
  batch.cyl(0.34, 0.34, 0.06, C.iron, x, 0.79, z, { seg: 14 });
  batch.cyl(0.33, 0.33, 0.05, C.iron, x, 0.2, z, { seg: 14 });
  batch.box(0.04, 0.26, 0.3, C.iron, x - 0.29, 0.48, z);
  batch.box(0.012, 0.18, 0.22, 0xff8c2a, x - 0.314, 0.48, z, { lit: false });
  for (let i = 0; i < 3; i++) batch.box(0.014, 0.2, 0.016, C.iron, x - 0.324, 0.48, z - 0.07 + i * 0.07);
  batch.cyl(0.08, 0.08, 0.6, C.iron, x + 0.04, 1.12, z, { seg: 10 });
  batch.cyl(0.085, 0.085, 0.62, C.iron, x + 0.35, 1.42, z, { rz: PI / 2, seg: 10 });
  batch.ball(0.09, C.iron, x + 0.04, 1.42, z, { seg: 10, rings: 8 });
  batch.cyl(0.11, 0.09, 0.13, C.red, x - 0.06, 0.89, z + 0.08);
  batch.cone(0.04, 0.1, C.red, x - 0.06, 0.93, z + 0.21, { rx: PI / 2 + 0.3, seg: 6 });
  batch.torus(0.08, 0.012, C.iron, x - 0.06, 0.97, z + 0.08, { arc: PI, ry: PI / 2 });
  room.solid(x - 0.42, 0, z - 0.48, 11, 1.0, z + 0.48);
  ctx.glow({ at: [x - 0.9, 0.55, z], color: '#ff7a24', power: 1.0, range: 3.4, group: 0 });
  ctx.halo(x - 0.36, 0.48, z, '#ff8a2a', 0.4);
  let n = 0;
  const flare = new T.Mesh(new T.PlaneGeometry(0.3, 0.34), new T.MeshBasicMaterial({ color: 0xffa23a, transparent: true, opacity: 0, depthWrite: false, side: T.DoubleSide }));
  flare.rotation.y = -PI / 2;
  flare.position.set(x - 0.33, 0.48, z);
  flare.visible = false;
  room.group.add(flare);
  let heat = 0;
  const warm = uses.add('stove', {
    x, z, range: 14,
    run: (i, remote) => {
      heat = 1.4;
      if (remote) sound.play('hubcrackle', 0.12);
    },
  });
  stage.onDispose(stage.engine.onUpdate((dt, time) => {
    if (heat <= 0) { flare.visible = false; return; }
    heat = Math.max(0, heat - dt);
    flare.visible = true;
    const k = Math.min(1, heat / 0.5);
    flare.material.opacity = 0.75 * k * (0.75 + Math.sin(time * 31) * 0.25);
    flare.scale.set(1 + (1 - k) * 0.2, 1 + Math.sin(time * 17) * 0.12 * k, 1);
  }));
  room.spot({ x: x - 0.6, y: 0.9, z, r: 1.3, label: 'Warm your hands', use: () => { sound.play('hubcrackle', 0.12); warm(0); toast(['🔥 Toasty.', '🔥 Your fingers can feel things again.', '🔥 The kettle is nearly there.'][n++ % 3], 'info', 1800); } });
}

function bell(ctx) {
  const { T, room, batch, kit, stage } = ctx;
  const x = 2.55;
  const z = 22.45;
  batch.cyl(0.2, 0.24, 0.07, C.woodDark, x, 0.035, z);
  batch.cyl(0.04, 0.05, 1.7, C.wood, x, 0.88, z);
  batch.box(0.46, 0.07, 0.07, C.wood, x + 0.18, 1.73, z);
  batch.ball(0.055, C.gold, x, 1.78, z);
  room.solid(x - 0.2, 0, z - 0.2, x + 0.2, 1.8, z + 0.2);
  const swing = new T.Group();
  swing.position.set(x + 0.34, 1.7, z);
  room.group.add(swing);
  const b = kit.batch();
  b.cyl(0.012, 0.012, 0.08, C.iron, 0, -0.04, 0, { seg: 6 });
  b.ball(0.075, C.gold, 0, -0.12, 0, { seg: 12, rings: 8 });
  b.cyl(0.075, 0.13, 0.13, C.gold, 0, -0.18, 0, { seg: 14 });
  b.torus(0.128, 0.014, C.gold, 0, -0.245, 0, { rx: PI / 2, seg: 16 });
  b.ball(0.028, C.iron, 0, -0.27, 0);
  b.box(0.012, 0.16, 0.012, C.red, 0, -0.36, 0);
  b.build(swing);
  const sync = stage.sync;
  const ringing = () => {
    const t = sync.state('wng.bell', null);
    if (typeof t !== 'number') return 0;
    const age = sync.now() - t;
    return age > -0.3 && age < 1.6 ? 1.6 - Math.max(0, age) : 0;
  };
  stage.onDispose(sync.watch('wng.bell', (v, from) => {
    if (!from || typeof v !== 'number') return;
    const d = Math.hypot(stage.player.x - x, stage.player.z - z);
    if (d < 40) sound.play('wingbell', Math.max(0.15, 1 - d / 40));
  }));
  stage.onDispose(stage.engine.onUpdate((dt, time) => {
    swing.rotation.z = Math.sin(time * 14) * 0.45 * Math.min(1, ringing() / 1.4);
  }));
  room.spot({ x: x + 0.3, y: 1.3, z: z - 0.2, r: 1.3, label: 'Ring the climbers\' bell', use: () => { if (ringing() > 1) return; sync.set('wng.bell', Math.round(sync.now() * 100) / 100, { ttl: 3 }); sound.play('wingbell'); } });
}

export function buildWingExtras(ctx) {
  stove(ctx);
  bell(ctx);
}
