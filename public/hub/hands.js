import { sound } from '../js/core/sound.js';

sound.define('hubbite', (tone, noise) => {
  [0, 0.07].forEach((delay) => noise({ dur: 0.05, gain: 0.16, filterFrom: 3400, filterTo: 800, delay }));
  tone({ freq: 150, type: 'sine', dur: 0.06, gain: 0.06 });
});
sound.define('hubsip', (tone, noise) => {
  noise({ dur: 0.22, gain: 0.07, filterFrom: 700, filterTo: 2200 });
  tone({ freq: 260, type: 'sine', dur: 0.12, gain: 0.07, slideTo: 190, delay: 0.24 });
});

const PI = Math.PI;
const REST = { x: 0.26, y: -0.25, z: -0.55, rx: 0, ry: 0, rz: 0 };
const DOWN = { x: 0.3, y: -0.62, z: -0.45, rx: -1.1, ry: 0, rz: 0 };
const HOLD = { x: 0.13, y: -0.2, z: -0.44, rx: 0.12, ry: 0.28, rz: 0.05 };
const MOUTH = { x: 0.05, y: -0.17, z: -0.36, rx: 0.3, ry: 0.34, rz: 0.06 };
const SHOULDER = { x: 0.3, y: -0.44, z: -0.14 };
const BELOW = { x: 0.3, y: -0.56, z: -0.46 };
const STROKE_FOR = 2.4;
const BEATS = [0.85, 1.35, 1.85];
const END = 2.7;

export const ITEMS = {
  cocoa: { kind: 'drink', liquid: 0x4a2410, steam: true },
  milk: { kind: 'drink', liquid: 0xf6f1e4 },
  cookie: { kind: 'eat', crumb: 0xc88a45 },
  popcorn: { kind: 'eat', crumb: 0xfff2c2 },
};

const smooth = (k) => { const t = Math.min(1, Math.max(0, k)); return t * t * (3 - 2 * t); };
const mix = (a, b, k, out) => {
  const t = smooth(k);
  for (const key of ['x', 'y', 'z', 'rx', 'ry', 'rz']) out[key] = a[key] + (b[key] - a[key]) * t;
  return out;
};
const put = (object, p) => {
  object.position.set(p.x, p.y, p.z);
  object.rotation.set(p.rx, p.ry, p.rz);
};

