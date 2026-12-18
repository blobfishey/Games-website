export const SKINS = {
  carbine: { id: 'candy', name: 'Candy Cane', icon: '🍬', gunName: 'Laser Carbine', desc: 'Red and white stripes, a red and green laser, and a festive sparkle where your shots land.' },
  rpg: { id: 'present', name: 'Wrapped Present', icon: '🎁', gunName: 'Rocket Launcher', desc: 'Wrapping paper, a ribbon and a bow. Your rockets leave a sparkly trail and go off in confetti.' },
  flamer: { id: 'frost', name: 'Frostbite', icon: '❄️', gunName: 'Flamethrower', desc: 'Snow and ice, blue-white flames and flecks of snow.' },
};
export const SKIN_GUNS = Object.keys(SKINS);
export const WEARS = {
  antlers: { name: 'Reindeer antlers', icon: '🦌', role: 'Verity', desc: 'Antlers with jingle bells and a glowing red nose, on whichever Verity you play. Looks only.' },
  elf: { name: 'Elf outfit', icon: '🧝', role: 'Hider', desc: 'A green and red suit, a pointed hat with a bell and pointed shoes, while you hide. Its hat goes on instead of the Christmas hat. Looks only.' },
  crown: { name: 'Cuck Crown', icon: '👑', role: 'Hider', desc: 'A golden crown set with red and green gems, with a tiny cuckoo bird perched on top. Only the best Cuckillion player gets one. Looks only.' },
  flagshirt: { name: 'Israel flag shirt', icon: '🇮🇱', role: 'Hider', desc: 'A white shirt with the flag of Israel on the front. From a Developer\'s gift. Looks only.' },
  magacap: { name: 'MAGA cap', icon: '🧢', role: 'Hider', desc: 'A red cap with MAKE AMERICA GREAT AGAIN on the front. From a Developer\'s gift. Looks only.' },
};

// ---------------------------------------------------------------- textures (painted once per THREE)
const cache = new WeakMap();
function texture(T, kind) {
  let c = cache.get(T);
  if (!c) { c = {}; cache.set(T, c); }
  if (c[kind]) return c[kind];
  const cv = document.createElement('canvas'); cv.width = cv.height = 256;
  const g = cv.getContext('2d');
  let s = { candy: 3, paper: 5, frost: 9 }[kind] || 1;
  const r = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  if (kind === 'candy') {
    // (stripes across u: one fat red, a thin green beside it, white between)
    g.fillStyle = '#f7f1ee'; g.fillRect(0, 0, 256, 256);
    g.fillStyle = '#c4081f';
    g.fillRect(0, 0, 56, 256); g.fillRect(128, 0, 56, 256);
    g.fillStyle = '#1b8a46';
    g.fillRect(70, 0, 12, 256); g.fillRect(198, 0, 12, 256);
  } else if (kind === 'paper') {
    // (wrapping paper: deep red, white snowflakes and dots)
    g.fillStyle = '#b4101f'; g.fillRect(0, 0, 256, 256);
    g.strokeStyle = '#fff'; g.fillStyle = '#fff'; g.lineWidth = 4; g.lineCap = 'round';
    for (const [x, y] of [[40, 44], [168, 44], [104, 108], [232, 108], [40, 172], [168, 172], [104, 236], [232, 236]]) {
      for (let k = 0; k < 6; k++) { const a = (k / 6) * Math.PI * 2; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * 17, y + Math.sin(a) * 17); g.stroke(); }
    }
    g.fillStyle = '#ffd36b';
    for (const [x, y] of [[104, 44], [232, 44], [40, 108], [168, 108], [104, 172], [232, 172], [40, 236], [168, 236]]) { g.beginPath(); g.arc(x, y, 7, 0, Math.PI * 2); g.fill(); }
  } else {
    // (frost: pale ice with fern-like crystals and a dusting of snow)
    g.fillStyle = '#5fa6d6'; g.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 30; i++) {
      const x = r() * 256; const y = r() * 256; const rad = 14 + r() * 34;
      const gr = g.createRadialGradient(x, y, 0, x, y, rad); gr.addColorStop(0, 'rgba(235,248,255,0.65)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr; g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
    }
    g.strokeStyle = 'rgba(255,255,255,0.95)'; g.lineCap = 'round';
    for (let i = 0; i < 22; i++) {
      const x = r() * 256; const y = r() * 256; const len = 14 + r() * 26; const turn = r() * Math.PI;
      for (let k = 0; k < 6; k++) {
        const a = turn + (k / 6) * Math.PI * 2; g.lineWidth = 2.2;
        g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len); g.stroke();
        for (const at of [0.4, 0.68]) {
          const bx = x + Math.cos(a) * len * at; const by = y + Math.sin(a) * len * at; g.lineWidth = 1.2;
          for (const side of [-0.9, 0.9]) { g.beginPath(); g.moveTo(bx, by); g.lineTo(bx + Math.cos(a + side) * len * 0.22, by + Math.sin(a + side) * len * 0.22); g.stroke(); }
        }
      }
    }
    g.fillStyle = '#fff';
    for (let i = 0; i < 700; i++) g.fillRect(r() * 256, r() * 256, 1.5, 1.5);
  }
  const t = new T.CanvasTexture(cv); t.colorSpace = T.SRGBColorSpace; t.wrapS = t.wrapT = T.RepeatWrapping; t.anisotropy = 4;
  return (c[kind] = t);
}

