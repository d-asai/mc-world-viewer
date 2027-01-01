// ---------- video files and camera flights ----------
/** Camera flight through points { x, y, z, yaw, pitch }. at(t) gives the view at 0 to 1: one steady speed with a soft start and end, and smooth curves between the points. */
class Flight {
  constructor(points) {
    const turn = 2 * Math.PI; let last = null; this.p = points.map((q) => { let yaw = q.yaw; if (last !== null) yaw = last + ((((yaw - last) % turn) + turn * 1.5) % turn) - turn / 2; last = yaw; return [q.x, q.y, q.z, yaw, q.pitch]; }); // always the short way round
    this.k = [0]; for (let i = 1; i < this.p.length; i++) { const a = this.p[i - 1], b = this.p[i]; this.k.push(this.k[i - 1] + Math.max(0.01, Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), Math.hypot(b[3] - a[3], b[4] - a[4]) * 20)); }
  }
  static ease(t, r = 0.12) { const v = 1 / (1 - r); return t < r ? (v * t * t) / (2 * r) : t > 1 - r ? 1 - (v * (1 - t) ** 2) / (2 * r) : v * (t - r / 2); }
  at(t) {
    const P = this.p, K = this.k, n = P.length; if (n < 2) { const [x, y, z, yaw, pitch] = P[0]; return { x, y, z, yaw, pitch }; } const u = Flight.ease(Math.max(0, Math.min(1, t))) * K[n - 1]; let i = 0; while (i < n - 2 && u > K[i + 1]) i++; const h = K[i + 1] - K[i], s = (u - K[i]) / h;
    const slope = (j, a) => (j <= 0 ? (P[1][a] - P[0][a]) / (K[1] - K[0]) : j >= n - 1 ? (P[n - 1][a] - P[n - 2][a]) / (K[n - 1] - K[n - 2]) : (((P[j][a] - P[j - 1][a]) / (K[j] - K[j - 1])) * (K[j + 1] - K[j]) + ((P[j + 1][a] - P[j][a]) / (K[j + 1] - K[j])) * (K[j] - K[j - 1])) / (K[j + 1] - K[j - 1]));
    const o = [0, 1, 2, 3, 4].map((a) => { const s2 = s * s, s3 = s2 * s; return (2 * s3 - 3 * s2 + 1) * P[i][a] + (s3 - 2 * s2 + s) * h * slope(i, a) + (3 * s2 - 2 * s3) * P[i + 1][a] + (s3 - s2) * h * slope(i + 1, a); }); return { x: o[0], y: o[1], z: o[2], yaw: o[3], pitch: Math.max(-1.55, Math.min(1.55, o[4])) };
  }
}

