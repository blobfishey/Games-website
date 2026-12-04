// Bullis Craft — blocks, items, recipes + procedurally painted texture atlas (no image files).
// Block ids must stay in sync with MAX_BLOCK_ID / TNT in server/games/blockcraft/index.js.

export const TILE = 16;
export const ATLAS_TILES = 16; // 16×16 tiles → 256×256 px atlas

/*
 * Blocks
 *   render:   opaque | cutout (alpha-tested: leaves, glass) | translucent (water, ice) | emissive (glows)
 *   hardness: roughly Minecraft hardness × 0.6. Mining time = hardness × 1.5 by hand, ÷ tool speed with the
 *             right tool, and × 3.3 with NO drop if the block needs a better pickaxe (tier).
 *   tool:     'pickaxe' | 'axe' | 'shovel' — speeds mining up. tier: pickaxe needed for a drop (0 wood … 3 diamond)
 *   drop:     id | [id, count] | null. light: 0–15 emitted. shape: cube | torch | bed. liquid: 'water' | 'lava'
 */
const B = (id, name, tex, extra = {}) => ({
  id, name, tex, render: 'opaque', solid: true, hardness: 1, drop: id, light: 0, tool: null, tier: -1, shape: 'cube', ...extra,
});
const PICK = (tier = 0, more = {}) => ({ tool: 'pickaxe', tier, ...more });
const AXE = { tool: 'axe' };
const SHOVEL = { tool: 'shovel' };

export const BLOCKS = [
  B(0, 'Air', null, { render: 'none', solid: false, hardness: 0, drop: null }),
  B(1, 'Grass Block', { top: 'grass_top', side: 'grass_side', bottom: 'dirt' }, { hardness: 0.36, drop: 2, ...SHOVEL }),
  B(2, 'Dirt', { all: 'dirt' }, { hardness: 0.3, ...SHOVEL }),
  B(3, 'Stone', { all: 'stone' }, PICK(0, { hardness: 0.9, drop: 4 })),
  B(4, 'Cobblestone', { all: 'cobblestone' }, PICK(0, { hardness: 1.2 })),
  B(5, 'Sand', { all: 'sand' }, { hardness: 0.3, falls: true, ...SHOVEL }),
  B(6, 'Gravel', { all: 'gravel' }, { hardness: 0.36, chance: [[162, 0.12]], falls: true, ...SHOVEL }),
  B(7, 'Oak Log', { top: 'oak_log_top', side: 'oak_log', bottom: 'oak_log_top' }, { hardness: 1.2, ...AXE }),
  B(8, 'Oak Leaves', { all: 'oak_leaves' }, { render: 'cutout', hardness: 0.12, drop: null, chance: [[130, 0.06], [120, 0.04]] }),
  B(9, 'Oak Planks', { all: 'oak_planks' }, { hardness: 1.2, ...AXE }),
  B(10, 'Glass', { all: 'glass' }, { render: 'cutout', hardness: 0.18, drop: null }),
  B(11, 'Water', { all: 'water' }, { render: 'translucent', solid: false, liquid: 'water', hardness: Infinity, drop: null }),
  B(12, 'Bedrock', { all: 'bedrock' }, { hardness: Infinity, drop: null }),
  B(13, 'Coal Ore', { all: 'coal_ore' }, PICK(0, { hardness: 1.8, drop: 121 })),
  B(14, 'Iron Ore', { all: 'iron_ore' }, PICK(1, { hardness: 1.8 })),
  B(15, 'Gold Ore', { all: 'gold_ore' }, PICK(2, { hardness: 1.8 })),
  B(16, 'Diamond Ore', { all: 'diamond_ore' }, PICK(2, { hardness: 1.8, drop: 124 })),
  B(17, 'Snowy Grass', { top: 'snow', side: 'snow_side', bottom: 'dirt' }, { hardness: 0.36, drop: 2, ...SHOVEL }),
  B(18, 'Ice', { all: 'ice' }, { render: 'translucent', hardness: 0.3, drop: null, ...PICK(-1) }),
  B(19, 'Bricks', { all: 'bricks' }, PICK(0, { hardness: 1.2 })),
  B(20, 'Bookshelf', { top: 'oak_planks', side: 'bookshelf', bottom: 'oak_planks' }, { hardness: 0.9, ...AXE }),
  B(21, 'Birch Log', { top: 'birch_log_top', side: 'birch_log', bottom: 'birch_log_top' }, { hardness: 1.2, ...AXE }),
  B(22, 'Birch Leaves', { all: 'birch_leaves' }, { render: 'cutout', hardness: 0.12, drop: null, chance: [[120, 0.05]] }),
  B(23, 'Spruce Log', { top: 'spruce_log_top', side: 'spruce_log', bottom: 'spruce_log_top' }, { hardness: 1.2, ...AXE }),
  B(24, 'Spruce Leaves', { all: 'spruce_leaves' }, { render: 'cutout', hardness: 0.12, drop: null, chance: [[120, 0.05]] }),
  B(25, 'Sandstone', { top: 'sandstone_top', side: 'sandstone', bottom: 'sandstone_top' }, PICK(0, { hardness: 0.48 })),
  B(26, 'Cactus', { top: 'cactus_top', side: 'cactus', bottom: 'cactus_top' }, { hardness: 0.24 }),
  B(27, 'Glowstone', { all: 'glowstone' }, { render: 'emissive', hardness: 0.18, light: 15 }),
  B(28, 'TNT', { top: 'tnt_top', side: 'tnt_side', bottom: 'tnt_bottom' }, { hardness: 0 }),
  B(29, 'Stone Bricks', { all: 'stone_bricks' }, PICK(0, { hardness: 0.9 })),
  B(30, 'Mossy Cobblestone', { all: 'mossy_cobblestone' }, PICK(0, { hardness: 1.2 })),
  B(31, 'Obsidian', { all: 'obsidian' }, PICK(3, { hardness: 30 })),
  B(32, 'Pumpkin', { top: 'pumpkin_top', side: 'pumpkin', front: 'pumpkin_face', bottom: 'pumpkin_top' }, { hardness: 0.6, ...AXE }),
  B(33, 'Melon', { top: 'melon_top', side: 'melon', bottom: 'melon_top' }, { hardness: 0.6, ...AXE }),
  B(34, 'Crafting Table', { top: 'crafting_top', side: 'crafting_side', bottom: 'oak_planks' }, { hardness: 1.5, ...AXE }),
  B(35, 'Furnace', { top: 'furnace_top', side: 'furnace_side', front: 'furnace_front', bottom: 'furnace_top' }, PICK(0, { hardness: 2.1 })),
  B(36, 'Lamp', { all: 'lamp' }, { render: 'emissive', hardness: 0.18, light: 15 }),
  B(37, 'Clay', { all: 'clay' }, { hardness: 0.36, ...SHOVEL }),
  B(38, 'Terracotta', { all: 'terracotta' }, PICK(0, { hardness: 0.75 })),
  B(39, 'Quartz', { all: 'quartz' }, PICK(0, { hardness: 0.48 })),
  B(40, 'Block of Gold', { all: 'gold_block' }, PICK(2, { hardness: 1.8 })),
  B(41, 'Block of Iron', { all: 'iron_block' }, PICK(1, { hardness: 3 })),
  B(42, 'Block of Diamond', { all: 'diamond_block' }, PICK(2, { hardness: 3 })),
  B(43, 'Block of Emerald', { all: 'emerald_block' }, PICK(2, { hardness: 3 })),
  B(44, 'Hay Bale', { top: 'hay_top', side: 'hay', bottom: 'hay_top' }, { hardness: 0.3 }),
  B(45, 'Snow Block', { all: 'snow' }, { hardness: 0.12, ...SHOVEL }),
  B(46, 'Emerald Ore', { all: 'emerald_ore' }, PICK(2, { hardness: 1.8, drop: 125 })),
  B(47, 'Redstone Ore', { all: 'redstone_ore' }, PICK(2, { hardness: 1.8, drop: [126, 4] })),
  B(48, 'Lapis Ore', { all: 'lapis_ore' }, PICK(1, { hardness: 1.8, drop: [127, 4] })),
  B(49, 'Birch Planks', { all: 'birch_planks' }, { hardness: 1.2, ...AXE }),
  B(50, 'Spruce Planks', { all: 'spruce_planks' }, { hardness: 1.2, ...AXE }),
];

const WOOL = [
  ['White', '#e9ecec'], ['Red', '#a12722'], ['Orange', '#f07613'], ['Yellow', '#f8c527'],
  ['Lime', '#70b919'], ['Green', '#546d1b'], ['Cyan', '#158991'], ['Light Blue', '#3aafd9'],
  ['Blue', '#35399d'], ['Purple', '#792aac'], ['Pink', '#ed8dac'], ['Black', '#1d1d21'],
];
WOOL.forEach(([n], i) => BLOCKS.push(B(51 + i, `${n} Wool`, { all: `wool_${i}` }, { hardness: 0.48 })));
BLOCKS.push(
  B(63, 'Torch', { all: 'torch' }, { render: 'emissive', solid: false, shape: 'torch', hardness: 0, light: 14, flatIcon: true, support: true }),
  B(64, 'Lava', { all: 'lava' }, { render: 'emissive', solid: false, liquid: 'lava', hardness: Infinity, drop: null, light: 15, damage: 4 }),
  B(65, 'Flowing Water', { all: 'water' }, { render: 'translucent', solid: false, liquid: 'water', flowing: true, hardness: Infinity, drop: null }),
  B(66, 'Flowing Lava', { all: 'lava' }, { render: 'emissive', solid: false, liquid: 'lava', flowing: true, hardness: Infinity, drop: null, light: 14, damage: 4 }),
  B(67, 'Bed', { top: 'bed_top', side: 'bed_side', bottom: 'oak_planks' }, { shape: 'bed', render: 'cutout', hardness: 0.12, ...AXE }),
);

