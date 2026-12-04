// Run from Verity — what the hiders' abilities look like (engine/gear.js): a flashbang, a clear riot shield, night
// vision goggles and a laptop, on people (figures.js figures: gearProps) and in your own hands (the shield). A few
// hundred triangles each, lit like everything else (cellLit), and no lights of their own: the goggles' and the
// laptop's glow are just bright colours (the bloom does the rest).

import { cellLit } from './world.js';

const PI = Math.PI;

/** A flashbang: a stubby grey canister with a spoon and a pin ring. */
export function makeFlashbang(T, U) {
  const g = new T.Group();
  const body = cellLit(new T.MeshStandardMaterial({ color: 0x6b7178, roughness: 0.45, metalness: 0.6 }), U);
  const dark = cellLit(new T.MeshStandardMaterial({ color: 0x24272b, roughness: 0.6, metalness: 0.4 }), U);
  const band = cellLit(new T.MeshStandardMaterial({ color: 0xd8c25a, roughness: 0.5 }), U);
  const can = new T.Mesh(new T.CylinderGeometry(0.032, 0.032, 0.11, 12), body);
  g.add(can);
  for (const y of [-0.035, 0.035]) { const r = new T.Mesh(new T.CylinderGeometry(0.0335, 0.0335, 0.012, 12), band); r.position.y = y; g.add(r); }
  const top = new T.Mesh(new T.CylinderGeometry(0.018, 0.024, 0.03, 10), dark);
  top.position.y = 0.07; g.add(top);
  const spoon = new T.Mesh(new T.BoxGeometry(0.014, 0.1, 0.006), dark);
  spoon.position.set(0.035, 0.03, 0); spoon.rotation.z = -0.12; g.add(spoon);
  const ring = new T.Mesh(new T.TorusGeometry(0.016, 0.003, 6, 12), dark);
  ring.position.set(-0.02, 0.09, 0); ring.rotation.y = PI / 2; g.add(ring);
  g.traverse((o) => { if (o.isMesh) o.castShadow = false; });
  return g;
}

/** A noisemaker: a little orange wind-up box with a speaker grille and a key on top. */
export function makeNoisemaker(T, U) {
  const g = new T.Group();
  const body = cellLit(new T.MeshStandardMaterial({ color: 0xe0782a, roughness: 0.55 }), U);
  const dark = cellLit(new T.MeshStandardMaterial({ color: 0x23201d, roughness: 0.7 }), U);
  const key = cellLit(new T.MeshStandardMaterial({ color: 0xc9b46a, roughness: 0.35, metalness: 0.7 }), U);
  const box = new T.Mesh(new T.BoxGeometry(0.1, 0.07, 0.07), body);
  g.add(box);
  const grille = new T.Mesh(new T.CylinderGeometry(0.024, 0.024, 0.006, 12), dark);
  grille.rotation.x = PI / 2; grille.position.z = 0.036; g.add(grille);
  const stem = new T.Mesh(new T.CylinderGeometry(0.005, 0.005, 0.03, 6), key);
  stem.position.y = 0.05; g.add(stem);
  const bow = new T.Mesh(new T.TorusGeometry(0.014, 0.004, 6, 10), key);
  bow.position.y = 0.075; g.add(bow);
  g.userData.key = bow;
  g.traverse((o) => { if (o.isMesh) o.castShadow = false; });
  return g;
}

/**
 * A clear riot shield: a curved polycarbonate panel with a black rim and a handle (its back, toward you, is +z).
 * w, h: its size (m).
 */
