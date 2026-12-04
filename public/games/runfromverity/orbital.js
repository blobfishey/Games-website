// Run from Verity — the orbital strike cannon, as everyone sees it.
//
// Someone paints a spot (the server says where, and when it lands). A targeting ring locks on round it, spinning
// in, while six thin beams find it from the sky at different angles, burning through the ceiling and spiralling in.
// They thicken; the floor glows; the hum climbs. Then everything comes down at once: a column of white light,
// the six beams flaring, a dome of energy, a flash that whites out anyone looking, a shockwave across the carpet,
// the walls round it blown to pieces (the server takes them out of the level), dust, embers, and a scorched
// crater left on the floor and the ceiling.

import * as M from './engine/maze.js';

const BEAMS = 6;
const SKY = 34; // how high the beams come from
const CYAN = [0.35, 2.4, 3.4];
const lookUp = (T) => new T.Vector3(0, 1, 0);

function beamMaterial(T, color) {
  return new T.ShaderMaterial({
    uniforms: { uColor: { value: new T.Color(...color) }, uAlpha: { value: 0 }, uTime: { value: 0 }, uCore: { value: 1 } },
    vertexShader: `varying vec2 vUv; varying vec3 vN; varying vec3 vV;
      void main(){ vUv = uv; vec4 wp = modelMatrix * vec4(position, 1.0); vN = normalize(mat3(modelMatrix) * normal); vV = normalize(cameraPosition - wp.xyz); gl_Position = projectionMatrix * viewMatrix * wp; }`,
    fragmentShader: `uniform vec3 uColor; uniform float uAlpha; uniform float uTime; uniform float uCore; varying vec2 vUv; varying vec3 vN; varying vec3 vV;
      void main(){
        float f = abs(dot(normalize(vN), normalize(vV)));
        float core = pow(f, 5.0) * uCore;
        float glow = pow(f, 1.3);
        float flow = 0.78 + 0.22 * sin(vUv.y * 70.0 - uTime * 46.0) * sin(vUv.y * 13.0 + uTime * 9.0);
        vec3 col = (uColor * glow * 1.5 + vec3(1.0) * core * 3.2) * flow;
        gl_FragColor = vec4(col * uAlpha, 1.0);
      }`,
    transparent: true, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide, fog: false,
  });
}

function glowMat(T, color, opacity = 1) {
  return new T.MeshBasicMaterial({ color: new T.Color(...color), transparent: true, opacity, blending: T.AdditiveBlending, depthWrite: false, fog: false, side: T.DoubleSide });
}

/** A radial texture: scorch (dark) or glow (light). */
function radial(T, stops) {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  for (const [at, col] of stops) gr.addColorStop(at, col);
  g.fillStyle = gr;
  g.fillRect(0, 0, 128, 128);
  // cracks and soot
  if (stops.dark) {
    g.strokeStyle = 'rgba(10,6,2,0.55)';
    for (let k = 0; k < 14; k++) {
      g.lineWidth = 1 + Math.random() * 2;
      g.beginPath();
      let x = 64; let y = 64; const a = Math.random() * Math.PI * 2;
      g.moveTo(x, y);
      for (let s = 0; s < 6; s++) { x += Math.cos(a + (Math.random() - 0.5)) * 9; y += Math.sin(a + (Math.random() - 0.5)) * 9; g.lineTo(x, y); }
      g.stroke();
    }
  }
  const t = new T.CanvasTexture(c);
  t.colorSpace = T.SRGBColorSpace;
  return t;
}

