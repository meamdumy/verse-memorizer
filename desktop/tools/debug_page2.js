'use strict';
const { spawn } = require('child_process');
const path = require('path');
const fs = require('fs');
const os = require('os');
const ROOT = path.resolve(__dirname, '..');
const APP = path.join(ROOT, 'dist', 'VerseMemorizer.html');
const CHROME = process.env.CHROME_PATH || (process.platform === 'win32' ? 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe' : '/usr/bin/google-chrome');
const PORT = 9335;
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function main() {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'vm-dbg2-'));
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run',
    '--remote-debugging-port=' + PORT, '--user-data-dir=' + profile,
    '--allow-file-access-from-files', 'file:///' + APP.replace(/\\/g, '/')], { stdio: 'ignore' });
  let page = null;
  for (let i = 0; i < 60 && !page; i++) {
    await sleep(500);
    try {
      const t = await (await fetch('http://127.0.0.1:' + PORT + '/json')).json();
      page = t.find(x => x.type === 'page');
    } catch (e) {}
  }
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  let id = 0; const pending = new Map(); const errors = [];
  ws.addEventListener('message', ev => {
    const m = JSON.parse(ev.data);
    if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
    else if (m.method === 'Runtime.exceptionThrown') {
      errors.push((m.params.exceptionDetails.exception ? m.params.exceptionDetails.exception.description : JSON.stringify(m.params.exceptionDetails)).slice(0, 500));
    }
  });
  const send = (method, params) => new Promise(res => { const i = ++id; pending.set(i, res); ws.send(JSON.stringify({ id: i, method, params: params || {} })); });
  const ev = async e => {
    const r = await send('Runtime.evaluate', { expression: e, returnByValue: true });
    if (r.result && r.result.exceptionDetails) return 'EXC: ' + (r.result.exceptionDetails.exception ? r.result.exceptionDetails.exception.description.slice(0, 300) : '?');
    return r.result && r.result.result ? r.result.result.value : undefined;
  };
  await new Promise(r => ws.addEventListener('open', r));
  await send('Runtime.enable', {});
  await sleep(2500);

  // seed: skip firstRun, add a stage-3 psalm due today
  await ev(`(function(){
    var t = window.VMCore.todayStr();
    var s = { verses: { "bsb:ps:23:1": {
      id: "bsb:ps:23:1", translation: "bsb", abbrev: "ps", chapter: 23, verse: 1,
      addedAt: Date.now() - 1000, stage: 3, rounds: 0, stageStartDate: t, stageDoneDate: null,
      completed: false, completedAt: null, lastReviewDate: null, skippedDate: null,
      pool: [], used: [], poolStage: null } },
      settings: { theme: "system", textSize: "normal", notifEnabled: false, notifHour: 7, notifMin: 0, lastNotifiedDate: null, firstRun: false } };
    localStorage.setItem("vm_state_v1", JSON.stringify(s));
  })()`);
  await ev('location.reload()');
  await sleep(2500);
  console.log('home:', await ev('!!document.querySelector(".tiles")'));
  await ev('document.querySelector(\'[data-go="today"]\').click()');
  await sleep(400);
  console.log('today entries:', await ev('document.querySelectorAll(".ventry").length'));
  console.log('today text:', (await ev('document.body.textContent')).slice(0, 220));

  // direct drawRound test in page
  console.log('\ndrawRound direct:', await ev(`(function(){
    try {
      var s = JSON.parse(localStorage.getItem("vm_state_v1"));
      var v = s.verses["bsb:ps:23:1"];
      var text = window.VMCore.verseText(v.translation, v.abbrev, v.chapter, v.verse);
      var toks = window.VMCore.tokenize(text);
      var hide = window.VMCore.hideableIndices(toks);
      var d = window.VMCore.drawRound(v, v.stage, hide.length);
      return JSON.stringify({ text: text.slice(0,60), hideable: hide.length, drawn: d, pool: v.pool.length });
    } catch (e) { return 'EXC ' + e.message; }
  })()`));

  await ev(`(function(){
    var entries = document.querySelectorAll(".ventry");
    for (var i = 0; i < entries.length; i++) {
      if (entries[i].textContent.indexOf("Psalm 23:1") >= 0) { entries[i].click(); return; }
    }
  })()`);
  await sleep(600);
  console.log('\nafter entry click:');
  console.log('blanks:', await ev('document.querySelectorAll("input.blank").length'));
  console.log('heading:', await ev('document.querySelector("#screen-heading") ? document.querySelector("#screen-heading").textContent : null'));
  console.log('body:', (await ev('document.body.textContent')).slice(0, 400));
  console.log('\nERRORS:', JSON.stringify(errors, null, 1));
  ws.close(); chrome.kill();
}
main().catch(e => { console.error(e); process.exit(1); });
