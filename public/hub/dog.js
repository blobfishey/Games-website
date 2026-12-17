import { toast } from '../js/core/ui.js';
import { sound } from '../js/core/sound.js';

const PI = Math.PI;
const NAME = 'Quincy';
const CUSHION = 0.11;
const AWAKE_FOR = 6.5;
const PET_FOR = 2.4;
const COAT = ['#d9a466', '#e2b276', '#d0985b', '#e9bd83'];
const EARS = ['#d0975a', '#dba66a', '#c58a4f'];
const MUZZLE = ['#dcab70', '#d09c62', '#e6ba82'];
const PAW = ['#e6c390', '#edcd9e', '#ddb782'];
const UNDER = '#c99259';
const NOSE = '#4a2d26';
const DARK = '#241610';
const HC = [0, 0.03, 0.155];
const NECK = 0.205;
const RAISE = 0.15;
const NEAR = 2.4;
const BONE = { x: 0.11, y: 0.149, z: 0.318, turn: 0.2, flat: 0.68, half: 0.15, end: 0.17, spread: 0.058, thick: 0.068, knob: 0.076, dent: [0.078, 0.3] };

sound.define('quincypet', (tone) => {
  tone({ freq: 230, type: 'sine', dur: 0.17, gain: 0.11, slideTo: 430 });
  tone({ freq: 460, type: 'triangle', dur: 0.12, gain: 0.04, delay: 0.1, slideTo: 340 });
  [0.34, 0.49, 0.64].forEach((delay) => tone({ freq: 105, type: 'sine', dur: 0.07, gain: 0.12, delay, slideTo: 62 }));
});

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const ease = (dt, rate) => 1 - Math.exp(-dt * rate);

function sculpt(T) {
  const p = [];
  const n = [];
  const c = [];
  const matrix = new T.Matrix4();
  const at = new T.Vector3();
  const size = new T.Vector3();
  const still = new T.Quaternion();
  const tint = new T.Color();
  return {
    add(geo, color, [x, y, z], scale = [1, 1, 1], quat = still) {
      const g = geo.index ? geo.toNonIndexed() : geo;
      g.applyMatrix4(matrix.compose(at.set(x, y, z), quat, size.set(...scale)));
      const pos = g.attributes.position.array;
      const nor = g.attributes.normal.array;
      tint.set(color);
      for (let i = 0; i < pos.length; i += 3) {
        const k = 0.86 + 0.14 * (nor[i + 1] * 0.5 + 0.5);
        p.push(pos[i], pos[i + 1], pos[i + 2]);
        n.push(nor[i], nor[i + 1], nor[i + 2]);
        c.push(tint.r * k, tint.g * (k * 0.99), tint.b * (k * 0.97));
      }
      if (g !== geo) g.dispose();
      geo.dispose();
    },
    strand(color, pos, nor, lift) {
      tint.set(color);
      for (let i = 0; i < lift.length; i++) {
        const k = (0.86 + 0.14 * (nor[i * 3 + 1] * 0.5 + 0.5)) * lift[i];
        p.push(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]);
        n.push(nor[i * 3], nor[i * 3 + 1], nor[i * 3 + 2]);
        c.push(tint.r * k, tint.g * (k * 0.99), tint.b * (k * 0.97));
      }
    },
    mesh(material, parent) {
      const g = new T.BufferGeometry();
      g.setAttribute('position', new T.Float32BufferAttribute(p, 3));
      g.setAttribute('normal', new T.Float32BufferAttribute(n, 3));
      g.setAttribute('color', new T.Float32BufferAttribute(c, 3));
      const mesh = new T.Mesh(g, material);
      parent.add(mesh);
      return mesh;
    },
  };
}

