// ---------- texture library: finds block and item looks inside the game's jar and the mods' jars, only as they are needed ----------
/** Model names to try for a reference. Before 1.13 "mod:thing" in a blockstate meant models/block/thing. */
const modelKeys = (ref) => { const k = nsPath(ref), i = k.indexOf(':'); return i > 0 && !/^(block|item)\//.test(k.slice(i + 1)) ? [k.slice(0, i + 1) + 'block/' + k.slice(i + 1), k] : [k]; };
/** Texture names to try: 1.12 mods still say "blocks/stone" where the game now has "block/stone". */
const textureKeys = (ref) => { const k = nsPath(ref); return /^(blocks|items)\//.test(k) ? [k.replace(/^(block|item)s\//, '$1/'), k] : [k]; };
const looseJSON = (t) => { try { return JSON.parse(t); } catch (e) { try { return JSON.parse(t.replace(/^\uFEFF/, '').replace(/^\s*\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '').replace(/,(\s*[}\]])/g, '$1')); } catch (_) { return null; } } };

/** One texture as size x size pixels: { d, flags, rgb }. flags: 1 opaque, 2 translucent. rgb is its average colour. */
function texturePixels(im, size, g, canvas) {
  let glassy = null; const w = im.width, h = Math.min(w, im.height);
  if (w > size) { const q = canvas(w, h).getContext('2d', { willReadFrequently: true }); q.drawImage(im, 0, 0); const a = q.getImageData(0, 0, w, h).data; let m = 0; for (let j = 3; j < a.length; j += 4) if (a[j] > 8 && a[j] < 250) m++; glassy = m > (w * h) / 20; } // shrinking blurs edges, so judge see-through textures by the original
  g.clearRect(0, 0, size, size); g.imageSmoothingEnabled = w > size; g.drawImage(im, 0, 0, w, h, 0, 0, size, size); im.close(); const d = g.getImageData(0, 0, size, size).data; let r = 0, gg = 0, b = 0, n = 0, semi = 0, hole = 0;
  for (let q = 0; q < d.length; q += 4) { const a = d[q + 3]; if (a > 8) { r += d[q]; gg += d[q + 1]; b += d[q + 2]; n++; if (a < 250) semi++; } else hole++; } if (n) { r /= n; gg /= n; b /= n; if (hole) for (let q = 0; q < d.length; q += 4) if (d[q + 3] <= 8) { d[q] = r; d[q + 1] = gg; d[q + 2] = b; } }
  return { d, flags: (!semi && !hole ? 1 : 0) | ((glassy ?? semi > d.length / 4 / 20) ? 2 : 0), rgb: (Math.round(r) << 16) | (Math.round(gg) << 8) | Math.round(b) };
}

