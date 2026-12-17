import { sound } from '../../../js/core/sound.js';
import { C, PI, FONT } from '../build.js';
import { readBest, writeBest, screenView, screenCanvas } from './mini.js';

const ORDER = [20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5];
const R = 0.46;
const DARTS = 9;

export function scoreAt(x, y) {
  const r = Math.hypot(x, y) / R;
  if (r <= 0.05) return { points: 50, name: 'Bullseye!' };
  if (r <= 0.12) return { points: 25, name: 'Outer bull' };
  if (r > 1) return { points: 0, name: 'Off the board' };
  const deg = (Math.atan2(x, y) * 180 / PI + 369) % 360;
  const n = ORDER[Math.floor(deg / 18) % 20];
  if (r >= 0.54 && r <= 0.66) return { points: n * 3, name: `Triple ${n}` };
  if (r >= 0.88) return { points: n * 2, name: `Double ${n}` };
  return { points: n, name: String(n) };
}

function face(g, w) {
  const c = w / 2;
  const R0 = w * 0.42;
  g.fillStyle = '#14100e'; g.beginPath(); g.arc(c, c, c - 2, 0, PI * 2); g.fill();
  const wedge = (i, from, to, color) => {
    const a = (i * 18 - 9 - 90) * PI / 180;
    const b = a + 18 * PI / 180;
    g.fillStyle = color;
    g.beginPath(); g.arc(c, c, R0 * to, a, b); g.arc(c, c, R0 * from, b, a, true); g.fill();
  };
  for (let i = 0; i < 20; i++) {
    const dark = i % 2 === 0;
    wedge(i, 0.12, 0.54, dark ? '#211a17' : '#f0e2c2');
    wedge(i, 0.54, 0.66, dark ? '#d8313f' : '#23884a');
    wedge(i, 0.66, 0.88, dark ? '#211a17' : '#f0e2c2');
    wedge(i, 0.88, 1, dark ? '#d8313f' : '#23884a');
  }
  g.fillStyle = '#23884a'; g.beginPath(); g.arc(c, c, R0 * 0.12, 0, PI * 2); g.fill();
  g.fillStyle = '#d8313f'; g.beginPath(); g.arc(c, c, R0 * 0.05, 0, PI * 2); g.fill();
  g.fillStyle = '#fff6e6'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `700 ${w * 0.052}px ${FONT}`;
  ORDER.forEach((n, i) => {
    const a = i * 18 * PI / 180;
    g.fillText(String(n), c + Math.sin(a) * w * 0.46, c - Math.cos(a) * w * 0.46);
  });
}

