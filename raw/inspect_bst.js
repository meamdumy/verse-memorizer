const fs = require('fs');
const bsb = JSON.parse(fs.readFileSync('./bsb_bst.json', 'utf8'));
const web = JSON.parse(fs.readFileSync('./web_bst.json', 'utf8'));
console.log('BSB abbrevs:', bsb.map(b => b.abbrev).join(','));
console.log('BSB names:', bsb.map(b => b.name).join('|'));
function empties(d, label) {
  const out = [];
  d.forEach(b => b.chapters.forEach((ch, c) => ch.forEach((v, j) => { if (v === '') out.push(label + ' ' + b.abbrev + ' ' + (c + 1) + ':' + (j + 1)); })));
  console.log(label, 'empties:', out.length, out.join(' | '));
}
empties(bsb, 'BSB');
empties(web, 'WEB');
// structural parity
let mism = 0;
for (let i = 0; i < 66; i++) {
  const a = bsb[i], b = web[i];
  if (a.chapters.length !== b.chapters.length) { console.log('ch mismatch', a.abbrev, a.chapters.length, b.chapters.length); mism++; continue; }
  for (let c = 0; c < a.chapters.length; c++) if (a.chapters[c].length !== b.chapters[c].length) { console.log('v mismatch', a.abbrev, c + 1, a.chapters[c].length, b.chapters[c].length); mism++; }
}
console.log('parity mismatches:', mism);
// check abbrev consistency
const abA = bsb.map(b => b.abbrev), abW = web.map(b => b.abbrev);
console.log('abbrev diff:', abA.filter((a, i) => a !== abW[i]).join(',') || 'none');
const nmA = bsb.map(b => b.name), nmW = web.map(b => b.name);
console.log('name diff:', nmA.filter((a, i) => a !== nmW[i]).join(',') || 'none');