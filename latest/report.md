# Playtest: floor-fit, commit 762f87a6 (4 of 4 plan bullets merged)

## How I ran it
`bun install --frozen-lockfile`; `bun src/app/index.html --port 4304`; headless WebKit tab at 1440x900. Board 900x846 at (220,48). Main run `?seed=1` (empty board, $40,000). Second run `?layout=ship-fit&seed=2` for users/incident. Server stopped at the end. `bun run play --days 30 --seed 1` output is in play.txt (layout empty, bot idle: 0 acts, cost 4000, revenue 0, digest 0398478f, replay: match).

## Screenshots (1440x900)
- 01-opening-1440.png: empty board, "An empty floor. Any part can go first.", three starting-cash choices.
- 02-loop-wired-deploy-waiting-1440.png: six tiles in two rows plus deploy/production in a third row, worker->review->merge->deploy->production wired; a change waits at deploy (1/20 on the wire), selected worker shows its six port names inside the board.
- 03-first-release-live-readings-1440.png: Day 4, release 2 live, Readings rail (analytics, cost meter, monitoring).
- 04-day12-failed-change-waiting-1440.png: Day 12, a change failed at review and waits ("1 for you" on the wire), subscribers 0.
- 05-incident-diagnosed-mitigated-1440.png: ship-fit seed 2, Day 14, Production tab: Incident 1 with Detect/Diagnose/Mitigate done, Fix next.

## What a player can do here
Pick starting cash; place parts; write a ticket (takes game time), Prompt a worker, read the failure at review, Re-prompt/Read/Move; Improve template (template 0.8 -> 0.85); merge happened by the wired merge part; Deploy act; release went live; Launch; Readings (sensors report late and with error); Money and Market tabs; incident detected by monitoring, Respond twice (diagnose, mitigate), Fix pending. Not reached: subscribers/revenue on the seed 1 board (0 by day 12; Market said 109 aware, no segment yet), keyboard-only task, Learn/Fix stage of the incident, three full days "dark" counted beyond the 1 dark day on ship-fit.

## Checks for this plan
(a) HOLDS, board seed=1 fresh, default zoom, no pan. Saved `place` inputs: analytics x=-384 y=-216; cost meter x=-96 y=-216; monitoring x=192 y=-216; worker cheap x=-384 y=-72; review x=-96 y=-72; merge x=192 y=-72. Gaps 96 px; rows 72 px. No "no room" refusal. Deploy (-384,72) and production (-96,72) also placed; no refusal and they auto-wired to each other.
(b) PARTLY VERIFIED (left end: worker cheap; right end: feedback collector on ship-fit seed 2; not read: analytics, monitoring or merge selected, no box measurement, only screenshot reading). Selected worker cheap (left end of row 2): rework/tickets/requests/hold/advice/tools names all drawn at x 227-280, inside board (left edge 221). Selected feedback collector at right end (ship-fit): "requests" at x 1060-1112, board edge 1119. Items/count at the left end: "1/20" at x 241-268 on the deploy wire, inside. Tight: "1/20" and the item diamond sit within a few px of each other (screens 02/03).
(c) VERIFIED ONLY PAUSED on seed 1 (the running drag and a port-dot drag to empty board were NOT verified): drag from worker cheap body centre to an empty spot saved `move id 4 x -384 y 240`; dragging back saved `move id 4 y -72`. A drag that changed nothing said why: "Not moved: another tile is too close." and "Not moved: another tile already covers that place." My first drag (to 49 px below deploy) was refused with the too-close message, which was right. Not tested: the same drag with the clock running, and a drag that starts on a port dot and ends on empty board.
(d) NOT VERIFIED as travel-to-edge: a single refused press from about 17 px off the edge; no part was walked to the edge and no view offset was measured beyond tiles staying put on screen. Selected worker cheap at x=-384 (17 px from the 48 px edge room at -401), pressed ArrowLeft 40 times: nothing moved, message "Not moved: no room at the board's edge.", every tile stayed where it was on screen. So it stops, the view does not move; but the part cannot use the last 17 px because the arrow step is larger than the room left.
(e) HOLDS, clock at 16x. In review's `done` port I chose the third target (merge 6 in); after 4 s of running the list still showed it, Wire saved `wire from 5 done to 6 in`. Same for merge done -> `deploy 7 in` (saved `wire from 6 done to 7 in`).
(f) NOT VERIFIED for the fault it targets (close wire pair untested); only an isolated wire: Clicking the merge->deploy wire gave "Selected wire from merge 6 done to deploy 7 in.", the wire drawn thick cyan with end markers, inspector panel "Wire ... merge 6 done to deploy 7 in" with Unwire. Delete saved `unwire id 4` (that wire) and no other. Not tested: two wires within 8 px.
(g) HOLDS (the first Deploy press landed on Improve because the bar had wrapped and moved the buttons; release 2 went live after a second Deploy press). On the seed 1 board built without panning: ticket -> worker cheap -> review -> merge -> deploy; "Release 2 is live." (Day 4).
Also: dragging port to port worker done -> review in, and merge done -> deploy in, wired ("Wired ..."). Deploy placed next to production wired itself.

