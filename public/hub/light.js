const GROUPS = 4;
const CELL = 0.42;
const KNEE = 0.95;

export const GROUP = { fire: 0, tv: 1, arcade: 2, pulse: 3 };

export function createLight(T) {
  const patched = new WeakSet();
  const sources = [];
  const tint = new T.Color();
  const blank = () => {
    const tex = new T.Data3DTexture(new Uint16Array(4), 1, 1, 1);
    tex.type = T.HalfFloatType;
    tex.needsUpdate = true;
    return tex;
  };
  const uniforms = {
    hubA: { value: blank() },
    hubB: { value: blank() },
    hubMin: { value: new T.Vector3(1e6, 1e6, 1e6) },
    hubInv: { value: new T.Vector3() },
    hubG: { value: Array.from({ length: GROUPS }, () => new T.Vector3()) },
    hubAmb: { value: new T.Vector3(0.37, 0.36, 0.46) },
    hubSun: { value: 0.32 },
  };
  const level = [1, 0, 0, 1];
  const hue = Array.from({ length: GROUPS }, () => new T.Color(0, 0, 0));
  hue[0].set('#ff7a24');
  let halo = null;

  function add({ at, color = '#ffb266', power = 1, range = 4, group = null, clip = null, squash = 1 }) {
    const source = { at, color, power, range, group, clip, squash };
    sources.push(source);
    return source;
  }

  function bake({ x0, y0 = -0.2, z0, x1, y1 = 4.7, z1 }) {
    const nx = Math.ceil((x1 - x0) / CELL) + 1;
    const ny = Math.ceil((y1 - y0) / CELL) + 1;
    const nz = Math.ceil((z1 - z0) / CELL) + 1;
    const flat = new Float32Array(nx * ny * nz * 4);
    const live = new Float32Array(nx * ny * nz * 4);
    const span = (from, to, origin, n) => [Math.max(0, Math.ceil((from - origin) / CELL - 0.5)), Math.min(n - 1, Math.floor((to - origin) / CELL - 0.5))];
    for (const s of sources) {
      const [sx, sy, sz] = s.at;
      const r = s.range;
      const clip = s.clip || [x0, z0, x1, z1];
      const [i0, i1] = span(Math.max(sx - r, clip[0]), Math.min(sx + r, clip[2]), x0, nx);
      const [j0, j1] = span(sy - r / s.squash, sy + r / s.squash, y0, ny);
      const [k0, k1] = span(Math.max(sz - r, clip[1]), Math.min(sz + r, clip[3]), z0, nz);
      tint.set(s.color).multiplyScalar(s.power);
      for (let k = k0; k <= k1; k++) {
        const dz = z0 + (k + 0.5) * CELL - sz;
        for (let j = j0; j <= j1; j++) {
          const dy = (y0 + (j + 0.5) * CELL - sy) * s.squash;
          for (let i = i0; i <= i1; i++) {
            const dx = x0 + (i + 0.5) * CELL - sx;
            const q = (dx * dx + dy * dy + dz * dz) / (r * r);
            if (q >= 1) continue;
            const f = (1 - q) * (1 - q);
            const o = (i + nx * (j + ny * k)) * 4;
            if (s.group == null) {
              flat[o] += tint.r * f;
              flat[o + 1] += tint.g * f;
              flat[o + 2] += tint.b * f;
            } else live[o + s.group] += s.power * f;
          }
        }
      }
    }
    const half = (data, soften) => {
      const out = new Uint16Array(data.length);
      for (let o = 0; o < data.length; o += 4) {
        let k = 1;
        if (soften) {
          const top = Math.max(data[o], data[o + 1], data[o + 2]);
          if (top > KNEE) k = (KNEE + (top - KNEE) / (1 + (top - KNEE) * 1.6)) / top;
        }
        for (let c = 0; c < 4; c++) out[o + c] = T.DataUtils.toHalfFloat(Math.min(8, data[o + c] * k));
      }
      return out;
    };
    const volume = (data) => {
      const tex = new T.Data3DTexture(data, nx, ny, nz);
      tex.type = T.HalfFloatType;
      tex.format = T.RGBAFormat;
      tex.minFilter = T.LinearFilter;
      tex.magFilter = T.LinearFilter;
      tex.unpackAlignment = 1;
      tex.needsUpdate = true;
      return tex;
    };
    uniforms.hubA.value.dispose();
    uniforms.hubB.value.dispose();
    uniforms.hubA.value = volume(half(flat, true));
    uniforms.hubB.value = volume(half(live, false));
    uniforms.hubMin.value.set(x0, y0, z0);
    uniforms.hubInv.value.set(1 / (nx * CELL), 1 / (ny * CELL), 1 / (nz * CELL));
  }

  function patch(material) {
    if (patched.has(material)) return;
    if (!material.isMeshLambertMaterial && !material.isMeshStandardMaterial && !material.isMeshPhongMaterial) return;
    patched.add(material);
    const before = material.onBeforeCompile;
    const own = (name) => Object.prototype.hasOwnProperty.call(material, name);
    const key = own('customProgramCacheKey') ? material.customProgramCacheKey.bind(material) : null;
    const source = own('onBeforeCompile') ? String(before) : '';
    material.onBeforeCompile = (shader, renderer) => {
      before.call(material, shader, renderer);
      Object.assign(shader.uniforms, uniforms);
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vHubPos;')
        .replace('#include <project_vertex>', `#include <project_vertex>
{
  vec4 hubW = vec4(transformed, 1.0);
  vec3 hubN = objectNormal;
  #ifdef USE_INSTANCING
    hubW = instanceMatrix * hubW;
    hubN = mat3(instanceMatrix) * hubN;
  #endif
  vHubPos = (modelMatrix * hubW).xyz + normalize(mat3(modelMatrix) * hubN) * 0.34;
}`);
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>
varying vec3 vHubPos;
uniform highp sampler3D hubA;
uniform highp sampler3D hubB;
uniform vec3 hubMin;
uniform vec3 hubInv;
uniform vec3 hubG[${GROUPS}];
uniform vec3 hubAmb;
uniform float hubSun;`)
        .replace('#include <aomap_fragment>', `#include <aomap_fragment>
{
  vec3 hubAt = (vHubPos - hubMin) * hubInv;
  if (all(greaterThan(hubAt, vec3(0.0))) && all(lessThan(hubAt, vec3(1.0)))) {
    vec4 hubD = texture(hubB, hubAt);
    vec3 hubC = texture(hubA, hubAt).rgb + hubG[0] * hubD.r + hubG[1] * hubD.g + hubG[2] * hubD.b + hubG[3] * hubD.a;
    reflectedLight.indirectDiffuse *= hubAmb;
    reflectedLight.directDiffuse *= hubSun;
    reflectedLight.indirectDiffuse += diffuseColor.rgb * hubC;
  }
}`);
    };
    material.customProgramCacheKey = () => `hub|${key ? key() : source}`;
    material.needsUpdate = true;
  }

  function adopt(root) {
    if (root.userData.noHub) return;
    if (root.isMesh) for (const m of Array.isArray(root.material) ? root.material : [root.material]) patch(m);
    for (const child of root.children) adopt(child);
  }

  function halos(parent, list, size = 0.62) {
    if (!halo) {
      const canvas = document.createElement('canvas');
      canvas.width = 64; canvas.height = 64;
      const g = canvas.getContext('2d');
      const fade = g.createRadialGradient(32, 32, 0, 32, 32, 32);
      fade.addColorStop(0, 'rgba(255,255,255,0.75)');
      fade.addColorStop(0.3, 'rgba(255,255,255,0.28)');
      fade.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = fade;
      g.fillRect(0, 0, 64, 64);
      halo = new T.CanvasTexture(canvas);
    }
    const at = [];
    const colors = [];
    for (const [x, y, z, color, k = 0.5] of list) {
      at.push(x, y, z);
      tint.set(color).multiplyScalar(k);
      colors.push(tint.r, tint.g, tint.b);
    }
    const geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.Float32BufferAttribute(at, 3));
    geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
    const points = new T.Points(geo, new T.PointsMaterial({ map: halo, size, vertexColors: true, transparent: true, depthWrite: false, blending: T.AdditiveBlending }));
    parent.add(points);
    return points;
  }

  return {
    add,
    bake,
    adopt,
    halos,
    uniforms,
    screen(group, color, strength = 1) {
      hue[group].set(color);
      level[group] = strength;
    },
    update(time) {
      const g = uniforms.hubG.value;
      const flicker = 1 + Math.sin(time * 11.3) * 0.07 + Math.sin(time * 23.7) * 0.05 + Math.sin(time * 4.1) * 0.08;
      g[0].set(hue[0].r, hue[0].g, hue[0].b).multiplyScalar(flicker * level[0]);
      for (const i of [1, 2]) {
        g[i].x += (hue[i].r * level[i] - g[i].x) * 0.16;
        g[i].y += (hue[i].g * level[i] - g[i].y) * 0.16;
        g[i].z += (hue[i].b * level[i] - g[i].z) * 0.16;
      }
      tint.setHSL((time * 0.025) % 1, 0.85, 0.52).multiplyScalar(0.8 + Math.sin(time * 1.7) * 0.2);
      g[3].set(tint.r, tint.g, tint.b);
    },
    dispose() {
      uniforms.hubA.value.dispose();
      uniforms.hubB.value.dispose();
      if (halo) halo.dispose();
    },
  };
}
