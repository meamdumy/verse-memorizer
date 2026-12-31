# Verse Memorizer 5

One app for phone, desktop and Android, built from the code in `src/`.

| Folder | What's in it |
|---|---|
| `src/js/` | `core.js` the plan, streaks, references and saved state. `bible.js` the text and phrase search. `theme.js` color. `initials.js` the painted letters. `ui.js` moving between pages. `practice.js`, `screens.js`, `main.js` the app itself. `host.js` everything the device does for us. |
| `src/css/` | `base.css` layout, `parts.css` controls, `screens.css` each screen |
| `src/ideas.json` | The suggested verses on the Add screen |
| `android/` | The Android shell: reminders, back gesture, speech, files |
| `test/`, `tools/` | Tests, and the scripts below |
| `dist/` | What you ship: the page, its offline worker and icons, and the APK |

## Commands

Everything runs on plain Node 22 or newer. There is nothing to install.

```
node tools/build.js          build dist/VerseMemorizer.html
node tools/apk.js            build and sign dist/VerseMemorizer.apk (needs a JDK and the Android SDK)
node --test test/unit        the plan, words, references, saved state, contrast
node test/e2e.js             the real app in Chrome: taps, swipes, typing, every screen at five sizes
node test/monkey.js          thousands of random taps, looking for anything that breaks
node test/web.js             installing, working offline, and Firefox
node test/device.js screen   on a connected emulator or phone (also: upgrade keyboard remind files reboot)
node tools/motion.js         film and time every animation
node tools/shots.js          pictures of every screen
node tools/perf.js           launch time and memory
```

The device checks need the debug build: `node tools/apk.js --debug`.

## Worth knowing

- **Progress is never migrated away.** It stays under the same key (`vm_state_v1`) and Android package as version 4, so updating keeps it. Don't change the page's name inside the APK: saved progress belongs to that address.
- **The signing key is public.** `mobile/android/vm.keystore` and its password are in this repository, as they have been since version 2. Anyone could sign an update your phone would accept, so only install APKs you built or downloaded from this repository. A private key would fix that, but switching means uninstalling once, so save a backup first. `tools/apk.js` signs with that file, so keep it if you ever delete the old `mobile` folder.
- **The Bible text** comes from `../web/bible-data.js`. The build checks it and repairs a few known glitches, such as stray markup in Habakkuk 3:19.
