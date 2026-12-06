# Playtest: factory-floor, commit 7074ac43, 10 of 33 bullets merged

## How I ran it
`bun install --frozen-lockfile`, then `bun src/app/index.html --port 4310` (the `dev` script, with the port added). The app is in `src/app`. URL: http://localhost:4310/?seed=1. omp headless WebKit tab at 1440x900. Server stopped at the end. The only input was pointer and keyboard on the page. I never edited files or storage.

## Screenshots
- 01-opening-1440.png: empty board with one hint line, parts rail on the left, queue on the right. The clock already reads Day 0 00:12.
- 02-first-change-merged-1440.png: worker, drop and deploy placed. Change 1 merged and waiting for the player ("1 for you").
- 03-parts-wired-1440.png: a second worker placed beside the drop gate. It overlaps the drop tile, and a small belt loop shows between them.
- 04-after-deploy-more-parts-1440.png: after the first deploy, unit tests, merge and monitoring placed. The belts auto-wired in a tangle, with a dashed hold loop under deploy.
- 05-money-readings-1440.png: Day 11, balance $38,354, Score tab ("longest run of dark days 0 days"). This stage is weak. The board looks the same as shot 04.

## What a player can do at this commit
- Place parts from the rail by click. The shelf has 23 entries.
- Drag from a port to another port to wire two parts. A part placed next to another auto-wires with a free port pair.
- Run queue acts, with each act's cost in minutes in its tooltip: Write ticket (30 min), Prompt (50 min), Read result (60 min), Re-prompt (15 min), Merge (5 min), Deploy (15 min), Improve template (120 min).
- The full chain ran: Write ticket, Prompt, Read, Merge, Deploy. Release 2 went live on Day 3 after I wired worker to deploy to production. Release 4 went live on Day 9.
- I ran the keyboard-alone task for Write ticket, Prompt, Read result and Deploy. I used Tab-focus then Enter on the queue buttons.
- Tabs for Queue, Production, Readings, Money and Score. Production shows "features live". Money shows price, "a month", and a root-tank funding form.
- A placed monitoring sensor shows incidents, outage minutes and reputation (0, 0, 100%).
- Clock speeds 1x, 4x and 16x, and pause.
- Balance fell $40,000 → $39,867 → $39,733, and was $38,354 on Day 11.

## What is missing or did not show
- No incident occurred in about 11 game days. I saw no response. Monitoring stayed at 0 incidents.
- No part icons anywhere.
- The Readings tab showed no sensor age.
- I never saw a part held, or a hold message.
- Money showed no runway or burn figure. A cost meter placement was attempted but the Money tab showed only price and the tank form.

## Headless run, `bun run play --days 30 --seed 1`
Layout empty, bot idle. Output ended with: day 30, cost 4000, revenue 0, deploys 0, balance 36000, burn 4000, runway 9, incidents 2 (both open), outside events day 20 bad dependency and day 21 flaky ci. The CLI printed a 4000 cost with an empty layout. The browser run showed a balance drop of only a few hundred dollars over 11 days.

## Bugs and rough edges
1. The clock runs from page load, before any move. At load I saw Day 0 00:12, and it kept counting (00:34, 00:45) before I placed anything. Balance had already dropped to $39,867. Reproduce: open `/?seed=1` and read the clock.
2. Refusal text is generic. A disabled act's tooltip reads "Deploy: not possible now", "Merge: not possible now", "Re-prompt: not possible now" and so on. Placing a locked part gives "Not placed: the part is not unlocked yet." (a transient notice) with no unlock condition. Reproduce: click "Place merge" then click the board on a fresh run.
3. Locked parts look identical to unlocked ones on the shelf (P1 not merged; expected). All 23 entries are plain buttons. There is no lock text. Only the sensors have a description line. Parts unlocked after the first deploy (merge, unit tests, monitoring and others) were placeable immediately afterwards, but the build never said so.
4. A merge of a failed change is allowed. Change 1 showed "failed" after Read, and Merge worked on it. No merge gate was in play at that point.
5. Parts can overlap. A second worker placed beside the drop gate landed on top of it (shot 03). The unit tests tile is clipped at the board's left edge (shot 04).
6. A part auto-wires after placement, and this was hard to read. Shot 04 shows belts crossing across the board, and a belt running straight through the drop tile.
7. A drag with `tab.drag` did not wire. A mouse-down, move, mouse-up sequence did. This may be a test-tool artefact, so I am not counting it as a game bug.
8. After a click on the board, a ghost part preview stayed on the board (the merge ghost in the first screenshots, and again with a part chosen from the shelf). Escape clears it.
9. The notice line (`#notice`) clears within a second. A refusal could be missed.

## Taste breaks
- "not possible now" is the exact copy `taste.md` forbids for refusals. The doc wants "a refused act says why in one clause".
- Locked parts do not say what unlocks them ("After the first deploy.").
- There are no line icons on shelf entries or tiles. The taste doc requires them on every part.
- The tiles' state is shown by words only. I saw no light with a shape and a word.
- The screen is one viewport and the page did not scroll (scrollHeight 900). This holds.

## Checks for this plan
Merged at this commit (docs/plans/factory-floor.md `[x]`): F1, F2, E0, L2, K2, N1, U1, C1, A1, A2. Not merged: I1, I2, M1, B1, P1, W1, G1, H1, I3, R1, S1 and the rest.

(a) Holds (F1 merged). At 1440x900 the document height was 900 and the board was the largest area.
(b) Holds (F2 merged). A part lands snapped where I clicked, and a part placed beside another auto-wired. One placement overlapped a neighbour (see bug 5).
(c) Not graded. Icons are I1, I2, M1 and I3, none merged. For the record, no part has an icon.
(d) Not graded. The Day 0 wait is W1, not merged. For the record, the clock runs from load.
(e) Engine reasons exist (N1 merged). The UI shows "not possible now" and "not unlocked yet" because W1 (UI reasons) is not merged. Not graded.
(f) Partly. The engine refuses locked parts (U1 merged). On a first-run profile, the placements that took were worker cheap, drop, deploy and production. The other 19 were refused with "Not placed: the part is not unlocked yet." (this second pass ran on a profile that kept the earlier layout, so ids started at 5). In the first run, after the first deploy, unit tests, merge and monitoring placed. I did not test review, responder or rollback after a deploy. The shelf says nothing about unlock conditions, because the shelf is P1 (not merged). Not graded.
(g) Not graded. Sensor lag is S1, not merged. The Readings tab showed no age.
(h) Not graded. Held-part text is H1, not merged. I saw no held part.

## Not reached
- An incident and a response. The UI run stopped at Day 11 with 0 incidents on the monitoring sensor. The headless run opened 2 incidents around day 20 to 21. I did not run the UI that far.
- The keyboard-alone task used Tab-focus on the queue buttons (via `tab.focus`, then Enter), not the app's own keys (Q, N, Wire to). I did not try the keyboard wiring path.
