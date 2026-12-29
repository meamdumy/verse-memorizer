/**
 * Verse Memorizer — application UI layer.
 * Screens, navigation stack, practice sessions, settings, reminders, PWA glue.
 * All behavior comes from the spec; pure logic lives in VMCore (core.js).
 */
(function () {
  'use strict';
  var C = window.VMCore;
  // Service worker source, injected at build time (see tools/build.js).
  var SW_CODE = /*__SW_CODE__*/"";

  // ------------------------------------------------------------------ state
  var storage = (function () {
    try { return window.localStorage; } catch (e) { return null; }
  })();
  var state = C.loadState(storage);
  var saveTimer = null;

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

  // ------------------------------------------------------------------- dom
  var appRoot = document.getElementById('app');
  var toastRoot = document.getElementById('toast-root');
  var modalRoot = document.getElementById('modal-root');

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
    home: svg('<path d="M3.5 10.6 12 3.6l8.5 7"/><path d="M5.5 9.4V19.2c0 .83.67 1.5 1.5 1.5h10c.83 0 1.5-.67 1.5-1.5V9.4"/><path d="M9.7 20.7v-5.6h4.6v5.6"/>'),
    plus: svg('<path d="M12 5v14M5 12h14"/>'),
    search: svg('<circle cx="11" cy="11" r="7"/><path d="m20 20-3.8-3.8"/>'),
    gear: svg('<circle cx="12" cy="12" r="3.2"/><path d="M19.4 15a1.7 1.7 0 0 0 .34 1.87l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.7 1.7 0 0 0-1.87-.34 1.7 1.7 0 0 0-1 1.55V21a2 2 0 1 1-4 0v-.09a1.7 1.7 0 0 0-1-1.55 1.7 1.7 0 0 0-1.87.34l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.7 1.7 0 0 0 .34-1.87 1.7 1.7 0 0 0-1.55-1H3a2 2 0 1 1 0-4h.09a1.7 1.7 0 0 0 1.55-1 1.7 1.7 0 0 0-.34-1.87l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.7 1.7 0 0 0 1.87.34h.08a1.7 1.7 0 0 0 1-1.55V3a2 2 0 1 1 4 0v.09a1.7 1.7 0 0 0 1 1.55h.08a1.7 1.7 0 0 0 1.87-.34l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.7 1.7 0 0 0-.34 1.87v.08a1.7 1.7 0 0 0 1.55 1H21a2 2 0 1 1 0 4h-.09a1.7 1.7 0 0 0-1.55 1z"/>'),
    moon: svg('<path d="M21 12.8A8.8 8.8 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/>'),
    sun: svg('<circle cx="12" cy="12" r="4.2"/><path d="M12 2.5v2.2M12 19.3v2.2M4.2 4.2l1.6 1.6M18.2 18.2l1.6 1.6M2.5 12h2.2M19.3 12h2.2M4.2 19.8l1.6-1.6M18.2 5.8l1.6-1.6"/>'),
    check: svg('<path d="m4.5 12.5 5 5 10-11"/>'),
    back: svg('<path d="M15 5.5 8 12l7 6.5"/>'),
    next: svg('<path d="m9 5.5 7 6.5-7 6.5"/>'),
    calendar: svg('<rect x="3.5" y="5" width="17" height="16" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/>'),
    list: svg('<path d="M8.5 6.5h12M8.5 12h12M8.5 17.5h12M3.5 6.5h.01M3.5 12h.01M3.5 17.5h.01"/>'),
    heart: svg('<path d="M12 20.5S4 15.5 4 9.8A4.8 4.8 0 0 1 8.8 5c1.8 0 3.2 1 3.2 1S13.4 5 15.2 5A4.8 4.8 0 0 1 20 9.8c0 5.7-8 10.7-8 10.7z"/>'),
    spark: svg('<path d="M12 3.5 13.9 9l5.6 1.9-5.6 1.9L12 18.4l-1.9-5.6L4.5 10.9 10.1 9z"/><path d="M18.5 3.5v3M20 5h-3"/>'),
    trash: svg('<path d="M4.5 6.5h15M9.5 6.5V4.8c0-.7.6-1.3 1.3-1.3h2.4c.7 0 1.3.6 1.3 1.3v1.7M6.5 6.5l1 13.2c.05.7.63 1.3 1.34 1.3h6.32c.71 0 1.3-.6 1.34-1.3l1-13.2M10 10.5v7M14 10.5v7"/>'),
    skip: svg('<path d="M5.5 5.5 12 12l-6.5 6.5zM12.5 5.5 19 12l-6.5 6.5z"/>'),
    undo: svg('<path d="M4 9.5h11a5.5 5.5 0 0 1 0 11h-6"/><path d="m8 5.5-4 4 4 4"/>'),
    info: svg('<circle cx="12" cy="12" r="8.8"/><path d="M12 11v5.5M12 7.8h.01"/>'),
    bell: svg('<path d="M18 8.6a6 6 0 1 0-12 0c0 6-2.5 7.4-2.5 7.4h17S18 14.6 18 8.6"/><path d="M13.7 19.5a2 2 0 0 1-3.4 0"/>'),
    x: svg('<path d="m6 6 12 12M18 6 6 18"/>'),
    flame: svg('<path d="M12 21c3.9 0 6.5-2.6 6.5-6 0-4.5-4.5-6-4-11-3 1.5-4.5 4-4.5 6.5 0 1.4.5 2.5.5 2.5S9 12 8 10.5C6.7 12 5.5 13.6 5.5 15c0 3.4 2.6 6 6.5 6z"/>'),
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
  var modalOpen = null;
  var modalCloseT = null; // pending exit-animation timer
  function closeModal() {
    if (modalCloseT) { clearTimeout(modalCloseT); modalCloseT = null; }
    modalOpen = null;
    if (!modalRoot.classList.contains('open')) {
      modalRoot.classList.remove('closing');
      modalRoot.innerHTML = '';
      return;
    }
    // play the exit animation (a bottom sheet on phones), then tear down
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
    }, 210);
  }
  function confirmDialog(opts) {
    return new Promise(function (resolve) {
      modalRoot.innerHTML =
        '<div class="modal-backdrop" data-act="cancel"></div>' +
        '<div class="modal">' +
        '<h3>' + esc(opts.title) + '</h3>' +
        '<p>' + esc(opts.body) + '</p>' +
        '<div class="btnrow">' +
        '<button class="btn btn-solid" data-act="cancel">' + esc(opts.cancel || 'Cancel') + '</button>' +
        '<button class="btn ' + (opts.danger ? 'btn-danger' : 'btn-primary') + '" data-act="ok">' + esc(opts.confirm || 'Confirm') + '</button>' +
        '</div></div>';
      modalRoot.classList.remove('closing');
      modalRoot.classList.add('open');
      modalOpen = true;
      var okBtn = $('[data-act="ok"]', modalRoot);
      if (okBtn) okBtn.focus();
      function done(val) { closeModal(); resolve(val); }
      $$('[data-act]', modalRoot).forEach(function (b) {
        on(b, 'click', function () { done(b.getAttribute('data-act') === 'ok'); });
      });
      on(document, 'keydown', function (e) {
        if (!modalOpen) return;
        if (e.key === 'Escape') { done(false); }
      });
    });
  }

  // -------------------------------------------------------------- navigation
  var nav = [{ screen: 'boot', params: {} }];
  var navIndex = 0;

  function current() { return nav[navIndex]; }

  function go(screen, params) {
    nav = nav.slice(0, navIndex + 1);
    nav.push({ screen: screen, params: params || {} });
    navIndex++;
    try { history.pushState({ vm: navIndex }, ''); } catch (e) { /* file:// etc. */ }
    // Forward push slides in from the right (the outgoing screen leaves left),
    // so every back path's slide-in-from-the-left mirrors a real entry.
    renderSlide(1);
  }
  function goReplace(screen, params) {
    nav[navIndex] = { screen: screen, params: params || {} };
    render();
  }
  function back() {
    if (navIndex <= 0) return;
    try { history.back(); } catch (e) { navIndex--; render(); }
  }

  window.addEventListener('popstate', function () {
    if (navIndex <= 0) {
      // Root of the app: standard Android — back leaves. The APK shell is
      // asked to finish; plain browsers keep the old swallow-and-stay.
      if (window.Android && window.Android.exitApp) {
        try { window.Android.exitApp(); } catch (e) {}
        return;
      }
      try { history.pushState({ vm: 0 }, ''); } catch (e) {}
      return;
    }
    var cur = current();
    if (cur.screen === 'settings') {
      // Settings is the exception: back returns to the page it was opened from.
      navIndex--;
      if (current().screen !== 'practice') practice = null;
      renderSlide(-1); // mirrors the forward slide-in: the page lands from the left
      return;
    }
    if (cur.screen === 'practice' && practiceUnsaved()) {
      // Re-push so the pop is "eaten", then ask exactly once.
      try { history.pushState({ vm: navIndex }, ''); } catch (e) {}
      exitPracticeGuarded(function () {
        practice = null;
        goHomeFromBack();
      });
      return;
    }
    if (cur.screen === 'practice') practice = null; // leaving practice for good
    // Everywhere else the back gesture lands on Home (tab root).
    goHomeFromBack();
  });

  // Back gesture → Home: reset the stack like switchTab, but do NOT push
  // history (the pop already consumed an entry). Home is leftmost, so it
  // always slides in from the left.
  function goHomeFromBack() {
    nav = [{ screen: 'home', params: {} }];
    navIndex = 0;
    if (reducedMotion()) { render(); return; }
    renderSlide(-1);
  }

  // -------------------------------------------------------- bottom tab bar
  // Mobile-first chrome: four thumb-reach tabs, Home leftmost. Tapping a tab
  // (or swiping between them) resets the navigation stack to that screen and
  // plays a direction-aware slide (hardware back still walks the stack).
  var bottomBar = null;
  var TABS = [
    { screen: 'home', icon: 'home', label: 'Home' },
    { screen: 'today', icon: 'flame', label: 'Today' },
    { screen: 'verses', icon: 'list', label: 'Verses' },
    { screen: 'add', icon: 'plus', label: 'Add' },
  ];
  var TAB_MAP = {
    home: 'home', today: 'today', locked: 'today',
    verses: 'verses', detail: 'verses',
    add: 'add', browse: 'add', // browse was merged into add (v2.1)
  };
  function tabIndexOf(screen) {
    for (var i = 0; i < TABS.length; i++) if (TABS[i].screen === screen) return i;
    return -1;
  }
  function reducedMotion() {
    try { return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); }
    catch (e) { return false; }
  }
  function ensureBottomBar() {
    if (bottomBar) return bottomBar;
    bottomBar = document.createElement('nav');
    bottomBar.id = 'bottombar';
    bottomBar.setAttribute('aria-label', 'Primary');
    bottomBar.innerHTML = TABS.map(function (t) {
      return '<button class="bbtn" data-tab="' + t.screen + '">' + ICON[t.icon] + '<span>' + t.label + '</span></button>';
    }).join('') + '<span class="tabglide" aria-hidden="true"></span>';
    document.body.appendChild(bottomBar);
    bottomBar.addEventListener('click', function (e) {
      var b = e.target.closest ? e.target.closest('[data-tab]') : null;
      if (!b) return;
      switchTab(b.getAttribute('data-tab'));
    });
    return bottomBar;
  }
  // Switch to a tab: reset the stack, then slide the new screen in from the
  // side the tab lives on (right tabs slide in from the right, and vice versa).
  function switchTab(s) {
    var cur = current();
    if (!s || cur.screen === s) return;
    var from = tabIndexOf(TAB_MAP[cur.screen] || '');
    var to = tabIndexOf(s);
    if (to < 0) return;
    nav = [{ screen: s, params: {} }];
    navIndex = 0;
    try { history.pushState({ vm: 0 }, ''); } catch (err) { /* file:// */ }
    renderSlide(from >= 0 && to < from ? -1 : 1);
  }
  // Render with a cross-slide: the outgoing screen slides out while the
  // incoming one slides in from the opposite side. Reduced motion → instant.
  function renderSlide(dir) {
    if (reducedMotion()) { render(); return; }
    var oldEl = $('.screen', appRoot);
    render();
    var newEl = $('.screen', appRoot);
    if (!oldEl || !newEl || oldEl === newEl) return;
    oldEl.classList.remove('slide-next', 'slide-prev');
    oldEl.classList.add('leaving');
    oldEl.style.setProperty('--slide-x', dir > 0 ? '-100%' : '100%');
    appRoot.appendChild(oldEl); // overlay: it was detached by the innerHTML swap
    newEl.classList.add(dir > 0 ? 'slide-next' : 'slide-prev');
    var done = false;
    function cleanup() {
      if (done) return; done = true;
      if (oldEl.parentNode) oldEl.parentNode.removeChild(oldEl);
    }
    oldEl.addEventListener('animationend', cleanup);
    setTimeout(cleanup, 480); // fallback if animationend never fires
  }
  function updateBottomBar(cur) {
    var bar = ensureBottomBar();
    var hide = cur.screen === 'practice' || cur.screen === 'welcome' || cur.screen === 'boot';
    bar.style.display = hide ? 'none' : '';
    var active = TAB_MAP[cur.screen] || '';
    $$('.bbtn', bar).forEach(function (b) {
      var on2 = b.getAttribute('data-tab') === active;
      b.classList.toggle('on', on2);
      if (on2) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
    });
    // HIGHLIGHT TRANSITION: the pill and every tab's highlight intensity are
    // raw during a pager drag (the highlight is the state, it never chases the
    // finger), but when a commit changes the active tab — tap, pager release,
    // back routing — both glide with the screen's own easing for one beat
    // (.28s, in step with the .3s screen slide) and then go raw again.
    if (hide || !active) return;
    var moved = lastGlideScreen !== null && lastGlideScreen !== active;
    if (moved && !reducedMotion()) {
      bottomBar.classList.add('gliding');
      if (glideTransT) clearTimeout(glideTransT);
      glideTransT = setTimeout(function () {
        glideTransT = null;
        if (bottomBar) bottomBar.classList.remove('gliding');
      }, 340);
    }
    placeGlide(active);
    syncHL();
  }

  // ------------------------------------------ reactive tab-highlight pill
  var lastGlideScreen = null;
  var glideTransT = null;
  function glideEl() { return bottomBar ? $('.tabglide', bottomBar) : null; }
  function glideRect(screen) {
    if (!bottomBar || !screen) return null;
    var btn = bottomBar.querySelector('[data-tab="' + screen + '"]');
    if (!btn) return null;
    return { left: btn.offsetLeft, width: btn.offsetWidth };
  }
  // Raw placement by default — the pill IS the state. With #bottombar.gliding
  // (added for one beat around a committed tab change) the CSS transition
  // turns the same write into an eased glide in step with the screen slide.
  function placeGlide(screen) {
    var gl = glideEl();
    var r = glideRect(screen);
    if (!gl || !r) return;
    gl.style.width = r.width + 'px';
    gl.style.transform = 'translateX(' + r.left + 'px)';
    lastGlideScreen = screen;
  }
  window.addEventListener('resize', function () {
    if (lastGlideScreen && bottomBar && bottomBar.style.display !== 'none') placeGlide(lastGlideScreen);
  });

  // IME lift: the shell pushes the keyboard height as --ime while it is shown
  // (the window itself never resizes — resizing reallocates the render
  // surface, which a software-rendered guest hates). Centre the focused field
  // in the visible area above the keys so typing stays visible on every
  // screen; the bottom bar and page padding already ride on --ime.
  function imeLift() {
    var el = document.activeElement;
    if (!el || !/INPUT|TEXTAREA|SELECT/.test(el.tagName || '')) return;
    var ime = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--ime'));
    if (!(ime > 0)) return;
    try { el.scrollIntoView({ block: 'center', behavior: reducedMotion() ? 'auto' : 'smooth' }); }
    catch (e) { try { el.scrollIntoView(false); } catch (e2) { /* older webview */ } }
  }
  document.addEventListener('focusin', function () { setTimeout(imeLift, 260); });

  // ------------------------------------- reactive per-tab highlight (--hl)
  // The highlight intensity is a per-button custom property the CSS mixes
  // into the label/icon color. Raw by default (it IS the state); with
  // #bottombar.gliding the registered property transitions, so a committed
  // tab change crossfades every tab's color as one piece with the pill glide.
  function setHL(screen, v) {
    if (!bottomBar || !screen) return;
    var b = bottomBar.querySelector('[data-tab="' + screen + '"]');
    if (b) b.style.setProperty('--hl', (Math.max(0, Math.min(1, v)) * 100).toFixed(1) + '%');
  }
  function syncHL() {
    if (!bottomBar) return;
    $$('.bbtn', bottomBar).forEach(function (b) {
      setHL(b.getAttribute('data-tab'), b.classList.contains('on') ? 1 : 0);
    });
  }

  // ------------------------------------------------------------- swipe nav
  // DYNAMIC pager swipe: once the gesture locks horizontally, both screens
  // follow the finger in real time (a true pager, not a post-release
  // toggle). On release the pager completes to the neighbour tab (past
  // threshold or on a fling) or springs back. The tab highlight does NOT
  // chase the finger — it reacts to state: it stays on the source tab
  // during the drag and snaps to the destination the moment the commit is
  // decided, while the screens keep their motion. Gated to root tab
  // screens; practice/welcome excluded; reduced-motion → instant cuts.
  function swipeEligible() {
    var cur = current();
    if (cur.screen === 'practice' || cur.screen === 'welcome' || cur.screen === 'boot') return false;
    return tabIndexOf(TAB_MAP[cur.screen] || '') >= 0;
  }
  function bindTabSwipe() {
    var g = null; // in-flight gesture

    document.addEventListener('touchstart', function (e) {
      g = null;
      if (modalOpen) return;
      if (!swipeEligible()) return;
      var t = e.touches && e.touches[0];
      if (!t) return;
      var tag = ((e.target && e.target.tagName) || '').toLowerCase();
      var idx = tabIndexOf(TAB_MAP[current().screen] || '');
      if (idx < 0) return;
      g = {
        x0: t.clientX, y0: t.clientY,
        form: tag === 'input' || tag === 'select' || tag === 'textarea',
        idx: idx, locked: false, dir: 0, nb: null,
        curEl: null, prevEl: null, W: 0,
        fromScreen: null,
        samples: []
      };
    }, { passive: true });

    document.addEventListener('touchmove', function (e) {
      if (!g) return;
      var t = e.touches && e.touches[0];
      if (!t) return;
      var dx = t.clientX - g.x0, dy = t.clientY - g.y0;
      if (!g.locked) {
        if (Math.abs(dx) < 12 || Math.abs(dx) < Math.abs(dy) * 1.2) return;
        // Horizontal intent established — lock the pager to this gesture.
        g.locked = true;
        g.dir = dx < 0 ? 1 : -1;
        var ni = g.idx + g.dir;
        g.nb = (ni >= 0 && ni < TABS.length) ? TABS[ni] : null;
        g.W = appRoot.offsetWidth || window.innerWidth;
        g.curEl = $('.screen', appRoot);
        if (!g.curEl) { g = null; return; }
        g.curEl.style.animation = 'none'; // no screenIn replay later
        if (g.nb) {
          // Build the neighbour screen as an overlay that follows the finger.
          var host = document.createElement('div');
          host.innerHTML = screenHTML(g.nb.screen, {});
          g.prevEl = host.firstElementChild;
          if (!g.prevEl) { g = null; return; }
          g.prevEl.classList.add('pager-new');
          g.prevEl.style.animation = 'none';
          appRoot.appendChild(g.prevEl);
          bindScreenContent(g.prevEl, { screen: g.nb.screen, params: {} });
          appRoot.classList.add('pager-drag');
          g.fromScreen = TAB_MAP[current().screen] || '';
        }
        e.preventDefault();
      }
      if (!g || !g.locked) return;
      e.preventDefault();
      var dxR = g.nb ? dx : dx * 0.35;      // edge rubber-band when no neighbour
      var lim = g.W * 1.25;
      if (dxR > lim) dxR = lim; else if (dxR < -lim) dxR = -lim;
      g.curEl.style.transform = 'translateX(' + dxR + 'px)';
      if (g.prevEl) g.prevEl.style.transform = 'translateX(' + (dxR + g.dir * g.W) + 'px)';
      // the highlight deliberately does NOT track the finger here — it
      // stays reactive on the source tab until the commit is decided
      var now = Date.now();
      g.samples.push({ t: now, x: t.clientX });
      while (g.samples.length > 2 && now - g.samples[0].t > 120) g.samples.shift();
    }, { passive: false });

    function endGesture(e, cancelled) {
      if (!g || !g.locked) { g = null; return; }
      var gg = g; g = null;
      var t = (e && e.changedTouches && e.changedTouches[0]) || null;
      var dx = t ? t.clientX - gg.x0 : 0;
      var vx = 0;
      if (gg.samples.length >= 2) {
        var a = gg.samples[0], b = gg.samples[gg.samples.length - 1];
        if (b.t > a.t) vx = (b.x - a.x) / (b.t - a.t);
      }
      var dxR = gg.nb ? dx : dx * 0.35;
      var commitDist = gg.form ? 88 : 56;
      var fling = Math.abs(vx) > 0.45 && Math.abs(dx) > 12 && (vx < 0) === (dx < 0);
      finishPager(gg, !cancelled && gg.nb && (Math.abs(dxR) >= commitDist || fling));
    }
    document.addEventListener('touchend', endGesture, { passive: true });
    document.addEventListener('touchcancel', function (e) { endGesture(e, true); }, { passive: true });
  }

  // Settle a locked pager: animate to the committed neighbour (or spring
  // back), then make the DOM match the nav state. On commit the outgoing
  // screen is removed and the preview becomes the live one; on cancel the
  // live screen STAYS and only the preview overlay is removed.
  function finishPager(p, commit) {
    // REACTIVE highlight: the moment the outcome is decided — before the
    // screens finish settling — the highlight snaps to its new state.
    if (commit && p.nb) {
      placeGlide(p.nb.screen);
      setHL(p.fromScreen, 0); setHL(p.nb.screen, 1);
    }
    function settle() {
      appRoot.classList.remove('pager-drag');
      if (commit && p.nb) {
        if (p.curEl) {
          p.curEl.style.transform = ''; p.curEl.style.transition = '';
          if (p.curEl.parentNode) p.curEl.parentNode.removeChild(p.curEl);
        }
        // The neighbour preview becomes the live screen.
        nav = [{ screen: p.nb.screen, params: {} }];
        navIndex = 0;
        try { history.pushState({ vm: 0 }, ''); } catch (err) { /* file:// */ }
        if (p.prevEl) {
          p.prevEl.style.transform = ''; p.prevEl.style.transition = '';
          p.prevEl.classList.remove('pager-new');
        }
        updateBottomBar(current()); // re-snaps the reactive highlight (no-op visually)
        var heading = $('#screen-heading', appRoot);
        if (heading) { try { heading.focus({ preventScroll: true }); } catch (e2) { /* noop */ } }
        try { window.scrollTo(0, 0); } catch (e2) { /* noop */ }
      } else {
        if (p.curEl) { p.curEl.style.transform = ''; p.curEl.style.transition = ''; }
        if (p.prevEl) {
          p.prevEl.style.transition = '';
          if (p.prevEl.parentNode) p.prevEl.parentNode.removeChild(p.prevEl);
        }
        if (p.fromScreen) placeGlide(p.fromScreen); // pill snaps home (it never left)
        syncHL();                                   // highlight re-syncs raw
      }
    }
    if (reducedMotion()) { settle(); return; }
    function anim(el, x) {
      if (!el) return;
      el.style.transition = 'transform .26s var(--ease)';
      el.style.transform = 'translateX(' + x + 'px)';
    }
    if (commit) { anim(p.curEl, -p.dir * p.W); anim(p.prevEl, 0); }
    else { anim(p.curEl, 0); anim(p.prevEl, p.dir * p.W); }
    setTimeout(settle, 280);
  }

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
    var resolved = mode === 'amoled' ? 'amoled'
      : (mode === 'dark' || (mode === 'system' && systemDark())) ? 'dark'
      : 'light';
    var root = document.documentElement;
    var prev = root.getAttribute('data-theme');
    var prevPal = root.getAttribute('data-palette');
    root.setAttribute('data-theme', resolved);
    root.setAttribute('data-palette', pal ? 'lapis' : 'sanguine');
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', resolved === 'amoled' ? '#000000' : resolved === 'dark' ? (pal ? '#10141b' : '#171013') : (pal ? '#eceef1' : '#f2ece1'));
    root.setAttribute('data-textsize', state.settings.textSize || 'normal');
    // crossfade colours when the theme or palette actually flips (skip on boot / reduced motion)
    if (prev && (prev !== resolved || prevPal !== (pal ? 'lapis' : 'sanguine')) && !reducedMotion()) {
      root.classList.add('theming');
      if (themeFadeT) clearTimeout(themeFadeT);
      themeFadeT = setTimeout(function () { themeFadeT = null; root.classList.remove('theming'); }, 340);
    }
  }

  if (mqlDark) {
    var onScheme = function () { if (state.settings.theme === 'system') applyTheme(); };
    try {
      if (mqlDark.addEventListener) mqlDark.addEventListener('change', onScheme);
      else if (mqlDark.addListener) mqlDark.addListener(onScheme);
    } catch (e) { /* older browsers */ }
  }

  // ------------------------------------------------------------- render hub
  var SCREENS = {};
  function screenHTML(screen, params) {
    var fn = SCREENS[screen] || SCREENS.home;
    return fn(params || {});
  }
  // All per-screen bindings (shared by render() and the pager preview, which
  // builds the neighbour screen before it becomes the live one).
  function bindScreenContent(root, cur) {
    bindCommon(root);
    if (cur.screen === 'add') bindAdd();
    if (cur.screen === 'settings') bindSettings();
    if (cur.screen === 'practice') bindPractice();
    if (cur.screen === 'detail') bindDetail(root, cur.params);
    if (cur.screen === 'locked') bindLocked(root, cur.params);
    if (cur.screen === 'today') bindToday(root);
  }
  function render() {
    var cur = current();
    if (cur.screen === 'browse') cur.screen = 'add'; // merged tab (v2.1)
    // Pushed pages sit above the tab bar: the bar must not claim a tab
    // that isn't there (CSS dims the tints and hides the lit pill).
    document.body.classList.toggle('pushed', navIndex > 0);
    applyTheme();
    appRoot.innerHTML = screenHTML(cur.screen, cur.params);
    var root = appRoot;
    bindScreenContent(root, cur);
    updateBottomBar(cur);
    var heading = $('#screen-heading', root);
    if (heading) { try { heading.focus({ preventScroll: true }); } catch (e) { heading.focus(); } }
    if (cur.screen === 'practice') {
      // typing-first UX: drop the caret into the first empty blank on the next tick
      setTimeout(function () {
        if (current().screen !== 'practice') return;
        var empties = $$('input.blank:not([disabled])', appRoot).filter(function (i) { return !i.value; });
        if (empties.length) { try { empties[0].focus(); } catch (e) {} }
      }, 0);
    }
    try { window.scrollTo(0, 0); } catch (e) {}
  }

  function topBar(title, opts) {
    opts = opts || {};
    var showBack = navIndex > 0 || opts.forceBack;
    return '<div class="topbar">' +
      (showBack
        ? '<button class="iconbtn" id="nav-back" aria-label="Go back">' + ICON.back + '</button>'
        : '<span class="brand"><span class="mark">' + ICON.book + '</span>Verse Memorizer</span>') +
      '<span class="spacer"></span>' +
      (opts.noSettings ? '' : '<button class="iconbtn" id="nav-settings" aria-label="Settings and help">' + ICON.gear + '</button>') +
      '</div>';
  }

  function bindTopBar(root) {
    on($('#nav-back', root), 'click', function () {
      if (isPracticeScreen() && practice) exitPracticeGuarded(function () { back(); });
      else back();
    });
    on($('#nav-settings', root), 'click', function () { go('settings', {}); });
  }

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
    return '<button class="ventry' + (locked ? ' locked' : '') + '" data-vid="' + esc(v.id) + '">' +
      '<span class="vrow1"><span class="vref">' + esc(C.refLabel(v.translation, v.abbrev, v.chapter, v.verse)) + '</span>' +
      trBadge(v) +
      (v.completed ? '<span class="badge badge-done">done</span>' : '') +
      (v.skippedDate === today() ? '<span class="badge badge-warn">skipped today</span>' : '') +
      '</span>' +
      '<span class="vstatus" style="display:block">' + esc(C.statusLabel(v, today())) + '</span>' +
      '<span class="vmeta" style="display:block">' + progressBar(C.verseProgressPct(v)) + '</span>' +
      '</button>';
  }
  function bindVentry(root, handler) {
    $$('.ventry', root).forEach(function (b) {
      on(b, 'click', function () { handler(b.getAttribute('data-vid')); });
    });
  }

  function advanceAll() {
    var changed = false;
    verseList().forEach(function (v) { if (C.advanceIfDue(v, today())) changed = true; });
    if (changed) save();
    return changed;
  }

  // ==================================================================
  // SCREEN: welcome (first run)
  // ==================================================================
  SCREENS.welcome = function () {
    var hero = C.verseText('bsb', 'john', 3, 16) || C.verseText('web', 'john', 3, 16);
    return '<div class="screen">' +
      '<div class="hero">' +
      '<div class="hero-emblem">' + ICON.book + '</div>' +
      '<div class="kicker">Verse Memorizer</div>' +
      '<h1>Hide the Word.<br>Keep it forever.</h1>' +
      '<div class="verse-wrap"><span class="qmark" aria-hidden="true">\u201C</span><div class="verse">' + esc(hero) + '</div></div>' +
      '<div class="cite">\u2014 John 3:16 (BSB)</div>' +
      '<div class="hero-orn" aria-hidden="true">\u2726 \u2022 \u2726</div>' +
      '</div>' +
      '<div class="card">' +
      '<p class="screen-sub" style="margin-bottom:12px">Memorize Bible verses with <strong>gentle daily spaced repetition</strong>:</p>' +
      '<div class="help-step"><span class="n">1</span><div><div class="ht">Day 1 — read the verse</div><div class="hd">No blanks. Just study it carefully.</div></div></div>' +
      '<div class="help-step"><span class="n">2</span><div><div class="ht">Days 2\u201311 — fill in the blanks</div><div class="hd">Each day hides 10% more of the verse, in 5 short rounds. One stage per day \u2014 your memory needs sleep.</div></div></div>' +
      '<div class="help-step"><span class="n">3</span><div><div class="ht">Day 12+ — daily review</div><div class="hd">Once memorized, type the whole verse once a day to keep it sharp.</div></div></div>' +
      '<div class="btnrow" style="margin-top:18px">' +
      '<button class="btn btn-primary" id="w-start">' + ICON.spark + 'Start memorizing</button>' +
      '<button class="btn btn-outline" id="w-help">How it works</button>' +
      '</div>' +
      '<p class="about">Offline \u00B7 no account \u00B7 BSB &amp; WEB (public domain)</p>' +
      '</div></div>';
  };

  // ==================================================================
  // SCREEN: home
  // ==================================================================
  SCREENS.home = function () {
    advanceAll();
    var t = today();
    var vs = verseList();
    var due = vs.filter(function (v) { return C.dueToday(v, t); });
    var memorized = vs.filter(function (v) { return v.completed; }).length;
    var skippedToday = vs.filter(function (v) { return v.skippedDate === t; }).length;

    var todaySub, todayHot = false, todayCount = '';
    if (!vs.length) { todaySub = 'No verses yet \u2014 add your first'; }
    else if (due.length) {
      todayHot = true;
      todaySub = due.length + ' verse' + (due.length === 1 ? '' : 's') + ' ready \u00B7 ' + memorized + ' memorized';
      todayCount = String(due.length);
    } else if (skippedToday) { todaySub = 'Day skipped \u2014 tap to undo'; }
    else { todaySub = 'All done for today!'; }

    var mySub = vs.length
      ? vs.length + ' verse' + (vs.length === 1 ? '' : 's') + ' \u00B7 ' + memorized + ' memorized'
      : 'Nothing saved yet \u2014 add your first verse';

    return '<div class="screen">' + topBar('') +
      '<div class="dateline">' + esc(dateLine()) + '</div>' +
      '<h1 class="screen-title" id="screen-heading" tabindex="-1">Welcome back</h1>' +
      '<p class="screen-sub">A little every day \u2014 that\u2019s how scripture stays with you.</p>' +
      streakCardHTML() +
      '<div class="tiles">' +
      tile('today', ICON.flame, 'Today\u2019s practice', todaySub, todayHot, todayCount, true) +
      tile('verses', ICON.list, 'My verses', mySub, false, vs.length ? String(vs.length) : '') +
      tile('add', ICON.plus, 'Add a verse', 'Search or read any chapter \u2014 BSB or WEB', false, '') +
      tile('settings', ICON.gear, 'Settings &amp; help', 'Theme, reminders, how it works', false, '') +
      '</div>' +
      '<p class="about">Verse Memorizer \u00B7 BSB &amp; WEB (public domain)</p>' +
      '</div>';
  };

  function tile(screen, icon, title, sub, hot, count, featured) {
    return '<button class="tile' + (hot ? ' hot' : '') + (featured ? ' feature' : '') + '" data-go="' + screen + '">' +
      '<span class="ticon">' + icon + '</span>' +
      '<span><span class="ttitle">' + title + '</span><br><span class="tsub">' + sub + '</span></span>' +
      (count ? '<span class="tcount">' + count + '</span>' : '') +
      '</button>';
  }

  // Greeting + full date — anchors the app in the user's actual day.
  function dateLine() {
    var d = new Date();
    var greet = d.getHours() < 12 ? 'Good morning' : (d.getHours() < 18 ? 'Good afternoon' : 'Good evening');
    var ds;
    try {
      ds = d.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });
    } catch (e) { ds = today(); }
    return greet + ' \u00B7 ' + ds;
  }

  // Personalization card: streak length + distance to the next milestone.
  // The pop animation plays only when the streak actually changes during a
  // session — never on a plain re-render (that would fire on every tab switch).
  var lastStreakSeen = null;
  function streakCardHTML() {
    var n = state.settings.streak || 0;
    var pop = (lastStreakSeen !== null && n > 0 && n !== lastStreakSeen);
    lastStreakSeen = n;
    var milestone = n === 0 ? null : (n < 7 ? 7 : n < 30 ? 30 : n < 100 ? 100 : 365);
    var sub = n > 0
      ? (milestone
        ? (milestone - n) + ' more day' + (milestone - n === 1 ? '' : 's') + ' to your ' + milestone + '-day milestone.'
        : 'Extraordinary rhythm \u2014 keep going.')
      : 'Finish any practice today to begin a streak. Consistency beats intensity.';
    return '<div class="card streakcard' + (n > 0 ? ' active' : '') + (pop ? ' pop' : '') + '">' +
      '<span class="sic" aria-hidden="true">' + ICON.flame + '</span>' +
      '<span style="min-width:0">' +
      '<span class="sn">' + (n > 0 ? n + '<small> day' + (n === 1 ? '' : 's') + '</small>' : '0<small> days</small>') + '</span>' +
      '<span class="ss">' + esc(sub) + '</span>' +
      '</span></div>';
  }

  // ==================================================================
  // SCREEN: today's practice
  // ==================================================================
  SCREENS.today = function () {
    advanceAll();
    var t = today();
    var vs = verseList();
    var due = vs.filter(function (v) { return C.dueToday(v, t); });
    var skipped = vs.filter(function (v) { return v.skippedDate === t; });
    var resting = vs.filter(function (v) { return !C.dueToday(v, t); });

    var restingHTML = resting.length
      ? '<div class="section-label">Resting today \u2014 ' + resting.length + ' verse' + (resting.length === 1 ? '' : 's') + '</div>' +
        '<p class="screen-sub">Spaced repetition at work \u2014 these come due on their own schedule. Tap any to peek.</p>' +
        '<div id="dash-resting">' + resting.map(function (v) { return ventryHTML(v); }).join('') + '</div>'
      : '';

    var body = streakCardHTML();
    if (!vs.length) {
      body += emptyState(ICON.book, 'No verses yet', 'Add a verse from the full Bible (BSB or WEB) and Day 1 starts today.',
        '<button class="btn btn-primary" data-go="add">' + ICON.plus + 'Add your first verse</button>');
    } else if (due.length) {
      body += '<div class="section-label" style="margin-top:2px">Due today \u2014 ' + due.length + ' verse' + (due.length === 1 ? '' : 's') + '</div>' +
        '<p class="screen-sub">One stage per day \u2014 finishing early means done for today.</p>' +
        '<div id="dash-due">' + due.map(function (v) { return ventryHTML(v); }).join('') + '</div>' +
        '<div class="btnrow" style="margin-top:14px"><button class="btn btn-outline btn-block" id="skip-all">' + ICON.skip + 'Skip today (all)</button></div>' +
        restingHTML;
    } else if (skipped.length) {
      body += '<div class="celebrate"><div class="big">\uD83D\uDD16</div><h2>Day skipped \u2014 nothing is lost</h2>' +
        '<p>Resume tomorrow at the same stage. ' + skipped.length + ' verse' + (skipped.length === 1 ? '' : 's') + ' marked as skipped today.</p>' +
        '<button class="btn btn-primary" id="undo-skips">' + ICON.undo + 'Undo skip</button></div>' +
        restingHTML;
    } else {
      body += '<div class="celebrate"><div class="big">\uD83C\uDF89</div><h2>All done for today!</h2>' +
        '<p>Every verse has been practiced. Sleep helps memory stick \u2014 come back tomorrow.</p>' +
        '<button class="btn btn-solid" data-go="home">Back home</button></div>' +
        restingHTML;
    }

    return '<div class="screen">' + topBar('') +
      '<h1 class="screen-title" id="screen-heading" tabindex="-1">Today\u2019s practice</h1>' + body + '</div>';
  };

  function emptyState(icon, title, sub, actions) {
    return '<div class="card empty"><div class="eicon">' + icon + '</div><h3>' + title + '</h3><p>' + sub + '</p>' + (actions || '') + '</div>';
  }

  // ==================================================================
  // SCREEN: my verses
  // ==================================================================
  SCREENS.verses = function () {
    advanceAll();
    var vs = verseList().sort(function (a, b) { return b.addedAt - a.addedAt; });
    var body;
    if (!vs.length) {
      body = emptyState(ICON.list, 'No verses saved', 'Build your memorization list from the full Bible \u2014 BSB or WEB, any verse you like.',
        '<button class="btn btn-primary" data-go="add">' + ICON.plus + 'Add a verse</button>');
    } else {
      body = '<p class="screen-sub">' + vs.length + ' verse' + (vs.length === 1 ? '' : 's') + ' in your list. Tap one for details, skip, or practice.</p>' +
        vs.map(function (v) { return ventryHTML(v); }).join('');
    }
    return '<div class="screen">' + topBar('') +
      '<h1 class="screen-title" id="screen-heading" tabindex="-1">My verses</h1>' + body + '</div>';
  };

  // ==================================================================
  // SCREEN: verse detail
  // ==================================================================
  SCREENS.detail = function (params) {
    var v = state.verses[params.vid];
    if (!v) { goReplace('verses', {}); return ''; }
    advanceAll();
    v = state.verses[params.vid];
    var t = today();
    var text = C.verseText(v.translation, v.abbrev, v.chapter, v.verse);
    var locked = C.lockedToday(v, t);
    var doneToday = locked || (v.completed && v.lastReviewDate === t) || v.skippedDate === t;

    var action;
    if (v.skippedDate === t) {
      action = '<button class="btn btn-primary btn-block" id="d-practice">' + ICON.spark + 'Practice anyway</button>';
    } else if (v.stage === 1) {
      action = '<button class="btn btn-primary btn-block" id="d-practice">' + ICON.spark + 'Start Day 1</button>';
    } else if (v.completed) {
      action = v.lastReviewDate === t
        ? '<button class="btn btn-solid btn-block" id="d-practice">' + ICON.check + 'Daily review \u2014 done today</button>'
        : '<button class="btn btn-primary btn-block" id="d-practice">' + ICON.spark + 'Daily review</button>';
    } else if (locked) {
      action = '<button class="btn btn-solid btn-block" id="d-practice">' + ICON.check + 'Done today</button>';
    } else {
      action = '<button class="btn btn-primary btn-block" id="d-practice">' + ICON.spark + 'Practice now</button>';
    }

    var skipBtn = v.skippedDate === t
      ? '<button class="btn btn-outline" id="d-unskip">' + ICON.undo + 'Undo skip</button>'
      : '<button class="btn btn-outline" id="d-skip">' + ICON.skip + 'Skip today</button>';

    return '<div class="screen">' + topBar('') +
      '<div class="card scripture-card">' +
      '<div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:14px">' + trBadge(v) + stageBadge(v) + '</div>' +
      '<div class="scripture"><span class="ref-tag">' + esc(C.refLabel(v.translation, v.abbrev, v.chapter, v.verse)) + '</span>' + esc(text) + '</div>' +
      '<div style="margin-top:18px">' + progressBar(C.verseProgressPct(v)) + '</div>' +
      '<p class="form-note" style="margin-top:12px">' + esc(C.statusLabel(v, t)) + '</p>' +
      '</div>' +
      '<div class="card">' +
      action +
      '<div class="btnrow" style="margin-top:10px">' + skipBtn +
      '<button class="btn btn-danger" id="d-delete">' + ICON.trash + 'Delete</button></div>' +
      '</div></div>';
  };

  // ==================================================================
  // SCREEN: locked (informational)
  // ==================================================================
  SCREENS.locked = function (params) {
    var v = state.verses[params.vid];
    if (!v) { goReplace('home', {}); return ''; }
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
    return '<div class="screen">' + topBar('') +
      '<h1 class="screen-title" id="screen-heading" tabindex="-1">' + esc(C.refLabel(v.translation, v.abbrev, v.chapter, v.verse)) + '</h1>' +
      '<p class="screen-sub">' + esc(C.statusLabel(v, t)) + '</p>' +
      '<div class="card locked-card">' +
      '<div class="reason">' + ICON.info + ' ' + esc(reason) + '</div>' +
      '<div class="scripture"><span class="ref-tag">' + esc(C.refLabel(v.translation, v.abbrev, v.chapter, v.verse)) + '</span>' + esc(text) + '</div>' +
      '<div class="btnrow" style="margin-top:18px">' +
      '<button class="btn btn-outline btn-block" id="l-extra">' + ICON.spark + 'Extra practice (optional)</button>' +
      '</div>' +
      '<p class="form-note">Extra practice never counts toward today\u2019s stage \u2014 it\u2019s just a bonus rep.</p>' +
      '</div>' +
      (!v.completed
        ? '<div class="card tight" style="margin-top:14px">' +
          '<div class="section-label" style="margin:0 0 8px">Tomorrow</div>' +
          '<p class="form-note" style="margin:0">Stage ' + (v.stage + 1) + ' \u2014 ' + C.stageHiddenPct(v.stage + 1) + '% of words hidden, in 5 short rounds. Your progress, streak and everything else stay exactly as they are.</p>' +
          '</div>'
        : '') +
      '</div>';
  };

  // ==================================================================
  // SCREEN: practice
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

  function renderPracticeBody() {
    var p = practice;
    var v = state.verses[p.vid];
    var t = today();
    var bannerCls = p.mode === 'review' ? ' review' : (p.mode === 'extra' ? ' extra' : '');
    var banner, dots = '';

    if (p.mode === 'day1') {
      banner = '<div class="practice-banner"><strong>Day 1 \u2014 read the verse.</strong> No blanks today. Read it carefully, then tap \u201CI\u2019ve studied it\u201D. Stage 2 unlocks tomorrow.</div>';
    } else if (p.mode === 'review') {
      banner = '<div class="practice-banner' + bannerCls + '"><strong>Memorized! Daily review</strong> \u2014 type the whole verse from memory.</div>';
    } else if (p.mode === 'extra') {
      banner = '<div class="practice-banner' + bannerCls + '"><strong>Extra practice</strong> \u2014 doesn\u2019t count toward today\u2019s stage.</div>';
    } else {
      var pct = C.stageHiddenPct(v.stage);
      var roundNo = Math.min(v.rounds + 1, C.ROUNDS_PER_STAGE);
      banner = '<div class="practice-banner"><strong>Stage ' + v.stage + '</strong> \u2014 ' + pct + '% of words hidden. Round ' + roundNo + ' of ' + C.ROUNDS_PER_STAGE + ' today.</div>';
      dots = '<div class="dots" aria-label="Round ' + roundNo + ' of 5">' +
        [0, 1, 2, 3, 4].map(function (i) {
          return '<i class="' + (i < v.rounds ? 'done' : (i === v.rounds ? 'now' : '')) + '"></i>';
        }).join('') + '</div>';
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

    var refTag = '<span class="ref-tag">' + esc(C.refLabel(v.translation, v.abbrev, v.chapter, v.verse)) + ' \u00B7 ' + esc(v.translation.toUpperCase()) + '</span>';

    // action area
    var actions;
    if (p.message) {
      actions = '<div class="practice-banner' + (p.mode === 'review' ? ' review' : '') + '" style="margin-top:16px">' + p.message + '</div>' +
        '<div class="btnrow" style="margin-top:12px">' + p.messageButtons + '</div>';
    } else if (p.mode === 'day1') {
      actions = '<div class="btnrow" style="margin-top:16px">' +
        '<button class="btn btn-primary btn-block" id="p-studied">' + ICON.check + 'I\u2019ve studied it</button></div>' +
        '<div class="btnrow" style="margin-top:10px"><button class="btn btn-ghost btn-block" id="p-leave">Leave practice</button></div>';
    } else if (p.roundDone) {
      actions = '<div class="btnrow" style="margin-top:16px">' + p.messageButtons + '</div>';
    } else {
      var checkLbl = p.mode === 'review' ? 'Check' : 'Check';
      var showLbl = p.mode === 'extra' || p.mode === 'review' ? 'Show answer' : 'Show answers';
      actions = '<div id="p-feedback"></div>' +
        '<div class="btnrow" style="margin-top:16px">' +
        '<button class="btn btn-primary" id="p-check">' + ICON.check + ' ' + checkLbl + '</button>' +
        '<button class="btn btn-outline" id="p-show">' + ICON.info + ' ' + showLbl + '</button>' +
        (p.mode === 'extra'
          ? '<button class="btn btn-ghost" id="p-leave">Done</button>'
          : '<button class="btn btn-ghost" id="p-leave">Leave practice</button>') +
        '</div>';
    }

    return '<div class="screen">' + topBar('', { noSettings: true }) +
      '<h1 class="screen-title" id="screen-heading" tabindex="-1" style="font-size:1.25rem;margin-bottom:12px">' +
      esc(C.refLabel(v.translation, v.abbrev, v.chapter, v.verse)) +
      ' <span class="badge badge-tr" style="vertical-align:middle">' + esc(v.translation.toUpperCase()) + '</span></h1>' +
      '<div class="practice-head">' + banner + dots + '</div>' +
      '<div class="card scripture-card"><div class="scripture">' + refTag + html + '</div></div>' +
      '<div class="card tight" id="p-actions">' + actions + '</div>' +
      '</div>';
  }

  SCREENS.practice = function () {
    if (!practice) { goReplace('home', {}); return ''; }
    return renderPracticeBody();
  };

  function feedback(msg, kind) {
    var box = $('#p-feedback');
    if (box) {
      box.innerHTML = '<div class="form-' + (kind || 'note') + '" style="' + (kind === 'error' ? '' : 'background:var(--info-soft);color:var(--ink);border-radius:11px;padding:10px 13px;font-size:.88rem;margin-top:2px') + '">' + msg + '</div>';
    }
  }

  function refreshPractice() {
    if (!isPracticeScreen()) return;
    appRoot.innerHTML = renderPracticeBody();
    bindPractice();
    var heading = $('#screen-heading', appRoot);
    if (heading) { try { heading.focus({ preventScroll: true }); } catch (e) {} }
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
    recordStreak();
    save();

    var msg, btns;
    if (degenerate) {
      msg = 'This verse has no hideable words \u2014 the round finished by itself. Progress saved.';
    } else if (v.rounds >= C.ROUNDS_PER_STAGE) {
      if (v.stage >= C.STAGES_TOTAL) {
        msg = '<strong>Verse memorized!</strong> Your daily full-verse review starts tomorrow.';
      } else {
        msg = '<strong>Stage ' + v.stage + ' complete \u2014 all 5 rounds!</strong> Stage ' + (v.stage + 1) + ' (' + C.stageHiddenPct(v.stage + 1) + '% hidden) unlocks tomorrow.';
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
    p.message = msg + streakLine();
    p.messageButtons = btns;
    refreshPractice();
  }

  function completeReview() {
    var p = practice;
    var v = state.verses[p.vid];
    if (!v) return;
    v.lastReviewDate = today();
    p.roundDone = true;
    recordStreak();
    save();
    p.message = '<strong>Review complete for today!</strong> See you tomorrow.' + (p.shownAnswers ? ' (answers were shown)' : '') + streakLine();
    p.messageButtons = '<button class="btn btn-primary" data-act="done-today">' + ICON.check + 'Done</button>' +
      '<button class="btn btn-outline" data-act="review-again">Review again anyway</button>';
    refreshPractice();
  }

  function completeExtra() {
    var p = practice;
    p.roundDone = true;
    recordStreak();
    save();
    p.message = '<strong>Extra round complete!</strong> It doesn\u2019t count toward today\u2019s stage \u2014 nice reps though.' + streakLine();
    p.messageButtons = '<button class="btn btn-primary" data-act="another-round">' + ICON.undo + 'Another round</button>' +
      '<button class="btn btn-solid" data-act="done-today">Done</button>';
    refreshPractice();
  }

  // Personalization: a practice day is any completed round, review, extra rep
  // or Day-1 confirmation. Consecutive days build the streak; a gap resets it.
  function recordStreak() {
    var rec = C.recordPracticeDay(state.settings, today());
    if (rec) save();
    return rec;
  }
  function streakLine() {
    var n = state.settings.streak || 0;
    return n > 0 ? ' <span style="opacity:.75">Streak: ' + n + ' day' + (n === 1 ? '' : 's') + '.</span>' : '';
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
    var v = state.verses[p.vid];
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
      feedback('<strong>' + wrongCount + ' word' + (wrongCount === 1 ? '' : 's') + ' still wrong</strong> \u2014 check the red boxes and try again.', 'error');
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
    $$('input.blank', appRoot).forEach(function (inp) {
      var i = parseInt(inp.getAttribute('data-blank'), 10);
      on(inp, 'input', function () {
        p.inputs[i] = inp.value;
        if (p.checked[i] !== null) { p.checked[i] = null; inp.classList.remove('correct', 'wrong'); }
      });
      on(inp, 'keydown', function (e) {
        if (e.key !== 'Enter') return;
        e.preventDefault();
        var blanks = $$('input.blank:not([disabled])', appRoot);
        var pos = blanks.indexOf(inp);
        if (pos >= 0 && pos + 1 < blanks.length) blanks[pos + 1].focus();
        else { var chk = $('#p-check'); if (chk) chk.click(); }
      });
    });
    on($('#p-check', appRoot), 'click', checkAnswers);
    on($('#p-show', appRoot), 'click', showAnswers);
    on($('#p-studied', appRoot), 'click', function () {
      var v = state.verses[p.vid];
      var t = today();
      v.stage = 2;
      v.rounds = 0;
      v.stageStartDate = C.tomorrow(t);
      v.stageDoneDate = null;
      recordStreak();
      save();
      practice = null;
      toast('Day 1 complete \u2014 Stage 2 (10% hidden) unlocks tomorrow.');
      // Replace the practice entry with the verse detail (not a new push).
      nav[navIndex] = { screen: 'detail', params: { vid: p.vid } };
      try { history.replaceState({ vm: navIndex }, ''); } catch (e) {}
      render();
    });
    on($('#p-leave', appRoot), 'click', function () {
      exitPracticeGuarded(function () { back(); });
    });
    // message buttons (delegated)
    var acts = $('#p-actions', appRoot);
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
    abbrev: 'john', chapter: 1, checked: {}, searchErr: null, searchNote: null,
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

  // chapter navigation shared by the merged Add screen (absorbs Browse, v2.1)
  function chapterBounds(sel) {
    var books = C.allBooks(sel.tr), acc = 0, bi = -1;
    for (var i = 0; i < books.length; i++) {
      if (books[i].abbrev === sel.abbrev) { bi = i; break; }
      acc += books[i].chapters.length;
    }
    if (bi < 0) return { prev: false, next: false };
    var total = 0;
    books.forEach(function (b) { total += b.chapters.length; });
    var flat = acc + sel.chapter - 1;
    return { prev: flat <= 0, next: flat >= total - 1 };
  }
  function chapterStep(sel, dir) {
    var books = C.allBooks(sel.tr), bi = -1;
    for (var i = 0; i < books.length; i++) if (books[i].abbrev === sel.abbrev) { bi = i; break; }
    if (bi < 0) return;
    var ci = sel.chapter - 1 + dir;
    if (ci < 0) {
      if (bi === 0) return;
      bi--; ci = books[bi].chapters.length - 1;
    } else if (ci >= books[bi].chapters.length) {
      if (bi === books.length - 1) return;
      bi++; ci = 0;
    }
    sel.abbrev = books[bi].abbrev;
    sel.chapter = ci + 1;
  }

  SCREENS.add = function () {
    var book = C.getBook(addSel.tr, addSel.abbrev);
    if (!book) { addSel.abbrev = 'john'; addSel.chapter = 1; book = C.getBook(addSel.tr, 'john'); }
    var chapCount = book ? book.chapters.length : 1;
    if (addSel.chapter > chapCount) addSel.chapter = chapCount;
    var bnds = chapterBounds(addSel);
    var verses = book ? book.chapters[addSel.chapter - 1] : [];
    var rows = '';
    verses.forEach(function (text, idx) {
      if (text === '') return; // merged/omitted — skip silently
      var vnum = idx + 1;
      var id = C.verseId(addSel.tr, addSel.abbrev, addSel.chapter, vnum);
      var isChecked = !!addSel.checked[id];
      var saved = !!state.verses[id];
      rows += '<label class="checkrow" data-row="' + vnum + '">' +
        '<input type="checkbox" data-vcheck="' + vnum + '"' + (isChecked ? ' checked' : '') + (saved ? ' disabled' : '') + '>' +
        '<span class="vnum">' + vnum + '</span><span>' + esc(text) + '</span>' +
        (saved ? '<span class="badge badge-done" style="margin-left:auto;flex:none;align-self:center">saved</span>' : '') +
        '</label>';
    });
    var n = checkedCount();
    var confirmLabel = n === 0 ? 'Select verses above' : 'Add ' + n + ' verse' + (n === 1 ? '' : 's') + ' to memorize';

    return '<div class="screen">' + topBar('') +
      '<h1 class="screen-title" id="screen-heading" tabindex="-1">Add verses</h1>' +
      '<p class="screen-sub">Search a reference, read any chapter, then select the verses to memorize.</p>' +
      '<div class="card">' +
      '<div class="seg" role="group" aria-label="Translation">' +
      '<button data-tr="bsb" aria-pressed="' + (addSel.tr === 'bsb') + '">BSB</button>' +
      '<button data-tr="web" aria-pressed="' + (addSel.tr === 'web') + '">WEB</button>' +
      '</div>' +
      '<label class="flabel" for="ref-search">Reference search</label>' +
      '<div style="display:flex;gap:8px">' +
      '<input class="input" id="ref-search" placeholder="e.g. John 3:16, Psalm 23:1-4, Romans 8" autocomplete="off">' +
      '<button class="btn btn-solid" id="ref-go" style="flex:none">' + ICON.search + 'Find</button>' +
      '</div>' +
      (addSel.searchErr ? '<div class="form-error">' + esc(addSel.searchErr) + '</div>' : '') +
      (addSel.searchNote ? '<div class="form-note">' + esc(addSel.searchNote) + '</div>' : '') +
      '<label class="flabel" for="book-sel">Book</label>' +
      '<select class="input" id="book-sel">' + bookOptions(addSel.tr, addSel.abbrev) + '</select>' +
      '<label class="flabel" for="chap-sel">Chapter</label>' +
      '<select class="input" id="chap-sel">' + chapterOptions(addSel.tr, addSel.abbrev, addSel.chapter) + '</select>' +
      '<div style="display:flex;gap:8px;margin-top:10px">' +
      '<button class="btn btn-sm btn-outline" id="chap-prev"' + (bnds.prev ? ' disabled' : '') + '>' + ICON.back + 'Prev chapter</button>' +
      '<button class="btn btn-sm btn-outline" id="chap-next" style="margin-left:auto"' + (bnds.next ? ' disabled' : '') + '>Next chapter' + ICON.next + '</button>' +
      '</div>' +
      '<div style="display:flex;gap:8px;margin-top:14px">' +
      '<button class="btn btn-sm btn-outline" id="sel-all">Select all</button>' +
      '<button class="btn btn-sm btn-ghost" id="sel-clear">Clear</button>' +
      '<span style="flex:1"></span>' +
      '<span class="form-note" style="margin:0;align-self:center" id="sel-count">' + n + ' selected</span>' +
      '</div>' +
      '<div class="checklist" id="verse-checklist">' + (rows || '<div class="form-note" style="padding:14px">No verses in this chapter.</div>') + '</div>' +
      '<button class="btn btn-primary btn-block" id="add-confirm" style="margin-top:16px"' + (n === 0 ? ' disabled' : '') + '>' + ICON.plus + ' ' + confirmLabel + '</button>' +
      '</div></div>';
  };

  function bindAdd() {
    var root = appRoot;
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
    on($('#chap-prev', root), 'click', function () { chapterStep(addSel, -1); render(); });
    on($('#chap-next', root), 'click', function () { chapterStep(addSel, 1); render(); });
    function doSearch() {
      var inp = $('#ref-search', root);
      var q = inp ? inp.value : '';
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
        var first = $('.checkrow input:checked', appRoot);
        if (first && first.closest) {
          var row = first.closest('.checkrow');
          if (row && row.scrollIntoView) row.scrollIntoView({ block: 'center', behavior: reducedMotion() ? 'auto' : 'smooth' });
        }
      } catch (err) {
        addSel.searchErr = err.message || 'Couldn\u2019t read that reference.';
        addSel.searchNote = null;
        render();
        var inp2 = $('#ref-search', root);
        if (inp2) inp2.focus();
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
        switchTab('home');
      } else if (dupes) {
        addSel.searchNote = dupes + ' selected verse' + (dupes === 1 ? '' : 's') + ' ' + (dupes === 1 ? 'was' : 'were') + ' already saved.';
        render();
      }
    });
  }

  function updateAddCount() {
    var n = checkedCount();
    var cnt = $('#sel-count', appRoot);
    if (cnt) cnt.textContent = n + ' selected';
    var btn = $('#add-confirm', appRoot);
    if (btn) {
      btn.disabled = n === 0;
      btn.innerHTML = ICON.plus + ' ' + (n === 0 ? 'Select verses above' : 'Add ' + n + ' verse' + (n === 1 ? '' : 's') + ' to memorize');
    }
  }

  // ==================================================================
  // SCREEN: settings & help
  // ==================================================================
  SCREENS.settings = function () {
    var s = state.settings;
    var notifStatus = notifStatusLine();
    return '<div class="screen">' + topBar('') +
      '<h1 class="screen-title" id="screen-heading" tabindex="-1">Settings &amp; help</h1>' +
      '<div class="card">' +
      '<div class="section-label" style="margin-top:2px">Appearance</div>' +
      '<div class="settingrow stack"><div class="sinfo"><div class="stitle">Theme</div><div class="ssub">System follows your device. AMOLED is true black.</div></div>' +
      '<div class="seg" role="group" aria-label="Theme">' +
      '<button data-theme-opt="system" aria-pressed="' + (s.theme === 'system') + '">System</button>' +
      '<button data-theme-opt="light" aria-pressed="' + (s.theme === 'light') + '">Light</button>' +
      '<button data-theme-opt="dark" aria-pressed="' + (s.theme === 'dark') + '">Dark</button>' +
      '<button data-theme-opt="amoled" aria-pressed="' + (s.theme === 'amoled') + '">AMOLED</button>' +
      '</div></div>' +
      '<div class="settingrow stack"><div class="sinfo"><div class="stitle">Palette</div><div class="ssub">Blood is this app\u2019s language; Lapis is its blue — ultramarine on paper, gold leaf kept.</div></div>' +
      '<div class="seg" role="group" aria-label="Palette">' +
      '<button data-palette-opt="sanguine" aria-pressed="' + (s.palette !== 'lapis') + '">Blood</button>' +
      '<button data-palette-opt="lapis" aria-pressed="' + (s.palette === 'lapis') + '">Lapis</button>' +
      '</div></div>' +
      '<div class="settingrow stack"><div class="sinfo"><div class="stitle">Verse text size</div><div class="ssub">Applies to scripture everywhere.</div></div>' +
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
      '<div class="section-label" style="margin-top:2px">Learn</div>' +
      '<button class="btn btn-solid btn-block" id="s-help">' + ICON.info + 'How it works</button>' +
      '<div class="section-label">Data</div>' +
      '<button class="btn btn-outline btn-block" id="s-export">Export progress</button>' +
      '<button class="btn btn-outline btn-block" id="s-import">Import progress</button>' +
      '<button class="btn btn-danger btn-block" id="s-reset">' + ICON.undo + 'Reset all progress</button>' +
      '<p class="about">Verse Memorizer \u00B7 BSB &amp; WEB (public domain)<br>All progress lives on this device. No account, no network.</p>' +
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

  function bindSettings() {
    var root = appRoot;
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
      var allow = $('#notif-allow', root);
      if (allow && notifPermissionDefault() && e.target.checked) {
        // (allow button already rendered; nothing to do)
      }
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
          if (perm === 'granted') toast('Reminders allowed \u2014 see you at your reminder time.');
          else if (perm === 'denied') toast('Notifications blocked \u2014 reminders may not appear.');
          var st = $('#notif-status', appRoot);
          if (st) st.innerHTML = notifStatusLine();
          var ab = $('#notif-allow', appRoot);
          if (ab && Notification.permission !== 'default') ab.parentNode.removeChild(ab);
        });
        if (p && p.then) p.then(function (perm) {
          if (perm === 'granted') toast('Reminders allowed \u2014 see you at your reminder time.');
          else if (perm === 'denied') toast('Notifications blocked \u2014 reminders may not appear.');
          var st = $('#notif-status', appRoot);
          if (st) st.innerHTML = notifStatusLine();
        });
      } catch (e) { toast('Couldn\u2019t request notification permission.'); }
    });
    on($('#s-help', root), 'click', function () { go('help', {}); });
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
        switchTab('home');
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
    modalRoot.innerHTML =
      '<div class="modal-backdrop" data-act="close"></div>' +
      '<div class="modal">' +
      '<h3>Your backup</h3>' +
      '<p>This device blocks the clipboard \u2014 select the text and copy it manually.</p>' +
      '<textarea class="input" rows="8" readonly style="width:100%;font:12px/1.5 ui-monospace,Menlo,monospace">' + esc(text) + '</textarea>' +
      '<div class="btnrow"><button class="btn btn-solid btn-block" data-act="close">Done</button></div>' +
      '</div>';
    modalRoot.classList.remove('closing');
    modalRoot.classList.add('open');
    modalOpen = true;
    $$('[data-act="close"]', modalRoot).forEach(function (b) {
      on(b, 'click', function () { closeModal(); });
    });
    var ta = $('textarea', modalRoot);
    if (ta) { ta.focus(); ta.select(); }
  }

  function openImportDialog(prefill) {
    modalRoot.innerHTML =
      '<div class="modal-backdrop" data-act="cancel"></div>' +
      '<div class="modal">' +
      '<h3>Import progress</h3>' +
      '<p>Paste your backup below, then restore. This replaces every verse and all progress on this device.</p>' +
      '<textarea id="imp-text" class="input" rows="7" style="width:100%;font:12px/1.5 ui-monospace,Menlo,monospace;resize:vertical" placeholder="Paste the exported backup text\u2026" aria-label="Backup text"></textarea>' +
      '<div id="imp-err" style="color:var(--bad);min-height:1.2em;margin-top:6px;font-size:13px"></div>' +
      '<div class="btnrow">' +
      '<button class="btn btn-solid" data-act="cancel">Cancel</button>' +
      '<button class="btn btn-danger" data-act="ok">Replace my progress</button>' +
      '</div></div>';
    modalRoot.classList.remove('closing');
    modalRoot.classList.add('open');
    modalOpen = true;
    var ta = $('#imp-text', modalRoot);
    if (ta) { ta.value = prefill || ''; ta.focus(); }
    function close() {
      document.removeEventListener('keydown', onKey);
      closeModal();
    }
    function onKey(e) {
      if (!modalOpen) return;
      if (e.key === 'Escape') { e.preventDefault(); close(); }
    }
    document.addEventListener('keydown', onKey);
    var cancelBtn = $('[data-act="cancel"]', modalRoot);
    if (cancelBtn) on(cancelBtn, 'click', close);
    var backdrop = $('.modal-backdrop', modalRoot);
    if (backdrop) on(backdrop, 'click', close);
    var okBtn = $('[data-act="ok"]', modalRoot);
    on(okBtn, 'click', function () {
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
        switchTab('home');
      });
    });
  }

  // ==================================================================
  // SCREEN: help
  // ==================================================================
  SCREENS.help = function () {
    return '<div class="screen">' + topBar('') +
      '<h1 class="screen-title" id="screen-heading" tabindex="-1">How it works</h1>' +
      '<p class="screen-sub">Verse Memorizer uses gentle, daily spaced repetition \u2014 one small stage per day.</p>' +
      '<div class="card">' +
      '<div class="help-step"><span class="n">1</span><div><div class="ht">Day 1 \u2014 read and confirm</div><div class="hd">The verse is shown in full. Read it carefully and tap \u201CI\u2019ve studied it\u201D. That\u2019s the whole of Day 1.</div></div></div>' +
      '<div class="help-step"><span class="n">2</span><div><div class="ht">Days 2\u201311 \u2014 fill in the blanks</div><div class="hd">Each day is one stage: 5 short rounds, each hiding a different slice of the verse. Day 2 hides 10% of the words, day 3 hides 20%, \u2026 day 11 hides everything. Finish a stage early and you\u2019re simply \u201Cdone for today\u201D \u2014 the next stage unlocks tomorrow, because sleep is part of memorization.</div></div></div>' +
      '<div class="help-step"><span class="n">3</span><div><div class="ht">Day 12+ \u2014 daily review</div><div class="hd">After stage 11 the verse is memorized. Once a day, type the whole verse from memory to keep it sharp. Miss a day? No problem \u2014 review is just due again.</div></div></div>' +
      '<div class="help-step"><span class="n">4</span><div><div class="ht">Many verses at once</div><div class="hd">Add as many verses as you like. \u201CToday\u2019s practice\u201D always shows everything due, and each verse keeps its own plan.</div></div></div>' +
      '<div class="help-step"><span class="n">5</span><div><div class="ht">Skip a day, guilt-free</div><div class="hd">Life happens. \u201CSkip today\u201D marks a verse (or all of them) as intentionally passed \u2014 nothing is lost, and the same stage resumes tomorrow. You can undo a skip any time today.</div></div></div>' +
      '<div class="help-step"><span class="n">6</span><div><div class="ht">Extra practice (optional)</div><div class="hd">Locked verses offer an optional extra round. It never counts toward today\u2019s stage \u2014 it\u2019s just a bonus rep.</div></div></div>' +
      '<div class="help-step"><span class="n">7</span><div><div class="ht">Make it yours</div><div class="hd">Four looks, two languages: light, dark, AMOLED or system \u2014 in Blood (crimson) or Lapis (ultramarine). Both switch live under Settings, and your choice is remembered.</div></div></div>' +
      '</div>' +
      '<div class="card"><p class="form-note" style="margin:0">Tips: type what you remember \u2014 punctuation around a hidden word stays visible, and checking is forgiving about smart quotes and dashes. \u201CShow answers\u201D completes the round if you\u2019d rather move on.</p></div>' +
      '<div class="btnrow"><button class="btn btn-primary btn-block" data-go="home">Back home</button></div>' +
      '</div>';
  };

  // ==================================================================
  // wiring: delegated navigation from rendered screens
  // ==================================================================
  function bindCommon(root) {
    bindTopBar(root);
    $$('[data-go]', root).forEach(function (b) {
      on(b, 'click', function () {
        var target = b.getAttribute('data-go');
        // destinations that are tabs switch tabs (slide + stack reset);
        // everything else (settings, help) pushes normally
        if (tabIndexOf(target) >= 0) switchTab(target); else go(target, {});
      });
    });
    $$('.ventry', root).forEach(function (b) {
      on(b, 'click', function () {
        var vid = b.getAttribute('data-vid');
        var v = state.verses[vid];
        if (!v) return;
        var t = today();
        // On "Today's practice": due → practice, locked → locked screen.
        // Elsewhere (My verses): every entry opens verse detail.
        if (current().screen !== 'today') { go('detail', { vid: vid }); return; }
        if (C.lockedToday(v, t)) { go('locked', { vid: vid }); return; }
        if (v.skippedDate === t) { go('detail', { vid: vid }); return; }
        if (v.stage === 1) { startPractice(vid, 'day1'); return; }
        if (v.completed) { startPractice(vid, 'review'); return; }
        startPractice(vid, 'stage');
      });
    });
  }

  // ==================================================================
  // per-screen bindings
  // ==================================================================
  function bindDetail(root, params) {
    var vid = params.vid;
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

  function bindLocked(root, params) {
    on($('#l-extra', root), 'click', function () { startPractice(params.vid, 'extra'); });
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
  }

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
        g.moveTo(r, 0); g.arcTo(size, 0, size, size, r); g.arcTo(size, size, 0, size, r);
        g.arcTo(0, size, 0, 0, r); g.arcTo(0, 0, size, 0, r);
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
        orientation: 'portrait',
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
    bindTabSwipe();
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
      // welcome buttons
      var ws = $('#w-start');
      if (ws) on(ws, 'click', function () { state.settings.firstRun = false; save(); switchTab('home'); });
      var wh = $('#w-help');
      if (wh) on(wh, 'click', function () { go('help', {}); });
    } else {
      nav = [{ screen: 'home', params: {} }];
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
