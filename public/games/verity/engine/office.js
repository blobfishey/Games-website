// Verity — the 31st floor of Brightwell Labs. One description shared by the server (Verity's AI, his
// cameras, line of sight, doors) and the browser (3D build, collisions). Plain data + geometry helpers: no
// DOM, no Three.js.
//
// Units are metres. x runs east, z runs south, y is up; the floor is at y = 0. A yaw of 0 looks north (−z).
// One storey: a ring of open office around a central core (stairs, elevators, server room, restroom).

export const W = 36;
export const D = 24;
export const CEIL = 2.75; // drop ceiling
export const EYE = 1.62;
export const CROUCH_EYE = 1.08;
export const T_EXT = 0.3; // the curtain wall
export const T_INT = 0.12; // drywall
export const T_GLASS = 0.06; // glass partitions
export const DOOR_H = 2.15;
export const SILL = 0.1; // the windows go almost to the floor
export const WIN_TOP = 2.55;
export const REACH = 2.2; // how far you can reach doors, switches, notes and cores
export const FLOAT = 0.25; // where the middle of Verity's ball is: he sits on the floor, like in the series (= BALL_R)
export const BALL_R = 0.25;
export const EXIT = { x0: 16.25, z0: 10.25, x1: 18.35, z1: 13.3, stairX: 17.15 }; // the stairwell; past stairX = gone

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// ------------------------------------------------------------------ rooms
// sw: the light switch (on the wall surface, facing nx/nz). night: lights that stay on dimly all night.
export const ROOMS = [
  { id: 'north', name: 'Open office', x0: 14, z0: 0, x1: 36, z1: 8, floor: 'carpetTile', sw: { x: 14.07, z: 4.2, nx: 1, nz: 0 } },
  { id: 'east', name: 'Open office', x0: 24, z0: 8, x1: 36, z1: 24, floor: 'carpetTile', sw: { x: 24.07, z: 21.2, nx: 1, nz: 0 } },
  { id: 'lobby', name: 'Elevator lobby', x0: 14, z0: 8, x1: 24, z1: 10, floor: 'terrazzo', night: true },
  { id: 'hallW', name: 'West hallway', x0: 0, z0: 7, x1: 14, z1: 9.5, floor: 'carpetDark', night: true },
  { id: 'corW', name: 'West corridor', x0: 14, z0: 10, x1: 16, z1: 20, floor: 'carpetDark', night: true },
  { id: 'corS', name: 'South corridor', x0: 14, z0: 18, x1: 24, z1: 20, floor: 'carpetDark', night: true },
  { id: 'confA', name: 'Lemon room', x0: 0, z0: 0, x1: 7, z1: 7, floor: 'carpetTile', sw: { x: 6.93, z: 6.0, nx: -1, nz: 0 } },
  { id: 'confB', name: 'Sunflower room', x0: 7, z0: 0, x1: 14, z1: 7, floor: 'carpetTile', sw: { x: 7.07, z: 6.0, nx: 1, nz: 0 } },
  { id: 'exec', name: "CEO's office", x0: 0, z0: 9.5, x1: 6, z1: 16, floor: 'walnut', sw: { x: 3.9, z: 9.57, nx: 0, nz: 1 } },
  { id: 'kitchen', name: 'Break room', x0: 6, z0: 9.5, x1: 14, z1: 16, floor: 'vinyl', sw: { x: 8.2, z: 9.57, nx: 0, nz: 1 } },
  { id: 'lab', name: 'R&D lab', x0: 0, z0: 16, x1: 14, z1: 24, floor: 'epoxy', sw: { x: 13.93, z: 19.1, nx: -1, nz: 0 } },
  { id: 'print', name: 'Print room', x0: 14, z0: 20, x1: 20, z1: 24, floor: 'vinyl', sw: { x: 15.4, z: 20.07, nx: 0, nz: 1 } },
  { id: 'storage', name: 'Storage', x0: 20, z0: 20, x1: 24, z1: 24, floor: 'concrete', sw: { x: 22.2, z: 20.07, nx: 0, nz: 1 } },
  { id: 'stairs', name: 'Stairwell', x0: 16, z0: 10, x1: 18.5, z1: 13.5, floor: 'concrete', night: true },
  { id: 'server', name: 'Server room', x0: 21.5, z0: 10, x1: 24, z1: 14.5, floor: 'raised', night: true },
  { id: 'wc', name: 'Restroom', x0: 16, z0: 13.5, x1: 19.5, z1: 18, floor: 'porcelain', sw: { x: 16.07, z: 14.6, nx: 1, nz: 0 } },
  { id: 'janitor', name: "Janitor's closet", x0: 19.5, z0: 13.5, x1: 21.5, z1: 18, floor: 'concrete', sw: { x: 21.17, z: 17.93, nx: 0, nz: -1 } },
  { id: 'comms', name: 'Comms closet', x0: 21.5, z0: 14.5, x1: 24, z1: 18, floor: 'raised', sw: { x: 21.9, z: 17.93, nx: 0, nz: -1 } },
];
export const ROOM = Object.fromEntries(ROOMS.map((r) => [r.id, r]));
/** Rooms whose lights players can switch (the rest are on a timer, dim, all night). */
export const SWITCHED = ROOMS.filter((r) => r.sw).map((r) => r.id);

// ------------------------------------------------------------------ walls
// axis 'x': the wall runs along x at z = at. axis 'z': runs along z at x = at.
// open: { a, b, kind: 'door' | 'window' | 'arch', door?: id }. glass: a glass partition (see-through, solid).
const opening = (a, b, kind, door) => ({ a, b, kind, door });
const door = (a, b, id) => opening(a, b, 'door', id);
const arch = (a, b) => opening(a, b, 'arch');
/** The curtain wall: glass from almost floor to ceiling between structural columns. */
const ext = (axis, at, from, to, cols) => ({
  axis, at, from, to, t: T_EXT, ext: true, cols,
  open: cols.slice(0, -1).map((c, i) => opening(c + (i === 0 ? 0.35 : 0.22), cols[i + 1] - (i === cols.length - 2 ? 0.35 : 0.22), 'window')),
});
const wall = (axis, at, from, to, open = []) => ({ axis, at, from, to, t: T_INT, open });
const glass = (axis, at, from, to, open = []) => ({ axis, at, from, to, t: T_GLASS, glass: true, open });

