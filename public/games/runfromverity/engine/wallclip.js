// Run from Verity — the bits of a body that poke through a wall aren't there. His body's far longer than the circle
// he walks in (a four-metre crawl in corridors a little over two metres wide), so on corners his hands, elbows and
// head go into walls and out the other side, where people could see them and shoot them. Each body (him, his copy,
// his ghosts) has a clip: the walls, pillars and blocks round the middle of it, and every pixel of it that a straight
// line from the middle can't reach without crossing one of them isn't drawn (nor its shadow). The server goes by the
// same rule for bullets (M.clearLine), so what isn't drawn can't be hit.

import * as M from './maze.js';

/** The most rects a clip holds (there are rarely more than a dozen within reach of him, even on the tightest level). */
export const CLIP_MAX = 24;
/** How far from the middle of him his body can reach (a planted hand mid-stride, his face lunging, flat on his front). */
const REACH = 3.4;

/** The GLSL: the clip's uniforms, and wallClipped(world x, z). */
export const CLIP_GLSL = `
uniform vec2 uClipC; uniform int uClipN; uniform vec4 uClipR[${CLIP_MAX}];
bool wallClipped(vec2 p) {
  vec2 d = p - uClipC;
  d = vec2(abs(d.x) < 1e-5 ? 1e-5 : d.x, abs(d.y) < 1e-5 ? 1e-5 : d.y);
  vec2 inv = 1.0 / d;
  for (int i = 0; i < ${CLIP_MAX}; i++) {
    if (i >= uClipN) break;
    vec4 rc = uClipR[i];
    vec2 ta = (rc.xy - uClipC) * inv; vec2 tb = (rc.zw - uClipC) * inv;
    vec2 lo = min(ta, tb); vec2 hi = max(ta, tb);
    if (max(max(lo.x, lo.y), 0.0) <= min(min(hi.x, hi.y), 1.0)) return true;
  }
  return false;
}`;

/** A body's clip (its materials share these uniforms). Nothing's clipped till setClip says where it is. */
export function makeClip(T) {
  return {
    uClipC: { value: new T.Vector2() },
    uClipN: { value: 0 },
    uClipR: { value: Array.from({ length: CLIP_MAX }, () => new T.Vector4()) },
    seen: new Set(), list: [],
  };
}

/** The clip's uniforms, to put in a ShaderMaterial's (his ghost's: figures.js). */
export function clipUniforms(clip) {
  return { uClipC: clip.uClipC, uClipN: clip.uClipN, uClipR: clip.uClipR };
}

/** Clip a built-in material (standard, physical, basic, depth): pixels behind a wall from the middle of the body go. */
export function clipMaterial(mat, clip) {
  if (!mat || mat.userData.wallClip) return mat;
  mat.userData.wallClip = true;
  const prev = mat.onBeforeCompile;
  const prevKey = mat.customProgramCacheKey ? mat.customProgramCacheKey.bind(mat) : null;
  mat.onBeforeCompile = (sh, r) => {
    if (prev) prev.call(mat, sh, r);
    Object.assign(sh.uniforms, clipUniforms(clip));
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vClipXZ;')
      .replace('#include <project_vertex>', `#include <project_vertex>
        {
          vec4 clw = vec4(transformed, 1.0);
          #ifdef USE_INSTANCING
            clw = instanceMatrix * clw;
          #endif
          vClipXZ = (modelMatrix * clw).xz;
        }`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec2 vClipXZ;${CLIP_GLSL}`)
      .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\n\tif (wallClipped(vClipXZ)) discard;');
  };
  mat.customProgramCacheKey = () => `${prevKey ? prevKey() : ''}|wallclip`;
  mat.needsUpdate = true;
  return mat;
}

/**
 * Clip a whole body (made by makeMonster): every material it draws with (a ShaderMaterial does its own: see
 * ghostMaterial), and the shadow it casts in your flashlight. Returns the clip.
 */
export function clipBody(T, body, clip = makeClip(T)) {
  const depth = clipMaterial(new T.MeshDepthMaterial(), clip);
  body.root.traverse((o) => {
    if (!o.isMesh) return;
    for (const m of Array.isArray(o.material) ? o.material : [o.material]) if (m && !m.isShaderMaterial) clipMaterial(m, clip);
    if (o.castShadow) o.customDepthMaterial = depth;
  });
  body.clip = clip;
  return clip;
}

/**
 * Where the body is now (the middle of it, x, z): the rects round it that could hide some of it (the maze's walls
 * and pillars, and extra: blocks, the shut exit door), nearest first. off: draw all of it (the jump scare puts him
 * right in your face, wherever that is).
 */
export function setClip(clip, map, x, z, extra = null, off = false, reach = REACH) {
  if (!clip) return;
  if (off || !map) { clip.uClipN.value = 0; return; }
  const { seen, list } = clip;
  seen.clear(); list.length = 0;
  const take = (rc) => {
    if (x >= rc[0] && x <= rc[2] && z >= rc[1] && z <= rc[3]) return; // (inside it: no use)
    const dx = x - Math.max(rc[0], Math.min(x, rc[2])); const dz = z - Math.max(rc[1], Math.min(z, rc[3]));
    const d = dx * dx + dz * dz;
    if (d <= reach * reach) list.push([d, rc]);
  };
  const c0 = Math.max(0, M.cellOf(x - reach)); const c1 = Math.min(map.cols - 1, M.cellOf(x + reach));
  const r0 = Math.max(0, M.cellOf(z - reach)); const r1 = Math.min(map.rows - 1, M.cellOf(z + reach));
  for (let r = r0; r <= r1; r++) {
    for (let c = c0; c <= c1; c++) {
      for (const k of map.index[r * map.cols + c]) if (!seen.has(k)) { seen.add(k); take(M.seenRect(map, map.rects[k])); }
    }
  }
  if (extra) for (const rc of extra) take(rc);
  if (list.length > CLIP_MAX) list.sort((a, b) => a[0] - b[0]);
  const n = Math.min(list.length, CLIP_MAX);
  for (let i = 0; i < n; i++) { const rc = list[i][1]; clip.uClipR.value[i].set(rc[0], rc[1], rc[2], rc[3]); }
  clip.uClipC.value.set(x, z);
  clip.uClipN.value = n;
}
