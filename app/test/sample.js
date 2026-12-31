/* Believable progress for tests and screenshots. */
const Core = require('../src/js/core.js');
const T = Core.dayOf(), ago = n => Core.addDays(T, -n);
const v = (id, over = {}) => { const [tr, b, c, r] = id.split(':'), [f, t] = r.split('-').map(Number); return { ...Core.newVerse(tr, b, +c, f, t, ago(20), Date.now() - 1e6 * (over.age || 1)), ...over }; };
const log = n => Object.fromEntries(Array.from({ length: n }, (_, i) => [ago(i + 1), { r: 4 + ((i * 7) % 11), w: 20 + ((i * 13) % 50), m: (i * 5) % 6 }]).filter((_, i) => i < 12 || i % 6));
const make = (list, settings = {}, days = {}) => ({ schema: 5, verses: Object.fromEntries(list.map(x => [x.id, x])), settings: { ...Core.defaults(), firstRun: false, theme: 'light', notifEnabled: true, ...settings }, log: days });
const heart = (id, age) => v(id, { stage: 11, completed: true, completedAt: ago(9), lastReviewDate: ago(1), age });
const lived = { streak: 12, bestStreak: 19, lastPracticeDay: ago(1), name: '' };
const learned = [heart('web:rom:8:28', 9), heart('bsb:prov:3:5-6', 10), heart('bsb:josh:1:9', 11)];
const SAMPLE = {
  fresh: make([], { firstRun: true }), empty: make([]),
  one: make([v('bsb:ps:23:1')]),
  busy: make([v('bsb:ps:23:1', { stage: 4, rounds: 2, stageStartDate: T, age: 3 }), v('bsb:phil:4:6-7', { stage: 7, stageStartDate: T, age: 4, tags: ['Peace'] }), v('bsb:john:3:16', { age: 1 }), ...learned, v('bsb:isa:40:31', { stage: 9, rounds: 5, stageDoneDate: T, stageStartDate: T, age: 5, tags: ['Hope'] }), v('bsb:eph:2:8-9', { stage: 2, stageStartDate: Core.addDays(T, 1), age: 2, tags: ['Grace'] })], lived, log(90)),
  done: make([v('bsb:ps:23:1', { stage: 4, rounds: 5, stageDoneDate: T, stageStartDate: T }), heart('web:rom:8:28', 9), v('bsb:isa:40:31', { stage: 9, rounds: 5, stageDoneDate: T, stageStartDate: T })].map(x => (x.completed ? { ...x, lastReviewDate: T } : x)), { ...lived, streak: 13, lastPracticeDay: T }, { ...log(60), [T]: { r: 11, w: 64, m: 3 } }),
};
/** A script that stores this state before the app starts, once per tab. */
const seed = (state, settings = {}) => `try{if(!sessionStorage.getItem('seeded')){sessionStorage.setItem('seeded','1');localStorage.setItem('vm_state_v1',${JSON.stringify(JSON.stringify({ ...state, settings: { ...state.settings, ...settings } }))})}}catch(e){}`;
module.exports = { Core, SAMPLE, seed, make, v, heart, T, ago };
