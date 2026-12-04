// Bullis Craft — mobs. One client (the server-picked "world host") simulates every mob and streams
// snapshots through the server; everyone else just interpolates and renders them.

import * as phys from './physics.js';
import { BLOCKS } from './blocks.js';

const R = (a, b) => a + Math.random() * (b - a);
// Order matters: snapshots send the index. Append new types at the end.
const T_NAMES = ['pig', 'cow', 'sheep', 'chicken', 'zombie', 'skeleton', 'creeper', 'villager', 'spider', 'slime'];

// drops: [id, min, max]; rare: [[id, chance]]
export const MOB_TYPES = {
  pig: { w: 0.9, h: 0.9, hp: 10, speed: 1.6, passive: true, drops: [[131, 1, 3]] },
  cow: { w: 0.9, h: 1.4, hp: 10, speed: 1.4, passive: true, drops: [[133, 1, 3], [139, 0, 2]] },
  sheep: { w: 0.9, h: 1.3, hp: 8, speed: 1.4, passive: true, drops: [[51, 1, 1], [140, 1, 2]] },
  chicken: { w: 0.4, h: 0.7, hp: 4, speed: 1.6, passive: true, drops: [[135, 1, 1], [138, 0, 2]], flutters: true },
  villager: { w: 0.6, h: 1.95, hp: 20, speed: 1.1, passive: true, drops: [] },
  zombie: { w: 0.6, h: 1.95, hp: 20, speed: 2.5, hostile: true, drops: [[137, 0, 2]], rare: [[122, 0.03]], burns: true },
  skeleton: { w: 0.6, h: 1.95, hp: 20, speed: 2.3, hostile: true, drops: [[129, 0, 2], [144, 0, 2]], rare: [[143, 0.03]], burns: true },
  creeper: { w: 0.6, h: 1.7, hp: 20, speed: 2.2, hostile: true, drops: [[128, 0, 2]] },
  spider: { w: 1.3, h: 0.9, hp: 16, speed: 3.3, hostile: true, drops: [[163, 0, 2], [164, 0, 1]], climbs: true },
  slime: { w: 1, h: 1, hp: 8, speed: 2.2, hostile: true, drops: [[142, 0, 2]], hops: true },
};
export const HOSTILE = Object.keys(MOB_TYPES).filter((t) => MOB_TYPES[t].hostile);
const PASSIVE = ['pig', 'cow', 'sheep', 'chicken'];

// ----------------------------------------------------------------- models
function boxMesh(T, w, h, d, color) {
  const m = new T.Mesh(new T.BoxGeometry(w, h, d), new T.MeshBasicMaterial({ color }));
  m.userData.base = new T.Color(color);
  return m;
}
function leg(T, w, h, color, x, y, z) {
  const pivot = new T.Group();
  const m = boxMesh(T, w, h, w, color);
  m.position.y = -h / 2;
  pivot.add(m);
  pivot.position.set(x, y, z);
  return pivot;
}

function quadruped(T, { body, head, legs, bodySize, headSize, legH, extra }) {
  const g = new T.Group();
  const [bw, bh, bd] = bodySize;
  const torso = boxMesh(T, bw, bh, bd, body);
  torso.position.y = legH + bh / 2;
  const hd = new T.Group();
  const skull = boxMesh(T, headSize, headSize, headSize, head);
  hd.add(skull);
  hd.position.set(0, legH + bh * 0.85, -bd / 2 - headSize * 0.35);
  const ls = [];
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    const l = leg(T, 0.22, legH, legs, sx * (bw / 2 - 0.12), legH, sz * (bd / 2 - 0.14));
    ls.push(l);
    g.add(l);
  }
  g.add(torso, hd);
  if (extra) extra(g, hd, torso);
  return { root: g, legs: ls, head: hd, arms: [] };
}

function biped(T, { skin, shirt, pants, armsForward = false, thin = false, robe = false, nose = false }) {
  const g = new T.Group();
  const lw = thin ? 0.12 : 0.25;
  const legL = leg(T, lw, 0.75, pants, -0.125, 0.75, 0);
  const legR = leg(T, lw, 0.75, pants, 0.125, 0.75, 0);
  const torso = boxMesh(T, 0.5, 0.75, thin ? 0.15 : 0.25, shirt);
  torso.position.y = 1.125;
  if (robe) { torso.scale.set(1.05, 1.6, 1.3); torso.position.y = 0.95; }
  const armL = leg(T, lw, 0.75, armsForward ? skin : shirt, -0.375, 1.45, 0);
  const armR = leg(T, lw, 0.75, armsForward ? skin : shirt, 0.375, 1.45, 0);
  if (armsForward) { armL.rotation.x = Math.PI / 2; armR.rotation.x = Math.PI / 2; }
  const head = new T.Group();
  head.position.y = 1.5;
  const skull = boxMesh(T, 0.5, 0.5, 0.5, skin);
  skull.position.y = 0.25;
  head.add(skull);
  const eyeL = boxMesh(T, 0.09, 0.07, 0.02, 0x101018);
  const eyeR = eyeL.clone();
  eyeL.position.set(-0.11, 0.28, -0.255);
  eyeR.position.set(0.11, 0.28, -0.255);
  head.add(eyeL, eyeR);
  if (nose) {
    const n = boxMesh(T, 0.12, 0.22, 0.1, 0xb07a5a);
    n.position.set(0, 0.18, -0.3);
    head.add(n);
  }
  g.add(legL, legR, torso, armL, armR, head);
  g.scale.setScalar(0.95);
  return { root: g, legs: [legL, legR], head, arms: [armL, armR], armsForward };
}

