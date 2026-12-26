// Run from Verity — grenades in the browser (Part 2 of the secondaries, 2026-12-26; mixed into the game class: `this`
// is the game). The server throws, bounces and sets them off (server/games/runfromverity/secondary.js); here they're
// drawn: the arc while you hold the secondary key (the same flight the server works out: engine/guns.js nadeFlight),
// one in your hand, the grenade flying and bouncing, the frag's blast, and the smoke cloud hanging for its 11 s.

import * as M from './engine/maze.js';
import { NADES, nadeFlight } from './engine/guns.js';
import { nadeWith } from './engine/tree.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lookDir = (yaw, pitch = 0) => [-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)];

export const NadeFxMixin = {
  nadeFxInit() {
    this.nadeFx = new Map(); // in the air or lying there: id → { p, g, spin }
    this.smokeFx = new Map(); // clouds: id → { c, puffs: [sprite…] }
    this.nadeAim = false; // holding the key: the arc showing
  },

  /**
   * A grenade's look: a frag's olive egg with a lever and pin, a smoke's grey can with a band. Pooled by kind (dropNade
   * puts one back), and every geometry and material made once and shared, so a throw builds nothing.
   */
  makeNade(kind) {
    const pool = ((this.nadePool ||= {})[kind] ||= []);
    if (pool.length) { const g = pool.pop(); g.rotation.set(0, 0, 0); g.visible = true; return g; }
    const T = this.T; const g = new T.Group(); g.userData.kind = kind;
    if (!this.nadeGeos) {
      this.nadeGeos = {
        egg: new T.SphereGeometry(0.045, 14, 10), rib: new T.TorusGeometry(0.046, 0.004, 5, 16), fragTop: new T.CylinderGeometry(0.016, 0.02, 0.03, 10),
        fragLever: new T.BoxGeometry(0.012, 0.08, 0.006), pin: new T.TorusGeometry(0.013, 0.002, 5, 12),
        can: new T.CylinderGeometry(0.032, 0.032, 0.12, 14), band: new T.CylinderGeometry(0.0325, 0.0325, 0.025, 14), canTop: new T.CylinderGeometry(0.014, 0.018, 0.02, 10), canLever: new T.BoxGeometry(0.01, 0.09, 0.006),
      };
    }
    const Q = this.nadeGeos;
    if (!this.nadeMats) {
      this.nadeMats = {
        olive: new T.MeshStandardMaterial({ color: 0x4b5a2e, roughness: 0.6, metalness: 0.2 }),
        grey: new T.MeshStandardMaterial({ color: 0x8a8f94, roughness: 0.5, metalness: 0.4 }),
        steel: new T.MeshStandardMaterial({ color: 0xb8bcc0, roughness: 0.3, metalness: 0.9 }),
        band: new T.MeshStandardMaterial({ color: 0xd8d8d8, roughness: 0.6 }),
      };
    }
    const N = this.nadeMats;
    if (kind === 'frag') {
      const body = new T.Mesh(Q.egg, N.olive); body.scale.set(1, 1.25, 1); g.add(body);
      for (let k = 0; k < 4; k++) { const ring = new T.Mesh(Q.rib, N.olive); ring.rotation.x = Math.PI / 2; ring.position.y = -0.03 + k * 0.02; g.add(ring); }
      const top = new T.Mesh(Q.fragTop, N.steel); top.position.y = 0.065; g.add(top);
      const lever = new T.Mesh(Q.fragLever, N.steel); lever.position.set(0.026, 0.03, 0); lever.rotation.z = -0.25; g.add(lever);
      const pin = new T.Mesh(Q.pin, N.steel); pin.position.set(-0.022, 0.07, 0); pin.rotation.y = Math.PI / 2; g.add(pin);
    } else {
      const body = new T.Mesh(Q.can, N.grey); g.add(body);
      const band = new T.Mesh(Q.band, N.band); band.position.y = 0.02; g.add(band);
      const top = new T.Mesh(Q.canTop, N.steel); top.position.y = 0.07; g.add(top);
      const lever = new T.Mesh(Q.canLever, N.steel); lever.position.set(0.035, 0.02, 0); g.add(lever);
    }
    g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    return g;
  },

  /** A grenade gone (off, or cleared): out of the scene and back in its pool. */
  dropNade(id) {
    const fx = this.nadeFx.get(id);
    if (!fx) return;
    this.scene.remove(fx.g); this.nadeFx.delete(id);
    const pool = ((this.nadePool ||= {})[fx.g.userData.kind] ||= []);
    if (pool.length < 6) pool.push(fx.g);
  },

  /** The secondary key with grenades: held, the arc; let go, thrown (the server says if it went). */
  nadeKey(down) {
    const S = this.mine && this.mine.sec;
    if (!S || !S.nade) return;
    if (down) {
      if (!(S.n > 0)) { this.message(`${NADES[S.nade].icon} No grenades left this round.`, 1600); return; }
      if (this.mine.obj) return;
      this.nadeAim = true; this.ads = false;
      return;
    }
    if (!this.nadeAim) return;
    this.nadeAim = false;
    if (!(S.n > 0) || this.status !== 'alive') return;
    if ((S.cd || 0) > this.ctx.serverNow()) return;
    this.ctx.send('nade', { d: lookDir(this.viewYaw, this.viewPitch) });
    this.nadeThrowT = 0.4; // (your arm comes over: updateNadeAim)
  },

  /** Thrown (or, joining late, already lying there). */
  onNade(p) {
    if (!this.scene || this.nadeFx.has(p.id)) return;
    const g = this.makeNade(p.kind);
    this.scene.add(g);
    if (!p.pts) p.pts = [[p.x, 0.05, p.z, 0]];
    this.nadeFx.set(p.id, { p, g, spin: (Math.random() - 0.5) * 16 });
    const r = p.by === this.ctx.me ? null : this.remotes.get(p.by);
    if (r && r.fig.throwIt) r.fig.throwIt(); // (their arm comes over: engine/figures.js)
    if (this.audio && this.audio.nadeThrow) { const at = p.from || [p.x, 1, p.z]; this.audio.nadeThrow(p.by === this.ctx.me ? null : at, p.by === this.ctx.me ? 0 : this.muffle(at)); }
  },

  /** A frag went off: the TNT's flash and smoke, no walls down. */
  onNadeBoom(p) {
    this.dropNade(p.id);
    this.onTntBoom({ id: p.id, by: p.by, x: p.x, z: p.z, walls: null, verity: 0 });
    if (p.by === this.ctx.me && p.verity) this.message(`💣 Caught him in the blast! (${p.verity} damage)`, 1800, 'good');
  },

  /** A smoke grenade went off: a cloud of big grey puffs, rolling out then hanging there. */
  onSmoke(c) {
    this.dropNade(c.id);
    if (!this.scene || this.smokeFx.has(c.id)) return;
    const T = this.T;
    if (!this.smokeMat) this.smokeMat = new T.SpriteMaterial({ map: this.lib.dot(), color: 0x9a9ea3, transparent: true, opacity: 0.85, depthWrite: false });
    const puffs = [];
    const spare = (this.smokePool ||= []); // (each cloud's puffs come from here and go back: one material per puff, made once)
    for (let i = 0; i < 34; i++) {
      const s = spare.pop() || new T.Sprite(this.smokeMat.clone());
      const a = Math.random() * Math.PI * 2; const r = Math.sqrt(Math.random()) * c.r * 0.85;
      s.userData = { x: c.x + Math.cos(a) * r, z: c.z + Math.sin(a) * r, y: 0.3 + Math.random() * 2.2, size: 1.6 + Math.random() * 1.6, drift: (Math.random() - 0.5) * 0.3 };
      s.position.set(c.x, 0.3, c.z);
      s.scale.setScalar(0.3);
      this.scene.add(s);
      puffs.push(s);
    }
    this.smokeFx.set(c.id, { c, puffs });
    if (this.audio && this.audio.smokeHiss) this.audio.smokeHiss([c.x, 0.5, c.z], this.muffle([c.x, 0.5, c.z]));
  },

  onSmokeGone(p) {
    const fx = this.smokeFx.get(p.id);
    if (!fx) return;
    for (const s of fx.puffs) { this.scene.remove(s); if (this.smokePool.length < 102) this.smokePool.push(s); else s.material.dispose(); }
    this.smokeFx.delete(p.id);
  },

  /** Everything at a floor change, or the round's end. */
  nadeClear() {
    for (const id of [...this.nadeFx.keys()]) this.dropNade(id);
    for (const id of [...this.smokeFx.keys()]) this.onSmokeGone({ id });
    this.nadeAim = false;
    if (this.nadeArc) { this.nadeArc.visible = false; this.nadeRing.visible = false; }
  },

  /** Every frame: grenades flying, smoke rolling out and thinning, the arc and the one in your hand. */
  updateNades(dt) {
    if (!this.nadeFx) return;
    const now = this.ctx.serverNow();
    for (const fx of [...this.nadeFx.values()]) {
      const { p, g } = fx;
      const t = clamp((now - p.t0) / 1000, 0, 99);
      const pts = p.pts;
      let k = 0;
      while (k < pts.length - 2 && pts[k + 1][3] < t) k++;
      const a = pts[k]; const b = pts[Math.min(k + 1, pts.length - 1)];
      const u = b[3] > a[3] ? clamp((t - a[3]) / (b[3] - a[3]), 0, 1) : 1;
      g.position.set(a[0] + (b[0] - a[0]) * u, Math.max(0.04, a[1] + (b[1] - a[1]) * u), a[2] + (b[2] - a[2]) * u);
      if (now < p.land) { g.rotation.z += dt * fx.spin; g.rotation.x += dt * fx.spin * 0.6; } else if (p.kind === 'smoke') g.rotation.set(Math.PI / 2, 0, 0);
      if (now > p.at + 1500) this.dropNade(p.id);
    }
    for (const fx of this.smokeFx.values()) {
      const { c } = fx;
      const age = (now - c.at) / 1000; const left = (c.until - now) / 1000;
      const grow = clamp(age / 1.4, 0, 1); const fade = clamp(left / 2.5, 0, 1);
      for (const s of fx.puffs) {
        const d = s.userData;
        s.position.set(c.x + (d.x - c.x) * grow + d.drift * age, d.y * (0.4 + 0.6 * grow) + age * 0.02, c.z + (d.z - c.z) * grow);
        s.scale.setScalar(d.size * (0.3 + 0.7 * grow) * (1 + age * 0.015));
        s.material.opacity = 0.85 * fade;
      }
    }
    this.updateNadeAim(dt);
  },

  /** Held: the arc where it'd go (dots) and a ring where it lands; the grenade in your left hand; let go, it swings over. */
  updateNadeAim(dt) {
    const T = this.T;
    const S = this.mine && this.mine.sec;
    const on = Boolean(this.nadeAim && S && S.nade && this.status === 'alive' && this.role === 'hider');
    if (!on) this.nadeAim = false;
    if (!this.nadeArc && on) {
      const geo = new T.BufferGeometry(); geo.setAttribute('position', new T.Float32BufferAttribute(new Float32Array(3 * 120), 3));
      this.nadeArc = new T.Points(geo, new T.PointsMaterial({ color: 0xffe27a, size: 0.06, transparent: true, opacity: 0.85, depthWrite: false }));
      this.nadeArc.frustumCulled = false;
      this.nadeRing = new T.Mesh(new T.RingGeometry(0.85, 1, 32), new T.MeshBasicMaterial({ color: 0xffe27a, transparent: true, opacity: 0.45, side: T.DoubleSide, depthWrite: false }));
      this.nadeRing.rotation.x = -Math.PI / 2;
      this.scene.add(this.nadeArc, this.nadeRing);
    }
    if (this.nadeArc) { this.nadeArc.visible = on; this.nadeRing.visible = on; }
    if (on) {
      const def = nadeWith(NADES[S.nade], this.myFxNow ? this.myFxNow() : null);
      const dir = lookDir(this.viewYaw, this.viewPitch);
      const eye = [this.p.pos[0] + dir[0] * 0.3, (this.p.crouch ? M.CROUCH_EYE : M.EYE) - 0.25, this.p.pos[2] + dir[2] * 0.3];
      const rects = [...this.blocks.values()].map((b) => M.blockRect(b.c, b.r));
      const fl = nadeFlight((x, z) => M.blocked(this.map, x, z, 0.06, rects), M.CEIL, eye, dir, def, this.map.W, this.map.D);
      const arr = this.nadeArc.geometry.attributes.position.array;
      const n = Math.min(120, fl.pts.length);
      for (let i = 0; i < 120; i++) { const q = fl.pts[Math.min(i, n - 1)]; arr[i * 3] = q[0]; arr[i * 3 + 1] = q[1]; arr[i * 3 + 2] = q[2]; }
      this.nadeArc.geometry.attributes.position.needsUpdate = true;
      this.nadeArc.geometry.setDrawRange(0, n);
      this.nadeRing.position.set(fl.x, 0.04, fl.z);
      this.nadeRing.scale.setScalar(def.radius);
      this.nadeRing.material.color.setHex(S.nade === 'frag' ? 0xff7a4a : 0xcfd6dd);
    }
    const show = on || (this.nadeThrowT || 0) > 0;
    if (show && !this.nadeHand && this.camera) { this.nadeHand = new T.Group(); this.camera.add(this.nadeHand); }
    if (this.nadeHand) {
      const kind = S && S.nade;
      if (this.nadeHandKind !== kind) { for (const c of [...this.nadeHand.children]) this.nadeHand.remove(c); if (kind) this.nadeHand.add(this.makeNade(kind)); this.nadeHandKind = kind; }
      this.nadeThrowT = Math.max(0, (this.nadeThrowT || 0) - dt);
      const k = this.nadeThrowT > 0 ? 1 - this.nadeThrowT / 0.4 : 0;
      this.nadeHand.visible = show && this.status === 'alive' && k <= 0.55;
      this.nadeHand.position.set(-0.17 + k * 0.1, -0.16 + Math.sin(k * Math.PI) * 0.2, -0.32 - k * 0.3);
      this.nadeHand.rotation.set(-k * 2, 0, 0.2);
    }
  },
};
