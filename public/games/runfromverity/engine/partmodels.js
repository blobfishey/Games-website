// Run from Verity — the elevator's parts, drawn (floor 2: engine/parts.js says what they are). Twelve, each its own
// shape so you can tell them apart in a flashlight's beam (and on the elevator's panel, and in someone's arms): a
// cartridge fuse, a cog, a drum of hoist cable, a sheave in its bracket, the green door motor, a circuit board, a pair
// of brake shoes, a backup battery, the brake release lever, a block of counterweight, a contactor in its clear cover,
// and the overspeed governor's flyweights. Each sits on the floor with its bottom at y = 0, about 0.3–0.5 m of it, and
// wears a yellow tag with a blinking amber light (the tags' one shared material: blinkTags) so it can be found in the
// dark. Built from a handful of primitives each (a few hundred triangles): there are only ever a few about.

import { cellLit } from './world.js';

const TAU = Math.PI * 2;
const tags = new WeakMap(); // T → { mat, glow } (one blinking light for every tag)

/** The tags' shared light (MeshBasic: it glows, it lights nothing) and its glow sprite's material. */
function tagMats(T) {
  let m = tags.get(T);
  if (!m) {
    const c = document.createElement('canvas'); c.width = c.height = 64;
    const g = c.getContext('2d'); const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    grd.addColorStop(0, 'rgba(255,255,255,1)'); grd.addColorStop(0.3, 'rgba(255,255,255,0.6)'); grd.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grd; g.fillRect(0, 0, 64, 64);
    const dot = new T.CanvasTexture(c);
    m = { mat: new T.MeshBasicMaterial({ color: new T.Color(3.2, 1.6, 0.25) }), glow: new T.SpriteMaterial({ map: dot, color: new T.Color(1.6, 0.8, 0.12), transparent: true, depthWrite: false, blending: T.AdditiveBlending }) };
    tags.set(T, m);
  }
  return m;
}

/** Every tag's light this frame: a quick double blink every couple of seconds (t: seconds). */
export function blinkTags(T, t) {
  const m = tagMats(T);
  const ph = t % 1.8;
  const on = ph < 0.12 || (ph > 0.26 && ph < 0.38);
  m.mat.color.setRGB(on ? 3.2 : 0.18, on ? 1.6 : 0.09, on ? 0.25 : 0.02);
  m.glow.opacity = on ? 0.9 : 0;
}

/**
 * One part, as a group (its bottom on y = 0). opts: { tag: false (no tag: one being carried, or fitted), lit: the
 * lighting uniforms (cellLit) }.
 */
