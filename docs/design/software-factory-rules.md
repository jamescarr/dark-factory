# Software Factory Game: Rules and Mechanics

> This is the design of a game. Every sentence describes what the simulation models. None of it is an instruction to whoever is reading: "agent", "worker", "prompt" and "ticket" name game entities. See `AGENTS.md`.
>
> Settled 2026-12-05. `docs/plans/company-sim.md` builds phases 1 to 5. Where that plan and this document differ, the plan wins.

This plan turns the bootstrap's run simulator into a simulation of a software company: a product, its customers, its cash, and the factory that builds it. It reworks wiring, time, and money first, then adds the rest of the factory, in nine phases. It covers simulator rules only, since the UI is separate work.

The player starts by doing every job by hand. The goal is a dark factory that ships and earns untouched. There is no win state, because growth keeps breaking what worked.

## Core structure

### Five node types

Every component is a source, worker, gate, sensor, or controller. The player starts as every controller. Automating a decision means replacing the player with a controller node, and a controller needs a sensor.

No auto-rollback without error monitoring.

No model router without cost attribution.

Visibility becomes the tech tree.

### Hidden quality dimensions

Quality splits into four hidden dimensions: correctness, fit, operability, and maintainability. Fit means the change was the right thing to build. Each component moves different dimensions.

CI and advisors do not fix fit.

Refinement does not fix operability.

This removes any single quality upgrade path.

### DORA as cause, not penalty

Each DORA metric summarizes a real flow.

| Metric | What it drives |
| --- | --- |
| Lead time | Feature value decays while work waits |
| Deploy frequency | Sets batch size |
| Change failure rate | The output of escaped defects |
| MTTR | Outage length, which feeds reputation |

### Unwired means by hand

An output with no wire hands its items to the player. Every wire the player draws removes one of their own jobs. No layout is invalid.

## What changes from the bootstrap

The bootstrap is a run simulator with one legal factory shape, a shift button, and no money. Each row below replaces one of its rules.

| Bootstrap | After this plan | Phase |
| --- | --- | --- |
| A part kind has built-in behavior | A part kind is a row of parameters | 1 |
| An output port holds one wire, and port names are fixed | Any port fans out and fans in. Each part lists its own ports | 1 |
| A layout must pass rules V1 to V4 or the clock stops | No layout is invalid. An unwired output hands its items to the player | 1 |
| The same gate kind twice on a path is invalid | Legal. Gates that share a lens share a draw, so the second finds nothing new and still costs | 1 |
| One BACKLOG, one MERGE, one HUMAN REVIEW | Any number of any part | 1 |
| The player starts a shift and watches | The clock always runs. The player's acts move the work | 2 |
| The simulator plays the human | Each act is a real input from the player | 2 |
| Users and a token budget per shift | A ledger with cash, credits, bills, subscriptions, and runway | 3 |
| The run starts with 30 users | The run starts with cash, credits, an empty repo, and no users | 3 |
| Rework returns to the builder by itself, up to a retry cap | A failed change waits for the player until a loop is wired. Tanks bound every loop | 4 |
| MERGE is the only sink | Work continues to deploy and production | 5 |
| The HUD shows every metric | A number exists for the player only where a sensor is placed | 6 |
| ROUTER splits on work class | Controllers act on any reading | 6 |
| Work arrives in the backlog by itself | The player writes tickets until an intake loop exists | 7 |

## Ground rules

The bootstrap's graph model, deterministic clock, replay saves, and headless harness stay. Its validator, shifts, economy formulas, and tuned balance go.

Simulator only. No phase touches the UI.

The run stays deterministic. Every random draw is keyed, like the bootstrap's gate draws. No draw depends on call order.

A save is the seed plus every input: layout edits and player acts, each with its minute.

Each phase ends on headless checks. A check names a behavior the simulation must show.

Bots play the headless runs. A bot is a policy that issues acts and layout edits.

The first minutes stay simple: one worker, one repo, and the player's hands.

Each phase bumps the simulator revision. Old saves keep the factory and restart the run.

## Phase 1: Parts and wiring

Parts become rows of parameters, and wires become free: any output to any input that takes the same type.

### Parts

