/* The Bible text. Each book is stored compressed inside the page and unpacked
   the first time it's needed, so opening the app never reads 31,000 verses. */
const Bible = (() => {
  'use strict';

  /** Unpack raw DEFLATE data of a known size. */
  function inflate(src, size) {
    const out = new Uint8Array(size);
    let ip = 0, op = 0, hold = 0, bits = 0;
    const need = n => { while (bits < n) { hold |= src[ip++] << bits; bits += 8; } };
    const take = n => {
      if (!n) return 0;
      need(n);
      const v = hold & ((1 << n) - 1);
      hold >>>= n;
      bits -= n;
      return v;
    };
    const table = lens => {
      const count = new Uint16Array(16), next = new Uint16Array(16);
      let max = 1, code = 0;
      for (const l of lens) if (l) { count[l]++; if (l > max) max = l; }
      for (let i = 1; i <= max; i++) { code = (code + count[i - 1]) << 1; next[i] = code; }
      const t = new Uint16Array(1 << max);
      for (let s = 0; s < lens.length; s++) {
        const l = lens[s];
        if (!l) continue;
        let c = next[l]++, r = 0;
        for (let i = 0; i < l; i++) { r = (r << 1) | (c & 1); c >>= 1; }
        for (; r < t.length; r += 1 << l) t[r] = (s << 4) | l;
      }
      return { t, max };
    };
    const symbol = ({ t, max }) => {
      need(max);
      const e = t[hold & ((1 << max) - 1)];
      hold >>>= e & 15;
      bits -= e & 15;
      return e >> 4;
    };
    const LB = [3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99, 115, 131, 163, 195, 227, 258];
    const LX = [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0];
    const DB = [1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193, 257, 385, 513, 769, 1025, 1537, 2049, 3073, 4097, 6145, 8193, 12289, 16385, 24577];
    const ORDER = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15];
    for (let last = 0; !last;) {
      last = take(1);
      const type = take(2);
      if (type === 0) {
        hold = bits = 0;
        const len = src[ip] | (src[ip + 1] << 8);
        out.set(src.subarray(ip + 4, ip + 4 + len), op);
        ip += 4 + len;
        op += len;
        continue;
      }
      let lit, dist;
      if (type === 1) {
        lit = table([...Array(144).fill(8), ...Array(112).fill(9), ...Array(24).fill(7), ...Array(8).fill(8)]);
        dist = table(Array(30).fill(5));
      } else {
        const nl = take(5) + 257, nd = take(5) + 1, nc = take(4) + 4, cl = new Uint8Array(19);
        for (let i = 0; i < nc; i++) cl[ORDER[i]] = take(3);
        const ct = table(cl), lens = new Uint8Array(nl + nd);
        for (let i = 0; i < nl + nd;) {
          const s = symbol(ct);
          if (s < 16) { lens[i++] = s; continue; }
          const v = s === 16 ? lens[i - 1] : 0;
          let n = s === 16 ? 3 + take(2) : s === 17 ? 3 + take(3) : 11 + take(7);
          while (n--) lens[i++] = v;
        }
        lit = table(lens.subarray(0, nl));
        dist = table(lens.subarray(nl));
      }
      for (;;) {
        const s = symbol(lit);
        if (s < 256) { out[op++] = s; continue; }
        if (s === 256) break;
        let len = LB[s - 257] + take(LX[s - 257]);
        const d = symbol(dist);
        let from = op - DB[d] - take(d < 2 ? 0 : (d >> 1) - 1);
        while (len--) out[op++] = out[from++];
      }
    }
    return out;
  }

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
  const gather = (set, chapters) => { for (const w of chapters.flat().join(' ').split(/\s+|—/)) set.add(Core.fold(w)); return set; };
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
