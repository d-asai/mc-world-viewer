// ---------- WebGL2 renderer ----------
function proceduralTextures() {
  const out = []; let seed = 1; const R = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
  const draw = { // each returns brightness, or [brightness, alpha]
    noise: (x, y, g) => 200 + g(4) * 26 + g(2) * 22 + (R() - 0.5) * 14, fine: (x, y, g) => 200 + (R() - 0.5) * 52 + g(3) * 20,
    planks: (x, y) => (y % 4 === 3 ? 150 : 208 + (((y >> 2) * 37) % 13) - 6) + (R() - 0.5) * 16 - ((x + (y >> 2) * 7) % 16 === 3 && y % 4 !== 3 ? 42 : 0),
    bark: (x, y) => 190 + Math.sin(x * 2.4 + Math.sin(y * 0.6) * 0.9) * 34 + (R() - 0.5) * 22, rings: (x, y) => { const d = Math.max(Math.abs(x - 7.5), Math.abs(y - 7.5)); return d > 6.6 ? 120 : 205 + (Math.floor(d) % 2 ? 18 : -18) + (R() - 0.5) * 8; },
    bricks: (x, y) => { const r = y >> 2; return y % 4 === 3 || (x + (r & 1) * 4) % 8 === 7 ? 158 : 206 + ((((x + (r & 1) * 4) >> 3) * 5 + r * 11) % 4) * 6 + (R() - 0.5) * 12; },
    cobble: (x, y) => { let a = 99, b = 99; for (const [u, v] of [[2, 2], [8, 1], [13, 4], [4, 7], [10, 8], [15, 11], [1, 12], [7, 13], [12, 14]]) for (const o of [-16, 0, 16]) for (const p of [-16, 0, 16]) { const d = Math.hypot(x - u - o, y - v - p); if (d < a) { b = a; a = d; } else if (d < b) b = d; } return b - a < 1 ? 138 : 214 - a * 6 + (R() - 0.5) * 14; },
    wool: (x, y) => 200 + ((x + y) % 4 < 2 ? 7 : -7) + (R() - 0.5) * 18, smooth: () => 200 + (R() - 0.5) * 9, plate: (x, y) => (x === 0 || y === 0 ? 236 : x === 15 || y === 15 ? 158 : 202 + ((x + y) % 7 === 0 ? 12 : 0) + (R() - 0.5) * 8),
    strata: (x, y) => 200 + [8, 2, -10, 6, 12, -4, -16, 0, 8, 4, -12, 2, 10, -2, -14, 4][y] + (R() - 0.5) * 14, dots: (x, y) => { const c = [[3, 3], [10, 2], [6, 8], [13, 9], [3, 13], [10, 13]].some(([u, v]) => Math.abs(x - u) + Math.abs(y - v) <= 1 + ((u + v) % 2 && x > u ? 1 : 0)); return [200 + (R() - 0.5) * 50, c ? 255 : 0]; },
    leaves: () => { const r = R(); return [168 + R() * 72, r < 0.2 ? 0 : 255]; }, glass: (x, y) => [210, x === 0 || y === 0 || x === 15 || y === 15 || (x + y > 7 && x + y < 10 && x < 8 && x > 1 && y > 1) ? 255 : 0], pane: (x, y) => [200, x === 0 || y === 0 || x === 15 || y === 15 ? 190 : 118],
    shelf: (x, y) => { const r = y % 8; if (r === 7 || r === 0) return 236; return x === 0 || x === 15 ? 236 : 110 + ((x * 53 + (y >> 3) * 29) % 5) * 28; }, face: (x, y) => (x > 3 && x < 12 && y > 8 && y < 14 ? 70 : x === 0 || y === 0 || x === 15 || y === 15 ? 170 : 215 + (R() - 0.5) * 18),
    fringe: (x, y) => [200 + (R() - 0.5) * 40, y < 2 + [1, 2, 0, 1, 3, 1, 0, 2, 1, 1, 3, 0, 1, 2, 0, 1][x] ? 255 : 0], grass: (x, y) => { const h = [0, 7, 3, 11, 5, 13, 8, 4, 14, 6, 10, 3, 12, 7, 4, 0][x]; return [150 + (16 - y) * 6 + (R() - 0.5) * 20, 16 - y <= h ? 255 : 0]; },
    flower: (x, y) => { const d = Math.hypot(x - 7.5, y - 5.5); return [d < 1.2 ? 150 : 205 + (R() - 0.5) * 30, d < 3.4 && !(d > 2.6 && (x + y) % 3 === 0) ? 255 : 0]; }, stem: (x, y) => [185 + (R() - 0.5) * 40, (y > 7 && (x === 7 || x === 8)) || (y > 10 && y < 14 && Math.abs(x - 7.5) < 15 - y) ? 255 : 0],
    crop: (x, y) => [170 + ((x * 7 + y * 3) % 9) * 8, x % 4 === 1 || x % 4 === 2 && y > 2 + (x % 5) ? 255 : 0], mushroom: (x, y) => [y > 9 ? 235 : 195 + (R() - 0.5) * 30, (y > 9 && x > 5 && x < 10) || (y > 4 && y <= 9 && Math.abs(x - 7.5) < 2 + (y - 4) * 0.9) ? 255 : 0],
    web: (x, y) => [220, x === y || x === 15 - y || x === 7 || y === 8 || Math.abs(Math.hypot(x - 7.5, y - 7.5) - 5) < 0.6 ? 255 : 0], rail: (x, y) => (x === 2 || x === 3 || x === 12 || x === 13 ? [225, 255] : [140, y % 4 < 2 && x > 0 && x < 15 ? 255 : 0]), ladder: (x, y) => [x < 4 || x > 11 ? 205 : 185, x === 2 || x === 3 || x === 12 || x === 13 || y % 4 === 1 ? 255 : 0],
    vine: (x, y, g) => [165 + R() * 70, g(3) > 0.08 ? 255 : R() < 0.35 ? 255 : 0], dust: (x, y) => [180 + R() * 70, (Math.abs(x - 7.5) < 1.6 || Math.abs(y - 7.5) < 1.6) && R() > 0.18 ? 255 : 0], door: (x, y) => (x === 0 || x === 15 || y === 0 || y === 15 || y === 7 || y === 8 || x === 7 || x === 8 ? 220 : 172 + (R() - 0.5) * 12),
    water: (x, y, g) => [200 + g(4) * 30 + Math.sin((x + y * 0.5) * 0.8) * 6, 186], lava: (x, y, g) => 200 + g(4) * 90 + g(2) * 30, grid: (x, y) => (x === 0 || y === 0 || x === 15 || y === 15 || x % 5 === 0 || y % 5 === 0 ? 120 : 212), fire: (x, y) => { const h = [2, 6, 10, 7, 12, 15, 11, 8, 14, 16, 12, 7, 10, 13, 6, 3][x]; return [150 + (16 - y) * 3 + (16 - y < h / 2 ? 60 : 0), 16 - y <= h ? 255 : 0]; },
    pad: (x, y) => { const d = Math.hypot(x - 7.5, y - 7.5); return [195 + (R() - 0.5) * 26, d < 7.2 && !(Math.abs(x - y) < 1.5 && x > 8) ? 255 : 0]; }, portal: (x, y, g) => [200 + g(4) * 80, 170], coral: (x, y) => [180 + R() * 50, (x * 5 + y * 3) % 7 < 3 && y > 1 + Math.abs(x - 7.5) * 0.6 ? 255 : 0],
  };
  for (const p of PATTERNS) {
    seed = PAT[p] * 7919 + 17; const grids = {}; const px = new Uint8ClampedArray(1024), v = [];
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
      const g = (s) => { const G = (grids[s] ||= Array.from({ length: 256 }, () => R() - 0.5)), n = Math.ceil(16 / s), a = x / s, b = y / s, i = Math.floor(a), j = Math.floor(b), u = a - i, w = b - j, at = (m, k) => G[(m % n) + (k % n) * n]; return (at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - w) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * w; };
      const r = draw[p](x, y, g); v.push(Array.isArray(r) ? r : [r, 255]);
    }
    const vis = v.filter((q) => q[1]), k = 200 / (vis.reduce((s, q) => s + q[0], 0) / vis.length);
    v.forEach(([l, a], i) => { l = a ? l * k : 200; px[i * 4] = px[i * 4 + 1] = px[i * 4 + 2] = l; px[i * 4 + 3] = a; }); out.push(px);
  }
  return out;
}

