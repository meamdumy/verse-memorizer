const fs = require('fs');
const bst = JSON.parse(fs.readFileSync('./bsb_bst.json', 'utf8'));
const tb = JSON.parse(fs.readFileSync('../raw2/en_bsb.json', 'utf8'));
const norm = s => s.toLowerCase().replace(/\s+/g, ' ').trim();
let mismatches = 0, checked = 0, blanks = 0;
for (let i = 0; i < 66; i++) {
  const A = bst[i], B = tb[i];
  if (A.chapters.length !== B.chapters.length) { console.log('CH MISMATCH', A.name); continue; }
  let k = 0;
  for (let c = 0; c < A.chapters.length; c++) {
    for (let v = 0; v < A.chapters[c].length; v++) {
      if (A.chapters[c][v] === '') { blanks++; continue; }
      const tbText = B.chapters[c][k];
      if (tbText === undefined) { console.log('TB EXHAUSTED at', A.name, c + 1, v + 1); mismatches++; continue; }
      checked++;
      if (norm(tbText) !== norm(A.chapters[c][v])) {
        mismatches++;
        if (mismatches <= 5) console.log('TEXT MISMATCH', A.name, c + 1 + ':' + (v + 1), '\n  bst:', A.chapters[c][v].slice(0, 80), '\n  tb :', tbText.slice(0, 80));
      }
      k++;
    }
  }
  if (k !== B.chapters.reduce((s, ch) => s + ch.length, 0)) console.log('TB LEFTOVER in', A.name, k);
}
console.log('blanks:', blanks, 'checked:', checked, 'mismatches:', mismatches, 'tb total:', tb.reduce((s, b) => s + b.chapters.reduce((c, ch) => c + ch.length, 0), 0));