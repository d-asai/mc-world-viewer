// ---------- the world survey: items, mobs, structures, portals and time spent, read chunk by chunk ----------
const ITEM_NUM = 'iron_shovel iron_pickaxe iron_axe flint_and_steel apple bow arrow coal diamond iron_ingot gold_ingot iron_sword wooden_sword wooden_shovel wooden_pickaxe wooden_axe stone_sword stone_shovel stone_pickaxe stone_axe diamond_sword diamond_shovel diamond_pickaxe diamond_axe stick bowl mushroom_stew golden_sword golden_shovel golden_pickaxe golden_axe string feather gunpowder wooden_hoe stone_hoe iron_hoe diamond_hoe golden_hoe wheat_seeds wheat bread leather_helmet leather_chestplate leather_leggings leather_boots chainmail_helmet chainmail_chestplate chainmail_leggings chainmail_boots iron_helmet iron_chestplate iron_leggings iron_boots diamond_helmet diamond_chestplate diamond_leggings diamond_boots golden_helmet golden_chestplate golden_leggings golden_boots flint porkchop cooked_porkchop painting golden_apple oak_sign oak_door bucket water_bucket lava_bucket minecart saddle iron_door redstone snowball oak_boat leather milk_bucket brick clay_ball sugar_cane paper book slime_ball chest_minecart furnace_minecart egg compass fishing_rod clock glowstone_dust fish cooked_fish dye bone sugar cake bed repeater cookie filled_map shears melon_slice pumpkin_seeds melon_seeds beef cooked_beef chicken cooked_chicken rotten_flesh ender_pearl blaze_rod ghast_tear gold_nugget nether_wart potion glass_bottle spider_eye fermented_spider_eye blaze_powder magma_cream brewing_stand cauldron ender_eye glistering_melon_slice spawn_egg experience_bottle fire_charge writable_book written_book emerald item_frame flower_pot carrot potato baked_potato poisonous_potato map golden_carrot skull carrot_on_a_stick nether_star pumpkin_pie firework_rocket firework_star enchanted_book comparator nether_brick quartz tnt_minecart hopper_minecart'.split(' '); // ids 256 to 408
const ITEM_OLD = { reeds: 'sugar_cane', cooked_fished: 'cooked_fish', melon: 'melon_slice', speckled_melon: 'glistering_melon_slice', netherbrick: 'nether_brick', fireworks: 'firework_rocket', firework_charge: 'firework_star', web: 'cobweb', sign: 'oak_sign', wooden_door: 'oak_door', boat: 'oak_boat', melon_block: 'melon', lit_pumpkin: 'jack_o_lantern', chorus_fruit_popped: 'popped_chorus_fruit', grass: 'grass_block', hardened_clay: 'terracotta', slime: 'slime_block', noteblock: 'note_block', golden_rail: 'powered_rail', waterlily: 'lily_pad', brick_block: 'bricks', quartz_ore: 'nether_quartz_ore', fence: 'oak_fence', fence_gate: 'oak_fence_gate', trapdoor: 'oak_trapdoor', wooden_button: 'oak_button', wooden_pressure_plate: 'oak_pressure_plate', deadbush: 'dead_bush', yellow_flower: 'dandelion', snow: 'snow_block', snow_layer: 'snow', mob_spawner: 'spawner' };
const DYE_ITEMS = 'ink_sac red_dye green_dye cocoa_beans lapis_lazuli purple_dye cyan_dye light_gray_dye gray_dye pink_dye lime_dye yellow_dye light_blue_dye magenta_dye orange_dye bone_meal'.split(' '), WOOD6 = ['oak', 'spruce', 'birch', 'jungle', 'acacia', 'dark_oak'];
const ENCH_NUM = { 0: 'protection', 1: 'fire_protection', 2: 'feather_falling', 3: 'blast_protection', 4: 'projectile_protection', 5: 'respiration', 6: 'aqua_affinity', 7: 'thorns', 8: 'depth_strider', 9: 'frost_walker', 10: 'binding_curse', 16: 'sharpness', 17: 'smite', 18: 'bane_of_arthropods', 19: 'knockback', 20: 'fire_aspect', 21: 'looting', 22: 'sweeping', 32: 'efficiency', 33: 'silk_touch', 34: 'unbreaking', 35: 'fortune', 48: 'power', 49: 'punch', 50: 'flame', 51: 'infinity', 61: 'luck_of_the_sea', 62: 'lure', 70: 'mending', 71: 'vanishing_curse' };
const noMc = (s) => String(s).replace(/^minecraft:/, '');