export function makeShield(T, U, { w = 0.56, h = 0.92, view = false } = {}) {
  const g = new T.Group();
  // (in your own hands it's right in front of your flashlight: unlit and faint there, or it'd be a white slab)
  const clear = view ? new T.MeshBasicMaterial({ color: 0x8fb4d8, transparent: true, opacity: 0.12, depthWrite: false, side: T.DoubleSide })
    : cellLit(new T.MeshStandardMaterial({ color: 0xcfe4ff, roughness: 0.08, metalness: 0.1, transparent: true, opacity: 0.32, depthWrite: false, side: T.DoubleSide }), U);
  const rim = view ? new T.MeshBasicMaterial({ color: 0x0c0d0f }) : cellLit(new T.MeshStandardMaterial({ color: 0x15171a, roughness: 0.7 }), U);
  const white = view ? new T.MeshBasicMaterial({ color: 0x9aa4ae, transparent: true, opacity: 0.35, depthWrite: false }) : cellLit(new T.MeshStandardMaterial({ color: 0xe8ecf2, roughness: 0.5, transparent: true, opacity: 0.85 }), U);
  // the panel: a shallow curve across
  const panel = new T.Mesh(new T.CylinderGeometry(1.2, 1.2, h, 14, 1, true, -w / 2.4, w / 1.2), clear);
  panel.rotation.y = PI; panel.position.z = 1.2 - 0.02;
  g.add(panel);
  // the rim, round the edge, and a white band across it
  const top = new T.Mesh(new T.BoxGeometry(w, 0.025, 0.03), rim); top.position.y = h / 2; g.add(top);
  const bot = top.clone(); bot.position.y = -h / 2; g.add(bot);
  for (const sx of [-1, 1]) { const side = new T.Mesh(new T.BoxGeometry(0.025, h, 0.03), rim); side.position.set(sx * (w / 2 - 0.012), 0, 0.03); g.add(side); }
  const stripe = new T.Mesh(new T.BoxGeometry(w * 0.96, 0.06, 0.004), white); stripe.position.set(0, h * 0.16, -0.004); g.add(stripe);
  if (!view) { const handle = new T.Mesh(new T.BoxGeometry(0.03, 0.16, 0.05), rim); handle.position.set(0, -0.02, 0.07); g.add(handle); } // (your own: you're holding it)
  g.userData.clear = clear;
  g.traverse((o) => { if (o.isMesh) o.castShadow = false; });
  return g;
}

/** Night vision goggles: two tubes on a strap, their lenses glowing faintly green (a bright colour: the bloom). */
export function makeGoggles(T, U) {
  const g = new T.Group();
  const dark = cellLit(new T.MeshStandardMaterial({ color: 0x1b1f1a, roughness: 0.55, metalness: 0.3 }), U);
  const lens = new T.MeshBasicMaterial({ color: new T.Color(0.25, 2.4, 0.5) });
  for (const sx of [-1, 1]) {
    const tube = new T.Mesh(new T.CylinderGeometry(0.022, 0.026, 0.07, 10), dark);
    tube.rotation.x = PI / 2; tube.position.set(sx * 0.035, 0, -0.03); g.add(tube);
    const glass = new T.Mesh(new T.CircleGeometry(0.019, 10), lens);
    glass.position.set(sx * 0.035, 0, -0.066); glass.rotation.y = PI; g.add(glass);
  }
  const bridge = new T.Mesh(new T.BoxGeometry(0.06, 0.03, 0.04), dark); bridge.position.set(0, 0.015, -0.01); g.add(bridge);
  const strap = new T.Mesh(new T.TorusGeometry(0.115, 0.008, 4, 18, PI * 1.2), dark);
  strap.rotation.set(PI / 2, 0, -PI * 0.1 + PI); strap.position.z = 0.05; g.add(strap);
  g.userData.lens = lens;
  g.traverse((o) => { if (o.isMesh) o.castShadow = false; });
  return g;
}

