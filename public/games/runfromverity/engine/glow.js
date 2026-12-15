import * as M from './maze.js';

export const GLOW = { lights: 2, range: 5, bins: 512, soft: 8 };
const TAU = Math.PI * 2;
const PULL = 0.08;
const NONE = -1e6;

export function glowWalls(map, x, z, extra = null, far = 0) {
  const out = []; const seen = new Set();
  const reach = GLOW.range + 1.5 + far;
  const c0 = Math.max(0, Math.min(map.cols - 1, M.cellOf(x - reach))); const c1 = Math.max(0, Math.min(map.cols - 1, M.cellOf(x + reach)));
  const r0 = Math.max(0, Math.min(map.rows - 1, M.cellOf(z - reach))); const r1 = Math.max(0, Math.min(map.rows - 1, M.cellOf(z + reach)));
  for (let r = r0; r <= r1; r++) {
    for (let c = c0; c <= c1; c++) {
      for (const k of map.index[r * map.cols + c]) {
        if (seen.has(k)) continue;
        seen.add(k);
        out.push(M.seenRect(map, map.rects[k]));
      }
    }
  }
  if (extra) for (const rc of extra) out.push(rc);
  return out;
}

const inside = (rc, x, z) => x >= rc[0] && x <= rc[2] && z >= rc[1] && z <= rc[3];

function rayRect(ox, oz, dx, dz, rc) {
  const ix = 1 / (Math.abs(dx) < 1e-9 ? 1e-9 : dx); const iz = 1 / (Math.abs(dz) < 1e-9 ? 1e-9 : dz);
  const ax = (rc[0] - ox) * ix; const bx = (rc[2] - ox) * ix;
  const az = (rc[1] - oz) * iz; const bz = (rc[3] - oz) * iz;
  const lo = Math.max(Math.min(ax, bx), Math.min(az, bz), 0);
  const hi = Math.min(Math.max(ax, bx), Math.max(az, bz));
  return lo <= hi ? lo : -1;
}

export function glowOrigin(walls, cx, cz, x, z) {
  let clear = Infinity;
  for (const rc of walls) {
    if (inside(rc, cx, cz)) return null;
    const d = Math.hypot(cx - Math.max(rc[0], Math.min(cx, rc[2])), cz - Math.max(rc[1], Math.min(cz, rc[3])));
    if (d < clear) clear = d;
  }
  const dx = x - cx; const dz = z - cz; const len = Math.hypot(dx, dz);
  if (len < 1e-6) return [cx, cz];
  const k = Math.min(len, Math.max(0, clear - PULL)) / len;
  return [cx + dx * k, cz + dz * k];
}

function sweep(ox, oz, rc, each) {
  const nx = Math.max(rc[0], Math.min(ox, rc[2])) - ox; const nz = Math.max(rc[1], Math.min(oz, rc[3])) - oz;
  if (nx * nx + nz * nz > GLOW.range * GLOW.range) return;
  const N = GLOW.bins;
  const mid = Math.atan2(nz, nx);
  let lo = 0; let hi = 0;
  for (let i = 0; i < 4; i++) {
    let a = Math.atan2(rc[i & 2 ? 3 : 1] - oz, rc[i & 1 ? 2 : 0] - ox) - mid;
    if (a > Math.PI) a -= TAU; else if (a < -Math.PI) a += TAU;
    if (a < lo) lo = a; else if (a > hi) hi = a;
  }
  const k0 = Math.floor(((mid + lo) / TAU + 0.5) * N - 0.5); const k1 = Math.ceil(((mid + hi) / TAU + 0.5) * N - 0.5);
  for (let k = k0; k <= k1; k++) {
    const a = ((k + 0.5) / N - 0.5) * TAU;
    const t = rayRect(ox, oz, Math.cos(a), Math.sin(a), rc);
    if (t >= 0) each(((k % N) + N) % N, t);
  }
}

export function glowShadow(data, row, ox, oz, ly, walls, lows = null) {
  const base = row * GLOW.bins * 4;
  for (let k = 0; k < GLOW.bins; k++) {
    const i = base + k * 4;
    data[i] = 1e4; data[i + 1] = 1e4; data[i + 2] = NONE; data[i + 3] = 0;
  }
  for (const rc of walls) {
    if (inside(rc, ox, oz)) continue;
    sweep(ox, oz, rc, (k, t) => { const i = base + k * 4; if (t < data[i]) data[i] = t; });
  }
  if (!lows) return;
  for (const rc of lows) {
    if (inside(rc, ox, oz)) continue;
    sweep(ox, oz, rc, (k, t) => {
      const i = base + k * 4;
      const tan = (rc[4] - ly) / Math.max(t, 0.05);
      if (t < data[i] && tan > data[i + 2]) { data[i + 1] = t; data[i + 2] = tan; }
    });
  }
}

const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

