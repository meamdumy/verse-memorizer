/* The screens. Each returns its markup; button handlers sit beside the screen that uses them. */

const byline = v => html`${Bible.name(v)} <span>${standing(v).long.split('. ')[0].replace(/\.$/, '')}</span>`;

/** A verse with its painted initial as a drop cap, and small numbers in longer passages. */
function dropcap(v, size) {
  const parts = Bible.books.length && Texts.of(v) ? (v.verseEnd ? Bible.passage(v) : [{ n: v.verse, text: Texts.of(v) }]) : [];
  return parts.map(({ n, text }, i) => {
    if (i) return html` <sup>${n}</sup>${text}`;
    const m = /^[^\p{L}\p{N}]*[\p{L}\p{N}]/u.exec(text);
    return html`<span class="cap" aria-hidden="true">${initial(v, { size })}</span><span class="unseen">${text}</span><span aria-hidden="true">${text.slice(m[0].length)}</span>`;
  });
}

function row(v, { act = 'openVerse', end } = {}) {
  const s = standing(v), R = Core.roundsPerDay();
  const under = v.rounds > 0 && s.now && !v.completed && html`<span class="pips" aria-hidden="true">${Array.from({ length: R }, (_, i) => html`<i class="${i < v.rounds ? 'on' : ''}"></i>`)}</span>`;
  return html`<li><button class="row" data-do="${act}" data-id="${v.id}" data-ids="${v.id}" data-key="${v.id}">${initial(v)}<span class="txt"><b>${Bible.name(v)}</b><span class="snip">${Texts.of(v)}</span></span><span class="end ${s.now ? 'now' : ''}">${end ?? s.short}${under && html`<br>${under}`}</span></button></li>`;
}
Do.openVerse = el => (wide() && Nav.here().name === 'verses' ? select(el.dataset.id) : Nav.go('verse', { id: el.dataset.id }));

// ================================================================ Home
function greeting() {
  const h = new Date().getHours(), name = state.settings.name;
  return (h < 4 ? 'Still up' : h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening') + (name ? `, ${name}` : '');
}
/** The next verse as it will look in practice: some words already gone. */
function teaser(v) {
  if (v.stage === 1) return dropcap(v, 104);
  const k = Core.tokenize(Texts.of(v)), day = today(), seed = [...(v.id + day)].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
  let r = seed;
  const rnd = () => ((r = (r * 1103515245 + 12345) >>> 0) / 4294967296);
  const gone = new Set(v.open ? v.open.hidden.filter(i => !v.open.got.includes(i)) : v.completed ? k.map((_, i) => i) : Core.drawExtra(Core.hiddenShare(v.stage), k.length, rnd));
  const show = k.slice(0, 26);
  return html`<span class="cap" aria-hidden="true">${initial(v, { size: 104 })}</span><span class="unseen">${gone.size} of ${k.length} words are hidden</span><span aria-hidden="true">${show.map((t, i) => html`${gone.has(i) ? html`<i class="gap" style="width:${raw(Math.max(1.1, t.core.length * 0.46).toFixed(2))}em"></i>` : i ? html`${t.pre}${t.core}` : t.core.slice(1)}${t.post}${t.space ? ' ' : ''}`)}${k.length > 26 ? '…' : ''}</span>`;
}
function week() {
  const t = today(), s = Core.streak(state, t);
  const days = Array.from({ length: 7 }, (_, i) => Core.addDays(t, i - 6));
  return html`<button class="week" data-do="tab" data-tab="progress" aria-label="${s.days ? `${plural(s.days, 'day')} in a row.` : 'No streak yet.'} See your progress"><span class="w-n"><b>${s.days}</b> ${s.days === 1 ? 'day' : 'days'} in a row</span><span class="w-d" aria-hidden="true">${days.map(d => html`<span class="${state.log[d]?.r ? 'on' : state.log[d]?.skip ? 'rest' : ''} ${d === t ? 'now' : ''}"><i></i>${DAYNAMES[Core.parseDay(d).getDay()][0]}</span>`)}</span></button>`;
}
const gear = html`<button class="iconbtn hide-wide" data-do="go" data-to="settings" aria-label="Settings">${raw('<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">' + ICONS.settings + '</svg>')}</button>`;

Pages.home = {
  view() {
    const a = agenda(), all = verses(), date = new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });
    const head = html`${top(greeting(), gear)}<p class="when">${date}</p>`;
    if (!all.length) return html`${head}<div class="col blankstate"><h2>Which verse would you like to know by heart?</h2><p class="lead">Pick one to begin. Today you only read it. From tomorrow, a few words go missing each day until you don’t need them.</p>${starters()}<div class="actions"><button class="btn main" data-do="tab" data-tab="add">${icon('search')}Find another verse</button></div></div>`;
    const next = a.due[0], ids = a.due.map(v => v.id).join(' ');
    let hero;
    if (next) {
      const going = next.open?.got.length || (next.rounds && !next.completed);
      hero = html`<button class="hero" data-do="start" data-ids="${ids}" aria-label="Practice ${Bible.name(next)}"><span class="verse" style="--fit:${raw(Math.min(1.62, fit(Texts.of(next))))}">${teaser(next)}</span></button>
        <p class="cite">${byline(next)}</p>
        <button class="btn main wide big" data-do="start" data-ids="${ids}">${icon('play_arrow')}${going ? 'Continue' : next.stage === 1 && a.due.length === 1 ? 'Read it' : 'Start today’s practice'}</button>
        <p class="quiet mid">${plural(a.due.length, 'verse')}, about ${plural(a.minutes, 'minute')}</p>`;
    } else if (a.skipped.length && !state.log[today()]?.r) {
      hero = html`<div class="rested"><h2>Today is a rest day</h2><p class="lead">You skipped ${plural(a.skipped.length, 'verse')}. Nothing is lost, and ${a.skipped.length === 1 ? 'it' : 'they'} will pick up where you left off tomorrow.</p><div class="actions"><button class="btn" data-do="unskipAll">${icon('undo')}Practice after all</button></div></div>`;
    } else {
      const recent = all.filter(v => Core.finishedToday(v, today()) || v.lastReviewDate === today() || (v.stageStartDate > today() && v.stage > 1));
      hero = html`<div class="rested"><div class="m-row">${(recent.length ? recent : all).slice(0, 5).map(v => initial(v, { size: 64 }))}</div><h2>Done for today</h2><p class="lead">${a.tomorrow ? `${plural(a.tomorrow, 'verse')} tomorrow. Sleep is part of learning these.` : 'Nothing is due tomorrow either.'}</p><div class="actions">${a.resting.length > 0 && html`<button class="btn" data-do="start" data-extra data-ids="${Core.shuffle(a.resting.map(v => v.id))[0]}">Practice anyway</button>`}<button class="btn outline" data-do="tab" data-tab="add">${icon('add')}Add a verse</button></div></div>`;
    }
    const later = [...a.resting, ...(next ? a.skipped : [])];
    return html`${head}<div class="home-grid"><section class="today">${hero}</section><div class="side">
      ${a.due.length > 1 && html`<h2 class="sec"><span>Also today</span><button class="link" data-do="skipAll">Skip today</button></h2><ul class="rows">${a.due.slice(1).map(v => row(v, { act: 'start' }))}</ul>`}
      ${tipSpaced(all)}
      ${week()}
      ${later.length > 0 && html`<details class="later"><summary>${plural(later.length, 'verse')} resting${icon('expand_more')}</summary><ul class="rows">${later.map(v => row(v))}</ul></details>`}
      ${a.due.length === 1 && html`<button class="link lone" data-do="skipAll">Skip today</button>`}
    </div></div>`;
  },
};
function tipSpaced(all) {
  const n = all.filter(v => v.completed).length;
  if (state.settings.reviews !== 'daily' || state.settings.tipSpaced || n < 6) return '';
  return html`<aside class="tip"><p><b>You know ${n} verses by heart.</b> Reviewing all of them every day adds up. Spacing them out keeps them just as fresh in less time.</p><div class="actions"><button class="btn bare" data-do="tipNo">Keep daily</button><button class="btn" data-do="tipYes">Space them out</button></div></aside>`;
}
Do.tipNo = () => { state.settings.tipSpaced = true; save(); Nav.refresh(); };
Do.tipYes = () => { state.settings.tipSpaced = true; change('reviews', 'spaced'); toast('Reviews are spaced out now.', { undo: () => change('reviews', 'daily') }); };

