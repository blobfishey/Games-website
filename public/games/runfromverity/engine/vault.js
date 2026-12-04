// Run from Verity — the nuke vault, drawn: a dead end shut by a round steel vault door in a bulkhead (bolts, a wheel,
// the trefoil, a lamp for each of its switches above it). With every switch on, someone holds E on it: the wheel spins
// and the bolts draw back as they do, then it swings in on its hinge. Inside, under a red beacon, a pedestal with the
// big red button under its flip-up guard. Where it is and what's
// solid about it: maze.js (placeVault, openVault, VAULT). Its switches are breaker boxes in red (world.js).

import * as M from './maze.js';
import { cellLit } from './world.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const smooth = (x) => x * x * (3 - 2 * x);

/** The trefoil on a canvas (centre x, y; radius r). */
export function trefoil(g, x, y, r, fg = '#111', bg = '#f0c419') {
  g.fillStyle = bg; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
  g.fillStyle = fg;
  for (let k = 0; k < 3; k++) {
    const a = -Math.PI / 2 + k * (Math.PI * 2 / 3);
    g.beginPath(); g.moveTo(x, y); g.arc(x, y, r * 0.86, a - Math.PI / 6, a + Math.PI / 6); g.closePath(); g.fill();
  }
  g.fillStyle = bg; g.beginPath(); g.arc(x, y, r * 0.22, 0, Math.PI * 2); g.fill();
  g.fillStyle = fg; g.beginPath(); g.arc(x, y, r * 0.15, 0, Math.PI * 2); g.fill();
}

