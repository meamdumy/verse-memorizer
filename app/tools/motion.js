/* Films every animation, frame by frame, and checks how smoothly each one starts
   on a phone-speed processor. Usage: node tools/motion.js [out-dir] [only] */
const fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
const { launch } = require('./lib/chrome.js');
const { seed, SAMPLE, make, v } = require('../test/sample.js');
const OUT = path.resolve(process.argv[2] || path.join(__dirname, '../shots/motion')), only = process.argv[3];
const APP = 'file:///' + path.resolve(__dirname, '../dist/VerseMemorizer.html').replace(/\\/g, '/');
const PHONE = { width: 412, height: 860, mobile: true }, c = s => `document.querySelector(${JSON.stringify(s)}).click()`;
const type = w => `(()=>{const i=document.activeElement; i.value=${JSON.stringify(w)}; i.dispatchEvent(new Event('input',{bubbles:true}))})()`;
const ps = (o = {}) => make([v('bsb:ps:23:1', { stage: 11, stageStartDate: SAMPLE.busy.T, ...o })]);
const MOMENTS = {
  push: { state: SAMPLE.busy, before: [c('#nav [data-tab=verses]')], go: c('.row') }, pop: { state: SAMPLE.busy, before: [c('#nav [data-tab=verses]'), c('.row')], go: `vmBack()`, late: true },
  tab: { state: SAMPLE.busy, go: c('#nav [data-tab=verses]') }, practice: { state: SAMPLE.busy, go: c('.btn.big') },
  sheet: { state: SAMPLE.busy, before: [c('#nav [data-tab=verses]')], go: c('[data-do=sortVerses]') }, 'sheet-out': { state: SAMPLE.busy, before: [c('#nav [data-tab=verses]'), c('[data-do=sortVerses]')], go: `document.querySelector('dialog').dispatchEvent(new Event('cancel',{cancelable:true}))` },
  toast: { state: SAMPLE.busy, before: [c('#nav [data-tab=add]')], go: c('.plus:not([aria-pressed=true])') },
  right: { state: ps(), before: [c('.btn.big'), type('the '), type('lord')], go: `document.querySelectorAll('.got.fresh').forEach(e=>{e.style.animation='none'; e.offsetWidth; e.style.animation=''})` }, wrong: { state: ps(), before: [c('.btn.big')], go: type('zebra ') },
  'round-done': { state: ps(), before: [c('.btn.big')], go: `(()=>{const t=window.setTimeout; window.setTimeout=(f,n,...a)=>n===260?(f(),0):t(f,n,...a); ${c('[data-do=showAnswers]')}; window.setTimeout=t})()` },
  'next-round': { state: ps({ stage: 6 }), before: [c('.btn.big'), c('[data-do=showAnswers]')], go: c('[data-do=nextRound]'), ready: '[data-do=nextRound]' },
  painted: { state: ps({ stage: 8, rounds: 4 }), before: [c('.btn.big')], go: `(()=>{const t=window.setTimeout; window.setTimeout=(f,n,...a)=>n===520?(f(),0):t(f,n,...a); ${c('[data-do=showAnswers]')}; window.setTimeout=t})()`, length: 1500 },
  gold: { state: ps({ stage: 11, rounds: 4 }), before: [c('.btn.big')], go: `(()=>{const t=window.setTimeout; window.setTimeout=(f,n,...a)=>n===520?(f(),0):t(f,n,...a); ${c('[data-do=showAnswers]')}; window.setTimeout=t})()`, length: 1500 },
  progress: { state: SAMPLE.busy, go: c('#nav [data-tab=progress]'), length: 620 }, chapter: { state: SAMPLE.busy, before: [c('#nav [data-tab=add]'), c('.browse [data-do=openChapter]')], go: c('[data-by="1"]') },
  theme: { state: SAMPLE.busy, before: [c('[data-to=settings]')], go: c('[data-k=theme][data-v=dark]') }, resting: { state: SAMPLE.busy, before: [`document.querySelector('.pg-home').scrollTop=400`], go: c('.later summary') },
};
(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const b = await launch(), names = Object.keys(MOMENTS).filter(n => !only || new RegExp(only).test(n)), report = [];
  const film = async name => {
    const m = MOMENTS[name], p = await b.page(PHONE), N = 6;
    await p.init(seed(m.state));
    await p.goto(APP);
    await p.still();
    for (const s of m.before || []) { await p.ev(s); await p.still(); }
    if (m.ready) { await p.until(`!!document.querySelector(${JSON.stringify(m.ready)})`); await p.still(); }
    // Start it, then hold every animation still and step through it by hand.
    const info = await p.ev(`(async()=>{${m.go}; ${m.late ? 'await new Promise(r=>addEventListener("popstate",()=>r(),{once:true}));' : ''} const a=document.getAnimations().filter(x=>x.effect.getComputedTiming().endTime<4000); a.forEach(x=>x.pause()); window.__a=a; return {n0:a.length, count:a.length, end:Math.max(0,...a.map(x=>x.effect.getComputedTiming().endTime)), props:[...new Set(a.flatMap(x=>x.effect.getKeyframes().flatMap(k=>Object.keys(k).filter(q=>!['offset','easing','composite','computedOffset'].includes(q)))))]}})()`);
    const end = Math.min(m.length || info.end, info.end);
    const files = [];
    for (let i = 0; i < N; i++) { await p.ev(`(()=>{for(const a of window.__a) a.currentTime=${(end * i) / (N - 1)}; })()`); const f = path.join(OUT, `${name}-${i}.png`); await p.shot(f); files.push(f); }
    execFileSync('ffmpeg', ['-v', 'error', '-y', ...files.flatMap(f => ['-i', f]), '-filter_complex', files.map((_, i) => `[${i}]scale=206:-2,pad=iw+6:ih+6:3:3:gray[v${i}]`).join(';') + ';' + files.map((_, i) => `[v${i}]`).join('') + `hstack=${N}`, '-frames:v', '1', path.join(OUT, name + '.png')]);
    files.forEach(f => fs.unlinkSync(f));
    report.push({ name, ...info, errors: p.errors });
    await p.close();
  };
  // How long from the tap until it's moving, and how even the frames are, at a quarter of this computer's speed.
  const time = async name => {
    const m = MOMENTS[name], p = await b.page({ ...PHONE, cpu: 4 });
    await p.init(seed(m.state));
    await p.goto(APP);
    await p.sleep(1300); // as long as it takes to look at the first screen
    for (const s of m.before || []) { await p.ev(s); await p.still(); }
    if (m.ready) { await p.until(`!!document.querySelector(${JSON.stringify(m.ready)})`); await p.still(); }
    const r = await p.ev(`(async()=>{const f=[]; let on=true; const tick=t=>{f.push(t); if(on) requestAnimationFrame(tick)}; await new Promise(r=>requestAnimationFrame(r)); const t0=performance.now(); ${m.go}; const work=performance.now()-t0; requestAnimationFrame(tick); await new Promise(r=>setTimeout(r,650)); on=false; const gaps=f.slice(1).map((x,i)=>x-f[i]); return {work:Math.round(work), first:Math.round(f[0]-t0), worst:Math.round(Math.max(...gaps)), slow:gaps.filter(g=>g>34).length, n:gaps.length}})()`);
    Object.assign(report.find(x => x.name === name), r);
    await p.close();
  };
  const all = async (list, n, fn) => { const q = list.slice(); await Promise.all(Array.from({ length: n }, async () => { while (q.length) await fn(q.shift()); })); };
  await all(names, 5, film);
  await all(names, 2, time);
  await b.close();
  const cheap = new Set(['transform', 'opacity']);
  console.log('moment        length   tap→moving  slowest frame  late frames  animates');
  for (const r of report.sort((a, z) => names.indexOf(a.name) - names.indexOf(z.name))) console.log(`${r.name.padEnd(13)} ${String(Math.round(r.end || 0)).padStart(4)} ms   ${String(r.first).padStart(5)} ms   ${String(r.worst).padStart(8)} ms   ${String(r.slow).padStart(3)} of ${String(r.n).padEnd(3)}   ${r.props.filter(x => !cheap.has(x)).join(', ') || 'only transform/opacity'}${r.n0 === 0 ? '  NOTHING MOVED' : ''}${r.errors.length ? '  ERROR ' + r.errors[0] : ''}`);
})();