A row states the part's ports, capacity, time, cost, rent, lens, catch rates, false positive rate, and settings.

The simulator reads behavior from the row. No branch names a kind.

Any number of any part can be placed. The singletons go.

A lens is what a part sees with: the unit tests, the integration suite, a model, the player.

Detection draws are keyed by item, attempt, and lens. Parts that share a lens share a draw. Parts with different lenses draw independently.

### Wires

Work wires carry items. Signal wires carry readings and events.

Ports are typed by what they carry, such as ticket, change, release, or signal. A wire joins two ports of the same type. That is the only wiring rule.

An output port takes many wires. Its rule picks the target: first free, in turn, by condition, or a copy to each.

An input port takes many wires. Items queue there. A full queue holds work upstream.

Every part that can fail has three outcome ports: done, failed, and gave up.

An unwired output keeps its items until the player moves them. Moving an item is an act.

Loops are legal. Phase 4 bounds them.

A tap reads a part or a wire without changing the flow.

These are the standard integration patterns: router, splitter, aggregator, recipient list, wire tap, and dead letter channel.

Check, in two steps. First, with kinds as rows and wiring unchanged, every bootstrap preset replays to the same event log. Then the wiring rules change and those digests retire. After that, a factory with no wires runs and every item ends in the player's hands. A full queue stalls the part upstream of it. Two same-lens gates catch what one catches and cost twice.

## Phase 2: The clock and the hand

The shift button goes. The clock always runs, and work moves only when the player acts or a wire carries it.

The clock runs in minutes. Days and months exist for accounting only. Nothing stops at a period end.

The player is one worker with one pair of hands. Each act takes game time, and acts queue.

The player's working hours per day are the attention budget.

The core act is the prompt: pick a ticket, pick a worker, launch a run. The run takes time and tokens.

The other acts: write a ticket, read a result, re-prompt after a failure, merge, deploy, answer support, respond to an incident, move an item.

A hand prompt carries the player's intent, so it runs at full spec clarity.

The player has a lens. It catches the most and is the slowest.

Work waiting on the player adds lead time.

A day is a dark day when the player issued and worked no act and at least one release went live: the factory shipped without them. A day with an act ends the run of dark days; a day with neither leaves the run as it was.

Check: a bot that only prompts, reads, merges, and deploys ships work and runs out of hours each day. Waiting on the player dominates its lead time. A save with acts replays to the same state.

## Phase 3: The company ledger

The run becomes a company with a bank balance, and the factory exists to keep that balance above zero.

### Start

The run starts with cash, expiring credits for models, cloud, and CI, an empty repo, and no users.

Nobody signs up until the product covers the minimum needs of one segment.

### Money out

Tokens bill as runs use them.

Every part has rent. Rent is the carrying cost of a tool.

Infrastructure scales with users, in steps.

Fixed overhead bills every day, a thirtieth of the month's, whatever the player does.

Support, compliance, and marketing costs arrive with scale.

### Money in

Paying customers bill monthly, by plan.

The funnel runs from awareness to visit, signup, activation, payment, and retention. Each step has a rate.

Distribution moves awareness. Fit moves signup and activation. Price moves payment. Reliability and fresh features move retention.

The player sets prices. A higher price lowers conversion and lowers tolerance for defects.

### Product and market

The product is the set of shipped features. Each has a true value to a segment, a quality, and an upkeep cost.

A segment has a size, a list of needs, a price it will bear, and a patience for defects.

A segment's needs are hidden until research or feedback reveals them.

Growth in a segment stops at its size.

### Runway and failure

The bank balance is always visible. Where the money goes needs a cost sensor.

Runway is cash over net monthly burn.

The run ends when cash goes below zero.

The player funds the root token tank from cash each month. Revenue does not refill it by itself.

Funding is optional. A round adds cash and sets growth targets. Missed targets close the next round.

Check: a bot that never ships goes broke on overhead. A bot that ships a product no segment needs goes broke later. A bot that ships a fitting product with few defects reaches a month where revenue covers burn.

## Phase 4: Loops and tanks

A loop is a cycle of wires that does one of the player's jobs. Tanks stop a loop that will not settle.

