# Playtest: factory-growth, commit 092422dd, 30 of 37 bullets merged

## How I ran it
`bun install --frozen-lockfile`, then `bun src/app/index.html --port 4330` (`bun run dev` with a port) at http://localhost:4330/. Headless WebKit tab at 1440x900. Boards: the empty board (`?seed=1`) for the first-run checks, and `?layout=ship-fit&seed=1` for the checks that need users. Server stopped at the end. Screenshots lagged one step behind the page in a few cells, so I re-shot before saving.

## Screenshots
- 01-opening-1440.png: opening view. Empty board, one hint line ("First move: place a worker."), Day 0 "Waiting for your first move", locked parts listed with unlock lines.
- 02-first-deploy-1440.png: empty-board run after the first change was merged and deployed. worker -> deploy -> production, production "working", Day 2.
- 03-backlog-news-1440.png: ship-fit board, Day 39. Backlog tab with a request (source, kind, wanted 91%, arrived today) and a shipped one. News line in the top bar reads "Day 39: Traffic spiked."
- 04-incident-1440.png: ship-fit board, Day 42. Production tab with Incident 3 (traffic spike) at the Diagnose stage and the Respond button. Two earlier incidents were already closed.

Only four distinct stages were worth a shot. A money picture needed no extra frame (Readings text is in the notes below).

## What a player can do at this commit
Done with pointer and keyboard on the page:
- Place a part from the shelf (click the entry, then the board). Parts unlock by milestone with a one-line reason.
- Write ticket, Prompt, Read result, Merge, Deploy, Re-prompt, Respond (staged: diagnose, mitigate, fix, learn), Launch.
- Wire by dragging port to port. Deploy "in" only took the worker after I wired it by hand. The Queue buttons say why when refused ("Deploy: nothing is merged").
- Clock: Play/Pause, 1x/4x/16x. Day counter, balance, runway (after cost meter), hours left, dark days.
- Readings tab (analytics, cost meter) with a lag and an error margin, Score tab, Production tab (releases, incidents, log), News tab.
- Empty board: first prompt result failed twice ("failed, no gate looked at it"). I merged a failed change anyway. No incident came from it in 8 days. Balance fell by rent only. No subscriber arrived in 8 game days with 2 features live.
- Keyboard only: Tab focused Launch (button label "Launch: 120 min"), Enter queued it ("In hand: Launch, 100 min left"). Worked.
- Ship-fit board: subscribers 1 at Day 16, 18 at Day 30, 49 at Day 44. Two incidents landed Day 20 and Day 21 (news: "A dependency went bad.", "CI turned flaky."), both closed by me through Respond. A third (traffic spike) landed Day 39.

Missing or not reached: no Market tab. Money tab has price, root tank and Fund only. Join, planner and tracker connector were not tried (see checks).

## Bugs and rough edges
1. Part lands clipped at the board's left edge. Steps: empty board, place worker cheap by clicking near x=300. The tile sits against the left edge and its six input port names ("k s s d e s") stack unreadably. Later parts clicked at x=300 also sat with their "in" label cut by the board edge.
2. The game snapped a part against another. Steps: place deploy, then production to its right. Production landed ~50 px from deploy, wire and labels ("done", "scale", "in") overlapped. Dragging it away moved the whole view as well as the tile (the board panned about 95 px).
3. Port names on a selected tile overlap. Select worker cheap: "rework, tickets, requests, hold, advice, tools" are about 10 px apart and overprint.
4. Worker output labels ("done", "gave up") are cut by the board's right edge when the worker is near the right edge.
5. (UF not merged, so expected.) Wires are not thin lines. Every wire (tickets, changes, releases, requests) draws as a double rail with chevrons and a thick outline, like the old belts. The queue count "1/20" overlaps the "in" label on worker -> deploy.
6. Top bar content scrolled inside itself once (about 420 px) after I dragged a tile: speed buttons and readouts drew twice and clipped. It recovered on the next click. Not reproduced.
7. The ship-fit starting layout puts tiles 20 px apart: "tickets / changes / releases / done" labels print over each other next to the wires. I did not move them (rules).
8. "feedback collector" tile title is cut to "feedback collec…".
9. A news row appears in the top bar once events exist and the top bar grows. The board then zooms out and tile text looks about 8-9 px (04 screenshot: tile titles and port names well under 11 px). The board is a canvas, so I could not measure it; this is an estimate from the screenshot.
10. Clicking the 16x button did nothing once while a part was selected; later it worked. Pause is a toggle that turns into Resume, and clicking 4x while paused does not resume.
11. A first-time player gets no cue that a worker's output must be wired to deploy: Deploy says "nothing is merged" while a merged change sits in the queue.
13. Opening `?layout=ship-fit&seed=1` in a fresh tab after an earlier tab had played that URL resumed the saved run (Day 47, my earlier parts, two incidents open) instead of starting the layout. Two tabs on the same origin shared one save.
14. Prompt always targets the first worker ("Prompt: incident 3, worker cheap 9" was the label once an incident was open); with several workers or a planner there is no way in the Queue to choose which gets the ticket.
12. Subscribers did not arrive on the empty board in 8 days; there is no hint why (only unlocks mention subscribers).

