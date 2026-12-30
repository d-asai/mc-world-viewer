// ---------- binary readers: inflate, LZ4, NBT, Java serialization ----------
const TD = new TextDecoder();

/** Tolerant pure-JS inflate. Used only when the native decompressor rejects a stream (truncated or padded data). */
const inflateRaw = (() => {
  const LB = [3,4,5,6,7,8,9,10,11,13,15,17,19,23,27,31,35,43,51,59,67,83,99,115,131,163,195,227,258];
  const LX = [0,0,0,0,0,0,0,0,1,1,1,1,2,2,2,2,3,3,3,3,4,4,4,4,5,5,5,5,0];
  const DB = [1,2,3,4,5,7,9,13,17,25,33,49,65,97,129,193,257,385,513,769,1025,1537,2049,3073,4097,6145,8193,12289,16385,24577];
  const DX = [0,0,0,0,1,1,2,2,3,3,4,4,5,5,6,6,7,7,8,8,9,9,10,10,11,11,12,12,13,13];
  const ORD = [16,17,18,0,8,7,9,6,10,5,11,4,12,3,13,2,14,1,15];
  const table = (lens) => {
    const count = new Uint16Array(16), sym = new Uint16Array(lens.length), offs = new Uint16Array(16);
    for (const l of lens) count[l]++;
    count[0] = 0;
    for (let i = 1; i < 16; i++) offs[i] = offs[i - 1] + count[i - 1];
    lens.forEach((l, i) => { if (l) sym[offs[l]++] = i; });
    return { count, sym };
  };
  let fixed;
  return (src, pos = 0) => {
    let out = new Uint8Array(Math.max(1024, src.length * 6)), n = 0, bits = 0, nb = 0;
    const need = (k) => { if (n + k > out.length) { const o = new Uint8Array(Math.max(out.length * 2, n + k)); o.set(out); out = o; } };
    const get = (k) => {
      while (nb < k) { if (pos >= src.length) throw 0; bits |= src[pos++] << nb; nb += 8; }
      const v = bits & ((1 << k) - 1); bits >>>= k; nb -= k; return v;
    };
    const dec = (h) => {
      let code = 0, first = 0, idx = 0;
      for (let l = 1; l < 16; l++) {
        code |= get(1); const c = h.count[l];
        if (code - c < first) return h.sym[idx + (code - first)];
        idx += c; first = (first + c) << 1; code <<= 1;
      }
      throw 0;
    };
    try {
      for (let last = 0; !last;) {
        last = get(1); const type = get(2);
        if (type === 0) {
          bits = nb = 0; const len = src[pos] | (src[pos + 1] << 8); pos += 4;
          if (!(len >= 0)) throw 0;
          const part = src.subarray(pos, pos + len); need(part.length); out.set(part, n); n += part.length; pos += len;
          if (part.length < len) throw 0;
          continue;
        }
        if (type === 3) throw 0;
        let lt, dt;
        if (type === 1) {
          if (!fixed) { const a = Array(288); for (let i = 0; i < 288; i++) a[i] = i < 144 ? 8 : i < 256 ? 9 : i < 280 ? 7 : 8; fixed = [table(a), table(Array(30).fill(5))]; }
          [lt, dt] = fixed;
        } else {
          const nl = get(5) + 257, nd = get(5) + 1, nc = get(4) + 4, cl = Array(19).fill(0);
          for (let i = 0; i < nc; i++) cl[ORD[i]] = get(3);
          const ct = table(cl), ls = [];
          while (ls.length < nl + nd) {
            const s = dec(ct);
            if (s < 16) ls.push(s);
            else { const v = s === 16 ? ls[ls.length - 1] : 0; let r = s === 16 ? 3 + get(2) : s === 17 ? 3 + get(3) : 11 + get(7); while (r--) ls.push(v); }
          }
          lt = table(ls.slice(0, nl)); dt = table(ls.slice(nl, nl + nd));
        }
        for (;;) {
          let s = dec(lt);
          if (s < 256) { need(1); out[n++] = s; } else if (s === 256) break;
          else {
            s -= 257; const len = LB[s] + get(LX[s]), d = dec(dt), dist = DB[d] + get(DX[d]);
            if (dist > n) throw 0;
            need(len); for (let i = 0; i < len; i++, n++) out[n] = out[n - dist];
          }
        }
      }
    } catch (e) { if (e !== 0) throw e; }
    return out.subarray(0, n);
  };
})();

