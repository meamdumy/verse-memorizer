/**
 * Build the single-file desktop app: dist/VerseMemorizer.html
 *
 * Assembles: src/index.template.html  +  Bible data (from the validated data
 * pack)  +  src/core.js  +  src/app.js  →  one self-contained HTML file that
 * runs offline from a plain file:// open.
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const SRC = path.join(ROOT, 'src');
const DIST = path.join(ROOT, 'dist');
const DATA_SRC = path.resolve(ROOT, '..', 'web', 'bible-data.js');

function read(p) { return fs.readFileSync(p, 'utf8'); }

// ---- load & validate the Bible data pack ----
if (!fs.existsSync(DATA_SRC)) {
  console.error('Bible data pack not found at ' + DATA_SRC);
  process.exit(1);
}
const dataJs = read(DATA_SRC);
const marker = 'window.BIBLE_DATA = ';
const mi = dataJs.indexOf(marker);
if (mi < 0) { console.error('bible-data.js: marker not found'); process.exit(1); }
let jsonText = dataJs.slice(mi + marker.length).trim();
if (jsonText.endsWith(';')) jsonText = jsonText.slice(0, -1);
const payload = JSON.parse(jsonText);

// structural parity validation (66 books, matching chapter/verse counts)
const problems = [];
if (!payload.bsb || !payload.web) problems.push('missing translation');
if (payload.bsb && payload.bsb.length !== 66) problems.push('BSB book count ' + payload.bsb.length);
if (payload.web && payload.web.length !== 66) problems.push('WEB book count ' + payload.web.length);
if (payload.bsb && payload.web) {
  for (let i = 0; i < 66; i++) {
    const b = payload.bsb[i], w = payload.web[i];
    if (b.abbrev !== w.abbrev || b.name !== w.name) problems.push('identity@' + i);
    if (b.chapters.length !== w.chapters.length) problems.push('chapters@' + b.name);
    else for (let c = 0; c < b.chapters.length; c++) {
      if (b.chapters[c].length !== w.chapters[c].length) problems.push('verses@' + b.name + ':' + (c + 1));
    }
  }
}
const count = d => d.reduce((s, b) => s + b.chapters.reduce((x, ch) => x + ch.length, 0), 0);
if (count(payload.bsb) < 31100) problems.push('BSB verse count ' + count(payload.bsb));
if (count(payload.web) < 31100) problems.push('WEB verse count ' + count(payload.web));
if (problems.length) { console.error('Data validation FAILED: ' + problems.join('; ')); process.exit(1); }
console.log('Data OK: 66 books each, BSB ' + count(payload.bsb) + ' verses, WEB ' + count(payload.web) + ' verses.');

// ---- assemble ----
const template = read(path.join(SRC, 'index.template.html'));
const core = read(path.join(SRC, 'core.js'));
const app = read(path.join(SRC, 'app.js'));

// Escape "</" inside JSON strings as "<\/" (valid JSON, prevents any literal
// "</script>" inside verse text from terminating the script block early).
const safeJson = jsonText.replace(/<\//g, '<\\/');

const dataScript = '<script>\n/* Bible data pack — BSB (Berean Standard Bible) & WEB (World English Bible), public domain.\n   BSB: thiagobodruk/bible dataset; WEB: wolberius-dev/bible-json, aligned verse-for-verse\n   against BSB numbering (gaps kept as "" placeholders). Validated at build time. */\nwindow.BIBLE_DATA = ' + safeJson + ';\n</' + 'script>';

let html = template;
html = html.replace('<script>/*__BIBLE_DATA__*/window.BIBLE_DATA = null;</script>', () => dataScript);
html = html.replace('/*__CORE__*/', () => '\n/* ==== core logic (VMCore) ==== */\n' + core + '\n');
html = html.replace('/*__APP__*/', () => '\n/* ==== application UI ==== */\n' + app.replace('/*__SW_CODE__*/""', () => JSON.stringify(read(path.join(SRC, 'sw.js')))) + '\n');

// companion service worker (optional when deployed over http)
fs.writeFileSync(path.join(DIST, 'sw.js'), read(path.join(SRC, 'sw.js')), 'utf8');

if (html.indexOf('__BIBLE_DATA__') >= 0 || html.indexOf('__CORE__') >= 0 || html.indexOf('__APP__') >= 0) {
  console.error('Placeholder left unreplaced!');
  process.exit(1);
}

fs.mkdirSync(DIST, { recursive: true });
const out = path.join(DIST, 'VerseMemorizer.html');
fs.writeFileSync(out, html, 'utf8');
console.log('Wrote ' + out + ' (' + (fs.statSync(out).size / 1e6).toFixed(2) + ' MB)');
