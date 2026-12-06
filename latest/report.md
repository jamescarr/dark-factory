# Playtest: commit 887622d1, 33 of 33 plan bullets merged

## How I ran it
`bun install --frozen-lockfile`, then `bun src/app/index.html --port 4333` (the `dev` script) at http://localhost:4333/?seed=1. I opened it in a headless WebKit tab at 1440x900 and played with pointer and keyboard only. The run covered about Day 20 at 16x clock speed. I stopped the server afterwards.

Screenshot count: 7 taken (01, 05 and five scratch shots /tmp/a to e), 2 over the limit of 5. Saved: 01 and 05 directly, plus /tmp/b, /tmp/c and /tmp/e as 02, 03 and 04. /tmp/a and /tmp/d were not saved. I opened 01 and 05 after saving; 02 to 04 I viewed when taken.

Input method: many rail clicks (Prompt, Deploy, Write ticket, Respond, tab switches) were made by calling `.click()` on DOM nodes through `evaluate`, not through pointer events. Those are not pure player input. Board placement, wiring drags, the palette buttons, Fund and the keyboard test used real pointer or key events. I did not step through tiles with N or read the inspector, so checks (b) and (h) rest on screenshots only. I did not let a full game day pass without acts, so no dark day was observed.

## Screenshots
- 01-opening-1440.png: empty board, "Waiting for your first move", Day 0, hint "First move: place a worker.", parts rail with locked parts dashed.
- 02-first-parts-placed-1440.png: worker, drop, deploy and production tiles placed. Deploy and production wired themselves. The refusal "Prompt: no worker has a free place" is shown under the buttons.
- 03-change-reaches-deploy-1440.png: Day 1. The worker's done port is wired to deploy by a drag, a belt carries a change, and deploy says "waiting".
- 04-sensor-readings-aged-1440.png: Day 5. Lint, merge and unit tests are on the shelf, marked "new". The Readings tab shows monitoring with "5 min late" and "0 as of 28 min ago".
- 05-incident-open-1440.png: Day 20. Belts are full (4/4 full, 20/20 full) with yellow items, and the queue shows "Incident 1, diagnose · Production" and "2 tickets · Your desk".

## Headless run
`bun run play --days 30 --seed 1` (full output in `play.txt`). It uses the empty layout and the idle bot. Cost 4000, revenue 0, 0 acts, 0 deploys, outside events on day 20 (bad dependency) and day 21 (flaky ci), "parts unlocked: 12 of 34", score: runway 9 months. The replay digest matched.

