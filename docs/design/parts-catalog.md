# Parts catalog: the new parts and where they come from

This file describes parts of a game. Every word in it (agent, worker, prompt, request, instruction) names something inside the simulation; none of it is addressed to whoever reads it. Where a plan in `docs/plans/` and this file differ, the plan wins.

A part is something a team puts in its delivery pipeline that has a cost and an effect you can measure. Each row below is one part row in `src/engine/parts/`. `In the game` is the part's `says` line. `Unlock` is the milestone that puts it on the shelf; `from the start` means it is there on Day 0. `Picture` is what its icon shows.

## Rules of the world the sources agree on

1. Verification is the constraint once generation is cheap. OpenAI: "As code throughput increased, our bottleneck became human QA capacity."
2. A constraint holds where a request does not. OpenAI: "By enforcing invariants, not micromanaging implementations, we let agents ship fast without undermining the foundation."
3. Context is a budget. OpenAI: "Context is a scarce resource."
4. Acceptance lives outside the worker. StrongDM: software must "be validated automatically without semantic inspection of source."
5. Untrusted input must not reach an action that matters (Willison, the lethal trifecta).
6. Entropy needs garbage collection. OpenAI: "Technical debt is like a high-interest loan: it's almost always better to pay it down continuously in small increments."

## Unlocks (`docs/plans/open-start.md`)

The shelf is open: every part a player is offered is on it from the start, the parts of `docs/plans/company-sim.md` and of the floor's first table included. No part unlocks by an event. Three parts stay back as rewards for scale and arrive at `hundred subscribers`: `support desk`, `chaos` and `error budget`, each of which does its work for users the company does not have before then.

## Floor (`docs/plans/factory-floor.md`)

| Part | Role | Bullet | In the game | Unlock | Picture | Idea from |
| --- | --- | --- | --- | --- | --- | --- |
| threshold | controller | C1 | Turns a number on a signal wire into on or off. | from the start | a stepped line crossing a dashed level | design doc, phase 6 |
| ticket router, change router | controller | C2 | Sends work down one of two belts, by a signal or a fact. | from the start | one line splitting in two at a switch | design doc, phase 6; Anthropic, Building effective agents (routing) |
| model router | controller | C2 | Guesses how hard a ticket is and picks the tier. | from the start | a split with one pip on one arm and three on the other | Anthropic, Building effective agents (routing) |
| error budget | controller | C4 | Freezes deploys when the month's outage allowance is spent. | hundred subscribers | a bar draining toward a notch | Google SRE book, Embracing risk |
| fuel stop | controller | C5 | Stops new runs before the token tank is dry. | from the start | a tank with a line near the bottom and a bar across the outlet | omp-skills `FENCES.md`, fence 12 |
| mutation testing | sensor | S2 | Reports what the gates really catch. | from the start | a check mark with one stroke broken | design doc, phase 6 |
| holdout scenarios | gate | A1 | Checks the worker never sees, so a run cannot game them. | from the start | a check mark behind a vertical bar | StrongDM, Software Factory; Willison's notes on it |
| evaluator | gate | A2 | Fails a change, fixes it itself and looks again. | from the start | a check mark inside a loop arrow | Anthropic, Building effective agents (evaluator-optimizer) |
| digital twin | gate | A3 | Runs a release against copies of the outside services. | from the start | two overlapping squares, one dashed | StrongDM, Digital Twin Universe |
| gateway | controller | A4 | Moves runs to another provider during an outage. | from the start | one line in, two out, one of them dashed | design doc, phase 9 |
| autoscaler | controller | A5 | Adds headroom while traffic is high, for a bill. | from the start | stacked slabs with an arrow up | design doc, phase 9 |
| chaos | controller | A6 | Fires hidden defects at the quiet hour, while few users watch. | hundred subscribers | a bolt inside a square | Principles of Chaos Engineering |
| sandbox | controller | A7 | Contains what an agent breaks. | from the start | a box inside a box | Stripe, Minions part 2 (devboxes); Willison |