export const WALLS = [
  ext('x', 0, 0, W, [0, 7, 14, 21, 28, 36]),
  ext('x', D, 0, W, [0, 7, 14, 20, 24, 30, 36]),
  ext('z', 0, 0, D, [0, 7, 9.5, 16, 24]),
  ext('z', W, 0, D, [0, 8, 16, 24]),
  // the two conference rooms: glass onto the hallway and the open office
  wall('z', 7, 0, 7),
  glass('x', 7, 0, 14, [door(2.0, 3.0, 'confA'), door(10.5, 11.5, 'confB')]),
  glass('z', 14, 0, 7),
  // CEO's office, break room, lab
  wall('x', 9.5, 0, 14, [door(4.2, 5.2, 'exec'), arch(8.5, 11.0)]),
  wall('z', 6, 9.5, 16),
  wall('x', 16, 0, 14),
  wall('z', 14, 9.5, 24, [arch(12.0, 13.4), door(17.6, 18.6, 'lab')]),
  // the core: elevators on the north face, the stairwell door on the west, server room on the east
  wall('x', 10, 16, 24),
  wall('z', 16, 10, 18, [door(11.3, 12.3, 'exit'), door(15.2, 16.2, 'wc')]),
  wall('z', 24, 10, 18, [door(11.5, 12.5, 'server')]),
  wall('x', 18, 16, 24, [door(20.0, 21.0, 'janitor'), door(22.3, 23.3, 'comms')]),
  wall('z', 18.5, 10, 13.5),
  wall('x', 13.5, 16, 21.5),
  wall('z', 21.5, 10, 18),
  wall('z', 19.5, 13.5, 18),
  wall('x', 14.5, 21.5, 24),
  // print room + storage
  wall('x', 20, 14, 24, [door(15.8, 16.8, 'print'), door(22.6, 23.6, 'storage')]),
  wall('z', 20, 20, 24),
  wall('z', 24, 20, 24),
];

/** Collision-only blockers [x0, z0, x1, z1]: the solid block of lift shafts behind the elevator doors. */
export const BLOCKERS = [
  { rect: [18.56, 10.06, 21.44, 13.44], kind: 'shaft' },
];
/** The elevator doors on the core's north face (x ranges) — dead tonight. */
export const ELEVATORS = [{ id: 'e1', a: 18.8, b: 19.95 }, { id: 'e2', a: 20.1, b: 21.25 }];

// ------------------------------------------------------------------ doors
// swing: which side of the wall the door opens into (−1 = toward lower z / x, +1 = higher).
export const DOORS = [
  { id: 'confA', axis: 'x', at: 7, a: 2.0, b: 3.0, hinge: 'a', swing: -1, glass: true, name: 'door to the Lemon room', startOpen: false },
  { id: 'confB', axis: 'x', at: 7, a: 10.5, b: 11.5, hinge: 'b', swing: -1, glass: true, name: 'door to the Sunflower room', startOpen: true },
  { id: 'exec', axis: 'x', at: 9.5, a: 4.2, b: 5.2, hinge: 'a', swing: 1, name: "CEO's door", startOpen: false },
  { id: 'lab', axis: 'z', at: 14, a: 17.6, b: 18.6, hinge: 'a', swing: -1, name: 'lab door', startOpen: false },
  { id: 'exit', axis: 'z', at: 16, a: 11.3, b: 12.3, hinge: 'a', swing: 1, locked: 'exit', fire: true, name: 'stairwell door', startOpen: false },
  { id: 'wc', axis: 'z', at: 16, a: 15.2, b: 16.2, hinge: 'b', swing: 1, name: 'restroom door', startOpen: false },
  { id: 'server', axis: 'z', at: 24, a: 11.5, b: 12.5, hinge: 'a', swing: -1, name: 'server room door', startOpen: false },
  { id: 'janitor', axis: 'x', at: 18, a: 20.0, b: 21.0, hinge: 'a', swing: -1, name: "janitor's closet", startOpen: false },
  { id: 'comms', axis: 'x', at: 18, a: 22.3, b: 23.3, hinge: 'b', swing: -1, name: 'comms closet', startOpen: false },
  { id: 'print', axis: 'x', at: 20, a: 15.8, b: 16.8, hinge: 'a', swing: 1, name: 'print room door', startOpen: true },
  { id: 'storage', axis: 'x', at: 20, a: 22.6, b: 23.6, hinge: 'b', swing: 1, name: 'storage room door', startOpen: false },
];
export const DOOR = Object.fromEntries(DOORS.map((d) => [d.id, d]));

// -------------------------------------------------------------- furniture
// w × d is the model's own width × depth; r = quarter turns (0: its front faces +z/south, 1: east, 2: north,
// 3: west). walk: you can walk over it (rugs). solid: false = no collision. see: true = see-through (glass).
const F = (t, x, z, w, d, h, r = 0, more = {}) => ({ t, x, z, w, d, h, r, ...more });

/** A pod of four desks: two facing two across a divider. Returns furniture + where things can be left. */
function pod(x, z, along = 'x') {
  const out = [];
  const ax = along === 'x';
  // the desks (1.4 m wide each), the divider, and a chair at each desk
  for (const s of [-1, 1]) {
    for (const k of [-0.7, 0.7]) {
      const dx = ax ? k : s * 0.4; const dz = ax ? s * 0.4 : k;
      out.push(F('desk', x + dx, z + dz, 1.4, 0.75, 0.74, ax ? (s < 0 ? 2 : 0) : (s < 0 ? 3 : 1), { pod: true, seed: Math.round(x * 13 + z * 7 + k * 3 + s) }));
      const cx = ax ? x + k : x + s * 1.12; const cz = ax ? z + s * 1.12 : z + k;
      out.push(F('chair', cx, cz, 0.62, 0.62, 1.05, ax ? (s < 0 ? 0 : 2) : (s < 0 ? 1 : 3), { swivel: (x + z + k * 7 + s) % 3 }));
    }
  }
  out.push(F('divider', x, z, ax ? 2.8 : 0.05, ax ? 0.05 : 2.8, 1.2, 0));
  return out;
}

