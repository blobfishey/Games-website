import { toast } from '../js/core/ui.js';
import { sound } from '../js/core/sound.js';

const PI = Math.PI;
const WHITE = 0xfffaf0;
const SHADE = 0xf1e9db;
const EAR = 0xf8efde;
const NOSE = 0x14100e;

sound.define('yukiyip', (tone) => {
  tone({ freq: 880, type: 'triangle', dur: 0.07, gain: 0.1, slideTo: 1180 });
  tone({ freq: 760, type: 'triangle', dur: 0.09, gain: 0.09, delay: 0.12, slideTo: 980 });
});

export function buildYuki(ctx, { x, y, z, face = 0 }) {
  const { T, room, stage, kit } = ctx;
  const fur = new T.MeshLambertMaterial({ vertexColors: true, color: 0x8aa2e8, emissive: 0xb4b4b8 });
  const finish = (batch, parent) => batch.build(parent).forEach((m) => { if (m.material === kit.flat) m.material = fur; });
  const root = new T.Group();
  root.position.set(x, y, z);
  root.rotation.y = face;
  room.group.add(root);

  const body = new T.Group();
  root.add(body);
  const b = kit.batch();
  b.ball(0.15, WHITE, 0, 0.12, 0.06, { sx: 1, sy: 0.92, sz: 1.05, seg: 14, rings: 10 });
  b.ball(0.125, WHITE, 0, 0.21, -0.04, { sx: 0.95, sy: 1.1, sz: 0.9, seg: 14, rings: 10 });
  b.ball(0.105, SHADE, 0, 0.05, -0.02, { sx: 1.2, sy: 0.6, sz: 1.2, seg: 12, rings: 8 });
  for (const s of [-1, 1]) {
    b.ball(0.095, WHITE, s * 0.115, 0.08, 0.05, { sx: 0.9, sy: 0.9, sz: 1.25, seg: 12, rings: 8 });
    b.cyl(0.04, 0.045, 0.2, WHITE, s * 0.052, 0.1, -0.105, { seg: 10 });
    b.ball(0.047, WHITE, s * 0.052, 0.018, -0.14, { sz: 1.3, sy: 0.7, seg: 10, rings: 8 });
    b.ball(0.03, SHADE, s * 0.052, 0.012, -0.172, { seg: 6, rings: 4 });
  }
  const curls = [[-0.08, 0.2, -0.1], [0.07, 0.24, -0.09], [0, 0.29, -0.08], [-0.1, 0.12, 0.12], [0.1, 0.14, 0.14], [0, 0.2, 0.15], [-0.06, 0.27, -0.02], [0.06, 0.28, -0.03]];
  for (const [cx, cy, cz] of curls) b.ball(0.04, EAR, cx, cy, cz, { seg: 8, rings: 6 });
  finish(b, body);

  const tail = new T.Group();
  tail.position.set(0, 0.16, 0.2);
  root.add(tail);
  const t = kit.batch();
  t.ball(0.05, WHITE, 0, 0.02, 0.02, { seg: 10, rings: 8 });
  t.ball(0.04, EAR, 0, 0.07, 0.0, { seg: 8, rings: 6 });
  finish(t, tail);

  const head = new T.Group();
  head.position.set(0, 0.36, -0.075);
  root.add(head);
  const hb = kit.batch();
  hb.ball(0.118, WHITE, 0, 0, 0, { sy: 0.95, seg: 16, rings: 12 });
  hb.ball(0.085, WHITE, 0, 0.075, 0.015, { sx: 1.1, sy: 0.75, seg: 12, rings: 8 });
  hb.ball(0.06, EAR, -0.045, 0.1, 0.0, { seg: 8, rings: 6 });
  hb.ball(0.06, EAR, 0.045, 0.105, 0.0, { seg: 8, rings: 6 });
  for (const s of [-1, 1]) {
    hb.ball(0.07, WHITE, s * 0.082, -0.03, -0.025, { seg: 10, rings: 8 });
    hb.ball(0.07, EAR, s * 0.125, -0.01, 0.01, { sx: 0.42, sy: 1.15, sz: 0.95, seg: 10, rings: 8, rz: s * 0.14 });
    hb.ball(0.05, EAR, s * 0.128, -0.065, 0.015, { sx: 0.45, sy: 1.0, sz: 0.9, seg: 8, rings: 6, rz: s * 0.2 });
  }
  hb.ball(0.058, WHITE, 0, -0.04, -0.095, { sx: 1.05, sy: 0.85, sz: 1.0, seg: 12, rings: 8 });
  finish(hb, head);
  const nb = kit.batch();
  nb.ball(0.024, NOSE, 0, -0.022, -0.15, { sx: 1.25, sy: 0.9, sz: 0.9, seg: 10, rings: 8 });
  nb.box(0.008, 0.03, 0.01, NOSE, 0, -0.058, -0.142);
  nb.build(head);

  const eyes = [-1, 1].map((s) => {
    const g = new T.Group();
    g.position.set(s * 0.047, 0.018, -0.106);
    head.add(g);
    const e = kit.batch();
    e.ball(0.023, 0x0b0908, 0, 0, 0, { sz: 0.8, seg: 10, rings: 8 });
    e.ball(0.0055, 0xffffff, s * -0.006, 0.007, -0.014, { seg: 5, rings: 4, lit: false });
    e.build(g);
    return g;
  });

  const tag = (() => {
    const tex = kit.texture(256, 64, (g, w, h) => {
      g.fillStyle = 'rgba(30,18,10,0.72)';
      g.beginPath(); g.roundRect(2, 2, w - 4, h - 4, 22); g.fill();
      g.fillStyle = '#fff6e6'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.font = '700 38px Fredoka, Nunito, system-ui, sans-serif';
      g.fillText('🐶 Yuki', w / 2, h / 2 + 2);
    });
    const s = new T.Sprite(new T.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }));
    s.scale.set(0.5, 0.125, 1);
    s.position.set(0, 0.68, 0);
    root.add(s);
    return s;
  })();

  const world = new T.Vector3();
  let blink = 3;
  let tilt = 0;
  let turn = 0;
  let lift = 0;
  stage.onDispose(stage.engine.onUpdate((dt, time) => {
    root.updateWorldMatrix(true, false);
    root.getWorldPosition(world);
    const dx = stage.player.x - world.x;
    const dz = stage.player.z - world.z;
    const near = Math.hypot(dx, dz) < 6;
    const close = Math.hypot(dx, dz) < 2.6;
    let want = 0;
    if (near) {
      const yaw = Math.atan2(-dx, -dz) - root.rotation.y - (root.parent ? root.parent.rotation.y : 0);
      want = Math.max(-0.75, Math.min(0.75, ((yaw + PI * 3) % (PI * 2)) - PI));
    }
    turn += (want - turn) * (1 - Math.exp(-dt * 4));
    tilt += ((near ? 0.2 * Math.sin(time * 0.45) + (close ? 0.14 : 0.06) : 0) - tilt) * (1 - Math.exp(-dt * 3));
    head.rotation.set(close ? -0.05 : 0, turn, tilt);
    lift += ((close ? 0.012 : 0) - lift) * (1 - Math.exp(-dt * 5));
    head.position.y = 0.36 + lift + Math.sin(time * 1.9) * 0.004;
    body.scale.set(1 + Math.sin(time * 1.9) * 0.008, 1 + Math.sin(time * 1.9) * 0.02, 1);
    tail.rotation.z = Math.sin(time * (close ? 11 : 2.2)) * (close ? 0.5 : 0.12);
    blink -= dt;
    const closed = blink < 0.12 && blink > 0;
    if (blink <= 0) blink = 2.5 + Math.random() * 3.5;
    for (const e of eyes) e.scale.y = closed ? 0.1 : 1;
    tag.visible = near;
  }));

  return {
    yip() {
      sound.play('yukiyip');
      toast('🐶 That\'s Yuki\'s chair! You can\'t sit on it.', 'info', 2800);
    },
  };
}
