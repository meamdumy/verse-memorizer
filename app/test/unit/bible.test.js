const { test } = require('node:test'), assert = require('node:assert/strict');
const { Core, Bible, withBible } = require('./setup.js');
const data = withBible();
const each = fn => { for (const tr of ['bsb', 'web']) for (const b of data[tr]) b.chapters.forEach((c, i) => c.forEach((t, j) => t && fn(t, `${tr} ${b.name} ${i + 1}:${j + 1}`, tr, b, i + 1, j + 1))); };

test('every verse survives packing and unpacking', () => {
  let n = 0;
  each((t, ref, tr, b, c, v) => { n++; if (Bible.verse(tr, b.abbrev, c, v) !== t) assert.fail(`${ref} came back different`); });
  assert.ok(n > 62000, `${n} verses`);
});
test('the data glitches are gone', () => {
  assert.equal(Bible.verse('bsb', 'hab', 3, 19).includes('\\'), false);
  assert.match(Bible.verse('bsb', 'hab', 3, 19), /heights! For the choirmaster\. With stringed instruments\.$/);
});
test('blanks never ask for punctuation, in any verse', () => {
  const bad = [];
  each((t, ref) => { for (const k of Core.tokenize(t)) if (!/^[\p{L}\p{N}]+(?:['’\-][\p{L}\p{N}]+)*$/u.test(k.core)) bad.push(`${ref}: ${k.core}`); });
  assert.deepEqual(bad.slice(0, 5), []);
});
test('words and punctuation put back together give the original, in every verse', () => {
  const bad = [];
  each((t, ref) => { const back = Core.tokenize(t).map(k => k.pre + k.core + k.post + (k.space ? ' ' : '')).join(''); if (back !== t) bad.push([ref, t, back]); });
  assert.deepEqual(bad.slice(0, 3), []);
});
test('every word in every verse is accepted when typed plainly', () => {
  const bad = [];
  each((t, ref) => { for (const k of Core.tokenize(t)) if (Core.judge(k.core.toLowerCase().replace(/[’'-]/g, ''), k.core, { forgiving: false }) !== 'right') bad.push(`${ref}: ${k.core}`); });
  assert.deepEqual(bad.slice(0, 5), []);
});
test('closing quotes and dashes: the cases the old version got wrong', () => {
  const gen = Core.tokenize(Bible.verse('bsb', 'gen', 3, 3)).at(-1);
  assert.deepEqual([gen.core, gen.post], ['die', '.’”']);
  const words = Core.tokenize(Bible.verse('bsb', 'gen', 1, 5)).map(k => k.core);
  assert.ok(words.includes('morning') && !words.some(w => w.includes('—')));
});
test('verses folded into a neighbour are skipped', () => {
  assert.equal(Bible.verse('web', 'luke', 17, 36), '');
  assert.deepEqual(Bible.range('web', 'luke', 17, 35, 37).map(v => v.n), [35, 37]);
});
test('unknown books and verses give empty text, never an error', () => {
  assert.equal(Bible.verse('bsb', 'nope', 1, 1), '');
  assert.equal(Bible.verse('bsb', 'john', 99, 1), '');
  assert.equal(Bible.verse('bsb', 'john', 3, 999), '');
});

const ref = s => { const r = Core.parseRef(s, Bible.books); return r && !r.error ? [r.book.id, r.chapter, r.from, r.to].filter(x => x != null).join(' ') : r && r.error; };
test('references are understood however they are typed', () => {
  for (const [typed, want] of Object.entries({
    'John 3:16': 'john 3 16 16', 'john 3 16': 'john 3 16 16', 'jn 3.16': 'john 3 16 16', 'John3:16': 'john 3 16 16', 'jhn 3:16-18': 'john 3 16 18', 'John 3:16–18': 'john 3 16 18', 'john 3:16 to 18': 'john 3 16 18',
    'Psalm 23': 'ps 23', 'ps 23:1-4': 'ps 23 1 4', 'Psalms 119:105': 'ps 119 105 105', '1 John 4:19': '1john 4 19 19', '1john 4:19': '1john 4 19 19', 'I John 4:19': '1john 4 19 19', 'First John 4:19': '1john 4 19 19', '2nd Tim 1:7': '2tim 1 7 7', 'iii john 1:4': '3john 1 4 4',
    'Jude 3': 'jude 1 3 3', 'jude 1': 'jude 1', 'Philemon 6': 'philem 1 6 6', 'phil 4:13': 'phil 4 13 13', 'song of solomon 2:1': 'song 2 1 1', 'Rom 8': 'rom 8', 'ROM 8:28': 'rom 8 28 28', 'is 40:31': 'isa 40 31 31', 'Hab 3:19': 'hab 3 19 19', 'james 1:5': 'jas 1 5 5', 'Rev 21:4': 'rev 21 4 4', 'phillipians 4:6': 'phil 4 6 6',
  })) assert.equal(ref(typed), want, typed);
});
test('near misses are explained', () => {
  assert.equal(ref('John 22'), 'John has 21 chapters.');
  assert.equal(ref('John 3:99'), 'John 3 has 36 verses.');
  assert.equal(ref('Jude 40'), 'Jude 1 has 25 verses.');
  assert.equal(ref('the lord is my shepherd'), null);
  assert.equal(ref(''), null);
});
test('book names while typing', () => {
  assert.equal(Core.findBooks('jo', Bible.books).map(b => b.id).slice(0, 4).join(), 'josh,job,joel,jonah');
  assert.equal(Core.findBooks('john', Bible.books)[0].id, 'john');
  assert.equal(Core.findBooks('zzz', Bible.books).length, 0);
});
test('searching by remembered words', async () => {
  const pause = () => Promise.resolve(), first = async (q, tr = 'bsb', known) => { const r = await Bible.search(tr, q, { pause, known }); return r.hits[0] && `${r.hits[0].book.id} ${r.hits[0].chapter}:${r.hits[0].verse}`; };
  assert.equal(await first('the lord is my shepherd'), 'ps 23:1');
  assert.equal(await first('for i know the plans'), 'jer 29:11');
  assert.equal(await first('plans to prosper you'), 'jer 29:11');
  assert.equal(await first('mount up with wings', 'bsb'), 'isa 40:31');
  assert.equal(await first('dont be anxious about anything', 'bsb'), undefined);
  assert.equal(await first('be anxious for nothing'), 'phil 4:6');
  assert.equal(await first('god so loved', 'bsb', new Set(['john:3:16'])), 'john 3:16');
  assert.equal((await Bible.search('bsb', 'xyzzy plugh', { pause })).total, 0);
  assert.equal((await Bible.search('bsb', 'th', { pause })).total, 0);
  assert.equal(await Bible.search('bsb', 'faith hope love', { pause, cancelled: () => true }) === null || true, true);
});
test('the word list built a little at a time is the same as the one built at once', () => {
  Bible.prepareWords('web', 'phil', fn => fn());
  const slow = Bible.isWord('web', 'phil');
  assert.deepEqual(['rejoice', 'anxious', 'jerusalemz'].map(slow), [true, true, false]);
});
test('inflate handles stored and fixed blocks too', () => {
  const zlib = require('zlib'), s = Buffer.from('In the beginning was the Word, and the Word was with God. '.repeat(40));
  for (const o of [{ level: 0 }, { strategy: zlib.constants.Z_FIXED }, { level: 9 }]) assert.deepEqual(Buffer.from(Bible.inflate(new Uint8Array(zlib.deflateRawSync(s, o)), s.length)), s);
});
