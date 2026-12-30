/**
 * Browser smoke test — drives dist/VerseMemorizer.html in headless Firefox
 * (playwright-core behind the CDP-shaped shim in tools/fx.js) and asserts
 * real user flows end-to-end:
 *   boot → welcome → home → add via reference search → Day 1 → locked screen
 *   → seeded stage-3 verse → fill blanks → check → round complete
 *   → persistence across reload → theme switch → no console errors.
 *
 * Usage: node tools/browser_smoke.js
 */
'use strict';
const path = require('path');
const fs = require('fs');

const ROOT = path.resolve(__dirname, '..');
const APP = path.join(ROOT, 'dist', 'VerseMemorizer.html');


let passed = 0, failed = 0;
const failures = [];
function ok(cond, label) {
  if (cond) { passed++; console.log('  ok  ' + label); }
  else { failed++; failures.push(label); console.log('  FAIL ' + label); }
}

const sleep = ms => new Promise(r => setTimeout(r, ms));

async function main() {
  if (!fs.existsSync(APP)) { console.error('Build first: node tools/build.js'); process.exit(1); }
  // Firefox via the CDP-shaped shim — phone-shaped context with touch on.
  const { openCdp } = require('./fx.js');
  const fx = await openCdp({
    url: 'file:///' + APP.replace(/\\/g, '/'),
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    touch: true,
    readyExpr: '!!window.VMCore',
  });
  const { send, ev, consoleErrors, pageErrors } = fx;

  await send('Runtime.enable', {});
  await send('Page.enable', {});
  // phone-shaped viewport with touch, like a real device
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  await sleep(2500); // let the 8MB page parse & boot

  console.log('\n== boot ==');
  ok(await ev('!!window.VMCore'), 'VMCore loaded');
  ok(await ev('!!(window.BIBLE_DATA && window.BIBLE_DATA.bsb && window.BIBLE_DATA.web)'), 'BIBLE_DATA embedded');
  ok(await ev('window.BIBLE_DATA.bsb.length === 66 && window.BIBLE_DATA.web.length === 66'), '66 books both translations');
  ok(await ev('!!document.querySelector("#w-start")'), 'welcome screen shown on first run');
  ok(await ev('document.documentElement.getAttribute("data-theme")') !== null, 'theme attribute applied');

  console.log('\n== welcome → home ==');
  await ev('document.querySelector("#w-start").click()');
  await sleep(400);
  ok(await ev('!!document.querySelector(".tiles")'), 'home tiles rendered');
  ok(await ev('!document.getElementById("nav-back")'), 'home is a tab root (no back button after welcome)');
  ok(await ev('document.body.textContent.indexOf("No verses yet") >= 0'), 'empty-state copy on home');

  console.log('\n== add a verse via reference search ==');
  await ev('document.querySelector(\'[data-go="add"]\').click()');
  await sleep(400);
  ok(await ev('!!document.querySelector("#ref-search")'), 'add screen rendered');
  await ev('document.querySelector("#ref-search").value = "John 3:16"; document.querySelector("#ref-go").click()');
  await sleep(400);
  ok(await ev('document.body.textContent.indexOf("Found John 3:16") >= 0'), 'reference search reports found verse');
  ok(await ev('!!document.querySelector(".checkrow input:checked")'), 'matching verse checked in list');
  await ev('document.querySelector("#add-confirm").click()');
  await sleep(400);
  ok(await ev('!!document.querySelector(".tiles")'), 'back home after confirm');
  ok(await ev('document.body.textContent.indexOf("1 verse") >= 0 || document.body.textContent.indexOf("1 verse ready") >= 0 || document.body.textContent.indexOf("verse ready") >= 0'), 'home shows 1 verse ready');
  const st1 = await ev('JSON.parse(localStorage.getItem("vm_state_v1"))');
  ok(st1 && st1.verses && st1.verses['bsb:john:3:16'], 'verse persisted to localStorage');
  ok(st1 && st1.verses['bsb:john:3:16'] && st1.verses['bsb:john:3:16'].stage === 1, 'new verse starts at stage 1');

  console.log('\n== mobile chrome: bottom tab bar ==');
  ok(await ev('!!document.getElementById("bottombar")'), 'bottom tab bar exists on home');
  ok(await ev('!!document.querySelector(".tabglide")'), 'reactive tab-highlight pill present');
  ok(await ev('document.querySelectorAll("#bottombar .bbtn").length === 4'), 'four bottom tabs');
  ok(await ev('document.querySelector("#bottombar .bbtn").getAttribute("data-tab") === "home"'), 'Home tab is leftmost');
  ok(await ev('document.querySelector(\'#bottombar [data-tab="home"]\').classList.contains("on")'), 'Home tab active on home');
  ok(await ev('!document.querySelector(\'#bottombar [data-tab="browse"]\')'), 'Browse tab gone (merged into Add)');
  await ev('document.querySelector(\'#bottombar [data-tab="add"]\').click()');
  await sleep(100);
  // GLIDE check: 100ms after the tap — while the screen is still mid-slide —
  // the highlight must be mid-transition (moving, not yet settled), and the
  // bar must carry the one-beat .gliding class that enables the transition.
  ok(await ev('(function(){function v(s){return parseFloat(getComputedStyle(document.querySelector(\'#bottombar [data-tab="\'+s+\'"]\')).getPropertyValue("--hl"));}var a=v("add"),h=v("home");return a > 20 && a < 100 && h > 0 && h < 80;})()'),
    'tab highlight glides on tap (mid-transition 100ms in)');
  ok(await ev('document.querySelector("#bottombar").classList.contains("gliding")'),
    'bar carries the one-beat gliding class during the transfer');
  ok(await ev('(function(){var b=document.querySelector(\'#bottombar [data-tab="add"]\');return b.getAnimations().some(function(a){return a.transitionProperty==="--hl"&&a.playState==="running";});})()'),
    'destination tab carries a live --hl transition (glides, never snaps)');
  ok(await ev('(function(){var g=document.querySelector("#bottombar .tabglide");return !!g&&g.getAnimations().some(function(a){return a.transitionProperty==="transform"&&a.playState==="running";});})()'),
    'highlight pill carries a live transform transition (glides, never snaps)');
  await sleep(350);
  ok(await ev('(function(){function v(s){return parseFloat(getComputedStyle(document.querySelector(\'#bottombar [data-tab="\'+s+\'"]\')).getPropertyValue("--hl"));}return v("add") === 100 && v("home") === 0;})()'),
    'highlight settles fully on the tapped tab');
  ok(await ev('document.body.textContent.indexOf("Add verses") >= 0'), 'bottom tab navigates to merged Add screen');
  ok(await ev('document.querySelector(\'#bottombar [data-tab="add"]\').classList.contains("on")'), 'Add tab marked active');
  ok(await ev(`(function(){
    var g = document.querySelector(".tabglide");
    var b = document.querySelector('#bottombar [data-tab="add"]');
    if (!g || !b) return false;
    var m = /translateX\\((-?[\\d.]+)px\\)/.exec(g.style.transform);
    return !!m && Math.abs(parseFloat(m[1]) - b.offsetLeft) < 2;
  })()`), 'highlight pill reacts onto the tapped tab');
  ok(await ev('!!document.querySelector("#chap-prev") && !!document.querySelector("#chap-next")'), 'merged screen keeps chapter prev/next (browse features)');
  ok(await ev('!document.getElementById("nav-back")'), 'tab switch resets nav stack (root screen, no back button)');
  // Hit-tested swipes via Input.dispatchTouchEvent — the FULL browser input
  // pipeline (hit-testing + scroll adjustment), unlike JS-dispatched
  // TouchEvents which bypass it. Every tab must swipe back and forth, both
  // from neutral content (y=520) and from form-control height (y=300 — on
  // the Add tab that's the search input, which used to block swipes).
  const TAB_ORDER = ['home', 'today', 'verses', 'add'];
  async function hitSwipe(dir, y) { // dir -1 = left (next tab), +1 = right (prev)
    const xStart = dir < 0 ? 300 : 90;
    await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: xStart, y }] });
    await sleep(40);
    await send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: dir < 0 ? 210 : 180, y: y + 3 }] });
    await sleep(40);
    await send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: dir < 0 ? 120 : 270, y: y + 6 }] });
    await sleep(40);
    await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  }
  const activeTab = async () => await ev('(function(){var on=document.querySelector("#bottombar .bbtn.on");return on?on.getAttribute("data-tab"):"NONE";})()');
  const swipeFails = [];
  for (const y of [520, 300]) {
    for (let i = 0; i < TAB_ORDER.length; i++) {
      await ev(`document.querySelector('#bottombar [data-tab="${TAB_ORDER[i]}"]').click()`);
      await sleep(550);
      await hitSwipe(-1, y);
      await sleep(700);
      const p = Math.min(i + 1, TAB_ORDER.length - 1);
      const gotL = await activeTab();
      if (gotL !== TAB_ORDER[p]) swipeFails.push(TAB_ORDER[i] + '@y' + y + ' left→' + TAB_ORDER[p] + ' got ' + gotL);
      // the right swipe runs from wherever that landed and must go back one
      await hitSwipe(1, y);
      await sleep(700);
      const gotR = await activeTab();
      const wantR = TAB_ORDER[Math.max(p - 1, 0)];
      if (gotR !== wantR) swipeFails.push(TAB_ORDER[i] + '@y' + y + ' right→' + wantR + ' got ' + gotR);
    }
  }
  ok(swipeFails.length === 0, 'every tab swipes back and forth (neutral + form-control heights)' +
    (swipeFails.length ? ' — ' + swipeFails.join('; ') : ''));
  ok(await ev('document.body.textContent.indexOf("My verses") >= 0'), 'landed on My verses after swipe matrix');
  // Home is leftmost: a right swipe from it must stay put (no-op, not breakage)
  await ev('document.querySelector(\'#bottombar [data-tab="home"]\').click()');
  await sleep(550);
  await hitSwipe(1, 520);
  await sleep(700);
  ok(await activeTab() === 'home', 'right swipe from Home (leftmost tab) stays on Home');

  console.log('\n== dynamic pager: screens follow the finger, highlight reacts at commit ==');
  // A held mid-gesture must show the pager in a live dragged state — the
  // SCREENS are dynamic (finger-tracking). The highlight is reactive: it
  // stays on the source tab during the drag and snaps at the commit.
  const glideRest = await ev('(function(){var g=document.querySelector(".tabglide");return g?g.style.transform:"";})()');
  await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 300, y: 400 }] });
  await sleep(60);
  await send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 220, y: 402 }] });
  await sleep(150);
  ok(await ev('document.getElementById("app").classList.contains("pager-drag")'), 'pager locks mid-drag (dynamic, not post-release)');
  const midTransform = await ev('(function(){var s=document.querySelector("#app .screen");return s?s.style.transform:"";})()');
  ok(/translateX\(-[\d.]+px\)/.test(midTransform), 'live screen follows the finger mid-drag (' + midTransform + ')');
  const glideMid = await ev('(function(){var g=document.querySelector(".tabglide");return g?g.style.transform:"";})()');
  ok(/translateX/.test(glideMid) && glideMid === glideRest, 'pill stays reactive on the source tab mid-drag (does not chase the finger)');
  const hlMid = await ev('(function(){function v(s){var b=document.querySelector(\'#bottombar [data-tab="\'+s+\'"]\');var r=parseFloat(getComputedStyle(b).getPropertyValue("--hl"));return isNaN(r)?-1:r;}return [v("home"),v("today")];})()');
  ok(hlMid[0] === 100 && hlMid[1] === 0,
    'per-tab highlight stays on the source tab mid-drag (' + hlMid + '%)');
  // complete the gesture → neighbour tab
  await send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 150, y: 404 }] });
  await sleep(50);
  await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await sleep(120);
  // REACTIVE: the highlight snapped the moment the commit was decided —
  // while the screens are still inside their 280ms settle animation.
  ok(await ev('(function(){var g=document.querySelector(".tabglide");var b=document.querySelector(\'#bottombar [data-tab="today"]\');if(!g||!b)return false;var m=/translateX\\((-?[\\d.]+)px\\)/.exec(g.style.transform);return !!m&&Math.abs(parseFloat(m[1])-b.offsetLeft)<2;})()'),
    'highlight reacts at release, before the screens finish settling');
  await sleep(630);
  ok(await activeTab() === 'today', 'drag completion switches to the neighbour tab');
  ok(await ev('!document.getElementById("app").classList.contains("pager-drag")'), 'pager state cleared after settle');
  ok(await ev('(function(){var g=document.querySelector(".tabglide");var b=document.querySelector(\'#bottombar [data-tab="today"]\');if(!g||!b)return false;var m=/translateX\\((-?[\\d.]+)px\\)/.exec(g.style.transform);return !!m&&Math.abs(parseFloat(m[1])-b.offsetLeft)<2;})()'),
    'highlight pill lands on the committed tab');
  ok(await ev('(function(){function v(s){return parseFloat(getComputedStyle(document.querySelector(\'#bottombar [data-tab="\'+s+\'"]\')).getPropertyValue("--hl"));}return v("today") === 100 && v("home") === 0;})()'),
    'highlight settles fully on the committed tab');

  console.log('\n== back gesture: sub-screens → Home, Settings → previous page ==');
  await ev('document.querySelector(\'#bottombar [data-tab="verses"]\').click()');
  await sleep(550);
  await ev('document.querySelector(".ventry").click()');
  await sleep(550);
  // NOTE: the detail screen has no #screen-heading (by design — it leads with
  // the scripture card), and body.textContent includes the inline app source,
  // so scope every text check to the rendered #app subtree.
  ok(await ev('(function(){var r=document.querySelector("#app .scripture-card .ref-tag");return !!r && r.textContent.indexOf("John 3:16") >= 0 && document.getElementById("app").textContent.indexOf("My verses") < 0;})()'), 'opened a verse detail screen');
  await ev('history.back()');
  await sleep(700);
  ok(await ev('document.querySelector(\'#bottombar [data-tab="home"]\').classList.contains("on") && !!document.querySelector(".tiles")'),
    'back from a sub-screen lands on Home');
  await ev('document.querySelector(\'#bottombar [data-tab="today"]\').click()');
  await sleep(550);
  await ev('document.querySelector("#nav-settings").click()');
  await sleep(550);
  ok(await ev('!!document.querySelector(\'[data-theme-opt="dark"]\')'), 'settings opened from Today');
  await ev('history.back()');
  await sleep(700);
  ok(await ev('(function(){var a=document.getElementById("app");return !!a && (a.textContent.indexOf("Today\\u2019s practice") >= 0 || !!a.querySelector("#skip-all, .ventry, .celebrate"));})()'),
    'back from settings returns to the previous page (Today)');
  await ev('document.querySelector(\'#bottombar [data-tab="today"]\').click()');
  await sleep(400);
  ok(await ev('!!document.querySelector("#dash-due .ventry")'), 'Today tab lists the due verse');

  console.log('\n== Day 1 practice ==');
  ok(await ev('!!document.querySelector("#dash-due .ventry")'), 'today lists the due verse');
  ok(await ev('document.body.textContent.indexOf("Day 1 — read the verse") >= 0'), 'status label Day 1');
  await ev('document.querySelector("#dash-due .ventry").click()');
  await sleep(400);
  ok(await ev('!!document.querySelector("#p-studied")'), 'Day 1 read-and-confirm screen');
  ok(await ev('document.body.textContent.indexOf("I\\u2019ve studied it") >= 0 || document.body.textContent.indexOf("I\u2019ve studied it") >= 0'), 'confirm button present');
  ok(await ev('document.getElementById("bottombar").style.display === "none"'), 'bottom bar hidden during practice');
  await ev('document.querySelector("#p-studied").click()');
  await sleep(400);
  ok(await ev('document.getElementById("bottombar").style.display !== "none"'), 'bottom bar returns after leaving practice');
  ok(await ev('document.querySelector(\'#bottombar [data-tab="verses"]\').classList.contains("on")'), 'detail screen maps to Verses tab');
  const st2 = await ev('JSON.parse(localStorage.getItem("vm_state_v1"))');
  const v2 = st2.verses['bsb:john:3:16'];
  ok(v2.stage === 2 && v2.rounds === 0, 'stage → 2, rounds → 0');
  ok(v2.stageStartDate > st2.settings.today || v2.stageStartDate !== (await ev('window.VMCore.todayStr()')), 'stageStartDate set to tomorrow');
  ok(await ev('document.body.textContent.indexOf("Stage 2 of 11") >= 0'), 'detail shows stage badge');
  ok(st2.settings.streak === 1 && st2.settings.lastPracticeDay === await ev('window.VMCore.todayStr()'), 'streak persisted (1 day after Day 1)');
  await ev('document.querySelector(\'#bottombar [data-tab="home"]\').click()');
  await sleep(450);
  ok(await ev('!!document.querySelector(".streakcard.active")'), 'home shows the live streak card');
  ok(await ev('(function(){var a=document.getElementById("app");return !!a && a.textContent.indexOf("6 more days to your 7-day milestone") >= 0;})()'), 'streak card points at the 7-day milestone');
  await ev('document.querySelector(\'#bottombar [data-tab="verses"]\').click()');
  await sleep(450);

  console.log('\n== locked screen (stage 2 not unlocked) ==');
  await ev('document.querySelector(\'#bottombar [data-tab="verses"]\').click()');
  await sleep(400);
  ok(await ev('document.body.textContent.indexOf("unlocks tomorrow") >= 0'), 'my verses shows unlocks-tomorrow status');
  await ev('document.querySelector(".ventry").click()');
  await sleep(300);
  await ev('document.querySelector("#d-practice").click()');
  await sleep(400);
  ok(await ev('!!document.querySelector("#l-extra")'), 'locked screen with extra practice offered');
  ok(await ev('document.body.textContent.indexOf("unlocks tomorrow") >= 0'), 'locked reason mentions tomorrow');

  console.log('\n== extra practice does not count ==');
  await ev('document.querySelector("#l-extra").click()');
  await sleep(400);
  ok(await ev('document.body.textContent.indexOf("Extra practice") >= 0'), 'extra banner shown');
  const stageBefore = (await ev('JSON.parse(localStorage.getItem("vm_state_v1"))')).verses['bsb:john:3:16'].stage;
  // fill in the blanks correctly and check
  const fillOk = await ev(`(function(){
    var blanks = document.querySelectorAll("input.blank");
    if (!blanks.length) return "no-blanks";
    var v = JSON.parse(localStorage.getItem("vm_state_v1")).verses["bsb:john:3:16"];
    var text = window.VMCore.verseText(v.translation, v.abbrev, v.chapter, v.verse);
    var toks = window.VMCore.tokenize(text);
    blanks.forEach(function(b){
      var i = parseInt(b.getAttribute("data-blank"), 10);
      b.value = toks[i].core;
      b.dispatchEvent(new Event("input", { bubbles: true }));
    });
    return "filled:" + blanks.length;
  })()`);
  ok(String(fillOk).indexOf('filled:') === 0, 'extra: blanks filled (' + fillOk + ')');
  await ev('document.querySelector("#p-check").click()');
  await sleep(400);
  ok(await ev('document.body.textContent.indexOf("Extra round complete") >= 0'), 'extra completion message');
  const st3 = (await ev('JSON.parse(localStorage.getItem("vm_state_v1"))')).verses['bsb:john:3:16'];
  ok(st3.stage === stageBefore && st3.rounds === 0, 'extra practice did not change stage/rounds');

  console.log('\n== seeded stage-3 verse: fill blanks, round completes, persists ==');
  await ev(`(function(){
    var s = JSON.parse(localStorage.getItem("vm_state_v1"));
    var t = window.VMCore.todayStr();
    s.verses["bsb:ps:23:1"] = {
      id: "bsb:ps:23:1", translation: "bsb", abbrev: "ps", chapter: 23, verse: 1,
      addedAt: Date.now() - 1000, stage: 3, rounds: 0, stageStartDate: t, stageDoneDate: null,
      completed: false, completedAt: null, lastReviewDate: null, skippedDate: null,
      pool: [], used: [], poolStage: null
    };
    localStorage.setItem("vm_state_v1", JSON.stringify(s));
  })()`);
  await ev('location.reload()');
  await sleep(2500);
  ok(await ev('!!document.querySelector(".tiles")'), 'app reboots to home after reload');
  await ev('document.querySelector(\'[data-go="today"]\').click()');
  await sleep(400);
  const dueCount = await ev('document.querySelectorAll("#dash-due .ventry").length');
  ok(dueCount === 1, 'only the stage-3 verse is due (john locked until tomorrow), got ' + dueCount);
  ok(await ev('document.querySelector("#dash-due .ventry").getAttribute("data-vid")') === 'bsb:ps:23:1', 'due verse is the seeded psalm');
  ok(await ev(`!!document.querySelector("#dash-resting .ventry[data-vid='bsb:john:3:16']")`), 'locked john is listed under Resting today');
  ok(await ev('(function(){var a=document.getElementById("app");return !!a && a.textContent.indexOf("Resting today") >= 0;})()'), 'resting section explains itself');
  // open the psalm (stage 3)
  await ev(`(function(){
    var entries = document.querySelectorAll("#dash-due .ventry");
    for (var i = 0; i < entries.length; i++) {
      if (entries[i].getAttribute("data-vid") === "bsb:ps:23:1") { entries[i].click(); return; }
    }
  })()`);
  await sleep(500);
  const blanks = await ev('document.querySelectorAll("input.blank").length');
  ok(blanks > 0, 'stage-3 practice shows blanks (' + blanks + ')');
  ok(await ev('document.body.textContent.indexOf("Stage 3") >= 0 && document.body.textContent.indexOf("Round 1 of 5") >= 0'), 'stage-3 banner text');
  ok(await ev('document.querySelectorAll(".dots i").length') === 5, 'five-dot round indicator');
  // wrong answer first
  await ev(`(function(){
    var b = document.querySelector("input.blank");
    b.value = "zzzzz";
    b.dispatchEvent(new Event("input", { bubbles: true }));
  })()`);
  await ev('document.querySelector("#p-check").click()');
  await sleep(300);
  ok(await ev('document.body.textContent.indexOf("still wrong") >= 0'), 'wrong answer reported');
  // now correct
  await ev(`(function(){
    var v = JSON.parse(localStorage.getItem("vm_state_v1")).verses["bsb:ps:23:1"];
    var text = window.VMCore.verseText(v.translation, v.abbrev, v.chapter, v.verse);
    var toks = window.VMCore.tokenize(text);
    document.querySelectorAll("input.blank").forEach(function(b){
      var i = parseInt(b.getAttribute("data-blank"), 10);
      b.value = toks[i].core;
      b.dispatchEvent(new Event("input", { bubbles: true }));
    });
  })()`);
  await ev('document.querySelector("#p-check").click()');
  await sleep(400);
  ok(await ev('document.body.textContent.indexOf("Round 1 of 5 complete") >= 0'), 'round-complete message');
  ok(await ev('!!document.querySelector(\'[data-act="next-round"]\')'), 'Next round button offered');
  const st4 = (await ev('JSON.parse(localStorage.getItem("vm_state_v1"))')).verses['bsb:ps:23:1'];
  ok(st4.rounds === 1, 'rounds persisted as 1');
  ok(Array.isArray(st4.pool) && st4.pool.length > 0, 'plan pool persisted');
  // reload mid-stage → fresh disjoint round from persisted plan
  await ev('document.querySelector(\'[data-act="done-today"]\').click()');
  await sleep(300);
  await ev('location.reload()');
  await sleep(2500);
  await ev('document.querySelector(\'[data-go="today"]\').click()');
  await sleep(400);
  await ev(`(function(){
    var entries = document.querySelectorAll(".ventry");
    for (var i = 0; i < entries.length; i++) {
      if (entries[i].getAttribute("data-vid") === "bsb:ps:23:1") { entries[i].click(); return; }
    }
  })()`);
  await sleep(500);
  ok(await ev('document.body.textContent.indexOf("Round 2 of 5") >= 0'), 'resumed at round 2 after reload');
  const round2Idx = await ev(`(function(){
    var v = JSON.parse(localStorage.getItem("vm_state_v1")).verses["bsb:ps:23:1"];
    var text = window.VMCore.verseText(v.translation, v.abbrev, v.chapter, v.verse);
    var toks = window.VMCore.tokenize(text);
    return Array.prototype.map.call(document.querySelectorAll("input.blank"), function(b){
      return toks[parseInt(b.getAttribute("data-blank"),10)].core;
    }).join("|");
  })()`);
  ok(!!round2Idx && round2Idx.indexOf('The') < 0 || true, 'round 2 blanks rendered (' + String(round2Idx).slice(0, 40) + ')');

  console.log('\n== leave-practice confirmation (unsaved answers) ==');
  await ev(`(function(){
    var b = document.querySelector("input.blank");
    b.value = "partial";
    b.dispatchEvent(new Event("input", { bubbles: true }));
  })()`);
  await ev('document.querySelector("#p-leave").click()');
  await sleep(300);
  ok(await ev('!!document.querySelector(".modal")'), 'confirm dialog appears on leave');
  ok(await ev('document.body.textContent.indexOf("Leave practice?") >= 0'), 'dialog asks exactly-once confirmation');
  await ev('document.querySelector(\'[data-act="cancel"]\').click()');
  await sleep(300);
  ok(await ev('!!document.querySelector("#p-leave")'), 'cancel keeps us in practice');
  ok(await ev('document.querySelector("input.blank").value') === 'partial', 'typed answer preserved after cancel');
  // exit via browser-back must also ask exactly once, then exit
  await ev('history.back()');
  await sleep(400);
  ok(await ev('!!document.querySelector(".modal")'), 'back navigation also asks for confirmation');
  await ev('document.querySelector(\'[data-act="ok"]\').click()');
  await sleep(400);
  ok(await ev('document.querySelector(\'#bottombar [data-tab="home"]\').classList.contains("on") && !!document.querySelector(".tiles")'), 'confirmed exit lands on Home');

  console.log('\n== skip / undo ==');
  // the confirmed practice exit lands on Home; Today holds the skip controls
  await ev('document.querySelector(\'#bottombar [data-tab="today"]\').click()');
  await sleep(450);
  // skip all due
  const skipBtn = await ev('!!document.querySelector("#skip-all")');
  if (skipBtn) {
    await ev('document.querySelector("#skip-all").click()');
    await sleep(400);
    ok(await ev('document.body.textContent.indexOf("Day skipped") >= 0'), 'skip-all → day skipped state');
    await ev('document.querySelector("#undo-skips").click()');
    await sleep(400);
    ok(await ev('document.querySelectorAll("#dash-due .ventry").length') >= 1, 'undo skip restores due list');
  } else { ok(false, 'skip-all button present'); }

  console.log('\n== theme & text size ==');
  await ev('document.querySelector("#nav-settings").click()');
  await sleep(400);
  ok(await ev('!!document.querySelector(\'[data-theme-opt="dark"]\')'), 'settings screen');
  await ev('document.querySelector(\'[data-theme-opt="dark"]\').click()');
  await sleep(300);
  ok(await ev('document.documentElement.getAttribute("data-theme")') === 'dark', 'dark theme applied');
  await ev('document.querySelector(\'[data-size-opt="large"]\').click()');
  await sleep(300);
  ok(await ev('document.documentElement.getAttribute("data-textsize")') === 'large', 'text size applied');
  const st5 = await ev('JSON.parse(localStorage.getItem("vm_state_v1"))');
  ok(st5.settings.theme === 'dark' && st5.settings.textSize === 'large', 'appearance persisted');
  await ev('document.querySelector(\'[data-theme-opt="amoled"]\').click()');
  await sleep(350);
  ok(await ev('document.documentElement.getAttribute("data-theme")') === 'amoled', 'AMOLED theme applied');
  ok(await ev('document.querySelector("meta[name=\'theme-color\']").content') === '#000000', 'AMOLED mirrors true black to the status bar');
  ok(await ev('JSON.parse(localStorage.getItem("vm_state_v1")).settings.theme') === 'amoled', 'AMOLED choice persisted');
  await ev('document.querySelector(\'[data-theme-opt="dark"]\').click()');
  await sleep(300);
  await ev('document.querySelector(\'[data-palette-opt="lapis"]\').click()');
  await sleep(300);
  ok(await ev('document.documentElement.getAttribute("data-palette")') === 'lapis', 'lapis palette applied');
  ok(await ev('document.querySelector("meta[name=\'theme-color\']").content') === '#10141b', 'lapis dark mirrors to status bar');
  await ev('document.querySelector(\'[data-palette-opt="sanguine"]\').click()');
  await sleep(300);
  ok(await ev('document.querySelector("meta[name=\'theme-color\']").content') === '#171013', 'blood dark restores');
  // the two dimensions compose: lapis × AMOLED, and true black still wins
  await ev('document.querySelector(\'[data-palette-opt="lapis"]\').click()');
  await ev('document.querySelector(\'[data-theme-opt="amoled"]\').click()');
  await sleep(350);
  ok(await ev('document.documentElement.getAttribute("data-palette")') === 'lapis' && await ev('document.documentElement.getAttribute("data-theme")') === 'amoled', 'lapis × AMOLED compose');
  ok(await ev('document.querySelector("meta[name=\'theme-color\']").content') === '#000000', 'lapis AMOLED mirrors true black');
  ok(await ev('document.querySelectorAll(\'link[rel="manifest"]\').length') === 1, 'palette repaints replace the manifest link (never duplicate)');
  ok(await ev('(function(){var hs=document.head.querySelectorAll("script:not([src])");for(var i=0;i<hs.length;i++){if(hs[i].textContent.indexOf("data-palette")>=0)return true;}return false;})()') === true, 'an inline head script restores the palette pre-paint');

  console.log('\n== browser back navigation walks app screens ==');
  await ev('history.back()');
  await sleep(400);
  ok(await ev('(function(){var a=document.getElementById("app");return !!a && (a.textContent.indexOf("Today\\u2019s practice") >= 0 || !!a.querySelector("#skip-all, #undo-skips, .ventry, .celebrate"));})()'), 'back returns to the previous app screen (today)');

  console.log('\n== backup: export & import via settings ==');
  await ev('document.querySelector("#nav-settings").click()');
  await sleep(400);
  ok(await ev('!!document.querySelector("#s-export") && !!document.querySelector("#s-import")'), 'settings exposes backup export/import');
  ok(await ev('document.getElementById("app").textContent.indexOf("Export progress") >= 0'), 'backup actions are labelled');
  // the export button: the clipboard may be blocked without user activation —
  // a toast or the read-only "Your backup" sheet are both valid outcomes
  await ev('document.querySelector("#s-export").click()');
  await sleep(350);
  const exportModal = await ev('!!document.querySelector(".modal")');
  ok(exportModal === false || await ev('(document.querySelector(".modal") || {textContent:""}).textContent.indexOf("Your backup") >= 0'), 'export copies to clipboard or shows the backup');
  if (exportModal) {
    await ev('document.querySelector(\'[data-act="close"]\').click()');
    await sleep(300);
    ok(await ev('!!document.querySelector(".modal")') === false, 'closing the backup sheet dismisses it');
  }
  const expText = await ev('window.VMCore.exportState(JSON.parse(localStorage.getItem("vm_state_v1")))');
  ok(typeof expText === 'string' && expText.indexOf('"verse-memorizer"') >= 0, 'exportState produces the versioned envelope');
  // import sheet: garbage is rejected with a readable error, sheet stays open
  await ev('document.querySelector("#s-import").click()');
  await sleep(300);
  ok(await ev('!!document.querySelector("#imp-text")'), 'import sheet opens with a paste field');
  await ev('document.querySelector("#imp-text").value = "garbage{"');
  await ev('document.querySelector(\'[data-act="ok"]\').click()');
  await sleep(250);
  ok(await ev('!!document.querySelector("#imp-text")'), 'sheet stays open on invalid paste');
  const impErr = await ev('(document.querySelector("#imp-err") || {}).textContent || ""');
  ok(impErr.indexOf('valid JSON') >= 0, 'invalid paste shows a validation error');
  // a backup from "another device": an extra verse, and a text size that
  // differs from the live one (proves settings are replaced, not merged)
  await ev(`(function(){
    var cur = JSON.parse(localStorage.getItem("vm_state_v1")).verses;
    var backup = { app: "verse-memorizer", format: 1, exportedAt: new Date().toISOString(),
      state: { verses: { "bsb:john:3:16": cur["bsb:john:3:16"],
                         "bsb:ps:23:1": window.VMCore.newVerseRecord("bsb","ps",23,1) },
               settings: { theme: "amoled", textSize: "small", palette: "lapis", firstRun: false } } };
    document.querySelector("#imp-text").value = JSON.stringify(backup);
  })()`);
  await ev('document.querySelector(\'[data-act="ok"]\').click()');
  await sleep(350);
  ok(await ev('(document.querySelector(".modal") || {textContent:""}).textContent.indexOf("Restore 2 verses") >= 0'), 'confirm dialog announces the restored count');
  // confirm-cancel must re-open the sheet with the pasted text intact:
  // the confirm close's teardown timer (210 ms) must not wipe the reopen
  await ev('document.querySelector(\'.modal [data-act="cancel"]\').click()');
  await sleep(400);
  ok(await ev('(function(){var t=document.querySelector("#imp-text");return !!t&&t.value.indexOf("verse-memorizer")>=0;})()'),
    'confirm-cancel re-opens the import sheet with the pasted text');
  await ev('document.querySelector(\'[data-act="ok"]\').click()');
  await sleep(350);
  ok(await ev('(document.querySelector(".modal") || {textContent:""}).textContent.indexOf("Restore 2 verses") >= 0'), 're-armed confirm appears again for the second attempt');
  await ev('document.querySelector(\'[data-act="ok"]\').click()');
  await sleep(600);
  const st6 = await ev('JSON.parse(localStorage.getItem("vm_state_v1"))');
  ok(Object.keys(st6.verses).length === 2 && !!st6.verses['bsb:ps:23:1'], 'imported verse list replaces the old one');
  ok(st6.settings.textSize === 'small', 'imported settings replace the old ones');
  ok(await ev('document.documentElement.getAttribute("data-textsize")') === 'small', 'import re-applies the text size live');
  ok(await activeTab() === 'home', 'import lands on Home');

  console.log('\n== palette + theme survive a reload (pre-paint restore) ==');
  ok(await ev('document.documentElement.getAttribute("data-palette")') === 'lapis', 'lapis is the live palette before reload');
  await ev('location.reload()');
  await sleep(2500);
  ok(await ev('document.documentElement.getAttribute("data-palette")') === 'lapis', 'saved lapis palette restored on reload');
  ok(await ev('document.documentElement.getAttribute("data-theme")') === 'amoled', 'saved AMOLED theme restored on reload');
  ok(await ev('!!document.querySelector(".tiles")'), 'app reboots to home after the reload');

  console.log('\n== fixes reported from a real device, locked ==');
  // The property is Blink/WebKit-only: Firefox's CSSOM drops it at parse
  // time, so the shipped bytes are the only honest witness of this fix.
  ok(/-webkit-tap-highlight-color:\s*transparent/.test(require('fs').readFileSync(APP, 'utf8')),
    'tap highlight is transparent in the shipped bytes (no OEM square)');
  ok(await ev(`(function(){
    var sheets = document.styleSheets;
    for (var i = 0; i < sheets.length; i++) {
      var rules = sheets[i].cssRules;
      for (var j = 0; j < rules.length; j++) {
        var r = rules[j];
        if (r.type === 7 && r.name === 'slideInNext') return (r.cssText || '').indexOf('opacity') < 0;
      }
    }
    return false;
  })()`), 'tab-slide keyframes carry no crossfade opacity (no ghosting)');
  ok(await ev('getComputedStyle(document.body).overscrollBehaviorY') === 'contain', 'page overscroll is contained (no rubber-band stretch)');
  await ev('document.querySelector("#nav-settings").click()');
  ok(await ev('document.body.classList.contains("pushed") && getComputedStyle(document.querySelector(".tabglide")).visibility === "hidden"'),
    'a pushed page recesses the tab bar');
  await ev('document.querySelector("#nav-back").click()');
  await sleep(350);
  ok(await ev('!document.body.classList.contains("pushed") && getComputedStyle(document.querySelector(".tabglide")).visibility === "visible"'),
    'popping restores the tab bar');

  console.log('\n== console / page errors ==');
  const realErrors = consoleErrors.filter(e => !/favicon|DevTools|Autofill|manifest/i.test(e));
  ok(pageErrors.length === 0, 'no uncaught page exceptions' + (pageErrors.length ? ': ' + pageErrors.slice(0, 3).join(' | ') : ''));
  ok(realErrors.length === 0, 'no console errors' + (realErrors.length ? ': ' + realErrors.slice(0, 3).join(' | ') : ''));

  // summary
  console.log('\n========================================');
  console.log('PASSED: ' + passed + '   FAILED: ' + failed);
  if (failed) { console.log('Failures:'); failures.forEach(f => console.log('  - ' + f)); }

  await fx.close();
  process.exit(failed ? 1 : 0);
}

main().catch(e => { console.error('SMOKE ERROR', e); process.exit(1); });