/** Today's name of an item stack, without "minecraft:". Before 1.13 the kind of wool, dye or wood was a separate number. */
function itemId(v) {
  let id = v.id; const d = v.Damage; if (typeof id === 'number') { if (id < 256) { const r = LEGACY[id] && LEGACY[id](d & 15); return r ? noMc(r[0]) : 'block_' + id; } id = ITEM_NUM[id - 256] || 'item_' + id; }
  id = noMc(id); if (d === undefined || id.includes(':')) return id; id = ITEM_OLD[id] || id;
  if (id === 'dye') return DYE_ITEMS[d & 15]; if (/^(wool|carpet|stained_glass|stained_glass_pane|concrete|concrete_powder)$/.test(id)) return DYES[d & 15] + '_' + id; if (id === 'stained_hardened_clay') return DYES[d & 15] + '_terracotta'; if (id === 'banner') return DYES[15 - (d & 15)] + '_banner'; if (id === 'bed') return DYES[d & 15 || 14] + '_bed';
  if (/^(planks|sapling)$/.test(id)) return (WOOD6[d & 7] || 'oak') + '_' + id; if (/^(log|leaves)2?$/.test(id)) return (WOOD6[(d & 3) + (id.endsWith('2') ? 4 : 0)] || 'oak') + '_' + id.replace('2', ''); if (id === 'coal' && d) return 'charcoal'; if (id === 'golden_apple' && d) return 'enchanted_golden_apple'; if (id === 'stone') return ['stone', 'granite', 'polished_granite', 'diorite', 'polished_diorite', 'andesite', 'polished_andesite'][d] || id;
  if (id === 'fish') return ['cod', 'salmon', 'tropical_fish', 'pufferfish'][d] || 'cod'; if (id === 'cooked_fish') return d ? 'cooked_salmon' : 'cooked_cod'; if (id === 'skull') return ['skeleton_skull', 'wither_skeleton_skull', 'zombie_head', 'player_head', 'creeper_head', 'dragon_head'][d] || 'skeleton_skull'; return id;
}
const plainText = (t) => { try { return textRuns(t).map((r) => r.t).join('').trim(); } catch (e) { return ''; } };
/** Custom name, enchantments and potion of a stack, as short texts. */
function itemNotes(v) {
  const o = [], t = v.tag, c = v.components, ench = (id, l) => o.push(noMc(ENCH_NUM[id] || id).replace(/_/g, ' ') + (l > 1 ? ' ' + l : ''));
  if (t && typeof t === 'object') { if (t.display && t.display.Name) o.push('"' + plainText(t.display.Name) + '"'); for (const l of [t.ench, t.Enchantments, t.StoredEnchantments]) if (Array.isArray(l)) for (const e of l) if (e && e.id !== undefined) ench(e.id, e.lvl); if (typeof t.Potion === 'string') o.push(noMc(t.Potion)); }
  if (c && typeof c === 'object') { if (c['minecraft:custom_name']) o.push('"' + plainText(c['minecraft:custom_name']) + '"'); for (const k of ['minecraft:enchantments', 'minecraft:stored_enchantments']) { const e = c[k], l = e && (e.levels || e); if (l && typeof l === 'object' && !ArrayBuffer.isView(l)) for (const i in l) if (typeof l[i] === 'number') ench(i, l[i]); } const p = c['minecraft:potion_contents']; if (p) o.push(noMc(typeof p === 'string' ? p : p.potion || '')); }
  return o.filter((s) => s && s !== '""');
}
const NOT_ITEMS = new Set(['RecipesUsed', 'Offers', 'recipes', 'ench', 'Enchantments', 'StoredEnchantments', 'AttributeModifiers', 'Recipes']);
/** Every item stack inside a piece of data, however deep: chests, shulker boxes in chests, and what modded storage uses. add(id, count, notes) */
function itemsIn(v, add, depth = 0) {
  if (!v || typeof v !== 'object' || depth > 16 || ArrayBuffer.isView(v) || v instanceof LongArr) return; if (Array.isArray(v)) { for (const x of v) itemsIn(x, add, depth + 1); return; }
  const n = v.count ?? v.Count ?? v['#'], id = v.id, item = v.Item || v.item;
  if (n !== undefined && id === undefined && item && item.id !== undefined && typeof n !== 'object') { if (Number(n) > 0) add(itemId(item), Number(n), itemNotes(item)); return; } // a drawer: one sample item and how many of it
  if (Array.isArray(v.keys) && v.amts && v.amts.length === v.keys.length) { v.keys.forEach((k, i) => { const q = v.amts instanceof LongArr ? v.amts.hi(i) * 4294967296 + v.amts.lo(i) : Number(v.amts[i]); if (k && k.id && q > 0) add(noMc(k.id), q, []); }); return; } // Applied Energistics storage cells
  if ((typeof id === 'string' || (typeof id === 'number' && v.Damage !== undefined)) && (typeof n === 'number' || typeof n === 'bigint') && Number(n) > 0 && !(typeof id === 'string' && AIR.has(noMc(id)))) add(itemId(v), Number(n), itemNotes(v));
  for (const k in v) if (v[k] && typeof v[k] === 'object' && !NOT_ITEMS.has(k)) itemsIn(v[k], add, depth + 1);
}
/** The same, added up: [[id, count, notes], ...]. */
function itemTotals(v) { const m = new Map(); itemsIn(v, (id, n, notes) => { const t = notes.join(', '), k = id + '|' + t, o = m.get(k); if (o) o[1] += n; else m.set(k, [id, n, t]); }); return [...m.values()]; }

