# Playtest: factory-floor, commit fc192f19, 15 of 33 bullets merged

## How I ran it
`bun install --frozen-lockfile`; `bun src/app/index.html --port 4315` (same as `bun run dev`, port forced); URL `http://localhost:4315/?seed=1`. Headless Chromium tab at 1440x900. Server stopped at the end. Headless WebKit was tried first (see bug 1).

## Screenshots
- 01-opening-1440.png: opening view, empty board, "First move: place a worker.", parts rail, queue rail, Day 0 00:00.
- 02-parts-placed-1440.png: worker cheap, drop (auto-wired from worker) and deploy on the board, Day 0 00:48.
- 03-first-deploy-monitoring-1440.png: Day 5 after the first deploy: worker 4 -> deploy 3 -> production 5 wired, monitoring sensor placed and reading, rail scrolled to show the unlocked parts.
- 04-day19-backlog-1440.png: Day 19 after a reload; 51 tickets waiting at the player's desk, worker 1 still wired to a drop, a second worker/deploy/production trio added, no incident.
Only 4 distinct stages reached; no money picture (cost meter locked), no incident (none occurred in about 10 game days).

## What a player can do
- Pick a part from the rail (click, drag, or keyboard: `P`, Enter, arrows, Enter) and place it; it snaps to the grid and the status line says what happened ("Placed drop 2, wired worker cheap 1 done to drop 2 in.").
- Wire by dragging port to port ("Wired worker cheap 4 done to deploy 3 in.") or from the inspector's Wire dropdowns.
- Write ticket (30 min), Prompt, Move item, Deploy all worked. Deploy gave "Release 4, 1 change, Live" in the Production tab and `features live 1`.
- Clock: 1x/4x/16x, Day counter, balance falls daily, hours left resets daily.
- Monitoring sensor Readings (incidents, outage minutes, reputation, "More from monitoring" list).
## Missing or blocked at this commit
- Merge, Read result, Respond, Write scenario, Re-prompt never became possible in my run (no merge/review part could be placed; all "not unlocked yet" even after the first deploy except monitoring). I never got a result to read or merge.
- No incident, no responder (locked), no money picture (cost meter locked; Money tab shows only "price / a month / root tank / add tokens / Fund").
- No dark-day counted (stayed 0 days; one deploy only).

## Plan checks
- (a) Page never scrolls, board most of the screen: holds. scrollHeight 900 = innerHeight 900. Board is about 950 of 1440 px wide; the rails scroll inside themselves. Caveat: a part near the right edge (production 5) is clipped by the board edge.
- (b) Part lands where pointed and wires to a neighbour: holds. Parts centre on the click point, snapped to grid. Drop auto-wired to worker 1 done; production auto-wired to deploy done. Note the auto-wire sent worker 1's done into a drop, which discards work, so the first ticket went nowhere.
- (c) Icons: every rail entry shows an icon; sensors and parts look distinct. But several look alike: digital twin, evaluator and holdout scenarios share one icon (same glyph); change router, fuel stop, model router, threshold and ticket router share one slider glyph. Does not hold.
- (d) New run waits at Day 0 until first move: does NOT hold. With no part placed the clock ran (Day 0 00:00 -> 00:23 -> 00:37 while I read the page) and balance went from $40,000 to $39,867.
- (e) Refused act says why: partly. Disabled-action tooltips say "Deploy: not possible now" with no reason (taste.md calls that exact string the wrong form). Refused placement says "Not placed: the part is not unlocked yet." which names no reason or condition.
- (f) Locked part says what unlocks it: does NOT hold. Locked parts look and read the same as unlocked ones in the rail (no title, no lock mark, not disabled); only the refusal after a click says "not unlocked yet", with no unlock condition. First deploy did unlock monitoring (placed fine after), while metrics, cost meter, responder, review, unit tests, merge stayed locked; headless run says 12 of 28 unlocked at day 30 with no play.
- (g) Sensor readings show their age: not observed. Monitoring readings show values (incidents 0, outage minutes 0, reputation 100%) with no age or timestamp. The Production panel does show "Day 4 16:35" for a release.
- (h) Held part says it is held and by what: not observed; nothing was held in my run.

## Addendum: second pass
- A fresh tab opened later resumed the saved run at Day 12 (layout and clock persisted in the browser), not Day 0. Check (d) was therefore taken from the first tab only (Day 0 00:00 -> 00:23 -> 00:37 with no part placed; I had only loaded `?seed=1` and pressed nothing).
- Tickets arrive on their own and pile up while the clock runs at 16x: 51 waiting by Day 19. Prompt kept offering worker cheap 1 (wired to a drop), so extra prompts were discarded; my first-pass auto-click loop did exactly that and wasted player hours. That was my play, not only a game bug.
- My second-pass loop never reached Move/Deploy again (Move showed "not possible now" with 51 tickets at the desk), so no further deploys, no incident and no response were seen through Day 19.
- The rail has keyboard hints visible on the page (P and Q badges, buttons titled "Key: Space", "Key: 1".."3"). Keyboard placement (P, Enter, arrows, Enter) worked.
- The earlier truncated rail text in my notes was my tool output being shortened, not a page defect. The WebKit blank-label screenshot (bug 1) was seen in the image itself.

## Bugs and rough edges
1. Headless WebKit: after placing parts, screenshots lost most text (button labels in both rails, header values blank) while the DOM text was intact. Repro: open the game in headless WebKit, place a part, screenshot. Chromium rendered fine. Not investigated further.
2. Clock runs before first move (check d). Repro: open the page and wait 5 s.
3. Prompt always picks the first worker (worker cheap 1 whose output goes to a drop). There is no way I found to pick another worker from the queue rail; ticket 2 and 3 went to worker 1 until I used Move to send the ticket to worker 4. Dead-end first run.
4. Auto-wire attached worker 1 to a drop, a discarding gate; first prompt produced nothing readable. No message said the work was dropped.
5. Port labels overlap and clip: on worker #1 the left ports labels "ork / ets / old" are cut off against the drop tile placed beside it; "productio" is cut off at the board edge.
6. Queue tab content disappears when Production/Readings is selected, and Prompt button click while on another tab times out (button zero-size). Expected, but the Queue hint is not visible from the other tabs.
7. Selecting a part by clicking it opens the inspector over the board, covering the rest of the board near the right.
8. Prompt stays enabled with "worker cheap 1, 50 min" when the worker holds nothing to do; clicking it repeatedly spent the player's hours (hours left fell to 0.78 h) without any message.

## Taste breaks
- "Deploy: not possible now" and similar: taste.md says a refused act says why in one clause.
- "Not placed: the part is not unlocked yet." and unmarked locked parts: taste.md says a locked part says what unlocks it ("After the first deploy.").
- Empty-state sentence "Nothing serves users yet." fine. Header label text is lowercase and non-breaking; no emoji or exclamation seen.
- Page does not scroll; the rails scroll internally as the taste file asks. Rail layout puts descriptive text for sensors in the shelf only; fine.

## Headless run
`bun run play --days 30 --seed 1` (full output in play-30d.txt): layout empty, bot idle, 0 acts, cost 4000, revenue 0, ended no, outside events 2 (day 20 bad dependency, day 21 flaky ci), 0 deploys, 12 of 28 parts unlocked, incidents waiting for a hand 2, runway 9 months, score longest dark run 0, replay: match.
