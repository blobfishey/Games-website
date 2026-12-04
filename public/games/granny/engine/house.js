// Granny — the Crawford house. One description shared by the server (Granny's AI, line of sight, doors)
// and the browser (3D build, collisions). Plain data + geometry helpers: no DOM, no Three.js.
//
// Units are metres. x runs east, z runs south, y is up. The ground floor is at y = 0 and the upstairs
// floor at y = UP. A yaw of 0 looks north (−z); figures face the way their yaw looks.

export const W = 20;
export const D = 14;
export const CEIL = 2.9; // room height
export const UP = 3.2; // upstairs floor level
export const LEVEL_Y = [0, UP];
export const EYE = 1.62;
export const CROUCH_EYE = 1.08;
export const T_EXT = 0.24; // wall thickness
export const T_INT = 0.14;
export const DOOR_H = 2.1;
export const ARCH_H = 2.35;
export const SILL = 0.85;
export const WIN_TOP = 2.25;
export const REACH = 2.3; // how far you can reach doors, switches and pages
export const STAIRS = { x0: 8.0, x1: 9.2, zTop: 2.6, zBottom: 8.6, steps: 17 };

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// ------------------------------------------------------------------ rooms
// light: switchable ceiling fixtures. switch: point on the wall surface + the way it faces.
export const ROOMS = [
  {
    id: 'hall', name: 'Front hall', level: 0, x0: 8, z0: 0, x1: 12, z1: 14, floor: 'oak', wall: 'damaskGreen', wainscot: true,
    lights: [{ x: 10.6, z: 11.2, kind: 'lantern' }, { x: 10.6, z: 4.4, kind: 'lantern' }], switch: { x: 11.93, z: 13.25, nx: -1, nz: 0 },
  },
  {
    id: 'living', name: 'Living room', level: 0, x0: 0, z0: 7, x1: 8, z1: 14, floor: 'oak', wall: 'damaskRed',
    lights: [{ x: 4, z: 10.5, kind: 'chandelier' }], switch: { x: 7.93, z: 11.5, nx: -1, nz: 0 },
  },
  {
    id: 'dining', name: 'Dining room', level: 0, x0: 0, z0: 0, x1: 8, z1: 7, floor: 'oak', wall: 'stripe', wainscot: true,
    lights: [{ x: 4, z: 3.6, kind: 'chandelier' }], switch: { x: 7.93, z: 2.35, nx: -1, nz: 0 },
  },
  {
    id: 'kitchen', name: 'Kitchen', level: 0, x0: 12, z0: 0, x1: 20, z1: 7, floor: 'checker', wall: 'paintCream',
    lights: [{ x: 16, z: 3.6, kind: 'pendant' }], switch: { x: 12.07, z: 3.5, nx: 1, nz: 0 },
  },
  {
    id: 'office', name: "Granny's study", level: 0, x0: 12, z0: 7, x1: 20, z1: 14, floor: 'walnut', wall: 'navy', wainscot: true,
    lights: [{ x: 15.6, z: 10.5, kind: 'pendant' }], switch: { x: 12.07, z: 11.5, nx: 1, nz: 0 },
  },
  {
    id: 'upper', name: 'Upstairs hall', level: 1, x0: 8, z0: 0, x1: 12, z1: 14, floor: 'oak', wall: 'floral',
    lights: [{ x: 10.6, z: 4.4, kind: 'dome' }, { x: 10.6, z: 11.2, kind: 'dome' }], switch: { x: 8.07, z: 2.25, nx: 1, nz: 0 },
  },
  {
    id: 'master', name: "Granny's bedroom", level: 1, x0: 12, z0: 0, x1: 20, z1: 7, floor: 'carpetGrey', wall: 'paleBlue',
    lights: [{ x: 16, z: 3.5, kind: 'dome' }], switch: { x: 12.07, z: 5.3, nx: 1, nz: 0 },
  },
  {
    id: 'guest', name: 'Guest room', level: 1, x0: 12, z0: 7, x1: 20, z1: 14, floor: 'oak', wall: 'floralBeige',
    lights: [{ x: 16, z: 10.5, kind: 'pendant' }], switch: { x: 12.07, z: 11.5, nx: 1, nz: 0 },
  },
  {
    id: 'bath', name: 'Bathroom', level: 1, x0: 0, z0: 0, x1: 8, z1: 5, floor: 'hexTile', wall: 'tileWall',
    lights: [{ x: 4, z: 2.5, kind: 'dome' }], switch: { x: 7.93, z: 2.35, nx: -1, nz: 0 },
  },
  {
    id: 'spare', name: 'Spare room', level: 1, x0: 0, z0: 5, x1: 8, z1: 14, floor: 'oakDusty', wall: 'peeling',
    lights: [{ x: 4, z: 9.5, kind: 'bulb' }], switch: { x: 7.93, z: 11.5, nx: -1, nz: 0 },
  },
];
export const ROOM = Object.fromEntries(ROOMS.map((r) => [r.id, r]));

/** Small lights that stay on unless the power goes (they also make Granny visible near them). */
export const LAMPS = [
  { id: 'fire', l: 0, x: 0.95, y: 0.35, z: 10.5, color: [1, 0.42, 0.12], power: 7, range: 6, radius: 2.6, flicker: 'fire' },
  { id: 'nightlight', l: 1, x: 17.15, y: 0.9, z: 0.42, color: [1, 0.62, 0.32], power: 2.2, range: 4.5, radius: 2.2, flicker: 'soft' },
  { id: 'desklamp', l: 0, x: 16.8, y: 1.18, z: 10.45, color: [1, 0.78, 0.5], power: 5, range: 5, radius: 2.4, flicker: 'none' },
];