const MOB_OLD = { entity_horse: 'horse', ozelot: 'ocelot', lava_slime: 'magma_cube', pig_zombie: 'zombified_piglin', mushroom_cow: 'mooshroom', snow_man: 'snow_golem', villager_golem: 'iron_golem', wither_boss: 'wither', zombie_pigman: 'zombified_piglin' };
const mobId = (s) => { const n = snake(noMc(s)); return MOB_OLD[n] || n; };
const ANIMALS = /^(allay|armadillo|axolotl|bat|bee|camel|cat|chicken|cod|cow|dolphin|donkey|fox|frog|glow_squid|goat|horse|llama|mooshroom|mule|ocelot|panda|parrot|pig|polar_bear|pufferfish|rabbit|salmon|sheep|skeleton_horse|sniffer|squid|strider|tadpole|trader_llama|tropical_fish|turtle|wolf|iron_golem|snow_golem|copper_golem|happy_ghast|nautilus)$/;
const HOSTILE = /enderman|endermite|mimic|illager|zombie|skeleton|creeper|spider|slime|ghast|blaze|magma|ender|witch|guardian|phantom|pillager|vindicator|evoker|vex|ravager|piglin|hoglin|zoglin|warden|breeze|bogged|stray|husk|drowned|shulker|silverfish|wither|creaking|boss|demon|golem_of/;
const OLD_JOBS = ['farmer', 'librarian', 'cleric', 'blacksmith', 'butcher', 'nitwit'];
/** Living things in a list of entities, riders included: { id, pos, name, owner, kind, job, baby, health }. */
function mobsIn(list, out = []) {
  for (const e of list || []) {
    if (!e || typeof e !== 'object') continue; if (Array.isArray(e.Passengers)) mobsIn(e.Passengers, out); if (e.HurtTime === undefined || !e.Pos || e.Pos.length < 3 || !e.id) continue; const id = mobId(e.id); if (/armor_stand|mannequin|target_dummy|scarecrow/.test(id)) continue;
    let owner = null; const o = e.Owner ?? e.OwnerUUID; if (o !== undefined && o !== '') owner = uuidOf({ UUID: o }) || String(o); else if (e.OwnerUUIDMost !== undefined) owner = uuidOf({ UUIDMost: e.OwnerUUIDMost, UUIDLeast: e.OwnerUUIDLeast });
    const name = e.CustomName ? plainText(e.CustomName) : '', tame = (!!owner && id !== 'trader_llama') || e.Tame === 1, vil = /villager|wandering_trader/.test(id) && !/zombie/.test(id), job = vil ? (e.VillagerData ? noMc(e.VillagerData.profession || 'none') : OLD_JOBS[e.Profession] || '') : '';
    out.push({ id, pos: [e.Pos[0], e.Pos[1], e.Pos[2]], name, owner, job: job === 'none' ? '' : job, level: vil && e.VillagerData ? e.VillagerData.level : 0, baby: e.Age < 0, health: e.Health, kind: tame ? 'pet' : name ? 'named' : vil ? 'villager' : ANIMALS.test(id) ? 'animal' : HOSTILE.test(id) ? 'hostile' : 'other' });
  } return out;
}

