import { cellLit } from './world.js';

const PI = Math.PI;
const GLOW = 0.75;

export const ELF = { jacket: 0x1e6b37, pants: 0x8f1b24, sleeve: 0x1e6b37, glove: 0x6e1218 };

function merge(T, parts) {
  const pos = []; const nor = [];
  for (const g of parts) {
    const flat = g.index ? g.toNonIndexed() : g;
    for (const v of flat.attributes.position.array) pos.push(v);
    for (const v of flat.attributes.normal.array) nor.push(v);
    if (flat !== g) flat.dispose();
    g.dispose();
  }
  const out = new T.BufferGeometry();
  out.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new T.Float32BufferAttribute(nor, 3));
  return out;
}

function rod(T, a, b, ra, rb) {
  const A = new T.Vector3(...a); const B = new T.Vector3(...b);
  const d = B.clone().sub(A);
  const g = new T.CylinderGeometry(rb, ra, d.length(), 8);
  g.applyQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), d.normalize()));
  g.translate(...A.add(B).multiplyScalar(0.5).toArray());
  return g;
}

function ball(T, at, r) {
  const g = new T.SphereGeometry(r, 10, 8);
  g.translate(...at);
  return g;
}

function bell(T, at, r) {
  const lip = new T.TorusGeometry(r * 0.86, r * 0.2, 6, 14);
  lip.rotateX(PI / 2);
  lip.translate(at[0], at[1] - r * 0.55, at[2]);
  return [ball(T, at, r), lip];
}

const flat = (T, U, color, extra = {}) => {
  const m = new T.MeshStandardMaterial({ color, roughness: 0.75, ...extra });
  return U ? cellLit(m, U) : m;
};

function mesh(T, parts, mat, parent) {
  const m = new T.Mesh(merge(T, parts), mat);
  m.castShadow = false;
  m.frustumCulled = false;
  parent.add(m);
  return m;
}

function antlerSet(T) {
  const horn = []; const tips = []; const band = []; const bells = [];
  for (const s of [-1, 1]) {
    const at = (x, y, z) => [s * x, y, z];
    const root = at(0.09, 0.21, 0); const low = at(0.22, 0.37, 0.05); const mid = at(0.4, 0.49, 0.06);
    const high = at(0.5, 0.68, 0.01); const top = at(0.47, 0.84, -0.09);
    horn.push(rod(T, root, low, 0.048, 0.038), rod(T, low, mid, 0.038, 0.031), rod(T, mid, high, 0.031, 0.022), rod(T, high, top, 0.022, 0.013));
    for (const [c, r] of [[low, 0.041], [mid, 0.034], [high, 0.024], [top, 0.013]]) horn.push(ball(T, c, r));
    const tine = (from, bend, tip, r) => {
      horn.push(rod(T, from, bend, r, r * 0.6), ball(T, bend, r * 0.6));
      tips.push(rod(T, bend, tip, r * 0.6, 0.001));
    };
    tine(low, at(0.2, 0.42, -0.11), at(0.15, 0.57, -0.2), 0.026);
    tine(mid, at(0.38, 0.68, 0), at(0.29, 0.81, -0.07), 0.024);
    tine(mid, at(0.58, 0.52, 0.03), at(0.73, 0.64, -0.04), 0.025);
    tine(high, at(0.65, 0.73, 0.06), at(0.74, 0.9, 0.02), 0.019);
    tine(high, at(0.45, 0.76, 0.09), at(0.36, 0.86, 0.14), 0.015);
    tips.push(rod(T, top, at(0.38, 0.95, -0.19), 0.013, 0.001));
    for (const from of [mid, at(0.58, 0.52, 0.03)]) {
      const hang = [from[0], from[1] - 0.065, from[2] - 0.016];
      band.push(rod(T, from, hang, 0.008, 0.008));
      bells.push(...bell(T, hang, 0.028));
    }
  }
  const arc = [];
  for (let i = 0; i <= 14; i++) {
    const a = PI * (0.1 + (0.8 * i) / 14);
    arc.push([Math.cos(a) * 0.222, Math.sin(a) * 0.255, 0]);
  }
  for (let i = 1; i < arc.length; i++) band.push(rod(T, arc[i - 1], arc[i], 0.013, 0.013), ball(T, arc[i], 0.013));
  return { horn, tips, band, bells };
}

