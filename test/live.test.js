// Minecraft saves chunks again while a world is open here, which moves them around inside the region file:  node test/live.test.js
const zlib = require('zlib'), C = require('./core.js'); let n = 0;
const is = (a, b, m) => { n++; if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${m}: ${JSON.stringify(a)} instead of ${JSON.stringify(b)}`); };
// --- a tiny NBT writer: [type, value] ---
const str = (s) => { const b = Buffer.from(s), l = Buffer.alloc(2); l.writeUInt16BE(b.length); return Buffer.concat([l, b]); }, i32 = (v) => { const b = Buffer.alloc(4); b.writeInt32BE(v); return b; };
const body = ([t, v]) => (t === 3 ? i32(v) : t === 8 ? str(v) : t === 1 ? Buffer.from([v & 255]) : t === 7 ? Buffer.concat([i32(v.length), Buffer.from(v)]) : t === 9 ? Buffer.concat([Buffer.from([v.length ? v[0][0] : 0]), i32(v.length), ...v.map(body)]) : Buffer.concat([...Object.entries(v).map(([k, x]) => Buffer.concat([Buffer.from([x[0]]), str(k), body(x)])), Buffer.from([0])]));
const chunk = (x, z, block, junk = 0) => zlib.deflateSync(Buffer.concat([Buffer.from([10, 0, 0]), body([10, { DataVersion: [3, 4189], xPos: [3, x], zPos: [3, z], Status: [8, 'minecraft:full'], junk: [7, Array.from({ length: junk }, (_, i) => (i * i * 31 + (i >> 3)) & 255)], sections: [9, [[10, { Y: [1, 0], block_states: [10, { palette: [9, [[10, { Name: [8, 'minecraft:' + block] }]]] }] }]]] }])]));
/** Chunks in the given order, each on its own 4 KB sectors like in the game, and far enough apart that they are not read together. */
const region = (list) => { const head = Buffer.alloc(8192), parts = [head, Buffer.alloc(148 * 4096)]; let at = 150; for (const [x, z, data] of list) { const s = Math.ceil((data.length + 5) / 4096), b = Buffer.alloc(s * 4096); b.writeUInt32BE(data.length + 1); b[4] = 2; data.copy(b, 5); parts.push(b, Buffer.alloc((150 - s) * 4096)); head.writeUInt32BE((at << 8) | s, ((z & 31) * 32 + (x & 31)) * 4); at += 150; } return Buffer.concat(parts); };
(async () => {
  let disk, reads = 0, opened = 0; global.fetch = async (u) => { reads++; const q = new URL(u).searchParams, at = +q.get('at'); return new Response(disk.subarray(at, at + +q.get('n'))); };
  const open = () => (opened++, new C.DimReader({ kind: 'region', regions: [{ x: 0, z: 0, e: { path: 'r.0.0.mca', size: disk.length, file: { url: 'http://x/' + opened, at: 0, size: disk.length } } }], mcc: [] })), at = async (r, x, z) => { const c = await r.chunk(x, z); return c && C.stateName[c.block(0, 0, 0)]; };
  disk = region([[0, 0, chunk(0, 0, 'stone')], [1, 0, chunk(1, 0, 'dirt')], [2, 0, chunk(2, 0, 'sand')]]); const r = open(); is(await at(r, 0, 0), 'stone', 'before');
  // the game saves again: chunk 1 grew and now sits past the old end of the file, others took its place
  disk = region([[2, 0, chunk(2, 0, 'sand', 9000)], [0, 0, chunk(0, 0, 'glass')], [3, 0, chunk(3, 0, 'ice')], [1, 0, chunk(1, 0, 'gravel', 30000)]]);
  is([await at(r, 1, 0), await at(r, 2, 0), await at(r, 0, 0)], ['gravel', 'sand', 'glass'], 'after the game saved again');
  // everything moved past the old end
  const old = open(); await at(old, 2, 0); disk = Buffer.concat([disk, Buffer.alloc(700 * 4096)]); const moved = 1200; disk.copy(disk, moved * 4096, 300 * 4096, 301 * 4096); disk = disk.subarray(0, 1201 * 4096); disk.writeUInt32BE((moved << 8) | 1, 0); disk.fill(0, 300 * 4096, 301 * 4096); is(await at(old, 0, 0), 'glass', 'past the old end');
  // a chunk that really is damaged still fails, and quickly
  disk = Buffer.from(disk); disk.fill(77, 150 * 4096 + 5, 150 * 4096 + 200); const d = open(); reads = 0; is(await at(d, 2, 0).catch(() => 'failed'), 'failed', 'damaged'); is(reads < 12, true, `few reads for a damaged chunk (${reads})`);
  // a region file that was moved by hand keeps its old positions inside, and still opens
  disk = region([[0, 0, chunk(40, 7, 'clay')]]); is(await at(open(), 0, 0), 'clay', 'moved region');
  const bad = await C.mapTile((x, z) => (x === 0 && z === 0 ? Promise.reject(new Error('broken')) : Promise.resolve(null)), {}, 0, 0, 1, 1e6); is(bad && bad.bad, ['broken'], 'the map reports what it could not read');
  console.log(`live passed (${n} checks)`);
})().catch((e) => { console.error(e.message); process.exit(1); });
