// Run from Verity — 🧗 Parkour practice: the course and the moves, shared by the browser (it predicts your moves as
// you make them) and the server (it replays the very same inputs, frame by frame, and decides every paid jump).
//
// The course runs toward +z from z = 0: platforms inside x −8…8 and tops at y −2…14; the ground (y −12) ends a run.
// It's made from a seed one platform at a time, only with + − × ÷ and √ (which every browser and Node round the same
// way: no sin/cos/pow), so a seed is the same course everywhere. Endless: anything far behind everyone is dropped and
// made again from a checkpoint (every 64 platforms) if it's ever wanted. It starts very easy and gets steadily harder
// (longer gaps, small blocks, thin beams, ladders, bounce pads, moving and crumbling platforms) to its hardest by
// platform ~186; every 25th is a big rest platform. Every gap is kept inside what the jump can really do (reach): the
// bot below (botPair) and scripts/parkour-test.js prove it across thousands of platforms, at every difficulty.
//
// A frame of input: [mx, my, yaw, bits]: mx strafe (−1…1, + is right), my forward (−1…1), yaw (0 looks along −z, as
// the camera does), bits 1 jump, 2 sprint. 60 frames a second (PK.DT). The platform clock (moving platforms) is
// seconds since the instance's epoch, the same for everyone in it.
// Staff flight (the server strips it from anyone else): bit 4 flying, bit 8 down, and a 5th number, the camera's
// pitch (+ looks up). Flying, you go where the camera looks (W/S), sideways (A/D), up (jump) and down (bit 8), faster
// with sprint, ease to a stop when nothing's held, and pass through everything; the ground can't end it.

export const PK = {
  DT: 1 / 60,
  G: 24, // gravity (m/s²)
  JUMP: 7.6, // take-off speed: about 1.2 m up, 0.63 s in the air
  WALK: 4.3, SPRINT: 6.2, // (sprint never runs out)
  ACC: 50, AIR: 11, // how quickly you get to the speed you want: on your feet, in the air
  TERM: 30, // the fastest you fall
  R: 0.3, H: 1.8, EYE: 1.62, // you: 0.6 m across, 1.8 m tall
  CLIMB: 3.2, // up a ladder
  BOUNCE: 13.2, // a bounce pad sends you about 3.6 m up
  GROUND: -12, X: 8, YMIN: -2, YMAX: 14,
  CRUMBLE: 0.9, CRUMBLE_BACK: 3.0, // a crumbling platform goes 0.9 s after you land on it (for you), back 3 s later
  KNOCK_H: 7.5, KNOCK_V: 4.6, KNOCK_T: 0.35, // a punch: sideways speed, up speed, no steering for this long
  PUNCH_REACH: 2.1, PUNCH_COS: 0.45, PUNCH_CD: 0.45, // reach (m), how far off straight ahead (cos), the swing (s)
  REST: 25, // every 25th platform is a big rest one
  CK: 64, // a checkpoint every 64 platforms (to make freed ones again)
  EASY: 6, HARD: 186, // the first 6 are as easy as it gets; the hardest from about 186
  FLY: 16, FLY_FAST: 48, FLY_EASE: 0.1, // staff flight: m/s, m/s with sprint, the share of the way to it each frame
  FLY_X: 22, FLY_YMAX: 40, FLY_ZMIN: -20, // (flight stays inside the tube, above the ground, not far behind the start)
};

/** Pay for the n-th jump of a run ($1 for 1–9, $2 for 10–19, $3 for 20–29…: +$1 every 10, no top). */
export const payFor = (n) => 1 + Math.floor(Math.max(1, n) / 10);

/** How hard platform i is: 0 (the start) to 1 (from PK.HARD on). */
export const diff = (i) => (i < PK.EASY ? 0 : Math.min(1, (i - PK.EASY) / (PK.HARD - PK.EASY)));

// ------------------------------------------------------------------ numbers
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const r2 = (v) => Math.round(v * 100) / 100;
/** A seed's first state (an integer mix: the same everywhere). */
function hash(seed) {
  let h = (seed >>> 0) ^ 0x9e3779b9;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}
