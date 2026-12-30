// ---------- things around the terrain: pictures, waypoints, statistics ----------
/** Base map colours in id order, as listed in the game's MapColor class. */
const MAP_BASE = [0, 8368696, 16247203, 13092807, 16711680, 10526975, 10987431, 31744, 16777215, 10791096, 9923917, 7368816, 4210943, 9402184, 16776437, 14188339, 11685080, 6724056, 15066419, 8375321, 15892389, 5000268, 10066329, 5013401, 8339378, 3361970, 6704179, 6717235, 10040115, 1644825, 16445005, 6085589, 4882687, 55610, 8476209, 7340544, 13742497, 10441252, 9787244, 7367818, 12223780, 6780213, 10505550, 3746083, 8874850, 5725276, 8014168, 4996700, 4993571, 5001770, 9321518, 2430480, 12398641, 9715553, 6035741, 1474182, 3837580, 5647422, 1356933, 6579300, 14200723, 8365974];
const PAINT_SIZES = {"1x1":["alban","aztec","aztec2","bomb","kebab","meditative","plant","wasteland"],"3x4":["backyard","pond"],"2x2":["baroque","bust","earth","fire","humble","match","skull_and_roses","stage","void","water","wind","wither"],"3x3":["bouquet","cavebird","cotan","dennis","endboss","fern","owlemons","sunflowers","tides"],"4x4":["burning_skull","orb","pigscene","pointer","unpacked"],"4x2":["changing","fighters","finding","lowmist","passage"],"2x1":["courbet","creebet","pool","sea","sunset"],"4x3":["donkey_kong","skeleton"],"1x2":["graham","prairie_ride","wanderer"]};
const PAINTINGS = {}; for (const s in PAINT_SIZES) for (const n of PAINT_SIZES[s]) PAINTINGS[n] = s.split('x').map(Number);
const snake = (s) => s.replace(/([a-z0-9])([A-Z])/g, '$1_$2').toLowerCase();

function mapPixels(c) {
  const px = new Uint8ClampedArray(65536);
  for (let i = 0; i < 16384; i++) { const v = c[i] & 255, b = MAP_BASE[v >> 2]; if (v < 4 || b === undefined) continue; const k = [180, 220, 255, 135][v & 3] / 255; px[i * 4] = Math.floor((b >> 16) * k); px[i * 4 + 1] = Math.floor(((b >> 8) & 255) * k); px[i * 4 + 2] = Math.floor((b & 255) * k); px[i * 4 + 3] = 255; }
  return px;
}

// ---- pictures: { x, y, z = centre of its face, n = normal, up, w, h, src, label } ----
const HANGING = /^(minecraft:)?(item_?frame|glow_?item_?frame|painting)$/i;
const upFor = (n) => (n[1] ? [0, 0, n[1] > 0 ? -1 : 1] : [0, 1, 0]);
/** Which way a hanging entity faces. Its position sits 1/32 (1/16 before 1.8) off the wall, which is reliable in every version; the stored number changed meaning over time. */
function hangNormal(e) {
  const hit = []; for (let i = 0; i < 3; i++) { const f = e.Pos[i] - Math.floor(e.Pos[i]); if (Math.abs(f - 0.03125) < 0.003 || Math.abs(f - 0.0625) < 0.003) hit.push([i, 1, f]); else if (Math.abs(f - 0.96875) < 0.003 || Math.abs(f - 0.9375) < 0.003) hit.push([i, -1, 1 - f]); }
  if (hit.length === 1) { const n = [0, 0, 0]; n[hit[0][0]] = hit[0][1]; return [n, hit[0][2]]; }
  const flat = [[0, 0, 1], [-1, 0, 0], [0, 0, -1], [1, 0, 0]], f = e.facing ?? e.Direction ?? e.Facing; return flat[f] ? [flat[f], 0.03125] : null;
}
function hangingPics(list) {
  const out = [];
  for (const e of list) {
    if (!HANGING.test(e.id || '') || !e.Pos || e.Pos.length < 3) continue; const a = hangNormal(e); if (!a) continue; const [n, gap] = a, wall = [0, 1, 2].map((i) => e.Pos[i] - n[i] * gap), at = (d) => ({ x: wall[0] + n[0] * d, y: wall[1] + n[1] * d, z: wall[2] + n[2] * d, n, up: upFor(n) });
    if (/painting/i.test(e.id)) {
      let v = e.variant ?? e.Motive ?? 'kebab', size = null; if (typeof v === 'object') { size = [v.width, v.height]; v = v.asset_id; } if (!v) continue; v = snake(String(v)).replace(/^minecraft:/, ''); out.push({ ...at(0.0625), w: size ? size[0] : 0, h: size ? size[1] : 0, src: 'p:' + v, label: 'Painting: ' + v }); continue;
    }
    const it = e.Item; if (!it || !(it.id === 358 || /^(minecraft:)?filled_map$/.test(it.id))) continue; const c = it.components, id = c && c['minecraft:map_id'] !== undefined ? c['minecraft:map_id'] : it.tag && it.tag.map !== undefined ? it.tag.map : it.Damage; if (id === undefined) continue;
    const p = at(e.Invisible ? 0.012 : 0.07); p.up = turn(p, (e.ItemRotation || 0) & 3); out.push({ ...p, w: 1, h: 1, src: 'm:' + id, label: 'Map ' + id, back: !e.Invisible });
  }
  return out;
}
const rightOf = (p) => { const [a, b, c] = p.n, [d, e, f] = p.up; return [b * -f + c * e, c * -d + a * f, a * -e + b * d]; }; // -n x up
/** Picture's up vector after k clockwise quarter turns. */
function turn(p, k) { let u = p.up; for (; k > 0; k--) u = rightOf({ n: p.n, up: u }); return u; }

