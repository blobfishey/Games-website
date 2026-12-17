export function createKit(T) {
  const flat = new T.MeshLambertMaterial({ vertexColors: true });
  const glow = new T.MeshBasicMaterial({ vertexColors: true });
  flat.userData.keep = true;
  glow.userData.keep = true;
  const matrix = new T.Matrix4();
  const quat = new T.Quaternion();
  const euler = new T.Euler();
  const pos = new T.Vector3();
  const scale = new T.Vector3();
  const tint = new T.Color();

  function batch() {
    const parts = { flat: { p: [], n: [], c: [] }, glow: { p: [], n: [], c: [] } };
    function add(geo, color, x, y, z, { rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1, lit = true } = {}) {
      const g = geo.index ? geo.toNonIndexed() : geo;
      matrix.compose(pos.set(x, y, z), quat.setFromEuler(euler.set(rx, ry, rz, 'YXZ')), scale.set(sx, sy, sz));
      g.applyMatrix4(matrix);
      const to = parts[lit ? 'flat' : 'glow'];
      const p = g.attributes.position.array;
      const n = g.attributes.normal.array;
      tint.set(color);
      for (let i = 0; i < p.length; i += 3) {
        to.p.push(p[i], p[i + 1], p[i + 2]);
        to.n.push(n[i], n[i + 1], n[i + 2]);
        to.c.push(tint.r, tint.g, tint.b);
      }
      if (g !== geo) g.dispose();
      geo.dispose();
    }
    return {
      add,
      box: (w, h, d, color, x, y, z, o) => add(new T.BoxGeometry(w, h, d), color, x, y, z, o),
      cyl: (top, bottom, h, color, x, y, z, o = {}) => add(new T.CylinderGeometry(top, bottom, h, o.seg || 12, 1, Boolean(o.open)), color, x, y, z, o),
      ball: (r, color, x, y, z, o = {}) => add(new T.SphereGeometry(r, o.seg || 10, o.rings || 8), color, x, y, z, o),
      cone: (r, h, color, x, y, z, o = {}) => add(new T.ConeGeometry(r, h, o.seg || 10), color, x, y, z, o),
      torus: (r, tube, color, x, y, z, o = {}) => add(new T.TorusGeometry(r, tube, o.tubeSeg || 6, o.seg || 20, o.arc || Math.PI * 2), color, x, y, z, o),
      build(parent) {
        const made = [];
        for (const [name, v] of Object.entries(parts)) {
          if (!v.p.length) continue;
          const g = new T.BufferGeometry();
          g.setAttribute('position', new T.Float32BufferAttribute(v.p, 3));
          g.setAttribute('normal', new T.Float32BufferAttribute(v.n, 3));
          g.setAttribute('color', new T.Float32BufferAttribute(v.c, 3));
          const mesh = new T.Mesh(g, name === 'flat' ? flat : glow);
          mesh.matrixAutoUpdate = false;
          parent.add(mesh);
          made.push(mesh);
        }
        return made;
      },
    };
  }

  function texture(w, h, draw, { repeat = null } = {}) {
    const canvas = document.createElement('canvas');
    canvas.width = w; canvas.height = h;
    const g = canvas.getContext('2d');
    draw(g, w, h);
    const tex = new T.CanvasTexture(canvas);
    tex.colorSpace = T.SRGBColorSpace;
    tex.anisotropy = 4;
    if (repeat) {
      tex.wrapS = tex.wrapT = T.RepeatWrapping;
      tex.repeat.set(repeat[0], repeat[1]);
    }
    tex.userData.redraw = (next) => { g.clearRect(0, 0, w, h); (next || draw)(g, w, h); tex.needsUpdate = true; };
    return tex;
  }

  function panel(w, h, tex, { lit = false, clear = false, both = false } = {}) {
    const Mat = lit ? T.MeshLambertMaterial : T.MeshBasicMaterial;
    return new T.Mesh(new T.PlaneGeometry(w, h), new Mat({ map: tex, transparent: clear, side: both ? T.DoubleSide : T.FrontSide, depthWrite: !clear }));
  }

  function sign(lines, { w = 512, h = 192, bg = '#5a2f18', edge = '#e9b65c', fg = '#fff6e6' } = {}) {
    const draw = (rows, back, rim, ink) => (g) => {
      g.fillStyle = back;
      g.beginPath(); g.roundRect(4, 4, w - 8, h - 8, 28); g.fill();
      g.lineWidth = 8; g.strokeStyle = rim; g.stroke();
      g.textAlign = 'center'; g.textBaseline = 'middle';
      const total = rows.reduce((a, r) => a + r.size * 1.2, 0);
      let y = (h - total) / 2;
      for (const r of rows) {
        g.fillStyle = r.color || ink;
        g.font = `${r.weight || 700} ${r.size}px Fredoka, Nunito, system-ui, sans-serif, "Noto Color Emoji"`;
        g.fillText(r.text, w / 2, y + r.size * 0.62, w - 44);
        y += r.size * 1.2;
      }
    };
    const tex = texture(w, h, draw(lines, bg, edge, fg));
    tex.userData.write = (rows, look = {}) => tex.userData.redraw(draw(rows, look.bg || bg, look.edge || edge, look.fg || fg));
    return tex;
  }

  return { batch, texture, panel, sign, flat, glow };
}

export function disposeTree(root) {
  const materials = new Set();
  root.traverse((o) => {
    if (o.geometry) o.geometry.dispose();
    if (Array.isArray(o.material)) for (const m of o.material) materials.add(m);
    else if (o.material) materials.add(o.material);
  });
  for (const m of materials) {
    if (m.userData.keep) continue;
    if (m.map) m.map.dispose();
    m.dispose();
  }
  root.removeFromParent();
}
