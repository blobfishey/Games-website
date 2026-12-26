// Run from Verity — the figures: the hiders (a jacket in their colour, a backpack, a laser carbine with a scope,
// a flashlight and a laser under the barrel), the carbine as you hold it, the walls of cardboard boxes they put
// down, the things on the floor (ammo, almond water, batteries, flat-packed boxes), the ghost he sends, and the
// brain. Built from code; no model files.
//
// Figures face −z at rotation.y = 0, the same way a yaw of 0 looks.

import { cellLit } from './world.js';
import { CLIP_GLSL, clipUniforms, makeClip } from './wallclip.js';
import { makePart } from './partmodels.js';
import { fitKit, prepGun } from './attachmodels.js';
import { kitCode } from './attachments.js';
import { WRAPS } from './winter.js';

import { applySkin } from './skins.js';
import { ELF, SHIRT, makeElf, makeCrown, makeShirt, makeCap } from './wear.js';
const PI = Math.PI;

// ------------------------------------------------------------------- guns
/**
 * A kit for building a gun out of parts, facing −z, the trigger near the origin. Every gun has a laser module (a
 * red eye) and a flashlight (a lens), and anchors: muzzle (where the shots come out), laserTip, lightTip.
 *
 * The parts the Gunsmith can change (engine/attachments.js) are built into their own groups, `slots` (what it came
 * with: its factory optic, laser, magazine, muzzle device, grip, stock), and each slot has a named anchor where a
 * Gunsmith part goes on instead (engine/attachmodels.js fitKit): rail (the top, for optics), side (a laser), bore (the
 * end of the bare barrel, for a muzzle device), under (a grip), magwell (the top of the magazine; its −y is the way it
 * drops out), stock (the back of the receiver). `irons`: the iron sights, folding down (about their bases) under an
 * optic. U null: not lit by the level's light cells (the Gunsmith's own room).
 */
function gunKit(T, U, colors = {}) {
  const g = new T.Group();
  const lit = (m) => (U ? cellLit(m, U) : m);
  const M = {
    metal: lit(new T.MeshStandardMaterial({ color: colors.metal ?? 0x2a2c30, roughness: 0.38, metalness: 0.65 })),
    poly: lit(new T.MeshStandardMaterial({ color: colors.poly ?? 0x1a1b1d, roughness: 0.62, metalness: 0.1 })),
    tan: lit(new T.MeshStandardMaterial({ color: colors.tan ?? 0x6b5d45, roughness: 0.7 })),
    wood: lit(new T.MeshStandardMaterial({ color: colors.wood ?? 0x6a3f22, roughness: 0.55 })),
    steel: lit(new T.MeshStandardMaterial({ color: colors.steel ?? 0x9ea3a8, roughness: 0.22, metalness: 0.9 })),
    scope: lit(new T.MeshStandardMaterial({ color: 0x141517, roughness: 0.35, metalness: 0.5 })),
  };
  for (const k of ['metal', 'poly', 'tan', 'scope']) M[k].userData.base = { c: M[k].color.getHex(), r: M[k].roughness, m: M[k].metalness }; // (the factory finish: attachmodels.js applyFinish)
  const lens = new T.MeshPhysicalMaterial({ color: 0x0b1530, roughness: 0.05, metalness: 0.2, clearcoat: 1, emissive: 0x0a2050, emissiveIntensity: 0.4 });
  const shadow = (o) => { o.castShadow = true; return o; };
  const box = (w, h, d, m, x, y, z, rx = 0, ry = 0, rz = 0, parent = g) => {
    const o = shadow(new T.Mesh(new T.BoxGeometry(w, h, d), m));
    o.position.set(x, y, z); o.rotation.set(rx, ry, rz); parent.add(o); return o;
  };
  /** A cylinder along z (r → r2 from back to front). */
  const cyl = (r, len, m, x, y, z, seg = 14, parent = g, r2 = r) => {
    const o = shadow(new T.Mesh(new T.CylinderGeometry(r2, r, len, seg), m));
    o.rotation.x = -PI / 2; o.position.set(x, y, z); parent.add(o); return o;
  };
  /** A side profile (forward = +u, up = +y) extruded to its width. */
  const profile = (pts, width, m, bevel = 0.004, parent = g) => {
    const sh = new T.Shape();
    pts.forEach(([u, y, cu, cy], i) => {
      if (i === 0) sh.moveTo(u, y);
      else if (cu != null) sh.quadraticCurveTo(cu, cy, u, y);
      else sh.lineTo(u, y);
    });
    sh.closePath();
    const geo = new T.ExtrudeGeometry(sh, { depth: width - bevel * 2, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 2, curveSegments: 6 });
    geo.translate(0, 0, -(width - bevel * 2) / 2);
    geo.rotateY(PI / 2);
    const o = shadow(new T.Mesh(geo, m)); parent.add(o); return o;
  };
  const anchor = (x, y, z, parent = g) => { const o = new T.Object3D(); o.position.set(x, y, z); parent.add(o); return o; };
  const slots = {}; const anchors = {}; const irons = [];
  /** What it came with in a slot: a group of its own (hidden when a Gunsmith part goes on instead). */
  const slot = (name, parent = g) => { if (!slots[name]) { const s = new T.Group(); s.name = `factory-${name}`; parent.add(s); slots[name] = s; } return slots[name]; };
  /** A slot's anchor (rx, ry, rz: which way the part sits). */
  const at = (name, x, y, z, rx = 0, ry = 0, rz = 0, parent = g) => { const o = anchor(x, y, z, parent); o.rotation.set(rx, ry, rz); o.name = name; anchors[name] = o; return o; };
  /** An iron sight: a pivot at its base, folding flat when there's an optic on. */
  const iron = (x, y, z, parent = g) => { const p = new T.Group(); p.position.set(x, y, z); parent.add(p); irons.push(p); return p; };
  const laserMat = new T.MeshBasicMaterial({ color: 0x300000 });
  const lightMat = new T.MeshBasicMaterial({ color: 0x222222 });
  /** The laser eye (in the laser slot) and the flashlight lens, facing forward, with their anchors. */
  const optics = (laser, light, lr = 0.008, rr = 0.014) => {
    const ls = slot('laser');
    const le = new T.Mesh(new T.CircleGeometry(lr, 10), laserMat); le.position.set(laser[0], laser[1], laser[2]); le.rotation.y = PI; ls.add(le);
    const ll = new T.Mesh(new T.CircleGeometry(rr, 14), lightMat); ll.position.set(light[0], light[1], light[2]); ll.rotation.y = PI; g.add(ll);
    return { laserTip: anchor(laser[0], laser[1], laser[2] - 0.004, ls), lightTip: anchor(light[0], light[1], light[2] - 0.006) };
  };
  const extra = []; // (materials the Gunsmith's parts add: attachmodels.js)
  const done = (more) => {
    const mats = [...Object.values(M), lens, laserMat, lightMat];
    return { group: g, laserMat, lightMat, mats, extra, slots, anchors, irons, K: { T, U, M, lens, lit, extra, laserMat, lightMat }, ...more };
  };
  return { g, M, lens, box, cyl, profile, anchor, optics, done, slot, at, iron, lit };
}

/** The laser carbine (the one everyone starts with). */
export function buildRifle(T, U) {
  const K = gunKit(T, U);
  const { M, box, cyl, profile, slot, at, iron } = K;
  // the receiver, with the magazine well under it
  profile([[0.15, 0.036], [-0.13, 0.036], [-0.13, -0.034], [0.0, -0.034], [0.012, -0.048], [0.09, -0.048], [0.1, -0.034], [0.15, -0.034]], 0.048, M.metal);
  // the stock
  const st = slot('stock');
  profile([[-0.12, 0.032], [-0.34, 0.024], [-0.357, 0.0, -0.36, 0.022], [-0.355, -0.07], [-0.34, -0.08, -0.355, -0.083], [-0.2, -0.047], [-0.12, -0.033]], 0.04, M.tan, 0.004, st);
  box(0.044, 0.1, 0.012, M.poly, 0, -0.025, 0.36, 0, 0, 0, st); // butt pad
  at('stock', 0, 0.002, 0.124);
  // the grip, the trigger and its guard, the curved magazine
  profile([[-0.045, -0.034], [-0.07, -0.122], [-0.096, -0.13, -0.083, -0.137], [-0.104, -0.124], [-0.085, -0.034]], 0.034, M.poly, 0.005);
  box(0.008, 0.005, 0.055, M.metal, 0, -0.062, 0.03);
  box(0.006, 0.02, 0.006, M.metal, 0, -0.045, 0.02, 0.3);
  profile([[0.014, -0.048], [0.086, -0.048], [0.118, -0.175, 0.1, -0.11], [0.058, -0.186], [0.014, -0.048, 0.04, -0.12]], 0.027, M.metal, 0.003, slot('mag'));
  at('magwell', 0, -0.048, -0.05);
  // the handguard (octagonal), the rail along the top, the barrel and the muzzle brake, the sights
  const hg = cyl(0.031, 0.24, M.tan, 0, 0.0, -0.27, 8);
  hg.rotation.y = PI / 8;
  box(0.02, 0.008, 0.42, M.metal, 0, 0.041, -0.17);
  for (let k = 0; k < 13; k++) box(0.023, 0.004, 0.009, M.metal, 0, 0.047, -0.36 + k * 0.03);
  cyl(0.0105, 0.13, M.metal, 0, 0.012, -0.455);
  cyl(0.016, 0.05, M.poly, 0, 0.012, -0.53, 14, slot('muzzle'));
  at('bore', 0, 0.012, -0.515);
  box(0.006, 0.022, 0.006, M.metal, 0, 0.011, 0, 0, 0, 0, iron(0, 0.047, -0.37)); // front post
  box(0.022, 0.012, 0.01, M.metal, 0, 0.006, 0, 0, 0, 0, iron(0, 0.046, 0.11)); // rear
  box(0.03, 0.008, 0.02, M.metal, 0, 0.04, 0.125); // charging handle
  // scope (a compact 2×): tube, mounts, lenses
  const op = slot('optic');
  cyl(0.019, 0.2, M.scope, 0, 0.072, -0.02, 18, op);
  cyl(0.024, 0.04, M.scope, 0, 0.072, -0.12, 18, op);
  box(0.016, 0.03, 0.02, M.metal, 0, 0.048, -0.07, 0, 0, 0, op); box(0.016, 0.03, 0.02, M.metal, 0, 0.048, 0.04, 0, 0, 0, op);
  const lens = new T.Mesh(new T.CircleGeometry(0.021, 20), K.lens); lens.position.set(0, 0.072, -0.1405); lens.rotation.y = PI; op.add(lens);
  const back = new T.Mesh(new T.CircleGeometry(0.017, 20), K.lens); back.position.set(0, 0.072, 0.0805); op.add(back);
  at('rail', 0, 0.049, -0.03); at('front', 0, 0.049, -0.3);
  // laser module on the right of the handguard, flashlight on the left
  box(0.026, 0.026, 0.07, M.poly, 0.044, -0.004, -0.335, 0, 0, 0, slot('laser'));
  cyl(0.017, 0.085, M.poly, -0.044, -0.004, -0.345);
  const o = K.optics([0.044, -0.004, -0.3705], [-0.044, -0.004, -0.3885], 0.008, 0.015);
  at('side', 0.031, -0.004, -0.33); at('under', 0, -0.03, -0.29);
  return K.done({ id: 'carbine', muzzle: K.anchor(0, 0.012, -0.56), ...o, sightPt: [0, 0.072], ironPt: [0, 0.064], grips: [[0, -0.075, 0.07], [0, -0.03, -0.25]] });
}

/** The suppressed pistol: a slide that kicks back, a long can on the front. */
function buildPistol(T, U) {
  const K = gunKit(T, U, { poly: 0x16171a });
  const { M, box, cyl, profile, slot, at, iron } = K;
  const slide = new T.Group(); K.g.add(slide);
  profile([[0.165, 0.045], [-0.03, 0.045], [-0.035, 0.018], [0.165, 0.018]], 0.03, M.metal, 0.003, slide);
  for (let k = 0; k < 5; k++) box(0.031, 0.02, 0.003, M.poly, 0, 0.031, 0.015 + k * -0.006, 0, 0, 0, slide); // serrations
  box(0.005, 0.008, 0.006, M.metal, 0, 0.049, -0.155, 0, 0, 0, slide); // front sight
  const rear = iron(0, 0.045, 0.02, slide);
  box(0.004, 0.008, 0.006, M.metal, 0.007, 0.004, 0, 0, 0, 0, rear); box(0.004, 0.008, 0.006, M.metal, -0.007, 0.004, 0, 0, 0, 0, rear);
  at('rail', 0, 0.045, -0.01, 0, 0, 0, slide); // (a red dot rides on the slide)
  profile([[0.15, 0.018], [-0.02, 0.018], [-0.02, 0.0], [0.15, 0.0]], 0.028, M.poly, 0.003);
  profile([[0.015, 0.002], [-0.032, 0.002], [-0.064, -0.104], [-0.024, -0.112], [0.012, -0.012]], 0.031, M.poly, 0.004);
  box(0.006, 0.004, 0.046, M.poly, 0, -0.024, -0.03); box(0.006, 0.022, 0.005, M.poly, 0, -0.013, -0.053);
  box(0.005, 0.016, 0.005, M.metal, 0, -0.01, -0.022, 0.3);
  // the magazine: its floor plate under the grip, the rest of it up inside (it drops out on a reload)
  const wellA = at('magwell', 0, -0.106, 0.044, -0.31);
  const mg = slot('mag'); mg.position.copy(wellA.position); mg.rotation.copy(wellA.rotation);
  box(0.02, 0.1, 0.028, M.metal, 0, 0.052, 0, 0, 0, 0, mg); box(0.03, 0.008, 0.04, M.poly, 0, -0.002, 0.002, 0, 0, 0, mg);
  const can = slot('muzzle');
  cyl(0.018, 0.17, M.poly, 0, 0.031, -0.25, 18, can); // the suppressor
  cyl(0.0185, 0.012, M.metal, 0, 0.031, -0.172, 18, can);
  at('bore', 0, 0.031, -0.165);
  box(0.024, 0.018, 0.046, M.poly, 0, -0.009, -0.125); // laser + light
  const o = K.optics([0.006, -0.009, -0.1485], [-0.005, -0.009, -0.1485], 0.0045, 0.006);
  at('side', 0.014, 0.009, -0.1, 0, 0, 0);
  return K.done({ id: 'pistol', muzzle: K.anchor(0, 0.031, -0.34), ...o, sightPt: [0, 0.052], grips: [[0, -0.055, 0.04], [0, -0.07, 0.02]], slide });
}

