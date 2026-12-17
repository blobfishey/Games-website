import { h, toast } from '../../js/core/ui.js';
import { net, store } from '../../js/core/net.js';
import { sound } from '../../js/core/sound.js';
import { disposeTree } from '../kit.js';
import { HALL, plankTexture, BULB_COLORS } from './shell.js';

const PI = Math.PI;
const WIDTH = 2.5;
const TALL = 3.6;
const GAP = 0.75;
const DOOR_H = 2.5;
const SPACING = 3.1;
const FIRST = 2.2;
const WOOD = 0x6b3f24;
const WOOD_DARK = 0x4a2a18;
const WALL = 0x1e4936;
const GOLD = 0xd9a441;
const RED = 0xb8182b;
const COLORS = [0x2a6b45, 0x9a2430, 0x2b4a7a, 0x6a2c91, 0x8a5a2a];
const STATUS = { lobby: 'In lobby', playing: 'Playing', results: 'Results' };

const tone = (hex) => ({ 0x2a6b45: '#3fe088', 0x9a2430: '#ff4a55', 0x2b4a7a: '#4a8cff', 0x6a2c91: '#b060ff', 0x8a5a2a: '#ffaa40' }[hex] || '#ffb466');
const slotZ = (slot) => HALL.north - FIRST - Math.floor(slot / 2) * SPACING;
const slotSide = (slot) => (slot % 2 ? 1 : -1);

function makeDoor(ctx, parent, color) {
  const { T, kit } = ctx;
  const leaf = new T.Group();
  const b = kit.batch();
  b.box(0.1, DOOR_H - 0.04, GAP * 2 - 0.04, color, 0, DOOR_H / 2, GAP);
  for (const face of [-1, 1]) {
    for (const [y, hh] of [[0.65, 0.8], [1.75, 0.9]]) b.box(0.03, hh, 1.05, color, face * 0.058, y, GAP, {});
    for (const [y, hh] of [[0.65, 0.8], [1.75, 0.9]]) {
      for (const dy of [-hh / 2, hh / 2]) b.box(0.04, 0.05, 1.1, GOLD, face * 0.062, y + dy, GAP);
      for (const dz of [-0.53, 0.53]) b.box(0.04, hh, 0.05, GOLD, face * 0.062, y, GAP + dz);
    }
    b.ball(0.06, GOLD, face * 0.11, 1.15, GAP * 2 - 0.2);
    b.torus(0.2, 0.055, 0x22703c, face * 0.09, 1.78, GAP, { ry: PI / 2 });
    b.ball(0.05, RED, face * 0.12, 1.58, GAP);
  }
  b.build(leaf);
  parent.add(leaf);
  return leaf;
}

