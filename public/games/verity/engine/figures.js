// Verity — the figures: Verity's ball (a glossy lemon-yellow ball with a printed smiley face), the parcel he
// arrives in, his first prototype, and the other players (people in raincoats, phone lights on). His true form
// is in monster.js. Built from code; no model files.
//
// Figures face −z at rotation.y = 0, the same way a yaw of 0 looks.

import { BALL_R } from './office.js';
import { FACE_GLSL } from './face.js';

const PI = Math.PI;

/**
 * Give a physical material Verity's face: drawn in the shader from the object-space direction (front = −z), as
 * seen straight on, so it can smile, frown, blink, look around, talk and grin. Returns the uniforms to drive.
 */
export function faceMaterial(T, mat, key = 'verity-face') {
  const u = {
    uMood: { value: 1 }, uBlink: { value: 0 }, uLook: { value: new T.Vector2() }, uBrow: { value: 0 },
    uOpen: { value: 0 }, uGrit: { value: 0 }, uGlitch: { value: 0 }, uTime: { value: 0 },
  };
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vObj;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvObj = position;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
varying vec3 vObj;
uniform float uMood; uniform float uBlink; uniform vec2 uLook; uniform float uBrow; uniform float uOpen; uniform float uGrit;
uniform float uGlitch; uniform float uTime;
${FACE_GLSL}`)
      .replace('#include <map_fragment>', `#include <map_fragment>
        vec3 fdir = normalize(vObj);
        vec2 fp = fdir.xy / 0.97;
        float band = floor(fp.y * 18.0 + floor(uTime * 24.0));
        fp.x += uGlitch * (vfHash(vec2(band, 3.0)) - 0.5) * 0.35 * step(0.55, vfHash(vec2(band, floor(uTime * 24.0))));
        float aa = max(0.003, fwidth(fp.x) * 0.9);
        vec2 face = fdir.z < -0.05 ? verityFace(fp, uMood, uBlink, uLook, uBrow, uOpen, uGrit, aa) * smoothstep(-0.05, -0.2, fdir.z) : vec2(0.0);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.78, 0.74, 0.66), face.y);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.006), face.x);
        float faceInk = face.x;`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.55, faceInk);')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance *= 1.0 - max(faceInk, face.y);')
      .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>
        #ifdef USE_CLEARCOAT
          material.clearcoat *= 1.0 - faceInk * 0.9;
        #endif
        #ifdef USE_SHEEN
          material.sheenColor *= 1.0 - faceInk;
        #endif
        material.specularColor *= 1.0 - faceInk * 0.85;
        material.specularColorBlended *= 1.0 - faceInk * 0.85;`);
  };
  mat.customProgramCacheKey = () => key;
  return u;
}

/**
 * Verity's ball: 50 cm of glossy lemon-yellow plastic with his face printed on. place() puts him in the world;
 * the body inside bobs, tilts and leans. face: the uniforms (mood, blink, look, brow, open, grit, glitch).
 */
