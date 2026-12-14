// Run from Verity — The Glitch's map checker (scripts/runfromverity-test.js part GL runs it over hundreds of seeds).
// What's drawn against what's solid, with the browser's own builders (world.js, glitchworld.js, props.js, each level's
// fx; three.js in Node, stand-in textures), and every way that matters walked with the real collision (maze.js
// blocked: hiders round the objects and the rifts, him at his own size). checkMap(env, map, { items, rifts }) gives
// { problems: [...], stats }: no problems is a pass. GLDEBUG=1 prints what's drawn where a problem is.
// (It runs on the tree it's given: ROOT, so an older copy of the game can be checked the same way.)
export async function loadEnv(ROOT) {
  const imp = (f) => import(`${ROOT}/${f}`);
  const T = await imp('node_modules/three/build/three.module.js');
  const E = (f) => imp(`public/games/runfromverity/engine/${f}`);
  const M = await E('maze.js'); const W = await E('world.js'); const GW = await E('glitchworld.js'); const GL = await E('maps/glitch.js'); const OB = await E('objects.js'); const P = await E('props.js'); const TH = await E('themes.js'); const MAPS = await E('maps/index.js');
  const MF = await E('mapfx.js');
  const tex = () => Object.assign(new T.Texture(), { metres: 2, tex: new T.Texture(), uv: () => [0, 0, 1, 1], map: null, normalMap: null, roughnessMap: null });
  const lib = new Proxy({}, { get: (o, k) => (k === 'has' ? () => false : k === 'forLevel' ? () => lib : () => tex()) });
  if (!globalThis.document) globalThis.document = { createElement: () => ({ getContext: () => new Proxy({}, { get: () => () => ({ addColorStop() {} }) }), width: 1, height: 1 }) };
  return { T, M, W, GW, GL, OB, P, TH, MAPS, MF, lib };
}

const RIFT_R = 0.75; // (server events.js RIFT.reach)
export const G = 0.1; export const Y0 = 0.3; const Y1 = 1.8; const NEAR0 = 0.35; const PAD = 40; // (Y1: a body, to just over the eyes at 1.62 m; a lamp on an arm overhead is not in the way)

