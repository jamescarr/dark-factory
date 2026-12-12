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
- A refused act says why, in one clause. Do: "Deploy: no deploy part reaches production." Don't: "Not possible now."
- A locked part says what unlocks it, in one line. Do: "After 100 subscribers."

## Look

- The sprawl theme of james-carr.org: neon on near-black. Background `#0a0a0f`, panels `#0e0e18`, text `#cfd6e6`.
- One meaning per color, always paired with a shape or a word: cyan `#00f0ff` structure and focus, green `#00ff9c` working, amber `#ffb000` waiting, red `#ff3355` failed or incident, magenta `#ff00e6` and yellow `#ffe600` for item classes only.
- JetBrains Mono for everything, Share Tech Mono for headings and the clock, 14 px base, tabular numbers.
- Square corners, 1 px borders, no shadows, no gradients as decoration.
- The page is one viewport and never scrolls. The board takes most of it; panels sit in narrow rails beside it and scroll inside themselves.
- Nothing the player aims at moves on its own: a button, a tab, a tile on screen and the board itself keep their place when a reading, a state word or the news changes.
- An empty board is a finished screen: one line that says where the player stands and, on a new run until its first move, the starting cash to choose from. Nothing else, and nothing that names a first move.
- Motion only shows flow (an item moving, a light changing) and stops under reduced motion.
- The board is a factory floor: a faint grid, parts as machine tiles, and work wires as thin lines with an arrow at the input and items riding them.
- Every part has a line icon: 1.5 px strokes on a 24 px grid, square caps, no fill, in the text color. Two icons never differ by color alone.
- A machine tile says its state twice: a light with its own shape, and a word.
- A port's name shows while the pointer is over its part, while the part is selected and while a wire is being drawn. A queue count shows only while work waits there.
- No text on the board is smaller than 11 px at any zoom.

## Never

- Never stop the clock because of a layout. There is no invalid layout and no problems list.
- Never show a number that did not come through the engine's readings interface.
- Never show a number the player has no sensor for. The clock, the balance, the player's own hours, the dark-day count and what waits for the player are always shown; every other number appears while a placed monitor reports it.
- Never show an item's hidden quality.
- Never block play to teach: no tour, no modal tutorial, no win screen.
- Never put text in the game that reads as an instruction to a model.
- Never make the player scroll the page to reach the board or a part.

## Review by demo

- A UI PR attaches screenshots of every state its bullet names, at 1440 px and 390 px wide, taken from the running app.
- It lists every new string of copy.
- It names the keyboard path for every new pointer action.
- A PR that adds or changes an icon attaches the icon gallery (`bun src/app/icons.html`).

## Decisions log

- 2026-12-05 — Derived from the bootstrap UI (its stylesheet and copy); nothing here is new direction.
- 2026-12-05 — A run opens on an empty board with zero parts.
- 2026-12-06 — Factory floor: grid, belts, machine tiles and line icons, chosen by the owner over polish alone. Colors, type and square corners are unchanged.
- 2026-12-06 — Parts unlock as the company grows. A new run waits at Day 0 until the first move.
- 2026-12-06 — A dark day is a day with no act on which a release went live. Idle days no longer count.
- 2026-12-06 — Belts replaced by thin arrowed wires, port names shown on demand, board text at least 11 px. The belts' double lines and chevrons drew the eye more than the parts did, and labels always on collided.
- 2026-12-07 — The shelf is open from the start, as a city builder's tools are: money, rent, the player's hours and the market are the constraints. No part unlocks by an event. Three parts stay back as rewards for scale and arrive after 100 subscribers: support desk, chaos, error budget. This replaces "Parts unlock as the company grows".
- 2026-12-07 — The empty board names no first move. Its line reads "An empty floor. Any part can go first."
- 2026-12-07 — A new run offers one choice, its starting cash, as three amounts on the empty board until the first move. No dialog and no other setting.
- 2026-12-07 — The parts shelf is a list: one line per part with its icon, its name and its rent. What a part does shows on a card at the foot of the parts rail when the part is selected; a click selects it and picks it up. The parts rail is 208 px wide so a name and a rent fit on one line.
- 2026-12-12 — The top bar's height depends on the window's width alone. Its readings are one line at 1440 px, each in a slot as wide as its widest value, and the news line has its own row under them from the start of a run, empty until there is news. The news line used to add that row when the first outside event landed, which pushed the board down and moved every tile; at 1440 px the readings fill their line, so the news cannot share it.
- 2026-12-12 — A part placed on the floor wires itself only the way work flows: from the tile on its left and into the tile on its right, in one row, and never into a worker's rework input. Wires between rows and wires that send work back are the player's to draw. Placing `deploy` under a worker used to ship changes past review and merge.
