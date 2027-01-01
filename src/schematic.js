// ---------- schematics and material lists: blocks of a selected area, to build again somewhere else ----------
/** Writes NBT. Long arrays go in as parts of their own, so nothing big is copied twice. */
class NbtOut {
  constructor() { this.parts = []; this.u8 = new Uint8Array(1 << 16); this.dv = new DataView(this.u8.buffer); this.n = 0; }
  room(k) { if (this.n + k <= this.u8.length) return; this.flush(); if (k > this.u8.length) { this.u8 = new Uint8Array(k); this.dv = new DataView(this.u8.buffer); } }
  flush() { if (this.n) this.parts.push(this.u8.slice(0, this.n)); this.n = 0; }
  byte(v) { this.room(1); this.u8[this.n++] = v; }
  int(v) { this.room(4); this.dv.setInt32(this.n, v); this.n += 4; }
  text(s) { const b = new TextEncoder().encode(s); this.room(b.length + 2); this.dv.setUint16(this.n, b.length); this.u8.set(b, this.n + 2); this.n += b.length + 2; }
  raw(b) { this.room(b.length); this.u8.set(b, this.n); this.n += b.length; }
  tag(t, name) { this.byte(t); this.text(name); }
  open(name) { this.tag(10, name); } // closed again by end()
  end() { this.byte(0); }
  putShort(name, v) { this.tag(2, name); this.room(2); this.dv.setInt16(this.n, v); this.n += 2; }
  putInt(name, v) { this.tag(3, name); this.int(v); }
  putLong(name, v) { this.tag(4, name); this.room(8); this.dv.setBigInt64(this.n, BigInt(v)); this.n += 8; }
  putText(name, v) { this.tag(8, name); this.text(v); }
  putInts(name, l) { this.tag(11, name); this.int(l.length); for (const v of l) this.int(v); }
  putXYZ(name, [x, y, z]) { this.open(name); this.putInt('x', x); this.putInt('y', y); this.putInt('z', z); this.end(); }
  list(name, type, n) { this.tag(9, name); this.byte(n ? type : 0); this.int(n); }
  /** A byte array (7) or long array (12) from bytes that are already in place. */
  big(t, name, u8) { this.tag(t, name); this.int(t === 12 ? u8.length / 8 : u8.length); this.flush(); this.parts.push(u8); }
  gzip() { this.flush(); return new Response(new Blob(this.parts).stream().pipeThrough(new CompressionStream('gzip'))).blob(); }
}

/** Block entities of a chunk as the bytes they were saved with: [{ id, x, y, z, parts }]. Reading and writing them again would lose which number types they use. */
function rawBlockEntities(u8) {
  const n = new NBT(u8), out = []; if (n.b[n.p++] !== 10) return out; n.str();
  const walk = () => {
    for (;;) {
      const t = n.b[n.p++]; if (!t) return; const k = n.str(); if (t === 10 && k === 'Level') { walk(); continue; } if (t !== 9 || !/^(block_entities|TileEntities)$/.test(k) || n.b[n.p] !== 10) { n.skip(t); continue; }
      const count = n.dv.getInt32(n.p + 1); n.p += 5;
      for (let i = 0; i < count; i++) { const o = { parts: [] }; for (;;) { const at = n.p, e = n.b[n.p++]; if (!e) break; const name = n.str(); if ((e === 3 && /^[xyz]$/.test(name)) || (e === 8 && name === 'id')) o[name] = n.val(e); else { n.skip(e); if (name !== 'keepPacked') o.parts.push(u8.slice(at, n.p)); } } if (o.id && o.x !== undefined) out.push(o); }
    }
  }; walk(); return out;
}

// Names that blocks had before a game version. Everything is kept under today's names while the world is open.
const NAME_SINCE = { short_grass: [3698, 'grass'], dirt_path: [2724, 'grass_path'], iron_chain: [4554, 'chain'], oak_sign: [1952, 'sign'], oak_wall_sign: [1952, 'wall_sign'], smooth_stone_slab: [1952, 'stone_slab'] }, FLAT = 1451, FOR_OLD = 1631;
/** A block as the given game version writes it: { name, props }, or null when nobody could place it. */
function blockFor(id, version) {
  let n = stateName[id], p = stateProps[id]; if (/^unknown_\d+$/.test(n)) return null; const r = NAME_SINCE[n]; if (r && version < r[0]) n = r[1]; if (!n.includes(':')) n = 'minecraft:' + n;
  if (/_wall$/.test(n) && !/^minecraft:.*(sign|banner|head|torch|fan)/.test(n)) { p = { ...p }; for (const d of ['north', 'east', 'south', 'west']) { if (version < 2566) { if (/^(low|tall|none)$/.test(p[d])) p[d] = String(p[d] !== 'none'); } else if (/^(true|false)$/.test(p[d])) p[d] = p[d] === 'true' ? 'low' : 'none'; } }
  if (p.data !== undefined && Object.keys(p).length === 1) p = {}; return { name: n, props: p }; // "data" is the number a mod block had before 1.13
}
const blockText = (b) => { const k = Object.keys(b.props).sort(); return b.name + (k.length ? '[' + k.map((q) => `${q}=${b.props[q]}`).join() + ']' : ''); };