export function glowSeen(data, row, ox, oz, ly, px, py, pz) {
  const N = GLOW.bins;
  const dx = px - ox; const dz = pz - oz; const r = Math.hypot(dx, dz);
  const f = (Math.atan2(dz, dx) / TAU + 0.5) * N;
  const w = Math.max(0.5, Math.min(6, (GLOW.soft / 100 / Math.max(r, 0.05)) * (N / TAU)));
  let vis = 0;
  for (let k = 0; k < 5; k++) {
    const b = ((Math.floor(f + (k - 2) * 0.5 * w) % N) + N) % N;
    const i = (row * N + b) * 4;
    let v = 1 - smooth(data[i] + 0.02, data[i] + 0.05, r);
    if (r > data[i + 1] + 0.02) v *= smooth(-0.04, 0.04, (py - ly) - data[i + 2] * r);
    vis += v;
  }
  return Math.max(0, Math.min(1, vis * 0.4 - 1));
}

export const GLOW_PARS = `
uniform highp sampler2D uGlowMap; uniform vec3 uGlowPos[${GLOW.lights}]; uniform vec3 uGlowCol[${GLOW.lights}];
float glowSeen(int row, vec3 p) {
  vec2 d = p.xz - uGlowPos[row].xz;
  float r = length(d);
  float f = (atan(d.y, d.x) / ${TAU.toFixed(7)} + 0.5) * ${GLOW.bins}.0;
  float w = clamp(${(GLOW.soft / 100).toFixed(3)} / max(r, 0.05) * ${(GLOW.bins / TAU).toFixed(4)}, 0.5, 6.0);
  float vis = 0.0;
  for (int k = 0; k < 5; k++) {
    int b = int(mod(floor(f + (float(k) - 2.0) * 0.5 * w), ${GLOW.bins}.0));
    vec4 s = texelFetch(uGlowMap, ivec2(b, row), 0);
    float v = 1.0 - smoothstep(s.r + 0.02, s.r + 0.05, r);
    if (r > s.g + 0.02) v *= smoothstep(-0.04, 0.04, (p.y - uGlowPos[row].y) - s.b * r);
    vis += v;
  }
  return clamp(vis * 0.4 - 1.0, 0.0, 1.0);
}`;

export const GLOW_LIGHT = `
#if defined( RE_Direct )
for (int gi = 0; gi < ${GLOW.lights}; gi++) {
  if (dot(uGlowCol[gi], vec3(1.0)) <= 0.0) continue;
  vec3 gv = (viewMatrix * vec4(uGlowPos[gi], 1.0)).xyz - geometryPosition;
  float gd = length(gv);
  if (gd >= ${GLOW.range}.0) continue;
  float vis = glowSeen(gi, vCellPos + normalize(vCellN) * 0.05);
  if (vis <= 0.0) continue;
  IncidentLight glowLight;
  glowLight.direction = gv / gd;
  glowLight.color = uGlowCol[gi] * getDistanceAttenuation(gd, ${GLOW.range}.0, 2.0) * vis;
  glowLight.visible = true;
  RE_Direct(glowLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight);
}
#endif`;

export function glowUniforms(T) {
  const data = new Float32Array(GLOW.bins * GLOW.lights * 4);
  const tex = new T.DataTexture(data, GLOW.bins, GLOW.lights, T.RGBAFormat, T.FloatType);
  tex.magFilter = T.NearestFilter; tex.minFilter = T.NearestFilter;
  tex.generateMipmaps = false;
  tex.colorSpace = T.NoColorSpace;
  tex.needsUpdate = true;
  return {
    uGlowMap: { value: tex },
    uGlowPos: { value: Array.from({ length: GLOW.lights }, () => new T.Vector3()) },
    uGlowCol: { value: Array.from({ length: GLOW.lights }, () => new T.Vector3()) },
  };
}

export function placeGlow(U, map, list, extra = null, lows = null) {
  if (!U || !U.uGlowMap) return;
  const tex = U.uGlowMap.value; const pos = U.uGlowPos.value; const col = U.uGlowCol.value;
  let changed = false;
  for (let k = 0; k < GLOW.lights; k++) {
    const G = list[k];
    col[k].set(0, 0, 0);
    if (!G) continue;
    const walls = glowWalls(map, G.cx, G.cz, extra, Math.hypot(G.pos.x - G.cx, G.pos.z - G.cz));
    const o = glowOrigin(walls, G.cx, G.cz, G.pos.x, G.pos.z);
    if (!o) continue;
    const y = Math.min(G.pos.y, M.ceilOf(map) - 0.1);
    pos[k].set(o[0], y, o[1]);
    col[k].set(G.color.r * G.intensity, G.color.g * G.intensity, G.color.b * G.intensity);
    glowShadow(tex.image.data, k, o[0], o[1], y, walls, lows ? lows(o[0], o[1]) : null);
    changed = true;
  }
  if (changed) tex.needsUpdate = true;
}