## Bugs and rough edges
1. The top bar wraps to two lines at 1440 px whenever its content grows (runway appears; a news line "Day 3: Cloud costs spiked." appears). The board loses 24 px of height and every tile moves on screen (about 12 px in seed 1, about 105 px in ship-fit screenshot 05 where the board recentred). Reproduce: seed 1, place analytics and cost meter, run at 16x past day 1. Taste: the page is one viewport; the board should not jump.
2. "1 for you" count on the review->merge wire (screens 04) sits on the wire and the arrow into merge; legible but touching.
3. Arrow-key move stops 17 px short of the edge room (see d); no way to reach the limit by keyboard.
4. A click without movement on a tile while paused showed the stale message "Not moved: another tile is too close." (the previous message stayed up), which reads as a new refusal. Seen once, after my refused drag.
5. Wire from merge back to deploy (placed left of merge) runs the length of the board between rows 2 and 3, crossing under the "gave up"/"done" areas; readable but long. My layout choice: deploy was left of merge.
6. Ship-fit board runs far slower at 16x than the empty board: about 1.5 game days per 25 s with a second tab open and about 5 days per 55 s alone, so reaching day 30 is slow in a browser.
7. Starting a first ticket: In hand shows "Write ticket, 29 min left" while the clock runs; the first Deploy click at the wrong y (layout had shifted by bug 1) queued "Improve template" instead of Deploy. Cause is bug 1.

## Copy against docs/product/taste.md
- Header news line "Day 3: Cloud costs spiked." is not a violation but it pushes the layout (bug 1).
- "Open 15,296 min" on the incident is a number with a unit but 10 days in minutes reads badly.
- No exclamation marks or emoji seen. Empty board line matches the decision log.

## Not exercised
Keyboard-only task (not done); running-clock drag; port-dot drag to empty board; travel-to-edge arrow move; two close wires. Seed 1 ship-fit was not tried; the incident came from ship-fit seed 2. Screenshot 04 shows the "1 for you" count touching the merge input arrow and "gave up" on the done wire at the 96 px gap; I did not widen the gap and retake it, so it is reported as a bug reproduced at 96 px.

