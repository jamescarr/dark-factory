# Taste

## Audience and job

- People who build software with coding agents, and the leads who staff them.
- The job: feel, by playing, why verifying work becomes the constraint once generating it is cheap.
- They know what CI, review, a deploy and an incident are. Never explain those.

## Voice

- Plain declaratives, present tense. Do: "Hollow square: waiting." Don't: "Items shown as hollow squares are currently in a waiting state."
- Say what happened and what is kept. Do: "This run is too long to save in this browser. Your layout is still saved." Don't: "Oops, something went wrong."
- One verb on a button, sentence case. Do: "Prompt", "Merge", "Respond". Don't: "Launch Agent Run".
- Name the thing the player sees. Do: "Waiting for you". Don't: "Unwired output buffer".
- Numbers carry units and nothing else. Do: "Runway 4.2 months". Don't: "You have about 4 months left, hang in there".
- Describe a simulated instruction in the third person. Do: "A request carried a hidden instruction." Don't: quote one.
- No exclamation marks, no emoji, no cheering.

## Look

- The sprawl theme of james-carr.org: neon on near-black. Background `#0a0a0f`, panels `#0e0e18`, text `#cfd6e6`.
- One meaning per color, always paired with a shape or a word: cyan `#00f0ff` structure and focus, green `#00ff9c` working, amber `#ffb000` waiting, red `#ff3355` failed or incident, magenta `#ff00e6` and yellow `#ffe600` for item classes only.
- JetBrains Mono for everything, Share Tech Mono for headings and the clock, 14 px base, tabular numbers.
- Square corners, 1 px borders, no shadows, no gradients as decoration.
- Instrument-panel density: the board takes most of the screen, panels are narrow.
- An empty board is a finished screen: one line of hint, nothing else.
- Motion only shows flow (an item moving, a light changing) and stops under reduced motion.

## Never

- Never stop the clock because of a layout. There is no invalid layout and no problems list.
- Never show a number that did not come through the engine's readings interface.
- Never show a number the player has no sensor for. The clock, the balance, the player's own hours, the dark-day count and what waits for the player are always shown; every other number appears while a placed monitor reports it.
- Never show an item's hidden quality.
- Never block play to teach: no tour, no modal tutorial, no win screen.
- Never put text in the game that reads as an instruction to a model.

## Review by demo

- A UI PR attaches screenshots of every state its bullet names, at 1440 px and 390 px wide, taken from the running app.
- It lists every new string of copy.
- It names the keyboard path for every new pointer action.

## Decisions log

- 2026-12-05 — Derived from the bootstrap UI (`src/web/style.css`) and its copy; nothing here is new direction.
- 2026-12-05 — A run opens on an empty board with zero parts.
