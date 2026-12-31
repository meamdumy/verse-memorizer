/* Builds the whole app into one file: dist/VerseMemorizer.html
   No dependencies. Usage: node tools/build.js */
const fs = require('fs'), path = require('path'), vm = require('vm'), zlib = require('zlib'), crypto = require('crypto');
const { engine } = require('./blood.js');

const ROOT = path.resolve(__dirname, '..');
const SRC = path.join(ROOT, 'src'), DIST = path.join(ROOT, 'dist');
const DATA = path.resolve(ROOT, '..', 'web', 'bible-data.js');
const { version } = require('../package.json');
const read = (...p) => fs.readFileSync(path.join(...p), 'utf8').replace(/\r\n/g, '\n');

// Order matters: each file may use the ones before it.
const HEAD_JS = ['theme.js'];
const APP_JS = ['inflate.js', 'core.js', 'bible.js', 'library.js', 'initials.js', 'ui.js', 'host.js', 'practice.js', 'screens.js', 'main.js'];
const CSS = ['base.css', 'parts.css', 'screens.css'];

/** Load the data pack, check it, and tidy the handful of known glitches in it. */
function loadBible() {
  const box = { window: {} };
  vm.runInNewContext(fs.readFileSync(DATA, 'utf8'), box);
  const data = box.window.BIBLE_DATA, problems = [];
  const tidy = s => s
    .replace(/\s*\\it\*?\s*/g, ' ')          // stray italics markup, Habakkuk 3:19
    .replace(/([’”])\u00a0(?=[’”])/g, '$1')  // no-break spaces between closing quotes
    .replace(/\s*—\s*/g, '—')                // "day — those", "Me— along"
    .replace(/\s+/g, ' ').trim();
  for (const tr of ['bsb', 'web']) {
    if (data[tr]?.length !== 66) problems.push(`${tr}: expected 66 books`);
    for (const b of data[tr]) b.chapters = b.chapters.map(c => c.map(tidy));
  }
  data.bsb.forEach((b, i) => {
    const w = data.web[i];
    if (b.abbrev !== w.abbrev || b.name !== w.name) problems.push(`book ${i} differs between translations`);
    if (b.chapters.map(c => c.length).join() !== w.chapters.map(c => c.length).join()) problems.push(`${b.name}: chapters or verses don't line up`);
  });
  for (const tr of ['bsb', 'web']) {
    const all = data[tr].flatMap(b => b.chapters.flat());
    if (all.filter(Boolean).length < 31000) problems.push(`${tr}: only ${all.length} verses`);
    const odd = all.find(t => /[\\*<>{}\n\f]|[^\x20-\x7e“”‘’—]/.test(t));
    if (odd) problems.push(`${tr}: unexpected character in "${odd.slice(0, 60)}"`);
  }
  if (problems.length) throw new Error('Bible data failed its checks:\n  ' + problems.join('\n  '));
  return data;
}

const CP1252 = { '“': 0x93, '”': 0x94, '‘': 0x91, '’': 0x92, '—': 0x97 };
function pack(data) {
  const lines = [];
  for (const tr of ['bsb', 'web']) for (const b of data[tr]) {
    const text = b.chapters.map(c => c.join('\n')).join('\f');
    const bytes = Buffer.from(Array.from(text, ch => CP1252[ch] ?? ch.charCodeAt(0)));
    lines.push(bytes.length + ':' + zlib.deflateRawSync(bytes, { level: 9, memLevel: 9 }).toString('base64'));
  }
  return { meta: data.bsb.map(b => [b.abbrev, b.name, b.chapters.map(c => c.length)]), lines };
}

/** Every Material icon in src/icons, without the wrapper or the invisible bounding boxes. */
function icons() {
  const out = {};
  for (const f of fs.readdirSync(path.join(SRC, 'icons')).sort()) {
    const body = read(SRC, 'icons', f).replace(/^[\s\S]*?<svg[^>]*>|<\/svg>\s*$/g, '');
    out[f.replace('.svg', '')] = body.replace(/<(rect|path)[^>]*fill="none"[^>]*\/>/g, '').replace(/<\/?g>/g, '').trim();
  }
  return out;
}

