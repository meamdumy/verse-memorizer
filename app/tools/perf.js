/* How fast it opens and how much memory it takes. Usage: node tools/perf.js [page.html ...] */
const path = require('path'); const { launch } = require('./lib/chrome.js'); const { seed, SAMPLE } = require('../test/sample.js');
const pages = process.argv.slice(2); if (!pages.length) pages.push(path.resolve(__dirname, '../dist/VerseMemorizer.html'));
(async () => { const b = await launch();
  for (const file of pages) { const rows = [];
    for (let i = 0; i < 5; i++) { const p = await b.page({ width: 412, height: 915, mobile: true, cpu: 4 }); await p.init(seed(SAMPLE.busy));
      await p.init(`window.__lt=0; new PerformanceObserver(l=>l.getEntries().forEach(e=>{window.__lt+=e.duration-50})).observe({type:'longtask',buffered:true}); window.__seen=0; new PerformanceObserver(l=>l.getEntries().forEach(e=>{window.__seen=e.startTime})).observe({type:'largest-contentful-paint',buffered:true});`);
      const url = 'file:///' + path.resolve(file).replace(/\\/g, '/');
      await p.goto(url); await p.sleep(500); // the first visit sets things up; the second is an ordinary launch
      await p.goto(url); await p.sleep(1100);
      const r = await p.ev(`({seen:window.__seen, blocked:window.__lt})`);
      await p.S('HeapProfiler.enable'); await p.S('HeapProfiler.collectGarbage'); r.heap = (await p.S('Runtime.getHeapUsage')).usedSize / 1e6; rows.push(r); await p.close(); }
    const mid = k => rows.map(r => r[k]).sort((a, z) => a - z)[2]; console.log(`${path.relative(path.resolve(__dirname, '../..'), path.resolve(file)).replace(/\\/g, '/')}\n  size ${(require('fs').statSync(file).size / 1e6).toFixed(1)} MB, home screen visible after ${mid('seen').toFixed(0)} ms, main thread blocked ${mid('blocked').toFixed(0)} ms, memory ${mid('heap').toFixed(1)} MB`); }
  await b.close(); })();