// ------------------------------------------------------------------ walls
// axis 'x': the wall runs along x at z = at. axis 'z': runs along z at x = at.
// open: { a, b, kind: 'door' | 'window' | 'arch', door?: id }
const ext = (l, axis, at, from, to, open) => ({ l, axis, at, from, to, t: T_EXT, ext: true, open });
const int = (l, axis, at, from, to, open) => ({ l, axis, at, from, to, t: T_INT, open });
const win = (a, b) => ({ a, b, kind: 'window' });
const door = (a, b, id) => ({ a, b, kind: 'door', door: id });

export const WALLS = [
  // ground floor
  ext(0, 'x', 0, 0, W, [win(1.6, 3.0), win(5.0, 6.4), win(13.6, 15.0), door(17.2, 18.2, 'back')]),
  ext(0, 'x', D, 0, W, [win(1.6, 3.0), win(5.0, 6.4), door(9.45, 10.55, 'front'), win(15.6, 17.0)]),
  ext(0, 'z', 0, 0, D, [win(2.8, 4.2), win(7.9, 9.1), win(12.0, 13.2)]),
  ext(0, 'z', W, 0, D, [win(2.8, 4.2), win(8.6, 10.0), win(11.6, 13.0)]),
  int(0, 'z', 8, 0, D, [door(0.8, 1.8, 'dining'), door(10.0, 11.0, 'living')]),
  int(0, 'z', 12, 0, D, [door(2.0, 3.0, 'kitchen'), door(10.0, 11.0, 'office')]),
  int(0, 'x', 7, 0, 8, [{ a: 3.0, b: 4.4, kind: 'arch' }]),
  int(0, 'x', 7, 12, W, [door(15.0, 16.0, 'study')]),
  // upstairs
  ext(1, 'x', 0, 0, W, [win(3.3, 4.3), win(15.3, 16.7)]),
  ext(1, 'x', D, 0, W, [win(3.0, 4.4), win(9.3, 10.7), win(15.6, 17.0)]),
  ext(1, 'z', 0, 0, D, [win(7.0, 8.4), win(11.0, 12.4)]),
  ext(1, 'z', W, 0, D, [win(1.5, 2.9), win(4.2, 5.6), win(8.6, 10.0), win(11.6, 13.0)]),
  int(1, 'z', 8, 0, D, [door(0.8, 1.8, 'bath'), door(10.0, 11.0, 'spare')]),
  int(1, 'z', 12, 0, D, [door(3.8, 4.8, 'master'), door(10.0, 11.0, 'guest')]),
  int(1, 'x', 5, 0, 8, [door(5.0, 6.0, 'bathSpare')]),
  int(1, 'x', 7, 12, W, [door(18.0, 19.0, 'adjoin')]),
];

/** Collision-only blockers (stair sides, railings, the porch edges). [x0, z0, x1, z1] per level. */
export const BLOCKERS = [
  { l: 0, rect: [8.0, 2.52, 9.2, 2.68], kind: 'stairEnd' }, // the high end of the stairs
  { l: 0, rect: [9.15, 2.6, 9.25, 7.9], kind: 'stairSide' }, // closet under the stairs + banister
  { l: 1, rect: [9.17, 2.6, 9.23, 8.6], kind: 'railing' },
  { l: 1, rect: [8.0, 8.57, 9.2, 8.63], kind: 'railing' },
  { l: 0, rect: [8.3, 14.1, 8.45, 15.8], kind: 'porch' },
  { l: 0, rect: [11.55, 14.1, 11.7, 15.8], kind: 'porch' },
  { l: 0, rect: [8.3, 15.7, 11.7, 15.85], kind: 'porch' },
];
export const PORCH = { x0: 8.45, x1: 11.55, z0: D, z1: 15.7 };
export const EXIT_Z = D + 0.45; // step past this (through the open front door) to escape

// ------------------------------------------------------------------ doors
// swing: which side of the wall the door opens into (−1 = toward lower z / x, +1 = higher).
export const DOORS = [
  { id: 'front', l: 0, axis: 'x', at: D, a: 9.45, b: 10.55, hinge: 'a', swing: -1, locked: 'exit', name: 'front door', startOpen: false },
  { id: 'back', l: 0, axis: 'x', at: 0, a: 17.2, b: 18.2, hinge: 'b', swing: 1, locked: 'jammed', name: 'back door', startOpen: false },
  { id: 'dining', l: 0, axis: 'z', at: 8, a: 0.8, b: 1.8, hinge: 'a', swing: -1, startOpen: true },
  { id: 'living', l: 0, axis: 'z', at: 8, a: 10.0, b: 11.0, hinge: 'b', swing: -1, startOpen: true },
  { id: 'kitchen', l: 0, axis: 'z', at: 12, a: 2.0, b: 3.0, hinge: 'a', swing: 1, startOpen: false },
  { id: 'office', l: 0, axis: 'z', at: 12, a: 10.0, b: 11.0, hinge: 'b', swing: 1, startOpen: false },
  { id: 'study', l: 0, axis: 'x', at: 7, a: 15.0, b: 16.0, hinge: 'a', swing: 1, startOpen: true },
  { id: 'bath', l: 1, axis: 'z', at: 8, a: 0.8, b: 1.8, hinge: 'a', swing: -1, startOpen: false },
  { id: 'spare', l: 1, axis: 'z', at: 8, a: 10.0, b: 11.0, hinge: 'b', swing: -1, startOpen: false },
  { id: 'master', l: 1, axis: 'z', at: 12, a: 3.8, b: 4.8, hinge: 'a', swing: 1, startOpen: false },
  { id: 'guest', l: 1, axis: 'z', at: 12, a: 10.0, b: 11.0, hinge: 'b', swing: 1, startOpen: true },
  { id: 'bathSpare', l: 1, axis: 'x', at: 5, a: 5.0, b: 6.0, hinge: 'a', swing: 1, startOpen: false },
  { id: 'adjoin', l: 1, axis: 'x', at: 7, a: 18.0, b: 19.0, hinge: 'b', swing: -1, startOpen: false },
];
export const DOOR = Object.fromEntries(DOORS.map((d) => [d.id, d]));

