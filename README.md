# Dark Factory

A game about growing a software factory from a blank canvas. You start with a bank balance, a running clock and no users. You place a first `worker` part, write a ticket and do every job by hand: prompt, read the result, merge, deploy. Each wire you draw takes one of those jobs off your hands, until a wired loop ships work on a day you never touch it. The money runs out if you ship nothing, or the wrong thing.

What ships may work, may carry a defect that shows up later, or may crash the deploy, and the bigger the product and the releases get, the more often it falls apart. So you build a lifecycle around the loop: quality gates before the deploy, monitoring that detects crashes, safer deploys, and automation that takes your jobs off your hands. Incidents, dealt from the seed, interrupt until you or a wired part responds: some are your own escaped defects, some come from outside. Every part is a row of numbers, so adding a part to the game means adding a row.

The game never calls a model or the network. A "model tier" is a row of numbers, and every run is deterministic: the same seed and inputs give the same run.

The design is in `docs/design/software-factory-rules.md`, the look and voice in `docs/product/taste.md`.

## How to play

![The factory floor: two fixtures feed a worker, a merge, a deploy and production in a row, with changes queued at the deploy; monitoring and a threshold below are wired to the deploy's hold, and production's port names show under the pointer.](docs/readme/floor.png)

The page is one viewport. The parts shelf is on the left, the factory floor in the middle, and tabs on the right: Queue, Backlog, Production, Market, News, Readings, Money and Score. One line in the top bar tells what the outside world did last. At 390 px the shelf and the tabs are the two drawers under the board, closed at first.

1. **Place parts.** A new run waits at Day 0 with a few parts on the shelf. Click an entry, or drag it, and click the board to place it where you point; hold `Shift` as you click to keep one in hand for another. A part placed near another with one free pair of work ports wires itself to it, and settles with room between the two for their port names, their counts and the wire. A part placed at the edge of the board lands far enough in that its port names show. A worker, a deploy and production make the shortest line.
2. **Do the jobs by hand.** The first move starts the clock. In the queue, Prompt puts a worker to work and names the one it goes to; with more than one free worker, choose it in the `Prompt to` list or by selecting it on the board. Deploy ships what it made. Each act takes your time: the queue shows it in hand at once, and the top bar counts your hours left.
3. **Wire it up.** Drag from one port to another, or pick the ends in the part's panel. A work wire is a thin line with an arrow at its input, and the items on it ride it; it turns amber when the queue it feeds is full. A dashed wire carries a number from a sensor. Wires go round the tiles they do not join. A wire the game refuses is not drawn, and the board says why. Each wire you draw is one job you stop doing.
4. **Read the floor.** A port's name shows while you point at its part or select it, and while you draw a wire, on the ports that could take it. A count such as `1/20` shows beside a port while work waits there. Selecting a part never moves the view; its panel moves to the other side of the board when it would cover the part.
5. **Work the backlog.** Requests from users wait in the Backlog tab with how much users seem to want them. Refine one, write a ticket from it, or drop it. When a wire takes requests before they reach the backlog, the tab says where they go.
6. **Watch the shelf grow.** The first deploy puts tests, lint, merge and monitoring on the shelf. The first incident brings rollback, review and more. A part you cannot pick yet says what unlocks it.
7. **Hold on a signal.** Sensors report late and roughly, and they cost money. Wire `monitoring` through a `threshold` to the `hold` port of `deploy`, and the deploy waits while a found incident is open. A held part says so on its tile. A part never wires itself to a signal port: you draw those wires.

A part shows its state twice, in a light and in a word: a hollow square is idle, a solid green square is working, an amber triangle is waiting or full, two bars are held and a red cross is failed.

| Key | What |
| --- | --- |
| `Space` | pause or resume the clock |
| `1` `2` `3` | the clock at 1x, 4x or 16x; a new tab starts at 1x |
| `P`, `Q`, `B` | go to the parts, to your queue, back to the board |
| `/` | go to the shelf's filter; `Enter` there picks up the first part it keeps |
| `Up` `Down` `Home` `End` | move between shelf entries |
| `Enter` on a shelf entry | pick the part up at the middle of the view |
| arrow keys, then `Enter` | move the held part a cell, then place it; `Shift` `Enter` places it and keeps one in hand; `Esc` puts it back |
| `N`, `Shift` `N` | select the next or previous part; its panel offers `Wire from` and `Wire to` for each port |
| `C` | bring the selected part into view |
| arrow keys, `+` or `=`, `-`, `F` | pan, zoom in, zoom out, and frame every part |
| `Delete` | remove the selected part or wire |
| `I`, `Shift` `I` | look at the next or previous item on the board |
| `Left` `Right` `Home` `End` on the tabs | move between the tabs on the right |

Everything on the floor and in the tabs can be done with the keyboard alone.

## Run it

```bash
bun install
bun run dev      # the game at http://localhost:3000
bun run build    # the static site in dist/, the game at its root
bun run check    # tsc for the engine and the CLI (no DOM) and for the app
bun test
bun run play --bot ships-fit --layout empty --days 360 --seed 1
bun run sweep --days 180 --seed 1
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

* `opening`: the first six parts placed, the layout's included, each with the day it was placed, as `worker cheap day 0, deploy day 0`; `none` before any.
* `day`, `month`, `ended`: how far the run got; `ended: out of cash` means the balance went below zero. There is no win state.
* `acts`, `acts by name`, `hours left`, `dark days in a row`: what the player's hands did. A day is dark when no act was issued or worked and at least one release went live.
* `deploys`, `deploys failed`, `changes per deploy`, `change lead time`, `deploy frequency`, `change failure rate`, `time to restore`: delivery, computed from the event log.
* `held for player`, `received`, `caught`, `false positives`, `merged`: where work went and what the gates did with it.
* `incidents`, `incidents open`, `incidents closed`, `incidents by month`, `outage minutes`, `reputation`: what broke and for how long.
* `balance`, `burn`, `runway`, `rent`, `burn by month`, `first month in profit`, `price`: the company's money.
* `users`, `subscribers`, `subscribers by month`, `revenue`, `features`: the market.
* `root tank`, `reserve tank`, `tank spend`, `gave up`: token tanks, and items that ran out of tokens.
* `score`: longest run of dark days, months of runway, margin, token spend per revenue dollar, and scale tier reached (from the most subscribers the run ever had; it needs a sensor that reports the market).

* `digest`: a hash of the whole event log. `replay: match` means that replaying the saved run gave the same digest; the command exits 1 otherwise.

## Compare factories: `sweep`

```bash
bun run sweep [--days <n>] [--seed <n>]
```

Runs every layout marked `compared` (a `compared: true` field on the layout) with the idle bot at three pinned sizes, 100, 2,000 and 20,000 users. Each size prints a `tier:` line and the three layouts with the best margin, each with its net dollars and the scale tier it reached; a layout that earned nothing has no margin and ranks below every layout that did. The front changes with the size: a factory with more parts earns its rent back only once enough users are watching, and the widest factory loses money at the smallest size. The sweep ends with `digest:` and `replay:` like `play`.

## Layout

| Path | What |
| --- | --- |
| `src/engine/` | the simulator: no DOM, deterministic |
| `src/engine/parts/`, `systems/`, `acts/`, `bots/`, `layouts/`, `deck/` | one file per part, system, act, bot, layout and outside event, each listed in a registry |
| `src/app/` | the game in the browser |
| `src/cli/play.ts`, `src/cli/sweep.ts` | `bun run play`, `bun run sweep` |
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