/** The magnum: chrome, a long barrel, a six-shot cylinder that turns. */
function buildRevolver(T, U) {
  const K = gunKit(T, U);
  const { M, box, cyl, profile, at, iron } = K;
  profile([[0.065, 0.042], [-0.035, 0.042], [-0.046, 0.014], [-0.03, -0.012], [0.065, -0.012]], 0.03, M.steel, 0.003);
  cyl(0.012, 0.165, M.steel, 0, 0.027, -0.145, 16);
  box(0.012, 0.01, 0.165, M.steel, 0, 0.041, -0.145);
  box(0.014, 0.016, 0.12, M.steel, 0, 0.012, -0.12);
  const cylinder = new T.Group(); cylinder.position.set(0, 0.016, -0.012); K.g.add(cylinder);
  const cc = K.slot('mag', cylinder); // (the Gunsmith's cylinders go in here: they turn with it)
  cyl(0.025, 0.048, M.steel, 0, 0, 0, 18, cc);
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * PI * 2;
    box(0.007, 0.007, 0.05, M.poly, Math.cos(a) * 0.022, Math.sin(a) * 0.022, 0, 0, 0, a, cc);
  }
  at('magwell', 0, 0, 0, 0, 0, 0, cylinder);
  box(0.006, 0.018, 0.012, M.steel, 0, 0.047, 0.036, -0.4); // hammer
  profile([[-0.028, -0.01], [-0.068, -0.112], [-0.03, -0.118], [0.004, -0.01]], 0.034, M.wood, 0.005);
  box(0.006, 0.004, 0.044, M.steel, 0, -0.026, -0.005); box(0.006, 0.02, 0.005, M.steel, 0, -0.016, -0.027);
  box(0.005, 0.016, 0.005, M.steel, 0, -0.012, 0.003, 0.3);
  box(0.004, 0.012, 0.012, M.steel, 0, 0.052, -0.215); // front blade
  const rear = iron(0, 0.045, 0.03);
  box(0.004, 0.008, 0.008, M.steel, 0.007, 0.004, 0, 0, 0, 0, rear); box(0.004, 0.008, 0.008, M.steel, -0.007, 0.004, 0, 0, 0, 0, rear);
  at('rail', 0, 0.042, -0.012);
  at('bore', 0, 0.027, -0.227);
  box(0.02, 0.016, 0.04, M.poly, 0, -0.004, -0.185);
  const o = K.optics([0.005, -0.004, -0.2055], [-0.005, -0.004, -0.2055], 0.004, 0.005);
  at('side', 0.007, 0.012, -0.135);
  return K.done({ id: 'revolver', muzzle: K.anchor(0, 0.027, -0.23), ...o, sightPt: [0, 0.054], grips: [[0, -0.06, 0.045], [0, -0.072, 0.028]], cylinder });
}

/** The pump shotgun: a long barrel over its magazine tube, a wooden pump that racks back after every shot. */
function buildShotgun(T, U) {
  const K = gunKit(T, U);
  const { M, box, cyl, profile, slot, at, iron } = K;
  box(0.046, 0.058, 0.2, M.metal, 0, 0.002, 0.0);
  cyl(0.013, 0.5, M.metal, 0, 0.019, -0.35, 16);
  cyl(0.012, 0.42, M.metal, 0, -0.014, -0.31, 14, slot('mag'));
  at('magwell', 0, -0.014, -0.1);
  const pump = new T.Group(); pump.position.set(0, -0.012, -0.25); K.g.add(pump);
  cyl(0.022, 0.16, M.wood, 0, 0, 0, 16, pump);
  for (let k = 0; k < 6; k++) cyl(0.0225, 0.004, M.poly, 0, 0, -0.06 + k * 0.024, 16, pump);
  const st = slot('stock');
  profile([[-0.1, 0.018], [-0.42, -0.012], [-0.43, -0.095], [-0.39, -0.104], [-0.19, -0.062], [-0.08, -0.05], [-0.07, -0.026]], 0.044, M.wood, 0.005, st); // (the comb dropped 1.2-1.8 cm, 2026-12-03: it sat 3 mm under the sight line, and aiming put your eye in the wood)
  box(0.046, 0.11, 0.014, M.poly, 0, -0.045, 0.43, -0.1, 0, 0, st);
  at('stock', 0, 0.004, 0.1);
  box(0.007, 0.004, 0.05, M.metal, 0, -0.04, 0.03); box(0.007, 0.022, 0.005, M.metal, 0, -0.03, 0.005);
  box(0.005, 0.018, 0.005, M.metal, 0, -0.03, 0.03, 0.3);
  const bead = new T.Mesh(new T.SphereGeometry(0.004, 8, 6), M.steel); bead.position.set(0, 0.035, -0.59); K.g.add(bead);
  // ghost-ring sights (2026-12-03): the bead alone put the sight line 6 mm over the receiver, and aiming put your eye down
  // on the wood. A ring at the back and a post at the front raise it to 0.058 (they fold down under an optic: foldIrons)
  const rr = iron(0, 0.031, 0.075);
  box(0.012, 0.004, 0.022, M.metal, 0, 0.002, 0, 0, 0, 0, rr); box(0.005, 0.02, 0.007, M.metal, 0, 0.012, 0, 0, 0, 0, rr);
  const ring = new T.Mesh(new T.TorusGeometry(0.0085, 0.0022, 6, 18), M.metal); ring.position.set(0, 0.027, 0); rr.add(ring);
  const fp = iron(0, 0.032, -0.555);
  box(0.012, 0.005, 0.03, M.metal, 0, 0.0025, 0, 0, 0, 0, fp); box(0.004, 0.024, 0.005, M.metal, 0, 0.014, 0, 0, 0, 0, fp);
  at('rail', 0, 0.031, -0.02);
  at('bore', 0, 0.019, -0.6);
  box(0.026, 0.02, 0.05, M.poly, 0, -0.042, -0.5);
  const o = K.optics([0.006, -0.042, -0.5255], [-0.006, -0.042, -0.5255], 0.005, 0.007);
  at('side', 0.013, 0.019, -0.47);
  return K.done({ id: 'shotgun', muzzle: K.anchor(0, 0.019, -0.6), ...o, sightPt: [0, 0.058], ironPt: [0, 0.058], grips: [[0, -0.045, 0.12], [0, -0.034, -0.25]], pump });
}

/** The assault rifle: long rails, a big curved magazine, a holographic sight. */
function buildAssault(T, U) {
  const K = gunKit(T, U, { metal: 0x34373c, poly: 0x111214 });
  const { M, box, cyl, profile, slot, at, iron } = K;
  profile([[0.17, 0.04], [-0.14, 0.04], [-0.14, -0.034], [0.0, -0.034], [0.01, -0.05], [0.1, -0.05], [0.11, -0.034], [0.17, -0.034]], 0.05, M.metal);
  // a rail along the top of the receiver (for the optic), ridged
  box(0.022, 0.006, 0.22, M.metal, 0, 0.043, -0.03);
  for (let k = 0; k < 11; k++) box(0.025, 0.004, 0.009, M.metal, 0, 0.047, -0.13 + k * 0.02);
  box(0.054, 0.054, 0.3, M.poly, 0, 0.004, -0.32);
  for (let k = 0; k < 9; k++) { box(0.024, 0.006, 0.012, M.metal, 0, 0.034, -0.45 + k * 0.032); box(0.006, 0.02, 0.012, M.metal, 0.03, 0.004, -0.45 + k * 0.032); box(0.006, 0.02, 0.012, M.metal, -0.03, 0.004, -0.45 + k * 0.032); }
  cyl(0.0095, 0.14, M.metal, 0, 0.005, -0.54);
  cyl(0.015, 0.05, M.poly, 0, 0.005, -0.63, 6, slot('muzzle'));
  at('bore', 0, 0.005, -0.607);
  const st = slot('stock');
  cyl(0.014, 0.2, M.metal, 0, 0.014, 0.24, 14, st);
  profile([[-0.3, 0.03], [-0.36, 0.03], [-0.37, -0.08], [-0.33, -0.08], [-0.3, -0.02]], 0.04, M.poly, 0.004, st);
  at('stock', 0, 0.014, 0.14);
  profile([[-0.045, -0.034], [-0.07, -0.122], [-0.096, -0.13, -0.083, -0.137], [-0.104, -0.124], [-0.085, -0.034]], 0.034, M.poly, 0.005);
  box(0.008, 0.005, 0.055, M.metal, 0, -0.062, 0.03);
  box(0.006, 0.02, 0.006, M.metal, 0, -0.045, 0.02, 0.3);
  profile([[0.02, -0.05], [0.1, -0.05], [0.142, -0.24, 0.125, -0.14], [0.072, -0.256], [0.02, -0.05, 0.05, -0.16]], 0.03, M.poly, 0.003, slot('mag'));
  at('magwell', 0, -0.05, -0.061);
  // the holo sight: a hood with a pane of glass and a red ring in it
  const op = slot('optic');
  box(0.034, 0.012, 0.07, M.metal, 0, 0.05, -0.04, 0, 0, 0, op);
  box(0.004, 0.046, 0.06, M.poly, 0.019, 0.078, -0.04, 0, 0, 0, op); box(0.004, 0.046, 0.06, M.poly, -0.019, 0.078, -0.04, 0, 0, 0, op);
  box(0.042, 0.005, 0.064, M.poly, 0, 0.102, -0.04, 0, 0, 0, op);
  const glass = new T.Mesh(new T.PlaneGeometry(0.034, 0.042), new T.MeshBasicMaterial({ color: 0x6a90a0, transparent: true, opacity: 0.18, depthWrite: false }));
  glass.position.set(0, 0.078, -0.068); op.add(glass);
  const reticle = new T.Mesh(new T.RingGeometry(0.004, 0.0052, 18), new T.MeshBasicMaterial({ color: new T.Color(4, 0.4, 0.3), transparent: true, depthWrite: false }));
  reticle.position.set(0, 0.078, -0.066); reticle.rotation.y = PI; op.add(reticle);
  at('rail', 0, 0.049, -0.04); at('front', 0, 0.037, -0.43);
  // folding backup irons (down under the holo sight; up when there's no optic)
  const fr = iron(0, 0.037, -0.45);
  box(0.006, 0.036, 0.006, M.metal, 0, 0.02, 0, 0, 0, 0, fr); box(0.018, 0.012, 0.012, M.metal, 0, 0.006, 0, 0, 0, 0, fr);
  const rr = iron(0, 0.049, 0.07);
  box(0.022, 0.022, 0.008, M.metal, 0, 0.011, 0, 0, 0, 0, rr); box(0.004, 0.012, 0.008, M.metal, 0.006, 0.026, 0, 0, 0, 0, rr); box(0.004, 0.012, 0.008, M.metal, -0.006, 0.026, 0, 0, 0, 0, rr);
  // laser module on the right rail, flashlight on the left
  box(0.024, 0.024, 0.06, M.poly, 0.046, 0.004, -0.4, 0, 0, 0, slot('laser'));
  cyl(0.016, 0.08, M.poly, -0.044, 0.0, -0.4);
  const o = K.optics([0.046, 0.004, -0.4305], [-0.044, 0.0, -0.4405], 0.007, 0.014);
  at('side', 0.033, 0.004, -0.4); at('under', 0, -0.023, -0.37);
  return K.done({ id: 'rifle', muzzle: K.anchor(0, 0.005, -0.66), ...o, sightPt: [0, 0.078], ironPt: [0, 0.079], grips: [[0, -0.075, 0.07], [0, -0.03, -0.3]], mats2: [glass.material, reticle.material] });
}

/** The minigun: six barrels on a spinning drum, a motor, an ammo box and a belt, and two handles. */
function buildMinigun(T, U) {
  const K = gunKit(T, U, { metal: 0x2b2d31 });
  const { M, box, cyl, slot, at } = K;
  const spinner = new T.Group(); spinner.position.set(0, 0, -0.36); K.g.add(spinner);
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * PI * 2;
    cyl(0.0085, 0.56, M.metal, Math.cos(a) * 0.03, Math.sin(a) * 0.03, 0, 10, spinner);
  }
  for (const z of [-0.12, 0.12, 0.27]) cyl(0.043, 0.02, M.poly, 0, 0, z, 18, spinner);
  cyl(0.012, 0.6, M.poly, 0, 0, 0, 10, spinner); // the axle
  cyl(0.058, 0.22, M.metal, 0, 0, 0.03, 20); // the motor
  cyl(0.05, 0.03, M.poly, 0, 0, -0.095, 20);
  box(0.09, 0.12, 0.15, M.tan, -0.1, -0.05, 0.05, 0, 0, 0, slot('mag')); // ammo box
  at('magwell', -0.1, 0.01, 0.05);
  for (let k = 0; k < 7; k++) box(0.012, 0.008, 0.03, M.steel, -0.055 + k * 0.009, -0.0 + Math.sin(k / 6 * PI) * 0.02, 0.0, 0, 0, 0.3); // the belt
  // a carry handle on top and the spade grips at the back
  box(0.012, 0.06, 0.012, M.poly, 0, 0.07, -0.06); box(0.012, 0.06, 0.012, M.poly, 0, 0.07, -0.18);
  box(0.016, 0.014, 0.14, M.poly, 0, 0.1, -0.12);
  box(0.02, 0.1, 0.022, M.poly, 0.03, -0.05, 0.16, 0.25);
  box(0.06, 0.012, 0.012, M.metal, 0, 0.0, 0.15);
  box(0.024, 0.02, 0.05, M.poly, 0, 0.12, -0.16);
  const o = K.optics([0.006, 0.12, -0.1855], [-0.006, 0.12, -0.1855], 0.005, 0.007);
  at('side', 0.058, 0.0, 0.0); at('under', 0, -0.043, -0.44);
  return K.done({ id: 'minigun', muzzle: K.anchor(0, 0, -0.66), ...o, sightPt: [0, 0], grips: [[0.03, -0.06, 0.16], [0, 0.1, -0.12]], spinner });
}

/** The sniper rifle: a heavy barrel with a brake, a long scope, a bolt you work after every shot. */
function buildSniper(T, U) {
  const K = gunKit(T, U, { metal: 0x23251f, poly: 0x343a2a, tan: 0x5a5e44 });
  const { M, box, cyl, profile, slot, at } = K;
  profile([[0.16, 0.035], [-0.12, 0.035], [-0.12, -0.03], [0.16, -0.03]], 0.046, M.metal);
  box(0.02, 0.005, 0.24, M.metal, 0, 0.0375, -0.02); // a rail along the top
  for (let k = 0; k < 12; k++) box(0.023, 0.004, 0.008, M.metal, 0, 0.041, -0.13 + k * 0.02);
  cyl(0.014, 0.56, M.metal, 0, 0.004, -0.44, 16);
  const br = slot('muzzle');
  box(0.036, 0.03, 0.065, M.metal, 0, 0.004, -0.745, 0, 0, 0, br);
  for (const z of [-0.73, -0.755]) { box(0.038, 0.008, 0.008, M.poly, 0, 0.015, z, 0, 0, 0, br); box(0.038, 0.008, 0.008, M.poly, 0, -0.007, z, 0, 0, 0, br); }
  at('bore', 0, 0.004, -0.715);
  // the grip (a thumbhole), and the stock behind it with a cheek rest
  profile([[-0.11, 0.03], [-0.24, 0.034], [-0.24, -0.07], [-0.16, -0.12], [-0.08, -0.12], [-0.06, -0.03]], 0.044, M.tan, 0.006);
  const st = slot('stock');
  profile([[-0.235, 0.034], [-0.45, 0.04], [-0.47, -0.1], [-0.42, -0.11], [-0.235, -0.07]], 0.044, M.tan, 0.006, st);
  box(0.03, 0.03, 0.18, M.tan, 0, 0.048, 0.34, 0, 0, 0, st);
  box(0.046, 0.12, 0.014, M.poly, 0, -0.035, 0.475, 0, 0, 0, st);
  at('stock', 0, -0.012, 0.24);
  box(0.03, 0.05, 0.05, M.poly, 0, -0.055, 0.0);
  profile([[0.11, -0.03], [-0.09, -0.03], [-0.09, -0.02], [0.11, -0.02]], 0.05, M.tan);
  box(0.05, 0.04, 0.42, M.tan, 0, -0.03, -0.28);
  // the bolt (it lifts and draws back between shots)
  const bolt = new T.Group(); bolt.position.set(0.026, 0.018, 0.08); K.g.add(bolt);
  const arm = new T.Mesh(new T.CylinderGeometry(0.005, 0.005, 0.05, 8), M.steel); arm.rotation.z = PI / 2; arm.position.x = 0.025; bolt.add(arm);
  const knob = new T.Mesh(new T.SphereGeometry(0.011, 12, 8), M.poly); knob.position.x = 0.052; bolt.add(knob);
  // the scope (a long 8×)
  const op = slot('optic');
  cyl(0.02, 0.3, M.scope, 0, 0.085, -0.04, 20, op);
  cyl(0.024, 0.08, M.scope, 0, 0.085, -0.225, 22, op, 0.033);
  cyl(0.024, 0.07, M.scope, 0, 0.085, 0.14, 20, op);
  cyl(0.01, 0.024, M.scope, 0, 0.115, -0.04, 12, op).rotation.x = 0;
  cyl(0.01, 0.024, M.scope, 0.03, 0.085, -0.04, 12, op).rotation.set(0, 0, PI / 2);
  box(0.018, 0.04, 0.022, M.metal, 0, 0.052, -0.12, 0, 0, 0, op); box(0.018, 0.04, 0.022, M.metal, 0, 0.052, 0.06, 0, 0, 0, op);
  const lf = new T.Mesh(new T.CircleGeometry(0.03, 24), K.lens); lf.position.set(0, 0.085, -0.2655); lf.rotation.y = PI; op.add(lf);
  const lb = new T.Mesh(new T.CircleGeometry(0.02, 20), K.lens); lb.position.set(0, 0.085, 0.1755); op.add(lb);
  at('rail', 0, 0.043, -0.03); at('front', 0, 0.043, -0.125);
  // a folded bipod
  const bp = slot('grip');
  for (const sx of [-0.012, 0.012]) cyl(0.004, 0.2, M.metal, sx, -0.054, -0.52, 6, bp);
  box(0.03, 0.012, 0.03, M.metal, 0, -0.05, -0.42, 0, 0, 0, bp);
  at('under', 0, -0.05, -0.42);
  // the light under the forend, the laser on its right
  box(0.026, 0.02, 0.05, M.poly, 0, -0.054, -0.44);
  box(0.02, 0.022, 0.05, M.poly, 0.036, -0.03, -0.44, 0, 0, 0, slot('laser'));
  const o = K.optics([0.036, -0.03, -0.4655], [0, -0.054, -0.4655], 0.005, 0.007);
  at('side', 0.025, -0.03, -0.44);
  return K.done({ id: 'sniper', muzzle: K.anchor(0, 0.004, -0.78), ...o, sightPt: [0, 0.085], grips: [[0, -0.075, 0.07], [0, -0.04, -0.28]], bolt });
}

