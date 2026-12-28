'use strict';
// Render the Android launcher icons (full legacy icon + adaptive foreground)
// from android/icon.html via headless Chrome, into android/res/mipmap-xxxhdpi/.
const { spawn } = require('child_process');
const path = require('path');
const fs = require('fs');
const os = require('os');
const ROOT = path.resolve(__dirname, '..');
const A = path.join(ROOT, 'android');
const OUT = path.join(A, 'res', 'mipmap-xxxhdpi');
const ICON = path.join(A, 'icon.html');
const CHROME = process.env.CHROME_PATH || (process.platform === 'win32' ? 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe' : '/usr/bin/google-chrome');
const PORT = 9351;
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function main() {
  fs.mkdirSync(OUT, { recursive: true });
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'vm-icon-'));
  const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run',
    '--remote-debugging-port=' + PORT, '--user-data-dir=' + profile], { stdio: 'ignore' });
  let page = null;
  for (let i = 0; i < 60 && !page; i++) {
    await sleep(400);
    try {
      const t = await (await fetch('http://127.0.0.1:' + PORT + '/json')).json();
      page = t.find(x => x.type === 'page');
    } catch (e) {}
  }
  if (!page) { chrome.kill(); throw new Error('no devtools page'); }
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  let id = 0; const pending = new Map();
  ws.addEventListener('message', ev => {
    const m = JSON.parse(ev.data);
    if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
  });
  const send = (method, params) => new Promise(res => {
    const i = ++id; pending.set(i, res);
    ws.send(JSON.stringify({ id: i, method, params: params || {} }));
  });
  await new Promise(r => ws.addEventListener('open', r));
  await send('Page.enable', {});

  async function render(variant, size, file) {
    await send('Emulation.setDeviceMetricsOverride', { width: size, height: size, deviceScaleFactor: 1, mobile: false });
    await send('Page.navigate', { url: 'file:///' + ICON.replace(/\\/g, '/') + '?variant=' + variant });
    await sleep(600);
    const r = await send('Page.captureScreenshot', {
      format: 'png', omitBackground: true,
      clip: { x: 0, y: 0, width: size, height: size, scale: 1 }
    });
    if (!r.result || !r.result.data) throw new Error('screenshot failed for ' + variant);
    fs.writeFileSync(path.join(OUT, file), Buffer.from(r.result.data, 'base64'));
    console.log('icon', file);
  }

  await render('full', 512, 'ic_launcher.png');
  await render('fg', 432, 'ic_fg.png');
  chrome.kill();
  console.log('done —', OUT);
}
main().catch(e => { console.error(e && e.message ? e.message : e); process.exit(1); });