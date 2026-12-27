const fs = require('fs');
const rom = JSON.parse(fs.readFileSync('./raw2/webu/ROM.json', 'utf8'));
const byCh = {};
for (const x of rom) { (byCh[x._c] = byCh[x._c] || []).push(x); }
console.log('source ROM chapter lengths:', Object.keys(byCh).sort((a, b) => a - b).map(c => c + ':' + byCh[c].length).join(' '));
console.log('--- source ROM 15 last 5 ---');
byCh['15'].slice(-5).forEach(x => console.log(x._v, x.__text.slice(0, 80)));
console.log('--- source ROM 16 first 3 + last 3 ---');
byCh['16'].slice(0, 3).forEach(x => console.log(x._v, x.__text.slice(0, 80)));
byCh['16'].slice(-3).forEach(x => console.log(x._v, x.__text.slice(0, 80)));
const bst = JSON.parse(fs.readFileSync('./raw/bsb_bst.json', 'utf8'));
const br = bst.find(b => b.abbrev === 'rm');
console.log('baseline ROM lengths:', br.chapters.map(c => c.length).join(','));
console.log('--- baseline ROM 14 last 4 ---');
br.chapters[13].slice(-4).forEach((v, i) => console.log(20 + i, JSON.stringify(v).slice(0, 90)));
console.log('--- baseline ROM 15 last 3 ---');
br.chapters[14].slice(-3).forEach((v, i) => console.log(23 + i, JSON.stringify(v).slice(0, 90)));
console.log('--- baseline ROM 16:23-27 ---');
br.chapters[15].slice(22).forEach((v, i) => console.log(23 + i, JSON.stringify(v).slice(0, 90)));