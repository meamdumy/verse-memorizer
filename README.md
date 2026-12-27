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
| `mobile/`   | Thumb-first mobile rebuild: bottom tab bar, bottom sheets, safe areas, immersive practice |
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
npm run apk:check  # install on a booted emulator, run 20 on-device assertions, capture screenshots
```

The APK is a thin offline WebView shell around the same single-file app: hardware back
routes through WebView history (so the leave-practice confirm keeps working), and the
app's theme color is mirrored onto the native status bar. Signed with `android/vm.keystore`
(self-signed, fine for sideloading).

## Quality gates

- Desktop: 328 unit + 56 browser + 7 PWA-http checks — green.
- Mobile: 328 unit + 66 browser (390×844 touch emulation) + 7 PWA-http — green.
- APK: 20 on-device checks (first-run flow, stacked settings rows, no horizontal overflow,
  theme/status-bar sync, localStorage persistence, zero console errors) — green.
- Both UI builds and the APK went through a 1–10 scoring loop (beauty, intuitiveness,
  functionality, optimization, personalization) to all-10s.

## History

v1.0–v1.6 were the original single-UI PWA (see git log). v2.0 is the Scriptorium rebuild
split into desktop + mobile, with the Android APK.