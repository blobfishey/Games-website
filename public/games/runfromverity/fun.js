// Run from Verity — 🌈 Fun mode in the browser (mixed into the game class: `this` is the game). Nothing scary: the
// level bright and pastel everywhere (no fog to speak of, no dark, no flicker), Verity a friendly being (a round head
// with big eyes and a smile, a soft round body, chunky arms and legs with mitts, bobbing and waving, in his type's
// colour), cheerful sounds (engine/funaudio.js), friendly words (funtext.js), no jump scares (a hug and confetti
// instead), and blasts as fireworks. It's all how it looks, sounds and reads: the server runs exactly the same game,
// his hit areas are where they always are, and a normal-mode player in the same room sees the normal game.
//
// On if this player turned it on for themselves (prefs.fun: the start screen, or the lobby panel) or the room's Mode
// setting is Fun (state.mode). It can come on or go off mid-round: everything here can be put back.
//
// Performance: nothing here adds or removes a light (that recompiles every shader). The level's colours are a
// uniform (world.js uFun), the lighting the light field and its uniforms, the camera's grade a uniform (post.js); his
// friendly body is a few extra meshes on each rig, compiled the first time Fun mode comes on.

import { funText, funTree, FUN_LEVELS, FUN_TAUNTS, funEvent, registerRoomText } from './funtext.js';
import { brainsAreStars, setBrainLook } from './engine/figures.js';
import { clipMaterial } from './engine/wallclip.js';
import { cellLit } from './engine/world.js';
import { setFunSounds } from './engine/funaudio.js';
import { ABILITIES } from './hud.js';
import * as M from './engine/maze.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const hash = (a, b) => { let h = (Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263)) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const lookDir = (yaw, pitch = 0) => [-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)];
const lerpAngle = (a, b, t) => { let d = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI; if (d < -Math.PI) d += Math.PI * 2; return a + d * t; };

/** Each type's friendly colour (his own colour, soft and bright), and its belly's. */
const FUN_SKIN = {
  verity: [0xffd23f, 0xfff0b0], lovity: [0xff9fcf, 0xffe0ef], falsity: [0x86b6ff, 0xdcebff],
  cruelty: [0xff5468, 0xffd0d8], obesity: [0xb57650, 0xff9ccf], lord: [0xc29cff, 0xf0e4ff], baby: [0xa8dcff, 0xeef8ff],
}; // (Cruelty strawberry red; Obesity a chocolate doughnut with pink icing; Baby Verity baby blue)
const FUN_THICK = 2.4; // × his arms and legs (chunky, not gaunt)
const FUN_NECK = 2.2; // × his neck
const FUN_PAL = [[1, 1, 1]]; // (every lamp the same warm white)
const CONFETTI = [0xff5fa2, 0xffd23f, 0x5fd3ff, 0x7dff8a, 0xc29cff, 0xff9a3c];

/** A sphere with white vertex colours (his skin material reads vertex colours: without them it renders black). */
function ball(T, r, ws = 24, hs = 16) {
  const g = new T.SphereGeometry(r, ws, hs);
  g.setAttribute('color', new T.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 3).fill(1), 3));
  return g;
}