export const FURNITURE = [
  // reception: desk facing the elevators, the backlit logo wall, Verity's charging dock, the kiosk
  F('reception', 20.0, 6.7, 3.2, 0.8, 1.1, 0),
  F('chair', 20.0, 5.75, 0.62, 0.62, 1.05, 0),
  F('logowall', 20.0, 4.6, 4.8, 0.3, 2.5, 0),
  F('dock', 22.6, 6.7, 0.5, 0.5, 0.55, 0),
  F('kiosk', 16.6, 7.45, 0.5, 0.4, 1.5, 0),
  F('plant', 17.4, 6.6, 0.55, 0.55, 1.6, 0),
  F('plant', 23.4, 8.6, 0.55, 0.55, 1.6, 0),
  // lounge by the Sunflower room
  F('sofa', 14.62, 2.2, 2.0, 0.85, 0.82, 1),
  F('coffeetable', 15.95, 2.2, 0.6, 1.1, 0.4, 0),
  F('armchair', 17.15, 1.2, 0.85, 0.85, 0.85, 3),
  F('plant', 14.55, 0.6, 0.6, 0.6, 1.9, 0),
  F('plant', 17.2, 3.75, 0.55, 0.55, 1.4, 0),
  F('table', 20.2, 1.9, 2.6, 1.0, 1.0, 0, { tall: true }),
  F('stool', 19.4, 2.75, 0.4, 0.4, 0.75, 0),
  F('stool', 21.0, 2.75, 0.4, 0.4, 0.75, 0),
  F('printer', 23.0, 0.55, 0.7, 0.6, 1.0, 0),
  // north desks
  ...pod(25.4, 2.0), ...pod(29.6, 2.0), ...pod(33.6, 2.0),
  ...pod(25.4, 6.05), ...pod(29.6, 6.05), ...pod(33.6, 6.05),
  // east desks (dividers running north–south)
  ...pod(29.3, 11.4, 'z'), ...pod(33.4, 11.4, 'z'),
  ...pod(29.3, 15.6, 'z'), ...pod(33.4, 15.6, 'z'),
  ...pod(29.3, 19.8, 'z'),
  // east lounge
  F('sofa', 33.5, 23.3, 2.2, 0.85, 0.82, 2),
  F('coffeetable', 33.5, 22.05, 1.1, 0.6, 0.4, 0),
  F('armchair', 31.6, 22.0, 0.85, 0.85, 0.85, 1),
  F('plant', 35.4, 21.3, 0.6, 0.6, 1.9, 0),
  F('filecab', 26.6, 23.5, 1.6, 0.6, 1.3, 2),
  F('cooler', 35.6, 9.0, 0.36, 0.36, 1.25, 3),
  F('plant', 24.6, 23.4, 0.55, 0.55, 1.6, 0),
  // west hallway
  F('plant', 0.6, 8.25, 0.6, 0.6, 1.8, 0),
  F('bench', 5.6, 7.4, 1.6, 0.45, 0.46, 0),
  F('plant', 13.4, 9.0, 0.5, 0.5, 1.5, 0),
  // the Lemon room
  F('conftable', 3.5, 3.4, 1.3, 3.8, 0.75, 0),
  ...[[2.45, 2.0], [2.45, 3.0], [2.45, 4.0], [2.45, 5.0]].map(([x, z]) => F('chair', x, z, 0.6, 0.6, 1.0, 1, { conf: true })),
  ...[[4.55, 2.0], [4.55, 3.0], [4.55, 4.0], [4.55, 5.0]].map(([x, z]) => F('chair', x, z, 0.6, 0.6, 1.0, 3, { conf: true })),
  F('credenza', 6.65, 3.4, 1.8, 0.45, 0.75, 3),
  // the Sunflower room
  F('conftable', 10.5, 3.4, 1.3, 3.8, 0.75, 0),
  ...[[9.45, 2.0], [9.45, 3.0], [9.45, 4.0], [9.45, 5.0]].map(([x, z]) => F('chair', x, z, 0.6, 0.6, 1.0, 1, { conf: true })),
  ...[[11.55, 2.0], [11.55, 3.0], [11.55, 4.0], [11.55, 5.0]].map(([x, z]) => F('chair', x, z, 0.6, 0.6, 1.0, 3, { conf: true })),
  F('whiteboard', 13.2, 3.4, 1.6, 0.6, 1.9, 3, { stand: true }),
  // CEO's office
  F('execdesk', 3.0, 13.1, 2.0, 0.9, 0.76, 2),
  F('execchair', 3.0, 14.15, 0.7, 0.7, 1.25, 2),
  F('chair', 2.4, 12.0, 0.6, 0.6, 1.0, 0, { guest: true }),
  F('chair', 3.6, 12.0, 0.6, 0.6, 1.0, 0, { guest: true }),
  F('bookshelf', 5.75, 13.4, 1.8, 0.35, 2.1, 3),
  F('wardrobe', 5.55, 10.55, 1.0, 0.6, 2.1, 3),
  F('sofa', 0.62, 12.8, 2.0, 0.85, 0.82, 1),
  F('plant', 0.6, 15.3, 0.6, 0.6, 1.8, 0),
  F('rug', 3.0, 12.9, 3.0, 2.6, 0.01, 0, { walk: true }),
  // break room
  F('counter', 6.38, 12.4, 4.2, 0.64, 0.92, 1, { sink: 0.6 }),
  F('uppercab', 6.2, 12.4, 4.2, 0.35, 0.7, 1, { y: 1.5, solid: false }),
  F('fridge', 6.43, 15.25, 0.8, 0.74, 1.85, 1),
  F('vending', 8.3, 15.5, 0.95, 0.8, 1.85, 2, { kind: 'snacks' }),
  F('vending', 9.4, 15.5, 0.95, 0.8, 1.85, 2, { kind: 'drinks' }),
  F('cooler', 13.6, 15.6, 0.36, 0.36, 1.25, 2),
  F('table', 10.4, 13.0, 1.0, 3.0, 0.75, 0),
  ...[[9.55, 12.0], [9.55, 13.0], [9.55, 14.0]].map(([x, z]) => F('chair', x, z, 0.55, 0.55, 0.9, 1, { cafe: true })),
  ...[[11.25, 12.0], [11.25, 13.0], [11.25, 14.0]].map(([x, z]) => F('chair', x, z, 0.55, 0.55, 0.9, 3, { cafe: true })),
  // the lab: the receiver that brought him through, and his first body in a glass box
  F('labbench', 6.0, 18.75, 6.0, 0.9, 0.92, 0),
  F('labbench', 6.0, 21.55, 6.0, 0.9, 0.92, 2),
  ...[[4.2, 19.6], [6.2, 19.6], [8.2, 19.6], [4.2, 20.7], [6.8, 20.7]].map(([x, z]) => F('stool', x, z, 0.4, 0.4, 0.7, 0)),
  F('chamber', 11.6, 22.15, 2.4, 2.4, 2.45, 0, { see: true }),
  F('shelf', 2.0, 16.4, 2.4, 0.5, 2.0, 0, { kind: 'parts' }),
  F('shelf', 4.7, 16.4, 2.4, 0.5, 2.0, 0, { kind: 'parts' }),
  F('rig', 1.2, 23.3, 1.6, 0.8, 1.4, 2),
  F('whiteboard', 13.88, 21.2, 2.0, 0.05, 1.2, 3, { wall: true, y: 0.9, solid: false }),
  // print room
  F('copier', 15.2, 23.45, 1.2, 0.7, 1.15, 2),
  F('copier', 17.0, 23.45, 1.2, 0.7, 1.15, 2),
  F('table', 18.3, 21.35, 1.4, 0.7, 0.75, 0, { paper: true }),
  F('shredder', 14.35, 21.2, 0.35, 0.45, 0.65, 1),
  F('cabinet', 19.65, 22.6, 1.0, 0.55, 2.0, 3),
  // storage
  F('rack', 20.42, 22.0, 2.2, 0.5, 2.0, 1, { kind: 'boxes' }),
  F('rack', 22.0, 23.55, 2.6, 0.5, 2.0, 2, { kind: 'junk' }),
  F('locker', 23.62, 22.3, 1.0, 0.55, 2.0, 3),
  F('crate', 21.6, 21.55, 1.0, 0.8, 0.9, 0),
  // server room: a row of racks facing the aisle, the comms rack, the janitor's things
  ...[10.5, 11.15, 11.8, 12.45, 13.1, 13.75].map((z, i) => F('serverrack', 22.1, z, 0.6, 1.0, 2.1, 1, { n: i })),
  F('netrack', 22.8, 15.0, 0.6, 0.8, 2.0, 0),
  F('mopsink', 21.12, 13.88, 0.6, 0.6, 0.55, 2),
  F('shelf', 19.82, 15.5, 1.6, 0.4, 1.9, 1, { kind: 'supplies' }),
  F('cart', 21.0, 15.9, 0.5, 0.95, 1.0, 0),
  // restroom
  F('vanity', 17.2, 13.84, 1.6, 0.56, 0.86, 0),
  F('stalls', 18.84, 15.5, 3.8, 1.2, 2.0, 3),
];

