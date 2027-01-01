// Makes small worlds for the tests.
const zlib = require('zlib');
// ---- a small NBT writer: plain numbers are ints, [type, value] picks another type ----
const T = { byte: 1, long: 4, float: 5, double: 6, bytes: 7, ints: 11, longs: 12 }, u16 = (v) => { const b = Buffer.alloc(2); b.writeUInt16BE(v); return b; }, i32 = (v) => { const b = Buffer.alloc(4); b.writeInt32BE(v); return b; }, i64 = (v) => { const b = Buffer.alloc(8); b.writeBigInt64BE(BigInt(v)); return b; }, str = (s) => { const b = Buffer.from(s); return Buffer.concat([u16(b.length), b]); };
function body(v) {
  if (typeof v === 'number') return [3, i32(v)]; if (typeof v === 'string') return [8, str(v)];
  if (Array.isArray(v) && typeof v[0] === 'symbol') { const t = v[0].description, x = v[1]; if (t === 'byte') return [1, Buffer.from([x & 255])]; if (t === 'long') return [4, i64(x)]; if (t === 'double') { const b = Buffer.alloc(8); b.writeDoubleBE(x); return [6, b]; } if (t === 'ints') return [11, Buffer.concat([i32(x.length), ...x.map(i32)])]; if (t === 'longs') return [12, Buffer.concat([i32(x.length), ...x.map(i64)])]; }
  if (Array.isArray(v)) { const l = v.map(body); return [9, Buffer.concat([Buffer.from([l.length ? l[0][0] : 0]), i32(l.length), ...l.map((x) => x[1])])]; }
  return [10, Buffer.concat([...Object.entries(v).map(([k, x]) => { const [t, b] = body(x); return Buffer.concat([Buffer.from([t]), str(k), b]); }), Buffer.from([0])])];
}
const as = (t, v) => [Symbol(t), v], nbt = (o) => Buffer.concat([Buffer.from([10, 0, 0]), body(o)[1]]), D = (...l) => l.map((v) => as('double', v));
const file = (p, b) => { const f = new Blob([b]); return { path: p, size: f.size, file: f }; };
/** chunks: [[x, z, nbt, time]] */
function region(chunks) { const head = Buffer.alloc(8192), parts = [head]; let at = 2; for (const [x, z, o, time] of chunks) { const d = zlib.deflateSync(nbt(o)), len = 5 + d.length, s = Math.ceil(len / 4096), b = Buffer.alloc(s * 4096), i = (x + z * 32) * 4; b.writeUInt32BE(d.length + 1); b[4] = 2; d.copy(b, 5); head.writeUInt32BE((at << 8) | s, i); head.writeUInt32BE(time, 4096 + i); at += s; parts.push(b); } return { x: 0, z: 0, e: file('region/r.0.0.mca', Buffer.concat(parts)) }; }
/** A chunk whose floor (y 0) is stone, with some cells set to other blocks: { 'x y z': name }. */
function chunk(x, z, cells = {}, more = {}) { const pal = ['minecraft:air', 'minecraft:stone', ...new Set(Object.values(cells))], v = new Uint8Array(4096); v.fill(1, 0, 256); for (const k in cells) { const [a, b, c] = k.split(' ').map(Number); v[a + c * 16 + b * 256] = pal.indexOf(cells[k]); } const L = []; for (let i = 0; i < 4096; i += 16) { let w = 0n; for (let j = 0; j < 16; j++) w |= BigInt(v[i + j]) << BigInt(j * 4); L.push(BigInt.asIntN(64, w)); } return { DataVersion: 3700, xPos: x, zPos: z, yPos: 0, Status: 'minecraft:full', InhabitedTime: as('long', 2400), sections: [{ Y: as('byte', 0), block_states: { palette: pal.map((Name) => ({ Name })), data: as('longs', L) }, biomes: { palette: ['minecraft:plains'] } }], block_entities: [], structures: { starts: {} }, ...more }; }
module.exports = { as, nbt, D, file, region, chunk };