export class OrbitalFx {
  constructor(game) {
    const T = this.T = game.T;
    this.g = game;
    this.strikes = new Map();
    this.debris = [];
    this.marks = [];
    this.statics = []; // rubble that stays
    this.piles = 0;
    this.falls = []; // dust falling from the ceiling
    this.cyl = new T.CylinderGeometry(1, 1, 1, 14, 1, true);
    this.ring = new T.RingGeometry(0.86, 1, 64);
    this.thin = new T.RingGeometry(0.97, 1, 64);
    this.disc = new T.CircleGeometry(1, 40);
    this.dome = new T.SphereGeometry(1, 28, 14, 0, Math.PI * 2, 0, Math.PI / 2);
    this.chunk = new T.BoxGeometry(1, 1, 1);
    this.dashes = (() => {
      const g = new T.BufferGeometry();
      const pos = []; const idx = [];
      for (let k = 0; k < 12; k++) {
        const a0 = (k / 12) * Math.PI * 2; const a1 = a0 + 0.3;
        const b = pos.length / 3;
        for (const [a, r] of [[a0, 0.7], [a1, 0.7], [a1, 0.76], [a0, 0.76]]) pos.push(Math.cos(a) * r, Math.sin(a) * r, 0);
        idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
      }
      g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
      g.setIndex(idx);
      return g;
    })();
    this.scorchTex = radial(T, Object.assign([[0, 'rgba(8,5,2,0.95)'], [0.45, 'rgba(26,16,8,0.85)'], [0.75, 'rgba(40,26,12,0.4)'], [1, 'rgba(40,26,12,0)']], { dark: true }));
    this.emberTex = radial(T, [[0, 'rgba(255,255,255,0)'], [0.55, 'rgba(255,170,60,0)'], [0.72, 'rgba(255,150,40,0.9)'], [0.86, 'rgba(255,90,20,0.5)'], [1, 'rgba(255,60,10,0)']]);
    // (rubble from this level's walls: its own wallpaper, concrete or brick)
    const wp = game.lib.get('wall');
    const lv = game.levelId || 'level0';
    this.chunkMat = new T.MeshStandardMaterial({ map: wp.map, roughness: 1, color: lv === 'level0' ? 0xe8dca8 : 0xd8d4cc });
    this.pillarMat = new T.MeshStandardMaterial({ color: { level0: 0xb8ab7c, level1: 0x8d8c86, level2: 0x4a4038, level3: 0x6a3a28, level5: 0x6b2a24 }[lv] || 0xb8ab7c, roughness: 1 });
    // one light for every strike (lights coming and going would make every material rebuild)
    this.light = new T.PointLight(0xbff4ff, 0, 34, 1.4);
    this.light.position.set(0, -50, 0);
    game.scene.add(this.light);
  }

