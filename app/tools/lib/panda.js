/* Drives Lightpanda: a small, quick browser with no window. It works out where
   things are but draws nothing, so pictures and film still need chrome.js.
   It has no Windows version; there it runs in a WSL system named "lightpanda". */
const { spawn } = require('child_process'); const fs = require('fs'), path = require('path'), { fileURLToPath } = require('url');
const { hands } = require('./chrome.js');
const HOST = 'http://app.test/', TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.webmanifest': 'application/manifest+json', '.png': 'image/png' };
const quiet = { ...process.env, LIGHTPANDA_DISABLE_TELEMETRY: 'true', WSLENV: 'LIGHTPANDA_DISABLE_TELEMETRY:' + (process.env.WSLENV || '') };
const [cmd, ...pre] = process.platform === 'win32' ? ['wsl.exe', '-d', 'lightpanda', '--cd', '/', '--exec', '/usr/local/bin/lightpanda'] : [process.env.LIGHTPANDA || 'lightpanda'];
/** The one thing the app asks for that it doesn't have. Nothing is drawn, so nothing is ever mid-movement. */
const GAPS = `document.getAnimations ||= () => [];`;
/** Its positions are rough, so a tap goes to the thing itself rather than to a point on the screen.
    That proves the thing works, not that a finger can reach it: chrome.js checks that. */
const PRESS = `((sel, kind) => { const el = Array.isArray(sel) ? [...document.querySelectorAll('dialog[open]')].at(-1) || document.elementFromPoint(...sel) : document.querySelector(sel); if (!el) throw new Error('not on screen: ' + sel); if (el.closest('[inert]')) throw new Error('out of reach: ' + sel);
  const o = { bubbles: true, cancelable: true, composed: true, button: 0, pointerId: 1, isPrimary: true, pointerType: kind };
  el.dispatchEvent(new PointerEvent('pointerdown', o)); if (el.dispatchEvent(new MouseEvent('mousedown', o))) { const to = el.closest('button,input,textarea,select,a[href],summary,[tabindex]'); to ? to.focus() : document.activeElement?.blur?.(); }
  el.dispatchEvent(new PointerEvent('pointerup', o)); el.dispatchEvent(new MouseEvent('mouseup', o)); el.click(); })`;
/** What browsers do by themselves when Escape is pressed with a dialog open. */
const ESCAPE = `(d => { if (d && d.dispatchEvent(new Event('cancel', { cancelable: true }))) d.close(); })([...document.querySelectorAll('dialog[open]')].at(-1))`;
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function launch() {
  const port = 20000 + Math.floor(Math.random() * 20000), pages = new Set(); let log = '';
  const proc = spawn(cmd, [...pre, 'serve', '--host', '127.0.0.1', '--port', String(port), '--cdp-max-connections', '64', '--cdp-max-message-size', '33554432', '--log-level', 'error', '--timezone', Intl.DateTimeFormat().resolvedOptions().timeZone], { env: quiet, stdio: ['ignore', 'pipe', 'pipe'] });
  for (const s of [proc.stdout, proc.stderr]) s.on('data', d => { log = (log + d).slice(-4000); });
  const connect = async () => { for (let i = 0; ; i++) { const ws = new WebSocket(`ws://127.0.0.1:${port}/`); if (await new Promise(r => { ws.onopen = () => r(true); ws.onerror = () => r(false); })) return ws; if (i > 80 || proc.exitCode !== null) throw new Error('Lightpanda did not start: ' + log); await sleep(100); } };

  /** One connection a page: nothing is shared between tests. */
  async function page(v = {}) {
    const ws = await connect(), wait = new Map(), subs = [], errors = []; let id = 0, dir = '';
    const send = (method, params = {}, sessionId) => new Promise((ok, no) => { const n = ++id; wait.set(n, [ok, no, method]); ws.send(JSON.stringify({ id: n, method, params, sessionId })); });
    ws.onmessage = e => { const m = JSON.parse(e.data); if (!m.id) return subs.forEach(s => s(m)); const w = wait.get(m.id); wait.delete(m.id); if (w) m.error ? w[1](new Error(w[2] + ': ' + m.error.message)) : w[0](m.result); };
    ws.onclose = () => { for (const [, no, method] of wait.values()) no(new Error(method + ': Lightpanda hung up. ' + log.slice(-600))); wait.clear(); };
    const { browserContextId } = await send('Target.createBrowserContext'), { targetId } = await send('Target.createTarget', { url: 'about:blank', browserContextId });
    const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true }), S = (m, p) => send(m, p, sessionId);
    subs.push(m => {
      if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
      if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errors.push('console: ' + m.params.args.map(a => a.value || a.description).join(' '));
      if (m.method === 'Fetch.requestPaused') { // it can't see this disk, so hand it the files
        const u = new URL(m.params.request.url), file = path.join(dir, decodeURIComponent(u.pathname)), here = u.origin + '/' === HOST && file.startsWith(dir) && fs.existsSync(file);
        S('Fetch.fulfillRequest', { requestId: m.params.requestId, responseCode: here ? 200 : 404, responseHeaders: [{ name: 'Content-Type', value: TYPES[path.extname(file)] || 'text/plain' }], body: here ? fs.readFileSync(file).toString('base64') : '' }).catch(() => {}); }
    });
    await S('Page.enable'); await S('Runtime.enable'); await S('Fetch.enable', { patterns: [{ urlPattern: '*' }] });
    await S('Emulation.setDeviceMetricsOverride', { width: v.width || 390, height: v.height || 844, deviceScaleFactor: 1, mobile: !!v.mobile });
    if (v.mobile) await S('Emulation.setTouchEmulationEnabled', { enabled: true });
    await S('Page.addScriptToEvaluateOnNewDocument', { source: GAPS });
    const close = async () => { pages.delete(close); ws.onclose = null; ws.close(); }; pages.add(close);
    const p = hands({ S, v, errors, on: f => subs.push(f), close }), open = p.goto, key = p.key;
    p.rough = true; // positions are approximate here
    p.still = async () => { await p.sleep(90); await p.until(`document.querySelectorAll('#stage .page').length<2&&!document.querySelector('dialog.leaving')`, 2500).catch(() => {}); await p.sleep(30); };
    p.key = async (k, ...more) => { const had = k === 'Escape' && await p.ev(`!!document.querySelector('dialog[open]')`); await key(k, ...more); if (had) await p.ev(ESCAPE); };
    p.tap = async sel => { await p.ev(`${PRESS}(${JSON.stringify(sel)}, '${v.mobile ? 'touch' : 'mouse'}')`); await p.sleep(60); };
    p.goto = u => { if (u.startsWith('file:')) { const f = fileURLToPath(u); dir = path.dirname(f); u = HOST + path.basename(f); } return open(u); };
    return p;
  }
  return { page, close: async () => { for (const c of [...pages]) await c(); proc.kill(); await sleep(50); } };
}
module.exports = { launch };