// -------------------------------------------------------------- furniture
// w × d is the model's own width × depth; r = quarter turns (0: its front faces +z/south, 1: east,
// 2: north, 3: west). walk: you can walk over it (rugs). solid: false = no collision.
const F = (t, l, x, z, w, d, h, r = 0, more = {}) => ({ t, l, x, z, w, d, h, r, ...more });
export const FURNITURE = [
  // front hall
  F('clock', 0, 11.75, 7.2, 0.55, 0.35, 2.15, 3),
  F('console', 0, 11.72, 4.8, 1.2, 0.4, 0.8, 3),
  F('coatrack', 0, 8.45, 13.45, 0.5, 0.5, 1.8, 0),
  F('bench', 0, 8.3, 12.0, 1.2, 0.42, 0.48, 1),
  F('rug', 0, 10.6, 11.0, 1.4, 3.6, 0.01, 0, { walk: true, pattern: 'runner' }),
  // living room
  F('fireplace', 0, 0.42, 10.5, 1.9, 0.6, 1.25, 1),
  F('sofa', 0, 3.6, 10.5, 2.2, 0.95, 0.85, 3),
  F('armchair', 0, 2.0, 8.3, 0.9, 0.9, 0.95, 0),
  F('armchair', 0, 2.0, 12.7, 0.9, 0.9, 0.95, 2),
  F('coffeetable', 0, 2.2, 10.5, 1.2, 0.6, 0.45, 1),
  F('piano', 0, 7.63, 8.4, 1.5, 0.6, 1.3, 3),
  F('bookshelf', 0, 7.75, 12.9, 1.0, 0.35, 2.0, 3),
  F('sidetable', 0, 5.6, 13.55, 0.5, 0.5, 0.6, 0, { lamp: true }),
  F('plant', 0, 6.9, 13.4, 0.5, 0.5, 1.3, 0),
  F('rug', 0, 2.4, 10.5, 3.0, 3.8, 0.01, 0, { walk: true, pattern: 'persian' }),
  // dining room
  F('diningtable', 0, 4.0, 3.6, 2.4, 1.1, 0.76, 0),
  F('chair', 0, 3.3, 2.6, 0.46, 0.46, 0.98, 0),
  F('chair', 0, 4.7, 2.6, 0.46, 0.46, 0.98, 0),
  F('chair', 0, 3.3, 4.6, 0.46, 0.46, 0.98, 2),
  F('chair', 0, 4.7, 4.6, 0.46, 0.46, 0.98, 2),
  F('chair', 0, 2.35, 3.6, 0.46, 0.46, 0.98, 1),
  F('chair', 0, 5.65, 3.6, 0.46, 0.46, 0.98, 3),
  F('sideboard', 0, 7.68, 4.5, 1.6, 0.45, 0.9, 3),
  F('cabinet', 0, 0.35, 5.8, 1.0, 0.45, 2.0, 1),
  F('rug', 0, 4.0, 3.6, 3.4, 2.4, 0.01, 0, { walk: true, pattern: 'persian2' }),
  // kitchen
  F('counter', 0, 14.56, 0.43, 4.98, 0.62, 0.92, 0, { sink: 14.3 }),
  F('uppercab', 0, 12.8, 0.3, 1.45, 0.35, 0.75, 0, { y: 1.45, solid: false }),
  F('uppercab', 0, 16.05, 0.3, 1.95, 0.35, 0.75, 0, { y: 1.45, solid: false }),
  F('fridge', 0, 19.48, 0.5, 0.78, 0.72, 1.85, 0),
  F('counter', 0, 19.57, 2.0, 1.4, 0.62, 0.92, 3),
  F('stove', 0, 19.55, 5.0, 0.76, 0.66, 0.92, 3),
  F('counter', 0, 19.57, 6.2, 1.4, 0.62, 0.92, 3),
  F('island', 0, 16.0, 3.6, 2.0, 1.0, 0.92, 0),
  F('stool', 0, 15.4, 4.45, 0.36, 0.36, 0.7, 2),
  F('stool', 0, 16.6, 4.45, 0.36, 0.36, 0.7, 2),
  // Granny's study
  F('desk', 0, 17.0, 11.0, 1.6, 0.8, 0.76, 1, { typewriter: true, lamp: true }),
  F('officechair', 0, 17.85, 11.0, 0.55, 0.55, 1.0, 3),
  F('bookshelf', 0, 13.0, 13.7, 1.0, 0.35, 2.1, 2),
  F('bookshelf', 0, 14.05, 13.7, 1.0, 0.35, 2.1, 2),
  F('bookshelf', 0, 18.35, 13.7, 1.0, 0.35, 2.1, 2),
  F('bookshelf', 0, 19.37, 13.7, 1.0, 0.35, 2.1, 2),
  F('filecab', 0, 12.37, 7.42, 0.5, 0.6, 1.3, 1),
  F('boxes', 0, 13.0, 12.5, 0.8, 0.6, 0.7, 0),
  F('armchair', 0, 19.3, 7.75, 0.9, 0.9, 0.95, 3),
  F('rug', 0, 16.4, 10.8, 3.0, 2.4, 0.01, 0, { walk: true, pattern: 'persian' }),
  // upstairs hall
  F('rug', 1, 10.6, 6.6, 1.1, 8.4, 0.01, 0, { walk: true, pattern: 'runner' }),
  F('sidetable', 1, 11.7, 7.5, 0.45, 0.45, 0.75, 3, { vase: true }),
  F('chest', 1, 9.0, 12.6, 1.0, 0.45, 0.5, 1),
  // Granny's bedroom
  F('hospitalbed', 1, 18.2, 1.21, 1.05, 2.15, 0.62, 0),
  F('ivstand', 1, 19.15, 0.6, 0.4, 0.4, 1.9, 0, { solid: false }),
  F('nightstand', 1, 17.15, 0.42, 0.5, 0.4, 0.6, 0, { nightlight: true, monitor: true }),
  F('wheelchair', 1, 16.4, 3.2, 0.65, 0.95, 0.95, 1),
  F('dresser', 1, 13.3, 0.37, 1.2, 0.48, 0.9, 0),
  F('wardrobe', 1, 12.38, 1.6, 1.2, 0.6, 2.0, 1),
  F('armchair', 1, 15.0, 6.2, 0.9, 0.9, 0.95, 2),
  F('rug', 1, 16.5, 3.6, 3.4, 2.6, 0.01, 0, { walk: true, pattern: 'plain' }),
  // guest room
  F('bed', 1, 18.6, 12.83, 1.6, 2.1, 0.6, 2),
  F('nightstand', 1, 17.3, 13.6, 0.45, 0.4, 0.6, 2, { lamp: true, receiver: true }),
  F('desk', 1, 13.0, 13.55, 1.2, 0.6, 0.76, 2, { notebook: true }),
  F('chair', 1, 13.0, 12.8, 0.46, 0.46, 0.98, 0),
  F('dresser', 1, 15.6, 7.37, 1.2, 0.48, 0.9, 0),
  F('suitcase', 1, 14.6, 9.4, 0.7, 0.45, 0.25, 1),
  F('rug', 1, 16.0, 10.8, 3.0, 2.4, 0.01, 0, { walk: true, pattern: 'persian2' }),
  // bathroom
  F('bathtub', 1, 0.6, 1.3, 0.8, 1.7, 0.62, 0),
  F('toilet', 1, 0.48, 3.9, 0.45, 0.7, 0.8, 1),
  F('vanity', 1, 2.5, 4.6, 1.0, 0.5, 0.86, 2),
  // spare room
  F('sheeted', 1, 2.2, 9.8, 1.9, 0.9, 0.95, 0, { shape: 'sofa' }),
  F('sheeted', 1, 5.3, 7.4, 0.9, 0.9, 1.15, 0, { shape: 'chair' }),
  F('sheeted', 1, 0.45, 13.1, 1.3, 0.6, 1.85, 1, { shape: 'tall' }),
  F('boxes', 1, 6.8, 12.9, 0.9, 0.7, 0.75, 0),
  F('boxes', 1, 3.6, 5.75, 0.8, 0.6, 0.6, 0),
  F('rockingchair', 1, 6.2, 9.0, 0.6, 0.9, 1.05, 2),
  F('dressform', 1, 1.2, 6.3, 0.45, 0.45, 1.6, 1),
  F('mirrorstand', 1, 7.55, 6.2, 0.7, 0.08, 1.6, 3, { solid: false }),
];

