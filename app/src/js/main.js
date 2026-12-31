/* Start-up, the navigation bar, keyboard shortcuts, and keeping up with the clock. */
Bible.attach(BOOKS, () => $$('script.book').map(s => s.textContent));

$('#nav').innerHTML = put(html`<div class="brand">${raw(Initials.svg('bsb:john:3:16', 'V', 0.7, { size: 32 }))}Verse Memorizer</div><i class="glide"></i>${[
  { icon: 'home', off: { icon: 'home_out' }, text: 'Home', tab: 'home', key: 'T' }, { icon: 'auto_stories', off: { icon: 'auto_stories_out' }, text: 'Verses', tab: 'verses', key: 'V' },
  { icon: 'add_circle', off: { icon: 'add_circle_out' }, text: 'Add', tab: 'add', key: 'A' }, { icon: 'insights', off: { icon: 'insights_out' }, text: 'Progress', tab: 'progress', key: 'P' },
].map(t => html`<button class="tab" data-do="tab" data-tab="${t.tab}"><span class="off">${icon(t.off.icon)}</span><span class="on">${icon(t.icon)}</span><span>${t.text}</span></button>`)}
<button class="tab extra push" data-do="palette"><span>${icon('search')}</span><span>Find anything</span><kbd>Ctrl K</kbd></button><button class="tab extra" data-do="openSettings" data-tab="settings"><span>${icon('settings')}</span><span>Settings</span></button>`);
Do.openSettings = () => { if (Nav.here().name !== 'settings') Nav.go('settings'); };

document.addEventListener('keydown', e => {
  if (e.defaultPrevented || e.isComposing) return;
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); if (Nav.here().name !== 'welcome') Do.palette(); return; }
  if (Sheet.now) return;
  if (e.key === 'Escape') { if (Nav.back()) e.preventDefault(); return; }
  if (e.ctrlKey || e.metaKey || e.altKey || e.target.closest('input, textarea, select') || Pages[Nav.here().name].focus) return;
  const to = { t: 'home', v: 'verses', a: 'add', p: 'progress' }[e.key.toLowerCase()];
  if (to) { e.preventDefault(); Nav.tab(to); }
  if (e.key === '/') { e.preventDefault(); if (Nav.here().name !== 'add') Nav.tab('add'); $('#find')?.focus(); }
  if (e.key.toLowerCase() === 'b') Do.books();
  if (e.key.toLowerCase() === 's') Do.openSettings();
  if (e.key.toLowerCase() === 'h' || e.key === '?') Nav.go('help');
});

// ---- the clock: a new day can start while the app is open, or asleep in the background
let shownDay = today();
function wake() {
  Host.check();
  if (today() === shownDay) return;
  shownDay = today();
  catchUp();
  if (Nav.here().name !== 'practice') Nav.refresh();
}
setInterval(wake, 20000);
addEventListener('focus', wake);
addEventListener('pageshow', wake);
document.addEventListener('visibilitychange', () => { if (document.hidden) Host.hush(); else wake(); });
addEventListener('storage', e => { // another tab changed something
  if (e.key !== Core.KEY || !e.newValue || Nav.here().name === 'practice') return;
  adopt(Core.load(store).state);
  Nav.refresh();
});
matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', () => { if (state.settings.theme === 'system') { Theme.apply(state.settings); Nav.refresh(); } });

// ---- room for the on-screen keyboard and the system bars
window.vmInsets = (top, bottom, ime) => {
  const s = document.documentElement.style;
  s.setProperty('--sat', top + 'px');
  s.setProperty('--sab', (ime ? 0 : bottom) + 'px');
  s.setProperty('--ime', ime + 'px');
  if (ime) setTimeout(() => document.activeElement?.scrollIntoView?.({ block: 'center' }), 60);
};
if (!Host.app && window.visualViewport) visualViewport.addEventListener('resize', () => { // Safari doesn't shrink the page itself
  const gap = innerHeight - visualViewport.height;
  document.documentElement.style.setProperty('--ime', (gap > 120 ? Math.round(gap) : 0) + 'px');
});

// ---- go
function boot() {
  const first = state.settings.firstRun && !verses().length;
  Nav.start(first ? { name: 'welcome', params: {} } : null);
  if (loaded.recovered) toast('Your last save was damaged, so this is your previous one.', { stay: 9000 });
  const want = new URLSearchParams(location.search).get('go') || location.hash.slice(1);
  if (!first && want === 'practice') { const d = agenda().due; if (d.length) startPractice(d.map(v => v.id)); }
  if (!first && want === 'add') Nav.tab('add');
  setTimeout(() => { Host.offline(); Host.sync(); Host.check(); }, 400);
  const jobs = ['verses', 'add', 'progress'];
  const next = () => { const name = jobs.shift(); if (name) whenIdle(() => { if (!Pages[Nav.here().name].focus) Nav.warm(name); setTimeout(next, 30); }); };
  setTimeout(next, 350);
}
if (Texts.complete() && !(state.settings.firstRun || !verses().length)) boot(); else if (document.readyState === 'loading') addEventListener('DOMContentLoaded', boot); else boot();
window.vmLook = () => { if (Theme.modeOf(state.settings) !== document.documentElement.dataset.mode) { Theme.apply(state.settings); Nav.refresh(); } }; // the system switched between light and dark
window.vmGo = where => { if (where === 'practice') { const d = agenda().due; if (d.length) startPractice(d.map(v => v.id)); else Nav.tab('home'); } if (where === 'add') Nav.tab('add'); };