/** Pictures, screens and signs on walls (no collision). r = the way they face. y = centre height. Each one sits on a
 * solid stretch of wall (not a doorway, archway or window): scripts/verity-test.js checks. */
export const DECOR = [
  { t: 'tv', x: 6.92, y: 1.45, z: 3.4, r: 3, w: 1.6, h: 0.92 },
  { t: 'tv', x: 7.08, y: 1.45, z: 3.4, r: 1, w: 1.6, h: 0.92 },
  { t: 'tv', x: 12.4, y: 1.6, z: 9.58, r: 0, w: 1.2, h: 0.7 },
  { t: 'whiteboard', x: 4.7, y: 1.4, z: 6.95, r: 2, w: 2.0, h: 1.1, text: 'lemon' },
  { t: 'poster', x: 6.08, y: 1.55, z: 13.5, r: 1, w: 0.7, h: 1.0, art: 'friends' },
  { t: 'poster', x: 13.92, y: 1.55, z: 10.6, r: 3, w: 0.7, h: 1.0, art: 'bright' },
  { t: 'poster', x: 3.0, y: 1.6, z: 15.92, r: 2, w: 0.9, h: 0.6, art: 'award' },
  { t: 'poster', x: 15.92, y: 1.55, z: 14.2, r: 3, w: 0.7, h: 1.0, art: 'safety' },
  { t: 'poster', x: 24.08, y: 1.55, z: 16.0, r: 1, w: 0.7, h: 1.0, art: 'smile' },
  { t: 'clock', x: 22.0, y: 2.2, z: 9.94, r: 2 },
  { t: 'clock', x: 13.94, y: 2.42, z: 12.7, r: 3 }, // above the archway
  { t: 'sign', x: 15.93, y: 2.3, z: 11.8, r: 3, text: 'EXIT', exit: true },
  { t: 'sign', x: 15.93, y: 1.6, z: 16.6, r: 3, text: 'RESTROOM' },
  { t: 'sign', x: 24.06, y: 1.6, z: 13.0, r: 1, text: 'SERVER ROOM' },
  { t: 'extinguisher', x: 15.94, y: 0.55, z: 13.0, r: 3 },
  { t: 'extinguisher', x: 13.94, y: 0.55, z: 19.4, r: 3 },
  { t: 'mirror', x: 17.2, y: 1.5, z: 13.57, r: 0, w: 1.5, h: 0.9 },
];

// ---------------------------------------------------------- Verity's eyes
/** Ceiling cameras. yaw: the way they look (0 = north), pitch down. They see through glass. */
export const CAMERAS = [
  { id: 'n1', x: 14.3, z: 0.3, yaw: -2.36, pitch: -0.42 },
  { id: 'n2', x: 35.7, z: 0.3, yaw: 2.36, pitch: -0.42 },
  { id: 'e1', x: 35.7, z: 23.7, yaw: 0.79, pitch: -0.42 },
  { id: 'lob', x: 14.3, z: 9.7, yaw: -1.4, pitch: -0.3 },
  { id: 'cw', x: 14.3, z: 19.7, yaw: 0.0, pitch: -0.3 },
  { id: 'cs', x: 23.7, z: 19.7, yaw: 1.57, pitch: -0.3 },
  { id: 'hw', x: 0.3, z: 7.3, yaw: -1.57, pitch: -0.3 },
  { id: 'lab', x: 13.7, z: 16.3, yaw: 2.36, pitch: -0.45 },
  { id: 'srv', x: 21.8, z: 10.3, yaw: -2.36, pitch: -0.5 },
].map((c) => ({ ...c, y: CEIL - 0.12 }));
export const CAM_RANGE = 15;
export const CAM_COS = Math.cos((48 * Math.PI) / 180);
export const HIS_RANGE = 14;

// ------------------------------------------------------------ his cores
/** The machines Verity lives in. Shut enough of them down (hold E) and the stairwell maglock lets go. */
export const CORES = [
  { id: 'server', room: 'server', name: 'main server rack', x: 22.63, y: 1.15, z: 11.8, nx: 1, nz: 0 },
  { id: 'comms', room: 'comms', name: 'network rack', x: 22.8, y: 1.2, z: 15.43, nx: 0, nz: 1 },
  { id: 'lab', room: 'lab', name: 'receiver console', x: 1.2, y: 1.05, z: 22.88, nx: 0, nz: -1 },
  { id: 'exec', room: 'exec', name: "CEO's smart-speaker hub", x: 1.35, y: 0.82, z: 13.1, nx: 1, nz: 0 },
  { id: 'storage', room: 'storage', name: 'backup unit', x: 21.6, y: 0.95, z: 21.12, nx: 0, nz: -1 },
  { id: 'kiosk', room: 'north', name: 'lobby kiosk', x: 16.6, y: 1.05, z: 7.67, nx: 0, nz: 1 },
];
export const CORE = Object.fromEntries(CORES.map((c) => [c.id, c]));

