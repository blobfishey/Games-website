import { createStage } from '../stage.js';
import { net } from '../../js/core/net.js';
import { finish } from './build.js';
import { buildHall } from './hall.js';
import { buildArmory } from './armory.js';
import { buildGentleman } from './gentleman.js';
import { buildOffice, inOffice } from './office.js';
import { buildWing } from './wing/index.js';
import { buildDen } from './den.js';
import { buildDog } from '../dog.js';
import { createUses } from './uses.js';

const BLOCKING = '.rv-tree, .rv-gs, .pk-root:not(.pk-embed), .room.hub-lens, body > .menu, .staff-drawer';
const COVERING = '.rv-tree, .rv-gs, .pk-root:not(.pk-embed)';

const ROOM_CLIP = [-10, -8, 10, 8];

export function mountRoom(host, { code, me, state, act, news, settingRows, inviteUrl, words, pose, navigate, reidentify, classic, onFail }) {
  const stage = createStage(host, { navigate, reidentify, classic, onFail, words, space: code, blocking: BLOCKING, covering: COVERING });
  const watchers = [];
  let wing = null;
  let room = state;
  const mine = () => room.hostId === me;
  try {
    const base = stage.world.space('rfv');
    const sparkle = [];
    const ctx = {
      stage,
      T: stage.T,
      kit: stage.kit,
      code,
      uses: createUses(stage),
      base,
      room: base,
      batch: stage.kit.batch(),
      bulbs: [],
      glow: (o) => stage.light.add({ clip: ROOM_CLIP, ...o }),
      halo: (...p) => sparkle.push(p),
      act,
      news,
      settingRows,
      inviteUrl,
      mine,
      room_: () => room,
      hostName: () => room.players.find((p) => p.id === room.hostId)?.name || 'the host',
      watch(fn) { watchers.push(fn); },
    };
    buildHall(ctx);
    buildArmory(ctx);
    buildGentleman(ctx);
    buildOffice(ctx);
    buildDen(ctx);
    buildDog(ctx, { x: -0.35, z: -5.35, face: 0.35, coat: 0xadffff, warmth: 0x131f1c, lamp: 0 });
    finish(ctx);
    stage.practiceDoor = ctx.practiceDoor;
    stage.roomContext = ctx;
    try { wing = buildWing(ctx); } catch (err) { console.warn('practice wing', err); }
    stage.light.bake({ x0: -20.2, z0: -8.2, x1: 16.6, z1: 23.6 });
    stage.light.adopt(stage.engine.scene);
    stage.light.halos(base.group, sparkle);
    stage.spawn(0, 5.6, 0);
    for (const fn of watchers) fn(room);
    if (pose && (mine() || !inOffice(pose)) && (wing || pose.z < 8)) {
      stage.teleport(pose.x, pose.z, pose.yaw);
    }
    stage.onDispose(net.on('hub:bounce', ({ x, z } = {}) => {
      if (!Number.isFinite(x) || !Number.isFinite(z)) return;
      stage.stand();
      stage.teleport(x, z);
    }));
    stage.start();
  } catch (err) {
    stage.dispose();
    throw err;
  }
  return {
    stage,
    update(next) {
      room = next;
      for (const fn of watchers) fn(room);
    },
    pose: () => (stage.sitting ? null : wing?.pose() || { x: stage.player.x, z: stage.player.z, yaw: stage.controls.look.yaw }),
    dispose: () => stage.dispose(),
  };
}
