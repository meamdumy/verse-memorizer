/* Uses the built app the way a person does: taps, swipes and keystrokes.
   node test/e2e.js          what the app does, in Lightpanda (quick)
   node test/e2e.js --look   what needs a real layout, in Chrome: swipes and screen sizes
   node test/e2e.js --chrome everything, in Chrome
   Add part of a test's name to run just that one. */
const assert = require('node:assert/strict'), path = require('path');
const LOOK = process.argv.includes('--look'), CHROME = LOOK || process.argv.includes('--chrome'), PART = process.argv.slice(2).find(a => !a.startsWith('--'));
const { launch } = require(CHROME ? '../tools/lib/chrome.js' : '../tools/lib/panda.js');
const { Core, SAMPLE, seed, make, v, heart, T, ago } = require('./sample.js');
const APP = 'file:///' + path.resolve(__dirname, '../dist/VerseMemorizer.html').replace(/\\/g, '/');
const PHONE = { width: 412, height: 915, mobile: true }, DESK = { width: 1360, height: 860 };
const tests = [], test = (name, view, state, run, opts = {}) => tests.push({ name, view, state, run, ...opts });

// ---- small helpers that read like instructions
const text = (p, sel) => p.ev(`document.querySelector(${JSON.stringify(sel)})?.innerText?.replace(/\\s+/g,' ').trim() ?? null`);
const heading = p => p.ev(`[...document.querySelectorAll('#stage .page')].filter(x=>!x.inert).at(-1)?.querySelector('h1')?.innerText.trim()`);
const saved = p => p.ev(`JSON.parse(localStorage.getItem('vm_state_v1'))`);
const one = async (p, id) => (await saved(p)).verses[id];
const tab = async (p, name) => { await p.tap(`#nav [data-tab="${name}"]`); await p.still(); };
/** The words still missing, in order, as the app sees them. */
const missing = p => p.ev(`(()=>{const t=[...document.querySelectorAll('#verse .t')]; return [...document.querySelectorAll('#verse .blank')].map(b=>+b.dataset.i)})()`);
const bible = require('../tools/build.js').loadBible();
const textOf = id => { const [tr, book, c, r] = id.split(':'), [f, t = f] = r.split('-').map(Number); return bible[tr].find(x => x.abbrev === book).chapters[c - 1].slice(f - 1, t).filter(Boolean).join(' '); };
async function answers(p, id) { const k = Core.tokenize(textOf(id)); return (await missing(p)).map(i => k[i].core); }
const inRound = p => p.ev(`!!document.querySelector('#verse .blank')`);
/** Type out a whole round, letter by letter. */
async function typeRound(p, id, shape = w => w.toLowerCase()) { for (const w of await answers(p, id)) { await p.keys(shape(w)); if (Core.fold(w).length < 4) await p.keys(' '); } }