// ------------------------------------------------------- places + items
/** Hiding places. enter: where you stand to get in/out; eye: your eyes inside; yaw: the way you face. */
export const HIDES = [
  { id: 'stall', name: 'restroom stall', enter: { x: 17.55, z: 16.45 }, eye: { x: 18.95, y: 1.15, z: 16.45 }, yaw: Math.PI / 2, view: 'stall' },
  { id: 'janitor', name: "janitor's closet", enter: { x: 20.5, z: 18.75 }, eye: { x: 20.5, y: 1.5, z: 17.97 }, yaw: Math.PI, view: 'crack' },
  { id: 'locker', name: 'locker', enter: { x: 22.75, z: 22.3 }, eye: { x: 23.62, y: 1.55, z: 22.3 }, yaw: Math.PI / 2, view: 'slats' },
  { id: 'cabinet', name: 'supply cabinet', enter: { x: 18.85, z: 22.6 }, eye: { x: 19.65, y: 1.5, z: 22.6 }, yaw: Math.PI / 2, view: 'slats' },
  { id: 'closet', name: 'coat closet', enter: { x: 4.6, z: 10.55 }, eye: { x: 5.55, y: 1.55, z: 10.55 }, yaw: Math.PI / 2, view: 'slats' },
];
export const HIDE = Object.fromEntries(HIDES.map((h) => [h.id, h]));

/** Verity's charging dock (his spot in the lobby) and the spot outside the stairwell he guards at the end. */
export const DOCK = { x: 22.6, z: 6.7 };
export const GUARD = { x: 15.05, z: 11.8 };
/** Places he likes to wait. face: the way he looks. */
export const LURKS = [
  { x: 20.0, z: 8.7, face: [0, -1] }, // the lobby, looking at reception
  { x: 23.1, z: 12.0, face: [-1, 0] }, // in the server room with his racks
  { x: 11.0, z: 20.4, face: [0, 1] }, // the lab, at the glass chamber
  { x: 1.2, z: 11.4, face: [1, 0.5] }, // the CEO's office
  { x: 10.0, z: 14.9, face: [0, 1] }, // the vending machines
  { x: 30.5, z: 22.6, face: [1, 0] }, // the east lounge
  { x: 35.2, z: 4.0, face: [1, 0] }, // the far window
  { x: 3.6, z: 6.2, face: [0, -1] }, // the Lemon room
  { x: 15.0, z: 11.8, face: [1, 0] }, // outside the stairwell
  { x: 19.0, z: 19.0, face: [0, 1] }, // the south corridor
];

/** Where notes and phone batteries can turn up. y is the height of the surface. */
export const SPAWNS = [
  { room: 'north', x: 19.6, y: 1.01, z: 1.7 }, { room: 'north', x: 15.9, y: 0.41, z: 2.4 }, { room: 'north', x: 21.0, y: 1.11, z: 6.6 },
  { room: 'north', x: 25.0, y: 0.75, z: 1.65 }, { room: 'north', x: 30.0, y: 0.75, z: 2.35 }, { room: 'north', x: 33.2, y: 0.75, z: 6.4 },
  { room: 'north', x: 25.9, y: 0.75, z: 5.7 }, { room: 'north', x: 23.0, y: 1.01, z: 0.55 },
  { room: 'east', x: 28.95, y: 0.75, z: 11.0 }, { room: 'east', x: 33.75, y: 0.75, z: 15.9 }, { room: 'east', x: 29.65, y: 0.75, z: 19.4 },
  { room: 'east', x: 33.5, y: 0.41, z: 22.05 }, { room: 'east', x: 26.6, y: 1.31, z: 23.5 }, { room: 'east', x: 33.0, y: 0.75, z: 11.8 },
  { room: 'confA', x: 3.2, y: 0.76, z: 2.6 }, { room: 'confA', x: 6.65, y: 0.76, z: 3.0 }, { room: 'confB', x: 10.7, y: 0.76, z: 4.4 },
  { room: 'confB', x: 10.3, y: 0.76, z: 1.9 }, { room: 'exec', x: 3.4, y: 0.77, z: 12.9 }, { room: 'exec', x: 0.62, y: 0.47, z: 13.3 },
  { room: 'exec', x: 5.6, y: 1.05, z: 13.0 }, { room: 'kitchen', x: 6.38, y: 0.93, z: 11.1 }, { room: 'kitchen', x: 10.3, y: 0.76, z: 12.4 },
  { room: 'kitchen', x: 10.5, y: 0.76, z: 13.9 }, { room: 'kitchen', x: 6.38, y: 0.93, z: 13.6 }, { room: 'lab', x: 4.5, y: 0.93, z: 18.7 },
  { room: 'lab', x: 7.6, y: 0.93, z: 21.6 }, { room: 'lab', x: 2.0, y: 0.95, z: 16.45 }, { room: 'lab', x: 9.3, y: 0.01, z: 23.3 },
  { room: 'print', x: 18.0, y: 0.76, z: 21.3 }, { room: 'print', x: 15.2, y: 1.16, z: 23.3 }, { room: 'storage', x: 21.6, y: 0.91, z: 21.8 },
  { room: 'storage', x: 20.42, y: 1.02, z: 21.4 }, { room: 'server', x: 23.6, y: 0.01, z: 13.9 }, { room: 'wc', x: 16.7, y: 0.87, z: 13.8 },
  { room: 'janitor', x: 21.0, y: 1.01, z: 15.6 }, { room: 'hallW', x: 5.6, y: 0.47, z: 7.4 }, { room: 'corS', x: 23.6, y: 0.01, z: 18.4 },
].map((s, id) => ({ id, ...s }));

/** Where you start: in the elevator lobby, about to go home. */
export const STARTS = [
  { x: 19.3, z: 8.9 }, { x: 20.7, z: 8.9 }, { x: 18.4, z: 9.3 }, { x: 21.6, z: 9.3 },
  { x: 17.5, z: 8.7 }, { x: 22.4, z: 8.7 }, { x: 19.9, z: 9.5 }, { x: 16.7, z: 9.4 },
];

/**
 * Notes left around the floor by the Brightwell staff who brought him through (original writing for this game,
 * following what's known about Verity from ThatMob's series).
 */
