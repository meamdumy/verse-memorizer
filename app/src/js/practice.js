/* Practice. Works through a queue of verses, one short round at a time.
   Every answer is saved as it's given, so leaving never loses anything. */
let P = null; // the session under way

function startPractice(ids, { extra = false } = {}) {
  ids = ids.filter(id => state.verses[id]);
  if (!ids.length) return;
  P = { ids, extra, id: ids[0], done: [], words: 0, misses: 0, before: {} };
  load(ids[0]);
  if (Nav.here().name === 'practice') Nav.refresh(); else Nav.go('practice');
}
Do.start = el => startPractice((el.dataset.ids || '').split(' '), { extra: 'extra' in el.dataset });

/** Set up the next piece of work for one verse. */
function load(id) {
  const v = state.verses[id], t = today();
  Core.advance(v, t);
  const tokens = Core.tokenize(Texts.of(v));
  Object.assign(P, { id, v, tokens, phase: 'work', fails: {}, hints: {}, bank: null });
  P.before[id] ??= Core.progress(v);
  P.kind = P.extra ? 'extra' : v.completed ? 'review' : v.stage === 1 ? 'read' : 'round';
  if (P.kind === 'read') { P.hidden = []; P.got = new Set(); P.missed = 0; return; }
  const kept = !P.extra && v.open && v.open.stage === v.stage && v.open.hidden.every(i => i < tokens.length) ? v.open : null;
  P.hidden = kept ? kept.hidden
    : P.kind === 'review' ? tokens.map((_, i) => i)
      : P.extra ? Core.drawExtra(v.completed ? 1 : Math.max(0.2, Core.hiddenShare(v.stage)), tokens.length)
        : Core.draw(v, tokens.length);
  P.got = new Set(kept?.got || []);
  P.missed = kept?.misses || 0;
  P.peeked = kept?.peeked || false;
  setTimeout(() => Bible.prepareWords(v.translation, v.abbrev, whenIdle), 420); // for telling typos from words, once the page has settled
  keepPlace();
}
function keepPlace() {
  if (P.extra || P.phase !== 'work') return;
  P.v.open = { stage: P.v.stage, hidden: P.hidden, got: [...P.got], misses: P.missed, peeked: P.peeked };
  save();
}

/** The next verse in the queue with something left to do today. */
function following() {
  const t = today(), at = P.ids.indexOf(P.id);
  for (let k = 1; k <= P.ids.length; k++) {
    const id = P.ids[(at + k) % P.ids.length], v = state.verses[id];
    if (v && id !== P.id && Core.due(v, t)) return id;
  }
  return null;
}
const left = () => P.hidden.filter(i => !P.got.has(i));

// ---------------------------------------------------------------- drawing
/** Short verses are set large, long passages smaller. */
const tall_ = matchMedia('(min-height: 700px)');
const fit = text => (text.length < 48 && tall_.matches ? 2.25 : text.length < 70 ? 2.05 : text.length < 130 ? 1.7 : text.length < 240 ? 1.5 : text.length < 420 ? 1.32 : 1.2);

/** How wide a word will be, in ems, in the typeface it's about to appear in. */
const measure = (() => {
  let ctx, face;
  return word => {
    ctx ??= document.createElement('canvas').getContext('2d');
    if (face !== state.settings.face) { face = state.settings.face; ctx.font = '100px ' + getComputedStyle(document.documentElement).getPropertyValue('--scripture'); }
    return ctx.measureText(word).width / 100;
  };
})();
const roomFor = word => (measure(word) + 0.5).toFixed(2) + 'em';

function verseHTML() {
  const mode = P.phase === 'work' ? state.settings.answer : 'done', cur = left()[0];
  return P.tokens.map((k, i) => {
    let body;
    if (!P.hidden.includes(i) || P.phase === 'read') body = html`${k.pre}${k.core}${k.post}`;
    else if (P.got.has(i) || mode === 'done') body = html`${k.pre}<span class="got">${k.core}</span>${k.post}`;
    else if (mode === 'type') {
      body = html`${k.pre}<input class="blank" data-i="${i}" style="--n:${P.hidden.indexOf(i)};width:${roomFor(k.core)}" aria-label="Missing word ${P.hidden.indexOf(i) + 1} of ${P.hidden.length}" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" enterkeyhint="next" value="${P.typed?.[i] || ''}">${k.post}`;
    } else body = html`${k.pre}<span class="blank slot${i === cur ? ' here' : ''}" data-i="${i}" style="--n:${P.hidden.indexOf(i)};width:${roomFor(k.core)}">${P.hints[i] ? k.core[0] : ''}</span>${k.post}`;
    return html`<span class="t">${body}</span>${k.space ? ' ' : raw('<wbr>')}`;
  });
}

