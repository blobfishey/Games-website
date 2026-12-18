import { h, toast, confetti } from '../js/core/ui.js';
import { net, store } from '../js/core/net.js';
import { sound } from '../js/core/sound.js';
import { makePerson } from './people.js';
import { makeCap } from '../games/runfromverity/engine/wear.js';

const PI = Math.PI;
const W = 0.56;
const H = 0.42;
const LID = 0.1;
const NEAR = 16;
const GIVE_REACH = 2.4;
const PAPER = '#1d6e3a';
const RIBBON = 0xe8b730;
const CONFETTI = ['#ff4d5e', '#ffd34d', '#4de08a', '#4db8ff', '#b07dff', '#ffffff', '#0038b8'];
const reduced = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

const FULL = { untie: 0.9, burst: 1.0, capUp: 1.25, capTop: 2.15, capOn: 2.85, spin: 3.0, spinEnd: 3.75, banner: 3.1, fade: 4.6, end: 6.4 };
const SHORT = { untie: 0.25, burst: 0.3, capUp: 0.45, capTop: 0.45, capOn: 0.7, spin: 0.85, spinEnd: 0.85, banner: 0.6, fade: 1.6, end: 2.4 };

sound.define('giftdrop', (tone, noise) => {
  noise({ dur: 0.18, gain: 0.22, filterFrom: 900, filterTo: 120 });
  tone({ freq: 150, type: 'sine', dur: 0.16, gain: 0.25, slideTo: 70 });
});
sound.define('giftuntie', (tone, noise) => {
  for (let i = 0; i < 5; i++) noise({ dur: 0.09, gain: 0.08, filterFrom: 5200, filterTo: 1800, delay: i * 0.12 });
  tone({ freq: 880, type: 'triangle', dur: 0.1, gain: 0.06, delay: 0.55 });
});
sound.define('giftpop', (tone, noise) => {
  noise({ dur: 0.35, gain: 0.55, filterFrom: 7000, filterTo: 400 });
  tone({ freq: 220, type: 'sine', dur: 0.25, gain: 0.35, slideTo: 90 });
  [784, 988, 1175, 1568, 1976].forEach((f, i) => tone({ freq: f, type: 'triangle', dur: 0.32, gain: 0.14, delay: 0.12 + i * 0.07 }));
});
sound.define('giftwear', (tone) => {
  [523, 659, 784, 1047].forEach((f, i) => tone({ freq: f, type: 'sine', dur: 0.22, gain: 0.12, delay: i * 0.06 }));
});

function canvasTexture(T, w, hgt, draw) {
  const c = document.createElement('canvas');
  c.width = w; c.height = hgt;
  draw(c.getContext('2d'), w, hgt);
  const t = new T.CanvasTexture(c);
  t.colorSpace = T.SRGBColorSpace;
  return t;
}

function star(g, x, y, r) {
  g.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = -PI / 2 + (i * PI) / 5;
    const rr = i % 2 ? r * 0.45 : r;
    if (i) g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); else g.moveTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
  }
  g.closePath();
  g.fill();
}

