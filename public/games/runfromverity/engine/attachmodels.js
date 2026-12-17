// Run from Verity — the Gunsmith's parts as models (what they are and do: engine/attachments.js). Built from code, in
// the same style as the guns (engine/figures.js): boxes, cylinders and side profiles, with bevels. Each part has a
// detailed version (the Gunsmith and your own gun in first person: knurling, screws, rail notches, lit reticles, lens
// glass, vent holes…) and a cheap one (other people's guns: a handful of plain shapes, no shadows).
//
// A gun (figures.js buildGun) has its factory parts in `slots` and an anchor for each slot; fitKit(gun, kit) puts a
// kit on it: a factory part stays (or comes back), anything else hides it and goes on at the anchor, lined up with it.
// It also moves what the game aims and draws from: the muzzle (shots), laserTip / lightTip (the laser and flashlight),
// the left hand (a foregrip), the line of the sights (adsPt), the magazine that drops out on a reload (magObj), the
// bipod's legs, and the iron sights (folded flat under an optic). setPart swaps one slot (the Gunsmith animates what it
// hands back). Materials: the gun's own (so a finish recolours its parts too; applyFinish), plus a few of the parts'
// own per gun (rubber, glass, the lit reticles), disposed with the gun (figures.js disposeGun).

import { FITS, cleanKit, factoryOf, slotsOf } from './attachments.js';

const PI = Math.PI;

// ---------------------------------------------------------------- materials
/** The parts' own materials on this gun (made once, kept in gun.extra so they go with it). */
function extras(gun) {
  if (gun.X) return gun.X;
  const { T, lit, extra } = gun.K;
  const add = (m) => { extra.push(m); return m; };
  gun.X = {
    rubber: add(lit(new T.MeshStandardMaterial({ color: 0x141414, roughness: 0.95, metalness: 0 }))),
    glass: add(new T.MeshPhysicalMaterial({ color: 0x23384a, roughness: 0.04, metalness: 0.1, clearcoat: 1, clearcoatRoughness: 0.03, transparent: true, opacity: 0.62, emissive: 0x0a1a2e, emissiveIntensity: 0.35 })),
    window: add(new T.MeshPhysicalMaterial({ color: 0xbfe0ee, roughness: 0.02, metalness: 0, clearcoat: 1, transparent: true, opacity: 0.16, depthWrite: false, side: T.DoubleSide })),
    dot: add(new T.MeshBasicMaterial({ color: new T.Color(6, 0.5, 0.32) })), // (a lit reticle: only from behind)
    line: add(new T.MeshBasicMaterial({ color: 0x050505 })),
    dark: add(lit(new T.MeshStandardMaterial({ color: 0x050505, roughness: 1, metalness: 0 }))),
    brass: add(lit(new T.MeshStandardMaterial({ color: 0xb5893a, roughness: 0.3, metalness: 0.9 }))),
    shell: add(lit(new T.MeshStandardMaterial({ color: 0x8a1c16, roughness: 0.55, metalness: 0.05 }))),
    shine: add(lit(new T.MeshStandardMaterial({ color: 0xe8e8e8, roughness: 0.06, metalness: 1, side: T.DoubleSide }))),
    tape: add(lit(new T.MeshStandardMaterial({ color: 0x2b2b29, roughness: 0.8, metalness: 0 }))),
    white: add(new T.MeshBasicMaterial({ color: 0xcfcfcf })),
    plasma: add(new T.MeshBasicMaterial({ color: new T.Color(0.5, 0.14, 1.0) })), // (the Accelerator's glow)
    plasma5: add(new T.MeshBasicMaterial({ color: new T.Color(0.95, 0.22, 1.9) })), // (its Level 5 trim: a hotter violet)
  };
  return gun.X;
}

// ---------------------------------------------------------------- building
/** The shapes, with the detail turned down for the cheap version (lo). Geometry is shared within a fit (cache). */
function maker(gun, lo, cache) {
  const T = gun.K.T; const M = gun.K.M; const X = extras(gun);
  const geo = (key, make) => { if (!cache.has(key)) cache.set(key, make()); return cache.get(key); };
  const seg = (n) => (lo ? Math.max(6, Math.round(n / 2.5)) : n);
  const mesh = (g, m, p, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => {
    const o = new T.Mesh(g, m); o.position.set(x, y, z); o.rotation.set(rx, ry, rz);
    o.castShadow = !lo; p.add(o); return o;
  };
  const box = (w, h, d, m, p, x, y, z, rx, ry, rz) => mesh(geo(`b${w},${h},${d}`, () => new T.BoxGeometry(w, h, d)), m, p, x, y, z, rx, ry, rz);
  /** A box with rounded, bevelled edges (lo: a plain box). */
  const rbox = (w, h, d, r, m, p, x, y, z, rx, ry, rz) => {
    if (lo) return box(w, h, d, m, p, x, y, z, rx, ry, rz);
    return mesh(geo(`rb${w},${h},${d},${r}`, () => {
      const b = Math.min(r, w / 3, h / 3, d / 3) * 0.5; const W = w - b * 2; const H = h - b * 2; const rr = Math.min(r, W / 2, H / 2);
      const sh = new T.Shape();
      sh.moveTo(-W / 2 + rr, -H / 2); sh.lineTo(W / 2 - rr, -H / 2); sh.quadraticCurveTo(W / 2, -H / 2, W / 2, -H / 2 + rr);
      sh.lineTo(W / 2, H / 2 - rr); sh.quadraticCurveTo(W / 2, H / 2, W / 2 - rr, H / 2); sh.lineTo(-W / 2 + rr, H / 2);
      sh.quadraticCurveTo(-W / 2, H / 2, -W / 2, H / 2 - rr); sh.lineTo(-W / 2, -H / 2 + rr); sh.quadraticCurveTo(-W / 2, -H / 2, -W / 2 + rr, -H / 2);
      const g = new T.ExtrudeGeometry(sh, { depth: d - b * 2, bevelEnabled: true, bevelThickness: b, bevelSize: b, bevelSegments: 2, curveSegments: 3 });
      g.translate(0, 0, -(d - b * 2) / 2); return g;
    }), m, p, x, y, z, rx, ry, rz);
  };
  /** A cylinder along z: r at the back (+z), r2 at the front (−z). */
  const cz = (r, len, m, p, x, y, z, n = 18, r2 = r) => mesh(geo(`cz${r},${len},${seg(n)},${r2}`, () => { const g = new T.CylinderGeometry(r2, r, len, seg(n)); g.rotateX(-PI / 2); return g; }), m, p, x, y, z);
  /** Upright (r2 at the top). */
  const cy = (r, len, m, p, x, y, z, n = 18, r2 = r) => mesh(geo(`cy${r},${len},${seg(n)},${r2}`, () => new T.CylinderGeometry(r2, r, len, seg(n))), m, p, x, y, z);
  /** Across (along x). */
  const cx = (r, len, m, p, x, y, z, n = 18) => mesh(geo(`cx${r},${len},${seg(n)}`, () => { const g = new T.CylinderGeometry(r, r, len, seg(n)); g.rotateZ(PI / 2); return g; }), m, p, x, y, z);
  /** A ring along z: a short tube with a wall (eye cups, bezels, scope rings). */
  const ring = (ro, ri, len, m, p, x, y, z, n = 20) => mesh(geo(`ring${ro},${ri},${len},${seg(n)}`, () => {
    const g = new T.LatheGeometry([new T.Vector2(ri, -len / 2), new T.Vector2(ro, -len / 2), new T.Vector2(ro, len / 2), new T.Vector2(ri, len / 2), new T.Vector2(ri, -len / 2)], seg(n));
    g.rotateX(-PI / 2); return g;
  }), m, p, x, y, z);
  /** A flat disc facing the back (+z; back = true) or the front (−z). */
  const disc = (r, m, p, x, y, z, back = true, n = 20) => mesh(geo(`disc${r},${seg(n)}`, () => new T.CircleGeometry(r, seg(n))), m, p, x, y, z, 0, back ? 0 : PI, 0);
  /** A lathe along z: pts [r, z], z going up (front to back). */
  const lathe = (key, pts, m, p, x, y, z, n = 22) => mesh(geo(`lathe${key},${seg(n)}`, () => { const g = new T.LatheGeometry(pts.map(([r, zz]) => new T.Vector2(r, zz)), seg(n)); g.rotateX(PI / 2); return g; }), m, p, x, y, z);
  /** A side profile (forward = +u, up = +y), extruded to its width (as figures.js gunKit). */
  const profile = (key, pts, width, m, p, bevel = 0.003) => mesh(geo(`pr${key}`, () => {
    const sh = new T.Shape();
    pts.forEach(([u, y, cu, cv], i) => { if (i === 0) sh.moveTo(u, y); else if (cu != null) sh.quadraticCurveTo(cu, cv, u, y); else sh.lineTo(u, y); });
    sh.closePath();
    const b = lo ? 0 : bevel;
    const g = new T.ExtrudeGeometry(sh, { depth: width - b * 2, bevelEnabled: !lo, bevelThickness: b, bevelSize: b, bevelSegments: 2, curveSegments: lo ? 3 : 8 });
    g.translate(0, 0, -(width - b * 2) / 2); g.rotateY(PI / 2); return g;
  }), m, p);
  /** Knurling: a ring of fine ridges round a cylinder along an axis ('x', 'y' or 'z'). Detailed only. */
  const knurl = (r, len, m, p, x, y, z, axis = 'z', n = 16) => {
    if (lo) return;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * PI * 2; const c = Math.cos(a) * r; const s = Math.sin(a) * r;
      if (axis === 'z') box(0.0012, 0.0012, len, m, p, x + c, y + s, z, 0, 0, a);
      else if (axis === 'y') box(0.0012, len, 0.0012, m, p, x + c, y, z + s, 0, -a, 0);
      else box(len, 0.0012, 0.0012, m, p, x, y + c, z + s, a, 0, 0);
    }
  };
  /** A cap screw (a head with a slot), facing along an axis. Detailed only. */
  const screw = (r, p, x, y, z, axis = 'y') => {
    if (lo) return;
    const h = r * 0.7;
    if (axis === 'y') { cy(r, h, M.steel, p, x, y, z, 10); box(r * 1.7, h * 0.5, r * 0.3, X.dark, p, x, y + h * 0.4, z); } else if (axis === 'x') { cx(r, h, M.steel, p, x, y, z, 10); box(h * 0.5, r * 1.7, r * 0.3, X.dark, p, x + Math.sign(x || 1) * h * 0.4, y, z); } else { cz(r, h, M.steel, p, x, y, z, 10); box(r * 1.7, r * 0.3, h * 0.5, X.dark, p, x, y, z + Math.sign(z || 1) * h * 0.4); }
  };
  /** A rail clamp: a base on the rail (its underside notched to the rail's ridges), a cross-bolt and its nut. len along z. */
  const clamp = (w, len, p, y = 0, z = 0, lever = false) => {
    rbox(w, 0.008, len, 0.002, M.metal, p, 0, y + 0.004, z);
    if (lo) return;
    for (let k = 0; k < Math.max(1, Math.floor(len / 0.02)); k++) {
      const zz = z - len / 2 + 0.01 + k * 0.02;
      cx(0.0022, w + 0.008, M.steel, p, 0, y + 0.004, zz, 8);
      cx(0.0036, 0.004, M.metal, p, -w / 2 - 0.004, y + 0.004, zz, 6); // (the nut)
    }
    for (let k = 0; k < Math.floor(len / 0.006); k++) box(w * 0.92, 0.0012, 0.0024, M.metal, p, 0, y + 0.0002, z - len / 2 + 0.004 + k * 0.006); // (the notches)
    if (lever) box(0.003, 0.006, len * 0.55, M.metal, p, w / 2 + 0.003, y + 0.004, z, 0, 0.18, 0); // (a quick-release lever)
  };
  return { T, M, X, lo, gun, box, rbox, cz, cy, cx, ring, disc, lathe, profile, knurl, screw, clamp, mesh, geo };
}

