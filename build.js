// Bundles src/ into one self-contained page:  node build.js
const fs = require('fs'), path = require('path');
const S = (f) => fs.readFileSync(path.join(__dirname, 'src', f), 'utf8');
const now = new Date(), two = (n) => String(n).padStart(2, '0'), stamp = `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())} ${two(now.getHours())}:${two(now.getMinutes())}`;
const FONTS = [['Inter', 'inter.woff', '100 900'], ['JetBrains Mono', 'jetbrains-mono.woff', '100 800']], fonts = FONTS.map(([n, f, w]) => [n, path.join(__dirname, 'fonts', f), w]).filter(([, f]) => fs.existsSync(f)) // made by tools/font.js
  .map(([n, f, w]) => `@font-face{font-family:"${n}";font-weight:${w};font-display:block;src:url(data:font/woff;base64,${fs.readFileSync(f).toString('base64')}) format("woff");unicode-range:U+20-7E,U+A0-17F,U+2010-2015,U+2018-201E,U+2022,U+2026,U+2190-2193,U+2212}`).join('\n');
const core = `const BUILT = '${stamp}';\n` + ['data', 'nbt', 'source', 'legacy', 'formats', 'extras', 'models', 'signs', 'survey', 'library', 'mesher', 'export', 'finds', 'schematic', 'walk', 'video', 'webmap', 'worker', 'gl', 'pictures', 'icons', 'tools', 'more', 'settings', 'app'].map((f) => S(f + '.js')).join('\n') + "\nif (typeof document !== 'undefined') startApp();\n";
if (/<\/script/i.test(core)) throw new Error('core contains </script');
new Function(core); // syntax check
const html = S('index.html').replace('/*FONTS*/', () => fonts).replace('/*CSS*/', () => S('style.css')).replace('/*CORE*/', () => core);
fs.writeFileSync(path.join(__dirname, 'MC World Viewer.html'), html);
console.log('MC World Viewer.html', Math.round(html.length / 1024) + ' KB');
