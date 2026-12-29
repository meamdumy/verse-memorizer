'use strict';
// drawRound / today-screen debug walk (Firefox via the tools/fx.js CDP shim).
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

  // seed: skip firstRun, add a stage-3 psalm due today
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
  console.log('home:', await ev('!!document.querySelector(".tiles")'));
  await ev('document.querySelector(\'[data-go="today"]\').click()');
  await sleep(400);
  console.log('today entries:', await ev('document.querySelectorAll(".ventry").length'));
  console.log('today text:', (await ev('document.body.textContent')).slice(0, 220));

  // direct drawRound test in page
  console.log('\ndrawRound direct:', await ev(`(function(){
    try {
      var s = JSON.parse(localStorage.getItem("vm_state_v1"));
      var v = s.verses["bsb:ps:23:1"];
      var text = window.VMCore.verseText(v.translation, v.abbrev, v.chapter, v.verse);
      var toks = window.VMCore.tokenize(text);
      var hide = window.VMCore.hideableIndices(toks);
      var d = window.VMCore.drawRound(v, v.stage, hide.length);
      return JSON.stringify({ text: text.slice(0,60), hideable: hide.length, drawn: d, pool: v.pool.length });
    } catch (e) { return 'EXC ' + e.message; }
  })()`));

  await ev(`(function(){
    var entries = document.querySelectorAll(".ventry");
    for (var i = 0; i < entries.length; i++) {
      if (entries[i].textContent.indexOf("Psalm 23:1") >= 0) { entries[i].click(); return; }
    }
  })()`);
  await sleep(600);
  console.log('\nafter entry click:');
  console.log('blanks:', await ev('document.querySelectorAll("input.blank").length'));
  console.log('heading:', await ev('document.querySelector("#screen-heading") ? document.querySelector("#screen-heading").textContent : null'));
  console.log('body:', (await ev('document.body.textContent')).slice(0, 400));
  console.log('\nERRORS:', JSON.stringify(fx.pageErrors.map(s => String(s).slice(0, 500)), null, 1));
  await fx.close();
}
main().catch(e => { console.error(e); process.exit(1); });