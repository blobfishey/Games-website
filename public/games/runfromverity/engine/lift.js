// Run from Verity — the elevator, drawn (a three-floor run: floors.js). A car the size of a cell, a dead end of the
// maze (where it is and what's solid about it: maze.js placeLift, openLift, shutLift, CAR): a brushed-steel surround
// in the corridor with two sliding doors, a floor indicator over them and a call button beside them; inside, steel
// walls, a diamond-plate floor, a light panel in the ceiling, handrails and a button panel. The same car on every
// floor (so the ride looks the same before and after the level's swapped round it: client.js).
//
// Floor 1: no power till the breakers are on (its lamps dark, doors shut); then its doors open with a chime, and close
// (as slowly as the server closes them) once everyone's in. The ride: shut, the light stuttering, the indicator
// counting up. Floor 2 (the warehouse): it broke down on the way. Its doors are jammed (a crack between them that
// widens as they're pried), its light the dim red of the emergency lamp, OUT OF ORDER on the call button, and the
// cover's off the control panel on its back wall: a slot for each part it needs, its label, a lamp, and the part in it
// once it's fitted. Once it's fixed it lights up again and the 3 on its buttons glows: press it. Its front goes on up
// to the warehouse's higher roof (steel). Floor 3: you arrive in it, and it goes no further.

import * as M from './maze.js';
import { cellLit } from './world.js';
import { makePart } from './partmodels.js';
import { PARTS } from './parts.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const smooth = (x) => x * x * (3 - 2 * x);

function canvasTex(T, w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new T.CanvasTexture(c);
  t.colorSpace = T.SRGBColorSpace;
  t.anisotropy = 4;
  return { tex: t, c, g: c.getContext('2d') };
}

/** The doorway: how tall, how deep the surround is (thicker than a wall, so no face of it lies in a wall's plane). */
export const LIFT_LOOK = { doorH: 2.2, depth: 0.3 };

/**
 * The elevator (map.lift). Returns { root, light, setOpen(on, instant), setPower(on), setFloor(n), setJammed(on),
 * setPry(p), setParts(need, fitted), setCalled(on), targets(), update(dt, t, { closing 0..1 (how far its doors have
 * closed: they follow the server's), ride 0..1 (on the way up), breaking (the ride that breaks down: 0..1), dead,
 * stuck (broken down: floor 2 till it's fixed), inside }) }.
 */
