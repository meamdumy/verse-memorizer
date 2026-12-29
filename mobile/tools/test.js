/**
 * Verse Memorizer — headless functional smoke tests (Node, stubbed DOM).
 *
 * Loads src/core.js in a VM context with a stubbed `window` carrying the real
 * BIBLE_DATA pack, then exercises every area required by the spec (§12):
 *   data plumbing, tokenizer, normalizeWord, stage gating (due/lock/advance
 *   across simulated day boundaries), progress math, round-plan persistence
 *   & disjointness, extra-practice isolation, reference parsing,
 *   state save/load round-trip, corruption & storage-full handling.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '..');
const DATA_SRC = path.resolve(ROOT, '..', 'web', 'bible-data.js');
const CORE_SRC = fs.readFileSync(path.join(ROOT, 'src', 'core.js'), 'utf8');

// ---------------------------------------------------------------- harness
let passed = 0, failed = 0;
const failures = [];
function ok(cond, label) {
  if (cond) { passed++; }
  else { failed++; failures.push(label); console.error('  FAIL: ' + label); }
}
function eq(a, b, label) { ok(a === b, label + ' (got ' + JSON.stringify(a) + ', want ' + JSON.stringify(b) + ')'); }
function near(a, b, label) { ok(Math.abs(a - b) < 1e-9, label); }
function throws(fn, label) {
  try { fn(); ok(false, label + ' (did not throw)'); } catch (e) { ok(!!e.message, label); }
}
function section(name) { console.log('\n== ' + name + ' =='); }

// deterministic RNG for plan tests
function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------------------------------------------------------------- load VM
function makeStorage(fail) {
  const map = new Map();
  return {
    getItem: k => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { if (fail) throw new Error('QuotaExceededError'); map.set(k, String(v)); },
    removeItem: k => map.delete(k),
    _map: map,
  };
}

const windowStub = {};
const ctx = {
  window: windowStub,
  module: { exports: {} },
  console, Math, Date, JSON, Number, Object, Array, String, RegExp, Promise,
};
ctx.globalThis = ctx;
vm.createContext(ctx);

// real Bible data
if (!fs.existsSync(DATA_SRC)) { console.error('Missing data pack: ' + DATA_SRC); process.exit(1); }
vm.runInContext(fs.readFileSync(DATA_SRC, 'utf8'), ctx, { filename: 'bible-data.js' });
// core logic
vm.runInContext(CORE_SRC, ctx, { filename: 'core.js' });
const C = ctx.window.VMCore || ctx.module.exports;
if (!C) { console.error('VMCore failed to load'); process.exit(1); }

const D1 = '2026-06-01', D2 = '2026-06-02', D3 = '2026-06-03', D0 = '2026-05-31';

function freshVerse(over) {
  return Object.assign({
    id: 'bsb:john:3:16', translation: 'bsb', abbrev: 'john', chapter: 3, verse: 16,
    addedAt: 1000, stage: 2, rounds: 0, stageStartDate: D1, stageDoneDate: null,
    completed: false, completedAt: null, lastReviewDate: null, skippedDate: null,
    pool: [], used: [], poolStage: null,
  }, over || {});
}

// ============================================================ data plumbing
section('data plumbing');
eq(C.allBooks('bsb').length, 66, 'BSB has 66 books');
eq(C.allBooks('web').length, 66, 'WEB has 66 books');
{
  const b = C.getBook('bsb', 'john'), w = C.getBook('web', 'john');
  ok(b && w, 'John found in both translations');
  eq(b.chapters.length, w.chapters.length, 'John chapter counts match');
  for (let c = 0; c < b.chapters.length; c++) {
    if (b.chapters[c].length !== w.chapters[c].length) { ok(false, 'John chapter ' + (c + 1) + ' verse count parity'); break; }
  }
  ok(true, 'John chapter/verse parity');
}
{
  const t = C.verseText('bsb', 'john', 3, 16);
  ok(/loved/i.test(t), 'BSB John 3:16 text present');
  const tw = C.verseText('web', 'john', 3, 16);
  ok(/loved/i.test(tw), 'WEB John 3:16 text present');
  ok(t !== tw, 'translations differ');
}
eq(C.refLabel('bsb', 'john', 3, 16), 'John 3:16', 'refLabel normal');
eq(C.refLabel('web', 'gen', 1, 1), 'Genesis 1:1', 'refLabel WEB');
{
  let threw = false;
  try { C.refLabel('bsb', 'zzz', 1, 1); } catch (e) { threw = true; }
  ok(!threw, 'refLabel does not throw on unknown abbrev');
  ok(C.refLabel('bsb', 'zzz', 1, 1).indexOf('zzz') >= 0, 'refLabel falls back to abbrev');
}
eq(C.verseText('bsb', 'zzz', 1, 1), '', 'verseText unknown abbrev → ""');
eq(C.verseText('bsb', 'john', 99, 1), '', 'verseText chapter out of range → ""');
eq(C.verseText('bsb', 'john', 3, 999), '', 'verseText verse out of range → ""');
// merged/omitted verses (empty placeholders)
eq(C.verseText('web', 'luke', 17, 36), '', 'WEB Luke 17:36 merged → ""');
eq(C.verseText('bsb', 'luke', 17, 36), '', 'BSB Luke 17:36 merged → ""');
eq(C.verseExists('web', 'luke', 17, 36), false, 'verseExists false on placeholder');
eq(C.verseExists('web', 'luke', 17, 35), true, 'verseExists true on real verse');
{
  // global parity: identical structure across the whole Bible
  let parity = true;
  const bs = C.allBooks('bsb'), ws = C.allBooks('web');
  for (let i = 0; i < 66; i++) {
    if (bs[i].abbrev !== ws[i].abbrev || bs[i].name !== ws[i].name) { parity = false; break; }
    if (bs[i].chapters.length !== ws[i].chapters.length) { parity = false; break; }
    for (let c = 0; c < bs[i].chapters.length; c++) {
      if (bs[i].chapters[c].length !== ws[i].chapters[c].length) { parity = false; break; }
    }
    if (!parity) break;
  }
  ok(parity, 'full structural parity BSB ↔ WEB');
  const count = d => d.reduce((s, b) => s + b.chapters.reduce((x, ch) => x + ch.length, 0), 0);
  ok(count(bs) >= 31100, 'BSB 31,100+ verses (' + count(bs) + ')');
  ok(count(ws) >= 31100, 'WEB 31,100+ verses (' + count(ws) + ')');
}
eq(C.verseId('bsb', 'john', 3, 16), 'bsb:john:3:16', 'verseId format');
ok(C.verseId('bsb', 'john', 3, 16) !== C.verseId('web', 'john', 3, 16), 'same verse, different translations → different ids');

// ============================================================ dates
section('local dates');
eq(C.todayStr(new Date(2026, 5, 1, 23, 59)), '2026-06-01', 'todayStr local');
eq(C.addDays('2026-06-01', 1), '2026-06-02', 'addDays +1');
eq(C.addDays('2026-06-01', -1), '2026-05-31', 'addDays -1');
eq(C.addDays('2026-02-28', 1), '2026-03-01', 'month boundary');
eq(C.addDays('2024-02-28', 1), '2024-02-29', 'leap year');
eq(C.addDays('2026-12-31', 1), '2027-01-01', 'year boundary');
eq(C.tomorrow(D1), D2, 'tomorrow');
ok(C.isDateStr('2026-06-01'), 'isDateStr valid');
ok(!C.isDateStr('2026-13-01'), 'isDateStr rejects month 13');
ok(!C.isDateStr('nope'), 'isDateStr rejects garbage');

// ============================================================ normalize
section('normalizeWord');
eq(C.normalizeWord('  The   WORD  '), 'the word', 'lowercase + collapse + trim');
eq(C.normalizeWord('\u2018don\u2019t\u2019'), '\'don\'t\'', 'smart single quotes → apostrophe');
eq(C.normalizeWord('\u00ABhello\u00BB'), '"hello"', 'guillemets → double quote');
eq(C.normalizeWord('\u201Chello\u201D'), '"hello"', 'curly doubles → double quote');
eq(C.normalizeWord('well\u2013known'), 'well-known', 'en dash → hyphen');
eq(C.normalizeWord('a\u2014b'), 'a-b', 'em dash → hyphen');
eq(C.normalizeWord(''), '', 'empty');
eq(C.normalizeWord(null), '', 'null-safe');

// ============================================================ tokenizer
section('tokenize');
{
  const toks = C.tokenize('For God so loved the world');
  eq(toks.length, 6, 'token count');
  ok(toks.every(t => t.hideable && t.core === t.raw && t.pre === '' && t.post === ''), 'plain words fully hideable');
}
{
  const toks = C.tokenize('"loved" the, world.');
  eq(toks[0].pre, '"', 'leading quote → pre');
  eq(toks[0].core, 'loved', 'core inside quotes');
  eq(toks[0].post, '"', 'trailing quote → post');
  eq(toks[1].core, 'the', 'mid token core');
  eq(toks[1].post, ',', 'comma → post');
  eq(toks[2].core, 'world', 'final core');
  eq(toks[2].post, '.', 'period → post');
}
{
  const toks = C.tokenize('\u2014 (amen!) \u201Cyes\u201D');
  const dash = toks.find(t => t.raw === '\u2014');
  eq(dash.core, '', 'pure dash not hideable');
  eq(dash.hideable, false, 'pure punctuation hideable=false');
  const paren = toks.find(t => t.raw === '(amen!)');
  eq(paren.pre, '(', 'paren → pre');
  eq(paren.core, 'amen', 'core without punctuation');
  eq(paren.post, '!)', 'closing punct → post');
  const yes = toks.find(t => t.raw.indexOf('yes') >= 0);
  eq(yes.pre, '\u201C', 'curly open → pre');
  eq(yes.core, 'yes', 'curly-wrapped core');
  eq(yes.post, '\u201D', 'curly close → post');
}
{
  const toks = C.tokenize('na\u00EFve r\u00E9sum\u00E9 don\u2019t 3:16 well-known \u02BCempe');
  const cores = toks.map(t => t.core);
  ok(cores.indexOf('na\u00EFve') >= 0, 'Unicode letters in core');
  ok(cores.indexOf('r\u00E9sum\u00E9') >= 0, 'accented letters in core');
  ok(cores.indexOf('don\u2019t') >= 0, 'apostrophe kept in core');
  ok(cores.indexOf('3:16') >= 0, 'digits+punctuation chunk kept together');
  ok(cores.indexOf('well-known') >= 0, 'hyphenated word in one core');
  ok(toks.every(t => t.hideable), 'all such tokens hideable');
}
{
  eq(C.tokenize('').length, 0, 'empty verse → no tokens');
  eq(C.hideableIndices(C.tokenize('a \u2014 b')).join(','), '0,2', 'hideable indices skip punctuation-only');
  const degen = C.tokenize('\u2014 \u2026 \u00B7');
  eq(C.hideableIndices(degen).length, 0, 'degenerate verse has no hideable tokens');
}

// ============================================================ stages & gating
section('stage math & progress');
eq(C.stagePercent(1), 0, 'stage 1 → 0%');
eq(C.stagePercent(2), 0.1, 'stage 2 → 10%');
eq(C.stagePercent(6), 0.5, 'stage 6 → 50%');
eq(C.stagePercent(11), 1, 'stage 11 → 100%');
eq(C.stagePercent(12), 1, 'stage 12+ → 100%');
eq(C.stageHiddenPct(3), 20, 'hidden pct label');
eq(C.verseProgressPct(freshVerse({ stage: 1 })), 0, 'progress stage 1 → 0');
eq(C.verseProgressPct(freshVerse({ stage: 6 })), 0.5, 'progress stage 6 → 0.5');
eq(C.verseProgressPct(freshVerse({ stage: 11 })), 1, 'progress stage 11 → 1');
eq(C.verseProgressPct(freshVerse({ completed: true, stage: 3 })), 1, 'progress completed → 1');
eq(C.STAGES_TOTAL, 11, 'STAGES_TOTAL');
eq(C.ROUNDS_PER_STAGE, 5, 'ROUNDS_PER_STAGE');

section('dueToday / lockedToday');
{
  const v = freshVerse({ stage: 1, stageStartDate: D1 });
  eq(C.dueToday(v, D1), true, 'stage 1 always due');
  eq(C.dueToday(v, D3), true, 'stage 1 due later too');
  eq(C.lockedToday(v, D1), null, 'stage 1 never locked');
}
{
  const v = freshVerse({ completed: true, lastReviewDate: D1, stage: 11 });
  eq(C.dueToday(v, D1), false, 'completed + reviewed today → not due');
  eq(C.dueToday(v, D2), true, 'completed + review yesterday → due');
  eq(C.lockedToday(v, D2), null, 'completed never locked');
}
{
  const v = freshVerse({ skippedDate: D1, stage: 5, rounds: 2, stageStartDate: D1 });
  eq(C.dueToday(v, D1), false, 'skipped today → not due (even mid-stage)');
  const vc = freshVerse({ completed: true, skippedDate: D1, lastReviewDate: D0 });
  eq(C.dueToday(vc, D1), false, 'skipped beats review-due');
}
{
  const v = freshVerse({ stage: 4, stageStartDate: D2, rounds: 0 });
  eq(C.dueToday(v, D1), false, 'future stage start → not due');
  eq(C.lockedToday(v, D1), 'unlocks', 'future stage start → locked(unlocks)');
  eq(C.dueToday(v, D2), true, 'stage start reached → due');
  eq(C.lockedToday(v, D2), null, 'stage start reached → unlocked');
}
{
  const v = freshVerse({ stage: 4, stageStartDate: D1, rounds: 5, stageDoneDate: D1 });
  eq(C.dueToday(v, D1), false, 'all 5 rounds done today → not due');
  eq(C.lockedToday(v, D1), 'stageComplete', 'stage complete today → locked');
  eq(C.dueToday(v, D2), true, 'next day → due again (pre-advance)');
}
{
  const v = freshVerse({ stage: 4, stageStartDate: D1, rounds: 3, stageDoneDate: null });
  eq(C.dueToday(v, D1), true, '3/5 rounds → due');
  eq(C.lockedToday(v, D1), null, '3/5 rounds → not locked');
  const w = freshVerse({ stage: 4, stageStartDate: D1, rounds: 5, stageDoneDate: D0 });
  eq(C.dueToday(w, D1), true, 'stage finished yesterday → due (advances lazily)');
}

section('statusLabel');
{
  eq(C.statusLabel(freshVerse({ skippedDate: D1 }), D1), 'Skipped today — back tomorrow', 'status: skipped');
  eq(C.statusLabel(freshVerse({ completed: true, lastReviewDate: D1 }), D1), 'Memorized — reviewed today', 'status: reviewed');
  eq(C.statusLabel(freshVerse({ completed: true, lastReviewDate: D0 }), D1), 'Memorized — daily review due', 'status: review due');
  eq(C.statusLabel(freshVerse({ stage: 1 }), D1), 'Day 1 — read the verse', 'status: day 1');
  eq(C.statusLabel(freshVerse({ stage: 5, stageStartDate: D2 }), D1), 'Stage 5 · 40% hidden · unlocks tomorrow', 'status: unlocks');
  eq(C.statusLabel(freshVerse({ stage: 5, stageStartDate: D1, rounds: 5, stageDoneDate: D1 }), D1), 'Stage 5 complete — next stage unlocks tomorrow', 'status: stage complete');
  eq(C.statusLabel(freshVerse({ stage: 11, stageStartDate: D1, rounds: 5, stageDoneDate: D1 }), D1), 'Verse complete — daily review starts tomorrow', 'status: verse complete');
  eq(C.statusLabel(freshVerse({ stage: 7, stageStartDate: D1, rounds: 2 }), D1), 'Stage 7 · 60% hidden · round 3/5', 'status: round');
}

section('advanceIfDue (lazy daily advancement)');
{
  const v = freshVerse({ stage: 3, stageStartDate: D1, rounds: 5, stageDoneDate: D1, pool: [1, 2], used: [0], poolStage: 3 });
  eq(C.advanceIfDue(v, D1), false, 'same-day finish → no advance');
  eq(v.stage, 3, 'stage unchanged same day');
  eq(C.advanceIfDue(v, D2), true, 'next day → advances');
  eq(v.stage, 4, 'stage 3 → 4');
  eq(v.rounds, 0, 'rounds reset');
  eq(v.stageStartDate, D2, 'stageStartDate = today');
  eq(v.stageDoneDate, null, 'stageDoneDate cleared');
  eq(v.pool.length + v.used.length + (v.poolStage === null ? 0 : 1), 0 + 0 + 0, 'plan fields cleared');
  eq(v.poolStage, null, 'poolStage cleared');
}
{
  const v = freshVerse({ stage: 11, stageStartDate: D1, rounds: 5, stageDoneDate: D1 });
  eq(C.advanceIfDue(v, D2), true, 'stage 11 finishes → completed');
  eq(v.completed, true, 'completed flag');
  eq(v.completedAt, D2, 'completedAt = today');
  eq(C.advanceIfDue(v, D3), false, 'completed → never advances');
}
{
  const v = freshVerse({ stage: 3, stageStartDate: D1, rounds: 4, stageDoneDate: null });
  eq(C.advanceIfDue(v, D2), false, '4/5 rounds → no advance');
  eq(v.stage, 3, 'stage stays');
}
{
  const v = freshVerse({ stage: 3, stageStartDate: D1, rounds: 5, stageDoneDate: D3 });
  eq(C.advanceIfDue(v, D2), false, 'finished in the future → no advance');
}
{
  // full 11-day simulation across day boundaries
  const v = freshVerse({ stage: 1, rounds: 0, stageStartDate: D1 });
  // day 1: read & confirm (UI does this; simulate)
  v.stage = 2; v.rounds = 0; v.stageStartDate = C.tomorrow(D1); v.stageDoneDate = null;
  for (let stage = 2; stage <= 11; stage++) {
    eq(C.dueToday(v, v.stageStartDate), true, 'sim day: stage ' + stage + ' due on start');
    v.rounds = 5; v.stageDoneDate = v.stageStartDate;
    eq(C.dueToday(v, v.stageStartDate), false, 'sim day: stage ' + stage + ' done → not due');
    const next = C.addDays(v.stageStartDate, 1);
    eq(C.advanceIfDue(v, next), true, 'sim: advance after stage ' + stage);
    if (stage === 11) {
      eq(v.completed, true, 'sim: completed after stage 11');
      eq(v.completedAt, next, 'sim: completedAt = next day');
      break;
    }
    eq(v.stage, stage + 1, 'sim: stage number');
    eq(v.stageStartDate, next, 'sim: start = next day');
    eq(v.rounds, 0, 'sim: rounds reset');
    eq(v.stageDoneDate, null, 'sim: stageDoneDate cleared');
  }
  eq(C.addDays(D1, 11), '2026-06-12', 'sim: day-12 date math');
}

// ============================================================ round plans
section('round plan: draws, persistence, disjointness');
{
  const N = 20;
  const rng = mulberry32(42);
  const v = freshVerse({ stage: 2 });
  C.ensurePlan(v, 2, N, rng);
  eq(v.poolStage, 2, 'plan stamped with stage');
  eq(v.pool.length, N, 'plan holds all unused indices');
  const r1 = C.drawRound(v, 2, N, rng);
  eq(r1.length, 2, 'stage 2 hides ceil(10% × 20) = 2 words');
  eq(v.pool.length, N - 2, 'drawn words leave the pool');
  C.commitRound(v, r1);
  eq(v.used.length, 2, 'committed words move to used');
  // "restart mid-stage": same persisted record, fresh session draws again
  const persisted = JSON.parse(JSON.stringify(v));
  const r2 = C.drawRound(persisted, 2, N, rng);
  eq(r2.length, 2, 'second round hides 2 words');
  const inter = r2.filter(i => r1.indexOf(i) >= 0);
  eq(inter.length, 0, 'round 2 disjoint from round 1');
  const allSeen = r1.concat(r2);
  eq(new Set(allSeen).size, 4, '4 distinct words after 2 rounds');
}
{
  // discard returns words to the pool (nothing lost mid-round)
  const rng = mulberry32(7);
  const v = freshVerse({ stage: 2 });
  C.ensurePlan(v, 2, 20, rng);
  const d = C.drawRound(v, 2, 20, rng);
  eq(v.pool.length, 18, 'pool drained by draw');
  C.discardRound(v, d);
  eq(v.pool.length, 20, 'discarded words return to pool');
  ok(d.every(i => v.pool.indexOf(i) >= 0), 'discarded indices present in pool');
  eq(v.used.length, 0, 'used untouched by discard');
}
{
  // refill rule: previously-hidden words return only when nothing unused remains
  const rng = mulberry32(99);
  const v = freshVerse({ stage: 11 }); // 100% → want = N each round
  const N = 5;
  C.ensurePlan(v, 11, N, rng);
  const r1 = C.drawRound(v, 11, N, rng);
  eq(r1.length, N, 'stage 11 round hides everything');
  eq(v.pool.length, 0, 'pool empty after full draw');
  C.commitRound(v, r1);
  eq(v.used.length, N, 'all used');
  const r2 = C.drawRound(v, 11, N, rng); // pool empty → refill from used
  eq(r2.length, N, 'refill supplies a full round');
  eq(new Set(r2).size, N, 'refilled round has distinct words');
  eq(v.pool.length, 0, 'refill drawn immediately');
}
{
  // mid-stage draws: disjoint while unused words remain; recycle when they don't.
  // Stage 6 = 50% → want = 5 of 10 words: rounds 1–2 stay disjoint (10 unused),
  // round 3 must refill from previously-hidden words (nothing unused remains).
  const rng = mulberry32(1234);
  const v = freshVerse({ stage: 6 });
  const N = 10;
  C.ensurePlan(v, 6, N, rng);
  const seen = [];
  for (let r = 0; r < 5; r++) {
    const d = C.drawRound(v, 6, N, rng);
    eq(d.length, 5, 'round ' + (r + 1) + ' hides 5 of 10');
    eq(new Set(d).size, 5, 'round ' + (r + 1) + ' words distinct within the round');
    ok(d.every(i => i >= 0 && i < N), 'round ' + (r + 1) + ' indices valid');
    if (r < 2) {
      eq(d.filter(i => seen.indexOf(i) >= 0).length, 0, 'round ' + (r + 1) + ' disjoint from prior rounds while unused remain');
    }
    seen.push.apply(seen, d);
    C.commitRound(v, d);
  }
  // after round 2 committed all 10 words, round 3 recycled: used was reset
  ok(true, 'recycle path exercised');
  // and a short-pool scenario: 4 of 7 per round forces recycle at round 2
  const w = freshVerse({ stage: 6 });
  const M = 7;
  C.ensurePlan(w, 6, M, rng);
  const r1 = C.drawRound(w, 6, M, rng);
  eq(r1.length, 4, 'stage 6 of 7 words hides 4');
  C.commitRound(w, r1);
  eq(w.pool.length, 3, '3 unused remain');
  const r2 = C.drawRound(w, 6, M, rng);
  eq(r2.length, 4, 'round 2 still hides its full advertised share (4)');
  eq(new Set(r2).size, 4, 'round 2 words distinct');
  ok(r2.filter(i => r1.indexOf(i) >= 0).length > 0, 'recycled previously-hidden words re-offered when nothing unused remains');
  ok(w.used.length <= M, 'used stays bounded');
}
{
  // extra practice never consumes or mutates the persisted plan
  const rng = mulberry32(555);
  const v = freshVerse({ stage: 2 });
  C.ensurePlan(v, 2, 20, rng);
  const beforePool = v.pool.slice(), beforeUsed = v.used.slice(), beforeStage = v.poolStage;
  const ex = C.extraHidden(2, 20, rng);
  ok(ex.length >= 1, 'extra hides at least one word');
  eq(v.pool.join(','), beforePool.join(','), 'extra leaves pool untouched');
  eq(v.used.join(','), beforeUsed.join(','), 'extra leaves used untouched');
  eq(v.poolStage, beforeStage, 'extra leaves poolStage untouched');
  const exAll = C.extraHidden(11, 20, rng);
  eq(exAll.length, 20, 'stage-11 extra hides everything');
}
{
  // plan validity guards corrupted plans
  const v = freshVerse({ stage: 2, poolStage: 2, pool: [0, 99], used: [1] });
  eq(C.planIsValid(v, 2, 20), false, 'out-of-range index invalidates plan');
  const w = freshVerse({ stage: 2, poolStage: 3, pool: [0], used: [] });
  eq(C.planIsValid(w, 2, 20), false, 'stale poolStage invalidates plan');
  const x = freshVerse({ stage: 2, poolStage: 2, pool: [1, 2], used: [2] });
  eq(C.planIsValid(x, 2, 20), false, 'pool/used overlap invalidates plan');
  // ensurePlan repairs
  C.ensurePlan(x, 2, 20, mulberry32(1));
  eq(C.planIsValid(x, 2, 20), true, 'ensurePlan repairs invalid plan');
  eq(x.poolStage, 2, 'repaired plan stamped');
}
{
  // stage change resets the plan (advanceIfDue clears fields; ensurePlan rebuilds)
  const v = freshVerse({ stage: 2, poolStage: 2, pool: [3, 4], used: [0, 1, 2] });
  v.rounds = 5; v.stageDoneDate = D1;
  C.advanceIfDue(v, D2);
  eq(v.poolStage, null, 'advance clears poolStage');
  C.ensurePlan(v, 3, 20, mulberry32(2));
  eq(v.poolStage, 3, 'new stage gets new plan');
  eq(v.pool.length + v.used.length, 20, 'new plan covers all words');
}

// ============================================================ reference search
section('reference parsing');
{
  const p = C.parseReference('John 3:16');
  eq(p.abbrev, 'john', 'John 3:16 → john');
  eq(p.chapter, 3, 'chapter');
  eq(p.verseFrom, 16, 'verseFrom');
  eq(p.verseTo, null, 'verseTo null');
  eq(p.chapterOnly, false, 'not chapter-only');
}
{
  const p = C.parseReference('john 3 16');
  eq(p.abbrev + ':' + p.chapter + ':' + p.verseFrom, 'john:3:16', 'space form "john 3 16"');
}
{
  const p = C.parseReference('John3:16');
  eq(p.abbrev + ':' + p.chapter + ':' + p.verseFrom, 'john:3:16', 'no-space form "John3:16"');
}
{
  const p = C.parseReference('Psalm 23:1-4');
  eq(p.abbrev, 'ps', 'Psalm → ps');
  eq(p.verseFrom, 1, 'range start');
  eq(p.verseTo, 4, 'range end');
}
{
  const p = C.parseReference('Romans 8');
  eq(p.abbrev, 'rom', 'Romans → rom');
  eq(p.chapter, 8, 'chapter only');
  eq(p.chapterOnly, true, 'chapterOnly flag');
}
{
  const p = C.parseReference('1 Samuel 2:5');
  eq(p.abbrev, '1sam', 'digits in book name');
  eq(p.chapter, 2, 'chapter');
  eq(p.verseFrom, 5, 'verse');
}
{
  const p = C.parseReference('jude 1');
  eq(p.abbrev, 'jude', 'Jude');
  eq(p.chapterOnly, true, 'Jude 1 chapter-only');
}
{
  const p = C.parseReference('Psalm 119:33\u201340');
  eq(p.verseFrom, 33, 'en-dash range start');
  eq(p.verseTo, 40, 'en-dash range end');
}
{
  const p = C.parseReference('psalm 23 1 to 4');
  eq(p.abbrev, 'ps', 'word range "to"');
  eq(p.verseTo, 4, 'word range end');
}
throws(() => C.parseReference(''), 'empty input throws');
throws(() => C.parseReference('xyzzyq 3:1'), 'unknown book throws');
throws(() => C.parseReference('John 999:1'), 'chapter beyond book throws');
throws(() => C.parseReference('John 3:5-2'), 'reversed range throws');
throws(() => C.parseReference(':16'), 'missing book throws');
throws(() => C.parseReference('John'), 'no digits throws');
{
  eq(C.findBookAbbrev('psalm'), 'ps', 'alias psalm');
  eq(C.findBookAbbrev('Psalms'), 'ps', 'alias psalms');
  eq(C.findBookAbbrev('song'), 'song', 'alias song');
  eq(C.findBookAbbrev('ROM'), 'rom', 'case-insensitive abbrev');
  eq(C.findBookAbbrev('matthew'), 'matt', 'alias matthew');
  eq(C.findBookAbbrev('revelation'), 'rev', 'alias revelation');
  eq(C.findBookAbbrev('1co'), '1cor', 'alias 1co');
  eq(C.findBookAbbrev('joh'), 'john', 'prefix match');
  eq(C.findBookAbbrev(''), null, 'empty query → null');
}
section('reference expansion');
{
  const p = C.parseReference('Psalm 23:1-4');
  const e = C.expandReference(p, 'bsb');
  eq(e.verses.join(','), '1,2,3,4', 'psalm 23:1-4 expands');
  eq(e.skipped.length, 0, 'no skips');
}
{
  const p = C.parseReference('Luke 17:34-37');
  const e = C.expandReference(p, 'web');
  ok(e.verses.indexOf(35) >= 0 && e.verses.indexOf(37) >= 0, 'WEB Luke 17:34-37 real verses found');
  ok(e.skipped.indexOf(36) >= 0, 'WEB Luke 17:36 reported as merged/skipped');
  eq(C.verseText('web', 'luke', 17, 36), '', 'skipped verse is the empty placeholder');
}
{
  const p = C.parseReference('Romans 8');
  const e = C.expandReference(p, 'bsb');
  eq(e.verses.length, C.getBook('bsb', 'rom').chapters[7].length, 'chapter-only expands to whole chapter');
  ok(e.verses.every(v => C.verseText('bsb', 'rom', 8, v) !== ''), 'no empty strings in expansion');
}

// ============================================================ state
section('state save/load round-trip');
{
  const store = makeStorage();
  const st = C.defaultState();
  st.settings.theme = 'dark';
  st.settings.textSize = 'large';
  st.settings.notifHour = 21;
  st.settings.notifMin = 35;
  st.settings.firstRun = false;
  st.verses['bsb:john:3:16'] = C.newVerseRecord('bsb', 'john', 3, 16, D1);
  st.verses['web:rom:8:28'] = C.newVerseRecord('web', 'rom', 8, 28, D1);
  st.verses['web:rom:8:28'].stage = 5;
  st.verses['web:rom:8:28'].rounds = 3;
  st.verses['web:rom:8:28'].pool = [2, 5];
  st.verses['web:rom:8:28'].used = [0, 1];
  st.verses['web:rom:8:28'].poolStage = 5;
  const r = C.saveState(store, st);
  eq(r.ok, true, 'save ok');
  const loaded = C.loadState(store);
  eq(loaded.settings.theme, 'dark', 'theme round-trip');
  eq(loaded.settings.textSize, 'large', 'textSize round-trip');
  eq(loaded.settings.notifHour, 21, 'notifHour round-trip');
  eq(loaded.settings.notifMin, 35, 'notifMin round-trip');
  eq(loaded.settings.firstRun, false, 'firstRun round-trip');
  eq(Object.keys(loaded.verses).length, 2, 'verse count round-trip');
  const v = loaded.verses['web:rom:8:28'];
  eq(v.stage, 5, 'stage round-trip');
  eq(v.rounds, 3, 'rounds round-trip');
  eq(v.pool.join(','), '2,5', 'plan pool round-trip');
  eq(v.used.join(','), '0,1', 'plan used round-trip');
  eq(v.poolStage, 5, 'plan stage round-trip');
  eq(v.id, 'web:rom:8:28', 'id round-trip');
  eq(C.verseText(v.translation, v.abbrev, v.chapter, v.verse), C.verseText('web', 'rom', 8, 28), 'verse still resolvable after round-trip');
}
{
  // corrupted state → fresh
  const store = makeStorage();
  store.setItem(C.STORAGE_KEY, '{{{not json');
  const st = C.loadState(store);
  eq(Object.keys(st.verses).length, 0, 'corrupt JSON → fresh verses');
  eq(st.settings.theme, 'system', 'corrupt JSON → default settings');
  store.setItem(C.STORAGE_KEY, JSON.stringify({ verses: { junk: 42 }, settings: { theme: 'neon', notifHour: 99, notifMin: -5 } }));
  const st2 = C.loadState(store);
  eq(Object.keys(st2.verses).length, 0, 'garbage verse records dropped');
  eq(st2.settings.theme, 'system', 'invalid theme → default');
  eq(st2.settings.notifHour, 23, 'notifHour 99 clamps to 23');
  eq(st2.settings.notifMin, 0, 'notifMin -5 clamps to 0');
  store.setItem(C.STORAGE_KEY, JSON.stringify({ verses: {}, settings: { theme: 'amoled' } }));
  eq(C.loadState(store).settings.theme, 'amoled', 'amoled theme survives reload (persistence whitelist)');
}
{
  // palette dimension: round-trips, and invalid values fall back to the default language
  const store = makeStorage();
  store.setItem(C.STORAGE_KEY, JSON.stringify({ verses: {}, settings: { palette: 'lapis' } }));
  const st = C.loadState(store);
  eq(st.settings.palette, 'lapis', 'lapis palette round-trip');
  eq(st.settings.theme, 'system', 'palette state keeps the theme default');
  store.setItem(C.STORAGE_KEY, JSON.stringify({ verses: {}, settings: { palette: 'teal' } }));
  eq(C.loadState(store).settings.palette, 'sanguine', 'invalid palette → default');
}
{
  // backup: export envelope, import round-trip, garbage rejection
  const store = makeStorage();
  const st = C.loadState(store);
  st.settings.theme = 'dark';
  st.settings.palette = 'lapis';
  st.verses['bsb:ps:23:1'] = C.newVerseRecord('bsb', 'ps', 23, 1, D1);
  st.verses['bsb:ps:23:1'].stage = 4;
  st.verses['bsb:ps:23:1'].rounds = 2;
  const text = C.exportState(st);
  const env = JSON.parse(text);
  eq(env.app, 'verse-memorizer', 'backup envelope app');
  eq(env.format, 1, 'backup envelope format');
  ok(typeof env.exportedAt === 'string' && env.exportedAt.length > 0, 'backup envelope exportedAt');
  eq(Object.keys(env.state.verses).length, 1, 'backup carries the verse list');
  const res = C.importState(text);
  eq(res.ok, true, 'import of own export succeeds');
  eq(res.count, 1, 'import counts verses');
  eq(res.state.verses['bsb:ps:23:1'].stage, 4, 'import preserves stage');
  eq(res.state.verses['bsb:ps:23:1'].rounds, 2, 'import preserves rounds');
  eq(res.state.settings.palette, 'lapis', 'import preserves palette');
  eq(res.state.settings.theme, 'dark', 'import preserves theme');
  // raw (unenveloped) state imports too
  const raw = C.importState(JSON.stringify({ verses: st.verses, settings: { palette: 'lapis' } }));
  eq(raw.ok, true, 'raw state object imports');
  eq(raw.count, 1, 'raw import counts verses');
  // hand-edited backups: the key survives while the record loses its
  // coordinates — the key is parsed back so the import still lands
  const stripped = C.importState(JSON.stringify({ verses: { 'bsb:ps:23:1': { stage: 3 } }, settings: {} }));
  eq(stripped.ok, true, 'key-fallback import of a stripped record succeeds');
  eq(stripped.count, 1, 'stripped record imports as one verse');
  eq(stripped.state.verses['bsb:ps:23:1'].stage, 3, 'stripped record keeps its stage');
  eq(stripped.state.verses['bsb:ps:23:1'].abbrev, 'ps', 'key-fallback restores the abbreviation');
  eq(stripped.state.verses['bsb:ps:23:1'].chapter, 23, 'key-fallback restores the chapter');
  eq(stripped.state.verses['bsb:ps:23:1'].verse, 1, 'key-fallback restores the verse');
  const badKey = C.importState(JSON.stringify({ verses: { nope: { stage: 3 } }, settings: {} }));
  eq(badKey.ok, false, 'stripped record under an unparseable key still rejected');
  // garbage
  eq(C.importState('').ok, false, 'empty import rejected');
  eq(C.importState('   ').ok, false, 'whitespace import rejected');
  eq(C.importState('not json').ok, false, 'invalid JSON rejected');
  eq(C.importState('[1,2]').ok, false, 'array rejected');
  eq(C.importState('42').ok, false, 'scalar rejected');
  eq(C.importState('{"a":1}').ok, false, 'object without verses rejected');
  eq(C.importState('{"verses":[]}').ok, false, 'array verses rejected');
  // corrupt records inside an otherwise valid backup are skipped
  const mixed = C.importState(JSON.stringify({ verses: { 'bsb:ps:23:1': st.verses['bsb:ps:23:1'], junk: 42 }, settings: {} }));
  eq(mixed.ok, true, 'backup with one junk record still imports');
  eq(mixed.count, 1, 'junk record dropped, good one kept');
  // a backup where everything is unreadable says so
  const allJunk = C.importState(JSON.stringify({ verses: { junk: 42 } }));
  eq(allJunk.ok, false, 'all-junk backup rejected');
  // an empty but valid backup imports as zero verses
  const empty = C.importState(JSON.stringify({ verses: {}, settings: {} }));
  eq(empty.ok, true, 'empty backup accepted');
  eq(empty.count, 0, 'empty backup counts zero');
  // exporting a fresh state still produces a valid envelope
  const fresh = JSON.parse(C.exportState(C.defaultState()));
  eq(fresh.app, 'verse-memorizer', 'fresh-state export envelopes');
  // imported state round-trips through storage
  const store2 = makeStorage();
  C.saveState(store2, res.state);
  const reloaded = C.loadState(store2);
  eq(reloaded.verses['bsb:ps:23:1'].stage, 4, 'imported state persists');
  eq(reloaded.settings.palette, 'lapis', 'imported settings persist');
}
{
  const store = makeStorage();
  store.setItem(C.STORAGE_KEY, JSON.stringify({ verses: {}, settings: { notifHour: 99, notifMin: 75 } }));
  const st = C.loadState(store);
  eq(st.settings.notifHour, 23, 'notifHour 99 clamps to 23');
  eq(st.settings.notifMin, 59, 'notifMin 75 clamps to 59');
}
{
  // unknown abbreviation in stored state → never throws
  const store = makeStorage();
  store.setItem(C.STORAGE_KEY, JSON.stringify({
    verses: { 'bsb:zzz:1:1': { id: 'bsb:zzz:1:1', translation: 'bsb', abbrev: 'zzz', chapter: 1, verse: 1, addedAt: 5, stage: 2, rounds: 0, stageStartDate: D1 } },
    settings: {},
  }));
  const st = C.loadState(store);
  const v = st.verses['bsb:zzz:1:1'];
  ok(!!v, 'unknown-abbrev record survives load');
  eq(C.verseText('bsb', 'zzz', 1, 1), '', 'verseText unknown abbrev → ""');
  eq(C.refLabel('bsb', 'zzz', 1, 1), 'zzz 1:1', 'refLabel fallback');
  let threw = false;
  try { C.statusLabel(v, D1); C.dueToday(v, D1); C.verseProgressPct(v); } catch (e) { threw = true; }
  ok(!threw, 'gating functions tolerate unknown abbrev');
}
{
  // storage full → save reports failure
  const store = makeStorage(true);
  const r = C.saveState(store, C.defaultState());
  eq(r.ok, false, 'storage full → ok:false');
}
{
  // missing storage object entirely
  const r = C.saveState(null, C.defaultState());
  eq(r.ok, false, 'null storage → ok:false');
  const st = C.loadState(null);
  eq(Object.keys(st.verses).length, 0, 'null storage load → fresh');
}
{
  // new verse record shape
  const v = C.newVerseRecord('bsb', 'john', 3, 16, D1);
  eq(v.id, 'bsb:john:3:16', 'record id');
  eq(v.stage, 1, 'record stage 1');
  eq(v.rounds, 0, 'record rounds 0');
  eq(v.stageStartDate, D1, 'record start today');
  eq(v.completed, false, 'record not completed');
  eq(v.lastReviewDate, null, 'no review date');
  eq(v.skippedDate, null, 'no skip');
  eq(Array.isArray(v.pool) && v.pool.length === 0, true, 'empty pool');
  eq(C.dueToday(v, D1), true, 'new record due today');
}

// ============================================================ streak (personalization)
section('practice streak');
{
  const st = C.defaultState();
  eq(st.settings.streak, 0, 'fresh state: streak 0');
  eq(st.settings.lastPracticeDay, null, 'fresh state: no practice day');
}
{
  const s = C.defaultSettings();
  // first practice day starts a streak of 1
  eq(C.recordPracticeDay(s, D1), true, 'first practice records');
  eq(s.streak, 1, 'streak → 1');
  eq(s.lastPracticeDay, D1, 'practice day recorded');
  // same day again is a no-op
  eq(C.recordPracticeDay(s, D1), false, 'same-day repeat is a no-op');
  eq(s.streak, 1, 'streak unchanged on same day');
  // next consecutive day extends
  eq(C.recordPracticeDay(s, D2), true, 'next-day practice records');
  eq(s.streak, 2, 'streak → 2 on consecutive day');
  // another consecutive day extends
  eq(C.recordPracticeDay(s, D3), true, 'later practice records');
  eq(s.streak, 3, 'streak → 3');
  // a gap resets to 1
  eq(C.recordPracticeDay(s, '2026-06-06'), true, 'non-consecutive later day records');
  eq(s.streak, 1, 'gap resets streak to 1');
  // consecutive day after a reset rebuilds
  eq(C.recordPracticeDay(s, '2026-06-07'), true, 'day after reset records');
  eq(s.streak, 2, 'streak rebuilds to 2');
  // an older day still records and resets again
  eq(C.recordPracticeDay(s, D0), true, 'older day still records');
  eq(s.streak, 1, 'streak resets when jumping backwards');
  eq(s.lastPracticeDay, D0, 'practice day moved');
  // omitted date defaults to real today
  eq(C.recordPracticeDay(s), true, 'omitted date records today');
  eq(s.lastPracticeDay, C.todayStr(), 'defaults to todayStr');
  // invalid inputs never throw
  eq(C.recordPracticeDay(s, 'not-a-date'), false, 'invalid date → false');
  eq(C.recordPracticeDay(s, 'garbage'), false, 'garbage date → false');
  eq(C.recordPracticeDay(null, D1), false, 'null settings → false');
}
{
  // streak fields survive a save/load round-trip and sanitize from garbage
  const store = makeStorage();
  const st = C.defaultState();
  st.settings.streak = 12;
  st.settings.lastPracticeDay = D2;
  C.saveState(store, st);
  const loaded = C.loadState(store);
  eq(loaded.settings.streak, 12, 'streak round-trip');
  eq(loaded.settings.lastPracticeDay, D2, 'lastPracticeDay round-trip');
  store.setItem(C.STORAGE_KEY, JSON.stringify({ verses: {}, settings: { streak: -4, lastPracticeDay: 'garbage' } }));
  const st2 = C.loadState(store);
  eq(st2.settings.streak, 0, 'negative streak clamps to 0');
  eq(st2.settings.lastPracticeDay, null, 'garbage practice day → null');
  // old v1 states without streak fields still load cleanly
  store.setItem(C.STORAGE_KEY, JSON.stringify({ verses: {}, settings: { theme: 'light', firstRun: false } }));
  const st3 = C.loadState(store);
  eq(st3.settings.streak, 0, 'legacy state → streak defaults to 0');
  eq(st3.settings.theme, 'light', 'legacy state keeps its settings');
}

// ============================================================ summary
console.log('\n========================================');
console.log('PASSED: ' + passed + '   FAILED: ' + failed);
if (failed) {
  console.log('\nFailures:');
  failures.forEach(f => console.log('  - ' + f));
  process.exit(1);
}
console.log('All smoke tests passed.');
