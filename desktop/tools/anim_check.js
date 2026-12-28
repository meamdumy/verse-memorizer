/**
 * Animation audit v1 — drives dist/VerseMemorizer.html in headless Chrome
 * over CDP and captures EVERY animation/transition frame-by-frame.
 *
 * Method: trigger the motion, grab the live Web Animations objects via
 * document.getAnimations(), pause them, then scrub currentTime across the
 * full duration in N steps, screenshotting each step. This is deterministic
 * (no reliance on screencast fps) and shows exactly what the user sees.
 *
 * Outputs: tools/anim-shots/<scenario>/frame-XX.png  (+ a findings JSON)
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
const PORT = 9341;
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

  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'vm-anim-'));
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--remote-debugging-port=' + PORT,
    '--user-data-dir=' + profile,
    '--window-size=1280,900',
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
  await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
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
    var pr = document.getElementById('palette-root'); if (pr && pr.classList.contains('open')) { document.getElementById('pal-input').dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true})); }
    var mr = document.getElementById('modal-root'); if (mr && mr.classList.contains('open')) { var x = mr.querySelector('[data-act="cancel"],[data-act="close"],.modal-x'); if (x) x.click(); }
    var t = document.querySelector('.toast'); if (t && t.parentNode) t.parentNode.removeChild(t);
    return true;
  })()`);

  // Seed a realistic state so screens have content.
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
        lastNotifiedDate:null, firstRun:false, streak:3, lastPracticeDay:window.VMCore.addDays(t,-1),
        lastAddTr:"bsb", lastBrowseTr:"bsb", lastBrowseBook:"john", lastBrowseChapter:1 }
    };
    localStorage.setItem("vm_state_v1", JSON.stringify(s));
  })()`);
  await ev('location.reload()');
  await sleep(2500);

  console.log('\n== 1. screen transition (screenIn keyframes) ==');
  await captureScenario('screen-nav-in', async () => {
    await ev('document.querySelector(\'[data-go="verses"]\').click()');
    return freeze();
  });

  console.log('\n== 2. screen transition back (screenIn again) ==');
  await captureScenario('screen-nav-back', async () => {
    await ev('document.getElementById("nav-back").click()');
    return freeze();
  });

  console.log('\n== 3. toast in (toastIn) ==');
  await captureScenario('toast-in', async () => {
    await ev('document.getElementById("theme-cycle").click()');
    return freeze();
  });

  console.log('\n== 4. toast out (toastOut) ==');
  await captureScenario('toast-out', async () => {
    await ev(`(function(){
      var t = document.querySelector(".toast");
      if (!t) { document.getElementById("theme-cycle").click(); t = document.querySelector(".toast"); }
      t.classList.add("out");
      return true;
    })()`);
    // the class change starts toastOut; freeze after it begins
    await sleep(30);
    return freeze();
  });
  await closeTop();

  console.log('\n== 5. modal in (modalIn + backdrop fadeIn) ==');
  await captureScenario('modal-in', async () => {
    await ev(`(function(){
      var e = new KeyboardEvent("keydown", { key: "?", bubbles: true, cancelable: true });
      document.dispatchEvent(e);
      return true;
    })()`);
    return freeze();
  });

  console.log('\n== 5b. modal out (modalOut + backdrop fadeOut) ==');
  await captureScenario('modal-out', async () => {
    await ev(`(function(){
      var x = document.querySelector("#modal-root [data-act=\\"close\\"], #modal-root .modal-x");
      if (x) x.click();
      return true;
    })()`);
    return freeze();
  });
  await closeTop();
  await sleep(350);

  console.log('\n== 6. command palette in (palIn + backdrop fadeIn) ==');
  await captureScenario('palette-in', async () => {
    await ev(`(function(){
      var e = new KeyboardEvent("keydown", { key: "k", ctrlKey: true, bubbles: true, cancelable: true });
      document.dispatchEvent(e);
      return true;
    })()`);
    return freeze();
  });

  console.log('\n== 6b. palette out (palOut + backdrop fadeOut) ==');
  await captureScenario('palette-out', async () => {
    await ev(`(function(){
      document.getElementById("pal-input").dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
      return true;
    })()`);
    return freeze();
  });
  await closeTop();
  await sleep(350);

  console.log('\n== 7. wrong-answer shake (.blank.wrong shake keyframes) ==');
  await captureScenario('shake-wrong', async () => {
    // go to practice on the psalm (stage 3), fill a WRONG answer, check
    await ev(`(function(){
      document.querySelector('[data-go="verses"]').click();
      return true;
    })()`);
    await sleep(400);
    await ev('document.querySelector(\'.md-entries .ventry[data-vid="bsb:ps:23:1"]\').click()');
    await sleep(400);
    await ev('document.querySelector("#d-practice").click()');
    await sleep(600);
    await ev(`(function(){
      var b = document.querySelector("input.blank");
      if (b) { b.value = "zzzzz"; b.dispatchEvent(new Event("input", { bubbles: true })); }
      return true;
    })()`);
    await ev('document.querySelector("#p-check").click()');
    await sleep(120); // re-render happens, .wrong + shake start
    return freeze();
  });
  // leave practice (guard modal may appear — answers are filled/wrong)
  await ev('document.querySelector("#p-leave").click()');
  await sleep(300);
  await ev('document.querySelector(\'[data-act="ok"]\') && document.querySelector(\'[data-act="ok"]\').click()');
  await sleep(400);

  console.log('\n== 8. progress bar width transition (.pbar > i) ==');
  await captureScenario('pbar-transition', async () => {
    await ev(`(function(){
      document.querySelector('[data-go="verses"]').click();
      return true;
    })()`);
    await sleep(450);
    return ev(`(function(){
      var i = document.querySelector(".pbar > i");
      if (!i) return { __error: "no .pbar > i on verses screen" };
      var w0 = i.style.width;
      i.style.width = "63%"; // mutate → width transition starts
      return true;
    })()`).then(() => freeze());
  });

  console.log('\n== 9a. round-dot entrance (staggered dotIn pop-in) ==');
  await captureScenario('dots-in', async () => {
    await ev('document.querySelector(\'.md-entries .ventry[data-vid="bsb:ps:23:1"]\').click()');
    await sleep(400);
    await ev('document.querySelector("#d-practice").click()');
    await sleep(120); // freeze DURING the staggered entrance
    return freeze();
  });

  console.log('\n== 9b. round-dot completion transition (.dots i → done) ==');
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
  await ev('document.querySelector("#p-leave").click()');
  await sleep(300);
  await ev('document.querySelector(\'[data-act="ok"]\') && document.querySelector(\'[data-act="ok"]\').click()');
  await sleep(400);

  console.log('\n== 9c. progress-bar fill-in entrance (pbarFill on render) ==');
  await captureScenario('pbar-fill', async () => {
    await ev('document.querySelector(\'[data-go="verses"]\').click()');
    await sleep(60); // catch the entrance animation mid-flight
    return freeze();
  });

  console.log('\n== 10. nav hover transition (.navitem background) ==');
  await captureScenario('nav-hover', async () => {
    const box = await ev(`(function(){
      var n = document.querySelector('[data-go="browse"]');
      var r = n.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    })()`);
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: box.x, y: box.y });
    await sleep(20);
    return freeze();
  });
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 640, y: 500 });
  await sleep(300);

  console.log('\n== 11. keyboard focus ring (focusRing animation via real Tab) ==');
  await captureScenario('focus-ring', async () => {
    await ev('document.querySelector(\'[data-go="settings"]\').click()');
    await sleep(500);
    // a REAL key event so :focus-visible engages (programmatic .focus() would not)
    await send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9, nativeVirtualKeyCode: 9 });
    await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9, nativeVirtualKeyCode: 9 });
    await sleep(20);
    return freeze();
  });

  console.log('\n== 11b. theme crossfade (theming colour transitions) ==');
  await captureScenario('theme-crossfade', async () => {
    await ev('document.getElementById("theme-cycle").click()');
    return freeze();
  });
  await sleep(500);

  console.log('\n== 11c. streak chip pop (streakPop on activation) ==');
  await captureScenario('streak-pop', async () => {
    return ev(`(function(){
      var chip = document.getElementById("streak-chip");
      if (!chip) return { __error: "no streak chip" };
      chip.classList.remove("active");
      void chip.offsetWidth; // flush so re-adding restarts the animation
      chip.classList.add("active");
      return true;
    })()`).then(() => freeze());
  });

  console.log('\n== 12. prefers-reduced-motion guard ==');
  {
    await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
    await ev('location.reload()');
    await sleep(2500);
    await ev('document.querySelector(\'[data-go="verses"]\').click()');
    await sleep(60);
    const dur = await ev(`(function(){
      var s = document.querySelector(".screen");
      if (!s) return "no-screen";
      return getComputedStyle(s).animationDuration;
    })()`);
    // Chrome serialises .01ms as "1e-05s" — parse to milliseconds either way
    let ms = NaN;
    if (dur && /ms$/.test(dur)) ms = parseFloat(dur);
    else if (dur && /s$/.test(dur)) ms = parseFloat(dur) * 1000;
    ok(!isNaN(ms) && ms <= 0.05, 'reduced-motion collapses screenIn to ~0 (got ' + dur + ')');
    // and the staggered dot entrance must not leave dots invisible (delay forced to 0)
    await ev('location.reload()');
    await sleep(2500);
    await ev('document.querySelector("#dash-due .ventry").click()');
    await sleep(400);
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
      // the current-round dot must keep its scale(1.3) emphasis
      if (now && getComputedStyle(now).transform.indexOf("1.3") < 0) bad.push("now-no-scale");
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
