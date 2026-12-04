// Run from Verity — the nuke going off, as everyone sees it (wherever they are).
//
// A white flash that fades; a fireball swelling out of him, white-hot, then orange, then dark; a shockwave racing out
// across the floor (a glowing ring, and a shimmering wall of it) and throwing the walls it reaches to pieces; behind it,
// fire where the walls stood (flames, embers spiralling up, smoke rolling along the ceiling); the ground scorched; the
// camera shaking hard when the wave gets to you. School-safe: fire and smoke, nothing worse. In 🌈 Fun mode (setFun:
// the same shaders, a uniform) it's a giant firework: a rainbow bubble, rainbow ribbons and glitter where the fire
// would be, soft pastel clouds for the smoke, and no shaking (fun.js).
//
// It's all built when the level is (the game compiles its shaders up front, with the vault's insides: see client.js),
// and nothing here adds or removes a light (that would make every lit material recompile: a big hitch). The glow is
// the game's own flash light, made to reach across the blast for a while.

import * as M from './engine/maze.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const ease = (x) => 1 - (1 - x) ** 3;
const WAVE = 1.15; // the shockwave goes this far past the blast (× its radius), in WAVE_S seconds
const WAVE_S = 1.5;
const FLAMES = 1400; const EMBERS = 700; const SMOKE = 260; // (most of each there can be)

// a camera-facing quad per instance (no point-size limits): its centre, how big, and how it moves are in the shaders
const BILLBOARD = `
  attribute vec4 aBase; // x, y, z, seed
  attribute vec4 aInfo; // when the wave gets there (s), size, how long it burns (s), spare
  uniform float uTime; // (seconds since it went off)
  varying vec2 vUv; varying float vA; varying float vH; varying float vSeed;
  vec4 board(vec3 c, vec2 size, float spin) {
    vec4 mv = modelViewMatrix * vec4(c, 1.0);
    float cs = cos(spin); float sn = sin(spin);
    vec2 q = vec2(position.x * cs - position.y * sn, position.x * sn + position.y * cs);
    mv.xy += q * size;
    return projectionMatrix * mv;
  }`;

const FLAME_V = `${BILLBOARD}
  void main() {
    float t = uTime - aInfo.x;
    float on = smoothstep(0.0, 0.3, t) * (1.0 - smoothstep(aInfo.z * 0.55, aInfo.z, t));
    float rate = 0.8 + fract(aBase.w * 7.13) * 0.9;
    float ph = fract(t * rate + aBase.w);
    vec3 c = aBase.xyz;
    c.y += ph * (0.8 + fract(aBase.w * 3.7) * 1.0);
    c.x += sin(t * 3.1 + aBase.w * 20.0) * 0.14 * ph;
    c.z += cos(t * 2.7 + aBase.w * 17.0) * 0.14 * ph;
    float s = aInfo.y * (1.0 - ph * 0.55) * on;
    gl_Position = board(c, vec2(s * 0.9, s * 1.5), sin(t * 2.0 + aBase.w * 9.0) * 0.12);
    vUv = position.xy; vA = on * (1.0 - ph * 0.85); vH = ph; vSeed = aBase.w;
  }`;

const RAINBOW = 'vec3 rainbow(float h) { return 0.55 + 0.45 * cos(6.28318 * (h + vec3(0.0, 0.33, 0.67))); }';

const FLAME_F = `
  uniform float uTime; uniform float uFun;
  varying vec2 vUv; varying float vA; varying float vH; varying float vSeed;
  ${RAINBOW}
  void main() {
    vec2 p = vUv * 2.0; // (−1…1: across, and bottom to top)
    float up = clamp((p.y + 1.0) * 0.5, 0.0, 1.0);
    p.x += sin(p.y * 4.0 + uTime * 9.0 + vSeed * 40.0) * 0.22 * up; // licking from side to side, more at the tip
    float r = length(vec2(p.x / mix(1.0, 0.22, up), (p.y + 0.15) * 0.92)); // (wide at the root, a point at the top)
    float a = smoothstep(1.0, 0.0, r) * vA;
    float k = clamp(up * 0.55 + vH * 0.7, 0.0, 1.0);
    vec3 col = mix(vec3(1.0, 0.76, 0.32), vec3(1.0, 0.36, 0.05), smoothstep(0.0, 0.45, k));
    col = mix(col, vec3(0.5, 0.06, 0.015), smoothstep(0.45, 1.0, k));
    if (uFun > 0.5) { a = step(abs(vUv.x), 0.16) * step(abs(vUv.y), 0.45) * vA; col = rainbow(vSeed * 5.0 + uTime * 0.2) * 1.4; } // (a ribbon of streamer)
    gl_FragColor = vec4(col * a * 1.2, 1.0);
  }`;

