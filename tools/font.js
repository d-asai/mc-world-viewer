// Makes a small web font from a TrueType file, keeping only Latin letters, digits and common symbols:
//   node tools/font.js Inter.ttf fonts/inter.woff
// Glyphs that are not kept become empty, so pages must limit the font with the unicode-range in src/style.css.
const fs = require('fs'), zlib = require('zlib');
const RANGES = [[0x20, 0x7e], [0xa0, 0x17f], [0x2010, 0x2015], [0x2018, 0x201e], [0x2022, 0x2022], [0x2026, 0x2026], [0x2190, 0x2193], [0x2212, 0x2212]];
const [, , src, out] = process.argv, b = fs.readFileSync(src), T = new Map();
for (let i = 0, n = b.readUInt16BE(4); i < n; i++) { const p = 12 + i * 16, at = b.readUInt32BE(p + 8); T.set(b.toString('latin1', p, p + 4), b.subarray(at, at + b.readUInt32BE(p + 12))); }

// which glyphs the characters need, including the parts of composite glyphs
const cmap = T.get('cmap'), keep = new Set([0]); let sub = null;
for (let i = 0, n = cmap.readUInt16BE(2); i < n; i++) { const o = cmap.readUInt32BE(8 + i * 8); if (cmap.readUInt16BE(o) === 4) sub = cmap.subarray(o); }
const segs = sub.readUInt16BE(6) / 2, gid = (c) => { for (let i = 0; i < segs; i++) { if (c > sub.readUInt16BE(14 + i * 2)) continue; const s = 16 + segs * 2 + i * 2, start = sub.readUInt16BE(s); if (c < start) return 0; const delta = sub.readUInt16BE(s + segs * 2), ro = s + segs * 4, r = sub.readUInt16BE(ro); if (!r) return (c + delta) & 65535; const g = sub.readUInt16BE(ro + r + (c - start) * 2); return g && (g + delta) & 65535; } return 0; };
for (const [a, z] of RANGES) for (let c = a; c <= z; c++) keep.add(gid(c));
const long = T.get('head').readInt16BE(50) === 1, loca = T.get('loca'), glyf = T.get('glyf'), count = T.get('maxp').readUInt16BE(4), off = (i) => (long ? loca.readUInt32BE(i * 4) : loca.readUInt16BE(i * 2) * 2), glyph = (i) => glyf.subarray(off(i), off(i + 1));
for (const g of keep) { const d = glyph(g); if (d.length < 10 || d.readInt16BE(0) >= 0) continue; for (let p = 10, f; ; ) { f = d.readUInt16BE(p); keep.add(d.readUInt16BE(p + 2)); p += 4 + (f & 1 ? 4 : 2) + (f & 8 ? 2 : f & 64 ? 4 : f & 128 ? 8 : 0); if (!(f & 32)) break; } }

const pad = (d, n = 4) => (d.length % n ? Buffer.concat([d, Buffer.alloc(n - (d.length % n))]) : d);
{ const parts = [], l = Buffer.alloc((count + 1) * 4); let at = 0; for (let i = 0; i < count; i++) { l.writeUInt32BE(at, i * 4); if (keep.has(i)) { const d = pad(glyph(i)); parts.push(d); at += d.length; } } l.writeUInt32BE(at, count * 4); T.set('glyf', Buffer.concat(parts)); T.set('loca', l); const h = Buffer.from(T.get('head')); h.writeInt16BE(1, 50); T.set('head', h); }
if (T.has('gvar')) { const v = T.get('gvar'), wide = v.readUInt16BE(14) & 1, base = v.readUInt32BE(16), o = (i) => (wide ? v.readUInt32BE(20 + i * 4) : v.readUInt16BE(20 + i * 2) * 2), sa = v.readUInt32BE(8), sl = v.readUInt16BE(6) * v.readUInt16BE(4) * 2, h = Buffer.alloc(20 + (count + 1) * 4), parts = []; v.copy(h, 0, 0, 20); let at = 0; for (let i = 0; i < count; i++) { h.writeUInt32BE(at, 20 + i * 4); if (keep.has(i)) { const d = pad(v.subarray(base + o(i), base + o(i + 1))); parts.push(d); at += d.length; } } h.writeUInt32BE(at, 20 + count * 4); h.writeUInt16BE(1, 14); h.writeUInt32BE(h.length, 8); h.writeUInt32BE(h.length + sl, 16); T.set('gvar', Buffer.concat([h, v.subarray(sa, sa + sl), ...parts])); }
{ const p = Buffer.from(T.get('post').subarray(0, 32)); p.writeUInt32BE(0x30000, 0); T.set('post', p); } // no glyph names
T.delete('GSUB'); T.delete('DSIG'); // substitutions could point at glyphs that were left out

const tags = [...T.keys()].sort(), dir = Buffer.alloc(44 + tags.length * 20), body = []; let at = dir.length, total = 12 + tags.length * 16;
tags.forEach((t, i) => { const d = T.get(t), z = zlib.deflateSync(d, { level: 9 }), c = z.length < d.length ? z : d, q = pad(d); let sum = 0; for (let k = 0; k < q.length; k += 4) sum = (sum + q.readUInt32BE(k)) >>> 0; const p = 44 + i * 20; dir.write(t, p, 'latin1'); dir.writeUInt32BE(at, p + 4); dir.writeUInt32BE(c.length, p + 8); dir.writeUInt32BE(d.length, p + 12); dir.writeUInt32BE(sum, p + 16); const w = pad(Buffer.from(c)); body.push(w); at += w.length; total += q.length; });
dir.write('wOFF', 0, 'latin1'); dir.writeUInt32BE(b.readUInt32BE(0), 4); dir.writeUInt32BE(at, 8); dir.writeUInt16BE(tags.length, 12); dir.writeUInt32BE(total, 16); dir.writeUInt16BE(1, 20);
fs.writeFileSync(out, Buffer.concat([dir, ...body])); console.log(out, Math.round(at / 1024) + ' KB', keep.size, 'glyphs');
