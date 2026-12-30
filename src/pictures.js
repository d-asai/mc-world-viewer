// ---------- pictures on walls: framed maps, paintings, plugin images ----------
class Pictures {
  constructor(R) {
    const gl = (this.gl = R.gl); this.R = R; this.P = R.signs.P; this.on = true; this.range = 128; this.max = 500; this.tex = new Map(); this.load = null; this.changed = () => {}; this.busy = 0; this.shown = []; this.sizes = PAINTINGS;
    this.vao = gl.createVertexArray(); this.vbo = gl.createBuffer(); gl.bindVertexArray(this.vao); gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo); this.data = new Float32Array(this.max * 72); gl.bufferData(gl.ARRAY_BUFFER, this.data.byteLength, gl.DYNAMIC_DRAW);
    [[3, 0], [2, 12], [4, 20]].forEach(([n, o], i) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, 36, o); }); gl.bindVertexArray(null);
    const c = document.createElement('canvas'); c.width = c.height = 16; const g = c.getContext('2d'); g.fillStyle = '#b08d57'; g.fillRect(0, 0, 16, 16); g.fillStyle = '#7a4f2c'; g.fillRect(1, 1, 14, 14); this.back = this.upload(c);
  }
  upload(img) {
    const gl = this.gl, t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, img); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.generateMipmap(gl.TEXTURE_2D);
    for (const [a, b] of [[gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, a, b); return t;
  }
  clear() { this.gen = (this.gen || 0) + 1; for (const t of this.tex.values()) if (t.t) this.gl.deleteTexture(t.t); this.tex.clear(); this.shown = []; }
  want(src) {
    let t = this.tex.get(src); if (t) { this.tex.delete(src); this.tex.set(src, t); return t; } if (this.busy >= 12 || !this.load) return null;
    this.tex.set(src, (t = { t: null, w: 0, h: 0 })); this.busy++; if (this.tex.size > 900) { const [k, o] = this.tex.entries().next().value; if (o.t) this.gl.deleteTexture(o.t); this.tex.delete(k); }
    this.load(src).then((img) => { if (img && this.tex.get(src) === t) { t.t = this.upload(img); t.w = img.width; t.h = img.height; } }, (e) => console.warn('picture', src, e.message)).finally(() => { this.busy--; this.changed(); }); return t;
  }
  sizeOf(p, t) { return p.w ? [p.w, p.h] : this.sizes[p.src.slice(2)] || (t && t.w ? [Math.max(1, Math.round(t.w / 16)), Math.max(1, Math.round(t.h / 16))] : [1, 1]); }
  draw(list, env) {
    this.shown = []; if (!this.on) return 0; const gl = this.gl, c = this.R.cam, r2 = this.range ** 2, near = [];
    for (const k of list) if (k.pics && k.d < (this.range + 12) ** 2) for (const p of k.pics) { const x = p.x - c.x, y = p.y - c.y, z = p.z - c.z, d = x * x + y * y + z * z; if (d < r2 && x * p.n[0] + y * p.n[1] + z * p.n[2] < 0) near.push([d, p, x, y, z]); }
    if (!near.length) return 0; near.sort((a, b) => a[0] - b[0]); near.length = Math.min(near.length, this.max); const D = this.data, calls = [], curve = (l) => l / (4 - 3 * l); let o = 0;
    for (const n of near) n[5] = this.want(n[1].src); near.reverse();
    for (const [d, p, x, y, z, t] of near) {
      const [w, h] = this.sizeOf(p, t), r = rightOf(p), u = p.up, sk = curve(p.sky / 15) * env.day, bl = curve(p.blk / 15), sh = p.n[1] > 0 ? 1 : p.n[1] < 0 ? 0.5 : p.n[2] ? 0.8 : 0.6, fade = Math.min(1, (this.range - Math.sqrt(d)) / 16), L = [0, 1, 2].map((k) => sh * ((1 - env.bright) * Math.max(sk * env.tint[k], bl * [1, 0.87, 0.68][k]) + env.bright));
      const quad = (tex, off) => { for (const [a, b] of [[-1, 1], [-1, -1], [1, -1], [-1, 1], [1, -1], [1, 1]]) { D.set([x + (r[0] * a * w + u[0] * b * h) / 2 - p.n[0] * off, y + (r[1] * a * w + u[1] * b * h) / 2 - p.n[1] * off, z + (r[2] * a * w + u[2] * b * h) / 2 - p.n[2] * off, a > 0 ? 1 : 0, b > 0 ? 0 : 1, L[0], L[1], L[2], fade], o); o += 9; } calls.push(tex); };
      if (p.back) quad(this.back, 0.006); if (t && t.t) { quad(t.t, 0); this.shown.push([p, w, h]); }
    }
    gl.useProgram(this.P.p); gl.uniformMatrix4fv(this.P.u.uVP, false, this.R.vp); gl.activeTexture(gl.TEXTURE0); gl.uniform1i(this.P.u.uTex, 0); gl.bindVertexArray(this.vao); gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo); gl.bufferSubData(gl.ARRAY_BUFFER, 0, D, 0, o);
    gl.disable(gl.CULL_FACE); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(-1, -2); calls.forEach((t, i) => { gl.bindTexture(gl.TEXTURE_2D, t); gl.drawArrays(gl.TRIANGLES, i * 6, 6); }); gl.disable(gl.POLYGON_OFFSET_FILL); gl.bindVertexArray(null); return this.shown.length;
  }
  /** Nearest picture a ray (camera-relative direction) goes through: [distance, picture, w, h]. */
  hit(dir) {
    const c = this.R.cam; let best = null; for (const [p, w, h] of this.shown) { const q = [p.x - c.x, p.y - c.y, p.z - c.z], dn = dir[0] * p.n[0] + dir[1] * p.n[1] + dir[2] * p.n[2]; if (dn >= 0) continue; const t = (q[0] * p.n[0] + q[1] * p.n[1] + q[2] * p.n[2]) / dn, v = [0, 1, 2].map((i) => dir[i] * t - q[i]), r = rightOf(p), a = v[0] * r[0] + v[1] * r[1] + v[2] * r[2], b = v[0] * p.up[0] + v[1] * p.up[1] + v[2] * p.up[2]; if (t > 0 && Math.abs(a) <= w / 2 && Math.abs(b) <= h / 2 && (!best || t < best[0])) best = [t, p, w, h]; } return best;
  }
}
