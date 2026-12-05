# Dark Factory

A sandbox factory game about agentic development, where the items on the belt lie. Every change carries hidden properties (a defect, gamed tests, scope drift). Gates catch them with some probability at some cost, and whatever escapes comes back later as a red `main` or an incident. Generating changes is cheap; the player's real job is building the machine that verifies them.

This repo holds the prototype: build-order steps 1 and 2 of the design plan.

1. A headless simulator with a benchmark contract, a CLI shift report, and the two headless tests (axes trade-off, economy balance).
2. One fixed factory on screen, driven by the simulator, with three live knobs.

Steps 3 to 8 (placement and wiring, saves, trust research, deploy and monitoring, the lights-out finale) only proceed if tests 1, 2 and 4 pass. Tests 1 and 2 pass, see below. Test 4 needs people.

## Run it

```bash
bun install
bun test                         # invariants, plus tests 1 and 2 as regression guards
bun run check                    # tsc for the simulator (no DOM) and the board
bun run shift --factory manager  # play a bot factory on contract 7, one report per shift
bun run shift --factory ci-only --economy --shifts 20
bun run scenario                 # play the three-knobs scenario, one report per shift
bun run gif                      # render docs/gif/*.gif; needs Chrome and the animated-flow-gif renderer
bun run sweep                    # test 1
bun run economy                  # test 2
bun run dev                      # the board at http://localhost:3000
bun run build                    # static site in dist/
```

Merges to `main` deploy `dist/` to GitHub Pages at https://james-carr.org/dark-factory/.

## A scenario: three knobs, four shifts

Seed 1 is the board's default. Each GIF is one shift at the game's 16x, 09:00 to 17:00, followed by its report card, drawn by the same board code the game uses. Knob changes happen at 09:00 of the shift they are listed under. `bun run scenario` plays the same four shifts headless and prints each report with its events; `bun run gif` renders the GIFs.

| Shift | Knobs | Merged | Median lead time | Tokens | Attention spent | Backlog at close | Waited most on |
| ---: | --- | ---: | ---: | ---: | ---: | ---: | --- |
| 1 | concurrency 2, 1 environment, human review on | 6 | 4h 39m | $156 | 13.3 of 16 | 7 | wip limit, 26h 39m |
| 2 | concurrency 6 | 8 | 6h 11m | $301 | 14.8 of 16 | 5 | attention, 17h 46m |
| 3 | 2 environments, human review off | 22 | 2h 46m | $349 | 0.0 of 16 | 0 | dependency, 13h 18m |
| 4 | unchanged | 17 | 1h 05m | $248 | 6.0 of 16 | 0 | environment, 43m |

**Shift 1.** Two workers, and every change waits for the one human: 6 merge and the backlog ends at 7.

![Shift 1 at 16x. Two workers build while the backlog stays full at WIP 2 of 2; one change at a time sits in human review. The MERGED TODAY tile climbs to 6, then the report card shows a 4h 39m median lead time, $156 of $500 spent, 13.3 of 16 attention and a backlog of 7.](docs/gif/three-knobs-shift-1.gif)

**Shift 2.** Concurrency 6: the line fills, but attention runs out and changes queue at human review; 8 merge.

![Shift 2 at 16x. The line fills to WIP 6 of 6 across workers, checks, CI and the review agent; the attention bar at human review drains to 1.3 of 16 and changes wait there. The report card reads 8 merged (+2 vs last shift), 6h 11m median lead time, 14.8 of 16 attention, backlog 5.](docs/gif/three-knobs-shift-2.gif)

**Shift 3.** Human review off and a second test environment: 22 merge and the backlog empties. At 10:09 feature #10 merges with a major defect no gate caught, and nothing on the board shows it.

![Shift 3 at 16x. With human review off, changes skip the human and go from CI and the review agent straight to merge, two test environments run in parallel and the backlog drains to zero. The SATISFACTION tile stays a question mark. The report card reads 22 merged (+14 vs last shift), 2h 46m median lead time, $349 of $500, 0.0 of 16 attention.](docs/gif/three-knobs-shift-3.gif)

**Shift 4.** Same settings: at 14:20 that change comes back as an incident costing 6 of 16 attention points.

![Shift 4 at 16x. The line runs light with an empty backlog. Around 14:20 an INCIDENT marker appears at human review, attention drops, and the INCIDENTS tile turns red at 1. The report card reads 17 merged (-5 vs last shift), 1h 05m median lead time, 6.0 of 16 attention.](docs/gif/three-knobs-shift-4.gif)