const reading = () => P.phase === 'work' && P.kind === 'read';
Pages.practice = {
  focus: true, ownFocus: true, label: 'Practice',
  view() {
    if (!P || !state.verses[P.id]) return html`<div class="p-body"><p class="lead">Nothing to practice right now.</p></div>`;
    if (P.phase === 'verse') return painted();
    if (P.phase === 'all') return summary();
    const R = Core.roundsPerDay(), round = P.v.rounds + (P.phase === 'work' ? 0 : -1);
    const note = P.kind === 'read' ? `Day 1 of ${Core.daysTotal()}` : P.kind === 'review' ? 'Review, all from memory' : P.kind === 'extra' ? 'Extra practice' : `Day ${Core.dayNumber(P.v)} of ${Core.daysTotal()}`;
    return html`
      <header class="p-top">
        <button class="iconbtn" data-do="back" aria-label="Stop for now">${icon('close')}</button>
        <div class="bars" role="img" aria-label="${P.kind === 'round' ? `Round ${round + 1} of ${R}` : note}">${P.kind === 'round' && Array.from({ length: R }, (_, i) => html`<i class="${i < P.v.rounds ? 'on' : ''}">${i === P.v.rounds && P.phase === 'work' && html`<b style="width:${(P.got.size / P.hidden.length) * 100}%"></b>`}</i>`)}</div>
        <button class="iconbtn" data-do="practiceMenu" aria-label="Practice options">${icon('more_vert')}</button>
      </header>
      <div class="p-body"><div class="p-col">
        <h1 class="p-ref">${Bible.name(P.v)} <span>${note}</span></h1>
        <div class="verse ${reading() ? 'reading' : ''}" id="verse" style="--fit:${raw(fit(Texts.of(P.v)))}">${reading() ? dropcap(P.v, 92) : verseHTML()}</div>
      </div></div>
      <footer class="p-foot" id="foot">${foot()}</footer>`;
  },
  mount(el) {
    if (!P || P.phase !== 'work') { if (P?.phase === 'round') rest(); else (matchMedia('(pointer: coarse)').matches ? el : $('.btn.main', el) || el).focus({ preventScroll: true }); return; }
    if (P.kind === 'read') return void (matchMedia('(pointer: coarse)').matches ? el : $('.btn.main', el)).focus({ preventScroll: true });
    if (state.settings.answer === 'type') focusBlank(left()[0]);
    if (state.settings.answer === 'letters') $('#keys', el)?.focus({ preventScroll: true });
  },
};

function foot() {
  const s = state.settings;
  if (P.phase === 'work' && P.kind === 'read') {
    return html`<p class="p-say">Read it slowly, out loud if you can. Tomorrow, ${missing(P.v, Core.nextStage(1))}.</p><div class="actions">${Host.canSpeak() && listenButton(P.v)}<button class="btn main" data-do="haveRead">${icon('check')}I’ve read it</button></div>`;
  }
  if (P.phase === 'round') {
    const next = P.next && P.next !== P.id ? Bible.name(state.verses[P.next]) : null;
    return html`<p class="p-say good">${P.said}</p>${typing() && html`<input id="hold" class="unseen" aria-label="Press Enter for the next round" autocomplete="off" enterkeyhint="next">`}<div class="actions"><button class="btn" data-do="back">Stop for now</button><button class="btn main" data-do="nextRound">${next ? `Next: ${next}` : 'Next round'}</button></div>`;
  }
  const help = html`<button class="btn bare" data-do="hint">${icon('lightbulb')}Hint</button><button class="btn bare" data-do="showAnswers">${icon('visibility')}Show answers</button>`;
  if (s.answer === 'tap') return html`<div class="bank" id="bank">${bank()}</div><div class="actions tight">${help}</div>`;
  if (s.answer === 'letters') return html`<label class="keys"><input id="keys" aria-label="Type the first letter of each missing word" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" enterkeyhint="done"><span>Type the first letter of each missing word</span></label><div class="actions tight">${help}</div>`;
  return html`<div class="actions tight">${help}${s.check === 'end' && html`<button class="btn main" data-do="checkAll">Check</button>`}</div>`;
}
function redrawFoot() { const f = $('#foot'); if (f) f.innerHTML = put(foot()); }

