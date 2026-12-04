// Granny — the figures: Granny herself (nightgown, long dark hair, pale face, eyes that catch your light)
// and the other players (with their flashlights). Built from primitives; no model files.
//
// Figures face −z at rotation.y = 0, the same way a yaw of 0 looks.

import { makeHead, HEAD_Y, HEAD_CENTER, headRay, skinDistance } from './head.js';

const PI = Math.PI;

function capsule(T, r, len, mat) {
  const m = new T.Mesh(new T.CapsuleGeometry(r, len, 6, 12), mat);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

/** A limb hanging down from a pivot: returns { pivot, end } where end is the joint at the bottom. */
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

/**
 * Long, lank hair. Each strand starts near the parting, lies on her scalp (following the real shape of her head),
 * then falls: down the back, over the shoulders, and a couple of thin strands across the face, with gaps so you can
 * still see her eyes. Falling hair is kept off her skin and drapes over the gown.
 * a = 0 is the back of the head (+z), a = π is the face. Coordinates are the head group's; it sits at neckY on the body.
 */
function hairRibbons(T, mat, front, profile, neckY) {
  const pos = []; const uv = []; const idx = [];
  const OFF = 0.006; // how far the hair sits off her skin
  const [cx, cy, cz] = HEAD_CENTER;
  const onScalp = (a, th) => {
    const dx = Math.sin(th) * Math.sin(a); const dy = Math.cos(th); const dz = Math.sin(th) * Math.cos(a);
    const t = headRay(dx, dy, dz) + OFF;
    return [cx + dx * t, cy + dy * t + HEAD_Y, cz + dz * t];
  };
  const gownR = (yb) => { // the gown's radius at a body height (0 = no gown there)
    for (let i = 1; i < profile.length; i++) {
      const [r1, y1] = profile[i]; const [r0, y0] = profile[i - 1];
      if (yb >= y0 && yb <= y1) return r0 + ((r1 - r0) * (yb - y0)) / (y1 - y0) + 0.014;
    }
    return 0;
  };
  const settle = (p) => {
    for (let k = 0; k < 4; k++) { // off her face
      const x = p[0]; const y = p[1] - HEAD_Y; const z = p[2];
      const d = skinDistance(x, y, z);
      if (d >= OFF) break;
      const e = 0.0005;
      const gx = skinDistance(x + e, y, z) - skinDistance(x - e, y, z);
      const gy = skinDistance(x, y + e, z) - skinDistance(x, y - e, z);
      const gz = skinDistance(x, y, z + e) - skinDistance(x, y, z - e);
      const gl = Math.hypot(gx, gy, gz) || 1;
      p[0] += (gx / gl) * (OFF - d); p[1] += (gy / gl) * (OFF - d); p[2] += (gz / gl) * (OFF - d);
    }
    const R = gownR(p[1] + neckY); // and over the gown
    const e2 = R > 0 ? (p[0] / R) ** 2 + (p[2] / (R * 0.72)) ** 2 : 1;
    if (e2 < 1 && e2 > 1e-6) { const s = 1 / Math.sqrt(e2); p[0] *= s; p[2] *= s; }
    return p;
  };
  const strand = (a, th0, th1, hang, width, drift, wave, twist = 0) => {
    const pts = [];
    const n1 = 7; const n2 = 10;
    for (let i = 0; i <= n1; i++) pts.push(onScalp(a, th0 + ((th1 - th0) * i) / n1));
    const [ex, ey, ez] = pts[pts.length - 1];
    const er = Math.hypot(ex, ez) || 1;
    for (let i = 1; i <= n2; i++) { // falling
      const t = i / n2;
      const out = drift * Math.sin(Math.min(1, t * 1.6) * PI / 2);
      const w = Math.sin(t * 5 + a * 3) * wave * t;
      pts.push(settle([ex + (ex / er) * out + Math.cos(a) * w, ey - hang * t, ez + (ez / er) * out - Math.sin(a) * w]));
    }
    const base = pos.length / 3;
    pts.forEach(([x, y, z], i) => {
      const k = i / (pts.length - 1);
      const wd = width * (1 - k * 0.45);
      const tw = a + twist * Math.max(0, (i - n1) / n2); // the lock turns a little as it falls
      const tx = Math.cos(tw); const tz = -Math.sin(tw);
      for (const sgn of [-1, 1]) {
        pos.push(x + tx * wd * 0.5 * sgn, y, z + tz * wd * 0.5 * sgn);
        uv.push(sgn < 0 ? 0 : 1, 1 - k);
      }
    });
    for (let i = 0; i < pts.length - 1; i++) {
      const k = base + i * 2;
      idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
    }
  };
  // the back and sides: down past the shoulder blades, spreading over the back of the gown
  const tw = [0.3, -0.45, 0.1, -0.2, 0.5, -0.35, 0.2]; // fixed "random" twists
  for (let k = 0; k < 52; k++) {
    const a = -1.75 + (k / 51) * 3.5;
    const side = Math.abs(a) / 1.75;
    strand(a, 0.12 + (k % 3) * 0.07, 1.95 + side * 0.25, 0.38 + (1 - side) * 0.22 + (k % 4) * 0.03, 0.046, 0.03 + (1 - side) * 0.03, 0.012, tw[k % 7]);
  }
  // in front: locks down the sides of her face, and two thin strands across it
  const curtains = [[PI - 0.8, 1.28, 0.46, 0.04], [PI + 0.8, 1.28, 0.5, 0.04], [PI - 0.66, 1.22, 0.4, 0.034], [PI + 0.68, 1.22, 0.44, 0.034], [PI - 0.54, 1.15, 0.34, 0.024], [PI + 0.56, 1.15, 0.37, 0.026]];
  curtains.forEach(([a, th1, len, w], i) => strand(a, 0.22, th1, len, w, 0.016, 0.008, tw[i] * 0.8));
  if (front) {
    strand(PI - 0.42, 0.18, 1.02, 0.3, 0.016, 0.012, 0.006, 0.3);
    strand(PI + 0.3, 0.18, 0.98, 0.24, 0.012, 0.01, 0.006, -0.3);
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  const m = new T.Mesh(g, mat);
  m.castShadow = true;
  return m;
}

/**
 * Granny. setPose('stand' | 'bed' | 'wall' | 'reach', variant) — the pose only ever changes while nobody can see her.
 */
export function makeGranny(T, lib, opts = {}) {
  const root = new T.Group();
  const body = new T.Group();
  root.add(body);
  const skin = new T.MeshStandardMaterial({ color: 0x9f938c, roughness: 0.6, metalness: 0 });
  const gt = lib.gown();
  const gown = new T.MeshStandardMaterial({ map: gt.map, normalMap: gt.normalMap, roughnessMap: gt.roughnessMap, roughness: 1, side: T.DoubleSide });
  const hairMat = new T.MeshStandardMaterial({ map: lib.hair(), color: 0xa49e96, roughness: 0.62, alphaTest: 0.32, side: T.DoubleSide });

  // nightgown (with folds below the waist), flattened front-to-back
  const profile = [[0.3, 0.04], [0.29, 0.1], [0.25, 0.45], [0.21, 0.8], [0.18, 0.95], [0.15, 1.06], [0.17, 1.22], [0.19, 1.34], [0.13, 1.42], [0.07, 1.46]];
  const lg = new T.LatheGeometry(profile.map(([r, y]) => new T.Vector2(r, y)), 40);
  const p = lg.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i); const y = p.getY(i); const z = p.getZ(i);
    const a = Math.atan2(z, x);
    const fold = y < 1.0 ? (1 - y) * (0.018 * Math.sin(a * 11 + y * 4) + 0.008 * Math.sin(a * 23 + 1)) : 0;
    const r = Math.hypot(x, z) + fold;
    p.setXYZ(i, Math.cos(a) * r, y, Math.sin(a) * r * 0.72);
  }
  lg.computeVertexNormals();
  const dress = new T.Mesh(lg, gown);
  dress.castShadow = true; dress.receiveShadow = true;
  body.add(dress);
  // sleeves
  for (const sx of [-1, 1]) {
    const sl = new T.Mesh(new T.CylinderGeometry(0.055, 0.075, 0.16, 14, 1, true), gown);
    sl.position.set(sx * 0.2, 1.3, 0);
    sl.rotation.z = sx * 0.25;
    sl.castShadow = true;
    body.add(sl);
  }
  // bare feet peeking out under the hem
  for (const sx of [-1, 1]) {
    const foot = new T.Mesh(new T.BoxGeometry(0.075, 0.05, 0.22), skin);
    foot.position.set(sx * 0.09, 0.025, -0.05);
    foot.castShadow = true;
    body.add(foot);
    const ankle = capsule(T, 0.032, 0.12, skin);
    ankle.position.set(sx * 0.09, 0.11, 0.02);
    body.add(ankle);
  }
  // neck + head
  // neck: wider where it meets the shoulders, slimmer under the jaw, a little flattened front to back
  const ng = new T.LatheGeometry([[0.001, 1.38], [0.058, 1.4], [0.047, 1.44], [0.038, 1.49], [0.036, 1.54], [0.038, 1.58], [0.03, 1.6], [0.001, 1.61]].map(([r, y]) => new T.Vector2(r, y)), 24);
  ng.scale(1, 1, 0.88);
  ng.translate(0, 0, 0.012);
  const neck = new T.Mesh(ng, skin);
  neck.castShadow = true;
  body.add(neck);
  const head = new T.Group();
  head.position.y = 1.52;
  body.add(head);
  const face = makeHead(T, lib, { scream: Boolean(opts.scare) });
  head.add(face.group);
  const skull = face.mesh;
  const hair = hairRibbons(T, hairMat, !opts.scare, profile, head.position.y);
  head.add(hair);
  // arms
  const arms = [-1, 1].map((sx) => {
    const sh = new T.Group();
    sh.position.set(sx * 0.19, 1.37, 0);
    body.add(sh);
    const upper = limb(T, 0.04, 0.26, skin);
    sh.add(upper.pivot);
    const fore = limb(T, 0.034, 0.24, skin);
    upper.end.add(fore.pivot);
    const hand = new T.Group();
    fore.end.add(hand);
    const palm = new T.Mesh(new T.BoxGeometry(0.06, 0.085, 0.022), skin);
    palm.position.y = -0.04;
    palm.castShadow = true;
    hand.add(palm);
    for (let f = 0; f < 4; f++) {
      const fg = capsule(T, 0.0075, 0.075, skin); // long thin fingers
      fg.position.set(-0.022 + f * 0.015, -0.13 + Math.abs(f - 1.5) * 0.008, 0);
      hand.add(fg);
    }
    const thumb = capsule(T, 0.008, 0.045, skin);
    thumb.position.set(sx * -0.035, -0.06, -0.012);
    thumb.rotation.z = sx * 0.5;
    hand.add(thumb);
    return { sh, upper: upper.pivot, fore: fore.pivot, hand, sx };
  });

  const POSES = [
    { lean: 0.04, head: [0.18, 0.05, -0.45], arms: [[0.05, 0, 0.04], [0.05, 0, 0.04]] }, // limp, head on one side
    { lean: 0.0, head: [0.0, 0.25, 0.62], arms: [[0.05, 0, 0.0], [0.55, 0, 0.25]] }, // head tipped, one arm lifting
    { lean: -0.1, head: [0.38, 0, 0], arms: [[1.15, 0.05, 0.2], [1.1, -0.05, 0.25]] }, // reaching for you
    { lean: -0.28, head: [0.75, 0, 0.1], arms: [[0.3, 0, 0.1], [0.25, 0, 0.1]] }, // hunched, face hidden
    { lean: 0.02, head: [0.05, 1.15, 0.2], arms: [[0.02, 0, 0], [0.02, 0, 0]] }, // head turned too far
    { lean: 0.06, head: [-0.5, 0, 0.08], arms: [[0.1, 0.35, 0.05], [0.1, -0.35, 0.05]] }, // looking up, arms out
  ];
  const REACH = { lean: -0.04, head: [-0.2, 0, 0.12], arms: [[1.15, 0.05, 0.2], [1.1, -0.05, 0.25]] }; // the lunge: chin down, eyes on you

  const self = {
    root,
    pose: 'stand',
    variant: 0,
    twitch: 0,
    setPose(pose, variant = 0) {
      this.pose = pose;
      this.variant = variant;
      const P = pose === 'wall' ? POSES[3] : pose === 'reach' ? REACH : POSES[variant % POSES.length];
      body.rotation.set(P.lean, 0, 0);
      head.rotation.set(P.head[0], P.head[1], P.head[2], 'YXZ');
      arms.forEach((a, i) => {
        const [fx, side, elbow] = P.arms[i];
        a.sh.rotation.set(fx, 0, a.sx * (0.06 + side * a.sx));
        a.fore.rotation.set(elbow, 0, 0);
      });
      if (pose === 'bed') {
        body.rotation.set(0, 0, 0);
        head.rotation.set(0, -0.35, 0, 'YXZ'); // eyes open, staring at the ceiling, turned a little toward the door
        arms.forEach((a) => { a.sh.rotation.set(0.0, 0, a.sx * 0.05); a.fore.rotation.set(0, 0, 0); });
      }
    },
    /** Place her in the world: feet position + yaw (bed: the mattress top, lying face-up, head toward yaw). */
    place(x, y, z, yaw) {
      if (this.pose === 'bed') {
        root.rotation.set(PI / 2, yaw + PI, 0, 'YXZ');
        // feet at the south end of the mattress, body resting on it
        root.position.set(x - Math.sin(yaw) * -0.84, y + 0.12, z - Math.cos(yaw) * -0.84);
      } else {
        root.rotation.set(0, yaw, 0, 'YXZ');
        root.position.set(x, y, z);
      }
    },
    /** A tiny involuntary twitch (she's faking it). */
    doTwitch() { this.twitch = 0.18; },
    update(dt, moving) {
      if (this.twitch > 0) {
        this.twitch = Math.max(0, this.twitch - dt);
        head.rotation.z += Math.sin(this.twitch * 90) * 0.02;
      }
      if (moving) body.position.y = Math.sin(performance.now() / 160) * 0.01;
      else body.position.y = 0;
    },
    head,
    headWorld(out) { return skull.getWorldPosition(out); },
    dispose() {
      root.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
      face.dispose();
      [skin, gown, hairMat].forEach((m) => m.dispose());
    },
  };
  self.setPose('stand', 0);
  return self;
}

