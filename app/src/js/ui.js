/* Screen plumbing: safe HTML, clicks, moving between pages, sheets, messages. */

// ---------------------------------------------------------------- html
class Safe { constructor(s) { this.s = s; } toString() { return this.s; } }
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const raw = s => new Safe(s);
const put = v => (v == null || v === false || v === true ? '' : v instanceof Safe ? v.s : Array.isArray(v) ? v.map(put).join('') : esc(v));
/** Template that escapes everything put into it, except other templates. */
const html = (s, ...v) => new Safe(s.reduce((out, part, i) => out + put(v[i - 1]) + part));
const icon = name => raw(`<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">${ICONS[name]}</svg>`);
// While one page slides over another there are briefly two of everything.
// Unless told where to look, only ever find things on the one that's staying.
const staying = e => !e.closest('.page[inert]');
const $$ = (sel, root) => (root ? [...root.querySelectorAll(sel)] : [...document.querySelectorAll(sel)].filter(staying));
const $ = (sel, root) => (root ? root.querySelector(sel) : $$(sel)[0] ?? null);
const is = x => (x ? 'true' : 'false');
const plural = (n, one, many = one + 's') => `${n.toLocaleString()} ${n === 1 ? one : many}`;
const still_ = matchMedia('(prefers-reduced-motion: reduce)'), wide_ = matchMedia('(min-width: 900px)');
const whenIdle = fn => (window.requestIdleCallback || (f => setTimeout(f, 120)))(fn);
const calm = () => still_.matches, wide = () => wide_.matches;

// ---------------------------------------------------------------- clicks
/** Buttons say what they do with data-do="name"; the handlers live here. */
const Do = {};
document.addEventListener('click', e => {
  const el = e.target.closest?.('[data-do]');
  if (el && !el.disabled) Do[el.dataset.do]?.(el, e);
});

// ---------------------------------------------------------------- messages
function toast(message, { undo, label = 'Undo', stay = undo ? 6500 : 3200 } = {}) {
  const box = $('#toasts'), el = document.createElement('div');
  el.className = 'toast';
  el.innerHTML = put(html`<span>${message}</span>${undo && html`<button>${label}</button>`}`);
  const leave = () => { el.classList.add('out'); setTimeout(() => el.remove(), 220); };
  let timer = setTimeout(leave, stay);
  $('button', el)?.addEventListener('click', () => { clearTimeout(timer); leave(); undo(); });
  el.addEventListener('pointerenter', () => clearTimeout(timer));
  el.addEventListener('pointerleave', () => { clearTimeout(timer); timer = setTimeout(leave, 1500); });
  while (box.children.length > 1) box.firstChild.remove();
  box.append(el);
}
/** For screen readers only. */
const say = text => { const el = $('#say'); el.textContent = ''; setTimeout(() => { el.textContent = text; }, 30); };

// ---------------------------------------------------------------- sheets
const Sheet = {
  now: null,
  open(content, { broad = false, onClose, label } = {}) {
    Sheet.now?.finish();
    const el = document.createElement('dialog');
    el.className = 'sheet' + (broad ? ' broad' : '');
    if (label) el.setAttribute('aria-label', label);
    el.innerHTML = put(content);
    document.body.append(el);
    let closed = false;
    const finish = () => {
      if (closed) return;
      closed = true;
      if (Sheet.now === sheet) Sheet.now = null;
      Nav.sheetClosed();
      const done = () => { el.close(); el.remove(); };
      if (calm()) done(); else { el.classList.add('leaving'); setTimeout(done, 170); }
      onClose?.();
    };
    const sheet = { el, finish };
    el.addEventListener('cancel', e => { e.preventDefault(); finish(); });
    // A press that starts on the backdrop closes; dragging out of a text box doesn't.
    let onBackdrop = false;
    el.addEventListener('pointerdown', e => { onBackdrop = e.target === el && !inside(el, e); });
    el.addEventListener('click', e => { if (e.target === el && onBackdrop) finish(); });
    Sheet.now = sheet;
    Nav.sheetOpened();
    el.showModal();
    return sheet;
  },
  close() { Sheet.now?.finish(); },
  ask({ title, body, yes, no = 'Cancel', danger = false }) {
    return new Promise(resolve => {
      let answer = false;
      Sheet.open(html`<h2>${title}</h2><p>${body}</p><div class="actions"><button class="btn bare" data-do="closeSheet">${no}</button><button class="btn ${danger ? 'danger' : 'main'}" data-yes autofocus>${yes}</button></div>`, { onClose: () => resolve(answer), label: title });
      $('[data-yes]', Sheet.now.el).onclick = () => { answer = true; Sheet.close(); };
    });
  },
  menu(title, items) {
    Sheet.open(html`<h2>${title}</h2><div class="menu">${items.filter(Boolean).map(({ icon: name, text, bad }, i) => html`<button data-item="${i}" class="${bad ? 'bad' : ''}">${icon(name)}${text}</button>`)}</div>`, { label: title });
    const list = items.filter(Boolean);
    $$('[data-item]', Sheet.now.el).forEach(b => { b.onclick = () => { Sheet.close(); list[b.dataset.item].run(); }; });
  },
};
const inside = (el, e) => { const r = el.getBoundingClientRect(); return e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom; };
Do.closeSheet = () => Sheet.close();