export function makeVerity(T) {
  const root = new T.Group();
  const body = new T.Group();
  root.add(body);
  const mat = new T.MeshPhysicalMaterial({
    color: 0xf2bf10, roughness: 0.34, clearcoat: 0.7, clearcoatRoughness: 0.12, sheen: 0.25, sheenRoughness: 0.5,
    sheenColor: new T.Color(0xfff2a0), emissive: 0xffb400, emissiveIntensity: 0.02,
  });
  const face = faceMaterial(T, mat);
  const ball = new T.Mesh(new T.SphereGeometry(BALL_R, 96, 64), mat);
  ball.castShadow = true;
  ball.receiveShadow = true;
  body.add(ball);
  let t = 0; let twitch = 0; let hopT = 0; let hopAmp = 0; let lastHop = 0;
  return {
    root,
    body,
    ball,
    face,
    mat,
    /** x, y (his middle), z, yaw (the way he faces), pitch (tilting his face up or down at you) */
    place(x, y, z, yaw, pitch = 0) {
      root.position.set(x, y, z);
      root.rotation.set(pitch, yaw, 0, 'YXZ');
    },
    /**
     * speed: m/s; agitation 0..1 (shaking); mode: 'ground' (sits on the floor, hops along when he moves) or
     * 'roll' (rolling along the floor; rollAngle = how far he's turned). Returns true on the frame a hop lands.
     */
    update(dt, speed, agitation = 0, mode = 'ground', rollAngle = 0) {
      t += dt;
      twitch = Math.max(0, twitch - dt);
      const j = agitation > 0.3 ? (Math.random() - 0.5) * 0.014 * agitation : 0;
      face.uTime.value = t;
      if (mode === 'roll') {
        body.position.set(j, j, j);
        body.scale.set(1, 1, 1);
        body.rotation.set(-rollAngle, 0, 0);
        return false;
      }
      // little hops when he's going somewhere; settled on the floor when he isn't
      const moving = speed > 0.25;
      hopAmp += ((moving ? Math.min(0.2, 0.07 + speed * 0.05) : 0) - hopAmp) * Math.min(1, dt * 6);
      hopT += dt * (moving ? 1.7 + speed * 0.8 : 1.7);
      const ph = hopT % 1;
      const h = hopAmp > 0.005 ? Math.sin(ph * Math.PI) * hopAmp : 0;
      const landed = hopAmp > 0.03 && Math.floor(hopT) !== lastHop;
      lastHop = Math.floor(hopT);
      // squash as he lands, stretch as he leaves the floor; breathing when he's still
      const near = hopAmp > 0.03 ? Math.max(0, 1 - h / 0.04) : 0;
      const breathe = Math.sin(t * 2.1) * 0.012;
      body.scale.set(1 + near * 0.08 - breathe * 0.5, 1 - near * 0.12 + breathe, 1 + near * 0.08 - breathe * 0.5);
      body.position.set(j, h - near * 0.03 + j, j);
      body.rotation.set(-Math.min(0.25, speed * 0.05), 0, Math.sin(t * 0.7) * 0.03 + (twitch > 0 ? Math.sin(twitch * 80) * 0.1 : 0));
      return landed;
    },
    doTwitch() { twitch = 0.25; },
    dispose() {
      ball.geometry.dispose();
      mat.dispose();
    },
  };
}

/**
 * The parcel he comes in: a cardboard box with his label on it, and four flaps on top that open by themselves.
 * open(f): 0 shut .. 1 flaps wide open.
 */
export function makeBox(T, lib) {
  const root = new T.Group();
  const W = 0.62; const H = 0.56;
  const board = lib.get('cardboard');
  const card = new T.MeshStandardMaterial({ map: board.map, normalMap: board.normalMap, roughness: 0.9, color: 0xd8c0a0 });
  for (const m of [card.map, card.normalMap]) if (m) m.repeat.set(1, 1);
  const label = new T.MeshStandardMaterial({ map: lib.parcelLabel(), roughness: 0.75 });
  const tape = new T.MeshStandardMaterial({ color: 0xc8a96a, roughness: 0.35, metalness: 0.0 });
  const t = 0.008;
  const side = (w, h, x, y, z, ry) => {
    const m = new T.Mesh(new T.BoxGeometry(w, h, t), card);
    m.position.set(x, y, z); m.rotation.y = ry;
    m.castShadow = true; m.receiveShadow = true;
    root.add(m);
    return m;
  };
  side(W, H, 0, H / 2, -W / 2 + t / 2, 0);
  side(W, H, 0, H / 2, W / 2 - t / 2, 0);
  side(W, H, -W / 2 + t / 2, H / 2, 0, PI / 2);
  side(W, H, W / 2 - t / 2, H / 2, 0, PI / 2);
  const bottom = new T.Mesh(new T.BoxGeometry(W, t, W), card);
  bottom.position.y = t / 2;
  root.add(bottom);
  // labels on two sides
  for (const [x, z, ry] of [[0, -W / 2 - 0.001, PI], [W / 2 + 0.001, 0, PI / 2]]) {
    const l = new T.Mesh(new T.PlaneGeometry(0.4, 0.27), label);
    l.position.set(x, H * 0.52, z); l.rotation.y = ry;
    root.add(l);
  }
  // the flaps: hinged on each top edge
  const flaps = [];
  for (let i = 0; i < 4; i++) {
    const hinge = new T.Group();
    const a = (i * PI) / 2;
    hinge.position.set(Math.sin(a) * (W / 2 - t), H, Math.cos(a) * (W / 2 - t));
    hinge.rotation.y = a;
    const len = i % 2 ? W / 2 - 0.004 : W / 2 - 0.01;
    const flap = new T.Mesh(new T.BoxGeometry(W - 0.01, t, len), card);
    flap.position.z = -len / 2;
    flap.castShadow = true;
    hinge.add(flap);
    if (i % 2 === 0) {
      const tp = new T.Mesh(new T.BoxGeometry(0.05, t * 1.2, len * 0.9), tape);
      tp.position.set(0, 0.001, -len * 0.55);
      hinge.add(tp);
    }
    root.add(hinge);
    flaps.push({ hinge, order: i % 2 ? 0 : 1 });
  }
  return {
    root,
    /** f: 0 shut .. 1 open (the side flaps go first, then the ones with the tape) */
    open(f) {
      for (const fl of flaps) {
        const k = Math.max(0, Math.min(1, f * 2 - fl.order * 0.6));
        fl.hinge.rotation.x = -k * 2.2; // outward and down
      }
    },
    dispose() {
      root.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
      [card, label, tape].forEach((m) => m.dispose());
    },
  };
}