// ----------------------------------------------------------------- players
function nameTag(T, name) {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 64;
  const g = c.getContext('2d');
  g.font = '600 28px system-ui, sans-serif, "Noto Color Emoji"';
  const w = Math.min(248, g.measureText(name).width + 24);
  g.fillStyle = 'rgba(0,0,0,0.5)';
  g.beginPath(); g.roundRect((256 - w) / 2, 10, w, 42, 10); g.fill();
  g.fillStyle = '#e8e2d6'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(name, 128, 32);
  const tex = new T.CanvasTexture(c);
  tex.colorSpace = T.SRGBColorSpace;
  const s = new T.Sprite(new T.SpriteMaterial({ map: tex, depthTest: true, transparent: true, opacity: 0.8 }));
  s.scale.set(0.9, 0.225, 1);
  return s;
}

/** Another player: a person in a coat holding a flashlight. */
export function makePlayer(T, { name, color }) {
  const root = new T.Group();
  const body = new T.Group();
  root.add(body);
  const coatCol = new T.Color(color || '#557').lerp(new T.Color(0x1c1a18), 0.68);
  const coat = new T.MeshStandardMaterial({ color: coatCol, roughness: 0.92 });
  const jeans = new T.MeshStandardMaterial({ color: 0x1c2230, roughness: 0.9 });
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
    const l = limb(T, 0.065, 0.72, jeans);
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
  // flashlight in the right hand, pointing forward
  const torch = new T.Group();
  arms[1].end.add(torch);
  const tube = new T.Mesh(new T.CylinderGeometry(0.02, 0.026, 0.2, 12), new T.MeshStandardMaterial({ color: 0x1a1a1c, roughness: 0.4, metalness: 0.6 }));
  tube.rotation.x = PI / 2;
  tube.position.z = -0.08;
  torch.add(tube);
  const lensMat = new T.MeshStandardMaterial({ color: 0x222222, emissive: 0xfff4dd, emissiveIntensity: 0 });
  const lens = new T.Mesh(new T.CircleGeometry(0.026, 16), lensMat);
  lens.position.z = -0.181;
  lens.rotation.y = PI;
  torch.add(lens);
  const tip = new T.Object3D();
  tip.position.z = -0.2;
  torch.add(tip);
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
      // the flashlight arm points where they look
      arms[1].sh.rotation.x = PI / 2 - 0.15 + pitch;
      headG.rotation.x = -pitch * 0.6;
      torch.rotation.x = -PI / 2 + 0.15;
      lensMat.emissiveIntensity = flags & 1 ? 8 : 0;
    },
    tint(b) { tag.material.opacity = b; },
    dispose() {
      root.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) { if (o.material.map) o.material.map.dispose(); o.material.dispose(); } });
    },
  };
}