// ---------------------------------------------------------------- the parts
// Each builds into a group at its anchor (forward −z, up +y) and returns what it adds: { tip, laser, light, hand, sight
// ([x, y] of its sight line, from the anchor), legs (a bipod's), mag (what drops out) }.

const OPTICS = {
  reflex(b, g) {
    const { M, X } = b;
    b.clamp(0.022, 0.034, g, 0, 0, true);
    b.rbox(0.026, 0.012, 0.03, 0.003, M.metal, g, 0, 0.014, 0.002); // the housing
    // the window: a frame round a tinted, slightly reflective pane, tipped back a touch
    const w = new b.T.Group(); w.position.set(0, 0.023, -0.008); w.rotation.x = 0.12; g.add(w);
    b.rbox(0.026, 0.004, 0.006, 0.0015, M.metal, w, 0, 0.011, 0); b.rbox(0.004, 0.022, 0.006, 0.0015, M.metal, w, 0.011, 0, 0); b.rbox(0.004, 0.022, 0.006, 0.0015, M.metal, w, -0.011, 0, 0);
    b.box(0.018, 0.018, 0.0012, X.window, w, 0, 0, 0);
    b.disc(0.0011, X.dot, w, 0, 0, 0.0008); // (the dot: you only see it from behind)
    b.box(0.006, 0.003, 0.004, X.dark, g, 0, 0.0215, 0.012); // the emitter
    b.cx(0.0055, 0.004, M.metal, g, 0.0151, 0.014, 0.004); b.knurl(0.0055, 0.004, M.steel, g, 0.0151, 0.014, 0.004, 'x', 14); // battery cap
    b.box(0.002, 0.004, 0.006, X.rubber, g, -0.0135, 0.016, 0.0); b.box(0.002, 0.004, 0.006, X.rubber, g, -0.0135, 0.016, 0.009);
    b.screw(0.0013, g, 0.009, 0.034, -0.0075); b.screw(0.0013, g, -0.009, 0.034, -0.0075);
    return { sight: [0, 0.023] };
  },
  holo(b, g) {
    const { M, X } = b;
    b.clamp(0.026, 0.06, g, 0, 0.002, true);
    b.rbox(0.03, 0.012, 0.075, 0.003, M.metal, g, 0, 0.014, 0.0); // the base
    b.cx(0.0072, 0.034, M.metal, g, 0, 0.018, -0.03); b.knurl(0.0074, 0.004, M.steel, g, 0.0175, 0.018, -0.03, 'x', 14); // the battery across the front
    b.rbox(0.004, 0.042, 0.052, 0.0015, M.poly, g, 0.0175, 0.04, 0.004); b.rbox(0.004, 0.042, 0.052, 0.0015, M.poly, g, -0.0175, 0.04, 0.004); // the hood
    b.rbox(0.039, 0.005, 0.056, 0.002, M.poly, g, 0, 0.0625, 0.004);
    b.box(0.031, 0.037, 0.0012, X.window, g, 0, 0.04, -0.018, -0.08);
    b.box(0.031, 0.037, 0.0012, X.window, g, 0, 0.04, 0.027);
    if (!b.lo) { b.mesh(b.geo('holoRing', () => new b.T.RingGeometry(0.0036, 0.0046, 24)), X.dot, g, 0, 0.04, 0.026); b.disc(0.0007, X.dot, g, 0, 0.04, 0.0262, true, 10); }
    b.box(0.006, 0.004, 0.003, X.rubber, g, 0.006, 0.019, 0.038); b.box(0.006, 0.004, 0.003, X.rubber, g, -0.006, 0.019, 0.038);
    b.screw(0.0014, g, 0.0175, 0.0605, -0.018); b.screw(0.0014, g, -0.0175, 0.0605, -0.018);
    return { sight: [0, 0.04] };
  },
  prism2(b, g) {
    const { M, X } = b;
    b.clamp(0.026, 0.05, g, 0, 0, true);
    b.rbox(0.034, 0.03, 0.05, 0.005, M.metal, g, 0, 0.026, 0); // the prism body
    b.cz(0.016, 0.022, M.metal, g, 0, 0.028, -0.034, 22, 0.018); b.ring(0.0185, 0.0165, 0.006, M.metal, g, 0, 0.028, -0.047);
    b.disc(0.0165, X.glass, g, 0, 0.028, -0.0485, false);
    b.cz(0.0145, 0.024, M.metal, g, 0, 0.028, 0.036, 20); b.knurl(0.0148, 0.008, M.steel, g, 0, 0.028, 0.04, 'z', 18); // the ocular, its focus ring
    b.ring(0.0158, 0.0125, 0.012, X.rubber, g, 0, 0.028, 0.053); // the eye cup
    b.disc(0.0124, X.glass, g, 0, 0.028, 0.0475);
    if (!b.lo) { // the etched chevron (lit), and the hash marks under it
      b.box(0.0005, 0.0036, 0.0003, X.dot, g, -0.0008, 0.0276, 0.0465, 0, 0, -0.5); b.box(0.0005, 0.0036, 0.0003, X.dot, g, 0.0008, 0.0276, 0.0465, 0, 0, 0.5);
      for (const k of [1, 2, 3]) b.box(0.002 - k * 0.0003, 0.0003, 0.0003, X.line, g, 0, 0.0262 - k * 0.002, 0.0466);
    }
    b.cx(0.0068, 0.006, M.metal, g, -0.02, 0.03, 0.0); b.knurl(0.0068, 0.006, M.steel, g, -0.02, 0.03, 0.0, 'x', 14); // the brightness dial
    b.screw(0.0015, g, 0.012, 0.041, -0.012); b.screw(0.0015, g, -0.012, 0.041, -0.012);
    return { sight: [0, 0.028] };
  },
  scope4(b, g) {
    const { M, X } = b;
    const Y = 0.04;
    b.clamp(0.024, 0.1, g, 0, 0, true);
    for (const z of [-0.035, 0.035]) { // the rings: a stand off the mount, a ring round the tube, its cap screws
      b.rbox(0.012, 0.024, 0.016, 0.002, M.metal, g, 0, 0.02, z);
      b.ring(0.0168, 0.0127, 0.015, M.metal, g, 0, Y, z);
      b.screw(0.0017, g, 0.012, Y + 0.009, z - 0.004); b.screw(0.0017, g, -0.012, Y + 0.009, z - 0.004);
    }
    b.cz(0.0127, 0.2, M.scope, g, 0, Y, 0, 22); // the tube
    b.lathe('obj4', [[0.0195, -0.159], [0.021, -0.158], [0.021, -0.132], [0.0127, -0.1], [0.0127, -0.0975]], M.scope, g, 0, Y, 0, 24); // the objective bell
    b.ring(0.0215, 0.019, 0.006, M.metal, g, 0, Y, -0.152);
    b.disc(0.0192, X.glass, g, 0, Y, -0.158, false);
    b.lathe('oc4', [[0.0127, 0.1], [0.0185, 0.13], [0.0185, 0.16], [0.0178, 0.161]], M.scope, g, 0, Y, 0, 22);
    b.knurl(0.0188, 0.012, M.steel, g, 0, Y, 0.142, 'z', 22); // the focus ring
    b.ring(0.0195, 0.0158, 0.014, X.rubber, g, 0, Y, 0.168); // the eye cup
    b.disc(0.0157, X.glass, g, 0, Y, 0.16);
    b.rbox(0.03, 0.028, 0.044, 0.004, M.scope, g, 0, Y, 0); // the turret saddle
    // turrets: elevation on top, windage on the right (capped, knurled, marked), and the dial on the left
    b.cy(0.0088, 0.012, M.scope, g, 0, Y + 0.019, 0); b.cy(0.0098, 0.009, M.metal, g, 0, Y + 0.029, 0); b.knurl(0.0099, 0.008, M.steel, g, 0, Y + 0.029, 0, 'y', 20);
    b.cx(0.0088, 0.012, M.scope, g, 0.019, Y, 0); b.cx(0.0098, 0.009, M.metal, g, 0.029, Y, 0); b.knurl(0.0099, 0.008, M.steel, g, 0.029, Y, 0, 'x', 20);
    b.cx(0.0078, 0.012, M.scope, g, -0.02, Y, 0); b.knurl(0.008, 0.008, M.steel, g, -0.024, Y, 0, 'x', 16);
    if (!b.lo) {
      for (let k = 0; k < 8; k++) { const a = (k / 8) * PI * 2; b.box(0.0005, 0.003, 0.0005, X.white, g, Math.cos(a) * 0.0101, Y + 0.0335, Math.sin(a) * 0.0101); }
      // the reticle: a crosshair just in front of the eyepiece, a lit dot in the middle (only from behind)
      b.box(0.026, 0.0004, 0.0003, X.line, g, 0, Y, 0.155); b.box(0.0004, 0.026, 0.0003, X.line, g, 0, Y, 0.155);
      b.disc(0.0007, X.dot, g, 0, Y, 0.1553, true, 10);
    }
    return { sight: [0, Y] };
  },
  canted(b, g, front) {
    // irons on a 45° block on the right: the rear (an aperture) here, the front (a post between ears) at the front anchor
    const { M } = b;
    const unit = (p, z, isFront) => {
      b.clamp(0.02, 0.022, p, 0, z);
      const arm = new b.T.Group(); arm.position.set(0.006, 0.008, z); arm.rotation.z = -PI / 4; p.add(arm);
      b.rbox(0.012, 0.024, 0.016, 0.002, M.metal, arm, 0, 0.012, 0);
      if (isFront) { b.box(0.0028, 0.012, 0.0028, M.metal, arm, 0, 0.03, 0); b.box(0.0022, 0.014, 0.006, M.metal, arm, 0.006, 0.03, 0); b.box(0.0022, 0.014, 0.006, M.metal, arm, -0.006, 0.03, 0); } else { b.ring(0.0055, 0.0022, 0.004, M.metal, arm, 0, 0.03, 0); b.box(0.004, 0.008, 0.004, M.metal, arm, 0, 0.022, 0); }
      b.screw(0.0013, arm, 0, 0.012, 0.0081, 'z');
    };
    unit(g, 0.05, false);
    if (front) unit(front, 0, true);
    const r = 0.03 * Math.SQRT1_2; // (the sight line: up the 45° arm from where it's pinned)
    return { sight: [0.006 + r, 0.008 + r], canted: true };
  },
};

