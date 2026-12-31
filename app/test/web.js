/* Two things the main suite can't cover: installing and working offline, and Firefox.
   Usage: node test/web.js [shots-dir] */
const assert = require('node:assert/strict'), fs = require('fs'), os = require('os'), path = require('path'), http = require('http');
const { spawn } = require('child_process');
const { launch } = require('../tools/lib/chrome.js');
const { Core, SAMPLE, make, v, T, seed } = require('./sample.js');
const DIST = path.resolve(__dirname, '../dist'), SHOTS = process.argv[2];
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function offline() {
  const server = http.createServer((q, r) => { const f = path.join(DIST, decodeURIComponent(new URL(q.url, 'http://x').pathname)); if (!f.startsWith(DIST) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404).end(); return; } r.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' }).end(fs.readFileSync(f)); });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const url = `http://127.0.0.1:${server.address().port}/VerseMemorizer.html`, b = await launch(), p = await b.page({ width: 412, height: 860, mobile: true });
  await p.init(seed(SAMPLE.busy));
  await p.goto(url);
  await p.until(`navigator.serviceWorker.ready.then(()=>true)`, 8000);
  await p.until(`!!document.querySelector('link[rel=manifest]')`);
  await sleep(400);
  const { errors } = await p.S('Page.getAppManifest');
  assert.deepEqual(errors, [], 'the manifest is valid');
  const { installabilityErrors } = await p.S('Page.getInstallabilityErrors');
  assert.deepEqual(installabilityErrors.map(e => e.errorId).filter(e => e !== 'in-incognito'), []);
  console.log('  ok    can be installed');
  await new Promise(r => { server.close(r); server.closeAllConnections(); });
  await p.goto(url);
  await p.until(`!!document.querySelector('.btn.big')`);
  await p.goto(url + '?go=practice');
  await p.until(`!!document.querySelector('#verse .blank')`);
  console.log('  ok    opens and works with no connection at all, and shortcuts lead to practice');
  assert.deepEqual(p.errors.filter(e => !/Failed to|ERR_/.test(e)), []);
  await b.close();
}

async function firefox() {
  const exe = ['C:/Program Files/Mozilla Firefox/firefox.exe', '/usr/bin/firefox', '/Applications/Firefox.app/Contents/MacOS/firefox'].find(f => fs.existsSync(f));
  if (!exe) return console.log('  skip  Firefox isn’t installed here');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vm-ff-'));
  fs.writeFileSync(path.join(dir, 'user.js'), 'user_pref("datareporting.policy.dataSubmissionEnabled", false);\nuser_pref("browser.shell.checkDefaultBrowser", false);\nuser_pref("app.update.enabled", false);\n');
  const proc = spawn(exe, ['--headless', '--no-remote', '--profile', dir, '--remote-debugging-port=0', '--window-size=1360,900'], { stdio: ['ignore', 'pipe', 'pipe'] });
  const at = await new Promise((ok, no) => { let s = ''; const t = setTimeout(() => no(new Error('Firefox did not start')), 25000); for (const o of [proc.stderr, proc.stdout]) o.on('data', d => { s += d; const m = /WebDriver BiDi listening on (ws:\S+)/.exec(s); if (m) { clearTimeout(t); ok(m[1]); } }); });
  const ws = new WebSocket(at + '/session');
  await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = no; });
  let id = 0; const wait = new Map(), errors = [];
  ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id) { const w = wait.get(m.id); wait.delete(m.id); m.type === 'error' ? w[1](new Error(m.message)) : w[0](m.result); } else if (m.method === 'log.entryAdded' && m.params.level === 'error') errors.push(m.params.text); };
  const send = (method, params = {}) => new Promise((ok, no) => { wait.set(++id, [ok, no]); ws.send(JSON.stringify({ id, method, params })); });
  await send('session.new', { capabilities: {} });
  await send('session.subscribe', { events: ['log.entryAdded'] });
  const { context } = await send('browsingContext.create', { type: 'tab' }), url = 'file:///' + path.join(DIST, 'VerseMemorizer.html').replace(/\\/g, '/');
  const ev = async x => { const r = await send('script.evaluate', { expression: `(async()=>JSON.stringify(await (${x})))()`, target: { context }, awaitPromise: true }); if (r.type === 'exception') throw new Error(r.exceptionDetails.text); return r.result.value === undefined ? undefined : JSON.parse(r.result.value); };
  const until = async x => { for (let i = 0; i < 80; i++) { if (await ev(x).catch(() => false)) return; await sleep(60); } throw new Error('Firefox: still waiting for ' + x.slice(0, 90)); };
  const open = async (state, size) => { await send('browsingContext.setViewport', { context, viewport: size }); await send('browsingContext.navigate', { context, url, wait: 'complete' }); await ev(`(localStorage.setItem('vm_state_v1', ${JSON.stringify(JSON.stringify(state))}), localStorage.removeItem('vm_texts_v5'), 1)`); await send('browsingContext.navigate', { context, url, wait: 'complete' }); await until(`!!document.querySelector('.page h1')`); };
  const shot = async name => { if (!SHOTS) return; await sleep(500); fs.mkdirSync(SHOTS, { recursive: true }); const { data } = await send('browsingContext.captureScreenshot', { context }); fs.writeFileSync(path.join(SHOTS, `firefox-${name}.png`), Buffer.from(data, 'base64')); };
  const keys = async s => { await send('input.performActions', { context, actions: [{ type: 'key', id: 'k', actions: [...s].flatMap(c => [{ type: 'keyDown', value: c }, { type: 'keyUp', value: c }]) }] }); };
  try {
    await open(make([v('bsb:ps:23:1', { stage: 11, stageStartDate: T })]), { width: 412, height: 860 });
    await ev(`(document.querySelector('.btn.big').click(),1)`);
    await until(`document.activeElement.matches('input.blank')`);
    await sleep(500);
    await shot('practice');
    await keys('the lord is my shepherd i shall not want ');
    await until(`document.querySelector('.p-say')?.innerText.startsWith('Round 1 of 5 done. No mistakes')`);
    await keys('\uE007');
    await until(`document.activeElement.matches('input.blank')`);
    console.log('  ok    Firefox: a round typed on the keyboard, Enter for the next');
    await open(SAMPLE.busy, { width: 1360, height: 860 });
    await shot('home');
    await keys('v');
    await until(`!!document.querySelector('.split')`);
    await shot('verses');
    await keys('a');
    await until(`!!document.querySelector('#find')`);
    await sleep(300);
    await keys('wings like eagles');
    await until(`/Isaiah 40:31/.test(document.querySelector('#found').innerText)`);
    await keys('\uE00C');
    await until(`document.querySelector('.pg-home')`);
    await ev(`(document.querySelector('[data-do=openSettings]').click(),1)`);
    await until(`!!document.querySelector('.settings')`);
    await ev(`(document.querySelector('[data-k=theme][data-v=dark]').click(),1)`);
    await until(`document.documentElement.dataset.mode==='dark'`);
    await shot('settings');
    assert.deepEqual(errors, []);
    console.log('  ok    Firefox: shortcuts, search, side-by-side verses and themes, with no errors');
  } finally { ws.close(); proc.kill(); await sleep(500); try { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch { /* still letting go */ } }
}
Promise.allSettled([offline(), firefox()]).then(r => { const bad = r.filter(x => x.status === 'rejected'); bad.forEach(x => console.log('  FAIL  ' + x.reason.message.split('\n').slice(0, 6).join('\n        '))); process.exit(bad.length ? 1 : 0); });