/** Pictures and mirrors on the walls (no collision). r = the way they face. y = centre height. */
export const DECOR = [
  { t: 'painting', l: 0, x: 8.08, y: 1.65, z: 12.0, r: 1, w: 0.7, h: 0.9, style: 'landscape' },
  { t: 'painting', l: 0, x: 11.92, y: 1.7, z: 9.7, r: 3, w: 0.8, h: 1.0, style: 'portrait' },
  { t: 'painting', l: 0, x: 0.73, y: 1.95, z: 10.5, r: 1, w: 0.85, h: 1.05, style: 'granny' },
  { t: 'painting', l: 0, x: 4.0, y: 1.75, z: 0.13, r: 0, w: 1.2, h: 0.8, style: 'sea' },
  { t: 'painting', l: 0, x: 12.08, y: 1.7, z: 8.7, r: 1, w: 0.6, h: 0.85, style: 'cover' },
  { t: 'painting', l: 0, x: 12.08, y: 1.7, z: 12.6, r: 1, w: 0.6, h: 0.85, style: 'cover2' },
  { t: 'painting', l: 1, x: 11.92, y: 1.65, z: 9.4, r: 3, w: 0.7, h: 0.9, style: 'landscape' },
  { t: 'mirror', l: 1, x: 13.3, y: 1.55, z: 0.13, r: 0, w: 0.75, h: 0.95 },
  { t: 'painting', l: 1, x: 12.08, y: 1.65, z: 8.4, r: 1, w: 0.8, h: 0.6, style: 'sea' },
  { t: 'mirror', l: 1, x: 2.5, y: 1.55, z: 4.92, r: 2, w: 0.7, h: 0.85 },
  { t: 'painting', l: 1, x: 0.13, y: 1.6, z: 9.6, r: 1, w: 0.7, h: 0.9, style: 'portrait' },
];