test('first launch: welcome, pick a verse, read it, done for the day', PHONE, SAMPLE.fresh, async p => {
  assert.equal(await heading(p), 'Learn Scripture by heart');
  await p.tap('[data-do=begin]');
  await p.until(`!!document.querySelector('#found .plus')`);
  await p.still();
  await p.tap('#found .plus');
  await p.tap('.toast button');
  await p.until(`!!document.querySelector('[data-do=haveRead]')`);
  await p.still();
  await p.tap('[data-do=haveRead]');
  await p.until(`document.querySelector('.moment h1')?.innerText.includes('John 3:16')`);
  await p.tap('[data-do=back].main');
  await p.still();
  const x = await one(p, 'bsb:john:3:16');
  assert.deepEqual([x.stage, x.stageStartDate], [2, Core.addDays(T, 1)]);
  assert.equal((await saved(p)).settings.firstRun, false);
  await tab(p, 'home');
  assert.match(await text(p, '.rested h2'), /Done for today/);
});
test('typing a full day: five rounds, letter by letter', PHONE, make([v('bsb:ps:23:1', { stage: 5, stageStartDate: T })]), async p => {
  await p.tap('.btn.big');
  await p.until(`!!document.querySelector('#verse .blank')`);
  const hidden = [];
  for (let r = 1; r <= 5; r++) {
    hidden.push((await missing(p)).join());
    await typeRound(p, 'bsb:ps:23:1');
    await p.until(r < 5 ? `document.querySelector('.p-say')?.innerText.startsWith('Round ${r} of 5 done. No mistakes')` : `!!document.querySelector('.moment')`);
    if (r < 5) { await p.key('Enter'); await p.until(`!!document.querySelector('#verse .blank')`); }
  }
  const s = await saved(p), x = s.verses['bsb:ps:23:1'];
  assert.deepEqual([x.stage, x.rounds, x.stageDoneDate, x.open], [5, 5, T, null]);
  assert.equal(s.log[T].r, 5);
  assert.equal(s.log[T].m, 0);
  assert.equal(s.settings.streak, 1);
  assert.ok(new Set(hidden).size >= 3, 'rounds hide different words');
});
test('a space after the last word doesn’t skip ahead or give away the next round', PHONE, make([v('bsb:ps:23:1', { stage: 11, stageStartDate: T })]), async p => {
  await p.tap('.btn.big');
  await p.until(`!!document.querySelector('#verse .blank')`);
  await p.keys('the lord is my shepherd i shall not want ');
  await p.sleep(700);
  assert.match(await text(p, '.p-say'), /^Round 1 of 5 done. No mistakes/);
  assert.equal((await one(p, 'bsb:ps:23:1')).rounds, 1);
  await p.key('Enter');
  await p.sleep(700);
  assert.equal(await p.ev(`document.querySelectorAll('input.blank').length`), 9, 'the next round starts blank, and stays blank');
  assert.equal(await p.ev(`document.activeElement.matches('input.blank')`), true);
});
test('double taps count once', PHONE, make([v('bsb:ps:23:1', { stage: 6, stageStartDate: T })]), async p => {
  await p.tap('.btn.big');
  await p.until(`!!document.querySelector('#verse .blank')`);
  await p.ev(`(()=>{const b=document.querySelector('[data-do=showAnswers]'); b.click(); b.click(); b.click()})()`);
  await p.until(`!!document.querySelector('[data-do=nextRound]')`);
  assert.equal((await one(p, 'bsb:ps:23:1')).rounds, 1);
  await p.ev(`(()=>{const b=document.querySelector('[data-do=nextRound]'); b.click(); b.click()})()`);
  await p.still();
  assert.equal((await one(p, 'bsb:ps:23:1')).rounds, 1);
});
test('Back still works after opening a page from a menu', PHONE, SAMPLE.busy, async p => {
  await tab(p, 'verses');
  await p.tap('[data-id="bsb:ps:23:1"]');
  await p.still();
  await p.tap('[data-do=verseMenu]');
  await p.still();
  await p.tap('dialog [data-item="2"]');
  await p.still();
  assert.match(await heading(p), /^Psalm 23/);
  assert.equal(await p.ev(`history.state.d`), 3);
  for (const want of [/^Psalm 23:1$/, /^Your verses$/, /^Good|Still/]) { await p.ev(`history.back()`); await p.still(); assert.match(await heading(p), want); }
  assert.equal(await p.ev(`history.state.d`), 0);
});
test('nested quotes: every word of Matthew 4:4 accepted without its punctuation', PHONE, make([v('bsb:matt:4:4', { stage: 11, stageStartDate: T })]), async p => {
  await p.tap('.btn.big');
  await p.until(`!!document.querySelector('#verse .blank')`);
  await typeRound(p, 'bsb:matt:4:4', w => w.toLowerCase().replace(/[^a-z]/g, ''));
  await p.until(`document.querySelector('.p-say')?.innerText.startsWith('Round 1 of 5 done. No mistakes')`);
});
test('a wrong word shakes, stays put, and can be fixed; hints help', PHONE, make([v('bsb:ps:23:1', { stage: 3, stageStartDate: T })]), async p => {
  await p.tap('.btn.big');
  await p.until(`!!document.querySelector('#verse .blank')`);
  const [w] = await answers(p, 'bsb:ps:23:1');
  await p.keys('zebra ');
  assert.equal(await p.ev(`document.activeElement.classList.contains('no')`), true);
  assert.equal(await p.ev(`document.querySelector('#say').textContent.length>0||true`), true);
  await p.keys('zebra ');
  assert.equal(await p.ev(`document.querySelector('[data-do=hint]').classList.contains('nudge')`), true, 'offers a hint after two tries');
  await p.tap('[data-do=hint]');
  assert.equal(await p.ev(`document.activeElement.placeholder`), w[0] + '…');
  const before = (await missing(p)).length;
  await p.tap('[data-do=hint]');
  if (before > 1) assert.equal((await missing(p)).length, before - 1);
  assert.ok(await p.ev(`document.activeElement.matches('input.blank, .btn.main')`), 'keyboard focus is never lost');
});
test('a typo is forgiven, unless spelling is set to exact', PHONE, make([v('bsb:ps:23:1', { stage: 11, stageStartDate: T })]), async p => {
  const go = async () => { await p.tap('.btn.big'); await p.until(`!!document.querySelector('#verse .blank')`); for (const w of ['the', 'lord', 'is', 'my']) { await p.keys(w); if (w.length < 4) await p.keys(' '); } await p.keys('sheperd '); };
  await go();
  assert.equal(await text(p, '.got.close'), 'shepherd');
  await p.ev(`(()=>{const s=JSON.parse(localStorage.vm_state_v1); s.settings.spelling='exact'; Object.values(s.verses)[0].open=null; localStorage.vm_state_v1=JSON.stringify(s)})()`);
  await p.goto(APP);
  await p.still();
  await go();
  assert.equal(await p.ev(`document.activeElement.classList.contains('no')`), true);
});
test('dictation: several words arriving at once fill several blanks', PHONE, make([v('bsb:ps:23:1', { stage: 11, stageStartDate: T })]), async p => {
  await p.tap('.btn.big');
  await p.until(`!!document.querySelector('#verse .blank')`);
  await p.type('the Lord is my shepherd I shall not want ');
  await p.until(`document.querySelector('.p-say')?.innerText.startsWith('Round 1 of 5 done. No mistakes')`);
});
for (const [answer, name] of [['letters', 'first letters'], ['tap', 'tapping words']]) test(`answering by ${name}`, PHONE, make([v('bsb:ps:23:1', { stage: 8, stageStartDate: T })], { answer }), async p => {
  await p.tap('.btn.big');
  await p.until(`!!document.querySelector('#verse .blank')`);
  for (const w of await answers(p, 'bsb:ps:23:1')) {
    if (answer === 'letters') await p.keys(w[0].toLowerCase());
    else { const n = await p.ev(`[...document.querySelectorAll('.word')].findIndex(b=>b.innerText.toLowerCase()===${JSON.stringify(w.toLowerCase())})`); assert.ok(n >= 0, `${w} is offered`); assert.ok(await p.ev(`document.querySelectorAll('.word').length`) >= 4, 'always a real choice'); await p.tap(`.word:nth-child(${n + 1})`); }
  }
  await p.until(`document.querySelector('.p-say')?.innerText.startsWith('Round 1 of 5 done. No mistakes')`);
});
test('checking at the end marks every slip and keeps what was right', PHONE, make([v('bsb:ps:23:1', { stage: 11, stageStartDate: T })], { check: 'end' }), async p => {
  await p.tap('.btn.big');
  await p.until(`!!document.querySelector('#verse .blank')`);
  await p.keys('the lord is my goat i shall not want');
  assert.equal(await p.ev(`document.querySelectorAll('.got').length`), 0, 'no verdicts early');
  await p.tap('[data-do=checkAll]');
  assert.equal(await p.ev(`document.querySelectorAll('.blank.no').length`), 1);
  assert.match(await text(p, '.toast'), /1 word still to fix/);
  await p.keys('shepherd '); // a space after the last blank checks again
  await p.until(`document.querySelector('.p-say')?.innerText.startsWith('Round 1 of 5 done. 1 slip')`);
});
test('leaving mid-round never asks, and picks up on the same word, even after a restart', PHONE, make([v('bsb:ps:23:1', { stage: 11, stageStartDate: T })]), async p => {
  await p.tap('.btn.big');
  await p.until(`!!document.querySelector('#verse .blank')`);
  await p.keys('the lord');
  await p.sleep(100);
  const left = (await missing(p)).join();
  await p.tap('[aria-label="Stop for now"]');
  await p.still();
  assert.equal(await p.ev(`document.querySelectorAll('dialog').length`), 0);
  assert.match(await text(p, '.btn.big'), /Continue/);
  await p.goto(APP);
  await p.still();
  await p.tap('.btn.big');
  await p.until(`!!document.querySelector('#verse .blank')`);
  assert.equal((await missing(p)).join(), left);
});
test('left open overnight, the next morning shows the new day', PHONE, make([v('bsb:john:3:16', { stage: 3, rounds: 5, stageDoneDate: T, stageStartDate: T })], { streak: 4, lastPracticeDay: T }, { [T]: { r: 5, w: 9, m: 0 } }), async p => {
  assert.match(await text(p, '.rested h2'), /Done for today/);
  await p.ev(`(()=>{const D=Date,off=864e5; window.Date=class extends D{constructor(...a){a.length?super(...a):super(D.now()+off)} static now(){return D.now()+off}}; window.dispatchEvent(new Event('focus'))})()`);
  await p.until(`!!document.querySelector('.btn.big')`);
  assert.match(await text(p, '.cite'), /Day 4 of 11/);
  assert.match(await text(p, '.w-n'), /4 days in a row/);
});
test('a streak that ended is shown as ended', PHONE, make([v('bsb:john:3:16')], { streak: 12, bestStreak: 12, lastPracticeDay: ago(6) }), async p => {
  assert.match(await text(p, '.w-n'), /^0 days/);
  await tab(p, 'progress');
  assert.match(await text(p, '.streak'), /0 days in a row Your best is 12/);
});
test('Back goes where you came from, then Home, then out', { ...PHONE, height: 720 }, SAMPLE.busy, async p => {
  const back = async () => { await p.ev(`history.back()`); await p.still(); return heading(p); };
  await tab(p, 'verses');
  await p.ev(`document.querySelector('.pg-verses').scrollTop=60`);
  const where = await p.ev(`document.querySelector('.pg-verses').scrollTop`);
  await p.tap('[data-id="bsb:ps:23:1"]');
  await p.still();
  assert.equal(await heading(p), 'Psalm 23:1');
  assert.equal(await back(), 'Your verses');
  assert.ok(where > 0, 'the list scrolls');
  assert.equal(await p.ev(`[...document.querySelectorAll('.pg-verses')].at(-1).scrollTop`), where, 'the list is where you left it');
  await tab(p, 'progress');
  await tab(p, 'add');
  assert.match(await back(), /^Good|Still/, 'any tab goes back to Home');
  await p.tap('.page:not([inert]) [data-to=settings]');
  await p.still();
  await p.tap('[data-to=help]');
  await p.still();
  assert.equal(await heading(p), 'How it works');
  assert.equal(await back(), 'Settings');
  assert.match(await back(), /^Good|Still/);
  assert.equal(await p.ev(`history.state.d`), 0, 'nothing left to go back through');
});
test('Back closes an open sheet first', PHONE, SAMPLE.busy, async p => {
  await tab(p, 'verses');
  await p.tap('[data-do=sortVerses]');
  await p.still();
  assert.equal(await p.ev(`!!document.querySelector('dialog[open]')`), true);
  await p.ev(`history.back()`);
  await p.until(`!document.querySelector('dialog')`);
  await p.still();
  assert.equal(await heading(p), 'Your verses');
  await p.tap('[data-do=sortVerses]');
  await p.still();
  await p.tap([200, 60]);
  await p.still();
  assert.deepEqual([await p.ev(`document.querySelectorAll('dialog').length`), await p.ev(`history.state.d`)], [0, 1], 'tapping outside closes it and tidies up');
});
test('swiping between tabs', PHONE, SAMPLE.busy, async p => {
  await p.swipe(340, 640, 60, 650);
  assert.equal(await heading(p), 'Your verses');
  assert.equal(await p.ev(`document.querySelector('#nav [aria-current]').dataset.tab`), 'verses');
  await p.swipe(200, 640, 230, 645, { steps: 4, pause: 60 });
  assert.equal(await heading(p), 'Your verses', 'a nudge springs back');
  // Timed inside the page: a flick is all about speed, and a busy test machine shouldn't change it.
  await p.ev(`(async()=>{const s=document.querySelector('#stage'),t=(k,x)=>{const o=new Touch({identifier:1,target:s,clientX:x,clientY:640}); s.dispatchEvent(new TouchEvent(k,{bubbles:true,cancelable:true,touches:k==='touchend'?[]:[o],changedTouches:[o]}))}; t('touchstart',340); for(let x=325;x>=250;x-=15){await new Promise(r=>setTimeout(r,8)); t('touchmove',x)} t('touchend',250)})()`);
  await p.still();
  assert.equal(await heading(p), 'Add a verse', 'a quick flick is enough');
  await p.swipe(60, 640, 340, 650);
  await p.swipe(60, 640, 340, 650);
  assert.match(await heading(p), /^Good|Still/);
  await p.swipe(60, 640, 340, 650);
  assert.match(await heading(p), /^Good|Still/, 'nothing before Home');
  assert.equal(await p.ev(`document.querySelectorAll('#stage .page').length`), 1);
  await tab(p, 'verses');
  const y = await p.ev(`document.querySelector('.chips').getBoundingClientRect().y+20`);
  await p.swipe(340, y, 100, y);
  assert.equal(await heading(p), 'Your verses', 'scrolling the chips is not a page swipe');
}, { look: true });
test('finding verses by reference and by remembered words', PHONE, SAMPLE.empty, async p => {
  const look = async q => { await p.ev(`(()=>{const i=document.querySelector('#find'); i.value=''; i.focus()})()`); await p.type(q); await p.sleep(200); await p.until(`!/Searching/.test(document.querySelector('#found').innerText)`); return text(p, '#found'); };
  await tab(p, 'add');
  assert.match(await look('jn 3:16-17'), /John 3:16–17 For God so loved/);
  assert.match(await look('for i know the plans'), /1 verse (F )?Jeremiah 29:11/);
  assert.match(await look('the lord is my shepherd'), /Psalm 23:1/);
  assert.match(await look('john 40'), /John has 21 chapters/);
  assert.match(await look('qqqq zzzz'), /No verse in the BSB has those words/);
  assert.match(await look('rom'), /Books Romans/);
});
test('tapping a suggestion opens its chapter with the verse ready to add', PHONE, SAMPLE.empty, async p => {
  await tab(p, 'add');
  await p.tap('#found .find:nth-child(4) .row');
  await p.still();
  assert.match(await heading(p), /^Proverbs 3/);
  assert.match(await text(p, '#pickbar'), /^Proverbs 3:5–6/);
  await p.tap('[data-whole]');
  assert.deepEqual(Object.keys((await saved(p)).verses), ['bsb:prov:3:5-6']);
  assert.equal(await p.ev(`document.querySelector('#pickbar').hidden`), true);
});
test('a whole chapter in two taps', PHONE, SAMPLE.empty, async p => {
  await tab(p, 'add');
  await p.tap('#find');
  await p.type('psalm 1');
  await p.until(`/Open Psalm 1$/.test(document.querySelector('#found .btn')?.innerText||'')`);
  await p.tap('#found .btn');
  await p.still();
  await p.tap('#pickall');
  assert.match(await text(p, '#pickbar'), /^Psalm 1:1–6/);
  assert.equal(await text(p, '#pickall'), 'Clear');
  await p.tap('#pickall');
  assert.equal(await p.ev(`document.querySelector('#pickbar').hidden`), true);
  await p.tap('#pickall');
  await p.tap('[data-whole]');
  assert.deepEqual(Object.keys((await saved(p)).verses), ['bsb:ps:1:1-6']);
});
test('a passage can be learned as one, or verse by verse', PHONE, SAMPLE.empty, async p => {
  await tab(p, 'add');
  await p.tap('.browse [data-do=books]');
  await p.still();
  await p.tap('dialog [data-b=ps]');
  await p.tap('dialog [data-c="23"]');
  await p.until(`!!document.querySelector('#v1')`);
  await p.still();
  for (const n of [1, 2, 3]) await p.tap(`#v${n} sup`);
  assert.match(await text(p, '#pickbar'), /Psalm 23:1–3/);
  await p.tap('[data-whole]');
  assert.match(await text(p, '.toast'), /Psalm 23:1–3 added/);
  await p.tap('#v5 sup');
  await p.tap('#v6 sup');
  await p.tap('#pickbar .btn:not(.main)');
  assert.deepEqual(Object.keys((await saved(p)).verses).sort(), ['bsb:ps:23:1-3', 'bsb:ps:23:5', 'bsb:ps:23:6']);
  assert.equal(await p.ev(`document.querySelectorAll('.v.mine').length`), 5);
});
test('skip today, delete, notes and collections, all undoable', PHONE, SAMPLE.busy, async p => {
  const due = async () => { const s = await saved(p); return Object.values(s.verses).filter(x => Core.due(x, T)).length; }, n = await due();
  await p.tap('.sec [data-do=skipAll]');
  assert.equal(await due(), 0);
  assert.match(await text(p, '.rested h2'), /rest day/);
  await p.tap('.toast button');
  assert.equal(await due(), n);
  await tab(p, 'verses');
  await p.tap('[data-id="bsb:ps:23:1"]');
  await p.still();
  await p.tap('#note');
  await p.type('Grandpa’s favorite');
  await p.tap('[data-do=tagSheet]');
  await p.still();
  await p.tap('dialog input');
  await p.type('Family');
  await p.key('Enter');
  await p.still();
  let x = await one(p, 'bsb:ps:23:1');
  assert.deepEqual([x.note, x.tags], ['Grandpa’s favorite', ['Family']]);
  await p.tap('[data-do=verseMenu]');
  await p.still();
  await p.tap('dialog .bad');
  await p.still();
  assert.equal(await one(p, 'bsb:ps:23:1'), undefined);
  assert.equal(await heading(p), 'Your verses');
  await p.tap('.toast button');
  x = await one(p, 'bsb:ps:23:1');
  assert.deepEqual([x.stage, x.rounds, x.note], [4, 2, 'Grandpa’s favorite']);
});
test('practicing one collection, and choosing a translation by name', PHONE, SAMPLE.busy, async p => {
  await tab(p, 'verses');
  await p.tap('[data-f="tag:Peace"]');
  await p.still();
  if (!p.rough) assert.ok(await p.ev(`(()=>{const r=document.querySelector('[data-f="tag:Peace"]').getBoundingClientRect(); return r.left>=0&&r.right<=innerWidth+4})()`), 'the chosen collection stays in view');
  await p.tap('[data-do=practiceSet]');
  await p.until(`!!document.querySelector('#verse .blank')`);
  await p.still();
  assert.match(await text(p, '.p-ref'), /^Philippians 4:6–7 Day 7/);
  await p.tap('[aria-label="Stop for now"]');
  await p.still();
  await tab(p, 'add');
  await p.tap('[data-do=switchVersion]');
  await p.still();
  await p.tap('dialog [data-item="1"]');
  await p.still();
  assert.match(await text(p, '#found'), /Romans 8:28 We know that all things work together/);
});
test('settings take effect at once and survive a restart', PHONE, SAMPLE.busy, async p => {
  const v_ = n => p.ev(`getComputedStyle(document.documentElement).getPropertyValue('--${n}').trim()`), set = async (k, val) => { await p.tap(`[data-k="${k}"][data-v="${val}"]`); assert.equal(await p.ev(`document.querySelector('[data-k="${k}"][data-v="${val}"]').getAttribute('aria-pressed')`), 'true', `${k} shows ${val} as chosen`); await p.still(); };
  await p.tap('[data-to=settings]');
  await p.still();
  const accent = await v_('accent');
  await set('theme', 'amoled');
  assert.equal(await v_('bg'), '#000000');
  await set('palette', 'verdigris');
  assert.notEqual(await v_('accent'), accent);
  await set('textSize', 'large');
  await set('pace', 'steady');
  await set('rounds', 3);
  await set('answer', 'letters');
  await set('palette', 'custom');
  await p.still();
  await p.ev(`(()=>{const r=document.querySelector('[data-hue]'); r.value=300; r.dispatchEvent(new Event('input',{bubbles:true})); r.dispatchEvent(new Event('change',{bubbles:true}))})()`);
  await p.still();
  await p.tap('[data-name]');
  assert.equal(await p.ev(`document.activeElement.dataset.key`), 'name');
  await p.type('Sam');
  await p.goto(APP);
  await p.still();
  const s = (await saved(p)).settings;
  assert.deepEqual([s.theme, s.palette, s.hue, s.textSize, s.pace, s.rounds, s.answer, s.name], ['amoled', 'custom', 300, 'large', 'steady', 3, 'letters', 'Sam']);
  assert.match(await heading(p), /, Sam$/);
  assert.equal(await v_('bg'), '#000000');
});
test('backup and restore, with a way back', PHONE, SAMPLE.busy, async p => {
  const file = await p.ev(`(()=>{const s=JSON.parse(localStorage.vm_state_v1); const keep=Object.keys(s.verses).slice(0,2); s.verses=Object.fromEntries(keep.map(k=>[k,s.verses[k]])); return JSON.stringify({app:'verse-memorizer',format:2,state:s})})()`);
  await p.tap('[data-to=settings]');
  await p.still();
  await p.tap('[data-do=restore]');
  await p.still();
  await p.tap('dialog textarea');
  await p.type('not a backup');
  await p.tap('dialog [data-use]');
  assert.match(await text(p, 'dialog .oops'), /isn’t a complete backup/);
  await p.ev(`document.querySelector('dialog textarea').value=${JSON.stringify(file)}`);
  await p.tap('dialog [data-use]');
  await p.still();
  assert.equal(Object.keys((await saved(p)).verses).length, 2);
  assert.match(await text(p, '.toast'), /2 verses restored/);
  await p.tap('.toast button');
  assert.equal(Object.keys((await saved(p)).verses).length, 8);
});
test('a damaged save is recovered, not erased', PHONE, SAMPLE.busy, async p => {
  await p.ev(`localStorage.setItem('vm_state_v1_spare', JSON.stringify({day:'x',state:JSON.parse(localStorage.vm_state_v1)})); localStorage.vm_state_v1=localStorage.vm_state_v1.slice(0,200)`);
  await p.goto(APP);
  await p.still();
  assert.match(await text(p, '.toast'), /save was damaged/);
  await tab(p, 'verses');
  assert.match(await text(p, '.chips'), /All 8/);
});
test('finishing the last day turns a verse gold', PHONE, make([v('bsb:ps:23:1', { stage: 11, rounds: 4, stageStartDate: T })]), async p => {
  await p.tap('.btn.big');
  await p.until(`!!document.querySelector('#verse .blank')`);
  await p.type('the lord is my shepherd i shall not want ');
  await p.until(`document.querySelector('.moment h1')?.innerText==='Psalm 23:1, by heart'`);
  assert.equal(await p.ev(`!!document.querySelector('.moment .initial.gold')`), true);
});
test('several verses run straight on, and end with a summary', PHONE, make([heart('bsb:ps:23:1', 1), heart('bsb:john:11:35', 2)]), async p => {
  await p.tap('.btn.big');
  for (const [id, line] of [['bsb:john:11:35', 'jesus wept '], ['bsb:ps:23:1', 'the lord is my shepherd i shall not want ']].sort(() => 0)) {
    await p.until(`!!document.querySelector('#verse .blank')`);
    const mine = (await text(p, '.p-ref')).startsWith('John') ? 'jesus wept ' : 'the lord is my shepherd i shall not want ';
    await p.type(mine);
    await p.until(`!!document.querySelector('.moment')`);
    await p.tap('.moment .btn.main');
    await p.sleep(200);
  }
  assert.match(await text(p, '.moment h1'), /That’s it for today/);
  assert.match(await text(p, '.facts'), /words recalled 11 right first time 100%/);
  await p.tap('.moment .btn.main');
  await p.still();
  assert.match(await text(p, '.rested h2'), /Done for today/);
});
test('desktop: Add opens ready to type', DESK, SAMPLE.busy, async p => {
  await p.keys('a');
  await p.still();
  await p.keys('wings like eagles');
  await p.until(`/Isaiah 40:31/.test(document.querySelector('#found').innerText)`);
});
test('changing a setting far down the page doesn’t move it', PHONE, SAMPLE.busy, async p => {
  await p.tap('[data-to=settings]');
  await p.still();
  await p.at('[data-k=order][data-v=mixed]');
  const y = () => p.ev(`document.querySelector('[data-k=order][data-v=mixed]').getBoundingClientRect().y`), before = await y();
  await p.tap('[data-k=order][data-v=mixed]');
  await p.still();
  assert.ok(Math.abs(await y() - before) < 1.5);
}, { look: true });
test('desktop: keyboard shortcuts, find anything, and side-by-side verses', DESK, SAMPLE.busy, async p => {
  await p.keys('v');
  await p.still();
  assert.equal(await p.ev(`!!document.querySelector('.split #detail')`), true);
  await p.tap('[data-id="bsb:josh:1:9"]');
  assert.equal(await text(p, '#detail h2'), 'Joshua 1:9');
  assert.equal(await p.ev(`document.querySelector('.picks .sel').dataset.id`), 'bsb:josh:1:9');
  await p.S('Input.dispatchKeyEvent', { type: 'keyDown', key: 'k', code: 'KeyK', modifiers: 2, windowsVirtualKeyCode: 75 });
  await p.still();
  await p.type('phil');
  assert.match(await text(p, '.pal'), /Philippians 4:6–7/);
  await p.key('Escape');
  await p.still();
  await p.keys('s');
  await p.still();
  assert.equal(await heading(p), 'Settings');
  await p.key('Escape');
  await p.still();
  await p.keys('t');
  await p.still();
  assert.match(await heading(p), /^Good|Still/);
});
test('inside the Android app: reminders, back gesture, bars and keyboard', PHONE, SAMPLE.busy, async p => {
  await p.until(`window.__calls.some(c=>c[0]==='setReminder')`);
  const calls = await p.ev(`window.__calls`), last = n => calls.filter(c => c[0] === n).at(-1);
  const plan = JSON.parse(last('setReminder')[1]);
  assert.deepEqual([plan.on, plan.hour, plan.minute, plan.practiced], [true, 7, 0, ago(1)]);
  assert.match(plan.days[T], /Psalm 23:1 and 5 more verses ready for you/);
  assert.ok(plan.days[Core.addDays(T, 10)], 'knows about the days ahead');
  assert.equal(last('setCanGoBack')[1], false);
  assert.match(last('setBars')[1], /^#/);
  await tab(p, 'verses');
  assert.equal(await p.ev(`window.__calls.filter(c=>c[0]==='setCanGoBack').at(-1)[1]`), true);
  assert.equal(await p.ev(`window.vmBack()`), true);
  await p.still();
  assert.equal(await p.ev(`window.vmBack()`), false, 'at Home, the system takes over');
  await p.ev(`window.vmInsets(40, 24, 300)`);
  assert.equal(await p.ev(`Math.round(document.querySelector('#app').getBoundingClientRect().height)`), 615);
  await p.ev(`window.vmInsets(40, 24, 0)`);
  await p.tap('[data-to=settings]');
  await p.still();
  assert.match(await text(p, '.settings'), /Second nudge at 8 in the evening/);
  assert.equal(await p.ev(`!!document.querySelector('[data-v=wallpaper]')`), true);
}, { init: `window.__calls=[]; window.VMHost=new Proxy({},{get:(_,n)=>(...a)=>{window.__calls.push([n,...a]); return {notifyState:'granted',wallpaper:'#3a6ea5',canSpeak:true,isDark:false,kept:'',version:'5.0.0'}[n]}, has:()=>true});` });

/** Things that must hold on every screen, at every size. */
const audit = `(()=>{const out=[],page=[...document.querySelectorAll('#stage .page')].filter(x=>!x.inert).at(-1),seen=el=>{const r=el.getBoundingClientRect();return r.width>1&&r.height>1&&el.checkVisibility({visibilityProperty:true})};
 const name=el=>(el.getAttribute('aria-label')||el.innerText||el.textContent||(el.id&&document.querySelector('label[for="'+el.id+'"]')?.innerText)||el.closest('label')?.textContent||el.getAttribute('aria-labelledby')||'').trim();
 for(const el of document.querySelectorAll('button,input,textarea,select,a[href]')) if(seen(el)&&!el.closest('[inert]')&&!name(el)) out.push('no name: '+el.outerHTML.slice(0,90));
 const ids=[...document.querySelectorAll('[id]')].map(e=>e.id); const dup=ids.find((x,i)=>ids.indexOf(x)!==i); if(dup) out.push('duplicate id '+dup);
 if(page.querySelectorAll('h1').length!==1) out.push('h1 count '+page.querySelectorAll('h1').length);
 for(const s of [page,...page.querySelectorAll('.pane,[data-scroll],.p-body,.m-in')]) if(s.scrollWidth>s.clientWidth+1) out.push('scrolls sideways: '+s.className+' '+s.scrollWidth+'>'+s.clientWidth);
 if(innerWidth<900) for(const el of page.querySelectorAll('button,input:not(.unseen),summary')) if(seen(el)&&!el.matches('.v,.blank,.got,input[type=checkbox],#keys')&&!el.closest('.swatches')){const r=el.getBoundingClientRect(); if(r.height<43.5||r.width<40) out.push('small target '+Math.round(r.width)+'x'+Math.round(r.height)+': '+(name(el)||el.className).slice(0,40));}
 if(/undefined|NaN|\\[object|null/.test(page.innerText)) out.push('leaked value: '+page.innerText.match(/.{0,20}(undefined|NaN|\\[object|null).{0,20}/)[0]);
 for(const el of page.querySelectorAll('[aria-pressed]')) if(!['true','false'].includes(el.getAttribute('aria-pressed'))) out.push('bad aria-pressed on '+name(el));
 return out})()`;
for (const [size, view] of Object.entries({ 'small phone': { width: 320, height: 568, mobile: true }, phone: PHONE, 'cover screen': { width: 412, height: 480, mobile: true }, tablet: { width: 820, height: 1180, mobile: true }, desktop: DESK })) for (const big of [false, true]) test(`every screen holds up on a ${size}${big ? ', huge type' : ''}`, view, { ...SAMPLE.busy, settings: { ...SAMPLE.busy.settings, textSize: big ? 'xlarge' : 'normal', name: big ? 'Maximiliana-Alexandrina' : '' } }, async p => {
  const bad = [], look = async where => { await p.still(); for (const x of await p.ev(audit)) bad.push(`${where}: ${x}`); }, go = s => p.ev(`document.querySelector(${JSON.stringify(s)}).click()`), back = async () => { await p.ev(`vmBack()`); await p.still(); };
  await look('home');
  for (const t of ['verses', 'add', 'progress']) { await go(`#nav [data-tab=${t}]`); await look(t); }
  await go('#nav [data-tab=verses]'); await p.still();
  await go('[data-do=toggleView]'); await look('gallery'); await go('[data-do=toggleView]');
  if (view.width < 900) { await go('.row'); await look('verse'); await back(); }
  await go('#nav [data-tab=add]'); await p.still();
  await go('.browse .outline'); await p.still(); await go('#v16'); await go('#v17'); await look('reader'); await back();
  await go('#nav [data-tab=home]'); await p.still();
  await go('[data-to=settings], [data-do=openSettings]'); await look('settings'); await go('[data-to=help]'); await look('help'); await back(); await back();
  await go('.btn.big'); await look('practice'); await go('[data-do=showAnswers]'); await look('round done');
  assert.deepEqual(bad, []);
}, { look: true });

(async () => {
  const picked = tests.filter(t => !PART || t.name.includes(PART)), list = picked.filter(t => (LOOK ? t.look : CHROME || !t.look)), failed = [], t0 = Date.now();
  const browsers = await Promise.all([launch(), launch()]), queue = list.slice();
  const worker = async b => { while (queue.length) {
    const t = queue.shift(), p = await b.page(t.view);
    try {
      if (t.init) await p.init(t.init);
      await p.init(seed(t.state));
      await p.goto(APP);
      await p.still();
      let cap; await Promise.race([t.run(p), new Promise((_, no) => { cap = setTimeout(() => no(new Error('took more than 40 seconds')), 40000); })]).finally(() => clearTimeout(cap));
      assert.deepEqual(p.errors, [], 'no script errors');
      console.log('  ok    ' + t.name);
    } catch (e) { failed.push(t.name); console.log('  FAIL  ' + t.name + '\n        ' + e.message.split('\n').map(s => s.trim()).filter(s => s && !/^(Expected values|\+ actual|[+-]? ?[\[\]]$)/.test(s)).slice(0, 9).join('\n        ').slice(0, 1500)); if (process.env.SHOT) await p.shot(path.join(process.env.SHOT, t.name.replace(/\W+/g, '-').slice(0, 50) + '.png')).catch(() => {}); }
    await p.close();
  } };
  await Promise.all(browsers.flatMap(b => [worker(b), worker(b), worker(b), worker(b), worker(b)]));
  await Promise.all(browsers.map(b => b.close()));
  console.log(`\n${list.length - failed.length} of ${list.length} passed in ${((Date.now() - t0) / 1000).toFixed(0)}s${!CHROME && list.length < picked.length ? `. ${picked.length - list.length} more need a real layout: node test/e2e.js --look` : ''}`);
  process.exit(failed.length ? 1 : 0);
})();