function concatBytes(parts, total) {
  if (parts.length === 1) return parts[0];
  const o = new Uint8Array(total); let p = 0;
  for (const c of parts) { o.set(c, p); p += c.length; }
  return o;
}
async function readStream(stream, limit = Infinity) {
  const rd = stream.getReader(), parts = []; let n = 0;
  for (;;) {
    const { done, value } = await rd.read();
    if (done) break;
    parts.push(value); n += value.length;
    if (n >= limit) { rd.cancel().catch(() => {}); break; }
  }
  return concatBytes(parts, n);
}
async function nativeInflate(u8, fmt) {
  const ds = new DecompressionStream(fmt), w = ds.writable.getWriter();
  w.write(u8).catch(() => {}); w.close().catch(() => {});
  return readStream(ds.readable);
}
async function gunzip(u8) {
  try { return await nativeInflate(u8, 'gzip'); } catch (e) {
    let p = 10; const f = u8[3];
    if (f & 4) p += 2 + (u8[p] | (u8[p + 1] << 8));
    if (f & 8) { while (u8[p++]); }
    if (f & 16) { while (u8[p++]); }
    if (f & 2) p += 2;
    return inflateRaw(u8, p);
  }
}
async function unzlib(u8) { try { return await nativeInflate(u8, 'deflate'); } catch (e) { return inflateRaw(u8, 2); } }
/** Decompress by sniffing the header; returns the input if it is not compressed. */
async function autoInflate(u8) {
  if (u8[0] === 0x1f && u8[1] === 0x8b) return gunzip(u8);
  if ((u8[0] & 15) === 8 && ((u8[0] << 8) | u8[1]) % 31 === 0) return unzlib(u8);
  return u8;
}

/** lz4-java "LZ4Block" framing, as written by region-file-compression=lz4 (24w04a+). */
function unlz4(src) {
  const dv = new DataView(src.buffer, src.byteOffset, src.length), parts = []; let p = 0, total = 0;
  while (p + 21 <= src.length) {
    if (TD.decode(src.subarray(p, p + 8)) !== 'LZ4Block') throw new Error('Bad LZ4 block');
    const method = src[p + 8] & 0xf0, cl = dv.getInt32(p + 9, true), ol = dv.getInt32(p + 13, true); p += 21;
    if (!ol) break;
    if (method === 0x10) parts.push(src.subarray(p, p + ol));
    else {
      const o = new Uint8Array(ol), end = p + cl; let i = p, n = 0;
      while (i < end) {
        const t = src[i++]; let l = t >> 4, b;
        if (l === 15) do { b = src[i++]; l += b; } while (b === 255);
        o.set(src.subarray(i, i + l), n); i += l; n += l;
        if (i >= end) break;
        const d = src[i] | (src[i + 1] << 8); i += 2; l = t & 15;
        if (l === 15) do { b = src[i++]; l += b; } while (b === 255);
        for (l += 4; l--; n++) o[n] = o[n - d];
      }
      parts.push(o);
    }
    p += cl; total += ol;
  }
  return concatBytes(parts, total);
}

/** Big-endian long[] viewed as 32-bit halves, so block states unpack without BigInt. */
class LongArr {
  constructor(dv, off, n) { this.dv = dv; this.off = off; this.length = n; }
  hi(i) { return this.dv.getUint32(this.off + i * 8); }
  lo(i) { return this.dv.getUint32(this.off + i * 8 + 4); }
}

class NBT {
  constructor(u8, skip) { this.b = u8; this.dv = new DataView(u8.buffer, u8.byteOffset, u8.length); this.p = 0; this.skipNames = skip; }
  static parse(u8, skip) {
    const r = new NBT(u8, skip), t = r.b[r.p++];
    if (t !== 10) throw new Error('Not NBT data');
    r.str(); return r.val(10);
  }
  str() {
    const n = this.dv.getUint16(this.p), s = this.p + 2, e = s + n; this.p = e;
    if (n < 24) { let o = ''; for (let i = s; i < e; i++) { const c = this.b[i]; if (c > 127) return TD.decode(this.b.subarray(s, e)); o += String.fromCharCode(c); } return o; }
    return TD.decode(this.b.subarray(s, e));
  }
  val(t) {
    const dv = this.dv; let p = this.p;
    switch (t) {
      case 1: this.p++; return dv.getInt8(p);
      case 2: this.p += 2; return dv.getInt16(p);
      case 3: this.p += 4; return dv.getInt32(p);
      case 4: this.p += 8; return dv.getBigInt64(p);
      case 5: this.p += 4; return dv.getFloat32(p);
      case 6: this.p += 8; return dv.getFloat64(p);
      case 7: { const n = dv.getInt32(p); this.p = p + 4 + n; return this.b.subarray(p + 4, p + 4 + n); }
      case 8: return this.str();
      case 9: {
        const et = this.b[p], n = dv.getInt32(p + 1), a = []; this.p = p + 5;
        for (let i = 0; i < n; i++) {
          const v = this.val(et);
          // 1.21.5+ writes mixed-type lists as compounds with a single "" key.
          a.push(et === 10 && v[''] !== undefined ? v[''] : v);
        }
        return a;
      }
      case 10: {
        const o = {};
        for (;;) {
          const et = this.b[this.p++];
          if (!et) return o;
          const k = this.str();
          if (this.skipNames && this.skipNames.has(k)) this.skip(et); else o[k] = this.val(et);
        }
      }
      case 11: { const n = dv.getInt32(p), a = new Int32Array(n); for (let i = 0; i < n; i++) a[i] = dv.getInt32(p + 4 + i * 4); this.p = p + 4 + n * 4; return a; }
      case 12: { const n = dv.getInt32(p); this.p = p + 4 + n * 8; if (this.p > this.b.length) throw new Error('Truncated NBT'); return new LongArr(dv, p + 4, n); }
    }
    throw new Error('Bad NBT tag ' + t);
  }
  skip(t) {
    const F = [0, 1, 2, 4, 8, 4, 8];
    if (t < 7) this.p += F[t];
    else if (t === 7) this.p += 4 + this.dv.getInt32(this.p);
    else if (t === 8) this.p += 2 + this.dv.getUint16(this.p);
    else if (t === 11) this.p += 4 + 4 * this.dv.getInt32(this.p);
    else if (t === 12) this.p += 4 + 8 * this.dv.getInt32(this.p);
    else if (t === 9) {
      const et = this.b[this.p], n = this.dv.getInt32(this.p + 1); this.p += 5;
      if (et < 7) this.p += F[et] * Math.max(0, n); else for (let i = 0; i < n; i++) this.skip(et);
    } else if (t === 10) {
      for (;;) { const et = this.b[this.p++]; if (!et) return; this.p += 2 + this.dv.getUint16(this.p); this.skip(et); }
    } else throw new Error('Bad NBT tag ' + t);
  }
}