const LASERS = {
  green(b, g) {
    const { M, X } = b;
    b.rbox(0.006, 0.02, 0.026, 0.0015, M.metal, g, 0.003, 0, 0); // the rail clamp
    b.cx(0.0038, 0.006, M.metal, g, 0.004, -0.014, 0); b.knurl(0.0039, 0.006, M.steel, g, 0.004, -0.014, 0, 'x', 12);
    b.rbox(0.02, 0.02, 0.076, 0.003, M.poly, g, 0.016, 0, -0.012); // the long body
    b.cz(0.0058, 0.008, M.metal, g, 0.016, 0.002, -0.053, 18); b.ring(0.0062, 0.0045, 0.002, M.steel, g, 0.016, 0.002, -0.0575);
    b.disc(0.0038, b.gun.K.laserMat, g, 0.016, 0.002, -0.0572, false, 16); // the emitter's lens (it glows with the laser)
    b.screw(0.0015, g, 0.016, 0.0102, -0.032); b.screw(0.0015, g, 0.0262, 0.0, -0.032, 'x');
    b.box(0.012, 0.008, 0.004, X.rubber, g, 0.016, 0.0, 0.0275);
    if (!b.lo) { // the pressure pad on its cable, stuck on the side just behind it
      const curve = new b.T.CatmullRomCurve3([new b.T.Vector3(0.016, -0.004, 0.029), new b.T.Vector3(0.018, -0.014, 0.04), new b.T.Vector3(0.01, -0.016, 0.05), new b.T.Vector3(0.004, -0.012, 0.058)]);
      b.mesh(b.geo('padCable', () => new b.T.TubeGeometry(curve, 16, 0.0012, 6, false)), X.rubber, g);
      b.rbox(0.003, 0.012, 0.03, 0.001, X.rubber, g, 0.0015, -0.012, 0.075);
    }
    return { laser: [0.016, 0.002, -0.058] };
  },
  combo(b, g) {
    const { M, X } = b;
    b.rbox(0.006, 0.02, 0.03, 0.0015, M.metal, g, 0.003, 0, 0);
    b.cx(0.0038, 0.006, M.metal, g, 0.004, -0.015, 0); b.knurl(0.0039, 0.006, M.steel, g, 0.004, -0.015, 0, 'x', 12);
    b.rbox(0.026, 0.032, 0.08, 0.004, M.poly, g, 0.019, -0.004, -0.008);
    // the torch: a head, its bezel, the reflector inside, the lens (it glows with the flashlight)
    b.cz(0.017, 0.032, M.metal, g, 0.02, -0.006, -0.062, 24, 0.0185);
    b.ring(0.0195, 0.0148, 0.006, M.metal, g, 0.02, -0.006, -0.0805, 24);
    if (!b.lo) b.lathe('refl', [[0.0145, -0.078], [0.009, -0.07], [0.004, -0.064]], X.shine, g, 0.02, -0.006, 0, 24);
    b.disc(0.0146, b.gun.K.lightMat, g, 0.02, -0.006, -0.0782, false, 24);
    b.knurl(0.0172, 0.01, M.steel, g, 0.02, -0.006, -0.052, 'z', 20);
    // the laser on top of it
    b.cz(0.0042, 0.01, M.metal, g, 0.019, 0.017, -0.048, 14); b.disc(0.0028, b.gun.K.laserMat, g, 0.019, 0.017, -0.0532, false, 12);
    b.box(0.01, 0.006, 0.006, X.rubber, g, 0.019, 0.004, 0.034); b.screw(0.0015, g, 0.0321, -0.004, -0.01, 'x');
    return { laser: [0.019, 0.017, -0.055], light: [0.02, -0.006, -0.081] };
  },
  faint(b, g) {
    const { M, X } = b;
    b.rbox(0.006, 0.02, 0.026, 0.0015, M.metal, g, 0.003, 0, 0);
    b.rbox(0.024, 0.026, 0.068, 0.003, M.tan, g, 0.017, 0, -0.01); // the boxy body
    b.cz(0.0062, 0.008, M.metal, g, 0.017, 0.006, -0.047, 18); b.disc(0.0048, X.glass, g, 0.017, 0.006, -0.0511, false); // the illuminator
    b.cz(0.0036, 0.008, M.metal, g, 0.017, -0.007, -0.047, 14); b.disc(0.0024, b.gun.K.laserMat, g, 0.017, -0.007, -0.0511, false, 12);
    if (!b.lo) b.box(0.016, 0.0018, 0.012, M.poly, g, 0.017, 0.016, -0.05, -1.15, 0, 0); // the lens cover, flipped up
    b.cy(0.0058, 0.004, M.metal, g, 0.017, 0.015, -0.006); b.knurl(0.0059, 0.004, M.steel, g, 0.017, 0.015, -0.006, 'y', 14); // the mode dial
    b.box(0.01, 0.006, 0.004, X.rubber, g, 0.017, 0.0, 0.0245);
    return { laser: [0.017, -0.007, -0.052] };
  },
};