export function buildDarts(ctx, mini) {
  const { T, room, batch, kit, stage } = ctx;
  const px = 2.8;
  const z = -1.6;
  const y = 1.55;

  batch.box(0.14, 2.3, 1.5, C.woodDark, px, 1.2, z);
  batch.box(0.2, 0.1, 1.62, C.trim, px, 2.38, z);
  batch.box(0.18, 1.18, 1.42, C.green, px, y, z);
  for (const s of [-1, 1]) {
    batch.box(0.22, 2.42, 0.1, C.wood, px, 1.21, z + s * 0.78);
    batch.box(0.66, 0.08, 0.14, C.wood, px, 0.04, z + s * 0.78);
  }
  for (let i = 0; i < 9; i++) batch.ball(0.05, i % 2 ? C.red : 0xffd36b, px, 2.47, z - 0.68 + i * 0.17, { lit: i % 2 !== 0 });
  room.solid(px - 0.14, 0, z - 0.86, px + 0.14, 2.45, z + 0.86);
  batch.box(0.07, 0.012, 1.3, C.cream, 5.12, 0.02, z);
  batch.box(2.2, 0.006, 0.5, C.redDark, 4.0, 0.006, z);
  ctx.glow({ at: [3.5, 2.3, z], color: '#ffe2b0', power: 0.95, range: 2.6 });
  batch.box(0.34, 0.05, 0.06, C.iron, px + 0.2, 2.34, z);
  batch.cone(0.1, 0.14, C.gold, px + 0.38, 2.3, z, { seg: 8 });

  const group = new T.Group();
  group.position.set(px + 0.1, y, z);
  group.rotation.y = PI / 2;
  room.group.add(group);
  const board = new T.Mesh(new T.CircleGeometry(R / 0.84, 40), new T.MeshBasicMaterial({ map: kit.texture(512, 512, face), color: 0xe4d8cc }));
  group.add(board);
  const catcher = new T.Mesh(new T.PlaneGeometry(3, 3), new T.MeshBasicMaterial());
  catcher.visible = false;
  group.add(catcher);

  const dartParts = kit.batch();
  dartParts.cyl(0.004, 0.004, 0.07, 0xd9dee6, 0, 0, 0.035, { rx: PI / 2, lit: false, seg: 6 });
  dartParts.cyl(0.012, 0.012, 0.07, 0xd9a441, 0, 0, 0.105, { rx: PI / 2, lit: false, seg: 8 });
  for (const rz of [0, PI / 2]) dartParts.box(0.06, 0.004, 0.06, 0x3fd0ff, 0, 0, 0.17, { rz, lit: false });
  const proto = new T.Group();
  dartParts.build(proto);
  const darts = Array.from({ length: 3 }, () => {
    const d = proto.clone();
    d.children.forEach((m) => { m.matrixAutoUpdate = false; });
    d.visible = false;
    group.add(d);
    return d;
  });

  const reticle = new T.Group();
  const lineMat = new T.MeshBasicMaterial({ color: 0x7ffff0, transparent: true, opacity: 0.95, depthWrite: false });
  reticle.add(new T.Mesh(new T.RingGeometry(0.028, 0.038, 24), lineMat));
  reticle.add(new T.Mesh(new T.CircleGeometry(0.006, 10), lineMat));
  reticle.position.z = 0.02;
  reticle.visible = false;
  group.add(reticle);

  const view = screenView(T, new T.Vector3(px + 0.1, y, z), PI / 2, 1.14, 1.14, 1.9);
  let api = null;
  let aim = { x: 0, y: 0 };
  let thrown = 0;
  let total = 0;
  let last = '';
  let flight = null;
  let over = false;
  let clearAt = 0;
  let clock = 0;
  let best = readBest('darts');

  const sway = () => ({
    x: Math.sin(clock * 2.3) * 0.055 + Math.sin(clock * 5.1) * 0.018,
    y: Math.sin(clock * 3.1 + 1) * 0.05 + Math.cos(clock * 4.3) * 0.016,
  });
  const rem = { id: null, name: '', darts: [], flight: null, clearAt: 0, endAt: 0, total: 0, full: false, n: 0, last: '' };
  let rclock = 0;
  for (let i = 0; i < 3; i++) {
    const d = proto.clone();
    d.children.forEach((m) => { m.matrixAutoUpdate = false; });
    d.visible = false;
    group.add(d);
    rem.darts.push(d);
  }
  const tag = screenCanvas(T, 512, 96);
  const label = new T.Sprite(new T.SpriteMaterial({ map: tag.tex, transparent: true, depthWrite: false }));
  label.scale.set(1.1, 0.206, 1);
  label.position.set(px + 0.1, 2.68, z);
  label.visible = false;
  room.group.add(label);
  const near = () => Math.hypot(stage.player.x - (px + 0.1), stage.player.z - z) < 8;

  function paint() {
    const { g, w, h } = tag;
    g.clearRect(0, 0, w, h);
    g.fillStyle = 'rgba(20, 14, 12, 0.78)';
    g.beginPath(); g.roundRect(4, 4, w - 8, h - 8, 22); g.fill();
    g.fillStyle = '#fff6e6'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = tag.font(36);
    g.fillText(`${rem.name} · ${rem.full ? `${rem.total} pts · ` : ''}dart ${rem.n}/${DARTS}${rem.last ? ` · ${rem.last}` : ''}`, w / 2, h / 2 + 2, w - 36);
    tag.tex.needsUpdate = true;
  }

  function wipe() {
    rem.id = null; rem.flight = null; rem.clearAt = 0; rem.endAt = 0; rem.total = 0; rem.n = 0; rem.last = ''; rem.full = false;
    for (const d of rem.darts) d.visible = false;
    label.visible = false;
  }

  function remoteLand() {
    const { to, dart, i } = rem.flight;
    rem.flight = null;
    dart.position.set(to.x, to.y, 0);
    dart.rotation.set((Math.random() - 0.5) * 0.14, (Math.random() - 0.5) * 0.14, 0);
    const hit = scoreAt(to.x, to.y);
    rem.total += hit.points;
    rem.n = i + 1;
    rem.last = `${hit.name}${hit.points ? ` +${hit.points}` : ''}`;
    paint();
    if (near()) sound.play(hit.points >= 40 ? 'mggoal' : hit.points ? 'mgthunk' : 'mgbad');
    if (rem.n < DARTS && rem.n % 3 === 0) rem.clearAt = rclock + 1.1;
  }

  function remoteDart(d) {
    if (!d || typeof d.id !== 'string' || api) return;
    if (d.k === 'r') { if (d.id === rem.id) wipe(); return; }
    if (d.k === 'e') { if (d.id === rem.id) rem.endAt = rclock + 4; return; }
    const i = Math.round(d.i);
    if (d.k !== 't' || !Number.isFinite(i) || i < 0 || i >= DARTS || !Number.isFinite(d.x) || !Number.isFinite(d.y)) return;
    if (rem.id !== d.id || i === 0) {
      wipe();
      rem.id = d.id;
      rem.full = i === 0;
    } else if (rem.flight) remoteLand();
    if (rem.clearAt) { rem.clearAt = 0; for (const k of rem.darts) k.visible = false; }
    rem.endAt = 0;
    rem.name = String(d.name || 'Someone').slice(0, 16);
    const dart = rem.darts[i % 3];
    dart.visible = true;
    rem.flight = { to: { x: Math.max(-0.8, Math.min(0.8, d.x / 1000)), y: Math.max(-0.8, Math.min(0.8, d.y / 1000)) }, t: 0, dart, i };
    label.visible = true;
    paint();
    if (near()) sound.play('mghop');
  }

  function remoteUpdate(dt) {
    rclock += Math.min(dt, 0.05);
    if (!rem.id) return;
    if (rem.endAt && rclock > rem.endAt) { wipe(); return; }
    if (rem.flight) {
      rem.flight.t += Math.min(dt, 0.05) / 0.22;
      const u = Math.min(1, rem.flight.t);
      const { to, dart } = rem.flight;
      dart.position.set(to.x * u, -0.35 * (1 - u) + to.y * u + Math.sin(u * PI) * 0.08, 1.2 * (1 - u));
      if (u >= 1) remoteLand();
    }
    if (rem.clearAt && rclock > rem.clearAt) {
      rem.clearAt = 0;
      for (const d of rem.darts) d.visible = false;
    }
  }

  stage.presence.on('dart', remoteDart);
  stage.onDispose(stage.engine.onUpdate((dt) => remoteUpdate(dt)));

  const text = () => api?.score(`${total} pts · dart ${Math.min(DARTS, thrown + 1)}/${DARTS}${last ? ` · ${last}` : ''}`, best);

  function again() {
    thrown = 0; total = 0; last = ''; over = false; flight = null; clearAt = 0; aim = { x: 0, y: 0 };
    for (const d of darts) d.visible = false;
    stage.presence.dart({ k: 'r' });
    api.say('');
    text();
  }

  function toss() {
    if (!api || over || flight || clearAt) return;
    const s = sway();
    const noise = () => (Math.random() - 0.5) * 0.028;
    const to = { x: Math.round((aim.x + s.x + noise()) * 1000) / 1000, y: Math.round((aim.y + s.y + noise()) * 1000) / 1000 };
    flight = { to, t: 0, dart: darts[thrown % 3] };
    stage.presence.dart({ k: 't', i: thrown, x: Math.round(to.x * 1000), y: Math.round(to.y * 1000) });
    flight.dart.visible = true;
    sound.play('mghop');
  }

  function land() {
    const { to, dart } = flight;
    flight = null;
    dart.position.set(to.x, to.y, 0);
    dart.rotation.set((Math.random() - 0.5) * 0.14, (Math.random() - 0.5) * 0.14, 0);
    const hit = scoreAt(to.x, to.y);
    total += hit.points;
    thrown += 1;
    last = `${hit.name}${hit.points ? ` +${hit.points}` : ''}`;
    sound.play(hit.points >= 40 ? 'mggoal' : hit.points ? 'mgthunk' : 'mgbad');
    if (thrown >= DARTS) {
      over = true;
      const fresh = total > best;
      if (fresh) { best = total; writeBest('darts', best); }
      api.say(fresh ? 'New best!' : 'Game over', `${total} points from ${DARTS} darts.`, 'Throw again');
    } else if (thrown % 3 === 0) clearAt = clock + 1.1;
    text();
  }

  const point = (e) => {
    const hit = api.hit(e, catcher);
    if (!hit) return;
    aim = { x: Math.max(-0.5, Math.min(0.5, (hit.uv.x - 0.5) * 3)), y: Math.max(-0.5, Math.min(0.5, (hit.uv.y - 0.5) * 3)) };
  };

  const game = {
    id: 'darts',
    title: 'Darts',
    help: {
      keys: 'Aim with the mouse or arrows · click or Space to throw · time the wobble · Esc to stop',
      touch: 'Drag to aim, lift your finger to throw · time the wobble',
    },
    view,
    start(next) {
      api = next;
      best = readBest('darts');
      reticle.visible = true;
      wipe();
      again();
    },
    press(code) {
      if (over) { if (code === 'Enter' || code === 'Space' || code === 'KeyE') again(); return; }
      if (code === 'Space' || code === 'Enter') toss();
    },
    pointer(kind, e) {
      if (over) return;
      if (kind === 'up') { toss(); return; }
      point(e);
    },
    update(dt) {
      clock += dt;
      const k = api.keys;
      const speed = 0.45 * dt;
      aim.x = Math.max(-0.5, Math.min(0.5, aim.x + ((k.has('ArrowRight') || k.has('KeyD') ? 1 : 0) - (k.has('ArrowLeft') || k.has('KeyA') ? 1 : 0)) * speed));
      aim.y = Math.max(-0.5, Math.min(0.5, aim.y + ((k.has('ArrowUp') || k.has('KeyW') ? 1 : 0) - (k.has('ArrowDown') || k.has('KeyS') ? 1 : 0)) * speed));
      const s = sway();
      reticle.position.x = aim.x + s.x;
      reticle.position.y = aim.y + s.y;
      reticle.visible = !over;
      if (flight) {
        flight.t += dt / 0.22;
        const u = Math.min(1, flight.t);
        flight.dart.position.set(flight.to.x * u, -0.35 * (1 - u) + flight.to.y * u + Math.sin(u * PI) * 0.08, 1.2 * (1 - u));
        if (u >= 1) land();
      }
      if (clearAt && clock > clearAt) {
        clearAt = 0;
        for (const d of darts) d.visible = false;
      }
    },
    stop() {
      api = null;
      reticle.visible = false;
      flight = null;
      stage.presence.dart({ k: 'r' });
      for (const d of darts) d.visible = false;
    },
  };

  room.spot({
    x: 4.9, y: 1.2, z, r: 1.5,
    label: () => (readBest('darts') ? `Play darts (best ${readBest('darts')})` : 'Play darts'),
    use: () => mini.play(game),
  });
}
