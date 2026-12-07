# Playtest: commit 64a1e135, 25 of 37 plan bullets merged

## How I ran it
`bun install --frozen-lockfile`, then `bun src/app/index.html --port 4325` (the `dev` script plus a port). Headless WebKit tab at 1440x900. Run 1: `/?seed=1`, empty board. Run 2: `/?layout=ship-fit&seed=1`. The server is stopped. I took 4 screenshots (limit 5). I stopped the server once too early and restarted it; the second tab loaded the same saved game as the first, so my extra parts went onto the same Day 38 board.

## Screenshots
- 01-opening-1440.png: empty board with one hint line, shelf on the left, queue on the right.
- 02-first-part-placed-1440.png: first worker placed, clock started. The tile sits against the left board edge and its input port labels are crushed together.
- 03-incidents-open-loop-1440.png: ship-fit board with my feedback collector, refinement and worker added. Two open incidents wait in the queue, and a news line sits in the top bar.
- 04-backlog-shipped-request-1440.png: Backlog tab, "Shipped from requests" entry (source, kind, wanted %).

The first-release shot (deploy and production wired) was not kept. After Fit its text was about 8 px and unreadable.

## What a player can do at this commit
Empty-board run, all done through the UI:
- Place a worker; Write ticket; Prompt; Read (the change came back failed, no gate looked at it); Merge anyway.
- Shelf unlocks after the first merge: deploy, production. Place both, wire worker -> deploy -> production, press Deploy. Release 2 went live.
- Monitoring unlocked after the first deploy; I placed it and it read 0 incidents.
- Ran to day 3 with the clock at 16x. Dark days stayed at 0 (idle days do not count). News tab: "No outside event has landed." Money tab showed a price field, a tank and Fund. I could not exercise those: no money came in.

Ship-fit board:
- Added analytics, cost meter, feedback collector, refinement and worker cheap. Wired collector -> refinement -> worker -> deploy by dragging; every drag drew a wire.
- Subscribers: 0 until about day 10, 3 on day 18, 8 on day 24, 17 on day 30.
- Day 20 and day 21 each brought an incident ("A dependency went bad", "CI turned flaky"). Respond moved each through diagnose, mitigate, fix, learn on repeated presses and 6 s of clock each.
- A request, "Request 4, feature, From feedback collector, wanted 57%, Worth not known", reached the Backlog tab as "Shipped from requests". With collector -> refinement wired, the request went through refinement and worker and shipped. I did not step the refine act by hand.

Headless `bun run play --days 30 --seed 1` (layout empty, bot idle): `play.txt` is the full output. It reports acts 0, revenue 0, cost 4000, ended no, dark days 0, digest 27687f86, replay match.

