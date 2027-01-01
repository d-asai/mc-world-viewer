// ---------- slime chunks, planned portals, written text and changes while the game runs ----------
/** Chunks where slimes spawn underground, for a 32 x 32 chunk region: 1024 times 0 or 1. The same sum the game does with its seed. */
function slimeRegion(seed, rx, rz) {
  const o = new Uint8Array(1024), S = BigInt.asIntN(64, BigInt(seed)), K = 0x5deece66dn, M = (1n << 48n) - 1n;
  for (let i = 0; i < 1024; i++) {
    const x = rx * 32 + (i & 31), z = rz * 32 + (i >> 5), a = S + BigInt(Math.imul(Math.imul(x, x), 4987142)) + BigInt(Math.imul(x, 5947611)) + BigInt(Math.imul(z, z)) * 4392871n + BigInt(Math.imul(z, 389711)); let r = ((a ^ 987234911n) ^ K) & M, v, b;
    do { r = (r * K + 11n) & M; b = Number(r >> 17n); v = b % 10; } while (b - v + 9 > 0x7fffffff); o[i] = v === 0 ? 1 : 0;
  } return o;
}

/** What happens to a portal built at `at`. here and there: portals of this and the other dimension. */
function planPortal(at, here, there, fromNether, dataVersion) {
  const mk = (p) => ({ min: [...p], size: [2, 3, 1], axis: 'x', at: [...p], planned: true }), p = mk(at), now = portalLink(p, there, fromNether, dataVersion), y = Math.max(fromNether ? -60 : 32, Math.min(fromNether ? 310 : 120, at[1])), want = mk([now.to[0], y, now.to[2]]), all = there.concat(want), fwd = portalLink(p, all, fromNether, dataVersion).portal, back = portalLink(want, here.concat(p), !fromNether, dataVersion).portal, old = now.portal && portalLink(now.portal, here.concat(p), !fromNether, dataVersion).portal;
  return { to: want.at, now: now.portal, nowBack: !!now.portal && old === p, both: fwd === want && back === p, rival: fwd !== want ? { portal: fwd, side: 'there' } : back !== p ? { portal: back, side: 'here' } : null };
}

/** Everything written on a sign, as lines. */
const signLines = (t) => (t.front_text || t.back_text ? [t.front_text, t.back_text].flatMap((s) => (s && Array.isArray(s.messages) ? s.messages : [])) : [t.Text1, t.Text2, t.Text3, t.Text4]).map(plainText).filter(Boolean);
/** Every written book inside a piece of data, however deep. add({ title, by, pages }) */
function booksIn(v, add, depth = 0) {
  if (!v || typeof v !== 'object' || depth > 16 || ArrayBuffer.isView(v) || v instanceof LongArr) return; if (Array.isArray(v)) { for (const x of v) booksIn(x, add, depth + 1); return; }
  const one = (p) => plainText(p && typeof p === 'object' && p.raw !== undefined ? p.raw : p), t = v.tag, c = v.components; if (v.id !== undefined && (v.id === 387 || v.id === 386 || /writ(ten|able)_book$/.test(v.id))) { const w = c && typeof c === 'object' && (c['minecraft:written_book_content'] || c['minecraft:writable_book_content']), pages = (w && w.pages) || (t && t.pages); if (Array.isArray(pages)) { const text = pages.map(one).filter(Boolean); if (text.length) add({ title: one((w && w.title) || (t && t.title) || ''), by: String((w && w.author) || (t && t.author) || ''), pages: text }); } return; }
  for (const k in v) if (v[k] && typeof v[k] === 'object') booksIn(v[k], add, depth + 1);
}

/** Chunks that were written again between two headers of a region file. Each header lists where every chunk is and when it was saved. since: also counts chunks saved after this second when there is no older header. */
function savedAgain(old, now, since) {
  const o = [], D = (u) => new DataView(u.buffer, u.byteOffset, u.length), a = old && D(old), b = D(now); for (let i = 0; i < 1024; i++) { const p = b.getUint32(i * 4), t = b.getUint32(4096 + i * 4); if (!p) continue; if (a ? p !== a.getUint32(i * 4) || t !== a.getUint32(4096 + i * 4) : t >= since) o.push(i); } return o;
}
