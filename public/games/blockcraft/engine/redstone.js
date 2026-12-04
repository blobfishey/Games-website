// Bullis Craft — redstone. Like flowing water, it runs on ONE client (the "world host"), whose block
// changes go through the server, so everyone sees the same circuits.
//
// Simplified Java-edition rules:
//  • Power sources: redstone torches, levers, buttons (1 s), pressure plates (while something stands on
//    them), blocks of redstone, and repeaters (always output full strength).
//  • Dust carries a signal 15 blocks, losing 1 per block, and steps up/down one block. A line or end of
//    dust powers the block it points into; a lone dot powers all four sides. Dust also powers the block
//    it sits on.
//  • A torch, lever, button or plate strongly powers the block it's attached to (torch: the block above
//    it), which then powers dust next to it. Any powered block activates lamps, pistons, doors and TNT
//    next to it, and switches off a redstone torch standing on it (that's a NOT gate).
//  • Repeaters pass a signal one way after one tick and boost it back to 15.
//  • Pistons push up to 12 blocks; sticky pistons pull one back.

import { BLOCKS, AIR, TNT } from './blocks.js';

export const RS = {
  WIRE: 68, WIRE_ON: 69, TORCH: 70, TORCH_OFF: 71, LEVER: 72, LEVER_ON: 73, BUTTON: 74, BUTTON_ON: 75,
  PLATE: 76, PLATE_ON: 77, LAMP: 78, LAMP_ON: 79, BLOCK: 80, REPEATER: 81, PISTON: 200, STICKY: 206, HEAD: 212, DOOR: 218,
};
export const DIR6 = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
export const OPP6 = [1, 0, 3, 2, 5, 4];
export const DIR4 = [[1, 0], [0, 1], [-1, 0], [0, -1]]; // +x, +z, -x, -z

export const isWire = (id) => id === 68 || id === 69;
export const isRepeater = (id) => id >= 81 && id <= 88;
export const repeaterDir = (id) => (id - 81) >> 1;
export const repeaterOn = (id) => ((id - 81) & 1) === 1;
export const repeaterId = (dir, on) => 81 + dir * 2 + (on ? 1 : 0);
export const isPiston = (id) => id >= 200 && id <= 211;
export const isSticky = (id) => id >= 206 && id <= 211;
export const pistonFacing = (id) => (id - 200) % 6;
export const isHead = (id) => id >= 212 && id <= 217;
export const headFacing = (id) => id - 212;
export const isDoor = (id) => id >= 218 && id <= 233;
export const doorInfo = (id) => { const k = id - 218; return { dir: k >> 2, open: (k >> 1) & 1, upper: k & 1 }; };
export const doorId = (dir, open, upper) => 218 + dir * 4 + (open ? 2 : 0) + (upper ? 1 : 0);

/** Things that make power on their own (when "on"). */
const SOURCE_ON = new Set([70, 73, 75, 77, 80]);
/** Things dust visually/electrically connects to sideways. */
const CONNECTS = new Set([70, 71, 72, 73, 74, 75, 76, 77, 80]);
const OCC = BLOCKS.map((b) => b.shape === 'cube' && b.solid && (b.render === 'opaque' || b.render === 'emissive'));
const SOLID = BLOCKS.map((b) => b.solid);
const LIQUID = BLOCKS.map((b) => Boolean(b.liquid));
const SUPPORT = BLOCKS.map((b) => Boolean(b.support));
/** Cells the simulation tracks. */
export const PART = BLOCKS.map((b, id) => (id >= 68 && id <= 88) || isPiston(id) || isHead(id) || isDoor(id) || id === TNT);
const IMMOVABLE = new Set([12, 31, 34, 35, 67]); // bedrock, obsidian, crafting table, furnace, bed

/**
 * Dust connections at (x, y, z): 4-bit mask in DIR4 order, plus which of those climb up the side of the
 * neighbouring block. `get(x, y, z)` returns a block id.
 */
export function wireLinks(get, x, y, z) {
  let mask = 0; let up = 0;
  const aboveOpen = !OCC[get(x, y + 1, z)];
  for (let d = 0; d < 4; d++) {
    const [dx, dz] = DIR4[d];
    const n = get(x + dx, y, z + dz);
    if (isWire(n) || CONNECTS.has(n) || (isRepeater(n) && repeaterDir(n) % 2 === d % 2)) mask |= 1 << d;
    else if (OCC[n] && aboveOpen && isWire(get(x + dx, y + 1, z + dz))) { mask |= 1 << d; up |= 1 << d; } else if (!OCC[n] && isWire(get(x + dx, y - 1, z + dz))) mask |= 1 << d;
  }
  return { mask, up };
}