const EMBER_V = `${BILLBOARD}
  void main() {
    float t = uTime - aInfo.x;
    float on = smoothstep(0.0, 0.5, t) * (1.0 - smoothstep(aInfo.z * 0.5, aInfo.z, t));
    float sp = 0.5 + fract(aBase.w * 5.3) * 1.1;
    float ph = fract(t * sp / 2.8 + aBase.w);
    vec3 c = aBase.xyz;
    c.y = 0.1 + ph * 2.8;
    c.x += sin(t * 1.7 + aBase.w * 31.0) * 0.45 + (fract(aBase.w * 9.1) - 0.5) * 1.4;
    c.z += cos(t * 1.3 + aBase.w * 23.0) * 0.45 + (fract(aBase.w * 4.7) - 0.5) * 1.4;
    gl_Position = board(c, vec2(aInfo.y * on), 0.0);
    vUv = position.xy; vA = on * (1.0 - smoothstep(0.7, 1.0, ph)) * (0.55 + 0.45 * sin(t * 13.0 + aBase.w * 50.0)); vH = ph; vSeed = aBase.w;
  }`;

const EMBER_F = `
  uniform float uFun;
  varying vec2 vUv; varying float vA; varying float vH; varying float vSeed;
  ${RAINBOW}
  void main() {
    float a = smoothstep(0.5, 0.0, length(vUv)) * vA;
    gl_FragColor = vec4(mix(vec3(1.0, 0.5 - vH * 0.25, 0.12), rainbow(vSeed * 7.0), uFun) * a * 3.5, 1.0);
  }`;

const SMOKE_V = `${BILLBOARD}
  void main() {
    float t = uTime - aInfo.x;
    float on = smoothstep(0.0, 1.4, t) * (1.0 - smoothstep(aInfo.z * 0.6, aInfo.z, t));
    vec3 c = aBase.xyz;
    c.y = min(${(M.CEIL - 0.45).toFixed(2)}, aBase.y + max(t, 0.0) * (0.35 + fract(aBase.w * 3.1) * 0.45));
    float a = aBase.w * 40.0;
    c.x += sin(a) * max(t, 0.0) * 0.18; c.z += cos(a) * max(t, 0.0) * 0.18; // (spreading along the ceiling)
    float s = aInfo.y * (0.6 + min(max(t, 0.0), 8.0) * 0.2) * step(0.0, t);
    gl_Position = board(c, vec2(s), aBase.w * 6.28 + t * 0.12);
    vUv = position.xy; vA = on * 0.62; vH = c.y / ${M.CEIL.toFixed(1)}; vSeed = aBase.w;
  }`;

const SMOKE_F = `
  uniform float uGlow; uniform float uFun;
  varying vec2 vUv; varying float vA; varying float vH; varying float vSeed;
  void main() {
    vec2 p = vUv * 2.0;
    float a = smoothstep(1.0, 0.15, length(p));
    a *= 0.72 + 0.28 * sin(p.x * 4.7 + vSeed * 11.0) * sin(p.y * 3.9 + vSeed * 7.0);
    vec3 col = mix(vec3(0.6, 0.25, 0.07) * uGlow + vec3(0.1), vec3(0.075, 0.07, 0.065), smoothstep(0.1, 0.75, vH)); // (lit from the fire below)
    col = mix(col, mix(vec3(1.0, 0.86, 0.95), vec3(0.86, 0.93, 1.0), fract(vSeed * 3.7)), uFun); // (Fun mode: soft pastel clouds)
    gl_FragColor = vec4(col, a * vA);
  }`;

const NOISE = `
  float hash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
  float noise(vec3 x) {
    vec3 i = floor(x); vec3 f = fract(x); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(hash(i), hash(i + vec3(1, 0, 0)), f.x), mix(hash(i + vec3(0, 1, 0)), hash(i + vec3(1, 1, 0)), f.x), f.y),
      mix(mix(hash(i + vec3(0, 0, 1)), hash(i + vec3(1, 0, 1)), f.x), mix(hash(i + vec3(0, 1, 1)), hash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
  }`;

