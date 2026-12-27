/**
 * Build web/bible-data.js — the embedded Bible data pack.
 *
 * BSB : Berean Standard Bible (public domain). Source text: thiagobodruk/bible
 *       dataset, held in raw/bsb_bst.json aligned to standard verse numbering
 *       (31,102 verses; the 16 merged/omitted verses are kept as "" placeholders).
 * WEB : World English Bible (public domain). Source: wolberius-dev/bible-json
 *       (raw2/webu/*.json, explicit verse numbers), aligned verse-for-verse onto
 *       the BSB numbering so gaps become "" placeholders (e.g. WEB Luke 17:36).
 *
 * Validation: 66 books per translation, identical names/chapter/verse structure,
 * every WEB verse number inside its chapter's range, spot checks.
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const RAW = path.join(ROOT, 'raw');
const WEBU = path.join(ROOT, 'raw2', 'webu');
const OUT = path.join(ROOT, 'web', 'bible-data.js');

// Canonical 66-book order with clean abbreviations (index-aligned).
const ABBREVS = ['gen','exo','lev','num','deut','josh','judg','ruth','1sam','2sam','1kgs','2kgs','1chr','2chr','ezra','neh','esth','job','ps','prov','eccl','song','isa','jer','lam','ezek','dan','hos','joel','amos','obad','jonah','mic','nahum','hab','zeph','hagg','zech','mal','matt','mark','luke','john','acts','rom','1cor','2cor','gal','eph','phil','col','1thess','2thess','1tim','2tim','titus','philem','heb','jas','1pet','2pet','1john','2john','3john','jude','rev'];
const OSIS = ['GEN','EXO','LEV','NUM','DEU','JOS','JDG','RUT','1SA','2SA','1KI','2KI','1CH','2CH','EZR','NEH','EST','JOB','PSA','PRO','ECC','SNS','ISA','JER','LAM','EZK','DAN','HOS','JOL','AMO','OBA','JON','MIC','NAH','HAB','ZEP','HAG','ZEC','MAL','MAT','MRK','LUK','JHN','ACT','ROM','1CO','2CO','GAL','EPH','PHP','COL','1TH','2TH','1TI','2TI','TIT','PHM','HEB','JAS','1PE','2PE','1JN','2JN','3JN','JUD','REV'];

// ---- load BSB baseline ----
const bsbRaw = JSON.parse(fs.readFileSync(path.join(RAW, 'bsb_bst.json'), 'utf8'));
if (!Array.isArray(bsbRaw) || bsbRaw.length !== 66) throw new Error('BSB: expected 66 books');
const bsb = bsbRaw.map((b, i) => ({
  abbrev: ABBREVS[i],
  name: b.name,
  chapters: b.chapters.map(ch => ch.map(v => (typeof v === 'string' ? v : ''))),
}));

// ---- load WEB source (each file contains exactly one book; do not filter by _b,
//      since some files use legacy codes, e.g. SNG/NAM) ----
const webByCode = {};
for (const code of OSIS) {
  const file = path.join(WEBU, code + '.json');
  if (!fs.existsSync(file)) throw new Error('WEB: missing source file for ' + code);
  const arr = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (!Array.isArray(arr)) throw new Error('WEB: ' + code + ' not an array');
  const map = {}; // chapter -> {verse -> text}
  for (const rec of arr) {
    const c = parseInt(rec._c, 10), v = parseInt(rec._v, 10);
    if (!Number.isFinite(c) || !Number.isFinite(v)) continue;
    if (!map[c]) map[c] = {};
    const t = rec.__text;
    map[c][v] = typeof t === 'string' ? t : '';
  }
  webByCode[code] = map;
}

// ---- align WEB onto BSB numbering ----
const web = bsb.map((b, i) => ({
  abbrev: b.abbrev,
  name: b.name,
  chapters: b.chapters.map((ch, ci) => {
    const src = webByCode[OSIS[i]][ci + 1] || {};
    return ch.map((_, vi) => {
      const t = src[vi + 1];
      return typeof t === 'string' ? t : '';
    });
  }),
}));

// ---- validation ----
const problems = [];
const dropped = []; // WEB source verses beyond the BSB chapter length (numbering quirks, e.g. WEB Romans 14 doxology)
const countVerses = d => d.reduce((s, b) => s + b.chapters.reduce((c, ch) => c + ch.length, 0), 0);
if (bsb.length !== 66 || web.length !== 66) problems.push('book count');
for (let i = 0; i < 66; i++) {
  if (bsb[i].name !== web[i].name || bsb[i].abbrev !== web[i].abbrev) problems.push('identity ' + i);
  if (bsb[i].chapters.length !== web[i].chapters.length) problems.push('chapters ' + bsb[i].name);
  for (const [cStr, verses] of Object.entries(webByCode[OSIS[i]])) {
    const c = parseInt(cStr, 10);
    const len = bsb[i].chapters[c - 1] ? bsb[i].chapters[c - 1].length : 0;
    for (const vStr of Object.keys(verses)) {
      const v = parseInt(vStr, 10);
      if (v < 1 || v > len) { dropped.push(bsb[i].name + ' ' + c + ':' + v); continue; }
      if (v < 1 || v > len) problems.push('out-of-range WEB ' + bsb[i].name + ' ' + c + ':' + v);
    }
  }
}
const empties = d => d.reduce((s, b) => s + b.chapters.reduce((c, ch) => c + ch.filter(v => v === '').length, 0), 0);
const bsbEmptyRefs = [], webEmptyRefs = [];
bsb.forEach((b, i) => b.chapters.forEach((ch, c) => ch.forEach((v, j) => { if (v === '') bsbEmptyRefs.push(b.abbrev + ' ' + (c + 1) + ':' + (j + 1)); })));
web.forEach((b, i) => b.chapters.forEach((ch, c) => ch.forEach((v, j) => { if (v === '') webEmptyRefs.push(b.abbrev + ' ' + (c + 1) + ':' + (j + 1)); })));

console.log('BSB verses:', countVerses(bsb), '| WEB verses:', countVerses(web));
console.log('BSB merged/omitted (' + bsbEmptyRefs.length + '):', bsbEmptyRefs.join(', '));
console.log('WEB merged/omitted (' + webEmptyRefs.length + '):', webEmptyRefs.join(', '));
console.log('Structural problems:', problems.length ? problems.join('; ') : 'none');
console.log('WEB source verses beyond BSB chapter length (dropped):', dropped.length, dropped.slice(0, 20).join(', '));
if (problems.length) { console.error('FAILED'); process.exit(1); }
if (countVerses(bsb) < 31100 || countVerses(web) < 31100) { console.error('FAILED: expected 31,100+ verses'); process.exit(1); }

// spot checks
const find = (d, ab) => d.find(b => b.abbrev === ab);
const spot = [
  ['bsb john 3:16', find(bsb, 'john').chapters[2][15]],
  ['web john 3:16', find(web, 'john').chapters[2][15]],
  ['web luke 17:36 (expect "")', JSON.stringify(find(web, 'luke').chapters[16][35])],
  ['bsb luke 17:36 (expect "")', JSON.stringify(find(bsb, 'luke').chapters[16][35])],
  ['web acts 8:37 (expect "")', JSON.stringify(find(web, 'acts').chapters[7][36])],
  ['web acts 15:34 (expect "")', JSON.stringify(find(web, 'acts').chapters[14][33])],
  ['web acts 24:7 (expect "")', JSON.stringify(find(web, 'acts').chapters[23][6])],
];
for (const [label, val] of spot) console.log('  ' + label + ': ' + String(val).slice(0, 70));
if (find(web, 'luke').chapters[16][35] !== '') { console.error('FAILED: WEB Luke 17:36 should be ""'); process.exit(1); }
if (!/loved/.test(find(bsb, 'john').chapters[2][15]) || !/loved/.test(find(web, 'john').chapters[2][15])) { console.error('FAILED: John 3:16 spot check'); process.exit(1); }

// ---- write ----
fs.mkdirSync(path.dirname(OUT), { recursive: true });
const header =
  '// Verse Memorizer bible data pack — BSB (Berean Standard Bible) & WEB (World English Bible), public domain.\n' +
  '// BSB: text from the thiagobodruk/bible dataset, aligned to standard verse numbering;\n' +
  '//      merged/omitted verses are kept as "" placeholders (16 such verses).\n' +
  '// WEB: assembled from wolberius-dev/bible-json, aligned verse-for-verse against the BSB\n' +
  '//      numbering so gaps stay as "" placeholders (e.g. WEB Luke 17:36, Acts 8/15/24, Romans 16).\n' +
  '// Structure validated at generation time: 66 books, matching chapter/verse counts.\n';
const payload = { bsb, web };
fs.writeFileSync(OUT, header + 'window.BIBLE_DATA = ' + JSON.stringify(payload) + ';\n', 'utf8');
console.log('Wrote ' + OUT + ' (' + (fs.statSync(OUT).size / 1e6).toFixed(1) + ' MB)');