// ------------------------------------------------------- items + places
/** Where pages and batteries can turn up (y is above that storey's floor). */
export const SPAWNS = [
  { room: 'hall', l: 0, x: 11.72, y: 0.81, z: 4.6 },
  { room: 'hall', l: 0, x: 8.3, y: 0.49, z: 12.2 },
  { room: 'hall', l: 0, x: 11.2, y: 0.01, z: 8.3 },
  { room: 'living', l: 0, x: 2.2, y: 0.46, z: 10.3 },
  { room: 'living', l: 0, x: 7.63, y: 1.31, z: 8.2 },
  { room: 'living', l: 0, x: 5.6, y: 0.61, z: 13.5 },
  { room: 'living', l: 0, x: 3.45, y: 0.47, z: 11.2 },
  { room: 'living', l: 0, x: 0.6, y: 1.27, z: 10.9 },
  { room: 'dining', l: 0, x: 3.5, y: 0.77, z: 3.4 },
  { room: 'dining', l: 0, x: 4.8, y: 0.77, z: 3.85 },
  { room: 'dining', l: 0, x: 7.68, y: 0.91, z: 4.2 },
  { room: 'dining', l: 0, x: 1.2, y: 0.01, z: 6.2 },
  { room: 'kitchen', l: 0, x: 12.6, y: 0.93, z: 0.45 },
  { room: 'kitchen', l: 0, x: 16.5, y: 0.93, z: 0.45 },
  { room: 'kitchen', l: 0, x: 16.3, y: 0.93, z: 3.5 },
  { room: 'kitchen', l: 0, x: 19.57, y: 0.93, z: 6.2 },
  { room: 'kitchen', l: 0, x: 13.4, y: 0.01, z: 5.6 },
  { room: 'office', l: 0, x: 16.85, y: 0.77, z: 11.35 },
  { room: 'office', l: 0, x: 12.37, y: 1.31, z: 7.42 },
  { room: 'office', l: 0, x: 13.0, y: 0.71, z: 12.5 },
  { room: 'office', l: 0, x: 19.25, y: 0.46, z: 7.75 },
  { room: 'office', l: 0, x: 14.4, y: 0.01, z: 9.0 },
  { room: 'upper', l: 1, x: 11.7, y: 0.76, z: 7.5 },
  { room: 'upper', l: 1, x: 9.0, y: 0.51, z: 12.6 },
  { room: 'upper', l: 1, x: 8.7, y: 0.01, z: 1.3 },
  { room: 'master', l: 1, x: 17.15, y: 0.61, z: 0.42 },
  { room: 'master', l: 1, x: 13.3, y: 0.91, z: 0.37 },
  { room: 'master', l: 1, x: 18.2, y: 0.63, z: 2.0 },
  { room: 'master', l: 1, x: 16.45, y: 0.5, z: 3.2 },
  { room: 'master', l: 1, x: 19.2, y: 0.01, z: 5.0 },
  { room: 'guest', l: 1, x: 13.1, y: 0.77, z: 13.5 },
  { room: 'guest', l: 1, x: 18.9, y: 0.61, z: 12.3 },
  { room: 'guest', l: 1, x: 15.6, y: 0.91, z: 7.37 },
  { room: 'guest', l: 1, x: 14.6, y: 0.26, z: 9.4 },
  { room: 'bath', l: 1, x: 2.5, y: 0.87, z: 4.55 },
  { room: 'bath', l: 1, x: 0.6, y: 0.2, z: 1.4 },
  { room: 'bath', l: 1, x: 3.6, y: 0.01, z: 1.6 },
  { room: 'spare', l: 1, x: 6.8, y: 0.76, z: 12.9 },
  { room: 'spare', l: 1, x: 2.2, y: 0.96, z: 9.8 },
  { room: 'spare', l: 1, x: 6.2, y: 0.46, z: 9.0 },
  { room: 'spare', l: 1, x: 4.2, y: 0.01, z: 11.6 },
  { room: 'spare', l: 1, x: 3.6, y: 0.61, z: 5.75 },
].map((s, id) => ({ id, ...s }));

export const STARTS = [
  { x: 10.2, z: 12.6 }, { x: 11.0, z: 12.6 }, { x: 9.6, z: 13.1 }, { x: 10.6, z: 13.2 },
  { x: 11.3, z: 13.3 }, { x: 9.8, z: 12.0 }, { x: 10.6, z: 11.9 }, { x: 11.3, z: 11.9 },
];

/**
 * Hiding places. enter: where you stand to get in (and get out); eye: where your eyes are inside (y above the
 * floor); yaw: the way you face inside; view: how it looks from in there. watch: true if you can still see out
 * well enough to keep her frozen (under a bed you can; inside a wardrobe you can't — she moves right past you).
 */
export const HIDES = [
  { id: 'wardrobe', name: 'wardrobe', l: 1, enter: { x: 13.2, z: 1.6 }, eye: { x: 12.42, y: 1.56, z: 1.6 }, yaw: -Math.PI / 2, view: 'slats', watch: false },
  { id: 'closet', name: 'closet under the stairs', l: 0, enter: { x: 9.8, z: 4.4 }, eye: { x: 9.17, y: 1.42, z: 4.4 }, yaw: -Math.PI / 2, view: 'crack', watch: false }, // eye right behind the door (the camera's near plane clips it)
  { id: 'sheeted', name: 'covered wardrobe', l: 1, enter: { x: 1.25, z: 13.1 }, eye: { x: 0.45, y: 1.5, z: 13.1 }, yaw: -Math.PI / 2, view: 'sheet', watch: false },
  { id: 'bed', name: 'guest bed', l: 1, enter: { x: 18.6, z: 11.3 }, eye: { x: 18.6, y: 0.17, z: 12.3 }, yaw: 0, view: 'bed', watch: true },
];
export const HIDE = Object.fromEntries(HIDES.map((h) => [h.id, h]));

/** Granny in her bed (lying with her head to the north), and where she stands when she gets up. */
export const BED = { l: 1, x: 18.2, z: 1.3, y: 0.68, yaw: 0 };
export const BED_SIDE = { l: 1, x: 17.25, z: 1.85 };
/** Places she likes to wait. face: the way she looks. */
export const LURKS = [
  { l: 1, x: 8.6, z: 2.1, face: [0, 1], pose: 'stand' }, // the top of the stairs, looking down
  { l: 1, x: 18.2, z: 1.3, pose: 'bed' }, // back in bed as if nothing happened
  { l: 0, x: 0.5, z: 0.5, face: [-1, -1], pose: 'wall' }, // dining room corner
  { l: 1, x: 7.55, z: 13.55, face: [1, 1], pose: 'wall' }, // spare room corner
  { l: 0, x: 19.55, z: 13.2, face: [1, 1], pose: 'wall' }, // office corner
  { l: 1, x: 10.6, z: 13.5, face: [0, -1], pose: 'stand' }, // end of the upstairs hall
  { l: 0, x: 7.4, z: 9.6, face: [-1, 0], pose: 'stand' }, // beside the piano
  { l: 0, x: 18.6, z: 6.4, face: [0, -1], pose: 'stand' }, // kitchen, by the stove
  { l: 1, x: 3.5, z: 2.5, face: [-1, 0], pose: 'stand' }, // bathroom
];

