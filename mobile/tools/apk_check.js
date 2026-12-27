'use strict';
/**
 * APK loop harness — drives the installed APK on the running emulator.
 *  * installs dist/VerseMemorizer.apk and launches it
 *  * asserts real flows over CDP into the WebView (same selectors as the browser smoke)
 *  * captures real device screenshots (status bar included) via `adb exec-out screencap`
 * Usage: node tools/apk_check.js   (emulator must already be booted)
 */
const { spawnSync } = require('child_process');
const path = require('path');
const fs = require('fs');

const ROOT = path.resolve(__dirname, '..');
const OUT = path.join(ROOT, 'tools', 'shots-apk');
const PKG = 'com.versememorizer.app';
const APK = path.join(ROOT, 'dist', 'VerseMemorizer.apk');
const PORT = 9355;

let passed = 0, failed = 0;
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

async function main() {
  fs.mkdirSync(OUT, { recursive: true });

  console.log('== emulator ==');
  adbText('wait-for-device');
  let booted = false;
  for (let i = 0; i < 150; i++) {
    if (adbText('shell', 'getprop', 'sys.boot_completed').trim() === '1') { booted = true; break; }
    await sleep(3000);
  }
  ok(booted, 'emulator booted');
  if (!booted) { console.log('APK check — ABORT (no boot)'); process.exit(1); }

  console.log('== install & launch ==');
  const inst = adbText('install', '-r', APK);
  ok(/success/i.test(inst), 'apk installed (' + (inst.match(/Success.*$/) || ['?'])[0].slice(0, 40) + ')');
  // wipe WebView storage so every run is a deterministic first run
  adbText('shell', 'pm', 'clear', PKG);
  adbText('shell', 'am', 'start', '-n', PKG + '/.MainActivity');
  await sleep(7000); // 8 MB page parse inside the WebView

  let pid = '';
  for (let i = 0; i < 20 && !pid; i++) { pid = adbText('shell', 'pidof', PKG).trim(); if (!pid) await sleep(1000); }
  ok(!!pid, 'app process running');
  adbText('forward', 'tcp:' + PORT, 'localabstract:webview_devtools_remote_' + pid);

  let target = null;
  for (let i = 0; i < 40 && !target; i++) {
    try {
      const t = await (await fetch('http://127.0.0.1:' + PORT + '/json')).json();
      target = t.find(x => x.type === 'page');
    } catch (e) {}
    await sleep(500);
  }
  ok(!!target, 'webview devtools reachable');
  if (!target) process.exit(1);

  const ws = new WebSocket(target.webSocketDebuggerUrl);
  let id = 0; const pending = new Map();
  const consoleErrors = [];
  ws.addEventListener('message', ev => {
    const m = JSON.parse(ev.data);
    if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); return; }
    if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') {
      consoleErrors.push((m.params.args || []).map(a => a.value || a.description || '').join(' '));
    }
    if (m.method === 'Runtime.exceptionThrown') {
      consoleErrors.push(m.params.exceptionDetails.exception ? (m.params.exceptionDetails.exception.description || 'exception') : 'exception');
    }
  });
  const send = (method, params) => new Promise(res => { const i = ++id; pending.set(i, res); ws.send(JSON.stringify({ id: i, method, params: params || {} })); });
  const ev = async e => {
    const r = await send('Runtime.evaluate', { expression: e, returnByValue: true });
    if (r.result && r.result.exceptionDetails) return 'EXC: ' + (r.result.exceptionDetails.exception ? (r.result.exceptionDetails.exception.description || '').slice(0, 160) : '?');
    return r.result && r.result.result ? r.result.result.value : undefined;
  };
  await new Promise(r => ws.addEventListener('open', r));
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
  ok(layout.rows === 2, 'both segmented settings rows use the stacked layout');
  ok(layout.overlap === 0, 'no label/control overlap on phone width');
  ok(layout.narrow === 0, 'segmented controls span the card on phone width');
  ok(layout.scrollW <= layout.innerW + 1, 'no horizontal overflow (' + layout.scrollW + ' <= ' + layout.innerW + ')');
  await ev('document.querySelector("[data-theme-opt=\'dark\']").click()');
  await sleep(600);
  ok(await ev('document.documentElement.getAttribute("data-theme") === "dark"'), 'dark theme applied in APK');
  ok(await ev('document.querySelector("meta[name=\'theme-color\']").content === "#12141d"'), 'theme-color meta mirrors dark (status bar bridge input)');
  await ev('document.querySelector("[data-theme-opt=\'amoled\']").click()');
  await sleep(500);
  ok(await ev('document.documentElement.getAttribute("data-theme") === "amoled"'), 'AMOLED theme applied in APK');
  ok(await ev('document.querySelector("meta[name=\'theme-color\']").content === "#000000"'), 'AMOLED mirrors true black to the status bar');
  await shot('settings-amoled');
  await ev('document.querySelector("[data-theme-opt=\'dark\']").click()');
  await sleep(500);
  await shot('settings-dark');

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

  console.log('\n== console health ==');
  const realErrors = consoleErrors.filter(e => !/favicon|devtools/i.test(e));
  ok(realErrors.length === 0, 'no console errors (' + realErrors.length + ')' + (realErrors.length ? ': ' + realErrors.slice(0, 3).join(' | ') : ''));

  adbText('forward', '--remove', 'tcp:' + PORT);
  console.log('\n========================================');
  console.log('APK check — PASSED: ' + passed + '   FAILED: ' + failed);
  console.log('screenshots — ' + OUT);
  ws.close();
  process.exit(failed ? 1 : 0);
}
main().catch(e => { console.error(e); process.exit(1); });