function starters() {
  return html`<ul class="rows">${THEMES[0].refs.slice(0, 4).map(r => suggestion(r, state.settings.lastAddTr, THEMES[0].name))}</ul>`;
}
Do.skipAll = () => {
  const t = today(), due = agenda().due;
  due.forEach(v => { v.skippedDate = t; });
  if (!state.log[t]?.r) Core.entry(state, t).skip = true;
  save();
  Nav.refresh();
  toast('Today’s skipped. Nothing is lost.', { undo: () => unskip(due) });
};
function unskip(list) {
  list.forEach(v => { v.skippedDate = null; });
  if (state.log[today()]) delete state.log[today()].skip;
  save();
  Nav.refresh();
}
Do.unskipAll = () => unskip(verses().filter(v => v.skippedDate === today()));

// ================================================================ Your verses
const shelf = { filter: 'all', q: '', sel: null };
const viewMode = () => (store?.getItem('vm_view') === 'shelf' ? 'shelf' : 'list');
const FILTERS = { all: () => true, learning: v => !Core.memorized(v), heart: v => Core.memorized(v) };
function matching() {
  const q = Bible.plain(shelf.q), test = FILTERS[shelf.filter] || (v => v.tags.includes(shelf.filter.slice(4)));
  const order = store?.getItem('vm_sort') || 'new';
  const by = { new: (a, b) => b.addedAt - a.addedAt, bible: (a, b) => (Bible.find(a.abbrev)?.index - Bible.find(b.abbrev)?.index) || a.chapter - b.chapter || a.verse - b.verse, progress: (a, b) => Core.progress(b) - Core.progress(a) };
  return verses().filter(v => test(v) && (!q || Bible.plain(Bible.name(v) + ' ' + Texts.of(v) + ' ' + v.note).includes(q))).sort(by[order]);
}
Pages.verses = {
  view(params) {
    catchUp();
    const all = verses(), tags = [...new Set(all.flatMap(v => v.tags))].sort();
    if (shelf.filter.startsWith('tag:') && !tags.includes(shelf.filter.slice(4))) shelf.filter = 'all';
    const heart = all.filter(Core.memorized).length;
    const head = top('Your verses', all.length > 0 && html`<button class="iconbtn" data-do="sortVerses" aria-label="Sort">${icon('sort')}</button><button class="iconbtn" data-do="toggleView" aria-label="${viewMode() === 'list' ? 'Show as a gallery' : 'Show as a list'}">${icon(viewMode() === 'list' ? 'grid_view' : 'view_list')}</button>`);
    if (!all.length) return html`${head}<div class="col blankstate"><h2>No verses yet</h2><p class="lead">Every verse you add gets its own painted initial. It fills with color as you learn, and turns gold when you know it by heart.</p><div class="actions"><button class="btn main" data-do="tab" data-tab="add">${icon('add')}Add your first verse</button></div></div>`;
    const chip = (id, text, n) => html`<button class="chip" data-do="filter" data-f="${id}" data-key="f-${id}" aria-pressed="${is(shelf.filter === id)}">${text}${n !== undefined && html` <span class="n">${n}</span>`}</button>`;
    const list = html`${all.length > 5 && html`<label class="field">${icon('search')}<input id="vq" data-key="vq" type="search" placeholder="Search your verses" aria-label="Search your verses" value="${shelf.q}" autocomplete="off"></label>`}
      <div class="chips" role="group" aria-label="Show">${chip('all', 'All', all.length)}${chip('learning', 'Learning', all.length - heart)}${chip('heart', 'By heart', heart)}${tags.map(t => chip('tag:' + t, t))}</div>${shelf.filter.startsWith('tag:') && html`<button class="btn set" data-do="practiceSet">${icon('play_arrow')}Practice ${shelf.filter.slice(4)}</button>`}<div id="vlist">${listed()}</div>`;
    if (!wide()) return html`${head}<div class="col">${list}</div>`;
    const sel = state.verses[params.sel || shelf.sel] || matching()[0] || all[0];
    shelf.sel = sel.id;
    return html`<div class="split"><div class="pane">${head}${list}</div><article class="pane reading-pane" id="detail" aria-label="${Bible.name(sel)}">${verseBody(sel)}</article></div>`;
  },
};
const unbroken = name => { const i = name.lastIndexOf(' '); return html`${name.slice(0, i)} <span class="nb">${name.slice(i + 1)}</span>`; };
function listed() {
  const list = matching();
  if (!list.length) return html`<p class="quiet none">${shelf.q ? `Nothing in your verses matches “${shelf.q}”.` : 'Nothing here yet.'}</p>`;
  if (viewMode() === 'shelf') return html`<div class="shelf">${list.map(v => html`<button data-do="openVerse" data-id="${v.id}" data-key="${v.id}">${initial(v, { size: 128 })}<span>${unbroken(Bible.name(v))}<small>${standing(v).short}</small></span></button>`)}</div>`;
  return html`<ul class="rows picks">${list.map(v => row(v))}</ul>`;
}
function markSelected() { $$('#vlist [data-id]').forEach(b => b.classList.toggle('sel', wide() && b.dataset.id === shelf.sel)); }
Pages.verses.mount = markSelected;
document.addEventListener('input', e => { if (e.target.id === 'vq') { shelf.q = e.target.value; $('#vlist').innerHTML = put(listed()); markSelected(); } });
const swap = () => { Nav.refresh(); $('#vlist')?.classList.add('swap'); };
Do.filter = el => { shelf.filter = el.dataset.f; swap(); };
Do.toggleView = () => { try { store.setItem('vm_view', viewMode() === 'list' ? 'shelf' : 'list'); } catch { /* fine */ } swap(); };
Do.practiceSet = () => { const t = today(), set = matching(), due = set.filter(v => Core.due(v, t)); startPractice((due.length ? due : Core.shuffle(set)).map(v => v.id), { extra: !due.length }); };
Do.sortVerses = () => Sheet.menu('Sort by', [['new', 'Newest first', 'schedule'], ['bible', 'Order in the Bible', 'menu_book'], ['progress', 'Closest to memorized', 'trending_up']].map(([k, text, name]) => ({ icon: name, text, run: () => { try { store.setItem('vm_sort', k); } catch { /* fine */ } swap(); } })));
function select(id) {
  shelf.sel = id;
  const pane = $('#detail'), v = state.verses[id];
  pane.innerHTML = put(verseBody(v));
  pane.setAttribute('aria-label', Bible.name(v));
  pane.scrollTop = 0;
  markSelected();
}

