# Playtest: factory-floor, commit c28fb486, 30 of 33 bullets merged

## How I ran it
`bun install --frozen-lockfile`; `bun src/app/index.html --port 4330` (same as `bun run dev`); http://localhost:4330/?seed=1 in headless WebKit at 1440x900. Server stopped at the end.
Headless: `bun run play --days 30 --seed 1` (layout empty, bot idle): 0 acts, 0 deploys, cost 4000, revenue 0, score "longest run of dark days 0, months of runway 9", digest a9b326d4, replay: match. Full output: play-30d-seed1.txt.

## Screenshots
- 01-opening-1440.png: opening view, Day 0 "Waiting for your first move", empty board, hint "First move: place a worker.", parts rail with locked parts.
- 02-parts-placed-1440.png: worker, drop and production placed; worker wired to the drop on placement; belt loop drawn.
- 03-first-deploy-unlocks-1440.png: after the first deploy, lint, merge, monitoring and unit tests are placeable and marked "new"; production "working".
- 04-loop-merged-deployed-1440.png: worker to merge to deploy to production loop with monitoring placed, empty at the moment of the shot. Releases had gone live earlier (Production listed 6 releases by Day 11), but the Read and Merge acts were never enabled, so I did not see a change held at merge or merged by me.
No screenshot of a dark day or an incident: neither occurred (see below).

## What a player can do
Place parts (pointer, and keyboard: Enter on rail entry, arrows, Enter). Write a ticket, prompt, deploy by hand. Wire and unwire via the inspector panel (Wire from / Wire to / Rule). The clock runs at 1x/4x/16x. Readings, Production, Money, Score tabs. Parts unlock: "First deploy reached. On the shelf: lint, merge, monitoring, unit tests."
Reached: Day 17, 6 releases live (features live 6), balance $40,000 to $37,523.
Not reached: incident and response (Responder locked, "After the first incident"; monitoring read 0 incidents, 100% reputation); no subscribers, so analytics, cost meter and metrics stayed locked; Money tab showed only the price/fund controls; no dark days counted; no result view ("Read", "Move", "Merge" acts were always disabled because no change was held).

## Bugs and rough edges
1. A first ticket needs the loop to be right before anything shows; nothing says the worker's done port goes to the drop. Placing worker then drop auto-wired worker done -> drop in, so the first prompt's change vanished (Waiting for you stayed 0). Repro: place worker, then drop adjacent, write ticket, prompt.
2. Queueing Prompt right after Write ticket (before the ticket exists) ends in "Prompt queued" and the ticket sits at "Your desk" with the prompt spent; a second Prompt was needed. Repro: click Write, then Prompt at once.
3. Deploy by hand with unmerged changes still shipped the first release (production went "working", unlock fired) while the button said "nothing is merged" afterwards. Unmerged changes shipped before a merge part existed. Observed, not judged.
4. Inspector wiring: "Wire to" dropdown options are not reachable by `click` (only by coordinates); the inspector panel is drawn over the board and covers the production tile when open. Escape did not close it.
5. The tile for drop #3 and the worker tile sit touching, with the belt loop drawn over both; the worker's port labels ("in", "scale"?) overlap the #1 id. Looks cluttered at 02.
6. Dark days stayed 0 (as the taste.md rule predicts: idle days do not count; I did not try deploy fires "on merge" with a day passing, so the counter was never seen moving) after Day 15-17 with no release and no act (matches the Decisions log: idle days do not count), so a dark day could not be shown.
7. Deploy tile shows "waiting" in amber with a triangle when one change is queued by hand; the reason ("by hand") is visible only in the inspector.

## Taste.md
- No exclamation marks, emoji or instruction-like text seen. Refusals are one clause ("Deploy: nothing is merged").
- Pages stayed at one viewport; rail panels scroll inside themselves.
- Opening view has more than one line: the parts rail with long descriptions beside the hint; arguably fine, the board itself shows one line.
- "Write" appears twice side by side in the queue grid (Write scenario, Write ticket) with identical visible labels.

## Plan checks
(a) Holds: scrollHeight 900 = innerHeight 900 at 1440x900; board is the middle column, about 950 px wide of 1440.
(b) Holds: parts land at the click; drop placed beside the worker wired itself ("Placed drop 3, wired worker cheap 1 done to drop 3 in."). Deploy placed apart was not wired; a refused placement said "Not placed: another tile already covers that place."
(c) Partly: every shelf row and tile showed an icon. `bun run icons`: 26 icons, 35 parts, 0 bad paths, 14 parts still on a role icon (autoscaler, change router, chaos, digital twin, error budget, evaluator, fuel stop, gateway, holdout scenarios, model router, mutation testing, sandbox, threshold, ticket router). In the rail screenshots, evaluator and holdout scenarios draw the same glyph, and autoscaler, change router, chaos, error budget, fuel stop and gateway draw one shared glyph. Check (c) does not hold.
(d) Holds: Day 0, "Waiting for your first move", clock paused until the first placement; then it ran.
(e) Holds: disabled acts carry the reason ("Deploy: no part that deploys is placed", "Merge: no change is held", "Move item: no port was named"); placement refusal says why.
(f) Holds: locked parts show "After the first subscriber.", "After 10 merges." and so on; first deploy unlocked lint, merge, monitoring, unit tests with a "new" mark.
(g) Holds, one reading: the Readings tab showed "incidents 0 as of 12 min ago" (same for outage minutes and reputation). "5 min late" is the sensor's spec line and I took it as such. I did not compare two clock times to see the age change.
(h) Not exercised: I never put a gate between worker and merge and no change was held. Only seen: a deploy part showed "waiting" with a "hold" port and a queue count "2/20" on its in port, but no text named what held it. Treated as not verified.