  /** A strike was called: s = { id, by, x, z, at, delay, radius, spin }. */
  add(s) {
    if (this.strikes.has(s.id)) return;
    const T = this.T;
    const root = new T.Group();
    root.position.set(s.x, 0, s.z);
    this.g.scene.add(root);
    const R = s.radius || 4.6;
    const mk = (geo, mat) => { const m = new T.Mesh(geo, mat); m.frustumCulled = false; root.add(m); return m; };
    // the lock on the floor
    const reticle = new T.Group(); reticle.rotation.x = -Math.PI / 2; reticle.position.y = 0.03; root.add(reticle);
    const ringA = new T.Mesh(this.ring, glowMat(T, CYAN, 0)); reticle.add(ringA);
    const ringB = new T.Mesh(this.thin, glowMat(T, CYAN, 0)); reticle.add(ringB);
    const dash = new T.Mesh(this.dashes, glowMat(T, [3, 0.5, 0.3], 0)); reticle.add(dash);
    const cross = [0, 1, 2, 3].map((k) => {
      const m = new T.Mesh(new T.PlaneGeometry(0.06, 0.9), glowMat(T, CYAN, 0));
      m.rotation.z = (k * Math.PI) / 2; m.position.set(Math.sin((k * Math.PI) / 2) * 0.85, Math.cos((k * Math.PI) / 2) * 0.85, 0);
      reticle.add(m); return m;
    });
    const floorGlow = new T.Mesh(this.disc, glowMat(T, [0.3, 1.4, 2], 0)); floorGlow.rotation.x = -Math.PI / 2; floorGlow.position.y = 0.025; root.add(floorGlow);
    // the six beams, each from its own point in the sky, and the spots where they burn through the ceiling
    const beams = []; const burns = [];
    for (let k = 0; k < BEAMS; k++) {
      const a = (s.spin || 0) + (k / BEAMS) * Math.PI * 2;
      const tilt = 0.32 + (k % 2) * 0.16; // some steeper than others
      const from = new T.Vector3(Math.cos(a) * SKY * tilt, SKY, Math.sin(a) * SKY * tilt);
      const m = mk(this.cyl, beamMaterial(T, CYAN));
      beams.push({ m, from, a });
      const b = new T.Mesh(this.disc, glowMat(T, [3, 1.6, 0.6], 0)); b.rotation.x = Math.PI / 2; root.add(b);
      burns.push(b);
    }
    // the column, its glow, the dome, the shockwave, the hole in the ceiling
    const core = mk(this.cyl, beamMaterial(T, [1.2, 2.8, 3.6]));
    const halo = mk(this.cyl, beamMaterial(T, CYAN));
    halo.material.uniforms.uCore.value = 0;
    const dome = mk(this.dome, beamMaterial(T, [0.8, 2.2, 3.2]));
    dome.material.uniforms.uCore.value = 0.4;
    const shock = new T.Mesh(this.ring, glowMat(T, [2.6, 3, 3.4], 0)); shock.rotation.x = -Math.PI / 2; shock.position.y = 0.05; root.add(shock);
    const hole = new T.Mesh(this.disc, glowMat(T, [4, 3.4, 2.6], 0)); hole.rotation.x = Math.PI / 2; hole.position.y = this.g.ceil - 0.02; root.add(hole);
    for (const m of [core, halo, dome]) m.visible = false;
    const st = { ...s, R, root, reticle, ringA, ringB, dash, cross, floorGlow, beams, burns, core, halo, dome, shock, hole, landed: null, t: 0, sounded: false };
    this.strikes.set(s.id, st);
    const A = this.g.audio;
    if (A) A.orbitalCharge([s.x, 1.5, s.z], Math.max(0.3, (s.at - this.g.ctx.serverNow()) / 1000), this.g.muffle([s.x, 1.5, s.z]));
    if (s.by === this.g.ctx.me) { if (A) A.orbitalLock(); this.g.message('🛰️ Target painted. The sky is opening…', 1800, 'good'); } else if (this.g.camDist([s.x, 1, s.z]) < 20) this.g.warn(this.g.fun ? '🎆 Sparkles coming down from above! Step clear.' : 'Something is coming down from above. GET CLEAR.', 1800);
  }

  /** It landed (the server says: and whether he was in it, and which walls are gone). */
  land(p) {
    let st = this.strikes.get(p.id);
    if (!st) { this.add({ ...p, at: this.g.ctx.serverNow(), radius: 4.6 }); st = this.strikes.get(p.id); }
    st.landed = this.g.time;
    const T = this.T; const game = this.g;
    const at = [p.x, 0.6, p.z];
    const A = game.audio;
    if (A) A.orbitalImpact([p.x, 1.2, p.z], game.muffle([p.x, 1.2, p.z]));
    // the flash, the shake: worse the closer you are (and if you can see it)
    const d = game.camDist([p.x, 1.2, p.z]);
    const seen = game.muffle([p.x, 1.2, p.z]) === 0;
    game.flash = Math.max(game.flash, seen ? Math.max(0.25, 1 - d / 26) : Math.max(0, 0.35 - d / 40));
    game.shake = Math.max(game.shake, Math.max(0.15, 1.3 - d / 18));
    game.glitch = Math.max(game.glitch, d < 14 ? 0.7 : 0.25);
    game.orbitTint = Math.max(game.orbitTint || 0, Math.max(0.15, 0.7 - d / 30));
    // sparks and embers, dust
    game.addSparks(at, 40, game.sparkMat);
    for (let k = 0; k < 10; k++) {
      const a = Math.random() * Math.PI * 2; const r = Math.random() * st.R * 0.7;
      const puff = new T.Sprite(game.dustMat.clone());
      puff.position.set(p.x + Math.cos(a) * r, 0.3 + Math.random() * 1.6, p.z + Math.sin(a) * r);
      puff.scale.setScalar(0.6);
      game.scene.add(puff);
      game.fx.push({ m: puff, life: 2.2 + Math.random() * 1.2, t: 0, kind: 'puff', big: true });
    }
    // the walls it took: in pieces
    this.shatter(p.walls || {}, p.x, p.z, 1);
    if (game.fun) { game.funConfetti([p.x, 1.2, p.z], 80, 2.4, true); return; } // (🌈 Fun mode: a burst of confetti and stars, nothing scorched)
    // the crater: scorched floor, a glowing rim that cools, and a hole burned in the ceiling
    this.scorch(p.x, p.z, st.R * 0.75);
    this.scorch(p.x, p.z, st.R * 0.45, true);
  }

