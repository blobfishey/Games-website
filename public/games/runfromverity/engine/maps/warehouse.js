// Run from Verity — the map: the warehouse (floor 2 of a run). Its text and rules (info), how it's laid out (layout), what's in it
// besides its walls (props: decorations; objects: the things lying about that hiders can pick up, put down, throw and
// break) and anything that moves (fx). Registered in ./index.js; handoff/RFV-MAPS.md is the checklist for a new one.
// (Moved here unchanged from levels.js, maze.js LAYOUTS / generate and props.js BUILDERS.)

import * as M from '../maze.js';
import { carveRoom, racks, warehouseRacks, dispatchFloor, eachCell, distances } from '../maze.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export default {
  id: 'warehouse',
  info: {
    id: 'warehouse', num: '—', name: 'The Warehouse', icon: '📦', color: '#d98c3a', floorOnly: true,
    text: 'A warehouse that goes on in the dark: racks of pallets up to the roof, crates, steel columns, and one high-bay lamp in a few still burning.',
    him: 'Your warehouse: high racks, wide aisles and the dark. Their elevator broke down here, and they need parts for it from all over. Catch them carrying one.',
    lore: 'The elevator lurched, dropped and stuck. When you got the doors open there was a warehouse out there, dark to the roof: aisles of pallets, crates, the buzz of the few lamps still on. The elevator needs parts. They\'re out there somewhere.',
    loreHim: 'Their elevator broke down in your warehouse. They\'ll have to come out of it, into the dark, and carry what it needs back one piece at a time. Wait by the racks.',
    announce: '📦 The warehouse. The elevator broke down here.',
    flicker: { every: 50_000, chance: 0.65, len: [3000, 5500], rad: [10, 16] },
    rules: { squeeze: 0.85, hear: 0.9, sight: 0.75, heal: 1.4, reset: 1.15, think: 150, beam: true },
  },
  // The warehouse (floor 2 of a run, whatever the round's level: floors.js): more open than anywhere else, and
  // higher (WAREHOUSE.ceil). Big halls of pallet racking (back-to-back, on the cells' edges: KIND.shelf; some halls
  // with an aisle a cell wide between the racks, some two), a dispatch floor of crate stacks (KIND.crate) and steel
  // columns, a site office or two, and between them what's left of the maze, braided almost all the way open. Dark:
  // a high-bay lamp every other cell, and most of them dead.
  layout: {
    braid: 0.92, holes: 0.1, stubs: 0, maxRun: 99, keepHalls: true, ceil: 5.5,
    rooms(map, X) {
      const { cols, rows } = map; const { ri, rnd } = X;
      const placed = [];
      // (somewhere a w × h room overlaps the others as little as it can)
      const spot = (w, h) => {
        let best = null; let bo = Infinity;
        for (let t = 0; t < 14; t++) {
          const c0 = ri(0, cols - w); const r0 = ri(0, rows - h);
          let o = 0;
          for (const p of placed) o += Math.max(0, Math.min(c0 + w, p.c0 + p.w + 1) - Math.max(c0, p.c0 - 1)) * Math.max(0, Math.min(r0 + h, p.r0 + p.h + 1) - Math.max(r0, p.r0 - 1));
          if (o < bo) { bo = o; best = { c0, r0, w, h }; }
          if (!o) break;
        }
        return best;
      };
      const big = Math.min(8, cols - 3);
      const nHalls = cols <= 14 ? 2 : cols <= 18 ? 3 : 4;
      for (let k = 0; k < nHalls; k++) {
        const at = spot(ri(5, big), ri(5, big));
        carveRoom(map, at.c0, at.r0, at.w, at.h);
        const rm = { ...at, hall: true, kind: 'racks', wide: rnd() < 0.45 };
        map.rooms.push(rm); placed.push(rm);
      }
      // the dispatch floor (two on a big one)
      for (let k = 0; k < (cols > 20 ? 2 : 1); k++) {
        const at = spot(ri(4, 6), ri(4, 6));
        carveRoom(map, at.c0, at.r0, at.w, at.h);
        const rm = { ...at, hall: true, kind: 'dispatch' };
        map.rooms.push(rm); placed.push(rm);
      }
      // a site office or two
      for (let k = 0; k < (cols <= 14 ? 1 : 2); k++) {
        const at = spot(2, ri(2, 3));
        carveRoom(map, at.c0, at.r0, at.w, at.h);
        const rm = { ...at, hall: false, kind: 'office' };
        map.rooms.push(rm); placed.push(rm);
      }
      for (const rm of map.rooms) if (rm.kind === 'racks') warehouseRacks(map, rm, rnd);
      X.later = () => { for (const rm of map.rooms) if (rm.kind === 'dispatch') dispatchFloor(map, rm, X); }; // (once it's all joined up)
    },
    light(map, X) {
      // a high-bay lamp over every other cell (each way), a share of them working (fewer the darker the room's set
      // it): a pool of light under each, spilling into the cells round it but not through walls; the rest of it
      // dark, a little cold light from the skylights. Some lamps flicker; some dead ones sputter. The site offices
      // have strip lights of their own.
      const { rnd, ns, dk } = X; const { cols, rows } = map;
      const ox = ns % 2; const oz = Math.floor(ns / 2) % 2;
      map.lampGrid = [ox, oz]; // (which cells have a lamp over them: world.js draws them)
      eachCell(map, (c, r, i) => { map.light[i] = 0.025 + rnd() * 0.02; map.flick[i] = 0; map.lamp[i] = 1; });
      const live = 0.36 - dk * 1.1;
      const pool = [0.82, 0.3, 0.1];
      eachCell(map, (c, r, i) => {
        if ((c + ox) % 2 || (r + oz) % 2) return;
        const roll = rnd(); const col = rnd() < 0.2 ? 2 : 0; const flicky = rnd() < 0.28; const k = 0.85 + rnd() * 0.3;
        if (roll >= live) { if (roll > 0.93) { map.flick[i] = 2; map.light[i] = 0.05; } return; }
        const d = distances(map, c, r);
        for (let j = 0; j < d.length; j++) {
          if (d[j] < 0 || d[j] > 2) continue;
          const v = pool[d[j]] * k;
          if (v > map.light[j]) { map.light[j] = v; map.lamp[j] = col; if (d[j] === 0) map.flick[j] = flicky ? 1 : 0; }
        }
      });
      for (const rm of map.rooms) {
        if (rm.kind !== 'office') continue;
        const on = rnd() < 0.6 - dk;
        for (let r = rm.r0; r < rm.r0 + rm.h; r++) for (let c = rm.c0; c < rm.c0 + rm.w; c++) { const i = r * cols + c; map.light[i] = on ? 0.5 + rnd() * 0.1 : 0.04; map.flick[i] = on && rnd() < 0.4 ? 1 : 0; map.lamp[i] = 2; }
      }
      void rows;
    },
    dampAt: (v) => clamp((v - 0.62) * 2.2, 0, 1), // (where the roof leaks)
    tintAt: (t) => (t > 0.7 ? 1 : t < 0.25 ? 2 : 0),
  },
  // ------------------------------------------------------- the warehouse
  // (floor 2 of a run: maze.js LAYOUTS.warehouse, WAREHOUSE) Pallet racking to near the roof, blue uprights and
  // orange beams, a mesh down the middle, pallets of shrink-wrapped boxes, crates and drums on every level; stacks of
  // big plywood crates on the dispatch floor; steel columns; roof girders and purlins; yellow lines along the aisles,
  // a hatched KEEP CLEAR box in front of the elevator; roller shutters on the outside walls, red emergency lamps, aisle
  // signs hanging at the ends of the racks.
  // (a factory: props.js hands it its helpers, K, so this file never imports the browser's modules)
  props: (K) => {
    const { onFace, faceYaw, inHole, eachEdgeOf, hatchTex, eachPillar, puddleMat, puddles, plate, cellLit, WAREHOUSE } = K;
    return {
      materials(T, lib, U) {
        const tex = (k, o = {}) => { const t = lib.get(k); return cellLit(new T.MeshStandardMaterial({ map: t.map, normalMap: t.normalMap, roughnessMap: t.roughnessMap, roughness: 1, vertexColors: true, ...o }), U); };
        const col = (c, o = {}) => cellLit(new T.MeshStandardMaterial({ color: c, roughness: 0.55, metalness: 0.3, vertexColors: true, ...o }), U);
        const box = lib.get('box');
        return {
          upright: { m: col(0x2c5a96, { metalness: 0.45 }), shadow: true },
          beam: { m: col(0xd8661a, { metalness: 0.4 }), shadow: true },
          deck: { m: col(0x5d6266, { metalness: 0.5, roughness: 0.6 }), shadow: true },
          back: { m: col(0x1f2225, { metalness: 0.3, roughness: 0.85 }), shadow: true },
          pallet: { m: tex('pallet'), shadow: true },
          shrink: { m: tex('shrink'), shadow: true },
          cardboard: { m: cellLit(new T.MeshStandardMaterial({ map: box.map, normalMap: box.normalMap, roughness: 0.92, vertexColors: true }), U), shadow: true },
          crate: { m: tex('crate'), shadow: true },
          drum: { m: col(0x2b57a6, { roughness: 0.38, metalness: 0.05 }), shadow: true },
          column: { m: tex('column', { metalness: 0.4 }), shadow: true },
          steel: { m: col(0x2e3236, { metalness: 0.6, roughness: 0.5 }) },
          shutter: { m: tex('shutter', { metalness: 0.5 }) },
          line: { m: cellLit(new T.MeshStandardMaterial({ color: 0xc9a227, roughness: 0.7, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 }), U), order: 1 },
          hatch: { m: cellLit(new T.MeshStandardMaterial({ map: hatchTex(lib), roughness: 0.7, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 }), U), order: 1 },
          guard: { m: cellLit(new T.MeshStandardMaterial({ map: hatchTex(lib), roughness: 0.6 }), U), shadow: true },
          sign: { m: cellLit(new T.MeshStandardMaterial({ map: lib.aisleSigns().tex, roughness: 0.6, side: T.DoubleSide }), U) },
          lamp: { m: new T.MeshBasicMaterial({ color: new T.Color(2.6, 0.32, 0.22) }) }, // (the emergency lamps glow; they light nothing)
          puddle: { m: puddleMat(T, lib, U, 0x0b0c0d, 0.55), order: 1 },
        };
      },
      fixed(X) {
        const { map, h, B, emitters } = X;
        const H = M.ceilOf(map);
        // the roof: girders across it every other cell, purlins the other way
        for (let r = 0; r <= map.rows; r += 2) {
          for (let c = 0; c < map.cols; c++) {
            const x = M.center(c); const z = r * M.CELL;
            const bt = B.at('steel', x, z);
            bt.box(x, H - 0.34, z, M.CELL + 0.01, 0.06, 0.2, { skip: ['top'] });
            bt.box(x, H - 0.17, z, M.CELL + 0.01, 0.34, 0.03, { skip: ['top', 'bottom'] });
          }
        }
        for (let c = 1; c < map.cols; c += 2) {
          for (let r = 0; r < map.rows; r++) { const x = c * M.CELL; const z = M.center(r); B.at('steel', x, z).box(x, H - 0.08, z, 0.08, 0.14, M.CELL + 0.01, { skip: ['top'] }); }
        }
        // yellow lines along the racks, both sides
        eachEdgeOf(map, M.KIND.shelf, (ax, x0, z0, len) => {
          for (const sg of [-1, 1]) {
            const off = 0.5 * sg; const w = 0.05; const y = 0.004;
            const bt = B.at('line', x0, z0);
            if (ax === 'x') bt.quad([[x0, y, z0 + off - w], [x0 + len, y, z0 + off - w], [x0 + len, y, z0 + off + w], [x0, y, z0 + off + w]], [0, 1, 0], [[0, 0], [1, 0], [1, 1], [0, 1]]);
            else bt.quad([[x0 + off - w, y, z0], [x0 + off + w, y, z0], [x0 + off + w, y, z0 + len], [x0 + off - w, y, z0 + len]], [0, 1, 0], [[0, 0], [1, 0], [1, 1], [0, 1]]);
          }
        });
        // KEEP CLEAR in front of the elevator
        const L = map.lift;
        if (L) {
          const x = M.center(L.fc); const z = M.center(L.fr); const s = M.CELL / 2 - M.WALL_T / 2 - 0.05; const y = 0.005;
          B.at('hatch', x, z).quad([[x - s, y, z - s], [x + s, y, z - s], [x + s, y, z + s], [x - s, y, z + s]], [0, 1, 0], [[0, 0], [2, 0], [2, 2], [0, 2]]);
        }
        // where the roof leaks: puddles, and drips from up in the dark
        puddles(X, 'puddle', 0.3);
        for (let r = 0; r < map.rows; r++) {
          for (let c = 0; c < map.cols; c++) {
            const i = r * map.cols + c;
            if (map.damp[i] < 0.45 || h(i, 71) > 0.5 || (L && c === L.c && r === L.r)) continue;
            emitters.push({ kind: 'drip', at: [(c + 0.3 + h(i, 72) * 0.4) * M.CELL, H - 0.4, (r + 0.3 + h(i, 73) * 0.4) * M.CELL], n: [0, -1, 0], phase: h(i, 74) });
          }
        }
      },
      walls(X) {
        const { map, h, B } = X;
        const { rack: RH } = WAREHOUSE;
        const levels = [0.14, 1.28, 2.42, 3.56];
        const uprights = new Set();
        // the racks
        eachEdgeOf(map, M.KIND.shelf, (ax, x0, z0, len, id) => {
          const at = (s, y, d) => (ax === 'x' ? [x0 + s, y, z0 + d] : [x0 + d, y, z0 + s]);
          const yaw = ax === 'x' ? 0 : Math.PI / 2;
          const bt = (mat, p) => B.at(mat, p[0], p[2]);
          for (const s of [0, len]) {
            const key = `${at(s, 0, 0)[0].toFixed(2)},${at(s, 0, 0)[2].toFixed(2)}`;
            if (uprights.has(key)) continue;
            uprights.add(key);
            for (const d of [-0.27, 0.27]) { const p = at(s, RH / 2, d); bt('upright', p).box(p[0], p[1], p[2], 0.08, RH, 0.08, { yaw, skip: ['bottom'] }); }
            // (a brace across the frame, low and high)
            for (const y of [0.9, 3.0]) { const p = at(s, y, 0); bt('upright', p).box(p[0], p[1], p[2], 0.04, 0.04, 0.5, { yaw }); }
          }
          for (const y of levels) {
            for (const d of [-0.27, 0.27]) { const p = at(len / 2, y, d); bt('beam', p).box(p[0], p[1], p[2], len - 0.08, 0.1, 0.05, { yaw }); }
            if (y > 0.5) { const p = at(len / 2, y + 0.06, 0); bt('deck', p).box(p[0], p[1], p[2], len - 0.1, 0.02, 0.56, { yaw, skip: ['bottom'] }); }
          }
          { const p = at(len / 2, RH / 2, 0); bt('back', p).box(p[0], p[1], p[2], len - 0.06, RH - 0.05, 0.02, { yaw }); }
          // what's on it: a pallet in each half of each level, each side, with a load on it (or nothing)
          const slots = [[0, levels[1] - 0.06], [levels[1] + 0.07, levels[2] - 0.06], [levels[2] + 0.07, levels[3] - 0.06], [levels[3] + 0.07, RH - 0.1]];
          slots.forEach(([y0, y1], li) => {
            for (const sg of [-1, 1]) {
              for (const k of [0, 1]) {
                const q = (n) => h(id, li * 10 + k * 3 + (sg > 0 ? 1 : 0), n);
                if (q(1) < 0.14) continue;
                const s = len * (k ? 0.75 : 0.25) + (q(2) - 0.5) * 0.1; const d = sg * 0.155;
                const room = y1 - y0;
                const tone = 0.62 + q(3) * 0.3;
                const pal = at(s, y0 + 0.065, d);
                bt('pallet', pal).box(pal[0], pal[1], pal[2], 1.05, 0.13, 0.28, { yaw, col: [tone, tone, tone * 0.95], skip: ['bottom'] });
                const top = y0 + 0.13; const hh = Math.max(0.3, Math.min(room - 0.2, 0.55 + q(4) * 0.55));
                const kind = q(5);
                if (kind < 0.42) { const p = at(s, top + hh / 2, d); bt('shrink', p).box(p[0], p[1], p[2], 1.0, hh, 0.27, { yaw, whole: true, col: [tone, tone, tone], skip: ['bottom'] }); } else if (kind < 0.66) {
                  const p = at(s, top + Math.min(hh, 0.8) / 2, d); bt('crate', p).box(p[0], p[1], p[2], 0.98, Math.min(hh, 0.8), 0.27, { yaw: yaw + (q(6) - 0.5) * 0.04, whole: true, col: [tone, tone, tone], skip: ['bottom'] });
                } else if (kind < 0.8) {
                  // drums (two, three if it's a tall slot)
                  const dh = Math.min(hh, 0.88);
                  for (const o of q(7) < 0.5 ? [-0.25, 0.25] : [-0.33, 0, 0.33]) { const p = at(s + o, top, d); bt('drum', p).cyl(p, [p[0], top + dh, p[2]], 0.13, { segs: 10, caps: true, col: [tone, tone, tone * 1.05] }); }
                } else {
                  // cardboard boxes, a stack or two
                  let y = top;
                  for (let j = 0; j < 3 && y < top + hh - 0.2; j++) {
                    const bh = 0.24 + q(8 + j) * 0.2; const bw = 0.9 - j * 0.12;
                    const p = at(s + (q(12 + j) - 0.5) * 0.12, y + bh / 2, d);
                    bt('cardboard', p).box(p[0], p[1], p[2], bw, bh, 0.26, { yaw: yaw + (q(15 + j) - 0.5) * 0.1, whole: true, col: [tone, tone * 0.97, tone * 0.92], skip: ['bottom'] });
                    y += bh;
                  }
                }
              }
            }
          });
        });
        // the crate stacks (an edge each): two big crates side by side, two or three high, a ragged top
        eachEdgeOf(map, M.KIND.crate, (ax, x0, z0, len, id) => {
          const at = (s, y, d) => (ax === 'x' ? [x0 + s, y, z0 + d] : [x0 + d, y, z0 + s]);
          const yaw = ax === 'x' ? 0 : Math.PI / 2;
          const n = 2 + (h(id, 1) < 0.5 ? 1 : 0);
          let top = [0, 0];
          for (let lv = 0; lv < n; lv++) {
            for (const k of [0, 1]) {
              if (lv === n - 1 && h(id, 2, k) < 0.3) continue;
              if (lv > 0 && top[k] === null) continue;
              const w = 1.08 + h(id, 3 + lv, k) * 0.1; const ht = 0.82 + h(id, 6 + lv, k) * 0.3;
              if (top[k] + ht > WAREHOUSE.crate[1]) { top[k] = null; continue; }
              const s = len * (k ? 0.74 : 0.26) + (h(id, 9 + lv, k) - 0.5) * 0.08;
              const tone = 0.7 + h(id, 12 + lv, k) * 0.3;
              const p = at(s, top[k] + ht / 2, (h(id, 15 + lv, k) - 0.5) * 0.04);
              B.at('crate', p[0], p[2]).box(p[0], p[1], p[2], w, ht, 0.56, { yaw: yaw + (h(id, 18 + lv, k) - 0.5) * 0.05, whole: true, col: [tone, tone * 0.98, tone * 0.94], skip: lv ? ['bottom'] : [] });
              top[k] += ht;
            }
          }
        });
        // the steel columns, a striped guard round the foot of each
        const H = M.ceilOf(map);
        eachPillar(map, (x, z) => {
          B.at('column', x, z).box(x, H / 2, z, 0.34, H, 0.34, { m: 0.6, mv: 5.5, skip: ['top', 'bottom'] });
          B.at('guard', x, z).box(x, 0.5, z, 0.56, 1.0, 0.56, { m: 0.56, skip: ['bottom'] });
        });
        // the outside walls: roller shutters (a loading dock), red emergency lamps here and there, and aisle signs
        let dock = 0;
        for (const run of X.runs) {
          const outer = run.along === 'x' ? run.line < 0.5 || run.line > map.D - 0.5 : run.line < 0.5 || run.line > map.W - 0.5;
          const len = run.s1 - run.s0;
          if (outer && len >= 3.4 && h(run.id, 41) < 0.45) {
            const s = run.s0 + len / 2 + (h(run.id, 42) - 0.5) * Math.max(0, len - 3.4);
            if (!inHole(run, s, 1.6)) {
              const W = 2.9; const HT = 3.3;
              const yaw = faceYaw(run);
              const n = [run.n[0], 0, run.n[1]];
              const a = onFace(run, s - W / 2, 0, 0.012); const b = onFace(run, s + W / 2, 0, 0.012);
              const c = onFace(run, s + W / 2, HT, 0.012); const e = onFace(run, s - W / 2, HT, 0.012);
              const flip = run.along === 'x' ? run.n[1] < 0 : run.n[0] > 0;
              B.at('shutter', a[0], a[2]).quad([a, b, c, e], n, flip ? [[1, 0], [0, 0], [0, 1], [1, 1]] : [[0, 0], [1, 0], [1, 1], [0, 1]]);
              for (const sx of [-1, 1]) { const p = onFace(run, s + sx * (W / 2 + 0.05), HT / 2, 0.05); B.at('steel', p[0], p[2]).box(p[0], p[1], p[2], 0.1, HT, 0.1, { yaw }); }
              { const p = onFace(run, s, HT + 0.22, 0.17); B.at('steel', p[0], p[2]).box(p[0], p[1], p[2], W + 0.3, 0.44, 0.34, { yaw }); }
              plate(B, 'sign', run, s, HT + 0.75, 0.9, 0.45, 0.01, X.lib.aisleSigns().uv(12 + (dock++ % 4)));
              continue;
            }
          }
          if (len > 1.2 && h(run.id, 51) < 0.16) {
            const s = run.s0 + 0.4 + h(run.id, 52) * (len - 0.8);
            if (!inHole(run, s, 0.4)) {
              const p = onFace(run, s, 2.8, 0.04);
              B.at('steel', p[0], p[2]).box(p[0], p[1], p[2], 0.3, 0.12, 0.08, { yaw: faceYaw(run) });
              const q = onFace(run, s, 2.8, 0.085);
              B.at('lamp', q[0], q[2]).box(q[0], q[1] - 0.005, q[2], 0.24, 0.07, 0.01, { yaw: faceYaw(run) });
            }
          }
        }
        // aisle signs, hanging at the end of each row of racks (both sides of the sign)
        let aisle = 0;
        eachEdgeOf(map, M.KIND.shelf, (ax, x0, z0, len, id) => {
          const { cols } = map;
          const c = Math.floor((x0 + 0.01) / M.CELL); const r = Math.floor((z0 + 0.01) / M.CELL);
          const before = ax === 'x' ? c > 0 && map.wallH[id] === 1 && map.kindH[id - 1] === M.KIND.shelf && map.wallH[id - 1] === 1 : false;
          const beforeZ = ax === 'z' ? r > 0 && map.wallV[id - 500_000 - (cols + 1)] === 1 && map.kindV[id - 500_000 - (cols + 1)] === M.KIND.shelf : false;
          if (before || beforeZ) return;
          const y = H - 1.0; const k = aisle++ % 12;
          const uv = X.lib.aisleSigns().uv(k);
          const p0 = ax === 'x' ? [x0 + 0.02, y, z0] : [x0, y, z0 + 0.02];
          const w = 0.55; const hh = 0.28;
          const P = ax === 'x' ? (u, v) => [p0[0], p0[1] + v * hh, p0[2] + u * w] : (u, v) => [p0[0] + u * w, p0[1] + v * hh, p0[2]];
          const nrm = ax === 'x' ? [-1, 0, 0] : [0, 0, -1];
          B.at('sign', p0[0], p0[2]).quad([P(-0.5, -0.5), P(0.5, -0.5), P(0.5, 0.5), P(-0.5, 0.5)], nrm, [[uv[0], uv[1]], [uv[2], uv[1]], [uv[2], uv[3]], [uv[0], uv[3]]]);
          // (and the wire it hangs on)
          const t0 = [p0[0], y + hh / 2, p0[2]]; B.at('steel', t0[0], t0[2]).cyl(t0, [t0[0], H - 0.34, t0[2]], 0.006, { segs: 3 });
          void id;
        });
      },
    };
  },
  // what's lying about (boxes, stacks of boxes, crates, drums, cones, tubs): kinds from engine/objects.js KINDS (or its own: own), weighted; per: how many a
  // cell, on average (the path check takes away any that would cut something off)
  objects: { kinds: { box: 3, boxes: 2, crate: 2, drum: 1.5, cone: 1, tub: 1.5 }, per: 0.55 },
};
