// Bullis Craft — flowing water & lava, plus falling sand & gravel. Runs on ONE client (the "world host"),
// whose edits go through the server like any other block change, so everyone sees the same thing.
//
// Simplified Minecraft rules: liquid falls straight down, and spreads sideways (water up to 4 blocks,
// lava 2) only where it can't fall. Flowing liquid with nothing feeding it dries up. Lava touching
// water becomes obsidian (still lava) or cobblestone (flowing lava).

import { BLOCKS, AIR, WATER, LAVA, FLOWING_WATER, FLOWING_LAVA } from './blocks.js';

const FAMILY = BLOCKS.map((b) => b.liquid || null);
const FALLS = BLOCKS.map((b) => Boolean(b.falls));
const SOLID = BLOCKS.map((b) => b.solid);
const FRAGILE = BLOCKS.map((b) => Boolean(b.support)); // torches, redstone dust, levers… get washed away
const SOURCE = { water: WATER, lava: LAVA };
const FLOW = { water: FLOWING_WATER, lava: FLOWING_LAVA };
const MAX = { water: 4, lava: 2 };
const SIDES = [[1, 0], [-1, 0], [0, 1], [0, -1]];

export class FluidSim {
  constructor(world, commit) {
    this.world = world;
    this.commit = commit; // (edits: [x, y, z, id][]) => void
    this.levels = new Map(); // "x,y,z" -> distance from source (0 = falling column)
    this.queue = new Set();
    this.falling = new Set(); // sand/gravel that may need to drop
    this.t = 0;
    this.fallT = 0;
    this.lavaTurn = 0;
  }

  key(x, y, z) { return `${x},${y},${z}`; }

  replaceable(id) { return id === AIR || FRAGILE[id]; }

  /** A block changed: wake up any liquid around it. */
  notify(x, y, z) {
    const w = this.world;
    for (const [dx, dy, dz] of [[0, 0, 0], [1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) {
      const id = w.get(x + dx, y + dy, z + dz);
      if (FAMILY[id]) this.queue.add(this.key(x + dx, y + dy, z + dz));
      if (FALLS[id]) this.falling.add(this.key(x + dx, y + dy, z + dz));
    }
  }

  /** Sand and gravel with nothing solid under them drop one block every 0.05 s. */
  tickFalling(dt) {
    this.fallT += dt;
    if (this.fallT < 0.05 || !this.falling.size) return;
    this.fallT = 0;
    const w = this.world;
    const edits = new Map(); // planned this step, so a column of sand falls together
    const get = (x, y, z) => { const e = edits.get(this.key(x, y, z)); return e ? e[3] : w.get(x, y, z); };
    const set = (x, y, z, id) => edits.set(this.key(x, y, z), [x, y, z, id]);
    const work = [...this.falling].map((k) => k.split(',').map(Number)).sort((a, b) => a[1] - b[1]); // lowest first
    this.falling.clear();
    for (const [x, y, z] of work) {
      const id = get(x, y, z);
      if (!FALLS[id] || y <= 0 || SOLID[get(x, y - 1, z)]) continue;
      set(x, y, z, AIR); // falling onto a torch or into liquid replaces it
      set(x, y - 1, z, id);
      this.falling.add(this.key(x, y - 1, z));
      if (FALLS[get(x, y + 1, z)]) this.falling.add(this.key(x, y + 1, z));
    }
    const list = [...edits.values()].filter(([x, y, z, id]) => w.get(x, y, z) !== id);
    if (list.length) this.commit(list);
  }

  levelOf(x, y, z) {
    const id = this.world.get(x, y, z);
    const fam = FAMILY[id];
    if (!fam) return null;
    if (id === SOURCE[fam]) return -1;
    const l = this.levels.get(this.key(x, y, z));
    return l === undefined ? MAX[fam] : l; // unknown flow (e.g. host changed) can't feed others
  }

  tick(dt) {
    this.tickFalling(dt);
    this.t += dt;
    if (this.t < 0.25 || !this.queue.size) return;
    this.t = 0;
    this.lavaTurn = (this.lavaTurn + 1) % 4;
    const w = this.world;
    const edits = new Map();
    const set = (x, y, z, id) => { edits.set(this.key(x, y, z), [x, y, z, id]); };
    const work = [...this.queue];
    this.queue.clear();
    let budget = 400;
    for (const k of work) {
      if (budget-- <= 0) { this.queue.add(k); continue; }
      const [x, y, z] = k.split(',').map(Number);
      const id = w.get(x, y, z);
      const fam = FAMILY[id];
      if (!fam) { this.levels.delete(k); continue; }
      if (fam === 'lava' && this.lavaTurn) { this.queue.add(k); continue; } // lava is slow

      // Lava + water
      if (fam === 'lava') {
        const touchesWater = [[0, 1, 0], [1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1]]
          .some(([dx, dy, dz]) => FAMILY[w.get(x + dx, y + dy, z + dz)] === 'water');
        if (touchesWater) { set(x, y, z, id === LAVA ? 31 : 4); continue; }
      }

      let level;
      if (id === SOURCE[fam]) level = -1;
      else {
        // Still fed?
        if (FAMILY[w.get(x, y + 1, z)] === fam) level = 0;
        else {
          let best = Infinity;
          for (const [dx, dz] of SIDES) {
            const l = this.levelOf(x + dx, y, z + dz);
            if (l !== null && FAMILY[w.get(x + dx, y, z + dz)] === fam) {
              // Only liquid resting on something can feed sideways.
              const below = w.get(x + dx, y - 1, z + dz);
              if (l === -1 || !this.replaceable(below)) best = Math.min(best, l + 1);
            }
          }
          level = best;
        }
        if (level > MAX[fam]) {
          set(x, y, z, AIR);
          this.levels.delete(k);
          continue;
        }
        if (this.levels.get(k) !== level) {
          // Level changed (e.g. the source upstream vanished): neighbours must re-check, so
          // flowing cells can't keep "feeding" each other in a loop — they weaken until they dry up.
          const was = this.levels.get(k);
          this.levels.set(k, level);
          if (was !== undefined) for (const [dx, dz] of SIDES) if (FAMILY[w.get(x + dx, y, z + dz)] === fam) this.queue.add(this.key(x + dx, y, z + dz));
          if (was !== undefined && FAMILY[w.get(x, y - 1, z)] === fam) this.queue.add(this.key(x, y - 1, z));
        }
      }

      // Spread
      const below = w.get(x, y - 1, z);
      if (y > 0 && this.replaceable(below)) {
        set(x, y - 1, z, FLOW[fam]);
        this.levels.set(this.key(x, y - 1, z), 0);
      } else if (y > 0 && FAMILY[below] && FAMILY[below] !== fam) {
        set(x, y - 1, z, fam === 'water' ? (below === LAVA ? 31 : 4) : 4);
      } else if (level + 1 <= MAX[fam] && !FAMILY[below]) {
        for (const [dx, dz] of SIDES) {
          const n = w.get(x + dx, y, z + dz);
          if (this.replaceable(n)) {
            set(x + dx, y, z + dz, FLOW[fam]);
            this.levels.set(this.key(x + dx, y, z + dz), level + 1);
          }
        }
      }
    }
    if (edits.size) {
      const list = [...edits.values()].filter(([x, y, z, id]) => w.get(x, y, z) !== id);
      if (list.length) this.commit(list);
    }
  }
}
