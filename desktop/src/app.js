/**
 * Verse Memorizer v4 — desktop application UI layer ("Sanguine" design).
 *
 * Desktop-native shell: sidebar navigation, master-detail My Verses,
 * command palette (Ctrl/Cmd+K), keyboard shortcuts, focus-mode practice,
 * streak tracking. All behavior comes from the spec (megaprompt.md);
 * pure logic lives in VMCore (core.js).
 */
(function () {
  'use strict';
  var C = window.VMCore;
  // Service worker source, injected at build time (see tools/build.js).
  var SW_CODE = /*__SW_CODE__*/"";
  var APP_VERSION = '4.0.1';

  // ------------------------------------------------------------------ state
  var storage = (function () {
    try { return window.localStorage; } catch (e) { return null; }
  })();
  var state = C.loadState(storage);
  var mdFilter = ''; // ephemeral filter on My verses (never persisted)

  function save() {
    var r = C.saveState(storage, state);
    if (!r.ok) toast('Couldn\u2019t save — storage is full?');
    return r.ok;
  }
  function verseList() {
    return Object.keys(state.verses).map(function (k) { return state.verses[k]; });
  }
  function today() { return C.todayStr(); }
  function tomorrow() { return C.tomorrow(today()); }

  /** Records a practice day (streak personalization); refreshes the chip. */
  function recordPractice() {
    if (C.recordPracticeDay(state.settings)) { save(); updateStreakChip(); }
  }

  // ------------------------------------------------------------------- dom
  var shell = document.getElementById('shell');
  var sidebar = document.getElementById('sidebar');
  var contentRoot = document.getElementById('content');
  var toastRoot = document.getElementById('toast-root');
  var modalRoot = document.getElementById('modal-root');
  var palRoot = document.getElementById('palette-root');
  var palInput = document.getElementById('pal-input');
  var palResults = document.getElementById('pal-results');
  var headingEl = document.getElementById('screen-heading');
  var metaEl = document.getElementById('screen-meta');
  var backBtn = document.getElementById('nav-back');
  var actionsEl = document.getElementById('topbar-actions');
  var menuBtn = document.getElementById('menu-btn');

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function $(sel, root) { return (root || document).querySelector(sel); }
  function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
  function on(el, ev, fn) { if (el) el.addEventListener(ev, fn); }

  // ------------------------------------------------------------------ icons
  function svg(path, extra) {
    return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"' + (extra || '') + '>' + path + '</svg>';
  }
  var ICON = {
    book: svg('<path d="M12 6.5C10.5 5 8.5 4.3 6 4.3c-1.1 0-2.1.15-3 .4v13.6c.9-.25 1.9-.4 3-.4 2.5 0 4.5.7 6 2.2 1.5-1.5 3.5-2.2 6-2.2 1.1 0 2.1.15 3 .4V4.7c-.9-.25-1.9-.4-3-.4-2.5 0-4.5.7-6 2.2z"/><path d="M12 6.5v13.6"/>'),
    plus: svg('<path d="M12 5v14M5 12h14"/>'),
    plusSquare: svg('<rect x="3.5" y="3.5" width="17" height="17" rx="3.5"/><path d="M12 8.5v7M8.5 12h7"/>'),
    search: svg('<circle cx="11" cy="11" r="7"/><path d="m20 20-3.8-3.8"/>'),
    gear: svg('<circle cx="12" cy="12" r="3.2"/><path d="M19.4 15a1.7 1.7 0 0 0 .34 1.87l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.7 1.7 0 0 0-1.87-.34 1.7 1.7 0 0 0-1 1.55V21a2 2 0 1 1-4 0v-.09a1.7 1.7 0 0 0-1-1.55 1.7 1.7 0 0 0-1.87.34l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.7 1.7 0 0 0 .34-1.87 1.7 1.7 0 0 0-1.55-1H3a2 2 0 1 1 0-4h.09a1.7 1.7 0 0 0 1.55-1 1.7 1.7 0 0 0-.34-1.87l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.7 1.7 0 0 0 1.87.34h.08a1.7 1.7 0 0 0 1-1.55V3a2 2 0 1 1 4 0v.09a1.7 1.7 0 0 0 1 1.55h.08a1.7 1.7 0 0 0 1.87-.34l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.7 1.7 0 0 0-.34 1.87v.08a1.7 1.7 0 0 0 1.55 1H21a2 2 0 1 1 0 4h-.09a1.7 1.7 0 0 0-1.55 1z"/>'),
    moon: svg('<path d="M21 12.8A8.8 8.8 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/>'),
    sun: svg('<circle cx="12" cy="12" r="4.2"/><path d="M12 2.5v2.2M12 19.3v2.2M4.2 4.2l1.6 1.6M18.2 18.2l1.6 1.6M2.5 12h2.2M19.3 12h2.2M4.2 19.8l1.6-1.6M18.2 5.8l1.6-1.6"/>'),
    monitor: svg('<rect x="3" y="4.5" width="18" height="12.5" rx="2"/><path d="M9 20.5h6M12 17v3.5"/>'),
    amoled: svg('<circle cx="12" cy="12" r="8.6"/><path d="M12 3.4a8.6 8.6 0 0 1 0 17.2z" fill="currentColor" stroke="none"/>'),
    check: svg('<path d="m4.5 12.5 5 5 10-11"/>'),
    checkCircle: svg('<circle cx="12" cy="12" r="8.8"/><path d="m8 12.2 2.6 2.6L16 9.4"/>'),
    back: svg('<path d="M15 5.5 8 12l7 6.5"/>'),
    next: svg('<path d="m9 5.5 7 6.5-7 6.5"/>'),
    calendar: svg('<rect x="3.5" y="5" width="17" height="16" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/><path d="m9 14.8 2 2 4-4.2"/>'),
    list: svg('<path d="M8.5 6.5h12M8.5 12h12M8.5 17.5h12M3.5 6.5h.01M3.5 12h.01M3.5 17.5h.01"/>'),
    eye: svg('<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/>'),
    spark: svg('<path d="M12 3.5 13.9 9l5.6 1.9-5.6 1.9L12 18.4l-1.9-5.6L4.5 10.9 10.1 9z"/><path d="M18.5 3.5v3M20 5h-3"/>'),
    trash: svg('<path d="M4.5 6.5h15M9.5 6.5V4.8c0-.7.6-1.3 1.3-1.3h2.4c.7 0 1.3.6 1.3 1.3v1.7M6.5 6.5l1 13.2c.05.7.63 1.3 1.34 1.3h6.32c.71 0 1.3-.6 1.34-1.3l1-13.2M10 10.5v7M14 10.5v7"/>'),
    skip: svg('<path d="M5.5 5.5 12 12l-6.5 6.5zM12.5 5.5 19 12l-6.5 6.5z"/>'),
    undo: svg('<path d="M4 9.5h11a5.5 5.5 0 0 1 0 11h-6"/><path d="m8 5.5-4 4 4 4"/>'),
    info: svg('<circle cx="12" cy="12" r="8.8"/><path d="M12 11v5.5M12 7.8h.01"/>'),
    bell: svg('<path d="M18 8.6a6 6 0 1 0-12 0c0 6-2.5 7.4-2.5 7.4h17S18 14.6 18 8.6"/><path d="M13.7 19.5a2 2 0 0 1-3.4 0"/>'),
    x: svg('<path d="m6 6 12 12M18 6 6 18"/>'),
    flame: svg('<path d="M12 21c3.9 0 6.5-2.6 6.5-6 0-4.5-4.5-6-4-11-3 1.5-4.5 4-4.5 6.5 0 1.4.5 2.5.5 2.5S9 12 8 10.5C6.7 12 5.5 13.6 5.5 15c0 3.4 2.6 6 6.5 6z"/>'),
    keyboard: svg('<rect x="2.5" y="6" width="19" height="12" rx="2.5"/><path d="M6 9.5h.01M9.5 9.5h.01M13 9.5h.01M16.5 9.5h.01M6.5 12.5h.01M17.5 12.5h.01M9.5 15.5h5"/>'),
    menu: svg('<path d="M4 7h16M4 12h16M4 17h16"/>'),
    pointer: svg('<path d="m5.5 3.5 14 7-6.5 1.8-2.8 6.7z"/>'),
  };

  // ------------------------------------------------------------------ toast
  function toast(msg) {
    var t = document.createElement('div');
    t.className = 'toast';
    t.textContent = msg;
    toastRoot.appendChild(t);
    setTimeout(function () {
      t.classList.add('out');
      setTimeout(function () { if (t.parentNode) t.parentNode.removeChild(t); }, 350);
    }, 2600);
  }

  // ------------------------------------------------------------------ modal
  var modalOpen = false;
  var modalConfirm = null; // resolve fn for confirm dialogs (null = static modal)
  var modalCloseT = null;  // pending exit-animation timer
  function openModal(html) {
    if (modalCloseT) { clearTimeout(modalCloseT); modalCloseT = null; }
    modalRoot.innerHTML = html;
    modalRoot.classList.remove('closing');
    modalRoot.classList.add('open');
    modalOpen = true;
  }
  function closeModal() {
    if (modalCloseT) { clearTimeout(modalCloseT); modalCloseT = null; }
    modalOpen = false;
    modalConfirm = null;
    if (!modalRoot.classList.contains('open')) {
      modalRoot.classList.remove('closing');
      modalRoot.innerHTML = '';
      return;
    }
    // play the exit animation, then tear down
    modalRoot.classList.add('closing');
    modalCloseT = setTimeout(function () {
      modalCloseT = null;
      // A modal that reopened in the meantime (confirm-cancel re-opens the
      // import sheet with its text) owns its own teardown — this timer must
      // not wipe it. Every open path removes 'closing', so its presence
      // means this close is still the current one.
      if (!modalRoot.classList.contains('closing')) return;
      modalRoot.classList.remove('open', 'closing');
      modalRoot.innerHTML = '';
    }, 185);
  }
  function confirmDialog(opts) {
    return new Promise(function (resolve) {
      openModal(
        '<div class="modal-backdrop" data-act="cancel"></div>' +
        '<div class="modal">' +
        '<h3>' + esc(opts.title) + '</h3>' +
        '<p>' + esc(opts.body) + '</p>' +
        '<div class="btnrow">' +
        '<button class="btn btn-solid" data-act="cancel">' + esc(opts.cancel || 'Cancel') + '</button>' +
        '<button class="btn ' + (opts.danger ? 'btn-danger' : 'btn-primary') + '" data-act="ok">' + esc(opts.confirm || 'Confirm') + '</button>' +
        '</div></div>'
      );
      modalConfirm = resolve;
      var okBtn = $('[data-act="ok"]', modalRoot);
      if (okBtn) okBtn.focus();
      $$('[data-act]', modalRoot).forEach(function (b) {
        on(b, 'click', function () {
          var val = b.getAttribute('data-act') === 'ok';
          closeModal(); resolve(val);
        });
      });
    });
  }
  function staticModal(html) {
    openModal(html);
    modalConfirm = null;
    var x = $('[data-act="close"]', modalRoot);
    if (x) x.focus();
  }

  // -------------------------------------------------------------- navigation
  var nav = [{ screen: 'boot', params: {} }];
  var navIndex = 0;
  var suppressPop = false;

  function current() { return nav[navIndex]; }

  function go(screen, params) {
    nav = nav.slice(0, navIndex + 1);
    nav.push({ screen: screen, params: params || {} });
    navIndex++;
    try { history.pushState({ vm: navIndex }, ''); } catch (e) { /* file:// etc. */ }
    render();
  }
  function goReplace(screen, params) {
    nav[navIndex] = { screen: screen, params: params || {} };
    render();
  }
  function back() {
    if (navIndex <= 0) return;
    try { history.back(); } catch (e) { navIndex--; render(); }
  }

  /** Navigate with the practice-exit guard applied when leaving practice. */
  function navGo(screen, params) {
    closeSide();
    if (isPracticeScreen() && practice && screen !== 'practice') {
      exitPracticeGuarded(function () { go(screen, params); });
    } else {
      if (isPracticeScreen()) practice = null;
      go(screen, params);
    }
  }

  window.addEventListener('popstate', function () {
    if (suppressPop) { suppressPop = false; return; }
    if (navIndex <= 0) {
      // Root of the app: keep the app alive instead of leaving.
      try { history.pushState({ vm: 0 }, ''); } catch (e) {}
      return;
    }
    if (isPracticeScreen() && practiceUnsaved()) {
      // Re-push so the pop is "eaten", then ask exactly once.
      try { history.pushState({ vm: navIndex }, ''); } catch (e) {}
      exitPracticeGuarded(function () {
        navIndex--;
        render();
      });
      return;
    }
    navIndex--;
    if (current().screen !== 'practice') practice = null; // leaving practice for good
    render();
  });

  // side drawer (narrow windows)
  function sideOpen() { return shell.classList.contains('side-open'); }
  function closeSide() { shell.classList.remove('side-open'); }
  on(menuBtn, 'click', function () { shell.classList.toggle('side-open'); });
  on(shell, 'click', function (e) {
    if (sideOpen() && e.target === shell) closeSide(); // scrim click
  });

  // ----------------------------------------------------------------- theme
  var mqlDark = null;
  try {
    if (window.matchMedia) mqlDark = window.matchMedia('(prefers-color-scheme: dark)');
  } catch (e) { mqlDark = null; }

  function systemDark() { return !!(mqlDark && mqlDark.matches); }

  var themeFadeT = null;
  function applyTheme() {
    var mode = state.settings.theme;
    var pal = state.settings.palette === 'lapis';
    var next = mode === 'amoled' ? 'amoled'
      : (mode === 'dark' || (mode === 'system' && systemDark())) ? 'dark'
      : 'light';
    var root = document.documentElement;
    var prev = root.getAttribute('data-theme');
    var prevPal = root.getAttribute('data-palette');
    root.setAttribute('data-theme', next);
    root.setAttribute('data-palette', pal ? 'lapis' : 'sanguine');
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', next === 'amoled' ? '#000000' : next === 'dark' ? (pal ? '#10141b' : '#171013') : (pal ? '#eceef1' : '#f2ece1'));
    root.setAttribute('data-textsize', state.settings.textSize || 'normal');
    // crossfade colours when the theme or palette actually flips (skip on boot / reduced motion)
    if (prev && (prev !== next || prevPal !== (pal ? 'lapis' : 'sanguine'))) {
      var reduce = false;
      try { reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) {}
      if (!reduce) {
        root.classList.add('theming');
        if (themeFadeT) clearTimeout(themeFadeT);
        themeFadeT = setTimeout(function () { themeFadeT = null; root.classList.remove('theming'); }, 340);
      }
    }
    // sidebar theme-cycle button reflects the current mode
    var ico = $('#theme-cycle-ico');
    var lbl = $('#theme-cycle-label');
    if (ico) ico.innerHTML = mode === 'dark' ? ICON.moon : mode === 'light' ? ICON.sun : mode === 'amoled' ? ICON.amoled : ICON.monitor;
    if (lbl) lbl.textContent = mode === 'dark' ? 'Dark theme' : mode === 'light' ? 'Light theme' : mode === 'amoled' ? 'AMOLED theme' : 'System theme';
    var cyc = $('#theme-cycle');
    if (cyc) cyc.title = 'Theme: ' + (mode === 'dark' ? 'Dark' : mode === 'light' ? 'Light' : mode === 'amoled' ? 'AMOLED' : 'System') + ' — click to cycle';
  }

  if (mqlDark) {
    var onScheme = function () { if (state.settings.theme === 'system') applyTheme(); };
    try {
      if (mqlDark.addEventListener) mqlDark.addEventListener('change', onScheme);
      else if (mqlDark.addListener) mqlDark.addListener(onScheme);
    } catch (e) { /* older browsers */ }
  }

  function cycleTheme() {
    var order = ['system', 'light', 'dark', 'amoled'];
    var i = order.indexOf(state.settings.theme);
    state.settings.theme = order[(i + 1) % order.length];
    save(); applyTheme();
    var names = { system: 'System', light: 'Light', dark: 'Dark', amoled: 'AMOLED' };
    toast('Theme: ' + (names[state.settings.theme] || 'System'));
    if (current() && current().screen === 'settings') render();
  }

  // ------------------------------------------------------------- streak ui
  function updateStreakChip() {
    var chip = $('#streak-chip');
    var text = $('#streak-text');
    if (!chip || !text) return;
    var n = state.settings.streak || 0;
    chip.classList.toggle('active', n > 0);
    text.innerHTML = n > 0
      ? '<span class="streak-n">' + n + '</span>-day streak'
      : 'Start your streak';
    chip.title = n > 0
      ? 'Practiced ' + n + ' day' + (n === 1 ? '' : 's') + ' in a row — last: ' + state.settings.lastPracticeDay
      : 'Finish any practice today to begin your streak';
  }

  // ------------------------------------------------------------- render hub
  var SCREENS = {};
  var chrome = {}; // per-screen topbar configuration, set by each screen fn
  var replaceAfterRender = null; // screens may defer a goReplace to avoid re-entrant renders

  function setChrome(c) { chrome = c || {}; }

  function dateLine() {
    var d = new Date();
    var greet = d.getHours() < 12 ? 'Good morning' : (d.getHours() < 18 ? 'Good afternoon' : 'Good evening');
    var ds;
    try {
      ds = d.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });
    } catch (e) { ds = today(); }
    return greet + ' \u00B7 ' + ds;
  }

  function updateNav() {
    var cur = current();
    var map = {
      today: ['today', 'locked', 'practice'],
      verses: ['verses', 'detail'],
      add: ['add'],
      browse: ['browse'],
      settings: ['settings', 'help'],
    };
    $$('.navitem').forEach(function (b) {
      var target = b.getAttribute('data-go');
      var screens = map[target] || [target];
      var active = screens.indexOf(cur.screen) >= 0;
      b.classList.toggle('active', active);
      if (active) b.setAttribute('aria-current', 'page');
      else b.removeAttribute('aria-current');
    });
    advanceAll();
    var t = today();
    var vs = verseList();
    var due = vs.filter(function (v) { return C.dueToday(v, t); }).length;
    var dueBadge = $('#nav-due');
    if (dueBadge) {
      dueBadge.hidden = due === 0;
      dueBadge.textContent = String(due);
      dueBadge.classList.toggle('hot', due > 0);
    }
    var countBadge = $('#nav-count');
    if (countBadge) {
      countBadge.hidden = vs.length === 0;
      countBadge.textContent = String(vs.length);
    }
    updateStreakChip();
  }

  function applyChrome() {
    backBtn.hidden = navIndex === 0;
    headingEl.textContent = chrome.title || 'Verse Memorizer';
    metaEl.textContent = chrome.meta || '';
    metaEl.hidden = !chrome.meta;
    actionsEl.innerHTML = chrome.actions || '';
  }

  function render() {
    var cur = current();
    var fn = SCREENS[cur.screen] || SCREENS.today;
    applyTheme();
    chrome = {};
    var html = fn(cur.params || {});
    contentRoot.innerHTML = html;
    applyChrome();
    updateNav();
    bindScreen(cur.screen, contentRoot, cur.params || {});
    if (replaceAfterRender) {
      var r = replaceAfterRender;
      replaceAfterRender = null;
      goReplace(r.screen, r.params || {});
      return;
    }
    if (headingEl) { try { headingEl.focus({ preventScroll: true }); } catch (e) { try { headingEl.focus(); } catch (e2) {} } }
    try { contentRoot.scrollTop = 0; } catch (e) {}
    if (cur.screen === 'practice') {
      // typing-first UX: drop the caret into the first empty blank on the next tick
      setTimeout(function () {
        if (current().screen !== 'practice') return;
        var empties = $$('input.blank:not([disabled])', contentRoot).filter(function (i) { return !i.value; });
        if (empties.length) { try { empties[0].focus(); } catch (e) {} }
      }, 0);
    }
  }

  function bindScreen(screen, root, params) {
    if (screen === 'welcome') bindWelcome(root);
    if (screen === 'today') bindToday(root);
    if (screen === 'verses') bindVerses(root, params);
    if (screen === 'detail') bindDetail(root, params);
    if (screen === 'locked') bindLocked(root, params);
    if (screen === 'practice') bindPractice();
    if (screen === 'add') bindAdd(root, params);
    if (screen === 'browse') bindBrowse(root);
    if (screen === 'settings') bindSettings(root);
  }

  on(backBtn, 'click', function () {
    if (isPracticeScreen() && practice) exitPracticeGuarded(function () { back(); });
    else back();
  });
  on($('#cmd-btn'), 'click', function () { openPalette(); });
  on($('#theme-cycle'), 'click', function () { cycleTheme(); });

  // delegated navigation: every [data-go] in the document
  document.addEventListener('click', function (e) {
    var b = e.target && e.target.closest ? e.target.closest('[data-go]') : null;
    if (!b) return;
    navGo(b.getAttribute('data-go'), {});
  });

  // --------------------------------------------------------------- helpers
  function trBadge(v) {
    return '<span class="badge badge-tr">' + esc(v.translation.toUpperCase()) + '</span>';
  }
  function stageBadge(v) {
    return v.completed
      ? '<span class="badge badge-done">Memorized</span>'
      : '<span class="badge badge-stage">Stage ' + v.stage + ' of ' + C.STAGES_TOTAL + '</span>';
  }
  function progressBar(pct) {
    var p = Math.round(pct * 100);
    return '<div class="prow"><div class="pbar"><i style="width:' + p + '%"></i></div><span class="pct">' + p + '%</span></div>';
  }
  function ventryHTML(v, opts) {
    opts = opts || {};
    var locked = C.lockedToday(v, today());
    return '<button class="ventry' + (locked ? ' locked' : '') + (opts.sel ? ' sel' : '') + '" data-vid="' + esc(v.id) + '"' + (opts.sel ? ' aria-current="true"' : '') + '>' +
      '<span class="vrow1"><span class="vref">' + esc(C.refLabel(v.translation, v.abbrev, v.chapter, v.verse)) + '</span>' +
      trBadge(v) +
      (v.completed ? '<span class="badge badge-done">done</span>' : '') +
      (v.skippedDate === today() ? '<span class="badge badge-warn">skipped today</span>' : '') +
      '</span>' +
      '<span class="vstatus">' + esc(C.statusLabel(v, today())) + '</span>' +
      '<span class="vmeta">' + progressBar(C.verseProgressPct(v)) + '</span>' +
      '</button>';
  }

  function advanceAll() {
    var changed = false;
    verseList().forEach(function (v) { if (C.advanceIfDue(v, today())) changed = true; });
    if (changed) save();
    return changed;
  }

  function emptyState(icon, title, sub, actions) {
    return '<div class="card empty"><div class="eicon">' + icon + '</div><h3>' + title + '</h3><p>' + sub + '</p>' + (actions || '') + '</div>';
  }

  function practiceActionFor(v, t) {
    if (v.skippedDate === t) return { id: 'd-practice', cls: 'btn-primary', icon: ICON.spark, label: 'Practice anyway' };
    if (C.lockedToday(v, t)) return { id: 'd-practice', cls: 'btn-solid', icon: ICON.check, label: 'Done today' };
    if (v.stage === 1) return { id: 'd-practice', cls: 'btn-primary', icon: ICON.spark, label: 'Start Day 1' };
    if (v.completed) {
      return v.lastReviewDate === t
        ? { id: 'd-practice', cls: 'btn-solid', icon: ICON.check, label: 'Daily review — done today' }
        : { id: 'd-practice', cls: 'btn-primary', icon: ICON.spark, label: 'Daily review' };
    }
    return { id: 'd-practice', cls: 'btn-primary', icon: ICON.spark, label: 'Practice now' };
  }

  /** Shared verse-detail pane (master-detail + standalone detail screen). */
  function detailPaneHTML(v) {
    var t = today();
    var text = C.verseText(v.translation, v.abbrev, v.chapter, v.verse);
    var act = practiceActionFor(v, t);
    var skipBtn = v.skippedDate === t
      ? '<button class="btn btn-outline" id="d-unskip">' + ICON.undo + 'Undo skip</button>'
      : '<button class="btn btn-outline" id="d-skip">' + ICON.skip + 'Skip today</button>';
    return '<div class="card scripture-card">' +
      '<div style="display:flex;gap:7px;flex-wrap:wrap;margin-bottom:13px">' + trBadge(v) + stageBadge(v) + '</div>' +
      '<div class="scripture"><span class="ref-tag">' + esc(C.refLabel(v.translation, v.abbrev, v.chapter, v.verse)) + '</span>' + esc(text) + '</div>' +
      '<div style="margin-top:18px">' + progressBar(C.verseProgressPct(v)) + '</div>' +
      '<p class="form-note" style="margin-top:12px">' + esc(C.statusLabel(v, t)) + '</p>' +
      '</div>' +
      '<div class="card">' +
      '<button class="btn ' + act.cls + ' btn-block" id="' + act.id + '">' + act.icon + ' ' + act.label + '</button>' +
      '<div class="btnrow" style="margin-top:10px">' + skipBtn +
      '<button class="btn btn-danger" id="d-delete">' + ICON.trash + 'Delete</button></div>' +
      '</div>';
  }

  function bindDetailButtons(root, vid) {
    on($('#d-practice', root), 'click', function () {
      var v = state.verses[vid];
      if (!v) return;
      var t = today();
      if (v.skippedDate === t) { startPractice(vid, v.stage === 1 ? 'day1' : (v.completed ? 'review' : 'stage')); return; }
      if (C.lockedToday(v, t)) { go('locked', { vid: vid }); return; }
      if (v.stage === 1) { startPractice(vid, 'day1'); return; }
      if (v.completed) { startPractice(vid, 'review'); return; }
      startPractice(vid, 'stage');
    });
    on($('#d-skip', root), 'click', function () {
      var v = state.verses[vid];
      if (!v) return;
      v.skippedDate = today();
      save();
      toast('Skipped today \u2014 back tomorrow. Nothing is lost.');
      render();
    });
    on($('#d-unskip', root), 'click', function () {
      var v = state.verses[vid];
      if (!v) return;
      v.skippedDate = null;
      save();
      toast('Skip undone \u2014 this verse is due again.');
      render();
    });
    on($('#d-delete', root), 'click', function () {
      var v = state.verses[vid];
      if (!v) return;
      confirmDialog({
        title: 'Delete this verse?',
        body: C.refLabel(v.translation, v.abbrev, v.chapter, v.verse) + ' and all of its progress will be removed from your list.',
        confirm: 'Delete', cancel: 'Keep it', danger: true,
      }).then(function (yes) {
        if (!yes) return;
        delete state.verses[vid];
        save();
        toast('Verse deleted.');
        go('verses', {});
      });
    });
  }

  // ==================================================================
  // SCREEN: welcome (first run)
  // ==================================================================
  SCREENS.welcome = function () {
    setChrome({ title: 'Welcome', meta: 'A gentle path to hidden scripture' });
    var hero = C.verseText('bsb', 'john', 3, 16) || C.verseText('web', 'john', 3, 16);
    return '<div class="screen"><div class="welcome">' +
      '<div class="welcome-hero">' +
      '<div class="emblem">' + ICON.book + '</div>' +
      '<div class="kicker">Verse Memorizer</div>' +
      '<h1>Hide the Word.<br>Keep it forever.</h1>' +
      '<div class="verse-wrap"><span class="qmark" aria-hidden="true">\u201C</span><div class="verse">' + esc(hero) + '</div>' +
      '<div class="cite">\u2014 John 3:16 (BSB)</div></div>' +
      '</div>' +
      '<div class="card welcome-how">' +
      '<div class="section-label" style="margin-top:2px">The gentle method</div>' +
      '<div class="help-step"><span class="n">1</span><div><div class="ht">Day 1 — read the verse</div><div class="hd">No blanks. Just study it carefully.</div></div></div>' +
      '<div class="help-step"><span class="n">2</span><div><div class="ht">Days 2\u201311 — fill in the blanks</div><div class="hd">Each day hides 10% more of the verse, in 5 short rounds. One stage per day — sleep is part of memorization.</div></div></div>' +
      '<div class="help-step"><span class="n">3</span><div><div class="ht">Day 12+ — daily review</div><div class="hd">Once memorized, type the whole verse once a day to keep it sharp.</div></div></div>' +
      '<div class="btnrow">' +
      '<button class="btn btn-primary" id="w-start">' + ICON.spark + 'Start memorizing</button>' +
      '<button class="btn btn-outline" id="w-help">How it works</button>' +
      '</div>' +
      '<p class="about" style="margin-top:14px">Offline \u00B7 no account \u00B7 BSB &amp; WEB (public domain)<br>Press <kbd>?</kbd> anytime for keyboard shortcuts.</p>' +
      '</div></div></div>';
  };

  function bindWelcome(root) {
    on($('#w-start', root), 'click', function () { state.settings.firstRun = false; save(); go('today', {}); });
    on($('#w-help', root), 'click', function () { go('help', {}); });
  }

  // ==================================================================
  // SCREEN: today (dashboard + due queue)
  // ==================================================================
  var TIPS = [
    'Sleep helps memory stick \u2014 the gap between rounds is part of the method.',
    'Type what you remember. Punctuation around a hidden word stays visible.',
    'Checking is forgiving about smart quotes, dashes and capitalisation.',
    'One stage per day. Finishing early just means \u201Cdone for today\u201D.',
    'Extra practice never counts toward your stage \u2014 it\u2019s a bonus rep.',
    'Short and frequent beats long and rare: five small rounds a day.',
    'Skipping a day loses nothing \u2014 the same stage resumes tomorrow.',
    'Start with verses that already weigh on your heart. Memory follows attention.',
  ];

  SCREENS.today = function () {
    advanceAll();
    var t = today();
    var vs = verseList();
    var due = vs.filter(function (v) { return C.dueToday(v, t); });
    var memorized = vs.filter(function (v) { return v.completed; }).length;
    var skippedToday = vs.filter(function (v) { return v.skippedDate === t; }).length;

    setChrome({
      title: 'Today',
      meta: dateLine() + (due.length ? ' \u00B7 ' + due.length + ' due' : (skippedToday ? ' \u00B7 day skipped' : (vs.length ? ' \u00B7 all done' : ''))),
    });

    var main;
    var resting = vs.filter(function (v) { return !C.dueToday(v, t); });
    var restingHTML = resting.length
      ? '<div class="section-label">Resting today \u2014 ' + resting.length + ' verse' + (resting.length === 1 ? '' : 's') + '</div>' +
        '<p class="lede">Spaced repetition at work \u2014 these come due on their own schedule. Tap any to peek.</p>' +
        '<div id="dash-resting">' + resting.map(function (v) { return ventryHTML(v); }).join('') + '</div>'
      : '';
    if (!vs.length) {
      main = emptyState(ICON.book, 'No verses yet',
        'Add a verse from the full Bible (BSB or WEB) and Day 1 starts today.',
        '<button class="btn btn-primary" data-go="add">' + ICON.plus + 'Add your first verse</button>');
    } else if (due.length) {
      main = '<div class="section-label" style="margin-top:2px">Due today \u2014 ' + due.length + ' verse' + (due.length === 1 ? '' : 's') + '</div>' +
        '<p class="lede">One stage per day \u2014 finishing early means done for today.</p>' +
        '<div id="dash-due">' + due.map(function (v) { return ventryHTML(v); }).join('') + '</div>' +
        '<div class="btnrow" style="margin-top:12px"><button class="btn btn-outline" id="skip-all">' + ICON.skip + 'Skip today (all)</button></div>' +
        restingHTML;
    } else if (skippedToday) {
      main = '<div class="card celebrate"><div class="big brass">' + ICON.calendar + '</div>' +
        '<h2>Day skipped \u2014 nothing is lost</h2>' +
        '<p>Resume tomorrow at the same stage. ' + skippedToday + ' verse' + (skippedToday === 1 ? '' : 's') + ' marked as skipped today.</p>' +
        '<button class="btn btn-primary" id="undo-skips">' + ICON.undo + 'Undo skip</button></div>' +
        restingHTML;
    } else {
      main = '<div class="card celebrate"><div class="big">' + ICON.checkCircle + '</div>' +
        '<h2>All done for today!</h2>' +
        '<p>Every verse has been practiced. Sleep helps memory stick — come back tomorrow.</p>' +
        '<button class="btn btn-solid" data-go="verses">Open My verses</button></div>' +
        restingHTML;
    }

    var streak = state.settings.streak || 0;
    var milestone = streak === 0 ? null : (streak < 7 ? 7 : streak < 30 ? 30 : streak < 100 ? 100 : 365);
    var side =
      '<div class="card stat-card">' +
      '<div class="stat-head">' + ICON.flame + '<span class="stat-label">Practice streak</span></div>' +
      (streak > 0
        ? '<div class="stat-num">' + streak + '<small>day' + (streak === 1 ? '' : 's') + '</small></div>' +
          '<div class="stat-sub">' + (milestone ? (milestone - streak) + ' more day' + (milestone - streak === 1 ? '' : 's') + ' to your ' + milestone + '-day milestone.' : 'Extraordinary rhythm \u2014 keep going.') + '</div>'
        : '<div class="stat-num">0<small>days</small></div>' +
          '<div class="stat-sub">Finish any practice today to begin a streak. Consistency beats intensity.</div>') +
      '</div>' +
      '<div class="card stat-card">' +
      '<div class="stat-head">' + ICON.list + '<span class="stat-label">Your library</span></div>' +
      '<div class="stat-grid">' +
      '<div class="stat-cell"><div class="sc-n">' + vs.length + '</div><div class="sc-l">verses</div></div>' +
      '<div class="stat-cell"><div class="sc-n">' + memorized + '</div><div class="sc-l">memorized</div></div>' +
      '</div>' +
      '<div class="btnrow" style="margin-top:12px">' +
      '<button class="btn btn-sm btn-outline" data-go="verses">My verses</button>' +
      '<button class="btn btn-sm btn-solid" data-go="add">' + ICON.plus + 'Add</button>' +
      '</div></div>' +
      '<div class="card tip-card">' +
      '<div class="tip-k">Gentle reminder</div>' +
      '<div class="tip-t">' + esc(TIPS[dayOfYear() % TIPS.length]) + '</div>' +
      '</div>';

    return '<div class="screen"><div class="dash">' +
      '<div class="dash-main">' + main + '</div>' +
      '<aside class="dash-side">' + side + '</aside>' +
      '</div></div>';
  };

  function dayOfYear() {
    var d = new Date();
    var start = new Date(d.getFullYear(), 0, 0);
    return Math.floor((d - start) / 86400000);
  }

  function bindToday(root) {
    on($('#skip-all', root), 'click', function () {
      var t = today();
      var n = 0;
      verseList().forEach(function (v) {
        if (C.dueToday(v, t)) { v.skippedDate = t; n++; }
      });
      save();
      toast(n + ' verse' + (n === 1 ? '' : 's') + ' skipped \u2014 back tomorrow, nothing lost.');
      render();
    });
    on($('#undo-skips', root), 'click', function () {
      var t = today();
      verseList().forEach(function (v) { if (v.skippedDate === t) v.skippedDate = null; });
      save();
      toast('Skips undone \u2014 everything is due again.');
      render();
    });
    $$('.ventry', root).forEach(function (b) {
      on(b, 'click', function () {
        var vid = b.getAttribute('data-vid');
        var v = state.verses[vid];
        if (!v) return;
        var t = today();
        if (C.lockedToday(v, t)) { go('locked', { vid: vid }); return; }
        if (v.skippedDate === t) { go('verses', { vid: vid }); return; }
        if (v.stage === 1) { startPractice(vid, 'day1'); return; }
        if (v.completed) { startPractice(vid, 'review'); return; }
        startPractice(vid, 'stage');
      });
    });
  }

  // ==================================================================
  // SCREEN: my verses (master-detail)
  // ==================================================================
  SCREENS.verses = function (params) {
    advanceAll();
    var vs = verseList().sort(function (a, b) { return b.addedAt - a.addedAt; });
    var memorized = vs.filter(function (v) { return v.completed; }).length;
    setChrome({
      title: 'My verses',
      meta: vs.length ? vs.length + ' verse' + (vs.length === 1 ? '' : 's') + ' \u00B7 ' + memorized + ' memorized' : 'Nothing saved yet',
      actions: '<button class="btn btn-sm btn-solid" data-go="add">' + ICON.plus + 'Add verse</button>',
    });

    var listBody;
    if (!vs.length) {
      listBody = emptyState(ICON.list, 'No verses saved',
        'Build your memorization list from the full Bible — BSB or WEB, any verse you like.',
        '<button class="btn btn-primary btn-sm" data-go="add">' + ICON.plus + 'Add a verse</button>');
    } else {
      listBody = '<div class="md-entries" id="md-entries">' + mdEntriesHTML(vs) + '</div>';
    }

    var sel = params.vid ? state.verses[params.vid] : null;
    if (params.vid && !sel) sel = null; // stale selection → graceful hint
    var paneHTML;
    if (!vs.length) {
      paneHTML = '<div class="md-hint">' + ICON.pointer +
        '<h3>Your list is empty</h3><p>Add a verse to see its full text, progress and actions here.</p></div>';
    } else if (sel) {
      paneHTML = '<div id="md-pane-inner">' + detailPaneHTML(sel) + '</div>';
    } else {
      paneHTML = '<div class="md-hint">' + ICON.pointer +
        '<h3>Select a verse</h3><p>Pick a verse from the list to read its full text, see progress, practice, skip or delete it.</p></div>';
    }

    return '<div class="screen"><div class="md">' +
      '<div class="md-list">' +
      '<div class="md-listhead">' +
      '<input class="input" id="verse-filter" type="search" placeholder="Filter by reference or status\u2026" aria-label="Filter verses" value="' + esc(mdFilter) + '" autocomplete="off">' +
      '<span id="filter-count"></span>' +
      '</div>' + listBody +
      '</div>' +
      '<div class="md-pane" id="md-pane">' + paneHTML + '</div>' +
      '</div></div>';
  };

  function mdEntriesHTML(vs) {
    var q = mdFilter.trim().toLowerCase();
    var shown = vs.filter(function (v) {
      if (!q) return true;
      var ref = C.refLabel(v.translation, v.abbrev, v.chapter, v.verse).toLowerCase();
      var status = C.statusLabel(v, today()).toLowerCase();
      return ref.indexOf(q) >= 0 || status.indexOf(q) >= 0 || v.translation.indexOf(q) >= 0;
    });
    if (!shown.length) {
      return '<div class="md-hint"><h3>No matches</h3><p>No saved verse matches \u201C' + esc(mdFilter) + '\u201D.</p></div>';
    }
    return shown.map(function (v) {
      return ventryHTML(v, { sel: current().params && current().params.vid === v.id });
    }).join('');
  }

  function refreshMdEntries() {
    var box = $('#md-entries', contentRoot);
    if (!box) return;
    var vs = verseList().sort(function (a, b) { return b.addedAt - a.addedAt; });
    box.innerHTML = mdEntriesHTML(vs);
    var q = mdFilter.trim();
    var shown = q ? vs.filter(function (v) {
      var ref = C.refLabel(v.translation, v.abbrev, v.chapter, v.verse).toLowerCase();
      var status = C.statusLabel(v, today()).toLowerCase();
      return ref.indexOf(q.toLowerCase()) >= 0 || status.indexOf(q.toLowerCase()) >= 0 || v.translation.indexOf(q) >= 0;
    }).length : vs.length;
    var cnt = $('#filter-count', contentRoot);
    if (cnt) cnt.textContent = q ? shown + ' of ' + vs.length : vs.length + ' saved';
    bindMdRows();
  }

  function bindMdRows() {
    $$('.ventry', contentRoot).forEach(function (b) {
      if (b.__mdBound) return;
      b.__mdBound = true;
      on(b, 'click', function () {
        var vid = b.getAttribute('data-vid');
        if (current().params && current().params.vid === vid) return;
        go('verses', { vid: vid });
      });
    });
  }

  function bindVerses(root, params) {
    var fi = $('#verse-filter', root);
    on(fi, 'input', function () { mdFilter = fi.value; refreshMdEntries(); });
    bindMdRows();
    var cnt = $('#filter-count', root);
    if (cnt) {
      var vs = verseList();
      cnt.textContent = mdFilter.trim()
        ? $$('.ventry', root).length + ' of ' + vs.length
        : vs.length + ' saved';
    }
    var inner = $('#md-pane-inner', root);
    if (inner && params.vid && state.verses[params.vid]) bindDetailButtons(inner, params.vid);
  }

  // ==================================================================
  // SCREEN: verse detail (standalone fallback)
  // ==================================================================
  SCREENS.detail = function (params) {
    var v = state.verses[params.vid];
    if (!v) {
      setChrome({ title: 'Verse', meta: 'Not found' });
      replaceAfterRender = { screen: 'verses', params: {} };
      return '<div class="screen narrow"></div>';
    }
    advanceAll();
    v = state.verses[params.vid];
    if (!v) {
      setChrome({ title: 'Verse', meta: 'Not found' });
      replaceAfterRender = { screen: 'verses', params: {} };
      return '<div class="screen narrow"></div>';
    }
    setChrome({ title: C.refLabel(v.translation, v.abbrev, v.chapter, v.verse), meta: C.statusLabel(v, today()) });
    return '<div class="screen narrow">' + detailPaneHTML(v) + '</div>';
  };

  function bindDetail(root, params) {
    if (params.vid && state.verses[params.vid]) bindDetailButtons(root, params.vid);
  }

  // ==================================================================
  // SCREEN: locked (informational)
  // ==================================================================
  SCREENS.locked = function (params) {
    var v = state.verses[params.vid];
    if (!v) {
      setChrome({ title: 'Verse', meta: '' });
      replaceAfterRender = { screen: 'today', params: {} };
      return '<div class="screen narrow"></div>';
    }
    var t = today();
    var text = C.verseText(v.translation, v.abbrev, v.chapter, v.verse);
    var reason;
    if (v.completed) {
      reason = 'Verse memorized \u2014 your daily review starts tomorrow. One full-verse recall a day keeps it sharp.';
    } else if (v.rounds >= C.ROUNDS_PER_STAGE && v.stageDoneDate === t) {
      reason = 'Stage ' + v.stage + ' is complete for today \u2014 sleep helps memory stick. Stage ' + (v.stage + 1) + ' unlocks tomorrow.';
    } else {
      reason = 'Stage ' + v.stage + ' unlocks tomorrow. Today\u2019s stage is finished \u2014 rest wins this round.';
    }
    setChrome({ title: C.refLabel(v.translation, v.abbrev, v.chapter, v.verse), meta: C.statusLabel(v, t) });
    var tomorrow = !v.completed
      ? '<div class="card tight" style="margin-top:14px">' +
        '<div class="section-label" style="margin:0 0 8px">Tomorrow</div>' +
        '<p class="form-note" style="margin:0">Stage ' + (v.stage + 1) + ' \u2014 ' + C.stageHiddenPct(v.stage + 1) + '% of words hidden, in 5 short rounds. Your progress, streak and everything else stay exactly as they are.</p>' +
        '</div>'
      : '';
    return '<div class="screen narrow">' +
      '<div class="card locked-card">' +
      '<div class="reason">' + ICON.info + '<span>' + esc(reason) + '</span></div>' +
      '<div class="scripture"><span class="ref-tag">' + esc(C.refLabel(v.translation, v.abbrev, v.chapter, v.verse)) + '</span>' + esc(text) + '</div>' +
      '<div class="btnrow" style="margin-top:18px">' +
      '<button class="btn btn-outline btn-block" id="l-extra">' + ICON.spark + 'Extra practice (optional)</button>' +
      '</div>' +
      '<p class="form-note">Extra practice never counts toward today\u2019s stage \u2014 it\u2019s just a bonus rep.</p>' +
      '</div>' + tomorrow + '</div>';
  };

  function bindLocked(root, params) {
    on($('#l-extra', root), 'click', function () { startPractice(params.vid, 'extra'); });
  }

  // ==================================================================
  // SCREEN: practice (focus mode)
  // ==================================================================
  var practice = null; // active session

  function isPracticeScreen() { return current() && current().screen === 'practice'; }

  function practiceUnsaved() {
    if (!practice || !practice.tokens) return false;
    if (practice.mode === 'day1') return false;
    if (practice.roundDone) return false;
    return practice.inputs.some(function (x) { return x && x.trim() !== ''; });
  }

  function discardPracticeAnswers() {
    if (!practice) return;
    if (practice.mode === 'stage' && practice.drawn && !practice.roundDone) {
      var v = state.verses[practice.vid];
      if (v) { C.discardRound(v, practice.drawn); save(); }
    }
    practice = null;
  }

  /** Ask once, then run `onYes`. Used by every exit path. */
  function exitPracticeGuarded(onYes) {
    if (!practiceUnsaved()) {
      practice = null;
      onYes();
      return;
    }
    confirmDialog({
      title: 'Leave practice?',
      body: 'This round\u2019s typed answers will be discarded. Your stage progress and round plan are safe.',
      confirm: 'Leave practice', cancel: 'Keep practicing',
    }).then(function (yes) {
      if (!yes) return;
      discardPracticeAnswers();
      onYes();
    });
  }

  function startPractice(vid, mode) {
    var v = state.verses[vid];
    if (!v) return;
    var t = today();
    if (mode !== 'extra' && C.lockedToday(v, t)) { go('locked', { vid: vid }); return; }
    if (v.stage === 1 && mode !== 'extra' && mode !== 'review') mode = 'day1';
    if (v.completed && mode !== 'extra') mode = 'review';

    var text = C.verseText(v.translation, v.abbrev, v.chapter, v.verse);
    var tokens = C.tokenize(text);
    var hideable = C.hideableIndices(tokens);
    var sess = {
      vid: vid, mode: mode, tokens: tokens, hideable: hideable,
      hidden: {}, inputs: tokens.map(function () { return ''; }),
      checked: tokens.map(function () { return null; }),
      roundDone: false, shownAnswers: false, drawn: null, message: null, messageButtons: null,
    };
    practice = sess;

    if (mode === 'stage') {
      if (hideable.length === 0) {
        completeRound(true); // degenerate verse: round finishes immediately
      } else {
        sess.drawn = C.drawRound(v, v.stage, hideable.length);
        sess.drawn.forEach(function (i) { sess.hidden[i] = true; });
        save();
      }
    } else if (mode === 'review') {
      hideable.forEach(function (i) { sess.hidden[i] = true; });
      if (hideable.length === 0) completeReview();
    } else if (mode === 'extra') {
      var ex = C.extraHidden(v.stage, hideable.length);
      ex.forEach(function (i) { sess.hidden[i] = true; });
      sess.drawn = ex;
    }
    go('practice', { vid: vid, mode: mode });
  }

  function practiceMetaLabel(p, v) {
    if (p.mode === 'day1') return 'Day 1 — read and confirm';
    if (p.mode === 'review') return 'Daily review — type the whole verse from memory';
    if (p.mode === 'extra') return 'Extra practice — doesn\u2019t count toward today\u2019s stage';
    var pct = C.stageHiddenPct(v.stage);
    var roundNo = Math.min(v.rounds + 1, C.ROUNDS_PER_STAGE);
    return 'Stage ' + v.stage + ' · ' + pct + '% hidden · Round ' + roundNo + ' of ' + C.ROUNDS_PER_STAGE;
  }

  function renderPracticeBody() {
    var p = practice;
    var v = state.verses[p.vid];
    var ref = C.refLabel(v.translation, v.abbrev, v.chapter, v.verse);
    setChrome({
      title: ref + ' · ' + v.translation.toUpperCase(),
      meta: practiceMetaLabel(p, v),
    });

    var bannerCls = p.mode === 'review' ? ' review' : (p.mode === 'extra' ? ' extra' : '');
    var banner, dots = '';

    if (p.mode === 'day1') {
      banner = '<div class="practice-banner"><strong>Day 1 — read the verse.</strong> No blanks today. Read it carefully, then tap \u201CI\u2019ve studied it\u201D. Stage 2 unlocks tomorrow.</div>';
    } else if (p.mode === 'review') {
      banner = '<div class="practice-banner' + bannerCls + '"><strong>Memorized! Daily review</strong> — type the whole verse from memory.</div>';
    } else if (p.mode === 'extra') {
      banner = '<div class="practice-banner' + bannerCls + '"><strong>Extra practice</strong> — doesn\u2019t count toward today\u2019s stage.</div>';
    } else {
      var pct = C.stageHiddenPct(v.stage);
      var roundNo = Math.min(v.rounds + 1, C.ROUNDS_PER_STAGE);
      banner = '<div class="practice-banner"><strong>Stage ' + v.stage + '</strong> — ' + pct + '% of words hidden. Round ' + roundNo + ' of ' + C.ROUNDS_PER_STAGE + ' today.</div>';
      dots = '<div class="dots" role="img" aria-label="Round ' + roundNo + ' of 5">' +
        [0, 1, 2, 3, 4].map(function (i) {
          return '<i class="' + (i < v.rounds ? 'done' : (i === v.rounds ? 'now' : '')) + '"></i>';
        }).join('') +
        '<span class="dots-label">' + roundNo + ' / ' + C.ROUNDS_PER_STAGE + '</span>' +
        '</div>';
    }

    // scripture with blanks
    var html = p.tokens.map(function (tok, i) {
      if (p.hidden[i]) {
        var w = Math.max(4, tok.core.length + 1.5);
        var cls = 'blank' + (p.checked[i] === true ? ' correct' : (p.checked[i] === false ? ' wrong' : ''));
        var dis = (p.roundDone || p.checked[i] === true) ? ' disabled' : '';
        return '<span class="punct">' + esc(tok.pre) + '</span>' +
          '<input class="' + cls + '" style="width:' + w.toFixed(1) + 'ch" type="text" inputmode="text" ' +
          'autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" ' +
          'data-blank="' + i + '" aria-label="Hidden word ' + (i + 1) + '" value="' + esc(p.inputs[i]) + '"' + dis + '>' +
          '<span class="punct">' + esc(tok.post) + '</span>';
      }
      return '<span>' + esc(tok.pre) + esc(tok.core) + esc(tok.post) + '</span>';
    }).join(' ');

    var refTag = '<span class="ref-tag">' + esc(ref) + ' \u00B7 ' + esc(v.translation.toUpperCase()) + '</span>';

    // action area
    var actions;
    if (p.message) {
      actions = '<div class="practice-banner' + (p.mode === 'review' ? ' review' : '') + '" style="margin-bottom:10px">' + p.message + '</div>' +
        '<div class="btnrow">' + p.messageButtons + '</div>';
    } else if (p.mode === 'day1') {
      actions = '<div class="btnrow">' +
        '<button class="btn btn-primary" id="p-studied">' + ICON.check + 'I\u2019ve studied it</button>' +
        '<button class="btn btn-ghost" id="p-leave">Leave practice <kbd>Esc</kbd></button></div>';
    } else if (p.roundDone) {
      actions = '<div class="btnrow">' + p.messageButtons + '</div>';
    } else {
      var showLbl = p.mode === 'extra' || p.mode === 'review' ? 'Show answer' : 'Show answers';
      actions = '<div id="p-feedback"></div>' +
        '<div class="btnrow" style="margin-top:10px">' +
        '<button class="btn btn-primary" id="p-check">' + ICON.check + ' Check</button>' +
        '<button class="btn btn-outline" id="p-show">' + ICON.eye + ' ' + showLbl + '</button>' +
        '<span style="flex:1"></span>' +
        (p.mode === 'extra'
          ? '<button class="btn btn-ghost" id="p-leave">Done</button>'
          : '<button class="btn btn-ghost" id="p-leave">Leave practice <kbd>Esc</kbd></button>') +
        '</div>';
    }

    return '<div class="screen narrow">' +
      '<div class="practice-head">' + banner + dots + '</div>' +
      '<div class="card scripture-card"><div class="scripture">' + refTag + html + '</div></div>' +
      '<div class="actionbar" id="p-actions">' + actions + '</div>' +
      '</div>';
  }

  SCREENS.practice = function () {
    if (!practice) {
      setChrome({ title: 'Practice', meta: '' });
      replaceAfterRender = { screen: 'today', params: {} };
      return '<div class="screen narrow"></div>';
    }
    return renderPracticeBody();
  };

  function feedback(msg, kind) {
    var box = $('#p-feedback');
    if (box) {
      box.innerHTML = '<div class="form-' + (kind || 'note') + '" style="margin-bottom:10px">' + msg + '</div>';
    }
  }

  function refreshPractice() {
    if (!isPracticeScreen()) return;
    contentRoot.innerHTML = renderPracticeBody();
    applyChrome();
    bindPractice();
    if (headingEl) { try { headingEl.focus({ preventScroll: true }); } catch (e) {} }
  }

  function completeRound(degenerate) {
    var p = practice;
    var v = state.verses[p.vid];
    var t = today();
    if (!v) return;
    if (p.drawn && p.mode === 'stage') C.commitRound(v, p.drawn);
    v.rounds += 1;
    if (v.rounds >= C.ROUNDS_PER_STAGE) v.stageDoneDate = t;
    p.roundDone = true;
    save();
    recordPractice();

    var msg, btns;
    if (degenerate) {
      msg = 'This verse has no hideable words — the round finished by itself. Progress saved.';
    } else if (v.rounds >= C.ROUNDS_PER_STAGE) {
      if (v.stage >= C.STAGES_TOTAL) {
        msg = '<strong>Verse memorized!</strong> Your daily full-verse review starts tomorrow.';
      } else {
        msg = '<strong>Stage ' + v.stage + ' complete — all 5 rounds!</strong> Stage ' + (v.stage + 1) + ' (' + C.stageHiddenPct(v.stage + 1) + '% hidden) unlocks tomorrow.';
      }
    } else {
      msg = '<strong>Round ' + v.rounds + ' of ' + C.ROUNDS_PER_STAGE + ' complete!</strong>' + (p.shownAnswers ? ' (answers were shown)' : '');
    }
    if (v.rounds >= C.ROUNDS_PER_STAGE) {
      btns = '<button class="btn btn-primary" data-act="done-today">' + ICON.check + 'Done for today</button>';
    } else {
      btns = '<button class="btn btn-primary" data-act="next-round">Next round \u203A</button>' +
        '<button class="btn btn-solid" data-act="done-today">Done for now</button>';
    }
    p.message = msg;
    p.messageButtons = btns;
    refreshPractice();
  }

  function completeReview() {
    var p = practice;
    var v = state.verses[p.vid];
    if (!v) return;
    v.lastReviewDate = today();
    p.roundDone = true;
    save();
    recordPractice();
    p.message = '<strong>Review complete for today!</strong> See you tomorrow.' + (p.shownAnswers ? ' (answers were shown)' : '');
    p.messageButtons = '<button class="btn btn-primary" data-act="done-today">' + ICON.check + 'Done</button>' +
      '<button class="btn btn-outline" data-act="review-again">Review again anyway</button>';
    refreshPractice();
  }

  function completeExtra() {
    var p = practice;
    p.roundDone = true;
    recordPractice();
    p.message = '<strong>Extra round complete!</strong> It doesn\u2019t count toward today\u2019s stage — nice reps though.';
    p.messageButtons = '<button class="btn btn-primary" data-act="another-round">' + ICON.undo + 'Another round</button>' +
      '<button class="btn btn-solid" data-act="done-today">Done</button>';
    refreshPractice();
  }

  function nextRound() {
    var p = practice;
    var v = state.verses[p.vid];
    if (!v) return;
    var hideable = p.hideable;
    if (hideable.length === 0) { completeRound(true); return; } // degenerate verse
    p.drawn = C.drawRound(v, v.stage, hideable.length);
    p.hidden = {};
    p.inputs = p.tokens.map(function () { return ''; });
    p.checked = p.tokens.map(function () { return null; });
    p.roundDone = false;
    p.shownAnswers = false;
    p.message = null;
    p.messageButtons = null;
    p.drawn.forEach(function (i) { p.hidden[i] = true; });
    save();
    refreshPractice();
  }

  function checkAnswers() {
    var p = practice;
    var anyFilled = false, allCorrect = true, wrongCount = 0;
    p.tokens.forEach(function (tok, i) {
      if (!p.hidden[i]) return;
      var val = p.inputs[i];
      if (val && val.trim() !== '') anyFilled = true;
      var ok = val.trim() !== '' && C.normalizeWord(val) === C.normalizeWord(tok.core);
      p.checked[i] = ok;
      if (!ok) { allCorrect = false; wrongCount++; }
    });
    if (!anyFilled) {
      feedback('Fill in every blank, then press Check.', 'error');
      refreshPractice();
      return;
    }
    if (allCorrect) {
      if (p.mode === 'review') completeReview();
      else if (p.mode === 'extra') completeExtra();
      else completeRound(false);
    } else {
      feedback('<strong>' + wrongCount + ' word' + (wrongCount === 1 ? '' : 's') + ' still wrong</strong> — check the red boxes and try again.', 'error');
      refreshPractice();
    }
  }

  function showAnswers() {
    var p = practice;
    var v = state.verses[p.vid];
    p.shownAnswers = true;
    p.tokens.forEach(function (tok, i) {
      if (!p.hidden[i]) return;
      p.inputs[i] = tok.core;
      p.checked[i] = true;
    });
    if (p.mode === 'review') { completeReview(); return; }
    if (p.mode === 'extra') { p.roundDone = true; completeExtra(); return; }
    completeRound(false);
  }

  function bindPractice() {
    var p = practice;
    if (!p) return;
    // blanks
    $$('input.blank', contentRoot).forEach(function (inp) {
      var i = parseInt(inp.getAttribute('data-blank'), 10);
      on(inp, 'input', function () {
        p.inputs[i] = inp.value;
        if (p.checked[i] !== null) { p.checked[i] = null; inp.classList.remove('correct', 'wrong'); }
      });
      on(inp, 'keydown', function (e) {
        if (e.key !== 'Enter') return;
        e.preventDefault();
        var blanks = $$('input.blank:not([disabled])', contentRoot);
        var pos = blanks.indexOf(inp);
        if (pos >= 0 && pos + 1 < blanks.length) blanks[pos + 1].focus();
        else { var chk = $('#p-check'); if (chk) chk.click(); }
      });
    });
    on($('#p-check', contentRoot), 'click', checkAnswers);
    on($('#p-show', contentRoot), 'click', showAnswers);
    on($('#p-studied', contentRoot), 'click', function () {
      var v = state.verses[p.vid];
      var t = today();
      v.stage = 2;
      v.rounds = 0;
      v.stageStartDate = C.tomorrow(t);
      v.stageDoneDate = null;
      save();
      recordPractice();
      practice = null;
      toast('Day 1 complete \u2014 Stage 2 (10% hidden) unlocks tomorrow.');
      // Replace the practice entry with the verse in My verses (not a new push).
      nav[navIndex] = { screen: 'verses', params: { vid: p.vid } };
      try { history.replaceState({ vm: navIndex }, ''); } catch (e) {}
      render();
    });
    on($('#p-leave', contentRoot), 'click', function () {
      exitPracticeGuarded(function () { back(); });
    });
    // message buttons (delegated)
    var acts = $('#p-actions', contentRoot);
    if (acts) {
      on(acts, 'click', function (e) {
        var b = e.target.closest ? e.target.closest('[data-act]') : null;
        if (!b) return;
        var act = b.getAttribute('data-act');
        var v = state.verses[p.vid];
        if (act === 'next-round') nextRound();
        else if (act === 'done-today') {
          practice = null;
          back();
        } else if (act === 'review-again') {
          var vid = p.vid;
          practice = null;
          startPractice(vid, 'extra');
        } else if (act === 'another-round') {
          var vid2 = p.vid;
          var stage = v ? v.stage : 2;
          var hide = p.hideable;
          practice = null;
          var ex = C.extraHidden(stage, hide.length);
          practice = {
            vid: vid2, mode: 'extra', tokens: p.tokens, hideable: hide,
            hidden: {}, inputs: p.tokens.map(function () { return ''; }),
            checked: p.tokens.map(function () { return null; }),
            roundDone: false, shownAnswers: false, drawn: ex, message: null, messageButtons: null,
          };
          ex.forEach(function (i) { practice.hidden[i] = true; });
          refreshPractice();
        }
      });
    }
  }

  // ==================================================================
  // SCREEN: add a verse
  // ==================================================================
  var addSel = {
    tr: (state.settings && TRANSLATIONS_OK(state.settings.lastAddTr)) ? state.settings.lastAddTr : 'bsb',
    abbrev: 'john', chapter: 1, checked: {}, searchErr: null, searchNote: null, searchQ: '',
  };
  function TRANSLATIONS_OK(t) { return t === 'bsb' || t === 'web'; }
  function rememberAddTr() {
    if (state.settings.lastAddTr !== addSel.tr) { state.settings.lastAddTr = addSel.tr; save(); }
  }

  function bookOptions(tr, selAbbrev) {
    return C.allBooks(tr).map(function (b) {
      return '<option value="' + esc(b.abbrev) + '"' + (b.abbrev === selAbbrev ? ' selected' : '') + '>' + esc(b.name) + '</option>';
    }).join('');
  }
  function chapterOptions(tr, abbrev, chapter) {
    var book = C.getBook(tr, abbrev);
    var n = book ? book.chapters.length : 1;
    var out = '';
    for (var i = 1; i <= n; i++) {
      out += '<option value="' + i + '"' + (i === chapter ? ' selected' : '') + '>Chapter ' + i + '</option>';
    }
    return out;
  }

  function checkedCount() {
    return Object.keys(addSel.checked).filter(function (k) { return addSel.checked[k]; }).length;
  }

  SCREENS.add = function (params) {
    setChrome({ title: 'Add a verse', meta: 'Search a reference or pick verses from the full Bible', actions: '' });
    var book = C.getBook(addSel.tr, addSel.abbrev);
    if (!book) { addSel.abbrev = 'john'; addSel.chapter = 1; book = C.getBook(addSel.tr, 'john'); }
    var chapCount = book ? book.chapters.length : 1;
    if (addSel.chapter > chapCount) addSel.chapter = chapCount;
    var verses = book ? book.chapters[addSel.chapter - 1] : [];
    var rows = '';
    verses.forEach(function (text, idx) {
      if (text === '') return; // merged/omitted — skip silently
      var vnum = idx + 1;
      var id = C.verseId(addSel.tr, addSel.abbrev, addSel.chapter, vnum);
      var isChecked = !!addSel.checked[id];
      rows += '<label class="checkrow" data-row="' + vnum + '">' +
        '<input type="checkbox" data-vcheck="' + vnum + '"' + (isChecked ? ' checked' : '') + '>' +
        '<span class="vnum">' + vnum + '</span><span>' + esc(text) + '</span></label>';
    });
    var n = checkedCount();

    return '<div class="screen"><div class="addgrid">' +
      '<div class="add-main">' +
      '<div class="card">' +
      '<div class="seg" role="group" aria-label="Translation">' +
      '<button data-tr="bsb" aria-pressed="' + (addSel.tr === 'bsb') + '">BSB</button>' +
      '<button data-tr="web" aria-pressed="' + (addSel.tr === 'web') + '">WEB</button>' +
      '</div>' +
      '<label class="flabel" for="ref-search">Reference search</label>' +
      '<div style="display:flex;gap:8px">' +
      '<input class="input" id="ref-search" placeholder="e.g. John 3:16, Psalm 23:1-4, Romans 8" autocomplete="off" value="' + esc(addSel.searchQ) + '">' +
      '<button class="btn btn-solid" id="ref-go" style="flex:none">' + ICON.search + 'Find</button>' +
      '</div>' +
      '<label class="flabel" for="book-sel">Book</label>' +
      '<select class="input" id="book-sel">' + bookOptions(addSel.tr, addSel.abbrev) + '</select>' +
      '<label class="flabel" for="chap-sel">Chapter</label>' +
      '<select class="input" id="chap-sel">' + chapterOptions(addSel.tr, addSel.abbrev, addSel.chapter) + '</select>' +
      '<div style="display:flex;gap:8px;margin-top:14px;align-items:center">' +
      '<button class="btn btn-sm btn-outline" id="sel-all">Select all</button>' +
      '<button class="btn btn-sm btn-ghost" id="sel-clear">Clear</button>' +
      '</div>' +
      '<div class="checklist" id="verse-checklist">' + (rows || '<div class="form-note" style="padding:14px">No verses in this chapter.</div>') + '</div>' +
      '</div></div>' +
      '<aside class="add-side">' +
      '<div class="card">' +
      '<div class="sel-count-big" id="sel-count">' + n + '</div>' +
      '<div class="sel-count-label">verse' + (n === 1 ? '' : 's') + ' selected</div>' +
      (addSel.searchErr ? '<div class="form-error">' + esc(addSel.searchErr) + '</div>' : '') +
      (addSel.searchNote ? '<div class="form-note info">' + esc(addSel.searchNote) + '</div>' : '') +
      '<button class="btn btn-primary btn-block" id="add-confirm"' + (n === 0 ? ' disabled' : '') + '>' + ICON.plus + ' ' +
      (n === 0 ? 'Select verses' : 'Add ' + n + ' verse' + (n === 1 ? '' : 's') + ' to memorize') + '</button>' +
      '<p class="form-note" style="margin-top:12px">New verses start at <strong>Stage 1 · Day 1</strong> — read today, blanks from tomorrow.</p>' +
      '</div></aside>' +
      '</div></div>';
  };

  function bindAdd(root, params) {
    $$('[data-tr]', root).forEach(function (b) {
      on(b, 'click', function () {
        addSel.tr = b.getAttribute('data-tr');
        addSel.searchErr = null; addSel.searchNote = null;
        rememberAddTr();
        // checked verses are preserved (keyed by verse id incl. translation)
        render();
      });
    });
    on($('#book-sel', root), 'change', function (e) {
      addSel.abbrev = e.target.value; addSel.chapter = 1; addSel.searchErr = null; addSel.searchNote = null; render();
    });
    on($('#chap-sel', root), 'change', function (e) {
      addSel.chapter = parseInt(e.target.value, 10); addSel.searchErr = null; addSel.searchNote = null; render();
    });
    function doSearch() {
      var inp = $('#ref-search', root);
      var q = inp ? inp.value : '';
      addSel.searchQ = q;
      try {
        var parsed = C.parseReference(q);
        var expanded = C.expandReference(parsed, addSel.tr);
        if (!expanded.verses.length && !expanded.skipped.length) throw new Error('No such chapter.');
        addSel.abbrev = parsed.abbrev;
        addSel.chapter = parsed.chapter;
        addSel.searchErr = null;
        expanded.verses.forEach(function (v) {
          addSel.checked[C.verseId(addSel.tr, parsed.abbrev, parsed.chapter, v)] = true;
        });
        var msg = 'Found ' + C.refLabel(addSel.tr, parsed.abbrev, parsed.chapter, expanded.verses[0] || 1);
        if (expanded.verses.length > 1) msg = 'Found ' + expanded.verses.length + ' verses in ' + C.getBook(addSel.tr, parsed.abbrev).name + ' ' + parsed.chapter + '.';
        if (expanded.skipped.length) {
          msg += ' ' + expanded.skipped.length + ' verse' + (expanded.skipped.length === 1 ? '' : 's') +
            ' in that range ' + (expanded.skipped.length === 1 ? 'is' : 'are') + ' merged into a nearby verse and ' + (expanded.skipped.length === 1 ? 'was' : 'were') + ' skipped.';
        }
        addSel.searchNote = msg;
        render();
        var first = $('.checkrow input:checked', contentRoot);
        if (first && first.closest) {
          var row = first.closest('.checkrow');
          var reduce = false;
          try { reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) {}
          if (row && row.scrollIntoView) row.scrollIntoView({ block: 'center', behavior: reduce ? 'auto' : 'smooth' });
        }
      } catch (err) {
        addSel.searchErr = err.message || 'Couldn\u2019t read that reference.';
        addSel.searchNote = null;
        render();
        var inp2 = $('#ref-search', contentRoot);
        if (inp2) { inp2.focus(); }
      }
    }
    on($('#ref-go', root), 'click', doSearch);
    on($('#ref-search', root), 'keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); doSearch(); } });

    $$('[data-vcheck]', root).forEach(function (cb) {
      on(cb, 'change', function () {
        var vnum = parseInt(cb.getAttribute('data-vcheck'), 10);
        var id = C.verseId(addSel.tr, addSel.abbrev, addSel.chapter, vnum);
        addSel.checked[id] = cb.checked;
        updateAddCount();
      });
    });
    on($('#sel-all', root), 'click', function () {
      $$('[data-vcheck]', root).forEach(function (cb) {
        cb.checked = true;
        var vnum = parseInt(cb.getAttribute('data-vcheck'), 10);
        addSel.checked[C.verseId(addSel.tr, addSel.abbrev, addSel.chapter, vnum)] = true;
      });
      updateAddCount();
    });
    on($('#sel-clear', root), 'click', function () {
      $$('[data-vcheck]', root).forEach(function (cb) {
        cb.checked = false;
        var vnum = parseInt(cb.getAttribute('data-vcheck'), 10);
        addSel.checked[C.verseId(addSel.tr, addSel.abbrev, addSel.chapter, vnum)] = false;
      });
      updateAddCount();
    });
    on($('#add-confirm', root), 'click', function () {
      var t = today();
      var added = 0, dupes = 0;
      Object.keys(addSel.checked).forEach(function (id) {
        if (!addSel.checked[id]) return;
        if (state.verses[id]) { dupes++; addSel.checked[id] = false; return; }
        var parts = id.split(':');
        var rec = C.newVerseRecord(parts[0], parts[1], parseInt(parts[2], 10), parseInt(parts[3], 10), t);
        state.verses[id] = rec;
        added++;
      });
      if (added) {
        // clear all selections
        Object.keys(addSel.checked).forEach(function (k) { addSel.checked[k] = false; });
        save();
        toast('Added ' + added + ' verse' + (added === 1 ? '' : 's') + ' \u2014 Day 1 ready!' + (dupes ? ' (' + dupes + ' already saved)' : ''));
        go('today', {});
      } else if (dupes) {
        addSel.searchNote = dupes + ' selected verse' + (dupes === 1 ? '' : 's') + ' ' + (dupes === 1 ? 'was' : 'were') + ' already saved.';
        render();
      }
    });

    // auto-search handed over from the command palette (consume the param
    // first so the re-render it triggers doesn't search again)
    if (params && params.ref) {
      var handed = params.ref;
      params.ref = null;
      addSel.searchQ = handed;
      var ri = $('#ref-search', root);
      if (ri) ri.value = handed;
      doSearch();
    }
  }

  function updateAddCount() {
    var n = checkedCount();
    var cnt = $('#sel-count', contentRoot);
    if (cnt) cnt.textContent = String(n);
    var lbl = $('.sel-count-label', contentRoot);
    if (lbl) lbl.textContent = n + ' verse' + (n === 1 ? '' : 's') + ' selected';
    var btn = $('#add-confirm', contentRoot);
    if (btn) {
      btn.disabled = n === 0;
      btn.innerHTML = ICON.plus + ' ' + (n === 0 ? 'Select verses' : 'Add ' + n + ' verse' + (n === 1 ? '' : 's') + ' to memorize');
    }
  }

  // ==================================================================
  // SCREEN: browse the Bible
  // ==================================================================
  var browseSel = {
    tr: (state.settings && (state.settings.lastBrowseTr === 'bsb' || state.settings.lastBrowseTr === 'web')) ? state.settings.lastBrowseTr : 'bsb',
    abbrev: (state.settings && state.settings.lastBrowseBook) || 'john',
    chapter: (state.settings && state.settings.lastBrowseChapter) || 1,
  };
  if (!C.getBook(browseSel.tr, browseSel.abbrev)) { browseSel.abbrev = 'john'; browseSel.chapter = 1; }
  function rememberBrowse() {
    var s = state.settings;
    if (s.lastBrowseTr !== browseSel.tr || s.lastBrowseBook !== browseSel.abbrev || s.lastBrowseChapter !== browseSel.chapter) {
      s.lastBrowseTr = browseSel.tr; s.lastBrowseBook = browseSel.abbrev; s.lastBrowseChapter = browseSel.chapter;
      save();
    }
  }

  SCREENS.browse = function () {
    setChrome({ title: 'Browse the Bible', meta: 'Read any chapter — add verses as you read' });
    var book = C.getBook(browseSel.tr, browseSel.abbrev);
    if (!book) { browseSel.abbrev = 'john'; browseSel.chapter = 1; book = C.getBook(browseSel.tr, 'john'); }
    var idx = null;
    (function () {
      var books = C.allBooks(browseSel.tr), acc = 0;
      for (var i = 0; i < books.length; i++) {
        if (books[i].abbrev === browseSel.abbrev) { idx = { bi: i, ci: browseSel.chapter - 1 }; break; }
        acc += books[i].chapters.length;
      }
      if (idx) {
        idx.flat = acc + idx.ci;
        var total = books.reduce(function (s, b) { return s + b.chapters.length; }, 0);
        idx.prevDisabled = idx.flat <= 0;
        idx.nextDisabled = idx.flat >= total - 1;
        idx.total = total;
      }
    })();
    var verses = book ? book.chapters[browseSel.chapter - 1] : [];
    var rows = '';
    verses.forEach(function (text, i) {
      if (text === '') return;
      var vnum = i + 1;
      var id = C.verseId(browseSel.tr, browseSel.abbrev, browseSel.chapter, vnum);
      var saved = !!state.verses[id];
      rows += '<div class="vrow" id="browse-row-' + vnum + '">' +
        '<span class="vnum">' + vnum + '</span>' +
        '<span class="vtext">' + esc(text) + '</span>' +
        '<button class="vadd' + (saved ? ' saved' : '') + '" data-badd="' + vnum + '" aria-label="' + (saved ? 'Already in your verses' : 'Add verse ' + vnum) + '" title="' + (saved ? 'Already in your verses' : 'Add to memorization') + '">' + (saved ? ICON.check : ICON.plus) + '</button>' +
        '</div>';
    });

    return '<div class="screen">' +
      '<div class="card tight">' +
      '<div style="display:flex;gap:10px;flex-wrap:wrap;align-items:center">' +
      '<div class="seg" role="group" aria-label="Translation">' +
      '<button data-btr="bsb" aria-pressed="' + (browseSel.tr === 'bsb') + '">BSB</button>' +
      '<button data-btr="web" aria-pressed="' + (browseSel.tr === 'web') + '">WEB</button>' +
      '</div>' +
      '<select class="input" id="b-book" style="flex:2;min-width:180px;width:auto">' + bookOptions(browseSel.tr, browseSel.abbrev) + '</select>' +
      '<select class="input" id="b-chap" style="flex:1;min-width:130px;width:auto">' + chapterOptions(browseSel.tr, browseSel.abbrev, browseSel.chapter) + '</select>' +
      '<button class="btn btn-sm btn-outline" id="b-prev"' + (idx && idx.prevDisabled ? ' disabled' : '') + '>' + ICON.back + 'Prev</button>' +
      '<button class="btn btn-sm btn-outline" id="b-next"' + (idx && idx.nextDisabled ? ' disabled' : '') + '>Next' + ICON.next + '</button>' +
      '</div></div>' +
      '<div class="section-label">' + esc(book ? book.name : '') + ' ' + browseSel.chapter + '</div>' +
      '<div class="card reading">' +
      (rows || '<div class="empty" style="padding:24px">Nothing to show here.</div>') +
      '</div></div>';
  };

  function bindBrowse(root) {
    $$('[data-btr]', root).forEach(function (b) {
      on(b, 'click', function () { browseSel.tr = b.getAttribute('data-btr'); rememberBrowse(); render(); });
    });
    on($('#b-book', root), 'change', function (e) { browseSel.abbrev = e.target.value; browseSel.chapter = 1; rememberBrowse(); render(); });
    on($('#b-chap', root), 'change', function (e) { browseSel.chapter = parseInt(e.target.value, 10); rememberBrowse(); render(); });
    function step(dir) {
      var books = C.allBooks(browseSel.tr);
      var bi = -1;
      for (var i = 0; i < books.length; i++) if (books[i].abbrev === browseSel.abbrev) { bi = i; break; }
      if (bi < 0) return;
      var ci = browseSel.chapter - 1 + dir;
      if (ci < 0) {
        if (bi === 0) return;
        bi--; ci = books[bi].chapters.length - 1;
      } else if (ci >= books[bi].chapters.length) {
        if (bi === books.length - 1) return;
        bi++; ci = 0;
      }
      browseSel.abbrev = books[bi].abbrev;
      browseSel.chapter = ci + 1;
      rememberBrowse();
      render();
    }
    on($('#b-prev', root), 'click', function () { step(-1); });
    on($('#b-next', root), 'click', function () { step(1); });
    $$('[data-badd]', root).forEach(function (b) {
      on(b, 'click', function () {
        var vnum = parseInt(b.getAttribute('data-badd'), 10);
        var id = C.verseId(browseSel.tr, browseSel.abbrev, browseSel.chapter, vnum);
        if (state.verses[id]) {
          toast('Already in your verses');
          return;
        }
        state.verses[id] = C.newVerseRecord(browseSel.tr, browseSel.abbrev, browseSel.chapter, vnum, today());
        save();
        toast('Added ' + C.refLabel(browseSel.tr, browseSel.abbrev, browseSel.chapter, vnum) + ' \u2014 Day 1 ready!');
        render();
      });
    });
  }

  // ==================================================================
  // SCREEN: settings & help
  // ==================================================================
  SCREENS.settings = function () {
    var s = state.settings;
    var notifStatus = notifStatusLine();
    var streak = s.streak || 0;
    setChrome({ title: 'Settings & help', meta: 'Appearance, reminders, data' });
    return '<div class="screen narrow">' +
      '<div class="card">' +
      '<div class="section-label" style="margin-top:2px">Appearance</div>' +
      '<div class="settingrow"><div class="sinfo"><div class="stitle">Theme</div><div class="ssub">System follows your device. AMOLED is true black. You can also cycle it from the sidebar.</div></div>' +
      '<div class="seg" role="group" aria-label="Theme">' +
      '<button data-theme-opt="system" aria-pressed="' + (s.theme === 'system') + '">System</button>' +
      '<button data-theme-opt="light" aria-pressed="' + (s.theme === 'light') + '">Light</button>' +
      '<button data-theme-opt="dark" aria-pressed="' + (s.theme === 'dark') + '">Dark</button>' +
      '<button data-theme-opt="amoled" aria-pressed="' + (s.theme === 'amoled') + '">AMOLED</button>' +
      '</div></div>' +
      '<div class="settingrow"><div class="sinfo"><div class="stitle">Palette</div><div class="ssub">Blood is this app\u2019s language; Lapis is its blue — ultramarine on paper, gold leaf kept.</div></div>' +
      '<div class="seg" role="group" aria-label="Palette">' +
      '<button data-palette-opt="sanguine" aria-pressed="' + (s.palette !== 'lapis') + '">Blood</button>' +
      '<button data-palette-opt="lapis" aria-pressed="' + (s.palette === 'lapis') + '">Lapis</button>' +
      '</div></div>' +
      '<div class="settingrow"><div class="sinfo"><div class="stitle">Verse text size</div><div class="ssub">Applies to scripture everywhere.</div></div>' +
      '<div class="seg" role="group" aria-label="Text size">' +
      '<button data-size-opt="small" aria-pressed="' + (s.textSize === 'small') + '">Small</button>' +
      '<button data-size-opt="normal" aria-pressed="' + (s.textSize === 'normal') + '">Normal</button>' +
      '<button data-size-opt="large" aria-pressed="' + (s.textSize === 'large') + '">Large</button>' +
      '</div></div>' +
      '</div>' +
      '<div class="card">' +
      '<div class="section-label" style="margin-top:2px">Daily reminder</div>' +
      '<div class="settingrow"><div class="sinfo"><div class="stitle">Remind me every day</div><div class="ssub" id="notif-status">' + notifStatus + '</div></div>' +
      '<label class="switch"><input type="checkbox" id="notif-toggle"' + (s.notifEnabled ? ' checked' : '') + ' aria-label="Daily reminder"><span class="track"></span></label></div>' +
      '<div class="settingrow" id="notif-time-row"' + (s.notifEnabled ? '' : ' style="opacity:.45;pointer-events:none"') + '><div class="sinfo"><div class="stitle">Reminder time</div><div class="ssub">If you\u2019ve missed it, the app reminds you next time you open it.</div></div>' +
      '<input class="input" type="time" id="notif-time" style="width:auto" value="' + pad(s.notifHour) + ':' + pad(s.notifMin) + '"></div>' +
      (notifPermissionDefault() ? '<div class="btnrow" style="margin-top:12px"><button class="btn btn-outline btn-block" id="notif-allow">' + ICON.bell + 'Allow notifications</button></div>' : '') +
      '</div>' +
      '<div class="card">' +
      '<div class="section-label" style="margin-top:2px">Practice</div>' +
      '<div class="settingrow"><div class="sinfo"><div class="stitle">Streak</div><div class="ssub">' +
      (streak > 0
        ? 'You\u2019ve practiced ' + streak + ' day' + (streak === 1 ? '' : 's') + ' in a row' + (s.lastPracticeDay ? ' — last: ' + s.lastPracticeDay : '') + '. Any completed round, Day 1 or review keeps it alive.'
        : 'No streak yet — finish any practice today to begin. A streak counts consecutive days with at least one completed practice.') +
      '</div></div></div>' +
      '<div class="settingrow"><div class="sinfo"><div class="stitle">Reset all progress</div><div class="ssub">Every verse returns to Stage 1. Your list stays; stage, review and skip progress is cleared.</div></div>' +
      '<button class="btn btn-danger" id="s-reset">' + ICON.undo + 'Reset</button></div>' +
      '</div>' +
      '<div class="card">' +
      '<div class="section-label" style="margin-top:2px">Backup</div>' +
      '<div class="settingrow"><div class="sinfo"><div class="stitle">Export progress</div><div class="ssub">Copies a portable backup of every verse and all progress to the clipboard — keep it somewhere safe.</div></div>' +
      '<button class="btn btn-outline" id="s-export">Export</button></div>' +
      '<div class="settingrow"><div class="sinfo"><div class="stitle">Import progress</div><div class="ssub">Paste a backup to restore every verse and its progress. This replaces the list on this device.</div></div>' +
      '<button class="btn btn-outline" id="s-import">Import</button></div>' +
      '</div>' +
      '<div class="card">' +
      '<div class="section-label" style="margin-top:2px">Learn</div>' +
      '<div class="btnrow">' +
      '<button class="btn btn-solid" id="s-help">' + ICON.info + 'How it works</button>' +
      '<button class="btn btn-solid" id="s-keys">' + ICON.keyboard + 'Keyboard shortcuts</button>' +
      '</div>' +
      '<p class="about">Verse Memorizer v' + APP_VERSION + ' \u00B7 BSB &amp; WEB (public domain)<br>All progress lives on this device. No account, no network.</p>' +
      '</div></div>';
  };

  function pad(n) { return n < 10 ? '0' + n : '' + n; }

  function notifPermission() {
    try {
      if (typeof Notification === 'undefined' || !Notification.permission) return 'unsupported';
      return Notification.permission;
    } catch (e) { return 'unsupported'; }
  }
  function notifPermissionDefault() { return notifPermission() === 'default'; }

  function notifStatusLine() {
    var s = state.settings;
    if (!s.notifEnabled) return 'Reminders are off. Turn them on for a gentle daily nudge.';
    var perm = notifPermission();
    var time = pad(s.notifHour) + ':' + pad(s.notifMin);
    if (perm === 'granted') return 'On \u2014 a reminder fires daily at ' + time + ' while the app is open, or the next time you open it if you missed it.';
    if (perm === 'denied') return 'On at ' + time + ' \u2014 but your browser has blocked notifications, so reminders may not appear.';
    if (perm === 'unsupported') return 'On at ' + time + ' \u2014 this browser has no notification support; the app will remind you when opened.';
    return 'On at ' + time + ' \u2014 tap \u201CA Allow notifications\u201D below so reminders can appear.';
  }

  function bindSettings(root) {
    $$('[data-theme-opt]', root).forEach(function (b) {
      on(b, 'click', function () { state.settings.theme = b.getAttribute('data-theme-opt'); save(); applyTheme(); render(); });
    });
    $$('[data-palette-opt]', root).forEach(function (b) {
      on(b, 'click', function () {
        state.settings.palette = b.getAttribute('data-palette-opt'); save(); applyTheme(); refreshIcons();
        toast('Palette: ' + (state.settings.palette === 'lapis' ? 'Lapis' : 'Blood'));
        render();
      });
    });
    $$('[data-size-opt]', root).forEach(function (b) {
      on(b, 'click', function () { state.settings.textSize = b.getAttribute('data-size-opt'); save(); applyTheme(); render(); });
    });
    on($('#notif-toggle', root), 'change', function (e) {
      state.settings.notifEnabled = e.target.checked;
      save();
      var st = $('#notif-status', root);
      if (st) st.innerHTML = notifStatusLine();
      var row = $('#notif-time-row', root);
      if (row) row.style.cssText = e.target.checked ? '' : 'opacity:.45;pointer-events:none';
    });
    on($('#notif-time', root), 'change', function (e) {
      var m = /^(\d{1,2}):(\d{1,2})$/.exec(e.target.value || '');
      if (!m) return;
      state.settings.notifHour = Math.min(23, Math.max(0, parseInt(m[1], 10)));
      state.settings.notifMin = Math.min(59, Math.max(0, parseInt(m[2], 10)));
      save();
      e.target.value = pad(state.settings.notifHour) + ':' + pad(state.settings.notifMin);
      var st = $('#notif-status', root);
      if (st) st.innerHTML = notifStatusLine();
    });
    on($('#notif-allow', root), 'click', function () {
      try {
        if (typeof Notification === 'undefined') { toast('This browser has no notification support.'); return; }
        var p = Notification.requestPermission(function (perm) {
          afterPerm(perm);
        });
        if (p && p.then) p.then(function (perm) { afterPerm(perm); });
      } catch (e) { toast('Couldn\u2019t request notification permission.'); }
      function afterPerm(perm) {
        if (perm === 'granted') toast('Reminders allowed \u2014 see you at your reminder time.');
        else if (perm === 'denied') toast('Notifications blocked \u2014 reminders may not appear.');
        var st = $('#notif-status', contentRoot);
        if (st) st.innerHTML = notifStatusLine();
        var ab = $('#notif-allow', contentRoot);
        if (ab && Notification.permission !== 'default') ab.parentNode.removeChild(ab);
      }
    });
    on($('#s-help', root), 'click', function () { navGo('help'); });
    on($('#s-keys', root), 'click', function () { openShortcuts(); });
    on($('#s-reset', root), 'click', function () {
      confirmDialog({
        title: 'Reset all progress?',
        body: 'Every verse returns to Stage 1, Day 1. Your saved verse list stays; all stage, review and skip progress is cleared. This cannot be undone.',
        confirm: 'Reset everything', cancel: 'Keep my progress', danger: true,
      }).then(function (yes) {
        if (!yes) return;
        var t = today();
        verseList().forEach(function (v) {
          v.stage = 1; v.rounds = 0; v.stageStartDate = t; v.stageDoneDate = null;
          v.completed = false; v.completedAt = null; v.lastReviewDate = null; v.skippedDate = null;
          v.pool = []; v.used = []; v.poolStage = null;
        });
        save();
        toast('All progress reset \u2014 every verse is back to Day 1.');
        go('today', {});
      });
    });
    on($('#s-export', root), 'click', function () { copyBackup(); });
    on($('#s-import', root), 'click', function () { openImportDialog(''); });
  }

  // ------------------------------------------------------------------ backup
  // Export/import ride on the clipboard + a paste dialog — no file chooser,
  // no bridge: identical behaviour in the browser PWA and the WebView APK.
  function copyBackup() {
    var text = C.exportState(state);
    function ok() { toast('Backup copied \u2014 keep it safe.'); }
    function fallback() {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.style.cssText = 'position:fixed;top:0;left:0;opacity:0';
      document.body.appendChild(ta);
      ta.focus(); ta.select();
      var copied = false;
      try { copied = document.execCommand('copy'); } catch (e) { /* noop */ }
      document.body.removeChild(ta);
      if (copied) ok(); else openBackupModal(text);
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(ok, fallback);
    } else fallback();
  }

  function openBackupModal(text) {
    staticModal(
      '<div class="modal-backdrop" data-act="close"></div>' +
      '<div class="modal">' +
      '<h3>Your backup</h3>' +
      '<p>This device blocks the clipboard \u2014 select the text and copy it manually.</p>' +
      '<textarea class="input" rows="8" readonly style="width:100%;font:12px/1.5 ui-monospace,Menlo,monospace">' + esc(text) + '</textarea>' +
      '<div class="btnrow"><button class="btn btn-solid" data-act="close">Done</button></div>' +
      '</div>'
    );
    $$('[data-act="close"]', modalRoot).forEach(function (b) {
      on(b, 'click', function () { closeModal(); });
    });
    var ta = $('textarea', modalRoot);
    if (ta) { ta.focus(); ta.select(); }
  }

  function openImportDialog(prefill) {
    openModal(
      '<div class="modal-backdrop" data-act="cancel"></div>' +
      '<div class="modal">' +
      '<h3>Import progress</h3>' +
      '<p>Paste your backup below, then restore. This replaces every verse and all progress on this device.</p>' +
      '<textarea id="imp-text" class="input" rows="7" style="width:100%;font:12px/1.5 ui-monospace,Menlo,monospace;resize:vertical" placeholder="Paste the exported backup text\u2026" aria-label="Backup text"></textarea>' +
      '<div id="imp-err" style="color:var(--bad);min-height:1.2em;margin-top:6px;font-size:13px"></div>' +
      '<div class="btnrow">' +
      '<button class="btn btn-solid" data-act="cancel">Cancel</button>' +
      '<button class="btn btn-danger" data-act="ok">Replace my progress</button>' +
      '</div></div>'
    );
    modalConfirm = null; // the global Esc handler owns this modal (closeModal)
    var ta = $('#imp-text', modalRoot);
    if (ta) { ta.value = prefill || ''; ta.focus(); }
    $$('[data-act]', modalRoot).forEach(function (b) {
      on(b, 'click', function () {
        if (b.getAttribute('data-act') === 'cancel') { closeModal(); return; }
        var pasted = ta ? ta.value : '';
        var res = C.importState(pasted);
        if (!res.ok) {
          var err = $('#imp-err', modalRoot);
          if (err) err.textContent = res.error;
          if (ta) ta.focus();
          return;
        }
        var cur = verseList().length;
        confirmDialog({
          title: 'Restore ' + res.count + ' verse' + (res.count === 1 ? '' : 's') + '?',
          body: 'The backup holds ' + res.count + ' verse' + (res.count === 1 ? '' : 's') +
            ' and replaces the ' + cur + ' verse' + (cur === 1 ? '' : 's') +
            ' on this device, along with all progress and settings. This cannot be undone.',
          confirm: 'Restore', cancel: 'Keep what\u2019s here', danger: true,
        }).then(function (yes) {
          if (!yes) { openImportDialog(pasted); return; } // keep the pasted text
          state = res.state;
          save();
          applyTheme();
          refreshIcons();
          toast('Restored ' + res.count + ' verse' + (res.count === 1 ? '' : 's') + '.');
          go('today', {});
        });
      });
    });
  }

  // ==================================================================
  // SCREEN: help
  // ==================================================================
  SCREENS.help = function () {
    setChrome({ title: 'How it works', meta: 'The gentle daily method' });
    return '<div class="screen narrow">' +
      '<div class="card">' +
      '<p class="lede">Verse Memorizer uses gentle, daily spaced repetition — one small stage per day.</p>' +
      '<div class="help-step"><span class="n">1</span><div><div class="ht">Day 1 — read and confirm</div><div class="hd">The verse is shown in full. Read it carefully and tap \u201CI\u2019ve studied it\u201D. That\u2019s the whole of Day 1.</div></div></div>' +
      '<div class="help-step"><span class="n">2</span><div><div class="ht">Days 2\u201311 — fill in the blanks</div><div class="hd">Each day is one stage: 5 short rounds, each hiding a different slice of the verse. Day 2 hides 10% of the words, day 3 hides 20%, \u2026 day 11 hides everything. Finish a stage early and you\u2019re simply \u201Cdone for today\u201D — the next stage unlocks tomorrow, because sleep is part of memorization.</div></div></div>' +
      '<div class="help-step"><span class="n">3</span><div><div class="ht">Day 12+ — daily review</div><div class="hd">After stage 11 the verse is memorized. Once a day, type the whole verse from memory to keep it sharp. Miss a day? No problem — review is just due again.</div></div></div>' +
      '<div class="help-step"><span class="n">4</span><div><div class="ht">Many verses at once</div><div class="hd">Add as many verses as you like. \u201CToday\u201D always shows everything due, and each verse keeps its own plan.</div></div></div>' +
      '<div class="help-step"><span class="n">5</span><div><div class="ht">Skip a day, guilt-free</div><div class="hd">Life happens. \u201CSkip today\u201D marks a verse (or all of them) as intentionally passed — nothing is lost, and the same stage resumes tomorrow. You can undo a skip any time today.</div></div></div>' +
      '<div class="help-step"><span class="n">6</span><div><div class="ht">Extra practice (optional)</div><div class="hd">Locked verses offer an optional extra round. It never counts toward today\u2019s stage — it\u2019s just a bonus rep.</div></div></div>' +
      '<div class="help-step"><span class="n">7</span><div><div class="ht">Make it yours</div><div class="hd">Four looks, two languages: light, dark, AMOLED or system — in Blood (crimson) or Lapis (ultramarine). Change them under Settings, or press Ctrl+K (\u2318K) and search \u201Ctheme\u201D or \u201Cpalette\u201D.</div></div></div>' +
      '</div>' +
      '<div class="card"><p class="form-note" style="margin:0">Tips: type what you remember — punctuation around a hidden word stays visible, and checking is forgiving about smart quotes and dashes. \u201CShow answers\u201D completes the round if you\u2019d rather move on.</p></div>' +
      '<div class="btnrow"><button class="btn btn-primary" data-go="today">Back to Today</button></div>' +
      '</div>';
  };

  // ==================================================================
  // command palette
  // ==================================================================
  var palOpen = false;
  var palCloseT = null; // pending exit-animation timer
  var palItems = [];
  var palActive = 0;
  var palLastFocus = null;

  function paletteCommands() {
    var t = today();
    var vs = verseList();
    var due = vs.filter(function (v) { return C.dueToday(v, t); });
    var skipped = vs.filter(function (v) { return v.skippedDate === t; });
    var cmds = [];
    if (state.settings.theme !== 'light') cmds.push({ icon: ICON.sun, label: 'Use light theme', kind: 'Theme', run: function () { state.settings.theme = 'light'; save(); applyTheme(); toast('Theme: Light'); if (current().screen === 'settings') render(); } });
    if (state.settings.theme !== 'dark') cmds.push({ icon: ICON.moon, label: 'Use dark theme', kind: 'Theme', run: function () { state.settings.theme = 'dark'; save(); applyTheme(); toast('Theme: Dark'); if (current().screen === 'settings') render(); } });
    if (state.settings.theme !== 'amoled') cmds.push({ icon: ICON.amoled, label: 'Use AMOLED theme', kind: 'Theme', run: function () { state.settings.theme = 'amoled'; save(); applyTheme(); toast('Theme: AMOLED'); if (current().screen === 'settings') render(); } });
    if (state.settings.palette !== 'lapis') cmds.push({ icon: ICON.flame, label: 'Use Lapis (blue) palette', kind: 'Palette', run: function () { state.settings.palette = 'lapis'; save(); applyTheme(); refreshIcons(); toast('Palette: Lapis'); if (current().screen === 'settings') render(); } });
    if (state.settings.palette === 'lapis') cmds.push({ icon: ICON.spark, label: 'Use Blood palette', kind: 'Palette', run: function () { state.settings.palette = 'sanguine'; save(); applyTheme(); refreshIcons(); toast('Palette: Blood'); if (current().screen === 'settings') render(); } });
    if (state.settings.theme !== 'system') cmds.push({ icon: ICON.monitor, label: 'Follow system theme', kind: 'Theme', run: function () { state.settings.theme = 'system'; save(); applyTheme(); toast('Theme: System'); if (current().screen === 'settings') render(); } });
    cmds.push({ icon: ICON.keyboard, label: 'Keyboard shortcuts', kind: 'Help', run: function () { openShortcuts(); } });
    cmds.push({ icon: ICON.info, label: 'How it works', kind: 'Help', run: function () { navGo('help'); } });
    if (due.length) cmds.push({ icon: ICON.skip, label: 'Skip today \u2014 all ' + due.length + ' due verse' + (due.length === 1 ? '' : 's'), kind: 'Action', run: function () { due.forEach(function (v) { v.skippedDate = t; }); save(); toast(due.length + ' verse' + (due.length === 1 ? '' : 's') + ' skipped \u2014 back tomorrow, nothing lost.'); render(); } });
    if (skipped.length) cmds.push({ icon: ICON.undo, label: 'Undo today\u2019s skips (' + skipped.length + ')', kind: 'Action', run: function () { skipped.forEach(function (v) { v.skippedDate = null; }); save(); toast('Skips undone \u2014 everything is due again.'); render(); } });
    return cmds;
  }

  function paletteScreens() {
    return [
      { go: 'today', icon: ICON.calendar, label: 'Today \u2014 practice queue' },
      { go: 'verses', icon: ICON.list, label: 'My verses' },
      { go: 'add', icon: ICON.plusSquare, label: 'Add a verse' },
      { go: 'browse', icon: ICON.book, label: 'Browse the Bible' },
      { go: 'settings', icon: ICON.gear, label: 'Settings & help' },
      { go: 'help', icon: ICON.info, label: 'How it works' },
    ];
  }

  function highlight(label, q) {
    if (!q) return esc(label);
    var i = label.toLowerCase().indexOf(q.toLowerCase());
    if (i < 0) return esc(label);
    return esc(label.slice(0, i)) + '<em>' + esc(label.slice(i, i + q.length)) + '</em>' + esc(label.slice(i + q.length));
  }

  function buildPaletteItems(q) {
    q = (q || '').trim();
    var ql = q.toLowerCase();
    var items = [];
    var seenOpen = {}; // dedupe "Open X" items for the same verse id
    // 1) saved verses matching the query text
    if (q) {
      verseList()
        .filter(function (v) { return C.refLabel(v.translation, v.abbrev, v.chapter, v.verse).toLowerCase().indexOf(ql) >= 0; })
        .slice(0, 5)
        .forEach(function (v) {
          seenOpen[v.id] = true;
          items.push({
            icon: ICON.book, kind: 'Saved verse',
            label: 'Open ' + C.refLabel(v.translation, v.abbrev, v.chapter, v.verse) + ' (' + v.translation.toUpperCase() + ')',
            run: function () { navGo('verses', { vid: v.id }); },
          });
        });
      // 2) parse as a reference → open (if saved) or add
      try {
        var parsed = C.parseReference(q);
        var expanded = C.expandReference(parsed, 'bsb');
        if (expanded.verses.length) {
          var v1 = expanded.verses[0];
          var refB = C.refLabel('bsb', parsed.abbrev, parsed.chapter, v1);
          var savedId = C.verseId('bsb', parsed.abbrev, parsed.chapter, v1);
          if (state.verses[savedId]) {
            if (!seenOpen[savedId]) items.push({ icon: ICON.book, kind: 'Saved verse', label: 'Open ' + refB + ' (BSB)', run: function () { navGo('verses', { vid: savedId }); } });
          } else {
            items.push({ icon: ICON.plusSquare, kind: 'Add', label: 'Add ' + refB + ' (BSB) to memorize', run: function () { navGo('add', { ref: q }); } });
          }
          var savedWeb = C.verseId('web', parsed.abbrev, parsed.chapter, v1);
          if (C.verseExists('web', parsed.abbrev, parsed.chapter, v1)) {
            var refW = C.refLabel('web', parsed.abbrev, parsed.chapter, v1);
            if (state.verses[savedWeb]) {
              if (!seenOpen[savedWeb]) items.push({ icon: ICON.book, kind: 'Saved verse', label: 'Open ' + refW + ' (WEB)', run: function () { navGo('verses', { vid: savedWeb }); } });
            } else {
              items.push({ icon: ICON.plusSquare, kind: 'Add', label: 'Add ' + refW + ' (WEB) to memorize', run: function () { addSel.tr = 'web'; rememberAddTr(); navGo('add', { ref: q }); } });
            }
          }
        }
      } catch (e) { /* not a reference — fine */ }
    }
    // 3) screens
    paletteScreens().forEach(function (s) {
      if (!q || s.label.toLowerCase().indexOf(ql) >= 0) {
        items.push({ icon: s.icon, kind: 'Screen', label: s.label, run: function () { navGo(s.go, {}); } });
      }
    });
    // 4) commands
    if (!q) {
      paletteCommands().slice(0, 4).forEach(function (c) { items.push(c); });
    } else {
      paletteCommands().forEach(function (c) {
        if (c.label.toLowerCase().indexOf(ql) >= 0) items.push(c);
      });
    }
    return items.slice(0, 12);
  }

  function renderPalItems() {
    var q = palInput.value;
    palItems = buildPaletteItems(q);
    if (palActive >= palItems.length) palActive = Math.max(0, palItems.length - 1);
    if (!palItems.length) {
      palResults.innerHTML = '<div class="pal-empty">No matches. Try a reference like \u201CJohn 3:16\u201D, a screen, or a command.</div>';
      return;
    }
    palResults.innerHTML = palItems.map(function (it, i) {
      return '<button class="pal-item' + (i === palActive ? ' active' : '') + '" role="option" aria-selected="' + (i === palActive) + '" data-pal-idx="' + i + '">' +
        '<span class="pal-ico">' + it.icon + '</span>' +
        '<span class="pal-label">' + highlight(it.label, q.trim()) + '</span>' +
        '<span class="pal-kind">' + esc(it.kind) + '</span>' +
        '</button>';
    }).join('');
  }

  function openPalette() {
    if (palOpen) { palInput.focus(); palInput.select(); return; }
    if (palCloseT) { clearTimeout(palCloseT); palCloseT = null; }
    palLastFocus = document.activeElement;
    palOpen = true;
    palRoot.classList.remove('closing');
    palRoot.classList.add('open');
    palInput.value = '';
    palActive = 0;
    renderPalItems();
    palInput.focus();
  }
  function closePalette() {
    if (!palOpen) return;
    palOpen = false;
    // play the exit animation, then tear down
    palRoot.classList.add('closing');
    palCloseT = setTimeout(function () {
      palCloseT = null;
      palRoot.classList.remove('open', 'closing');
    }, 160);
    if (palLastFocus && palLastFocus.focus) { try { palLastFocus.focus({ preventScroll: true }); } catch (e) {} }
    palLastFocus = null;
  }
  function runPalItem(i) {
    var it = palItems[i];
    if (!it) return;
    closePalette();
    it.run();
  }

  on(palInput, 'input', function () { palActive = 0; renderPalItems(); });
  on(palInput, 'keydown', function (e) {
    if (e.key === 'ArrowDown') { e.preventDefault(); palActive = (palActive + 1) % Math.max(1, palItems.length); renderPalItems(); scrollPalActive(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); palActive = (palActive - 1 + palItems.length) % Math.max(1, palItems.length); renderPalItems(); scrollPalActive(); }
    else if (e.key === 'Enter') { e.preventDefault(); runPalItem(palActive); }
    else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closePalette(); }
  });
  on(palResults, 'click', function (e) {
    var b = e.target.closest ? e.target.closest('[data-pal-idx]') : null;
    if (b) runPalItem(parseInt(b.getAttribute('data-pal-idx'), 10));
  });
  on(palResults, 'mousemove', function (e) {
    var b = e.target.closest ? e.target.closest('[data-pal-idx]') : null;
    if (b) {
      var i = parseInt(b.getAttribute('data-pal-idx'), 10);
      if (i !== palActive) { palActive = i; renderPalItems(); }
    }
  });
  on($('[data-pal="close"]'), 'click', function () { closePalette(); });

  function scrollPalActive() {
    var el = $('.pal-item.active', palResults);
    if (el && el.scrollIntoView) { try { el.scrollIntoView({ block: 'nearest' }); } catch (e) {} }
  }

  // ==================================================================
  // keyboard shortcuts
  // ==================================================================
  function openShortcuts() {
    staticModal(
      '<div class="modal-backdrop" data-act="close"></div>' +
      '<div class="modal">' +
      '<button class="modal-x" data-act="close" aria-label="Close">' + ICON.x + '</button>' +
      '<h3>Keyboard shortcuts</h3>' +
      '<table class="sc-table"><tbody>' +
      '<tr><td>Today\u2019s practice</td><td><kbd>T</kbd></td></tr>' +
      '<tr><td>My verses</td><td><kbd>V</kbd></td></tr>' +
      '<tr><td>Add a verse</td><td><kbd>A</kbd></td></tr>' +
      '<tr><td>Browse the Bible</td><td><kbd>B</kbd></td></tr>' +
      '<tr><td>Settings &amp; help</td><td><kbd>S</kbd></td></tr>' +
      '<tr><td>How it works</td><td><kbd>H</kbd></td></tr>' +
      '<tr><td>Command palette</td><td><kbd>Ctrl</kbd><kbd>K</kbd></td></tr>' +
      '<tr><td>Focus search / palette</td><td><kbd>/</kbd></td></tr>' +
      '<tr><td>This dialog</td><td><kbd>?</kbd></td></tr>' +
      '<tr><td>Back / leave</td><td><kbd>Esc</kbd></td></tr>' +
      '<tr><td>Next blank (practice)</td><td><kbd>Enter</kbd></td></tr>' +
      '</tbody></table>' +
      '<p style="margin:14px 0 0">Single-letter shortcuts pause while you are typing in a field.</p>' +
      '<div class="btnrow" style="margin-top:14px"><button class="btn btn-primary btn-block" data-act="close">Got it</button></div>' +
      '</div>'
    );
    $$('[data-act="close"]', modalRoot).forEach(function (b) {
      on(b, 'click', function () { closeModal(); });
    });
  }

  function focusPrimarySearch() {
    var cur = current();
    if (cur.screen === 'add') { var r = $('#ref-search'); if (r) { r.focus(); r.select(); return; } }
    if (cur.screen === 'verses') { var f = $('#verse-filter'); if (f) { f.focus(); f.select(); return; } }
    openPalette();
  }

  document.addEventListener('keydown', function (e) {
    if (e.defaultPrevented) return;
    var mod = e.ctrlKey || e.metaKey;

    // modal (confirm or static) owns the keyboard while open
    if (modalOpen) {
      if (e.key === 'Escape') {
        e.preventDefault();
        if (modalConfirm) { var r = modalConfirm; closeModal(); r(false); }
        else closeModal();
      }
      return;
    }
    if (palOpen) {
      // palette input handles its own keys; this catches Esc when focus slipped
      if (e.key === 'Escape') { e.preventDefault(); closePalette(); }
      return;
    }
    if (mod && (e.key === 'k' || e.key === 'K')) { e.preventDefault(); openPalette(); return; }

    var tgt = e.target;
    var tag = tgt && tgt.tagName ? tgt.tagName.toLowerCase() : '';
    var typing = tag === 'input' || tag === 'textarea' || tag === 'select' || (tgt && tgt.isContentEditable);

    if (e.key === 'Escape') {
      if (sideOpen()) { closeSide(); return; }
      if (isPracticeScreen() && practice) { e.preventDefault(); exitPracticeGuarded(function () { back(); }); return; }
      if (navIndex > 0) back();
      return;
    }
    if (typing || mod || e.altKey) return;
    if (e.key === '/') { e.preventDefault(); focusPrimarySearch(); return; }
    if (e.key === '?') { e.preventDefault(); openShortcuts(); return; }
    var k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    if (k === 't') navGo('today');
    else if (k === 'v') navGo('verses');
    else if (k === 'a') navGo('add');
    else if (k === 'b') navGo('browse');
    else if (k === 's') navGo('settings');
    else if (k === 'h') navGo('help');
  });

  // ==================================================================
  // reminders (best-effort browser notifications)
  // ==================================================================
  function fireReminder() {
    try {
      if (typeof Notification === 'undefined') return;
      if (Notification.permission !== 'granted') return;
      var t = today();
      var due = verseList().filter(function (v) { return C.dueToday(v, t); });
      var body;
      if (!due.length) {
        var any = verseList().length;
        body = any ? 'Everything is practiced for today. See you tomorrow!' : 'Add your first verse and start memorizing today.';
      } else {
        body = due.length + ' verse' + (due.length === 1 ? '' : 's') + ' waiting for you \u2014 a little every day adds up.';
      }
      var n = new Notification('Verse Memorizer', { body: body, icon: iconDataUrl(192), tag: 'vm-reminder' });
      try {
        n.onclick = function () { try { window.focus(); } catch (e) {} try { n.close(); } catch (e2) {} };
      } catch (e) {}
      state.settings.lastNotifiedDate = t;
      save();
    } catch (e) { /* notifications blocked */ }
  }

  function checkReminder() {
    var s = state.settings;
    if (!s.notifEnabled) return;
    if (notifPermission() !== 'granted') return;
    var now = new Date();
    var t = today();
    if (s.lastNotifiedDate === t) return;
    var minutesNow = now.getHours() * 60 + now.getMinutes();
    var minutesDue = s.notifHour * 60 + s.notifMin;
    if (minutesNow >= minutesDue) fireReminder();
  }

  // ==================================================================
  // PWA: icons, manifest, service worker
  // ==================================================================
  var iconCache = {};
  function drawIcon(size, maskable) {
    var cv = document.createElement('canvas');
    cv.width = size; cv.height = size;
    var g = cv.getContext('2d');
    if (!g) return null;
    var r = maskable ? 0 : size * 0.22;
    // background — Sanguine oxblood, or Lapis ultramarine when that palette is chosen
    var pal = state && state.settings && state.settings.palette === 'lapis';
    var grad = g.createLinearGradient(0, 0, size, size);
    grad.addColorStop(0, pal ? '#0e2a5e' : '#3d0a12');
    grad.addColorStop(0.55, pal ? '#1e4fae' : '#7c1524');
    grad.addColorStop(1, pal ? '#2f6ad0' : '#a52a38');
    g.fillStyle = grad;
    if (maskable) { g.fillRect(0, 0, size, size); }
    else {
      g.beginPath();
      if (g.roundRect) g.roundRect(0, 0, size, size, r);
      else {
        g.moveTo(r, 0); g.arcTo(size, 0, size, size, r);
        g.arcTo(size, size, 0, size, r);
        g.arcTo(0, size, 0, size, r);
        g.arcTo(0, 0, r, 0, r);
      }
      g.closePath(); g.fill();
    }
    // open-book emblem — parchment pages, gold rubric spine
    var s = size / 100;
    var cx = 50 * s, top = (maskable ? 34 : 30) * s, bot = (maskable ? 70 : 74) * s;
    g.strokeStyle = '#f6ead9';
    g.lineWidth = 5.5 * s;
    g.lineJoin = 'round'; g.lineCap = 'round';
    g.beginPath();
    g.moveTo(cx, top + 8 * s);
    g.quadraticCurveTo(cx - 16 * s, top - 2 * s, cx - 30 * s, top + 4 * s);
    g.lineTo(cx - 30 * s, bot - 6 * s);
    g.quadraticCurveTo(cx - 16 * s, bot - 12 * s, cx, bot - 2 * s);
    g.quadraticCurveTo(cx + 16 * s, bot - 12 * s, cx + 30 * s, bot - 6 * s);
    g.lineTo(cx + 30 * s, top + 4 * s);
    g.quadraticCurveTo(cx + 16 * s, top - 2 * s, cx, top + 8 * s);
    g.stroke();
    g.strokeStyle = '#e8c87a';
    g.beginPath();
    g.moveTo(cx, top + 8 * s);
    g.lineTo(cx, bot - 2 * s);
    g.stroke();
    return cv.toDataURL('image/png');
  }
  function iconDataUrl(size) {
    var key = 'i' + size;
    if (!iconCache[key]) {
      try { iconCache[key] = drawIcon(size, false) || ''; } catch (e) { iconCache[key] = ''; }
    }
    return iconCache[key];
  }
  function maskableDataUrl(size) {
    var key = 'm' + size;
    if (!iconCache[key]) {
      try { iconCache[key] = drawIcon(size, true) || ''; } catch (e) { iconCache[key] = ''; }
    }
    return iconCache[key];
  }
  // Palette changed: repaint icons + manifest so they follow the language.
  // The service worker is language-independent — a palette switch must never
  // re-register it (that used to cost an sw.js HEAD + register on every flip).
  function refreshIcons() { iconCache = {}; paintIcons(); paintManifest(); }

  function setupPWA() { paintIcons(); paintManifest(); registerSW(); }

  function paintIcons() {
    try {
      var fav = document.querySelector('link[rel="icon"]');
      var url = iconDataUrl(192);
      if (fav && url) fav.href = url;
      var apple = document.querySelector('link[rel="apple-touch-icon"]');
      if (!apple) {
        apple = document.createElement('link');
        apple.rel = 'apple-touch-icon';
        document.head.appendChild(apple);
      }
      apple.href = url;
    } catch (e) { /* canvas unavailable */ }
  }

  function paintManifest() {
    var pal = state && state.settings && state.settings.palette === 'lapis';
    try {
      var manifest = {
        name: 'Verse Memorizer',
        short_name: 'Verses',
        description: 'Memorize Bible verses with gentle daily spaced repetition. BSB & WEB, offline, no account.',
        display: 'standalone',
        orientation: 'any',
        start_url: '.',
        scope: '.',
        background_color: pal ? '#10141b' : '#171013',
        theme_color: pal ? '#10141b' : '#171013',
        icons: [
          { src: iconDataUrl(192), sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: iconDataUrl(512), sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: maskableDataUrl(192), sizes: '192x192', type: 'image/png', purpose: 'maskable' },
          { src: maskableDataUrl(512), sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      };
      var blob = new Blob([JSON.stringify(manifest)], { type: 'application/manifest+json' });
      var old = document.querySelector('link[rel="manifest"]');
      if (old) {
        try { URL.revokeObjectURL(old.href); } catch (e2) { /* best effort */ }
        if (old.parentNode) old.parentNode.removeChild(old);
      }
      var link = document.createElement('link');
      link.rel = 'manifest';
      link.href = URL.createObjectURL(blob);
      document.head.appendChild(link);
    } catch (e) { /* manifest best-effort */ }
  }

  // Service worker: only on http(s). Prefer a real same-origin sw.js when
  // deployed alongside this file; otherwise register a blob-URL copy of the
  // same worker code (best effort — some browsers reject blob workers).
  function registerSW() {
    try {
      var proto = location.protocol;
      if ((proto === 'http:' || proto === 'https:') && 'serviceWorker' in navigator) {
        var swCode = SW_CODE;
        fetch('sw.js', { method: 'HEAD' }).then(function (r) {
          var ct = (r.headers && r.headers.get('content-type')) || '';
          if (r.ok && /javascript|ecmascript/i.test(ct)) return navigator.serviceWorker.register('sw.js');
          throw new Error('no sw.js');
        }).catch(function () {
          return navigator.serviceWorker.register(URL.createObjectURL(new Blob([swCode], { type: 'text/javascript' })));
        }).catch(function () { /* blob SW unsupported here — offline still works inline */ });
      }
    } catch (e) { /* no SW */ }
  }

  // ==================================================================
  // boot
  // ==================================================================
  function boot() {
    applyTheme();
    updateStreakChip();
    checkReminder();
    setInterval(checkReminder, 30000);
    try {
      document.addEventListener('visibilitychange', function () { if (!document.hidden) checkReminder(); });
      window.addEventListener('focus', checkReminder);
    } catch (e) {}

    // PWA glue (icons, manifest, service worker) — deferred so first paint
    // isn't blocked by canvas encoding of the ~8 MB page.
    var idle = window.requestIdleCallback || function (fn) { return setTimeout(fn, 350); };
    try { idle(function () { setupPWA(); }); } catch (e) { setupPWA(); }

    if (state.settings.firstRun) {
      nav = [{ screen: 'welcome', params: {} }];
      navIndex = 0;
      try { history.replaceState({ vm: 0 }, ''); } catch (e) {}
      render();
    } else {
      nav = [{ screen: 'today', params: {} }];
      navIndex = 0;
      try { history.replaceState({ vm: 0 }, ''); } catch (e) {}
      render();
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