/** The blocks of one chunk inside a box, in a worker: { at, size, ids, pal: [[name, props]], be }. ids run x first, then z, then y. */
async function grabChunk(getChunk, reader, cx, cz, box, version, contents) {
  const c = await getChunk(cx, cz); if (!c) return null; const X0 = Math.max(box[0], cx * 16), X1 = Math.min(box[3], cx * 16 + 15), Z0 = Math.max(box[2], cz * 16), Z1 = Math.min(box[5], cz * 16 + 15), Y0 = Math.max(box[1], c.minY), Y1 = Math.min(box[4], c.maxY - 1); if (X1 < X0 || Z1 < Z0 || Y1 < Y0) return null;
  const w = X1 - X0 + 1, l = Z1 - Z0 + 1, h = Y1 - Y0 + 1, ids = new Uint16Array(w * l * h), at = new Map([[0, 0]]), pal = [['minecraft:air', {}]]; let fix = null;
  if (c.legacy) { // fences, stairs and doors did not store how they connect
    const nb = await Promise.all([-1, 0, 1].flatMap((dz) => [-1, 0, 1].map((dx) => (dx || dz ? getChunk(cx + dx, cz + dz).catch(() => null) : c)))), H = h + 2, size = H * PA; fix = new Uint16Array(size);
    for (let y = -1; y <= h; y++) for (let z = -1; z < 17; z++) for (let x = -1; x < 17; x++) { const q = nb[((z + 16) >> 4) * 3 + ((x + 16) >> 4)], v = q ? q.block(x & 15, Y0 + y, z & 15) : 0; if (v) { stateInfo(v); fix[(y + 1) * PA + (z + 1) * PW + x + 1] = v; } }
  }
  const id = (x, y, z) => { if (!fix) return c.block(x & 15, y, z & 15); const i = (y - Y0 + 1) * PA + ((z & 15) + 1) * PW + (x & 15) + 1, v = fix[i]; if (!v || !stateInfo(v).fix) return v; const keep = padId; padId = fix; try { return legacyFix(v, i); } finally { padId = keep; } };
  let i = 0, lost = 0; for (let y = Y0; y <= Y1; y++) for (let z = Z0; z <= Z1; z++) for (let x = X0; x <= X1; x++, i++) { const v = id(x, y, z); if (!v) continue; let k = at.get(v); if (k === undefined) { const b = blockFor(v, version); k = b ? pal.push([b.name, b.props]) - 1 : 0; at.set(v, k); } if (!k) lost++; ids[i] = k; }
  let be = [], left = 0; if (contents && c.be.length) { const inside = (t) => t.x >= X0 && t.x <= X1 && t.y >= Y0 && t.y <= Y1 && t.z >= Z0 && t.z <= Z1, dv = c.dataVersion || 0; if (dv >= FLAT && dv >= 3818 === version >= 3818 && reader.dim.kind === 'region') be = rawBlockEntities(await reader.raw(cx, cz)).filter(inside); else left = c.be.filter(inside).length; }
  return { at: [X0, Y0, Z0], size: [w, h, l], ids, pal, be, left, lost };
}
/** How often each block state occurs in the box, in a worker: [[name, props, count]]. */
async function tallyChunk(getChunk, cx, cz, box) {
  const c = await getChunk(cx, cz); if (!c) return []; const n = new Map(), x0 = Math.max(0, box[0] - cx * 16), x1 = Math.min(15, box[3] - cx * 16), z0 = Math.max(0, box[2] - cz * 16), z1 = Math.min(15, box[5] - cz * 16);
  for (let y = Math.max(box[1], c.minY); y <= Math.min(box[4], c.maxY - 1); y++) { const s = c.sec(y >> 4); if (!s || !s.b) { y |= 15; continue; } for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) { const v = s.b[((y & 15) << 8) | (z << 4) | x]; if (v) n.set(v, (n.get(v) || 0) + 1); } }
  return [...n].map(([v, k]) => [stateName[v], Object.fromEntries(Object.entries(BLOCK_DEFAULTS[stateName[v]] || {}).concat(Object.entries(stateProps[v]))), k]);
}

