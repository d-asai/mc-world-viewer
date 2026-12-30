// ---------- files to take away: big map images and 3D models ----------
const CRC_TABLE = new Uint32Array(256).map((_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n; });
function crc32(u8, c = 0) { c = ~c; for (let i = 0; i < u8.length; i++) c = CRC_TABLE[(c ^ u8[i]) & 255] ^ (c >>> 8); return ~c >>> 0; }
/** Writes a PNG strip by strip, so an image can be far larger than a canvas allows. add(rgba) takes whole rows; finish() gives the parts of the file. */
function pngEncoder(w, h) {
  const parts = [new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10])], part = (type, data) => { const t = new TextEncoder().encode(type), head = new Uint8Array(8), tail = new Uint8Array(4), dv = new DataView(head.buffer); dv.setUint32(0, data.length); head.set(t, 4); new DataView(tail.buffer).setUint32(0, crc32(data, crc32(t))); parts.push(head, data, tail); };
  const ihdr = new Uint8Array(13), dv = new DataView(ihdr.buffer); dv.setUint32(0, w); dv.setUint32(4, h); ihdr[8] = 8; ihdr[9] = 6; part('IHDR', ihdr);
  const z = new CompressionStream('deflate'), out = z.writable.getWriter(), R = z.readable.getReader(), done = (async () => { for (;;) { const { done: end, value } = await R.read(); if (end) return; part('IDAT', value); } })(), row = w * 4; let last = new Uint8Array(row);
  return {
    async add(px) { const n = px.length / row, o = new Uint8Array(n * (row + 1)); for (let y = 0; y < n; y++) { const a = y * row, b = y * (row + 1); o[b] = 2; for (let i = 0; i < row; i++) o[b + 1 + i] = px[a + i] - (y ? px[a + i - row] : last[i]); } last = px.slice((n - 1) * row); await out.write(o); },
    async finish() { await out.close(); await done; part('IEND', new Uint8Array(0)); return parts; },
  };
}
/** Makes an RGBA strip k times smaller, averaging what is there. */
function shrink(px, w, h, k) {
  if (k === 1) return px; const W = w / k, H = h / k, o = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let r = 0, g = 0, b = 0, a = 0; for (let j = 0; j < k; j++) for (let i = 0; i < k; i++) { const p = ((y * k + j) * w + x * k + i) * 4, q = px[p + 3]; r += px[p] * q; g += px[p + 1] * q; b += px[p + 2] * q; a += q; } if (a) { const p = (y * W + x) * 4; o[p] = r / a; o[p + 1] = g / a; o[p + 2] = b / a; o[p + 3] = a / (k * k); } } return o;
}