function canvasTex(T, w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new T.CanvasTexture(c);
  t.colorSpace = T.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/**
 * The vault (map.vault). Returns { root, button (what you point at to press it), door (what you point at to open it),
 * inside, setOpen(on, instant), setLamps(on), update(dt, t, { turn 0..1 (someone holding E on the door), arming 0..1,
 * launched, near }) }.
 */
export function makeVault(T, lib, U, map) {
  const vt = map.vault;
  const V = M.VAULT;
  const g = new T.Group();
  g.position.set(vt.x, 0, vt.z);
  g.rotation.y = vt.yaw; // local −z: out into the corridor; +z: into the vault; +x: the hinge side
  const steelT = lib.get('steel');
  const steel = cellLit(new T.MeshStandardMaterial({ map: steelT.map, normalMap: steelT.normalMap, roughnessMap: steelT.roughnessMap, color: 0x9aa0a6, metalness: 0.7, roughness: 1 }), U);
  const dark = cellLit(new T.MeshStandardMaterial({ color: 0x2a2d31, metalness: 0.6, roughness: 0.45 }), U);
  const yellow = cellLit(new T.MeshStandardMaterial({ color: 0xe0b417, roughness: 0.6 }), U);
  // the bulkhead: the whole doorway walled in steel, a round hole in it. As wide as the cell: its ends are in the
  // middle of the walls at either corner (a wall's width wider, they were in the same plane as those walls' outsides,
  // and the two flickered through each other: the glitchy strip down its side)
  const W = M.CELL; const H = M.CEIL;
  const shape = new T.Shape();
  shape.moveTo(-W / 2, 0); shape.lineTo(W / 2, 0); shape.lineTo(W / 2, H); shape.lineTo(-W / 2, H); shape.closePath();
  const hole = new T.Path(); hole.absarc(0, V.mid, V.radius, 0, Math.PI * 2, true);
  shape.holes.push(hole);
  const bulk = new T.Mesh(new T.ExtrudeGeometry(shape, { depth: V.frame, bevelEnabled: false, curveSegments: 40 }), steel);
  bulk.position.z = -V.frame / 2;
  bulk.castShadow = true; bulk.receiveShadow = true;
  bulk.userData = { kind: 'vaultDoor' };
  g.add(bulk);
  // a hazard-striped ring round the hole, on the corridor side
  const stripes = canvasTex(T, 512, 32, (c, w, h) => {
    c.fillStyle = '#e0b417'; c.fillRect(0, 0, w, h);
    c.fillStyle = '#141414';
    for (let x = -h; x < w; x += 32) { c.beginPath(); c.moveTo(x, 0); c.lineTo(x + 16, 0); c.lineTo(x + 16 + h, h); c.lineTo(x + h, h); c.fill(); }
  });
  stripes.wrapS = T.RepeatWrapping; stripes.repeat.set(4, 1);
  const ring = new T.Mesh(new T.RingGeometry(V.radius + 0.02, V.radius + 0.17, 48, 1), cellLit(new T.MeshStandardMaterial({ map: stripes, roughness: 0.6 }), U));
  ring.position.set(0, V.mid, -V.frame / 2 - 0.004); ring.rotation.y = Math.PI;
  g.add(ring);
  // the sign, and a lamp for each switch
  const sign = new T.Mesh(new T.PlaneGeometry(1.1, 0.42), cellLit(new T.MeshStandardMaterial({ roughness: 0.6, map: canvasTex(T, 384, 144, (c, w, h) => {
    c.fillStyle = '#e8e4d8'; c.fillRect(0, 0, w, h);
    c.fillStyle = '#b4171c'; c.fillRect(0, 0, w, 40);
    c.fillStyle = '#fff'; c.font = 'bold 30px Arial, sans-serif, "Noto Color Emoji"'; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText('DANGER', w / 2, 21);
    trefoil(c, 58, 92, 40);
    c.fillStyle = '#141414'; c.font = 'bold 34px Arial, sans-serif, "Noto Color Emoji"'; c.fillText('VAULT', 235, 78);
    c.font = 'bold 16px Arial, sans-serif, "Noto Color Emoji"'; c.fillText('EVERY LOCK OPENS IT', 235, 112);
  }) }), U));
  sign.position.set(0, V.mid + V.radius + 0.42, -V.frame / 2 - 0.006); sign.rotation.y = Math.PI;
  g.add(sign);
  const n = vt.switches.length;
  const lamps = [];
  for (let k = 0; k < n; k++) {
    const m = new T.Mesh(new T.SphereGeometry(0.035, 12, 8), new T.MeshBasicMaterial({ color: 0x500000 }));
    m.position.set((k - (n - 1) / 2) * 0.13, V.mid + V.radius + 0.14, -V.frame / 2 - 0.03);
    g.add(m); lamps.push(m);
  }
  // the door: a thick disc on its hinge (+x), swinging in
  const pivot = new T.Group();
  pivot.position.set(V.radius, V.mid, V.frame / 2 - 0.02);
  pivot.userData = { kind: 'vaultDoor' };
  g.add(pivot);
  const door = new T.Group();
  door.position.set(-V.radius, 0, -0.17);
  pivot.add(door);
  const disc = new T.Mesh(new T.CylinderGeometry(V.radius - 0.02, V.radius - 0.02, 0.32, 48), steel);
  disc.rotation.x = Math.PI / 2;
  disc.castShadow = true;
  door.add(disc);
  for (const [r, t] of [[0.86, 0.025], [0.55, 0.02]]) {
    const ridge = new T.Mesh(new T.TorusGeometry(r, t, 8, 48), dark);
    ridge.position.z = -0.165;
    door.add(ridge);
  }
  // bolts round the rim (they draw back as the wheel turns), the wheel, the trefoil
  const bolts = [];
  for (let k = 0; k < 14; k++) {
    const a = (k / 14) * Math.PI * 2;
    const b = new T.Mesh(new T.CylinderGeometry(0.035, 0.035, 0.06, 10), dark);
    b.rotation.x = Math.PI / 2;
    b.position.set(Math.cos(a) * 0.95, Math.sin(a) * 0.95, -0.17);
    door.add(b); bolts.push([b, a]);
  }
  const wheel = new T.Group();
  wheel.position.set(0, 0, -0.27);
  door.add(wheel);
  wheel.add(new T.Mesh(new T.TorusGeometry(0.3, 0.025, 8, 32), dark));
  for (let k = 0; k < 3; k++) {
    const spoke = new T.Mesh(new T.CylinderGeometry(0.018, 0.018, 0.6, 8), dark);
    spoke.rotation.z = (k / 3) * Math.PI;
    wheel.add(spoke);
  }
  const hub = new T.Mesh(new T.CylinderGeometry(0.06, 0.06, 0.12, 14), yellow);
  hub.rotation.x = Math.PI / 2;
  wheel.add(hub);
  const decal = new T.Mesh(new T.CircleGeometry(0.2, 32), cellLit(new T.MeshStandardMaterial({ roughness: 0.6, map: canvasTex(T, 128, 128, (c, w) => trefoil(c, w / 2, w / 2, w / 2 - 2)) }), U));
  decal.position.set(0, -0.58, -0.166); decal.rotation.y = Math.PI;
  door.add(decal);
  // inside: hazard stripes on the floor, the pedestal and its button, the beacon
  const inside = new T.Group();
  g.add(inside);
  const deep = M.CELL / 2 + 0.3; // (the button: 0.3 m past the middle of the cell)
  const floor = new T.Mesh(new T.PlaneGeometry(1.2, 1.2), cellLit(new T.MeshStandardMaterial({ map: stripes.clone(), roughness: 0.8 }), U));
  floor.material.map.repeat.set(1.5, 18); floor.material.map.wrapT = T.RepeatWrapping; floor.material.map.needsUpdate = true;
  floor.rotation.x = -Math.PI / 2; floor.position.set(0, 0.004, deep);
  inside.add(floor);
  const button = new T.Group();
  button.position.set(0, 0, deep);
  inside.add(button);
  const ped = new T.Mesh(new T.BoxGeometry(0.42, 0.95, 0.42), steel);
  ped.position.y = 0.475; ped.castShadow = true;
  button.add(ped);
  const top = new T.Mesh(new T.BoxGeometry(0.5, 0.06, 0.5), yellow);
  top.position.y = 0.98;
  button.add(top);
  const capMat = new T.MeshStandardMaterial({ color: 0xd01010, roughness: 0.3, emissive: 0x500000 });
  const cap = new T.Mesh(new T.CylinderGeometry(0.13, 0.15, 0.09, 28), capMat);
  cap.position.y = 1.055;
  button.add(cap);
  // the guard: a clear lid on a hinge at the back, flipped up to press it
  const lidPivot = new T.Group();
  lidPivot.position.set(0, 1.01, 0.2);
  button.add(lidPivot);
  const lid = new T.Mesh(new T.BoxGeometry(0.42, 0.16, 0.4), new T.MeshStandardMaterial({ color: 0xffe9a0, roughness: 0.1, transparent: true, opacity: 0.32, depthWrite: false }));
  lid.position.set(0, 0.08, -0.2);
  lidPivot.add(lid);
  const beaconMat = new T.MeshBasicMaterial({ color: new T.Color(2.5, 0.1, 0.05) });
  const beacon = new T.Group();
  beacon.position.set(0, M.CEIL - 0.12, deep - 0.35);
  inside.add(beacon);
  beacon.add(new T.Mesh(new T.CylinderGeometry(0.07, 0.09, 0.14, 16), beaconMat));
  const red = new T.PointLight(0xff2010, 0, 4.5, 1.6);
  red.position.set(0, 2.2, deep - 0.4);
  g.add(red); // (not in `inside`: a light coming and going changes the light count, and every lit shader recompiles)
  let open = 0; let want = 0; let lidUp = 0; let turn = 0;
  return {
    root: g,
    button,
    door: [bulk, pivot],
    inside, // (hidden till the door opens; the game compiles its shaders up front: see client.js)
    setOpen(on, instant = false) { want = on ? 1 : 0; if (instant) { open = want; turn = want; } },
    /** How many of its switches are on (a lamp each, green when it is). */
    setLamps(on) { lamps.forEach((m, k) => m.material.color.setHex(k < on ? 0x3dff6e : 0x7a0a05).multiplyScalar(k < on ? 2.5 : 1.4)); },
    update(dt, t, st = {}) {
      // held: the wheel spins (three turns over the hold) and the bolts draw in; let go, and it winds back. Then it
      // swings open, slow at first with the weight of it, and settles against the wall.
      const goal = want ? 1 : clamp(st.turn || 0, 0, 1);
      turn += clamp(goal - turn, -dt * 0.35, dt * 0.6);
      wheel.rotation.z = -turn * Math.PI * 6;
      for (const [b, a] of bolts) { const r = 0.95 - smooth(clamp(turn * 1.15 - 0.15, 0, 1)) * 0.09; b.position.set(Math.cos(a) * r, Math.sin(a) * r, -0.17); }
      open = clamp(open + (want ? (turn > 0.98 ? dt / 2.6 : 0) : -dt / 2.6), 0, 1);
      pivot.rotation.y = smooth(open) * 1.62;
      inside.visible = open > 0.01;
      const live = st.launched || st.arming > 0;
      lidUp += ((open > 0.5 && (live || st.near) ? 1 : 0) - lidUp) * Math.min(1, dt * 5);
      lidPivot.rotation.x = -lidUp * 1.9;
      beacon.rotation.y = t * (st.launched ? 9 : 4);
      const pulse = st.launched ? 0.5 + 0.5 * Math.sin(t * 14) : 0.7 + 0.3 * Math.sin(t * 5);
      red.intensity = open > 0.01 ? (st.launched ? 6 : 2.6) * pulse * Math.min(1, open * 2) : 0;
      capMat.emissive.setRGB(0.3 + (st.arming || 0) * 0.7 + (st.launched ? 0.7 : 0) * pulse, 0, 0);
      cap.position.y = 1.055 - (st.arming > 0 || st.launched ? 0.03 : 0);
    },
  };
}