// ------------------------------------------------------------ the pages
/** Pages torn out of Granny's diary (original writing for this game). */
export const PAGES = [
  'They think I can\'t get out of bed. I let them think it. Stillness is the easiest lie I have ever told.',
  'Every night I count the steps on the staircase. Seventeen. I know which ones creak, so I never stand on them.',
  'The nurse leaves at nine. After that, the house belongs to me again.',
  'If you are reading this, you are standing in my house. I wonder which room you\'re in.',
  'I practised the empty stare for weeks. Eyes soft. Mouth slack. Never blink when they lean close.',
  'My grandchildren used to visit on Sundays. They stopped coming. I still set the table for them.',
  'Fifty years in this house. I know where every shadow falls. You only know where your flashlight points.',
  'I tore these pages out so nobody could read them all at once. Now look at you, collecting them.',
  'When someone is looking at me, I become furniture. When they look away, I become myself.',
  'The storm helps. Thunder covers the sound of bare feet on old floorboards.',
  'I left these pages for whoever came looking. I wanted to see how far you would get.',
  'Don\'t turn around. Not yet.',
  'The baby monitor in the guest room picks up everything. Even when I\'m out of bed. Especially then.',
  'Light is the only thing in this house I can\'t argue with. So I wait for it to go out.',
];

// ---------------------------------------------------------- geometry
export const levelOf = (y) => (y > UP / 2 ? 1 : 0);
export const onStairs = (x, z) => x > STAIRS.x0 && x < STAIRS.x1 && z > STAIRS.zTop && z < STAIRS.zBottom;
/** Height of the stairs (treated as a smooth ramp for walking) at z. */
export const stairHeight = (z) => clamp((STAIRS.zBottom - z) / (STAIRS.zBottom - STAIRS.zTop), 0, 1) * UP;
/** The floor height under (x, z) for someone currently at height y. */
export const groundAt = (x, z, y) => (onStairs(x, z) ? stairHeight(z) : LEVEL_Y[levelOf(y)]);

export function roomAt(level, x, z) {
  for (const r of ROOMS) if (r.level === level && x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1) return r;
  return null;
}

/** World-space footprint [x0, z0, x1, z1] of a piece of furniture (quarter turns swap w/d). */
export function footprint(f) {
  const odd = f.r % 2 === 1;
  const hw = (odd ? f.d : f.w) / 2; const hd = (odd ? f.w : f.d) / 2;
  return [f.x - hw, f.z - hd, f.x + hw, f.z + hd];
}

/** Solid pieces of a wall along its own axis: [a, b, y0, y1] (above doors, below windows, …). */
export function wallPieces(w) {
  const top = w.h ?? CEIL;
  const opens = (w.open || []).slice().sort((p, q) => p.a - q.a);
  const out = [];
  let cur = w.from;
  for (const o of opens) {
    if (o.a > cur) out.push([cur, o.a, 0, top]);
    const oTop = o.kind === 'window' ? WIN_TOP : o.kind === 'arch' ? ARCH_H : DOOR_H;
    out.push([o.a, o.b, oTop, top]);
    if (o.kind === 'window') out.push([o.a, o.b, 0, SILL]);
    cur = o.b;
  }
  if (cur < w.to) out.push([cur, w.to, 0, top]);
  return out;
}

const rectAlong = (w, a, b, t = w.t) => (w.axis === 'x' ? [a, w.at - t / 2, b, w.at + t / 2] : [w.at - t / 2, a, w.at + t / 2, b]);
const boxAlong = (w, a, b, y0, y1, t = w.t) => {
  const Y = LEVEL_Y[w.l];
  return w.axis === 'x' ? [a, Y + y0, w.at - t / 2, b, Y + y1, w.at + t / 2] : [w.at - t / 2, Y + y0, a, w.at + t / 2, Y + y1, b];
};

/** 2D blockers per level ([x0, z0, x1, z1] lists): walls (doorways left open), furniture, stairs, porch. */
export function colliders() {
  const out = [[], []];
  for (const w of WALLS) {
    const gaps = (w.open || []).filter((o) => o.kind !== 'window').sort((p, q) => p.a - q.a);
    let cur = w.from;
    for (const g of gaps) {
      if (g.a > cur) out[w.l].push(rectAlong(w, cur, g.a));
      cur = g.b;
    }
    if (cur < w.to) out[w.l].push(rectAlong(w, cur, w.to));
  }
  for (const f of FURNITURE) if (!f.walk && f.solid !== false) out[f.l].push(footprint(f));
  for (const b of BLOCKERS) out[b.l].push(b.rect);
  return out;
}

/** The rectangle a closed door fills. */
export function doorRect(d) {
  return d.axis === 'x' ? [d.a, d.at - 0.06, d.b, d.at + 0.06] : [d.at - 0.06, d.a, d.at + 0.06, d.b];
}

/** 3D boxes [x0, y0, z0, x1, y1, z1] that block sight: walls, the upstairs floor, tall furniture. */
export function occluders() {
  const boxes = [];
  for (const w of WALLS) for (const [a, b, y0, y1] of wallPieces(w)) boxes.push(boxAlong(w, a, b, y0, y1));
  // upstairs floor / downstairs ceiling, with the stairwell left open
  const y0 = CEIL; const y1 = UP;
  const s = STAIRS;
  boxes.push([0, y0, 0, W, y1, s.zTop], [0, y0, s.zBottom, W, y1, D], [0, y0, s.zTop, s.x0, y1, s.zBottom], [s.x1, y0, s.zTop, W, y1, s.zBottom]);
  // closet under the stairs, the stairs' high end
  boxes.push([9.15, 0, s.zTop, 9.25, CEIL, 7.0], [s.x0, 0, s.zTop - 0.08, s.x1, CEIL, s.zTop + 0.08]);
  for (const f of FURNITURE) {
    if (f.walk || f.h < 1.5) continue;
    const [x0, z0, x1, z1] = footprint(f);
    const Y = LEVEL_Y[f.l] + (f.y || 0);
    boxes.push([x0, Y, z0, x1, Y + f.h, z1]);
  }
  return boxes;
}

