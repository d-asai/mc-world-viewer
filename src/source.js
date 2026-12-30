// ---------- file access: a picked folder and a zip look the same from here on ----------
// Entry: { path, size, file, z? }   z = { method, csize, off } for zip members.
const cleanPath = (p) => p.replace(/\\/g, '/').replace(/^(\.?\/)+/, '');

// In the desktop app a file is { url, at, size } instead of a File: the app reads the bytes from disk when asked.
// Blocks are kept for a while because neighbouring chunks usually sit close together in a region file.
const diskBlocks = new Map(), DISK_BLOCK = 512 << 10, DISK_KEEP = 32;
async function diskFetch(url, at, n) { const r = await fetch(`${url}?at=${at}&n=${n}`); if (!r.ok) throw new Error('This file could not be read from disk'); return new Uint8Array(await r.arrayBuffer()); }
function diskBlock(url, i) {
  const k = url + '|' + i; let p = diskBlocks.get(k); diskBlocks.delete(k);
  if (!p) { p = diskFetch(url, i * DISK_BLOCK, DISK_BLOCK); p.catch(() => diskBlocks.delete(k)); }
  diskBlocks.set(k, p); if (diskBlocks.size > DISK_KEEP) diskBlocks.delete(diskBlocks.keys().next().value); return p;
}
async function diskBytes({ url, at, size, direct }) {
  if (size <= 0) return new Uint8Array(0); if (direct) return diskFetch(url, at, size); const a = Math.floor(at / DISK_BLOCK), b = Math.floor((at + size - 1) / DISK_BLOCK); if (b - a > 1) return diskFetch(url, at, size);
  const parts = await Promise.all(a === b ? [diskBlock(url, a)] : [diskBlock(url, a), diskBlock(url, b)]), o = at - a * DISK_BLOCK; if (a === b) return parts[0].slice(o, o + size);
  const x = parts[0].subarray(o, o + size), y = parts[1].subarray(0, size - x.length), out = new Uint8Array(x.length + y.length); out.set(x); out.set(y, x.length); return out;
}
/** The same file as it is on disk right now, whatever was read before. The game may have made it longer. */
const freshFile = (f) => { for (const k of diskBlocks.keys()) if (k.startsWith(f.url + '|')) diskBlocks.delete(k); return { url: f.url, at: 0, size: Number.MAX_SAFE_INTEGER, direct: true }; };
const cut = (f, a, b = f.size) => (f.url ? { url: f.url, at: f.at + Math.min(a, f.size), size: Math.max(0, Math.min(b, f.size) - a), direct: f.direct } : f.slice(a, b));
async function bytesOf(blob) { return blob.url ? diskBytes(blob) : new Uint8Array(await blob.arrayBuffer()); }
const bufferOf = async (blob) => (await bytesOf(blob)).buffer;
const streamOf = async (blob) => (blob.url ? new Blob([await diskBytes(blob)]) : blob).stream();