const VS = `#version 300 es
precision highp float; precision highp int;
layout(location=0) in vec2 aXZ; layout(location=1) in float aY; layout(location=2) in uint aTex; layout(location=3) in vec4 aCol; layout(location=4) in uvec4 aLight;
uniform mat4 uVP; uniform vec3 uOff; uniform float uDay, uBright; uniform vec3 uSkyTint;
out vec3 vUV; out vec3 vCol; out vec3 vRel; flat out uint vFlags;
float curve(float l){ l = l/255.0; return l/(4.0-3.0*l); }
void main(){
  vec3 p = vec3(aXZ.x/256.0, aY, aXZ.y/256.0) + uOff; vRel = p; gl_Position = uVP*vec4(p,1.0);
  vUV = vec3(float((aTex>>12)&1023u)/512.0, float(aTex>>22)/512.0, float(aTex&4095u));
  vec3 L = max(curve(float(aLight.x))*uDay*uSkyTint, curve(float(aLight.y))*vec3(1.0,0.87,0.68));
  L = mix(L, vec3(1.0), uBright); vFlags = aLight.z; vCol = aCol.rgb*aCol.a*L*((aLight.z&1u)==1u ? 1.275 : 1.0);
}`;
const FS = `#version 300 es
precision highp float; precision highp int; precision highp sampler2DArray;
in vec3 vUV; in vec3 vCol; in vec3 vRel; flat in uint vFlags; uniform sampler2DArray uTex, uTex2; uniform float uSplit; uniform vec3 uFog; uniform vec2 uFogR; uniform float uTrans; out vec4 o;
vec4 tx(vec3 p){ vec2 a = dFdx(p.xy), b = dFdy(p.xy); return p.z < uSplit ? textureGrad(uTex, p, a, b) : textureGrad(uTex2, vec3(p.xy, p.z - uSplit), a, b); }
void main(){ vec4 t = tx(vUV); if (uTrans < 0.5) { if (t.a < 0.4) discard; t.a = 1.0; } else if (t.a < 0.02) discard;
  float f = smoothstep(uFogR.x, uFogR.y, length(vRel.xz)); o = vec4(mix(t.rgb*vCol, uFog, f), t.a); }`;
