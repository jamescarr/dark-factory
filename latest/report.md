# Playtest: factory-growth, commit 41cbef9f, 20 of 36 bullets merged

## How I ran it
- `bun install --frozen-lockfile`, then `bun src/app/index.html --port 4320` (the `bun run dev` target). It served at http://localhost:4320/ and I stopped it at the end.
- Headless WebKit tab at 1440x900. Run 1: `?seed=1` from the empty board. Run 2: `?layout=ship-fit&seed=1`.
- Board is a canvas. I drove it with pointer, with the rail's Place buttons, and with the keyboard for one task (see below).
- Headless `bun run play --days 30 --seed 1`: full output in `play-30d-seed1.txt`. It is layout `empty`, bot `idle`: 0 acts, 0 deploys, revenue 0, outside events 2 (day 20 bad dependency, day 21 flaky ci), runway 9 months, digest b1e4b517, replay match.
- Screenshots: headless WebKit sometimes returned a stale frame (the header clock did not match the page text). I re-shot until the frame matched the page.

## Screenshots
- 01-opening-1440.png: empty board, "First move: place a worker.", Day 0, parts rail with locked parts and unlock lines, queue verbs.
- 02-loop-running-1440.png: worker cheap wired to deploy wired to production (Day 8), Production tab, a release queue on the belt, unlocks listed on the shelf.
- 03-news-line-wraps-bar-1440.png: ship-fit board, Day 20, news line "Day 20: A dependency went bad." in the top bar. The bar wraps and overflows (bug 1).
- 04-incidents-open-1440.png: ship-fit board, Day 40, Production tab with three incidents at different stages (Detect, Diagnose, Mitigate) and Respond buttons.

## What a player can do at this commit
- Opening: empty board with one hint line. Only worker cheap, drop, deploy and production can be placed. Other parts show their unlock line.
- Place parts from the rail: click the part, then click the board. Wires either self-wire or can be dragged from port to port (I dragged). The first deploy and 10 merges each unlocked parts, and Production listed them.
- Write ticket, Prompt, and Deploy all work from the Queue tab. The verbs queue timed acts (for example "Prompt: worker cheap 1, 50 min"). A disabled verb states why.
- Keyboard: I focused Deploy with `focus()` and pressed Enter. It gave "Deploy queued." Nothing was needed from the pointer for that act.
- With worker cheap, deploy and production, the loop ran. I let it run for 8 game days, and later 40 days on ship-fit.
- Money: balance, runway and a news line show. The Money tab shows only price, root tank and Fund before a sensor is placed. On ship-fit with `cost meter`, runway and burn showed. `analytics` showed subscribers (5 at day 20).
- Incidents: Production tab lists stages Detect, Diagnose, Mitigate, Fix, Learn, with Respond per incident. Respond: "the incident has not been found yet" is shown before detection. My Respond moved Incident 1 from Diagnose to Mitigate.
- Backlog tab and a request: with the collector's output unwired, "Request 4, feature. From feedback collector, wanted 57%, arrived today" appeared on day 34. It shows source, kind, how wanted, and wait. No hidden field (true value, duplicate, injected) appeared in the panel, the tooltips I saw or the board. I did not read the DOM for them.
- Request to ticket to ship: Refine, then Write ticket, then Prompt "ticket 4, worker mid 7", then Deploy shipped it. Features live rose from 15 to 16 and Release 32 went live. I did this by UI only.
- Missing or not reached: Merge verb never needed (changes merged on their own). There is no Market tab, marketing budget or Launch verb. There is no plan mark and no "x of y" join count (join is locked until 50 merges; I never reached it). I saw no gauges for codebase size, debt or freshness. Tracker connector and worker questions: locked until 10 merges on the empty board and not exercised.

## Checks
- (a) Holds. `scrollHeight` is 900 on innerHeight 900 on both boards, scrollY 0. The board fills most of the screen. After the first news item the top bar grows to two rows and pushes board and rails down by about 20 px (bug 1). The page still does not scroll.
- (b) Holds. The top bar showed "Day 20: A dependency went bad." (ship-fit board). The News tab kept it: "Day 20 01:29 A dependency went bad. Incident 1". Later events were added, newest first (day 21 flaky CI, day 39 traffic spike). The bar line is a list of all events and never clears.
- (c) Holds, with a caveat. Board: ship-fit, with feedback collector, refinement, worker mid, analytics and cost meter added. Subscribers were 5 at day 20. No request appeared in the Backlog tab by day 33 while the collector was wired to refinement. The refinement part took them first (collector said "1 for you" only after the unwire). After I unwired, a request showed in Backlog on day 34. The Backlog tab is empty by default when a refinement part is wired, so it is easy to read as broken. The selected request row renders as light text on a cyan fill (rail, "Waiting for you"): the second line is barely readable (see bug 3).
- (d) Holds, on ship-fit. Backlog request to Refine to Write ticket to Prompt to Deploy, all with buttons. The "Refine" verb did not appear to do anything for a while. In the Queue, the verb label is the only feedback ("Refine: request 4, 120 min"), and the "In hand" line stayed "Nothing" while it ran at 16x. Once done, the verb said "every held request is already clear."
- (e) Attempted, not confirmed. Board: ship-fit with planner, join, worker mid, tracker connector, analytics added. Write ticket then Prompt on the planner finished one item (`planner 6, done`) and held it at the planner's output as "1 for you" (an item waiting for me). My drag from the planner's `done` port to the join's `in` port, 110 px apart, made no visible belt. I saw no shared mark and no "x of y" on the join. I did not get a plan split into pieces in the time I had.
- (f) Not reached. I did not place a sensor that reports codebase size, debt or freshness. No gauge showed with analytics and cost meter placed. Readings listed only subscribers, revenue and burn.
- (g) Not present at this commit: no Market tab (tabs are Queue, Backlog, Production, News, Readings, Money, Score). I cannot say whether the bullet has merged.
- (h) Partly seen. Parts I saw in the rail each had an icon and none looked the same at a glance. I did not check all of the shelf side by side, and I did not run `bun run icons`.
- (i) Holds for what I saw. Request and incident text was in the third person ("A dependency went bad.", "Found through churn"). I did not see any request's hidden instruction.
- (j) Attempted, not confirmed. Board: ship-fit. I placed a tracker connector and dragged its `tools` port to worker mid's `tools` port; a belt with a `1` badge showed. The Backlog was empty (no request had arrived, since I ran only 1 game day), so I could not see the worker pull from it. I saw no question, so I could not test the ask, the second ticket or the return. The bullet UQ (questions on screen) has not merged, and the plan lists no screen for questions yet; Answer read "no question waits for the player".

