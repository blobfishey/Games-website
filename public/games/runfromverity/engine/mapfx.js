// Run from Verity — what a map's special effects are built with (maps/<id>.js `fx`: flowing water, gas puffs, sweeping
// lights, spinning turbines…). levelfx.js calls fx.build(F) once the floor's level is built, F.update each frame, and
// F.dispose when the floor goes. The rules (the same as props.js): no real-time light of its own (glow with
// cellLit / glowMaterial, which the per-cell light field lights), one instanced or merged mesh per kind of thing,
// split into chunks of the level so what's off screen isn't drawn, and nothing that allocates every frame.
//
// fx: { build(F) → { update(dt, now), dispose() } }. F (fxKit): { T, map, U, lib, theme, root (a group in the level:
// add to it), audio (may be null), now() (the server's clock: everyone sees the same), fun() (Fun mode on?),
// cellLit, glowMaterial, chunked (below), hash (a stateless hash of numbers, 0–1), camera(), muffle(), light(), sprites(),
// tint() / untint() (the light's colour cell by cell: an alarm's red), say(text) (a PA line on screen), role(),
// shake(pos, amt, range) (a train going by), obj(id) (an object as it is now) }.

import * as M from './maze.js';
import { cellLit, glowMaterial } from './world.js';

const CHUNK = 5; // cells per chunk side

/**
 * Many copies of one thing (a geometry and a material), one InstancedMesh per chunk of the level. items: [{ x, y, z,
 * yaw, s }]. Returns { group, n, set(i, x, y, z, yaw, s) } (set moves one: cheap, call it as often as it moves).
 */
export function chunked(T, geo, mat, items, { shadow = false } = {}) {
  const group = new T.Group();
  const by = new Map();
  items.forEach((it, i) => {
    const key = `${Math.floor(it.x / (M.CELL * CHUNK))},${Math.floor(it.z / (M.CELL * CHUNK))}`;
    if (!by.has(key)) by.set(key, []);
    by.get(key).push(i);
  });
  const where = new Array(items.length); // item → [mesh, slot]
  const m4 = new T.Matrix4(); const q = new T.Quaternion(); const v = new T.Vector3(); const sc = new T.Vector3(); const up = new T.Vector3(0, 1, 0);
  const put = (mesh, slot, x, y, z, yaw = 0, s = 1) => {
    m4.compose(v.set(x, y, z), q.setFromAxisAngle(up, yaw), sc.set(s, s, s));
    mesh.setMatrixAt(slot, m4);
    mesh.instanceMatrix.needsUpdate = true;
  };
  for (const list of by.values()) {
    const mesh = new T.InstancedMesh(geo, mat, list.length);
    mesh.castShadow = shadow; mesh.receiveShadow = true;
    list.forEach((i, slot) => { const it = items[i]; put(mesh, slot, it.x, it.y || 0, it.z, it.yaw || 0, it.s ?? 1); where[i] = [mesh, slot]; });
    mesh.computeBoundingSphere();
    group.add(mesh);
  }
  return { group, n: items.length, set(i, x, y, z, yaw, s) { const w = where[i]; if (w) put(w[0], w[1], x, y, z, yaw, s); } };
}