/*
 * Redstone (68–88). States are separate ids (off/on, facing) because the world stores one byte per cell.
 * support: must sit on a solid block (pops off otherwise).
 */
const BIT = { solid: false, hardness: 0, support: true, render: 'cutout' };
BLOCKS.push(
  B(68, 'Redstone Dust', { all: 'redstone_dust_off' }, { ...BIT, shape: 'wire', drop: 126, iconTile: 'item_redstone' }),
  B(69, 'Redstone Dust (powered)', { all: 'redstone_dust_on' }, { ...BIT, shape: 'wire', render: 'emissive', drop: 126, iconTile: 'item_redstone' }),
  B(70, 'Redstone Torch', { all: 'redstone_torch_on' }, { ...BIT, shape: 'torch', render: 'emissive', light: 7, flatIcon: true }),
  B(71, 'Redstone Torch (off)', { all: 'redstone_torch_off' }, { ...BIT, shape: 'torch', drop: 70, flatIcon: true }),
  B(72, 'Lever', { all: 'lever' }, { ...BIT, shape: 'lever', hardness: 0.3, flatIcon: true }),
  B(73, 'Lever (on)', { all: 'lever' }, { ...BIT, shape: 'lever', hardness: 0.3, drop: 72, flatIcon: true }),
  B(74, 'Stone Button', { all: 'button' }, { ...BIT, shape: 'button', hardness: 0.3, flatIcon: true }),
  B(75, 'Stone Button (pressed)', { all: 'button' }, { ...BIT, shape: 'button', hardness: 0.3, drop: 74, flatIcon: true }),
  B(76, 'Pressure Plate', { all: 'plate' }, { ...BIT, shape: 'plate', hardness: 0.3, iconH: 0.18, ...PICK(-1) }),
  B(77, 'Pressure Plate (pressed)', { all: 'plate' }, { ...BIT, shape: 'plate', hardness: 0.3, drop: 76, iconH: 0.18, ...PICK(-1) }),
  B(78, 'Redstone Lamp', { all: 'redstone_lamp_off' }, { hardness: 0.18 }),
  B(79, 'Redstone Lamp (on)', { all: 'redstone_lamp_on' }, { render: 'emissive', hardness: 0.18, light: 15, drop: 78 }),
  B(80, 'Block of Redstone', { all: 'redstone_block' }, PICK(0, { hardness: 3 })),
);
// Repeaters: 81 + facing*2 + on. Facing = the way the signal travels (DIR4: +x, +z, -x, -z).
for (let d = 0; d < 4; d++) {
  for (let on = 0; on < 2; on++) {
    BLOCKS.push(B(81 + d * 2 + on, on ? 'Redstone Repeater (on)' : 'Redstone Repeater',
      { top: on ? 'repeater_on' : 'repeater_off', side: 'furnace_top', bottom: 'furnace_top', extra: on ? 'redstone_torch_on' : 'redstone_torch_off' },
      { ...BIT, shape: 'repeater', drop: 81, iconH: 0.2 }));
  }
}

// Pistons (200–217) and doors (218–233). Facing for pistons uses DIR6 (+x, -x, +y, -y, +z, -z).
const OPP6 = [1, 0, 3, 2, 5, 4];
const sixFaces = (f, front, back, side) => [0, 1, 2, 3, 4, 5].map((i) => (i === f ? front : i === OPP6[f] ? back : side));
for (let f = 0; f < 6; f++) {
  BLOCKS[200 + f] = B(200 + f, 'Piston', { six: sixFaces(f, 'piston_top', 'piston_bottom', 'piston_side'), side: 'piston_side', extra: 'piston_inner' },
    PICK(-1, { shape: 'piston', hardness: 0.9, drop: 200, iconFace: 'piston_top' }));
  BLOCKS[206 + f] = B(206 + f, 'Sticky Piston', { six: sixFaces(f, 'piston_top_sticky', 'piston_bottom', 'piston_side'), side: 'piston_side', extra: 'piston_inner' },
    PICK(-1, { shape: 'piston', hardness: 0.9, drop: 206, iconFace: 'piston_top_sticky' }));
  BLOCKS[212 + f] = B(212 + f, 'Piston Head', { six: sixFaces(f, 'piston_top', 'piston_side', 'piston_side'), side: 'piston_side', extra: 'piston_top_sticky' },
    PICK(-1, { shape: 'pistonHead', hardness: 0.9, drop: null }));
}
// Doors: 218 + facing*4 + open*2 + upperHalf (facing = DIR4 the player looked when placing it).
for (let d = 0; d < 4; d++) {
  for (let open = 0; open < 2; open++) {
    for (let up = 0; up < 2; up++) {
      BLOCKS[218 + d * 4 + open * 2 + up] = B(218 + d * 4 + open * 2 + up, 'Oak Door', { all: up ? 'door_top' : 'door_bottom' },
        { shape: 'door', render: 'cutout', solid: !open, hardness: 1.8, drop: up ? null : 218, iconTile: 'item_door', ...AXE });
    }
  }
}

export const AIR = 0;
export const WATER = 11;
export const BEDROCK = 12;
export const TNT = 28;
export const TORCH = 63;
export const LAVA = 64;
export const FLOWING_WATER = 65;
export const FLOWING_LAVA = 66;
export const BED = 67;
export const MAX_ID = BLOCKS.length - 1; // 233 (ids 89–199 are unused: 100–199 are items)
/** Every real block id (BLOCKS has holes between 89 and 199). */
export const BLOCK_IDS = BLOCKS.map((b, i) => (b ? i : -1)).filter((i) => i >= 0);

/*
 * Items (ids ≥ 100): tools, materials, food. Never placed in the world.
 */
export const ITEMS = {};
const I = (id, name, extra) => { ITEMS[id] = { id, name, ...extra }; };
export const TOOL_MATS = [
  // key, adjective, pickaxe tier, mining speed, durability, sword damage, colour
  ['wood', 'Wooden', 0, 2, 60, 4, '#a07a48'],
  ['stone', 'Stone', 1, 4, 132, 5, '#8c8c8c'],
  ['iron', 'Iron', 2, 6, 251, 6, '#e0e0e0'],
  ['gold', 'Golden', 0, 12, 33, 4, '#f5d23c'],
  ['diamond', 'Diamond', 3, 8, 1562, 7, '#5fe0d6'],
];
const TOOL_KINDS = [['pickaxe', 'Pickaxe'], ['axe', 'Axe'], ['shovel', 'Shovel'], ['sword', 'Sword']];
// Minecraft 1.9+ combat: damage per hit and attacks per second (a full-strength hit needs 1/atkSpeed s).
const AXE_DMG = [7, 9, 9, 7, 9];
TOOL_MATS.forEach(([mat, adj, tier, speed, uses, sword, color], m) => {
  const dmg = { sword, axe: AXE_DMG[m], pickaxe: sword - 2, shovel: sword - 1.5 };
  const atk = { sword: 1.6, axe: m === 0 ? 0.8 : m === 1 || m === 2 ? 0.9 : 1, pickaxe: 1.2, shovel: 1 };
  TOOL_KINDS.forEach(([kind, label], k) => I(100 + m * 4 + k, `${adj} ${label}`, {
    kind: 'tool', tool: kind, mat, tier: kind === 'pickaxe' ? tier : -1, speed, uses,
    damage: dmg[kind], atkSpeed: atk[kind], color, tile: `item_${mat}_${kind}`,
  }));
});
const M = (id, name, tile) => I(id, name, { kind: 'material', tile });
const F = (id, name, tile, food) => I(id, name, { kind: 'food', tile, food });
M(120, 'Stick', 'item_stick');
M(121, 'Coal', 'item_coal');
M(122, 'Iron Ingot', 'item_iron_ingot');
M(123, 'Gold Ingot', 'item_gold_ingot');
M(124, 'Diamond', 'item_diamond');
M(125, 'Emerald', 'item_emerald');
M(126, 'Redstone', 'item_redstone');
M(127, 'Lapis Lazuli', 'item_lapis');
M(128, 'Gunpowder', 'item_gunpowder');
M(129, 'Bone', 'item_bone');
F(130, 'Apple', 'item_apple', 4);
F(131, 'Raw Porkchop', 'item_pork_raw', 3);
F(132, 'Cooked Porkchop', 'item_pork_cooked', 8);
F(133, 'Raw Beef', 'item_beef_raw', 3);
F(134, 'Steak', 'item_beef_cooked', 8);
F(135, 'Raw Chicken', 'item_chicken_raw', 2);
F(136, 'Cooked Chicken', 'item_chicken_cooked', 6);
F(137, 'Rotten Flesh', 'item_rotten', 3);
M(138, 'Feather', 'item_feather');
M(139, 'Leather', 'item_leather');
F(140, 'Raw Mutton', 'item_mutton_raw', 2);
F(141, 'Cooked Mutton', 'item_mutton_cooked', 6);
M(142, 'Slimeball', 'item_slimeball');
I(143, 'Bow', { kind: 'bow', tile: 'item_bow', uses: 384 });
M(144, 'Arrow', 'item_arrow');
I(145, 'Shield', { kind: 'shield', tile: 'item_shield', uses: 336 });
// Armor: 146 + material*4 + slot (0 helmet, 1 chestplate, 2 leggings, 3 boots)
export const ARMOR_MATS = [
  // key, adjective, armor points per slot, durability multiplier, colour
  ['leather', 'Leather', [1, 3, 2, 1], 5, '#8a5a2e'],
  ['gold', 'Golden', [2, 5, 3, 1], 7, '#f5d23c'],
  ['iron', 'Iron', [2, 6, 5, 2], 15, '#d8d8d8'],
  ['diamond', 'Diamond', [3, 8, 6, 3], 33, '#5fe0d6'],
];
export const ARMOR_SLOTS = [['helmet', 'Helmet', 11], ['chestplate', 'Chestplate', 16], ['leggings', 'Leggings', 15], ['boots', 'Boots', 13]];
ARMOR_MATS.forEach(([mat, adj, pts, mult, color], m) => {
  ARMOR_SLOTS.forEach(([piece, label, base], k) => I(146 + m * 4 + k, `${adj} ${label}`, {
    kind: 'armor', slot: k, mat, armor: pts[k], uses: base * mult, color, tile: `item_${mat}_${piece}`,
  }));
});
M(162, 'Flint', 'item_flint');
M(163, 'String', 'item_string');
F(164, 'Spider Eye', 'item_spider_eye', 2);
ITEMS[126].places = 68; // redstone dust