/** Between rounds a hidden field keeps the keyboard where it is, so nothing jumps. */
const typing = () => state.settings.answer !== 'tap';
function rest() { const h = $('#hold'); if (h) h.focus({ preventScroll: true }); else $('#foot .btn.main')?.focus({ preventScroll: true }); }
document.addEventListener('mousedown', e => { if (P && typing() && e.target.closest('.p-foot') && document.activeElement?.matches('input')) e.preventDefault(); });

const listenButton = v => html`<button class="btn outline" data-do="listen" data-id="${v.id}" data-listen aria-pressed="${is(Host.speaking)}">${icon('volume_up')}Listen</button>`;
Do.listen = el => Host.speak(Texts.of(state.verses[el.dataset.id]) + ' ' + Bible.name(state.verses[el.dataset.id]).replace('–', ' to ').replace(':', ', verse '));

// ---------------------------------------------------------------- answering
const answer = i => P.tokens[i].core;
const verdict = (text, i, forgiving) => Core.judge(text, answer(i), { forgiving, isWord: w => Bible.isWord(P.v.translation, P.v.abbrev)(w) });
const blankEl = i => $(`.blank[data-i="${i}"]`);
function focusBlank(i) {
  const el = blankEl(i);
  if (!el) return;
  el.focus({ preventScroll: true });
  el.scrollIntoView({ block: 'center', behavior: calm() ? 'auto' : 'smooth' });
}
const after = i => left().find(j => j > i) ?? left()[0];

let settle;
document.addEventListener('input', e => {
  if (!P || P.phase !== 'work') return;
  if (e.target.id === 'keys') return letters(e.target);
  if (!e.target.matches('input.blank')) return;
  const el = e.target, i = +el.dataset.i;
  if (el.closest('[inert]') || !left().includes(i)) return; // a page on its way out
  clearTimeout(settle);
  el.classList.remove('no');
  el.style.width = measure(el.value) > measure(answer(i)) ? roomFor(el.value) : roomFor(answer(i)); // a long guess stays readable
  const parts = el.value.trimStart().split(/\s+/);
  if (!parts[0]) { el.value = ''; return; } // a space left over from the word before
  if (parts.length > 1) { // a space ends the word; dictation can bring several at once
    let at = i;
    for (const [n, word] of parts.entries()) {
      if (!word) break;
      const box = blankEl(at);
      if (!box) break;
      box.value = word;
      if (n === parts.length - 1) { box.focus(); break; }
      const next = after(at);
      if (!enter(at)) return;
      if (next === undefined || P.phase !== 'work') return;
      at = next;
    }
    return;
  }
  (P.typed ??= {})[i] = el.value;
  if (state.settings.check === 'end' || verdict(el.value, i, false) !== 'right') return;
  // Short words can be the start of longer ones ("a", "and"), so wait a beat to be sure.
  if (Core.fold(answer(i)).length >= 4) accept(i); else settle = setTimeout(() => { if (P?.phase === 'work' && blankEl(i)) accept(i); }, 380);
});
document.addEventListener('keydown', e => {
  if (P && e.target.id === 'hold') {
    // Straight after the last word, a space or Enter is just the end of that word.
    e.preventDefault();
    if (e.key === 'Enter' && P.phase === 'round' && P.closed) Do.nextRound();
    return;
  }
  if (!P || P.phase !== 'work' || !e.target.matches?.('input.blank')) return;
  const i = +e.target.dataset.i;
  if (e.key === 'Enter') { e.preventDefault(); clearTimeout(settle); if (e.target.value.trim()) enter(i); else focusBlank(after(i)); }
  if (e.key === 'Backspace' && !e.target.value) { const prev = left().filter(j => j < i).at(-1); if (prev !== undefined) { e.preventDefault(); focusBlank(prev); } }
});

