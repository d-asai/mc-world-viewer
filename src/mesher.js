// ---------- chunk meshing, map tiles, block queries ----------
const PW = 18, PA = PW * PW; // padded column: one block of neighbours on every side
const NOFF = [-PA, PA, -PW, PW, -1, 1];
const UV_AX = [[1, PW, 0, 2], [1, PW, 0, 2], [1, PA, 0, 1], [1, PA, 0, 1], [PW, PA, 2, 1], [PW, PA, 2, 1]]; // per dir: offset u, offset v, coord u, coord v
const SHADE = [0.5, 1, 0.8, 0.8, 0.6, 0.6];
let padId = new Uint16Array(0), padLt = new Uint8Array(0);
const STRIDE = 20;

class QuadBuf {
  constructor() { this.n = 0; this.alloc(1 << 18); }
  alloc(size) { const old = this.u8; this.buf = new ArrayBuffer(size); this.u8 = new Uint8Array(this.buf); this.i16 = new Int16Array(this.buf); this.f32 = new Float32Array(this.buf); this.u32 = new Uint32Array(this.buf); if (old) this.u8.set(old); }
  room() { if ((this.n + 4) * STRIDE > this.buf.byteLength) this.alloc(this.buf.byteLength * 2); }
  vert(x, y, z, u, v, layer, r, g, b, shade, sky, block, flags) {
    const o = this.n++ * STRIDE; this.i16[o >> 1] = x * 256; this.i16[(o >> 1) + 1] = z * 256; this.f32[(o >> 2) + 1] = y;
    this.u32[(o >> 2) + 2] = layer | (Math.round(u * 32) << 12) | (Math.round(v * 32) << 22);
    const a = this.u8; a[o + 12] = r; a[o + 13] = g; a[o + 14] = b; a[o + 15] = shade; a[o + 16] = sky; a[o + 17] = block; a[o + 18] = flags; a[o + 19] = 0;
  }
  take() { const r = this.buf.slice(0, this.n * STRIDE); this.n = 0; return r; }
  /** Like take(), but ordered by the way each face points, so faces turned away from the camera can be skipped as a block.
   *  Returns [buffer, 7 quad counts: west, top, north, slanted, south, bottom, east]. */
  takeSorted() {
    const Q = this.n >> 2, S = STRIDE >> 2, I = this.i16, F = this.f32, dir = new Uint8Array(Q), num = new Uint32Array(7), at = new Uint32Array(7), out = new Uint32Array(Q * STRIDE);
    for (let q = 0; q < Q; q++) {
      const a = q * 4 * S, b = a + S, c = b + S, ux = I[b * 2] - I[a * 2], uz = I[b * 2 + 1] - I[a * 2 + 1], uy = (F[b + 1] - F[a + 1]) * 256, vx = I[c * 2] - I[a * 2], vz = I[c * 2 + 1] - I[a * 2 + 1], vy = (F[c + 1] - F[a + 1]) * 256;
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, X = Math.abs(nx), Y = Math.abs(ny), Z = Math.abs(nz), e = (X + Y + Z) * 1e-4;
      const d = Y + Z <= e ? (nx < 0 ? 0 : 6) : X + Z <= e ? (ny > 0 ? 1 : 5) : X + Y <= e ? (nz < 0 ? 2 : 4) : 3; dir[q] = d; num[d]++;
    }
    for (let d = 1; d < 7; d++) at[d] = at[d - 1] + num[d - 1];
    for (let q = 0; q < Q; q++) out.set(this.u32.subarray(q * STRIDE, (q + 1) * STRIDE), at[dir[q]]++ * STRIDE); this.n = 0; return [out.buffer, num];
  }
}
const qSolid = new QuadBuf(), qTrans = new QuadBuf();

const biomeRGB = [];
function biomeColors(b) {
  const k = b < 0 ? 0 : b + 1; let c = biomeRGB[k]; if (c) return c;
  const s = (b >= 0 && BIOME_COLORS[biomeName[b]]) || BIOME_COLORS.plains; return (biomeRGB[k] = [0, hexInt(s), hexInt(s, 6), hexInt(s, 12)]);
}
const isOccl = (id) => stateInfo(id).occ === 63;