const BALL_V = `${NOISE}
  uniform float uTime; uniform vec3 uSize; // (how big it'll get, in metres: so the billows are the same size whichever way)
  varying float vN; varying vec3 vNorm; varying vec3 vView;
  void main() {
    vec3 w = position * uSize;
    float n = noise(w * 0.55 + vec3(0.0, -uTime * 1.6, uTime * 0.4)) * 0.6 + noise(w * 1.4 - vec3(uTime * 2.1)) * 0.4;
    vec3 p = position * (1.0 + (n - 0.5) * 0.38);
    vN = n;
    vec4 wp = modelMatrix * vec4(p, 1.0);
    vNorm = normalize(mat3(modelMatrix) * normal);
    vView = normalize(cameraPosition - wp.xyz);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }`;

const BALL_F = `
  uniform float uHeat; uniform float uAlpha; uniform float uFun; uniform float uTime;
  varying float vN; varying vec3 vNorm; varying vec3 vView;
  ${RAINBOW}
  void main() {
    float f = abs(dot(normalize(vNorm), normalize(vView)));
    float k = clamp(vN * 0.9 + f * 0.3 + uHeat * 0.8 - 0.6, 0.0, 1.0);
    vec3 col = mix(vec3(0.22, 0.035, 0.01), vec3(1.0, 0.36, 0.05), smoothstep(0.1, 0.5, k)); // (soot, flame,
    col = mix(col, vec3(1.3, 1.0, 0.62), smoothstep(0.62, 1.0, k)); // white-hot where it's hottest)
    col = mix(col, rainbow(vN * 1.5 + f + uTime * 0.3) * 1.3, uFun); // (Fun mode: a great rainbow bubble)
    gl_FragColor = vec4(col * (0.7 + uHeat * 0.6), uAlpha * smoothstep(0.0, 0.35, f + 0.12)); // (soft at its edge)
  }`;

const WALL_F = `
  uniform float uAlpha; uniform vec3 uColor;
  varying vec2 vUv; varying vec3 vNorm; varying vec3 vView;
  void main() {
    float f = abs(dot(normalize(vNorm), normalize(vView)));
    float a = pow(1.0 - f, 1.6) * (1.0 - vUv.y * 0.65) * uAlpha;
    gl_FragColor = vec4(uColor * a, 1.0);
  }`;

const WALL_V = `
  varying vec2 vUv; varying vec3 vNorm; varying vec3 vView;
  void main() {
    vUv = uv;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vNorm = normalize(mat3(modelMatrix) * normal);
    vView = normalize(cameraPosition - wp.xyz);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }`;

