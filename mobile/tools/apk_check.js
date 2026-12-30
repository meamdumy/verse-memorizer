'use strict';
/**
 * APK loop harness — drives the installed APK on the running emulator.
 *  * installs dist/VerseMemorizer.apk and launches it
 *  * asserts real flows over CDP into the WebView (same selectors as the browser smoke)
 *  * captures real device screenshots (status bar included) via `adb exec-out screencap`
 * Usage: node tools/apk_check.js   (emulator must already be booted)
 *
 * Self-healing: a memory-pressured host can lose the guest mid-suite (the
 * guest's RAM is right at the edge for an 8 MB page + WebView, and the LMK
 * takes the app down; a frozen guest is as good as dead). Any mid-suite
 * device/app death — socket close, CDP timeout, failed handshake, no boot —
 * revives the emulator from scratch (ANDROID_HOME/emulator, AVD
 * $VM_AVD||vmtest, $VM_EMU_GPU||swiftshader_indirect, $VM_EMU_MEM||2048 MB
 * guest RAM) and re-runs the deterministic suite (install -r + pm clear),
 * up to three attempts.
 */
const { spawn, spawnSync } = require('child_process');
const path = require('path');
const fs = require('fs');
const os = require('os');

const ROOT = path.resolve(__dirname, '..');
const OUT = path.join(ROOT, 'tools', 'shots-apk');
const PKG = 'com.versememorizer.app';
const APK = path.join(ROOT, 'dist', 'VerseMemorizer.apk');
const PORT = 9355;

let passed = 0, failed = 0;
function resetTally() { passed = 0; failed = 0; }
function ok(cond, label) {
  if (cond) { passed++; console.log('  ok  ' + label); }
  else { failed++; console.log('  FAIL ' + label); }
}
const sleep = ms => new Promise(r => setTimeout(r, ms));
function adbText(...args) {
  const r = spawnSync('adb', args, { encoding: 'utf8' });
  return (r.stdout || '') + (r.stderr || '');
}
function adbBin(...args) {
  const r = spawnSync('adb', args);
  return r.stdout;
}