/** The word is finished: judge it. Returns false if it was wrong. */
function enter(i) {
  if (state.settings.check === 'end') { const next = left().find(j => j > i); if (next !== undefined) focusBlank(next); else Do.checkAll(); return true; }
  const v = verdict(blankEl(i).value, i, state.settings.spelling === 'forgiving');
  if (v === 'right' || v === 'close') { accept(i, v === 'close'); return true; }
  miss(i);
  return false;
}
function accept(i, close) {
  clearTimeout(settle);
  P.got.add(i);
  P.words++;
  delete P.typed?.[i];
  Host.buzz('tick');
  const el = blankEl(i), next = after(i);
  if (next === undefined && state.settings.answer === 'type') holdFocus(); // the keyboard stays for the next round
  if (next !== undefined && state.settings.answer === 'type') focusBlank(next); // before removing this one, so the keyboard stays up
  const word = document.createElement('span');
  word.className = 'got fresh' + (close ? ' close' : '');
  word.textContent = answer(i);
  el?.replaceWith(word);
  const bar = $('.bars b');
  if (bar) bar.style.width = (P.got.size / P.hidden.length) * 100 + '%';
  if (next === undefined) return finish();
  $$('.slot').forEach(s => s.classList.toggle('here', +s.dataset.i === next));
  if (state.settings.answer !== 'type') blankEl(next)?.scrollIntoView({ block: 'center', behavior: calm() ? 'auto' : 'smooth' });
  keepPlace();
}
function holdFocus() {
  const h = document.createElement('input');
  h.id = 'hold';
  h.className = 'unseen';
  h.setAttribute('aria-label', 'Press Enter for the next round');
  $('#foot').append(h);
  h.focus({ preventScroll: true });
}
function miss(i, el = blankEl(i)) {
  P.missed++;
  P.fails[i] = (P.fails[i] || 0) + 1;
  Host.buzz('no');
  if (el) { el.classList.remove('no'); void el.offsetWidth; el.classList.add('no'); el.select?.(); }
  say('Not quite. Try again.');
  if (P.fails[i] === 2) $('[data-do="hint"]')?.classList.add('nudge');
}

/** First letters: quick recall without the typing. */
function letters(box) {
  const text = box.value, fresh = text.startsWith(P.keyed || '') ? text.slice((P.keyed || '').length) : text.slice(-1);
  P.keyed = text;
  for (const c of Core.fold(fresh)) {
    const i = left()[0];
    if (i === undefined || P.phase !== 'work') return;
    if (c === Core.fold(answer(i))[0]) accept(i);
    else { miss(i); if (P.fails[i] >= 3) { P.peeked = true; accept(i, true); } }
  }
}

/** Tapping: a handful of words to choose from, always including the right one. */
function bank() {
  const todo = left();
  P.bank ??= [];
  P.bank = P.bank.filter(b => b.i === undefined ? P.bank.length <= 6 : todo.includes(b.i));
  for (const i of todo.slice(0, 6)) if (P.bank.length < 6 && !P.bank.some(b => b.i === i)) P.bank.splice(Math.floor(Math.random() * (P.bank.length + 1)), 0, { i, word: answer(i) });
  const spare = Core.shuffle([...new Set(Bible.passage(P.v).length ? Core.tokenize(Bible.book(P.v.translation, P.v.abbrev)[P.v.chapter - 1].join(' ')).map(k => k.core) : [])]);
  while (P.bank.length < 4 && spare.length) {
    const word = spare.pop();
    if (word.length > 2 && !P.bank.some(b => Core.fold(b.word) === Core.fold(word))) P.bank.splice(Math.floor(Math.random() * (P.bank.length + 1)), 0, { word });
  }
  return P.bank.map((b, n) => html`<button class="word" data-do="tapWord" data-n="${n}">${b.word}</button>`);
}
/** Buttons stay on screen for a blink after a round ends; a second tap mustn't count. */
const busy = () => P?.phase !== 'work';
Do.tapWord = el => {
  if (busy()) return;
  const i = left()[0], pick = P.bank[el.dataset.n];
  if (Core.fold(pick.word) !== Core.fold(answer(i))) return miss(i, el);
  P.bank = P.bank.filter(b => b !== pick).map(b => (b.i === i ? { ...b, i: pick.i } : b));
  accept(i);
  if (P.phase === 'work') $('#bank').innerHTML = put(bank());
};