  /** A scorch mark, with a glowing rim that cools: on the floor (or, up: on the ceiling). Any blast's. */
  scorch(x, z, rad, up = false) {
    const T = this.T; const game = this.g;
    if (game.fun) return; // (🌈 Fun mode: nothing's ever charred)
    const y = up ? this.g.ceil - 0.014 : 0.014;
    const sc = new T.Mesh(this.disc, new T.MeshBasicMaterial({ map: this.scorchTex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }));
    sc.rotation.x = up ? Math.PI / 2 : -Math.PI / 2; sc.position.set(x, y, z); sc.scale.setScalar(rad);
    const em = new T.Mesh(this.disc, new T.MeshBasicMaterial({ map: this.emberTex, transparent: true, depthWrite: false, blending: T.AdditiveBlending, color: new T.Color(2.2, 1.4, 0.8), polygonOffset: true, polygonOffsetFactor: -3 }));
    em.rotation.copy(sc.rotation); em.position.set(x, y + (up ? -0.002 : 0.002), z); em.scale.setScalar(rad * 1.05);
    game.scene.add(sc, em);
    this.marks.push({ sc, em, t: 0 });
    while (this.marks.length > 12) { const o = this.marks.shift(); game.scene.remove(o.sc, o.em); o.sc.material.dispose(); o.em.material.dispose(); }
  }

  /** Where walls ({ h, v, p }: wall and pillar indices) stood: [x0, z0, x1, z1, pillar] for each. */
  pieces(walls) {
    const cols = this.g.map.cols; const out = [];
    for (const i of walls.h || []) { const r = Math.floor(i / cols); const c = i - r * cols; out.push([c * M.CELL, r * M.CELL, (c + 1) * M.CELL, r * M.CELL, false]); }
    for (const i of walls.v || []) { const r = Math.floor(i / (cols + 1)); const c = i - r * (cols + 1); out.push([c * M.CELL, r * M.CELL, c * M.CELL, (r + 1) * M.CELL, false]); }
    for (const i of walls.p || []) { const r = Math.floor(i / (cols + 1)); const c = i - r * (cols + 1); out.push([c * M.CELL, r * M.CELL, c * M.CELL, r * M.CELL, true]); }
    return out;
  }

  chunkAt(x, y, z, pillar, big = 1) {
    const m = new this.T.Mesh(this.chunk, pillar ? this.pillarMat : this.chunkMat);
    const sz = (0.1 + Math.random() * 0.32) * big;
    m.scale.set(sz * (0.6 + Math.random()), sz * (0.5 + Math.random() * 0.8), sz * 0.4 + 0.05);
    m.position.set(x, y, z);
    m.rotation.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
    m.castShadow = true;
    this.g.scene.add(m);
    return m;
  }