/** His first body, still in its glass box in the lab: duller, older plastic, a face somebody drew on in marker. */
export function makePrototype(T) {
  const mat = new T.MeshPhysicalMaterial({ color: 0xb59a3a, roughness: 0.55, clearcoat: 0.3, clearcoatRoughness: 0.4 });
  const face = faceMaterial(T, mat, 'verity-face-proto');
  face.uMood.value = 0.35;
  const m = new T.Mesh(new T.SphereGeometry(BALL_R * 0.9, 48, 32), mat);
  m.castShadow = true;
  return { mesh: m, face };
}

// ----------------------------------------------------------------- players
function capsule(T, r, len, mat) {
  const m = new T.Mesh(new T.CapsuleGeometry(r, len, 6, 12), mat);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

function limb(T, r, len, mat) {
  const pivot = new T.Group();
  const m = capsule(T, r, len, mat);
  m.position.y = -len / 2 - r * 0.5;
  pivot.add(m);
  const end = new T.Group();
  end.position.y = -len - r;
  pivot.add(end);
  return { pivot, end, mesh: m };
}

function nameTag(T, name) {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 64;
  const g = c.getContext('2d');
  g.font = '600 28px system-ui, sans-serif, "Noto Color Emoji"';
  const w = Math.min(248, g.measureText(name).width + 24);
  g.fillStyle = 'rgba(0,0,0,0.5)';
  g.beginPath(); g.roundRect((256 - w) / 2, 10, w, 42, 10); g.fill();
  g.fillStyle = '#ecebe6'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(name, 128, 32);
  const tex = new T.CanvasTexture(c);
  tex.colorSpace = T.SRGBColorSpace;
  const s = new T.Sprite(new T.SpriteMaterial({ map: tex, depthTest: true, transparent: true, opacity: 0.8 }));
  s.scale.set(0.9, 0.225, 1);
  return s;
}

/** Another player: someone in a raincoat (they were about to go home), holding up their phone's light. */
export function makePlayer(T, { name, color }) {
  const root = new T.Group();
  const body = new T.Group();
  root.add(body);
  const coatCol = new T.Color(color || '#557').lerp(new T.Color(0x1c1c20), 0.62);
  const coat = new T.MeshStandardMaterial({ color: coatCol, roughness: 0.55, metalness: 0.0 });
  const pants = new T.MeshStandardMaterial({ color: 0x1e2128, roughness: 0.9 });
  const skin = new T.MeshStandardMaterial({ color: 0xc89a7c, roughness: 0.6 });
  const hairM = new T.MeshStandardMaterial({ color: [0x1a120c, 0x3a2614, 0x0e0e0e, 0x5a4022][Math.abs([...(name || 'x')].reduce((a, ch) => a + ch.charCodeAt(0), 0)) % 4], roughness: 0.6 });
  const torso = capsule(T, 0.17, 0.42, coat);
  torso.scale.set(1.12, 1, 0.68);
  torso.position.y = 1.2;
  body.add(torso);
  const collar = new T.Mesh(new T.CylinderGeometry(0.075, 0.09, 0.08, 12), coat);
  collar.position.y = 1.5;
  body.add(collar);
  const legs = [-1, 1].map((sx) => {
    const l = limb(T, 0.065, 0.72, pants);
    l.pivot.position.set(sx * 0.09, 0.86, 0);
    body.add(l.pivot);
    return l.pivot;
  });
  const headG = new T.Group();
  headG.position.y = 1.56;
  body.add(headG);
  const h = new T.Mesh(new T.SphereGeometry(0.11, 20, 16), skin);
  h.scale.set(0.95, 1.12, 1);
  h.position.y = 0.1;
  h.castShadow = true;
  headG.add(h);
  const hr = new T.Mesh(new T.SphereGeometry(0.118, 20, 12, 0, PI * 2, 0, 1.5), hairM);
  hr.position.set(0, 0.12, 0.012);
  hr.rotation.x = -0.4;
  headG.add(hr);
  const arms = [-1, 1].map((sx) => {
    const sh = new T.Group();
    sh.position.set(sx * 0.21, 1.4, 0);
    body.add(sh);
    const a = limb(T, 0.05, 0.55, coat);
    sh.add(a.pivot);
    const hand = new T.Mesh(new T.SphereGeometry(0.045, 12, 10), skin);
    hand.scale.set(0.9, 1.15, 0.7);
    a.end.add(hand);
    return { sh, end: a.end };
  });
  // the phone in the right hand, held up with its light pointing forward
  const phone = new T.Group();
  arms[1].end.add(phone);
  const slab = new T.Mesh(new T.BoxGeometry(0.072, 0.008, 0.148), new T.MeshStandardMaterial({ color: 0x111214, roughness: 0.3, metalness: 0.5 }));
  slab.position.z = -0.06;
  phone.add(slab);
  const screen = new T.Mesh(new T.PlaneGeometry(0.064, 0.138), new T.MeshStandardMaterial({ color: 0x000000, emissive: 0x8aa0c8, emissiveIntensity: 0.6 }));
  screen.rotation.x = -PI / 2;
  screen.position.set(0, 0.0045, -0.06);
  phone.add(screen);
  const ledMat = new T.MeshStandardMaterial({ color: 0x222222, emissive: 0xfff6e8, emissiveIntensity: 0 });
  const led = new T.Mesh(new T.CircleGeometry(0.004, 10), ledMat);
  led.rotation.x = PI / 2;
  led.position.set(0.022, -0.0045, -0.12);
  phone.add(led);
  const tip = new T.Object3D();
  tip.position.set(0.022, -0.01, -0.14);
  phone.add(tip);
  const tag = nameTag(T, name || 'Player');
  tag.position.y = 2.0;
  root.add(tag);
  let phase = 0;
  return {
    root,
    tip,
    tag,
    /** speed: m/s; pitch: look up/down; flags: 1 light on, 2 crouching */
    animate(dt, speed, pitch, flags) {
      const crouch = flags & 2;
      body.position.y = crouch ? -0.38 : 0;
      body.rotation.x = crouch ? -0.25 : 0;
      phase += dt * (2 + speed * 2.6);
      const a = Math.sin(phase) * Math.min(1, speed / 1.6) * 0.5;
      legs[0].rotation.x = a; legs[1].rotation.x = -a;
      arms[0].sh.rotation.x = -a * 0.6;
      arms[1].sh.rotation.x = PI / 2 - 0.2 + pitch; // the phone arm points where they look
      headG.rotation.x = -pitch * 0.6;
      phone.rotation.x = -PI / 2 + 0.2;
      ledMat.emissiveIntensity = flags & 1 ? 9 : 0;
    },
    tint(b) { tag.material.opacity = b; },
    dispose() {
      root.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) { if (o.material.map) o.material.map.dispose(); o.material.dispose(); } });
    },
  };
}