/** Joins framed maps that hang side by side into one entry: [[pic, ...], ...]. */
function mapGroups(pics) {
  const at = new Map(), key = (p, da = 0, db = 0) => { const i = p.n[0] ? 0 : p.n[1] ? 1 : 2, v = [p.x, p.y, p.z], [a, b] = [0, 1, 2].filter((k) => k !== i); return [i, p.n[i], Math.floor(v[i] - p.n[i] * 0.01), Math.floor(v[a]) + da, Math.floor(v[b]) + db].join(); }, out = [];
  for (const p of pics) at.set(key(p), p); const seen = new Set();
  for (const p of at.values()) { if (seen.has(p)) continue; const g = [p]; seen.add(p); for (let i = 0; i < g.length; i++) for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const q = at.get(key(g[i], a, b)); if (q && !seen.has(q)) { seen.add(q); g.push(q); } } out.push(g); } return out;
}
/** Everything else in a chunk is skipped when only its pictures are wanted. */
const SKIP_SCAN = new Set(['Sections', 'sections', 'TileEntities', 'block_entities', 'Heightmaps', 'HeightMap', 'Structures', 'structures', 'Biomes', 'TileTicks', 'LiquidTicks', 'block_ticks', 'fluid_ticks', 'PostProcessing', 'ToBeTicked', 'LiquidsToBeTicked', 'Lights', 'CarvingMasks', 'carving_mask', 'UpgradeData', 'blending_data', 'Brain', 'Attributes', 'attributes', 'Offers', 'Gossips', 'Passengers', 'Pokemon']);
/** Pictures hanging in part of a region file, or in a list of Alpha chunk files. */
async function scanPictures(m) {
  const pics = []; let bad = 0; const look = (u) => { if (!u || !u.length) return; const r = NBT.parse(u, SKIP_SCAN), l = (r.Level || r).Entities; if (Array.isArray(l) && l.length) pics.push(...hangingPics(l)); };
  if (m.alpha) { for (const r of m.alpha) try { look(await autoInflate(await readEntry(r.e))); } catch (e) { bad++; } return { pics, bad }; }
  const r = new DimReader({ kind: 'region', regions: [m.r], mcc: m.mcc }); for (let k = m.from; k < m.to; k++) try { look(await r.raw(m.r.x * 32 + (k & 31), m.r.z * 32 + (k >> 5))); } catch (e) { bad++; } return { pics, bad };
}

