# Dark Factory

A sandbox factory game about agentic development, where the items on the belt lie. Every change carries hidden properties (a defect, gamed tests, scope drift). Gates catch them with some probability at some cost, and whatever escapes comes back later as a red `main` or an incident. Generating changes is cheap; the player's real job is building the machine that verifies them.

This repo holds the prototype: build-order steps 1 and 2 of the design plan, plus placement and wiring, and saves.

1. A headless simulator with a benchmark contract, a CLI shift report, and the two headless tests (axes trade-off, economy balance).
2. The game in the browser: the player builds the factory from parts, wires them, and runs shifts on it in the growth economy.

The later steps (trust research, deploy and monitoring, the lights-out finale) only proceed if tests 1, 2 and 4 pass. Tests 1 and 2 pass, see below. Test 4 needs people.

## Run it

```bash
bun install
bun test                         # invariants, plus tests 1 and 2 as regression guards
bun run check                    # tsc for the simulator (no DOM) and the board
bun run shift --factory manager  # play a bot factory on contract 7, one report per shift
bun run shift --factory ci-only --economy --shifts 20
bun run sweep                    # test 1
bun run economy                  # test 2
bun run dev                      # the game at http://localhost:3000
bun run build                    # static site in dist/
```

Merges to `main` deploy `dist/` to GitHub Pages at https://james-carr.org/dark-factory/.

## The simulator

`src/sim/` is plain TypeScript with no DOM: a fixed one-minute tick, seeded randomness, and an event log. A shift is 480 simulated minutes.

The factory is a graph of parts and wires (`src/sim/graph.ts`): a backlog (WIP limit, dependencies), workers (one workspace per item in flight, one model tier each), routers that split work by class, local checks on shared test environments, CI (flaky, capped reruns), review agents (single or voting), one human review (spends attention, tires as its queue grows), and merge (rebases when an overlapping change landed first), then `main`. Wires set the forward path. A layout runs only when every output of a part the backlog reaches is wired, nothing loops, work is built exactly once on every path, and no path passes the same kind of gate twice. A caught change goes back to the worker that built it. Past that worker's retry cap it is parked as blocked until a human unblocks it, and a second block drops it. Red-main fixes and incident follow-ups take an expedite lane past the WIP limit.

Hidden properties are drawn from a counter-based hash of the item's seed, the question asked and the attempt number, never from a shared stream. So the same contract lies the same way in every factory: a change that hides a major defect from CI hides it at WIP 1 and at WIP 8.

Tokens are a per-shift budget; agents pause when it runs out. Attention is 16 points per shift and never grows. Incidents may push it into debt, at most one shift deep.

Every number in `TUNING` (`src/sim/model.ts`) and `DEFAULT_ECONOMY` (`src/sim/sim.ts`) is a placeholder, tuned only so tests 1 and 2 pass. None is measured from a real team.

## Test 1: do the three axes trade off?

Sweep 200 of the 5,832 configurations (WIP, model tier, environments, checks, CI, review mode, human-review policy, retry cap) on benchmark contract 7: 132 items over 8 shifts, $500 per shift. The axes are tokens per merge, median lead time (unmerged items count as never), and attention per merge. Quality is a floor: a run whose merged changes average under 0.85 true satisfaction does not score. Kill if the Pareto front has fewer than five distinct designs, or one design dominates. A design is the tier plus the gate set; WIP, environments and retry cap are knob settings of a design.

| Run | Configurations that score | On the front | Distinct designs |
| --- | ---: | ---: | ---: |
| contract 7, 200 sampled | 136 | 9 | 9 |
| contract 7, all 5,832 | 3,720 | 45 | 9 |
| contracts 11, 23, 42, 99, 200 sampled | | 14 to 18 | 11 to 13 |
| contracts 3, 5, 13, 17, 31, 200 sampled (not used in tuning) | | 9 to 18 | 8 to 14 |

Only factories that run local checks pay rent for extra test environments. The first row is measured under that rule; under the old one, where rent was due with checks off too, it read 135 scoring with the same 9 on the front and 9 designs. The other rows were measured under the old rule.

The first run failed: on a five-shift contract 7 the front held 3 designs, all on the cheap tier. Two causes. The floor then divided by every demanded item, so it charged unfinished work a second time (lead time already does) and cut every attention-limited design. And the cheap tier was both faster and cheaper than mid. The fixes were scoring the floor over merged items, making cheap models no faster than mid, and making context rot hit small models harder. Tuning looked at contracts 7, 11, 23, 42 and 99; contracts 3, 5, 13, 17 and 31 were run once afterwards.

Pass. What the front says about the placeholder balance:

* Cheap models with CI, with or without a single review agent, reach about an hour of median lead time for $12 to $17 per merge. Frontier designs bring attention per merge down to 0 to 0.05, at $44 to $61 per merge.
* Human review never reaches the front on contract 7. With 16 attention points a shift, reviewing every change caps a factory near seven merges a shift against 14 arriving, so a human-review design loses on lead time and on attention and wins nothing back. That is the attention wall the pairing and manager eras are built around, but it also means no benchmark score rewards human review yet.

## Test 2: does the sandbox economy stall or run away?

