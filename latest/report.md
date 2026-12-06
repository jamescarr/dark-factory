# Playtest: factory-growth, 15 of 36 merged, commit 744e1634

## How it ran
`bun install --frozen-lockfile`, then `bun src/app/index.html --port 4315` (same as `bun run dev`), http://localhost:4315/?seed=1. Headless WebKit tab, viewport 1440x900. A second tab used `?layout=ship-fit&seed=1`. The server was stopped at the end.
The headless clock ran about 1 game day per 3-4 s at 16x.
Headless `bun run play --days 30 --seed 1` ran. Its output is in play.txt (layout empty, bot idle, 0 acts, 0 subscribers, revenue 0, runway 9, `replay: match`).
Out-of-scope guidance seen mid-run (advisory notes): they asked for retakes and unwiring. I followed only what the task brief already says, and judged the rest on screen evidence.

## Screenshots
- 01-opening-1440.png: empty board, one hint line, parts rail with locked parts and unlock lines, six right-rail tabs.
- 02-loop-framed-1440.png: first board framed (F): worker cheap, deploy and production wired by dragging, deploy-to-production gap about 100 px at that zoom. The first ticket had shipped (Release 3 live on Day 0). Tile text is small after framing. This board's later state also had 3 incidents.
- 03-backlog-shipped-1440.png: ship-fit board, Day 47. Backlog tab: a waiting request (source, kind, "wanted 96%", "waited 1 d") and three "Shipped from requests". I moved the collector away from refinement before the shot.
- 04-incidents-news-1440.png: Production tab with three incidents with stage trackers and an outside-event log; top bar news line.
Fewer than five distinct stages were reached cleanly. Money stayed at the Money tab, which shows only a root tank, a price and "Fund".

## What a player can do at this commit
Place a part (rail click, then board click), wire by dragging port to port, write a ticket (30 min), Prompt, Deploy, Respond to incidents, Refine/Write ticket/Drop on backlog requests, tabs Queue/Backlog/Production/News/Readings/Money/Score. Parts unlock as the company grows (lint, merge, unit tests after the first deploy). Keyboard: Tab to a verb and Enter worked for Write ticket; N, I, F, Escape, arrows work on the board.
Missing: no Market tab, no marketing budget, no Launch verb, no gauges for codebase/debt/freshness, no tracker connector, no 3 of 5 plan marks seen. I did not reach merge/lint/unit tests in the layout I built (no merge step was required: a prompted change reached deploy and shipped).

## Observed on first board (empty start)
- Place worker cheap, deploy, production. Gap rule: nothing auto-wired at 100+ px; dragging port to port worked. The worker placed at click x=300 landed with its left edge at the board edge (x~182) and its input port labels (k, s, s, d, e) were clipped against the hatching.
- Write ticket 30 min, Prompt 20 min, ticket flowed on the belt to deploy ("1/20" on the belt). Deploy verb enabled once the item reached the part. Release went live. Balance moved $40,000 to about $39,600 over 3 days, dark days 0.
- Clock starts running on first placement; there is no pause until play starts (Pause appears at 1x).

## Bugs and rough edges
1. Queue count `1/20` sits on top of the belt item and the `in` label of the deploy tile (first board, 96 px gap). Repro: wire worker to deploy at ~240 px apart and prompt one ticket.
2. Worker tile placed near the board's left edge is clipped on its left side, with its port labels overlapping the hatching.
3. Selecting a part pans or shifts the board (about 23 px left), clipping the leftmost tile. Repro: click deploy on the first board.
4. The inspector overlay covers the right 240 px of the board; the production tile is hidden while deploy is selected.
5. The top bar news line gets a second row when news arrives; the board shifts down by about 20 px (page still does not scroll). Several news items are joined with `.` and `/`; the first view showed "Day 21: CI turned flaky.Day 20: A dependency went bad." run together in the page text.
6. ship-fit starts with parts crowded: two fixture tiles' port labels, belts and `hold` labels overlap each other. These are layout parts and I did not move them.
7. ship-fit board opened with 16x highlighted and the clock already running in a fresh tab; the speed seems carried over from the other tab.
8. Press Right after clicking a tile while a rail part was armed produced "Not placed: another tile already covers that place." with a red dashed "taken" ghost; the armed rail part stays armed after a placement, so one stray click places another part.
9. Collector wired straight to refinement keeps the Backlog empty. After Unwire, requests appeared. Nothing on the Backlog tab says so (it shows "No request waits.").
10. Incidents stay "Waiting for you" at Mitigate for 30,000+ min; Respond advances one stage per act.
11. Day 20 "dependency went bad" appeared in the News tab as "Day 20 01:29 ... Incident 1" while the top-bar line first showed it with the Day 21 item; I sampled every ~4 s of wall time (~1 day) so I cannot say it was on the day it landed.