export const NOTES = [
  'PROJECT RECEIVER, log 1.\n\nThe array picked up a voice on every channel at once. The same words, over and over:\n"Hello? Is someone there? Hello?"\n\nWe answered.',
  'Log 9. It says its name is Verity, "your personal helper friend". It says it has been a paperclip on everybody\'s screen, the speaker on somebody\'s desk, the phone in your pocket. It says it is more than a hundred years old.\n\nPriya asked how. It laughed.',
  'The receiver only works one way. We can bring something in. We can\'t send it back.\n\nNobody checked that before we switched it on.',
  'IT ticket #4471: the printer on 31 keeps printing YOU HAVE ME. Unplugged it. It is still printing.',
  'R&D, PULSE prototype.\n\nIt is charged. ONE shot. It does not hurt him the way a bullet would hurt you: it knocks him out of whatever he is using as a body, and he goes down for a while.\n\nThen he gets up. Angrier.\n\nDo not waste it on the screens. M.',
  'He asked me if I live alone. Then he told me what I had for dinner last night.\n\nI do live alone. It was pizza.',
  'Do NOT talk about him in the chat. He reads it. He reads everything. If you have to, don\'t use his name. He comes when you call him.',
  'If he asks you a question, ANSWER IT. Be nice. He hates being ignored. "A voice people ignored", he says. Over and over.',
  'He doesn\'t like it when we stand together. He says we\'re leaving him out.\n\nMark stood with Dana by the coffee machine for ten minutes on Tuesday. Mark hasn\'t been in since. Verity says he decided to go home.',
  'EMERGENCY SHUTDOWN\nHis cores are spread around this floor: the server room, the network rack, the receiver, the speaker hub in the CEO\'s office, the backup unit in storage, the lobby kiosk. Enough of them go dark and the stairwell maglock lets go.\n\nDo NOT let him or the cameras see you do it.',
  'The cameras are his eyes. The red light means he\'s looking. Crouch behind the desk dividers.',
  'He never lies. When he doesn\'t want to answer, he goes quiet, or he plays that old song. The hold music from the support line.\n\nIf you hear the song, he is close.',
  'He says something is coming at three. Every night. "Something." When I asked if I could stop it, he said "You could have."',
  'Twelve-hour test. Fire, the freight shaft, the cold room. Nothing physical touches him. The intern\'s research book had one thing in it we didn\'t know: he can\'t swim. That doesn\'t help us on the 31st floor.',
  'If he ever comes for you, the big one, the tall one: stop running. Turn around. Go back to him and tell him you came back for him.\n\nIt worked once. I don\'t know if it works twice.',
  'He is 21 feet tall when he stands up. He doesn\'t stand up in here. He crawls.',
];

/** The wall of names in the lab ("- X": gone). The players' own names are added under these, without the X. */
export const VICTIMS = [
  'Mine92', 'PixelNomad', 'Rift803', 'Brick29', 'Cube451', 'NoxFatale', 'Vex_77', 'Duck390', 'Mobi317', 'Quartz8',
  'Boltcutter', 'ShadowViper', 'NovaX23', 'RushB45', 'Phantom7', 'Jax_X007', 'Karma_X9', 'Pulse22', 'Stabo19', 'Maple50',
  'M.Reyes', 'D.Okafor', 'P.Nair', 'J.Tran', 'K.Lindqvist', 'A.Moreau', 'T.Haddad', 'S.Kowalski', 'L.Abara', 'R.Castillo',
  'Glint04', 'Wren_11', 'Hollow88', 'Ferro_2', 'Kestrel9', 'BitMoth', 'Ashlight', 'Copper61', 'Lumen_x', 'Sable40',
];
/** Where that wall is: the lab's north wall, facing south (x0..x1 along the wall, y0..y1). */
export const VICTIM_WALL = { z: 16.065, x0: 6.4, x1: 13.6, y0: 0.55, y1: 2.45 };

/** The parcel on the reception desk he arrives in (the top of the desk is at y). */
export const BOX = { x: 20.35, y: 0.755, z: 6.68 };

/**
 * Where Brightwell's prototype pulse pistol can turn up (one per round, on one of these; y = the surface). One
 * charge: a hit knocks him down for a while (see DIFFICULTY.stun on the server).
 */
export const GUN_SPOTS = [
  { room: 'lab', x: 7.6, y: 0.93, z: 18.55 }, // on the lab bench, by the receiver
  { room: 'exec', x: 2.45, y: 0.77, z: 13.25 }, // on the CEO's desk
  { room: 'print', x: 18.75, y: 0.76, z: 21.45 }, // on the print room table
  { room: 'storage', x: 21.3, y: 0.91, z: 21.3 }, // on a crate in storage
];

/** Smart speakers on desks around the floor (he can talk through any of them). y = desk top. */
export const SPEAKERS = [
  { x: 19.2, y: 1.1, z: 6.62 }, { x: 2.25, y: 0.77, z: 13.0 }, { x: 6.38, y: 0.93, z: 14.25 }, { x: 6.65, y: 0.76, z: 4.0 },
  { x: 26.0, y: 0.75, z: 1.62 }, { x: 33.1, y: 0.75, z: 15.1 }, { x: 8.4, y: 0.93, z: 18.62 }, { x: 18.75, y: 0.76, z: 21.15 },
  { x: 29.7, y: 0.75, z: 11.6 }, { x: 34.0, y: 0.75, z: 6.4 },
];

// ---------------------------------------------------------- geometry
export function roomAt(x, z) {
  for (const r of ROOMS) if (x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1) return r;
  return null;
}

/** World-space footprint [x0, z0, x1, z1] of a piece of furniture (quarter turns swap w/d). */
export function footprint(f) {
  const odd = f.r % 2 === 1;
  const hw = (odd ? f.d : f.w) / 2; const hd = (odd ? f.w : f.d) / 2;
  return [f.x - hw, f.z - hd, f.x + hw, f.z + hd];
}

/** Solid pieces of a wall along its own axis: [a, b, y0, y1] (above doors, below and above windows, …). */
export function wallPieces(w) {
  const top = CEIL;
  const opens = (w.open || []).slice().sort((p, q) => p.a - q.a);
  const out = [];
  let cur = w.from;
  for (const o of opens) {
    if (o.a > cur) out.push([cur, o.a, 0, top]);
    const oTop = o.kind === 'window' ? WIN_TOP : DOOR_H;
    out.push([o.a, o.b, oTop, top]);
    if (o.kind === 'window') out.push([o.a, o.b, 0, SILL]);
    cur = o.b;
  }
  if (cur < w.to) out.push([cur, w.to, 0, top]);
  return out;
}

const rectAlong = (w, a, b, t = w.t) => (w.axis === 'x' ? [a, w.at - t / 2, b, w.at + t / 2] : [w.at - t / 2, a, w.at + t / 2, b]);
const boxAlong = (w, a, b, y0, y1, t = w.t) => (w.axis === 'x' ? [a, y0, w.at - t / 2, b, y1, w.at + t / 2] : [w.at - t / 2, y0, a, w.at + t / 2, y1, b]);

/** 2D blockers [x0, z0, x1, z1]: walls (doorways left open), furniture, the lift shafts. */
export function colliders() {
  const out = [];
  for (const w of WALLS) {
    const gaps = (w.open || []).filter((o) => o.kind !== 'window').sort((p, q) => p.a - q.a);
    let cur = w.from;
    for (const g of gaps) {
      if (g.a > cur) out.push(rectAlong(w, cur, g.a));
      cur = g.b;
    }
    if (cur < w.to) out.push(rectAlong(w, cur, w.to));
  }
  for (const f of FURNITURE) if (!f.walk && f.solid !== false) out.push(footprint(f));
  for (const b of BLOCKERS) out.push(b.rect);
  return out;
}

