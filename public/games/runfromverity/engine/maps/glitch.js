// Run from Verity — the map for The Glitch (an Event: engine/events.js, server/games/runfromverity/events.js). Never a
// round's level of its own (floorOnly): the round's map is this one instead. Pieces of every level, side by side, each
// built by that level's own layout (its own map: `sub`, kept on the piece), copied into one big grid; the seams
// between them knocked through in a few places. Then everything else (where everyone starts, the exit, the breakers:
// one in each piece while there are pieces left, the vault) is placed over the whole of it as on any map.
//
// map.tiles: [{ level, c0, r0, n, k, sub }] (not sent: every browser builds the same from the seed). A piece keeps its
// own look, decorations, objects, effects and sounds (the browser draws each from its sub map: glitchfx.js), and its
// own rules where it is: water, gas (maze.js defAt), his squeeze (maze.js wadeHim), the bot's ears and eyes (the
// server's glitchRules). map.seams: the edges between pieces that were knocked through.

import * as M from '../maze.js';
import { generate, CELL, DIRS, KIND, setWall, edgeIndex, buildRects } from '../maze.js';
import { MAPS, mapOf } from './index.js';

/**
 * How the pieces are laid out, by the Level size setting: [across, down, cells a side]. About 1.25 × a normal level's
 * floor (14², 18², 23² cells): 242, 400, 676. Every piece is on a corner (its level's railings, fences, roller doors
 * and blast doors go on its sides that are the whole map's outside: maze.js outsideSide). doors: doorways a seam (or
 * one more); keep: how far (m) its objects stay from a doorway.
 */
export const GLITCH = { small: [2, 1, 11], medium: [2, 2, 10], large: [2, 2, 13], doors: 3, keep: 1.0 };

/** Every level a piece can be (not the floor-only ones: the warehouse, this). */
const pool = () => Object.keys(MAPS).filter((id) => !MAPS[id].info.floorOnly);

const grid = (map) => GLITCH[map.size] || GLITCH.medium;

/** Which piece a cell's in (its index in map.tiles), or -1. */
export function pieceOf(map, c, r) {
  const T = map.tiles;
  if (!T) return -1;
  for (let k = 0; k < T.length; k++) { const t = T[k]; if (c >= t.c0 && c < t.c0 + t.n && r >= t.r0 && r < t.r0 + t.n) return k; }
  return -1;
}

/** Is this edge (cell c, r, side d) a seam between two pieces? */
export function seamEdge(map, c, r, d) {
  const a = pieceOf(map, c, r); const b = pieceOf(map, c + DIRS[d][0], r + DIRS[d][1]);
  return a >= 0 && b >= 0 && a !== b;
}

/**
 * The piece's own map, with the walls as they stand on the whole one (the seams knocked through, walls brought down
 * since): its decorations are built from it. Its own way out isn't there: the round's is, if it's in this piece.
 */
export function syncTile(map, t) {
  const s = t.sub; const n = t.n;
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      for (let d = 0; d < 4; d++) {
        const a = edgeIndex(map, t.c0 + c, t.r0 + r, d); const b = edgeIndex(s, c, r, d);
        (b.h ? s.wallH : s.wallV)[b.i] = (a.h ? map.wallH : map.wallV)[a.i];
        (b.h ? s.kindH : s.kindV)[b.i] = (a.h ? map.kindH : map.kindV)[a.i];
      }
    }
  }
  for (let r = 0; r <= n; r++) for (let c = 0; c <= n; c++) s.pillar[r * (n + 1) + c] = map.pillar[(t.r0 + r) * (map.cols + 1) + t.c0 + c];
  // (the round's way out, if it's in this piece: nothing of its level's hangs there, as on that level; not its own)
  const ex = map.exit;
  s.exit = ex && !ex.lift && pieceOf(map, ex.c, ex.r) === t.k ? { ...ex, c: ex.c - t.c0, r: ex.r - t.r0, x: ex.x - t.c0 * CELL, z: ex.z - t.r0 * CELL } : null;
  buildRects(s);
  return s;
}

/** The map's own say for a cell, by whichever piece it's in (key: 'breakerOk', 'vaultOk', 'liftOk', 'exitOk'). */
const ask = (key) => (map, c, r, d) => {
  const k = pieceOf(map, c, r);
  if (k < 0) return false;
  const t = map.tiles[k]; const f = mapOf(t.level).layout[key];
  return !f || f(t.sub, c - t.c0, r - t.r0, d);
};

