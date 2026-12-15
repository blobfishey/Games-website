// 🎄 The advent calendar's look at a holiday gun skin: the gun itself (engine/figures.js buildGun, as the game builds
// it), turning slowly with its effect going. One small renderer, made for the reveal and thrown away after.

import { buildGun, disposeGun, makeHider } from '/games/runfromverity/engine/figures.js';
import { applySkin } from '/games/runfromverity/engine/skins.js';
import { stripeTexture } from '/games/runfromverity/skinfx.js';
import { ballAntlers } from '/games/runfromverity/engine/wear.js';
import { makeVerity } from '/games/verity/engine/figures.js';

const PI = Math.PI;
const rnd = Math.random;

function dot(T, star = false) {
  const n = 64; const c = document.createElement('canvas'); c.width = c.height = n;
  const g = c.getContext('2d');
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, star ? 14 : 30); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, n, n);
  if (star) { g.fillStyle = '#fff'; g.beginPath(); for (let i = 0; i < 8; i++) { const a = (i / 8) * PI * 2; const r = i % 2 ? 4 : 31; g.lineTo(32 + Math.cos(a) * r, 32 + Math.sin(a) * r); } g.fill(); }
  const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace;
  return t;
}

/** Something soft and bright for the gun to reflect. */
function environment(T, renderer) {
  const s = new T.Scene();
  s.background = new T.Color(0x1c2036);
  const panel = (color, x, y, z, w, h) => { const m = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ color: new T.Color(...color), side: T.DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0, 0); s.add(m); };
  panel([5, 4.6, 4], 0, 4, 1, 4, 3); panel([2.4, 1.4, 1], -4, 0.5, -2, 2, 3); panel([0.8, 1.6, 3], 4, 1, -1, 2, 3); panel([1.4, 1.4, 1.6], 1, -0.5, 4, 5, 1);
  const pm = new T.PMREMGenerator(renderer);
  const rt = pm.fromScene(s, 0.04);
  pm.dispose();
  s.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); });
  return rt;
}

/**
 * → { setSkin, dispose }, once the first picture is drawn. Throws if it can't draw (nothing's left behind); onFail: it
 * stopped later (the graphics context was taken away).
 */
export async function gunPreview(canvas, gunId, { skin = true, spin = true, onFail = null } = {}) {
  const T = await import('/vendor/three/three.module.js');
  const renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: true });
  try {
    return await preview(T, renderer, canvas, gunId, { skin, spin, onFail });
  } catch (err) {
    renderer.dispose(); renderer.forceContextLoss();
    throw err;
  }
}

