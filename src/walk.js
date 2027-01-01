// ---------- walking: what is solid, and how a player moves through it ----------
const NO_BODY = /^(.*_sapling|.*_button|.*torch|.*_sign|.*_banner|.*pressure_plate|.*(_|^)rail|.*_tulip|.*_coral|.*_coral_fan|.*_coral_wall_fan|.*mushroom|.*_fungus|.*_roots|.*_sprouts|.*_vines|.*_vines_plant|.*_propagule|fire|soul_fire|redstone_wire|tripwire|tripwire_hook|lever|cobweb|vine|glow_lichen|sculk_vein|resin_clump|nether_portal|end_portal|end_gateway|water|lava|bubble_column|kelp|kelp_plant|seagrass|tall_seagrass|short_grass|tall_grass|fern|large_fern|dead_bush|bush|firefly_bush|short_dry_grass|tall_dry_grass|leaf_litter|pink_petals|wildflowers|dandelion|golden_dandelion|poppy|blue_orchid|allium|azure_bluet|oxeye_daisy|cornflower|lily_of_the_valley|wither_rose|torchflower|torchflower_crop|pitcher_crop|pitcher_plant|sunflower|lilac|rose_bush|peony|wheat|carrots|potatoes|beetroots|nether_wart|sweet_berry_bush|.*_stem_crop|melon_stem|pumpkin_stem|attached_melon_stem|attached_pumpkin_stem|sugar_cane|bamboo_sapling|spore_blossom|hanging_roots|cave_vines|powder_snow|structure_void|light|frogspawn|eyeblossom|open_eyeblossom|closed_eyeblossom|cactus_flower|scaffolding)$/;
const CLIMB = /^(ladder|vine|.*_vines|.*_vines_plant|cave_vines|scaffolding)$/, FULL_BOX = [[0, 0, 0, 1, 1, 1]];
const SIDES = { north: [0, 0, 0, 1, 1, 0.5], south: [0, 0, 0.5, 1, 1, 1], west: [0, 0, 0, 0.5, 1, 1], east: [0.5, 0, 0, 1, 1, 1] };
/** What stops a player in a block: boxes inside the block, 0 to 1, or up to 1.5 high for fences. */
function bodyOf(id, legacy) {
  const n = stateName[id], p = (k) => propOf(id, k), flat = (h) => [[0, 0, 0, 1, h, 1]], thin = (side, t = 0.1875) => [{ north: [0, 0, 1 - t, 1, 1, 1], south: [0, 0, 0, 1, 1, t], west: [1 - t, 0, 0, 1, 1, 1], east: [0, 0, 0, t, 1, 1] }[side] || [0, 0, 0, 1, 1, 1]]; // the side it faces away from
  if (!id || NO_BODY.test(n)) return []; if (/_slab$/.test(n)) return p('type') === 'double' ? FULL_BOX : p('type') === 'top' ? [[0, 0.5, 0, 1, 1, 1]] : flat(0.5);
  if (/_stairs$/.test(n)) {
    const top = p('half') === 'top', f = p('facing') || 'north', s = legacy ? 'straight' : p('shape') || 'straight', half = (b) => [b[0], top ? 0 : 0.5, b[2], b[3], top ? 0.5 : 1, b[5]], side = s.endsWith('left') ? CCW[f] : CW[f], a = SIDES[f], b = SIDES[side], both = [Math.max(a[0], b[0]), 0, Math.max(a[2], b[2]), Math.min(a[3], b[3]), 1, Math.min(a[5], b[5])];
    return [top ? [0, 0.5, 0, 1, 1, 1] : [0, 0, 0, 1, 0.5, 1], ...(s === 'straight' || !s ? [half(a)] : s.startsWith('outer') ? [half(both)] : [half(a), half(b)])];
  }
  if (/_fence$|_wall$|_pane$|_bars$/.test(n)) { const fence = /_fence$/.test(n), wall = /_wall$/.test(n), h = fence || wall ? 1.5 : 1, t = fence ? 0.375 : wall ? 0.25 : 0.4375; if (legacy) return [[0.25, 0, 0.25, 0.75, h, 0.75]]; const on = (d) => !/^(false|none|undefined)$/.test(String(p(d))), o = [[t, 0, t, 1 - t, h, 1 - t]]; if (on('north')) o.push([t, 0, 0, 1 - t, h, t]); if (on('south')) o.push([t, 0, 1 - t, 1 - t, h, 1]); if (on('west')) o.push([0, 0, t, t, h, 1 - t]); if (on('east')) o.push([1 - t, 0, t, 1, h, 1 - t]); return o; }
  if (/_fence_gate$/.test(n)) return p('open') === 'true' ? [] : /^(north|south)$/.test(p('facing')) ? [[0, 0, 0.375, 1, 1.5, 0.625]] : [[0.375, 0, 0, 0.625, 1.5, 1]];
  if (/_door$/.test(n)) return []; // the viewer cannot open doors, so they let you through
  if (/_trapdoor$/.test(n)) return p('open') === 'true' ? thin(p('facing')) : p('half') === 'top' ? [[0, 0.8125, 0, 1, 1, 1]] : flat(0.1875);
  if (n === 'ladder') return thin(p('facing')); if (/_carpet$/.test(n)) return flat(0.0625); if (n === 'snow') { const h = ((+p('layers') || 1) - 1) / 8; return h ? flat(h) : []; } if (/^(farmland|dirt_path)$/.test(n)) return flat(0.9375); if (/^(soul_sand|mud)$/.test(n)) return flat(0.875); if (/_bed$/.test(n)) return flat(0.5625); if (/chest$/.test(n)) return [[0.0625, 0, 0.0625, 0.9375, 0.875, 0.9375]]; if (n === 'lily_pad') return flat(0.09);
  if (/^(repeater|comparator)$/.test(n)) return flat(0.125); if (n === 'daylight_detector') return flat(0.375); if (n === 'enchanting_table') return flat(0.75); if (n === 'stonecutter') return flat(0.5625); if (n === 'cactus') return [[0.0625, 0, 0.0625, 0.9375, 0.9375, 0.9375]]; if (/_leaves$|glass$|^(ice|barrier|slime_block|honey_block|spawner|mangrove_roots)$/.test(n)) return FULL_BOX;
  const f = stateInfo(id); if (f.inv) return []; if (f.occ === 63) return FULL_BOX; const b = [1, 1, 1, 0, 0, 0]; for (const q of f.alts[0]) for (let i = 0; i < 12; i++) { const v = Math.max(0, Math.min(1, q.p[i] / 16)), a = i % 3; if (v < b[a]) b[a] = v; if (v > b[a + 3]) b[a + 3] = v; } // everything else: the room its model takes up
  const [w, h, l] = [0, 1, 2].map((i) => b[i + 3] - b[i]); return !(w > 0) || !(l > 0) || h < 0.02 || Math.min(w, l) < 0.05 ? [] : [b];
}
/** Solid parts of a chunk, in a worker: a number per block that points into a table of { b: boxes, k: kind }. Kinds: 1 water, 2 lava, 3 climb, 4 slows down. */
function chunkBodies(c) {
  const H = c.maxY - c.minY, ids = new Uint16Array(256 * H), table = [{ b: [], k: 0 }], at = new Map([[0, 0]]);
  for (let s = 0; s < c.secs.length; s++) { const b = c.secs[s] && c.secs[s].b; if (!b) continue; for (let i = 0; i < 4096; i++) { const id = b[i]; if (!id) continue; let t = at.get(id); if (t === undefined) { const n = stateName[id], f = stateInfo(id), e = { b: bodyOf(id, c.legacy), k: f.fluid === 1 || /^(bubble_column|kelp|kelp_plant|seagrass|tall_seagrass)$/.test(n) || propOf(id, 'waterlogged') === 'true' ? 1 : f.fluid === 2 ? 2 : CLIMB.test(n) ? 3 : /^(cobweb|sweet_berry_bush|powder_snow)$/.test(n) ? 4 : 0 }; t = e.b.length || e.k ? table.push(e) - 1 : 0; at.set(id, t); } ids[s * 4096 + i] = t; } }
  return { minY: c.minY, H, ids, table };
}