// ================================================================ One verse
Pages.verse = {
  tab: 'verses',
  view({ id }) {
    const v = state.verses[id];
    if (!v) return html`${top('Not found')}<p class="lead">This verse isn’t in your list any more.</p>`;
    return html`${top(Bible.name(v), html`<button class="iconbtn" data-do="verseMenu" data-id="${id}" aria-label="More">${icon('more_vert')}</button>`)}<div class="col">${verseBody(v)}</div>`;
  },
};
function track(v) {
  const total = Core.daysTotal(), done = Core.memorized(v) ? total : Core.dayNumber(v) - (Core.finishedToday(v, today()) ? 0 : 1);
  return html`<div class="track" role="img" aria-label="${done} of ${total} days done">${Array.from({ length: total }, (_, i) => html`<i class="${i < done ? 'on' : i === done ? 'now' : ''}"></i>`)}</div>`;
}
function verseBody(v) {
  catchUp();
  const t = today(), s = standing(v), end = finishDay(v), ready = Core.due(v, t), skipped = v.skippedDate === t, pane = wide() && Nav.here().name === 'verses';
  const act = ready ? html`<button class="btn main" data-do="start" data-ids="${v.id}">${icon('play_arrow')}${v.completed ? 'Review it' : v.stage === 1 ? 'Read it' : v.rounds || v.open?.got.length ? 'Continue' : 'Practice'}</button>`
    : skipped ? html`<button class="btn main" data-do="unskipOne" data-id="${v.id}">${icon('undo')}Practice after all</button>`
      : html`<button class="btn" data-do="start" data-extra data-ids="${v.id}">Practice anyway</button>`;
  return html`${pane && html`<header class="top in"><h2>${Bible.name(v)}</h2><button class="iconbtn" data-do="verseMenu" data-id="${v.id}" aria-label="More">${icon('more_vert')}</button></header>`}
    <div class="verse reading" style="--fit:${raw(Math.min(1.7, fit(Texts.of(v))))}">${dropcap(v, 112)}</div>
    <p class="cite">${v.translation === 'bsb' ? 'Berean Standard Bible' : 'World English Bible'}</p>
    ${track(v)}
    <p class="standing">${s.long}${end && end !== t ? ` By heart around ${dayName(end)}.` : ''}</p>
    <div class="actions">${act}${Host.canSpeak() && listenButton(v)}</div>
    <h2 class="sec">Collections</h2>
    <div class="chips wrap">${v.tags.map(tag => html`<button class="chip" aria-pressed="true" data-do="untag" data-id="${v.id}" data-tag="${tag}" aria-label="Remove from ${tag}">${tag}${icon('close')}</button>`)}<button class="chip" data-do="tagSheet" data-id="${v.id}">${icon('add')}${v.tags.length ? 'Another' : 'Add to a collection'}</button></div>
    <h2 class="sec"><label for="note">Your notes</label></h2>
    <textarea class="box" id="note" data-key="note" data-id="${v.id}" placeholder="What does this verse mean to you? A picture or a story can help it stick." maxlength="2000">${v.note}</textarea>`;
}
let noteTimer;
document.addEventListener('input', e => {
  if (e.target.id !== 'note') return;
  const v = state.verses[e.target.dataset.id];
  if (v) { v.note = e.target.value; clearTimeout(noteTimer); noteTimer = setTimeout(save, 350); }
});
const showVerse = id => (wide() && Nav.here().name === 'verses' ? (Nav.refresh(), select(id)) : Nav.refresh());
Do.unskipOne = el => { unskip([state.verses[el.dataset.id]]); };
Do.untag = el => { const v = state.verses[el.dataset.id]; v.tags = v.tags.filter(x => x !== el.dataset.tag); save(); showVerse(v.id); };
Do.tagSheet = el => {
  const v = state.verses[el.dataset.id], known = [...new Set([...verses().flatMap(x => x.tags), ...THEMES.map(t => t.name).slice(1, 9)])].filter(t => !v.tags.includes(t));
  const add = tag => { tag = tag.trim().slice(0, 30); if (tag && !v.tags.includes(tag)) { v.tags.push(tag); save(); } Sheet.close(); showVerse(v.id); };
  Sheet.open(html`<h2>Add to a collection</h2><form class="inline"><label class="field"><input name="tag" placeholder="New collection" aria-label="New collection" maxlength="30" autocomplete="off"></label><button class="btn main">Add</button></form><div class="chips wrap">${known.slice(0, 14).map(t => html`<button class="chip" data-tag="${t}">${t}</button>`)}</div>`, { label: 'Add to a collection' });
  $('form', Sheet.now.el).onsubmit = e => { e.preventDefault(); add(e.target.tag.value); };
  $$('[data-tag]', Sheet.now.el).forEach(b => { b.onclick = () => add(b.dataset.tag); });
};
Do.verseMenu = el => {
  const v = state.verses[el.dataset.id], ref = `${Texts.of(v)}\n${Bible.name(v)} (${v.translation.toUpperCase()})`, t = today();
  Sheet.menu(Bible.name(v), [
    { icon: 'share', text: 'Share', run: () => Host.share(ref) },
    { icon: 'content_copy', text: 'Copy', run: () => Host.copy(ref, 'Verse copied.') },
    { icon: 'menu_book', text: 'Read the chapter', run: () => Nav.go('reader', { tr: v.translation, book: v.abbrev, chapter: v.chapter, at: v.verse }) },
    Core.due(v, t) && { icon: 'fast_forward', text: 'Skip today', run: () => { v.skippedDate = t; save(); showVerse(v.id); toast('Skipped for today. Nothing is lost.', { undo: () => unskip([v]) }); } },
    v.stage > 1 && { icon: 'restart_alt', text: 'Start over from day 1', run: () => { const was = structuredClone(v); Core.reset(v, t); save(); showVerse(v.id); toast(`${Bible.name(v)} is back to day 1.`, { undo: () => { state.verses[v.id] = was; save(); Nav.refresh(); } }); } },
    { icon: 'delete', text: 'Delete', bad: true, run: () => { if (Nav.here().name === 'verse') Nav.back(); shelf.sel = null; removeVerse(v.id); Nav.refresh(); } },
  ]);
};

