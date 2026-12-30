# Verse Memorizer

Memorize Bible verses with gentle daily spaced repetition. **Offline-first, no account,
no network** — all progress lives on the device under a single localStorage key, and
Settings → Backup exports/imports that state as portable JSON (clipboard-based, so it
works identically in the browser PWA and the WebView APK).
Ships as a single self-contained HTML file (desktop + mobile) and an Android APK.

- Translations: **BSB & WEB** (public domain), 31,102 verses each, 66 books, embedded in the app.
- Method: 11 stages × 5 rounds/day, one stage per day. Day 1 you just study the verse;
  days 2–11 hide 10% more each day; day 12+ is daily full-verse review.
- Design language "Sanguine" (v4.0, desktop + mobile): blood-crimson accent +
  gold-leaf secondary on warm parchment (light) / oxblood charcoal (dark /
  true-black AMOLED), serif scripture with a rubricated rule signature; streaks
  rendered as lifeblood. A second palette, "Lapis" (ultramarine on paper /
  midnight vault, gold-leaf kept), is a runtime dimension orthogonal to the
  theme mode — icons, manifest and theme-color meta follow it.
  Desktop-native shell: static sidebar + topbar, master-detail My Verses, command
  palette (Ctrl/Cmd+K), keyboard shortcuts (T/V/A/B/S/H, `/`, `?`, Esc).
  Mobile-native shell: thumb-first bottom tabs, direction-aware pager swipe,
  bottom sheets, safe areas — same language, same motion system, streaks with
  milestone countdowns on both.

## Repository layout

| Path        | What it is |
|-------------|------------|
| `web/`      | Data pack (`bible-data.js`, 8 MB) + the original v1.x single-file PWA |
| `desktop/`  | Desktop-first rebuild (Vesper UI v3.0), single-file `dist/VerseMemorizer.html` |
| `mobile/`   | Thumb-first mobile rebuild (Vesper v3.0): bottom tab bar (Home · Today · Verses · Add), direction-aware tab slides + horizontal swipe, bottom sheets, safe areas, immersive practice, streaks |
| `mobile/android/` | Android wrapper (WebView shell, adaptive icon, status-bar bridge) + APK build script |
| `megaprompt.md` | The governing spec both builds were verified against |
| `raw/`      | Scrape/verification scripts for the data pack |

## Builds

Each of `desktop/` and `mobile/` is standalone:

```
node tools/build.js          # assemble dist/VerseMemorizer.html (data + core + UI)
node tools/test.js           # headless unit suite, VMCore contract (387 desktop / 388 mobile)
node tools/browser_smoke.js  # end-to-end flows in headless Firefox (120 desktop / 124 mobile)
node tools/http_check.js     # PWA over http(s): SW + manifest checks
node tools/anim_check.js     # frame-by-frame animation audit (19/18 checks, writes frames)
node tools/shots.js          # review screenshots (both palettes × all theme modes)
```

Each build also wraps these as npm scripts: `npm run verify` runs the whole
gate chain (build → unit → browser → animation → PWA-http), and every gate has
its own script (`test`, `smoke`, `anim`, `http`, `shots`). `mobile/` adds
`npm run apk` (the Android wrapper build; `android/make_apk.sh` on
Linux/macOS, `make_apk.ps1` by hand on Windows) and `npm run apk:check`.

Every harness drives Firefox (playwright-core) through `tools/fx.js`, a
CDP-shaped shim that keeps the harness test bodies engine-agnostic (real
Touch/TouchEvent constructors dispatched at `elementFromPoint`, real key
events, media emulation with app-state carry-over). Chrome was retired in
v4.0. Interactive site verification additionally runs through Lightpanda.

Desktop animation review artifacts: `desktop/tools/anim-shots/` (scrubbed frames per
motion moment, produced by `anim_check.js`) and `desktop/tools/anim-reels/` (looping
GIFs + tiled contact sheets assembled from those frames with ffmpeg). Every animation
is captured by pausing its live Web Animations object and stepping `currentTime`
across its full duration, so the recordings are deterministic, not screencast-rate
dependent.

