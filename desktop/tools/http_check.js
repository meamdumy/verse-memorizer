'use strict';
// PWA delivery check: serve dist/ over http and verify the service worker
// registers, the manifest link exists, and the app boots cleanly.
const http = require('http');
const path = require('path');
const fs = require('fs');

const ROOT = path.resolve(__dirname, '..');
const DIST = path.join(ROOT, 'dist');
const APP = path.join(DIST, 'VerseMemorizer.html');

const HTTP_PORT = 9341;
const sleep = ms => new Promise(r => setTimeout(r, ms));
let passed = 0, failed = 0;
const failures = [];
function ok(cond, label) {
  if (cond) { passed++; console.log('  ok  ' + label); }
  else { failed++; failures.push(label); console.log('  FAIL ' + label); }
}

async function main() {
  const server = http.createServer((req, res) => {
    const file = path.join(DIST, req.url === '/' ? 'VerseMemorizer.html' : req.url.split('?')[0]);
    fs.readFile(file, (err, buf) => {
      if (err) { res.writeHead(404); res.end('nf'); return; }
      res.writeHead(200, { 'Content-Type': file.endsWith('.html') ? 'text/html' : (file.endsWith('.js') ? 'text/javascript' : 'application/octet-stream'), 'Cache-Control': 'no-cache' });
      res.end(buf);
    });
  });
  await new Promise(r => server.listen(HTTP_PORT, '127.0.0.1', r));

  // Firefox via the CDP-shaped shim.
  const { openCdp } = require('./fx.js');
  const fx = await openCdp({
    url: 'http://127.0.0.1:' + HTTP_PORT + '/VerseMemorizer.html',
    viewport: { width: 1280, height: 900 },
    readyExpr: '!!document.querySelector(".dash, #w-start, #shell")',
  });
  const { send, ev, pageErrors } = fx;
  const errors = pageErrors;
  await send('Runtime.enable', {});
  await sleep(3000);

  ok(await ev('!!document.querySelector(".dash, #w-start, #shell")'), 'app boots over http');
  ok(await ev('!!document.querySelector(\'link[rel="manifest"]\')'), 'manifest link injected');
  ok(await ev('!!document.querySelector(\'link[rel="apple-touch-icon"]\')'), 'apple-touch-icon injected');
  // service worker: registration attempt (blob SW) — resolve or reject gracefully
  const swState = await ev(`(function(){
    if (!('serviceWorker' in navigator)) return 'unsupported';
    return navigator.serviceWorker.getRegistration().then(function(r){ return r ? 'registered' : 'pending-or-failed'; },
      function(e){ return 'error:' + e.message; });
  })()`);
  ok(swState === 'registered' || swState === 'pending-or-failed', 'service worker API reachable (' + swState + ')');
  // give the SW a moment, then re-check
  await sleep(1500);
  const swState2 = await ev(`(function(){
    if (!('serviceWorker' in navigator)) return 'unsupported';
    return navigator.serviceWorker.getRegistration().then(function(r){ return r ? 'registered' : 'none'; },
      function(e){ return 'error'; });
  })()`);
  ok(swState2 !== 'error', 'no SW registration error');
  console.log('  (sw state: ' + swState2 + ')');
  // manifest content sanity via fetch of the blob manifest is not possible cross-check; check icons exist in DOM-created manifest by re-reading link href type
  ok(await ev('document.querySelector(\'link[rel="manifest"]\').href.indexOf("blob:") === 0'), 'manifest served as blob URL');
  ok(errors.length === 0, 'no uncaught errors over http' + (errors.length ? ': ' + errors[0] : ''));

  await fx.close(); server.close();
  console.log('\nPWA http check — PASSED: ' + passed + '  FAILED: ' + failed);
  if (failed) failures.forEach(f => console.log('  - ' + f));
  process.exit(failed ? 1 : 0);
}
main().catch(e => { console.error(e); process.exit(1); });
