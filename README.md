# Dark Factory

A game about growing a software factory from a blank canvas. You start with a bank balance, a running clock and no users. You place a first `worker` part, write a ticket and do every job by hand: prompt, read the result, merge, deploy. Each wire you draw takes one of those jobs off your hands, until a wired loop ships work on a day you never touch it. The money runs out if you ship nothing, or the wrong thing.

What ships may work, may carry a defect that shows up later, or may crash the deploy, and the bigger the product and the releases get, the more often it falls apart. So you build a lifecycle around the loop: quality gates before the deploy, monitoring that detects crashes, safer deploys, and automation that takes your jobs off your hands. Incidents, dealt from the seed, interrupt until you or a wired part responds: some are your own escaped defects, some come from outside. Every part is a row of numbers, so adding a part to the game means adding a row.

The game never calls a model or the network. A "model tier" is a row of numbers, and every run is deterministic: the same seed and inputs give the same run.

The design is in `docs/design/software-factory-rules.md`, the look and voice in `docs/product/taste.md`.

## Run it

```bash
bun install
bun run dev      # the game at http://localhost:3000
bun run build    # the static site in dist/, the game at its root
bun run check    # tsc for the engine and the CLI (no DOM) and for the app
bun test
bun run play --bot ships-fit --layout empty --days 360 --seed 1
```

Merges to `main` deploy `dist/` to GitHub Pages at https://james-carr.org/dark-factory/.

In the browser, `?seed=<n>` picks the seed (default 1) and `?layout=<name>` opens a named headless layout. The run, which is the seed plus every input you gave, is saved in the browser and replays on load.

## Play it with no UI

```bash
bun run play [--layout <name>] [--bot <name>] --days <n> --seed <n>
bun run play [--layout <name>] [--bot <name>] --days <n> --seeds <a>-<b>
```

| Option | What |
| --- | --- |
| `--layout` | a named factory in `src/engine/layouts/`; default `empty` |
| `--bot` | a policy in `src/engine/bots/` that issues the same inputs a player can; default `idle` |
| `--days` | game days to run |
| `--seed` / `--seeds a-b` | one seed, or a range with one line per seed |
| `--users <n>` | pin traffic |
| `--no-deck` | no outside incidents |
| `--seen` | print only what the layout's sensors report, as a player would see it |

## Reading a `play` summary

The summary is `key: value` lines. It ends with `score:`, `digest:` and `replay:`.

* `day`, `month`, `ended`: how far the run got; `ended: out of cash` means the balance went below zero. There is no win state.
* `acts`, `acts by name`, `hours left`, `dark days in a row`: what the player's hands did. A day is dark when no act was issued or worked and at least one release went live.
* `deploys`, `deploys failed`, `changes per deploy`, `change lead time`, `deploy frequency`, `change failure rate`, `time to restore`: delivery, computed from the event log.
* `held for player`, `received`, `caught`, `false positives`, `merged`: where work went and what the gates did with it.
* `incidents`, `incidents open`, `incidents closed`, `incidents by month`, `outage minutes`, `reputation`: what broke and for how long.
* `balance`, `burn`, `runway`, `rent`, `burn by month`, `first month in profit`, `price`: the company's money.
* `users`, `subscribers`, `subscribers by month`, `revenue`, `features`: the market.
* `root tank`, `reserve tank`, `tank spend`, `gave up`: token tanks, and items that ran out of tokens.
* `score`: longest run of dark days, months of runway, margin, and token spend per revenue dollar.
* `digest`: a hash of the whole event log. `replay: match` means that replaying the saved run gave the same digest; the command exits 1 otherwise.

## Layout

| Path | What |
| --- | --- |
| `src/engine/` | the simulator: no DOM, deterministic |
| `src/engine/parts/`, `systems/`, `acts/`, `bots/`, `layouts/`, `deck/` | one file per part, system, act, bot, layout and outside event, each listed in a registry |
| `src/app/` | the game in the browser |
| `src/cli/play.ts` | `bun run play` |
| `test/engine/`, `test/app/` | engine and app tests |
| `docs/` | the design, the taste file and the plans |

<!-- playtest:start -->
## Latest playtest

A separate agent plays the game through its UI after every fifth merged plan bullet and saves screenshots to the `playtest-screenshots` branch. These are the newest ones. [Full set with captions, 390 px views and the report](https://github.com/jamescarr/dark-factory/blob/playtest-screenshots/latest/README.md).

<img src="https://github.com/jamescarr/dark-factory/blob/playtest-screenshots/latest/s1.png?raw=true" width="480" alt="playtest screenshot 1">
<img src="https://github.com/jamescarr/dark-factory/blob/playtest-screenshots/latest/s2.png?raw=true" width="480" alt="playtest screenshot 2">
<img src="https://github.com/jamescarr/dark-factory/blob/playtest-screenshots/latest/s3.png?raw=true" width="480" alt="playtest screenshot 3">
<img src="https://github.com/jamescarr/dark-factory/blob/playtest-screenshots/latest/s4.png?raw=true" width="480" alt="playtest screenshot 4">
<img src="https://github.com/jamescarr/dark-factory/blob/playtest-screenshots/latest/s5.png?raw=true" width="480" alt="playtest screenshot 5">
<!-- playtest:end -->
