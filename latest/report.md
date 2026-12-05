# Playtest, commit 2db71f35, 16 of 35 plan bullets merged

## How I ran it
`bun install --frozen-lockfile`; `bun src/app/index.html --port 4316` (new app, http://localhost:4316/?seed=1). Headless WebKit tab at 1440x900. Stopped the server at the end.

## Screenshots
- 01-opening-1440.png: empty board, palette (3 workers, 4 gates), one hint line "First move: place a worker.", stats strip of ~35 readings.
- 02-first-part-1440.png: worker mid placed and selected; inspector panel with effort, dispatch, template, rework/tickets/done ports. Balance 36,000, burn 4,000, runway 9.
- 04-outside-events-day23-1440.png: Day 23, same layout (the worker was deleted earlier by my Delete keypress, so three gates remain), strip shows `outside events 2 (day 20 bad dependency, day 21 flaky ci)`, runway 8.9, balance 35,977.
- 03-wired-dark-days-1440.png: worker mid, unit tests, review, merge wired in a chain (worker -> unit tests -> review -> merge), at Day 3 12:41, "dark days in a row 3". Everything else still 0.

## What a player can do at this commit
- Place workers (cheap/mid/top) and gates (integration suite, merge, review, unit tests) from the palette. Placing a worker cost 4,000 at once (balance 40,000 -> 36,000); gates showed no cost change.
- Wire ports from the inspector (select + "Wire"/"Unwire" buttons) and see wires drawn on the board.
- Keyboard: focus the board, N / Shift+N cycles parts, inspector selects/buttons reachable; I wired three connections with select + keyboard-cycled parts (the inspector Wire clicks were done via click). Delete removed the selected part (a worker) with no confirmation.
- Speed 1x/4x/16x and Pause. Day counter and clock advance; balance falls about 1 per game day. Reload kept the layout and the clock (Day 3 18:17 after reload).
- Layout survived reload.

## What is missing
- No way to write a ticket: the worker "tickets" input shows "No ticket output left to wire." and nothing supplies work. Result: acts 0, received 0, merged 0 for the whole run.
- No prompt action, no result to read, no merge/deploy action, no money movement beyond burn, no revenue, no incident or response UI. Not reached: `held for player 0 of 0` never changed.
- Incident step: I ran the UI at 16x to Day 23 (about 8 minutes). The only sign of an incident is the strip reading changing to `outside events 2 (day 20 bad dependency, day 21 flaky ci)`, matching the headless run. No alert, no board change, no respond control; `held for player` stayed 0 of 0. The tab kept counting dark days (23).

## Bugs and rough edges
1. Port labels overlap when parts sit close: placing 4 parts in a row put review's done/rework/failed/tickets/gave up labels over the worker's rework label (screenshot taken mid-run; visible in /tmp view, not saved). Repro: place unit tests, review, merge after a worker.
2. New parts spawn near the board centre in fixed slots; the third and fourth sit partly under the inspector panel (unit tests' right-side ports are hidden behind it in 03).
3. A wire from unit tests' done to review's in loops over the top of the board and back to the left (long detour) in 03.
4. Stats strip reflows as values change: "received" went from `0` to `0 0 0` (three values) and pushed other readings across lines. Unlabelled triple.
5. Delete removes a part instantly, wires included, with no undo. The `Selected ...` live text line vanishes.
6. Balance decays ~1 per game day with a worker on the board but no work; burn shows 4,000 and runway 9 (unit not shown). The `cost` and `burn` readings both show 4,003 while balance fell 3; unclear which is which.
7. Day clock rate at 16x is inconsistent: first 20 s of wall time advanced ~21 game hours, later 28 s advanced ~34 hours.

## Taste.md deviations
- Stats strip shows ~35 raw lowercase labels with no units ("price 20", "burn 4,000", "balance 36,000", "runway 9", "month 0", "ended no"); taste asks for numbers with units ("Runway 4.2 months").
- Empty board hint is right (one line). Inspector copy "No ticket output left to wire." is system-sounding rather than naming what the player sees.
- Hollow/waiting shapes and amber/red/green meanings were not observable because nothing ran.
- 390 px not shot, as instructed.

## Headless
`bun run play --days 30 --seed 1` (empty layout, idle bot):
```
layout: empty  bot: idle  seed: 1  day: 30  month: 1
cost: 4000  revenue: 0  ended: no  acts: 0  merged: 0
dark days in a row: 30
outside events: 2 (day 20 bad dependency, day 21 flaky ci)
balance: 36000  burn: 0  runway: Infinity
model credits: 5000  cloud credits: 3000  ci credits: 1000
burn by month: 4000, 0   price: 20   subscribers: 0
digest: ec286f1e  replay: match
```
Extra: `--bot scribe --layout ship-fit --days 30 --seed 1`: acts 481, merged 2, features 2, subscribers 16, revenue 320, caught 0, balance 36223.33. So the engine does the loop; the UI has no way to feed it.


## Note on runway and burn
Headless idle run prints `burn: 0` and `runway: Infinity` (no parts); the UI run with a worker placed showed burn 4,000+ and runway 9, falling to 8.9 by Day 23. Different layouts, so not a mismatch I can claim.
