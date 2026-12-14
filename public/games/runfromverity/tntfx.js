// Run from Verity — dynamite, in the browser (mixed into the game class: `this` is the game). The server runs it
// (server/games/runfromverity/index.js: throwTnt, tntFlight, tntBoom); here it's drawn: the stick flying the way the
// server worked out, bouncing, lying there with its fuse fizzing, then the blast (the flash, the shake, the walls
// coming down in pieces, a scorch mark), and being knocked silly by one.

import * as M from './engine/maze.js';
import { makeTnt } from './engine/figures.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export const TntFxMixin = {
  tntInit() {
    this.tntFx = new Map(); // id → { p (from the server), g (its mesh), fizzAt }
    this.rocketFx = new Map(); // the rocket launcher's, in the air: id → { p, g, t0, from, smokeAt }
    this.dazedUntil = 0;
  },

  /** Thrown (or, joining late, already lying there fizzing). */
  onTnt(p) {
    if (!this.scene || !this.U || this.tntFx.has(p.id)) return;
    const g = makeTnt(this.T, this.U);
    g.scale.setScalar(1.15);
    this.scene.add(g);
    if (!p.pts) p.pts = [[p.x, 0.05, p.z, 0]];
    this.tntFx.set(p.id, { p, g, fizzAt: 0, spin: (Math.random() - 0.5) * 18 });
    if (p.by === this.ctx.me && this.audio) this.audio.pickup('blocks');
  },

  /** It went off. */
  onTntBoom(p) {
    const fx = this.tntFx.get(p.id);
    if (fx) { this.scene.remove(fx.g); this.tntFx.delete(p.id); }
    const at = [p.x, 0.5, p.z];
    const d = this.camDist(at);
    const seen = this.muffle(at) === 0;
    if (this.audio) this.audio.boom([p.x, 0.8, p.z], this.muffle(at));
    // the flash and the shake: worse the closer you are, and if you can see it
    this.flash = Math.max(this.flash, seen ? Math.max(0.2, 0.9 - d / 18) : Math.max(0, 0.25 - d / 30));
    this.shake = Math.max(this.shake, Math.max(0.1, 1.2 - d / 12));
    this.flashPoint.position.set(p.x, 1.2, p.z);
    this.flashPoint.intensity = 70;
    this.addSparks([p.x, 0.4, p.z], 46, this.sparkMat);
    if (this.fun) this.funConfetti([p.x, 0.6, p.z], 60, 2.2); // (🌈 Fun mode: a firework, bright and puffy)
    for (let k = 0; k < 9; k++) {
      const a = Math.random() * Math.PI * 2; const r = Math.random() * 1.6;
      const puff = new this.T.Sprite(this.dustMat.clone());
      puff.position.set(p.x + Math.cos(a) * r, 0.3 + Math.random() * 1.4, p.z + Math.sin(a) * r);
      puff.scale.setScalar(0.5);
      this.scene.add(puff);
      this.fx.push({ m: puff, life: 1.8 + Math.random(), t: 0, kind: 'puff', big: true });
    }
    // the walls it took: in pieces (and the level's walls rebuilt without them), and a scorch mark
    const w = p.walls || {};
    const n = (w.h || []).length + (w.v || []).length + (w.p || []).length;
    if (this.orbital) { this.orbital.shatter(w, p.x, p.z, 0.75); this.orbital.scorch(p.x, p.z, 1.3); }
    if (n) { M.breakWalls(this.map, w); this.brokenN = (this.brokenN || 0) + n; this.wallsDirty = true; }
    if (p.verity && this.role === 'verity') { this.red = Math.max(this.red, 0.7); this.glitch = Math.max(this.glitch, 0.6); }
    if (p.by === this.ctx.me && p.verity) this.message(`🧨 Caught him in it! (${p.verity} damage)`, 1800, 'good');
  },

  /** Knocked silly by one: you can't move or shoot for a moment, and your ears ring. */
  onDazed(p) {
    this.dazedUntil = p.until;
    const secs = Math.max(0.5, (p.until - this.ctx.serverNow()) / 1000);
    this.glitch = Math.max(this.glitch, 0.5 + p.k * 0.5);
    this.red = Math.max(this.red, 0.2 + p.k * 0.3);
    this.shake = Math.max(this.shake, 1);
    this.ads = false;
    this.releaseBreaker();
    if (this.audio) this.audio.ringing(secs);
    this.message('Knocked silly by the blast…', Math.round(secs * 1000), 'bad');
  },

  // ------------------------------------------------------------ the rocket launcher (server: ./rpg.js)
  /** A rocket left someone's launcher: it flies the way the server says, a flame and smoke behind it. */
  onRocket(p) {
    if (!this.scene || !this.T) return;
    const T = this.T; const me = this.ctx.me;
    const r = p.by === me ? null : this.remotes.get(p.by);
    const from = p.by === me && this.gunView ? this.worldOf(this.gunView.rifle.muzzle) : r ? this.worldOf(r.fig.rifle.muzzle) : p.from;
    if (p.by !== me) {
      // (someone else's: the bang, the flash, their launcher's empty)
      this.muzzleFlash(from, false, 'rpg');
      if (r) r.fig.shot();
      if (this.audio) this.audio.gunshot(from, this.muffle(from), 'rpg');
    }
    if (!this.rocketMats) {
      this.rocketMats = {
        body: new T.MeshStandardMaterial({ color: 0x4e5638, roughness: 0.6 }),
        tip: new T.MeshStandardMaterial({ color: 0x9ea3a8, roughness: 0.3, metalness: 0.8 }),
        flame: new T.MeshBasicMaterial({ color: new T.Color(4, 2.2, 0.6) }),
      };
    }
    const g = new T.Group();
    const body = new T.Mesh(new T.CylinderGeometry(0.045, 0.045, 0.34, 12), this.rocketMats.body); body.rotation.x = -Math.PI / 2; g.add(body);
    const tip = new T.Mesh(new T.ConeGeometry(0.045, 0.14, 12), this.rocketMats.tip); tip.rotation.x = -Math.PI / 2; tip.position.z = -0.24; g.add(tip);
    const flame = new T.Mesh(new T.ConeGeometry(0.04, 0.22, 10), this.rocketMats.flame); flame.rotation.x = Math.PI / 2; flame.position.z = 0.28; g.add(flame);
    g.position.set(from[0], from[1], from[2]);
    g.lookAt(from[0] + p.dir[0], from[1] + p.dir[1], from[2] + p.dir[2]);
    g.rotateY(Math.PI); // (built facing −z: lookAt turns +z to it)
    this.scene.add(g);
    if (p.sk) { // (the Wrapped Present launcher's: its rocket's wrapped too, and it sparkles: skinfx.js)
      if (!this.rocketMats.wrapped) Object.assign(this.rocketMats, { wrapped: new T.MeshStandardMaterial({ color: 0xc41626, roughness: 0.4, emissive: 0x2a0306 }), ribbon: new T.MeshStandardMaterial({ color: 0xffc53d, roughness: 0.3, metalness: 0.5, emissive: 0x2a1c02 }) });
      body.material = this.rocketMats.wrapped; tip.material = this.rocketMats.ribbon;
    }
    this.rocketFx.set(p.id, { p, g, flame, t0: this.time, from, smokeAt: 0, holiday: Boolean(p.sk) });
  },

  /** Where it went off: the TNT's blast (flash, shake, sparks, smoke, a scorch), and the walls right by it in pieces. */
  onRocketBoom(p) {
    const fx = this.rocketFx.get(p.id);
    if (fx) { this.scene.remove(fx.g); fx.g.traverse((o) => { if (o.geometry) o.geometry.dispose(); }); this.rocketFx.delete(p.id); }
    this.onTntBoom({ id: p.id, by: p.by, x: p.x, z: p.z, walls: p.walls, verity: 0 });
    if (fx && fx.holiday) this.confettiBlast(p.x, p.y, p.z); // (a wrapped present going off)
    if (p.y > 0.6) this.addSparks([p.x, p.y, p.z], 30, this.sparkMat); // (in the air: on him)
    if (p.by === this.ctx.me && p.verity) this.message(p.head ? "🚀 Right in the face! He's down." : `🚀 Blew him apart! (${p.verity} damage)`, 2000, 'good');
  },

  /** Your launcher's kick: shoved back (the server moves you: the same as his swat's flying back, no stun). */
  onRecoil(p) {
    this.tpSeq = p.s;
    this.knock = { from: p.from, to: p.to, at: this.ctx.serverNow(), ms: p.ms };
    this.shake = Math.max(this.shake, 1.1);
  },

  /** Someone's punch (yours too: the server says if it landed). */
  onMelee(p) {
    const me = this.ctx.me;
    const at = [p.x, 1.2, p.z];
    if (this.audio) this.audio.punch(p.by === me ? null : at, Boolean(p.hit), p.by === me ? 0 : this.muffle(at));
    if (p.by === me && p.hit) { this.shake = Math.max(this.shake, 0.35); this.message('👊 Got him!', 900, 'good'); }
  },

  /** Every frame: the rockets in the air. */
  updateRockets(dt) {
    for (const fx of this.rocketFx.values()) {
      const { p, g } = fx;
      const t = this.time - fx.t0;
      const d = Math.min(p.far, p.speed * t);
      g.position.set(fx.from[0] + p.dir[0] * d, fx.from[1] + p.dir[1] * d, fx.from[2] + p.dir[2] * d);
      fx.flame.scale.setScalar(0.8 + Math.random() * 0.5);
      if (fx.holiday) this.rocketSparkle(fx, g.position, p.dir, dt);
      fx.smokeAt -= dt;
      if (fx.smokeAt <= 0) {
        fx.smokeAt = 0.03;
        const puff = new this.T.Sprite(this.dustMat.clone());
        puff.position.copy(g.position);
        puff.scale.setScalar(0.15);
        this.scene.add(puff);
        this.fx.push({ m: puff, life: 0.9, t: 0, kind: 'puff' });
      }
      if (t > p.far / p.speed + 1) { this.scene.remove(g); this.rocketFx.delete(p.id); } // (it went off and we missed it)
    }
  },

  /** Every frame: sticks flying the way they went, then lying there fizzing. */
  updateTnt(dt) {
    if (this.rocketFx.size) this.updateRockets(dt);
    if (!this.tntFx.size) return;
    const now = this.ctx.serverNow();
    for (const fx of this.tntFx.values()) {
      const { p, g } = fx;
      const t = clamp((now - (p.land - (p.pts[p.pts.length - 1][3] * 1000))) / 1000, 0, 99);
      const pts = p.pts;
      let k = 0;
      while (k < pts.length - 2 && pts[k + 1][3] < t) k++;
      const a = pts[k]; const b = pts[Math.min(k + 1, pts.length - 1)];
      const u = b[3] > a[3] ? clamp((t - a[3]) / (b[3] - a[3]), 0, 1) : 1;
      g.position.set(a[0] + (b[0] - a[0]) * u, Math.max(0, a[1] + (b[1] - a[1]) * u - 0.05), a[2] + (b[2] - a[2]) * u);
      const flying = now < p.land;
      if (flying) { g.rotation.z += dt * fx.spin; g.rotation.y += dt * fx.spin * 0.4; } else { g.rotation.z = 0; g.rotation.x = 0; }
      // the fuse: sparks, and a fizz
      fx.fizzAt -= dt;
      if (fx.fizzAt <= 0) {
        fx.fizzAt = 0.07;
        const tip = g.userData.fuse;
        const w = tip ? tip.getWorldPosition(this.tmpFuse || (this.tmpFuse = new this.T.Vector3())) : g.position;
        this.addSparks([w.x, w.y, w.z], 2, this.sparkMat);
        if (this.audio && this.camDist([w.x, w.y, w.z]) < 14 && Math.random() < 0.6) this.audio.fizz([w.x, w.y, w.z]);
      }
      if (now > p.at + 1500) { this.scene.remove(g); this.tntFx.delete(p.id); } // (it went off and we missed it)
    }
  },
};