// ---- a read-only SQLite table reader: just enough to list the rows of one table ----
async function* sqliteRows(entry, table) {
  const head = await readRange(entry, 0, 100); if (TD.decode(head.subarray(0, 15)) !== 'SQLite format 3') throw new Error('Not a SQLite database'); let ps = (head[16] << 8) | head[17]; if (ps === 1) ps = 65536; const use = ps - head[20], cache = new Map(), BLK = 32;
  const page = async (n) => { const b = Math.floor((n - 1) / BLK); let p = cache.get(b); if (!p) { if (cache.size > 24) cache.delete(cache.keys().next().value); cache.set(b, (p = readRange(entry, b * BLK * ps, BLK * ps))); } const u = await p, o = ((n - 1) % BLK) * ps; return u.subarray(o, o + ps); };
  const vint = (u, p) => { let v = 0; for (let i = 0; i < 9; i++) { const b = u[p++]; if (i === 8) { v = v * 256 + b; break; } v = v * 128 + (b & 127); if (b < 128) break; } return [v, p]; }, u32 = (u, p) => ((u[p] << 24) | (u[p + 1] << 16) | (u[p + 2] << 8) | u[p + 3]) >>> 0;
  const record = (u) => { let [hl, p] = vint(u, 0), q = hl; const out = []; while (p < hl) { let t; [t, p] = vint(u, p); const n = t >= 12 ? (t - 12) >> 1 : [0, 1, 2, 3, 4, 6, 8, 8, 0, 0][t]; if (t >= 12) out.push(t & 1 ? TD.decode(u.subarray(q, q + n)) : u.subarray(q, q + n)); else if (t === 0) out.push(null); else if (t === 8 || t === 9) out.push(t - 8); else if (t === 7) out.push(new DataView(u.buffer, u.byteOffset + q, 8).getFloat64(0)); else { let v = u[q] & 128 ? -1 : 0; for (let i = 0; i < n; i++) v = v * 256 + u[q + i]; out.push(v); } q += n; } return out; };
  async function* walk(n, depth) {
    if (depth > 20) return; const u = await page(n), o = n === 1 ? 100 : 0, type = u[o], cells = (u[o + 3] << 8) | u[o + 4], ptr = (i, base) => (u[base + i * 2] << 8) | u[base + i * 2 + 1];
    if (type === 5) { for (let i = 0; i < cells; i++) yield* walk(u32(u, ptr(i, o + 12)), depth + 1); yield* walk(u32(u, o + 8), depth + 1); return; }
    if (type !== 13) return;
    for (let i = 0; i < cells; i++) {
      let [size, p] = vint(u, ptr(i, o + 8)), row; [row, p] = vint(u, p); const max = use - 35, min = Math.floor(((use - 12) * 32) / 255) - 23; let local = size; if (size > max) { const k = min + ((size - min) % (use - 4)); local = k <= max ? k : min; }
      let data = u.subarray(p, p + local); if (local < size) { const all = new Uint8Array(size); all.set(data); let at = local, next = u32(u, p + local); while (next && at < size) { const v = await page(next), n2 = Math.min(use - 4, size - at); all.set(v.subarray(4, 4 + n2), at); at += n2; next = u32(v, 0); } data = all; } yield [row, record(data)];
    }
  }
  let root = 0; for await (const [, r] of walk(1, 0)) if (r[0] === 'table' && r[1] === table) root = r[3]; if (!root) throw new Error(`No ${table} table in this database`); yield* walk(root, 0);
}

/** Andavin's Images plugin: pictures live only in plugins/Images/images.db, as Java objects holding 128x128 map tiles. */
async function readImagesPlugin(entry) {
  const DIR = { DOWN: [0, -1, 0], UP: [0, 1, 0], NORTH: [0, 0, -1], SOUTH: [0, 0, 1], WEST: [-1, 0, 0], EAST: [1, 0, 0] }, pics = [], tiles = new Map(); let images = 0, bad = 0;
  for await (const [row, r] of sqliteRows(entry, 'custom_images')) {
    try {
      const o = readJavaObject(r.find((v) => v instanceof Uint8Array)), m = o.sections.$data.slice(1); images++;
      for (let i = 0; i + 1 < m.length; i += 2) {
        const s = m[i + 1], [world, pos] = s.$data, dv = new DataView(pos.buffer, pos.byteOffset, pos.length), n = DIR[s.direction.value]; if (!n || s.pixels.length !== 16384) { bad++; continue; } const b = [0, 4, 8].map((k) => dv.getInt32(k)), c = b.map((v, k) => v + 0.5 - n[k] * 0.43);
        const p = { x: c[0], y: c[1], z: c[2], n, up: upFor(n) }, src = `i:${row}:${m[i].value}`; p.up = turn(p, s.rotation & 3); tiles.set(src, s.pixels); pics.push({ ...p, w: 1, h: 1, src, world, label: o.imageName, block: b });
      }
      const own = pics.filter((p) => p.src.startsWith(`i:${row}:`)); if (own.length) { const span = (v) => { const a = own.map((p) => p.block[0] * v[0] + p.block[1] * v[1] + p.block[2] * v[2]); return Math.max(...a) - Math.min(...a) + 1; }, f = { n: own[0].n, up: upFor(own[0].n) }, full = [span(rightOf(f)), span(f.up)]; for (const p of own) p.full = full; }
    } catch (e) { bad++; console.warn('image', row, e.message); }
  }
  return { pics, tiles, images, bad };
}