/** The rocket launcher: an olive tube on your shoulder, a rocket's warhead poking out the front, a pistol grip under it, a
 * flip-up sight and a flared blast cone at the back. */
function buildRpg(T, U) {
  const K = gunKit(T, U, { metal: 0x3a4030, poly: 0x1c1e1a, tan: 0x4e5638 });
  const { M, box, cyl, at, iron } = K;
  cyl(0.042, 0.82, M.tan, 0, 0.02, -0.12, 20); // the tube
  cyl(0.046, 0.05, M.poly, 0, 0.02, -0.5, 20); cyl(0.046, 0.04, M.poly, 0, 0.02, 0.1, 20); // bands
  cyl(0.066, 0.14, M.metal, 0, 0.02, 0.35, 20, K.g, 0.044); // the blast cone (wider at the back)
  // the rocket in the front of it: a warhead, olive with a steel tip
  const warhead = cyl(0.05, 0.12, M.tan, 0, 0.02, -0.59, 18, K.g, 0.03);
  const tip = new T.Mesh(new T.ConeGeometry(0.03, 0.07, 16), M.steel); tip.rotation.x = -PI / 2; tip.position.set(0, 0.02, -0.685); K.g.add(tip);
  // the grips, the trigger guard and a forward grip
  box(0.03, 0.1, 0.04, M.poly, 0, -0.06, 0.02, 0.25);
  box(0.006, 0.03, 0.05, M.poly, 0, -0.035, -0.02);
  box(0.03, 0.09, 0.035, M.poly, 0, -0.06, -0.24, 0.1);
  // a flip-up sight on the left of the tube (it folds down under an optic on top)
  const fs = iron(-0.045, 0.045, -0.18);
  box(0.012, 0.05, 0.03, M.metal, 0, 0.025, 0, 0, 0, 0, fs); box(0.02, 0.012, 0.012, M.metal, 0, 0.055, 0, 0, 0, 0, fs);
  box(0.012, 0.03, 0.02, M.metal, 0, 0.015, 0, 0, 0, 0, iron(-0.045, 0.045, 0.02));
  at('rail', 0, 0.062, -0.06);
  const o = K.optics([0.03, -0.01, -0.4], [-0.03, -0.01, -0.4], 0.005, 0.007);
  return K.done({ id: 'rpg', muzzle: K.anchor(0, 0.02, -0.72), ...o, sightPt: [-0.045, 0.1], grips: [[0, -0.075, 0.02], [0, -0.075, -0.24]], warhead: [warhead, tip] });
}

/**
 * The flamethrower: a long steel wand in a ribbed heat shield, a flared nozzle with a small blue pilot light burning
 * under it (and a ring round its tip that glows as it heats), a red pressure bottle slung under the wand with its gauge
 * and valve, a hose running back and down, a pistol grip with a big trigger, a handle under the front, a valve wheel. Its
 * two big fuel tanks go on your back (back: other people see them on you; your own you only feel).
 */
function buildFlamer(T, U) {
  const K = gunKit(T, U, { metal: 0x3a3c40, poly: 0x1c1d1f, tan: 0x8a261b });
  const { M, box, cyl, profile, slot, at } = K;
  const dark = new T.MeshBasicMaterial({ color: 0x070605 });
  // the receiver round the back of the wand (the valve block), and the wand going forward in its heat shield
  profile([[0.1, 0.034], [-0.12, 0.034], [-0.12, -0.03], [0.1, -0.03]], 0.054, M.metal);
  cyl(0.0125, 0.62, M.steel, 0, 0.012, -0.36, 14);
  cyl(0.029, 0.4, M.metal, 0, 0.012, -0.32, 18);
  for (let k = 0; k < 7; k++) cyl(0.0302, 0.01, M.poly, 0, 0.012, -0.15 - k * 0.055, 18); // (the shield's ribs)
  for (let k = 0; k < 6; k++) { const a = (k / 6) * PI * 2; box(0.004, 0.004, 0.36, M.poly, Math.cos(a) * 0.0295, 0.012 + Math.sin(a) * 0.0295, -0.32, 0, 0, a); }
  box(0.018, 0.012, 0.3, M.metal, 0, 0.046, -0.24); // (a carry rail along the top)
  // the nozzle (the factory 'muzzle': a jet or a fan tip goes on the bore instead), its tip glowing as it heats
  const nz = slot('muzzle');
  cyl(0.019, 0.06, M.metal, 0, 0.012, -0.585, 18, nz, 0.024);
  const bore = new T.Mesh(new T.CircleGeometry(0.015, 16), dark); bore.position.set(0, 0.012, -0.6155); bore.rotation.y = PI; nz.add(bore);
  const glowMat = new T.MeshBasicMaterial({ color: new T.Color(0.06, 0.012, 0.002) });
  const glow = new T.Mesh(new T.TorusGeometry(0.022, 0.0045, 6, 20), glowMat); glow.position.set(0, 0.012, -0.612); nz.add(glow);
  at('bore', 0, 0.012, -0.555);
  // the pilot light: an igniter under the end of the wand, and its little blue flame (always burning while it's out)
  box(0.014, 0.016, 0.05, M.metal, 0, -0.024, -0.535);
  const pilotMat = new T.MeshBasicMaterial({ color: new T.Color(0.35, 0.8, 3.4), transparent: true, opacity: 0.95, blending: T.AdditiveBlending, depthWrite: false });
  const haloMat = new T.MeshBasicMaterial({ color: new T.Color(0.1, 0.25, 1.4), transparent: true, opacity: 0.5, blending: T.AdditiveBlending, depthWrite: false });
  const pilot = new T.Mesh(new T.ConeGeometry(0.0055, 0.03, 8), pilotMat); pilot.rotation.x = -PI / 2; pilot.position.set(0, -0.024, -0.574);
  const halo = new T.Mesh(new T.SphereGeometry(0.011, 10, 8), haloMat); halo.scale.set(1, 1, 2); halo.position.set(0, -0.024, -0.572);
  K.g.add(pilot, halo);
  // the pressure bottle under the wand (the factory 'mag': its tank), a gauge on its side, a valve on its nose
  const tk = slot('mag');
  cyl(0.04, 0.22, M.tan, 0, -0.072, -0.21, 20, tk);
  for (const z of [-0.32, -0.1]) { const cap = new T.Mesh(new T.SphereGeometry(0.04, 18, 10), M.tan); cap.scale.set(1, 1, 0.45); cap.position.set(0, -0.072, z); cap.castShadow = true; tk.add(cap); }
  cyl(0.0415, 0.012, M.metal, 0, -0.072, -0.16, 20, tk); cyl(0.0415, 0.012, M.metal, 0, -0.072, -0.27, 20, tk); // (its straps)
  const face = new T.Mesh(new T.CircleGeometry(0.014, 16), new T.MeshBasicMaterial({ color: 0xd8d2c0 })); face.position.set(0.0412, -0.072, -0.21); face.rotation.y = PI / 2; tk.add(face);
  box(0.0015, 0.0012, 0.011, dark, 0.0418, -0.068, -0.213, 0.7, 0, 0, tk); // (its needle)
  cyl(0.008, 0.03, M.steel, 0, -0.06, -0.345, 10, tk);
  at('magwell', 0, -0.032, -0.21);
  // the hose: out of the back of the bottle, under the grip, and away down your side to the tanks on your back
  const hose = new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3([new T.Vector3(0, -0.072, -0.09), new T.Vector3(0.01, -0.1, 0.0), new T.Vector3(0.04, -0.15, 0.09), new T.Vector3(0.08, -0.26, 0.18), new T.Vector3(0.1, -0.42, 0.24)]), 20, 0.011, 8, false), M.poly);
  hose.castShadow = true; K.g.add(hose);
  // the pistol grip and its big trigger, a guard; the handle under the front (the factory 'grip')
  profile([[-0.045, -0.03], [-0.07, -0.122], [-0.096, -0.13, -0.083, -0.137], [-0.104, -0.124], [-0.085, -0.03]], 0.036, M.poly, 0.005);
  box(0.008, 0.005, 0.06, M.metal, 0, -0.06, 0.03);
  box(0.008, 0.034, 0.012, M.steel, 0, -0.042, 0.018, 0.35);
  const fg = slot('grip');
  box(0.03, 0.1, 0.032, M.poly, 0, -0.06, -0.4, 0.12, 0, 0, fg);
  box(0.034, 0.012, 0.04, M.metal, 0, -0.012, -0.4, 0, 0, 0, fg);
  at('under', 0, -0.018, -0.4);
  // a valve wheel on the left of the receiver
  const wheel = new T.Mesh(new T.TorusGeometry(0.018, 0.0035, 6, 16), M.steel); wheel.position.set(-0.034, 0.02, -0.02); wheel.rotation.y = PI / 2; K.g.add(wheel);
  box(0.004, 0.032, 0.004, M.steel, -0.034, 0.02, -0.02); box(0.004, 0.004, 0.032, M.steel, -0.034, 0.02, -0.02);
  // the flashlight lens on the left of the wand (no laser: the eye sits out of sight in the receiver)
  cyl(0.016, 0.07, M.poly, -0.046, 0.0, -0.17);
  const o = K.optics([0.0, 0.0, 0.05], [-0.046, 0.0, -0.2055], 0.002, 0.014);
  o.laserTip.parent.visible = false;
  // the tanks on your back: two tall red bottles, a grey one between them, the frame and the straps
  const back = new T.Group();
  const BK = (r, len, m, x, y) => { const c = new T.Mesh(new T.CylinderGeometry(r, r, len, 16), m); c.position.set(x, y, 0); c.castShadow = true; back.add(c); const tp = new T.Mesh(new T.SphereGeometry(r, 16, 8, 0, PI * 2, 0, PI / 2), m); tp.position.set(x, y + len / 2, 0); back.add(tp); return c; };
  BK(0.085, 0.5, M.tan, -0.095, 0); BK(0.085, 0.5, M.tan, 0.095, 0); BK(0.05, 0.36, M.metal, 0, 0.02);
  for (const y of [-0.16, 0.16]) { const b = new T.Mesh(new T.BoxGeometry(0.4, 0.025, 0.2), M.poly); b.position.set(0, y, 0.0); back.add(b); }
  const hose2 = new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3([new T.Vector3(0.095, -0.27, 0), new T.Vector3(0.18, -0.36, -0.05), new T.Vector3(0.24, -0.3, -0.2), new T.Vector3(0.2, -0.12, -0.32)]), 16, 0.014, 6, false), M.poly);
  back.add(hose2);
  return K.done({
    id: 'flamer', muzzle: K.anchor(0, 0.012, -0.62), ...o, sightPt: [0, 0.05], grips: [[0, -0.075, 0.02], [0, -0.075, -0.4]],
    pilot: [pilot, halo], glowMat, back, mats2: [pilotMat, haloMat, glowMat, dark, face.material],
  });
}

/**
 * The Accelerator (Tower Defense Simulator's tower, as a gun in your hands): a chunky plasma cannon in graphite and tan,
 * loosely a Half-Life gluon gun: a thick barrel in glowing coils ending in two open claws with a void-gem core floating
 * between them (purple, the tower's colour), an energy canister on the side (the factory 'mag': the core levels in the
 * Gunsmith swap it for more canisters, attachmodels.js; Level 5 makes the trim, accStrip, a hotter violet), a hose, grips, and two more canisters on your back. The core, the coils and the claws are what the
 * wind-up works on (gunMotion accel()).
 */
