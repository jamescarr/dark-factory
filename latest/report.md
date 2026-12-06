# Playtest: factory-floor, commit c473166b, 25 of 33 bullets merged

## How I ran it
`bun install --frozen-lockfile`; `bun src/app/index.html --port 4325` (the `dev` script's command); headless Chromium at 1440x900, `http://localhost:4325/?seed=1`. Pointer and keyboard only, about 4 game days. Server stopped at the end.
Headless: `bun run play --days 30 --seed 1` (layout empty, bot idle), full 108-line output in `play-30d-seed1.txt`. It reaches 'first incident' (incidents 2, open 2, waiting for a hand 2), balance 36000, burn 4000, 12 of 34 parts unlocked, dark days 0, replay: match. In the UI no incident appeared in about 4 game days.

## Screenshots
- 01-opening-1440.png: empty board, hint "First move: place a worker.", parts shelf left, queue panel right, Day 0 00:00.
- 02-first-part-1440.png: worker cheap placed (idle, tank bar, ports), Prompt and Write ticket enabled.
- 03-change-awaiting-read-1440.png: worker waiting, "Change 1, not read" on the desk, amber "1 for you".
- 04-wired-loop-live-1440.png: worker -> deploy -> production wired, production "working", the shelf now shows merge and the gates.
- 05-day3-monitoring-1440.png: Day 3, monitoring placed, Readings tab shows incidents 0, outage minutes 0, reputation 100%.

## What a player can do
Place a part (shelf button then click the board), write a ticket (30 min), prompt a worker (50 min), read the result, merge, deploy; drag from an output port to an input port to wire; auto-wire when a part is placed next to another; change speed; read sensor panels. First deploy to production happened on Day 0 (~19:02). Merge unlocked after it (merge, lint, review etc. were on the shelf and placeable afterwards).

Not reached: an incident (none occurred in the UI in 4 days, because no incident source was in play), a responder (stayed locked), cost meter placement (refused as locked), runway display (Money panel shows only price and tank inputs; no runway number), a dark day counted (0 throughout).

## Bugs and rough edges
1. Refusals without a reason. Write scenario, Read result, Merge and Deploy refuse with "<Act>: not possible now". Repro: load, place worker cheap, click Write (scenario) in the queue panel; or click Read result with nothing to read. taste.md wants one clause why.
2. Locked part says "Not placed: the part is not unlocked yet." with no unlock condition; the shelf buttons carry no title or hint. Repro: click worker mid, then click the board.
3. A refused placement leaves the ghost of the part following the board (worker mid ghost stayed, responder ghost drawn on the board after "Not placed"). Escape clears it.
4. Parts can be placed on top of one another: placing deploy, production and drop at the same point stacked three tiles; only the top one is visible (ids #2,#3 hidden under #4).
5. A part lands near, not exactly at, the pointer: clicks at (1000,300) put production abutting deploy, overlapping deploy's output port label ("in" / "scale" labels collide).
6. Port labels overlap on drop and responder ("in", "alert", "shield" run together).
7. Click on a part's pointer-placed worker did not auto-wire to a neighbour at 100 px gap; deploy->production did wire (message: "wired deploy 5 done to production 6 in"). Worker->deploy needed a manual drag.
8. Placing a deploy part and wiring the worker to it consumes the change on its own; the Deploy queue act then answers "not possible now" (Deploy was enabled just before, and the change flowed through). Unclear why a deploy is both automatic and an act.
9. After the first change failed ("Change 1, failed" read) Merge still accepted it and it showed "merged".
10. Keyboard: q and p keys did nothing visible; Tab reaches shelf buttons; I could not confirm a keyboard-only place/wire/prompt path.
11. The shelf scrolls inside itself (as intended) but the scroll position moved by itself between shots (shelf header "Workers" scrolled away after placing).

## Taste breaks
- "not possible now" refusals (voice: a refused act says why).
- Locked part copy has no unlock line (voice: "After the first deploy.").
- Locked parts are shown as normal shelf buttons with no locked look.
- "Write" appears twice in the queue panel with the same label; the second is ticket, the first scenario, told apart only by the title text.

## Checks
a. Page never scrolls, board most of the screen: holds. scrollHeight 900 = innerHeight 900, scrollWidth 1440; the board is about 950x850 of 1440x900. The shelf and panels scroll inside themselves.
b. Part lands where pointed and wires itself: partly. It lands near the pointer (snapped, may overlap). Auto-wire seen deploy->production only.
c. Icon on every part, no two alike: does not hold. Every shelf row has an icon, but controllers autoscaler, change router, chaos, error budget, fuel stop, gateway, model router, sandbox, threshold, ticket router share one slider icon, and digital twin, evaluator, holdout scenarios share one gate icon.
d. A new run waits at Day 0 until the first move: does not hold. Confirmed on a fresh origin (http://[::1]:4325/?seed=1, no saved run): it opens at 00:00, $40,000 and reads 00:11, $39,867 three seconds later with nothing placed. In the main tab the clock ran from 00:00 to 01:05 before I placed anything (00:13, 00:36, 00:48 on reads); balance and hours stayed constant.
e. A refused act says why: does not hold (see bug 1); a placement refusal says "the part is not unlocked yet".
f. Locked part says what unlocks it: does not hold (no unlock line). The first deploy unlocks more: holds (merge and other gates became placeable after the Day 0 release; monitoring was placeable, cost meter and responder still refused).
g. Sensor readings show their age: not observed. The monitoring panel shows incidents, outage minutes, reputation with no age.
h. A held part says it is held and by what: not observed; the deploy tile reads "waiting" with an amber triangle, no "held by" text, and its "hold" port is unlabelled as to cause.

## Not covered
Incident and response, runway, a counted dark day, a cost-meter reading, the Score tab, and 390 px.
