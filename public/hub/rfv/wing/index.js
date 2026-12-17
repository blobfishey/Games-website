import { net } from '../../../js/core/net.js';
import { sound } from '../../../js/core/sound.js';
import { toast } from '../../../js/core/ui.js';
import { C, PI, FONT, finish } from '../build.js';
import { DOOR, GATE, ORIGIN, EDGE, LANDING, WING } from './plan.js';
import { buildLodge } from './lodge.js';
import { buildNight } from './night.js';
import { buildWingExtras } from './extras.js';

const NIGHT = 0x0b1230;
const SWING = PI / 2 * 0.95;

sound.define('wingdoor', (tone, noise) => {
  noise({ dur: 0.22, gain: 0.05, filterFrom: 500, filterTo: 120 });
  tone({ freq: 180, type: 'triangle', dur: 0.2, gain: 0.06, slideTo: 90 });
});

function css() {
  if (document.getElementById('wing-css')) return;
  const link = document.createElement('link');
  link.id = 'wing-css';
  link.rel = 'stylesheet';
  link.href = '/hub/rfv/wing/wing.css';
  document.head.appendChild(link);
}

export function buildWing(ctx) {
  const { T, stage, kit, code, base } = ctx;
  const { engine, world, controls, overlay, presence, player } = stage;
  const { scene, camera, canvas, touch } = engine;
  const host = canvas.parentElement;
  const door = stage.practiceDoor;
  css();

  let walk = null;
  let loadingWalk = null;
  let range = null;
  let loadingRange = null;
  let run = null;
  let drove = false;
  let closed = false;
  let seed = 0;
  let preview = null;
  let pollAt = 0;
  let polling = false;
  let gone = false;

  const wing = world.space('rfv-wing');
  const sparkle = [];
  const clip = [WING.west, WING.north - 0.05, WING.east, WING.south + 0.25];
  const wctx = { ...ctx, base: wing, room: wing, batch: kit.batch(), bulbs: [], touch, glow: (o) => stage.light.add({ clip, ...o }), halo: (...p) => sparkle.push(p) };
  const unarmed = () => !range || !range.armed;
  const withRange = (fn) => loadRange().then((r) => { if (r && !stage.disposed && !stage.driving) fn(r); });
  const lodge = buildLodge(wctx, {
    unarmed,
    menu: () => withRange((r) => r.menu()),
    take: () => withRange((r) => r.take()),
    round: () => withRange((r) => r.round()),
  });
  buildWingExtras(wctx);
  finish(wctx);
  stage.light.halos(wing.group, sparkle);
  const targets = new T.Group();
  targets.userData.noHub = true;
  wing.group.add(targets);
  const outside = new T.Group();
  scene.add(outside);
  const night = buildNight(wctx, outside);
  wing.group.visible = false;
  outside.visible = false;

  const glimpse = new T.Group();
  const view = kit.batch();
  view.box(3, 0.02, 1.75, 0x4a2d1e, DOOR.x, -0.01, DOOR.z + 0.9, { lit: false });
  view.box(3, 3.2, 0.02, 0x2a211b, DOOR.x, 1.6, DOOR.z + 1.8, { lit: false });
  view.box(3, 0.9, 0.01, 0x3a2216, DOOR.x, 0.45, DOOR.z + 1.78, { lit: false });
  for (const s of [-1, 1]) view.box(0.02, 3.2, 1.5, 0x1f1a16, DOOR.x + s * 1.5, 1.6, DOOR.z + 1.05, { lit: false });
  view.build(glimpse);
  glimpse.visible = false;
  scene.add(glimpse);

  const runGroup = new T.Group();
  runGroup.position.set(ORIGIN.x, 0, ORIGIN.z);
  scene.add(runGroup);
  const origin = new T.Vector3(ORIGIN.x, 0, ORIGIN.z);

  const hx = DOOR.x + door.width / 2;
  const hinge = new T.Group();
  hinge.position.set(hx, 0, DOOR.z - 0.02);
  scene.add(hinge);
  const back = kit.batch();
  for (const [y, hh] of [[0.68, 0.8], [1.88, 0.98]]) {
    for (const dy of [-hh / 2, hh / 2]) back.box(1.1, 0.05, 0.04, C.gold, DOOR.x, y + dy, DOOR.z + 0.05);
    for (const dx of [-0.53, 0.53]) back.box(0.05, hh, 0.04, C.gold, DOOR.x + dx, y, DOOR.z + 0.05);
  }
  back.ball(0.07, C.gold, DOOR.x - 0.6, 1.2, DOOR.z + 0.09);
  back.build(door.leaf);
  door.leaf.position.set(-hx, 0, -(DOOR.z - 0.02));
  hinge.add(door.leaf);
  door.unblock();
  door.walkIn = true;
  const shutSolid = () => base.solid(DOOR.x - door.width / 2, 0, DOOR.z - 0.14, DOOR.x + door.width / 2, door.height, DOOR.z + 0.3);
  let block = shutSolid();
  let leafSolid = null;
  let want = false;

  const day = { sky: scene.background.clone(), fog: scene.fog.color.clone(), near: scene.fog.near, far: scene.fog.far };
  let skyMode = 'room';
  function sky(mode) {
    if (mode === skyMode) return;
    skyMode = mode;
    if (mode === 'room') {
      scene.background.copy(day.sky);
      scene.fog.color.copy(day.fog);
      scene.fog.near = day.near;
      scene.fog.far = day.far;
    } else {
      scene.background.set(NIGHT);
      scene.fog.color.set(NIGHT);
      scene.fog.near = 50;
      scene.fog.far = 190;
    }
    camera.far = mode === 'room' ? 90 : 230;
    camera.updateProjectionMatrix();
  }

  let roomShown = true;
  function showRoom(on) {
    if (on === roomShown) return;
    roomShown = on;
    base.group.traverse((o) => {
      if (!o.isMesh && !o.isPoints && !o.isSprite && !o.isLine) return;
      if (on) o.layers.enable(0);
      else o.layers.disable(0);
    });
  }

  function loadWalk() {
    if (!loadingWalk) {
      loadingWalk = import('./walk.js').then((m) => {
        if (gone) return null;
        walk = m;
        paintPreview();
        return m;
      }).catch((err) => { console.warn('wing parkour', err); loadingWalk = null; return null; });
    }
    return loadingWalk;
  }

  function loadRange() {
    if (!loadingRange) {
      loadingRange = import('./range.js').then((m) => {
        if (gone) return null;
        range = m.buildRange(wctx, { group: targets, host, drawBoard: lodge.range });
        return range;
      }).catch((err) => { console.warn('wing range', err); loadingRange = null; return null; });
    }
    return loadingRange;
  }

  function paintPreview() {
    if (!walk) return;
    preview?.dispose();
    preview = walk.previewCourse(seed, touch);
    preview.group.position.set(ORIGIN.x, 0, ORIGIN.z);
    preview.group.visible = !stage.driving;
    wing.group.add(preview.group);
  }

  function paintBoard(board) {
    lodge.parkour((g, w) => {
      g.textAlign = 'center';
      if (!board || board.updateRequired || !board.top.length) {
        g.fillStyle = '#bcd6c5'; g.font = `600 40px ${FONT}`;
        g.fillText(board?.updateRequired ? 'Update required' : 'No climbs yet', w / 2, 250, w - 60);
        if (!board?.updateRequired) g.fillText('Be the first!', w / 2, 310);
        return;
      }
      const rows = [...board.top];
      if (board.me && !rows.some((r) => r.me)) rows.splice(7, 1, board.me);
      rows.slice(0, 8).forEach((r, i) => {
        const y = 52 + i * 68;
        g.fillStyle = r.me ? '#ffd36b' : '#fff6e6';
        g.font = `700 40px ${FONT}`;
        g.textAlign = 'left';
        g.fillText(`${r.rank}. ${r.name}`, 36, y, w - 220);
        g.textAlign = 'right';
        g.fillText(String(r.score), w - 36, y);
      });
    });
  }

  function shutParkour(on) {
    closed = on;
    lodge.setClosed(on);
    if (on && !stage.driving && player.z > WING.south - 0.45) stage.teleport(LANDING.x, LANDING.z, PI);
  }

  async function poll() {
    if (polling) return;
    polling = true;
    const res = await net.request('pk:check', { room: code, look: true }, 4000);
    polling = false;
    if (gone || !res || res.open === undefined) return;
    shutParkour(res.open === false);
    if (res.seed && res.seed !== seed) { seed = res.seed; paintPreview(); }
    if (res.board) paintBoard(res.board);
  }

  const onGate = () => Math.abs(player.x - GATE.x) < 1.8 && player.z > EDGE - 0.1 && player.y > -0.4 && player.y < 0.6;

  function start() {
    if (run || closed || gone || stage.leaving || stage.sitting) return;
    if (!walk) { loadWalk().then((m) => { if (m && onGate()) start(); }); return; }
    range?.holster();
    drove = false;
    run = walk.startWalk({
      room: code,
      embed: { stage, group: runGroup, origin, canvas, host, mouse: stage.mouse, x: player.x - ORIGIN.x },
      backLabel: '← Back to the lodge',
      cardBack: '🚪 Back to the lodge',
      onStart: climbing,
      onClose: ended,
    });
    if (!run) toast('Practice is already open.', 'warn');
  }

  function climbing() {
    if (drove) return;
    if (!onGate()) { run.close('left'); return; }
    drove = true;
    if (preview) preview.group.visible = false;
    host.classList.add('hub-running');
    controls.look.scale = 1;
    stage.drive(drive);
  }

  function hideDoubles() {
    const climbing = new Set();
    for (const [id, o] of run.others) if (o.on) climbing.add(id);
    for (const o of presence.others.values()) o.person.root.visible = !climbing.has(o.pid);
  }

  function drive(dt) {
    if (!run) { stage.drive(null); return; }
    run.frame(performance.now(), dt);
    const s = run.s;
    if (!s) return;
    player.x = ORIGIN.x + s.x;
    player.y = s.y;
    player.z = ORIGIN.z + s.z;
    controls.look.yaw = run.yaw;
    hideDoubles();
    if (run.mode === 'play' && !run.dead && !s.fly && s.y > -0.3 && s.z < -1.5) run.close('walked');
  }

  function ended(reason) {
    const left = run?.left;
    const drew = drove;
    run = null;
    drove = false;
    if (gone || stage.disposed) return;
    if (reason === 'closed') shutParkour(true);
    if (!drew) return;
    stage.drive(null);
    host.classList.remove('hub-running');
    for (const o of presence.others.values()) o.person.root.visible = true;
    camera.removeFromParent();
    if (left?.arm) stage.hands.lower();
    if (preview) preview.group.visible = true;
    pollAt = 0;
    controls.clear();
    if (reason === 'walked' && left?.s) {
      stage.teleport(ORIGIN.x + Math.max(-1.35, Math.min(1.35, left.s.x)), ORIGIN.z + left.s.z, left.yaw);
      controls.look.pitch = Math.max(-1.35, Math.min(1.35, left.pitch));
      for (const code_ of left.keys) controls.hold(code_);
    } else {
      stage.teleport(LANDING.x, LANDING.z, PI);
      controls.look.pitch = -0.03;
    }
  }

  const gateOff = wing.trigger({ x0: GATE.x - 1.75, z0: ORIGIN.z - 0.9, x1: GATE.x + 1.75, z1: ORIGIN.z + 1.8, y0: -0.5, y1: 1, enter: start });

  function doorUpdate(dt) {
    let target = false;
    if (!stage.driving) {
      const near = (p, d) => Math.hypot(p.x - DOOR.x, p.z - (DOOR.z + 0.15)) < d;
      target = near(player, want ? 3 : 2.3);
      if (!target) for (const o of presence.others.values()) if (near(o.person.root.position, 1.2)) { target = true; break; }
    }
    if (target !== want) {
      want = target;
      sound.play('wingdoor');
      if (want) {
        if (block) { block(); block = null; }
        leafSolid = wing.solid(hx - 0.2, 0, DOOR.z + 0.32, hx + 0.02, door.height, DOOR.z + 1.55);
      }
    }
    if (!want && !block && (stage.driving || Math.hypot(player.x - DOOR.x, player.z - (DOOR.z + 0.15)) > 1.4)) {
      block = shutSolid();
      if (leafSolid) { leafSolid(); leafSolid = null; }
    }
    hinge.rotation.y += ((want ? SWING : 0) - hinge.rotation.y) * Math.min(1, dt * 9);
  }

  const offUpdate = engine.onUpdate((dt, time) => {
    doorUpdate(dt);
    const open = hinge.rotation.y > 0.02;
    const far = stage.driving || player.z > DOOR.z + 0.15;
    glimpse.visible = open && !far && Math.hypot(player.x - DOOR.x, player.z - DOOR.z) > 7;
    const wingOn = far || (open && !glimpse.visible);
    showRoom(!far || open);
    if (wingOn !== wing.group.visible) {
      wing.group.visible = wingOn;
      outside.visible = wingOn;
      if (wingOn) { pollAt = 0; loadWalk(); loadRange(); }
    }
    sky(stage.driving ? 'course' : wingOn ? 'wing' : 'room');
    if (!wingOn) return;
    night.update(dt, time, camera.position.z);
    if (range) range.update(dt, time);
    if (!stage.driving && performance.now() >= pollAt) { pollAt = performance.now() + 4000; poll(); }
  });

  stage.onDispose(() => {
    gone = true;
    offUpdate();
    gateOff();
    if (run) run.close('left');
    range?.dispose();
    preview?.dispose();
    host.classList.remove('hub-running');
  });

  return {
    pose() {
      if (stage.driving || player.z > EDGE - 0.1) return { x: LANDING.x, z: LANDING.z, yaw: PI };
      if (player.z > DOOR.z - 0.4 && player.z < DOOR.z + 0.7) return { x: DOOR.x, z: DOOR.z + 0.9, yaw: controls.look.yaw };
      return null;
    },
  };
}
