/**
 * Verse Memorizer — core logic (pure, DOM-free, unit-testable).
 *
 * Everything in this file is behavior from the spec: dates, verse lookup,
 * tokenization, normalization, stage gating, lazy advancement, round plans,
 * reference parsing, state load/save. The UI layer (app.js) consumes VMCore.
 *
 * Exposed as `VMCore` on window (browser) or module.exports (Node tests).
 */
const VMCore = (function () {
  'use strict';

  // ---------------------------------------------------------------- constants
  const STAGES_TOTAL = 11;
  const ROUNDS_PER_STAGE = 5;
  const STORAGE_KEY = 'vm_state_v1';
  const TRANSLATIONS = ['bsb', 'web'];

  // Canonical 66-book order with clean abbreviations.
  const ABBREVS = ['gen', 'exo', 'lev', 'num', 'deut', 'josh', 'judg', 'ruth', '1sam', '2sam', '1kgs', '2kgs', '1chr', '2chr', 'ezra', 'neh', 'esth', 'job', 'ps', 'prov', 'eccl', 'song', 'isa', 'jer', 'lam', 'ezek', 'dan', 'hos', 'joel', 'amos', 'obad', 'jonah', 'mic', 'nahum', 'hab', 'zeph', 'hagg', 'zech', 'mal', 'matt', 'mark', 'luke', 'john', 'acts', 'rom', '1cor', '2cor', 'gal', 'eph', 'phil', 'col', '1thess', '2thess', '1tim', '2tim', 'titus', 'philem', 'heb', 'jas', '1pet', '2pet', '1john', '2john', '3john', 'jude', 'rev'];

  // ------------------------------------------------------------ local dates
  function pad2(n) { return n < 10 ? '0' + n : '' + n; }

  /** Local-time YYYY-MM-DD for a Date (default: now). */
  function todayStr(d) {
    const x = d || new Date();
    return x.getFullYear() + '-' + pad2(x.getMonth() + 1) + '-' + pad2(x.getDate());
  }

  /** Parse a local YYYY-MM-DD string into a local Date at noon (DST-safe). */
  function parseDate(s) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s));
    if (!m) return null;
    return new Date(+m[1], +m[2] - 1, +m[3], 12, 0, 0, 0);
  }

  function addDays(dateStr, n) {
    const d = parseDate(dateStr);
    if (!d) return dateStr;
    d.setDate(d.getDate() + n);
    return todayStr(d);
  }

  function tomorrow(dateStr) { return addDays(dateStr || todayStr(), 1); }

  /** Strict YYYY-MM-DD check (used to sanitize stored state). */
  function isDateStr(s) {
    if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
    const d = parseDate(s);
    return !!d && todayStr(d) === s;
  }

  // ------------------------------------------------------------- verse text
  function getBook(tr, abbrev) {
    const data = (typeof window !== 'undefined' && window.BIBLE_DATA) || null;
    if (!data) return null;
    const books = data[tr];
    if (!Array.isArray(books)) return null;
    for (let i = 0; i < books.length; i++) if (books[i] && books[i].abbrev === abbrev) return books[i];
    return null;
  }

  function allBooks(tr) {
    const data = (typeof window !== 'undefined' && window.BIBLE_DATA) || null;
    return (data && Array.isArray(data[tr])) ? data[tr] : [];
  }

  /** Verse text or "" (never throws on unknown abbrev / out-of-range). */
  function verseText(tr, abbrev, chapter, verse) {
    const book = getBook(tr, abbrev);
    if (!book) return '';
    const ch = book.chapters[chapter - 1];
    if (!Array.isArray(ch)) return '';
    const t = ch[verse - 1];
    return typeof t === 'string' ? t : '';
  }

  /** Human-readable reference ("Genesis 1:1"); falls back to the abbrev. */
  function refLabel(tr, abbrev, chapter, verse) {
    const book = getBook(tr, abbrev);
    const name = book ? book.name : String(abbrev || '?');
    return name + ' ' + chapter + ':' + verse;
  }

  function verseId(tr, abbrev, chapter, verse) {
    return tr + ':' + abbrev + ':' + chapter + ':' + verse;
  }

  /** True when the verse exists and is non-empty (merged/omitted → false). */
  function verseExists(tr, abbrev, chapter, verse) {
    return verseText(tr, abbrev, chapter, verse) !== '';
  }

  // ------------------------------------------------------------ normalize
  const SMART_SINGLE = /[\u2018\u2019\u02BC]/g;   // ‘ ’ ʼ
  const GUILLEMET = /[\u00AB\u00BB\u201C\u201D]/g; // « » “ ”
  const DASHES = /[\u2013\u2014]/g;                 // – —

  function normalizeWord(s) {
    return String(s == null ? '' : s)
      .toLowerCase()
      .replace(SMART_SINGLE, "'")
      .replace(GUILLEMET, '"')
      .replace(DASHES, '-')
      .replace(/\s+/g, ' ')
      .trim();
  }

  // ------------------------------------------------------------- tokenize
  // A hideable word core: letters, digits, apostrophes, hyphens (Unicode-aware).
  const CORE_CHAR_RE = /[\p{L}\p{N}'\u2019\u02BC-]/u;

  /**
   * Split verse text into whitespace-separated tokens, each as
   * { raw, pre, core, post, hideable }. `pre`/`post` are attached
   * punctuation that stays visible while the core is hidden.
   * Only tokens with a non-empty core are hideable.
   */
  function tokenize(text) {
    const raws = String(text == null ? '' : text).split(/\s+/).filter(Boolean);
    return raws.map(function (raw) {
      // core = maximal runs of word-chars; pre = punctuation before the first
      // run, post = punctuation after the last run.
      let first = -1, last = -1;
      for (let i = 0; i < raw.length; i++) {
        const c = raw[i];
        const isCore = CORE_CHAR_RE.test(c);
        if (isCore) { if (first < 0) first = i; last = i; }
      }
      if (first < 0) return { raw: raw, pre: raw, core: '', post: '', hideable: false };
      return {
        raw: raw,
        pre: raw.slice(0, first),
        core: raw.slice(first, last + 1),
        post: raw.slice(last + 1),
        hideable: raw.slice(first, last + 1).length > 0,
      };
    });
  }

  /** Indices (into the token list) of hideable tokens. */
  function hideableIndices(tokens) {
    const out = [];
    for (let i = 0; i < tokens.length; i++) if (tokens[i].hideable) out.push(i);
    return out;
  }

  // --------------------------------------------------------------- stages
  function stagePercent(stage) {
    if (stage >= STAGES_TOTAL) return 1;
    return (stage - 1) / 10;
  }

  function stageHiddenPct(stage) { return Math.round(stagePercent(stage) * 100); }

  function verseProgressPct(v) {
    if (!v) return 0;
    if (v.completed) return 1;
    return Math.min(1, (v.stage - 1) / (STAGES_TOTAL - 1));
  }

  // ------------------------------------------------------------ due/lock
  function dueToday(v, today) {
    const t = today || todayStr();
    if (v.skippedDate === t) return false;                       // 1. skipped
    if (v.completed) return v.lastReviewDate !== t;              // 2. review
    if (v.stage === 1) return true;                              // 3. Day 1
    if (v.stageStartDate > t) return false;                      // 4. locked stage
    return v.rounds < ROUNDS_PER_STAGE || v.stageDoneDate !== t;  // 5.
  }

  function lockedToday(v, today) {
    const t = today || todayStr();
    if (v.completed) return null;
    if (v.stage === 1) return null;
    if (v.stageStartDate > t) return 'unlocks';
    if (v.rounds >= ROUNDS_PER_STAGE && v.stageDoneDate === t) return 'stageComplete';
    return null;
  }

  // -------------------------------------------------- lazy advancement
  /** Mutates v in place; returns true when anything changed. */
  function advanceIfDue(v, today) {
    const t = today || todayStr();
    if (v.completed) return false;
    if (!(v.rounds >= ROUNDS_PER_STAGE)) return false;
    if (!v.stageDoneDate || !(v.stageDoneDate < t)) return false;
    if (v.stage >= STAGES_TOTAL) {
      v.completed = true;
      v.completedAt = t;
    } else {
      v.stage += 1;
      v.rounds = 0;
      v.stageStartDate = t;
      v.stageDoneDate = null;
    }
    v.pool = [];
    v.used = [];
    v.poolStage = null;
    return true;
  }

  // -------------------------------------------------------- status label
  function statusLabel(v, today) {
    const t = today || todayStr();
    const pct = stageHiddenPct(v.stage);
    if (v.skippedDate === t) return 'Skipped today — back tomorrow';
    if (v.completed) {
      return v.lastReviewDate === t
        ? 'Memorized — reviewed today'
        : 'Memorized — daily review due';
    }
    if (v.stage === 1) return 'Day 1 — read the verse';
    if (v.stageStartDate > t) {
      return 'Stage ' + v.stage + ' · ' + pct + '% hidden · unlocks tomorrow';
    }
    if (v.rounds >= ROUNDS_PER_STAGE && v.stageDoneDate === t) {
      return v.stage >= STAGES_TOTAL
        ? 'Verse complete — daily review starts tomorrow'
        : 'Stage ' + v.stage + ' complete — next stage unlocks tomorrow';
    }
    return 'Stage ' + v.stage + ' · ' + pct + '% hidden · round ' + (v.rounds + 1) + '/5';
  }

  // --------------------------------------------------------- round plans
  function shuffle(arr, rng) {
    const rand = rng || Math.random;
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      const tmp = a[i]; a[i] = a[j]; a[j] = tmp;
    }
    return a;
  }

  function range(n) { const a = []; for (let i = 0; i < n; i++) a.push(i); return a; }

  function planIsValid(v, stage, hideableCount) {
    if (v.poolStage !== stage) return false;
    if (!Array.isArray(v.pool)) return false;
    if (!Array.isArray(v.used)) return false;
    for (let i = 0; i < v.pool.length; i++) {
      const x = v.pool[i];
      if (!Number.isInteger(x) || x < 0 || x >= hideableCount) return false;
    }
    for (let i = 0; i < v.used.length; i++) {
      const x = v.used[i];
      if (!Number.isInteger(x) || x < 0 || x >= hideableCount) return false;
    }
    // pool and used must be disjoint
    const seen = Object.create(null);
    for (let i = 0; i < v.used.length; i++) {
      if (seen[v.used[i]]) return false;
      seen[v.used[i]] = true;
    }
    for (let i = 0; i < v.pool.length; i++) {
      if (seen[v.pool[i]]) return false;
    }
    return true;
  }

  /**
   * Ensure v carries a valid round plan for `stage`.
   * Refill rule: shuffle unused indices first; previously-used indices come
   * back only when nothing unused remains (and then `used` resets).
   */
  function ensurePlan(v, stage, hideableCount, rng) {
    if (planIsValid(v, stage, hideableCount)) return v;
    const all = range(hideableCount);
    const usedSet = Object.create(null);
    (Array.isArray(v.used) ? v.used : []).forEach(function (i) {
      if (Number.isInteger(i) && i >= 0 && i < hideableCount) usedSet[i] = true;
    });
    const unused = all.filter(function (i) { return !usedSet[i]; });
    v.used = all.filter(function (i) { return usedSet[i]; });
    if (unused.length) {
      v.pool = shuffle(unused, rng);
    } else {
      v.pool = shuffle(all, rng);
      v.used = [];
    }
    v.poolStage = stage;
    return v;
  }

  /**
   * Draw the hidden-token indices for the next stage-mode round.
   * Pops from the persisted plan (refilling per the rules) and returns them.
   * The popped indices leave `v.pool` immediately; they join `v.used` only
   * when the round completes (commitRound), or return to the pool when the
   * round is discarded (discardRound) — so nothing is lost mid-round.
   */
  function drawRound(v, stage, hideableCount, rng) {
    ensurePlan(v, stage, hideableCount, rng);
    const pct = stagePercent(stage);
    const want = Math.max(1, Math.ceil(pct * hideableCount));
    // Refill while the pool cannot supply the advertised share.
    let guard = 0;
    while (v.pool.length < want && guard++ < 4) {
      const inPool = Object.create(null);
      v.pool.forEach(function (i) { inPool[i] = true; });
      const inUsed = Object.create(null);
      v.used.forEach(function (i) { inUsed[i] = true; });
      const unused = range(hideableCount).filter(function (i) { return !inUsed[i] && !inPool[i]; });
      if (unused.length) {
        v.pool = v.pool.concat(shuffle(unused, rng));
      } else {
        // Nothing unused remains — re-offer previously-hidden words.
        v.pool = shuffle(range(hideableCount), rng);
        v.used = [];
      }
    }
    const drawn = v.pool.splice(0, Math.min(want, v.pool.length));
    return drawn;
  }

  /** Round completed correctly: move the drawn indices into `used`. */
  function commitRound(v, drawn) {
    if (!Array.isArray(v.used)) v.used = [];
    drawn.forEach(function (i) { if (v.used.indexOf(i) < 0) v.used.push(i); });
    // Drop them from the pool if still present (defensive).
    if (Array.isArray(v.pool)) {
      v.pool = v.pool.filter(function (i) { return drawn.indexOf(i) < 0; });
    }
  }

  /** Round abandoned mid-way: return its words to the pool (nothing lost). */
  function discardRound(v, drawn) {
    if (!Array.isArray(v.pool)) v.pool = [];
    drawn.forEach(function (i) { if (v.pool.indexOf(i) < 0) v.pool.unshift(i); });
  }

  /**
   * Extra practice: an ephemeral hidden set that never touches the plan.
   * Hides `stagePercent(stage)` of the words (or all, for review-like extras).
   */
  function extraHidden(stage, hideableCount, rng) {
    const all = hideableIndicesCount(hideableCount);
    if (!all.length) return [];
    const pct = stage >= STAGES_TOTAL ? 1 : Math.max(stagePercent(stage), 1 / Math.max(1, all.length));
    const want = Math.min(all.length, Math.max(1, Math.ceil(pct * hideableCount)));
    return shuffle(all, rng).slice(0, want).sort(function (a, b) { return a - b; });
  }

  function hideableIndicesCount(n) { return range(n); }

  // ------------------------------------------------------- reference search
  const BOOK_ALIAS = {
    'psalms': 'ps', 'psalm': 'ps', 'psa': 'ps', 'ps': 'ps',
    'song': 'song', 'songs': 'song', 'ss': 'song', 'sos': 'song',
    'canticles': 'song', 'cth': 'song',
    'proverbs': 'prov', 'prov': 'prov',
    'eccl': 'eccl', 'ecclesiastes': 'eccl',
    'matt': 'matt', 'matthew': 'matt', 'mat': 'matt',
    '1cor': '1cor', '1co': '1cor', 'icor': '1cor',
    '2cor': '2cor', '2co': '2cor', 'icor2': '2cor',
    '1john': '1john', '1jn': '1john', 'ijhn': '1john',
    '2john': '2john', '2jn': '2john',
    '3john': '3john', '3jn': '3john',
    '1pet': '1pet', '1pe': '1pet', 'ipet': '1pet',
    '2pet': '2pet', '2pe': '2pet',
    '1sam': '1sam', '1sa': '1sam', 'isam': '1sam',
    '2sam': '2sam', '2sa': '2sam',
    '1kgs': '1kgs', '1ki': '1kgs', 'ikgs': '1kgs',
    '2kgs': '2kgs', '2ki': '2kgs',
    '1chr': '1chr', '1ch': '1chr',
    '2chr': '2chr', '2ch': '2chr',
    'ezek': 'ezek', 'ezekiel': 'ezek', 'ezk': 'ezek',
    'dan': 'dan', 'daniel': 'dan',
    'hos': 'hos', 'hosea': 'hos',
    'joel': 'joel',
    'amos': 'amos', 'amoi': 'amos',
    'jonah': 'jonah', 'jon': 'jonah', 'jnh': 'jonah',
    'micah': 'mic', 'mic': 'mic',
    'nahum': 'nahum', 'nah': 'nahum',
    'habakkuk': 'hab', 'hab': 'hab',
    'zephaniah': 'zeph', 'zeph': 'zeph', 'zep': 'zeph',
    'haggai': 'hagg', 'hag': 'hagg',
    'zech': 'zech', 'zechariah': 'zech', 'zec': 'zech',
    'malachi': 'mal', 'mal': 'mal',
    'philem': 'philem', 'phlm': 'philem', 'philmon': 'philem',
    'jas': 'jas', 'james': 'jas', 'jas': 'jas',
    'rev': 'rev', 'revelation': 'rev', 'apocalypse': 'rev',
  };

  function normBookKey(s) {
    return String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  }

  /**
   * Parse a free-form reference. Handles:
   *   "John 3:16", "john 3 16", "John3:16", "Psalm 23:1-4", "Romans 8",
   *   "1 Samuel 2:5", "Psalm 119:33-40", "jude 1".
   * Returns { abbrev, chapter, verseFrom, verseTo, chapterOnly } or throws Error(msg).
   */
  function parseReference(input) {
    const raw = String(input == null ? '' : input).trim();
    if (!raw) throw new Error('Type a reference like "John 3:16".');
    let m;
    // 1) colon form: "Book C:V" or "Book C:V1-V2" (book may contain digits)
    m = /^(.*?)\s*(\d+)\s*:\s*(\d+)\s*(?:[-\u2013]\s*(\d+)\s*)?$/.exec(raw);
    let chapter = null, verseFrom = null, verseTo = null;
    if (m) {
      chapter = parseInt(m[2], 10);
      verseFrom = parseInt(m[3], 10);
      verseTo = m[4] ? parseInt(m[4], 10) : null;
    } else {
      // 2) space form with verse: "Book C V" or "Book C V1-V2"
      m = /^(.*?)\s+(\d+)\s+(\d+)\s*(?:[-\u2013]\s*(\d+)\s*)?$/.exec(raw);
      if (m) {
        chapter = parseInt(m[2], 10);
        verseFrom = parseInt(m[3], 10);
        verseTo = m[4] ? parseInt(m[4], 10) : null;
      } else {
        // 3) "Book C V to V2" word range
        m = /^(.*?)\s+(\d+)\s+(\d+)\s+to\s+(\d+)\s*$/i.exec(raw);
        if (m) {
          chapter = parseInt(m[2], 10);
          verseFrom = parseInt(m[3], 10);
          verseTo = parseInt(m[4], 10);
        } else {
          // 4) chapter only: "Book C"
          m = /^(.*?)\s+(\d+)\s*$/.exec(raw);
          if (m) {
            chapter = parseInt(m[2], 10);
          } else {
            throw new Error('Couldn\u2019t read that reference. Try "John 3:16" or "Romans 8".');
          }
        }
      }
    }
    const bookQuery = String(m[1]).trim();
    if (!bookQuery) throw new Error('Missing book name \u2014 try "John 3:16".');
    if (!Number.isFinite(chapter) || chapter < 1) throw new Error('Chapter must be a positive number.');
    const abbrev = findBookAbbrev(bookQuery);
    if (!abbrev) throw new Error('Unknown book \u201C' + bookQuery + '\u201D.');
    const books = allBooks('bsb');
    const book = books.filter(function (b) { return b.abbrev === abbrev; })[0];
    const chapCount = book ? book.chapters.length : 1;
    if (chapter > chapCount) {
      throw new Error(book.name + ' has only ' + chapCount + ' chapter' + (chapCount === 1 ? '' : 's') + '.');
    }
    if (verseFrom != null && verseFrom < 1) throw new Error('Verse must be 1 or greater.');
    if (verseTo != null && verseFrom != null && verseTo < verseFrom) {
      throw new Error('The verse range ends before it starts.');
    }
    return {
      abbrev: abbrev,
      chapter: chapter,
      verseFrom: verseFrom == null ? 1 : verseFrom,
      verseTo: verseTo == null ? (verseFrom == null ? null : verseTo) : verseTo,
      chapterOnly: verseFrom == null,
    };
  }

  /** Match a book by name or abbreviation, prefix-matching on either side. */
  function findBookAbbrev(query) {
    const q = normBookKey(query);
    if (!q) return null;
    const alias = BOOK_ALIAS[q];
    if (alias) return alias;
    const books = allBooks('bsb');
    if (!books.length) return null;
    // 1) exact abbreviation, 2) exact normalized name, 3) name/abbrev prefix
    // (query prefixes candidate OR candidate prefixes query).
    let best = null, bestScore = -1;
    for (let i = 0; i < books.length; i++) {
      const b = books[i];
      const a = normBookKey(b.abbrev);
      const n = normBookKey(b.name);
      let score = 0;
      if (a === q) score = 100;
      else if (n === q) score = 99;
      else if (n.indexOf(q) === 0) score = 80 - i * 0.01;
      else if (a.indexOf(q) === 0) score = 70 - i * 0.01;
      else if (q.indexOf(n) === 0 && n.length >= 3) score = 60 - i * 0.01;
      else if (q.indexOf(a) === 0 && a.length >= 2) score = 50 - i * 0.01;
      if (score > bestScore) { bestScore = score; best = b.abbrev; }
    }
    return bestScore >= 50 ? best : null;
  }

  /**
   * Expand a parsed reference into concrete verse numbers that exist and are
   * non-empty. Returns { verses: [n...], skipped: [n...] } for one translation.
   */
  function expandReference(parsed, tr) {
    const book = getBook(tr, parsed.abbrev);
    if (!book) return { verses: [], skipped: [] };
    const ch = book.chapters[parsed.chapter - 1] || [];
    const from = parsed.verseFrom, to = parsed.chapterOnly ? ch.length : (parsed.verseTo == null ? parsed.verseFrom : parsed.verseTo);
    const verses = [], skipped = [];
    for (let v = from; v <= to && v <= ch.length; v++) {
      if (verseText(tr, parsed.abbrev, parsed.chapter, v) !== '') verses.push(v);
      else skipped.push(v);
    }
    return { verses: verses, skipped: skipped };
  }

  // ---------------------------------------------------------- verse record
  function newVerseRecord(tr, abbrev, chapter, verse, now) {
    const t = now || todayStr();
    return {
      id: verseId(tr, abbrev, chapter, verse),
      translation: tr,
      abbrev: abbrev,
      chapter: chapter,
      verse: verse,
      addedAt: Date.now(),
      stage: 1,
      rounds: 0,
      stageStartDate: t,
      stageDoneDate: null,
      completed: false,
      completedAt: null,
      lastReviewDate: null,
      skippedDate: null,
      pool: [],
      used: [],
      poolStage: null,
    };
  }

  function defaultSettings() {
    return {
      theme: 'system',        // system | light | dark | amoled
      palette: 'sanguine',    // sanguine (blood) | lapis (blue)
      textSize: 'normal',     // small | normal | large
      notifEnabled: true,
      notifHour: 7,
      notifMin: 0,
      lastNotifiedDate: null,
      firstRun: true,
      // personalization: remember where the user was
      lastAddTr: 'bsb',
      lastBrowseTr: 'bsb',
      lastBrowseBook: 'john',
      lastBrowseChapter: 1,
      // personalization: streak of consecutive practice days
      streak: 0,
      lastPracticeDay: null,
    };
  }

  function defaultState() {
    return { verses: {}, settings: defaultSettings() };
  }

  /** Sanitize a loaded verse record; never throws on garbage/unknown abbrevs. */
  function sanitizeVerse(rec) {
    if (!rec || typeof rec !== 'object') return null;
    const tr = TRANSLATIONS.indexOf(rec.translation) >= 0 ? rec.translation : 'bsb';
    const abbrev = typeof rec.abbrev === 'string' ? rec.abbrev : null;
    const ch = parseInt(rec.chapter, 10), v = parseInt(rec.verse, 10);
    if (!abbrev || !Number.isFinite(ch) || ch < 1 || !Number.isFinite(v) || v < 1) return null;
    const out = {
      id: typeof rec.id === 'string' && rec.id ? rec.id : verseId(tr, abbrev, ch, v),
      translation: tr,
      abbrev: abbrev,
      chapter: ch,
      verse: v,
      addedAt: Number.isFinite(+rec.addedAt) ? +rec.addedAt : Date.now(),
      stage: Math.min(STAGES_TOTAL, Math.max(1, parseInt(rec.stage, 10) || 1)),
      rounds: Math.min(ROUNDS_PER_STAGE, Math.max(0, parseInt(rec.rounds, 10) || 0)),
      stageStartDate: isDateStr(rec.stageStartDate) ? rec.stageStartDate : todayStr(),
      stageDoneDate: isDateStr(rec.stageDoneDate) ? rec.stageDoneDate : null,
      completed: !!rec.completed,
      completedAt: isDateStr(rec.completedAt) ? rec.completedAt : null,
      lastReviewDate: isDateStr(rec.lastReviewDate) ? rec.lastReviewDate : null,
      skippedDate: isDateStr(rec.skippedDate) ? rec.skippedDate : null,
      pool: Array.isArray(rec.pool) ? rec.pool.filter(function (i) { return Number.isInteger(i) && i >= 0; }) : [],
      used: Array.isArray(rec.used) ? rec.used.filter(function (i) { return Number.isInteger(i) && i >= 0; }) : [],
      poolStage: Number.isInteger(rec.poolStage) ? rec.poolStage : null,
    };
    return out;
  }

  function sanitizeSettings(s) {
    const d = defaultSettings();
    if (!s || typeof s !== 'object') return d;
    const out = {
      theme: ['system', 'light', 'dark', 'amoled'].indexOf(s.theme) >= 0 ? s.theme : d.theme,
      palette: ['sanguine', 'lapis'].indexOf(s.palette) >= 0 ? s.palette : d.palette,
      textSize: ['small', 'normal', 'large'].indexOf(s.textSize) >= 0 ? s.textSize : d.textSize,
      notifEnabled: s.notifEnabled === undefined ? d.notifEnabled : !!s.notifEnabled,
      notifHour: clampInt(s.notifHour, 0, 23, d.notifHour),
      notifMin: clampInt(s.notifMin, 0, 59, d.notifMin),
      lastNotifiedDate: isDateStr(s.lastNotifiedDate) ? s.lastNotifiedDate : null,
      firstRun: s.firstRun === undefined ? d.firstRun : !!s.firstRun,
      lastAddTr: TRANSLATIONS.indexOf(s.lastAddTr) >= 0 ? s.lastAddTr : d.lastAddTr,
      lastBrowseTr: TRANSLATIONS.indexOf(s.lastBrowseTr) >= 0 ? s.lastBrowseTr : d.lastBrowseTr,
      lastBrowseBook: typeof s.lastBrowseBook === 'string' && s.lastBrowseBook ? s.lastBrowseBook : d.lastBrowseBook,
      lastBrowseChapter: clampInt(s.lastBrowseChapter, 1, 150, d.lastBrowseChapter),
      streak: clampInt(s.streak, 0, 1000000, 0),
      lastPracticeDay: isDateStr(s.lastPracticeDay) ? s.lastPracticeDay : null,
    };
    return out;
  }

  /**
   * Records a practice day for streak tracking (personalization).
   * Mutates `settings`; returns true when a new day was recorded
   * (i.e. the streak changed). Same-day repeats are no-ops.
   */
  function recordPracticeDay(settings, todayArg) {
    if (!settings || typeof settings !== 'object') return false;
    var t = todayArg || todayStr();
    if (!isDateStr(t)) return false;
    if (settings.lastPracticeDay === t) return false;
    var cur = Number.isInteger(settings.streak) && settings.streak >= 0 ? settings.streak : 0;
    settings.streak = settings.lastPracticeDay === addDays(t, -1) ? cur + 1 : 1;
    settings.lastPracticeDay = t;
    return true;
  }

  function clampInt(x, lo, hi, fallback) {
    const n = parseInt(x, 10);
    if (!Number.isFinite(n)) return fallback;
    return Math.min(hi, Math.max(lo, n));
  }

  /** Load state from a Storage-like object; corrupted/missing → fresh state. */
  function loadState(storage) {
    let text = null;
    try { text = storage && storage.getItem ? storage.getItem(STORAGE_KEY) : null; } catch (e) { text = null; }
    if (!text) return defaultState();
    let parsed;
    try { parsed = JSON.parse(text); } catch (e) { return defaultState(); }
    if (!parsed || typeof parsed !== 'object') return defaultState();
    const verses = {};
    const src = parsed.verses && typeof parsed.verses === 'object' ? parsed.verses : {};
    Object.keys(src).forEach(function (k) {
      const rec = sanitizeVerse(src[k]);
      if (rec) verses[rec.id] = rec;
    });
    return { verses: verses, settings: sanitizeSettings(parsed.settings) };
  }

  /** Save state; returns { ok: boolean } (false → storage full/blocked). */
  function saveState(storage, state) {
    try {
      if (!storage || !storage.setItem) return { ok: false };
      storage.setItem(STORAGE_KEY, JSON.stringify(state));
      return { ok: true };
    } catch (e) {
      return { ok: false };
    }
  }

  /**
   * Serializes state into a portable, versioned backup string (pretty-printed
   * so a human can read what they are keeping). Envelope: { app, format,
   * exportedAt, state:{verses,settings} }.
   */
  function exportState(state) {
    const src = (state && typeof state === 'object') ? state : {};
    const verses = (src.verses && typeof src.verses === 'object') ? src.verses : {};
    const settings = (src.settings && typeof src.settings === 'object') ? src.settings : defaultSettings();
    return JSON.stringify({
      app: 'verse-memorizer',
      format: 1,
      exportedAt: new Date().toISOString(),
      state: { verses: verses, settings: settings }
    }, null, 1);
  }

  /**
   * Parses an exported backup string (envelope or a raw {verses,settings}
   * object) and sanitizes it through the same path as loadState — unknown
   * keys drop, broken verse records are skipped, settings are whitelisted.
   * Returns { ok:true, state, count } or { ok:false, error }.
   */
  function importState(text) {
    if (typeof text !== 'string' || !text.trim()) {
      return { ok: false, error: 'Nothing to import — paste the exported backup text first.' };
    }
    let parsed;
    try { parsed = JSON.parse(text); } catch (e) {
      return { ok: false, error: 'That isn\u2019t valid JSON — make sure the whole backup was copied.' };
    }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { ok: false, error: 'That isn\u2019t a Verse Memorizer backup.' };
    }
    const src = (parsed.state && typeof parsed.state === 'object' && !Array.isArray(parsed.state))
      ? parsed.state : parsed;
    if (!src.verses || typeof src.verses !== 'object' || Array.isArray(src.verses)) {
      return { ok: false, error: 'No verse list found in that backup.' };
    }
    // A hand-edited backup may keep the "bsb:john:3:16" key while dropping
    // the coordinates from the record — read them back from the key so the
    // import survives the edit. Records that carry their own coordinates are
    // left untouched; unparseable keys keep failing loudly as before.
    var verses = {};
    var srcKeys = Object.keys(src.verses);
    for (var ki = 0; ki < srcKeys.length; ki++) {
      var key = srcKeys[ki], rec = src.verses[key];
      var m = /^(bsb|web):([a-z0-9.]+):(\d+):(\d+)$/.exec(key);
      if (rec && typeof rec === 'object' && m && typeof rec.abbrev !== 'string') {
        var filled = {};
        for (var fk in rec) if (Object.prototype.hasOwnProperty.call(rec, fk)) filled[fk] = rec[fk];
        filled.translation = m[1]; filled.abbrev = m[2];
        filled.chapter = +m[3]; filled.verse = +m[4];
        rec = filled;
      }
      verses[key] = rec;
    }
    const st = loadState({
      getItem: function () {
        return JSON.stringify({ verses: verses, settings: src.settings });
      }
    });
    const count = Object.keys(st.verses).length;
    const rawCount = Object.keys(src.verses).length;
    if (rawCount > 0 && count === 0) {
      return { ok: false, error: 'Every verse in that backup was unreadable.' };
    }
    return { ok: true, state: st, count: count };
  }

  // ----------------------------------------------------------------- export
  return {
    STAGES_TOTAL: STAGES_TOTAL,
    ROUNDS_PER_STAGE: ROUNDS_PER_STAGE,
    STORAGE_KEY: STORAGE_KEY,
    ABBREVS: ABBREVS,
    // dates
    todayStr: todayStr, parseDate: parseDate, addDays: addDays, tomorrow: tomorrow, isDateStr: isDateStr,
    // bible
    getBook: getBook, allBooks: allBooks, verseText: verseText, refLabel: refLabel,
    verseId: verseId, verseExists: verseExists,
    // language
    normalizeWord: normalizeWord, tokenize: tokenize, hideableIndices: hideableIndices,
    // stages & gating
    stagePercent: stagePercent, stageHiddenPct: stageHiddenPct, verseProgressPct: verseProgressPct,
    dueToday: dueToday, lockedToday: lockedToday, advanceIfDue: advanceIfDue, statusLabel: statusLabel,
    // plans
    shuffle: shuffle, ensurePlan: ensurePlan, drawRound: drawRound, commitRound: commitRound,
    discardRound: discardRound, extraHidden: extraHidden, planIsValid: planIsValid,
    // search
    parseReference: parseReference, findBookAbbrev: findBookAbbrev, expandReference: expandReference,
    // state
    newVerseRecord: newVerseRecord, defaultState: defaultState, defaultSettings: defaultSettings,
    sanitizeVerse: sanitizeVerse, sanitizeSettings: sanitizeSettings,
    loadState: loadState, saveState: saveState,
    // backup
    exportState: exportState, importState: importState,
    // personalization
    recordPracticeDay: recordPracticeDay,
  };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = VMCore;
if (typeof window !== 'undefined') window.VMCore = VMCore;
