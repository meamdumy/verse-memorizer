'use strict';
const { spawn } = require('child_process');
const path = require('path');
const fs = require('fs');
const os = require('os');
const ROOT = path.resolve(__dirname, '..');
const APP = path.join(ROOT, 'dist', 'VerseMemorizer.html');
const CHROME = process.env.CHROME_PATH || (process.platform === 'win32' ? 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe' : '/usr/bin/google-chrome');
const PORT = 9334;
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function main() {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'vm-dbg-'));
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
      errors.push(m.params.exceptionDetails.exception ? (m.params.exceptionDetails.exception.description || '').slice(0, 300) : JSON.stringify(m.params.exceptionDetails).slice(0, 300));
    } else if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') {
      errors.push('console: ' + m.params.args.map(a => a.value || a.description || '').join(' ').slice(0, 300));
    }
  });
  const send = (method, params) => new Promise(res => { const i = ++id; pending.set(i, res); ws.send(JSON.stringify({ id: i, method, params: params || {} })); });
  const ev = async e => {
    const r = await send('Runtime.evaluate', { expression: e, returnByValue: true });
    if (r.result && r.result.exceptionDetails) return 'EXC: ' + (r.result.exceptionDetails.exception ? r.result.exceptionDetails.exception.description.slice(0, 200) : '?');
    return r.result && r.result.result ? r.result.result.value : undefined;
  };
  await new Promise(r => ws.addEventListener('open', r));
  await send('Runtime.enable', {});
  await sleep(2500);

  console.log('BIBLE_DATA type:', await ev('typeof window.BIBLE_DATA'));
  console.log('keys:', await ev('window.BIBLE_DATA ? Object.keys(window.BIBLE_DATA) : null'));
  console.log('!!check:', await ev('!!(window.BIBLE_DATA && window.BIBLE_DATA.bsb && window.BIBLE_DATA.web)'));
  console.log('bsb len:', await ev('window.BIBLE_DATA && window.BIBLE_DATA.bsb.length'));

  await ev('document.querySelector("#w-start").click()');
  await sleep(300);
  console.log('\nafter w-start, tiles:', await ev('!!document.querySelector(".tiles")'));

  await ev('document.querySelector(\'[data-go="add"]\').click()');
  await sleep(300);
  console.log('add screen:', await ev('!!document.querySelector("#ref-search")'));

  console.log('parse test:', await ev('JSON.stringify(window.VMCore.parseReference("John 3:16"))'));
  console.log('book test:', await ev('window.VMCore.findBookAbbrev("John")'));
  console.log('verseText:', await ev('window.VMCore.verseText("bsb","john",3,16)'));

  await ev('document.querySelector("#ref-search").value = "John 3:16"');
  await ev('document.querySelector("#ref-go").click()');
  await sleep(400);
  console.log('\nafter search, body snippet:', (await ev('document.body.textContent')).slice(0, 400));
  console.log('checked boxes:', await ev('document.querySelectorAll(".checkrow input:checked").length'));

  console.log('\nERRORS so far:', JSON.stringify(errors, null, 1));
  ws.close(); chrome.kill();
}
main().catch(e => { console.error(e); process.exit(1); });