function buildAccel(T, U) {
  const K = gunKit(T, U, { metal: 0x4c4f56, poly: 0x1b1d22, tan: 0x9c8460, steel: 0xa4a9b0 });
  const { M, box, cyl, profile, slot, at } = K;
  const glowCol = (r, g, b) => new T.MeshBasicMaterial({ color: new T.Color(r, g, b) });
  const accGlow = glowCol(0.5, 0.14, 1.0); // (the core: gunMotion brightens it as it winds up)
  const accRing = glowCol(0.3, 0.08, 0.6);
  const accHot = glowCol(0.8, 0.5, 1.4);
  const strip = glowCol(0.45, 0.12, 0.95);
  // the body: a side profile with a stepped back, armour plates in tan over it
  profile([[0.17, 0.05], [-0.1, 0.062], [-0.135, 0.04], [-0.135, -0.04], [-0.02, -0.052], [0.02, -0.05], [0.17, -0.04]], 0.082, M.poly, 0.006);
  box(0.09, 0.016, 0.2, M.tan, 0, 0.068, -0.01);
  box(0.092, 0.05, 0.05, M.tan, 0, 0.01, 0.15);
  for (const sx of [-1, 1]) { box(0.006, 0.05, 0.16, M.metal, sx * 0.044, 0.004, -0.02); box(0.004, 0.012, 0.13, strip, sx * 0.0475, 0.01, -0.02); }
  box(0.05, 0.006, 0.12, strip, 0, 0.077, -0.01);
  for (let k = 0; k < 4; k++) box(0.092, 0.004, 0.012, M.metal, 0, 0.056, 0.06 + k * 0.02);
  // the barrel: a thick tube in three glowing coils, and a shroud behind it
  cyl(0.034, 0.12, M.metal, 0, 0.004, -0.2, 18);
  cyl(0.026, 0.3, M.steel, 0, 0.004, -0.31, 14);
  const coils = new T.Group(); coils.position.set(0, 0.004, 0); K.g.add(coils);
  for (const z of [-0.2, -0.265, -0.33]) { const c = new T.Mesh(new T.TorusGeometry(0.044, 0.0085, 8, 26), accRing); c.position.set(0, 0, z); coils.add(c); }
  for (const z of [-0.2, -0.265, -0.33]) { const c = new T.Mesh(new T.CylinderGeometry(0.036, 0.036, 0.02, 14), M.tan); c.rotation.x = PI / 2; c.position.set(0, 0.004, z + 0.026); K.g.add(c); }
  // the emitter: two open claws and the core floating between them
  const claws = [];
  for (const sx of [-1, 1]) {
    const g = new T.Group(); g.position.set(sx * 0.03, 0.004, -0.46); g.userData.sx = sx;
    const prong = new T.Mesh(new T.BoxGeometry(0.014, 0.05, 0.2), M.steel); prong.position.set(0, 0, 0.0); prong.castShadow = true; g.add(prong);
    const tip = new T.Mesh(new T.BoxGeometry(0.01, 0.034, 0.05), M.tan); tip.position.set(-sx * 0.003, 0, -0.1); tip.rotation.y = sx * 0.2; g.add(tip);
    const rail = new T.Mesh(new T.BoxGeometry(0.004, 0.01, 0.15), accGlow); rail.position.set(-sx * 0.0085, 0, 0.0); g.add(rail);
    K.g.add(g); claws.push(g);
  }
  const core = new T.Mesh(new T.SphereGeometry(0.027, 18, 12), accGlow); core.position.set(0, 0.004, -0.455); K.g.add(core);
  const hot = new T.Mesh(new T.SphereGeometry(0.013, 12, 8), accHot); hot.position.set(0, 0.004, -0.455); K.g.add(hot);
  cyl(0.012, 0.03, M.steel, 0, 0.004, -0.4, 10); // (the cradle the core floats off)
  // the energy canister on the left (the factory 'mag': one grey canister with a glowing window)
  const tk = slot('mag');
  cyl(0.034, 0.24, M.steel, -0.085, 0.0, 0.0, 20, tk);
  for (const z of [-0.12, 0.12]) { const cap = new T.Mesh(new T.SphereGeometry(0.034, 18, 10), M.steel); cap.scale.set(1, 1, 0.5); cap.position.set(-0.085, 0, z); cap.castShadow = true; tk.add(cap); }
  for (const z of [-0.07, 0.07]) cyl(0.0355, 0.014, M.tan, -0.085, 0.0, z, 20, tk);
  box(0.006, 0.05, 0.1, strip, -0.1195, 0.0, 0.0, 0, 0, 0, tk);
  box(0.03, 0.012, 0.05, M.metal, -0.06, 0.0, 0.07, 0, 0, 0, tk);
  at('magwell', 0, 0, 0);
  // the hose from the canister to the receiver, the grips (the pistol grip with its trigger, a handle under the front)
  const hose = new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3([new T.Vector3(-0.085, -0.02, 0.12), new T.Vector3(-0.06, -0.075, 0.13), new T.Vector3(-0.02, -0.08, 0.1), new T.Vector3(0.0, -0.03, 0.09)]), 14, 0.008, 6, false), M.poly);
  hose.castShadow = true; K.g.add(hose);
  profile([[-0.03, -0.05], [-0.055, -0.13], [-0.082, -0.138, -0.07, -0.145], [-0.092, -0.13], [-0.075, -0.05]], 0.038, M.poly, 0.005);
  box(0.008, 0.005, 0.06, M.metal, 0, -0.062, 0.03);
  box(0.008, 0.034, 0.012, M.steel, 0, -0.044, 0.02, 0.35);
  box(0.034, 0.1, 0.04, M.poly, 0, -0.085, -0.2, 0.1);
  box(0.04, 0.014, 0.05, M.tan, 0, -0.03, -0.2);
  at('under', 0, -0.03, -0.2);
  at('bore', 0, 0.004, -0.5);
  const o = K.optics([0, 0.0, 0.0], [-0.05, 0.0, -0.2], 0.002, 0.012);
  o.laserTip.parent.visible = false;
  // the canisters on your back: two tall grey ones with a glowing window each, the frame and the straps
  const back = new T.Group();
  const BK = (r, len, m, x, y) => { const c = new T.Mesh(new T.CylinderGeometry(r, r, len, 16), m); c.position.set(x, y, 0); c.castShadow = true; back.add(c); const tp = new T.Mesh(new T.SphereGeometry(r, 16, 8, 0, PI * 2, 0, PI / 2), m); tp.position.set(x, y + len / 2, 0); back.add(tp); return c; };
  BK(0.07, 0.46, M.steel, -0.09, 0); BK(0.07, 0.46, M.steel, 0.09, 0);
  for (const x of [-0.09, 0.09]) { const w = new T.Mesh(new T.BoxGeometry(0.02, 0.3, 0.012), strip); w.position.set(x, 0.0, 0.07); back.add(w); }
  for (const y of [-0.15, 0.15]) { const b = new T.Mesh(new T.BoxGeometry(0.34, 0.025, 0.18), M.tan); b.position.set(0, y, 0.0); back.add(b); }
  return K.done({
    id: 'accel', muzzle: K.anchor(0, 0.004, -0.5), ...o, sightPt: [0, 0.07], grips: [[0, -0.075, 0.02], [0, -0.1, -0.2]],
    accGlow, accRing, accHot, accStrip: strip, claws, coils, accCore: [core, hot], back, mats2: [accGlow, accRing, accHot, strip],
  });
}

/** The orbital strike cannon: white composite, a dish and an antenna, three glowing coils round the emitter. */
function buildOrbital(T, U) {
  const K = gunKit(T, U, { metal: 0x8a8f96, poly: 0x24262b });
  const { M, box, cyl, profile } = K;
  const white = K.lit(new T.MeshStandardMaterial({ color: 0xe8ebee, roughness: 0.35, metalness: 0.15 }));
  const glow = new T.MeshBasicMaterial({ color: new T.Color(0.4, 2.6, 3.4) });
  box(0.09, 0.1, 0.34, white, 0, 0.0, -0.08);
  box(0.094, 0.05, 0.26, M.poly, 0, -0.012, -0.1);
  box(0.004, 0.018, 0.2, glow, 0.048, 0.022, -0.1); box(0.004, 0.018, 0.2, glow, -0.048, 0.022, -0.1);
  cyl(0.032, 0.14, M.poly, 0, 0.0, -0.31, 18);
  const coils = [];
  for (const z of [-0.27, -0.31, -0.35]) {
    const c = new T.Mesh(new T.TorusGeometry(0.044, 0.007, 8, 24), glow);
    c.position.set(0, 0, z); K.g.add(c); coils.push(c);
  }
  const em = new T.Mesh(new T.CircleGeometry(0.024, 20), glow); em.position.set(0, 0, -0.3805); em.rotation.y = PI; K.g.add(em);
  // the uplink: a dish and an antenna
  const dish = new T.Mesh(new T.SphereGeometry(0.05, 18, 8, 0, PI * 2, 0, 1.0), white);
  dish.rotation.x = -0.5; dish.position.set(0, 0.075, 0.05); dish.scale.set(1, 0.45, 1); K.g.add(dish);
  const ant = new T.Mesh(new T.CylinderGeometry(0.0025, 0.0025, 0.1, 6), M.metal); ant.position.set(0.03, 0.11, 0.08); K.g.add(ant);
  const tip = new T.Mesh(new T.SphereGeometry(0.006, 8, 6), new T.MeshBasicMaterial({ color: new T.Color(4, 0.6, 0.4) })); tip.position.set(0.03, 0.162, 0.08); K.g.add(tip);
  // the grip, a forward grip, the stock, a holo sight with a cyan ring
  profile([[-0.03, -0.05], [-0.06, -0.14], [-0.09, -0.145, -0.08, -0.152], [-0.095, -0.136], [-0.07, -0.05]], 0.034, M.poly, 0.005);
  box(0.026, 0.075, 0.032, M.poly, 0, -0.085, -0.2);
  profile([[-0.09, 0.03], [-0.3, 0.02], [-0.31, -0.06], [-0.27, -0.07], [-0.09, -0.04]], 0.05, white, 0.006);
  box(0.032, 0.01, 0.06, M.metal, 0, 0.056, -0.12);
  box(0.004, 0.04, 0.05, M.poly, 0.018, 0.08, -0.12); box(0.004, 0.04, 0.05, M.poly, -0.018, 0.08, -0.12);
  box(0.04, 0.005, 0.054, M.poly, 0, 0.1, -0.12);
  const ring = new T.Mesh(new T.RingGeometry(0.0045, 0.006, 20), new T.MeshBasicMaterial({ color: new T.Color(0.4, 3, 4), transparent: true, depthWrite: false }));
  ring.position.set(0, 0.08, -0.142); ring.rotation.y = PI; K.g.add(ring);
  box(0.026, 0.02, 0.05, M.poly, 0, -0.044, -0.33);
  const o = K.optics([0.006, -0.044, -0.3555], [-0.006, -0.044, -0.3555], 0.005, 0.007);
  return K.done({
    id: 'orbital', muzzle: K.anchor(0, 0, -0.39), ...o, sightPt: [0, 0.08], grips: [[0, -0.075, 0.06], [0, -0.1, -0.2]], coils, glow,
    laserColor: [0.3, 2.6, 4], mats2: [white, glow, ring.material, tip.material],
  });
}

// ---- the secondaries (2026-12-26: engine/guns.js sec). Smaller and plainer than the main guns: no Gunsmith slots of
// their own (no FITS: attachments.js), just a magazine to drop on a reload and iron sights.

/** The Service Pistol: a plain polymer 9 mm, olive frame, black slide that kicks back. */
function buildSidearm(T, U) {
  const K = gunKit(T, U, { poly: 0x3b4030, metal: 0x1d1f22 });
  const { M, box, profile, slot, at, iron } = K;
  const slide = new T.Group(); K.g.add(slide);
  profile([[0.1, 0.042], [-0.075, 0.042], [-0.08, 0.017], [0.1, 0.017]], 0.028, M.metal, 0.003, slide);
  for (let k = 0; k < 6; k++) box(0.029, 0.018, 0.0025, M.poly, 0, 0.03, 0.08 - k * 0.005, 0, 0, 0, slide); // rear serrations
  box(0.03, 0.006, 0.03, M.metal, 0, 0.036, -0.02, 0, 0, 0, slide); // ejection port
  box(0.004, 0.007, 0.005, M.metal, 0, 0.046, -0.07, 0, 0, 0, slide); // front sight
  const rear = iron(0, 0.042, 0.09, slide);
  box(0.004, 0.007, 0.005, M.metal, 0.006, 0.004, 0, 0, 0, 0, rear); box(0.004, 0.007, 0.005, M.metal, -0.006, 0.004, 0, 0, 0, 0, rear);
  profile([[0.095, 0.017], [-0.075, 0.017], [-0.075, 0.0], [0.095, 0.0]], 0.026, M.poly, 0.003); // frame
  profile([[-0.03, 0.002], [-0.075, 0.002], [-0.1, -0.098], [-0.062, -0.104], [-0.022, -0.012]], 0.03, M.poly, 0.004); // grip
  for (let k = 0; k < 5; k++) box(0.031, 0.004, 0.02, M.metal, 0, -0.02 - k * 0.016, 0.075 - k * 0.004, 0.2); // grip texture
  box(0.006, 0.004, 0.04, M.poly, 0, -0.022, 0.03); box(0.006, 0.02, 0.005, M.poly, 0, -0.012, 0.01); // trigger guard
  box(0.004, 0.014, 0.004, M.metal, 0, -0.008, 0.036, 0.3); // trigger
  const wellA = at('magwell', 0, -0.1, 0.085, -0.2);
  const mg = slot('mag'); mg.position.copy(wellA.position); mg.rotation.copy(wellA.rotation);
  box(0.019, 0.09, 0.026, M.metal, 0, 0.046, 0, 0, 0, 0, mg); box(0.028, 0.008, 0.034, M.poly, 0, -0.002, 0.002, 0, 0, 0, mg);
  at('bore', 0, 0.03, -0.1);
  const o = K.optics([0.005, 0.006, -0.0755], [-0.005, 0.006, -0.0755], 0.003, 0.004);
  return K.done({ id: 'sidearm', muzzle: K.anchor(0, 0.03, -0.09), ...o, sightPt: [0, 0.05], ironPt: [0, 0.05], grips: [[0, -0.05, 0.075], [0, -0.065, 0.06]], slide });
}

/** The Machine Pistol: boxy, a long stick magazine, a stubby folding stock and a foregrip strap. */
function buildMpistol(T, U) {
  const K = gunKit(T, U, { metal: 0x26282c, poly: 0x121315 });
  const { M, box, cyl, profile, slot, at, iron } = K;
  box(0.034, 0.05, 0.19, M.metal, 0, 0.018, -0.02); // receiver
  box(0.036, 0.008, 0.15, M.poly, 0, 0.047, -0.02); // top cover
  const slide = new T.Group(); K.g.add(slide);
  box(0.012, 0.012, 0.02, M.steel, 0.02, 0.03, 0.03, 0, 0, 0, slide); // cocking knob (rides back)
  cyl(0.009, 0.05, M.metal, 0, 0.022, -0.135, 12); // barrel
  cyl(0.013, 0.025, M.poly, 0, 0.022, -0.16, 12); // compensator
  for (let k = 0; k < 3; k++) box(0.004, 0.006, 0.004, M.metal, 0, 0.035, -0.154 + k * 0.008);
  profile([[0.0, -0.006], [-0.03, -0.006], [-0.05, -0.1], [-0.012, -0.106], [0.016, -0.01]], 0.03, M.poly, 0.004); // grip
  box(0.006, 0.004, 0.034, M.poly, 0, -0.026, -0.026); box(0.004, 0.014, 0.004, M.metal, 0, -0.012, -0.02, 0.3);
  const wellA = at('magwell', 0, -0.006, -0.06);
  const mg = slot('mag'); mg.position.copy(wellA.position);
  box(0.018, 0.17, 0.026, M.metal, 0, -0.085, 0, 0, 0, 0, mg); box(0.024, 0.008, 0.032, M.poly, 0, -0.172, 0, 0, 0, 0, mg);
  const st = slot('stock'); // folded stock along the right side
  box(0.006, 0.012, 0.16, M.steel, 0.022, 0.02, 0.02, 0, 0, 0, st); box(0.006, 0.05, 0.012, M.steel, 0.022, 0.0, -0.06, 0, 0, 0, st);
  box(0.006, 0.006, 0.08, M.poly, -0.019, -0.01, -0.09); // strap
  box(0.004, 0.012, 0.005, M.metal, 0, 0.057, -0.1, 0, 0, 0, iron(0, 0.051, 0)); // front post
  const rr = iron(0, 0.051, 0.06); box(0.016, 0.008, 0.006, M.metal, 0, 0.004, 0, 0, 0, 0, rr);
  at('bore', 0, 0.022, -0.17);
  const o = K.optics([0.006, -0.005, -0.111], [-0.006, -0.005, -0.111], 0.003, 0.004);
  return K.done({ id: 'mpistol', muzzle: K.anchor(0, 0.022, -0.175), ...o, sightPt: [0, 0.062], ironPt: [0, 0.062], grips: [[0, -0.05, 0.025], [0, -0.09, -0.06]], slide });
}