export const isItem = (id) => id >= 100 && id < 200;
export const thing = (id) => (isItem(id) ? ITEMS[id] : BLOCKS[id]);
export const nameOf = (id) => (thing(id) ? thing(id).name : '?');
/** Tools, bows, shields and armor wear out and don't stack. */
export const stackable = (id) => !(ITEMS[id] && ITEMS[id].uses);
export const MAX_ITEM = Math.max(...Object.keys(ITEMS).map(Number)); // 164

/** What breaking `blockId` gives you with `held` (an item/block id or 0). Returns [[id, count], …]. */
export function dropsFor(blockId, held, rand = Math.random) {
  const b = BLOCKS[blockId];
  if (!b) return [];
  const tool = ITEMS[held];
  if (b.tier >= 0 && b.tool === 'pickaxe' && !(tool && tool.tool === 'pickaxe' && tool.tier >= b.tier)) return [];
  const out = [];
  if (b.drop != null) out.push(Array.isArray(b.drop) ? b.drop : [b.drop, 1]);
  for (const [id, p] of b.chance || []) if (rand() < p) out.push([id, 1]);
  return out;
}

/** Seconds to break `blockId` holding `held` (Infinity = can't). */
export function mineTime(blockId, held) {
  const b = BLOCKS[blockId];
  if (!b || !Number.isFinite(b.hardness)) return Infinity;
  const tool = ITEMS[held];
  const right = tool && tool.kind === 'tool' && b.tool && tool.tool === b.tool;
  const needsBetter = b.tier >= 0 && b.tool === 'pickaxe' && !(right && tool.tier >= b.tier);
  let t = b.hardness * 1.5;
  if (right) t /= tool.speed;
  if (needsBetter) t *= 3.3;
  if (tool && tool.tool === 'sword' && b.render === 'cutout') t /= 1.5;
  return t;
}

// Creative inventory order + default hotbar
const ALL_ITEMS = Object.keys(ITEMS).map(Number);
export const CREATIVE_ORDER = [1, 2, 3, 4, 29, 30, 5, 25, 6, 37, 38, 7, 21, 23, 9, 49, 50, 8, 22, 24, 10, 18, 45, 17, 19, 20,
  34, 35, 67, 218, 63, 39, 26, 32, 33, 44, 27, 36, 28, 13, 14, 15, 16, 46, 47, 48, 40, 41, 42, 43, 31, 12, 11, 64,
  ...WOOL.map((_, i) => 51 + i),
  // redstone
  126, 70, 72, 74, 76, 78, 80, 81, 200, 206,
  ...ALL_ITEMS.filter((id) => id !== 126)];
export const DEFAULT_HOTBAR = [1, 2, 4, 9, 7, 10, 63, 27, 28];

/*
 * Recipes. Ingredients are an id or a group name. station: 'table' (crafting table in your inventory or
 * within 4 blocks), 'furnace' (same, for smelting — uses fuel: coal 8, log 2, planks 1).
 */
export const GROUPS = { planks: [9, 49, 50], log: [7, 21, 23], wool: WOOL.map((_, i) => 51 + i) };
const MAT_INGREDIENT = { wood: 'planks', stone: 4, iron: 122, gold: 123, diamond: 124 };
export const RECIPES = [
  { out: [9, 4], in: [[7, 1]] }, { out: [49, 4], in: [[21, 1]] }, { out: [50, 4], in: [[23, 1]] },
  { out: [120, 4], in: [['planks', 2]] },
  { out: [34, 1], in: [['planks', 4]] },
  { out: [63, 4], in: [[121, 1], [120, 1]] },
  ...TOOL_MATS.flatMap(([mat], m) => [[0, 3, 2], [1, 3, 2], [2, 1, 2], [3, 2, 1]].map(([k, a, s]) => ({
    out: [100 + m * 4 + k, 1], in: [[MAT_INGREDIENT[mat], a], [120, s]], station: 'table',
  }))),
  { out: [35, 1], in: [[4, 8]], station: 'table' },
  { out: [67, 1], in: [['wool', 3], ['planks', 3]], station: 'table' },
  { out: [20, 1], in: [['planks', 6], [139, 3]], station: 'table' },
  { out: [28, 1], in: [[128, 5], [5, 4]], station: 'table' },
  { out: [29, 4], in: [[3, 4]] }, { out: [25, 1], in: [[5, 4]] }, { out: [19, 1], in: [[37, 4]] },
  { out: [30, 1], in: [[4, 1], [8, 1]] },
  { out: [36, 1], in: [[27, 1], [10, 4]], station: 'table' },
  { out: [27, 1], in: [[126, 4], [123, 1]], station: 'table' },
  { out: [41, 1], in: [[122, 9]], station: 'table' }, { out: [122, 9], in: [[41, 1]] },
  { out: [40, 1], in: [[123, 9]], station: 'table' }, { out: [123, 9], in: [[40, 1]] },
  { out: [42, 1], in: [[124, 9]], station: 'table' }, { out: [124, 9], in: [[42, 1]] },
  { out: [43, 1], in: [[125, 9]], station: 'table' }, { out: [125, 9], in: [[43, 1]] },
  { out: [59, 1], in: [[51, 1], [127, 1]] }, { out: [52, 1], in: [[51, 1], [126, 1]] },
  // redstone
  { out: [70, 1], in: [[126, 1], [120, 1]] },
  { out: [72, 1], in: [[120, 1], [4, 1]] },
  { out: [74, 1], in: [[3, 1]] },
  { out: [76, 1], in: [[3, 2]] },
  { out: [78, 1], in: [[126, 4], [27, 1]], station: 'table' },
  { out: [80, 1], in: [[126, 9]], station: 'table' }, { out: [126, 9], in: [[80, 1]] },
  { out: [81, 1], in: [[70, 2], [126, 1], [3, 3]], station: 'table' },
  { out: [200, 1], in: [['planks', 3], [4, 4], [122, 1], [126, 1]], station: 'table' },
  { out: [206, 1], in: [[200, 1], [142, 1]] },
  { out: [218, 3], in: [['planks', 6]], station: 'table' },
  // combat
  { out: [143, 1], in: [[120, 3], [163, 3]], station: 'table' },
  { out: [144, 4], in: [[162, 1], [120, 1], [138, 1]] },
  { out: [145, 1], in: [['planks', 6], [122, 1]], station: 'table' },
  ...ARMOR_MATS.flatMap(([mat], m) => [5, 8, 7, 4].map((n, k) => ({
    out: [146 + m * 4 + k, 1], in: [[{ leather: 139, gold: 123, iron: 122, diamond: 124 }[mat], n]], station: 'table',
  }))),
  { out: [51, 1], in: [[163, 4]] },
  // smelting
  ...[[14, 122], [15, 123], [5, 10], [4, 3], [37, 38], [7, 121], [21, 121], [23, 121], [131, 132], [133, 134], [135, 136], [140, 141], [26, 56]]
    .map(([a, b]) => ({ out: [b, 1], in: [[a, 1]], station: 'furnace' })),
];
export const FUEL = { 121: 8, 7: 2, 21: 2, 23: 2, 9: 1, 49: 1, 50: 1, 120: 0.5 };