const PIECES = { TeDP: 'desert_pyramid', TeJP: 'jungle_pyramid', TeSH: 'swamp_hut', Iglu: 'igloo' }, KIND_OLD = { end_city: 'end_city', endcity: 'end_city', monument: 'ocean_monument', mansion: 'woodland_mansion', temple: 'temple' };
/** One structure start: { kind, pos, box }. */
function structureStart(name, s, cx, cz) {
  if (!s || typeof s !== 'object' || s.id === 'INVALID' || s.Valid === 0) return null; const kids = Array.isArray(s.Children) ? s.Children : [], b = s.BB && s.BB.length === 6 ? [...s.BB] : null; let box = b;
  if (!box) for (const k of kids) if (k.BB && k.BB.length === 6) { if (!box) box = [...k.BB]; else for (let i = 0; i < 3; i++) { box[i] = Math.min(box[i], k.BB[i]); box[i + 3] = Math.max(box[i + 3], k.BB[i + 3]); } }
  let kind = snake(noMc(name)).replace(/ /g, '_'); kind = KIND_OLD[kind] || kind; if (kind === 'temple') kind = (kids[0] && PIECES[kids[0].id]) || kind; const x = s.ChunkX ?? cx, z = s.ChunkZ ?? cz; if (!box && !kids.length) return null;
  return { kind, pos: box ? [(box[0] + box[3]) >> 1, kids[0] && kids[0].BB && kids[0].BB.length === 6 ? kids[0].BB[1] : box[1], (box[2] + box[5]) >> 1] : [x * 16 + 8, 64, z * 16 + 8], box };
}
/** Structures in the side files that 1.12 and older keep (data/Village.dat and so on). */
async function oldStructures(entries) {
  const out = []; for (const e of entries) try { const r = NBT.parse(await autoInflate(await readEntry(e))), f = (r.data || r).Features, name = e.path.split('/').pop().slice(0, -4); if (f) for (const k in f) { const s = structureStart(name, f[k]); if (s) out.push(s); } } catch (err) { console.warn('structures', e.path, err.message); } return out;
}
const structureLabel = (k) => { const n = k.replace(/^.*:/, ''); return n.startsWith('village') ? 'Village' : n.startsWith('mineshaft') ? 'Mineshaft' : n.startsWith('ruined_portal') ? 'Ruined portal' : n.startsWith('shipwreck') ? 'Shipwreck' : n.startsWith('ocean_ruin') ? 'Ocean ruin' : /^(monument|ocean_monument)$/.test(n) ? 'Ocean monument' : /^(mansion|woodland_mansion)$/.test(n) ? 'Woodland mansion' : n === 'fortress' ? 'Nether fortress' : (n[0] || '?').toUpperCase() + n.slice(1).replace(/_/g, ' '); };

