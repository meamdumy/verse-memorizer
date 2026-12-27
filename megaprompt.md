# MEGAPROMPT — Verse Memorizer (functionality only)

> Rebuild the Verse Memorizer app below. This prompt specifies **behavior, logic, data, and features only** — the visual design (palette, typography, layout, iconography, animation) is intentionally unspecified; choose your own design language.

---

## 1. Product summary

Build **Verse Memorizer**: a Bible verse memorization trainer built on gentle, daily spaced repetition. The user adds verses from the full Bible in one of two public-domain translations — **BSB** (Berean Standard Bible) or **WEB** (World English Bible) — then works through an 11-day staged memorization plan per verse, after which the app switches to a once-daily full-verse recall review.

Core properties:

- **Offline-first, no account.** All Bible data is embedded in the app; all progress is stored locally on the device. No network calls are required at any point.
- **A single web app.** It runs entirely offline in a browser (works even from a plain file open), and is installable as a phone app via a web manifest (standalone display, portrait orientation) plus a service worker for offline caching.
- **Multiple verses at once.** The user can add as many verses as they like; a single "Today's practice" screen always shows everything due.
- **Gentle pacing.** Exactly one stage per day. Finishing a stage early means "done for today"; the next stage unlocks tomorrow.

## 2. Bible data

- Embed the **whole Bible** in both translations, as a local data structure (e.g. `window.BIBLE_DATA = { bsb: [...66 books], web: [...66 books] }`).
- Each book has: `abbrev`, `name`, and `chapters` — an array of chapters, each an array of verse strings (index 0 = verse 1).
- **Merged/omitted verses**: a translation may merge or omit a verse (e.g. WEB Luke 17:36), represented as an empty string at its index. Every UI that lists verses must skip empty strings silently.
- A verse's identity is `translation : bookAbbrev : chapter : verse` (e.g. `bsb:john:3:16`). The same verse can be memorized in either translation independently.
- Verse lookup: `verseText(translation, abbrev, chapter, verse)` returns the verse string or `""`; `refLabel(...)` returns a human-readable reference ("Genesis 1:1") and must not throw on an unknown abbreviation (fall back to the abbreviation itself).
- The data file is large (~8 MB for both translations, 31,100+ verses each) — treat it as a bundled asset, not something fetched per launch.
- Data provenance: BSB from the `thiagobodruk/bible` dataset (public domain); WEB assembled from the `wolberius-dev/bible-json` source, aligned verse-for-verse against BSB numbering so gaps are kept as `""` placeholders (e.g. WEB Luke 17, Acts 8/15/24, Romans 16). Structural parity (66 books, matching chapter/verse counts) should be validated when the data is generated.

## 3. Memorization algorithm (the core)

### 3.1 Stages

- `STAGES_TOTAL = 11`; `ROUNDS_PER_STAGE = 5`.
- **Stage 1 (Day 1)** — *read-and-confirm*: show the verse in full, no blanks. The user reads it, taps **"I've studied it"**, which sets `stage = 2`, `rounds = 0`, `stageStartDate = tomorrow`, `stageDoneDate = null`.
- **Stages 2–11** — fill-in-the-blank: hide a share of the verse's words and have the user type them back. Hidden share per stage: `stagePercent(stage) = stage >= 11 ? 1 : (stage - 1) / 10` → stage 2 hides 10%, stage 3 20%, …, stage 11 100%.
- **One stage per day**: completing all 5 rounds of a stage records `stageDoneDate = today`. The next stage's `stageStartDate` is set to today only when the new day arrives (lazy advancement, see §3.4).
- **Completion**: finishing all 5 rounds of stage 11 sets `completed = true` and `completedAt = today`.
- **Daily review (after completion)**: once a day, the user types the **whole verse from memory** (every memorizable word hidden). Completing it sets `lastReviewDate = today`. Review is due whenever `lastReviewDate !== today`.

### 3.2 Due / lock logic (per verse, evaluated against local today)

`dueToday(v)`:
1. If `v.skippedDate === today` → not due (day intentionally skipped).
2. If `v.completed` → due iff `v.lastReviewDate !== today`.
3. If `v.stage === 1` → always due (Day 1 is read-and-confirm).
4. If `v.stageStartDate > today` → not due (stage not unlocked yet).
5. Otherwise → due if `v.rounds < 5` or `v.stageDoneDate !== today` (unfinished rounds today, or stage not yet finished today).