/** A laptop, open: a dark base and a screen glowing green with code (a canvas texture, drawn once). */
export function makeLaptop(T, U) {
  const g = new T.Group();
  const shell = cellLit(new T.MeshStandardMaterial({ color: 0x2a2d33, roughness: 0.45, metalness: 0.5 }), U);
  const base = new T.Mesh(new T.BoxGeometry(0.32, 0.018, 0.22), shell); g.add(base);
  const lid = new T.Group(); lid.position.set(0, 0.009, 0.11); lid.rotation.x = -0.32; g.add(lid);
  const back = new T.Mesh(new T.BoxGeometry(0.32, 0.21, 0.012), shell); back.position.y = 0.105; lid.add(back);
  const cv = document.createElement('canvas'); cv.width = 128; cv.height = 80;
  const c = cv.getContext('2d');
  c.fillStyle = '#020a04'; c.fillRect(0, 0, 128, 80);
  c.font = '7px monospace, "Noto Color Emoji"';
  for (let y = 7; y < 80; y += 8) {
    c.fillStyle = Math.random() < 0.2 ? '#7dffb0' : '#2bd66a';
    let line = ''; const n = 6 + Math.floor(Math.random() * 18);
    for (let k = 0; k < n; k++) line += '0123456789abcdef{}();=<>'[Math.floor(Math.random() * 24)];
    c.fillText(line, 4 + Math.random() * 10, y);
  }
  const tex = new T.CanvasTexture(cv);
  if ('colorSpace' in tex) tex.colorSpace = T.SRGBColorSpace;
  const screen = new T.Mesh(new T.PlaneGeometry(0.29, 0.18), new T.MeshBasicMaterial({ map: tex, color: new T.Color(1.6, 1.6, 1.6) }));
  screen.position.set(0, 0.105, -0.0065); screen.rotation.y = PI; lid.add(screen);
  g.userData.tex = tex;
  g.traverse((o) => { if (o.isMesh) o.castShadow = false; });
  return g;
}

/**
 * The abilities on someone's figure (figures.js makeHider): the goggles on their head, the shield on their arm, the
 * laptop in their hands. set({ goggles, shield, laptop }) shows what's on; dispose() tidies up.
 */
export function gearProps(T, U, fig) {
  let goggles = null; let shield = null; let laptop = null;
  const out = {
    set({ goggles: gg = false, shield: sh = false, laptop: lp = false }) {
      if (gg && !goggles) { goggles = makeGoggles(T, U); goggles.position.set(0, 0.12, -0.085); fig.headG.add(goggles); }
      if (goggles) goggles.visible = gg;
      if (sh && !shield) { shield = makeShield(T, U, { w: 0.5, h: 0.86 }); shield.position.set(-0.05, 1.12, -0.42); shield.rotation.y = 0.12; fig.root.add(shield); }
      if (shield) shield.visible = sh;
      if (lp && !laptop) { laptop = makeLaptop(T, U); laptop.position.set(0.02, 1.2, -0.3); laptop.rotation.set(0.12, PI, 0); fig.root.add(laptop); } // (open on their arm, in front of them)
      if (laptop) laptop.visible = lp;
      if (fig.rifle && fig.rifle.group) fig.rifle.group.visible = !lp; // (both hands on the keyboard)
    },
    dispose() {
      for (const m of [goggles, shield, laptop]) {
        if (!m) continue;
        if (m.parent) m.parent.remove(m);
        m.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
        if (m.userData.tex) m.userData.tex.dispose();
      }
    },
  };
  return out;
}

/**
 * Someone invisible (engine/gear.js invis): every mesh of theirs swapped for a faint shimmer (their teammates see a
 * ghost of them; one of him, right up close, a ripple). on false puts them back. Returns the shimmer material (its
 * opacity is the caller's to pulse).
 */
export function setShimmer(T, fig, on, mat) {
  const root = fig.root;
  if (on && root.userData.shimmer) return root.userData.shimmer;
  if (!on && !root.userData.shimmer) return null;
  if (on) {
    const sm = mat || new T.MeshBasicMaterial({ color: 0xbfe8ff, transparent: true, opacity: 0.12, depthWrite: false, blending: T.AdditiveBlending });
    root.traverse((o) => { if (o.isMesh && !o.userData.gmat) { o.userData.gmat = o.material; o.material = sm; } });
    root.userData.shimmer = sm;
    if (fig.tag) fig.tag.visible = false;
    return sm;
  }
  root.traverse((o) => { if (o.isMesh && o.userData.gmat) { o.material = o.userData.gmat; delete o.userData.gmat; } });
  root.userData.shimmer = null;
  if (fig.tag) fig.tag.visible = true;
  return null;
}