export default {
  id: 'glitch',
  info: {
    id: 'glitch', num: '?', name: 'The Glitch', icon: '👾', color: '#39ffd2', floorOnly: true, rules: {},
    text: 'Pieces of two to four levels, stitched together into one. The seams don\'t hold still.',
    him: 'Several levels at once. Each piece has its own rules.',
    lore: 'Something tore. The Lobby runs straight into the sewers, the sewers into the Poolrooms, the Poolrooms into a shopping mall. None of it should touch. The seams flicker, and here and there the air itself has split open.',
    loreHim: 'Level after level, and none of them where they should be. It doesn\'t matter. You can still smell them.',
    announce: '👾 The Glitch. Levels that should never touch.',
  },
  layout: {
    // (the whole map's size: its pieces, side by side)
    dims(seed, opts) { const [tx, ty, n] = GLITCH[opts.size] || GLITCH.medium; return { cols: tx * n, rows: ty * n }; },
    build(map, X) {
      const { rnd, ri, opts, seed } = X;
      const [tx, ty, n] = grid(map);
      const { cols } = map;
      // which levels, in which order (a different mix every round: no level twice while there are others)
      const ids = pool();
      for (let i = ids.length - 1; i > 0; i--) { const j = ri(0, i); [ids[i], ids[j]] = [ids[j], ids[i]]; }
      const tiles = [];
      const deep = new Uint8Array(map.cols * map.rows);
      let anyDeep = false;
      for (let py = 0; py < ty; py++) {
        for (let px = 0; px < tx; px++) {
          const k = py * tx + px;
          const level = ids[k % ids.length];
          // (each piece built by its own level, from a seed of its own: the size it is, nothing placed on it but its objects)
          // (its sides that are the whole map's outside: its level's own things beyond the wall go only there)
          const outside = [py === 0, px === tx - 1, py === ty - 1, px === 0];
          const sub = generate(((seed * 2654435761) ^ Math.imul(k + 1, 0x9e3779b9)) >>> 0, { level, size: map.size === 'large' ? 'medium' : 'small', cols: n, rows: n, breakers: 0, darkness: opts.darkness, objects: opts.objects, outside });
          const t = { level, c0: px * n, r0: py * n, n, k };
          Object.defineProperty(t, 'sub', { value: sub, configurable: true, enumerable: false });
          tiles.push(t);
          // its cells: the light, the colours, the damp, the deep water
          for (let r = 0; r < n; r++) {
            for (let c = 0; c < n; c++) {
              const i = (t.r0 + r) * cols + t.c0 + c; const j = r * n + c;
              map.light[i] = sub.light[j]; map.flick[i] = sub.flick[j]; map.lamp[i] = sub.lamp[j]; map.tint[i] = sub.tint[j]; map.damp[i] = sub.damp[j];
              if (sub.deep && sub.deep[j]) { deep[i] = sub.deep[j]; anyDeep = true; }
              for (let d = 0; d < 4; d++) {
                const a = edgeIndex(map, t.c0 + c, t.r0 + r, d); const b = edgeIndex(sub, c, r, d);
                const on = (b.h ? sub.wallH : sub.wallV)[b.i];
                // (an edge on the seam: a plain wall, whatever either side had there, so far; the doorways come next)
                const seam = (d === 0 && r === 0 && py > 0) || (d === 2 && r === n - 1 && py < ty - 1) || (d === 3 && c === 0 && px > 0) || (d === 1 && c === n - 1 && px < tx - 1);
                if (seam) { (a.h ? map.wallH : map.wallV)[a.i] = 1; (a.h ? map.kindH : map.kindV)[a.i] = KIND.wall; continue; }
                (a.h ? map.wallH : map.wallV)[a.i] = on; (a.h ? map.kindH : map.kindV)[a.i] = (b.h ? sub.kindH : sub.kindV)[b.i];
              }
            }
          }
          for (let r = 0; r <= n; r++) for (let c = 0; c <= n; c++) if (sub.pillar[r * (n + 1) + c]) map.pillar[(t.r0 + r) * (cols + 1) + t.c0 + c] = 1;
          for (const rm of sub.rooms) map.rooms.push({ ...rm, c0: rm.c0 + t.c0, r0: rm.r0 + t.r0, piece: k });
        }
      }
      if (anyDeep) map.deep = deep;
      Object.defineProperty(map, 'tiles', { value: tiles, configurable: true, enumerable: false });
      // the seams: knocked through in a few places along each (never into deep water), as far apart as they'll go
      map.seams = [];
      const open = (c, r, d) => { setWall(map, c, r, d, 0); map.seams.push([c, r, d]); };
      // (somewhere either side could have a door: dry, and a plain wall on both pieces' maps, not the railing, a fence,
      // a roller door or a rack; not where either's level keeps a wall clear: its layout.seamOk, e.g. a conveyor)
      const plainOn = (c, r, d) => { const k = pieceOf(map, c, r); const t = tiles[k]; const ok = mapOf(t.level).layout.seamOk; return t.sub.wallH && M.edgeKind(t.sub, c - t.c0, r - t.r0, d) === KIND.wall && (!ok || ok(t.sub, c - t.c0, r - t.r0, d)); };
      const dry = (c, r) => !(map.deep && map.deep[r * cols + c]);
      for (let py = 0; py < ty; py++) {
        for (let px = 0; px < tx; px++) {
          for (const [d, ok] of [[1, px < tx - 1], [2, py < ty - 1]]) {
            if (!ok) continue;
            const cands = [];
            for (let s = 0; s < n; s++) {
              const c = d === 1 ? px * n + n - 1 : px * n + s; const r = d === 1 ? py * n + s : py * n + n - 1;
              if (dry(c, r) && dry(c + DIRS[d][0], r + DIRS[d][1]) && plainOn(c, r, d) && plainOn(c + DIRS[d][0], r + DIRS[d][1], (d + 2) % 4)) cands.push([c, r, s]);
            }
            const want = Math.min(GLITCH.doors + (rnd() < 0.5 ? 1 : 0), cands.length);
            const got = [];
            for (let tries = 0; got.length < want && tries < 60; tries++) {
              const p = cands[ri(0, cands.length - 1)];
              if (got.every((q) => Math.abs(q[2] - p[2]) >= Math.max(2, Math.floor(n / (want + 1))))) got.push(p);
            }
            for (const [c, r] of got) open(c, r, d);
          }
        }
      }
      // (a piece's own walls keep every cell of it reachable from its seams: every piece was whole on its own)
      return map.rooms.filter((rm) => !rm.hall && rm.w >= 2 && rm.h >= 2 && !rm.lift && !roomDeep(map, rm));
    },
    pieceOf: (map, c, r) => pieceOf(map, c, r),
    breakerOk: ask('breakerOk'),
    vaultOk: ask('vaultOk'),
    liftOk: ask('liftOk'),
    // (the way out: in a plain stretch of outer wall, never through a piece's railing or by its roller door, wherever
    // the piece's own level would allow it)
    exitOk: (map, c, r, d) => M.edgeKind(map, c, r, d) === KIND.wall && ask('exitOk')(map, c, r, d) && ask('seamOk')(map, c, r, d),
  },
  // the objects: each piece's own (as its level placed them), moved to where the piece is, but none in or by a seam's
  // doorway (it was a wall when its level put them there); the path check runs over the whole map again
  objects: {
    kinds: { box: 1 }, per: 0,
    get own() { return ownKinds(); },
    place(map) {
      const out = [];
      const near = (x, z) => (map.seams || []).some(([c, r, d]) => doorDist(c, r, d, x, z) < GLITCH.keep + 0.6);
      for (const t of map.tiles || []) {
        const own = (mapOf(t.level).objects || {}).own || {};
        for (const o of t.sub.objs || []) {
          const x = o.x + t.c0 * CELL; const z = o.z + t.r0 * CELL;
          if (!near(x, z)) out.push({ k: own[o.k] ? `${t.level}:${o.k}` : o.k, x, z, yaw: o.yaw || 0 });
        }
      }
      return out;
    },
  },
};