/** A stateless hash of up to three numbers (0–1): the same place always gets the same answer, in every browser. */
export function hash(a, b = 0, c = 0) {
  let h = (Math.imul(a | 0, 0x27d4eb2d) ^ Math.imul(b | 0, 0x165667b1) ^ Math.imul(c | 0, 0x2c1b3c6d)) | 0;
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/**
 * A pool of n soft sprites in one draw call (gas, splashes, ripples, dust): an InstancedMesh of quads, each with its
 * own place, size, turn, colour and alpha. Facing the camera, or lying flat (flat: ripples on water). lit: dimmed by
 * the cell they're in, like everything else (U: the level's lighting uniforms). blend: 'normal' | 'add'. Returns
 * { mesh, set(i, x, y, z, size, a, r, g, b, rot), hide(i), flush() } (call flush once a frame after the sets).
 */
export function sprites(T, U, tex, n, { flat = false, lit = true, blend = 'normal', order = 2 } = {}) {
  const geo = new T.PlaneGeometry(1, 1);
  if (flat) geo.rotateX(-Math.PI / 2);
  const mat = new T.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, blending: blend === 'add' ? T.AdditiveBlending : T.NormalBlending, side: T.DoubleSide, fog: true });
  const alpha = new T.InstancedBufferAttribute(new Float32Array(n), 1);
  const turn = new T.InstancedBufferAttribute(new Float32Array(n), 1);
  geo.setAttribute('aAlpha', alpha); geo.setAttribute('aTurn', turn);
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
        attribute float aAlpha; attribute float aTurn; varying float vAlpha; varying vec3 vLit;
        uniform sampler2D uCellTex; uniform vec2 uCellSize; uniform vec3 uCellColor; uniform float uCellGain;`)
      .replace('#include <project_vertex>', flat ? `#include <project_vertex>
        vAlpha = aAlpha; vLit = vec3(1.0);
        ${lit ? 'vec3 wpl = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz; vLit = uCellColor * (texture2D(uCellTex, clamp(wpl.xz / uCellSize, 0.001, 0.999)).rgb * 2.0 * uCellGain + 0.06);' : ''}` : `
        vec4 wc = modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
        float sz = length(instanceMatrix[0].xyz);
        vec4 mvPosition = viewMatrix * wc;
        float cs = cos(aTurn); float sn = sin(aTurn);
        mvPosition.xy += vec2(position.x * cs - position.y * sn, position.x * sn + position.y * cs) * sz;
        gl_Position = projectionMatrix * mvPosition;
        vAlpha = aAlpha; vLit = vec3(1.0);
        ${lit ? 'vLit = uCellColor * (texture2D(uCellTex, clamp(wc.xz / uCellSize, 0.001, 0.999)).rgb * 2.0 * uCellGain + 0.06);' : ''}`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vAlpha; varying vec3 vLit;')
      .replace('#include <opaque_fragment>', 'outgoingLight *= vLit; diffuseColor.a *= vAlpha;\n#include <opaque_fragment>');
  };
  mat.customProgramCacheKey = () => `mapfx-sprites-${flat ? 1 : 0}-${lit ? 1 : 0}`;
  const mesh = new T.InstancedMesh(geo, mat, n);
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
  mesh.setColorAt(0, new T.Color(1, 1, 1));
  mesh.frustumCulled = false; mesh.renderOrder = order; mesh.castShadow = false; mesh.receiveShadow = false;
  const m4 = new T.Matrix4(); const zero = new T.Matrix4().makeScale(0, 0, 0); const col = new T.Color();
  for (let i = 0; i < n; i++) { mesh.setMatrixAt(i, zero); mesh.setColorAt(i, col.setRGB(1, 1, 1)); }
  return {
    mesh,
    set(i, x, y, z, size, a, r = 1, g = 1, b = 1, rot = 0) {
      m4.makeScale(size, size, size); m4.setPosition(x, y, z);
      if (flat && rot) { const c = Math.cos(rot); const s = Math.sin(rot); m4.elements[0] = c * size; m4.elements[2] = -s * size; m4.elements[8] = s * size; m4.elements[10] = c * size; }
      mesh.setMatrixAt(i, m4); mesh.setColorAt(i, col.setRGB(r, g, b));
      alpha.array[i] = a; turn.array[i] = rot % (Math.PI * 2); // (kept small: a huge angle is garbage to the GPU's sin and cos)
    },
    hide(i) { mesh.setMatrixAt(i, zero); alpha.array[i] = 0; },
    flush() { mesh.instanceMatrix.needsUpdate = true; if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true; alpha.needsUpdate = true; turn.needsUpdate = true; },
  };
}

/** What fx.build gets (game: the browser's game; root: a group already in the level). */
export function fxKit(game, root) {
  return {
    T: game.T, map: game.map, U: game.U, lib: game.floorLib ? game.floorLib() : game.lib, theme: game.theme, root, audio: game.audio || null,
    now: () => game.ctx.serverNow(), fun: () => Boolean(game.fun), cellLit, glowMaterial, chunked, hash, M,
    // (where you're looking from; how muffled a sound from there is, through the walls; the light as it is now, cell by
    // cell, the Flickering and blackouts included; a pool of sprites: above)
    camera: () => game.camera, muffle: (p) => (game.muffle ? game.muffle(p) : 0),
    light: () => (game.level && game.level.field ? game.level.field.level : game.map.light),
    sprites: (tex, n, o) => sprites(game.T, game.U, tex, n, o),
    // (the light's colour, cell by cell, on top of everything else: tint() hands back [r, g, b] × every cell, all 1 to
    // start with, for the fx to write into each frame; untint() takes it away again (dispose: always). An alarm's red, a
    // lockdown's amber: no real light, the per-cell field does it)
    tint: () => { const f = game.level && game.level.field; if (!f) return null; if (!f.mul) f.mul = new Float32Array(f.level.length * 3).fill(1); return f.mul; },
    untint: () => { const f = game.level && game.level.field; if (f) f.mul = null; },
    // (a line on everyone's screen: a PA announcement; the game's message(text, ms, cls))
    say: (text, ms = 3200, cls = '') => { if (game.message) game.message(text, ms, cls); },
    role: () => game.role || null,
    // (added with the Poolrooms, the mall and the night subway: the camera shaking a little near pos (none in Fun mode:
    // client.js shakeNear), and one of the objects as it is now ({ k, x, z, yaw, st }, st 'gone' once it's broken; or
    // null): a fixed one the fx dresses, a coin ride's lights)
    shake: (pos, amt, range) => { if (game.shakeNear) game.shakeNear(pos, amt, range); },
    obj: (id) => (game.objs && game.objs.get(id)) || null,
  };
}