async function preview(T, renderer, canvas, gunId, { skin, spin, onFail }) {
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  renderer.toneMapping = T.ACESFilmicToneMapping;
  const scene = new T.Scene();
  const env = environment(T, renderer);
  scene.environment = env.texture;
  scene.add(new T.HemisphereLight(0xdfe8ff, 0x3a2a20, 1.1));
  const key = new T.DirectionalLight(0xfff1dc, 2.2); key.position.set(1.5, 2, 1.5); scene.add(key);
  const rim = new T.DirectionalLight(0x7fb4ff, 1.4); rim.position.set(-2, 0.6, -1.5); scene.add(rim);
  const camera = new T.PerspectiveCamera(30, 1.6, 0.01, 20);

  const textures = { dot: dot(T), star: dot(T, true) };
  const spriteMat = (map, r, g, b, additive = true) => new T.SpriteMaterial({ map, color: new T.Color(r, g, b), transparent: true, blending: additive ? T.AdditiveBlending : T.NormalBlending, depthWrite: false });
  const pivot = new T.Group(); scene.add(pivot);
  let gun = null; let effects = null; let reach = 0.5; let skinned = false;

  /** The effect for this gun, in the gun's own space: { step(dt, time), dispose() }. */
  function makeEffects(muzzle) {
    const group = new T.Group(); gun.group.add(group);
    const bits = []; const mats = []; const extra = [];
    const bit = (mat, x, y, z, vx, vy, vz, life, size, fall = 0) => { const m = new T.Sprite(mat); m.position.set(x, y, z); m.scale.setScalar(size); group.add(m); bits.push({ m, vx, vy, vz, life, t: 0, size, fall }); };
    const age = (dt) => {
      for (let i = bits.length - 1; i >= 0; i--) {
        const b = bits[i]; b.t += dt;
        if (b.t >= b.life) { group.remove(b.m); bits.splice(i, 1); continue; }
        b.vy -= b.fall * dt;
        b.m.position.x += b.vx * dt; b.m.position.y += b.vy * dt; b.m.position.z += b.vz * dt;
        b.m.scale.setScalar(b.size * Math.min(1, b.t * 10) * (1 - (b.t / b.life) ** 2) * (0.75 + 0.25 * Math.sin(b.t * 22 + i)));
      }
    };
    let acc = 0; let tick;
    if (gunId === 'carbine') {
      const tex = stripeTexture(T);
      const len = 0.55; tex.repeat.set(1, len / 0.12);
      const beamM = new T.MeshBasicMaterial({ map: tex, color: new T.Color(1.6, 1.6, 1.6), transparent: true, opacity: 0.85, blending: T.AdditiveBlending, depthWrite: false });
      const geo = new T.CylinderGeometry(0.0032, 0.0032, len, 8);
      const beam = new T.Mesh(geo, beamM); beam.rotation.x = -PI / 2;
      gun.group.updateMatrixWorld(true);
      const tip = gun.group.worldToLocal(gun.laserTip.getWorldPosition(new T.Vector3()));
      beam.position.set(tip.x, tip.y, tip.z - len / 2); group.add(beam);
      const red = spriteMat(textures.dot, 3, 0.3, 0.2); const green = spriteMat(textures.dot, 0.3, 3, 0.5);
      const end = new T.Sprite(red); end.position.set(tip.x, tip.y, tip.z - len); end.scale.setScalar(0.04); group.add(end);
      const stars = [spriteMat(textures.star, 3, 0.4, 0.4), spriteMat(textures.star, 0.4, 2.6, 0.7), spriteMat(textures.star, 3, 2.2, 0.6), spriteMat(textures.star, 2, 2.2, 2.6)];
      mats.push(beamM, red, green, ...stars); extra.push(geo, tex);
      tick = (dt, time) => {
        tex.offset.y = -(time * 1.6) % 1; end.material = Math.floor(time * 1.5) % 2 ? green : red;
        acc += dt;
        if (acc > 0.9) { acc = 0; for (let i = 0; i < 14; i++) bit(stars[i % 4], tip.x, tip.y, tip.z - len, (rnd() - 0.5) * 0.3, (rnd() - 0.2) * 0.3, (rnd() - 0.5) * 0.3, 0.4 + rnd() * 0.4, 0.02 + rnd() * 0.03, 0.4); }
      };
    } else if (gunId === 'rpg') {
      const stars = [spriteMat(textures.star, 3, 0.4, 0.4), spriteMat(textures.star, 0.4, 2.6, 0.7), spriteMat(textures.star, 3, 2.2, 0.6), spriteMat(textures.star, 2, 2.2, 2.6)];
      const paper = [0xe0283c, 0x22a455, 0xffc53d, 0xf4f8ff].map((hex) => new T.SpriteMaterial({ color: hex, rotation: rnd() * 3, depthWrite: false }));
      mats.push(...stars, ...paper);
      let boom = 1.2;
      tick = (dt) => {
        acc += dt; boom -= dt;
        while (acc > 0.035) { acc -= 0.035; bit(stars[Math.floor(rnd() * 4)], muzzle.x + (rnd() - 0.5) * 0.05, muzzle.y + (rnd() - 0.5) * 0.05, muzzle.z - rnd() * 0.05, (rnd() - 0.5) * 0.1, (rnd() - 0.5) * 0.1, -0.12 - rnd() * 0.25, 0.5 + rnd() * 0.5, 0.02 + rnd() * 0.035, 0.08); }
        if (boom <= 0) {
          boom = 2.6;
          for (let i = 0; i < 46; i++) { const a = rnd() * PI * 2; const u = rnd(); const v = 0.15 + rnd() * 0.3; bit(paper[i % 4], muzzle.x, muzzle.y + 0.02, muzzle.z - 0.18, Math.cos(a) * v * u, 0.15 + rnd() * 0.3, Math.sin(a) * v * u, 0.9 + rnd() * 0.7, 0.013 + rnd() * 0.01, 0.55); }
        }
      };
    } else {
      const fire = [spriteMat(textures.dot, 1.5, 1.8, 2.2), spriteMat(textures.dot, 0.45, 1.1, 2), spriteMat(textures.dot, 0.25, 0.5, 1.2)];
      const flake = spriteMat(textures.star, 1.8, 2.3, 2.9);
      mats.push(...fire, flake);
      let snowAcc = 0;
      tick = (dt) => {
        acc += dt; snowAcc += dt;
        while (acc > 0.008) {
          acc -= 0.008;
          const k = rnd(); const kind = k < 0.4 ? 0 : k < 0.75 ? 1 : 2;
          bit(fire[kind], muzzle.x, muzzle.y, muzzle.z, (rnd() - 0.5) * (0.05 + kind * 0.08), (rnd() - 0.45) * (0.05 + kind * 0.08), -(0.75 - kind * 0.14) - rnd() * 0.15, 0.22 + kind * 0.14 + rnd() * 0.12, 0.025 + kind * 0.025 + rnd() * 0.015, -0.12);
        }
        while (snowAcc > 0.05) { snowAcc -= 0.05; bit(flake, muzzle.x, muzzle.y, muzzle.z - rnd() * 0.3, (rnd() - 0.5) * 0.25, (rnd() - 0.4) * 0.2, -0.2 - rnd() * 0.25, 0.9 + rnd() * 0.7, 0.014 + rnd() * 0.022, 0.12); }
      };
    }
    return {
      step(dt, time) { tick(dt, time); age(dt); },
      dispose() { gun.group.remove(group); for (const m of mats) m.dispose(); for (const e of extra) e.dispose(); },
    };
  }

  function build(on) {
    skinned = on;
    if (effects) { effects.dispose(); effects = null; }
    if (gun) { pivot.remove(gun.group); disposeGun(gun); }
    gun = buildGun(T, null, gunId, { alwaysMap: true });
    if (on) applySkin(gun);
    gun.group.updateMatrixWorld(true);
    // turn it about its own middle, the camera back far enough to see all of it and some of its effect
    const box = new T.Box3().setFromObject(gun.group);
    const c = box.getCenter(new T.Vector3()); const size = box.getSize(new T.Vector3());
    const muzzle = gun.group.worldToLocal(gun.muzzle.getWorldPosition(new T.Vector3()));
    const ext = { flamer: 0.34, rpg: 0.14, carbine: 0.22 }[gunId] || 0.2; // (how far its effect reaches past the muzzle)
    c.z -= ext / 2;
    gun.group.position.sub(c);
    pivot.add(gun.group);
    reach = size.z + ext + 0.08;
    if (on) effects = makeEffects(muzzle);
  }

  function frame() {
    const w = canvas.clientWidth || 360; const h = canvas.clientHeight || 220;
    if (canvas.width !== Math.round(w * renderer.getPixelRatio()) || canvas.height !== Math.round(h * renderer.getPixelRatio())) {
      renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
    }
    const half = Math.tan((camera.fov * PI) / 360);
    const d = Math.max((reach * 0.52) / (half * camera.aspect), 0.34 / half / 2);
    camera.position.set(0, d * 0.24, d); camera.lookAt(0, 0, 0);
  }

  build(skin);
  let raf = 0; let dead = false; let last = performance.now(); let time = 0;
  let yaw = PI / 2; // (side on: its muzzle to the left)
  const show = () => { pivot.rotation.y = yaw; pivot.position.y = spin ? Math.sin(time * 1.3) * 0.008 : 0; frame(); renderer.render(scene, camera); };
  // (the shaders built without stopping the page, where the browser can; never waited on for long)
  frame();
  if (renderer.compileAsync) await Promise.race([renderer.compileAsync(scene, camera), new Promise((r) => setTimeout(r, 3000))]);
  if (renderer.getContext().isContextLost()) throw new Error('the graphics context was lost');
  show();

  const dispose = () => {
    if (dead) return;
    dead = true; cancelAnimationFrame(raf);
    canvas.removeEventListener('webglcontextlost', fail);
    if (effects) effects.dispose();
    disposeGun(gun);
    textures.dot.dispose(); textures.star.dispose(); env.dispose();
    renderer.dispose(); renderer.forceContextLoss();
  };
  function fail() {
    if (dead) return;
    try { dispose(); } catch (err) { console.warn(err); }
    if (onFail) onFail();
  }
  canvas.addEventListener('webglcontextlost', fail);
  const draw = (now) => {
    if (dead) return;
    const dt = Math.min(0.05, (now - last) / 1000); last = now; time += dt;
    if (spin) yaw += dt * 0.55;
    try {
      if (effects && spin) effects.step(dt, time);
      show();
    } catch (err) { console.warn(err); fail(); return; }
    raf = requestAnimationFrame(draw);
  };
  raf = requestAnimationFrame(draw);

  return {
    setSkin(on) { if (!dead && Boolean(on) !== skinned) build(Boolean(on)); },
    dispose,
  };
}