// a magazine's shape on each gun, from its well: [length, width (front to back), thickness, how far it curves forward]
const MAG = { carbine: [0.138, 0.072, 0.027, 0.034], rifle: [0.206, 0.08, 0.03, 0.04] };
/** A curved box magazine (len down from the well), with a base plate. */
function curvedMag(b, g, key, len, w, t, curve, m, plate = true) {
  b.profile(key, [[w / 2, 0], [-w / 2, 0], [-w / 2 + curve, -len, -w / 2 + curve * 0.25, -len * 0.55], [w / 2 + curve, -len], [w / 2, 0, w / 2 + curve * 0.25, -len * 0.55]], t, m, g, 0.003);
  if (plate) b.rbox(t + 0.004, 0.008, w + 0.006, 0.002, m, g, 0, -len - 0.003, -curve, -0.12);
}
/** Two canisters, one each side of the receiver, with glowing windows (big: with the Supercharger's regulator between). */
function accelTwin(b, g, r, len, big, glow = null) {
  const { M, X } = b; const lit = glow || X.plasma;
  for (const sx of [-1, 1]) {
    const x = sx * (big ? 0.088 : 0.085);
    b.cz(r, len, M.steel, g, x, 0.0, 0.0, 22);
    for (const z of [-len / 2, len / 2]) b.mesh(b.geo(`acCap${r}`, () => { const c = new b.T.SphereGeometry(r, 18, 10); c.scale(1, 1, 0.5); return c; }), M.steel, g, x, 0, z);
    for (const z of [-0.08, 0.08]) b.cz(r + 0.0015, 0.016, glow || M.tan, g, x, 0, z, 22);
    b.box(0.006, big ? 0.06 : 0.05, big ? 0.12 : 0.1, lit, g, x + sx * (r - 0.0005), 0, 0);
  }
  if (big) {
    b.rbox(0.18, 0.03, 0.05, 0.004, M.metal, g, 0, 0.004, 0.06);
    b.cz(0.014, 0.18, M.poly, g, 0, 0.004, 0.06, 10);
    if (!b.lo) for (const sx of [-1, 1]) { b.box(0.022, 0.022, 0.03, M.tan, g, sx * 0.05, 0.02, 0.06); b.cz(0.008, 0.04, lit, g, sx * 0.05, 0.034, 0.06, 8); }
  } else b.rbox(0.15, 0.02, 0.04, 0.004, M.metal, g, 0, 0.0, 0.07);
  return {};
}

