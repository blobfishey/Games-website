// Run from Verity — building the level in three.js from the shared map (maze.js), dressed as its level (themes.js:
// the walls, floor and ceiling, the light's colour, the fittings; props.js: everything else on the walls, floor and
// ceiling).
//
// Lighting: every cell has a light in the ceiling, and how bright (and what colour) each one is right now (lit,
// dim, flickering, dead, flickered out by him) lives in a small texture, a few texels per cell, smoothed across open
// edges and cut sharply at walls. Every lit material reads it (cellLit), so a dead zone stays dark right up to the
// wall next to a lit room, and his body is only lit where he's standing. Flashlights and a few nearby lights are
// real lights on top of that.

import * as M from './maze.js';
import { makeVault } from './vault.js';
import { makeLift } from './lift.js';
import { themeOf } from './themes.js';
import { buildProps } from './props.js';
import { GLOW_PARS, GLOW_LIGHT, glowUniforms } from './glow.js';

export const LIGHT_RES = 4; // light texels per cell, each way

/**
 * How bright every cell is (0 dead .. 1 lit .. 2 surging), in the colour of its lamp (palette: [r, g, b] per
 * map.lamp), written into a texture the shaders read.
 */
export class LightField {
  constructor(T, map, palette = [[1, 1, 1]]) {
    this.map = map;
    this.pal = palette;
    const { cols, rows } = map;
    this.w = cols * LIGHT_RES; this.h = rows * LIGHT_RES;
    this.data = new Uint8Array(this.w * this.h * 4);
    this.tex = new T.DataTexture(this.data, this.w, this.h, T.RGBAFormat, T.UnsignedByteType);
    this.tex.magFilter = T.LinearFilter; this.tex.minFilter = T.LinearFilter;
    this.tex.wrapS = this.tex.wrapT = T.ClampToEdgeWrapping;
    this.tex.generateMipmaps = false;
    this.tex.colorSpace = T.NoColorSpace;
    this.level = new Float32Array(cols * rows);
    // which way light carries on into the next cell (no wall in between)
    this.open = new Uint8Array(cols * rows); // bits: 1 west, 2 east, 4 north, 8 south
    this.reopen();
    this.write();
  }

  /** Work out where light carries again (walls have come down). */
  reopen() {
    const map = this.map;
    const { cols, rows } = map;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        let b = 0;
        if (c > 0 && !M.wallAt(map, c, r, 3)) b |= 1;
        if (c < cols - 1 && !M.wallAt(map, c, r, 1)) b |= 2;
        if (r > 0 && !M.wallAt(map, c, r, 0)) b |= 4;
        if (r < rows - 1 && !M.wallAt(map, c, r, 2)) b |= 8;
        this.open[r * cols + c] = b;
      }
    }
  }

  write() {
    const { cols, rows } = this.map;
    const R = LIGHT_RES; const L = this.level; const d = this.data; const W = this.w; const O = this.open;
    const P = this.pal; const lamp = this.map.lamp;
    const rgb = this.rgb || (this.rgb = new Float32Array(cols * rows * 3));
    const mul = this.mul; // (a map's own colour on top, cell by cell: its alarms and lockdowns: mapfx.js tint())
    for (let i = 0; i < cols * rows; i++) {
      const p = P[lamp ? lamp[i] : 0] || P[0];
      rgb[i * 3] = L[i] * p[0]; rgb[i * 3 + 1] = L[i] * p[1]; rgb[i * 3 + 2] = L[i] * p[2];
      if (mul) { rgb[i * 3] *= mul[i * 3]; rgb[i * 3 + 1] *= mul[i * 3 + 1]; rgb[i * 3 + 2] *= mul[i * 3 + 2]; }
    }
    const byte = (v) => (v <= 0 ? 0 : v >= 2 ? 255 : Math.round(v * 127.5));
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const i = r * cols + c; const o = O[i];
        const wi = o & 1 ? i - 1 : i; const ei = o & 2 ? i + 1 : i;
        const ni = o & 4 ? i - cols : i; const si = o & 8 ? i + cols : i;
        for (let ty = 0; ty < R; ty++) {
          const fz = (ty + 0.5) / R - 0.5; const hz = (fz < 0 ? ni : si) * 3; const az = Math.abs(fz);
          for (let tx = 0; tx < R; tx++) {
            const fx = (tx + 0.5) / R - 0.5; const hx = (fx < 0 ? wi : ei) * 3; const ax = Math.abs(fx);
            const k = ((r * R + ty) * W + c * R + tx) * 4;
            for (let ch = 0; ch < 3; ch++) {
              const own = rgb[i * 3 + ch];
              d[k + ch] = byte(own + (rgb[hx + ch] - own) * ax + (rgb[hz + ch] - own) * az);
            }
            d[k + 3] = 255;
          }
        }
      }
    }
    this.tex.needsUpdate = true;
  }
}

/** The uniforms every lit material shares (base: the light's colour, before each lamp's own). */
export function cellUniforms(T, field, map, base = [1.0, 0.93, 0.72]) {
  return {
    uCellTex: { value: field.tex },
    uCellSize: { value: new T.Vector2(map.W, map.D) },
    uCellColor: { value: new T.Vector3(...base) },
    uCellGain: { value: 1 },
    uCellFloor: { value: 0.0025 }, // a little light that's always there (more for him: he sees in the dark)
    uCellCeil: { value: M.ceilOf(map) },
    uFun: { value: 0 }, // 🌈 Fun mode (fun.js): 1, every surface clean and pastel, a soft colour per stretch of the level
    ...glowUniforms(T),
  };
}

/**
 * Fun mode's colours (GLSL): whatever a surface is painted with, lifted and evened out (no grime, stains or dark
 * patches left in it) and washed with a pastel that changes every few metres across the level.
 */
const FUN_GLSL = `
  float funHash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
  vec3 funPastel(vec3 c, vec3 wp) {
    float l = dot(c, vec3(0.299, 0.587, 0.114));
    vec2 q = wp.xz / 9.0; vec2 i = floor(q); vec2 f = fract(q); f = f * f * (3.0 - 2.0 * f);
    float h = mix(mix(funHash(i), funHash(i + vec2(1.0, 0.0)), f.x), mix(funHash(i + vec2(0.0, 1.0)), funHash(i + vec2(1.0, 1.0)), f.x), f.y);
    vec3 hue = 0.74 + 0.26 * cos(6.28318 * (h * 1.5 + vec3(0.0, 0.33, 0.67)));
    vec3 lift = sqrt(max(c, vec3(0.0))) * 0.5 + 0.45;
    return mix(hue * hue * (0.8 + 0.3 * l), lift * lift, 0.35);
  }`;

/**
 * Light a standard/physical material by the panels above it (adds to whatever onBeforeCompile it already has).
 * Points outside the level (the exit corridor) get the corridor's own light instead.
 */