const SKIP_BOTH = ['Heightmaps', 'HeightMap', 'References', 'references', 'Biomes', 'TileTicks', 'LiquidTicks', 'block_ticks', 'fluid_ticks', 'PostProcessing', 'ToBeTicked', 'LiquidsToBeTicked', 'Lights', 'CarvingMasks', 'carving_mask', 'UpgradeData', 'blending_data', 'Brain', 'Attributes', 'attributes', 'Offers', 'Gossips', 'Pokemon', 'biomes', 'SkyLight', 'BlockLight', 'Data', 'Add', 'noise_biomes'];
const SKIP_SURVEY = new Set([...SKIP_BOTH, 'Sections', 'sections']), SKIP_SURVEY_PORTAL = new Set(SKIP_BOTH), LATIN = new TextDecoder('latin1');
/** Everything the survey wants from one chunk's data, added to o. */
function surveyChunk(u8, cx, cz, o) {
  const text = LATIN.decode(u8), modern = text.includes('block_states') || text.includes('Palette') || text.includes('BlockStates'), portal = text.includes('nether_portal') || !modern;
  const r = NBT.parse(u8, portal ? SKIP_SURVEY_PORTAL : SKIP_SURVEY), L = r.Level || r, ents = Array.isArray(L.Entities) ? L.Entities : null, be = L.block_entities || L.TileEntities, st = L.structures || L.Structures;
  if (ents && ents.length) surveyEntities(ents, o, text.includes('pages')); const books = text.includes('pages');
  if (Array.isArray(be)) for (const t of be) { if (!t || t.x === undefined) continue; const id = snake(noMc(t.id || '')); if (/sign$/.test(id)) { const l = signLines(t); if (l.length) o.texts.push(['sign', t.x, t.y, t.z, l.join('\n')]); continue; } if (books) booksIn(t, (b) => o.texts.push(['book', t.x, t.y, t.z, b.pages.join('\n\n'), b.title, b.by, id])); const items = itemTotals(t); if (items.length) o.boxes.push([id, t.x, t.y, t.z, items]); }
  const starts = st && (st.starts || st.Starts); if (starts) for (const k in starts) { const s = structureStart(k, starts[k], cx, cz); if (s) o.starts.push(s); }
  const size = o.bytes || 0, tiles = Array.isArray(be) ? be.length : 0, hop = tiles ? be.filter((t) => /hopper/i.test(t.id || '')).length : 0; if (tiles || size > 24576) o.load.push(cx, cz, 0, 0, 0, tiles, hop, size); if (ents) entityLoad(ents, cx, cz, o);
  const time = Number(L.InhabitedTime ?? L.inhabited_time ?? 0); if (time > 0) o.heat.push(cx, cz, time);
  if (!portal) return; const put = (x, y, z) => o.portals.push(cx * 16 + x, y, cz * 16 + z), secs = L.sections || L.Sections;
  if (Array.isArray(secs)) for (const s of secs) {
    const pal = s.block_states ? s.block_states.palette : Array.isArray(s.Palette) ? s.Palette : null, data = s.block_states ? s.block_states.data : s.BlockStates;
    if (pal) { const want = pal.map((p) => /^(minecraft:)?nether_portal$/.test(typeof p === 'string' ? p : p.id || p.Name)); if (!want.includes(true) || !data || !data.length) continue; const ix = unpackIndices(data, 4096, Math.max(4, bitsFor(pal.length)), new Uint16Array(4096)); for (let i = 0; i < 4096; i++) if (want[ix[i]]) put(i & 15, s.Y * 16 + (i >> 8), (i >> 4) & 15); }
    else if (s.Blocks && !(s.Palette instanceof Int32Array)) for (let i = s.Blocks.indexOf(90); i >= 0; i = s.Blocks.indexOf(90, i + 1)) put(i & 15, s.Y * 16 + (i >> 8), (i >> 4) & 15);
  } else if (L.Blocks && L.Blocks.length >= 32768) { const H = L.Blocks.length >> 8; for (let i = L.Blocks.indexOf(90); i >= 0; i = L.Blocks.indexOf(90, i + 1)) put(((i / H) | 0) >> 4, i % H, ((i / H) | 0) & 15); }
}
/** [chunk x, z, mobs, dropped items, other entities, block entities, hoppers, bytes in the file], eight numbers per entry. */
function entityLoad(list, cx, cz, o) { const n = [0, 0, 0]; const count = (l) => { for (const e of l) { if (!e || !e.id) continue; if (Array.isArray(e.Passengers)) count(e.Passengers); n[e.HurtTime !== undefined && !/armor_?stand/i.test(e.id) ? 0 : /^(minecraft:)?item$/i.test(e.id) ? 1 : 2]++; } }; count(list); if (n[0] + n[1] + n[2]) o.load.push(cx, cz, ...n, 0, 0, 0); }
function surveyEntities(list, o, books) {
  if (books) for (const e of list) if (e && e.Pos) booksIn(e, (b) => o.texts.push(['book', Math.floor(e.Pos[0]), Math.floor(e.Pos[1]), Math.floor(e.Pos[2]), b.pages.join('\n\n'), b.title, b.by, mobId(e.id || ''), 1]));
  o.pics.push(...hangingPics(list)); mobsIn(list, o.mobs);
  const holders = (l) => { for (const e of l) { if (!e || !e.Pos) continue; if (Array.isArray(e.Passengers)) holders(e.Passengers); const items = itemTotals(e.HurtTime !== undefined && !/armor_?stand/i.test(e.id) ? e.Items : { ...e, Passengers: null }); if (items.length) o.boxes.push([mobId(e.id || ''), Math.floor(e.Pos[0]), Math.floor(e.Pos[1]), Math.floor(e.Pos[2]), items, 1]); } }; holders(list);
}
/** Part of a region file (terrain or entities), or a list of Alpha chunk files. */
async function surveyRegion(m) {
  const o = { pics: [], boxes: [], mobs: [], starts: [], portals: [], heat: [], texts: [], load: [], bad: 0 }, look = (u, cx, cz) => { if (!u || !u.length) return; if (!m.ents) return surveyChunk(u, cx, cz, o); const r = NBT.parse(u, SKIP_SURVEY); if (Array.isArray(r.Entities)) { surveyEntities(r.Entities, o, LATIN.decode(u).includes('pages')); entityLoad(r.Entities, cx, cz, o); } };
  if (m.alpha) { for (const r of m.alpha) try { look(await autoInflate(await readEntry(r.e)), r.x, r.z); } catch (e) { o.bad++; } return o; }
  const r = new DimReader({ kind: 'region', regions: [m.r], mcc: m.mcc }); for (const k of m.only || Array.from({ length: m.to - m.from }, (_, i) => m.from + i)) { const cx = m.r.x * 32 + (k & 31), cz = m.r.z * 32 + (k >> 5); try { const h = m.ents ? null : await r.head(m.r.x + ',' + m.r.z); o.bytes = h && h.length > k * 4 + 3 ? h[k * 4 + 3] * 4096 : 0; look(await r.raw(cx, cz), cx, cz); } catch (e) { o.bad++; } } return o;
}