/** Rasterise meshes (everything they draw between Y0 and Y1 m up, seen from above) onto a G grid. */
export function raster(env, meshes, W, D, y0 = Y0, y1 = Y1) { // (y0, y1: the band looked at; a body's, unless asked)
  const { T } = env;
  const gw = Math.ceil((W + 2 * PAD) / G); const gh = Math.ceil((D + 2 * PAD) / G);
  const grid = new Int16Array(gw * gh).fill(-1);
  const mark = (x, z, tag) => { const i = Math.floor((x + PAD) / G); const j = Math.floor((z + PAD) / G); if (i >= 0 && j >= 0 && i < gw && j < gh) grid[j * gw + i] = tag; };
  const clip = (poly, keep, lim) => { const out = []; for (let i = 0; i < poly.length; i++) { const a = poly[i]; const b = poly[(i + 1) % poly.length]; const ka = keep(a); const kb = keep(b); if (ka) out.push(a); if (ka !== kb) { const t = (lim - a[1]) / (b[1] - a[1]); out.push([a[0] + (b[0] - a[0]) * t, lim, a[2] + (b[2] - a[2]) * t]); } } return out; };
  const v = new T.Vector3(); const m = new T.Matrix4();
  for (const [o, tag] of meshes) {
    const g = o.geometry; const pos = g && g.attributes.position; if (!pos) continue;
    const mt = Array.isArray(o.material) ? o.material[0] : o.material; if (mt && (mt.blending === T.AdditiveBlending || (o.isInstancedMesh && mt.transparent && mt.depthWrite === false))) continue; // (light, a beam, a glow; puffs of gas, dust, spray: nothing that looks solid)
    o.updateWorldMatrix(true, false);
    const mats = o.isInstancedMesh ? Array.from({ length: o.count }, (_, k) => { o.getMatrixAt(k, m); return m.clone().premultiply(o.matrixWorld); }) : [o.matrixWorld];
    const idx = g.index ? g.index.array : null; const n = idx ? idx.length : pos.count;
    for (const mw of mats) {
      if (Math.abs(mw.determinant()) < 1e-9) continue; // (a hidden instance)
      const P = new Float32Array(pos.count * 3);
      for (let i = 0; i < pos.count; i++) { v.fromBufferAttribute(pos, i).applyMatrix4(mw); P[i * 3] = v.x; P[i * 3 + 1] = v.y; P[i * 3 + 2] = v.z; }
      for (let t = 0; t + 2 < n; t += 3) {
        let poly = [0, 1, 2].map((k) => { const q = idx ? idx[t + k] : t + k; return [P[q * 3], P[q * 3 + 1], P[q * 3 + 2]]; });
        if (poly.every((p) => p[1] < y0) || poly.every((p) => p[1] > y1)) continue;
        poly = clip(clip(poly, (p) => p[1] >= y0, y0), (p) => p[1] <= y1, y1); if (poly.length < 2) continue;
        for (let i = 0; i < poly.length; i++) {
          const a = poly[i]; const b = poly[(i + 1) % poly.length]; const L = Math.hypot(b[0] - a[0], b[2] - a[2]); const st = Math.max(1, Math.ceil(L / 0.04));
          for (let s = 0; s <= st; s++) mark(a[0] + ((b[0] - a[0]) * s) / st, a[2] + ((b[2] - a[2]) * s) / st, tag);
        }
        const xs = poly.map((p) => p[0]); const zs = poly.map((p) => p[2]);
        const x0 = Math.min(...xs); const x1 = Math.max(...xs); const z0 = Math.min(...zs); const z1 = Math.max(...zs);
        if (x1 - x0 < G || z1 - z0 < G) continue;
        let area = 0; for (let i = 0; i < poly.length; i++) { const a = poly[i]; const b = poly[(i + 1) % poly.length]; area += a[0] * b[2] - b[0] * a[2]; }
        if (Math.abs(area) < 0.02) continue; // (on edge, seen from above: its edges did it)
        for (let x = Math.floor(x0 / G) * G + G / 2; x < x1; x += G) {
          for (let z = Math.floor(z0 / G) * G + G / 2; z < z1; z += G) {
            let ps = 0; let ng = 0;
            for (let i = 0; i < poly.length; i++) { const a = poly[i]; const b = poly[(i + 1) % poly.length]; const cr = (b[0] - a[0]) * (z - a[2]) - (b[2] - a[2]) * (x - a[0]); if (cr > 1e-9) ps++; else if (cr < -1e-9) ng++; }
            if (!ps || !ng) mark(x, z, tag);
          }
        }
      }
    }
  }
  return { grid, gw, gh, at: (x, z) => { const i = Math.floor((x + PAD) / G); const j = Math.floor((z + PAD) / G); return i >= 0 && j >= 0 && i < gw && j < gh ? grid[j * gw + i] : -1; } };
}

/** Grid points within NEAR of something solid (rects, objects). */
export function nearSolid(R, rects, NEAR = NEAR0) {
  const near = new Uint8Array(R.gw * R.gh);
  for (const rc of rects) {
    const i0 = Math.max(0, Math.floor((rc[0] - NEAR + PAD) / G)); const i1 = Math.min(R.gw - 1, Math.floor((rc[2] + NEAR + PAD) / G));
    const j0 = Math.max(0, Math.floor((rc[1] - NEAR + PAD) / G)); const j1 = Math.min(R.gh - 1, Math.floor((rc[3] + NEAR + PAD) / G));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const x = i * G - PAD + G / 2; const z = j * G - PAD + G / 2;
      const cx = Math.max(rc[0], Math.min(x, rc[2])); const cz = Math.max(rc[1], Math.min(z, rc[3]));
      if (Math.hypot(x - cx, z - cz) <= NEAR) near[j * R.gw + i] = 1;
    }
  }
  return near;
}

