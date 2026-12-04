// Run from Verity — his parcels, as everyone sees them (the server runs them: server/games/runfromverity/forms.js).
//
// Cardboard parcels like the one he came in, in the office game: his face and "VERITY™ Personal Helper Friend" on
// the label, packing tape over the flaps. They glitch in all over the level and drop onto the carpet; then they
// shake now and then, knocking from the inside, and shuffle along a little. Each browser shakes them its own way:
// nothing here knows which one he's in (only his own browser does: his is ringed in yellow for him, and he looks
// out through its hand hole). Shot, an empty one bursts: flaps flying, packing peanuts everywhere. Opened, an empty
// one has a jack-in-the-box in it: his face on a spring. His bursts open, and out he comes.

import * as M from './engine/maze.js';
import { cellLit } from './engine/world.js';
import { makeVerity } from '../verity/engine/figures.js';

const W = 0.62; const H = 0.56; const TH = 0.008; // its size (as in the office game), and how thick the board is
const PI = Math.PI;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const rand = (a, b) => a + Math.random() * (b - a);

export class ParcelFx {
  constructor(game) {
    const T = this.T = game.T;
    this.g = game;
    this.live = new Map(); // id → parcel
    this.dying = []; // parcels going (bursting, opened, folding away)
    this.pieces = []; // bits of board and packing peanuts
    this.mineId = null;
    const U = game.U;
    const board = game.lib.get('cardboard');
    this.card = cellLit(new T.MeshStandardMaterial({ map: board.map, normalMap: board.normalMap, roughness: 0.9, color: 0xd8c0a0 }), U);
    this.label = cellLit(new T.MeshStandardMaterial({ map: game.lib.parcelLabel(), roughness: 0.75 }), U);
    this.tape = cellLit(new T.MeshStandardMaterial({ color: 0xc8a96a, roughness: 0.35 }), U);
    this.peanut = cellLit(new T.MeshStandardMaterial({ color: 0xf1ede2, roughness: 0.8 }), U);
    this.metal = cellLit(new T.MeshStandardMaterial({ color: 0xa7a9ad, roughness: 0.3, metalness: 0.85 }), U);
    this.ringMat = new T.MeshBasicMaterial({ color: 0xffd23c, transparent: true, opacity: 0.55, depthWrite: false, fog: false });
    this.geo = {
      side: new T.BoxGeometry(W, H, TH),
      bottom: new T.BoxGeometry(W, TH, W),
      label: new T.PlaneGeometry(0.4, 0.27),
      flapA: new T.BoxGeometry(W - 0.01, TH, W / 2 - 0.01),
      flapB: new T.BoxGeometry(W - 0.01, TH, W / 2 - 0.004),
      tape: new T.BoxGeometry(0.05, TH * 1.2, (W / 2 - 0.01) * 0.9),
      peanut: new T.BoxGeometry(0.045, 0.02, 0.025),
      ring: new T.RingGeometry(0.44, 0.52, 40),
      spring: new T.TubeGeometry(new (class Helix extends T.Curve {
        getPoint(t, out = new T.Vector3()) { const a = t * PI * 2 * 9; return out.set(Math.cos(a) * 0.055, t, Math.sin(a) * 0.055); }
      })(), 200, 0.007, 6, false),
    };
  }

  // -------------------------------------------------------------- building
  /** One parcel: four sides, a bottom, his label on two sides, four flaps on hinges (two taped). */
  build(id) {
    const T = this.T; const G = this.geo;
    const root = new T.Group();
    root.userData = { kind: 'parcel', id };
    const body = new T.Group();
    root.add(body);
    const add = (geo, mat, x, y, z, ry = 0, to = body) => {
      const m = new T.Mesh(geo, mat);
      m.position.set(x, y, z); m.rotation.y = ry;
      m.castShadow = true; m.receiveShadow = true;
      to.add(m);
      return m;
    };
    add(G.side, this.card, 0, H / 2, -W / 2 + TH / 2);
    add(G.side, this.card, 0, H / 2, W / 2 - TH / 2);
    add(G.side, this.card, -W / 2 + TH / 2, H / 2, 0, PI / 2);
    add(G.side, this.card, W / 2 - TH / 2, H / 2, 0, PI / 2);
    add(G.bottom, this.card, 0, TH / 2, 0);
    for (const [x, z, ry] of [[0, -W / 2 - 0.001, PI], [W / 2 + 0.001, 0, PI / 2], [0, W / 2 + 0.001, 0]]) {
      const l = new T.Mesh(G.label, this.label);
      l.position.set(x, H * 0.52, z); l.rotation.y = ry;
      body.add(l);
    }
    const flaps = [];
    for (let i = 0; i < 4; i++) {
      const hinge = new T.Group();
      const a = (i * PI) / 2;
      hinge.position.set(Math.sin(a) * (W / 2 - TH), H, Math.cos(a) * (W / 2 - TH));
      hinge.rotation.y = a;
      const geo = i % 2 ? G.flapB : G.flapA;
      const len = i % 2 ? W / 2 - 0.004 : W / 2 - 0.01;
      const flap = add(geo, this.card, 0, 0, -len / 2, 0, hinge);
      flap.castShadow = true;
      if (i % 2 === 0) add(G.tape, this.tape, 0, 0.001, -len * 0.55, 0, hinge);
      body.add(hinge);
      flaps.push({ hinge, order: i % 2 ? 0 : 1, len });
    }
    return {
      root, body, flaps,
      /** f: 0 shut .. 1 wide open (the untaped flaps first). */
      open(f) {
        for (const fl of flaps) fl.hinge.rotation.x = -clamp(f * 2 - fl.order * 0.6, 0, 1) * 2.2;
      },
    };
  }