/** assets: list only what is under assets/, for mod jars with tens of thousands of other files. */
async function openZip(file, assets) {
  const tailLen = Math.min(file.size, 65557), tail = await bytesOf(cut(file, file.size - tailLen));
  const dv = new DataView(tail.buffer); let e = tail.length - 22;
  while (e >= 0 && dv.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) throw new Error('This is not a readable .zip file (no end-of-archive record). If it is a .rar or .7z, extract it and open the folder instead.');
  let count = dv.getUint16(e + 10, true), size = dv.getUint32(e + 12, true), off = dv.getUint32(e + 16, true);
  const u64 = (d, o) => Number(d.getBigUint64(o, true));
  if ((count === 0xffff || size === 0xffffffff || off === 0xffffffff) && e >= 20 && dv.getUint32(e - 20, true) === 0x07064b50) {
    const d = new DataView(await bufferOf(cut(file, u64(dv, e - 12), u64(dv, e - 12) + 56)));
    count = u64(d, 32); size = u64(d, 40); off = u64(d, 48);
  }
  const cd = await bytesOf(cut(file, off, off + size)), c = new DataView(cd.buffer), out = [];
  for (let p = 0, i = 0; i < count && p + 46 <= cd.length && c.getUint32(p, true) === 0x02014b50; i++) {
    const flags = c.getUint16(p + 8, true), method = c.getUint16(p + 10, true);
    let csize = c.getUint32(p + 20, true), usize = c.getUint32(p + 24, true), lo = c.getUint32(p + 42, true);
    const nl = c.getUint16(p + 28, true), xl = c.getUint16(p + 30, true), cl = c.getUint16(p + 32, true);
    if (assets && !(cd[p + 46] === 97 && cd[p + 47] === 115 && cd[p + 52] === 47)) { p += 46 + nl + xl + cl; continue; } // a, s ... /
    const path = cleanPath(TD.decode(cd.subarray(p + 46, p + 46 + nl)));
    for (let x = p + 46 + nl, xe = x + xl; x + 4 <= xe;) {
      const id = c.getUint16(x, true), l = c.getUint16(x + 2, true); let q = x + 4;
      if (id === 1) {
        if (usize === 0xffffffff) { usize = u64(c, q); q += 8; }
        if (csize === 0xffffffff) { csize = u64(c, q); q += 8; }
        if (lo === 0xffffffff) lo = u64(c, q);
      }
      x += 4 + l;
    }
    p += 46 + nl + xl + cl;
    if (path.endsWith('/') || !path) continue;
    out.push({ path, size: usize, file, z: { method, csize, off: lo, enc: flags & 1 } });
  }
  return out;
}

const inflatedCache = new Map(); let inflatedBytes = 0; // whole deflated members, LRU
const INFLATED_LIMIT = 96 << 20;

async function zipBlob(e) {
  if (e.z.enc) throw new Error('This zip is password protected. Extract it first, then open the folder.');
  if (e.z.method !== 0 && e.z.method !== 8) throw new Error('This zip uses an unsupported compression method. Re-zip it with standard "Deflate", or open the extracted folder.');
  const h = new DataView(await bufferOf(cut(e.file, e.z.off, e.z.off + 30)));
  const s = e.z.off + 30 + h.getUint16(26, true) + h.getUint16(28, true);
  return cut(e.file, s, s + e.z.csize);
}
async function readEntry(e) {
  if (!e.z) return bytesOf(e.file);
  const b = await zipBlob(e);
  if (e.z.method === 0) return bytesOf(b);
  try { return await readStream((await streamOf(b)).pipeThrough(new DecompressionStream('deflate-raw'))); }
  catch (_) { return inflateRaw(await bytesOf(b)); }
}
async function readRange(e, off, len) {
  if (!e.z) return bytesOf(cut(e.file, off, off + len));
  if (e.z.method === 0) { const b = await zipBlob(e); return bytesOf(cut(b, off, off + len)); }
  let c = inflatedCache.get(e.path);
  if (c) { inflatedCache.delete(e.path); inflatedCache.set(e.path, c); }
  else {
    inflatedCache.set(e.path, (c = readEntry(e))); inflatedBytes += e.size;
    for (const [k] of inflatedCache) {
      if (inflatedBytes <= INFLATED_LIMIT || inflatedCache.size < 3) break;
      if (k === e.path) continue;
      const old = inflatedCache.get(k); inflatedCache.delete(k); inflatedBytes -= (await old.catch(() => [])).length || 0;
    }
  }
  return (await c).subarray(off, off + len);
}
/** First n bytes without inflating the whole member. */
async function readHead(e, n) {
  if (!e.z || e.z.method === 0) return readRange(e, 0, n);
  const b = await zipBlob(e);
  try { return (await readStream((await streamOf(b)).pipeThrough(new DecompressionStream('deflate-raw')), n)).subarray(0, n); }
  catch (_) { return (await readEntry(e)).subarray(0, n); }
}
