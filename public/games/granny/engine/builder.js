// Granny — builds the Crawford house in Three.js from the shared description (house.js): rooms, walls with
// real openings, trim, stairs, doors, windows with rain, furniture, light fixtures and the stormy night outside.
// Static geometry is merged per material, so the whole house is a few dozen draw calls.

import {
  W, D, CEIL, UP, LEVEL_Y, DOOR_H, ARCH_H, SILL, WIN_TOP, STAIRS, ROOMS, LAMPS, WALLS, DOORS, FURNITURE, DECOR, PORCH,
  footprint, roomAt,
} from './house.js';

const PI = Math.PI;

// ---------------------------------------------------------------- helpers
class Batch {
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
      mesh.receiveShadow = true;
      mesh.matrixAutoUpdate = false;
      mesh.updateMatrix();
      if (mat.transparent) mesh.renderOrder = 2;
      parent.add(mesh);
    }
    this.parts.clear();
  }
}

/** Materials from the texture library (cached), UVs in metres. */
class Mats {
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

  /** A fresh (unshared) emissive material for a bulb or lampshade that switches on and off. */
  glow(color, emissive, o = {}) {
    const T = this.T;
    const m = new T.MeshStandardMaterial({ color, roughness: o.rough ?? 0.4, metalness: 0, emissive, emissiveIntensity: 0 });
    if (o.transparent) { m.transparent = true; m.opacity = o.opacity ?? 0.8; }
    m.userData.noCast = true;
    return m;
  }

  textured(map, o = {}) {
    const T = this.T;
    return new T.MeshStandardMaterial({ map, roughness: o.rough ?? 0.7, metalness: o.metal ?? 0, side: o.double ? T.DoubleSide : T.FrontSide, transparent: Boolean(o.transparent), alphaTest: o.alphaTest ?? 0 });
  }
}

function m4(T, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
  return new T.Matrix4().compose(new T.Vector3(x, y, z), new T.Quaternion().setFromEuler(new T.Euler(rx, ry, rz, 'YXZ')), new T.Vector3(sx, sy, sz));
}

/** BoxGeometry with UVs in metres (so tiled textures keep their real size). */
function box(T, w, h, d) {
  const g = new T.BoxGeometry(w, h, d);
  const uv = g.attributes.uv;
  const dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  for (let f = 0; f < 6; f++) for (let k = 0; k < 4; k++) { const i = f * 4 + k; uv.setXY(i, uv.getX(i) * dims[f][0], uv.getY(i) * dims[f][1]); }
  return g;
}
function cyl(T, rt, rb, h, seg = 16) {
  const g = new T.CylinderGeometry(rt, rb, h, seg);
  const uv = g.attributes.uv;
  const c = PI * (rt + rb);
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * c, uv.getY(i) * h);
  return g;
}
function sphere(T, r, ws = 16, hs = 12) {
  const g = new T.SphereGeometry(r, ws, hs);
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 2 * PI * r, uv.getY(i) * PI * r);
  return g;
}
function lathe(T, pts, seg = 20) {
  const g = new T.LatheGeometry(pts.map(([r, y]) => new T.Vector2(r, y)), seg);
  const uv = g.attributes.uv;
  const rmax = Math.max(...pts.map((p) => p[0])); const h = Math.max(...pts.map((p) => p[1])) - Math.min(...pts.map((p) => p[1]));
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 2 * PI * rmax, uv.getY(i) * h);
  return g;
}
/** Two triangles p0 p1 p2 / p0 p2 p3 with the given UVs. */
function quad(T, p, uvs) {
  const g = new T.BufferGeometry();
  const P = [p[0], p[1], p[2], p[0], p[2], p[3]].flat();
  const U = [uvs[0], uvs[1], uvs[2], uvs[0], uvs[2], uvs[3]].flat();
  g.setAttribute('position', new T.Float32BufferAttribute(P, 3));
  g.setAttribute('uv', new T.Float32BufferAttribute(U, 2));
  g.computeVertexNormals();
  return g;
}
/** A vertical wall rectangle. axis 'x' = plane z = at (span in x); 'z' = plane x = at (span in z). dir ±1 = facing. */
function wallQuad(T, axis, at, a, b, y0, y1, dir) {
  if (axis === 'x') {
    if (dir > 0) return quad(T, [[a, y0, at], [b, y0, at], [b, y1, at], [a, y1, at]], [[a, y0], [b, y0], [b, y1], [a, y1]]);
    return quad(T, [[b, y0, at], [a, y0, at], [a, y1, at], [b, y1, at]], [[-b, y0], [-a, y0], [-a, y1], [-b, y1]]);
  }
  if (dir > 0) return quad(T, [[at, y0, b], [at, y0, a], [at, y1, a], [at, y1, b]], [[-b, y0], [-a, y0], [-a, y1], [-b, y1]]);
  return quad(T, [[at, y0, a], [at, y0, b], [at, y1, b], [at, y1, a]], [[a, y0], [b, y0], [b, y1], [a, y1]]);
}
function rectXZ(T, x0, z0, x1, z1, y, up = true) {
  const A = [x0, y, z0]; const B = [x0, y, z1]; const C = [x1, y, z1]; const Dd = [x1, y, z0];
  const uA = [x0, -z0]; const uB = [x0, -z1]; const uC = [x1, -z1]; const uD = [x1, -z0];
  return up ? quad(T, [A, B, C, Dd], [uA, uB, uC, uD]) : quad(T, [A, Dd, C, B], [uA, uD, uC, uB]);
}
function rectMinus(r, h) {
  const [x0, z0, x1, z1] = r; const [hx0, hz0, hx1, hz1] = h;
  if (hx1 <= x0 || hx0 >= x1 || hz1 <= z0 || hz0 >= z1) return [r];
  const out = [];
  if (hz0 > z0) out.push([x0, z0, x1, hz0]);
  if (hz1 < z1) out.push([x0, hz1, x1, z1]);
  if (hx0 > x0) out.push([x0, Math.max(z0, hz0), hx0, Math.min(z1, hz1)]);
  if (hx1 < x1) out.push([hx1, Math.max(z0, hz0), x1, Math.min(z1, hz1)]);
  return out;
}