function corridor(ctx) {
  const { stage, kit } = ctx;
  let space = null;
  let shape = '';
  let doors = new Map();
  let length = 0;
  const slots = new Map();

  function assign(rooms) {
    const codes = new Set(rooms.map((r) => r.code));
    for (const code of [...slots.keys()]) if (!codes.has(code)) slots.delete(code);
    const used = new Set(slots.values());
    for (const r of rooms) {
      if (slots.has(r.code)) continue;
      let n = 0;
      while (used.has(n)) n++;
      used.add(n);
      slots.set(r.code, n);
    }
  }

  function drop() {
    if (!space) return;
    const { group } = space;
    space.remove();
    disposeTree(group);
    space = null;
    doors = new Map();
  }

  function build(rows) {
    drop();
    const { T } = ctx;
    space = stage.world.space('lobby-doors');
    const bySlot = new Map([...slots].map(([code, n]) => [n, code]));
    length = Math.max(4.4, rows * SPACING + 1.6);
    const north = HALL.north;
    const end = north - length;
    const start = north - 0.3;
    const batch = kit.batch();

    const floor = kit.panel(WIDTH * 2, length, plankTexture(kit, [WIDTH * 2 / 3, length / 3]), { lit: true });
    floor.rotation.x = -PI / 2;
    floor.position.set(0, 0.002, north - length / 2);
    space.group.add(floor);
    const runner = kit.panel(1.5, length - 0.6, kit.texture(64, 256, (g, w, hh) => {
      g.fillStyle = '#8f1b24'; g.fillRect(0, 0, w, hh);
      g.fillStyle = '#e9b65c'; g.fillRect(5, 0, 4, hh); g.fillRect(w - 9, 0, 4, hh);
    }), { lit: true });
    runner.rotation.x = -PI / 2;
    runner.position.set(0, 0.015, north - length / 2);
    space.group.add(runner);

    batch.box(WIDTH * 2 + 2.4, 0.2, length, WOOD_DARK, 0, TALL + 0.1, north - length / 2);
    batch.box(WIDTH * 2 + 0.6, TALL, 0.3, WALL, 0, TALL / 2, end - 0.15);
    space.solid(-WIDTH - 1.2, 0, end - 0.3, WIDTH + 1.2, TALL, end);

    for (const side of [-1, 1]) {
      const wallX = side * (WIDTH + 0.15);
      const piece = (z0, z1, y0 = 0, y1 = TALL) => {
        if (z1 - z0 < 0.02) return;
        batch.box(0.3, y1 - y0, z1 - z0, WALL, wallX, (y0 + y1) / 2, (z0 + z1) / 2);
        space.solid(wallX - 0.15, y0, z0, wallX + 0.15, y1, z1);
        if (y0 === 0) {
          batch.box(0.05, 1.05, z1 - z0, WOOD, side * (WIDTH - 0.02), 0.52, (z0 + z1) / 2);
          batch.box(0.1, 0.08, z1 - z0, GOLD, side * (WIDTH - 0.04), 1.08, (z0 + z1) / 2);
        }
      };
      const here = [];
      for (const [n] of bySlot) if (slotSide(n) === side) here.push(slotZ(n));
      here.sort((a, b) => b - a);
      let top = start;
      for (const zc of here) {
        piece(zc + GAP, top);
        piece(zc - GAP, zc + GAP, DOOR_H, TALL);
        top = zc - GAP;
      }
      piece(end, top);
    }

    const portal = kit.texture(128, 200, (g, w, hh) => {
      const warm = g.createRadialGradient(w / 2, hh * 0.55, 10, w / 2, hh * 0.55, hh * 0.65);
      warm.addColorStop(0, '#fff7dc'); warm.addColorStop(0.55, '#ffc978'); warm.addColorStop(1, '#8a4a2a');
      g.fillStyle = warm; g.fillRect(0, 0, w, hh);
      g.fillStyle = 'rgba(255,255,255,0.9)';
      for (let i = 0; i < 46; i++) { g.beginPath(); g.arc((i * 53) % w, (i * 89) % hh, 1 + (i % 3) * 0.7, 0, PI * 2); g.fill(); }
    });
    for (const [n, code] of bySlot) {
      const side = slotSide(n);
      const zc = slotZ(n);
      const color = COLORS[n % COLORS.length];
      for (const s of [-1, 1]) {
        batch.box(0.42, DOOR_H + 0.1, 0.14, WOOD, side * (WIDTH + 0.1), DOOR_H / 2, zc + s * (GAP + 0.07));
        batch.box(0.7, DOOR_H, 0.12, WOOD_DARK, side * (WIDTH + 0.62), DOOR_H / 2, zc + s * (GAP + 0.1));
        space.solid(side * (WIDTH + 0.62) - 0.35, 0, zc + s * (GAP + 0.1) - 0.06, side * (WIDTH + 0.62) + 0.35, DOOR_H, zc + s * (GAP + 0.1) + 0.06);
      }
      batch.box(0.42, 0.18, GAP * 2 + 0.34, WOOD, side * (WIDTH + 0.1), DOOR_H + 0.06, zc);
      batch.box(0.06, DOOR_H, GAP * 2 + 0.3, 0xffd9a0, side * (WIDTH + 0.95), DOOR_H / 2, zc, { lit: false });
      const snow = kit.panel(GAP * 2 + 0.3, DOOR_H, portal);
      snow.position.set(side * (WIDTH + 0.9), DOOR_H / 2, zc);
      snow.rotation.y = -side * PI / 2;
      space.group.add(snow);
      space.solid(side * (WIDTH + 1) - 0.1, 0, zc - GAP - 0.2, side * (WIDTH + 1) + 0.1, DOOR_H, zc + GAP + 0.2);

      const leaf = makeDoor(ctx, space.group, color);
      leaf.position.set(side * (WIDTH + 0.02), 0, zc - GAP);

      const tex = kit.sign([{ text: '…', size: 40 }], { w: 512, h: 264 });
      const flat = kit.panel(1.5, 0.77, tex, { clear: true });
      flat.position.set(side * (WIDTH - 0.06), DOOR_H + 0.55, zc);
      flat.rotation.y = -side * PI / 2;
      space.group.add(flat);
      const blade = kit.panel(1.3, 0.67, tex, { clear: true });
      blade.position.set(side * (WIDTH - 0.75), DOOR_H + 0.4, zc + GAP + 0.14);
      space.group.add(blade);
      batch.box(1.4, 0.035, 0.035, GOLD, side * (WIDTH - 0.7), DOOR_H + 0.79, zc + GAP + 0.12);

      const door = { code, side, zc, tex, leaf, open: 0, full: false, room: null, shut: null, key: '' };
      const enter = () => {
        if (door.full) { toast('That room is full.', 'warn'); return; }
        stage.go(`/room/${code}`);
      };
      space.spot({
        x: side * (WIDTH - 0.2), y: 1.2, z: zc, r: 1.7,
        label: () => (!door.room ? 'Door' : door.full ? `${door.room.name} is full` : `Join ${door.room.name}`),
        use: enter,
      });
      const edge = WIDTH + 0.25;
      space.trigger({ x0: side > 0 ? edge : -edge - 2, x1: side > 0 ? edge + 2 : -edge, z0: zc - GAP, z1: zc + GAP, enter });
      doors.set(code, door);
    }

    const endText = slots.size
      ? [{ text: '❄️ Walk through a door to join', size: 38 }]
      : [{ text: 'No rooms open yet', size: 52 }, { text: 'Make one at the New room door', size: 32 }];
    const endSign = kit.panel(3, 0.9, kit.sign(endText, { w: 640, h: 192 }), { clear: true });
    endSign.position.set(0, 2.2, end + 0.01);
    space.group.add(endSign);
    batch.torus(0.3, 0.08, 0x22703c, 0, 3.1, end + 0.06);
    batch.box(0.24, 0.1, 0.06, RED, 0, 2.8, end + 0.08);

    for (let z = north - 0.6, i = 0; z > end + 0.4; z -= 0.45, i++) {
      for (const side of [-1, 1]) ctx.hallBulbs.push([side * (WIDTH - 0.08), TALL - 0.14 - (i % 4 === 2 ? 0.08 : 0), z, BULB_COLORS[(i + (side > 0 ? 2 : 0)) % BULB_COLORS.length]]);
    }
    batch.build(space.group);
    lights(T);
    ctx.stage.light.adopt(space.group);
  }

  function lights(T) {
    const n = ctx.hallBulbs.length;
    const mesh = new T.InstancedMesh(new T.SphereGeometry(0.032, 6, 5), new T.MeshBasicMaterial(), n);
    const m = new T.Matrix4();
    const c = new T.Color();
    ctx.hallBulbs.forEach(([x, y, z, color], i) => {
      mesh.setMatrixAt(i, m.makeTranslation(x, y, z));
      mesh.setColorAt(i, c.set(color));
    });
    space.group.add(mesh);
    ctx.hallBulbs.length = 0;
  }

  function write(door, room) {
    const full = room.playerCount >= room.maxPlayers;
    const key = JSON.stringify([room.name, room.gameName, room.playerCount, room.maxPlayers, room.status]);
    door.room = room;
    if (full !== door.full) {
      door.full = full;
      if (full) {
        const x = door.side * (WIDTH + 0.02);
        door.shut = space.solid(x - 0.1, 0, door.zc - GAP, x + 0.1, DOOR_H, door.zc + GAP);
      } else if (door.shut) { door.shut(); door.shut = null; }
    }
    if (key === door.key) return;
    door.key = key;
    door.tex.userData.write([
      { text: `${room.gameIcon} ${room.name}`, size: 50 },
      { text: room.gameName, size: 34, color: '#ffd36b' },
      { text: `${full ? 'FULL' : STATUS[room.status] || room.status} · ${room.playerCount}/${room.maxPlayers} · ${room.code}`, size: 34 },
    ], full ? { bg: '#6d1220' } : {});
  }

  function update(rooms) {
    assign(rooms);
    const rows = Math.ceil((Math.max(-1, ...slots.values()) + 1) / 2);
    const next = [...slots].map(([c, n]) => `${c}:${n}`).sort().join();
    if (next !== shape || !space) {
      shape = next;
      build(rows);
      const p = stage.player;
      if (p.z < HALL.north - length + 0.6) stage.teleport(0, HALL.north - length + 1.2);
      if (Math.abs(p.x) > WIDTH - 0.3 && p.z < HALL.north - 0.3) p.x = Math.sign(p.x) * (WIDTH - 0.4);
    }
    for (const r of rooms) {
      const door = doors.get(r.code);
      if (door) write(door, r);
    }
  }

  for (let i = 0; i < 12; i++) {
    const z = HALL.north - FIRST - i * SPACING;
    ctx.glow({ at: [0, 3, z + SPACING / 2], color: '#ffb466', power: 0.5, range: 3.6, clip: [-WIDTH - 0.4, -46, WIDTH + 0.4, HALL.north - 0.2] });
    for (const side of [-1, 1]) {
      const color = COLORS[(i * 2 + (side > 0 ? 1 : 0)) % COLORS.length];
      ctx.glow({ at: [side * (WIDTH - 0.7), 2.1, z], color: tone(color), power: 0.62, range: 2.8, clip: [-WIDTH - 0.4, -46, WIDTH + 0.4, HALL.north - 0.2] });
    }
  }

  stage.onDispose(store.on('publicRooms', (rooms) => update(rooms || [])));
  stage.onDispose(stage.engine.onUpdate((dt) => {
    const p = stage.player;
    for (const d of doors.values()) {
      const near = !d.full && Math.hypot(p.x - d.side * WIDTH, p.z - d.zc) < 2.1;
      const other = !d.full && [...stage.presence.others.values()].some((o) => Math.hypot(o.person.root.position.x - d.side * WIDTH, o.person.root.position.z - d.zc) < 1.6);
      const want = near || other ? 1 : 0;
      if (want && d.open === 0 && near) sound.play('click');
      d.open = Math.max(0, Math.min(1, d.open + (want ? dt : -dt) * 2.6));
      d.leaf.rotation.y = d.side * d.open * 1.5;
    }
  }));
  stage.onDispose(drop);
  update(store.state.publicRooms || []);
}