const MAGS = {
  ext(b, g, gun) {
    const { M } = b;
    if (gun === 'pistol') { b.box(0.02, 0.1, 0.028, M.metal, g, 0, 0.052, 0); b.rbox(0.03, 0.032, 0.04, 0.003, M.poly, g, 0, -0.014, 0.002); for (const y of [-0.008, -0.018]) b.box(0.031, 0.002, 0.041, M.metal, g, 0, y, 0.002); return {}; }
    if (gun === 'shotgun') { // a longer tube, its cap, and a clamp to the barrel
      b.cz(0.012, 0.52, M.metal, g, 0, 0, -0.26, 16); b.cz(0.0135, 0.024, M.metal, g, 0, 0, -0.532, 18); b.knurl(0.0136, 0.016, M.steel, g, 0, 0, -0.532, 'z', 16);
      b.rbox(0.02, 0.04, 0.012, 0.002, M.metal, g, 0, 0.016, -0.48); b.screw(0.0016, g, 0.0102, 0.016, -0.48, 'x');
      return {};
    }
    if (gun === 'minigun') { b.rbox(0.11, 0.16, 0.18, 0.004, M.tan, g, 0, -0.08, 0); b.box(0.114, 0.012, 0.184, M.metal, g, 0, -0.006, 0); for (const z of [-0.06, 0.06]) b.box(0.006, 0.02, 0.012, M.steel, g, -0.057, -0.03, z); b.cx(0.004, 0.06, M.steel, g, 0, -0.165, 0, 8); return {}; }
    const [len, w, t, c] = MAG[gun] || MAG.carbine;
    curvedMag(b, g, `ext-${gun}`, len * 1.3, w, t, c * 1.25, M.metal);
    return {};
  },
  drum(b, g, gun) {
    const { M, X } = b;
    const [, w, t] = MAG[gun] || MAG.carbine;
    const r = gun === 'rifle' ? 0.075 : 0.064;
    b.rbox(t, 0.05, w * 0.8, 0.003, M.metal, g, 0, -0.025, 0); // the feed tower
    b.cx(r, 0.06, M.metal, g, 0, -0.05 - r, -0.01, 32); // the drum
    b.cx(r + 0.002, 0.004, M.poly, g, -0.028, -0.05 - r, -0.01, 32); b.cx(r + 0.002, 0.004, M.poly, g, 0.028, -0.05 - r, -0.01, 32);
    b.cx(0.004, 0.01, M.steel, g, -0.035, -0.05 - r, -0.01, 10); b.box(0.003, 0.028, 0.006, M.steel, g, -0.0405, -0.05 - r, -0.01); // the winding key
    if (!b.lo) {
      b.mesh(b.geo('drumWin', () => new b.T.CircleGeometry(0.022, 24)), X.glass, g, 0.0312, -0.05 - r + 0.02, -0.03, 0, PI / 2, 0); // the round window, rounds showing through it
      for (let k = 0; k < 7; k++) { const a = -0.6 + k * 0.32; b.cx(0.0045, 0.012, X.brass, g, 0.022, -0.05 - r + 0.02 + Math.sin(a) * 0.013, -0.03 + Math.cos(a) * 0.013, 10); }
      for (let k = 0; k < 12; k++) { const a = (k / 12) * PI * 2; b.cx(0.0016, 0.064, M.steel, g, 0, -0.05 - r + Math.sin(a) * (r - 0.006), -0.01 + Math.cos(a) * (r - 0.006), 6); }
    }
    return {};
  },
  twin(b, g, gun) {
    const { M, X } = b;
    const [len, w, t, c] = MAG[gun] || MAG.carbine;
    curvedMag(b, g, `tw-${gun}`, len, w, t, c, M.metal);
    const two = new b.T.Group(); two.position.set(t + 0.004, -0.018, 0); g.add(two);
    curvedMag(b, two, `tw-${gun}`, len, w, t, c, M.metal);
    for (const k of [0.3, 0.62]) b.box(t * 2 + 0.01, 0.014, w * 0.95, X.tape, g, (t + 0.004) / 2, -len * k, -c * k * 0.9);
    return {};
  },
  light(b, g, gun) {
    const { M, X } = b;
    if (gun === 'pistol') { b.box(0.02, 0.1, 0.028, M.poly, g, 0, 0.052, 0); b.box(0.028, 0.004, 0.036, M.poly, g, 0, -0.0005, 0.002); return {}; }
    if (gun === 'minigun') { b.box(0.075, 0.1, 0.12, M.poly, g, 0, -0.05, 0); for (const z of [-0.035, 0.035]) b.box(0.078, 0.104, 0.008, X.tape, g, 0, -0.05, z); return {}; }
    const [len, w, t, c] = MAG[gun] || MAG.carbine;
    curvedMag(b, g, `lt-${gun}`, len * 0.86, w, t, c * 0.86, M.poly, false);
    b.rbox(t + 0.002, 0.006, w + 0.004, 0.002, M.poly, g, 0, -len * 0.86 - 0.002, -c * 0.86, -0.12);
    if (!b.lo) for (let k = 0; k < 6; k++) b.box(0.0012, 0.004, w * 0.7, M.poly, g, t / 2 + 0.0005, -0.02 - k * len * 0.12, -c * (0.02 + k * len * 0.12) / len); // (ribs)
    return {};
  },
  // the flamethrower's pressure bottle (its 'magazine'), slung under the wand from the well (0, 0: just under the wand)
  bigtank(b, g) { // a fatter, longer bottle with a second strap and a bigger gauge
    const { M } = b;
    b.cz(0.05, 0.3, M.tan, g, 0, -0.05, 0, 22);
    for (const z of [-0.15, 0.15]) b.mesh(b.geo('btCap', () => { const c = new b.T.SphereGeometry(0.05, 18, 10); c.scale(1, 1, 0.45); return c; }), M.tan, g, 0, -0.05, z);
    for (const z of [-0.09, 0.0, 0.09]) b.cz(0.0515, 0.012, M.metal, g, 0, -0.05, z, 22);
    b.rbox(0.02, 0.018, 0.2, 0.003, M.metal, g, 0, -0.004, 0); // (the cradle up to the wand)
    b.disc(0.017, b.X.white, g, 0.0512, -0.05, 0.04, true).rotation.y = PI / 2;
    b.cz(0.009, 0.034, M.steel, g, 0, -0.04, -0.185, 10);
    return {};
  },
  lighttank(b, g) { // a short brushed-aluminium bottle
    const { M, X } = b;
    b.cz(0.032, 0.15, X.shine, g, 0, -0.04, 0.02, 18);
    for (const z of [-0.055, 0.095]) b.mesh(b.geo('ltCap', () => { const c = new b.T.SphereGeometry(0.032, 16, 8); c.scale(1, 1, 0.4); return c; }), X.shine, g, 0, -0.04, z);
    b.cz(0.0335, 0.01, M.poly, g, 0, -0.04, 0.02, 18);
    b.rbox(0.016, 0.014, 0.1, 0.003, M.metal, g, 0, -0.004, 0.02);
    b.cz(0.007, 0.026, M.steel, g, 0, -0.034, -0.075, 10);
    return {};
  },
  // the Accelerator's energy core levels (attachments.js ACCEL_LEVELS): a canister more, or more glow, every level or two
  lv1(b, g) { // Extra Juice: the one canister, a bigger window, and a juice cell clipped under it
    const { M, X } = b;
    b.cz(0.034, 0.24, M.steel, g, -0.085, 0, 0, 20);
    for (const z of [-0.12, 0.12]) b.mesh(b.geo('acCap1', () => { const c = new b.T.SphereGeometry(0.034, 18, 10); c.scale(1, 1, 0.5); return c; }), M.steel, g, -0.085, 0, z);
    for (const z of [-0.07, 0.07]) b.cz(0.0355, 0.014, M.tan, g, -0.085, 0, z, 20);
    b.box(0.006, 0.06, 0.15, X.plasma, g, -0.1195, 0, 0);
    b.box(0.03, 0.012, 0.05, M.metal, g, -0.06, 0, 0.07);
    b.cz(0.016, 0.09, M.tan, g, -0.085, -0.043, 0.02, 12);
    b.box(0.004, 0.012, 0.06, X.plasma, g, -0.1015, -0.043, 0.02);
    return {};
  },
  lv2(b, g) { // Second Energy Canister: one each side
    return accelTwin(b, g, 0.036, 0.24, false);
  },
  lv3(b, g) { // Powerhouse Armor: the two canisters behind tan armour plates
    const { M } = b;
    accelTwin(b, g, 0.036, 0.24, false);
    for (const sx of [-1, 1]) { b.rbox(0.012, 0.07, 0.17, 0.004, M.tan, g, sx * 0.13, 0, 0); b.box(0.014, 0.02, 0.2, M.metal, g, sx * 0.123, 0.042, 0); }
    return {};
  },
  super(b, g) { // the Accelerator's Supercharger (Level 4): a big canister each side of the receiver, a regulator between them, glowing windows
    return accelTwin(b, g, 0.043, 0.26, true);
  },
  lv5(b, g) { // Vessel of Infinite Destruction: the Supercharger's two, a third on top, purple trim all round
    const { M, X } = b;
    accelTwin(b, g, 0.043, 0.26, true, X.plasma5);
    b.cz(0.03, 0.2, M.steel, g, 0, 0.1, 0.05, 20);
    for (const z of [-0.1, 0.2]) b.mesh(b.geo('acCap5', () => { const c = new b.T.SphereGeometry(0.03, 16, 8); c.scale(1, 1, 0.5); return c; }), M.steel, g, 0, 0.1, z);
    b.box(0.05, 0.006, 0.14, X.plasma5, g, 0, 0.131, 0.05);
    for (const z of [-0.02, 0.12]) b.cz(0.0315, 0.012, X.plasma5, g, 0, 0.1, z, 20);
    b.box(0.02, 0.04, 0.03, M.metal, g, 0, 0.07, 0.05);
    return {};
  },
  saddle(b, g) { // spare shells on the left of the receiver (the tube stays)
    const { M, X } = b;
    b.rbox(0.004, 0.036, 0.09, 0.0015, M.poly, g, -0.025, 0.016, 0.1);
    for (let k = 0; k < 4; k++) {
      const z = 0.07 + k * 0.021;
      b.cy(0.0092, 0.04, X.shell, g, -0.034, 0.022, z, 14); b.cy(0.0095, 0.012, X.brass, g, -0.034, -0.004, z, 14);
      if (!b.lo) b.box(0.002, 0.006, 0.02, X.rubber, g, -0.0434, 0.02, z);
    }
    b.screw(0.0015, g, -0.027, 0.03, 0.06, 'x'); b.screw(0.0015, g, -0.027, 0.03, 0.14, 'x');
    return {};
  },
  moon(b, g) { // a clip holding all six by their rims, behind the cylinder
    const { M, X } = b;
    b.cz(0.0235, 0.0015, M.steel, g, 0, 0, 0.0255, 24);
    if (!b.lo) for (let k = 0; k < 6; k++) { const a = (k / 6) * PI * 2; b.disc(0.0042, X.brass, g, Math.cos(a) * 0.016, Math.sin(a) * 0.016, 0.0264); b.disc(0.0012, X.dark, g, Math.cos(a) * 0.016, Math.sin(a) * 0.016, 0.0266, true, 8); }
    return {};
  },
  seven(b, g) {
    const { M, X } = b;
    b.cz(0.0275, 0.05, M.steel, g, 0, 0, 0, 28);
    for (let k = 0; k < 7; k++) { const a = (k / 7) * PI * 2; b.disc(0.0045, X.dark, g, Math.cos(a) * 0.017, Math.sin(a) * 0.017, -0.0252, false, 12); b.disc(0.0045, X.brass, g, Math.cos(a) * 0.017, Math.sin(a) * 0.017, 0.0252, true, 12); }
    return {};
  },
  fluted(b, g) {
    const { M, X } = b;
    b.cz(0.025, 0.048, M.steel, g, 0, 0, 0, 24);
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * PI * 2; const f = a + PI / 6;
      b.box(0.0045, 0.0032, 0.034, X.dark, g, Math.cos(f) * 0.0236, Math.sin(f) * 0.0236, -0.002, 0, 0, f);
      b.disc(0.0042, X.dark, g, Math.cos(a) * 0.016, Math.sin(a) * 0.016, -0.0242, false, 12);
    }
    return {};
  },
};