// ------------------------------------------------------------- the house
export function buildHouse(T, lib) {
  prepareShared(T, lib);
  const root = new T.Group();
  const batch = new Batch(T);
  const mats = new Mats(T, lib);
  const out = {
    root, mats, doors: new Map(), switches: new Map(), fixtures: [], interact: [], embers: [], monitorLeds: [],
    clock: null, rocker: null, glassMat: null, backdropMat: null, groundMat: null, rain: null, curtains: [],
  };
  const add = (geo, mat, matrix) => batch.add(geo, mat, matrix);
  const trim = mats.get('painted', { rough: 0.55 });
  const trimDark = mats.get('woodDark', { rough: 0.45 });
  const ceilingMat = mats.get('ceiling', { ns: 0.5 });
  const hole = [STAIRS.x0, STAIRS.zTop, STAIRS.x1, STAIRS.zBottom];

  // ---- floors and ceilings
  for (const room of ROOMS) {
    const Y = LEVEL_Y[room.level];
    const floorMat = mats.get(room.floor, { ns: 1 });
    const rect = [room.x0, room.z0, room.x1, room.z1];
    const floorRects = room.id === 'upper' ? rectMinus(rect, hole) : [rect];
    for (const r of floorRects) add(rectXZ(T, ...r, Y, true), floorMat);
    const ceilRects = room.id === 'hall' ? rectMinus(rect, hole) : [rect];
    for (const r of ceilRects) add(rectXZ(T, ...r, Y + CEIL, false), ceilingMat);
  }
  // the edge of the upstairs floor around the stairwell
  const edgeMat = mats.get('painted', { rough: 0.6 });
  add(wallQuad(T, 'x', STAIRS.zTop, STAIRS.x0, STAIRS.x1, CEIL, UP, 1), edgeMat);
  add(wallQuad(T, 'x', STAIRS.zBottom, STAIRS.x0, STAIRS.x1, CEIL, UP, -1), edgeMat);
  add(wallQuad(T, 'z', STAIRS.x1, STAIRS.zTop, STAIRS.zBottom, CEIL, UP, -1), edgeMat);
  add(wallQuad(T, 'z', 8.07, STAIRS.zTop, STAIRS.zBottom, CEIL - 0.01, UP + 0.01, 1), mats.get('damaskGreen'));

  // ---- walls: each room's inside faces, with openings, trim and wainscoting
  const wallFor = (l, axis, line, s0, s1) => WALLS.find((w) => w.l === l && w.axis === axis && Math.abs(w.at - line) < 1e-6 && w.from <= s0 + 1e-6 && w.to >= s1 - 1e-6);
  for (const room of ROOMS) {
    const Y = LEVEL_Y[room.level];
    const wallMat = mats.get(room.wall, { ns: 0.7 });
    const panelMat = mats.get('woodDark', { rough: 0.5 });
    const sides = [
      { axis: 'x', line: room.z0, dir: 1, s0: room.x0, s1: room.x1 },
      { axis: 'x', line: room.z1, dir: -1, s0: room.x0, s1: room.x1 },
      { axis: 'z', line: room.x0, dir: 1, s0: room.z0, s1: room.z1 },
      { axis: 'z', line: room.x1, dir: -1, s0: room.z0, s1: room.z1 },
    ];
    for (const sd of sides) {
      const w = wallFor(room.level, sd.axis, sd.line, sd.s0, sd.s1);
      if (!w) continue;
      const face = sd.line + sd.dir * (w.t / 2);
      const opens = (w.open || []).filter((o) => o.b > sd.s0 && o.a < sd.s1).sort((p, q) => p.a - q.a);
      // solid pieces of this face
      const pieces = [];
      let cur = sd.s0;
      for (const o of opens) {
        if (o.a > cur) pieces.push([cur, o.a, 0, CEIL]);
        const top = o.kind === 'window' ? WIN_TOP : o.kind === 'arch' ? ARCH_H : DOOR_H;
        pieces.push([o.a, o.b, top, CEIL]);
        if (o.kind === 'window') pieces.push([o.a, o.b, 0, SILL]);
        cur = o.b;
      }
      if (cur < sd.s1) pieces.push([cur, sd.s1, 0, CEIL]);
      for (const [a, b, y0, y1] of pieces) {
        if (room.wainscot && y0 < 0.95) {
          add(wallQuad(T, sd.axis, face, a, b, Y + y0, Y + Math.min(0.95, y1), sd.dir), panelMat);
          if (y1 > 0.95) add(wallQuad(T, sd.axis, face, a, b, Y + 0.95, Y + y1, sd.dir), wallMat);
          // chair rail + panel stiles
          const railM = sd.axis === 'x' ? m4(T, (a + b) / 2, Y + 0.95, face + sd.dir * 0.015) : m4(T, face + sd.dir * 0.015, Y + 0.95, (a + b) / 2);
          add(sd.axis === 'x' ? box(T, b - a, 0.05, 0.03) : box(T, 0.03, 0.05, b - a), trimDark, railM);
          if (y1 >= 0.95) {
            for (let s = a + 0.3; s < b - 0.15; s += 0.6) {
              const sm = sd.axis === 'x' ? m4(T, s, Y + 0.5, face + sd.dir * 0.01) : m4(T, face + sd.dir * 0.01, Y + 0.5, s);
              add(sd.axis === 'x' ? box(T, 0.05, 0.8, 0.02) : box(T, 0.02, 0.8, 0.05), trimDark, sm);
            }
          }
        } else {
          add(wallQuad(T, sd.axis, face, a, b, Y + y0, Y + y1, sd.dir), wallMat);
        }
        if (y0 === 0 && (b - a) > 0.05) { // baseboard
          const bm = sd.axis === 'x' ? m4(T, (a + b) / 2, Y + 0.07, face + sd.dir * 0.01) : m4(T, face + sd.dir * 0.01, Y + 0.07, (a + b) / 2);
          add(sd.axis === 'x' ? box(T, b - a, 0.14, 0.02) : box(T, 0.02, 0.14, b - a), room.wainscot ? trimDark : trim, bm);
        }
      }
      // crown moulding along the whole side
      const cm = sd.axis === 'x' ? m4(T, (sd.s0 + sd.s1) / 2, Y + CEIL - 0.04, face + sd.dir * 0.03) : m4(T, face + sd.dir * 0.03, Y + CEIL - 0.04, (sd.s0 + sd.s1) / 2);
      add(sd.axis === 'x' ? box(T, sd.s1 - sd.s0, 0.08, 0.06) : box(T, 0.06, 0.08, sd.s1 - sd.s0), trim, cm);
      // casings around doors / arches / windows on this face
      for (const o of opens) {
        const top = o.kind === 'window' ? WIN_TOP : o.kind === 'arch' ? ARCH_H : DOOR_H;
        const bot = o.kind === 'window' ? SILL : 0;
        const along = (s, y, wAlong, h) => (sd.axis === 'x'
          ? [box(T, wAlong, h, 0.025), m4(T, s, Y + y, face + sd.dir * 0.0125)]
          : [box(T, 0.025, h, wAlong), m4(T, face + sd.dir * 0.0125, Y + y, s)]);
        for (const s of [o.a - 0.045, o.b + 0.045]) { const [g, m] = along(s, (bot + top) / 2 + 0.04, 0.09, top - bot + 0.08); add(g, trim, m); }
        { const [g, m] = along((o.a + o.b) / 2, top + 0.06, o.b - o.a + 0.22, 0.12); add(g, trim, m); }
        if (o.kind === 'window') {
          const [g, m] = along((o.a + o.b) / 2, SILL - 0.06, o.b - o.a + 0.2, 0.1);
          add(g, trim, m);
          // interior sill board
          const sg = sd.axis === 'x' ? box(T, o.b - o.a + 0.16, 0.03, 0.09) : box(T, 0.09, 0.03, o.b - o.a + 0.16);
          const smx = sd.axis === 'x' ? m4(T, (o.a + o.b) / 2, Y + SILL, face + sd.dir * 0.03) : m4(T, face + sd.dir * 0.03, Y + SILL, (o.a + o.b) / 2);
          add(sg, trim, smx);
          if (w.ext) curtains(T, out, mats, room, sd, face, o, Y, add);
        }
      }
    }
  }

  // ---- reveals (the inside of each opening), window sashes + glass
  out.glassMat = glassMaterial(T);
  const sash = mats.get('painted', { rough: 0.5 });
  for (const w of WALLS) {
    const Y = LEVEL_Y[w.l];
    for (const o of w.open || []) {
      const top = o.kind === 'window' ? WIN_TOP : o.kind === 'arch' ? ARCH_H : DOOR_H;
      const bot = o.kind === 'window' ? SILL : 0;
      const t = w.t;
      if (w.axis === 'x') {
        add(wallQuad(T, 'z', o.a, w.at - t / 2, w.at + t / 2, Y + bot, Y + top, 1), trim);
        add(wallQuad(T, 'z', o.b, w.at - t / 2, w.at + t / 2, Y + bot, Y + top, -1), trim);
        add(rectXZ(T, o.a, w.at - t / 2, o.b, w.at + t / 2, Y + top, false), trim);
        if (o.kind === 'window') add(rectXZ(T, o.a, w.at - t / 2, o.b, w.at + t / 2, Y + bot, true), trim);
        if (o.kind === 'door' && o.door !== 'front' && o.door !== 'back') add(rectXZ(T, o.a, w.at - t / 2, o.b, w.at + t / 2, Y + 0.004, true), trimDark);
      } else {
        add(wallQuad(T, 'x', o.a, w.at - t / 2, w.at + t / 2, Y + bot, Y + top, 1), trim);
        add(wallQuad(T, 'x', o.b, w.at - t / 2, w.at + t / 2, Y + bot, Y + top, -1), trim);
        add(rectXZ(T, w.at - t / 2, o.a, w.at + t / 2, o.b, Y + top, false), trim);
        if (o.kind === 'window') add(rectXZ(T, w.at - t / 2, o.a, w.at + t / 2, o.b, Y + bot, true), trim);
        if (o.kind === 'door') add(rectXZ(T, w.at - t / 2, o.a, w.at + t / 2, o.b, Y + 0.004, true), trimDark);
      }
      if (o.kind !== 'window') continue;
      // the sash: frame + muntins (2 × 3 panes) and the rain-streaked glass in the middle of the wall
      const wd = o.b - o.a; const ht = top - bot; const mid = (o.a + o.b) / 2; const yc = Y + (top + bot) / 2;
      const place = (x, y, z) => (w.axis === 'x' ? m4(T, x, y, w.at + z) : m4(T, w.at + z, y, x, 0, PI / 2, 0));
      const bar = (lenAlong, h) => box(T, lenAlong, h, 0.05);
      add(bar(wd, 0.06), sash, place(mid, Y + top - 0.03, 0));
      add(bar(wd, 0.06), sash, place(mid, Y + bot + 0.03, 0));
      add(bar(0.06, ht), sash, place(o.a + 0.03, yc, 0));
      add(bar(0.06, ht), sash, place(o.b - 0.03, yc, 0));
      add(bar(wd, 0.05), sash, place(mid, yc, 0)); // meeting rail
      add(bar(0.03, ht), sash, place(mid, yc, 0));
      for (const f of [0.25, 0.75]) add(bar(wd, 0.025), sash, place(mid, Y + bot + ht * (f < 0.5 ? 0.25 : 0.75), 0));
      const glass = new T.Mesh(new T.PlaneGeometry(wd - 0.04, ht - 0.04), out.glassMat);
      if (w.axis === 'x') glass.position.set(mid, yc, w.at); else { glass.position.set(w.at, yc, mid); glass.rotation.y = PI / 2; }
      glass.renderOrder = 3;
      root.add(glass);
    }
  }

  stairs(T, add, mats, trim, trimDark);
  for (const f of FURNITURE) furniture(T, f, add, mats, out);
  for (const d of DECOR) decor(T, d, add, mats);
  doors(T, root, mats, out);
  switches(T, root, mats, out);
  fixtures(T, root, add, mats, out);
  exterior(T, root, add, mats, out, lib);
  batch.build(root);
  return out;
}

// ------------------------------------------------------------- curtains
function curtains(T, out, mats, room, sd, face, o, Y, add) {
  const heavy = ['living', 'dining', 'office', 'master'].includes(room.id);
  const mat = heavy ? mats.get(room.id === 'office' ? 'velvetGreen' : 'velvetRed', { double: true, ns: 0.5 }) : mats.get('linen', { double: true, color: room.id === 'spare' ? '#a89c84' : '#e0d8c8' });
  const len = WIN_TOP + 0.25;
  for (const side of [-1, 1]) {
    const g = new T.PlaneGeometry(0.42, len, 14, 1);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) p.setZ(i, Math.sin((p.getX(i) + side) * 34) * 0.035 + Math.sin(p.getX(i) * 11) * 0.015);
    g.computeVertexNormals();
    const s = side < 0 ? o.a - 0.1 : o.b + 0.1;
    const m = sd.axis === 'x' ? m4(T, s, Y + 0.1 + len / 2, face + sd.dir * 0.09, 0, sd.dir > 0 ? 0 : PI, 0) : m4(T, face + sd.dir * 0.09, Y + 0.1 + len / 2, s, 0, sd.dir > 0 ? PI / 2 : -PI / 2, 0);
    add(g, mat, m);
  }
  // rod
  const rodM = sd.axis === 'x' ? m4(T, (o.a + o.b) / 2, Y + WIN_TOP + 0.37, face + sd.dir * 0.1, 0, 0, PI / 2) : m4(T, face + sd.dir * 0.1, Y + WIN_TOP + 0.37, (o.a + o.b) / 2, PI / 2, 0, 0);
  add(cyl(T, 0.012, 0.012, o.b - o.a + 0.7, 8), mats.get('brass', { metal: 0.8, rough: 0.4 }), rodM);
}

