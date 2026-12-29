/**
 * Animation audit (mobile) — drives dist/VerseMemorizer.html in headless
 * Chrome over CDP at a 390×844 phone viewport and captures EVERY
 * animation/transition frame-by-frame.
 *
 * Method: trigger the motion, grab the live Web Animations objects via
 * document.getAnimations(), pause them, then scrub currentTime across the
 * full duration in N steps, screenshotting each step. This is deterministic
 * (no reliance on screencast fps) and shows exactly what the user sees.
 *
 * Outputs: tools/anim-shots/<scenario>/frame-XXX.png  (+ a findings JSON)
 *
 * Usage: node tools/anim_check.js
 */
'use strict';
const { spawn } = require('child_process');
const path = require('path');
const fs = require('fs');
const os = require('os');

const ROOT = path.resolve(__dirname, '..');
const APP = path.join(ROOT, 'dist', 'VerseMemorizer.html');
const OUT = path.join(ROOT, 'tools', 'anim-shots');
const CHROME = process.env.CHROME_PATH || (process.platform === 'win32' ? 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe' : '/usr/bin/google-chrome');
const PORT = 9349;
const STEPS = 9; // intermediate frames across each animation duration

let passed = 0, failed = 0;
const findings = [];
function ok(cond, label) {
  if (cond) { passed++; console.log('  ok  ' + label); }
  else { failed++; findings.push(label); console.log('  FAIL ' + label); }
}
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function main() {
  if (!fs.existsSync(APP)) { console.error('Build first: node tools/build.js'); process.exit(1); }
  fs.rmSync(OUT, { recursive: true, force: true });
  fs.mkdirSync(OUT, { recursive: true });

  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'vm-anim-m-'));
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--remote-debugging-port=' + PORT,
    '--user-data-dir=' + profile,
    '--window-size=390,844',
    '--allow-file-access-from-files',
    'file:///' + APP.replace(/\\/g, '/'),
  ], { stdio: 'ignore' });

  let page = null;
  for (let i = 0; i < 60 && !page; i++) {
    await sleep(500);
    try {
      const t = await (await fetch('http://127.0.0.1:' + PORT + '/json')).json();
      page = t.find(x => x.type === 'page');
    } catch (e) {}
  }
  if (!page) { console.error('Chrome did not start.'); chrome.kill(); process.exit(1); }

  const ws = new WebSocket(page.webSocketDebuggerUrl);
  let msgId = 0;
  const pending = new Map();
  ws.addEventListener('message', ev => {
    const m = JSON.parse(ev.data);
    if (m.id && pending.has(m.id)) { const { resolve } = pending.get(m.id); pending.delete(m.id); resolve(m); }
  });
  function send(method, params) {
    return new Promise(resolve => {
      const id = ++msgId;
      pending.set(id, { resolve });
      ws.send(JSON.stringify({ id, method, params: params || {} }));
    });
  }
  async function ev(expression) {
    const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (r.result && r.result.exceptionDetails) {
      return { __error: r.result.exceptionDetails.exception ? (r.result.exceptionDetails.exception.description || 'err') : 'err' };
    }
    return r.result && r.result.result ? r.result.result.value : undefined;
  }
  let shotN = 0;
  async function shot(dir) {
    shotN++;
    const r = await send('Page.captureScreenshot', { format: 'png' });
    if (r.result && r.result.data) {
      fs.writeFileSync(path.join(OUT, dir, 'frame-' + String(shotN).padStart(3, '0') + '.png'), Buffer.from(r.result.data, 'base64'));
    }
  }

  await new Promise(resolve => ws.addEventListener('open', resolve));
  await send('Runtime.enable', {});
  await send('Page.enable', {});
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  await sleep(2500);

  // ------------------------------------------------------------- helpers
  // Pause every running animation/transition and report what is live.
  const freeze = () => ev(`(function(){
    window.__A = document.getAnimations().filter(function(a){
      try { return a.playState === 'running' || a.playState === 'idle' && a.effect && a.effect.getTiming().iterations === Infinity; }
      catch(e){ return false; }
    });
    window.__A.forEach(function(a){ try { a.pause(); } catch(e){} });
    return window.__A.map(function(a){
      var t = a.effect ? a.effect.getTiming() : {};
      return {
        kind: a.constructor.name,
        name: a.animationName || a.transitionProperty || '?',
        dur: (typeof t.duration === 'number' ? t.duration : 0),
        target: a.effect && a.effect.target ? (a.effect.target.className || a.effect.target.tagName || '?').toString().slice(0, 40) : '?'
      };
    });
  })()`);
  // Scrub all frozen animations to fraction f of their (max) duration.
  const scrubTo = f => ev(`(function(){
    var max = 0;
    window.__A.forEach(function(a){ try { var t = a.effect.getTiming(); max = Math.max(max, typeof t.duration === 'number' ? t.duration : 0); } catch(e){} });
    window.__A.forEach(function(a){ try { a.currentTime = max * ${f}; } catch(e){} });
    return max;
  })()`);
  async function captureScenario(name, trigger) {
    const dir = String(fs.readdirSync(OUT).length + 1).padStart(2, '0') + '-' + name;
    fs.mkdirSync(path.join(OUT, dir), { recursive: true });
    const found = await trigger(); // returns array of animation descriptors
    if (!found || found.__error) { ok(false, name + ': trigger error ' + (found && found.__error)); return []; }
    ok(found.length > 0, name + ': animation live (' + found.map(a => a.name + '@' + a.target).join(', ') + ')');
    for (let i = 0; i <= STEPS; i++) {
      await scrubTo(i / STEPS);
      await sleep(60); // let the compositor paint the scrubbed frame
      await shot(dir);
    }
    return found;
  }
  const closeTop = () => ev(`(function(){
    var mr = document.getElementById('modal-root'); if (mr && mr.classList.contains('open')) { var x = mr.querySelector('[data-act="cancel"]'); if (x) x.click(); }
    var t = document.querySelector('.toast'); if (t && t.parentNode) t.parentNode.removeChild(t);
    return true;
  })()`);

  // Seed a realistic state so screens have content: two due verses
  // (john stage 2 mid-stage, psalm stage 3 fresh) + a live streak.
  await ev(`(function(){
    var t = window.VMCore.todayStr();
    var s = {
      verses: {
        "bsb:john:3:16": { id:"bsb:john:3:16", translation:"bsb", abbrev:"john", chapter:3, verse:16,
          addedAt: Date.now()-300000, stage:2, rounds:1, stageStartDate:t, stageDoneDate:null,
          completed:false, completedAt:null, lastReviewDate:null, skippedDate:null,
          pool:[3,7,11,15,19,22], used:[0,1,2], poolStage:2 },
        "bsb:ps:23:1": { id:"bsb:ps:23:1", translation:"bsb", abbrev:"ps", chapter:23, verse:1,
          addedAt: Date.now()-200000, stage:3, rounds:0, stageStartDate:t, stageDoneDate:null,
          completed:false, completedAt:null, lastReviewDate:null, skippedDate:null, pool:[], used:[], poolStage:null }
      },
      settings: { theme:"light", textSize:"normal", notifEnabled:false, notifHour:7, notifMin:0,
        lastNotifiedDate:null, firstRun:false, streak:3, lastPracticeDay:window.VMCore.addDays(t,-1) }
    };
    localStorage.setItem("vm_state_v1", JSON.stringify(s));
  })()`);
  await ev('location.reload()');
  await sleep(2500);

  console.log('\n== 1. tab slide-in (slideInNext + leaving slideOut + highlight glide) ==');
  await captureScenario('tab-slide-in', async () => {
    await ev('document.querySelector(\'#bottombar [data-tab="today"]\').click()');
    const found = await freeze();
    // the committed tab change must carry the one-beat glide: the pill's
    // transform and every tab's --hl intensity transition as one piece.
    const names = (found || []).map(a => a.name);
    ok(names.indexOf('transform') >= 0 && names.indexOf('--hl') >= 0,
      'tab highlight glides with the transfer (transform + --hl transitions live)');
    ok(await ev('document.querySelector("#bottombar").classList.contains("gliding")'),
      'one-beat gliding class present during the transfer');
    return found;
  });

  console.log('\n== 2. tab slide-back (slideInPrev) ==');
  await captureScenario('tab-slide-back', async () => {
    await ev('document.querySelector(\'#bottombar [data-tab="home"]\').click()');
    return freeze();
  });

  console.log('\n== 3. toast in (toastIn via skip-all) ==');
  await captureScenario('toast-in', async () => {
    await ev('document.querySelector(\'#bottombar [data-tab="today"]\').click()');
    await sleep(500);
    await ev('document.querySelector("#skip-all").click()');
    await sleep(60); // catch the toast entrance mid-flight
    return freeze();
  });

  console.log('\n== 4. toast out (toastOut) ==');
  await captureScenario('toast-out', async () => {
    await ev(`(function(){
      var t = document.querySelector(".toast");
      if (!t) return { __error: "no toast visible" };
      t.classList.add("out");
      return true;
    })()`);
    await sleep(30);
    return freeze();
  });
  // restore: undo the skips so later scenarios see the due list
  await ev('document.querySelector("#undo-skips") && document.querySelector("#undo-skips").click()');
  await sleep(450);
  await closeTop();
  await sleep(250);

  console.log('\n== 5. confirm sheet in (sheetIn — bottom sheet on phones) ==');
  await captureScenario('sheet-in', async () => {
    await ev('document.querySelector("#nav-settings").click()');
    await sleep(500);
    await ev('document.querySelector("#s-reset").click()');
    return freeze();
  });

  console.log('\n== 5b. confirm sheet out (sheetOut + backdrop fadeOut) ==');
  await captureScenario('sheet-out', async () => {
    await ev('document.querySelector(\'#modal-root [data-act="cancel"]\').click()');
    return freeze();
  });
  await closeTop();
  await sleep(350);

  console.log('\n== 6. round-dot entrance (staggered dotIn pop-in) ==');
  await captureScenario('dots-in', async () => {
    await ev('document.querySelector(\'#bottombar [data-tab="verses"]\').click()');
    await sleep(500);
    await ev('document.querySelector(\'.ventry[data-vid="bsb:ps:23:1"]\').click()');
    await sleep(450);
    await ev('document.querySelector("#d-practice").click()');
    await sleep(120); // freeze DURING the staggered entrance
    return freeze();
  });

  console.log('\n== 7. round-dot completion transition (.dots i → done) ==');
  await captureScenario('dots-done', async () => {
    return ev(`(function(){
      // pick a dot that is NOT the current one — .done must override .now (specificity order)
      var dots = document.querySelectorAll(".dots i");
      var d = null;
      for (var i = 0; i < dots.length; i++) { if (!dots[i].classList.contains("now")) { d = dots[i]; break; } }
      if (!d) return { __error: "no non-now dot found" };
      d.classList.add("done"); // background transition starts
      return true;
    })()`).then(() => freeze());
  });

  console.log('\n== 8. wrong-answer shake (.blank.wrong shake keyframes) ==');
  await captureScenario('shake-wrong', async () => {
    await ev(`(function(){
      var b = document.querySelector("input.blank");
      if (!b) return { __error: "no blanks on practice screen" };
      b.value = "zzzzz"; b.dispatchEvent(new Event("input", { bubbles: true }));
      return true;
    })()`);
    await ev('document.querySelector("#p-check").click()');
    await sleep(120); // re-render happens, .wrong + shake start
    return freeze();
  });
  // leave practice (guard sheet may appear — answers are filled/wrong)
  await ev('document.querySelector("#p-leave").click()');
  await sleep(350);
  await ev('document.querySelector(\'[data-act="ok"]\') && document.querySelector(\'[data-act="ok"]\').click()');
  await sleep(450);
  await closeTop();
  await sleep(250);

  console.log('\n== 9. progress-bar width transition (.pbar > i) ==');
  await captureScenario('pbar-transition', async () => {
    await ev('document.querySelector(\'#bottombar [data-tab="verses"]\').click()');
    await sleep(850); // let the pbarFill entrance (.6s) finish so the mutation starts a real transition
    return ev(`(function(){
      var i = document.querySelector(".pbar > i");
      if (!i) return { __error: "no .pbar > i on verses screen" };
      i.style.width = "63%"; // mutate → width transition starts
      return true;
    })()`).then(() => freeze());
  });

  console.log('\n== 9b. progress-bar fill-in entrance (pbarFill on render) ==');
  await captureScenario('pbar-fill', async () => {
    await ev('document.querySelector(\'#bottombar [data-tab="home"]\').click()');
    await sleep(450);
    await ev('document.querySelector(\'#bottombar [data-tab="verses"]\').click()');
    await sleep(60); // catch the entrance animation mid-flight
    return freeze();
  });

  console.log('\n== 10. streak card pop (streakPop on activation) ==');
  await captureScenario('streak-pop', async () => {
    await ev('document.querySelector(\'#bottombar [data-tab="home"]\').click()');
    await sleep(500);
    return ev(`(function(){
      var card = document.querySelector(".streakcard");
      if (!card) return { __error: "no streak card" };
      card.classList.remove("pop");
      void card.offsetWidth; // flush so re-adding restarts the animation
      card.classList.add("pop");
      return true;
    })()`).then(() => freeze());
  });

  console.log('\n== 11. theme crossfade (theming colour transitions) ==');
  await captureScenario('theme-crossfade', async () => {
    await ev('document.querySelector("#nav-settings").click()');
    await sleep(500);
    await ev('document.querySelector(\'[data-theme-opt="dark"]\').click()');
    return freeze();
  });
  await sleep(500);

  console.log('\n== 12. keyboard focus ring (focusRing animation via real Tab) ==');
  await captureScenario('focus-ring', async () => {
    // a REAL key event so :focus-visible engages (programmatic .focus() would not)
    await send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9, nativeVirtualKeyCode: 9 });
    await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9, nativeVirtualKeyCode: 9 });
    await sleep(20);
    return freeze();
  });

  console.log('\n== 13. prefers-reduced-motion guard ==');
  {
    await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
    await ev('location.reload()');
    await sleep(2500);
    await ev('document.querySelector(\'#bottombar [data-tab="today"]\').click()');
    await sleep(80);
    const dur = await ev(`(function(){
      var s = document.querySelector(".screen");
      if (!s) return "no-screen";
      return getComputedStyle(s).animationDuration;
    })()`);
    // Chrome serialises .01ms as "1e-05s" — parse to milliseconds either way
    let ms = NaN;
    if (dur && /ms$/.test(dur)) ms = parseFloat(dur);
    else if (dur && /s$/.test(dur)) ms = parseFloat(dur) * 1000;
    ok(!isNaN(ms) && ms <= 0.05, 'reduced-motion collapses screen transitions to ~0 (got ' + dur + ')');
    // and the staggered dot entrance must not leave dots invisible (delay forced to 0)
    await ev('document.querySelector(\'#bottombar [data-tab="verses"]\').click()');
    await sleep(300);
    await ev('document.querySelector(\'.ventry[data-vid="bsb:ps:23:1"]\').click()');
    await sleep(400);
    await ev('document.querySelector("#d-practice").click()');
    await sleep(300);
    const dotState = await ev(`(function(){
      var dots = document.querySelectorAll(".dots i");
      if (!dots.length) return "no-dots";
      var now = document.querySelector(".dots i.now");
      var bad = [];
      Array.prototype.forEach.call(dots, function(d, i){
        var cs = getComputedStyle(d);
        if (cs.opacity !== "1") bad.push(i + ":op" + cs.opacity);
        if (cs.animationDelay !== "0s") bad.push(i + ":delay" + cs.animationDelay);
      });
      // the current-round dot must keep its scale(1.25) emphasis
      if (now && getComputedStyle(now).transform.indexOf("1.25") < 0) bad.push("now-no-scale");
      return bad.length ? bad.join(",") : "ok";
    })()`);
    ok(dotState === 'ok', 'reduced-motion: dots visible, no stagger, .now keeps emphasis (' + dotState + ')');
    await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }] });
  }

  // summary
  fs.writeFileSync(path.join(OUT, 'findings.json'), JSON.stringify({ passed, failed, findings }, null, 2));
  console.log('\n========================================');
  console.log('PASSED: ' + passed + '   FAILED: ' + failed);
  if (failed) { console.log('Findings:'); findings.forEach(f => console.log('  - ' + f)); }
  console.log('Frames in: ' + OUT);

  ws.close();
  chrome.kill();
  process.exit(failed ? 1 : 0);
}
main().catch(e => { console.error('ANIM ERROR', e); process.exit(1); });