export function makeGiftBox(T) {
  const root = new T.Group();
  const paperTex = canvasTexture(T, 256, 256, (g, w) => {
    g.fillStyle = PAPER; g.fillRect(0, 0, w, w);
    g.fillStyle = 'rgba(255,255,255,0.10)';
    for (let i = -w; i < w * 2; i += 32) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i + w, w); g.lineTo(i + w + 12, w); g.lineTo(i + 12, 0); g.fill(); }
    g.fillStyle = '#f5cf55';
    for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) star(g, 32 + x * 64 + (y % 2) * 32, 32 + y * 64, 11);
    g.fillStyle = '#ffffff';
    for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) { g.beginPath(); g.arc(64 + x * 64 - (y % 2) * 32, 64 + y * 64, 3.5, 0, PI * 2); g.fill(); }
  });
  paperTex.wrapS = paperTex.wrapT = T.RepeatWrapping;
  const tagTex = canvasTexture(T, 192, 96, (g, w, hgt) => {
    g.fillStyle = '#fff8e6'; g.fillRect(0, 0, w, hgt);
    g.strokeStyle = '#c8102e'; g.lineWidth = 6; g.strokeRect(6, 6, w - 12, hgt - 12);
    g.fillStyle = '#7a1a12'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = '700 26px Fredoka, Nunito, system-ui, sans-serif';
    g.fillText('For you!', w / 2, hgt * 0.38);
    g.font = '600 18px Fredoka, Nunito, system-ui, sans-serif';
    g.fillText('from the Devs', w / 2, hgt * 0.7);
  });
  const paper = new T.MeshLambertMaterial({ color: 0xffffff, map: paperTex });
  const ribbon = new T.MeshLambertMaterial({ color: RIBBON, emissive: 0x3a2600 });
  const card = new T.MeshLambertMaterial({ color: 0xffffff, map: tagTex, side: T.DoubleSide });
  const string = new T.MeshBasicMaterial({ color: 0x8a2a1a });
  const mats = [paper, ribbon, card, string];

  const base = new T.Mesh(new T.BoxGeometry(W, H, W), paper);
  base.position.y = H / 2;
  root.add(base);
  const straps = new T.Group();
  for (const ry of [0, PI / 2]) {
    const band = new T.Mesh(new T.BoxGeometry(0.075, H + 0.004, W + 0.012), ribbon);
    band.rotation.y = ry;
    band.position.y = H / 2;
    straps.add(band);
  }
  root.add(straps);

  const lid = new T.Group();
  lid.position.y = H;
  root.add(lid);
  const lidBox = new T.Mesh(new T.BoxGeometry(W + 0.05, LID, W + 0.05), paper);
  lidBox.position.y = LID / 2 - 0.02;
  lid.add(lidBox);
  const lidStraps = new T.Group();
  for (const ry of [0, PI / 2]) {
    const band = new T.Mesh(new T.BoxGeometry(0.08, LID + 0.006, W + 0.062), ribbon);
    band.rotation.y = ry;
    band.position.y = LID / 2 - 0.02;
    lidStraps.add(band);
  }
  lid.add(lidStraps);

  const bow = new T.Group();
  bow.position.y = LID - 0.02;
  lid.add(bow);
  const loops = [];
  for (const [sx, ry] of [[-1, 0.2], [1, -0.2], [-1, PI / 2 + 0.2], [1, PI / 2 - 0.2]]) {
    const holder = new T.Group();
    holder.rotation.y = ry;
    const loop = new T.Mesh(new T.TorusGeometry(0.075, 0.022, 8, 18), ribbon);
    loop.scale.set(1, 0.72, 0.55);
    loop.position.set(sx * 0.07, 0.05, 0);
    loop.rotation.z = sx * 0.55;
    holder.add(loop);
    bow.add(holder);
    loops.push(loop);
  }
  const knot = new T.Mesh(new T.SphereGeometry(0.038, 12, 10), ribbon);
  knot.scale.set(1, 0.8, 1);
  knot.position.y = 0.025;
  bow.add(knot);
  const tails = [];
  for (const s of [-1, 1]) {
    const tail = new T.Mesh(new T.BoxGeometry(0.05, 0.006, 0.2), ribbon);
    tail.position.set(s * 0.05, 0.01, 0.09 * s);
    tail.rotation.set(0.25 * s, s * 0.6, 0);
    bow.add(tail);
    tails.push(tail);
  }

  const tag = new T.Group();
  tag.position.set(0.05, 0.01, -0.05);
  bow.add(tag);
  const cord = new T.Mesh(new T.CylinderGeometry(0.003, 0.003, 0.17, 4), string);
  cord.rotation.x = -1.0;
  cord.position.set(0, -0.02, -0.07);
  tag.add(cord);
  const label = new T.Mesh(new T.PlaneGeometry(0.13, 0.065), card);
  label.position.set(0.02, -0.07, -(W / 2 + 0.05) + 0.05);
  label.rotation.set(-0.15, PI, 0.12);
  tag.add(label);

  root.traverse((o) => { if (o.isMesh) o.castShadow = false; });
  return {
    root, base, straps, lid, bow, loops, tails, tag, lidStraps,
    reset() {
      lid.position.set(0, H, 0); lid.rotation.set(0, 0, 0); lid.visible = true;
      straps.scale.set(1, 1, 1); straps.visible = true; lidStraps.visible = true; lidStraps.scale.set(1, 1, 1);
      bow.scale.setScalar(1); bow.visible = true; bow.rotation.set(0, 0, 0);
      tag.visible = true; tag.position.set(0.05, 0.01, -0.05);
      for (const t of tails) t.visible = true;
      root.scale.setScalar(1);
      for (const m of mats) { m.transparent = false; m.opacity = 1; }
    },
    fade(k) {
      for (const m of mats) { m.transparent = k < 1; m.opacity = k; }
    },
    dispose() {
      root.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
      for (const m of mats) m.dispose();
      paperTex.dispose(); tagTex.dispose();
    },
  };
}