export function doorBox(d) {
  const Y = LEVEL_Y[d.l];
  return d.axis === 'x' ? [d.a, Y, d.at - 0.05, d.b, Y + DOOR_H, d.at + 0.05] : [d.at - 0.05, Y, d.a, d.at + 0.05, Y + DOOR_H, d.b];
}

/** Does the segment a→b pass through the box? (Ignores the first/last 2% so touching endpoints don't count.) */
export function segmentHits(a, b, box) {
  let t0 = 0.02; let t1 = 0.98;
  for (let i = 0; i < 3; i++) {
    const d = b[i] - a[i];
    const lo = box[i]; const hi = box[i + 3];
    if (Math.abs(d) < 1e-9) {
      if (a[i] < lo || a[i] > hi) return false;
      continue;
    }
    let ta = (lo - a[i]) / d; let tb = (hi - a[i]) / d;
    if (ta > tb) { const s = ta; ta = tb; tb = s; }
    if (ta > t0) t0 = ta;
    if (tb < t1) t1 = tb;
    if (t0 > t1) return false;
  }
  return true;
}

export function clearLine(a, b, boxes) {
  for (let i = 0; i < boxes.length; i++) if (segmentHits(a, b, boxes[i])) return false;
  return true;
}

// ----------------------------------------------------------- visibility
export const VIEW_COS = Math.cos((52 * Math.PI) / 180); // a little wider than the camera, to be fair
export const FLASH_COS = Math.cos((25 * Math.PI) / 180);
export const FLASH_RANGE = 15;

/** Is p lit by a room light (switch on, power on) or one of the small lamps? */
export function isLit(p, lightsOn, power) {
  if (!power) return false;
  const level = levelOf(p[1]);
  const room = roomAt(level, p[0], p[2]);
  if (room && lightsOn[room.id]) return true;
  for (const l of LAMPS) if (l.l === level && Math.hypot(p[0] - l.x, p[2] - l.z) < l.radius) return true;
  return false;
}

function inBeam(f, p, boxes) {
  const dx = p[0] - f.eye[0]; const dy = p[1] - f.eye[1]; const dz = p[2] - f.eye[2];
  const dist = Math.hypot(dx, dy, dz);
  if (dist > FLASH_RANGE || dist < 1e-3) return false;
  if ((dx * f.dir[0] + dy * f.dir[1] + dz * f.dir[2]) / dist < FLASH_COS) return false;
  return clearLine(f.eye, p, boxes);
}

/**
 * Can an observer actually see one of these points? Needs: in front of them (view cone), nothing in the
 * way, and light — close by, lightning, a lit room/lamp, or any flashlight beam (theirs or a friend's).
 * obs: { eye: [x,y,z], dir: unit look vector }. env: { boxes, flashes: [{eye, dir}], lit(p), lightning }.
 */
export function canSee(obs, points, env) {
  for (const p of points) {
    const dx = p[0] - obs.eye[0]; const dy = p[1] - obs.eye[1]; const dz = p[2] - obs.eye[2];
    const dist = Math.hypot(dx, dy, dz);
    if (dist > 26 || dist < 1e-3) continue;
    if ((dx * obs.dir[0] + dy * obs.dir[1] + dz * obs.dir[2]) / dist < VIEW_COS) continue;
    if (!clearLine(obs.eye, p, env.boxes)) continue;
    if (dist < 2.4 || (env.lightning && dist < 14) || (dist < 20 && env.lit(p))) return true;
    for (const f of env.flashes) if (inBeam(f, p, env.boxes)) return true;
  }
  return false;
}

/** Look direction for a yaw/pitch (yaw 0 = looking north, −z). */
export function lookDir(yaw, pitch) {
  return [-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)];
}

/** The points on Granny people need to see: head and chest. */
export function grannyPoints(v) {
  if (v.pose === 'bed') return [[v.x, v.y + 0.25, v.z - 0.75], [v.x, v.y + 0.2, v.z]];
  return [[v.x, v.y + 1.52, v.z], [v.x, v.y + 1.05, v.z]];
}

// ------------------------------------------------------------- pathing
/**
 * Walkable grid for Granny: cells of `cell` metres on each storey, blocked by walls and furniture
 * (doorways are open — she opens doors as she goes). Stair cells belong to whichever storey their height
 * is closest to, and link the two.
 */
export function buildNav(cell = 0.25, radius = 0.28) {
  const cols = Math.round(W / cell); const rows = Math.round(D / cell);
  const walk = [new Uint8Array(cols * rows), new Uint8Array(cols * rows)];
  const col = colliders();
  for (let l = 0; l < 2; l++) {
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const x = (c + 0.5) * cell; const z = (r + 0.5) * cell;
        let ok = x > radius && z > radius && x < W - radius && z < D - radius;
        for (let i = 0; ok && i < col[l].length; i++) {
          const [x0, z0, x1, z1] = col[l][i];
          if (x > x0 - radius && x < x1 + radius && z > z0 - radius && z < z1 + radius) ok = false;
        }
        if (ok && onStairs(x, z)) ok = levelOf(stairHeight(z)) === l;
        walk[l][r * cols + c] = ok ? 1 : 0;
      }
    }
  }
  return { cell, cols, rows, walk };
}

const cellX = (nav, c) => (c + 0.5) * nav.cell;
function nodeHeight(nav, l, c, r) {
  const x = cellX(nav, c); const z = cellX(nav, r);
  return onStairs(x, z) ? stairHeight(z) : LEVEL_Y[l];
}
function isWalk(nav, l, c, r) {
  return c >= 0 && r >= 0 && c < nav.cols && r < nav.rows && nav.walk[l][r * nav.cols + c] === 1;
}

