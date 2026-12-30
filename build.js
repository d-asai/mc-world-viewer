// Bundles src/ into one self-contained page:  node build.js
const fs = require('fs'), path = require('path');
const S = (f) => fs.readFileSync(path.join(__dirname, 'src', f), 'utf8');
const now = new Date(), two = (n) => String(n).padStart(2, '0'), stamp = `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())} ${two(now.getHours())}:${two(now.getMinutes())}`;
const core = `const BUILT = '${stamp}';\n` + ['data', 'nbt', 'source', 'legacy', 'formats', 'extras', 'models', 'signs', 'mesher', 'worker', 'gl', 'pictures', 'app'].map((f) => S(f + '.js')).join('\n') + "\nif (typeof document !== 'undefined') startApp();\n";
if (/<\/script/i.test(core)) throw new Error('core contains </script');
new Function(core); // syntax check
const html = S('index.html').replace('/*CSS*/', () => S('style.css')).replace('/*CORE*/', () => core);
fs.writeFileSync(path.join(__dirname, 'MC World Viewer.html'), html);
console.log('MC World Viewer.html', Math.round(html.length / 1024) + ' KB');