// Connections that old worlds never stored: fences, stairs corners, door halves, double chests...
const HDIR = ['north', 'south', 'west', 'east'], CW = { north: 'east', east: 'south', south: 'west', west: 'north' }, CCW = { north: 'west', west: 'south', south: 'east', east: 'north' }, OPP = { north: 'south', south: 'north', east: 'west', west: 'east' };
function legacyFix(id, i) {
  const n = stateName[id], p = stateProps[id], at = (d) => padId[i + NOFF[DIDX[d]]], nm = (d) => stateName[at(d)];
  const connect = (ok, yes = 'true', no = 'false') => { const o = {}; for (const d of HDIR) o[d] = ok(at(d), stateName[at(d)]) ? yes : no; return o; };
  if (/_fence$/.test(n)) { const w = n !== 'nether_brick_fence'; return stateId(n, connect((s, m) => (/_fence$/.test(m) && (m !== 'nether_brick_fence') === w) || /_fence_gate$/.test(m) || isOccl(s))); }
  if (/_pane$|_bars$/.test(n)) return stateId(n, connect((s, m) => /_pane$|_bars$|glass$/.test(m) || isOccl(s)));
  if (/_wall$/.test(n)) { const c = connect((s, m) => /_wall$|_fence_gate$/.test(m) || isOccl(s), 'low', 'none'), l = HDIR.map((d) => c[d] === 'low'); c.up = String(!((l[0] && l[1] && !l[2] && !l[3]) || (!l[0] && !l[1] && l[2] && l[3])) || !!at('up')); return stateId(n, c); }
  if (/_stairs$/.test(n)) {
    const f = p.facing, st = (d) => { const s = at(d); return /_stairs$/.test(stateName[s]) && stateProps[s].half === p.half ? stateProps[s].facing : null; }, perp = (g) => g && g !== f && g !== OPP[f], free = (d) => st(d) !== f; let s = 'straight';
    const a = st(f), b = st(OPP[f]);
    if (perp(a) && free(OPP[a])) s = a === CCW[f] ? 'outer_left' : 'outer_right'; else if (perp(b) && free(b)) s = b === CCW[f] ? 'inner_left' : 'inner_right';
    return stateId(n, { ...p, shape: s });
  }
  if (/_door$/.test(n)) { const o = at(p.half === 'upper' ? 'down' : 'up'); return stateName[o] === n && stateProps[o].half !== p.half ? stateId(n, { ...stateProps[o], ...p }) : id; }
  if (/^(grass_block|podzol|mycelium)$/.test(n)) return /^snow(_block)?$/.test(nm('up')) ? stateId(n, { snowy: 'true' }) : id;
  if (n === 'redstone_wire') return stateId(n, { ...p, ...connect((s, m) => /redstone|repeater|comparator|lever|_button|pressure_plate|tripwire_hook|daylight/.test(m), 'side', 'none') });
  if (n === 'large_fern' && p.half === 'upper') { const b = at('down'); return stateProps[b].half === 'lower' ? stateId(stateName[b], { half: 'upper' }) : id; }
  if (/chest$/.test(n)) return nm(CW[p.facing]) === n ? stateId(n, { ...p, type: 'left' }) : nm(CCW[p.facing]) === n ? stateId(n, { ...p, type: 'right' }) : id;
  if (n === 'chorus_plant') { const o = {}; for (const d of DIRS) o[d] = String(/^chorus/.test(nm(d)) || (d === 'down' && nm(d) === 'end_stone')); return stateId(n, o); }
  return id;
}

const cSky = new Float32Array(4), cBlk = new Float32Array(4), cAo = new Float32Array(4), AO = [0.45, 0.65, 0.82, 1];
/** Smooth light + ambient occlusion for the four corners of the face plane at cell N. Corner k: bit0 = +u, bit1 = +v. */
function faceLight(N, d) {
  const [ou, ov] = UV_AX[d], l0 = padLt[N];
  for (let k = 0; k < 4; k++) {
    const a = N + (k & 1 ? ou : -ou), b = N + (k & 2 ? ov : -ov), c = a + b - N, sa = infos[padId[a]].occ === 63, sb = infos[padId[b]].occ === 63, sc = sa && sb ? true : infos[padId[c]].occ === 63;
    let s = l0 >> 4, t = l0 & 15, n = 1;
    if (!sa) { s += padLt[a] >> 4; t += padLt[a] & 15; n++; } if (!sb) { s += padLt[b] >> 4; t += padLt[b] & 15; n++; } if (!sc) { s += padLt[c] >> 4; t += padLt[c] & 15; n++; }
    cSky[k] = (s / n) * 17; cBlk[k] = (t / n) * 17; cAo[k] = sa && sb ? AO[0] : AO[3 - (sa + sb + sc)];
  }
}

