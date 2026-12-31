const { test, beforeEach } = require('node:test'), assert = require('node:assert/strict');
const { Core, rng, T, day, verse, stateOf, memory } = require('./setup.js');
beforeEach(() => Core.configure(Core.defaults()));

test('dates are local, and safe across months, years and clock changes', () => {
  assert.equal(Core.dayOf(new Date(2026, 0, 5, 23, 59)), '2026-01-05');
  assert.equal(Core.addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(Core.addDays('2028-02-28', 1), '2028-02-29');
  for (let d = '2026-01-01', i = 0; i < 800; i++) { const n = Core.addDays(d, 1); assert.equal(Core.daysBetween(d, n), 1); d = n; }
  assert.equal(Core.isDay('2026-02-30'), false);
  assert.equal(Core.isDay('garbage'), false);
});
test('judging answers', () => {
  const isWord = w => ['live', 'love', 'him', 'his', 'them', 'then', 'there'].includes(w), j = (a, b, o) => Core.judge(a, b, { isWord, ...o });
  assert.equal(j('Shepherd', 'shepherd'), 'right');
  assert.equal(j(' lords ', 'LORD’s'), 'right');
  assert.equal(j('wellknown', 'well-known'), 'right');
  assert.equal(j('sheperd', 'shepherd'), 'close');
  assert.equal(j('shephred', 'shepherd'), 'close');
  assert.equal(j('sheperd', 'shepherd', { forgiving: false }), 'wrong');
  assert.equal(j('live', 'love'), 'wrong', 'a real word is never a typo');
  assert.equal(j('his', 'him'), 'wrong');
  assert.equal(j('hin', 'him'), 'wrong', 'short words must be right');
  assert.equal(j('', 'him'), 'empty');
  assert.equal(j('  ', 'him'), 'empty');
});
test('eleven days from first reading to knowing it by heart', () => {
  const v = verse(), hidden = [];
  assert.equal(Core.due(v, T), true);
  Core.finishReading(v, T);
  assert.equal(Core.due(v, T), false);
  for (let d = 1; d <= 10; d++) {
    Core.advance(v, day(d));
    assert.equal(Core.due(v, day(d)), true, `due on day ${d + 1}`);
    assert.equal(Core.dayNumber(v), d + 1);
    hidden.push(Math.round(Core.hiddenShare(v.stage) * 100));
    for (let r = 1; r <= 5; r++) { v.open = { stage: v.stage, hidden: Core.draw(v, 20, rng(d * 10 + r)) }; assert.equal(Core.finishRound(v, day(d)), r === 5); }
    assert.equal(Core.due(v, day(d)), false);
    assert.equal(Core.finishedToday(v, day(d)), true);
  }
  assert.deepEqual(hidden, [10, 20, 30, 40, 50, 60, 70, 80, 90, 100]);
  assert.equal(Core.memorized(v), true);
  assert.equal(v.completed, false);
  Core.advance(v, day(11));
  assert.equal(v.completed, true);
  assert.equal(v.completedAt, day(10));
  assert.equal(Core.due(v, day(11)), true);
});
test('faster paces and shorter days', () => {
  for (const [pace, days] of [['gentle', 11], ['steady', 6], ['quick', 5]]) for (const rounds of [3, 5, 7]) {
    Core.configure({ pace, rounds });
    assert.equal(Core.daysTotal(), days);
    const v = verse();
    Core.finishReading(v, T);
    let d = 1;
    for (; !Core.memorized(v) && d < 30; d++) { Core.advance(v, day(d)); assert.equal(Core.dayNumber(v), d + 1, pace); for (let r = 0; r < rounds; r++) Core.finishRound(v, day(d)); }
    assert.equal(d, days, `${pace} takes ${days} days`);
  }
});
test('coming back after a gap picks up at the next day, once', () => {
  const v = verse({ stage: 3, rounds: 5, stageDoneDate: T });
  assert.equal(Core.advance(v, day(9)), true);
  assert.equal(v.stage, 4);
  assert.equal(Core.advance(v, day(9)), false);
});
test('opening yesterday’s finished verse starts today’s work, not a sixth round', () => {
  const v = verse({ stage: 3, rounds: 5, stageDoneDate: day(-1) });
  Core.advance(v, T);
  assert.deepEqual([v.stage, v.rounds, v.stageDoneDate], [4, 0, null]);
});
test('skipping loses nothing', () => {
  const v = verse({ stage: 4, rounds: 2, skippedDate: T });
  assert.equal(Core.due(v, T), false);
  assert.equal(Core.due(v, day(1)), true);
  assert.deepEqual([v.stage, v.rounds], [4, 2]);
});
test('changing to fewer rounds finishes a day already that far along', () => {
  const v = verse({ stage: 4, rounds: 4 });
  Core.configure({ rounds: 3 });
  Core.settle(v, T);
  assert.equal(Core.finishedToday(v, T), true);
});
test('blanks: the right number, no repeats until every word has had a turn', () => {
  for (const count of [1, 2, 5, 13, 22, 40]) for (const stage of [2, 4, 6, 9, 11]) {
    const v = verse({ stage }), want = Math.max(1, Math.ceil(Core.hiddenShare(stage) * count - 1e-9)), seen = [];
    for (let r = 0; r < 5; r++) {
      const got = Core.draw(v, count, rng(r + count));
      assert.equal(got.length, want);
      assert.equal(new Set(got).size, want, 'no word twice in one round');
      assert.ok(got.every(i => i >= 0 && i < count));
      if (seen.length + want <= count) { assert.ok(got.every(i => !seen.includes(i)), 'fresh words while any are left'); seen.push(...got); } else seen.length = count;
      Core.commit(v, got);
    }
  }
  assert.deepEqual(Core.draw(verse({ stage: 5 }), 0), []);
});
test('a damaged plan is rebuilt', () => {
  const v = verse({ stage: 3, poolStage: 3, pool: [0, 0, 99, -1], used: ['x'] });
  assert.equal(Core.draw(v, 10, rng()).length, 2);
});
test('extra practice leaves the plan alone', () => {
  const v = verse({ stage: 5, poolStage: 5, pool: [1, 2, 3], used: [0] }), was = JSON.stringify(v);
  assert.equal(Core.drawExtra(0.4, 10, rng()).length, 4);
  assert.equal(JSON.stringify(v), was);
});

test('streaks grow daily and end after a missed day', () => {
  const s = stateOf([verse()]);
  for (let d = 0; d < 5; d++) Core.record(s, day(d), { words: 3 });
  assert.equal(Core.streak(s, day(4)).days, 5);
  assert.equal(Core.streak(s, day(4)).today, true);
  assert.equal(Core.streak(s, day(5)).days, 5, 'still alive the next morning');
  assert.equal(Core.streak(s, day(6)).days, 0, 'over once a day is missed');
  assert.equal(Core.streak(s, day(6)).best, 5);
  Core.record(s, day(6));
  assert.equal(Core.streak(s, day(6)).days, 1);
  assert.equal(s.settings.bestStreak, 5);
});
test('a day skipped on purpose, or with nothing due, doesn’t end a streak', () => {
  const s = stateOf([verse()]);
  Core.record(s, T);
  Core.entry(s, day(1)).skip = true;
  assert.equal(Core.streak(s, day(2)).days, 1);
  const quiet = stateOf([verse({ completed: true, lastReviewDate: T, nextReview: day(7), addedDay: day(-30) })]);
  Core.record(quiet, T);
  assert.equal(Core.streak(quiet, day(7)).days, 1, 'nothing was due all week');
  assert.equal(Core.streak(quiet, day(8)).days, 0, 'missed the day it was due');
});
test('practising twice in a day counts once', () => {
  const s = stateOf([verse()]);
  Core.record(s, T, { words: 2, misses: 1 });
  Core.record(s, T, { words: 3 });
  assert.equal(s.settings.streak, 1);
  assert.deepEqual(s.log[T], { r: 2, w: 5, m: 1 });
});

test('spaced reviews stretch out, and shrink after a rough one', () => {
  const v = verse({ completed: true, completedAt: T, stage: 11 });
  const gaps = [];
  let d = T;
  for (let i = 0; i < 6; i++) { Core.finishReview(v, d, true, true); gaps.push(Core.daysBetween(d, v.nextReview)); d = v.nextReview; assert.equal(Core.due(v, Core.addDays(d, -1)), gaps.at(-1) === 0); assert.equal(Core.due(v, d), true); }
  assert.deepEqual(gaps, [1, 2, 4, 7, 14, 30]);
  Core.finishReview(v, d, true, false);
  assert.equal(Core.daysBetween(d, v.nextReview), 4);
});
test('daily reviews come back every day, and the style can be switched both ways', () => {
  const v = verse({ completed: true, completedAt: day(-40), lastReviewDate: day(-1), stage: 11 });
  assert.equal(Core.due(v, T), true);
  Core.finishReview(v, T, false, true);
  assert.equal(Core.due(v, T), false);
  assert.equal(Core.due(v, day(1)), true);
  Core.setReviewStyle([v], true, T);
  assert.equal(v.nextReview, day(30), 'credit for forty days of knowing it');
  Core.setReviewStyle([v], false, T);
  assert.equal(Core.due(v, day(1)), true);
});

test('progress never goes backwards on the way up', () => {
  const v = verse();
  let last = Core.progress(v);
  Core.finishReading(v, T);
  for (let d = 1; d <= 10; d++) { Core.advance(v, day(d)); for (let r = 0; r < 5; r++) { Core.finishRound(v, day(d)); const p = Core.progress(v); assert.ok(p >= last, `day ${d} round ${r}: ${p} < ${last}`); last = p; } }
  assert.equal(last, 1);
});

test('state survives saving and loading', () => {
  const m = memory(), s = stateOf([verse({ stage: 4, rounds: 2, tags: ['Hope'], note: 'x', open: { stage: 4, hidden: [1, 5], got: [1], misses: 1, peeked: false } })], { palette: 'lapis', firstRun: false }, { [T]: { r: 2, w: 9, m: 1 } });
  assert.equal(Core.save(m, s, T), true);
  assert.deepEqual(Core.load(m, T).state, s);
});
test('progress from version 4 carries over', () => {
  const old = { verses: { 'bsb:ps:23:1': { id: 'bsb:ps:23:1', translation: 'bsb', abbrev: 'ps', chapter: 23, verse: 1, addedAt: 1765000000000, stage: 6, rounds: 3, stageStartDate: T, stageDoneDate: null, completed: false, completedAt: null, lastReviewDate: null, skippedDate: null, pool: [1, 2], used: [0], poolStage: 6 } }, settings: { theme: 'amoled', palette: 'lapis', textSize: 'large', notifHour: 6, notifMin: 30, firstRun: false, streak: 4, lastPracticeDay: day(-1), lastBrowseBook: 'ps', lastBrowseChapter: 23 } };
  const { state } = Core.load(memory({ [Core.KEY]: JSON.stringify(old) }), T), v = state.verses['bsb:ps:23:1'];
  assert.deepEqual([v.stage, v.rounds, v.pool, v.tags, v.note], [6, 3, [1, 2], [], '']);
  assert.deepEqual([state.settings.theme, state.settings.palette, state.settings.textSize, state.settings.notifHour, state.settings.firstRun], ['amoled', 'lapis', 'large', 6, false]);
  assert.equal(Core.streak(state, T).days, 4);
  assert.deepEqual(Object.keys(state.log).sort(), [day(-4), day(-3), day(-2), day(-1)]);
});
test('every save counts up, whatever the clock says', () => {
  const m = memory(), s = stateOf([verse()]), now = Date.now;
  Core.save(m, s, T);
  try { Date.now = () => 0; Core.save(m, s, T); } finally { Date.now = now; }
  assert.equal(JSON.parse(m.data[Core.KEY]).rev, 2);
  assert.equal(Core.load(m, T).state.rev, 2);
});
test('a damaged save falls back to the spare instead of starting over', () => {
  const m = memory(), s = stateOf([verse()]);
  Core.save(m, s, T);
  m.data[Core.KEY] = m.data[Core.KEY].slice(0, 80);
  const r = Core.load(m, T);
  assert.equal(r.recovered, true);
  assert.equal(Object.keys(r.state.verses).length, 1);
  assert.ok(m.data[Core.BROKEN], 'the damaged text is kept');
});
test('nonsense in storage never throws', () => {
  for (const junk of ['', 'null', '[]', '42', '{"verses":7}', '{"verses":{"a":null,"b":{"abbrev":"nope","chapter":1,"verse":1},"c":{"abbrev":"john","chapter":"x","verse":1}},"settings":[],"log":{"bad":1}}']) {
    const { state } = Core.load(memory({ [Core.KEY]: junk }), T);
    assert.deepEqual(state.verses, {});
    assert.equal(state.settings.theme, 'system');
  }
  assert.equal(Core.load(null, T).recovered, false);
  assert.equal(Core.save({ setItem() { throw new Error('full'); }, getItem: () => null }, stateOf([]), T), false);
});
test('backups round-trip, and bad ones say why', () => {
  const s = stateOf([verse({ stage: 7 }), { ...Core.newVerse('web', 'ps', 23, 1, 6, T, 5), stage: 2 }], { firstRun: false });
  const r = Core.importText(Core.exportText(s), T);
  assert.equal(r.count, 2);
  assert.deepEqual(r.state, s);
  assert.equal(Object.keys(r.state.verses)[1], 'web:ps:23:1-6');
  assert.match(Core.importText('').error, /nothing here/);
  assert.match(Core.importText('{"app":').error, /complete/);
  assert.match(Core.importText('{"hello":1}').error, /isn’t a Verse Memorizer/);
  assert.match(Core.importText('{"verses":{"x":{"abbrev":"zz"}}}').error, /None/);
});
test('backups wrapped in some other envelope still restore', () => {
  for (const wrap of ['state', 'data', 'backup']) assert.equal(Core.importText(JSON.stringify({ version: 2, [wrap]: { verses: { 'bsb:john:3:16': { stage: 5 } } } }), T).count, 1);
});
test('version 4 backups restore, even hand-edited ones', () => {
  const r = Core.importText(JSON.stringify({ app: 'verse-memorizer', format: 1, state: { verses: { 'bsb:john:3:16': { stage: 5 } }, settings: {} } }), T);
  assert.equal(r.state.verses['bsb:john:3:16'].stage, 5);
});