/** The Snub Revolver: a short barrel, a fat five-shot cylinder that turns, a rubber grip. */
function buildHandcannon(T, U) {
  const K = gunKit(T, U, { steel: 0x6d7278, poly: 0x1c1a18 });
  const { M, box, cyl, profile, at, iron } = K;
  profile([[0.05, 0.042], [-0.03, 0.042], [-0.04, 0.012], [-0.025, -0.012], [0.05, -0.012]], 0.032, M.steel, 0.003); // frame
  cyl(0.014, 0.07, M.steel, 0, 0.028, -0.075, 16); // barrel
  box(0.016, 0.018, 0.07, M.steel, 0, 0.012, -0.07); // ejector shroud
  box(0.004, 0.008, 0.012, M.steel, 0, 0.046, -0.1, 0, 0, 0, iron(0, 0.04, 0)); // ramp front sight
  box(0.012, 0.005, 0.02, M.steel, 0, 0.0, 0, 0, 0, 0, iron(0, 0.045, 0.04)); // groove at the back
  const cylinder = new T.Group(); cylinder.position.set(0, 0.016, -0.01); K.g.add(cylinder);
  const cc = K.slot('mag', cylinder);
  cyl(0.028, 0.05, M.steel, 0, 0, 0, 20, cc);
  for (let k = 0; k < 5; k++) { const a = (k / 5) * PI * 2; box(0.008, 0.008, 0.052, M.poly, Math.cos(a) * 0.026, Math.sin(a) * 0.026, 0, 0, 0, a, cc); }
  at('magwell', 0, 0, 0, 0, 0, 0, cylinder);
  box(0.007, 0.02, 0.014, M.steel, 0, 0.047, 0.04, -0.4); // hammer
  profile([[-0.025, -0.01], [-0.062, -0.1], [-0.025, -0.108], [0.008, -0.01]], 0.036, M.poly, 0.006); // rubber grip
  for (let k = 0; k < 4; k++) box(0.038, 0.004, 0.024, M.poly, 0, -0.03 - k * 0.018, 0.035 + k * 0.01, 0.35); // finger grooves
  box(0.006, 0.004, 0.036, M.steel, 0, -0.024, -0.005); box(0.004, 0.015, 0.004, M.steel, 0, -0.012, 0.0, 0.3);
  at('bore', 0, 0.028, -0.11);
  const o = K.optics([0.006, 0.004, -0.106], [-0.006, 0.004, -0.106], 0.003, 0.004);
  return K.done({ id: 'handcannon', muzzle: K.anchor(0, 0.028, -0.115), ...o, sightPt: [0, 0.05], ironPt: [0, 0.05], grips: [[0, -0.05, 0.04], [0, -0.065, 0.025]], cylinder });
}

/** The Sawn-off: two short side-by-side barrels, a wooden pistol grip, a hinge that breaks open. */
function buildStubby(T, U) {
  const K = gunKit(T, U, { wood: 0x5a331b, steel: 0x3a3d42 });
  const { M, box, cyl, profile, slot, at } = K;
  box(0.05, 0.05, 0.1, M.steel, 0, 0.01, 0.03); // action
  const pump = new T.Group(); pump.position.set(0, 0.0, -0.02); K.g.add(pump); // (the barrels: they dip as it breaks open)
  cyl(0.012, 0.24, M.steel, 0.0125, 0.02, -0.12, 14, pump); cyl(0.012, 0.24, M.steel, -0.0125, 0.02, -0.12, 14, pump);
  box(0.006, 0.006, 0.24, M.steel, 0, 0.034, -0.12, 0, 0, 0, pump); // rib
  box(0.04, 0.022, 0.12, M.wood, 0, -0.005, -0.08, 0, 0, 0, pump); // forend
  const bead = new T.Mesh(new T.SphereGeometry(0.003, 8, 6), M.steel); bead.position.set(0, 0.04, -0.235); pump.add(bead);
  for (const x of [0.0125, -0.0125]) { const m = new T.Mesh(new T.CircleGeometry(0.009, 12), new T.MeshBasicMaterial({ color: 0x050505 })); m.position.set(x, 0.02, -0.241); m.rotation.y = PI; pump.add(m); }
  slot('mag', pump);
  at('magwell', 0, 0.02, 0.0, 0, 0, 0, pump);
  box(0.006, 0.016, 0.012, M.steel, 0.012, 0.042, 0.07, -0.3); box(0.006, 0.016, 0.012, M.steel, -0.012, 0.042, 0.07, -0.3); // hammers
  box(0.008, 0.012, 0.03, M.steel, 0, 0.04, 0.05); // top lever
  profile([[-0.06, 0.0], [-0.08, -0.01], [-0.13, -0.11], [-0.09, -0.118], [-0.05, -0.02]], 0.036, M.wood, 0.006); // pistol grip
  box(0.006, 0.004, 0.046, M.steel, 0, -0.022, 0.03); box(0.004, 0.015, 0.004, M.steel, 0, -0.01, 0.03, 0.3); box(0.004, 0.015, 0.004, M.steel, 0, -0.01, 0.042, 0.3);
  at('bore', 0, 0.02, -0.26);
  const o = K.optics([0.02, 0.0, -0.19], [-0.02, 0.0, -0.19], 0.003, 0.004);
  return K.done({ id: 'stubby', muzzle: K.anchor(0, 0.02, -0.265), ...o, sightPt: [0, 0.043], ironPt: [0, 0.043], grips: [[0, -0.05, 0.1], [0, -0.01, -0.09]], pump });
}

const BUILD = { carbine: buildRifle, pistol: buildPistol, revolver: buildRevolver, shotgun: buildShotgun, rifle: buildAssault, minigun: buildMinigun, flamer: buildFlamer, sniper: buildSniper, rpg: buildRpg, accel: buildAccel, orbital: buildOrbital, sidearm: buildSidearm, mpistol: buildMpistol, handcannon: buildHandcannon, stubby: buildStubby };

/**
 * Any of the guns (engine/guns.js), facing −z. Returns { id, group, muzzle, laserTip, lightTip, laserMat,
 * lightMat, mats, sight (the height of its sights), grips: [right hand, left hand], and its moving parts: slide,
 * cylinder, pump, spinner, bolt, coils }.
 */
export function buildGun(T, U, id, opts = {}) {
  const gun = prepGun((BUILD[id] || buildRifle)(T, U));
  // the parts fitted in the Gunsmith (engine/attachments.js), and its finish: lo, the cheap ones (other people's)
  if (opts.kit) fitKit(gun, opts.kit, { lo: Boolean(opts.lo), alwaysMap: Boolean(opts.alwaysMap) });
  if (opts.skin) applySkin(gun); // (a holiday skin, over whatever finish: engine/skins.js; looks only)
  return gun;
}

/** A gun's geometry and materials gone (its parts' too). */
export function disposeGun(gun) {
  gun.group.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
  if (gun.back) { if (gun.back.parent) gun.back.parent.remove(gun.back); gun.back.traverse((o) => { if (o.geometry) o.geometry.dispose(); }); } // (the flamethrower's tanks on your back)
  for (const m of gun.mats.concat(gun.mats2 || [], gun.extra || [])) m.dispose();
}

/**
 * A gun's moving parts after a shot: the pistol's slide, the magnum's cylinder turning, the shotgun's pump racking,
 * the sniper's bolt, the minigun's barrels spinning, the cannon's coils glowing as it charges.
 */
export function gunMotion(gun) {
  let t = 9; // seconds since the last shot
  let spin = 0; let spinWant = 0; let ang = 0; let cyl = 0; let cylWant = 0; let charge = 0; let clock = 0;
  let heat = 0; let heatWant = 0; // (the flamethrower's nozzle: how hot it is, 0…1)
  let acc = 0; let accWant = 0; let coilAng = 0; // (the Accelerator's charge)
  return {
    shot() { t = 0; if (gun.cylinder) cylWant += PI / 3; if (gun.warhead) for (const m of gun.warhead) m.visible = false; },
    /** The launcher: a rocket in the tube or not. */
    loaded(on) { if (gun.warhead) { gun.empty = !on; for (const m of gun.warhead) m.visible = Boolean(on) && t > 0.6; } },
    spinning(on) { spinWant = on ? 1 : 0; },
    get spin() { return spin; },
    /** The flamethrower going (its nozzle heats up, and cools slowly after). */
    burning(on) { heatWant = on ? 1 : 0; },
    /** The Accelerator winding up (0…1) or beaming (1.3): its core, coils and claws. */
    accel(k) { accWant = k; },
    get heat() { return heat; },
    charge(k) { charge = k; },
    update(dt) {
      t += dt; clock += dt;
      if (gun.slide) gun.slide.position.z = t < 0.09 ? 0.03 * Math.sin((t / 0.09) * PI) : 0;
      if (gun.pump) {
        const k = (t - 0.16) / 0.42;
        gun.pump.position.z = -0.25 + (k > 0 && k < 1 ? Math.sin(k * PI) * 0.085 : 0);
      }
      if (gun.bolt) {
        const k = (t - 0.22) / 0.85;
        const up = k > 0 && k < 1 ? Math.min(1, Math.sin(k * PI) * 1.7) : 0;
        gun.bolt.rotation.z = up * 1.15;
        gun.bolt.position.z = 0.08 + (k > 0.25 && k < 0.75 ? Math.sin(((k - 0.25) / 0.5) * PI) * 0.07 : 0);
      }
      if (gun.cylinder) { cyl += (cylWant - cyl) * Math.min(1, dt * 14); gun.cylinder.rotation.z = cyl; }
      if (gun.warhead && !gun.empty && t > 2.8 && !gun.warhead[0].visible) for (const m of gun.warhead) m.visible = true; // (someone else's: the next one's in)
      if (gun.spinner) {
        spin += (spinWant - spin) * Math.min(1, dt * (spinWant ? 2.4 : 1.1));
        ang += spin * dt * 42;
        gun.spinner.rotation.z = ang;
      }
      if (gun.pilot) {
        // the pilot light flickering, the nozzle's ring glowing hot while it's going and cooling after
        heat += (heatWant - heat) * Math.min(1, dt * (heatWant ? 1.6 : 0.45));
        const f = 1 + Math.sin(clock * 41) * 0.12 + Math.sin(clock * 67 + 1) * 0.08;
        gun.pilot[0].scale.set(1, f, 1); gun.pilot[1].scale.set(f, f, 2 * f);
        const h = heat * heat;
        gun.glowMat.color.setRGB(0.06 + h * 5.5, 0.012 + h * 1.6, 0.002 + h * 0.25);
      }
      if (gun.accGlow) {
        acc += (accWant - acc) * Math.min(1, dt * (accWant > acc ? 3.5 : 1.8));
        const a = Math.max(0, acc); const fl = 1 + Math.sin(clock * (9 + a * 36)) * 0.16 * a + Math.sin(clock * 53) * 0.05 * a;
        const k = (0.3 + a * a * 2.8) * fl;
        gun.accGlow.color.setRGB(0.55 * k, 0.15 * k, 1.1 * k);
        gun.accRing.color.setRGB(0.3 * (0.4 + a * a * 3) * fl, 0.08 * (0.4 + a * a * 3) * fl, 0.65 * (0.4 + a * a * 3) * fl);
        gun.accHot.color.setRGB(0.8 + a * 1.2, 0.5 + a * 1.1, 1.4 + a * 1.3);
        const s = 1 + Math.min(1.3, a) * 0.5 + (a > 1 ? Math.sin(clock * 60) * 0.06 : 0);
        for (const m of gun.accCore) m.scale.setScalar(s);
        for (const c of gun.claws) c.rotation.y = -c.userData.sx * Math.min(1, a) * 0.22;
        coilAng += dt * (1.2 + a * 18);
        gun.coils.rotation.z = coilAng;
      }
      if (gun.glow) {
        const k = 0.45 + charge * 1.6 + Math.sin(clock * 9) * 0.12 * (0.4 + charge);
        gun.glow.color.setRGB(0.4 * k, 2.6 * k, 3.4 * k);
      }
    },
  };
}

// ------------------------------------------------------------------ people
function nameTag(T, name) {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 64;
  const g = c.getContext('2d');
  g.font = '600 30px "Helvetica Neue", Arial, sans-serif, "Noto Color Emoji"';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  const w = Math.min(250, g.measureText(name).width + 28);
  g.fillStyle = 'rgba(10,8,2,0.55)';
  g.beginPath(); g.roundRect((256 - w) / 2, 10, w, 44, 12); g.fill();
  g.fillStyle = '#f4ead0'; g.fillText(name, 128, 33);
  const tex = new T.CanvasTexture(c);
  tex.colorSpace = T.SRGBColorSpace;
  const s = new T.Sprite(new T.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, opacity: 0 }));
  s.scale.set(0.9, 0.225, 1);
  return s;
}

/** A segment mesh along +y (length 1), stretched between two points by span(). */
function segMesh(T, r, mat) {
  const m = new T.Mesh(new T.CylinderGeometry(r, r * 0.9, 1, 10), mat);
  m.castShadow = true;
  return m;
}

/**
 * A hider: jacket in their colour, backpack, their gun held up to where they look (with the parts fitted to it in the
 * Gunsmith, cheap ones: kit).
 * animate(dt, speed, pitch, flags): flags 1 light, 2 crouch, 4 run, 8 moving, 16 laser.
 * pose('stand' | 'grabbed' | 'dead'), setGun(id, kit, skin), shot() (a shot's moving parts), setXray(on), dispose().
 */
