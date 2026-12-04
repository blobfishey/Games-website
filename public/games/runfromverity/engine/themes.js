// Run from Verity — how each level looks and sounds in the browser (levels.js says what they are; maze.js lays them
// out; textures.js paints them; world.js and props.js build them).
//
//   base / palette  the colour of the light: every cell's lamp (map.lamp) picks one from the palette, which the
//                   base colour multiplies (Level 2's tunnels are lit orange and white; Level 5's lamps are amber)
//   tints           the walls' colour by stretch (map.tint): stains, faded paper, redder brick
//   roll            each stretch of wall starts its pattern this many metres along (×0–3): one repeat of the
//                   pattern (a stripe, a block, a brick), so it lines up but doesn't repeat in step
//   floorShade      how much a wet floor darkens (map.damp)
//   baseboard       a skirting board along the bottom of the walls (or none)
//   pillars         'wall' (papered like the walls), or a fitting: 'concrete', 'risers', 'cabinet', 'column'
//   fixture         the lights in the ceiling: 'panel' (troffers), 'batten' (strip lights), 'cage' (bulkhead lamps),
//                   'tube' (bare tubes, some hanging), 'dome' (frosted bowls)
//   fog             the air: its colour where it's lit, how thick it is, how much thicker in the dark
//   mist            the Mist Event's colour here
//   step            what feet sound like on the floor; hum: how loud the lights' buzz is
//   far             how far the camera draws (m): past the fog nothing shows anyway, and it's a lot to draw
//   loading         what the loading bar says

import { mapOf } from './maps/index.js';

export const THEMES = {
  level0: {
    base: [1.0, 0.93, 0.72], palette: [[1, 1, 1]],
    tints: [[1, 1, 1], [1.04, 1.02, 0.86], [0.8, 0.74, 0.6]],
    floorShade: 0.32, baseboard: { color: 0x4a3a22, h: 0.1 }, pillars: 'wall', fixture: 'panel', roll: 0.5,
    fog: { color: [0.1, 0.088, 0.045], density: 0.045, dark: 0.02 }, mist: [0.3, 0.285, 0.21],
    step: 'carpet', hum: 1,
    loading: ['Peeling the wallpaper…', 'Soaking the carpet…', 'Staining the ceiling…', 'Folding boxes…', 'Bolting the breakers…', 'Locking the exit…', 'Painting the corridor…'],
  },
  // (level1: the Habitable Zone's look is in its map file, maps/level1.js theme)
  // (level2: Pipe Dreams' look is in its map file, maps/level2.js theme)
  // (level3: the Electrical Station's look is in its map file, maps/level3.js theme)
  // (level5: the Terror Hotel's look is in its map file, maps/level5.js theme)
  // floor 2 of a run (floors.js): a warehouse in the dark. Sodium high-bays (the few still working), cold blue where
  // the light that's left comes from the skylights, white where a newer lamp hangs; corrugated steel, a high roof
  warehouse: {
    base: [1, 1, 1], palette: [[1.0, 0.6, 0.28], [0.5, 0.64, 0.95], [0.86, 0.92, 1.0]],
    tints: [[1, 1, 1], [1.08, 1.0, 0.9], [0.72, 0.74, 0.78]],
    floorShade: 0.28, baseboard: null, pillars: 'steel', fixture: 'highbay', roll: 0.6,
    fog: { color: [0.05, 0.048, 0.05], density: 0.04, dark: 0.03 }, mist: [0.26, 0.26, 0.27],
    step: 'concrete', hum: 0.35, far: 56,
    loading: ['Stacking the pallets…', 'Wrapping the loads…', 'Bolting the racks…', 'Dimming the high-bays…'],
  },
};

/** A level's look: its entry here, or its map file's own (a new map: maps/<id>.js theme, shaped like these). */
export const themeOf = (level) => THEMES[level] || (mapOf(level) && mapOf(level).theme) || THEMES.level0;
