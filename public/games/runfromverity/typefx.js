import * as M from './engine/maze.js';
import { VTYPES, typeOf } from './engine/vtypes.js';
import { makeHider } from './engine/figures.js';
import { makeMonster } from '../verity/engine/monster.js';
import { makeVerity } from '../verity/engine/figures.js';
import { BALL_R } from '../verity/engine/office.js';
import { clipBody, clipMaterial, makeClip, setClip } from './engine/wallclip.js';
import { cellLit } from './engine/world.js';
import { ballAntlers, headAntlers } from './engine/wear.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerpAngle = (a, b, t) => { let d = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI; if (d < -Math.PI) d += Math.PI * 2; return a + d * t; };
const lookDir = (yaw) => [-Math.sin(yaw), 0, -Math.cos(yaw)];

/**
 * How each type looks: skin (his own, Verity's, is × his yellow skin texture; the others are × a grey copy of it, so
 * their colour comes out true) and its sheen; eyes (an emissive glow, or null: black); ball [colour, glow, sheen];
 * glow: the light round him now and then (null: none); mark: which marking; fat: [× how wide his body is, × how deep];
 * thick: × his arms and legs.
 */
const LOOK = {
  verity: { skin: 0xc9b58c, sheen: 0xc8b080, eye: null, ball: [0xf2bf10, 0xffb400, 0xfff2a0], glow: null, mark: null },
  lovity: { skin: 0xf59ac6, sheen: 0xffc6dc, eye: null, ball: [0xff7ab8, 0xff4aa0, 0xffd6ea], glow: 0xff6fb0, mark: 'hearts' },
  falsity: { skin: 0x5f8ee8, sheen: 0xa8c6ff, eye: null, ball: [0x3f86ff, 0x2060ff, 0xb8d4ff], glow: 0x4a8cff, mark: 'mask' },
  cruelty: { skin: 0xa02a22, sheen: 0xff5a3c, eye: 0xff2410, ball: [0xd42a1e, 0xb01008, 0xff9a88], glow: 0xff3018, mark: 'spikes' },
  obesity: { skin: 0x161514, sheen: 0x5a524a, eye: null, ball: [0x141312, 0x1a0c02, 0x4a4038], glow: null, mark: 'belly', fat: [1.5, 1.35], thick: 1.4 }, // (black, all of him)
  lord: { skin: 0x7a46d6, sheen: 0xffd064, eye: 0xffc040, ball: [0x8e4dff, 0x6a28e0, 0xffe49a], glow: 0xb488ff, mark: 'crown' },
  baby: { skin: 0xf2d6c6, sheen: 0xffe6ee, eye: null, ball: [0x6cbcff, 0x3f9cff, 0xd8eeff], glow: 0x9fd8ff, mark: 'baby' }, // (pale, powdery pink skin; a baby-blue bonnet, bib and dummy; his ball baby blue)
};
const DECOY_BODIES = 5; // (the Lord's copies: this many drawn, the nearest)
const JUMP = { ms: 900, crouch: 0.25, up: 0.4 }; // (Obesity's jump: as long as the server's ABILITY.jump; the crouch, of it; how high, m)
const HEARTS = 160; // (most hearts in the air at once)

/** A heart, as a flat shape (about 1 across). */
function heartShape(T) {
  const s = new T.Shape();
  s.moveTo(0, -0.5);
  s.bezierCurveTo(-0.15, -0.32, -0.5, -0.12, -0.5, 0.15);
  s.bezierCurveTo(-0.5, 0.42, -0.2, 0.52, 0, 0.3);
  s.bezierCurveTo(0.2, 0.52, 0.5, 0.42, 0.5, 0.15);
  s.bezierCurveTo(0.5, -0.12, 0.15, -0.32, 0, -0.5);
  return s;
}

/** Falsity's half-mask: white, smiling eye holes, a blue tear under one of them (on a canvas, the holes see-through). */
function maskTexture(T) {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = '#f4f1ea';
  g.beginPath();
  g.moveTo(8, 34); g.quadraticCurveTo(128, 0, 248, 34); g.lineTo(250, 92); g.quadraticCurveTo(186, 124, 140, 96);
  g.quadraticCurveTo(128, 82, 116, 96); g.quadraticCurveTo(70, 124, 6, 92); g.closePath(); g.fill();
  g.globalCompositeOperation = 'destination-out';
  for (const x of [86, 170]) { g.beginPath(); g.ellipse(x, 84, 20, 15, 0, 0, Math.PI * 2); g.fill(); }
  g.globalCompositeOperation = 'source-over';
  g.strokeStyle = 'rgba(30,60,140,0.8)'; g.lineWidth = 3;
  for (const x of [86, 170]) { g.beginPath(); g.ellipse(x, 84, 22, 17, 0, Math.PI * 1.05, Math.PI * 1.95); g.stroke(); }
  g.fillStyle = '#2f6dff';
  g.beginPath(); g.moveTo(170, 104); g.quadraticCurveTo(178, 118, 170, 124); g.quadraticCurveTo(162, 118, 170, 104); g.fill();
  const t = new T.CanvasTexture(c);
  t.colorSpace = T.SRGBColorSpace;
  return t;
}

