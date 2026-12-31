# Verse Memorizer

Learn Bible verses by heart, a few words a day. Read a verse today; from tomorrow a few more words go missing each day, and you fill them in until you don't need the page.

Works offline on phones and computers. No account, no ads, no tracking: everything stays on your device. Includes the full Berean Standard Bible and World English Bible, both in the public domain.

## Get it

- **Android:** install [`VerseMemorizer.apk`](VerseMemorizer.apk). It updates version 4 in place and keeps your progress.
- **Computer:** download [`app/dist/VerseMemorizer.html`](app/dist/VerseMemorizer.html) and open it in Chrome, Edge or Firefox. That one file is the whole app.

Save a backup now and then from Settings. It's also how you move your progress between devices.

## How it works

| | |
|---|---|
| **Day 1** | Read the verse. That's all. |
| **Days 2 to 11** | Each day 10% more of the words are hidden, and you fill them in over five short rounds. |
| **After that** | You know it by heart. A quick review keeps it that way. |

Pace, rounds, reviews and how you answer can all be changed in Settings.

## The code

The app lives in [`app/`](app/), and [`app/README.md`](app/README.md) explains how to build and test it. It needs only Node.

| Folder | |
|---|---|
| `app/` | Version 5, the current app |
| `web/bible-data.js` | The Bible text it's built from |
| `raw/`, `tools/` | Scripts that gathered and checked that text |
| `desktop/`, `mobile/`, `android/`, rest of `web/` | Versions 1 to 4, no longer used |

What changed and when: [`HISTORY.md`](HISTORY.md).
