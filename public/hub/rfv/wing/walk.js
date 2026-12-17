import * as T from '/vendor/three/three.module.js';
import * as E from '../../../games/runfromverity/engine/parkour.js';
import { Practice, openPractice, courseMats } from '../../../games/runfromverity/parkour/client.js';

const r2 = (v) => Math.round(v * 100) / 100;

class Walk extends Practice {
  buildScene() {
    const { stage, group } = this.opts.embed;
    this.renderer = { render() {}, setSize() {}, dispose() {}, forceContextLoss() {} };
    this.scene = group;
    this.camera = stage.engine.camera;
    stage.engine.scene.add(this.camera);
    this.sun = new T.Object3D();
    this.sun.target = new T.Object3D();
    if (this.touch) { this.noRim = true; this.behind = 6; this.ahead = 26; }
    this.buildProps();
    this.fist.visible = false;
    this.third = false;
    this.rise = 0;
    this.from = null;
    this.slide = new T.Vector3();
    this.scenery = null;
    this.far = 230;
    this.grab = () => { if (this.mode === 'play' && !this.touch) this.opts.embed.mouse.request(); };
    this.canvas.addEventListener('click', this.grab);
  }

  resize() {}

  newRun(run, st, now) {
    super.newRun(run, st, now);
    this.slide.set(0, 0, 0);
    if (this.entered) return;
    this.entered = true;
    const { stage } = this.opts.embed;
    this.from = this.camera.position.clone();
    this.yaw = stage.controls.look.yaw;
    this.pitch = stage.controls.look.pitch;
  }

  showCard(kind, data) {
    const { mouse } = this.opts.embed;
    if (kind !== 'start') {
      super.showCard(kind, data);
      if (kind) mouse.release();
      return;
    }
    this.mode = 'play';
    this.tp = this.serverTp();
    this.free = !this.touch && !mouse.held();
    super.showCard(null);
    this.opts.onStart(this);
  }

  input() {
    const f = super.input();
    const hub = this.opts.embed.stage.controls.read();
    if (!f[0] && !f[1]) { f[0] = r2(hub.x); f[1] = r2(hub.y); }
    if (hub.jump) f[3] |= 1;
    if (hub.run) f[3] |= 2;
    return f;
  }

  pause() {
    super.pause();
    this.opts.embed.stage.controls.clear();
  }

  frame(t, dt = null) {
    if (dt == null || this.mode === 'closed' || !this.s) return;
    const x = this.s.x;
    const z = this.s.z;
    this.shake = 0;
    super.frame(t, dt);
    this.camera.position.add(this.opts.embed.origin);
    if (this.from) {
      this.slide.copy(this.from).sub(this.camera.position);
      if (this.slide.length() > 3.5) this.slide.set(0, 0, 0);
      this.from = null;
    } else this.slide.multiplyScalar(Math.exp(-Math.hypot(this.s.x - x, this.s.z - z) * 2.5));
    this.camera.position.add(this.slide);
    this.rise = Math.min(1, this.rise + dt / 0.45);
    const low = 1 - this.rise * this.rise * (3 - 2 * this.rise);
    this.fist.position.x += 0.04 * low;
    this.fist.position.y -= 0.37 * low;
    this.fist.position.z += 0.1 * low;
    this.fist.rotation.x = -1.1 * low;
  }

  close(reason = 'left', serverSaid = false) {
    if (this.mode === 'closed') return;
    this.left = { s: this.s ? { x: this.s.x, y: this.s.y, z: this.s.z } : null, yaw: this.yaw, pitch: this.pitch, keys: [...this.keys], arm: this.fist.visible };
    this.canvas.removeEventListener('click', this.grab);
    this.camera.remove(this.fist);
    this.fist.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); });
    this.camera.removeFromParent();
    this.scene.traverse((o) => { if (o.isSprite && o.material.map) { o.material.map.dispose(); o.material.dispose(); } });
    super.close(reason, serverSaid);
    this.scene.clear();
  }
}

export function startWalk(opts) {
  const run = openPractice(opts, Walk);
  return run instanceof Walk ? run : null;
}

export function previewCourse(seed, touch) {
  const group = new T.Group();
  const course = new E.Course(seed || 1);
  const stub = { mats: courseMats(), scene: group, noRim: touch };
  const box = {};
  for (let i = 0; i <= (seed ? 9 : 0); i++) {
    const p = course.get(i);
    const g = Practice.prototype.meshFor.call(stub, p);
    E.boxAt(p, 0, box);
    g.position.set((box.x0 + box.x1) / 2, box.top, p.z);
  }
  return {
    group,
    dispose() {
      group.traverse((o) => {
        if (o.geometry) o.geometry.dispose();
        if (o.isSprite) { o.material.map.dispose(); o.material.dispose(); }
      });
      for (const m of Object.values(stub.mats)) m.dispose();
      group.removeFromParent();
    },
  };
}
