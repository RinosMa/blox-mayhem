// Builds a single-file browser demo (no ads SDK, demo ads instead): demo/blox-mayhem-demo.html
import { readFileSync, writeFileSync, mkdirSync, readdirSync, copyFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
let html = readFileSync(join(root, 'index.html'), 'utf8');
const css = readFileSync(join(root, 'src/style.css'), 'utf8');
const js = readFileSync(join(root, 'src/game.js'), 'utf8');
html = html.replace('<link rel="stylesheet" href="./src/style.css">', () => `<style>\n${css}\n</style>`);
html = html.replace('<script type="module" src="./src/main.js"></script>', () => `<script>\n${js}\n</script>`);
mkdirSync(join(root, 'demo'), { recursive: true });
writeFileSync(join(root, 'demo/blox-mayhem-demo.html'), html);
for (const f of readdirSync(join(root, 'public'))) copyFileSync(join(root, 'public', f), join(root, 'demo', f));
console.log('demo/blox-mayhem-demo.html', html.length, 'bytes');
