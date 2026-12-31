const path = require('path');
const SRC = path.resolve(__dirname, '../../src/js');
const Core = (global.Core = require(SRC + '/core.js'));
global.inflate = require(SRC + '/inflate.js');
const Bible = require(SRC + '/bible.js');
const { loadBible, pack } = require('../../tools/build.js');
let data;
function withBible() {
  if (!data) { data = loadBible(); const p = pack(data); Bible.attach(p.meta, () => p.lines); }
  return data;
}
/** Repeatable "random" numbers. */
const rng = (seed = 1) => () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
const T = '2026-03-10', day = n => Core.addDays(T, n);
const verse = (over = {}) => ({ ...Core.newVerse('bsb', 'john', 3, 16, null, T, 1), ...over });
const stateOf = (list, settings = {}, log = {}) => ({ schema: 5, rev: 0, verses: Object.fromEntries(list.map(v => [v.id, v])), settings: { ...Core.defaults(), ...settings }, log });
const memory = (init = {}) => { const m = { ...init }; return { data: m, getItem: k => m[k] ?? null, setItem: (k, v) => { m[k] = String(v); } }; };
module.exports = { Core, Bible, Theme: require(SRC + '/theme.js'), Initials: require(SRC + '/initials.js'), withBible, rng, T, day, verse, stateOf, memory };