export function makeHider(T, U, { name, color, gun: gunId = 'carbine', kit = null, hat = false, unarmed = false, holiday = false, elf = false, crown = false, shirt = false, cap = false }) {
  const root = new T.Group();
  const body = new T.Group();
  root.add(body);
  const jacketCol = new T.Color(color || '#5a6070').lerp(new T.Color(0x1c1c20), 0.45);
  const jacket = cellLit(new T.MeshStandardMaterial({ color: jacketCol, roughness: 0.62 }), U);
  const pants = cellLit(new T.MeshStandardMaterial({ color: 0x23262d, roughness: 0.9 }), U);
  const skin = cellLit(new T.MeshStandardMaterial({ color: 0xc89a7c, roughness: 0.6 }), U);
  const dark = cellLit(new T.MeshStandardMaterial({ color: 0x18191b, roughness: 0.8 }), U);
  const hairCol = [0x1a120c, 0x3a2614, 0x0e0e0e, 0x5a4022, 0x8a6a3a][Math.abs([...(name || 'x')].reduce((a, ch) => a + ch.charCodeAt(0), 0)) % 5];
  const hair = cellLit(new T.MeshStandardMaterial({ color: hairCol, roughness: 0.65 }), U);
  const torso = new T.Mesh(new T.CapsuleGeometry(0.17, 0.4, 6, 14), jacket);
  torso.scale.set(1.1, 1, 0.7); torso.position.y = 1.2; torso.castShadow = true;
  body.add(torso);
  const pack = new T.Mesh(new T.BoxGeometry(0.3, 0.38, 0.14), dark);
  pack.position.set(0, 1.24, 0.17); pack.castShadow = true;
  body.add(pack);
  const legs = [-1, 1].map((sx) => {
    const pivot = new T.Group();
    pivot.position.set(sx * 0.09, 0.88, 0);
    const leg = new T.Mesh(new T.CapsuleGeometry(0.068, 0.7, 4, 10), pants);
    leg.position.y = -0.42; leg.castShadow = true;
    pivot.add(leg);
    const boot = new T.Mesh(new T.BoxGeometry(0.1, 0.08, 0.22), dark);
    boot.position.set(0, -0.84, -0.04);
    pivot.add(boot);
    pivot.userData.boot = boot;
    body.add(pivot);
    return pivot;
  });
  const headG = new T.Group();
  headG.position.y = 1.56;
  body.add(headG);
  const head = new T.Mesh(new T.SphereGeometry(0.11, 20, 16), skin);
  head.scale.set(0.95, 1.12, 1); head.position.y = 0.1; head.castShadow = true;
  headG.add(head);
  const hr = new T.Mesh(new T.SphereGeometry(0.118, 20, 12, 0, PI * 2, 0, 1.5), hair);
  hr.position.set(0, 0.12, 0.012); hr.rotation.x = -0.4;
  headG.add(hr);
  for (const sx of [-1, 1]) {
    const eye = new T.Mesh(new T.SphereGeometry(0.012, 8, 6), dark);
    eye.position.set(sx * 0.038, 0.12, -0.1);
    headG.add(eye);
  }
  // Infection's zombie: glowing eyes (always built, hidden: nothing new to compile when someone turns; setZombie)
  const zEyeMat = cellLit(new T.MeshStandardMaterial({ color: 0x000000, emissive: 0x9cff5a, emissiveIntensity: 2.4, roughness: 0.6 }), U); // (the skin's kind of material: the same shader)
  const zEyes = [-1, 1].map((sx) => { const e = new T.Mesh(new T.SphereGeometry(0.022, 8, 6), zEyeMat); e.position.set(sx * 0.04, 0.12, -0.102); e.visible = false; headG.add(e); return e; });
  const looks = { skin: skin.color.getHex(), jacket: jacket.color.getHex(), pants: pants.color.getHex(), hair: hair.color.getHex() };
  let zombie = false;
  // the Christmas hat (winter: engine/tree.js HAT), on their head for everyone else; looks only (no hit shape of its own)
  const hatG = makeHat(T, U);
  hatG.visible = Boolean(hat);
  headG.add(hatG);
  // the gun, held at the chest, tipping with where they look
  const gunPivot = new T.Group();
  gunPivot.position.set(0.07, 1.36, -0.16);
  body.add(gunPivot);
  let gun = null; let motion = null;
  // arms reach for the grip and the handguard (or the pump, the top handle…)
  const shoulders = [new T.Vector3(0.2, 1.43, 0), new T.Vector3(-0.2, 1.43, 0)];
  const arms = shoulders.map((s, k) => {
    const up = segMesh(T, 0.052, jacket); const lo = segMesh(T, 0.045, jacket);
    const hand = new T.Mesh(new T.SphereGeometry(0.042, 10, 8), dark);
    body.add(up, lo, hand);
    return { s, up, lo, hand, side: k === 0 ? 1 : -1, grip: new T.Vector3() };
  });
  const elfKit = makeElf(T, U, { body, headG, legs, forearms: arms.map((a) => a.lo) });
  const crownKit = makeCrown(T, U, { headG });
  const shirtKit = makeShirt(T, U, { body });
  const capKit = makeCap(T, U, { headG });
  const plain = { jacket: looks.jacket, pants: looks.pants };
  let elfOn = false; let hatOn = Boolean(hat); let crownOn = false; let shirtOn = false; let capOn = false;
  // (one outfit and one hat at a time: the flag shirt over the elf suit; the crown, then the cap, over any other hat)
  const dress = () => {
    const shirtShow = shirtOn && !zombie;
    const show = elfOn && !shirtOn && !zombie;
    elfKit.show(show);
    shirtKit.show(shirtShow);
    for (const pivot of legs) pivot.userData.boot.visible = !show;
    const capShow = capOn && !crownOn && !zombie;
    elfKit.hat.visible = show && !crownOn && !capShow;
    crownKit.show(crownOn && !zombie);
    capKit.show(capShow);
    hatG.visible = hatOn && !show && !crownOn && !capShow;
    looks.jacket = shirtOn ? SHIRT.cloth : elfOn ? ELF.jacket : plain.jacket;
    looks.pants = elfOn && !shirtOn ? ELF.pants : plain.pants;
    if (!zombie) { jacket.color.setHex(looks.jacket); pants.color.setHex(looks.pants); }
  };
  const setElf = (on) => {
    on = Boolean(on);
    if (on === elfOn) return;
    elfOn = on;
    dress();
  };
  const setShirt = (on) => {
    on = Boolean(on);
    if (on === shirtOn) return;
    shirtOn = on;
    dress();
  };
  const setCap = (on) => {
    on = Boolean(on);
    if (on === capOn) return;
    capOn = on;
    dress();
  };
  const setCrown = (on) => {
    on = Boolean(on);
    if (on === crownOn) return;
    crownOn = on;
    dress();
  };
  setElf(elf);
  setCrown(crown);
  setShirt(shirt);
  setCap(cap);
  let kitNow = ''; let skinNow = false;
  const arm = (id, kit = null, skin = false) => {
    if (gun) { gunPivot.remove(gun.group); disposeGun(gun); }
    gun = buildGun(T, U, id, kit ? { kit, lo: true, skin } : { skin });
    kitNow = kit ? kitCode(id, kit) : '';
    skinNow = Boolean(skin);
    gun.group.position.set(0, 0, -0.02);
    gunPivot.add(gun.group);
    if (gun.back) { gun.back.position.set(0, 1.2, 0.2); body.add(gun.back); pack.visible = false; } else pack.visible = true; // (the flamethrower's tanks, where the backpack was)
    motion = gunMotion(gun);
    arms.forEach((a, k) => a.grip.set(gun.grips[k][0], gun.grips[k][1], gun.grips[k][2] - 0.02));
  };
  arm(gunId, kit, holiday);
  if (unarmed) { gunPivot.visible = false; if (gun.back) gun.back.visible = false; pack.visible = true; } // (🧗 parkour practice: no gun, arms swinging, a punch)
  let swing = 0; let punchT = 0; let handsBy = null; let throwT = 0; // (throwT: a grenade's throw, the left arm: 0.45 s)
  const tag = nameTag(T, name || 'Player');
  tag.position.y = 2.02;
  root.add(tag);
  const Y = new T.Vector3(0, 1, 0);
  const tmp = new T.Vector3(); const hand = new T.Vector3(); const elbow = new T.Vector3();
  const span = (m, a, b) => {
    tmp.subVectors(b, a);
    const l = tmp.length() || 1e-4;
    m.position.copy(a).addScaledVector(tmp, 0.5);
    m.quaternion.setFromUnitVectors(Y, tmp.divideScalar(l));
    m.scale.set(1, l, 1);
  };
  let phase = 0;
  let lowered = 0;
  let poseName = 'stand';
  let meshes = [];
  const collect = () => { meshes = []; root.traverse((o) => { if (o.isMesh) meshes.push(o); }); };
  collect();
  let xrayMat = null; let xrayOn = false;
  const placeArms = () => {
    gunPivot.updateMatrix();
    if (zombie) { // (a zombie: no gun, both arms straight out in front, a little apart and drooping)
      for (const a of arms) {
        hand.set(a.s.x * 0.8, a.s.y - 0.06 + Math.sin(phase * 0.5 + a.side) * 0.03, -0.55);
        elbow.copy(a.s).add(hand).multiplyScalar(0.5); elbow.y -= 0.03;
        span(a.up, a.s, elbow); span(a.lo, elbow, hand); a.hand.position.copy(hand);
      }
      return;
    }
    if (unarmed) { // (arms swinging with the legs; the right one shoots out in front for a punch)
      for (const a of arms) {
        const p = a.side === 1 ? Math.sin(Math.min(1, punchT / 0.28) * PI) : 0;
        hand.set(a.s.x * 1.08, a.s.y - 0.56 + Math.abs(swing) * 0.08, -swing * a.side * 0.32);
        if (p > 0) hand.lerp(tmp.set(a.s.x * 0.35, a.s.y - 0.02, -0.62), p);
        if (handsBy) handsBy(a.side, a.s, hand);
        elbow.copy(a.s).add(hand).multiplyScalar(0.5); elbow.x += a.side * 0.05; elbow.z += 0.04;
        span(a.up, a.s, elbow); span(a.lo, elbow, hand); a.hand.position.copy(hand);
      }
      return;
    }
    for (const a of arms) {
      hand.copy(a.grip).applyMatrix4(gunPivot.matrix);
      if (throwT > 0 && a.side === -1) { // (the left hand lets go of the gun: back behind the head, then over and out in front)
        const k = 1 - throwT / 0.45;
        const back = tmp.set(a.s.x * 1.1, a.s.y + 0.22, 0.18); const out = new hand.constructor(a.s.x * 0.3, a.s.y + 0.05, -0.6);
        const p = k < 0.35 ? k / 0.35 : 1;
        hand.lerp(k < 0.35 ? back : back.lerp(out, (k - 0.35) / 0.65), p);
      }
      elbow.copy(a.s).add(hand).multiplyScalar(0.5);
      elbow.x += a.side * 0.08; elbow.y -= 0.07;
      span(a.up, a.s, elbow); span(a.lo, elbow, hand);
      a.hand.position.copy(hand);
    }
  };
  return {
    root,
    get rifle() { return gun; },
    get motion() { return motion; },
    tag,
    headG,
    legs,
    setHands(fn) { handsBy = fn; },
    /** The Christmas hat on or off (it's always there, hidden: nothing new to compile when it goes on). */
    setHat(on) { hatOn = Boolean(on); dress(); },
    setElf,
    setCrown,
    setShirt,
    setCap,
    get elf() { return elfOn; },
    get crown() { return crownOn; },
    get shirt() { return shirtOn; },
    get cap() { return capOn; },
    get hat() { return hatG.visible; },
    /**
     * Infection's zombie (on), or themselves again: green skin with a glow (seen in the dark), ragged greyed clothes,
     * glowing eyes, no gun, arms out in front, no name tag. Colours and visibility only: nothing new to compile.
     * friendly: Fun mode's (a softer green, no glowing eyes).
     */
    setZombie(on, friendly = false) {
      on = Boolean(on);
      const was = zombie; zombie = on;
      dress();
      skin.color.setHex(on ? (friendly ? 0x8fd86a : 0x6fae3e) : looks.skin);
      skin.emissive.setHex(on ? (friendly ? 0x1c4a10 : 0x3a8a16) : 0x000000);
      jacket.color.setHex(on ? 0x4e6a2c : looks.jacket); // (ragged, mossy)
      jacket.emissive.setHex(on && !friendly ? 0x10280a : 0x000000);
      pants.color.setHex(on ? 0x2a3024 : looks.pants);
      hair.color.setHex(on ? 0x1d2a12 : looks.hair);
      for (const e of zEyes) e.visible = on && !friendly;
      gunPivot.visible = !on;
      if (gun && gun.back) gun.back.visible = !on;
      tag.visible = !on;
      if (was !== on) placeArms();
    },
    get zombie() { return zombie; },
    setGun(id, kit = null, skin = false) {
      if (gun && gun.id === id && kitNow === (kit ? kitCode(id, kit) : '') && skinNow === Boolean(skin)) return;
      const was = xrayOn;
      this.setXray(false);
      arm(id, kit, skin);
      collect();
      this.setXray(was);
      placeArms();
    },
    shot() { motion.shot(); },
    /** A punch (unarmed: the right arm). */
    punch() { punchT = 0.28; },
    /** A grenade thrown (the left arm comes over). */
    throwIt() { throwT = 0.45; },
    animate(dt, speed, pitch, flags) {
      motion.update(dt);
      if (poseName !== 'stand') return;
      const crouch = flags & 2;
      body.position.y += ((crouch ? -0.4 : 0) - body.position.y) * Math.min(1, dt * 10);
      body.rotation.x = crouch ? -0.2 : zombie ? -0.14 : 0; // (a zombie stoops forward)
      if (zombie) body.rotation.z = Math.sin(phase * 0.5) * 0.06; // (and lurches side to side)
      phase += dt * (2 + speed * 2.4);
      const a = Math.sin(phase) * Math.min(1, speed / 1.75) * (flags & 4 ? 0.75 : 0.5);
      legs[0].rotation.x = a; legs[1].rotation.x = -a;
      swing = a; if (punchT > 0) punchT = Math.max(0, punchT - dt); if (throwT > 0) throwT = Math.max(0, throwT - dt);
      // running: the rifle comes down across the body (its laser and light go with it)
      lowered += ((flags & 4 ? 1 : 0) - lowered) * Math.min(1, dt * 8);
      gunPivot.rotation.set(Math.max(-1.2, Math.min(1.2, pitch)) * (1 - lowered) - 0.65 * lowered, 0.5 * lowered, 0.25 * lowered);
      headG.rotation.x = Math.max(-0.6, Math.min(0.6, pitch * 0.7));
      placeArms();
      if (flags & 16) gun.laserMat.color.setRGB(...(gun.laserColor || gun.tint || [4, 0.32, 0.16])); // (tint: a green laser, engine/tree.js)
      else gun.laserMat.color.setHex(gun.laserColor ? 0x002830 : gun.tint ? 0x003008 : 0x300000);
      gun.lightMat.color.setHex(flags & 1 ? 0xfff6e0 : 0x222222);
      if (flags & 1) gun.lightMat.color.multiplyScalar(6);
    },
    /** 'stand' | 'grabbed' (pinned, leaning back) | 'dead' (on their back) | 'sit' (sitting out: 🌈 Fun mode's tagged) */
    pose(p) {
      if (p === poseName) return;
      poseName = p;
      if (p === 'dead') { body.rotation.set(PI / 2, 0, 0.15); body.position.set(0, 0.16, 0); gunPivot.rotation.x = 0.6; } else if (p === 'sit') { body.rotation.set(-0.12, 0, 0); body.position.set(0, -0.5, 0.05); gunPivot.rotation.x = 0.9; } else if (p === 'grabbed') {
        body.rotation.set(-0.55, 0, 0); body.position.set(0, -0.32, 0.25); gunPivot.rotation.x = 1.0; headG.rotation.x = 0.5;
      } else { body.rotation.set(0, 0, 0); body.position.set(0, 0, 0); }
      gunPivot.updateMatrix();
      if (zombie) { placeArms(); return; }
      for (const arm of arms) {
        hand.copy(arm.grip).applyMatrix4(gunPivot.matrix);
        elbow.copy(arm.s).add(hand).multiplyScalar(0.5); elbow.x += arm.side * 0.08;
        span(arm.up, arm.s, elbow); span(arm.lo, elbow, hand); arm.hand.position.copy(hand);
      }
    },
    /** Through the walls, in red (what he sees when he senses them). */
    setXray(on) {
      if (on === xrayOn) return;
      xrayOn = on;
      // (no fog: the client fades it out with distance itself, as far as his Sense reaches: client.js xrayFade)
      if (!xrayMat) xrayMat = new T.MeshBasicMaterial({ color: 0xff3a24, transparent: true, opacity: 0.6, depthTest: false, depthWrite: false, fog: false });
      for (const m of meshes) {
        if (on) { m.userData.mat = m.material; m.material = xrayMat; m.renderOrder = 20; } else if (m.userData.mat) { m.material = m.userData.mat; m.renderOrder = 0; }
      }
    },
    xrayPulse(a) { if (xrayMat) xrayMat.opacity = a; },
    tint(b) { tag.material.opacity = b; },
    dispose() {
      root.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material && o.material.map && o.isSprite) o.material.map.dispose(); });
      for (const m of gun.mats.concat(gun.mats2 || [], gun.extra || [], elfKit.materials, crownKit.materials, shirtKit.materials, capKit.materials)) m.dispose();
      for (const t of shirtKit.textures.concat(capKit.textures)) t.dispose();
    },
  };
}

/**
 * A Christmas hat (red felt, a white fur band, a bobble on the tip flopping over to one side), sat on a hider's head
 * group (y 0: where the head group is). Flat colours on the level's own lit material, so it compiles nothing new.
 */
