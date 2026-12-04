// Run from Verity — the map: Level 0, The Lobby. Its text and rules (info), how it's laid out (layout), what's in it
// besides its walls (props: decorations; objects: the things lying about that hiders can pick up, put down, throw and
// break) and anything that moves (fx). Registered in ./index.js; handoff/RFV-MAPS.md is the checklist for a new one.
// (Moved here unchanged from levels.js, maze.js LAYOUTS / generate and props.js BUILDERS.)

import { carveMaze, carveRoom, wallsOf, allReached, setWall, wallAt, inside, vnoise, DIRS } from '../maze.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export default {
  id: 'level0',
  info: {
    id: 'level0', num: '0', name: 'The Lobby', icon: '🟨', color: '#d9b84a',
    text: 'Mono-yellow wallpaper, damp carpet and the hum of the lights, forever in every direction. Rooms that never quite make sense, and stretches where the lights died.',
    him: 'The yellow and the hum. Loops of corridor to run them round, halls full of pillars, and dead zones where the lights died.',
    lore: 'One wrong step in the office and the walls went yellow. Damp carpet. The hum. Rooms that go on forever. Something came through after you, and it isn\'t the friendly ball any more. It\'s twenty-one feet of him, crawling, with his mouth hanging open.',
    loreHim: 'They left you. All of them. They slipped out of the office and into here, into the yellow and the hum, and they think you can\'t follow. You always follow. Ask me anything: I know everything. I know where they\'re hiding.',
    announce: '🟨 Level 0. The hum. The carpet is damp.',
  },
  // The original: a maze braided into loops, holes knocked through, rooms (the big ones pillar halls), wall stubs
  // standing on their own, then light (dim, flickering stretches and dead zones). Its own seeding (plainSeed), as it
  // always had.
  layout: {
    plainSeed: true,
    build(map, X) {
      const { cols, rows } = map; const { rnd, ri, opts, seed } = X;
      // 1. a maze (randomised depth-first search): every cell reachable
      carveMaze(map, rnd, ri);

      // 2. braid it: most dead ends open into a neighbour, so there are loops to run round
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const w = wallsOf(map, c, r);
          if (w.length < 3 || rnd() > 0.72) continue;
          const can = w.filter((d) => inside(map, c + DIRS[d][0], r + DIRS[d][1]));
          if (can.length) setWall(map, c, r, can[Math.floor(rnd() * can.length)], 0);
        }
      }
      // and knock a few more holes through
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          for (const d of [1, 2]) {
            if (inside(map, c + DIRS[d][0], r + DIRS[d][1]) && wallAt(map, c, r, d) && rnd() < 0.07) setWall(map, c, r, d, 0);
          }
        }
      }

      // 3. rooms: open rectangles; the big ones are pillar halls
      const area = cols * rows;
      const nRooms = Math.round(area / 34);
      for (let k = 0; k < nRooms; k++) {
        const big = k < Math.max(1, Math.round(area / 260));
        const w = big ? ri(4, 6) : ri(2, 4); const h = big ? ri(4, 6) : ri(2, 4);
        const c0 = ri(0, cols - w); const r0 = ri(0, rows - h);
        carveRoom(map, c0, r0, w, h);
        const room = { c0, r0, w, h, hall: big };
        map.rooms.push(room);
        if (big) {
          // pillars on the inside corners, every one or every other
          const every = rnd() < 0.5 ? 1 : 2;
          for (let r = r0 + 1; r < r0 + h; r++) {
            for (let c = c0 + 1; c < c0 + w; c++) {
              if ((c - c0) % every === 0 && (r - r0) % every === 0) map.pillar[r * (cols + 1) + c] = 1;
            }
          }
        } else if (w * h >= 6 && rnd() < 0.6) {
          // a wall standing on its own in the middle of the room (it can't cut a room this size in two)
          const c = ri(c0, c0 + w - 2); const r = ri(r0, r0 + h - 1);
          if (rnd() < 0.5) setWall(map, c, r, 1, 1); else if (r < r0 + h - 1) setWall(map, c, r, 2, 1);
        }
      }
      // free-standing wall stubs elsewhere, kept only if nothing gets cut off
      for (let k = 0; k < Math.round(area / 30); k++) {
        const c = ri(0, cols - 2); const r = ri(0, rows - 2); const d = rnd() < 0.5 ? 1 : 2;
        if (wallAt(map, c, r, d)) continue;
        setWall(map, c, r, d, 1);
        if (!allReached(map)) setWall(map, c, r, d, 0);
      }

      // 4. light: mostly lit, with dim, flickering stretches and dead zones where the panels died
      const dark = { normal: [0.27, 0.38], dim: [0.36, 0.5], dark: [0.48, 0.62] }[opts.darkness] || [0.27, 0.38];
      const ns = seed % 9973;
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const i = r * cols + c;
          const v = vnoise(c, r, 4.5, ns) * 0.7 + vnoise(c, r, 2, ns + 7) * 0.3;
          if (v < dark[0]) { map.light[i] = 0.03; map.flick[i] = rnd() < 0.12 ? 2 : 0; } else if (v < dark[1]) {
            map.light[i] = 0.42 + rnd() * 0.12; map.flick[i] = rnd() < 0.55 ? 1 : 0;
          } else {
            map.light[i] = rnd() < 0.04 ? 0.08 : 0.88 + rnd() * 0.17;
            map.flick[i] = map.light[i] < 0.1 ? 2 : rnd() < 0.05 ? 1 : 0;
          }
          const t = vnoise(c + 50, r + 50, 5, ns + 3);
          map.tint[i] = t > 0.72 ? 1 : t < 0.2 ? 2 : 0;
          map.damp[i] = clamp((vnoise(c + 90, r, 3, ns + 11) - 0.45) * 2.5, 0, 1);
        }
      }
      return map.rooms.filter((rm) => !rm.hall && rm.w >= 2 && rm.h >= 2); // (where they can start)
    },
  },
  // what's lying about (office leftovers: chairs, boxes, wet floor signs, bins): kinds from engine/objects.js KINDS (or its own: own), weighted; per: how many a
  // cell, on average (the path check takes away any that would cut something off)
  objects: { kinds: { chair: 2, box: 3, boxes: 1, sign: 1.5, bin: 1.5 }, per: 0.45 },
};
