// Run from Verity — every map, registered in one place. A map is one file (./<id>.js: its text and rules, layout,
// decorations, objects and special effects); handoff/RFV-MAPS.md is the checklist for adding one. Each is imported
// here and listed in MAPS (in the order the level picker and the README list them); one with `info.floorOnly` is
// never a round's level (the warehouse: floor 2 of a run).
//
// (maze.js imports this, and the map files import maze.js's helpers: a map file only uses them inside its functions,
// never while it's loading, so the loop is harmless. Map files never import the browser's modules: their
// decorations get props.js's helpers handed to them.)

import level0 from './level0.js';
import level1 from './level1.js';
import level2 from './level2.js';
import level3 from './level3.js';
import level5 from './level5.js';
import military from './military.js';
import containment from './containment.js';
import poolrooms from './poolrooms.js';
import mall from './mall.js';
import subway from './subway.js';
import warehouse from './warehouse.js';
import glitch from './glitch.js'; // (The Glitch Event's map: pieces of all the others)

export const MAPS = { level0, level1, level2, level3, level5, military, containment, poolrooms, mall, subway, warehouse, glitch };

/** A map by its id (null if there's no such map). */
export const mapOf = (id) => (id && Object.prototype.hasOwnProperty.call(MAPS, id) ? MAPS[id] : null);