/** Portal blocks [x, y, z, x, y, z, ...] -> portals: { min, size, axis, at }. */
function groupPortals(flat) {
  const all = new Map(), out = []; for (let i = 0; i < flat.length; i += 3) all.set(flat[i] + ',' + flat[i + 1] + ',' + flat[i + 2], [flat[i], flat[i + 1], flat[i + 2]]);
  for (const [k, first] of all) { if (!all.delete(k)) continue; const g = [first]; for (let i = 0; i < g.length; i++) for (const d of DV) { const q = g[i].map((v, j) => v + d[j]).join(), n = all.get(q); if (n) { all.delete(q); g.push(n); } } const min = [0, 1, 2].map((i) => g.reduce((a, b) => Math.min(a, b[i]), Infinity)), max = [0, 1, 2].map((i) => g.reduce((a, b) => Math.max(a, b[i]), -Infinity)), size = max.map((v, i) => v - min[i] + 1); out.push({ min, size, axis: size[0] >= size[2] ? 'x' : 'z', at: [Math.floor((min[0] + max[0]) / 2), min[1], Math.floor((min[2] + max[2]) / 2)] }); }
  return out;
}
/** Where stepping into a portal leads: the closest portal in range on the other side, or the spot where a new one gets built. Before 1.16 the game searched 128 blocks both ways. */
function portalLink(p, others, fromNether, dataVersion) {
  const k = fromNether ? 8 : 1 / 8, to = [Math.floor(p.at[0] * k), p.at[1], Math.floor(p.at[2] * k)], reach = fromNether || dataVersion === undefined || dataVersion < 2566 ? 128 : 16; let best = null, bd = Infinity;
  for (const o of others) for (let y = 0; y < o.size[1]; y++) for (let a = 0; a < o.size[o.axis === 'x' ? 0 : 2]; a++) { const x = o.min[0] + (o.axis === 'x' ? a : 0), z = o.min[2] + (o.axis === 'z' ? a : 0), dx = x - to[0], dz = z - to[2], dy = o.min[1] + y - to[1], d = dx * dx + dy * dy + dz * dz; if (Math.abs(dx) <= reach && Math.abs(dz) <= reach && d < bd) { bd = d; best = o; } }
  return { to, portal: best };
}