Do.hint = () => {
  if (busy()) return;
  const active = document.activeElement?.matches?.('input.blank') ? +document.activeElement.dataset.i : left()[0];
  if (active === undefined) return;
  $('[data-do="hint"]').classList.remove('nudge');
  if (P.hints[active]) { P.missed++; P.peeked = true; say(answer(active)); accept(active, true); if (state.settings.answer === 'tap' && P.phase === 'work') { P.bank = P.bank.filter(b => b.i !== active); $('#bank').innerHTML = put(bank()); } return; }
  P.hints[active] = true;
  P.missed++;
  const el = blankEl(active);
  if (el.matches('input')) { el.value = ''; el.placeholder = answer(active)[0] + '…'; focusBlank(active); } else { el.textContent = answer(active)[0]; $('#keys')?.focus({ preventScroll: true }); }
  say(`It starts with ${answer(active)[0]}. Press Hint again for the whole word.`);
};
Do.showAnswers = () => { if (busy()) return; P.peeked = true; left().forEach(i => P.got.add(i)); finish(); };
Do.checkAll = () => {
  if (busy()) return;
  const todo = left(), wrong = [];
  if (!todo.some(i => blankEl(i)?.value.trim())) { toast('Fill in what you remember, then check.'); focusBlank(todo[0]); return; }
  for (const i of todo) {
    const v = verdict(blankEl(i).value, i, state.settings.spelling === 'forgiving');
    if (v === 'right' || v === 'close') { P.got.add(i); P.words++; const w = document.createElement('span'); w.className = 'got fresh'; w.textContent = answer(i); blankEl(i).replaceWith(w); } else { P.missed++; blankEl(i).classList.add('no'); wrong.push(i); }
  }
  if (!wrong.length) return finish();
  Host.buzz('no');
  keepPlace();
  toast(`${plural(wrong.length, 'word')} still to fix.`);
  focusBlank(wrong[0]);
  blankEl(wrong[0]).select();
};

// ---------------------------------------------------------------- finishing
function finish() {
  const { v } = P, t = today(), R = Core.roundsPerDay();
  clearTimeout(settle);
  P.misses += P.missed;
  if (!P.done.includes(P.id)) P.done.push(P.id);
  Core.record(state, t, { words: P.got.size, misses: P.missed });
  P.keyed = '';
  P.typed = null;
  const clean = P.peeked ? 'With some help this time.' : P.missed ? `${plural(P.missed, 'slip')}.` : 'No mistakes.';
  if (P.kind === 'extra') { P.phase = 'verse'; P.clean = clean; save(); const mine = P; if (calm()) return Nav.refresh(); return void setTimeout(() => { if (P === mine && Nav.here().name === 'practice') Nav.refresh(); }, 520); }
  if (P.kind === 'review') {
    Core.finishReview(v, t, state.settings.reviews === 'spaced', !P.peeked && P.missed <= Math.ceil(P.tokens.length / 12));
    P.phase = 'verse';
  } else if (Core.finishRound(v, t)) P.phase = 'verse';
  else {
    P.phase = 'round';
    P.next = state.settings.order === 'mixed' ? following() || P.id : P.id;
    P.said = `Round ${v.rounds} of ${R} done. ${clean}`;
    say(P.said);
  }
  P.clean = clean;
  Host.buzz(P.phase === 'round' ? 'tick' : 'win');
  save();
  // Give the last word a moment to land before anything else changes.
  const mine = P, phase = P.phase, then = phase === 'round' ? closeRound : Nav.refresh;
  P.closed = false;
  if (calm()) then(); else setTimeout(() => { if (P === mine && P.phase === phase && !P.closed && Nav.here().name === 'practice') then(); }, phase === 'round' ? 260 : 520);
}
/** A round is done: fill in its bar and swap the buttons, leaving the verse alone. */
function closeRound() {
  P.closed = true;
  const bars = $$('.bars i');
  if (!bars.length || !$('#foot')) return Nav.refresh();
  bars.forEach((b, i) => { if (i < P.v.rounds) { b.className = 'on'; b.textContent = ''; } });
  $$('.blank').forEach(b => { const w = document.createElement('span'); w.className = 'got fresh'; w.textContent = answer(+b.dataset.i); b.replaceWith(w); });
  redrawFoot();
  rest();
}
Do.haveRead = () => {
  if (busy()) return;
  Host.hush();
  Core.finishReading(P.v, today());
  Core.record(state, today(), { words: 0 });
  P.done.push(P.id);
  P.phase = 'verse';
  Host.buzz('win');
  save();
  Nav.refresh();
};
Do.nextRound = () => { if (P?.phase !== 'round') return; P.closed = true; load(P.next || P.id); Nav.refresh(); };
Do.nextVerse = () => { load(P.up); Nav.refresh(); };
Do.sumUp = () => { P.phase = 'all'; Nav.refresh(); };