export const FunMixin = {
  funInit() {
    this.fun = false;
    this.funFx = []; // confetti and stars in the air: { s (sprite), v, t, life, spin }
    registerRoomText(); // (the room's chat and results: funtext.js)
  },

  /** On for this player now? (their own toggle, or the room's Mode.) Puts it right if that's changed. */
  checkFun() {
    const on = Boolean(this.prefs && this.prefs.fun) || Boolean(this.state && this.state.mode === 'fun');
    if (on !== this.fun) this.setFun(on);
  },

  /** Text, as this player should read it. */
  ft(s) { return this.fun ? funText(s) : s; },

  /** Fun mode on or off (everything that's built so far; the rest follows as it's built). */
  setFun(on) {
    this.fun = on;
    brainsAreStars(on);
    if (this.wrap) this.wrap.classList.toggle('fun', on);
    this.funWatch(on);
    if (this.slots) for (const a of ABILITIES) { const s = this.slots.get(a.k); if (s) s.title = this.ft(`${a.name}: ${a.tip}`); }
    if (this.audio) setFunSounds(this.audio, on);
    if (this.built) this.funWorld(on);
    if (this.built && this.objFunChanged) this.objFunChanged(); // (objects: toy colours, or their own: objectsfx.js)
    if (!on && this.el) { // (the few lines built once, back as they were)
      this.el.nuke.querySelector('.rv-nuke-k').textContent = '☢️ NUKE INCOMING!!!';
      this.el.gone.querySelector('.rv-gone-title').textContent = 'THEY PUT YOU DOWN';
    }
    if (this.el && this.el.start && this.el.start.classList.contains('open') && this.built) this.restart(Boolean(this.startPaused));
  },

  /** Every bit of text in the game, as it's written (the HUD's own lines go through ft() first: setText). */
  funWatch(on) {
    if (this.funObs) { this.funObs.disconnect(); this.funObs = null; }
    if (!on || !this.wrap) return;
    funTree(this.wrap);
    this.funObs = new MutationObserver((list) => {
      for (const m of list) {
        if (m.type === 'characterData') funTree(m.target);
        else for (const n of m.addedNodes) funTree(n);
      }
    });
    this.funObs.observe(this.wrap, { childList: true, subtree: true, characterData: true });
  },

  /** The 3D side: the level's colours and light, his bodies, the stars, the effects' colours. */
  funWorld(on) {
    const U = this.U; const T = this.T;
    if (!U) return;
    U.uFun.value = on ? 1 : 0;
    if (on && !this.funSaved) { this.funSaved = { floor: U.uCellFloor.value }; U.uCellFloor.value = 0.35; } else if (!on && this.funSaved) {
      U.uCellFloor.value = this.funSaved.floor; this.funSaved = null;
      U.uCellColor.value.set(...this.theme.base); this.eventTint();
      this.scene.background.setRGB(0, 0, 0);
    }
    this.funPalette();
    for (const H of this.vs) if (H.m) this.befriend(H.m, H.type || 'verity', on);
    for (const g of this.ghostModels || (this.ghost ? [this.ghost] : [])) this.befriend(g, null, on, true);
    if (this.ghostMat && this.ghostMat.uniforms.uFun) this.ghostMat.uniforms.uFun.value = on ? 1 : 0;
    if (this.fakeM) this.befriend(this.fakeM, 'verity', on);
    for (const m of this.decoyRigs || []) this.befriend(m, 'lord', on);
    this.scene.traverse((o) => { if (o.userData && o.userData.brain) setBrainLook(T, o, on); });
    this.funFxMats(on);
    if (this.nukeFx && this.nukeFx.setFun) this.nukeFx.setFun(on);
    if (on) this.funCompile();
  },

  /** The friendly bodies' shaders, compiled now (once), not the moment he first comes into view. */
  funCompile() {
    if (this.funCompiled || !this.renderer) return;
    this.funCompiled = true;
    const shown = [];
    for (const H of this.vs) if (H.m && !H.m.root.visible) { H.m.root.visible = true; shown.push(H.m.root); }
    try { this.renderer.compile(this.scene, this.camera); } catch { /* fine: it compiles when it's drawn */ }
    for (const r of shown) r.visible = false;
  },

  /** The light field's lamp colours: every lamp warm white in Fun mode (the level's own palette otherwise). */
  funPalette() {
    const f = this.level && this.level.field;
    if (f) f.pal = this.fun ? FUN_PAL : (this.theme.palette || [[1, 1, 1]]);
  },

  /** The effects' colours: glitter for sparks, pastel puffs for dust, pink pews for tracers and lasers. */
  funFxMats(on) {
    const keep = this.funMat0 || (this.funMat0 = {
      spark: this.sparkMat && this.sparkMat.color.clone(), dust: this.dustMat && this.dustMat.color.clone(),
      tracer: this.tracerMat && this.tracerMat.color.clone(), beam: this.beamMat && this.beamMat.color.clone(), dot: this.dotMat && this.dotMat.color.clone(),
    });
    const set = (mat, k, r, g, b) => { if (mat) { if (on) mat.color.setRGB(r, g, b); else if (keep[k]) mat.color.copy(keep[k]); } };
    set(this.sparkMat, 'spark', 3.2, 2.2, 3.4);
    set(this.dustMat, 'dust', 1, 0.85, 0.95);
    set(this.tracerMat, 'tracer', 3.6, 1.4, 3.0);
    set(this.beamMat, 'beam', 2.2, 0.5, 1.8);
    set(this.dotMat, 'dot', 3.4, 0.9, 2.8);
    if (on && !this.glitter && this.lib) {
      const dot = this.lib.dot();
      this.glitter = [[3.4, 1.2, 2.4], [3.2, 2.8, 0.8], [0.9, 2.6, 3.4], [1.2, 3.2, 1.4], [2.4, 1.6, 3.6]]
        .map((c) => new this.T.SpriteMaterial({ map: dot, color: new this.T.Color(...c), transparent: true, blending: this.T.AdditiveBlending, depthWrite: false }));
    }
  },

  /** A random glitter material (the sparks' in Fun mode). */
  glitterMat() { return this.glitter[(Math.random() * this.glitter.length) | 0]; },

  // ------------------------------------------------------------------- him
  /**
   * One of his bodies (made by makeMonster), friendly (on) or himself again: a round head with big eyes and a smile
   * in place of his sculpted one, a soft round body in place of his ribs, his arms and legs and neck in a smooth
   * skin of his type's colour (and chunky: updateHim), mitts for hands and feet. ghost: his ghost's body (it keeps its
   * glowing material).
   */
  befriend(m, type, on, ghost = false) {
    if (!m || !m.faceParts) return;
    if (on && !m.fun) this.buildFriend(m, ghost);
    const F = m.fun;
    if (!F) return;
    F.on = on;
    for (const p of m.faceParts) p.visible = !on;
    F.head.visible = on; F.body.visible = on;
    m.torso.material = on ? F.hidden : F.torsoMat;
    m.neck.material = on ? F.skin : F.neckMat;
    for (const L of m.limbParts) {
      for (const x of [L.upper, L.lower, ...L.joints]) x.material = on ? F.skin : F.mat0.get(x);
      L.end.geometry = on ? F.mitt : F.geo0.get(L.end);
      L.end.material = on ? F.skin : F.mat0.get(L.end);
    }
    this.funMarks(m, type, on);
    if (!ghost && type) this.funColour(m, type);
  },

  buildFriend(m, ghost) {
    const T = this.T;
    const F = m.fun = { mat0: new Map(), geo0: new Map(), torsoMat: m.torso.material, neckMat: m.neck.material };
    for (const L of m.limbParts) { for (const x of [L.upper, L.lower, L.end, ...L.joints]) F.mat0.set(x, x.material); F.geo0.set(L.end, L.end.geometry); }
    // (lit like the level, clipped by the walls like the rest of him, but in his own colours: no pastel wash)
    const lit = (mat) => { if (this.U) cellLit(mat, { ...this.U, uFun: { value: 0 } }); if (m.clip) clipMaterial(mat, m.clip); return mat; };
    F.skin = ghost ? m.mats.skin : lit(new T.MeshStandardMaterial({ color: 0xffd23f, roughness: 0.55, vertexColors: true }));
    F.belly = ghost ? m.mats.skin : lit(new T.MeshStandardMaterial({ color: 0xfff0b0, roughness: 0.6, vertexColors: true }));
    F.hidden = new T.MeshBasicMaterial({ visible: false });
    const depth = m.torso.customDepthMaterial || null;
    const own = (mesh) => { mesh.castShadow = !ghost; mesh.frustumCulled = false; if (depth) mesh.customDepthMaterial = depth; return mesh; };
    // the head: round, in head space (he looks down −z), about the size of his own
    const head = new T.Group();
    const skull = own(new T.Mesh(ball(T, 0.31, 32, 24), F.skin));
    skull.scale.set(1, 0.96, 1);
    head.add(skull);
    const white = new T.MeshBasicMaterial({ color: 0xffffff });
    const ink = new T.MeshBasicMaterial({ color: 0x2a1a14 });
    const pink = new T.MeshBasicMaterial({ color: 0xff8fb2 });
    const mouthMat = new T.MeshBasicMaterial({ color: 0x7a2630, side: T.DoubleSide });
    const tongue = new T.MeshBasicMaterial({ color: 0xff7f9a, side: T.DoubleSide });
    for (const mat of [white, ink, pink, mouthMat, tongue]) if (m.clip) clipMaterial(mat, m.clip);
    const eyes = [];
    for (const s of [-1, 1]) {
      const eye = new T.Group();
      eye.position.set(s * 0.115, 0.07, -0.255);
      const w = new T.Mesh(new T.SphereGeometry(0.09, 20, 14), white); w.scale.set(1, 1.12, 0.5); eye.add(w);
      const p = new T.Mesh(new T.SphereGeometry(0.05, 16, 12), ink); p.position.set(s * -0.01, -0.01, -0.03); p.scale.set(1, 1.15, 0.5); eye.add(p);
      const g = new T.Mesh(new T.SphereGeometry(0.017, 10, 8), white); g.position.set(s * -0.025, 0.02, -0.058); eye.add(g);
      head.add(eye);
      eyes.push(eye);
      const cheek = new T.Mesh(new T.SphereGeometry(0.055, 16, 12), pink);
      cheek.position.set(s * 0.2, -0.05, -0.215); cheek.scale.set(1, 0.6, 0.35); cheek.rotation.y = s * 0.7;
      head.add(cheek);
    }
    // a big open smile (a dark D with a tongue in it), and its line
    const mouth = new T.Group();
    mouth.position.set(0, -0.085, -0.285);
    const gape = new T.Mesh(new T.CircleGeometry(0.105, 28, Math.PI, Math.PI), mouthMat); gape.rotation.y = Math.PI; gape.scale.set(1, 0.85, 1); mouth.add(gape);
    const tg = new T.Mesh(new T.CircleGeometry(0.05, 20), tongue); tg.position.set(0, -0.06, -0.003); tg.scale.set(1.2, 0.55, 1); tg.rotation.y = Math.PI; mouth.add(tg);
    const lip = new T.Mesh(new T.TorusGeometry(0.105, 0.014, 8, 28, Math.PI), ink); lip.rotation.z = Math.PI; lip.scale.set(1, 0.85, 1); mouth.add(lip);
    mouth.rotation.x = 0.25; // (following the curve of his face)
    head.add(mouth);
    head.traverse((o) => { if (o.isMesh) { o.frustumCulled = false; if (o.material !== F.skin) o.castShadow = false; } });
    if (m.headPivot.layers.mask !== 1) head.traverse((o) => o.layers.set(1)); // (yours: hidden when you look out through his face)
    m.headG.add(head);
    // the body: soft and round, where his ribs were (torso space: up his spine is +y, his back +z)
    const body = new T.Group();
    const trunk = own(new T.Mesh(ball(T, 1, 32, 24), F.skin)); trunk.scale.set(0.5, 0.95, 0.42); trunk.position.set(0, 0.95, 0.02); body.add(trunk);
    const tum = own(new T.Mesh(ball(T, 1, 28, 20), F.belly)); tum.scale.set(0.38, 0.72, 0.3); tum.position.set(0, 0.88, -0.14); body.add(tum);
    m.torso.add(body);
    F.mitt = ball(T, 0.085, 18, 12);
    F.mitt.scale(1, 0.75, 1.25); F.mitt.translate(0, 0, -0.05);
    F.head = head; F.body = body; F.eyes = eyes; F.mouth = mouth;
    F.blinkT = 1 + Math.random() * 3; F.blink = 0;
    // each type's own trimmings (shown by funMarks)
    F.marks = this.funTrims(m, F, ghost);
  },

  /** The types' friendly trimmings: Lovity's hearts and bow, Falsity's blue bow, Cruelty's soft plush spines. */
  funTrims(m, F, ghost) {
    const T = this.T;
    const lit = (c) => { const mat = new T.MeshStandardMaterial({ color: c, roughness: 0.5, emissive: c, emissiveIntensity: 0.15 }); if (!ghost && this.U) cellLit(mat, { ...this.U, uFun: { value: 0 } }); if (m.clip) clipMaterial(mat, m.clip); return mat; };
    const bow = (c) => {
      const g = new T.Group(); const mat = lit(c);
      for (const s of [-1, 1]) { const w = new T.Mesh(new T.ConeGeometry(0.07, 0.14, 12), mat); w.rotation.z = s * Math.PI / 2; w.position.x = s * 0.07; g.add(w); }
      g.add(new T.Mesh(new T.SphereGeometry(0.035, 12, 8), mat));
      g.position.set(0.12, 0.27, -0.04); g.rotation.set(-0.3, 0, -0.35);
      F.head.add(g);
      return g;
    };
    const out = { lovity: [bow(0xff5fa2)], falsity: [bow(0x3f86ff)], cruelty: [], baby: [bow(0x9fd2ff)] }; // (Baby Verity: a baby-blue bow)
    if (m.marks && m.marks.hearts && m.marks.hearts[0]) {
      const geo = m.marks.hearts[0].geometry; const mat = m.marks.hearts[0].material;
      for (const [x, y, z, s, ry] of [[0, 1.25, 0.43, 0.26, 0], [0.3, 0.95, 0.3, 0.2, 0.9], [-0.3, 0.95, 0.3, 0.2, -0.9]]) {
        const h = new T.Mesh(geo, mat); h.position.set(x, y, z); h.scale.setScalar(s); h.rotation.y = ry; F.body.add(h); out.lovity.push(h);
      }
    }
    const spine = lit(0xd8473a);
    for (let k = 0; k < 6; k++) {
      const b = new T.Mesh(new T.SphereGeometry(0.075, 14, 10), spine);
      b.position.set(0, 0.45 + k * 0.22, 0.41 - Math.abs(k - 2.5) * 0.02); b.scale.set(0.8, 1, 1.25);
      F.body.add(b); out.cruelty.push(b);
    }
    for (const list of Object.values(out)) for (const o of list) { o.visible = false; o.traverse((x) => { if (x.isMesh) x.frustumCulled = false; }); }
    return out;
  },

  /** Which trimmings show (and his own marks hidden, all but the Lord's crown, which sits on the round head). */
  funMarks(m, type, on) {
    const F = m.fun;
    if (F && F.marks) for (const [k, list] of Object.entries(F.marks)) for (const o of list) o.visible = on && k === type;
    if (!m.marks) return;
    if (on) for (const [k, list] of Object.entries(m.marks)) for (const o of list) o.visible = k === 'crown' && type === 'lord';
    else if (type) this.dressBody(m, type); // (his own marks back: typefx.js)
  },

  /** His friendly colour (his type's). */
  funColour(m, type) {
    const F = m.fun;
    if (!F || F.skin === m.mats.skin) return;
    const c = FUN_SKIN[type] || FUN_SKIN.verity;
    F.skin.color.setHex(c[0]); F.belly.color.setHex(c[1]);
  },

  /** Every frame, after he's moved (in Fun mode): his chunky neck, his eyes blinking, a happy squint while he hugs. */
  funRig(m, dt, st = 'hunt') {
    const F = m.fun;
    if (!F || !F.on) return;
    m.neck.scale.x = FUN_NECK; m.neck.scale.z = FUN_NECK;
    F.blinkT -= dt;
    if (F.blinkT < 0) { F.blinkT = 2 + Math.random() * 3.5; F.blink = 0.14; }
    F.blink = Math.max(0, F.blink - dt);
    const hug = st === 'grab' || st === 'eat';
    const sy = st === 'down' ? 0.12 : F.blink > 0 ? 0.1 : hug ? 0.45 : 1;
    for (const e of F.eyes) e.scale.y += (sy - e.scale.y) * Math.min(1, dt * 18);
    const big = hug ? 1.25 : st === 'down' ? 0.6 : 1;
    F.mouth.scale.x += (big - F.mouth.scale.x) * Math.min(1, dt * 8); F.mouth.scale.y = F.mouth.scale.x;
  },

  /** How thick his arms and legs are drawn (his type's, and chunky in Fun mode). */
  funThick(m) { return (m.thick || 1) * (this.fun ? FUN_THICK : 1); },

  // ---------------------------------------------------------- the light
  /** Every cell's light in Fun mode: bright and warm everywhere; the Events and his tricks only dim it a little. */
  funCells(L, now, t) {
    const map = this.map; const { cols, rows } = map;
    const bl = this.blackout;
    let dim = 1;
    if (this.eventId === 'dark') dim = 0.8; // (Lights Out: a glow party, a little lower)
    if (bl && now >= bl.at && now < bl.until + 1200) dim = Math.min(dim, 0.8);
    if (this.final) dim *= 0.95;
    const fls = this.flickers;
    const surges = this.surges;
    const zap = this.zapCell != null && t < this.zapUntil ? this.zapCell : -1;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const i = r * cols + c;
        let lv = 1.02 * dim;
        const cx = M.center(c); const cz = M.center(r);
        // (his Flicker: the lights there twinkle, softly)
        for (let q = 0; q < fls.length; q++) { const fl = fls[q]; if (now < fl.until && Math.hypot(cx - fl.x, cz - fl.z) <= fl.rad) { lv *= 0.82 + 0.18 * hash(i, Math.floor(t * 6)); break; } }
        for (let q = 0; q < surges.length; q++) { const s = surges[q]; const d = Math.hypot(cx - s.x, cz - s.z); if (d < 12) lv *= 1 + (1 - (t - s.t)) * 0.6 * (1 - d / 12); }
        if (i === zap) lv *= 1.5;
        L[i] = lv;
      }
    }
    // the light's colour: warm white; the Rainbow Moon (the Blood Moon), slowly through the rainbow
    const C = this.U.uCellColor.value;
    if (this.eventId === 'bloodmoon') C.set(0.86 + 0.14 * Math.cos(t * 0.5), 0.86 + 0.14 * Math.cos(t * 0.5 + 2.1), 0.86 + 0.14 * Math.cos(t * 0.5 + 4.2));
    else if (this.eventId === 'haunted') C.set(0.93, 0.97, 1.05);
    else C.set(1.0, 0.97, 0.93);
  },

  /** The air in Fun mode: a light, pastel haze far off (a soft candyfloss pink for the Mist), never dark. */
  funFog(fog) {
    const mist = this.eventId === 'mist';
    const t = this.time;
    if (mist) fog.color.setRGB(0.96, 0.84, 0.92);
    else if (this.eventId === 'bloodmoon') fog.color.setRGB(0.86 + 0.1 * Math.cos(t * 0.5), 0.86 + 0.1 * Math.cos(t * 0.5 + 2.1), 0.88 + 0.1 * Math.cos(t * 0.5 + 4.2));
    else fog.color.setRGB(0.9, 0.9, 0.96);
    fog.density = mist ? (this.role === 'verity' ? 0.09 : 0.12) : (this.theme.far ? 0.03 : 0.018);
    this.scene.background.copy(fog.color);
  },

  /** The camera's settings in Fun mode (the loop's): no fear, red, glitch or hunter's yellow; fades go pastel. */
  funPost(u) {
    u.fun = 1; u.fear = 0; u.red = 0; u.glitch = 0; u.hunter = 0;
    u.flash = Math.min(u.flash, 0.55);
    if ((this.nukeTint || 0) > 0.01) { const k = this.time * 1.5; u.tint = [1 + 0.4 * Math.cos(k), 1 + 0.4 * Math.cos(k + 2.1), 1 + 0.4 * Math.cos(k + 4.2)]; u.tintAmt = Math.min(u.tintAmt, 0.25); } else if (this.eventId === 'bloodmoon') {
      const k = this.time * 0.4;
      u.tint = [1 + 0.35 * Math.cos(k), 1 + 0.35 * Math.cos(k + 2.1), 1 + 0.35 * Math.cos(k + 4.2)]; u.tintAmt = Math.max(u.tintAmt, 0.08);
    } else u.tintAmt = Math.min(u.tintAmt, 0.3);
    return u;
  },

  // ------------------------------------------------------ hugs and surprises
  /** Caught (pinned), in Fun mode: you look up at him, he gives you a big hug; tagged, a soft pastel fade. */
  funDyingView(dt) {
    const D = this.dying;
    D.t += dt;
    const p = this.p;
    const H = this.hOf(D.vi);
    const head = H.m.headWorld(this.tmpHead2 || (this.tmpHead2 = new this.T.Vector3()));
    p.eye += (1.2 - p.eye) * Math.min(1, dt * 4);
    const eye = [p.pos[0], p.eye, p.pos[2]];
    const dx = head.x - eye[0]; const dy = head.y - eye[1]; const dz = head.z - eye[2];
    if (Math.hypot(dx, dy, dz) > 0.5) {
      p.yaw = lerpAngle(p.yaw, Math.atan2(-dx, -dz), Math.min(1, dt * 6));
      p.pitch += (Math.atan2(dy, Math.hypot(dx, dz)) - p.pitch) * Math.min(1, dt * 6);
    }
    this.scareLight.intensity = 0;
    if (D.kind === 'eat') {
      const when = D.gulp ? 0.26 : 0.55;
      if (D.t > when && !D.hugged) {
        D.hugged = true;
        if (this.audio) this.audio.aww(null);
        this.funConfetti([head.x, head.y - 0.2, head.z], 50, 1.2, true);
      }
      this.black = (D.gulp ? clamp((D.t - 0.28) * 4, 0, 1) : clamp((D.t - 0.9) * 2, 0, 1)) * 0.85; // (to a soft pastel: post.js)
    }
    return { eye, yaw: p.yaw, pitch: p.pitch, fov: this.prefs.fov - 6, roll: 0 };
  },

  /** He's got you (Fun mode): "Caught you!", and a little burst of stars. */
  funCaught() {
    this.message('🤗 Caught you! Big hug! (Your friends can still get you free.)', 2600, 'bad');
    const f = lookDir(this.p.yaw, 0);
    this.funConfetti([this.p.pos[0] + f[0] * 1.2, 1.4, this.p.pos[2] + f[2] * 1.2], 24, 0.8, true);
  },

  /** A jump scare (his face, his ghost's, the staff's), in Fun mode: confetti and a giggle instead. */
  funSurprise(kind) {
    if (this.audio) { this.audio.popper(null); this.audio.funGiggle(null); }
    const f = lookDir(this.viewYaw ?? this.p.yaw, 0);
    const cam = this.camera.position;
    this.funConfetti([cam.x + f[0] * 1.3, cam.y + 0.1, cam.z + f[2] * 1.3], 70, 1.4);
    this.message(kind === 'ghost' ? '👻 Boo! A friendly ghost says hello.' : '🎉 Surprise!', 1800, 'good');
    try { if (this.ctx.ui.confetti) this.ctx.ui.confetti({ count: 60 }); } catch { /* fine */ }
  },

  /** Confetti (and stars) in the air at a point: n pieces, thrown out up to `spread` metres a second. */
  funConfetti(at, n = 40, spread = 1.5, stars = false) {
    const T = this.T;
    if (!T || !this.scene) return;
    if (!this.confettiMats) {
      const c = document.createElement('canvas'); c.width = 8; c.height = 8;
      const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(1, 2, 6, 4);
      const tex = new T.CanvasTexture(c);
      this.confettiMats = CONFETTI.map((hex) => new T.SpriteMaterial({ map: tex, color: new T.Color(hex).multiplyScalar(1.6), transparent: true, depthWrite: false }));
      const st = document.createElement('canvas'); st.width = 32; st.height = 32;
      const sg = st.getContext('2d'); sg.fillStyle = '#fff'; sg.translate(16, 17); sg.beginPath();
      for (let k = 0; k < 10; k++) { const a = (k / 10) * Math.PI * 2 - Math.PI / 2; const r = k % 2 ? 6 : 15; sg.lineTo(Math.cos(a) * r, Math.sin(a) * r); }
      sg.closePath(); sg.fill();
      this.starMat = new T.SpriteMaterial({ map: new T.CanvasTexture(st), color: new T.Color(3, 2.5, 0.8), transparent: true, depthWrite: false, blending: T.AdditiveBlending });
    }
    if (this.funFx.length > 600) return;
    for (let i = 0; i < n; i++) {
      const star = stars && i % 3 === 0;
      const s = new T.Sprite(star ? this.starMat : this.confettiMats[i % this.confettiMats.length]);
      s.position.set(at[0], at[1], at[2]);
      s.scale.setScalar(star ? 0.12 : 0.05 + Math.random() * 0.03);
      this.scene.add(s);
      const a = Math.random() * Math.PI * 2; const up = Math.random();
      this.funFx.push({ s, v: [Math.cos(a) * spread * (0.3 + Math.random()), 1 + up * 2.5 * spread, Math.sin(a) * spread * (0.3 + Math.random())], t: 0, life: 1.6 + Math.random() * 1.4, spin: (Math.random() - 0.5) * 12, star });
    }
  },

  /** Every frame (Fun mode or not: the last of the confetti falls either way). */
  updateFun(dt) {
    if (!this.funFx.length) return;
    for (const f of this.funFx) {
      f.t += dt;
      f.v[1] -= (f.star ? 2.2 : 3.2) * dt;
      for (let k = 0; k < 3; k++) f.v[k] *= 1 - dt * (f.star ? 1.2 : 2.4); // (fluttering down slowly)
      f.s.position.x += f.v[0] * dt; f.s.position.y = Math.max(0.02, f.s.position.y + f.v[1] * dt); f.s.position.z += f.v[2] * dt;
      if (!f.star) f.s.scale.x = Math.max(0.01, Math.abs(Math.sin(this.time * f.spin)) * 0.07);
      if (f.t >= f.life) { this.scene.remove(f.s); f.dead = true; }
    }
    this.funFx = this.funFx.filter((f) => !f.dead);
  },

  /** A taunt, as Fun mode says it (his lines, by number: funtext.js). */
  funTaunt(p) { return FUN_TAUNTS[p.i] || funText(p.text); },

  /** The level's lore and loading words, as Fun mode tells them. */
  funLevel(id) { return FUN_LEVELS[id] || null; },

  /** The round's Event, as Fun mode tells it. */
  funEventInfo(ev) { return this.fun ? funEvent(ev) : ev; },
};