export function makePart(T, U, id, opts = {}) {
  const g = new T.Group();
  const M = (color, o = {}) => cellLit(new T.MeshStandardMaterial({ color, roughness: 0.5, metalness: 0.3, ...o }), U);
  const add = (geo, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => {
    const m = new T.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.set(rx, ry, rz); m.castShadow = true; m.receiveShadow = true; g.add(m); return m;
  };
  const steel = M(0x8a9097, { metalness: 0.75, roughness: 0.35 });
  const dark = M(0x2a2c2f, { metalness: 0.5, roughness: 0.5 });
  const brass = M(0xb8913e, { metalness: 0.8, roughness: 0.3 });
  let tagAt = [0, 0.2, 0];
  switch (id) {
    case 'fuse': {
      // a long ceramic cartridge, brass caps and blades, a red band (lying down)
      const body = new T.Group(); g.add(body);
      body.rotation.z = Math.PI / 2; body.position.y = 0.075;
      const cer = M(0xe8e1cf, { roughness: 0.8, metalness: 0 });
      const put = (geo, mat, y) => { const m = new T.Mesh(geo, mat); m.position.y = y; m.castShadow = true; body.add(m); };
      put(new T.CylinderGeometry(0.06, 0.06, 0.4, 16), cer, 0);
      for (const s of [-1, 1]) { put(new T.CylinderGeometry(0.068, 0.068, 0.07, 16), brass, s * 0.22); put(new T.BoxGeometry(0.1, 0.07, 0.022), brass, s * 0.29); }
      put(new T.CylinderGeometry(0.0615, 0.0615, 0.08, 16), M(0xb3261e, { roughness: 0.6 }), 0.02);
      tagAt = [0.05, 0.14, 0.05];
      break;
    }
    case 'gear': {
      // a steel cog, propped up on its hub
      const cog = new T.Group(); g.add(cog);
      cog.rotation.x = -1.15; cog.position.y = 0.2;
      const put = (geo, mat, x, y, z, ry = 0) => { const m = new T.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.y = ry; m.castShadow = true; cog.add(m); };
      put(new T.CylinderGeometry(0.17, 0.17, 0.05, 28), steel, 0, 0, 0);
      for (let k = 0; k < 18; k++) { const a = (k / 18) * TAU; put(new T.BoxGeometry(0.05, 0.05, 0.05), steel, Math.cos(a) * 0.19, 0, Math.sin(a) * 0.19, -a); }
      put(new T.CylinderGeometry(0.055, 0.055, 0.1, 16), dark, 0, 0, 0);
      for (let k = 0; k < 4; k++) { const a = (k / 4) * TAU + 0.4; put(new T.CylinderGeometry(0.025, 0.025, 0.055, 10), dark, Math.cos(a) * 0.11, 0, Math.sin(a) * 0.11); }
      tagAt = [0.12, 0.3, 0];
      break;
    }
    case 'spool': {
      // a plywood drum of steel cable, on its rim
      const wood = M(0x9c7a4c, { roughness: 0.85, metalness: 0 });
      const cable = M(0x3d4146, { metalness: 0.7, roughness: 0.45 });
      for (const s of [-1, 1]) add(new T.CylinderGeometry(0.26, 0.26, 0.03, 24), wood, s * 0.15, 0.26, 0, 0, 0, Math.PI / 2);
      add(new T.CylinderGeometry(0.2, 0.2, 0.27, 24), cable, 0, 0.26, 0, 0, 0, Math.PI / 2);
      for (let k = -2; k <= 2; k++) add(new T.TorusGeometry(0.2, 0.012, 6, 24), cable, k * 0.05, 0.26, 0, 0, Math.PI / 2, 0);
      add(new T.TorusGeometry(0.16, 0.012, 6, 16, 2.2), cable, 0.02, 0.06, 0.12, Math.PI / 2, 0, 0.6); // (the loose end)
      tagAt = [0.17, 0.46, 0];
      break;
    }
    case 'pulley': {
      // a grooved sheave on its axle, in a fork bracket on a base plate, a hook on top
      add(new T.BoxGeometry(0.3, 0.03, 0.18), dark, 0, 0.015, 0);
      for (const s of [-1, 1]) add(new T.BoxGeometry(0.025, 0.36, 0.1), M(0xc85a1e, { roughness: 0.5 }), s * 0.06, 0.2, 0);
      add(new T.CylinderGeometry(0.15, 0.15, 0.07, 26), steel, 0, 0.22, 0, 0, 0, Math.PI / 2);
      add(new T.TorusGeometry(0.15, 0.022, 8, 28), dark, 0, 0.22, 0, 0, Math.PI / 2, 0);
      add(new T.CylinderGeometry(0.018, 0.018, 0.18, 8), brass, 0, 0.22, 0, 0, 0, Math.PI / 2);
      add(new T.TorusGeometry(0.05, 0.014, 8, 14, 4.2), steel, 0, 0.42, 0, 0, Math.PI / 2, -0.5);
      tagAt = [0.07, 0.36, 0.05];
      break;
    }
    case 'motor': {
      // green, finned, end bells, a shaft and a terminal box, on its feet
      const green = M(0x2f6b3c, { roughness: 0.55, metalness: 0.3 });
      add(new T.CylinderGeometry(0.13, 0.13, 0.34, 20), green, 0, 0.16, 0, 0, 0, Math.PI / 2);
      for (let k = -3; k <= 3; k++) add(new T.CylinderGeometry(0.142, 0.142, 0.012, 20), green, k * 0.045, 0.16, 0, 0, 0, Math.PI / 2);
      for (const s of [-1, 1]) add(new T.CylinderGeometry(0.11, 0.12, 0.05, 18), steel, s * 0.195, 0.16, 0, 0, 0, Math.PI / 2);
      add(new T.CylinderGeometry(0.02, 0.02, 0.12, 10), steel, 0.27, 0.16, 0, 0, 0, Math.PI / 2);
      add(new T.BoxGeometry(0.1, 0.07, 0.09), green, -0.02, 0.31, 0);
      for (const s of [-1, 1]) add(new T.BoxGeometry(0.06, 0.04, 0.26), dark, s * 0.11, 0.02, 0);
      tagAt = [0.02, 0.36, 0];
      break;
    }
    case 'board': {
      // a green circuit board, propped on its edge against its own box
      add(new T.BoxGeometry(0.22, 0.06, 0.14), M(0x6d6a63, { roughness: 0.9, metalness: 0 }), 0, 0.03, -0.06); // (its box)
      const b = new T.Group(); g.add(b); b.position.set(0, 0.15, 0.02); b.rotation.x = -0.95;
      const put = (geo, mat, x, y, z) => { const m = new T.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; b.add(m); };
      put(new T.BoxGeometry(0.32, 0.012, 0.22), M(0x1e6b38, { roughness: 0.45, metalness: 0.2 }), 0, 0, 0);
      for (const [x, z, w, d] of [[-0.08, -0.04, 0.07, 0.07], [0.06, -0.05, 0.05, 0.05], [0.07, 0.05, 0.09, 0.04], [-0.06, 0.06, 0.04, 0.04]]) put(new T.BoxGeometry(w, 0.012, d), dark, x, 0.012, z);
      for (const [x, z] of [[0.12, -0.08], [0.12, 0.0], [-0.13, 0.02]]) put(new T.CylinderGeometry(0.012, 0.012, 0.035, 8), M(0x2f4fa8), x, 0.024, z);
      put(new T.BoxGeometry(0.16, 0.02, 0.025), M(0xbfc2c4, { roughness: 0.6 }), -0.02, 0.016, -0.095);
      for (const x of [-0.12, -0.1, -0.08]) put(new T.SphereGeometry(0.006, 6, 4), new T.MeshBasicMaterial({ color: new T.Color(2.4, 0.3, 0.2) }), x, 0.012, 0.09);
      tagAt = [0.1, 0.12, -0.06];
      break;
    }
    case 'brake': {
      // a pair of curved shoes: steel backing, brown lining, a spring between them
      const lining = M(0x4a3426, { roughness: 0.95, metalness: 0 });
      for (const s of [-1, 1]) {
        const shoe = new T.Group(); g.add(shoe); shoe.position.set(0, 0.03, s * 0.08); shoe.rotation.x = Math.PI / 2;
        const back = new T.Mesh(new T.TorusGeometry(0.17, 0.018, 6, 20, 2.1), steel); back.rotation.z = 0.5; back.castShadow = true; shoe.add(back);
        const lin = new T.Mesh(new T.TorusGeometry(0.19, 0.02, 6, 20, 2.0), lining); lin.rotation.z = 0.55; lin.castShadow = true; shoe.add(lin);
      }
      add(new T.CylinderGeometry(0.015, 0.015, 0.16, 8), M(0xc8b04a, { metalness: 0.7 }), 0.12, 0.05, 0, Math.PI / 2, 0, 0);
      tagAt = [-0.02, 0.09, 0];
      break;
    }
    case 'battery': {
      // a black case, yellow lid, red and black terminals, a handle
      add(new T.BoxGeometry(0.32, 0.2, 0.18), M(0x1d1e20, { roughness: 0.6, metalness: 0.1 }), 0, 0.1, 0);
      add(new T.BoxGeometry(0.325, 0.03, 0.185), M(0xd8b11e, { roughness: 0.5, metalness: 0.1 }), 0, 0.215, 0);
      add(new T.CylinderGeometry(0.02, 0.022, 0.05, 10), M(0xc0261c), 0.11, 0.25, 0.05);
      add(new T.CylinderGeometry(0.02, 0.022, 0.05, 10), dark, -0.11, 0.25, 0.05);
      add(new T.TorusGeometry(0.06, 0.01, 6, 14, Math.PI), dark, 0, 0.23, -0.03, 0, 0, 0);
      tagAt = [0, 0.25, -0.08];
      break;
    }
    case 'lever': {
      // a pivot block on a plate, the lever thrown over, its red grip
      add(new T.BoxGeometry(0.22, 0.03, 0.14), dark, 0, 0.015, 0);
      add(new T.BoxGeometry(0.08, 0.08, 0.1), steel, 0, 0.07, 0);
      const arm = new T.Group(); g.add(arm); arm.position.set(0, 0.09, 0); arm.rotation.z = -0.9;
      const rod = new T.Mesh(new T.CylinderGeometry(0.016, 0.016, 0.42, 10), steel); rod.position.y = 0.21; rod.castShadow = true; arm.add(rod);
      const grip = new T.Mesh(new T.CylinderGeometry(0.03, 0.03, 0.12, 12), M(0xc02a1c, { roughness: 0.45 })); grip.position.y = 0.42; grip.castShadow = true; arm.add(grip);
      tagAt = [-0.05, 0.13, 0.06];
      break;
    }
    case 'weight': {
      // slabs of cast iron, one on another, a lifting eye on top
      const iron = M(0x3b3d40, { roughness: 0.85, metalness: 0.5 });
      for (let k = 0; k < 3; k++) add(new T.BoxGeometry(0.36 - k * 0.02, 0.08, 0.2), iron, (k - 1) * 0.01, 0.04 + k * 0.082, (k % 2) * 0.008, 0, (k - 1) * 0.04, 0);
      add(new T.TorusGeometry(0.04, 0.013, 8, 14), steel, 0, 0.29, 0);
      tagAt = [0.12, 0.25, 0.1];
      break;
    }
    case 'relay': {
      // a grey contactor: the copper coil under a clear cover, screw terminals on top
      add(new T.BoxGeometry(0.17, 0.05, 0.13), M(0x77797b, { roughness: 0.6 }), 0, 0.025, 0);
      add(new T.CylinderGeometry(0.045, 0.045, 0.1, 14), M(0xb86b2c, { metalness: 0.8, roughness: 0.3 }), 0, 0.1, 0);
      add(new T.BoxGeometry(0.17, 0.15, 0.13), new T.MeshStandardMaterial({ color: 0xd9e4ea, roughness: 0.1, metalness: 0, transparent: true, opacity: 0.32, depthWrite: false }), 0, 0.125, 0);
      for (const x of [-0.05, 0, 0.05]) for (const z of [-0.04, 0.04]) add(new T.CylinderGeometry(0.011, 0.011, 0.02, 8), brass, x, 0.21, z);
      tagAt = [0.09, 0.15, 0.06];
      break;
    }
    case 'governor':
    default: {
      // the overspeed governor: a spindle on a base, two flyweights out on their arms, a collar
      add(new T.CylinderGeometry(0.1, 0.12, 0.05, 18), dark, 0, 0.025, 0);
      add(new T.CylinderGeometry(0.018, 0.018, 0.42, 10), steel, 0, 0.26, 0);
      add(new T.CylinderGeometry(0.04, 0.04, 0.05, 12), brass, 0, 0.2, 0);
      for (const s of [-1, 1]) {
        const arm = new T.Mesh(new T.CylinderGeometry(0.008, 0.008, 0.2, 6), steel); arm.position.set(s * 0.07, 0.36, 0); arm.rotation.z = s * 0.9; arm.castShadow = true; g.add(arm);
        add(new T.SphereGeometry(0.055, 14, 10), M(0x8e9399, { metalness: 0.85, roughness: 0.25 }), s * 0.15, 0.3, 0);
      }
      add(new T.CylinderGeometry(0.03, 0.03, 0.03, 10), steel, 0, 0.48, 0);
      tagAt = [0.03, 0.12, 0.05];
    }
  }
  if (opts.tag !== false) {
    // the tag: yellow card on a loop of wire, its light blinking (blinkTags), and a glow round it in the dark
    const { mat, glow } = tagMats(T);
    const card = new T.Mesh(new T.BoxGeometry(0.06, 0.04, 0.004), M(0xe8c22a, { roughness: 0.6, metalness: 0 }));
    card.position.set(tagAt[0], tagAt[1], tagAt[2]);
    g.add(card);
    const led = new T.Mesh(new T.SphereGeometry(0.009, 8, 6), mat); led.position.set(tagAt[0] + 0.018, tagAt[1] + 0.008, tagAt[2] + 0.004);
    g.add(led);
    const sp = new T.Sprite(glow); sp.position.copy(led.position); sp.scale.setScalar(0.16);
    sp.raycast = () => {}; // (just a glow: not something you look at to pick it up; a sprite can't be raycast without a camera)
    g.add(sp);
  }
  return g;
}