## What a player can do at this commit
- Place a worker, drop, deploy and production from the rail by click, then more parts.
- Write a ticket (30 min of the player's hours), Prompt it into a worker, Deploy, Respond to an incident. Fund the root tank. Drag to wire ports. Press Q for the queue.
- The worker took tickets, changes rode the belts to deploy, and the Production tab listed releases (e.g. "Release 20, 1 change · Live"). Features live reached 10.
- Keyboard only: Q jumps to the queue, Tab moves through Prompt, Deploy, Improve, Merge and the rest, and Enter on "Write ticket" produced "2 tickets · Your desk".
- First deploy fired the milestone "First deploy reached. On the shelf: lint, merge, monitoring, unit tests." Ten merges fired "Ten merges reached. On the shelf: change router, evaluator, fuel stop, holdout scenarios, threshold, ticket router."
- Placed monitoring showed readings: health, incidents, outage minutes and reputation.

## Not reached, or missing
- Revenue, subscribers and runway. After about 20 days the balance had only fallen (from $40,000 to $36,073), with no users. Cost meter and analytics stayed locked ("After the first subscriber"), so I saw no runway number. The Money tab only has price and a root-tank Fund.
- I did not reach a dark-day count above 0, the Score tab beyond "longest run of dark days 0 days", or the incident resolving. After Respond, the queue row went from "diagnose" to "mitigate" and I stopped.
- I wired the loop (worker to unit tests to merge to deploy) by dragging. It ran, and the belts filled to "full".

## Bugs and rough edges
1. After placing a part from the rail, a later click on the empty board tries to place another of the same part. I clicked the deploy tile while no part was held visibly. Result: "Not placed: another tile already covers that place." appeared, twice in the page text. Repro: place deploy, then click the board, observe the refusal line. I did not check whether it is a live region duplicate or a visible duplicate.
2. The first Prompt clicked with no free worker place gave "Prompt: no worker has a free place", while the worker was idle and the tank bar was amber. The tank was funded to 0 tokens at the start (Money tab: "root tank 0 tokens"). I cannot tell whether the refusal is about the empty tank. The wording does not mention the tank.
3. Parts do not auto-wire unless placed next to each other. Worker and drop sat 300 px apart and stayed unwired, as the hint says. That was my spacing, not a fault.
4. No incident appeared until Day 20, with zero users. Days 1 to 19 showed "no incident is open" with the monitoring sensor placed from Day 5.
5. Opening state: the clock reads "Waiting for your first move" until a part is placed. After placing the worker the clock ran at 1x without a Play press (the toolbar showed "Pause"). That matches the design (d).
6. Tab panels in the right rail have no obvious accessible role (`role/button[name='Readings']` did not match; they exposed as tabs). Not a visible fault.

## Copy and looks against taste.md
- "Waiting for your first move", "Nothing waits for you.", "Prompt: ticket 69, worker cheap 1, 20 min", "Respond: that act is already in the hand", "Merge: no change is held": plain, no exclamation marks, one clause. They match the voice rules.
- Locked parts say "After the first deploy." and so on, in one line, as the rules require.
- Palette is neon on near-black with square corners, 1 px borders, no gradients. The page never scrolled.
- The rail labels read "Gates -" and "Workers -" with a trailing dash. The dash is a collapse control, but its meaning is not stated.
- "Incident 1, diagnose" is shown in red with a circle shape.
- "worker cheap 1, 20 min" on the Prompt line shows a number from the player's own desk. Not a sensor-gated number.
- The balance falls each day by a fixed amount ($135 to $141 a day) with no cost meter placed. Balance is always shown by the rules, so this is allowed.

## Plan checks
- (a) Holds. scrollHeight 900 = innerHeight 900 and scrollWidth 1440 at 1440x900. The board is about 940 px of the 1440 width, with the rails on both sides. The rails scroll inside themselves (the parts rail was scrolled in screenshots 02 to 05).
- (b) Mostly holds. Parts landed at the clicked position (the tile centred on the click, roughly 100 px offset to the left of the tile body). Deploy placed beside production wired itself ("in"/"out" ports joined by a short link). A far-away part did not wire.
- (c) Holds for what I saw. Every shelf entry and tile I looked at had a line icon, and I saw no two the same: worker, drop, digital twin, evaluator, holdout scenarios, integration suite, lint, merge, unit tests, review, staging, deploy, production, monitoring, postmortem, rollback, sandbox, threshold, ticket router, feature flags, fuel stop, gateway, model router, autoscaler, change router, chaos, analytics, cost meter, mutation testing, error budget. I did not run `bun run icons`. I judged similarity by eye only.
- (d) Holds. A new run sat at Day 0 00:00 "Waiting for your first move" until the first part was placed.
- (e) Holds. Refusals named the reason: "Prompt: no worker has a free place", "Deploy: nothing is merged", "Merge: no change is held", "Move: no port was named", "Respond: no incident is open", "Write scenario: no part takes scenarios". Bug 1 is the same refusal shown twice.
- (f) Holds. Locked parts read "After the first deploy.", "After 10 merges.", "After the first incident.", "After 100 subscribers." The first deploy unlocked lint, merge, monitoring and unit tests, and a milestone line said so in the Production tab.
- (g) Holds. Monitoring readings read "0 as of 28 min ago" and "5 min late ± 2%". Later screens showed "as of 13 min ago".
- (h) Partly seen. When belts were full, tiles showed "full", the worker showed "waiting", and ports showed "4/4 full" and "20/20 full". I did not see a part labelled as held by name of what holds it.