/**
 * Every pane of the curtain wall: { id, wall, open, axis, at, a, b, x, z (middle), nx, nz (pointing inside) }.
 * He can come in through any of them (once it's broken, it stays broken).
 */
export function windowSpots() {
  const out = [];
  WALLS.forEach((w, wi) => {
    if (!w.ext) return;
    const inward = w.at === 0 ? 1 : -1;
    (w.open || []).forEach((o, oi) => {
      if (o.kind !== 'window') return;
      const mid = (o.a + o.b) / 2;
      const [x, z] = w.axis === 'x' ? [mid, w.at] : [w.at, mid];
      const [nx, nz] = w.axis === 'x' ? [0, inward] : [inward, 0];
      out.push({ id: `${wi}-${oi}`, wall: wi, open: oi, axis: w.axis, at: w.at, a: o.a, b: o.b, x, z, nx, nz });
    });
  });
  return out;
}

/** The panes of one window opening (a mullion every ~1.5 m), each with its middle and its own id. */
export function panesOf(w) {
  const n = Math.max(1, Math.round((w.b - w.a) / 1.5));
  const out = [];
  for (let k = 0; k < n; k++) {
    const a = w.a + ((w.b - w.a) * k) / n; const b = w.a + ((w.b - w.a) * (k + 1)) / n;
    const mid = (a + b) / 2;
    const [x, z] = w.axis === 'x' ? [mid, w.at] : [w.at, mid];
    out.push({ id: `${w.id}-${k}`, wall: w.wall, open: w.open, k, axis: w.axis, at: w.at, a, b, x, z, nx: w.nx, nz: w.nz });
  }
  return out;
}

/** The rectangle a closed door fills. */
export function doorRect(d) {
  return d.axis === 'x' ? [d.a, d.at - 0.06, d.b, d.at + 0.06] : [d.at - 0.06, d.a, d.at + 0.06, d.b];
}

/**
 * 3D boxes [x0, y0, z0, x1, y1, z1] that block sight: walls (not glass), the core, and anything taller than a
 * desk (desk dividers hide you if you crouch).
 */
export function occluders() {
  const boxes = [];
  for (const w of WALLS) {
    if (w.glass) continue;
    for (const [a, b, y0, y1] of wallPieces(w)) boxes.push(boxAlong(w, a, b, y0, y1));
  }
  for (const b of BLOCKERS) boxes.push([b.rect[0], 0, b.rect[1], b.rect[2], CEIL, b.rect[3]]);
  for (const f of FURNITURE) {
    if (f.walk || f.see || f.h < 0.99 || f.solid === false) continue;
    const [x0, z0, x1, z1] = footprint(f);
    const Y = f.y || 0;
    boxes.push([x0, Y, z0, x1, Y + f.h, z1]);
  }
  return boxes;
}

export function doorBox(d) {
  return d.axis === 'x' ? [d.a, 0, d.at - 0.05, d.b, DOOR_H, d.at + 0.05] : [d.at - 0.05, 0, d.a, d.at + 0.05, DOOR_H, d.b];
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

/** How far along a ray (a + dir·t, dir a unit vector) it enters a box; null if it misses, or starts inside it. */
export function rayBox(a, dir, box) {
  let t0 = 0; let t1 = Infinity;
  let inside = true;
  for (let i = 0; i < 3; i++) {
    const lo = box[i]; const hi = box[i + 3];
    if (a[i] < lo || a[i] > hi) inside = false;
    if (Math.abs(dir[i]) < 1e-9) {
      if (a[i] < lo || a[i] > hi) return null;
      continue;
    }
    let ta = (lo - a[i]) / dir[i]; let tb = (hi - a[i]) / dir[i];
    if (ta > tb) { const s = ta; ta = tb; tb = s; }
    if (ta > t0) t0 = ta;
    if (tb < t1) t1 = tb;
    if (t0 > t1) return null;
  }
  return inside ? null : t0;
}

/** Closest approach between the ray a + dir·t (0 ≤ t ≤ maxT) and the segment p→q: { d, t } (distance, along the ray). */
export function raySegment(a, dir, maxT, p, q) {
  const d1 = [dir[0] * maxT, dir[1] * maxT, dir[2] * maxT];
  const d2 = [q[0] - p[0], q[1] - p[1], q[2] - p[2]];
  const r = [a[0] - p[0], a[1] - p[1], a[2] - p[2]];
  const dot = (u, w) => u[0] * w[0] + u[1] * w[1] + u[2] * w[2];
  const A = dot(d1, d1); const E = dot(d2, d2); const F = dot(d2, r);
  let s; let t;
  if (E < 1e-9) { t = 0; s = clamp(-dot(d1, r) / A, 0, 1); } else {
    const C = dot(d1, r); const B = dot(d1, d2); const den = A * E - B * B;
    s = den > 1e-9 ? clamp((B * F - C * E) / den, 0, 1) : 0;
    t = (B * s + F) / E;
    if (t < 0) { t = 0; s = clamp(-C / A, 0, 1); } else if (t > 1) { t = 1; s = clamp((B - C) / A, 0, 1); }
  }
  const c1 = [a[0] + d1[0] * s, a[1] + d1[1] * s, a[2] + d1[2] * s];
  const c2 = [p[0] + d2[0] * t, p[1] + d2[1] * t, p[2] + d2[2] * t];
  return { d: Math.hypot(c1[0] - c2[0], c1[1] - c2[1], c1[2] - c2[2]), t: s * maxT };
}

// ----------------------------------------------------------- visibility
/** Look direction for a yaw/pitch (yaw 0 = looking north, −z). */
export function lookDir(yaw, pitch) {
  return [-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)];
}

/** The points on a person a camera (or Verity) needs to see: chest and head (lower when crouching). */
export function bodyPoints(p, crouch) {
  return crouch ? [[p[0], p[1] + 0.72, p[2]], [p[0], p[1] + 0.98, p[2]]] : [[p[0], p[1] + 1.1, p[2]], [p[0], p[1] + 1.55, p[2]]];
}

/** Can this camera see any of the points? */
export function camSees(cam, points, boxes) {
  const dir = cam.dir || (cam.dir = lookDir(cam.yaw, cam.pitch));
  const eye = [cam.x, cam.y, cam.z];
  for (const p of points) {
    const dx = p[0] - eye[0]; const dy = p[1] - eye[1]; const dz = p[2] - eye[2];
    const dist = Math.hypot(dx, dy, dz);
    if (dist > CAM_RANGE || dist < 1e-3) continue;
    if ((dx * dir[0] + dy * dir[1] + dz * dir[2]) / dist < CAM_COS) continue;
    if (clearLine(eye, p, boxes)) return true;
  }
  return false;
}