/** opts: { sliceY, caves } -> transferable buffers plus vertical bounds, or null when nothing is there. */
async function meshChunk(getChunk, dim, cx, cz, opts, reader) {
  const nb = await Promise.all([-1, 0, 1].flatMap((dz) => [-1, 0, 1].map((dx) => getChunk(cx + dx, cz + dz).catch((e) => { if (!dx && !dz) throw e; return null; })))), C = nb[4];
  if (!C) return null; const hung = reader && reader.pictures ? await reader.pictures(cx, cz, C) : [];
  let y0 = Infinity, y1 = -Infinity;
  C.secs.forEach((s, i) => { if (s && s.b) { y0 = Math.min(y0, (C.minS + i) * 16); y1 = Math.max(y1, (C.minS + i + 1) * 16); } });
  y1 = Math.min(y1, opts.sliceY); if (!(y1 > y0)) return { empty: true };
  const clip = opts.clip, print = opts.print; if (clip) { y0 = Math.max(y0, clip[1]); y1 = Math.min(y1, clip[4] + 1); if (y1 <= y0) return { empty: true }; } // clip: only the blocks inside this box
  const H = y1 - y0 + 2, size = H * PA; if (padId.length < size) { padId = new Uint16Array(size); padLt = new Uint8Array(size); }
  padId.fill(0, 0, size);
  const sliced = opts.sliceY < C.maxY, hide = !opts.caves && !dim.noSky && !sliced;
  for (let z = -1; z < 17; z++) for (let x = -1; x < 17; x++) {
    const c = nb[((z + 16) >> 4) * 3 + ((x + 16) >> 4)], bx = x & 15, bz = z & 15, base = (z + 1) * PW + x + 1, col = (bz << 4) | bx;
    const outside = clip && (cx * 16 + x < clip[0] || cx * 16 + x > clip[3] || cz * 16 + z < clip[2] || cz * 16 + z > clip[5]);
    for (let y = y0 - 1; y <= y1; y++) {
      const i = (y - y0 + 1) * PA + base;
      if (!c || y >= opts.sliceY || (clip && (outside || y < y0 || y >= y1))) { padLt[i] = dim.noSky ? 0xb0 : 0xf0; continue; }
      const s = c.sec(y >> 4), k = ((y & 15) << 8) | col;
      if (s) { if (s.b) { const v = s.b[k]; padId[i] = v; if (v && !infos[v]) stateInfo(v); } padLt[i] = s.l ? s.l[k] : 0xf0; } else padLt[i] = c.light(bx, y, bz);
    }
  }
  stateInfo(0);
  // Below this height a column is no longer open to the sky; unlit faces further down count as caves.
  const open = new Int16Array(PA);
  if (hide) for (let k = 0; k < PA; k++) { let j = H - 1; while (j > 0 && infos[padId[j * PA + k]].occ !== 63) j--; open[k] = j - 8; }
  // Biome tints, box-blurred over 5x5 columns like the game does.
  const tints = new Uint8Array(256 * 12), TC = new Array(400);
  for (let z = -2; z < 18; z++) for (let x = -2; x < 18; x++) { const c = nb[((z + 16) >> 4) * 3 + ((x + 16) >> 4)] || C; TC[(z + 2) * 20 + x + 2] = biomeColors(c.biome(x & 15, y1 - 1, z & 15)); }
  const uniform = TC.every((t) => t === TC[0]);
  for (let z = 0; z < 16; z++) for (let x = 0; x < 16; x++) for (let t = 1; t < 4; t++) {
    let r = 0, g = 0, b = 0, n = 0;
    if (uniform) { const c = TC[0][t]; r = c >> 16; g = (c >> 8) & 255; b = c & 255; n = 1; } else for (let dz = 0; dz < 5; dz++) for (let dx = 0; dx < 5; dx++) { const c = TC[(z + dz) * 20 + x + dx][t]; r += c >> 16; g += (c >> 8) & 255; b += c & 255; n++; }
    const o = (z * 16 + x) * 12 + t * 3; tints[o] = r / n; tints[o + 1] = g / n; tints[o + 2] = b / n;
  }
  const wl = PACK && PACK.tex['block/water_still'], ll = PACK && PACK.tex['block/lava_still'];
  qSolid.n = qTrans.n = 0; const want = new Set();
  for (let j = 1; j < H - 1; j++) for (let z = 0; z < 16; z++) for (let x = 0; x < 16; x++) {
    const i = j * PA + (z + 1) * PW + x + 1; let id = padId[i]; if (!id) continue;
    let f = infos[id]; if (f.inv) continue; if (f.want) want.add(f.want);
    if (f.occ === 63 && infos[padId[i - PA]].occ === 63 && infos[padId[i + PA]].occ === 63 && infos[padId[i - 1]].occ === 63 && infos[padId[i + 1]].occ === 63 && infos[padId[i - PW]].occ === 63 && infos[padId[i + PW]].occ === 63) continue;
    if (C.legacy && f.fix) { id = legacyFix(id, i); f = stateInfo(id); }
    const wy = j - 1, tOff = (z * 16 + x) * 12, seed = Math.imul(cx * 16 + x, 3129871) ^ Math.imul(cz * 16 + z, 116129781) ^ (wy + y0), hsh = (Math.imul(seed, Math.imul(seed, 42317861) + 11) >>> 16) & 0xffff;
    const quads = f.alts.length > 1 ? f.alts[hsh % f.alts.length] : f.alts[0], ox = f.sway ? ((hsh & 15) / 15 - 0.5) * 0.4 : 0, oz = f.sway ? (((hsh >> 4) & 15) / 15 - 0.5) * 0.4 : 0;
    let lit = -1; if (print && !bulky(f)) continue; let sides = 0;
    for (let q = 0; q < quads.length; q++) {
      const Q = quads[q], d = Q.dir, N = i + NOFF[d]; let smooth = false;
      if (print) { if (f.bulk === 2) { if (Q.cull < 0 || sides & (1 << d)) continue; sides |= 1 << d; if (bulky(infos[padId[N]]) === 2) continue; } }
      else if (Q.cull >= 0) {
        const nid = padId[N], nf = infos[nid];
        if (nf.occ & (1 << (d ^ 1))) continue;
        if (f.same && nf.same === f.same && (f.same === 2 ? !(d & 1) || !nid : stateName[nid] === stateName[id])) continue;
        if (hide && !(padLt[N] >> 4) && j < open[N % PA]) continue;
        smooth = true; if (lit !== d) { faceLight(N, d); lit = d; }
      } else if (hide && !(padLt[i] >> 4) && !(padLt[N] >> 4) && !(padLt[i + PA] >> 4) && j < open[i % PA]) continue;
      let r = Q.rgb >> 16, g = (Q.rgb >> 8) & 255, b = Q.rgb & 255;
      if (Q.tint) { const o = tOff + Q.tint * 3; r = (r * tints[o]) / 255; g = (g * tints[o + 1]) / 255; b = (b * tints[o + 2]) / 255; }
      const sh = Q.shade ? SHADE[d] : 1, B = Q.trans ? qTrans : qSolid, fl = (Q.gain ? 1 : 0); B.room();
      let fs = 0, fb = 0; if (!smooth) { const a = padLt[i], c = padLt[N], e = padLt[i + PA]; fs = Math.max(a >> 4, infos[padId[N]].occ === 63 ? 0 : c >> 4, f.occ ? e >> 4 : 0) * 17; fb = Math.max(a & 15, infos[padId[N]].occ === 63 ? 0 : c & 15) * 17; }
      const cu = UV_AX[d][2], cv = UV_AX[d][3]; let flip = false;
      if (smooth) { const k = ((cu ? Q.p[2] : Q.p[0]) > 8 ? 1 : 0) | ((cv === 1 ? Q.p[1] : Q.p[2]) > 8 ? 2 : 0), e = cAo[k] + cAo[3 - k]; flip = e < cAo[0] + cAo[1] + cAo[2] + cAo[3] - e; } // split along the brighter diagonal
      for (let m = 0; m < 4; m++) {
        const v = flip ? (m + 1) & 3 : m, px = Q.p[v * 3], py = Q.p[v * 3 + 1], pz = Q.p[v * 3 + 2]; let s = fs, t = fb, a = sh;
        if (smooth) {
          const u = Math.max(0, Math.min(1, (cu ? pz : px) / 16)), w = Math.max(0, Math.min(1, (cv === 1 ? py : pz) / 16)), w0 = (1 - u) * (1 - w), w1 = u * (1 - w), w2 = (1 - u) * w, w3 = u * w;
          s = cSky[0] * w0 + cSky[1] * w1 + cSky[2] * w2 + cSky[3] * w3; t = cBlk[0] * w0 + cBlk[1] * w1 + cBlk[2] * w2 + cBlk[3] * w3; a *= cAo[0] * w0 + cAo[1] * w1 + cAo[2] * w2 + cAo[3] * w3;
        }
        B.vert(x + px / 16 + ox, wy + py / 16, z + pz / 16 + oz, Math.max(0, Math.min(16, Q.uv[v * 2])), Math.max(0, Math.min(16, Q.uv[v * 2 + 1])), Q.layer, r, g, b, a * 255, s, t, fl);
      }
    }
    if (f.fluid && !print) fluidQuads(i, x, wy, z, f, tints, tOff, hide && j < open[i % PA], wl, ll);
  }
  const signs = [];
  for (const t of C.be) {
    if (t.y < y0 || t.y >= y1) continue; const i = (t.y - y0 + 1) * PA + ((t.z & 15) + 1) * PW + (t.x & 15) + 1, id = padId[i]; if (!id || !/_sign$/.test(stateName[id])) continue; if (hide && !(padLt[i] >> 4) && t.y - y0 + 1 < open[i % PA]) continue;
    for (const s of signFaces(id, t)) { s.sky = padLt[i] >> 4; s.blk = padLt[i] & 15; signs.push(s); }
  }
  const pics = [];
  for (const p of hung) {
    const f = [p.x + p.n[0] * 0.05, p.y + p.n[1] * 0.05, p.z + p.n[2] * 0.05].map(Math.floor); if (f[1] < y0 || f[1] >= y1) { if (f[1] < opts.sliceY) pics.push({ ...p, sky: dim.noSky ? 11 : 15, blk: 0 }); continue; }
    const i = (f[1] - y0 + 1) * PA + ((f[2] & 15) + 1) * PW + (f[0] & 15) + 1; if (hide && !(padLt[i] >> 4) && f[1] - y0 + 1 < open[i % PA]) continue; pics.push({ ...p, sky: padLt[i] >> 4, blk: padLt[i] & 15 });
  }
  const verts = qSolid.n, tverts = qTrans.n, [solid, groups] = qSolid.takeSorted();
  return { solid, groups, trans: qTrans.take(), verts, tverts, y0, y1, signs, pics, want: want.size ? [...want] : null };
}