export function cellLit(mat, U) {
  if (!mat || !U || mat.userData.cellLit) return mat;
  mat.userData.cellLit = true;
  const glow = Boolean(U.uGlowMap);
  const prev = mat.onBeforeCompile;
  const prevKey = mat.customProgramCacheKey ? mat.customProgramCacheKey.bind(mat) : null;
  mat.onBeforeCompile = (sh, r) => {
    if (prev) prev.call(mat, sh, r);
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vCellPos;\nvarying vec3 vCellN;')
      .replace('#include <project_vertex>', `#include <project_vertex>
        {
          vec4 cwp = vec4(transformed, 1.0);
          vec3 cwn = objectNormal;
          #ifdef USE_INSTANCING
            cwp = instanceMatrix * cwp;
            cwn = mat3(instanceMatrix) * cwn;
          #endif
          vCellPos = (modelMatrix * cwp).xyz;
          vCellN = normalize(mat3(modelMatrix) * cwn);
        }`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vCellPos; varying vec3 vCellN;
        uniform sampler2D uCellTex; uniform vec2 uCellSize; uniform vec3 uCellColor; uniform float uCellGain; uniform float uCellFloor; uniform float uCellCeil;
        uniform float uFun;${FUN_GLSL}${glow ? GLOW_PARS : ''}`)
      .replace('#include <lights_physical_fragment>', `if (uFun > 0.001) diffuseColor.rgb = mix(diffuseColor.rgb, funPastel(diffuseColor.rgb, vCellPos), uFun);
        #include <lights_physical_fragment>`)
      .replace('#include <lights_fragment_maps>', `#include <lights_fragment_maps>
        {
          vec3 cn = normalize(vCellN);
          vec2 q = (vCellPos.xz + cn.xz * 0.34) / uCellSize;
          float inside = step(0.0, q.x) * step(q.x, 1.0) * step(0.0, q.y) * step(q.y, 1.0);
          vec3 cl = texture2D(uCellTex, clamp(q, 0.001, 0.999)).rgb * 2.0 * inside + vec3((1.0 - inside) * 1.25);
          float hgt = 0.58 + 0.42 * smoothstep(0.0, uCellCeil, vCellPos.y);
          float facing = 1.0 - 0.48 * max(-cn.y, 0.0) + 0.06 * max(cn.y, 0.0);
          irradiance += uCellColor * (cl * (uCellGain * hgt * facing) + uCellFloor) * PI;
        }${glow ? GLOW_LIGHT : ''}`);
  };
  mat.customProgramCacheKey = () => `${prevKey ? prevKey() : ''}|cell${glow ? '|glow' : ''}`;
  mat.needsUpdate = true;
  return mat;
}

/**
 * Something that glows by its cell's light (the ceiling panels, a strip light's tube, a lamp's shade): dull grey
 * (dim) when its cell's dead, its lamp's colour × gain when lit. Works on instanced meshes too.
 */
export function glowMaterial(T, U, map, opts = {}) {
  const dim = opts.dim || [0.16, 0.16, 0.15]; const gain = opts.gain ?? 3.4;
  // knee: [a, b] (light × 2): below a it's off (the light round it is only spill from next door), on by b
  const knee = opts.knee ? `* smoothstep(${opts.knee[0].toFixed(3)}, ${opts.knee[1].toFixed(3)}, max(pl.r, max(pl.g, pl.b)))` : '';
  const mat = new T.MeshBasicMaterial({ map, color: opts.color ?? 0xffffff, fog: true, side: opts.side ?? T.FrontSide });
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vPanelPos;')
      .replace('#include <project_vertex>', `#include <project_vertex>
        {
          vec4 pw = vec4(transformed, 1.0);
          #ifdef USE_INSTANCING
            pw = instanceMatrix * pw;
          #endif
          vPanelPos = (modelMatrix * pw).xyz;
        }`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vPanelPos;\nuniform sampler2D uCellTex; uniform vec2 uCellSize; uniform vec3 uCellColor; uniform float uCellGain;')
      .replace('#include <opaque_fragment>', `{
          vec3 pl = texture2D(uCellTex, clamp(vPanelPos.xz / uCellSize, 0.001, 0.999)).rgb * 2.0;
          outgoingLight = outgoingLight * mix(vec3(${dim.map((x) => x.toFixed(3)).join(', ')}), uCellColor * ${gain.toFixed(2)} * uCellGain, clamp(pl, 0.0, 2.0) * 0.85 ${knee});
        }
        #include <opaque_fragment>`);
  };
  mat.customProgramCacheKey = () => `glow-${dim.join(',')}-${gain}-${opts.knee ? opts.knee.join(',') : ''}`;
  return mat;
}

// ---------------------------------------------------------------- geometry
/** A growing list of quads → one BufferGeometry (position, normal, uv, color). */
export class Quads {
  constructor() { this.pos = []; this.nor = []; this.uv = []; this.col = []; this.idx = []; }

  /** p: 4 corners [x, y, z]; uv: 4 [u, v]; c: 4 [r, g, b]; n: the side it faces (fixes the winding). */
  add(p, n, uv, c = null) {
    const e1 = [p[1][0] - p[0][0], p[1][1] - p[0][1], p[1][2] - p[0][2]];
    const e2 = [p[3][0] - p[0][0], p[3][1] - p[0][1], p[3][2] - p[0][2]];
    const cx = e1[1] * e2[2] - e1[2] * e2[1]; const cy = e1[2] * e2[0] - e1[0] * e2[2]; const cz = e1[0] * e2[1] - e1[1] * e2[0];
    const flip = cx * n[0] + cy * n[1] + cz * n[2] < 0;
    const order = flip ? [0, 3, 2, 1] : [0, 1, 2, 3];
    const base = this.pos.length / 3;
    for (const k of order) {
      this.pos.push(...p[k]); this.nor.push(...n); this.uv.push(...uv[k]);
      this.col.push(...(c ? c[k] : [1, 1, 1]));
    }
    this.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }

  get empty() { return this.idx.length === 0; }

  build(T) {
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new T.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('uv', new T.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('color', new T.Float32BufferAttribute(this.col, 3));
    g.setIndex(this.idx);
    g.computeBoundingSphere();
    return g;
  }
}

const tintOf = (map, tints, x, z) => {
  const c = M.cellOf(x); const r = M.cellOf(z);
  if (!M.inside(map, c, r)) return { t: tints[0], damp: 0 };
  const i = r * map.cols + c;
  return { t: tints[map.tint[i]] || tints[0], damp: map.damp[i] };
};

/**
 * The four sides of a wall box, cut at cell lines (each piece takes its own cell's tint), with rising damp.
 * tex: { metres (across), vMetres (up) }. opts: { plain, tints, roll (start each stretch somewhere different in the
 * pattern), board: skirting height (0: none), keep(x, z): only the faces that look out onto there (the Glitch: each
 * piece papers its own side of a wall: glitchworld.js) }.
 */
export function wallFaces(q, base, map, rc, y0, y1, tex, opts = {}) {
  const [x0, z0, x1, z1] = rc;
  const metres = tex.metres || 2; const vMetres = tex.vMetres || metres;
  const tints = opts.tints || M.TINTS;
  const faces = [
    { n: [0, 0, -1], a: [x0, z0], b: [x1, z0], axis: 0 },
    { n: [0, 0, 1], a: [x0, z1], b: [x1, z1], axis: 0 },
    { n: [-1, 0, 0], a: [x0, z0], b: [x0, z1], axis: 1 },
    { n: [1, 0, 0], a: [x1, z0], b: [x1, z1], axis: 1 },
  ];
  const H = y1 - y0;
  for (const f of faces) {
    const s0 = f.axis === 0 ? f.a[0] : f.a[1]; const s1 = f.axis === 0 ? f.b[0] : f.b[1];
    if (s1 - s0 < 1e-3) continue;
    const cuts = [s0];
    for (let k = Math.floor(s0 / M.CELL) + 1; k * M.CELL < s1; k++) if (k * M.CELL - s0 > 0.05 && s1 - k * M.CELL > 0.05) cuts.push(k * M.CELL);
    cuts.push(s1);
    const fixed = f.axis === 0 ? f.a[1] : f.a[0];
    for (let k = 0; k < cuts.length - 1; k++) {
      const a = cuts[k]; const b = cuts[k + 1]; const mid = (a + b) / 2;
      const px = f.axis === 0 ? mid : fixed; const pz = f.axis === 0 ? fixed : mid;
      if (opts.keep && !opts.keep(px + f.n[0] * 0.3, pz + f.n[2] * 0.3)) continue;
      const { t, damp } = opts.plain ? { t: [1, 1, 1], damp: 0 } : tintOf(map, tints, px + f.n[0] * 0.3, pz + f.n[2] * 0.3);
      const at = (s, y) => (f.axis === 0 ? [s, y, fixed] : [fixed, y, s]);
      // each stretch of wall starts the pattern somewhere different (by whole repeats of it, so stripes, blocks and
      // bricks still line up: opts.roll metres)
      const roll = opts.plain || !opts.roll ? 0 : Math.floor(Math.abs(Math.sin((Math.floor(px / M.CELL) * 12.9898 + Math.floor(pz / M.CELL) * 78.233 + f.n[0] * 3 + f.n[2] * 7) * 43758.5453) % 1) * 4) * opts.roll;
      const ys = opts.plain || y0 > 0 ? [y0, y1] : [y0, Math.min(y1, 0.55), y1];
      for (let j = 0; j < ys.length - 1; j++) {
        const ya = ys[j]; const yb = ys[j + 1];
        const shade = (y) => (opts.plain ? 1 : y <= 0.01 ? 0.7 - damp * 0.14 : y < 0.6 ? 0.93 - damp * 0.06 : 1);
        const col = (y) => [t[0] * shade(y), t[1] * shade(y), t[2] * shade(y)];
        q.add([at(a, ya), at(b, ya), at(b, yb), at(a, yb)], f.n,
          [[(a + roll) / metres, ya / vMetres], [(b + roll) / metres, ya / vMetres], [(b + roll) / metres, yb / vMetres], [(a + roll) / metres, yb / vMetres]],
          [col(ya), col(ya), col(yb), col(yb)]);
      }
      const bh = opts.board ?? 0.1;
      if (base && !opts.plain && y0 === 0 && bh > 0) {
        // a skirting board along the bottom
        const o = 0.014;
        const bt = (s, y, out) => (f.axis === 0 ? [s, y, fixed + f.n[2] * out] : [fixed + f.n[0] * out, y, s]);
        base.add([bt(a, 0, o), bt(b, 0, o), bt(b, bh, o), bt(a, bh, o)], f.n, [[a, 0], [b, 0], [b, bh], [a, bh]]);
        base.add([bt(a, bh, 0), bt(b, bh, 0), bt(b, bh, o), bt(a, bh, o)], [0, 1, 0], [[a, 0], [b, 0], [b, 0.02], [a, 0.02]]);
      }
    }
  }
  return H;
}

/**
 * A floor or ceiling over the level, one vertex per grid corner (colours from the cells around it). include(i):
 * only those cells (a floor in two materials: the hotel's carpet, and the ballroom's marble).
 */
export function gridPlane(T, map, y, up, metres, shadeOf, include = null) {
  const { cols, rows } = map;
  const pos = []; const nor = []; const uv = []; const col = []; const idx = [];
  for (let r = 0; r <= rows; r++) {
    for (let c = 0; c <= cols; c++) {
      const x = c * M.CELL; const z = r * M.CELL;
      pos.push(x, y, z); nor.push(0, up ? 1 : -1, 0); uv.push(x / metres, z / metres);
      let sum = 0; let n = 0;
      for (const [dc, dr] of [[-1, -1], [0, -1], [-1, 0], [0, 0]]) {
        if (!M.inside(map, c + dc, r + dr)) continue;
        sum += shadeOf((r + dr) * cols + c + dc); n++;
      }
      const k = n ? sum / n : 1;
      col.push(k, k, k * (up ? 1 : 0.97));
    }
  }
  const W = cols + 1;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (include && !include(r * cols + c)) continue;
      const a = r * W + c; const b = a + 1; const cc = a + W; const d = cc + 1;
      if (up) idx.push(a, cc, b, b, cc, d); else idx.push(a, b, cc, b, d, cc);
    }
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new T.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new T.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeBoundingSphere();
  return g;
}

function stdMat(T, lib, key, extra = {}) {
  const t = lib.get(key);
  return new T.MeshStandardMaterial({ map: t.map, normalMap: t.normalMap, roughnessMap: t.roughnessMap, roughness: 1, metalness: 0, ...extra });
}

// ------------------------------------------------------------------ pieces
/**
 * A breaker box on the wall: steel, a warning label, a big lever, a lamp and five progress lights (and a stripe of its
 * cable's colour). o.label: whose label it wears ('vault': one of the nuke vault's switches, red, with no conduit
 * going up to a cable). Smashed (Verity tore it out of the wall): scorched, its lever bent and its knob gone, the label
 * hanging off, its lamp stuttering (the sparks are the client's: updateWorld).
 */
export function makeBreaker(T, lib, U, stripe = null, o = {}) {
  const g = new T.Group();
  const steel = cellLit(stdMat(T, lib, 'steel', { metalness: 0.55 }), U);
  const box = new T.Mesh(new T.BoxGeometry(0.5, 0.68, 0.16), o.label === 'vault' ? cellLit(stdMat(T, lib, 'steel', { metalness: 0.5, color: 0xb04030 }), U) : steel);
  box.position.z = 0.02;
  box.castShadow = true; box.receiveShadow = true;
  g.add(box);
  if (stripe != null) {
    const band = new T.Mesh(new T.PlaneGeometry(0.5, 0.05), new T.MeshBasicMaterial({ color: new T.Color(stripe).multiplyScalar(0.9) }));
    band.position.set(0, 0.3, -0.0605); band.rotation.y = Math.PI;
    g.add(band);
  }
  const label = new T.Mesh(new T.PlaneGeometry(0.34, 0.17), cellLit(new T.MeshStandardMaterial({ map: lib.label(o.label || 'breaker'), roughness: 0.6 }), U));
  label.position.set(-0.04, 0.17, -0.0605); label.rotation.y = Math.PI;
  g.add(label);
  const pivot = new T.Group();
  pivot.position.set(0.15, -0.08, -0.07);
  g.add(pivot);
  const blackMat = cellLit(new T.MeshStandardMaterial({ color: 0x1a1a1c, roughness: 0.5, metalness: 0.4 }), U);
  const arm = new T.Mesh(new T.CylinderGeometry(0.016, 0.016, 0.22, 10), blackMat);
  arm.position.y = 0.11;
  pivot.add(arm);
  const knob = new T.Mesh(new T.SphereGeometry(0.035, 14, 10), cellLit(new T.MeshStandardMaterial({ color: 0xb01a14, roughness: 0.35 }), U));
  knob.position.y = 0.22;
  pivot.add(knob);
  const hub = new T.Mesh(new T.CylinderGeometry(0.03, 0.03, 0.05, 12), blackMat);
  hub.rotation.x = Math.PI / 2;
  pivot.add(hub);
  const lampMat = new T.MeshBasicMaterial({ color: 0x400000 });
  const lamp = new T.Mesh(new T.SphereGeometry(0.024, 12, 8), lampMat);
  lamp.position.set(-0.17, -0.22, -0.065);
  g.add(lamp);
  const dots = [];
  for (let k = 0; k < 5; k++) {
    const m = new T.Mesh(new T.CircleGeometry(0.012, 10), new T.MeshBasicMaterial({ color: 0x101010 }));
    m.position.set(-0.17 + k * 0.045, -0.12, -0.0615); m.rotation.y = Math.PI;
    g.add(m); dots.push(m);
  }
  if (o.label !== 'vault') {
    const conduit = new T.Mesh(new T.CylinderGeometry(0.022, 0.022, 1, 8), steel);
    conduit.position.set(0.12, 0.34 + (M.CEIL - 1.35 - 0.34) / 2, 0.06);
    conduit.scale.y = M.CEIL - 1.35 - 0.34;
    g.add(conduit);
  }
  // smashed: soot over its face, and a hole where the lever was torn out (built now, shown then: the same plain
  // material as its lights, so nothing new to compile when it happens)
  const wreck = new T.Group();
  wreck.visible = false;
  const soot = new T.Mesh(new T.CircleGeometry(0.2, 9), new T.MeshBasicMaterial({ color: 0x0d0a08 }));
  soot.position.set(0.04, 0.02, -0.0612); soot.rotation.set(0, Math.PI, 0.4); soot.scale.set(1.25, 0.85, 1);
  const hole = new T.Mesh(new T.PlaneGeometry(0.09, 0.13), new T.MeshBasicMaterial({ color: 0x020202 }));
  hole.position.set(0.15, -0.08, -0.0618); hole.rotation.y = Math.PI;
  wreck.add(soot, hole);
  g.add(wreck);
  let shown = -1; let wrecked = false;
  return {
    root: g,
    /** p: 0..1, working: someone's holding it, done; t: time (s); broken: he smashed it (off till it's fixed) */
    set(p, working, done, t, broken = false) {
      if (broken !== wrecked) {
        wrecked = broken;
        wreck.visible = broken;
        knob.visible = !broken; // (snapped off)
        label.rotation.set(0, Math.PI, broken ? 0.55 : 0); label.position.y = broken ? 0.13 : 0.17; // (hanging by a corner)
        shown = -1;
      }
      if (broken) {
        // the lever bent over sideways, wobbling as someone works on it; the lamp stutters
        pivot.rotation.set(0.35 + (working ? Math.sin(t * 40) * 0.05 : 0), 0, 1.15);
        const lit = Math.floor(p * 5 + 0.001);
        if (lit !== shown) { shown = lit; dots.forEach((d, k) => d.material.color.setHex(k < lit ? 0xffb21a : 0x101010)); }
        const stutter = Math.sin(t * 23) + Math.sin(t * 7.3) > 1.1;
        lampMat.color.setHex(working && Math.sin(t * 12) > 0 ? 0xffb21a : stutter ? 0xff6a1a : 0x1a0400);
        lampMat.color.multiplyScalar(stutter || working ? 3 : 1);
        return;
      }
      pivot.rotation.set(done ? -0.95 : 0.95 + (working ? Math.sin(t * 40) * 0.03 : 0), 0, 0);
      const lit = done ? 5 : Math.floor(p * 5 + 0.001);
      if (lit !== shown) { shown = lit; dots.forEach((d, k) => d.material.color.setHex(k < lit ? (done ? 0x3dff6e : 0xffb21a) : 0x101010)); }
      const blink = working && Math.sin(t * 12) > 0;
      lampMat.color.setHex(done ? 0x3dff6e : blink ? 0xffb21a : 0xff2a1a);
      lampMat.color.multiplyScalar(done ? 3 : blink ? 3 : 1.6);
    },
  };
}

/** The cable colours, one per breaker (its cable, and the stripe across its box). */
export const CABLE_COLS = [0xff3b30, 0x2f80ff, 0xffd60a, 0x34c759, 0xff9f0a, 0xbf5af2, 0x5ac8fa, 0xff6fb5];

/**
 * The guide cables' shortcuts through walls: at most `most` per cable, aiming for at least `least`. A wall costs as much
 * as walking `costs[0]` cells round it (then less, `costs[1]`…, until a cable gets its `least`).
 */
export const CABLE_CUTS = { least: 2, most: 3, costs: [8, 7, 6, 5, 4, 3, 2, 0.95] };

/**
 * Each breaker's cable, cell by cell from the breaker to the exit: along the corridors, except a few times where going
 * straight through a plain wall saves a long way round (never through a rack, a doorway, or into the vault). The way
 * that costs least, where a step is 1 and a wall costs as much as several steps (CABLE_CUTS: dearer walls first, so
 * the shortcuts it takes are the ones that save the most). The same in every browser (it's all from the level).
 * Returns [{ cells, cuts: [i, …] }]: cut i is through the wall between cells[i] and cells[i + 1].
 */
export function cableRoutes(map) {
  const ex = map.exit;
  if (!ex) return map.breakers.map((b) => ({ cells: [[b.c, b.r]], cuts: [] }));
  const { cols, rows } = map;
  const vt = map.vault; const L = map.lift;
  const N = cols * rows; const S = CABLE_CUTS.most + 1; // (a state: a cell, and how many walls it's been through)
  const inVault = (c, r) => Boolean((vt && vt.c === c && vt.r === r) || (L && L.c === c && L.r === r)); // (nor the elevator's)
  /** The cheapest way from (c0, r0) to the exit with walls costing W, as cells and cuts. */
  const route = (c0, r0, W) => {
    const cost = new Float64Array(N * S).fill(Infinity); const prev = new Int32Array(N * S).fill(-1);
    const heap = []; // [cost, state] (a little binary heap)
    const push = (cst, st) => {
      heap.push([cst, st]);
      for (let i = heap.length - 1; i > 0;) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; }
    };
    const pop = () => {
      const top = heap[0]; const last = heap.pop();
      if (heap.length) {
        heap[0] = last;
        for (let i = 0; ;) {
          const l = i * 2 + 1; const r = l + 1; let m = i;
          if (l < heap.length && heap[l][0] < heap[m][0]) m = l;
          if (r < heap.length && heap[r][0] < heap[m][0]) m = r;
          if (m === i) break;
          [heap[m], heap[i]] = [heap[i], heap[m]]; i = m;
        }
      }
      return top;
    };
    const start = (r0 * cols + c0) * S;
    cost[start] = 0; push(0, start);
    while (heap.length) {
      const [cst, st] = pop();
      if (cst > cost[st]) continue;
      const cell = Math.floor(st / S); const k = st % S;
      const c = cell % cols; const r = Math.floor(cell / cols);
      if (c === ex.c && r === ex.r) continue;
      for (let d = 0; d < 4; d++) {
        const nc = c + M.DIRS[d][0]; const nr = r + M.DIRS[d][1];
        if (!M.inside(map, nc, nr)) continue;
        let step = 1; let nk = k;
        if (M.wallAt(map, c, r, d)) {
          if (k >= CABLE_CUTS.most || M.edgeKind(map, c, r, d) !== M.KIND.wall || inVault(c, r) || inVault(nc, nr)) continue;
          step = W; nk = k + 1;
        }
        const ns = (nr * cols + nc) * S + nk;
        if (cst + step < cost[ns]) { cost[ns] = cst + step; prev[ns] = st; push(cost[ns], ns); }
      }
    }
    // the exit, the cheapest way (fewer walls when it's a tie)
    let end = -1;
    for (let k = 0; k < S; k++) { const st = (ex.r * cols + ex.c) * S + k; if (cost[st] < Infinity && (end < 0 || cost[st] < cost[end] - 1e-9)) end = st; }
    if (end < 0) return { cells: [[c0, r0]], cuts: [] };
    const states = [];
    for (let st = end; st >= 0; st = prev[st]) states.unshift(st);
    const cells = states.map((st) => { const cell = Math.floor(st / S); return [cell % cols, Math.floor(cell / cols)]; });
    const cuts = [];
    for (let i = 0; i + 1 < states.length; i++) if (states[i + 1] % S > states[i] % S) cuts.push(i);
    return { cells, cuts };
  };
  return map.breakers.map((b) => {
    let best = null;
    for (const W of CABLE_CUTS.costs) {
      const r = route(b.c, b.r, W);
      if (!best || r.cuts.length > best.cuts.length) best = r;
      if (r.cuts.length >= CABLE_CUTS.least) break;
    }
    return best;
  });
}