/** Minimal java.io.ObjectInputStream reader: enough for Classic's serialized Level object. */
function readJavaObject(u8, p = 0) {
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.length), handles = [];
  if (dv.getUint16(p) !== 0xaced) throw new Error('Not a Java object stream');
  p += 4;
  const utf = () => { const n = dv.getUint16(p); p += 2 + n; return TD.decode(u8.subarray(p - n, p)); };
  const prim = {
    B: () => dv.getInt8(p++), Z: () => !!u8[p++], S: () => dv.getInt16((p += 2) - 2), C: () => dv.getUint16((p += 2) - 2),
    I: () => dv.getInt32((p += 4) - 4), F: () => dv.getFloat32((p += 4) - 4), J: () => dv.getBigInt64((p += 8) - 8), D: () => dv.getFloat64((p += 8) - 8),
  };
  const classDesc = () => {
    const t = u8[p++];
    if (t === 0x70) return null;
    if (t === 0x71) { p += 4; return handles[dv.getInt32(p - 4) - 0x7e0000]; }
    if (t !== 0x72) throw new Error('Bad class descriptor');
    const d = { name: utf(), fields: [] }; p += 8; handles.push(d); d.flags = u8[p++];
    for (let n = prim.S(); n > 0; n--) { const ty = String.fromCharCode(u8[p++]), nm = utf(); if (ty === 'L' || ty === '[') content(); d.fields.push([ty, nm]); }
    annotation(); d.sup = classDesc(); return d;
  };
  const annotation = () => { const a = []; while (u8[p] !== 0x78) a.push(content()); p++; return a; };
  const content = () => {
    const t = u8[p++];
    switch (t) {
      case 0x70: return null;
      case 0x71: p += 4; return handles[dv.getInt32(p - 4) - 0x7e0000];
      case 0x74: { const s = utf(); handles.push(s); return s; }
      case 0x77: { const n = u8[p++]; p += n; return u8.subarray(p - n, p); }
      case 0x7a: { const n = prim.I(); p += n; return u8.subarray(p - n, p); }
      case 0x72: p--; return classDesc();
      case 0x76: { const d = classDesc(); handles.push(d); return d; }
      case 0x7e: { const d = classDesc(), i = handles.push(null) - 1; return (handles[i] = { enum: d.name, value: content() }); }
      case 0x75: {
        const d = classDesc(), i = handles.push(null) - 1, n = prim.I(), et = d.name[1];
        if (et === 'B') { p += n; return (handles[i] = u8.subarray(p - n, p)); }
        const a = (handles[i] = []); for (let k = 0; k < n; k++) a.push(prim[et] ? prim[et]() : content());
        return a;
      }
      case 0x73: {
        const d = classDesc(), o = {}; handles.push(o);
        const chain = []; for (let c = d; c; c = c.sup) chain.unshift(c);
        for (const c of chain) {
          if (c.flags & 2) { for (const [ty, nm] of c.fields) o[nm] = prim[ty] ? prim[ty]() : content(); if (c.flags & 1) o.$data = annotation(); } // whatever the class wrote by hand after its fields
          else if (c.flags & 4) o.$data = annotation();
        }
        return o;
      }
    }
    throw new Error('Unsupported Java stream tag 0x' + t.toString(16));
  };
  return content();
}