/** A player 0.6 wide and 1.8 high, at the speeds of the game. look(x, y, z) gives what is in a block: { b, k }, or null while that is not known yet. */
class Walker {
  constructor(look, [x, y, z]) { this.look = look; this.x = x; this.y = y; this.z = z; this.v = [0, 0, 0]; this.ground = false; this.sag = 0; this.waiting = false; }
  box(x = this.x, y = this.y, z = this.z) { return [x - 0.3, y, z - 0.3, x + 0.3, y + 1.8, z + 0.3]; }
  /** Boxes that touch this space, or null when a part of the world there is still loading. */
  around(b) {
    const o = []; for (let y = Math.floor(b[1]) - 1; y <= Math.floor(b[4]); y++) for (let z = Math.floor(b[2]); z <= Math.floor(b[5]); z++) for (let x = Math.floor(b[0]); x <= Math.floor(b[3]); x++) { const c = this.look(x, y, z); if (!c) return null; for (const q of c.b) o.push([x + q[0], y + q[1], z + q[2], x + q[3], y + q[4], z + q[5]]); } return o;
  }
  /** Moves as far as nothing is in the way. Returns how far that was along each axis. */
  slide(b, d, near) {
    const e = 1e-7, clip = (a, v) => { const [p, q] = [0, 1, 2].filter((i) => i !== a); for (const s of near) { if (b[p + 3] <= s[p] + e || b[p] >= s[p + 3] - e || b[q + 3] <= s[q] + e || b[q] >= s[q + 3] - e) continue; if (v > 0 && b[a + 3] <= s[a] + e) v = Math.min(v, s[a] - b[a + 3]); else if (v < 0 && b[a] >= s[a + 3] - e) v = Math.max(v, s[a + 3] - b[a]); } if (Math.abs(v) < e) v = 0; b[a] += v; b[a + 3] += v; return v; };
    const y = clip(1, d[1]), [x, z] = Math.abs(d[0]) >= Math.abs(d[2]) ? [clip(0, d[0]), clip(2, d[2])] : ((z0) => [clip(0, d[0]), z0])(clip(2, d[2])); return [x, y, z];
  }
  /** want: { f, r: -1 to 1, jump, fast, yaw } */
  step(time, want) { this.waiting = false; for (let left = Math.min(time, 0.25); left > 1e-6;) { const dt = Math.min(left, 1 / 60); left -= dt; if (!this.tick(dt, want)) { this.waiting = true; return; } } }
  tick(dt, { f, r, jump, fast, yaw }) {
    const at = (h) => this.look(Math.floor(this.x), Math.floor(this.y + h), Math.floor(this.z)), feet = at(0.1), body = at(0.9); if (!feet || !body) return false; const wet = [feet.k, body.k].includes(1) ? 1 : [feet.k, body.k].includes(2) ? 2 : 0, climb = feet.k === 3 || body.k === 3, slow = feet.k === 4 || body.k === 4;
    const len = Math.hypot(f, r) || 1, speed = (fast ? 5.612 : 4.317) * (wet ? 0.5 : slow ? 0.25 : 1), s = Math.sin(yaw), c = Math.cos(yaw), to = [((-s * f - c * r) / len) * speed, ((c * f - s * r) / len) * speed], k = 1 - Math.exp(-dt * (this.ground ? 16 : wet ? 6 : 4)), v = this.v; v[0] += (to[0] - v[0]) * k; v[2] += (to[1] - v[2]) * k;
    if (wet) v[1] += ((jump ? 3.2 : -1.6) - v[1]) * (1 - Math.exp(-dt * 6)); else if (climb) v[1] = jump || (this.hit && (f || r)) ? 2.6 : Math.max(v[1] - 32 * dt, this.ground ? 0 : -2.6); else { if (jump && this.ground) v[1] = 9.56; v[1] = Math.max((v[1] - 32 * dt) * 0.98 ** (20 * dt), slow ? -2 : -70); } // 9.56 up against 32 down and a little drag gives a jump of a block and a quarter
    const d = v.map((q) => q * dt), b = this.box(), reach = [0, 1, 2].map((i) => Math.min(b[i], b[i] + d[i])).concat([3, 4, 5].map((i) => Math.max(b[i], b[i] + d[i - 3]))); reach[4] += 0.6; const near = this.around(reach); if (!near) return false;
    let m = this.slide([...b], d, near); const blocked = Math.abs(m[0] - d[0]) > 1e-6 || Math.abs(m[2] - d[2]) > 1e-6, down = d[1] < 0 && m[1] - d[1] > 1e-6;
    if (blocked && (this.ground || down)) { // up half a block without jumping, like stairs and slabs
      const q = [...b], up = this.slide(q, [0, 0.6, 0], near)[1], side = this.slide(q, [d[0], 0, d[2]], near), back = this.slide(q, [0, -up, 0], near)[1]; if (side[0] ** 2 + side[2] ** 2 > m[0] ** 2 + m[2] ** 2 + 1e-9) { const h = up + back; m = [side[0], h, side[2]]; this.sag -= Math.max(0, h); }
    }
    this.hit = Math.abs(m[0] - d[0]) > 1e-6 || Math.abs(m[2] - d[2]) > 1e-6; if (this.hit && wet && jump) v[1] = 6; // out of the water onto the shore
    if (Math.abs(m[0] - d[0]) > 1e-6) v[0] = 0; if (Math.abs(m[2] - d[2]) > 1e-6) v[2] = 0; this.ground = down; if (down || (d[1] > 0 && m[1] < d[1] - 1e-6)) v[1] = 0; this.x += m[0]; this.y += m[1]; this.z += m[2]; this.sag *= Math.exp(-dt * 14); return true;
  }
  get eye() { return this.y + 1.62 + this.sag; }
  /** The closest place to stand in this column, at or below y and otherwise above it. Null when there is none, undefined while it is loading. */
  static standing(look, x, y, z, low, high) {
    const free = (h) => { const a = look(x, h, z), b = look(x, h + 1, z); return a && b && !b.b.length && a.b.every((q) => q[4] <= 0.5) && a.k !== 2; }; if (!look(x, Math.max(low, Math.min(high, y)), z)) return undefined; const on = (h) => { const u = look(x, h - 1, z), a = look(x, h, z); return free(h) && ((u && u.b.length && u.b.some((q) => q[4] >= 0.5)) || a.b.length || a.k === 1); };
    const top = (h) => { const a = look(x, h, z), u = look(x, h - 1, z); return a.b.length ? h + Math.max(...a.b.map((q) => q[4])) : u && u.b.length ? h - 1 + Math.max(...u.b.map((q) => q[4])) : h; }; for (let h = Math.min(y, high); h > low; h--) if (on(h)) return top(h); for (let h = Math.max(y, low + 1); h <= high; h++) if (on(h)) return top(h); return null;
  }
}
