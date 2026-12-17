import { sound } from '../../../js/core/sound.js';
import { C, PI } from '../build.js';
import { readBest, writeBest } from './mini.js';

const CX = 5.6;
const CZ = 0.6;
const TOP = 0.86;
const HW = 0.5;
const HL = 0.95;
const PUCK = 0.048;
const MALLET = 0.075;
const GOAL = 0.235;
const WIN = 5;

function surface(g, w, h) {
  g.fillStyle = '#cfe8f7'; g.fillRect(0, 0, w, h);
  g.fillStyle = 'rgba(255,255,255,0.7)';
  for (let i = 0; i < 90; i++) g.fillRect((i * 83) % w, (i * 149) % h, 3, 3);
  g.strokeStyle = '#d8313f'; g.lineWidth = 7;
  g.beginPath(); g.moveTo(0, h / 2); g.lineTo(w, h / 2); g.stroke();
  g.beginPath(); g.arc(w / 2, h / 2, w * 0.19, 0, PI * 2); g.stroke();
  g.strokeStyle = '#2b6fd0';
  g.beginPath(); g.arc(w / 2, 0, w * 0.26, 0, PI); g.stroke();
  g.beginPath(); g.arc(w / 2, h, w * 0.26, PI, PI * 2); g.stroke();
  g.fillStyle = '#23884a';
  for (let k = 0; k < 3; k++) { g.beginPath(); const y = h / 2 - 34 + k * 17; g.moveTo(w / 2, y); g.lineTo(w / 2 - 22 - k * 6, y + 30); g.lineTo(w / 2 + 22 + k * 6, y + 30); g.fill(); }
}

