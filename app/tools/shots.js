/* Takes pictures of every screen for review. Usage: node tools/shots.js [out-dir] [only] */
const fs = require('fs'), path = require('path');
const { launch } = require('./lib/chrome.js');
const { seed, SAMPLE } = require('../test/sample.js');
const OUT = path.resolve(process.argv[2] || path.join(__dirname, '../shots')), only = process.argv[3];
const URL_ = 'file:///' + path.resolve(__dirname, '../dist/VerseMemorizer.html').replace(/\\/g, '/');
const VIEWS = { phone: { width: 412, height: 915, dpr: 2, mobile: true }, cover: { width: 412, height: 480, dpr: 2, mobile: true }, desk: { width: 1360, height: 860, dpr: 1 } };
const nav = t => `document.querySelector('#nav [data-tab="${t}"]').click()`, click = s => `document.querySelector(${JSON.stringify(s)}).click()`;
const S = SAMPLE;
const JOBS = [
  ['welcome', S.fresh], ['first-add', S.fresh, [click('[data-do=begin]')]], ['home', S.busy], ['home-dark', S.busy, [], { theme: 'dark', palette: 'lapis' }], ['home-black', S.busy, [], { theme: 'amoled' }], ['home-done', S.done], ['home-empty', S.empty],
  ['verses', S.busy, [nav('verses')]], ['shelf', S.busy, [nav('verses'), click('[data-do=toggleView]')]], ['verse', S.busy, [nav('verses'), click('.row')]], ['verse-black', S.busy, [nav('verses'), click('.row')], { theme: 'amoled', palette: 'verdigris' }],
  ['add', S.busy, [nav('add')]], ['find', S.busy, [nav('add'), `(()=>{const i=document.querySelector('#find');i.value='wings like eagles';i.dispatchEvent(new Event('input',{bubbles:true}))})()`]], ['books', S.busy, [nav('add'), click('[data-do=books]')]],
  ['reader', S.busy, [nav('add'), click('.browse [data-do=openChapter]'), click('#v16'), click('#v17')]], ['progress', S.busy, [nav('progress')]], ['progress-dark', S.busy, [nav('progress')], { theme: 'dark', palette: 'tyrian' }],
  ['settings', S.busy, [click('[data-to=settings], [data-do=openSettings]')]], ['settings-2', S.busy, [click('[data-to=settings], [data-do=openSettings]'), `document.querySelector('.page:last-child').scrollTop=820`]], ['help', S.busy, [click('[data-to=settings], [data-do=openSettings]'), click('[data-to=help]')]],
  ['practice', S.busy, [click('.btn.big')]], ['practice-black', S.busy, [click('.btn.big')], { theme: 'amoled' }], ['practice-tap', S.busy, [click('.btn.big')], { answer: 'tap' }], ['practice-letters', S.busy, [click('.btn.big')], { answer: 'letters', theme: 'dark', palette: 'ochre' }],
  ['read', S.one, [click('.btn.big')]], ['read-done', S.one, [click('.btn.big'), click('[data-do=haveRead]')]], ['round-done', S.busy, [click('.btn.big'), click('[data-do=showAnswers]')]], ['menu', S.busy, [nav('verses'), click('.row'), click('[data-do=verseMenu]')]],
];
(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const b = await launch(), queue = [];
  for (const [view, v] of Object.entries(VIEWS)) for (const [name, state, steps = [], settings = {}] of JOBS) {
    const id = `${view}-${name}`;
    if (only && !new RegExp(only).test(id)) continue;
    if (view === 'cover' && !only && !/^(home|practice|practice-tap|verses|read|read-done|welcome|round-done)$/.test(name)) continue;
    queue.push(async () => {
      const p = await b.page(v);
      await p.init(seed(state, settings));
      await p.goto(URL_);
      await p.sleep(250);
      for (const s of steps) { try { await p.ev(s); } catch (e) { console.log(`${id}: step failed: ${s.slice(0, 70)} — ${e.message.split('\n')[0]}`); } await p.sleep(420); }
      await p.sleep(/done/.test(name) ? 1500 : 350);
      await p.shot(path.join(OUT, id + '.png'));
      if (p.errors.length) console.log(`${id}: ${p.errors[0]}`);
      await p.close();
    });
  }
  const n = queue.length;
  await Promise.all(Array.from({ length: 5 }, async () => { while (queue.length) await queue.shift()(); }));
  await b.close();
  console.log(`${n} pictures in ${OUT}`);
})();
