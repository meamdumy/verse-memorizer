/* The way into the engine. The rules themselves (dates, words, the daily plan,
   streaks, references, checking saved progress) are written in Blood, in blood/,
   and run as WebAssembly. This file passes questions in and answers out, and does
   the few things only a page can: the clock, random numbers and storage. */
const Core = (() => {
  'use strict';

  const STAGES = 11;
  const KEY = 'vm_state_v1'; // unchanged since v2, so updates keep everyone's progress
  const PACES = { gentle: 1, steady: 2, quick: 3 }; // stages climbed per day

  // ---------------------------------------------------------------- talking to Blood
  const out = new TextEncoder(), back = new TextDecoder();
  let blood = null, made = null, reply = '';
  const wires = { env: {
    host_reply: (at, n) => { reply = back.decode(new Uint8Array(blood.memory.buffer, at >>> 0, n >>> 0)); },
    host_day: ms => { const d = new Date(ms); return Math.round(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5); },
  } };
  const plug = instance => { blood = instance.exports; blood.__wasm_call_ctors?.(); };
  /** Start the engine. Large programs may only be started this way inside a page. */
  const start = async bytes => { made = await WebAssembly.compile(bytes); plug(await WebAssembly.instantiate(made, wires)); };
  const startNow = bytes => { made = new WebAssembly.Module(bytes); plug(new WebAssembly.Instance(made, wires)); };

  const write = bytes => { const at = blood.blood_alloc(bytes.length || 1, 16) >>> 0; new Uint8Array(blood.memory.buffer, at, bytes.length).set(bytes); return at; };
  // Half of an emoji can't be written as UTF-8. JSON spells those out, so they're easy to swap.
  const tidy = json => (json.includes('\\ud') ? json.replace(/\\(?:ud[89a-f][0-9a-f]{2}|.)/g, m => (m.length > 2 ? '\\ufffd' : m)) : json);
  const names = {};
  function ask(name, ...details) {
    const op = (names[name] ??= out.encode(name)), args = out.encode(tidy(JSON.stringify(details)));
    try {
      const a = write(op), b = write(args);
      blood.vm_ask(rounds, step, a, op.length, b, args.length);
      blood.blood_free(a, op.length);
      blood.blood_free(b, args.length);
    } catch (e) {
      plug(new WebAssembly.Instance(made, wires)); // it can't be trusted after a fault, and it remembers nothing, so start a fresh one
      throw new Error(`engine: ${name}: ${e.message}`);
    }
    if (reply[0] === '!') throw new Error('engine: ' + reply.slice(1));
    return JSON.parse(reply);
  }
  /** Ask for a change to a verse, and make it. */
  function change(name, v, ...details) { const [answer, now] = ask(name, v, ...details); Object.assign(v, now); return answer; }
  const rolls = (n, rng = Math.random) => Array.from({ length: n }, () => rng());

  // ---------------------------------------------------------------- dates
  const pad = n => String(n).padStart(2, '0');
  const dayOf = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const parseDay = s => {
    const m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(String(s));
    return m ? new Date(+m[1], m[2] - 1, +m[3], 12) : null; // noon: safe across clock changes
  };

  // ---------------------------------------------------------------- the plan's pace
  let rounds = 5, step = 1;
  const configure = s => {
    rounds = [3, 5, 7].includes(s.rounds) ? s.rounds : 5;
    step = PACES[s.pace] || 1;
  };

  // ---------------------------------------------------------------- words
  const tokenize = text => ask('tokenize', String(text ?? '')).map(([pre, core, post, space]) => ({ pre, core, post, space }));
  const fold = s => ask('fold', String(s ?? '').normalize('NFKD'));
  /** A typo is only forgiven when what was typed isn't itself a word:
   *  "sheperd" passes for "shepherd", but "live" never passes for "love". */
  function judge(typed, answer, { forgiving = true, isWord = () => false } = {}) {
    const said = String(typed ?? '').normalize('NFKD'), got = ask('judge', said, String(answer ?? '').normalize('NFKD'), forgiving);
    return got === 'close' && isWord(fold(said)) ? 'wrong' : got;
  }

  // ---------------------------------------------------------------- choosing
  const shuffle = (list, rng) => ask('shuffle', list.length, rolls(list.length, rng)).map(i => list[i]);
  const draw = (v, count, rng) => change('draw', v, count, rolls(count * 2, rng));

  // ---------------------------------------------------------------- streaks
  const entry = (state, t) => (state.log[t] ??= { r: 0, w: 0, m: 0 });
  function streak(state, t) {
    const { streak: n, bestStreak, lastPracticeDay: last } = state.settings;
    // Only a gap needs a look at the diary and the verses.
    const gap = n && last && last < t && ask('addDays', last, 1) < t;
    return ask('streak', { streak: n, bestStreak, lastPracticeDay: last }, gap ? state.log : {}, gap ? Object.values(state.verses) : [], t);
  }
  function record(state, t, { words = 0, misses = 0 } = {}) {
    const s = state.settings;
    if (s.lastPracticeDay !== t) {
      s.streak = streak(state, t).days + 1;
      s.lastPracticeDay = t;
      s.bestStreak = Math.max(s.bestStreak || 0, s.streak);
    }
    const e = entry(state, t);
    delete e.skip;
    e.r += 1;
    e.w += words;
    e.m += misses;
  }

  // ---------------------------------------------------------------- references
  const slim = books => books.map(b => [b.id, b.name, b.chapters]);
  const findBooks = (query, books) => ask('findBooks', String(query), slim(books)).map(i => books[i]);
  function parseRef(input, books) {
    const r = ask('parseRef', String(input ?? ''), slim(books));
    return r && { ...r, book: books[r.book] };
  }
  const label = (book, chapter, from, to) => ask('label', book.id, book.name, chapter, from || 0, to || 0);
  const verseId = (tr, book, chapter, from, to) => `${tr}:${book}:${chapter}:${from}${to && to !== from ? '-' + to : ''}`;
  const newVerse = (tr, book, chapter, from, to, t, now = Date.now()) => ask('newVerse', tr, book, chapter, from, to || 0, t, now);

  // ---------------------------------------------------------------- saved state
  const SPARE = KEY + '_spare', BROKEN = KEY + '_unreadable';
  const cleanState = (raw, t = dayOf()) => ask('cleanState', raw ?? null, t, Date.now());

  /** Load progress. If the saved copy is damaged, fall back to yesterday's
   *  spare and keep the damaged text, instead of silently starting over. */
  function load(storage, t = dayOf()) {
    const read = k => { try { return storage?.getItem(k) || null; } catch { return null; } };
    const text = read(KEY), state = text && ask('open', text, t, Date.now());
    if (state) return { state, recovered: false };
    let spare = null;
    try { spare = JSON.parse(read(SPARE)); } catch { /* damaged too */ }
    if (text) try { storage.setItem(BROKEN, text); } catch { /* full or blocked */ }
    return { state: cleanState(spare?.state, t), recovered: !!spare };
  }

  function save(storage, state, t = dayOf()) {
    try {
      state.rev = (state.rev || 0) + 1; // counts saves, so the newer of two copies is certain even if the clock changes
      const text = JSON.stringify(state);
      storage.setItem(KEY, text);
      try {
        if (!(storage.getItem(SPARE) || '').startsWith(`{"day":"${t}"`)) storage.setItem(SPARE, `{"day":"${t}","state":${text}}`);
      } catch { /* the spare is a bonus */ }
      return true;
    } catch { return false; }
  }

  const exportText = state => JSON.stringify({ app: 'verse-memorizer', format: 2, exportedAt: new Date().toISOString(), state }, null, 1);
  function importText(text, t = dayOf()) {
    const r = ask('restore', String(text ?? ''), t, Date.now());
    if (r.state) r.state.settings.firstRun = false;
    return r;
  }

  return {
    start, startNow, STAGES, KEY, SPARE, BROKEN, PACES,
    dayOf, parseDay, isDay: s => typeof s === 'string' && ask('isDay', s), addDays: (s, n) => ask('addDays', s, n), daysBetween: (a, b) => ask('daysBetween', a, b),
    tokenize, fold, judge,
    configure, roundsPerDay: () => rounds, hiddenShare: stage => ask('hiddenShare', stage), daysTotal: () => ask('daysTotal'), dayNumber: v => ask('dayNumber', v), nextStage: stage => ask('nextStage', stage),
    finishedToday: (v, t) => ask('finishedToday', v, t), memorized: v => ask('memorized', v), progress: v => ask('progress', v),
    due: (v, t) => ask('due', v, t), dueOn: (v, day) => ask('dueOn', v, day), seconds: (v, words) => ask('seconds', v, words),
    advance: (v, t) => change('advance', v, t), finishReading: (v, t) => { change('finishReading', v, t); }, finishRound: (v, t) => change('finishRound', v, t),
    finishReview: (v, t, spaced, clean) => { change('finishReview', v, t, !!spaced, !!clean); }, settle: (v, t) => { change('settle', v, t); }, reset: (v, t) => { change('reset', v, t); },
    setReviewStyle: (verses, spaced, t) => { for (const v of verses) if (v.completed) change('setReviewStyle', v, !!spaced, t); },
    shuffle, draw, commit: (v, picked) => { change('commit', v, picked); }, drawExtra: (share, count, rng) => ask('drawExtra', share, count, rolls(count, rng)),
    streak, record, entry, findBooks, parseRef, label, verseId, newVerse,
    defaults: () => ask('cleanSettings', {}), cleanSettings: s => ask('cleanSettings', s ?? null), cleanState, load, save, exportText, importText,
  };
})();
/*@ENGINE*/
if (typeof module !== 'undefined') {
  Core.startNow(require('../../tools/blood.js').engine());
  module.exports = Core;
}