// ================================================================ Add
const finder = { q: '', theme: 0, run: 0 };
const VERSIONS = { bsb: ['BSB', 'Berean Standard Bible'], web: ['WEB', 'World English Bible'] };
const versionButton = () => html`<button class="btn bare version" data-do="switchVersion" aria-label="Translation: ${VERSIONS[state.settings.lastAddTr][1]}. Tap to change">${VERSIONS[state.settings.lastAddTr][0]}${icon('expand_more')}</button>`;
function suggestion({ book, chapter, from, to }, tr, tag) {
  const b = Bible.find(book), id = Core.verseId(tr, book, chapter, from, to), v = state.verses[id] || Core.newVerse(tr, book, chapter, from, to, today()), mine = !!state.verses[id];
  const text = Texts.of(v);
  if (!text) return '';
  return html`<li class="find"><button class="row" data-do="openChapter" data-tr="${tr}" data-book="${book}" data-chapter="${chapter}" data-at="${from}" data-upto="${to || from}">${raw(Initials.svg(id, (/[\p{L}\p{N}]/u.exec(text) || ['·'])[0].toUpperCase(), mine ? Core.progress(state.verses[id]) : 0))}<span class="txt"><b>${Core.label(b, chapter, from, to)}</b><span class="snip two">${mark(text)}</span></span></button><button class="iconbtn plus" data-do="addOne" data-tr="${tr}" data-ref="${book}:${chapter}:${from}:${to || from}" data-tag="${tag || ''}" data-key="+${id}" ${mine ? raw('aria-pressed="true"') : ''} aria-label="${mine ? 'Already added' : `Add ${Core.label(b, chapter, from, to)}`}">${icon(mine ? 'check' : 'add')}</button></li>`;
}
/** Show which words matched the search. */
function mark(text) {
  const want = Bible.plain(finder.q).split(' ').filter(w => w.length > 1);
  if (!want.length || Nav.here().name !== 'add') return text;
  return Core.tokenize(text).map(t => { const w = Core.fold(t.core); return html`${t.pre}${want.some(x => w.startsWith(x)) ? html`<mark>${t.core}</mark>` : t.core}${t.post}${t.space ? ' ' : ''}`; });
}
Do.addOne = el => {
  const [book, c, f, t] = el.dataset.ref.split(':'), v = addVerse(el.dataset.tr, book, +c, +f, +t, el.dataset.tag);
  announce(v ? [v] : [], v ? 0 : 1);
  if (v) { Host.buzz('tick'); if (Nav.here().name === 'home') return Nav.refresh(); el.innerHTML = put(icon('check')); el.setAttribute('aria-pressed', 'true'); }
};
Do.openChapter = el => Nav.go('reader', { tr: el.dataset.tr, book: el.dataset.book, chapter: +el.dataset.chapter, at: +el.dataset.at || null, upto: +el.dataset.upto || null });

Pages.add = {
  view() {
    return html`${top('Add a verse', versionButton())}<div class="col"><label class="field">${icon('search')}<input id="find" data-key="find" type="search" placeholder="John 3:16, or words you remember" aria-label="Search by reference or by words you remember" value="${finder.q}" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" enterkeyhint="search"></label><div id="found">${finder.q ? '' : ideas()}</div></div>`;
  },
  mount() { if (finder.q) find(); if (wide()) $('#find').focus({ preventScroll: true }); },
};
function ideas() {
  const s = state.settings, b = Bible.find(s.lastBrowseBook), theme = THEMES[finder.theme];
  return html`<div class="actions browse"><button class="btn" data-do="books">${icon('menu_book')}Browse the Bible</button><button class="btn outline" data-do="openChapter" data-tr="${s.lastAddTr}" data-book="${b.id}" data-chapter="${s.lastBrowseChapter}">${Core.label(b, s.lastBrowseChapter)}${icon('chevron_right')}</button></div>
    <h2 class="sec">Ideas</h2><div class="chips" role="group" aria-label="Themes">${THEMES.map((t, i) => html`<button class="chip" data-do="theme" data-i="${i}" data-key="t${i}" aria-pressed="${is(i === finder.theme)}">${t.name}</button>`)}</div>
    <ul class="rows">${theme.refs.map(r => suggestion(r, s.lastAddTr, finder.theme ? theme.name : ''))}</ul>`;
}
Do.theme = el => { finder.theme = +el.dataset.i; const at = $('.chips', $('#found')).scrollLeft; $('#found').innerHTML = put(ideas()); $('#found .rows').style.animation = 'fade .22s'; $('.chips', $('#found')).scrollLeft = at; };
Do.switchVersion = () => Sheet.menu('Translation', Object.entries(VERSIONS).map(([tr, [, name]]) => ({ icon: state.settings.lastAddTr === tr ? 'check' : 'menu_book', text: name, run: () => { state.settings.lastAddTr = tr; save(); const at = Nav.here(); if (at.name === 'reader') { at.params.tr = tr; picked.clear(); } Nav.refresh(); } })));

let findTimer;
document.addEventListener('input', e => { if (e.target.id === 'find') { finder.q = e.target.value; clearTimeout(findTimer); findTimer = setTimeout(find, 110); } });
async function find() {
  const run = ++finder.run, q = finder.q.trim(), tr = state.settings.lastAddTr, box = $('#found');
  if (!box) return;
  if (!q) { box.innerHTML = put(ideas()); return; }
  const ref = Core.parseRef(q, Bible.books), parts = [];
  if (ref?.error) parts.push(html`<p class="oops">${ref.error}</p>`);
  else if (ref?.from) {
    const one = suggestion({ book: ref.book.id, chapter: ref.chapter, from: ref.from, to: ref.to }, tr);
    parts.push(one ? html`<ul class="rows">${one}</ul>` : html`<p class="quiet none">${VERSIONS[tr][0]} joins this verse to the one before it. Open the chapter to see it.</p>`);
    parts.push(html`<div class="actions"><button class="btn" data-do="openChapter" data-tr="${tr}" data-book="${ref.book.id}" data-chapter="${ref.chapter}" data-at="${ref.from}" data-upto="${ref.to}">${icon('menu_book')}Open ${Core.label(ref.book, ref.chapter)}</button></div>`);
  } else if (ref?.chapter) parts.push(html`<div class="actions"><button class="btn main" data-do="openChapter" data-tr="${tr}" data-book="${ref.book.id}" data-chapter="${ref.chapter}">${icon('menu_book')}Open ${Core.label(ref.book, ref.chapter)}</button></div>`);
  else if (ref) parts.push(html`<h2 class="sec">Books</h2><div class="actions">${Core.findBooks(q, Bible.books).slice(0, 4).map(b => html`<button class="btn" data-do="books" data-book="${b.id}">${b.name}</button>`)}</div>`);
  const top = parts.slice();
  const draw = extra => { if (run === finder.run && $('#found')) $('#found').innerHTML = put([...top, extra]); };
  if (/\d/.test(q) || Bible.plain(q).length < 3) return draw(top.length ? '' : html`<p class="quiet none">Keep typing: a reference like “Rom 8:28”, or a few words from the verse.</p>`);
  if (!top.length) draw(html`<p class="quiet none">Searching…</p>`); else draw('');
  const r = await Bible.search(tr, q, { known: FAMOUS, cancelled: () => run !== finder.run });
  if (!r || run !== finder.run) return;
  if (!r.total) return draw(top.length ? '' : html`<p class="quiet none">No verse in the ${VERSIONS[tr][0]} has those words. Try fewer words, or switch translation at the top.</p>`);
  draw(html`<h2 class="sec">${r.total > r.hits.length ? `Best ${r.hits.length} of ${plural(r.total, 'verse')}` : plural(r.total, 'verse')}</h2><ul class="rows">${r.hits.map(h => suggestion({ book: h.book.id, chapter: h.chapter, from: h.verse, to: h.verse }, tr))}</ul>`);
}

/** Choose a book, then a chapter. */
Do.books = el => {
  const go = (book, chapter) => { Sheet.close(); Nav.go('reader', { tr: state.settings.lastAddTr, book, chapter }); };
  const books = html`<h2>Choose a book</h2>${[['Old Testament', 0, 39], ['New Testament', 39, 66]].map(([name, a, b]) => html`<h3 class="sec">${name}</h3><div class="books">${Bible.books.slice(a, b).map(x => html`<button data-b="${x.id}">${x.name}</button>`)}</div>`)}`;
  const chapters = b => html`<h2>${b.name}</h2><p>Choose a chapter.</p><div class="nums">${b.chapters.map((_, i) => html`<button data-c="${i + 1}" aria-label="Chapter ${i + 1}">${i + 1}</button>`)}</div><div class="actions"><button class="btn bare" data-all>${icon('arrow_back')}All books</button></div>`;
  const sheet = Sheet.open('', { broad: true, label: 'Choose a passage' });
  const show = id => {
    const b = id && Bible.find(id);
    sheet.el.innerHTML = put(b ? chapters(b) : books);
    sheet.el.scrollTop = 0;
    $$('[data-b]', sheet.el).forEach(x => { x.onclick = () => (Bible.find(x.dataset.b).chapters.length === 1 ? go(x.dataset.b, 1) : show(x.dataset.b)); });
    $$('[data-c]', sheet.el).forEach(x => { x.onclick = () => go(b.id, +x.dataset.c); });
    if (b) $('[data-all]', sheet.el).onclick = () => show();
  };
  show(el?.dataset?.book);
};