  // ----------------------------------------------------------- the list
  /** The parcels as the server has them: [{ id, x, z, yaw, mine }]. drop: they're just arriving (glitch in, fall). */
  sync(list, drop = false) {
    const ids = new Set();
    for (const p of list) {
      ids.add(p.id);
      const cur = this.live.get(p.id);
      if (cur) { cur.tx = p.x; cur.tz = p.z; } else this.add(p, drop);
      if (p.mine && (p.vi == null || p.vi === this.g.myI)) this.setMine(p.id); // (yours: not one another of you is in)
    }
    for (const id of [...this.live.keys()]) if (!ids.has(id)) this.gone(id, 'fold');
  }

  /** A tick's positions: [[id, x, z, yaw]] (always all of them). */
  applySnap(pc) {
    this.sync(pc.map(([id, x, z, yaw]) => ({ id, x, z, yaw })), false);
  }

  add(p, drop) {
    const g = this.build(p.id);
    g.root.position.set(p.x, 0, p.z);
    g.root.rotation.y = p.yaw || 0;
    this.g.scene.add(g.root);
    const P = {
      id: p.id, g, x: p.x, z: p.z, tx: p.x, tz: p.z, yaw: p.yaw || 0, mine: false, moving: 0, ring: null, flapsOpen: 0, flutter: 0,
      shake: { next: this.g.time + rand(1.5, 9), t: 0, dur: 0, amp: 0 },
      fall: drop ? { wait: rand(0, 1.3), y: 1.4, v: 0, glitch: 0 } : null,
    };
    if (P.fall) g.root.visible = false;
    this.live.set(p.id, P);
    this.g.interactDirty = true;
    return P;
  }

  setMine(id) {
    if (this.mineId === id) return;
    const old = this.live.get(this.mineId);
    if (old) this.markMine(old, false);
    this.mineId = id;
    const P = this.live.get(id);
    if (P && this.g.role === 'verity') this.markMine(P, true);
  }

  /** His own parcel (his browser only): ringed in yellow, and out of the way of his eyes when he looks out of it. */
  markMine(P, on) {
    P.mine = on;
    P.g.body.traverse((o) => o.layers.set(on ? 1 : 0));
    if (on && !P.ring) {
      P.ring = new this.T.Mesh(this.geo.ring, this.ringMat);
      P.ring.rotation.x = -PI / 2;
      P.ring.position.y = 0.02;
      P.ring.layers.set(1);
      P.g.root.add(P.ring);
    } else if (!on && P.ring) { P.g.root.remove(P.ring); P.ring = null; }
  }

  /** He climbed into one (as someone who saw it, or him): the flaps fly open, it bucks, they slap shut. */
  boxIn(p) {
    const P = this.live.get(p.id) || this.add(p, false);
    P.tx = p.x; P.tz = p.z;
    P.flutter = 1;
    if (p.mine) this.setMine(p.id);
    const A = this.g.audio;
    const at = [P.x, 0.4, P.z];
    if (A && this.g.camDist(at) < 26) { A.boxOpen(at); setTimeout(() => { if (this.g.audio) this.g.audio.boxRattle(at, 0, 4); }, 250); }
  }