export function makeHat(T, U) {
  const g = new T.Group();
  const red = cellLit(new T.MeshStandardMaterial({ color: 0xc8102e, roughness: 0.85 }), U);
  const fur = cellLit(new T.MeshStandardMaterial({ color: 0xf4f6f8, roughness: 1 }), U);
  const band = new T.Mesh(new T.TorusGeometry(0.105, 0.03, 8, 20), fur);
  band.rotation.x = PI / 2; band.scale.set(1, 1.08, 1);
  const cone = new T.Mesh(new T.ConeGeometry(0.1, 0.2, 14, 3, true), red);
  cone.position.set(0, 0.1, 0);
  // (the tip leaning back and over: a second, smaller cone)
  const tip = new T.Mesh(new T.ConeGeometry(0.05, 0.14, 10), red);
  tip.position.set(0.035, 0.2, 0.045); tip.rotation.set(0.9, 0, -0.55);
  const bob = new T.Mesh(new T.SphereGeometry(0.032, 10, 8), fur);
  bob.position.set(0.085, 0.215, 0.1);
  g.add(band, cone, tip, bob);
  g.position.set(0, 0.185, 0.01); g.rotation.x = -0.18;
  g.traverse((o) => { if (o.isMesh) { o.castShadow = false; o.userData.hat = true; } });
  return g;
}

/** Where each gun sits in your view: from the hip, and aimed (its sights on the middle of the screen; null: it doesn't aim). */
const VIEW = {
  carbine: { hip: [0.17, -0.19, -0.46, 0.04], ads: [0, -0.072, -0.24] },
  pistol: { hip: [0.15, -0.165, -0.37, 0.03], ads: [0, -0.052, -0.31] },
  revolver: { hip: [0.15, -0.17, -0.39, 0.03], ads: [0, -0.054, -0.32] },
  shotgun: { hip: [0.17, -0.19, -0.42, 0.04], ads: [0, -0.058, -0.27] }, // (ghost-ring sights: was -0.037, the bead's line)
  rifle: { hip: [0.17, -0.19, -0.46, 0.04], ads: [0, -0.078, -0.25] },
  minigun: { hip: [0.15, -0.25, -0.42, 0.06], ads: null },
  flamer: { hip: [0.2, -0.27, -0.42, 0.09], ads: null },
  accel: { hip: [0.19, -0.23, -0.44, 0.07], ads: null },
  sniper: { hip: [0.17, -0.2, -0.48, 0.04], ads: [0, -0.085, -0.2] },
  rpg: { hip: [0.16, -0.17, -0.4, 0.03], ads: [0.045, -0.1, -0.26] },
  orbital: { hip: [0.17, -0.2, -0.47, 0.04], ads: [0, -0.08, -0.3] },
  sidearm: { hip: [0.15, -0.165, -0.34, 0.03], ads: [0, -0.05, -0.3] },
  mpistol: { hip: [0.15, -0.17, -0.36, 0.03], ads: [0, -0.062, -0.28] },
  handcannon: { hip: [0.15, -0.17, -0.35, 0.03], ads: [0, -0.05, -0.3] },
  stubby: { hip: [0.16, -0.18, -0.38, 0.04], ads: [0, -0.043, -0.3] },
};

/** How far in front of your eye an optic's back end sits when you aim (m): engine/figures.js makeGunView. */
const RELIEF = 0.15;

/**
 * How far in front of the eye the back of the gun's optic is with the gun held at `ads` (m), or null (no optic: irons).
 * Worked out from the optic's own geometry, relative to the gun's holder (the eye is its origin).
 */
function opticNear(T, gun, ads) {
  const objs = gun.parts && gun.parts.optic ? gun.parts.optic.objs : [gun.slots && gun.slots.optic].filter(Boolean);
  if (!objs.length) return null;
  const box = new T.Box3(); const one = new T.Box3(); const m = new T.Matrix4();
  for (const top of objs) {
    if (!top || top.visible === false) continue;
    top.traverse((o) => {
      if (!o.isMesh || !o.geometry || o.visible === false) return;
      if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
      m.identity();
      for (let p = o; p && p !== gun.group.parent; p = p.parent) { p.updateMatrix(); m.premultiply(p.matrix); } // (up to the gun's group: its own place in the holder)
      one.copy(o.geometry.boundingBox).applyMatrix4(m);
      box.union(one);
    });
  }
  if (box.isEmpty()) return null;
  return -(box.max.z + ads[2]); // (the holder sits at ads: the optic's nearest point, in front of the eye)
}

/**
 * Your gun as you hold it (a child of the camera), with gloved hands on it. setGun(id, kit) swaps it (kit: the parts
 * fitted in the Gunsmith, detailed: the sights line up with whatever optic's on, canted irons tip it over to aim, the
 * magazine drops out and goes back in on a reload: reloadK, a bipod's legs fold down while you crouch: crouch).
 */
export function makeGunView(T, U, id = 'carbine', kit = null, skinFor = null) {
  const root = new T.Group();
  const holder = new T.Group();
  root.add(holder);
  const glove = cellLit(new T.MeshStandardMaterial({ color: 0x1d1e21, roughness: 0.85 }), U);
  const sleeve = cellLit(new T.MeshStandardMaterial({ color: 0x2c3038, roughness: 0.8 }), U);
  const gloveGeo = [new T.BoxGeometry(0.06, 0.075, 0.1), new T.BoxGeometry(0.075, 0.05, 0.11)];
  const right = new T.Mesh(gloveGeo[0], glove); right.rotation.x = 0.3;
  const left = new T.Mesh(gloveGeo[1], glove);
  const rArm = new T.Mesh(new T.CylinderGeometry(0.04, 0.045, 1, 10), sleeve);
  const lArm = new T.Mesh(new T.CylinderGeometry(0.038, 0.045, 1, 10), sleeve);
  holder.add(right, rArm, lArm);
  const cuffMat = cellLit(new T.MeshStandardMaterial({ color: 0xa31d27, roughness: 0.8 }), U);
  const cuffGeo = new T.CylinderGeometry(0.05, 0.05, 0.1, 12, 1, true);
  const cuffs = [rArm, lArm].map((arm) => { const c = new T.Mesh(cuffGeo, cuffMat); c.position.y = -0.36; c.visible = false; arm.add(c); return c; });
  let elfOn = false; let shirtOn = false;
  const sleeves = () => {
    const elfShow = elfOn && !shirtOn;
    sleeve.color.setHex(shirtOn ? SHIRT.sleeve : elfShow ? ELF.sleeve : 0x2c3038);
    glove.color.setHex(elfShow ? ELF.glove : 0x1d1e21);
    for (const c of cuffs) c.visible = elfShow;
  };
  const Y = new T.Vector3(0, 1, 0); const tmp = new T.Vector3(); const a3 = new T.Vector3(); const b3 = new T.Vector3();
  /** A sleeve from the hand back to the elbow (out of view). */
  const span = (m, a, b) => {
    a3.set(...a); b3.set(...b);
    tmp.subVectors(b3, a3);
    const l = tmp.length() || 1e-4;
    m.position.copy(a3).addScaledVector(tmp, 0.5);
    m.quaternion.setFromUnitVectors(Y, tmp.divideScalar(l));
    m.scale.set(1, l, 1);
  };
  const view = {
    root, holder, rifle: null, motion: null, id: null, aims: true, kit: '', reloadK: -1, crouch: 0, legs: 0,
    setElf(on) {
      on = Boolean(on);
      if (on === elfOn) return;
      elfOn = on;
      sleeves();
    },
    setShirt(on) {
      on = Boolean(on);
      if (on === shirtOn) return;
      shirtOn = on;
      sleeves();
    },
    setGun(gid, kit = null) {
      const skin = Boolean(skinFor && skinFor(gid)); // (your holiday skin on it: engine/skins.js)
      const code = (kit ? kitCode(gid, kit) : '') + (skin ? '*' : '');
      if (view.rifle && view.id === gid && view.kit === code) return;
      if (view.rifle) { holder.add(left); holder.remove(view.rifle.group); disposeGun(view.rifle); } // (the glove off the old pump first)
      const gun = buildGun(T, U, gid, kit ? { kit, skin } : { skin });
      view.rifle = gun; view.id = gun.id; view.kit = code;
      view.motion = gunMotion(gun);
      const v = VIEW[gun.id] || VIEW.carbine;
      // (aiming lines up whatever sights are on it: an optic, the irons, or canted irons with the gun tipped over 45°)
      let ads = v.ads;
      if (ads && gun.adsPt) {
        const [x, y] = gun.adsPt; const c = gun.canted ? Math.SQRT1_2 : 1; const s = gun.canted ? Math.SQRT1_2 : 0;
        ads = [-(x * c - y * s), -(x * s + y * c), v.ads[2]];
      }
      view.roll = gun.canted ? PI / 4 : 0;
      // (eye relief: the back of the optic at least RELIEF in front of your eye, so aiming never pushes your eye into
      // it: the sniper's scope sat 2.5 cm away, inside the camera's near limit, and a fitted 4× scope 5.5-11 cm)
      if (ads) {
        const near = opticNear(T, gun, ads);
        if (near != null && near < RELIEF) ads = [ads[0], ads[1], ads[2] - (RELIEF - near)];
      }
      view.v = { hip: v.hip, ads };
      view.magHome = gun.magObj ? gun.magObj.position.clone() : null;
      view.magDir = gun.magObj ? new T.Vector3(0, -1, 0).applyEuler((gun.anchors.magwell || gun.magObj).rotation) : null;
      view.aims = Boolean(view.v.ads);
      holder.add(gun.group);
      // hands on the grip and on the front (on the shotgun's pump, it racks with it)
      const [rg, lg] = gun.grips;
      right.position.set(rg[0] + 0.012, rg[1] - 0.01, rg[2] + 0.01);
      (gun.pump || holder).add(left);
      if (gun.pump) left.position.set(lg[0] - 0.012, lg[1] - 0.012 - gun.pump.position.y, lg[2] - gun.pump.position.z);
      else left.position.set(lg[0] - 0.012, lg[1] - 0.012, lg[2]);
      span(rArm, [rg[0] + 0.02, rg[1] - 0.04, rg[2] + 0.05], [0.07, -0.34, rg[2] + 0.42]);
      span(lArm, [lg[0] - 0.03, lg[1] - 0.03, lg[2] + 0.04], [-0.2, -0.36, Math.min(0.25, lg[2] + 0.45)]);
      root.traverse((o) => { if (o.isMesh) { o.castShadow = false; o.receiveShadow = false; o.frustumCulled = false; } });
    },
    /**
     * ads 0..1, kick 0..1 (recoil), bob [x, y], sway [x, y], reload 0..1 (lowered), lower 0..1 (sprinting), fire: the
     * launcher's trigger pull 0..1 (−1: none; it heaves onto your shoulder, trembles, and at half way it goes off and
     * slams back), punch: the melee 0..1 (−1: none; the gun shoved forward and across, a shoulder behind it).
     */
    pose(ads, kick, bob, sway, reload, lower, fire = -1, punch = -1) {
      const H = view.v.hip; const A = view.v.ads || H;
      const e = ads * ads * (3 - 2 * ads);
      const L = (a, b) => a + (b - a) * e;
      // lowered (sprinting): muzzle down and across your body, canted over
      holder.position.set(L(H[0], A[0]) + bob[0] * (1 - e * 0.85) + sway[0] - lower * 0.03, L(H[1], A[1]) + bob[1] * (1 - e * 0.85) + sway[1] - reload * 0.12 - lower * 0.11, L(H[2], A[2]) + kick * 0.05 + lower * 0.02);
      holder.rotation.set(kick * 0.09 - reload * 0.6 - lower * 0.62, L(H[3], 0) + lower * 0.55, reload * 0.5 + lower * 0.32 + (view.roll || 0) * e);
      // the magazine out and a fresh one in (the part that's on it), on a reload
      const gun = view.rifle; const k = view.reloadK;
      if (gun.magObj && view.magHome) {
        const out = k < 0 || k > 1 ? 0 : k < 0.35 ? k / 0.35 : k < 0.6 ? 1 : 1 - (k - 0.6) / 0.4;
        if (gun.cylinder) { gun.magObj.position.copy(view.magHome); gun.magObj.position.x -= 0.03 * Math.min(1, out * 1.6); } // (a revolver: its cylinder swings out)
        else gun.magObj.position.copy(view.magHome).addScaledVector(view.magDir, out * 0.2);
        gun.magObj.visible = Boolean(gun.cylinder) || out < 0.98;
      }
      // a bipod's legs fold down while you crouch
      if (gun.legs) { view.legs += ((view.crouch ? 1 : 0) - view.legs) * 0.15; for (const l of gun.legs) l.rotation.x = view.legs * 1.35; }
      if (fire >= 0) {
        const w = fire < 0.5 ? Math.sin((fire / 0.5) * PI / 2) : 1 - (fire - 0.5) * 2 * 0.6; // (up onto the shoulder, then easing off)
        const slam = fire >= 0.5 ? Math.exp(-(fire - 0.5) * 12) : 0;
        const shiver = fire < 0.5 ? Math.sin(performance.now() * 0.09) * 0.0035 * w : 0;
        holder.position.x += -0.02 * w + shiver; holder.position.y += 0.035 * w + slam * 0.03; holder.position.z += 0.04 * w + slam * 0.16;
        holder.rotation.x += -0.06 * w + slam * 0.4; holder.rotation.z += -0.05 * w;
      }
      if (punch >= 0) {
        const s = Math.sin(Math.min(1, punch * 1.6) * PI) * (punch < 0.62 ? 1 : 0); // (a quick shove out, then back)
        holder.position.x += -0.13 * s; holder.position.y += 0.03 * s; holder.position.z += -0.18 * s;
        holder.rotation.y += 0.75 * s; holder.rotation.z += 0.45 * s; holder.rotation.x += -0.1 * s;
      }
    },
    update(dt) { if (view.motion) view.motion.update(dt); },
  };
  view.setGun(id, kit);
  return view;
}

// ----------------------------------------------------------------- blocks
/** Shared materials for every block (a few shades of cardboard). */
export function blockMaterials(T, lib, U) {
  const t = lib.get('box');
  return [0xffffff, 0xe8dccb, 0xd6c6ae].map((c) => cellLit(new T.MeshStandardMaterial({ map: t.map, normalMap: t.normalMap, roughnessMap: t.roughnessMap, roughness: 1, color: c }), U));
}

/** A wall of cardboard boxes filling a cell (2 × 2 × 2 boxes). burst() → the boxes, for flying apart. */
export function makeBlock(T, mats, seed = 1) {
  const root = new T.Group();
  const geo = new T.BoxGeometry(1.06, 1.1, 1.06);
  let s = seed;
  const r = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  const boxes = [];
  for (let k = 0; k < 2; k++) {
    for (let i = 0; i < 2; i++) {
      for (let j = 0; j < 2; j++) {
        const m = new T.Mesh(geo, mats[Math.floor(r() * mats.length)]);
        m.position.set((i - 0.5) * 1.07 + (r() - 0.5) * 0.04, 0.55 + k * 1.1, (j - 0.5) * 1.07 + (r() - 0.5) * 0.04);
        m.rotation.y = (r() - 0.5) * 0.08 + (r() < 0.5 ? PI / 2 : 0);
        m.castShadow = true; m.receiveShadow = true;
        root.add(m);
        boxes.push(m);
      }
    }
  }
  return { root, boxes, geo };
}

// ------------------------------------------------------------------ items
/**
 * Things on the floor: 'ammo', 'water' (almond water), 'battery', 'blocks' (flat-packed boxes), 'cash' (Payday),
 * 'gun' (a supply drop's: it.gun says which).
 */