## Checks
- (a) Holds. scrollHeight = innerHeight = 900 on both boards; the board fills most of the screen. The news line makes the top bar two lines tall and everything below shifts about 20 px. There is no scroll.
- (b) Partly. The top bar lists the two events ("Day 21: CI turned flaky. / Day 20: A dependency went bad.") and the News tab keeps both. I saw them only after paused-time checks, not on the day they landed, so "announces on the day" is unconfirmed. The two events appeared in one line, newest first.
- (c) Partly. Board: ship-fit. My collector was wired to refinement, so requests went straight on and the Backlog tab showed none waiting; that is my wiring, not a failure of the check. (The collector's own text says requests wait in the backlog only when it is unwired.) After I unwired it, a request appeared as "Request 4, feature / From feedback collector, wanted 57% / Worth not known" under "Shipped from requests": source, kind and wanted % show; a wait time does not. The queue later listed "Request 8, feedback collector 7", which I did not open. I saw no hidden field, but only looked at one row.
- (d) Partly. Request 4 went through refinement and a worker and shows "Shipped from requests". I did not do the Refine verb by hand, because no request sat waiting in the backlog when I looked.
- (e) UP is merged; attempted on ship-fit (day 38+), not confirmed. I placed planner, two worker cheaps and a join, and wired planner -> workers and workers -> join by dragging. I dragged from the `gave up` port of the planner and of both workers instead of `done`, because the ports sit 20 px apart, so the join never received a change and I never saw an "N of M". A ticket moved into the planner (Move, with the planner selected) produced 2 changes at worker cheap 11 `done`. The join tile read `idle`. I did not rewire `done` and rerun.
- (f) Skipped: US "Stocks on the floor" is not merged. The shelf has six sensors (`bun run parts`), none for codebase size, debt or freshness.
- (g) Skipped: UM and V2 are not merged. No Market tab exists, as expected.
- (h) Skipped: UI3 "Icons for the growth parts" is not merged. For the record, `bun run icons` lists 9 parts still on a role icon: advisor, chat connector, doc gardener, join, knowledge base, merge queue, planner, refinement, tracker connector.
- (i) Holds on what I read: the request text I saw was a source, kind and percentage. I saw no quoted instruction anywhere.
- (j) Not tested. UQ (screen support) is not merged; AB1 (tracker connector) and AB2 (questions) are. The tracker connector is on the shelf but I never placed it. No question was seen.
- (k) Fails. Wires are double-line belts with chevrons and items riding them, not thin lines. Port names show on every part all the time, not only on hover, selection or wiring. After Fit, board text is about 8 px. Smallest DOM text measured at 100% zoom is 11 px.

## Bugs and rough edges
1. Zoom and Fit shrink board text below 11 px. Press `f` with 3 parts on the board: tile and port text is about 8 px.
2. Port labels collide. A worker's left ports (rework, tickets, requests, hold, advice, tools) are stacked about 9 px apart and overlap, at every zoom. On the ship-fit board the two fixtures' output labels (tickets, changes, releases, done) overlap the wires and the deploy input labels, 20 px from deploy.
3. A part placed with a click near the left edge snaps flush to the board edge (worker tile left edge 183 px, board left 181 px). Its left-hand ports and labels clip. Placing at x=300 produced this.
4. A second tile placed beside another is positioned by its centre. Deploy dropped at x=700 landed 100 px from the production tile placed below it. I moved parts by hand. Dragging a tile moved it; a drag that started on a wire panned the board instead (seen once with deploy).
5. Backlog row shows "Worth not known" and no time waited, though the plan describes how long it waited.
6. The `-` key zooms out; `=` and `+` did not zoom back in for me. Fit was the only way back.
8. Placing a planner beside analytics auto-wired the planner's `hold` port to an analytics signal ("Held by analytics 5: it starts no new work until the signal drops"). Placing a worker beside the feedback collector and refinement did not. I unwired it.
9. A drag that starts on a tile near another tile can move that tile (the planner jumped 199 px and landed against worker cheap 11) or pan the board. The ship-fit board starts with 20 px between the fixtures and deploy, and a part dropped near them can end up touching.
10. Late in the run, after Escape and Shift+Arrow presses, the rail and top-bar text stopped painting in my screenshots (boxes with no text; the DOM text was still there). I did not isolate it.

## Taste.md breaks
- Belts with chevrons and always-on port labels go against the 2026-12-06 decision (thin arrowed wires, ports on demand).
- Board text under 11 px after Fit.
- Top bar grows to two lines when news arrives, so the page layout shifts.
- Otherwise copy was plain: no exclamation marks and no emoji in what I read.

## Not done
- Keyboard-only task: not done. The board's help text names the path (P, Enter on a rail entry, arrows, Enter; Wire to control in the panel) but I used the pointer throughout, apart from `f`, `-`, Escape and Shift+Arrow.
- Gaps and text sizes above are read off screenshots, except the 11 px smallest-DOM-text figure; I did not measure tile gaps from the DOM.
- Check (e) and (d) by hand (Refine, Write ticket, Prompt, Merge, Deploy from a request) were not finished.