function newRoomDoor(ctx) {
  const { room, batch, kit, stage } = ctx;
  const x = -4.3;
  const z = HALL.north;
  for (const s of [-1, 1]) batch.box(0.16, 2.65, 0.2, WOOD, x + s * 0.86, 1.32, z + 0.08);
  batch.box(1.9, 0.18, 0.2, WOOD, x, 2.68, z + 0.08);
  batch.box(1.56, 2.55, 0.08, 0x2a6b45, x, 1.28, z + 0.05);
  for (const [y, hh] of [[0.68, 0.8], [1.85, 0.95]]) {
    for (const dy of [-hh / 2, hh / 2]) batch.box(1.1, 0.05, 0.04, GOLD, x, y + dy, z + 0.1);
    for (const dx of [-0.53, 0.53]) batch.box(0.05, hh, 0.04, GOLD, x + dx, y, z + 0.1);
  }
  batch.ball(0.07, GOLD, x + 0.6, 1.2, z + 0.13);
  batch.box(0.1, 0.55, 0.03, 0xfff2d0, x, 1.85, z + 0.11, { lit: false });
  batch.box(0.55, 0.1, 0.03, 0xfff2d0, x, 1.85, z + 0.11, { lit: false });
  const sign = kit.panel(1.8, 0.56, kit.sign([{ text: '＋ New room', size: 80 }], { w: 512, h: 160, bg: '#1d5c38' }), { clear: true });
  sign.position.set(x, 3.12, z + 0.04);
  room.group.add(sign);

  let making = false;
  const create = async () => {
    if (making) return;
    making = true;
    try {
      const g = store.game('runfromverity');
      const res = await net.request('room:create', {
        gameId: 'runfromverity',
        name: `${store.state.profile.name}'s room`,
        isPublic: true,
        maxPlayers: Math.min(12, (g && g.maxPlayers) || 12),
      });
      if (!res || !res.ok) return toast((res && res.error) || 'Could not create room', 'error');
      sound.play('join');
      stage.navigate(`/room/${res.code}`);
    } finally { making = false; }
  };
  room.spot({ x, y: 1.2, z: z + 0.3, r: 1.9, label: 'Make a new room', use: create });
}

