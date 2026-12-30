// ---------- block models: built-in shapes, or the real ones from a user-supplied client jar ----------
const PATTERNS = ['noise', 'fine', 'planks', 'bark', 'rings', 'bricks', 'cobble', 'wool', 'smooth', 'plate', 'strata', 'dots', 'leaves', 'glass', 'pane', 'shelf', 'face', 'fringe', 'grass', 'flower', 'stem', 'crop', 'mushroom', 'web', 'rail', 'ladder', 'vine', 'dust', 'door', 'water', 'lava', 'grid', 'fire', 'pad', 'portal', 'coral'];
const PAT = {}; PATTERNS.forEach((p, i) => (PAT[p] = i));
const PAT_CUT = new Set(['dots', 'leaves', 'glass', 'fringe', 'grass', 'flower', 'stem', 'crop', 'mushroom', 'web', 'rail', 'ladder', 'vine', 'dust', 'fire', 'pad', 'coral']);
const PAT_TRANS = new Set(['water', 'pane', 'portal']);
const DIRS = ['down', 'up', 'north', 'south', 'west', 'east'], DIDX = {}; DIRS.forEach((d, i) => (DIDX[d] = i));
const DV = [[0, -1, 0], [0, 1, 0], [0, 0, -1], [0, 0, 1], [-1, 0, 0], [1, 0, 0]];
const YROT = { north: 0, east: 90, south: 180, west: 270 };
const FACE_XYZ = [[0, 1, 5, 0, 1, 2, 3, 1, 2, 3, 1, 5], [0, 4, 2, 0, 4, 5, 3, 4, 5, 3, 4, 2], [3, 4, 2, 3, 1, 2, 0, 1, 2, 0, 4, 2], [0, 4, 5, 0, 1, 5, 3, 1, 5, 3, 4, 5], [0, 4, 2, 0, 1, 2, 0, 1, 5, 0, 4, 5], [3, 4, 5, 3, 1, 5, 3, 1, 2, 3, 4, 2]]; // indices into from+to, vanilla winding
const defaultUV = (d, f, t) => d === 0 ? [f[0], 16 - t[2], t[0], 16 - f[2]] : d === 1 ? [f[0], f[2], t[0], t[2]] : d === 2 ? [16 - t[0], 16 - t[1], 16 - f[0], 16 - f[1]] : d === 3 ? [f[0], 16 - t[1], t[0], 16 - f[1]] : d === 4 ? [f[2], 16 - t[1], t[2], 16 - f[1]] : [16 - t[2], 16 - t[1], 16 - f[2], 16 - f[1]];
const rotV = (v, ax, deg) => { const r = (deg * Math.PI) / 180, c = Math.cos(r), s = Math.sin(r), [x, y, z] = v; return ax === 'x' ? [x, y * c - z * s, y * s + z * c] : ax === 'y' ? [x * c + z * s, y, -x * s + z * c] : [x * c - y * s, x * s + y * c, z]; };
const TINT = { none: 0, grass: 1, foliage: 2, water: 3 };

/** Elements -> quads. tex(face) returns { layer, rgb, tint, opaque, trans, gain }. */
function bakeElements(els, rx, ry, uvlock, tex, out) {
  for (const e of els) {
    const f = e.from, t = e.to, b = [...f, ...t];
    for (const dn in e.faces) {
      const face = e.faces[dn], d = DIDX[dn]; if (d === undefined) continue;
      const m = tex(face, d); if (!m) continue;
      const uv = face.uv || defaultUV(d, f, t), rot = (face.rotation || 0) / 90, P = [], U = [];
      for (let i = 0; i < 4; i++) {
        let v = [b[FACE_XYZ[d][i * 3]], b[FACE_XYZ[d][i * 3 + 1]], b[FACE_XYZ[d][i * 3 + 2]]];
        const r = e.rotation;
        if (r) {
          const o = r.origin || [8, 8, 8]; v = v.map((x, k) => x - o[k]);
          if (r.axis) { v = rotV(v, r.axis, r.angle || 0); if (r.rescale) { const s = 1 / Math.cos(((r.angle || 0) * Math.PI) / 180); v = v.map((x, k) => ('xyz'[k] === r.axis ? x : x * s)); } }
          else for (const ax of 'xyz') if (r[ax]) v = rotV(v, ax, r[ax]);
          v = v.map((x, k) => x + o[k]);
        }
        v = v.map((x) => x - 8); if (rx) v = rotV(v, 'x', -rx); if (ry) v = rotV(v, 'y', -ry);
        P.push(...v.map((x) => Math.round((x + 8) * 256) / 256));
        const c = (i + rot) % 4; U.push(c === 0 || c === 1 ? uv[0] : uv[2], c === 0 || c === 3 ? uv[1] : uv[3]);
      }
      const a = [P[3] - P[0], P[4] - P[1], P[5] - P[2]], c = [P[6] - P[0], P[7] - P[1], P[8] - P[2]];
      const n = [a[1] * c[2] - a[2] * c[1], a[2] * c[0] - a[0] * c[2], a[0] * c[1] - a[1] * c[0]];
      let sd = 1, best = -1; DV.forEach((q, i) => { const k = q[0] * n[0] + q[1] * n[1] + q[2] * n[2]; if (k > best + 1e-6) { best = k; sd = i; } });
      if (best <= 1e-6) continue;
      const ax = sd < 2 ? 1 : sd < 4 ? 2 : 0, edge = sd & 1 ? 16 : 0, flush = [0, 1, 2, 3].every((i) => Math.abs(P[i * 3 + ax] - edge) < 0.02);
      if (uvlock) for (let i = 0; i < 4; i++) { const p = P.slice(i * 3, i * 3 + 3), q = defaultUV(sd, p, p); U[i * 2] = q[0]; U[i * 2 + 1] = q[1]; }
      let area = 0; if (flush) { const k = [0, 1, 2].filter((i) => i !== ax), r = (i) => { const v = [0, 1, 2, 3].map((j) => P[j * 3 + i]); return Math.max(...v) - Math.min(...v); }; area = r(k[0]) * r(k[1]); }
      out.push({ p: P, uv: U, dir: sd, cull: flush ? sd : -1, area, shade: e.shade !== false, ...m });
    }
  }
}

