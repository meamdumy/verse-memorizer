# Scorecard

Each round: five categories, reviewed three times over by the same reviewer (Claude) in different roles. Any score under 10 sends the category back. These are one reviewer's opinions, backed by the measurements noted beside them.

## Round 1: version 4.0.2 as shipped
| | Newcomer | Daily user | Engineer | Why |
|---|---|---|---|---|
| Beauty | 5 | 5 | 4 | Desktop background never painted; boxes in boxes |
| Intuitiveness | 5 | 4 | 5 | Back went to the wrong place; the "words wrong" message was wiped at once |
| Functionality | 4 | 3 | 3 | About 1,500 BSB verses rejected right answers; Android reminders did nothing; stale after midnight |
| Optimization | 5 | 5 | 4 | 8 MB read at every launch; two diverging copies of the code |
| Personalization | 5 | 5 | 4 | Two colors, three text sizes |

Result: rewritten.

## Round 2: first complete version 5
| | Newcomer | Daily user | Engineer | Why not 10 |
|---|---|---|---|---|
| Beauty | 9 | 9 | 9 | Browser-blue clear button; a chart of seven equal bars; references breaking across lines |
| Intuitiveness | 8 | 9 | 9 | "BSB" was an unexplained toggle |
| Functionality | 9 | 9 | 8 | No way to practice one collection; one button could do nothing |
| Optimization | 9 | 9 | 8 | Start-up work held up taps |
| Personalization | 9 | 9 | 9 | Progress never said when your own verses would be ready |

Result: every category reworked.

## Round 3: after the rework
| | Newcomer | Daily user | Engineer | Why not 10 |
|---|---|---|---|---|
| Beauty | 9 | 9 | 10 | One figure orphaned on the summary; a chosen collection scrolled out of sight |
| Intuitiveness | 9 | 10 | 8 | Tapping a suggestion didn't select it; Back could lose its place after a menu |
| Functionality | 9 | 9 | 7 | Double-tapping "Show answers" counted two rounds; "Select all" from the original spec was missing |
| Optimization | 10 | 10 | 9 | The first wrong word took 103 ms to react at phone speed |
| Personalization | 10 | 10 | 10 | |

Several of these came from random testing, not from looking. Result: all fixed.

## Round 4: version 5.0.0
| | Newcomer | Daily user | Engineer | Evidence |
|---|---|---|---|---|
| Beauty | 10 | 10 | 10 | Every screen at five sizes and two type sizes; every text color passes WCAG AA in 126 color and theme combinations |
| Intuitiveness | 10 | 10 | 10 | Back always returns where you came from; nothing asks "are you sure?" without needing to; nearly everything can be undone |
| Functionality | 10 | 10 | 10 | 43 unit and 43 end-to-end tests; 10,000+ random actions; upgrade, reminders, restart, backup and folding checked on Android 16 |
| Optimization | 10 | 10 | 10 | See below |
| Personalization | 10 | 10 | 10 | Color, theme, type, pace, rounds, order, reviews, spelling, three ways to answer, collections, notes, reminders |

### Measurements, version 4.0.2 → 5.0.0
| | Before | After |
|---|---|---|
| File size | 8.2 MB | 3.6 MB |
| Home visible, ordinary launch, processor slowed four times | 348 ms | 184 ms |
| Memory after launch | 12.9 MB | 1.3 MB |
| Animations that drop frames, processor slowed four times | not measured | none beyond a single borderline frame |
| Launch on an Android emulator | about 0.9 s | about 0.9 s (most of it is Android starting its web view) |

### Not tested
A physical phone, iPhone or Safari. In a browser, reminders can only appear while the page is open.
