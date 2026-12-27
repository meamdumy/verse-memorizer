# Verse Memorizer

Memorize Bible verses with gentle daily spaced repetition. **Offline-first, no account,
no network** — all progress lives on the device under a single localStorage key.
Ships as a single self-contained HTML file (desktop + mobile) and an Android APK.

- Translations: **BSB & WEB** (public domain), 31,102 verses each, 66 books, embedded in the app.
- Method: 11 stages × 5 rounds/day, one stage per day. Day 1 you just study the verse;
  days 2–11 hide 10% more each day; day 12+ is daily full-verse review.
- Design language "Scriptorium": warm parchment light / deep-indigo dark, serif scripture, gold accents.

## Repository layout

| Path        | What it is |
|-------------|------------|
| `web/`      | Data pack (`bible-data.js`, 8 MB) + the original v1.x single-file PWA |
| `desktop/`  | Desktop-first rebuild (Scriptorium UI), single-file `dist/VerseMemorizer.html` |
| `mobile/`   | Thumb-first mobile rebuild: bottom tab bar (Home · Today · Verses · Add), direction-aware tab slides + horizontal swipe, bottom sheets, safe areas, immersive practice |
| `mobile/android/` | Android wrapper (WebView shell, adaptive icon, status-bar bridge) + APK build script |
| `megaprompt.md` | The governing spec both builds were verified against |
| `raw/`      | Scrape/verification scripts for the data pack |

## Builds

Each of `desktop/` and `mobile/` is standalone:

```
node tools/build.js          # assemble dist/VerseMemorizer.html (data + core + UI)
node tools/test.js           # 328-assertion headless unit suite (VMCore contract)
node tools/browser_smoke.js  # CDP end-to-end flows in headless Chrome
node tools/http_check.js     # PWA over http(s): SW + manifest checks
node tools/shots.js          # review screenshots
```

`mobile/` additionally:

```
npm run apk        # build dist/VerseMemorizer.apk (needs JDK + Android SDK build-tools 36.1)
npm run apk:check  # install on a booted emulator, run 37 on-device assertions, capture screenshots
```

The APK is a thin offline WebView shell around the same single-file app: hardware back
routes through WebView history (so the leave-practice confirm keeps working), and the
app's theme color is mirrored onto the native status bar. Signed with `android/vm.keystore`
(self-signed, fine for sideloading).

## Quality gates

- Desktop: 328 unit + 56 browser + 7 PWA-http checks — green.
- Mobile: 328 unit + 93 browser (390×844 touch emulation, incl. a hit-tested
  swipe matrix: every tab swipes back and forth at neutral and form-control
  heights, plus dynamic pager mid-drag with screens-only finger tracking,
  reactive tab-highlight pill (instant snap, highlight stays on the source
  tab mid-drag and reacts at release before the screens settle), back
  routing, and AMOLED assertions) + 7 PWA-http — green.
- APK: 37 on-device checks (first-run flow, dynamic pager swipe with
  finger-following screens, reactive highlight that snaps at commit,
  back routing
  sub-screen→Home and Settings→previous-page, stacked settings rows, no
  horizontal overflow, per-tab swipe matrix through the real WebView input
  pipeline, theme/status-bar sync incl. AMOLED true black, localStorage
  persistence, zero console errors) — green.
- Both UI builds and the APK went through a 1–10 scoring loop (beauty, intuitiveness,
  functionality, optimization, personalization) to all-10s.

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