function redNose(T, parent, r) {
  const mat = new T.MeshStandardMaterial({ color: 0xc0101a, roughness: 0.35, emissive: 0xff1a10, emissiveIntensity: GLOW });
  const nose = new T.Mesh(new T.SphereGeometry(r, 16, 12), mat);
  nose.castShadow = false;
  nose.frustumCulled = false;
  const at = new T.Vector3(); const eye = new T.Vector3();
  nose.onBeforeRender = (_renderer, _scene, camera) => {
    const d = at.setFromMatrixPosition(nose.matrixWorld).distanceTo(eye.setFromMatrixPosition(camera.matrixWorld));
    mat.emissiveIntensity = GLOW * Math.max(0, Math.min(1, (12 - d) / 6));
  };
  parent.add(nose);
  return nose;
}

function antlerGroup(T, parent) {
  const group = new T.Group();
  const { horn, tips, band, bells } = antlerSet(T);
  mesh(T, horn, new T.MeshStandardMaterial({ color: 0x2b1a12, roughness: 0.65 }), group);
  mesh(T, tips, new T.MeshStandardMaterial({ color: 0xd8ccb0, roughness: 0.45 }), group);
  mesh(T, band, new T.MeshStandardMaterial({ color: 0x6e0d18, roughness: 0.6 }), group);
  mesh(T, bells, new T.MeshStandardMaterial({ color: 0x9a7420, roughness: 0.35, metalness: 0.55 }), group);
  parent.add(group);
  return group;
}

export function headAntlers(T, headG) {
  const group = antlerGroup(T, headG);
  const nose = redNose(T, headG, 0.033);
  let on = false;
  const out = {
    group,
    nose,
    get on() { return on; },
    show(v) {
      on = Boolean(v);
      group.visible = on;
      nose.visible = on;
    },
    fit(fun, type) {
      const lift = type === 'lord' ? 0.05 : 0;
      if (fun) {
        group.position.set(0, lift, 0); group.scale.set(1.2, 1.05, 1.15);
        nose.position.set(0, -0.004, -0.318); nose.scale.setScalar(1.3);
      } else {
        group.position.set(0, 0.13 + lift, 0.025); group.scale.set(1, 1, 1);
        nose.position.set(0, -0.042, -0.232); nose.scale.setScalar(1);
      }
    },
  };
  out.fit(false);
  out.show(false);
  return out;
}

export function ballAntlers(T, verity) {
  const holder = new T.Group();
  verity.root.add(holder);
  const group = antlerGroup(T, holder);
  group.scale.set(1.17, 1.02, 1.17);
  const nose = redNose(T, verity.body, 0.032);
  nose.position.set(0, -0.004, -0.256);
  const update = verity.update;
  verity.update = (...args) => {
    const landed = update(...args);
    holder.position.copy(verity.body.position);
    holder.scale.copy(verity.body.scale);
    return landed;
  };
  let on = false;
  const out = {
    group,
    nose,
    get on() { return on; },
    show(v) {
      on = Boolean(v);
      holder.visible = on;
      nose.visible = on;
    },
  };
  out.show(false);
  return out;
}