/** mulberry32 on g.r: [0, 1). Integer maths only. */
function rnd(g) {
  g.r = (g.r + 0x6d2b79f5) >>> 0;
  let t = g.r;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

/**
 * How far (m, sideways) a jump carries you before you come down to dy above where you took off: at a sprint from the
 * ground, or (bounce) straight up off a pad with nothing to start with (air control only). 0 if dy is too high.
 */
export function reach(dy, bounce = false) {
  const v = bounce ? PK.BOUNCE : PK.JUMP;
  const top = (v * v) / (2 * PK.G);
  if (dy > top * 0.92) return 0;
  const t = (v + Math.sqrt(v * v - 2 * PK.G * dy)) / PK.G;
  if (!bounce) return PK.SPRINT * 0.92 * t;
  const ta = PK.SPRINT / PK.AIR;
  return t < ta ? 0.5 * PK.AIR * t * t : 0.5 * PK.AIR * ta * ta + PK.SPRINT * (t - ta);
}
const JUMP_TOP = (PK.JUMP * PK.JUMP) / (2 * PK.G);
const BOUNCE_TOP = (PK.BOUNCE * PK.BOUNCE) / (2 * PK.G);

/** The gap between two footprints (axis-aligned, centres ax,az / bx,bz): 0 if they overlap. */
function footGap(ax, az, aw, ad, bx, bz, bw, bd) {
  const dx = Math.max(0, Math.abs(ax - bx) - (aw + bw) / 2);
  const dz = Math.max(0, Math.abs(az - bz) - (ad + bd) / 2);
  return Math.sqrt(dx * dx + dz * dz);
}
const ampX = (p) => (p.mv && p.mv.ax === 'x' ? p.mv.amp : 0);
const ampY = (p) => (p.mv && p.mv.ax === 'y' ? p.mv.amp : 0);
/** The widest the gap from a to b ever gets, wherever moving ones are along their way. */
function worstGap(a, b) {
  let worst = 0;
  const xa = ampX(a); const xb = ampX(b);
  for (const oa of xa ? [-xa, xa] : [0]) for (const ob of xb ? [-xb, xb] : [0]) worst = Math.max(worst, footGap(a.x + oa, a.z, a.w, a.d, b.x + ob, b.z, b.w, b.d));
  return worst;
}

// ------------------------------------------------------------------ the course
/**
 * A platform: { i, k (kind: start, block, small, beam, ladder, bounce, move, crumble), x, y (its top), z, w (across x),
 * d (along z), h (thickness), mv (a moving one: { ax: 'x' | 'y', amp, per, ph }), bounce, crumble, ladder (a pillar
 * with the ladder on its near, −z, face), rest (every 25th: its number) }.
 */
export class Course {
  constructor(seed) {
    this.seed = seed >>> 0;
    this.map = new Map();
    const p0 = { i: 0, k: 'start', x: 0, y: 0, z: 0, w: 5, d: 5, h: 0.6, mv: null, bounce: false, crumble: false, ladder: false, rest: 0 };
    this.head = { i: 0, r: hash(seed), prev: p0, hist: [p0] };
    this.ckpt = [cloneGen(this.head)];
    this.map.set(0, p0);
  }

  /** Platform i (made now if it's new, or made again from a checkpoint if it was freed). */
  get(i) {
    if (!(i >= 0)) return null;
    const have = this.map.get(i);
    if (have) return have;
    if (i > this.head.i) {
      while (this.head.i < i) this._next(this.head, true);
      return this.map.get(i);
    }
    const g = cloneGen(this.ckpt[Math.floor(i / PK.CK)]);
    this.map.set(g.i, g.prev);
    while (g.i < i) this._next(g, false);
    return this.map.get(i);
  }

  /** Free every platform outside these [lo, hi] ranges (the checkpoints stay: they're tiny). */
  keep(ranges) {
    for (const i of this.map.keys()) if (!ranges.some(([lo, hi]) => i >= lo && i <= hi)) this.map.delete(i);
  }

  _next(g, head) {
    const prev = g.prev; const i = g.i + 1; const d = diff(i); const R = () => rnd(g);
    const rest = i % PK.REST === 0;
    const afterBounce = prev.k === 'bounce';
    // what kind (rest ones and the first few are plain)
    let k = 'block';
    if (!rest && i >= 4) {
      const plain = afterBounce;
      const w = {
        block: 1,
        small: d >= 0.1 ? 0.5 * d : 0,
        beam: d >= 0.25 ? 0.45 * d : 0,
        ladder: !plain && d >= 0.18 && prev.k !== 'ladder' && !(prev.mv) && prev.y < PK.YMAX - 3.6 ? 0.16 : 0,
        bounce: !plain && d >= 0.3 && prev.y < PK.YMAX - 3.4 ? 0.15 : 0,
        move: !plain && d >= 0.4 ? 0.32 * d : 0,
        crumble: !plain && d >= 0.5 ? 0.3 * d : 0,
      };
      let sum = 0;
      for (const v of Object.values(w)) sum += v;
      let pick = R() * sum;
      for (const [kind, v] of Object.entries(w)) { if (pick < v) { k = kind; break; } pick -= v; }
    }
    // its size
    let w; let dd; let h = 0.5; let mv = null;
    if (rest) { w = 3.6; dd = 3.6; } else if (k === 'block') {
      const s = 3.0 - 1.8 * d;
      w = Math.max(1, Math.round((s + (R() - 0.5) * 0.6) * 10) / 10);
      dd = Math.max(1, Math.round((s + (R() - 0.5) * 0.6) * 10) / 10);
    } else if (k === 'small') { w = 0.6; dd = 0.6; h = 0.6; } else if (k === 'beam') { w = 0.35; dd = Math.round((2.4 + 2 * R()) * 10) / 10; h = 0.3; } else if (k === 'ladder') { w = 1.4; dd = 1.4; } else if (k === 'bounce') { w = 1.5; dd = 1.5; h = 0.35; } else if (k === 'move') {
      w = 1.7; dd = 1.7; h = 0.4;
      const per = r2(3.6 + 1.4 * R()); const ph = Math.round(R() * 1000) / 1000;
      mv = R() < 0.65 ? { ax: 'x', amp: r2(0.9 + 0.6 * R()), per, ph } : { ax: 'y', amp: r2(0.5 + 0.4 * R()), per, ph };
    } else { w = 1.3; dd = 1.3; h = 0.4; } // (crumble)
    // how far up or down
    const loPrev = prev.y - ampY(prev); // (the lowest you might take off from)
    // (no room to go up and down here, right by the bottom: it goes side to side instead)
    if (mv && mv.ax === 'y' && loPrev + 0.8 * JUMP_TOP - mv.amp < PK.YMIN + mv.amp + 0.3) mv = { ax: 'x', amp: r2(0.9 + (mv.amp - 0.5) * 1.5), per: mv.per, ph: mv.ph };
    const ay = mv && mv.ax === 'y' ? mv.amp : 0;
    const ax = mv && mv.ax === 'x' ? mv.amp : 0;
    let y;
    if (k === 'ladder') y = prev.y + r2(2.2 + 1.2 * R());
    else if (afterBounce) y = prev.y + r2(1.5 + 1.4 * R());
    else if (k === 'bounce') y = prev.y - r2(0.2 + 1.0 * R());
    else {
      const up = 0.25 + 0.6 * d; const down = -(0.3 + 1.5 * d);
      let dy = down + (up - down) * R();
      if (rest) dy = Math.min(dy, 0.3);
      if (prev.y > 9) dy -= 0.8;
      if (prev.y < 1) dy += 0.5;
      y = prev.y + clamp(dy, down, up);
    }
    y = clamp(y, PK.YMIN + ay, PK.YMAX - ay);
    if (k !== 'ladder') { // (never higher than the jump can really take you, at the worst moment of anything moving)
      const cap = afterBounce ? 0.85 * BOUNCE_TOP : 0.8 * JUMP_TOP;
      if (y + ay - loPrev > cap) y = loPrev + cap - ay;
      y = Math.max(y, PK.YMIN + ay);
    }
    y = r2(y);
    // how far across: the gap between the two footprints
    const rch = reach(y + ay - loPrev, afterBounce);
    let lo = 0.9 + 0.5 * d; let hi = Math.max(lo, Math.min(3.4, rch * (0.45 + 0.37 * d)));
    if (rest) hi = lo = 1 + 0.4 * d;
    if (afterBounce) { lo = 0.6; hi = Math.max(lo, Math.min(2.2, rch * 0.7)); }
    const gap = r2(lo + (hi - lo) * R());
    const lateral = (R() * 2 - 1) * (0.25 + 0.4 * d);
    const p = { i, k: rest ? 'block' : k, x: 0, y, z: 0, w, d: dd, h, mv, bounce: k === 'bounce', crumble: k === 'crumble', ladder: k === 'ladder', rest: rest ? i / PK.REST : 0 };
    if (k === 'ladder') {
      // a pillar right in front (0.15 m off the edge: you touch the ladder while still standing on the one before)
      const room = Math.max(0, Math.min(prev.w, w) - 0.9);
      p.x = r2(clamp(prev.x + (R() - 0.5) * room, -PK.X + w / 2, PK.X - w / 2));
      p.z = r2(prev.z + prev.d / 2 + 0.15 + dd / 2);
      p.h = r2(y - (prev.y - 0.8));
    } else {
      // (side to side movers go straight on, so they never slide over each other; beams and bounce pads line up: you run
      // along a beam and jump off its end, and come off a pad the way you went onto it)
      const line = ampX(prev) || ax ? 0 : prev.k === 'beam' || k === 'beam' || k === 'bounce' || afterBounce ? 0.15 : 0.7;
      let a = clamp(lateral - prev.x * 0.05, -line, line);
      let placed = false;
      for (let t = 0; t < 6 && !placed; t++) {
        place(p, prev, a, gap);
        placed = Math.abs(p.x) + w / 2 + ax <= PK.X && !g.hist.some((o) => o !== prev && clash(o, p));
        if (!placed) a = t < 3 ? -a * 0.6 : -Math.sign(prev.x || 1) * 0.3 * (t - 2);
      }
      if (!placed) { place(p, prev, 0, gap); p.x = r2(clamp(p.x, -PK.X + w / 2 + ax, PK.X - w / 2 - ax)); }
    }
    g.i = i; g.prev = p;
    g.hist.push(p);
    if (g.hist.length > 6) g.hist.shift();
    this.map.set(i, p);
    if (head && i % PK.CK === 0 && !this.ckpt[i / PK.CK]) this.ckpt[i / PK.CK] = cloneGen(g);
  }
}

function cloneGen(g) { return { i: g.i, r: g.r, prev: g.prev, hist: g.hist.slice() }; }

/** Put p at the gap from prev along (a, √(1 − a²)): the footprints' gap (at its widest) comes out as `gap`. */
function place(p, prev, a, gap) {
  const uz = Math.sqrt(1 - a * a);
  let lo = 0; let hi = 24;
  for (let k = 0; k < 32; k++) {
    const c = (lo + hi) / 2;
    p.x = prev.x + a * c; p.z = prev.z + uz * c;
    if (worstGap(prev, p) < gap) lo = c; else hi = c;
  }
  p.x = r2(prev.x + a * hi); p.z = r2(prev.z + uz * hi);
}

/** Would b sit in a's way (or a over b's head)? */
function clash(a, b) {
  const ax0 = a.x - a.w / 2 - ampX(a) - 0.4; const ax1 = a.x + a.w / 2 + ampX(a) + 0.4;
  const bx0 = b.x - b.w / 2 - ampX(b); const bx1 = b.x + b.w / 2 + ampX(b);
  if (ax1 <= bx0 || bx1 <= ax0) return false;
  if (a.z + a.d / 2 + 0.4 <= b.z - b.d / 2 || b.z + b.d / 2 <= a.z - a.d / 2 - 0.4) return false;
  const ab = a.y - a.h - ampY(a); const at = a.y + ampY(a) + 2.2;
  const bb = b.y - b.h - ampY(b); const bt = b.y + ampY(b) + 2.2;
  return at > bb && bt > ab;
}

/** Where platform p is at platform time t (seconds): out = { x0, x1, z0, z1, top, bot }. */
export function boxAt(p, t, out = {}) {
  let ox = 0; let oy = 0;
  if (p.mv) {
    const o = p.mv.amp * Math.sin(2 * Math.PI * (t / p.mv.per + p.mv.ph));
    if (p.mv.ax === 'x') ox = o; else oy = o;
  }
  out.x0 = p.x + ox - p.w / 2; out.x1 = p.x + ox + p.w / 2;
  out.z0 = p.z - p.d / 2; out.z1 = p.z + p.d / 2;
  out.top = p.y + oy; out.bot = p.y + oy - p.h;
  out.p = p;
  return out;
}

// ------------------------------------------------------------------ the moves
/** You, standing on the start (x, z: where on it). */
export function newState(x = 0, z = -1) {
  return { x, y: 0, z, vx: 0, vy: 0, vz: 0, g: 0, n: 0, t: 0, kn: 0, lad: 0, yaw: Math.PI, cr: {}, dead: 0, fly: 0 };
}
export function copyState(s) { return { ...s, cr: { ...s.cr } }; }
/** Gone (for you) right now? */
export function crumbled(s, i) {
  const c = s.cr[i];
  return c !== undefined && s.t - c > PK.CRUMBLE && s.t - c < PK.CRUMBLE + PK.CRUMBLE_BACK;
}

const POOL = []; let NB = 0;
const B1 = {}; const B2 = {};
const EPS = 1e-4;
function gather(course, s, tp) {
  NB = 0;
  for (let j = Math.max(0, s.n - 5); j <= s.n + 7; j++) {
    const p = course.get(j);
    if (!p || (p.crumble && crumbled(s, j))) continue;
    const b = boxAt(p, tp, POOL[NB] || (POOL[NB] = {}));
    b.top0 = p.mv ? boxAt(p, tp - PK.DT, B1).top : b.top; // (where its top was a frame ago: one coming up under you)
    NB++;
  }
}

/**
 * One frame (PK.DT) of you: input f = [mx, my, yaw, bits], tp the platform clock. Changes s; returns the index of a
 * platform you've just come down on (a bounce pad too, as you bounce off it), or −1.
 */
export function step(s, f, course, tp) {
  const dt = PK.DT;
  let mx = +f[0] || 0; let my = +f[1] || 0;
  const yaw = +f[2] || 0; const bits = f[3] | 0;
  const m = Math.sqrt(mx * mx + my * my);
  if (m > 1) { mx /= m; my /= m; }
  s.yaw = yaw; s.t += dt;
  const was = s.g;
  // carried by what you're standing on (from where it was at your last frame: a pause or a hitch carries you too)
  const tl = s.tp != null && s.tp < tp && tp - s.tp < 60 ? s.tp : tp - dt;
  s.tp = tp;
  if (bits & 4) return flyStep(s, mx, my, yaw, +f[4] || 0, bits, course);
  if (s.fly) { // (flight just ended: normal moves from here, at no more than a sprint, falling if nothing's under you)
    s.fly = 0;
    const h = Math.sqrt(s.vx * s.vx + s.vz * s.vz);
    if (h > PK.SPRINT) { s.vx *= PK.SPRINT / h; s.vz *= PK.SPRINT / h; }
    s.vy = clamp(s.vy, -PK.TERM, PK.JUMP);
  }
  if (s.g >= 0) {
    const p = course.get(s.g);
    if (p && p.mv) { boxAt(p, tl, B1); boxAt(p, tp, B2); s.x += B2.x0 - B1.x0; s.y += B2.top - B1.top; }
  }
  // where you want to go
  const sp = bits & 2 ? PK.SPRINT : PK.WALK;
  const sn = Math.sin(yaw); const cs = Math.cos(yaw);
  const wx = (-sn * my + cs * mx) * sp; const wz = (-cs * my - sn * mx) * sp;
  const ground = s.g >= 0;
  if (s.kn > 0) s.kn -= dt; // (knocked: no steering for a moment)
  else {
    const acc = (ground ? PK.ACC : m > 0.01 ? PK.AIR : PK.AIR * 0.25) * dt;
    let dx = wx - s.vx; let dz = wz - s.vz;
    const dl = Math.sqrt(dx * dx + dz * dz);
    if (dl > acc) { dx *= acc / dl; dz *= acc / dl; }
    s.vx += dx; s.vz += dz;
  }
  // jump, climb, fall
  if ((bits & 1) && ground && !s.lad) { s.vy = PK.JUMP; s.g = -1; } else if (s.lad && (my > 0.1 || (bits & 1))) s.vy = PK.CLIMB;
  else if (s.lad) s.vy = Math.max(s.vy - PK.G * dt, -1.5); // (holding on: a slow slide down)
  else s.vy = Math.max(s.vy - PK.G * dt, -PK.TERM);
  gather(course, s, tp);
  // across (x, then z), stopped by the sides of things
  const R = PK.R; const H = PK.H;
  let nx = s.x + s.vx * dt;
  for (let k = 0; k < NB; k++) {
    const b = POOL[k];
    if (!(s.y < b.top - EPS && s.y + H > b.bot && s.z + R > b.z0 && s.z - R < b.z1)) continue;
    if (s.vx > 0 && s.x + R <= b.x0 + EPS && nx + R > b.x0) { nx = b.x0 - R; s.vx = 0; } else if (s.vx < 0 && s.x - R >= b.x1 - EPS && nx - R < b.x1) { nx = b.x1 + R; s.vx = 0; }
  }
  s.x = nx;
  let nz = s.z + s.vz * dt;
  for (let k = 0; k < NB; k++) {
    const b = POOL[k];
    if (!(s.y < b.top - EPS && s.y + H > b.bot && s.x + R > b.x0 && s.x - R < b.x1)) continue;
    if (s.vz > 0 && s.z + R <= b.z0 + EPS && nz + R > b.z0) { nz = b.z0 - R; s.vz = 0; } else if (s.vz < 0 && s.z - R >= b.z1 - EPS && nz - R < b.z1) { nz = b.z1 + R; s.vz = 0; }
  }
  s.z = nz;
  // a ladder in front of you (its pillar's near face)
  s.lad = 0;
  for (let k = 0; k < NB; k++) {
    const b = POOL[k];
    if (b.p.ladder && Math.abs(s.z + R - b.z0) < 0.03 && s.x + R > b.x0 && s.x - R < b.x1 && s.y < b.top && s.y + H > b.bot) s.lad = 1;
  }
  // up and down: land on the highest top you come down through
  let ny = s.y + s.vy * dt;
  let land = null;
  if (s.vy <= 0) {
    for (let k = 0; k < NB; k++) {
      const b = POOL[k];
      if (s.x + R > b.x0 && s.x - R < b.x1 && s.z + R > b.z0 && s.z - R < b.z1 && s.y >= Math.min(b.top, b.top0) - 0.02 && ny <= b.top && (!land || b.top > land.top)) land = b;
    }
  } else {
    for (let k = 0; k < NB; k++) {
      const b = POOL[k];
      if (s.x + R > b.x0 && s.x - R < b.x1 && s.z + R > b.z0 && s.z - R < b.z1 && s.y + H <= b.bot + EPS && ny + H > b.bot) { ny = b.bot - H; s.vy = 0; }
    }
  }
  let ev = -1;
  if (land) {
    const p = land.p;
    s.y = land.top; s.n = p.i;
    if (p.bounce) { s.vy = PK.BOUNCE; s.g = -1; } else { s.vy = 0; s.g = p.i; }
    if (was !== p.i) {
      ev = p.i;
      if (p.crumble) { const c = s.cr[p.i]; if (c === undefined || s.t - c >= PK.CRUMBLE + PK.CRUMBLE_BACK) s.cr[p.i] = s.t; }
    }
  } else { s.y = ny; s.g = -1; }
  if (s.y <= PK.GROUND) s.dead = 1;
  // (forget crumbles long back)
  for (const key in s.cr) if (s.t - s.cr[key] > PK.CRUMBLE + PK.CRUMBLE_BACK + 1) delete s.cr[key];
  return ev;
}

/**
 * A frame of staff flight (step's bit 4): towards where the camera looks, easing in and out (a little acceleration,
 * a hover when nothing's held), through everything. s.n follows you along the course (the platforms near you, so the
 * course and the scenery keep being made ahead and behind, and you land properly when flight ends).
 */
function flyStep(s, mx, my, yaw, pitch, bits, course) {
  const dt = PK.DT;
  s.fly = 1; s.g = -1; s.lad = 0; s.kn = 0; s.dead = 0;
  const sp = bits & 2 ? PK.FLY_FAST : PK.FLY;
  const pt = clamp(pitch, -1.5, 1.5);
  const sn = Math.sin(yaw); const cs = Math.cos(yaw); const sp1 = Math.sin(pt); const cp = Math.cos(pt);
  let wx = -sn * cp * my + cs * mx; let wz = -cs * cp * my - sn * mx;
  let wy = sp1 * my + ((bits & 1) ? 1 : 0) - ((bits & 8) ? 1 : 0);
  const l = Math.sqrt(wx * wx + wy * wy + wz * wz);
  if (l > 1) { wx /= l; wy /= l; wz /= l; }
  const k = PK.FLY_EASE;
  s.vx += (wx * sp - s.vx) * k; s.vy += (wy * sp - s.vy) * k; s.vz += (wz * sp - s.vz) * k;
  s.x += s.vx * dt; s.y += s.vy * dt; s.z += s.vz * dt;
  if (s.x < -PK.FLY_X || s.x > PK.FLY_X) { s.x = clamp(s.x, -PK.FLY_X, PK.FLY_X); s.vx = 0; }
  if (s.y < PK.GROUND + 0.5 || s.y > PK.FLY_YMAX) { s.y = clamp(s.y, PK.GROUND + 0.5, PK.FLY_YMAX); s.vy = 0; }
  if (s.z < PK.FLY_ZMIN) { s.z = PK.FLY_ZMIN; s.vz = 0; }
  // (platforms only ever go on along +z: walk n to the last one that starts before you)
  let n = Math.max(0, s.n | 0);
  for (let c = 0; c < 400; c++) { const p = course.get(n + 1); if (p && p.z - p.d / 2 <= s.z) n++; else break; }
  for (let c = 0; c < 400 && n > 0; c++) { const p = course.get(n); if (p && p.z - p.d / 2 > s.z) n--; else break; }
  s.n = n;
  for (const key in s.cr) if (s.t - s.cr[key] > PK.CRUMBLE + PK.CRUMBLE_BACK + 1) delete s.cr[key];
  return -1;
}

/** A punch lands on s: knocked along (dx, dz) (a unit direction) and up. */
export function knock(s, dx, dz) {
  s.vx = dx * PK.KNOCK_H; s.vz = dz * PK.KNOCK_H;
  s.vy = Math.max(s.vy, PK.KNOCK_V);
  s.g = -1; s.lad = 0; s.kn = PK.KNOCK_T;
}

/** The way a yaw looks (on the ground): [x, z]. */
export const forward = (yaw) => [-Math.sin(yaw), -Math.cos(yaw)];

// ------------------------------------------------------------------ the bot (tests, and the proof every jump can be made)
/**
 * The input a careful player would give to get onto platform `ti` from where s is: run at a sprint straight at it,
 * jump at the very edge of what you're on, steer in the air to come down on its middle; walk into a ladder and climb.
 */
export function botFrame(s, course, tp, ti) {
  const T = course.get(ti);
  const tb = boxAt(T, tp, {});
  let tx = (tb.x0 + tb.x1) / 2; let tz = (tb.z0 + tb.z1) / 2;
  if (T.ladder && s.y < tb.top - 0.05) { tx = clamp(s.x, tb.x0 + 0.35, tb.x1 - 0.35); tz = tb.z0 + 1; }
  const dx = tx - s.x; const dz = tz - s.z;
  const dist = Math.sqrt(dx * dx + dz * dz);
  let yaw = Math.atan2(-dx, -dz);
  let my = 1; let jump = 0;
  if (s.g >= 0 && s.g !== ti && !T.ladder) {
    const G = boxAt(course.get(s.g), tp, {});
    // first along what you're on to its nearest point to it (the end of a beam), then off towards it
    const ins = G.p.mv ? 0.45 : 0.15; // (further in on a moving one)
    const wx = clamp(tx, Math.min(G.x0 + ins, (G.x0 + G.x1) / 2), Math.max(G.x1 - ins, (G.x0 + G.x1) / 2));
    const wz = clamp(tz, Math.min(G.z0 + ins, (G.z0 + G.z1) / 2), Math.max(G.z1 - ins, (G.z0 + G.z1) / 2));
    const go = ti * 1000 + s.g; // (once there, it's committed: no dithering back to it)
    if (s.botGo !== go && Math.sqrt((wx - s.x) * (wx - s.x) + (wz - s.z) * (wz - s.z)) > 0.8) { yaw = Math.atan2(-(wx - s.x), -(wz - s.z)); my = 1; } else {
      s.botGo = go;
      // only as fast as it takes to come down on its middle: how far to the edge, how long in the air
      const ux = dx / (dist || 1); const uz = dz / (dist || 1);
      let te = 99;
      if (ux > 1e-6) te = Math.min(te, (G.x1 + PK.R - s.x) / ux); else if (ux < -1e-6) te = Math.min(te, (G.x0 - PK.R - s.x) / ux);
      if (uz > 1e-6) te = Math.min(te, (G.z1 + PK.R - s.z) / uz); else if (uz < -1e-6) te = Math.min(te, (G.z0 - PK.R - s.z) / uz);
      const q = PK.JUMP * PK.JUMP + 2 * PK.G * (G.top - tb.top);
      const tf = (PK.JUMP + Math.sqrt(Math.max(0, q))) / PK.G;
      my = clamp((dist - Math.max(0, te)) / tf / PK.SPRINT, 0.25, 1);
    }
    // where this frame leaves you (the speed it gives you, the platform moving under you too): off it, and it's the
    // last moment to jump
    const sp = my * PK.SPRINT; const wvx = -Math.sin(yaw) * sp; const wvz = -Math.cos(yaw) * sp;
    let ax = wvx - s.vx; let az = wvz - s.vz; const al = Math.sqrt(ax * ax + az * az); const amax = PK.ACC * PK.DT;
    if (al > amax) { ax *= amax / al; az *= amax / al; }
    const G0 = boxAt(G.p, tp - PK.DT, {});
    const nx = s.x + (s.vx + ax) * PK.DT * 1.3 + (G.x0 - G0.x0); const nz = s.z + (s.vz + az) * PK.DT * 1.3;
    if (!(nx + PK.R > G.x0 && nx - PK.R < G.x1 && nz + PK.R > G.z0 && nz - PK.R < G.z1)) jump = 1;
  } else if (s.g < 0 && !T.ladder) {
    // in the air: the speed that puts you down on its middle (time till you're back down at its top)
    const q = s.vy * s.vy + 2 * PK.G * (s.y - tb.top);
    if (q >= 0) {
      const t = Math.max(0.05, (s.vy + Math.sqrt(q)) / PK.G);
      my = Math.min(1, dist / t / PK.SPRINT);
    }
  } else if (s.g === ti) my = Math.min(1, dist * 2);
  return [0, my, yaw, jump | 2];
}

/**
 * Can platform i be reached from a standstill on the one before it (the one before a bounce pad, and the pad then
 * takes you on to the next)? phase: when you set off (platform clock, s). → { ok, t } or { ok: false, why }.
 */
export function botPair(course, i, { phase = 0, maxT = 8 } = {}) {
  let a = i - 1;
  while (a > 0 && course.get(a).bounce) a--;
  const A = course.get(a);
  const targets = [];
  for (let j = a + 1; j <= i; j++) targets.push(j);
  if (course.get(i).bounce) targets.push(i + 1);
  const s = newState();
  const ab = boxAt(A, phase, {});
  const first = boxAt(course.get(targets[0]), phase, {});
  const cx = (ab.x0 + ab.x1) / 2; const cz = (ab.z0 + ab.z1) / 2;
  let ux = (first.x0 + first.x1) / 2 - cx; let uz = (first.z0 + first.z1) / 2 - cz;
  const ul = Math.sqrt(ux * ux + uz * uz) || 1; ux /= ul; uz /= ul;
  const back = course.get(targets[0]).ladder ? 0 : Math.abs(ux) * A.w / 2 + Math.abs(uz) * A.d / 2 - 0.05;
  s.x = clamp(cx - ux * back, ab.x0 + 0.01, ab.x1 - 0.01); s.z = clamp(cz - uz * back, ab.z0 + 0.01, ab.z1 - 0.01);
  s.y = ab.top; s.g = a; s.n = a;
  if (A.crumble) s.cr[a] = s.t; // (a crumbling one is already going: you only just landed on it)
  let ti = 0;
  for (let k = 0; k < maxT * 60; k++) {
    const tp = phase + k * PK.DT;
    const T = course.get(targets[ti]);
    const ev = step(s, botFrame(s, course, tp, T.i), course, tp);
    if (ev === T.i) {
      if (ti === targets.length - 1) return { ok: true, t: k * PK.DT };
      ti++;
    }
    if (s.dead || s.y < Math.min(A.y, T.y) - 5) return { ok: false, why: `fell short of ${T.i}` };
  }
  return { ok: false, why: `never got to ${targets[ti]}` };
}

/** The bot plays the course from platform `from` (standing on it) to `to` without stopping. → { ok, at, t }. */
export function botRun(course, from, to, phase = 0) {
  const s = newState();
  const A = course.get(from);
  const ab = boxAt(A, phase, {});
  s.x = (ab.x0 + ab.x1) / 2; s.z = (ab.z0 + ab.z1) / 2; s.y = ab.top; s.g = from; s.n = from;
  let ti = from + 1;
  for (let k = 0; k < (to - from) * 6 * 60; k++) {
    const tp = phase + k * PK.DT;
    const ev = step(s, botFrame(s, course, tp, ti), course, tp);
    if (ev === ti) { if (ti === to) return { ok: true, at: ti, t: k * PK.DT }; ti++; }
    if (s.dead) return { ok: false, at: ti, t: k * PK.DT };
  }
  return { ok: false, at: ti };
}