function wearSubject(T, item, on) {
  if (item === 'antlers') {
    const him = makeVerity(T);
    const antlers = ballAntlers(T, him);
    antlers.show(on);
    him.face.uMood.value = 1;
    return {
      root: him.root,
      half: [0.9, 0.66],
      middle: 0.35,
      set: (v) => antlers.show(v),
      pose(time, spin) { him.update(0, 0, 0, 'ground', 0); him.body.position.set(0, 0, 0); him.body.scale.set(1, 1, 1); him.root.rotation.y = spin ? Math.sin(time * 0.8) * 0.75 : 0.25; },
      dispose() { him.root.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); }); },
    };
  }
  const fig = makeHider(T, null, { name: ' ', color: '#3a6ea5', unarmed: true, elf: on });
  fig.tag.visible = false;
  return {
    root: fig.root,
    half: [0.55, 1.08],
    middle: 0.99,
    set: (v) => fig.setElf(v),
    pose(time, spin) { fig.animate(0, 0, 0, 0); fig.root.rotation.y = spin ? time * 0.55 : 0.4; },
    dispose() { fig.dispose(); },
  };
}

export async function wearPreview(canvas, item, { skin = true, spin = true, onFail = null } = {}) {
  const T = await import('/vendor/three/three.module.js');
  const renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: true });
  let env = null; let subject = null;
  let raf = 0; let dead = false; let time = 0; let last = performance.now();
  const fail = () => {
    if (dead) return;
    try { dispose(); } catch (err) { console.warn(err); }
    if (onFail) onFail();
  };
  const dispose = () => {
    if (dead) return;
    dead = true; cancelAnimationFrame(raf);
    canvas.removeEventListener('webglcontextlost', fail);
    if (subject) subject.dispose();
    if (env) env.dispose();
    renderer.dispose(); renderer.forceContextLoss();
  };
  try {
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    renderer.toneMapping = T.ACESFilmicToneMapping;
    const scene = new T.Scene();
    env = environment(T, renderer);
    scene.environment = env.texture;
    scene.environmentIntensity = 0.6;
    scene.add(new T.HemisphereLight(0xdfe8ff, 0x3a2a20, 1.2));
    const key = new T.DirectionalLight(0xfff1dc, 1.8); key.position.set(1.2, 2, -1.8); scene.add(key);
    const rim = new T.DirectionalLight(0x7fb4ff, 1.2); rim.position.set(-2, 1, 1.5); scene.add(rim);
    const camera = new T.PerspectiveCamera(30, 1.6, 0.01, 30);
    subject = wearSubject(T, item, skin);
    scene.add(subject.root);
    const show = () => {
      const w = canvas.clientWidth || 360; const hh = canvas.clientHeight || 220;
      if (canvas.width !== Math.round(w * renderer.getPixelRatio()) || canvas.height !== Math.round(hh * renderer.getPixelRatio())) {
        renderer.setSize(w, hh, false); camera.aspect = w / hh; camera.updateProjectionMatrix();
      }
      const half = Math.tan((camera.fov * PI) / 360);
      const d = Math.max(subject.half[0] / (half * camera.aspect), subject.half[1] / half) * 1.12;
      camera.position.set(0, subject.middle + d * 0.1, -d); camera.lookAt(0, subject.middle, 0);
      subject.pose(time, spin);
      renderer.render(scene, camera);
    };
    if (renderer.getContext().isContextLost()) throw new Error('the graphics context was lost');
    show();
    canvas.addEventListener('webglcontextlost', fail);
    const draw = (now) => {
      if (dead) return;
      time += Math.min(0.05, (now - last) / 1000); last = now;
      try { show(); } catch (err) { console.warn(err); fail(); return; }
      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
  } catch (err) {
    dispose();
    throw err;
  }
  return { setSkin(v) { if (!dead) subject.set(Boolean(v)); }, dispose };
}