// ---- built-in shapes ----
const WOODS = 'dark_oak|pale_oak|oak|spruce|birch|jungle|acacia|mangrove|cherry|bamboo|crimson|warped|poplar', RX_WOOD = new RegExp(`^(stripped_)?(${WOODS})_`);
const WET = /^(kelp|kelp_plant|seagrass|tall_seagrass|bubble_column)$/;
const CROSS = /sapling|_tulip$|^(dandelion|golden_dandelion|poppy|blue_orchid|allium|azure_bluet|oxeye_daisy|cornflower|lily_of_the_valley|wither_rose|torchflower|dead_bush|short_grass|fern|tall_grass|large_fern|bush|firefly_bush|red_shrub|sunflower|lilac|rose_bush|peony|pitcher_plant|brown_mushroom|red_mushroom|shelf_mushroom|crimson_fungus|warped_fungus|crimson_roots|warped_roots|nether_sprouts|sugar_cane|cobweb|kelp|kelp_plant|seagrass|tall_seagrass|short_dry_grass|tall_dry_grass|hanging_roots|spore_blossom|mangrove_propagule|sweet_berry_bush|cactus_flower|pale_hanging_moss|small_dripleaf|big_dripleaf_stem|closed_eyeblossom|open_eyeblossom|cave_vines|cave_vines_plant|weeping_vines|weeping_vines_plant|twisting_vines|twisting_vines_plant|amethyst_cluster|(small|medium|large)_amethyst_bud|pointed_dripstone|sulfur_spike|wheat|carrots|potatoes|beetroots|nether_wart|torchflower_crop|pitcher_crop|melon_stem|pumpkin_stem|attached_melon_stem|attached_pumpkin_stem)$|^(dead_)?(tube|brain|bubble|fire|horn)_coral(_fan)?$/;
const FLOWER = { dandelion: 'fee04a', golden_dandelion: 'ffd23a', poppy: 'e0342b', blue_orchid: '35b5f2', allium: 'b878ee', azure_bluet: 'f0f2e8', red_tulip: 'dc3b28', orange_tulip: 'ec8a2c', white_tulip: 'eef0ee', pink_tulip: 'eab6dc', oxeye_daisy: 'f3f2ec', cornflower: '4d6ff0', lily_of_the_valley: 'f4f6f2', wither_rose: '2b2620', torchflower: 'f59a32', sunflower: 'fbd12c', lilac: 'c79acb', rose_bush: 'd8362c', peony: 'e4b2e2', pitcher_plant: '7b9fd6', cactus_flower: 'e86f9c', closed_eyeblossom: 'b8a99a', open_eyeblossom: 'f08a3c', sweet_berry_bush: 'c43a35', spore_blossom: 'd76fae' };
const INVISIBLE = /^(barrier|light|structure_void|moving_piston|end_gateway)$/;
const hexInt = (s, o = 0) => parseInt(s.substr(o, 6), 16);
function hashColor(n) { let h = 7; for (let i = 0; i < n.length; i++) h = (h * 31 + n.charCodeAt(i)) | 0; const c = (k) => 90 + ((h >>> k) & 95); return (c(0) << 16) | (c(9) << 8) | c(18); }
function faceColors(n) {
  if (PACK && PACK.own && PACK.own[n] !== undefined) return [PACK.own[n], PACK.own[n], PACK.own[n]];
  let s = BLOCK_COLORS[n];
  if (!s) { const b = n.replace(/^.*:/, ''); s = BLOCK_COLORS[b]; if (!s) for (const suf of ['s', '_planks', '_block', '']) { const k = b.replace(/_(slab|stairs|wall|fence|fence_gate|button|pressure_plate|door|trapdoor)$/, '') + suf; if (BLOCK_COLORS[k]) { s = BLOCK_COLORS[k]; break; } } }
  if (!s) { const c = hashColor(n); return [c, c, c]; }
  return s.length === 6 ? [hexInt(s), hexInt(s), hexInt(s)] : [hexInt(s, 12), hexInt(s), hexInt(s, 6)]; // [bottom, top, side]
}
const dyeOf = (n) => { const m = /^(light_blue|light_gray|white|orange|magenta|yellow|lime|pink|gray|cyan|purple|blue|brown|green|red|black)_/.exec(n); return m ? faceColors(m[1] + '_wool')[1] : 0xf0f0f0; };
function patternFor(n, d) {
  const end = d < 2;
  if (/_(log|stem)$|bamboo_block/.test(n) && !/mushroom|melon|pumpkin/.test(n)) return end ? 'rings' : 'bark';
  if (/_(wood|hyphae)$/.test(n)) return 'bark';
  if (/bookshelf|shelf$/.test(n)) return end ? 'planks' : 'shelf';
  if (/crafting_table|smithing|cartography|fletching|loom|crafter/.test(n)) return d === 1 ? 'grid' : 'planks';
  if (/furnace|smoker|dispenser|dropper|observer|command_block|carved_pumpkin|jack_o_lantern/.test(n)) return end ? 'smooth' : 'face';
  if (RX_WOOD.test(n) || /planks|composter|barrel|note_block|jukebox|lectern|beehive|chest/.test(n)) return 'planks';
  if (/brick|tile|purpur_block|prismarine$/.test(n)) return 'bricks';
  if (/cobble/.test(n)) return 'cobble';
  if (/wool|carpet|_bed$|banner|moss|sponge|hay|wart_block|sculk/.test(n)) return 'wool';
  if (/sandstone|basalt|deepslate$|quartz_pillar|purpur_pillar|bone_block|melon|pumpkin|cactus/.test(n)) return end ? 'smooth' : 'strata';
  if (/(gold|iron|diamond|emerald|lapis|redstone|coal|netherite)_block$|copper|_lamp|lodestone|anvil|sea_lantern|glowstone/.test(n) && !/ore$|raw/.test(n)) return 'plate';
  if (/concrete$|terracotta|smooth|polished|quartz|shulker|snow|clay|calcite/.test(n)) return 'smooth';
  if (/dirt|sand|gravel|farmland|powder|podzol|mycelium|nylium|grass_block|mud$|soul_soil/.test(n)) return 'fine';
  return 'noise';
}
const mat = (pat, rgb, tint = 0) => ({ layer: PAT[pat], rgb: tint > 3 ? mul(rgb, tint & 0xffffff) : rgb, tint: tint > 3 ? 0 : tint, opaque: !PAT_CUT.has(pat) && !PAT_TRANS.has(pat), trans: PAT_TRANS.has(pat), gain: 1 });
const constTint = (n) => ({ spruce_leaves: 0x619961, birch_leaves: 0x80a755, lily_pad: 0x208030, leaf_litter: 0xa17448, melon_stem: 0x9fbf3c, pumpkin_stem: 0x9fbf3c, attached_melon_stem: 0xe0c71c, attached_pumpkin_stem: 0xe0c71c }[n]);
/** Which biome colour a tinted face takes: a TINT code, or a constant 0xRRGGBB | 1<<24. */
function tintFor(id) {
  const n = stateName[id], k = constTint(n);
  if (k) return k | (1 << 24);
  if (n.includes(':') && !/leaves|vine|grass|fern|foliage|bush|clover|reed/.test(n)) return 0; // mods tint machines and ores in their own ways, which are not recorded anywhere
  if (n === 'redstone_wire') { const p = +propOf(id, 'power') / 15; return ((p ? Math.round(255 * (p * 0.6 + 0.4)) : 76) << 16) | (Math.round(255 * Math.max(0, p * p * 0.7 - 0.5)) << 8) | (1 << 24); }
  if (/water_cauldron|^water$|bubble_column/.test(n)) return TINT.water;
  if (/cherry_leaves|pale_oak_leaves|lava_cauldron|powder_snow|stonecutter/.test(n)) return 0;
  return /leaves|vine/.test(n) ? TINT.foliage : TINT.grass;
}
const mul = (a, b) => ((((a >> 16) * (b >> 16)) / 255) << 16) | (((((a >> 8) & 255) * ((b >> 8) & 255)) / 255) << 8) | (((a & 255) * (b & 255)) / 255);