function maker(T) {
  let seed = 41;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const out = new T.Vector3();
  const ball = (shape, color, at, radii, wide = 12, high = 9, quat) => shape.add(new T.SphereGeometry(1, wide, high), color, at, radii, quat);
  const STEPS = 5;
  const v = () => new T.Vector3();
  const flowAt = v();
  const across = v();
  const tangent = v();
  const e1 = v();
  const e2 = v();
  const q = v();

  function lock(shape, color, root, normal, toward, length, width, { wave = 0.18, lift = 0.11, floor = -9 } = {}) {
    flowAt.set(...toward);
    flowAt.addScaledVector(normal, -flowAt.dot(normal));
    if (flowAt.lengthSq() < 1e-4) flowAt.set(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).addScaledVector(normal, 0);
    flowAt.normalize().applyAxisAngle(normal, (rnd() - 0.5) * 0.45);
    across.crossVectors(normal, flowAt).normalize();
    const phase = rnd() * PI * 2;
    const turns = 1 + rnd() * 0.35;
    const long = length * (0.8 + rnd() * 0.45);
    const path = [];
    for (let i = 0; i <= STEPS; i++) {
      const t = i / STEPS;
      const a = phase + t * PI * 2 * turns;
      const curl = long * wave * Math.min(1, t * 2.5);
      const at = root.clone()
        .addScaledVector(flowAt, long * t)
        .addScaledVector(normal, long * lift * Math.sin(PI * t * 0.85) + Math.cos(a) * curl * 0.7)
        .addScaledVector(across, Math.sin(a) * curl);
      at.y = Math.max(at.y, floor);
      path.push(at);
    }
    const rings = path.map((at, i) => {
      const t = i / STEPS;
      tangent.subVectors(path[Math.min(STEPS, i + 1)], path[Math.max(0, i - 1)]).normalize();
      e1.crossVectors(tangent, normal).normalize();
      e2.crossVectors(tangent, e1).normalize();
      const r = width * (i === STEPS ? 0.16 : 0.8 + 0.45 * Math.sin(PI * t) - 0.2 * t);
      return [0, 1, 2].map((j) => {
        const a = (j / 3) * PI * 2;
        const side = q.set(0, 0, 0).addScaledVector(e1, Math.cos(a)).addScaledVector(e2, Math.sin(a));
        return {
          p: at.clone().addScaledVector(side, r),
          n: side.clone().multiplyScalar(0.32).add(normal).normalize(),
          k: 0.9 + 0.17 * t,
        };
      });
    });
    const pos = [];
    const nor = [];
    const shade = [];
    const put = (m) => { pos.push(m.p.x, m.p.y, m.p.z); nor.push(m.n.x, m.n.y, m.n.z); shade.push(m.k); };
    for (let i = 0; i < STEPS; i++) {
      for (let j = 0; j < 3; j++) {
        const a = rings[i][j];
        const b = rings[i][(j + 1) % 3];
        const c = rings[i + 1][j];
        const d = rings[i + 1][(j + 1) % 3];
        [a, b, c, b, d, c].forEach(put);
      }
    }
    shape.strand(color, pos, nor, shade);
  }

  function fleece(shape, cores, { curl = 0.042, tones = COAT, floor = 0.015, skip = null, hide = cores, core = true, flow = [-0.6, -1, -0.12], under = UNDER, long = 2.05, thick = 0.38, dense = 1.3, wave } = {}) {
    cores.forEach((part, index) => {
      const [cx, cy, cz] = part.at;
      const [rx, ry, rz] = part.r;
      if (core) ball(shape, part.tone || under, part.at, [rx * 0.97, ry * 0.97, rz * 0.97]);
      const area = 4 * PI * (((rx * ry) ** 1.6 + (rx * rz) ** 1.6 + (ry * rz) ** 1.6) / 3) ** (1 / 1.6);
      const count = Math.round(area / (curl * curl * dense));
      for (let i = 0; i < count; i++) {
        const uy = 1 - ((i + 0.5) / count) * 2;
        const around = Math.sqrt(1 - uy * uy);
        const a = i * 2.399963 + index * 1.7;
        const u = [Math.cos(a) * around, uy, Math.sin(a) * around];
        const x = cx + u[0] * rx;
        const y = cy + u[1] * ry;
        const z = cz + u[2] * rz;
        if (y < floor) continue;
        if (skip && skip(u, index)) continue;
        if (hide.some((o) => o !== part && Math.hypot((x - o.at[0]) / o.r[0], (y - o.at[1]) / o.r[1], (z - o.at[2]) / o.r[2]) < 0.86)) continue;
        out.set(u[0] / rx, u[1] / ry, u[2] / rz).normalize();
        const tone = part.tone || tones[Math.floor(rnd() * tones.length)];
        const toward = typeof flow === 'function' ? flow(x, y, z) : flow;
        lock(shape, tone, new T.Vector3(x, y, z).addScaledVector(out, -curl * 0.12), out.clone(), toward, curl * long, curl * thick, { wave, floor: floor < 0 ? -9 : 0.004 });
      }
    });
  }
  const tress = (shape, color, at, normal, toward, length, width, opts) => lock(shape, color, new T.Vector3(...at), new T.Vector3(...normal).normalize(), toward, length, width, opts);
  return { ball, fleece, tress, rnd };
}

function oval(T, rx, rz, tube, radial, around, dip, drop = tube * 0.8) {
  const g = new T.TorusGeometry(rx, tube, radial, around);
  g.rotateX(PI / 2);
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const a = Math.atan2(z, x);
    const cx = Math.cos(a) * rx;
    const cz = Math.sin(a) * rx;
    const front = clamp((Math.sin(a) - 0.45) / 0.45, 0, 1);
    const thin = 1 - dip * front * front * (3 - 2 * front);
    pos.setXYZ(i, cx + (x - cx) * thin, pos.getY(i) * thin - drop * (1 - thin), cz * (rz / rx) + (z - cz) * thin);
  }
  g.computeVertexNormals();
  return g;
}

function boneAt(x, y, z) {
  const along = Math.max(-BONE.half, Math.min(BONE.half, x));
  let d = Math.hypot(x - along, y, z) - BONE.thick;
  for (const u of [-BONE.end, BONE.end]) {
    for (const v of [-BONE.spread, BONE.spread]) {
      const b = Math.hypot(x - u, y, z - v) - BONE.knob;
      const h = Math.max(0, Math.min(1, 0.5 + (d - b) / 0.06));
      d = d + (b - d) * h - 0.03 * h * (1 - h);
    }
  }
  return d;
}

