// Verity — builds the 31st floor of Brightwell Labs in Three.js from the shared description (office.js): floors,
// the drop ceiling, walls with real openings, glass meeting rooms, the curtain wall onto the city in the rain,
// doors, switches, light panels, his cameras, his cores, the furniture, and every screen in the building (all of
// them showing his face). Static geometry is merged per material, so the floor is a few dozen draw calls.

import * as O from './office.js';
import { FACE_GLSL } from './face.js';
import { makePrototype } from './figures.js';
import { furnish } from './furniture.js';

const { W, D, CEIL, DOOR_H, SILL, WIN_TOP, ROOMS, WALLS, DOORS } = O;
const PI = Math.PI;

// ---------------------------------------------------------------- helpers
export class Batch {
  constructor(T) { this.T = T; this.parts = new Map(); }

  add(geo, mat, matrix) {
    const T = this.T;
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    if (matrix) g.applyMatrix4(matrix);
    if (!g.attributes.normal) g.computeVertexNormals();
    if (!g.attributes.uv) g.setAttribute('uv', new T.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    const list = this.parts.get(mat) || [];
    list.push(g);
    this.parts.set(mat, list);
  }

  build(parent) {
    const T = this.T;
    for (const [mat, list] of this.parts) {
      let n = 0;
      for (const g of list) n += g.attributes.position.count;
      const pos = new Float32Array(n * 3); const nor = new Float32Array(n * 3); const uv = new Float32Array(n * 2);
      let o = 0;
      for (const g of list) {
        pos.set(g.attributes.position.array, o * 3);
        nor.set(g.attributes.normal.array, o * 3);
        uv.set(g.attributes.uv.array, o * 2);
        o += g.attributes.position.count;
        g.dispose();
      }
      const geo = new T.BufferGeometry();
      geo.setAttribute('position', new T.BufferAttribute(pos, 3));
      geo.setAttribute('normal', new T.BufferAttribute(nor, 3));
      geo.setAttribute('uv', new T.BufferAttribute(uv, 2));
      geo.computeBoundingSphere();
      const mesh = new T.Mesh(geo, mat);
      mesh.castShadow = !mat.userData.noCast;
      mesh.receiveShadow = !mat.userData.noReceive;
      mesh.matrixAutoUpdate = false;
      mesh.updateMatrix();
      if (mat.transparent) mesh.renderOrder = 2;
      parent.add(mesh);
    }
    this.parts.clear();
  }
}

/** Materials from the texture library (cached), UVs in metres. */
export class Mats {
  constructor(T, lib) { this.T = T; this.lib = lib; this.cache = new Map(); }

  get(key, o = {}) {
    const ck = `${key}|${JSON.stringify(o)}`;
    if (this.cache.has(ck)) return this.cache.get(ck);
    const T = this.T;
    const t = this.lib.get(key);
    if (!t.repeatSet && !t.stretch) {
      for (const m of [t.map, t.normalMap, t.roughnessMap]) if (m) m.repeat.set(1 / t.metres, 1 / t.metres);
      t.repeatSet = true;
    }
    const m = new T.MeshStandardMaterial({
      map: t.map, normalMap: t.normalMap, roughnessMap: t.roughnessMap,
      roughness: o.rough ?? 1, metalness: o.metal ?? 0, normalScale: new T.Vector2(o.ns ?? 0.9, o.ns ?? 0.9),
      side: o.double ? T.DoubleSide : T.FrontSide,
    });
    if (o.color) m.color.set(o.color);
    if (o.noCast) m.userData.noCast = true;
    this.cache.set(ck, m);
    return m;
  }

  plain(color, o = {}) {
    const ck = `plain|${color}|${JSON.stringify(o)}`;
    if (this.cache.has(ck)) return this.cache.get(ck);
    const T = this.T;
    const m = new T.MeshStandardMaterial({ color, roughness: o.rough ?? 0.6, metalness: o.metal ?? 0, side: o.double ? T.DoubleSide : T.FrontSide });
    if (o.transparent) { m.transparent = true; m.opacity = o.opacity ?? 0.4; m.depthWrite = false; m.userData.noCast = true; }
    if (o.emissive) { m.emissive.set(o.emissive); m.emissiveIntensity = o.ei ?? 1; }
    if (o.noCast) m.userData.noCast = true;
    this.cache.set(ck, m);
    return m;
  }

  /** A fresh (unshared) emissive material for something that switches on and off. */
  glow(color, emissive, o = {}) {
    const T = this.T;
    const m = new T.MeshStandardMaterial({ color, roughness: o.rough ?? 0.4, metalness: 0, emissive, emissiveIntensity: o.ei ?? 0, map: o.map || null, emissiveMap: o.map || null });
    if (o.transparent) { m.transparent = true; m.opacity = o.opacity ?? 0.8; m.depthWrite = false; }
    if (o.alphaTest) m.alphaTest = o.alphaTest;
    m.userData.noCast = true;
    return m;
  }

  textured(map, o = {}) {
    const T = this.T;
    const m = new T.MeshStandardMaterial({ map, roughness: o.rough ?? 0.7, metalness: o.metal ?? 0, side: o.double ? T.DoubleSide : T.FrontSide, transparent: Boolean(o.transparent), alphaTest: o.alphaTest ?? 0 });
    if (o.emissive) { m.emissive.set(o.emissive); m.emissiveMap = map; m.emissiveIntensity = o.ei ?? 1; }
    return m;
  }
}

export function m4(T, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
  return new T.Matrix4().compose(new T.Vector3(x, y, z), new T.Quaternion().setFromEuler(new T.Euler(rx, ry, rz, 'YXZ')), new T.Vector3(sx, sy, sz));
}
/** BoxGeometry with UVs in metres (so tiled textures keep their real size). */
export function box(T, w, h, d) {
  const g = new T.BoxGeometry(w, h, d);
  const uv = g.attributes.uv;
  const dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  for (let f = 0; f < 6; f++) for (let k = 0; k < 4; k++) { const i = f * 4 + k; uv.setXY(i, uv.getX(i) * dims[f][0], uv.getY(i) * dims[f][1]); }
  return g;
}
export function cyl(T, rt, rb, h, seg = 16) {
  const g = new T.CylinderGeometry(rt, rb, h, seg);
  const uv = g.attributes.uv;
  const c = PI * (rt + rb);
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * c, uv.getY(i) * h);
  return g;
}
export function sphere(T, r, ws = 16, hs = 12) {
  const g = new T.SphereGeometry(r, ws, hs);
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 2 * PI * r, uv.getY(i) * PI * r);
  return g;
}
export function lathe(T, pts, seg = 20) {
  const g = new T.LatheGeometry(pts.map(([r, y]) => new T.Vector2(r, y)), seg);
  const uv = g.attributes.uv;
  const rmax = Math.max(...pts.map((p) => p[0])); const h = Math.max(...pts.map((p) => p[1])) - Math.min(...pts.map((p) => p[1]));
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 2 * PI * rmax, uv.getY(i) * h);
  return g;
}
/** Two triangles p0 p1 p2 / p0 p2 p3 with the given UVs. */
export function quad(T, p, uvs) {
  const g = new T.BufferGeometry();
  const P = [p[0], p[1], p[2], p[0], p[2], p[3]].flat();
  const U = [uvs[0], uvs[1], uvs[2], uvs[0], uvs[2], uvs[3]].flat();
  g.setAttribute('position', new T.Float32BufferAttribute(P, 3));
  g.setAttribute('uv', new T.Float32BufferAttribute(U, 2));
  g.computeVertexNormals();
  return g;
}
/** A vertical wall rectangle. axis 'x' = plane z = at (span in x); 'z' = plane x = at (span in z). dir ±1 = facing. */
export function wallQuad(T, axis, at, a, b, y0, y1, dir) {
  if (axis === 'x') {
    if (dir > 0) return quad(T, [[a, y0, at], [b, y0, at], [b, y1, at], [a, y1, at]], [[a, y0], [b, y0], [b, y1], [a, y1]]);
    return quad(T, [[b, y0, at], [a, y0, at], [a, y1, at], [b, y1, at]], [[-b, y0], [-a, y0], [-a, y1], [-b, y1]]);
  }
  if (dir > 0) return quad(T, [[at, y0, b], [at, y0, a], [at, y1, a], [at, y1, b]], [[-b, y0], [-a, y0], [-a, y1], [-b, y1]]);
  return quad(T, [[at, y0, a], [at, y0, b], [at, y1, b], [at, y1, a]], [[a, y0], [b, y0], [b, y1], [a, y1]]);
}
export function rectXZ(T, x0, z0, x1, z1, y, up = true) {
  const A = [x0, y, z0]; const B = [x0, y, z1]; const C = [x1, y, z1]; const Dd = [x1, y, z0];
  const uA = [x0, -z0]; const uB = [x0, -z1]; const uC = [x1, -z1]; const uD = [x1, -z0];
  return up ? quad(T, [A, B, C, Dd], [uA, uB, uC, uD]) : quad(T, [A, Dd, C, B], [uA, uD, uC, uB]);
}