function codeBoard(ctx) {
  const { room, batch, kit, stage } = ctx;
  const x = 4.3;
  const z = HALL.north;
  batch.box(2.0, 1.5, 0.08, WOOD, x, 1.75, z + 0.05);
  const face = kit.panel(1.82, 1.32, kit.texture(512, 372, (g, w, hh) => {
    g.fillStyle = '#1d2b25'; g.fillRect(0, 0, w, hh);
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillStyle = '#fff6e6'; g.font = '700 56px Fredoka, Nunito, system-ui, sans-serif';
    g.fillText('Have a code?', w / 2, 70);
    g.strokeStyle = '#ffd36b'; g.lineWidth = 6; g.setLineDash([14, 10]);
    for (let i = 0; i < 4; i++) g.strokeRect(46 + i * 108, 150, 96, 120);
    g.setLineDash([]);
    g.font = '700 70px Fredoka, sans-serif';
    ['A', 'B', 'C', 'D'].forEach((c, i) => g.fillText(c, 94 + i * 108, 214));
    g.font = '600 34px Nunito, system-ui, sans-serif';
    g.fillStyle = '#bcd6c5';
    g.fillText('Type a 4-letter room code', w / 2, 326);
  }));
  face.position.set(x, 1.75, z + 0.1);
  room.group.add(face);
  batch.box(1.9, 0.06, 0.14, WOOD_DARK, x, 0.98, z + 0.1);
  batch.box(0.16, 0.03, 0.03, 0xf4fbff, x - 0.3, 1.03, z + 0.12);
  batch.box(0.14, 0.03, 0.03, 0xff8c8c, x + 0.1, 1.03, z + 0.12);

  function open() {
    const input = h('input.input.code-input', { placeholder: 'ABCD', maxlength: 4, 'aria-label': 'Room code', autocomplete: 'off', 'data-autofocus': '1' });
    const join = () => {
      const code = input.value.trim().toUpperCase();
      if (!/^[A-Z]{4}$/.test(code)) { toast('Room codes are 4 letters.', 'warn'); input.focus(); return; }
      stage.overlay.close();
      stage.go(`/room/${code}`);
    };
    input.addEventListener('input', () => { input.value = input.value.toUpperCase().replace(/[^A-Z]/g, ''); });
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') join(); });
    stage.overlay.open({ title: 'Join with a room code', body: h('div.join-row', input, h('button.btn.btn-go', { type: 'button', onclick: join }, 'Join')) });
  }
  room.spot({ x, y: 1.4, z: z + 0.3, r: 1.9, label: 'Type a room code', use: open });
}