export function makeElf(T, U, { body, headG, legs, forearms }) {
  const green = flat(T, U, ELF.jacket);
  const red = flat(T, U, 0xa31d27);
  const gold = flat(T, U, 0xd9a429, { roughness: 0.4, metalness: 0.35 });
  const dark = flat(T, U, 0x1a1512);
  const made = [];
  const add = (parts, mat, parent) => { const m = mesh(T, parts, mat, parent); made.push(m); return m; };

  const hat = new T.Group();
  hat.position.set(0, 0.185, 0.01); hat.rotation.x = -0.18;
  headG.add(hat);
  const cone = new T.ConeGeometry(0.11, 0.17, 14, 1, false);
  cone.translate(0, 0.085, 0);
  add([cone, rod(T, [0, 0.12, 0], [0.05, 0.22, 0.04], 0.042, 0.022), rod(T, [0.05, 0.22, 0.04], [0.125, 0.205, 0.08], 0.022, 0.008)], green, hat);
  const brim = new T.TorusGeometry(0.108, 0.022, 8, 20);
  brim.rotateX(PI / 2);
  add([brim], red, hat);
  add(bell(T, [0.135, 0.185, 0.085], 0.03), gold, hat);

  const collar = [];
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * PI * 2;
    const x = Math.sin(a); const z = -Math.cos(a);
    collar.push(rod(T, [x * 0.1, 1.53, z * 0.07], [x * 0.19, 1.43, z * 0.135], 0.036, 0.002));
  }
  add(collar, red, body);
  const belt = new T.CylinderGeometry(0.174, 0.17, 0.055, 24, 1, true);
  belt.scale(1.1, 1, 0.72);
  belt.translate(0, 1.0, 0);
  add([belt], dark, body);
  const buckle = new T.BoxGeometry(0.07, 0.055, 0.016);
  buckle.translate(0, 1.0, -0.128);
  add([buckle, ball(T, [0, 1.15, -0.128], 0.016), ball(T, [0, 1.28, -0.127], 0.016)], gold, body);

  for (const pivot of legs) {
    const foot = new T.SphereGeometry(1, 12, 10);
    foot.scale(0.062, 0.048, 0.12);
    foot.translate(0, -0.832, -0.04);
    add([foot, rod(T, [0, -0.84, -0.12], [0, -0.825, -0.2], 0.038, 0.02), rod(T, [0, -0.825, -0.2], [0, -0.765, -0.228], 0.02, 0.006)], green, pivot);
    const cuff = new T.CylinderGeometry(0.076, 0.074, 0.06, 12, 1, true);
    cuff.translate(0, -0.77, 0);
    add([cuff], red, pivot);
    add(bell(T, [0, -0.762, -0.236], 0.022), gold, pivot);
  }
  for (const lo of forearms) {
    const cuff = new T.CylinderGeometry(0.056, 0.054, 0.2, 12, 1, true);
    cuff.translate(0, 0.34, 0);
    add([cuff], red, lo);
  }

  const out = { hat, show(v) { hat.visible = v; for (const m of made) m.visible = v; }, materials: [green, red, gold, dark] };
  out.show(false);
  return out;
}

