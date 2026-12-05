# Playtest, commit 438553b4 (merged plan bullets: 5 of 35)

## How I ran it
`bun install --frozen-lockfile`; `bun src/app/index.html --port 4305` (new app; `bun run dev` serves the old bootstrap). URL http://localhost:4305/?seed=1. Headless WebKit tab, 1440x900, then 390x844. Server stopped afterwards.

## Screenshots
- 01-opening-1440.png: opening view, empty grid, "First move: place a worker.", clock at Day 0 00:00, all readings 0.
- 02-speed16-1440.png: 16x selected, Day 0 00:17.
- 03-paused-1440.png: Paused (amber label, button reads Resume), Day 0 21:48.
- 04-keyboard-pan-zoom-1440.png: after arrow/plus keys on focused board; grid scaled/shifted, yellow focus ring.
- 05-after-click-wheel-1440.png: after F, Space, 3, wheel and click on board; only the grid changed.
- 06-day3-1440.png: Day 3 00:06, "dark days in a row" = 3.
- 07-after-reload-1440.png: after reload; clock continued (Day 3 01:52), view reset to home.
- 08-paused-390.png: phone width, paused, readings wrap to 3 rows.
- 09-after-drag-390.png: after a drag on the board, resumed.
- 10-keyboard-zoom-390.png: phone, keyboard zoom, focus ring.
- 11-speed1-390.png: phone, 1x selected.

## What a player can do at this commit
- Pause/resume, set 1x/4x/16x (buttons and keys Space, 1, 2, 3 worked). Clock ran past 3 game days (16x ≈ 1 game day per ~25 s in this run); "dark days in a row" counted 0,1,2,3 and "hours left" stayed 8.
- Pan, zoom and centre the board with pointer/wheel and keyboard (arrows, +/-, F). Keyboard-only: tab focus to board and clock keys worked.
- Run survives reload (day continues, 2 s of clock elapsed during reload).
- Console errors: none.

## Missing (build does not support)
Placing a part (hint says to, nothing to click or place), tickets, prompting, results, merge, deploy, wiring/loops, money/runway beyond zero cost/revenue/month readings, incidents and responses. Outside events stayed 0 for 3 days (headless run shows them at day 20-21). I only looked at seed 1.

## Headless run: `bun run play --days 30 --seed 1`
layout empty, bot idle, seed 1, day 30, cost 0, revenue 0, acts 0, hours left 8, dark days in a row 30, outside events 2 (day 20 bad dependency, day 21 flaky ci), digest 36292b07, replay: match. (Took 4.08 s.)

## Bugs / rough edges
1. Dead-end instruction: "First move: place a worker." is shown, but no control or key places anything (click on the board, keys tried). Repro: open page, click board, press keys.
2. The readings strip reads "month 0 ... acts 0 ..." with no unit or meaning; "dark days in a row" climbs from the start with nothing the player could have done. (Observation, not a defect in the engine.)
3. Reload moves the clock ahead (Day 3 00:06 before, 01:52 after about 2 s of wall time at 16x, consistent with 16x) and resets pan/zoom to home.
4. Pause button label changes width (Pause/Resume) so the speed buttons shift left by ~7 px while paused (03 vs 02).

## Taste (docs/product/taste.md)
- Focus ring on the board is yellow (04, 06, 10). Taste reserves yellow `#ffe600` for item classes and says cyan is structure and focus. [Observed colour; I did not measure the hex.]
- Hint copy otherwise fits the voice; no instructional modal or tutorial seen.

## Added 390x844 twins of the 1440 states (fresh tab, fresh run)
- 01-opening-390.png: opening view at phone width, Day 0 00:00, 1x selected.
- 03-paused-390.png: Paused at 16x, Day 0 00:04 (same state as 03-1440, earlier clock time).
- 04-keyboard-pan-zoom-390.png: after two `+` presses on the focused board; yellow focus ring, grid zoomed.
Note: 02, 05, 06 and 07 have no 390 twin. 08-11 at 390 are extra states.