// ------------------------------------------------------------- shaders
/**
 * Every screen in the building shows his face, and his eyes follow whoever is looking at it. About one screen in
 * five is asleep, until the night: then they all wake, and the face changes.
 */
export function screenMaterial(T) {
  return new T.ShaderMaterial({
    uniforms: {
      time: { value: 0 }, mood: { value: 1 }, brow: { value: 0 }, blink: { value: 0 }, open: { value: 0 }, grit: { value: 0 },
      night: { value: 0 }, on: { value: 1 }, glitch: { value: 0 }, bright: { value: 1.6 }, yellow: { value: 0 },
    },
    vertexShader: 'varying vec2 vUv; varying vec3 vW; void main(){ vUv = uv; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: `
      uniform float time; uniform float mood; uniform float brow; uniform float blink; uniform float open; uniform float grit;
      uniform float night; uniform float on; uniform float glitch; uniform float bright; uniform float yellow;
      varying vec2 vUv; varying vec3 vW;
      ${FACE_GLSL}
      void main(){
        float kind = vfHash(floor(vW.xz * 2.3) + 0.5);
        if (on < 0.5 || (kind < 0.2 && night < 0.5 && yellow < 0.5)) {
          // asleep: black glass, a faint reflection, a standby light in the corner
          float sb = (1.0 - smoothstep(0.004, 0.008, length((vUv - vec2(0.96, 0.05)) * vec2(1.6, 1.0)))) * on;
          gl_FragColor = vec4(vec3(0.006, 0.007, 0.009) + vec3(0.012) * vUv.y + vec3(0.9, 0.5, 0.1) * sb, 1.0);
          return;
        }
        vec3 dpx = dFdx(vW); vec3 dpy = dFdy(vW); vec2 dux = dFdx(vUv); vec2 duy = dFdy(vUv);
        float det = dux.x * duy.y - dux.y * duy.x;
        vec3 tu = (dpx * duy.y - dpy * dux.y) / det; vec3 tv = (dpy * dux.x - dpx * duy.x) / det;
        float aspect = length(tu) / max(1e-5, length(tv));
        vec3 toCam = cameraPosition - vW;
        vec2 look = clamp(vec2(dot(normalize(tu), toCam), dot(normalize(tv), toCam)) / max(1.0, length(toCam)) * 1.6, -1.0, 1.0);
        vec2 p = (vUv - 0.5) * 2.0; p.x *= aspect; p /= 0.82;
        float g = max(glitch, night * 0.25);
        float band = floor(vUv.y * 28.0 + floor(time * 22.0));
        p.x += g * step(0.55, vfHash(vec2(band, floor(time * 22.0)))) * (vfHash(vec2(band, 7.0)) - 0.5) * 0.6;
        vec3 bg = mix(vec3(0.015, 0.022, 0.05), vec3(0.04, 0.05, 0.1), vUv.y);
        bg = mix(bg, vec3(0.04, 0.0, 0.0), night);
        float r = length(p);
        float ball = 1.0 - smoothstep(0.97, 1.0, r);
        vec3 lemon = vec3(0.95, 0.72, 0.05) * (1.0 - 0.32 * r * r);
        lemon = mix(lemon, vec3(0.55, 0.38, 0.02) * (1.0 - 0.3 * r * r), night * 0.6);
        vec2 face = verityFace(p, mood, blink, look, brow, open, max(grit, night), 0.022);
        vec3 col = mix(bg, lemon, ball);
        col = mix(col, vec3(0.86, 0.82, 0.74), face.y * ball);
        col = mix(col, vec3(0.008), face.x * ball);
        col = mix(col, vec3(0.95, 0.72, 0.05), yellow); // every screen goes yellow just before three
        col *= 0.86 + 0.14 * sin(vUv.y * 520.0 + time * 3.0);
        col += (vfHash(vUv * 400.0 + fract(time)) - 0.5) * (0.035 + night * 0.05);
        col *= 1.0 - 0.35 * smoothstep(0.35, 0.75, length(vUv - 0.5));
        gl_FragColor = vec4(col * bright, 1.0);
      }`,
  });
}

/** Rows of status LEDs (server racks, switches, his cores): blinking green, the odd amber and blue. */
export function ledMaterial(T, seed = 0, grid = [6, 40]) {
  return new T.ShaderMaterial({
    uniforms: { time: { value: 0 }, on: { value: 1 }, seed: { value: seed } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `
      uniform float time; uniform float on; uniform float seed; varying vec2 vUv;
      float hh(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7)) + seed) * 43758.5453); }
      void main(){
        vec2 g = vUv * vec2(${grid[0]}.0, ${grid[1]}.0); vec2 id = floor(g); vec2 f = fract(g) - 0.5;
        float h = hh(id);
        float blink = step(0.45, fract(time * (0.6 + h * 5.0) + h * 10.0));
        float led = (1.0 - smoothstep(0.14, 0.24, length(f))) * step(0.3, h) * mix(0.2, 1.0, blink);
        vec3 c = mix(vec3(0.15, 1.0, 0.35), vec3(1.0, 0.65, 0.1), step(0.88, h));
        c = mix(c, vec3(0.25, 0.55, 1.0), step(0.96, h));
        gl_FragColor = vec4(vec3(0.008, 0.009, 0.011) + c * led * 4.0 * on, 1.0);
      }`,
  });
}

/** The curtain wall: big dark panes with rain running down them and the city beyond. `flash` = lightning. */
function windowMaterial(T) {
  return new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
    uniforms: { time: { value: 0 }, flash: { value: 0 } },
    vertexShader: 'varying vec2 vUv; varying vec3 vW; varying vec3 vN; void main(){ vUv = uv; vec4 w = modelMatrix * vec4(position,1.0); vW = w.xyz; vN = mat3(modelMatrix) * normal; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: `
      uniform float time; uniform float flash; varying vec2 vUv; varying vec3 vW; varying vec3 vN;
      float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float drops(vec2 uv, float scale, float t){
        vec2 g = uv * scale; vec2 id = floor(g); vec2 f = fract(g);
        float h = hash(id);
        float y = fract(f.y + t * (0.12 + h * 0.3) + h);
        float d = length(vec2((f.x - 0.5 - sin(y * 6.0 + h * 9.0) * 0.08) * 2.6, (y - 0.5) * 6.0));
        float drop = smoothstep(0.55, 0.0, d);
        float trail = smoothstep(0.05, 0.0, abs(f.x - 0.5 - sin(f.y * 7.0 + h * 9.0) * 0.08)) * smoothstep(0.5, 1.0, y) * 0.5;
        return max(drop, trail) * step(0.5, hash(id + 3.1));
      }
      void main(){
        vec2 uv = vec2(vW.x + vW.z, vW.y) * 0.9;
        float d = drops(uv, 3.0, time) + drops(uv + 0.37, 5.0, time * 1.3) * 0.7 + drops(uv + 1.7, 8.0, time * 1.6) * 0.4;
        vec3 view = normalize(vW - cameraPosition);
        float fres = pow(1.0 - abs(dot(view, normalize(vN))), 3.0);
        vec3 col = vec3(0.01, 0.012, 0.016) + d * vec3(0.05, 0.055, 0.065) + fres * vec3(0.03, 0.035, 0.045);
        col += flash * (vec3(0.4, 0.45, 0.6) * 0.3 + d * 0.6);
        gl_FragColor = vec4(col, 0.1 + d * 0.32 + fres * 0.18 + flash * 0.1);
      }`,
  });
}

/** Interior glass (meeting rooms, doors): clear, faintly green at the edges, a little sheen at grazing angles. */
function glassMaterial(T) {
  return new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
    uniforms: { flash: { value: 0 } },
    vertexShader: 'varying vec3 vW; varying vec3 vN; void main(){ vec4 w = modelMatrix * vec4(position,1.0); vW = w.xyz; vN = normalize(mat3(modelMatrix) * normal); gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: `
      uniform float flash; varying vec3 vW; varying vec3 vN;
      void main(){
        vec3 v = normalize(vW - cameraPosition);
        float f = pow(1.0 - abs(dot(v, vN)), 4.0);
        vec3 col = vec3(0.05, 0.07, 0.07) + f * vec3(0.08, 0.1, 0.1) + flash * 0.05;
        gl_FragColor = vec4(col, 0.05 + f * 0.45);
      }`,
  });
}

// ------------------------------------------------------------- the floor
const WALL_MAT = {
  north: 'paintWhite', east: 'paintWhite', lobby: 'paintYellow', hallW: 'paintWhite', corW: 'paintGrey', corS: 'paintGrey',
  confA: 'paintWhite', confB: 'paintWhite', exec: 'paintNavy', kitchen: 'paintWhite', lab: 'paintWhite', print: 'paintWhite',
  storage: 'paintWhite', stairs: 'concreteCol', server: 'paintWhite', wc: 'wallTile', janitor: 'concrete', comms: 'paintWhite',
};

export function buildOffice(T, lib) {
  const root = new T.Group();
  const batch = new Batch(T);
  const mats = new Mats(T, lib);
  const out = {
    root, mats, doors: new Map(), switches: new Map(), fixtures: [], interact: [], cams: [], cores: new Map(), clocks: [],
    leds: [], elevators: [], emergency: [], maglock: null, dock: null, prototype: null,
    screenMat: screenMaterial(T), windowMat: windowMaterial(T), glassMat: glassMaterial(T), rain: null, sky: null, city: null,
  };
  const add = (geo, mat, matrix) => batch.add(geo, mat, matrix);
  const ceilMat = mats.get('ceilingTile', { ns: 0.5 });
  const frame = mats.get('aluminium', { metal: 0.85, rough: 0.35 });
  const dark = mats.plain('#16171a', { rough: 0.5 });

  // ---- floors + the drop ceiling
  for (const room of ROOMS) {
    add(rectXZ(T, room.x0, room.z0, room.x1, room.z1, 0, true), mats.get(room.floor, { ns: 1 }));
    add(rectXZ(T, room.x0, room.z0, room.x1, room.z1, CEIL, false), room.id === 'stairs' ? mats.get('concrete', { ns: 0.6 }) : ceilMat);
  }
  // the lift shafts (never seen inside, but closed off)
  for (const b of O.BLOCKERS) add(rectXZ(T, ...b.rect, CEIL, false), dark);

  // ---- walls: both faces of every interior wall, painted for the room on that side, with openings cut out
  const roomMat = (id) => mats.get(WALL_MAT[id] || 'paintWhite', { ns: 0.6 });
  const base = mats.plain('#2a2b2f', { rough: 0.5 }); // rubber skirting
  for (const w of WALLS) {
    if (w.ext || w.glass) continue;
    const opens = (w.open || []).slice().sort((p, q) => p.a - q.a);
    // where rooms change along the wall
    const cuts = new Set([w.from, w.to]);
    for (const r of ROOMS) for (const v of (w.axis === 'x' ? [r.x0, r.x1] : [r.z0, r.z1])) if (v > w.from && v < w.to) cuts.add(v);
    for (const o of opens) { cuts.add(o.a); cuts.add(o.b); }
    const xs = [...cuts].sort((p, q) => p - q);
    for (const dir of [-1, 1]) {
      const face = w.at + (dir * w.t) / 2;
      for (let i = 0; i < xs.length - 1; i++) {
        const a = xs[i]; const b = xs[i + 1]; const mid = (a + b) / 2;
        const probe = w.axis === 'x' ? O.roomAt(mid, w.at + dir * 0.3) : O.roomAt(w.at + dir * 0.3, mid);
        if (!probe || O.BLOCKERS.some((bl) => { const [x, z] = w.axis === 'x' ? [mid, w.at + dir * 0.3] : [w.at + dir * 0.3, mid]; return x > bl.rect[0] && x < bl.rect[2] && z > bl.rect[1] && z < bl.rect[3]; })) continue;
        const mat = roomMat(probe.id);
        const o = opens.find((op) => op.a <= a + 1e-6 && op.b >= b - 1e-6);
        if (o) {
          add(wallQuad(T, w.axis, face, a, b, DOOR_H, CEIL, dir), mat); // over the doorway
        } else {
          add(wallQuad(T, w.axis, face, a, b, 0, CEIL, dir), mat);
          const bm = w.axis === 'x' ? m4(T, mid, 0.05, face + dir * 0.006) : m4(T, face + dir * 0.006, 0.05, mid);
          add(w.axis === 'x' ? box(T, b - a, 0.1, 0.012) : box(T, 0.012, 0.1, b - a), base, bm);
        }
      }
    }
    // wall ends (visible where a wall stops in open space)
    for (const [end, s] of [[w.from, -1], [w.to, 1]]) {
      const g = w.axis === 'x' ? wallQuad(T, 'z', end, w.at - w.t / 2, w.at + w.t / 2, 0, CEIL, s) : wallQuad(T, 'x', end, w.at - w.t / 2, w.at + w.t / 2, 0, CEIL, s);
      const mid = w.axis === 'x' ? O.roomAt(end + s * 0.2, w.at) : O.roomAt(w.at, end + s * 0.2);
      add(g, roomMat(mid ? mid.id : 'north'));
    }
    // door and arch reveals + metal frames
    for (const o of opens) {
      const t = w.t;
      if (w.axis === 'x') {
        add(wallQuad(T, 'z', o.a, w.at - t / 2, w.at + t / 2, 0, DOOR_H, 1), frame);
        add(wallQuad(T, 'z', o.b, w.at - t / 2, w.at + t / 2, 0, DOOR_H, -1), frame);
        add(rectXZ(T, o.a, w.at - t / 2, o.b, w.at + t / 2, DOOR_H, false), frame);
      } else {
        add(wallQuad(T, 'x', o.a, w.at - t / 2, w.at + t / 2, 0, DOOR_H, 1), frame);
        add(wallQuad(T, 'x', o.b, w.at - t / 2, w.at + t / 2, 0, DOOR_H, -1), frame);
        add(rectXZ(T, w.at - t / 2, o.a, w.at + t / 2, o.b, DOOR_H, false), frame);
      }
      for (const dir of [-1, 1]) { // the trim round the opening, both sides
        const face = w.at + dir * (t / 2 + 0.006);
        const along = (s, y, wAlong, h) => (w.axis === 'x' ? [box(T, wAlong, h, 0.012), m4(T, s, y, face)] : [box(T, 0.012, h, wAlong), m4(T, face, y, s)]);
        for (const s of [o.a - 0.025, o.b + 0.025]) { const [g, m] = along(s, DOOR_H / 2 + 0.02, 0.05, DOOR_H + 0.04); add(g, frame, m); }
        { const [g, m] = along((o.a + o.b) / 2, DOOR_H + 0.025, o.b - o.a + 0.1, 0.05); add(g, frame, m); }
      }
    }
  }

  // ---- glass partitions: floor-to-ceiling panes in aluminium frames, a frosted band with the room's name
  const frost = mats.plain('#e8ecec', { transparent: true, opacity: 0.55, rough: 0.6 });
  for (const w of WALLS) {
    if (!w.glass) continue;
    const opens = (w.open || []).slice().sort((p, q) => p.a - q.a);
    const spans = [];
    let cur = w.from;
    for (const o of opens) { if (o.a > cur) spans.push([cur, o.a]); cur = o.b; }
    if (cur < w.to) spans.push([cur, w.to]);
    const place = (s, y, z = 0) => (w.axis === 'x' ? m4(T, s, y, w.at + z) : m4(T, w.at + z, y, s, 0, PI / 2, 0));
    for (const [a, b] of spans) {
      const n = Math.max(1, Math.round((b - a) / 1.25));
      for (let k = 0; k < n; k++) {
        const pa = a + ((b - a) * k) / n; const pb = a + ((b - a) * (k + 1)) / n;
        const g = new T.Mesh(new T.PlaneGeometry(pb - pa - 0.04, CEIL - 0.06), out.glassMat);
        g.applyMatrix4(place((pa + pb) / 2, CEIL / 2));
        g.renderOrder = 3;
        root.add(g);
        add(box(T, pb - pa - 0.04, 0.32, 0.004), frost, place((pa + pb) / 2, 1.18));
      }
      for (let k = 0; k <= n; k++) add(box(T, 0.05, CEIL, 0.07), frame, place(a + ((b - a) * k) / n, CEIL / 2));
      add(box(T, b - a, 0.06, 0.08), frame, place((a + b) / 2, 0.03));
      add(box(T, b - a, 0.06, 0.08), frame, place((a + b) / 2, CEIL - 0.03));
    }
    for (const o of opens) {
      add(box(T, 0.05, DOOR_H, 0.08), frame, place(o.a - 0.025, DOOR_H / 2));
      add(box(T, 0.05, DOOR_H, 0.08), frame, place(o.b + 0.025, DOOR_H / 2));
      add(box(T, o.b - o.a + 0.1, CEIL - DOOR_H, 0.08), frame, place((o.a + o.b) / 2, (CEIL + DOOR_H) / 2));
      const g = new T.Mesh(new T.PlaneGeometry(o.b - o.a + 0.1, CEIL - DOOR_H - 0.04), out.glassMat);
      g.applyMatrix4(place((o.a + o.b) / 2, (CEIL + DOOR_H) / 2));
      root.add(g);
    }
  }

  // ---- the curtain wall: concrete columns, a dark spandrel above, a kick below, mullions, rain-streaked glass
  const colMat = mats.get('concreteCol', { ns: 0.8 });
  const spandrel = mats.plain('#1b1d22', { rough: 0.5, metal: 0.3 });
  const mullion = mats.get('powderDark', { metal: 0.6, rough: 0.4 });
  for (const w of WALLS) {
    if (!w.ext) continue;
    const inward = w.axis === 'x' ? (w.at === 0 ? 1 : -1) : (w.at === 0 ? 1 : -1);
    const face = w.at + (inward * w.t) / 2;
    const place = (s, y, z = 0) => (w.axis === 'x' ? m4(T, s, y, w.at + z) : m4(T, w.at + z, y, s, 0, PI / 2, 0));
    for (const [a, b, y0, y1] of O.wallPieces(w)) {
      const isCol = y0 === 0 && y1 === CEIL;
      add(wallQuad(T, w.axis, face, a, b, y0, y1, inward), isCol ? colMat : spandrel);
    }
    // columns stand proud of the wall
    for (const c of w.cols) {
      const cc = Math.min(Math.max(c, w.from + 0.2), w.to - 0.2);
      const g = w.axis === 'x' ? box(T, 0.5, CEIL, 0.18) : box(T, 0.18, CEIL, 0.5);
      add(g, colMat, w.axis === 'x' ? m4(T, cc, CEIL / 2, face + inward * 0.09) : m4(T, face + inward * 0.09, CEIL / 2, cc));
    }
    for (const o of w.open) {
      // reveals
      for (const [s, sgn] of [[o.a, 1], [o.b, -1]]) add(w.axis === 'x' ? wallQuad(T, 'z', s, w.at - w.t / 2, w.at + w.t / 2, SILL, WIN_TOP, sgn) : wallQuad(T, 'x', s, w.at - w.t / 2, w.at + w.t / 2, SILL, WIN_TOP, sgn), spandrel);
      add(w.axis === 'x' ? rectXZ(T, o.a, w.at - w.t / 2, o.b, w.at + w.t / 2, WIN_TOP, false) : rectXZ(T, w.at - w.t / 2, o.a, w.at + w.t / 2, o.b, WIN_TOP, false), spandrel);
      add(w.axis === 'x' ? rectXZ(T, o.a, w.at - w.t / 2, o.b, w.at + w.t / 2, SILL, true) : rectXZ(T, w.at - w.t / 2, o.a, w.at + w.t / 2, o.b, SILL, true), mullion);
      // mullions every ~1.5 m and a transom near the top
      const n = Math.max(1, Math.round((o.b - o.a) / 1.5));
      for (let k = 0; k <= n; k++) add(box(T, 0.06, WIN_TOP - SILL, 0.12), mullion, place(o.a + ((o.b - o.a) * k) / n, (SILL + WIN_TOP) / 2, inward * 0.02));
      add(box(T, o.b - o.a, 0.05, 0.1), mullion, place((o.a + o.b) / 2, 2.25, inward * 0.02));
    }
  }
  // the glass: one pane between each pair of mullions (he can come in through any of them)
  out.panes = new Map();
  for (const spot of O.windowSpots()) {
    for (const pane of O.panesOf(spot)) {
      const w = WALLS[pane.wall];
      const place = (s, y) => (w.axis === 'x' ? m4(T, s, y, w.at) : m4(T, w.at, y, s, 0, PI / 2, 0));
      const g = new T.Mesh(new T.PlaneGeometry(pane.b - pane.a - 0.02, WIN_TOP - SILL), out.windowMat);
      g.applyMatrix4(place((pane.a + pane.b) / 2, (SILL + WIN_TOP) / 2));
      g.renderOrder = 3;
      root.add(g);
      out.panes.set(pane.id, { mesh: g, def: pane });
    }
  }

  // ---- the core's north face: two elevators (dead), call buttons, floor displays
  const steel = mats.get('steel', { metal: 0.9, rough: 0.28 });
  for (const e of O.ELEVATORS) {
    const mid = (e.a + e.b) / 2; const z = 10 - 0.065;
    add(box(T, e.b - e.a + 0.16, DOOR_H + 0.12, 0.04), steel, m4(T, mid, (DOOR_H + 0.12) / 2, z));
    for (const s of [-1, 1]) add(box(T, (e.b - e.a) / 2 - 0.006, DOOR_H - 0.02, 0.02), steel, m4(T, mid + s * ((e.b - e.a) / 4), DOOR_H / 2, z - 0.03));
    add(box(T, 0.006, DOOR_H - 0.02, 0.01), dark, m4(T, mid, DOOR_H / 2, z - 0.042));
    const disp = mats.glow('#050505', '#ff3a1a', { ei: 0 });
    const ind = new T.Mesh(new T.PlaneGeometry(0.22, 0.09), disp);
    ind.position.set(mid, DOOR_H + 0.3, z - 0.025); ind.rotation.y = PI;
    root.add(ind);
    out.elevators.push({ id: e.id, disp, pos: new T.Vector3(mid, 1.2, z - 0.4) });
  }
  { // call buttons
    const plate = new T.Mesh(box(T, 0.1, 0.22, 0.015), steel);
    plate.position.set(20.025, 1.15, 10 - 0.07);
    root.add(plate);
    const lit = mats.glow('#e8e8e8', '#ffd060', { ei: 0 });
    for (const y of [1.2, 1.1]) { const b = new T.Mesh(new T.CylinderGeometry(0.018, 0.018, 0.012, 16), lit); b.rotation.x = PI / 2; b.position.set(20.025, y, 10 - 0.08); root.add(b); b.userData = { kind: 'elevator' }; out.interact.push(b); }
    plate.userData = { kind: 'elevator' };
    out.interact.push(plate);
    out.elevatorButton = lit;
  }

  stairwell(T, root, add, mats, out);
  doors(T, root, mats, out);
  switches(T, root, mats, out);
  fixtures(T, root, mats, out);
  cameras(T, root, mats, out);
  furnish(T, { root, add, mats, out, lib, screenMat: out.screenMat });
  // the first prototype, in its glass box in the lab
  const proto = makePrototype(T);
  proto.mesh.position.set(11.6, 1.32, 22.15);
  proto.mesh.rotation.y = PI;
  root.add(proto.mesh);
  out.prototype = proto;
  // emergency lights: battery packs over the corridors that come on when the power dies
  const emMat = mats.glow('#e8e8e8', '#fff1dc', { ei: 0 });
  for (const [x, y, z, ry] of [[14.07, 2.45, 15.0, PI / 2], [19.0, 2.45, 18.07, 0], [7.0, 2.45, 7.07, 0], [21.5, 2.45, 8.07, 0], [24.07, 2.45, 19.0, PI / 2], [13.93, 2.45, 22.0, -PI / 2]]) {
    const m = new T.Mesh(new T.BoxGeometry(0.34, 0.1, 0.08), emMat);
    m.position.set(x, y, z); m.rotation.y = ry;
    root.add(m);
    out.fixtures.push({ id: 'emergency', pos: new T.Vector3(x + Math.sin(ry) * 0.3, y - 0.2, z + Math.cos(ry) * 0.3), mats: [{ mat: emMat, on: 2 }], color: [1, 0.93, 0.82], power: 2.2, range: 7, emergency: true });
  }
  exterior(T, root, mats, out, lib);
  batch.build(root);
  return out;
}

// ------------------------------------------------------------- stairwell
/** The way out: a concrete landing and a flight going down into the dark, a railing, the floor number. */
function stairwell(T, root, add, mats, out) {
  const conc = mats.get('concrete', { ns: 0.8 });
  const rail = mats.plain('#b8a020', { rough: 0.4, metal: 0.4 });
  const x0 = O.EXIT.stairX; const x1 = 18.44; const z0 = 10.06; const z1 = 13.44;
  const steps = 12; const rise = 0.18; const run = (z1 - z0 - 0.3) / steps;
  for (let i = 0; i < steps; i++) {
    const y = -(i + 1) * rise;
    add(box(T, x1 - x0, 0.04, run), conc, m4(T, (x0 + x1) / 2, y, z1 - 0.15 - (i + 0.5) * run));
    add(box(T, x1 - x0, rise, 0.02), conc, m4(T, (x0 + x1) / 2, y + rise / 2, z1 - 0.15 - i * run));
  }
  // the walls of the shaft going down
  for (const [ax, at, a, b, dir] of [['z', x0, z0, z1, 1], ['z', x1, z0, z1, -1], ['x', z0, x0, x1, 1], ['x', z1, x0, x1, -1]]) add(wallQuad(T, ax, at, a, b, -4, 0, dir), conc);
  add(rectXZ(T, x0, z0, x1, z1, -4, true), mats.plain('#050505'));
  // a gap in the landing floor where the stairs go down is left open: cover only the landing part
  add(rectXZ(T, 16, 10, x0, 13.5, 0.002, true), conc);
  for (const z of [10.3, 13.2]) add(cyl(T, 0.025, 0.025, 1.0, 8), rail, m4(T, x0 + 0.03, 0.5, z));
  add(box(T, 0.04, 0.04, 2.95), rail, m4(T, x0 + 0.03, 1.0, 11.75));
  const sign = new T.Mesh(new T.PlaneGeometry(0.4, 0.4), mats.textured(signTex(T, '31'), { rough: 0.6 }));
  sign.position.set(16.07, 1.7, 13.1); sign.rotation.y = PI / 2;
  root.add(sign);
  const em = mats.glow('#e8e8e8', '#fff2d8', { ei: 0 });
  const bulk = new T.Mesh(new T.BoxGeometry(0.3, 0.12, 0.1), em);
  bulk.position.set(17.3, 2.55, 10.07);
  root.add(bulk);
  out.stairLight = { mat: em, pos: new T.Vector3(17.3, 2.3, 10.4) };
}

let SIGN_CACHE = new Map();
function signTex(T, text) {
  if (SIGN_CACHE.has(text)) return SIGN_CACHE.get(text);
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = '#e8e2c8'; g.fillRect(0, 0, 128, 128);
  g.fillStyle = '#1a1a1a'; g.font = '800 64px Helvetica, Arial, sans-serif, "Noto Color Emoji"'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(text, 64, 58);
  g.font = '600 13px Helvetica, Arial, sans-serif, "Noto Color Emoji"'; g.fillText('FLOOR', 64, 104);
  const t = new T.CanvasTexture(c);
  t.colorSpace = T.SRGBColorSpace;
  SIGN_CACHE.set(text, t);
  return t;
}

// ---------------------------------------------------------------- doors
function doors(T, root, mats, out) {
  const wood = mats.get('walnutVeneer', { rough: 0.4 });
  const steelDoor = mats.get('powderDark', { metal: 0.5, rough: 0.45 });
  const handleMat = mats.get('steel', { metal: 0.9, rough: 0.25 });
  for (const d of DOORS) {
    const wdt = d.b - d.a - 0.012;
    const leaf = new T.Group();
    if (d.glass) {
      const pane = new T.Mesh(new T.PlaneGeometry(wdt - 0.06, 2.05), out.glassMat);
      pane.position.set(wdt / 2, 1.06, 0);
      leaf.add(pane);
      for (const [px, py, pw, ph] of [[wdt / 2, 0.04, wdt, 0.08], [wdt / 2, 2.09, wdt, 0.05], [0.025, 1.06, 0.05, 2.1], [wdt - 0.025, 1.06, 0.05, 2.1]]) {
        const f = new T.Mesh(box(T, pw, ph, 0.04), mats.get('aluminium', { metal: 0.85, rough: 0.35 }));
        f.position.set(px, py, 0);
        leaf.add(f);
      }
      const bar = new T.Mesh(cyl(T, 0.012, 0.012, 0.9, 10), handleMat);
      bar.position.set(wdt - 0.12, 1.05, 0.05);
      leaf.add(bar);
      const bar2 = bar.clone(); bar2.position.z = -0.05; leaf.add(bar2);
    } else {
      const mat = d.fire ? steelDoor : wood;
      const slab = new T.Mesh(box(T, wdt, 2.12, 0.045), mat);
      slab.position.set(wdt / 2, 1.06, 0);
      leaf.add(slab);
      if (d.fire) {
        // a push bar on the stairwell side, a little wired-glass window, the sign
        const pb = new T.Mesh(box(T, wdt - 0.2, 0.05, 0.06), handleMat);
        pb.position.set(wdt / 2, 1.0, d.swing > 0 ? 0.05 : -0.05);
        leaf.add(pb);
        const win = new T.Mesh(new T.PlaneGeometry(0.2, 0.55), out.glassMat);
        win.position.set(wdt * 0.62, 1.5, 0.024);
        leaf.add(win);
        const win2 = win.clone(); win2.position.z = -0.024; win2.rotation.y = PI; leaf.add(win2);
      } else {
        for (const side of [-1, 1]) {
          const lever = new T.Mesh(box(T, 0.13, 0.02, 0.02), handleMat);
          lever.position.set(wdt - 0.13, 1.0, side * 0.05);
          leaf.add(lever);
          const rose = new T.Mesh(new T.CylinderGeometry(0.025, 0.025, 0.012, 14), handleMat);
          rose.rotation.x = PI / 2; rose.position.set(wdt - 0.07, 1.0, side * 0.028);
          leaf.add(rose);
        }
        // a vision panel in office doors
        if (!['wc', 'janitor', 'comms'].includes(d.id)) {
          const vp = new T.Mesh(new T.PlaneGeometry(0.14, 0.9), out.glassMat);
          vp.position.set(0.22, 1.35, 0.024);
          leaf.add(vp);
          const vp2 = vp.clone(); vp2.position.z = -0.024; leaf.add(vp2);
        }
      }
    }
    leaf.traverse((o) => { if (o.isMesh) { if (o.material !== out.glassMat) { o.castShadow = true; o.receiveShadow = true; } o.userData = { kind: 'door', id: d.id }; out.interact.push(o); } });
    const pivot = new T.Group();
    const hingeAt = d.hinge === 'a' ? d.a : d.b;
    if (d.axis === 'x') pivot.position.set(hingeAt + (d.hinge === 'a' ? 0.006 : -0.006), 0, d.at);
    else pivot.position.set(d.at, 0, hingeAt + (d.hinge === 'a' ? 0.006 : -0.006));
    const baseAngle = d.axis === 'x' ? (d.hinge === 'a' ? 0 : PI) : (d.hinge === 'a' ? -PI / 2 : PI / 2);
    const openSign = d.axis === 'x' ? (d.hinge === 'a' ? -d.swing : d.swing) : (d.hinge === 'a' ? d.swing : -d.swing);
    pivot.rotation.y = baseAngle;
    pivot.add(leaf);
    root.add(pivot);
    const mid = (d.a + d.b) / 2;
    out.doors.set(d.id, {
      def: d, pivot, baseAngle, openAngle: openSign * 1.55, angle: 0, target: 0,
      center: d.axis === 'x' ? new T.Vector3(mid, 1.1, d.at) : new T.Vector3(d.at, 1.1, mid),
    });
    if (d.locked === 'exit') {
      // the maglock over the stairwell door, with its status light
      const lockMat = mats.glow('#300', '#ff2010', { ei: 3 });
      const mag = new T.Mesh(new T.BoxGeometry(0.06, 0.06, 0.32), mats.get('steel', { metal: 0.9, rough: 0.3 }));
      mag.position.set(d.at - 0.09, DOOR_H - 0.04, mid);
      root.add(mag);
      const led = new T.Mesh(new T.SphereGeometry(0.012, 10, 8), lockMat);
      led.position.set(d.at - 0.125, DOOR_H - 0.04, mid + 0.1);
      root.add(led);
      out.maglock = { mat: lockMat, pos: new T.Vector3(d.at - 0.2, DOOR_H - 0.1, mid) };
    }
  }
}

// ---------------------------------------------------------------- switches
function switches(T, root, mats, out) {
  for (const room of ROOMS) {
    const s = room.sw;
    if (!s) continue;
    const plate = new T.Mesh(new T.BoxGeometry(0.08, 0.12, 0.012), mats.plain('#ecebe6', { rough: 0.35 }));
    plate.position.set(s.x + s.nx * 0.006, 1.2, s.z + s.nz * 0.006);
    plate.rotation.y = Math.atan2(s.nx, s.nz);
    const rocker = new T.Mesh(new T.BoxGeometry(0.036, 0.06, 0.012), mats.plain('#f4f3ef', { rough: 0.3 }));
    rocker.position.z = 0.01;
    plate.add(rocker);
    plate.userData = { kind: 'switch', id: room.id };
    rocker.userData = plate.userData;
    root.add(plate);
    out.interact.push(plate, rocker);
    out.switches.set(room.id, { plate, rocker, room });
  }
}

// --------------------------------------------------------------- fixtures
/** 2 × 2 ft LED panels in the ceiling grid (one material per room so a room switches as one). */
function fixtures(T, root, mats, out) {
  for (const room of ROOMS) {
    const panel = mats.glow('#f2f2ee', room.id === 'server' ? '#bcd6ff' : '#f4f6ff', { ei: 0 });
    const wd = room.x1 - room.x0; const dp = room.z1 - room.z0;
    const nx = Math.max(1, Math.round(wd / 2.4)); const nz = Math.max(1, Math.round(dp / 2.4));
    const geo = [];
    const lights = [];
    for (let i = 0; i < nx; i++) {
      for (let k = 0; k < nz; k++) {
        const x = room.x0 + ((i + 0.5) * wd) / nx; const z = room.z0 + ((k + 0.5) * dp) / nz;
        // snap to the 0.6 m grid
        const gx = Math.round(x / 0.6) * 0.6; const gz = Math.round(z / 0.6) * 0.6;
        if (gx < room.x0 + 0.4 || gx > room.x1 - 0.4 || gz < room.z0 + 0.4 || gz > room.z1 - 0.4) continue;
        if (O.BLOCKERS.some((b) => gx > b.rect[0] && gx < b.rect[2] && gz > b.rect[1] && gz < b.rect[3])) continue;
        const g = new T.PlaneGeometry(0.58, 0.58); g.rotateX(PI / 2); g.translate(gx, CEIL - 0.004, gz);
        geo.push(g);
        lights.push(new T.Vector3(gx, CEIL - 0.25, gz));
      }
    }
    if (!geo.length) continue;
    const merged = mergeGeos(T, geo);
    const mesh = new T.Mesh(merged, panel);
    root.add(mesh);
    // each panel is its own light (the client lights the nearest few for real)
    for (const p of lights) {
      out.fixtures.push({ id: room.id, room, pos: p, mats: [{ mat: panel, on: 2.2 }], color: room.id === 'server' ? [0.75, 0.85, 1] : [0.95, 0.97, 1], power: room.night ? 9 : 16, range: 7.5, night: Boolean(room.night) });
    }
  }
}

function mergeGeos(T, list) {
  let n = 0;
  for (const g of list) n += (g.index ? g.toNonIndexed() : g).attributes.position.count;
  const pos = new Float32Array(n * 3); const nor = new Float32Array(n * 3); const uv = new Float32Array(n * 2);
  let o = 0;
  for (const g0 of list) {
    const g = g0.index ? g0.toNonIndexed() : g0;
    pos.set(g.attributes.position.array, o * 3); nor.set(g.attributes.normal.array, o * 3); uv.set(g.attributes.uv.array, o * 2);
    o += g.attributes.position.count;
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.BufferAttribute(pos, 3));
  geo.setAttribute('normal', new T.BufferAttribute(nor, 3));
  geo.setAttribute('uv', new T.BufferAttribute(uv, 2));
  return geo;
}

// ---------------------------------------------------------------- cameras
/** Dome cameras on the ceiling, each with a red light. The client makes the light solid when it sees you. */
function cameras(T, root, mats, out) {
  const shell = mats.plain('#e6e6e2', { rough: 0.4 });
  const domeMat = new T.MeshPhysicalMaterial({ color: 0x050608, roughness: 0.08, clearcoat: 1, transparent: true, opacity: 0.88 });
  for (const c of O.CAMERAS) {
    const g = new T.Group();
    g.position.set(c.x, CEIL, c.z);
    const baseRing = new T.Mesh(new T.CylinderGeometry(0.09, 0.095, 0.035, 24), shell);
    baseRing.position.y = -0.018;
    g.add(baseRing);
    const dome = new T.Mesh(new T.SphereGeometry(0.075, 24, 12, 0, PI * 2, PI / 2, PI / 2), domeMat);
    dome.position.y = -0.035;
    g.add(dome);
    // the lens inside, aimed where the camera looks
    const lens = new T.Mesh(new T.CylinderGeometry(0.018, 0.022, 0.05, 12), mats.plain('#0a0a0a', { rough: 0.3 }));
    const dir = O.lookDir(c.yaw, c.pitch);
    lens.position.set(dir[0] * 0.03, -0.06 + dir[1] * 0.02, dir[2] * 0.03);
    lens.lookAt(new T.Vector3(c.x + dir[0], CEIL - 0.06 + dir[1], c.z + dir[2]).sub(g.position).add(lens.position));
    lens.rotateX(PI / 2);
    g.add(lens);
    const ledMat = mats.glow('#300', '#ff1a10', { ei: 0 });
    const led = new T.Mesh(new T.SphereGeometry(0.008, 8, 6), ledMat);
    led.position.set(dir[0] * 0.05, -0.05, dir[2] * 0.05);
    g.add(led);
    root.add(g);
    out.cams.push({ def: c, led: ledMat, group: g });
  }
}

// ---------------------------------------------------------------- outside
/** The city at night, 100 m down and all around: towers full of windows, streets of orange light, rain, the sky. */
function exterior(T, root, mats, out, lib) {
  const cx = W / 2; const cz = D / 2;
  const STREET = -104;
  // sky
  const skyTex = lib.sky();
  skyTex.repeat.set(2, 1);
  const skyMat = new T.MeshBasicMaterial({ map: skyTex, side: T.BackSide, fog: false, color: 0x8a8a90 });
  const sky = new T.Mesh(new T.CylinderGeometry(900, 900, 900, 48, 1, true), skyMat);
  sky.position.set(cx, 150, cz);
  root.add(sky);
  const capMat = new T.MeshBasicMaterial({ color: 0x04050a, fog: false, side: T.BackSide });
  const cap = new T.Mesh(new T.CircleGeometry(900, 48), capMat);
  cap.rotation.x = PI / 2; cap.position.set(cx, 600, cz);
  root.add(cap);
  out.sky = skyMat;
  // towers: instanced boxes; the shader draws the windows from the world position
  const rnd = (() => { let s = 12345; return () => { s = (s * 16807) % 2147483647; return s / 2147483647; }; })();
  const towers = [];
  for (let i = 0; i < 260; i++) {
    const a = rnd() * PI * 2; const r = 55 + Math.pow(rnd(), 0.7) * 520;
    const x = cx + Math.cos(a) * r; const z = cz + Math.sin(a) * r;
    const w = 14 + rnd() * 30; const d = 14 + rnd() * 30;
    const tall = rnd() < 0.18;
    const h = (tall ? 120 + rnd() * 140 : 25 + rnd() * 95) * (r < 120 ? 1.1 : 1);
    if (Math.abs(x - cx) < 40 && Math.abs(z - cz) < 34) continue;
    towers.push([x, z, w, d, h, rnd()]);
  }
  const tGeo = new T.BoxGeometry(1, 1, 1);
  tGeo.translate(0, 0.5, 0);
  const tMat = new T.ShaderMaterial({
    fog: false,
    uniforms: { flash: { value: 0 }, time: { value: 0 } },
    vertexShader: `
      attribute float seed; varying vec3 vW; varying vec3 vN; varying float vSeed;
      void main(){ vec4 w = modelMatrix * instanceMatrix * vec4(position, 1.0); vW = w.xyz; vN = normalize(mat3(modelMatrix * instanceMatrix) * normal); vSeed = seed; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `
      uniform float flash; uniform float time; varying vec3 vW; varying vec3 vN; varying float vSeed;
      float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7)) + vSeed * 91.7) * 43758.5453); }
      void main(){
        vec3 base = vec3(0.012, 0.014, 0.02);
        vec3 col = base;
        if (abs(vN.y) < 0.5) {
          float along = abs(vN.x) > 0.5 ? vW.z : vW.x;
          vec2 g = vec2(along / 2.2, vW.y / 3.4);
          vec2 id = floor(g); vec2 f = fract(g);
          float win = step(0.18, f.x) * step(f.x, 0.86) * step(0.25, f.y) * step(f.y, 0.85);
          float lit = step(0.72 - vSeed * 0.25, h(id)) * win;
          float floorLit = step(0.93, h(vec2(0.0, id.y)));
          lit = max(lit, floorLit * win * 0.85);
          vec3 warm = vec3(1.0, 0.72, 0.42); vec3 cool = vec3(0.7, 0.85, 1.0);
          vec3 wc = mix(warm, cool, step(0.6, h(id + 7.0))) * (0.5 + h(id + 3.0) * 0.8);
          col += wc * lit * 1.4 + win * 0.006;
        }
        float d = length(vW - cameraPosition);
        float haze = 1.0 - exp(-d * 0.0022);
        col = mix(col, vec3(0.06, 0.05, 0.055) + flash * 0.3, haze * 0.85);
        col += flash * 0.12 * (1.0 - haze);
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  const inst = new T.InstancedMesh(tGeo, tMat, towers.length);
  const seeds = new Float32Array(towers.length);
  const mtx = new T.Matrix4();
  towers.forEach(([x, z, w, d, h, s], i) => {
    mtx.compose(new T.Vector3(x, STREET, z), new T.Quaternion(), new T.Vector3(w, h, d));
    inst.setMatrixAt(i, mtx);
    seeds[i] = s;
  });
  tGeo.setAttribute('seed', new T.InstancedBufferAttribute(seeds, 1));
  inst.frustumCulled = false;
  root.add(inst);
  // red aircraft lights on the tallest roofs
  const beacons = towers.filter((t) => t[4] > 110);
  const bMat = new T.MeshBasicMaterial({ color: 0xff2010, fog: false });
  const bInst = new T.InstancedMesh(new T.SphereGeometry(0.9, 8, 6), bMat, beacons.length);
  beacons.forEach(([x, z, , , h], i) => { mtx.makeTranslation(x, STREET + h + 1, z); bInst.setMatrixAt(i, mtx); });
  bInst.frustumCulled = false;
  root.add(bInst);
  out.beacons = bMat;
  // the streets far below: a grid of orange lamps, and cars moving along them
  const gMat = new T.ShaderMaterial({
    fog: false,
    uniforms: { time: { value: 0 }, flash: { value: 0 } },
    vertexShader: 'varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: `
      uniform float time; uniform float flash; varying vec3 vW;
      float h1(float x){ return fract(sin(x * 127.1) * 43758.5453); }
      void main(){
        vec2 p = vW.xz;
        vec2 cell = mod(p, 80.0);
        float roadX = 1.0 - smoothstep(5.0, 7.0, abs(cell.x - 40.0));
        float roadZ = 1.0 - smoothstep(5.0, 7.0, abs(cell.y - 40.0));
        float road = max(roadX, roadZ);
        vec3 col = vec3(0.008, 0.008, 0.01) + road * vec3(0.03, 0.018, 0.008);
        // sodium lamps along the roads
        vec2 lp = mod(p, 20.0) - 10.0;
        float lampX = roadX * (1.0 - smoothstep(0.0, 2.2, length(vec2(abs(cell.x - 40.0) - 6.0, lp.y))));
        float lampZ = roadZ * (1.0 - smoothstep(0.0, 2.2, length(vec2(lp.x, abs(cell.y - 40.0) - 6.0))));
        col += vec3(1.0, 0.55, 0.15) * (lampX + lampZ) * 1.6;
        // cars: headlights one way, tail lights the other
        float laneZ = floor(p.x / 80.0); float laneX = floor(p.y / 80.0);
        float carsX = step(0.5, fract((p.y + time * (12.0 + h1(laneZ) * 10.0)) / (30.0 + h1(laneZ + 3.0) * 40.0))) * 0.0;
        float tz = fract((p.y - time * (11.0 + h1(laneZ) * 9.0)) / (37.0 + h1(laneZ) * 40.0));
        float carA = roadX * (1.0 - smoothstep(0.0, 0.8, abs(cell.x - 38.0))) * (1.0 - smoothstep(0.0, 0.025, abs(tz - 0.5)));
        float tx = fract((p.x + time * (10.0 + h1(laneX) * 9.0)) / (33.0 + h1(laneX + 5.0) * 40.0));
        float carB = roadZ * (1.0 - smoothstep(0.0, 0.8, abs(cell.y - 42.0))) * (1.0 - smoothstep(0.0, 0.025, abs(tx - 0.5)));
        col += vec3(1.0, 0.95, 0.85) * carA * 2.0 + vec3(1.0, 0.1, 0.05) * carB * 1.6 + carsX;
        float d = length(vW - cameraPosition);
        float haze = 1.0 - exp(-d * 0.0025);
        col = mix(col, vec3(0.07, 0.055, 0.05), haze * 0.75) + flash * 0.05;
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  const ground = new T.Mesh(new T.PlaneGeometry(2400, 2400), gMat);
  ground.rotation.x = -PI / 2;
  ground.position.set(cx, STREET, cz);
  root.add(ground);
  out.city = { towers: tMat, ground: gMat };
  // our own building's face below and above the windows (seen when you look down past the glass)
  const facade = mats.plain('#0c0d10', { rough: 0.4, metal: 0.5 });
  for (const [axis, at, a, b, dir] of [['x', -0.16, 0, W, -1], ['x', D + 0.16, 0, W, 1], ['z', -0.16, 0, D, -1], ['z', W + 0.16, 0, D, 1]]) {
    const g = wallQuad(T, axis, at, a - 0.2, b + 0.2, STREET, -0.02, dir);
    const m = new T.Mesh(g, facade);
    root.add(m);
    const g2 = wallQuad(T, axis, at, a - 0.2, b + 0.2, CEIL + 0.02, CEIL + 40, dir);
    root.add(new T.Mesh(g2, facade));
  }
  // rain all round the building
  const N = 3600;
  const pos = new Float32Array(N * 6);
  const r = Math.random;
  let k = 0;
  while (k < N) {
    const x = -16 + r() * (W + 32); const z = -16 + r() * (D + 32);
    if (x > -0.4 && x < W + 0.4 && z > -0.4 && z < D + 0.4) continue;
    const y = -8 + r() * 16;
    pos.set([x, y, z, x + 0.03, y - 0.5, z + 0.02], k * 6);
    k++;
  }
  const rg = new T.BufferGeometry();
  rg.setAttribute('position', new T.BufferAttribute(pos, 3));
  const rm = new T.ShaderMaterial({
    transparent: true, depthWrite: false, fog: false,
    uniforms: { time: { value: 0 }, flash: { value: 0 } },
    vertexShader: 'uniform float time; void main(){ vec3 p = position; p.y = mod(p.y - time * 10.0, 16.0) - 8.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0); }',
    fragmentShader: 'uniform float flash; void main(){ gl_FragColor = vec4(vec3(0.2, 0.2, 0.24) + flash * 0.9, 0.3 + flash * 0.4); }',
  });
  const rain = new T.LineSegments(rg, rm);
  rain.frustumCulled = false;
  root.add(rain);
  out.rain = rm;
}