export const matches = (ingredient, id) => (typeof ingredient === 'string' ? GROUPS[ingredient].includes(id) : ingredient === id);

// ------------------------------------------------------------------ painting
const hex = (h) => {
  const n = parseInt(h.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

class Tile {
  constructor(seed) {
    this.d = new Uint8ClampedArray(TILE * TILE * 4);
    this.r = rng(seed);
  }

  set(x, y, [r, g, b], a = 255) {
    if (x < 0 || y < 0 || x >= TILE || y >= TILE) return;
    const i = (y * TILE + x) * 4;
    this.d[i] = r; this.d[i + 1] = g; this.d[i + 2] = b; this.d[i + 3] = a;
  }

  get(x, y) {
    const i = (y * TILE + x) * 4;
    return [this.d[i], this.d[i + 1], this.d[i + 2]];
  }

  alpha(x, y, a) {
    this.d[(y * TILE + x) * 4 + 3] = a;
  }

  /** Base colour with per-pixel brightness jitter. */
  noise(color, v = 0.15, a = 255) {
    const c = typeof color === 'string' ? hex(color) : color;
    for (let y = 0; y < TILE; y++) {
      for (let x = 0; x < TILE; x++) {
        const k = 1 + (this.r() - 0.5) * 2 * v;
        this.set(x, y, c.map((n) => n * k), a);
      }
    }
    return this;
  }

  shade(x, y, k) {
    this.set(x, y, this.get(x, y).map((n) => n * k));
  }

  speckle(color, count, size = 1) {
    const c = hex(color);
    for (let i = 0; i < count; i++) {
      const x = Math.floor(this.r() * TILE);
      const y = Math.floor(this.r() * TILE);
      for (let dx = 0; dx < size; dx++) for (let dy = 0; dy < size; dy++) this.set(x + dx, y + dy, c.map((n) => n * (0.85 + this.r() * 0.3)));
    }
    return this;
  }
}

const PAINTERS = {};
const P = (name, fn) => { PAINTERS[name] = fn; };

const dirtFill = (t) => t.noise('#866043', 0.22).speckle('#5d3f28', 18).speckle('#9c7656', 10);
P('dirt', dirtFill);
P('grass_top', (t) => t.noise('#62a83f', 0.2).speckle('#4c8a31', 30).speckle('#79bd55', 14));
P('grass_side', (t) => {
  dirtFill(t);
  for (let x = 0; x < TILE; x++) {
    const h = 3 + Math.floor(t.r() * 2.6);
    for (let y = 0; y < h; y++) t.set(x, y, hex('#62a83f').map((n) => n * (0.85 + t.r() * 0.3)));
  }
});
P('stone', (t) => t.noise('#7d7d7d', 0.12).speckle('#686868', 22).speckle('#909090', 12));
const cobble = (t, base = '#7a7a7a') => {
  t.noise(base, 0.1);
  const pts = Array.from({ length: 7 }, () => [t.r() * 16, t.r() * 16, 0.8 + t.r() * 0.35]);
  for (let y = 0; y < TILE; y++) {
    for (let x = 0; x < TILE; x++) {
      const ds = pts.map(([px, py]) => Math.min(...[-16, 0, 16].flatMap((ox) => [-16, 0, 16].map((oy) => Math.hypot(x - px - ox, y - py - oy)))));
      const sorted = [...ds].sort((a, b) => a - b);
      const nearest = ds.indexOf(sorted[0]);
      if (sorted[1] - sorted[0] < 1.1) t.shade(x, y, 0.55);
      else t.shade(x, y, pts[nearest][2]);
    }
  }
  return t;
};
P('cobblestone', (t) => cobble(t));
P('mossy_cobblestone', (t) => { cobble(t); t.speckle('#4f7a2c', 26, 2); });
P('sand', (t) => t.noise('#dbcf8e', 0.08).speckle('#c8ba78', 20));
P('gravel', (t) => {
  const pal = ['#8a8580', '#6e6a66', '#a19b94', '#5c5753', '#7d736b'].map(hex);
  for (let y = 0; y < TILE; y++) for (let x = 0; x < TILE; x++) t.set(x, y, pal[Math.floor(t.r() * pal.length)]);
});
const logSide = (t, base, dark) => {
  t.noise(base, 0.08);
  for (let x = 0; x < TILE; x++) {
    if (t.r() < 0.35) for (let y = 0; y < TILE; y++) if (t.r() < 0.8) t.set(x, y, hex(dark).map((n) => n * (0.9 + t.r() * 0.2)));
  }
};
const logTop = (t, bark, a, b) => {
  for (let y = 0; y < TILE; y++) {
    for (let x = 0; x < TILE; x++) {
      const d = Math.max(Math.abs(x - 7.5), Math.abs(y - 7.5));
      const c = d > 6.5 ? hex(bark) : Math.floor(d) % 2 ? hex(a) : hex(b);
      t.set(x, y, c.map((n) => n * (0.93 + t.r() * 0.14)));
    }
  }
};
P('oak_log', (t) => logSide(t, '#6b5130', '#4f3a22'));
P('oak_log_top', (t) => logTop(t, '#6b5130', '#b4905a', '#9c7a48'));
P('birch_log', (t) => {
  t.noise('#dcd8cc', 0.06);
  for (let i = 0; i < 9; i++) {
    const y = Math.floor(t.r() * 16);
    const x = Math.floor(t.r() * 12);
    const w = 2 + Math.floor(t.r() * 4);
    for (let k = 0; k < w; k++) t.set(x + k, y, hex('#2b2b2b'));
  }
});
P('birch_log_top', (t) => logTop(t, '#dcd8cc', '#d6c48b', '#c4b078'));
P('spruce_log', (t) => logSide(t, '#4a3420', '#35251a'));
P('spruce_log_top', (t) => logTop(t, '#4a3420', '#7d5c37', '#6a4c2d'));
const leaves = (t, c, holes = 0.16) => {
  t.noise(c, 0.25);
  for (let y = 0; y < TILE; y++) for (let x = 0; x < TILE; x++) if (t.r() < holes) t.alpha(x, y, 0);
};
P('oak_leaves', (t) => leaves(t, '#3f8a2e'));
P('birch_leaves', (t) => leaves(t, '#6aa84f'));
P('spruce_leaves', (t) => leaves(t, '#2f5d3a', 0.12));
const planks = (t, base) => {
  t.noise(base, 0.07);
  for (let row = 0; row < 4; row++) {
    const y0 = row * 4;
    for (let x = 0; x < TILE; x++) t.shade(x, y0 + 3, 0.7);
    const seam = Math.floor(t.r() * 16);
    for (let y = y0; y < y0 + 3; y++) t.shade(seam, y, 0.72);
  }
};
P('oak_planks', (t) => planks(t, '#b08a52'));
P('birch_planks', (t) => planks(t, '#d6c48b'));
P('spruce_planks', (t) => planks(t, '#6e4f2f'));
P('glass', (t) => {
  for (let y = 0; y < TILE; y++) for (let x = 0; x < TILE; x++) t.set(x, y, [255, 255, 255], 0);
  for (let i = 0; i < TILE; i++) {
    t.set(i, 0, hex('#d6eef6')); t.set(i, 15, hex('#d6eef6')); t.set(0, i, hex('#d6eef6')); t.set(15, i, hex('#d6eef6'));
  }
  for (let i = 3; i < 8; i++) t.set(i, 11 - i, hex('#eef9fc'));
  t.set(11, 4, hex('#eef9fc')); t.set(12, 3, hex('#eef9fc'));
});
P('water', (t) => t.noise('#3c6fd6', 0.08, 170));
P('ice', (t) => {
  t.noise('#9fc8f2', 0.06, 205);
  for (let i = 0; i < 3; i++) {
    let x = Math.floor(t.r() * 16);
    for (let y = Math.floor(t.r() * 8); y < 16 && t.r() < 0.93; y++) {
      t.set(x, y, hex('#e8f4ff'), 225);
      x += t.r() < 0.5 ? 0 : 1;
    }
  }
});
P('bedrock', (t) => {
  const pal = ['#2e2e2e', '#565656', '#1b1b1b', '#7a7a7a', '#3e3e3e'].map(hex);
  for (let y = 0; y < TILE; y++) for (let x = 0; x < TILE; x++) t.set(x, y, pal[Math.floor(t.r() * pal.length)]);
});
const ore = (color, hi) => (t) => {
  PAINTERS.stone(t);
  for (let i = 0; i < 4; i++) {
    const x = 2 + Math.floor(t.r() * 11);
    const y = 2 + Math.floor(t.r() * 11);
    [[0, 0], [1, 0], [0, 1], [1, 1], [-1, 0], [0, -1]].forEach(([dx, dy], k) => {
      if (k < 4 || t.r() < 0.5) t.set(x + dx, y + dy, hex(k === 0 ? hi : color));
    });
  }
};
P('coal_ore', ore('#2a2a2a', '#4a4a4a'));
P('iron_ore', ore('#c99e7d', '#e2c4a8'));
P('gold_ore', ore('#e8c628', '#fff08a'));
P('diamond_ore', ore('#4fd6cf', '#c4fffb'));
P('emerald_ore', ore('#2dbd5c', '#9ff2b8'));
P('redstone_ore', ore('#b81b1b', '#ff5a5a'));
P('lapis_ore', ore('#2a4fb3', '#6a8cf0'));
P('snow', (t) => t.noise('#f3f7fa', 0.04).speckle('#dfe8ef', 12));
P('snow_side', (t) => {
  dirtFill(t);
  for (let x = 0; x < TILE; x++) {
    const h = 3 + Math.floor(t.r() * 2.5);
    for (let y = 0; y < h; y++) t.set(x, y, hex('#f3f7fa').map((n) => n * (0.95 + t.r() * 0.05)));
  }
});
const bricks = (t, brick, mortar, rows = 4, w = 8) => {
  t.noise(brick, 0.1);
  const rh = TILE / rows;
  for (let row = 0; row < rows; row++) {
    const y0 = row * rh;
    for (let x = 0; x < TILE; x++) t.set(x, y0 + rh - 1, hex(mortar));
    const off = row % 2 ? w / 2 : 0;
    for (let x = off; x < TILE; x += w) for (let y = y0; y < y0 + rh - 1; y++) t.set(x, y, hex(mortar));
  }
};
P('bricks', (t) => bricks(t, '#984c3c', '#bcb4ac'));
P('stone_bricks', (t) => bricks(t, '#7b7b7b', '#5a5a5a', 2, 16));
P('bookshelf', (t) => {
  planks(t, '#b08a52');
  const cols = ['#8e2a22', '#2d5aa0', '#3b7a2e', '#a07a22', '#5a2f7a', '#2a2a2a'].map(hex);
  for (const y0 of [2, 9]) {
    for (let x = 1; x < 15; x++) {
      const c = cols[Math.floor(t.r() * cols.length)];
      const h = 4 + Math.floor(t.r() * 2);
      for (let y = y0 + (5 - h); y < y0 + 5; y++) t.set(x, y, c.map((n) => n * (0.85 + t.r() * 0.2)));
    }
  }
});
P('sandstone', (t) => {
  t.noise('#d8c88a', 0.05);
  for (let x = 0; x < TILE; x++) { t.set(x, 4, hex('#c9b878')); t.set(x, 10, hex('#c9b878')); t.set(x, 11, hex('#cfbe7e')); }
});
P('sandstone_top', (t) => t.noise('#dccf93', 0.05));
P('cactus', (t) => {
  t.noise('#3e8a35', 0.08);
  for (const x of [2, 7, 12]) for (let y = 0; y < TILE; y++) t.shade(x, y, 0.75);
  for (let i = 0; i < 6; i++) t.set(1 + Math.floor(t.r() * 14), Math.floor(t.r() * 16), hex('#e6e2b5'));
});
P('cactus_top', (t) => { t.noise('#4c9a42', 0.08); for (let i = 3; i < 13; i++) { t.shade(i, 3, 0.8); t.shade(i, 12, 0.8); t.shade(3, i, 0.8); t.shade(12, i, 0.8); } });
P('glowstone', (t) => {
  t.noise('#e8b44a', 0.12);
  t.speckle('#fff2a8', 26, 2).speckle('#a8702a', 14);
});
P('tnt_side', (t) => {
  t.noise('#c23b22', 0.08);
  for (let y = 5; y < 11; y++) for (let x = 0; x < TILE; x++) t.set(x, y, hex('#ecebe4'));
  const glyphs = { T: ['111', '010', '010', '010'], N: ['101', '111', '111', '101'] };
  let x0 = 3;
  for (const ch of 'TNT') {
    glyphs[ch].forEach((row, dy) => [...row].forEach((b, dx) => { if (b === '1') t.set(x0 + dx, 6 + dy, hex('#1c1c1c')); }));
    x0 += 4;
  }
});
P('tnt_top', (t) => { t.noise('#c23b22', 0.08); for (let y = 5; y < 11; y++) for (let x = 5; x < 11; x++) t.set(x, y, hex('#9a9a9a')); t.set(7, 7, hex('#222')); t.set(8, 8, hex('#222')); });
P('tnt_bottom', (t) => t.noise('#a8341e', 0.08));
P('obsidian', (t) => t.noise('#1b1426', 0.18).speckle('#3d2a5c', 18).speckle('#5c3f8a', 6));
P('pumpkin', (t) => { t.noise('#d9861c', 0.06); for (const x of [0, 4, 8, 12]) for (let y = 0; y < TILE; y++) t.shade(x, y, 0.8); });
P('pumpkin_face', (t) => {
  PAINTERS.pumpkin(t);
  const k = hex('#2a1606');
  [[3, 5], [4, 5], [4, 4], [11, 5], [12, 5], [11, 4]].forEach(([x, y]) => t.set(x, y, k));
  for (let x = 3; x < 13; x++) t.set(x, 10, k);
  for (const x of [4, 6, 9, 11]) t.set(x, 11, k);
});
P('pumpkin_top', (t) => { t.noise('#c97a18', 0.06); for (let y = 6; y < 10; y++) for (let x = 6; x < 10; x++) t.set(x, y, hex('#5a4a1e')); });
P('melon', (t) => { t.noise('#5a9e2e', 0.06); for (let x = 1; x < 16; x += 3) for (let y = 0; y < TILE; y++) t.shade(x, y, 0.72); });
P('melon_top', (t) => t.noise('#7ab04a', 0.08).speckle('#5a9e2e', 20));
P('crafting_top', (t) => {
  planks(t, '#a07a48');
  for (let i = 0; i < TILE; i++) { t.set(i, 0, hex('#5a4026')); t.set(i, 15, hex('#5a4026')); t.set(0, i, hex('#5a4026')); t.set(15, i, hex('#5a4026')); }
  for (let i = 2; i < 14; i++) { t.set(i, 5, hex('#6e5030')); t.set(i, 10, hex('#6e5030')); t.set(5, i, hex('#6e5030')); t.set(10, i, hex('#6e5030')); }
});
P('crafting_side', (t) => {
  planks(t, '#b08a52');
  for (let y = 4; y < 12; y++) t.set(4, y, hex('#555'));
  for (let x = 2; x < 7; x++) t.set(x, 4, hex('#888'));
  for (let y = 5; y < 13; y++) t.set(11, y, hex('#6b4f2a'));
  for (let x = 9; x < 14; x++) t.set(x, 5, hex('#999'));
});
const smoothStone = (t, c = '#6f6f6f') => { t.noise(c, 0.08); for (let i = 0; i < TILE; i++) { t.shade(i, 0, 0.8); t.shade(i, 15, 0.7); t.shade(0, i, 0.8); t.shade(15, i, 0.7); } };
P('furnace_side', (t) => smoothStone(t));
P('furnace_top', (t) => smoothStone(t, '#7a7a7a'));
P('furnace_front', (t) => {
  smoothStone(t);
  for (let y = 8; y < 14; y++) for (let x = 3; x < 13; x++) t.set(x, y, hex(y > 11 ? '#f08a24' : '#1e1e1e'));
  for (let x = 3; x < 13; x++) t.set(x, 3, hex('#4a4a4a'));
});
P('lamp', (t) => {
  t.noise('#f3c45a', 0.12).speckle('#fff4c2', 22, 2);
  for (let i = 0; i < TILE; i++) { t.set(i, 0, hex('#7a4a22')); t.set(i, 15, hex('#7a4a22')); t.set(0, i, hex('#7a4a22')); t.set(15, i, hex('#7a4a22')); }
  for (let i = 0; i < TILE; i++) { t.set(i, 7, hex('#a0682a')); t.set(7, i, hex('#a0682a')); }
});
P('clay', (t) => t.noise('#a0a6b2', 0.05));
P('terracotta', (t) => t.noise('#a35b3c', 0.06));
P('quartz', (t) => { t.noise('#ece7e0', 0.03); for (let i = 0; i < TILE; i++) { t.shade(i, 0, 0.94); t.shade(0, i, 0.94); } });
const metal = (c, hi) => (t) => {
  t.noise(c, 0.04);
  for (let i = 0; i < TILE; i++) { t.shade(i, 15, 0.75); t.shade(15, i, 0.75); t.set(i, 0, hex(hi)); t.set(0, i, hex(hi)); }
  for (let i = 2; i < 6; i++) t.set(i, 2, hex(hi));
};
P('gold_block', metal('#f2cf3a', '#fff6a8'));
P('iron_block', metal('#d6d6d6', '#ffffff'));
P('diamond_block', metal('#5fe0d6', '#d2fffb'));
P('emerald_block', metal('#3fc069', '#b5f7ca'));
P('hay', (t) => { t.noise('#c9a227', 0.12); for (let x = 0; x < TILE; x++) { t.set(x, 3, hex('#7a3f1a')); t.set(x, 12, hex('#7a3f1a')); } });
P('hay_top', (t) => t.noise('#c9a227', 0.18).speckle('#a07f18', 26));
WOOL.forEach(([, c], i) => P(`wool_${i}`, (t) => {
  t.noise(c, 0.05);
  for (let y = 0; y < TILE; y++) for (let x = 0; x < TILE; x++) if ((x + y * 3) % 4 === 0) t.shade(x, y, 0.9);
}));

// ---------------------------------------------------------- new blocks
P('torch', (t) => {
  for (let y = 0; y < TILE; y++) for (let x = 0; x < TILE; x++) t.set(x, y, [0, 0, 0], 0);
  for (let y = 6; y < 16; y++) { t.set(7, y, hex('#7a5a32')); t.set(8, y, hex('#5e4426')); }
  [[7, 3, '#fff6b0'], [8, 3, '#ffe060'], [7, 4, '#ffd040'], [8, 4, '#ffb020'], [7, 5, '#ff9a20'], [8, 5, '#e07010'], [7, 2, '#fff']]
    .forEach(([x, y, c]) => t.set(x, y, hex(c)));
});
P('lava', (t) => { t.noise('#d4501a', 0.15).speckle('#ffb030', 30, 2).speckle('#ff7a1a', 20).speckle('#8a2a0a', 10); });
P('bed_top', (t) => {
  t.noise('#b52a2a', 0.06);
  for (let y = 0; y < 5; y++) for (let x = 1; x < 15; x++) t.set(x, y, hex('#ececec').map((n) => n * (0.95 + t.r() * 0.05)));
  for (let x = 0; x < TILE; x++) t.shade(x, 5, 0.8);
});
P('bed_side', (t) => {
  for (let y = 0; y < TILE; y++) for (let x = 0; x < TILE; x++) t.set(x, y, [0, 0, 0], 0);
  for (let y = 7; y < 11; y++) for (let x = 0; x < TILE; x++) t.set(x, y, hex(y === 7 ? '#c84040' : '#a32424'));
  for (let y = 11; y < 16; y++) { t.set(0, y, hex('#7a5a32')); t.set(1, y, hex('#7a5a32')); t.set(14, y, hex('#7a5a32')); t.set(15, y, hex('#7a5a32')); }
  for (let x = 0; x < TILE; x++) t.set(x, 11, hex('#9c7a48'));
});

// ------------------------------------------------------------- redstone
const dustTile = (base, hi) => (t) => t.noise(base, 0.25).speckle(hi, 26);
P('redstone_dust_off', dustTile('#62100c', '#821e14'));
P('redstone_dust_on', dustTile('#e8200f', '#ff7a5a'));
const redTorch = (lit) => (t) => {
  clearTile(t);
  for (let y = 6; y < 16; y++) { t.set(7, y, hex('#7a5a32')); t.set(8, y, hex('#5e4426')); }
  const c = lit ? ['#ffd0c0', '#ff3a20', '#e01e10', '#b01008', '#ff6040'] : ['#7a3a30', '#5a1a14', '#4a1410', '#3a0e0a', '#6a2a20'];
  [[7, 2, c[0]], [8, 2, c[4]], [7, 3, c[1]], [8, 3, c[2]], [7, 4, c[2]], [8, 4, c[3]], [7, 5, c[3]], [8, 5, c[3]]].forEach(([x, y, k]) => t.set(x, y, hex(k)));
};
P('redstone_torch_on', redTorch(true));
P('redstone_torch_off', redTorch(false));
P('lever', (t) => {
  clearTile(t);
  for (let y = 12; y < 16; y++) for (let x = 4; x < 12; x++) t.set(x, y, hex('#7a7a7a').map((n) => n * (0.8 + t.r() * 0.35)));
  for (let y = 2; y < 12; y++) { t.set(7, y, hex('#8a6a3a')); t.set(8, y, hex('#6b4f2a')); }
});
P('button', (t) => {
  clearTile(t);
  for (let y = 6; y < 10; y++) for (let x = 5; x < 11; x++) t.set(x, y, hex(y === 6 ? '#9a9a9a' : y === 9 ? '#6a6a6a' : '#828282').map((n) => n * (0.92 + t.r() * 0.12)));
});
P('plate', (t) => smoothStone(t, '#7f7f7f'));
P('redstone_lamp_off', (t) => {
  t.noise('#5a3420', 0.15);
  for (let i = 0; i < TILE; i++) { t.set(i, 0, hex('#3a2014')); t.set(i, 15, hex('#3a2014')); t.set(0, i, hex('#3a2014')); t.set(15, i, hex('#3a2014')); }
  for (let y = 3; y < 13; y++) for (let x = 3; x < 13; x++) if ((x + y) % 3 === 0) t.set(x, y, hex('#7a4a2a'));
});
P('redstone_lamp_on', (t) => {
  t.noise('#f6b955', 0.1).speckle('#fff0c0', 26, 2);
  for (let i = 0; i < TILE; i++) { t.set(i, 0, hex('#9a5a24')); t.set(i, 15, hex('#9a5a24')); t.set(0, i, hex('#9a5a24')); t.set(15, i, hex('#9a5a24')); }
  for (let y = 3; y < 13; y++) for (let x = 3; x < 13; x++) if ((x + y) % 3 === 0) t.set(x, y, hex('#ffe8a8'));
});
P('redstone_block', (t) => {
  t.noise('#b8180e', 0.1);
  for (let y = 0; y < TILE; y += 4) for (let x = 0; x < TILE; x++) t.shade(x, y, 0.7);
  for (let x = 0; x < TILE; x += 4) for (let y = 0; y < TILE; y++) t.shade(x, y, 0.7);
  t.speckle('#ff5a40', 10);
});
// Repeater top: the arrow points "up" in the image (the mesher rotates it to the repeater's facing).
const repeaterTop = (on) => (t) => {
  smoothStone(t, '#a3a3a3');
  const r = on ? '#f0281a' : '#6a1410';
  for (let y = 3; y < 15; y++) { t.set(7, y, hex(r)); t.set(8, y, hex(r)); }
  [[6, 3], [9, 3], [5, 4], [10, 4], [7, 2], [8, 2]].forEach(([x, y]) => t.set(x, y, hex(r)));
};
P('repeater_off', repeaterTop(false));
P('repeater_on', repeaterTop(true));
P('piston_top', (t) => {
  planks(t, '#b08a52');
  for (let i = 0; i < TILE; i++) { t.set(i, 0, hex('#8c8c8c')); t.set(0, i, hex('#8c8c8c')); t.set(i, 15, hex('#6c6c6c')); t.set(15, i, hex('#6c6c6c')); }
  for (let y = 6; y < 10; y++) for (let x = 6; x < 10; x++) t.set(x, y, hex('#9a9a9a'));
});
P('piston_top_sticky', (t) => {
  PAINTERS.piston_top(t);
  for (let y = 2; y < 14; y++) for (let x = 2; x < 14; x++) if ((x - 7.5) ** 2 + (y - 7.5) ** 2 < 34) t.set(x, y, hex('#6cc04a').map((n) => n * (0.85 + t.r() * 0.3)));
  t.set(5, 5, hex('#b8f0a0')); t.set(6, 5, hex('#a0e088'));
});
P('piston_side', (t) => {
  cobble(t, '#7a7a7a');
  for (let y = 0; y < 4; y++) for (let x = 0; x < TILE; x++) t.set(x, y, hex('#b08a52').map((n) => n * (0.88 + t.r() * 0.2)));
  for (let x = 0; x < TILE; x++) t.set(x, 4, hex('#5a5a5a'));
});
P('piston_bottom', (t) => {
  smoothStone(t, '#6c6c6c');
  for (let y = 5; y < 11; y++) for (let x = 5; x < 11; x++) t.set(x, y, hex('#4a4a4a'));
});
P('piston_inner', (t) => {
  t.noise('#4e4e4e', 0.08);
  for (let y = 6; y < 10; y++) for (let x = 6; x < 10; x++) t.set(x, y, hex('#a07a48'));
});
const door = (top) => (t) => {
  for (let y = 0; y < TILE; y++) for (let x = 0; x < TILE; x++) t.set(x, y, hex(x % 5 === 0 ? '#7a5a32' : '#9c7646').map((n) => n * (0.9 + t.r() * 0.15)));
  for (let i = 0; i < TILE; i++) { t.set(0, i, hex('#5e4426')); t.set(15, i, hex('#5e4426')); }
  if (top) {
    for (let i = 0; i < TILE; i++) t.set(i, 0, hex('#5e4426'));
    for (const [x0, y0] of [[2, 2], [9, 2], [2, 8], [9, 8]]) for (let y = y0; y < y0 + 5; y++) for (let x = x0; x < x0 + 5; x++) t.set(x, y, [0, 0, 0], 0);
  } else {
    for (let i = 0; i < TILE; i++) t.set(i, 15, hex('#5e4426'));
    for (let x = 2; x < 14; x++) { t.set(x, 4, hex('#6e5030')); t.set(x, 11, hex('#6e5030')); }
    t.set(12, 1, hex('#3a3a3a')); t.set(12, 2, hex('#3a3a3a'));
  }
};
P('door_top', door(true));
P('door_bottom', door(false));

// ---------------------------------------------------------------- items
const clearTile = (t) => { for (let y = 0; y < TILE; y++) for (let x = 0; x < TILE; x++) t.set(x, y, [0, 0, 0], 0); return t; };
const dot = (t, x, y, c) => t.set(Math.round(x), Math.round(y), typeof c === 'string' ? hex(c) : c);
function line(t, x0, y0, x1, y1, c, c2) {
  const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0));
  for (let i = 0; i <= n; i++) {
    const x = x0 + ((x1 - x0) * i) / n; const y = y0 + ((y1 - y0) * i) / n;
    dot(t, x, y, c2 && i % 2 ? c2 : c);
  }
}
function disc(t, cx, cy, r, c, jitter = 0.12) {
  for (let y = 0; y < TILE; y++) {
    for (let x = 0; x < TILE; x++) {
      if ((x - cx) ** 2 + (y - cy) ** 2 <= r * r) t.set(x, y, hex(c).map((n) => n * (1 + (t.r() - 0.5) * jitter * 2)));
    }
  }
}
/** Dark 1-px outline around everything drawn, so items read clearly on any background. */
function outline(t) {
  const solid = (x, y) => x >= 0 && y >= 0 && x < TILE && y < TILE && t.d[(y * TILE + x) * 4 + 3] > 0;
  const mark = [];
  for (let y = 0; y < TILE; y++) {
    for (let x = 0; x < TILE; x++) {
      if (!solid(x, y) && (solid(x - 1, y) || solid(x + 1, y) || solid(x, y - 1) || solid(x, y + 1))) mark.push([x, y]);
    }
  }
  for (const [x, y] of mark) t.set(x, y, [24, 20, 28], 230);
}
const shadeHex = (c, k) => `#${hex(c).map((n) => Math.max(0, Math.min(255, Math.round(n * k))).toString(16).padStart(2, '0')).join('')}`;
const handle = (t, len = 9) => line(t, 2, 13, 2 + len, 13 - len, '#7a5a32', '#5e4426');

