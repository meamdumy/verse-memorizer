'use strict';
// Capture screenshots of key screens (light + dark) for design review.
const path = require('path');
const fs = require('fs');
const ROOT = path.resolve(__dirname, '..');
const APP = path.join(ROOT, 'dist', 'VerseMemorizer.html');
const OUT = path.join(ROOT, 'tools', 'shots-mobile');

const sleep = ms => new Promise(r => setTimeout(r, ms));
fs.mkdirSync(OUT, { recursive: true });

async function main() {
  // Firefox via the CDP-shaped shim — phone-shaped context with touch on.
  const { openCdp } = require('./fx.js');
  const fx = await openCdp({
    url: 'file:///' + APP.replace(/\\/g, '/'),
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    touch: true,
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
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  await sleep(2500);

  // 1. welcome (light)
  await shot('welcome-light');

  // seed state: three verses in different states + light theme
  await ev(`(function(){
    var t = window.VMCore.todayStr();
    var y = window.VMCore.addDays(t, -1);
    var s = {
      verses: {
        "bsb:john:3:16": { id:"bsb:john:3:16", translation:"bsb", abbrev:"john", chapter:3, verse:16,
          addedAt: Date.now()-300000, stage:1, rounds:0, stageStartDate:t, stageDoneDate:null,
          completed:false, completedAt:null, lastReviewDate:null, skippedDate:null, pool:[], used:[], poolStage:null },
        "bsb:ps:23:1": { id:"bsb:ps:23:1", translation:"bsb", abbrev:"ps", chapter:23, verse:1,
          addedAt: Date.now()-200000, stage:3, rounds:1, stageStartDate:t, stageDoneDate:null,
          completed:false, completedAt:null, lastReviewDate:null, skippedDate:null,
          pool:[4,5,6,7,8], used:[0,1,2,3], poolStage:3 },
        "web:rom:8:28": { id:"web:rom:8:28", translation:"web", abbrev:"rom", chapter:8, verse:28,
          addedAt: Date.now()-100000, stage:11, rounds:5, stageDoneDate:y,
          completed:false, completedAt:null, lastReviewDate:null, skippedDate:null, pool:[], used:[], poolStage:null },
        "bsb:matt:5:16": { id:"bsb:matt:5:16", translation:"bsb", abbrev:"matt", chapter:5, verse:16,
          addedAt: Date.now()-50000, stage:3, rounds:0, stageStartDate:window.VMCore.addDays(t,1), stageDoneDate:null,
          completed:false, completedAt:null, lastReviewDate:null, skippedDate:null, pool:[], used:[], poolStage:null }
      },
      settings: { theme:"light", textSize:"normal", notifEnabled:true, notifHour:7, notifMin:0, lastNotifiedDate:null, firstRun:false, streak:12, lastPracticeDay:t }
    };
    localStorage.setItem("vm_state_v1", JSON.stringify(s));
  })()`);
  await ev('location.reload()');
  await sleep(2500);

  // 2. home (light) — romans should lazily advance to completed
  await shot('home-light');
  // 3. today (light) — due list + streak card + resting section
  await ev('document.querySelector(\'[data-go="today"]\').click()');
  await sleep(400);
  await shot('today-light');
  // 3b. locked screen with the Tomorrow panel (light)
  await ev(`document.querySelector("#dash-resting .ventry[data-vid='bsb:matt:5:16']").click()`);
  await sleep(450);
  await shot('locked-light');
  await ev('document.querySelector(\'#bottombar [data-tab="today"]\').click()');
  await sleep(500);
  // 4. practice (light) — open psalm, fill one blank
  await ev(`document.querySelector('#dash-due .ventry[data-vid="bsb:ps:23:1"]').click()`);
  await sleep(500);
  await ev(`(function(){
    var blanks = document.querySelectorAll("input.blank");
    if (blanks[0]) { blanks[0].value = "shepherd"; blanks[0].dispatchEvent(new Event("input",{bubbles:true})); }
  })()`);
  await sleep(200);
  await shot('practice-light');
  // 5. detail (light)
  await ev('document.querySelector("#p-leave").click()');
  await sleep(200);
  await ev('document.querySelector(\'[data-act="ok"]\') && document.querySelector(\'[data-act="ok"]\').click()');
  await sleep(400);
  await ev('history.back()');
  await sleep(400);
  await ev('document.querySelector(\'[data-go="verses"]\').click()');
  await sleep(400);
  await ev('document.querySelectorAll(".ventry")[0].click()');
  await sleep(400);
  await shot('detail-light');
  // 6. add screen (light)
  await ev('history.back()');
  await sleep(300);
  await ev('history.back()');
  await sleep(300);
  await ev('document.querySelector(\'[data-go="add"]\').click()');
  await sleep(400);
  await ev('document.querySelector("#ref-search").value="Psalm 119:33-40"; document.querySelector("#ref-go").click()');
  await sleep(400);
  await shot('add-light');
  // 7. merged Add reached via the bottom tab bar (Home leftmost)
  await ev('document.querySelector(\'#bottombar [data-tab="home"]\').click()');
  await sleep(450);
  await ev('document.querySelector(\'#bottombar [data-tab="add"]\').click()');
  await sleep(450);
  await shot('add-tab-light');
  // 8. settings dark + practice dark
  await ev('document.querySelector("#nav-settings").click()');
  await sleep(300);
  await ev('document.querySelector(\'[data-theme-opt="dark"]\').click()');
  await sleep(400);
  await shot('settings-dark');
  // nav drift guard: reload to home (dark persists in localStorage), then open practice
  await ev('location.reload()');
  await sleep(2500);
  await ev('document.querySelector(\'[data-go="today"]\').click()');
  await sleep(400);
  await ev('document.querySelector("#dash-due .ventry").click()');
  await sleep(600);
  await shot('practice-dark');

  // 9. AMOLED home + today
  await ev('history.back()');
  await sleep(400);
  await ev('document.querySelector("#nav-settings").click()');
  await sleep(400);
  await ev('document.querySelector(\'[data-theme-opt="amoled"]\').click()');
  await sleep(500);
  await ev('document.querySelector(\'#bottombar [data-tab="home"]\').click()');
  await sleep(500);
  await shot('home-amoled');
  await ev('document.querySelector(\'#bottombar [data-tab="today"]\').click()');
  await sleep(500);
  await shot('today-amoled');

  // 10. Lapis (blue) light settings + home
  await ev('history.back()');
  await sleep(400);
  await ev('document.querySelector("#nav-settings").click()');
  await sleep(400);
  await ev('document.querySelector(\'[data-theme-opt="light"]\').click()');
  await ev('document.querySelector(\'[data-palette-opt="lapis"]\').click()');
  await sleep(500);
  await shot('settings-lapis');
  // the Data section (export/import) sits below the fold — scroll to it
  await ev('(function(){var m=document.getElementById("app")||document.querySelector("main");while(m&&m.scrollHeight<=m.clientHeight)m=m.parentElement;if(m)m.scrollTop=m.scrollHeight;window.scrollTo(0,document.body.scrollHeight);})()');
  await sleep(400);
  await shot('settings-backup');
  await ev('document.querySelector(\'#bottombar [data-tab="home"]\').click()');
  await sleep(500);
  await shot('home-lapis');
  // lapis dark + amoled — cross-engine visual review needs the whole language
  await ev('document.querySelector(\'[data-go="settings"]\').click()');
  await sleep(400);
  await ev('document.querySelector(\'[data-theme-opt="dark"]\').click()');
  await sleep(500);
  await ev('document.querySelector(\'#bottombar [data-tab="home"]\').click()');
  await sleep(500);
  await shot('home-lapis-dark');
  await ev('document.querySelector(\'[data-go="settings"]\').click()');
  await sleep(400);
  await ev('document.querySelector(\'[data-theme-opt="amoled"]\').click()');
  await sleep(500);
  await ev('document.querySelector(\'#bottombar [data-tab="home"]\').click()');
  await sleep(500);
  await shot('home-lapis-amoled');

  await fx.close();
  console.log('done —', OUT);
}
main().catch(e => { console.error(e); process.exit(1); });
