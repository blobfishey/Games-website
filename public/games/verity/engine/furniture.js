// Verity — the furniture and everything on the walls of the 31st floor, built from office.js's lists: desks with
// monitors (every screen shows his face), chairs, sofas, the break room, the lab with the receiver and the wall
// of names, the server racks, the shutdown panels on his cores, smart speakers on the desks, his charging dock.
//
// Models face +z at r = 0 (r: quarter turns), origin on the floor in the middle of their footprint, w along x,
// d along z. Static parts go into the builder's batch (merged per material); things that change (lights, LEDs,
// screens, the cores, the speakers) register themselves in `out`.

import * as O from './office.js';
import { box, cyl, sphere, lathe, m4, ledMaterial } from './builder.js';

const PI = Math.PI;

export function furnish(T, { root, add, mats, out, lib, screenMat }) {
  const M = {
    oak: mats.get('oakLaminate', { rough: 0.5 }),
    white: mats.get('whiteLaminate', { rough: 0.4 }),
    walnut: mats.get('walnutVeneer', { rough: 0.38 }),
    grey: mats.get('fabricGrey'),
    yellow: mats.get('fabricYellow'),
    blue: mats.get('fabricBlue'),
    partition: mats.get('fabricPartition'),
    mesh: mats.get('mesh', { ns: 0.6 }),
    leather: mats.get('leather', { rough: 0.45 }),
    alu: mats.get('aluminium', { metal: 0.85, rough: 0.35 }),
    dark: mats.get('powderDark', { metal: 0.5, rough: 0.45 }),
    steel: mats.get('steel', { metal: 0.9, rough: 0.3 }),
    marble: mats.get('marble', { rough: 0.2 }),
    card: mats.get('cardboard'),
    perf: mats.get('perforated', { metal: 0.5, rough: 0.5 }),
    black: mats.plain('#111214', { rough: 0.35, metal: 0.2 }),
    plastic: mats.plain('#d8d6d0', { rough: 0.45 }),
    darkPlastic: mats.plain('#26282c', { rough: 0.5 }),
    pot: mats.plain('#e8e4dc', { rough: 0.6 }),
    soil: mats.plain('#2a1e14', { rough: 1 }),
    leaf: mats.plain('#2f5a2a', { rough: 0.7, double: true }),
    leaf2: mats.plain('#3d6e30', { rough: 0.7, double: true }),
    paper: mats.plain('#ecebe6', { rough: 0.9 }),
    porcelain: mats.plain('#f0efea', { rough: 0.15 }),
    rubber: mats.plain('#1a1a1a', { rough: 0.9 }),
    glassDark: mats.plain('#0a0c10', { rough: 0.05, metal: 0.4 }),
    mirror: mats.plain('#c8d0d4', { rough: 0.02, metal: 1 }),
    red: mats.plain('#b0201a', { rough: 0.4 }),
    yellowPaint: mats.plain('#e8b80c', { rough: 0.5 }),
    stripe: mats.textured(lib.canvas('hazard', [256, 64], (g, w, h) => {
      g.fillStyle = '#e8b80c'; g.fillRect(0, 0, w, h);
      g.fillStyle = '#141414';
      for (let x = -h; x < w + h; x += 32) { g.beginPath(); g.moveTo(x, h); g.lineTo(x + 16, h); g.lineTo(x + 16 + h, 0); g.lineTo(x + h, 0); g.fill(); }
    }), { rough: 0.5 }),
    keys: mats.textured(lib.keyboard(), { rough: 0.6 }),
    note: mats.textured(lib.note(), { rough: 0.9 }),
  };
  M.screenMat = screenMat;
  screenMat.userData.noCast = true;
  out.clocks = [];
  out.leds = [];
  out.speakers = [];
  out.vend = [];
  out.exitSigns = [];
  const UP = new T.Vector3(0, 1, 0);
  let seed = 7;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };

  /** Helpers bound to one piece's position and turn. */
  function at(f) {
    const base = new T.Matrix4().compose(new T.Vector3(f.x, f.y || 0, f.z), new T.Quaternion().setFromAxisAngle(UP, ((f.r || 0) * PI) / 2), new T.Vector3(1, 1, 1));
    const P = (lx = 0, ly = 0, lz = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) => base.clone().multiply(m4(T, lx, ly, lz, rx, ry, rz, sx, sy, sz));
    return {
      P,
      put: (geo, mat, ...t) => add(geo, mat, P(...t)),
      wp: (lx, ly, lz) => new T.Vector3(lx, ly, lz).applyMatrix4(base),
      mesh: (geo, mat, ...t) => { const m = new T.Mesh(geo, mat); m.applyMatrix4(P(...t)); m.castShadow = !mat.userData.noCast; m.receiveShadow = true; root.add(m); return m; },
    };
  }

  // a screen showing his face (merged into one mesh with every other screen)
  function screen(a, w, h, x, y, z, ry = 0, rx = 0) {
    const g = new T.PlaneGeometry(w, h);
    a.put(g, screenMat, x, y, z, rx, ry, 0);
  }
  function monitor(a, x, z, ry = 0, w = 0.56) {
    const h = w * 0.58;
    a.put(box(T, w + 0.02, h + 0.02, 0.025), M.black, x, 0.74 + 0.16 + h / 2, z, 0, ry, 0);
    a.put(box(T, 0.06, 0.16, 0.03), M.darkPlastic, x - Math.sin(ry) * 0.05, 0.74 + 0.08, z - Math.cos(ry) * 0.05, 0, ry, 0);
    a.put(box(T, 0.22, 0.012, 0.16), M.darkPlastic, x - Math.sin(ry) * 0.05, 0.746, z - Math.cos(ry) * 0.05, 0, ry, 0);
    screen(a, w - 0.01, h - 0.01, x + Math.sin(ry) * 0.0135, 0.74 + 0.16 + h / 2, z + Math.cos(ry) * 0.0135, ry);
    const wp = a.wp(x + Math.sin(ry) * 0.3, 1.05, z + Math.cos(ry) * 0.3);
    out.fixtures.push({ id: 'screens', screen: true, pos: wp, mats: [], color: [0.95, 0.82, 0.3], power: 0.55, range: 2.6 });
  }
  function legs4(a, w, d, h, mat, r = 0.02, inset = 0.04) {
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) a.put(cyl(T, r, r, h, 8), mat, sx * (w / 2 - inset), h / 2, sz * (d / 2 - inset));
  }
  function plantAt(a, h) {
    a.put(lathe(T, [[0.0, 0], [0.2, 0], [0.24, 0.42], [0.25, 0.44], [0, 0.44]], 18), M.pot, 0, 0, 0);
    a.put(cyl(T, 0.23, 0.23, 0.02, 16), M.soil, 0, 0.41, 0);
    const n = 9 + Math.floor(rnd() * 5);
    for (let i = 0; i < n; i++) {
      const ang = (i / n) * PI * 2 + rnd();
      const len = (h - 0.4) * (0.55 + rnd() * 0.5);
      const g = new T.PlaneGeometry(0.16, len, 1, 4);
      const p = g.attributes.position;
      for (let k = 0; k < p.count; k++) { const y = p.getY(k) / len + 0.5; p.setZ(k, -y * y * 0.35); p.setX(k, p.getX(k) * (1 - y * 0.6)); }
      g.translate(0, len / 2, 0);
      g.computeVertexNormals();
      a.put(g, i % 2 ? M.leaf : M.leaf2, Math.cos(ang) * 0.05, 0.42, Math.sin(ang) * 0.05, -0.25 - rnd() * 0.3, ang, 0);
    }
  }
  function chairAt(a, kind, swivel = 0) {
    const sw = ((swivel || 0) - 1) * 0.35;
    if (kind === 'cafe' || kind === 'conf' || kind === 'guest') {
      const seat = kind === 'cafe' ? M.oak : kind === 'conf' ? M.yellow : M.blue;
      a.put(box(T, 0.48, 0.05, 0.46), seat, 0, 0.46, 0);
      a.put(box(T, 0.46, 0.4, 0.04), seat, 0, 0.72, -0.21, -0.08, 0, 0);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) a.put(cyl(T, 0.012, 0.012, 0.45, 8), M.alu, sx * 0.21, 0.225, sz * 0.2);
      return;
    }
    // an office chair: five-star base on castors, gas lift, mesh back
    for (let i = 0; i < 5; i++) {
      const ang = (i / 5) * PI * 2 + sw;
      a.put(box(T, 0.04, 0.03, 0.3), M.dark, Math.sin(ang) * 0.15, 0.08, Math.cos(ang) * 0.15, 0, ang, 0);
      a.put(sphere(T, 0.025, 8, 6), M.rubber, Math.sin(ang) * 0.29, 0.03, Math.cos(ang) * 0.29);
    }
    a.put(cyl(T, 0.025, 0.03, 0.32, 10), M.steel, 0, 0.26, 0);
    a.put(box(T, 0.5, 0.08, 0.48), M.grey, 0, 0.47, 0, 0, sw, 0);
    a.put(box(T, 0.46, 0.55, 0.035), M.mesh, -Math.sin(sw) * 0.23, 0.82, -Math.cos(sw) * 0.23, -0.12, sw, 0);
    for (const sx of [-1, 1]) a.put(box(T, 0.04, 0.2, 0.25), M.dark, sx * 0.25 * Math.cos(sw), 0.6, -sx * 0.25 * Math.sin(sw), 0, sw, 0);
  }
  function speaker(x, y, z) {
    // a smart speaker: the ball you talk into; his light ring glows when he speaks through it
    const g = new T.Group();
    g.position.set(x, y, z);
    const body = new T.Mesh(cyl(T, 0.05, 0.052, 0.14, 24), mats.get('fabricGrey'));
    body.position.y = 0.07;
    body.castShadow = true;
    g.add(body);
    const top = new T.Mesh(cyl(T, 0.049, 0.049, 0.006, 24), M.black);
    top.position.y = 0.143;
    g.add(top);
    const ring = mats.glow('#1a1a1a', '#ffc21a', { ei: 0 });
    const r = new T.Mesh(new T.TorusGeometry(0.044, 0.004, 8, 32), ring);
    r.rotation.x = PI / 2;
    r.position.y = 0.147;
    g.add(r);
    root.add(g);
    out.speakers.push({ mat: ring, pos: new T.Vector3(x, y + 0.1, z) });
  }

  // ---------------------------------------------------------------- pieces
  const build = {
    desk(f) {
      const a = at(f);
      a.put(box(T, f.w, 0.03, f.d), M.white, 0, 0.725, 0);
      for (const sx of [-1, 1]) a.put(box(T, 0.04, 0.71, f.d - 0.1), M.alu, sx * (f.w / 2 - 0.04), 0.355, 0);
      a.put(box(T, f.w - 0.1, 0.25, 0.02), M.alu, 0, 0.5, -f.d / 2 + 0.06);
      // on the desk: a monitor facing the chair, a keyboard, a mug, papers
      monitor(a, (f.seed % 3 - 1) * 0.15, -0.16, 0, 0.56);
      a.put(box(T, 0.44, 0.015, 0.14), M.keys, 0, 0.748, 0.14);
      a.put(box(T, 0.06, 0.02, 0.1), M.darkPlastic, 0.32, 0.748, 0.15);
      if (f.seed % 2) a.put(lathe(T, [[0, 0], [0.04, 0], [0.042, 0.1], [0.038, 0.1], [0.036, 0.008], [0, 0.008]], 14), M.porcelain, -0.45, 0.74, 0.1);
      if (f.seed % 3 === 0) a.put(box(T, 0.21, 0.004, 0.3), M.paper, 0.45, 0.742, 0.02, 0, 0.3, 0);
      a.put(box(T, 0.4, 0.55, 0.5), M.dark, -f.w / 2 + 0.3, 0.29, -0.05); // a drawer pedestal
    },
    chair(f) { chairAt(at(f), f.conf ? 'conf' : f.cafe ? 'cafe' : f.guest ? 'guest' : 'office', f.swivel); },
    divider(f) {
      const a = at(f);
      const along = f.w > f.d;
      const L = along ? f.w : f.d;
      a.put(along ? box(T, L, f.h - 0.75, 0.05) : box(T, 0.05, f.h - 0.75, L), M.partition, 0, 0.75 + (f.h - 0.75) / 2, 0);
      a.put(along ? box(T, L, 0.025, 0.07) : box(T, 0.07, 0.025, L), M.alu, 0, f.h, 0);
    },
    reception(f) {
      const a = at(f);
      a.put(box(T, f.w, 1.08, 0.08), M.walnut, 0, 0.54, f.d / 2 - 0.04); // the front panel
      a.put(box(T, f.w + 0.06, 0.04, 0.3), M.marble, 0, 1.1, f.d / 2 - 0.12);
      a.put(box(T, f.w, 0.03, f.d - 0.1), M.white, 0, 0.74, -0.05);
      for (const sx of [-1, 1]) a.put(box(T, 0.06, 1.08, f.d), M.walnut, sx * (f.w / 2 - 0.03), 0.54, 0);
      monitor(a, -0.6, -0.15, PI, 0.5);
      monitor(a, 0.7, -0.15, PI, 0.5);
      const logo = mats.textured(lib.logo(), { transparent: true, emissive: '#ffffff', ei: 0.6, alphaTest: 0.1 });
      const plate = new T.Mesh(new T.PlaneGeometry(1.6, 0.4), logo);
      plate.applyMatrix4(a.P(0, 0.6, f.d / 2 + 0.002));
      root.add(plate);
    },
    logowall(f) {
      const a = at(f);
      a.put(box(T, f.w, f.h, f.d), M.walnut, 0, f.h / 2, 0);
      const logo = mats.textured(lib.logo(), { transparent: true, emissive: '#fff4d8', ei: 1.4, alphaTest: 0.1 });
      const plate = new T.Mesh(new T.PlaneGeometry(3.6, 0.9), logo);
      plate.applyMatrix4(a.P(0, 1.65, f.d / 2 + 0.004));
      root.add(plate);
      out.logo = logo;
      out.fixtures.push({ id: 'logo', pos: a.wp(0, 1.6, 0.8), mats: [{ mat: logo, on: 1.4 }], color: [1, 0.95, 0.85], power: 2.5, range: 4, night: true, logo: true });
    },
    dock(f) {
      // his charging dock: a low round pedestal with a glowing ring
      const a = at(f);
      a.put(lathe(T, [[0, 0], [0.24, 0], [0.25, 0.04], [0.2, 0.36], [0.17, 0.4], [0, 0.4]], 32), M.white, 0, 0, 0);
      const ring = mats.glow('#ffffff', '#ffc21a', { ei: 1.2 });
      const r = new T.Mesh(new T.TorusGeometry(0.165, 0.008, 8, 48), ring);
      r.rotation.x = PI / 2;
      r.position.set(f.x, 0.405, f.z);
      root.add(r);
      a.put(cyl(T, 0.16, 0.16, 0.01, 32), M.black, 0, 0.404, 0);
      out.dock = { mat: ring, pos: new T.Vector3(f.x, 0.6, f.z) };
    },
    kiosk(f) {
      const a = at(f);
      a.put(box(T, 0.42, 1.2, 0.3), M.white, 0, 0.6, 0);
      a.put(box(T, 0.5, 0.04, 0.4), M.alu, 0, 0.02, 0);
      a.put(box(T, 0.46, 0.62, 0.06), M.black, 0, 1.25, 0.06, -0.25, 0, 0);
      screen(a, 0.4, 0.54, 0, 1.26, 0.095, 0, -0.25);
      out.fixtures.push({ id: 'screens', screen: true, pos: a.wp(0, 1.3, 0.5), mats: [], color: [0.95, 0.82, 0.3], power: 0.6, range: 2.5 });
    },
    plant(f) { plantAt(at(f), f.h); },
    sofa(f) {
      const a = at(f);
      const mat = f.x < 16 ? M.yellow : M.grey;
      a.put(box(T, f.w, 0.22, f.d - 0.06), mat, 0, 0.3, 0.02);
      a.put(box(T, f.w, 0.42, 0.18), mat, 0, 0.55, -f.d / 2 + 0.09);
      for (const sx of [-1, 1]) a.put(box(T, 0.16, 0.36, f.d), mat, sx * (f.w / 2 - 0.08), 0.4, 0);
      const n = Math.max(2, Math.round(f.w / 0.8));
      for (let i = 0; i < n; i++) a.put(box(T, (f.w - 0.36) / n - 0.02, 0.12, f.d - 0.3), mat, -f.w / 2 + 0.18 + ((i + 0.5) * (f.w - 0.36)) / n, 0.47, 0.06);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) a.put(cyl(T, 0.02, 0.015, 0.2, 8), M.dark, sx * (f.w / 2 - 0.1), 0.1, sz * (f.d / 2 - 0.1));
    },
    armchair(f) {
      const a = at(f);
      a.put(box(T, f.w, 0.24, f.d - 0.1), M.grey, 0, 0.32, 0.03);
      a.put(box(T, f.w, 0.45, 0.16), M.grey, 0, 0.62, -f.d / 2 + 0.08);
      for (const sx of [-1, 1]) a.put(box(T, 0.14, 0.32, f.d), M.grey, sx * (f.w / 2 - 0.07), 0.44, 0);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) a.put(cyl(T, 0.02, 0.015, 0.2, 8), M.oak, sx * (f.w / 2 - 0.1), 0.1, sz * (f.d / 2 - 0.1));
    },
    coffeetable(f) {
      const a = at(f);
      a.put(box(T, f.w, 0.04, f.d), M.oak, 0, f.h - 0.02, 0);
      legs4(a, f.w, f.d, f.h - 0.04, M.dark, 0.018, 0.06);
      a.put(box(T, 0.3, 0.02, 0.22), M.paper, 0.1, f.h + 0.01, 0, 0, 0.4, 0);
    },
    table(f) {
      const a = at(f);
      a.put(box(T, f.w, 0.04, f.d), f.tall ? M.walnut : f.paper ? M.white : M.oak, 0, f.h - 0.02, 0);
      if (f.tall) {
        a.put(box(T, 0.08, f.h - 0.04, f.d * 0.5), M.dark, -f.w / 2 + 0.2, (f.h - 0.04) / 2, 0);
        a.put(box(T, 0.08, f.h - 0.04, f.d * 0.5), M.dark, f.w / 2 - 0.2, (f.h - 0.04) / 2, 0);
      } else legs4(a, f.w, f.d, f.h - 0.04, M.alu, 0.022, 0.06);
      if (f.paper) for (let i = 0; i < 4; i++) a.put(box(T, 0.21, 0.01 + i * 0.002, 0.3), M.paper, -0.3 + i * 0.12, f.h + 0.005 + i * 0.006, (rnd() - 0.5) * 0.15, 0, (rnd() - 0.5) * 0.4, 0);
    },
    stool(f) {
      const a = at(f);
      a.put(cyl(T, 0.18, 0.18, 0.05, 20), M.yellow, 0, f.h - 0.025, 0);
      a.put(cyl(T, 0.022, 0.022, f.h - 0.05, 10), M.steel, 0, (f.h - 0.05) / 2, 0);
      a.put(cyl(T, 0.2, 0.22, 0.03, 20), M.steel, 0, 0.015, 0);
    },
    printer(f) {
      const a = at(f);
      a.put(box(T, f.w, 0.55, f.d), M.plastic, 0, 0.62, 0);
      a.put(box(T, f.w - 0.04, 0.34, f.d - 0.04), M.darkPlastic, 0, 0.17, 0);
      a.put(box(T, f.w * 0.6, 0.06, 0.25), M.plastic, 0, 0.93, f.d / 2 - 0.05);
      a.put(box(T, 0.21, 0.02, 0.28), M.paper, 0, 0.97, f.d / 2 - 0.08);
    },
    filecab(f) {
      const a = at(f);
      a.put(box(T, f.w, f.h, f.d), M.dark, 0, f.h / 2, 0);
      for (let i = 0; i < 3; i++) for (let k = 0; k < 2; k++) a.put(box(T, 0.12, 0.02, 0.02), M.steel, -f.w / 4 + k * (f.w / 2), 0.25 + i * 0.4, f.d / 2 + 0.01);
    },
    cooler(f) {
      const a = at(f);
      a.put(box(T, 0.32, 1.0, 0.32), M.white, 0, 0.5, 0);
      a.put(lathe(T, [[0, 0], [0.13, 0], [0.14, 0.04], [0.14, 0.3], [0.05, 0.36], [0.03, 0.4], [0, 0.4]], 20), mats.plain('#a8c8e0', { transparent: true, opacity: 0.55, rough: 0.05 }), 0, 1.0, 0);
      a.put(box(T, 0.05, 0.04, 0.04), M.blue, -0.06, 0.8, 0.17);
      a.put(box(T, 0.05, 0.04, 0.04), M.red, 0.06, 0.8, 0.17);
    },
    bench(f) {
      const a = at(f);
      a.put(box(T, f.w, 0.05, f.d), M.oak, 0, f.h - 0.025, 0);
      a.put(box(T, 0.06, f.h - 0.05, f.d - 0.05), M.dark, -f.w / 2 + 0.1, (f.h - 0.05) / 2, 0);
      a.put(box(T, 0.06, f.h - 0.05, f.d - 0.05), M.dark, f.w / 2 - 0.1, (f.h - 0.05) / 2, 0);
    },
    conftable(f) {
      const a = at(f);
      a.put(box(T, f.w, 0.04, f.d), M.walnut, 0, 0.73, 0);
      a.put(box(T, 0.5, 0.71, 0.5), M.dark, 0, 0.355, -f.d / 4);
      a.put(box(T, 0.5, 0.71, 0.5), M.dark, 0, 0.355, f.d / 4);
      speakerAt(f.x, 0.75, f.z);
      for (let i = 0; i < 3; i++) a.put(box(T, 0.21, 0.004, 0.3), M.paper, (rnd() - 0.5) * 0.6, 0.752, (rnd() - 0.5) * 2.5, 0, rnd(), 0);
    },
    credenza(f) {
      const a = at(f);
      a.put(box(T, f.w, f.h, f.d), M.walnut, 0, f.h / 2, 0);
      for (let i = 0; i < 3; i++) a.put(box(T, f.w / 3 - 0.02, f.h - 0.1, 0.01), M.oak, -f.w / 3 + i * (f.w / 3), f.h / 2, f.d / 2 + 0.005);
    },
    whiteboard(f) {
      const a = at(f);
      if (f.wall) return; // the lab's whiteboard is in DECOR-style below
      a.put(box(T, f.w, 1.0, 0.03), M.white, 0, 1.25, 0);
      for (const sx of [-1, 1]) a.put(box(T, 0.04, f.h, 0.04), M.alu, sx * (f.w / 2 + 0.02), f.h / 2, 0);
      for (const sx of [-1, 1]) a.put(box(T, 0.04, 0.04, 0.6), M.alu, sx * (f.w / 2 + 0.02), 0.02, 0);
      const wb = new T.Mesh(new T.PlaneGeometry(f.w - 0.04, 0.96), mats.textured(lib.whiteboard('plan'), { rough: 0.25 }));
      wb.applyMatrix4(a.P(0, 1.25, 0.017));
      root.add(wb);
    },
    execdesk(f) {
      const a = at(f);
      a.put(box(T, f.w, 0.05, f.d), M.walnut, 0, f.h - 0.025, 0);
      a.put(box(T, 0.5, f.h - 0.05, f.d - 0.06), M.walnut, -f.w / 2 + 0.27, (f.h - 0.05) / 2, 0);
      a.put(box(T, 0.5, f.h - 0.05, f.d - 0.06), M.walnut, f.w / 2 - 0.27, (f.h - 0.05) / 2, 0);
      a.put(box(T, f.w - 1.0, 0.4, 0.03), M.walnut, 0, f.h - 0.25, -f.d / 2 + 0.05);
      monitor(a, 0.2, -0.2, 0, 0.66);
      a.put(box(T, 0.44, 0.015, 0.14), M.keys, 0.2, f.h + 0.008, 0.12);
      a.put(box(T, 0.6, 0.45, 0.004), M.leather, -0.55, f.h + 0.002, 0.1);
    },
    execchair(f) {
      const a = at(f);
      for (let i = 0; i < 5; i++) {
        const ang = (i / 5) * PI * 2;
        a.put(box(T, 0.05, 0.03, 0.32), M.steel, Math.sin(ang) * 0.16, 0.08, Math.cos(ang) * 0.16, 0, ang, 0);
      }
      a.put(cyl(T, 0.03, 0.035, 0.34, 10), M.steel, 0, 0.27, 0);
      a.put(box(T, 0.58, 0.12, 0.56), M.leather, 0, 0.5, 0);
      a.put(box(T, 0.56, 0.75, 0.12), M.leather, 0, 0.95, -0.27, -0.1, 0, 0);
    },
    bookshelf(f) {
      const a = at(f);
      a.put(box(T, f.w, f.h, 0.03), M.walnut, 0, f.h / 2, -f.d / 2 + 0.015);
      for (const sx of [-1, 1]) a.put(box(T, 0.03, f.h, f.d), M.walnut, sx * (f.w / 2 - 0.015), f.h / 2, 0);
      for (let i = 0; i < 5; i++) {
        const y = 0.04 + i * (f.h / 5);
        a.put(box(T, f.w - 0.06, 0.03, f.d - 0.02), M.walnut, 0, y, 0);
        let x = -f.w / 2 + 0.06;
        while (x < f.w / 2 - 0.12) {
          const bw = 0.025 + rnd() * 0.04; const bh = 0.2 + rnd() * 0.12;
          if (rnd() < 0.85) a.put(box(T, bw, bh, f.d - 0.08), mats.plain(['#5a2020', '#20304a', '#2a4a2a', '#c8b890', '#3a3a3a', '#7a5a20'][Math.floor(rnd() * 6)], { rough: 0.7 }), x + bw / 2, y + 0.015 + bh / 2, 0);
          x += bw + 0.004;
        }
      }
    },
    wardrobe(f) {
      const a = at(f);
      a.put(box(T, f.w, f.h, f.d), M.walnut, 0, f.h / 2, 0);
      a.put(box(T, 0.004, f.h - 0.1, 0.01), M.black, 0, f.h / 2, f.d / 2 + 0.003);
      for (const sx of [-1, 1]) a.put(box(T, 0.02, 0.25, 0.03), M.steel, sx * 0.06, 1.1, f.d / 2 + 0.02);
    },
    rug(f) {
      const a = at(f);
      a.put(box(T, f.w, 0.012, f.d), mats.get('carpetDark', { ns: 0.6 }), 0, 0.006, 0);
    },
    counter(f) {
      const a = at(f);
      a.put(box(T, f.w, 0.86, f.d - 0.04), M.white, 0, 0.43, -0.02);
      a.put(box(T, f.w + 0.02, 0.04, f.d), M.marble, 0, 0.9, 0);
      for (let i = 0; i < 6; i++) a.put(box(T, 0.012, 0.8, 0.01), M.black, -f.w / 2 + 0.6 + i * 0.6, 0.45, f.d / 2 - 0.035);
      // the sink, the coffee machine, the microwave
      a.put(box(T, 0.5, 0.02, 0.4), M.steel, -f.w / 2 + 1.0, 0.905, 0);
      a.put(cyl(T, 0.012, 0.012, 0.3, 8), M.steel, -f.w / 2 + 1.0, 1.05, -0.2);
      a.put(box(T, 0.3, 0.42, 0.36), M.black, 0.4, 1.13, -0.08);
      a.put(box(T, 0.5, 0.3, 0.38), M.plastic, 1.3, 1.07, -0.06);
      a.put(box(T, 0.36, 0.24, 0.01), M.glassDark, 1.24, 1.07, 0.135);
    },
    uppercab(f) {
      const a = at(f);
      a.put(box(T, f.w, f.h, f.d), M.white, 0, f.h / 2, 0);
      for (let i = 0; i < 6; i++) a.put(box(T, 0.012, f.h - 0.06, 0.01), M.black, -f.w / 2 + 0.7 * (i + 0.5), f.h / 2, f.d / 2 + 0.006);
    },
    fridge(f) {
      const a = at(f);
      a.put(box(T, f.w, f.h, f.d), M.steel, 0, f.h / 2, 0);
      a.put(box(T, f.w - 0.02, 0.006, 0.01), M.black, 0, 1.2, f.d / 2 + 0.003);
      a.put(box(T, 0.03, 0.5, 0.04), M.dark, f.w / 2 - 0.08, 1.45, f.d / 2 + 0.03);
      a.put(box(T, 0.03, 0.4, 0.04), M.dark, f.w / 2 - 0.08, 0.85, f.d / 2 + 0.03);
      const n = new T.Mesh(new T.PlaneGeometry(0.15, 0.2), M.note);
      n.applyMatrix4(a.P(-0.1, 1.5, f.d / 2 + 0.004, 0, 0, 0.1));
      root.add(n);
    },
    vending(f) {
      const a = at(f);
      a.put(box(T, f.w, f.h, f.d), M.dark, 0, f.h / 2, 0);
      const front = mats.textured(lib.vending(f.kind), { emissive: '#ffffff', ei: 0.9, rough: 0.2 });
      const p = new T.Mesh(new T.PlaneGeometry(f.w - 0.08, f.h - 0.2), front);
      p.applyMatrix4(a.P(0, f.h / 2 + 0.03, f.d / 2 + 0.004));
      root.add(p);
      out.vend.push(front);
      out.fixtures.push({ id: 'vending', vend: true, pos: a.wp(0, 1.0, 0.7), mats: [{ mat: front, on: 0.9 }], color: [0.85, 0.92, 1], power: 3.5, range: 4.5 });
    },
    labbench(f) {
      const a = at(f);
      a.put(box(T, f.w, 0.05, f.d), mats.plain('#2c2e33', { rough: 0.3 }), 0, f.h - 0.025, 0);
      for (let i = 0; i < 4; i++) a.put(box(T, 0.06, f.h - 0.05, f.d - 0.1), M.white, -f.w / 2 + 0.2 + (i * (f.w - 0.4)) / 3, (f.h - 0.05) / 2, 0);
      // instruments, a scope, cables, a soldering station
      for (let i = 0; i < 4; i++) {
        const x = -f.w / 2 + 0.6 + i * 1.4;
        a.put(box(T, 0.36, 0.22, 0.3), i % 2 ? M.plastic : M.darkPlastic, x, f.h + 0.11, -0.15);
        a.put(box(T, 0.18, 0.12, 0.01), M.glassDark, x - 0.05, f.h + 0.13, 0.005);
      }
      monitor(a, 1.8, -0.2, 0, 0.5);
      a.put(lathe(T, [[0, 0], [0.12, 0], [0.12, 0.01], [0.02, 0.02], [0.02, 0.3], [0, 0.3]], 12), M.dark, -1.8, f.h, 0.1);
    },
    chamber(f) {
      // the glass case with his first body in it
      const a = at(f);
      a.put(box(T, f.w, 0.15, f.d), M.dark, 0, 0.075, 0);
      a.put(box(T, f.w, 0.12, f.d), M.dark, 0, f.h - 0.06, 0);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) a.put(box(T, 0.05, f.h, 0.05), M.alu, sx * (f.w / 2 - 0.025), f.h / 2, sz * (f.d / 2 - 0.025));
      const glass = out.glassMat;
      for (const [x, z, ry] of [[0, f.d / 2 - 0.02, 0], [0, -f.d / 2 + 0.02, 0], [f.w / 2 - 0.02, 0, PI / 2], [-f.w / 2 + 0.02, 0, PI / 2]]) {
        const g = new T.Mesh(new T.PlaneGeometry(f.w - 0.06, f.h - 0.3), glass);
        g.applyMatrix4(a.P(x, f.h / 2, z, 0, ry, 0));
        g.renderOrder = 3;
        root.add(g);
      }
      a.put(cyl(T, 0.18, 0.22, 0.95, 24), M.white, 0, 0.62, 0);
      const plaque = new T.Mesh(new T.PlaneGeometry(0.5, 0.14), mats.textured(lib.sign('UNIT 1 · DO NOT WAKE'), { rough: 0.5 }));
      plaque.applyMatrix4(a.P(0, 0.45, f.d / 2 + 0.003));
      root.add(plaque);
    },
    shelf(f) {
      const a = at(f);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) a.put(box(T, 0.03, f.h, 0.03), M.steel, sx * (f.w / 2 - 0.015), f.h / 2, sz * (f.d / 2 - 0.015));
      for (let i = 0; i < 4; i++) {
        const y = 0.1 + i * ((f.h - 0.15) / 3);
        a.put(box(T, f.w, 0.02, f.d), M.steel, 0, y, 0);
        let x = -f.w / 2 + 0.08;
        while (x < f.w / 2 - 0.2) {
          const bw = 0.15 + rnd() * 0.25; const bh = 0.1 + rnd() * 0.22;
          if (rnd() < 0.8) a.put(box(T, bw, bh, f.d - 0.08), f.kind === 'supplies' ? (rnd() < 0.5 ? M.card : M.plastic) : rnd() < 0.5 ? M.card : M.darkPlastic, x + bw / 2, y + 0.01 + bh / 2, 0);
          x += bw + 0.03;
        }
      }
    },
    rig(f) {
      // the receiver: a console, coils, a dish of antennas, cables; the shutdown panel is the lab core
      const a = at(f);
      a.put(box(T, f.w, 0.9, f.d), M.dark, 0, 0.45, 0);
      a.put(box(T, f.w, 0.3, 0.45), M.dark, 0, 1.05, -0.15, -0.5, 0, 0);
      screen(a, 0.5, 0.26, -0.4, 1.08, 0.08, 0, -0.5);
      screen(a, 0.5, 0.26, 0.35, 1.08, 0.08, 0, -0.5);
      for (let i = 0; i < 3; i++) {
        const x = -0.55 + i * 0.55;
        a.put(cyl(T, 0.09, 0.09, 0.5, 18), mats.plain('#b06a2a', { metal: 0.9, rough: 0.35 }), x, 1.45, -0.3);
        a.put(cyl(T, 0.02, 0.02, 0.6, 8), M.steel, x, 1.9, -0.3);
      }
      a.put(lathe(T, [[0, 0], [0.5, 0.18], [0.52, 0.2], [0, 0.03]], 32), M.steel, 0, 2.1, -0.3, -0.6, 0, 0);
      out.fixtures.push({ id: 'screens', screen: true, pos: a.wp(0, 1.2, 0.5), mats: [], color: [0.95, 0.82, 0.3], power: 0.6, range: 2.5 });
    },
    copier(f) {
      const a = at(f);
      a.put(box(T, f.w, 0.85, f.d), M.plastic, 0, 0.425, 0);
      a.put(box(T, f.w, 0.22, f.d - 0.1), M.plastic, 0, 0.98, -0.05);
      a.put(box(T, 0.3, 0.12, 0.01), M.glassDark, 0.3, 0.95, f.d / 2 - 0.04);
      for (let i = 0; i < 3; i++) a.put(box(T, f.w - 0.06, 0.004, 0.01), M.darkPlastic, 0, 0.2 + i * 0.22, f.d / 2 + 0.003);
    },
    shredder(f) {
      const a = at(f);
      a.put(box(T, f.w, f.h, f.d), M.darkPlastic, 0, f.h / 2, 0);
      a.put(box(T, f.w - 0.04, 0.01, 0.03), M.black, 0, f.h + 0.004, 0);
    },
    cabinet(f) {
      const a = at(f);
      a.put(box(T, f.w, f.h, f.d), M.dark, 0, f.h / 2, 0);
      for (const sx of [-1, 1]) {
        a.put(box(T, f.w / 2 - 0.02, f.h - 0.06, 0.01), M.dark, sx * (f.w / 4), f.h / 2, f.d / 2 + 0.006);
        for (let i = 0; i < 12; i++) a.put(box(T, f.w / 2 - 0.12, 0.015, 0.012), M.black, sx * (f.w / 4), 0.7 + i * 0.07, f.d / 2 + 0.012); // the slats you can see out of
      }
    },
    rack(f) {
      const a = at(f);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) a.put(box(T, 0.04, f.h, 0.04), mats.plain('#2a4a8a', { rough: 0.5, metal: 0.4 }), sx * (f.w / 2 - 0.02), f.h / 2, sz * (f.d / 2 - 0.02));
      for (let i = 0; i < 4; i++) {
        const y = 0.12 + i * 0.6;
        a.put(box(T, f.w, 0.03, f.d), mats.plain('#d0601a', { rough: 0.5, metal: 0.4 }), 0, y, 0);
        let x = -f.w / 2 + 0.1;
        while (x < f.w / 2 - 0.3) {
          const bw = 0.3 + rnd() * 0.3; const bh = 0.2 + rnd() * 0.3;
          a.put(box(T, bw, bh, f.d - 0.06), f.kind === 'junk' && rnd() < 0.4 ? M.darkPlastic : M.card, x + bw / 2, y + 0.015 + bh / 2, (rnd() - 0.5) * 0.04);
          x += bw + 0.05;
        }
      }
    },
    locker(f) {
      const a = at(f);
      a.put(box(T, f.w, f.h, f.d), mats.plain('#4a5a6a', { rough: 0.45, metal: 0.5 }), 0, f.h / 2, 0);
      for (const sx of [-1, 1]) for (let i = 0; i < 6; i++) a.put(box(T, f.w / 2 - 0.14, 0.012, 0.01), M.black, sx * (f.w / 4), 1.5 + i * 0.05, f.d / 2 + 0.005);
      a.put(box(T, 0.004, f.h - 0.04, 0.01), M.black, 0, f.h / 2, f.d / 2 + 0.004);
    },
    crate(f) {
      const a = at(f);
      a.put(box(T, f.w, f.h, f.d), mats.get('oakLaminate', { rough: 0.8, color: '#b89a6a' }), 0, f.h / 2, 0);
      const l = new T.Mesh(new T.PlaneGeometry(0.5, 0.25), mats.textured(lib.crateLabel(), { rough: 0.8 }));
      l.applyMatrix4(a.P(0, f.h / 2, f.d / 2 + 0.003));
      root.add(l);
    },
    serverrack(f) {
      const a = at(f);
      a.put(box(T, f.w, f.h, f.d), M.black, 0, f.h / 2, 0);
      const leds = ledMaterial(T, f.n * 13.7, [8, 44]);
      const front = new T.Mesh(new T.PlaneGeometry(f.w - 0.08, f.h - 0.2), leds);
      front.applyMatrix4(a.P(0, f.h / 2, f.d / 2 + 0.004));
      root.add(front);
      out.leds.push({ mat: leds, core: f.n === 2 ? 'server' : null, pos: a.wp(0, 1.2, 0.6) });
      a.put(box(T, f.w, f.h, 0.01), M.perf, 0, f.h / 2, -f.d / 2 - 0.004);
    },
    netrack(f) {
      const a = at(f);
      a.put(box(T, f.w, f.h, f.d), M.black, 0, f.h / 2, 0);
      const leds = ledMaterial(T, 99, [10, 30]);
      const front = new T.Mesh(new T.PlaneGeometry(f.w - 0.08, f.h - 0.4), leds);
      front.applyMatrix4(a.P(0, f.h / 2, f.d / 2 + 0.004));
      root.add(front);
      out.leds.push({ mat: leds, core: 'comms', pos: a.wp(0, 1.2, 0.6) });
      // cables spilling from the top
      for (let i = 0; i < 8; i++) a.put(cyl(T, 0.008, 0.008, 0.6, 6), mats.plain(['#2a7ad0', '#d0d0d0', '#e8b80c'][i % 3], { rough: 0.5 }), -0.2 + i * 0.05, f.h + 0.2, -0.2, 0.3, 0, 0.4);
    },
    mopsink(f) {
      const a = at(f);
      a.put(box(T, f.w, f.h, f.d), M.white, 0, f.h / 2, 0);
      a.put(cyl(T, 0.15, 0.15, 0.2, 16), mats.plain('#e8b80c', { rough: 0.5 }), 0.4, 0.1, 0.45);
    },
    cart(f) {
      const a = at(f);
      a.put(box(T, f.w, 0.5, f.d), mats.plain('#e8b80c', { rough: 0.55 }), 0, 0.4, 0);
      for (const sz of [-1, 1]) for (const sx of [-1, 1]) a.put(sphere(T, 0.04, 8, 6), M.rubber, sx * (f.w / 2 - 0.05), 0.04, sz * (f.d / 2 - 0.08));
      a.put(cyl(T, 0.015, 0.015, 1.2, 8), M.alu, 0.1, 0.9, -0.2, 0.15, 0, 0);
    },
    vanity(f) {
      const a = at(f);
      a.put(box(T, f.w, 0.05, f.d), M.marble, 0, f.h - 0.025, 0);
      a.put(box(T, f.w, f.h - 0.1, 0.03), M.white, 0, (f.h - 0.1) / 2, -f.d / 2 + 0.015);
      for (const sx of [-1, 1]) {
        a.put(lathe(T, [[0, 0], [0.2, 0], [0.22, 0.02], [0.2, 0.06], [0, 0.04]], 20), M.porcelain, sx * 0.4, f.h - 0.07, 0.04);
        a.put(cyl(T, 0.012, 0.012, 0.2, 8), M.steel, sx * 0.4, f.h + 0.1, -0.18);
      }
    },
    stalls(f) {
      const a = at(f);
      const n = 3;
      const sw = f.w / n;
      for (let i = 0; i <= n; i++) a.put(box(T, 0.03, f.h - 0.15, f.d), mats.plain('#5a6a7a', { rough: 0.4, metal: 0.3 }), -f.w / 2 + i * sw, 0.15 + (f.h - 0.15) / 2, 0);
      for (let i = 0; i < n; i++) {
        a.put(box(T, sw - 0.04, f.h - 0.15, 0.03), mats.plain('#5a6a7a', { rough: 0.4, metal: 0.3 }), -f.w / 2 + (i + 0.5) * sw, 0.15 + (f.h - 0.15) / 2, f.d / 2);
        a.put(lathe(T, [[0, 0], [0.18, 0], [0.2, 0.4], [0.22, 0.42], [0, 0.42]], 18), M.porcelain, -f.w / 2 + (i + 0.5) * sw, 0, -f.d / 2 + 0.35);
      }
    },
  };
  function speakerAt(x, y, z) { speaker(x, y, z); }

  for (const f of O.FURNITURE) {
    const fn = build[f.t];
    if (fn) fn(f);
  }
  for (const s of O.SPEAKERS) speaker(s.x, s.y, s.z);

  // ------------------------------------------------------------------ decor
  for (const d of O.DECOR) {
    const ry = ((d.r || 0) * PI) / 2;
    const P = (dz = 0, w = 0, h = 0) => m4(T, d.x + Math.sin(ry) * dz, d.y, d.z + Math.cos(ry) * dz, 0, ry, 0);
    if (d.t === 'tv') {
      add(box(T, d.w + 0.04, d.h + 0.04, 0.05), M.black, P(0.02));
      add(new T.PlaneGeometry(d.w, d.h), screenMat, P(0.047));
      out.fixtures.push({ id: 'screens', screen: true, pos: new T.Vector3(d.x + Math.sin(ry) * 0.6, d.y, d.z + Math.cos(ry) * 0.6), mats: [], color: [0.95, 0.82, 0.3], power: 1.4, range: 4 });
    } else if (d.t === 'whiteboard') {
      add(box(T, d.w + 0.04, d.h + 0.04, 0.02), M.alu, P(0.01));
      const wb = new T.Mesh(new T.PlaneGeometry(d.w, d.h), mats.textured(lib.whiteboard(d.text), { rough: 0.25 }));
      wb.applyMatrix4(P(0.022));
      root.add(wb);
    } else if (d.t === 'poster') {
      const p = new T.Mesh(new T.PlaneGeometry(d.w, d.h), mats.textured(lib.poster(d.art), { rough: 0.6 }));
      p.applyMatrix4(P(0.004));
      root.add(p);
    } else if (d.t === 'clock') {
      const face = new T.Mesh(new T.CircleGeometry(0.16, 32), mats.textured(lib.clockFace(), { rough: 0.4 }));
      face.applyMatrix4(P(0.025));
      root.add(face);
      add(cyl(T, 0.17, 0.17, 0.04, 32), M.black, m4(T, d.x + Math.sin(ry) * 0.01, d.y, d.z + Math.cos(ry) * 0.01, PI / 2, ry, 0));
      const hands = [];
      for (const [len, wdt, dz] of [[0.09, 0.012, 0.03], [0.13, 0.008, 0.033]]) {
        const holder = new T.Group();
        holder.applyMatrix4(P(dz));
        const pivot = new T.Group(); // the client turns this (rotation.z)
        holder.add(pivot);
        const hand = new T.Mesh(new T.PlaneGeometry(wdt, len), M.black);
        hand.position.y = len / 2 - 0.015;
        pivot.add(hand);
        root.add(holder);
        hands.push(pivot);
      }
      out.clocks.push({ hour: hands[0], minute: hands[1], pos: new T.Vector3(d.x, d.y, d.z) });
    } else if (d.t === 'sign') {
      const mat = mats.textured(lib.sign(d.text, d.exit), { rough: 0.5, emissive: d.exit ? '#ffffff' : null, ei: d.exit ? 1.6 : 0 });
      const s = new T.Mesh(new T.PlaneGeometry(d.exit ? 0.42 : 0.5, d.exit ? 0.16 : 0.19), mat);
      s.applyMatrix4(P(0.006));
      root.add(s);
      if (d.exit) {
        out.exitSigns.push(mat);
        out.fixtures.push({ id: 'exit', pos: new T.Vector3(d.x + Math.sin(ry) * 0.4, d.y - 0.2, d.z + Math.cos(ry) * 0.4), mats: [{ mat, on: 1.6 }], color: [0.3, 1, 0.45], power: 0.8, range: 3, emergency: true });
      }
    } else if (d.t === 'extinguisher') {
      add(cyl(T, 0.07, 0.07, 0.45, 16), M.red, m4(T, d.x + Math.sin(ry) * 0.1, d.y, d.z + Math.cos(ry) * 0.1));
      add(cyl(T, 0.02, 0.03, 0.08, 8), M.black, m4(T, d.x + Math.sin(ry) * 0.1, d.y + 0.27, d.z + Math.cos(ry) * 0.1));
    } else if (d.t === 'mirror') {
      add(box(T, d.w, d.h, 0.01), M.mirror, P(0.006));
    }
  }

  // ------------------------------------------------- his cores: shutdown panels
  // Yellow-and-black plates bolted onto the machines he lives in, each with a red handle and a status light.
  for (const c of O.CORES) {
    const ry = Math.atan2(c.nx, c.nz);
    const g = new T.Group();
    g.position.set(c.x, c.y, c.z);
    g.rotation.y = ry;
    const plate = new T.Mesh(box(T, 0.34, 0.42, 0.025), M.stripe);
    plate.position.z = 0.012;
    g.add(plate);
    const inner = new T.Mesh(box(T, 0.24, 0.3, 0.03), M.dark);
    inner.position.z = 0.02;
    g.add(inner);
    const lever = new T.Group();
    lever.position.set(0, 0.0, 0.04);
    const handle = new T.Mesh(box(T, 0.05, 0.18, 0.05), M.red);
    handle.position.y = 0.06;
    lever.add(handle);
    const knob = new T.Mesh(sphere(T, 0.035, 12, 10), M.red);
    knob.position.y = 0.16;
    lever.add(knob);
    g.add(lever);
    const led = mats.glow('#0a2a0a', '#20ff50', { ei: 3 });
    const l = new T.Mesh(sphere(T, 0.014, 10, 8), led);
    l.position.set(0.09, 0.15, 0.04);
    g.add(l);
    const label = new T.Mesh(new T.PlaneGeometry(0.22, 0.06), mats.textured(lib.sign('SHUTDOWN'), { rough: 0.5 }));
    label.position.set(0, -0.12, 0.037);
    g.add(label);
    g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.userData = { kind: 'core', id: c.id }; out.interact.push(o); } });
    root.add(g);
    out.cores.set(c.id, { group: g, lever, led, pos: new T.Vector3(c.x + c.nx * 0.1, c.y, c.z + c.nz * 0.1) });
  }

  // ---------------------------------------------------------- the wall of names
  const vw = O.VICTIM_WALL;
  const wall = lib.victimWall(O.VICTIMS);
  const wallMat = new T.MeshStandardMaterial({ map: wall.tex, roughness: 0.75 });
  const plane = new T.Mesh(new T.PlaneGeometry(vw.x1 - vw.x0, vw.y1 - vw.y0), wallMat);
  plane.position.set((vw.x0 + vw.x1) / 2, (vw.y0 + vw.y1) / 2, vw.z);
  plane.receiveShadow = true;
  root.add(plane);
  out.victimWall = { draw: wall.draw, mat: wallMat };
  // the lab whiteboard on the east wall
  const lwb = O.FURNITURE.find((f) => f.t === 'whiteboard' && f.wall);
  if (lwb) {
    const wb = new T.Mesh(new T.PlaneGeometry(lwb.w, lwb.h), mats.textured(lib.whiteboard('lab'), { rough: 0.25 }));
    wb.position.set(lwb.x - 0.01, (lwb.y || 0.9) + lwb.h / 2, lwb.z);
    wb.rotation.y = -PI / 2;
    root.add(wb);
  }
}
