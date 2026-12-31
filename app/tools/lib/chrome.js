/* Drives the Chrome or Edge already on this machine. No downloads, no dependencies. */
const { spawn } = require('child_process'); const fs = require('fs'), path = require('path'), os = require('os');
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
/** Speak to one already-running page, such as the app inside an emulator. */
async function attach(url) {
  const ws = new WebSocket(url); await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = no; });
  let id = 0; const wait = new Map(); ws.onmessage = e => { const m = JSON.parse(e.data), w = wait.get(m.id); if (w) { wait.delete(m.id); m.error ? w[1](new Error(m.error.message)) : w[0](m.result); } };
  const S = (method, params = {}) => new Promise((ok, no) => { wait.set(++id, [ok, no]); ws.send(JSON.stringify({ id, method, params })); setTimeout(() => wait.has(id) && no(new Error('no answer to ' + method)), 15000); });
  const p = { S, close: () => ws.close(), sleep: ms => new Promise(r => setTimeout(r, ms)), ev: async x => { const r = await S('Runtime.evaluate', { expression: x, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result.value; },
    until: async (x, ms = 8000) => { const end = Date.now() + ms; for (;;) { const r = await p.ev(x).catch(() => 0); if (r) return r; if (Date.now() > end) throw new Error('still waiting for: ' + x.slice(0, 120)); await p.sleep(120); } } };
  return p;
}

/** Everything a test does to a page, whichever browser it is in. */
function hands({ S, v, errors, on, close }) {
  const p = { S, errors,
    ev: async (expr) => { const r = await S('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result.value; },
    init: (src) => S('Page.addScriptToEvaluateOnNewDocument', { source: src }),
    goto: async (u) => { const done = new Promise(ok => on(m => { if (m.method === 'Page.loadEventFired') ok(); })); await S('Page.navigate', { url: u }); await done; },
    shot: async (file, o = {}) => { const r = await S('Page.captureScreenshot', { format: 'png', ...o }); fs.writeFileSync(file, Buffer.from(r.data, 'base64')); },
    type: (t) => S('Input.insertText', { text: t }),
    key: async (key, code, vk) => { const o = { key, code: code || key, windowsVirtualKeyCode: vk || { Enter: 13, Escape: 27, ArrowDown: 40, Backspace: 8 }[key] || 0, ...(key === 'Enter' ? { text: '\r' } : {}) }; await S('Input.dispatchKeyEvent', { type: 'keyDown', ...o }); await S('Input.dispatchKeyEvent', { type: 'keyUp', ...o }); },
    /** Wait until nothing on the page is moving. */
    still: () => p.ev(`(async()=>{await new Promise(r=>setTimeout(r,90)); for(let i=0;i<4;i++){await new Promise(r=>requestAnimationFrame(()=>setTimeout(r,30))); const a=document.getAnimations().filter(x=>x.playState==='running'&&x.effect.getComputedTiming().endTime<3000); if(!a.length&&i) return true; await Promise.race([Promise.all(a.map(x=>x.finished.catch(()=>{}))),new Promise(r=>setTimeout(r,1500))]);} return true})()`),
    /** Where an element is, once it has stopped moving. */
    at: async (sel) => p.ev(`(async()=>{const el=document.querySelector(${JSON.stringify(sel)}); if(!el) throw new Error('not on screen: '+${JSON.stringify(sel)}); el.scrollIntoViewIfNeeded?.(); let a; for(let i=0;i<40;i++){const r=el.getBoundingClientRect(); const b=[r.x+r.width/2,r.y+r.height/2]; if(a&&Math.abs(a[0]-b[0])<.5&&Math.abs(a[1]-b[1])<.5) return b; a=b; await new Promise(q=>setTimeout(q,25));} return a})()`),
    tap: async (sel) => { const [x, y] = Array.isArray(sel) ? sel : await p.at(sel);
      if (v.mobile) { await S('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] }); await S('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); }
      else { await S('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 }); await S('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 }); } await p.sleep(60); },
    swipe: async (x0, y0, x1, y1, { steps = 10, pause = 8, cancel } = {}) => { await S('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: x0, y: y0 }] });
      for (let i = 1; i <= steps; i++) { await S('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x0 + ((x1 - x0) * i) / steps, y: y0 + ((y1 - y0) * i) / steps }] }); await p.sleep(pause); }
      await S('Input.dispatchTouchEvent', { type: cancel ? 'touchCancel' : 'touchEnd', touchPoints: [] }); await p.sleep(400); },
    keys: async (text) => { for (const c of text) { const code = c === ' ' ? 'Space' : /[a-z]/i.test(c) ? 'Key' + c.toUpperCase() : ''; await S('Input.dispatchKeyEvent', { type: 'keyDown', key: c, code, text: c, windowsVirtualKeyCode: c.toUpperCase().charCodeAt(0) }); await S('Input.dispatchKeyEvent', { type: 'keyUp', key: c, code }); } },
    until: async (expr, ms = 4000) => { const end = Date.now() + ms; for (;;) { const r = await p.ev(expr); if (r) return r; if (Date.now() > end) throw new Error('still waiting for: ' + expr.slice(0, 140)); await p.sleep(40); } },
    sleep: (ms) => new Promise(r => setTimeout(r, ms)), close };
  return p;
}

async function launch(opts = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vm-chrome-'));
  const proc = spawn(CHROME, ['--headless=new', '--remote-debugging-port=0', '--user-data-dir=' + dir, '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--disable-background-networking', '--disable-sync', '--hide-scrollbars', '--allow-file-access-from-files', 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
  const url = await new Promise((ok, no) => { let b = ''; const t = setTimeout(() => no(new Error('chrome start timeout')), 20000); proc.stderr.on('data', d => { b += d; const m = /DevTools listening on (ws:\S+)/.exec(b); if (m) { clearTimeout(t); ok(m[1]); } }); });
  const ws = new WebSocket(url); await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = no; });
  let id = 0; const wait = new Map(), subs = [];
  ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id) { const w = wait.get(m.id); wait.delete(m.id); m.error ? w[1](new Error(w[2] + ': ' + m.error.message)) : w[0](m.result); } else subs.forEach(s => s(m)); };
  const send = (method, params = {}, sessionId) => new Promise((ok, no) => { const n = ++id; wait.set(n, [ok, no, method]); ws.send(JSON.stringify({ id: n, method, params, sessionId })); });
  async function page(v = {}) {
    const { browserContextId } = await send('Target.createBrowserContext'); const { targetId } = await send('Target.createTarget', { url: 'about:blank', browserContextId });
    const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
    const S = (m, p) => send(m, p, sessionId); const errors = [];
    subs.push(m => { if (m.sessionId !== sessionId) return; if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text); if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errors.push('console: ' + m.params.args.map(a => a.value || a.description).join(' ')); });
    await S('Page.enable'); await S('Runtime.enable');
    await S('Emulation.setDeviceMetricsOverride', { width: v.width || 390, height: v.height || 844, deviceScaleFactor: v.dpr || 1, mobile: !!v.mobile });
    if (v.mobile) await S('Emulation.setTouchEmulationEnabled', { enabled: true });
    if (v.cpu) await S('Emulation.setCPUThrottlingRate', { rate: v.cpu });
    return hands({ S, v, errors, on: f => subs.push(m => { if (m.sessionId === sessionId) f(m); }), close: () => send('Target.closeTarget', { targetId }) });
  }
  return { page, close: async () => { try { await send('Browser.close'); } catch (e) {} await new Promise(r => { proc.on('exit', r); setTimeout(r, 3000); }); try { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch (e) {} } };
}
module.exports = { launch, attach, hands };
