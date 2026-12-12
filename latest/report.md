# Playtest: steady-bar, commit 18deb911 (3 of 3 bullets merged: B1, T1, D)

## How I ran it
`bun install --frozen-lockfile`, then `bun src/app/index.html --port 4303` (the `bun run dev` target) -> http://localhost:4303/. Headless WebKit tabs at 1440x900 through the browser helper. Pointer and keyboard only. Boards: empty `?seed=1` for the first-time run; `?layout=ship-fit&seed=2` for checks (a), (e), (f). Server stopped at the end.
Note: the browser tool was WebKit, not Chromium.

## Screenshots (1440x900)
- 01-opening-1440.png: empty board, "An empty floor. Any part can go first." and the three starting-cash choices.
- 02-first-release-1440.png: worker cheap, review, merge in a row (96-97 px gaps), deploy and production below; first release live (Launch lit), day 2.
- 03-failed-change-waiting-1440.png: day 7, review at 96 px left of merge, "6 for you" count with six hollow diamonds beside the wire, 1/20 queue count at deploy, analytics and cost meter placed, runway shown.
- 04-incident-open-days-hours-1440.png: ship-fit seed 2, day 5, news line showing, Production tab with the incident open "1 d 15 h" and its five stages on one line.
No 390 px shots taken. Between shots I took other throwaway screenshots to inspect state; they are not kept.

## What a player can do at this commit
Done through the UI: pick starting cash (left at $40,000); place parts from the rail (click entry, click board); drag tiles; drag port to port to wire; select and Delete wires; Write ticket; Prompt; clock Pause/Resume and 1x/4x/16x; Deploy (waits for the player), Launch, Read; place analytics and cost meter and see runway ($39,865 -> runway 9.x months) once cost meter is placed; Production tab with incident, Respond (by keyboard too); News tab.
Reached: ticket -> worker cheap -> review (changes passed and failed) -> merge -> deploy -> production -> a release live. Six changes failed at review and waited for me ("6 for you").
Not reached on my empty-board run: money/revenue beyond runway, any incident (none opened on the empty board in ~7 game days; no news either). Subscribers: not checked (nothing launched long enough).
Several auto-wirings happen on placement: placing deploy wired worker cheap -> deploy, and placing review wired review -> worker cheap, both undesired; I deleted them (click wire, Delete) and rewired by drag. A part dropped closer than the gap was moved by the game (review landed on a different row than clicked; the game picked a free spot) and later placement attempts showed "too close" with a red dashed ghost.

## Headless
`bun run play --days 30 --seed 1`: layout empty, bot idle, 0 acts, cost 4000, revenue 0, ended no, incidents waiting for a hand 2, score months of runway 9, digest 0398478f, replay: match.

## Checks
(a) Holds at 1440x900, ship-fit seed 2. header.top top 0 / height 65; canvas top 71 / height 823 on load, after placing cost meter once runway showed, after the news line "Day 3: Cloud costs spiked." showed, and paused after that. Readings on one line (leaf tops 4-10 px, the news row alone at 39 px). Same 65/71/823 on my empty-board run through runway, day 7 and a pause. Other widths not tested.
(b) Holds (empty-board run, 1440 px). Pointer held on the clock button, five presses gave Paused, Running, Paused, Running, Paused. Left edges before and after every press: Pause/Resume 474, 1x 544, 4x 582, 16x 619 (the clock button label changed, the buttons did not move).
(c) Holds. After a drag onto another tile, "Not moved: another tile already covers that place." showed; one click on a tile removed it at once.
(d) Holds visually (shot 03). Review 96 px left of merge (767 -> 863), a failed change waiting. "6 for you" and its diamonds sit below the review-to-merge wire, clear of wire, arrowhead and tiles by eye (about 7 px under the wire; I did not measure it in code).
(e) Holds. Incident reads "Open 1 d 15 h" (later 2 d 14 h, 2 d 22 h). Detect, Diagnose, Mitigate, Fix, Learn on one line, and with the stage done they stay on one line.
(f) Wires: with two wires from one part into the same input, they overlap exactly on the final segment and are 24 px apart before it, so I could not test "within 8 px" on the shared stretch. Clicking the upper wire where it stands alone marked it ("Selected wire from worker cheap 7 done to review 8 in."); Delete removed exactly that one and the other stayed. Drag from the middle of a tile body (worker cheap) while the clock ran at 16x moved it (+48 px, grid snap) and the run continued.

