#!/usr/bin/env node
// Writes <out>/manifest.src.json: every Learn page Listen appears on, as the paragraphs it speaks, each named by a hash of its text.
// The pages are rendered by the app's own templates and read by the app's own cleaner (js/speech-text.js), so the two cannot drift.
// Usage: node scripts/tts/extract.mjs [--out audio]
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const arg = process.argv.indexOf('--out');
const OUT = arg > 0 ? path.resolve(process.argv[arg + 1]) : path.join(ROOT, 'audio');

/* just enough of a browser for the templates to load; nothing is drawn */
const nothing = () => {};
const node = () => ({ style: {}, dataset: {}, classList: { add: nothing, remove: nothing }, appendChild: nothing, setAttribute: nothing, addEventListener: nothing });
const sandbox = {
  console, TextEncoder, setTimeout: nothing, clearTimeout: nothing, addEventListener: nothing, removeEventListener: nothing,
  navigator: { userAgent: 'node' }, location: { hash: '' }, history: {}, localStorage: { getItem: () => null, setItem: nothing, removeItem: nothing },
  document: { head: node(), body: node(), createElement: node, addEventListener: nothing, querySelector: () => null, querySelectorAll: () => [] }
};
sandbox.window = sandbox;
vm.createContext(sandbox);
for (const f of ['kb', 'db', 'calc', 'insights', 'ui', 'speech-text', 'reads', 'explore']) vm.runInContext(fs.readFileSync(path.join(ROOT, 'js', f + '.js'), 'utf8'), sandbox, { filename: f + '.js' });
const B = sandbox.Bloom, KB = sandbox.KB;
B.app = { state: { beans: [], brews: [], settings: {} }, ui: {} };

const routes = [
  ...KB.articles.concat(B.reads.list).map(a => ['a/' + a.id, ['a', a.id]]),
  ...['processes', 'varieties', 'glossary', 'origins'].map(k => [k, [k]]),
  ...Object.keys(KB.processes).map(k => ['p/' + k, ['p', k]]),
  ...Object.keys(KB.origins).map(k => ['o/' + k, ['o', k]])
];
const pages = {};
let chars = 0, count = 0;
for (const [id, parts] of routes) {
  pages[id] = B.speechText.fromHtml(String(B.views.learn(parts))).map(b => ({ hash: B.speechText.hash(b.text), text: b.text }));
  if (!pages[id].length) throw new Error('No text for ' + id);
}
const unique = new Map(Object.values(pages).flat().map(p => [p.hash, p.text]));
unique.forEach(t => { chars += t.length; count++; });
fs.mkdirSync(OUT, { recursive: true });
fs.writeFileSync(path.join(OUT, 'manifest.src.json'), JSON.stringify({ pages }, null, 1) + '\n');
console.log(Object.keys(pages).length + ' pages, ' + count + ' paragraphs, ' + chars + ' characters to speak');