/** For 3D printing: 2 a full cube, 1 another solid shape, 0 something with no thickness, such as grass. */
function bulky(f) {
  if (f.bulk !== undefined) return f.bulk; const a = [0, 0, 0, 0, 0, 0]; let v = 0; for (const q of f.alts[0]) { if (q.cull >= 0) a[q.cull] = Math.max(a[q.cull], q.area); const p = q.p, c = [p[4] * p[8] - p[5] * p[7], p[5] * p[6] - p[3] * p[8], p[3] * p[7] - p[4] * p[6]], e = [p[7] * p[11] - p[8] * p[10], p[8] * p[9] - p[6] * p[11], p[6] * p[10] - p[7] * p[9]]; v += (p[0] * (c[0] + e[0]) + p[1] * (c[1] + e[1]) + p[2] * (c[2] + e[2])) / 6; }
  return (f.bulk = f.inv ? 0 : a.every((x) => x >= 255.9) ? 2 : v > 8 ? 1 : 0);
}
function fluidHeight(i, k) { const f = infos[padId[i]]; if (f.fluid !== k) return f.occ === 63 || (f.occ & 15) ? -1 : 0; if (infos[padId[i + PA]].fluid === k) return 1; return f.lvl >= 8 || !f.lvl ? 8 / 9 : (8 - f.lvl) / 9; }
function fluidQuads(i, x, y, z, f, tints, tOff, deep, wl, ll) {
  const k = f.fluid, water = k === 1, up = infos[padId[i + PA]], B = water ? qTrans : qSolid, own = fluidHeight(i, k);
  const corner = (dx, dz) => { if (own === 1) return 1; let s = 0, n = 0; for (const o of [i, i + dx, i + dz * PW, i + dx + dz * PW]) { const h = fluidHeight(o, k); if (h === 1) return 1; if (h < 0) continue; const w = h >= 0.8 ? 10 : 1; s += h * w; n += w; } return n ? s / n : own; };
  const h00 = corner(-1, -1), h10 = corner(1, -1), h01 = corner(-1, 1), h11 = corner(1, 1), pk = water ? wl : ll, layer = pk ? pk[0] : PAT[water ? 'water' : 'lava'], fl = (pk ? 0 : 1) | (water ? 2 : 4);
  const o = tOff + 9, r = water ? tints[o] : pk ? 255 : 0xe0, g = water ? tints[o + 1] : pk ? 255 : 0x6a, b = water ? tints[o + 2] : pk ? 255 : 0x18;
  const quad = (d, V) => {
    const N = i + NOFF[d], nf = infos[padId[N]]; if (nf.fluid === k) return; if (d !== 1 && nf.occ & (1 << (d ^ 1))) return; if (d === 1 && own === 1 && nf.occ & 1) return;
    if (deep && !(padLt[N] >> 4) && !(padLt[i] >> 4)) return;
    const l = d === 1 || nf.occ !== 63 ? padLt[N] : padLt[i], s = Math.max(l >> 4, padLt[i] >> 4) * 17, t = water ? Math.max(l & 15, padLt[i] & 15) * 17 : 255; B.room();
    for (const [px, py, pz, u, v] of V) B.vert(x + px, y + py, z + pz, u, v, layer, r, g, b, SHADE[d] * 255, s, t, fl);
  };
  quad(1, [[0, h00, 0, 0, 0], [0, h01, 1, 0, 16], [1, h11, 1, 16, 16], [1, h10, 0, 16, 0]]);
  if (infos[padId[i - PA]].fluid !== k) quad(0, [[0, 0, 1, 0, 0], [0, 0, 0, 0, 16], [1, 0, 0, 16, 16], [1, 0, 1, 16, 0]]);
  quad(2, [[1, h10, 0, 0, 16 - h10 * 16], [1, 0, 0, 0, 16], [0, 0, 0, 16, 16], [0, h00, 0, 16, 16 - h00 * 16]]);
  quad(3, [[0, h01, 1, 0, 16 - h01 * 16], [0, 0, 1, 0, 16], [1, 0, 1, 16, 16], [1, h11, 1, 16, 16 - h11 * 16]]);
  quad(4, [[0, h00, 0, 0, 16 - h00 * 16], [0, 0, 0, 0, 16], [0, 0, 1, 16, 16], [0, h01, 1, 16, 16 - h01 * 16]]);
  quad(5, [[1, h11, 1, 0, 16 - h11 * 16], [1, 0, 1, 0, 16], [1, 0, 0, 16, 16], [1, h10, 0, 16, 16 - h10 * 16]]);
}

