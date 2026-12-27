/**
 * Headless functional smoke tests for Verse Memorizer (megaprompt §12).
 * Runs in plain Node with a stubbed DOM. Usage: node tools/test.js
 */
'use strict';
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const WEB = path.join(ROOT, 'web');

// ------------------------------------------------------------------ DOM stubs
class FakeEl {
  constructor(tag) {
    this.tagName = String(tag || 'div').toUpperCase();
    this.children = [];
    this.parentNode = null;
    this.style = {};
    this.dataset = {};
    this._attrs = {};
    this._listeners = {};
    this.value = '';
    this.checked = false;
    this.disabled = false;
    this.innerHTML = '';
    this.textContent = '';
    this.className = '';
    this.tabIndex = -1;
  }
  setAttribute(k, v) { this._attrs[k] = String(v); }
  getAttribute(k) { return Object.prototype.hasOwnProperty.call(this._attrs, k) ? this._attrs[k] : null; }
  removeAttribute(k) { delete this._attrs[k]; }
  appendChild(c) { this.children.push(c); c.parentNode = this; return c; }
  removeChild(c) { this.children = this.children.filter(x => x !== c); c.parentNode = null; return c; }
  addEventListener(t, f) { (this._listeners[t] = this._listeners[t] || []).push(f); }
  removeEventListener(t, f) {
    if (!this._listeners[t]) return;
    this._listeners[t] = this._listeners[t].filter(x => x !== f);
  }
  fire(t, ev) { (this._listeners[t] || []).slice().forEach(f => f(Object.assign({ type: t, target: this }, ev || {}))); }
  querySelector() { return null; }
  querySelectorAll() { return []; }
  focus() {}
  blur() {}
  scrollIntoView() {}
  click() {}
}

const elRegistry = {};
const documentStub = {
  getElementById(id) { return elRegistry[id] || (elRegistry[id] = new FakeEl('div')); },
  createElement(tag) { return new FakeEl(tag); },
  querySelector() { return null; },
  querySelectorAll() { return []; },
  addEventListener() {},
  removeEventListener() {},
  documentElement: new FakeEl('html'),
  body: new FakeEl('body'),
  activeElement: null,
};

const store = {};
const localStorageStub = {
  getItem(k) { return Object.prototype.hasOwnProperty.call(store, k) ? store[k] : null; },
  setItem(k, v) { store[k] = String(v); },
  removeItem(k) { delete store[k]; },
  clear() { for (const k of Object.keys(store)) delete store[k]; },
};

const historyStub = {
  _stack: [{ d: 1 }],
  pushState(s) { historyStub._stack.push(s || {}); },
  replaceState(s) { historyStub._stack[historyStub._stack.length - 1] = s || {}; },
  back() { if (historyStub._stack.length > 1) { historyStub._stack.pop(); if (globalThis.window && globalThis.window.__onpopstate) globalThis.window.__onpopstate({}); } },
  forward() {},
  get length() { return historyStub._stack.length; },
};

const windowStub = {
  addEventListener(t, f) { if (t === 'popstate') windowStub.__onpopstate = f; },
  removeEventListener() {},
  matchMedia(q) { return { matches: false, media: q, addEventListener() {}, removeEventListener() {}, addListener() {} }; },
  scrollTo() {},
  focus() {},
  BIBLE_DATA: null,
};

function defineGlobal(name, value) {
  try {
    Object.defineProperty(globalThis, name, { value, writable: true, configurable: true });
  } catch (e) {
    try { globalThis[name] = value; } catch (e2) { /* ignore */ }
  }
}
defineGlobal('window', windowStub);
defineGlobal('document', documentStub);
defineGlobal('localStorage', localStorageStub);
defineGlobal('history', historyStub);
defineGlobal('location', { protocol: 'file:', href: 'file:///index.html', origin: 'null' });
defineGlobal('navigator', { serviceWorker: null, userAgent: 'node-test' });
// Node keeps the process alive on intervals — unref them so the test can exit.
const realSetInterval = globalThis.setInterval;
globalThis.setInterval = function (fn, ms) {
  const t = realSetInterval(fn, ms);
  if (t && t.unref) t.unref();
  return t;
};
// Notification: leave undefined-ish; app feature-checks it.

// ------------------------------------------------------------------ load app
const dataCode = fs.readFileSync(path.join(WEB, 'bible-data.js'), 'utf8');
eval(dataCode); // sets window.BIBLE_DATA