/** Does dust with this connection mask power the block on side d? */
export function wirePoints(mask, d) {
  if (mask === 0) return true; // a lone dot points everywhere
  const axis = d % 2 === 0 ? 0b0101 : 0b1010;
  return (mask & ~axis) === 0;
}

const key = (x, y, z) => `${x},${y},${z}`;
const unkey = (k) => k.split(',').map(Number);

export class Redstone {
  /**
   * @param world  the World
   * @param commit (edits: [x, y, z, id][]) => void
   * @param hooks  { entityOn(x, y, z) → bool, ignite(x, y, z), sound(name, x, y, z) }
   */
  constructor(world, commit, hooks) {
    this.world = world;
    this.commit = commit;
    this.hooks = hooks;
    this.parts = new Set();
    this.buttons = new Map(); // key -> seconds left pressed
    this.doorPower = new Map(); // key (lower half) -> last powered state
    this.history = new Map(); // torch key -> recent toggle times (burnout)
    this.burnt = new Map(); // torch key -> burnt out until (s)
    this.lit = new Set(); // TNT already lit
    this.t = 0;
    this.time = 0;
    this.scan();
  }

  /** Find every redstone part in the world (once, when this client becomes the world host). */
  scan() {
    const { W, H, D, data } = this.world;
    for (let y = 0; y < H; y++) {
      for (let z = 0; z < D; z++) {
        const row = (y * D + z) * W;
        for (let x = 0; x < W; x++) if (PART[data[row + x]] && data[row + x] !== TNT) this.parts.add(key(x, y, z));
      }
    }
  }

  /** A block changed: track it if it's a part, and re-check TNT next to power. */
  notify(x, y, z) {
    const w = this.world;
    for (const [dx, dy, dz] of [[0, 0, 0], ...DIR6]) {
      const id = w.get(x + dx, y + dy, z + dz);
      if (PART[id]) this.parts.add(key(x + dx, y + dy, z + dz));
    }
  }

  tick(dt) {
    this.t += dt;
    this.time += dt;
    if (this.t < 0.1) return;
    this.t = 0;
    if (!this.parts.size) return;
    this.step();
  }