class Library {
  constructor(size = 16) { this.at = new Map(); this.size = size; this.sent = { m: new Set(), t: new Set() }; this.jars = 0; this.text = new Map(); }
  /** sources: jars and loose files under assets/. Later ones win. */
  async open(sources) {
    let i = 0; const got = []; const lane = async () => { while (i < sources.length) { const k = i++, s = sources[k]; try { got[k] = /\.(jar|zip)$/i.test(s.path) ? await openZip(s.file.url ? { ...s.file, direct: true } : s.file, true) : [s]; if (got[k].length) this.jars++; } catch (e) { got[k] = []; } } };
    await Promise.all([lane(), lane(), lane(), lane()]);
    for (const l of got) for (const e of l || []) { const m = /(?:^|\/)assets\/([^/]+)\/(blockstates|models|textures|items)\/(.+)\.(json|png)$/.exec(e.path); if (!m || (m[2] === 'textures') !== (m[4] === 'png') || (m[2] === 'textures' && /^(gui|entity|entity_icon|particle|mob_effect|environment|font|misc|colormap)\//.test(m[3]))) continue; e.path = ''; this.at.set(m[2][0] + (m[2] === 'items' ? 'd' : '') + '|' + (m[1] === 'minecraft' ? '' : m[1] + ':') + m[3], e); }
    return { jars: this.jars, files: this.at.size };
  }
  has(k) { return this.at.has(k); }
  async json(k) { if (this.text.has(k)) return this.text.get(k); const e = this.at.get(k), t = e ? TD.decode(await readEntry(e).catch(() => new Uint8Array(0))) : null, o = [t, t && looseJSON(t)]; if (this.text.size > 6000) this.text.clear(); this.text.set(k, o); return o; }
  first(kind, keys) { return keys.find((k) => this.at.has(kind + '|' + k)); }
  /** Everything the given blocks need that was not handed out before. */
  async blocks(names, known) {
    const out = { states: {}, models: {}, tex: {}, none: [] }, want = new Set(), seen = new Set(), S = this.sent; for (const k of known || []) S.t.add(k);
    const texture = (r) => { if (r && typeof r === 'object') r = r.sprite; if (typeof r !== 'string' || r[0] === '#' || !r) return; const k = this.first('t', textureKeys(r)); if (k && !S.t.has(k)) want.add(k); };
    const model = async (ref) => { const k = typeof ref === 'string' && !/builtin\//.test(ref) && this.first('m', modelKeys(ref)); if (!k || seen.has(k)) return; seen.add(k); const [t, j] = await this.json('m|' + k); if (!j) return; if (!S.m.has(k)) { S.m.add(k); out.models[k] = JSON.stringify(j); } await visit(j, 0); };
    const visit = async (o, depth) => { if (!o || typeof o !== 'object' || depth > 8) return; if (Array.isArray(o)) { for (const x of o) await visit(x, depth + 1); return; } for (const k in o) { const v = o[k]; if (k === 'elements' || k === 'display' || k === 'when') continue; if ((k === 'parent' || k === 'model') && typeof v === 'string') await model(v); else if (k === 'textures' && v && typeof v === 'object') for (const t of Object.values(v)) texture(t); else if (v && typeof v === 'object') await visit(v, depth + 1); } };
    let at = 0; await Promise.all(Array.from({ length: 16 }, async () => { while (at < names.length) { const n = names[at++], [, j] = await this.json('b|' + n); if (!j) { out.none.push(n); continue; } out.states[n] = JSON.stringify(j); await visit(j, 0); } }));
    const l = [...want]; let i = 0; await Promise.all(Array.from({ length: 16 }, async () => { while (i < l.length) { const k = l[i++]; try { out.tex[k] = await this.png(k); S.t.add(k); } catch (e) { /* a broken picture leaves the plain look */ } } })); return out;
  }
  bitmap(k) { return readEntry(this.at.get('t|' + k)).then((b) => createImageBitmap(new Blob([b], { type: 'image/png' }), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' })); }
  async png(k) { const im = await this.bitmap(k), c = (w, h) => new OffscreenCanvas(w, h), g = c(this.size, this.size).getContext('2d', { willReadFrequently: true }); return texturePixels(im, this.size, g, c); }

  // ---- item icons ----
  async resolve(ref, depth = 0) { const k = typeof ref === 'string' && this.first('m', modelKeys(ref).concat(nsPath(ref).replace(/^([^:]+:)?/, '$1item/'))); if (!k || depth > 12) return null; const [, j] = await this.json('m|' + k); if (!j) return null; const p = j.parent && !/builtin\//.test(j.parent) ? await this.resolve(j.parent, depth + 1) : null, flat = /builtin\/generated/.test(j.parent || '') || (p && p.flat); return { textures: { ...(p && p.textures), ...j.textures }, elements: j.elements || (p && p.elements), flat }; }
  /** The icon the inventory shows, 32 x 32, or null when this item has no model. */
  async icon(id) {
    const i = id.indexOf(':'), ns = i > 0 ? id.slice(0, i + 1) : '', n = id.slice(i + 1); let m = null;
    const [, def] = await this.json('id|' + id); if (def) { const find = (o) => { if (!o || typeof o !== 'object') return null; if (typeof o.model === 'string') return o.model; for (const k of ['model', 'fallback', 'on_false', 'models', 'entries', 'cases', 'on_true', 'base']) { const v = o[k]; for (const x of Array.isArray(v) ? v : [v]) { const r = find(x); if (r) return r; } } return null; }, ref = find(def); if (ref) m = await this.resolve(ref); }
    m ||= await this.resolve(ns + 'item/' + n); const tex = (m && m.textures) || {}, deref = (r) => { for (let k = 0; k < 12 && r; k++) { if (typeof r === 'object') { r = r.sprite; continue; } if (r[0] === '#') r = tex[r.slice(1)]; else break; } return typeof r === 'string' ? this.first('t', textureKeys(r)) : null; }, cv = new OffscreenCanvas(32, 32), g = cv.getContext('2d'); g.imageSmoothingEnabled = false; const pics = new Map(), pic = async (k) => { if (!pics.has(k)) pics.set(k, await this.bitmap(k).catch(() => null)); return pics.get(k); }, tint = /grass|fern|vine|leaves|lily/.test(n) && !/grass_block/.test(n) || n === 'grass_block';
    const flatKey = (m && !m.elements ? [0, 1, 2, 3].map((k) => deref(tex['layer' + k])).filter(Boolean) : []); let any = false;
    if (!flatKey.length && !(m && m.elements)) for (const k of [ns + 'item/' + n, ns + 'items/' + n, ns + 'block/' + n, ns + 'blocks/' + n]) if (this.at.has('t|' + k)) { flatKey.push(k); break; }
    if (!flatKey.length && !(m && m.elements) && tex.particle) { const k = deref(tex.particle); if (k) flatKey.push(k); }
    for (const k of flatKey) { const im = await pic(k); if (!im) continue; const s = Math.min(im.width, im.height); g.drawImage(im, 0, 0, s, s, 0, 0, 32, 32); any = true; if (tint && k === flatKey[0] && /grass|fern|vine|leaves|lily/.test(k)) { g.globalCompositeOperation = 'multiply'; g.fillStyle = '#7cbd6b'; g.fillRect(0, 0, 32, 32); g.globalCompositeOperation = 'destination-in'; g.drawImage(im, 0, 0, s, s, 0, 0, 32, 32); g.globalCompositeOperation = 'source-over'; } }
    if (!any && m && m.elements) {
      // The game's own view of block items: turned 45 degrees and looked at from 30 degrees above.
      const c = Math.SQRT1_2, sp = 0.5, cp = 0.866, at = (x, y, z) => { x = (x - 8) / 16; y = (y - 8) / 16; z = (z - 8) / 16; const a = -(x + z) * c, b = (x - z) * c; return [16 + a * 20, 16 - (y * cp - b * sp) * 20, b * cp + y * sp]; }, faces = [];
      for (const e of m.elements.slice(0, 60)) for (const d of ['up', 'south', 'east', 'north', 'west', 'down']) { const f = e.faces && e.faces[d]; if (!f) continue; const k = deref(f.texture); if (!k) continue; const D = DIDX[d], b = [...e.from, ...e.to], P = [0, 1, 2, 3].map((q) => { let v = [0, 1, 2].map((a) => b[FACE_XYZ[D][q * 3 + a]]); const r = e.rotation; if (r && r.axis) { const o = r.origin || [8, 8, 8]; v = rotV(v.map((x, a) => x - o[a]), r.axis, r.angle || 0).map((x, a) => x + o[a]); } return at(...v); }), uv = f.uv || defaultUV(D, e.from, e.to); const area = (P[1][0] - P[0][0]) * (P[2][1] - P[0][1]) - (P[1][1] - P[0][1]) * (P[2][0] - P[0][0]); if (area >= -0.01) continue; faces.push({ k, P, uv, rot: (f.rotation || 0) / 90, t: f.tintindex >= 0 && tint, sh: d === 'up' ? 1 : d === 'south' || d === 'north' ? 0.8 : 0.62, z: (P[0][2] + P[2][2]) / 2 }); }
      faces.sort((a, b) => a.z - b.z);
      for (const f of faces) { const im = await pic(f.k); if (!im) continue; const s = Math.min(im.width, im.height) / 16, u = [Math.min(f.uv[0], f.uv[2]) * s, Math.min(f.uv[1], f.uv[3]) * s], w = Math.max(1, Math.abs(f.uv[2] - f.uv[0]) * s), h = Math.max(1, Math.abs(f.uv[3] - f.uv[1]) * s), t = new OffscreenCanvas(Math.ceil(w), Math.ceil(h)), q = t.getContext('2d'); q.drawImage(im, u[0], u[1], w, h, 0, 0, t.width, t.height); q.globalCompositeOperation = 'source-atop'; if (f.t) { q.globalCompositeOperation = 'multiply'; q.fillStyle = '#7cbd6b'; q.fillRect(0, 0, t.width, t.height); q.globalCompositeOperation = 'destination-in'; q.drawImage(im, u[0], u[1], w, h, 0, 0, t.width, t.height); q.globalCompositeOperation = 'source-atop'; } q.fillStyle = `rgba(0,0,0,${1 - f.sh})`; q.fillRect(0, 0, t.width, t.height);
        const R = f.rot & 3, A = f.P[(4 - R) & 3], B = f.P[(5 - R) & 3], C = f.P[(7 - R) & 3]; g.setTransform((C[0] - A[0]) / t.width, (C[1] - A[1]) / t.width, (B[0] - A[0]) / t.height, (B[1] - A[1]) / t.height, A[0], A[1]); g.drawImage(t, 0, 0, t.width + 0.02, t.height + 0.02); any = true; }
    }
    for (const p of pics.values()) if (p) p.close(); return any ? cv.transferToImageBitmap() : null;
  }
}
