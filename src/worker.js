// ---------- worker: owns decoded chunks, answers mesh / map / query jobs ----------
function startWorker() {
  let reader = null, dim = null, cache = new Map(), lib = null;
  const LIMIT = 420;
  const getChunk = (cx, cz) => {
    const k = cx + ',' + cz; let p = cache.get(k);
    if (p) { cache.delete(k); cache.set(k, p); return p; }
    cache.set(k, (p = reader.chunk(cx, cz))); p.catch(() => { if (cache.get(k) === p) cache.delete(k); });
    if (cache.size > LIMIT) cache.delete(cache.keys().next().value);
    return p;
  };
  const ops = {
    open(m) { dim = m.dim; reader = new DimReader(dim); cache = new Map(); numericCache.clear(); inflatedCache.clear(); inflatedBytes = 0; },
    pack(m) { resetModels(m.pack); },
    async mesh(m) { return meshChunk(getChunk, dim, m.cx, m.cz, m.opts, reader); },
    async map(m) { return mapTile(getChunk, dim, m.cx, m.cz, m.n, m.sliceY); },
    async index(m) { return reader.index(m.k); },
    async block(m) { const c = await getChunk(m.x >> 4, m.z >> 4); return c && describeBlock(c, m.x, m.y, m.z); },
    async column(m) { const c = await getChunk(m.x >> 4, m.z >> 4), t = c && columnTop(c, m.x & 15, m.z & 15, m.sliceY, dim.nether); return t && { y: t.y, ...describeBlock(c, m.x, t.y, m.z) }; },
    packAdd(m) { packAdd(m); },
    async survey(m) { return surveyRegion(m); },
    async compare(m) { return compareRegion(m); },
    // One extra worker only runs these three: it keeps the list of what is in the game's and the mods' jars.
    async libOpen(m) { lib = new Library(m.size); return lib.open(m.sources); },
    async libBlocks(m) { return lib ? lib.blocks(m.names, m.known) : { states: {}, models: {}, tex: {}, none: m.names }; },
    async libIcon(m) { return lib ? lib.icon(m.item) : null; },
    async find(m) { const c = await getChunk(m.cx, m.cz).catch(() => null); return c ? findInChunk(c, m.q, m.max) : []; },
  };
  let chain = Promise.resolve();
  onmessage = ({ data: m }) => {
    const run = async () => {
      try {
        const r = await ops[m.op](m), tr = []; if (r) for (const v of [r, r.solid, r.trans, r.px]) if (v instanceof ArrayBuffer) tr.push(v); else if (v && ArrayBuffer.isView(v)) tr.push(v.buffer);
        postMessage({ id: m.id, r }, tr);
      } catch (e) { postMessage({ id: m.id, err: String((e && e.message) || e) }); }
    };
    // open/pack must finish before later jobs; meshing shares scratch buffers only between awaits, so jobs can interleave.
    if (/^(open|pack|packAdd|libOpen)$/.test(m.op)) chain = chain.then(run); else chain.then(run);
  };
}