async function runSuite() {
  fs.mkdirSync(OUT, { recursive: true });
  resetTally();

  console.log('== emulator ==');
  adbText('wait-for-device');
  let booted = false;
  for (let i = 0; i < 150; i++) {
    if (adbText('shell', 'getprop', 'sys.boot_completed').trim() === '1') { booted = true; break; }
    await sleep(3000);
  }
  ok(booted, 'emulator booted');
  if (!booted) throw new Error('emulator did not boot');

  console.log('== install & launch ==');
  const inst = adbText('install', '-r', APK);
  ok(/success/i.test(inst), 'apk installed (' + (inst.match(/success.*$/im) || ['?'])[0].slice(0, 40) + ')');
  // Tripwire against a stale install: the artifact under test must be v4.0
  const pkgInfo = adbText('shell', 'dumpsys', 'package', PKG);
  ok(/versionCode=11\b/.test(pkgInfo) && /versionName=4\.0\.2/.test(pkgInfo), 'installed APK identity is v4.0.2 (versionCode 11 / versionName 4.0.2)');
  // wipe WebView storage so every run is a deterministic first run
  adbText('shell', 'pm', 'clear', PKG);
  adbText('shell', 'am', 'start', '-n', PKG + '/.MainActivity');
  await sleep(7000); // 8 MB page parse inside the WebView

  let pid = '';
  for (let i = 0; i < 20 && !pid; i++) { pid = adbText('shell', 'pidof', PKG).trim(); if (!pid) await sleep(1000); }
  ok(!!pid, 'app process running');

  // The devtools handshake can flake under emulator load (a starved renderer
  // accepts /json but drops the websocket upgrade). Re-forward against a fresh
  // pid and retry the whole connection before giving up.
  let target = null, ws = null;
  for (let attempt = 0; attempt < 4 && !ws; attempt++) {
    const freshPid = adbText('shell', 'pidof', PKG).trim();
    if (freshPid) pid = freshPid;
    adbText('forward', 'tcp:' + PORT, 'localabstract:webview_devtools_remote_' + pid);
    target = null;
    for (let i = 0; i < 40 && !target; i++) {
      try {
        const t = await (await fetch('http://127.0.0.1:' + PORT + '/json')).json();
        target = t.find(x => x.type === 'page');
      } catch (e) {}
      await sleep(500);
    }
    if (!target) { await sleep(1500); continue; }
    ws = await new Promise(resolve => {
      const w = new WebSocket(target.webSocketDebuggerUrl);
      let settled = false;
      const fin = v => { if (!settled) { settled = true; resolve(v); } };
      w.addEventListener('open', () => fin(w));
      w.addEventListener('close', () => fin(null));
      w.addEventListener('error', () => { /* the close event follows */ });
      setTimeout(() => fin(null), 8000);
    });
    if (!ws) await sleep(1500);
  }
  ok(!!target, 'webview devtools reachable');
  if (!ws) throw new Error('devtools websocket did not establish');

  let id = 0; const pending = new Map();
  // A dead device must fail loudly, not exit 0 with an empty event loop:
  // pending ws promises never settle once the socket closes. Every pending
  // promise is rejected so the suite aborts at its next await and the
  // supervisor below can revive the device. The root-exit test finishes the
  // app on purpose — after that the close is expected.
  let appExited = false, suiteDone = false, closeLogged = false;
  ws.addEventListener('close', function () {
    if (closeLogged) return;
    if (appExited) { closeLogged = true; console.log('  (devtools closed after the intentional app exit)'); return; }
    if (suiteDone) { closeLogged = true; return; }
    closeLogged = true;
    const err = new Error('devtools connection closed mid-suite (device or app died)');
    for (const entry of pending.values()) entry.rej(err);
    pending.clear();
  });
  const consoleErrors = [];
  ws.addEventListener('message', ev => {
    const m = JSON.parse(ev.data);
    if (m.id && pending.has(m.id)) { const e = pending.get(m.id); pending.delete(m.id); e.res(m); return; }
    if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') {
      consoleErrors.push((m.params.args || []).map(a => a.value || a.description || '').join(' '));
    }
    if (m.method === 'Runtime.exceptionThrown') {
      consoleErrors.push(m.params.exceptionDetails.exception ? (m.params.exceptionDetails.exception.description || 'exception') : 'exception');
    }
  });
  // A 45s ceiling per CDP round-trip: on a frozen-but-connected guest the
  // suite would otherwise hang forever instead of failing into the revival.
  const send = (method, params) => new Promise((res, rej) => {
    const i = ++id;
    const t = setTimeout(() => { if (pending.has(i)) { pending.delete(i); rej(new Error('cdp send timeout: ' + method)); } }, 45000);
    pending.set(i, { res: m => { clearTimeout(t); res(m); }, rej: e => { clearTimeout(t); rej(e); } });
    try { ws.send(JSON.stringify({ id: i, method, params: params || {} })); }
    catch (e) { // socket already closed — report it as a device death, not an InvalidStateError
      pending.delete(i); rej(new Error('devtools connection closed mid-suite (device or app died)'));
    }
  });
  const ev = async e => {
    const r = await send('Runtime.evaluate', { expression: e, returnByValue: true });
    if (r.result && r.result.exceptionDetails) return 'EXC: ' + (r.result.exceptionDetails.exception ? (r.result.exceptionDetails.exception.description || '').slice(0, 160) : '?');
    return r.result && r.result.result ? r.result.result.value : undefined;
  };
  // the retry loop above only resolves on 'open' — the socket is already up
  // (a second 'open' listener would never fire and hang the suite here)
  await send('Runtime.enable', {});
  await send('Page.enable', {});
  await sleep(1500);

  let shotN = 0;
  async function shot(name, viaCdp) {
    shotN++;
    let buf = null;
    if (viaCdp) {
      // Page.captureScreenshot rasters the WebView's current DOM directly —
      // the emulator's SurfaceFlinger can lag a frame behind after a slide.
      const r = await send('Page.captureScreenshot', { format: 'png' });
      if (r.result && r.result.data) buf = Buffer.from(r.result.data, 'base64');
    } else {
      buf = adbBin('exec-out', 'screencap', '-p');
    }
    if (buf && buf.length > 100) {
      fs.writeFileSync(path.join(OUT, String(shotN).padStart(2, '0') + '-' + name + '.png'), buf);
      console.log('  shot ' + shotN + ' ' + name + (viaCdp ? ' (cdp)' : ''));
    } else { console.log('  (screencap failed: ' + name + ')'); }
  }

  const activeTab = async () => await ev('(function(){var on=document.querySelector("#bottombar .bbtn.on");return on?on.getAttribute("data-tab"):"NONE";})()');

  console.log('\n== boot / first run ==');
  ok(await ev('!!window.VMCore'), 'VMCore loaded in APK');
  ok(await ev('!!(window.BIBLE_DATA && window.BIBLE_DATA.bsb && window.BIBLE_DATA.web)'), 'BIBLE_DATA embedded in APK');
  ok(await ev('!!document.querySelector("#w-start")'), 'welcome screen shown on first run');
  ok(await ev('!!(window.Android && window.Android.setStatus)'), 'native status-bar bridge injected');
  await shot('welcome');

  console.log('\n== home + bottom bar ==');
  await ev('document.querySelector("#w-start").click()');
  await sleep(600);
  // wait for the tab slide to fully settle (the leaving overlay is removed on
  // animationend or by the 480ms fallback) — frame production on a software-
  // rendered emulator can lag wall-clock, so poll the DOM instead of sleeping
  for (let i = 0; i < 20; i++) {
    if (await ev('!document.querySelector(".screen.leaving")')) break;
    await sleep(300);
  }
  await sleep(400);
  ok(await ev('document.querySelectorAll("#bottombar .bbtn").length === 4'), 'bottom tab bar rendered');
  ok(await ev('document.querySelector("#bottombar .bbtn").getAttribute("data-tab") === "home" && document.querySelector(\'#bottombar [data-tab="home"]\').classList.contains("on")'), 'Home tab leftmost and active');
  await shot('home', true);

  console.log('\n== edge-to-edge (no letterbox bands) ==');
  const e2e = await ev(`(function () {
    var app = document.getElementById("app");
    var bb = document.getElementById("bottombar");
    return {
      padTop: parseFloat(getComputedStyle(app).paddingTop),
      appTop: Math.round(app.getBoundingClientRect().top),
      innerH: window.innerHeight,
      barBottom: bb ? Math.round(bb.getBoundingClientRect().bottom) : -1
    };
  })()`);
  ok(e2e.appTop === 0, 'app canvas starts at the very top of the window');
  ok(e2e.padTop > 12, 'top safe-area inset is consumed by the page (' + e2e.padTop + 'px padding-top)');
  ok(Math.abs(e2e.barBottom - e2e.innerH) <= 1, 'bottom bar reaches the window bottom (canvas is full-bleed)');

  console.log('\n== keyboard under edge-to-edge (IME lifts the chrome, not the window) ==');
  await ev('document.querySelector(\'#bottombar [data-tab="add"]\').click()');
  await sleep(700);
  const rp = JSON.parse(await ev('(function(){var i=document.querySelector("#ref-search");var r=i.getBoundingClientRect();return JSON.stringify({x:(r.left+r.right)/2,y:(r.top+r.bottom)/2,dpr:window.devicePixelRatio});})()'));
  // A genuine input-pipeline tap: CDP-injected touches focus the field, but
  // the soft keyboard only reliably shows for real input events.
  const tap = () => adbText('shell', 'input', 'tap', String(Math.round(rp.x * rp.dpr)), String(Math.round(rp.y * rp.dpr)));
  const imeNow = async () => await ev('parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--ime"))||0');
  tap();
  let imeV = 0;
  for (let i = 0; i < 12 && imeV <= 100; i++) { await sleep(400); imeV = await imeNow(); }
  if (imeV <= 100) { // one retry: cold IME attach can lag on first tap
    tap();
    for (let i = 0; i < 12 && imeV <= 100; i++) { await sleep(400); imeV = await imeNow(); }
  }
  await sleep(500); // let the page centre the focused field above the keys
  const kp = JSON.parse(await ev(`(function(){
    var i=document.querySelector("#ref-search");var r=i.getBoundingClientRect();
    var t=document.querySelector("#bottombar .bbtn").getBoundingClientRect();
    var ime=parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--ime"))||0;
    return JSON.stringify({ime:ime,active:document.activeElement?document.activeElement.id:"",inputBottom:Math.round(r.bottom),tabBottom:Math.round(t.bottom),innerH:window.innerHeight});
  })()`));
  ok(kp.active === 'ref-search', 'input focused by a real tap');
  ok(kp.ime > 100, 'shell reports the IME height to the page (' + Math.round(kp.ime) + 'px)');
  ok(kp.inputBottom <= kp.innerH - kp.ime + 2, 'focused input stays above the keyboard (' + kp.inputBottom + ' <= ' + Math.round(kp.innerH - kp.ime) + ')');
  ok(kp.tabBottom <= kp.innerH - kp.ime + 2, 'bottom bar tabs ride above the keyboard');
  await shot('keyboard', true);
  adbText('shell', 'input', 'keyevent', '4'); // BACK hides the IME
  await sleep(900);
  // restore the Home tab so the next section starts from the app root
  await ev('document.querySelector(\'#bottombar [data-tab="home"]\').click()');
  await sleep(700);

  console.log('\n== dynamic pager swipe (screens follow the finger, highlight reacts at commit) ==');
  const glideRest = await ev('(function(){var g=document.querySelector(".tabglide");return g?g.style.transform:"";})()');
  await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 300, y: 400 }] });
  await sleep(60);
  await send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 220, y: 402 }] });
  await sleep(150);
  ok(await ev('document.getElementById("app").classList.contains("pager-drag")'), 'pager locks mid-drag on device (dynamic, not post-release)');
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
  ok(await ev('(function(){var g=document.querySelector(".tabglide");var b=document.querySelector(\'#bottombar [data-tab="today"]\');if(!g||!b)return false;var m=/translateX\\((-?[\\d.]+)px\\)/.exec(g.style.transform);return !!m&&Math.abs(parseFloat(m[1])-b.offsetLeft)<2;})()'),
    'highlight pill lands on the committed tab');
  await sleep(400);
  ok(await ev('(function(){function v(s){return parseFloat(getComputedStyle(document.querySelector(\'#bottombar [data-tab="\'+s+\'"]\')).getPropertyValue("--hl"));}return v("today") === 100 && v("home") === 0;})()'),
    'highlight settles fully on the committed tab');
  await shot('pager-today', true);

  console.log('\n== settings: stacked rows on a phone ==');
  await ev('document.querySelector("#nav-settings").click()');
  await sleep(500);
  ok(await ev('!!document.querySelector("[data-theme-opt=\'dark\']")'), 'settings screen reached');
  const layout = await ev(`(function () {
    var out = { overlap: 0, narrow: 0, rows: 0 };
    document.querySelectorAll(".settingrow.stack").forEach(function (r) {
      out.rows++;
      var info = r.querySelector(".sinfo").getBoundingClientRect();
      var seg = r.querySelector(".seg").getBoundingClientRect();
      if (seg.top < info.bottom - 1) out.overlap++;
      var card = r.parentElement.getBoundingClientRect();
      if (seg.width < card.width * 0.8) out.narrow++;
    });
    out.scrollW = document.documentElement.scrollWidth;
    out.innerW = window.innerWidth;
    return out;
  })()`);
  ok(layout.rows === 3, 'all three segmented settings rows use the stacked layout');
  ok(layout.overlap === 0, 'no label/control overlap on phone width');
  ok(layout.narrow === 0, 'segmented controls span the card on phone width');
  ok(layout.scrollW <= layout.innerW + 1, 'no horizontal overflow (' + layout.scrollW + ' <= ' + layout.innerW + ')');
  await ev('document.querySelector("[data-theme-opt=\'dark\']").click()');
  await sleep(600);
  ok(await ev('document.documentElement.getAttribute("data-theme") === "dark"'), 'dark theme applied in APK');
  ok(await ev('document.querySelector("meta[name=\'theme-color\']").content === "#171013"'), 'theme-color meta mirrors dark (status bar bridge input)');
  await ev('document.querySelector("[data-theme-opt=\'amoled\']").click()');
  await sleep(500);
  ok(await ev('document.documentElement.getAttribute("data-theme") === "amoled"'), 'AMOLED theme applied in APK');
  ok(await ev('document.querySelector("meta[name=\'theme-color\']").content === "#000000"'), 'AMOLED mirrors true black to the status bar');
  await shot('settings-amoled');
  await ev('document.querySelector("[data-theme-opt=\'dark\']").click()');
  await sleep(500);
  await shot('settings-dark');
  // v4.0 Lapis — a palette dimension orthogonal to theme, flipped on device
  // and back: the data-palette attribute and the status-bar meta must repaint
  // inside the WebView, exactly as they do in the browser harnesses.
  await ev('document.querySelector("[data-palette-opt=\'lapis\']").click()');
  await sleep(650);
  ok(await ev('document.documentElement.getAttribute("data-palette") === "lapis"'), 'lapis palette applied in APK');
  ok(await ev('document.querySelector("meta[name=\'theme-color\']").content === "#10141b"'), 'lapis dark mirrors to the status bar in APK');
  await shot('settings-lapis-dark');
  await ev('document.querySelector("[data-palette-opt=\'sanguine\']").click()');
  await sleep(650);
  ok(await ev('document.documentElement.getAttribute("data-palette") === "sanguine" && document.querySelector("meta[name=\'theme-color\']").content === "#171013"'), 'blood palette + meta restore in APK');

  console.log('\n== add + practice in APK ==');
  await ev('document.querySelector("#bottombar [data-tab=\'add\']").click()');
  await sleep(450);
  ok(await ev('!!document.querySelector("#ref-search")'), 'merged Add screen in APK');
  // Hit-tested swipes through the real WebView input pipeline
  // (Input.dispatchTouchEvent — not JS-dispatched TouchEvents): every tab
  // must swipe back and forth, including from the Add tab's form controls
  // (the search input sits at y≈300 and used to block swipes entirely).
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
  const swipeFails = [];
  for (const y of [520, 300]) {
    for (let i = 0; i < TAB_ORDER.length; i++) {
      await ev(`document.querySelector('#bottombar [data-tab="${TAB_ORDER[i]}"]').click()`);
      await sleep(550);
      await hitSwipe(-1, y);
      await sleep(750);
      const p = Math.min(i + 1, TAB_ORDER.length - 1);
      const gotL = await activeTab();
      if (gotL !== TAB_ORDER[p]) swipeFails.push(TAB_ORDER[i] + '@y' + y + ' left→' + TAB_ORDER[p] + ' got ' + gotL);
      await hitSwipe(1, y);
      await sleep(750);
      const gotR = await activeTab();
      const wantR = TAB_ORDER[Math.max(p - 1, 0)];
      if (gotR !== wantR) swipeFails.push(TAB_ORDER[i] + '@y' + y + ' right→' + wantR + ' got ' + gotR);
    }
  }
  ok(swipeFails.length === 0, 'every tab swipes back and forth on device (both heights)' +
    (swipeFails.length ? ' — ' + swipeFails.join('; ') : ''));
  await ev('document.querySelector("#bottombar [data-tab=\'add\']").click()');
  await sleep(450);
  await ev('document.querySelector("#ref-search").value = "John 3:16"; document.querySelector("#ref-go").click()');
  await sleep(600);
  await ev('document.querySelector("#add-confirm").click()');
  await sleep(500);
  await ev('document.querySelector("#bottombar [data-tab=\'today\']").click()');
  await sleep(400);
  ok(await ev('!!document.querySelector(".ventry")'), 'added verse is due on Today');
  await ev('document.querySelector(".ventry").click()');
  await sleep(500);
  ok(await ev('!!document.querySelector("#p-studied")'), 'Day 1 practice screen');
  await shot('practice-dark');
  await ev('document.querySelector("#p-studied").click()');
  await sleep(500);
  const st = await ev('JSON.parse(localStorage.getItem("vm_state_v1"))');
  ok(st && st.verses && st.verses["bsb:john:3:16"] && st.verses["bsb:john:3:16"].stage === 2, 'progress persisted through WebView localStorage');

  console.log('\n== backup: export & import in APK ==');
  await ev('document.querySelector(\'#bottombar [data-tab="today"]\').click()');
  await sleep(550);
  await ev('document.querySelector("#nav-settings").click()');
  await sleep(550);
  ok(await ev('!!document.querySelector("#s-export") && !!document.querySelector("#s-import")'), 'settings exposes backup export/import in APK');
  const expText = await ev('window.VMCore.exportState(JSON.parse(localStorage.getItem("vm_state_v1")))');
  ok(typeof expText === 'string' && expText.indexOf('"verse-memorizer"') >= 0, 'exportState produces the versioned envelope in WebView');
  // The real button path: the WebView clipboard may resolve through
  // execCommand or fall through to the manual-copy modal — either way the
  // user must get visible feedback, and any modal must close again.
  await ev('document.querySelector("#s-export").click()');
  await sleep(700);
  ok(await ev('(function(){var t=document.querySelector(".toast");var m=document.querySelector(".modal");return (t&&/Backup copied/.test(t.textContent))||(m&&/Your backup/.test(m.textContent));})()'),
    'export button gives visible feedback in APK (toast or manual-copy modal)');
  await ev('(function(){var b=document.querySelector(".modal [data-act=\\"close\\"]");if(b){b.click();return 1;}return 0;})()');
  await sleep(450);
  await ev('document.querySelector("#s-import").click()');
  await sleep(450);
  ok(await ev('!!document.querySelector("#imp-text")'), 'import sheet opens in APK');
  await shot('import-sheet', true);
  await ev('document.querySelector("#imp-text").value = "garbage{"');
  await ev('document.querySelector(\'[data-act="ok"]\').click()');
  await sleep(350);
  ok(await ev('(document.querySelector("#imp-err") || {textContent:""}).textContent.indexOf("valid JSON") >= 0'), 'invalid paste shows a validation error in APK');
  // re-paste a valid backup (same verses, a text size that differs from the
  // live one — proves settings are replaced through the WebView too)
  await ev(`(function(){
    var cur = JSON.parse(localStorage.getItem("vm_state_v1"));
    var backup = { app: "verse-memorizer", format: 1, exportedAt: new Date().toISOString(),
      state: { verses: cur.verses,
               settings: { theme: cur.settings.theme, textSize: "large", palette: cur.settings.palette, firstRun: false } } };
    document.querySelector("#imp-text").value = JSON.stringify(backup);
  })()`);
  await ev('document.querySelector(\'[data-act="ok"]\').click()');
  await sleep(450);
  ok(await ev('(document.querySelector(".modal") || {textContent:""}).textContent.indexOf("Restore 1 verse") >= 0'), 'confirm dialog announces the restored count');
  await ev('document.querySelector(\'[data-act="ok"]\').click()');
  await sleep(800);
  const stB = await ev('JSON.parse(localStorage.getItem("vm_state_v1"))');
  ok(stB && stB.verses && stB.verses["bsb:john:3:16"] && stB.verses["bsb:john:3:16"].stage === 2, 'imported state persisted in WebView localStorage');
  ok(stB.settings.textSize === 'large', 'imported settings replaced in APK');
  ok(await ev('document.documentElement.getAttribute("data-textsize") === "large"'), 'import re-applied the text size live in APK');
  ok(await ev('(function(){var a=document.getElementById("app");return !!a.querySelector(".tiles");})()'), 'import lands on Home');

  console.log('\n== v2.2.0 back routing (sub-screen → Home, Settings → previous page) ==');
  await ev('document.querySelector(\'#bottombar [data-tab="verses"]\').click()');
  await sleep(550);
  await ev('document.querySelector(".ventry").click()');
  await sleep(550);
  ok(await ev('(function(){var r=document.querySelector("#app .scripture-card .ref-tag");return !!r && r.textContent.indexOf("John 3:16") >= 0;})()'), 'verse detail opened in APK');
  await ev('history.back()');
  await sleep(800);
  ok(await ev('document.querySelector(\'#bottombar [data-tab="home"]\').classList.contains("on") && !!document.querySelector(".tiles")'),
    'back from a sub-screen lands on Home');
  await shot('back-home', true);
  await ev('document.querySelector(\'#bottombar [data-tab="today"]\').click()');
  await sleep(550);
  await ev('document.querySelector("#nav-settings").click()');
  await sleep(550);
  ok(await ev('!!document.querySelector(\'[data-theme-opt="dark"]\')'), 'settings opened from Today');
  await ev('history.back()');
  await sleep(800);
  ok(await ev('(function(){var a=document.getElementById("app");return !!a && (a.textContent.indexOf("Today\\u2019s practice") >= 0 || !!a.querySelector("#skip-all, .ventry, .celebrate"));})()'),
    'back from settings returns to the previous page (Today)');

  console.log('\n== hardware / gesture back (predictive-back routing) ==');
  await ev('document.querySelector(\'#bottombar [data-tab="home"]\').click()');
  await sleep(600);
  // Push a real sub-screen: the settings tile is a push destination, while
  // Home's first tile ("Today's practice") is a tab — tapping a tab resets
  // the stack instead of pushing, leaving no entry for back to walk.
  await ev('document.querySelector(\'#app [data-go="settings"]\').click()');
  await sleep(700);
  ok(await ev('!!document.querySelector("#nav-back")'), 'sub-screen open (hardware-back has a stack to walk)');
  adbText('shell', 'input', 'keyevent', '4');
  await sleep(130);
  ok(await ev('(function(){var s=document.querySelector("#app .screen");return !!s&&s.getAnimations().some(function(a){var n=a.animationName||"";return n==="slideInPrev"||n==="screenIn";});})()'),
    'system back animates the return with the direction-aware slide');
  for (let i = 0; i < 10; i++) { if (await ev('!document.querySelector(".screen.leaving")')) break; await sleep(300); }
  ok(await activeTab() === 'home', 'system back from a sub-screen lands on Home');
  appExited = true; // the next back sits at the app root: the shell must finish()
  adbText('shell', 'input', 'keyevent', '4');
  let left = false;
  for (let i = 0; i < 10 && !left; i++) {
    await sleep(400);
    const m = /mResumedActivity:.*$/.exec(await adbText('shell', 'dumpsys', 'activity', 'activities'));
    left = !m || m[0].indexOf('versememorizer') < 0;
  }
  ok(left, 'back at the app root leaves the app (standard Android)');
  await shot('after-exit'); // adb screencap — the page is gone, CDP is not

  console.log('\n== console health ==');
  const realErrors = consoleErrors.filter(e => !/favicon|devtools/i.test(e));
  ok(realErrors.length === 0, 'no console errors (' + realErrors.length + ')' + (realErrors.length ? ': ' + realErrors.slice(0, 3).join(' | ') : ''));

  adbText('forward', '--remove', 'tcp:' + PORT);
  suiteDone = true;
  console.log('\n========================================');
  console.log('APK check — PASSED: ' + passed + '   FAILED: ' + failed);
  console.log('screenshots — ' + OUT);
  ws.close();
  return failed;
}