export function makeCrown(T, U, { headG }) {
  const gold = flat(T, U, 0xf0bf2a, { roughness: 0.32, metalness: 0.2, emissive: 0x4a3200 });
  const ruby = flat(T, U, 0xd4121f, { roughness: 0.25, emissive: 0x70040a });
  const emerald = flat(T, U, 0x14b34a, { roughness: 0.25, emissive: 0x04481c });
  const grey = flat(T, U, 0x7f8ea0);
  const cream = flat(T, U, 0xe8e2d0);
  const beakCol = flat(T, U, 0xe8962a);
  const dark = flat(T, U, 0x15110f);
  const group = new T.Group();
  group.position.set(0, 0.17, 0.012); group.rotation.x = 0.06;
  headG.add(group);
  const R = 0.106; const H = 0.055;
  const goldP = []; const reds = []; const greens = []; const birdP = []; const bellyP = []; const beakP = []; const eyeP = [];

  const band = new T.CylinderGeometry(R, R * 0.97, H, 20, 1, true);
  band.translate(0, H / 2, 0);
  goldP.push(band);
  for (const y of [0.004, H - 0.004]) {
    const ring = new T.TorusGeometry(R * (y < H / 2 ? 0.975 : 1.0), 0.0075, 6, 20);
    ring.rotateX(PI / 2); ring.translate(0, y, 0);
    goldP.push(ring);
  }
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * PI * 2 + PI / 6;
    const x = Math.sin(a); const z = -Math.cos(a);
    const tooth = new T.ConeGeometry(0.02, 0.058, 4, 1);
    tooth.rotateY(a); tooth.translate(x * R * 0.99, H + 0.026, z * R * 0.99);
    goldP.push(tooth);
    goldP.push(ball(T, [x * R * 0.99, H + 0.058, z * R * 0.99], 0.0095));
  }
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * PI * 2;
    const x = Math.sin(a); const z = -Math.cos(a);
    const gem = ball(T, [x * R * 1.0, H * 0.5, z * R * 1.0], 0.0125);
    (i % 2 ? greens : reds).push(gem);
  }
  const apex = [0, H + 0.105, 0.002];
  for (const a of [0, PI / 2, PI, PI * 1.5]) {
    const x = Math.sin(a); const z = -Math.cos(a);
    let prev = [x * R * 0.96, H, z * R * 0.96];
    for (let k = 1; k <= 5; k++) {
      const t = (k / 5) * (PI / 2);
      const q = [x * R * 0.96 * Math.cos(t), H + (apex[1] - H) * Math.sin(t), z * R * 0.96 * Math.cos(t)];
      goldP.push(rod(T, prev, q, 0.0078, 0.0078), ball(T, q, 0.0078));
      prev = q;
    }
  }
  goldP.push(ball(T, apex, 0.012));

  const bx = 0; const by = apex[1] + 0.034; const bz = 0.002;
  const body = new T.SphereGeometry(1, 12, 9);
  body.scale(0.026, 0.026, 0.044); body.rotateX(-0.25); body.translate(bx, by, bz);
  birdP.push(body);
  const head = ball(T, [bx, by + 0.026, bz - 0.036], 0.0185);
  birdP.push(head);
  birdP.push(rod(T, [bx, by + 0.008, bz + 0.03], [bx, by - 0.006, bz + 0.086], 0.017, 0.007));
  const belly = new T.SphereGeometry(1, 10, 8);
  belly.scale(0.02, 0.016, 0.034); belly.translate(bx, by - 0.012, bz - 0.01);
  bellyP.push(belly);
  const beak = new T.ConeGeometry(0.0085, 0.028, 6);
  beak.rotateX(-PI / 2); beak.translate(bx, by + 0.022, bz - 0.067);
  beakP.push(beak);
  for (const s of [-1, 1]) eyeP.push(ball(T, [s * 0.0125, by + 0.032, bz - 0.047], 0.0046));
  const foot = [];
  for (const s of [-1, 1]) foot.push(rod(T, [s * 0.011, by - 0.022, bz - 0.01], [s * 0.011, by - 0.034, bz - 0.01], 0.003, 0.003));

  for (const [parts, mat] of [
    [goldP.concat(foot), gold],
    [reds, ruby], [greens, emerald], [birdP, grey], [bellyP, cream], [beakP, beakCol], [eyeP, dark],
  ]) mesh(T, parts, mat, group);
  const out = { group, show(v) { group.visible = Boolean(v); }, materials: [gold, ruby, emerald, grey, cream, beakCol, dark] };
  out.show(false);
  return out;
}

export const SHIRT = { cloth: 0xf4f5f7, sleeve: 0xf4f5f7, glove: 0x1d1e21 };
export const CAP = { red: '#c8102e', redHex: 0xc8102e };

const paints = new Map();
function paint(kind, w, h, draw) {
  if (typeof document === 'undefined') return null;
  if (!paints.has(kind)) {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    draw(c.getContext('2d'), w, h);
    paints.set(kind, c);
  }
  return paints.get(kind);
}