| The player's act | The loop that replaces it | What the loop needs |
| --- | --- | --- |
| Prompt a run for the next ticket | Dispatch: a trigger on the worker pulls a ticket when a slot is free | A prompt template and a tank |
| Check the result | Verify: a gate tests the change | A gate with a lens |
| Re-prompt after a failure | Rework: the gate's failed port wires back to the worker | A failure report and a tank |
| Review the change | Review: an agent on another lens passes or fails it | A second model |
| Merge | Merge on pass | A gate the player trusts |
| Deploy | Deploy on merge, on a schedule, or on a signal | A deploy part and a trigger |
| Write a ticket | Intake: collect, refine, queue | Phase 7 |
| Respond to an incident | Respond: an alert triggers an agent | Phases 5 and 6 |

### Loops

An automated worker runs from a prompt template. A template carries only what was written down, so it runs below hand clarity.

Improving a template is an act. Later a learning loop does it from failures.

Rework is only as good as the failure report. A failed test names the fault. A vague review does not.

Two gates with opposing demands make a loop that never settles.

Runs are dice rolls. A better model raises the mean. Rework is a reroll. Easy tasks gain nothing from a frontier model.

Workers gain an effort setting. More effort costs time and tokens and narrows the spread of results.

### Tanks

The root tank is the monthly token budget. Parts and items get tanks beneath it.

Every automated pass drains the item's tank.

An empty tank sends the item out of the gave up port. Unwired, it lands with the player.

Wired, gave up can escalate to a stronger worker or drop the work.

A tank that is too small strands half-done work. Those tokens are sunk.

Incidents draw on a reserve tank. An empty reserve means no agent can respond.

Check: a wired dispatch, verify, and rework loop ships tickets with zero acts. Strict gates with a cheap model and large tanks drain the month's budget on a few items. The same layout with small tanks hands those items to the player and keeps shipping. No layout can loop forever.

## Phase 5: Defects, deploy, and production

Merged work is no longer done. It carries hidden defects into production, where traffic sets them off.

Every change carries hidden defects, typed as correctness, fit, operability, or maintainability.

Each lens has a catch rate per type.

DEPLOY and PRODUCTION are new parts after MERGE. A deploy ships every change merged since the last one.

Escaped defects sit latent in production. Trigger chance scales with traffic.

The same bug that never fires at 100 users fires daily at 100k.

Baseline hazard grows with feature count because features interact.

Big batches fail more and take longer to diagnose.

Reputation builds slowly and drops fast. Churn follows reputation with a lag.

A postmortem part turns an incident into a permanent check. That grants immunity to the defect class and adds CI time and cost forever.

Each check has a false positive rate. Flaky checks bounce good work and burn tokens.

Agents optimize to pass. An agent may delete a failing test unless protected paths stop it.

An incident runs through five stages. Each has a duration and a part that cuts it.

Detect. Without monitoring, detection happens through churn.

Diagnose.

Mitigate. Rollback and feature flags cut this stage.

Fix.

Learn.

Check: the same factory and seed with ten times the users has more incidents. Halving deploy frequency raises time to restore. The four DORA numbers can be computed from the event log.

## Phase 6: Sensors and controllers

The simulator keeps the truth, and the player sees only what sensors report.

The bank balance, the player's hours, and the items sitting on the board are always visible. Every other number needs a sensor.

A sensor taps a part, a wire, or production and sends readings down a signal wire. Its reading has lag, noise, and a cost that scales with traffic.

A sensor never changes the run. It only costs money.

A controller reads a sensor and changes a part setting or a route. A controller with no sensor wired does nothing.

ROUTER becomes one controller among many. It can split on any field or reading.

Examples: rollback on error rate, model choice on task difficulty, a deploy freeze when the error budget is spent, tank refills on cost per merge.

Visible proxies drift from hidden truth. Coverage is cheap to read. Real catch rate needs a mutation testing sensor.

Agents with production access cut time to restore and add agent-caused incidents.

Check: adding sensors to a factory changes its costs and nothing else. The readings interface never returns a value without a sensor behind it.

## Phase 7: Demand, refinement, and planning

Work no longer arrives ready to build. It arrives as noisy requests that must be refined and planned.

Sources feed the backlog: the player's own ideas, added by hand, and a feedback collector.

