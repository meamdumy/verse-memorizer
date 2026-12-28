'use strict';
const { spawn } = require('child_process');
const path = require('path');
const fs = require('fs');
const os = require('os');
const ROOT = path.resolve(__dirname, '..');
const APP = path.join(ROOT, 'dist', 'VerseMemorizer.html');
const CHROME = process.env.CHROME_PATH || (process.platform === 'win32' ? 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe' : '/usr/bin/google-chrome');
const PORT = 9336;
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function main() {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'vm-dbg3-'));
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
      errors.push((m.params.exceptionDetails.exception ? m.params.exceptionDetails.exception.description : JSON.stringify(m.params.exceptionDetails)).slice(0, 400));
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
  await ev('document.querySelector(\'[data-go="today"]\').click()');
  await sleep(400);

  console.log('entry textContent:', JSON.stringify(await ev('document.querySelector(".ventry").textContent')));
  console.log('data-vid:', await ev('document.querySelector(".ventry").getAttribute("data-vid")'));
  console.log('refLabel:', await ev('window.VMCore.refLabel("bsb","ps",23,1)'));
  console.log('book name:', await ev('window.VMCore.getBook("bsb","ps").name'));
  console.log('indexOf Psalm 23:1:', await ev('document.body.textContent.indexOf("Psalm 23:1")'));
  console.log('indexOf Psalms 23:1:', await ev('document.body.textContent.indexOf("Psalms 23:1")'));

  // click the entry directly
  await ev('document.querySelector(".ventry").click()');
  await sleep(600);
  console.log('\nafter direct .click():');
  console.log('blanks:', await ev('document.querySelectorAll("input.blank").length'));
  console.log('p-studied/p-check present:', await ev('!!document.querySelector("#p-check")'));
  console.log('body:', JSON.stringify((await ev('document.body.textContent')).slice(0, 260)));
  console.log('ERRORS:', JSON.stringify(errors, null, 1));
  ws.close(); chrome.kill();
}
main().catch(e => { console.error(e); process.exit(1); });
