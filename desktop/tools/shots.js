'use strict';
// Capture screenshots of key screens (light + dark) for design review.
// v3 desktop shell: welcome, dashboard, master-detail, practice (stage +
// review), locked, add, browse, settings, palette, shortcuts dialog.
const path = require('path');
const fs = require('fs');
const ROOT = path.resolve(__dirname, '..');
const APP = path.join(ROOT, 'dist', 'VerseMemorizer.html');
const OUT = path.join(ROOT, 'tools', 'shots-rebuild');

const sleep = ms => new Promise(r => setTimeout(r, ms));
fs.mkdirSync(OUT, { recursive: true });

async function main() {
  // Firefox via the CDP-shaped shim.
  const { openCdp } = require('./fx.js');
  const fx = await openCdp({
    url: 'file:///' + APP.replace(/\\/g, '/'),
    viewport: { width: 1280, height: 900 },
    readyExpr: '!!window.VMCore',
  });
  const { send, ev } = fx;
  let shotN = 0;
  async function shot(name) {
    shotN++;
    const r = await send('Page.captureScreenshot', { format: 'png' });
    if (r.result && r.result.data) {
      fs.writeFileSync(path.join(OUT, String(shotN).padStart(2, '0') + '-' + name + '.png'), Buffer.from(r.result.data, 'base64'));
      console.log('shot', shotN, name);
    }
  }
  await send('Runtime.enable', {});
  await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
  await sleep(2500);

  // 1. welcome (light, first run)
  await shot('welcome-light');

  // Seed state — a rich, realistic library:
  //  john  stage 2 due today (10% hidden, round 1/5)
  //  psalm stage 3 complete for today (locked, unlocks tomorrow)
  //  rom   stage 11 rounds 5 done yesterday → lazily completes → review due
  // plus a 3-day streak (last practice yesterday), light theme.
  await ev(`(function(){
    var t = window.VMCore.todayStr();
    var y = window.VMCore.addDays(t, -1);
    var s = {
      verses: {
        "bsb:john:3:16": { id:"bsb:john:3:16", translation:"bsb", abbrev:"john", chapter:3, verse:16,
          addedAt: Date.now()-300000, stage:2, rounds:0, stageStartDate:t, stageDoneDate:null,
          completed:false, completedAt:null, lastReviewDate:null, skippedDate:null,
          pool:[3,7,11,15,19,22], used:[0,1,2,4,5,6], poolStage:2 },
        "bsb:ps:23:1": { id:"bsb:ps:23:1", translation:"bsb", abbrev:"ps", chapter:23, verse:1,
          addedAt: Date.now()-200000, stage:3, rounds:5, stageStartDate:t, stageDoneDate:t,
          completed:false, completedAt:null, lastReviewDate:null, skippedDate:null,
          pool:[], used:[0,1,2,3,4,5,6,7,8,9], poolStage:3 },
        "web:rom:8:28": { id:"web:rom:8:28", translation:"web", abbrev:"rom", chapter:8, verse:28,
          addedAt: Date.now()-100000, stage:11, rounds:5, stageDoneDate:y,
          completed:false, completedAt:null, lastReviewDate:null, skippedDate:null, pool:[], used:[], poolStage:null }
      },
      settings: { theme:"light", textSize:"normal", notifEnabled:true, notifHour:7, notifMin:0,
        lastNotifiedDate:null, firstRun:false, streak:3, lastPracticeDay:y,
        lastAddTr:"bsb", lastBrowseTr:"bsb", lastBrowseBook:"john", lastBrowseChapter:1 }
    };
    localStorage.setItem("vm_state_v1", JSON.stringify(s));
  })()`);
  await ev('location.reload()');
  await sleep(2500);

  // 2. dashboard (light) — due: john + rom review; streak card shows 3
  await shot('dashboard-light');

  // 3. my verses with john selected (master-detail)
  await ev('document.querySelector(\'[data-go="verses"]\').click()');
  await sleep(500);
  await ev('document.querySelector(\'.md-entries .ventry[data-vid="bsb:john:3:16"]\').click()');
  await sleep(500);
  await shot('verses-detail-light');

  // 4. practice (light) — john's stage round, first blank filled
  await ev('document.querySelector("#d-practice").click()');
  await sleep(700);
  await ev(`(function(){
    var blanks = document.querySelectorAll("input.blank");
    if (blanks[0]) {
      var v = JSON.parse(localStorage.getItem("vm_state_v1")).verses["bsb:john:3:16"];
      var text = window.VMCore.verseText(v.translation, v.abbrev, v.chapter, v.verse);
      var toks = window.VMCore.tokenize(text);
      var i = parseInt(blanks[0].getAttribute("data-blank"), 10);
      blanks[0].value = toks[i].core;
      blanks[0].dispatchEvent(new Event("input", { bubbles: true }));
      blanks[0].focus();
    }
  })()`);
  await sleep(300);
  await shot('practice-light');

  // 5. locked screen (light) — leave practice, open psalm (complete for today)
  await ev('document.querySelector("#p-leave").click()');
  await sleep(300);
  await ev('document.querySelector(\'[data-act="ok"]\') && document.querySelector(\'[data-act="ok"]\').click()');
  await sleep(600);
  await ev('document.querySelector(\'.md-entries .ventry[data-vid="bsb:ps:23:1"]\').click()');
  await sleep(500);
  await ev('document.querySelector("#d-practice").click()');
  await sleep(500);
  await shot('locked-light');

  // 6. add screen (light) with a reference search result
  await ev('document.querySelector(\'[data-go="add"]\').click()');
  await sleep(500);
  await ev('document.querySelector("#ref-search").value="Psalm 119:33-40"; document.querySelector("#ref-go").click()');
  await sleep(700);
  await shot('add-light');

  // 7. browse (light)
  await ev('document.querySelector(\'[data-go="browse"]\').click()');
  await sleep(500);
  await shot('browse-light');

  // 8. settings (dark)
  await ev('document.querySelector(\'[data-go="settings"]\').click()');
  await sleep(500);
  await ev('document.querySelector(\'[data-theme-opt="dark"]\').click()');
  await sleep(500);
  await shot('settings-dark');

  // 9. practice (dark) — reload; rom review mode (whole verse hidden)
  await ev('location.reload()');
  await sleep(2500);
  await ev("document.querySelector('#dash-due .ventry[data-vid=\"web:rom:8:28\"]').click()");
  await sleep(800);
  await shot('review-dark');

  // 10. command palette (dark)
  await ev('document.querySelector("#cmd-btn").click()');
  await sleep(400);
  await ev('document.querySelector("#pal-input").value="john"; document.querySelector("#pal-input").dispatchEvent(new Event("input",{bubbles:true}))');
  await sleep(400);
  await shot('palette-dark');
  await ev('document.querySelector("#pal-input").dispatchEvent(new KeyboardEvent("keydown",{key:"Escape",bubbles:true,cancelable:true}))');
  await sleep(300);

  // 10b. settings + dashboard (amoled) — true-black check
  await ev('document.querySelector(\'[data-go="settings"]\').click()');
  await sleep(400);
  await ev('document.querySelector(\'[data-theme-opt="amoled"]\').click()');
  await sleep(600);
  await shot('settings-amoled');
  await ev('document.querySelector(\'[data-go="today"]\').click()');
  await sleep(500);
  await shot('dashboard-amoled');

  // 10c. settings + dashboard (lapis light) — the blue language
  await ev('document.querySelector(\'[data-go="settings"]\').click()');
  await sleep(400);
  await ev('document.querySelector(\'[data-palette-opt="lapis"]\').click()');
  await ev('document.querySelector(\'[data-theme-opt="light"]\').click()');
  await sleep(600);
  await shot('settings-lapis');
  // the Backup card sits below the fold — scroll to it for the visual record
  await ev('(function(){var m=document.getElementById("content")||document.querySelector("main");while(m&&m.scrollHeight<=m.clientHeight)m=m.parentElement;if(m)m.scrollTop=m.scrollHeight;window.scrollTo(0,document.body.scrollHeight);})()');
  await sleep(400);
  await shot('settings-backup');
  await ev('document.querySelector(\'[data-go="today"]\').click()');
  await sleep(500);
  await shot('dashboard-lapis');
  // lapis dark + amoled — cross-engine visual review needs the whole language
  await ev('document.querySelector(\'[data-go="settings"]\').click()');
  await sleep(400);
  await ev('document.querySelector(\'[data-theme-opt="dark"]\').click()');
  await sleep(500);
  await ev('document.querySelector(\'[data-go="today"]\').click()');
  await sleep(500);
  await shot('dashboard-lapis-dark');
  await ev('document.querySelector(\'[data-go="settings"]\').click()');
  await sleep(400);
  await ev('document.querySelector(\'[data-theme-opt="amoled"]\').click()');
  await sleep(500);
  await ev('document.querySelector(\'[data-go="today"]\').click()');
  await sleep(500);
  await shot('dashboard-lapis-amoled');
  await ev('document.querySelector(\'[data-go="settings"]\').click()');
  await sleep(400);
  await ev('document.querySelector(\'[data-theme-opt="light"]\').click()');
  await sleep(400);
  await ev('document.querySelector(\'[data-palette-opt="sanguine"]\').click()');
  await sleep(400);

  // 11. shortcuts dialog (light)
  await ev('document.querySelector(\'[data-go="settings"]\').click()');
  await sleep(400);
  await ev('document.querySelector(\'[data-theme-opt="light"]\').click()');
  await sleep(400);
  await ev('document.querySelector("#s-keys").click()');
  await sleep(400);
  await shot('shortcuts-light');
  await ev('document.querySelector(\'[data-act="close"]\').click()');
  await sleep(300);

  // 12. dashboard (light) — streak now 4 (today's review completed in dark)
  await ev('document.querySelector(\'[data-go="today"]\').click()');
  await sleep(500);
  await shot('dashboard-light-2');

  await fx.close();
  console.log('done —', OUT);
}
main().catch(e => { console.error(e); process.exit(1); });
