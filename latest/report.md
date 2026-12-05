# Playtest: commit 1eda1b7e, 35 of 42 plan bullets merged

## How I ran it
`bun install --frozen-lockfile`; `bun src/app/index.html --port 4335` (new app exists) -> http://localhost:4335/?seed=1. Headless WebKit tab, 1440x900. Pointer, keyboard, no state edits. Server stopped at the end. Browser console errors: none.

## Screenshots
- 01-opening-1440.png: empty board, one hint line "First move: place a worker.", parts palette, queue panel, balance $40,000, runway ∞.
- 02-worker-placed-1440.png: a worker mid placed; balance $36,000, burn $4,000 a month, runway 9 months.
- 03-first-merge-1440.png: change 2 merged (waiting list shows "Change 2, merged"), day 2.
- 04-dark-day-counted-1440.png: deploy and production wired, change live; day 6, "Dark days in a row 2 days".
- 05-incident-1440.png: day 22, two incidents (bad dependency, flaky ci) with Detect/Diagnose/Mitigate/Fix/Learn stages and Respond buttons.

## What a player can do
- Place parts: click palette, click board (also P to parts, Q to queue, B board, F centre).
- Write a ticket (30 min), Prompt (ticket -> worker), Read result, Re-prompt after a failed read (change 2 showed "failed" after Read, Re-prompt produced a new run), Merge, Deploy (only possible after wiring worker `done` -> deploy `in` by dragging between ports).
- Wire parts by drag; the wire shows a count (1/20).
- Clock: 1x/4x/16x/Pause. Money/runway/burn in header; "More readings" expands a large readings grid.
- Production panel: "Production up", changes live, last release.
- Incidents appear at day 20 and 21 (same days as the headless run); monitoring "found" them; Respond advanced Incident 1 Diagnose -> done, Mitigate next. Responding reset Dark days to 0.
- Keyboard-only task done: Q, Tab to "Re-prompt: change 2", Enter queued it.
- Day counted dark: Dark days in a row rises (18 by day 22) and Score "longest run of dark days" tracks it.

## Not reached / missing
- Revenue stayed $0 and subscribers 0 through day 22 with one change live (price 20, no features beyond 1). I did not write more tickets after the first loop, so I cannot say if revenue starts.
- I did not finish Mitigate/Fix/Learn, nor place responder/rollback/postmortem, gates, or feature flags.
- Tickets are not wired into the worker automatically; Write puts a ticket on "Your desk" and Prompt is manual.
- No win/end screen seen (none expected per taste).

## Bugs and rough edges
1. Placing production (and an incident) inserts a panel above the board, shifting the board down ~118 px; a second click placed with stale coordinates lands elsewhere (deploy/production/monitoring snapped adjacent at one spot: deploy out port and production in port touch with overlapping labels "drop"/"in"). Repro: place deploy at (900,300), production at (1050,450).
2. After placing parts the board view scrolls: the worker ended off-left until F pressed; production part is clipped at the board's right edge after F (label "pr", "con").
3. Action buttons labelled "not possible now" with no reason; clicking Read/Merge with no target selected queues nothing visible except a line "Read result: not possible now".
4. Clicking Read on "Change 2, not read" first time gave failure outcome revealed at the same time; hard to tell the cause. Re-prompt then took ~hours of game time with nothing shown on the board for it.
5. Clock speed seemed to vary: day 5 to 10 took ~100 s at 16x while earlier days were ~6 s each. Not measured precisely.
6. Dark days reached 18 while the only waiting item was Ticket 1 on the desk; nothing prompts the player (fine per taste, noted).
7. Opening header jumps height by ~118 px when the Production panel appears (layout shift).

## Taste breaks
- "More readings" shows ~60 numbers (hidden defects by tier, lead time in work %, round targets, tank spend...) with only a placed monitoring part that was not wired to anything; taste says every number but the always-on five appears only while a monitor reports it. I had placed monitoring (unwired) before expanding. Labels such as "hidden defects, hard tickets" also come close to showing hidden quality.
- Part labels in lowercase fragments ("integration suite") fine; "Fund" and others are one verb. No exclamation marks or emoji seen.
- Timestamp in log "Day 20 01:29 Outside event: bad dependency." fine.

## Headless run
`bun run play --days 30 --seed 1` (default layout empty, bot idle) output saved in play-30d-seed1.txt: balance 36000, 0 deploys, 30 dark days, 2 incidents open, runway Infinity.

## Addendum: repro for the readings taste break
1. Open the app with `?seed=1`, place a worker mid, deploy, production and monitoring (monitoring left unwired, as in 04/05).
2. Click "More readings". About 60 numbers show (cost, acts, acts by name, reworks, tank spend, gave up, hidden defects by tier ...).
I did not test the same click with no monitor on the board, so I cannot say whether the grid also shows then. The monitoring part was on the board in my run.
Deploy: it became possible only after wiring worker `done` -> deploy `in` (by drag); I did not try Move or the keyboard "Wire to" control.