  /** Walls blown apart from (cx, cz): chunks flying outward, tumbling, bouncing, then crumbling away. */
  shatter(walls, cx, cz, power = 1) {
    for (const [x0, z0, x1, z1, pillar] of this.pieces(walls)) {
      for (let k = 0; k < (pillar ? 6 : 9) && this.debris.length < 160; k++) {
        const u = Math.random();
        const x = x0 + (x1 - x0) * u; const z = z0 + (z1 - z0) * u;
        const m = this.chunkAt(x, 0.3 + Math.random() * 2.5, z, pillar);
        const dx = x - cx; const dz = z - cz; const dl = Math.hypot(dx, dz) || 1;
        const sp = (4 + Math.random() * 7) * power;
        this.debris.push({ m, v: [dx / dl * sp + (Math.random() - 0.5) * 3, (2 + Math.random() * 6) * Math.min(1, power + 0.3), dz / dl * sp + (Math.random() - 0.5) * 3], w: [(Math.random() - 0.5) * 14, (Math.random() - 0.5) * 14, (Math.random() - 0.5) * 14], t: 0, life: 6 + Math.random() * 3, h: m.scale.y / 2 });
      }
    }
  }

  /** Rubble lying where walls already came down (the Crumbling): it stays. */
  rubble(walls) {
    for (const [x0, z0, x1, z1, pillar] of this.pieces(walls)) {
      for (let k = 0; k < (pillar ? 3 : 5) && this.piles < 260; k++, this.piles++) {
        const u = Math.random();
        const off = (Math.random() - 0.5) * 1.2;
        const x = x0 + (x1 - x0) * u + (z0 === z1 ? 0 : off); const z = z0 + (z1 - z0) * u + (z0 === z1 ? off : 0);
        const m = this.chunkAt(x, 0, z, pillar, 0.8);
        m.position.y = m.scale.y * 0.4;
        m.rotation.x = (Math.random() - 0.5) * 0.6; m.rotation.z = (Math.random() - 0.5) * 0.6;
        m.receiveShadow = true;
        this.statics.push(m);
      }
    }
  }

  /** Bits of ceiling tile knocked down (a supply drop coming through). */
  tiles(x, z, n = 6) {
    for (let k = 0; k < n && this.debris.length < 160; k++) {
      const m = this.chunkAt(x + (Math.random() - 0.5) * 0.8, this.g.ceil - 0.1, z + (Math.random() - 0.5) * 0.8, true, 0.7);
      m.scale.y *= 0.25;
      this.debris.push({ m, v: [(Math.random() - 0.5) * 2, -0.5 - Math.random(), (Math.random() - 0.5) * 2], w: [(Math.random() - 0.5) * 8, (Math.random() - 0.5) * 8, (Math.random() - 0.5) * 8], t: 0, life: 5, h: m.scale.y / 2 });
    }
  }

  /** The ceiling about to come down (the Crumbling's rumble): dust and bits of tile falling. */
  dust(x, z, rad = 2.4, secs = 2.5) {
    const game = this.g; const T = this.T;
    for (let k = 0; k < 26; k++) {
      const a = Math.random() * Math.PI * 2; const r = Math.random() * rad;
      const s = new T.Sprite(game.dustMat.clone());
      s.position.set(x + Math.cos(a) * r, this.g.ceil - 0.05, z + Math.sin(a) * r);
      s.scale.setScalar(0.08 + Math.random() * 0.12);
      game.scene.add(s);
      this.falls.push({ m: s, t: -Math.random() * secs * 0.8, life: 1.6 + Math.random(), vy: 0 });
    }
  }

