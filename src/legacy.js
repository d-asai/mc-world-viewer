// ---------- pre-1.13 numeric ids -> modern block states ----------
const DYES = 'white,orange,magenta,light_blue,yellow,lime,pink,gray,light_gray,cyan,purple,blue,brown,green,red,black'.split(',');
const LEGACY = (() => {
  const T = [], WOOD = 'oak,spruce,birch,jungle,acacia,dark_oak'.split(',');
  const F6 = 'down,up,north,south,west,east'.split(','), H = 'south,west,north,east'.split(',');
  const tf = (v) => (v ? 'true' : 'false'), pick = (s) => { const a = s.split(','); return (m) => [a[m] || a[0]]; };
  const set = (id, v) => { T[id] = typeof v === 'function' ? v : () => [v]; };
  const many = (o) => { for (const k in o) set(+k, o[k]); };
  const dyed = (n) => (m) => [DYES[m & 15] + n];
  const wall4 = (m) => F6[m & 7] && (m & 7) > 1 ? F6[m & 7] : 'north';
  const stairs = (n) => (m) => [n, { facing: ['east', 'west', 'south', 'north'][m & 3], half: m & 4 ? 'top' : 'bottom', shape: 'straight' }];
  const slab = (list) => { const a = list.split(','); return [(m) => [a[m & 7] || a[0], { type: m & 8 ? 'top' : 'bottom' }], (m) => [a[m & 7] || a[0], { type: 'double' }]]; };
  const log = (o) => (m) => { const w = WOOD[(m & 3) + o] || WOOD[o]; return m >> 2 === 3 ? [w + '_wood', { axis: 'y' }] : [w + '_log', { axis: ['y', 'x', 'z'][m >> 2] }]; };
  const door = (n) => (m) => m & 8 ? [n, { half: 'upper', hinge: m & 1 ? 'right' : 'left', powered: tf(m & 2) }] : [n, { half: 'lower', facing: ['east', 'south', 'west', 'north'][m & 3], open: tf(m & 4) }];
  const trap = (n) => (m) => [n, { facing: ['north', 'south', 'west', 'east'][m & 3], open: tf(m & 4), half: m & 8 ? 'top' : 'bottom' }];
  const rail = (n, p) => (m) => [n, { shape: ['north_south', 'east_west', 'ascending_east', 'ascending_west', 'ascending_north', 'ascending_south', 'south_east', 'south_west', 'north_west', 'north_east'][p ? Math.min(m & 7, 5) : Math.min(m, 9)], ...(p && { powered: tf(m & 8) }) }];
  const torch = (n, w, lit) => (m) => { const x = lit === undefined ? {} : { lit }; return m > 0 && m < 5 ? [w, { facing: ['', 'east', 'west', 'south', 'north'][m], ...x }] : [n, x]; };
  const button = (n) => (m) => { const d = m & 7; return [n, { powered: tf(m & 8), ...(d === 0 ? { face: 'ceiling', facing: 'north' } : d >= 5 ? { face: 'floor', facing: 'north' } : { face: 'wall', facing: ['', 'east', 'west', 'south', 'north'][d] }) }]; };
  const facing6 = (n, k, bit) => (m) => [n, { facing: F6[m & 7] || 'north', ...(bit && { [k]: tf(m & 8) }) }];
  const horiz = (n, x) => (m) => [n, { facing: H[m & 3], ...(x && x(m)) }];
  const front = (n, x) => (m) => [n, { facing: wall4(m), ...x }];
  const gate = (n) => horiz(n, (m) => ({ open: tf(m & 4), powered: tf(m & 8) }));
  const pillar = (n) => (m) => [n, { axis: { 4: 'x', 8: 'z' }[m & 12] || 'y' }];
  const age = (n, max = 7, k = 'age') => (m) => [n, { [k]: String(Math.min(m, max)) }];
  const mush = (n) => (m) => {
    if (m === 10 || m === 15) { const e = tf(m === 15); return ['mushroom_stem', { north: 'true', south: 'true', east: 'true', west: 'true', up: e, down: e }]; }
    const all = m >= 11, z = m >= 1 && m <= 9;
    return [n, { up: tf(all || z), down: tf(all), north: tf(all || (z && m <= 3)), south: tf(all || (z && m >= 7)), west: tf(all || (z && m % 3 === 1)), east: tf(all || (z && m % 3 === 0)) }];
  };
  const stem = (n) => age(n);
  many({
    0: 'air', 1: pick('stone,granite,polished_granite,diorite,polished_diorite,andesite,polished_andesite'), 2: 'grass_block', 3: pick('dirt,coarse_dirt,podzol'), 4: 'cobblestone',
    5: (m) => [(WOOD[m] || 'oak') + '_planks'], 6: (m) => [(WOOD[m & 7] || 'oak') + '_sapling', { stage: m & 8 ? '1' : '0' }], 7: 'bedrock',
    8: (m) => ['water', { level: String(m) }], 9: (m) => ['water', { level: String(m) }], 10: (m) => ['lava', { level: String(m) }], 11: (m) => ['lava', { level: String(m) }],
    12: pick('sand,red_sand'), 13: 'gravel', 14: 'gold_ore', 15: 'iron_ore', 16: 'coal_ore', 17: log(0), 18: (m) => [WOOD[m & 3] + '_leaves'], 19: pick('sponge,wet_sponge'), 20: 'glass',
    21: 'lapis_ore', 22: 'lapis_block', 23: facing6('dispenser', 'triggered', 1), 24: pick('sandstone,chiseled_sandstone,cut_sandstone'), 25: 'note_block',
    26: horiz('red_bed', (m) => ({ part: m & 8 ? 'head' : 'foot', occupied: tf(m & 4) })), 27: rail('powered_rail', 1), 28: rail('detector_rail', 1), 29: facing6('sticky_piston', 'extended', 1), 30: 'cobweb',
    31: pick('dead_bush,short_grass,fern'), 32: 'dead_bush', 33: facing6('piston', 'extended', 1), 34: (m) => ['piston_head', { facing: F6[m & 7] || 'up', type: m & 8 ? 'sticky' : 'normal' }], 35: dyed('_wool'), 36: 'moving_piston',
    37: 'dandelion', 38: pick('poppy,blue_orchid,allium,azure_bluet,red_tulip,orange_tulip,white_tulip,pink_tulip,oxeye_daisy'), 39: 'brown_mushroom', 40: 'red_mushroom', 41: 'gold_block', 42: 'iron_block',
    45: 'bricks', 46: 'tnt', 47: 'bookshelf', 48: 'mossy_cobblestone', 49: 'obsidian', 50: torch('torch', 'wall_torch'), 51: 'fire', 52: 'spawner', 53: stairs('oak_stairs'), 54: front('chest'), 55: age('redstone_wire', 15, 'power'),
    56: 'diamond_ore', 57: 'diamond_block', 58: 'crafting_table', 59: age('wheat'), 60: age('farmland', 7, 'moisture'), 61: front('furnace', { lit: 'false' }), 62: front('furnace', { lit: 'true' }), 63: age('oak_sign', 15, 'rotation'), 64: door('oak_door'),
    65: front('ladder'), 66: rail('rail'), 67: stairs('cobblestone_stairs'), 68: front('oak_wall_sign'),
    69: (m) => { const d = m & 7; return ['lever', { powered: tf(m & 8), ...(d === 0 || d === 7 ? { face: 'ceiling', facing: d ? 'north' : 'west' } : d > 4 ? { face: 'floor', facing: d === 5 ? 'north' : 'west' } : { face: 'wall', facing: ['', 'east', 'west', 'south', 'north'][d] }) }]; },
    70: (m) => ['stone_pressure_plate', { powered: tf(m & 1) }], 71: door('iron_door'), 72: (m) => ['oak_pressure_plate', { powered: tf(m & 1) }], 73: () => ['redstone_ore', { lit: 'false' }], 74: () => ['redstone_ore', { lit: 'true' }],
    75: torch('redstone_torch', 'redstone_wall_torch', 'false'), 76: torch('redstone_torch', 'redstone_wall_torch', 'true'), 77: button('stone_button'), 78: (m) => ['snow', { layers: String((m & 7) + 1) }], 79: 'ice', 80: 'snow_block', 81: age('cactus', 15), 82: 'clay', 83: age('sugar_cane', 15),
    84: (m) => ['jukebox', { has_record: tf(m) }], 85: 'oak_fence', 86: horiz('carved_pumpkin'), 87: 'netherrack', 88: 'soul_sand', 89: 'glowstone', 90: (m) => ['nether_portal', { axis: m === 2 ? 'z' : 'x' }], 91: horiz('jack_o_lantern'), 92: age('cake', 6, 'bites'),
    93: horiz('repeater', (m) => ({ delay: String((m >> 2) + 1), powered: 'false' })), 94: horiz('repeater', (m) => ({ delay: String((m >> 2) + 1), powered: 'true' })), 95: dyed('_stained_glass'), 96: trap('oak_trapdoor'),
    97: pick('infested_stone,infested_cobblestone,infested_stone_bricks,infested_mossy_stone_bricks,infested_cracked_stone_bricks,infested_chiseled_stone_bricks'), 98: pick('stone_bricks,mossy_stone_bricks,cracked_stone_bricks,chiseled_stone_bricks'),
    99: mush('brown_mushroom_block'), 100: mush('red_mushroom_block'), 101: 'iron_bars', 102: 'glass_pane', 103: 'melon', 104: stem('pumpkin_stem'), 105: stem('melon_stem'), 106: (m) => ['vine', { south: tf(m & 1), west: tf(m & 2), north: tf(m & 4), east: tf(m & 8) }],
    107: gate('oak_fence_gate'), 108: stairs('brick_stairs'), 109: stairs('stone_brick_stairs'), 110: 'mycelium', 111: 'lily_pad', 112: 'nether_bricks', 113: 'nether_brick_fence', 114: stairs('nether_brick_stairs'), 115: age('nether_wart', 3), 116: 'enchanting_table',
    117: (m) => ['brewing_stand', { has_bottle_0: tf(m & 1), has_bottle_1: tf(m & 2), has_bottle_2: tf(m & 4) }], 118: (m) => m ? ['water_cauldron', { level: String(Math.min(m, 3)) }] : ['cauldron'], 119: 'end_portal', 120: horiz('end_portal_frame', (m) => ({ eye: tf(m & 4) })), 121: 'end_stone', 122: 'dragon_egg',
    123: () => ['redstone_lamp', { lit: 'false' }], 124: () => ['redstone_lamp', { lit: 'true' }], 127: horiz('cocoa', (m) => ({ age: String(Math.min(m >> 2, 2)) })), 128: stairs('sandstone_stairs'), 129: 'emerald_ore', 130: front('ender_chest'),
    131: horiz('tripwire_hook', (m) => ({ attached: tf(m & 4), powered: tf(m & 8) })), 132: (m) => ['tripwire', { powered: tf(m & 1), attached: tf(m & 4) }], 133: 'emerald_block', 134: stairs('spruce_stairs'), 135: stairs('birch_stairs'), 136: stairs('jungle_stairs'), 137: facing6('command_block', 'conditional', 1), 138: 'beacon',
    139: pick('cobblestone_wall,mossy_cobblestone_wall'), 140: 'flower_pot', 141: age('carrots'), 142: age('potatoes'), 143: button('oak_button'), 144: (m) => (m & 7) > 1 ? ['skeleton_wall_skull', { facing: wall4(m & 7) }] : ['skeleton_skull', { rotation: '0' }],
    145: (m) => [['anvil', 'chipped_anvil', 'damaged_anvil'][m >> 2] || 'anvil', { facing: H[m & 3] }], 146: front('trapped_chest'), 147: age('light_weighted_pressure_plate', 15, 'power'), 148: age('heavy_weighted_pressure_plate', 15, 'power'),
    149: horiz('comparator', (m) => ({ mode: m & 4 ? 'subtract' : 'compare', powered: tf(m & 8) })), 150: horiz('comparator', (m) => ({ mode: m & 4 ? 'subtract' : 'compare', powered: 'true' })), 151: (m) => ['daylight_detector', { power: String(m), inverted: 'false' }], 152: 'redstone_block', 153: 'nether_quartz_ore',
    154: (m) => ['hopper', { facing: (m & 7) === 0 ? 'down' : wall4(m), enabled: tf(!(m & 8)) }], 155: (m) => m === 1 ? ['chiseled_quartz_block'] : m > 1 && m < 5 ? ['quartz_pillar', { axis: ['y', 'x', 'z'][m - 2] }] : ['quartz_block'], 156: stairs('quartz_stairs'), 157: rail('activator_rail', 1), 158: facing6('dropper', 'triggered', 1),
    159: dyed('_terracotta'), 160: dyed('_stained_glass_pane'), 161: (m) => [m & 1 ? 'dark_oak_leaves' : 'acacia_leaves'], 162: (m) => log(4)(m & 13), 163: stairs('acacia_stairs'), 164: stairs('dark_oak_stairs'), 165: 'slime_block', 166: 'barrier', 167: trap('iron_trapdoor'), 168: pick('prismarine,prismarine_bricks,dark_prismarine'), 169: 'sea_lantern',
    170: pillar('hay_block'), 171: dyed('_carpet'), 172: 'terracotta', 173: 'coal_block', 174: 'packed_ice', 175: (m) => m & 8 ? ['large_fern', { half: 'upper' }] : [['sunflower', 'lilac', 'tall_grass', 'large_fern', 'rose_bush', 'peony'][m] || 'sunflower', { half: 'lower' }],
    176: age('white_banner', 15, 'rotation'), 177: front('white_wall_banner'), 178: (m) => ['daylight_detector', { power: String(m), inverted: 'true' }], 179: pick('red_sandstone,chiseled_red_sandstone,cut_red_sandstone'), 180: stairs('red_sandstone_stairs'),
    198: facing6('end_rod'), 199: 'chorus_plant', 200: age('chorus_flower', 5), 201: 'purpur_block', 202: pillar('purpur_pillar'), 203: stairs('purpur_stairs'), 206: 'end_stone_bricks', 207: age('beetroots', 3), 208: 'dirt_path', 209: 'end_gateway',
    210: facing6('repeating_command_block', 'conditional', 1), 211: facing6('chain_command_block', 'conditional', 1), 212: age('frosted_ice', 3), 213: 'magma_block', 214: 'nether_wart_block', 215: 'red_nether_bricks', 216: pillar('bone_block'), 217: 'structure_void', 218: facing6('observer', 'powered', 1),
    251: dyed('_concrete'), 252: dyed('_concrete_powder'), 255: (m) => ['structure_block', { mode: ['save', 'load', 'corner', 'data'][m & 3] }],
  });
  const S1 = slab('smooth_stone_slab,sandstone_slab,petrified_oak_slab,cobblestone_slab,brick_slab,stone_brick_slab,nether_brick_slab,quartz_slab'), S2 = slab(WOOD.map((w) => w + '_slab').join()), S3 = slab('red_sandstone_slab'), S4 = slab('purpur_slab');
  T[44] = S1[0]; T[126] = S2[0]; T[182] = S3[0]; T[205] = S4[0]; T[125] = S2[1]; T[181] = S3[1]; T[204] = S4[1];
  // "Full" double slabs (meta 8+) are the seamless variants.
  T[43] = (m) => m === 8 ? ['smooth_stone'] : m === 9 ? ['smooth_sandstone'] : m === 15 ? ['smooth_quartz'] : S1[1](m);
  const inner = T[181]; T[181] = (m) => m === 8 ? ['smooth_red_sandstone'] : inner(m);
  ['spruce', 'birch', 'jungle', 'dark_oak', 'acacia'].forEach((w, i) => { set(183 + i, gate(w + '_fence_gate')); set(188 + i, w + '_fence'); });
  ['spruce', 'birch', 'jungle', 'acacia', 'dark_oak'].forEach((w, i) => set(193 + i, door(w + '_door')));
  DYES.forEach((d, i) => { set(219 + i, facing6(d + '_shulker_box')); set(235 + i, horiz(d + '_glazed_terracotta')); });
  return T;
})();

