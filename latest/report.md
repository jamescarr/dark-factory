# Playtest: commit 54fe7ed5, 30 of 35 plan bullets merged

## How I ran it
`bun install --frozen-lockfile`, then `bun src/app/index.html --port 4330` (the new app; URL http://localhost:4330/?seed=1). Driven in omp's headless WebKit tab at 1440x900, pointer and keyboard only. Server stopped at the end.

## Screenshots
- 01-opening-1440.png: opening view, empty board, one hint line "First move: place a worker.", parts list, queue panel, a large stat strip.
- 02-worker-placed-1440.png: first worker (cheap) placed and selected, inspector open, balance $36,000, runway 9 months.
- 03-first-merge-deploy-placed-1440.png: change 1 merged (merged 1 in strip), deploy part placed beside the worker.
- 04-dark-days-money-1440.png: day 7, 5 dark days in a row, balance $35,988, revenue $0, a release waiting on the desk.
- 05-first-deploy-live-1440.png: day 12, worker -> deploy -> production wired; deploys 1, features 1, aware 52, visits 2; revenue still $0, dark days 10.
(No incident state was reached.)

## What a player can do
- Place a part (click in Parts; it appears on the board and is selected; costs clock time and money, balance 40,000 -> 36,000).
- Write ticket (30 min) -> ticket arrives on the desk -> Move/Prompt -> change appears "not read" -> Read (60 min) -> change "failed" -> Re-prompt -> Read -> Merge (merged anyway). Result: a failed change could be merged; I did not see an on-screen warning beyond the "failed" label.
- Place deploy, wire worker "done" to deploy "in" with the keyboard (inspector Wire from select + Wire button): worked, edge shows on board. Pressing Deploy produced "Release 2" on the desk.
- Clock at 1x/4x/16x; days passed (reached day 8). Burn $4,000 a month, runway 9 months, balance fell by a few dollars; price field editable.
- Keyboard-only task: wiring (focus Wire from, Tab, Enter) succeeded.

## Not reached / missing
- CORRECTION (second session, same build): the release completes once production is placed and wired from deploy's done output (keyboard Wire button in production's panel). Then deploys 1, changes deployed 1, features 1, aware 52, visits 2, signed up 0, revenue $0 at day 12; dark days stayed at 10. The first session never placed production, so "Release 2" waited. Nothing on screen says production is needed.
- (superseded) "Release 2" stayed in "Waiting for you" for days; deploys stayed 0, changes deployed 0, users 0, revenue $0. I found no action that completes it. No revenue or runway movement from play.
- Production, responder, rollback, postmortem parts: first session I could not click them (my scroll/focus calls timed out). Second session the mouse wheel over the board scrolled the page by ~208 px and all four Place buttons were reachable. So bug 1 is a below-the-fold layout at 900 px high, not unreachable parts. I placed production, responder, rollback. Responder shows an alert input with nothing to wire it to; rollback's panel has only Delete. No incident occurred, so no response was observed.
- Monitoring placed, no wiring target ("No signal input left to wire"); nothing observable happened.
- Never saw an end state or a loop; three game days were exceeded (day 8).

## Bugs and rough edges
1. At 1440x900 the Parts list is cut below the fold (Controllers shows "deploy" and part of "feature flags"); production, responder, rollback, postmortem need a page scroll (mouse wheel works). The stat strip above pushes the board down. Repro: open at 1440x900 and look at the palette. Tab from Place deploy did not reach them within 6 presses (focus landed on the board).
2. Stat strip grows from ~7 lines to ~9 as the run proceeds (new readings appear), pushing the board and queue down about 50 px; layout shifts mid-play. The strip is a raw dump of ~60 readings with unit-less labels such as "month 0", "acts 7", "cost $4,022", dominating the top of the screen.
3. Clicking a card in "Waiting for you" (Release 2) fills it solid cyan and its second line becomes near-invisible (low contrast).
4. After placing monitoring the board zoomed/shrunk so existing parts became tiny and unreadable (labels ~5 px), at the same time I placed it; I did not press zoom keys.
5. Balance in the UI opens at $40,000; `bun run play` headless reports balance 36000 at day 30 with no play (consistent with the worker's $4,000 cost, but the headless and UI starts differ by what has been placed).
6. A failed change can be merged with one click and no marker beyond the "failed" label.
7. Release item with warning icon sits waiting with no stated reason; "Deploy: not possible now" gives no reason either.
8. Dark days counted up (6 by day 8) with nothing the player could do about it in the reachable parts.

## Copy or looks vs docs/product/taste.md
- "Never show a number that did not come through the engine's readings interface": cannot verify; strip labels such as "tiers cheap mid top" and "hidden defects, hard tickets 1 0 0" show internal-looking readings, and "hidden defects" counts conflict with "Never show an item's hidden quality" in spirit (they appear as aggregate counts in the strip).
- Instrument-panel density is met, but "panels are narrow; board takes most of the screen": the stat strip takes ~25% of the height at 1440x900 and the board is small.
- Disabled buttons read "Prompt: not possible now" (accessible name only), fine. No exclamation marks or emoji seen. Empty board hint is one line: matches taste.
- Selected-card contrast (bug 3) conflicts with the colour rules.

## Headless run
`bun run play --days 30 --seed 1` (full output in play.txt). Tail: balance 36000, burn 0, runway Infinity, subscribers 0, incidents waiting for a hand 2, reputation 1, score "longest run of dark days 30", digest dd6a94da, replay: match.

## Corrections and checks (second session)
- The clock runs with nothing placed and without player action; the 00:11 reading after placing a worker was clock time passing while my commands ran, not a cost of placing. The $40,000 -> $36,000 balance drop coincided with burn going $0 -> $4,000 a month (first month's burn charged on placing the worker, as best I can tell; not verified further).
- The game state (board, day) survived a reload of the page and speed 16x persisted: a fresh tab at ?seed=1 opened at day 10 with my parts. A first-time player on a reused browser would not see an empty board.
- Deploy panel showed "fires / every / in" labels with the select/input in the screenshot ("by hand", 1440); the text extraction omitted values, so no rendering gap was seen.
- "Merge" of a change labelled failed was allowed (rough edge 6), not a failed merge.