export function makeLift(T, lib, U, map) {
  const L = map.lift;
  const g = new T.Group();
  g.position.set(L.x, 0, L.z);
  g.rotation.y = L.yaw; // local −z: out into the corridor; +z: into the car; x: across
  const W = M.CELL; const H = M.CEIL; const gap = M.CAR.gap; const { doorH, depth } = LIFT_LOOK;
  const hw = M.WALL_T / 2;
  const inner = W / 2 - hw; const back = W - hw; // (the inside of its walls, local)
  const steelT = lib.get('steel'); const doorT = lib.get('doorSteel'); const paintT = lib.get('painted');
  const steel = cellLit(new T.MeshStandardMaterial({ map: steelT.map, normalMap: steelT.normalMap, roughnessMap: steelT.roughnessMap, color: 0xc4c8cc, metalness: 0.65, roughness: 1 }), U);
  const trim = cellLit(new T.MeshStandardMaterial({ color: 0x3a3d42, metalness: 0.7, roughness: 0.4 }), U);
  const doorMat = cellLit(new T.MeshStandardMaterial({ map: doorT.map, normalMap: doorT.normalMap, roughnessMap: doorT.roughnessMap, color: 0xd2d5d8, metalness: 0.7, roughness: 1 }), U);
  const plate = cellLit(new T.MeshStandardMaterial({ map: steelT.map, normalMap: steelT.normalMap, color: 0x6a6e73, metalness: 0.55, roughness: 0.9 }), U);
  const painted = cellLit(new T.MeshStandardMaterial({ map: paintT.map, normalMap: paintT.normalMap, color: 0xe8e6e0, roughness: 0.8 }), U);
  // (inside: brushed steel that's less of a mirror, so the car's lit, not black)
  const panel = cellLit(new T.MeshStandardMaterial({ map: steelT.map, normalMap: steelT.normalMap, roughnessMap: steelT.roughnessMap, color: 0xdfe2e5, metalness: 0.3, roughness: 0.9 }), U);
  // the surround: the whole doorway in steel, a hole for the doors (as wide as the cell: its ends are inside the walls
  // at either corner; thicker than a wall, so neither face is in a wall's plane)
  const shape = new T.Shape();
  shape.moveTo(-W / 2, 0); shape.lineTo(-gap / 2, 0); shape.lineTo(-gap / 2, doorH); shape.lineTo(gap / 2, doorH); shape.lineTo(gap / 2, 0);
  shape.lineTo(W / 2, 0); shape.lineTo(W / 2, H); shape.lineTo(-W / 2, H); shape.closePath();
  const surround = new T.Mesh(new T.ExtrudeGeometry(shape, { depth, bevelEnabled: false }), steel);
  surround.position.z = -depth / 2;
  surround.castShadow = true; surround.receiveShadow = true;
  g.add(surround);
  // (a level with a higher roof than the car: the shaft's front goes on up to it, dark steel)
  const Hc = M.ceilOf(map);
  if (Hc > H + 0.05) {
    const top = new T.Mesh(new T.BoxGeometry(W + 0.02, Hc - H, depth), trim);
    top.position.set(0, H + (Hc - H) / 2, 0);
    top.receiveShadow = true;
    g.add(top);
  }
  // a dark trim round the doorway, both sides
  for (const z of [-depth / 2 - 0.012, depth / 2 + 0.012]) {
    for (const [w, h, x, y] of [[0.07, doorH, -gap / 2 - 0.035, doorH / 2], [0.07, doorH, gap / 2 + 0.035, doorH / 2], [gap + 0.14, 0.07, 0, doorH + 0.035]]) {
      const m = new T.Mesh(new T.BoxGeometry(w, h, 0.024), trim);
      m.position.set(x, y, z);
      g.add(m);
    }
  }
  // the doors: two a side (telescoping, as elevator doors do), meeting in the middle; open, each side's pair is
  // stacked away inside the surround beside the doorway
  const pw = gap / 4 + 0.012; // (each panel: a quarter of the doorway, and a little overlap)
  const parked = gap / 2 + pw / 2 + 0.01; // (where both of a side's end up, open: just past the doorway's edge)
  const leaves = [];
  for (const s of [-1, 1]) {
    for (const k of [0, 1]) {
      const leaf = new T.Group();
      const m = new T.Mesh(new T.BoxGeometry(pw, doorH - 0.01, 0.024), doorMat);
      m.position.y = (doorH - 0.01) / 2;
      m.castShadow = true;
      m.userData = { kind: 'liftDoors' }; // (floor 2, jammed: what you pry at: hider.js)
      leaf.add(m);
      if (k === 0) {
        const edge = new T.Mesh(new T.BoxGeometry(0.012, doorH - 0.02, 0.028), trim);
        edge.position.set(-s * (pw / 2 - 0.006), (doorH - 0.01) / 2, 0);
        leaf.add(edge);
      }
      g.add(leaf);
      // (shut: the inner one in the middle, the outer one beside it; a little apart front to back, so they slide past)
      leaves.push({ leaf, s, shut: s * (pw / 2 + k * (pw - 0.012)), z: k ? -0.015 : 0.015 });
    }
  }
  // (what you pry at, jammed: the whole doorway, unseen, so you don't lose hold of them through the crack you're making)
  const grip = new T.Mesh(new T.BoxGeometry(gap, doorH, 0.06), new T.MeshBasicMaterial());
  grip.position.y = doorH / 2; grip.visible = false;
  grip.userData = { kind: 'liftDoors' };
  g.add(grip);
  // the indicators (over the doors, outside and in), the call button outside and the button panel inside: one
  // canvas each, drawn again when they change
  const ind = canvasTex(T, 128, 64, () => {});
  const indMat = new T.MeshBasicMaterial({ map: ind.tex, color: 0xffffff });
  for (const [z, ry] of [[-depth / 2 - 0.02, Math.PI], [depth / 2 + 0.02, 0]]) {
    const box = new T.Mesh(new T.BoxGeometry(0.46, 0.22, 0.03), trim);
    box.position.set(0, doorH + 0.32, z);
    g.add(box);
    const face = new T.Mesh(new T.PlaneGeometry(0.4, 0.18), indMat);
    face.position.set(0, doorH + 0.32, z + (z < 0 ? -0.017 : 0.017)); face.rotation.y = ry;
    g.add(face);
  }
  const call = canvasTex(T, 64, 128, () => {});
  const callMat = new T.MeshBasicMaterial({ map: call.tex, color: 0xffffff });
  const callBox = new T.Mesh(new T.BoxGeometry(0.16, 0.3, 0.02), steel);
  callBox.position.set(gap / 2 + 0.3, 1.2, -depth / 2 - 0.012);
  g.add(callBox);
  const callFace = new T.Mesh(new T.PlaneGeometry(0.12, 0.24), callMat);
  callFace.position.set(gap / 2 + 0.3, 1.2, -depth / 2 - 0.023); callFace.rotation.y = Math.PI;
  g.add(callFace);
  const pan = canvasTex(T, 64, 192, () => {});
  const panMat = new T.MeshBasicMaterial({ map: pan.tex, color: 0xffffff });
  const panBox = new T.Mesh(new T.BoxGeometry(0.2, 0.5, 0.02), steel);
  panBox.position.set(gap / 2 + 0.3, 1.25, depth / 2 + 0.012);
  g.add(panBox);
  const panFace = new T.Mesh(new T.PlaneGeometry(0.15, 0.44), panMat);
  panFace.position.set(gap / 2 + 0.3, 1.25, depth / 2 + 0.023);
  panFace.userData = { kind: 'liftButton' }; // (floor 2: press it once it's fixed)
  g.add(panFace);
  // inside: steel walls a little in from the level's (so they never flicker through them), the floor, the ceiling
  const len = back - depth / 2 - 0.012; const mid = (back + depth / 2) / 2;
  const wallBack = new T.Mesh(new T.PlaneGeometry(inner * 2 - 0.02, H), panel);
  wallBack.position.set(0, H / 2, back - 0.012); wallBack.rotation.y = Math.PI;
  g.add(wallBack);
  for (const s of [-1, 1]) {
    const side = new T.Mesh(new T.PlaneGeometry(len, H), panel);
    side.position.set(s * (inner - 0.012), H / 2, mid); side.rotation.y = -s * Math.PI / 2;
    g.add(side);
  }
  const floor = new T.Mesh(new T.PlaneGeometry(inner * 2, len), plate);
  floor.rotation.x = -Math.PI / 2; floor.position.set(0, 0.008, mid);
  floor.receiveShadow = true;
  g.add(floor);
  const ceil = new T.Mesh(new T.PlaneGeometry(inner * 2, len), painted);
  ceil.rotation.x = Math.PI / 2; ceil.position.set(0, H - 0.008, mid);
  g.add(ceil);
  const glowMat = new T.MeshBasicMaterial({ map: lib.panel(), color: new T.Color(2.2, 2.15, 2.0) });
  const glow = new T.Mesh(new T.PlaneGeometry(0.9, 1.2), glowMat);
  glow.rotation.x = Math.PI / 2; glow.position.set(0, H - 0.014, mid);
  g.add(glow);
  // handrails round the back and the sides
  const rail = (a, b) => {
    const d = new T.Vector3().subVectors(b, a); const l = d.length();
    const m = new T.Mesh(new T.CylinderGeometry(0.02, 0.02, l, 10), trim);
    m.position.copy(a).addScaledVector(d, 0.5);
    m.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), d.normalize());
    g.add(m);
  };
  rail(new T.Vector3(-inner + 0.25, 0.95, back - 0.07), new T.Vector3(inner - 0.25, 0.95, back - 0.07));
  for (const s of [-1, 1]) rail(new T.Vector3(s * (inner - 0.07), 0.95, depth / 2 + 0.4), new T.Vector3(s * (inner - 0.07), 0.95, back - 0.25));
  // floor 2: the control panel on its back wall, cover off (it's leaning against the wall under it): a slot for each
  // part it needs (a screen behind them: the labels, the lamps; the parts themselves once they're in)
  const stuckCar = L.mode === 'stuck';
  let cab = null;
  if (stuckCar) {
    const cw = 0.84; const chh = 0.78; const cy = 1.42; const cz = back - 0.075;
    const box = new T.Group(); box.position.set(0, cy, cz); g.add(box);
    for (const [w, h2, x, y, z] of [[cw + 0.04, 0.04, 0, chh / 2, 0], [cw + 0.04, 0.04, 0, -chh / 2, 0], [0.04, chh, -cw / 2, 0, 0], [0.04, chh, cw / 2, 0, 0]]) {
      const m = new T.Mesh(new T.BoxGeometry(w, h2, 0.13), trim); m.position.set(x, y, z); m.userData = { kind: 'liftPanel' }; box.add(m);
    }
    const scr = canvasTex(T, 512, 512, () => {});
    const scrMat = new T.MeshBasicMaterial({ map: scr.tex, color: new T.Color(0.85, 0.85, 0.85) });
    const face = new T.Mesh(new T.PlaneGeometry(cw - 0.03, chh - 0.03), scrMat);
    face.position.set(0, 0, 0.05); face.rotation.y = Math.PI; face.userData = { kind: 'liftPanel' };
    box.add(face);
    const cover = new T.Mesh(new T.BoxGeometry(cw, chh, 0.02), steel);
    cover.position.set(0.18, chh / 2 + 0.02, back - 0.32); cover.rotation.set(-0.22, 0.12, 0.05);
    cover.castShadow = true;
    g.add(cover);
    const fittedG = new T.Group(); box.add(fittedG);
    cab = { box, scr, scrMat, face, fittedG, cover, cw, chh, need: [], fitted: [], key: '' };
  }
  // its light (one, always there: a light coming and going changes the light count, and every lit shader recompiles)
  const light = new T.PointLight(0xfff2e0, 0, 4.2, 1.8);
  light.position.set(0, H - 0.45, mid);
  g.add(light);
  const warm = new T.Color(0xfff2e0); const red = new T.Color(0xff3a26);
  let want = 0; let doors = 0; let power = false; let floorN = map.floor || (L.mode === 'arrive' ? 3 : 1); let shown = '';
  let jammed = stuckCar; let pry = 0; let called = false;
  const draw = (going = false, blink = false) => {
    // the indicator: the floor (and the arrow, on the way up); dark with no power; floor 2, broken: the 2 and an E
    const n = floorN;
    const broken = stuckCar && !power;
    const key = `${power}|${n}|${going}|${broken && blink}|${called}`;
    if (key === shown) return;
    shown = key;
    const c = ind.g;
    c.fillStyle = '#080706'; c.fillRect(0, 0, 128, 64);
    c.font = 'bold 44px "Courier New", monospace, "Noto Color Emoji"'; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillStyle = power ? '#ff3b1f' : broken ? (blink ? '#ff3b1f' : '#5a160c') : '#2a0d08';
    c.fillText(broken && blink ? 'E' : String(n), 76, 34);
    c.font = 'bold 30px Arial, sans-serif, "Noto Color Emoji"';
    c.fillStyle = power && going ? '#ff6a3a' : power ? '#5a1a10' : '#1a0806';
    c.fillText('▲', 34, 32);
    ind.tex.needsUpdate = true;
    // the call button outside: lit once it has power (broken down: OUT OF ORDER)
    const k = call.g;
    k.fillStyle = '#9ea2a6'; k.fillRect(0, 0, 64, 128);
    k.fillStyle = '#2b2d30'; k.beginPath(); k.arc(32, 64, 22, 0, Math.PI * 2); k.fill();
    k.fillStyle = power ? '#ffd23a' : '#4a4436'; k.beginPath(); k.arc(32, 64, 17, 0, Math.PI * 2); k.fill();
    k.fillStyle = power ? '#5a3a00' : '#2a2620'; k.font = 'bold 18px Arial, "Noto Color Emoji"'; k.textAlign = 'center'; k.textBaseline = 'middle'; k.fillText('▲', 32, 65);
    if (broken) {
      k.save(); k.translate(32, 64); k.rotate(-0.35);
      k.fillStyle = '#f1ede2'; k.fillRect(-34, -12, 68, 24);
      k.fillStyle = '#b3241a'; k.font = 'bold 9px Arial, "Noto Color Emoji"'; k.fillText('OUT OF', 0, -4); k.fillText('ORDER', 0, 6);
      k.restore();
    }
    call.tex.needsUpdate = true;
    // the buttons inside: 1, 2, 3 (the one it's at, or going to, lit; fixed on floor 2, the 3 glows: press it)
    const p = pan.g;
    p.fillStyle = '#a7abaf'; p.fillRect(0, 0, 64, 192);
    [3, 2, 1].forEach((f, i) => {
      const y = 34 + i * 52;
      p.fillStyle = '#2b2d30'; p.beginPath(); p.arc(32, y, 20, 0, Math.PI * 2); p.fill();
      const on = (power && f === n && !stuckCar) || (stuckCar && power && f === 3 && (called || blink));
      p.fillStyle = on ? '#ffcf3a' : stuckCar && f === n ? '#7a2018' : '#55585c'; p.beginPath(); p.arc(32, y, 16, 0, Math.PI * 2); p.fill();
      p.fillStyle = on ? '#3a2600' : '#d9dcdf'; p.font = 'bold 20px Arial, "Noto Color Emoji"'; p.textAlign = 'center'; p.textBaseline = 'middle'; p.fillText(String(f), 32, y + 1);
    });
    pan.tex.needsUpdate = true;
  };
  /** The control panel's screen: CAR CONTROL, then a slot per part (its icon and name, its lamp: red, or green once it's in). */
  const drawPanel = () => {
    if (!cab) return;
    const key = `${cab.need.join()}|${cab.fitted.join()}`;
    if (key === cab.key) return;
    cab.key = key;
    const c = cab.scr.g; const S = 512;
    c.fillStyle = '#0b0d0e'; c.fillRect(0, 0, S, S);
    c.fillStyle = '#e0b52a'; c.fillRect(0, 0, S, 58);
    c.fillStyle = '#121212'; c.font = 'bold 30px Arial, "Noto Color Emoji"'; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText(`CAR CONTROL · ${cab.fitted.length}/${cab.need.length} FITTED`, S / 2, 30);
    const n = Math.max(1, cab.need.length); const rows = n > 3 ? 2 : 1; const per = Math.ceil(n / rows);
    const sw = S / per; const sh = (S - 70) / rows;
    cab.need.forEach((id, k) => {
      const col = k % per; const row = Math.floor(k / per);
      const x = col * sw; const y = 70 + row * sh;
      const done = cab.fitted.includes(id);
      c.strokeStyle = done ? '#3ccf6a' : '#7d2a20'; c.lineWidth = 6; c.strokeRect(x + 10, y + 8, sw - 20, sh - 16);
      c.fillStyle = done ? 'rgba(40,120,60,0.25)' : 'rgba(120,30,20,0.25)'; c.fillRect(x + 13, y + 11, sw - 26, sh - 22);
      c.font = `${Math.round(Math.min(sw, sh) * 0.28)}px sans-serif, "Noto Color Emoji"`; c.fillStyle = '#fff';
      if (!done) c.fillText((PARTS[id] || {}).icon || '?', x + sw / 2, y + sh * 0.42);
      c.font = `bold ${Math.round(Math.min(sw, sh) * 0.1)}px Arial, "Noto Color Emoji"`; c.fillStyle = done ? '#9cf0b4' : '#f0c4b8';
      c.fillText(((PARTS[id] || {}).name || id).toUpperCase(), x + sw / 2, y + sh * 0.76);
      c.fillStyle = done ? '#3dff6e' : '#ff3a1f'; c.beginPath(); c.arc(x + sw - 30, y + 30, 11, 0, Math.PI * 2); c.fill();
    });
    cab.scr.tex.needsUpdate = true;
    // the parts that are in, in their slots
    for (const o of [...cab.fittedG.children]) { cab.fittedG.remove(o); o.traverse((m) => { if (m.geometry) m.geometry.dispose(); }); }
    cab.need.forEach((id, k) => {
      if (!cab.fitted.includes(id)) return;
      const col = k % per; const row = Math.floor(k / per);
      const part = makePart(T, U, id, { tag: false });
      const bb = new T.Box3().setFromObject(part); const sz = bb.getSize(new T.Vector3());
      const sc = Math.min((cab.cw / per) * 0.62 / Math.max(sz.x, sz.z, 0.01), (cab.chh / rows) * 0.55 / Math.max(sz.y, 0.01));
      part.scale.setScalar(sc);
      part.rotation.y = Math.PI;
      const sx = -cab.cw / 2 + (col + 0.5) * (cab.cw / per); const sy = cab.chh / 2 - 0.07 - (row + 0.5) * ((cab.chh - 0.07) / rows) - (sz.y * sc) / 2;
      part.position.set(-sx, sy, -0.0);
      cab.fittedG.add(part);
    });
  };
  draw();
  return {
    root: g,
    light,
    /** Its doors (floor 1: once the breakers power it; floor 3: once it's arrived). instant: no sliding. */
    setOpen(on, instant = false) { want = on ? 1 : 0; if (instant) doors = want; },
    /** Its lamps (the indicator, the call button) lit. */
    setPower(on) { power = Boolean(on); draw(); },
    /** The floor its indicator shows. */
    setFloor(n) { floorN = n; draw(); },
    get floor() { return floorN; },
    /** Floor 2: its doors jammed (or not), and how far they've been pried (0..1: a crack that widens). */
    setJammed(on) { jammed = Boolean(on); if (!jammed) pry = 0; },
    setPry(p) { pry = clamp(p || 0, 0, 1); },
    /** Floor 2: the parts it needs, and the ones that are in (the panel). */
    setParts(need = [], fitted = []) { if (cab) { cab.need = need.slice(); cab.fitted = fitted.slice(); drawPanel(); } },
    /** Floor 2: someone's pressed its button. */
    setCalled(on) { called = Boolean(on); draw(); },
    /** What you can do something to: the jammed doors, the panel, the button. */
    targets() {
      const out = stuckCar ? [panFace] : [];
      if (jammed) out.push(grip);
      if (cab) out.push(cab.box);
      return out;
    },
    update(dt, t, st = {}) {
      // the doors: following the server's while they close (anyone can still slip in or out); otherwise about a second;
      // jammed (floor 2), a crack between them, crooked, that widens as they're pried
      if (st.closing != null) doors = Math.min(doors, 1 - smooth(clamp(st.closing, 0, 1)));
      else doors += clamp(want - doors, -dt / 1.1, dt / 1.1);
      const u = smooth(clamp(doors, 0, 1));
      const crack = jammed ? 0.012 + pry * 0.1 + (pry > 0 && pry < 1 ? Math.sin(t * 37) * 0.003 : 0) : 0;
      for (const p of leaves) {
        p.leaf.position.set(p.shut + (p.s * parked - p.shut) * u + p.s * crack * (p.shut * p.s > pw * 0.6 ? 0.5 : 1), 0, p.z);
        p.leaf.rotation.z = jammed && !u ? p.s * 0.012 : 0;
      }
      // the light: steady with power; stuttering on the way up; breaking down (the ride to floor 2): dead, red, coming
      // and going; broken down: the dim red emergency lamp; dim and failing once it's dead (floor 3)
      let k = power || st.ride != null ? 1 : 0.15;
      let r = 0;
      if (st.breaking != null && st.breaking > 0.38) {
        const b = st.breaking;
        const out = b < 0.46 ? 0.02 : Math.sin(t * 23) + Math.sin(t * 9.1) > 0.9 ? 0.04 : 0.5 + 0.3 * Math.sin(t * 41);
        k = out; r = clamp((b - 0.42) * 4, 0, 1);
      } else if (st.ride != null) k *= Math.sin(t * 31) + Math.sin(t * 13.7) > 1.3 ? 0.25 : 0.9 + 0.1 * Math.sin(t * 50);
      else if (st.stuck && !power) { k = Math.sin(t * 1.7) + Math.sin(t * 6.3) > 1.6 ? 0.08 : 0.34; r = 1; } else if (st.dead) k *= Math.sin(t * 2.3) + Math.sin(t * 7.1) > 1.5 ? 0.3 : 0.7;
      if (st.fun) { k = Math.max(0.8, Math.min(1, k)); r = 0; } // (🌈 Fun mode: always a steady, warm light)
      glowMat.color.setRGB((2.2 * k + 0.08) * (1 - r) + (1.4 * k + 0.05) * r, (2.15 * k + 0.08) * (1 - r) + 0.12 * k * r, (2.0 * k + 0.08) * (1 - r) + 0.08 * k * r);
      light.color.copy(warm).lerp(red, r);
      // (only lit when there's someone to see it: in it, or its doors open; otherwise it'd light the corridor through
      // the walls)
      light.intensity = (doors > 0.02 || st.ride != null || st.inside ? 2.2 : 0) * k * (r ? 1.4 : 1);
      if (cab) {
        cab.scrMat.color.setScalar(power ? 0.9 : 0.55 + 0.1 * Math.sin(t * 3));
        // (riding up from floor 1, it's an ordinary car till it breaks: then the panel's cover comes off)
        const whole = st.breaking != null && st.breaking < 0.38;
        cab.box.visible = !whole; cab.cover.visible = !whole;
      }
      draw(st.ride != null, Math.sin(t * 5) > 0);
    },
  };
}