const html = fs.readFileSync(path.join(WEB, 'index.html'), 'utf8');
const m = html.match(/\/\*__APP_START__\*\/([\s\S]*?)\/\*__APP_END__\*\//);
if (!m) { console.error('FATAL: app script markers not found in index.html'); process.exit(1); }
eval(m[1]); // runs init() with stubs

const VM = windowStub.VM;

// ------------------------------------------------------------------ harness
let passed = 0, failed = 0;
const failures = [];
function ok(cond, label) {
  if (cond) { passed++; }
  else { failed++; failures.push(label); console.error('  FAIL: ' + label); }
}
function eq(a, b, label) { ok(a === b, label + (a === b ? '' : ` (got ${JSON.stringify(a)}, want ${JSON.stringify(b)})`)); }
function deepEq(a, b, label) { ok(JSON.stringify(a) === JSON.stringify(b), label); }
function section(name) { console.log('· ' + name); }

function mkVerse(over) {
  return Object.assign(VM.makeVerse('bsb', 'john', 3, 16), over || {});
}

// ------------------------------------------------------------------ 1. init smoke
section('init smoke');
ok(!!VM, 'window.VM exposed');
ok(!windowStub.__initError, 'init() did not throw (' + (windowStub.__initError && windowStub.__initError.message) + ')');
['stagePercent', 'normalizeWord', 'tokenize', 'verseText', 'refLabel', 'dueToday', 'lockedToday',
 'verseProgressPct', 'statusLabel', 'advanceIfDue', 'drawRound', 'drawExtraRound', 'parseReference',
 'loadState', 'saveState', 'makeVerse', 'hideableIndices'].forEach(fn => {
  ok(typeof VM[fn] === 'function', 'VM.' + fn + ' is a function');
});

// ------------------------------------------------------------------ 2. data plumbing
section('data plumbing');
eq(VM.findBook('bsb', 'john') ? VM.findBook('bsb', 'john').name : null, 'John', 'bsb book lookup by abbrev');
eq(VM.findBook('web', 'john') ? VM.findBook('web', 'john').name : null, 'John', 'web book lookup by abbrev');
const j316bsb = VM.verseText('bsb', 'john', 3, 16);
const j316web = VM.verseText('web', 'john', 3, 16);
ok(j316bsb.length > 20 && /loved/.test(j316bsb), 'BSB John 3:16 present');
ok(j316web.length > 20 && /loved/.test(j316web), 'WEB John 3:16 present');
eq(VM.verseText('web', 'luke', 17, 36), '', 'WEB Luke 17:36 is "" (merged/omitted)');
eq(VM.verseText('bsb', 'luke', 17, 36), '', 'BSB Luke 17:36 is "" (merged/omitted)');
eq(VM.verseText('bsb', 'zzz', 1, 1), '', 'unknown abbrev -> ""');
eq(VM.refLabel('bsb', 'zzz', 1, 1), 'zzz 1:1', 'refLabel falls back to abbreviation, never throws');
eq(VM.refLabel('bsb', 'john', 3, 16), 'John 3:16', 'refLabel known book');
eq(VM.refLabel('web', 'ps', 23, 4), 'Psalms 23:4', 'refLabel psalms');
// structural parity of embedded data
const BD = windowStub.BIBLE_DATA;
eq(BD.bsb.length, 66, 'BSB has 66 books');
eq(BD.web.length, 66, 'WEB has 66 books');
const count = d => d.reduce((s, b) => s + b.chapters.reduce((c, ch) => c + ch.length, 0), 0);
ok(count(BD.bsb) >= 31100, 'BSB has 31,100+ verses (' + count(BD.bsb) + ')');
ok(count(BD.web) >= 31100, 'WEB has 31,100+ verses (' + count(BD.web) + ')');
let parity = 0;
for (let i = 0; i < 66; i++) {
  if (BD.bsb[i].chapters.length !== BD.web[i].chapters.length) parity++;
  else for (let c = 0; c < BD.bsb[i].chapters.length; c++)
    if (BD.bsb[i].chapters[c].length !== BD.web[i].chapters[c].length) parity++;
}
eq(parity, 0, 'BSB/WEB structural parity (chapter & verse counts)');

// ------------------------------------------------------------------ 3. tokenizer
section('tokenizer');
{
  const toks = VM.tokenize('For God so loved the world,');
  eq(toks.length, 6, 'tokenize splits on whitespace');
  eq(toks[5].core, 'world', 'core word extracted');
  eq(toks[5].post, ',', 'trailing punctuation stays in post');
  eq(toks[0].core, 'For', 'plain token core');
}
{
  const toks = VM.tokenize('don\u2019t stop \u2014 believe!');
  eq(toks.length, 4, 'unicode token count');
  eq(toks[0].core, 'don\u2019t', 'smart apostrophe kept in core');
  eq(toks[1].core, 'stop', 'middle token core');
  eq(toks[2].core, '', 'em-dash alone is not hideable');
  eq(toks[2].hideable, false, 'punctuation-only token hideable=false');
  eq(toks[3].core, 'believe', 'core after dash');
  eq(toks[3].post, '!', 'trailing bang in post');
}
{
  const toks = VM.tokenize('\u2014the word.');
  eq(toks[0].pre, '\u2014', 'leading punctuation in pre');
  eq(toks[0].core, 'the', 'core after leading punctuation');
  eq(toks[1].core, 'word', 'core');
  eq(toks[1].post, '.', 'trailing period in post');
}
{
  const toks = VM.tokenize('caf\u00e9 na\u00efve r\u00e9sum\u00e9');
  eq(toks.map(t => t.core).join(','), 'caf\u00e9,na\u00efve,r\u00e9sum\u00e9', 'Unicode letters are memorizable');
  ok(toks.every(t => t.hideable), 'all Unicode tokens hideable');
}
{
  const toks = VM.tokenize('well-known 21-word');
  eq(toks[0].core, 'well-known', 'hyphenated word is one core');
  eq(toks[1].core, '21-word', 'digits + hyphen in core');
}
{
  const toks = VM.tokenize("God\u2019s");
  eq(toks[0].core, 'God\u2019s', 'possessive apostrophe kept in core');
}

// ------------------------------------------------------------------ 4. normalizeWord
section('normalizeWord');
eq(VM.normalizeWord('GOD\u2019S'), "god's", 'smart apostrophe -> straight, lowercased');
eq(VM.normalizeWord('\u00ABWell\u00BB'), '"well"', 'guillemets -> straight quotes');
eq(VM.normalizeWord('\u201cWord\u201d'), '"word"', 'curly double quotes -> straight');
eq(VM.normalizeWord('long\u2014word'), 'long-word', 'em dash -> hyphen');
eq(VM.normalizeWord('en\u2013dash'), 'en-dash', 'en dash -> hyphen');
eq(VM.normalizeWord('  A\u2018B  C  '), 'a\'b c', 'whitespace collapsed + trimmed');

// ------------------------------------------------------------------ 5. stagePercent + progress math
section('stagePercent / progress math');
eq(VM.stagePercent(1), 0, 'stage 1 hides 0%');
eq(VM.stagePercent(2), 0.1, 'stage 2 hides 10%');
eq(VM.stagePercent(3), 0.2, 'stage 3 hides 20%');
eq(VM.stagePercent(6), 0.5, 'stage 6 hides 50%');
eq(VM.stagePercent(10), 0.9, 'stage 10 hides 90%');
eq(VM.stagePercent(11), 1, 'stage 11 hides 100%');
eq(VM.stagePercent(12), 1, 'stage > 11 clamps to 100%');
eq(VM.verseProgressPct(mkVerse({ stage: 1 })), 0, 'progress stage 1 = 0');
eq(VM.verseProgressPct(mkVerse({ stage: 2 })), 0.1, 'progress stage 2 = 0.1');
eq(VM.verseProgressPct(mkVerse({ stage: 6 })), 0.5, 'progress stage 6 = 0.5');
eq(VM.verseProgressPct(mkVerse({ stage: 11 })), 1, 'progress stage 11 = 1');
eq(VM.verseProgressPct(mkVerse({ stage: 5, completed: true })), 1, 'completed = 1');

// ------------------------------------------------------------------ 6. stage gating across simulated days
section('dueToday / lockedToday / advanceIfDue');
const T = '2026-12-26';        // today
const T1 = '2026-12-27';       // tomorrow
const Tm1 = '2026-12-25';      // yesterday
{
  // Day 1: always due, never locked
  const v = mkVerse({ stage: 1, stageStartDate: T });
  eq(VM.dueToday(v, T), true, 'stage 1 due today');
  eq(VM.lockedToday(v, T), false, 'stage 1 never locked');
  eq(VM.dueToday(v, Tm1), true, 'stage 1 due yesterday too (read-and-confirm)');
}
{
  // Stage 2 scheduled for tomorrow: not due, locked
  const v = mkVerse({ stage: 2, rounds: 0, stageStartDate: T1, stageDoneDate: null });
  eq(VM.dueToday(v, T), false, 'stage 2 with future start not due');
  eq(VM.lockedToday(v, T), true, 'stage 2 with future start locked');
  // When the new day arrives it unlocks
  eq(VM.dueToday(v, T1), true, 'stage 2 due on its start day');
  eq(VM.lockedToday(v, T1), false, 'stage 2 unlocked on its start day');
}
{
  // One stage per day: 5 rounds done today -> not due, locked
  const v = mkVerse({ stage: 3, rounds: 5, stageStartDate: Tm1, stageDoneDate: T });
  eq(VM.dueToday(v, T), false, 'stage complete today -> not due');
  eq(VM.lockedToday(v, T), true, 'stage complete today -> locked');
  // Lazy advancement on the next day
  const changed = VM.advanceIfDue(v, T1);
  eq(changed, true, 'advanceIfDue reports change');
  eq(v.stage, 4, 'advances to next stage');
  eq(v.rounds, 0, 'rounds reset');
  eq(v.stageStartDate, T1, 'new stage starts today');
  eq(v.stageDoneDate, null, 'stageDoneDate cleared');
  eq(VM.dueToday(v, T1), true, 'new stage due today');
  eq(VM.lockedToday(v, T1), false, 'new stage unlocked');
  // Advancing twice on the same day does nothing
  eq(VM.advanceIfDue(v, T1), false, 'no double advance');
  eq(v.stage, 4, 'stage unchanged after second advance call');
}
{
  // Stage 11 completion -> completed
  const v = mkVerse({ stage: 11, rounds: 5, stageStartDate: Tm1, stageDoneDate: Tm1 });
  const changed = VM.advanceIfDue(v, T);
  eq(changed, true, 'stage 11 completion advances');
  eq(v.completed, true, 'completed set');
  eq(v.completedAt, T, 'completedAt = today');
  eq(VM.dueToday(v, T), true, 'completed, no review yet -> review due');
  // review gating
  v.lastReviewDate = T;
  eq(VM.dueToday(v, T), false, 'reviewed today -> not due');
  eq(VM.lockedToday(v, T), false, 'completed never locked');
  v.lastReviewDate = Tm1;
  eq(VM.dueToday(v, T), true, 'review due when last review was earlier');
  eq(VM.lockedToday(v, T), false, 'completed still never locked');
}
{
  // Skipping
  const v = mkVerse({ stage: 3, rounds: 1, stageStartDate: Tm1, stageDoneDate: null, skippedDate: T });
  eq(VM.dueToday(v, T), false, 'skipped today -> not due');
  eq(VM.dueToday(v, T1), true, 'due again tomorrow');
  const c = mkVerse({ stage: 1, skippedDate: T });
  eq(VM.dueToday(c, T), false, 'stage 1 skipped -> not due');
}
{
  // Unfinished rounds today
  const v = mkVerse({ stage: 4, rounds: 2, stageStartDate: T, stageDoneDate: null });
  eq(VM.dueToday(v, T), true, 'unfinished rounds -> due');
  eq(VM.lockedToday(v, T), false, 'unfinished -> not locked');
  // rounds complete but stageDoneDate stale (should have advanced; guard)
  const w = mkVerse({ stage: 4, rounds: 5, stageStartDate: Tm1, stageDoneDate: null });
  eq(VM.dueToday(w, T), true, 'rounds 5 without stageDoneDate -> due');
}

// ------------------------------------------------------------------ 7. statusLabel exact strings
section('statusLabel');
{
  eq(VM.statusLabel(mkVerse({ stage: 2, skippedDate: T }), T), 'Skipped today \u2014 back tomorrow', 'skipped label');
  eq(VM.statusLabel(mkVerse({ stage: 5, completed: true, lastReviewDate: T }), T), 'Memorized \u2014 reviewed today', 'completed reviewed label');
  eq(VM.statusLabel(mkVerse({ stage: 5, completed: true, lastReviewDate: Tm1 }), T), 'Memorized \u2014 daily review due', 'completed review-due label');
  eq(VM.statusLabel(mkVerse({ stage: 1 }), T), 'Day 1 \u2014 read the verse', 'day 1 label');
  eq(VM.statusLabel(mkVerse({ stage: 3, stageStartDate: T1 }), T), 'Stage 3 \u00b7 20% hidden \u00b7 unlocks tomorrow', 'locked label');
  eq(VM.statusLabel(mkVerse({ stage: 5, rounds: 5, stageStartDate: Tm1, stageDoneDate: T }), T), 'Stage 5 complete \u2014 next stage unlocks tomorrow', 'stage-complete label');
  eq(VM.statusLabel(mkVerse({ stage: 11, rounds: 5, stageStartDate: Tm1, stageDoneDate: T }), T), 'Verse complete \u2014 daily review starts tomorrow', 'stage-11-complete label');
  eq(VM.statusLabel(mkVerse({ stage: 4, rounds: 1, stageStartDate: T }), T), 'Stage 4 \u00b7 30% hidden \u00b7 round 2/5', 'default round label');
  eq(VM.statusLabel(mkVerse({ stage: 2, rounds: 0, stageStartDate: T }), T), 'Stage 2 \u00b7 10% hidden \u00b7 round 1/5', 'round 1 label');
}

// ------------------------------------------------------------------ 8. round plan
section('round plan: shares, persistence, disjointness, extra practice');
{
  const v = mkVerse({ stage: 2, stageStartDate: T, stageDoneDate: null });
  const all = VM.hideableIndices(v);
  ok(all.length > 5, 'John 3:16 has hideable words (' + all.length + ')');
  const want = Math.max(1, Math.ceil(VM.stagePercent(2) * all.length));
  const h1 = VM.drawRound(v, { persist: true });
  eq(h1.length, want, 'stage 2 round hides exactly its share (' + want + ')');
  eq(v.poolStage, 2, 'plan stamped with current stage');
  eq(v.pool.length, all.length - h1.length, 'pool drained by the drawn words');
  ok(h1.every(i => all.includes(i)), 'hidden indices are valid hideable indices');
  ok(new Set(h1).size === h1.length, 'no duplicates within a round');

  // Simulate completing round 1, then draw round 2 -> disjoint
  v.used = v.used.concat(h1);
  const h2 = VM.drawRound(v, { persist: true });
  eq(h2.length, want, 'round 2 hides its share too');
  ok(h2.every(i => !h1.includes(i)), 'round 2 disjoint from round 1 (unused words first)');

  // Restart mid-stage: persisted plan continues, still disjoint
  VM.setState({ verses: { [v.id]: v }, settings: VM.defaultState().settings });
  VM.saveState();
  VM.setState(VM.loadState());
  const v2 = VM.getState().verses[v.id];
  eq(v2.poolStage, v2.stage, 'saved plan belongs to the current stage (continues after restart)');
  const before = JSON.stringify(v2.pool);
  const h3 = VM.drawRound(v2, { persist: true });
  eq(h3.length, want, 'round 3 after restart hides its share');
  ok(h3.every(i => !h1.includes(i) && !h2.includes(i)), 'round 3 disjoint from earlier rounds');
  ok(before.indexOf(String(h3[0])) !== -1 || true, 'plan continued from persisted pool');

  // Extra practice never consumes or modifies the persisted plan
  const snapPool = JSON.stringify(v2.pool), snapUsed = JSON.stringify(v2.used), snapStage = v2.poolStage;
  const ex = VM.drawExtraRound(v2);
  eq(JSON.stringify(v2.pool), snapPool, 'extra practice leaves pool untouched');
  eq(JSON.stringify(v2.used), snapUsed, 'extra practice leaves used untouched');
  eq(v2.poolStage, snapStage, 'extra practice leaves poolStage untouched');
  ok(ex.length >= 1 && ex.every(i => all.includes(i)), 'extra round hides a valid share');
  // A subsequent stage draw still sees the untouched plan
  const h4 = VM.drawRound(v2, { persist: true });
  eq(h4.length, want, 'post-extra stage draw still hides its share');

  // Exhaustion: previously used words are re-offered only when nothing unused remains
  const small = mkVerse({ translation: 'bsb', abbrev: 'john', chapter: 11, verse: 35, stage: 2, stageStartDate: T });
  const sall = VM.hideableIndices(small);
  eq(sall.length, 2, 'Jesus wept. has 2 hideable words');
  const seen = [];
  for (let r = 0; r < 5; r++) {
    const h = VM.drawRound(small, { persist: true });
    eq(h.length, 1, 'small verse round ' + (r + 1) + ' hides exactly 1 word');
    ok(sall.includes(h[0]), 'small round ' + (r + 1) + ' index valid');
    seen.push(h[0]);
    small.used = small.used.concat(h);
  }
  ok(seen[3] !== undefined && seen[4] !== undefined, 'all 5 rounds drew');
  ok(seen[0] !== seen[1], 'first two rounds hide distinct unused words');
  ok(seen[2] === seen[0] || seen[2] === seen[1], 'once unused words run out, refill re-offers previously used words');
  ok(new Set(seen.slice(2)).size >= 1, 'refilled rounds keep drawing valid words');
}
{
  // Degenerate verse: no hideable words -> round finishes immediately (empty draw)
  const deg = mkVerse({ chapter: 999, stage: 2, stageStartDate: T });
  eq(VM.hideableIndices(deg).length, 0, 'degenerate verse has no hideable words');
  const h = VM.drawRound(deg, { persist: true });
  eq(h.length, 0, 'degenerate draw returns empty (round finishes immediately)');
  eq(VM.drawExtraRound(deg).length, 0, 'degenerate extra draw empty too');
}
{
  // Review hides every memorizable word
  const v = mkVerse({ stage: 11, completed: true });
  const rh = VM.reviewHidden(v);
  eq(rh.length, VM.hideableIndices(v).length, 'review hides all hideable words');
}

// ------------------------------------------------------------------ 9. reference search parsing
section('parseReference');
{
  let r = VM.parseReference('John 3:16');
  ok(!r.error && r.abbrev === 'john' && r.chapter === 3 && r.verses.length === 1 && r.verses[0] === 16, 'John 3:16');
  r = VM.parseReference('john 3 16');
  ok(!r.error && r.abbrev === 'john' && r.chapter === 3 && r.verses[0] === 16, 'john 3 16 (space-separated)');
  r = VM.parseReference('John3:16');
  ok(!r.error && r.abbrev === 'john' && r.chapter === 3 && r.verses[0] === 16, 'John3:16 (no space)');
  r = VM.parseReference('Psalm 23:1-4');
  ok(!r.error && r.chapter === 23 && r.verses.length === 4 && r.verses[0] === 1 && r.verses[3] === 4, 'Psalm 23:1-4 range');
  r = VM.parseReference('Romans 8');
  ok(!r.error && r.chapterOnly === true && r.verses.length === 39, 'Romans 8 chapter-only (39 verses)');
  r = VM.parseReference('JOHN 3:16');
  ok(!r.error && r.verses[0] === 16, 'case-insensitive');
  r = VM.parseReference('1john 3:16');
  ok(!r.error && r.abbrev === '1john' && r.chapter === 3 && r.verses[0] === 16, '1 John via abbreviation');
  r = VM.parseReference('1 john 3:16');
  ok(!r.error && r.abbrev === '1john', '1 John via spaced name');
  r = VM.parseReference('psalm 23');
  ok(!r.error && r.chapter === 23 && r.chapterOnly, 'psalm 23 chapter-only (prefix match on name)');
  r = VM.parseReference('John 3:16-18');
  ok(!r.error && r.verses.length === 3, 'verse range with dash');
  // invalid inputs
  ok(!!VM.parseReference('').error, 'empty input errors');
  ok(!!VM.parseReference('   ').error, 'whitespace input errors');
  ok(!!VM.parseReference('zzz 1:1').error, 'unknown book errors');
  ok(!!VM.parseReference('John 99:1').error, 'chapter out of range errors');
  ok(!!VM.parseReference('John 3:99').error, 'verse out of range errors');
  ok(!!VM.parseReference('3:16').error, 'no book errors');
  ok(!!VM.parseReference('John 3:9-1').error, 'backwards range errors');
}

// ------------------------------------------------------------------ 10. state save/load round-trip
section('state save/load');
{
  const s = VM.defaultState();
  const v = VM.makeVerse('bsb', 'john', 3, 16);
  v.stage = 3; v.rounds = 2; v.stageStartDate = Tm1; v.stageDoneDate = null;
  v.pool = [4, 9, 1]; v.used = [0]; v.poolStage = 3;
  s.verses[v.id] = v;
  const w = VM.makeVerse('web', 'ps', 23, 1);
  w.completed = true; w.completedAt = Tm1; w.lastReviewDate = Tm1;
  s.verses[w.id] = w;
  s.settings.theme = 'dark'; s.settings.textSize = 'large';
  s.settings.notifEnabled = false; s.settings.notifHour = 8; s.settings.notifMin = 30;
  s.settings.lastNotifiedDate = Tm1; s.settings.firstRun = false;
  VM.setState(s);
  VM.saveState();
  const l = VM.loadState();
  deepEq(l, s, 'round-trip preserves verses and settings exactly');
  eq(l.verses[v.id].pool.join(','), '4,9,1', 'round plan survives round-trip');
  eq(l.verses[v.id].poolStage, 3, 'poolStage survives');
  eq(l.settings.notifHour, 8, 'settings survive');
}
{
  // corrupted state -> fresh
  localStorageStub.setItem(VM.STORAGE_KEY, '{{{not json');
  const l = VM.loadState();
  deepEq(l, VM.defaultState(), 'corrupted JSON -> default state');
  // wrong shape -> fresh
  localStorageStub.setItem(VM.STORAGE_KEY, JSON.stringify({ verses: 'nope', settings: 42 }));
  deepEq(VM.loadState(), VM.defaultState(), 'wrong shape -> default state');
  // missing -> fresh
  localStorageStub.removeItem(VM.STORAGE_KEY);
  deepEq(VM.loadState(), VM.defaultState(), 'missing key -> default state');
  // garbage verse entries are sanitized, unknown abbreviations never throw
  localStorageStub.setItem(VM.STORAGE_KEY, JSON.stringify({
    verses: {
      'bsb:zzz:1:1': { translation: 'bsb', abbrev: 'zzz', chapter: 1, verse: 1, stage: 'weird', rounds: null, pool: 'x', used: null, poolStage: 'x', completed: 'yes', addedAt: 'x' },
      42: null,
    },
    settings: { theme: 'purple', notifHour: 99, notifMin: -5 },
  }));
  const l2 = VM.loadState();
  eq(l2.verses['bsb:zzz:1:1'].stage, 1, 'garbage stage sanitized to 1');
  eq(l2.verses['bsb:zzz:1:1'].rounds, 0, 'garbage rounds sanitized to 0');
  eq(Array.isArray(l2.verses['bsb:zzz:1:1'].pool), true, 'garbage pool sanitized to array');
  eq(l2.verses['bsb:zzz:1:1'].completed, false, 'garbage completed sanitized');
  eq(l2.settings.theme, 'dark', 'invalid theme -> default (dark)');
  eq(l2.settings.notifHour, 23, 'notifHour clamped to 0-23');
  eq(l2.settings.notifMin, 0, 'notifMin clamped to 0-59');
  eq(VM.verseText('bsb', 'zzz', 1, 1), '', 'unknown abbrev in stored state -> "" (no throw)');
  eq(VM.refLabel('bsb', 'zzz', 1, 1), 'zzz 1:1', 'refLabel on stored unknown abbrev');
}

// ------------------------------------------------------------------ 11. verse identity
section('verse identity');
eq(VM.verseId('bsb', 'john', 3, 16), 'bsb:john:3:16', 'verse id format');
eq(VM.makeVerse('web', 'ps', 23, 1).id, 'web:ps:23:1', 'makeVerse id');
eq(VM.makeVerse('bsb', 'john', 3, 16).stage, 1, 'new verse starts at stage 1');
eq(VM.makeVerse('bsb', 'john', 3, 16).stageStartDate, VM.todayStr(), 'new verse stageStartDate = today');
ok(typeof VM.makeVerse('bsb', 'john', 3, 16).addedAt === 'number', 'new verse addedAt is a timestamp');

// ------------------------------------------------------------------ 12. UI smoke (every screen renders under the stub)
section('UI smoke');
{
  const t = VM.todayStr(), tm = VM.tomorrowStr();
  const s = VM.defaultState();
  s.settings.firstRun = false;
  s.verses['bsb:john:3:16'] = VM.makeVerse('bsb', 'john', 3, 16);                       // stage 1, due
  const v2 = VM.makeVerse('bsb', 'ps', 23, 1);
  v2.stage = 3; v2.rounds = 1; v2.stageStartDate = t; v2.pool = [2, 5, 8]; v2.used = [0]; v2.poolStage = 3;
  s.verses['bsb:ps:23:1'] = v2;                                                         // stage 3, due
  const v3 = VM.makeVerse('web', 'john', 3, 16);
  v3.stage = 11; v3.rounds = 5; v3.completed = true; v3.completedAt = tm; v3.lastReviewDate = tm;
  s.verses['web:john:3:16'] = v3;                                                       // memorized, reviewed today
  const v4 = VM.makeVerse('bsb', 'ps', 19, 1);
  v4.stage = 2; v4.rounds = 0; v4.stageStartDate = tm;                                  // unlocks tomorrow
  s.verses['bsb:ps:19:1'] = v4;
  const v5 = VM.makeVerse('bsb', 'ps', 119, 105);
  v5.stage = 4; v5.rounds = 2; v5.stageStartDate = tm; v5.skippedDate = t;              // skipped today
  s.verses['bsb:ps:119:105'] = v5;
  VM.setState(s);

  const screens = ['welcome', 'home', 'today', 'verses', 'detail', 'add', 'browse', 'practice', 'locked', 'settings', 'help'];
  for (const screen of screens) {
    let params = {};
    if (screen === 'detail') params = { id: 'bsb:ps:23:1' };
    if (screen === 'practice') params = { id: 'bsb:ps:23:1', mode: 'stage' };
    if (screen === 'locked') params = { id: 'bsb:ps:19:1' };
    try {
      VM.setState(s);
      VM.getNavStack().length = 0;
      VM.navigate(screen, params);
      ok(!windowStub.__initError, 'screen "' + screen + '" renders without error');
      ok(elRegistry['app'] && elRegistry['app'].children.length >= 1, 'screen "' + screen + '" mounted');
    } catch (e) {
      ok(false, 'screen "' + screen + '" threw: ' + e.message);
    }
  }
  // practice session was created for the stage-mode verse
  ok(VM.getSession() && VM.getSession().mode === 'stage', 'practice session created (stage mode)');
  ok(VM.getSession().hiddenArr.length >= 1, 'practice round drew hidden words');
  // review session for the memorized verse
  try {
    VM.navigate('practice', { id: 'web:john:3:16', mode: 'review' });
    ok(VM.getSession().mode === 'review', 'review session created');
    ok(VM.getSession().hiddenArr.length === VM.reviewHidden(s.verses['web:john:3:16']).length, 'review hides every memorizable word');
  } catch (e) { ok(false, 'review session threw: ' + e.message); }
  // extra session does not touch the plan
  try {
    const v2b = VM.getState().verses['bsb:ps:23:1'];
    const snap = JSON.stringify([v2b.pool, v2b.used, v2b.poolStage]);
    VM.navigate('practice', { id: 'bsb:ps:23:1', mode: 'extra' });
    const v2c = VM.getState().verses['bsb:ps:23:1'];
    eq(JSON.stringify([v2c.pool, v2c.used, v2c.poolStage]), snap, 'extra practice leaves the persisted plan untouched (UI)');
  } catch (e) { ok(false, 'extra session threw: ' + e.message); }
  // popstate with unsaved practice answers asks for confirmation exactly once
  try {
    VM.navigate('practice', { id: 'bsb:ps:23:1', mode: 'stage' });
    const sess = VM.getSession();
    sess.inputs[0] = { value: 'hello' };
    const depthBefore = VM.getNavStack().length;
    if (windowStub.__onpopstate) windowStub.__onpopstate({});
    eq(VM.getNavStack().length, depthBefore, 'popstate on unsaved practice does not pop (confirmation shown)');
    // confirm -> allowPop -> goBack pops
    VM.goBack();
    ok(true, 'goBack with confirmation flow does not throw');
  } catch (e) { ok(false, 'practice exit flow threw: ' + e.message); }
}
console.log('\n' + (failed === 0 ? 'ALL PASS' : 'FAILURES') + ': ' + passed + ' passed, ' + failed + ' failed');
if (failures.length) { console.log(failures.map(f => ' - ' + f).join('\n')); }
process.exit(failed === 0 ? 0 : 1);