// ---------------------------------------------------------------- pages
const SLIDE = 380, GLIDE = 'cubic-bezier(.32,.72,0,1)'; // the tab highlight uses the same two, so they move as one
const Pages = {}; // name → { view(params), mount(el, params), focus, tab }
const TABS = ['home', 'verses', 'add', 'progress'];

/** Where you are. Home is always underneath; Back walks up what you opened,
 *  then to Home, then out of the app. */
const Nav = (() => {
  let stack = [{ name: 'home', params: {} }], depth = 0, el = null, skip = 0, swiping = false;
  const scroll = {};
  const here = () => stack[depth];
  const stage = () => $('#stage');
  const tabOf = at => Pages[at.name].tab || (TABS.includes(at.name) ? at.name : TABS.includes(stack[1]?.name) && depth > 0 ? stack[1].name : 'home');

  function build(at) {
    const p = document.createElement('section');
    p.className = 'page pg-' + at.name + (Pages[at.name].focus ? ' full' : '');
    p.tabIndex = -1;
    fill(p, at);
    return p;
  }
  function fill(p, at) {
    const def = Pages[at.name];
    p.innerHTML = put(def.view(at.params, at));
    p.setAttribute('aria-label', $('h1', p)?.textContent || def.label || '');
    return p;
  }
  /** Most pages scroll as a whole; some keep a bar fixed below the part that scrolls. */
  const scroller = (p = el) => $('[data-scroll]', p) || p;
  const mount = () => Pages[here().name].mount?.(el, here().params, here());

  function chrome() {
    const at = here(), def = Pages[at.name], tab = tabOf(at);
    document.body.classList.toggle('focus', !!def.focus);
    $('#nav').inert = !!def.focus;
    $$('#nav .tab').forEach(b => { if (b.dataset.tab === ((wide() && def.navAs) || tab)) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
    glide(tab);
    document.title = def.focus || at.name === 'home' ? 'Verse Memorizer' : `${$('h1', el)?.textContent || ''} · Verse Memorizer`;
    try { window.VMHost?.setCanGoBack?.(depth > 0 || !!Sheet.now); } catch { /* older shell */ }
  }
  function glide(tab) {
    const g = $('#nav .glide'), b = $(`#nav [data-tab="${tab}"]`);
    if (g && b && !wide()) g.style.transform = `translateX(${b.offsetLeft + b.offsetWidth / 2 - 30}px)`;
  }

  /** Bring the current page on screen. dir: 1 from the right, -1 from the left, 0 in place. */
  function show(dir, { over = false } = {}) {
    const old = el, at = here();
    if (old) { old.inert = true; }
    el = build(at);
    stage().append(el);
    const to = at.scroll || (TABS.includes(at.name) && scroll[at.name]) || 0;
    if (to) scroller().scrollTop = to;
    mount();
    chrome();
    const mine = el;
    if (!Pages[at.name].ownFocus) requestAnimationFrame(() => { if (el === mine && !Sheet.now && !mine.contains(document.activeElement)) mine.focus({ preventScroll: true }); }); // after the first frame, so the slide starts sooner
    if (!old) return;
    const drop = () => old.remove();
    if (calm() || !dir) return drop();
    if (wide()) {
      drop();
      el.animate([{ opacity: 0, transform: `translateY(${over ? 10 : 6}px)` }, { opacity: 1, transform: 'none' }], { duration: 200, easing: 'cubic-bezier(.2,.8,.2,1)' });
      return;
    }
    // Two solid panels passing: never two see-through ones, which reads as double vision.
    const t = { duration: SLIDE, easing: GLIDE, fill: 'both' };
    const away = over ? 26 : 100;
    // The page that belongs on top casts a soft edge while it moves.
    const upper = dir > 0 || !over ? el : old;
    upper.classList.add('upper');
    const going = old.animate([{ transform: 'none' }, { transform: dir > 0 ? `translateX(${-away}%)` : 'translateX(calc(100% + 48px))' }], t); // far enough to take its shadow along
    const coming = el.animate([{ transform: `translateX(${dir > 0 ? 100 : -away}%)` }, { transform: 'none' }], t);
    const settled = el;
    going.finished.then(drop, drop);
    coming.finished.then(() => { coming.cancel(); settled.classList.remove('upper'); }, () => {});
  }
  const keep = () => { if (!el) return; here().scroll = scroller().scrollTop; if (TABS.includes(here().name)) scroll[here().name] = here().scroll; };

  // Going back in the browser's history takes a moment to happen, while adding to it
  // is instant. Changes wait their turn here, or a page opened from a closing sheet
  // would be added in the wrong place and Back would lose its way.
  const jobs = [];
  const settled = () => !skip && !jobs.length;
  function drain() { while (!skip && jobs.length) try { jobs.shift()(); } catch { /* some file:// contexts */ } }
  /** Make the browser's history as deep as our stack, without navigating. */
  function syncHistory(from) {
    const to = depth;
    jobs.push(() => {
      if (to > from) for (let i = from + 1; i <= to; i++) history.pushState({ d: i }, '');
      else if (to < from) { skip++; history.go(to - from); }
    });
    drain();
  }
  function to(next, dir, opts) {
    const from = depth;
    keep();
    stack = next;
    depth = stack.length - 1;
    syncHistory(from);
    show(dir, opts);
  }

  function go(name, params = {}) { Sheet.close(); to([...stack.slice(0, depth + 1), { name, params }], 1, { over: true }); }
  function replace(name, params = {}, dir = 1) { to([...stack.slice(0, depth), { name, params }], dir, { over: true }); }
  function tab(name) {
    Sheet.close();
    if (here().name === name) { scroller().scrollTo({ top: 0, behavior: calm() ? 'auto' : 'smooth' }); return; }
    const at = tabOf(here());
    const dir = TABS.indexOf(name) >= TABS.indexOf(at) ? 1 : -1;
    to(name === 'home' ? [stack[0]] : [stack[0], { name, params: {} }], dir);
  }
  function back() {
    if (Sheet.now) return Sheet.close(), true;
    if (!depth) return false;
    if (settled() && history.state?.d === depth) history.back(); else { const from = depth; step(depth - 1); syncHistory(from); }
    return true;
  }
  /** Leave this page and everything above it, back to where `name` was, or home. */
  function backTo(name) {
    let i = depth;
    while (i > 0 && stack[i].name !== name) i--;
    if (i !== depth) to(stack.slice(0, i + 1), -1, { over: true });
  }
  function step(d) {
    keep();
    const dir = d < depth ? -1 : 1, was = here().name;
    depth = Math.max(0, Math.min(d, stack.length - 1));
    show(dir, { over: !(TABS.includes(was) && TABS.includes(here().name)) });
  }
  addEventListener('popstate', e => {
    if (skip) { skip--; drain(); return; }
    if (Sheet.now) { sheetEntry = false; Sheet.close(); return; }
    step(e.state?.d ?? 0);
  });

  // In a browser, Back should close an open sheet before it leaves the page.
  let sheetEntry = false;
  function sheetOpened() { chrome(); if (window.VMHost || sheetEntry) return; sheetEntry = true; const d = depth; jobs.push(() => history.pushState({ d, sheet: true }, '')); drain(); }
  function sheetClosed() { setTimeout(chrome); if (!sheetEntry) return; sheetEntry = false; jobs.push(() => { skip++; history.back(); }); drain(); }

  /** Redraw the current page where it stands. */
  function refresh() {
    if (!el || swiping) return;
    const at = document.activeElement, top = scroller().scrollTop, key = at?.closest?.('[data-key]')?.dataset.key, caret = at?.selectionStart, slid = $$('.chips', el).map(c => c.scrollLeft);
    fill(el, here());
    scroller().scrollTop = top;
    $$('.chips', el).forEach((c, i) => { if (slid[i]) c.scrollLeft = slid[i]; });
    mount();
    chrome();
    const again = key && $(`[data-key="${CSS.escape(key)}"]`, el);
    if (again) { again.focus({ preventScroll: true }); if (caret != null && again.matches('input:not([type]), input[type=search], textarea')) again.setSelectionRange(caret, caret); }
  }

  /** Draw a page once, out of sight, so its first real visit is as quick as its second. */
  function warm(name) {
    if (swiping || Sheet.now || here().name === name || document.getAnimations().some(a => a.playState === 'running' && a.effect?.target?.classList?.contains('page'))) return;
    const p = build({ name, params: {} });
    p.style.visibility = 'hidden';
    p.inert = true;
    stage().prepend(p);
    void p.offsetHeight;
    p.remove();
  }

  // ---- swiping between tabs: both pages follow the finger
  function bindSwipe() {
    const box = stage();
    let g = null;
    box.addEventListener('touchstart', e => {
      g = null;
      if (e.touches.length !== 1 || wide() || depth > 1 || !TABS.includes(here().name) || Sheet.now) return;
      if (e.target.closest('.chips, input[type=range], [data-still], textarea')) return;
      g = { x: e.touches[0].clientX, y: e.touches[0].clientY, i: TABS.indexOf(here().name), w: box.offsetWidth, trail: [[e.timeStamp, e.touches[0].clientX]] };
    }, { passive: true });
    box.addEventListener('touchmove', e => {
      if (!g) return;
      const { clientX: x, clientY: y } = e.touches[0], dx = x - g.x;
      if (!g.on) {
        if (Math.abs(y - g.y) > 10 && Math.abs(y - g.y) > Math.abs(dx)) { g = null; return; }
        if (Math.abs(dx) < 12 || Math.abs(dx) < Math.abs(y - g.y) * 1.3) return;
        g.on = swiping = true;
        g.x = x;
      }
      e.preventDefault();
      const move = x - g.x, side = move < 0 ? 1 : -1, name = TABS[g.i + side];
      if (g.side !== side) {
        g.next?.remove();
        g.side = side;
        g.next = name ? build({ name, params: {} }) : null;
        if (g.next) { g.next.inert = true; box.append(g.next); g.next.scrollTop = scroll[name] || 0; }
      }
      g.dx = name ? move : move * 0.22;
      el.style.transform = `translateX(${g.dx}px)`;
      if (g.next) g.next.style.transform = `translateX(${g.dx + side * g.w}px)`;
      g.trail.push([e.timeStamp, x]);
      if (g.trail.length > 6) g.trail.shift();
    }, { passive: false });
    const end = e => {
      if (!g?.on) { g = null; return; }
      const { next, side, dx = 0, w, trail, i } = g, [t0, x0] = trail[0] || [0, 0], [t1, x1] = trail.at(-1) || [0, 0];
      g = null;
      const speed = t1 > t0 && e.timeStamp - t1 < 90 ? (x1 - x0) / (t1 - t0) : 0; // a finger that stopped first isn't a flick
      const commit = next && e.type === 'touchend' && (Math.abs(dx) > w * 0.32 || (Math.abs(speed) > 0.4 && speed < 0 === side > 0));
      const t = { duration: calm() ? 0 : Math.max(160, 320 * (commit ? 1 - Math.abs(dx) / w : Math.abs(dx) / w + 0.4)), easing: 'cubic-bezier(.2,.8,.2,1)' }; // picks up at the finger's speed
      const old = el, pose = d => [{ transform: `translateX(${d}px)` }];
      if (commit) {
        // The highlight follows the decision, not the finger.
        const name = TABS[i + side], from = depth;
        keep();
        stack = name === 'home' ? [stack[0]] : [stack[0], { name, params: {} }];
        depth = stack.length - 1;
        syncHistory(from);
        el = next;
        chrome();
      }
      old.animate([...pose(dx), ...pose(commit ? -side * w : 0)], t);
      const last = next?.animate([...pose(dx + side * w), ...pose(commit ? 0 : side * w)], t);
      old.style.transform = commit ? `translateX(${-side * w}px)` : '';
      if (next) next.style.transform = commit ? '' : `translateX(${side * w}px)`;
      const done = () => {
        swiping = false;
        if (commit) { old.remove(); el.inert = false; mount(); el.focus({ preventScroll: true }); } else next?.remove();
      };
      if (last) last.finished.then(done, done); else setTimeout(done, t.duration);
    };
    box.addEventListener('touchend', end);
    box.addEventListener('touchcancel', end);
  }

  function start(first) {
    stack = first ? [stack[0], first] : stack;
    try { history.replaceState({ d: 0 }, ''); } catch { /* fine */ }
    depth = stack.length - 1;
    if (depth) try { history.pushState({ d: 1 }, ''); } catch { /* fine */ }
    show(0);
    bindSwipe();
    let was = wide();
    addEventListener('resize', () => { if (was !== wide()) { was = wide(); refresh(); } glide(tabOf(here())); });
  }
  return { go, replace, tab, back, backTo, refresh, start, warm, here, scroller, sheetOpened, sheetClosed, get el() { return el; }, get depth() { return depth; } };
})();
window.vmBack = () => Nav.back(); // the Android shell calls this for the back gesture
Do.back = () => Nav.back();
Do.go = el => Nav.go(el.dataset.to, { ...el.dataset });
Do.tab = el => Nav.tab(el.dataset.tab);

/** The heading row every page starts with. */
const top = (title, right) => html`<header class="top">${!TABS.includes(Nav.here().name) && html`<button class="iconbtn" data-do="back" aria-label="Back">${icon('arrow_back')}</button>`}<h1>${title}</h1>${right}</header>`;