const dropY = (t) => {
  if (t < 0) return 2.6;
  const fall = 0.42;
  if (t < fall) return 2.6 * (1 - (t / fall) ** 2);
  let s = t - fall; let hgt = 0.32; let d = 0.32;
  for (let i = 0; i < 4; i++) {
    if (s < d) return 4 * hgt * (s / d) * (1 - s / d);
    s -= d; hgt *= 0.35; d *= 0.6;
  }
  return 0;
};

function glowTexture(T) {
  return canvasTexture(T, 128, 128, (g, w) => {
    const r = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2);
    r.addColorStop(0, 'rgba(255,250,220,1)');
    r.addColorStop(0.3, 'rgba(255,214,120,0.75)');
    r.addColorStop(1, 'rgba(255,180,60,0)');
    g.fillStyle = r; g.fillRect(0, 0, w, w);
  });
}

function makeConfetti(T, n = 150) {
  const geo = new T.PlaneGeometry(0.035, 0.055);
  const mat = new T.MeshBasicMaterial({ side: T.DoubleSide, transparent: true });
  const mesh = new T.InstancedMesh(geo, mat, n);
  mesh.frustumCulled = false;
  const c = new T.Color();
  const parts = [];
  for (let i = 0; i < n; i++) {
    mesh.setColorAt(i, c.set(CONFETTI[i % CONFETTI.length]));
    parts.push({ p: new T.Vector3(), v: new T.Vector3(), r: new T.Euler(), w: new T.Vector3() });
  }
  const m = new T.Matrix4();
  const q = new T.Quaternion();
  const one = new T.Vector3(1, 1, 1);
  const zero = new T.Matrix4().makeScale(0, 0, 0);
  let age = Infinity;
  for (let i = 0; i < n; i++) mesh.setMatrixAt(i, zero);
  return {
    mesh,
    burst(at, calm) {
      age = 0;
      for (const o of parts) {
        const a = Math.random() * PI * 2; const s = calm ? 0.6 + Math.random() * 0.8 : 1 + Math.random() * 2.2;
        o.p.copy(at).add({ x: (Math.random() - 0.5) * 0.3, y: 0, z: (Math.random() - 0.5) * 0.3 });
        o.v.set(Math.cos(a) * s, calm ? 1.5 + Math.random() : 3.4 + Math.random() * 2.8, Math.sin(a) * s);
        o.r.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
        o.w.set((Math.random() - 0.5) * 14, (Math.random() - 0.5) * 14, (Math.random() - 0.5) * 14);
      }
    },
    update(dt) {
      if (age === Infinity) return;
      age += dt;
      if (age > 4.2) { age = Infinity; for (let i = 0; i < n; i++) mesh.setMatrixAt(i, zero); mesh.instanceMatrix.needsUpdate = true; return; }
      mat.opacity = Math.min(1, (4.2 - age) / 0.8);
      parts.forEach((o, i) => {
        o.v.y -= 6.5 * dt;
        o.v.multiplyScalar(1 - Math.min(0.9, dt * (o.v.y < 0 ? 2.4 : 0.6)));
        o.p.addScaledVector(o.v, dt);
        if (o.p.y < 0.01) { o.p.y = 0.01; o.v.set(0, 0, 0); o.w.set(0, 0, 0); o.r.x = -PI / 2; }
        o.r.x += o.w.x * dt; o.r.y += o.w.y * dt; o.r.z += o.w.z * dt;
        mesh.setMatrixAt(i, m.compose(o.p, q.setFromEuler(o.r), one));
      });
      mesh.instanceMatrix.needsUpdate = true;
    },
    dispose() { geo.dispose(); mat.dispose(); mesh.dispose(); },
  };
}

function banner(text, sub, big) {
  const el = h(`div.hub-gift-banner${big ? '.big' : ''}`, h('b', text), sub ? h('span', sub) : null);
  document.body.append(el);
  requestAnimationFrame(() => el.classList.add('on'));
  setTimeout(() => { el.classList.remove('on'); setTimeout(() => el.remove(), 600); }, big ? 5200 : 3800);
  return el;
}