function builtinModel(id, out) {
  const n0 = stateName[id], n = n0.replace(/^.*:/, ''), P = (p) => propOf(id, p), yes = (p) => P(p) === 'true';
  const col = faceColors(n0), own = (f, d) => mat(patternFor(n, d), col[d < 2 ? d : 2]);
  const bake = (els, y = 0, x = 0, lock) => bakeElements(els, x, y, lock, (f, d) => (f.m ? (typeof f.m === 'function' ? f.m(f, d) : f.m) : own(f, d)), out);
  const box = (x0, y0, z0, x1, y1, z1, m, only) => { const faces = {}; for (const d of only || DIRS) faces[d] = { m }; return { from: [x0, y0, z0], to: [x1, y1, z1], faces }; };
  const cube = (m) => bake([box(0, 0, 0, 16, 16, 16, m)]);
  const cross = (m, h = 16, w = 0.8) => bake([45, -45].map((a) => ({ from: [w, 0, 8], to: [16 - w, h, 8], faces: { north: { m, uv: [0, 0, 16, 16] }, south: { m, uv: [0, 0, 16, 16] } }, rotation: { origin: [8, 8, 8], axis: 'y', angle: a, rescale: true }, shade: false })));
  const flat = (m, y = 1, rot = 0) => bake([{ from: [0, y, 0], to: [16, y, 16], faces: { up: { m }, down: { m } }, shade: false }], rot);
  const sheets = (m) => { // vines, lichen: one sheet per attached side
    const S = { north: [0, 0, 0.8, 16, 16, 0.8], south: [0, 0, 15.2, 16, 16, 15.2], west: [0.8, 0, 0, 0.8, 16, 16], east: [15.2, 0, 0, 15.2, 16, 16], up: [0, 15.2, 0, 16, 15.2, 16], down: [0, 0.8, 0, 16, 0.8, 16] }; let any = false;
    for (const d in S) if (P(d) === 'true' && !(d === 'up' && n === 'vine' && stateProps[id].up === undefined)) { any = true; bake([box(...S[d], m, [d, DIRS[DIDX[d] ^ 1]])]); }
    if (!any && n === 'vine') bake([box(...S.up, m, ['up', 'down'])]);
  };
  const conn = (d) => { const v = P(d); return v === 'true' || v === 'low' || v === 'tall' || v === 'side'; };
  const facing = YROT[P('facing')] || 0, f6 = (els) => { const f = P('facing'); f === 'up' ? bake(els) : f === 'down' ? bake(els, 0, 180) : bake(els, YROT[f], 90); };
  const wood = (c = 0x9c7e4c) => mat('planks', c), stone = mat('smooth', 0x7d7d7d), iron = mat('plate', 0xc4c4c4);

  if (/^(water|lava)$/.test(n)) return;
  if (WET.test(n) && n === 'bubble_column') return;
  if (n === 'grass_block' || n === 'mycelium' || n === 'podzol' || /_nylium$/.test(n)) {
    const snowy = P('snowy') === 'true' && n !== 'crimson_nylium' && n !== 'warped_nylium', under = /nylium/.test(n) ? 0x622626 : 0x866043, top = snowy ? mat('smooth', 0xf4fbfb) : n === 'grass_block' ? mat('fine', 0xa4a4a4, TINT.grass) : mat('fine', col[1]);
    bake([{ from: [0, 0, 0], to: [16, 16, 16], faces: { down: { m: mat('fine', under) }, up: { m: top }, north: { m: mat('fine', under) }, south: { m: mat('fine', under) }, west: { m: mat('fine', under) }, east: { m: mat('fine', under) } } }]);
    return bake([box(0, 0, 0, 16, 16, 16, { ...top, layer: PAT.fringe, opaque: false }, ['north', 'south', 'west', 'east'])]);
  }
  if (/_ore$/.test(n) || n === 'gilded_blackstone') {
    const base = /deepslate/.test(n) ? 0x505053 : /nether/.test(n) ? 0x622626 : /gilded/.test(n) ? 0x2a2329 : 0x7e7e7e;
    const dot = Object.entries({ coal: 0x2b2b2b, iron: 0xd8af93, copper: 0xe07a50, gold: 0xfcdf4e, redstone: 0xe0140c, lapis: 0x2550c4, diamond: 0x5decf5, emerald: 0x2fd96a, quartz: 0xe6dcd2, gilded: 0xf0b63c }).find(([k]) => n.includes(k));
    cube(mat('noise', base)); return cube(mat('dots', dot ? dot[1] : col[2]));
  }
  if (/leaves$/.test(n)) return cube(mat('leaves', col[2], /spruce|birch/.test(n) ? tintFor(id) : /oak_leaves|jungle|acacia|mangrove/.test(n) && !/pale/.test(n) ? TINT.foliage : 0));
  if (/stained_glass$|^(slime|honey)_block$|^ice$|^frosted_ice$|tinted_glass/.test(n)) return cube(mat('pane', col[2]));
  if (n === 'glass') return cube(mat('glass', 0xdcf2f6));
  if (n === 'nether_portal') return bake([P('axis') === 'x' ? box(0, 0, 6, 16, 16, 10, mat('portal', 0x8a3be0), ['north', 'south']) : box(6, 0, 0, 10, 16, 16, mat('portal', 0x8a3be0), ['west', 'east'])]);
  if (n === 'end_portal') return bake([box(0, 0, 0, 16, 12, 16, mat('smooth', 0x0c1420), ['up'])]);
  if (/^(soul_)?fire$/.test(n)) return cross(mat('fire', n === 'fire' ? 0xffa030 : 0x40e0e8));
  if (/_slab$/.test(n)) { const t = P('type'); return bake([box(0, t === 'top' ? 8 : 0, 0, 16, t === 'bottom' ? 8 : 16, 16)]); }
  if (/_stairs$/.test(n)) {
    const top = P('half') === 'top', s = P('shape'), q = (x, z, w, l) => box(x, top ? 0 : 8, z, x + w, top ? 8 : 16, z + l), e = [box(0, top ? 8 : 0, 0, 16, top ? 16 : 8, 16)];
    if (s === 'outer_left') e.push(q(8, 0, 8, 8)); else if (s === 'outer_right') e.push(q(8, 8, 8, 8)); else e.push(q(8, 0, 8, 16));
    if (s === 'inner_left') e.push(q(0, 0, 8, 8)); if (s === 'inner_right') e.push(q(0, 8, 8, 8));
    return bake(e, (facing + 270) % 360, 0, true);
  }
  if (/_fence$/.test(n)) {
    bake([box(6, 0, 6, 10, 16, 10)]);
    for (const d of ['north', 'east', 'south', 'west']) if (conn(d)) bake([box(7, 6, 0, 9, 9, 6), box(7, 12, 0, 9, 15, 6)], YROT[d], 0, true);
    return;
  }
  if (/_fence_gate$/.test(n)) {
    const y = P('in_wall') === 'true' ? -3 : 0, posts = [box(0, 5 + y, 7, 2, 16 + y, 9), box(14, 5 + y, 7, 16, 16 + y, 9)];
    return bake(yes('open') ? [...posts, box(0, 6 + y, 9, 2, 15 + y, 16), box(14, 6 + y, 9, 16, 15 + y, 16)] : [...posts, box(2, 6 + y, 7, 14, 9 + y, 9), box(2, 12 + y, 7, 14, 15 + y, 9), box(6, 9 + y, 7, 10, 12 + y, 9)], facing);
  }
  if (/_wall$/.test(n)) {
    if (yes('up')) bake([box(4, 0, 4, 12, 16, 12)]);
    for (const d of ['north', 'east', 'south', 'west']) if (conn(d)) bake([box(5, 0, 0, 11, P(d) === 'tall' ? 16 : 14, 8)], YROT[d], 0, true);
    return;
  }
  if (/_pane$|_bars$/.test(n)) {
    const m = /bars/.test(n) ? mat('glass', col[2]) : n === 'glass_pane' ? mat('glass', 0xdcf2f6) : mat('pane', dyeOf(n)); bake([box(7, 0, 7, 9, 16, 9, m)]);
    for (const d of ['north', 'east', 'south', 'west']) if (conn(d)) bake([box(7, 0, 0, 9, 16, 7, m)], YROT[d]);
    return;
  }
  if (/_door$/.test(n)) { const r = (facing + 270) % 360, o = yes('open') ? (P('hinge') === 'right' ? 270 : 90) : 0; return bake([box(0, 0, 0, 3, 16, 16, mat('door', col[2]))], (r + o) % 360); }
  if (/_trapdoor$/.test(n)) { if (yes('open')) return bake([box(0, 0, 13, 16, 16, 16, mat('door', col[2]))], facing); const t = P('half') === 'top'; return bake([box(0, t ? 13 : 0, 0, 16, t ? 16 : 3, 16, mat('door', col[2]))]); }
  if (/_carpet$/.test(n)) return bake([box(0, 0, 0, 16, 1, 16)]);
  if (n === 'snow') return bake([box(0, 0, 0, 16, 2 * +P('layers'), 16)]);
  if (/pressure_plate$/.test(n)) return bake([box(1, 0, 1, 15, 1, 15)]);
  if (/_button$/.test(n)) { const f = P('face'); return bake([box(5, 0, 6, 11, 2, 10)], facing, f === 'wall' ? 90 : f === 'ceiling' ? 180 : 0); }
  if (n === 'lever') { const f = P('face'); return bake([box(5, 0, 4, 11, 3, 12, mat('cobble', 0x7a7a7a)), { ...box(7, 1, 7, 9, 11, 9, wood()), rotation: { origin: [8, 1, 8], axis: 'x', angle: yes('powered') ? 45 : -45 } }], facing, f === 'wall' ? 90 : f === 'ceiling' ? 180 : 0); }
  if (/torch$/.test(n)) {
    const lit = !/redstone/.test(n) || yes('lit'), tip = mat('smooth', !lit ? 0x5a2020 : /soul/.test(n) ? 0x7af0f0 : /redstone/.test(n) ? 0xff3020 : /copper/.test(n) ? 0xa8f0a0 : 0xffe58a), els = [box(7, 0, 7, 9, 8, 9, wood(0x7e6237)), { ...box(7, 8, 7, 9, 10, 9, tip), shade: false }];
    if (!/wall_torch$/.test(n)) return bake(els);
    return bake(els.map((e) => ({ ...e, from: [e.from[0] - 8, e.from[1] + 3.5, 7], to: [e.to[0] - 8, e.to[1] + 3.5, 9], rotation: { origin: [0, 3.5, 8], axis: 'z', angle: -22.5 } })), (facing + 270) % 360);
  }
  if (n === 'ladder') return bake([box(0, 0, 15.2, 16, 16, 15.2, mat('ladder', 0x9a7a48), ['north', 'south'])], facing);
  if (/rail$/.test(n)) {
    const s = P('shape'), m = mat('rail', n === 'powered_rail' ? 0xd8a848 : 0xa79a86);
    if (s.startsWith('ascending')) return bake([{ from: [0, 9, 0], to: [16, 9, 16], faces: { up: { m }, down: { m } }, rotation: { origin: [8, 9, 8], axis: 'x', angle: 45, rescale: true }, shade: false }], YROT[s.slice(10)]);
    return flat(m, 1, s === 'east_west' ? 90 : 0);
  }
  if (n === 'lily_pad') return flat(mat('pad', 0x208030), 0.25);
  if (n === 'redstone_wire') return flat(mat('dust', tintFor(id) & 0xffffff), 0.25);
  if (/^(pink_petals|wildflowers|leaf_litter|frogspawn)$/.test(n)) return flat(mat('dots', n === 'pink_petals' ? 0xf4b8dc : n === 'wildflowers' ? 0xf5dc5a : col[1]), 0.5);
  if (/^(vine|glow_lichen|sculk_vein|resin_clump)$/.test(n)) return sheets(mat('vine', n === 'vine' ? 0x9a9a9a : col[2], n === 'vine' ? TINT.foliage : 0));
  if (/^tripwire$/.test(n)) return;
  if (/coral_wall_fan$/.test(n)) return bake([box(0, 0, 14, 16, 16, 14, mat('coral', col[2]), ['north', 'south'])], facing);
  if (CROSS.test(n)) {
    if (/coral/.test(n)) return cross(mat('coral', col[2]));
    if (n === 'cobweb') return cross(mat('web', 0xf0f4f4));
    const tinted = /^(short_grass|fern|tall_grass|large_fern|bush|sugar_cane)$/.test(n), upper = P('half') === 'upper' && stateProps[id].half;
    if (tinted) return cross(mat(n === 'sugar_cane' ? 'crop' : 'grass', n === 'sugar_cane' ? 0xb8d890 : 0xb0b0b0, n === 'sugar_cane' ? 0 : TINT.grass));
    if (/mushroom|fungus/.test(n)) return cross(mat('mushroom', n === 'brown_mushroom' ? 0x9d7a5e : n === 'warped_fungus' ? 0x1f9a8a : 0xd03a30));
    if (FLOWER[n] || (tinted && upper)) { cross(mat('stem', 0x4f8a35)); if (!(stateProps[id].half === 'lower' && n === 'sunflower')) cross(mat('flower', hexInt(FLOWER[n]))); return; }
    if (/^(wheat|carrots|potatoes|beetroots|nether_wart|.*_crop)$/.test(n)) { const h = 3 + Math.min(12, (+P('age') / (/beet|wart/.test(n) ? 3 : 7)) * 12), m = mat('crop', col[2]); return bake([4, 12].flatMap((o) => [box(o, 0, 0, o, h, 16, m, ['west', 'east']), box(0, 0, o, 16, h, o, m, ['north', 'south'])])); }
    if (/amethyst|dripstone|spike/.test(n)) return cross(mat('flower', col[2]), 16);
    return cross(mat(/sapling|bush|shrub|propagule|dripleaf/.test(n) ? 'leaves' : 'grass', /_stem$/.test(n) ? tintFor(id) & 0xffffff : col[2]), 14);
  }
  if (n === 'cactus') return bake([box(1, 0, 1, 15, 16, 15)]);
  if (n === 'farmland' || n === 'dirt_path') return bake([box(0, 0, 0, 16, 15, 16, (f, d) => mat('fine', d === 1 ? col[1] : 0x866043))]);
  if (/chest$/.test(n)) { const t = P('type'), l = t === 'right' ? 0 : 1, r = t === 'left' ? 16 : 15, m = n === 'ender_chest' ? mat('smooth', 0x1c2c30) : /copper/.test(n) ? own : wood(0xa2752f); return bake([box(l, 0, 1, r, 14, 15, m), box(7, 7, 0, 9, 11, 1, iron)], facing); }
  if (/_bed$/.test(n)) { const w = mat('wool', dyeOf(n)), els = [box(0, 3, 0, 16, 9, 16, (f, d) => (d === 1 ? w : d === 0 ? wood() : w))]; if (P('part') === 'head') els.push(box(1, 9, 1, 15, 9.5, 8, mat('wool', 0xf0f0f0)), box(0, 0, 0, 3, 3, 3, wood()), box(13, 0, 0, 16, 3, 3, wood())); else els.push(box(0, 0, 13, 3, 3, 16, wood()), box(13, 0, 13, 16, 3, 16, wood())); return bake(els, facing); }
  if (/_wall_hanging_sign$|_hanging_sign$/.test(n)) { const b = [box(1, 0, 7, 15, 10, 9), box(3, 10, 7.5, 4, 16, 8.5, iron), box(12, 10, 7.5, 13, 16, 8.5, iron)]; return stateProps[id].facing ? bake(b, facing) : bake(b.map((e) => ({ ...e, rotation: { origin: [8, 8, 8], axis: 'y', angle: -22.5 * P('rotation') } }))); }
  if (/_wall_sign$/.test(n)) return bake([box(0, 4.333, 14.333, 16, 12.333, 15.667)], facing);
  if (/_sign$/.test(n)) return bake([box(0, 9.333, 7.333, 16, 17.333, 8.667), box(7.333, 0, 7.333, 8.667, 9.333, 8.667)].map((e) => ({ ...e, rotation: { origin: [8, 8, 8], axis: 'y', angle: -22.5 * P('rotation') } })));
  if (/_wall_banner$/.test(n)) return bake([box(1, -12, 14.5, 15, 14, 15.5, mat('wool', dyeOf(n)))], facing);
  if (/_banner$/.test(n)) return bake([box(7.2, 0, 7.2, 8.8, 28, 8.8, wood()), box(1, 4, 6.2, 15, 28, 7.2, mat('wool', dyeOf(n)))].map((e) => ({ ...e, rotation: { origin: [8, 8, 8], axis: 'y', angle: -22.5 * P('rotation') + 180 } })));
  if (/(skull|head)$/.test(n) && n !== 'piston_head') { const m = mat('smooth', { skeleton: 0xbcbcbc, wither: 0x2c2c2c, zombie: 0x4c7a3e, creeper: 0x5aa84e, dragon: 0x201c24, piglin: 0xe4a274 }[n.split('_')[0]] || 0xb07a5a); return /wall/.test(n) ? bake([box(4, 4, 8, 12, 12, 16, m)], facing) : bake([{ ...box(4, 0, 4, 12, 8, 12, m), rotation: { origin: [8, 8, 8], axis: 'y', angle: -22.5 * P('rotation') } }]); }
  if (/anvil$/.test(n)) return bake([box(2, 0, 2, 14, 4, 14), box(6, 4, 5, 10, 10, 11), box(3, 10, 0, 13, 16, 16)], facing);
  if (n === 'hopper') return bake([box(0, 10, 0, 16, 16, 16), box(4, 4, 4, 12, 10, 12), ...(P('facing') === 'down' ? [box(6, 0, 6, 10, 4, 10)] : [box(6, 4, 0, 10, 8, 4)])], P('facing') === 'down' ? 0 : facing);
  if (/cauldron$/.test(n)) { const f = n === 'cauldron' ? null : n === 'water_cauldron' ? mat('water', 0x3f76e4) : n === 'lava_cauldron' ? mat('lava', 0xe06a18) : mat('smooth', 0xf4fbfb); const e = [box(0, 3, 0, 2, 16, 16), box(14, 3, 0, 16, 16, 16), box(2, 3, 0, 14, 16, 2), box(2, 3, 14, 14, 16, 16), box(2, 3, 2, 14, 4, 14), box(0, 0, 0, 4, 3, 4), box(12, 0, 0, 16, 3, 4), box(0, 0, 12, 4, 3, 16), box(12, 0, 12, 16, 3, 16)]; if (f) e.push(box(2, 4, 2, 14, n === 'lava_cauldron' ? 15 : 6 + 3 * (+P('level') || 3), 14, f, ['up'])); return bake(e); }
  if (n === 'enchanting_table') return bake([box(0, 0, 0, 16, 12, 16)]);
  if (n === 'end_portal_frame') return bake([box(0, 0, 0, 16, 13, 16), ...(yes('eye') ? [box(4, 13, 4, 12, 16, 12, mat('smooth', 0x2f6f5a))] : [])]);
  if (n === 'daylight_detector') return bake([box(0, 0, 0, 16, 6, 16)]);
  if (n === 'repeater' || n === 'comparator') { const on = yes('powered'), t = mat('smooth', on ? 0xff4a30 : 0x7a2a22); return bake([box(0, 0, 0, 16, 2, 16, mat('smooth', 0xa8a49e)), box(7, 2, 2, 9, 7, 4, t), box(7, 2, 6 + 2 * (+P('delay') || 1) - 2, 9, 7, 8 + 2 * (+P('delay') || 1) - 2, t)], facing); }
  if (/^(sticky_)?piston$/.test(n)) return f6([box(0, 0, 0, 16, yes('extended') ? 12 : 16, 16, (f, d) => (d === 1 ? wood() : mat('cobble', 0x7a7a7a)))]);
  if (n === 'piston_head') return f6([box(0, 12, 0, 16, 16, 16, wood()), box(6, -4, 6, 10, 12, 10, wood())]);
  if (n === 'flower_pot' || /^potted_/.test(n)) { bake([box(5, 0, 5, 11, 6, 11, mat('smooth', 0x7c4536))]); const k = n.slice(7); if (k && k !== n.slice(0, 7)) if (/^potted_/.test(n)) cross(mat(FLOWER[k] ? 'flower' : 'leaves', FLOWER[k] ? hexInt(FLOWER[k]) : 0x4f8a35), 16, 4); return; }
  if (/lantern$/.test(n) && n !== 'jack_o_lantern' && n !== 'sea_lantern') { const h = yes('hanging') ? 1 : 0; return bake([box(5, h, 5, 11, 7 + h, 11), box(6, 7 + h, 6, 10, 9 + h, 10)]); }
  if (/chain$/.test(n)) { const a = P('axis'); return bake([box(7, 0, 7, 9, 16, 9)], a === 'x' ? 90 : 0, a === 'y' ? 0 : 90); }
  if (/candle_cake$/.test(n) || n === 'cake') { bake([box(1 + 2 * (n === 'cake' ? +P('bites') : 0), 0, 1, 15, 8, 15)]); if (n !== 'cake') bake([box(7, 8, 7, 9, 14, 9, mat('smooth', dyeOf(n)))]); return; }
  if (/candle$/.test(n)) { const c = +P('candles'); return bake([box(7, 0, 7, 9, 6, 9), box(10, 0, 6, 12, 5, 8), box(5, 0, 8, 7, 4, 10), box(8, 0, 10, 10, 3, 12)].slice(0, c)); }
  if (n === 'brewing_stand') return bake([box(7, 0, 7, 9, 14, 9, mat('smooth', 0xd8b040)), box(1, 0, 1, 15, 2, 15, stone)]);
  if (/end_rod|lightning_rod$/.test(n)) return f6([box(6, 0, 6, 10, 1, 10), box(7, 1, 7, 9, 16, 9)]);
  if (/campfire$/.test(n)) { bake([box(1, 0, 0, 5, 4, 16, wood(0x5a4428)), box(11, 0, 0, 15, 4, 16, wood(0x5a4428)), box(0, 3, 1, 16, 7, 5, wood(0x5a4428)), box(0, 3, 11, 16, 7, 15, wood(0x5a4428))], facing); if (yes('lit')) cross(mat('fire', /soul/.test(n) ? 0x40e0e8 : 0xffa030), 16, 3); return; }
  if (n === 'lectern') return bake([box(0, 0, 0, 16, 2, 16), box(4, 2, 4, 12, 13, 12), box(0, 12, 2, 16, 16, 15)], facing);
  if (n === 'stonecutter') return bake([box(0, 0, 0, 16, 9, 16)]);
  if (n === 'grindstone' || n === 'bell' || n === 'conduit' || n === 'heavy_core' || n === 'decorated_pot') return bake([n === 'conduit' ? box(5, 5, 5, 11, 11, 11) : n === 'heavy_core' ? box(4, 0, 4, 12, 8, 12) : n === 'decorated_pot' ? box(1, 0, 1, 15, 16, 15) : n === 'bell' ? box(4, 4, 4, 12, 13, 12) : box(4, 2, 2, 12, 14, 14)], facing);
  if (n === 'bamboo') return bake([box(6.5, 0, 6.5, 9.5, 16, 9.5, mat('strata', 0x6a9a2c))]);
  if (n === 'scaffolding') return bake([box(0, 14, 0, 16, 16, 16), box(0, 0, 0, 2, 14, 2), box(14, 0, 0, 16, 14, 2), box(0, 0, 14, 2, 14, 16), box(14, 0, 14, 16, 14, 16)]);
  if (n === 'chorus_plant') { bake([box(4, 4, 4, 12, 12, 12)]); for (const [d, x, y] of [['up', 0, 0], ['down', 180, 0], ['north', 90, 0], ['east', 90, 90], ['south', 90, 180], ['west', 90, 270]]) if (yes(d)) bake([box(4, 12, 4, 12, 16, 12)], y, x); return; }
  if (n === 'dragon_egg' || n === 'sniffer_egg') return bake([box(3, 0, 3, 13, 14, 13), box(1, 3, 1, 15, 9, 15)]);
  if (n === 'turtle_egg' || n === 'sea_pickle') return bake([box(5, 0, 4, 9, 6, 8), box(9, 0, 9, 12, 5, 12), box(3, 0, 9, 6, 4, 12), box(10, 0, 3, 13, 4, 6)].slice(0, +P(n === 'sea_pickle' ? 'pickles' : 'eggs')));
  if (/sculk_sensor|sculk_shrieker/.test(n)) return bake([box(0, 0, 0, 16, 8, 16)]);
  if (n === 'big_dripleaf') return bake([box(0, 11, 0, 16, 15, 16, mat('wool', 0x6f9a3c)), box(7, 0, 7, 9, 11, 9, mat('stem', 0x5a8030))], facing);
  if (/azalea$/.test(n)) return bake([box(0, 5, 0, 16, 16, 16, mat('leaves', col[1])), box(7, 0, 7, 9, 5, 9, wood(0x6a5030))]);
  if (n === 'cocoa') { const s = 4 + 2 * +P('age'); return bake([box(8 - s / 2, 12 - s, 1, 8 + s / 2, 12, 1 + s, mat('smooth', 0x9a5a24))], facing); }
  if (n === 'tripwire_hook') return bake([box(6, 1, 14, 10, 9, 16, wood())], facing);
  if (/_shelf$/.test(n)) return bake([box(0, 0, 11, 16, 16, 16)], facing);
  if (/copper_golem_statue$/.test(n)) return bake([box(4, 0, 5, 12, 8, 11), box(3, 8, 3, 13, 14, 13)], facing);
  if (n === 'spawner' || n === 'trial_spawner' || n === 'vault') return cube(mat('glass', 0x33475a));
  if (/^(piston|dispenser|dropper|furnace|blast_furnace|smoker|observer|carved_pumpkin|jack_o_lantern)$/.test(n)) { const front = mat('face', n === 'jack_o_lantern' ? 0xffc04a : yes('lit') ? 0xffa050 : col[2]); return bake([{ ...box(0, 0, 0, 16, 16, 16), faces: { ...box(0, 0, 0, 1, 1, 1).faces, down: {}, up: {}, north: { m: front }, south: { m: mat('smooth', col[2]) }, west: { m: mat('smooth', col[2]) }, east: { m: mat('smooth', col[2]) } } }], facing, P('facing') === 'up' ? 270 : P('facing') === 'down' ? 90 : 0); }
  const ax = stateProps[id].axis || (/_(log|stem|wood|hyphae|pillar)$|basalt|hay_block|bone_block|deepslate$/.test(n) ? P('axis') : null);
  if (ax && ax !== 'y') return bake([box(0, 0, 0, 16, 16, 16)], ax === 'x' ? 90 : 0, 90);
  cube();
}