export class NukeFx {
  constructor(game) {
    const T = this.T = game.T;
    this.g = game;
    this.on = null; // going off: { x, z, blast, kill, t, speed, hit, shook }
    this.root = new T.Group();
    this.root.visible = false;
    game.scene.add(this.root);
    const add = (geo, mat) => { const m = new T.Mesh(geo, mat); m.frustumCulled = false; this.root.add(m); return m; };
    const additive = { transparent: true, blending: T.AdditiveBlending, depthWrite: false, fog: false };
    // the fireball, and the white-hot core in it
    this.ballGeo = new T.IcosahedronGeometry(1, 4);
    // (the ceiling's only 3 m up: it's squashed to fit, a wall of fire rolling out across the floor)
    this.ball = add(this.ballGeo, new T.ShaderMaterial({ vertexShader: BALL_V, fragmentShader: BALL_F, uniforms: { uTime: { value: 0 }, uHeat: { value: 1 }, uAlpha: { value: 0 }, uFun: { value: 0 }, uSize: { value: new T.Vector3(1, 1, 1) } }, side: T.DoubleSide, transparent: true, depthWrite: false, fog: false }));
    this.core = add(this.ballGeo, new T.MeshBasicMaterial({ color: new T.Color(6, 5.2, 4), side: T.DoubleSide, ...additive }));
    // the shockwave: a ring racing across the floor, and a shimmering wall of it
    this.ringGeo = new T.RingGeometry(0.9, 1, 96);
    this.ring = add(this.ringGeo, new T.MeshBasicMaterial({ color: new T.Color(3, 2.2, 1.4), side: T.DoubleSide, ...additive }));
    this.ring.rotation.x = -Math.PI / 2;
    this.wallGeo = new T.CylinderGeometry(1, 1, M.CEIL, 72, 1, true);
    this.wall = add(this.wallGeo, new T.ShaderMaterial({ vertexShader: WALL_V, fragmentShader: WALL_F, uniforms: { uAlpha: { value: 0 }, uColor: { value: new T.Color(2.4, 1.6, 1.0) } }, side: T.DoubleSide, ...additive }));
    // fire where the walls were: flames, embers, smoke (one draw each)
    this.quad = new T.PlaneGeometry(1, 1);
    const sys = (n, vs, fs, opts, extra = {}) => {
      const geo = new T.InstancedBufferGeometry();
      geo.index = this.quad.index;
      geo.setAttribute('position', this.quad.getAttribute('position'));
      geo.setAttribute('aBase', new T.InstancedBufferAttribute(new Float32Array(n * 4), 4));
      geo.setAttribute('aInfo', new T.InstancedBufferAttribute(new Float32Array(n * 4), 4));
      geo.instanceCount = 0;
      return add(geo, new T.ShaderMaterial({ vertexShader: vs, fragmentShader: fs, uniforms: { uTime: { value: 0 }, uFun: { value: 0 }, ...extra }, ...opts }));
    };
    this.flames = sys(FLAMES, FLAME_V, FLAME_F, additive);
    // (the rubble's materials and the scorch marks': nothing's drawn with them till something's blown up, so they're
    // compiled with the rest)
    const O = game.orbital;
    this.chunks = O ? [[O.chunk, O.chunkMat], [O.chunk, O.pillarMat], [O.disc, new T.MeshBasicMaterial({ map: O.scorchTex, transparent: true, depthWrite: false })]]
      .map(([geo, m]) => { const c = add(geo, m); c.visible = false; return c; }) : [];
    this.embers = sys(EMBERS, EMBER_V, EMBER_F, additive);
    this.smoke = sys(SMOKE, SMOKE_V, SMOKE_F, { transparent: true, depthWrite: false, fog: false }, { uGlow: { value: 1 } });
    this.smoke.renderOrder = 1; this.flames.renderOrder = 2; this.embers.renderOrder = 2;
  }

  /** 🌈 Fun mode (a giant firework) or not: only uniforms and colours change. */
  setFun(on) {
    const f = on ? 1 : 0;
    for (const m of [this.ball, this.flames, this.embers, this.smoke]) m.material.uniforms.uFun.value = f;
    this.core.material.color.setRGB(...(on ? [5, 4.2, 5.6] : [6, 5.2, 4]));
    this.ring.material.color.setRGB(...(on ? [3, 1.6, 3.2] : [3, 2.2, 1.4]));
    this.wall.material.uniforms.uColor.value.setRGB(...(on ? [1.6, 1.4, 2.6] : [2.4, 1.6, 1.0]));
  }

  /** For compiling its shaders up front (the game shows it for a moment while it does). */
  set compiling(on) {
    this.root.visible = on;
    for (const c of this.chunks) c.visible = on;
    for (const s of [this.flames, this.embers, this.smoke]) s.geometry.instanceCount = on ? 1 : 0;
  }

  /** It's gone off: p = the server's nukeBoom ({ x, z, blast, kill, walls }). */
  boom(p) {
    const game = this.g;
    const blast = p.blast || 12; const kill = p.kill || blast * M.BLAST.kill;
    const speed = (blast * WAVE) / WAVE_S;
    const c = game.camera.position;
    const d = Math.hypot(c.x - p.x, c.z - p.z);
    this.on = { x: p.x, z: p.z, blast, kill, speed, t: 0, hit: d / speed, near: clamp(1.4 - d / (blast * 1.6), 0.65, 1), shook: false, lit: false };
    this.root.position.set(0, 0, 0);
    for (const m of [this.ball, this.core]) m.position.set(p.x, M.CEIL / 2, p.z);
    const Rb = clamp(blast * 0.42, 4, 12);
    this.ball.material.uniforms.uSize.value.set(Rb, M.CEIL * 0.8, Rb);
    for (const m of [this.ring, this.wall]) m.position.set(p.x, 0, p.z);
    this.ring.position.y = 0.06; this.wall.position.y = M.CEIL / 2;
    this.place(p);
    this.root.visible = true;
  }