/** Puts encoded pictures into an .mp4 file. frames: [{ data, key, t }] in the order they were made, t = number of the picture. */
function mp4File({ w, h, fps, codec, extra, frames }) {
  const SCALE = 90000, step = SCALE / fps, n = frames.length, cat = (l) => { const o = new Uint8Array(l.reduce((a, b) => a + b.length, 0)); let p = 0; for (const b of l) { o.set(b, p); p += b.length; } return o; }, u32 = (...v) => { const o = new Uint8Array(v.length * 4), d = new DataView(o.buffer); v.forEach((x, i) => d.setUint32(i * 4, x >>> 0)); return o; }, u16 = (...v) => { const o = new Uint8Array(v.length * 2), d = new DataView(o.buffer); v.forEach((x, i) => d.setUint16(i * 2, x)); return o; }, txt = (s) => new TextEncoder().encode(s), zero = (k) => new Uint8Array(k);
  const box = (t, ...b) => { const c = cat(b); return cat([u32(c.length + 8), txt(t), c]); }, full = (t, v, f, ...b) => box(t, u32((v << 24) | f), ...b), M = u32(0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000), long = Math.round(n * step), lag = frames.map((f, i) => Math.round((f.t - i) * step)), avc = codec.startsWith('avc1');
  const entry = (...b) => box(avc ? 'avc1' : 'vp09', zero(6), u16(1), zero(16), u16(w, h), u32(0x480000, 0x480000, 0), u16(1), zero(32), u16(24, 0xffff), ...b), runs = (l) => { const o = []; for (const v of l) { const e = o[o.length - 1]; e && e[1] === v ? e[0]++ : o.push([1, v]); } return o; }, keys = frames.map((f, i) => (f.key ? i + 1 : 0)).filter(Boolean);
  const config = avc ? box('avcC', extra) : full('vpcC', 1, 0, new Uint8Array([+codec.split('.')[1], +codec.split('.')[2], 0x82, 1, 1, 1, 0, 0])), late = runs(lag), moov = (from) => box('moov', full('mvhd', 0, 0, u32(0, 0, SCALE, long, 0x10000), u16(0x100, 0), zero(8), M, zero(24), u32(2)),
    box('trak', full('tkhd', 0, 3, u32(0, 0, 1, 0, long, 0, 0), zero(8), M, u32(w * 65536, h * 65536)), box('mdia', full('mdhd', 0, 0, u32(0, 0, SCALE, long), u16(0x55c4, 0)), full('hdlr', 0, 0, u32(0), txt('vide'), zero(12), txt('Video\0')),
      box('minf', full('vmhd', 0, 1, zero(8)), box('dinf', full('dref', 0, 0, u32(1), full('url ', 0, 1))), box('stbl', full('stsd', 0, 0, u32(1), entry(config)), full('stts', 0, 0, u32(1, n, step)), ...(late.length > 1 || late[0][1] ? [full('ctts', 1, 0, u32(late.length, ...late.flat()))] : []), full('stss', 0, 0, u32(keys.length, ...keys)), full('stsc', 0, 0, u32(1, 1, n, 1)), full('stsz', 0, 0, u32(0, n), sizes()), full('stco', 0, 0, u32(1, from)))))));
  function sizes() { const o = new Uint8Array(n * 4), d = new DataView(o.buffer); frames.forEach((f, i) => d.setUint32(i * 4, f.data.length)); return o; }
  const head = box('ftyp', txt('isom'), u32(512), txt(avc ? 'isomiso2avc1mp41' : 'isomiso2mp41')), size = moov(0).length, body = frames.reduce((a, f) => a + f.data.length, 0); if (body > 4e9) throw new Error('That video is too long for one file. Make it shorter or smaller.'); return [head, moov(head.length + size + 8), u32(body + 8), txt('mdat'), ...frames.map((f) => f.data)];
}
/** Turns pictures into a video. add(canvas) takes the next one; finish() gives the parts of the file. */
async function videoMaker(w, h, fps) {
  if (typeof VideoEncoder === 'undefined') throw new Error('This browser cannot make videos. Use the Windows app, Chrome or Edge.'); const rate = Math.round(w * h * fps * 0.14), level = w * h > 3e6 || (w * h > 2.1e6 && fps > 30) ? '34' : w * h * fps > 7e7 ? '2a' : '28'; let config = null;
  for (const codec of [`avc1.6400${level}`, `avc1.4d00${level}`, `avc1.42e0${level}`, 'vp09.00.51.08']) { const c = { codec, width: w, height: h, bitrate: rate, framerate: fps, latencyMode: 'quality', ...(codec.startsWith('avc') ? { avc: { format: 'avc' } } : {}) }; if (await VideoEncoder.isConfigSupported(c).then((r) => r.supported, () => false)) { config = c; break; } }
  if (!config) throw new Error('This computer cannot make a video of that size. Choose a smaller one.'); const frames = []; let bad = null, extra = null, n = 0; const enc = new VideoEncoder({ error: (e) => { bad = e; }, output: (c, meta) => { const data = new Uint8Array(c.byteLength); c.copyTo(data); const d = meta && meta.decoderConfig && meta.decoderConfig.description; if (d && !extra) extra = new Uint8Array(ArrayBuffer.isView(d) ? d.buffer.slice(d.byteOffset, d.byteOffset + d.byteLength) : d.slice(0)); frames.push({ data, key: c.type === 'key', t: Math.round((c.timestamp * fps) / 1e6) }); } }); enc.configure(config);
  return {
    get count() { return n; }, async add(canvas) { if (bad) throw bad; const f = new VideoFrame(canvas, { timestamp: Math.round((n * 1e6) / fps), duration: Math.round(1e6 / fps) }); enc.encode(f, { keyFrame: n % (fps * 2) === 0 }); f.close(); n++; while (enc.encodeQueueSize > 6 && !bad) await new Promise((r) => setTimeout(r, 2)); },
    async finish() { await enc.flush(); enc.close(); if (bad) throw bad; if (config.codec.startsWith('avc') && !extra) throw new Error('The video could not be made.'); return mp4File({ w, h, fps, codec: config.codec, extra, frames }); }, stop() { try { enc.close(); } catch (e) { /* already closed */ } },
  };
}
