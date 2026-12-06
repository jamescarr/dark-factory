# Playtest: commit 896ce8ff, 40 of 42 plan bullets merged

## How it ran
`bun install --frozen-lockfile`; `bun src/app/index.html --port 4340` (the `dev` script) at http://localhost:4340/?seed=1; headless WebKit, 1440x900. Server stopped at the end. Played about 14 game days in one run, mostly at 16x.

## Screenshots
- 01-opening-1440.png: empty board, hint "First move: place a worker.", balance $36,000, runway 9 months, queue panel.
- 02-first-deploy-1440.png: worker, deploy and production wired; Release 3 live, features live 1; production panel.
- 03-dark-days-money-1440.png: day 11, dark days 2, runway 8.9 months, revenue $0; monitoring, responder, unit tests placed.
- 04-loop-wired-1440.png: day 14, unit tests gate wired to worker; changes stacked on the worker-to-deploy wire.
(Only 4 shots: no incident ever appeared.)

## What a player can do (observed)
- Place parts from the palette (click a button; the part lands near board centre, not where I clicked). Select a part and wire through the panel's "Wire from"/"Wire to" selects and buttons; Unwire/Delete exist.
- Write ticket, Prompt, Read result, Re-prompt, Merge, Deploy all worked via the queue panel. A first change read as "failed"; Re-prompt then Read gave "not read"->"read"; Merge worked even with no merge gate placed; Deploy needed a deploy part wired to production.
- Production panel appears after a production part is placed (up, features live, release list).
- Money: balance falls with burn $4,000 a month, runway 9 -> 8.9 months, Fund adds tokens to the root tank.
- Dark days counter and Score panel update (longest run 2 days).
- Keyboard: Q focuses the queue; Enter on the focused Prompt started a prompt. Space pauses, 1/2/3 set speed (3 used).
- Headless: `bun run play --days 30 --seed 1` ran, replay match, digest fc66e08f, "incidents waiting for a hand: 2", score dark days 30, runway Infinity (full output in play-30d-seed1.txt).

## Missing / not reached
- No incident or response appeared in 14 game days, so Respond stayed disabled; I did not see an incident in the UI. (Headless reports 2 incidents waiting.)
- Revenue stayed $0 and subscribers 0 after a feature went live (More readings: aware 104, visits 15, signed up 0).
- I did not get a working reviewed loop (gate-fail rework path was only half wired).

## Bugs and rough edges
1. Readings leak: "More readings" (click it at any time, even with no sensors placed) shows dozens of raw engine numbers: "planted defects", "latent defects", "hidden defects, hard tickets 0 1 0", "hidden defects, easy tickets", "model credits", etc. Breaks taste Never rules (numbers without a placed sensor; hidden quality).
2. Palette buttons below the fold: with the page at 900 px high, "Place production" is "outside the viewport"; the page scrolls (scrollHeight 1121). Needed window scroll to reach Controllers.
3. Layout shift: placing production inserts a full-width Production panel above the board, moving the board down ~120 px; the board shrinks and parts render tiny (labels about 6 px, unreadable).
4. Clock runs from load: balance dropped before I could act; no pause at the start.
5. Placed part lands at board centre, ignoring the click point.
6. Two screenshots captured the page with all text missing (blank boxes) right after a merge; may be a headless WebKit font/repaint artifact, seen twice at 16x.
7. Changes pile up on the worker->deploy wire (yellow markers) when deploy fires by hand; no cue says what to do.
8. "Waiting for you" showed "Ticket 1 Your desk" persisting for days after the ticket was consumed by Enter/Prompt in one case.

## Taste notes
- Layout, colors, square corners and mono type match taste.md. Copy is mostly plain; "Production up"/"Release 3 is live." fine. No exclamation marks or emoji seen.
- "Nothing waits for you." and the empty-board hint comply.
- Breaks: bug 1; the parts list and the readings strip are dense text dumps, not instrument-panel readings.

## Corrections after review
- Scrolling: I reached "Place production" with `window.scrollTo` in a script, not as a player. I did not try P then Tab/Enter or the mouse wheel over the parts panel, so whether a player can reach off-screen parts at 1440x900 is untested. Rough edge 2 only states that the button is below the fold.
- Tab continuity: the 30 s cell timeout killed the JS worker, not the tab. I reattached with `browser.tab("g")`; the clock read Day 6 17:06 and the run continued (no fresh tab).
- Blank-text screenshot: seen twice at 16x, not reproduced with a second capture, and an earlier capture lagged the DOM clock (showed 00:09 when the DOM read 00:20). Treat bug 6 as a possible capture artifact, not a confirmed game bug.
- More readings strings seen with no sensor part placed (exact): "deploy frequency 0.12", "change failure rate 0%", "change lead time 5,701", "latent defects 0", "planted defects 0", "hidden defects, hard tickets 0 1 0", "hidden defects, easy tickets 0 0 0". I did not compare against the panel after placing monitoring; monitoring and a responder were placed before the second look, and the panel text was not re-read after that.
- 02-first-deploy-1440.png was opened after capture and shows Day 4 09:16, Release 3 live, the stage intended.