// ================================================================ Reader
const picked = new Set();
Pages.reader = {
  tab: 'add',
  view(p) {
    const b = Bible.find(p.book), s = state.settings, text = Bible.book(p.tr, p.book)[p.chapter - 1] || [];
    if (p.key !== p.tr + p.book + p.chapter) { picked.clear(); p.key = p.tr + p.book + p.chapter; }
    if (s.lastBrowseBook !== p.book || s.lastBrowseChapter !== p.chapter) { s.lastBrowseBook = p.book; s.lastBrowseChapter = p.chapter; setTimeout(() => whenIdle(save), 400); }
    const mine = new Set(verses().filter(v => v.translation === p.tr && v.abbrev === p.book && v.chapter === p.chapter).flatMap(v => Array.from({ length: (v.verseEnd || v.verse) - v.verse + 1 }, (_, i) => v.verse + i)));
    // Coming from a suggestion or a search, the verse you tapped is already chosen.
    if (p.upto) { for (let n = p.at; n <= p.upto; n++) if (text[n - 1] && !mine.has(n)) picked.add(n); p.upto = null; }
    const prev = b.index > 0 || p.chapter > 1, next = b.index < 65 || p.chapter < b.chapters.length;
    return html`<div class="scroll" data-scroll>${top(raw(put(html`<button class="pick" data-do="books" data-book="${p.book}">${Core.label(b, p.chapter)}${icon('expand_more')}</button>`)), versionButton())}
      <div class="col reader"><div class="picktip"><p class="quiet">Tap the verses you want to learn.</p><button class="link" data-do="pickAll" id="pickall">${picked.size ? 'Clear' : 'Select all'}</button></div>
      <div class="chapter">${text.map((t, i) => t && html`<button class="v${mine.has(i + 1) ? ' mine' : ''}" data-do="pick" data-n="${i + 1}" id="v${i + 1}" aria-pressed="${is(picked.has(i + 1))}"><sup>${i + 1}</sup>${t}${mine.has(i + 1) && html`<span class="unseen"> (already in your verses)</span>`}</button> `)}</div>
      <div class="actions turn">${prev && html`<button class="btn outline" data-do="turn" data-by="-1">${icon('chevron_left')}Previous</button>`}${next && html`<button class="btn outline" data-do="turn" data-by="1">Next${icon('chevron_right')}</button>`}</div></div></div>
      <div class="pickbar" id="pickbar" ${picked.size ? '' : raw('hidden')}>${pickbar(p)}</div>`;
  },
  mount(el, p) {
    if (!p.at) return;
    const v = $('#v' + p.at, el);
    p.at = null;
    if (v) { v.scrollIntoView({ block: 'center' }); v.classList.add('found'); }
  },
};
const chosen = () => [...picked].sort((a, b) => a - b);
const joined = list => list.length > 1 && list.at(-1) - list[0] === list.length - 1;
function pickbar(p) {
  const list = chosen(), b = Bible.find(p.book);
  if (!list.length) return '';
  const run = joined(list), name = run || list.length === 1 ? Core.label(b, p.chapter, list[0], list.at(-1)) : plural(list.length, 'verse');
  return html`<span class="p-name"><b>${name}</b>${run && html`<small>How would you like to learn them?</small>`}</span><div class="actions">${run ? html`<button class="btn" data-do="addPicked">One by one</button><button class="btn main" data-do="addPicked" data-whole>As one passage</button>` : html`<button class="btn main" data-do="addPicked">${icon('add')}Add ${list.length > 1 ? 'them' : ''}</button>`}</div>`;
}
Do.pick = el => {
  const n = +el.dataset.n, on = !picked.has(n);
  if (on) picked.add(n); else picked.delete(n);
  el.setAttribute('aria-pressed', on);
  showPicked();
};
function showPicked() {
  const bar = $('#pickbar');
  bar.hidden = !picked.size;
  bar.innerHTML = put(pickbar(Nav.here().params));
  $('#pickall').textContent = picked.size ? 'Clear' : 'Select all';
}
Do.pickAll = () => {
  const all = $$('.chapter .v'), on = !picked.size;
  picked.clear();
  all.forEach(v => { if (on && !v.classList.contains('mine')) picked.add(+v.dataset.n); v.setAttribute('aria-pressed', is(picked.has(+v.dataset.n))); });
  if (on && !picked.size) toast('You already have every verse in this chapter.');
  showPicked();
};
Do.addPicked = el => {
  const p = Nav.here().params, list = chosen(), text = n => Bible.verse(p.tr, p.book, p.chapter, n);
  const jobs = 'whole' in el.dataset ? [[list[0], list.at(-1)]] : list.filter(text).map(n => [n, n]);
  const added = jobs.map(([a, b]) => addVerse(p.tr, p.book, p.chapter, a, b)).filter(Boolean);
  picked.clear();
  announce(added, jobs.length - added.length);
  Nav.refresh();
};
Do.turn = el => {
  const p = Nav.here().params, by = +el.dataset.by;
  let b = Bible.find(p.book), c = p.chapter + by;
  if (c < 1) { b = Bible.books[b.index - 1]; c = b.chapters.length; } else if (c > b.chapters.length) { b = Bible.books[b.index + 1]; c = 1; }
  Object.assign(p, { book: b.id, chapter: c, at: null, upto: null });
  Nav.refresh();
  Nav.scroller().scrollTop = 0;
  $('.chapter', Nav.el).classList.add(by > 0 ? 'on-next' : 'on-prev');
};