// ---- waypoints: { name, pos, dim, color, death } ----
const DYE16 = ['#000000', '#0000aa', '#00aa00', '#00aaaa', '#aa0000', '#aa00aa', '#ffaa00', '#aaaaaa', '#555555', '#5555ff', '#55ff55', '#55ffff', '#ff5555', '#ff55ff', '#ffff55', '#ffffff'];
const rgbHex = (v) => '#' + (v & 0xffffff).toString(16).padStart(6, '0');
const wpDim = (d) => ({ 0: 'minecraft:overworld', '-1': 'minecraft:the_nether', 1: 'minecraft:the_end', overworld: 'minecraft:overworld', the_nether: 'minecraft:the_nether', the_end: 'minecraft:the_end' }[d] || String(d).replace('$', ':').replace(/%/g, '/'));
function journeyNBT(r) { return Object.values(r.waypoints || {}).filter((w) => w.pos).map((w) => ({ name: w.name || 'Waypoint', pos: [w.pos.x, w.pos.y, w.pos.z], dim: wpDim(w.pos.dimension), color: rgbHex(w.color ?? 0xffffff), death: /death/.test(w.groupId || '') })); }
function journeyJSON(w) { if (w.x === undefined || w.z === undefined) return []; const nether = (w.dimensions || []).length === 1 && wpDim(w.dimensions[0]) === 'minecraft:the_nether', k = nether ? 8 : 1; return [{ name: w.name || 'Waypoint', pos: [Math.floor(w.x / k), w.y, Math.floor(w.z / k)], dim: nether ? 'minecraft:the_nether' : wpDim((w.dimensions || [0]).includes(0) ? 0 : w.dimensions[0]), color: rgbHex(((w.r ?? 255) << 16) | ((w.g ?? 255) << 8) | (w.b ?? 255)), death: /death/i.test(w.type || '') }]; } // this older format keeps Nether waypoints at Overworld scale
function xaeroText(t, dim) { const out = []; for (const l of t.split(/\r?\n/)) { const p = l.split(':'); if (p[0] !== 'waypoint' || p.length < 8) continue; const x = parseInt(p[3], 10), y = parseInt(p[4], 10), z = parseInt(p[5], 10); if (isNaN(x) || isNaN(z)) continue; out.push({ name: p[1].replace(/§§/g, ':').replace(/^gui\.xaero_deathpoint(_old)?$/, 'Death') || 'Waypoint', pos: [x, isNaN(y) ? null : y, z], dim, color: DYE16[+p[6]] || '#ffffff', death: /deathpoint/.test(p[1]) || p[8] === '1' }); } return out; }
/** Finds waypoint files among entries. With `name`, only those belonging to that world folder; without, everything (files the user picked). */
async function readWaypoints(entries, name, here) {
  const out = [], plain = (s) => s.replace(/%us%/g, '_').replace(/%fs%/g, '/').replace(/%bs%/g, '\\').toLowerCase(), mine = (s) => !name || plain(s) === name.toLowerCase(); let files = 0;
  for (const e of entries) {
    const p = e.path; let m, got = null; if (/(^|\/)backup\//.test(p) || e.size > 8e6) continue;
    try {
      if ((m = /(?:^|\/)journeymap\/data\/[sm]p\/([^/]+)\/waypoints\/([^/]+)$/.exec(p)) ? mine(m[1]) : !name && /(^|\/)WaypointData\.dat$/.test(p)) { const f = p.split('/').pop(); if (/\.dat$/.test(f)) got = journeyNBT(NBT.parse(await autoInflate(await readEntry(e)))); else if (/\.json$/.test(f)) got = journeyJSON(JSON.parse(TD.decode(await readEntry(e)))); }
      else if ((m = /(?:^|\/)(?:XaeroWaypoints|xaero\/minimap)\/([^/]+)\/(?:dim%([^/]+)\/)?[^/]+\.txt$/.exec(p)) && mine(m[1])) got = xaeroText(TD.decode(await readEntry(e)), wpDim(m[2] ?? 0));
      else if (!name && !m && /\.json$/i.test(p)) got = journeyJSON(JSON.parse(TD.decode(await readEntry(e)))); else if (!name && !m && /\.txt$/i.test(p)) { const d = /dim%([^/]+)\//.exec(p); got = xaeroText(TD.decode(await readEntry(e)), d ? wpDim(d[1]) : here); }
    } catch (err) { console.warn('waypoints', p, err.message); }
    if (got && got.length) { files++; out.push(...got); }
  }
  const seen = new Set(); return { list: out.filter((w) => { const k = [w.name, w.pos, w.dim].join('|'); return !seen.has(k) && seen.add(k); }), files };
}

/** The nested "key: value" part of YAML, which is all the server plugins below write. Lists are skipped. */
function yamlMap(t) {
  const root = Object.create(null), st = [[-1, root]];
  for (const l of t.split(/\r?\n/)) { const m = /^( *)(?:'([^']*)'|"([^"]*)"|([^\s#:'"-][^:]*|-[^\s:][^:]*)):(?: +(.*))?$/.exec(l); if (!m) continue; const k = m[2] ?? m[3] ?? m[4], v = (m[5] || '').trim(); while (st[st.length - 1][0] >= m[1].length) st.pop(); const o = st[st.length - 1][1]; if (v) o[k] = v.replace(/^(['"])(.*)\1$/, '$2'); else st.push([m[1].length, (o[k] = Object.create(null))]); }
  return root;
}
/** Homes and warps kept by the server plugins GWarp and Essentials: { name, owner, world, pos }. */
async function readHomes(entries) {
  const out = [], spot = (o) => { const pos = [o.x, o.y, o.z].map((v) => Math.floor(parseFloat(v))); return pos.some(isNaN) ? null : { world: o['world-name'] || o.world, pos }; }, add = (name, owner, o) => { const s = o && typeof o === 'object' && spot(o); if (s && !out.some((q) => q.name === name && q.owner === owner && q.world === s.world && Math.hypot(...q.pos.map((v, i) => v - s.pos[i])) < 2)) out.push({ name, owner, ...s }); };
  for (const e of entries) {
    const f = e.path.split('/').pop(), id = uuidOf(null, f.replace(/\.yml$/, '')), warp = /(^|\/)Essentials\/warps\/[^/]+\.yml$/.test(e.path); if (e.size > 4e6 || !(/^Homes\.data$/.test(f) || warp || (id && /\.yml$/.test(f)))) continue;
    try { const y = yamlMap(TD.decode(await readEntry(e))); if (warp) add(y.name || f.slice(0, -4), null, y); else if (id) for (const n in y.homes || {}) add(n, id, y.homes[n]); else for (const n in y.Homes || {}) for (const u in y.Homes[n]) add(n, uuidOf(null, u), y.Homes[n][u].loc); } catch (err) { console.warn('homes', e.path, err.message); }
  }
  return out;
}

