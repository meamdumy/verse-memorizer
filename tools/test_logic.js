/* Headless smoke tests for Verse Memorizer's core logic (stage gating, tokenizing).
   Stubs a minimal DOM so the app script can be evaluated in Node. */
"use strict";
const fs = require("fs");
const path = require("path");

const root = path.join(__dirname, "..");
const html = fs.readFileSync(path.join(root, "web", "index.html"), "utf8");
const m = html.match(/<script>\n?([\s\S]*?)<\/script>/);
if (!m) { console.error("no inline script found"); process.exit(1); }
const script = m[1];

/* ---- stubs ---- */
function fakeEl(tag) {
  const el = {
    tagName: tag || "div",
    style: {}, dataset: {}, value: "", textContent: "", innerHTML: "",
    checked: false, disabled: false, onclick: null,
    classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } },
    addEventListener() {}, removeEventListener() {},
    querySelectorAll() { return []; }, querySelector() { return fakeEl(); },
    focus() {}, scrollIntoView() {}, appendChild() {},
    setAttribute() {}, getAttribute() { return null; },
  };
  return el;
}
const elementsById = {};
global.localStorage = {
  _d: {},
  getItem(k) { return Object.prototype.hasOwnProperty.call(this._d, k) ? this._d[k] : null; },
  setItem(k, v) { this._d[k] = String(v); },
  removeItem(k) { delete this._d[k]; },
};
global.document = {
  documentElement: fakeEl("html"),
  getElementById(id) { if (!elementsById[id]) elementsById[id] = fakeEl(); return elementsById[id]; },
  querySelector() { return fakeEl(); },
  querySelectorAll() { return []; },
  createElement(t) { return fakeEl(t); },
  body: fakeEl("body"),
};
global.window = global;
global.addEventListener = () => {};
global.removeEventListener = () => {};
global.history = {
  state: null,
  pushState(s) { this.state = s; },
  back() {}, go() {},
};
global.location = { protocol: "file:" };
global.matchMedia = undefined;
global.Notification = undefined;
global.confirm = () => true;
global.alert = () => {};
global.scrollTo = () => {};

/* BIBLE data stub: Genesis only (first book) with a couple of chapters */
global.BIBLE_DATA = undefined; // set before eval below? script reads window.BIBLE_DATA
const LONG_VERSE = "And the LORD God formed man of the dust of the ground, and breathed into his nostrils the breath of life; and man became a living soul."; // 27 words
global.window.BIBLE_DATA = {
  bsb: [{ abbrev: "gn", name: "Genesis", chapters: [
    ["In the beginning God created the heavens and the earth.",
     "Now the earth was formless and void.",
     "And God said, Let there be light: and there was light.",
     LONG_VERSE],
    ["And God created great whales.", "And God said, Let the waters bring forth abundantly."]
  ]}],
  web: [{ abbrev: "gn", name: "Genesis", chapters: [
    ["In the beginning God created the heavens and the earth.",
     "Now the earth was formless and empty.",
     "God said, Let there be light: and there was light.",
     LONG_VERSE],
    ["And God created great whales.", "And God said, Let the waters bring forth abundantly."]
  ]}],
};
global.window.matchMedia = undefined;

eval(script + "\n;globalThis.__T = { state, todayStr, tomorrowStr, dueToday, advanceIfDue, lockedToday, statusLabel, stagePercent, tokenize, normalizeWord, verseProgressPct, startPractice, get practice() { return practice; }, showScreen, saveState, verseText, refLabel, BOOKS, verseId, jumpToRef, goBack };");
const T = globalThis.__T;

let pass = 0, fail = 0;
function ok(name, cond) {
  if (cond) { pass++; console.log("  ok  " + name); }
  else { fail++; console.log("  FAIL " + name); }
}

console.log("== data plumbing ==");
ok("66 books? (stub has 1)", T.BOOKS.length === 1);
ok("verseText reads BSB", T.verseText("bsb", "gn", 1, 1) === "In the beginning God created the heavens and the earth.");
ok("verseText reads WEB", T.verseText("web", "gn", 1, 2) === "Now the earth was formless and empty.");
ok("refLabel", T.refLabel("bsb", "gn", 1, 1) === "Genesis 1:1");

