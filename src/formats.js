// ---------- block state / biome registries (per thread) ----------
const stateName = ['air'], stateProps = [{}], stateKeys = new Map([['air', 0]]);
const AIR = new Set(['air', 'cave_air', 'void_air']);
function stateId(name, props) {
  if (name.startsWith('minecraft:')) name = name.slice(10);
  if (AIR.has(name)) return 0;
  name = RENAMED[name] || name;
  let k = name;
  if (props) for (const p of Object.keys(props).sort()) k += ',' + p + '=' + props[p];
  let id = stateKeys.get(k);
  if (id === undefined) {
    id = stateName.length;
    if (id > 65535) return stateKeys.get('stone') || 1;
    const o = {}; for (const p in props) o[p] = String(props[p]);
    stateKeys.set(k, id); stateName.push(name); stateProps.push(o);
  }
  return id;
}
/** Property value, falling back to the game's default (26.3+ omits default properties when saving). */
function propOf(id, p) {
  const v = stateProps[id][p]; if (v !== undefined) return v;
  const d = BLOCK_DEFAULTS[stateName[id]]; return d && d[p] !== undefined ? d[p] : PROP_DEFAULTS[p];
}
const biomeName = [], biomeKeys = new Map();
function biomeId(n) {
  n = String(n).replace(/^minecraft:/, ''); let i = biomeKeys.get(n);
  if (i === undefined) { i = biomeName.push(n) - 1; biomeKeys.set(n, i); }
  return i;
}