/**
 * A cable from the exit to every breaker, to find them by: across the ceiling, mostly along the corridors, side by
 * side where they share one, with a few shortcuts straight through a wall (cableRoutes: a steel plate and a collar
 * on each face of the wall, where it goes in and comes out); and at each end down the wall: into the breaker's box
 * (its conduit), and beside the exit door into a junction box on the floor (a conduit along the floor into the door).
 * While a breaker's off, pulses of light run along its cable toward it; once it's on, its cable glows, and the pulses
 * run back to the door. Returns { group, set(id, on), update(t), walls(map) } (walls: the level's walls changed, so
 * the plates on any that came down go).
 */
export function makeCables(T, U, map) {
  const group = new T.Group();
  const ex = map.exit;
  if (!ex || !map.breakers.length) return { group, set() {}, update() {}, walls() {} }; // (floor 3: nothing to lead anyone to)
  const { cols } = map;
  const out = ex.out; const along = [-out[1], out[0]];
  const routes = cableRoutes(map);
  // side by side: each cable in its own lane (across the corridor) where they run together
  const lanes = new Map();
  routes.forEach(({ cells }, k) => {
    for (let i = 0; i + 1 < cells.length; i++) {
      const key = [cells[i], cells[i + 1]].map(([c, r]) => r * cols + c).sort((a, b) => a - b).join('-');
      if (!lanes.has(key)) lanes.set(key, []);
      lanes.get(key).push(k);
    }
  });
  const lane = (k) => (k - (map.breakers.length - 1) / 2) * 0.085;
  const y = M.ceilOf(map) - 0.07;
  const cables = new Map();
  const holes = []; // where a cable goes through a wall: { x, z, dx, dz, h, i } (the middle of the wall, the way through, and which wall)
  map.breakers.forEach((b, k) => {
    const { cells, cuts } = routes[k];
    // the middle of each cell on the way, pushed off to this cable's lane (mitred at the corners)
    const mids = cells.map(([c, r]) => [M.center(c), M.center(r)]);
    const pts = [];
    const cy = Math.cos(b.yaw); const sy = Math.sin(b.yaw);
    pts.push(new T.Vector3(b.x + 0.12 * cy + 0.06 * sy, y + 0.04, b.z - 0.12 * sy + 0.06 * cy)); // (the top of the box's conduit)
    const o = lane(k);
    const at = mids.map((m, i) => {
      const a = mids[Math.max(0, i - 1)]; const n = mids[Math.min(mids.length - 1, i + 1)];
      let dx = n[0] - a[0]; let dz = n[1] - a[1];
      const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
      return [m[0] - dz * o, m[1] + dx * o]; // (across the way it's going)
    });
    for (const [x, z] of at) pts.push(new T.Vector3(x, y, z));
    for (const i of cuts) {
      // straight through the wall between these two cells: where it crosses the middle of the wall
      const dx = Math.sign(mids[i + 1][0] - mids[i][0]); const dz = Math.sign(mids[i + 1][1] - mids[i][1]);
      const dir = M.DIRS.findIndex(([dc, dr]) => dc === dx && dr === dz);
      const e = M.edgeIndex(map, cells[i][0], cells[i][1], dir);
      const [p0, p1] = [at[i], at[i + 1]];
      const ax = dx ? 0 : 1; const plane = (mids[i][ax] + mids[i + 1][ax]) / 2;
      const t = (plane - p0[ax]) / ((p1[ax] - p0[ax]) || 1);
      const len = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) || 1;
      holes.push({ x: p0[0] + (p1[0] - p0[0]) * t, z: p0[1] + (p1[1] - p0[1]) * t, dx: (p1[0] - p0[0]) / len, dz: (p1[1] - p0[1]) / len, nx: dx, nz: dz, h: e.h, i: e.i });
    }
    // the exit: across to the wall beside the door, and down it into the junction box
    const s = 0.78 + k * 0.035;
    const face = M.WALL_T / 2 + 0.035; // (on the wall's face, not in it)
    const wx = ex.x + along[0] * s - out[0] * face; const wz = ex.z + along[1] * s - out[1] * face;
    pts.push(new T.Vector3(wx, y + 0.03, wz), new T.Vector3(wx, 0.3, wz));
    const path = new T.CurvePath();
    for (let i = 0; i + 1 < pts.length; i++) if (pts[i].distanceToSquared(pts[i + 1]) > 1e-6) path.add(new T.LineCurve3(pts[i], pts[i + 1]));
    const len = path.getLength();
    const geo = new T.TubeGeometry(path, Math.max(8, Math.ceil(len * 5)), 0.022, 6, false);
    const col = new T.Color(CABLE_COLS[k % CABLE_COLS.length]);
    const u = { uTime: { value: 0 }, uOn: { value: 0 }, uLen: { value: len }, uCableCol: { value: col.clone().multiplyScalar(1.4) } };
    const mat = cellLit(new T.MeshStandardMaterial({ color: col.clone().multiplyScalar(0.55), roughness: 0.55 }), U);
    const prev = mat.onBeforeCompile;
    mat.onBeforeCompile = (sh, r) => {
      prev.call(mat, sh, r);
      Object.assign(sh.uniforms, u);
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying float vCableU;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvCableU = uv.x;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vCableU; uniform float uTime; uniform float uOn; uniform float uLen; uniform vec3 uCableCol;')
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
          {
            // pulses every 1.6 m: toward the breaker while it's off, back to the door once it's on (and a glow)
            float d = vCableU * uLen;
            float ph = fract(d / 1.6 + uTime * 1.2 * (uOn > 0.5 ? -1.0 : 1.0));
            float band = smoothstep(0.0, 0.06, ph) * (1.0 - smoothstep(0.1, 0.32, ph));
            totalEmissiveRadiance += uCableCol * (uOn * 0.5 + band * (1.5 - uOn * 0.9));
          }`);
    };
    const key = mat.customProgramCacheKey.bind(mat);
    mat.customProgramCacheKey = () => `${key()}|cable`;
    const mesh = new T.Mesh(geo, mat);
    mesh.frustumCulled = true;
    group.add(mesh);
    cables.set(b.id, u);
  });
  const steel = map.breakers.length ? cellLit(new T.MeshStandardMaterial({ color: 0x5a5d63, roughness: 0.5, metalness: 0.5 }), U) : null;
  // the junction box by the door, and the conduit along the floor into the frame
  if (map.breakers.length) {
    const sMid = 0.78 + (map.breakers.length - 1) * 0.0175;
    const bx = ex.x + along[0] * sMid - out[0] * (M.WALL_T / 2 + 0.06); const bz = ex.z + along[1] * sMid - out[1] * (M.WALL_T / 2 + 0.06);
    const box = new T.Mesh(new T.BoxGeometry(0.26, 0.3, 0.12), steel);
    box.position.set(bx, 0.15, bz);
    box.rotation.y = Math.atan2(out[0], out[1]);
    box.castShadow = true;
    group.add(box);
    const run = new T.Mesh(new T.CylinderGeometry(0.03, 0.03, 0.2, 8), steel);
    run.rotation.z = Math.PI / 2; run.rotation.y = Math.atan2(-along[1], along[0]);
    run.position.set(ex.x + along[0] * 0.62 - out[0] * (M.WALL_T / 2 + 0.04), 0.04, ex.z + along[1] * 0.62 - out[1] * (M.WALL_T / 2 + 0.04));
    group.add(run);
  }
  // where they go through a wall: on each face, a square steel plate with a collar round the cable (one mesh for the
  // lot, made again without the ones on walls that have come down)
  let plates = null; let standing = '';
  const platesFor = (list) => {
    const pos = []; const nor = []; const uv = [];
    const mtx = new T.Matrix4(); const sc = new T.Vector3(1, 1, 1); const up = new T.Vector3(0, 1, 0);
    const add = (g, x, yy, z, quat) => {
      const gg = g.index ? g.toNonIndexed() : g;
      gg.applyMatrix4(mtx.compose(new T.Vector3(x, yy, z), quat, sc));
      pos.push(...gg.attributes.position.array); nor.push(...gg.attributes.normal.array); uv.push(...gg.attributes.uv.array);
      gg.dispose(); if (gg !== g) g.dispose();
    };
    for (const hle of list) {
      // the plate flat on the wall's face (nx, nz: square to the wall); the collar along the cable (dx, dz), where it
      // meets that face
      const facing = new T.Quaternion().setFromAxisAngle(up, Math.atan2(hle.nx, hle.nz));
      const collar = new T.Quaternion().setFromUnitVectors(up, new T.Vector3(hle.dx, 0, hle.dz));
      const k = 1 / Math.max(0.3, Math.abs(hle.dx * hle.nx + hle.dz * hle.nz)); // (a cable at a slant meets the face further along)
      for (const side of [-1, 1]) {
        const f = side * (M.WALL_T / 2 + 0.008);
        add(new T.BoxGeometry(0.15, 0.13, 0.016), hle.x + hle.nx * f, y + 0.005, hle.z + hle.nz * f, facing);
        const cf = side * (M.WALL_T / 2 + 0.03) * k;
        add(new T.CylinderGeometry(0.036, 0.04, 0.05, 10), hle.x + hle.dx * cf, y, hle.z + hle.dz * cf, collar);
      }
    }
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new T.Float32BufferAttribute(nor, 3));
    g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
    g.computeBoundingSphere();
    return g;
  };
  const walls = (m) => {
    const up = holes.filter((hle) => (hle.h ? m.wallH : m.wallV)[hle.i] === 1);
    const key = up.map((hle) => `${hle.h ? 'h' : 'v'}${hle.i}`).join();
    if (key === standing && plates) return;
    standing = key;
    if (plates) { group.remove(plates); plates.geometry.dispose(); plates = null; }
    if (!up.length) return;
    plates = new T.Mesh(platesFor(up), steel);
    plates.castShadow = false; plates.receiveShadow = true;
    group.add(plates);
  };
  walls(map);
  return {
    group,
    /** A breaker on (or off). */
    set(id, on) { const u = cables.get(id); if (u) u.uOn.value = on ? 1 : 0; },
    update(t) { for (const u of cables.values()) u.uTime.value = t; },
    walls,
  };
}

/** The way out: a steel door in the outer wall, the EXIT sign over it, and a short white corridor full of light. */
export function makeExit(T, lib, U, map) {
  const ex = map.exit;
  const g = new T.Group();
  g.position.set(ex.x, 0, ex.z);
  g.rotation.y = ex.yaw; // local −z is out
  const half = M.DOOR_W / 2; const L = ex.corridor;
  const wall = cellLit(stdMat(T, lib, 'wall'), U);
  const steel = cellLit(stdMat(T, lib, 'steel', { metalness: 0.6 }), U);
  const painted = new T.MeshStandardMaterial({ map: lib.get('painted').map, normalMap: lib.get('painted').normalMap, roughness: 0.7, color: 0xf2f0ea });
  // the wall over the door
  const lintel = new T.Mesh(new T.BoxGeometry(M.DOOR_W, M.CEIL - M.DOOR_H, M.WALL_T), wall);
  lintel.position.set(0, (M.CEIL + M.DOOR_H) / 2, 0);
  g.add(lintel);
  // the frame
  for (const [w, h, x, y] of [[0.07, M.DOOR_H, -half - 0.02, M.DOOR_H / 2], [0.07, M.DOOR_H, half + 0.02, M.DOOR_H / 2], [M.DOOR_W + 0.11, 0.07, 0, M.DOOR_H + 0.02]]) {
    const m = new T.Mesh(new T.BoxGeometry(w, h, M.WALL_T + 0.04), steel);
    m.position.set(x, y, 0);
    g.add(m);
  }
  // the door (slides into the wall)
  const doorT = lib.get('doorSteel');
  const door = new T.Group();
  const panel = new T.Mesh(new T.BoxGeometry(M.DOOR_W - 0.02, M.DOOR_H - 0.02, 0.05), cellLit(new T.MeshStandardMaterial({ map: doorT.map, normalMap: doorT.normalMap, roughnessMap: doorT.roughnessMap, metalness: 0.5, roughness: 1 }), U));
  panel.castShadow = true;
  door.add(panel);
  const bar = new T.Mesh(new T.BoxGeometry(M.DOOR_W * 0.7, 0.06, 0.06), steel);
  bar.position.set(0, -0.1, 0.06);
  door.add(bar);
  door.position.set(0, M.DOOR_H / 2, 0);
  g.add(door);
  // the sign
  const signOff = lib.exitSign(false); const signOn = lib.exitSign(true);
  const signMat = new T.MeshBasicMaterial({ map: signOff, color: 0xffffff });
  const sign = new T.Mesh(new T.BoxGeometry(0.46, 0.17, 0.06), [steel, steel, steel, steel, signMat, steel]);
  sign.position.set(0, M.DOOR_H + 0.26, M.WALL_T / 2 + 0.035);
  g.add(sign);
  // the corridor beyond
  const corridor = new T.Group();
  corridor.visible = false;
  g.add(corridor);
  const floor = new T.Mesh(new T.PlaneGeometry(M.DOOR_W, L), new T.MeshStandardMaterial({ color: 0x8c8a86, roughness: 0.55 }));
  floor.rotation.x = -Math.PI / 2; floor.position.set(0, 0.001, -L / 2);
  corridor.add(floor);
  const ceil = new T.Mesh(new T.PlaneGeometry(M.DOOR_W, L), painted);
  ceil.rotation.x = Math.PI / 2; ceil.position.set(0, M.CEIL - 0.001, -L / 2);
  corridor.add(ceil);
  for (const s of [-1, 1]) {
    const side = new T.Mesh(new T.PlaneGeometry(L, M.CEIL), painted);
    side.rotation.y = s * Math.PI / 2; side.position.set(-s * half, M.CEIL / 2, -L / 2);
    corridor.add(side);
  }
  const glowMat = new T.MeshBasicMaterial({ color: new T.Color(4, 4, 3.8) });
  const glow = new T.Mesh(new T.PlaneGeometry(M.DOOR_W, M.CEIL), glowMat);
  glow.position.set(0, M.CEIL / 2, -L + 0.02);
  corridor.add(glow);
  const strip = new T.Mesh(new T.BoxGeometry(0.2, 0.03, L - 0.4), new T.MeshBasicMaterial({ color: new T.Color(3, 3, 2.9) }));
  strip.position.set(0, M.CEIL - 0.02, -L / 2);
  corridor.add(strip);
  const light = new T.PointLight(0xfff8ec, 0, 9, 1.6);
  light.position.set(0, 2.1, -L * 0.45);
  g.add(light);
  let open = 0; let want = 0;
  const along = M.DOOR_W + 0.04;
  return {
    root: g,
    light,
    setOpen(on) { want = on ? 1 : 0; signMat.map = on ? signOn : signOff; signMat.needsUpdate = true; },
    update(dt, t) {
      open += (want - open) * Math.min(1, dt * 1.6);
      door.position.x = open * along;
      corridor.visible = open > 0.01;
      light.intensity = open * 7 * (0.92 + Math.sin(t * 3) * 0.04);
      signMat.color.setScalar(want ? 2.2 + Math.sin(t * 2) * 0.1 : 0.55);
    },
  };
}

/**
 * The walls (and their skirting boards) as they stand: built again when walls come down (the orbital strike, the
 * Crumbling). Only plain walls (and, on Level 0, the pillars, papered like the walls): racks and pillars that are
 * something else are the props' (props.js).
 */
export function wallGeometry(T, lib, map, theme, keep = null) {
  const wp = lib.get('wall');
  const q = new Quads(); const base = new Quads();
  const outer = new Set(map.outer);
  const opts = { tints: theme.tints, roll: theme.roll ?? 0.5, board: theme.baseboard ? theme.baseboard.h : 0, keep };
  for (const rc of map.rects) {
    if (outer.has(rc)) continue;
    const what = rc[4] || 0;
    if (what === M.RECT.shelf || what === M.RECT.crate || what === M.RECT.vault || what === M.RECT.lift || what === M.RECT.deep || (what === M.RECT.pillar && theme.pillars !== 'wall')) continue;
    wallFaces(q, base, map, rc, 0, M.ceilOf(map), wp, opts);
  }
  return { walls: q.build(T), boards: base.build(T) };
}

/** Walls have come down (M.breakWalls already ran): new wall meshes and props, and the light carries through the gaps. */
export function rebuildWalls(T, lib, level, map) {
  if (level.pieces) level.pieces.rebuild(); // (the Glitch: every piece's own walls: glitchworld.js)
  else {
    const g = wallGeometry(T, lib, map, level.theme);
    level.walls.geometry.dispose(); level.walls.geometry = g.walls;
    level.boards.geometry.dispose(); level.boards.geometry = g.boards;
  }
  if (level.props) level.props.rebuild();
  if (level.cables) level.cables.walls(map); // (the plates where a cable went through a wall that's come down)
  level.field.reopen();
  level.field.write();
}

/**
 * The lights in the ceiling, one per cell: an instanced fitting (lit by the cells) and its lit part (glowing by
 * its cell's light). By theme: 'panel' (Level 0's troffers), 'batten' (strip lights hanging on short rods, along the
 * way the corridor runs), 'cage' (bulkhead lamps), 'tube' (bare tubes; some hang loose), 'dome' (frosted bowls),
 * 'highbay' (the warehouse's: a reflector on a chain, a lamp every other cell each way: map.lampGrid).
 */
export function makeFixtures(T, lib, U, map, theme) {
  const n = map.cols * map.rows;
  const group = new T.Group();
  const m4 = new T.Matrix4(); const q = new T.Quaternion(); const p = new T.Vector3(); const sc = new T.Vector3(1, 1, 1);
  const e = new T.Euler();
  const hash = (i, k) => { let h = Math.imul(i ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(k + 7, 0xc2b2ae35); h ^= h >>> 15; h = Math.imul(h, 0x27d4eb2d); return ((h ^ (h >>> 13)) >>> 0) / 4294967296; };
  // which way a cell's corridor runs (a strip light hangs along it)
  const alongX = (c, r) => {
    const ew = !M.wallAt(map, c, r, 1) || !M.wallAt(map, c, r, 3); const ns = !M.wallAt(map, c, r, 0) || !M.wallAt(map, c, r, 2);
    if (ew !== ns) return ew;
    return hash(r * map.cols + c, 1) < 0.5;
  };
  const place = (mesh, fn) => {
    for (let r = 0; r < map.rows; r++) for (let c = 0; c < map.cols; c++) { fn(c, r, r * map.cols + c); mesh.setMatrixAt(r * map.cols + c, m4); }
    mesh.instanceMatrix.needsUpdate = true;
    mesh.frustumCulled = false;
    group.add(mesh);
  };
  const housing = (geo, color = 0x8c8f92, metal = 0.5) => new T.InstancedMesh(geo, cellLit(new T.MeshStandardMaterial({ color, roughness: 0.55, metalness: metal }), U), n);
  const kind = theme.fixture;
  if (kind === 'panel') {
    const pg = new T.PlaneGeometry(0.6, 1.2);
    pg.rotateX(Math.PI / 2);
    const panels = new T.InstancedMesh(pg, glowMaterial(T, U, lib.panel()), n);
    place(panels, (c, r) => m4.makeTranslation(M.center(c), M.CEIL - 0.006, M.center(r)));
    return { group, glow: panels };
  }
  if (kind === 'batten') {
    // a twin-tube strip light on two rods, 15 cm below the slab
    const body = new T.BoxGeometry(0.17, 0.06, 1.4);
    const rods = new T.BoxGeometry(0.012, 0.15, 0.012); rods.translate(0, 0.1, 0.55);
    const rods2 = rods.clone(); rods2.translate(0, 0, -1.1);
    const tubes = new T.PlaneGeometry(0.12, 1.36); tubes.rotateX(Math.PI / 2); tubes.translate(0, -0.031, 0);
    const xf = (c, r, i, y) => { e.set(0, alongX(c, r) ? Math.PI / 2 : 0, 0); q.setFromEuler(e); p.set(M.center(c) + (hash(i, 2) - 0.5) * 0.3, y, M.center(r) + (hash(i, 3) - 0.5) * 0.3); m4.compose(p, q, sc); };
    place(housing(body, 0xa8aaa6, 0.3), (c, r, i) => xf(c, r, i, M.CEIL - 0.18));
    for (const g of [rods, rods2]) place(housing(g, 0x55575a), (c, r, i) => xf(c, r, i, M.CEIL - 0.18));
    const glow = new T.InstancedMesh(tubes, glowMaterial(T, U, lib.tube(), { gain: 3.8 }), n);
    place(glow, (c, r, i) => xf(c, r, i, M.CEIL - 0.18));
    return { group, glow };
  }
  if (kind === 'cage') {
    // a bulkhead lamp on the slab: a cast housing, a glass bulb under a cage
    const body = new T.CylinderGeometry(0.15, 0.17, 0.07, 14); body.translate(0, -0.035, 0);
    const cage = new T.CylinderGeometry(0.125, 0.125, 0.11, 8, 1, true); cage.translate(0, -0.12, 0);
    const bulb = new T.SphereGeometry(0.1, 14, 8, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2); bulb.scale(1, 0.9, 1); bulb.translate(0, -0.07, 0);
    const xf = (c, r, i) => { p.set(M.center(c) + (hash(i, 2) - 0.5) * 0.6, M.CEIL, M.center(r) + (hash(i, 3) - 0.5) * 0.6); q.identity(); m4.compose(p, q, sc); };
    place(housing(body, 0x2b2c2a, 0.3), xf);
    const cageMat = cellLit(new T.MeshStandardMaterial({ color: 0x1d1e1c, roughness: 0.6, metalness: 0.5, wireframe: true }), U);
    place(new T.InstancedMesh(cage, cageMat, n), xf);
    const glow = new T.InstancedMesh(bulb, glowMaterial(T, U, lib.frost(), { gain: 3.6 }), n);
    place(glow, xf);
    return { group, glow };
  }
  if (kind === 'tube') {
    // a bare tube in two clips; one in four or so has come loose at one end and hangs (more where they flicker)
    const tube = new T.CylinderGeometry(0.019, 0.019, 1.2, 8); tube.rotateX(Math.PI / 2);
    const clips = new T.BoxGeometry(0.06, 0.05, 1.28);
    const Y = new T.Vector3(0, 1, 0); const clip = new T.Vector3(); const end = new T.Vector3();
    const xf = (c, r, i) => {
      const loose = hash(i, 4) < (map.flick[i] ? 0.45 : 0.15);
      const tilt = loose ? 0.25 + hash(i, 5) * 0.45 : 0;
      const yaw = alongX(c, r) ? Math.PI / 2 : 0;
      e.set(tilt, yaw, 0, 'YXZ'); q.setFromEuler(e);
      if (!loose) p.set(M.center(c), M.CEIL - 0.06, M.center(r));
      else {
        // (it hangs from the clip at one end: that end stays where it was)
        clip.set(0, 0, -0.6).applyAxisAngle(Y, yaw).add(end.set(M.center(c), M.CEIL - 0.06, M.center(r)));
        p.copy(clip).sub(end.set(0, 0, -0.6).applyQuaternion(q));
      }
      m4.compose(p, q, sc);
    };
    place(housing(clips, 0x3a3b38, 0.3), (c, r, i) => { e.set(0, alongX(c, r) ? Math.PI / 2 : 0, 0); q.setFromEuler(e); p.set(M.center(c), M.CEIL - 0.025, M.center(r)); m4.compose(p, q, sc); });
    const glow = new T.InstancedMesh(tube, glowMaterial(T, U, lib.tube(), { gain: 4.2, dim: [0.2, 0.2, 0.19], knee: [0.3, 0.7] }), n);
    place(glow, xf);
    return { group, glow };
  }
  if (kind === 'highbay') {
    // a spun-aluminium reflector hanging on its chain 1.3 m under the roof, a ballast on top, the lamp's lens glowing
    // by its cell's light (dead ones: dull grey); only over every other cell each way (the rest: nothing)
    const H = M.ceilOf(map); const y = H - 1.3;
    const [ox, oz] = map.lampGrid || [0, 0];
    const has = (c, r) => (c + ox) % 2 === 0 && (r + oz) % 2 === 0 && !(map.lift && c === map.lift.c && r === map.lift.r);
    const none = new T.Matrix4().makeScale(0, 0, 0);
    const refl = new T.CylinderGeometry(0.13, 0.46, 0.42, 18, 1, true); refl.translate(0, 0.21, 0);
    const ballast = new T.CylinderGeometry(0.15, 0.15, 0.2, 10); ballast.translate(0, 0.52, 0);
    const chain = new T.CylinderGeometry(0.008, 0.008, 1, 4); chain.translate(0, 0.5, 0); chain.scale(1, 1.3 - 0.62, 1); chain.translate(0, 0.62, 0);
    const lens = new T.CircleGeometry(0.42, 20); lens.rotateX(Math.PI / 2); lens.translate(0, 0.02, 0);
    const xf = (c, r) => { if (!has(c, r)) { m4.copy(none); return; } p.set(M.center(c), y, M.center(r)); q.identity(); m4.compose(p, q, sc); };
    const alu = new T.InstancedMesh(refl, cellLit(new T.MeshStandardMaterial({ color: 0x8d9296, roughness: 0.35, metalness: 0.8, side: T.DoubleSide }), U), n);
    place(alu, xf);
    place(housing(ballast, 0x3b3e42, 0.4), xf);
    place(housing(chain, 0x55585c, 0.6), xf);
    const glow = new T.InstancedMesh(lens, glowMaterial(T, U, lib.frost(), { gain: 4.6, dim: [0.12, 0.12, 0.12], knee: [0.55, 1.0], side: T.DoubleSide }), n);
    place(glow, xf);
    return { group, glow };
  }
  // 'dome': a frosted bowl under a little brass rose
  const rose = new T.CylinderGeometry(0.07, 0.09, 0.04, 16); rose.translate(0, -0.02, 0);
  const bowl = new T.SphereGeometry(0.2, 18, 8, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2); bowl.scale(1, 0.55, 1); bowl.translate(0, -0.05, 0);
  const xf = (c, r) => { p.set(M.center(c), M.CEIL, M.center(r)); q.identity(); m4.compose(p, q, sc); };
  place(housing(rose, 0x9c7a34, 0.8), xf);
  const glow = new T.InstancedMesh(bowl, glowMaterial(T, U, lib.frost(), { gain: 3.2, knee: [0.5, 0.9] }), n);
  place(glow, xf);
  // (the ballroom has its chandelier instead: props.js)
  const none = new T.Matrix4().makeScale(0, 0, 0);
  for (const mesh of group.children) {
    for (let i = 0; i < n; i++) if (map.zone[i] === 2) mesh.setMatrixAt(i, none);
    mesh.instanceMatrix.needsUpdate = true;
  }
  return { group, glow };
}

/**
 * The vents in the ceiling (M.vents): a steel grate in each (a frame and slats, about half of it metal: he watches
 * through the gaps when he's up there), the dark of the duct behind it, and the duct itself (one, moved over whichever
 * vent he's in: only drawn for him). set(k, a): grate k swung open on its hinge by a (0 shut, 1 hanging down).
 */
function makeVents(T, U, map) {
  const list = M.vents(map); const H = M.ceilOf(map); const S = M.VENT.size;
  const parts = [];
  const bar = (x, z, w, d, h = 0.035) => parts.push(new T.Matrix4().compose(new T.Vector3(x, -h / 2, z), new T.Quaternion(), new T.Vector3(w, h, d)));
  const f = 0.06; const inner = S - f * 2;
  bar(0, -S / 2 + f / 2, S, f); bar(0, S / 2 - f / 2, S, f); bar(-S / 2 + f / 2, 0, f, inner); bar(S / 2 - f / 2, 0, f, inner);
  const nS = 8; const gap = inner / nS;
  for (let k = 0; k < nS; k++) bar(-inner / 2 + gap * (k + 0.5), 0, gap * 0.42, inner, 0.07); // (slats: under half metal straight down, and deep, so a sideways look sees less: about half)
  // (not lit by the cells: it's right where the cell's light would be. Dark, dull steel against the ceiling (shiny, the light by his eye glared off it); flashlights still catch it)
  const grates = new T.InstancedMesh(new T.BoxGeometry(1, 1, 1), new T.MeshStandardMaterial({ color: 0x5d6266, roughness: 0.9, metalness: 0.2, emissive: 0x1c1e20 }), Math.max(1, list.length * parts.length));
  grates.count = list.length * parts.length;
  grates.castShadow = false; grates.receiveShadow = true; grates.frustumCulled = false;
  const dark = new T.PlaneGeometry(S - 0.02, S - 0.02); dark.rotateX(Math.PI / 2); // (facing down: from above, from the duct, it isn't there)
  const holes = new T.InstancedMesh(dark, new T.MeshBasicMaterial({ color: 0x050506 }), Math.max(1, list.length));
  holes.count = list.length; holes.frustumCulled = false;
  const m4 = new T.Matrix4(); const at = new T.Matrix4(); const hinge = new T.Matrix4(); const back = new T.Matrix4(); const rot = new T.Matrix4();
  const set = (k, a = 0) => {
    const o = list[k];
    if (!o) return;
    // (hinged along one side: x = −S/2)
    at.makeTranslation(o.x - S / 2, H - 0.008, o.z); rot.makeRotationZ(-a * Math.PI * 0.55); back.makeTranslation(S / 2, 0, 0);
    hinge.multiplyMatrices(at, rot).multiply(back);
    parts.forEach((p, j) => { m4.multiplyMatrices(hinge, p); grates.setMatrixAt(k * parts.length + j, m4); });
    grates.instanceMatrix.needsUpdate = true;
  };
  list.forEach((o, k) => { set(k, 0); holes.setMatrixAt(k, m4.makeTranslation(o.x, H - 0.008, o.z)); });
  holes.instanceMatrix.needsUpdate = true;
  // the duct he's in: a steel box with no bottom (where the grate is), darker the higher up it goes
  const bg = new T.BoxGeometry(S, 0.7, S); bg.translate(0, 0.35 - 0.02, 0);
  const pos = bg.attributes.position; const col = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) { const k = 0.012 + 0.05 * (1 - (pos.getY(i) + 0.02) / 0.7); col[i * 3] = k; col[i * 3 + 1] = k * 1.03; col[i * 3 + 2] = k * 1.08; }
  bg.setAttribute('color', new T.BufferAttribute(col, 3));
  const steel = new T.MeshBasicMaterial({ vertexColors: true, side: T.BackSide });
  const duct = new T.Mesh(bg, [steel, steel, steel, new T.MeshBasicMaterial({ visible: false }), steel, steel]); // (BoxGeometry's groups: +x −x +y −y +z −z: no −y)
  duct.visible = false; duct.frustumCulled = false;
  const root = new T.Group();
  root.add(grates, holes, duct);
  const at2 = (x, z) => list.findIndex((o) => Math.abs(o.x - x) < 0.6 && Math.abs(o.z - z) < 0.6);
  return { root, list, set, duct, at: at2, y: H };
}

/**
 * Build the level, dressed as its theme (themes.js). Returns { root, field, U, panels, breakers: Map(id → breaker),
 * exit, lift, walls, boards, floor, ceil, props, theme }. U0: the lighting uniforms of the floor before (a three-floor
 * run: the same objects, given this floor's light, so everything already lit by them, his body too, follows). The
 * walls go up to the map's own ceiling (M.ceilOf: the warehouse's is higher).
 */
export function buildLevel(T, lib, map, theme = themeOf(map.level), U0 = null) {
  const root = new T.Group();
  const H = M.ceilOf(map);
  const field = new LightField(T, map, theme.palette);
  for (let i = 0; i < field.level.length; i++) field.level[i] = map.light[i];
  field.write();
  let U = cellUniforms(T, field, map, theme.base);
  if (U0) {
    U0.uCellTex.value = field.tex; U0.uCellSize.value.set(map.W, map.D); U0.uCellColor.value.set(...theme.base); U0.uCellCeil.value = H;
    U = U0;
  }
  // walls (+ pillars on Level 0), with skirting boards where there are any
  const wp = lib.get('wall');
  const wg = wallGeometry(T, lib, map, theme);
  const wallMat = cellLit(new T.MeshStandardMaterial({ map: wp.map, normalMap: wp.normalMap, roughnessMap: wp.roughnessMap, roughness: 1, vertexColors: true }), U);
  const walls = new T.Mesh(wg.walls, wallMat);
  walls.castShadow = true; walls.receiveShadow = true;
  root.add(walls);
  const boardMat = cellLit(new T.MeshStandardMaterial({ color: theme.baseboard ? theme.baseboard.color : 0x333333, roughness: 0.55 }), U);
  const boards = new T.Mesh(wg.boards, boardMat);
  boards.receiveShadow = true;
  root.add(boards);
  // the exit corridor's own walls (painted, not papered)
  const oq = new Quads();
  for (const rc of map.outer) wallFaces(oq, null, map, rc, 0, M.CEIL, { metres: 1.5 }, { plain: true });
  // the floor (on Level 5, the ballroom's is marble)
  const fl = lib.get('floor');
  const shade = theme.floorShade;
  const floorMat = cellLit(new T.MeshStandardMaterial({ map: fl.map, normalMap: fl.normalMap, roughnessMap: fl.roughnessMap, roughness: 1, vertexColors: true }), U);
  const hallFloor = lib.has('hallFloor');
  const pit = (i) => Boolean(map.deep && map.deep[i] === 2); // (no floor over a pit: M.deepAt; the map draws what's down there)
  const floor = new T.Mesh(gridPlane(T, map, 0, true, fl.metres, (i) => 1 - map.damp[i] * shade - (map.tint[i] === 2 ? 0.08 : 0), hallFloor ? (i) => map.zone[i] !== 2 && !pit(i) : map.deep ? (i) => !pit(i) : null), floorMat);
  floor.receiveShadow = true;
  root.add(floor);
  const materials = [wallMat, boardMat, floorMat];
  if (hallFloor) {
    const hf = lib.get('hallFloor');
    const hallMat = cellLit(new T.MeshStandardMaterial({ map: hf.map, normalMap: hf.normalMap, roughnessMap: hf.roughnessMap, roughness: 1, metalness: 0.05, vertexColors: true }), U);
    const hall = new T.Mesh(gridPlane(T, map, 0, true, hf.metres, () => 1, (i) => map.zone[i] === 2 && !pit(i)), hallMat);
    hall.receiveShadow = true;
    root.add(hall);
    materials.push(hallMat);
  }
  // ceiling
  const ce = lib.get('ceiling');
  const ceilMat = cellLit(new T.MeshStandardMaterial({ map: ce.map, normalMap: ce.normalMap, roughnessMap: ce.roughnessMap, roughness: 1, vertexColors: true }), U);
  const ceil = new T.Mesh(gridPlane(T, map, H, false, ce.metres, (i) => 1 - (map.tint[i] === 2 ? 0.16 : 0) - map.damp[i] * 0.08), ceilMat);
  ceil.receiveShadow = true;
  root.add(ceil);
  materials.push(ceilMat);
  // a light in every cell (not the elevator's car: it has its own)
  const fx = makeFixtures(T, lib, U, map, theme);
  if (map.lift) {
    const none = new T.Matrix4().makeScale(0, 0, 0); const i = map.lift.r * map.cols + map.lift.c;
    fx.group.traverse((o) => { if (o.isInstancedMesh) { o.setMatrixAt(i, none); o.instanceMatrix.needsUpdate = true; } });
  }
  root.add(fx.group);
  // the vents (in place of those cells' lights)
  const vents = makeVents(T, U, map);
  if (vents.list.length) {
    const none = new T.Matrix4().makeScale(0, 0, 0);
    fx.group.traverse((o) => { if (o.isInstancedMesh) { for (const v of vents.list) o.setMatrixAt(v.r * map.cols + v.c, none); o.instanceMatrix.needsUpdate = true; } });
  }
  root.add(vents.root);
  // breakers
  const breakers = new Map();
  map.breakers.forEach((b, k) => {
    const br = makeBreaker(T, lib, U, CABLE_COLS[k % CABLE_COLS.length]);
    br.root.position.set(b.x, b.y, b.z);
    br.root.rotation.y = b.yaw;
    root.add(br.root);
    breakers.set(b.id, br);
  });
  // and the cables to them, from the exit (to find them by)
  const cables = makeCables(T, U, map);
  root.add(cables.group);
  // the nuke vault, and its switches (no cables to those)
  let vault = null;
  if (map.vault) {
    vault = makeVault(T, lib, U, map);
    root.add(vault.root);
    for (const b of map.vault.switches) {
      const br = makeBreaker(T, lib, U, 0xff2a1a, { label: 'vault' });
      br.root.position.set(b.x, b.y, b.z);
      br.root.rotation.y = b.yaw;
      root.add(br.root);
      breakers.set(b.id, br);
    }
  }
  // the elevator (a three-floor run), and the exit (a door in the outer wall; or, on floor 1, the elevator)
  const lift = map.lift ? makeLift(T, lib, U, map) : null;
  if (lift) root.add(lift.root);
  let exit = null;
  if (map.exit && map.exit.lift) exit = lift;
  else if (map.exit) {
    exit = makeExit(T, lib, U, map);
    root.add(exit.root);
    const outerMesh = new T.Mesh(oq.build(T), new T.MeshStandardMaterial({ color: 0xeceae4, roughness: 0.7 }));
    exit.corridorWalls = outerMesh;
    root.add(outerMesh);
  }
  // everything else: racks, pipes, cables, doors, lamps, puddles… (props.js)
  const props = buildProps(T, lib, U, map, theme);
  root.add(props.root);
  return { root, field, U, panels: fx.glow, fixtures: fx.group, vents, breakers, cables, vault, exit, lift, walls, boards, floor, ceil, props, theme, materials };
}