/** Topmost visible block of a column: { y, id, floorY, floorId } (floor differs from top only under water). */
function columnTop(c, x, z, sliceY, nether) {
  let y = Math.min(c.maxY, sliceY) - 1;
  if (nether) { y = Math.min(y, 126); while (y > c.minY && c.block(x, y, z)) y--; } // step under the bedrock roof
  for (; y >= c.minY; y--) {
    const s = c.sec(y >> 4); if (!s || !s.b) { y = y & ~15; continue; }
    const id = s.b[((y & 15) << 8) | (z << 4) | x]; if (!id) continue; const f = stateInfo(id); if (f.inv) continue;
    if (f.fluid !== 1) return { y, id, floorY: y, floorId: id };
    let w = y - 1; for (; w >= c.minY; w--) { const g = c.block(x, w, z); if (g && stateInfo(g).fluid !== 1) return { y, id, floorY: w, floorId: g }; }
    return { y, id, floorY: c.minY, floorId: 0 };
  }
  return null;
}
/** Top-down image of n x n chunks. Missing chunks stay transparent. */
async function mapTile(getChunk, dim, cx0, cz0, n, sliceY) {
  const W = n * 16, px = new Uint8ClampedArray(W * W * 4), want = new Set(), bad = []; let any = false;
  for (let i = 0; i < n; i++) {
    const h = new Int16Array(16).fill(-9999), first = await getChunk(cx0 + i, cz0 - 1).catch(() => null); if (first) for (let x = 0; x < 16; x++) { const t = columnTop(first, x, 15, sliceY, dim.nether); if (t) h[x] = t.y; }
    for (let j = 0; j < n; j++) {
      const c = await getChunk(cx0 + i, cz0 + j).catch((e) => { bad.push(String((e && e.message) || e)); return null; }); if (!c) { h.fill(-9999); continue; }
      for (let z = 0; z < 16; z++) for (let x = 0; x < 16; x++) {
        const t = columnTop(c, x, z, sliceY, dim.nether); if (!t) { h[x] = -9999; continue; }
        any = true; const bc = biomeColors(c.biome(x, t.y, z)); let [rgb, tint, more] = mapColor(t.floorId || t.id); if (more) want.add(more); if (tint) rgb = tint > 3 ? mul(rgb, tint & 0xffffff) : mul(rgb, bc[tint]);
        let r = rgb >> 16, g = (rgb >> 8) & 255, b = rgb & 255; const depth = t.y - t.floorY;
        if (depth) { const w = bc[3], a = Math.min(0.92, 0.5 + depth * 0.035), k = 0.85 - Math.min(0.35, depth * 0.012); r = r * (1 - a) + (w >> 16) * a * k; g = g * (1 - a) + ((w >> 8) & 255) * a * k; b = b * (1 - a) + (w & 255) * a * k; }
        else if (h[x] > -9999) { const s = 1 + Math.max(-0.32, Math.min(0.22, (t.y - h[x]) * 0.09)); r *= s; g *= s; b *= s; }
        const o = ((j * 16 + z) * W + i * 16 + x) * 4; px[o] = r; px[o + 1] = g; px[o + 2] = b; px[o + 3] = 255; h[x] = t.y;
      }
    }
  }
  return any || bad.length ? { px, want: want.size ? [...want] : null, bad: bad.length ? bad : null } : null;
}