// ---------- world discovery ----------
const dimLabel = (k) => ({ '': 'Overworld', 'DIM-1': 'Nether', DIM1: 'The End', 'dimensions/minecraft/overworld': 'Overworld', 'dimensions/minecraft/the_nether': 'Nether', 'dimensions/minecraft/the_end': 'The End' }[k] || k.replace(/^dimensions\//, '').replace(/^([^/]+)\//, '$1:'));
const isNether = (k) => /(^|\/)(DIM-1|the_nether)$/.test(k), isEnd = (k) => /(^|\/)(DIM1|the_end)$/.test(k);
const dimRank = (k) => (dimLabel(k) === 'Overworld' ? 0 : isNether(k) ? 1 : isEnd(k) ? 2 : 3);

/** Finds every Java world in a flat list of entries, whatever folder depth it sits at. */
function scanWorlds(entries) {
  const dims = new Map(), roots = new Map(), singles = []; let bedrock = false, zone = false;
  const dimOf = (p) => { let d = dims.get(p); if (!d) dims.set(p, (d = { path: p, mca: [], mcr: [], alpha: [], mcc: [], entities: [], entMcc: [] })); return d; };
  const join = (a, b) => (a && b ? a + '/' + b : a || b);
  for (const e of entries) {
    const p = e.path; let m;
    if (p.startsWith('__MACOSX/') || /(^|\/)\._/.test(p) || /(^|\/)journeymap\//.test(p)) continue; // JourneyMap caches look like region files
    const s = p.lastIndexOf('/'), dir = s < 0 ? '' : p.slice(0, s), file = p.slice(s + 1);
    if ((m = /^r\.(-?\d+)\.(-?\d+)\.(mca|mcr)$/.exec(file))) {
      if (e.size < 8192 || /(^|\/)poi$/.test(dir)) continue; if (/(^|\/)entities$/.test(dir)) { dimOf(dir.replace(/(^|\/)entities$/, '')).entities.push({ x: +m[1], z: +m[2], e }); continue; }
      dimOf(dir.replace(/(^|\/)region$/, ''))[m[3]].push({ x: +m[1], z: +m[2], e });
    } else if ((m = /^c\.(-?\d+)\.(-?\d+)\.mcc$/.exec(file))) /(^|\/)entities$/.test(dir) ? dimOf(dir.replace(/(^|\/)entities$/, '')).entMcc.push({ x: +m[1], z: +m[2], e }) : dimOf(dir.replace(/(^|\/)region$/, '')).mcc.push({ x: +m[1], z: +m[2], e });
    else if ((m = /^(.*?)(?:^|\/)[0-9a-z]{1,2}\/[0-9a-z]{1,2}$/.exec(dir)) && /^c\.-?[0-9a-z]+\.-?[0-9a-z]+\.dat$/.test(file)) {
      const c = file.split('.'); dimOf(m[1]).alpha.push({ x: parseInt(c[1], 36), z: parseInt(c[2], 36), e });
    } else if (file === 'level.dat') roots.set(dir, { root: dir, level: e });
    else if (/\.(mclevel|mine)$/i.test(file)) singles.push(e);
    else if (/^(server_level|level\d*)\.dat$/i.test(file) || (entries.length < 8 && /\.dat$/i.test(file))) singles.push(e);
    else if (/^zone_.*\.dat$/.test(file)) zone = true;
    if (/(^|\/)db\/CURRENT$/.test(p)) bedrock = true;
  }
  for (const [p, d] of dims) {
    if (!d.mca.length && !d.mcr.length && !d.alpha.length) continue;
    let r = p; while (r && !roots.has(r)) r = r.includes('/') ? r.slice(0, r.lastIndexOf('/')) : '';
    if (!roots.has(r)) { r = p.replace(/(^|\/)(DIM-?\d+|dimensions\/[^/]+\/.+)$/, ''); if (!roots.has(r)) roots.set(r, { root: r }); }
    const w = roots.get(r), key = r ? p.slice(r.length + 1) : p; (w.dims ||= []).push({ key, label: dimLabel(key), ...d });
  }
  const worlds = [];
  for (const w of roots.values()) {
    if (!w.dims) { if (w.level) singles.push(w.level); continue; }
    // A save upgraded to 26.1 can keep its old folders; prefer the new layout for the same dimension.
    const by = new Map();
    for (const d of w.dims) { const o = by.get(d.label); if (!o || d.key.startsWith('dimensions/')) by.set(d.label, d); }
    w.dims = [...by.values()].sort((a, b) => dimRank(a.key) - dimRank(b.key) || a.key.localeCompare(b.key));
    for (const d of w.dims) {
      d.kind = d.mca.length || d.mcr.length ? 'region' : 'alpha'; d.regions = d.mca.length ? d.mca : d.mcr;
      d.noSky = isNether(d.key) || isEnd(d.key); d.nether = isNether(d.key); d.end = isEnd(d.key);
      d.format = d.mca.length ? 'Anvil (.mca)' : d.mcr.length ? 'McRegion (.mcr)' : 'Alpha chunk files';
    }
    const pre = w.root ? w.root + '/' : '', find = (re) => entries.filter((e) => e.path.startsWith(pre) && re.test(e.path.slice(pre.length)));
    w.players = find(/^(playerdata|players\/data|players)\/[^/]+\.dat$/);
    w.stats = find(/^(stats|players\/stats)\/[^/]+\.json$/); w.advancements = find(/^(advancements|players\/advancements)\/[^/]+\.json$/); w.maps = new Map(find(/^data\/(map_\d+|minecraft\/maps\/\d+)\.dat$/).map((e) => [+/(\d+)\.dat$/.exec(e.path)[1], e])); w.resources = find(/^(resourcepacks\/)?resources\.zip$/)[0];
    w.features = find(/(^|\/)data\/(Village|Temple|Fortress|Stronghold|Mineshaft|Monument|Mansion|EndCity)\.dat$/); w.genSettings = find(/^data\/minecraft\/world_gen_settings\.dat$/)[0];
    w.icon = find(/^icon\.png$/)[0]; w.userCache = entries.find((e) => /(^|\/)usercache\.json$/.test(e.path) && (w.root + '/').startsWith(e.path.slice(0, -14))); // servers keep it beside the world
    w.folder = w.root.split('/').pop(); worlds.push(w);
  }
  // Bukkit-style servers keep the Nether and End in sibling folders: world, world_nether, world_the_end.
  for (const w of worlds) for (const d of w.dims) d.folder = w.folder;
  for (const [suf, test] of [['_nether', isNether], ['_the_end', isEnd]]) for (const n of worlds.filter((x) => x.root.endsWith(suf))) { const main = worlds.find((x) => x.root === n.root.slice(0, -suf.length)); if (!main || !n.dims.every((d) => test(d.key)) || main.dims.some((d) => test(d.key))) continue; main.dims.push(...n.dims); main.dims.sort((a, b) => dimRank(a.key) - dimRank(b.key)); worlds.splice(worlds.indexOf(n), 1); }
  return { worlds, singles, bedrock, zone };
}

/** Pre-Classic, Classic (.dat/.mine) and Indev (.mclevel) single-file levels. */
function parseSingleLevel(u8, name) {
  const flat = (w, h, l, blocks, data, x) => ({ key: '', label: 'Overworld', kind: 'flat', w, h, l, blocks, data, noSky: false, ...x });
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.length);
  const wrap = (dim, title, extra) => ({ root: '', folder: name, dims: [dim], players: [], info: { name: title || name, ...extra } });
  if (u8[0] === 10) {
    const r = NBT.parse(u8), m = r.Map;
    if (!m || !m.Blocks) return null;
    const s = m.Spawn || [m.Width / 2, m.Height, m.Length / 2], env = r.Environment || {};
    return wrap(flat(m.Width, m.Height, m.Length, m.Blocks, m.Data, { indev: true, format: 'Indev (.mclevel)' }), r.About && r.About.Name, { version: 'Indev', spawn: [s[0], s[1], s[2]], author: r.About && r.About.Author, time: env.TimeOfDay });
  }
  if (u8.length >= 5 && dv.getUint32(0) === 0x271bb788) {
    if (u8[4] === 1) {
      let p = 5; const str = () => { const n = dv.getUint16(p); p += 2 + n; return TD.decode(u8.subarray(p - n, p)); };
      const title = str(), author = str(); p += 8;
      const w = dv.getUint16(p), l = dv.getUint16(p + 2), h = dv.getUint16(p + 4); p += 6;
      return wrap(flat(w, h, l, u8.subarray(p, p + w * h * l), null, { format: 'Classic v1' }), title, { version: 'Classic 0.0.13a', author, spawn: [w / 2, h, l / 2] });
    }
    const o = readJavaObject(u8, 5);
    if (!o || !o.blocks) return null;
    // Classic's fields are named width/height/depth, where "height" is the Z size and "depth" is vertical.
    return wrap(flat(o.width, o.depth, o.height, o.blocks, null, { format: 'Classic v2' }), o.name, { version: 'Classic', author: o.creator, spawn: [o.xSpawn || 0, o.ySpawn || o.depth, o.zSpawn || 0] });
  }
  if (u8.length === 256 * 256 * 64) return wrap(flat(256, 64, 256, u8, null, { format: 'Pre-Classic' }), name, { version: 'Pre-Classic', spawn: [128, 64, 128] });
  return null;
}

/** Player UUID as 32 hex digits, from any of the ways saves have stored it. */
function uuidOf(d, file) {
  const m = /^([0-9a-f]{8})-?([0-9a-f]{4})-?([0-9a-f]{4})-?([0-9a-f]{4})-?([0-9a-f]{12})$/i.exec(file || (d && typeof d.UUID === 'string' ? d.UUID : '')); if (m) return m.slice(1).join('').toLowerCase();
  if (d && d.UUID && d.UUID.length === 4) return [...d.UUID].map((v) => (v >>> 0).toString(16).padStart(8, '0')).join('');
  if (d && d.UUIDMost !== undefined && d.UUIDLeast !== undefined) return [d.UUIDMost, d.UUIDLeast].map((v) => BigInt.asUintN(64, BigInt(v)).toString(16).padStart(16, '0')).join('');
  return null;
}
/** level.dat + side files -> what the info panel shows. */
async function readWorldInfo(w) {
  if (w.info) return w.info;
  const info = { name: w.folder || 'World', players: [] };
  const player = (n, d, file) => { if (d && d.Pos) info.players.push({ name: n, uuid: uuidOf(d, file), pos: [...d.Pos], dim: d.Dimension, health: d.Health, xp: d.XpLevel, inv: d.Inventory, ender: d.EnderItems, equip: d.equipment, other: itemTotals({ ...d, Inventory: null, EnderItems: null, equipment: null }), death: d.LastDeathLocation && d.LastDeathLocation.pos ? { pos: [...d.LastDeathLocation.pos], dim: d.LastDeathLocation.dimension } : null, bed: d.respawn && d.respawn.pos ? { pos: [...d.respawn.pos], dim: d.respawn.dimension } : d.SpawnX !== undefined ? { pos: [d.SpawnX, d.SpawnY, d.SpawnZ], dim: d.SpawnDimension ?? 'minecraft:overworld' } : null }); };
  if (w.level) try {
    const r = NBT.parse(await autoInflate(await readEntry(w.level))), d = r.Data || r;
    if (d.LevelName) info.name = d.LevelName;
    info.version = d.Version && d.Version.Name; info.dataVersion = d.DataVersion;
    const seed = d.WorldGenSettings ? d.WorldGenSettings.seed : d.RandomSeed; if (seed !== undefined) info.seed = String(seed);
    const sp = d.spawn && d.spawn.pos; info.spawn = sp ? [sp[0], sp[1], sp[2]] : d.SpawnX !== undefined ? [d.SpawnX, d.SpawnY, d.SpawnZ] : null;
    if (d.LastPlayed) info.lastPlayed = Number(d.LastPlayed);
    if (d.GameType !== undefined) info.mode = ['Survival', 'Creative', 'Adventure', 'Spectator'][d.GameType];
    const df = d.difficulty_settings ? d.difficulty_settings.difficulty : ['Peaceful', 'Easy', 'Normal', 'Hard'][d.Difficulty]; if (df) info.difficulty = df[0].toUpperCase() + df.slice(1);
    if (d.hardcore || (d.difficulty_settings && d.difficulty_settings.hardcore)) info.mode = 'Hardcore';
    if (d.Time !== undefined) { info.ticks = Number(d.Time); info.days = Math.floor(info.ticks / 24000); }
    player('Singleplayer', d.Player);
    // Forge 1.7-1.12 stores modded block names here.
    const ids = {}, reg = r.FML && (r.FML.Registries && r.FML.Registries['minecraft:blocks'] ? r.FML.Registries['minecraft:blocks'].ids : r.FML.ItemData);
    if (reg) for (const x of reg) { const v = x.V !== undefined ? x.V : x.ItemId; let k = x.K || x.ItemType; if (k && k.charCodeAt(0) < 32) { if (k.charCodeAt(0) !== 1) continue; k = k.slice(1); } if (v > 255 || (k && !k.startsWith('minecraft:'))) ids[v] = k; }
    if (Object.keys(ids).length) info.modIds = ids;
  } catch (e) { info.warning = 'level.dat could not be read, so world details are missing.'; }
  if (info.seed === undefined && w.genSettings) try { const r = NBT.parse(await autoInflate(await readEntry(w.genSettings))), d = r.data || r; if (d.seed !== undefined) info.seed = String(d.seed); } catch (e) {}
  for (const e of w.players.slice(0, 200)) try { const f = e.path.split('/').pop().slice(0, -4); player(f.replace(/^([0-9a-f]{8})-[0-9a-f-]{27}$/i, 'Player $1'), NBT.parse(await autoInflate(await readEntry(e))), f); } catch (_) {}
  // Everyone the save knows, including players who only left statistics behind.
  info.people = info.players.filter((p) => p.name !== 'Singleplayer' || !p.uuid || !info.players.some((q) => q !== p && q.uuid === p.uuid)); const idOf = (e) => uuidOf(null, e.path.split('/').pop().slice(0, -5));
  for (const e of (w.stats || []).slice(0, 1000)) { const f = e.path.split('/').pop().slice(0, -5), u = idOf(e); let p = info.people.find((q) => (u ? q.uuid === u : q.name === f)); if (!p) info.people.push((p = { name: u ? 'Player ' + u.slice(0, 8) : f, uuid: u })); p.stats = e; }
  for (const e of w.advancements || []) { const u = idOf(e), p = u && info.people.find((q) => q.uuid === u); if (p) p.adv = e; }
  if (w.userCache) try { const by = new Map(JSON.parse(TD.decode(await readEntry(w.userCache))).map((u) => [u.uuid.replace(/-/g, ''), u.name])); for (const p of info.people) if (by.has(p.uuid)) p.name = by.get(p.uuid); } catch (_) {}
  if (info.players.length > 1 && info.players[0].name === 'Singleplayer') { const a = info.players[0].pos; if (info.players.slice(1).some((p) => p.pos.every((v, i) => Math.abs(v - a[i]) < 0.01))) info.players.shift(); }
  return info;
}

// ---------- chunk decoding ----------
const SKIP_ENT = new Set(['Brain', 'Attributes', 'attributes', 'Offers', 'Gossips', 'Passengers', 'Pokemon']);
const SKIP_TAGS = new Set(['entities', ...SKIP_ENT, 'Structures', 'structures', 'Heightmaps', 'HeightMap', 'TileTicks', 'LiquidTicks', 'block_ticks', 'fluid_ticks', 'PostProcessing', 'ToBeTicked', 'LiquidsToBeTicked', 'CarvingMasks', 'carving_mask', 'Lights', 'UpgradeData', 'blending_data', 'noise_biomes']);

/** Unpacks bit-packed palette indices. The two layouts (pre-1.16 spanning, 1.16+ padded) are told apart by array length. */
function unpackIndices(la, count, bits, out) {
  const n = la.length, per = Math.floor(64 / bits), padded = Math.ceil(count / per);
  if (n < Math.ceil((count * bits) / 64)) throw new Error('Block data is shorter than expected');
  const mask = (1 << bits) - 1, isPadded = n >= padded;
  for (let i = 0; i < count; i++) {
    let li, sh;
    if (isPadded) { li = (i / per) | 0; sh = (i - li * per) * bits; } else { const b = i * bits; li = Math.floor(b / 64); sh = b & 63; }
    let v;
    if (sh >= 32) { v = la.hi(li) >>> (sh - 32); if (sh + bits > 64) v |= la.lo(li + 1) << (64 - sh); }
    else { v = la.lo(li) >>> sh; if (sh + bits > 32) v |= la.hi(li) << (32 - sh); }
    out[i] = v & mask;
  }
  return out;
}
const bitsFor = (n) => (n < 2 ? 0 : 32 - Math.clz32(n - 1));
function decodePalette(pal) {
  return pal.map((p) => (typeof p === 'string' ? stateId(p) : stateId(p.id || p.Name || 'air', p.properties || p.Properties)));
}
function decodeStates(ids, data) {
  if (!data || ids.length === 1 || !data.length) { if (!ids[0]) return null; return new Uint16Array(4096).fill(ids[0]); }
  const o = unpackIndices(data, 4096, Math.max(4, bitsFor(ids.length)), new Uint16Array(4096));
  let any = 0; for (let i = 0; i < 4096; i++) any |= o[i] = ids[o[i]] || 0;
  return any ? o : null;
}
/** 64 cells through 26.3, one entry per block from 26.4; the array length says which. */
function decodeBiomes(b) {
  const pal = (b.palette || []).map((p) => biomeId(typeof p === 'string' ? p : p.id || p.Name));
  if (!pal.length) return null;
  if (pal.length === 1 || !b.data || !b.data.length) return new Uint16Array(1).fill(pal[0]);
  const min = bitsFor(pal.length), len = b.data.length, fits = (n, k) => Math.ceil(n / Math.floor(64 / k)) === len;
  let n = 0, bits = min;
  if (fits(64, min)) n = 64;
  else for (; bits <= 16; bits++) if (fits(4096, bits)) { n = 4096; break; }
  if (!n) return new Uint16Array(1).fill(pal[0]);
  const o = unpackIndices(b.data, n, bits, new Uint16Array(n)); for (let i = 0; i < n; i++) o[i] = pal[o[i]] ?? pal[0];
  return o;
}
const nib = (a, i) => (i & 1 ? a[i >> 1] >> 4 : a[i >> 1]) & 15;

/** Chunk: { cx, cz, minS, secs[], colBiome, be[], legacy, noLight }. Section: { b: Uint16Array|null, l: Uint8Array|null, bio } indexed y<<8|z<<4|x. */
class Chunk {
  constructor(cx, cz) { this.cx = cx; this.cz = cz; this.minS = 0; this.secs = []; this.be = []; this.colBiome = null; this.legacy = false; }
  sec(s, create) {
    if (create) { if (!this.secs.length) this.minS = s; while (s < this.minS) { this.secs.unshift(null); this.minS--; } while (s - this.minS >= this.secs.length) this.secs.push(null); return (this.secs[s - this.minS] ||= { b: null, l: null, bio: null }); }
    return this.secs[s - this.minS] || null;
  }
  get minY() { return this.minS * 16; }
  get maxY() { return (this.minS + this.secs.length) * 16; }
  block(x, y, z) { const s = this.sec(y >> 4); return s && s.b ? s.b[((y & 15) << 8) | (z << 4) | x] : 0; }
  light(x, y, z) { const s = this.sec(y >> 4); return s && s.l ? s.l[((y & 15) << 8) | (z << 4) | x] : this.noSky ? 0xb0 : y >= this.minY ? 0xf0 : 0; }
  biome(x, y, z) {
    if (this.colBiome) return this.colBiome[(z << 4) | x];
    let s = (y >> 4) - this.minS; s = Math.max(0, Math.min(this.secs.length - 1, s));
    let q = this.secs[s]; for (let i = s; !(q && q.bio) && i > 0;) q = this.secs[--i];
    if (!q || !q.bio) return -1;
    const b = q.bio; return b.length === 1 ? b[0] : b.length === 64 ? b[((y & 15) >> 2 << 4) | (z >> 2 << 2) | (x >> 2)] : b[((y & 15) << 8) | (z << 4) | x];
  }
}

/** bare: leave out the lighting, for when only the blocks matter. */
function decodeChunk(root, cx, cz, dim, bare) {
  const c = new Chunk(cx, cz), L = root.Level || root; c.noSky = dim.noSky; c.dataVersion = root.DataVersion;
  c.status = L.status || L.Status; c.elsewhere = L.xPos !== undefined && L.zPos !== undefined && (L.xPos !== cx || L.zPos !== cz); let hasSky = false;
  c.be = L.block_entities || L.TileEntities || []; c.ents = Array.isArray(L.Entities) ? L.Entities.filter((e) => HANGING.test(e.id || '')) : [];
  const secs = L.sections || L.Sections;
  if (secs) {
    for (const s of secs) {
      const y = s.Y; if (y === undefined) continue;
      let b = null, bio = null;
      if (s.block_states && s.block_states.palette) b = decodeStates(decodePalette(s.block_states.palette), s.block_states.data);
      else if (s.Palette instanceof Int32Array && s.Blocks) { c.legacy = true; b = decodeExtended(s, dim); }
      else if (s.Palette) b = decodeStates(decodePalette(s.Palette), s.BlockStates);
      else if (s.Blocks) { c.legacy = true; b = decodeNumeric(s.Blocks, s.Data, s.Add, (i) => i, 4096, dim); }
      if (s.biomes) bio = decodeBiomes(s.biomes);
      const sl = s.SkyLight && s.SkyLight.length === 2048 ? s.SkyLight : null, bl = s.BlockLight && s.BlockLight.length === 2048 ? s.BlockLight : null;
      if (!b && !bio && !sl && !bl) continue;
      const q = c.sec(y, true); q.b = b; q.bio = bio; q.sl = sl; q.bl = bl; if (sl) hasSky = true;
    }
  } else if (L.Blocks) { // Alpha / McRegion: one 16x16x128 column, y fastest
    c.legacy = true; const H = L.Blocks.length >> 8;
    for (let s = 0; s < H >> 4; s++) {
      const idx = (i) => ((i & 15) * 16 + ((i >> 4) & 15)) * H + s * 16 + (i >> 8);
      const q = c.sec(s, true); q.b = decodeNumeric(L.Blocks, L.Data, null, idx, 4096, dim);
      const conv = (a) => { if (!a || a.length < H * 128) return null; const o = new Uint8Array(2048); for (let i = 0; i < 4096; i++) o[i >> 1] |= nib(a, idx(i)) << ((i & 1) * 4); return o; };
      q.sl = conv(L.SkyLight); q.bl = conv(L.BlockLight); if (q.sl) hasSky = true;
    }
  }
  const B = L.Biomes;
  if (B && B.length === 256) { c.colBiome = new Uint16Array(256); for (let i = 0; i < 256; i++) { const v = B instanceof Int32Array ? B[i] : B[i] & 255; c.colBiome[i] = biomeId(LEGACY_BIOMES[v] || v + ''); } }
  else if (B && B.length >= 1024) for (let s = 0; s < B.length >> 6; s++) { const q = c.sec(s + (B.length === 1536 ? -4 : 0)); if (q) { q.bio = new Uint16Array(64); for (let i = 0; i < 64; i++) q.bio[i] = biomeId(LEGACY_BIOMES[B[s * 64 + i]] || '' + B[s * 64 + i]); } }
  if (!bare) finishLight(c, hasSky);
  if (c.legacy) patchLegacyEntities(c);
  return c;
}
const numericCache = new Map();
function numericState(id, meta, dim) {
  const k = (id << 4) | meta | (dim.kind === 'flat' ? (dim.indev ? 1 << 20 : 2 << 20) : 0); let v = numericCache.get(k);
  if (v === undefined) {
    const mod = dim.modIds && dim.modIds[id];
    const r = dim.kind === 'flat' ? classicState(id, meta, dim.indev) : LEGACY[id] && !mod ? LEGACY[id](meta) : null;
    v = r ? stateId(r[0], r[1]) : id === 0 ? 0 : stateId(mod || 'unknown_' + id, meta ? { data: meta } : undefined);
    numericCache.set(k, v);
  }
  return v;
}
/** 1.12 modpacks with JEID (or REID): Blocks and Data together point into a palette of "id and variant" numbers, so ids can go past 4095. */
function decodeExtended(s, dim) {
  const o = new Uint16Array(4096), P = Array.from(s.Palette, (v) => numericState(v >>> 4, v & 15, dim)); let any = 0;
  for (let i = 0; i < 4096; i++) any |= o[i] = P[((s.Blocks[i] & 255) << 4) | nib(s.Data, i)] || 0; return any ? o : null;
}
function decodeNumeric(B, D, A, idx, n, dim) {
  const o = new Uint16Array(n); let any = 0;
  for (let i = 0; i < n; i++) {
    const j = idx(i); let id = B[j]; if (A && A.length) id |= nib(A, j) << 8;
    if (id) { const m = D && D.length ? nib(D, j) : 0; any |= o[i] = numericState(id, m, dim); }
  }
  return any ? o : null;
}

function finishLight(c, hasSky) {
  if (c.noSky || hasSky) {
    let above = null; // bottom layer of the nearest stored section above
    for (let i = c.secs.length - 1; i >= 0; i--) {
      const q = c.secs[i]; if (!q) continue;
      const l = (q.l = new Uint8Array(4096)), { sl, bl } = q;
      for (let k = 0; k < 4096; k++) l[k] = ((c.noSky ? 11 : sl ? nib(sl, k) : above ? nib(above, k & 255) : 15) << 4) | (bl ? nib(bl, k) : 0);
      if (sl) above = sl; q.sl = q.bl = null;
    }
    return;
  }
  // No sky light stored (unlit chunks, converters, Classic/Indev): flood it within the chunk.
  const H = c.secs.length * 16; if (!H) return;
  const sky = new Uint8Array(H * 256), op = new Uint8Array(H * 256), q = [];
  for (let i = 0; i < c.secs.length; i++) { const s = c.secs[i]; if (s && s.b) for (let k = 0; k < 4096; k++) if (s.b[k]) { const f = stateInfo(s.b[k]); op[i * 4096 + k] = f.occ === 63 ? 15 : f.dim; } }
  for (let k = 0; k < 256; k++) { let v = 15; for (let y = H - 1; y >= 0 && v > 0; y--) { const i = (y << 8) | k; v = Math.max(0, v - op[i]); sky[i] = v; if (v > 1) q.push(i); } }
  for (let h = 0; h < q.length; h++) {
    const i = q[h], v = sky[i] - 1, x = i & 15, z = (i >> 4) & 15;
    const go = (j) => { const n = v - op[j]; if (n > sky[j]) { sky[j] = n; if (n > 1) q.push(j); } };
    if (x) go(i - 1); if (x < 15) go(i + 1); if (z) go(i - 16); if (z < 15) go(i + 16); if (i >= 256) go(i - 256); if (i + 256 < sky.length) go(i + 256);
  }
  for (let i = 0; i < c.secs.length; i++) { const s = c.secs[i]; if (!s) continue; s.l = new Uint8Array(4096); for (let k = 0; k < 4096; k++) s.l[k] = (sky[i * 4096 + k] << 4) | (s.bl ? nib(s.bl, k) : 0); s.sl = s.bl = null; }
}

/** Before 1.13 some looks (skull type, bed and banner colour) lived in the tile entity. */
function patchLegacyEntities(c) {
  for (const t of c.be) {
    const id = String(t.id || '').replace('minecraft:', '').toLowerCase(); if (!/skull|bed|banner/.test(id) || t.x === undefined) continue;
    const x = t.x & 15, z = t.z & 15, s = c.sec(t.y >> 4); if (!s || !s.b) continue;
    const i = ((t.y & 15) << 8) | (z << 4) | x, st = s.b[i], n = stateName[st], p = stateProps[st];
    if (/_skull$/.test(n) && t.SkullType !== undefined) {
      const k = ['skeleton', 'wither_skeleton', 'zombie', 'player', 'creeper', 'dragon'][t.SkullType] || 'skeleton', suf = t.SkullType < 2 ? 'skull' : 'head', wall = n.includes('wall');
      s.b[i] = stateId(`${k}_${wall ? 'wall_' : ''}${suf}`, wall ? p : { rotation: String(t.Rot & 15) });
    } else if (/_bed$/.test(n) && t.color !== undefined) s.b[i] = stateId(DYES[t.color & 15] + '_bed', p);
    else if (/_banner$/.test(n) && t.Base !== undefined) s.b[i] = stateId(DYES[15 - (t.Base & 15)] + (n.includes('wall') ? '_wall_banner' : '_banner'), p);
  }
}

// ---------- reading chunks out of a dimension ----------
class DimReader {
  constructor(dim) {
    this.dim = dim; this.heads = new Map(); this.map = new Map(); this.mcc = new Map();
    for (const r of dim.regions || []) this.map.set(r.x + ',' + r.z, r.e);
    for (const r of dim.mcc || []) this.mcc.set(r.x + ',' + r.z, r.e);
    this.ent = dim.entities && dim.entities.length ? new DimReader({ kind: 'region', regions: dim.entities, mcc: dim.entMcc }) : null;
    this.placed = new Map(); for (const p of dim.pics || []) { const k = (p.block[0] >> 4) + ',' + (p.block[2] >> 4); this.placed.has(k) ? this.placed.get(k).push(p) : this.placed.set(k, [p]); }
    if (dim.kind === 'alpha') for (const r of dim.alpha) this.map.set(r.x + ',' + r.z, r.e);
  }
  head(k) {
    let h = this.heads.get(k);
    if (!h) { const e = this.map.get(k); h = e ? readHead(e, 4096) : Promise.resolve(null); this.heads.set(k, h); }
    return h;
  }
  /** now: { e, h } reads through another entry and header than the ones remembered. */
  async raw(cx, cz, now) {
    const d = this.dim;
    if (d.kind === 'alpha') { const e = this.map.get(cx + ',' + cz); return e ? autoInflate(await readEntry(e)) : null; }
    const k = (cx >> 5) + ',' + (cz >> 5), h = now ? now.h : await this.head(k), file = now ? now.e : this.map.get(k); if (!h) return null;
    const i = ((cx & 31) + (cz & 31) * 32) * 4, off = (h[i] << 16) | (h[i + 1] << 8) | h[i + 2], n = h[i + 3];
    if (!off || !n) return null;
    let b = await readRange(file, off * 4096, n * 4096); if (b.length < 5) throw new Error('The file ends before this chunk');
    const len = new DataView(b.buffer, b.byteOffset).getUint32(0); let type = b[4], data = b.subarray(5, 4 + len);
    if (len > b.length - 4 && n === 255) data = (await readRange(file, off * 4096, len + 4)).subarray(5);
    if (type & 128 && type !== 255) { type &= 127; const e = this.mcc.get(cx + ',' + cz); if (!e) throw new Error('Missing external chunk file'); data = await readEntry(e); }
    if (type === 1) return gunzip(data);
    if (type === 2) return unzlib(data);
    if (type === 3) return data;
    if (type === 4) return unlz4(data);
    if (data[0] === 0x78) return unzlib(data);
    throw new Error('Unknown chunk compression type ' + type);
  }
  /** Pictures hanging in a chunk: maps in frames, paintings, and tiles placed by server plugins. */
  async pictures(cx, cz, c) {
    let list = c.ents || []; if (this.ent) try { list = list.concat((await this.ent.settled(cx, cz, async (now) => { const u = await this.ent.raw(cx, cz, now), o = u && u.length ? NBT.parse(u, SKIP_ENT) : {}, p = o.Position; return { l: o.Entities || [], elsewhere: !!p && p.length === 2 && (p[0] !== cx || p[1] !== cz) }; })).l); } catch (e) { /* damaged entity data does not stop the terrain */ }
    return hangingPics(list).concat(this.placed.get(cx + ',' + cz) || []);
  }
  async chunk(cx, cz) {
    if (this.dim.kind === 'flat') return this.flat(cx, cz);
    if (this.dim.kind === 'demo') return demoChunk(cx, cz, this.dim);
    return this.settled(cx, cz, async (now) => { const u8 = await this.raw(cx, cz, now); if (!u8 || !u8.length) return null; const c = decodeChunk(NBT.parse(u8, SKIP_TAGS), cx, cz, this.dim); c.bytes = u8.length; return c; });
  }
  /** The game may be saving this world, which moves chunks to other places in the file. When what was read does not make sense, looks up where it is now. */
  async settled(cx, cz, read) {
    const k = (cx >> 5) + ',' + (cz >> 5), e = this.dim.kind === 'region' && this.map.get(k); if (!e || e.z || !e.file.url) return read();
    let c = null, err = null; try { c = await read(); if (!c || !c.elsewhere) return c; } catch (x) { err = x; }
    for (let i = 0, was = ''; i < 5; i++) {
      const now = { e: { ...e, file: freshFile(e.file) }, h: null }; now.h = await readRange(now.e, 0, 4096); const at = ((cx & 31) + (cz & 31) * 32) * 4, place = now.h.subarray(at, at + 4).join(); if (place === was) break; was = place;
      this.heads.set(k, Promise.resolve(now.h)); this.map.set(k, { ...e, file: { ...e.file, size: Number.MAX_SAFE_INTEGER } }); err = null; try { c = await read(now); if (!c || !c.elsewhere) return c; } catch (x) { err = x; }
    }
    if (err) throw err; return c; // damaged, or a region file that was moved by hand
  }
  flat(cx, cz) {
    const d = this.dim, { w, h, l } = d; if (cx < 0 || cz < 0 || cx * 16 >= w || cz * 16 >= l) return null;
    const c = new Chunk(cx, cz); c.legacy = true;
    for (let s = 0; s * 16 < h; s++) {
      const b = new Uint16Array(4096); let any = 0;
      for (let y = 0; y < 16 && s * 16 + y < h; y++) for (let z = 0; z < 16 && cz * 16 + z < l; z++) for (let x = 0; x < 16 && cx * 16 + x < w; x++) {
        const j = ((s * 16 + y) * l + cz * 16 + z) * w + cx * 16 + x, id = d.blocks[j];
        if (id) any |= b[(y << 8) | (z << 4) | x] = numericState(id, d.data ? d.data[j] >> 4 : 0, d);
      }
      c.sec(s, true).b = any ? b : null;
    }
    finishLight(c, false); return c;
  }
  /** Which of a region's 1024 chunks exist. */
  async index(k) { const h = await this.head(k), o = new Uint8Array(1024); if (h && h.length >= 4096) for (let i = 0; i < 1024; i++) o[i] = h[i * 4 + 3] && (h[i * 4] | h[i * 4 + 1] | h[i * 4 + 2]) ? 1 : 0; return o; }
}