/** The suggested verses, with their text, so the first screens don't have to unpack whole books. */
function ideas(data) {
  const themes = JSON.parse(read(SRC, 'ideas.json')), text = {};
  for (const ref of [...Object.values(themes).join(' ').split(' '), 'ps:119:11']) for (const tr of ['bsb', 'web']) {
    const [book, chapter, v] = ref.split(':'), [from, to = from] = v.split('-').map(Number), c = data[tr].find(b => b.abbrev === book)?.chapters[chapter - 1];
    if (!c?.[from - 1] || !c[to - 1]) throw new Error('src/ideas.json: no such verse ' + ref);
    text[`${tr}:${ref}`] = c.slice(from - 1, to).filter(Boolean).join(' ');
  }
  return { themes, text };
}

const slimCss = s => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\s+/g, ' ').replace(/\s*([{};,>])\s*/g, '$1').replace(/;}/g, '}').trim();
const slimJs = s => s.replace(/^\/\*@(\w+)\*\/$/gm, '"@$1"').replace(/^\s*\/\*[\s\S]*?\*\/\s*$/gm, '').split('\n').filter(l => !/^\s*\/\//.test(l)).map(l => l.replace(/^\s+/, '')).filter(Boolean).join('\n').replace(/^"@(\w+)"$/gm, '/*@$1*/');

function build() {
  const data = loadBible(), { meta, lines } = pack(data);
  const raw = APP_JS.map(f => read(SRC, 'js', f)).join('\n');
  // The engine has to start before anything else, and a page may only start one this size by waiting for it.
  const full = engine(), wasm = zlib.deflateRawSync(full, { level: 9 }).toString('base64');
  const js = `(async()=>{'use strict';\nconst VERSION=${JSON.stringify(version)},BOOKS=${JSON.stringify(meta)},ICONS=${JSON.stringify(icons())},IDEAS=${JSON.stringify(ideas(data))};\n${slimJs(raw).replace('/*@ENGINE*/', () => `await Core.start(inflate(bytesOf('${wasm}'),${full.length}));`)}\n})();`;
  const parts = {
    HEAD: slimJs(HEAD_JS.map(f => read(SRC, 'js', f)).join('\n')),
    CSS: slimCss(CSS.map(f => read(SRC, 'css', f)).join('\n')),
    APP: js,
    // One element per book, so the browser can draw between them instead of swallowing 3 MB in one go.
    BIBLE: lines.map(l => `<script type="text/plain" class="book">${l}</script>`).join('\n'),
  };
  for (const [k, v] of Object.entries(parts)) if (k !== 'BIBLE' && /<\/script/i.test(v)) throw new Error(k + ' contains a closing script tag');
  new vm.Script(parts.HEAD);
  new vm.Script(parts.APP);
  const html = read(SRC, 'index.html').replace(/\/\*@(HEAD|CSS|APP|BIBLE)\*\//g, (_, k) => parts[k]);

  fs.mkdirSync(path.join(DIST, 'icons'), { recursive: true });
  const put = (name, text) => fs.writeFileSync(path.join(DIST, name), text);
  put('VerseMemorizer.html', html);
  put('manifest.webmanifest', read(SRC, 'manifest.webmanifest'));
  put('sw.js', read(SRC, 'sw.js').replace('@VERSION', version + '-' + crypto.createHash('sha256').update(html).digest('hex').slice(0, 10)));
  for (const f of fs.readdirSync(path.join(SRC, 'app-icons'))) fs.copyFileSync(path.join(SRC, 'app-icons', f), path.join(DIST, 'icons', f));
  const kb = s => (Buffer.byteLength(s) / 1024).toFixed(0) + ' KB';
  console.log(`Built v${version}: ${kb(html)} (code ${kb(js)}, of which the Blood engine ${kb(wasm)}, styles ${kb(parts.CSS)}, Bible text ${kb(parts.BIBLE)})`);
}

module.exports = { loadBible, pack };
if (require.main === module) build();