On seed 3 the same third shift turns `main` red twice, 10:15 to 11:05 and 11:55 to 13:27: merges hold while an expedited fix goes through.

![Shift 3 on seed 3 at 16x. At 10:15 MAIN turns red, MERGE shows HELD and the MAIN RED tile counts up in red; main goes green at 11:05, red again at 11:55 and green at 13:27. The report card reads 25 merged, 7h 04m median lead time, main red 2h 22m.](docs/gif/red-main-shift-3.gif)

## The simulator

`src/sim/` is plain TypeScript with no DOM: a fixed one-minute tick, seeded randomness, and an event log. A shift is 480 simulated minutes.

The flow is intake, backlog (WIP limit, dependencies), workers (one workspace per item in flight), local checks on shared test environments, CI (flaky, capped reruns), review agent (single or voting), human review (spends attention, tires as its queue grows), merge (rebases when an overlapping change landed first), then `main`. A caught change goes back to its worker. Past the retry cap it is parked as blocked until a human unblocks it, and a second block drops it. Red-main fixes and incident follow-ups take an expedite lane past the WIP limit.

Hidden properties are drawn from a counter-based hash of the item's seed, the question asked and the attempt number, never from a shared stream. So the same contract lies the same way in every factory: a change that hides a major defect from CI hides it at WIP 1 and at WIP 8.

Tokens are a per-shift budget; agents pause when it runs out. Attention is 16 points per shift and never grows. Incidents may push it into debt, at most one shift deep.

Every number in `TUNING` (`src/sim/model.ts`) and `DEFAULT_ECONOMY` (`src/sim/sim.ts`) is a placeholder, tuned only so tests 1 and 2 pass. None is measured from a real team.

## Test 1: do the three axes trade off?

Sweep 200 of the 5,832 configurations (WIP, model tier, environments, checks, CI, review mode, human-review policy, retry cap) on benchmark contract 7: 132 items over 8 shifts, $500 per shift. The axes are tokens per merge, median lead time (unmerged items count as never), and attention per merge. Quality is a floor: a run whose merged changes average under 0.85 true satisfaction does not score. Kill if the Pareto front has fewer than five distinct designs, or one design dominates. A design is the tier plus the gate set; WIP, environments and retry cap are knob settings of a design.

| Run | Configurations that score | On the front | Distinct designs |
| --- | ---: | ---: | ---: |
| contract 7, 200 sampled | 135 | 9 | 9 |
| contract 7, all 5,832 | 3,720 | 45 | 9 |
| contracts 11, 23, 42, 99, 200 sampled | | 14 to 18 | 11 to 13 |
| contracts 3, 5, 13, 17, 31, 200 sampled (not used in tuning) | | 9 to 18 | 8 to 14 |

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

The board (`src/web/`) runs one fixed factory: mid-tier workers, local checks, CI, one review agent, retry cap 2. Its three knobs work mid-shift and between shifts: concurrency (1 to 8), a second test environment, and human review on or off. A shift takes three minutes at 1x, with 4x and 16x available; the ticker pauses when the tab is hidden. Each shift ends with a report: merged, blocked, lead time, red `main`, tokens, attention, interventions, incidents, where work waited, catches per gate, and how many times each knob was touched this shift and this session. The knob counts feed the kill criterion ("nobody touches a knob twice"). Closing the report leaves the clock stopped until the player starts the next shift. Satisfaction stays a question mark on purpose.

Not run. It needs playtesters, as do tests 3 and 5.

## Layout

| Path | What |
| --- | --- |
| `src/sim/model.ts` | item model, factory config, every tuning number |
| `src/sim/demand.ts` | benchmark contracts and economy demand |
| `src/sim/sim.ts` | the simulator |
| `src/sim/score.ts` | scoring, DORA five, Pareto front |
| `src/sim/experiments.ts` | tests 1 and 2 |
| `src/sim/presets.ts` | bot factories and the board's factory |
| `src/sim/scenario.ts` | the board's factory as one function, and the scripted scenarios |
| `src/sim/report.ts` | text shift reports |
| `src/gif/scene.ts` | one shift of a scenario drawn by the board, as a GIF scene |
| `src/cli/` | `shift`, `sweep`, `economy`, `scenario`, `gif` |
| `src/web/` | the board |
| `docs/gif/` | the scenario GIFs, written by `bun run gif` |
| `test/` | invariants and the balance guards |