const MUZZLES = {
  hider(b, g, s) {
    const { M, X } = b;
    b.cz(0.0105 * s, 0.012, M.metal, g, 0, 0, -0.006, 16);
    if (b.lo) { b.cz(0.0112 * s, 0.04, M.metal, g, 0, 0, -0.032, 10); return { tip: -0.052 }; }
    b.cz(0.0062 * s, 0.04, X.dark, g, 0, 0, -0.032, 12); // (the bore through it)
    for (let k = 0; k < 5; k++) { const a = PI / 2 + ((k + 0.5) / 6) * PI * 2; b.box(0.0042 * s, 0.0036 * s, 0.036, M.metal, g, Math.cos(a) * 0.0088 * s, Math.sin(a) * 0.0088 * s, -0.03, 0, 0, a); }
    b.box(0.006 * s, 0.0036 * s, 0.036, M.metal, g, 0, -0.0088 * s, -0.03); // (closed underneath: no dust kicked up)
    b.ring(0.0114 * s, 0.0078 * s, 0.005, M.metal, g, 0, 0, -0.049);
    return { tip: -0.052 };
  },
  comp(b, g, s) {
    const { M, X } = b;
    b.cz(0.0122 * s, 0.046, M.metal, g, 0, 0, -0.023, 18);
    for (const z of [-0.012, -0.022, -0.032]) b.box(0.007 * s, 0.002, 0.0045, X.dark, g, 0, 0.0115 * s, z);
    b.disc(0.0048 * s, X.dark, g, 0, 0, -0.0461, false, 12);
    if (!b.lo) { b.box(0.0012, 0.012 * s, 0.014, M.steel, g, 0.0122 * s, 0, -0.008); b.box(0.0012, 0.012 * s, 0.014, M.steel, g, -0.0122 * s, 0, -0.008); }
    return { tip: -0.048 };
  },
  brake(b, g, s) {
    const { M, X } = b;
    b.cz(0.0112 * s, 0.01, M.metal, g, 0, 0, -0.005, 14);
    b.rbox(0.028 * s, 0.021 * s, 0.054, 0.003, M.metal, g, 0, 0, -0.035);
    for (const z of [-0.022, -0.035, -0.048]) for (const sx of [-1, 1]) b.box(0.0022, 0.013 * s, 0.0075, X.dark, g, sx * 0.0141 * s, 0, z);
    for (const z of [-0.03, -0.042]) b.box(0.006 * s, 0.0022, 0.004, X.dark, g, 0, 0.0106 * s, z);
    b.disc(0.0048 * s, X.dark, g, 0, 0, -0.0621, false, 12);
    return { tip: -0.064 };
  },
  supp(b, g, s, len = 0.18) {
    const { M, X } = b;
    const r = 0.019 * s;
    b.cz(r * 1.02, 0.022, M.metal, g, 0, 0, -0.011, 24); b.knurl(r * 1.03, 0.016, M.steel, g, 0, 0, -0.011, 'z', 24); // the mount, knurled
    b.cz(r, len - 0.022, M.metal, g, 0, 0, -0.022 - (len - 0.022) / 2, 24);
    if (!b.lo) {
      for (let k = 1; k <= Math.floor(len / 0.034); k++) b.ring(r * 1.025, r * 0.98, 0.0025, M.steel, g, 0, 0, -0.022 - k * 0.032);
      for (let k = 0; k < 10; k++) { const a = (k / 10) * PI * 2; b.mesh(b.geo('vent', () => { const v = new b.T.CircleGeometry(0.0021, 10); v.rotateY(PI / 2); return v; }), X.dark, g, Math.cos(a) * (r + 0.0003), Math.sin(a) * (r + 0.0003), -len + 0.014, 0, 0, a); } // (the vent holes round the end)
      for (let k = 0; k < 3; k++) { const a = (k / 3) * PI * 2 + 0.5; b.disc(0.0018, X.dark, g, Math.cos(a) * r * 0.6, Math.sin(a) * r * 0.6, -len - 0.0012, false, 8); }
    }
    b.cz(r * 0.98, 0.004, M.metal, g, 0, 0, -len + 0.001, 24); // the end cap
    b.disc(0.0052 * s, X.dark, g, 0, 0, -len - 0.0012, false, 14); // (where the bullet comes out)
    return { tip: -len - 0.004 };
  },
  supps(b, g, s) { return MUZZLES.supp(b, g, s, 0.1); },
  // the flamethrower's tips, on the end of its wand
  jet(b, g) { // long and narrow: a tight jet
    const { M, X } = b;
    b.cz(0.019, 0.03, M.metal, g, 0, 0, -0.015, 18);
    b.cz(0.017, 0.11, M.steel, g, 0, 0, -0.085, 18, 0.009);
    b.ring(0.0105, 0.006, 0.012, M.metal, g, 0, 0, -0.142, 16);
    b.disc(0.006, X.dark, g, 0, 0, -0.1485, false, 10);
    if (!b.lo) for (let k = 0; k < 4; k++) b.box(0.0012, 0.022, 0.03, M.metal, g, 0, 0, -0.05 - k * 0.012, 0, 0, (k / 4) * PI);
    return { tip: -0.15 };
  },
  fan(b, g) { // wide and flat: a sheet of fire
    const { M, X } = b;
    b.cz(0.02, 0.026, M.metal, g, 0, 0, -0.013, 18);
    b.profile('fanTop', [[0, 0.016], [-0.09, 0.012], [-0.09, -0.012], [0, -0.016]], 0.034, M.metal, g, 0.002);
    const lip = b.rbox(0.09, 0.008, 0.02, 0.002, M.steel, g, 0, 0, -0.1);
    lip.scale.set(1, 1, 1);
    b.box(0.08, 0.003, 0.004, X.dark, g, 0, 0, -0.1105);
    for (const sx of [-1, 1]) b.box(0.006, 0.022, 0.07, M.metal, g, sx * 0.034, 0, -0.06, 0, sx * 0.32, 0);
    return { tip: -0.112 };
  },
};
/** How big a muzzle part is on each gun (its barrel). */
const MUZZLE_SCALE = { pistol: 0.92, revolver: 0.9, shotgun: 1.15, sniper: 1.25, carbine: 1, rifle: 0.95 };

const GRIPS = {
  vert(b, g) {
    const { M, X } = b;
    b.clamp(0.022, 0.03, g, -0.008, 0); // (clamped under the rail)
    b.cy(0.0128, 0.078, M.poly, g, 0, -0.05, 0, 20, 0.0138);
    if (!b.lo) for (const y of [-0.03, -0.045, -0.06]) b.ring(0.0142, 0.012, 0.004, X.rubber, g, 0, y, 0).rotation.x = 0;
    b.cy(0.0142, 0.007, M.metal, g, 0, -0.092, 0, 20); b.knurl(0.0143, 0.006, M.steel, g, 0, -0.092, 0, 'y', 16); // the cap
    return { hand: [0, -0.052, 0.002] };
  },
  angled(b, g) {
    const { M } = b;
    b.profile('angled', [[0.032, 0], [-0.034, 0], [-0.03, -0.01], [-0.004, -0.03, -0.022, -0.026], [0.026, -0.012]], 0.022, M.poly, g, 0.003);
    if (!b.lo) for (let k = 0; k < 5; k++) b.box(0.023, 0.0012, 0.0024, M.poly, g, 0, -0.008 - k * 0.0035, -0.015 + k * 0.006, -0.6);
    b.screw(0.0015, g, 0.0115, -0.004, 0.0, 'x');
    return { hand: [0, -0.024, 0.004] };
  },
  stubby(b, g) {
    const { M, X } = b;
    b.rbox(0.022, 0.008, 0.026, 0.002, M.metal, g, 0, -0.004, 0);
    b.cy(0.0158, 0.036, X.rubber, g, 0, -0.026, 0, 20, 0.0162);
    b.knurl(0.0163, 0.03, M.poly, g, 0, -0.026, 0, 'y', 20);
    b.cy(0.0162, 0.005, M.metal, g, 0, -0.046, 0, 20);
    return { hand: [0, -0.03, 0.002] };
  },
  brace(b, g) { // the flamethrower's: a heavy handle with a cuff that comes back round your forearm
    const { M, X } = b;
    b.rbox(0.036, 0.012, 0.05, 0.003, M.metal, g, 0, -0.006, 0);
    b.cy(0.016, 0.1, X.rubber, g, 0, -0.06, 0, 18, 0.017);
    b.cy(0.018, 0.008, M.metal, g, 0, -0.112, 0, 18);
    b.cz(0.0055, 0.16, M.steel, g, 0, -0.03, 0.08, 10);
    const cuff = b.mesh(b.geo('cuff', () => new b.T.TorusGeometry(0.038, 0.007, 6, 18, PI * 1.3)), M.poly, g, 0, -0.03, 0.165, 0, 0, PI * 0.85);
    cuff.rotation.y = 0;
    return { hand: [0, -0.06, 0.002] };
  },
  pgrip(b, g) { // the flamethrower's: just a small pistol grip under the front
    const { M } = b;
    b.profile('pgrip', [[0.02, 0], [-0.022, 0], [-0.036, -0.08, -0.034, -0.05], [-0.012, -0.086], [0.006, -0.02]], 0.028, M.poly, g, 0.003);
    return { hand: [0, -0.045, 0.006] };
  },
  bipod(b, g) {
    const { M, X } = b;
    b.rbox(0.032, 0.016, 0.032, 0.003, M.metal, g, 0, -0.008, 0); // the pivot block
    b.cx(0.0035, 0.038, M.steel, g, 0, -0.012, -0.008, 10);
    const legs = [];
    for (const sx of [-1, 1]) {
      const leg = new b.T.Group(); leg.position.set(sx * 0.012, -0.012, -0.008); g.add(leg); legs.push(leg);
      b.cz(0.0045, 0.15, M.metal, leg, 0, 0, -0.075, 12); b.cz(0.0034, 0.06, M.steel, leg, 0, 0, -0.16, 10);
      b.cy(0.0062, 0.012, X.rubber, leg, 0, 0, -0.192, 14).rotation.x = PI / 2;
      if (!b.lo) b.cz(0.0055, 0.008, M.steel, leg, 0, 0, -0.13, 12); // (the leg lock)
    }
    return { legs };
  },
};

