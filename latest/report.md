# Playtest: commit 34831c9f, 20 of 33 bullets merged

## How I ran it
`bun install --frozen-lockfile`; `bun src/app/index.html --port 4320` (same as `bun run dev` plus a port); headless WebKit at 1440x900, `?seed=1`. Pointer and keyboard only. Server stopped afterwards.

## Screenshots
- 01-opening-1440.png: Day 0, empty board, one hint line "First move: place a worker.", parts shelf left, queue rail right.
- 02-first-part-placed-1440.png: worker cheap placed (clock has started, 00:24); a dim "unit tests" ghost is the pick-up preview following the pointer.
- 03-change-waiting-1440.png: worker "waiting", "1 for you" on its done port, Change 2 and Ticket 1 in "Waiting for you".
- 04-loop-wired-1440.png: worker -> deploy -> production wired, monitoring placed and self-wired to production "scale"; production/monitoring "working" in green.
- 05-incident-response-1440.png: Day 20, "Incident 1, diagnose" in Waiting for you, Respond taken (In hand "Respond, 70 min left"), the selected incident card is a solid cyan block.

## What a player can do
- Opening view, place parts (click shelf then board, or Enter on shelf + arrows + Enter), Write ticket, Prompt, Read result (change came back "failed" once, later "merged" after Merge), Merge, Deploy ("Release 3 is live"), wire by hand with the inspector's Wire buttons, ran the clock 16x to Day 13.
- Keyboard-alone task done: N selects parts, arrows move the selected part, Enter on Merge/Deploy buttons, Wire buttons in the panel.
- Money tab has price and Fund; balance fell $40,000 -> $38,054 over 13 days.

## Missing / not seen
- No dark day (counter stayed 0 days through Day 21 with no release after Day 7), no runway figure (cost meter locked), no sensor reading with an age.
- Headless `bun run play --days 30 --seed 1` uses the empty layout and idle bot: 0 acts, 0 revenue, cost 4000, score "months of runway 9". Full output in play-30d-seed1.txt.

## Bugs and rough edges
1. Refused placement says "the part is not unlocked yet" with no unlock condition. Repro: place merge, metrics, cost meter or review after the first deploy. Breaks taste ("After the first deploy.").
2. Locked parts look identical to unlocked ones on the shelf (all 31 buttons enabled, no lock word, no title). Only a click reveals it.
3. After a refused placement the part stays picked up: its ghost follows the pointer until Escape (see 02, and cost meter ghost seen after the refused placement). Repro: click "cost meter" on shelf, click board.
4. Parts can overlap: deploy and production, placed at nearby clicks, stacked with the deploy hidden under production (#2 under #3). Repro: place deploy at (700,~250) then production at (700,~300) in the 1440 viewport. A part does not always land where pointed (worker clicked at 400,300 landed at ~390,290; snaps to grid).
5. After the first deploy I placed monitoring (accepted); metrics, cost meter and review stayed refused. Source: metrics and cost meter unlock at "first subscriber", so those were not expected to open. I did not retry merge or lint after the first deploy (source says they unlock then), so "the first deploy unlocks more" is only confirmed for monitoring.
6. Refusals use "not possible now" on Deploy, Merge, Move, Re-prompt, Read, Respond, Write scenario (button title). Taste wants a clause saying why.
7. Pointer drag of a placed part did not move it (drag from tile body to empty board; nothing happened). Keyboard arrows do move it.
8. Readings tab: "More from monitoring" is a collapsed list of zeros; no age shown anywhere.
9. Dark-days counter stays 0 days while no release goes live for 6 days; unclear to a player what it counts.
10. Released tickets pile up: the queue buttons let me Deploy repeatedly ("Release 31") while "Ticket 30" sits at "Your desk"; unclear what each release contains.
11. Icons: `bun run icons` reports 11 parts still on a role icon (autoscaler, change router, chaos, digital twin, evaluator, fuel stop, gateway, holdout scenarios, model router, threshold, ticket router). On the shelf digital twin, evaluator and holdout scenarios share one icon, and autoscaler and change router share one.

## Taste breaks
- "not possible now" and "not unlocked yet" refusals (above).
- Headings "Your queue" etc fine; no exclamation marks or emoji seen.
- Shelf lists parts the player cannot use with no lock note.

## Checks
(a) Holds: page 1440x900, scrollHeight 900; board is the centre column (~950 px of 1440). Shelf and rail scroll inside themselves.
(b) Partly holds: the part lands at the click snapped to the grid, and wiring works: monitoring wired itself to production "scale" on placement. Worker and deploy did not self-wire (I wired them by hand); deploy and production placed overlapping.
(c) Fails: icons present on every shelf row I saw, but not distinct (bug 11).
(d) Holds: Day 0, 00:00 until the first part was placed; then the clock ran.
(e) Partly: the placement refusal and the sr-only notice speak but give no reason beyond "not unlocked yet"; button refusals say "not possible now".
(f) Fails for the "says what unlocks it" half; first deploy did unlock monitoring placement (it refused before, accepted after).
(g) Not observed: no sensor with a numeric reading and an age (only monitoring zeros and "reputation 100%").
(h) Not observed for a held part by something: picking up a part from the shelf gives status "Holding lint. Click the board to place it, Escape puts it back." and a dim ghost; that is the player holding it. No part on the board was held by anything and no "held by" text appeared.

## Addendum: incident run (same tab, same run, continued to Day 21; server restarted on 4320 after I stopped it, page state kept)
- Day 20: "Incident 1, diagnose" appeared at Production in Waiting for you with no interrupt of the clock. Respond is offered as two buttons: "Respond: incident 1, 120 min" and "Respond: incident 1, diagnose, 120 min". Clicking one put "Respond, 70 min left" in hand. Day 21: Incident 2 diagnose, and Incident 1 now "mitigate". Readings: incidents 2, outage minutes 0, reputation 100%. Responding did not need a responder part.
- Bug 12: the selected incident card is solid cyan and its second line ("Production") is unreadable (cyan on cyan). See 05.
- Bug 13: a second Respond click while one was in hand printed "Respond: not possible now" under the buttons (a refusal with no reason).
- Bug 3 refined: the held-part ghost after a refused placement stays until Escape; status says "Holding <part>" while held.

## Corrections from source reading
- Refusal text: `src/app/queue.ts` `refused()` returns "<Act>: not possible now" and drops the engine's reason. This is the cause of bugs 1 and 6 for button refusals.
- Part rows carry `unlock` strings in `src/engine/parts/*.ts` (merge, lint: "first deploy"; metrics, cost meter: "first subscriber") but `src/app` never shows them. Check (g) needs a subscriber, which my run never got, so it is untested, not failed.
- Dark day: per taste.md a dark day is a day with no act on which a release went live. My idle days had no release, so 0 is expected; I did not try queuing tickets to ship across a day with no act, so a dark day is untested.
- Deploy was refused until the worker, deploy and production were wired and a change was merged; the reason was not shown.