TOOL_MATS.forEach(([mat, , , , , , color]) => {
  const hi = shadeHex(color, 1.25); const lo = shadeHex(color, 0.7);
  P(`item_${mat}_pickaxe`, (t) => {
    clearTile(t);
    handle(t, 9);
    for (let i = 0; i <= 10; i++) {
      const s = i / 10;
      const x = 3 + s * 10 + Math.sin(Math.PI * s) * 2.6; const y = 2 + s * 10 - Math.sin(Math.PI * s) * 2.6;
      dot(t, x, y, i % 3 ? color : hi);
      dot(t, x - 0.7, y + 0.7, lo);
    }
    outline(t);
  });
  P(`item_${mat}_axe`, (t) => {
    clearTile(t);
    handle(t, 10);
    for (let y = 1; y < 8; y++) for (let x = 8; x < 14; x++) if (x - 8 + (7 - y) >= 2 && x + y >= 12 && x - y <= 9) dot(t, x, y, y < 3 ? hi : x > 11 ? lo : color);
    outline(t);
  });
  P(`item_${mat}_shovel`, (t) => {
    clearTile(t);
    handle(t, 8);
    for (let y = 1; y < 6; y++) for (let x = 10; x < 15; x++) if ((x - 12) ** 2 + (y - 3.2) ** 2 < 6) dot(t, x, y, y < 3 ? hi : color);
    outline(t);
  });
  P(`item_${mat}_sword`, (t) => {
    clearTile(t);
    line(t, 5, 10, 14, 1, color);
    line(t, 6, 10, 14, 2, lo);
    line(t, 5, 9, 13, 1, hi);
    line(t, 3, 8, 7, 12, '#5e4426');
    line(t, 2, 13, 4, 11, '#7a5a32');
    outline(t);
  });
});
P('item_stick', (t) => { clearTile(t); line(t, 3, 13, 12, 4, '#8a6a3a', '#6b4f2a'); outline(t); });
P('item_coal', (t) => { clearTile(t); disc(t, 8, 8.5, 5, '#2a2a2a', 0.3); dot(t, 6, 6, '#5a5a5a'); dot(t, 7, 6, '#4a4a4a'); outline(t); });
const ingot = (c) => (t) => {
  clearTile(t);
  for (let y = 6; y < 11; y++) for (let x = 3 + (10 - y); x < 13 + (10 - y) - 2; x++) dot(t, x, y, y === 6 ? shadeHex(c, 1.25) : y > 8 ? shadeHex(c, 0.8) : c);
  outline(t);
};
P('item_iron_ingot', ingot('#d8d8d8'));
P('item_gold_ingot', ingot('#f5d23c'));
const gem = (c, tall = 0) => (t) => {
  clearTile(t);
  for (let y = 2 - tall; y < 14 + tall; y++) {
    const half = 6 - Math.abs(y - 8) * (6 / (6 + tall));
    for (let x = Math.ceil(8 - half); x < 8 + half; x++) dot(t, x, y, y < 7 ? shadeHex(c, 1.3) : x < 8 ? c : shadeHex(c, 0.75));
  }
  dot(t, 6, 5, '#ffffff');
  outline(t);
};
P('item_diamond', gem('#5fe0d6'));
P('item_emerald', gem('#3fc069', 1));
const dust = (c) => (t) => { clearTile(t); for (let i = 0; i < 28; i++) { const a = t.r() * 6.28; const r = t.r() * 5; dot(t, 8 + Math.cos(a) * r, 9 + Math.sin(a) * r * 0.7, shadeHex(c, 0.8 + t.r() * 0.5)); } outline(t); };
P('item_redstone', dust('#c81e1e'));
P('item_gunpowder', dust('#6e6e6e'));
P('item_lapis', (t) => { clearTile(t); disc(t, 8, 8, 4.5, '#2a4fb3', 0.25); dot(t, 6, 6, '#7a9cf0'); outline(t); });
P('item_bone', (t) => {
  clearTile(t);
  line(t, 4, 12, 12, 4, '#ece8dc'); line(t, 5, 12, 12, 5, '#d4cfc0');
  [[3, 12], [4, 13], [3, 13], [12, 3], [13, 4], [13, 3]].forEach(([x, y]) => dot(t, x, y, '#ece8dc'));
  outline(t);
});
P('item_apple', (t) => {
  clearTile(t);
  disc(t, 8, 9, 5, '#d42a2a', 0.1);
  dot(t, 6, 7, '#ff8a8a'); dot(t, 6, 8, '#f05a5a');
  dot(t, 8, 3, '#5e4426'); dot(t, 8, 4, '#5e4426'); dot(t, 9, 3, '#3e8a35'); dot(t, 10, 3, '#3e8a35'); dot(t, 10, 2, '#3e8a35');
  outline(t);
});
const meat = (c, fat) => (t) => {
  clearTile(t);
  for (let y = 4; y < 13; y++) for (let x = 3; x < 13; x++) if ((x - 8) ** 2 / 25 + (y - 8.5) ** 2 / 16 < 1) dot(t, x, y, c);
  for (let x = 4; x < 12; x++) dot(t, x, 6 + Math.round(Math.sin(x) * 0.6), fat);
  outline(t);
};
P('item_pork_raw', meat('#f0a0a0', '#fbe4e0'));
P('item_pork_cooked', meat('#c88a50', '#e8c890'));
P('item_beef_raw', meat('#c83a3a', '#f0d0c8'));
P('item_beef_cooked', meat('#6a3a1e', '#8a5a2e'));
P('item_mutton_raw', meat('#d05a5a', '#f8e0d8'));
P('item_mutton_cooked', meat('#8a4a28', '#b07a4a'));
const leg = (c) => (t) => {
  clearTile(t);
  disc(t, 6, 7, 4, c, 0.1);
  line(t, 8, 9, 12, 13, '#efe9dc'); dot(t, 13, 13, '#efe9dc'); dot(t, 12, 14, '#efe9dc');
  outline(t);
};
P('item_chicken_raw', leg('#f4c0b0'));
P('item_chicken_cooked', leg('#d0904a'));
P('item_rotten', (t) => { meat('#7a8a4a', '#5a6a3a')(t); dot(t, 6, 9, '#3a4a2a'); dot(t, 9, 10, '#3a4a2a'); });
P('item_feather', (t) => { clearTile(t); line(t, 3, 13, 12, 3, '#f4f4f4'); line(t, 5, 12, 13, 4, '#d8d8d8'); line(t, 4, 11, 11, 3, '#ffffff'); outline(t); });
P('item_leather', (t) => {
  clearTile(t);
  for (let y = 3; y < 13; y++) for (let x = 3; x < 13; x++) if ((x - 8) ** 2 + (y - 8) ** 2 < 30) dot(t, x, y, (x + y) % 5 ? '#8a5a2e' : '#7a4a22');
  outline(t);
});