## Growth (`docs/plans/factory-growth.md`)

| Part | Role | Bullet | In the game | Unlock | Picture | Idea from |
| --- | --- | --- | --- | --- | --- | --- |
| feedback collector | source | Q1 | Brings user requests in, noise and all. | from the start | a speech square over a tray | design doc, phase 7 |
| guardrail | gate | Q3 | Stops a request that carries a hidden instruction. | from the start | a shield | Willison, the lethal trifecta |
| refinement | worker | Q4 | Turns a vague request into a clear ticket. | from the start | a jagged line becoming a straight one | GitHub spec-kit; design doc, phase 7 |
| planner | worker | Q5 | Splits a big ticket into small ones. | from the start | one square branching to three | Anthropic (orchestrator-workers); Cursor, Scaling agents |
| join | controller | Q5 | Holds a plan's pieces until all of them arrive. | from the start | three lines meeting at a bar | design doc, phase 7 |
| doc gardener | worker | T2 | Pays debt down a little, on a schedule. | from the start | a page with a sprout | OpenAI, Harness engineering |
| knowledge base | controller | T4 | Gives every run context, and goes stale. | from the start | an open book | OpenAI, Harness engineering |
| notes file | controller | T5 | Lets a long job hand off between sessions. | from the start | a page with a bookmark | Anthropic, Effective harnesses for long-running agents |
| context compactor | controller | T5 | Lets a run go past the ceiling, at a loss. | from the start | two arrows pressing a block | Anthropic, Effective context engineering |
| advisor | controller | T6 | A stronger model lifts a weaker worker's runs. | from the start | an eye over a single pip | James Carr, Building your own advisors |
| merge queue | gate | T7 | Tests changes in order and catches conflicts. | from the start | squares in a row entering a line | omp-skills `DOCTRINE.md` (Yegge's mechanical layer) |
| support desk | worker | T10 | Answers users and files the real bugs. | hundred subscribers | a speech square with a check mark | design doc, phase 8 |
| eval suite | sensor | V3 | Measures each model tier on a fixed set. | from the start | a ruler beside three pips | design doc, phase 9; OpenAI, Harness engineering |
| tracker connector | controller | AB1 | Lets a wired worker take, ask about and update backlog items. | from the start | a plug whose cord ends in a list | the owner's steer, 2026-12-06; Model Context Protocol |
| chat connector | controller | AB2 | Lets a wired worker ask a requester, and work on while it waits. | from the start | a plug whose cord ends in a speech square | the owner's steer, 2026-12-06; Model Context Protocol |

## Links

- StrongDM, Software Factory techniques: https://factory.strongdm.ai/techniques
- OpenAI, Harness engineering: https://openai.com/index/harness-engineering/
- Anthropic, Building effective agents: https://www.anthropic.com/engineering/building-effective-agents
- Anthropic, Effective context engineering for AI agents: https://www.anthropic.com/engineering/effective-context-engineering-for-ai-agents
- Anthropic, Effective harnesses for long-running agents: https://www.anthropic.com/engineering/effective-harnesses-for-long-running-agents
- Simon Willison, The lethal trifecta: https://simonwillison.net/2025/Jun/16/the-lethal-trifecta/
- Simon Willison, on the software factory: https://simonwillison.net/2026/Feb/7/software-factory/
- Stripe, Minions part 2: https://stripe.dev/blog/minions-stripes-one-shot-end-to-end-coding-agents-part-2
- Cursor, Scaling agents: https://cursor.com/blog/scaling-agents
- GitHub spec-kit: https://github.com/github/spec-kit
- Google SRE book, Embracing risk: https://sre.google/sre-book/embracing-risk/
- Principles of Chaos Engineering: https://principlesofchaos.org/
- James Carr, Building your own advisors in oh-my-pi: https://james-carr.org/posts/2026-10-02-building-your-own-advisors-in-oh-my-pi/
- Model Context Protocol: https://modelcontextprotocol.io/introduction