  /**
   * A parcel goes. how: 'shot' | 'blasted' | 'crushed' (an empty one bursts), 'opened' (an empty one: the jack-in-
   * the-box), 'him' (his: it bursts and out he comes), 'quiet' (he climbs out), 'fold' | 'expired' | 'replaced'.
   */
  gone(id, how = 'fold') {
    const P = this.live.get(id);
    if (!P) return;
    this.live.delete(id);
    if (this.mineId === id) { this.markMine(P, false); this.mineId = null; }
    this.g.interactDirty = true;
    const A = this.g.audio;
    const at = [P.x, 0.3, P.z];
    const near = this.g.camDist(at);
    const muffle = near < 40 ? this.g.muffle(at) : 0;
    P.how = how;
    P.t = 0;
    P.root = P.g.root;
    if (how === 'shot' || how === 'blasted' || how === 'crushed' || how === 'him') {
      const big = how === 'him' || how === 'blasted';
      this.burst(P, big);
      if (A && near < 30) A.boxBurst(at, muffle, big);
      this.g.scene.remove(P.g.root);
      return;
    }
    if (how === 'opened') {
      P.jack = this.jack(P);
      if (A && near < 30) { A.boxOpen(at); A.jackInBox([P.x, 0.9, P.z]); }
    } else if (how === 'quiet') {
      if (A && near < 26) A.boxOpen(at);
    } else P.delay = how === 'expired' || how === 'replaced' ? rand(0, 0.7) : 0;
    this.dying.push(P);
  }

  /** A parcel blown apart: its sides and flaps fly, packing peanuts everywhere. */
  burst(P, big) {
    const T = this.T; const G = this.geo;
    const k = big ? 1.6 : 1;
    const out = (geo, mat, y) => {
      const m = new T.Mesh(geo, mat);
      const a = Math.random() * PI * 2;
      m.position.set(P.x + Math.cos(a) * 0.15, y, P.z + Math.sin(a) * 0.15);
      m.rotation.set(Math.random() * PI, Math.random() * PI, Math.random() * PI);
      m.castShadow = true;
      this.g.scene.add(m);
      const sp = rand(1.2, 3.2) * k;
      this.pieces.push({ m, v: [Math.cos(a) * sp, rand(1.5, 4) * k, Math.sin(a) * sp], w: [rand(-9, 9), rand(-9, 9), rand(-9, 9)], t: 0, life: rand(2.6, 3.6), floor: 0.015 });
    };
    for (let i = 0; i < 4; i++) out(G.side, this.card, H / 2);
    out(G.flapA, this.card, H); out(G.flapA, this.card, H); out(G.flapB, this.card, H); out(G.flapB, this.card, H);
    for (let i = 0; i < 16; i++) out(G.peanut, this.peanut, rand(0.1, 0.5));
  }

  /** The jack-in-the-box: his face, on a spring. */
  jack(P) {
    const T = this.T;
    const root = new T.Group();
    P.g.root.add(root);
    const spring = new T.Mesh(this.geo.spring, this.metal);
    spring.position.y = 0.04;
    spring.scale.y = 0.01;
    root.add(spring);
    const ball = makeVerity(T);
    ball.root.scale.setScalar(0.5);
    // (cheaper, duller plastic than his: it doesn't flare up in a flashlight at arm's length)
    ball.mat.clearcoat = 0.1; ball.mat.roughness = 0.68; ball.mat.sheen = 0; ball.mat.emissiveIntensity = 0;
    ball.mat.color.setHex(0xb88a0c);
    ball.root.traverse((o) => { if (o.isMesh && o.material && !o.material.userData.cellLit) cellLit(o.material, this.g.Ufig || this.g.U); });
    root.add(ball.root);
    ball.face.uMood.value = 1;
    ball.face.uGrit.value = this.g.fun ? 0 : 0.45; // (🌈 Fun mode: just his smile)
    return { root, spring, ball, blink: rand(0.6, 1.6) };
  }