function creeper(T) {
  const g = new T.Group();
  const green = 0x4fa646;
  const body = boxMesh(T, 0.5, 0.85, 0.3, green);
  body.position.y = 0.38 + 0.425;
  const head = new T.Group();
  head.position.y = 1.23;
  const skull = boxMesh(T, 0.5, 0.5, 0.5, 0x5bb352);
  skull.position.y = 0.25;
  head.add(skull);
  const k = 0x0f1a0f;
  [[-0.12, 0.33, 0.12, 0.12], [0.12, 0.33, 0.12, 0.12], [0, 0.17, 0.12, 0.14], [-0.08, 0.1, 0.06, 0.12], [0.08, 0.1, 0.06, 0.12]]
    .forEach(([x, y, w, h]) => { const p = boxMesh(T, w, h, 0.02, k); p.position.set(x, y, -0.255); head.add(p); });
  const ls = [];
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    const l = leg(T, 0.22, 0.38, 0x3f8a37, sx * 0.13, 0.38, sz * 0.2);
    ls.push(l);
    g.add(l);
  }
  g.add(body, head);
  return { root: g, legs: ls, head, arms: [] };
}

function spider(T) {
  const g = new T.Group();
  const abdomen = boxMesh(T, 0.85, 0.6, 0.85, 0x2e2622);
  abdomen.position.set(0, 0.55, 0.45);
  const thorax = boxMesh(T, 0.55, 0.45, 0.45, 0x3a302a);
  thorax.position.set(0, 0.5, -0.12);
  const head = new T.Group();
  head.position.set(0, 0.52, -0.42);
  const skull = boxMesh(T, 0.5, 0.45, 0.4, 0x3a302a);
  head.add(skull);
  for (const [x, y] of [[-0.12, 0.08], [0.12, 0.08], [-0.17, -0.02], [0.17, -0.02]]) {
    const e = boxMesh(T, 0.08, 0.07, 0.02, 0xd01818);
    e.userData.glow = true;
    e.position.set(x, y, -0.21);
    head.add(e);
  }
  const legs = [];
  for (let i = 0; i < 8; i++) {
    const side = i < 4 ? -1 : 1;
    const pivot = new T.Group();
    pivot.position.set(side * 0.25, 0.55, -0.3 + (i % 4) * 0.17);
    const l = boxMesh(T, 0.8, 0.1, 0.1, 0x241e1a);
    l.position.x = side * 0.4;
    l.rotation.z = side * -0.5;
    pivot.add(l);
    pivot.userData.side = side;
    legs.push(pivot);
    g.add(pivot);
  }
  g.add(abdomen, thorax, head);
  return { root: g, legs, head, arms: [], spider: true };
}

function slime(T) {
  const g = new T.Group();
  const body = new T.Group();
  const outer = new T.Mesh(new T.BoxGeometry(0.95, 0.95, 0.95), new T.MeshBasicMaterial({ color: 0x6cc04a, transparent: true, opacity: 0.72, depthWrite: false }));
  outer.userData.base = new T.Color(0x6cc04a);
  outer.position.y = 0.475;
  const core = boxMesh(T, 0.5, 0.5, 0.5, 0x4a9a34);
  core.position.y = 0.4;
  for (const x of [-0.18, 0.18]) { const e = boxMesh(T, 0.14, 0.14, 0.02, 0x1a2a14); e.position.set(x, 0.62, -0.48); body.add(e); }
  const mouth = boxMesh(T, 0.1, 0.06, 0.02, 0x1a2a14);
  mouth.position.set(0.05, 0.38, -0.48);
  body.add(core, outer, mouth);
  g.add(body);
  return { root: g, legs: [], head: body, arms: [], slime: body };
}