`mobile/` additionally:

```
npm run apk        # build dist/VerseMemorizer.apk (needs JDK + Android SDK build-tools 36.1)
npm run apk:check  # install on a booted emulator, run 62 on-device assertions, capture screenshots
node tools/anim_check.js  # mobile frame-by-frame animation audit (390×844, 18 checks)
node tools/make_reels.js  # assemble mobile/tools/anim-reels GIFs + contact sheets
```

The APK is a thin offline WebView shell around the same single-file app: it runs
edge-to-edge (transparent system bars — the page paints behind them and consumes
the shell-computed safe-area insets, because WebView's own `env()` reports 0) and
handles the keyboard without resizing the window (`adjustResize` does not mix
with edge-to-edge on API 30+, and a resize reallocates the render surface, which
a software-rendered guest hates): the shell pushes the keyboard height as an
`--ime` inset, the page's chrome rides above the keys and the focused field is
centred in the visible area. Hardware/gesture back routes through WebView
history with the system predictive-back API opted in (API 33+), so the
leave-practice confirm keeps working. Signed with `android/vm.keystore`
(self-signed, fine for sideloading).

## Quality gates

- Desktop: 394 unit + 122 browser + 19 animation + 7 PWA-http checks — green
  (all on Firefox since v4.0).
  The animation gate scrubs every motion moment (screen transitions, toast/modal/
  palette in **and** out, wrong-answer shake, staggered round-dot entrances,
  progress-bar fill, focus ring, streak pop, theme crossfade, hover/press states)
  and verifies the `prefers-reduced-motion` guard collapses durations, zeroes
  stagger delays, keeps dots visible and preserves the current-dot emphasis.
- Mobile: 395 unit + 131 browser (390×844 touch emulation on Firefox, incl. a hit-tested
  swipe matrix: every tab swipes back and forth at neutral and form-control
  heights, plus dynamic pager mid-drag with screens-only finger tracking,
  the one-beat tab-highlight glide (raw mid-drag, eased on the committed
  change), back routing, AMOLED assertions) + 18 animation (tab slides in/out
  with the highlight glide, toast in/out, bottom-sheet in/out, staggered round
  dots, wrong-answer shake, progress-bar entrance + live width transition,
  gated streak pop, theme crossfade, focus ring, reduced-motion guard) + 7
  PWA-http — green.
- APK: 62 on-device checks on an Android 34 emulator (first-run flow,
  edge-to-edge canvas with the safe-area insets consumed by the page, keyboard
  lift above the IME with the bottom bar riding the keys, dynamic pager swipe
  with finger-following screens and the highlight gliding at commit, hardware/
  gesture back routing incl. root-exit, sub-screen→Home and Settings→previous-
  page slides, stacked settings rows, no horizontal overflow, per-tab swipe
  matrix through the real WebView input pipeline, theme/status-bar sync incl.
  AMOLED true black, the Lapis palette flip and its status-bar meta, the
  versionCode/versionName identity tripwire, backup export/import round-trip,
  localStorage persistence incl. the AMOLED theme, zero
  console errors) — the first 48 are green on the v3.1 assets (version-code 8,
  versionName 3.1.0); the full 62 are green on the v4.0 assets (version-code
  9 / 4.0.0 — Sanguine + Lapis, fixed launcher icon, backup UI), both verified
  on a headless pixel_5 / android-34 emulator. The on-device gates run with
  guest-side rendering (`VM_EMU_GPU=off`) because a resource-pressured host
  can stall the software-GL path mid-suite; `npm run apk:check` self-heals —
  any device/app death revives the emulator and re-runs the deterministic
  suite, up to three attempts.
- Both UI builds and the APK went through a 1–10 scoring loop (beauty, intuitiveness,
  functionality, optimization, personalization, animations) to all-10s; the
  v4.0 Sanguine/Lapis work went through further passes on the same protocol.

## History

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