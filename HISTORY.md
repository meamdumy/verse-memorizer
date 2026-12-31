# History

## 5.0.1

- The highlight in the bottom bar is centered on its icon and no longer touches the label.
- The gold book icon from version 4 is back.

## 5.0.0

Rewritten as one app for phone, desktop and Android. Progress from version 4 carries over.

**Fixed**
- Right answers are no longer marked wrong. In about 1,500 BSB and 1,350 WEB verses, version 4 wanted punctuation typed inside a blank.
- Android reminders work again, on time and with the app closed. The version 2 to 4 apps showed the switch but had no reminder code.
- The app notices a new day when it's left open overnight.
- A streak that has ended is no longer shown as still going. Days you skip on purpose, or with nothing due, don't end one.
- Back returns to where you came from.
- Opening yesterday's finished verse starts today's step instead of repeating yesterday's.
- 23 verses with loose dashes could produce a round that was impossible to finish.
- Habakkuk 3:19 no longer shows formatting codes.
- A damaged save falls back to the last good copy instead of starting over.

**New**
- Each word is checked as you finish it. Leaving in the middle of a round saves your place.
- Answer by typing, by first letters, or by tapping words.
- Search the whole Bible by words you remember.
- Learn several verses together as one passage.
- Every verse has its own painted initial, which fills in as you learn and turns gold when you know it.
- Eight color choices including your wallpaper's, four themes, three typefaces and four sizes.
- Choose your pace, rounds a day, daily or spaced-out reviews, and how strict spelling is.
- Collections, notes, a practice calendar, milestones, and reading aloud.
- Back up to a file. Skipping, deleting, starting over and restoring can all be undone.

**Changed**
- The engine (dates, words, the daily plan, streaks, references, saved progress) is written in Blood and runs as WebAssembly. The screens are still JavaScript.
- Less than half the download, and a tenth of the memory at launch. The text of each book is unpacked only when it's needed.

---

*Everything below is the project's earlier history, kept as it was written.*