## Bugs and rough edges
1. News line breaks the top bar. Steps: open `?layout=ship-fit&seed=1`, run at 16x to day 20. The bar becomes two rows, the news line sits on row 2, and on day 20 the bar is overflowed (the clock row showed "dark days in a row 1 da" cut off at the right, and the news line was cut to "ent bad." on the left). Board and rails shift about 20 px down and the rail bottoms are cut off. This breaks "the page is one viewport" (taste.md) in spirit, because the layout jumps.
2. Parts snap against the board edge. On a fresh board, a worker clicked at x=260 landed with its tile's left edge at the board's left edge (x=181), and so did production. The game did not say it snapped. On ship-fit, collector, worker mid and analytics also landed against the left edge. `feedback collector` is truncated to "feedback collec…" on its tile.
3. A selected request in the "Waiting for you" list shows light text on a cyan fill; the second line is nearly unreadable.
4. Spacing: after a three-part row (worker, deploy, production), the third tile does not fit in the board at a readable zoom (a 160 px gap plus tile width runs past the board's right edge). I wrapped production to row 2. The belt from deploy to production runs below row 1 and loops back around, which is readable but not left to right. At the zoom that fits three tiles in a row, tile text is about 8 px.
5. Queue counts such as `14/20` and `2/20` draw on top of the belt's items between worker and deploy (02 shows the count overlapping yellow items). On ship-fit, port labels of the preloaded fixtures overlap each other and the belts ("tickets", "changes", "releases", "done"), and the worker's six input ports sit about 9 px apart (rework, tickets, requests, hold, advice, tools), so dragging to one is fiddly. The cost meter tile sits 21 px below analytics because the board edge clamps new parts. I did not move them: the layout parts could not be rewired.
6. Wires drawn across tiles on ship-fit: my refinement-to-worker wire passes over the fixture and deploy tiles.
7. Verb feedback is thin: Refine and Write ticket queue an act, but "In hand" shows "Nothing" while they run, and the Backlog tab's own Refine button gave no visible response when clicked once (the Queue tab's did).
8. Respond on a held incident advanced a stage only. Two incidents sat at 28,000+ open minutes because nothing ran them down. This is the model working, not a bug, but there is no hint that each Respond is one stage.

## Copy and looks against docs/product/taste.md
- No exclamation marks or emoji seen. Verb refusals state why in one clause ("Deploy: nothing is merged"). Good.
- "Waiting for your first move" and the empty-board hint are one line each. Good.
- The two-row top bar and its permanently growing news list break "the page is one viewport" feel (bug 1).
- Tile text at zoom-out is below the 14 px base and is hard to read. Selected-row contrast is poor (bug 3).
- No tour or modal appeared. The clock ran while I placed parts on the first board (Day 0 00:36 after three parts); taste.md says a new run waits until the first move, and it did wait until the first placement.

PLAYTEST DONE /Users/jamescarr/.local/state/factory/playtests/factory-growth/20-41cbef9f

## Addenda after review
- (e) wiring note: I put the join between planner and worker. The join holds changes, so it belongs after the worker (planner, worker, join, deploy). My (e) attempt used the wrong order, so it says nothing about whether "N of M" works. (e) is still unconfirmed.
- Possible taste.md violation: the Production tab shows "features live 1" on the empty board with no sensor placed, and analytics is the part that lists features. Not verified further.
- Units: incidents show open time as "29,332 min" after days. Hours or days would read better.
- The repeated "Prompt: incident 2, worker mid 7" lines in my log came from my own loop clicking the Prompt verb every pass. They are not game behavior.
- Viewport: every screenshot was 1440x900 (the tool printed that size). The `[900, 900]` I printed was scrollHeight and innerHeight.
- 02-loop-running-1440.png still shows the `14/20` count drawn over belt items between worker and deploy. At a 230 px gap the count sits on the belt, so this is a layout bug and not a spacing error of mine (bug 5). I did not retake the shot.