export function buildModel(T, type) {
  switch (type) {
    case 'spider': return spider(T);
    case 'slime': return slime(T);
    case 'pig': return quadruped(T, {
      body: 0xf0a3a3, head: 0xf0a3a3, legs: 0xe08e8e, bodySize: [0.6, 0.5, 0.9], headSize: 0.48, legH: 0.38,
      extra: (g, hd) => { const s = boxMesh(T, 0.24, 0.16, 0.08, 0xe58787); s.position.set(0, -0.06, -0.26); hd.add(s); },
    });
    case 'cow': return quadruped(T, {
      body: 0x4a3324, head: 0x4a3324, legs: 0x3a2618, bodySize: [0.7, 0.65, 1.05], headSize: 0.48, legH: 0.6,
      extra: (g, hd, torso) => {
        [[0.2, 0.1, 0.2], [-0.18, -0.12, -0.25], [0.05, 0.2, 0.35]].forEach(([x, y, z]) => {
          const p = boxMesh(T, 0.72, 0.22, 0.24, 0xeeeeee); p.position.set(0, y, z); p.scale.x = 1.02; torso.add(p);
        });
        const m = boxMesh(T, 0.3, 0.18, 0.06, 0xd8a8a0); m.position.set(0, -0.12, -0.26); hd.add(m);
        for (const sx of [-1, 1]) { const h = boxMesh(T, 0.07, 0.14, 0.07, 0xd8d0b8); h.position.set(sx * 0.27, 0.24, -0.1); hd.add(h); }
      },
    });
    case 'sheep': return quadruped(T, {
      body: 0xeeeeee, head: 0xd6c8b8, legs: 0xd6c8b8, bodySize: [0.75, 0.7, 1.0], headSize: 0.42, legH: 0.5,
    });
    case 'chicken': return quadruped(T, {
      body: 0xf6f6f6, head: 0xf6f6f6, legs: 0xf0b030, bodySize: [0.36, 0.36, 0.46], headSize: 0.26, legH: 0.26,
      extra: (g, hd) => {
        const b = boxMesh(T, 0.12, 0.07, 0.1, 0xf0b030); b.position.set(0, 0, -0.17); hd.add(b);
        const w = boxMesh(T, 0.06, 0.1, 0.06, 0xd02020); w.position.set(0, -0.09, -0.14); hd.add(w);
        hd.position.y += 0.1;
      },
    });
    case 'zombie': return biped(T, { skin: 0x5f9a4b, shirt: 0x2f8a8a, pants: 0x3a3a8a, armsForward: true });
    case 'skeleton': return biped(T, { skin: 0xc8c8c8, shirt: 0xbdbdbd, pants: 0xb0b0b0, thin: true });
    case 'villager': return biped(T, { skin: 0xb88a6a, shirt: 0x6b4a2e, pants: 0x6b4a2e, robe: true, nose: true });
    default: return creeper(T);
  }
}

// ------------------------------------------------------------------- mobs
const SOUND_HURT = { pig: 'bc-pig', cow: 'bc-cow', sheep: 'bc-sheep', chicken: 'bc-chicken', villager: 'bc-villager', zombie: 'bc-zombie', skeleton: 'bc-skeleton', creeper: 'bc-hurt', spider: 'bc-spider', slime: 'bc-slime' };
const AMBIENT = { pig: 'bc-pig', cow: 'bc-cow', sheep: 'bc-sheep', chicken: 'bc-chicken', villager: 'bc-villager', zombie: 'bc-zombie', skeleton: 'bc-skeleton', spider: 'bc-spider' };
const ARROW_SPEED = 26;

export class Mobs {
  /** @param game the Craft client (world, scene, players, send, damage, give…) */
  constructor(game) {
    this.g = game;
    this.list = new Map();
    this.authority = false;
    this.spawnT = 2;
    this.sendT = 0;
  }

  setAuthority(on) {
    this.authority = on;
    if (on) for (const m of this.list.values()) { m.vel = m.vel || [0, 0, 0]; m.target = null; }
  }

  // ---- views
  ensureView(m) {
    if (m.view) return;
    m.view = buildModel(this.g.T, m.type);
    m.view.root.position.set(...m.pos);
    this.g.scene.add(m.view.root);
    m.shadow = this.g.makeShadow(MOB_TYPES[m.type].w * 1.1);
    m.phase = Math.random() * 6;
    m.ambT = R(3, 14);
  }