// ---- statistics ----
const STAT_OLD = { mineBlock: 'mined', useItem: 'used', craftItem: 'crafted', breakItem: 'broken', pickup: 'picked_up', drop: 'dropped', killEntity: 'killed', entityKilledBy: 'killed_by' };
/** Any version's stats file -> { custom, mined, used, crafted, broken, picked_up, dropped, killed, killed_by }, names without "minecraft:". */
function parseStats(j) {
  const o = { custom: {}, mined: {}, used: {}, crafted: {}, broken: {}, picked_up: {}, dropped: {}, killed: {}, killed_by: {} }, cut = (s) => s.replace(/^minecraft[:.]/, '');
  if (j.stats) { for (const c in j.stats) { const k = cut(c), t = (o[k] ||= {}); for (const n in j.stats[c]) t[cut(n)] = j.stats[c][n]; } }
  else for (const k in j) { const v = typeof j[k] === 'object' && j[k] ? j[k].value : j[k], m = /^stat\.([A-Za-z]+)(?:\.(.+))?$/.exec(k); if (typeof v !== 'number') continue; if (!m) { if (/^achievement\./.test(k) && v) (o.achievements ||= {})[snake(k.slice(12))] = v; continue; } if (m[2] && STAT_OLD[m[1]]) o[STAT_OLD[m[1]]][snake(cut(m[2]))] = v; else o.custom[snake(m[1])] = v; }
  const c = o.custom; if (c.play_time === undefined && c.play_one_minute !== undefined) c.play_time = c.play_one_minute; delete c.play_one_minute; return o; // both names count ticks
}