// ================================================================ Progress
const milestones = () => {
  const all = verses(), heart = all.filter(Core.memorized), best = Math.max(state.settings.bestStreak, Core.streak(state, today()).days), n = Object.values(state.log).reduce((s, e) => s + e.w, 0);
  return [
    ['First verse by heart', heart.length, 1, '1'], ['7 days in a row', best, 7, '7'], ['1,000 words recalled', n, 1000, '1k'], ['A whole passage by heart', heart.filter(v => v.verseEnd).length, 1, '¶'],
    ['30 days in a row', best, 30, '30'], ['10 verses by heart', heart.length, 10, '10'], ['100 days in a row', best, 100, 'C'], ['10,000 words recalled', n, 10000, '10k'],
  ].map(([name, have, need, short]) => ({ name, short, have: Math.min(have, need), need, share: Math.min(1, have / need) }));
};
/** One shape per shade, however many weeks there are. */
function calendar(days, level, t) {
  const by = {}, box = (i, s = 10) => { const x = Math.floor(i / 7) * 12, y = (i % 7) * 12; return `M${x + 2.5} ${y}h${s - 5}q2.5 0 2.5 2.5v${s - 5}q0 2.5 -2.5 2.5h${5 - s}q-2.5 0 -2.5 -2.5v${5 - s}q0 -2.5 2.5 -2.5z`; };
  days.forEach((d, i) => { (by[level(d)] ??= []).push(box(i)); });
  const now = days.indexOf(t), w = Math.ceil(days.length / 7) * 12 - 2;
  return raw(`<svg class="cells" viewBox="-2 -2 ${w + 4} 86" aria-hidden="true"><path class="l0" d="${Object.entries(by).filter(([k]) => k !== 'x').map(([, v]) => v.join('')).join('')}"/><g>${['1', '2', '3', 'r'].map(k => by[k] ? `<path class="l${k}" d="${by[k].join('')}"/>` : '').join('')}</g><path class="now" d="${box(now)}"/></svg>`);
}
let drawnOnce = false; // the calendar and bars draw themselves in once, not on every visit
Pages.progress = {
  mount() { drawnOnce = true; },
  view() {
    catchUp();
    const t = today(), s = Core.streak(state, t), all = verses(), heart = all.filter(Core.memorized).length;
    const sum = Object.values(state.log).reduce((a, e) => ({ w: a.w + e.w, m: a.m + e.m, r: a.r + e.r }), { w: 0, m: 0, r: 0 });
    const facts = [[heart, 'by heart'], [all.length - heart, 'still learning'], [sum.w, 'words recalled'], sum.w && [Math.round((sum.w / (sum.w + sum.m)) * 100) + '%', 'right first time']].filter(Boolean);
    const weeks = wide() ? 30 : Math.max(12, Math.min(22, Math.floor((innerWidth - 74) / 20))), start = Core.addDays(t, -((weeks - 1) * 7 + Core.parseDay(t).getDay()));
    const cells = Array.from({ length: weeks * 7 }, (_, i) => Core.addDays(start, i)), months = [];
    for (let w = 0; w < weeks; w++) { const d = Core.parseDay(cells[w * 7]); months.push(d.getDate() <= 7 ? d.toLocaleDateString(undefined, { month: 'short' }) : ''); }
    const level = d => { const r = state.log[d]?.r || 0; return d > t ? 'x' : r > 9 ? 3 : r > 4 ? 2 : r ? 1 : state.log[d]?.skip ? 'r' : 0; };
    const practiced = Object.values(state.log).filter(e => e.r).length;
    const soon = all.filter(v => !Core.memorized(v)).map(v => ({ v, d: finishDay(v) })).sort((a, b) => (a.d < b.d ? -1 : 1)).slice(0, 3);
    return html`${top('Progress', gear)}<div class="col${drawnOnce ? '' : ' first'}">
      <p class="streak"><b>${s.days}</b><span>${s.days === 1 ? 'day' : 'days'} in a row${s.best > s.days ? html`<small>Your best is ${s.best}</small>` : s.days > 1 ? html`<small>Your best yet</small>` : ''}</span></p>
      <p class="quiet">${s.today ? 'Today’s practice is in.' : s.days ? 'Practice today to keep it going. Days you skip on purpose don’t break it.' : 'Finish any round today to start one.'}</p>
      <figure class="cal" style="--w:${weeks}" role="img" aria-label="You practiced on ${plural(practiced, 'day')}"><div class="months" aria-hidden="true">${months.map(m => html`<span>${m}</span>`)}</div>${calendar(cells, level, t)}</figure>
      <dl class="facts">${facts.map(([n, l]) => html`<div><dt>${l}</dt><dd>${typeof n === 'number' ? n.toLocaleString() : n}</dd></div>`)}</dl>
      ${soon.length > 0 && html`<h2 class="sec">Next to turn gold</h2><ul class="rows">${soon.map(({ v, d }) => row(v, { end: html`<span class="when-gold">${dayName(d)[0].toUpperCase() + dayName(d).slice(1)}</span>` }))}</ul>`}
      <h2 class="sec">Milestones</h2><ul class="miles">${milestones().map(m => html`<li>${raw(Initials.svg('mile:' + m.name, m.short, m.share, { size: 56 }))}<span><b>${m.name}</b><small>${m.share === 1 ? 'Reached' : m.need > 1 ? `${m.have.toLocaleString()} of ${m.need.toLocaleString()}` : 'Not yet'}</small></span></li>`)}</ul>
    </div>`;
  },
};

// ================================================================ Settings
function change(key, value) {
  const s = state.settings;
  s[key] = value;
  if (key === 'reviews') Core.setReviewStyle(verses(), value === 'spaced', today());
  Core.configure(s);
  if (key === 'rounds') verses().forEach(v => Core.settle(v, today()));
  if (['theme', 'palette', 'hue', 'textSize', 'face'].includes(key)) {
    save();
    const look = () => { Theme.apply(s); Nav.refresh(); };
    // One picture of the screen fades into the next, so nothing is ever half changed.
    if (!document.startViewTransition || calm() || document.hidden) return look();
    const fade = document.startViewTransition(look);
    fade.ready.catch(() => { /* another change came along first */ });
    fade.finished.catch(() => {});
    return;
  }
  save();
  Nav.refresh();
}
Do.set = el => {
  const { k, v } = el.dataset;
  $$(`[data-k="${k}"]`, Nav.el).forEach(b => b.setAttribute('aria-pressed', is(b === el))); // show the choice at once
  change(k, /^\d+$/.test(v) ? +v : v);
  Host.buzz('tick');
};
const choice = (key, title, options, note) => html`<div class="opt"><div class="o-t" id="o-${key}">${title}${note && html`<small>${note}</small>`}</div><div class="seg" role="group" aria-labelledby="o-${key}">${options.map(([v, text]) => html`<button data-do="set" data-k="${key}" data-v="${v}" data-key="${key}${v}" aria-pressed="${is(state.settings[key] === v)}">${text}</button>`)}</div></div>`;
const toggle = (key, title, note) => html`<label class="opt line"><span class="o-t">${title}${note && html`<small>${note}</small>`}</span><span class="switch"><input type="checkbox" role="switch" data-toggle="${key}" data-key="${key}" ${state.settings[key] ? raw('checked') : ''}><i></i></span></label>`;

