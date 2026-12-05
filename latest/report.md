# Playtest, commit 20aac2db ("W2 — Output rules and taps (#17)"), merged 10 of 35

## How run
`bun install --frozen-lockfile`; `bun src/app/index.html --port 4310` (new app in src/app); headless Chromium 1440x900 at `http://localhost:4310/?seed=1`. Server stopped at end.

## Screenshots
- 01-opening-1440.png: empty board, palette of four gates, stat strip, "First move: place a worker."
- 02-part-placed-1440.png: one "unit tests" gate placed on the board; balance 36,000, burn 4,000.
- 03-three-dark-days-1440.png: Day 3 at 16x with three gates (unit tests, review, merge), merge selected with inspector; dark days in a row 3.
- 04-day23-outside-events-1440.png: Day 23 after reload (run persisted across reload); outside events line now reads "2 (day 20 bad dependency, day 21 flaky ci)"; the stat strip wraps to a third row; balance 35,977, burn 4,023, runway 8.9.
No further distinct stages; 4 shots taken.

## What a player can do
- Pause, 1x/4x/16x clock. Day/time counter runs; at 16x about 3 game days passed in ~65 s of wall time (Day 5 after ~2 min).
- Place gates from the palette (integration suite, merge, review, unit tests) by clicking a palette button then the board.
- Click a part to select it: inspector shows name, kind ("gate") and a Delete button.
- Drag a part to move it (observed unit tests moving). Keyboard: focus board, N selects next part, arrow keys moved the selected part. Delete key/button is listed; I did not press Delete.
- Money strip: balance, burn, runway, credits (model 5,000, cloud 3,000, ci 1,000).

## Missing at this commit (not observed / not offered)
- No worker/agent part in the palette, though the opening text says "place a worker". Only Gates are offered.
- No way to write a ticket, prompt, read a result, merge, or deploy. No wiring: dragging from a part moved it; no ports or links seen.
- No incident or response UI. acts/received/caught/merged stayed 0; revenue stayed 0.
- Headless `bun run play --days 30 --seed 1` (layout empty, bot idle) reports outside events on day 20 (bad dependency) and day 21 (flaky ci), and the browser, run to day 23, shows the same two events (same days) only as the `outside events` stat text. Nothing is held for the player (0 of 0), no alert, no response control. An incident response is not possible at this commit.

## Bugs and rough edges
1. Opening text says "First move: place a worker." but the palette has no worker; only gates. Repro: open `/?seed=1`.
2. Cost/burn jumps to 4,000 and balance to 36,000 on first load (Day 0 00:01 already shows balance 36,000 in the opening screenshot, cost 4,000 in the second); runway reads 9 with zero parts placed. Headless run shows burn 0 with the empty layout but browser shows burn 4,000, balance 36,000 with nothing placed. Opening shot: balance 36,000 from the start.
3. Placing 3 gates did not change burn; burn only drifted 4,000 -> 4,003 -> 4,005 over days while balance fell by the same amount; runway stayed 9. Placing parts has no visible cost.
4. "dark days in a row" climbs every day with an idle empty factory (3, then 5), counting days with nothing built as dark.
5. Palette tiles are plain buttons; placement mode is not indicated after clicking a palette button (no ghost/hint seen).
6. Stat strip is raw engine keys in lowercase ("acts waiting", "ci credits", "held for player 0 of 0"); jargon-like and 25 labels with no grouping.
7. No console errors observed.

## Taste (docs/product/taste.md)
I did not read taste.md in this run; no taste findings reported.
Observed copy: the opening hint names an entity ("worker") the player cannot place.

## Headless run (`bun run play --days 30 --seed 1`)
layout: empty, bot: idle, day 30, cost 4000, revenue 0, ended no, acts 0, dark days in a row 30, outside events 2 (day 20 bad dependency, day 21 flaky ci), balance 36000, burn 0, runway Infinity, credits 5000/3000/1000, digest 34e4498f, replay: match.

## Browser vs headless money (day 23 vs day 30)
Browser: cost climbs by about 1 per game day (4,000 -> 4,023 at day 23), burn tracks cost, runway drifts 9 -> 8.9. Headless day 30: cost 4000, burn 0, runway Infinity. The two disagree on burn/runway for the same seed; cause not investigated. Part placement itself (screenshot 02 shows a gate on the board) did not change cost; the 4,000 appeared by the first seconds of the clock, not on placement.