P('item_slimeball', (t) => { clearTile(t); disc(t, 8, 8.5, 4.5, '#6cc04a', 0.15); dot(t, 6, 6, '#c8f8b0'); dot(t, 7, 6, '#a8e890'); outline(t); });
P('item_flint', (t) => {
  clearTile(t);
  for (let y = 4; y < 14; y++) for (let x = 4; x < 12; x++) if (Math.abs(x - 8) + Math.abs(y - 9) * 0.7 < 5) dot(t, x, y, y < 8 ? '#5a5a5e' : '#38383c');
  dot(t, 6, 7, '#8a8a90');
  outline(t);
});
P('item_string', (t) => { clearTile(t); for (let i = 0; i <= 12; i++) dot(t, 2 + i, 8 + Math.round(Math.sin(i * 0.9) * 3), '#f0f0f0'); outline(t); });
P('item_spider_eye', (t) => { clearTile(t); disc(t, 8, 8.5, 4.5, '#8a1a3a', 0.15); disc(t, 8, 8.5, 2, '#d03050', 0.1); dot(t, 7, 7, '#ffb0c0'); outline(t); });
P('item_bow', (t) => {
  clearTile(t);
  for (let i = 0; i <= 14; i++) { const a = (i / 14) * Math.PI; dot(t, 3 + Math.sin(a) * 6 + (i / 14) * 2, 1 + i, i % 4 ? '#7a5a32' : '#5e4426'); }
  line(t, 4, 1, 4, 15, '#e8e8e8');
  outline(t);
});
P('item_arrow', (t) => {
  clearTile(t);
  line(t, 3, 13, 12, 4, '#8a6a3a');
  [[12, 3], [13, 3], [13, 4], [12, 2], [14, 2]].forEach(([x, y]) => dot(t, x, y, '#b0b0b0'));
  [[2, 12], [3, 14], [2, 14], [4, 14], [2, 13]].forEach(([x, y]) => dot(t, x, y, '#f0f0f0'));
  outline(t);
});
P('item_shield', (t) => {
  clearTile(t);
  for (let y = 2; y < 15; y++) {
    const half = y < 10 ? 5 : 5 - (y - 9);
    for (let x = 8 - half; x < 8 + half; x++) dot(t, x, y, x === 8 - half || x === 7 + half || y === 2 ? '#8c8c8c' : (x % 3 ? '#9c7646' : '#8a6a3a'));
  }
  for (let y = 6; y < 9; y++) for (let x = 6; x < 10; x++) dot(t, x, y, '#b8b8b8');
  outline(t);
});
const ARMOR_SHAPES = {
  helmet: ['..xxxxxxxxxx..', '.xxxxxxxxxxxx.', '.xx........xx.', '.xx........xx.', '.xx........xx.'],
  chestplate: ['xxx......xxx', 'xxxx....xxxx', 'xxxxxxxxxxxx', '.xxxxxxxxxx.', '..xxxxxxxx..', '..xxxxxxxx..', '..xxxxxxxx..', '..xxxxxxxx..', '..xxxxxxxx..'],
  leggings: ['xxxxxxxxxx', 'xxxxxxxxxx', 'xxxx..xxxx', 'xxx....xxx', 'xxx....xxx', 'xxx....xxx', 'xxx....xxx', 'xxx....xxx', 'xxx....xxx'],
  boots: ['xxx....xxx', 'xxx....xxx', 'xxx....xxx', 'xxxx...xxxx', 'xxxx...xxxx'],
};
ARMOR_MATS.forEach(([mat, , , , color]) => {
  ARMOR_SLOTS.forEach(([piece]) => P(`item_${mat}_${piece}`, (t) => {
    clearTile(t);
    const rows = ARMOR_SHAPES[piece];
    const w = Math.max(...rows.map((r) => r.length));
    const x0 = Math.floor((TILE - w) / 2); const y0 = Math.floor((TILE - rows.length) / 2);
    rows.forEach((r, dy) => [...r].forEach((ch, dx) => {
      if (ch === 'x') dot(t, x0 + dx, y0 + dy, dy === 0 ? shadeHex(color, 1.25) : dx < 2 ? shadeHex(color, 1.1) : dx > w - 3 ? shadeHex(color, 0.75) : color);
    }));
    outline(t);
  }));
});
P('item_door', (t) => {
  clearTile(t);
  for (let y = 0; y < TILE; y++) for (let x = 4; x < 12; x++) dot(t, x, y, x === 4 || x === 11 || y === 0 || y === 15 ? '#5e4426' : '#9c7646');
  for (const [x0, y0] of [[5, 2], [8, 2]]) for (let y = y0; y < y0 + 4; y++) for (let x = x0; x < x0 + 2; x++) t.set(x, y, [0, 0, 0], 0);
  dot(t, 10, 9, '#3a3a3a');
  outline(t);
});