export function buildGift(ctx) {
  const { stage, T, room } = ctx;
  const scene = room.group;
  const boxes = new Map();
  const reveals = [];
  const glowTex = glowTexture(T);
  const V = new T.Vector3();
  const V2 = new T.Vector3();
  let mine = null;
  let opening = false;
  let busy = false;

  const lit = (obj) => stage.light.adopt(obj);

  function newBox() {
    const box = makeGiftBox(T);
    scene.add(box.root);
    lit(box.root);
    return box;
  }

  function dropBox(rec) {
    rec.born = stage.sync.now();
    rec.landed = false;
  }

  function placeMine() {
    const yaw = stage.controls.look.yaw;
    const fx = -Math.sin(yaw); const fz = -Math.cos(yaw);
    const x = stage.player.x + fx * 1.25; const z = stage.player.z + fz * 1.25;
    return { x, z, yaw };
  }

  const openSpot = {
    x: 0, y: 0.6, z: 0, r: 2.2, label: '🎁 Press E to open your gift',
    when: () => Boolean(mine && !opening && !busy),
    use: () => open(),
  };
  const giveSpot = {
    x: 0, y: 1.2, z: 0, r: GIVE_REACH, label: '🎁 Give a gift', target: null,
    when: () => Boolean(store.state.developer && giveSpot.target && !busy),
    use: () => give(giveSpot.target),
  };
  stage.world.spots.add(openSpot);
  stage.world.spots.add(giveSpot);

  async function give(o) {
    if (!o || busy) return;
    busy = true;
    const res = await net.request('gift:give', { to: o.id }, 5000);
    busy = false;
    if (!res || !res.ok) { toast((res && res.error) || 'The gift didn\'t go.', 'error'); return; }
    if (res.already === 'waiting') toast(`🎁 ${res.name} already has a gift waiting.`, 'info');
    else if (res.already === 'open') toast(`🎁 ${res.name} already has everything today.`, 'info');
    else { sound.play('click'); toast(`🎁 You gave ${res.name} a gift!`, 'success'); }
  }

  async function open() {
    if (!mine || opening || busy) return;
    busy = true;
    const res = await net.request('gift:open', {}, 6000);
    busy = false;
    if (!res || !res.ok) { toast((res && res.error) || 'The gift wouldn\'t open.', 'error'); return; }
    if (res.wallet) store.set({ wallet: res.wallet });
    opening = true;
    const box = mine.box;
    reveal({ box, at: { x: mine.x, z: mine.z }, yaw: mine.yaw, me: true, from: res.from });
    mine = null;
  }

  function myLook() {
    const p = store.state.profile || {};
    const skins = (store.state.wallet && store.state.wallet.skins && store.state.wallet.skins.runfromverity) || {};
    return { name: p.name || 'You', color: p.color, elf: Boolean(skins.elf && skins.elf.on), crown: Boolean(skins.crown && skins.crown.on), shirt: Boolean(skins.flagshirt && skins.flagshirt.on), cap: Boolean(skins.magacap && skins.magacap.on), staff: false };
  }

  function reveal({ box, at, yaw, me = false, other = null, from = null }) {
    const S = reduced() ? SHORT : FULL;
    const near = me || Math.hypot(at.x - stage.player.x, at.z - stage.player.z) < NEAR;
    let person = other ? other.person : null;
    let you = null;
    if (me && S === FULL) {
      you = makePerson(T, myLook());
      you.root.position.set(stage.player.x, stage.player.y, stage.player.z);
      you.root.rotation.y = Math.atan2(stage.player.x - at.x, stage.player.z - at.z);
      scene.add(you.root);
      lit(you.root);
      person = you;
    }
    if (person) { person.veil('cap', true); person.veil('shirt', true); }
    const confettiFx = makeConfetti(T, reduced() ? 60 : 150);
    scene.add(confettiFx.mesh);
    const glow = new T.Sprite(new T.SpriteMaterial({ map: glowTex, transparent: true, depthWrite: false, blending: T.AdditiveBlending, opacity: 0 }));
    glow.position.set(at.x, H + 0.2, at.z);
    scene.add(glow);
    const beamMat = new T.MeshBasicMaterial({ color: 0xffe9a8, transparent: true, opacity: 0, depthWrite: false, blending: T.AdditiveBlending, side: T.DoubleSide });
    const beam = new T.Mesh(new T.CylinderGeometry(0.42, 0.18, 2.6, 18, 1, true), beamMat);
    beam.position.set(at.x, H + 1.3, at.z);
    scene.add(beam);
    const capHolder = new T.Group();
    const flying = makeCap(T, null, { headG: capHolder });
    flying.show(true);
    capHolder.visible = false;
    scene.add(capHolder);
    lit(capHolder);
    const lidV = new T.Vector3((Math.random() - 0.5) * 1.4, S === FULL ? 4.2 : 2.2, (Math.random() - 0.5) * 1.4);
    const lidW = new T.Vector3((Math.random() - 0.5) * 9, (Math.random() - 0.5) * 6, (Math.random() - 0.5) * 9);
    const lidP = new T.Vector3(0, H, 0);
    const capFrom = new T.Vector3(at.x, H + 0.1, at.z);
    const r = { t: 0, S, done: false, fired: new Set() };
    const once = (k, fn) => { if (!r.fired.has(k)) { r.fired.add(k); fn(); } };
    const head = () => {
      const fig = person && person.figure;
      if (!fig) return V.set(at.x, 1.8, at.z);
      fig.headG.updateWorldMatrix(true, false);
      return fig.headG.getWorldPosition(V);
    };
    const yawOf = () => (person ? person.root.rotation.y : yaw);
    let camFrom = null;
    if (me && S === FULL) {
      camFrom = { x: stage.engine.camera.position.x, y: stage.engine.camera.position.y, z: stage.engine.camera.position.z };
      const look = { pitch: stage.controls.look.pitch, yaw: stage.controls.look.yaw };
      const px = stage.player.x; const pz = stage.player.z;
      const dx = at.x - px; const dz = at.z - pz; const d = Math.hypot(dx, dz) || 1;
      const side = { x: -dz / d, z: dx / d };
      const shot = { x: px + (dx / d) * 2.9 + side.x * 1.6, y: 1.75, z: pz + (dz / d) * 2.9 + side.z * 1.6 };
      const aim = new T.Vector3();
      stage.drive(() => {
        const cam = stage.engine.camera;
        const t = r.t;
        const k = t < 0.8 ? ease(t / 0.8) : t > S.end - 0.7 ? 1 - ease((t - (S.end - 0.7)) / 0.7) : 1;
        const lift = t > S.capUp && t < S.capOn ? Math.sin(((t - S.capUp) / (S.capOn - S.capUp)) * PI) * 0.45 : 0;
        cam.position.set(camFrom.x + (shot.x - camFrom.x) * k, camFrom.y + (shot.y + lift - camFrom.y) * k, camFrom.z + (shot.z - camFrom.z) * k);
        aim.set(px + dx * 0.35, 1.05 + lift * 1.6, pz + dz * 0.35);
        const back = new T.Euler(look.pitch, look.yaw, 0, 'YXZ');
        cam.lookAt(aim);
        const q = cam.quaternion.clone();
        cam.quaternion.setFromEuler(back).slerp(q, k);
        if (you) you.update(0.016, 0);
      });
    }
    r.step = (dt) => {
      r.t += dt;
      const t = r.t;
      const u = Math.min(1, t / S.untie);
      box.straps.scale.set(1, Math.max(0.001, 1 - u), 1);
      box.lidStraps.scale.set(1, 1, Math.max(0.001, 1 - u));
      box.bow.scale.setScalar(Math.max(0.001, 1 - u * 0.9));
      box.bow.rotation.y = u * 2.4;
      if (u >= 1) { box.straps.visible = false; box.lidStraps.visible = false; box.bow.visible = false; }
      if (t < S.untie) box.tag.position.y = 0.01 - u * 0.4;
      else box.tag.visible = false;
      if (t < 0.05) once('untie', () => { if (near) sound.play('giftuntie'); });
      if (t >= S.burst) {
        once('burst', () => {
          if (near) sound.play('giftpop');
          confettiFx.burst(V2.set(at.x, H + 0.15, at.z), S !== FULL);
          if (me) confetti({ count: 140, originY: 0.45 });
        });
        const s = t - S.burst;
        lidV.y -= 9.8 * dt;
        lidP.addScaledVector(lidV, dt);
        if (lidP.y < 0.05) { lidP.y = 0.05; lidV.set(0, 0, 0); lidW.multiplyScalar(Math.max(0, 1 - dt * 6)); }
        box.lid.position.copy(lidP);
        box.lid.rotation.x += lidW.x * dt; box.lid.rotation.y += lidW.y * dt; box.lid.rotation.z += lidW.z * dt;
        const g = Math.max(0, Math.min(1, s / 0.25)) * Math.max(0, Math.min(1, (S.fade + 0.6 - t) / 1.2));
        glow.material.opacity = g;
        glow.scale.setScalar(0.6 + g * 1.4 + Math.sin(t * 9) * 0.05);
        beamMat.opacity = g * 0.32;
        beam.scale.set(1, 0.3 + Math.min(1, s / 0.5) * 0.7, 1);
      }
      if (t >= S.capUp && t < S.capOn && S === FULL) {
        capHolder.visible = true;
        const hp = head();
        if (S === FULL) {
          if (t < S.capTop) {
            const k = ease((t - S.capUp) / (S.capTop - S.capUp));
            capHolder.position.set(capFrom.x + (hp.x - capFrom.x) * k * 0.6, capFrom.y + 2.1 * k, capFrom.z + (hp.z - capFrom.z) * k * 0.6);
            capHolder.rotation.set(0, yawOf() + k * PI * 4, Math.sin(k * PI) * 0.6);
          } else {
            const k = (t - S.capTop) / (S.capOn - S.capTop);
            const top = { x: capFrom.x + (hp.x - capFrom.x) * 0.6, y: capFrom.y + 2.1, z: capFrom.z + (hp.z - capFrom.z) * 0.6 };
            const kk = k * k;
            capHolder.position.set(top.x + (hp.x - top.x) * kk, top.y + (hp.y - top.y) * kk, top.z + (hp.z - top.z) * kk);
            capHolder.rotation.set(0, yawOf() + (1 - k) * PI * 0.5, 0);
          }
        }
      }
      if (t >= S.capOn) once('cap', () => {
        capHolder.visible = false;
        if (person) person.veil('cap', false);
        if (near) sound.play('giftwear');
      });
      if (person && t >= S.spin && t < S.spinEnd + 0.05 && S === FULL) {
        const k = Math.min(1, (t - S.spin) / (S.spinEnd - S.spin));
        person.inner.rotation.y = ease(k) * PI * 2;
        if (k > 0.5) once('shirt', () => { person.veil('shirt', false); if (near) sound.play('giftwear'); });
      }
      if (t >= S.spinEnd) once('shirt', () => { if (person) person.veil('shirt', false); });
      if (t >= S.banner) once('banner', () => {
        if (me) banner('🎁 Everything is yours until midnight!', 'Every gun, part, upgrade and Verity type, today only. The flag shirt and the MAGA cap are yours to keep.', true);
        else if (near && other) banner(`🎁 ${other.name || 'Someone'} has everything until midnight!`, from ? `A gift from ${from}` : null, false);
      });
      if (t >= S.fade) {
        const k = Math.max(0, 1 - (t - S.fade) / 0.9);
        box.fade(k);
        box.root.scale.setScalar(0.4 + 0.6 * k);
        if (k <= 0) box.root.visible = false;
      }
      if (t >= S.end) r.finish();
    };
    r.finish = () => {
      if (r.done) return;
      r.done = true;
      if (me && camFrom) stage.drive(null);
      if (person) { person.veil('cap', false); person.veil('shirt', false); }
      if (you) { you.dispose(); }
      for (const o of [glow, beam, capHolder]) scene.remove(o);
      scene.remove(confettiFx.mesh);
      confettiFx.dispose();
      glow.material.dispose(); beam.geometry.dispose(); beamMat.dispose();
      capHolder.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
      for (const m of flying.materials) m.dispose();
      for (const tx of flying.textures) tx.dispose();
      scene.remove(box.root);
      box.dispose();
      if (me) opening = false;
    };
    r.confetti = confettiFx;
    if (other) other.revealing = r;
    reveals.push(r);
    return r;
  }

  const ease = (k) => (k <= 0 ? 0 : k >= 1 ? 1 : k * k * (3 - 2 * k));

  stage.onDispose(stage.sync.on('gft.give', (d, from) => {
    if (!from) return;
    const rec = boxes.get(from.id);
    if (rec) dropBox(rec);
  }));
  stage.onDispose(stage.sync.on('gft.open', (d, from) => {
    if (!from) return;
    let rec = boxes.get(from.id);
    if (!rec) {
      const yaw = from.person.root.rotation.y;
      rec = { box: newBox(), x: from.x - Math.sin(yaw) * 0.9, z: from.z - Math.cos(yaw) * 0.9, born: -10, landed: true };
      rec.box.root.position.set(rec.x, 0, rec.z);
    }
    boxes.delete(from.id);
    reveal({ box: rec.box, at: { x: rec.x, z: rec.z }, yaw: from.person.root.rotation.y, other: from });
  }));

  let seenGift = false;
  stage.onDispose(stage.engine.onUpdate((dt) => {
    const now = stage.sync.now();
    const w = store.state.wallet;
    const waiting = Boolean(w && w.giftbox) && !opening;
    if (waiting && !mine) {
      const spot = placeMine();
      mine = { ...spot, box: newBox(), born: now, landed: false };
      mine.box.root.position.set(mine.x, dropY(0), mine.z);
      mine.box.root.rotation.y = spot.yaw;
      if (!seenGift) toast(`🎁 ${w.giftbox.from ? `${w.giftbox.from} sent you a gift` : 'A gift for you'}! Walk up to it and press E to open it.`, 'success', 6000);
      seenGift = true;
    } else if (!waiting && mine && !opening) {
      scene.remove(mine.box.root); mine.box.dispose(); mine = null;
    }
    if (mine) {
      const t = now - mine.born;
      mine.box.root.position.y = dropY(t);
      if (!mine.landed && t > 0.42) { mine.landed = true; sound.play('giftdrop'); }
      openSpot.x = mine.x; openSpot.z = mine.z;
    }

    const others = stage.presence.others;
    for (const [id, rec] of boxes) {
      const o = others.get(id);
      if (!o || !o.person.look || !o.person.look.gift) { scene.remove(rec.box.root); rec.box.dispose(); boxes.delete(id); }
    }
    let best = null; let bestD = Infinity;
    const yaw = stage.controls.look.yaw;
    const fx = -Math.sin(yaw); const fz = -Math.cos(yaw);
    for (const o of others.values()) {
      const at = o.person.root.position;
      if (o.person.look && o.person.look.gift && !boxes.has(o.id) && !(o.revealing && !o.revealing.done)) {
        const ry = o.person.root.rotation.y;
        const rec = { box: newBox(), x: at.x - Math.sin(ry) * 0.9, z: at.z - Math.cos(ry) * 0.9, born: now, landed: false };
        rec.box.root.position.set(rec.x, dropY(0), rec.z);
        boxes.set(o.id, rec);
      }
      const rec = boxes.get(o.id);
      if (rec) {
        const ry = o.person.root.rotation.y;
        const tx = at.x - Math.sin(ry) * 0.9; const tz = at.z - Math.cos(ry) * 0.9;
        const k = Math.min(1, dt * 3);
        rec.x += (tx - rec.x) * k; rec.z += (tz - rec.z) * k;
        const t = now - rec.born;
        rec.box.root.position.set(rec.x, dropY(t), rec.z);
        rec.box.root.rotation.y = ry;
        if (!rec.landed && t > 0.42) { rec.landed = true; if (Math.hypot(rec.x - stage.player.x, rec.z - stage.player.z) < NEAR) sound.play('giftdrop'); }
      }
      if (store.state.developer && !o.person.look?.gift) {
        const dx = at.x - stage.player.x; const dz = at.z - stage.player.z;
        const d = Math.hypot(dx, dz);
        if (d < GIVE_REACH && (dx * fx + dz * fz) / (d || 1) > 0.5 && d < bestD) { best = o; bestD = d; }
      }
    }
    giveSpot.target = best;
    if (best) {
      giveSpot.x = best.person.root.position.x; giveSpot.z = best.person.root.position.z;
      giveSpot.label = `🎁 Give ${best.name || 'them'} a gift`;
    }

    for (let i = reveals.length - 1; i >= 0; i--) {
      const r = reveals[i];
      if (!r.done) {
        try { r.step(Math.min(dt, 0.05)); r.confetti.update(Math.min(dt, 0.05)); } catch (err) { console.warn('gift', err); r.finish(); }
      }
      if (r.done) reveals.splice(i, 1);
    }
  }));

  stage.onDispose(() => {
    stage.world.spots.delete(openSpot);
    stage.world.spots.delete(giveSpot);
    for (const r of reveals) r.finish();
    for (const rec of boxes.values()) rec.box.dispose();
    if (mine) mine.box.dispose();
    glowTex.dispose();
  });

  stage.gift = { open, give, reveal, get mine() { return mine; }, boxes, reveals };
  return stage.gift;
}
