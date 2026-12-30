// ---------- sign text: component parsing (worker) and drawing (page) ----------
const NAMED = { black: '#000000', dark_blue: '#0000aa', dark_green: '#00aa00', dark_aqua: '#00aaaa', dark_red: '#aa0000', dark_purple: '#aa00aa', gold: '#ffaa00', gray: '#aaaaaa', dark_gray: '#555555', blue: '#5555ff', green: '#55ff55', aqua: '#55ffff', red: '#ff5555', light_purple: '#ff55ff', yellow: '#ffff55', white: '#ffffff' };
const SIGN_DYE = { white: 0xffffff, orange: 0xff681f, magenta: 0xff00ff, light_blue: 0x9ac0cd, yellow: 0xffff00, lime: 0xbfff00, pink: 0xff69b4, gray: 0x808080, light_gray: 0xd3d3d3, cyan: 0x00ffff, purple: 0xa020f0, blue: 0x0000ff, brown: 0x8b4513, green: 0x00ff00, red: 0xff0000, black: 0 };

/** One line of sign text in any form saves have used -> [{ t, c, b, i, u, s }] (c = its own colour, if set). */
function textRuns(src) {
  if (typeof src === 'string' && /^\s*[[{"]|^null$/.test(src)) try { src = JSON.parse(src); } catch (e) { /* plain text from before 1.8 */ }
  const out = [], codes = Object.values(NAMED);
  const add = (t, st) => { // section-sign codes switch style part way through a string
    const parts = String(t).split(/§(.)/); let s = st;
    parts.forEach((p, k) => { if (k & 1) { const h = '0123456789abcdef'.indexOf(p.toLowerCase()), f = { l: 'b', o: 'i', n: 'u', m: 's' }[p.toLowerCase()]; s = h >= 0 ? { c: codes[h] } : f ? { ...s, [f]: 1 } : p.toLowerCase() === 'r' ? st : s; } else if (p) out.push({ t: p.replace(/[\n\r]/g, ' '), ...s }); });
  };
  const walk = (v, st, d) => {
    if (v == null || d > 20) return; if (typeof v !== 'object') return add(v, st); if (Array.isArray(v)) { if (v.length) { const s = typeof v[0] === 'object' ? style(v[0], st) : st; walk(v[0], st, d + 1); for (const x of v.slice(1)) walk(x, s, d + 1); } return; }
    const s = style(v, st), t = v.text ?? v[''] ?? v.fallback ?? v.translate ?? v.keybind ?? (v.selector || (v.score && v.score.name)); if (t !== undefined && t !== '') add(t, s); if (Array.isArray(v.extra)) for (const x of v.extra) walk(x, s, d + 1);
  };
  const style = (v, st) => { const s = { ...st }; if (typeof v.color === 'string') { if (NAMED[v.color]) s.c = NAMED[v.color]; else if (/^#[0-9a-f]{6}$/i.test(v.color)) s.c = v.color; } for (const [k, a] of [['bold', 'b'], ['italic', 'i'], ['underlined', 'u'], ['strikethrough', 's']]) if (v[k] !== undefined) v[k] === true || v[k] === 1 || v[k] === 'true' ? (s[a] = 1) : delete s[a]; return s; };
  walk(src, {}, 0); return out;
}
/** Where the text of a sign goes: [{ x, y, z, nx, nz, w, lines, color, glow, hang }], at most one entry per side. */
function signFaces(id, be) {
  const n = stateName[id]; if (!/_sign$/.test(n)) return [];
  const p = stateProps[id], hang = /_hanging_sign$/.test(n), wall = p.facing !== undefined, a = (wall ? { south: 0, west: 90, north: 180, east: 270 }[p.facing] : (+p.rotation || 0) * 22.5) * Math.PI / 180, nx = -Math.sin(a), nz = Math.cos(a), out = [];
  const sides = be.front_text || be.back_text ? [be.front_text, be.back_text] : [{ messages: [be.Text1, be.Text2, be.Text3, be.Text4], color: be.Color, has_glowing_text: be.GlowingText }];
  sides.forEach((s, k) => {
    if (!s || !Array.isArray(s.messages) || (k && wall && !hang)) return; const lines = s.messages.slice(0, 4).map(textRuns); if (!lines.some((l) => l.some((r) => r.t.trim()))) return;
    const f = k ? -1 : 1, off = (hang ? 1 : wall ? -6.33 : 0.667) / 16 + 0.004; // distance of the board's face from the block's centre
    out.push({ x: be.x + 0.5 + nx * off * f, y: be.y + (hang ? 5 : wall ? 8.333 : 13.333) / 16, z: be.z + 0.5 + nz * off * f, nx: nx * f, nz: nz * f, w: hang ? 96 * 0.0140625 : 1, lines, color: SIGN_DYE[s.color] ?? 0, glow: !!s.has_glowing_text, hang });
  });
  return out;
}

const VS_TEXT = `#version 300 es
precision highp float; layout(location=0) in vec3 p; layout(location=1) in vec2 uv; layout(location=2) in vec4 c; uniform mat4 uVP; out vec2 vUV; out vec4 vC;
void main(){ gl_Position = uVP*vec4(p,1.0); vUV = uv; vC = c; }`;
const FS_TEXT = `#version 300 es
precision highp float; in vec2 vUV; in vec4 vC; uniform sampler2D uTex; out vec4 o;
void main(){ vec4 t = texture(uTex, vUV)*vC.a; if (t.a < 0.02) discard; o = vec4(t.rgb*vC.rgb, t.a); }`;

/** Keeps the nearest signs' text in one atlas. A cell is 96x48 font pixels at double size, the same shape as a sign board. */
class SignText {
  constructor(R) {
    const gl = (this.gl = R.gl); this.R = R; this.P = R.program(VS_TEXT, FS_TEXT); this.CW = 192; this.CH = 96; this.cols = 8; this.rows = 32; this.max = 256; this.range = 64; this.font = null;
    this.cv = document.createElement('canvas'); this.cv.width = this.CW; this.cv.height = this.CH; this.g = this.cv.getContext('2d', { willReadFrequently: true });
    this.vao = gl.createVertexArray(); this.vbo = gl.createBuffer(); gl.bindVertexArray(this.vao); gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo); this.data = new Float32Array(this.max * 36); gl.bufferData(gl.ARRAY_BUFFER, this.data.byteLength, gl.DYNAMIC_DRAW);
    [[3, 0], [2, 12], [4, 20]].forEach(([n, o], i) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, 36, o); });
    const idx = new Uint16Array(this.max * 6); for (let i = 0; i < this.max; i++) idx.set([0, 1, 2, 0, 2, 3].map((v) => v + i * 4), i * 6); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW); gl.bindVertexArray(null); this.reset();
  }
  reset() { this.slots = new Map(); this.free = Array.from({ length: this.max }, (_, i) => this.max - 1 - i); }
  /** Minecraft's own ascii.png when the loaded jar has one; the system font otherwise and for other alphabets. */
  setFont(img) {
    this.font = null; this.reset(); if (!img) return; const k = img.width / 16, c = document.createElement('canvas'); c.width = c.height = img.width; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0); const d = g.getImageData(0, 0, img.width, img.width).data, w = new Uint8Array(256);
    for (let ch = 33; ch < 127; ch++) { let m = 0; for (let y = 0; y < k; y++) for (let x = 0; x < k; x++) if (d[(((ch >> 4) * k + y) * img.width + (ch & 15) * k + x) * 4 + 3] > 8) m = Math.max(m, x + 1); w[ch] = Math.ceil((m / k) * 8) + 1; } w[32] = 4;
    this.font = { c, k, w, tint: new Map() };
  }
  glyphs(color) { const f = this.font; let c = f.tint.get(color); if (c) return c; if (f.tint.size > 40) f.tint.clear(); c = document.createElement('canvas'); c.width = c.height = f.c.width; const g = c.getContext('2d'); g.drawImage(f.c, 0, 0); g.globalCompositeOperation = 'source-in'; g.fillStyle = color; g.fillRect(0, 0, c.width, c.height); f.tint.set(color, c); return c; }
  sys(r) { this.g.font = `${r.i ? 'italic ' : ''}${r.b ? 700 : 500} 8px "Segoe UI", system-ui, sans-serif`; }
  width(r) { let w = 0; for (const ch of r.t) { const q = ch.codePointAt(0); if (this.font && q < 127 && this.font.w[q]) w += this.font.w[q] + (r.b ? 1 : 0); else { this.sys(r); w += this.g.measureText(ch).width; } } return w; }
  run(r, x, y, color) {
    const g = this.g, f = this.font, x0 = x, sheet = f && this.glyphs(color); g.fillStyle = color;
    for (const ch of r.t) { const q = ch.codePointAt(0); if (f && q < 127 && f.w[q]) { if (q > 32) { g.save(); if (r.i) g.transform(1, 0, -0.2, 1, 0.2 * (y + 6), 0); for (let b = 0; b <= (r.b ? 1 : 0); b++) g.drawImage(sheet, (q & 15) * f.k, (q >> 4) * f.k, f.k, f.k, x + b, y, 8, 8); g.restore(); } x += f.w[q] + (r.b ? 1 : 0); } else { this.sys(r); g.textBaseline = 'alphabetic'; g.fillText(ch, x, y + 7); x += g.measureText(ch).width; } }
    if (r.u) g.fillRect(x0, y + 8, x - x0, 1); if (r.s) g.fillRect(x0, y + 3.5, x - x0, 1);
  }
  paint(s, slot) {
    const g = this.g, hex = (c, k) => '#' + [16, 8, 0].map((b) => Math.round(((c >> b) & 255) * k).toString(16).padStart(2, '0')).join(''), dark = s.color === 0 && s.glow ? '#f0ebcc' : hex(s.color, 0.4), base = s.glow ? hex(s.color, 1) : dark, lh = s.hang ? 9 : 10, maxW = s.hang ? 60 : 92;
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, this.CW, this.CH); g.imageSmoothingEnabled = false;
    s.lines.forEach((l, i) => {
      const w = l.reduce((n, r) => n + this.width(r), 0); if (!w) return; const k = Math.min(1, maxW / w); // over-long lines shrink to fit the board
      g.setTransform(2 * k, 0, 0, 2 * k, 96, 48 + (i - 2) * lh * 2 + lh); const draw = (dx, dy, c) => { let x = -w / 2 + dx; for (const r of l) { this.run(r, x, -4 + dy, c || r.c || base); x += this.width(r); } };
      if (s.glow) for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (dx || dy) draw(dx, dy, dark); draw(0, 0);
    });
    const gl = this.gl; gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true); gl.texSubImage2D(gl.TEXTURE_2D, 0, (slot % this.cols) * this.CW, Math.floor(slot / this.cols) * this.CH, gl.RGBA, gl.UNSIGNED_BYTE, this.cv); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  }
  draw(list, env) {
    const gl = this.gl, c = this.R.cam, near = [], r2 = this.range ** 2;
    for (const k of list) if (k.signs && k.d < (this.range + 12) ** 2) for (const s of k.signs) { const x = s.x - c.x, y = s.y - c.y, z = s.z - c.z, d = x * x + y * y + z * z; if (d < r2 && x * s.nx + z * s.nz < 0) near.push([d, s, x, y, z]); }
    if (!near.length) return 0; near.sort((a, b) => a[0] - b[0]); near.length = Math.min(near.length, this.max);
    if (!this.tex) { this.tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, this.tex); gl.texStorage2D(gl.TEXTURE_2D, 4, gl.RGBA8, this.cols * this.CW, this.rows * this.CH); for (const [a, b] of [[gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, a, b); }
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.tex);
    const want = new Set(near.map((n) => n[1])); let fresh = false, o = 0; const missing = near.filter((n) => !this.slots.has(n[1])); if (missing.length > this.free.length) for (const [s, i] of this.slots) if (!want.has(s)) { this.slots.delete(s); this.free.push(i); }
    for (const n of missing) { const i = this.free.pop(); this.slots.set(n[1], i); this.paint(n[1], i); fresh = true; } if (fresh) gl.generateMipmap(gl.TEXTURE_2D);
    const curve = (l) => l / (4 - 3 * l), D = this.data; near.reverse(); // far to near, for blending
    for (const [d, s, x, y, z] of near) {
      const i = this.slots.get(s), u = (i % this.cols) / this.cols, v = Math.floor(i / this.cols) / this.rows, hw = s.w / 2, hh = s.w / 4, rx = s.nz, rz = -s.nx, sk = curve(s.sky / 15) * env.day, bl = curve(s.blk / 15), fade = Math.min(1, (this.range - Math.sqrt(d)) / 12);
      const L = [sk * env.tint[0], sk * env.tint[1], sk * env.tint[2]].map((q, k) => (s.glow ? 1 : (1 - env.bright) * Math.max(q, bl * [1, 0.87, 0.68][k]) + env.bright));
      for (const [a, b] of [[-1, 1], [-1, -1], [1, -1], [1, 1]]) { D.set([x + rx * hw * a, y + hh * b, z + rz * hw * a, u + (a > 0 ? 1 : 0) / this.cols, v + (b > 0 ? 0 : 1) / this.rows, L[0], L[1], L[2], fade], o); o += 9; }
    }
    gl.useProgram(this.P.p); gl.uniformMatrix4fv(this.P.u.uVP, false, this.R.vp); gl.uniform1i(this.P.u.uTex, 0); gl.bindVertexArray(this.vao); gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo); gl.bufferSubData(gl.ARRAY_BUFFER, 0, D, 0, o);
    gl.disable(gl.CULL_FACE); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false); gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(-1, -2); gl.drawElements(gl.TRIANGLES, near.length * 6, gl.UNSIGNED_SHORT, 0); gl.disable(gl.POLYGON_OFFSET_FILL); gl.depthMask(true); gl.bindVertexArray(null); return near.length;
  }
}
