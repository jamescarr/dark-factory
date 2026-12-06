# Playtest, commit 81addb74, plan bullets merged 5 of 32

## How I ran it
`bun install --frozen-lockfile`; `bun src/app/index.html --port 4305` (what `bun run dev` runs) at http://localhost:4305/?seed=1; headless Chromium, 1440x900. Server stopped at the end. About 24 game days played, mostly at 16x.

## Screenshots
- 01-opening-1440.png: empty board, one hint line, parts shelf with locked parts, Day 0 "Waiting for your first move".
- 02-first-part-1440.png: worker cheap placed, clock running at 8 s in. The tile sits against the board's left edge, its left port labels (k, s, d) clipped.
- 03-wired-parts-manual-1440.png: worker, deploy, production wired by dragging, monitoring placed; one release live. Every ticket, prompt and deploy was a click of mine, so this is not a self-running loop (I first named it "loop-running" and renamed it).
- 04-news-day20-1440.png: top-bar news line "Day 20: A dependency went bad." and the News tab entry.
- 05-incidents-open-1440.png: two incidents in the Production tab with stage lines and Respond; both news lines in the top bar.

## What a player can do at this commit
Place parts (click palette, click board; snaps to a 120 px grid), drag port to port, write a ticket, prompt, deploy (a change went worker -> deploy hold -> production, "features live" 1, then 2), read the Production tab and release log, set a price (Money tab, number field, Enter), watch balance fall, see an outside event on its day (day 20 bad dependency, day 21 flaky CI), see monitoring find it, queue Respond. Layout kept at 360 px pitch: gaps 170 px between tiles, rows 240 px apart (tile height ~70 px). The game snapped each part to the grid; it did not snap a part against another.

## Not reached / missing
- Never got a subscriber in 24 days (price 20, one feature live twice): no revenue, so no feedback collector, mid worker, analytics, metrics, cost meter. Everything after that in the plan was unreachable by me.
- Merge/lint/unit tests unlocked after first deploy; I did not wire merge in. No change was ever held, so Merge, Read, Re-prompt were never exercised.
- Incident 1 got to "mitigate" and incident 2 to "diagnose" after one Respond; I did not finish them. No money-vs-incident picture beyond balance.
- Keyboard-only task: filled the price field and pressed Enter in the field (the field was focused by script `fill`, so not a pure keyboard run). Tabbing/arrow-moving a tile not tried.

## Bugs and rough edges
1. Belt items, queue count and port labels overlap: on the worker->deploy belt "done", "in" and "1/20" labels sit under the belt (03, 04). Repro: wire two parts 170 px apart, send a change.
2. Top bar grows a second row when news lands (04): board and rails shift down by about 20 px (board top 48 -> 68). Page still did not scroll (scrollHeight 900).
3. Two news items join with no separator in the page text ("Day 21: CI turned flaky.Day 20: ..."); visually separated by "/".
4. Palette click at (300,300) put the tile at left edge 195 (clamped to grid); port labels left of the first tile are cut by the board edge.
5. Clicking the 1x/16x buttons by index while also clicking tabs paused the clock once ("Paused" appeared with a Prompt queued); I did not isolate why.
6. Balance falls about $138 a day with no users; the engine headless run shows cost 4000 at day 30 under an empty layout, so not comparable.

## Taste
- No exclamation marks or emoji seen. Locked-part lines follow "After the first X."
- News copy "A dependency went bad." fine. Parts shelf descriptions are long and push the shelf past one screen (scrolls inside its rail, allowed).
- Price tab message "Price: the price is already that." is chatty compared to the voice rules.

## Checks for this plan
(a) Holds with a caveat: page never scrolled at 1440x900 (scrollHeight 900); board is about 65% of width. Layout shifts 20 px when the news row appears.
(b) Holds: top bar showed "Day 20: A dependency went bad." as the event landed; the News tab kept it with a link to Incident 1; the day-21 event was added.
(c) Not testable: no subscriber, feedback collector locked ("After the first subscriber."), no Backlog tab exists in the tab list (Queue, Production, News, Readings, Money, Score).
(d) Not testable, same reason.
(e) Not testable: no multi-piece plan or join reached.
(f) Partly: Readings said "No sensor is placed." before monitoring; after placing it, only monitoring's numbers (incidents, outage minutes, reputation, deploys lateness) appeared. No codebase size, debt or freshness gauge seen, and no sensor for them was available.
(g) Not testable: no Market tab, no Launch verb in the tab list or verbs.
(h) Partly: `bun run icons` reports 41 icons, 36 parts, "parts on a role icon: none", 0 bad paths. I did not look at the gallery; in the shelf the icons I saw looked different from one another.
(i) Holds for what I saw: no hidden instruction text anywhere; incidents are described as "Bad dependency, in force", "Flaky ci, over".

## Headless run
`bun run play --days 30 --seed 1` output saved in play-30d-seed1.txt (layout empty, bot idle: 0 acts, cost 4000, revenue 0, 2 outside events day 20 and day 21, score "months of runway 9", digest bfe81bb5, replay: match). Tail:
```
score: longest run of dark days 0, months of runway 9, margin none, token spend per revenue dollar none
digest: bfe81bb5
replay: match
```

## Addendum after review
- Screenshot overlap: 02 shows the worker's left port labels clipped by the board edge. 03, 04 and 05 show the `done`, `in` and `1/20` labels overlapping the worker->deploy and deploy->production belts. Spacing was already 170 px between tiles, so this is items and belt drawn over labels, not a layout fault of mine. I shipped these images unreshot and list it as bug 1 and 4. 05 also shows both news lines in one top-bar row; they do not touch (a "/" separates them).
- Check (h) method: only `bun run icons` output (41 icons, 36 parts, none on a role icon, 0 bad paths) plus the shelf icons visible in screenshots 01-05. I did not open `src/app/icons.html`, so "no two look alike" is not verified.
- Merge and Read result were never exercised: the change went worker -> deploy hold with no held change, and both verbs stayed disabled ("no change is held"). I did not try wiring to another port to hold one. Re-prompt, Move, Write scenario likewise unused.
- Price entry was not keyboard-only: I focused the field and filled it by script, then pressed Enter in the field. The keyboard-only task is not done. Tab counts and focus visibility were not observed.
- Subscribers: price 20 set on day 4 and still no subscriber by day 24, so feedback collector and the checks that depend on it stayed locked.