/** BigInt / typed-array free copy of NBT for the UI. */
function plainNBT(v, d = 0) {
  if (typeof v === 'bigint') return v.toString(); if (v instanceof LongArr || ArrayBuffer.isView(v)) return `[${v.length} values]`; if (d > 9) return '...';
  if (Array.isArray(v)) return v.slice(0, 60).map((x) => plainNBT(x, d + 1)); if (v && typeof v === 'object') { const o = {}; for (const k in v) o[k] = plainNBT(v[k], d + 1); return o; } return v;
}
const tintedColor = (id, b) => { const [rgb, t] = mapColor(id); return t ? mul(rgb, t > 3 ? t & 0xffffff : biomeColors(b)[t]) : rgb; };
function describeBlock(c, x, y, z) {
  const id = c.block(x & 15, y, z & 15), b = c.biome(x & 15, y, z & 15), l = c.light(x & 15, y, z & 15);
  const be = c.be.find((t) => t.x === x && t.y === y && t.z === z);
  return { name: stateName[id], props: stateProps[id], biome: b < 0 ? null : biomeName[b], sky: l >> 4, block: l & 15, be: be && plainNBT(be), dataVersion: c.dataVersion, status: c.status, color: tintedColor(id, b) };
}
function findInChunk(c, q, max) {
  const hit = new Map(), out = [];
  for (let s = c.secs.length - 1; s >= 0; s--) { const b = c.secs[s] && c.secs[s].b; if (!b) continue; for (let i = 0; i < 4096; i++) { const id = b[i]; if (!id) continue; let h = hit.get(id); if (h === undefined) { const n = stateName[id]; hit.set(id, (h = q.exact ? n === q.text : n.includes(q.text))); } if (h) { out.push([c.cx * 16 + (i & 15), (c.minS + s) * 16 + (i >> 8), c.cz * 16 + ((i >> 4) & 15), stateName[id]]); if (out.length >= max) return out; } } }
  return out;
}