  remove(id, puff) {
    const m = this.list.get(id);
    if (!m) return;
    if (puff && m.view) this.g.spawnParticles(m.pos[0], m.pos[1] + 0.6, m.pos[2], [0.9, 0.9, 0.9], 14, 2.5);
    if (m.view) {
      this.g.scene.remove(m.view.root);
      m.view.root.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); });
    }
    if (m.shadow) this.g.removeShadow(m.shadow);
    this.list.delete(id);
  }

  clear() { for (const id of [...this.list.keys()]) this.remove(id, false); }

  /** Snapshot from the world host: [id, typeIdx, x, y, z, yaw, flags, hp] */
  applySnapshot(arr) {
    if (this.authority) return;
    const seen = new Set();
    for (const [id, t, x, y, z, yaw, flags, hp] of arr || []) {
      if (!T_NAMES[t]) continue;
      seen.add(id);
      let m = this.list.get(id);
      if (!m) {
        m = { id, type: T_NAMES[t], pos: [x, y, z], yaw, hp, flags };
        this.list.set(id, m);
      }
      m.target = [x, y, z];
      m.tyaw = yaw;
      m.flags = flags;
      m.hp = hp;
    }
    for (const id of [...this.list.keys()]) if (!seen.has(id)) this.remove(id, this.list.get(id).hp <= 0 || (this.list.get(id).flags & 32));
  }

  // ---- interaction
  /** Ray-pick a mob: returns { id, dist } or null. */
  pick(eye, dir, maxDist) {
    let best = null;
    for (const m of this.list.values()) {
      if (m.dying !== undefined || (m.flags & 32)) continue;
      const t = MOB_TYPES[m.type];
      const half = t.w / 2;
      const d = phys.rayBox(eye, dir, [m.pos[0] - half, m.pos[1], m.pos[2] - half], [m.pos[0] + half, m.pos[1] + t.h, m.pos[2] + half]);
      if (d !== null && d < maxDist && (!best || d < best.dist)) best = { id: m.id, dist: d };
    }
    return best;
  }

  /** Mobs (other than `id`) within r of a point — for sword sweeps. */
  near(pos, r, exceptId) {
    return [...this.list.values()].filter((m) => m.id !== exceptId && m.dying === undefined && !(m.flags & 32)
      && Math.hypot(m.pos[0] - pos[0], m.pos[1] - pos[1], m.pos[2] - pos[2]) < r);
  }

  /**
   * A player hit a mob (authority only). Like Minecraft, a mob that was just hurt only takes the
   * difference if hit again within half a second, so spam-clicking doesn't stack damage.
   */
  hit(id, dmg, dir, by, knock = 1) {
    const m = this.list.get(id);
    if (!m || m.hp <= 0 || m.dying !== undefined) return;
    let amount = dmg;
    if (m.inv > 0) {
      if (dmg <= (m.lastDmg || 0)) return;
      amount = dmg - m.lastDmg;
    }
    m.lastDmg = dmg;
    m.inv = 0.5;
    m.hp -= amount;
    m.hurt = 0.35;
    const k = Math.max(0, Math.min(3, knock));
    if (k > 0) {
      m.vel[0] = (dir[0] || 0) * 6.5 * k;
      m.vel[2] = (dir[2] || 0) * 6.5 * k;
      m.vel[1] = Math.max(m.vel[1], 4.5);
    }
    m.attacker = by;
    if (MOB_TYPES[m.type].passive) m.panic = 5;
    if (m.type === 'spider') m.angry = 20;
    if (m.hp <= 0) this.kill(m, by);
  }

  kill(m, by) {
    m.hp = 0;
    m.dying = 0.6;
    const t = MOB_TYPES[m.type];
    const items = [];
    for (const [id, a, b] of t.drops) {
      const n = a + Math.floor(Math.random() * (b - a + 1));
      if (n > 0) items.push([id, n]);
    }
    for (const [id, p] of t.rare || []) if (Math.random() < p) items.push([id, 1]);
    if (items.length && by) this.g.giveTo(by, items, [m.pos[0], m.pos[1] + 0.5, m.pos[2]]);
  }

  // ---- simulation (authority)
  update(dt) {
    const g = this.g;
    if (this.authority && g.world) this.simulate(dt);
    // render
    const k = 1 - Math.exp(-12 * dt);
    for (const m of this.list.values()) {
      this.ensureView(m);
      if (!this.authority && m.target) {
        const prev = m.pos.slice();
        for (let i = 0; i < 3; i++) m.pos[i] += (m.target[i] - m.pos[i]) * k;
        if (Math.hypot(m.target[0] - m.pos[0], m.target[2] - m.pos[2]) > 8) m.pos = m.target.slice();
        m.yaw = lerpAngle(m.yaw, m.tyaw, k);
        m.speed = Math.hypot(m.pos[0] - prev[0], m.pos[2] - prev[2]) / Math.max(dt, 1e-3);
        m.vy = (m.pos[1] - prev[1]) / Math.max(dt, 1e-3);
      }
      this.animate(m, dt);
      this.sounds(m, dt);
    }
  }

  /** Ambient noises, and hurt/death sounds when the "hurt" flag switches on (works on every client). */
  sounds(m, dt) {
    const g = this.g;
    const d = Math.hypot(m.pos[0] - g.p.pos[0], m.pos[1] - g.p.pos[1], m.pos[2] - g.p.pos[2]);
    const vol = Math.max(0, 1 - d / 20);
    const hurt = Boolean((m.flags & 1) || m.hurt > 0);
    const dead = Boolean((m.flags & 32) || m.dying !== undefined);
    if (hurt && !m.wasHurt && vol > 0) g.ctx.sound.play(SOUND_HURT[m.type] || 'bc-hurt', vol, true);
    if (dead && !m.wasDead && vol > 0) g.ctx.sound.play(SOUND_HURT[m.type] || 'bc-hurt', vol * 0.8, true);
    m.wasHurt = hurt;
    m.wasDead = dead;
    m.ambT -= dt;
    if (m.ambT <= 0) {
      m.ambT = R(6, 16);
      if (AMBIENT[m.type] && vol > 0 && !dead) g.ctx.sound.play(AMBIENT[m.type], vol * 0.7, false);
    }
    if ((m.flags & 2) && !m.wasFuse && vol > 0) g.ctx.sound.play('bc-fuse');
    m.wasFuse = Boolean(m.flags & 2);
  }

  animate(m, dt) {
    const v = m.view;
    v.root.position.set(m.pos[0], m.pos[1], m.pos[2]);
    v.root.rotation.y = m.yaw;
    const moving = Math.min(1, (m.speed || 0) / 2);
    m.phase += dt * (3 + (m.speed || 0) * 3);
    const a = Math.sin(m.phase) * 0.8 * moving;
    if (v.spider) {
      v.legs.forEach((l, i) => { l.rotation.y = Math.sin(m.phase * 1.6 + i * 1.3) * 0.35 * moving; });
    } else {
      v.legs.forEach((l, i) => { l.rotation.x = (i % 2 ? -a : a) * (i > 1 ? -1 : 1); });
    }
    if (!v.armsForward) v.arms.forEach((l, i) => { l.rotation.x = i ? a * 0.7 : -a * 0.7; });
    if (v.slime) {
      // squash on landing, stretch in the air
      const vy = this.authority ? (m.vel ? m.vel[1] : 0) : (m.vy || 0);
      const st = Math.max(-0.25, Math.min(0.3, vy * 0.05));
      v.slime.scale.set(1 - st * 0.5, 1 + st, 1 - st * 0.5);
    }
    const dying = (m.flags & 32) || m.dying !== undefined;
    v.root.rotation.z = dying ? Math.min(Math.PI / 2, (v.root.rotation.z || 0) + dt * 6) : 0;
    // light + effects
    const b = this.g.brightness(m.pos[0], m.pos[1] + 1, m.pos[2]);
    const hurt = (m.flags & 1) || m.hurt > 0;
    const fuse = (m.flags & 2) && Math.sin(performance.now() / 60) > 0;
    const burning = m.flags & 4;
    v.root.traverse((o) => {
      if (!o.material || !o.userData.base) return;
      o.material.color.copy(o.userData.base).multiplyScalar(o.userData.glow ? 1 : b);
      if (hurt || dying) o.material.color.lerp(new this.g.T.Color(0xff3030), 0.55);
      if (fuse) o.material.color.lerp(new this.g.T.Color(0xffffff), 0.7);
      if (burning) o.material.color.lerp(new this.g.T.Color(0xff8a20), 0.35 + 0.2 * Math.sin(performance.now() / 50));
    });
    if (burning && Math.random() < dt * 8) this.g.spawnParticles(m.pos[0], m.pos[1] + 1.2, m.pos[2], [1, 0.55, 0.1], 1, 1.5);
    this.g.placeShadow(m.shadow, m.pos, dying ? 0 : 1);
  }

  players() {
    const g = this.g;
    const out = [];
    if (!g.p.dead) out.push({ id: g.ctx.me, pos: g.p.pos, creative: g.mode === 'creative', self: true });
    for (const [id, r] of g.remotes) {
      const f = r.target.f || 0;
      if (!(f & 16)) out.push({ id, pos: r.cur, creative: Boolean(f & 8) });
    }
    return out;
  }

  simulate(dt) {
    const g = this.g;
    const w = g.world;
    const setting = (g.state && g.state.mobSetting) || 'normal';
    const players = this.players();
    const night = g.isNight();

    // spawning
    this.spawnT -= dt;
    if (this.spawnT <= 0 && players.length && setting !== 'off') {
      this.spawnT = 1.2;
      this.trySpawn(players, night, setting);
    }

    const all = [...this.list.values()];
    for (const m of all) {
      const t = MOB_TYPES[m.type];
      m.vel = m.vel || [0, 0, 0];
      if (m.dying !== undefined) {
        m.dying -= dt;
        m.flags = 32;
        if (m.dying <= 0) this.remove(m.id, true);
        continue;
      }
      m.hurt = Math.max(0, (m.hurt || 0) - dt);
      m.inv = Math.max(0, (m.inv || 0) - dt);
      m.cool = Math.max(0, (m.cool || 0) - dt);
      m.angry = Math.max(0, (m.angry || 0) - dt);
      let near = null; let nd = Infinity;
      for (const p of players) {
        const d = Math.hypot(p.pos[0] - m.pos[0], p.pos[1] - m.pos[1], p.pos[2] - m.pos[2]);
        if (d < nd) { nd = d; near = p; }
      }
      if (nd > 96 || (t.hostile && setting === 'peaceful')) { this.remove(m.id, false); continue; }

      let wish = [0, 0];
      let flags = 0;
      let leap = null;
      // Spiders only hunt in the dark (or once you've hit one).
      const [skyHere] = w.lightAt(Math.floor(m.pos[0]), Math.floor(m.pos[1] + 0.5), Math.floor(m.pos[2]));
      const hunting = t.hostile && (m.type !== 'spider' || night || skyHere < 10 || m.angry > 0);
      if (hunting) {
        const prey = players.filter((p) => !p.creative)
          .map((p) => ({ p, d: Math.hypot(p.pos[0] - m.pos[0], p.pos[1] - m.pos[1], p.pos[2] - m.pos[2]) }))
          .filter((x) => x.d < 24).sort((a, b) => a.d - b.d)[0];
        if (prey) {
          const { p, d } = prey;
          const dx = p.pos[0] - m.pos[0]; const dz = p.pos[2] - m.pos[2];
          const len = Math.hypot(dx, dz) || 1;
          const dir = [dx / len, 0, dz / len];
          m.aimYaw = Math.atan2(-dx, -dz);
          if (m.type === 'skeleton') {
            wish = d < 6 ? [-dir[0], -dir[2]] : d > 11 ? [dir[0], dir[2]] : [dir[2] * 0.5 * (m.strafe || 1), -dir[0] * 0.5 * (m.strafe || 1)];
            if (Math.random() < dt * 0.4) m.strafe = -(m.strafe || 1);
            if (d < 16 && m.cool <= 0 && this.canSee(m, p)) {
              m.cool = R(1.6, 2.6);
              this.shoot(m, p, d);
            }
          } else if (m.type === 'creeper') {
            wish = d > 1.8 ? [dir[0], dir[2]] : [0, 0];
            if (d < 3 && this.canSee(m, p)) m.fuse = (m.fuse || 0) + dt; else if (d > 5) m.fuse = Math.max(0, (m.fuse || 0) - dt);
            if (m.fuse > 0) flags |= 2;
            if (m.fuse >= 1.5) {
              g.ctx.send('explode', { x: Math.floor(m.pos[0]), y: Math.floor(m.pos[1]), z: Math.floor(m.pos[2]), r: 3, cause: 'creeper' });
              this.remove(m.id, false);
              continue;
            }
          } else if (m.type === 'slime') {
            wish = [dir[0], dir[2]];
            if (d < 1.3 && Math.abs(p.pos[1] - m.pos[1]) < 1.4 && m.cool <= 0) { m.cool = 1; this.attack(p, 2, dir, 'slime'); }
          } else if (m.type === 'spider') {
            wish = [dir[0], dir[2]];
            if (d > 2 && d < 4 && m.onGround && m.cool <= 0 && Math.random() < dt * 3) leap = dir;
            if (d < 1.7 && Math.abs(p.pos[1] - m.pos[1]) < 1.5 && m.cool <= 0) { m.cool = 1; this.attack(p, 2, dir, 'spider'); }
          } else {
            wish = [dir[0], dir[2]];
            if (d < 1.5 && Math.abs(p.pos[1] - m.pos[1]) < 1.6 && m.cool <= 0) {
              m.cool = 1;
              this.attack(p, 3, dir, 'zombie');
            }
          }
        } else {
          wish = this.wander(m, dt);
          m.aimYaw = undefined;
        }
      } else if (m.panic > 0) {
        m.panic -= dt;
        const att = players.find((p) => p.id === m.attacker) || near;
        const dx = m.pos[0] - att.pos[0]; const dz = m.pos[2] - att.pos[2];
        const len = Math.hypot(dx, dz) || 1;
        wish = [(dx / len) * 1.8, (dz / len) * 1.8];
      } else if (m.type === 'villager' && m.home && Math.hypot(m.pos[0] - m.home.x, m.pos[2] - m.home.z) > 14) {
        const dx = m.home.x - m.pos[0]; const dz = m.home.z - m.pos[2]; const len = Math.hypot(dx, dz);
        wish = [dx / len, dz / len];
      } else {
        wish = this.wander(m, dt);
      }
      // Undead burn in sunlight
      if (t.burns && !night) {
        const [sky] = w.lightAt(Math.floor(m.pos[0]), Math.floor(m.pos[1] + 1.6), Math.floor(m.pos[2]));
        if (sky >= 14) {
          flags |= 4;
          m.burnT = (m.burnT || 0) + dt;
          if (m.burnT > 1) { m.burnT = 0; this.selfHurt(m, 2); }
        }
      }

      // Mobs shove each other apart instead of stacking up in one spot.
      for (const o of all) {
        if (o === m || o.dying !== undefined) continue;
        const dx = m.pos[0] - o.pos[0]; const dz = m.pos[2] - o.pos[2];
        const minD = (t.w + MOB_TYPES[o.type].w) * 0.5;
        const dd = Math.hypot(dx, dz);
        if (dd < minD && Math.abs(m.pos[1] - o.pos[1]) < 1.5) {
          const push = ((minD - dd) / minD) * 6 * dt;
          const nx = dd > 1e-3 ? dx / dd : Math.random() - 0.5; const nz = dd > 1e-3 ? dz / dd : Math.random() - 0.5;
          m.vel[0] += nx * push * 4; m.vel[2] += nz * push * 4;
        }
      }

      // ...and don't stand inside players either.
      for (const pl of players) {
        const dx = m.pos[0] - pl.pos[0]; const dz = m.pos[2] - pl.pos[2];
        const minD = t.w * 0.5 + 0.3;
        const dd = Math.hypot(dx, dz);
        if (dd < minD && Math.abs(m.pos[1] - pl.pos[1]) < 1.6) {
          const nx = dd > 1e-3 ? dx / dd : 1; const nz = dd > 1e-3 ? dz / dd : 0;
          m.vel[0] += nx * (minD - dd) * 40 * dt; m.vel[2] += nz * (minD - dd) * 40 * dt;
        }
      }

      // movement
      const speed = t.speed * (m.type === 'creeper' && m.fuse > 0 ? 0.3 : 1);
      const wet = phys.inWater(w, m.pos, 0.3);
      const lava = BLOCKS[w.get(Math.floor(m.pos[0]), Math.floor(m.pos[1] + 0.3), Math.floor(m.pos[2]))]?.liquid === 'lava';
      if (t.hops) {
        // Slimes only move by hopping.
        m.hopT = (m.hopT ?? R(0.5, 2)) - dt;
        if (m.onGround) {
          const f = Math.max(0, 1 - 10 * dt);
          m.vel[0] *= f; m.vel[2] *= f;
          if (m.hopT <= 0 && (wish[0] || wish[1])) {
            m.hopT = R(0.8, 2.2);
            m.vel[1] = 7;
            m.vel[0] = wish[0] * speed * 1.4; m.vel[2] = wish[1] * speed * 1.4;
          }
        }
      } else {
        const accel = Math.min(1, (m.onGround || wet ? 8 : 1.5) * dt);
        m.vel[0] += (wish[0] * speed * (wet ? 0.6 : 1) - m.vel[0]) * accel;
        m.vel[2] += (wish[1] * speed * (wet ? 0.6 : 1) - m.vel[2]) * accel;
      }
      if (leap) { m.vel[0] = leap[0] * 7.5; m.vel[2] = leap[2] * 7.5; m.vel[1] = 5.5; m.cool = 0.6; }
      m.vel[1] = wet ? Math.min(m.vel[1] + 18 * dt, 2) : Math.max(m.vel[1] - 28 * dt, t.flutters ? -3 : -50);
      const res = phys.step(w, m.pos, m.vel, dt, Math.min(t.h, 1.9), t.w / 2);
      if (res.hitWall && (wish[0] || wish[1])) {
        if (t.climbs) m.vel[1] = 3.2; // spiders walk up walls
        else if (res.onGround && !t.hops) m.vel[1] = 8.4;
      }
      // Fall damage
      if (res.onGround || wet) {
        if (m.airY !== undefined && m.airY !== null && !wet && !t.flutters && !t.climbs) {
          const fell = m.airY - m.pos[1];
          if (fell > 3.4) this.selfHurt(m, Math.floor(fell - 3));
        }
        m.airY = null;
      } else {
        m.airY = m.airY === null || m.airY === undefined ? m.pos[1] : Math.max(m.airY, m.pos[1]);
      }
      m.onGround = res.onGround;
      if (lava) { m.lavaT = (m.lavaT || 0) + dt; if (m.lavaT > 0.5) { m.lavaT = 0; this.selfHurt(m, 4); } flags |= 4; }
      if (m.pos[1] < -10) { this.remove(m.id, false); continue; }
      if (m.hurt > 0) flags |= 1;
      const sp = Math.hypot(m.vel[0], m.vel[2]);
      m.speed = sp;
      if (m.aimYaw !== undefined && (m.type === 'skeleton' || sp < 0.3)) m.yaw = lerpAngle(m.yaw, m.aimYaw, Math.min(1, dt * 10));
      else if (sp > 0.2) m.yaw = lerpAngle(m.yaw, Math.atan2(-m.vel[0], -m.vel[2]), Math.min(1, dt * 8));
      m.flags = flags;
    }

    this.sendT += dt;
    if (this.sendT >= 0.1) {
      this.sendT = 0;
      const snap = [...this.list.values()].map((m) => [
        m.id, T_NAMES.indexOf(m.type), +m.pos[0].toFixed(2), +m.pos[1].toFixed(2), +m.pos[2].toFixed(2),
        +m.yaw.toFixed(2), m.flags | 0, Math.max(0, Math.round(m.hp)),
      ]);
      const key = JSON.stringify(snap);
      if (key !== this.lastSnap) { this.lastSnap = key; g.ctx.send('mobs', { list: snap }); }
    }
  }

  /** Damage from the environment (sun, lava, falling). */
  selfHurt(m, amount) {
    if (m.inv > 0) return;
    m.inv = 0.5;
    m.lastDmg = amount;
    m.hp -= amount;
    m.hurt = 0.25;
    if (m.hp <= 0) this.kill(m, null);
  }

  /** A skeleton fires a real arrow, leading the target and aiming up to allow for gravity. */
  shoot(m, p, d) {
    const from = [m.pos[0], m.pos[1] + 1.5, m.pos[2]];
    const tgt = [p.pos[0], p.pos[1] + 1.1, p.pos[2]];
    const flight = d / ARROW_SPEED;
    const dx = tgt[0] - from[0]; const dz = tgt[2] - from[2];
    const dy = tgt[1] - from[1] + 0.5 * 20 * flight * flight; // gravity drop compensation
    const len = Math.hypot(dx, dy, dz) || 1;
    const spread = 0.05;
    const vel = [dx / len + (Math.random() - 0.5) * spread, dy / len + (Math.random() - 0.5) * spread, dz / len + (Math.random() - 0.5) * spread]
      .map((n) => n * ARROW_SPEED);
    this.g.shootArrow(from, vel, { owner: 'mob', dmg: 2 + Math.floor(Math.random() * 3), cause: 'arrow' });
    // everyone else sees it fly too (only this world host decides what it hits)
    this.g.ctx.send('arrow', { p: from.map((n) => Math.round(n * 100) / 100), v: vel.map((n) => Math.round(n * 100) / 100) });
  }

  canSee(m, p) {
    const eye = [m.pos[0], m.pos[1] + Math.min(1.6, MOB_TYPES[m.type].h * 0.85), m.pos[2]];
    const tgt = [p.pos[0], p.pos[1] + 1.5, p.pos[2]];
    const d = Math.hypot(tgt[0] - eye[0], tgt[1] - eye[1], tgt[2] - eye[2]);
    const hit = phys.raycast(this.g.world, eye, [(tgt[0] - eye[0]) / d, (tgt[1] - eye[1]) / d, (tgt[2] - eye[2]) / d], d);
    return !hit;
  }

  attack(p, amount, dir, cause) {
    const d = [dir[0], 0.5, dir[2]];
    if (p.self) this.g.damage(amount, cause, d, 6);
    else this.g.ctx.send('mobAttack', { target: p.id, amount, dir: d, cause });
  }

  wander(m, dt) {
    m.wanderT = (m.wanderT || 0) - dt;
    if (m.wanderT <= 0) {
      m.wanderT = R(2, 7);
      m.wanderDir = Math.random() < 0.35 ? null : Math.random() * Math.PI * 2;
    }
    return m.wanderDir === null || m.wanderDir === undefined ? [0, 0] : [Math.cos(m.wanderDir) * 0.6, Math.sin(m.wanderDir) * 0.6];
  }

  spawn(type, x, y, z, extra = {}) {
    if (!MOB_TYPES[type]) return;
    const id = Math.floor(Math.random() * 2e9);
    this.list.set(id, { id, type, pos: [x, y, z], vel: [0, 0, 0], yaw: Math.random() * 6.28, hp: MOB_TYPES[type].hp, flags: 0, ...extra });
  }

  trySpawn(players, night, setting) {
    const w = this.g.world;
    let passive = 0; let hostile = 0; const villagers = [];
    for (const m of this.list.values()) {
      if (m.type === 'villager') villagers.push(m);
      else if (MOB_TYPES[m.type].hostile) hostile++; else passive++;
    }
    const p = players[Math.floor(Math.random() * players.length)];
    const ang = Math.random() * Math.PI * 2;
    const dist = R(20, 40);
    const x = Math.floor(p.pos[0] + Math.cos(ang) * dist);
    const z = Math.floor(p.pos[2] + Math.sin(ang) * dist);
    if (w.inBounds(x, 1, z)) {
      const { y, id } = w.surface(x, z);
      const sy = y + 1;
      const [sky, blk] = w.lightAt(x, sy, z);
      if (!night && id === 1 && passive < 14 && Math.random() < 0.5) {
        const type = PASSIVE[Math.floor(Math.random() * PASSIVE.length)];
        const n = 1 + Math.floor(Math.random() * 3);
        for (let i = 0; i < n; i++) this.spawn(type, x + 0.5 + R(-1.5, 1.5), sy + 0.1, z + 0.5 + R(-1.5, 1.5));
      } else if (setting === 'normal' && night && hostile < 10 && blk < 7 && sky >= 0 && !BLOCKS[w.get(x, y, z)].liquid && id !== 8) {
        this.spawnHostile(x + 0.5, sy + 0.1, z + 0.5);
      }
      // Caves: dark air with floor, anywhere below the surface
      if (setting === 'normal' && hostile < 10 && Math.random() < 0.5) {
        for (let tries = 0; tries < 6; tries++) {
          const cy = 4 + Math.floor(Math.random() * Math.max(1, y - 10));
          if (w.get(x, cy, z) === 0 && w.get(x, cy + 1, z) === 0 && w.isSolid(x, cy - 1, z) && !BLOCKS[w.get(x, cy - 1, z)].liquid) {
            const [s2, b2] = w.lightAt(x, cy, z);
            if (s2 < 4 && b2 < 7) { this.spawnHostile(x + 0.5, cy + 0.05, z + 0.5, true); break; }
          }
        }
      }
    }
    // Keep a couple of villagers around each village near a player
    for (const v of w.villages) {
      if (!players.some((pl) => Math.hypot(pl.pos[0] - v.x, pl.pos[2] - v.z) < 60)) continue;
      const here = villagers.filter((m) => Math.hypot(m.pos[0] - v.x, m.pos[2] - v.z) < 30).length;
      if (here < 3) this.spawn('villager', v.x + R(-3, 3), v.y + 0.5, v.z + R(3, 5), { home: v });
    }
  }

  /** Night-time / cave monsters. Spiders (wider than a block) stay on the surface; slimes live in caves. */
  spawnHostile(x, y, z, cave = false) {
    const r = Math.random();
    const type = r < 0.34 ? 'zombie' : r < 0.6 ? 'skeleton' : r < 0.8 ? 'creeper' : cave ? 'slime' : 'spider';
    this.spawn(type, x, y, z);
  }
}

function lerpAngle(a, b, t) {
  let d = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
}