export function makeItem(T, lib, U, kind, it = {}) {
  const g = new T.Group();
  const add = (m) => { m.castShadow = true; m.receiveShadow = true; g.add(m); return m; };
  if (kind === 'cash') {
    // bundles of notes with paper bands, and a couple of loose ones
    const note = cellLit(new T.MeshStandardMaterial({ color: 0x79b06c, roughness: 0.85 }), U);
    const band = cellLit(new T.MeshStandardMaterial({ color: 0xe2d29a, roughness: 0.6 }), U);
    for (let k = 0; k < 3; k++) {
      const b = add(new T.Mesh(new T.BoxGeometry(0.16, 0.028, 0.07), note));
      b.position.set((k - 1) * 0.035, 0.014 + k * 0.028, (k % 2) * 0.02); b.rotation.y = (k - 1) * 0.3;
      const bd = add(new T.Mesh(new T.BoxGeometry(0.028, 0.03, 0.073), band));
      bd.position.copy(b.position); bd.rotation.y = b.rotation.y;
    }
    for (const [x, z, r] of [[0.14, 0.05, 0.6], [-0.12, -0.07, -0.4]]) {
      const l = add(new T.Mesh(new T.BoxGeometry(0.16, 0.002, 0.07), note)); l.position.set(x, 0.002, z); l.rotation.y = r;
    }
    return g;
  }
  if (kind === 'gun') {
    // a gun lying on its side, on a faint ring of light (yours for the round)
    const gun = buildGun(T, U, it.gun || 'carbine');
    gun.group.rotation.set(0, 0, PI / 2);
    gun.group.position.y = 0.05;
    gun.group.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    g.add(gun.group);
    const ring = new T.Mesh(new T.RingGeometry(0.34, 0.42, 32), new T.MeshBasicMaterial({ color: new T.Color(1.6, 1.25, 0.4), transparent: true, opacity: 0.7, depthWrite: false }));
    ring.rotation.x = -PI / 2; ring.position.y = 0.01;
    g.add(ring);
    g.userData.spin = true;
    return g;
  }
  if (kind === 'tnt') {
    g.add(makeTnt(T, U));
    return g;
  }
  if (kind === 'present') {
    // a wrapped present (winter: engine/winter.js): bright paper, two stripes, a ribbon both ways and a bow on top. Smaller
    // and nothing like his cardboard parcels; the ribbon shines a little so it's found in the dark
    const W = WRAPS[(it.wrap | 0) % WRAPS.length];
    const paper = cellLit(new T.MeshStandardMaterial({ color: W.paper, roughness: 0.45, metalness: 0.05 }), U);
    const stripe = cellLit(new T.MeshStandardMaterial({ color: W.stripe, roughness: 0.45 }), U);
    const ribbon = cellLit(new T.MeshStandardMaterial({ color: W.ribbon, roughness: 0.3, metalness: 0.35, emissive: W.ribbon, emissiveIntensity: 0.22 }), U);
    const w = 0.3; const hgt = 0.22; const d = 0.26;
    const box = add(new T.Mesh(new T.BoxGeometry(w, hgt, d), paper)); box.position.y = hgt / 2;
    const lid = add(new T.Mesh(new T.BoxGeometry(w + 0.02, 0.05, d + 0.02), paper)); lid.position.y = hgt + 0.005;
    for (const y of [0.05, 0.14]) { const st = add(new T.Mesh(new T.BoxGeometry(w + 0.004, 0.022, d + 0.004), stripe)); st.position.y = y; }
    const r1 = add(new T.Mesh(new T.BoxGeometry(0.045, hgt + 0.064, d + 0.026), ribbon)); r1.position.y = (hgt + 0.06) / 2;
    const r2 = add(new T.Mesh(new T.BoxGeometry(w + 0.026, hgt + 0.064, 0.045), ribbon)); r2.position.y = (hgt + 0.06) / 2;
    for (const sx of [-1, 1]) {
      const loop = add(new T.Mesh(new T.TorusGeometry(0.045, 0.014, 6, 14), ribbon));
      loop.position.set(sx * 0.04, hgt + 0.075, 0); loop.rotation.set(0, PI / 2, sx * 0.6); loop.scale.set(1, 0.75, 1);
    }
    const knot = add(new T.Mesh(new T.SphereGeometry(0.022, 8, 6), ribbon)); knot.position.y = hgt + 0.06;
    g.scale.setScalar(1.15);
    return g;
  }
  if (kind === 'part') {
    // one of the elevator's parts (floor 2), its tag blinking (engine/partmodels.js)
    g.add(makePart(T, U, it.part || 'gear'));
    return g;
  }
  if (kind === 'brain') {
    // someone's brain, glistening on a faint pink glow (take it back to them)
    const b = makeBrain(T);
    cellLit(b.material, U);
    b.material.emissiveIntensity = 0.7;
    b.scale.setScalar(1.3);
    b.position.y = 0.12;
    g.add(b);
    const ring = new T.Mesh(new T.RingGeometry(0.26, 0.34, 32), new T.MeshBasicMaterial({ color: new T.Color(1.6, 0.45, 0.65), transparent: true, opacity: 0.6, depthWrite: false }));
    ring.rotation.x = -PI / 2; ring.position.y = 0.01;
    g.add(ring);
    g.bob = b; // (it pulses: eventfx.js)
    return g;
  }
  if (kind === 'ammo') {
    const olive = cellLit(new T.MeshStandardMaterial({ color: 0x4b5232, roughness: 0.55, metalness: 0.4 }), U);
    const label = cellLit(new T.MeshStandardMaterial({ map: lib.label('ammo'), roughness: 0.6, metalness: 0.3 }), U);
    const box = add(new T.Mesh(new T.BoxGeometry(0.3, 0.16, 0.15), [olive, olive, olive, olive, label, label]));
    box.position.y = 0.08;
    const lid = add(new T.Mesh(new T.BoxGeometry(0.31, 0.025, 0.16), olive)); lid.position.y = 0.17;
    const handle = add(new T.Mesh(new T.BoxGeometry(0.12, 0.015, 0.025), cellLit(new T.MeshStandardMaterial({ color: 0x222222 }), U))); handle.position.y = 0.19;
  } else if (kind === 'water') {
    const pts = [[0, 0], [0.034, 0], [0.036, 0.012], [0.036, 0.17], [0.03, 0.2], [0.014, 0.222], [0.014, 0.24], [0, 0.24]].map(([x, y]) => new T.Vector2(x, y));
    const plastic = cellLit(new T.MeshPhysicalMaterial({ color: 0xe8f0f4, roughness: 0.08, transparent: true, opacity: 0.42, clearcoat: 1 }), U);
    add(new T.Mesh(new T.LatheGeometry(pts, 24), plastic)).castShadow = false;
    const milk = add(new T.Mesh(new T.CylinderGeometry(0.031, 0.031, 0.15, 20), cellLit(new T.MeshStandardMaterial({ color: 0xf1e8d2, roughness: 0.3 }), U)));
    milk.position.y = 0.08;
    const lab = add(new T.Mesh(new T.CylinderGeometry(0.0368, 0.0368, 0.075, 24, 1, true), cellLit(new T.MeshStandardMaterial({ map: lib.label('water'), roughness: 0.5 }), U)));
    lab.position.y = 0.095;
    const cap = add(new T.Mesh(new T.CylinderGeometry(0.016, 0.016, 0.022, 14), cellLit(new T.MeshStandardMaterial({ color: 0x2c5aa0, roughness: 0.4 }), U)));
    cap.position.y = 0.251;
  } else if (kind === 'battery') {
    const lab = cellLit(new T.MeshStandardMaterial({ map: lib.label('battery'), roughness: 0.4, metalness: 0.3 }), U);
    const top = cellLit(new T.MeshStandardMaterial({ color: 0xb08040, roughness: 0.3, metalness: 0.9 }), U);
    for (const [x, z, ry] of [[-0.03, 0, 0.3], [0.035, 0.02, -0.5]]) {
      const b = add(new T.Mesh(new T.CylinderGeometry(0.017, 0.017, 0.06, 16), lab));
      b.rotation.set(0, ry, PI / 2); b.position.set(x, 0.017, z);
      const t = add(new T.Mesh(new T.CylinderGeometry(0.006, 0.006, 0.006, 8), top));
      t.rotation.set(0, ry, PI / 2); t.position.set(x + Math.cos(ry) * 0.033, 0.017, z - Math.sin(ry) * 0.033);
    }
  } else {
    const t = lib.get('box');
    const mat = cellLit(new T.MeshStandardMaterial({ map: t.map, normalMap: t.normalMap, roughness: 1 }), U);
    for (let k = 0; k < 3; k++) {
      const p = add(new T.Mesh(new T.BoxGeometry(0.72, 0.028, 0.46), mat));
      p.position.set((k - 1) * 0.02, 0.014 + k * 0.03, (k % 2) * 0.03);
      p.rotation.y = (k - 1) * 0.12;
    }
    const tape = add(new T.Mesh(new T.BoxGeometry(0.06, 0.1, 0.48), cellLit(new T.MeshStandardMaterial({ color: 0xb59a6a, roughness: 0.4 }), U)));
    tape.position.set(0, 0.05, 0.015);
  }
  return g;
}

// --------------------------------------------------------- him, and bits
/**
 * What the ghost he sends is made of: pale, glowing at the edges, flickering. shared: another ghost's uniforms, for
 * the time and the fade (every ghost flickers together); clip: this ghost's wall clip (engine/wallclip.js).
 */
export function ghostMaterial(T, shared = null, clip = null) {
  return new T.ShaderMaterial({
    uniforms: { uTime: shared ? shared.uTime : { value: 0 }, uAlpha: shared ? shared.uAlpha : { value: 1 }, uFun: shared && shared.uFun ? shared.uFun : { value: 0 }, ...clipUniforms(clip || makeClip(T)) },
    vertexShader: `varying vec3 vN; varying vec3 vV; varying vec3 vW;
      void main(){ vec4 wp = modelMatrix * vec4(position, 1.0); vW = wp.xyz; vN = normalize(mat3(modelMatrix) * normal); vV = normalize(cameraPosition - wp.xyz); gl_Position = projectionMatrix * viewMatrix * wp; }`,
    fragmentShader: `uniform float uTime; uniform float uAlpha; uniform float uFun; varying vec3 vN; varying vec3 vV; varying vec3 vW;${CLIP_GLSL}
      void main(){
        if (wallClipped(vW.xz)) discard;
        float f = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 2.0);
        float scan = 0.6 + 0.4 * sin(vW.y * 34.0 - uTime * 8.0);
        float flick = 0.7 + 0.3 * sin(uTime * 23.0) * sin(uTime * 7.3 + vW.x);
        vec3 col = mix(vec3(0.95, 0.9, 0.62), vec3(1.0, 1.0, 0.95), f) * (0.22 + f * 1.9) * scan * flick;
        // (🌈 Fun mode: a soft, steady rainbow glow, no scanlines or flicker)
        vec3 fc = (0.6 + 0.4 * cos(6.28318 * (vW.y * 0.35 + uTime * 0.15 + vec3(0.0, 0.33, 0.67)))) * (0.35 + f * 1.3);
        col = mix(col, fc, uFun);
        gl_FragColor = vec4(col * uAlpha, 1.0);
      }`,
    transparent: true, blending: T.AdditiveBlending, depthWrite: false,
  });
}

/**
 * Dynamite: three red sticks taped together, a fuse out of the middle one (lying down, along x). fuse: the fuse's tip
 * (an Object3D, for the sparks), in group space.
 */
export function makeTnt(T, U) {
  const g = new T.Group();
  const red = cellLit(new T.MeshStandardMaterial({ color: 0xb3261e, roughness: 0.55 }), U);
  const paper = cellLit(new T.MeshStandardMaterial({ color: 0xd9c9a3, roughness: 0.8 }), U);
  const tape = cellLit(new T.MeshStandardMaterial({ color: 0x2b2b2e, roughness: 0.4 }), U);
  const stick = new T.CylinderGeometry(0.028, 0.028, 0.24, 14);
  for (const [y, z] of [[0.028, -0.031], [0.028, 0.031], [0.08, 0]]) {
    const m = new T.Mesh(stick, red); m.rotation.z = PI / 2; m.position.set(0, y, z); m.castShadow = true; g.add(m);
    for (const x of [-0.121, 0.121]) { const cap = new T.Mesh(new T.CircleGeometry(0.028, 14), paper); cap.rotation.y = x < 0 ? -PI / 2 : PI / 2; cap.position.set(x, y, z); g.add(cap); }
  }
  for (const x of [-0.06, 0.06]) { const b = new T.Mesh(new T.CylinderGeometry(0.066, 0.066, 0.025, 16, 1, true), tape); b.rotation.z = PI / 2; b.position.set(x, 0.05, 0); b.scale.set(1, 1, 0.75); g.add(b); }
  const fuse = new T.Mesh(new T.CylinderGeometry(0.004, 0.004, 0.12, 6), tape);
  fuse.position.set(0.17, 0.1, 0); fuse.rotation.z = -1.1; g.add(fuse);
  const tip = new T.Object3D(); tip.position.set(0.22, 0.125, 0); g.add(tip);
  g.userData.fuse = tip;
  return g;
}

/** A brain. (Pink, folded, cartoonish. It's what he wants.) */
/** 🌈 Fun mode: a star where a brain would be (setBrainLook; every brain made while it's on is one already). */
const BRAIN_FUN = { on: false, geo: null };
function starGeo(T) {
  if (BRAIN_FUN.geo) return BRAIN_FUN.geo;
  const s = new T.Shape();
  for (let k = 0; k < 10; k++) {
    const a = (k / 10) * Math.PI * 2 + Math.PI / 2; const r = k % 2 ? 0.045 : 0.105;
    if (k) s.lineTo(Math.cos(a) * r, Math.sin(a) * r); else s.moveTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  const g = new T.ExtrudeGeometry(s, { depth: 0.04, bevelEnabled: true, bevelSize: 0.015, bevelThickness: 0.015, bevelSegments: 2 });
  g.center();
  BRAIN_FUN.geo = g;
  return g;
}

/** A brain as a star (fun), or as a brain again: its shape and its colour. */
export function setBrainLook(T, m, fun) {
  const d = m && m.userData.brain;
  if (!d) return;
  m.geometry = fun ? starGeo(T) : d.geo;
  m.material.color.setHex(fun ? 0xffd23a : 0xe8a0aa);
  m.material.emissive.setHex(fun ? 0xffa800 : 0x5a1820);
}

/** Every brain from now on a star (or a brain again). */
export function brainsAreStars(on) { BRAIN_FUN.on = Boolean(on); }

export function makeBrain(T) {
  const geo = new T.SphereGeometry(0.08, 48, 32);
  const p = geo.attributes.position;
  const v = new T.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const n = v.clone().normalize();
    const folds = Math.sin(n.x * 26 + Math.sin(n.z * 19) * 2) * Math.cos(n.y * 23 + n.x * 9) * 0.5 + Math.sin(n.z * 31 + n.y * 13) * 0.5;
    let d = 1 + folds * 0.07;
    if (Math.abs(n.x) < 0.08 && n.y > -0.2) d -= (0.08 - Math.abs(n.x)) * 1.6; // the split down the middle
    v.multiplyScalar(d);
    v.set(v.x * 1.1, v.y * 0.82, v.z * 1.3);
    p.setXYZ(i, v.x, v.y, v.z);
  }
  geo.computeVertexNormals();
  const mat = new T.MeshStandardMaterial({ color: 0xe8a0aa, roughness: 0.42, emissive: 0x5a1820, emissiveIntensity: 0.25 });
  const m = new T.Mesh(geo, mat);
  m.castShadow = true;
  m.userData.brain = { geo };
  if (BRAIN_FUN.on) setBrainLook(T, m, true);
  return m;
}