  update(dt, now) {
    const T = this.T;
    const tmp = this.tmpV || (this.tmpV = new T.Vector3());
    const up = this.up || (this.up = lookUp(T));
    let lightK = 0; let lightAt = null;
    for (const st of [...this.strikes.values()]) {
      st.t += dt;
      const charge = Math.min(1, Math.max(0, 1 - (st.at - now) / (st.delay || 1700)));
      const after = st.landed != null ? this.g.time - st.landed : -1;
      const R = st.R;
      const time = this.g.time;
      // the lock: rings closing in and spinning, the floor starting to glow
      const lockR = R * (1.7 - 0.7 * charge);
      const fadeOut = after < 0 ? 1 : Math.max(0, 1 - after / 0.5);
      st.reticle.scale.setScalar(lockR);
      st.reticle.rotation.z = time * (1.2 + charge * 5);
      st.ringA.material.opacity = (0.35 + charge * 0.65) * (0.75 + 0.25 * Math.sin(time * 18)) * fadeOut;
      st.ringB.material.opacity = 0.6 * fadeOut;
      st.ringB.scale.setScalar(1.25 - 0.25 * charge);
      st.dash.rotation.z = -time * 4;
      st.dash.material.opacity = (charge > 0.6 ? (Math.sin(time * 30) > 0 ? 1 : 0.2) : 0.6) * fadeOut;
      for (const c of st.cross) c.material.opacity = 0.8 * fadeOut;
      st.floorGlow.scale.setScalar(R * (0.3 + charge * 0.7));
      st.floorGlow.material.opacity = (charge * charge * 0.55 + (after >= 0 ? Math.max(0, 1 - after / 1.2) * 0.9 : 0)) * (0.8 + 0.2 * Math.sin(time * 25));
      // the six beams spiral in from the sky, thickening
      const width = after < 0 ? 0.015 + charge * charge * 0.13 : Math.max(0, 0.42 * (1 - after / 1.1));
      const alpha = after < 0 ? Math.min(1, st.t * 3) * (0.35 + charge * 0.65) : Math.max(0, 1 - after / 1.1) * 1.6;
      st.beams.forEach((b, k) => {
        const spiral = (1 - charge) * R * 1.4;
        const a = b.a + time * (0.6 + charge * 3) * (k % 2 ? 1 : -1);
        const to = tmp.set(Math.cos(a) * spiral, 0.02, Math.sin(a) * spiral);
        const dir = b.from.clone().sub(to);
        const len = dir.length();
        b.m.position.copy(to).addScaledVector(dir, 0.5);
        b.m.quaternion.setFromUnitVectors(up, dir.divideScalar(len));
        b.m.scale.set(width, len, width);
        b.m.material.uniforms.uAlpha.value = alpha;
        b.m.material.uniforms.uTime.value = time + k;
        // where it burns through the ceiling
        const k2 = (this.g.ceil - to.y) / (b.from.y - to.y);
        const burn = st.burns[k];
        burn.position.set(to.x + (b.from.x - to.x) * k2, this.g.ceil - 0.015, to.z + (b.from.z - to.z) * k2);
        burn.scale.setScalar(0.1 + charge * 0.35 + (after >= 0 ? 0.3 : 0));
        burn.material.opacity = (after < 0 ? charge : Math.max(0, 1 - after / 2)) * 0.9;
      });
      // it lands: the column, the dome, the shockwave, the ceiling white-hot
      if (after >= 0) {
        const grow = Math.min(1, after / 0.12);
        const fade = Math.max(0, 1 - Math.max(0, after - 0.25) / 1.1);
        st.core.visible = st.halo.visible = fade > 0;
        st.core.position.set(0, SKY / 2, 0); st.core.scale.set(R * 0.38 * grow * (0.6 + fade * 0.4), SKY, R * 0.38 * grow * (0.6 + fade * 0.4));
        st.core.material.uniforms.uAlpha.value = fade * 1.8;
        st.halo.position.set(0, SKY / 2, 0); st.halo.scale.set(R * 0.9 * grow, SKY, R * 0.9 * grow);
        st.halo.material.uniforms.uAlpha.value = fade * 0.5;
        for (const m of [st.core, st.halo]) m.material.uniforms.uTime.value = time;
        const dk = Math.min(1, after / 0.18);
        st.dome.visible = after < 0.9;
        st.dome.scale.setScalar(R * (0.3 + dk * 0.95));
        st.dome.material.uniforms.uAlpha.value = Math.max(0, 1 - after / 0.9) * 1.4;
        st.dome.material.uniforms.uTime.value = time;
        const sk = Math.min(1, after / 0.75);
        st.shock.scale.setScalar(R * (0.3 + sk * 3.4));
        st.shock.material.opacity = Math.max(0, 1 - sk) * 1.2;
        st.hole.scale.setScalar(R * 0.45);
        st.hole.material.opacity = Math.max(0, 1 - after / 1.6);
        if (after > 3) {
          this.g.scene.remove(st.root);
          st.root.traverse((o) => { if (o.material) o.material.dispose(); });
          this.strikes.delete(st.id);
          continue;
        }
      }
      // the one light: on whichever strike is brightest right now
      const k = after < 0 ? charge * charge * 30 : Math.max(0, 1 - after / 1.4) * 900 + 30 * Math.max(0, 1 - after / 3);
      if (k > lightK) { lightK = k; lightAt = st; }
    }
    if (lightAt) {
      this.light.position.set(lightAt.x, 1.6, lightAt.z);
      this.light.intensity = lightK * (0.85 + Math.random() * 0.3);
    } else this.light.intensity = 0;
    // the debris: flying, tumbling, bouncing, then sinking away
    for (const d of this.debris) {
      d.t += dt;
      const m = d.m;
      d.v[1] -= 9.8 * dt;
      m.position.x += d.v[0] * dt; m.position.y += d.v[1] * dt; m.position.z += d.v[2] * dt;
      m.rotation.x += d.w[0] * dt; m.rotation.y += d.w[1] * dt; m.rotation.z += d.w[2] * dt;
      if (m.position.y < d.h) {
        m.position.y = d.h;
        d.v[1] = Math.abs(d.v[1]) * 0.28; d.v[0] *= 0.55; d.v[2] *= 0.55;
        d.w = d.w.map((w) => w * 0.5);
      }
      if (m.position.y > this.g.ceil - d.h) { m.position.y = this.g.ceil - d.h; d.v[1] = -Math.abs(d.v[1]) * 0.3; }
      if (d.t > d.life - 1) m.position.y -= dt * 0.3; // (crumbling into the carpet)
      if (d.t > d.life) { this.g.scene.remove(m); d.dead = true; }
    }
    this.debris = this.debris.filter((d) => !d.dead);
    // dust drifting down from the ceiling
    for (const f of this.falls) {
      f.t += dt;
      if (f.t < 0) continue;
      f.vy = Math.min(2.2, f.vy + dt * 4);
      f.m.position.y = Math.max(0.02, f.m.position.y - f.vy * dt);
      f.m.position.x += Math.sin(f.t * 3 + f.life) * dt * 0.15;
      f.m.material.opacity = 0.55 * Math.max(0, 1 - f.t / f.life);
      if (f.t > f.life) { this.g.scene.remove(f.m); f.m.material.dispose(); f.dead = true; }
    }
    this.falls = this.falls.filter((f) => !f.dead);
    // the crater cools
    for (const mk of this.marks) {
      mk.t += dt;
      mk.em.material.opacity = Math.max(0, 1 - mk.t / 6) * (0.8 + 0.2 * Math.sin(mk.t * 9));
    }
  }