  /** The fire: along every wall the blast took (more where it's denser), and round where he was. */
  place(p) {
    const q = { lowpower: 0.45, low: 0.45, medium: 0.75 }[this.g.qualityNow] ?? 1;
    const pieces = this.g.orbital ? this.g.orbital.pieces(p.walls || {}) : [];
    const { speed } = this.on;
    const nF = Math.floor(FLAMES * q); const nE = Math.floor(EMBERS * q); const nS = Math.floor(SMOKE * q);
    const nw = Math.max(1, pieces.length);
    const per = clamp(Math.floor((nF - 60) / nw), 3, 16); // (tongues of flame along each wall: they overlap, and burn on)
    const eper = clamp(Math.floor((nE - 30) / nw), 1, 4);
    const sper = clamp(Math.floor((nS * 0.7) / nw), 1, 3);
    const F = { b: this.flames.geometry.getAttribute('aBase'), i: this.flames.geometry.getAttribute('aInfo'), n: 0, max: nF };
    const E = { b: this.embers.geometry.getAttribute('aBase'), i: this.embers.geometry.getAttribute('aInfo'), n: 0, max: nE };
    const S = { b: this.smoke.geometry.getAttribute('aBase'), i: this.smoke.geometry.getAttribute('aInfo'), n: 0, max: nS };
    const put = (A, x, y, z, delay, size, life) => {
      if (A.n >= A.max) return;
      A.b.setXYZW(A.n, x, y, z, Math.random());
      A.i.setXYZW(A.n, delay, size, life, 0);
      A.n++;
    };
    const at = (x, z) => Math.hypot(x - p.x, z - p.z) / speed + Math.random() * 0.15;
    // (shuffled, so with too many walls for the budget it thins out evenly rather than stopping at one side)
    const list = pieces.map((w) => [Math.random(), w]).sort((a, b) => a[0] - b[0]).map((e) => e[1]);
    const along = (x0, z0, x1, z1, spread) => {
      const u = Math.random(); const off = (Math.random() - 0.5) * spread;
      return [x0 + (x1 - x0) * u + (z0 === z1 ? 0 : off), z0 + (z1 - z0) * u + (z0 === z1 ? off : 0)];
    };
    for (const [x0, z0, x1, z1, pillar] of list) {
      for (let k = 0; k < (pillar ? 3 : per); k++) {
        const [x, z] = along(x0, z0, x1, z1, 0.55);
        put(F, x, Math.random() * 0.15, z, at(x, z), (Math.random() < 0.15 ? 1.1 : 0.45) + Math.random() * 0.55, 11 + Math.random() * 8);
      }
      for (let k = 0; k < eper; k++) { const [x, z] = along(x0, z0, x1, z1, 0.4); put(E, x, 0, z, at(x, z), 0.04 + Math.random() * 0.05, 14 + Math.random() * 6); }
      for (let k = 0; k < sper; k++) { const [x, z] = along(x0, z0, x1, z1, 1); put(S, x, 0.6 + Math.random() * 0.8, z, at(x, z) + 0.3 + Math.random() * 0.6, 1.8 + Math.random() * 1.6, 16 + Math.random() * 6); }
    }
    // round where he was: a ring of fire, embers, a column of smoke
    const R = Math.max(1.5, this.on.kill * 1.3);
    for (let k = 0; k < 60; k++) {
      const a = Math.random() * Math.PI * 2; const r = Math.sqrt(Math.random()) * R;
      const x = p.x + Math.cos(a) * r; const z = p.z + Math.sin(a) * r;
      put(F, x, 0.02, z, 0.2 + Math.random() * 0.3, 0.6 + Math.random() * 0.9, 12 + Math.random() * 6);
      if (k % 2) put(E, x, 0, z, 0.3, 0.06 + Math.random() * 0.05, 16);
    }
    // (and the smoke over him, a great pall of it rolling out under the ceiling)
    for (let k = S.n, end = S.max; k < end; k++) {
      const a = Math.random() * Math.PI * 2; const r = Math.sqrt(Math.random()) * R * 1.6;
      put(S, p.x + Math.cos(a) * r, 0.8 + Math.random() * 1.2, p.z + Math.sin(a) * r, 0.5 + Math.random() * 1.2, 2.4 + Math.random() * 2, 18 + Math.random() * 4);
    }
    for (const [A, mesh] of [[F, this.flames], [E, this.embers], [S, this.smoke]]) {
      A.b.needsUpdate = true; A.i.needsUpdate = true;
      mesh.geometry.instanceCount = A.n;
    }
  }

