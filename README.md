# Verse Memorizer

Memorize Bible verses with gentle daily spaced repetition. **Offline-first, no account,
no network** — all progress lives on the device under a single localStorage key.
Ships as a single self-contained HTML file (desktop + mobile) and an Android APK.

- Translations: **BSB & WEB** (public domain), 31,102 verses each, 66 books, embedded in the app.
- Method: 11 stages × 5 rounds/day, one stage per day. Day 1 you just study the verse;
  days 2–11 hide 10% more each day; day 12+ is daily full-verse review.
- Design language "Vesper" (v3.0, desktop + mobile): dusk-indigo accent + candlelight
  brass on warm paper (light) / charcoal-indigo (dark / true-black AMOLED), serif
  scripture with a brass rubric rule signature.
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
node tools/test.js           # 357-assertion headless unit suite (VMCore contract)
node tools/browser_smoke.js  # CDP end-to-end flows in headless Chrome (95 checks)
node tools/http_check.js     # PWA over http(s): SW + manifest checks
node tools/anim_check.js     # frame-by-frame animation audit (19 checks, writes frames)
node tools/shots.js          # review screenshots
```

Desktop animation review artifacts: `desktop/tools/anim-shots/` (scrubbed frames per
motion moment, produced by `anim_check.js`) and `desktop/tools/anim-reels/` (looping
GIFs + tiled contact sheets assembled from those frames with ffmpeg). Every animation
is captured by pausing its live Web Animations object and stepping `currentTime`
across its full duration, so the recordings are deterministic, not screencast-rate
dependent.

`mobile/` additionally:

```
npm run apk        # build dist/VerseMemorizer.apk (needs JDK + Android SDK build-tools 36.1)
npm run apk:check  # install on a booted emulator, run 37 on-device assertions, capture screenshots
node tools/anim_check.js  # mobile frame-by-frame animation audit (390×844, 16 checks)
node tools/make_reels.js  # assemble mobile/tools/anim-reels GIFs + contact sheets
```

The APK is a thin offline WebView shell around the same single-file app: hardware back
routes through WebView history (so the leave-practice confirm keeps working), and the
app's theme color is mirrored onto the native status bar. Signed with `android/vm.keystore`
(self-signed, fine for sideloading).

## Quality gates

- Desktop: 357 unit + 95 browser + 19 animation + 7 PWA-http checks — green.
  The animation gate scrubs every motion moment (screen transitions, toast/modal/
  palette in **and** out, wrong-answer shake, staggered round-dot entrances,
  progress-bar fill, focus ring, streak pop, theme crossfade, hover/press states)
  and verifies the `prefers-reduced-motion` guard collapses durations, zeroes
  stagger delays, keeps dots visible and preserves the current-dot emphasis.
- Mobile: 357 unit + 98 browser (390×844 touch emulation, incl. a hit-tested
  swipe matrix: every tab swipes back and forth at neutral and form-control
  heights, plus dynamic pager mid-drag with screens-only finger tracking,
  reactive tab-highlight pill (instant snap, highlight stays on the source
  tab mid-drag and reacts at release before the screens settle), back
  routing, AMOLED assertions) + 16 animation (tab slides in/out, toast in/out,
  bottom-sheet in/out, staggered round dots, wrong-answer shake, progress-bar
  entrance + live width transition, gated streak pop, theme crossfade, focus
  ring, reduced-motion guard) + 7 PWA-http — green.
- APK: 37 on-device checks (first-run flow, dynamic pager swipe with
  finger-following screens, reactive highlight that snaps at commit,
  back routing
  sub-screen→Home and Settings→previous-page, stacked settings rows, no
  horizontal overflow, per-tab swipe matrix through the real WebView input
  pipeline, theme/status-bar sync incl. AMOLED true black, localStorage
  persistence, zero console errors) — green on the v2.2.2 assets. The v3.0
  APK (version-code 7) carries the verified single-file build through the same
  unchanged shell; on-device re-verification is pending until an emulator is
  available (none in this environment).
- Both UI builds and the APK went through a 1–10 scoring loop (beauty, intuitiveness,
  functionality, optimization, personalization, animations) to all-10s.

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