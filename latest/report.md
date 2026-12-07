# Playtest: open-start, commit d28248a0, 5 of 10 plan bullets merged
Merged: L1, L2, E1, E2, E3 (checked in docs/plans/open-start.md). Not merged: L3, O1, P1, B5, D.

## How I ran it
`bun install --frozen-lockfile`; `bun src/app/index.html --port 4305` (the `bun run dev` script without a port); headless Chromium, 1440x900. Main run: `http://localhost:4305/?seed=1`, empty board. Second tab: `?layout=ship-fit&seed=2`. Server stopped at the end.

## Screenshots (1440x900)
- 01-opening-1440.png: Day 0 empty board, "Waiting for your first move", the line "First move: place a worker.", $40,000, shelf list.
- 02-first-part-1440.png: analytics placed, clock started (Day 0 00:12), part card at foot of the rail.
- 03-first-deploy-1440.png: first change through unit tests/merge/deploy; production "working", Launch enabled, Request 2 waiting.
- 04-incidents-day31-1440.png: Day 31, Production tab: releases live, two incidents found through churn and closed by me; wires spaced.
- 05-money-runway-1440.png: Day 31, Money tab, runway 8.43 months in the header. The Money panel only holds price and token fund.

## Headless
`bun run play --days 30 --seed 1` (full output in play.txt): layout empty, bot idle, opening: none, day 30, cost 4000, revenue 0, 0 acts, runway 9 months, digest f9fd3db9, replay match.

## What a player can do at this commit
Pick any part from the shelf; place by click, or with keyboard (Enter on a list item picks it up and focuses the board, arrows move the ghost, Enter places). Write ticket, Add idea, Prompt, Read, Re-prompt, Merge, Deploy, Launch, Respond all worked via the Queue buttons. Wire by dragging port to port; unwire/delete from the part panel. Clock ran to Day 31 at 16x. Runway appeared after cost meter. Incidents occurred (found through churn, no monitor placed) and were closed with Respond (my automated loop clicked the Respond button; I did not watch the incident itself, only the log).
Missing/not observed: users and subscribers stayed 0 in the empty-board run (cost meter and analytics placed; analytics read 0 subscribers); no backlog requests arrived from feedback in the ship-fit run (5 subscribers by Day 22, Backlog empty); I did not reach a day counted dark (dark days stayed 0).

## Bugs and rough edges
1. Opening copy is old: board line "First move: place a worker." (names a first move) and status "Waiting for your first move"; no starting-amount choice; balance $40,000. Repro: open `?seed=1` fresh. (O1 not merged; expected.)
2. The wire label "N for you" (e.g. "2 for you") overlapped/touched the next tile's left edge when the gap was 96 px and the wire was short (unit tests to merge). It cleared after I widened the gap to about 160 px. Repro: put two tiles 96 px apart, let a change fail or wait between them.
3. A wire leaving the board edge to a tile on a lower row (merge to deploy) loops around the left edge; its count "0" and the item diamond sit on the board's left border, clipped. Seen in 03 and 04 (x about 222-240, y about 430-470).
4. Parts placed by click snapped against neighbours: unit tests snapped touching worker mid (no gap), merge and others landed off my click point by 40-90 px, so I had to drag parts apart; worker to unit tests did not auto-wire when snapped. deploy to production auto-wired. The game printed "Not placed: another tile already covers that place." for an overlapping drop. Dragging port to port wired fine; no refusal case tried.
5. Dragging a tile selects it and opens the part panel (about 230 px wide) over the board's left side, covering tiles until Escape plus a click on empty board.
6. After the first move the hint line vanishes and the header grows to two lines when news arrives (Day 17 onward); board shifts down 44 px. Page height stayed 900.
7. Locked rows read only "locked"; the sentence "After 100 subscribers." shows on the card (and the Place button is disabled), not on the row.
8. Pressing Enter on a group header (e.g. Gates) collapses the group; this happened while I was arrowing through the list. Groups collapsed to "+" hide their parts and the shelf reflows. Tab from a part button moves to the next group header, not the next part; arrows move between parts.
9. Tabbing off the board after picking a part up (6 Tabs) landed on the Deploy button; the next Enter ran Deploy. Held part stayed as a ghost.
10. Clicking the label "Prompt" by text hit the "Prompt to" label, not the button; the button's name is "Prompt: ticket 1, worker mid 2, 20 min". A new player's click works; only my selector missed. No bug, noted.
11. A ticket that failed unit tests surfaced as "Change 1, failed at unit tests 3" in Waiting for you; Re-prompt then fixed it. Clear.

## Taste (docs/product/taste.md)
- "First move: place a worker." breaks "nothing that names a first move" (pending O1).
- No exclamation marks or emoji seen. Square corners, mono type, colors paired with shapes (triangle amber, square green) held.
- Header wrapping to two lines is not forbidden, but the page never scrolled.

## Checks
(a) Holds at 1440x900: scrollHeight 900, scrollWidth 1440, board is most of the screen, rails scroll inside. Board text size: not measured numerically (board text is HTML/SVG; my query returned no size). Visually the smallest tile text (state word, "tank", port names) looked about 11 px; unverified. Board: empty and layout.
(b) Not merged (O1); skipped. Observed old opening instead (bug 1).
(c) Holds: analytics (sensor) first on the empty board, nothing refused. Gate-first not tried.
(d) Holds partly: one line per part (icon, name, rent). 26 parts show with no card open and no scroll; with a card open only 20 show. Rail scrolls. Empty board.
(e) Partly (L3 not merged): click or arrow-focus shows a card with kind, what it does, "Shows ..." signals, rent, Place and Close. No takes/gives, no bills line. Opened on empty board and ship-fit.
(f) Holds: support desk, chaos, error budget read locked in the list on the empty board; the card says "After 100 subscribers." (bug 7). On ship-fit they are unlocked (as intended there).
(g) Mostly holds on ship-fit seed 2: P focuses the list, arrows move, the card shows on focus, Enter picks the part up, arrows move the ghost (port names show on it), Enter places. Shipping: Queue buttons (Deploy/Launch) need Tab navigation through the rail; not run to completion by keyboard alone.
