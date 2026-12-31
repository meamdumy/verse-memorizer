/* The Blood engine against the JavaScript it replaced: same questions, same answers. */
const { test, beforeEach } = require('node:test'), assert = require('node:assert/strict');
const { Core, withBible, rng, T, day } = require('./setup.js'), Old = require('./old-core.js');
const books = () => withBible().bsb.map(b => ({ id: b.abbrev, name: b.name, chapters: b.chapters.map(c => c.length) }));
const pick = (r, list) => list[Math.floor(r() * list.length)], copy = x => JSON.parse(JSON.stringify(x));
const same = (a, b, why) => { if (JSON.stringify(a) !== JSON.stringify(b)) assert.deepEqual(a, b, why); };
const setPace = s => { Core.configure(s); Old.configure(s); };
beforeEach(() => setPace(Old.defaults()));

for (const tr of ['bsb', 'web']) test(`every verse of the ${tr.toUpperCase()} splits into the same words`, () => {
  let n = 0; for (const b of withBible()[tr]) for (const c of b.chapters) for (const t of c) { n++; same(Core.tokenize(t), Old.tokenize(t), t); }
  assert.ok(n > 31000);
});
test('awkward text', () => {
  const bits = ['a', 'É', 'ß', 'İ', 'ﬁ', '’', "'", '-', '‑', '—', ' ', '  ', '\n', '\u00a0', '“', '”', ',', '12', '日本', '👍', '\u0301', '(', '.'], r = rng(5);
  for (let i = 0; i < 4000; i++) { const s = Array.from({ length: Math.floor(r() * 9) }, () => pick(r, bits)).join(''); same(Core.tokenize(s), Old.tokenize(s), JSON.stringify(s)); same(Core.fold(s), Old.fold(s), JSON.stringify(s)); }
  assert.equal(Core.fold('a\ud83d b'), 'ab', 'half an emoji does no harm');
});
test('answers, typos included', () => {
  const r = rng(9), words = [...new Set(withBible().bsb[18].chapters.flat().slice(0, 600).flatMap(t => Old.tokenize(t).map(k => k.core)))], abc = 'abcdefghijklmnopqrstuvwxyzé’';
  const slip = w => { const i = Math.floor(r() * w.length), k = r(); return k < .25 ? w.slice(0, i) + w.slice(i + 1) : k < .5 ? w.slice(0, i) + pick(r, abc) + w.slice(i) : k < .75 ? w.slice(0, i) + (w[i + 1] || '') + w[i] + w.slice(i + 2) : w.slice(0, i) + pick(r, abc) + w.slice(i + 1); };
  const known = new Set(words.map(Old.fold)), o = { isWord: w => known.has(w) };
  for (let i = 0; i < 6000; i++) { const w = pick(r, words), t = r() < .1 ? pick(r, words) : slip(r() < .5 ? slip(w) : w); same(Core.judge(t, w, o), Old.judge(t, w, o), `${t} for ${w}`); }
});
test('references, typed every which way', () => {
  const B = books(), r = rng(3), names = [...B.map(b => b.name), ...Object.entries(Old.ALIASES).flatMap(([k, v]) => [k, ...v.split(' ')]), 'First John', '2nd kings', 'iii john', 'i cor', 'Song of songs', 'revelations', 'phillipians', 'is', 'jo', 'zzz', '']; let refs = 0;
  for (let i = 0; i < 6000; i++) {
    let q = pick(r, names); if (r() < .15) q = q.slice(0, 1 + Math.floor(r() * q.length)); if (r() < .1) q = q.toUpperCase();
    const n = () => Math.floor(r() * (r() < .1 ? 1400 : 40)), k = r();
    if (k > .15) q += pick(r, [' ', '', '  ']) + n(); if (k > .35) q += pick(r, [':', ' ', '.', ', ', ' : ']) + n(); if (k > .7) q += pick(r, ['-', '–', ' - ', ' to ', '—']) + n(); if (r() < .05) q += pick(r, [' ', ':', '-', 'x']);
    const a = Core.parseRef(q, B), b = Old.parseRef(q, B); if (b && !b.error) refs++;
    same(a && { id: a.book.id, c: a.chapter ?? null, f: a.from ?? null, t: a.to ?? null, e: a.error }, b && { id: b.book.id, c: b.chapter ?? null, f: b.from ?? null, t: b.to ?? null, e: b.error }, JSON.stringify(q));
    same(Core.findBooks(q, B).map(x => x.id), Old.findBooks(q, B).map(x => x.id), JSON.stringify(q));
  }
  assert.ok(refs > 1500);
});
test('months of practice, one step at a time', () => {
  const r = rng(77);
  for (let run = 0; run < 60; run++) {
    const s = { rounds: pick(r, [3, 5, 7]), pace: pick(r, ['gentle', 'steady', 'quick']) }; setPace(s);
    const a = Core.newVerse('bsb', 'ps', 23, 1, pick(r, [null, 1, 4]), T, 5), b = Old.newVerse('bsb', 'ps', 23, 1, null, T, 5), words = 1 + Math.floor(r() * 30), spaced = r() < .5;
    a.id = b.id; a.verseEnd = b.verseEnd;
    for (let d = 0; d < 45; d += r() < .1 ? 3 : 1) {
      const t = day(d); same(Core.advance(a, t), Old.advance(b, t));
      for (let i = 0; i < 8; i++) {
        for (const f of ['due', 'dueOn', 'finishedToday']) same(Core[f](a, t), Old[f](b, t), f);
        for (const f of ['progress', 'dayNumber', 'memorized']) same(Core[f](a), Old[f](b), f); same(Core.seconds(a, words), Old.seconds(b, words));
        const k = r(), both = f => same(f(Core, a), f(Old, b));
        if (k < .04) a.skippedDate = b.skippedDate = t; else if (k < .06) both((C, v) => C.reset(v, t)); else if (k < .1) both((C, v) => C.settle(v, t)); else if (k < .14) both((C, v) => C.setReviewStyle([v], spaced, t));
        else if (b.completed) both((C, v) => C.finishReview(v, t, spaced, k < .8)); else if (b.stage === 1) both((C, v) => C.finishReading(v, t));
        else { const seed = 1 + Math.floor(k * 1e6); both((C, v) => { const h = C.draw(v, words, rng(seed)); v.open = { stage: v.stage, hidden: h, got: [], misses: 0, peeked: false }; return h; }); if (k < .9) both((C, v) => C.finishRound(v, t)); }
        same(a, b, `run ${run}, day ${d}`);
      }
    }
  }
});
test('streaks', () => {
  const r = rng(21);
  for (let i = 0; i < 400; i++) {
    const vs = Array.from({ length: Math.floor(r() * 4) }, (_, k) => ({ ...Old.newVerse('bsb', 'john', 3, k + 1, null, day(-Math.floor(r() * 12)), 1), completed: r() < .6, stage: 1 + Math.floor(r() * 11), rounds: Math.floor(r() * 6), nextReview: r() < .6 ? day(Math.floor(r() * 20) - 8) : null, lastReviewDate: day(-3) }));
    const s = { settings: { ...Old.defaults(), streak: Math.floor(r() * 9), bestStreak: Math.floor(r() * 9), lastPracticeDay: r() < .1 ? null : day(1 - Math.floor(r() * 9)) }, verses: Object.fromEntries(vs.map(v => [v.id, v])), log: Object.fromEntries(Array.from({ length: 6 }, () => [day(-Math.floor(r() * 9)), { r: 0, w: 0, m: 0, skip: r() < .7 }])) }, z = copy(s);
    same(Core.streak(s, T), Old.streak(s, T)); Core.record(s, T, { words: 2 }); Old.record(z, T, { words: 2 }); same(s, z);
  }
});
test('damaged and hand-edited saves are cleaned the same way', () => {
  const r = rng(404), junk = [null, true, false, 0, -1, 3.7, 1e9, '', '4', '12abc', 'x', [], {}, [1, 'x', -2, 2.5, 4], '2026-03-09', '2026-02-31', 'lapis', '  Hope  ', 'a'.repeat(50) + '👍', ['Hope', 'Hope ', 7, ''], 'web', 'ps'];
  const spoil = o => { for (const k of Object.keys(o)) { if (r() < .12) { const j = pick(r, junk); o[k] = Array.isArray(j) && !['pool', 'used', 'tags', 'hidden', 'got', 'verses', 'log', 'open'].includes(k) ? 'x' : copy(j); } else if (r() < .04) delete o[k]; else if (o[k] && typeof o[k] === 'object') spoil(o[k]); } return o; };
  const sorted = x => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.keys(x).sort().map(k => [k, sorted(x[k])])) : x), now = Date.now;
  Date.now = () => 1.77e12;
  try {
    for (let i = 0; i < 2500; i++) {
      const vs = Array.from({ length: 3 }, (_, k) => ({ ...Old.newVerse(pick(r, ['bsb', 'web']), pick(r, ['ps', 'john', 'jude']), 1 + k, 2, pick(r, [null, 5]), T, 1.76e12 + k), stage: 4, pool: [1, 2], used: [0], poolStage: 4, tags: ['Hope'], note: 'x', open: r() < .5 ? { stage: 4, hidden: [1, 5], got: [1], misses: 1, peeked: false } : null }));
      const s = spoil({ schema: 5, rev: 3, verses: Object.fromEntries(vs.map(v => [v.id, v])), settings: { ...Old.defaults(), streak: 3, lastPracticeDay: T }, log: r() < .5 ? { [T]: { r: 2, w: 9, m: 1 } } : {} });
      for (const v of Object.values(s.verses || {})) if (v && (v.addedAt === 3.7 || v.addedAt === true)) v.addedAt = 3; // Blood keeps whole milliseconds
      same(sorted(Core.cleanState(s, T)), sorted(Old.cleanState(s, T)), JSON.stringify(s));
      const text = JSON.stringify(s); same(sorted(Core.importText(text, T)), sorted(Old.importText(text, T)), text);
    }
  } finally { Date.now = now; }
});
test('a fault inside the engine doesn’t stop the next question', () => {
  assert.throws(() => Core.setReviewStyle([{ completed: true, level: 50 }], true, T), /engine/);
  assert.equal(Core.addDays('2026-03-10', 1), '2026-03-11');
});