/** Collects grabbed chunks into one area and writes it as a file. */
class Schematic {
  constructor(lo, hi) { this.lo = lo; this.size = [0, 1, 2].map((i) => hi[i] - lo[i] + 1); const [w, h, l] = this.size; this.ids = new Uint16Array(w * h * l); this.pal = ['minecraft:air']; this.blocks = [{ name: 'minecraft:air', props: {} }]; this.at = new Map([['minecraft:air', 0]]); this.be = []; this.count = 0; this.left = 0; this.lost = 0; }
  add(g) {
    const to = g.pal.map(([name, props]) => { const b = { name, props }, t = blockText(b); let i = this.at.get(t); if (i === undefined) { i = this.pal.push(t) - 1; this.blocks.push(b); this.at.set(t, i); } return i; }); if (this.pal.length > 65535) throw new Error('That area has too many different blocks for one file.');
    const [W, , L] = this.size, [w, h, l] = g.size, [ax, ay, az] = g.at.map((v, i) => v - this.lo[i]); let i = 0; for (let y = 0; y < h; y++) for (let z = 0; z < l; z++) { let o = ((ay + y) * L + az + z) * W + ax; for (let x = 0; x < w; x++, i++, o++) { const v = to[g.ids[i]]; if (v) { this.ids[o] = v; this.count++; } } }
    for (const t of g.be) this.be.push({ id: t.id, pos: [t.x, t.y, t.z].map((v, k) => v - this.lo[k]), parts: t.parts }); this.left += g.left; this.lost += g.lost;
  }
  /** WorldEdit and FastAsyncWorldEdit: the Sponge format, version 2. */
  schem(version) {
    const [w, h, l] = this.size, n = this.ids, o = new NbtOut(); if (Math.max(w, h, l) > 65535) throw new Error('That area is too long for one file.'); let size = 0; for (let i = 0; i < n.length; i++) size += n[i] < 128 ? 1 : n[i] < 16384 ? 2 : 3; const data = new Uint8Array(size); let p = 0; for (let i = 0; i < n.length; i++) { let v = n[i]; while (v > 127) { data[p++] = (v & 127) | 128; v >>>= 7; } data[p++] = v; }
    o.open('Schematic'); o.putInt('Version', 2); o.putInt('DataVersion', version); o.putShort('Width', w); o.putShort('Height', h); o.putShort('Length', l); o.putInts('Offset', [0, 0, 0]); o.putInt('PaletteMax', this.pal.length); o.open('Palette'); this.pal.forEach((t, i) => o.putInt(t, i)); o.end(); o.big(7, 'BlockData', data);
    o.list('BlockEntities', 10, this.be.length); for (const t of this.be) { o.putText('Id', t.id); o.putInts('Pos', t.pos); for (const b of t.parts) o.raw(b); o.end(); } o.end(); return o.gzip();
  }
  /** Litematica. Its numbers lie in 64-bit pieces with no gaps, the lowest bits first. */
  litematic(version, name) {
    const o = new NbtOut(), n = this.ids, bits = Math.max(2, bitsFor(this.pal.length)), longs = Math.ceil((n.length * bits) / 64), u = new Uint32Array(longs * 2 + 1); for (let i = 0; i < n.length; i++) { const v = n[i]; if (!v) continue; const b = i * bits, k = Math.floor(b / 32), s = b % 32; u[k] |= v << s; if (s + bits > 32) u[k + 1] |= v >>> (32 - s); }
    const data = new Uint8Array(longs * 8), dv = new DataView(data.buffer); for (let i = 0; i < longs; i++) { dv.setUint32(i * 8, u[i * 2 + 1]); dv.setUint32(i * 8 + 4, u[i * 2]); } const now = Date.now();
    o.open(''); o.putInt('MinecraftDataVersion', version); o.putInt('Version', 6); o.putInt('SubVersion', 1); o.open('Metadata'); o.putText('Name', name); o.putText('Author', ''); o.putText('Description', 'Made with MC World Viewer'); o.putInt('RegionCount', 1); o.putInt('TotalVolume', n.length); o.putInt('TotalBlocks', this.count); o.putLong('TimeCreated', now); o.putLong('TimeModified', now); o.putXYZ('EnclosingSize', this.size); o.end();
    o.open('Regions'); o.open(name); o.putXYZ('Position', [0, 0, 0]); o.putXYZ('Size', this.size); o.list('BlockStatePalette', 10, this.blocks.length); for (const b of this.blocks) { o.putText('Name', b.name); const k = Object.keys(b.props); if (k.length) { o.open('Properties'); for (const q of k) o.putText(q, String(b.props[q])); o.end(); } o.end(); } o.big(12, 'BlockStates', data);
    o.list('TileEntities', 10, this.be.length); for (const t of this.be) { o.putText('id', t.id); ['x', 'y', 'z'].forEach((a, i) => o.putInt(a, t.pos[i])); for (const b of t.parts) o.raw(b); o.end(); } for (const k of ['Entities', 'PendingBlockTicks', 'PendingFluidTicks']) o.list(k, 10, 0); o.end(); o.end(); o.end(); return o.gzip();
  }
}

