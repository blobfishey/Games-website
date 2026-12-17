const PI = Math.PI;
const SNOW = 0xf4fbff;
const GOLD = 0xd9a441;
const CREAM = 0xf1e4c8;
const RED = 0xb8182b;
const GREEN = 0x1e6b37;

const WOODS = {
  cottage: { frame: 0x6b3f24, liner: 0xc0915a, shade: 0x6e4a2c, sash: 0x8a5732, casing: 0x5c351f, sill: 0x94623a, depth: 0.2 },
  study: { frame: 0x42211a, liner: 0x96603a, shade: 0x553222, sash: 0x66382a, casing: 0x4c261b, sill: 0x6e3c28, depth: 0.2 },
  cabin: { frame: 0x5a371f, liner: 0xae7c4a, shade: 0x664427, sash: 0x7a4c2c, casing: 0x6e452a, sill: 0x8a5c36, depth: 0.19 },
  outside: { frame: 0x3a2414, liner: 0x9a744a, shade: 0x52391f, sash: 0x4a2e1a, casing: 0x54341e, sill: 0x6a4428, depth: 0.14 },
};

const VERTEX = `
attribute vec2 aPane;
attribute vec2 aHalf;
attribute vec2 aAxis;
attribute vec4 aSeed;
varying vec2 vPane;
varying vec2 vHalf;
varying vec3 vEye;
varying vec4 vSeed;
#include <fog_pars_vertex>
void main() {
  vec4 world = modelMatrix * vec4(position, 1.0);
  vec3 right = normalize(mat3(modelMatrix) * vec3(aAxis.x, 0.0, aAxis.y));
  vec3 front = vec3(-right.z, 0.0, right.x);
  vec3 rel = cameraPosition - world.xyz;
  vPane = aPane;
  vHalf = aHalf;
  vSeed = aSeed;
  vEye = vec3(aPane.x + dot(rel, right), aPane.y + rel.y, dot(rel, front));
  vec4 mvPosition = viewMatrix * world;
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;

const FRAGMENT = `
uniform float uTime;
uniform sampler2D uHills;
uniform sampler2D uHamlet;
uniform sampler2D uPines;
uniform sampler2D uFrost;
uniform sampler2D uRoom;
varying vec2 vPane;
varying vec2 vHalf;
varying vec3 vEye;
varying vec4 vSeed;
#include <fog_pars_fragment>

float hash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}

float flakes(vec2 at, float size, float fall, float keep) {
  at.y += uTime * fall;
  at.x += sin(at.y * 1.3 + uTime * 0.5) * 0.16;
  vec2 cell = floor(at);
  if (hash(cell) < keep) return 0.0;
  vec2 off = vec2(hash(cell + 7.3), hash(cell + 3.1)) - 0.5;
  return 1.0 - smoothstep(size * 0.4, size, length(fract(at) - 0.5 - off * 0.6));
}

vec3 over(vec3 under, sampler2D tex, vec2 hit, float span, float low, float tall) {
  vec4 t = texture2D(tex, vec2(hit.x / span, (hit.y - low) / tall));
  return under * (1.0 - t.a) + t.rgb;
}

vec3 outdoors(vec2 p, vec2 slope, vec2 far, float zoom) {
  vec2 q = p * zoom;
  float up = clamp(slope.y * 1.15 - 0.04, 0.0, 1.0);
  vec3 col = mix(vec3(0.30, 0.47, 0.74), vec3(0.035, 0.065, 0.21), smoothstep(0.0, 0.85, up));
  vec2 star = far * 17.0 + vSeed.x * 3.7;
  float kind = hash(floor(star));
  if (kind > 0.87) {
    float twinkle = 0.72 + 0.28 * sin(uTime * (1.0 + kind * 3.0) + kind * 90.0);
    col += vec3(0.95, 0.96, 1.0) * (1.0 - smoothstep(0.04, 0.17, length(fract(star) - 0.5))) * twinkle * smoothstep(0.05, 0.22, slope.y);
  }
  if (vSeed.y > -5.0) {
    vec2 m = far - vSeed.yz;
    float r = length(m);
    col += vec3(0.42, 0.55, 0.85) * exp(-r * r * 90.0) * 0.55;
    float crater = max(1.0 - smoothstep(0.012, 0.018, length(m - vec2(-0.018, 0.012))), 1.0 - smoothstep(0.008, 0.013, length(m - vec2(0.016, -0.02))));
    vec3 face = vec3(1.0, 0.96, 0.82) - vec3(0.12, 0.12, 0.09) * crater;
    col = mix(col, face, 1.0 - smoothstep(0.056, 0.062, r));
  } else {
    float wave = far.y - 0.36 - sin(far.x * 5.0 + uTime * 0.13) * 0.07 - sin(far.x * 11.0 - uTime * 0.21) * 0.025;
    float glow = exp(-wave * wave * 160.0) + 0.45 * exp(-max(wave, 0.0) * 9.0) * step(0.0, wave);
    float rays = 0.65 + 0.35 * sin(far.x * 46.0 + sin(far.x * 13.0 + uTime * 0.4) * 3.0);
    col += mix(vec3(0.12, 0.85, 0.55), vec3(0.45, 0.35, 0.9), clamp(wave * 5.0, 0.0, 1.0)) * glow * rays * 0.42;
  }
  col = over(col, uHills, q + slope * 15.0 + vec2(vSeed.x * 2.3 + 4.0, 0.0), 36.0, -3.0, 9.0);
  col = mix(col, vec3(0.82, 0.89, 1.0), flakes((p + slope * 9.0) * 2.4, 0.085, 0.55, 0.45) * 0.5);
  col = over(col, uHamlet, q + slope * 5.0 + vec2(vSeed.x + 3.2, 0.0), 14.0, -3.0, 7.0);
  col = mix(col, vec3(0.9, 0.95, 1.0), flakes((p + slope * 2.8) * 3.1, 0.1, 0.8, 0.55) * 0.75);
  vec2 near = q + slope * 1.5;
  near.x = 3.9 + sin(vSeed.x * 2.1) * 0.45 + (fract(vSeed.x * 0.5) > 0.25 ? -near.x : near.x);
  col = over(col, uPines, near, 8.0, -2.5, 5.0);
  col = mix(col, vec3(1.0), flakes((p + slope * 0.45) * 3.4, 0.11, 0.95, 0.68) * 0.9);
  float drift = -vHalf.y + 0.085 + sin(p.x * 5.3 + vSeed.x * 5.0) * 0.026 + sin(p.x * 14.0 + vSeed.x) * 0.01;
  vec3 bank = mix(vec3(0.6, 0.71, 0.94), vec3(0.95, 0.98, 1.0), smoothstep(drift - 0.08, drift, p.y));
  return mix(col, bank, 1.0 - smoothstep(drift - 0.008, drift + 0.008, p.y));
}

