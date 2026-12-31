/* The engine as it was in JavaScript, before it moved to Blood. The app does not
   use this: tests compare the two. Engine. Dates, words, the daily plan, streaks, references, saved state.
   Nothing here touches the screen, so all of it can be tested in Node. */
const Core = (() => {
  'use strict';

  const STAGES = 11;
  const KEY = 'vm_state_v1'; // unchanged since v2, so updates keep everyone's progress
  const SCHEMA = 5;
  const TRANSLATIONS = ['bsb', 'web'];
  const PACES = { gentle: 1, steady: 2, quick: 3 }; // stages climbed per day
  const INTERVALS = [1, 2, 4, 7, 14, 30, 60, 120, 240]; // days between spaced reviews

  // ---------------------------------------------------------------- dates
  const pad = n => String(n).padStart(2, '0');
  const dayOf = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const parseDay = s => {
    const m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(String(s));
    return m ? new Date(+m[1], m[2] - 1, +m[3], 12) : null; // noon: safe across clock changes
  };
  const isDay = s => typeof s === 'string' && !!parseDay(s) && dayOf(parseDay(s)) === s;
  const addDays = (s, n) => {
    const d = parseDay(s);
    if (!d) return s;
    d.setDate(d.getDate() + n);
    return dayOf(d);
  };
  const daysBetween = (a, b) => Math.round((parseDay(b) - parseDay(a)) / 864e5);

  // ---------------------------------------------------------------- words
  const WORD = /[\p{L}\p{N}]+(?:['’ʼ\-‑][\p{L}\p{N}]+)*/gu;

  /** Split text into words, keeping punctuation apart so it can stay visible
   *  around a blank: “LORD,” is the word LORD with a comma after it. */
  function tokenize(text) {
    const src = String(text ?? '');
    const found = [...src.matchAll(WORD)];
    return found.map((m, i) => {
      const end = m.index + m[0].length;
      const before = i ? src.slice(found[i - 1].index + found[i - 1][0].length, m.index) : src.slice(0, m.index);
      const after = src.slice(end, i + 1 < found.length ? found[i + 1].index : src.length);
      // Between two words, punctuation up to the first space belongs to the left one.
      const cut = before.search(/\s/);
      const pre = i ? (cut < 0 ? '' : before.slice(cut).trimStart()) : before.trimStart();
      const stop = after.search(/\s/);
      const post = i + 1 < found.length ? (stop < 0 ? after : after.slice(0, stop)) : after.trimEnd();
      return { pre, core: m[0], post, space: i + 1 < found.length && stop >= 0 };
    });
  }

  /** What counts as the same word: case, accents, apostrophes and hyphens don't matter. */
  const fold = s => String(s ?? '').normalize('NFKD').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');

  function distance(a, b, max) {
    if (Math.abs(a.length - b.length) > max) return max + 1;
    let two = [], one = Array.from({ length: b.length + 1 }, (_, j) => j);
    for (let i = 1; i <= a.length; i++) {
      const row = [i];
      for (let j = 1; j <= b.length; j++) {
        row[j] = Math.min(one[j] + 1, row[j - 1] + 1, one[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
        if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) row[j] = Math.min(row[j], two[j - 2] + 1);
      }
      two = one;
      one = row;
    }
    return one[b.length];
  }

  /** 'right', 'close' (a slip of the finger), 'wrong' or 'empty'.
   *  A typo is only forgiven when what was typed isn't itself a word:
   *  "sheperd" passes for "shepherd", but "live" never passes for "love". */
  function judge(typed, answer, { forgiving = true, isWord = () => false } = {}) {
    const a = fold(typed), b = fold(answer);
    if (!a) return 'empty';
    if (a === b) return 'right';
    if (!forgiving || isWord(a)) return 'wrong';
    const slack = b.length >= 8 ? 2 : b.length >= 4 ? 1 : 0;
    return slack && distance(a, b, slack) <= slack ? 'close' : 'wrong';
  }

  // ---------------------------------------------------------------- the plan
  // A verse climbs from stage 1 (read it) to stage 11 (every word hidden).
  // Settings can change how many rounds make a day and how fast it climbs.
  let rounds = 5, step = 1;
  const configure = s => {
    rounds = [3, 5, 7].includes(s.rounds) ? s.rounds : 5;
    step = PACES[s.pace] || 1;
  };
  const roundsPerDay = () => rounds;
  const hiddenShare = stage => (stage >= STAGES ? 1 : Math.max(0, stage - 1) / 10);
  const daysTotal = () => Math.ceil((STAGES - 1) / step) + 1;
  const dayNumber = v => Math.min(daysTotal(), Math.ceil((v.stage - 1) / step) + 1);
  const nextStage = stage => Math.min(STAGES, stage + step);

  const finishedToday = (v, t) => v.stage > 1 && v.rounds >= rounds && v.stageDoneDate === t;
  const memorized = v => v.completed || (v.stage >= STAGES && v.rounds >= rounds && !!v.stageDoneDate);

  function progress(v) {
    if (memorized(v)) return 1;
    const within = v.stage > 1 ? Math.min(1, v.rounds / rounds) * step : 0;
    return Math.min(0.99, (v.stage - 1 + within) / STAGES);
  }

  function due(v, t) {
    if (v.skippedDate === t) return false;
    if (v.completed) return v.nextReview ? v.nextReview <= t : v.lastReviewDate !== t;
    if (v.stage === 1) return true;
    return !(v.stageStartDate > t) && !finishedToday(v, t);
  }

  /** Move a verse on to its next day. Runs whenever state is read, never on a timer. */
  function advance(v, t) {
    if (v.completed || v.rounds < rounds || !v.stageDoneDate || v.stageDoneDate >= t) return false;
    if (v.stage >= STAGES) {
      v.completed = true;
      v.completedAt = v.stageDoneDate;
    } else {
      v.stage = nextStage(v.stage);
      v.rounds = 0;
      v.stageStartDate = t;
      v.stageDoneDate = null;
    }
    v.pool = [];
    v.used = [];
    v.poolStage = null;
    v.open = null;
    return true;
  }

  const dueOn = (v, day) => {
    const copy = { ...v };
    advance(copy, day);
    return due(copy, day);
  };

  function finishReading(v, t) {
    Object.assign(v, { stage: nextStage(1), rounds: 0, stageStartDate: addDays(t, 1), stageDoneDate: null, open: null });
  }

  /** One finished round. Returns true when it completes the day. */
  function finishRound(v, t) {
    if (v.open) commit(v, v.open.hidden);
    v.open = null;
    v.rounds = Math.min(rounds, v.rounds + 1);
    if (v.rounds >= rounds) v.stageDoneDate = t;
    return v.rounds >= rounds;
  }

  function finishReview(v, t, spaced, clean) {
    v.lastReviewDate = t;
    v.open = null;
    if (!spaced) { v.nextReview = null; return; }
    v.level = clean ? Math.min(INTERVALS.length - 1, (v.level ?? -1) + 1) : Math.max(0, Math.floor((v.level ?? 0) / 2));
    v.nextReview = addDays(t, INTERVALS[v.level]);
  }

  /** Switching between daily and spaced reviews keeps what each verse has earned. */
  function setReviewStyle(verses, spaced, t) {
    for (const v of verses) {
      if (!v.completed) continue;
      if (!spaced) { v.nextReview = null; continue; }
      if (v.level == null) {
        const age = daysBetween(v.completedAt || t, t);
        v.level = Math.max(0, INTERVALS.findLastIndex(d => d <= age));
      }
      v.nextReview = v.lastReviewDate ? addDays(v.lastReviewDate, INTERVALS[v.level]) : t;
    }
  }

  /** Fewer rounds a day can finish a day that was already under way. */
  function settle(v, t) {
    if (!v.completed && v.stage > 1 && v.rounds >= rounds && !v.stageDoneDate) {
      v.rounds = rounds;
      v.stageDoneDate = t;
      v.open = null;
    }
  }

  function reset(v, t) {
    Object.assign(v, {
      stage: 1, rounds: 0, stageStartDate: t, stageDoneDate: null, completed: false, completedAt: null,
      lastReviewDate: null, nextReview: null, level: null, skippedDate: null, pool: [], used: [], poolStage: null, open: null,
    });
  }

  // ---------------------------------------------------------------- choosing blanks
  function shuffle(list, rng = Math.random) {
    const a = list.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }
  const upTo = n => Array.from({ length: n }, (_, i) => i);

  function planOk(v, count) {
    if (v.poolStage !== v.stage || !Array.isArray(v.pool) || !Array.isArray(v.used)) return false;
    const all = [...v.pool, ...v.used];
    return new Set(all).size === all.length && all.every(i => Number.isInteger(i) && i >= 0 && i < count);
  }

  /** Pick the words to hide. A word isn't hidden twice in a day until every
   *  other word has had its turn, and that memory survives closing the app. */
  function draw(v, count, rng) {
    if (!count) return [];
    if (!planOk(v, count)) Object.assign(v, { pool: shuffle(upTo(count), rng), used: [], poolStage: v.stage });
    const want = Math.min(count, Math.max(1, Math.ceil(hiddenShare(v.stage) * count - 1e-9)));
    const picked = v.pool.splice(0, want);
    if (picked.length < want) {
      const rest = shuffle(upTo(count).filter(i => !picked.includes(i)), rng);
      picked.push(...rest.splice(0, want - picked.length));
      v.used = [];
      v.pool = rest;
    }
    return picked.sort((a, b) => a - b);
  }
  function commit(v, picked) {
    v.used = [...new Set([...(v.used || []), ...picked])];
    v.pool = (v.pool || []).filter(i => !picked.includes(i));
  }
  /** Bonus practice: never touches the plan. */
  function drawExtra(share, count, rng) {
    return shuffle(upTo(count), rng).slice(0, Math.max(1, Math.ceil(share * count))).sort((a, b) => a - b);
  }

  // ---------------------------------------------------------------- streaks
  const entry = (state, t) => (state.log[t] ??= { r: 0, w: 0, m: 0 });
  const anyDueOn = (state, day) => Object.values(state.verses).some(v => (v.addedDay || '') <= day && dueOn(v, day));
  const restDay = (state, day) => !!state.log[day]?.skip || !anyDueOn(state, day);

  /** Days you chose to skip, and days with nothing due, pause a streak instead of ending it. */
  function streak(state, t) {
    const s = state.settings, last = s.lastPracticeDay, best = Math.max(s.bestStreak || 0, s.streak || 0);
    if (!last || !s.streak || last > t) return { days: last > t ? s.streak : 0, today: false, best };
    if (last === t) return { days: s.streak, today: true, best };
    for (let d = addDays(last, 1), n = 0; d < t; d = addDays(d, 1)) {
      if (++n > 400 || !restDay(state, d)) return { days: 0, today: false, best };
    }
    return { days: s.streak, today: false, best };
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

  function seconds(v, words) {
    if (v.completed) return 6 + words * 1.7;
    if (v.stage === 1) return 10 + words * 0.8;
    return Math.max(0, rounds - v.rounds) * (5 + words * 0.25 + Math.ceil(hiddenShare(v.stage) * words) * 1.7);
  }

  // ---------------------------------------------------------------- references
  const ALIASES = {
    gen: 'ge gn', exo: 'ex exod', lev: 'lv le', num: 'nu nm nb', deut: 'dt de', josh: 'jos', judg: 'jdg jg jdgs', ruth: 'ru rth',
    '1sam': '1sa 1sm 1s', '2sam': '2sa 2sm 2s', '1kgs': '1ki 1kin 1k', '2kgs': '2ki 2kin 2k', '1chr': '1ch 1chron', '2chr': '2ch 2chron',
    ezra: 'ezr', neh: 'ne', esth: 'es est', job: 'jb', ps: 'psa psalm psm pss', prov: 'pr prv pro', eccl: 'ec ecc qoheleth',
    song: 'sos ss songofsongs canticles cant sng', isa: 'is', jer: 'je jr', lam: 'la', ezek: 'eze ezk', dan: 'da dn', hos: 'ho', joel: 'jl joe',
    amos: 'am', obad: 'ob oba', jonah: 'jnh jon', mic: 'mc', nahum: 'na nah', hab: 'hb', zeph: 'zep zp', hagg: 'hag hg', zech: 'zec zc', mal: 'ml',
    matt: 'mt mat', mark: 'mk mrk mr', luke: 'lk luk', john: 'jn jhn joh', acts: 'ac act', rom: 'ro rm', '1cor': '1co', '2cor': '2co',
    gal: 'ga', eph: 'ephes', phil: 'php pp', col: 'co', '1thess': '1th 1thes', '2thess': '2th 2thes', '1tim': '1ti', '2tim': '2ti', titus: 'tit ti',
    philem: 'phm phlm pm', heb: 'he', jas: 'jm james', '1pet': '1pe 1pt 1p', '2pet': '2pe 2pt 2p', '1john': '1jn 1jo 1j', '2john': '2jn 2jo 2j',
    '3john': '3jn 3jo 3j', jude: 'jud jd', rev: 're rv apocalypse',
  };
  // "i john" needs its space, or "is" would read as 1 S(amuel) instead of Isaiah.
  const ORDINALS = [[/^(?:(?:first|1st)\s*|i\s+)(?=[a-z])/, '1'], [/^(?:(?:second|2nd)\s*|ii\s+)(?=[a-z])/, '2'], [/^(?:(?:third|3rd)\s*|iii\s+)(?=[a-z])/, '3']];
  const squash = s => s.toLowerCase().replace(/[^a-z0-9]/g, '');

  /** Books matching what's been typed so far, best first. */
  function findBooks(query, books) {
    let q = String(query).toLowerCase().trim().replace(/\./g, '');
    const plain = squash(q);
    if (!plain) return [];
    const tries = [plain];
    for (const [re, n] of ORDINALS) {
      const numbered = q.replace(re, n + ' ');
      if (numbered !== q) tries.push(squash(numbered));
    }
    const scored = [];
    books.forEach((b, i) => {
      const name = squash(b.name), alias = (ALIASES[b.id] || '').split(' ');
      let best = 0;
      for (const t of tries) {
        const s = name === t || b.id === t || alias.includes(t) ? 100
          : name.startsWith(t) || b.id.startsWith(t) ? 80
            : t.length > 3 && alias.some(a => a.startsWith(t)) ? 70
              : t.length > 3 && distance(t, name.slice(0, Math.max(t.length, 4)), t.length > 7 ? 2 : 1) <= (t.length > 7 ? 2 : 1) ? 40 : 0;
        best = Math.max(best, s);
      }
      if (best) scored.push({ b, i, best });
    });
    return scored.sort((x, y) => y.best - x.best || x.i - y.i).map(x => x.b);
  }

  /** Understands "John 3:16", "jn 3 16", "Ps 23:1-4", "1 John 4", "Jude 3".
   *  Returns null when it isn't a reference, or { error } when it nearly is. */
  function parseRef(input, books) {
    const m = /^\s*((?:[1-3]\s*)?[a-z][a-z.\s]*?)\s*(\d{1,3})?(?:\s*[:.,\s]\s*(\d{1,3})(?:\s*(?:-|–|—|to)\s*(\d{1,3}))?)?\s*$/i.exec(String(input ?? ''));
    if (!m) return null;
    const book = findBooks(m[1], books)[0];
    if (!book) return null;
    if (!m[2]) return { book, chapter: null, from: null, to: null };
    let chapter = +m[2], from = m[3] ? +m[3] : null, to = m[4] ? +m[4] : from;
    if (book.chapters.length === 1 && from === null && chapter > 1) { from = to = chapter; chapter = 1; }
    const count = book.chapters[chapter - 1];
    if (!count) return { book, error: `${book.name} has ${book.chapters.length} chapter${book.chapters.length === 1 ? '' : 's'}.` };
    if (from !== null) {
      if (from < 1 || from > count) return { book, chapter, error: `${label(book, chapter)} has ${count} verses.` };
      if (to < from) [from, to] = [to, from];
      to = Math.min(to, count);
    }
    return { book, chapter, from, to };
  }

  const bookLabel = book => (book.id === 'ps' ? 'Psalm' : book.name);
  function label(book, chapter, from, to) {
    const base = `${bookLabel(book)} ${chapter}`;
    if (!from) return base;
    return to && to !== from ? `${base}:${from}–${to}` : `${base}:${from}`;
  }

  // ---------------------------------------------------------------- saved state
  const verseId = (tr, book, chapter, from, to) => `${tr}:${book}:${chapter}:${from}${to && to !== from ? '-' + to : ''}`;

  function newVerse(tr, book, chapter, from, to, t, now = Date.now()) {
    return {
      id: verseId(tr, book, chapter, from, to), translation: tr, abbrev: book, chapter, verse: from, verseEnd: to && to !== from ? to : null,
      addedAt: now, addedDay: t, stage: 1, rounds: 0, stageStartDate: t, stageDoneDate: null, completed: false, completedAt: null,
      lastReviewDate: null, nextReview: null, level: null, skippedDate: null, pool: [], used: [], poolStage: null, open: null, tags: [], note: '',
    };
  }

  const defaults = () => ({
    firstRun: true, name: '',
    theme: 'system', palette: 'sanguine', hue: 20, textSize: 'normal', face: 'serif', initials: 'palette',
    answer: 'type', check: 'live', spelling: 'forgiving', rounds: 5, pace: 'gentle', order: 'single', reviews: 'daily', haptics: true,
    notifEnabled: true, notifHour: 7, notifMin: 0, nudge: false, lastNotifiedDate: null,
    lastAddTr: 'bsb', lastBrowseBook: 'john', lastBrowseChapter: 3,
    streak: 0, bestStreak: 0, lastPracticeDay: null, tipSpaced: false,
  });
  const CHOICES = {
    theme: ['system', 'light', 'dark', 'amoled'],
    palette: ['sanguine', 'lapis', 'verdigris', 'ochre', 'tyrian', 'graphite', 'custom', 'wallpaper'],
    textSize: ['small', 'normal', 'large', 'xlarge'], face: ['serif', 'sans', 'clear'], initials: ['palette', 'books'],
    answer: ['type', 'letters', 'tap'], check: ['live', 'end'], spelling: ['forgiving', 'exact'],
    pace: Object.keys(PACES), order: ['single', 'mixed'], reviews: ['daily', 'spaced'], lastAddTr: TRANSLATIONS,
  };
  const int = (x, lo, hi, other) => {
    const n = parseInt(x, 10);
    return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : other;
  };

  function cleanSettings(s) {
    const d = defaults();
    if (!s || typeof s !== 'object') return d;
    const out = { ...d };
    for (const k in CHOICES) if (CHOICES[k].includes(s[k])) out[k] = s[k];
    for (const k of ['firstRun', 'notifEnabled', 'nudge', 'haptics', 'tipSpaced']) if (s[k] !== undefined) out[k] = !!s[k];
    for (const k of ['lastNotifiedDate', 'lastPracticeDay']) if (isDay(s[k])) out[k] = s[k];
    out.name = typeof s.name === 'string' ? s.name.trim().slice(0, 40) : '';
    out.hue = int(s.hue, 0, 359, d.hue);
    out.rounds = [3, 5, 7].includes(+s.rounds) ? +s.rounds : 5;
    out.notifHour = int(s.notifHour, 0, 23, 7);
    out.notifMin = int(s.notifMin, 0, 59, 0);
    out.streak = int(s.streak, 0, 1e6, 0);
    out.bestStreak = Math.max(out.streak, int(s.bestStreak, 0, 1e6, 0));
    if (typeof s.lastBrowseBook === 'string' && ALIASES[s.lastBrowseBook]) {
      out.lastBrowseBook = s.lastBrowseBook;
      out.lastBrowseChapter = int(s.lastBrowseChapter, 1, 150, 1);
    }
    return out;
  }

  function cleanVerse(r, key, t) {
    if (!r || typeof r !== 'object') return null;
    // A hand-edited backup may keep the key but lose the record's own coordinates.
    const k = /^(bsb|web):([a-z0-9]+):(\d+):(\d+)(?:-(\d+))?$/.exec(key || '') || [];
    const tr = TRANSLATIONS.includes(r.translation) ? r.translation : k[1] || 'bsb';
    const book = typeof r.abbrev === 'string' ? r.abbrev : k[2];
    const chapter = parseInt(r.chapter ?? k[3], 10), from = parseInt(r.verse ?? k[4], 10);
    if (!ALIASES[book] || !(chapter >= 1) || !(from >= 1)) return null;
    const to = parseInt(r.verseEnd ?? k[5], 10);
    const day = x => (isDay(x) ? x : null);
    const ints = a => (Array.isArray(a) ? a.filter(i => Number.isInteger(i) && i >= 0) : []);
    const addedAt = Number.isFinite(+r.addedAt) && +r.addedAt > 0 ? +r.addedAt : Date.now();
    const v = newVerse(tr, book, chapter, from, to > from ? to : null, day(r.addedDay) || dayOf(new Date(addedAt)), addedAt);
    v.stage = int(r.stage, 1, STAGES, 1);
    v.rounds = int(r.rounds, 0, 7, 0);
    v.stageStartDate = day(r.stageStartDate) || t;
    v.completed = !!r.completed;
    for (const f of ['stageDoneDate', 'completedAt', 'lastReviewDate', 'nextReview', 'skippedDate']) v[f] = day(r[f]);
    v.level = r.level == null ? null : int(r.level, 0, INTERVALS.length - 1, null);
    v.pool = ints(r.pool);
    v.used = ints(r.used);
    v.poolStage = Number.isInteger(r.poolStage) ? r.poolStage : null;
    if (r.open && typeof r.open === 'object' && ints(r.open.hidden).length) {
      v.open = { stage: int(r.open.stage, 1, STAGES, v.stage), hidden: ints(r.open.hidden), got: ints(r.open.got), misses: int(r.open.misses, 0, 9999, 0), peeked: !!r.open.peeked };
    }
    v.tags = Array.isArray(r.tags) ? [...new Set(r.tags.filter(x => typeof x === 'string' && x.trim()).map(x => x.trim().slice(0, 30)))].slice(0, 12) : [];
    v.note = typeof r.note === 'string' ? r.note.slice(0, 2000) : '';
    return v;
  }

  function cleanState(raw, t = dayOf()) {
    const src = raw && typeof raw === 'object' ? raw : {};
    const state = { schema: SCHEMA, rev: int(src.rev, 0, Number.MAX_SAFE_INTEGER, 0), verses: {}, settings: cleanSettings(src.settings), log: {} };
    for (const [key, r] of Object.entries(src.verses && typeof src.verses === 'object' ? src.verses : {})) {
      const v = cleanVerse(r, key, t);
      if (v) state.verses[v.id] = v;
    }
    for (const [day, e] of Object.entries(src.log && typeof src.log === 'object' ? src.log : {})) {
      if (!isDay(day) || !e || typeof e !== 'object') continue;
      state.log[day] = { r: int(e.r, 0, 1e5, 0), w: int(e.w, 0, 1e6, 0), m: int(e.m, 0, 1e6, 0) };
      if (e.skip) state.log[day].skip = true;
    }
    // Older versions kept only a streak number. Turn it into days, so the calendar isn't blank.
    const s = state.settings;
    if (!Object.keys(state.log).length && s.streak && s.lastPracticeDay) {
      for (let i = 0; i < Math.min(s.streak, 366); i++) state.log[addDays(s.lastPracticeDay, -i)] = { r: 1, w: 0, m: 0 };
    }
    return state;
  }

  const SPARE = KEY + '_spare', BROKEN = KEY + '_unreadable';

  /** Load progress. If the saved copy is damaged, fall back to yesterday's
   *  spare and keep the damaged text, instead of silently starting over. */
  function load(storage, t = dayOf()) {
    const read = k => { try { return storage?.getItem(k) || null; } catch { return null; } };
    const parse = text => { try { const o = JSON.parse(text); return o && typeof o === 'object' ? o : null; } catch { return null; } };
    const text = read(KEY);
    const main = text && parse(text);
    if (main) return { state: cleanState(main, t), recovered: false };
    const spare = parse(read(SPARE));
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
    if (!String(text ?? '').trim()) return { error: 'There’s nothing here yet. Choose a backup file or paste its contents.' };
    let o;
    try { o = JSON.parse(text); } catch { return { error: 'That isn’t a complete backup. Make sure the whole file was copied.' }; }
    const src = o && typeof o === 'object' ? [o.state, o.data, o.backup, o].find(x => x && typeof x === 'object' && x.verses) || o : null;
    if (!src?.verses || typeof src.verses !== 'object' || Array.isArray(src.verses)) return { error: 'That file isn’t a Verse Memorizer backup.' };
    const state = cleanState(src, t);
    const total = Object.keys(src.verses).length, count = Object.keys(state.verses).length;
    if (total && !count) return { error: 'None of the verses in that backup could be read.' };
    state.settings.firstRun = false;
    return { state, count, lost: total - count };
  }

  return {
    STAGES, KEY, SPARE, BROKEN, TRANSLATIONS, PACES, INTERVALS, ALIASES,
    dayOf, parseDay, isDay, addDays, daysBetween,
    tokenize, fold, distance, judge,
    configure, roundsPerDay, hiddenShare, daysTotal, dayNumber, nextStage, finishedToday, memorized, progress,
    due, dueOn, advance, finishReading, finishRound, finishReview, setReviewStyle, settle, reset, seconds,
    shuffle, draw, commit, drawExtra,
    streak, record, restDay, anyDueOn, entry,
    findBooks, parseRef, label, bookLabel, verseId, newVerse,
    defaults, CHOICES, cleanSettings, cleanVerse, cleanState, load, save, exportText, importText,
  };
})();
if (typeof module !== 'undefined') module.exports = Core;
