/**
 * Real-browser E2E smoke test for the Verse Memorizer web app.
 * Usage: node tools/browser_smoke.js
 * Requires: Chrome (headless), python (static server) — spawned automatically.
 */
'use strict';
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const PORT = 9333;
const HTTP = 8123;
const ROOT = path.resolve(__dirname, '..');
const SHOTS = path.join(ROOT, 'tools', 'shots');
fs.mkdirSync(SHOTS, { recursive: true });

const CHROME = process.env.CHROME_PATH || (process.platform === 'win32' ? 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe' : '/usr/bin/google-chrome');

function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

async function waitForUrl(url, tries = 40) {
  let lastErr = '';
  for (let i = 0; i < tries; i++) {
    try {
      const r = await fetch(url);
      if (r.ok) {
        const text = await r.text();
        try { return JSON.parse(text); } catch (e) { return text; }
      }
      lastErr = 'status ' + r.status;
    } catch (e) { lastErr = e.message; }
    await sleep(250);
  }
  throw new Error('timeout waiting for ' + url + ' (last: ' + lastErr + ')');
}

let passed = 0, failed = 0;
const failures = [];
function ok(cond, label) {
  if (cond) { passed++; console.log('  ok  ' + label); }
  else { failed++; failures.push(label); console.log('  FAIL ' + label); }
}

async function main() {
  let send = null;
  // static server
  const server = spawn('python', ['-m', 'http.server', String(HTTP), '--directory', path.join(ROOT, 'web')], { stdio: 'ignore' });
  server.on('error', e => console.log('  (server spawn error: ' + e.message + ')'));
  server.on('exit', (c) => console.log('  (server exited: ' + c + ')'));
  console.log('  (server pid ' + server.pid + ', http://' + '127.0.0.1:' + HTTP + '/index.html)');
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--remote-allow-origins=*',
    '--remote-debugging-port=' + PORT, '--user-data-dir=' + path.join(ROOT, 'tools', '.chrome-profile-' + Date.now()),
    '--window-size=1280,900', 'about:blank',
  ], { stdio: 'ignore' });

  const cleanup = () => { try { chrome.kill(); } catch (e) {} try { server.kill(); } catch (e) {} };

  try {
    await waitForUrl('http://127.0.0.1:' + PORT + '/json/version');
    await waitForUrl('http://127.0.0.1:' + HTTP + '/index.html');
    const res = await fetch('http://127.0.0.1:' + PORT + '/json/new?' + 'http://127.0.0.1:' + HTTP + '/index.html', { method: 'PUT' });
    const target = await res.json();
    const ws = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise(r => ws.addEventListener('open', r, { once: true }));

    let msgId = 0;
    const pending = new Map();
    const consoleErrors = [];
    const pageErrors = [];
    ws.addEventListener('message', ev => {
      const msg = JSON.parse(ev.data);
      if (msg.id && pending.has(msg.id)) {
        const { resolve, reject } = pending.get(msg.id);
        pending.delete(msg.id);
        msg.error ? reject(new Error(JSON.stringify(msg.error))) : resolve(msg.result);
        return;
      }
      if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') {
        consoleErrors.push(msg.params.args.map(a => a.value || a.description || '').join(' '));
      }
      if (msg.method === 'Runtime.exceptionThrown') {
        pageErrors.push(msg.params.exceptionDetails.exception?.description || msg.params.exceptionDetails.text);
      }
    });
    send = (method, params = {}) => new Promise((resolve, reject) => {
      const id = ++msgId;
      pending.set(id, { resolve, reject });
      ws.send(JSON.stringify({ id, method, params }));
      setTimeout(() => { if (pending.has(id)) { pending.delete(id); reject(new Error('timeout: ' + method)); } }, 15000);
    });
    const evaluate = async (expression) => {
      const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
      if (r.exceptionDetails) throw new Error('eval: ' + (r.exceptionDetails.exception?.description || r.exceptionDetails.text));
      return r.result.value;
    };

    await send('Runtime.enable', {});
    await send('Page.enable', {});
    await send('Page.navigate', { url: 'http://127.0.0.1:' + HTTP + '/index.html' });
    await sleep(1200);

    // ---- first run: welcome screen ----
    ok(await evaluate('!!document.querySelector(\'.screen\')'), 'app mounted');
    ok(await evaluate('document.documentElement.getAttribute("data-theme") === "dark"'), 'dark mode by default');
    console.log('  (fn check: ' + await evaluate('typeof renderPracticeBody === "function" ? renderPracticeBody.toString().slice(0, 50) : "missing"') + ')');
    ok(await evaluate('document.querySelector("h1") && document.querySelector("h1").textContent'), 'welcome heading present');
    const firstRunText = await evaluate('document.body.innerText');
    ok(/Verse Memorizer/.test(firstRunText), 'welcome shows app name');
    ok(await evaluate('VM.getState().settings.firstRun === true'), 'firstRun flag set');
    await shot('01-welcome');

    // click "Start memorizing"
    await evaluate('document.querySelector(\'[data-act="start"]\').click()');
    await sleep(300);
    ok(await evaluate('VM.getState().settings.firstRun === false'), 'Start memorizing clears firstRun');
    ok(await evaluate('document.body.innerText.includes("Today")'), 'home screen shown');
    await shot('02-home-empty');

    // ---- seed state and reload ----
    await evaluate(`(() => {
      const t = VM.todayStr(), tm = VM.tomorrowStr(), y = (() => { const d = new Date(); d.setDate(d.getDate()-1); return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0'); })();
      const s = VM.defaultState();
      s.settings.firstRun = false;
      const v1 = VM.makeVerse('bsb','john',3,16);
      const v2 = VM.makeVerse('bsb','ps',23,1);
      v2.stage = 3; v2.rounds = 1; v2.stageStartDate = t; v2.pool = [2,5,8,11]; v2.used = [0,1]; v2.poolStage = 3;
      const v3 = VM.makeVerse('web','john',3,16);
      v3.stage = 11; v3.rounds = 5; v3.completed = true; v3.completedAt = y; v3.lastReviewDate = y;
      const v4 = VM.makeVerse('bsb','ps',19,1);
      v4.stage = 2; v4.rounds = 0; v4.stageStartDate = tm;
      s.verses[v1.id] = v1; s.verses[v2.id] = v2; s.verses[v3.id] = v3; s.verses[v4.id] = v4;
      localStorage.setItem('vm_state_v1', JSON.stringify(s));
    })()`);
    await send('Page.navigate', { url: 'http://127.0.0.1:' + HTTP + '/index.html' });
    await sleep(1000);

    const homeText = await evaluate('document.body.innerText');
    ok(/verses ready today/.test(homeText), 'home tile shows due count');
    ok(/1 memorized/.test(homeText), 'home tile shows memorized count');
    await shot('03-home');

    // ---- today screen ----
    await evaluate('document.querySelector(\'[data-go="today"]\').click()');
    await sleep(300);
    const todayText = await evaluate('document.body.innerText');
    ok(/John 3:16/.test(todayText), 'today lists John 3:16');
    ok(/Psalms 23:1/.test(todayText), 'today lists Psalms 23:1');
    ok(/Memorized/.test(todayText), 'today shows memorized verse (review due)');
    ok(!/Psalms 19:1/.test(todayText), 'locked verse not in due list');
    ok(!/Skipped/.test(todayText), 'no skip state');
    await shot('04-today');

    // ---- practice: stage 1 (read & confirm) ----
    await evaluate('document.querySelector(\'.list-item\').click()'); // first due = John 3:16 (stage 1)
    await sleep(300);
    ok(await evaluate('document.body.innerText.includes("I")'), 'practice screen shown');
    const studiedBtn = await evaluate('!!document.querySelector(\'[data-act="studied"]\')');
    ok(studiedBtn, 'Day 1 shows "I\'ve studied it"');
    await shot('05-day1');
    await evaluate('document.querySelector(\'[data-act="studied"]\').click()');
    await sleep(300);
    const v1After = await evaluate('VM.getState().verses["bsb:john:3:16"].stage');
    ok(v1After === 2, 'studied -> stage 2 (' + v1After + ')');
    const startAfter = await evaluate('VM.getState().verses["bsb:john:3:16"].stageStartDate');
    ok(startAfter === await evaluate('VM.tomorrowStr()'), 'stage 2 starts tomorrow');

    // ---- practice: stage 3 fill-in-the-blank ----
    await evaluate('VM.navigate("practice", { id: "bsb:ps:23:1", mode: "stage" })');
    await sleep(300);
    const blanks = await evaluate('document.querySelectorAll(".blank").length');
    ok(blanks >= 1, 'blanks rendered (' + blanks + ')');
    const bannerText = await evaluate('document.querySelector(".banner").innerText');
    ok(/Stage 3 — 20% of words hidden. Round 2 of 5 today/.test(bannerText), 'stage banner correct: ' + bannerText);
    const dots = await evaluate('document.querySelectorAll(".dots i.done").length + "," + document.querySelectorAll(".dots i.cur").length');
    ok(dots === '1,1', 'dots show 1 done + 1 current (' + dots + ')');
    await shot('06-practice');

    // wrong answer
    await evaluate(`(() => {
      const inp = document.querySelector('.blank');
      inp.value = 'zzz';
      inp.dispatchEvent(new Event('input', { bubbles: true }));
      document.querySelector('[data-act="check"]').click();
    })()`);
    await sleep(200);
    const errMsg = await evaluate('document.querySelector("#pmsg").innerText');
    ok(/still wrong/.test(errMsg), 'wrong answer message: ' + errMsg);
    ok(await evaluate('document.querySelector(".blank.wrong") !== null'), 'wrong blank marked red');

    // empty check message
    await evaluate(`(() => {
      document.querySelectorAll('.blank').forEach(i => { i.value=''; i.dispatchEvent(new Event('input',{bubbles:true})); });
      document.querySelector('[data-act="check"]').click();
    })()`);
    await sleep(200);
    ok(/Fill in every blank/.test(await evaluate('document.querySelector("#pmsg").innerText')), 'empty check message');

    // correct answers -> round complete
    await evaluate(`(() => {
      document.querySelectorAll('.blank').forEach(inp => {
        const i = parseInt(inp.getAttribute('data-i'), 10);
        const toks = VM.getSession().tokens;
        inp.value = toks[i].core;
        inp.dispatchEvent(new Event('input', { bubbles: true }));
      });
      document.querySelector('[data-act="check"]').click();
    })()`);
    await sleep(300);
    const okMsg = await evaluate('document.querySelector("#pactions .msg") ? document.querySelector("#pactions .msg").innerText : ""');
    ok(/Round 2 of 5 complete/.test(okMsg), 'round complete message: ' + okMsg);
    ok(await evaluate('VM.getState().verses["bsb:ps:23:1"].rounds === 2'), 'rounds persisted as 2');
    ok(await evaluate('VM.getState().verses["bsb:ps:23:1"].used.length === 4'), 'used plan updated');
    await shot('07-round-complete');

    // next round
    await evaluate('document.querySelector(\'[data-act="next"]\').click()');
    await sleep(300);
    ok(await evaluate('document.querySelectorAll(".blank").length >= 1'), 'next round renders blanks');
    ok(/Round 3 of 5/.test(await evaluate('document.querySelector(".banner").innerText')), 'banner shows round 3');

    // show answers
    await evaluate('document.querySelector(\'[data-act="show"]\').click()');
    await sleep(300);
    ok(/answers were shown/.test(await evaluate('document.querySelector("#pactions").innerText')), 'show answers notes it');
    ok(await evaluate('VM.getState().verses["bsb:ps:23:1"].rounds === 3'), 'show answers completes round');

    // leave practice (round done -> no confirm)
    await evaluate('VM.goBack()');
    await sleep(300);

    // ---- review mode ----
    await evaluate('VM.navigate("practice", { id: "web:john:3:16", mode: "review" })');
    await sleep(300);
    const reviewBanner = await evaluate('document.querySelector(".banner").innerText');
    ok(/Memorized! Daily review/.test(reviewBanner), 'review banner: ' + reviewBanner);
    await evaluate(`(() => {
      document.querySelectorAll('.blank').forEach(inp => {
        const i = parseInt(inp.getAttribute('data-i'), 10);
        inp.value = VM.getSession().tokens[i].core;
        inp.dispatchEvent(new Event('input', { bubbles: true }));
      });
      document.querySelector('[data-act="check"]').click();
    })()`);
    await sleep(300);
    ok(/Review complete for today/.test(await evaluate('document.querySelector("#pactions").innerText')), 'review complete message');
    ok(await evaluate('VM.getState().verses["web:john:3:16"].lastReviewDate === VM.todayStr()'), 'review date persisted');
    await shot('08-review');

    // ---- add a verse via reference search ----
    await evaluate('VM.navigate("add", {})');
    await sleep(300);
    await evaluate(`(() => {
      const inp = document.querySelector('#refsearch');
      inp.value = 'John 3:16';
      document.querySelector('[data-act="find"]').click();
    })()`);
    await sleep(300);
    const searchMsg = await evaluate('document.querySelector("#searchmsg").innerText');
    ok(/checked 1 verse/.test(searchMsg), 'reference search reports: ' + searchMsg);
    ok(await evaluate('document.querySelectorAll(".check-row input:checked").length === 1'), 'verse checked');
    await shot('09-add');
    await evaluate('document.querySelector(\'[data-act="confirm"]\').click()');
    await sleep(400);
    ok(await evaluate('!!VM.getState().verses["bsb:john:3:16"]'), 'confirm keeps existing verse');
    const addedToast = await evaluate('document.querySelector(".toast") ? document.querySelector(".toast").innerText : ""');
    ok(/already saved/.test(addedToast), 'duplicate reported: ' + addedToast);

    // ---- browse ----
    await evaluate('VM.navigate("browse", {})');
    await sleep(300);
    const browseText = await evaluate('document.body.innerText');
    ok(/In the beginning God created/.test(browseText), 'browse shows Genesis 1');
    await evaluate('document.querySelector(".addbtn").click()');
    await sleep(400);
    const addToast = await evaluate('(() => { const ts = document.querySelectorAll(".toast"); return ts.length ? ts[ts.length - 1].innerText : ""; })()');
    ok(/Day 1 ready/.test(addToast), 'browse add toast: ' + addToast);
    await shot('10-browse');

    // ---- settings: dark theme + reminder status ----
    await evaluate('VM.navigate("settings", {})');
    await sleep(300);
    await evaluate('document.querySelector(\'[data-theme="dark"]\').click()');
    await sleep(300);
    ok(await evaluate('document.documentElement.getAttribute("data-theme") === "dark"'), 'dark theme applied');
    ok(await evaluate('VM.getState().settings.theme === "dark"'), 'theme persisted');
    const statusLine = await evaluate('document.querySelector("#notifstatus").innerText');
    ok(statusLine.length > 10, 'reminder status line: ' + statusLine.slice(0, 80));
    await shot('11-settings-dark');

    // ---- skip / undo from today ----
    await evaluate('VM.navigate("today", {})');
    await sleep(300);
    await evaluate('document.querySelector(\'[data-act="skipall"]\').click()');
    await sleep(400);
    ok(!!await evaluate('document.querySelector(\'[data-act="unskip"]\')'), 'skip all -> day skipped state with undo');
    await evaluate('document.querySelector(\'[data-act="unskip"]\').click()');
    await sleep(400);
    ok(!await evaluate('document.querySelector(\'[data-act="unskip"]\')') && await evaluate('document.querySelectorAll(".list-item").length > 0'), 'undo skip restores the due list');

    // ---- PWA checks ----
    const swReg = await evaluate('navigator.serviceWorker.getRegistration().then(r => !!r)');
    ok(swReg === true, 'service worker registered over http');
    const manifestOk = await evaluate('fetch("manifest.webmanifest").then(r => r.ok)');
    ok(manifestOk === true, 'manifest served');

    // ---- mobile viewport: app shell checks + screenshots ----
    await send('Emulation.setDeviceMetricsOverride', { width: 414, height: 896, deviceScaleFactor: 2, mobile: true });
    await sleep(500);
    await evaluate('VM.navigate("home", {})');
    await sleep(400);
    ok(await evaluate('getComputedStyle(document.getElementById("tabbar")).display !== "none"'), 'mobile tab bar visible');
    await shot('12-mobile-home');
    await evaluate('VM.navigate("practice", { id: "bsb:ps:23:1", mode: "stage" })');
    await sleep(400);
    ok(await evaluate('getComputedStyle(document.getElementById("tabbar")).display === "none"'), 'tab bar hidden during practice');
    await shot('13-mobile-practice');
    await evaluate('VM.navigate("settings", {})');
    await sleep(400);
    await shot('14-mobile-settings');
    await send('Emulation.clearDeviceMetricsOverride', {});
    await sleep(300);

    // console/page errors
    ok(consoleErrors.length === 0, 'no console errors' + (consoleErrors.length ? ': ' + consoleErrors.join(' | ') : ''));
    ok(pageErrors.length === 0, 'no page exceptions' + (pageErrors.length ? ': ' + pageErrors.join(' | ') : ''));

    ws.close();
  } catch (e) {
    ok(false, 'smoke crashed: ' + e.message);
  } finally {
    cleanup();
  }

  console.log('\n' + (failed === 0 ? 'BROWSER SMOKE: ALL PASS' : 'BROWSER SMOKE FAILURES') + ' — ' + passed + ' passed, ' + failed + ' failed');
  if (failures.length) console.log(failures.map(f => ' - ' + f).join('\n'));
  process.exit(failed === 0 ? 0 : 1);

  async function shot(name) {
    try {
      const r = await send('Page.captureScreenshot', { format: 'png' });
      fs.writeFileSync(path.join(SHOTS, name + '.png'), Buffer.from(r.data, 'base64'));
    } catch (e) { console.log('  (shot ' + name + ' failed: ' + e.message + ')'); }
  }
}

main();