  // ----------------------------------------------------------- each frame
  update(dt) {
    const g = this.g; const time = g.time;
    const A = g.audio;
    const mine = g.role === 'verity' ? this.mineId : null;
    for (const P of this.live.values()) {
      const root = P.g.root; const body = P.g.body;
      // arriving: a glitch in mid-air, then down onto the carpet
      if (P.fall) {
        const F = P.fall;
        if (F.wait > 0) { F.wait -= dt; continue; }
        root.visible = F.glitch > 0.25 || Math.random() < 0.5;
        F.glitch += dt;
        F.v -= 9.8 * dt;
        F.y += F.v * dt;
        if (F.y <= 0) {
          F.y = 0;
          P.fall = null;
          root.visible = true;
          const at = [P.x, 0.2, P.z];
          if (A && g.camDist(at) < 22) A.parcelThud(at, g.muffle(at));
          P.flutter = 0.6;
        }
        root.position.set(P.x, F.y, P.z);
        continue;
      }
      // where it is (his own: where he is)
      if (P.id === mine && g.p) { P.tx = g.p.pos[0]; P.tz = g.p.pos[2]; }
      const px = P.x; const pz = P.z;
      if (Math.hypot(P.tx - P.x, P.tz - P.z) > 3) { P.x = P.tx; P.z = P.tz; } else {
        const k = 1 - Math.exp(-12 * dt);
        P.x += (P.tx - P.x) * k; P.z += (P.tz - P.z) * k;
      }
      const sp = Math.hypot(P.x - px, P.z - pz) / Math.max(dt, 1e-3);
      P.moving += (clamp(sp / 0.6, 0, 1) - P.moving) * Math.min(1, dt * 8);
      root.position.set(P.x, 0, P.z);
      // shaking now and then, as if something's in there (knocking, the flaps lifting)
      const S = P.shake;
      if (S.dur === 0 && time >= S.next) {
        S.dur = rand(0.5, 1.4); S.t = 0; S.amp = rand(0.5, 1.1);
        S.next = time + S.dur + rand(3, 11);
        const at = [P.x, 0.3, P.z];
        if (A && P.id !== mine && g.camDist(at) < 14) A.boxRattle(at, g.muffle(at), 2 + Math.floor(Math.random() * 3));
      }
      let rz = 0; let rx = 0; let y = 0; let lift = 0;
      if (S.dur > 0) {
        S.t += dt;
        const e = Math.sin(PI * clamp(S.t / S.dur, 0, 1)) * S.amp;
        rz = Math.sin(S.t * 34) * 0.06 * e; rx = Math.sin(S.t * 27 + 1) * 0.05 * e;
        y = Math.abs(Math.sin(S.t * 21)) * 0.025 * e;
        lift = Math.abs(Math.sin(S.t * 30)) * 0.12 * e;
        if (S.t >= S.dur) S.dur = 0;
      }
      // shuffling along: it waddles
      rz += Math.sin(time * 13) * 0.07 * P.moving;
      y += Math.abs(Math.sin(time * 13)) * 0.03 * P.moving;
      // something just climbed in (or it just landed): the flaps flap
      P.flutter = Math.max(0, P.flutter - dt * 1.4);
      const fl = P.flutter > 0 ? Math.sin(P.flutter * 9) * 0.5 * P.flutter + 0.25 * P.flutter : 0;
      body.rotation.set(rx + (P.flutter > 0 ? (Math.random() - 0.5) * 0.08 * P.flutter : 0), 0, rz);
      body.position.y = y;
      for (let i = 0; i < 4; i++) P.g.flaps[i].hinge.rotation.x = -Math.max(lift * (0.5 + 0.5 * Math.sin(time * 40 + i)), fl * 1.8);
    }
    // going
    for (const P of this.dying) {
      if (P.delay > 0) { P.delay -= dt; continue; }
      P.t += dt;
      const t = P.t;
      const body = P.g.body;
      if (P.how === 'opened') {
        // the flaps fold back, and up it comes: his face, on a spring, wobbling
        P.g.open(clamp(t / 0.35, 0, 1));
        const J = P.jack;
        const up = t < 3 ? 0.62 * (1 - Math.exp(-7 * t) * Math.cos(15 * t)) : 0.62 * Math.max(0, 1 - (t - 3) / 0.6);
        J.spring.scale.y = Math.max(0.01, up);
        J.spring.rotation.z = Math.sin(t * 5) * 0.22 * Math.exp(-t * 0.6);
        const sway = J.spring.rotation.z;
        const by = 0.04 + Math.cos(sway) * up + 0.125;
        J.ball.place(-Math.sin(sway) * up, by, 0, 0, 0);
        // looking up at you
        const cam = this.g.camera.position;
        const pitch = clamp(Math.atan2(cam.y - by, Math.hypot(cam.x - P.x, cam.z - P.z)), -0.3, 1.1);
        J.ball.root.rotation.set(pitch, Math.atan2(-(cam.x - P.x), -(cam.z - P.z)) - P.g.root.rotation.y, sway);
        J.blink -= dt;
        J.ball.face.uBlink.value = J.blink < 0.12 && J.blink > 0 ? 1 : 0;
        if (J.blink < 0) J.blink = rand(1.2, 2.6);
        J.ball.update(dt, 0, 0, 'ground');
        if (t > 3.4) body.scale.y = Math.max(0.05, 1 - (t - 3.4) / 0.5);
        if (t > 4.2) P.dead = true;
      } else {
        // folding away (or he's just climbed out): flaps open, then it sags flat and goes
        P.g.open(clamp(t / 0.3, 0, 1));
        if (t > 0.35) body.scale.y = Math.max(0.04, 1 - (t - 0.35) / 0.45);
        if (t > 1.3) P.dead = true;
      }
      if (P.dead) {
        this.g.scene.remove(P.g.root);
        if (P.jack) { P.jack.ball.dispose(); }
      }
    }
    this.dying = this.dying.filter((P) => !P.dead);
    // flying bits
    for (const b of this.pieces) {
      b.t += dt;
      const m = b.m;
      if (!b.rest) {
        b.v[1] -= 9.8 * dt;
        m.position.x += b.v[0] * dt; m.position.y += b.v[1] * dt; m.position.z += b.v[2] * dt;
        m.rotation.x += b.w[0] * dt; m.rotation.y += b.w[1] * dt; m.rotation.z += b.w[2] * dt;
        if (m.position.y > this.g.ceil - 0.1) { m.position.y = this.g.ceil - 0.1; b.v[1] = -Math.abs(b.v[1]) * 0.3; }
        if (m.position.y <= b.floor) {
          m.position.y = b.floor;
          if (Math.abs(b.v[1]) < 1) { b.rest = true; m.rotation.x = Math.round(m.rotation.x / PI) * PI; m.rotation.z = Math.round(m.rotation.z / PI) * PI; } else { b.v[1] = Math.abs(b.v[1]) * 0.3; b.v[0] *= 0.5; b.v[2] *= 0.5; b.w = b.w.map((w) => w * 0.5); }
        }
        // (not through the walls)
        if (M.blocked(this.g.map, m.position.x, m.position.z, 0.02, null)) { b.v[0] *= -0.4; b.v[2] *= -0.4; m.position.x += b.v[0] * dt * 2; m.position.z += b.v[2] * dt * 2; }
      }
      if (b.t > b.life - 0.5) m.scale.setScalar(Math.max(0.01, (b.life - b.t) / 0.5));
      if (b.t >= b.life) { this.g.scene.remove(m); b.dead = true; }
    }
    this.pieces = this.pieces.filter((b) => !b.dead);
  }