v1.0–v1.6 were the original single-UI PWA (see git log). v2.0 is the Scriptorium rebuild
split into desktop + mobile, with the Android APK. v2.1 (mobile): Home tab leftmost,
Add/Browse merged into one tab, sliding tab transitions with horizontal swipe, and a
monochrome adaptive-icon layer for Android 13+ themed (two-tone) icons. v2.1.1 fixes
tab swipes: gestures starting on form controls (the Add tab's search/pickers) and in
the empty area below short screens are now handled, so every tab swipes back and forth.
v2.2.0 (mobile): dynamic pager swipe — screens and the tab-highlight pill follow the
finger in real time and the pager completes or springs back on release; the highlight
pill slides reactively to every tab transfer; the Android back gesture returns to Home
(Settings instead pops back to the page it was opened from); and a true-black AMOLED
theme option is mirrored onto the native status bar. v2.2.1 (mobile): the tab
transition highlight is fully reactive — per-tab highlight intensity is a
registered CSS custom property mixed into the label/icon color, driven on the
pill's timeline: raw finger progress during pager drags and the pill's .3s
transition on taps, commits, and spring-backs, so highlight and pill move as
one gesture (with a color-mix-less fallback and reduced-motion instant cuts).
v2.2.2 (mobile): the highlight is reactive, not dynamic — the pill and the
per-tab label/icon color snap instantly to the active tab the moment tab
state changes (no glide, no crossfade, nothing trailing the transfer), while
the screens keep the finger-tracking pager motion. Mid-drag the highlight
deliberately stays on the source tab; it snaps to the destination at release,
before the screens finish settling.

v3.0 (desktop): the "Vesper" redesign — desktop-native shell (static sidebar +
topbar, master-detail My Verses, command palette, keyboard shortcuts, streaks
with milestone countdowns, Resting-today and Tomorrow panels that surface each
verse's schedule). Full motion system: eased entrances for screens, toasts,
modals, palette, round dots and progress bars; matching exits for toast/modal/
palette; press/hover/focus feedback; a 300 ms theme crossfade; and a complete
prefers-reduced-motion path. Every motion moment is verified frame-by-frame by
tools/anim_check.js and recorded as looping GIFs (tools/anim-reels). Gates:
357 unit + 95 browser + 19 animation + 7 PWA-http, all green; the UI went
through the 1–10 scoring loop (beauty, intuitiveness, functionality,
optimization, personalization, animations) to all-10s.

v3.0 (mobile): the same "Vesper" redesign ported onto the thumb-first shell —
dusk-indigo + candlelight brass on paper/charcoal/AMOLED, brass rubric rule on
every scripture card, streak card with milestone countdowns (pop reserved for
real streak changes), Resting-today section and Tomorrow panel on the locked
screen, greeting + full date line on Home, and the full desktop motion system
(direction-aware tab slides, bottom-sheet entrances and exits, toast exits,
staggered round dots, progress-bar entrance + live transitions, focus ring,
theme crossfade, streak pop) with the same reduced-motion guarantees. The
ambient background moved from `background-attachment: fixed` to a fixed
compositor layer so scrolling never repaints the page. Verified by
mobile/tools/anim_check.js (16 frame-scrubbed checks at 390×844) and recorded
as looping GIFs + contact sheets in mobile/tools/anim-reels. Gates: 357 unit +
98 browser + 16 animation + 7 PWA-http, all green; the UI went through the
1–10 scoring loop to all-10s.

v3.1 (mobile): the stretch/letterbox fix and a complete back system. The
WebView window now runs edge-to-edge with transparent system bars (the page
paints behind them); because WebView's `env(safe-area-inset-*)` reports 0 on
device, the shell computes the real insets and feeds them to the page through
`--sat`/`--sab` custom properties. `adjustResize` does not mix with
edge-to-edge on API 30+, so the shell shrinks the window above the keyboard —
the viewport follows, the focused field stays visible and the bottom bar rides
the keys. The tab highlight gained its animated beat: raw mid-drag (it is the
state, never the finger), eased on the committed change, in step with the
screen slide. Back now behaves like stock Android: every forward push and back
path slides direction-aware, hardware/gesture back walks the stack, settings
returns to its origin, root back exits, and the system predictive-back API is
opted in (API 33+). Also fixed: the AMOLED theme reverted to System on restart
(persistence whitelist), AMOLED status-bar icons were dark-on-black (luminance-
chosen icon brightness now), and a pre-paint theme script kills the light flash
for dark/AMOLED users. Gates: 358 unit + 101 browser + 18 animation + 7
PWA-http + 48 on-device, all green; verified on an android-34 emulator.

v4.0 (desktop + mobile): the "Sanguine" redesign — blood-crimson accent with a
gold-leaf secondary on parchment / oxblood / true-black, rubricated scripture
rule, streaks as lifeblood, rust/moss success-failure semantics. A second
palette, "Lapis" (ultramarine on paper, midnight vault in dark/AMOLED,
gold-leaf kept), is a runtime dimension orthogonal to theme mode
(system/light/dark/AMOLED): a settings Palette row, palette commands and a
help step make it discoverable; icons, manifest and theme-color meta repaint
with the palette, and a pre-paint script restores both choices before first
paint. Settings grew a Backup section: export copies a versioned JSON
envelope of the whole state to the clipboard; import validates a pasted
backup (envelope or raw state, sanitized through the same path as loadState),
announces what it will replace, and re-applies theme/palette/icons live —
clipboard + paste only, no file chooser or bridge, so the PWA and the WebView
APK behave identically. All test harnesses were ported from headless Chrome
to Firefox via tools/fx.js, a CDP-shaped shim over playwright-core (real Touch/TouchEvent
constructors dispatched at elementFromPoint with hit-testing preserved, real
key events so :focus-visible engages, media emulation that rebuilds the
context and carries app state across; standard scrollbar properties added
because Firefox ignores ::-webkit-scrollbar). Interactive site verification
runs through Lightpanda. The Android launcher icon was fixed en route: the
v2.0-era foreground had shipped as an opaque white square that hid the oxblood
adaptive background layer — it is now a full-bleed Sanguine gradient rendered
by the same Firefox pipeline (Firefox's playwright driver has no
omitBackground, so the foreground carries its own background). Gates: 360
unit + 108 browser + 19 animation + 7 PWA-http (desktop), 361 + 112 + 18 + 7
(mobile), all green on Firefox; APK rebuilt at version-code 9 / 4.0.0.

v4.0.1 (desktop + mobile): two robustness fixes, found by interactive
verification on a second engine after v4.0.0 shipped. A hand-edited backup
that keeps the `bsb:john:3:16` key but drops the coordinates from a verse
record now imports — the importer reads the coordinates back from the key —
instead of failing with "every verse was unreadable"; records carrying their
own coordinates are untouched and unparseable keys still fail loudly. And
the modal teardown timer is now conditional on its close still being the
current one: answering "Keep what's here" to the restore confirmation
re-opens the import sheet with the pasted text, and the confirm's
exit-animation teardown no longer wipes the reopened sheet on mobile
(desktop was already protected by openModal's clearTimeout; the guard makes
both builds uniform). A real-device recording then caught three more UI
flaws, all fixed: the WebView's square tap-highlight on icon buttons
(transparent globally now, replaced by a designed crimson press beat),
ghosted double-vision mid tab-slide (the crossfade replaced by opaque
panels passing over each other), and rubber-band overscroll stretch
(contained on the page and on the inner verse list). The APK identity
moves with the release — version-code 10 / version-name 4.0.1 — and so do
the package versions and the on-screen About line, which the on-device
tripwire now pins. Gates: 394
unit + 122 browser + 19 animation + 7 PWA-http (desktop), 395 + 126 + 18 + 7
(mobile), 62 on-device re-verified with zero console errors; Lightpanda
confirms the confirm-cancel path on both builds.

v4.0.2 (desktop + mobile): release-consistency pass. The three flaws
reported from a real device — the OEM tap-highlight square on pressed
icon buttons, ghosted double-vision mid tab-slide, and rubber-band
overscroll stretch — are locked by five live CSSOM probes in the mobile
smoke suite (transparent tap highlight, opacity-free slide keyframes,
contained overscroll, pushed-page bar recession and its restoration), so
a regression can never ship silently again. Version identity moves to
4.0.2 everywhere: package versions, the desktop About line, APK
version-code 11 / version-name 4.0.2, tripwire pinned to it. Gates: 394
unit + 122 browser + 19 animation + 7 PWA-http (desktop), 395 + 131 + 18
+ 7 (mobile), 62 on-device with zero console errors.