  step() {
    const w = this.world;
    const edits = new Map();
    const at = (x, y, z) => { const e = edits.get(key(x, y, z)); return e ? e[3] : w.get(x, y, z); };
    const set = (x, y, z, id) => edits.set(key(x, y, z), [x, y, z, id]);
    const sound = (name, x, y, z) => this.hooks.sound && this.hooks.sound(name, x, y, z);

    // ---- 0. housekeeping: unsupported bits pop off, buttons time out, plates feel weight
    const parts = [];
    for (const k of this.parts) {
      const [x, y, z] = unkey(k);
      const id = w.get(x, y, z);
      if (!PART[id]) { this.parts.delete(k); this.buttons.delete(k); this.doorPower.delete(k); continue; }
      if (SUPPORT[id] && !SOLID[w.get(x, y - 1, z)]) { set(x, y, z, AIR); continue; }
      if (id === RS.BUTTON_ON) {
        const left = (this.buttons.has(k) ? this.buttons.get(k) : 1) - 0.1;
        if (left <= 0) { this.buttons.delete(k); set(x, y, z, RS.BUTTON); sound('bc-click', x, y, z); } else this.buttons.set(k, left);
      }
      if (id === RS.PLATE || id === RS.PLATE_ON) {
        const want = this.hooks.entityOn(x, y, z) ? RS.PLATE_ON : RS.PLATE;
        if (want !== id) { set(x, y, z, want); sound('bc-click', x, y, z); }
      }
      parts.push([x, y, z, k]);
    }

    // ---- 1. strongly powered blocks (attached to a source)
    const strong = new Set();
    for (const [x, y, z] of parts) {
      const id = at(x, y, z);
      if (id === RS.TORCH) strong.add(key(x, y + 1, z));
      else if (id === RS.LEVER_ON || id === RS.BUTTON_ON || id === RS.PLATE_ON) strong.add(key(x, y - 1, z));
      else if (isRepeater(id) && repeaterOn(id)) {
        const [dx, dz] = DIR4[repeaterDir(id)];
        if (OCC[at(x + dx, y, z + dz)]) strong.add(key(x + dx, y, z + dz));
      }
    }

    // ---- 2. dust: flood the signal outward, losing 1 per block
    const power = new Map();
    const queue = [];
    const seed = (k, s) => { if (s > (power.get(k) || 0)) { power.set(k, s); queue.push(k); } };
    const repeaterInto = (nx, ny, nz, x, y, z) => {
      const id = at(nx, ny, nz);
      if (!isRepeater(id) || !repeaterOn(id)) return false;
      const [dx, dz] = DIR4[repeaterDir(id)];
      return nx + dx === x && nz + dz === z && ny === y;
    };
    for (const [x, y, z, k] of parts) {
      if (!isWire(at(x, y, z))) continue;
      for (const [dx, dy, dz] of DIR6) {
        const nx = x + dx; const ny = y + dy; const nz = z + dz;
        const n = at(nx, ny, nz);
        if (n === RS.BLOCK) seed(k, 15);
        else if (dy === 0 && SOURCE_ON.has(n)) seed(k, 15);
        else if (dy === 0 && repeaterInto(nx, ny, nz, x, y, z)) seed(k, 15);
        else if (OCC[n] && strong.has(key(nx, ny, nz))) seed(k, 15);
      }
    }
    for (let q = 0; q < queue.length; q++) {
      const k = queue[q];
      const s = power.get(k);
      if (s <= 1) continue;
      const [x, y, z] = unkey(k);
      for (let d = 0; d < 4; d++) {
        const [dx, dz] = DIR4[d];
        for (const dy of [0, 1, -1]) {
          const nx = x + dx; const ny = y + dy; const nz = z + dz;
          if (!isWire(at(nx, ny, nz))) continue;
          // stepping up needs open air above us; stepping down needs the side cell open
          if (dy === 1 && (OCC[at(x, y + 1, z)] || !OCC[at(nx, y, nz)])) continue;
          if (dy === -1 && OCC[at(nx, y, nz)]) continue;
          seed(key(nx, ny, nz), s - 1);
        }
      }
    }

    // ---- 3. blocks powered by dust (the block under it, and what it points at)
    const weak = new Set();
    for (const [k, s] of power) {
      if (s <= 0) continue;
      const [x, y, z] = unkey(k);
      weak.add(key(x, y - 1, z));
      const { mask } = wireLinks(at, x, y, z);
      for (let d = 0; d < 4; d++) if (wirePoints(mask, d)) weak.add(key(x + DIR4[d][0], y, z + DIR4[d][1]));
    }
    const blockPowered = (x, y, z) => { const k = key(x, y, z); return strong.has(k) || weak.has(k) || at(x, y, z) === RS.BLOCK; };
    /** Is a lamp / piston / door / TNT at (x,y,z) receiving power from any side (except `skip`)? */
    const powered = (x, y, z, skip = -1) => {
      if (blockPowered(x, y, z)) return true;
      for (let f = 0; f < 6; f++) {
        if (f === skip) continue;
        const [dx, dy, dz] = DIR6[f];
        const nx = x + dx; const ny = y + dy; const nz = z + dz;
        const n = at(nx, ny, nz);
        if (n === RS.BLOCK || n === RS.LEVER_ON || n === RS.BUTTON_ON || n === RS.PLATE_ON) return true;
        if (n === RS.TORCH && !(dy === 1)) return true; // a torch doesn't power the block it stands on
        if (repeaterInto(nx, ny, nz, x, y, z)) return true;
        if (OCC[n] && blockPowered(nx, ny, nz)) return true;
      }
      return false;
    };

    // ---- 4. update every part
    const pistons = [];
    for (const [x, y, z, k] of parts) {
      const id = at(x, y, z);
      if (isWire(id)) {
        const want = (power.get(k) || 0) > 0 ? RS.WIRE_ON : RS.WIRE;
        if (want !== id) set(x, y, z, want);
      } else if (id === RS.LAMP || id === RS.LAMP_ON) {
        const want = powered(x, y, z) ? RS.LAMP_ON : RS.LAMP;
        if (want !== id) set(x, y, z, want);
      } else if (id === RS.TORCH || id === RS.TORCH_OFF) {
        const below = w.get(x, y - 1, z);
        let off = blockPowered(x, y - 1, z) || below === RS.BLOCK;
        if ((this.burnt.get(k) || 0) > this.time) off = true;
        const want = off ? RS.TORCH_OFF : RS.TORCH;
        if (want !== id) {
          // Burnout: a torch flickering more than 8 times in 3 s gives up for 5 s (stops runaway clocks).
          const h = (this.history.get(k) || []).filter((t) => this.time - t < 3);
          h.push(this.time);
          this.history.set(k, h);
          if (h.length > 8 && want === RS.TORCH) { this.burnt.set(k, this.time + 5); this.history.delete(k); sound('bc-sizzle', x, y, z); continue; }
          set(x, y, z, want);
        }
      } else if (isRepeater(id)) {
        const d = repeaterDir(id);
        const [dx, dz] = DIR4[d];
        const ix = x - dx; const iz = z - dz;
        const inId = at(ix, y, iz);
        const on = (isWire(inId) && (power.get(key(ix, y, iz)) || 0) > 0) || SOURCE_ON.has(inId)
          || repeaterInto(ix, y, iz, x, y, z) || (OCC[inId] && blockPowered(ix, y, iz));
        if (on !== repeaterOn(id)) set(x, y, z, repeaterId(d, on));
      } else if (id === TNT) {
        if (powered(x, y, z) && !this.lit.has(k)) { this.lit.add(k); this.hooks.ignite(x, y, z); }
        if (!powered(x, y, z)) this.lit.delete(k);
      } else if (isDoor(id)) {
        const info = doorInfo(id);
        if (info.upper) continue;
        const p = powered(x, y, z) || powered(x, y + 1, z);
        const last = this.doorPower.get(k) || false;
        if (p !== last) {
          this.doorPower.set(k, p);
          if (Boolean(info.open) !== p) {
            set(x, y, z, doorId(info.dir, p, 0));
            if (isDoor(w.get(x, y + 1, z))) set(x, y + 1, z, doorId(info.dir, p, 1));
            sound('bc-door', x, y, z);
          }
        }
      } else if (isPiston(id)) {
        pistons.push([x, y, z, id]);
      } else if (isHead(id)) {
        // A head with no piston behind it (e.g. the base was blown up) disappears.
        const [dx, dy, dz] = DIR6[headFacing(id)];
        const base = at(x - dx, y - dy, z - dz);
        if (!isPiston(base) || pistonFacing(base) !== headFacing(id)) set(x, y, z, AIR);
      }
    }

    // ---- 5. pistons (after everything else, since they move blocks)
    for (const [x, y, z, id] of pistons) {
      const f = pistonFacing(id);
      const [dx, dy, dz] = DIR6[f];
      const front = at(x + dx, y + dy, z + dz);
      const extended = isHead(front) && headFacing(front) === f;
      // Pistons ignore power coming in through their own face.
      const p = powered(x, y, z, f);
      if (p && !extended) {
        if (this.push(x, y, z, f, at, set)) sound('bc-piston', x, y, z);
      } else if (!p && extended) {
        set(x + dx, y + dy, z + dz, AIR);
        if (isSticky(id)) {
          const px = x + 2 * dx; const py = y + 2 * dy; const pz = z + 2 * dz;
          const pulled = at(px, py, pz);
          if (pulled !== AIR && SOLID[pulled] && !IMMOVABLE.has(pulled) && !isPiston(pulled) && !isHead(pulled) && !isDoor(pulled) && !LIQUID[pulled]) {
            set(x + dx, y + dy, z + dz, pulled);
            set(px, py, pz, AIR);
          }
        }
        sound('bc-piston', x, y, z);
      }
    }

    if (edits.size) {
      const list = [...edits.values()].filter(([x, y, z, id]) => w.inBounds(x, y, z) && w.get(x, y, z) !== id);
      if (list.length) this.commit(list);
    }
  }

  /** Push the line of blocks in front of a piston one step. Returns false if it can't move. */
  push(x, y, z, f, at, set) {
    const w = this.world;
    const [dx, dy, dz] = DIR6[f];
    const line = [];
    let cx = x + dx; let cy = y + dy; let cz = z + dz;
    for (;;) {
      if (!w.inBounds(cx, cy, cz)) return false;
      const id = at(cx, cy, cz);
      if (id === AIR || LIQUID[id] || !SOLID[id]) break; // space (fragile things like torches get crushed)
      if (IMMOVABLE.has(id) || isPiston(id) || isHead(id) || isDoor(id)) return false;
      line.push([cx, cy, cz, id]);
      if (line.length > 12) return false;
      cx += dx; cy += dy; cz += dz;
    }
    for (let i = line.length - 1; i >= 0; i--) {
      const [bx, by, bz, id] = line[i];
      set(bx + dx, by + dy, bz + dz, id);
    }
    set(x + dx, y + dy, z + dz, 212 + f);
    return true;
  }
}