/** Nearest walkable cell to a point on a storey (searching outward a little). */
export function snapToNav(nav, l, x, z) {
  const c0 = Math.floor(x / nav.cell); const r0 = Math.floor(z / nav.cell);
  for (let rad = 0; rad < 8; rad++) {
    let best = null; let bd = Infinity;
    for (let dr = -rad; dr <= rad; dr++) {
      for (let dc = -rad; dc <= rad; dc++) {
        if (Math.max(Math.abs(dr), Math.abs(dc)) !== rad) continue;
        for (const ll of [l, 1 - l]) {
          if (!isWalk(nav, ll, c0 + dc, r0 + dr)) continue;
          if (ll !== l && !onStairs(cellX(nav, c0 + dc), cellX(nav, r0 + dr))) continue;
          const d = dc * dc + dr * dr + (ll !== l ? 0.5 : 0);
          if (d < bd) { bd = d; best = [ll, c0 + dc, r0 + dr]; }
        }
      }
    }
    if (best) return best;
  }
  return null;
}

class Heap {
  constructor() { this.a = []; }

  push(n, f) {
    const a = this.a;
    a.push([f, n]);
    let i = a.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (a[p][0] <= a[i][0]) break;
      [a[p], a[i]] = [a[i], a[p]];
      i = p;
    }
  }

  pop() {
    const a = this.a;
    const top = a[0];
    const last = a.pop();
    if (a.length) {
      a[0] = last;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1; const r = l + 1;
        let m = i;
        if (l < a.length && a[l][0] < a[m][0]) m = l;
        if (r < a.length && a[r][0] < a[m][0]) m = r;
        if (m === i) break;
        [a[m], a[i]] = [a[i], a[m]];
        i = m;
      }
    }
    return top[1];
  }

  get size() { return this.a.length; }
}

/**
 * A* across both storeys. from/to: { l, x, z }. Returns [{ l, x, y, z }, …] (smoothed) or null.
 */
export function findPath(nav, from, to, maxNodes = 20000) {
  const s = snapToNav(nav, from.l, from.x, from.z);
  const g = snapToNav(nav, to.l, to.x, to.z);
  if (!s || !g) return null;
  const { cols, rows } = nav;
  const N = cols * rows;
  const id = (l, c, r) => l * N + r * cols + c;
  const start = id(...s); const goal = id(...g);
  const cost = new Map([[start, 0]]);
  const prev = new Map();
  const open = new Heap();
  const h = (c, r, l) => {
    const dc = Math.abs(c - g[1]); const dr = Math.abs(r - g[2]);
    return Math.max(dc, dr) + 0.414 * Math.min(dc, dr) + (l !== g[0] ? 6 : 0);
  };
  open.push(start, h(s[1], s[2], s[0]));
  let seen = 0;
  while (open.size && seen++ < maxNodes) {
    const cur = open.pop();
    if (cur === goal) break;
    const l = Math.floor(cur / N); const rem = cur - l * N; const r = Math.floor(rem / cols); const c = rem - r * cols;
    const hCur = nodeHeight(nav, l, c, r);
    const curRamp = onStairs(cellX(nav, c), cellX(nav, r));
    for (let dr = -1; dr <= 1; dr++) {
      for (let dc = -1; dc <= 1; dc++) {
        if (!dr && !dc) continue;
        const nc = c + dc; const nr = r + dr;
        if (nc < 0 || nr < 0 || nc >= cols || nr >= rows) continue;
        const nRamp = onStairs(cellX(nav, nc), cellX(nav, nr));
        const levels = nRamp ? [levelOf(stairHeight(cellX(nav, nr)))] : curRamp ? [0, 1] : [l];
        for (const nl of levels) {
          if (!isWalk(nav, nl, nc, nr)) continue;
          if (Math.abs(nodeHeight(nav, nl, nc, nr) - hCur) > 0.55) continue;
          // no cutting corners
          if (dr && dc && !((isWalk(nav, l, nc, r) || isWalk(nav, nl, nc, r)) && (isWalk(nav, l, c, nr) || isWalk(nav, nl, c, nr)))) continue;
          const nid = id(nl, nc, nr);
          const ng = cost.get(cur) + (dr && dc ? 1.414 : 1);
          if (ng < (cost.get(nid) ?? Infinity)) {
            cost.set(nid, ng);
            prev.set(nid, cur);
            open.push(nid, ng + h(nc, nr, nl));
          }
        }
      }
    }
  }
  if (!prev.has(goal) && goal !== start) return null;
  const nodes = [];
  for (let n = goal; n !== undefined; n = prev.get(n)) {
    const l = Math.floor(n / N); const rem = n - l * N; const r = Math.floor(rem / cols); const c = rem - r * cols;
    nodes.push({ l, x: cellX(nav, c), z: cellX(nav, r), y: nodeHeight(nav, l, c, r) });
    if (n === start) break;
  }
  nodes.reverse();
  return smoothPath(nav, nodes);
}

/** Straight walk between two points on one storey without touching blocked cells (or the stairs)? */
function walkLine(nav, l, a, b) {
  const d = Math.hypot(b.x - a.x, b.z - a.z);
  const n = Math.ceil(d / (nav.cell * 0.5));
  for (let i = 1; i < n; i++) {
    const x = a.x + ((b.x - a.x) * i) / n; const z = a.z + ((b.z - a.z) * i) / n;
    if (onStairs(x, z)) return false;
    if (!isWalk(nav, l, Math.floor(x / nav.cell), Math.floor(z / nav.cell))) return false;
  }
  return true;
}

function smoothPath(nav, nodes) {
  if (nodes.length < 3) return nodes;
  const out = [nodes[0]];
  let i = 0;
  while (i < nodes.length - 1) {
    let j = nodes.length - 1;
    for (; j > i + 1; j--) {
      if (nodes[j].l !== nodes[i].l) continue;
      let sameLevel = true;
      for (let k = i; k <= j && sameLevel; k++) if (nodes[k].l !== nodes[i].l || onStairs(nodes[k].x, nodes[k].z)) sameLevel = false;
      if (sameLevel && walkLine(nav, nodes[i].l, nodes[i], nodes[j])) break;
    }
    out.push(nodes[j]);
    i = j;
  }
  return out;
}