`lockedToday(v)` (a verse that is on screen but can't be practiced):
- `completed` → never locked.
- `stage === 1` → never locked.
- `stageStartDate > today` → locked ("unlocks tomorrow").
- `rounds >= 5 && stageDoneDate === today` → locked ("stage complete for today").

When a locked verse is opened, show an informational screen: the reason (stage unlocks tomorrow / verse memorized, review starts tomorrow / stage complete today — sleep helps memory stick), the full verse text, and an **"Extra practice (optional)"** button (see §4.4).

### 3.3 Progress percentage

`verseProgressPct(v)`: completed → 1; otherwise `min(1, (stage - 1) / (STAGES_TOTAL - 1))`. Display it as a progress bar plus a percent label.

### 3.4 Lazy daily advancement

Advancement is not scheduled — it happens when state is read (`advanceIfDue(v)` on home render, today render, verse detail open, practice start):

- If not completed and `rounds >= 5` and `stageDoneDate` exists and `stageDoneDate < today`:
  - If `stage >= 11` → `completed = true`, `completedAt = today`.
  - Else → `stage += 1`, `rounds = 0`, `stageStartDate = today`, `stageDoneDate = null`.
  - Either way, clear the round-plan fields (`pool`, `used`, `poolStage`) so the new stage starts a fresh plan.
- Save when anything changed.

### 3.5 Status labels (user-facing text, exact behavior)

For a verse `v`, today = `t`:
- Skipped today → `"Skipped today — back tomorrow"`.
- Completed → `"Memorized — reviewed today"` if `lastReviewDate === t`, else `"Memorized — daily review due"`.
- Stage 1 → `"Day 1 — read the verse"`.
- `stageStartDate > t` → `"Stage N · X% hidden · unlocks tomorrow"`.
- `rounds >= 5 && stageDoneDate === t` → stage 11: `"Verse complete — daily review starts tomorrow"`; else `"Stage N complete — next stage unlocks tomorrow"`.
- Default → `"Stage N · X% hidden · round R/5"` (R = current round number, 1-based).

## 4. Practice engine

### 4.1 Tokenization

Split the verse into whitespace-separated tokens; split each token into `{ core, pre, post }`:
- `core` = the memorizable word (letters, digits, apostrophes, hyphens; Unicode-aware).
- `pre` / `post` = attached punctuation that **stays visible** while the core is hidden.
- Only tokens with a non-empty `core` are "hideable".

`normalizeWord(s)`: lowercase; map smart quotes (‘’ʼ) → `'`; guillemets («»“”) → `"`; en/em dashes (–—) → `-`; collapse whitespace; trim.

### 4.2 Round plan (persisted so it survives app restarts)

The set of words each round hides is drawn from a **per-verse, per-stage pool** persisted on the verse record:
- `v.pool` — remaining shuffled word indices to hide.
- `v.used` — indices already hidden in earlier rounds of this stage.
- `v.poolStage` — the stage the plan belongs to.

Rules:
- On starting a stage-mode session: if the saved plan belongs to the current stage and all its indices are still valid, **continue the saved plan**; otherwise **refill** (shuffle unused indices first, then previously-used ones), stamp `poolStage = stage`.
- **Refill rule**: words hidden in *earlier* rounds are only re-offered when nothing unused remains. Words hidden in the *current* round are never re-offered (so every round hides exactly its advertised share).
- `drawRound()`: compute `want = max(1, ceil(stagePercent × hideableCount))`; pop `want` indices from the pool (refilling if needed); set the hidden set; reset inputs/checked/roundDone; persist.
- Persisting the plan happens on every round draw and on any pool mutation. **Extra practice never consumes or modifies the persisted plan.**

### 4.3 Checking answers

- The user types into a blank for each hidden token; blank width reflects word length; correct blanks lock (disabled), wrong ones stay editable for retry.
- **Check**: compare `normalizeWord(input) === normalizeWord(core)` for every hidden token. Empty input counts as not correct.
  - All correct and at least one filled → round complete (§4.4).
  - Otherwise mark wrong blanks and report the number of wrong words ("N words still wrong — check the red boxes and try again") or, if nothing was filled, "Fill in every blank, then press Check."
- **Show answers**: fill every blank with its core, mark all correct, and complete the round (noting "(answers were shown)").
- **Degenerate verses** (no hideable tokens) → the round finishes immediately.

### 4.4 Session modes

- **Stage mode** (normal, counting): banner shows "Stage N — X% of words hidden. Round R of 5 today." plus a 5-dot progress indicator (done/current/upcoming). Buttons: **Check**, **Show answers**, **Leave practice**.
- **Review mode** (completed verse): banner "Memorized! Daily review — type the whole verse from memory." All memorizable words hidden. Buttons: **Check**, **Show answer**. On completion: set `lastReviewDate = today` (unless extra); show "Review complete for today! See you tomorrow." with **Done** and **"Review again anyway"** (starts an extra session).
- **Extra mode** (`opts.extra`, never counts): banner "Extra practice — doesn't count toward today's stage." No stage progress, no review date, no plan mutation. Buttons: **Another round**, **Done**.

### 4.5 Round completion flow (stage mode)

- Increment `v.rounds`; if it reaches 5, set `v.stageDoneDate = today`; save.
- Rounds remain → success message ("Round R of 5 complete!") with **Next round ›** and **Done for now**.
- All 5 rounds done → success message: last stage → "Verse memorized! Your daily full-verse review starts tomorrow."; else "Stage N complete — all 5 rounds! Stage N+1 (Y% hidden) unlocks tomorrow." with **Done for today**.

### 4.6 Leaving practice

- Leaving a stage-mode session with **unsaved answers** (any blank filled, round not done) must ask for confirmation — exactly once — on every exit path (back navigation, "Leave practice").
- After confirming, discard that round's answers (the persisted plan remains, so nothing is lost except the in-progress round).

## 5. Verses management

### 5.1 Add a verse screen
- Translation segmented control (BSB / WEB) — switching preserves already-checked verses.
- **Reference search box**: parse free-form references — `"John 3:16"`, `"john 3 16"`, `"John3:16"`, `"Psalm 23:1-4"` (range), `"Romans 8"` (chapter only). Match books by name or abbreviation, allowing prefix matching on either side. Invalid input shows a friendly error; valid input jumps the book/chapter selectors, checks the matching verse(s) in the list, scrolls to the first, and reports what was found (handling merged/omitted verses).
- Book and chapter dropdowns; a scrollable verse checklist for the selected chapter with **Select all** / **Clear** buttons and a live count on the confirm button ("Add 3 verses to memorize").
- Confirming adds every checked verse that isn't already saved (duplicates are counted and reported as "already saved"). Each new verse record starts at stage 1 with `stageStartDate = today` and `addedAt = now`. Then clear selections and navigate home.

### 5.2 Browse the Bible
- Translation segmented control (BSB / WEB).
- Book and chapter selectors; **Previous / Next chapter** buttons that cross book boundaries (disabled at the very first and very last chapter).
- Displays the full chapter: verse number + text, with a **per-verse "+" button** that adds that single verse to the memorization list (toast "Added … — Day 1 ready!"; already-added verses toast "Already in your verses").

### 5.3 My verses list
- All saved verses sorted by `addedAt` descending. Each entry shows: reference, translation badge (plus "· done" when completed), status label (§3.5), and a progress bar. Tap → verse detail. Empty state offers "Add a verse".

### 5.4 Verse detail
- Shows translation badge, stage badge ("Stage N of 11") or "Memorized" badge, the full verse text, progress bar + percent, and status label.
- Action buttons: **Practice now / Start Day 1 / Daily review** (or **Done today** when locked → shows the locked screen, §3.2); **Skip today** / **Undo skip**; **Delete** (with confirmation, removes the verse).

### 5.5 Today's practice
- Runs lazy advancement over all verses, then lists everything due today as tappable entries: reference, translation badge, status label, progress bar.
- **"Skip today"** button skips every due verse (sets `skippedDate = today` on each).
- If nothing is due and something was skipped → "Day skipped — nothing is lost, resume tomorrow" with **Undo skip** (clears today's skips).
- If nothing is due and nothing was skipped → "All done for today!" celebration.
- If no verses exist → empty state with "Add your first verse".
- Tapping a due verse starts practice; tapping a locked verse shows the locked screen.

### 5.6 Home screen
- Tiles with live summaries: **Today's practice** (N verses ready · M memorized, or "All done for today!", or "Day skipped — tap to undo", or "No verses yet"), **My verses** (count + memorized count, or empty-state copy), **Add a verse**, **Browse the Bible**, **Settings & help**.
- **First run**: a welcome screen (a hero verse, a short explanation of the method, **Start memorizing** → home and clears `firstRun`, and **How it works** → help screen).

## 6. Skip a day

- Skipping marks today as intentionally passed (`skippedDate = today`): the verse leaves "Today's practice" until tomorrow. **No progress is lost** — the same stage resumes.
- Operations: skip one verse, unskip one, skip all due, unskip all skipped-today.

## 7. Settings

- **Appearance**: theme segmented control — **System / Light / Dark** (default follows the system theme, and re-applies when the system theme changes). Verse text size — **Small / Normal / Large**. (Both are user-facing behavior; the palette itself is your design choice.)
- **Daily reminder**: on/off toggle + time picker (default **7:00**), with a live status line explaining behavior. Reminders are on by default. The app uses browser notifications: if the reminder time has passed and no notification was sent today, it fires a catch-up reminder the next time the app is opened; otherwise it fires at the reminder time while the page is open. If notification permission is neither granted nor denied, offer an **Allow** button that requests it; if denied, explain that reminders may not appear.
- **Help**: "How it works" screen explaining the 11-day staged method, daily reviews, multiple verses, and skipping.
- **Reset all progress**: confirmation dialog, then every verse returns to stage 1, rounds 0, stage start today, completed false, review/skip/pool fields cleared; navigate home.
- About line: "Verse Memorizer · BSB & WEB (public domain)".

## 8. State & persistence

- Persist everything in `localStorage` under one key (e.g. `vm_state_v1`). Corrupted or missing → start fresh. Save failures → a toast ("Couldn't save — storage is full?").
- State shape:
  ```js
  {
    verses: {
      "<tr>:<abbrev>:<ch>:<v>": {
        id, translation, abbrev, chapter, verse, addedAt,
        stage, rounds, stageStartDate, stageDoneDate,
        completed, completedAt, lastReviewDate, skippedDate,
        pool, used, poolStage        // round plan, §4.2
      },
      ...
    },
    settings: { theme, textSize, notifEnabled, notifHour, notifMin, lastNotifiedDate, firstRun }
  }
  ```
- All dates are **local-time** `YYYY-MM-DD` strings; "tomorrow" is computed from the current date.

## 9. Navigation & history

- The app is a single document with multiple screens; maintain an **in-app navigation stack**. Every navigation pushes a browser history entry; `popstate` pops the stack, so the browser's back button walks the app's own screens instead of leaving the app.
- Leaving practice with unsaved answers asks for confirmation on any exit path (see §4.6).
- Focus management: on each screen change, move focus to the screen heading and scroll to top. Respect `prefers-reduced-motion` for animations.

## 10. Offline / PWA delivery

- Single-page app; works offline from a plain `file://` open.
- Web manifest: standalone display, portrait orientation, icons at 192/512 (plus maskable variants), so it installs as a phone app.
- Service worker: app shell (`index.html`) cached **network-first** (so a new version is picked up on next open; the cached copy serves offline); large data/icons cached **stale-while-revalidate** (so the ~8 MB data file isn't re-downloaded every launch). Register the service worker only when the protocol is http(s).
- Notification clicks focus or open the app.
- Graceful degradation for older browsers: `pushState`, `matchMedia` change listeners, and the Notification API must all be feature-checked / try-caught.

## 11. Edge cases to handle

- Degenerate verses (no hideable words) — finish the round immediately.
- Merged/omitted verses (empty strings) — skip everywhere; reference search must not check nonexistent verses.
- Duplicate verse adds — dedupe by verse id and report the count.
- Unknown book abbreviations in stored state — never throw.
- Corrupted or missing persisted state — start fresh.
- Storage full — surface a toast.
- `file://` protocol — skip service-worker registration.
- Reminder time clamped to 0–23 hours / 0–59 minutes.

## 12. Testing (functional smoke tests)

Provide headless tests (e.g. Node with a stubbed DOM) covering: data plumbing (verse lookup per translation, refLabel guard), tokenizer (punctuation split, Unicode), `normalizeWord`, stage gating (`dueToday`, `lockedToday`, `advanceIfDue` across simulated day boundaries), progress math, round-plan persistence and disjointness (restart mid-stage → fresh disjoint round; extra practice doesn't consume the plan), reference-search parsing, and state save/load round-trip. Run the tests as part of the build.

---

**Deliverable**: a working offline web app (installable as a PWA) implementing everything above — the memorization logic exactly as specified, including persisted round plans, one-stage-per-day gating, skip/undo-skip, daily reviews, extra practice, lazy advancement, offline operation, and best-effort daily reminders via browser notifications. Design the look and feel freely; behavior is the contract.