// ---- comparing two saves ----
/** Things that grow, flow or change by themselves. A difference between two of these is not somebody's work. */
const NATURAL = /^(water|lava|bubble_column|fire|soul_fire|snow|ice|frosted_ice|air|grass_block|dirt|mycelium|podzol|farmland|dirt_path|kelp|kelp_plant|seagrass|tall_seagrass|vine|cave_vines|cave_vines_plant|twisting_vines|twisting_vines_plant|weeping_vines|weeping_vines_plant|glow_lichen|sculk_vein|sugar_cane|cactus|cactus_flower|bamboo|bamboo_sapling|short_grass|tall_grass|fern|large_fern|bush|firefly_bush|short_dry_grass|tall_dry_grass|dead_bush|leaf_litter|sweet_berry_bush|brown_mushroom|red_mushroom|wheat|carrots|potatoes|beetroots|nether_wart|melon_stem|pumpkin_stem|attached_melon_stem|attached_pumpkin_stem|cocoa|chorus_plant|chorus_flower|pointed_dripstone|nether_portal|moving_piston|piston_head|redstone_wire|small_amethyst_bud|medium_amethyst_bud|large_amethyst_bud|amethyst_cluster|moss_carpet|hanging_roots|spore_blossom|turtle_egg|frogspawn)$|_leaves$|_sapling$/;
const natural = []; const isNatural = (id) => (natural[id] ??= !id || NATURAL.test(stateName[id])), weather = (id) => stateName[id].replace(/^(waxed_)?(exposed_|weathered_|oxidized_)?/, '');
/** Blocks that differ between an older and a newer copy of a chunk. Kinds: 1 built, 2 destroyed, 3 replaced. */
function diffChunk(a, b) {
  const s0 = Math.min(a.secs.length ? a.minS : 99, b.secs.length ? b.minS : 99), s1 = Math.max(a.minS + a.secs.length, b.minS + b.secs.length), cells = [], n = [0, 0, 0, 0]; let ySum = 0;
  for (let s = s0; s < s1; s++) {
    const p = a.sec(s), q = b.sec(s), P = p && p.b, Q = q && q.b; if (!P && !Q) continue;
    for (let i = 0; i < 4096; i++) { const u = P ? P[i] : 0, v = Q ? Q[i] : 0; if (u === v || stateName[u] === stateName[v]) continue; const x = isNatural(u), y = isNatural(v); if (x && y) continue; const k = x ? 1 : y ? 2 : weather(u) === weather(v) ? 0 : 3; if (!k) continue; n[k]++; ySum += s * 16 + (i >> 8); cells.push([k, i & 15, s * 16 + (i >> 8), (i >> 4) & 15]); }
  }
  const total = cells.length; if (!total) return null; const cols = new Uint8Array(256), top = new Int16Array(256).fill(-9999), at = new Map(); for (const [k, x, y, z] of cells) { const c = (z << 4) | x; if (y > top[c]) { top[c] = y; cols[c] = k; } if (total <= 60000) at.set((y << 8) | c, k); }
  // Faces for the 3D view, left out between cells of the same kind.
  const v = []; if (total <= 60000) for (const [k, x, y, z] of cells) for (let d = 0; d < 6; d++) { const [dx, dy, dz] = DV[d], X = x + dx, Z = z + dz; if (X >= 0 && X < 16 && Z >= 0 && Z < 16 && at.get(((y + dy) << 8) | (Z << 4) | X) === k) continue; for (let c = 0; c < 4; c++) { const f = FACE_XYZ[d]; v.push(x + (f[c * 3] > 2 ? 1 : 0), y + (f[c * 3 + 1] > 2 ? 1 : 0), z + (f[c * 3 + 2] > 2 ? 1 : 0), k); } }
  return { built: n[1], broken: n[2], changed: n[3], y: Math.round(ySum / total), cols, faces: new Int16Array(v) };
}
/** Compares part of a region file with the same part of another copy. a is the older one. */
async function compareRegion(m) {
  const mk = (r, mcc, dim) => (r ? new DimReader({ ...dim, kind: 'region', regions: [r], mcc }) : null), A = mk(m.a, m.amcc, m.adim), B = mk(m.b, m.bmcc, m.bdim), o = { chunks: [], fresh: [], gone: [], same: 0, bad: 0 }, rg = m.a || m.b, [ha, hb] = m.a && m.b ? await Promise.all([m.a, m.b].map((r) => readRange(r.e, 0, 8192).catch(() => null))) : [];
  /** Not saved again since the copy was made: the file notes when each chunk was written, and how many sectors it takes. */
  const untouched = (k) => { if (!ha || !hb || ha.length < 8192 || hb.length < 8192) return false; const t = 4096 + k * 4; return (ha[t] | ha[t + 1] | ha[t + 2] | ha[t + 3]) !== 0 && ha[t] === hb[t] && ha[t + 1] === hb[t + 1] && ha[t + 2] === hb[t + 2] && ha[t + 3] === hb[t + 3] && ha[k * 4 + 3] === hb[k * 4 + 3] && ha[k * 4 + 3] !== 0; };
  for (let k = m.from; k < m.to; k++) {
    const cx = rg.x * 32 + (k & 31), cz = rg.z * 32 + (k >> 5); if (untouched(k)) { o.same++; continue; }
    try {
      const [u, v] = await Promise.all([A && A.raw(cx, cz), B && B.raw(cx, cz)]); if (!u && !v) continue; if (!u) { o.fresh.push(cx, cz); continue; } if (!v) { o.gone.push(cx, cz); continue; } if (u.length === v.length && u.every((x, i) => x === v[i])) { o.same++; continue; }
      const [p, q] = [[u, m.adim], [v, m.bdim]].map(([d, dim]) => { numericCache.clear(); return decodeChunk(NBT.parse(d, SKIP_TAGS), cx, cz, dim, true); }), full = (c) => !c.status || /full|postprocessed|mobs_spawned/.test(c.status); if (!full(q)) continue; // only half generated there, so there is nothing to hold against it
      if (!full(p)) { o.fresh.push(cx, cz); continue; } const d = diffChunk(p, q); if (d) o.chunks.push({ cx, cz, ...d }); else o.same++;
    } catch (e) { o.bad++; } finally { numericCache.clear(); } // the open world may give its block numbers other names
  }
  return o;
}