  /** A new floor (the elevator: client.js newFloor): everything from the last one goes (strikes, rubble, scorches). */
  clear() {
    const sc = this.g.scene;
    for (const st of this.strikes.values()) sc.remove(st.root);
    for (const d of this.debris) sc.remove(d.m);
    for (const mk of this.marks) { sc.remove(mk.sc, mk.em); mk.sc.material.dispose(); mk.em.material.dispose(); }
    for (const m of this.statics) sc.remove(m);
    for (const f of this.falls) sc.remove(f.m);
    this.strikes.clear(); this.debris = []; this.marks = []; this.statics = []; this.falls = []; this.piles = 0;
    this.light.intensity = 0;
  }

  dispose() {
    for (const st of this.strikes.values()) this.g.scene.remove(st.root);
    for (const d of this.debris) this.g.scene.remove(d.m);
    for (const mk of this.marks) this.g.scene.remove(mk.sc, mk.em);
    for (const m of this.statics) this.g.scene.remove(m);
    for (const f of this.falls) this.g.scene.remove(f.m);
    this.g.scene.remove(this.light);
    for (const g of [this.cyl, this.ring, this.thin, this.disc, this.dome, this.chunk, this.dashes]) g.dispose();
    this.scorchTex.dispose(); this.emberTex.dispose();
  }
}