const STOCKS = {
  coll(b, g, gun) {
    const { M, X } = b;
    b.cz(0.0138, 0.17, M.metal, g, 0, 0.008, 0.085, 18); // the buffer tube
    if (!b.lo) for (let k = 0; k < 6; k++) b.box(0.006, 0.0025, 0.004, X.dark, g, 0, -0.0055, 0.06 + k * 0.016); // (its adjustment holes)
    b.profile('coll', [[-0.09, 0.03], [-0.215, 0.032], [-0.232, 0.02], [-0.232, -0.078], [-0.214, -0.088], [-0.15, -0.032], [-0.09, -0.016]], 0.038, M.poly, g, 0.004);
    b.rbox(0.04, 0.112, 0.012, 0.004, X.rubber, g, 0, -0.026, 0.238);
    b.box(0.006, 0.006, 0.03, M.metal, g, 0, -0.022, 0.11);
    if (!b.lo) b.mesh(b.geo('sling', () => new b.T.TorusGeometry(0.007, 0.0015, 6, 14)), M.steel, g, 0, -0.088, 0.218, 0, PI / 2, 0);
    if (gun === 'shotgun') pistolGrip(b, g);
    return {};
  },
  skel(b, g, gun) {
    const { M, X } = b;
    const bar = (a, c, r) => { // a rod from a to c ([y, z])
      const len = Math.hypot(c[0] - a[0], c[1] - a[1]);
      const o = b.cz(r, len, M.metal, g, 0, (a[0] + c[0]) / 2, (a[1] + c[1]) / 2, 12);
      o.rotation.x = Math.atan2(c[0] - a[0], -(c[1] - a[1])) * -1;
    };
    bar([0.022, 0], [0.026, 0.225], 0.0065);
    bar([-0.016, 0.0], [-0.075, 0.222], 0.0065);
    bar([0.022, 0.09], [-0.04, 0.14], 0.0045);
    b.rbox(0.034, 0.112, 0.012, 0.004, M.metal, g, 0, -0.025, 0.228);
    b.rbox(0.036, 0.108, 0.006, 0.002, X.rubber, g, 0, -0.025, 0.237);
    b.rbox(0.03, 0.04, 0.018, 0.003, M.metal, g, 0, 0.0, 0.008);
    if (gun === 'shotgun') pistolGrip(b, g);
    return {};
  },
  pad(b, g, gun) {
    const { M, X } = b;
    b.profile('pad', [[0.0, 0.03], [-0.2, 0.038], [-0.214, 0.022], [-0.214, -0.086], [-0.19, -0.096], [-0.1, -0.06], [0.0, -0.03]], 0.046, gun === 'sniper' ? M.tan : M.poly, g, 0.005);
    b.rbox(0.036, 0.016, 0.12, 0.005, X.rubber, g, 0, 0.044, 0.12); // the cheek riser
    b.rbox(0.05, 0.134, 0.032, 0.008, X.rubber, g, 0, -0.028, 0.228); // the thick pad
    if (!b.lo) for (let k = 0; k < 7; k++) b.box(0.051, 0.002, 0.001, M.poly, g, 0, -0.08 + k * 0.016, 0.2445);
    if (gun === 'shotgun') pistolGrip(b, g);
    return {};
  },
};
/** A pistol grip for the shotgun (its wooden stock had the wrist; the Gunsmith's stocks need a grip). */
function pistolGrip(b, g) {
  b.profile('sgGrip', [[0.0, -0.02], [-0.022, -0.105], [-0.05, -0.112, -0.04, -0.118], [-0.056, -0.1], [-0.036, -0.02]], 0.032, b.M.poly, g, 0.004);
}

// ---------------------------------------------------------------- finishes
const FINISH = {
  black: { metal: [0x1b1c1f, 0.42, 0.55], poly: [0x141416, 0.7, 0.05], tan: [0x1d1e20, 0.72, 0.05], scope: [0x111214, 0.4, 0.5] },
  tan: { metal: [0x8a7858, 0.55, 0.3], poly: [0x9e8a64, 0.75, 0.05], tan: [0xa8946c, 0.75, 0.05], scope: [0x7d6c50, 0.6, 0.25] },
  od: { metal: [0x4a5337, 0.55, 0.3], poly: [0x525c3c, 0.75, 0.05], tan: [0x5c6642, 0.75, 0.05], scope: [0x434b32, 0.6, 0.25] },
  wood: { map: 'woodland', metal: [0xd8d8d8, 0.6, 0.2], poly: [0xffffff, 0.78, 0.03], tan: [0xffffff, 0.78, 0.03], scope: [0xb8b8b8, 0.6, 0.2] },
  urban: { map: 'urban', metal: [0xd8d8d8, 0.6, 0.2], poly: [0xffffff, 0.75, 0.03], tan: [0xffffff, 0.75, 0.03], scope: [0xbcbcbc, 0.6, 0.2] },
  gold: { metal: [0xd6a948, 0.2, 1.0], poly: [0x2a2622, 0.6, 0.1], tan: [0xcc9c3c, 0.26, 0.95], scope: [0xb8902f, 0.28, 0.95] },
};
const camoCache = new WeakMap();
/** The camo patterns (and plain white, for a finish with none), painted once. */
function finishMap(T, kind) {
  let c = camoCache.get(T);
  if (!c) { c = {}; camoCache.set(T, c); }
  if (c[kind]) return c[kind];
  if (kind === 'white') { const t = new T.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1); t.needsUpdate = true; return (c.white = t); }
  const cv = document.createElement('canvas'); cv.width = cv.height = 256;
  const g = cv.getContext('2d');
  let s = kind === 'woodland' ? 7 : 13;
  const r = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  if (kind === 'woodland') {
    g.fillStyle = '#6b7546'; g.fillRect(0, 0, 256, 256);
    for (const [col, n, size] of [['#5a4229', 22, 46], ['#2f3d24', 22, 42], ['#1b1c16', 16, 26]]) {
      g.fillStyle = col;
      for (let i = 0; i < n; i++) {
        const x = r() * 256; const y = r() * 256; const w = size * (0.5 + r()); const h = size * (0.3 + r() * 0.5);
        g.beginPath();
        for (let k = 0; k < 9; k++) { const a = (k / 9) * PI * 2; const rr = 0.6 + r() * 0.5; g.lineTo(x + Math.cos(a) * w * rr * 0.5, y + Math.sin(a) * h * rr * 0.5); }
        g.closePath(); g.fill();
      }
    }
  } else {
    g.fillStyle = '#8d9093'; g.fillRect(0, 0, 256, 256);
    for (const [col, n] of [['#5d6064', 60], ['#b6b8ba', 50], ['#3b3d40', 40]]) {
      g.fillStyle = col;
      for (let i = 0; i < n; i++) { const w = 8 + Math.floor(r() * 5) * 8; const h = 8 + Math.floor(r() * 4) * 8; g.fillRect(Math.floor(r() * 32) * 8, Math.floor(r() * 32) * 8, w, h); }
    }
  }
  const t = new T.CanvasTexture(cv); t.colorSpace = T.SRGBColorSpace; t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(3, 3);
  return (c[kind] = t);
}
/**
 * The gun's finish (looks only): its metal, polymer and furniture recoloured (its parts' too: they share them); the
 * glass, rubber, wood and bright steel stay as they are. alwaysMap: every body material keeps a texture (plain white,
 * or the camo), so changing finish never recompiles a shader (the Gunsmith).
 */
export function applyFinish(gun, fin, alwaysMap = false) {
  const T = gun.K.T; const M = gun.K.M; const F = FINISH[fin] || null;
  for (const k of ['metal', 'poly', 'tan', 'scope']) {
    const m = M[k]; if (!m) continue;
    const base = m.userData.base;
    const [c, r, mt] = F ? F[k] : [base.c, base.r, base.m];
    m.color.setHex(c); m.roughness = r; m.metalness = mt;
    const map = F && F.map ? finishMap(T, F.map) : alwaysMap ? finishMap(T, 'white') : null;
    if (m.map !== map) { const had = Boolean(m.map); m.map = map; if (had !== Boolean(map)) m.needsUpdate = true; }
  }
  gun.finish = fin;
}

// ---------------------------------------------------------------- fitting
/** Which way each slot's part slides off (in its anchor's own frame). */
export const SLIDE = { optic: [0, 1, 0], laser: [1, 0, 0], mag: [0, -1, 0], muzzle: [0, 0, -1], grip: [0, -1, 0], stock: [0, 0, 1] };