const overBone = (x, z) => {
  const cos = Math.cos(BONE.turn);
  const sin = Math.sin(BONE.turn);
  const dx = x - BONE.x;
  const dz = z - BONE.z;
  return boneAt(dx * cos - dz * sin, 0, dx * sin + dz * cos) < 0;
};

function plush(T) {
  const STEP = 0.018;
  const lo = [-0.27, -0.099, -0.162];
  const n = [31, 12, 19];
  const value = [];
  const index = (i, j, k) => i + n[0] * (j + n[1] * k);
  for (let k = 0; k < n[2]; k++) {
    for (let j = 0; j < n[1]; j++) {
      for (let i = 0; i < n[0]; i++) value[index(i, j, k)] = boneAt(lo[0] + i * STEP, lo[1] + j * STEP, lo[2] + k * STEP);
    }
  }
  const points = [];
  const cell = new Map();
  for (let k = 0; k < n[2] - 1; k++) {
    for (let j = 0; j < n[1] - 1; j++) {
      for (let i = 0; i < n[0] - 1; i++) {
        const sum = [0, 0, 0];
        let hits = 0;
        for (let corner = 0; corner < 8; corner++) {
          for (let axis = 0; axis < 3; axis++) {
            if (corner & (1 << axis)) continue;
            const a = [i + (corner & 1), j + ((corner >> 1) & 1), k + ((corner >> 2) & 1)];
            const b = a.slice();
            b[axis]++;
            const va = value[index(...a)];
            const vb = value[index(...b)];
            if ((va < 0) === (vb < 0)) continue;
            const t = va / (va - vb);
            for (let c = 0; c < 3; c++) sum[c] += lo[c] + (a[c] + (b[c] - a[c]) * t) * STEP;
            hits++;
          }
        }
        if (!hits) continue;
        cell.set(index(i, j, k), points.length / 3);
        points.push(sum[0] / hits, sum[1] / hits, sum[2] / hits);
      }
    }
  }
  const faces = [];
  for (let k = 1; k < n[2] - 1; k++) {
    for (let j = 1; j < n[1] - 1; j++) {
      for (let i = 1; i < n[0] - 1; i++) {
        for (let axis = 0; axis < 3; axis++) {
          const a = [i, j, k];
          const b = a.slice();
          b[axis]++;
          const inside = value[index(...a)] < 0;
          if (inside === value[index(...b)] < 0) continue;
          const u = (axis + 1) % 3;
          const v = (axis + 2) % 3;
          const quad = [[1, 1], [0, 1], [0, 0], [1, 0]].map(([du, dv]) => {
            const c = a.slice();
            c[u] -= du;
            c[v] -= dv;
            return cell.get(index(...c));
          });
          if (!inside) quad.reverse();
          faces.push(quad[0], quad[1], quad[2], quad[0], quad[2], quad[3]);
        }
      }
    }
  }
  for (let i = 0; i < points.length; i += 3) points[i + 1] *= BONE.flat;
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.Float32BufferAttribute(points, 3));
  geo.setIndex(faces);
  return geo;
}

function buildPillow(T, put) {
  const geo = plush(T);
  geo.rotateY(BONE.turn);
  geo.translate(BONE.x, BONE.y, BONE.z);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    if (pos.getY(i) <= BONE.y) continue;
    const near = Math.max(0, 1 - Math.hypot(pos.getX(i) - BONE.dent[0], pos.getZ(i) - BONE.dent[1]) / 0.1);
    pos.setY(i, pos.getY(i) - 0.012 * near * near * (3 - 2 * near));
  }
  geo.computeVertexNormals();

  let seed = 97;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const tufts = [{ p: [], n: [] }, { p: [], n: [] }, { p: [], n: [] }];
  const flat = geo.toNonIndexed();
  const at = flat.attributes.position;
  const [a, b, c, base, normal, side, tip] = Array.from({ length: 7 }, () => new T.Vector3());
  for (let i = 0; i < at.count; i += 3) {
    a.fromBufferAttribute(at, i);
    b.fromBufferAttribute(at, i + 1);
    c.fromBufferAttribute(at, i + 2);
    normal.subVectors(b, a).cross(tip.subVectors(c, a));
    if (normal.lengthSq() < 1e-12) continue;
    normal.normalize();
    if (normal.y < -0.6 || rnd() > 0.42) continue;
    const u = rnd();
    const v = rnd() * (1 - u);
    base.copy(a).addScaledVector(side.subVectors(b, a), u).addScaledVector(side.subVectors(c, a), v);
    side.set(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).cross(normal).normalize().multiplyScalar(0.0055);
    tip.copy(base).addScaledVector(normal, 0.006 + rnd() * 0.006);
    tip.x += (rnd() - 0.5) * 0.016;
    tip.z += (rnd() - 0.5) * 0.016;
    const to = tufts[Math.floor(rnd() * 3)];
    const left = base.clone().sub(side);
    const right = base.clone().add(side);
    for (const p of [left, right, tip, right, left, tip]) {
      to.p.push(p.x, p.y, p.z);
      to.n.push(normal.x, normal.y, normal.z);
    }
  }
  flat.dispose();
  put(geo, 0xe01e2a, 0, 0, 0);
  ['#f23b42', '#c8141f', '#e8262f'].forEach((color, i) => {
    const fuzz = new T.BufferGeometry();
    fuzz.setAttribute('position', new T.Float32BufferAttribute(tufts[i].p, 3));
    fuzz.setAttribute('normal', new T.Float32BufferAttribute(tufts[i].n, 3));
    put(fuzz, color, 0, 0, 0);
  });
  const cos = Math.cos(BONE.turn);
  const sin = Math.sin(BONE.turn);
  for (const [u, v, turn] of [[0.015, 0.079, 0.5], [0.2, -0.132, -0.45]]) {
    const tab = new T.BoxGeometry(0.011, 0.004, 0.034);
    tab.rotateX(v > 0 ? 0.45 : -0.45);
    tab.rotateY(BONE.turn + turn);
    put(tab, 0xf4f1ea, BONE.x + u * cos + v * sin, BONE.y - 0.008, BONE.z - u * sin + v * cos);
  }
}