// ---- models from a client jar / resource pack ----
let PACK = null; // { states:{name:json}, models:{path:json}, tex:{name:[layer,flags]} }  flags: 1 opaque, 2 translucent
const modelCache = new Map(), stateJson = new Map();
const nsPath = (s) => { s = s.replace(/^minecraft:/, ''); return s.includes('/') || s.includes(':') ? s : 'block/' + s; };
function packModel(ref) {
  const k = modelKeys(ref).find((q) => PACK.models[q] !== undefined) || nsPath(ref); let m = modelCache.get(k);
  if (m === undefined) { modelCache.set(k, null); const j = PACK.models[k] && looseJSON(PACK.models[k]); m = j ? buildModel(j) : null; modelCache.set(k, m); }
  return m;
}
/** Model JSON with its parents worked in. parts: the pieces of models that mod loaders put together from several. */
function buildModel(j, depth = 0) {
  const p = j.parent && typeof j.parent === 'string' && !/^(minecraft:)?builtin\//.test(j.parent) ? packModel(j.parent) : null, parts = []; if (depth < 6) for (const c of [...Object.values((typeof j.children === 'object' && j.children) || {}), j.base]) { const q = typeof c === 'string' ? packModel(c) : c && typeof c === 'object' ? (typeof c.model === 'string' ? packModel(c.model) : buildModel(c, depth + 1)) : null; if (q) parts.push(q); }
  return { textures: { ...(p && p.textures), ...j.textures }, elements: j.elements || (p && p.elements), parts: parts.length ? parts : p && p.parts };
}
const CUBE = [{ from: [0, 0, 0], to: [16, 16, 16], faces: Object.fromEntries(DIRS.map((d) => [d, { texture: '#particle' }])) }], SHAPED = /(chest|sign|bed|banner|skull|head|barrel_rack)$/;
/** modded: a mod's own block, which may use a kind of model only its loader understands. Then a cube with its main texture has to do. */
function packBake(v, tint, out, modded) {
  if (!v) return; if (v.submodel && typeof v.submodel === 'object') for (const s of Object.values(v.submodel)) for (const o of Array.isArray(s) ? s : [s]) packBake({ ...o, submodel: null }, tint, out);
  const m = v.model && typeof v.model === 'string' ? packModel(v.model) : null; if (m) bakeModel(m, v, tint, out, modded, 0);
}
function bakeModel(m, v, tint, out, modded, depth) {
  const tex = v.textures ? { ...m.textures, ...v.textures } : m.textures; if (m.parts && depth < 6) for (const p of m.parts) bakeModel({ ...p, textures: { ...tex, ...p.textures } }, v, tint, out, false, depth + 1);
  let els = m.elements; if (!els) { if (!modded || out.length) return; const main = tex.particle || tex.all || tex.texture || Object.values(tex)[0]; if (!main) return; tex.particle = main; els = CUBE; }
  bakeElements(els, v.x || 0, v.y || 0, v.uvlock, (f) => {
    let r = f.texture, i = 0;
    while (i++ < 12 && r) { if (typeof r === 'object') { r = r.sprite; continue; } if (r[0] === '#') r = tex[r.slice(1)]; else if (tex[r] !== undefined && tex[r] !== r) r = tex[r]; else break; }
    const t = typeof r === 'string' && textureKeys(r).reduce((a, k) => a || PACK.tex[k], null); if (!t) return { layer: PAT.noise, rgb: 0xb0b0b0, tint: 0, opaque: true, trans: false, gain: 1 };
    const tn = f.tintindex !== undefined && f.tintindex >= 0 ? tint : 0, plain = t[0] < PATTERNS.length; // no room left on the graphics card: its average colour instead
    return { layer: t[0], rgb: plain ? t[2] : tn > 0xffffff ? tn & 0xffffff : 0xffffff, tint: tn > 0xffffff ? 0 : tn, opaque: !!(t[1] & 1), trans: !!(t[1] & 2), gain: plain ? 1 : 0 };
  }, out);
}
/** Forge's own blockstate format from 1.8 to 1.12: defaults, plus a piece for each property. */
function forgeVariant(j, id) {
  const p = stateProps[id], d = +p.data || 0, out = { ...j.defaults, textures: { ...(j.defaults && j.defaults.textures) } }, V = j.variants || {}, add = (o) => { if (Array.isArray(o)) o = o[0]; if (!o || typeof o !== 'object') return; Object.assign(out, o, { textures: { ...out.textures, ...o.textures } }); };
  const full = Object.keys(V).filter((k) => Array.isArray(V[k]) || k.includes('=') || (V[k] && (V[k].model || V[k].textures))); let used = false;
  for (const k in V) { if (full.includes(k)) continue; const o = V[k], vals = Object.keys(o || {}); if (!vals.length) continue; const pick = p[k] !== undefined ? p[k] : !used && vals.length > 2 ? vals[d % vals.length] : vals.includes('false') ? 'false' : vals.includes('north') ? 'north' : vals[0]; if (vals.length > 2) used = true; add(o[pick]); }
  const names = full.filter((k) => k !== 'inventory'); if (names.length) add(V[names.find((k) => k === 'normal') ?? names[d % names.length]]); return out;
}
const OLD_NAME = {}; for (const k in RENAMED) OLD_NAME[RENAMED[k]] ||= k;
function packStates(id) {
  const n = stateName[id], key = PACK.states[n] ? n : OLD_NAME[n]; let j = stateJson.get(n);
  if (j === undefined) { j = PACK.states[key] ? looseJSON(PACK.states[key]) : null; stateJson.set(n, j); }
  if (!j) return null;
  const modded = n.includes(':') && !SHAPED.test(n), tint = tintFor(id), one = (list) => { const alts = (Array.isArray(list) ? list : [list]).slice(0, 8).map((v) => { const q = []; packBake(v, tint, q, modded); return q; }); return alts; };
  if (j.forge_marker) return one(forgeVariant(j, id));
  if (j.variants) {
    let best = null, score = -1;
    for (const k in j.variants) {
      let ok = true, s = 0;
      for (const c of k.split(',')) { if (!c.includes('=')) continue; const [p, v] = c.split('='); if (propOf(id, p) !== v) { ok = false; break; } s++; }
      if (ok && s > score) { best = j.variants[k]; score = s; }
    }
    if (!score && stateProps[id].data) { const all = Object.keys(j.variants).filter((k) => k !== 'inventory'); best = j.variants[all[+stateProps[id].data % all.length]]; } // 1.12 and older store a number where the names went; mods list them in that order as a rule
    if (!best) best = Object.values(j.variants)[0];
    return best ? one(best) : null;
  }
  if (j.multipart) {
    const test = (w) => { if (!w) return true; if (w.OR) return w.OR.some(test); if (w.AND) return w.AND.every(test); return Object.entries(w).every(([p, v]) => { v = String(v); const neg = v[0] === '!', hit = (neg ? v.slice(1) : v).split('|').includes(propOf(id, p)); return neg ? !hit : hit; }); };
    const q = []; for (const part of j.multipart) if (test(part.when)) q.push(...one(part.apply)[0]);
    return [q];
  }
  return null;
}

