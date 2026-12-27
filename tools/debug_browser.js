// Debug: check what the live browser executes. Usage: node tools/debug_browser.js <port> <url>
const port = process.argv[2] || '9334';
const url = process.argv[3] || 'http://127.0.0.1:8125/index.html';
(async () => {
  const res = await fetch('http://127.0.0.1:' + port + '/json/new?' + url, { method: 'PUT' });
  const t = await res.json();
  const ws = new WebSocket(t.webSocketDebuggerUrl);
  await new Promise(r => ws.addEventListener('open', r, { once: true }));
  let id = 0; const pend = new Map();
  ws.addEventListener('message', ev => { const m = JSON.parse(ev.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); } });
  const send = (method, params) => new Promise(r => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
  await send('Runtime.enable', {});
  await send('Page.navigate', { url });
  await new Promise(r => setTimeout(r, 1500));
  const ev = async (expr) => {
    const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true });
    return r.result && r.result.result ? r.result.result.value : JSON.stringify(r.result);
  };
  console.log('FN head:', await ev('typeof renderPracticeBody === "function" ? renderPracticeBody.toString().slice(0, 60) : "not-global"'));
  console.log('VM:', await ev('typeof VM'));
  console.log('initError:', await ev('window.__initError ? String(window.__initError) : "none"'));
  console.log('APP head:', await ev('document.querySelector("#app") ? document.querySelector("#app").innerHTML.slice(0, 150) : "NOAPP"'));
  ws.close();
  process.exit(0);
})().catch(e => { console.log('ERR', e.message); process.exit(1); });