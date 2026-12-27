const fs = require('fs');
const bst = JSON.parse(fs.readFileSync('./bsb_bst.json', 'utf8'));
const tb = JSON.parse(fs.readFileSync('../raw2/en_bsb.json', 'utf8'));
const normQ = s => s.replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/\s+/g, ' ').trim();
let realMismatches = 0, quoteOnly = 0, checked = 0, blanks = 0, leftover = 0, perBookOk = true;
for (let i = 0; i < 66; i++) {
  const A = bst[i], B = tb[i];
  const flatB = B.chapters.flat();
  let k = 0;
  for (let c = 0; c < A.chapters.length; c++) {
    for (let v = 0; v < A.chapters[c].length; v++) {
      if (A.chapters[c][v] === '') { blanks++; continue; }
      const tbText = flatB[k++];
      if (tbText === undefined) { console.log('TB EXHAUSTED', A.name); perBookOk = false; continue; }
      checked++;
      if (normQ(tbText) !== normQ(A.chapters[c][v])) {
        realMismatches++;
        if (realMismatches <= 5) console.log('REAL MISMATCH', A.name, c + 1 + ':' + (v + 1), '\n  bst:', A.chapters[c][v].slice(0, 90), '\n  tb :', tbText.slice(0, 90));
      } else if (tbText !== A.chapters[c][v]) quoteOnly++;
    }
  }
  leftover += flatB.length - k;
  if (A.chapters.length !== B.chapters.length) { console.log('CH DIFF', A.name, A.chapters.length, B.chapters.length); perBookOk = false; }
}
console.log({ blanks, checked, realMismatches, quoteOnly, leftover, perBookOk, tbTotal: tb.reduce((s, b) => s + b.chapters.flat().length, 0) });
// spot check BSB john 3:16 in both sources
console.log('bst jn 3:16:', JSON.stringify(bst.find(b => b.abbrev === 'jn').chapters[2][15]));
console.log('tb  jn 3:16:', JSON.stringify(tb.find(b => b.abbrev === 'jn').chapters[2][15]));