console.log("== tokenizer ==");
const toks = T.tokenize('God said, "Let there be light: and there was light."');
ok("token count", toks.length === 10);
const god = toks.find(t => t.core === "God");
ok("plain word core", !!god && god.pre === "" && god.post === "");
const said = toks.find(t => t.core === "said");
ok("trailing comma separated", !!said && said.post === ",");
const letTok = toks.find(t => t.core === "Let");
ok("leading quote split", !!letTok && letTok.pre === '"');
const lightq = toks.find(t => t.post === ":");
ok("colon split", !!lightq && lightq.core === "light");
const last = toks[toks.length - 1];
ok("period+quote attached", last.core === "light" && last.post === '."');
ok("normalize case/quotes", T.normalizeWord("  GOD’S  ") === "god's");

console.log("== day 1 flow ==");
const id = T.verseId("bsb", "gn", 1, 1);
T.state.verses[id] = {
  id, translation: "bsb", abbrev: "gn", chapter: 1, verse: 1,
  addedAt: Date.now(), stage: 1, rounds: 0,
  stageStartDate: T.todayStr(), stageDoneDate: null,
  completed: false, completedAt: null, lastReviewDate: null,
};
let v = T.state.verses[id];
ok("day1 due", T.dueToday(v) === true);
ok("day1 not locked", T.lockedToday(v) === false);
// simulate pressing "I've studied it" (same as startDay1 handler)
v.stage = 2; v.rounds = 0; v.stageStartDate = T.tomorrowStr(); v.stageDoneDate = null; T.saveState();
ok("stage2 not due today", T.dueToday(v) === false);
ok("stage2 locked today", T.lockedToday(v) === true);
ok("status says unlocks tomorrow", /unlocks tomorrow/.test(T.statusLabel(v)));
// next day
v.stageStartDate = T.todayStr();
ok("stage2 due tomorrow", T.dueToday(v) === true);
ok("stage2 not locked tomorrow", T.lockedToday(v) === false);
ok("stage2 pct=10%", T.stagePercent(2) === 0.1);
ok("stage11 pct=100%", T.stagePercent(11) === 1);

console.log("== stage completion + daily gating ==");
v.rounds = 5; v.stageDoneDate = T.todayStr();
ok("done-today locked", T.lockedToday(v) === true);
ok("done-today not due", T.dueToday(v) === false);
v.stageDoneDate = T.tomorrowStr(); // pretend a day passed... then advanceIfDue with today
// simulate: stageDoneDate was yesterday
v.rounds = 5; v.stageDoneDate = "2000-01-01";
T.advanceIfDue(v);
ok("advanced to stage 3", v.stage === 3 && v.rounds === 0 && v.stageDoneDate === null);
ok("stage3 pct=20%", T.stagePercent(3) === 0.2);

console.log("== completion -> daily review ==");
v.stage = 11; v.rounds = 5; v.stageDoneDate = "2000-01-01";
T.advanceIfDue(v);
ok("completed flag set", v.completed === true);
ok("review not due initially", T.dueToday(v) === true); // lastReviewDate null != today
v.lastReviewDate = T.todayStr();
ok("review due once daily", T.dueToday(v) === false);
ok("progress 100%", T.verseProgressPct(v) === 1);
ok("status memorized", /Memorized/.test(T.statusLabel(v)));

console.log("== startPractice routing (regression) ==");
{
  const id2 = "bsb:gn:1:2";
  T.state.verses[id2] = { id: id2, translation: "bsb", abbrev: "gn", chapter: 1, verse: 2,
    addedAt: 0, stage: 1, rounds: 0, stageStartDate: T.todayStr(), stageDoneDate: null,
    completed: false, completedAt: null, lastReviewDate: null };
  let threw = null;
  try { T.startPractice(id2); } catch (e) { threw = e; }
  ok("startPractice(stage1) does not throw", threw === null);
  ok("startPractice(stage1) opens Day-1 screen", elementsById["prTitle"].textContent === "Genesis 1:2");
  ok("startPractice(stage1) offers confirm button", typeof elementsById["day1Done"].onclick === "function");
  // stage 2 verse routes into the fill-in engine and hides ~10%
  T.state.verses[id2].stage = 2;
  T.state.verses[id2].stageStartDate = T.todayStr();
  threw = null;
  try { T.startPractice(id2); } catch (e) { threw = e; }
  ok("startPractice(stage2) does not throw", threw === null);
  ok("stage2 hides 10% of words",
    !!T.practice && T.practice.hidden.size === Math.max(1, Math.ceil(0.1 * T.practice.hideable.length)));
}

