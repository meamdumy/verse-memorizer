'use strict';
// Entry-label / click-routing debug walk (Firefox via the tools/fx.js CDP shim).
// Page errors come from fx.pageErrors.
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
    if (r && typeof r === 'object' && r.__error !== undefined) return 'EXC: ' + String(r.__error).slice(0, 300);
    return r;
  };
  await sleep(2500);

  await ev(`(function(){
    var t = window.VMCore.todayStr();
    var s = { verses: { "bsb:ps:23:1": {
      id: "bsb:ps:23:1", translation: "bsb", abbrev: "ps", chapter: 23, verse: 1,
      addedAt: Date.now() - 1000, stage: 3, rounds: 0, stageStartDate: t, stageDoneDate: null,
      completed: false, completedAt: null, lastReviewDate: null, skippedDate: null,
      pool: [], used: [], poolStage: null } },
      settings: { theme: "system", textSize: "normal", notifEnabled: false, notifHour: 7, notifMin: 0, lastNotifiedDate: null, firstRun: false } };
    localStorage.setItem("vm_state_v1", JSON.stringify(s));
  })()`);
  await ev('location.reload()');
  await sleep(2500);
  await ev('document.querySelector(\'[data-go="today"]\').click()');
  await sleep(400);

  console.log('entry textContent:', JSON.stringify(await ev('document.querySelector(".ventry").textContent')));
  console.log('data-vid:', await ev('document.querySelector(".ventry").getAttribute("data-vid")'));
  console.log('refLabel:', await ev('window.VMCore.refLabel("bsb","ps",23,1)'));
  console.log('book name:', await ev('window.VMCore.getBook("bsb","ps").name'));
  console.log('indexOf Psalm 23:1:', await ev('document.body.textContent.indexOf("Psalm 23:1")'));
  console.log('indexOf Psalms 23:1:', await ev('document.body.textContent.indexOf("Psalms 23:1")'));

  // click the entry directly
  await ev('document.querySelector(".ventry").click()');
  await sleep(600);
  console.log('\nafter direct .click():');
  console.log('blanks:', await ev('document.querySelectorAll("input.blank").length'));
  console.log('p-studied/p-check present:', await ev('!!document.querySelector("#p-check")'));
  console.log('body:', JSON.stringify((await ev('document.body.textContent')).slice(0, 260)));
  console.log('ERRORS:', JSON.stringify(fx.pageErrors.map(s => String(s).slice(0, 400)), null, 1));
  await fx.close();
}
main().catch(e => { console.error(e); process.exit(1); });