const FS_PICK = `#version 300 es
precision highp float; precision highp int; precision highp sampler2DArray;
in vec3 vUV; in vec3 vCol; in vec3 vRel; flat in uint vFlags; uniform sampler2DArray uTex, uTex2; uniform float uSplit; uniform float uFar; out vec4 o;
vec4 tx(vec3 p){ vec2 a = dFdx(p.xy), b = dFdy(p.xy); return p.z < uSplit ? textureGrad(uTex, p, a, b) : textureGrad(uTex2, vec3(p.xy, p.z - uSplit), a, b); }
void main(){ if (tx(vUV).a < 0.1) discard; float d = length(vRel)/uFar; vec3 e = fract(d*vec3(1.0,255.0,65025.0)); e -= e.yzz*vec3(1.0/255.0,1.0/255.0,0.0); o = vec4(e,1.0); }`;
const VS_LINE = `#version 300 es
layout(location=0) in vec3 p; uniform mat4 uVP; uniform vec3 uOff; void main(){ gl_Position = uVP*vec4(p*1.004-0.002+uOff,1.0); gl_Position.z -= 0.0002*gl_Position.w; }`;
const FS_LINE = `#version 300 es
precision mediump float; uniform vec4 uC; out vec4 o; void main(){ o = uC; }`;

const VS_EXTRA = `#version 300 es
layout(location=0) in vec4 p; uniform mat4 uVP; uniform vec3 uOff; uniform vec4 uK[4]; out vec4 c; void main(){ c = uK[int(p.w)]; gl_Position = uVP*vec4(p.xyz+uOff,1.0); if (c.a == 0.0) gl_Position = vec4(2.0,2.0,2.0,1.0); }`;
const FS_EXTRA = `#version 300 es
precision mediump float; in vec4 c; out vec4 o; void main(){ o = c; }`;
const VS_AREA = `#version 300 es
layout(location=0) in vec3 p; uniform mat4 uVP; uniform vec3 uOff, uSize; void main(){ gl_Position = uVP*vec4(p*uSize+uOff,1.0); }`;

