# 📖 Verse Memorizer

Memorize Bible verses with gentle, daily spaced repetition — using the **Berean Standard Bible (BSB)** and the **World English Bible (WEB)**. Ships as **two builds**:

1. **`web/`** — an HTML app that runs in any browser (fully offline; just open `web/index.html`). Installable as a phone app (PWA): open it in Chrome on Android → menu → **Add to Home screen** (or install it from a local server).
2. **`VerseMemorizer.apk`** — a native Android app (built with `android/` + `tools/build_apk.sh`) that wraps the same web app and adds **reliable 7:00 AM daily notifications** via Android alarms.

## How memorization works

| Day | Stage | Words hidden | What you do |
|-----|-------|--------------|-------------|
| 1 | Stage 1 | 0% | Read the verse carefully, tap **“I've studied it”** |
| 2 | Stage 2 | 10% | Fill the blanks — **5 rounds**, each round a different 10% |
| 3 | Stage 3 | 20% | 5 rounds |
| 4 | Stage 4 | 30% | 5 rounds |
| … | … | … | each day +10% hidden, 5 rounds per day |
| 11 | Stage 11 | 100% | Fill the whole verse from memory (5 rounds) |
| 12+ | 🏆 Done | 100% | **Daily review**: type the whole verse once a day, together with any verses still in progress |

- One stage per day (your memory needs sleep). Finishing a stage early just means “done for today” — the next stage unlocks tomorrow.
- **Multiple verses**: add as many as you like; **“Today's practice”** always shows everything due.
- **Dark/light mode**: Settings → Appearance → System/Light/Dark. The default follows your system theme.
- **Browse the Bible**: read any chapter/verse in either translation, and tap the **+** button to add it to your memorization list.
- All progress is stored locally on your device. No account, no internet needed.

## Daily reminder (7 AM)

- **Android app**: reminders are **ON by default at 7:00 AM** (allow the notification prompt). Settings → *Remind me every day* → pick the time. The app schedules a real alarm; notifications fire even when the app is closed. If a reminder is missed (phone off), it fires the next time you open the app.
- **Web/PWA build**: reminders are on by default too. Browsers can't always wake up on their own, so tap **Allow** on the Settings screen (or keep the app open at the reminder time); otherwise it reminds you the next time you open it (catch-up).

## Running / building

### HTML app
Just open `web/index.html` in a browser (double-click works — all data is embedded in `web/bible-data.js`). For PWA features (install + service worker) serve the folder, e.g.:

```bash
cd web && python -m http.server 8080
# open http://localhost:8080 on your phone/PC, then "Install app"
```

### Android app
Install `VerseMemorizer.apk` on any Android phone (allow "install from this source" if prompted).
The Android back button walks the app's own screen stack (practice → verses → home) and only exits the app from the home screen.

This build ships with WebView debugging on (`setWebContentsDebuggingEnabled(true)` in `MainActivity.java`) so `chrome://inspect` and CDP work out of the box; delete that line and rebuild if you want it off in a released build.

To rebuild the APK (needs Android SDK build-tools 36 + a JDK, no Gradle):

```bash
bash tools/make_icons.py        # regenerate icons (Python + Pillow)
python tools/make_bible_data.py # regenerate web/bible-data.js from raw/*.json
bash tools/build_apk.sh         # -> VerseMemorizer.apk
```

## Bible data, icons & licensing

- **BSB** — Berean Standard Bible (public domain), from the `thiagobodruk/bible` dataset.
- **WEB** — World English Bible (public domain), fetched from `bible-api.com`.
- **Icons** — Material Symbols (Google Fonts), Apache License 2.0. The UI uses inline SVG vectors from the filled style, extracted from https://fonts.google.com/icons.
- Raw sources live in `raw/`; the generated data pack is `web/bible-data.js` (~8 MB, both translations, whole Bible, 31,100+ verses each).

## Project structure

```
web/            HTML app + PWA files + icons (source of truth for both builds)
android/        Native Android shell (WebView + alarm-based reminders)
tools/          Icon generator, data-pack generator, APK build scripts
raw/            Raw BSB/WEB JSON downloads
VerseMemorizer.apk   Ready-to-install Android build
```