export function createHands({ T, scene, camera }) {
  const lit = (color, extra = {}) => new T.MeshLambertMaterial({ color, emissive: color, emissiveIntensity: 0.14, ...extra });
  const falling = new Set();
  let act = null;

  function hold() {
    if (camera.parent !== scene) scene.add(camera);
  }

  function release(object) {
    camera.remove(object);
    object.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      if (o.material) o.material.dispose();
    });
    if (!camera.children.length) camera.removeFromParent();
  }

  function arm() {
    const root = new T.Group();
    const inner = new T.Group();
    inner.scale.setScalar(0.7);
    root.add(inner);
    const hand = new T.Mesh(new T.BoxGeometry(0.09, 0.08, 0.1), lit(0xc89a7c));
    const sleeve = new T.Mesh(new T.BoxGeometry(0.075, 0.075, 0.3), lit(0x3b4a66));
    sleeve.position.z = 0.19;
    inner.add(hand, sleeve);
    return root;
  }

  function mug(spec, color) {
    const g = new T.Group();
    const body = new T.Mesh(new T.CylinderGeometry(0.038, 0.033, 0.085, 16, 1, true), lit(color, { side: T.DoubleSide }));
    const base = new T.Mesh(new T.CircleGeometry(0.033, 16), lit(color, { side: T.DoubleSide }));
    base.rotation.x = -PI / 2;
    base.position.y = -0.0425;
    const rim = new T.Mesh(new T.TorusGeometry(0.038, 0.004, 6, 20), lit(color));
    rim.rotation.x = PI / 2;
    rim.position.y = 0.0425;
    const drink = new T.Mesh(new T.CircleGeometry(0.036, 16), lit(spec.liquid));
    drink.rotation.x = -PI / 2;
    drink.position.y = 0.028;
    const handle = new T.Mesh(new T.TorusGeometry(0.024, 0.007, 6, 14), lit(color));
    handle.position.x = 0.046;
    g.add(body, base, rim, drink);
    if (spec.steam) g.add(handle);
    else {
      handle.geometry.dispose();
      handle.material.dispose();
      for (const m of [body, base, rim]) Object.assign(m.material, { transparent: true, opacity: 0.5, depthWrite: false });
      drink.position.y = 0.03;
      const milk = new T.Mesh(new T.CylinderGeometry(0.034, 0.031, 0.072, 16), lit(spec.liquid));
      milk.position.y = -0.006;
      g.add(milk);
    }
    if (spec.steam) {
      const marshmallow = new T.Mesh(new T.BoxGeometry(0.018, 0.012, 0.018), lit(0xfff8f0));
      marshmallow.position.set(-0.008, 0.033, 0.006);
      marshmallow.rotation.y = 0.6;
      g.add(marshmallow);
    }
    g.position.set(-0.008, 0.062, -0.03);
    return { root: g, pieces: [], drink };
  }

  function cookie() {
    const g = new T.Group();
    const dough = lit(0xc88a45, { side: T.DoubleSide });
    const chip = lit(0x3a1e10);
    const pieces = [];
    for (let i = 0; i < 4; i++) {
      const wedge = new T.Group();
      const slice = new T.Mesh(new T.CylinderGeometry(0.052, 0.052, 0.016, 8, 1, false, i * PI / 2, PI / 2), dough);
      wedge.add(slice);
      for (const [r, off] of [[0.022, 0.4], [0.038, 1.1]]) {
        const a = i * PI / 2 + off;
        const dot = new T.Mesh(new T.SphereGeometry(0.006, 6, 4), chip);
        dot.position.set(Math.sin(a) * r, 0.009, Math.cos(a) * r);
        wedge.add(dot);
      }
      g.add(wedge);
      pieces.push(wedge);
    }
    g.rotation.x = PI / 2 - 0.35;
    g.position.set(-0.012, 0.062, -0.03);
    return { root: g, pieces: [pieces[1], pieces[2], pieces[0]] };
  }

  function popcorn() {
    const g = new T.Group();
    const colors = [lit(0xfff2c2), lit(0xffdf8a), lit(0xfff8e0)];
    const pieces = [[], [], []];
    for (let i = 0; i < 12; i++) {
      const a = i * 2.4;
      const r = 0.03 * Math.sqrt((i + 0.5) / 12);
      const kernel = new T.Mesh(new T.IcosahedronGeometry(0.012 + (i % 3) * 0.002, 0), colors[i % 3]);
      kernel.position.set(Math.cos(a) * r, (i % 4) * 0.006, Math.sin(a) * r);
      kernel.rotation.set(a, a * 2, 0);
      g.add(kernel);
      pieces[i % 3].push(kernel);
    }
    g.position.set(-0.01, 0.04, -0.012);
    const groups = pieces.map((list) => ({ set visible(on) { for (const m of list) m.visible = on; } }));
    return { root: g, pieces: groups };
  }

  function steam() {
    const n = 8;
    const geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.BufferAttribute(new Float32Array(n * 3), 3));
    const points = new T.Points(geo, new T.PointsMaterial({ color: 0xffffff, size: 0.008, transparent: true, opacity: 0.4, depthWrite: false }));
    points.frustumCulled = false;
    return points;
  }

  const wrist = new T.Vector3();
  const elbow = new T.Vector3();
  const shoulder = new T.Vector3();
  const low = new T.Vector3();
  const goal = new T.Vector3();
  const spare = new T.Vector3();
  const forward = new T.Vector3(0, 0, 1);
  const up = new T.Vector3();
  const back = new T.Vector3();
  const across = new T.Vector3();
  const heel = new T.Vector3();
  const facing = new T.Matrix4();
  const tilt = new T.Quaternion();

  function taper(mesh, near, far) {
    const geo = mesh.geometry;
    geo.computeBoundingBox();
    const box = geo.boundingBox;
    geo.translate(0, 0, -box.min.z);
    geo.scale(1 / 0.075, 1 / 0.075, 1 / (box.max.z - box.min.z));
    const at = geo.attributes.position;
    for (let i = 0; i < at.count; i++) {
      const w = at.getZ(i) > 0.5 ? far : near;
      at.setXY(i, at.getX(i) * w, at.getY(i) * w);
    }
    geo.computeVertexNormals();
    mesh.position.set(0, 0, 0);
    return mesh;
  }

  function weld(meshes, color) {
    const position = [];
    const normal = [];
    for (const mesh of meshes) {
      mesh.updateMatrix();
      const geo = mesh.geometry.toNonIndexed().applyMatrix4(mesh.matrix);
      position.push(...geo.attributes.position.array);
      normal.push(...geo.attributes.normal.array);
      geo.dispose();
      mesh.geometry.dispose();
      mesh.material.dispose();
    }
    const geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.Float32BufferAttribute(position, 3));
    geo.setAttribute('normal', new T.Float32BufferAttribute(normal, 3));
    return new T.Mesh(geo, lit(color));
  }

  function stretched() {
    const root = arm();
    const inner = root.children[0];
    const [hand, sleeve] = inner.children;
    inner.scale.setScalar(1);
    inner.remove(hand);
    hand.scale.set(0.8, 0.42, 0.72);
    const palm = new T.Group();
    palm.scale.setScalar(1.5);
    const piece = (w, h, d, color, x, y, z, ry = 0, rx = 0) => {
      const m = new T.Mesh(new T.BoxGeometry(w, h, d), lit(color));
      m.position.set(x, y, z);
      m.rotation.set(rx, ry, 0);
      return m;
    };
    const fingers = [0, 1, 2, 3].map((i) => piece(0.015, 0.018, 0.048, 0xc89a7c, -0.027 + i * 0.018, -0.008, -0.055 + Math.abs(i - 1.5) * 0.006, 0, -0.28));
    const thumb = piece(0.018, 0.022, 0.048, 0xc89a7c, -0.045, -0.01, -0.012, 0.6);
    palm.add(weld([hand, ...fingers, thumb], 0xc89a7c), piece(0.074, 0.062, 0.028, 0x2c3850, 0, 0, 0.048));
    const fore = taper(sleeve, 0.074, 0.105);
    const upper = taper(new T.Mesh(new T.BoxGeometry(0.075, 0.075, 0.3), lit(0x3b4a66)), 0.105, 0.165);
    const joint = new T.Mesh(new T.BoxGeometry(0.102, 0.102, 0.102), lit(0x3b4a66));
    inner.add(palm, fore, upper, joint);
    return { root, palm, fore, upper, joint };
  }

  function span(mesh, from, to) {
    spare.subVectors(to, from);
    const length = Math.max(0.02, spare.length());
    mesh.position.copy(from);
    mesh.quaternion.setFromUnitVectors(forward, spare.divideScalar(length));
    mesh.scale.z = length;
  }

  function place() {
    if (!act || !act.petting) return;
    camera.updateMatrixWorld();
    const seen = act.target && act.target(goal);
    if (seen) {
      camera.worldToLocal(goal);
      if (goal.z < -0.22 && Math.abs(goal.x) < -goal.z * 1.7 && Math.abs(goal.y) < -goal.z * 2.4) { act.last.copy(goal); act.lost = false; } else act.lost = true;
    } else act.lost = true;
    wrist.copy(low.set(BELOW.x, BELOW.y, BELOW.z)).lerp(act.last, smooth(act.k));
    shoulder.set(SHOULDER.x, SHOULDER.y, SHOULDER.z);
    const bend = Math.min(1, wrist.distanceTo(shoulder));
    up.set(0, 1, 0).applyQuaternion(tilt.copy(camera.quaternion).invert());
    back.subVectors(shoulder, wrist);
    back.addScaledVector(up, -back.dot(up)).normalize();
    back.x += 0.95;
    back.addScaledVector(up, -back.dot(up) + 0.12).normalize();
    across.crossVectors(up, back).normalize();
    spare.crossVectors(back, across);
    act.palm.quaternion.setFromRotationMatrix(facing.makeBasis(across, spare, back));
    act.palm.position.copy(wrist);
    heel.copy(wrist).addScaledVector(back, 0.076);
    elbow.copy(heel).lerp(shoulder, 0.5);
    elbow.x += 0.17 * bend;
    elbow.y -= 0.05 * bend;
    span(act.fore, heel, elbow);
    span(act.upper, elbow, shoulder);
    act.joint.position.copy(elbow);
    act.joint.quaternion.copy(act.fore.quaternion);
    act.root.visible = act.k > 0.001;
  }

  function end() {
    if (!act) return;
    for (const c of act.crumbs) release(c.mesh);
    if (act.steam) release(act.steam);
    release(act.root);
    act = null;
  }

  function crumbs(spec) {
    for (let i = 0; i < 6; i++) {
      const mesh = new T.Mesh(new T.BoxGeometry(0.007, 0.007, 0.007), lit(spec.crumb));
      mesh.position.set(0.02 + (Math.random() - 0.5) * 0.07, -0.12 + Math.random() * 0.03, -0.34);
      camera.add(mesh);
      act.crumbs.push({ mesh, t: 0, v: new T.Vector3((Math.random() - 0.5) * 0.25, Math.random() * 0.18, (Math.random() - 0.5) * 0.1) });
    }
  }

  const pose = {};

  return {
    get busy() { return Boolean(act && !act.petting); },
    get petting() { return Boolean(act && act.petting); },
    place,
    pet(target) {
      if (act && !act.petting) return false;
      if (act) {
        act.target = target;
        act.hold = STROKE_FOR;
        act.lost = false;
        return true;
      }
      const parts = stretched();
      const { root } = parts;
      root.visible = false;
      hold();
      camera.add(root);
      act = { petting: true, ...parts, target, hold: STROKE_FOR, k: 0, lost: false, last: new T.Vector3(0, -0.3, -0.9), crumbs: [], steam: null };
      return true;
    },
    start(item) {
      end();
      const spec = ITEMS[item.kind] || ITEMS.cookie;
      const root = arm();
      const thing = item.kind === 'popcorn' ? popcorn() : spec.kind === 'drink' ? mug(spec, item.color || 0xb8182b) : cookie();
      root.add(thing.root);
      put(root, DOWN);
      hold();
      camera.add(root);
      act = { spec, root, thing, t: 0, beat: 0, crumbs: [], steam: spec.steam ? steam() : null };
      if (act.steam) camera.add(act.steam);
      return spec.kind;
    },
    lower() {
      const root = arm();
      put(root, REST);
      hold();
      camera.add(root);
      falling.add({ root, t: 0 });
    },
    cancel: end,
    update(dt) {
      for (const f of falling) {
        f.t += dt;
        put(f.root, mix(REST, DOWN, f.t / 0.35, pose));
        if (f.t >= 0.35) { release(f.root); falling.delete(f); }
      }
      if (!act) return;
      hold();
      if (act.petting) {
        act.hold -= dt;
        const up = act.hold > 0 && !act.lost;
        act.k = Math.min(1, Math.max(0, act.k + (up ? dt / 0.34 : -dt / 0.45)));
        if (!up && act.k <= 0) end();
        return;
      }
      act.t += dt;
      const { t, spec, root, thing } = act;
      const drinking = spec.kind === 'drink';
      if (t < 0.4) mix(DOWN, HOLD, t / 0.4, pose);
      else if (t < 0.75) mix(HOLD, MOUTH, (t - 0.4) / 0.35, pose);
      else if (t < 2.2) Object.assign(pose, MOUTH);
      else mix(MOUTH, DOWN, (t - 2.2) / (END - 2.2), pose);
      let near = 0;
      for (const b of BEATS) near = Math.max(near, 1 - Math.abs(t - b) / (drinking ? 0.24 : 0.14));
      near = smooth(near);
      put(root, pose);
      if (drinking) {
        root.rotation.x += near * 0.3;
        root.position.y += near * 0.018;
        thing.root.rotation.x = near * 0.55 + smooth((t - 0.4) / 0.35) * smooth((2.3 - t) / 0.3) * 0.12;
      } else {
        root.position.x -= near * 0.025;
        root.position.y += near * 0.022;
        root.position.z += near * 0.04;
      }
      if (act.beat < BEATS.length && t >= BEATS[act.beat]) {
        if (!sound.muted) sound.play(drinking ? 'hubsip' : 'hubbite');
        if (drinking) thing.drink.position.y -= 0.014;
        else {
          thing.pieces[act.beat].visible = false;
          crumbs(spec);
        }
        act.beat++;
      }
      if (act.steam) {
        const at = act.steam.geometry.attributes.position;
        for (let i = 0; i < at.count; i++) {
          const u = (t * 0.9 + i / at.count) % 1;
          at.setXYZ(i, root.position.x - 0.012 + Math.sin(t * 3 + i) * 0.012 * u, root.position.y + 0.105 + u * 0.075, root.position.z - 0.02);
        }
        at.needsUpdate = true;
        act.steam.visible = t > 0.3 && t < 2.2;
      }
      for (let i = act.crumbs.length - 1; i >= 0; i--) {
        const c = act.crumbs[i];
        c.t += dt;
        c.v.y -= 1.6 * dt;
        c.mesh.position.addScaledVector(c.v, dt);
        if (c.t > 0.7) { release(c.mesh); act.crumbs.splice(i, 1); }
      }
      if (t >= END) end();
    },
    dispose() {
      end();
      for (const f of falling) release(f.root);
      falling.clear();
    },
  };
}