/** Fold the iron sights flat (down: 1) or up (0). */
export function foldIrons(gun, down) {
  for (const p of gun.irons || []) p.rotation.x = -PI / 2 * down;
}

/** Everything a part brings, anchored: a group (or two: canted irons) at its anchor(s). */
function buildPart(gun, slot, part, b) {
  const T = b.T; const A = gun.anchors;
  const put = (name) => { const g = new T.Group(); g.userData.slot = slot; g.userData.part = part; (A[name] || gun.group).add(g); return g; };
  if (slot === 'optic') {
    if (part === 'irons' || !OPTICS[part]) return null;
    const g = put('rail');
    const front = part === 'canted' ? put(A.front ? 'front' : 'rail') : null;
    if (front && !A.front) front.position.z = -0.24;
    if (gun.id === 'pistol' || gun.id === 'revolver') g.scale.setScalar(0.82);
    const r = OPTICS[part](b, g, front);
    return { objs: front ? [g, front] : [g], ...r };
  }
  if (slot === 'laser') {
    if (!LASERS[part]) return null;
    const g = put('side');
    if (gun.id === 'pistol' || gun.id === 'revolver') g.scale.setScalar(0.62);
    return { objs: [g], ...LASERS[part](b, g) };
  }
  if (slot === 'mag') {
    if (!MAGS[part]) return null;
    const g = put('magwell');
    return { objs: [g], mag: g, ...MAGS[part](b, g, gun.id) };
  }
  if (slot === 'muzzle') {
    if (!MUZZLES[part]) return null;
    const g = put('bore');
    return { objs: [g], ...MUZZLES[part](b, g, MUZZLE_SCALE[gun.id] || 1) };
  }
  if (slot === 'grip') {
    if (!GRIPS[part]) return null;
    const g = put('under');
    if (gun.id === 'minigun') g.scale.setScalar(1.25);
    return { objs: [g], ...GRIPS[part](b, g) };
  }
  if (slot === 'stock') {
    if (!STOCKS[part]) return null;
    const g = put('stock');
    return { objs: [g], ...STOCKS[part](b, g, gun.id) };
  }
  return null;
}

/** A point in an anchor's frame, in the gun's (its group's) frame. */
function inGun(gun, anchor, p) {
  const T = gun.K.T;
  gun.group.updateMatrixWorld(true);
  const v = new T.Vector3(p[0], p[1], p[2] || 0).applyMatrix4(anchor.matrixWorld);
  const inv = new T.Matrix4().copy(gun.group.matrixWorld).invert();
  return v.applyMatrix4(inv);
}

/**
 * Put one part in a slot. Returns { removed: [objects taken off (keep: still there, for the Gunsmith to slide off and
 * dispose: disposeObj), or gone], added: [what went on], dir }. A factory part is its slot's group shown again.
 */
export function setPart(gun, slot, part, opts = {}) {
  if (!FITS[gun.id] || !FITS[gun.id][slot]) return { removed: [], added: [] };
  gun.kit ||= {}; gun.parts ||= {};
  if (!gun.orig) gun.orig = { muzzle: gun.muzzle, laserTip: gun.laserTip, lightTip: gun.lightTip, grips: gun.grips.map((g) => g.slice()), cylinder: gun.cylinder || null };
  const T = gun.K.T;
  const cache = gun.geoCache || (gun.geoCache = new Map());
  const b = maker(gun, Boolean(opts.lo ?? gun.lo), cache);
  const removed = [];
  const was = gun.parts[slot];
  const factory = gun.slots[slot] || null;
  if (factory && !factory.userData.home) factory.userData.home = factory.position.clone();
  const isF = part === factoryOf(gun.id, slot);
  const beside = slot === 'mag' && (part === 'moon' || part === 'saddle'); // (these go on beside what it came with)
  if (was) for (const o of was.objs) { if (opts.keep) removed.push(o); else { if (o.parent) o.parent.remove(o); disposeObj(o); } }
  delete gun.parts[slot];
  gun.kit[slot] = part;
  const added = [];
  if (factory) {
    const want = isF || beside;
    if (!want && factory.visible) { if (opts.keep) removed.push(factory); else factory.visible = false; }
    if (want && !factory.visible) { factory.visible = true; factory.position.copy(factory.userData.home); added.push(factory); }
  }
  let r = null;
  if (!isF) {
    r = buildPart(gun, slot, part, b);
    if (r) { gun.parts[slot] = { objs: r.objs, def: r }; added.push(...r.objs); }
  }
  // what it moves
  const O = gun.orig;
  if (slot === 'muzzle') {
    if (isF) gun.muzzle = O.muzzle;
    else { gun.boreTip ||= anchorAt(gun, gun.anchors.bore, [0, 0, 0]); gun.boreTip.position.z = r && r.tip != null ? r.tip : -0.004; gun.muzzle = gun.boreTip; }
  }
  if (slot === 'laser') {
    gun.laserTip = r && r.laser ? anchorAt(gun, r.objs[0], r.laser) : O.laserTip;
    gun.lightTip = r && r.light ? anchorAt(gun, r.objs[0], r.light) : O.lightTip;
    gun.noLaser = part === 'none';
  }
  if (slot === 'grip') {
    gun.grips[1] = r && r.hand ? inGun(gun, r.objs[0], r.hand).toArray() : O.grips[1].slice();
    gun.legs = r && r.legs ? r.legs : null;
  }
  if (slot === 'mag') gun.magObj = r && r.mag && !(part === 'moon' || part === 'saddle') ? r.mag : (factory || null);
  if (slot === 'mag' && gun.accStrip) { const top = part === 'lv5'; gun.accStrip.color.setRGB(top ? 0.95 : 0.45, top ? 0.22 : 0.12, top ? 1.9 : 0.95); }
  if (slot === 'optic') {
    foldIrons(gun, part === 'irons' ? 0 : 1);
    if (isF) gun.adsPt = null;
    else if (part === 'irons') gun.adsPt = gun.ironPt || null;
    else if (r && r.sight) { const p = inGun(gun, r.objs[0], [r.sight[0], r.sight[1], 0]); gun.adsPt = [p.x, p.y]; }
    gun.canted = Boolean(r && r.canted);
  }
  if (slot === 'finish') applyFinish(gun, part, Boolean(opts.alwaysMap ?? gun.alwaysMap));
  if (opts.lo ?? gun.lo) for (const o of added) o.traverse((m) => { if (m.isMesh) m.castShadow = false; });
  const a = SLIDE[slot] || [0, 0, 0];
  return { removed, added, dir: new T.Vector3(a[0], a[1], a[2]) };
}

/** An anchor point for the game (the muzzle, the laser's eye), placed in a part. */
function anchorAt(gun, parent, p) {
  const o = new gun.K.T.Object3D(); o.position.set(p[0], p[1], p[2]); parent.add(o); return o;
}

/** Throw away something setPart took off (geometry; the materials are the gun's). */
export function disposeObj(o) {
  if (!o) return;
  if (o.name && o.name.startsWith('factory-')) { o.visible = false; if (o.userData.home) o.position.copy(o.userData.home); return; } // (what it came with: hidden, kept)
  if (o.parent) o.parent.remove(o);
  o.traverse((m) => { if (m.geometry) m.geometry.dispose(); });
}

/** A gun as it came: its iron sights folded under the optic it came with (up if it came with irons). */
export function prepGun(gun) {
  if (FITS[gun.id] && FITS[gun.id].optic) foldIrons(gun, factoryOf(gun.id, 'optic') === 'irons' ? 0 : 1);
  return gun;
}

/**
 * Put a kit on a gun (fresh from buildGun): every slot it has. lo: the cheap parts (other people's guns); alwaysMap:
 * see applyFinish. The gun gets kit, parts, magObj, adsPt, canted, legs, noLaser, and its muzzle / laserTip / lightTip /
 * grips where the parts put them.
 */
export function fitKit(gun, kit, opts = {}) {
  if (!FITS[gun.id]) return gun;
  gun.lo = Boolean(opts.lo); gun.alwaysMap = Boolean(opts.alwaysMap);
  const k = cleanKit(gun.id, kit);
  gun.kit = { ...k }; gun.parts = {};
  for (const s of slotsOf(gun.id)) {
    if (s === 'finish') continue;
    if (k[s] !== factoryOf(gun.id, s)) setPart(gun, s, k[s], { lo: gun.lo });
  }
  if (gun.slots.mag && !gun.magObj) gun.magObj = gun.slots.mag;
  if (k.finish && (k.finish !== 'factory' || gun.alwaysMap)) applyFinish(gun, k.finish, gun.alwaysMap);
  return gun;
}