## bun run play --days 30 --seed 1, full stdout
$ bun src/cli/play.ts --days "30" --seed "1"
layout: empty
bot: idle
seed: 1
opening: none
day: 30
minute: 0
month: 1
cost: 4000
revenue: 0
ended: no
acts: 0
acts by name: none
acts done: 0
acts waiting: 0
hours left: 8
dark days in a row: 0
advisor tokens: 0
filed by agents: 0
follow-ups shipped: 0
marked done by agents: 0
duplicates closed by agents: 0
closed wrongly: 0
backlog edits by injection: 0
runs past the ceiling: 0
compactions: 0
fired by chaos: 0
codebase size: 0
tokens per run by month: 0
value lost to competitors: 0
conflicts: 0
conflicts merged: 0
modules: 1
outside events: 2 (day 20 bad dependency, day 21 flaky ci)
debt: 0
deploys: 0
deploys failed: 0
deploys during a found incident: 0
changes waiting: 0
changes deployed: 0
changes per deploy: 0
change lead time: none
deploy frequency: 0
change failure rate: none
time to restore: none
budget left: 432
held for player: 0 of 0
received: 0
caught: 0
false positives: 0
gate cost: 0
merged: 0
checks removed: 0
removals blocked: 0
tokens burned by false positives: 0
defects past a permanent check: 0
evaluator rounds: 0
caught by holdout: 0
planted defects caught: 0
minutes held: 0
first held: never
cost per merge: 0
cost per good merge: none
runs on fallback: 0
escaped by month: 0
rounds: 0 raised, 0 refused
round targets: none
funding: open
minutes scaled up: 0
users: 0
latent defects: 0
incidents: 2
incidents open: 2
incidents closed: 0
incidents by month: 2
injected requests: 0
injections landed: 0
injections caught: 0
requests bounced: 0
good requests bounced: 0
knowledge freshness: 1
launches: 0
outage minutes during a launch: 0
start: standard
balance: 36000
burn: 4000
rent: 0
runway: 9
model credits: 5000
cloud credits: 3000
ci credits: 1000
prepaid tokens: 0
burn by month: 4000, 0
first month in profit: none
price: 20
features: 0
features sunset: 0
features unused: 0
features past appetite: 0
value lost waiting: 0
upkeep: 0
aware: 0
awareness by month: 0
launch lift: none
visits: 0
signed up: 0
active: 0
subscribers: 0
most subscribers: 0
churned: 0
subscribers by segment: enterprise 0, hobbyists 0, teams 0
penalties: 0
values revealed: 0
value of requests built: none
subscribers by month: 0
marketing budget: 0
marketing writer: cheap
marketing spend: 0
marketing missteps: 0
milestones: none
parts unlocked: 46 of 49
model events: 1 (day 17 new model top)
incidents after a swap: 0
eval tokens: 0
measured quality, cheap: 0.626
measured quality, cheap, newest: 0.626
measured quality, mid: 0.725
measured quality, mid, newest: 0.725
measured quality, top: 0.77
measured quality, top, newest: 0.773
effects in force: 0
run minutes stalled: 0
planted defects: 0
peak users: 0
outside costs: 0
bounced while flaky: 0
plans: 0
children per plan: 0
plan errors: 0
stale plans: 0
permanent checks: 0
questions asked: 0
answered by you: 0
answered by requesters: 0
unanswered: 0
hours waiting for answers: 0
picked up while waiting: 0
reputation: 1
outage minutes: 0
outage minutes today: 0
requests: 0
backlog: 0
duplicates: 0
loud requests: 0
bugs filed as requests: 0
alerts sent: 0
stages by responder: 0
response tokens: 0
rollbacks by signal: 0
incidents waiting for a hand: 2
incidents caused by agents: 0
outage minutes from agents: 0
routed: 0 0
misrouted: 0
scale costs: 0
sensor cost: 0
first over the level: never
support requests: 0
support waiting: 0
support answered by you: 0
support answered by desk: 0
bugs filed from support: 0
support misfiled: 0
support tokens: 0
root tank: 5000
reserve tank: 0
part and item tanks: 0
tank spend: 0
gave up: 0
pulled by workers: 0
tickets waiting in the backlog: 0
work in progress: 0
rotted while waiting: 0
work by kind: feature 0, bug 0, debt 0, reliability 0
score: longest run of dark days 0, months of runway 9, margin none, token spend per revenue dollar none, scale tier reached none
digest: 0398478f
replay: match