vec3 indoors(vec2 p, vec2 slope) {
  vec3 col = texture2D(uRoom, vec2((p.x + slope.x * 2.2 + vSeed.x) / 5.0, (p.y + slope.y * 2.2 + 2.0) / 4.0)).rgb;
  vec2 t = p + slope * 1.1 - vec2(vSeed.y, 0.0);
  float tier = fract((t.y + 1.3) * 3.2);
  float wide = (0.36 - t.y) * 0.36 + (1.0 - tier) * 0.075 - 0.03;
  if (t.y < 0.36 && abs(t.x) < wide) {
    col = vec3(0.05, 0.19, 0.11) * (0.8 + tier * 0.5);
    vec2 cell = floor(t * 9.0);
    float k = hash(cell);
    if (k > 0.62) {
      vec3 bulb = k > 0.86 ? vec3(1.0, 0.3, 0.3) : k > 0.74 ? vec3(1.0, 0.85, 0.4) : vec3(0.45, 0.75, 1.0);
      col = mix(col, bulb, (1.0 - smoothstep(0.14, 0.3, length(fract(t * 9.0) - 0.5))) * (0.7 + 0.3 * sin(uTime * 2.0 + k * 50.0)));
    }
  }
  col = mix(col, vec3(1.0, 0.86, 0.45), 1.0 - smoothstep(0.035, 0.05, length(t - vec2(0.0, 0.37))));
  vec2 s = p + slope * 0.55;
  float wire = vHalf.y - 0.16 - abs(sin(s.x * 4.4)) * 0.09;
  col = mix(col, vec3(0.12, 0.09, 0.06), 1.0 - smoothstep(0.004, 0.009, abs(s.y - wire)));
  float n = floor(s.x * 6.0);
  vec2 b = s - vec2((n + 0.5) / 6.0, vHalf.y - 0.19 - abs(sin((n + 0.5) / 6.0 * 4.4)) * 0.09);
  float pick = fract(n * 0.33 + 0.1);
  vec3 lamp = pick > 0.66 ? vec3(1.0, 0.35, 0.3) : pick > 0.33 ? vec3(1.0, 0.92, 0.6) : vec3(0.5, 1.0, 0.65);
  col = mix(col, lamp, 1.0 - smoothstep(0.018, 0.03, length(b)));
  float side = vHalf.x - abs(p.x);
  float fold = 0.14 + sin(p.y * 2.2) * 0.02 + max(0.0, p.y - 0.1) * 0.22;
  if (side < fold) col = vec3(0.55, 0.09, 0.11) * (0.8 + 0.35 * sin(p.x * 70.0));
  return col;
}

