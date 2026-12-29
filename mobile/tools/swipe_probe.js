'use strict';
// Hit-tested swipe matrix: every tab must swipe back and forth (left = next
// tab, right = previous tab) using the FULL browser input pipeline
// (Input.dispatchTouchEvent → real Touch/TouchEvent at elementFromPoint,
// hit-testing preserved), unlike JS-dispatched TouchEvents. Also probes from
// a form-control height (the Add tab is search + pickers up top — that was
// the v2.1 bug). Firefox via the tools/fx.js CDP shim: the 390×844 touch
// context is created up front (viewport/deviceScaleFactor/touch opts).
const path = require('path');
const ROOT = path.resolve(__dirname, '..');
const APP = path.join(ROOT, 'dist', 'VerseMemorizer.html');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const ORDER = ['home', 'today', 'verses', 'add'];

async function main() {
  const { openCdp } = require('./fx.js');
  const fx = await openCdp({
    url: 'file:///' + APP.replace(/\\/g, '/'),
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    touch: true,
    readyExpr: '!!window.VMCore',
  });
  const { send } = fx;
  const ev = async e => {
    const r = await fx.ev(e);
    if (r && typeof r === 'object' && r.__error !== undefined) return 'EXC: ' + String(r.__error).slice(0, 120);
    return r;
  };
  await sleep(2500);

  // seed: not first-run, two verses so Today/Verses have real content
  await ev(`(function(){
    var t = window.VMCore.todayStr();
    var s = { verses: {
      "bsb:john:3:16": { id:"bsb:john:3:16", translation:"bsb", abbrev:"john", chapter:3, verse:16,
        addedAt: Date.now()-300000, stage:1, rounds:0, stageStartDate:t, stageDoneDate:null,
        completed:false, completedAt:null, lastReviewDate:null, skippedDate:null, pool:[], used:[], poolStage:null },
      "bsb:ps:23:1": { id:"bsb:ps:23:1", translation:"bsb", abbrev:"ps", chapter:23, verse:1,
        addedAt: Date.now()-200000, stage:3, rounds:1, stageStartDate:t, stageDoneDate:null,
        completed:false, completedAt:null, lastReviewDate:null, skippedDate:null, pool:[4], used:[0], poolStage:3 }
    }, settings: { theme:"light", textSize:"normal", notifEnabled:false, notifHour:7, notifMin:0, lastNotifiedDate:null, firstRun:false } };
    localStorage.setItem("vm_state_v1", JSON.stringify(s));
  })()`);
  await ev('location.reload()');
  await sleep(2500);

  async function swipe(dir, y) { // dir: -1 swipe left (next tab), +1 swipe right (prev)
    const xStart = dir < 0 ? 300 : 90;
    await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: xStart, y }] });
    await sleep(40);
    await send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: dir < 0 ? 210 : 180, y: y + 3 }] });
    await sleep(40);
    await send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: dir < 0 ? 120 : 270, y: y + 6 }] });
    await sleep(40);
    await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  }
  const activeTab = async () => await ev(`(function(){
    var on = document.querySelector("#bottombar .bbtn.on");
    return on ? on.getAttribute("data-tab") : "NONE";
  })()`);
  const gotoTab = async tab => {
    await ev(`document.querySelector('#bottombar [data-tab="${tab}"]').click()`);
    await sleep(800);
  };

  let pass = 0, fail = 0;
  function check(label, got, want) {
    const okc = got === want;
    if (okc) pass++; else fail++;
    console.log((okc ? '  ok  ' : '  FAIL ') + label.padEnd(44) + ' got=' + got + (okc ? '' : ' want=' + want));
  }

  // y=300 is a form control on the Add tab (search input); y=520 is neutral
  // content area on every tab. Both must swipe.
  for (const y of [300, 520]) {
    console.log('\n== swipe from y=' + y + ' ==');
    for (let i = 0; i < ORDER.length; i++) {
      const tab = ORDER[i];
      await gotoTab(tab);
      // left swipe → next tab (or stay if rightmost); the right swipe then
      // runs from wherever that landed and must go back one tab
      await swipe(-1, y);
      await sleep(900);
      const p = Math.min(i + 1, ORDER.length - 1);
      check(tab + ' left-swipe', await activeTab(), ORDER[p]);
      await swipe(1, y);
      await sleep(900);
      check(tab + ' right-swipe (back)', await activeTab(), ORDER[Math.max(p - 1, 0)]);
    }
  }

  // Home is leftmost: a right swipe from it must stay put (no-op, not breakage)
  await gotoTab('home');
  await swipe(1, 520);
  await sleep(900);
  check('home right-swipe (leftmost, stays)', await activeTab(), 'home');

  console.log('\n========================================');
  console.log('SWIPE MATRIX — PASSED: ' + pass + '   FAILED: ' + fail);
  await fx.close();
  process.exit(fail ? 1 : 0);
}
main().catch(e => { console.error(e); process.exit(1); });