/** A level's fx built as glitchfx.js builds a piece's (root where the piece is). */
export function buildFx(env, def, sub, theme, U, ox, oz, level) {
  const { T, MF, lib } = env;
  const root = new T.Group(); root.position.set(ox, 0, oz);
  if (!def || !def.fx) return root;
  const cam = new T.PerspectiveCamera();
  const game = { T, map: sub, U, floorLib: () => lib, theme, ctx: { serverNow: () => 0 }, camera: cam, level, objs: new Map() };
  const kit = Object.assign(MF.fxKit(game, root), { map: sub, lib, theme, audio: null, camera: () => cam, say() {}, obj: () => null, light: () => sub.light, tint: () => new Float32Array(sub.cols * sub.rows * 3).fill(1), untint() {} });
  try { const fx = def.fx.build(kit); if (fx && fx.update) fx.update(0.016, 0); } catch (e) { root.userData.err = String(e && e.message); }
  return root;
}

/** Flagged cells (drawn in the body band, nothing solid within NEAR) of one piece's meshes, in its own frame. */
export function flagged(R, near, tag, ox, oz, L, inner) {
  const out = new Set();
  for (let j = 0; j < R.gh; j++) for (let i = 0; i < R.gw; i++) {
    const k = j * R.gw + i; if (R.grid[k] !== tag || near[k]) continue;
    const x = i * G - PAD + G / 2 - ox; const z = j * G - PAD + G / 2 - oz;
    if (inner ? x < 0 || z < 0 || x > L || z > L : false) continue;
    out.add(`${Math.round(x / G)},${Math.round(z / G)}`);
  }
  return out;
}

/**
 * Check one Glitch map. extra: { items: [{x, z, kind}], rifts: [{x, z}] } (the server's). Returns { problems: [...], stats }.
 */
