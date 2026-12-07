# Playtest: open-start-polish, commit 9636cbfb, 3 of 3 plan bullets merged

## How I ran it
`bun install --frozen-lockfile`; `bun src/app/index.html --port 4303` (the `bun run dev` target) at http://localhost:4303/. Headless WebKit tab at 1440x900 (`?seed=1`), a second tab on `?layout=ship-fit&seed=1`, a 390x844 tab on `?layout=ship-fit&seed=2`. Server stopped at the end.
Screenshot note: I took a fourth, scratch screenshot to check spacing (/tmp, deleted); four are kept. Two early shots were first saved one folder up and moved here.

## Screenshots
- 01-opening-1440.png: empty board, "An empty floor. Any part can go first.", three starting-cash choices, open shelf with support desk locked, Queue panel.
- 02-first-part-1440.png: feedback collector placed (idle), clock running, its card at the foot of the parts rail with Place / Close.
- 03-first-change-live-1440.png: first change merged and deployed (Production: 1 feature live), analytics / cost meter / monitoring placed; a "Not placed: another tile already covers that place." notice (responder click refused); review's `1 gave up` label on the wire.
- 04-ship-fit-selected-1440.png: `?layout=ship-fit&seed=1`, Queue tab open, tile selected, its panel at the foot of the right rail.

## What a player can do at this commit
- Opening: empty floor, one line, three cash amounts ($20,000 / $40,000 / $80,000). Clock waits at Day 0 until the first part is placed; placing it started the clock.
- Place parts by clicking the shelf entry then the board; shelf entry shows a card with Place/Close. merge -> deploy -> production wired themselves; I wired worker -> review -> merge with the "Wire from" select + Wire button in the part panel.
- Write ticket (30 min), Prompt (50 min), Read result, Re-prompt, Merge, Deploy all work as timed acts. First change failed at review ("Change 2, failed at review 3"), Re-prompt, Read, Merge, Deploy then put Release 3 live. Later loops: 6 features live by Day 4; I ran to Day 6 on the empty-start board.
- Sensors: analytics, cost meter, monitoring placed; readings appear "as of 3 h ago". Burn $4,143-4,390 a month shown. Runway appeared in the header once cost meter was placed (9.3-9.9 months). Subscribers 0 and revenue $0 throughout.
- Dark days stayed 0 on that board; on ship-fit it reached 1 day by Day 6 (releases shipped by itself on that board).
- Drag a tile to move it; a part refused on overlap says why.

Missing / not reached:
- Incident and response: no incident opened. Empty-start board to Day 6 (monitoring placed, responder placed and wired to monitoring's alert), ship-fit to Day 13. Respond stayed "no incident is open".
- Money picture with revenue: no users arrived in 6 days on the empty-start board, so no revenue. Not shot.
- Feedback collector left unwired and unfed; the Backlog stayed empty ("No request waits") - no users, so expected.
- Day-counted-dark on the hand-built board: not seen.

## Bugs and rough edges
1. Game snapped parts against neighbours. On the hand-built board, review landed 73 px right of worker cheap and monitoring 24 px right of cost meter (clicks were 310 and 190 px apart); I dragged both away to reach >= 96 px. Repro: place worker cheap with a click at (640,300), review at (950,300), then row 3 cost meter (640,660) and monitoring (950,660).
2. Port names on a selected tile (ship-fit, shot 04: `tickets / changes / releases / done`) are stacked about 14 px apart and sit on the wire leaving the tile; readable but tight.
3. Item label `1 gave up` on the review wire (shot 03) sits against the tile edge and the wire corner. After moving review right, its output wire to merge runs along the board's right edge.
4. Part panel for `fixture` tiles etc. is long; fine. At 390 px the selected-part panel sits at different vertical positions per selection (386-800 for the first, 110-524 for the second) while the page does not scroll.
5. Clock toggling: Space/click on Pause during a running clock behaves as expected, but a click on `16x` right after Resume left the clock paused once (ship-fit tab). Repro unsure.
6. Merge act is enabled for a change that failed review ("Merge: change 2, 5 min" was available while "Change 2, failed at review 3" waited). Not tested whether it is meant.
7. Shelf button labels `Merge, $10 a month` and `Deploy, $20 a month` share text with act buttons "Merge"/"Deploy", so text selectors hit the wrong control (testing nuisance only).

## Taste.md
- Empty board: one line, starting cash, nothing naming a move. Matches.
- No exclamation marks or emoji seen. Refusal copy "Not placed: another tile already covers that place." says why. Locked card: "After 100 subscribers." Matches.
- Canvas text at 11 px or above where I could read it; port names collide visually with wires (item 2).
- Page never scrolled at 1440x900 or 390x844 (scrollHeight = innerHeight).

## Checks for this plan
(a) Fresh 1440x900 run, empty board, keyboard only: HOLDS. P focused the shelf; ArrowDown reached "Support desk, locked, after 100 subscribers", "Chaos, locked, after 100 subscribers", "Error budget, locked, after 100 subscribers". Each card read "After 100 subscribers." (error budget card also "Error budget: after 100 subscribers."); the Place button has aria-disabled=true; Enter left In hand "Nothing" and focus on the entry.
(b) `?layout=ship-fit&seed=1`, Queue tab: HOLDS. Button tops (act buttons first column / all): fresh 240,240,278,...,540; tab buttons 55 x5, 84 x3. After selecting tile 1 (N), tile 2 (N), and Escape, both lists were identical at every step. Selected panel at 480-894 (foot of rail, rail ends 894), Panels shrink 48-474 meanwhile; scrollY 0, scrollHeight 900 = innerHeight 900. Selection by keyboard (N); I did not select by pointer on that board.
(c) 390x844 on `?layout=ship-fit&seed=2`: HOLDS. Selecting with N showed the panel (386-800, then 110-524); scrollY 0, scrollHeight 844 = innerHeight. A pointer tap at (195,300) selected nothing (no tile there).

Board used: (a) empty board seed 1; (b) ship-fit seed 1; (c) ship-fit seed 2. ship-fit's tiles are `fixture` source tiles, deploy, production; no sensors, so users could not be read.

## Headless run
`bun run play --days 30 --seed 1`: layout empty, bot idle, day 30, balance cost 4000, revenue 0, acts 0, hours left 8, dark days 0, months of runway 9, digest 0398478f, replay: match.

## Addenda
- Early "Merge"/"Deploy" clicks matched shelf entries, not queue acts, and picked a part up without a board click; nothing was dropped (the parts list from N-cycling and shot 03 show ids 1-9 plus responder 10 only). Acts afterwards used `#queue-act-*` ids.
- Check (a) Place button: `disabled` property reads false but `aria-disabled=true`; Enter on the locked entry left In hand "Nothing". I did not click Place with the pointer.
- Ship-fit incident search ran with no sensor placed (Readings: "No sensor is placed"), so an incident there could have gone unseen. The incident step is unverified.