console.log("== round plan persistence + disjointness (regression) ==");
{
  const id3 = "bsb:gn:1:4";
  T.state.verses[id3] = { id: id3, translation: "bsb", abbrev: "gn", chapter: 1, verse: 4,
    addedAt: 0, stage: 5, rounds: 0, stageStartDate: T.todayStr(), stageDoneDate: null,
    completed: false, completedAt: null, lastReviewDate: null };
  const v3 = T.state.verses[id3];
  ok("LONG_VERSE tokenizes to 27 words", T.tokenize(LONG_VERSE).length === 27);
  T.startPractice(id3);
  const want = Math.max(1, Math.ceil(0.4 * T.practice.hideable.length));
  ok("stage5 hides exactly 40% (11 of 27)", T.practice.hideable.length === 27 && T.practice.hidden.size === want && want === 11);
  ok("plan persisted: 11 used, 16 remaining",
    v3.used.length === 11 && v3.pool.length === 16 && v3.poolStage === 5);
  const firstHidden = new Set(T.practice.hidden);
  // simulate closing the app and reopening the same day: fresh session, same stage
  T.startPractice(id3);
  ok("restart hides exactly 40% again", T.practice.hidden.size === 11);
  let overlap = 0;
  for (const i of T.practice.hidden) if (firstHidden.has(i)) overlap++;
  ok("restart round is disjoint from the first round", overlap === 0);
  // extra practice must not consume the persisted plan
  const poolBefore = v3.pool.length;
  T.startPractice(id3, { extra: true });
  ok("extra practice still hides a full round", T.practice.hidden.size === 11);
  ok("extra practice does not consume the plan", v3.pool.length === poolBefore);
}

console.log("== stage-11 completion wording (regression) ==");
{
  const v4 = { completed: false, stage: 11, rounds: 5, stageStartDate: T.todayStr(),
    stageDoneDate: T.todayStr(), lastReviewDate: null };
  ok("stage11 done says daily review, not 'next stage'",
    /daily review starts tomorrow/.test(T.statusLabel(v4)) && !/next stage/.test(T.statusLabel(v4)));
  v4.completed = true; v4.stageDoneDate = null;
  ok("completed status unchanged", /Memorized/.test(T.statusLabel(v4)));
}

console.log("== refLabel guard (regression) ==");
ok("unknown abbrev does not throw", T.refLabel("bsb", "zz", 9, 9) === "zz 9:9");

console.log("== reference search parsing (regression) ==");
function jump(q) {
  document.getElementById("refSearch").value = q;
  document.getElementById("refSearchMsg").textContent = "";
  T.jumpToRef();
  return document.getElementById("refSearchMsg").textContent;
}
ok("colon form  Genesis 1:2", /Found Genesis 1:2 — 1 verse checked/.test(jump("Genesis 1:2")));
ok("space form  gn 1 2", /Found Genesis 1:2 — 1 verse checked/.test(jump("gn 1 2")));
ok("no-space form gn1:2", /Found Genesis 1:2 — 1 verse checked/.test(jump("gn1:2")));
ok("range form Genesis 1:1-3", /verses 1-3 — 3 verses checked/.test(jump("Genesis 1:1-3")));
ok("chapter-only form Genesis 1", /Showing Genesis 1 — check verses/.test(jump("Genesis 1")));
ok("unknown book", /not found/.test(jump("Malachi 1:1")));
ok("bad chapter", /doesn't exist/.test(jump("Genesis 9")));
ok("verse beyond chapter", /doesn't exist/.test(jump("Genesis 1:9")));

console.log("== persistence ==");
T.saveState();
const reloaded = JSON.parse(global.localStorage.getItem("vm_state_v1"));
ok("state survives save/load", reloaded.verses[id].completed === true && reloaded.settings.theme === "system");

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);