  /** Every frame (after the rest of the effects: it takes over the flash light while it burns). */
  update(dt) {
    const N = this.on;
    if (!N) return;
    const game = this.g;
    N.t += dt;
    const t = N.t;
    for (const m of [this.flames, this.embers, this.smoke]) m.material.uniforms.uTime.value = t;
    // the flash: white, held a moment, fading out (the fireball's there behind it); then a warm tint while it burns
    game.flash = Math.max(game.flash, t < 0.15 ? 1 : Math.max(0, 1 - (t - 0.15) / 1.1) ** 2);
    game.nukeTint = Math.max(0, Math.min(0.32, t * 2) * (1 - t / 6));
    // the fireball swells out of him, white-hot, then orange, then dark, and fades
    const Rb = clamp(N.blast * 0.42, 4, 12);
    const grow = ease(clamp(t / 0.7, 0, 1));
    this.ball.visible = t < 4.7;
    const rb = Math.max(0.01, Rb * grow * (1 + t * 0.05));
    this.ball.scale.set(rb, Math.min(rb, M.CEIL * 0.8), rb);
    const bu = this.ball.material.uniforms;
    bu.uTime.value = t; bu.uHeat.value = clamp(1 - t / 2.6, 0, 1);
    bu.uAlpha.value = clamp(t / 0.06, 0, 1) * (1 - clamp((t - 2) / 2.6, 0, 1));
    this.core.visible = t < 0.6;
    this.core.scale.setScalar(Math.max(0.01, Rb * 0.35 * ease(clamp(t / 0.2, 0, 1))));
    this.core.material.opacity = 1 - clamp(t / 0.6, 0, 1);
    // the shockwave
    const r = N.speed * t; const end = N.blast * WAVE;
    const left = 1 - clamp(r / end, 0, 1);
    this.ring.visible = this.wall.visible = left > 0;
    this.ring.scale.setScalar(Math.max(0.01, r)); this.ring.material.opacity = left * 1.3;
    this.wall.scale.set(Math.max(0.01, r), 1, Math.max(0.01, r)); this.wall.material.uniforms.uAlpha.value = left * 1.1;
    // the smoke glows from the fire under it, less as it dies down
    this.smoke.material.uniforms.uGlow.value = clamp(1.2 - t / 14, 0.2, 1.2);
    // the wave reaching you: the camera shakes hard (and keeps rumbling)
    if (!N.shook && t >= N.hit) {
      N.shook = true;
      game.shake = Math.max(game.shake, 3.2 * N.near);
      game.glitch = Math.max(game.glitch, 0.6 * N.near);
    }
    if (N.shook) game.shake = Math.max(game.shake, 1.5 * N.near * Math.max(0, 1 - (t - N.hit) / 3.5));
    // the light: the game's flash light, stretched across the blast, white then orange, then the fire's flicker
    const L = game.flashPoint;
    if (t < 16) {
      if (!N.lit) { N.lit = true; N.dist = L.distance; N.col = L.color.getHex(); }
      L.position.set(N.x, 2.3, N.z);
      L.distance = N.blast * 1.5;
      if (game.fun) L.color.setRGB(1, 0.75 + 0.25 * Math.cos(t * 2), 0.85 + 0.15 * Math.cos(t * 2 + 2)); // (a party's lights)
      else L.color.setRGB(1, clamp(1 - t * 0.5, 0.45, 1), clamp(1 - t * 0.9, 0.18, 1));
      const fire = 160 * (0.8 + 0.2 * Math.sin(t * 17) * Math.sin(t * 5.3)) * clamp(1 - (t - 6) / 10, 0, 1);
      L.intensity = Math.max(fire, 3000 * Math.exp(-t * 2));
    } else if (N.lit) {
      N.lit = false;
      L.distance = N.dist; L.color.setHex(N.col); L.intensity = 0;
    }
    if (t > 24) { this.on = null; this.root.visible = false; for (const s of [this.flames, this.embers, this.smoke]) s.geometry.instanceCount = 0; }
  }

  dispose() {
    this.g.scene.remove(this.root);
    for (const c of this.chunks) this.root.remove(c); // (the orbital's own: it disposes of those)
    this.chunks[2]?.material.dispose();
    this.root.traverse((o) => { if (o.material) o.material.dispose(); if (o.geometry && o.geometry.isInstancedBufferGeometry) o.geometry.dispose(); });
    for (const g of [this.ballGeo, this.ringGeo, this.wallGeo, this.quad]) g.dispose();
  }
}
