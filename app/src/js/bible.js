/* The Bible text. Each book is stored compressed inside the page and unpacked
   the first time it's needed, so opening the app never reads 31,000 verses. */
const Bible = (() => {
  'use strict';

  let books = [], byId = {}, lines = null, source = () => [];
  const open = new Map(); // unpacked books, most recent last
  const KEEP = 10;

  function attach(meta, getLines) {
    books = meta.map(([id, name, chapters], index) => ({ id, name, chapters, index }));
    byId = Object.fromEntries(books.map(b => [b.id, b]));
    source = getLines;
    lines = null;
    open.clear();
    index = {};
  }

  function unpack(tr, i) {
    lines ??= source();
    const line = lines[(tr === 'web' ? 66 : 0) + i] || '';
    const cut = line.indexOf(':'), bin = atob(line.slice(cut + 1)), bytes = new Uint8Array(bin.length);
    for (let k = 0; k < bin.length; k++) bytes[k] = bin.charCodeAt(k);
    return new TextDecoder('windows-1252').decode(inflate(bytes, +line.slice(0, cut)));
  }

  /** Chapters of one book: an array of arrays of verse text. */
  function book(tr, id) {
    const key = tr + id;
    let chapters = open.get(key);
    if (chapters) open.delete(key);
    else {
      if (!byId[id]) return [];
      chapters = unpack(tr, byId[id].index).split('\f').map(c => c.split('\n'));
      if (open.size >= KEEP) open.delete(open.keys().next().value);
    }
    open.set(key, chapters);
    return chapters;
  }

  const verse = (tr, id, chapter, n) => book(tr, id)[chapter - 1]?.[n - 1] || '';

  /** The verses in a range that exist. Some are folded into a neighbour in one translation. */
  function range(tr, id, chapter, from, to) {
    const out = [];
    for (let n = from; n <= (to || from); n++) {
      const text = verse(tr, id, chapter, n);
      if (text) out.push({ n, text });
    }
    return out;
  }
  const passage = v => range(v.translation, v.abbrev, v.chapter, v.verse, v.verseEnd);
  const passageText = v => passage(v).map(x => x.text).join(' ');
  const name = v => (byId[v.abbrev] ? Core.label(byId[v.abbrev], v.chapter, v.verse, v.verseEnd) : `${v.abbrev} ${v.chapter}:${v.verse}`);

  // ---------------------------------------------------------------- phrase search
  const plain = s => s.toLowerCase().replace(/['’‘]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
  let index = {}; // tr → [{ text, starts }] for each book

  function indexBook(tr, i) {
    const list = (index[tr] ??= []);
    if (list[i]) return list[i];
    const starts = [], parts = [];
    let at = 0;
    for (const v of unpack(tr, i).split(/[\n\f]/)) {
      const p = ' ' + plain(v) + ' ';
      starts.push(at);
      parts.push(p);
      at += p.length + 1;
    }
    return (list[i] = { text: parts.join('\n'), starts });
  }
  function locate(i, flat) {
    let c = 0;
    for (const ch = books[i].chapters; flat >= ch[c]; c++) flat -= ch[c];
    return { book: books[i], chapter: c + 1, verse: flat + 1 };
  }
  function verseAt(starts, pos) {
    let lo = 0, hi = starts.length - 1;
    while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (starts[mid] <= pos) lo = mid; else hi = mid - 1; }
    return lo;
  }

  /** Find a remembered phrase. Exact wording first, then verses holding all
   *  the words in any order. Yields between books so typing stays smooth. */
  async function search(tr, query, { limit = 40, known = new Set(), cancelled = () => false, pause = () => new Promise(r => setTimeout(r)) } = {}) {
    const q = plain(query), words = [...new Set(q.split(' ').filter(Boolean))].sort((a, b) => b.length - a.length);
    if (q.length < 3) return { hits: [], total: 0 };
    const exact = [], loose = [];
    let clock = performance.now();
    for (let i = 0; i < books.length; i++) {
      if (performance.now() - clock > 12) {
        await pause();
        if (cancelled()) return null;
        clock = performance.now();
      }
      const { text, starts } = indexBook(tr, i);
      const seen = new Set();
      for (let p = text.indexOf(' ' + q); p >= 0; p = text.indexOf(' ' + q, p + 1)) {
        const f = verseAt(starts, p);
        if (!seen.has(f)) { seen.add(f); exact.push([i, f]); }
      }
      if (words.length < 2) continue;
      for (let p = text.indexOf(' ' + words[0]); p >= 0; p = text.indexOf(' ' + words[0], p + 1)) {
        const f = verseAt(starts, p);
        if (seen.has(f)) continue;
        seen.add(f);
        const v = text.slice(starts[f], starts[f + 1] ?? text.length);
        if (words.every(w => v.includes(' ' + w))) loose.push([i, f]);
      }
    }
    const place = list => list.map(([i, f]) => locate(i, f));
    const famous = h => known.has(`${h.book.id}:${h.chapter}:${h.verse}`);
    const rank = list => [...list.filter(famous), ...list.filter(h => !famous(h))];
    const all = [...rank(place(exact)), ...rank(place(loose))];
    return { hits: all.slice(0, limit), total: all.length, exact: exact.length };
  }

  /** Words used in a book, for telling a typo from a different word. */
  const vocab = new Map();
  const gather = (set, chapters) => { for (const w of new Set(chapters.flat().join(' ').split(/\s+|—/))) set.add(Core.fold(w)); return set; };
  const learn = (key, set) => { if (vocab.size > 3) vocab.clear(); vocab.set(key, set); };
  function isWord(tr, id) {
    const key = tr + id;
    if (!vocab.has(key)) learn(key, gather(new Set(), book(tr, id)));
    return w => vocab.get(key).has(w);
  }
  /** The same, ahead of time and a few chapters at once, so nobody feels it. */
  function prepareWords(tr, id, idle) {
    const key = tr + id, set = new Set();
    let i = 0;
    const some = () => {
      if (vocab.has(key)) return;
      const chapters = book(tr, id);
      gather(set, chapters.slice(i, i += 5));
      if (i < chapters.length) idle(some); else learn(key, set);
    };
    if (!vocab.has(key)) idle(some);
  }

  return {
    attach, inflate, book, verse, range, passage, passageText, name, search, plain, isWord, prepareWords,
    get books() { return books; }, find: id => byId[id],
  };
})();
if (typeof module !== 'undefined') module.exports = Bible;