Pages.settings = {
  tab: 'home', navAs: 'settings',
  view() {
    const s = state.settings, mode = document.documentElement.dataset.mode, perm = Host.permission();
    const sample = verses()[0] || Core.newVerse(s.lastAddTr, 'ps', 23, 1, 1, today());
    const swatch = (id, name, pigment) => { const c = Theme.tokens(pigment, mode); return html`<button class="swatch" data-do="set" data-k="palette" data-v="${id}" data-key="p-${id}" aria-pressed="${is(s.palette === id)}">${raw(Initials.svg('swatch:' + id, name[0], 0.62, { size: 60, own: c }))}<span>${name}</span></button>`; };
    const time = `${String(s.notifHour).padStart(2, '0')}:${String(s.notifMin).padStart(2, '0')}`;
    const reminder = !s.notifEnabled ? '' : perm === 'none' ? html`<p class="hintline">This browser can’t show reminders. The Android app can, even when it’s closed.</p>`
      : perm === 'denied' ? html`<p class="hintline bad">Notifications are blocked for this app.${Host.app ? html` <button class="link" data-do="notifySettings">Open settings</button>` : ' You can allow them in your browser’s site settings.'}</p>`
        : perm === 'default' ? html`<button class="btn" data-do="askNotify">${icon('notifications')}Allow reminders</button>`
          : html`<p class="hintline">${Host.app ? `You’ll get a nudge at ${Host.clock()} on days when something is due.` : `You’ll get a nudge at ${Host.clock()} if this page is open somewhere. For reminders any time, use the Android app.`}</p>`;
    return html`${top('Settings')}<div class="col settings">
      <section><h2>Look</h2>
        <div class="sample"><div class="verse" style="--fit:1.3">${dropcap(sample, 76)}</div></div>
        <div class="swatches" role="group" aria-label="Color">${Object.entries(Theme.PIGMENTS).map(([id, p]) => swatch(id, p.name, p))}${swatch('custom', 'Custom', { hue: s.hue, chroma: 0.14 })}${Host.hasWallpaper() && swatch('wallpaper', 'Wallpaper', Theme.pigmentOf({ palette: 'wallpaper' }))}</div>
        ${s.palette === 'custom' && html`<label class="opt"><span class="o-t">Your color</span><input type="range" class="hue" min="0" max="359" value="${s.hue}" data-hue data-key="hue" aria-label="Hue"></label>`}
        ${choice('theme', 'Theme', [['system', 'Auto'], ['light', 'Light'], ['dark', 'Dark'], ['amoled', 'Black']])}
        ${choice('textSize', 'Verse size', [['small', 'Small'], ['normal', 'Medium'], ['large', 'Large'], ['xlarge', 'Huge']])}
        ${choice('face', 'Verse typeface', [['serif', 'Serif'], ['sans', 'Sans'], ['clear', 'Extra clear']])}
        ${choice('initials', 'Painted initials', [['palette', 'Match the color'], ['books', 'Color by book']])}
      </section>
      <section><h2>Practice</h2>
        ${choice('answer', 'How you answer', [['type', 'Type words'], ['letters', 'First letters'], ['tap', 'Tap words']], { type: 'Type every missing word. The most thorough way.', letters: 'Type only the first letter of each missing word. Quicker, and still from memory.', tap: 'Choose from a few words. Good for one hand or a small screen.' }[s.answer])}
        ${s.answer === 'type' && choice('spelling', 'Spelling', [['forgiving', 'Forgive typos'], ['exact', 'Exact']])}
        ${s.answer === 'type' && choice('check', 'Check my words', [['live', 'As I type'], ['end', 'At the end']])}
        ${choice('rounds', 'Rounds a day', [[3, '3'], [5, '5'], [7, '7']], 'How many times you fill in each verse, each day.')}
        ${choice('pace', 'Pace', [['gentle', '11 days'], ['steady', '6 days'], ['quick', '5 days']], `How long a new verse takes. Each day hides ${Core.PACES[s.pace] * 10}% more of it.`)}
        ${choice('order', 'With several verses', [['single', 'One at a time'], ['mixed', 'Mix them up']])}
        ${choice('reviews', 'Reviewing what you know', [['daily', 'Every day'], ['spaced', 'Spaced out']], s.reviews === 'daily' ? 'Every verse you know by heart comes back each day.' : 'Each clean review doubles the wait until the next: 1 day, 2, 4, a week, and on.')}
        ${toggle('haptics', 'Vibration', 'A small tap when a word is right.')}
      </section>
      <section><h2>Reminders</h2>
        ${toggle('notifEnabled', 'Daily reminder')}
        ${s.notifEnabled && html`<label class="opt line"><span class="o-t">Time</span><input type="time" class="time" data-time data-key="time" value="${time}"></label>${Host.app && toggle('nudge', 'Second nudge at 8 in the evening', 'Only if you haven’t practiced yet.')}`}
        ${reminder}
      </section>
      <section><h2>You</h2>
        <label class="opt"><span class="o-t">Your name<small>Only used to greet you. It never leaves this device.</small></span><span class="field"><input data-name data-key="name" value="${s.name}" maxlength="40" placeholder="Optional" autocomplete="given-name"></span></label>
        <div class="opt"><div class="o-t">Your progress<small>Everything is stored on this device. Save a backup now and then, or to move to another device.</small></div>
          <div class="actions"><button class="btn" data-do="backup">${icon('file_download')}Save a backup</button><button class="btn outline" data-do="restore">${icon('file_upload')}Restore</button></div></div>
        <button class="btn danger" data-do="startOver">${icon('restart_alt')}Start every verse over</button>
      </section>
      <section class="about"><button class="link" data-do="go" data-to="help">How it works</button><p class="quiet small">Verse Memorizer ${VERSION}. The Berean Standard Bible and World English Bible are in the public domain. Works offline, with no account and no tracking.</p></section>
    </div>`;
  },
};
document.addEventListener('change', e => {
  const { toggle: key } = e.target.dataset;
  if (key) { change(key, e.target.checked); if (key === 'notifEnabled' && e.target.checked && Host.permission() === 'default') Host.ask(); }
  if ('time' in e.target.dataset && /^\d\d:\d\d/.test(e.target.value)) { const [h, m] = e.target.value.split(':').map(Number); Object.assign(state.settings, { notifHour: h, notifMin: m, lastNotifiedDate: null }); save(); Nav.refresh(); }
  if ('hue' in e.target.dataset) change('hue', +e.target.value);
});
document.addEventListener('input', e => {
  if ('hue' in e.target.dataset) { state.settings.hue = +e.target.value; Theme.apply(state.settings); }
  if ('name' in e.target.dataset) { state.settings.name = e.target.value.trim().slice(0, 40); save(); }
});
Do.askNotify = () => Host.ask();
Do.notifySettings = () => Host.openNotifySettings();
Do.backup = () => Sheet.menu('Save a backup', [
  { icon: 'file_download', text: 'Save as a file', run: () => Host.saveFile(`verse-memorizer-${today()}.json`, Core.exportText(state)) },
  { icon: 'content_copy', text: 'Copy to the clipboard', run: () => Host.copy(Core.exportText(state), 'Backup copied. Paste it somewhere safe.') },
]);
Do.restore = () => {
  Sheet.open(html`<h2>Restore a backup</h2><p>This replaces the verses and progress on this device with the ones in your backup.</p><div class="actions"><label class="btn main">${icon('file_upload')}Choose a file<input type="file" accept=".json,application/json,text/plain" class="unseen"></label></div><p class="or">or paste it here</p><textarea class="box" aria-label="Backup text" placeholder="Paste your backup" rows="4"></textarea><p class="oops" role="alert" hidden></p><div class="actions"><button class="btn bare" data-do="closeSheet">Cancel</button><button class="btn" data-use>Restore</button></div>`, { label: 'Restore a backup' });
  const el = Sheet.now.el, oops = $('.oops', el);
  const use = text => {
    const r = Core.importText(text);
    if (r.error) { oops.textContent = r.error; oops.hidden = false; return; }
    const was = state;
    Sheet.close();
    adopt(r.state);
    save();
    Nav.refresh();
    toast(`${plural(r.count, 'verse')} restored.${r.lost ? ` ${r.lost} couldn’t be read.` : ''}`, { undo: () => { adopt(was); save(); Nav.refresh(); } });
  };
  $('input[type=file]', el).onchange = async e => { const f = e.target.files[0]; if (f) use(await f.text()); };
  $('[data-use]', el).onclick = () => use($('textarea', el).value);
};
Do.startOver = async () => {
  if (!verses().length) return toast('You haven’t added any verses yet.');
  if (!await Sheet.ask({ title: 'Start every verse over?', body: `All ${plural(verses().length, 'verse')} go back to day 1. Your list, notes and streak stay.`, yes: 'Start over', danger: true })) return;
  const was = structuredClone(state.verses);
  verses().forEach(v => Core.reset(v, today()));
  save();
  Nav.refresh();
  toast('Every verse is back to day 1.', { undo: () => { state.verses = was; save(); Nav.refresh(); } });
};