function rejoin(ctx) {
  const { room, batch, kit, stage } = ctx;
  const x = 2.9;
  const z = 3.6;
  const group = new ctx.T.Group();
  group.visible = false;
  room.group.add(group);
  const b = kit.batch();
  b.cyl(0.07, 0.09, 1.3, WOOD_DARK, x, 0.65, z);
  b.cyl(0.3, 0.34, 0.07, WOOD_DARK, x, 0.035, z);
  b.box(1.3, 0.56, 0.07, WOOD, x, 1.5, z);
  b.ball(0.1, 0xf4fbff, x, 1.82, z, { sy: 0.6 });
  b.build(group);
  const tex = kit.sign([{ text: '↩ Rejoin your game', size: 46 }], { w: 512, h: 216, bg: '#1d5c38' });
  const sign = kit.panel(1.24, 0.52, tex, { clear: true });
  sign.position.set(x, 1.5, z + 0.04);
  group.add(sign);

  let target = null;
  let solid = null;
  const chip = h('button.btn.btn-sm.btn-primary', { type: 'button', hidden: true, onclick: () => target && stage.go(`/room/${target.code}`) });
  stage.hud.extra.append(chip);

  async function check() {
    let last = null;
    try { last = JSON.parse(localStorage.getItem('bullis.lastRoom') || 'null'); } catch {}
    let res = null;
    if (last && last.code && Date.now() - last.at <= 3 * 3600_000) res = await net.request('room:canRejoin', { code: last.code });
    if (stage.disposed) return;
    target = res && res.ok ? res : null;
    group.visible = Boolean(target);
    chip.hidden = !target;
    if (solid) { solid(); solid = null; }
    if (!target) return;
    const text = target.round ? '↩ Rejoin your game' : '↩ Back to your room';
    chip.textContent = `${text} (${target.code})`;
    tex.userData.write([{ text, size: 46 }, { text: `Room ${target.code}`, size: 46, color: '#ffd36b' }]);
    solid = room.solid(x - 0.2, 0, z - 0.1, x + 0.2, 1.8, z + 0.1);
  }
  room.spot({ x, y: 1.3, z, r: 1.7, label: () => `Rejoin room ${target ? target.code : ''}`, when: () => Boolean(target), use: () => stage.go(`/room/${target.code}`) });
  stage.onDispose(store.on('identifiedAt', check));
  stage.onDispose(() => chip.remove());
  check();
}

export function buildDoors(ctx) {
  const { stage } = ctx;
  ctx.hallBulbs = [];
  newRoomDoor(ctx);
  codeBoard(ctx);
  rejoin(ctx);
  corridor(ctx);
  const subscribe = () => net.send('lobby:subscribe');
  subscribe();
  stage.onDispose(store.on('identifiedAt', subscribe));
  stage.onDispose(() => net.send('lobby:unsubscribe'));
}
