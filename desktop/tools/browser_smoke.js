/**
 * Browser smoke test v4 — drives dist/VerseMemorizer.html in headless Firefox
 * (playwright-core behind the CDP-shaped shim in tools/fx.js) and asserts
 * real user flows end-to-end on the desktop shell:
 *   boot → welcome → dashboard → add via reference search → keyboard
 *   shortcuts → master-detail selection → Day 1 → locked screen → extra
 *   practice (streak recorded) → command palette (verse jump + theme
 *   command) → seeded stage-3 verse → round flow → resume after reload →
 *   leave-practice guard → skip/undo → settings → help → shortcuts dialog
 *   → persistence → no console errors.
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
  // Firefox via the CDP-shaped shim — same send()/ev() contract, no chrome spawn.
  const { openCdp } = require('./fx.js');
  const fx = await openCdp({
    url: 'file:///' + APP.replace(/\\/g, '/'),
    viewport: { width: 1280, height: 900 },
    readyExpr: '!!window.VMCore && !!document.querySelector("#shell")',
  });
  const { send, ev, consoleErrors, pageErrors } = fx;

  // synthetic key press on document (global shortcuts) or on an element selector
  const key = (k, opts) => ev(`(function(){
    var e = new KeyboardEvent("keydown", Object.assign({ key: ${JSON.stringify(k)}, bubbles: true, cancelable: true }, ${JSON.stringify(opts || {})}));
    document.dispatchEvent(e);
    return document.querySelector("#screen-heading").textContent;
  })()`);
  const heading = () => ev('document.querySelector("#screen-heading").textContent');
  const bodyHas = s => ev('document.body.textContent.indexOf(' + JSON.stringify(s) + ') >= 0');

  await send('Runtime.enable', {});
  await send('Page.enable', {});
  await sleep(2500); // let the 8MB page parse & boot

  console.log('\n== boot & shell ==');
  ok(await ev('!!window.VMCore'), 'VMCore loaded');
  ok(await ev('!!(window.BIBLE_DATA && window.BIBLE_DATA.bsb && window.BIBLE_DATA.web)'), 'BIBLE_DATA embedded');
  ok(await ev('window.BIBLE_DATA.bsb.length === 66 && window.BIBLE_DATA.web.length === 66'), '66 books both translations');
  ok(await ev('!!document.querySelector("#shell")'), 'desktop shell rendered');
  ok(await ev('document.querySelectorAll(".navitem").length') === 5, 'sidebar has 5 nav items');
  ok(await ev('!!document.querySelector("#cmd-btn") && !!document.querySelector("#theme-cycle")'), 'sidebar foot controls present');
  ok(await ev('!!document.querySelector("#w-start")'), 'welcome screen shown on first run');
  ok(await ev('document.documentElement.getAttribute("data-theme")') !== null, 'theme attribute applied');
  ok(await bodyHas('Start your streak'), 'streak chip shows empty state');

  console.log('\n== welcome → dashboard ==');
  await ev('document.querySelector("#w-start").click()');
  await sleep(400);
  ok(await ev('!!document.querySelector(".dash")'), 'dashboard rendered after start');
  ok(await heading() === 'Today', 'topbar heading is Today');
  ok(await bodyHas('No verses yet'), 'empty-state copy on dashboard');
  ok(await ev('!!document.querySelector("#nav-due") && document.querySelector("#nav-due").hidden'), 'due badge hidden with no verses');

  console.log('\n== add a verse via reference search ==');
  await ev('document.querySelector(\'#nav-add\').click()');
  await sleep(400);
  ok(await heading() === 'Add a verse', 'add screen via sidebar');
  ok(await ev('!!document.querySelector("#ref-search") && !!document.querySelector(".add-side")'), 'add screen + sticky summary panel');
  await ev('document.querySelector("#ref-search").value = "John 3:16"; document.querySelector("#ref-go").click()');
  await sleep(400);
  ok(await bodyHas('Found John 3:16'), 'reference search reports found verse');
  ok(await ev('!!document.querySelector(".checkrow input:checked")'), 'matching verse checked in list');
  ok(await ev('document.querySelector("#sel-count").textContent') === '1', 'selection count updated');
  await ev('document.querySelector("#add-confirm").click()');
  await sleep(400);
  ok(await ev('!!document.querySelector(".dash")'), 'back to dashboard after confirm');
  ok(await ev('document.querySelector("#nav-due").textContent') === '1', 'nav due badge shows 1');
  const st1 = await ev('JSON.parse(localStorage.getItem("vm_state_v1"))');
  ok(st1 && st1.verses && st1.verses['bsb:john:3:16'], 'verse persisted to localStorage');
  ok(st1 && st1.verses['bsb:john:3:16'] && st1.verses['bsb:john:3:16'].stage === 1, 'new verse starts at stage 1');
  ok(st1 && st1.settings.firstRun === false, 'firstRun cleared');

  console.log('\n== keyboard shortcuts & master-detail ==');
  await key('v');
  await sleep(400);
  ok(await heading() === 'My verses', 'V opens My verses');
  ok(await ev('!!document.querySelector("#verse-filter") && !!document.querySelector("#md-pane")'), 'master-detail layout rendered');
  ok(await ev('!!document.querySelector(".md-hint")'), 'unselected state shows a hint pane');
  await ev('document.querySelector("#md-entries .ventry").click()');
  await sleep(400);
  ok(await ev('!!document.querySelector("#md-pane-inner #d-practice")'), 'row click opens the detail pane');
  ok(await ev('!!document.querySelector(".ventry.sel")'), 'selected row is highlighted');
  await ev('document.querySelector("#verse-filter").focus()');
  await key('/');
  await sleep(200);
  ok(await ev('document.activeElement && document.activeElement.id') === 'verse-filter', 'slash focuses the verse filter');
  await key('t');
  await sleep(400);
  ok(await heading() === 'Today', 'T returns to Today');

  console.log('\n== Day 1 practice ==');
  ok(await ev('!!document.querySelector("#dash-due .ventry")'), 'dashboard lists the due verse');
  ok(await bodyHas('Day 1 — read the verse'), 'status label Day 1');
  await ev('document.querySelector("#dash-due .ventry").click()');
  await sleep(400);
  ok(await ev('!!document.querySelector("#p-studied")'), 'Day 1 read-and-confirm screen');
  ok(await bodyHas('I\u2019ve studied it'), 'confirm button present');
  await ev('document.querySelector("#p-studied").click()');
  await sleep(400);
  const st2 = await ev('JSON.parse(localStorage.getItem("vm_state_v1"))');
  const v2 = st2.verses['bsb:john:3:16'];
  ok(v2.stage === 2 && v2.rounds === 0, 'stage → 2, rounds → 0');
  ok(v2.stageStartDate !== (await ev('window.VMCore.todayStr()')), 'stageStartDate set to tomorrow');
  ok(await heading() === 'My verses', 'Day 1 lands on My verses with the verse selected');
  ok(await bodyHas('Stage 2 of 11'), 'detail pane shows stage badge');
  ok(await ev('!!document.querySelector(".streak.active")') && await bodyHas('1-day streak'), 'streak chip live after first practice');
  ok(st2.settings.streak === 1 && st2.settings.lastPracticeDay === await ev('window.VMCore.todayStr()'), 'streak persisted (1 day)');

  console.log('\n== locked screen (stage 2 not unlocked) ==');
  ok(await bodyHas('unlocks tomorrow'), 'detail shows unlocks-tomorrow status');
  ok(await bodyHas('Done today'), 'locked detail offers Done today');
  await ev('document.querySelector("#d-practice").click()');
  await sleep(400);
  ok(await ev('!!document.querySelector("#l-extra")'), 'locked screen with extra practice offered');
  ok(await bodyHas('unlocks tomorrow'), 'locked reason mentions tomorrow');

  console.log('\n== extra practice does not count ==');
  await ev('document.querySelector("#l-extra").click()');
  await sleep(400);
  ok(await bodyHas('Extra practice'), 'extra banner shown');
  const stageBefore = (await ev('JSON.parse(localStorage.getItem("vm_state_v1"))')).verses['bsb:john:3:16'].stage;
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
  ok(await bodyHas('Extra round complete'), 'extra completion message');
  const st3 = (await ev('JSON.parse(localStorage.getItem("vm_state_v1"))')).verses['bsb:john:3:16'];
  ok(st3.stage === stageBefore && st3.rounds === 0, 'extra practice did not change stage/rounds');

  console.log('\n== command palette ==');
  await key('k', { ctrlKey: true });
  await sleep(300);
  ok(await ev('!!document.querySelector("#palette-root.open")'), 'Ctrl+K opens the palette');
  ok(await ev('document.activeElement && document.activeElement.id') === 'pal-input', 'palette input focused');
  ok(await ev('document.querySelectorAll(".pal-item").length') > 0, 'palette lists default items');
  await ev('document.querySelector("#pal-input").value = "john 3:16"; document.querySelector("#pal-input").dispatchEvent(new Event("input", { bubbles: true }))');
  await sleep(250);
  ok(await bodyHas('Open John 3:16 (BSB)'), 'palette offers the saved verse for a typed reference');
  await ev('document.querySelector("#pal-input").dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }))');
  await sleep(400);
  ok(await ev('!!document.querySelector("#palette-root.open")') === false, 'palette closes after running an item');
  ok(await heading() === 'My verses', 'palette jumps to My verses');
  ok(await ev('!!document.querySelector("#md-pane-inner")') && await bodyHas('John 3:16'), 'the saved verse is selected in the pane');
  await key('k', { ctrlKey: true });
  await sleep(300);
  await ev('document.querySelector("#pal-input").value = "use light"; document.querySelector("#pal-input").dispatchEvent(new Event("input", { bubbles: true }))');
  await sleep(250);
  await ev('document.querySelector("#pal-input").dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }))');
  await sleep(400);
  ok(await ev('document.documentElement.getAttribute("data-theme")') === 'light', 'palette theme command applies light theme');
  ok((await ev('JSON.parse(localStorage.getItem("vm_state_v1"))')).settings.theme === 'light', 'palette theme command persists');
  // the palette must be discoverable by search — the cue that lives outside Settings
  await ev('document.querySelector("#pal-input").value = "lapis"; document.querySelector("#pal-input").dispatchEvent(new Event("input", { bubbles: true }))');
  await sleep(250);
  ok(await ev('(function(){var it=document.querySelectorAll(".pal-item");for(var i=0;i<it.length;i++){if(/lapis/i.test(it[i].textContent))return true;}return false;})()') === true, 'searching "lapis" surfaces the palette command');
  await ev('document.querySelector("#pal-input").dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }))');
  await sleep(400);
  ok(await ev('document.documentElement.getAttribute("data-palette")') === 'lapis', 'Enter on the Lapis command switches the palette');
  // palette opens on the sidebar button too, and Esc closes it
  await ev('document.querySelector("#cmd-btn").click()');
  await sleep(300);
  ok(await ev('!!document.querySelector("#palette-root.open")'), 'sidebar command button opens the palette');
  await key('Escape');
  await sleep(250);
  ok(await ev('!!document.querySelector("#palette-root.open")') === false, 'Esc closes the palette');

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
  ok(await ev('!!document.querySelector(".dash")'), 'app reboots to the dashboard after reload');
  ok(await ev('document.querySelectorAll("#dash-due .ventry").length') === 1, 'only the stage-3 verse is due (john locked until tomorrow), got ' + await ev('document.querySelectorAll("#dash-due .ventry").length'));
  ok(await ev('document.querySelector("#dash-due .ventry").getAttribute("data-vid")') === 'bsb:ps:23:1', 'due verse is the seeded psalm');
  ok(await ev(`!!document.querySelector("#dash-resting .ventry[data-vid='bsb:john:3:16']")`), 'locked john is listed under Resting today');
  ok(await bodyHas('Resting today'), 'resting section explains itself');
  await ev('document.querySelector("#dash-due .ventry").click()');
  await sleep(500);
  const blanks = await ev('document.querySelectorAll("input.blank").length');
  ok(blanks > 0, 'stage-3 practice shows blanks (' + blanks + ')');
  ok(await bodyHas('Stage 3') && await bodyHas('Round 1 of 5'), 'stage-3 banner text');
  ok(await ev('document.querySelectorAll(".dots i").length') === 5, 'five-dot round indicator');
  // wrong answer first
  await ev(`(function(){
    var b = document.querySelector("input.blank");
    b.value = "zzzzz";
    b.dispatchEvent(new Event("input", { bubbles: true }));
  })()`);
  await ev('document.querySelector("#p-check").click()');
  await sleep(300);
  ok(await bodyHas('still wrong'), 'wrong answer reported');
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
  ok(await bodyHas('Round 1 of 5 complete'), 'round-complete message');
  ok(await ev('!!document.querySelector(\'[data-act="next-round"]\')'), 'Next round button offered');
  const st4 = (await ev('JSON.parse(localStorage.getItem("vm_state_v1"))')).verses['bsb:ps:23:1'];
  ok(st4.rounds === 1, 'rounds persisted as 1');
  ok(Array.isArray(st4.pool) && st4.pool.length > 0, 'plan pool persisted');
  // reload mid-stage → fresh disjoint round from persisted plan
  await ev('document.querySelector(\'[data-act="done-today"]\').click()');
  await sleep(300);
  await ev('location.reload()');
  await sleep(2500);
  await ev('document.querySelector("#dash-due .ventry").click()');
  await sleep(500);
  ok(await bodyHas('Round 2 of 5'), 'resumed at round 2 after reload');

  console.log('\n== leave-practice confirmation (unsaved answers) ==');
  await ev(`(function(){
    var b = document.querySelector("input.blank");
    b.value = "partial";
    b.dispatchEvent(new Event("input", { bubbles: true }));
  })()`);
  await ev('document.querySelector("#p-leave").click()');
  await sleep(300);
  ok(await ev('!!document.querySelector(".modal")'), 'confirm dialog appears on leave');
  ok(await bodyHas('Leave practice?'), 'dialog asks exactly-once confirmation');
  await ev('document.querySelector(\'[data-act="cancel"]\').click()');
  await sleep(300);
  ok(await ev('!!document.querySelector("#p-leave")'), 'cancel keeps us in practice');
  ok(await ev('document.querySelector("input.blank").value') === 'partial', 'typed answer preserved after cancel');
  // Esc must also guard (desktop keyboard-first behavior)
  await key('Escape');
  await sleep(300);
  ok(await ev('!!document.querySelector(".modal")'), 'Esc on practice also asks for confirmation');
  // exit via browser-back must ask exactly once, then exit
  await ev('history.back()');
  await sleep(400);
  ok(await ev('!!document.querySelector(".modal")'), 'back navigation also asks for confirmation');
  await ev('document.querySelector(\'[data-act="ok"]\').click()');
  await sleep(400);
  ok(await heading() === 'Today', 'confirmed exit lands on Today');

  console.log('\n== skip / undo ==');
  await sleep(200);
  const skipBtn = await ev('!!document.querySelector("#skip-all")');
  if (skipBtn) {
    await ev('document.querySelector("#skip-all").click()');
    await sleep(400);
    ok(await bodyHas('Day skipped'), 'skip-all → day skipped state');
    await ev('document.querySelector("#undo-skips").click()');
    await sleep(400);
    ok(await ev('document.querySelectorAll("#dash-due .ventry").length') >= 1, 'undo skip restores due list');
  } else { ok(false, 'skip-all button present'); }

  console.log('\n== theme & text size via settings ==');
  await key('s');
  await sleep(400);
  ok(await heading() === 'Settings & help', 'S opens settings');
  ok(await ev('!!document.querySelector(\'[data-theme-opt="dark"]\')'), 'settings screen rendered');
  await ev('document.querySelector(\'[data-theme-opt="dark"]\').click()');
  await sleep(300);
  ok(await ev('document.documentElement.getAttribute("data-theme")') === 'dark', 'dark theme applied');
  await ev('document.querySelector(\'[data-size-opt="large"]\').click()');
  await sleep(300);
  ok(await ev('document.documentElement.getAttribute("data-textsize")') === 'large', 'text size applied');
  const st5 = await ev('JSON.parse(localStorage.getItem("vm_state_v1"))');
  ok(st5.settings.theme === 'dark' && st5.settings.textSize === 'large', 'appearance persisted');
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
  ok(await bodyHas('Reset'), 'settings exposes reset + streak info');

  console.log('\n== help & shortcuts dialog ==');
  await key('h');
  await sleep(400);
  ok(await heading() === 'How it works', 'H opens help');
  ok(await bodyHas('Day 12+ — daily review'), 'help explains the method');
  await key('?');
  await sleep(300);
  ok(await ev('!!document.querySelector(".modal")') && await bodyHas('Keyboard shortcuts'), 'question-mark opens the shortcuts dialog');
  await key('Escape');
  await sleep(250);
  ok(await ev('!!document.querySelector(".modal")') === false, 'Esc closes the shortcuts dialog');

  console.log('\n== browser back navigation walks app screens ==');
  await ev('history.back()');
  await sleep(400);
  ok(await heading() === 'Settings & help', 'back returns to the previous app screen (settings)');

  console.log('\n== backup: export & import via settings ==');
  ok(await ev('!!document.querySelector("#s-export") && !!document.querySelector("#s-import")'), 'settings exposes backup export/import');
  ok(await bodyHas('Backup'), 'backup section is labelled');
  // the export button: the clipboard may be blocked without user activation —
  // a toast or the read-only "Your backup" modal are both valid outcomes
  await ev('document.querySelector("#s-export").click()');
  await sleep(350);
  const exportModal = await ev('!!document.querySelector(".modal")');
  ok(exportModal === false || await bodyHas('Your backup'), 'export copies to clipboard or shows the backup');
  if (exportModal) {
    await key('Escape');
    await sleep(300);
    ok(await ev('!!document.querySelector(".modal")') === false, 'Esc closes the backup modal');
  }
  const expText = await ev('window.VMCore.exportState(JSON.parse(localStorage.getItem("vm_state_v1")))');
  ok(typeof expText === 'string' && expText.indexOf('"verse-memorizer"') >= 0, 'exportState produces the versioned envelope');
  // import dialog: garbage is rejected with a readable error, dialog stays open
  await ev('document.querySelector("#s-import").click()');
  await sleep(300);
  ok(await ev('!!document.querySelector("#imp-text")'), 'import dialog opens with a paste field');
  await ev('document.querySelector("#imp-text").value = "garbage{"');
  await ev('document.querySelector(\'[data-act="ok"]\').click()');
  await sleep(250);
  ok(await ev('!!document.querySelector("#imp-text")'), 'dialog stays open on invalid paste');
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
  await sleep(300);
  ok(await bodyHas('Restore 2 verses'), 'confirm dialog announces the restored count');
  // confirm-cancel must re-open the sheet with the pasted text intact:
  // the confirm close's teardown timer (185 ms) must not wipe the reopen
  await ev('document.querySelector(\'.modal [data-act="cancel"]\').click()');
  await sleep(400);
  ok(await ev('(function(){var t=document.querySelector("#imp-text");return !!t&&t.value.indexOf("verse-memorizer")>=0;})()'),
    'confirm-cancel re-opens the import sheet with the pasted text');
  await ev('document.querySelector(\'[data-act="ok"]\').click()');
  await sleep(300);
  ok(await bodyHas('Restore 2 verses'), 're-armed confirm appears again for the second attempt');
  await ev('document.querySelector(\'[data-act="ok"]\').click()');
  await sleep(500);
  const st6 = await ev('JSON.parse(localStorage.getItem("vm_state_v1"))');
  ok(Object.keys(st6.verses).length === 2 && !!st6.verses['bsb:ps:23:1'], 'imported verse list replaces the old one');
  ok(st6.settings.textSize === 'small', 'imported settings replace the old ones');
  ok(await ev('document.documentElement.getAttribute("data-textsize")') === 'small', 'import re-applies the text size live');
  ok(await heading() === 'Today', 'import lands on Today');

  console.log('\n== palette + theme survive a reload (pre-paint restore) ==');
  ok(await ev('document.documentElement.getAttribute("data-palette")') === 'lapis', 'lapis is the live palette before reload');
  await ev('location.reload()');
  await sleep(2500);
  ok(await ev('document.documentElement.getAttribute("data-palette")') === 'lapis', 'saved lapis palette restored on reload');
  ok(await ev('document.documentElement.getAttribute("data-theme")') === 'amoled', 'saved AMOLED theme restored on reload');
  ok(await ev('!!document.querySelector(".dash")'), 'app reboots to the dashboard after the reload');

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