/**
 * Which paint goes on each of a gun's body materials: { map } (a texture, laid by u = k·(a·z + b·y + c·x), v likewise)
 * or { color }.
 */
const PAINT = {
  carbine: {
    uv: { u: [9, 9, 4], v: [0, 6, 0] },
    metal: { map: 'candy' }, tan: { map: 'candy' }, wood: { map: 'candy' }, poly: { color: 0x14703a }, scope: { color: 0xa10d20 }, steel: { color: 0xe2b64a, metalness: 0.55 },
  },
  rpg: {
    uv: { u: [6.5, 0, 0], v: [0, 6.5, 4.5] },
    tan: { map: 'paper' }, wood: { map: 'paper' }, metal: { color: 0xd9a830, metalness: 0.45 }, poly: { color: 0x17713c }, scope: { color: 0x17713c }, steel: { color: 0xffd36b, metalness: 0.55 },
  },
  flamer: {
    uv: { u: [5, 0, 0], v: [0, 5, 3.5] },
    metal: { map: 'frost' }, tan: { map: 'frost' }, wood: { map: 'frost' }, poly: { color: 0x1f567f }, scope: { map: 'frost' }, steel: { color: 0xd4eeff, metalness: 0.5, roughness: 0.18 },
  },
};

/** The small extras on a skinned gun (once): the launcher's ribbon and bow, the flamethrower's icicles and snow. */
function trim(gun, make) {
  const T = gun.K.T; const PI = Math.PI;
  const add = (geo, m, x, y, z, parent = gun.group) => { const o = new T.Mesh(geo, m); o.position.set(x, y, z); o.castShadow = true; o.userData.skinTrim = true; parent.add(o); return o; };
  if (gun.id === 'rpg') {
    const gold = make({ color: 0xf2c14e, metalness: 0.45, roughness: 0.32 });
    const green = make({ color: 0x1f9a4d, roughness: 0.4 });
    for (const z of [-0.33, -0.02]) { const b = add(new T.CylinderGeometry(0.0432, 0.0432, 0.03, 24, 1, true), gold, 0, 0.02, z); b.rotation.x = PI / 2; }
    add(new T.BoxGeometry(0.017, 0.002, 0.6), gold, 0, 0.0625, -0.12);
    for (const sx of [-1, 1]) {
      const loop = add(new T.TorusGeometry(0.019, 0.0055, 8, 20), green, sx * 0.018, 0.074, -0.33);
      loop.rotation.set(0, 0, sx * 0.55); loop.scale.set(1, 0.6, 1.4);
      const tail = add(new T.BoxGeometry(0.011, 0.002, 0.055), green, sx * 0.02, 0.064, -0.29);
      tail.rotation.y = sx * 0.55;
    }
    const knot = add(new T.SphereGeometry(0.0095, 12, 8), gold, 0, 0.069, -0.33); knot.scale.set(1, 0.75, 1.2);
  } else if (gun.id === 'flamer') {
    const ice = make({ color: 0xcdeeff, roughness: 0.12, metalness: 0.25 });
    const snow = make({ color: 0xf2f8ff, roughness: 0.85 });
    for (const [z, len, x] of [[-0.36, 0.024, 0.006], [-0.4, 0.014, -0.008], [-0.445, 0.032, 0], [-0.485, 0.019, 0.007], [-0.52, 0.012, -0.004]]) {
      const c = add(new T.ConeGeometry(0.0038, len, 6), ice, x, -0.016 - len / 2, z); c.rotation.x = PI;
    }
    for (const [z, k] of [[-0.14, 1], [-0.22, 0.7], [-0.31, 0.9]]) { const s = add(new T.SphereGeometry(0.013 * k, 10, 8), snow, 0, 0.053, z); s.scale.set(1.1, 0.45, 2.2); }
    if (gun.back) for (const sx of [-0.095, 0.095]) { const cap = add(new T.SphereGeometry(0.089, 16, 8, 0, PI * 2, 0, PI / 2), snow, sx, 0.252, 0, gun.back); cap.scale.y = 0.62; }
  }
}