/** A heart for the air (a sprite's texture). */
function heartSprite(T) {
  const c = document.createElement('canvas');
  c.width = 64; c.height = 64;
  const g = c.getContext('2d');
  g.translate(32, 34); g.scale(26, -26);
  g.beginPath();
  g.moveTo(0, -0.5);
  g.bezierCurveTo(-0.15, -0.32, -0.5, -0.12, -0.5, 0.15);
  g.bezierCurveTo(-0.5, 0.42, -0.2, 0.52, 0, 0.3);
  g.bezierCurveTo(0.2, 0.52, 0.5, 0.42, 0.5, 0.15);
  g.bezierCurveTo(0.5, -0.12, 0.15, -0.32, 0, -0.5);
  g.fillStyle = '#ffffff'; g.fill();
  return new T.CanvasTexture(c);
}

export const TypeFxMixin = {
  typeFxInit() {
    this.hearts = []; // in the air: { s (sprite), v: [x, y, z], t, life }
    this.decoys = new Map(); // the Lord's copies: id → { id, x, z, yaw, cur: [x, z], ryaw, sp }
    this.decoyRigs = null; // the bodies drawn for the nearest of them
    this.decoyBuilding = null;
    this.wallsHeardAt = -9;
  },

  /** What to call one of him (H: his record): his type's name, and which (with two of a type: "Lovity 2"). */
  vLabel(H) {
    if (!H || !H.v) return 'Verity';
    const T = typeOf(H.v.type);
    const same = this.vs.filter((o) => o.v && o.v.type === H.v.type);
    return same.length > 1 ? `${T.name} ${same.indexOf(H) + 1}` : T.name;
  },

  // ------------------------------------------------------------------ looks
  /** Every mark, on one of his bodies (hidden till his type's says so). Before clipBody: they clip with the rest of him. */
  markHim(m) {
    const T = this.T;
    const marks = {};
    // Lovity: hearts on her back and her chest, and a little one on her forehead
    {
      const mat = new T.MeshStandardMaterial({ color: 0xff4f9a, emissive: 0xff2a80, emissiveIntensity: 0.35, roughness: 0.45 });
      const geo = new T.ExtrudeGeometry(heartShape(T), { depth: 0.18, bevelEnabled: true, bevelSize: 0.05, bevelThickness: 0.05, bevelSegments: 2, curveSegments: 10 });
      geo.center();
      const put = (parent, s, x, y, z, rx, ry) => { const h = new T.Mesh(geo, mat); h.scale.setScalar(s); h.position.set(x, y, z); h.rotation.set(rx, ry, 0); parent.add(h); return h; };
      marks.hearts = [
        put(m.torso, 0.26, 0, 1.3, 0.25, 0, 0), put(m.torso, 0.17, 0.16, 0.92, 0.21, 0, 0.3), put(m.torso, 0.17, -0.15, 1.02, 0.22, 0, -0.3),
        put(m.torso, 0.2, 0, 1.22, -0.26, 0, Math.PI), put(m.headG, 0.09, 0, 0.2, -0.205, -0.35, Math.PI),
      ];
    }
    // Falsity: a white half-mask over his eyes (they look out through it), a blue tear under one
    {
      const mat = new T.MeshStandardMaterial({ map: maskTexture(T), alphaTest: 0.5, side: T.DoubleSide, roughness: 0.35, metalness: 0.05 });
      const L = 2.1;
      const geo = new T.CylinderGeometry(0.235, 0.235, 0.15, 24, 1, true, Math.PI - L / 2, L);
      const mask = new T.Mesh(geo, mat);
      mask.position.set(0, 0.045, 0.035);
      m.headG.add(mask);
      marks.mask = [mask];
    }
    // Cruelty: spines down his back
    {
      const mat = new T.MeshStandardMaterial({ color: 0x2a0806, roughness: 0.5, metalness: 0.2, emissive: 0x400000, emissiveIntensity: 0.3 });
      const geo = new T.ConeGeometry(0.045, 0.26, 8);
      const list = [];
      for (let k = 0; k < 7; k++) {
        const y = 0.5 + k * 0.19;
        const c = new T.Mesh(geo, mat);
        c.position.set(0, y, 0.2 + Math.sin((k / 6) * Math.PI) * 0.04);
        c.rotation.set(Math.PI / 2 - 0.5, 0, 0); // (out of his back, raked back)
        c.scale.setScalar(0.75 + Math.sin((k / 6) * Math.PI) * 0.45);
        m.torso.add(c);
        list.push(c);
      }
      for (const s of [-1, 1]) {
        const c = new T.Mesh(geo, mat);
        c.position.set(s * 0.42, 1.72, 0.08); c.rotation.set(0.3, 0, -s * 1.0); c.scale.setScalar(0.9);
        m.torso.add(c); list.push(c);
      }
      marks.spikes = list;
    }
    // Obesity: a big belly hanging under him (his own skin: it takes his colour; the skin's shading is in its vertex
    // colours, so the belly gets some too: a crease where it meets his body)
    {
      const geo = new T.SphereGeometry(0.36, 32, 20);
      const pos = geo.attributes.position; const col = new Float32Array(pos.count * 3);
      for (let i = 0; i < pos.count; i++) col.fill(0.92 - 0.2 * clamp(pos.getZ(i) / 0.36, 0, 1), i * 3, i * 3 + 3);
      geo.setAttribute('color', new T.BufferAttribute(col, 3));
      const belly = new T.Mesh(geo, m.mats.skin);
      belly.scale.set(1.0, 1.55, 0.95);
      belly.position.set(0, 0.95, -0.14);
      m.torso.add(belly);
      marks.belly = [belly];
    }
    // the Lord: a gold crown (points and stones)
    {
      const gold = new T.MeshStandardMaterial({ color: 0xffc23a, metalness: 0.85, roughness: 0.28, emissive: 0x6a4400, emissiveIntensity: 0.4 });
      const gem = new T.MeshStandardMaterial({ color: 0x8a2cff, emissive: 0x5a10c0, emissiveIntensity: 0.7, roughness: 0.15 });
      const crown = new T.Group();
      const band = new T.Mesh(new T.CylinderGeometry(0.19, 0.205, 0.075, 28, 1, true), gold);
      band.material.side = T.DoubleSide;
      crown.add(band);
      for (let k = 0; k < 7; k++) {
        const a = (k / 7) * Math.PI * 2;
        const pt = new T.Mesh(new T.ConeGeometry(0.03, 0.12, 6), gold);
        pt.position.set(Math.sin(a) * 0.195, 0.09, Math.cos(a) * 0.195);
        crown.add(pt);
        const st = new T.Mesh(new T.SphereGeometry(0.017, 10, 8), gem);
        st.position.set(Math.sin(a + 0.45) * 0.205, 0.005, Math.cos(a + 0.45) * 0.205);
        crown.add(st);
      }
      crown.position.set(0, 0.33, 0.04);
      crown.rotation.x = -0.12;
      m.headG.add(crown);
      marks.crown = [crown];
    }
    // Baby Verity: a frilly baby-blue bonnet tied in a bow at his cheek, a bib under his chin with a duck on it, and a
    // dummy on a ribbon, swinging from the bib
    {
      const cloth = new T.MeshStandardMaterial({ color: 0x4fa6ff, roughness: 0.85, side: T.DoubleSide }); // (a strong baby blue: paler reads as white under a flashlight)
      const frill = new T.MeshStandardMaterial({ color: 0xfbfbf6, roughness: 0.9, side: T.DoubleSide });
      const pink = new T.MeshStandardMaterial({ color: 0xffb3cf, roughness: 0.4 });
      const cap = new T.Group();
      cap.add(new T.Mesh(new T.SphereGeometry(0.262, 28, 14, 0, Math.PI * 2, 0, 1.78), cloth)); // (the bonnet: the top and the back of his head; his face out of the front)
      const rim = new T.Mesh(new T.TorusGeometry(0.258, 0.034, 8, 40), frill); // (the frill round its edge)
      rim.rotation.x = Math.PI / 2; rim.position.y = 0.262 * Math.cos(1.78); rim.scale.set(1, 1, 1.6);
      cap.add(rim);
      for (let k = 0; k < 18; k++) { // (ruffles on the frill)
        const a = (k / 18) * Math.PI * 2; const r = new T.Mesh(new T.SphereGeometry(0.03, 8, 6), frill);
        r.position.set(Math.sin(a) * 0.285, rim.position.y, Math.cos(a) * 0.285); r.scale.set(1, 1.4, 0.6); r.rotation.y = a; cap.add(r);
      }
      const bow = new T.Group(); // (tied at his cheek)
      for (const s of [-1, 1]) { const w = new T.Mesh(new T.ConeGeometry(0.05, 0.1, 10), cloth); w.rotation.z = s * Math.PI / 2; w.position.x = s * 0.05; bow.add(w); }
      bow.add(new T.Mesh(new T.SphereGeometry(0.026, 10, 8), cloth));
      bow.position.set(0.27, -0.09, 0.0); bow.rotation.set(0, Math.PI / 2, 0.4);
      cap.add(bow);
      cap.position.set(0, 0.03, 0.035); cap.rotation.x = 0.62; // (tipped back off his face)
      m.headG.add(cap);
      const bib = new T.Group(); // (on his chest, under his chin: the torso's -z)
      const cloth2 = new T.Mesh(new T.CircleGeometry(0.2, 28), frill);
      cloth2.scale.set(1.15, 1, 1);
      bib.add(cloth2);
      const edge = new T.Mesh(new T.TorusGeometry(0.2, 0.014, 6, 40), cloth); edge.scale.set(1.15, 1, 1); bib.add(edge);
      const duck = new T.Mesh(new T.CircleGeometry(0.055, 16), new T.MeshStandardMaterial({ color: 0xffd84a, roughness: 0.6, side: T.DoubleSide }));
      duck.position.set(0, -0.02, 0.003); bib.add(duck);
      const head = new T.Mesh(new T.CircleGeometry(0.032, 14), duck.material); head.position.set(0.045, 0.05, 0.004); bib.add(head);
      bib.position.set(0, 1.62, -0.27); bib.rotation.set(0.25, Math.PI, 0);
      m.torso.add(bib);
      const dummy = new T.Group(); // (the dummy: a pink shield, a ring and a teat, on a ribbon from the bib)
      const ribbon = new T.Mesh(new T.CylinderGeometry(0.007, 0.007, 0.2, 6), cloth); ribbon.position.y = -0.1; dummy.add(ribbon);
      const shield = new T.Mesh(new T.SphereGeometry(0.06, 16, 10), pink); shield.scale.set(1, 0.65, 0.3); shield.position.y = -0.24; dummy.add(shield);
      const ring = new T.Mesh(new T.TorusGeometry(0.04, 0.01, 8, 20), pink); ring.position.set(0, -0.24, 0.03); dummy.add(ring);
      const teat = new T.Mesh(new T.SphereGeometry(0.022, 10, 8), new T.MeshStandardMaterial({ color: 0xf4e2b8, roughness: 0.3, transparent: true, opacity: 0.85 })); teat.position.set(0, -0.24, -0.035); teat.scale.set(1, 1, 1.5); dummy.add(teat);
      dummy.position.set(0.12, -0.16, 0.01);
      bib.add(dummy);
      marks.baby = [cap, bib];
    }
    for (const list of Object.values(marks)) for (const o of list) { o.visible = false; o.traverse((x) => { if (x.isMesh) { x.castShadow = true; x.frustumCulled = false; } }); }
    m.marks = marks;
    m.antlers = headAntlers(T, m.headG);
  },

  wearHim(H, on) {
    H.antlers = Boolean(on);
    if (H.m.antlers) H.m.antlers.show(H.antlers);
    if (H.ball && H.ball.antlers) H.ball.antlers.show(H.antlers);
  },

  /** Dress one of him (H: his record) as a type: his skin, his eyes, his ball, his mark. */
  dressHim(H, type) {
    H.type = type;
    this.dressBody(H.m, type);
    if (H.ball) {
      const L = LOOK[type] || LOOK.verity;
      H.ball.mat.color.setHex(L.ball[0]); H.ball.mat.emissive.setHex(L.ball[1]); H.ball.mat.sheenColor.setHex(L.ball[2]);
    }
    if (H.fig) { this.scene.remove(H.fig.root); H.fig.dispose(); H.fig = null; H.figAs = null; }
  },

  dressBody(m, type) {
    const L = LOOK[type] || LOOK.verity;
    if (m.mats) {
      for (const k of ['skin', 'headSkin']) {
        const mat = m.mats[k];
        if (!mat) continue;
        mat.userData.map0 = mat.userData.map0 || mat.map;
        if (mat.userData.map0) mat.map = type === 'verity' ? mat.userData.map0 : this.greySkin(mat.userData.map0);
        mat.color.setHex(L.skin);
        if (mat.sheenColor) mat.sheenColor.setHex(L.sheen);
      }
      const eye = m.mats.eye;
      if (eye && eye.emissive) { eye.emissive.setHex(L.eye || 0x000000); eye.emissiveIntensity = L.eye ? 2.2 : 0; }
    }
    for (const [k, list] of Object.entries(m.marks || {})) for (const o of list) o.visible = k === L.mark;
    if (m.torso) m.torso.scale.set(L.fat ? L.fat[0] : 1, 1, L.fat ? L.fat[1] : 1); // (Obesity: wide, and deep)
    m.thick = L.thick || 1;
    if (m.fun && m.fun.on) this.befriend(m, type, true); // (🌈 Fun mode: his friendly look, in this type's colour: fun.js)
    if (m.antlers) m.antlers.fit(Boolean(m.fun && m.fun.on), type);
  },

  // ----------------------------------------------------------------- Obesity
  /**
   * How high off the floor Obesity is, u through his jump (0..1): down into a crouch first (below 0: his body sinks
   * between his arms and legs), then up and down again. Returns [y, air (0..1: his hands and feet tucked up)].
   */
  jumpHeight(u) {
    if (u < JUMP.crouch) return [-0.3 * Math.sin((u / JUMP.crouch) * Math.PI * 0.5), 0];
    const k = (u - JUMP.crouch) / (1 - JUMP.crouch);
    const y = Math.sin(k * Math.PI) * JUMP.up - 0.3 * Math.max(0, 1 - k * 6);
    return [y, clamp(y / JUMP.up, 0, 1)];
  },

  /** Where one of him is through a jump (0..1), from his snapshot (the server's until: when he lands). */
  jumpU(sv) { return clamp(1 - ((sv.until || 0) - this.ctx.serverNow()) / JUMP.ms, 0, 1); },

  /** Obesity up off the floor: everyone close hears it coming (and the hiders are told to run). */
  onJump(p) {
    const A = this.audio;
    const H = this.hOf(p.vi);
    const at = [p.x, 1, p.z];
    const d = Math.hypot(p.x - this.camera.position.x, p.z - this.camera.position.z);
    if (H && H.v) { H.v.st = 'jump'; H.v.until = p.until; }
    if (A && (d < 40 || this.isMine(H))) A.heave(this.isMine(H) ? null : at, this.isMine(H) ? 0 : this.muffle(at));
    if (this.role === 'hider' && this.status === 'alive' && d < (p.r || 5) + 3) this.warn('🍩 He\'s JUMPING! Get away from him!', 1300);
  },

  /** ...and down: the walls round him come down, a shockwave across the floor, everyone close shaken (and anyone he lands on, dead: the server's 'eaten', how 'crushed'). */
  onJumpLand(p) {
    const T = this.T; const A = this.audio;
    const H = this.hOf(p.vi);
    const mine = this.isMine(H);
    const w = p.walls || {};
    const n = (w.h || []).length + (w.v || []).length + (w.p || []).length;
    if (n) { M.breakWalls(this.map, w); this.brokenN = (this.brokenN || 0) + n; this.wallsDirty = true; }
    if (this.orbital && n) this.orbital.shatter(w, p.x, p.z, 0.8);
    if (H && H.v) { H.v.st = 'hunt'; H.m.resetFeet(); }
    const at = [p.x, 0.5, p.z];
    // the shockwave: a ring of dust going out across the floor to the edge of it
    if (!this.ringGeo) this.ringGeo = new T.RingGeometry(0.82, 1, 48);
    const ring = new T.Mesh(this.ringGeo, new T.MeshBasicMaterial({ color: 0xffe2b8, transparent: true, opacity: 0.6, depthWrite: false, side: T.DoubleSide }));
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(p.x, 0.06, p.z);
    const ringClip = makeClip(T);
    clipMaterial(ring.material, ringClip);
    setClip(ringClip, this.map, p.x, p.z, this.clipRects(), false, p.r || 5);
    this.scene.add(ring);
    this.fx.push({ m: ring, life: 0.6, t: 0, kind: 'ring', r: p.r || 5 });
    for (let k = 0; k < 14; k++) {
      const a = (k / 14) * Math.PI * 2 + Math.random() * 0.3; const r = 1.2 + Math.random() * 2.5;
      const puff = new T.Sprite(this.dustMat.clone());
      puff.position.set(p.x + Math.cos(a) * r, 0.2 + Math.random() * 0.6, p.z + Math.sin(a) * r);
      if (!M.clearLine(this.map, [p.x, p.z], [puff.position.x, puff.position.z], this.clipRects())) continue;
      puff.scale.setScalar(0.5);
      this.scene.add(puff);
      this.fx.push({ m: puff, life: 1.2 + Math.random() * 0.8, t: 0, kind: 'puff', big: true });
    }
    // (and the ceiling over him, shaken: a little dust coming down)
    for (let k = 0; k < 4; k++) {
      const puff = new T.Sprite(this.dustMat.clone());
      puff.position.set(p.x + (Math.random() - 0.5) * 3, this.ceil - 0.3, p.z + (Math.random() - 0.5) * 3);
      puff.scale.setScalar(0.4);
      this.scene.add(puff);
      this.fx.push({ m: puff, life: 1.6, t: 0, kind: 'puff', big: true });
    }
    if (A) { A.slam(mine ? null : at, mine ? 0 : this.muffle(at)); if (n) A.crumble(mine ? null : at, mine ? 0 : this.muffle(at)); }
    this.shakeNear(at, 1.4, (p.r || 5) * 4);
    const crushed = p.crushed || [];
    const who = crushed.map((id) => this.nameOf(id)).join(', ');
    if (mine) this.message(`💥 ${n ? `${n} wall${n === 1 ? '' : 's'} down` : 'Nothing standing'}${crushed.length ? `, and you landed on ${who}.` : '.'}`, 2400, 'good');
    else if (this.role === 'verity') { if (crushed.length) this.message(`🍩 ${this.vLabel(H)} landed on ${who}.`, 2000); } else if (this.role === 'hider' && this.status === 'alive' && !crushed.includes(this.ctx.me) && this.camDist(at) < 22) this.warn(crushed.length ? `He landed on ${who}.` : 'He landed. The walls round him are gone.', 1800);
  },

  /** His skin texture without its yellow (a grey copy: the types' colours go on that), made once. */
  greySkin(map) {
    if (!this.greyMap && map && map.image) {
      const src = map.image;
      const c = document.createElement('canvas');
      c.width = src.width; c.height = src.height;
      const g = c.getContext('2d');
      g.filter = 'grayscale(1) brightness(1.3) contrast(1.15)';
      g.drawImage(src, 0, 0);
      const t = map.clone();
      t.image = c;
      t.needsUpdate = true;
      this.greyMap = t;
    }
    return this.greyMap || map;
  },

  /** The light round one of him (when nothing else has it): his type's glow, now and then, low (none for Verity). */
  typeGlow(H, light) {
    const L = LOOK[H.type] || LOOK.verity;
    if (!L.glow || !H.vr) { light.intensity = 0; return; }
    light.color.setHex(L.glow);
    light.position.set(H.vr.x, 1.1 * H.m.root.scale.y, H.vr.z); // (× his height: Baby Verity's glow is low)
    light.intensity = 0.55 + Math.sin(this.time * 2.2 + H.i) * 0.25;
  },

  /** His ball's glow on the carpet (his type's colour). */
  ballGlow(H) { return (LOOK[H.type] || LOOK.verity).ball[1]; },

  // ---------------------------------------------------------------- Falsity
  /**
   * Falsity looking like one of them, as the rest of him (and he) see it: exactly that one, as the hiders see it (their
   * badge and his say he's disguised). The hiders see a stand-in: client.js applyHiders.
   */
  updateDisguise(H, dt, mine) {
    const sv = H.v; const R = H.vr;
    H.m.root.visible = false;
    if (H.ball) H.ball.root.visible = false;
    H.light.intensity = 0;
    const elf = Boolean((this.remotes.get(sv.dis) || { t: {} }).t.el);
    const crown = Boolean((this.remotes.get(sv.dis) || { t: {} }).t.cr);
    const shirt = Boolean((this.remotes.get(sv.dis) || { t: {} }).t.fs);
    const cap = Boolean((this.remotes.get(sv.dis) || { t: {} }).t.mc);
    const skinned = Boolean((this.remotes.get(sv.dis) || { t: {} }).t.sk); // (their holiday skin too: a plain gun would give him away)
    if (!H.fig || H.figAs !== sv.dis || H.figSkin !== skinned) {
      if (H.fig) { this.scene.remove(H.fig.root); H.fig.dispose(); }
      const pl = this.ctx.player(sv.dis) || { name: 'Player', color: '#777' };
      const o = this.remotes.get(sv.dis);
      H.fig = makeHider(this.T, this.Ufig || this.U, { name: pl.name, color: pl.color, gun: (o && o.t.g) || 'carbine', hat: this.hatOn(sv.dis), holiday: skinned }); // (their hat too, if they wear one: a missing one would give him away)
      if (mine) H.fig.root.traverse((x) => x.layers.set(1)); // (yours: not in your face, looking out of it)
      this.scene.add(H.fig.root);
      H.figAs = sv.dis;
      H.figSkin = skinned;
      H.figPhase = 0;
    }
    const f = H.fig;
    f.setElf(elf);
    f.setCrown(crown);
    f.setShirt(shirt);
    f.setCap(cap);
    f.root.visible = true;
    f.root.position.set(R.x, 0, R.z);
    f.root.rotation.y = R.yaw;
    f.pose('stand');
    // (his flashlight on in the dark, and his name over him close up: as the server shows him to the hiders)
    const c = M.cellOf(R.x); const r = M.cellOf(R.z);
    const dark = M.inside(this.map, c, r) && this.level.field.level[r * this.map.cols + c] < 0.3;
    f.animate(dt, R.speed, sv.pitch || 0, (dark ? 1 : 0) | (R.speed > 0.3 ? 8 : 0) | (R.speed > 2.6 ? 4 : 0));
    const cam = this.camera.position;
    f.tint(!mine && Math.hypot(R.x - cam.x, R.z - cam.z) < 9 && M.los(this.map, [cam.x, cam.z], [R.x, R.z], null) ? 0.85 : 0);
  },

  // -------------------------------------------------------------- the events
  /** Returns true if it was one of these (the shot with hearts in it goes on to the usual too). */
  onTypeEvent(type, p) {
    const A = this.audio; const me = this.ctx.me;
    switch (type) {
      case 'shot':
        // Lovity: bullets that never got there, little hearts where they'd have hit her
        if (p.hearts) for (const h of p.hearts) this.heartBurst(h.at);
        return false;
      case 'vtype': {
        const H = this.hOf(p.vi);
        if (H && H.v) { H.v.type = p.type; this.dressHim(H, p.type); }
        const T = typeOf(p.type);
        if (this.isMine(H)) { this.message(`${T.icon} You're ${T.name} now. ${T.perk}`, 3200, 'good'); this.refreshStart(); }
        if (p.type === 'lord') this.decoyPool();
        return true;
      }
      case 'disguise': this.onDisguise(p); return true;
      case 'jump': this.onJump(p); return true;
      case 'jumpLand': this.onJumpLand(p); return true;
      case 'decoys':
        if (p.on) {
          this.decoyPool();
          this.syncDecoys(p.list || []);
          const H = this.hOf(p.vi);
          if (A) A.toll(H && H.vr ? [H.vr.x, 2, H.vr.z] : null);
          this.glitch = Math.max(this.glitch, 0.4);
          if (this.isMine(H)) this.message(`👑 ${this.decoys.size} copies of you, all over the level. ${this.keyHint('verity', 'special')} again to send them away.`, 3000, 'good');
          else if (this.role === 'hider') this.warn(`👑 ${this.decoys.size} more of him, all over the level. Only one of them is real.`, 3500);
        } else {
          for (const d of this.decoys.values()) if (this.camDist([d.cur[0], 1, d.cur[1]]) < 20) this.addSparks([d.cur[0], 1.2, d.cur[1]], 6, this.sparkMat);
          this.decoys.clear();
          if (p.why === 'sent' && this.role === 'hider') this.message('His copies are gone.', 1800);
        }
        return true;
      case 'decoyGone': {
        this.decoys.delete(p.id);
        const at = [p.x, 1.4, p.z];
        this.addSparks(at, 14, this.sparkMat);
        if (A && this.camDist(at) < 30) { A.glitch(at, 0.6); A.pop(at); }
        if (p.by === me) this.message('A copy. It glitched out of the world.', 1500);
        return true;
      }
      case 'lordWalls': {
        const w = p.walls || {};
        const n = (w.h || []).length + (w.v || []).length + (w.p || []).length;
        if (n) { M.breakWalls(this.map, w); this.brokenN = (this.brokenN || 0) + n; this.wallsDirty = true; }
        const at = [p.x, 1.2, p.z];
        if (this.orbital && n) this.orbital.shatter(w, p.x, p.z, 0.6);
        for (let k = 0; k < 2; k++) {
          const puff = new this.T.Sprite(this.dustMat.clone());
          puff.position.set(p.x + (Math.random() - 0.5) * 2, 1 + Math.random(), p.z + (Math.random() - 0.5) * 2);
          puff.scale.setScalar(0.5);
          this.scene.add(puff);
          this.fx.push({ m: puff, life: 1.4, t: 0, kind: 'puff', big: true });
        }
        if (A && this.time - this.wallsHeardAt > 0.35 && this.camDist(at) < 40) { this.wallsHeardAt = this.time; A.crumble(at, this.isMine(this.hOf(p.vi)) ? 0 : this.muffle(at)); }
        this.shakeNear(at, 0.35, 12);
        return true;
      }
      default:
        return false;
    }
  },

  /** Falsity changing (p.on: into one of them; or back, why: 'time', 'quiet', 'grab', 'shot', 'blast'). */
  onDisguise(p) {
    const A = this.audio; const me = this.ctx.me;
    const H = this.hOf(p.vi);
    const mine = this.isMine(H);
    const at = [p.x, 1.2, p.z];
    const d = this.camDist(at);
    if (A && (d < 26 || mine)) A.shimmer(mine ? null : at, Boolean(p.on));
    if (d < 26) this.addSparks(at, 18, this.sparkMat);
    if (p.on) {
      if (H && H.v) { H.v.dis = p.as; if (p.until) H.v.disUntil = p.until; }
      if (mine) { this.glitch = Math.max(this.glitch, 0.6); this.message(`🎭 You look like ${this.nameOf(p.as)} now (15 s). Walk up to them: ${this.clickHint('verity', true)} to grab, and you're yourself again.`, 3400, 'good'); } else if (this.role === 'verity') this.message(`🎭 ${this.vLabel(H)} looks like ${this.nameOf(p.as)} now.`, 2200);
      else if (p.seen) this.warn(`🎭 He turned into ${p.as === me ? 'YOU' : this.nameOf(p.as)}. Don't trust them.`, 3200);
      return;
    }
    if (H && H.v) { H.v.dis = null; }
    if (H) H.m.resetFeet();
    if (mine) {
      if (p.why === 'time') this.message('Your disguise wore off.', 1800);
      else if (p.why === 'shot') this.message(`${this.nameOf(p.by)} shot you: you're yourself again.`, 2200, 'bad');
      return;
    }
    if (this.role !== 'hider') return;
    if (p.by === me) this.message(`It wasn't ${this.nameOf(p.as)}: it was FALSITY!`, 2600, 'good');
    else if (d < 18) this.warn(`IT WAS FALSITY, not ${p.as === me ? 'you' : this.nameOf(p.as)}!`, 2600);
    if (A && d < 18) A.yell(at, true);
  },

  /** The start screen again, if it's up (your type changed). */
  refreshStart() { if (this.el.start.classList.contains('open') && this.restart) this.restart(Boolean(this.started)); },

  // ----------------------------------------------------------------- hearts
  /** A bullet that never got to Lovity: a little burst of hearts in the air, and a soft pop. */
  heartBurst(at) {
    const T = this.T;
    if (!this.heartMat) {
      this.heartTex = heartSprite(T);
      this.heartMat = new T.SpriteMaterial({ map: this.heartTex, color: new T.Color(2.6, 0.32, 1.05), transparent: true, depthWrite: false, blending: T.AdditiveBlending });
    }
    const n = 7;
    for (let k = 0; k < n && this.hearts.length < HEARTS; k++) {
      const s = new T.Sprite(this.heartMat.clone());
      s.position.set(at[0], at[1], at[2]);
      s.scale.setScalar(0.07 + Math.random() * 0.07);
      this.scene.add(s);
      const a = Math.random() * Math.PI * 2;
      this.hearts.push({ s, v: [Math.cos(a) * (0.4 + Math.random() * 0.8), 0.6 + Math.random() * 1.1, Math.sin(a) * (0.4 + Math.random() * 0.8)], t: 0, life: 0.9 + Math.random() * 0.7, size: s.scale.x });
    }
    if (this.audio && this.camDist(at) < 30) this.audio.heartPop(at, this.muffle(at));
  },

  // ------------------------------------------------------------------ decoys
  /** The Lord's copies as the server has them: [[id, x, z, yaw]]. */
  syncDecoys(list) {
    const ids = new Set();
    for (const [id, x, z, yaw] of list) {
      ids.add(id);
      const d = this.decoys.get(id);
      if (d) { d.x = x; d.z = z; d.yaw = yaw; } else this.decoys.set(id, { id, x, z, yaw, cur: [x, z], ryaw: yaw, sp: 0 });
    }
    for (const id of [...this.decoys.keys()]) if (!ids.has(id)) this.decoys.delete(id);
  },

  /**
   * The bodies for the nearest of the Lord's copies (built once, the first time there's a Lord): his true form, and his
   * ball (they're whichever he is).
   */
  decoyPool() {
    if (this.decoyRigs || this.decoyBuilding) return this.decoyBuilding;
    this.decoyBuilding = (async () => {
      const rigs = [];
      this.decoyBalls = [];
      const L = LOOK.lord;
      for (let k = 0; k < DECOY_BODIES; k++) {
        const b = makeVerity(this.T);
        b.mat.color.setHex(L.ball[0]); b.mat.emissive.setHex(L.ball[1]); b.mat.sheenColor.setHex(L.ball[2]);
        b.root.visible = false;
        b.antlers = ballAntlers(this.T, b);
        this.scene.add(b.root);
        this.decoyBalls.push(b);
      }
      for (let k = 0; k < DECOY_BODIES; k++) {
        const m = await makeMonster(this.T, this.lib, () => {}, { quick: this.rushed });
        if (this.destroyed) return;
        this.markHim(m);
        this.dressBody(m, 'lord');
        clipBody(this.T, m);
        this.scene.add(m.root);
        rigs.push(m);
      }
      this.decoyRigs = rigs;
      if (this.U) this.decoysLit();
      if (this.fun) for (const m of rigs) this.befriend(m, 'lord', true);
    })();
    return this.decoyBuilding;
  },

  decoysLit() {
    for (const m of [...(this.decoyRigs || []), ...(this.decoyBalls || [])]) m.root.traverse((o) => { if (o.isMesh && o.material && !o.material.userData.cellLit && o.material.isMeshStandardMaterial) cellLit(o.material, this.Ufig || this.U); });
  },

  /** What a ray hits first among the Lord's copies (as the server works it out: a quick look first). */
  decoyHit(eye, dir, far, raySegment, there) {
    let best = null;
    for (const d of this.decoys.values()) {
      const x = d.cur[0]; const z = d.cur[1];
      if (raySegment(eye, dir, far, [x, 1, z], [x, 1.01, z]).d > 2.6) continue;
      if (this.decoyForm === 'ball') {
        // (his ball, down on the carpet)
        const c = raySegment(eye, dir, far, [x, BALL_R, z], [x, BALL_R + 0.001, z]);
        if (c.d <= 0.3 && (best == null || c.t < best) && there(x, z, c)) best = c.t;
        continue;
      }
      const f = lookDir(d.ryaw);
      for (const [a, b, r] of [[[x - f[0], 1.8, z - f[2]], [x + f[0] * 0.8, 2.05, z + f[2] * 0.8], 0.4], [[x + f[0] * 1.66, 1.2, z + f[2] * 1.66], [x + f[0] * 1.72, 1.9, z + f[2] * 1.72], 0.3]]) {
        const c = raySegment(eye, dir, far, a, b);
        if (c.d <= r && (best == null || c.t < best) && there(x, z, c)) best = c.t;
      }
    }
    return best;
  },

  // -------------------------------------------------------------- each frame
  updateTypeFx(dt) {
    // hearts drifting up and fading
    for (const h of this.hearts) {
      h.t += dt;
      h.v[1] -= dt * 0.6;
      h.s.position.x += h.v[0] * dt; h.s.position.y += h.v[1] * dt; h.s.position.z += h.v[2] * dt;
      const k = h.t / h.life;
      h.s.material.opacity = clamp(1 - k, 0, 1);
      h.s.scale.setScalar(h.size * (1 + k * 0.6));
      if (h.t >= h.life) { this.scene.remove(h.s); h.s.material.dispose(); h.dead = true; }
    }
    if (this.hearts.some((h) => h.dead)) this.hearts = this.hearts.filter((h) => !h.dead);
    // the Lord's copies: the nearest get bodies, in whichever form he's in (mid-change, flickering with him)
    const rigs = this.decoyRigs;
    if (!rigs) return;
    const lord = this.vs.find((H) => H.v && H.v.type === 'lord' && !H.v.hid && H.v.x != null);
    if (lord) this.decoyForm = this.formShow(lord.v, this.ctx.serverNow()).form;
    const ball = this.decoyForm === 'ball';
    const worn = Boolean((this.vs.find((H) => H.v && H.v.type === 'lord') || {}).antlers);
    for (const rig of [...rigs, ...(this.decoyBalls || [])]) if (rig.antlers) rig.antlers.show(worn);
    const cam = this.camera.position;
    const k = 1 - Math.exp(-8 * dt);
    const list = [];
    for (const d of this.decoys.values()) {
      const px = d.cur[0]; const pz = d.cur[1];
      if (Math.hypot(d.x - px, d.z - pz) > 4) d.cur = [d.x, d.z]; else { d.cur[0] += (d.x - px) * k; d.cur[1] += (d.z - pz) * k; }
      d.sp += (Math.hypot(d.cur[0] - px, d.cur[1] - pz) / Math.max(dt, 1e-3) - d.sp) * Math.min(1, dt * 8);
      d.ryaw = lerpAngle(d.ryaw, d.yaw, Math.min(1, dt * 6));
      const dist = Math.hypot(d.cur[0] - cam.x, d.cur[1] - cam.z);
      if (dist < 34) list.push([dist, d]);
    }
    list.sort((a, b) => a[0] - b[0]);
    const extra = this.clipRects();
    (this.decoyBalls || []).forEach((b, i) => {
      const e = ball && list[i];
      if (!e) { b.root.visible = false; return; }
      const d = e[1];
      const rolling = d.sp > 0.9;
      d.roll = (d.roll || 0) + (rolling ? (d.sp * dt) / BALL_R : 0);
      b.root.visible = true;
      b.place(d.cur[0], BALL_R, d.cur[1], d.ryaw, 0);
      b.update(dt, rolling ? 0 : d.sp, 0, rolling ? 'roll' : 'ground', d.roll);
    });
    rigs.forEach((m, i) => {
      const e = !ball && list[i];
      if (!e) { m.root.visible = false; m.decoy = null; return; }
      const d = e[1];
      if (m.decoy !== d.id) { m.decoy = d.id; m.resetFeet(); }
      m.root.visible = true;
      m.setMode('crawl');
      m.root.position.set(d.cur[0], 0, d.cur[1]);
      m.root.rotation.y = d.ryaw;
      setClip(m.clip, this.map, d.cur[0], d.cur[1], extra);
      m.update(dt, { speed: d.sp, look: new this.T.Vector3(cam.x, cam.y, cam.z), ceiling: this.ceil, calm: this.fun, thick: this.funThick(m) });
      if (this.fun) this.funRig(m, dt);
    });
  },
};

export { LOOK, VTYPES };