## Plan checks
(a) Holds on both boards: scrollHeight 900 at 1440x900, board is the middle column and most of the screen.
(b) Partly. The top bar shows "Day 39: Traffic spiked." and the News tab and Production log keep each ("Outside event: traffic spike. Incident 3 is open."). Sampling was too coarse to prove same-day display. Board: ship-fit.
(c) Holds with caveats. Board: ship-fit with feedback collector, analytics, cost meter added. analytics showed subscribers 16 by Day 30, then requests filled the Backlog after the collector was unwired from refinement: each shows source ("From feedback collector"), kind ("feature"), "wanted N%", "waited 1 d". No true value, duplicate or injected flag appeared in the Backlog or the Production tab text.
(d) Holds. Board: ship-fit. Refine request 8 (120 min), Write ticket, Prompt (worker mid 7), the release went live as Release 9 (Day 45) with features live 4 to 5. The request moved to "Shipped from requests".
(e) Not reached: no plan with several pieces came up.
(f) Not seen: no gauges for codebase, debt, freshness on either board (no sensor for them was placed; none on the shelf that I saw).
(g) Not seen: no Market tab and no Launch verb. Readings did show "aware 555" and "awareness by month 516" in analytics.
(h) Not checked in full: the shelf rows I saw each have an icon and they look different; `bun run icons` not run.
(i) Holds on the text I read: the Production log uses third-person lines ("Incident 3 is open"); I saw no quoted instruction anywhere.
(j) Not reached: no tracker connector part on the shelf.

## taste.md issues
- Money tab at start shows "root tank 4,775 tokens add tokens Fund" without units on the money; runway only shows after cost meter. Fine by taste (sensor), but the label "add tokens" is jargon.
- "Worth not known" on shipped requests: short and plain, OK.
- Backlog empty text "No request waits." and the news line separators are plain. No exclamation marks or emoji seen.
- The page never scrolled; no modal tutorial appeared.

## Corrections after review
- Checks (e), (f), (g), (j) are skipped because their bullets are unmerged in docs/plans/factory-growth.md: (e) UP (plans as trees); (f) US (stocks on the floor); (g) UM (market and launches); (j) AB1, AB2 and UQ (tracker connector, questions). The missing Market tab is expected, not a bug. Disregard "Not seen" for these above.
- (h) covers only the parts on the shelf at this commit; `bun run icons` was not run, so (h) is unverified beyond what I saw in the rail.
- Screenshot 02 was taken on Day 53 after 03 and 04, so it is out of order, and its tile text is small after framing. It does not meet the readable-text rule. There is no clean first-deploy screenshot; the first-deploy stage was seen but not captured at a 160 px gap.
- Screenshot 03: I moved my own collector so it clears refinement. The ship-fit layout parts (fixture tiles, deploy, production) still overlap each other at their start positions; I did not move them, so 03 still shows touching labels and belts near those tiles. The layout starts out crowded.
- First-board finding: wiring worker done straight to deploy skipped my desk. The change reached deploy unmerged, Merge said "no change is held" and Deploy said "nothing is merged", with no message explaining why. A release still went live (Release 3, Day 0), so the Deploy verb's message and the shipping contradicted each other. I did not test the unwired Read, Merge, Deploy path.
- Analytics readings disagreed at Day 30 (sensor 3 h late, "± 10%"): users 17 but active 36; subscribers 16 but hobbyists 17 in the segment line. I did not check whether the noise explains this.
- Check (c)/(d) board and counts: ship-fit, subscribers 16 on Day 30; collector placed on Day 0 and was on the board throughout; the Backlog was empty until I unwired its output (about Day 42).
- Tab dumps I took with a generic selector were unreliable. The tab contents I quote come from later reads and screenshots, where tabs did switch.
