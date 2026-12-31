/* Everything the device does for us: reminders, speech, vibration, files.
   Inside the Android app these go through the VMHost bridge; in a browser
   they use what the browser offers. */
const Host = (() => {
  const app = window.VMHost || null;
  const call = (name, ...args) => { try { return app?.[name]?.(...args); } catch { return undefined; } };

  // ---------------------------------------------------------------- vibration
  const BUZZ = { tick: 8, no: [14, 50, 14], win: [10, 70, 16, 70, 24] };
  function buzz(kind) {
    if (!state.settings.haptics) return;
    if (app) call('haptic', kind); else try { navigator.vibrate?.(BUZZ[kind]); } catch { /* not allowed yet */ }
  }

  // ---------------------------------------------------------------- reading aloud
  const synth = window.speechSynthesis;
  const canSpeak = () => (app ? call('canSpeak') !== false : !!synth);
  let speaking = false;
  function spoken() { speaking = false; document.querySelectorAll('[data-listen]').forEach(b => b.setAttribute('aria-pressed', 'false')); }
  function speak(text) {
    if (speaking) { if (app) call('hush'); else synth.cancel(); return spoken(); }
    speaking = true;
    document.querySelectorAll('[data-listen]').forEach(b => b.setAttribute('aria-pressed', 'true'));
    if (app) return call('speak', text);
    const u = new SpeechSynthesisUtterance(text);
    u.rate = 0.88;
    u.lang = 'en-US';
    u.onend = u.onerror = spoken;
    synth.cancel();
    synth.speak(u);
  }
  function hush() { if (speaking) speak(''); }
  window.vmSpoken = failed => { spoken(); if (failed === true) toast('This device has no voice installed for reading aloud.'); };

  // ---------------------------------------------------------------- files and sharing
  function saveFile(name, text) {
    if (app?.saveFile) return call('saveFile', name, text);
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
    toast('Backup saved to your downloads.');
  }
  window.vmSaved = ok => toast(ok ? 'Backup saved.' : 'The backup wasn’t saved.');
  async function copy(text, done = 'Copied.') {
    try {
      if (app?.copy) call('copy', text); else await navigator.clipboard.writeText(text);
      toast(done);
      return true;
    } catch {
      Sheet.open(html`<h2>Copy this</h2><p>This browser doesn’t let apps copy for you. Select the text and copy it.</p><textarea class="box" rows="8" readonly autofocus>${text}</textarea><div class="actions"><button class="btn main" data-do="closeSheet">Done</button></div>`);
      $('textarea', Sheet.now.el).select();
      return false;
    }
  }
  function share(text) {
    if (app?.share) return call('share', text);
    if (navigator.share) return navigator.share({ text }).catch(() => {});
    return copy(text, 'Verse copied.');
  }

  // ---------------------------------------------------------------- reminders
  /** granted, denied, default (not asked yet) or none (can't do it here) */
  function permission() {
    if (app) return call('notifyState') || 'none';
    try { return typeof Notification === 'undefined' ? 'none' : Notification.permission; } catch { return 'none'; }
  }
  function ask() {
    if (app) return call('askNotify');
    Promise.resolve(Notification.requestPermission()).then(window.vmPermission, () => {});
  }
  window.vmPermission = result => {
    if (result === 'granted') toast(`You’ll be reminded at ${clock()}.`);
    else if (result === 'denied') toast('Reminders are blocked. You can allow them in your device’s settings.');
    sync();
    if (Nav.here().name === 'settings') Nav.refresh();
  };
  const clock = (h = state.settings.notifHour, m = state.settings.notifMin) => new Date(2020, 0, 1, h, m).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });

  function wording(due) {
    const first = due[0];
    if (due.length === 1) return `${Bible.name(first)} is ready for you.`;
    return `${Bible.name(first)} and ${plural(due.length - 1, 'more verse')} ready for you.`;
  }

  /** Hand the Android shell what it needs to remind you without opening the app. */
  let last = '', timer;
  function sync() {
    if (!app) return;
    call('keep', JSON.stringify(state));
    clearTimeout(timer);
    timer = setTimeout(() => {
      const s = state.settings, t = today(), days = {};
      for (let i = 0; i < 21; i++) {
        const d = Core.addDays(t, i), due = verses().filter(v => Core.dueOn(v, d));
        if (due.length) days[d] = wording(due);
      }
      const plan = JSON.stringify({ on: s.notifEnabled, hour: s.notifHour, minute: s.notifMin, nudge: s.nudge, practiced: s.lastPracticeDay || '', days });
      if (plan !== last) { last = plan; call('setReminder', plan); }
    }, 250);
  }

  /** In a browser, a reminder can only fire while the page is open somewhere. */
  async function check() {
    const s = state.settings, now = new Date(), t = today();
    if (app || !s.notifEnabled || permission() !== 'granted' || s.lastNotifiedDate === t || s.lastPracticeDay === t) return;
    if (now.getHours() * 60 + now.getMinutes() < s.notifHour * 60 + s.notifMin) return;
    const due = verses().filter(v => Core.dueOn(v, t));
    if (!due.length) return;
    s.lastNotifiedDate = t;
    save();
    if (!document.hidden) return; // already looking at it
    const opts = { body: wording(due), tag: 'verses', icon: 'icons/icon-192.png' };
    try {
      const reg = await navigator.serviceWorker?.getRegistration();
      if (reg) await reg.showNotification('Time for your verses', opts);
      else new Notification('Time for your verses', opts).onclick = () => window.focus();
    } catch { /* blocked */ }
  }

  function offline() {
    if (app || !/^https?:$/.test(location.protocol)) return;
    const link = document.createElement('link');
    link.rel = 'manifest';
    link.href = 'manifest.webmanifest';
    document.head.append(link);
    navigator.serviceWorker?.register('sw.js').then(reg => {
      reg.addEventListener('updatefound', () => {
        const next = reg.installing;
        next?.addEventListener('statechange', () => {
          if (next.state === 'installed' && navigator.serviceWorker.controller) toast('A new version is ready.', { undo: () => location.reload(), label: 'Reload', stay: 12000 });
        });
      });
    }).catch(() => { /* still works, just not offline */ });
  }

  return { app: !!app, version: app ? call('version') : null, buzz, speak, hush, canSpeak, saveFile, copy, share, permission, ask, openNotifySettings: () => call('openNotifySettings'), hasWallpaper: () => /^#/.test(call('wallpaper') || ''), clock, sync, check, offline, get speaking() { return speaking; } };
})();
