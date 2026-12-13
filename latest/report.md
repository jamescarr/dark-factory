# Playtest: flow-wiring, commit 4b0a25ef (3 of 3 bullets merged)

## How I ran it
`bun install --frozen-lockfile`, then `bun src/app/index.html --port 4303` (the `bun run dev` command with a port), headless Chromium at 1440x900, `?seed=1` for the main run, `?layout=ship-fit&seed=2` for check (g), `?seed=3` for the keyboard try. Server stopped at the end. Screenshots: 4 saved (a few extra looks were taken to /tmp for navigation and not saved).

## Screenshots
- 01-first-part-1440.png: first part (worker cheap) placed on the empty board, queue rail open.
- 02-ghost-two-wires-1440.png: unit tests held between a worker and a merge; the ghost previews both wires. Rows above show the wired line, deploy under the worker with no wire, two unwired workers 96 px apart.
- 03-shipped-loop-1440.png: Day 3, both rows wired, return wire merge -> deploy, deploy waiting, production up, "features live 15" and three releases listed.
- 04-incident-churn-ship-fit-1440.png: ship-fit seed 2, Day 4, incident card "Churn finds it in 17 h 36 min", Respond refused.

## What a player can do at this commit
Pick starting cash; open shelf (by pointer or keyboard); place parts (pointer click, or keyboard: focus a shelf button, Enter, arrows 24 px a step, Enter); write ticket, prompt, read result, merge, deploy through acts; wire by drag; run clock 1x/4x/16x; read Production, News tabs; see an incident and a refused Respond. Not exercised: Backlog/requests, money tab detail, subscribers, an incident response (the incident was never found in my window; no monitor placed).

## Checks (board used)
(a) HOLDS (fresh seed=1, empty board). Worker cheap placed, deploy placed directly below: save inputs were only `place worker cheap (-384,-312)` and `place deploy (-384,-168)`; no wire input.
(b) HOLDS (seed=1). Review placed with its left 96 px from the worker's right: inputs `place review (-96,-312)` + `wire 1 done -> 3 in`; no wire into rework. Merge placed one gap right: `place merge (192,-312)` + `wire 3 done -> 4 in` only. The game snapped the review to the 96 px gap (I clicked ~45 px away; x landed at +288 from the worker). Not an issue, but I did not see a message that it snapped.
(c) HOLDS (seed=1). A second worker cheap at +288 (x -96, y 0): only a `place`, no wire.
(d) HOLDS (seed=1). Worker (-384,192) and merge (192,192) two gaps apart; unit tests placed between: `place unit tests (-96,192)`, `wire 7 done -> 9 in`, `wire 9 done -> 8 in`. The ghost (screenshot 02) showed both wires.
(e) HOLDS. Drag from review `failed` to worker cheap `rework`: `wire 3 failed -> 1 rework`, status "Wired review 3 failed to worker cheap 1 rework." Drag from merge `done` to deploy `in` in the row below: `wire 4 done -> 2 in`. Production placed 96 px right of deploy wired `deploy done -> production in` by itself.
(f) HOLDS (seed=1). Releases 28, 31, 34 went live after read result and merge on the hand-built board; production showed "features live 15" at Day 3 (screenshot 03).
(g) HOLDS (ship-fit seed=2, no monitor). Incident opened Day 3 16:48. Card read "Churn finds it in 1 d", then "23 h", "21 h 39 min", "20 h 18 min" ... "17 h 36 min". No "Found through churn". Respond reads "Respond: the incident has not been found yet". I did not run until it was found.

## Headless
`bun run play --days 30 --seed 1`: ran, "replay: match", digest 0398478f, score line "longest run of dark days 0, months of runway 9". Output in play.txt (layout empty, bot idle, 0 acts, 0 revenue, 2 incidents waiting for a hand).

## Rough edges
1. Moving a placed part with the arrow keys (selected review, two Left presses to close a gap from 144 to 96 px) draws no wire; only placing wires. Matches the plan text, but a player who nudges a part into place gets no wire and no message. Steps: seed=3, place worker cheap, place review 14 Right presses away (+336), select review with N, ArrowLeft x2; save shows only `move` inputs.
2. Keyboard placement: Enter at the default spot, then arrows 24 px each. 14 presses are needed to cross a tile plus gap; no way to jump a tile.
3. Port-name labels ("done", "gave up") sit on top of the wire's first segment when hovering a worker whose done is wired (seen when hovering worker 1: "gave up" runs into the wire arrow into review). Readable but tight.
4. The wire from a merge in row 1 back to a deploy in row 2 runs around the top of the worker and the tiles (long loop); readable, but it crosses the gap between worker and review.
5. Clicking a placed ghost 45 px short of the 96 px gap places at exactly the gap (snap). Clicking at a point that would leave the tile closer than 96 px (or 72 px between rows) refuses with "Not placed: another tile is too close." Clear message.
6. Pressing P then typing did not filter the shelf; it focused a shelf button and Enter picked up the first part (feedback collector). I found no key that lands in the filter box.
7. Starting the clock: placing the first part starts the clock at 1x without a Play press (the top bar read "Running at 1x" right after the first place). Taste says a new run waits at Day 0 until the first move, so this is consistent.

## Taste
- No exclamation marks or emoji seen. Copy checked: "Churn finds it in 17 h 36 min" matches the detector's shape. Top bar stays one line at 1440 px. Nothing broke taste.md that I saw.

## Corrections after review
- Keyboard: in the seed=3 try I put focus on shelf buttons with a script (`focus`), then used real key presses for Enter, the arrows, N and ArrowLeft. A key-only route to the shelf is therefore not proven. What I saw by key: P moved focus to a shelf button (typing then did not filter); Enter picked up the focused part; arrows moved it 24 px a step; Enter placed it; N cycled the selection; arrows moved the selected part. Tab and Shift+Tab were not tried.
- (f) is weaker than stated. Production listed releases 28, 31 and 34 as live, and acts `read result` and `merge` ran on items 15, 20, 25 and 30. I did not follow one change ID through review, merge and production, and I did not check whether the `Merge` act goes through the merge part or is a hand merge. Treat (f) as not proven. The run was also cluttered: a click loop sent about 40 acts, many of them repeated prompts and deploys, and some prompts went to worker cheap 5, which has no wires.
- (g) was read on ship-fit seed 2 at 16x then 4x; the first card read happened while the incident was unfound, so the check stands.
- 01-first-part-1440.png is not an opening view (a worker is already placed); no empty-board shot was saved. Screenshots are taken at device scale 1.25 (PNG 1800x1125) of a 1440x900 CSS viewport.