  // -------------------------------------------------------------- queries
  /** For E: what a hider can open. */
  targets() { return [...this.live.values()].filter((P) => !P.fall).map((P) => P.g.root); }

  /** The nearest one within r of (x, z) (and in sight of it), or null. */
  nearest(x, z, r) {
    let best = null; let bd = r;
    for (const P of this.live.values()) {
      if (P.fall) continue;
      const d = Math.hypot(P.x - x, P.z - z);
      if (d < bd && M.los(this.g.map, [x, z], [P.x, P.z], null)) { bd = d; best = P; }
    }
    return best;
  }

  /** The one he could climb into from where he is (as the server works it out: forms.js parcelFor). */
  climbable(x, z, yaw, big, reach) {
    const fx = -Math.sin(yaw); const fz = -Math.cos(yaw);
    return this.nearest(x + fx * (big ? 0.8 : 0), z + fz * (big ? 0.8 : 0), reach + (big ? 0.8 : 0));
  }

  /** Where a bullet stops on one (a hider's own shots, drawn before the server says). */
  hit(eye, dir, far, raySegment) {
    let best = null;
    for (const P of this.live.values()) {
      if (P.fall) continue;
      const c = raySegment(eye, dir, far, [P.x, 0.04, P.z], [P.x, H - 0.06, P.z]);
      if (c.d <= W / 2 + 0.03 && (best == null || c.t < best)) best = c.t;
    }
    return best;
  }

  /** Bumping into them (not one you're already standing in: you can always walk out of that). */
  rects(x, z, rad) {
    const out = [];
    for (const P of this.live.values()) {
      if (P.fall || P.id === this.mineId) continue;
      const r = [P.x - W / 2, P.z - W / 2, P.x + W / 2, P.z + W / 2];
      if (x + rad > r[0] && x - rad < r[2] && z + rad > r[1] && z - rad < r[3]) continue;
      out.push(r);
    }
    return out;
  }

  get size() { return this.live.size; }

  dispose() {
    for (const P of this.live.values()) { this.g.scene.remove(P.g.root); }
    for (const P of this.dying) { this.g.scene.remove(P.g.root); if (P.jack) P.jack.ball.dispose(); }
    for (const b of this.pieces) this.g.scene.remove(b.m);
    Object.values(this.geo).forEach((x) => x.dispose());
    [this.card, this.label, this.tape, this.peanut, this.metal, this.ringMat].forEach((m) => m.dispose());
  }
}