function buildBed(ctx, place, shade) {
  const { T, batch } = ctx;
  const put = (geo, color, x, y, z, o) => {
    geo.applyMatrix4(place);
    batch.add(geo, new T.Color(color).multiplyScalar(shade), x, y, z, o);
  };
  const shaped = (geo, color, x, y, z, sx = 1, sy = 1, sz = 1) => {
    geo.scale(sx, sy, sz);
    geo.translate(x, y, z);
    put(geo, color, 0, 0, 0);
  };
  shaped(new T.CylinderGeometry(0.62, 0.64, 0.05, 28), 0x5e1018, 0, 0.025, 0, 1, 1, 0.87);
  shaped(new T.CylinderGeometry(0.48, 0.5, 0.06, 28), 0x1f4a34, 0, CUSHION - 0.035, 0, 1, 1, 0.86);
  shaped(oval(T, 0.3, 0.24, 0.012, 4, 26, 0), 0xe9b65c, 0, CUSHION - 0.006, 0);
  shaped(oval(T, 0.54, 0.47, 0.115, 8, 36, 0.52), 0x9e1f2a, 0, 0.14, 0);
  shaped(oval(T, 0.54, 0.47, 0.016, 4, 36, 0.52, 0.207), 0xf1e4c8, 0, 0.252, 0);
  buildPillow(T, put);
}

function sprite(T, w, h, draw) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  draw(canvas.getContext('2d'), w, h);
  const tex = new T.CanvasTexture(canvas);
  tex.colorSpace = T.SRGBColorSpace;
  return tex;
}

function motes(T, count, texture, size, parent) {
  const at = new Float32Array(count * 3);
  const color = new Float32Array(count * 4).fill(1);
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.BufferAttribute(at, 3));
  geo.setAttribute('color', new T.BufferAttribute(color, 4));
  const points = new T.Points(geo, new T.PointsMaterial({ map: texture, size, vertexColors: true, transparent: true, depthWrite: false }));
  points.frustumCulled = false;
  parent.add(points);
  return {
    points,
    set(i, x, y, z, alpha) {
      at[i * 3] = x;
      at[i * 3 + 1] = y;
      at[i * 3 + 2] = z;
      color[i * 4 + 3] = alpha;
    },
    done() {
      geo.attributes.position.needsUpdate = true;
      geo.attributes.color.needsUpdate = true;
    },
  };
}