export function buildHockey(ctx, mini) {
  const { T, room, batch, kit } = ctx;
  batch.box(HW * 2 + 0.16, 0.16, HL * 2 + 0.16, C.wood, CX, TOP - 0.1, CZ);
  for (const s of [-1, 1]) {
    batch.box(0.07, 0.09, HL * 2 + 0.16, C.red, CX + s * (HW + 0.045), TOP + 0.02, CZ);
    for (const t of [-1, 1]) {
      batch.box(HW - GOAL + 0.08, 0.09, 0.07, C.red, CX + t * (GOAL + (HW - GOAL + 0.08) / 2), TOP + 0.02, CZ + s * (HL + 0.045));
      batch.box(0.11, TOP - 0.18, 0.11, C.woodDark, CX + s * (HW - 0.04), (TOP - 0.18) / 2, CZ + t * (HL - 0.1));
    }
    batch.box(GOAL * 2, 0.02, 0.08, 0x111111, CX, TOP - 0.01, CZ + s * (HL + 0.05));
  }
  room.solid(CX - HW - 0.08, 0, CZ - HL - 0.08, CX + HW + 0.08, TOP + 0.1, CZ + HL + 0.08);

  const ice = new T.Mesh(new T.PlaneGeometry(HW * 2, HL * 2), new T.MeshBasicMaterial({ map: kit.texture(256, 486, surface), color: 0xd6dde6 }));
  ice.rotation.x = -PI / 2;
  ice.position.set(CX, TOP, CZ);
  room.group.add(ice);
  const catcher = new T.Mesh(new T.PlaneGeometry(5, 6), new T.MeshBasicMaterial());
  catcher.rotation.x = -PI / 2;
  catcher.position.set(CX, TOP + 0.02, CZ);
  catcher.visible = false;
  catcher.updateMatrixWorld();
  room.group.add(catcher);

  const piece = (make) => {
    const parts = kit.batch();
    make(parts);
    const g = new T.Group();
    parts.build(g);
    g.children.forEach((m) => { m.matrixAutoUpdate = false; });
    room.group.add(g);
    return g;
  };
  const mallet = (color) => piece((b) => {
    b.cyl(MALLET, MALLET, 0.03, color, 0, 0.015, 0, { lit: false, seg: 20 });
    b.cyl(MALLET * 0.55, MALLET * 0.7, 0.02, 0xffffff, 0, 0.04, 0, { lit: false, seg: 16 });
    b.cyl(0.022, 0.028, 0.07, color, 0, 0.08, 0, { lit: false, seg: 10 });
  });
  const puckMesh = piece((b) => {
    b.cyl(PUCK, PUCK, 0.022, 0x23262d, 0, 0.011, 0, { lit: false, seg: 18 });
    b.cyl(PUCK * 0.5, PUCK * 0.5, 0.004, 0xffd36b, 0, 0.023, 0, { lit: false, seg: 12 });
  });
  const aMesh = mallet(0x2b6fd0);
  const bMesh = mallet(0xd8313f);

  const SEAT = {
    a: { id: 'hockey-a', z: CZ + HL + 0.45, out: CZ + HL + 1.1, yaw: 0, color: 'blue' },
    b: { id: 'hockey-b', z: CZ - HL - 0.45, out: CZ - HL - 1.1, yaw: PI, color: 'red' },
  };
  const foeOf = (s) => (s === 'a' ? 'b' : 'a');
  const homeZ = (s) => (s === 'a' ? 0.72 : -0.72);
  const body = (s) => ({ x: 0, z: homeZ(s), vx: 0, vz: 0, tx: 0, tz: homeZ(s) });

  const puck = { x: 0, z: 0, vx: 0, vz: 0 };
  const bod = { a: body('a'), b: body('b') };
  const score = { a: 0, b: 0 };
  const link = { puck: { x: 0, z: 0, vx: 0, vz: 0, at: 0 }, foe: { x: 0, z: 0 } };
  let api = null;
  let side = 'a';
  let role = 'solo';
  let wait = 0;
  let serve = 1;
  let over = false;
  let shown = false;
  let counted = false;
  let clock = 0;
  let stuck = 0;
  let sendT = 0;
  let sentAt = 0;
  let sentKey = '';
  let lastIn = 0;
  let got = false;
  let foeSeen = '';

  const place = () => {
    puckMesh.position.set(CX + puck.x, TOP, CZ + puck.z);
    aMesh.position.set(CX + bod.a.x, TOP, CZ + bod.a.z);
    bMesh.position.set(CX + bod.b.x, TOP, CZ + bod.b.z);
  };

  const occupant = (s = foeOf(side)) => {
    for (const o of ctx.stage.presence.others.values()) if (o.person.seat && o.person.seat.id === SEAT[s].id) return o;
    return null;
  };
  const foeName = () => (role === 'solo' ? 'CPU' : foeSeen);
  const text = () => api?.score(`You ${score[side]} · ${foeName()} ${score[foeOf(side)]}`, null);

  function reset(to) {
    puck.x = 0; puck.z = to * 0.28; puck.vx = 0; puck.vz = 0;
    wait = 0.7; stuck = 0;
  }

  function again() {
    score.a = 0; score.b = 0; over = false; shown = false; counted = false; serve = 1;
    Object.assign(bod.a, body('a'));
    Object.assign(bod.b, body('b'));
    reset(1);
    api.say('');
    text();
    place();
  }

  function announce() {
    if (shown) return;
    shown = true;
    const mine = score[side];
    const theirs = score[foeOf(side)];
    const won = mine > theirs;
    if (won && !counted) { counted = true; writeBest('hockey', readBest('hockey') + 1); }
    const them = role === 'solo' ? 'The computer' : foeName();
    api.say(won ? 'You win!' : `${them} wins`, `${mine} to ${theirs}. Wins so far: ${readBest('hockey')}.`, 'Play again');
  }

  function goal(s) {
    score[s] += 1;
    sound.play(s === side ? 'mggoal' : 'mgbad');
    text();
    serve = s === 'a' ? -1 : 1;
    reset(serve);
    if (score[s] >= WIN) {
      over = true;
      puck.z = 0;
      announce();
    }
  }

  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  function reach(s, x, z) {
    const k = s === 'a' ? 1 : -1;
    return [clamp(x, -HW + MALLET, HW - MALLET), k * clamp(z * k, 0.04 + MALLET * 0.5, HL - MALLET)];
  }

  function drive(m, x, z, speed, dt) {
    const dx = x - m.x;
    const dz = z - m.z;
    const d = Math.hypot(dx, dz);
    const k = d > speed * dt ? (speed * dt) / d : 1;
    m.vx = (dx * k) / dt;
    m.vz = (dz * k) / dt;
    m.x += dx * k;
    m.z += dz * k;
  }

  function strike(m) {
    const dx = puck.x - m.x;
    const dz = puck.z - m.z;
    const d = Math.hypot(dx, dz);
    const min = PUCK + MALLET;
    if (d >= min) return;
    const nx = d > 0.0001 ? dx / d : 0;
    const nz = d > 0.0001 ? dz / d : 1;
    puck.x = m.x + nx * min;
    puck.z = m.z + nz * min;
    const closing = (puck.vx - m.vx) * nx + (puck.vz - m.vz) * nz;
    if (closing < 0) {
      puck.vx -= 1.85 * closing * nx;
      puck.vz -= 1.85 * closing * nz;
      if (closing < -0.25) sound.play('mgclack', Math.min(0.26, 0.08 - closing * 0.08));
    }
    puck.vx += nx * 0.06 + (Math.random() - 0.5) * 0.22;
    puck.vz += nz * 0.06;
  }

  function hold(m) {
    const dx = m.x - puck.x;
    const dz = m.z - puck.z;
    const d = Math.hypot(dx, dz);
    const min = PUCK + MALLET;
    if (d >= min || d < 0.0001) return;
    m.x = puck.x + (dx / d) * min;
    m.z = puck.z + (dz / d) * min;
  }

  function walls() {
    const wx = HW - PUCK;
    const wz = HL - PUCK;
    if (Math.abs(puck.x) > wx) {
      puck.x = clamp(puck.x, -wx, wx);
      puck.vx *= -0.92;
      if (Math.abs(puck.vx) > 0.3) sound.play('mgclack', 0.1);
    }
    if (Math.abs(puck.z) > wz) {
      if (Math.abs(puck.x) < GOAL - PUCK * 0.4) {
        if (Math.abs(puck.z) > HL) goal(puck.z < 0 ? 'a' : 'b');
        return;
      }
      puck.z = clamp(puck.z, -wz, wz);
      puck.vz *= -0.92;
      if (Math.abs(puck.vz) > 0.3) sound.play('mgclack', 0.1);
    }
  }

  function think(s, dt) {
    const m = bod[s];
    const g = s === 'b' ? 1 : -1;
    const skill = 0.62 + score[foeOf(s)] * 0.11;
    const pz = puck.z * g;
    const pvz = puck.vz * g;
    const cz = m.z * g;
    let tx = puck.x * 0.6 + Math.sin(clock * 1.7) * 0.07;
    let tz = -0.76;
    let speed = skill * 0.8;
    const nearby = pz < -0.02 && Math.hypot(puck.vx, pvz) < 1.5;
    if (nearby) {
      if (cz < pz - 0.05) { tx = puck.x + Math.sin(clock * 2.1) * 0.04; tz = pz + 0.04; speed = skill * 1.15; }
      else { tx = puck.x + (puck.x > 0 ? -0.16 : 0.16); tz = pz - 0.16; speed = skill; }
    } else if (pvz < 0) {
      const lead = clamp((pz - cz) / -pvz, 0, 0.3);
      tx = puck.x + puck.vx * lead;
      speed = skill;
    }
    const [x, z] = reach(s, tx, tz * g);
    drive(m, x, z, speed, dt);
  }

  function step(dt) {
    for (const s of ['a', 'b']) {
      if (s === side || role === 'host2') {
        const [x, z] = reach(s, bod[s].tx, bod[s].tz);
        drive(bod[s], x, z, 3.4, dt);
      } else think(s, dt);
    }
    if (wait > 0) { wait -= dt; hold(bod.a); hold(bod.b); return; }
    const drag = Math.max(0, 1 - dt * 0.35);
    puck.vx *= drag; puck.vz *= drag;
    const v = Math.hypot(puck.vx, puck.vz);
    if (v > 3) { puck.vx *= 3 / v; puck.vz *= 3 / v; }
    puck.x += puck.vx * dt;
    puck.z += puck.vz * dt;
    strike(bod.a);
    strike(bod.b);
    walls();
    if (over) return;
    stuck = v < 0.08 ? stuck + dt : 0;
    if (stuck > 3) reset(serve);
  }

  function feed(d) {
    const now = performance.now();
    const first = !got;
    got = true;
    lastIn = now;
    const fs = foeOf(side);
    if (!first && Math.hypot(d.vx - link.puck.vx, d.vz - link.puck.vz) > 0.9) sound.play('mgclack', 0.16);
    link.puck = { x: d.px, z: d.pz, vx: d.vx, vz: d.vz, at: now };
    link.foe = { x: d[`${fs}x`], z: d[`${fs}z`] };
    const m = bod[side];
    if (Math.hypot(m.x - d[`${side}x`], m.z - d[`${side}z`]) > 0.3) {
      m.x = d[`${side}x`]; m.z = d[`${side}z`]; m.tx = m.x; m.tz = m.z;
    }
    for (const s of ['a', 'b']) if (d[`s${s}`] > score[s]) sound.play(s === side ? 'mggoal' : 'mgbad');
    score.a = d.sa; score.b = d.sb;
    wait = d.ph === 1 ? 0.1 : 0;
    if (d.ph === 2 && !over) { over = true; announce(); }
    else if (d.ph !== 2 && over) { over = false; shown = false; counted = false; api.say(''); }
    if (first) { puck.x = d.px; puck.z = d.pz; bod[fs].x = link.foe.x; bod[fs].z = link.foe.z; }
  }

  function guestFrame(dt) {
    const m = bod[side];
    const [x, z] = reach(side, m.tx, m.tz);
    drive(m, x, z, 3.4, dt);
    const f = bod[foeOf(side)];
    const kf = Math.min(1, dt * 18);
    f.x += (link.foe.x - f.x) * kf;
    f.z += (link.foe.z - f.z) * kf;
    const age = Math.min(0.12, (performance.now() - link.puck.at) / 1000);
    const px = link.puck.x + link.puck.vx * age;
    const pz = link.puck.z + link.puck.vz * age;
    const kp = Math.hypot(px - puck.x, pz - puck.z) > 0.4 ? 1 : Math.min(1, dt * 20);
    puck.x += (px - puck.x) * kp;
    puck.z += (pz - puck.z) * kp;
  }

  function takeOver(to) {
    const fs = foeOf(side);
    puck.vx = link.puck.vx; puck.vz = link.puck.vz;
    bod[fs].tx = bod[fs].x; bod[fs].tz = bod[fs].z;
    wait = 0.5; stuck = 0;
    role = to;
    sentKey = '';
  }

  function watch() {
    const o = occupant();
    if (o) foeSeen = String(o.name || 'Player').slice(0, 12);
    if (!o) {
      if (role === 'solo') return;
      const was = role;
      if (was === 'guest') takeOver('solo');
      else { role = 'solo'; reset(serve); }
      ctx.say(`${foeSeen} left. The CPU takes over.`);
      return;
    }
    if (role === 'solo') {
      const fs = foeOf(side);
      bod[fs].tx = bod[fs].x; bod[fs].tz = bod[fs].z;
      role = 'host2';
      reset(serve);
      sendT = 1;
      ctx.say(`${foeSeen} joined on the ${SEAT[fs].color} side.`);
    } else if (role === 'guest' && performance.now() - lastIn > 4000) {
      takeOver('host2');
      sendT = 1;
    }
  }

  const point = (e) => {
    const hit = api.hit(e, catcher);
    if (!hit) return;
    bod[side].tx = hit.point.x - CX;
    bod[side].tz = hit.point.z - CZ;
  };

  const lookA = new T.Vector3(CX, TOP, CZ + 0.08);
  const atA = new T.Vector3(CX, TOP + 1.8, CZ + 1.45);
  const lookB = new T.Vector3(CX, TOP, CZ - 0.08);
  const atB = new T.Vector3(CX, TOP + 1.8, CZ - 1.45);

  const game = {
    id: 'hockey',
    title: 'Table hockey',
    get help() {
      const own = SEAT[side].color;
      return {
        keys: `Move your ${own} mallet with the mouse or WASD · first to 5 · Esc to stop`,
        touch: `Drag to move your ${own} mallet · first to 5`,
      };
    },
    view: (aspect) => ({ at: side === 'a' ? atA : atB, look: side === 'a' ? lookA : lookB, fov: Math.atan(Math.max(0.42, 0.33 / aspect)) * 360 / PI }),
    start(next) {
      api = next;
      role = occupant() ? 'guest' : 'solo';
      foeSeen = String(occupant()?.name || 'Player').slice(0, 12);
      lastIn = performance.now();
      got = false;
      sendT = 0;
      sentKey = '';
      link.puck = { x: 0, z: 0, vx: 0, vz: 0, at: 0 };
      link.foe = { x: 0, z: homeZ(foeOf(side)) };
      again();
    },
    press(code) {
      if (!over || !(code === 'Enter' || code === 'Space' || code === 'KeyE')) return;
      if (role === 'guest') ctx.stage.presence.hockey({ k: 2 });
      else again();
    },
    pointer(kind, e) {
      if (!over && kind !== 'up') point(e);
    },
    update(dt) {
      clock += dt;
      watch();
      text();
      if (!over) {
        const k = api.keys;
        const x = (k.has('ArrowRight') || k.has('KeyD') ? 1 : 0) - (k.has('ArrowLeft') || k.has('KeyA') ? 1 : 0);
        const z = (k.has('ArrowDown') || k.has('KeyS') ? 1 : 0) - (k.has('ArrowUp') || k.has('KeyW') ? 1 : 0);
        const f = side === 'a' ? 1 : -1;
        const m = bod[side];
        if (x || z) { m.tx = clamp(m.x + x * 0.2 * f, -HW, HW); m.tz = clamp(m.z + z * 0.2 * f, -HL, HL); }
      }
      if (role === 'guest') {
        guestFrame(dt);
        sendT += dt;
        if (sendT >= 0.04) {
          sendT = 0;
          const [x, z] = reach(side, bod[side].tx, bod[side].tz);
          const key = `${x.toFixed(2)},${z.toFixed(2)}`;
          const now = performance.now();
          if (key !== sentKey || now - sentAt > 400) { sentKey = key; sentAt = now; ctx.stage.presence.hockey({ k: 1, x, z }); }
        }
      } else {
        if (!over) for (let i = 0; i < 4 && !over; i++) step(dt / 4);
        if (role === 'host2') {
          sendT += dt;
          if (sendT >= 0.04) {
            sendT = 0;
            ctx.stage.presence.hockey({
              k: 0, px: puck.x, pz: puck.z, vx: puck.vx, vz: puck.vz, ax: bod.a.x, az: bod.a.z, bx: bod.b.x, bz: bod.b.z,
              sa: score.a, sb: score.b, ph: over ? 2 : wait > 0 ? 1 : 0,
            });
          }
        }
      }
      place();
    },
    stop() {
      const was = side;
      api = null;
      role = 'solo';
      reset(1);
      puck.z = 0;
      Object.assign(bod.a, body('a'));
      Object.assign(bod.b, body('b'));
      place();
      if (!ctx.stage.disposed && ctx.stage.sitting && ctx.stage.sitting.id === SEAT[was].id) ctx.stage.stand();
    },
  };

  ctx.stage.presence.on('hockey', (d) => {
    if (!api) return;
    const o = occupant();
    if (!o || o.id !== d.from) return;
    if (d.k === 0) {
      if (role !== 'guest') {
        if (String(d.from) > String(ctx.stage.presence.you)) return;
        role = 'guest';
        lastIn = performance.now();
        got = false;
        sentKey = '';
      }
      feed(d);
    } else if (role === 'guest') return;
    else if (d.k === 1) {
      const fs = foeOf(side);
      if (Number.isFinite(d.x) && Number.isFinite(d.z)) { bod[fs].tx = d.x; bod[fs].tz = d.z; }
    } else if (d.k === 2 && over) again();
  });

  const begin = (s) => {
    side = s;
    mini.play(game);
    if (mini.active !== game && ctx.stage.sitting && ctx.stage.sitting.id === SEAT[s].id) ctx.stage.stand();
  };
  place();
  ctx.glow({ at: [CX, 2.2, CZ], color: '#cfe6ff', power: 0.75, range: 2.7 });
  for (const s of ['a', 'b']) {
    const st = SEAT[s];
    room.seat({
      id: st.id, x: CX, y: 0, z: st.z, yaw: st.yaw, stand: true, out: { x: CX, z: st.out },
      label: () => (occupant(s) ? `Table hockey: the ${st.color} side is taken` : `Play table hockey (${st.color} side)`),
      onSit: () => begin(s),
    });
  }
}