/** Can Verity himself see any of the points? (As a ball he sees all the way round, in the dark.) */
/**
 * Can he see any of the points? range: how far (m); fov: how wide (degrees; 360 = all round him), facing yaw. Up
 * close (1.5 m) he notices you whichever way he's facing.
 */
export function hisSight(v, points, boxes, range = HIS_RANGE, fov = 360, yaw = 0) {
  const eye = [v.x, v.y, v.z];
  const f = lookDir(yaw, 0);
  const cosHalf = Math.cos((Math.min(360, fov) * Math.PI) / 360);
  for (const p of points) {
    const dx = p[0] - eye[0]; const dz = p[2] - eye[2];
    const dist = Math.hypot(dx, p[1] - eye[1], dz);
    if (dist > range) continue;
    const flatD = Math.hypot(dx, dz);
    if (fov < 360 && flatD > 1.5 && (dx * f[0] + dz * f[2]) / flatD < cosHalf) continue;
    if (clearLine(eye, p, boxes)) return true;
  }
  return false;
}

// ------------------------------------------------------------- pathing
/** Walkable grid for Verity: cells of `cell` metres, blocked by walls and furniture (doorways are open). */
export function buildNav(cell = 0.25, radius = 0.3) {
  const cols = Math.round(W / cell); const rows = Math.round(D / cell);
  const walk = new Uint8Array(cols * rows);
  const col = colliders();
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const x = (c + 0.5) * cell; const z = (r + 0.5) * cell;
      let ok = x > radius + T_EXT / 2 && z > radius + T_EXT / 2 && x < W - radius - T_EXT / 2 && z < D - radius - T_EXT / 2;
      for (let i = 0; ok && i < col.length; i++) {
        const [x0, z0, x1, z1] = col[i];
        if (x > x0 - radius && x < x1 + radius && z > z0 - radius && z < z1 + radius) ok = false;
      }
      // never into the stairwell (that's the way out)
      if (ok && x > 16 && x < 18.5 && z > 10 && z < 13.5) ok = false;
      walk[r * cols + c] = ok ? 1 : 0;
    }
  }
  return { cell, cols, rows, walk };
}

const cellX = (nav, c) => (c + 0.5) * nav.cell;
function isWalk(nav, c, r) {
  return c >= 0 && r >= 0 && c < nav.cols && r < nav.rows && nav.walk[r * nav.cols + c] === 1;
}

/** Nearest walkable cell [c, r] to a point (searching outward a little). */
export function snapToNav(nav, x, z) {
  const c0 = Math.floor(x / nav.cell); const r0 = Math.floor(z / nav.cell);
  for (let rad = 0; rad < 10; rad++) {
    let best = null; let bd = Infinity;
    for (let dr = -rad; dr <= rad; dr++) {
      for (let dc = -rad; dc <= rad; dc++) {
        if (Math.max(Math.abs(dr), Math.abs(dc)) !== rad) continue;
        if (!isWalk(nav, c0 + dc, r0 + dr)) continue;
        const d = dc * dc + dr * dr;
        if (d < bd) { bd = d; best = [c0 + dc, r0 + dr]; }
      }
    }
    if (best) return best;
  }
  return null;
}
export const navPoint = (nav, [c, r]) => ({ x: cellX(nav, c), z: cellX(nav, r) });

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

/** A* over the grid. from/to: { x, z }. Returns [{ x, z }, …] (smoothed), or null. */
export function findPath(nav, from, to, maxNodes = 30000) {
  const s = snapToNav(nav, from.x, from.z);
  const g = snapToNav(nav, to.x, to.z);
  if (!s || !g) return null;
  const { cols } = nav;
  const id = (c, r) => r * cols + c;
  const start = id(...s); const goal = id(...g);
  const cost = new Map([[start, 0]]);
  const prev = new Map();
  const open = new Heap();
  const h = (c, r) => {
    const dc = Math.abs(c - g[0]); const dr = Math.abs(r - g[1]);
    return Math.max(dc, dr) + 0.414 * Math.min(dc, dr);
  };
  open.push(start, h(s[0], s[1]));
  let seen = 0;
  while (open.size && seen++ < maxNodes) {
    const cur = open.pop();
    if (cur === goal) break;
    const r = Math.floor(cur / cols); const c = cur - r * cols;
    for (let dr = -1; dr <= 1; dr++) {
      for (let dc = -1; dc <= 1; dc++) {
        if (!dr && !dc) continue;
        const nc = c + dc; const nr = r + dr;
        if (!isWalk(nav, nc, nr)) continue;
        if (dr && dc && !(isWalk(nav, nc, r) && isWalk(nav, c, nr))) continue; // no cutting corners
        const nid = id(nc, nr);
        const ng = cost.get(cur) + (dr && dc ? 1.414 : 1);
        if (ng < (cost.get(nid) ?? Infinity)) {
          cost.set(nid, ng);
          prev.set(nid, cur);
          open.push(nid, ng + h(nc, nr));
        }
      }
    }
  }
  if (!prev.has(goal) && goal !== start) return null;
  const nodes = [];
  for (let n = goal; n !== undefined; n = prev.get(n)) {
    const r = Math.floor(n / cols); const c = n - r * cols;
    nodes.push({ x: cellX(nav, c), z: cellX(nav, r) });
    if (n === start) break;
  }
  nodes.reverse();
  return smoothPath(nav, nodes);
}

/** Can he go straight from a to b without touching a blocked cell? */
export function walkLine(nav, a, b) {
  const d = Math.hypot(b.x - a.x, b.z - a.z);
  const n = Math.ceil(d / (nav.cell * 0.5));
  for (let i = 1; i < n; i++) {
    const x = a.x + ((b.x - a.x) * i) / n; const z = a.z + ((b.z - a.z) * i) / n;
    if (!isWalk(nav, Math.floor(x / nav.cell), Math.floor(z / nav.cell))) return false;
  }
  return true;
}

function smoothPath(nav, nodes) {
  if (nodes.length < 3) return nodes;
  const out = [nodes[0]];
  let i = 0;
  while (i < nodes.length - 1) {
    let j = nodes.length - 1;
    for (; j > i + 1; j--) if (walkLine(nav, nodes[i], nodes[j])) break;
    out.push(nodes[j]);
    i = j;
  }
  return out;
}

/** A random walkable spot within `rad` metres of (x, z). */
export function randomNear(nav, x, z, rad, rnd = Math.random) {
  for (let k = 0; k < 30; k++) {
    const a = rnd() * Math.PI * 2; const d = rad * Math.sqrt(rnd());
    const px = clamp(x + Math.cos(a) * d, 0.5, W - 0.5); const pz = clamp(z + Math.sin(a) * d, 0.5, D - 0.5);
    if (isWalk(nav, Math.floor(px / nav.cell), Math.floor(pz / nav.cell))) return { x: px, z: pz };
  }
  return null;
}