const RETRYABLE = /mid-suite|send timeout|did not establish|did not boot/;
const EMU_BIN = path.join(process.env.ANDROID_HOME || path.join(os.homedir(), 'Android', 'Sdk'), 'emulator', 'emulator');
const EMU_ARGS = ['-avd', process.env.VM_AVD || 'vmtest', '-no-window', '-no-audio', '-no-boot-anim',
  '-gpu', process.env.VM_EMU_GPU || 'swiftshader_indirect', '-no-snapshot', '-no-metrics',
  '-memory', process.env.VM_EMU_MEM || '2048'];

// Full restart, always: a half-frozen guest is as untrustworthy as a dead
// one, and the guest disk persists so the re-run (install -r + pm clear)
// is deterministic from a clean first run again.
async function revive() {
  adbText('emu', 'kill');
  for (let i = 0; i < 8; i++) {
    await sleep(1500);
    const ps = spawnSync('sh', ['-c', 'ps -eo args | grep "[q]emu-system" | head -1'], { encoding: 'utf8' });
    if (!ps.stdout || !ps.stdout.trim()) break;
    spawnSync('pkill', ['-f', '[q]emu-system']);
  }
  const emu = spawn(EMU_BIN, EMU_ARGS, { detached: true, stdio: 'ignore' });
  emu.unref();
  await sleep(6000);
  adbText('wait-for-device');
}

async function main() {
  for (let attempt = 1; ; attempt++) {
    try {
      const failed = await runSuite();
      process.exit(failed ? 1 : 0);
    } catch (e) {
      const msg = String((e && e.message) || e);
      if (!RETRYABLE.test(msg) || attempt >= 3) { console.error(msg); process.exit(1); }
      console.log('  (attempt ' + attempt + ' lost the device: ' + msg + ' — reviving the emulator, re-running the suite)');
      await revive();
    }
  }
}
main().catch(e => { console.error(e); process.exit(1); });