/** Collects chunk meshes into one binary glTF file. texture(layer) gives a texture's pixels as { size, px }. Biome colours are painted into the textures, so every program shows them. */
class GlbBuilder {
  constructor(origin, texture) { this.o = origin; this.texture = texture; this.tiles = new Map(); this.sets = [0, 1].map(() => ({ pos: [], uv: [], quads: 0 })); }
  get quads() { return this.sets[0].quads + this.sets[1].quads; }
  /** key: layer and colour, or several of them from bottom to top. */
  tile(key) { let id = this.tiles.get(key); if (id === undefined) this.tiles.set(key, (id = this.tiles.size)); return id; }
  add(cx, cz, m) {
    [m.solid, m.trans].forEach((buf, k) => {
      const n = buf ? buf.byteLength / STRIDE : 0; if (!n) return; const i16 = new Int16Array(buf), f32 = new Float32Array(buf), u32 = new Uint32Array(buf), u8 = new Uint8Array(buf), pos = new Float32Array(n * 3), uv = new Float32Array(n * 3), S = this.sets[k], seen = new Map(), q = (v) => Math.min(31, Math.round(v / 8.226)); let o = 0;
      for (let i = 0; i < n; i += 4) {
        const first = i * STRIDE, g = u8[first + 18] & 1 ? 1.275 : 1, key = (u32[(first >> 2) + 2] & 4095) | (q(u8[first + 12] * g) << 12) | (q(u8[first + 13] * g) << 17) | (q(u8[first + 14] * g) << 22), p = [], t = [];
        for (let j = i; j < i + 4; j++) { const b = j * STRIDE, w = u32[(b >> 2) + 2]; p.push(cx * 16 + i16[b >> 1] / 256 - this.o[0], m.y0 + f32[(b >> 2) + 1] - this.o[1], cz * 16 + i16[(b >> 1) + 1] / 256 - this.o[2]); t.push(((w >>> 12) & 1023) / 512, (w >>> 22) / 512); }
        // Some faces lie exactly on top of another, like the green edge on the side of grass. Other programs flicker or go black there, so both become one picture.
        const place = p.join() + '|' + t.join(), under = seen.get(place); if (under && under.key.split('+').length < 4) { under.key += '+' + key; const id = this.tile(under.key); for (let j = 0; j < 4; j++) uv[(under.at + j) * 3 + 2] = id; continue; } seen.set(place, { key: String(key), at: o }); const id = this.tile(String(key));
        for (let j = 0; j < 4; j++) { pos.set(p.slice(j * 3, j * 3 + 3), (o + j) * 3); uv.set([t[j * 2], t[j * 2 + 1], id], (o + j) * 3); } o += 4;
      }
      S.pos.push(pos.subarray(0, o * 3)); S.uv.push(uv.subarray(0, o * 3)); S.quads += o / 4;
    });
  }
  /** The texture sheet: { size, px }. See-through pixels get the average colour, since some programs show them or blend them into the edges. */
  sheet() {
    const used = new Set([].concat(...this.sets.map((S) => S.uv.map((u) => { const l = new Set(); for (let i = 2; i < u.length; i += 12) l.add(u[i]); return [...l]; }))).flat()), all = [...this.tiles.keys()].filter((_, i) => used.has(i)), slot = new Map(all.map((k, i) => [this.tiles.get(k), i])), layers = (k) => k.split('+').map(Number); for (const S of this.sets) for (const u of S.uv) for (let i = 2; i < u.length; i += 3) u[i] = slot.get(u[i]);
    const ts = Math.max(16, ...all.slice(0, 200).map((k) => this.texture(layers(k)[0] & 4095).size)), cols = Math.max(1, Math.ceil(Math.sqrt(all.length))), size = cols * ts, px = new Uint8ClampedArray(size * size * 4); this.cols = cols; this.ts = ts; this.size = size;
    all.forEach((key, i) => {
      const X = (i % cols) * ts, Y = Math.floor(i / cols) * ts; let sum = [0, 0, 0], n = 0;
      for (const k of layers(key)) { const s = this.texture(k & 4095), c = [(k >>> 12) & 31, (k >>> 17) & 31, (k >>> 22) & 31].map((v) => v / 31), f = s.size / ts; for (let y = 0; y < ts; y++) for (let x = 0; x < ts; x++) { const a = (((y * f) | 0) * s.size + ((x * f) | 0)) * 4, b = ((Y + y) * size + X + x) * 4, see = s.px[a + 3] / 255, had = px[b + 3] / 255, now = see + had * (1 - see); if (!see) continue; for (let q = 0; q < 3; q++) px[b + q] = (s.px[a + q] * c[q] * see + px[b + q] * had * (1 - see)) / now; px[b + 3] = now * 255; } }
      const each = (fn) => { for (let y = 0; y < ts; y++) for (let x = 0; x < ts; x++) fn(((Y + y) * size + X + x) * 4); }; each((b) => { if (px[b + 3]) { n++; for (let q = 0; q < 3; q++) sum[q] += px[b + q]; } }); if (n) each((b) => { if (!px[b + 3]) for (let q = 0; q < 3; q++) px[b + q] = sum[q] / n; });
    });
    return { size, px };
  }
  /** png: the sheet as a PNG file. Returns the parts of the .glb. */
  finish(png, name) {
    const bin = [], views = [], acc = []; let at = 0; const view = (u8, target) => { const pad = (4 - (u8.byteLength % 4)) % 4; views.push({ buffer: 0, byteOffset: at, byteLength: u8.byteLength, ...(target ? { target } : {}) }); bin.push(u8); if (pad) bin.push(new Uint8Array(pad)); at += u8.byteLength + pad; return views.length - 1; }, bytes = (a) => new Uint8Array(a.buffer, a.byteOffset, a.byteLength), prims = [], eps = 0.01 / this.ts;
    this.sets.forEach((S, k) => {
      if (!S.quads) return; const n = S.quads * 4, P = new Float32Array(n * 3), U = new Float32Array(n * 2), I = new Uint32Array(S.quads * 6); let o = 0; for (const p of S.pos) { P.set(p, o); o += p.length; } o = 0;
      for (const u of S.uv) for (let i = 0; i < u.length; i += 3) { const id = u[i + 2], c = id % this.cols, r = Math.floor(id / this.cols); U[o++] = (c + Math.min(1 - eps, Math.max(eps, u[i]))) / this.cols; U[o++] = (r + Math.min(1 - eps, Math.max(eps, u[i + 1]))) / this.cols; }
      for (let q = 0; q < S.quads; q++) { const a = q * 4, b = q * 6; I[b] = a; I[b + 1] = a + 1; I[b + 2] = a + 2; I[b + 3] = a; I[b + 4] = a + 2; I[b + 5] = a + 3; } const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity]; for (let i = 0; i < P.length; i++) { const a = i % 3; if (P[i] < min[a]) min[a] = P[i]; if (P[i] > max[a]) max[a] = P[i]; }
      acc.push({ bufferView: view(bytes(P), 34962), componentType: 5126, count: n, type: 'VEC3', min, max }, { bufferView: view(bytes(U), 34962), componentType: 5126, count: n, type: 'VEC2' }, { bufferView: view(bytes(I), 34963), componentType: 5125, count: I.length, type: 'SCALAR' }); prims.push({ attributes: { POSITION: acc.length - 3, TEXCOORD_0: acc.length - 2 }, indices: acc.length - 1, material: k });
    });
    const img = view(png), mat = (n, x) => ({ name: n, pbrMetallicRoughness: { baseColorTexture: { index: 0 }, metallicFactor: 0, roughnessFactor: 1 }, doubleSided: true, ...x });
    const json = { asset: { version: '2.0', generator: 'MC World Viewer' }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0, name }], meshes: [{ name, primitives: prims }], materials: [mat('Blocks', { alphaMode: 'MASK', alphaCutoff: 0.4 }), mat('Glass and water', { alphaMode: 'BLEND' })], textures: [{ sampler: 0, source: 0 }], samplers: [{ magFilter: 9728, minFilter: 9728, wrapS: 33071, wrapT: 33071 }], images: [{ bufferView: img, mimeType: 'image/png', name: 'blocks' }], accessors: acc, bufferViews: views, buffers: [{ byteLength: at }] };
    let j = new TextEncoder().encode(JSON.stringify(json)); if (j.length % 4) { const p = new Uint8Array(j.length + 4 - (j.length % 4)).fill(32); p.set(j); j = p; } const head = new DataView(new ArrayBuffer(20)), mid = new DataView(new ArrayBuffer(8)); head.setUint32(0, 0x46546c67, true); head.setUint32(4, 2, true); head.setUint32(8, 28 + j.length + at, true); head.setUint32(12, j.length, true); head.setUint32(16, 0x4e4f534a, true); mid.setUint32(0, at, true); mid.setUint32(4, 0x004e4942, true); return [new Uint8Array(head.buffer), j, new Uint8Array(mid.buffer), ...bin];
  }
}
/** Binary STL for 3D printing, one millimetre per block, standing upright. */
class StlBuilder {
  constructor(origin) { this.o = origin; this.parts = []; this.quads = 0; }
  add(cx, cz, m) {
    const buf = m.solid, n = buf ? buf.byteLength / STRIDE : 0; if (!n) return; const i16 = new Int16Array(buf), f32 = new Float32Array(buf), out = new DataView(new ArrayBuffer((n / 4) * 100)), v = (i) => { const b = i * STRIDE; return [cx * 16 + i16[b >> 1] / 256 - this.o[0], -(cz * 16 + i16[(b >> 1) + 1] / 256 - this.o[2]), m.y0 + f32[(b >> 2) + 1] - this.o[1]]; }; let p = 0;
    for (let q = 0; q < n; q += 4) { const c = [v(q), v(q + 1), v(q + 2), v(q + 3)], a = c[1].map((x, i) => x - c[0][i]), b = c[2].map((x, i) => x - c[0][i]), nn = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], l = Math.hypot(...nn) || 1; for (const t of [[0, 1, 2], [0, 2, 3]]) { for (const x of nn) { out.setFloat32(p, x / l, true); p += 4; } for (const i of t) for (const x of c[i]) { out.setFloat32(p, x, true); p += 4; } p += 2; } } this.parts.push(new Uint8Array(out.buffer)); this.quads += n / 4;
  }
  finish() { const head = new Uint8Array(84); head.set(new TextEncoder().encode('Made with MC World Viewer, 1 mm per block')); new DataView(head.buffer).setUint32(80, this.quads * 2, true); return [head, ...this.parts]; }
}