export function checkMap(env, map, extra = {}) {
  const { T, M, W, GW, GL, OB, P, TH, MAPS, lib } = env;
  const problems = []; const stats = { trimmedUp: 0, trimmedFlat: 0, left: 0 };
  // the browser's build
  const theme = GW.glitchTheme(map);
  const level = W.buildLevel(T, lib, map, theme);
  GW.buildPieces(T, lib, map, level);
  const pieces = level.pieces.list;
  const meshes = []; // [mesh, tag]: tag = piece index for props/fx, 100 for the rest (walls, exit, breakers...)
  const fxRoots = [];
  for (const p of pieces) {
    if (!p.trimmed) p.trimmed = { cut: 0, up: 0, split: 0, left: 0, splitNames: new Set() }; // (an older tree: nothing trimmed)
    stats.trimmedUp += p.trimmed.up; stats.trimmedFlat += p.trimmed.cut - p.trimmed.up; stats.left += p.trimmed.left;
    stats.gone = (stats.gone || 0) + p.trimmed.up - p.trimmed.split;
    if (p.trimmed.split) problems.push(`cut in half: ${p.t.level} had ${p.trimmed.split} triangles standing across its seams (${[...p.trimmed.splitNames].join()})`);
    const fxRoot = buildFx(env, MAPS.mapOf(p.t.level), p.t.sub, p.th, level.U, p.ox, p.oz, level);
    if (fxRoot.userData.err) problems.push(`fx: ${p.t.level} threw ${fxRoot.userData.err}`);
    level.root.add(fxRoot); fxRoots.push(fxRoot);
  }
  level.root.updateMatrixWorld(true);
  const tagOf = new Map();
  pieces.forEach((p, k) => { p.props.root.traverse((o) => { if (o.isMesh) tagOf.set(o, k); }); fxRoots[k].traverse((o) => { if (o.isMesh) tagOf.set(o, k); }); });
  level.root.traverseVisible((o) => { if (o.isMesh) meshes.push([o, tagOf.has(o) ? tagOf.get(o) : 100]); });
  // 1. nothing of a piece drawn in another piece (props and fx; past its seams by more than the wall's half)
  const v = new T.Vector3(); const m4 = new T.Matrix4();
  pieces.forEach((p, k) => {
    const L = p.t.n * M.CELL; const box = GW.pieceBox ? GW.pieceBox(map, p.t) : [p.t.c0 ? -M.WALL_T / 2 : -Infinity, p.t.r0 ? -M.WALL_T / 2 : -Infinity, p.t.c0 + p.t.n < map.cols ? L + M.WALL_T / 2 : Infinity, p.t.r0 + p.t.n < map.rows ? L + M.WALL_T / 2 : Infinity]; const hw = M.WALL_T / 2 + 0.02;
    let worst = 0; let what = '';
    const look = (o) => {
      if (!o.isMesh || !o.visible) return;
      const mt = Array.isArray(o.material) ? o.material[0] : o.material; if (o.isInstancedMesh && mt && mt.transparent && mt.depthWrite === false) return; // (puffs of gas, dust, spray: sprites drift where they like, as in every level)
      const pos = o.geometry.attributes.position; if (!pos) return;
      const mats = o.isInstancedMesh ? Array.from({ length: o.count }, (_, i) => { o.getMatrixAt(i, m4); return m4.clone().premultiply(o.matrixWorld); }) : [o.matrixWorld];
      for (const mw of mats) for (let i = 0; i < pos.count; i++) {
        v.fromBufferAttribute(pos, i).applyMatrix4(mw);
        if (v.x < 0.01 || v.z < 0.01 || v.x > map.W - 0.01 || v.z > map.D - 0.01) continue; // (beyond the whole map: nobody's piece)
        const x = v.x - p.ox; const z = v.z - p.oz;
        const past = Math.max(box[0] - x, box[1] - z, x - box[2], z - box[3]) - hw + M.WALL_T / 2;
        if (past > worst && Math.abs(mw.determinant()) > 1e-9 && !(v.y < 0.03 && past < 1.5)) { worst = past; what = (o.name || (o.parent && o.parent.name) || '?') + (process.env.GLDEBUG ? ` (${o.type} ${o.isInstancedMesh ? 'inst' : ''} at ${v.x.toFixed(2)},${v.y.toFixed(2)},${v.z.toFixed(2)})` : ''); }
      }
    };
    p.props.root.traverseVisible(look); fxRoots[k].traverseVisible(look);
    void L;
    if (worst > 0.02) problems.push(`into the next piece: ${p.t.level}'s ${what} reaches ${worst.toFixed(2)} m past its seam`);
  });
  // 2. drawn but not solid, more than the piece's level has on its own (differential)
  const R = raster(env, meshes, map.W, map.D);
  const solids = map.rects.concat((map.objs || []).map((o) => OB.objRect(map, o)));
  const near = nearSolid(R, solids);
  let added = 0; stats.hug = 0;
  // (a wall's own fittings that stand a little further out than the 35 cm — a sink, a valve's wheel, a bench — are the
  // same in every level, wherever its walls are: counted, not failed; the normal levels are listed with them)
  const hug = nearSolid(R, map.rects.filter((rc) => !(rc[4] > 0) || rc[4] === M.RECT.crate || rc[4] === M.RECT.deep), 0.65);
  pieces.forEach((p, k) => {
    const L = p.t.n * M.CELL;
    const F1 = flagged(R, near, k, p.ox, p.oz, L, true);
    if (!F1.size) return;
    // the same level on its own (the piece's map as its level made it, before the seams)
    const own = M.generate(p.t.sub.seed, { level: p.t.level, size: p.t.sub.size, cols: p.t.n, rows: p.t.n, breakers: 0, objects: false, outside: p.t.sub.outside }); own.objs = p.t.sub.objs;
    const th = TH.themeOf(p.t.level);
    const pr = P.buildProps(T, lib, level.U, own, th);
    const fr = buildFx(env, MAPS.mapOf(p.t.level), own, th, level.U, 0, 0, level);
    const mm = []; pr.root.traverseVisible((o) => { if (o.isMesh) mm.push([o, 0]); }); fr.updateMatrixWorld(true); fr.traverseVisible((o) => { if (o.isMesh) mm.push([o, 0]); });
    const R0 = raster(env, mm, own.W, own.D);
    // (the same objects as on the whole map: the ones the Glitch took away by its doorways aren't what's being checked)
    const objs0 = (map.objs || []).map((o) => OB.objRect(map, o)).map((rc) => [rc[0] - p.ox, rc[1] - p.oz, rc[2] - p.ox, rc[3] - p.oz]);
    const F0 = flagged(R0, nearSolid(R0, own.rects.concat(objs0)), 0, 0, 0, L, true);
    const extraCells = new Map();
    for (const key of F1) {
      const [a, b] = key.split(',').map(Number);
      let had = false;
      { const ii = Math.floor((a * G + p.ox + PAD) / G); const jj = Math.floor((b * G + p.oz + PAD) / G); if (hug[jj * R.gw + ii]) { stats.hug++; continue; } }
      for (let da = -2; da <= 2 && !had; da++) for (let db = -2; db <= 2 && !had; db++) if (F0.has(`${a + da},${b + db}`)) had = true;
      if (!had) { const cell = `${Math.floor(a * G / M.CELL) + p.t.c0},${Math.floor(b * G / M.CELL) + p.t.r0}`; extraCells.set(cell, (extraCells.get(cell) || 0) + 1); }
    }
    for (const [cell, n] of extraCells) if (n >= 3 && process.env.GLDEBUG) {
      const [cc, rr] = cell.split(',').map(Number);
      const own = meshes.filter(([, tg]) => tg === k); const R2 = raster(env, own.map(([o], i) => [o, i]), map.W, map.D); const ids = new Map();
      for (let x = cc * M.CELL; x < (cc + 1) * M.CELL; x += G) for (let z = rr * M.CELL; z < (rr + 1) * M.CELL; z += G) { const ii = Math.floor((x + PAD) / G); const jj = Math.floor((z + PAD) / G); if (near[jj * R.gw + ii]) continue; const t2 = R2.at(x, z); if (t2 >= 0) ids.set(t2, (ids.get(t2) || 0) + 1); }
      for (const [i, n2] of ids) { const o = own[i][0]; const bb = new T.Box3().setFromObject(o); let pc = ''; for (let q = o; q; q = q.parent) if (/^piece-[a-z0-9]+$/.test(q.name)) { pc = q.name; break; } console.log('   walk', cell, p.t.level, o.name || o.type, pc ? 'props' : 'fx', o.isInstancedMesh ? 'inst' : '', n2, 'y', bb.min.y.toFixed(2), bb.max.y.toFixed(2), 'x', bb.min.x.toFixed(1), bb.max.x.toFixed(1), 'z', bb.min.z.toFixed(1), bb.max.z.toFixed(1)); }
    }
    for (const [cell, n] of extraCells) if (n >= 3) { added++; problems.push(`walk-through: ${p.t.level} draws ${n} spots in cell ${cell} with nothing solid there (not so on its own)`); }
  });
  stats.added = added;
  // 3. every seam doorway clear: nothing drawn in it (±0.6 m across, its width less the walls' ends)
  for (const [c, r, d] of map.seams || []) {
    let n = 0;
    const [dx, dz] = M.DIRS[d];
    const mx = (c + 0.5 + dx / 2) * M.CELL; const mz = (r + 0.5 + dz / 2) * M.CELL;
    for (let a = -M.CELL / 2 + M.WALL_T / 2 + 0.3; a <= M.CELL / 2 - M.WALL_T / 2 - 0.3; a += G) for (let b = -0.6; b <= 0.6; b += G) {
      const x = dx ? mx + b : mx + a; const z = dx ? mz + a : mz + b;
      const t = R.at(x, z); if (t >= 0 && t < 100) n++;
    }
    if (n > 2) {
      let who = '';
      if (process.env.GLDEBUG) {
        const R2 = raster(env, meshes.filter(([, tg]) => tg < 100).map(([o], i) => [o, i]), map.W, map.D); const ids = new Map();
        const own = meshes.filter(([, tg]) => tg < 100);
        for (let a = -0.8; a <= 0.8; a += G) for (let b = -0.6; b <= 0.6; b += G) { const t2 = R2.at(dx ? mx + b : mx + a, dx ? mz + a : mz + b); if (t2 >= 0) ids.set(t2, (ids.get(t2) || 0) + 1); }
        for (const [i, n2] of ids) { const o = own[i][0]; const bb = new T.Box3().setFromObject(o); console.log('   in doorway', c, r, d, pieces[own[i][1]].t.level, o.name || o.type, o.isInstancedMesh ? 'inst' : '', n2, 'y', bb.min.y.toFixed(2), bb.max.y.toFixed(2), 'x', bb.min.x.toFixed(1), bb.max.x.toFixed(1), 'z', bb.min.z.toFixed(1), bb.max.z.toFixed(1)); }
        const names = new Map(); const w = new T.Vector3();
        for (const [o, tag] of meshes) { if (tag >= 100) continue; const pos = o.geometry.attributes.position; const mats = o.isInstancedMesh ? Array.from({ length: o.count }, (_, i) => { o.getMatrixAt(i, m4); return m4.clone().premultiply(o.matrixWorld); }) : [o.matrixWorld];
          for (const mw of mats) for (let i = 0; i < pos.count; i++) { w.fromBufferAttribute(pos, i).applyMatrix4(mw); if (w.y < Y0 || w.y > Y1) continue; const a = dx ? w.z - mz : w.x - mx; const b = dx ? w.x - mx : w.z - mz; if (Math.abs(a) < 1.05 && Math.abs(b) < 0.6) { let pc = ''; for (let q = o; q; q = q.parent) if (/^piece/.test(q.name)) { pc = q.name; break; } const key = `${pieces[tag].t.level}:${o.name || o.type}${o.isInstancedMesh ? '(inst)' : ''}${pc ? '' : '(fx)'}`; names.set(key, (names.get(key) || 0) + 1); } } }
        who = ` [${[...names].map(([k2, n2]) => `${k2}×${n2}`).join(', ')}]`;
      }
      problems.push(`doorway ${c},${r},${d}: ${n} spots drawn in it${who}`);
    }
  }
  // 4. solid but not drawn: every railing, fence, glass, pillar, rack (and wall) has something drawn along it
  const outer = new Set(map.outer);
  for (const rc of map.rects) {
    if (outer.has(rc)) continue;
    const what = rc[4] || 0;
    if (what === M.RECT.deep || what === M.RECT.vault || what === M.RECT.lift) continue;
    if (what === M.RECT.crate && (rc[0] < 0.2 || rc[1] < 0.2 || rc[2] > map.W - 0.2 || rc[3] > map.D - 0.2)) continue; // (a railing on the map's own edge: see-through by design, as in every level)
    let n = 0; let hit = 0;
    const sample = (x, z) => { if (x < 0.02 || z < 0.02 || x > map.W - 0.02 || z > map.D - 0.02) return; n++; for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { const t = R.at(x + a * G, z + b * G); if (t >= 0) { hit++; return; } } };
    const s = 0.03;
    for (let x = rc[0] + 0.05; x < rc[2] - 0.05; x += 0.2) { if (rc[1] > 0.1) sample(x, rc[1] - s); if (rc[3] < map.D - 0.1) sample(x, rc[3] + s); }
    for (let z = rc[1] + 0.05; z < rc[3] - 0.05; z += 0.2) { if (rc[0] > 0.1) sample(rc[0] - s, z); if (rc[2] < map.W - 0.1) sample(rc[2] + s, z); }
    if (n && hit / n < 0.8) problems.push(`invisible: a solid ${Object.keys(M.RECT).find((k) => M.RECT[k] === what) || what} at ${rc.slice(0, 4).map((q) => q.toFixed(1))} is only drawn ${Math.round((100 * hit) / n)}% round`);
  }
  // 5. reachable, by the real collision: hiders (objects in the way) and him (VERITY_R, barricades)
  const reg = OB.regions(map, map.objs || []);
  const S = OB.OBJ.step;
  const labAt = (lab, gw, gh, free, x, z, rad) => {
    const out = new Set();
    const i0 = Math.floor((x - rad) / S); const i1 = Math.ceil((x + rad) / S); const j0 = Math.floor((z - rad) / S); const j1 = Math.ceil((z + rad) / S);
    for (let j = Math.max(0, j0); j <= Math.min(gh - 1, j1); j++) for (let i = Math.max(0, i0); i <= Math.min(gw - 1, i1); i++) {
      const px = (i + 0.5) * S; const pz = (j + 0.5) * S; if (Math.hypot(px - x, pz - z) > rad) continue;
      const k = j * gw + i; if (free[k] && lab[k] >= 0) out.add(lab[k]);
    }
    return out;
  };
  const hs = map.hiderSpawn; const home = labAt(reg.lab, reg.gw, reg.gh, reg.free, hs.x, hs.z, 1.0);
  const targets = [];
  const front = (b, d = 0.75) => ({ x: b.x - M.DIRS[b.side][0] * d, z: b.z - M.DIRS[b.side][1] * d });
  for (const b of map.breakers) targets.push({ what: `breaker ${b.id}`, ...front(b), rad: 1.2 });
  if (map.exit) targets.push({ what: 'the exit', x: M.center(map.exit.c), z: M.center(map.exit.r), rad: 1.2 });
  if (map.lift) targets.push({ what: 'the elevator', x: M.center(map.lift.fc), z: M.center(map.lift.fr), rad: 1.2 });
  targets.push({ what: 'his start', x: map.veritySpawn.x, z: map.veritySpawn.z, rad: 1.2 });
  for (const it of extra.items || []) targets.push({ what: `${it.kind} ${it.id}`, x: it.x, z: it.z, rad: 1.0, item: true });
  for (const q of extra.rifts || []) targets.push({ what: `rift ${q.id}`, x: q.x, z: q.z, rad: 0.7, rift: true });
  for (const tg of targets) {
    const l = labAt(reg.lab, reg.gw, reg.gh, reg.free, tg.x, tg.z, tg.rad);
    if (![...l].some((x) => home.has(x))) problems.push(`hiders can't reach ${tg.what} (${tg.x.toFixed(1)}, ${tg.z.toFixed(1)})`);
    if (tg.item && (M.blocked(map, tg.x, tg.z, 0.05) || (map.objs || []).some((o) => { const rc = OB.objRect(map, o); return tg.x > rc[0] && tg.x < rc[2] && tg.z > rc[1] && tg.z < rc[3]; }))) problems.push(`${tg.what} is inside something`);
    if (tg.item && (extra.rifts || []).some((q) => Math.hypot(q.x - tg.x, q.z - tg.z) < RIFT_R + 0.4)) problems.push(`${tg.what} is in a rift (you'd be sent off picking it up)`);
  }
  // (and with every rift a hole nobody walks through — step in and you're sent off — still everywhere: a rift is never
  // the only way on)
  const grid = (rad, rects, holes) => {
    const gw = Math.ceil(map.W / S); const gh = Math.ceil(map.D / S); const free = new Uint8Array(gw * gh);
    for (let j = 0; j < gh; j++) for (let i = 0; i < gw; i++) { const x = (i + 0.5) * S; const z = (j + 0.5) * S; free[j * gw + i] = M.blocked(map, x, z, rad, rects) || holes.some((q) => Math.hypot(q.x - x, q.z - z) < RIFT_R + rad) ? 0 : 1; }
    const lab = new Int32Array(gw * gh).fill(-1); let nl = 0;
    for (let s0 = 0; s0 < free.length; s0++) {
      if (!free[s0] || lab[s0] >= 0) continue;
      const q = [s0]; lab[s0] = nl;
      for (let h = 0; h < q.length; h++) { const k = q[h]; const i = k % gw; for (const n2 of [i > 0 ? k - 1 : -1, i < gw - 1 ? k + 1 : -1, k - gw, k + gw]) if (n2 >= 0 && n2 < free.length && free[n2] && lab[n2] < 0) { lab[n2] = nl; q.push(n2); } }
      nl++;
    }
    return { gw, gh, free, lab };
  };
  if ((extra.rifts || []).length) {
    const H = grid(M.HIDER_R, (map.objs || []).map((o) => OB.objRect(map, o)), extra.rifts);
    const home2 = labAt(H.lab, H.gw, H.gh, H.free, hs.x, hs.z, 1.0);
    for (const tg of targets) {
      if (tg.rift) continue;
      const l = labAt(H.lab, H.gw, H.gh, H.free, tg.x, tg.z, tg.rad + 0.3);
      if (![...l].some((x) => home2.has(x))) problems.push(`hiders can't reach ${tg.what} without going through a rift`);
    }
  }
  // him: a grid of where his middle fits (walls, and objects that seal a passage)
  const seal = OB.sealing(map, map.objs || []);
  const sealRects = (map.objs || []).filter((o) => seal.ids.has(o.id)).map((o) => OB.objRect(map, o));
  const { gw, gh, free, lab } = grid(M.VERITY_R, sealRects, []);
  const vs = map.veritySpawn; const him = labAt(lab, gw, gh, free, vs.x, vs.z, 1.0);
  if (!him.size) problems.push("his start: he doesn't fit there");
  for (const tg of [{ what: 'their start', x: hs.x, z: hs.z, rad: 1.2 }, ...targets.filter((t) => !t.item && t.what !== 'his start')]) {
    const l = labAt(lab, gw, gh, free, tg.x, tg.z, tg.rad + 0.6);
    if (![...l].some((x) => him.has(x))) problems.push(`he can't reach ${tg.what}`);
  }
  // 6. through every seam doorway with the movement code itself (maze.js slide, as hider.js and seeker.js move): a
  // hider round the objects, him at his size, straight across from 1.5 m one side to 1.5 m the other, both ways
  const objRects = (map.objs || []).map((o) => OB.objRect(map, o));
  for (const [c, r, d] of map.seams || []) {
    const [dx, dz] = M.DIRS[d]; const mx = (c + 0.5 + dx / 2) * M.CELL; const mz = (r + 0.5 + dz / 2) * M.CELL;
    for (const [who, rad, rects] of [['a hider', M.HIDER_R, objRects], ['he', M.VERITY_R, sealRects]]) {
      for (const s of [1, -1]) {
        let x = mx - dx * 1.5 * s; let z = mz - dz * 1.5 * s; const tx = mx + dx * 1.5 * s; const tz = mz + dz * 1.5 * s;
        if (M.blocked(map, x, z, rad, rects) || M.blocked(map, tx, tz, rad, rects)) continue; // (something stands there: the paths above go round)
        for (let k = 0; k < 40 && Math.hypot(tx - x, tz - z) > 0.05; k++) { const st = Math.min(0.2, Math.hypot(tx - x, tz - z)); const a = Math.atan2(tz - z, tx - x); [x, z] = M.slide(map, x, z, Math.cos(a) * st, Math.sin(a) * st, rad, rects); }
        if (Math.hypot(tx - x, tz - z) > 0.1) problems.push(`${who} can't walk through doorway ${c},${r},${d} (stopped at ${x.toFixed(2)}, ${z.toFixed(2)})`);
      }
    }
  }
  // his start: far enough (by the corridors)
  const dist = M.distances(map, hs.c, hs.r);
  stats.startDist = dist[vs.r * map.cols + vs.c];
  stats.doorways = (map.seams || []).length;
  return { problems, stats, level };
}