## Copy against taste.md
- "Waiting for your first move" and the empty-board hint follow the voice.
- No exclamation marks or emoji seen.
- Port names are not hover-only: they show on every tile while nothing is selected or hovered (bugs 1-4 come from that).
- Never-show-hidden: no request hidden field (true value, duplicate, injected) appeared in the Backlog or elsewhere I looked. "wanted 91%" is the on-screen worth.
- Wires, port names and text size: UF is not merged; see bugs 5 and 9.

## Checks for this plan
(a) Page never scrolls, board most of the screen: HOLDS. scrollHeight = innerHeight = 900 on both boards. Rails scroll inside. With the news row the board shrinks a bit but is still most of the screen.
(b) News line announces outside events and News tab keeps them: PARTLY. After events had landed, the top row shows "Day 21: CI turned flaky. / Day 20: A dependency went bad." and the News tab lists both with an incident button. I did not catch the line on the exact day it landed (the clock ran at 16x between my looks); "Day 39: Traffic spiked." was on screen on Day 39. Empty board: "No outside event has landed."
(c) Collector fills Backlog with source, kind, wanted, wait: HOLDS (ship-fit board). My first collector was wired to a refinement and the Backlog stayed empty ("no request waits"); an unwired second collector filled it. Entries read "Request 10, feature / From feedback collector, wanted 62%, waited 1 d" and "arrived today". No hidden field shown.
(d) Refine and ticket, ships by UI alone: HOLDS for ticket. Refine said "every held request is already clear" (disabled) on request 6. Write ticket from request 6 -> Prompt -> it went through worker -> deploy -> production; features live went to 6 and the request moved to "Shipped from requests" with "Worth not known". I added a wire from my worker's done port to the starting deploy's input to do this.
(e) Plan mark (UP merged) and join "3 of 5": NOT CONFIRMED. On the ship-fit board (a reopened `?layout=ship-fit&seed=1` tab resumed the saved Day 47 run, see bug 13) I placed planner, one worker cheap and join, and wired planner done -> worker tickets and worker done -> join in through the panel's Wire controls; both wires were accepted (a join takes the worker's changes). I could not get a ticket into the planner (Prompt always picked the first worker), so no plan was split and no mark or "N of M" count appeared. A second worker would not fit beside the starting parts. Planner has `done` and `gave up` ticket outputs only.
(f) Gauges (US merged) only while a sensor reports: PARTLY. With only analytics and cost meter placed, no codebase size, debt or freshness gauge showed on any tile or panel. I did not place a sensor that reports them, so the gauge appearing is not confirmed.
(g) Market tab with budget and Launch: SKIPPED, not merged (UM, plan line 71). Observed only: no Market tab; Launch exists as a queue act (engine verb) and analytics shows "aware 1,032", "launch lift 421". Rise and fall of awareness not observed.
(h) Own icon per part: SKIPPED, not merged (UI3, plan line 75). For the record, `bun run icons` lists 12 parts on a role icon, and join, knowledge base and notes file look alike on the shelf.
(i) No text quotes a hidden instruction: HOLDS for what I saw (news, incident log, backlog, queue). I met no injected request.
(j) Tracker connector worker: engine side merged, on-screen questions/connectors SKIPPED (UQ, plan line 212, not merged). I did not place a tracker connector. Worker panel has `takes` and `order` selects; no work was pulled without a Prompt in my runs.
(k) Thin wires, port names on demand, >= 11 px: SKIPPED, not merged (UF, plan line 216). Seen and reported as rough edges only: chevron rail wires, always-on port names that overlap, board text about 8-9 px after the news row appeared.

## Headless run
`bun run play --days 30 --seed 1` (layout empty, bot idle): day 30, cost 4000, revenue 0, acts 0, dark days in a row 0, months of runway 9, incidents waiting for a hand 2, digest d31f5fde, replay: match. Full output in transcript.log is the browser notes; run output ends with "score: longest run of dark days 0, months of runway 9, margin none ..., scale tier reached none".


## Caveats
- Check (c): my first collector was wired into refinement, so its requests never reached the Backlog; an unwired second collector filled it, as the part's own text says.
- Check (d): I wired my worker's done port into the layout's existing deploy input. That is an added wire on a starting part; I did not verify the layout's original wires survived.
- Screenshots lagged the DOM in some cells. 02-first-deploy shows Day 2 with production working and its tiles close together (production sits ~50 px from deploy; labels crowd). It was not retaken.
- The viewport was opened at 1440x900; an `[900, 900]` readout was scrollHeight and innerHeight.