/**
 * Paint a gun (figures.js buildGun) in its holiday skin. Safe to call again (after a new part's gone on, in the
 * Gunsmith: only what isn't painted yet is). The materials it makes are the gun's (disposeGun throws them away).
 */
export function applySkin(gun) {
  const P = gun && PAINT[gun.id];
  if (!P) return gun;
  const T = gun.K.T; const M = gun.K.M;
  const make = (o) => {
    const m = gun.K.lit(new T.MeshStandardMaterial({ color: o.color ?? 0xffffff, map: o.map ? texture(T, o.map) : null, roughness: o.roughness ?? 0.42, metalness: o.metalness ?? 0.12 }));
    gun.extra.push(m);
    return m;
  };
  const mats = gun.skinMats || (gun.skinMats = Object.fromEntries(Object.keys(M).filter((k) => P[k]).map((k) => [k, make(P[k])])));
  const role = new Map(Object.keys(mats).map((k) => [M[k], k]));
  const v = new T.Vector3(); const inv = new T.Matrix4(); const rel = new T.Matrix4();
  const { u: U, v: V } = P.uv;
  for (const root of [gun.group, gun.back]) {
    if (!root) continue;
    root.updateMatrixWorld(true);
    inv.copy(root.matrixWorld).invert();
    const meshes = [];
    root.traverse((o) => { if (o.isMesh && role.has(o.material)) meshes.push(o); });
    for (const o of meshes) {
      const k = role.get(o.material);
      if (P[k].map) {
        const geo = o.geometry.clone();
        const pos = geo.attributes.position; const uv = new Float32Array(pos.count * 2);
        rel.multiplyMatrices(inv, o.matrixWorld);
        for (let i = 0; i < pos.count; i++) {
          v.fromBufferAttribute(pos, i).applyMatrix4(rel);
          uv[i * 2] = v.z * U[0] + v.y * U[1] + v.x * U[2];
          uv[i * 2 + 1] = v.z * V[0] + v.y * V[1] + v.x * V[2];
        }
        geo.setAttribute('uv', new T.BufferAttribute(uv, 2));
        o.geometry.dispose();
        o.geometry = geo;
      }
      o.material = mats[k];
    }
  }
  if (!gun.skin) trim(gun, make);
  gun.skin = SKINS[gun.id].id;
  return gun;
}
