/* Your verses: loading, saving, and the questions every screen asks about them. */

// IDEAS comes from src/ideas.json, with the text of each verse added by the build.
const THEMES = Object.entries(IDEAS.themes).map(([name, refs]) => ({
  name,
  refs: refs.split(' ').map(r => { const [book, chapter, v] = r.split(':'), [from, to] = v.split('-').map(Number); return { book, chapter: +chapter, from, to: to || from }; }),
}));
const FAMOUS = new Set(THEMES.flatMap(t => t.refs.flatMap(r => Array.from({ length: r.to - r.from + 1 }, (_, i) => `${r.book}:${r.chapter}:${r.from + i}`))));

const store = (() => { try { const s = localStorage; s.getItem(''); return s; } catch { return null; } })();
// The Android app keeps a second copy on disk. If the system closed the app
// before the browser part had finished writing, that copy is the newer one.
try {
  const kept = window.VMHost?.kept?.(), at = text => { try { return JSON.parse(text).rev || 0; } catch { return -1; } };
  if (kept && at(kept) > at(store.getItem(Core.KEY))) store.setItem(Core.KEY, kept);
} catch { /* the browser's copy will do */ }
const loaded = Core.load(store);
let state = loaded.state;
Core.configure(state.settings);

const today = () => Core.dayOf();
const verses = () => Object.values(state.verses);
let warned = false;
function save() {
  const ok = Core.save(store, state);
  if (!ok && !warned) toast('Your progress couldn’t be saved. This device’s storage is full or blocked.', { stay: 8000 });
  warned = !ok;
  Host.sync();
}
/** Take in a whole new state: a restored backup, or changes from another tab. */
function adopt(next) {
  next.rev = Math.max(next.rev, state.rev); // still the latest, wherever it came from
  state = next;
  Core.configure(state.settings);
  Theme.apply(state.settings);
}

// ---------------------------------------------------------------- text of saved verses
// Kept beside the state so Home can draw before the Bible itself has loaded.
const Texts = (() => {
  const KEY = 'vm_texts_v5';
  let cache = {};
  try { cache = JSON.parse(store.getItem(KEY)) || {}; } catch { /* rebuilt below */ }
  const ready = () => document.readyState !== 'loading'; // the books are the last thing in the page
  let timer;
  return {
    of(v) {
      if (cache[v.id] || IDEAS.text[v.id]) return cache[v.id] || IDEAS.text[v.id];
      if (!ready()) return '';
      const text = Bible.passageText(v);
      cache[v.id] = text;
      clearTimeout(timer);
      timer = setTimeout(() => {
        for (const id in cache) if (!state.verses[id]) delete cache[id];
        try { store.setItem(KEY, JSON.stringify(cache)); } catch { /* only a speed-up */ }
      }, 400);
      return text;
    },
    complete: () => ready() || verses().every(v => cache[v.id]),
  };
})();
const words = v => Core.tokenize(Texts.of(v)).length;

// ---------------------------------------------------------------- the day's work
function catchUp() {
  const t = today();
  let moved = false;
  for (const v of verses()) moved = Core.advance(v, t) || moved;
  if (moved) save();
}

function agenda() {
  catchUp();
  const t = today(), all = verses();
  const order = v => (v.rounds > 0 && v.stage > 1 && !v.completed) || v.open ? 0 : v.completed ? 3 : v.stage === 1 ? 2 : 1;
  const due = all.filter(v => Core.due(v, t)).sort((a, b) => order(a) - order(b) || a.addedAt - b.addedAt);
  return {
    due,
    skipped: all.filter(v => v.skippedDate === t && !due.includes(v)),
    resting: all.filter(v => !due.includes(v) && v.skippedDate !== t),
    minutes: Math.max(1, Math.round(due.reduce((s, v) => s + Core.seconds(v, words(v)), 0) / 60)),
    tomorrow: all.filter(v => Core.dueOn(v, Core.addDays(t, 1))).length,
  };
}

const DAYNAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
function dayName(day) {
  const n = Core.daysBetween(today(), day);
  if (n <= 0) return 'today';
  if (n === 1) return 'tomorrow';
  if (n < 7) return DAYNAMES[Core.parseDay(day).getDay()];
  return Core.parseDay(day).toLocaleDateString(undefined, { month: 'long', day: 'numeric' });
}
const percent = stage => Math.round(Core.hiddenShare(stage) * 100);
const goneCount = (v, stage) => Math.ceil(Core.hiddenShare(stage) * words(v) - 1e-9);
/** "2 words go missing", "every word goes missing" */
const missing = (v, stage) => (stage >= Core.STAGES ? 'every word goes missing' : `${plural(goneCount(v, stage), 'word goes', 'words go')} missing`);

/** Where a verse stands, short for lists and long for its own page. */
function standing(v) {
  const t = today(), day = Core.dayNumber(v), total = Core.daysTotal(), R = Core.roundsPerDay();
  if (v.skippedDate === t) return { short: 'Skipped', long: 'Skipped today. It picks up right here tomorrow.' };
  if (v.completed) {
    if (Core.due(v, t)) return { now: true, short: 'Review', long: 'Known by heart, and ready for a review.' };
    const next = v.nextReview || Core.addDays(t, 1);
    return { short: dayName(next)[0].toUpperCase() + dayName(next).slice(1), long: `Known by heart. Next review ${dayName(next)}.` };
  }
  if (Core.memorized(v)) return { short: 'By heart', long: 'You know this one by heart. Reviews start tomorrow.' };
  if (v.stage === 1) return { now: true, short: 'Read', long: `Day 1 of ${total}. Read it through to begin.` };
  if (Core.finishedToday(v, t)) return { short: 'Done', long: `Done for today. Tomorrow, ${missing(v, Core.nextStage(v.stage))}.` };
  if (v.stageStartDate > t) return { short: 'Tomorrow', long: `Read today. Tomorrow, ${missing(v, v.stage)}.` };
  const part = v.rounds ? `${v.rounds} of ${R}` : `Day ${day}`;
  return { now: true, short: part, long: `Day ${day} of ${total}. ${v.stage >= Core.STAGES ? 'Every word is hidden' : `${plural(goneCount(v, v.stage), 'word is', 'words are')} hidden each round`}${v.rounds ? `, with ${plural(R - v.rounds, 'round')} to go` : ''}.` };
}

/** The day this verse should be known by heart, practicing daily. */
function finishDay(v) {
  if (Core.memorized(v)) return null;
  const t = today(), left = Core.daysTotal() - Core.dayNumber(v);
  const start = v.stage > 1 && v.stageStartDate > t ? v.stageStartDate : t;
  return Core.addDays(start, left);
}

// ---------------------------------------------------------------- adding and removing
function addVerse(tr, book, chapter, from, to, tag) {
  const id = Core.verseId(tr, book, chapter, from, to);
  if (state.verses[id]) return null;
  const v = Core.newVerse(tr, book, chapter, from, to, today(), Date.now() + Math.random());
  if (tag) v.tags = [tag];
  state.verses[id] = v;
  return v;
}
/** Say what was added and offer the obvious next step. */
function announce(added, already = 0) {
  if (!added.length) return toast(already === 1 ? 'That one’s already in your verses.' : 'Those are already in your verses.');
  save();
  toast(`${added.length === 1 ? Bible.name(added[0]) : plural(added.length, 'verse')} added.`, { undo: () => startPractice(added.map(v => v.id)), label: 'Start now' });
}
function removeVerse(id) {
  const v = state.verses[id];
  delete state.verses[id];
  save();
  toast(`${Bible.name(v)} deleted.`, { undo: () => { state.verses[id] = v; save(); Nav.refresh(); } });
}

/** An initial for a verse: its first letter, painted as far as it's been learned. */
function initial(v, opts = {}) {
  const letter = (/[\p{L}\p{N}]/u.exec(Texts.of(v)) || ['·'])[0].toUpperCase();
  const own = state.settings.initials === 'books' && Bible.find(v.abbrev) ? pigmentFor(Initials.groupOf(Bible.find(v.abbrev).index)) : null;
  return raw(Initials.svg(v.id, letter, opts.share ?? Core.progress(v), { ...opts, own }));
}
const groupPaint = {};
function pigmentFor(group) {
  const mode = document.documentElement.dataset.mode;
  return (groupPaint[mode + group[1]] ??= Theme.tokens(group[2], mode));
}