class Renderer {
  constructor(canvas) {
    const name = (g) => { const x = g.getExtension('WEBGL_debug_renderer_info'); return String(g.getParameter(x ? x.UNMASKED_RENDERER_WEBGL : g.RENDERER) || ''); };
    const probe = document.createElement('canvas').getContext('webgl2', { powerPreference: 'high-performance' }); this.device = probe ? name(probe) : ''; this.soft = /swiftshader|llvmpipe|softpipe|software|basic render/i.test(this.device); if (probe) { const l = probe.getExtension('WEBGL_lose_context'); if (l) l.loseContext(); }
    const gl = (this.gl = canvas.getContext('webgl2', { antialias: !this.soft, alpha: false, powerPreference: 'high-performance' })); // smoothing edges is far too slow without a graphics card
    if (!gl) throw new Error('WebGL 2 is not available. Turn on hardware acceleration in your browser settings, or try another browser.');
    this.canvas = canvas; this.chunks = new Map(); this.main = this.program(VS, FS); this.pickP = this.program(VS, FS_PICK); this.line = this.program(VS_LINE, FS_LINE); this.area = this.program(VS_AREA, FS_LINE);
    this.ebo = gl.createBuffer(); this.quads = 0; this.growIndex(1 << 16);
    this.boxVao = gl.createVertexArray(); gl.bindVertexArray(this.boxVao); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    const L = []; for (let a = 0; a < 3; a++) for (const u of [0, 1]) for (const v of [0, 1]) for (const t of [0, 1]) { const p = [0, 0, 0]; p[a] = t; p[(a + 1) % 3] = u; p[(a + 2) % 3] = v; L.push(...p); }
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(L), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0); gl.bindVertexArray(null);
    this.extraP = this.program(VS_EXTRA, FS_EXTRA); this.extra = new Map(); this.extraOn = [true, true, true]; this.boxes = [];
    this.cubeVao = gl.createVertexArray(); gl.bindVertexArray(this.cubeVao); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); const Q = [0, 0, 0, 1, 1, 1]; for (const f of FACE_XYZ) for (const i of [0, 1, 2, 0, 2, 3]) Q.push(...[0, 1, 2].map((k) => (f[i * 3 + k] > 2 ? 1 : 0))); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(Q), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0); gl.bindVertexArray(null); // a line across, then a cube
    this.plateVao = gl.createVertexArray(); gl.bindVertexArray(this.plateVao); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 0, 1, 0, 0, 1, 0, 1, 0, 0, 1]), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0); gl.bindVertexArray(null);
    this.fbo = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo); const c = gl.createRenderbuffer(), d = gl.createRenderbuffer();
    gl.bindRenderbuffer(gl.RENDERBUFFER, c); gl.renderbufferStorage(gl.RENDERBUFFER, gl.RGBA8, 1, 1); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, c);
    gl.bindRenderbuffer(gl.RENDERBUFFER, d); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, 1, 1); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, d); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    this.vp = new Float32Array(16); this.signs = new SignText(this); this.pics = new Pictures(this); this.proc = proceduralTextures(); this.setTextures(16, []);
  }
  program(vs, fs) {
    const gl = this.gl, p = gl.createProgram(); for (const [t, s] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) { const h = gl.createShader(t); gl.shaderSource(h, s); gl.compileShader(h); if (!gl.getShaderParameter(h, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(h)); gl.attachShader(p, h); }
    gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    const u = {}; for (let i = 0, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i < n; i++) { const a = gl.getActiveUniform(p, i).name; u[a] = gl.getUniformLocation(p, a); } return { p, u };
  }
  growIndex(q) {
    if (q <= this.quads) return; const gl = this.gl, n = Math.max(q, this.quads * 2), a = new Uint32Array(n * 6); for (let i = 0; i < n; i++) a.set([i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3], i * 6);
    gl.bindVertexArray(null); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.ebo); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, a, gl.STATIC_DRAW); this.quads = n;
  }
  /** Layers sit in up to two arrays, since one holds 2048 on most cards and the big modpacks need more. A vertex can name 4096. */
  get maxLayers() { return Math.min(4096, 2 * this.gl.getParameter(this.gl.MAX_ARRAY_TEXTURE_LAYERS)) - PATTERNS.length; }
  /** Layer 0.. = procedural patterns, then the pack's textures (RGBA, size x size). spare: room for more to be added later. */
  setTextures(size, list, spare = 0) {
    const gl = this.gl, T = gl.TEXTURE_2D_ARRAY, total = PATTERNS.length + list.length + spare, k = size / 16, ext = gl.getExtension('EXT_texture_filter_anisotropic'); for (const t of this.tex || []) gl.deleteTexture(t); this.split = gl.getParameter(gl.MAX_ARRAY_TEXTURE_LAYERS); this.texSize = size; gl.activeTexture(gl.TEXTURE0);
    this.tex = [Math.min(total, this.split), Math.max(1, total - this.split)].map((n) => { const t = gl.createTexture(); gl.bindTexture(T, t); gl.texStorage3D(T, Math.log2(size) + 1, gl.RGBA8, size, size, n); for (const [a, b] of [[gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_MIN_FILTER, gl.NEAREST_MIPMAP_LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(T, a, b); if (ext && !this.soft) gl.texParameterf(T, ext.TEXTURE_MAX_ANISOTROPY_EXT, 4); return t; });
    this.putLayers(0, this.proc.map((p) => { if (k <= 1) return p; const d = new Uint8ClampedArray(size * size * 4); for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) { const s = (((y / k) | 0) * 16 + ((x / k) | 0)) * 4, o = (y * size + x) * 4; d[o] = p[s]; d[o + 1] = p[s + 1]; d[o + 2] = p[s + 2]; d[o + 3] = p[s + 3]; } return d; }).concat(list));
  }
  putLayers(at, list) {
    const gl = this.gl, T = gl.TEXTURE_2D_ARRAY; gl.activeTexture(gl.TEXTURE0);
    this.tex.forEach((t, j) => { const from = Math.max(0, j * this.split - at), to = Math.min(list.length, (j + 1) * this.split - at); if (from >= to) return; gl.bindTexture(T, t); for (let i = from; i < to; i++) gl.texSubImage3D(T, 0, 0, 0, at + i - j * this.split, this.texSize, this.texSize, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(list[i].buffer)); gl.generateMipmap(T); });
  }
  addTextures(at, list) { this.putLayers(PATTERNS.length + at, list); }
  /** Coloured faces over a chunk, showing what a comparison found. Four values a corner: x, y, z, kind. */
  putExtra(k, cx, cz, data) { this.dropExtra(k); const gl = this.gl, n = data.length / 16; this.growIndex(n); const vao = gl.createVertexArray(), vbo = gl.createBuffer(); gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, vbo); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 4, gl.SHORT, false, 0, 0); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.ebo); gl.bindVertexArray(null); this.extra.set(k, { cx, cz, vao, vbo, n: n * 6 }); }
  dropExtra(k) { const e = this.extra.get(k); if (!e) return; this.gl.deleteVertexArray(e.vao); this.gl.deleteBuffer(e.vbo); this.extra.delete(k); }
  drawExtra(env) {
    const gl = this.gl, c = this.cam; if (this.extra.size) {
      const P = this.extraP, on = this.extraOn, near = []; for (const e of this.extra.values()) { const d = Math.hypot(e.cx * 16 + 8 - c.x, e.cz * 16 + 8 - c.z); if (d < env.fog + 12) near.push([d, e]); } near.sort((a, b) => b[0] - a[0]); gl.useProgram(P.p); gl.uniformMatrix4fv(P.u.uVP, false, this.vp); gl.uniform4fv(P.u['uK[0]'], [0, 0, 0, 0, 0.133, 0.706, 0.549, on[0] ? 0.5 : 0, 0.851, 0.239, 0.345, on[1] ? 0.5 : 0, 0.812, 0.561, 0.078, on[2] ? 0.5 : 0]);
      gl.depthMask(false); gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(-1.5, -4); for (const [, e] of near) { gl.uniform3f(P.u.uOff, e.cx * 16 - c.x, -c.y, e.cz * 16 - c.z); gl.bindVertexArray(e.vao); gl.drawElements(gl.TRIANGLES, e.n, gl.UNSIGNED_INT, 0); } gl.disable(gl.POLYGON_OFFSET_FILL); gl.depthMask(true);
    }
    if (this.boxes.length) {
      const A = this.area; gl.useProgram(A.p); gl.uniformMatrix4fv(A.u.uVP, false, this.vp); for (const b of this.boxes) { gl.uniform3f(A.u.uOff, b.a[0] - c.x - 0.01, b.a[1] - c.y - 0.01, b.a[2] - c.z - 0.01); gl.uniform3f(A.u.uSize, ...b.b.map((v, i) => v - b.a[i] + 0.02)); gl.depthMask(false); gl.uniform4f(A.u.uC, 0.063, 0.725, 0.506, 0.13); gl.bindVertexArray(this.cubeVao); gl.drawArrays(gl.TRIANGLES, 2, 36); gl.depthMask(true); gl.disable(gl.DEPTH_TEST); gl.uniform4f(A.u.uC, 0.2, 0.83, 0.6, 0.9); gl.bindVertexArray(this.boxVao); gl.drawArrays(gl.LINES, 0, 24); const [p, q] = b.line; gl.uniform3f(A.u.uOff, p[0] - c.x, p[1] - c.y, p[2] - c.z); gl.uniform3f(A.u.uSize, q[0] - p[0], q[1] - p[1], q[2] - p[2]); gl.uniform4f(A.u.uC, 1, 1, 1, 0.9); gl.bindVertexArray(this.cubeVao); gl.drawArrays(gl.LINES, 0, 2); gl.enable(gl.DEPTH_TEST); }
    }
  }
  vao(data) {
    const gl = this.gl, vao = gl.createVertexArray(), vbo = gl.createBuffer(); gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, vbo); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    for (let i = 0; i < 5; i++) gl.enableVertexAttribArray(i);
    gl.vertexAttribPointer(0, 2, gl.SHORT, false, STRIDE, 0); gl.vertexAttribPointer(1, 1, gl.FLOAT, false, STRIDE, 4); gl.vertexAttribIPointer(2, 1, gl.UNSIGNED_INT, STRIDE, 8); gl.vertexAttribPointer(3, 4, gl.UNSIGNED_BYTE, true, STRIDE, 12); gl.vertexAttribIPointer(4, 4, gl.UNSIGNED_BYTE, STRIDE, 16);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.ebo); gl.bindVertexArray(null); return { vao, vbo };
  }
  put(k, cx, cz, m) {
    this.drop(k); if (!m || m.empty || !(m.verts + m.tverts)) return; this.growIndex(Math.max(m.verts, m.tverts) / 4);
    this.chunks.set(k, { cx, cz, y0: m.y0 - 1, y1: m.y1 + 1, s: m.verts ? this.vao(m.solid) : null, t: m.tverts ? this.vao(m.trans) : null, sn: (m.verts / 4) * 6, tn: (m.tverts / 4) * 6, base: m.y0, groups: m.groups, signs: m.signs && m.signs.length ? m.signs : null, pics: m.pics && m.pics.length ? m.pics : null });
  }
  drop(k) { const c = this.chunks.get(k); if (!c) return; for (const b of [c.s, c.t]) if (b) { this.gl.deleteVertexArray(b.vao); this.gl.deleteBuffer(b.vbo); } this.chunks.delete(k); }
  clear() { for (const k of [...this.chunks.keys()]) this.drop(k); }
  /** Camera-relative view-projection, so coordinates stay precise out to the world border.
   *  shift moves the middle of the picture sideways, as a part of its width, to keep it clear of the inspector. */
  setCamera(cam, aspect, far, shift = 0) {
    this.cam = cam; this.shift = shift; this.far = far; const f = 1 / Math.tan((cam.fov * Math.PI) / 360), n = 0.1, sy = Math.sin(cam.yaw), cy = Math.cos(cam.yaw), sp = Math.sin(cam.pitch), cp = Math.cos(cam.pitch);
    const F = [-sy * cp, -sp, cy * cp], R = [-cy, 0, -sy], U = [-sy * sp, cp, cy * sp], a = f / aspect, c = (far + n) / (n - far), d = (2 * far * n) / (n - far); // forward, right, up
    this.vp.set([R[0] * a + F[0] * shift, U[0] * f, -F[0] * c, F[0], R[1] * a + F[1] * shift, U[1] * f, -F[1] * c, F[1], R[2] * a + F[2] * shift, U[2] * f, -F[2] * c, F[2], 0, 0, d, 0]); this.F = F; this.R = R; this.U = U; this.tan = [aspect / f, 1 / f];
    const m = this.vp, P = []; for (const [i, s] of [[0, 1], [0, -1], [1, 1], [1, -1], [2, -1]]) P.push([m[3] + s * m[i], m[7] + s * m[4 + i], m[11] + s * m[8 + i], m[15] + s * m[12 + i]]); this.planes = P;
  }
  visible(reach = Infinity) {
    const o = [], { x, y, z } = this.cam, r2 = reach * reach;
    for (const c of this.chunks.values()) {
      const x0 = c.cx * 16 - x, z0 = c.cz * 16 - z, a = c.y0 - y, b = c.y1 - y; let ok = Math.max(x0, 0, -x0 - 16) ** 2 + Math.max(z0, 0, -z0 - 16) ** 2 < r2; // past the fog nothing shows
      if (ok) for (const p of this.planes) if (p[0] * (p[0] > 0 ? x0 + 16 : x0) + p[1] * (p[1] > 0 ? b : a) + p[2] * (p[2] > 0 ? z0 + 16 : z0) + p[3] < 0) { ok = false; break; }
      if (ok) { c.d = (x0 + 8) ** 2 + (z0 + 8) ** 2; o.push(c); }
    }
    return o.sort((p, q) => p.d - q.d);
  }
  bind(P) { const gl = this.gl; gl.useProgram(P.p); gl.uniformMatrix4fv(P.u.uVP, false, this.vp); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.tex[1]); gl.uniform1i(P.u.uTex2, 1); gl.uniform1f(P.u.uSplit, this.split); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.tex[0]); gl.uniform1i(P.u.uTex, 0); }
  drawList(P, list, trans) { const gl = this.gl, c = this.cam; for (const k of list) { const b = trans ? k.t : k.s; if (!b) continue; gl.uniform3f(P.u.uOff, k.cx * 16 - c.x, k.base - c.y, k.cz * 16 - c.z); gl.bindVertexArray(b.vao); gl.drawElements(gl.TRIANGLES, trans ? k.tn : k.sn, gl.UNSIGNED_INT, 0); } }
  /** Solid faces, leaving out the ones that point away from the camera. */
  drawSolid(P, list) {
    const gl = this.gl, c = this.cam;
    for (const k of list) {
      if (!k.s) continue; const x0 = k.cx * 16, z0 = k.cz * 16, G = k.groups, on = [c.x < x0 + 17, c.y > k.y0, c.z < z0 + 17, true, c.z > z0 - 1, c.y < k.y1, c.x > x0 - 1]; gl.uniform3f(P.u.uOff, x0 - c.x, k.base - c.y, z0 - c.z); gl.bindVertexArray(k.s.vao);
      let at = 0, from = 0, n = 0; for (let i = 0; i < 7; i++) { if (on[i]) { if (!n) from = at; n += G[i]; } else if (n) { gl.drawElements(gl.TRIANGLES, n * 6, gl.UNSIGNED_INT, from * 24); n = 0; } at += G[i]; } if (n) gl.drawElements(gl.TRIANGLES, n * 6, gl.UNSIGNED_INT, from * 24);
    }
  }
  /** Flat placeholders where chunks are still loading, and the outline of one chunk. */
  drawAreas(env, plates, outline) {
    const gl = this.gl, A = this.area, c = this.cam; gl.useProgram(A.p); gl.uniformMatrix4fv(A.u.uVP, false, this.vp);
    if (plates && plates.list.length) {
      gl.depthMask(false); gl.bindVertexArray(this.plateVao); gl.uniform3f(A.u.uSize, 15, 1, 15);
      for (const [cx, cz] of plates.list) { const x = cx * 16 + 0.5 - c.x, z = cz * 16 + 0.5 - c.z, a = Math.max(0, 1 - Math.hypot(x + 8, z + 8) / env.fog); if (!a) continue; gl.uniform3f(A.u.uOff, x, plates.y - c.y, z); gl.uniform4f(A.u.uC, 0.72, 0.78, 0.86, a * (0.1 + 0.06 * Math.sin(plates.t * 3.2 - (cx + cz) * 0.55))); gl.drawArrays(gl.TRIANGLE_FAN, 0, 4); gl.uniform4f(A.u.uC, 1, 1, 1, a * 0.16); gl.drawArrays(gl.LINE_LOOP, 0, 4); }
      gl.depthMask(true);
    }
    if (outline) { gl.bindVertexArray(this.boxVao); gl.uniform3f(A.u.uOff, outline[0] * 16 - c.x, outline[2] - c.y, outline[1] * 16 - c.z); gl.uniform3f(A.u.uSize, 16, outline[3] - outline[2], 16); gl.uniform4f(A.u.uC, 0.063, 0.725, 0.506, 0.9); gl.drawArrays(gl.LINES, 0, 24); }
  }
  render(env, sel, plates, outline) {
    const gl = this.gl, w = this.canvas.width, h = this.canvas.height; gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, w, h); gl.clearColor(...env.sky, 1); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(true); gl.disable(gl.BLEND); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    const list = this.visible(env.fog), P = this.main, u = P.u; this.bind(P); gl.uniform1f(u.uDay, env.day); gl.uniform1f(u.uBright, env.bright); gl.uniform3f(u.uSkyTint, ...env.tint); gl.uniform3f(u.uFog, ...env.sky); gl.uniform2f(u.uFogR, env.fog * 0.72, env.fog);
    gl.enable(gl.CULL_FACE); gl.cullFace(gl.BACK); gl.uniform1f(u.uTrans, 0); this.drawSolid(P, list); this.picCount = this.pics.draw(list, env); this.signCount = this.signs.draw(list, env); this.bind(P);
    gl.disable(gl.CULL_FACE); gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.uniform1f(u.uTrans, 1); list.reverse(); this.drawList(P, list, true);
    this.drawAreas(env, plates, outline); this.drawExtra(env);
    if (sel) { const L = this.line; gl.useProgram(L.p); gl.uniformMatrix4fv(L.u.uVP, false, this.vp); gl.uniform3f(L.u.uOff, sel[0] - this.cam.x, sel[1] - this.cam.y, sel[2] - this.cam.z); gl.uniform4f(L.u.uC, 1, 1, 1, 0.95); gl.bindVertexArray(this.boxVao); gl.drawArrays(gl.LINES, 0, 24); }
    gl.bindVertexArray(null); return list.length;
  }
  ray(px, py) { const nx = (px / this.canvas.width) * 2 - 1 - this.shift, ny = 1 - (py / this.canvas.height) * 2, d = [0, 1, 2].map((i) => this.F[i] + this.R[i] * nx * this.tan[0] + this.U[i] * ny * this.tan[1]), l = Math.hypot(...d); return d.map((v) => v / l); }
  /** Block under a pixel: re-draws only the chunks on that ray into a 1x1 target and reads back distance. */
  pick(px, py) {
    px = Math.floor(px) + 0.5; py = Math.floor(py) + 0.5; // the ray must go through the centre of the pixel that is read back
    const gl = this.gl, dir = this.ray(px, py), c = this.cam, hit = [];
    for (const k of this.chunks.values()) { let a = 0, b = Infinity; const lo = [k.cx * 16 - c.x - 1, k.y0 - 1 - c.y, k.cz * 16 - c.z - 1], hi = [lo[0] + 18, k.y1 + 1 - c.y, lo[2] + 18]; for (let i = 0; i < 3; i++) { const t0 = lo[i] / dir[i], t1 = hi[i] / dir[i]; if (dir[i] === 0) { if (lo[i] > 0 || hi[i] < 0) b = -1; continue; } a = Math.max(a, Math.min(t0, t1)); b = Math.min(b, Math.max(t0, t1)); } if (a <= b) hit.push(k); }
    if (!hit.length) return null;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo); gl.viewport(-Math.floor(px), -(this.canvas.height - 1 - Math.floor(py)), this.canvas.width, this.canvas.height); gl.clearColor(1, 1, 1, 1); gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.disable(gl.BLEND); gl.enable(gl.CULL_FACE); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    this.bind(this.pickP); gl.uniform1f(this.pickP.u.uFar, this.far * 1.5); this.drawList(this.pickP, hit, false); gl.disable(gl.CULL_FACE); this.drawList(this.pickP, hit, true); gl.bindVertexArray(null);
    const o = new Uint8Array(4); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, o); gl.bindFramebuffer(gl.FRAMEBUFFER, null); if (o[0] === 255 && o[1] === 255) return null;
    const t = (o[0] / 255 + o[1] / 65025 + o[2] / 16581375) * this.far * 1.5 + 0.02; return { t, block: [c.x, c.y, c.z].map((v, i) => Math.floor(v + dir[i] * t)) };
  }
}