// ---------------------------------------------------------------- glass
/** Window glass: dark, with rain running down it; `flash` brightens it for lightning. */
function glassMaterial(T) {
  return new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
    uniforms: { time: { value: 0 }, flash: { value: 0 } },
    vertexShader: `varying vec2 vUv; varying vec3 vW; void main(){ vUv = uv; vec4 w = modelMatrix * vec4(position,1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `
      uniform float time; uniform float flash; varying vec2 vUv; varying vec3 vW;
      float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float drops(vec2 uv, float scale, float t){
        vec2 g = uv * scale; vec2 id = floor(g); vec2 f = fract(g);
        float h = hash(id);
        float y = fract(f.y + t * (0.15 + h * 0.35) + h);
        float d = length(vec2((f.x - 0.5 - sin(y * 6.0 + h * 9.0) * 0.08) * 2.6, (y - 0.5) * 6.0));
        float drop = smoothstep(0.55, 0.0, d);
        float trail = smoothstep(0.06, 0.0, abs(f.x - 0.5 - sin(f.y * 7.0 + h * 9.0) * 0.08)) * smoothstep(0.5, 1.0, y) * 0.5;
        return max(drop, trail) * step(0.45, hash(id + 3.1));
      }
      void main(){
        vec2 uv = vec2(vUv.x * 1.6, vUv.y * 2.4) + vW.xz * 0.37;
        float d = drops(uv, 9.0, time) + drops(uv + 0.37, 15.0, time * 1.3) * 0.7;
        vec3 col = vec3(0.012, 0.016, 0.024) + d * vec3(0.03, 0.035, 0.045);
        col += flash * (vec3(0.45, 0.5, 0.62) + d * 0.8);
        gl_FragColor = vec4(col, 0.28 + d * 0.35 + flash * 0.25);
      }`,
  });
}

// ---------------------------------------------------------------- stairs
function stairs(T, add, mats, trim, trimDark) {
  const s = STAIRS;
  const n = s.steps;
  const rise = UP / n; const run = (s.zBottom - s.zTop) / n;
  const tread = mats.get('oak', { ns: 0.8 });
  const xc = (s.x0 + s.x1) / 2; const wd = s.x1 - s.x0;
  for (let i = 0; i < n; i++) {
    const top = (i + 1) * rise;
    const zFront = s.zBottom - i * run;
    add(box(T, wd, 0.035, run + 0.03), tread, m4(T, xc, top - 0.0175, zFront - run / 2 + 0.015));
    add(wallQuad(T, 'x', zFront - 0.0, s.x0, s.x1, top - rise, top - 0.035, 1), trim);
    // a balustrade post on the open side of every step
    add(box(T, 0.032, 0.92, 0.032), trim, m4(T, s.x1 - 0.06, top + 0.46, zFront - run / 2));
  }
  // handrail + newel post
  const len = Math.hypot(s.zBottom - s.zTop, UP);
  add(box(T, 0.07, 0.06, len + 0.15), trimDark, m4(T, s.x1 - 0.06, UP / 2 + 0.93, (s.zTop + s.zBottom) / 2, Math.atan2(UP, s.zBottom - s.zTop), 0, 0));
  add(box(T, 0.11, 1.15, 0.11), trimDark, m4(T, s.x1 - 0.06, 0.575, s.zBottom + 0.05));
  add(box(T, 0.15, 0.06, 0.15), trimDark, m4(T, s.x1 - 0.06, 1.18, s.zBottom + 0.05));
  // the closet wall under the stairs (sloping top) and the stairs' high end
  const zc = s.zBottom - ((CEIL + 0.05) / UP) * (s.zBottom - s.zTop);
  const closet = mats.get('painted', { rough: 0.6 });
  const pts = [[s.zTop, 0], [s.zBottom, 0], [zc, CEIL], [s.zTop, CEIL]];
  const g = quad(T, pts.map(([z, y]) => [s.x1, y, z]), pts.map(([z, y]) => [-z, y]));
  // make sure it faces +x (into the hall)
  g.computeVertexNormals();
  if (g.attributes.normal.getX(0) < 0) {
    const p = pts.slice().reverse();
    add(quad(T, p.map(([z, y]) => [s.x1, y, z]), p.map(([z, y]) => [-z, y])), closet);
  } else add(g, closet);
  add(box(T, 0.03, 0.12, len), trim, m4(T, s.x1 + 0.01, UP / 2 - 0.1, (s.zTop + s.zBottom) / 2, Math.atan2(UP, s.zBottom - s.zTop), 0, 0));
  // a little closet door under the stairs (always shut)
  add(box(T, 0.03, 1.5, 0.7), mats.get('painted', { rough: 0.5 }), m4(T, s.x1 + 0.016, 0.76, 4.4));
  add(sphere(T, 0.025), mats.plain('#8a6a30', { metal: 0.9, rough: 0.35 }), m4(T, s.x1 + 0.04, 0.85, 4.15));
  add(wallQuad(T, 'x', s.zTop, s.x0, s.x1, 0, CEIL, -1), mats.get('damaskGreen'));
  // upstairs railing around the stairwell
  const yU = UP;
  for (let z = s.zTop + 0.06; z < s.zBottom; z += 0.13) add(box(T, 0.03, 0.88, 0.03), trim, m4(T, s.x1 - 0.03, yU + 0.44, z));
  for (let x = s.x0 + 0.08; x < s.x1; x += 0.13) add(box(T, 0.03, 0.88, 0.03), trim, m4(T, x, yU + 0.44, s.zBottom - 0.03));
  add(box(T, 0.07, 0.06, s.zBottom - s.zTop), trimDark, m4(T, s.x1 - 0.03, yU + 0.91, (s.zTop + s.zBottom) / 2));
  add(box(T, s.x1 - s.x0, 0.06, 0.07), trimDark, m4(T, xc, yU + 0.91, s.zBottom - 0.03));
  for (const z of [s.zTop + 0.02, s.zBottom - 0.03]) add(box(T, 0.1, 1.0, 0.1), trimDark, m4(T, s.x1 - 0.03, yU + 0.5, z));
}

// ------------------------------------------------------------- furniture
function furniture(T, f, add, mats, out) {
  const Y = LEVEL_Y[f.l] + (f.y || 0);
  const base = m4(T, f.x, Y, f.z, 0, (f.r * PI) / 2, 0);
  const P = (geo, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => add(geo, mat, base.clone().multiply(m4(T, x, y, z, rx, ry, rz)));
  const world = (x, y, z) => new T.Vector3(x, y, z).applyMatrix4(base);
  const dyn = (geo, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => {
    const mesh = new T.Mesh(geo, mat);
    mesh.applyMatrix4(base.clone().multiply(m4(T, x, y, z, rx, ry, rz)));
    out.root.add(mesh);
    return mesh;
  };
  const room = roomAt(f.l, f.x, f.z);
  const wood = mats.get('woodDark', { rough: 0.5 });
  const woodMid = mats.get('woodMid', { rough: 0.55 });
  const brass = mats.get('brass', { metal: 0.85, rough: 0.35 });
  const steel = mats.get('steel', { metal: 0.8, rough: 0.4 });
  const painted = mats.get('painted', { rough: 0.55 });
  const marble = mats.get('marble', { rough: 0.4 });
  const linen = mats.get('linen');
  const porcelain = mats.get('porcelain', { rough: 0.3 });
  const legs4 = (w, d, h, t = 0.045, mat = wood, inset = 0.04) => {
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) P(box(T, t, h, t), mat, sx * (w / 2 - inset), h / 2, sz * (d / 2 - inset));
  };
  const lamp = (x, y, z, id, power = 14) => {
    // ceramic base + linen shade that glows when its room light is on
    P(lathe(T, [[0, 0], [0.07, 0.01], [0.08, 0.1], [0.05, 0.2], [0.02, 0.28], [0, 0.29]]), porcelain, x, y, z);
    const shadeMat = mats.glow('#d8ccb0', '#ffb36a', { transparent: true, opacity: 0.92 });
    dyn(lathe(T, [[0.17, 0], [0.11, 0.2], [0.0, 0.2]], 18), shadeMat, x, y + 0.24, z).material.side = T.DoubleSide;
    out.fixtures.push({ id, kind: 'lamp', pos: world(x, y + 0.34, z), mats: [{ mat: shadeMat, on: 1.6 }], color: [1, 0.72, 0.42], power, range: 5.5, level: f.l });
  };
  const items = {
    clock() {
      P(box(T, 0.55, 0.25, 0.35), wood, 0, 0.125, 0);
      P(box(T, 0.42, 1.25, 0.28), wood, 0, 0.875, 0);
      P(box(T, 0.5, 0.52, 0.33), wood, 0, 1.76, 0);
      P(box(T, 0.56, 0.08, 0.37), wood, 0, 2.06, 0);
      P(box(T, 0.06, 0.12, 0.06), brass, 0, 2.16, 0);
      const faceTex = clockFace(T);
      P(cyl(T, 0.17, 0.17, 0.012, 32), mats.textured(faceTex, { rough: 0.5 }), 0, 1.76, 0.17, PI / 2, 0, 0);
      P(box(T, 0.24, 0.72, 0.01), mats.plain('#0a0806', { rough: 0.1 }), 0, 0.92, 0.141);
      const pend = new T.Group();
      pend.applyMatrix4(base.clone().multiply(m4(T, 0, 1.38, 0.152)));
      const rod = new T.Mesh(new T.BoxGeometry(0.012, 0.62, 0.006), brass);
      rod.position.y = -0.31;
      const bob = new T.Mesh(new T.CylinderGeometry(0.06, 0.06, 0.012, 24), brass);
      bob.rotation.x = PI / 2; bob.position.y = -0.64;
      pend.add(rod, bob);
      out.root.add(pend);
      const hands = [];
      for (const [len, wdt] of [[0.1, 0.012], [0.14, 0.007]]) {
        const hg = new T.BoxGeometry(wdt, len, 0.004);
        hg.translate(0, len / 2, 0);
        const hand = new T.Mesh(hg, mats.plain('#0a0806'));
        hand.applyMatrix4(base.clone().multiply(m4(T, 0, 1.76, 0.182)));
        out.root.add(hand);
        hands.push(hand);
      }
      out.clock = { pendulum: pend, hour: hands[0], minute: hands[1], pos: world(0, 1.6, 0) };
    },
    console() {
      P(box(T, 1.2, 0.04, 0.4), wood, 0, 0.78, 0);
      P(box(T, 1.12, 0.12, 0.36), wood, 0, 0.7, 0);
      legs4(1.2, 0.4, 0.66, 0.04);
      P(cyl(T, 0.03, 0.04, 0.24, 10), brass, -0.4, 0.92, 0);
      P(cyl(T, 0.012, 0.012, 0.16, 8), mats.plain('#e8e0d0'), -0.4, 1.12, 0);
      P(box(T, 0.16, 0.2, 0.02), wood, 0.35, 0.9, -0.1, -0.2, 0.3, 0); // a photo frame, face down-ish
    },
    coatrack() {
      P(cyl(T, 0.02, 0.025, 1.8, 10), wood, 0, 0.9, 0);
      P(box(T, 0.5, 0.04, 0.05), wood, 0, 0.03, 0);
      P(box(T, 0.05, 0.04, 0.5), wood, 0, 0.03, 0);
      for (let k = 0; k < 4; k++) P(cyl(T, 0.01, 0.01, 0.14, 6), wood, Math.cos(k * PI / 2) * 0.06, 1.72, Math.sin(k * PI / 2) * 0.06, 0, 0, PI / 3);
      P(lathe(T, [[0.07, 0], [0.16, -0.25], [0.22, -0.9], [0.24, -1.05]], 14), mats.get('linen', { color: '#2e2a26', double: true }), 0.05, 1.72, 0.02);
    },
    bench() {
      P(box(T, 1.2, 0.06, 0.42), wood, 0, 0.45, 0);
      legs4(1.2, 0.42, 0.42, 0.05);
    },
    rug() {
      const key = { persian: 'rugPersian', persian2: 'rugPersian2', runner: 'rugRunner', plain: 'rugPlain' }[f.pattern] || 'rugPersian';
      const g = new T.PlaneGeometry(f.w, f.d);
      g.rotateX(-PI / 2);
      P(g, mats.get(key, { noCast: true }), 0, 0.006, 0);
    },
    fireplace() {
      const brick = mats.get('brick', { ns: 1.2 });
      P(box(T, 0.45, 1.05, 0.6), brick, -0.725, 0.525, 0);
      P(box(T, 0.45, 1.05, 0.6), brick, 0.725, 0.525, 0);
      P(box(T, 1.0, 0.25, 0.6), brick, 0, 0.925, 0);
      P(box(T, 2.1, 0.08, 0.72), wood, 0, 1.21, 0.04);
      P(box(T, 1.7, CEIL - 1.25, 0.6), brick, 0, 1.25 + (CEIL - 1.25) / 2, 0);
      P(box(T, 1.0, 0.8, 0.04), mats.plain('#0b0807', { rough: 0.95 }), 0, 0.4, -0.27);
      P(box(T, 1.0, 0.02, 0.56), mats.plain('#120c0a', { rough: 0.95 }), 0, 0.01, 0);
      P(box(T, 2.0, 0.04, 0.5), marble, 0, 0.02, 0.55);
      for (const [x, ry] of [[-0.2, 0.3], [0.15, -0.2], [0, 0]]) P(cyl(T, 0.06, 0.07, 0.6, 10), mats.plain('#1a120c', { rough: 0.9 }), x, 0.1 + (x === 0 ? 0.08 : 0), -0.05, 0, ry, PI / 2);
      for (let k = 0; k < 7; k++) {
        const em = mats.glow('#1a0a04', '#ff5a14');
        out.embers.push(em);
        dyn(sphere(T, 0.03 + (k % 3) * 0.012, 8, 6), em, -0.3 + k * 0.1, 0.05, -0.05 + (k % 2) * 0.08);
      }
      P(box(T, 0.9, 0.02, 0.02), steel, 0, 0.18, 0.15);
    },
    sofa() {
      const fab = mats.get(room && room.id === 'living' ? 'velvetRed' : 'velvetGreen', { ns: 0.5 });
      P(box(T, 2.2, 0.25, 0.9), fab, 0, 0.21, 0);
      for (const x of [-0.69, 0, 0.69]) P(box(T, 0.68, 0.14, 0.64), fab, x, 0.4, 0.1);
      P(box(T, 2.2, 0.5, 0.22), fab, 0, 0.6, -0.36);
      for (const x of [-0.69, 0, 0.69]) P(box(T, 0.66, 0.38, 0.12), fab, x, 0.63, -0.2, -0.15, 0, 0);
      for (const sx of [-1, 1]) P(box(T, 0.2, 0.32, 0.9), fab, sx * 1.0, 0.5, 0);
      legs4(2.15, 0.85, 0.08, 0.05);
    },
    armchair() {
      const fab = mats.get(room && room.id === 'living' ? 'velvetGreen' : 'leather', { ns: 0.6 });
      P(box(T, 0.9, 0.25, 0.85), fab, 0, 0.21, 0);
      P(box(T, 0.6, 0.13, 0.6), fab, 0, 0.4, 0.08);
      P(box(T, 0.9, 0.62, 0.18), fab, 0, 0.66, -0.36);
      for (const sx of [-1, 1]) P(box(T, 0.15, 0.3, 0.85), fab, sx * 0.375, 0.47, 0);
      legs4(0.85, 0.8, 0.08, 0.05);
    },
    coffeetable() {
      P(box(T, 1.2, 0.04, 0.6), wood, 0, 0.43, 0);
      P(box(T, 1.1, 0.02, 0.5), wood, 0, 0.12, 0);
      legs4(1.2, 0.6, 0.41, 0.04);
      P(box(T, 0.22, 0.05, 0.16), mats.plain('#4a1a1a', { rough: 0.8 }), -0.3, 0.475, 0.05, 0, 0.2, 0);
      P(box(T, 0.2, 0.04, 0.15), mats.plain('#1a2a3a', { rough: 0.8 }), -0.3, 0.52, 0.04, 0, -0.1, 0);
    },
    piano() {
      const black = mats.get('woodBlack', { rough: 0.22 });
      P(box(T, 1.5, 0.7, 0.6), black, 0, 0.35, 0);
      P(box(T, 1.5, 0.58, 0.36), black, 0, 1.0, -0.12);
      P(box(T, 1.52, 0.03, 0.38), black, 0, 1.3, -0.12);
      P(box(T, 1.42, 0.06, 0.26), black, 0, 0.72, 0.36);
      P(new T.PlaneGeometry(1.32, 0.16).rotateX(-PI / 2), mats.textured(pianoKeys(T), { rough: 0.35 }), 0, 0.752, 0.38);
      P(box(T, 1.4, 0.2, 0.02), black, 0, 0.88, 0.25);
      for (const sx of [-1, 1]) P(box(T, 0.06, 0.7, 0.06), black, sx * 0.66, 0.35, 0.44);
      P(new T.PlaneGeometry(0.4, 0.28), mats.textured(pageTexCache(T), { rough: 0.8, double: true }), 0, 1.02, 0.07, -0.25, 0, 0);
      for (const sx of [-1, 1]) P(cyl(T, 0.025, 0.035, 0.22, 10), brass, sx * 0.55, 1.42, -0.12);
    },
    bookshelf() {
      const h = f.h;
      for (const sx of [-1, 1]) P(box(T, 0.03, h, 0.35), wood, sx * 0.485, h / 2, 0);
      P(box(T, 1.0, 0.04, 0.36), wood, 0, h - 0.02, 0);
      P(box(T, 1.0, 0.1, 0.35), wood, 0, 0.05, 0);
      P(box(T, 0.97, h, 0.02), wood, 0, h / 2, -0.165);
      const books = mats.textured(booksTexCache(T), { rough: 0.75 });
      const shelves = Math.floor((h - 0.1) / 0.38);
      for (let k = 0; k < shelves; k++) {
        const y = 0.1 + k * 0.38;
        P(box(T, 0.94, 0.025, 0.33), wood, 0, y, 0.01);
        const bh = 0.26 + ((k * 7 + Math.round(f.x * 3)) % 4) * 0.015;
        const g = new T.BoxGeometry(0.92, bh, 0.24);
        const uv = g.attributes.uv;
        const v0 = (k % 2) * 0.5; const u0 = ((k * 0.37 + f.z * 0.11) % 0.5);
        for (let i = 0; i < uv.count; i++) uv.setXY(i, u0 + uv.getX(i) * 0.5, v0 + uv.getY(i) * 0.48);
        P(g, books, 0, y + 0.0125 + bh / 2, 0.02);
      }
    },
    sidetable() {
      P(cyl(T, 0.25, 0.25, 0.03, 24), wood, 0, f.h - 0.015, 0);
      P(cyl(T, 0.035, 0.045, f.h - 0.05, 12), wood, 0, (f.h - 0.03) / 2, 0);
      P(cyl(T, 0.17, 0.2, 0.04, 20), wood, 0, 0.02, 0);
      if (f.lamp) lamp(0.05, f.h, 0.02, room ? room.id : 'living');
      if (f.vase) {
        P(lathe(T, [[0, 0], [0.06, 0.01], [0.08, 0.1], [0.04, 0.24], [0.05, 0.28]]), porcelain, 0, f.h, 0);
        for (let k = 0; k < 6; k++) P(cyl(T, 0.004, 0.004, 0.32, 4), mats.plain('#3a2a1a'), Math.cos(k) * 0.02, f.h + 0.36, Math.sin(k) * 0.02, Math.cos(k * 2) * 0.25, 0, Math.sin(k * 2) * 0.25);
      }
    },
    plant() {
      P(cyl(T, 0.18, 0.13, 0.32, 16), mats.plain('#7a4030', { rough: 0.85 }), 0, 0.16, 0);
      P(cyl(T, 0.17, 0.17, 0.02, 16), mats.plain('#1a120c', { rough: 1 }), 0, 0.3, 0);
      const leaf = mats.plain('#3a3a1c', { rough: 0.8, double: true });
      for (let k = 0; k < 9; k++) {
        const a = (k / 9) * PI * 2;
        P(new T.PlaneGeometry(0.08, 0.6), leaf, Math.cos(a) * 0.05, 0.6 + (k % 3) * 0.1, Math.sin(a) * 0.05, Math.cos(a) * 0.5, a, Math.sin(a) * 0.5);
      }
    },
    diningtable() {
      P(box(T, 2.4, 0.05, 1.1), wood, 0, 0.735, 0);
      P(box(T, 2.2, 0.1, 0.95), wood, 0, 0.66, 0);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) P(lathe(T, [[0.035, 0], [0.05, 0.1], [0.03, 0.3], [0.045, 0.5], [0.035, 0.71]], 10), wood, sx * 1.08, 0, sz * 0.46);
      P(box(T, 2.0, 0.005, 0.32), linen, 0, 0.763, 0);
      P(cyl(T, 0.06, 0.08, 0.04, 14), brass, 0, 0.785, 0);
      P(cyl(T, 0.012, 0.016, 0.3, 8), brass, 0, 0.94, 0);
      for (const k of [-1, 0, 1]) P(cyl(T, 0.012, 0.012, 0.18, 8), mats.plain('#e8e0d0'), k * 0.12, 1.12, 0);
      P(box(T, 0.26, 0.012, 0.012), brass, 0, 1.03, 0);
      for (const [x, z] of [[-0.7, -0.35], [0.7, -0.35], [-0.7, 0.35], [0.7, 0.35], [-1.0, 0], [1.0, 0]]) P(cyl(T, 0.12, 0.1, 0.015, 20), porcelain, x, 0.768, z);
    },
    chair() {
      const fab = mats.get('velvetRed', { ns: 0.5 });
      P(box(T, 0.44, 0.05, 0.42), wood, 0, 0.45, 0);
      P(box(T, 0.4, 0.03, 0.38), fab, 0, 0.485, 0.01);
      legs4(0.44, 0.42, 0.45, 0.035, wood, 0.03);
      for (const sx of [-1, 1]) P(box(T, 0.035, 0.55, 0.035), wood, sx * 0.19, 0.73, -0.19);
      P(box(T, 0.42, 0.08, 0.03), wood, 0, 0.97, -0.19);
      P(box(T, 0.14, 0.42, 0.02), wood, 0, 0.72, -0.19);
    },
    sideboard() {
      P(box(T, 1.6, 0.76, 0.45), wood, 0, 0.47, 0);
      P(box(T, 1.64, 0.04, 0.48), wood, 0, 0.87, 0);
      legs4(1.55, 0.42, 0.1, 0.05);
      for (const x of [-0.4, 0.4]) P(box(T, 0.004, 0.6, 0.004), mats.plain('#0a0806'), x, 0.47, 0.226);
      for (const x of [-0.45, -0.35, 0.35, 0.45]) P(sphere(T, 0.015, 8, 6), brass, x, 0.5, 0.235);
      P(cyl(T, 0.2, 0.2, 0.01, 24), mats.get('steel', { metal: 0.9, rough: 0.25 }), 0.3, 0.895, 0);
      P(cyl(T, 0.04, 0.06, 0.3, 10), brass, -0.5, 1.04, 0);
    },
    cabinet() {
      P(box(T, 1.0, 0.85, 0.45), wood, 0, 0.425, 0);
      P(box(T, 0.96, 1.1, 0.35), wood, 0, 1.4, -0.05);
      P(box(T, 1.02, 0.06, 0.4), wood, 0, 1.98, -0.05);
      P(box(T, 0.86, 0.98, 0.01), mats.plain('#1a2024', { transparent: true, opacity: 0.25, rough: 0.05 }), 0, 1.4, 0.126);
      for (const y of [1.15, 1.5]) {
        P(box(T, 0.9, 0.015, 0.3), wood, 0, y, -0.05);
        for (const x of [-0.3, 0, 0.3]) P(cyl(T, 0.11, 0.11, 0.012, 20), porcelain, x, y + 0.12, -0.12, 1.3, 0, 0);
      }
    },
    counter() {
      const fronts = mats.get('painted', { color: '#b8b2a0', rough: 0.5 });
      P(box(T, f.w, 0.82, 0.58), fronts, 0, 0.49, -0.02);
      P(box(T, f.w, 0.08, 0.52), mats.plain('#141210', { rough: 0.9 }), 0, 0.04, -0.05);
      P(box(T, f.w + 0.02, 0.04, 0.64), marble, 0, 0.9, 0);
      const doorsN = Math.max(1, Math.round(f.w / 0.6));
      for (let k = 1; k < doorsN; k++) P(box(T, 0.004, 0.72, 0.004), mats.plain('#1a1814'), -f.w / 2 + (k * f.w) / doorsN, 0.48, 0.272);
      for (let k = 0; k < doorsN; k++) P(box(T, 0.1, 0.012, 0.02), brass, -f.w / 2 + ((k + 0.5) * f.w) / doorsN, 0.78, 0.285);
      if (f.sink) {
        const sx = f.sink - f.x;
        P(box(T, 0.62, 0.012, 0.42), mats.get('steel', { metal: 0.9, rough: 0.3 }), sx, 0.922, 0.02);
        P(box(T, 0.56, 0.01, 0.36), mats.plain('#0c0c0c', { rough: 0.3 }), sx, 0.93, 0.02);
        P(cyl(T, 0.015, 0.015, 0.3, 8), steel, sx, 1.06, -0.24);
        P(cyl(T, 0.012, 0.012, 0.2, 8), steel, sx, 1.2, -0.15, PI / 2, 0, 0);
      }
    },
    uppercab() {
      const fronts = mats.get('painted', { color: '#b8b2a0', rough: 0.5 });
      P(box(T, f.w, f.h, f.d), fronts, 0, f.h / 2, 0);
      const doorsN = Math.max(1, Math.round(f.w / 0.5));
      for (let k = 1; k < doorsN; k++) P(box(T, 0.004, f.h - 0.06, 0.004), mats.plain('#1a1814'), -f.w / 2 + (k * f.w) / doorsN, f.h / 2, f.d / 2 + 0.002);
    },
    fridge() {
      const enamel = mats.get('enamel', { rough: 0.3 });
      P(box(T, 0.78, 1.85, 0.7), enamel, 0, 0.925, 0);
      P(box(T, 0.78, 0.006, 0.01), mats.plain('#2a2a2a'), 0, 1.3, 0.352);
      P(box(T, 0.03, 0.3, 0.04), mats.get('steel', { metal: 0.95, rough: 0.2 }), 0.32, 1.1, 0.37);
      P(box(T, 0.03, 0.18, 0.04), mats.get('steel', { metal: 0.95, rough: 0.2 }), 0.32, 1.45, 0.37);
    },
    stove() {
      const enamel = mats.get('enamel', { rough: 0.3 });
      P(box(T, 0.76, 0.88, 0.66), enamel, 0, 0.44, 0);
      P(box(T, 0.76, 0.03, 0.66), mats.plain('#141414', { rough: 0.5 }), 0, 0.895, 0);
      for (const [x, z] of [[-0.18, -0.15], [0.18, -0.15], [-0.18, 0.15], [0.18, 0.15]]) P(cyl(T, 0.09, 0.09, 0.012, 20), mats.plain('#222', { rough: 0.6, metal: 0.4 }), x, 0.915, z);
      P(box(T, 0.6, 0.35, 0.01), mats.plain('#0a0a0a', { rough: 0.1 }), 0, 0.45, 0.331);
      for (let k = 0; k < 4; k++) P(cyl(T, 0.02, 0.02, 0.03, 10), mats.plain('#1a1a1a'), -0.24 + k * 0.16, 0.8, 0.34, PI / 2, 0, 0);
      P(box(T, 0.76, 0.22, 0.04), enamel, 0, 1.02, -0.31);
      P(cyl(T, 0.13, 0.11, 0.18, 18), mats.get('steel', { metal: 0.85, rough: 0.35 }), 0.18, 1.0, 0.15); // a pot left on the stove
    },
    island() {
      P(box(T, 2.0, 0.86, 0.96), mats.get('painted', { color: '#8a8270', rough: 0.5 }), 0, 0.44, 0);
      P(box(T, 2.06, 0.04, 1.06), marble, 0, 0.9, 0);
      P(cyl(T, 0.12, 0.08, 0.1, 16), porcelain, -0.5, 0.97, 0.1);
      for (let k = 0; k < 3; k++) P(sphere(T, 0.035, 8, 6), mats.plain('#6a2a1a'), -0.5 + (k - 1) * 0.04, 1.0, 0.1 + (k % 2) * 0.03);
    },
    stool() {
      P(cyl(T, 0.18, 0.18, 0.04, 18), wood, 0, 0.68, 0);
      for (let k = 0; k < 4; k++) { const a = (k * PI) / 2 + PI / 4; P(box(T, 0.03, 0.68, 0.03), wood, Math.cos(a) * 0.12, 0.34, Math.sin(a) * 0.12, Math.sin(a) * 0.08, 0, -Math.cos(a) * 0.08); }
    },
    desk() {
      P(box(T, f.w, 0.04, f.d), wood, 0, 0.74, 0);
      for (const sx of [-1, 1]) {
        P(box(T, 0.4, 0.7, f.d - 0.04), wood, sx * (f.w / 2 - 0.2), 0.36, 0);
        for (const y of [0.18, 0.4, 0.6]) P(box(T, 0.08, 0.012, 0.02), brass, sx * (f.w / 2 - 0.2), y, f.d / 2 - 0.01);
      }
      P(box(T, f.w - 0.8, 0.5, 0.02), wood, 0, 0.47, -f.d / 2 + 0.02);
      if (f.typewriter) {
        const tm = mats.plain('#1a1a1c', { rough: 0.35, metal: 0.5 });
        P(box(T, 0.42, 0.08, 0.32), tm, 0, 0.8, 0.02);
        P(box(T, 0.4, 0.06, 0.18), tm, 0, 0.86, -0.04, -0.3, 0, 0);
        P(cyl(T, 0.03, 0.03, 0.48, 12), mats.plain('#111'), 0, 0.9, -0.14, 0, 0, PI / 2);
        P(new T.PlaneGeometry(0.21, 0.26), mats.textured(pageTexCache(T), { rough: 0.8, double: true }), 0, 1.02, -0.15, -0.2, 0, 0);
        for (let k = 0; k < 4; k++) for (let j = 0; j < 10; j++) P(cyl(T, 0.009, 0.009, 0.01, 8), mats.plain('#ddd'), -0.16 + j * 0.035, 0.85 + k * 0.012, 0.16 - k * 0.03);
        P(box(T, 0.22, 0.09, 0.3), mats.textured(pageTexCache(T), { rough: 0.85 }), -0.5, 0.805, 0.05, 0, 0.15, 0);
        P(box(T, 0.22, 0.05, 0.3), mats.textured(pageTexCache(T), { rough: 0.85 }), 0.48, 0.785, 0.1, 0, -0.3, 0);
      }
      if (f.lamp) {
        // a banker's lamp: brass stem and a green glass shade
        P(cyl(T, 0.07, 0.08, 0.02, 16), brass, 0.25, 0.77, -0.22);
        P(cyl(T, 0.008, 0.008, 0.32, 8), brass, 0.25, 0.92, -0.22);
        const shade = mats.glow('#1e4a2a', '#9aff9a', { transparent: true, opacity: 0.95 });
        const g = new T.CylinderGeometry(0.06, 0.06, 0.3, 16, 1, true, 0, PI);
        dyn(g, shade, 0.25, 1.1, -0.2, 0, 0, PI / 2).material.side = T.DoubleSide;
        out.fixtures.push({ id: 'desklamp', kind: 'lamp', pos: world(0.25, 1.05, -0.2), mats: [{ mat: shade, on: 0.5 }], color: [1, 0.78, 0.5], power: 6, range: 5, level: f.l, always: true });
      }
      if (f.notebook) {
        P(box(T, 0.22, 0.02, 0.3), mats.plain('#3a1a1a', { rough: 0.8 }), -0.2, 0.77, 0.05, 0, 0.2, 0);
        P(cyl(T, 0.004, 0.004, 0.14, 6), mats.plain('#111'), 0.0, 0.765, 0.08, 0, 0.6, PI / 2);
      }
    },
    officechair() {
      const lea = mats.get('leather', { ns: 0.6 });
      P(box(T, 0.48, 0.08, 0.46), lea, 0, 0.47, 0);
      P(box(T, 0.46, 0.55, 0.06), lea, 0, 0.8, -0.2, -0.1, 0, 0);
      P(cyl(T, 0.025, 0.025, 0.4, 10), steel, 0, 0.23, 0);
      for (let k = 0; k < 5; k++) { const a = (k / 5) * PI * 2; P(box(T, 0.03, 0.03, 0.28), steel, Math.sin(a) * 0.14, 0.04, Math.cos(a) * 0.14, 0, a, 0); }
    },
    filecab() {
      const st = mats.get('steel', { metal: 0.6, rough: 0.5, color: '#6a6e66' });
      P(box(T, 0.5, 1.3, 0.6), st, 0, 0.65, 0);
      for (let k = 0; k < 4; k++) {
        P(box(T, 0.46, 0.004, 0.004), mats.plain('#1a1a1a'), 0, 0.33 * (k + 1) - 0.02, 0.302);
        P(box(T, 0.12, 0.02, 0.025), steel, 0, 0.33 * k + 0.2, 0.31);
      }
    },
    boxes() {
      const cb = mats.get('cardboard', { ns: 0.6 });
      P(box(T, f.w, f.h * 0.56, f.d), cb, 0, f.h * 0.28, 0);
      P(box(T, f.w * 0.8, f.h * 0.44, f.d * 0.82), cb, 0.04, f.h * 0.56 + f.h * 0.22, -0.02, 0, 0.12, 0);
      P(box(T, f.w * 0.82, 0.005, 0.3), cb, 0.04, f.h + 0.03, 0.12, -0.7, 0.12, 0);
    },
    chest() {
      P(box(T, 1.0, 0.44, 0.45), woodMid, 0, 0.22, 0);
      P(box(T, 1.02, 0.06, 0.47), woodMid, 0, 0.47, 0);
      for (const x of [-0.3, 0.3]) P(box(T, 0.04, 0.5, 0.48), brass, x, 0.25, 0);
    },
    hospitalbed() {
      const frame = mats.get('steel', { metal: 0.7, rough: 0.35, color: '#c8ccd0' });
      for (const sx of [-1, 1]) P(box(T, 0.04, 0.05, 2.1), frame, sx * 0.48, 0.45, 0);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        P(cyl(T, 0.02, 0.02, 0.4, 8), frame, sx * 0.46, 0.24, sz * 0.98);
        P(cyl(T, 0.04, 0.04, 0.03, 12), mats.plain('#1a1a1a'), sx * 0.46, 0.04, sz * 0.98, 0, 0, PI / 2);
      }
      P(box(T, 0.98, 0.04, 2.06), frame, 0, 0.48, 0);
      P(box(T, 0.94, 0.16, 1.98), linen, 0, 0.58, 0);
      P(box(T, 1.0, 0.5, 0.04), mats.plain('#b8b4ac', { rough: 0.5 }), 0, 0.72, -1.06);
      P(box(T, 1.0, 0.36, 0.04), mats.plain('#b8b4ac', { rough: 0.5 }), 0, 0.62, 1.06);
      for (const sx of [-1, 1]) for (const y of [0.74, 0.86]) P(box(T, 0.02, 0.02, 0.95), frame, sx * 0.5, y, -0.45);
      for (const sx of [-1, 1]) for (const z of [-0.9, -0.45, 0]) P(box(T, 0.02, 0.14, 0.02), frame, sx * 0.5, 0.79, z);
      P(box(T, 0.97, 0.03, 1.15), mats.get('linen', { color: '#9aa6b4' }), 0, 0.675, 0.42);
      P(box(T, 0.6, 0.1, 0.34), linen, 0, 0.7, -0.82);
    },
    ivstand() {
      P(cyl(T, 0.012, 0.012, 1.9, 8), steel, 0, 0.95, 0);
      for (let k = 0; k < 5; k++) { const a = (k / 5) * PI * 2; P(box(T, 0.02, 0.02, 0.32), steel, Math.sin(a) * 0.15, 0.03, Math.cos(a) * 0.15, 0, a, 0); }
      P(box(T, 0.2, 0.01, 0.01), steel, 0, 1.88, 0);
      P(box(T, 0.11, 0.2, 0.035), mats.plain('#cfd8d0', { transparent: true, opacity: 0.55, rough: 0.2 }), 0.08, 1.74, 0);
      P(cyl(T, 0.003, 0.003, 1.0, 4), mats.plain('#dfe4e0', { transparent: true, opacity: 0.6 }), -0.25, 1.15, 0.2, 0.5, 0, 0.9);
    },
    nightstand() {
      P(box(T, f.w, 0.56, f.d), woodMid, 0, 0.3, 0);
      P(box(T, f.w + 0.02, 0.03, f.d + 0.02), woodMid, 0, 0.585, 0);
      P(box(T, f.w - 0.06, 0.004, 0.004), mats.plain('#1a1208'), 0, 0.45, f.d / 2 + 0.002);
      P(sphere(T, 0.014, 8, 6), brass, 0, 0.5, f.d / 2 + 0.01);
      if (f.nightlight) {
        P(cyl(T, 0.05, 0.06, 0.03, 14), porcelain, -0.12, 0.615, 0.02);
        const shade = mats.glow('#d8c8a8', '#ff9a50', { transparent: true, opacity: 0.9 });
        dyn(lathe(T, [[0.09, 0], [0.06, 0.12], [0, 0.12]], 16), shade, -0.12, 0.66, 0.02).material.side = T.DoubleSide;
        out.fixtures.push({ id: 'nightlight', kind: 'lamp', pos: world(-0.12, 0.72, 0.02), mats: [{ mat: shade, on: 1.2 }], color: [1, 0.62, 0.32], power: 2.6, range: 4.5, level: f.l, always: true });
      }
      if (f.monitor) {
        P(box(T, 0.06, 0.1, 0.04), mats.plain('#e8e6e0', { rough: 0.4 }), 0.12, 0.65, 0.05);
        P(cyl(T, 0.004, 0.004, 0.1, 6), mats.plain('#222'), 0.14, 0.75, 0.05);
      }
      if (f.receiver) {
        P(box(T, 0.07, 0.11, 0.045), mats.plain('#e8e6e0', { rough: 0.4 }), 0.12, 0.655, 0.05);
        const led = mats.glow('#300', '#ff2010');
        out.monitorLeds.push(led);
        dyn(sphere(T, 0.006, 8, 6), led, 0.12, 0.69, 0.074);
        out.monitorPos = world(0.12, 0.66, 0.05);
      }
      if (f.lamp) lamp(-0.1, 0.6, -0.02, room ? room.id : 'guest', 10);
    },
    wheelchair() {
      const frame = mats.get('steel', { metal: 0.8, rough: 0.3, color: '#9aa0a8' });
      const lea = mats.get('leather', { color: '#2a2a2a' });
      P(box(T, 0.45, 0.04, 0.42), lea, 0, 0.5, 0);
      P(box(T, 0.45, 0.42, 0.03), lea, 0, 0.78, -0.21);
      for (const sx of [-1, 1]) {
        P(new T.TorusGeometry(0.29, 0.016, 8, 32), mats.plain('#1a1a1a', { rough: 0.6 }), sx * 0.29, 0.3, -0.05, 0, PI / 2, 0);
        P(new T.TorusGeometry(0.26, 0.006, 6, 32), frame, sx * 0.31, 0.3, -0.05, 0, PI / 2, 0);
        P(cyl(T, 0.05, 0.05, 0.025, 14), mats.plain('#1a1a1a'), sx * 0.2, 0.05, 0.32, 0, 0, PI / 2);
        P(box(T, 0.02, 0.02, 0.5), frame, sx * 0.23, 0.48, 0.0);
        P(box(T, 0.02, 0.52, 0.02), frame, sx * 0.23, 0.74, -0.23);
        P(box(T, 0.02, 0.02, 0.12), frame, sx * 0.23, 1.0, -0.29);
        P(box(T, 0.12, 0.01, 0.08), frame, sx * 0.1, 0.12, 0.38);
      }
    },
    dresser() {
      P(box(T, f.w, 0.84, f.d), wood, 0, 0.45, 0);
      P(box(T, f.w + 0.02, 0.03, f.d + 0.02), wood, 0, 0.885, 0);
      legs4(f.w - 0.04, f.d - 0.04, 0.06, 0.05);
      for (const y of [0.25, 0.5, 0.74]) {
        P(box(T, f.w - 0.06, 0.004, 0.004), mats.plain('#120c08'), 0, y + 0.11, f.d / 2 + 0.002);
        for (const x of [-0.3, 0.3]) P(sphere(T, 0.016, 8, 6), brass, x, y, f.d / 2 + 0.01);
      }
      P(box(T, 0.16, 0.08, 0.1), woodMid, -0.35, 0.94, 0);
      P(box(T, 0.05, 0.02, 0.2), mats.plain('#2a1a10'), 0.2, 0.91, 0.05, 0, 0.5, 0);
      for (let k = 0; k < 3; k++) P(cyl(T, 0.02, 0.025, 0.08 + k * 0.02, 10), mats.plain('#c8d8d0', { transparent: true, opacity: 0.5, rough: 0.05 }), 0.38 + k * 0.05, 0.94 + k * 0.01, -0.08);
    },
    wardrobe() {
      P(box(T, f.w, f.h - 0.1, f.d), wood, 0, (f.h - 0.1) / 2 + 0.06, 0);
      P(box(T, f.w + 0.06, 0.08, f.d + 0.04), wood, 0, f.h - 0.03, 0);
      P(box(T, 0.004, f.h - 0.25, 0.004), mats.plain('#0a0604'), 0, f.h / 2, f.d / 2 + 0.002);
      for (const x of [-0.05, 0.05]) P(sphere(T, 0.018, 8, 6), brass, x, 1.0, f.d / 2 + 0.01);
      legs4(f.w - 0.05, f.d - 0.05, 0.06, 0.06);
    },
    bed() {
      // on legs, with a dark gap underneath (you can hide under it)
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) P(box(T, 0.07, 0.32, 0.07), wood, sx * 0.78, 0.16, sz * 1.02);
      for (const sx of [-1, 1]) P(box(T, 0.05, 0.12, 2.1), wood, sx * 0.79, 0.32, 0);
      P(box(T, 1.52, 0.03, 1.95), wood, 0, 0.345, 0);
      P(box(T, 1.52, 0.2, 1.95), linen, 0, 0.46, 0);
      const quilt = mats.get('velvetRed', { color: '#8a6a6a', ns: 0.4, double: true });
      P(box(T, 1.6, 0.07, 1.5), quilt, 0, 0.595, 0.25);
      for (const sx of [-1, 1]) P(box(T, 0.02, 0.26, 1.5), quilt, sx * 0.81, 0.49, 0.25); // the quilt hanging over the sides
      for (const x of [-0.38, 0.38]) P(box(T, 0.62, 0.12, 0.36), linen, x, 0.62, -0.76);
      P(box(T, 1.66, 1.0, 0.06), wood, 0, 0.65, -1.04);
      P(box(T, 1.66, 0.3, 0.05), wood, 0, 0.45, 1.04);
    },
    suitcase() {
      P(box(T, 0.7, 0.22, 0.45), mats.get('leather', { color: '#6a4a2a' }), 0, 0.11, 0);
      P(box(T, 0.14, 0.03, 0.02), mats.plain('#1a1a1a'), 0, 0.23, 0.2);
    },
    bathtub() {
      const p = porcelain;
      for (const sx of [-1, 1]) P(box(T, 0.06, 0.48, 1.7), p, sx * 0.37, 0.38, 0);
      for (const sz of [-1, 1]) P(box(T, 0.68, 0.48, 0.06), p, 0, 0.38, sz * 0.82);
      P(box(T, 0.68, 0.06, 1.6), p, 0, 0.17, 0);
      P(box(T, 0.66, 0.01, 1.56), mats.plain('#3a3a2e', { rough: 0.1 }), 0, 0.21, 0); // a little old water
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) P(sphere(T, 0.05, 10, 8), brass, sx * 0.32, 0.07, sz * 0.72);
      P(cyl(T, 0.012, 0.012, 0.25, 8), mats.get('steel', { metal: 0.9, rough: 0.2 }), 0, 0.72, -0.82);
      P(cyl(T, 0.01, 0.01, 0.15, 8), mats.get('steel', { metal: 0.9, rough: 0.2 }), 0, 0.84, -0.76, PI / 2, 0, 0);
    },
    toilet() {
      P(lathe(T, [[0.12, 0], [0.16, 0.2], [0.19, 0.38], [0.0, 0.38]], 18), porcelain, 0, 0, 0.08);
      P(new T.TorusGeometry(0.16, 0.025, 8, 24), mats.plain('#e0dcd0', { rough: 0.3 }), 0, 0.4, 0.08, PI / 2, 0, 0);
      P(box(T, 0.4, 0.38, 0.18), porcelain, 0, 0.6, -0.24);
      P(box(T, 0.42, 0.03, 0.2), porcelain, 0, 0.8, -0.24);
    },
    vanity() {
      P(box(T, f.w, 0.82, f.d), mats.get('painted', { rough: 0.5 }), 0, 0.41, 0);
      P(box(T, f.w + 0.02, 0.04, f.d + 0.02), marble, 0, 0.84, 0);
      P(cyl(T, 0.18, 0.14, 0.02, 20), mats.plain('#0e0e0e', { rough: 0.2 }), 0, 0.855, 0.03);
      P(cyl(T, 0.012, 0.012, 0.18, 8), mats.get('steel', { metal: 0.9, rough: 0.2 }), 0, 0.95, -0.18);
      P(cyl(T, 0.01, 0.01, 0.12, 8), mats.get('steel', { metal: 0.9, rough: 0.2 }), 0, 1.03, -0.13, PI / 2, 0, 0);
    },
    sheeted() {
      const g = new T.BoxGeometry(f.w, f.h, f.d, 10, 8, 10);
      const p = g.attributes.position;
      for (let i = 0; i < p.count; i++) {
        let x = p.getX(i); let y = p.getY(i); let z = p.getZ(i);
        const ny = (y + f.h / 2) / f.h;
        const flare = (1 - ny) * (1 - ny) * 0.09;
        x *= 1 + flare / (f.w / 2); z *= 1 + flare / (f.d / 2);
        if (ny > 0.75) { const k = 1 - (ny - 0.75) * 0.35; x *= k; z *= k; }
        const wr = Math.sin(x * 9 + z * 7) * 0.02 + Math.sin(y * 11 + x * 5) * 0.015;
        x += Math.sign(x) * wr; z += Math.sign(z) * wr * 0.8; y += Math.cos(x * 8) * 0.01;
        p.setXYZ(i, x, y + f.h / 2, z);
      }
      g.computeVertexNormals();
      // (the tall one is a hiding place: single-sided, so from inside you see out and the screen draws the sheet)
      P(g, mats.get('sheet', { double: f.shape !== 'tall', ns: 0.6 }), 0, 0, 0);
    },
    rockingchair() {
      const g = new T.Group();
      const part = (geo, mat, x, y, z, rx = 0, ry = 0, rz = 0) => { const m = new T.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.set(rx, ry, rz, 'YXZ'); m.castShadow = true; m.receiveShadow = true; g.add(m); };
      // rockers: a 0.9 rad arc of a 0.9 m circle, lowest point touching the floor, running front to back
      for (const sx of [-1, 1]) part(new T.TorusGeometry(0.9, 0.02, 6, 20, 0.9), wood, sx * 0.25, 0.92, 0.0, 0, PI / 2, -PI / 2 - 0.45);
      part(box(T, 0.5, 0.04, 0.45), wood, 0, 0.45, 0);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) part(box(T, 0.035, 0.42, 0.035), wood, sx * 0.23, 0.24, sz * 0.18);
      for (let k = 0; k < 6; k++) part(cyl(T, 0.012, 0.012, 0.58, 6), wood, -0.2 + k * 0.08, 0.76, -0.24, -0.18, 0, 0);
      part(box(T, 0.52, 0.06, 0.04), wood, 0, 1.04, -0.29, -0.18, 0, 0);
      for (const sx of [-1, 1]) part(box(T, 0.04, 0.03, 0.42), wood, sx * 0.26, 0.66, 0);
      g.applyMatrix4(base);
      out.root.add(g);
      out.rocker = { group: g, base: g.rotation.x, phase: 0 };
    },
    dressform() {
      const fab = mats.get('linen', { color: '#4a4038' });
      P(lathe(T, [[0.0, 0], [0.13, 0.02], [0.17, 0.12], [0.13, 0.3], [0.16, 0.45], [0.19, 0.52], [0.12, 0.62], [0.05, 0.66], [0, 0.66]], 18), fab, 0, 0.92, 0);
      P(sphere(T, 0.03, 10, 8), wood, 0, 1.6, 0);
      P(cyl(T, 0.015, 0.015, 0.95, 8), wood, 0, 0.47, 0);
      for (let k = 0; k < 3; k++) { const a = (k / 3) * PI * 2; P(box(T, 0.025, 0.025, 0.3), wood, Math.sin(a) * 0.13, 0.05, Math.cos(a) * 0.13, 0.3, a, 0); }
    },
    mirrorstand() {
      P(box(T, 0.7, 1.6, 0.05), wood, 0, 0.8, 0);
      P(box(T, 0.6, 1.48, 0.01), mats.plain('#0b0d0f', { metal: 1, rough: 0.06 }), 0, 0.82, 0.03);
    },
  };
  const fn = items[f.t];
  if (fn) fn();
}

// caches for small canvas textures used in several places
let PAGE_TEX = null; let BOOKS_TEX = null; let KEYS_TEX = null; let LIB = null;
function pageTexCache() { return PAGE_TEX; }
function booksTexCache() { return BOOKS_TEX; }
function pianoKeys() { return KEYS_TEX; }
function clockFace(T) {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#e8dfc8'; g.beginPath(); g.arc(128, 128, 126, 0, PI * 2); g.fill();
  g.strokeStyle = '#2a2018'; g.lineWidth = 4; g.stroke();
  g.fillStyle = '#1a140e'; g.font = 'bold 26px Georgia, serif, "Noto Color Emoji"'; g.textAlign = 'center'; g.textBaseline = 'middle';
  const nums = ['XII', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI'];
  nums.forEach((n, i) => { const a = (i / 12) * PI * 2 - PI / 2; g.fillText(n, 128 + Math.cos(a) * 96, 128 + Math.sin(a) * 96); });
  const t = new T.CanvasTexture(c);
  t.colorSpace = T.SRGBColorSpace;
  return t;
}

// ------------------------------------------------------------------ decor
function decor(T, d, add, mats) {
  const Y = LEVEL_Y[d.l];
  const base = m4(T, d.x, Y + d.y, d.z, 0, (d.r * PI) / 2, 0);
  const P = (geo, mat, x = 0, y = 0, z = 0) => add(geo, mat, base.clone().multiply(m4(T, x, y, z)));
  const frameMat = d.t === 'mirror' ? mats.get('woodDark', { rough: 0.4 }) : mats.get('brass', { metal: 0.7, rough: 0.45, color: '#b0904a' });
  const fw = 0.06;
  P(box(T, d.w + fw * 2, fw, 0.04), frameMat, 0, d.h / 2 + fw / 2, 0.02);
  P(box(T, d.w + fw * 2, fw, 0.04), frameMat, 0, -d.h / 2 - fw / 2, 0.02);
  P(box(T, fw, d.h, 0.04), frameMat, -d.w / 2 - fw / 2, 0, 0.02);
  P(box(T, fw, d.h, 0.04), frameMat, d.w / 2 + fw / 2, 0, 0.02);
  if (d.t === 'mirror') P(new T.PlaneGeometry(d.w, d.h), mats.plain('#0c0f12', { metal: 1, rough: 0.05 }), 0, 0, 0.012);
  else P(new T.PlaneGeometry(d.w, d.h), mats.textured(LIB.painting(d.style), { rough: 0.65 }), 0, 0, 0.012);
}

// ------------------------------------------------------------------ doors
function doors(T, root, mats, out) {
  for (const d of DOORS) {
    const wdt = d.b - d.a - 0.012;
    const Y = LEVEL_Y[d.l];
    const outside = d.id === 'front' || d.id === 'back';
    const mat = outside ? mats.get('paintedDark', { rough: 0.45 }) : mats.get('painted', { rough: 0.5 });
    const leaf = new T.Group();
    const slab = new T.Mesh(box(T, wdt, 2.07, 0.045), mat);
    slab.position.set(wdt / 2, 1.035, 0);
    leaf.add(slab);
    for (const side of [-1, 1]) {
      for (const [px, py, pw, ph] of [[0.27, 1.55, 0.34, 0.7], [0.73, 1.55, 0.34, 0.7], [0.27, 0.6, 0.34, 0.85], [0.73, 0.6, 0.34, 0.85]]) {
        const panel = new T.Mesh(box(T, wdt * pw, ph, 0.012), mat);
        panel.position.set(wdt * px, py, side * 0.026);
        leaf.add(panel);
      }
      const knob = new T.Mesh(new T.SphereGeometry(0.03, 12, 10), mats.plain('#a07a38', { metal: 0.9, rough: 0.3 }));
      knob.position.set(wdt - 0.07, 1.0, side * 0.07);
      leaf.add(knob);
      const neck = new T.Mesh(new T.CylinderGeometry(0.012, 0.012, 0.05, 8), knob.material);
      neck.rotation.x = PI / 2; neck.position.set(wdt - 0.07, 1.0, side * 0.04);
      leaf.add(neck);
    }
    for (const y of [0.3, 1.8]) {
      const hinge = new T.Mesh(new T.BoxGeometry(0.02, 0.1, 0.05), mats.plain('#7a6a4a', { metal: 0.8, rough: 0.4 }));
      hinge.position.set(0.005, y, 0);
      leaf.add(hinge);
    }
    leaf.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; o.userData = { kind: 'door', id: d.id }; out.interact.push(o); } });
    const pivot = new T.Group();
    const hingeAt = d.hinge === 'a' ? d.a : d.b;
    if (d.axis === 'x') pivot.position.set(hingeAt + (d.hinge === 'a' ? 0.006 : -0.006), Y, d.at);
    else pivot.position.set(d.at, Y, hingeAt + (d.hinge === 'a' ? 0.006 : -0.006));
    const baseAngle = d.axis === 'x' ? (d.hinge === 'a' ? 0 : PI) : (d.hinge === 'a' ? -PI / 2 : PI / 2);
    const openSign = d.axis === 'x' ? (d.hinge === 'a' ? -d.swing : d.swing) : (d.hinge === 'a' ? d.swing : -d.swing);
    pivot.rotation.y = baseAngle;
    pivot.add(leaf);
    root.add(pivot);
    const mid = (d.a + d.b) / 2;
    out.doors.set(d.id, {
      def: d, pivot, baseAngle, openAngle: openSign * 1.5, angle: 0, target: 0,
      center: d.axis === 'x' ? new T.Vector3(mid, Y + 1.1, d.at) : new T.Vector3(d.at, Y + 1.1, mid),
    });
  }
}

// ---------------------------------------------------------------- switches
function switches(T, root, mats, out) {
  for (const room of ROOMS) {
    const s = room.switch;
    const Y = LEVEL_Y[room.level];
    const plate = new T.Mesh(new T.BoxGeometry(0.075, 0.12, 0.01), mats.plain('#d8d0bc', { rough: 0.35 }));
    plate.position.set(s.x + s.nx * 0.005, Y + 1.25, s.z + s.nz * 0.005);
    plate.rotation.y = Math.atan2(s.nx, s.nz);
    const toggle = new T.Mesh(new T.BoxGeometry(0.014, 0.034, 0.02), mats.plain('#4a3a2a', { rough: 0.4 }));
    toggle.position.z = 0.012;
    plate.add(toggle);
    plate.userData = { kind: 'switch', id: room.id };
    toggle.userData = plate.userData;
    root.add(plate);
    out.interact.push(plate, toggle);
    out.switches.set(room.id, { plate, toggle, room });
  }
}

// --------------------------------------------------------------- fixtures
function fixtures(T, root, add, mats, out) {
  const brass = mats.get('brass', { metal: 0.85, rough: 0.35 });
  const chain = (x, y0, y1, z) => add(cyl(T, 0.006, 0.006, y0 - y1, 6), brass, m4(T, x, (y0 + y1) / 2, z));
  for (const room of ROOMS) {
    const Y = LEVEL_Y[room.level];
    const top = Y + CEIL;
    for (const L of room.lights) {
      const rec = { id: room.id, kind: L.kind, mats: [], color: [1, 0.8, 0.58], power: 40, range: 9, level: room.level };
      const bulb = () => mats.glow('#f8f0e0', '#ffd9a0');
      if (L.kind === 'chandelier') {
        const y = top - 0.75;
        chain(L.x, top, y + 0.1, L.z);
        add(new T.TorusGeometry(0.32, 0.015, 8, 32), brass, m4(T, L.x, y, L.z, PI / 2, 0, 0));
        add(cyl(T, 0.04, 0.06, 0.25, 10), brass, m4(T, L.x, y + 0.02, L.z));
        for (let k = 0; k < 5; k++) {
          const a = (k / 5) * PI * 2;
          const bx = L.x + Math.cos(a) * 0.32; const bz = L.z + Math.sin(a) * 0.32;
          add(cyl(T, 0.022, 0.022, 0.1, 10), mats.plain('#e8e0d0'), m4(T, bx, y + 0.06, bz));
          const m = bulb();
          const b = new T.Mesh(new T.SphereGeometry(0.025, 10, 8), m);
          b.scale.set(1, 1.6, 1);
          b.position.set(bx, y + 0.14, bz);
          root.add(b);
          rec.mats.push({ mat: m, on: 2.2 });
        }
        rec.pos = new T.Vector3(L.x, y + 0.1, L.z);
        rec.power = 48;
      } else if (L.kind === 'lantern') {
        const y = top - 0.8;
        chain(L.x, top, y + 0.2, L.z);
        const frame = mats.plain('#2a241c', { metal: 0.7, rough: 0.4 });
        for (const [dx, dz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) add(box(T, 0.015, 0.36, 0.015), frame, m4(T, L.x + dx * 0.11, y, L.z + dz * 0.11));
        add(box(T, 0.26, 0.03, 0.26), frame, m4(T, L.x, y + 0.19, L.z));
        add(box(T, 0.24, 0.02, 0.24), frame, m4(T, L.x, y - 0.18, L.z));
        const glass = mats.glow('#e8e0c8', '#ffcf8a', { transparent: true, opacity: 0.35 });
        for (const [dx, dz, ry] of [[0, -0.11, 0], [0, 0.11, 0], [-0.11, 0, PI / 2], [0.11, 0, PI / 2]]) {
          const pane = new T.Mesh(new T.PlaneGeometry(0.21, 0.34), glass);
          pane.position.set(L.x + dx, y, L.z + dz); pane.rotation.y = ry;
          pane.material.side = T.DoubleSide;
          root.add(pane);
        }
        rec.mats.push({ mat: glass, on: 0.18 });
        const m = bulb();
        const b = new T.Mesh(new T.SphereGeometry(0.04, 12, 10), m);
        b.position.set(L.x, y, L.z);
        root.add(b);
        rec.mats.push({ mat: m, on: 2.5 });
        rec.pos = new T.Vector3(L.x, y, L.z);
        rec.power = 36;
      } else if (L.kind === 'pendant') {
        const y = top - 0.9;
        add(cyl(T, 0.004, 0.004, 0.8, 6), mats.plain('#111'), m4(T, L.x, top - 0.4, L.z));
        add(lathe(T, [[0.3, 0], [0.22, 0.05], [0.08, 0.2], [0.03, 0.24], [0, 0.24]], 24), mats.plain('#1e3a2a', { rough: 0.35, metal: 0.3, double: true }), m4(T, L.x, y, L.z));
        const m = bulb();
        const b = new T.Mesh(new T.SphereGeometry(0.045, 12, 10), m);
        b.position.set(L.x, y + 0.05, L.z);
        root.add(b);
        rec.mats.push({ mat: m, on: 3 });
        rec.pos = new T.Vector3(L.x, y - 0.05, L.z);
        rec.power = 44;
      } else if (L.kind === 'dome') {
        const m = mats.glow('#e8e2d4', '#ffe0b0', { transparent: true, opacity: 0.92 });
        const dome = new T.Mesh(new T.SphereGeometry(0.2, 20, 10, 0, PI * 2, PI / 2, PI / 2), m);
        dome.position.set(L.x, top - 0.005, L.z);
        dome.material.side = T.DoubleSide;
        root.add(dome);
        add(cyl(T, 0.22, 0.22, 0.02, 20), brass, m4(T, L.x, top - 0.01, L.z));
        rec.mats.push({ mat: m, on: 0.9 });
        rec.pos = new T.Vector3(L.x, top - 0.25, L.z);
        rec.power = 38;
      } else {
        const y = top - 0.8;
        add(cyl(T, 0.004, 0.004, 0.75, 6), mats.plain('#111'), m4(T, L.x, top - 0.38, L.z));
        const m = bulb();
        const b = new T.Mesh(new T.SphereGeometry(0.04, 12, 10), m);
        b.scale.set(1, 1.3, 1);
        b.position.set(L.x, y, L.z);
        root.add(b);
        rec.mats.push({ mat: m, on: 3.5 });
        rec.pos = new T.Vector3(L.x, y, L.z);
        rec.power = 30;
        rec.swing = b;
      }
      out.fixtures.push(rec);
    }
  }
  // the fire is a light too
  const fire = LAMPS.find((l) => l.id === 'fire');
  out.fixtures.push({ id: 'fire', kind: 'fire', pos: new T.Vector3(fire.x, LEVEL_Y[fire.l] + fire.y, fire.z), mats: out.embers.map((m) => ({ mat: m, on: 3 })), color: fire.color, power: fire.power, range: fire.range, level: fire.l, always: true, flicker: 'fire' });
}

// --------------------------------------------------------------- outside
function exterior(T, root, add, mats, out, lib) {
  // the night all around (seen through the windows)
  const nightTex = lib.night();
  nightTex.repeat.set(3, 1);
  const bd = new T.MeshBasicMaterial({ map: nightTex, side: T.BackSide, color: 0x9aa0a8 });
  const sky = new T.Mesh(new T.CylinderGeometry(42, 42, 40, 48, 1, true), bd);
  sky.position.set(W / 2, 0, D / 2);
  root.add(sky);
  out.backdropMat = bd;
  // wet ground outside
  const gm = new T.MeshStandardMaterial({ color: 0x0b0f0b, roughness: 0.7, metalness: 0 });
  const ground = new T.Mesh(new T.PlaneGeometry(90, 90), gm);
  ground.rotation.x = -PI / 2;
  ground.position.set(W / 2, -0.03, D / 2);
  ground.receiveShadow = true;
  root.add(ground);
  out.groundMat = gm;
  // porch: boards, two posts, a little roof, the outside of the front wall
  const boards = mats.get('oakDusty', { ns: 0.8 });
  add(box(T, PORCH.x1 - PORCH.x0, 0.1, PORCH.z1 - PORCH.z0), boards, m4(T, (PORCH.x0 + PORCH.x1) / 2, -0.05, (PORCH.z0 + PORCH.z1) / 2));
  const post = mats.get('painted', { rough: 0.5 });
  for (const x of [PORCH.x0 + 0.1, PORCH.x1 - 0.1]) add(box(T, 0.14, 2.7, 0.14), post, m4(T, x, 1.35, PORCH.z1 - 0.1));
  add(box(T, PORCH.x1 - PORCH.x0 + 0.6, 0.12, PORCH.z1 - PORCH.z0 + 0.4), mats.get('woodDark'), m4(T, (PORCH.x0 + PORCH.x1) / 2, 2.76, (PORCH.z0 + PORCH.z1) / 2 + 0.1));
  const siding = mats.get('painted', { color: '#8a8478', rough: 0.6 });
  const zf = D + 0.121;
  for (const [a, b] of [[6.5, 9.45], [10.55, 13.5]]) add(wallQuad(T, 'x', zf, a, b, -0.05, UP + 0.5, 1), siding);
  add(wallQuad(T, 'x', zf, 9.45, 10.55, DOOR_H, UP + 0.5, 1), siding);
  // rain: streaks falling outside the house only
  const N = 2600;
  const pos = new Float32Array(N * 6);
  const r = Math.random;
  let k = 0;
  while (k < N) {
    const x = -14 + r() * (W + 28); const z = -14 + r() * (D + 28);
    if (x > -0.3 && x < W + 0.3 && z > -0.3 && z < D + 0.3) continue;
    const y = r() * 14;
    pos.set([x, y, z, x + 0.03, y - 0.45, z + 0.02], k * 6);
    k++;
  }
  const rg = new T.BufferGeometry();
  rg.setAttribute('position', new T.BufferAttribute(pos, 3));
  const rm = new T.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { time: { value: 0 }, flash: { value: 0 } },
    vertexShader: 'uniform float time; void main(){ vec3 p = position; p.y = mod(p.y - time * 9.0, 14.0) - 2.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0); }',
    fragmentShader: 'uniform float flash; void main(){ gl_FragColor = vec4(vec3(0.16, 0.18, 0.22) + flash * 0.9, 0.35 + flash * 0.4); }',
  });
  const rain = new T.LineSegments(rg, rm);
  rain.frustumCulled = false;
  root.add(rain);
  out.rain = rm;
}

/** Shared canvases that furniture needs (call before buildHouse). */
export function prepareShared(T, lib) {
  LIB = lib;
  PAGE_TEX = lib.page();
  BOOKS_TEX = lib.books();
  KEYS_TEX = (() => {
    const c = document.createElement('canvas');
    c.width = 512; c.height = 64;
    const g = c.getContext('2d');
    g.fillStyle = '#e8e2d2'; g.fillRect(0, 0, 512, 64);
    g.strokeStyle = '#8a8478';
    for (let i = 0; i <= 52; i++) { g.beginPath(); g.moveTo((i * 512) / 52, 0); g.lineTo((i * 512) / 52, 64); g.stroke(); }
    g.fillStyle = '#111';
    for (let i = 0; i < 52; i++) if (![2, 6].includes(i % 7)) g.fillRect(((i + 0.65) * 512) / 52, 0, 512 / 52 * 0.7, 38);
    const t = new T.CanvasTexture(c);
    t.colorSpace = T.SRGBColorSpace;
    return t;
  })();
}

export { footprint };
