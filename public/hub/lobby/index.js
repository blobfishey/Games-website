import { createStage } from '../stage.js';
import { buildShell } from './shell.js';
import { buildDecor } from './decor.js';
import { buildDoors } from './doors.js';
import { buildStations } from './stations.js';
import { buildExtras } from './extras.js';
import { buildCuckoo } from './cuckoo.js';
import { buildDog } from '../dog.js';
import { buildGift } from '../gift.js';
import { buildSlots } from './slots.js';

export function mountLobby(host, opts) {
  const stage = createStage(host, { ...opts, space: 'lobby' });
  try {
    const room = stage.world.space('lobby');
    const sparkle = [];
    const ctx = { lobby: true, stage, T: stage.T, room, kit: stage.kit, batch: stage.kit.batch(), bulbs: [], glow: stage.light.add, halo: (...p) => sparkle.push(p) };
    buildShell(ctx);
    buildDecor(ctx);
    buildStations(ctx);
    buildSlots(ctx);
    buildDoors(ctx);
    buildExtras(ctx);
    buildCuckoo(ctx);
    buildDog(ctx, { x: -1.1, z: 1.4, face: 0.38 });
    buildGift(ctx);
    ctx.batch.build(room.group);
    stringBulbs(ctx);
    stage.light.bake({ x0: -9.2, z0: -46, x1: 9.2, z1: 8.2 });
    stage.light.adopt(stage.engine.scene);
    stage.light.halos(room.group, sparkle);
    stage.spawn(0, 5.2, 0);
    stage.start();
  } catch (err) {
    stage.dispose();
    throw err;
  }
  return stage;
}

export function stringBulbs({ T, room, stage, bulbs }) {
  const mesh = new T.InstancedMesh(new T.SphereGeometry(0.038, 6, 5), new T.MeshBasicMaterial(), bulbs.length);
  const m = new T.Matrix4();
  const c = new T.Color();
  bulbs.forEach(([x, y, z, color], i) => {
    mesh.setMatrixAt(i, m.makeTranslation(x, y, z));
    mesh.setColorAt(i, c.set(color));
  });
  room.group.add(mesh);
  let last = -1;
  stage.onDispose(stage.engine.onUpdate(() => {
    const turn = Math.floor(stage.sync.now() / 0.55);
    if (turn === last) return;
    last = turn;
    bulbs.forEach(([, , , color], i) => mesh.setColorAt(i, c.set(color).multiplyScalar((i + turn) % 3 === 0 ? 0.55 : 1)));
    mesh.instanceColor.needsUpdate = true;
  }));
}
