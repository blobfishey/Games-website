// Run from Verity — the elevator's parts (floor 2: floors.js). The elevator broke down on its way up from floor 1 and
// stuck at the warehouse; it won't go on until they've found what it needs out in the dark, carried each one back and
// fitted it in the control panel at the back of the car. Shared by the server (which picks a round's parts, puts them
// round the warehouse and runs the carrying and fitting: server/games/runfromverity/parts.js) and the browsers (which
// draw them: engine/partmodels.js, and list them on the panel and the HUD).
//
// A round needs as many parts as the room has breakers (the Breakers setting: 0–6), all different, picked at random
// from these. heavy: carrying it slows you down more (PART.heavy rather than PART.carry).

export const PARTS = {
  fuse: { id: 'fuse', name: 'Fuse', icon: '⚡', label: 'MAIN FUSE 400 A', blurb: 'A cartridge fuse as long as your forearm.' },
  gear: { id: 'gear', name: 'Gear', icon: '⚙️', label: 'DRIVE GEAR', blurb: 'A steel cog off the winding machine.' },
  spool: { id: 'spool', name: 'Cable spool', icon: '🧵', label: 'HOIST CABLE', blurb: 'A drum of steel hoist cable.', heavy: true },
  pulley: { id: 'pulley', name: 'Pulley', icon: '🛞', label: 'SHEAVE', blurb: 'A grooved sheave in its bracket.' },
  motor: { id: 'motor', name: 'Motor', icon: '🌀', label: 'DOOR MOTOR', blurb: 'The door motor, green paint and cooling fins.', heavy: true },
  board: { id: 'board', name: 'Control board', icon: '🟩', label: 'CONTROL BOARD', blurb: 'The car\'s circuit board.' },
  brake: { id: 'brake', name: 'Brake pads', icon: '🛑', label: 'BRAKE SHOES', blurb: 'A pair of brake shoes.' },
  battery: { id: 'battery', name: 'Battery', icon: '🔋', label: 'BACKUP BATTERY', blurb: 'A heavy backup battery.', heavy: true },
  lever: { id: 'lever', name: 'Lever', icon: '🕹️', label: 'RELEASE LEVER', blurb: 'The brake release lever.' },
  weight: { id: 'weight', name: 'Counterweight', icon: '🏋️', label: 'COUNTERWEIGHT', blurb: 'A block of cast iron.', heavy: true },
  relay: { id: 'relay', name: 'Relay', icon: '🔲', label: 'MAIN CONTACTOR', blurb: 'A contactor in a clear cover.' },
  governor: { id: 'governor', name: 'Governor', icon: '🎡', label: 'OVERSPEED GOVERNOR', blurb: 'Two flyweights on a spindle.' },
};

export const PART_ORDER = Object.keys(PARTS);

/**
 * fit: holding E at the panel to fit one (ms); carry / heavy: how fast you go carrying one (×); reach: how close to the
 * panel you have to be (m); far: how far into the warehouse (cells from the car, at least) they're put; chirp: every
 * part's tag blinks, and chirps every so often (ms), and it can be heard this far off (m, round corners too).
 */
export const PART = { fit: 2600, carry: 0.86, heavy: 0.74, reach: 2.4, far: 5, chirp: 16, chirpMs: 3800 };

export const partOf = (id) => PARTS[id] || null;

/** How fast you go carrying it (× your speed), or 1 with nothing. */
export const carrySpeed = (id) => (!id ? 1 : PARTS[id] && PARTS[id].heavy ? PART.heavy : PART.carry);

/** n different parts, picked with rnd (0..1): a round's. */
export function pickParts(n, rnd = Math.random) {
  const pool = PART_ORDER.slice();
  for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
  return pool.slice(0, Math.max(0, Math.min(pool.length, n | 0)));
}

/** "the gear", "the brake pads" (for messages). */
export const theName = (id) => (PARTS[id] ? `the ${PARTS[id].name.toLowerCase()}` : 'a part');
