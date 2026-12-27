const fs = require('fs');
for (const f of ['../bsb_bst.json', '../web_bst.json', '../en_bsb.json', '../en_web.json']) {
  try {
    const d = JSON.parse(fs.readFileSync(f, 'utf8'));
    if (!Array.isArray(d)) { console.log(f, 'not array', typeof d, Object.keys(d).slice(0, 5)); continue; }
    let total = 0, empt = 0, bad = 0;
    for (const bk of d) {
      if (!bk.chapters) { console.log(f, 'book missing chapters', Object.keys(bk)); break; }
      for (const ch of bk.chapters) for (const v of ch) { total++; if (v === '') empt++; if (typeof v !== 'string') bad++; }
    }
    console.log(f, 'books', d.length, 'verses', total, 'empties', empt, 'nonstring', bad, 'sample', JSON.stringify(d[0]).slice(0, 120));
  } catch (e) { console.log(f, 'ERR', e.message); }
}