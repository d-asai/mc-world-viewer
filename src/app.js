// ---------- application ----------
function startApp() {
  const $ = (id) => document.getElementById(id);
  const el = (t, p = {}, ...kids) => { const e = document.createElement(t); for (const k in p) k === 'on' ? Object.entries(p.on).forEach(([a, b]) => e.addEventListener(a, b)) : k === 'style' ? (e.style.cssText = p.style) : (e[k] = p[k]); e.append(...kids.filter((x) => x != null)); return e; };
  /** One entry in a panel list: a picture or colour, a name with an optional second line, and coordinates. */
  const row = ({ icon, name, sub, at, go, title, extra }) => { const b = el(go ? 'button' : 'div', { className: 'main', title: title || name }, icon, el('span', { className: 'what' }, el('b', { textContent: name }), sub ? el('small', { textContent: sub, className: /(^|, )-?\d+ \S+ -?\d+$/.test(sub) ? 'mono' : '' }) : null), at ? el('span', { className: 'at', textContent: at }) : null); if (go) b.onclick = go; return el('div', { className: 'item' }, b, ...[extra].flat()); };
  const tool = (ic, label, click) => { const b = el('button', { className: 'tool', ariaLabel: label, on: { click } }, icon(ic)); b.dataset.tip = label; return b; };
  const dot = (c) => el('i', { className: 'dot', style: 'background:' + c }), spot = (p) => p.map((v) => (v === null ? '~' : Math.floor(v))).join(' '), heading = (t, n) => el('h3', {}, t, el('span', { textContent: n }));
  const toast = (m, good) => { $('toast').textContent = m; $('toast').classList.toggle('good', !!good); $('toast').hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => ($('toast').hidden = true), 7000); };
  const pretty = (n) => { const s = n.replace(/^minecraft:/, '').replace(/_/g, ' '); return s[0].toUpperCase() + s.slice(1); };
  const smallScreen = () => innerWidth <= 720, vw = () => innerWidth; let inset = 0; const midX = () => (innerWidth - inset) / 2; // inset: how much of the right side the inspector covers
  for (const i of document.querySelectorAll('[data-ic]')) i.replaceWith(icon(i.dataset.ic));
  const text = (id, t) => { const e = $(id); if (e.textContent !== t) e.textContent = t; };
  let R; try { R = new Renderer($('gl')); } catch (e) { $('startMsg').className = 'err'; $('startMsg').textContent = e.message; for (const b of ['oZip', 'oDir', 'oDemo']) $(b).disabled = true; return; }

  // ---- workers ----
  const src = $('core').textContent + '\nstartWorker();', url = URL.createObjectURL(new Blob([src], { type: 'text/javascript' }));
  const N = Math.max(2, Math.min(8, (navigator.hardwareConcurrency || 4) - 2)), workers = []; let msgId = 0;
  const newWorker = () => {
    const w = { w: new Worker(url), wait: new Map(), busy: 0 };
    w.w.onmessage = ({ data }) => { const q = w.wait.get(data.id); if (!q) return; w.wait.delete(data.id); w.busy--; data.err ? q[1](new Error(data.err)) : q[0](data.r); };
    w.w.onerror = (e) => toast('A background task failed: ' + e.message); return w;
  };
  for (let i = 0; i < N; i++) workers.push(newWorker());
  const call = (w, m) => new Promise((a, b) => { m.id = ++msgId; w.wait.set(m.id, [a, b]); w.busy++; w.w.postMessage(m); });
  const all = (m) => Promise.all(workers.map((w) => call(w, { ...m })));
  const ownerOf = (cx, cz) => workers[((((cx >> 3) * 3 + (cz >> 3) * 5) % N) + N) % N]; // same cell -> same worker, so neighbours are usually cached

  // ---- state ----
  const cam = { x: 0, y: 100, z: 0, yaw: 0.8, pitch: 0.45, fov: 70 }, S = { dist: smallScreen() || R.soft ? 7 : 12, time: 6000, slice: 1e6, bright: 8, caves: false, sky: false };
  let world = null, dim = null, gen = 0, epoch = 0, view = '3d', dirty = true, sel = null, selInfo = null, meshErrors = 0;
  const chunks = new Map(); // key -> { gen, busy, done }
  let regionIdx = new Map(), alphaSet = null, bounds = null;
  const touch = () => { dirty = true; };

  /** true / false once known, undefined while the region header is still loading. */
  function exists(cx, cz) {
    if (!dim) return false;
    if (dim.kind === 'demo') return Math.abs(cx) <= 9 && Math.abs(cz) <= 9;
    if (dim.kind === 'flat') return cx >= 0 && cz >= 0 && cx * 16 < dim.w && cz * 16 < dim.l;
    if (dim.kind === 'alpha') return alphaSet.has(cx + ',' + cz);
    const k = (cx >> 5) + ',' + (cz >> 5), r = regionIdx.get(k); if (!r) return false;
    if (r.bits) return !!r.bits[(cx & 31) + (cz & 31) * 32];
    loadIndex(k, r); return undefined;
  }
  function loadIndex(k, r) { return (r.p ||= call(workers[Math.abs(r.x * 3 + r.z) % N], { op: 'index', k }).then((b) => { r.bits = b; mapTodo = true; }, () => { r.bits = new Uint8Array(1024); })); }

  // ---- 3D streaming ----
  let spiral = [], spiralR = 0, plates = [], ground = 64; // plates: chunks with nothing to show yet
  function schedule() {
    if (!dim || view !== '3d') return;
    const rad = S.dist; if (spiralR !== rad) { spiral = []; for (let z = -rad; z <= rad; z++) for (let x = -rad; x <= rad; x++) if (x * x + z * z <= rad * rad + 1) spiral.push([x, z, x * x + z * z]); spiral.sort((a, b) => a[2] - b[2]); spiralR = rad; }
    const ccx = Math.floor(cam.x / 16), ccz = Math.floor(cam.z / 16);
    for (const [k, c] of chunks) { const dx = c.cx - ccx, dz = c.cz - ccz; if (dx * dx + dz * dz > (rad + 2) ** 2) { R.drop(k); chunks.delete(k); touch(); } }
    let left = 0; const wait = [];
    for (const [dx, dz] of spiral) {
      const cx = ccx + dx, cz = ccz + dz, k = cx + ',' + cz; let c = chunks.get(k); if (c && (c.busy || c.gen === gen)) { if (c.busy) { left++; if (c.gen === undefined) wait.push([cx, cz]); } continue; }
      const ex = exists(cx, cz); if (!ex) { if (ex === undefined) left++; continue; } left++; if (!c) wait.push([cx, cz]);
      const w = ownerOf(cx, cz); if (w.busy >= 4) continue;
      if (!c) chunks.set(k, (c = { cx, cz })); c.busy = true; const g = gen, ep = epoch;
      call(w, { op: 'mesh', cx, cz, opts: { sliceY: S.slice, caves: S.caves } }).then((m) => { if (ep !== epoch || chunks.get(k) !== c) return; c.busy = false; c.err = null; c.gen = again(m) || c.redo ? -1 : g; c.redo = false; c.want = m && m.want; R.put(k, cx, cz, m); cur.stale = true; touch(); }, (e) => { if (ep !== epoch) return; c.busy = false; c.gen = g; c.err = e.message; meshErrors++; console.warn('chunk', cx, cz, e.message); }).finally(() => { due = true; }); // the next frame hands out more work, once
    }
    pending = left; plates = wait;
  }
  let pending = 0, due = false; const looked = new Set(); // mod blocks whose textures have arrived
  /** Asks for the textures a mesh or map piece still misses. True when they came in the meantime, so it has to be made once more. */
  const again = (m) => { if (!m || !m.want) return false; T.want(m.want); return m.want.some((n) => looked.has(n)); };
  const remesh = () => { gen++; schedule(); };

  // ---- sky ----
  function env() {
    const e = light(); if (!S.sky) e.sky = [13 / 255, 15 / 255, 18 / 255]; return e;
  }
  function light() {
    if (dim && dim.nether) return { sky: [0.2, 0.05, 0.05], day: 1, tint: [1, 0.86, 0.8], bright: S.bright / 100, fog: S.dist * 16 }; if (dim && dim.end) return { sky: [0.06, 0.05, 0.08], day: 1, tint: [0.95, 0.92, 1], bright: S.bright / 100, fog: S.dist * 16 };
    const a = Math.cos(((S.time - 6000) / 24000) * 2 * Math.PI), d = Math.max(0, Math.min(1, a * 2 + 0.5)), dusk = Math.max(0, 1 - Math.abs(a) * 4) * 0.55, mix = (n, m, t) => n.map((v, i) => v + (m[i] - v) * t);
    return { sky: mix(mix([0.05, 0.07, 0.14], [0.6, 0.76, 0.96], d), [0.93, 0.55, 0.32], dusk), day: 0.36 + 0.64 * d, tint: mix([0.62, 0.74, 1], [1, 1, 1], d), bright: S.bright / 100 + (S.slice < 320 && dim && dim.kind !== 'flat' ? 0.14 : 0), fog: Math.max(64, S.dist * 16) };
  }

  // ---- controls ----
  const keys = new Set(), held = (a) => { for (const k of keys) if (P.K.action(k) === a) return 1; return 0; }; let last = performance.now(), drag = null;
  const typing = (e) => /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) && e.target.type !== 'range' && e.target.type !== 'checkbox';
  const DO = { map: () => setView(view === '3d' ? 'map' : '3d'), panel: () => drawer(!open), measure: () => T.measure(!T.ms.on), bookmark: () => { drawer(true); tabs('places'); setTimeout(() => $('bmIn').focus()); }, zoomin: () => zoomBy(1), zoomout: () => zoomBy(-1), walk: () => X.toggle.walk(), film: () => X.toggle.film() };
  addEventListener('keydown', (e) => {
    if (!world || X.filming || document.querySelector('dialog[open]') || typing(e) || e.ctrlKey || e.metaKey || e.altKey) return; const k = e.code; if (k === 'Escape') return !$('worldMenu').hidden ? worldMenu(false) : T.ms.on ? T.measure(false) : X.escape() || select(null); const a = P.K.action(k); if (!a) return;
    if (/^(Space|Enter)$/.test(k) && e.target.tagName === 'BUTTON') return; if (/^(Arrow|Home|End|Page)/.test(k) && e.target.type === 'range') return; if (MOVES.has(a)) { keys.add(KeyMap.of(k)); e.preventDefault(); return touch(); } if (e.repeat && !a.startsWith('zoom')) return; e.preventDefault(); DO[a]();
  });
  addEventListener('keyup', (e) => keys.delete(KeyMap.of(e.code))); addEventListener('blur', () => keys.clear());
  const gl = $('gl'), dpr = () => Math.min(2, devicePixelRatio || 1), ptrs = new Map();
  gl.addEventListener('pointerdown', (e) => { gl.setPointerCapture(e.pointerId); ptrs.set(e.pointerId, [e.clientX, e.clientY]); drag = { x: e.clientX, y: e.clientY, moved: 0, b: e.button }; gl.classList.add('drag'); if (document.activeElement) document.activeElement.blur(); });
  gl.addEventListener('pointermove', (e) => {
    if (X.walking && X.locked()) return; cur.at = [e.clientX, e.clientY]; cur.stale = true; const p = ptrs.get(e.pointerId); if (!p || !drag) return; const dx = e.clientX - p[0], dy = e.clientY - p[1];
    if (ptrs.size === 2) { const o = [...ptrs.entries()].find(([i]) => i !== e.pointerId)[1], a = Math.hypot(p[0] - o[0], p[1] - o[1]), b = Math.hypot(e.clientX - o[0], e.clientY - o[1]); if (!X.walking) { fly((b - a) * 0.25); pan(dx / 2, dy / 2); } }
    else if (!X.walking && (drag.b === 2 || drag.b === 1)) pan(dx, dy); else [cam.yaw, cam.pitch] = dragLook(cam.yaw, cam.pitch, dx, dy, P.camera);
    p[0] = e.clientX; p[1] = e.clientY; drag.moved += Math.abs(dx) + Math.abs(dy); touch();
  });
  const up = (e) => { ptrs.delete(e.pointerId); if (!drag) return; const d = drag; if (!ptrs.size) { drag = null; gl.classList.remove('drag'); } if (d.moved < 5 && d.b === 0 && e.type === 'pointerup' && world && !X.walking) pickAt(e.clientX, e.clientY); };
  gl.addEventListener('pointerup', up); gl.addEventListener('pointercancel', up); gl.addEventListener('pointerleave', () => { cur.at = null; setCursor(null); }); gl.addEventListener('contextmenu', (e) => e.preventDefault());
  gl.addEventListener('wheel', (e) => { e.preventDefault(); const d = e.deltaY || e.deltaX; if (world && !X.walking && !X.filming) fly(-Math.sign(d) * Math.min(60, Math.abs(d)) * 0.14 * (P.camera.wheel / 100) * (held('fast') ? 4 : 1)); }, { passive: false });
  const fly = (d) => { cam.x += R.F[0] * d; cam.y += R.F[1] * d; cam.z += R.F[2] * d; touch(); };
  const pan = (dx, dy) => { const k = 0.09; for (const [i, a] of [[0, 'x'], [1, 'y'], [2, 'z']]) cam[a] += (-R.R[i] * dx + R.U[i] * dy) * k; touch(); };
  let going = [0, 0, 0]; // blocks a second along x, y and z
  function move(dt) {
    if (X.walking && view === '3d') { going = [0, 0, 0]; return X.walkStep(dt, held); }
    if (!world || view === 'map') going = [0, 0, 0]; if (!world || (!keys.size && !going.some(Boolean))) return; const v = P.speed * (held('fast') ? 4 : 1), f = held('forward') - held('back'), r = held('right') - held('left'), u = held('up') - held('down');
    if (view === 'map') { if (f || r) { const k = (v * dt * 25) / M.s; M.x += r * k; M.z -= f * k; mapMoved(); } return; } // at the usual speed about 550 pixels a second, however far it is zoomed out
    const want = flySpeed(cam.yaw, cam.pitch, f, r, u, v, P.camera); going = P.camera.glide ? glideTo(going, want, dt) : want; if (!going.some(Boolean)) return; cam.x += going[0] * dt; cam.y += going[1] * dt; cam.z += going[2] * dt; touch();
  }

  // ---- frame loop: only draws when something changed ----
  // On slow graphics the picture gets coarser while it moves and sharpens again as soon as it rests.
  // Loading chunks also delays frames, but that is not the graphics card's fault, so only frames without loading count (except when there is no card).
  const floor = R.soft ? 0.3 : 0.6; let quality = 1, ceil = 1, calm = 0, slow = 0, drew = false, movedAt = 0, seen = ''; const took = [];
  function tune(ms) {
    if (document.hidden || ms > 3000) return; took.push(ms); if (took.length < 6) return; const m = took.sort((a, b) => a - b)[3]; took.length = 0;
    if (m <= 25) slow = 0; if (m > 25 && quality > floor) { if (!R.soft && ++slow < 4) return; ceil = quality; quality = Math.max(floor, quality * Math.max(0.5, Math.sqrt(16 / m))); calm = 0; } else if (m < 19 && quality < 1 && ++calm > 15) { quality = Math.min(1, ceil * 0.95, quality * 1.12); calm = 0; }
  }
  function frame(now) {
    requestAnimationFrame(frame); const gap = now - last, dt = Math.min(0.1, gap / 1000); last = now; if (X.filming) return;
    if (due) { due = false; schedule(); }
    const cover = world && open && !smallScreen() ? $('panel').offsetWidth + 12 : 0; if (inset !== cover) { inset = still() || Math.abs(cover - inset) < 1 ? cover : inset + (cover - inset) * Math.min(1, dt * 18); touch(); mapMoved(); }
    if (view === 'map') { move(dt); return drawMap(); }
    if (!dim) return; if (X.playing) X.playStep(now); if (cur.at && cur.stale && !drag && drawn && now - cur.t > (R.soft ? 400 : 50)) { cur.stale = false; cur.t = now; const h = R.pick(...pixel(...cur.at)); setCursor(h && h.block, h && h.t); }
    move(dt); const pose = [cam.x, cam.y, cam.z, cam.yaw, cam.pitch].join(); if (pose !== seen) { seen = pose; movedAt = now; cur.stale = true; }
    const moving = drag || now - movedAt < 250 || (R.soft && pending > 0), full = R.soft ? Math.min(1, dpr()) : dpr(), px = moving ? full * quality : full, w = Math.max(1, Math.round(vw() * px)), h = Math.max(1, Math.round(innerHeight * px)); if (gl.width !== w || gl.height !== h) { gl.width = w; gl.height = h; touch(); }
    if (plates.length && world && !still() && !R.soft) dirty = true; // the placeholders shimmer
    if (!dirty) { drew = false; took.length = 0; return; } dirty = false; if (!R.soft && pending) took.length = slow = 0; else if (drew && moving) tune(gap); drew = true; const e = env(); R.setCamera(cam, w / h, Math.max(400, S.dist * 24 + Math.abs(cam.y - 60) * 1.5), -inset / vw()); R.render(e, sel, { list: plates, y: ground, t: still() ? 0 : now / 1000 }, outline()); drawn = true; pill(); drawMarks();
  }
  const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches; let drawn = false;
  const pixel = (x, y) => { const r = gl.getBoundingClientRect(); return [((x - r.left) / r.width) * gl.width, ((y - r.top) / r.height) * gl.height]; };
  /** With chunk borders on, the chunk under the cursor gets a box around it, as with F3 + G in the game. */
  const outline = () => { const p = S.grid && (cur.p || sel), c = p && R.chunks.get((p[0] >> 4) + ',' + (p[2] >> 4)); return c ? [c.cx, c.cz, c.y0, c.y1] : null; };
  setInterval(() => { if (X.filming) return; schedule(); hudBusy(); if (!cur.p && performance.now() - movedAt > 200) ask(); }, 120);
  const COMP = ['south', 'south-west', 'west', 'north-west', 'north', 'north-east', 'east', 'south-east'];

  // ---- what the cursor points at: shown in the status pill and the inspector ----
  const cur = { at: null, p: null, dist: null, info: null, key: '', busy: false, stale: false, t: 0 }, big = (n) => (n === null || n === undefined ? '–' : String(Math.floor(n)).replace('-', '\u2212'));
  /** The cursor, or else the selected block, or else the camera. */
  const point = () => cur.p || sel || (view === 'map' ? [Math.floor(M.x), null, Math.floor(M.z)] : [cam.x, cam.y, cam.z].map(Math.floor));
  function setCursor(p, dist) { cur.p = p || null; cur.dist = dist || null; T.hover(cur.p); if (S.grid) touch(); pill(); ask(); }
  /** Biome and block at that point. One question at a time; if the cursor has moved on by then, the next one follows. */
  async function ask() {
    if (!world || !dim) return; const p = point(), key = [p, view, epoch].join(); if (key === cur.key || cur.busy) return inspectUI(); cur.key = key; const [x, y, z] = p, there = exists(x >> 4, z >> 4), live = !!cur.p; if (there === undefined) cur.key = '';
    if (!there) { cur.info = null; return inspectUI(); } cur.busy = true; const block = live && view === '3d', r = await call(ownerOf(x >> 4, z >> 4), block ? { op: 'block', x, y, z } : { op: 'column', x, z, sliceY: S.slice }).catch(() => null); cur.busy = false;
    const same = [point(), view, epoch].join() === key; cur.info = same ? r : cur.info; if (same && r && live && view === 'map' && cur.p[1] === null) { cur.p[1] = r.y; cur.key = [cur.p, view, epoch].join(); } pill(); same ? inspectUI() : ask();
  }
  function pill() {
    if (!world) return; const p = cur.p || (view === 'map' ? [M.x, null, M.z] : [cam.x, cam.y, cam.z]), live = !!cur.p; text('px', big(p[0])); text('py', big(p[1])); text('pz', big(p[2]));
    if (pill.live !== live) { pill.live = live; $('pillIc').replaceChildren(icon(live ? 'crosshair' : 'camera')); $('pillIc').className = live ? 'live' : ''; $('pillIc').dataset.tip = live ? 'Position under the cursor' : 'Position of the camera'; }
    text('zoom', view === 'map' ? (M.s >= 0.1 ? Math.round(M.s * 100) : (M.s * 100).toFixed(1)) + '%' : cur.dist ? Math.round(cur.dist) + ' m' : '–'); $('zoom').dataset.tip = view === 'map' ? 'Zoom: 100% is one pixel per block' : 'Distance to the cursor'; $('zout').disabled = view === 'map' && M.s <= 0.02; $('zin').disabled = view === 'map' && M.s >= 24;
  }
  function inspectUI() {
    if (!open || $('t-inspect').hidden || !world) return; const p = point(), i = cur.info, from = cur.p ? 'Cursor' : sel ? 'Selection' : 'Camera', t = (((cam.yaw / (2 * Math.PI)) % 1) + 1) % 1; text('chFrom', from); $('chFrom').className = cur.p ? 'tag live' : 'tag';
    text('chAt', `${big(p[0] >> 4)}, ${big(p[2] >> 4)}`); text('chIn', `${p[0] & 15}, ${p[2] & 15}`); text('chReg', dim.kind === 'region' ? `r.${p[0] >> 9}.${p[2] >> 9}.${/McRegion/.test(dim.format) ? 'mcr' : 'mca'}` : '–'); text('chSpent', T.spent(p[0] >> 4, p[2] >> 4) || '–'); const sl = X.isSlime(p[0] >> 4, p[2] >> 4); text('chSlime', sl === null ? '–' : sl ? 'Yes' : 'No'); text('chBiome', i && i.biome ? pretty(i.biome) : '–'); text('chBlock', i ? pretty(i.name) : exists(p[0] >> 4, p[2] >> 4) === false ? 'Not generated' : '–');
    text('chCam', `${big(cam.x)} ${big(cam.y)} ${big(cam.z)}, ${COMP[Math.round(t * 8) % 8]}`);
  }
  const zoomBy = (d) => (view === 'map' ? zoomAt(d > 0 ? 1.5 : 1 / 1.5, midX(), innerHeight / 2) : fly(d * 14)); $('zin').onclick = () => zoomBy(1); $('zout').onclick = () => zoomBy(-1);
  function hudBusy() {
    if (!world) return; const n = view === 'map' ? mapLeft : pending, t = opening || (n ? (view === 'map' ? `Drawing ${n} tiles` : `Loading ${n} chunks`) : T.loading ? 'Loading mod textures' : ''), bad = t ? [] : view === 'map' ? [...tiles.values()].flatMap((q) => (q.bad || []).flatMap((l) => l || [])) : [...chunks.values()].filter((c) => c.err).map((c) => c.err);
    $('busy').className = t ? 'on' : ''; text('busy', t || (bad.length ? `${big(bad.length)} chunk${bad.length > 1 ? 's' : ''} could not be read` : '')); if (bad.length) $('busy').dataset.tip = `They are damaged or still being saved by the game: ${bad[0]}`; else delete $('busy').dataset.tip;
  }
  let opening = '';
  // [keys the user can change] or a fixed text, and what it does
  const KEYS = { '3d': [[['forward', 'left', 'back', 'right'], 'Fly'], [['up', 'down'], 'Up and down'], [['fast'], 'Faster'], ['Drag', 'Look around'], ['Right-drag', 'Slide sideways'], ['Wheel', 'Move forward and back'], ['Click', 'Inspect a block or image'], [['walk'], 'Walk around'], [['measure'], 'Measure or select an area'], [['film'], 'Make a video'], [['bookmark'], 'Bookmark this place'], [['map'], 'Switch to the map'], [['panel'], 'Show or hide inspector']], map: [[['forward', 'left', 'back', 'right'], 'Move'], [['fast'], 'Faster'], ['Drag', 'Pan'], ['Wheel', 'Zoom'], ['Click', 'Inspect a spot'], [['measure'], 'Measure or select an area'], [['bookmark'], 'Bookmark this place'], [['map'], 'Switch to 3D'], [['panel'], 'Show or hide inspector']] };
  function helpUI(open) { if (open !== undefined) { $('help').hidden = !open; $('helpBtn').setAttribute('aria-expanded', open); } $('keys').replaceChildren(...KEYS[view].flatMap(([k, t]) => [el('dt', {}, ...(Array.isArray(k) ? k.map((q) => P.name(q)) : [k]).map((q) => el('kbd', { textContent: q }))), el('dd', { textContent: t })])); }
  $('helpEdit').onclick = () => { drawer(true); tabs('view'); $('keysTop').scrollIntoView({ block: 'start' }); };
  $('helpBtn').onclick = () => { helpUI($('help').hidden); }; $('helpClose').onclick = () => { helpUI(false); try { localStorage.setItem('mcwv-help', 'seen'); } catch (e) {} };

  // ---- inspector ----
  async function pickAt(x, y) {
    const [qx, qy] = pixel(x, y), h = R.pick(qx, qy), pic = R.pics.hit(R.ray(qx, qy)); touch(); if (T.picking) return T.click(h && h.block);
    if (pic && (!h || pic[0] < h.t + 0.15)) { const [, p, w, hh] = pic; return select([p.x + p.n[0] * 0.05, p.y + p.n[1] * 0.05, p.z + p.n[2] * 0.05].map(Math.floor), { pic: p, size: p.full || [w, hh] }); } if (!h) return select(null);
    const [bx, by, bz] = h.block; const i = await call(ownerOf(bx >> 4, bz >> 4), { op: 'block', x: bx, y: by, z: bz }).catch(() => null); if (i) select([bx, by, bz], i);
  }
  const itemRow = (i) => { const id = i.id === undefined ? '?' : itemId(i), notes = i.id === undefined ? [] : itemNotes(i); return el('li', { className: 'it' }, T.itemIcon(id), el('span', { textContent: pretty(id.replace(/^.*:/, '')) + (notes.length ? ` (${notes.join(', ')})` : '') }), el('span', { textContent: '×' + (i.count ?? i.Count ?? 1) })); };
  const lineText = (t) => textRuns(t).map((r) => r.t).join('').trim();
  /** quiet: leave the inspector on the tab it shows. */
  function select(p, i, quiet) {
    sel = p; selInfo = i; cur.key = ''; touch(); mapDirty = true; const box = $('inspect'); box.replaceChildren(); $('selClose').hidden = !p; if (!p) { box.textContent = 'Click a block, picture or map spot to see its details.'; return ask(); } if (!quiet) { tabs('inspect'); $('t-inspect').scrollTop = 0; drawer(true); }
    if (i.pic) { const q = i.pic, kind = q.src[0], dl = el('dl', { className: 'data' }); for (const [a, b] of [['Position', p.join(' ')], ['Size', `${i.size[0]} × ${i.size[1]} blocks`], ['Kind', kind === 'i' ? 'Images plugin picture' : kind === 'm' ? 'Map in an item frame' : 'Painting']]) dl.append(el('dt', { textContent: a }), el('dd', { textContent: b })); box.append(el('h3', { textContent: kind === 'p' ? pretty(q.src.slice(2).replace(/^.*:/, '')) : q.label }), dl); return; }
    const rows = [['Position', p.join(' ')], ['Chunk', `${p[0] >> 4} ${p[2] >> 4}`]]; if (i.biome) rows.push(['Biome', pretty(i.biome)]); for (const k in i.props) rows.push([k.replace(/_/g, ' '), i.props[k]]); rows.push(['Stored light', `sky ${i.sky}, block ${i.block}`]);
    const dl = el('dl', { className: 'data' }); for (const [a, b] of rows) dl.append(el('dt', { textContent: a[0].toUpperCase() + a.slice(1) }), el('dd', { textContent: b, className: /\d/.test(b) ? '' : 'words' }));
    box.append(el('h3', {}, el('i', { style: `background:#${(i.color & 0xffffff).toString(16).padStart(6, '0')}` }), pretty(i.name)), dl);
    const be = i.be; if (be) {
      const items = be.Items || be.items, ul = el('ul'), sides = [be.front_text, be.back_text].filter(Boolean).flatMap((s) => (s.messages || []).map(lineText)), lines = [be.Text1, be.Text2, be.Text3, be.Text4].map(lineText).concat(sides).filter(Boolean);
      for (const l of lines) ul.append(el('li', { textContent: '“' + l + '”' })); if (Array.isArray(items)) { if (!items.length) ul.append(el('li', { textContent: 'Empty' })); items.forEach((x) => ul.append(itemRow(x))); }
      if (be.LootTable) ul.append(el('li', { textContent: 'Unopened loot: ' + pretty(be.LootTable.split('/').pop()) })); const mob = be.EntityId || (be.SpawnData && (be.SpawnData.id || (be.SpawnData.entity && be.SpawnData.entity.id))); if (mob) ul.append(el('li', { textContent: 'Spawns ' + pretty(mob).toLowerCase() })); if (ul.children.length) box.append(ul);
    }
    if (view === 'map') box.append(el('div', { className: 'btns' }, el('button', { className: 'btn main', textContent: 'View here in 3D', on: { click: () => { flyTo(...p); setView('3d'); } } })));
  }

  // ---- map ----
  const mc = $('map'), mx = mc.getContext('2d'), M = { x: 0, z: 0, s: 1 }; let tiles = new Map(), mapDirty = true, mapTodo = true, mapLeft = 0, mapGen = 0, mdrag = null;
  const CELL = 8; // chunks per map job; 4x4 jobs make one 512px region tile
  function mapSchedule() {
    if (!dim || view !== 'map') return; const w = vw() / M.s, h = innerHeight / M.s, x0 = M.x - midX() / M.s, r0 = Math.floor(x0 / 512), r1 = Math.floor((x0 + w) / 512), q0 = Math.floor((M.z - h / 2) / 512), q1 = Math.floor((M.z + h / 2) / 512), jobs = []; let left = 0;
    const regs = dim.kind === 'region' ? [...regionIdx.values()] : bounds.regs;
    for (const r of regs) {
      if (r.x < r0 || r.x > r1 || r.z < q0 || r.z > q1) continue; const k = r.x + ',' + r.z; let t = tiles.get(k); if (!t) tiles.set(k, (t = { x: r.x, z: r.z, cv: null, mini: null, st: new Uint8Array(16) })); t.used = performance.now();
      if (!t.cv && t.mini && M.s >= 0.2) t.st.fill(0);
      for (let j = 0; j < 16; j++) if (!t.st[j]) { left++; const cx = r.x * 32 + (j & 3) * CELL, cz = r.z * 32 + (j >> 2) * CELL; jobs.push([(cx * 16 + 64 - M.x) ** 2 + (cz * 16 + 64 - M.z) ** 2, t, j, cx, cz]); } else if (t.st[j] === 1) left++;
    }
    mapLeft = left; jobs.sort((a, b) => a[0] - b[0]);
    for (const [, t, j, cx, cz] of jobs) {
      const w = ownerOf(cx, cz); if (w.busy >= 2) continue; if (dim.kind === 'region') { const r = regionIdx.get(t.x + ',' + t.z); if (!r.bits) { loadIndex(t.x + ',' + t.z, r); continue; } let any = 0; for (let a = 0; a < CELL; a++) for (let b = 0; b < CELL; b++) any |= r.bits[((cx + a) & 31) + ((cz + b) & 31) * 32]; if (!any) { t.st[j] = 2; mapLeft--; continue; } }
      t.st[j] = 1; const g = mapGen, ep = epoch;
      call(w, { op: 'map', cx, cz, n: CELL, sliceY: S.slice }).then((m) => {
        if (g !== mapGen || ep !== epoch) return; t.st[j] = again(m) || (t.redo && t.redo[j]) ? 0 : 2; if (t.redo) t.redo[j] = false; if (!m) return; const px = m.px; (t.want ||= [])[j] = m.want; (t.bad ||= [])[j] = m.bad; if (!t.cv) { t.cv = el('canvas', { width: 512, height: 512 }); t.c = t.cv.getContext('2d'); if (t.mini) t.c.drawImage(t.mini, 0, 0, 512, 512); } if (!t.mini) { t.mini = el('canvas', { width: 64, height: 64 }); t.m = t.mini.getContext('2d'); }
        const X = (j & 3) * 128, Z = (j >> 2) * 128; t.c.putImageData(new ImageData(px, 128, 128), X, Z); t.m.clearRect(X / 8, Z / 8, 16, 16); t.m.drawImage(t.cv, X, Z, 128, 128, X / 8, Z / 8, 16, 16); mapDirty = true;
      }, () => { if (g === mapGen && ep === epoch) t.st[j] = 2; }).finally(() => { mapTodo = true; });
    }
    const big = [...tiles.values()].filter((t) => t.cv); if (big.length > 160) big.sort((a, b) => a.used - b.used).slice(0, big.length - 160).forEach((t) => { if (!t.st.includes(1)) t.cv = t.c = null; });
  }
  setInterval(() => { if (mapTodo && view === 'map') { mapTodo = false; mapSchedule(); } }, 60);
  const toScreen = (x, z) => [(x - M.x) * M.s + midX(), (z - M.z) * M.s + innerHeight / 2];
  let mapAt = 0;
  /** Placeholders for the 8 x 8 chunk pieces of a region that are not drawn yet. */
  function mapSkeleton(t, x, y) {
    if (!t.st.some((v) => v !== 2)) return; const r = regionIdx.get(t.x + ',' + t.z), c = 128 * M.s, one = c < 5, g = c > 20 ? 1.5 : 0.5, glow = (a) => `rgba(184,199,219,${(0.09 + 0.05 * Math.sin((still() ? 0 : performance.now() / 310) - a * 0.55)).toFixed(3)})`; if (one) { mx.fillStyle = glow(t.x + t.z); mx.fillRect(x + 0.5, y + 0.5, c * 4 - 1, c * 4 - 1); return; }
    for (let j = 0; j < 16; j++) { if (t.st[j] === 2) continue; const a = j & 3, b = j >> 2; if (r && r.bits) { t.has ||= []; if (t.has[j] === undefined) { let any = 0; for (let p = 0; p < CELL; p++) for (let q = 0; q < CELL; q++) any |= r.bits[a * CELL + p + (b * CELL + q) * 32]; t.has[j] = !!any; } if (!t.has[j]) continue; } mx.fillStyle = glow(t.x * 4 + a + t.z * 4 + b); mx.beginPath(); mx.roundRect(x + a * c + g, y + b * c + g, c - 2 * g, c - 2 * g, Math.min(6, c / 10)); mx.fill(); }
  }
  function drawMap() {
    const now = performance.now(); if (mapLeft && !still() && now - mapAt > 40) mapDirty = true; const d = dpr(), w = Math.round(vw() * d), h = Math.round(innerHeight * d); if (mc.width !== w || mc.height !== h) { mc.width = w; mc.height = h; mapDirty = true; } if (!mapDirty) return; mapDirty = false; mapAt = now;
    mx.setTransform(d, 0, 0, d, 0, 0); mx.fillStyle = '#0d0f12'; mx.fillRect(0, 0, vw(), innerHeight); mx.imageSmoothingEnabled = M.s < 1; const sz = 512 * M.s;
    for (const t of tiles.values()) { const [x, y] = toScreen(t.x * 512, t.z * 512); if (x > vw() || y > innerHeight || x + sz < 0 || y + sz < 0) continue; mapSkeleton(t, x, y); const i = M.s < 0.2 || !t.cv ? t.mini : t.cv; if (i) { const a = Math.round(x * d) / d, b = Math.round(y * d) / d; mx.drawImage(i, a, b, Math.round((x + sz) * d) / d - a, Math.round((y + sz) * d) / d - b); } }
    T.under(mx, toScreen); X.under(mx, toScreen);
    const lines = (step, style) => { const k = step * M.s; if (k < 7) return; mx.strokeStyle = style; mx.lineWidth = 1; mx.beginPath(); const [ox, oy] = toScreen(0, 0); for (let x = ((ox % k) + k) % k; x < vw(); x += k) { mx.moveTo(Math.round(x) + 0.5, 0); mx.lineTo(Math.round(x) + 0.5, innerHeight); } for (let y = ((oy % k) + k) % k; y < innerHeight; y += k) { mx.moveTo(0, Math.round(y) + 0.5); mx.lineTo(vw(), Math.round(y) + 0.5); } mx.stroke(); };
    if (S.grid) { lines(16, 'rgba(13,15,18,.4)'); lines(512, 'rgba(16,185,129,.75)'); }
    if (cur.p && 16 * M.s >= 7) { const k = 16 * M.s, [a, b] = toScreen((cur.p[0] >> 4) * 16, (cur.p[2] >> 4) * 16); mx.strokeStyle = '#10b981'; mx.lineWidth = 1.5; mx.strokeRect(a, b, k, k); }
    const mark = (x, z, label, c, img, small) => { const [a, b] = toScreen(x, z); if (a < -99 || b < -30 || a > vw() + 99 || b > innerHeight + 30) return; mx.fillStyle = c; mx.strokeStyle = '#0d0f12'; mx.lineWidth = 2; if (img && img.complete && img.naturalWidth) { mx.imageSmoothingEnabled = false; mx.strokeRect(a - 8, b - 8, 16, 16); mx.drawImage(img, a - 8, b - 8, 16, 16); } else if (small) { mx.beginPath(); mx.arc(a, b, 4.5, 0, 7); mx.stroke(); mx.fill(); } else { mx.fillRect(a - 5, b - 5, 10, 10); mx.strokeRect(a - 5, b - 5, 10, 10); } if (!label) return; mx.font = '600 12px Inter, "Segoe UI", system-ui'; mx.lineWidth = 4; mx.strokeText(label, a + 13, b + 4); mx.fillStyle = '#fff'; mx.fillText(label, a + 13, b + 4); };
    // Images first, then players, waypoints, maps and paintings: earlier ones sit on top, and a label is left out where it would cover one already placed.
    const all = [], put = (...a) => all.push(a), taken = []; const pins = R.pics.on ? placed().filter((p) => p.d === dim) : [], pin = (p) => put(p.at[0], p.at[2], p.name, PIC_COLOR[p.kind]); for (const p of pins) if (p.kind === 'image') pin(p); if (wpOn) for (const p of T.bookmarks()) put(p.pos[0] + 0.5, p.pos[2] + 0.5, p.name, p.color);
    if (plOn) for (const p of places()) put(p.pos[0], p.pos[2], p.name, p.spawn ? '#10b981' : '#f0b75c', faceImg(p.uuid)); if (wpOn) for (const p of waypoints()) put(p.pos[0] + 0.5, p.pos[2] + 0.5, p.name, p.color); for (const p of T.marks()) { const [a, b] = toScreen(p.pos[0], p.pos[2]); if (a > -99 && b > -30 && a < vw() + 99 && b < innerHeight + 30) put(p.pos[0] + 0.5, p.pos[2] + 0.5, p.name, p.color, null, 1); } for (const p of pins) if (p.kind !== 'image') pin(p);
    mx.font = '600 12px Inter, "Segoe UI", system-ui'; for (const m of all) { if (taken.length > 260) { m[2] = ''; continue; } const [a, b] = toScreen(m[0], m[1]), r = [a - 8, b - 8, a + 15 + mx.measureText(m[2]).width, b + 8]; if (taken.some((t) => r[0] < t[2] && r[2] > t[0] && r[1] < t[3] && r[3] > t[1])) m[2] = ''; else taken.push(r); }
    for (const m of all.reverse()) mark(...m);
    T.over(mx, toScreen); const [a, b] = toScreen(cam.x, cam.z); mx.save(); mx.translate(a, b); mx.rotate(cam.yaw + Math.PI); mx.beginPath(); mx.moveTo(0, -11); mx.lineTo(8, 9); mx.lineTo(0, 4); mx.lineTo(-8, 9); mx.closePath(); mx.fillStyle = '#fff'; mx.strokeStyle = '#0d0f12'; mx.lineWidth = 2; mx.fill(); mx.stroke(); mx.restore();
    if (sel) { const [p, q] = toScreen(sel[0], sel[2]), k = Math.max(8, M.s); mx.strokeStyle = '#fff'; mx.lineWidth = 2; mx.strokeRect(p + M.s / 2 - k / 2, q + M.s / 2 - k / 2, k, k); }
  }
  function mapMoved() { mapDirty = mapTodo = true; }
  const mp = new Map(); mc.addEventListener('pointerdown', (e) => { mc.setPointerCapture(e.pointerId); mp.set(e.pointerId, [e.clientX, e.clientY]); mdrag = { moved: 0 }; if (document.activeElement) document.activeElement.blur(); });
  const zoomAt = (f, x, y) => { const wx = (x - midX()) / M.s + M.x, wz = (y - innerHeight / 2) / M.s + M.z; M.s = Math.max(0.02, Math.min(24, M.s * f)); M.x = wx - (x - midX()) / M.s; M.z = wz - (y - innerHeight / 2) / M.s; mapMoved(); };
  const mapSpot = (e) => [Math.floor((e.clientX - midX()) / M.s + M.x), Math.floor((e.clientY - innerHeight / 2) / M.s + M.z)]; mc.addEventListener('pointerleave', () => { mapDirty = true; setCursor(null); });
  mc.addEventListener('pointermove', (e) => {
    const p = mp.get(e.pointerId); if (!p) { const [x, z] = mapSpot(e); if (cur.p && cur.p[0] === x && cur.p[2] === z) return; mapDirty = true; return setCursor([x, null, z]); }
    const dx = e.clientX - p[0], dy = e.clientY - p[1]; if (mp.size === 2) { const o = [...mp.entries()].find(([i]) => i !== e.pointerId)[1]; zoomAt(Math.hypot(e.clientX - o[0], e.clientY - o[1]) / Math.max(1, Math.hypot(p[0] - o[0], p[1] - o[1])), o[0], o[1]); } else { M.x -= dx / M.s; M.z -= dy / M.s; } p[0] = e.clientX; p[1] = e.clientY; mdrag.moved += Math.abs(dx) + Math.abs(dy); mapMoved();
  });
  const mup = async (e) => { mp.delete(e.pointerId); if (!mdrag || mp.size || mdrag.moved > 5 || e.type !== 'pointerup') return; const [x, z] = mapSpot(e), i = await call(ownerOf(x >> 4, z >> 4), { op: 'column', x, z, sliceY: S.slice }).catch(() => null); if (T.picking) return T.click(i && [x, i.y, z]); i ? select([x, i.y, z], i) : select(null); };
  mc.addEventListener('pointerup', mup); mc.addEventListener('pointercancel', mup); mc.addEventListener('wheel', (e) => { e.preventDefault(); zoomAt(Math.exp(-e.deltaY * 0.0016), e.clientX, e.clientY); setCursor([mapSpot(e)[0], null, mapSpot(e)[1]]); }, { passive: false });
  function setView(v) { if (v === 'map') { X.stopWalk(); X.stopPlay(); } $('marks').hidden = v !== '3d'; view = v; cur.p = cur.at = cur.info = null; helpUI(); $('v3d').setAttribute('aria-pressed', v === '3d'); $('vmap').setAttribute('aria-pressed', v === 'map'); gl.hidden = v !== '3d'; mc.hidden = v !== 'map'; if (v === 'map') { M.x = cam.x; M.z = cam.z; mapMoved(); } if (sel) select(sel, selInfo, true); touch(); pill(); hudBusy(); schedule(); ask(); }

  // ---- navigation ----
  const dimMatches = (d, dim_ = dim) => { if (d === undefined || d === null) return dim_.label === 'Overworld'; const m = { 0: 'Overworld', '-1': 'Nether', 1: 'The End', 'minecraft:overworld': 'Overworld', 'minecraft:the_nether': 'Nether', 'minecraft:the_end': 'The End' }[d]; return m ? m === dim_.label : String(d) === dim_.label; };
  function places() { if (!world || !dim) return []; const o = [], i = world.info; if (i.spawn && dim.label === 'Overworld') o.push({ name: 'World spawn', pos: i.spawn, spawn: true }); for (const p of i.players || []) if (dimMatches(p.dim)) o.push(p); return o; }
  function lookFrom(x, y, z, back = 34) { cam.pitch = 0.62; cam.x = x + 0.5 + Math.sin(cam.yaw) * back; cam.z = z + 0.5 - Math.cos(cam.yaw) * back; cam.y = y + back * 0.72; touch(); schedule(); }
  async function flyTo(x, y, z, expose) { // expose: cut away right above this block
    X.stopWalk(); X.stopPlay();
    const top = await call(ownerOf(x >> 4, z >> 4), { op: 'column', x: Math.floor(x), z: Math.floor(z), sliceY: dim.nether ? S.slice : 1e6 }).catch(() => null);
    if (y === null || y === undefined) y = top ? top.y : 70; ground = top ? Math.min(top.y, y + 40) : y;
    if (top && y < top.y - (expose ? 0 : 3)) { setSlice(Math.floor(y) + (expose ? 1 : 3)); lookFrom(x, y, z, 14); } else { if (S.slice < y) setSlice(1e6); lookFrom(x, y, z); } M.x = x; M.z = z; mapMoved();
  }
  async function nearestChunk(x, z) { // somewhere that actually has terrain
    if (dim.kind === 'demo') return [0, 0]; if (dim.kind === 'flat') return [Math.max(0, Math.min(dim.w - 1, x)), Math.max(0, Math.min(dim.l - 1, z))];
    const cx = x >> 4, cz = z >> 4; let best = null, bd = Infinity; const test = (a, b) => { const d = (a - cx) ** 2 + (b - cz) ** 2; if (d < bd) { bd = d; best = [a * 16 + 8, b * 16 + 8]; } };
    if (dim.kind === 'alpha') { if (alphaSet.has(cx + ',' + cz)) return [x, z]; for (const r of dim.alpha) test(r.x, r.z); return best || [x, z]; }
    const near = [...regionIdx.entries()].sort((a, b) => Math.hypot(a[1].x * 32 + 16 - cx, a[1].z * 32 + 16 - cz) - Math.hypot(b[1].x * 32 + 16 - cx, b[1].z * 32 + 16 - cz)).slice(0, 6);
    await Promise.all(near.map(([k, r]) => loadIndex(k, r))); if (exists(cx, cz)) return [x, z]; for (const [, r] of near) for (let i = 0; i < 1024; i++) if (r.bits[i]) test(r.x * 32 + (i & 31), r.z * 32 + (i >> 5)); return best || [x, z];
  }

  // ---- player accounts: IDs become names and faces, through the local server and only when asked ----
  let known = {}; try { known = JSON.parse(localStorage.getItem('mcwv-players')) || {}; } catch (e) {}
  const faces = new Map(), faceImg = (u) => { const f = u && known[u] && known[u].face; if (!f) return null; if (!faces.has(u)) { const i = new Image(); i.onload = () => { mapDirty = true; }; i.src = f; faces.set(u, i); } return faces.get(u); };
  const isAccount = (p) => p.uuid && p.uuid[12] === '4'; // version 3 ids come from offline-mode servers and belong to no account
  function applyNames() { for (const p of (world && world.info.people) || []) if (known[p.uuid] && known[p.uuid].name) p.name = known[p.uuid].name; }
  const served = /^http/.test(location.protocol); let whoOn = true, looking = false; try { whoOn = localStorage.getItem('mcwv-names') !== 'off'; } catch (e) {}
  const unknown = () => [...new Set(((world && world.info.people) || []).filter((p) => isAccount(p) && !known[p.uuid]).map((p) => p.uuid))];
  function whoUI(msg, retry) {
    const ps = (world && world.info.people) || [], acc = ps.some(isAccount), offline = ps.some((p) => p.uuid && p.uuid[12] === '3' && /^Player /.test(p.name)), m = $('whoMsg');
    $('who').hidden = !acc && !offline; $('whoRow').hidden = !served || !acc; $('whoOn').checked = whoOn; $('whoGo').hidden = !retry; m.replaceChildren();
    if (msg) m.textContent = msg; else if (acc && !served) { if (unknown().length) m.append('This copy cannot look up names. Run node serve.js and use ', el('a', { href: 'http://localhost:8765/', textContent: 'localhost:8765', className: 'link' }), ' instead.'); }
    else if (acc) m.textContent = 'Sends player IDs, and nothing else, to Mojang.'; else if (offline) m.textContent = 'These players are from an offline-mode server, so they have no Mojang account.';
  }
  async function skinFace(skin) { const i = new Image(); i.src = skin; await i.decode(); const c = el('canvas', { width: 8, height: 8 }), g = c.getContext('2d'); g.drawImage(i, 40, 8, 8, 8, 0, 0, 8, 8); const hat = g.getImageData(0, 0, 8, 8).data, solid = hat.every((v, k) => k % 4 !== 3 || v === 255); // old skins fill an unused hat with solid colour; the game ignores it
    g.clearRect(0, 0, 8, 8); g.drawImage(i, 8, 8, 8, 8, 0, 0, 8, 8); if (!solid) g.drawImage(i, 40, 8, 8, 8, 0, 0, 8, 8); return c.toDataURL(); }
  async function lookUp() {
    if (looking || !served || !whoOn || !world) return; const w = world, todo = unknown(); if (!todo.length) return;
    looking = true; let i = 0, bad = '', none = 0; whoUI('Asking Mojang for names…');
    const lane = async () => { while (i < todo.length && !bad && whoOn) { const u = todo[i++]; try { const r = await fetch('/api/player/' + u); if (!r.ok) { bad = r.status === 429 ? 'Mojang is limiting requests. Try again in a minute.' : r.status === 404 ? 'This server cannot look up names. Restart it with node serve.js.' : 'Mojang could not be reached.'; break; } const d = await r.json(); if (!d.name) none++; known[u] = { name: d.name, face: d.skin ? await skinFace(d.skin).catch(() => null) : null }; } catch (e) { bad = 'The local server is not answering. Is node serve.js still running?'; } } };
    await Promise.all([lane(), lane(), lane()]); looking = false; try { localStorage.setItem('mcwv-players', JSON.stringify(Object.fromEntries(Object.entries(known).filter(([, v]) => v.name)))); } catch (e) {}
    applyNames(); peopleUI(); wpUI(); mapDirty = true; touch(); if (dim && world.dims.includes(dim)) info(); if (world !== w) { whoUI(); return lookUp(); }
    whoUI(bad || (none ? `${none} ID${none > 1 ? 's have' : ' has'} no Mojang account.` : ''), !!bad);
  }
  $('whoGo').onclick = lookUp; $('whoOn').onchange = (e) => { whoOn = e.target.checked; try { localStorage.setItem('mcwv-names', whoOn ? 'on' : 'off'); } catch (_) {} whoUI(); lookUp(); };

  // ---- pictures, waypoints and other files around the save ----
  const canvasOf = (px, w, h) => { const c = el('canvas', { width: w, height: h }); c.getContext('2d').putImageData(new ImageData(px, w, h), 0, 0); return c; };
  R.pics.changed = touch;
  R.pics.load = async (src) => {
    const w = world, id = src.slice(2); if (!w) return null;
    if (src[0] === 'i') return canvasOf(mapPixels(w.tiles.get(src)), 128, 128);
    if (src[0] === 'm') { const e = w.maps && w.maps.get(+id); if (!e) return null; const r = NBT.parse(await autoInflate(await readEntry(e))), d = r.data || r; return d.colors && d.colors.length === 16384 ? canvasOf(mapPixels(d.colors), 128, 128) : null; }
    const s = R.pics.sizes[id], names = [s && s[2], id].filter(Boolean); for (const n of names) for (const p of [w.art, ...stack().slice().reverse()]) if (p && p.paint && p.paint[n]) return createImageBitmap(new Blob([p.paint[n]], { type: 'image/png' })); return null;
  };
  function placePictures(w, r) { w.tiles = new Map([...(w.tiles || []), ...r.tiles]); for (const d of w.dims) d.pics = (d.pics || []).filter((p) => !r.tiles.has(p.src)).concat(r.pics.filter((p) => p.world === d.folder || (w.dims.length === 1 && r.pics.every((q) => q.world !== d.folder)))); w.pictures = r.images; w.placed = null; }
  function placeHomes(w, list) { let n = 0; for (const h of list) { const d = w.dims.find((q) => q.folder === h.world) || (w.dims.length === 1 && !w.dims[0].nether && !w.dims[0].end && !/_(nether|the_end)$/.test(h.world) ? w.dims[0] : null); if (!d || w.wps.some((q) => q.home === h.name && q.owner === h.owner && q.pos.join() === h.pos.join())) continue; w.wps.push({ name: h.name, home: h.name, owner: h.owner, pos: h.pos, dim: d.nether ? 'minecraft:the_nether' : d.end ? 'minecraft:the_end' : 'minecraft:overworld', color: h.owner ? '#a8d659' : '#ffd45e' }); n++; } return n; }
  async function findExtras(w) {
    const all = w.all || [], up = w.root.includes('/') ? w.root.slice(0, w.root.lastIndexOf('/') + 1) : '', db = all.find((e) => e.path.toLowerCase() === (up + 'plugins/Images/images.db').toLowerCase()); w.tiles = new Map();
    if (db) try { placePictures(w, await readImagesPlugin(db)); } catch (e) { console.warn(e); toast('The Images plugin database could not be read: ' + e.message); }
    try { const r = await readWaypoints(all, w.folder || ''); w.wps = r.list; w.wpFiles = r.files; } catch (e) { console.warn(e); }
    try { placeHomes(w, await readHomes(all.filter((e) => e.path.startsWith(up + 'plugins/')))); } catch (e) { console.warn(e); }
    w.art = { paint: {}, psize: {} }; const pre = w.root ? w.root + '/' : ''; for (const e of all) if (e.path.startsWith(pre + 'datapacks/')) { if (/\.zip$/i.test(e.path)) { if (e.size < 6e7 && e.file) for (const z of await openZip(e.file).catch(() => [])) await paintEntry(w.art, z); } else await paintEntry(w.art, e); }
    if (w.resources && w.resources.file && w.resources.size < 3e8) for (const z of await openZip(w.resources.file).catch(() => [])) await paintEntry(w.art, z); R.pics.sizes = Object.assign({}, PAINTINGS, ...stack().map((p) => p.psize || {}), w.art.psize);
  }
  /** Files added by hand while a world is open. True when something in them was usable. */
  async function addExtras(entries) {
    const w = world; let note = []; for (const e of entries.filter((x) => /\.db$/i.test(x.path))) try { const r = await readImagesPlugin(e); placePictures(w, r); note.push(`${r.images} pictures`); R.pics.clear(); await openDimAgain(); } catch (err) { console.warn(err); }
    const here = dim.nether ? 'minecraft:the_nether' : dim.end ? 'minecraft:the_end' : 'minecraft:overworld'; let r = await readWaypoints(entries, w.folder || '', here); if (!r.list.length) r = await readWaypoints(entries, null, here);
    if (r.list.length) { const had = new Set(w.wps.map((x) => x.name + x.pos + x.dim)); w.wps.push(...r.list.filter((x) => !had.has(x.name + x.pos + x.dim))); note.push(`${r.list.length} waypoints`); }
    const homes = placeHomes(w, await readHomes(entries)); if (homes) note.push(`${homes} homes and warps`);
    const said = note.length ? 'Added ' + note.join(' and ') + '.' : 'Nothing usable in those files.'; if ($('t-places').hidden) toast(said, true);
    wpUI(note.length ? 'Added ' + note.join(' and ') + '.' : 'Nothing usable in those files.'); mapDirty = true; touch(); return note.length > 0;
  }
  const openDimAgain = async () => { const c = { ...cam }, s = S.slice; await openDim(dim); Object.assign(cam, c); setSlice(s); M.x = c.x; M.z = c.z; touch(); schedule(); };
  $('wpAdd').onclick = $('picAdd').onclick = () => $('fExtra').click(); $('wpq').oninput = () => wpUI(); $('fExtra').onchange = (e) => { const f = fromFiles(e.target.files); e.target.value = ''; if (f.length) addExtras(f); };

  let wpOn = true; let plOn = true; $('wpOn').onchange = (e) => { wpOn = e.target.checked; mapDirty = true; touch(); }; $('plOn').onchange = (e) => { plOn = e.target.checked; mapDirty = true; touch(); }; $('gridOn').onchange = (e) => { S.grid = e.target.checked; mapDirty = true; touch(); }; $('skyOn').onchange = (e) => { S.sky = e.target.checked; touch(); }; $('picOn').onchange = (e) => { R.pics.on = e.target.checked; mapDirty = true; touch(); };
  /** Waypoints in the open dimension, with the last deaths and beds that player files record. */
  function waypoints() {
    if (!world || !dim) return []; const o = (world.wps || []).filter((w) => dimMatches(w.dim)).map((w) => { if (!w.owner) return w; const p = (world.info.people || []).find((q) => q.uuid === w.owner); return { ...w, name: `${p ? p.name : 'Player ' + w.owner.slice(0, 8)}: ${w.home}` }; }); if ((world.info.people || []).length > 40) return o;
    for (const p of world.info.people || []) { if (p.death && dimMatches(p.death.dim) && !o.some((w) => w.death && w.pos.join() === p.death.pos.join())) o.push({ name: `${p.name}: last death`, pos: p.death.pos, color: '#ff7a66', auto: true }); if (p.bed && dimMatches(p.bed.dim)) { const same = o.find((w) => w.bed && w.pos.join() === p.bed.pos.join()); if (same) { same.bed.push(p.name); same.name = same.bed.length > 3 ? `${same.bed.length} players: respawn point` : same.bed.join(', ') + ': respawn point'; } else o.push({ name: `${p.name}: respawn point`, pos: p.bed.pos, color: '#8fb8ff', auto: true, bed: [p.name] }); } } return o;
  }
  const PIC_COLOR = { image: '#e58bd0', map: '#e8d9a8', painting: '#c39bff' };
  /** Every picture found in this world: plugin images and walls of maps as one entry each, at the middle of their tiles. */
  function placed() {
    if (!world) return []; if (world.placed) return world.placed; const out = [], mid = (g) => ['x', 'y', 'z'].map((a) => g.reduce((s, p) => s + p[a], 0) / g.length), wide = (g, a) => Math.max(...g.map((p) => Math.floor(p[a]))) - Math.min(...g.map((p) => Math.floor(p[a]))) + 1, add = (d, kind, name, g, size) => out.push({ d, kind, name, n: g[0].n, up: upFor(g[0].n), size, at: mid(g), tiles: g });
    for (const d of world.dims) {
      const by = new Map(), hung = d.hung || []; for (const p of d.pics || []) { const k = p.src.split(':')[1]; by.has(k) ? by.get(k).push(p) : by.set(k, [p]); } for (const g of by.values()) add(d, 'image', g[0].label, g, g[0].full || [1, 1]);
      for (const g of mapGroups(hung.filter((p) => p.src[0] === 'm')).sort((a, b) => b.length - a.length)) { const n = g[0].n, size = n[1] ? [wide(g, 'x'), wide(g, 'z')] : [wide(g, n[0] ? 'z' : 'x'), wide(g, 'y')]; add(d, 'map', g.length === 1 ? g[0].label : `${g.length} maps`, g, size); }
      for (const p of hung.filter((q) => q.src[0] === 'p').sort((a, b) => (a.src < b.src ? -1 : a.src > b.src ? 1 : a.x - b.x))) add(d, 'painting', pretty(p.src.slice(2).replace(/^.*:/, '')), [p], R.pics.sizeOf(p));
    }
    const rank = { image: 0, map: 1, painting: 2 }; return (world.placed = out.sort((a, b) => rank[a.kind] - rank[b.kind]));
  }
  let picKind = 'all', scanRun = 0, autoCaves = false;
  function picsUI() {
    const all = placed(), sc = (world && world.scan) || {}, server = world && !world.pictures && (world.all || []).some((e) => e.path === (world.root ? world.root + '/' : '') + 'uid.dat'), kinds = [['image', 'Images'], ['map', 'Maps'], ['painting', 'Paintings']].filter(([k]) => all.some((p) => p.kind === k)); if (!kinds.some(([k]) => k === picKind)) picKind = 'all';
    const q = $('picq').value.trim().toLowerCase(), l = all.filter((p) => (picKind === 'all' || p.kind === picKind) && p.name.toLowerCase().includes(q)), key = [all.length, picKind, q, dim && dim.label, world && world.folder, R.pics.gen].join('|');
    $('picOn').disabled = !all.length; $('picKinds').hidden = kinds.length < 2; $('picKinds').replaceChildren(...[['all', 'All'], ...kinds].map(([k, t]) => { const b = el('button', { textContent: t, on: { click: () => { picKind = k; picsUI(); $('t-pics').scrollTop = 0; } } }); b.setAttribute('aria-pressed', k === picKind); return b; })); $('picq').hidden = all.length < 9;
    if (picsUI.key !== key) { // rebuilding under the pointer would swallow a click, so only when something changed
      picsUI.key = key; thumbs.disconnect(); $('pics').replaceChildren(...kinds.flatMap(([k, t]) => { const g = l.filter((p) => p.kind === k); return g.length ? [kinds.length > 1 ? heading(t, g.length) : null, ...g.slice(0, 1000).map((p) => { const box = el('span', { className: 'thumb' }, dot(PIC_COLOR[p.kind])); box.pic = p; thumbs.observe(box); return row({ icon: box, name: p.name, sub: `${p.size[0]} × ${p.size[1]} blocks${p.d === dim ? '' : ', ' + p.d.label}`, at: spot(p.at), go: () => { away(); goPicture(p); } }); })].filter(Boolean) : []; }));
    }
    $('picMsg').textContent = [sc.on ? `Searching the world for maps and paintings, ${Math.floor((sc.done / sc.total) * 100)}%.` : all.length ? (l.length ? '' : 'Nothing matches.') : 'No images, maps or paintings found in this world.', !sc.on && sc.bad ? `${sc.bad} damaged chunks could not be searched.` : '', server && inApp ? 'This world comes from a server, but no Images plugin database was found beside it.' : server ? 'This world comes from a server. Pictures from the Images plugin are kept outside it: open the whole server folder, or add plugins/Images/images.db below.' : ''].filter(Boolean).join(' '); $('picMsg').hidden = !$('picMsg').textContent;
    $('picAll').hidden = sc.on || !sc.left; $('picAll').textContent = `Search the whole world (${((sc.left || 0) / 1e9).toFixed(1)} GB)`; $('picAdd').hidden = !!(world && world.pictures);
  }
  $('picq').oninput = picsUI;
  /** Small previews, drawn only once their row scrolls into view. */
  const thumbs = new IntersectionObserver((es) => { for (const e of es) if (e.isIntersecting) { thumbs.unobserve(e.target); drawThumb(e.target).catch(() => {}); } }, { root: $('t-pics'), rootMargin: '200px' });
  async function drawThumb(box) {
    const p = box.pic, w = world, k = [p.d.label, p.kind, p.at, p.tiles.length, R.pics.gen].join('|'), got = (w.thumbs ||= new Map()); let c = got.get(k);
    if (!c) {
      const [a, b] = p.size, u = 96 / Math.max(a, b), r = rightOf(p), dotp = (x, y) => x[0] * y[0] + x[1] * y[1] + x[2] * y[2]; c = el('canvas', { width: Math.max(1, Math.round(a * u)), height: Math.max(1, Math.round(b * u)) }); const g = c.getContext('2d'); let any = false;
      for (const t of p.tiles) { const img = await R.pics.load(t.src).catch(() => null); if (!img) continue; any = true; const d = [t.x - p.at[0], t.y - p.at[1], t.z - p.at[2]], tw = p.tiles.length === 1 ? a : 1, th = p.tiles.length === 1 ? b : 1; g.save(); g.imageSmoothingEnabled = img.width > c.width; g.translate(c.width / 2 + dotp(d, r) * u, c.height / 2 - dotp(d, p.up) * u); g.rotate(Math.atan2(dotp(t.up, r), dotp(t.up, p.up))); g.drawImage(img, (-tw * u) / 2, (-th * u) / 2, tw * u, th * u); g.restore(); }
      if (!any || w !== world) return; got.set(k, c);
    }
    box.replaceChildren(c);
  }
  const noSurvey = () => ({ boxes: [], mobs: [], starts: [], portals: [], heat: [], texts: [], load: [] });
  /** Reads every chunk of every dimension once, whenever the workers have no terrain to load: pictures, items, mobs, structures, portals and time spent. */
  async function surveyWorld(w, everything) {
    if (w.scan && !(everything && w.scan.left)) return; const run = ++scanRun, jobs = [], size = (l) => l.reduce((a, r) => a + r.e.size, 0), cell = (r) => (q) => q.x >> 5 === r.x && q.z >> 5 === r.z, region = (d, l, mcc, ents) => l.map((r) => ({ d, r, ents, mcc: (mcc || []).filter(cell(r)) }));
    const terrain = w.dims.reduce((a, d) => a + size(d.regions || []) + size(d.alpha || []), 0), first = !w.scan; if (first) for (const d of w.dims) { d.hung = []; d.survey = noSurvey(); if (d.kind === 'region') jobs.push(...region(d, d.entities || [], d.entMcc, true)); }
    if (first && (w.features || []).length) for (const d of w.dims) { const own = w.features.filter((e) => e.path === [w.root, d.key, 'data', e.path.split('/').pop()].filter(Boolean).join('/')); if (own.length) d.survey.starts.push(...(await oldStructures(own))); }
    const go = everything || terrain < 1.5e9; if (go) for (const d of w.dims) if (d.kind === 'region') jobs.push(...region(d, d.regions, d.mcc)); else if (d.kind === 'alpha') for (let i = 0; i < d.alpha.length; i += 64) jobs.push({ d, alpha: d.alpha.slice(i, i + 64) });
    const sc = (w.scan = { on: jobs.length > 0, done: 0, total: jobs.length, bad: first ? 0 : w.scan.bad, left: go ? 0 : terrain }); let next = 0, shown = 0, pics = 0; const live = () => run === scanRun && w === world, add = (to, l) => { for (const x of l) to.push(x); };
    const refresh = (end) => { if (pics !== (pics = w.dims.reduce((a, d) => a + (d.hung || []).length, 0)) || end) { w.placed = null; mapDirty = true; touch(); } picsUI(); T.surveyed(end); }, one = async (wk, j, m) => { while (live() && ((view === 'map' ? mapLeft : pending) || T.busy)) await new Promise((r) => setTimeout(r, 60)); if (!live()) return; const r = await call(wk, { op: 'survey', ...m }).catch(() => null); if (!live()) return; if (!r) { sc.bad++; return; } sc.bad += r.bad; add(j.d.hung, r.pics); for (const k of ['boxes', 'mobs', 'starts', 'portals', 'heat', 'texts', 'load']) add(j.d.survey[k], r[k]); if (r.portals.length) j.d.survey.gates = null; };
    refresh(true); await Promise.all(workers.map(async (wk) => { while (live() && next < jobs.length) { const j = jobs[next++]; if (j.alpha) await one(wk, j, { alpha: j.alpha }); else for (let k = 0; k < 1024 && live(); k += 32) await one(wk, j, { r: j.r, mcc: j.mcc, ents: j.ents, from: k, to: k + 32 }); if (!live()) return; sc.done++; if (performance.now() - shown > 700) { shown = performance.now(); refresh(); } } }));
    if (live()) { sc.on = false; refresh(true); } else if (sc.on) w.scan = null; // another world was opened part-way: start over next time
  }
  $('picAll').onclick = () => surveyWorld(world, true);
  /** Stands in front of a picture, as far back as it needs or as the room allows. */
  async function goPicture(p) {
    if (p.d !== dim) await openDim(p.d); if (view === 'map') setView('3d'); if (S.slice <= p.at[1] + p.size[1] / 2) setSlice(1e6);
    const want = Math.max(p.size[0] * 0.8, p.size[1]) + 2; let far = 1, dark = false; for (let k = 1; k <= want; k++) { const [x, y, z] = p.at.map((v, i) => Math.floor(v + p.n[i] * k)), b = await call(ownerOf(x >> 4, z >> 4), { op: 'block', x, y, z }).catch(() => null); if (b && !/(^|:)(cave_|void_)?air$/.test(b.name || 'air')) break; far = k; if (k === 1) dark = !!b && b.sky === 0 && !dim.noSky && !dim.nether; }
    if (dark !== S.caves && (dark || autoCaves)) { S.caves = autoCaves = dark; $('caves').checked = dark; remesh(); } // unlit rooms count as caves, which are normally left out
    const [nx, ny, nz] = p.n; Object.assign(cam, { x: p.at[0] + nx * far, y: p.at[1] + ny * far, z: p.at[2] + nz * far, yaw: ny ? Math.atan2(-p.up[0], p.up[2]) : Math.atan2(nx, -nz), pitch: ny * 1.5 }); M.x = p.at[0]; M.z = p.at[2]; mapMoved(); touch(); schedule();
  }
  function wpUI(msg) {
    const every = waypoints(), all = world ? (world.wps || []).length : 0, q = $('wpq').value.trim().toLowerCase(), l = every.filter((w) => w.name.toLowerCase().includes(q)), groups = [['Waypoints', l.filter((w) => !w.home && !w.auto)], ['Homes and warps', l.filter((w) => w.home)], ['Deaths and respawn points', l.filter((w) => w.auto)]].filter((g) => g[1].length);
    $('wpOn').disabled = !every.length; $('wpq').hidden = every.length < 9; $('wps').replaceChildren(...groups.flatMap(([t, g]) => [heading(t, g.length), ...g.slice(0, 500).map((w) => row({ icon: dot(w.color), name: w.name, at: spot(w.pos), go: () => { away(); if (view === 'map') setView('3d'); flyTo(w.pos[0], w.pos[1], w.pos[2]); } }))]));
    $('wpMsg').textContent = msg || (every.length ? (l.length ? '' : 'Nothing matches.') : all ? `None in this dimension, ${all} in others.` : inApp ? 'None were found beside this world. The app looks for JourneyMap and Xaero\u2019s Minimap files, and for GWarp and Essentials homes on servers.' : 'JourneyMap keeps waypoints in journeymap/data, and Xaero\u2019s Minimap in xaero/minimap, both beside the saves folder. Add those files here, or open the whole game or server folder.');
    picsUI();
  }
  const markEls = [];
  function drawMarks() {
    const show = view === '3d' && world ? [...(plOn ? places().map((p) => ({ ...p, color: p.spawn ? '#10b981' : '#f0b75c' })) : []), ...(wpOn ? T.bookmarks().concat(waypoints()) : []), ...T.marks()].map((w) => [w, Math.hypot(w.pos[0] + 0.5 - cam.x, (w.pos[1] ?? 70) + 1.5 - cam.y, w.pos[2] + 0.5 - cam.z)]).sort((a, b) => a[1] - b[1]).slice(0, 60) : [], m = R.vp, taken = []; let n = 0;
    for (const [w, d] of show) {
      const x = w.pos[0] + 0.5 - cam.x, y = (w.pos[1] ?? 70) + 1.5 - cam.y, z = w.pos[2] + 0.5 - cam.z, q = m[3] * x + m[7] * y + m[11] * z + m[15]; if (q <= 0.1) continue; const sx = ((m[0] * x + m[4] * y + m[8] * z + m[12]) / q + 1) * vw() / 2, sy = (1 - (m[1] * x + m[5] * y + m[9] * z + m[13]) / q) * innerHeight / 2; if (sx < 4 || sx > vw() + 20 || sy < 68 || sy > innerHeight + 20) continue; // the header would cover the top
      let e = markEls[n]; if (!e) { e = markEls[n] = el('div', {}, el('i'), el('b'), el('span')); $('marks').append(e); } e.hidden = false; e.style.transform = `translate(${sx.toFixed(1)}px,${sy.toFixed(1)}px) translate(-6px,-50%)`; e.style.opacity = d > 1500 ? 0.55 : 1; e.children[0].style.background = w.color; if (e.children[1].textContent !== w.name) e.children[1].textContent = w.name; e.children[2].textContent = d < 1000 ? Math.round(d) + ' m' : (d / 1000).toFixed(1) + ' km'; const wide = w.name.length * 7.6 + 66, clash = taken.some(([a, b, c]) => Math.abs(b - sy) < 17 && sx < a + c && a < sx + wide); e.classList.toggle('bare', clash); if (!clash) taken.push([sx, sy, wide]); n++; // the nearest one keeps its name
    }
    for (; n < markEls.length; n++) markEls[n].hidden = true;
  }

  // ---- player statistics ----
  function peopleUI() {
    const l = (world && world.info.people) || [], at = (p) => p.pos && world.dims.find((d) => dimMatches(p.dim, d)); tabs(); 
    $('people').replaceChildren(...l.slice(0, 500).map((p) => { const d = at(p), f = known[p.uuid] && known[p.uuid].face; return row({ icon: f ? el('img', { src: f, alt: '' }) : el('span', { className: 'noface' }), name: p.name, sub: !p.pos ? 'No saved position' : d === dim ? spot(p.pos) : `${d ? d.label : 'Another dimension'}, ${spot(p.pos)}`, title: d ? `Go to ${p.name}` : p.name, go: d ? async () => { away(); if (d !== dim) await openDim(d); if (view === 'map') setView('3d'); flyTo(...p.pos.map(Math.floor)); } : null, extra: [p.inv ? tool('bag', `Inventory of ${p.name}`, () => openPlayer(p, 'inv')) : null, p.stats ? tool('chart', `Statistics for ${p.name}`, () => openPlayer(p, 'stats')) : null].filter(Boolean) }); }));
  }
  const num = (v) => Number(v).toLocaleString(), ticks = (t) => { const m = Math.floor(t / 1200), h = Math.floor(m / 60); return h ? `${num(h)} h ${m % 60} min` : m ? `${m} min` : `${Math.floor(t / 20)} s`; }, far = (cm) => (cm >= 1e5 ? `${(cm / 1e5).toLocaleString(undefined, { maximumFractionDigits: 1 })} km` : `${num(Math.round(cm / 100))} m`), sum = (o) => Object.values(o).reduce((a, b) => a + b, 0);
  let shows = 'inv'; $('stView').onclick = (e) => { const b = e.target.closest('button'); if (b && !b.disabled) openPlayer(openPlayer.now, b.dataset.view); };
  /** One player's window: what they carry, or their statistics. */
  async function openPlayer(p, what = shows) {
    if (what === 'stats' && !p.stats) what = 'inv'; if (what === 'inv' && !p.inv && p.stats) what = 'stats'; shows = what; openPlayer.now = p; for (const b of $('stView').children) { b.setAttribute('aria-pressed', b.dataset.view === what); b.disabled = b.dataset.view === 'inv' ? !p.inv : !p.stats; }
    const w = world, dlg = $('stats'), have = w.info.people.filter((q) => q.stats || q.inv), face = known[p.uuid] && known[p.uuid].face; $('stName').textContent = p.name; $('stFace').hidden = !face; if (face) $('stFace').src = face;
    $('stWho').hidden = have.length < 2; $('stWho').replaceChildren(...have.map((q, i) => el('option', { value: i, textContent: q.name, selected: q === p }))); $('stWho').onchange = (e) => openPlayer(have[e.target.value]); if (!dlg.open) dlg.showModal(); $('stBody').classList.toggle('one', what === 'inv'); if (what === 'inv') return $('stBody').replaceChildren(T.inventory(p));
    let s, adv = null; try { s = parseStats(JSON.parse(TD.decode(await readEntry(p.stats)))); } catch (e) { $('stBody').replaceChildren(el('div', { textContent: 'This statistics file could not be read.' })); return; }
    if (p.adv) try { const a = JSON.parse(TD.decode(await readEntry(p.adv))); adv = Object.entries(a).filter(([k, v]) => !/recipes\//.test(k) && v && v.done).length; } catch (e) {}
    const c = s.custom, isTime = (k) => /^(play_time|time_since|total_world_time|sneak_time)/.test(k), isWay = (k) => /_one_cm$/.test(k), isDmg = (k) => /^damage_/.test(k), fight = /^(mob_kills|player_kills|deaths|damage_|raid_|target_hit)/, name = (k) => pretty(k.replace(/_one_cm$/, '').replace(/^play_time$/, 'time_played')), val = (k, v) => (isTime(k) ? ticks(v) : isWay(k) ? far(v) : isDmg(k) ? `${num(Math.round(v / 20))} hearts` : num(v));
    const group = (t, rows) => (rows.length ? [el('h3', { textContent: t }), el('dl', {}, ...rows.flatMap(([a, b]) => [el('dt', { textContent: a }), el('dd', { textContent: b })]))] : []), pick = (f) => Object.entries(c).filter(([k, v]) => f(k) && v).sort((a, b) => b[1] - a[1]), rows = (f) => pick(f).map(([k, v]) => [name(k), val(k, v)]), ways = pick((k) => isWay(k) && k !== 'fall_one_cm');
    const top = [['Time played', c.play_time ? ticks(c.play_time) : null], ['Distance travelled', ways.length ? far(ways.reduce((a, b) => a + b[1], 0)) : null], ['Blocks mined', sum(s.mined) ? num(sum(s.mined)) : null], ['Items crafted', sum(s.crafted) ? num(sum(s.crafted)) : null], ['Mobs killed', c.mob_kills ? num(c.mob_kills) : null], ['Deaths', num(c.deaths || 0)], ['Advancements', adv === null ? null : num(adv)], ['Achievements', s.achievements ? num(Object.keys(s.achievements).length) : null]].filter((r) => r[1] !== null);
    const left = el('div', {}, ...group('Summary', top), ...group('Travel', rows(isWay)), ...group('Combat', rows((k) => fight.test(k) && !/^(deaths|mob_kills)$/.test(k))), ...group('Time', rows((k) => isTime(k) && k !== 'play_time')), ...group('Everything else', rows((k) => !isWay(k) && !isTime(k) && !fight.test(k))));
    const TABS = [['mined', 'Mined'], ['used', 'Used'], ['crafted', 'Crafted'], ['broken', 'Broken'], ['picked_up', 'Picked up'], ['dropped', 'Dropped'], ['killed', 'Killed'], ['killed_by', 'Killed by']].filter(([k]) => Object.keys(s[k]).length), tabs = el('div', { className: 'seg', role: 'group', ariaLabel: 'Category' }), q = el('input', { type: 'search', placeholder: 'Filter by name', ariaLabel: 'Filter by name' }), body = el('tbody'); let tab = TABS[0] && TABS[0][0];
    const fill = () => { const f = q.value.trim().toLowerCase().replace(/ /g, '_'), l = Object.entries(s[tab]).filter(([k]) => k.includes(f)).sort((a, b) => b[1] - a[1]); body.replaceChildren(...l.map(([k, v]) => el('tr', {}, el('td', { textContent: pretty(k) }), el('td', { textContent: num(v) })))); if (!l.length) body.append(el('tr', {}, el('td', { textContent: 'Nothing matches.' }))); };
    tabs.append(...TABS.map(([k, t]) => { const b = el('button', { textContent: t, on: { click: () => { tab = k; for (const o of tabs.children) o.setAttribute('aria-pressed', o === b); fill(); } } }); b.setAttribute('aria-pressed', k === tab); return b; })); q.oninput = fill; if (tab) fill();
    $('stBody').replaceChildren(left, TABS.length ? el('div', {}, tabs, q, el('div', { className: 'scroll' }, el('table', {}, body))) : el('div', { textContent: 'No block or item statistics recorded.' })); left.scrollTop = 0;
  }
  $('stClose').onclick = () => $('stats').close(); $('stats').onclick = (e) => { if (e.target === $('stats')) $('stats').close(); };

  // ---- everything in tools.js ----
  const A = {
    $, el, row, tool, dot, spot, heading, toast, pretty, big, call, workers, newWorker, ownerOf, S, R, M, cam, touch, mapMoved, exists, flyTo, setView: (v) => setView(v), openDim: (d) => openDim(d), openPlayer, away: () => away(), drawer: (o) => drawer(o), select, setSlice: (v) => setSlice(v), schedule, inApp: location.hostname === 'mcwv.localhost' || location.protocol === 'mcwv:', api: (p, body) => api(p, body), diskEntries: (l) => diskEntries(l), fromFiles, addLooks, readPack: (f) => readPack(f), applyPacks: (v) => applyPacks(v), groupKey: (w) => groupKey(w), title: (w) => title(w),
    refresh: () => { if ($('stats').open && shows === 'inv' && openPlayer.now) openPlayer(openPlayer.now, 'inv'); T.findUI(true); }, drawing: () => (view === 'map' ? mapLeft : pending) > 0, redraw: () => { mapDirty = true; }, surveyAll: () => surveyWorld(world, true), setBase: (b, n) => { base = b; if (n !== undefined) note = n; }, layer: (l) => (l < PATTERNS.length ? { size: 16, px: R.proc[l] } : { size: look.size, px: look.list[l - PATTERNS.length] }),
    indexAll: async (x0, z0, x1, z1) => { if (dim.kind === 'region') await Promise.all([...regionIdx].filter(([, r]) => !r.bits && r.x * 512 <= x1 && r.x * 512 + 511 >= x0 && r.z * 512 <= z1 && r.z * 512 + 511 >= z0).map(([k, r]) => loadIndex(k, r))); },
    get world() { return world; }, get dim() { return dim; }, get view() { return view; }, get openId() { return openId; }, get sel() { return sel; }, get packs() { return packs; }, get base() { return base; }, get look() { return look; }, get lazy() { return lazy; }, set lazy(v) { lazy = v; }, set note(v) { note = v; }, get mine() { return mine; }, get regions() { return regionIdx; }, get open() { return open; }, openedAt: 0,
    tab: (t) => tabs(t), noSurvey, waypoints: () => waypoints(), places: () => places(), swapDim, swapBack, freshen, filmed: () => { mapMoved(); schedule(); touch(); }, tileRegions: () => (dim.kind === 'region' ? [...regionIdx.values()] : bounds.regs), setCaves: (on) => { if (S.caves !== on) { S.caves = on; autoCaves = false; $('caves').checked = on; remesh(); } },
    surveyed: () => { world.placed = null; mapDirty = true; touch(); picsUI(); T.surveyed(true); }, infoChanged(more) { applyNames(); if (more) { dimsUI(world); for (const b of $('dims').children) if (!b.rest) b.setAttribute('aria-pressed', b.dim === dim); } info(); peopleUI(); wpUI(); T.findUI(true); mapDirty = true; touch(); lookUp(); },
    /** The block in the middle of the picture. */
    middle: () => { const h = drawn && R.pick(gl.width * (0.5 - inset / vw() / 2), gl.height / 2); return h && h.block; },
    /** Regions on screen, as x0, z0, x1, z1. */
    seen: () => { const [x, z, a, b] = view === 'map' ? [M.x, M.z, vw() / M.s / 2 + 64, innerHeight / M.s / 2 + 64] : [cam.x, cam.z, S.dist * 16 + 32, S.dist * 16 + 32]; return [x - a, z - b, x + a, z + b].map((v) => Math.floor(v / 512)); },
    /** Waits until everything around the camera is there. */
    settled: async (stop) => { const t = performance.now(); while (!stop()) { due = false; schedule(); if (!pending && ![...chunks.values()].some((c) => c.busy) && !(T.loading && performance.now() - t < 15000)) return; await new Promise((r) => setTimeout(r, 3)); } },
    /** One finished picture of the 3D view at any size. Read it from the canvas at once. */
    shoot: (w, h) => { if (gl.width !== w) gl.width = w; if (gl.height !== h) gl.height = h; R.setCamera(cam, w / h, Math.max(400, S.dist * 24 + Math.abs(cam.y - 60) * 1.5)); R.render(env(), null, { list: [], y: ground, t: 0 }, null); },
  };
  /** Shows another dimension, or the same one of another copy, without touching the panels. */
  async function swapDim(d, i) { if (i) d.modIds = i.modIds; readDim(d); await all({ op: 'open', dim: forWorkers(d) }); }
  async function swapBack(d) { await swapDim(d); syncUI(); mapMoved(); schedule(); touch(); }
  /** The game saved these chunks, or made new region files: read them again and redraw what shows them. */
  async function freshen({ add, heads, land, ents }) {
    for (const r of add) if (!r.ents && !r.mcc) regionIdx.set(r.x + ',' + r.z, { x: r.x, z: r.z }); for (const h of heads) { const r = !h.ents && regionIdx.get(h.k); if (!r) continue; r.bits = new Uint8Array(1024); for (let i = 0; i < 1024; i++) r.bits[i] = h.h[i * 4 + 3] && (h.h[i * 4] | h.h[i * 4 + 1] | h.h[i * 4 + 2]) ? 1 : 0; const t = tiles.get(h.k); if (t) t.has = null; }
    const keys = land.concat(ents).map((c) => c.join()); await all({ op: 'fresh', add, heads, chunks: keys }); X.changed(keys); const near = new Set(keys); for (const [x, z] of land) for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) near.add(x + a + ',' + (z + b));
    for (const k of near) { const c = chunks.get(k); if (c) { if (c.busy) c.redo = true; else c.gen = -1; } const [x, z] = k.split(',').map(Number), t = tiles.get((x >> 5) + ',' + (z >> 5)); if (!t) continue; const j = ((z & 31) >> 3) * 4 + ((x & 31) >> 3); if (t.st[j] === 1) (t.redo ||= [])[j] = true; else t.st[j] = 0; } cur.key = ''; due = mapTodo = mapDirty = true; touch();
  }
  let openId = null, mine = [], packs = []; let X = null; const T = startTools(A);

  // ---- opening worlds ----
  const status = (m, err) => { $('startMsg').textContent = m; $('startMsg').className = err ? 'err' : m.endsWith('…') ? 'on' : ''; if (!world) return; opening = !err && m.endsWith('…') ? m : ''; hudBusy(); if (m && !opening && $('start').hidden) toast(m, !err); };
  function fromFiles(list) { return [...list].map((f) => ({ path: cleanPath(f.fullPath || f.webkitRelativePath || f.name), size: f.size, file: f })); }
  // ---- the desktop app: it lists worlds and reads files, and everything else works as in a browser ----
  const inApp = A.inApp, api = async (p, body) => { const r = await fetch('/api/' + p, body ? { method: 'POST', body } : undefined); if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || 'The app did not answer'); return r.json(); };
  const diskEntries = (l) => l.entries.map(([path, size]) => ({ path, size, file: { url: `${location.origin}/api/file/${l.key}/${path.split('/').map(encodeURIComponent).join('/')}`, at: 0, size } }));
  let search = {}, showHidden = false, polling = false; const levels = new Map(); // level.dat facts by world and save time
  const fact = (w) => levels.get(w.id + w.modified) || {}, title = (w) => fact(w).title || w.name, pins = new Set(T.store.get('mcwv-pins', [])), unfolded = new Set(), groupKey = (w) => (w && fact(w).seed ? fact(w).seed + '|' + title(w) : null);
  /** Copies and backups of one world share its seed and name. They sit under the newest one that is not in a backup folder. */
  function mineUI() {
    const q = $('mineq').value.trim().toLowerCase(), hidden = mine.filter((w) => w.hidden).length; if (!hidden) showHidden = false;
    const l = mine.filter((w) => w.hidden === showHidden && `${fact(w).title || ''} ${w.name} ${w.source} ${fact(w).version || ''} ${w.path}`.toLowerCase().includes(q)), key = JSON.stringify([l.map((w) => [w.id, w.modified, fact(w).title, fact(w).seed]), showHidden, openId, search.on && !mine.length, [...pins], [...unfolded]]);
    const by = new Map(); for (const w of l) { const k = groupKey(w) || w.id; by.has(k) ? by.get(k).push(w) : by.set(k, [w]); } const groups = [...by].map(([k, g]) => { const top = g.find((w) => pins.has(w.id)) || g.find((w) => !/backup|staging/i.test(w.path)) || g[0]; return { k, top, rest: g.filter((w) => w !== top) }; });
    $('mine').hidden = !inApp; $('mineq').hidden = mine.length < 7; const count = `${groups.length.toLocaleString()} ${showHidden ? 'hidden ' : ''}world${groups.length === 1 ? '' : 's'}${groups.length < l.length ? ` and ${l.length - groups.length} cop${l.length - groups.length === 1 ? 'y' : 'ies'}` : ''}`;
    $('mineMsg').textContent = search.on ? `${count} so far. Searching your drives, ${search.checked.toLocaleString()} folders checked.` : l.length || mine.length ? count : 'No worlds found on your drives.'; $('mineHidden').hidden = !hidden; $('mineHidden').textContent = showHidden ? 'Back to the list' : `Show ${hidden} hidden`;
    if (mineUI.key === key) return; mineUI.key = key; // leave the rows alone while nothing changed, or a click could land on a row that was just replaced
    const line = (w, g, copy) => { const on = pins.has(w.id), more = !copy && g.rest.length, open = unfolded.has(g.k), pin = tool('star', on ? 'Unpin' : 'Pin to the top', () => { on ? pins.delete(w.id) : pins.add(w.id); T.store.set('mcwv-pins', [...pins]); mineUI(); }), fold = more ? tool('copies', open ? 'Hide the copies' : `Show ${more} cop${more === 1 ? 'y' : 'ies'}`, () => { open ? unfolded.delete(g.k) : unfolded.add(g.k); mineUI(); }) : null; pin.classList.toggle('on', on); if (fold) { fold.classList.add('keep'); fold.setAttribute('aria-expanded', open); }
      const r = row({ icon: w.icon ? el('img', { src: '/api/icon/' + w.id, alt: '', loading: 'lazy' }) : el('span', { className: 'noface' }), name: title(w), sub: [fact(w).version, w.source, copy && /backup/i.test(w.path) ? 'backup' : null].filter(Boolean).join(', '), at: w.modified ? new Date(w.modified).toLocaleDateString() : '', title: w.path, go: () => openMine(w), extra: [fold, pin, tool(w.hidden ? 'show' : 'hide', w.hidden ? 'Put back in the list' : 'Hide from this list. Nothing is deleted.', async () => { await api((w.hidden ? 'show/' : 'hide/') + w.id).catch((e) => toast(e.message)); listMine(); })].filter(Boolean) }); if (w.id === openId) r.classList.add('now'); if (copy) r.classList.add('copy'); return r; };
    const rows = (gs) => gs.flatMap((g) => [line(g.top, g), ...(unfolded.has(g.k) ? g.rest.map((w) => line(w, g, true)) : [])]), up = groups.filter((g) => pins.has(g.top.id)), down = groups.filter((g) => !pins.has(g.top.id));
    const top = $('mineList').scrollTop; $('mineList').replaceChildren(...(up.length ? [heading('Pinned', up.length), ...rows(up), ...(down.length ? [heading('All worlds', down.length)] : [])] : []), ...rows(down), ...(search.on && !mine.length ? [180, 130, 210].map((n) => el('div', { className: 'skel' }, el('i'), el('i', { style: `width:${n}px` }))) : [])); $('mineList').scrollTop = top;
  }
  async function listMine() {
    const r = await api('worlds'); mine = r.worlds; search = { on: r.searching, checked: r.checked }; mineUI(); const l = mine.filter((w) => !levels.has(w.id + w.modified)); let next = 0;
    await Promise.all([0, 1, 2, 3].map(async () => { while (next < l.length) { const w = l[next++], f = {}; levels.set(w.id + w.modified, f); try { const b = await fetch('/api/level/' + w.id), d = NBT.parse(await autoInflate(new Uint8Array(await b.arrayBuffer()))).Data; f.title = d.LevelName; f.version = d.Version && d.Version.Name; const seed = d.WorldGenSettings ? d.WorldGenSettings.seed : d.RandomSeed; if (seed !== undefined) f.seed = String(seed); else { const g = await fetch('/api/seed/' + w.id); if (g.ok) { const r = NBT.parse(await autoInflate(new Uint8Array(await g.arrayBuffer()))); f.seed = String((r.data || r).seed ?? ''); } } } catch (e) { /* the folder name will do */ } } })); if (l.length) mineUI();
    if (search.on && !polling) { polling = true; setTimeout(() => { polling = false; listMine().catch(() => {}); }, 1000); }
  }
  $('mineHidden').onclick = () => { showHidden = !showHidden; mineUI(); $('mineList').scrollTop = 0; }; $('mineq').oninput = mineUI;
  async function openMine(w) { worldMenu(false); try { status('Opening world…'); await openEntries(diskEntries(await api('open/' + w.id)), w.id); } catch (e) { status(e.message, true); } }
  async function pickFolder() {
    const r = await api('pick').catch((e) => { status(e.message, true); return { cancelled: true }; }); if (r.cancelled) return; if (r.entries) { worldMenu(false); return openEntries(diskEntries(r)); }
    await listMine(); const got = mine.filter((w) => r.found.includes(w.path)); if (got.length === 1) return openMine(got[0]); $('mineq').value = ''; showHidden = false; mineUI(); status(`${r.found.length} worlds in that folder. They are in the list.`);
  }
  if (inApp) { document.body.classList.add('app'); $('where').hidden = true; $('oDir').lastChild.textContent = $('mDir').lastChild.textContent = 'Add a folder'; $('oDir').dataset.tip = $('mDir').dataset.tip = 'For network drives, USB sticks and very old saves'; search.on = true; search.checked = 0; mineUI(); listMine().catch((e) => status(e.message, true)); }

  /** A level.dat dropped on its own only holds settings, and a page cannot see the folder it came from. The app can: it knows every world's level.dat. */
  async function byLevel(files) {
    if (files.length !== 1 || !/(^|\/)level\.dat$/i.test(files[0].path)) return false; const want = await readEntry(files[0]), same = []; if (inApp) await Promise.all(mine.map(async (w) => { const b = new Uint8Array(await (await fetch('/api/level/' + w.id)).arrayBuffer().catch(() => new ArrayBuffer(0))); if (b.length === want.length && b.every((v, i) => v === want[i])) same.push(w); }));
    if (!same.length) { if (parseSingleLevel(await autoInflate(want), 'level.dat')) return false; throw new Error('A level.dat holds only the settings. Drop the world folder it is in, so the terrain comes along.'); } if (same.length === 1) { openMine(same[0]); return true; }
    status(`${same.length} worlds have this level.dat. Which one?`); showStart(); $('pick').hidden = false; $('pick').replaceChildren(...same.map((w) => el('button', { on: { click: () => openMine(w) } }, el('span', { textContent: (levels.get(w.id + w.modified) || {}).title || w.name }), el('span', { textContent: w.path })))); return true;
  }
  async function openEntries(files, id) {
    $('pick').hidden = true;
    try {
      status('Reading files…'); if (await byLevel(files)) return; let entries = [];
      for (const e of files) { if (/\.zip$/i.test(e.path) && files.length < 20) { const z = await openZip(e.file); entries.push(...(files.length > 1 ? z.map((x) => ({ ...x, path: e.path.replace(/.*\//, '').replace(/\.zip$/i, '') + '/' + x.path })) : z)); } else if (/\.(rar|7z|tar|gz|tgz)$/i.test(e.path) && files.length < 20) throw new Error('Only .zip archives can be opened directly. Extract this one, then open the folder.'); else entries.push(e); }
      const s = scanWorlds(entries); for (const w of s.worlds) w.all = entries;
      if (!s.worlds.length && !s.singles.length && world && (await addExtras(entries))) { $('start').hidden = true; return status(''); }
      for (const e of s.singles.slice(0, 50)) try { const w = parseSingleLevel(await autoInflate(await readEntry(e)), e.path.split('/').pop()); if (w) s.worlds.push(w); } catch (_) {}
      if (!s.worlds.length) throw new Error(s.bedrock ? 'This is a Bedrock Edition world. This viewer reads Java Edition worlds only.' : s.zone ? 'This world uses the "zone" format from the single build Infdev 20100624, which is not supported.' : 'No Minecraft world found here. Choose the folder that contains level.dat, or a .zip of it.');
      if (s.worlds.length === 1) return await openWorld(s.worlds[0], id);
      status(`${s.worlds.length} worlds found. Which one?`); showStart(); $('pick').hidden = false;
      $('pick').replaceChildren(...s.worlds.map((w) => el('button', { on: { click: () => openWorld(w).catch((e) => status(e.message, true)) } }, el('span', { textContent: (w.info && w.info.name) || w.folder || 'World' }), el('span', { textContent: w.dims.map((d) => d.label).slice(0, 4).join(', ') }))));
    } catch (e) { console.error(e); if (!world) showStart(); status(e.message || String(e), true); }
  }
  async function openWorld(w, id = null) {
    status('Opening world…'); w.info = await readWorldInfo(w); w.info.people ||= w.info.players; if (!w.ready) { w.ready = true; w.wps = []; w.wpFiles = 0; await findExtras(w); } R.pics.clear(); world = w; openId = id; A.openedAt = Date.now(); T.world(); looked.clear(); mineUI(); T.textures(w, id); applyNames(); S.time = S.sky ? Math.max(0, Math.min(23900, w.info.time || 6000)) : 6000;
    $('start').hidden = true; for (const i of ['bar', 'panel', 'pill']) $(i).hidden = false; if (smallScreen()) drawer(false); let seen = smallScreen(); try { seen ||= localStorage.getItem('mcwv-help') === 'seen'; } catch (e) {} helpUI(!seen);
    const i = w.info; $('wname').textContent = i.name; $('wsub').textContent = [i.version && (/^\d/.test(i.version) ? 'Java ' + i.version : i.version), i.mode].filter(Boolean).join(', ') || w.dims[0].format;
    $('wicon').hidden = true; if (w.icon) readEntry(w.icon).then((b) => { $('wicon').src = URL.createObjectURL(new Blob([b], { type: 'image/png' })); $('wicon').hidden = false; }).catch(() => {});
    dimsUI(w); if (i.warning) toast(i.warning); const last = T.resume(w); await openDim(last ? w.dims.find((d) => d.label === last.dim) : w.dims[0], last); T.ready(); status(''); surveyWorld(w).catch((e) => console.warn('survey', e));
  }
  /** The three usual dimensions are always there, greyed out when this world has none. Others go in a menu. */
  function dimsUI(w) {
    const three = [['Overworld', 'Overworld', 'overworld'], ['Nether', 'Nether', 'nether'], ['The End', 'End', 'end']], usual = w.dims.some((d) => three.some(([l]) => l === d.label)), rest = usual ? w.dims.filter((d) => !three.some(([l]) => l === d.label)) : w.dims.length > 3 ? w.dims : [], btn = (label, ic, d) => { const b = el('button', { disabled: !d, on: { click: () => openDim(d) } }, icon(ic), el('span', { textContent: label })); b.dim = d; b.ariaLabel = label; b.dataset.tip = d ? label : `${label}: not in this world`; return b; };
    $('dims').replaceChildren(...(usual ? three.map(([l, t, ic]) => btn(t, ic, w.dims.find((d) => d.label === l))) : rest.length ? [] : w.dims.map((d) => btn(d.label, 'overworld', d))));
    if (rest.length) { const m = el('select', { ariaLabel: 'Other dimensions' }, el('option', { value: '', textContent: usual ? `${rest.length} more` : 'Dimension', disabled: true, hidden: true }), ...rest.map((d, i) => el('option', { value: i, textContent: d.label }))); m.rest = rest; m.onchange = () => { m.blur(); openDim(rest[m.value]); }; $('dims').append(m); }
  }
  /** What the page itself has to know about a dimension. */
  function readDim(d) {
    epoch++; gen++; dim = d; R.clear(); chunks.clear(); tiles = new Map(); mapGen++; meshErrors = 0; pending = 0; plates = []; if (d.kind !== 'region' && d.kind !== 'alpha') d.regions = [];
    regionIdx = new Map((d.regions || []).map((r) => [r.x + ',' + r.z, { x: r.x, z: r.z }])); alphaSet = d.kind === 'alpha' ? new Set(d.alpha.map((r) => r.x + ',' + r.z)) : null;
    const rs = new Map(), add = (cx, cz) => rs.set((cx >> 5) + ',' + (cz >> 5), { x: cx >> 5, z: cz >> 5 }); if (d.kind === 'alpha') d.alpha.forEach((r) => add(r.x, r.z)); else if (d.kind === 'flat') for (let x = 0; x * 512 < d.w; x++) for (let z = 0; z * 512 < d.l; z++) add(x * 32, z * 32); else if (d.kind === 'demo') for (const x of [-9, 9]) for (const z of [-9, 9]) add(x, z); bounds = { regs: [...rs.values()] };
  }
  const forWorkers = (d) => ({ kind: d.kind, regions: d.regions, mcc: d.mcc, alpha: d.alpha, entities: d.entities, entMcc: d.entMcc, pics: d.pics, noSky: d.noSky, nether: d.nether, end: d.end, w: d.w, h: d.h, l: d.l, blocks: d.blocks, data: d.data, indev: d.indev, modIds: d.modIds });
  /** last: the view to go back to, instead of the usual starting point. */
  async function openDim(d, last) {
    X.stopWalk(); X.stopPlay(); if (world) d.modIds = world.info.modIds; readDim(d); select(null); if (!d.noSky) ground = 64; touch(); $('found').replaceChildren();
    for (const b of $('dims').children) if (b.rest) { const i = b.rest.indexOf(d); b.value = i < 0 ? '' : i; b.className = i < 0 ? '' : 'on'; } else b.setAttribute('aria-pressed', b.dim === d); cur.p = cur.info = null; cur.key = '';
    S.slice = d.nether ? 100 : 1e6; const ep = epoch; await all({ op: 'open', dim: forWorkers(d) }); if (ep !== epoch) return;
    if (!world) return schedule(); syncUI(); info(); peopleUI(); wpUI(); T.dim(); if (!looking) whoUI(); lookUp();
    const ps = places(), p = ps.find((x) => !x.spawn) || ps[0], want = p ? p.pos : [8, 0, 8], [x, z] = last ? [0, 0] : await nearestChunk(Math.floor(want[0]), Math.floor(want[2])); if (ep !== epoch) return;
    if (last) { T.settle(last); const t = await call(ownerOf(cam.x >> 4, cam.z >> 4), { op: 'column', x: Math.floor(cam.x), z: Math.floor(cam.z), sliceY: S.slice }).catch(() => null); if (ep === epoch) { if (t) ground = t.y; pill(); ask(); } return; }
    cam.yaw = 0.7; await flyTo(x, d.nether ? (p ? Math.min(90, p.pos[1]) : 60) : null, z); if (ep !== epoch) return; M.s = 1; mapMoved(); schedule(); pill(); ask();
  }
  const device = R.device.replace(/^ANGLE \([^,]*, */, '').replace(/ \(0x.*| Direct3D.*|, .*|\)$/g, '').trim(); if (R.soft) $('slow').hidden = false;
  function info() {
    const i = world.info, rows = [['Name', i.name], ['Version', i.version || (dim.kind === 'region' && dim.format.startsWith('Mc') ? 'Beta' : dim.kind === 'alpha' ? 'Infdev or Alpha' : i.dataVersion ? 'data ' + i.dataVersion : '1.2 to 1.8')], ['Format', dim.format], ['Seed', i.seed], ['Mode', i.mode], ['Difficulty', i.difficulty], ['Days played', i.days], ['Last played', i.lastPlayed && new Date(i.lastPlayed).toLocaleString()], ['Author', i.author], ['Size', dim.kind === 'flat' ? `${dim.w} × ${dim.h} × ${dim.l}` : null], ['Regions', dim.kind === 'region' ? dim.regions.length : null], ['Chunks', dim.kind === 'alpha' ? dim.alpha.length : null], ['Graphics', R.soft ? 'None (processor only)' : device], ['Viewer built', BUILT]];
    $('info').replaceChildren(...rows.filter((r) => r[1] !== undefined && r[1] !== null && r[1] !== '').flatMap(([a, b]) => [el('dt', { textContent: a }), el('dd', { textContent: b, className: /^(Name|Mode|Difficulty|Author|Format|Graphics)$/.test(a) ? 'words' : '' })]));
    $('places').replaceChildren(...places().filter((p) => p.spawn).map((p) => row({ icon: dot('#10b981'), name: p.name, at: spot(p.pos), go: () => { away(); if (view === 'map') setView('3d'); flyTo(...p.pos.map(Math.floor)); } })));
  }

  // ---- panel ----
  const clock = (t) => { const m = Math.floor((((t / 1000 + 6) % 24) * 60)); return String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0'); };
  function syncUI() {
    const top = dim && (dim.nether ? 128 : dim.kind === 'flat' ? dim.h : 320), bot = dim && (dim.noSky || dim.kind === 'flat') ? 0 : -64; $('slice').min = bot + 1; $('slice').max = top; $('slice').value = Math.min(top, S.slice); $('oSlice').textContent = S.slice >= top ? 'off' : 'y ' + S.slice;
    $('dist').value = S.dist; $('oDist').textContent = S.dist + ' chunks'; $('oTime').textContent = clock(S.time); $('time').disabled = !!(dim && dim.noSky); $('oBright').textContent = S.bright + '%'; $('caves').checked = S.caves; for (const i of ['dist', 'time', 'slice', 'bright']) $(i).style.setProperty('--p', (($(i).value - $(i).min) / ($(i).max - $(i).min)) * 100 + '%');
  }
  let sliceT; function setSlice(v) { if (v === S.slice) return; S.slice = v; syncUI(); clearTimeout(sliceT); sliceT = setTimeout(() => { remesh(); mapGen++; for (const t of tiles.values()) t.st.fill(0); mapMoved(); }, 90); }
  $('slice').oninput = (e) => setSlice(+e.target.value >= +e.target.max ? 1e6 : +e.target.value); $('dist').oninput = (e) => { S.dist = +e.target.value; if (!R.soft) quality = ceil = 1; syncUI(); touch(); due = true; }; $('time').oninput = (e) => { S.time = +e.target.value; syncUI(); touch(); }; $('bright').oninput = (e) => { S.bright = +e.target.value; syncUI(); touch(); }; $('caves').onchange = (e) => { autoCaves = false; S.caves = e.target.checked; remesh(); };
  $('v3d').onclick = () => setView('3d'); $('vmap').onclick = () => setView('map');
  let tab = 'inspect';
  function tabs(t) { if (t) tab = t; const has = !!(world && (world.info.people || []).length); if (tab === 'people' && !has) tab = 'inspect'; for (const b of $('tabs').children) { const k = b.dataset.tab; b.hidden = k === 'people' && !has; b.setAttribute('aria-pressed', k === tab); $('t-' + k).hidden = k !== tab; } }
  $('tabs').onclick = (e) => { const b = e.target.closest('button'), t = b && b.dataset.tab; if (t) { tabs(t); $('t-' + t).scrollTop = 0; inspectUI(); if (t === 'find') T.findUI(true); if (t === 'world' && world) T.worldTab(); } };
  /** The inspector floats over the view. The picture keeps its middle in the part that stays free. */
  let open = true; function drawer(on) { open = on; $('panel').classList.toggle('shut', !on); $('ptoggle').setAttribute('aria-expanded', on); touch(); mapMoved(); inspectUI(); }
  $('ptoggle').onclick = () => drawer(!open); $('selClose').onclick = () => select(null);
  /** On a phone the inspector covers the view, so it closes when you go somewhere. */
  const away = () => { if (smallScreen()) drawer(false); };
  /** The list of worlds is one element: it sits on the start screen, or in the header's menu while a world is open. */
  function worldMenu(on) { if (on) { $('worldMenu').prepend($('mine')); if (inApp) listMine().catch(() => {}); } $('worldMenu').hidden = !on; $('worldBtn').setAttribute('aria-expanded', on); if (on && !$('mineq').hidden) $('mineq').focus(); }
  function showStart() { worldMenu(false); $('where').before($('mine')); $('closeStart').hidden = !world; $('start').hidden = false; }
  $('worldBtn').onclick = () => worldMenu($('worldMenu').hidden); $('closeStart').onclick = () => { $('start').hidden = true; };
  addEventListener('pointerdown', (e) => { if (!$('worldMenu').hidden && !e.target.closest('#worldMenu,#worldBtn,#tip')) worldMenu(false); }, true); $('worldMenu').addEventListener('keydown', (e) => { if (e.key === 'Escape') { worldMenu(false); $('worldBtn').focus(); } });
  // ---- tooltips ----
  let tipT; const tipFor = (b) => { clearTimeout(tipT); if (!b) { $('tip').hidden = true; if ($('tip').hidePopover) $('tip').hidePopover(); return; } tipT = setTimeout(() => { if (!b.isConnected) return; const t = $('tip'), r = b.getBoundingClientRect(); t.replaceChildren(b.dataset.tip, ...(b.dataset.key ? [el('kbd', { textContent: b.dataset.key })] : [])); t.hidden = false; if (t.showPopover) { t.hidePopover(); t.showPopover(); } const w = t.offsetWidth, h = t.offsetHeight, y = r.bottom + 8 + h > innerHeight ? r.top - h - 8 : r.bottom + 8; t.style.transform = `translate(${Math.max(8, Math.min(innerWidth - w - 8, r.left + r.width / 2 - w / 2))}px,${y}px)`; }, 350); };
  for (const [on, off] of [['pointerover', 'pointerout'], ['focusin', 'focusout']]) { addEventListener(on, (e) => { const b = e.target.closest && e.target.closest('[data-tip]'); if (b && (on === 'pointerover' || b.matches(':focus-visible'))) tipFor(b); }); addEventListener(off, () => tipFor(null)); } addEventListener('pointerdown', () => tipFor(null), true);
  $('goto').onsubmit = async (e) => { e.preventDefault(); const n = ($('gotoIn').value.match(/-?\d+(\.\d+)?/g) || []).map((v) => Math.floor(+v)); if (n.length < 2) return toast('Type two numbers (x z) or three (x y z).'); const [x, y, z] = n.length === 2 ? [n[0], null, n[1]] : n; const [a, b] = await nearestChunk(x, z); if (a !== x || b !== z) toast(`Nothing has been generated at ${x} ${z}. Going to the closest chunk instead.`); flyTo(a, a === x && b === z ? y : null, b); };
  $('shot').onclick = () => { if (view === '3d') { gl.width = Math.round(vw() * dpr()); gl.height = Math.round(innerHeight * dpr()); R.setCamera(cam, gl.width / gl.height, Math.max(400, S.dist * 24 + Math.abs(cam.y - 60) * 1.5)); R.render(env(), sel); touch(); } else { const i = inset; inset = 0; mapDirty = true; drawMap(); inset = i; mapDirty = true; } (view === '3d' ? gl : mc).toBlob((b) => { const a = el('a', { href: URL.createObjectURL(b), download: `${(world.info.name || 'world').replace(/[^\w -]/g, '')}-${view}.png` }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); }); };
  let findRun = 0;
  $('find').onsubmit = async (e) => {
    e.preventDefault(); if (T.kind !== 'blocks') return; const text = $('findIn').value.trim().toLowerCase().replace(/^minecraft:/, '').replace(/ /g, '_'); if (!text) return; const run = ++findRun, ep = epoch, cx0 = Math.floor((view === 'map' ? M.x : cam.x) / 16), cz0 = Math.floor((view === 'map' ? M.z : cam.z) / 16), hits = []; let seen = 0, next = 0; const order = []; for (let z = -32; z <= 32; z++) for (let x = -32; x <= 32; x++) order.push([cx0 + x, cz0 + z, x * x + z * z]); order.sort((a, b) => a[2] - b[2]);
    if (dim.kind === 'region') await Promise.all([...regionIdx.entries()].filter(([, r]) => Math.abs(r.x * 32 + 16 - cx0) < 52 && Math.abs(r.z * 32 + 16 - cz0) < 52).map(([k, r]) => loadIndex(k, r)));
    const lane = async () => { while (next < order.length && hits.length < 200 && run === findRun && ep === epoch && T.kind === 'blocks') { const [cx, cz] = order[next++]; if (!exists(cx, cz)) continue; seen++; hits.push(...(await call(ownerOf(cx, cz), { op: 'find', cx, cz, q: { text, exact: false }, max: 40 }).catch(() => []))); if (seen % 40 === 0) $('findMsg').textContent = `Searched ${seen} chunks, found ${hits.length}…`; } };
    $('findMsg').textContent = 'Searching…'; $('found').replaceChildren(); await Promise.all(Array.from({ length: N * 2 }, lane)); if (run !== findRun || ep !== epoch || T.kind !== 'blocks') return;
    const ox = cx0 * 16 + 8, oz = cz0 * 16 + 8; hits.sort((a, b) => Math.hypot(a[0] - ox, a[2] - oz) - Math.hypot(b[0] - ox, b[2] - oz)); $('findMsg').textContent = hits.length ? `${hits.length >= 200 ? 'First 200' : hits.length} in ${seen} chunks, nearest first.` : `None in the ${seen} chunks around here.`;
    T.blocks(hits.slice(0, 200).map(([x, y, z, n]) => ({ d: dim, pos: [x, y, z], name: pretty(n), color: '#5eead4' }))); $('found').replaceChildren(...hits.slice(0, 200).map(([x, y, z, n]) => row({ name: pretty(n), at: `${x} ${y} ${z}`, go: async () => { away(); if (view === 'map') setView('3d'); await flyTo(x, y, z, true); const i = await call(ownerOf(x >> 4, z >> 4), { op: 'block', x, y, z }); select([x, y, z], i, true); } })));
  };

  // ---- textures ----
  const idb = (mode, fn) => new Promise((a, b) => { const o = indexedDB.open('mc-world-viewer', 1); o.onupgradeneeded = () => o.result.createObjectStore('kv'); o.onerror = () => b(o.error); o.onsuccess = () => { const t = o.result.transaction('kv', mode), r = fn(t.objectStore('kv')); t.oncomplete = () => { o.result.close(); a(r && r.result); }; t.onerror = () => b(t.error); }; });
  /** Painting pictures and their sizes, from jars, packs and data packs alike. */
  async function paintEntry(p, e) {
    let m = /(?:^|\/)assets\/([^/]+)\/textures\/painting\/(.+)\.png$/.exec(e.path); const key = () => (m[1] === 'minecraft' ? '' : m[1] + ':') + m[2]; if (m) { p.paint[key()] = await readEntry(e); return true; }
    m = /(?:^|\/)data\/([^/]+)\/painting_variant\/(.+)\.json$/.exec(e.path); if (!m) return false; try { const j = JSON.parse(TD.decode(await readEntry(e))); p.psize[key()] = [j.width, j.height, String(j.asset_id || '').replace(/^minecraft:/, '')]; } catch (_) {} return true;
  }
  async function readPack(file) {
    const p = { name: file.name, states: {}, models: {}, png: {}, font: null, paint: {}, psize: {}, v: 3, file: file.url ? null : file }, jobs = []; let old = false;
    for (const e of await openZip(file)) { if (e.path === 'assets/minecraft/textures/font/ascii.png') { p.font = await readEntry(e).catch(() => null); continue; } if (await paintEntry(p, e)) continue; const m = /^assets\/([^/]+)\/(blockstates|models|textures)\/(.+)\.(json|png)$/.exec(e.path); if (!m) { if (/^assets\/minecraft\/textures\/blocks\//.test(e.path)) old = true; continue; } if (m[1] === 'minecraft' && /^blocks\//.test(m[3])) old = true; const ns = m[1] === 'minecraft' ? '' : m[1] + ':'; if (m[2] === 'blockstates' && m[4] === 'json') jobs.push([p.states, ns + m[3], e]); else if (m[2] === 'models' && m[4] === 'json' && !/^item\//.test(m[3])) jobs.push([p.models, ns + m[3], e]); else if (m[2] === 'textures' && m[4] === 'png' && (/^block\//.test(m[3]) || (ns && !/^(item|gui|entity)\//.test(m[3])))) jobs.push([p.png, ns + m[3], e]); }
    let i = 0, done = 0; const lane = async () => { while (i < jobs.length) { const [o, k, e] = jobs[i++], b = await readEntry(e); o[k] = o === p.png ? b : TD.decode(b); if (++done % 400 === 0) $('packMsg').textContent = `Reading ${file.name}: ${Math.round((done / jobs.length) * 100)}%`; } }; await Promise.all(Array.from({ length: 24 }, lane));
    if (!Object.keys(p.png).length && !Object.keys(p.states).length && !Object.keys(p.paint).length) throw new Error(old ? `${file.name} is from before 1.13. Load a 1.13 or newer client .jar; it also works for older worlds.` : `${file.name} has no block textures in it.`); return p;
  }
  let base = null, note = '', lazy = false, look = { size: 16, tex: {}, list: [], max: 0 }; // base: the game's .jar, found by the app itself
  /** Hand-loaded packs go on top of the automatic look. A client .jar loaded by hand replaces it. */
  const stack = () => (!base || packs.some((p) => p.states.stone && p.v > 2) ? packs : [base, ...packs.filter((p) => !p.states.stone)]);
  async function applyPacks(save) {
    const packs_ = stack(); R.pics.clear(); R.pics.sizes = Object.assign({}, PAINTINGS, ...packs_.map((p) => p.psize || {}), (world && world.art && world.art.psize) || {}); if (world) { world.placed = null; picsUI(); } looked.clear();
    const font = packs_.reduce((f, p) => p.font || f, null); R.signs.setFont(font && (await createImageBitmap(new Blob([font], { type: 'image/png' })).catch(() => null)));
    if (!packs_.length) { look = { size: 16, tex: {}, list: [], max: 0 }; R.setTextures(16, []); await all({ op: 'pack', pack: null }); }
    else {
      const states = {}, models = {}, png = {}; for (const p of packs_) { Object.assign(states, p.states); Object.assign(models, p.models); Object.assign(png, p.png); } if (!states.stone && !states.grass_block) throw new Error('Load a Minecraft client .jar first, then add resource packs or mod jars on top.');
      const names = Object.keys(png), imgs = []; let i = 0; const widths = {}; await Promise.all(Array.from({ length: 16 }, async () => { while (i < names.length) { const k = i++; try { imgs[k] = await createImageBitmap(new Blob([png[names[k]]], { type: 'image/png' }), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }); widths[imgs[k].width] = (widths[imgs[k].width] || 0) + 1; } catch (_) {} } }));
      const common = Math.max(+Object.entries(widths).sort((a, b) => b[1] - a[1])[0][0], ...names.map((n, k) => (/_sign$/.test(n) && imgs[k] && imgs[k].width <= 64 ? imgs[k].width : 0))), size = [16, 32, 64, 128].find((s) => s >= common) || 128, canvas = (w, h) => el('canvas', { width: w, height: h }), g = canvas(size, size).getContext('2d', { willReadFrequently: true }), list = [], tex = {}, max = Math.min(4000, R.maxLayers);
      for (let k = 0; k < names.length && list.length < max; k++) { if (!imgs[k]) continue; const t = texturePixels(imgs[k], size, g, canvas); tex[names[k]] = [PATTERNS.length + list.length, t.flags, t.rgb]; list.push(t.d); }
      look = { size, tex, list, max: lazy ? (size > 64 ? Math.min(max, list.length + 500) : max) : list.length }; R.setTextures(size, list, look.max - list.length); await all({ op: 'pack', pack: { states, models, tex, lazy } });
    }
    $('packMsg').textContent = base && packs_[0] === base ? [note, packs_.length > 1 ? `On top: ${packs_.slice(1).map((p) => p.name).join(', ')}.` : ''].filter(Boolean).join(' ') : packs.length ? 'Using ' + packs.map((p) => p.name).join(', then ') + '.' : note || 'Showing built-in colours. For the real look, load a client .jar (1.13 or newer) from your versions folder.'; $('packClear').hidden = !packs.length; mapGen++; for (const t of tiles.values()) t.st.fill(0); mapMoved(); remesh(); touch(); if (save) idb('readwrite', (s) => s.put(packs, 'packs')).catch(() => {});
  }
  /** Looks of mod blocks that came in later. Only what shows them is made again. */
  async function addLooks(r) {
    const at = look.list.length, tex = {}, now = look; for (const k in r.tex) { const t = r.tex[k]; if (look.list.length < look.max) { tex[k] = [PATTERNS.length + look.list.length, t.flags, t.rgb]; look.list.push(t.d); } else tex[k] = [PAT.noise, t.flags | 1, t.rgb]; } if (look.list.length > at) R.addTextures(at, look.list.slice(at)); Object.assign(look.tex, tex);
    await all({ op: 'packAdd', states: r.states, models: r.models, tex, none: r.none }); if (now !== look) return; const got = Object.keys(r.states); if (!got.length) return; for (const n of got) looked.add(n); const has = (w) => w && w.some((n) => looked.has(n)); for (const c of chunks.values()) if (has(c.want)) { c.want = null; if (!c.busy) c.gen = -1; } for (const t of tiles.values()) if (t.want) t.want.forEach((w, j) => { if (has(w)) { t.want[j] = null; if (t.st[j] === 2) t.st[j] = 0; } }); due = mapTodo = true; touch();
  }
  $('packAdd').onclick = () => $('fPack').click(); $('packClear').onclick = async () => { packs = []; await applyPacks(true); T.textures(world, openId); };
  async function addPacks(files) { const before = packs; try { const add = []; for (const f of files) { $('packMsg').textContent = `Reading ${f.name}…`; add.push(await readPack(f)); } packs = [...packs, ...add].sort((a, b) => (b.states.stone ? 1 : 0) - (a.states.stone ? 1 : 0)); if (add.some((p) => p.states.stone)) packs = [...add.filter((p) => p.states.stone).slice(-1), ...packs.filter((p) => !p.states.stone)]; await applyPacks(true); T.textures(world, openId); } catch (e) { packs = before; toast(e.message); await applyPacks(false); } }
  $('fPack').onchange = (e) => { const f = [...e.target.files]; e.target.value = ''; if (f.length) addPacks(f); };

  // ---- start screen, drag and drop ----
  $('savePath').textContent = /Mac/.test(navigator.platform) ? '~/Library/Application Support/minecraft/saves' : /Win/.test(navigator.platform) ? '%APPDATA%\\.minecraft\\saves' : '~/.minecraft/saves';
  $('copyPath').onclick = async () => { try { await navigator.clipboard.writeText($('savePath').textContent); $('copyPath').textContent = 'Copied'; setTimeout(() => { $('copyPath').textContent = 'Copy'; }, 2000); } catch (e) { getSelection().selectAllChildren($('savePath')); } };
  $('oZip').onclick = $('mZip').onclick = () => $('fZip').click(); $('oDir').onclick = $('mDir').onclick = () => (inApp ? pickFolder() : $('fDir').click()); for (const i of ['fZip', 'fDir']) $(i).onchange = (e) => { const f = fromFiles(e.target.files); e.target.value = ''; worldMenu(false); if (f.length) openEntries(f); };
  const DEMO = () => ({ root: '', folder: 'Sample island', players: [], dims: [{ key: '', label: 'Overworld', kind: 'demo', format: 'Generated sample', noSky: false }], info: { name: 'Sample island', version: 'Sample', spawn: [0, 70, 0], players: [] } });
  $('oDemo').onclick = $('mDemo').onclick = () => { worldMenu(false); openWorld(DEMO()); };
  let depth = 0; const isFile = (e) => e.dataTransfer && [...e.dataTransfer.types].includes('Files');
  addEventListener('dragenter', (e) => { if (isFile(e)) { depth++; $('dropper').hidden = false; } }); addEventListener('dragleave', () => { if (--depth <= 0) { depth = 0; $('dropper').hidden = true; } }); addEventListener('dragover', (e) => e.preventDefault());
  addEventListener('drop', async (e) => {
    e.preventDefault(); depth = 0; $('dropper').hidden = true; const items = [...e.dataTransfer.items].map((i) => i.webkitGetAsEntry && i.webkitGetAsEntry()).filter(Boolean), plain = [...e.dataTransfer.files]; if (plain.length && plain.every((f) => /\.jar$/i.test(f.name))) return addPacks(plain); if (!items.length) return plain.length && openEntries(fromFiles(plain));
    status('Listing files…'); const out = [], walk = async (n, pre) => { if (n.isFile) { const f = await new Promise((a, b) => n.file(a, b)).catch(() => null); if (f) out.push({ path: pre + n.name, size: f.size, file: f }); } else { const r = n.createReader(); for (;;) { const b = await new Promise((x, y) => r.readEntries(x, y)); if (!b.length) break; await Promise.all(b.map((c) => walk(c, pre + n.name + '/'))); } } }; for (const i of items) await walk(i, ''); openEntries(out);
  });

  A.store = T.store; A.keysChanged = () => { helpUI(); if (X) X.filmUI(); }; const P = startSettings(A); A.T = T; A.P = P; X = A.X = startMore(A);
  syncUI(); select(null); requestAnimationFrame(frame);
  idb('readonly', (s) => s.get('packs')).then((p) => { if (p && p.length) { packs = p; return applyPacks(false).then(() => T.textures(world, openId)); } }).catch(() => {});
  window.__viewer = { T, A, P, X, chunks, tiles: () => tiles, look: () => look, mine: () => mine, openMine, openPlayer, surveyWorld, drawer, tabs, select, cur, M, plates: () => plates.length, inset: () => inset, waypoints, placed, openStats: (p) => openPlayer(p, 'stats'), world: () => world, cam, S, R, openEntries, addPacks, flyTo, setView, openDim, state: () => ({ world: world && world.info, dims: world && world.dims.map((d) => d.label), dim: dim && dim.label, chunks: R.chunks.size, quality, signs: R.signCount, pics: R.picCount, soft: R.soft, pending, mapLeft, meshErrors, errs: [...chunks.values()].filter((c) => c.err).slice(0, 3).map((c) => c.err) }) };
}