// ------------------------------------------------------------------- atlas
/** Paint every tile into a 256×256 canvas. */
export function buildAtlas() {
  const names = Object.keys(PAINTERS);
  const size = TILE * ATLAS_TILES;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const g = canvas.getContext('2d');
  const tileIndex = {};
  const tileAvg = {};
  names.forEach((name, i) => {
    const t = new Tile(i * 7919 + 17);
    PAINTERS[name](t);
    g.putImageData(new ImageData(t.d, TILE, TILE), (i % ATLAS_TILES) * TILE, Math.floor(i / ATLAS_TILES) * TILE);
    tileIndex[name] = i;
    let r = 0; let gg = 0; let b = 0; let n = 0;
    for (let p = 0; p < t.d.length; p += 4) if (t.d[p + 3] > 100) { r += t.d[p]; gg += t.d[p + 1]; b += t.d[p + 2]; n++; }
    tileAvg[name] = n ? [r / n / 255, gg / n / 255, b / n / 255] : [1, 1, 1];
  });

  // faces[id] = [+x, -x, +y, -y, +z, -z] tile indices (blocks only), plus [6] = an extra tile some shapes use
  // (piston inner face, repeater torches, sticky piston head).
  if (names.length > ATLAS_TILES * ATLAS_TILES) throw new Error('Texture atlas is full');
  const faces = BLOCKS.map((b) => {
    if (!b.tex) return null;
    const t = b.tex;
    if (t.six) return [...t.six.map((n) => tileIndex[n]), tileIndex[t.extra || t.six[0]]];
    const side = t.all || t.side;
    const top = t.all || t.top || side;
    const bottom = t.all || t.bottom || top;
    const front = t.front || side;
    return [side, side, top, bottom, front, side, t.extra || side].map((n) => tileIndex[n]);
  });
  const avgColor = BLOCKS.map((b) => (b.tex ? tileAvg[b.tex.all || b.tex.side] : [1, 1, 1]));
  /** Atlas tile for flat (item-style) rendering of anything. */
  const flatTile = (id) => {
    if (isItem(id)) return tileIndex[ITEMS[id].tile];
    const b = BLOCKS[id];
    if (b && b.iconTile) return tileIndex[b.iconTile];
    return faces[id] ? faces[id][4] : 0;
  };

  const iconCache = new Map();
  /** Icon (data URL): isometric cube (or slab) for blocks, flat sprite for items/torches. Cached. */
  function icon(id, px = 48) {
    const key = `${id}:${px}`;
    if (iconCache.has(key)) return iconCache.get(key);
    const c = document.createElement('canvas');
    c.width = px; c.height = px;
    const x = c.getContext('2d');
    x.imageSmoothingEnabled = false;
    const drawTile = (tile, dx, dy, w, h, sy = 0, sh = TILE) => x.drawImage(canvas, (tile % ATLAS_TILES) * TILE, Math.floor(tile / ATLAS_TILES) * TILE + sy, TILE, sh, dx, dy, w, h);
    const b = BLOCKS[id];
    if (isItem(id) || (b && (b.flatIcon || b.iconTile))) {
      drawTile(flatTile(id), px * 0.08, px * 0.08, px * 0.84, px * 0.84);
    } else {
      const f = faces[id];
      if (!f) return '';
      const s = px / 64;
      const hgt = b.iconH || 1; // slabs (pressure plate, repeater) are drawn shorter
      const drop = (1 - hgt) * 28;
      const front = b.iconFace ? tileIndex[b.iconFace] : f[4];
      const draw = (tile, m, shade, side) => {
        x.setTransform(m[0] * s, m[1] * s, m[2] * s, m[3] * s, m[4] * s, (m[5] + drop) * s);
        if (side) drawTile(tile, 0, 0, TILE, TILE * hgt, TILE * (1 - hgt), TILE * hgt);
        else drawTile(tile, 0, 0, TILE, TILE);
        if (shade) {
          x.fillStyle = `rgba(0,0,0,${shade})`;
          x.globalCompositeOperation = 'source-atop';
          x.fillRect(0, 0, TILE, side ? TILE * hgt : TILE);
          x.globalCompositeOperation = 'source-over';
        }
      };
      // left (+z face), right (+x face), top
      const sideT = b.iconFace ? tileIndex[b.tex.side] : null; // pistons: face up, sides around
      draw(sideT ?? front, [1.75, 0.875, 0, 1.75, 4, 18], 0.25, true);
      draw(sideT ?? f[0], [1.75, -0.875, 0, 1.75, 32, 32], 0.42, true);
      draw(b.iconFace ? front : f[2], [1.75, -0.875, 1.75, 0.875, 4, 18], 0);
    }
    const url = c.toDataURL();
    iconCache.set(key, url);
    return url;
  }

  return { canvas, tileIndex, faces, avgColor, icon, flatTile };
}