// Classic and Indev used ids 21-36 for a different cloth palette, and a few Indev-only ids.
const CLASSIC_CLOTH = 'red,orange,yellow,lime,green,green,cyan,light_blue,blue,purple,purple,magenta,pink,gray,light_gray,white'.split(',');
function classicState(id, meta, indev) {
  if (id >= 21 && id <= 36) return [CLASSIC_CLOTH[id - 21] + '_wool'];
  if (id === 43) return ['smooth_stone_slab', { type: 'double' }];
  if (id === 44) return ['smooth_stone_slab', { type: 'bottom' }];
  if (indev) {
    if (id === 50) return LEGACY[50](meta);
    if (id === 52) return ['water', { level: '0' }];
    if (id === 53) return ['lava', { level: '0' }];
    if (id === 54) return ['chest', { facing: 'north' }];
    if (id === 55) return ['iron_block'];
    if (id === 61 || id === 62) return ['furnace', { facing: 'north', lit: id === 62 ? 'true' : 'false' }];
  } else if (id >= 50) return ['stone'];
  return LEGACY[id] ? LEGACY[id](meta) : null;
}

// Numeric biome ids used before 1.18, already mapped to current names.
const LEGACY_BIOMES = { 0: 'ocean', 1: 'plains', 2: 'desert', 3: 'windswept_hills', 4: 'forest', 5: 'taiga', 6: 'swamp', 7: 'river', 8: 'nether_wastes', 9: 'the_end', 10: 'frozen_ocean', 11: 'frozen_river', 12: 'snowy_plains', 13: 'snowy_plains', 14: 'mushroom_fields', 15: 'mushroom_fields', 16: 'beach', 17: 'desert', 18: 'forest', 19: 'taiga', 20: 'windswept_hills', 21: 'jungle', 22: 'jungle', 23: 'sparse_jungle', 24: 'deep_ocean', 25: 'stony_shore', 26: 'snowy_beach', 27: 'birch_forest', 28: 'birch_forest', 29: 'dark_forest', 30: 'snowy_taiga', 31: 'snowy_taiga', 32: 'old_growth_pine_taiga', 33: 'old_growth_pine_taiga', 34: 'windswept_forest', 35: 'savanna', 36: 'savanna_plateau', 37: 'badlands', 38: 'wooded_badlands', 39: 'badlands', 40: 'small_end_islands', 41: 'end_midlands', 42: 'end_highlands', 43: 'end_barrens', 44: 'warm_ocean', 45: 'lukewarm_ocean', 46: 'cold_ocean', 47: 'deep_ocean', 48: 'deep_lukewarm_ocean', 49: 'deep_cold_ocean', 50: 'deep_frozen_ocean', 127: 'the_void', 129: 'sunflower_plains', 130: 'desert', 131: 'windswept_gravelly_hills', 132: 'flower_forest', 133: 'taiga', 134: 'swamp', 140: 'ice_spikes', 149: 'jungle', 151: 'sparse_jungle', 155: 'old_growth_birch_forest', 156: 'old_growth_birch_forest', 157: 'dark_forest', 158: 'snowy_taiga', 160: 'old_growth_spruce_taiga', 161: 'old_growth_spruce_taiga', 162: 'windswept_gravelly_hills', 163: 'windswept_savanna', 164: 'windswept_savanna', 165: 'eroded_badlands', 166: 'wooded_badlands', 167: 'badlands', 168: 'bamboo_jungle', 169: 'bamboo_jungle', 170: 'soul_sand_valley', 171: 'crimson_forest', 172: 'warped_forest', 173: 'basalt_deltas', 174: 'dripstone_caves', 175: 'lush_caves', 177: 'meadow', 178: 'grove', 179: 'snowy_slopes', 180: 'frozen_peaks', 181: 'jagged_peaks', 182: 'stony_peaks' };

// Names that changed after the 1.13 flattening. Older worlds (and older jars) use the left side.
const RENAMED = { grass: 'short_grass', grass_path: 'dirt_path', sign: 'oak_sign', wall_sign: 'oak_wall_sign', chain: 'iron_chain', rose_red: 'red_dye', flowing_water: 'water', flowing_lava: 'lava', mob_spawner: 'spawner', portal: 'nether_portal', magma: 'magma_block', melon_block: 'melon', prismarine_bricks_slab: 'prismarine_brick_slab', prismarine_bricks_stairs: 'prismarine_brick_stairs' };