// ---- what you need to build it ----
const MADE_OF = { redstone_wire: 'redstone', tripwire: 'string', wheat: 'wheat_seeds', carrots: 'carrot', potatoes: 'potato', beetroots: 'beetroot_seeds', melon_stem: 'melon_seeds', attached_melon_stem: 'melon_seeds', pumpkin_stem: 'pumpkin_seeds', attached_pumpkin_stem: 'pumpkin_seeds', cocoa: 'cocoa_beans', sweet_berry_bush: 'sweet_berries', cave_vines: 'glow_berries', cave_vines_plant: 'glow_berries', kelp_plant: 'kelp', twisting_vines_plant: 'twisting_vines', weeping_vines_plant: 'weeping_vines', bamboo_sapling: 'bamboo', torchflower_crop: 'torchflower_seeds', pitcher_crop: 'pitcher_pod', farmland: 'dirt', dirt_path: 'dirt', frosted_ice: 'ice', big_dripleaf_stem: 'big_dripleaf', water: 'water_bucket', lava: 'lava_bucket', powder_snow: 'powder_snow_bucket', tall_seagrass: 'seagrass', redstone_wall_torch: 'redstone_torch', wall_torch: 'torch', soul_wall_torch: 'soul_torch', copper_wall_torch: 'copper_torch' };
const NOT_MADE = /^(fire|soul_fire|nether_portal|end_portal|end_gateway|piston_head|moving_piston|bubble_column|unknown_\d+)$/;
/** The items it takes to place a block: [[item, how many]]. Two-block things count once. */
function itemsToPlace(name, p = {}) {
  const wet = p.waterlogged === 'true' ? [['water_bucket', 1]] : [], one = (i, n = 1) => [[i, n], ...wet]; let n = name.replace(/^minecraft:/, ''); if (NOT_MADE.test(n)) return [];
  if (/^(water|lava)$/.test(n)) return !p.level || p.level === '0' ? one(MADE_OF[n]) : []; if (p.half === 'upper' || p.part === 'head') return []; if (/^(tall_seagrass)$/.test(n)) return one('seagrass', 2);
  if (/_slab$/.test(n)) return one(n, p.type === 'double' ? 2 : 1); if (/^potted_/.test(n)) return [['flower_pot', 1], [n.slice(7).replace(/^azalea_bush$/, 'azalea').replace(/^flowering_azalea_bush$/, 'flowering_azalea'), 1]]; if (/_cauldron$/.test(n)) return n === 'water_cauldron' ? [['cauldron', 1], ['water_bucket', 1]] : n === 'lava_cauldron' ? [['cauldron', 1], ['lava_bucket', 1]] : [['cauldron', 1], ['powder_snow_bucket', 1]]; if (/candle_cake$/.test(n)) return [['cake', 1], [n.slice(0, -5), 1]];
  if (/^snow$/.test(n)) return one(n, +p.layers || 1); if (/(^|_)candle$/.test(n)) return one(n, +p.candles || 1); if (n === 'sea_pickle') return one(n, +p.pickles || 1); if (n === 'turtle_egg') return one(n, +p.eggs || 1); if (/^(pink_petals|wildflowers)$/.test(n)) return one(n, +p.flower_amount || 1); if (n === 'leaf_litter') return one(n, +p.segment_amount || 1);
  if (/^(vine|glow_lichen|sculk_vein|resin_clump)$/.test(n)) return one(n, n === 'resin_clump' ? Math.max(1, ['up', 'down', 'north', 'south', 'east', 'west'].filter((d) => p[d] === 'true').length) : 1); if (MADE_OF[n]) return one(MADE_OF[n]);
  return one(n.replace(/_wall_(sign|hanging_sign|banner|fan)$/, (_, k) => (k === 'hanging_sign' ? '_hanging_sign' : '_' + k)).replace(/_wall_(head|skull)$/, '_$1'));
}
const stackOf = (i) => (/_(bucket|bed|shulker_box|boat|minecart)$|^(shulker_box|cake|saddle)$/.test(i) ? 1 : /_(sign|banner)$|^(bucket|ender_pearl|snowball|egg)$/.test(i) ? 16 : 64);
/** "3 stacks + 12" */
const stacksText = (n, size) => { const s = Math.floor(n / size), r = n % size; return size === 1 || n < size ? '' : `${s.toLocaleString()} stack${s === 1 ? '' : 's'}${r ? ` + ${r}` : ''}`; };