/** How far (x, z) is from a seam's doorway (cell c, r, side d: the opening, a cell wide, on the line between them). */
export function doorDist(c, r, d, x, z) {
  const [dx, dz] = DIRS[d];
  const mx = (c + 0.5 + dx / 2) * CELL; const mz = (r + 0.5 + dz / 2) * CELL; // (the opening's middle)
  const along = dx ? Math.abs(z - mz) : Math.abs(x - mx); const across = dx ? Math.abs(x - mx) : Math.abs(z - mz);
  return Math.hypot(Math.max(0, along - CELL / 2), across);
}

function roomDeep(map, rm) {
  if (!map.deep) return false;
  for (let r = rm.r0; r < rm.r0 + rm.h; r++) for (let c = rm.c0; c < rm.c0 + rm.w; c++) if (map.deep[r * map.cols + c]) return true;
  return false;
}

/** Every level's own object kinds, in one table, each as '<level>:<kind>' (two levels' shelves aren't the same shelves). */
let OWN = null;
function ownKinds() {
  if (OWN) return OWN;
  OWN = {};
  for (const id of pool()) { const o = MAPS[id].objects && MAPS[id].objects.own; if (o) for (const k of Object.keys(o)) OWN[`${id}:${k}`] = o[k]; }
  return OWN;
}