void main() {
  vec2 p = vPane;
  float dist = max(vEye.z, 1.5);
  vec2 eye = vec2(vEye.x, mix(vEye.y, -0.5, 0.6));
  vec2 slope = (p - eye) / dist;
  float zoom = clamp(0.87 / vHalf.y, 1.0, 1.5);
  vec2 far = vec2(p.x - vEye.x * 0.8, p.y - eye.y) * zoom / clamp(vEye.z, 1.5, 3.4);
  vec3 col = vSeed.w > 0.5 ? indoors(p, slope) : outdoors(p, slope, far, zoom);
  vec4 frost = texture2D(uFrost, p / (vHalf * 2.0) + 0.5);
  col = col * (1.0 - frost.a * 0.82) + frost.rgb * 0.82;
  float sheen = p.x * 0.75 + p.y * 0.55 + vEye.x * 0.3;
  float band = smoothstep(0.2, 0.0, abs(sheen - 0.3)) + 0.6 * smoothstep(0.06, 0.0, abs(sheen - 0.66));
  col += vec3(0.55, 0.66, 0.9) * band * 0.075;
  vec2 glint = p - vec2(-vEye.x * 0.22 - vHalf.x * 0.42, -0.05 - (vEye.y + 0.7) * 0.2);
  col += vec3(1.0, 0.6, 0.28) * exp(-dot(glint, glint) * 45.0) * 0.11;
  float edge = min(vHalf.x - abs(p.x), vHalf.y - abs(p.y));
  col *= mix(0.55, 1.0, smoothstep(0.0, 0.14, edge));
  col *= 1.0 - 0.2 * smoothstep(vHalf.y - 0.34, vHalf.y, p.y);
  gl_FragColor = vec4(col, 1.0);
  #include <fog_fragment>
}`;

function seeded(start) {
  let seed = start;
  return () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
}

function metres(g, w, h, span, low, tall) {
  g.setTransform(w / span, 0, 0, -h / tall, 0, h + (low * h) / tall);
}

function disc(g, x, y, r, color) {
  g.fillStyle = color;
  g.beginPath(); g.arc(x, y, r, 0, PI * 2); g.fill();
}

function shape(g, color, points) {
  g.fillStyle = color;
  g.beginPath(); g.moveTo(points[0][0], points[0][1]);
  for (const [x, y] of points.slice(1)) g.lineTo(x, y);
  g.closePath(); g.fill();
}

function glowAt(g, x, y, r, inner, outer) {
  const fade = g.createRadialGradient(x, y, 0, x, y, r);
  fade.addColorStop(0, inner); fade.addColorStop(1, outer);
  g.fillStyle = fade;
  g.fillRect(x - r, y - r, r * 2, r * 2);
}

function pine(g, x, base, tall, wide, dark, snow) {
  g.fillStyle = '#20130f';
  g.fillRect(x - wide * 0.06, base, wide * 0.12, tall * 0.24);
  for (let i = 0; i < 5; i++) {
    const k = i / 5;
    const y = base + tall * (0.13 + k * 0.72);
    const half = wide * 0.5 * (1 - k * 0.72);
    const rise = tall * (0.3 - k * 0.07);
    g.fillStyle = dark;
    g.beginPath(); g.moveTo(x, y + rise);
    g.quadraticCurveTo(x - half * 0.32, y + rise * 0.28, x - half, y);
    g.quadraticCurveTo(x - half * 0.65, y + tall * 0.04, x - half * 0.46, y - tall * 0.014);
    g.quadraticCurveTo(x - half * 0.22, y + tall * 0.045, x, y - tall * 0.02);
    g.quadraticCurveTo(x + half * 0.22, y + tall * 0.045, x + half * 0.46, y - tall * 0.014);
    g.quadraticCurveTo(x + half * 0.65, y + tall * 0.04, x + half, y);
    g.quadraticCurveTo(x + half * 0.32, y + rise * 0.28, x, y + rise);
    g.fill();
    g.fillStyle = snow;
    g.beginPath(); g.moveTo(x, y + rise);
    g.quadraticCurveTo(x - half * 0.3, y + rise * 0.36, x - half * 0.86, y + tall * 0.022);
    g.quadraticCurveTo(x - half * 0.45, y + rise * 0.3, x - half * 0.3, y + rise * 0.34);
    g.quadraticCurveTo(x - half * 0.1, y + rise * 0.22, x + half * 0.06, y + rise * 0.42);
    g.quadraticCurveTo(x + half * 0.2, y + rise * 0.3, x + half * 0.34, y + rise * 0.32);
    g.quadraticCurveTo(x + half * 0.2, y + rise * 0.6, x, y + rise);
    g.fill();
  }
}

function drawHills(g, w, h) {
  const span = 36;
  const low = -3;
  metres(g, w, h, span, low, 9);
  const rnd = seeded(11);
  const wave = (x, n, phase) => Math.sin((x / span) * PI * 2 * n + phase);
  const ridge = (color, height) => {
    g.fillStyle = color; g.beginPath(); g.moveTo(0, low);
    for (let i = 0; i <= 360; i++) g.lineTo((i / 360) * span, height((i / 360) * span));
    g.lineTo(span, low); g.fill();
  };
  const tops = (x) => 1.5 + Math.abs(wave(x, 4, 0.7)) * 1.35 + wave(x, 9, 2) * 0.42 + Math.abs(wave(x, 17, 1)) * 0.22;
  ridge('#35508a', tops);
  g.save();
  g.beginPath(); g.moveTo(0, low);
  for (let i = 0; i <= 360; i++) g.lineTo((i / 360) * span, tops((i / 360) * span));
  g.lineTo(span, low); g.clip();
  g.fillStyle = '#a9c0ee';
  g.beginPath(); g.moveTo(0, 9);
  for (let i = 0; i <= 360; i++) {
    const x = (i / 360) * span;
    g.lineTo(x, Math.max(2.2, tops(x) - 0.55 - Math.abs(wave(x, 41, 3)) * 0.35));
  }
  g.lineTo(span, 9); g.fill();
  g.restore();
  const near = (x) => 0.45 + wave(x, 3, 2.4) * 0.45 + wave(x, 7, 5) * 0.2;
  ridge('#6884bd', near);
  for (let i = 0; i < 150; i++) {
    const x = rnd() * span;
    const y = near(x) - 0.12 - rnd() * 0.5;
    const s = 0.22 + rnd() * 0.3;
    shape(g, '#2c4573', [[x - s * 0.34, y], [x, y + s], [x + s * 0.34, y]]);
  }
  ridge('#8ba6da', (x) => -0.45 + wave(x, 5, 1) * 0.2);
  for (let i = 0; i < 26; i++) disc(g, rnd() * span, -0.5 + rnd() * 0.5, 0.055, '#ffd27a');
}

function cabin(g, x, base, k, wall, roofBase) {
  const w = 1.7 * k;
  const tall = 0.95 * k;
  g.fillStyle = wall;
  g.fillRect(x - w / 2, base, w, tall);
  g.strokeStyle = 'rgba(30,14,8,0.6)'; g.lineWidth = 0.025;
  for (let y = base + 0.16 * k; y < base + tall; y += 0.16 * k) { g.beginPath(); g.moveTo(x - w / 2, y); g.lineTo(x + w / 2, y); g.stroke(); }
  g.fillStyle = '#4a2b20';
  g.fillRect(x + w * 0.2, base + tall + 0.12 * k, 0.2 * k, 0.55 * k);
  g.fillStyle = '#eef5ff';
  g.fillRect(x + w * 0.19, base + tall + 0.64 * k, 0.24 * k, 0.08 * k);
  shape(g, roofBase, [[x - w * 0.62, base + tall - 0.04], [x, base + tall + 0.72 * k], [x + w * 0.62, base + tall - 0.04]]);
  shape(g, '#eef5ff', [[x - w * 0.62, base + tall + 0.04], [x, base + tall + 0.8 * k], [x + w * 0.62, base + tall + 0.04], [x + w * 0.45, base + tall + 0.1], [x, base + tall + 0.6 * k], [x - w * 0.45, base + tall + 0.1]]);
  shape(g, '#cddcf6', [[x - w * 0.45, base + tall + 0.1], [x, base + tall + 0.6 * k], [x + w * 0.45, base + tall + 0.1]]);
  disc(g, x, base + tall + 0.3 * k, 0.1 * k, '#ffd27a');
  for (let i = 0; i < 5; i++) disc(g, x + w * 0.25 + i * 0.06 + Math.sin(i * 2) * 0.06, base + tall + (0.82 + i * 0.17) * k, (0.06 + i * 0.022) * k, `rgba(200,214,240,${0.5 - i * 0.08})`);
  for (const dx of [-0.52, 0.52]) {
    const wx = x + dx * k;
    const wy = base + 0.3 * k;
    glowAt(g, wx, wy + 0.17 * k, 0.55 * k, 'rgba(255,184,80,0.55)', 'rgba(255,184,80,0)');
    g.fillStyle = '#3a2014';
    g.fillRect(wx - 0.21 * k, wy - 0.03 * k, 0.42 * k, 0.42 * k);
    g.fillStyle = '#ffcb5e';
    g.fillRect(wx - 0.17 * k, wy + 0.01 * k, 0.34 * k, 0.34 * k);
    g.fillStyle = '#7a4418';
    g.fillRect(wx - 0.015 * k, wy + 0.01 * k, 0.03 * k, 0.34 * k);
    g.fillRect(wx - 0.17 * k, wy + 0.165 * k, 0.34 * k, 0.03 * k);
    g.fillStyle = '#eef5ff';
    g.fillRect(wx - 0.24 * k, wy - 0.07 * k, 0.48 * k, 0.07 * k);
    glowAt(g, wx, base - 0.2 * k, 0.6 * k, 'rgba(255,196,110,0.5)', 'rgba(255,196,110,0)');
  }
  g.fillStyle = '#3a2014';
  g.fillRect(x - 0.17 * k, base, 0.34 * k, 0.6 * k);
  disc(g, x, base + 0.46 * k, 0.09 * k, '#2c6b42');
  disc(g, x, base + 0.46 * k, 0.045 * k, '#3a2014');
}

function drawHamlet(g, w, h) {
  const span = 14;
  const low = -3;
  metres(g, w, h, span, low, 7);
  const ground = (x) => -0.78 + Math.sin((x / span) * PI * 6) * 0.11 + Math.sin((x / span) * PI * 14 + 1) * 0.04;
  for (const [x, tall] of [[0.7, 1.7], [1.4, 1.15], [5.0, 1.35], [5.7, 2.0], [6.4, 1.2], [8.3, 1.55], [11.9, 1.9], [12.6, 1.3], [13.4, 1.65]]) pine(g, x, ground(x) - 0.1, tall, tall * 0.62, '#17364a', '#a8c2ec');
  const snow = g.createLinearGradient(0, -0.6, 0, -2.4);
  snow.addColorStop(0, '#cadcfb'); snow.addColorStop(1, '#7d99d0');
  g.fillStyle = snow;
  g.beginPath(); g.moveTo(0, low);
  for (let i = 0; i <= 140; i++) g.lineTo((i / 140) * span, ground((i / 140) * span));
  g.lineTo(span, low); g.fill();
  cabin(g, 3.2, ground(3.2) - 0.1, 1.15, '#6b3f2a', '#4a2418');
  cabin(g, 10.1, ground(10.1) - 0.05, 0.85, '#57433c', '#2f2a3c');
  for (let x = 6.9; x < 8.9; x += 0.34) {
    g.fillStyle = '#4a3226'; g.fillRect(x, ground(x) - 0.14, 0.07, 0.34);
    disc(g, x + 0.035, ground(x) + 0.21, 0.055, '#eef5ff');
  }
  g.strokeStyle = '#4a3226'; g.lineWidth = 0.035;
  g.beginPath(); g.moveTo(6.9, ground(6.9) + 0.08); g.lineTo(8.6, ground(8.6) + 0.08); g.stroke();
  const sx = 4.75;
  const sy = ground(sx) - 0.12;
  disc(g, sx, sy + 0.17, 0.2, '#eef5ff'); disc(g, sx, sy + 0.45, 0.14, '#eef5ff'); disc(g, sx, sy + 0.66, 0.1, '#eef5ff');
  g.fillStyle = '#b8182b'; g.fillRect(sx - 0.11, sy + 0.54, 0.22, 0.05); g.fillRect(sx + 0.04, sy + 0.4, 0.05, 0.16);
  g.fillStyle = '#20202a'; g.fillRect(sx - 0.1, sy + 0.73, 0.2, 0.025); g.fillRect(sx - 0.06, sy + 0.75, 0.12, 0.12);
  for (const x of [1.95, 9.05, 12.1]) pine(g, x, ground(x) - 0.3, 0.75, 0.48, '#122c3e', '#c4d8f8');
}

function drawPines(g, w, h) {
  const span = 8;
  const low = -2.5;
  metres(g, w, h, span, low, 5);
  pine(g, 1.75, -1.7, 3.35, 1.5, '#0a2230', '#dcebff');
  pine(g, 0.7, -1.6, 2.1, 1.0, '#0d2a38', '#c6dbfa');
  pine(g, 5.75, -1.65, 2.75, 1.3, '#0a2230', '#dcebff');
  pine(g, 6.65, -1.55, 1.7, 0.85, '#0d2a38', '#c6dbfa');
  pine(g, 3.05, -1.75, 1.05, 0.6, '#0d2a38', '#dcebff');
  const bank = (x) => -1.32 + Math.sin((x / span) * PI * 8) * 0.09 + Math.sin((x / span) * PI * 18 + 2) * 0.035;
  const snow = g.createLinearGradient(0, -1.2, 0, -2.1);
  snow.addColorStop(0, '#e6f0ff'); snow.addColorStop(1, '#8ea8dc');
  g.fillStyle = snow;
  g.beginPath(); g.moveTo(0, low);
  for (let i = 0; i <= 160; i++) g.lineTo((i / 160) * span, bank((i / 160) * span));
  g.lineTo(span, low); g.fill();
}

function drawFrost(g, w, h) {
  const rnd = seeded(7);
  for (const [cx, cy, big] of [[0, 0, 96], [w, 0, 74], [0, h, 124], [w, h, 138]]) {
    glowAt(g, cx, cy, big, 'rgba(232,244,255,0.85)', 'rgba(215,235,255,0)');
    for (let i = 0; i < 18; i++) {
      let x = cx; let y = cy;
      let a = Math.atan2(h / 2 - cy, w / 2 - cx) + (rnd() - 0.5) * 2;
      g.strokeStyle = `rgba(245,251,255,${0.2 + rnd() * 0.35})`; g.lineWidth = 0.6 + rnd();
      g.beginPath(); g.moveTo(x, y);
      for (let k = 0; k < 5; k++) {
        a += (rnd() - 0.5) * 0.7;
        const nx = x + Math.cos(a) * big / 8; const ny = y + Math.sin(a) * big / 8;
        g.lineTo(nx, ny);
        g.lineTo(nx + Math.cos(a + 1) * 5, ny + Math.sin(a + 1) * 5); g.moveTo(nx, ny);
        x = nx; y = ny;
      }
      g.stroke();
    }
  }
}

function drawRoom(g, w, h) {
  const span = 5;
  const low = -2;
  metres(g, w, h, span, low, 4);
  g.fillStyle = '#a5602c'; g.fillRect(0, low, span, 4);
  for (let x = 0; x < span; x += 0.25) { g.fillStyle = 'rgba(60,28,10,0.45)'; g.fillRect(x, low, 0.02, 4); }
  glowAt(g, 1.2, -0.3, 1.9, 'rgba(255,205,110,0.75)', 'rgba(255,205,110,0)');
  glowAt(g, 3.8, 0.4, 1.4, 'rgba(255,190,90,0.6)', 'rgba(255,190,90,0)');
  g.fillStyle = '#8a7468'; g.fillRect(0.6, -1.4, 1.2, 1.35);
  g.fillStyle = '#4a2a18'; g.fillRect(0.5, -0.08, 1.4, 0.11);
  g.fillStyle = '#1c0f0a'; g.fillRect(0.85, -1.35, 0.7, 0.85);
  glowAt(g, 1.2, -1.1, 0.55, 'rgba(255,170,50,1)', 'rgba(255,90,20,0)');
  shape(g, '#ffd04a', [[1.02, -1.3], [1.12, -0.85], [1.2, -1.05], [1.3, -0.75], [1.4, -1.3]]);
  for (const [x, color] of [[0.72, '#b8182b'], [1.68, '#1e6b37']]) {
    g.fillStyle = color; g.fillRect(x - 0.07, -0.42, 0.14, 0.32); g.fillRect(x - 0.07, -0.48, 0.21, 0.12);
    g.fillStyle = '#fff6e6'; g.fillRect(x - 0.08, -0.14, 0.16, 0.07);
  }
  g.fillStyle = '#4a2a18'; g.fillRect(0.9, 0.28, 0.6, 0.5);
  g.fillStyle = '#3f6fb0'; g.fillRect(0.96, 0.34, 0.48, 0.38);
  shape(g, '#f4fbff', [[0.96, 0.34], [1.14, 0.58], [1.32, 0.34]]);
  const rnd = seeded(29);
  for (const y of [-0.9, -0.35, 0.2]) {
    g.fillStyle = '#4a2a18'; g.fillRect(3.3, y - 0.05, 1.3, 0.06);
    for (let x = 3.36; x < 4.5; x += 0.11) {
      g.fillStyle = ['#b8182b', '#1e6b37', '#2b4a7a', '#d9a441', '#f1e4c8'][Math.floor(rnd() * 5)];
      g.fillRect(x, y + 0.01, 0.085, 0.22 + rnd() * 0.14);
    }
  }
  disc(g, 2.55, 0.35, 0.22, '#d9a441'); disc(g, 2.55, 0.35, 0.18, '#f7ecd2');
  g.fillStyle = '#3a2416'; g.fillRect(2.54, 0.35, 0.02, 0.13); g.fillRect(2.55, 0.34, 0.09, 0.02);
  for (let i = 0; i <= 50; i++) {
    const x = (i / 50) * span;
    const y = 1.2 - Math.abs(Math.sin((i / 50) * PI * 5)) * 0.16;
    disc(g, x, y, 0.07, i % 2 ? '#1e6b37' : '#2a8447');
    if (i % 5 === 2) disc(g, x, y - 0.06, 0.035, ['#ff5a50', '#ffd36b', '#6bb8ff'][i % 3]);
  }
}

const shared = new WeakMap();

function glassFor(T, stage) {
  if (shared.has(stage)) return shared.get(stage);
  const paint = (w, h, draw, repeat) => {
    const canvas = document.createElement('canvas');
    canvas.width = w; canvas.height = h;
    draw(canvas.getContext('2d'), w, h);
    const tex = new T.CanvasTexture(canvas);
    tex.premultiplyAlpha = true;
    tex.anisotropy = 4;
    if (repeat) tex.wrapS = T.RepeatWrapping;
    return tex;
  };
  const uniforms = {
    ...T.UniformsUtils.clone(T.UniformsLib.fog),
    uTime: { value: 0 },
    uHills: { value: paint(1024, 256, drawHills, true) },
    uHamlet: { value: paint(1024, 512, drawHamlet, true) },
    uPines: { value: paint(1024, 512, drawPines, true) },
    uFrost: { value: paint(256, 256, drawFrost, false) },
    uRoom: { value: paint(512, 384, drawRoom, true) },
  };
  const material = new T.ShaderMaterial({ uniforms, vertexShader: VERTEX, fragmentShader: FRAGMENT, fog: true });
  stage.onDispose(stage.engine.onUpdate((_dt, time) => { uniforms.uTime.value = time % 600; }));
  stage.onDispose(() => { for (const u of Object.values(uniforms)) if (u.value?.isTexture) u.value.dispose(); });
  shared.set(stage, material);
  return material;
}

function joiner(ctx, win) {
  const { batch } = ctx;
  const { x, y, z, ry } = win;
  const rx = Math.cos(ry); const rz = -Math.sin(ry);
  const at = (u, v, o) => [x + rx * u - rz * o, y + v, z + rz * u + rx * o];
  return {
    at,
    ry,
    box: (w, h, d, color, u, v, o, extra) => batch.box(w, h, d, color, ...at(u, v, o), { ry, ...extra }),
    cyl: (top, bottom, h, color, u, v, o, extra) => batch.cyl(top, bottom, h, color, ...at(u, v, o), { ry, ...extra }),
    cone: (r, h, color, u, v, o, extra) => batch.cone(r, h, color, ...at(u, v, o), { ry, ...extra }),
    ball: (r, color, u, v, o, extra) => batch.ball(r, color, ...at(u, v, o), { ry, ...extra }),
    torus: (r, tube, color, u, v, o, extra) => batch.torus(r, tube, color, ...at(u, v, o), { ry, ...extra }),
    add: (geo, color) => batch.add(geo, color, x, y, z, { ry }),
  };
}

function reveal(k, win) {
  const { w, h, style, bars } = win;
  const wood = WOODS[style];
  const hw = w / 2; const hh = h / 2; const d = wood.depth;
  const inner = d - 0.035;
  for (const s of [-1, 1]) {
    k.box(0.1, h + 0.1, d, wood.frame, s * (hw + 0.05), 0, d / 2);
    k.box(0.016, h, inner, wood.liner, s * (hw - 0.007), 0, 0.03 + inner / 2);
    k.box(0.05, h - 0.02, 0.035, wood.sash, s * (hw - 0.038), 0, 0.05);
    k.box(w - 0.03, 0.05, 0.035, wood.sash, 0, s * (hh - 0.037), 0.05);
  }
  k.box(w + 0.2, 0.1, d, wood.frame, 0, hh + 0.05, d / 2);
  k.box(w - 0.02, 0.016, inner, wood.shade, 0, hh - 0.007, 0.03 + inner / 2);

  if (bars === 'six') {
    for (const s of [-1, 1]) k.box(0.036, h - 0.06, 0.03, wood.sash, s * w / 6, 0, 0.055);
    k.box(w - 0.06, 0.036, 0.03, wood.sash, 0, 0.03, 0.058);
  } else if (bars === 'casement') {
    k.box(0.085, h - 0.02, 0.045, wood.sash, 0, 0, 0.055);
    for (const s of [-1, 1]) {
      k.box(hw - 0.09, 0.034, 0.03, wood.sash, s * hw / 2, h * 0.2, 0.056);
      k.ball(0.017, GOLD, s * 0.028, -0.06, 0.09, { seg: 6, rings: 4 });
    }
  } else {
    k.box(0.048, h - 0.06, 0.03, wood.sash, 0, 0, 0.055);
    k.box(w - 0.06, 0.048, 0.03, wood.sash, 0, h * 0.14, 0.058);
  }

  const lip = d + 0.07;
  k.box(w + 0.24, 0.07, lip, wood.sill, 0, -hh - 0.035, lip / 2);
  if (style !== 'outside') k.cyl(0.035, 0.035, w + 0.24, wood.sill, 0, -hh - 0.035, lip, { rz: PI / 2, seg: 6, open: true });
  k.box(w + 0.1, 0.09, 0.035, wood.casing, 0, -hh - 0.115, 0.035);
  const drifts = [[-hw + 0.11, 0.09], [hw - 0.13, 0.095], [-hw + 0.25, 0.058], [hw - 0.29, 0.055]];
  for (const [u, r] of style === 'cottage' || style === 'study' ? drifts : drifts.slice(0, 2)) k.ball(r, SNOW, u, -hh, 0.085, { sy: 0.3, seg: 6, rings: 3 });
}

function casing(k, win) {
  const { w, h, style } = win;
  const wood = WOODS[style];
  const hw = w / 2; const hh = h / 2; const o = wood.depth + 0.012;
  for (const s of [-1, 1]) {
    k.box(0.1, h + 0.04, 0.03, wood.casing, s * (hw + 0.1), -0.01, o);
    k.box(0.026, h + 0.04, 0.02, wood.liner, s * (hw + 0.068), -0.01, o + 0.016);
    k.box(0.14, 0.14, 0.05, wood.casing, s * (hw + 0.1), hh + 0.075, o + 0.008);
    k.ball(0.028, GOLD, s * (hw + 0.1), hh + 0.075, o + 0.033, { seg: 6, rings: 3, sz: 0.4 });
  }
  k.box(w + 0.06, 0.12, 0.035, wood.casing, 0, hh + 0.075, o);
  k.box(w + 0.06, 0.022, 0.02, wood.liner, 0, hh + 0.035, o + 0.018);
  k.box(w + 0.44, 0.042, 0.085, wood.sill, 0, hh + 0.165, o - 0.002);
}

function logs(k, win) {
  const { w, h, shutter } = win;
  const wood = WOODS.cabin;
  const hw = w / 2; const hh = h / 2; const d = wood.depth;
  for (const s of [-1, 1]) {
    k.cyl(0.066, 0.072, h + 0.22, wood.casing, s * (hw + 0.086), 0.02, d, { seg: 8 });
    k.ball(0.066, wood.liner, s * (hw + 0.086), hh + 0.13, d, { sy: 0.35, seg: 8, rings: 4 });
    const u = s * (hw + 0.36);
    k.box(0.36, h, 0.035, shutter, u, 0, 0.036);
    for (const dv of [-hh + 0.18, hh - 0.18]) k.box(0.36, 0.07, 0.02, wood.liner, u, dv, 0.062);
    for (const du of [-0.09, 0.09]) k.box(0.012, h, 0.006, 0x2a1810, u + du, 0, 0.055);
    k.cone(0.09, 0.14, CREAM, u, 0.04, 0.058, { seg: 3, sz: 0.12 });
    k.cone(0.07, 0.11, CREAM, u, 0.13, 0.058, { seg: 3, sz: 0.12 });
    for (const dv of [-hh + 0.18, hh - 0.18]) k.box(0.09, 0.025, 0.012, 0x30343a, s * (hw + 0.21), dv, 0.074);
  }
  k.cyl(0.076, 0.076, w + 0.52, wood.frame, 0, hh + 0.12, d, { rz: PI / 2, seg: 8 });
  for (const s of [-1, 1]) k.cyl(0.05, 0.05, 0.012, wood.liner, s * (hw + 0.266), hh + 0.12, d, { rz: PI / 2, seg: 8 });
}

function curtain(k, win, side) {
  const { w, h, cloth } = win;
  const hw = w / 2; const hh = h / 2;
  const top = hh + 0.21;
  const tie = -hh * 0.2;
  const foot = -hh - 0.3;
  const outer = hw + 0.27;
  const rows = [[top, 0.42], [hh * 0.62, 0.36], [hh * 0.2, 0.25], [tie + 0.14, 0.17], [tie, 0.135], [tie - 0.16, 0.17], [-hh, 0.19], [foot, 0.22]];
  const cols = 16;
  const tint = [cloth[0], cloth[1], cloth[2], cloth[1]];
  const fold = (i) => Math.sin((i / cols) * PI * 8);
  for (let i = 0; i < cols; i++) {
    const at = [];
    const index = [];
    rows.forEach(([v, wide], j) => {
      const deep = j === 4 ? 0.012 : 0.028;
      for (const n of [i, i + 1]) {
        const u = side < 0 ? -outer + (n / cols) * wide : outer - (1 - n / cols) * wide;
        at.push(u, v, 0.286 + fold(n) * deep);
      }
      if (j) {
        const a = (j - 1) * 2;
        index.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
      }
    });
    const geo = new win.T.BufferGeometry();
    geo.setAttribute('position', new win.T.Float32BufferAttribute(at, 3));
    geo.setIndex(index);
    geo.computeVertexNormals();
    const height = Math.round((fold(i + 0.5) + 1) * 1.49);
    k.add(geo, tint[height]);
  }
  k.box(0.165, 0.055, 0.075, GOLD, side * (outer - 0.068), tie, 0.282);
  k.ball(0.025, GOLD, side * (outer - 0.05), tie - 0.085, 0.318, { seg: 6, rings: 4 });
  k.cyl(0.008, 0.022, 0.07, GOLD, side * (outer - 0.05), tie - 0.13, 0.318, { seg: 6 });
}

function rod(k, win) {
  const { w, h } = win;
  const v = h / 2 + 0.235;
  k.cyl(0.022, 0.022, w + 0.66, GOLD, 0, v, 0.286, { rz: PI / 2, seg: 8 });
  for (const s of [-1, 1]) {
    k.ball(0.046, GOLD, s * (w / 2 + 0.34), v, 0.286, { seg: 8, rings: 6 });
    k.box(0.03, 0.03, 0.29, GOLD, s * (w / 2 + 0.3), v - 0.01, 0.145);
  }
}

const SILL = {
  candle(k, u, v, o, ctx) {
    k.cyl(0.062, 0.072, 0.022, GOLD, u, v + 0.011, o, { seg: 10 });
    k.cyl(0.026, 0.026, 0.14, CREAM, u, v + 0.092, o, { seg: 8 });
    k.ball(0.024, 0xffd36b, u, v + 0.196, o, { sy: 1.8, lit: false, seg: 8, rings: 6 });
    ctx.halo(...k.at(u, v + 0.2, o + 0.02), '#ffc070', 0.34);
  },
  pine(k, u, v, o) {
    k.cyl(0.056, 0.042, 0.09, 0xa0522d, u, v + 0.045, o, { seg: 10 });
    k.cone(0.085, 0.16, GREEN, u, v + 0.165, o, { seg: 9 });
    k.cone(0.062, 0.13, 0x2a8447, u, v + 0.24, o, { seg: 9 });
    k.ball(0.022, 0xffd257, u, v + 0.315, o, { lit: false, seg: 6, rings: 4 });
  },
  mug(k, u, v, o) {
    k.cyl(0.05, 0.044, 0.11, RED, u, v + 0.055, o, { seg: 10 });
    k.torus(0.03, 0.009, RED, u + 0.058, v + 0.058, o, { seg: 10 });
    k.ball(0.028, SNOW, u - 0.008, v + 0.11, o, { sy: 0.55, seg: 6, rings: 4 });
    k.ball(0.022, SNOW, u + 0.018, v + 0.114, o + 0.008, { sy: 0.55, seg: 6, rings: 4 });
  },
  soldier(k, u, v, o) {
    for (const s of [-1, 1]) k.box(0.028, 0.09, 0.035, 0x1c2a4a, u + s * 0.022, v + 0.045, o);
    k.box(0.085, 0.1, 0.055, RED, u, v + 0.14, o);
    k.box(0.09, 0.015, 0.058, GOLD, u, v + 0.105, o);
    for (const s of [-1, 1]) k.box(0.022, 0.085, 0.03, RED, u + s * 0.054, v + 0.14, o);
    k.ball(0.035, 0xf2c39a, u, v + 0.22, o, { seg: 8, rings: 6 });
    k.box(0.04, 0.012, 0.012, 0x2a1a10, u, v + 0.208, o + 0.034);
    k.cyl(0.036, 0.036, 0.075, 0x1a1a22, u, v + 0.285, o, { seg: 8 });
    k.ball(0.012, GOLD, u, v + 0.285, o + 0.037, { seg: 6, rings: 4 });
  },
  bird(k, u, v, o) {
    k.ball(0.052, 0xd0222f, u, v + 0.062, o, { sx: 1.15, sy: 0.9, seg: 8, rings: 6 });
    k.ball(0.034, 0xd0222f, u + 0.042, v + 0.118, o, { seg: 8, rings: 6 });
    k.cone(0.016, 0.04, 0xf2a93b, u + 0.082, v + 0.114, o, { rz: -PI / 2, seg: 6 });
    k.cone(0.02, 0.045, 0xb01a26, u + 0.038, v + 0.162, o, { rz: -0.4, seg: 6 });
    k.box(0.075, 0.018, 0.035, 0xa8141f, u - 0.078, v + 0.082, o, { rz: -0.45 });
    k.ball(0.006, 0x14141a, u + 0.056, v + 0.128, o + 0.029, { seg: 5, rings: 3 });
  },
  books(k, u, v, o) {
    [[0.22, 0x1e6b37, 0], [0.19, 0xb8182b, 0.14], [0.16, 0x2b4a7a, -0.1]].forEach(([wide, color, turn], i) => {
      k.box(wide, 0.045, 0.12, color, u, v + 0.024 + i * 0.047, o, { ry: k.ry + turn });
      k.box(wide - 0.02, 0.028, 0.008, CREAM, u, v + 0.024 + i * 0.047, o + 0.062, { ry: k.ry + turn });
    });
  },
  canes(k, u, v, o) {
    k.cyl(0.052, 0.052, 0.11, 0x9fc8e8, u, v + 0.055, o, { seg: 10 });
    k.torus(0.053, 0.008, GOLD, u, v + 0.11, o, { rx: PI / 2, seg: 12 });
    for (const [du, lean, turn] of [[-0.02, 0.22, PI], [0.012, -0.06, 0], [0.03, -0.3, 0]]) {
      const x = u + du - lean * 0.09;
      k.cyl(0.01, 0.01, 0.13, du > 0.02 ? GREEN : RED, x, v + 0.17, o, { rz: lean, seg: 6 });
      k.torus(0.028, 0.01, SNOW, x - lean * 0.066 + (turn ? -0.028 : 0.028), v + 0.234, o, { arc: PI, seg: 7, tubeSeg: 4, rz: lean });
    }
  },
  globe(k, u, v, o) {
    k.cyl(0.07, 0.082, 0.03, 0x4a2618, u, v + 0.015, o, { seg: 12 });
    k.cyl(0.012, 0.012, 0.06, GOLD, u, v + 0.06, o, { seg: 6 });
    k.ball(0.092, 0x3a7bd5, u, v + 0.18, o, { seg: 10, rings: 7 });
    for (const [du, dv, dn, r] of [[-0.03, 0.025, 0.062, 0.042], [0.045, -0.02, 0.055, 0.035], [0.01, -0.05, 0.062, 0.028]]) k.ball(r, 0x3fa862, u + du, v + 0.18 + dv, o + dn, { seg: 5, rings: 3, sz: 0.6 });
    k.torus(0.108, 0.008, GOLD, u, v + 0.18, o, { rz: 0.4, seg: 14, tubeSeg: 4 });
  },
};

export function buildWindows(ctx, list) {
  const { T, stage, room } = ctx;
  const at = [];
  const pane = [];
  const half = [];
  const axis = [];
  const seed = [];
  const index = [];
  list.forEach((spec, n) => {
    const win = { ...spec, T };
    const k = joiner(ctx, win);
    const hw = win.w / 2; const hh = win.h / 2;
    reveal(k, win);
    if (win.style === 'cabin') logs(k, win);
    else if (win.style === 'outside') {
      k.box(win.w + 0.24, win.h + 0.2, 0.14, WOODS.outside.frame, 0, 0, -0.07);
      for (const s of [-1, 1]) k.box(0.06, win.h + 0.1, 0.03, WOODS.outside.casing, s * (hw + 0.09), 0, WOODS.outside.depth + 0.01);
      k.box(win.w + 0.34, 0.09, 0.1, WOODS.outside.casing, 0, hh + 0.12, WOODS.outside.depth - 0.01);
      k.box(win.w + 0.36, 0.045, 0.14, SNOW, 0, hh + 0.185, WOODS.outside.depth - 0.01);
      for (let i = 0; i < 4; i++) k.ball(0.1, SNOW, -hw + (i + 0.5) * (win.w / 4), hh + 0.2, WOODS.outside.depth, { sy: 0.32, seg: 6, rings: 3 });
      for (const [u, len] of [[-hw, 0.14], [-hw + 0.16, 0.08], [hw - 0.1, 0.18]]) k.cone(0.022, len, 0xd8efff, u, -hh - 0.07 - len / 2, WOODS.outside.depth + 0.075, { rx: PI, seg: 5 });
    } else casing(k, win);
    if (win.cloth) {
      rod(k, win);
      for (const side of [-1, 1]) curtain(k, win, side);
    }
    for (const [name, u] of win.things || []) SILL[name](k, u, -hh, WOODS[win.style].depth - 0.015, ctx);

    for (const [u, v] of [[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]]) {
      at.push(...k.at(u, v, 0.03));
      pane.push(u, v);
      half.push(hw, hh);
      axis.push(Math.cos(win.ry), -Math.sin(win.ry));
      seed.push(...win.view, win.style === 'outside' ? 1 : 0);
    }
    const b = n * 4;
    index.push(b, b + 1, b + 2, b, b + 2, b + 3);
  });
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.Float32BufferAttribute(at, 3));
  geo.setAttribute('aPane', new T.Float32BufferAttribute(pane, 2));
  geo.setAttribute('aHalf', new T.Float32BufferAttribute(half, 2));
  geo.setAttribute('aAxis', new T.Float32BufferAttribute(axis, 2));
  geo.setAttribute('aSeed', new T.Float32BufferAttribute(seed, 4));
  geo.setIndex(index);
  const mesh = new T.Mesh(geo, glassFor(T, stage));
  mesh.matrixAutoUpdate = false;
  room.group.add(mesh);
  return mesh;
}