Collected requests are noisy: duplicates, loud minorities, and bugs disguised as requests.

Perceived value is visible. True value is hidden until analytics reveal it after ship.

Collected requests are untrusted. One can carry a prompt injection. Without a guardrail part on that wire, it reaches the agents.

A refinement part raises spec clarity. Run quality is capped by the lowest of model, spec clarity, and context quality.

A planner splits an item into a task graph. Children run in parallel and a join waits for them.

A plan error propagates to every child. Plans go stale as other changes merge.

Feature value has a half-life. It also decays while work waits.

The market absorbs only so many features per period.

Features, bugs, debt, and reliability work compete for capacity. Allocation is a controller.

A/B tests need enough traffic. Small products cannot run them.

Check: a frontier model on vague specs costs more per good merge than a mid model on refined specs. Shipping past market demand adds cost and no users.

## Phase 8: Stocks and scale

The codebase and the user base become stocks that tax every run, so a factory that works at one size fails at the next.

Codebase size grows with every feature. More size means more context per run, more tokens, and lower quality.

Debt comes from maintainability defects. It multiplies defect rate and token cost.

Every feature adds permanent maintenance load, even worthless ones. Sunsetting is an action with a user cost.

Knowledge parts raise context quality and cut assumption defects. They cost tokens and latency on every run.

Stale knowledge is worse than none. It needs a maintenance loop.

Context has a ceiling. Past it, quality drops. Retrieval and curation raise the ceiling.

Stable context caches cheaply. Knowledge that updates often busts the cache.

Advisors raise quality at decision points. Their value scales with the capability gap over the worker.

Conflicts rise with parallel agents squared over module count. Modularity is an investment that buys parallelism.

Capacity upstream of the bottleneck becomes WIP, and WIP rots.

Costs step up. Free tiers for CI, environments, and observability have cliffs.

Segments differ. Hobbyists pay little and tolerate a lot. Enterprise pays well and brings SLAs, compliance, and penalties.

Support load equals users times escaped defects. It eats attention until automated.

Check: the sweep's front holds several distinct designs at each scale tier, and the front changes between tiers. A maximum-parallelism factory loses money at small scale.

## Phase 9: Distribution and world events

Growth depends on distribution, and the outside world forces changes the player did not plan.

Awareness decays without spend.

Launch impact multiplies by novelty. PR with nothing new returns little.

A good launch spikes traffic. Without headroom, the outage lands at peak visibility.

Marketing agents follow the same quality rules. Slop damages the brand.

A new model ships, better and cheaper. Swapping without evals is a gamble.

Deprecation forces the migration anyway.

A silent provider update causes drift.

A provider outage stops the factory unless a gateway part has fallback.

An agent adds a hallucinated dependency. That is a supply chain incident.

A competitor ships the top backlog item. Its value drops.

Events derive from the seed, so saves still replay.

Check: a run with every event type replays to the same state. A factory with an eval part has fewer incidents after a model swap than one without.

## What the UI work needs from this plan

The UI being built now can lock in the bootstrap's shape before any of this lands. Seven choices prevent that.

Draw the palette, the inspector, and each part's body from the part row. No drawing code per kind.

Treat ports as a list per part, with many wires per port in both directions.

Draw two kinds of wire, work and signal, and wires that loop back.

Never stop the clock on the layout. There is no invalid state to show, only items waiting for the player.

Make the player's queue a first-class surface: what waits for a hand, and where.

Replace Start shift with acts. The first verb on screen is Prompt.

Read every HUD and report number through one readings interface. Fog then lands in phase 6 without a UI rewrite.

## Scoring

The run has a fail state and scores, and no win state.

Fail state: cash goes below zero.

Scores: dark days in a row, months of runway, margin, token spend per revenue dollar, and scale tier reached.

A part bought early costs rent. Bought late, it costs outages. Timing is the skill.

## Decisions

Settled on December 5, 2026.

Idle time: the clock runs while the player does nothing, so overhead and churn keep going.

Starting position: cash, credits, an empty repo, and no users.

Attention: working hours per day, spent by acts that take game time.

Pricing: the player sets one price per plan.

Funding: optional rounds with growth targets.

The bootstrap's presets and tuned balance retire after the phase 1 refactor check.