export function flagCanvas() {
  return paint('flag', 440, 320, (g, w, h) => {
    const u = w / 220;
    const blue = '#0038b8';
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, w, h);
    g.fillStyle = blue;
    g.fillRect(0, 15 * u, w, 25 * u);
    g.fillRect(0, 120 * u, w, 25 * u);
    const cx = 110 * u; const cy = 80 * u;
    const outer = 34.5 * u; const inner = (17.25 - 5.5) * 2 * u;
    const tri = (r, up) => {
      for (let i = 0; i < 3; i++) {
        const a = (up ? -PI / 2 : PI / 2) + (i * 2 * PI) / 3;
        const x = cx + Math.cos(a) * r; const y = cy + Math.sin(a) * r;
        if (i === 0) g.moveTo(x, y); else g.lineTo(x, y);
      }
      g.closePath();
    };
    for (const up of [true, false]) {
      g.beginPath();
      tri(outer, up);
      tri(inner, up);
      g.fill('evenodd');
    }
  });
}

export function capCanvas() {
  return paint('cap', 512, 256, (g, w, h) => {
    g.fillStyle = CAP.red; g.fillRect(0, 0, w, h);
    g.fillStyle = '#ffffff';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    const line = (text, y, size) => {
      let s = size;
      do { g.font = `900 ${s}px "Arial Black", "Helvetica Neue", Arial, sans-serif`; s -= 2; } while (g.measureText(text).width > w * 0.9 && s > 20);
      g.fillText(text, w / 2, y);
    };
    line('MAKE AMERICA', h * 0.36, 78);
    line('GREAT AGAIN', h * 0.7, 78);
  });
}

function canvasTex(T, canvas) {
  const t = new T.CanvasTexture(canvas);
  t.colorSpace = T.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

export function makeShirt(T, U, { body }) {
  const canvas = flagCanvas();
  const map = canvas ? canvasTex(T, canvas) : null;
  const front = flat(T, U, 0xffffff, { roughness: 0.85, map, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const L = 1.5;
  const geo = new T.CylinderGeometry(0.1745, 0.1745, 0.25, 16, 1, true, PI - L / 2, L);
  geo.scale(1.1, 1, 0.7);
  const panel = new T.Mesh(geo, front);
  panel.position.y = 1.25;
  panel.castShadow = false;
  body.add(panel);
  const out = { panel, show(v) { panel.visible = Boolean(v); }, materials: [front], textures: map ? [map] : [] };
  out.show(false);
  return out;
}

export function makeCap(T, U, { headG }) {
  const red = flat(T, U, CAP.redHex, { roughness: 0.8 });
  const canvas = capCanvas();
  const map = canvas ? canvasTex(T, canvas) : null;
  const face = flat(T, U, 0xffffff, { roughness: 0.8, map, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const group = new T.Group();
  group.position.set(0, 0.128, 0.004);
  group.rotation.x = -0.08;
  headG.add(group);
  const R = 0.123;
  const dome = new T.Mesh(new T.SphereGeometry(R, 20, 10, 0, PI * 2, 0, PI / 2), red);
  dome.scale.set(1, 1.02, 1.04);
  const L = 1.7;
  const panel = new T.Mesh(new T.SphereGeometry(R + 0.0015, 16, 8, PI * 1.5 - L / 2, L, 0.5, PI / 2 - 0.52), face);
  panel.scale.copy(dome.scale);
  const brimG = new T.CylinderGeometry(R * 0.98, R * 0.98, 0.012, 20, 1, false, PI / 2, PI);
  brimG.scale(1, 1, 0.95);
  const brim = new T.Mesh(brimG, red);
  brim.position.set(0, 0.01, -0.04);
  brim.rotation.x = -0.16;
  const button = new T.Mesh(new T.SphereGeometry(0.011, 8, 6), red);
  button.position.y = R * 1.02;
  group.add(dome, panel, brim, button);
  group.traverse((o) => { if (o.isMesh) { o.castShadow = false; o.frustumCulled = false; } });
  const out = { group, show(v) { group.visible = Boolean(v); }, materials: [red, face], textures: map ? [map] : [] };
  out.show(false);
  return out;
}
