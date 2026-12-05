# Playtest: commit 353e4cee, 25 of 35 plan bullets merged

## How I ran it
- `bun install --frozen-lockfile` (no changes), then `bun src/app/index.html --port 4325` (the new app; `bun run dev` is the bootstrap). Served at http://localhost:4325/?seed=1.
- The server's supervisor reported exit code 0 right after "ready"; the page still loaded and ran. Later the page console logged repeated `WebSocket ... /_bun/hmr failed: Connection refused`. I did not see a crash.
- The HMR websocket errors come from my own server process having exited, not from the game; not a game bug.
- Headless WebKit tab at 1440x900, pointer and keyboard only. Clock ran at 1x then 16x, to Day 5.

## Screenshots
- 01-opening-1440.png: empty board, "First move: place a worker.", Parts palette, ~65 readings in the header, clock Day 0.
- 02-first-part-1440.png: one "worker mid" part placed on the board (ports: rework, tickets in; done, gave up out), tank 40 drawn from root tank.
- 03-days-dark-1440.png: Day 5, five parts (worker, review, merge, deploy, production) wired in a loop, dark days in a row 5, balance 35,986.67, burn 4,013.33, runway 9. Page scrolled ~35 px and board zoomed in.

## What a player can do at this commit
- Place parts from the palette (workers, gates, sensors, controllers) by clicking a palette button then the board.
- Select parts by pointer or `N` / Shift+N (board focused); inspector shows effort, dispatch, template, tank, port rules.
- Wire parts with the inspector's "Wire from"/"Wire to" selects and Wire/Unwire buttons (keyboard-only path worked: N to select, Tab to selects, Wire). Wired review done -> merge -> deploy -> production, review failed -> worker rework.
- Clock: Pause, 1x/4x/16x; days count; balance falls with burn; "dark days in a row" counts up.
- Not observed / not available:
  - Write a ticket: no control exists. The worker's "tickets" port says "No ticket output left to wire." No ticket source part in the palette.
  - Prompt, read a result, merge, deploy as player actions: no items ever appeared, so none could be done. `I` (show next item) showed nothing.
  - Incident and response: none in 5 game days (incidents 0). Not reached.
  - Revenue/users stayed 0. Money picture is only balance, burn, runway, cost.
- Headless `bun run play --days 30 --seed 1`: layout empty, bot idle; 30 dark days, balance 36000, burn 0, runway Infinity, 2 outside events (day 20 bad dependency, day 21 flaky ci), score "longest run of dark days 30", replay: match. Full output saved at /tmp/play.txt (key lines above).

## Bugs and rough edges
1. Default "Wire from" in a part's inspector is the part's own `done` output, so pressing Wire right away makes a self-loop (worker done -> worker rework). Repro: place worker, select, press first Wire button under "rework".
2. Header readings "held for player" and "received" show `0 0 0 0 0` (repeated zeros) after parts are wired; at first they showed single values. Repro: wire parts in a loop; look at "received" in the header.
3. Wheel scrolling (`scroll` over the board) zooms the board and also scrolled the page ~35 px, cutting the header; the zoom level changed between steps without a zoom action from me. Panel is taller than the viewport at 900 px (page scrollHeight 963), so a select in the inspector is "outside the viewport" until scrolled.
4. Placement did not land where clicked (part placed at click point, later clicks at the same coordinates hit a different part after the board re-zoomed); parts snap close together and wires route through other parts' bodies (see 03).
5. Yellow focus ring around the whole board after keyboard use (03); okay for focus, but heavy.
6. The loop cannot do any job: there is no ticket source, so every wired layout stays dark. First-time player cannot get past placing and wiring.

## Taste.md mismatches
- Header is ~65 raw readings in lowercase labels with no grouping, including internal ones (`root tank`, `part and item tanks`, `acts`, `outside events`). Taste asks for instrument-panel density, but "Runway 9" has no unit ("Numbers carry units"); `burn by month 4003` / `price 20` / `balance` lack units or currency.
- Runway `∞` / `Infinity` in the headless output; header shows `9` with no "months".
- Palette uses "drop", "merge", "review" sentence case without a verb; buttons for Place are named "Place ..." only in accessible names. Fine.
- Empty-board hint is one line, matches taste. No exclamation marks or emoji seen.
- Hover/inspector copy "No ticket output left to wire." reads as an error-like message while no ticket output exists anywhere.
- Panel colors: board and panels on near-black with cyan structure, matches taste; amber/green status not seen because no item moved.