// ================================================================ Help
Pages.help = {
  tab: 'home', navAs: 'settings',
  view() {
    const total = Core.daysTotal(), R = Core.roundsPerDay(), by = Core.PACES[state.settings.pace] * 10, p = share => raw(Initials.svg('help:' + share, 'A', share, { size: 64 }));
    return html`${top('How it works')}<div class="col help"><ol>
      <li>${p(0)}<div><h2>Day 1: read</h2><p>You see the whole verse. Read it slowly and mean it. That’s all for today.</p></div></li>
      <li>${p(0.45)}<div><h2>Days 2 to ${total}: fill the gaps</h2><p>Each day ${by}% more of the words go missing, and you put them back ${R} times. Different words go each round. By day ${total} the page is empty and the verse is in your head.</p></div></li>
      <li>${p(1)}<div><h2>After that: keep it</h2><p>${state.settings.reviews === 'daily' ? 'Once a day you say the whole verse from memory.' : 'You say the whole verse from memory, first after a day, then after longer and longer gaps.'} Its initial turns gold.</p></div></li></ol>
      <h2 class="sec">Why one step a day?</h2><p>Memories settle while you sleep. Five minutes on eleven days beats an hour on one. If you’d like more, “Practice anyway” is always there, and it never changes your plan.</p>
      <h2 class="sec">Need a day off?</h2><p>Skip it. Your verses wait exactly where you left them, and a day you skip on purpose doesn’t break your streak.</p>
      <h2 class="sec">Typing it in</h2><p>Capitals, commas and apostrophes don’t matter. A word is checked as soon as you finish it. If you’re stuck, Hint gives the first letter, then the word. In a hurry, switch to first letters or tapping from the menu while you practice.</p>
      <h2 class="sec wide-only">Keyboard</h2><dl class="keys-list wide-only">${KEYS.map(([k, what]) => html`<div><dt>${k.split(' ').map(x => html`<kbd>${x}</kbd>`)}</dt><dd>${what}</dd></div>`)}</dl></div>`;
  },
};
const KEYS = [['Ctrl K', 'Find anything'], ['T', 'Today'], ['V', 'Your verses'], ['A', 'Add a verse'], ['B', 'Browse the Bible'], ['P', 'Progress'], ['S', 'Settings'], ['H', 'How it works'], ['Enter', 'Next word, or next round'], ['Esc', 'Back']];

// ================================================================ Welcome
Pages.welcome = {
  focus: true, label: 'Welcome',
  view() {
    const v = Core.newVerse('bsb', 'ps', 119, 11, 11, today()), k = Core.tokenize(Texts.of(v));
    const order = [7, 3, 10, 1, 5, 8, 2, 9, 4, 6, 0, 11, 12, 13, 14, 15, 16];
    return html`<div class="moment welcome"><div class="m-in">
      <div class="verse demo" style="--fit:1.7" aria-label="${Texts.of(v)}"><span class="cap">${raw(Initials.svg(v.id, k[0].core[0], 1, { size: 104, fresh: 1 }))}</span><span aria-hidden="true">${k.map((t, i) => html`<span class="d" style="--o:${order.indexOf(i)}">${i ? t.core : t.core.slice(1)}</span>${t.post}${t.space ? ' ' : ''}`)}</span></div>
      <h1>Learn Scripture by heart</h1><p class="lead">Read a verse today. Each day a few more words fade, and you fill them in, until you don’t need the page.</p></div>
      <footer class="p-foot"><div class="actions"><button class="btn bare" data-do="go" data-to="help">How it works</button><button class="btn main" data-do="begin">Choose my first verse</button></div></footer></div>`;
  },
};
Do.begin = () => { state.settings.firstRun = false; save(); Nav.replace('add'); };

// ================================================================ Find anything
Do.palette = () => {
  const sheet = Sheet.open(html`<label class="field">${icon('search')}<input id="pal" type="text" placeholder="A verse, a page, or something to do" aria-label="Find anything" autocomplete="off" spellcheck="false" autofocus role="combobox" aria-expanded="true" aria-controls="palist"></label><ul class="pal" id="palist" role="listbox"></ul>`, { broad: true, label: 'Find anything' });
  const input = $('input', sheet.el), box = $('ul', sheet.el), s = state.settings;
  let items = [], at = 0;
  const pages = [['home', 'Today', 'home'], ['auto_stories', 'Your verses', 'verses'], ['add_circle', 'Add a verse', 'add'], ['insights', 'Progress', 'progress']].map(([i, text, name]) => ({ icon: i, text, run: () => Nav.tab(name) }));
  const actions = [
    { icon: 'play_arrow', text: 'Start today’s practice', run: () => { const d = agenda().due; if (d.length) startPractice(d.map(v => v.id)); else toast('Nothing is due right now.'); } },
    { icon: 'menu_book', text: 'Browse the Bible', run: () => Do.books() }, { icon: 'settings', text: 'Settings', run: () => Nav.go('settings') }, { icon: 'help_outline', text: 'How it works', run: () => Nav.go('help') },
    { icon: 'contrast', text: s.theme === 'light' ? 'Use the dark theme' : 'Use the light theme', run: () => change('theme', s.theme === 'light' ? 'dark' : 'light') },
    { icon: 'fast_forward', text: 'Skip today', run: () => Do.skipAll() }, { icon: 'file_download', text: 'Save a backup', run: () => Do.backup() },
  ];
  const draw = () => {
    const q = Bible.plain(input.value), hit = x => !q || Bible.plain(x.text).includes(q);
    const mine = q ? verses().filter(v => Bible.plain(Bible.name(v) + ' ' + Texts.of(v)).includes(q)).slice(0, 5).map(v => ({ icon: 'bookmark', text: Bible.name(v), sub: Texts.of(v), run: () => { if (wide()) { shelf.sel = v.id; shelf.filter = 'all'; Nav.tab('verses'); if (Nav.here().name === 'verses') select(v.id); } else Nav.go('verse', { id: v.id }); } })) : [];
    const ref = q && Core.parseRef(input.value, Bible.books), go = ref && !ref.error && ref.chapter ? [{ icon: 'menu_book', text: `Open ${Core.label(ref.book, ref.chapter, ref.from, ref.to)}`, run: () => Nav.go('reader', { tr: s.lastAddTr, book: ref.book.id, chapter: ref.chapter, at: ref.from }) }] : [];
    const search = q.length > 2 && !go.length ? [{ icon: 'search', text: `Search the Bible for “${input.value.trim()}”`, run: () => { finder.q = input.value.trim(); if (Nav.here().name === 'add') Nav.refresh(); else Nav.tab('add'); } }] : [];
    items = [...go, ...mine, ...[...pages, ...actions].filter(hit), ...search];
    at = Math.min(at, items.length - 1);
    box.innerHTML = put(items.map((x, i) => html`<li role="option" id="pal${i}" aria-selected="${is(i === at)}" data-i="${i}">${icon(x.icon)}<span>${x.text}${x.sub && html`<small>${x.sub}</small>`}</span></li>`));
    input.setAttribute('aria-activedescendant', 'pal' + at);
    $('[aria-selected=true]', box)?.scrollIntoView({ block: 'nearest' });
  };
  const run = i => { const x = items[i]; if (x) { Sheet.close(); x.run(); } };
  input.oninput = () => { at = 0; draw(); };
  input.onkeydown = e => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); at = (at + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length; draw(); }
    if (e.key === 'Enter') { e.preventDefault(); run(at); }
  };
  box.onclick = e => { const li = e.target.closest('li'); if (li) run(+li.dataset.i); };
  draw();
};
