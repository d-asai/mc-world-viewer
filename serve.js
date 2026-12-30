// Serves the viewer on this computer only and opens it:  node serve.js [port] [--no-open]
// Also answers /api/player/<uuid> by asking Mojang, which does not accept requests straight from web pages.
const http = require('http'), fs = require('fs'), path = require('path'), { spawn } = require('child_process');
const page = path.join(__dirname, 'MC World Viewer.html'), port = +process.argv.slice(2).find((a) => /^\d+$/.test(a)) || 8765, seen = new Map(), address = `http://localhost:${port}`;

function open() {
  if (process.argv.includes('--no-open')) return;
  const [cmd, ...args] = process.platform === 'win32' ? ['cmd', '/c', 'start', '', address] : process.platform === 'darwin' ? ['open', address] : ['xdg-open', address];
  spawn(cmd, args, { stdio: 'ignore', detached: true }).on('error', () => {}).unref();
}

async function player(id) {
  const get = (url) => fetch(url, { signal: AbortSignal.timeout(8000) });
  const r = await get('https://sessionserver.mojang.com/session/minecraft/profile/' + id);
  if (r.status === 204 || r.status === 404) return { name: null };
  if (!r.ok) throw Object.assign(new Error('Mojang answered ' + r.status), { status: r.status === 429 ? 429 : 502 });
  const p = await r.json(), out = { name: p.name, skin: null };
  try {
    const prop = p.properties.find((x) => x.name === 'textures'), url = new URL(JSON.parse(Buffer.from(prop.value, 'base64')).textures.SKIN.url);
    if (url.hostname === 'textures.minecraft.net') { url.protocol = 'https:'; const s = await get(url); if (s.ok) out.skin = 'data:image/png;base64,' + Buffer.from(await s.arrayBuffer()).toString('base64'); }
  } catch (e) { /* no custom skin */ }
  return out;
}

http.createServer(async (req, res) => {
  const url = req.url.split('?')[0], m = /^\/api\/player\/([0-9a-f]{32})$/.exec(url);
  if (m) {
    res.setHeader('content-type', 'application/json');
    try { if (!seen.has(m[1])) seen.set(m[1], await player(m[1])); res.end(JSON.stringify(seen.get(m[1]))); }
    catch (e) { res.statusCode = e.status || 502; res.end(JSON.stringify({ error: e.message })); }
    return;
  }
  if (url !== '/') { res.statusCode = 404; return res.end(); }
  res.setHeader('content-type', 'text/html; charset=utf-8'); res.setHeader('cache-control', 'no-store');
  fs.createReadStream(page).on('error', () => { res.statusCode = 500; res.end('Run "node build.js" first.'); }).pipe(res);
}).on('error', async (e) => {
  if (e.code !== 'EADDRINUSE') throw e;
  const ours = await fetch(address, { signal: AbortSignal.timeout(3000) }).then((r) => r.text()).then((t) => t.includes('<title>MC World Viewer'), () => false);
  if (ours) { console.log(`The viewer is already running at ${address}`); open(); } else { console.log(`Another program is using port ${port}. Try: node serve.js ${port + 1}`); process.exitCode = 1; }
}).listen(port, '127.0.0.1', () => { console.log(`MC World Viewer: ${address}\nKeep this window open while you use it. Press Ctrl+C to stop.`); open(); });