// ---------- the sample island ----------
function demoChunk(cx, cz) {
  const R = 9; if (Math.abs(cx) > R || Math.abs(cz) > R) return null;
  const rnd = (x, z, s) => { let h = Math.imul(x, 374761393) ^ Math.imul(z, 668265263) ^ Math.imul(s, 1274126177); h = Math.imul(h ^ (h >>> 13), 1103515245); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
  const sm = (t) => t * t * (3 - 2 * t), vn = (x, z, s) => { const a = Math.floor(x), b = Math.floor(z), u = sm(x - a), v = sm(z - b); return (rnd(a, b, s) * (1 - u) + rnd(a + 1, b, s) * u) * (1 - v) + (rnd(a, b + 1, s) * (1 - u) + rnd(a + 1, b + 1, s) * u) * v; };
  const fbm = (x, z, s) => vn(x / 48, z / 48, s) * 0.6 + vn(x / 20, z / 20, s + 1) * 0.28 + vn(x / 8, z / 8, s + 2) * 0.12;
  const hAt = (x, z) => { const d = Math.hypot(x, z) / 135, m = Math.max(0, fbm(x + 300, z, 9) - 0.42) * 2.4; return Math.round(38 + (1 - d * d) * 30 * (0.55 + fbm(x, z, 1) * 0.9) + m * m * 46 * Math.max(0, 1 - d)); };
  const c = new Chunk(cx, cz), S = (n, p) => stateId(n, p), sea = 58, put = (x, y, z, id, soft) => { x -= cx * 16; z -= cz * 16; if (x < 0 || x > 15 || z < 0 || z > 15 || y < 0) return; const s = c.sec(y >> 4, true); s.b ||= new Uint16Array(4096); const i = ((y & 15) << 8) | (z << 4) | x; if (!soft || !s.b[i]) s.b[i] = id; };
  c.sec(0, true); c.sec(8, true); c.colBiome = new Uint16Array(256);
  for (let bz = 0; bz < 16; bz++) for (let bx = 0; bx < 16; bx++) {
    const x = cx * 16 + bx, z = cz * 16 + bz, h = hAt(x, z), beach = h <= sea + 1, high = h > 88, forest = fbm(x, z, 40) > 0.5; c.colBiome[(bz << 4) | bx] = biomeId(high ? 'grove' : forest ? 'forest' : 'plains');
    for (let y = 0; y <= h; y++) { let n = y === 0 ? 'bedrock' : y > h - 4 ? (beach ? 'sand' : high ? (y === h ? 'snow_block' : 'stone') : y === h ? 'grass_block' : 'dirt') : 'stone'; if (n === 'stone' && rnd(x * 7 + y, z * 3 - y, 5) > 0.985) n = ['coal_ore', 'iron_ore', 'copper_ore', 'gold_ore', 'diamond_ore'][Math.floor(rnd(x, z + y, 6) * 5)]; put(x, y, z, S(n)); }
    for (let y = h + 1; y <= sea; y++) put(x, y, z, S('water', { level: '0' }));
    if (!beach && !high) { const r = rnd(x, z, 20); if (r > 0.86) put(x, h + 1, z, S(r > 0.985 ? ['poppy', 'dandelion', 'cornflower', 'oxeye_daisy'][Math.floor(rnd(x, z, 21) * 4)] : 'short_grass'), true); }
  }
  for (let tz = cz * 16 - 3; tz < cz * 16 + 19; tz++) for (let tx = cx * 16 - 3; tx < cx * 16 + 19; tx++) {
    const h = hAt(tx, tz); if (h <= sea + 2 || h > 86 || rnd(tx, tz, 30) < (fbm(tx, tz, 40) > 0.5 ? 0.972 : 0.996) || Math.hypot(tx, tz) < 9) continue;
    const birch = rnd(tx, tz, 31) > 0.7, w = birch ? 'birch' : 'oak', t = 4 + Math.floor(rnd(tx, tz, 32) * 3);
    for (let y = -2; y <= 1; y++) { const r = y < 0 ? 2 : 1; for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) { if (Math.abs(dx) === r && Math.abs(dz) === r && (y === 1 || rnd(tx + dx, tz + dz, y) > 0.5)) continue; put(tx + dx, h + t + y, tz + dz, S(w + '_leaves'), true); } }
    for (let y = 1; y <= t; y++) put(tx, h + y, tz, S(w + '_log', { axis: 'y' }));
  }
  const g = hAt(0, 0); // a small cottage in the middle
  for (let x = -4; x <= 4; x++) for (let z = -3; z <= 3; z++) {
    for (let y = g - 4; y <= g; y++) put(x, y, z, S('cobblestone')); for (let y = g + 1; y < g + 9; y++) put(x, y, z, 0);
    const wx = Math.abs(x) === 4, wz = Math.abs(z) === 3; put(x, g, z, S('oak_planks'));
    if (wx || wz) for (let y = 1; y <= 3; y++) put(x, g + y, z, wx && wz ? S('oak_log', { axis: 'y' }) : y === 2 && (x % 2 === 0) !== wx ? S('glass') : S('oak_planks'));
    if (wx && !wz) for (let y = 4; y <= 6 - Math.abs(z); y++) put(x, g + y, z, S('oak_planks'));
  }
  for (let x = -5; x <= 5; x++) for (let k = 0; k <= 4; k++) { const y = g + 3 + k; if (k === 4) { put(x, y, 0, S('spruce_slab', { type: 'bottom' })); continue; } put(x, y, -4 + k, S('spruce_stairs', { facing: 'south', half: 'bottom', shape: 'straight' })); put(x, y, 4 - k, S('spruce_stairs', { facing: 'north', half: 'bottom', shape: 'straight' })); }
  put(0, g + 1, 3, S('oak_door', { half: 'lower', facing: 'north', open: 'false', hinge: 'left' })); put(0, g + 2, 3, S('oak_door', { half: 'upper', facing: 'north', open: 'false', hinge: 'left' }));
  put(2, g + 1, -2, S('chest', { facing: 'south' })); put(3, g + 1, -2, S('crafting_table')); put(-3, g + 1, -2, S('red_bed', { facing: 'north', part: 'head' })); put(-3, g + 1, -1, S('red_bed', { facing: 'north', part: 'foot' })); put(1, g + 3, 4, S('wall_torch', { facing: 'south' }));
  if (2 >> 4 === cx && -2 >> 4 === cz) c.be.push({ id: 'minecraft:chest', x: 2, y: g + 1, z: -2, Items: [{ Slot: 0, id: 'minecraft:bread', count: 12 }, { Slot: 4, id: 'minecraft:map', count: 1 }, { Slot: 13, id: 'minecraft:diamond', count: 3 }] });
  finishLight(c, false); return c;
}