/** A verse is finished for the day: watch today's paint go on. */
function painted() {
  const { v } = P, now = Core.progress(v), was = Math.min(now, P.before[P.id]);
  P.before[P.id] = now;
  P.up = P.extra ? P.ids[P.ids.indexOf(P.id) + 1] : following();
  const by = Core.memorized(v) && !v.completed, more = P.ids.length > 1 || P.done.length > 1;
  const title = by ? `${Bible.name(v)}, by heart` : P.kind === 'extra' ? 'Nicely done' : P.kind === 'review' ? 'Still know it' : `${Bible.name(v)} is done for today`;
  const line = P.kind === 'extra' ? `${P.clean} This one was just for practice, so your plan hasn’t moved.` : by ? 'Every word, from memory. Reviews start tomorrow to keep it that way.' : standing(v).long.replace(/^(Done for|Read) today\. /, '').replace(/^Known by heart\. /, '');
  say(`${title}. ${line}`);
  return html`<div class="moment mid-all"><div class="m-in">
      ${initial(v, { size: 184, share: now, fresh: now - was })}
      <h1>${title}</h1><p class="lead">${line}</p>
    </div>
    <footer class="p-foot"><div class="actions">${P.kind === 'extra' && !P.up
      ? html`<button class="btn" data-do="again">Go again</button><button class="btn main" data-do="${P.done.length > 1 ? 'sumUp' : 'back'}">Done</button>`
      : P.up ? html`<button class="btn" data-do="back">Stop for now</button><button class="btn main" data-do="nextVerse">Next: ${Bible.name(state.verses[P.up])}</button>`
        : html`<button class="btn main wide" data-do="${more ? 'sumUp' : 'back'}">Done</button>`}</div></footer></div>`;
}
Do.again = () => { load(P.id); Nav.refresh(); };

function summary() {
  const s = Core.streak(state, today()), a = agenda(), tried = P.words + P.misses;
  const facts = [[plural(s.days, 'day'), 'in a row'], P.words && [P.words.toLocaleString(), P.words === 1 ? 'word recalled' : 'words recalled'], tried && P.words && [Math.round((P.words / tried) * 100) + '%', 'right first time']].filter(Boolean);
  return html`<div class="moment mid-all"><div class="m-in">
      <div class="m-row">${P.done.slice(0, 8).map(id => state.verses[id] && initial(state.verses[id], { size: 64 }))}</div>
      <h1>That’s it for today</h1>
      <p class="lead">${a.tomorrow ? `${plural(a.tomorrow, 'verse')} will be waiting tomorrow. Sleep does some of the work from here.` : 'Nothing is due tomorrow. Enjoy the rest.'}</p>
      <dl class="facts">${facts.map(([n, l]) => html`<div><dt>${l}</dt><dd>${n}</dd></div>`)}</dl>
    </div><footer class="p-foot"><div class="actions"><button class="btn main wide" data-do="back">Finish</button></div></footer></div>`;
}

Do.practiceMenu = () => {
  const s = state.settings, pick = (answer, text, name) => s.answer !== answer && { icon: name, text, run: () => { s.answer = answer; P.bank = null; save(); Nav.refresh(); } };
  const work = P.phase === 'work' && P.kind !== 'read';
  Sheet.menu('Practice options', [
    work && pick('type', 'Type whole words', 'keyboard'), work && pick('letters', 'Type first letters only', 'text_fields'), work && pick('tap', 'Tap the words instead', 'touch_app'),
    Host.canSpeak() && { icon: 'volume_up', text: 'Listen to the verse', run: () => Do.listen({ dataset: { id: P.id } }) },
    !P.extra && Core.due(P.v, today()) && { icon: 'fast_forward', text: 'Skip this verse today', run: () => { P.v.skippedDate = today(); save(); const up = following(); if (up) { load(up); Nav.refresh(); } else Nav.back(); toast('Skipped for today. Nothing is lost.'); } },
  ]);
};
document.addEventListener('pointerdown', e => { if (P?.phase === 'work' && state.settings.answer === 'letters' && e.target.closest('.p-body')) { e.preventDefault(); $('#keys')?.focus({ preventScroll: true }); } });
