# Playtest: commit ec95de1e, 42 of 42 plan bullets merged

## How I ran it
- `bun install --frozen-lockfile`; `bun src/app/index.html --port 4342` (the `dev` script with a port). URL `http://localhost:4342/?seed=1`. Headless Chromium, 1440x900. Server stopped at the end.
- `/dark-factory/` on the dev server returns 200 with the same page (`<title>Dark Factory</title>`). The bun dev server answers any path, so this shows nothing about the real deploy path. Not checked: the production host.
- Play was pointer and keyboard on the page only. I ran 16x for about 12 game days.

## Screenshots (1440x900)
- 01-opening-1440.png: empty board, one hint line "First move: place a worker.", palette, queue, balance $36,000.
- 02-worker-placed-1440.png: worker cheap placed at board centre, queue buttons Prompt and Improve enabled.
- 03-production-placed-1440.png: worker, deploy and production placed and wired. The production panel sits above the board and the board is pushed down and clipped.
- 04-money-incident-1440.png: day 12 with four sensors placed. Balance $35,872, runway 8.7 months, revenue $0, a closed incident on release 74. The board sits below the fold.
- The 5th shot was not taken. Later states looked the same as 04.

## What a player can do at this commit
- Place a part by clicking its palette button. Write a ticket, Prompt, wait for the work to finish. A change shows under "Waiting for you". Merge it.
- Wire parts with the inspector "Wire from" select (or the port handles). Deploy fires "by hand", "on merge" or "on a schedule", with a strategy choice.
- Place deploy and production. Releases listed as Live or Failed. Place sensors (analytics, cost meter, metrics, monitoring); each shows readings and a "More from" disclosure.
- Clock at 1x, 4x and 16x with Pause. Fund the root tank, change the price.
- An incident arrives and Respond steps appear: diagnose, mitigate, fix, learn. The incident closed ("closed by you after 1,436 min"). Reputation 100% → 96%.
- Headless `bun run play --days 30 --seed 1` runs (layout empty, bot idle): 30 dark days, 0 deploys, revenue 0, cost 4000, runway Infinity, "replay: match".

## Missing or not seen
- No visible score or end state in 12 days. Not checked: running out of money.
- No subscriber ever signed up (see g).
- I did not use analytics-driven features beyond reading the numbers.

## Final-run checks
- (a) Fixed. With no monitor placed, no readings panel and no engine numbers showed. The always-on items are balance, clock, hours, dark days and what waits. Runway appeared in the header only after the cost meter was placed. After I placed analytics, cost meter, metrics and monitoring, each showed a summary row (subscribers, revenue, burn, deploys, merged, incidents, outage minutes, reputation) plus a "More from" disclosure with more numbers (visits, aware, ci credits, etc.). I did not see defect counts or hidden defects anywhere.
- (b) Partly stands. Palette buttons below the fold at 900 px: yes, the palette is cut off (cost meter's text runs off the bottom). The page scrolls (scrollHeight 1315 vs 900); a mouse wheel scrolls it. Keyboard: pressing `p` focuses the first palette button and scrolls to it; Tab then walks the palette. Reachable by both.
- (c) Stands. Placing production adds a full-width panel above the board, and the board starts around y=270. Parts in the first shot kept readable labels, but with sensors placed (04) the board is entirely below the fold at 900 px and the whole page scrolls. In 03 the worker is clipped at the board's left edge.
- (d) Stands. The clock runs from page load (Day 0 00:13 by my first read) and the start state is 1x running, not paused. There is a Pause button.
- (e) Stands. I clicked the palette at (400,300) after choosing worker cheap; it landed at board centre. Parts go to the centre on button click, no click point is used. Later parts (deploy, production) landed in a row in the centre.
- (f) Seen. A worker-to-deploy-on-merge path with no gate; about 39 changes merged. Release 74 failed, "Incident 1 found by monitoring" on day 10 09:27, and I clicked Respond through diagnose, mitigate, fix, learn. It closed on day 11 08:25 (1,436 min, 676 outage minutes).
- (g) Stands. Revenue stayed $0 through day 12 with 39 features live at price 20: aware 252, visits 115, signed up 0, subscribers 0. Whether that is balance or a bug I cannot tell. The balance fell from $36,000 to $35,872.
- (h) Clicks from the first screen to a first deploy: place worker (1), Write (2), Prompt (3), wait for the change, Merge (4), place deploy (5), place production (6), Wire in the inspector for production (7) and for deploy (8), set deploy to "on merge" (9: select). Deploy by hand was never tried. Before wiring, Deploy read "not possible now". So it is not one click; about 8 to 9 clicks, and the first deploy came from the "on merge" setting.
- First screen needs no instructions: mostly. One hint line, labelled buttons. A first-time player still has to find Write → Prompt → Merge in the queue panel and the Wire select.

## Bugs and rough edges
1. Wrong click point: part lands at board centre, not the click (check e).
2. Production panel and sensor panels push the board below the fold (check c). Repro: place production and the four sensors, open "More from" rows.
3. First-time failure: the first change was "failed" (worker cheap, no gate); Merge still accepted it. Not a bug in the model, but nothing on screen said why.
4. Revenue stays 0 with signed up 0 (check g). Repro: ship ~10 changes, place analytics, wait.

## taste.md
- Only copy I read all fits the voice: "First move: place a worker.", "Nothing waits for you.", "Release 74 failed. Incident 1 found by monitoring." No exclamation marks or emoji seen.
- "Never stop the clock because of a layout" holds; the clock ran throughout.
- "Never show a number the player has no sensor for": held (a).
- "An empty board is a finished screen: one line of hint, nothing else": held, but the palette stays full-height on the left and its descriptions run off the bottom.
- Prompt and Merge buttons are sentence case, one verb. Good.

## Addendum: limits of this run
- Headless: `bun run play --days 30 --seed 1` (empty layout, idle bot) ends with "dark days in a row: 30" and score "longest run of dark days 30" after 0 deploys and 0 features. An empty run gets the top dark-day score. Rough edge.
- Money: the cost meter read burn $4,128 a month and runway 8.7 months, but the balance fell only $128 in 12 days ($36,000 to $35,872). I did not run past day 30, so I cannot say whether burn is charged monthly or the two disagree.
- Incident (f): my auto-click loop pressed Respond at each step, so I saw the incident only in the production panel's log ("Release 74 failed. Incident 1 found by monitoring", "closed by you after 1,436 min") and not as it opened. The incident screenshot was not taken. Outage minutes read 676 against 1,436 min open; I did not check whether that is right.
- Revenue (g): I never read the price field's number while looking at revenue (the field showed 20 in screenshot 04). Revenue was $0 with analytics placed, visits 115, signed up 0.
- Placement (e): I did not check whether a second part lands beside the first or whether dragging moves a part. Deploy and production did land in a row.
- `/dark-factory/`: only the served `<title>` was checked; I did not load that path in the tab. The server is stopped.
- The one console pageerror (querySelector SyntaxError) came from my own selector. It is tool noise, not a game bug.