Eight scripted bot factories, five seeds each, 100 shifts each, starting at 30 users. Shipping verified work grows users, incidents and a stale backlog shrink them, users bring demand, and revenue sets the next shift's token budget. A run is still growing when its mean over the last 20 shifts beats every shift of its first half. Kill if every run dies, or if some bot is still growing in most of its seeds. A bot that dies in every seed does not count as a stall: the plan's criterion is users always hitting zero.

This rule was chosen after the first runs. The first versions killed on any single growing run, measured against that run's own earlier shifts; they flagged noisy plateaus that 200- and 300-shift runs showed levelling off.

| Bot | Users at shift 100 | Peak | Fate |
| --- | --- | ---: | --- |
| by-hand | 51 to 96 | 109 | plateau in 5 of 5 |
| pairing | 82 to 103 | 111 | plateau in 5 of 5 |
| manager | 88 to 101 | 122 | plateau in 5 of 5 |
| spec-writer | 120 to 153 | 190 | plateau in 5 of 5 |
| ci-only | 203 to 308 | 438 | plateau in 5 of 5 |
| yolo (no gates) | 86 to 136 | 152 | plateau in 5 of 5 |
| cheap-auto | 148 to 192 | 329 | plateau in 5 of 5 |
| frontier-auto | 0 | 30 | dead in 5 of 5 |

Pass: 35 plateaus, 5 deaths, nothing still growing. On seeds 6 to 15, not used in tuning: 67 plateaus, 10 deaths (all frontier-auto), and 3 runs still growing (pairing in two seeds, spec-writer in one), so no bot grows in most seeds. Notes:

* frontier-auto dies in its first shifts: six isolated environments leave $55 of a $180 budget, about 40 minutes of frontier work a shift, so the backlog goes stale and users leave.
* yolo, with no gates at all, plateaus level with manager. Its ceiling is incidents; manager's is attention. Entropy (build step 5), where every merge raises the defect rate of what is built on top, is the mechanism meant to push yolo down.
* Automated factories boom and bust: escapes mature into incidents, incidents churn users and eat attention, then the factory recovers.

## Test 4: is a shift fun to watch?

The game (`src/web/`) opens on a small working factory: WIP 1, mid-tier workers, and you reviewing every change. Add parts from the palette, drag from a part's output dot to another part to wire it (or use the Outputs lists in the side panel), and set each part's options in the side panel. Edits apply while the clock runs; a layout with problems pauses the run until it is fixed, and the problems list says what to fix. A shift takes three minutes at 1x, with 4x and 16x available; the ticker pauses when the tab is hidden. Each shift ends with a report: users gained and lost (everyday churn, stale requests, incidents), next shift's budget, merged, blocked, lead time, red `main`, tokens, attention, interventions, incidents, where work waited, and catches per gate. Closing the report leaves the clock stopped until the player starts the next shift. The layout and the whole run are saved in the browser, one save per `?seed=`; after a change to the simulation rules the factory is kept and the run restarts at shift 1. Satisfaction stays a question mark on purpose.

Not run. It needs playtesters, as do tests 3 and 5.

## Layout

| Path | What |
| --- | --- |
| `src/sim/model.ts` | item model, factory config, every tuning number |
| `src/sim/graph.ts` | the factory as parts and wires: editing, validation, the plan the simulator runs |
| `src/sim/demand.ts` | benchmark contracts and economy demand |
| `src/sim/sim.ts` | the simulator |
| `src/sim/game.ts` | a saved run: the layouts it used and when, replayed on load |
| `src/sim/score.ts` | scoring, DORA five, Pareto front |
| `src/sim/experiments.ts` | tests 1 and 2 |
| `src/sim/presets.ts` | bot factories |
| `src/sim/report.ts` | text shift reports |
| `src/cli/` | `shift`, `sweep`, `economy` |
| `src/web/` | the game: board, editor, side panel, saves |
| `test/` | invariants, the graph rules, save and replay, and the balance guards |

<!-- playtest:start -->
## Latest playtest

A separate agent plays the game through its UI after every fifth merged plan bullet and saves screenshots to the `playtest-screenshots` branch. These are the newest ones. [Full set with captions, 390 px views and the report](https://github.com/jamescarr/dark-factory/blob/playtest-screenshots/latest/README.md).

<img src="https://github.com/jamescarr/dark-factory/blob/playtest-screenshots/latest/s1.png?raw=true" width="480" alt="playtest screenshot 1">
<img src="https://github.com/jamescarr/dark-factory/blob/playtest-screenshots/latest/s2.png?raw=true" width="480" alt="playtest screenshot 2">
<img src="https://github.com/jamescarr/dark-factory/blob/playtest-screenshots/latest/s3.png?raw=true" width="480" alt="playtest screenshot 3">
<img src="https://github.com/jamescarr/dark-factory/blob/playtest-screenshots/latest/s4.png?raw=true" width="480" alt="playtest screenshot 4">
<img src="https://github.com/jamescarr/dark-factory/blob/playtest-screenshots/latest/s5.png?raw=true" width="480" alt="playtest screenshot 5">
<img src="https://github.com/jamescarr/dark-factory/blob/playtest-screenshots/latest/s6.png?raw=true" width="480" alt="playtest screenshot 6">
<!-- playtest:end -->