## Bugs and rough edges
1. Keyboard move refusal text is wrong or unclear. Empty board, row worker/review/merge, canvas focused, N then ArrowRight on a part gave "Not moved: no room at the board's edge." though the part was nowhere near the edge; the neighbour 97 px away probably blocked it. Repro: focus the canvas, press N, press ArrowRight.
2. Auto-wiring on placement makes wires the player did not ask for (deploy wired from worker cheap, review wired back into worker cheap), which then needs deleting.
3. Placement near others is refused with "Not placed: another tile is too close." and the ghost says "too close", but the held part stays picked up and the next board click places it; easy to miss. Placing cost meter at 69 px below a tile was refused; the 72 px row rule is invisible until it bites.
4. Runway reading jitters: 9.91, 9.89, 9.64, 9.8, 9.48, 9.87 months on consecutive days on ship-fit with nothing changing. The reading moves, not the layout.
5. Rail: typing in the filter and picking a part scrolls the rail and card oddly (list jumps when a card opens); minor.
6. Header spacing at 1440: "hours left 6.37 h dark days in a row" is tight; the number and next label are about one character apart.
7. Port names beside a selected worker (rework, tickets, requests, hold, advice, tools) stack with about 12 px pitch, close together but readable.
8. `text/<label>` selectors hit the canvas aria-label, so a click on "Write ticket" by text is reported covered by the canvas; the browser-level selector is the issue, a player is unaffected.
9. The ship-fit board shows "fixture" parts with a dashed icon and no state beyond idle; nothing on the page says what they do.

## Copy and looks against docs/product/taste.md
- Opening screen: matches (one line plus starting cash).
- "Prompt queued.", "Deploy queued.", "Launch queued." read fine. "Respond queued." fine.
- "Day 3: Cloud costs spiked." news line fits the voice.
- "Respond: the incident has not been found yet" and "Not moved: ..." refusals give a reason in one clause: matches.
- Rail card for review: "A model reads a change for fit and upkeep, and reports it vaguely." is game content, not a rule breach.
- No exclamation marks or emoji seen.
- Port labels and queue counts: 11 px minimum looks respected; "1/20" at deploy sits 6 px from the vertical wire on shot 03 (left of the tile).

## Corrections after review
- Headless output in full: play-30d-seed1.txt in this folder (opening lines: layout empty, bot idle, seed 1, opening none, day 30, cost 4000, revenue 0, ended no, acts 0).
- (f) is only partly tested. I clicked the upper wire on its own stretch (24 px from the other wire) and Delete removed only it; I did not re-check the other wire's selection text afterwards beyond seeing it still drawn in the next screenshot, and I did not click two wires within 8 px of each other (the two overlap exactly on the last stretch). The near-wire case is untested. The body drag while the clock ran did work.
- Bug 1 is uncertain: the selection text after N read the analytics description, so N may have selected analytics, not the worker, and the refusal may be correct if that part sits at the board's edge. I did not check. The same keystroke run also queued "Read result" because I clicked the Read button; that was my click, not a key.
- (a): on ship-fit seed 2 my first cost meter placement was refused ("too close"); the reading "cost meter placed" was taken after the second click placed it (runway showed on day 2). Seed 2 was loaded in an earlier tab for a few seconds before; the run I measured started on day 0 08:32 so it may have been resumed. Heights stayed 65/71/823 either way. Runway sequence with balance fixed: 9.91, 9.89, 9.64, 9.8, 9.48, 9.87 months. I did not compare the "hours left" left edge across digit changes.
- (e): I did not read per-stage tops; one-line claim comes from the screenshot only. Copy: "Found through churn in 543 min" next to "Respond: the incident has not been found yet" can read as contradictory.
- The "Not placed" note: I did not check its visible lifetime or whether the string was the sr-only copy.
- Scratch screenshots went to /tmp/pt4303 after the first few, which used bare /tmp names; two of those (g.png, j.png) showed boards I did not make, so I discarded them. Saved screenshots in the folder were taken from my own tab.

PLAYTEST DONE /Users/jamescarr/.local/state/factory/playtests/steady-bar/03-18deb911
