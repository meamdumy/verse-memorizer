'use strict';
// Page-level debug walk (Firefox via the tools/fx.js CDP shim).
// Page errors and console errors come from fx.pageErrors / fx.consoleErrors.
const path = require('path');
const ROOT = path.resolve(__dirname, '..');
const APP = path.join(ROOT, 'dist', 'VerseMemorizer.html');
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function main() {
  const { openCdp } = require('./fx.js');
  const fx = await openCdp({
    url: 'file:///' + APP.replace(/\\/g, '/'),
    viewport: { width: 1280, height: 900 },
    readyExpr: '!!window.VMCore',
  });
  const ev = async e => {
    const r = await fx.ev(e);
    if (r && typeof r === 'object' && r.__error !== undefined) return 'EXC: ' + String(r.__error).slice(0, 200);
    return r;
  };
  await sleep(2500);

  console.log('BIBLE_DATA type:', await ev('typeof window.BIBLE_DATA'));
  console.log('keys:', await ev('window.BIBLE_DATA ? Object.keys(window.BIBLE_DATA) : null'));
  console.log('!!check:', await ev('!!(window.BIBLE_DATA && window.BIBLE_DATA.bsb && window.BIBLE_DATA.web)'));
  console.log('bsb len:', await ev('window.BIBLE_DATA && window.BIBLE_DATA.bsb.length'));

  await ev('document.querySelector("#w-start").click()');
  await sleep(300);
  console.log('\nafter w-start, tiles:', await ev('!!document.querySelector(".tiles")'));

  await ev('document.querySelector(\'[data-go="add"]\').click()');
  await sleep(300);
  console.log('add screen:', await ev('!!document.querySelector("#ref-search")'));

  console.log('parse test:', await ev('JSON.stringify(window.VMCore.parseReference("John 3:16"))'));
  console.log('book test:', await ev('window.VMCore.findBookAbbrev("John")'));
  console.log('verseText:', await ev('window.VMCore.verseText("bsb","john",3,16)'));

  await ev('document.querySelector("#ref-search").value = "John 3:16"');
  await ev('document.querySelector("#ref-go").click()');
  await sleep(400);
  console.log('\nafter search, body snippet:', (await ev('document.body.textContent')).slice(0, 400));
  console.log('checked boxes:', await ev('document.querySelectorAll(".checkrow input:checked").length'));

  const errors = fx.pageErrors.map(s => String(s).slice(0, 300))
    .concat(fx.consoleErrors.map(t => ('console: ' + t).slice(0, 300)));
  console.log('\nERRORS so far:', JSON.stringify(errors, null, 1));
  await fx.close();
}
main().catch(e => { console.error(e); process.exit(1); });