// ---- per-state render info ----
let infos = [];
function resetModels(pack) { PACK = pack; if (pack) { pack.none = new Set(); pack.own = {}; pack.rgb = []; for (const k in pack.tex) pack.rgb[pack.tex[k][0]] = pack.tex[k][2]; } infos = []; mapColors.length = 0; modelCache.clear(); stateJson.clear(); }
/** More blocks for the pack in use, once the library has found them. */
function packAdd(m) {
  if (!PACK) return; Object.assign(PACK.states, m.states); Object.assign(PACK.models, m.models); for (const k in m.tex) { PACK.tex[k] = m.tex[k]; if (m.tex[k][0] >= PATTERNS.length) PACK.rgb[m.tex[k][0]] = m.tex[k][2]; } const got = new Set([...Object.keys(m.states), ...m.none]); for (const n of got) { PACK.none.add(n); stateJson.delete(n); }
  for (const [k, v] of modelCache) if (!v || !v.elements) modelCache.delete(k); for (let i = 1; i < stateName.length; i++) if (got.has(stateName[i])) { infos[i] = undefined; mapColors[i] = undefined; }
}
const AIR_INFO = { inv: true, occ: 0, dim: 0, alts: [[]], fluid: 0, lvl: 0, same: 0, fix: 0, sway: false, cube: false };
/** occ: bitmask of faces that fully hide whatever is behind them. */
function stateInfo(id) {
  let r = infos[id]; if (r) return r;
  if (!id) return (infos[0] = AIR_INFO);
  const n = stateName[id], b = n.replace(/^.*:/, ''); r = { ...AIR_INFO, inv: false }; infos[id] = r;
  if (INVISIBLE.test(n)) { r.inv = true; r.alts = [[]]; return r; }
  if (n === 'water' || n === 'lava') { r.fluid = n === 'water' ? 1 : 2; r.lvl = +propOf(id, 'level') || 0; r.dim = n === 'water' ? 1 : 0; r.alts = [[]]; return r; }
  if (WET.test(n) || stateProps[id].waterlogged === 'true') { r.fluid = 1; r.lvl = 0; r.dim = 1; }
  let alts = PACK && packStates(id);
  if (alts && !alts.some((a) => a.length)) alts = null;
  if (!alts && PACK && PACK.lazy && !PACK.none.has(n)) r.want = n;
  if (!alts) { const q = []; try { builtinModel(id, q); } catch (e) { console.warn('model', stateKeys, n, e); } alts = [q]; }
  r.alts = alts; const area = [0, 0, 0, 0, 0, 0];
  for (const q of alts[0]) if (q.cull >= 0 && q.opaque) area[q.cull] += q.area;
  area.forEach((a, d) => { if (a >= 255.9) r.occ |= 1 << d; });
  if (/leaves$/.test(b)) { r.same = 2; r.dim = 1; } else if (/glass|^ice$|^frosted_ice$|slime_block|honey_block|_pane$|_bars$|copper_grate/.test(b)) r.same = 1;
  r.sway = /^(short_grass|fern|dandelion|poppy|allium|azure_bluet|oxeye_daisy|cornflower|blue_orchid|tall_grass|large_fern|bush)$|_tulip$/.test(b);
  if (/_fence$|_wall$|_pane$|_bars$|_stairs$|_door$|_fence_gate$/.test(b)) r.fix = 1;
  else if (/^(grass_block|podzol|mycelium|redstone_wire|chest|trapped_chest|fire|chorus_plant|large_fern)$/.test(b)) r.fix = 1;
  return r;
}
/** Colour a block shows from above on the map: [rgb, tint]. */
const mapColors = [];
function mapColor(id) {
  let c = mapColors[id]; if (c) return c; const n = stateName[id];
  if (n.includes(':') && PACK) { const f = stateInfo(id); if (f.want) return (mapColors[id] = [faceColors(n)[1], 0, n]); if (PACK.states[n]) { let r = 0, g = 0, b = 0, w = 0; for (const q of f.alts[0]) { const v = q.layer < PATTERNS.length ? q.rgb : PACK.rgb[q.layer]; if (v === undefined) continue; const k = q.dir === 1 ? 100 : 1; r += (v >> 16) * k; g += ((v >> 8) & 255) * k; b += (v & 255) * k; w += k; } if (w) return (mapColors[id] = [(Math.round(r / w) << 16) | (Math.round(g / w) << 8) | Math.round(b / w), /leaves|grass/.test(n) ? tintFor(id) : 0]); } }
  const col = faceColors(n)[1];
  if (n === 'grass_block') c = [0xa4a4a4, TINT.grass]; else if (n === 'water' || WET.test(n)) c = [0xffffff, TINT.water]; else if (n === 'lava') c = [0xd85a12, 0];
  else if (/^(short_grass|fern|tall_grass|large_fern|bush|vine)$/.test(n)) c = [0x9a9a9a, n === 'vine' ? 2 : 1];
  else if (/leaves$/.test(n)) { const t = tintFor(id); c = /poplar|cherry|pale|azalea/.test(n) ? [col, 0] : t > 0xffffff ? [mul(col, t & 0xffffff), 0] : [col, t]; }
  else if (n === 'lily_pad' || n === 'leaf_litter' || /_stem$/.test(n) && constTint(n)) c = [mul(col, constTint(n)), 0];
  else c = [col, 0];
  return (mapColors[id] = c);
}