export function buildDog(ctx, { x, z, face = 0, coat = 0xffffff, warmth = 0x1d140b, lamp = 0.34, lift = 0.018 }) {
  const { T, room, stage } = ctx;
  const place = new T.Matrix4().makeRotationY(face).setPosition(x, lift, z);
  buildBed(ctx, place, coat === 0xffffff ? 1 : 0.6);

  const fur = new T.MeshLambertMaterial({ vertexColors: true, color: coat, emissive: warmth });
  const { ball, fleece, tress, rnd } = maker(T);
  const dog = new T.Group();
  dog.position.set(x, lift, z);
  dog.rotation.y = face;
  room.group.add(dog);
  const pivot = (px, py, pz, parent = dog) => {
    const g = new T.Group();
    g.position.set(px, py, pz);
    parent.add(g);
    return g;
  };

  const chest = pivot(0, CUSHION, 0);
  const torso = sculpt(T);
  const cores = [
    { at: [-0.2, 0.12, -0.08], r: [0.17, 0.14, 0.17] },
    { at: [-0.04, 0.15, -0.14], r: [0.2, 0.16, 0.16] },
    { at: [0.14, 0.14, -0.09], r: [0.17, 0.15, 0.16] },
    { at: [0.16, 0.1, 0.03], r: [0.125, 0.11, 0.11] },
    { at: [-0.23, 0.09, 0.08], r: [0.12, 0.1, 0.13] },
  ];
  fleece(torso, cores, { curl: 0.046 });
  const limbs = [
    { at: [-0.085, 0.045, 0.19], r: [0.085, 0.052, 0.088] },
    { at: [0.23, 0.045, 0.11], r: [0.062, 0.052, 0.11] },
  ];
  fleece(torso, limbs, { curl: 0.03, hide: [...limbs, ...cores], floor: 0.03, flow: [0.1, -0.5, 1], long: 1.6 });
  for (const [px, py, pz, ry] of [[-0.158, 0.038, 0.302, -0.55], [0.245, 0.038, 0.23, 0.14], [-0.2, 0.035, 0.17, -1.1]]) {
    const q = new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 1, 0), ry);
    ball(torso, PAW[0], [px, py, pz], [0.054, 0.038, 0.07], 12, 8, q);
    for (const s of [-1, 0, 1]) {
      const toe = new T.Vector3(s * 0.029, 0.004, 0.056).applyQuaternion(q);
      ball(torso, PAW[1], [px + toe.x, py + toe.y, pz + toe.z], [0.018, 0.022, 0.024], 7, 5, q);
    }
    for (const s of [-1, 1]) {
      const gap = new T.Vector3(s * 0.015, 0.016, 0.071).applyQuaternion(q);
      ball(torso, '#8f5f38', [px + gap.x, py + gap.y, pz + gap.z], [0.003, 0.014, 0.008], 5, 4, q);
    }
    const ahead = new T.Vector3(0, -0.2, 1).applyQuaternion(q).toArray();
    fleece(torso, [{ at: [px, py + 0.004, pz - 0.012], r: [0.054, 0.036, 0.056] }], { curl: 0.019, tones: PAW, core: false, floor: 0.03, flow: ahead, long: 1.7, dense: 1.6 });
  }
  torso.mesh(fur, chest);

  const tail = pivot(-0.31, CUSHION + 0.075, -0.07);
  const plume = sculpt(T);
  const puffs = [
    { at: [-0.035, 0.02, 0.05], r: [0.048, 0.052, 0.06] },
    { at: [-0.04, 0.022, 0.135], r: [0.056, 0.056, 0.062] },
    { at: [0.0, 0.014, 0.225], r: [0.06, 0.054, 0.062] },
    { at: [0.075, 0.0, 0.29], r: [0.058, 0.046, 0.052] },
    { at: [0.16, -0.022, 0.31], r: [0.042, 0.032, 0.038] },
  ];
  fleece(plume, puffs, { curl: 0.036, floor: -0.06, flow: [0.7, -0.35, 0.8], long: 2.3 });
  plume.mesh(fur, tail);

  const rel = (dx, dy, dz) => [HC[0] + dx, HC[1] + dy, HC[2] + dz];
  const head = pivot(0.12, CUSHION + NECK, 0.04);
  const skull = sculpt(T);
  const cranium = { at: HC, r: [0.135, 0.128, 0.122] };
  const muzzle = { at: rel(0, -0.042, 0.108), r: [0.072, 0.054, 0.064] };
  const ruff = [
    { at: rel(0, -0.035, -0.085), r: [0.11, 0.1, 0.095] },
    { at: rel(0, -0.085, -0.115), r: [0.095, 0.085, 0.09] },
  ];
  const nose = rel(0, -0.015, 0.171);
  const swept = (x, y, z) => [x - nose[0], y - nose[1] - 0.09, z - nose[2]];
  ball(skull, COAT[0], cranium.at, cranium.r, 18, 14);
  fleece(skull, [cranium], { curl: 0.035, core: false, floor: -1, flow: swept, skip: (u) => u[2] > 0.3 && u[1] < 0.5, hide: [cranium, muzzle] });
  fleece(skull, ruff, { curl: 0.04, floor: -1, hide: [...ruff, cranium], flow: [0, -1, -0.35], long: 2.1 });
  const knot = [{ at: rel(0, 0.108, 0.018), r: [0.076, 0.044, 0.068] }];
  fleece(skull, knot, { curl: 0.031, tones: [COAT[1], COAT[3], COAT[0]], floor: -1, hide: knot, flow: swept, long: 2 });
  ball(skull, MUZZLE[1], muzzle.at, [muzzle.r[0] * 0.94, muzzle.r[1] * 0.94, muzzle.r[2] * 0.96], 16, 12);
  fleece(skull, [muzzle], { curl: 0.019, tones: MUZZLE, core: false, floor: -1, hide: [muzzle], flow: (x, y, z) => [(x - nose[0]) * 1.6, y - nose[1] - 0.05, (z - nose[2]) * 0.5 - 0.012], skip: (u) => u[2] > 0.55 && u[1] > -0.25, long: 2.1, dense: 1.5 });
  for (const s of [-1, 1]) {
    ball(skull, MUZZLE[0], rel(s * 0.034, -0.052, 0.134), [0.038, 0.033, 0.034], 12, 9);
    ball(skull, COAT[0], rel(s * 0.093, -0.035, 0.07), [0.034, 0.032, 0.032], 8, 6);
    for (let i = 0; i < 16; i++) {
      const u = i / 15;
      const at = rel(s * (0.014 + u * 0.05), -0.036 - u * 0.012 + (rnd() - 0.5) * 0.012, 0.171 - u * u * 0.035);
      tress(skull, MUZZLE[i % 3], at, [s * (0.2 + u), 0.15, 1], [s * (0.35 + u * 0.5), -0.75, -0.15 - u * 0.3], 0.052 + rnd() * 0.018, 0.0095, { wave: 0.15, lift: 0.08 });
    }
    for (let i = 0; i < 11; i++) {
      const u = i / 10;
      const at = rel(s * (0.018 + u * 0.062), 0.066 + Math.sin(u * PI) * 0.01, 0.114 - u * u * 0.035);
      tress(skull, COAT[(i + 1) % 4], at, [s * u * 0.6, 0.55, 1], [s * (0.6 + u * 0.5), -0.15 - u * 0.75, 0.1], 0.045 + u * 0.018, 0.009, { wave: 0.13, lift: 0.1 });
    }
  }
  for (let i = 0; i < 14; i++) {
    const a = -0.9 + (i / 13) * 1.8;
    tress(skull, MUZZLE[i % 3], rel(Math.sin(a) * 0.052, -0.084, 0.102 + Math.cos(a) * 0.045), [Math.sin(a), -0.5, Math.cos(a)], [Math.sin(a) * 0.35, -1, 0], 0.04 + rnd() * 0.016, 0.0095, { wave: 0.16, lift: 0.04 });
  }
  ball(skull, NOSE, nose, [0.035, 0.026, 0.023], 14, 10);
  for (const s of [-1, 1]) ball(skull, DARK, rel(s * 0.015, -0.018, 0.19), [0.0065, 0.005, 0.004], 6, 4);
  ball(skull, '#9c7568', rel(-0.01, -0.001, 0.192), [0.008, 0.005, 0.003], 6, 4);
  ball(skull, DARK, rel(0, -0.049, 0.17), [0.0035, 0.015, 0.004], 5, 4);
  for (const s of [-1, 1]) skull.add(new T.TorusGeometry(0.016, 0.0035, 4, 8, PI), DARK, rel(s * 0.015, -0.06, 0.171), [1, 0.75, 1], new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 0, 1), PI));

  const floppy = (shape, s, ox, oy, oz) => {
    const lobes = [
      { at: [ox + s * 0.02, oy - 0.04, oz], r: [0.038, 0.062, 0.052] },
      { at: [ox + s * 0.044, oy - 0.11, oz + 0.014], r: [0.038, 0.062, 0.058] },
      { at: [ox + s * 0.046, oy - 0.162, oz + 0.022], r: [0.03, 0.036, 0.042] },
    ];
    fleece(shape, lobes, { curl: 0.029, tones: EARS, under: EARS[2], floor: -1, hide: lobes, flow: [s * 0.12, -1, 0.1], long: 2.5, dense: 1.3, wave: 0.21 });
  };
  floppy(skull, -1, ...rel(-0.112, 0.064, -0.012));
  skull.mesh(fur, head);

  const ear = pivot(...rel(0.112, 0.064, -0.012), head);
  const flap = sculpt(T);
  floppy(flap, 1, 0, 0, 0);
  flap.mesh(fur, ear);

  const lids = sculpt(T);
  const flip = new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 0, 1), PI);
  for (const s of [-1, 1]) lids.add(new T.TorusGeometry(0.022, 0.0058, 4, 10, PI * 0.9), '#3d2314', rel(s * 0.056, 0.034, 0.115), [1, 0.62, 1], flip.clone().multiply(new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 0, 1), -PI * 0.05)));
  const shut = lids.mesh(fur, head);

  const eyes = sculpt(T);
  for (const s of [-1, 1]) {
    ball(eyes, DARK, rel(s * 0.055, 0.028, 0.106), [0.025, 0.026, 0.014], 12, 9);
    ball(eyes, '#6b3a17', rel(s * 0.055, 0.026, 0.113), [0.018, 0.019, 0.01], 10, 8);
    ball(eyes, DARK, rel(s * 0.055, 0.027, 0.121), [0.011, 0.012, 0.005], 8, 6);
    ball(eyes, '#ffffff', rel(s * 0.055 - 0.007, 0.036, 0.126), [0.0055, 0.0055, 0.003], 6, 5);
  }
  ball(eyes, '#e9808c', rel(0, -0.083, 0.15), [0.022, 0.011, 0.026], 10, 7);
  const open = eyes.mesh(fur, head);
  open.visible = false;

  const tagTex = sprite(T, 256, 64, (g) => {
    g.font = '600 34px "Helvetica Neue", Arial, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    const w = Math.min(250, g.measureText(NAME).width + 30);
    g.fillStyle = 'rgba(10,8,2,0.55)';
    g.beginPath();
    g.roundRect((256 - w) / 2, 9, w, 46, 12);
    g.fill();
    g.fillStyle = '#f4ead0';
    g.fillText(NAME, 128, 33);
  });
  const tag = new T.Sprite(new T.SpriteMaterial({ map: tagTex, transparent: true, depthWrite: false, fog: false }));
  tag.scale.set(0.64, 0.16, 1);
  const tagAt = new T.Vector3(0.07, 0.78, 0.08).applyMatrix4(place);
  tag.position.copy(tagAt);
  room.group.add(tag);

  const zTex = sprite(T, 64, 64, (g) => {
    g.font = '700 54px Fredoka, Nunito, system-ui, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.lineWidth = 7;
    g.strokeStyle = 'rgba(20,30,60,0.7)';
    g.strokeText('z', 32, 32);
    g.fillStyle = '#e8f2ff';
    g.fillText('z', 32, 32);
  });
  const snores = motes(T, 3, zTex, 0.15, room.group);
  const heartTex = sprite(T, 64, 64, (g) => {
    g.fillStyle = '#ff5c7a';
    g.beginPath();
    g.moveTo(32, 56);
    g.bezierCurveTo(-6, 30, 8, 2, 32, 20);
    g.bezierCurveTo(56, 2, 70, 30, 32, 56);
    g.fill();
    g.fillStyle = 'rgba(255,255,255,0.7)';
    g.beginPath();
    g.ellipse(20, 22, 6, 4, -0.6, 0, PI * 2);
    g.fill();
  });
  const hearts = motes(T, 6, heartTex, 0.085, room.group);
  hearts.points.visible = false;

  if (lamp) ctx.glow({ at: [x + Math.sin(face) * 0.45, 1.05, z + Math.cos(face) * 0.45], color: '#ffdcb4', power: lamp, range: 1.8 });
  room.solid(x - 0.6, 0, z - 0.55, x + 0.6, 1.1, z + 0.55);

  let awake = 0;
  let petting = 0;
  let wake = 0;
  let stroke = 0;
  let quiet = 0;
  let yaw = 0;
  let pitch = 0;
  let clock = Math.random() * 10;
  let twitch = 0;
  let nextTwitch = 2.5;
  let blink = 2;
  const headAt = new T.Vector3();
  const rest = head.position.clone();
  const chin = [[0, -0.094, 0.11], [0, -0.062, 0.172], [0.055, -0.082, 0.11], [-0.055, -0.082, 0.11], [0, -0.108, 0.06], [0.085, -0.075, 0.05], [-0.085, -0.075, 0.05]].map(([dx, dy, dz]) => new T.Vector3(...rel(dx, dy, dz)));
  const point = new T.Vector3();
  let watch = null;
  let peek = 0;

  const chinLow = () => {
    head.updateMatrix();
    let low = Infinity;
    for (const c of chin) {
      point.copy(c).applyMatrix4(head.matrix);
      if (overBone(point.x, point.z)) low = Math.min(low, point.y);
    }
    return low;
  };
  head.rotation.set(0.06, -0.14, 0.16, 'YXZ');
  const resting = chinLow();

  const crown = (out) => {
    const rub = Math.sin(clock * 5.5);
    head.updateWorldMatrix(true, false);
    return head.localToWorld(out.set(rub * 0.012, HC[1] + 0.172, HC[2] - 0.02 + rub * 0.042));
  };
  const mine = (out) => (Math.hypot(stage.player.x - x, stage.player.z - z) > NEAR ? null : crown(out));

  function stir(near) {
    awake = AWAKE_FOR;
    petting = PET_FOR;
    if (near && quiet <= 0) { quiet = 1.4; sound.play('quincypet'); }
  }

  function pet() {
    if (!stage.pet(mine)) return;
    if (awake <= 0) toast('🐶 Quincy wakes up and wags.', 'info', 1800);
    watch = null;
    peek = 0.55;
    stir(true);
  }

  stage.presence.on('pet', (other) => {
    if (Math.hypot(other.x - x, other.z - z) > NEAR) return;
    other.person.pet(crown);
    if (petting <= 0) watch = other;
    stir(Math.hypot(stage.player.x - x, stage.player.z - z) < 7);
  });

  function lookAtHer(dt) {
    const { camera } = stage.engine;
    const { look } = stage.controls;
    const dx = headAt.x - stage.player.x;
    const dz = headAt.z - stage.player.z;
    const tall = (camera.fov * PI) / 360;
    const wide = Math.atan(Math.tan(tall) * camera.aspect);
    const down = Math.atan2(headAt.y - camera.position.y, Math.hypot(dx, dz)) + tall * 0.4;
    if (look.pitch > down) look.pitch += (down - look.pitch) * ease(dt, 8);
    const off = Math.atan2(Math.sin(Math.atan2(-dx, -dz) - look.yaw), Math.cos(Math.atan2(-dx, -dz) - look.yaw));
    const over = Math.abs(off) - wide * 0.45;
    if (over > 0) look.yaw += Math.sign(off) * over * ease(dt, 8);
  }

  function update(dt) {
    clock += dt;
    awake = Math.max(0, awake - dt);
    petting = Math.max(0, petting - dt);
    quiet = Math.max(0, quiet - dt);
    wake += ((awake > 0 ? 1 : 0) - wake) * ease(dt, awake > 0 ? 4.5 : 1.7);
    stroke += ((petting > 0 ? 1 : 0) - stroke) * ease(dt, 7);
    const sleep = 1 - wake;

    const breath = Math.sin(clock * 1.7);
    chest.scale.set(1 + breath * 0.012 * sleep, 1 + breath * 0.038 * (0.5 + sleep * 0.5), 1 + breath * 0.014 * sleep);

    const eye = watch ? point.set(watch.x, watch.y + 1.1, watch.z) : stage.engine.camera.position;
    let wantYaw = yaw;
    let wantPitch = pitch;
    if (awake > 0) {
      const dx = eye.x - (x + Math.cos(face) * rest.x + Math.sin(face) * rest.z);
      const dz = eye.z - (z - Math.sin(face) * rest.x + Math.cos(face) * rest.z);
      const lx = dx * Math.cos(face) - dz * Math.sin(face);
      const lz = dx * Math.sin(face) + dz * Math.cos(face);
      wantYaw = clamp(Math.atan2(lx, lz), -1.8, 1.8);
      wantPitch = clamp(-Math.atan2(eye.y - 0.5, Math.hypot(dx, dz)) * 0.8, -0.72, 0.2);
    }
    yaw += (wantYaw - yaw) * ease(dt, 5);
    pitch += (wantPitch - pitch) * ease(dt, 5);
    head.position.set(rest.x - wake * 0.02, rest.y + wake * RAISE + breath * 0.005 * sleep, rest.z);
    head.rotation.set(
      0.06 * sleep + pitch * wake - stroke * 0.05 * Math.abs(Math.sin(clock * 6)),
      -0.14 * sleep + yaw * wake,
      0.16 * sleep + (0.14 + Math.sin(clock * 0.9) * 0.06) * wake,
      'YXZ',
    );
    const under = resting - 0.004 - chinLow();
    if (under > 0) head.position.y += under;

    if ((nextTwitch -= dt) <= 0) { nextTwitch = 2.8 + Math.random() * 4.5; twitch = 0.45; }
    twitch = Math.max(0, twitch - dt);
    const flick = Math.sin((twitch / 0.45) * PI * 3) * (twitch / 0.45);
    ear.rotation.set(flick * 0.18, 0, Math.abs(flick) * 0.45 + wake * 0.12);

    blink -= dt;
    if (blink < -0.13) blink = 1.6 + Math.random() * 2.6;
    const looking = wake > 0.45 && blink > 0;
    open.visible = looking;
    shut.visible = !looking;

    const wag = Math.sin(clock * 13);
    tail.rotation.set(-wake * (0.92 + 0.1 * wag), wake * (-0.62 + 0.42 * wag), 0, 'YXZ');

    head.updateWorldMatrix(true, false);
    head.localToWorld(headAt.set(...HC));
    tag.position.y = tagAt.y + wake * 0.08 + stroke * 0.2;

    const dreaming = sleep > 0.6;
    snores.points.visible = dreaming;
    if (dreaming) {
      for (let i = 0; i < 3; i++) {
        const u = (clock * 0.26 + i / 3) % 1;
        snores.set(i, headAt.x + Math.cos(face) * (0.1 + u * 0.22) + Math.sin(u * 6 + i) * 0.025, headAt.y + 0.13 + u * 0.46, headAt.z - Math.sin(face) * (0.1 + u * 0.22), Math.sin(u * PI) * (sleep - 0.6) * 2.5);
      }
      snores.done();
    }

    hearts.points.visible = stroke > 0.02;
    if (hearts.points.visible) {
      for (let i = 0; i < 6; i++) {
        const u = (clock * 0.55 + i / 6) % 1;
        hearts.set(i, headAt.x + Math.sin(i * 2.4) * (0.17 + u * 0.08), headAt.y + 0.08 + u * 0.55, headAt.z + Math.cos(i * 2.4) * 0.15, (1 - u) * stroke);
      }
      hearts.done();
    }

    if (peek > 0 && !stage.driving) { peek -= dt; lookAtHer(dt); }
  }

  room.spot({ x, y: 0.5, z, r: 1.8, label: 'Pet Quincy', use: pet });
  stage.onDispose(stage.engine.onUpdate((dt) => {
    if (Math.hypot(stage.player.x - x, stage.player.z - z) > 18) return;
    update(dt);
  }));
  update(0);

  const api = { x, z, pet, get awake() { return awake > 0; } };
  stage.quincy = api;
  return api;
}
