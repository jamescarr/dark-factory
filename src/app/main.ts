/**
 * The game page: a run of the engine on a live clock. The clock runs from page load (a new run
 * waits for its first move) and stops for nothing but the pause button and a hidden tab. The run (seed plus inputs) is saved in the browser
 * and replayed on load. Parts are placed, moved, changed and removed, and wired, unwired and given
 * rules, as inputs to that run. `?layout=<name>` opens a headless layout by name, as a run of its
 * own. Items are drawn where they are, and the one a player points at is described from its readings.
 * The player's queue lists what waits for a hand and offers each act as a verb, taking the first
 * way the engine says it could be issued now. The page is one viewport and never scrolls: a top bar
 * holds the clock, the speed controls and what is always shown (balance, hours left, dark days and
 * what waits), the parts are a rail on the left, and the other panels sit in a rail on the right
 * behind tabs: Queue, Backlog, Production, News, Readings, Money and Score. The Backlog tab lists each request that waits, with the icon of its source, its kind, how much users seem to want it and how long it has waited, and the verbs that work on one: write a ticket, refine, drop; the features shipped from requests show what each was truly worth only where analytics has revealed it. The questions workers have posted for the player come first, each with an Answer button and nothing else; the other items of the backlog say whether they are ready, taken by a worker, waiting on an answer, done or closed by an agent, and which agent filed them. A worker's tile names the access of the connectors wired to it and counts the items waiting on answers. A line in the top bar tells the last few outside events, newest first,
 * and the News tab keeps the last thirty, each with a button to the incident it opened while that is open. Readings draws each placed sensor as an
 * instrument: its icon and name, its readings with how old each is, how rough it reads and what it
 * bills, so a number shows only while a sensor reads it, and goes the frame the sensor is removed. The
 * stocks a sensor reports (codebase size, debt, knowledge freshness) are gauges there; a worker's tile shows its
 * context against its ceiling while a sensor reports the codebase, and a tile flashes once when a gate
 * catches a conflict on it, which a queue row also names while the change waits for the player. A
 * signal wire shows the number it carries at its midpoint, and the inspector lists a sensor's signal
 * ports and what each carries. At 900 px and narrower the two rails are drawers over the foot of the board, closed at first.
 * A price is an input to the run, so it is saved and replayed with it. The root token tank has a funding control beside the
 * price, which is an input too; parts and items show their tanks as gauges, and the inspector says
 * what a part's tank holds. Items that gave up are marked on the board and in the queue. The pieces of one plan share a bar; pointing at one, or choosing it with the keyboard, lights the rest of its plan, a join counts the pieces that have come, and a plan that has gone stale (where a sensor that reports delivery is placed) is amber and says stale. A production
 * band shows whether production is up and how many features are live, the last deploys with how each
 * went (live, or failed once its incident is found, which a placed monitor makes quick), each open
 * incident with its five stages and who has the stage, a Respond button (the same act as the
 * queue's), and the last announcements: outside events landing, incidents found and closed. It
 * reads production as a player may know it: an outage nobody has found yet shows as up. A score
 * panel reads the scores the placed sensors let the player see; each block of the strip keeps a few
 * readings in its line and folds the rest.
 * A part is placed where the player points. One entry of the rail is selected at a time, by a click
 * or a tap on it or by the arrow keys, and its card at the foot of the rail says what the part does;
 * the card's Place, a click with a mouse beside the board or Enter on the entry picks the part up, a
 * ghost follows the pointer over the board on the grid, a click places it and Escape puts it back,
 * and a drag from the rail does the same in one gesture. A tap only selects, so the card is read in
 * the open drawer; with the part held, a tap on the board places it, and two fingers pan and zoom the board and place nothing. Picked up with the keyboard, the part starts beside the last part placed, or near the
 * middle of the view, on a spot that keeps its room from every tile; the arrow keys move it a cell and Enter places it; Shift held as it is placed
 * keeps one in hand. While a part is held, Enter with the focus anywhere off the shelf places it, and
 * neither Enter nor Space presses another control, so no act runs by mistake. A part put back returns the focus to its entry, and Escape with none held closes
 * the card. A ghost beside a tile in its row shows the wires it draws the way work flows, from the tile on its left into it and
 * from it into the tile on its right, settled with room from those tiles and from every other tile, and placing it draws those
 * wires too: one `place` input, then one `wire` input for each. Placing never moves the
 * view, and never puts a tile over another or nearer one than the room a wire needs, wired or not: there the ghost is
 * an outline with the word taken or too close (no room where the edge of the board pulled it in there), and a click there places nothing and keeps the part held. A part
 * the run refuses goes back, and the board says why. A click on a tile selects it and a drag moves it without
 * selecting it, stopping at the edge of the board where the part's port names, its lines of items and its wires still show;
 * an arrow key moves the selected part a cell by the same rule and never moves the view. A drag, an arrow key or a pulled
 * wire that changes nothing says why beside the board. A click on a wire selects the one under the pointer, drawn marked
 * over the rest, and Delete takes that wire away and names its two ends.
 * Selecting a part never moves the view either: beside the board its panel opens at the foot of
 * the right rail, under the tabs, which keep their place; on a narrow screen it moves between the foot and the top of the board when it would
 * cover the part; C brings the part into view. Every refused act or edit says the engine's
 * reason beside its control. The first verb of the queue names the part it goes to, and the player
 * chooses which while more than one could take it. The clock's speed is kept for this tab only.
 * A new run waits at Day 0 until a part is placed, an act is issued or
 * Play is pressed; a saved run opens as it was left. Until that first move the empty board offers
 * the starting cash under its line, one radio option for each start the engine offers; choosing one
 * is an input to the run and sets the balance at once.
 * P, Q and B take the focus to the parts, the queue and the board, opening a drawer when the rails are drawers. When cash goes below zero the
 * board locks under a panel with one button, which forgets the saved run and starts over.
 */
import { RULES } from '../engine/catalog';
import { refusal, type Command } from '../engine/input';
import { unlocked } from '../engine/milestone';
import { PRICE } from '../engine/market';
import { LAYOUTS } from '../engine/layouts';
import type { Condition, RouteRule } from '../engine/route';
import { actReadings, actRefusal, actTargets, arrivalReadings, awarenessTrend, backlogReadings, builtRequests, conditionReadings, conflictReadings, contextReading, controlReading, incidentReadings, itemReadings, instrumentReadings, itemTankReading, LAUNCH_ACT, launchReading, lineReadings, newsReadings, offerReadings, offerRefusal, partReadings, partStateReading, partTankReading, productionReadings, ruleReadings, questionReadings, seenReadings, shelfReading, signalValueReading, startReadings, statusReadings, toolsReading, waitingReadings } from '../engine/readings';
import { restore, Run } from '../engine/run';
import { seenScores } from '../engine/scores';
import { BacklogPanel } from './backlog-panel';
import { BACKLOG_KEPT, sourceIcon } from './backlog';
import { Board, type Grip, type Pointed, type Selection } from './board';
import { CLOCK_SLOTS, describeClock } from './clock';
import { EndPanel } from './end';
import { dollars, tokens } from './format';
import { FundControl } from './fund';
import { iconFor } from './icons';
import type { Inset } from './geometry';
import { Inspector } from './inspector';
import { RESPOND } from './incidents';
import { MarketPanel } from './market-panel';
import { barSlots, ending, priceOf, written } from './money';
import { NewsPanel } from './news-panel';
import { writeNote } from './note';
import { Palette } from './palette';
import { PriceControl } from './price';
import { ProductionPanel } from './production-panel';
import { QueuePanel } from './queue-panel';
import { refusedSentence } from './refusal';
import { Drawers } from './rails';
import { clearRun, loadClock, loadRun, saveClock, saveRun } from './store';
import { carried, instruments } from './sensors';
import { Readout, Slots, Strip } from './strip';
import { Tabs } from './tabs';
import { ROOT } from './tank';
import { ItemTip } from './tip';
import { StartChoice } from './starts';
import { PACE, SPEEDS, Ticker, type Speed } from './ticker';
import { partName, reachable, unwiredSentence, type Hookup, type PortRef } from './wiring';

function $<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`#${id} missing`);
  return el as T;
}

const canvas = $<HTMLCanvasElement>('board');
const pauseButton = $<HTMLButtonElement>('pause');
const speedButtons = SPEEDS.map(s => $<HTMLButtonElement>(`speed-${s}`));
const clockLabel = $('clock-state');
// The day, the state word and the verb are as wide as their longest values, and a pixel over for rounding in the font, so no
// clock button moves when the clock changes.
$('clock-day').style.width = `calc(${CLOCK_SLOTS.day}ch + 1px)`;
clockLabel.style.width = `calc(${CLOCK_SLOTS.state}ch + 1px)`;
pauseButton.style.width = `calc(${CLOCK_SLOTS.verb}ch + 1px)`;
const notice = $('notice');
const hint = $('hint');
/** The starting cash under the empty board's line. A choice the run refuses says why, and the option in force stays marked. */
const starts = new StartChoice($('starts'), $('start-options'), name => {
  const why = submit({ type: 'start', name });
  if (why === null) return;
  refuse(refusedSentence('Not chosen', why));
  syncHint();
});
const refusalNote = $('refusal');
const selectionStatus = $('selection');
const strip = new Strip($('clock-day'), $('clock-time'), $('sensor-groups'));
const bar = new Slots($('bank'), barSlots([], 0));
const score = new Readout($('score'));

const params = new URLSearchParams(location.search);
const seedParam = params.get('seed');
const seed = seedParam !== null && seedParam.trim() !== '' && Number.isSafeInteger(Number(seedParam)) ? Number(seedParam) : 1;
const layoutParam = params.get('layout');
const layout = layoutParam === null ? null : (LAYOUTS.find(l => l.name === layoutParam) ?? null);

function showNotice(text: string): void {
  notice.textContent = text;
  notice.hidden = false;
}

if (layoutParam !== null && layout === null) showNotice('No layout has that name. Your own run is open.');
const stored = loadRun(seed, layout?.name ?? null);
const restored = stored && restore(RULES, stored);
if (stored && !restored) showNotice('The rules changed since this run was saved. A new run starts on an empty board.');
const run = restored || new Run(RULES, seed);
// A layout is built at minute 0; a run restored from the browser already holds its inputs.
if (!restored && layout) {
  for (const command of layout.inputs) run.submit(command);
  // A layout board is open: every part is on the shelf, also on the empty one.
  run.submit({ type: 'open' });
}

const ticker = new Ticker();

/** A new run on an empty board, not a layout, waits at Day 0 until its first move: a part placed, an act issued or Play pressed. */
let waiting = !layout && run.world.t === 0 && !run.world.moved;

let savedAt = restored ? `${run.world.t}/${run.inputs.length}` : '';
let saveFailed = false;
/** Set once the player starts over, so nothing writes the run back as the page goes. */
let leaving = false;
function persist(): void {
  if (leaving) return;
  const at = `${run.world.t}/${run.inputs.length}`;
  if (at === savedAt) return;
  savedAt = at;
  if (!saveRun(run.save(), layout?.name ?? null) && !saveFailed) {
    saveFailed = true;
    showNotice('This browser is not saving the run. It lasts until the page closes.');
  }
}

/** Applies an input to the run and keeps it. True when the run accepted it. */
function edit(command: Command): boolean {
  if (!run.submit(command)) return false;
  // The first placement or act starts a clock that was waiting for the first move.
  if (waiting && (command.type === 'place' || command.type === 'act')) setPaused(false);
  writeNote(refusalNote, null);
  syncHint();
  persist();
  board.invalidate();
  // An edit may remove a sensor: its instrument goes in this frame, not at the next paint.
  paint();
  // A moved part, a changed setting or a changed condition leaves the inspector as it is; anything else may change what it lists.
  if (command.type !== 'move' && command.type !== 'set' && command.type !== 'condition' && command.type !== 'act' && command.type !== 'price' && command.type !== 'fund') inspector.refresh();
  return true;
}

function say(text: string): void {
  selectionStatus.textContent = text;
}

/** What a refusal of the board's own is led by, by what was refused. */
const REFUSED = { place: 'Not placed', move: 'Not moved', zoom: 'Not zoomed', wire: 'Not wired' } as const;

/** How long a refusal stays on the board at most, in wall milliseconds. */
const REFUSAL_MS = 6000;
let refusalUntil = 0;

/**
 * Says why the board turned something down, on the board and to a screen reader, until the next press or key on the board,
 * the next drop on it (which places a part or is refused anew), the next change to the run, or a few seconds, whichever comes first.
 */
function refuse(text: string): void {
  writeNote(refusalNote, text);
  refusalUntil = performance.now() + REFUSAL_MS;
  say(text);
}

/** Applies an input and says why when the run refuses it: null when it was taken. */
function submit(command: Command): string | null {
  const why = refusal(run.world, command);
  if (why === null) edit(command);
  return why;
}

/** A placed part as the player reads it: its kind and number. */
function nameOf(id: number): string {
  const part = run.world.parts.get(id);
  return part ? partName(part.kind, id) : '';
}

/** Wires two ports; the engine's reason when it refuses, null when the wire is drawn. */
function join(from: PortRef, to: PortRef): string | null {
  const wire = { type: 'wire', from: from.part, fromPort: from.port, to: to.part, toPort: to.port } as const;
  const why = submit(wire);
  if (why !== null) return why;
  board.aim(null);
  say(`Wired ${nameOf(from.part)} ${from.port} to ${nameOf(to.part)} ${to.port}.`);
  return null;
}

function unwire(id: number): void {
  const chosen = board.selected;
  const wire = run.world.wires.get(id);
  if (!wire || !edit({ type: 'unwire', id })) return;
  board.aim(null);
  if (chosen && 'wire' in chosen && chosen.wire === id) {
    board.select(null);
    canvas.focus();
  }
  say(unwiredSentence(wire, nameOf));
}

/**
 * An empty board shows its line and nothing else but, while a new run waits for its first move, the
 * starting cash under it. The line goes when a part is placed; the starting cash goes for good with
 * the first move, and also once the run has taken any other input, since it would refuse a start then.
 */
function syncHint(): void {
  const empty = run.world.parts.size === 0;
  hint.hidden = !empty;
  starts.render(startReadings(run.world), waiting && !run.world.moved);
  if (empty) canvas.setAttribute('aria-describedby', 'hint');
  else canvas.removeAttribute('aria-describedby');
}

/** What the inspector shows for a selection, or null when what it names is gone. */
function show(selection: Selection): Parameters<Inspector['show']>[0] {
  if ('wire' in selection) return run.world.wires.has(selection.wire) ? { wire: selection.wire } : null;
  const part = run.world.parts.get(selection.part);
  const row = part && RULES.parts.get(part.kind);
  return part && row ? { part: part.id, row } : null;
}

function describe(selection: Selection): string {
  if ('part' in selection) {
    if (!run.world.parts.has(selection.part)) return '';
    const rect = board.screenRect(selection.part);
    const seen = rect !== null && rect.x >= 0 && rect.y >= 0 && rect.x + rect.w <= canvas.clientWidth && rect.y + rect.h <= canvas.clientHeight;
    // Selecting never moves the view: a part chosen out of it, as N may, says so and how to bring it in.
    return `Selected ${nameOf(selection.part)}.${seen ? '' : ' It is out of view: C brings it into view.'}`;
  }
  const wire = run.world.wires.get(selection.wire);
  return wire ? `Selected wire from ${nameOf(wire.from)} ${wire.fromPort} to ${nameOf(wire.to)} ${wire.toPort}.` : '';
}

function remove(id: number): void {
  edit({ type: 'remove', id });
  board.select(null);
  canvas.focus();
}

/** Picks a part up from the rail. A drawer covers the board, so it closes: the ghost shows. */
function pickUp(kind: string, grip: Grip): void {
  drawers.close();
  board.pickUp(kind, grip);
  if (grip === 'key') say(`Holding ${kind}. Arrow keys move it, Enter places it, Shift and Enter places it and keeps one in hand, Escape puts it back.`);
  else if (grip === 'click') say(`Holding ${kind}. Click the board to place it, Shift and click to keep one in hand, Escape puts it back.`);
}

/** Places a part where the board says, with the wires its ghost showed; `held` says the board keeps one in hand. The view stays where it is. */
function placeAt(kind: string, x: number, y: number, links: readonly Hookup[], held: boolean): boolean {
  const command: Command = { type: 'place', kind, x, y };
  const why = submit(command);
  if (why !== null) {
    refuse(refusedSentence('Not placed', why));
    return false;
  }
  const id = run.world.nextPartId - 1;
  const placed = `Placed ${nameOf(id)}`;
  const still = held ? ` Still holding ${kind}.` : '';
  const wired: string[] = [];
  for (const link of links) {
    const [from, to] = link.ghostDir === 'out' ? [{ part: id, port: link.ghostPort }, link] : [link, { part: id, port: link.ghostPort }];
    const wire = { type: 'wire', from: from.part, fromPort: from.port, to: to.part, toPort: to.port } as const;
    if (edit(wire)) wired.push(`${nameOf(from.part)} ${from.port} to ${nameOf(to.part)} ${to.port}`);
  }
  say(`${wired.length > 0 ? `${placed}, wired ${wired.join(' and ')}.` : `${placed}.`}${still}`);
  return true;
}

/** The inspector and the canvas while the inspector lies over the canvas; null while it covers none of it: beside the board on a wide screen, or hidden under an open drawer on a narrow one. */
function overBoard(): { over: DOMRect; under: DOMRect } | null {
  const over = inspectorRoot.getBoundingClientRect();
  const under = canvas.getBoundingClientRect();
  return over.width === 0 || over.left >= under.right || over.right <= under.left ? null : { over, under };
}

/** How much of the canvas the inspector covers, as screen pixels at the edge it is docked to: the foot or the top of a narrow board. */
function cover(): Inset {
  const none = { left: 0, top: 0, right: 0, bottom: 0 };
  const lying = overBoard();
  if (!lying) return none;
  const { over, under } = lying;
  return over.top - under.top < under.bottom - over.bottom ? { ...none, top: Math.max(0, over.bottom - under.top) } : { ...none, bottom: Math.max(0, under.bottom - over.top) };
}

/**
 * Keeps the panel for a selected part off the part, since selecting never moves the view. Beside the board it covers
 * nothing; over the foot of a narrow board it moves to the top when that covers less of the part.
 */
function dock(): void {
  const chosen = board.selected;
  const rect = chosen && 'part' in chosen ? board.screenRect(chosen.part) : null;
  const lying = overBoard();
  if (!rect || !lying) return;
  const { over, under } = lying;
  const now = { x: over.left - under.left, y: over.top - under.top, w: over.width, h: over.height };
  const flipped = { ...now, y: under.height - now.y - now.h };
  const covered = (box: typeof now) => Math.max(0, Math.min(box.x + box.w, rect.x + rect.w) - Math.max(box.x, rect.x)) * Math.max(0, Math.min(box.y + box.h, rect.y + rect.h) - Math.max(box.y, rect.y));
  if (covered(flipped) < covered(now)) inspectorRoot.classList.toggle('away');
}

/** The item the player points at or has chosen, where its glyph is on the canvas. */
let pointed: Pointed | null = null;
const tipRoot = $('item-tip');
const tip = new ItemTip(tipRoot, tipRoot.parentElement!, nameOf);

function showTip(): void {
  if (pointed) tip.show(itemReadings(run.world, pointed.id), pointed.x, pointed.y);
  else tip.hide();
}

/** The board reports the item being looked at. One chosen with the keyboard is read out when it changes. */
function point(at: Pointed | null): void {
  const was = pointed;
  pointed = at;
  showTip();
  if (at?.key && (!was?.key || was.id !== at.id)) say(tip.summary);
}

const inspectorRoot = $('inspector');
const inspector = new Inspector(inspectorRoot, {
  values: id => partReadings(run.world, id),
  set: (id, setting, value) => submit({ type: 'set', id, setting, value }),
  remove,
  name: nameOf,
  wires: () => run.world.wires.values(),
  wire: id => run.world.wires.get(id),
  rules: id => ruleReadings(run.world, id),
  condition: wire => conditionReadings(run.world, wire),
  targets: end => reachable(run.world.parts.values(), kind => RULES.parts.get(kind), run.world.wires.values(), end),
  join,
  unwire,
  setRule: (id, port, rule: RouteRule) => submit({ type: 'rule', id, port, rule }),
  setCondition: (id: number, condition: Condition | null) => submit({ type: 'condition', id, condition }),
  aim: port => board.aim(port),
  tank: id => partTankReading(run.world, id),
  control: id => controlReading(run.world, id),
  carried: (kind, port) => {
    const row = RULES.parts.get(kind);
    return row ? carried(row, port) : '';
  },
});

// On a narrow screen a panel over the board that grows or shrinks may come to cover the part it is about: it moves to the other end of the board.
new ResizeObserver(dock).observe(inspectorRoot);
// Escape inside the panel closes it and takes the focus back to the board.
inspectorRoot.addEventListener('keydown', e => {
  if (e.key !== 'Escape' || e.defaultPrevented || board.selected === null || board.carrying !== null) return;
  e.preventDefault();
  board.select(null);
  canvas.focus();
});

// A note from before a press or a key on the board goes before the board answers it, so what the board says next is new. Set
// before the board's own listeners, so a refusal the same press or key brings is written after the old note goes.
for (const type of ['pointerdown', 'keydown'] as const) canvas.addEventListener(type, () => writeNote(refusalNote, null), { capture: true });

const board: Board = new Board(canvas, {
  parts: () => run.world.parts.values(),
  part: id => run.world.parts.get(id),
  row: kind => RULES.parts.get(kind),
  wires: () => run.world.wires.values(),
  move: (id, x, y) => {
    const why = submit({ type: 'move', id, x, y });
    if (why !== null) refuse(refusedSentence('Not moved', why));
    else dock();
  },
  remove,
  join: (from, to) => {
    const why = join(from, to);
    if (why !== null) refuse(refusedSentence('Not wired', why));
  },
  unwire,
  selected(selection) {
    inspector.show(selection && show(selection));
    dock();
    say(selection ? describe(selection) : '');
  },
  cover,
  lines: limit => lineReadings(run.world, limit),
  tank: id => partTankReading(run.world, id),
  state: id => partStateReading(run.world, id),
  context: id => contextReading(run.world, id),
  tools: id => toolsReading(run.world, id),
  control: id => controlReading(run.world, id),
  name: nameOf,
  signal: id => {
    const wire = run.world.wires.get(id);
    const value = signalValueReading(run.world, id);
    return wire && value !== null ? written({ key: wire.fromPort, value }) : null;
  },
  itemTank: id => itemTankReading(run.world, id),
  pointed: point,
  place: (kind, x, y, links, held) => placeAt(kind, x, y, links, held),
  refuse: (action, reason) => refuse(refusedSentence(REFUSED[action], reason)),
  putBack: kind => {
    say(`Put ${kind} back.`);
    // The focus returns to the part's entry, in its drawer on a narrow screen; not once the run is over.
    if (canvas.inert) return;
    drawers.open($('palette'));
    palette.back(kind);
  },
});

const queue = new QueuePanel($('queue'), {
  acts: () => actReadings(run.world),
  waiting: () => waitingReadings(run.world),
  offers: (waiting, part) => offerReadings(run.world, waiting, part),
  names: () => RULES.acts.keys(),
  name: nameOf,
  part: () => (board.selected && 'part' in board.selected ? board.selected.part : null),
  targets: act => actTargets(run.world, act),
  refusal: (act, rows, part) => offerRefusal(run.world, act, rows, part),
  issue: offer => submit({ type: 'act', act: offer.act, args: offer.args }),
  stamp: () => `${run.world.t}/${run.inputs.length}`,
  say,
});

const backlog = new BacklogPanel($('backlog'), {
  requests: () => backlogReadings(run.world),
  shipped: () => builtRequests(run.world),
  questions: () => questionReadings(run.world),
  statuses: () => statusReadings(run.world, BACKLOG_KEPT.finished),
  wires: () => run.world.wires.values(),
  waiting: () => waitingReadings(run.world),
  offers: rows => offerReadings(run.world, rows, null),
  refusal: (act, rows) => offerRefusal(run.world, act, rows, null),
  names: () => RULES.acts.keys(),
  name: nameOf,
  icon: source => iconFor({ icon: sourceIcon(source, RULES.parts.get(source)?.icon), role: 'source' }),
  issue: offer => submit({ type: 'act', act: offer.act, args: offer.args }),
  stamp: () => `${run.world.t}/${run.inputs.length}`,
  say,
});

const production = new ProductionPanel($('production'), {
  production: () => productionReadings(run.world, true),
  incidents: () => incidentReadings(run.world, true),
  name: nameOf,
  refusal: incident => actRefusal(run.world, RESPOND, { incident }),
  respond: incident => submit({ type: 'act', act: RESPOND, args: { incident } }),
  stamp: () => `${run.world.t}/${run.inputs.length}`,
  say,
});
const news = new NewsPanel($('news'), $<HTMLButtonElement>('news-line'), {
  open: incident => incidentReadings(run.world, true).some(i => i.id === incident),
  show: incident => {
    tabs.showPanel('panel-production');
    drawers.open($('side'));
    production.reveal(incident)?.focus();
  },
  tab: () => {
    tabs.showPanel('panel-news');
    drawers.open($('side'));
    document.getElementById('tab-news')?.focus();
  },
  stamp: () => `${run.world.t}/${run.inputs.length}`,
  say,
});
const opening = newsReadings(run.world, 0);
production.tell(opening);
news.tell(opening);

const market = new MarketPanel($('market'), {
  seen: () => seenReadings(run.world),
  trend: () => awarenessTrend(run.world),
  launch: () => launchReading(run.world),
  budget: () => run.world.marketing.budget,
  setBudget: value => submit({ type: 'marketing', value }),
  writer: () => run.world.marketing.writer,
  setWriter: tier => submit({ type: 'writer', tier }),
  issueLaunch: () => submit({ type: 'act', act: LAUNCH_ACT, args: {} }),
  stamp: () => `${run.world.t}/${run.inputs.length}`,
  say,
});

const price = new PriceControl($('price'), PRICE, {
  value: () => priceOf(seenReadings(run.world)),
  set: value => {
    const why = submit({ type: 'price', value });
    if (why === null) say(`Price set to ${dollars(value)} a month.`);
    return why;
  },
}, $('price-why'));

const fund = new FundControl(
  $<HTMLFormElement>('fund-row'),
  $('root-level'),
  $<HTMLInputElement>('fund-amount'),
  $<HTMLButtonElement>('fund'),
  {
    fund: amount => {
      const why = submit({ type: 'fund', tank: ROOT.tank, amount });
      if (why === null) say(`Funded the ${ROOT.key} with ${tokens(amount)}.`);
      return why;
    },
  },
  $('fund-why'),
  $('fund-reason'),
);

/** The run is over: nothing on the board takes input, and the end panel holds the focus. */
function lock(): void {
  hint.hidden = true;
  starts.render([], false);
  canvas.removeAttribute('aria-describedby');
  // Locked first, so the part put back below does not take the focus back to the shelf.
  for (const id of ['palette', 'board', 'inspector', 'queue', 'backlog', 'production', 'market', 'news', 'news-line', 'clock-controls', 'price-row', 'fund-row', 'open-palette']) $(id).inert = true;
  board.putBack();
  board.select(null);
  pointed = null;
  showTip();
}

/** Starts over: forgets the saved run and opens the same seed, or layout, again. */
function restart(): void {
  leaving = true;
  clearRun(seed, layout?.name ?? null);
  location.reload();
}

const endPanel = new EndPanel($('end'), $('end-title'), $('end-detail'), $<HTMLButtonElement>('restart'), restart, lock);

/**
 * Every number on screen is read from what the player may see: the clock, the bank line, the queue,
 * the funding control and the end of the run from the always-visible readings; the strip and the
 * score from what the placed sensors report. The top bar shows the hand's two numbers and the fund
 * control the root tank, so the strip shows none of them.
 */
function paint(): void {
  const seen = seenReadings(run.world);
  bar.render(barSlots(seen, waitingReadings(run.world).reduce((sum, row) => sum + row.ids.length, 0)));
  strip.render(seen, instruments(instrumentReadings(run.world), kind => RULES.parts.get(kind)));
  score.render(seenScores(run.world));
  price.render();
  fund.render(seen);
  inspector.render();
  queue.render();
  backlog.render();
  production.render();
  news.render();
  market.render();
  endPanel.render(ending(seen));
  palette.render();
}

/** What the player already picked up from the shelf: a part placed in the run was. The rest are new again after a reload, also one only selected. */
const placedKinds = run.inputs.flatMap(({ command }) => (command.type === 'place' ? [command.kind] : []));
const palette = new Palette(
  $('palette'),
  RULES.parts.values(),
  {
    reading: row => shelfReading(run.world, row),
    unlocked: kind => unlocked(run.world, kind),
    open: () => run.world.unlocks.open,
    drawers: () => drawers.active,
    held: () => board.carrying !== null,
    pickUp,
    say,
  },
  placedKinds,
);

/** The parts, the queue and the board each have a key that takes the focus there, so a keyboard player does not tab past the rest. */
const tabs = new Tabs($('side-tabs'));
const drawers = new Drawers(matchMedia('(max-width: 900px)'), [
  { toggle: $<HTMLButtonElement>('open-palette'), rail: $('palette'), enter: () => palette.stop() },
  { toggle: $<HTMLButtonElement>('open-side'), rail: $('side'), enter: () => document.querySelector<HTMLElement>('#side-tabs [aria-selected="true"]') },
]);
const REGIONS: Readonly<Record<string, { root: string; find: () => HTMLElement | null; heading: string | null }>> = {
  p: {
    root: '#palette',
    find: () => {
      drawers.open($('palette'));
      return palette.stop();
    },
    heading: '#palette h2',
  },
  q: {
    root: '#queue',
    find: () => {
      tabs.showPanel('panel-queue');
      drawers.open($('side'));
      return document.querySelector<HTMLElement>('#queue .verbs button');
    },
    heading: '#queue h2',
  },
  b: {
    root: '#board',
    find: () => {
      drawers.close();
      return canvas;
    },
    heading: null,
  },
};
for (const [key, region] of Object.entries(REGIONS)) {
  document.querySelector(region.root)?.setAttribute('aria-keyshortcuts', key.toUpperCase());
  const heading = region.heading && document.querySelector(region.heading);
  if (!heading) continue;
  const mark = document.createElement('kbd');
  mark.className = 'key';
  mark.textContent = key.toUpperCase();
  mark.setAttribute('aria-hidden', 'true');
  heading.append(' ', mark);
}
syncHint();
if (layout || restored) board.fit();

const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

/** Tell the board how the clock runs: items ride their wires while it runs, and land without riding when the player asked for no motion. */
function syncPace(): void {
  board.setPace({ running: !ticker.paused, reduced: reducedMotion.matches });
}
reducedMotion.addEventListener('change', syncPace);

/** The clock control says what the clock is doing (waiting for the first move, running at its speed, or paused) and offers the verb that changes it. */
function syncClock(): void {
  const note = describeClock(waiting ? 'waiting' : ticker.paused ? 'paused' : 'running', ticker.speed);
  pauseButton.textContent = note.verb;
  clockLabel.textContent = note.state;
  clockLabel.className = note.tone;
}

function setPaused(paused: boolean): void {
  waiting = false;
  // Play takes the starting cash away with the wait.
  syncHint();
  ticker.paused = paused;
  syncPace();
  syncClock();
  saveClock({ speed: ticker.speed, paused });
  persist();
}

/** The clock of a new run stands at Day 0 and says so; Play, a placed part or an act starts it. What the player last chose for the clock stays saved. */
function wait(): void {
  ticker.paused = true;
  syncPace();
  syncClock();
}

function setSpeed(speed: Speed): void {
  ticker.speed = speed;
  speedButtons.forEach((b, i) => b.setAttribute('aria-pressed', String(SPEEDS[i] === speed)));
  syncClock();
  saveClock({ speed, paused: waiting ? false : ticker.paused });
}

pauseButton.addEventListener('click', () => setPaused(!ticker.paused));
speedButtons.forEach((b, i) => b.addEventListener('click', () => setSpeed(SPEEDS[i]!)));

/** Controls that Space presses: while a part is held, Space on one of them does nothing. */
const PRESSED_BY_SPACE = 'button, select, summary, [role="tab"], input[type="radio"], input[type="checkbox"]';

/** A key taken for a part in hand while it is still down: its repeats and its release are taken too, after the part is placed. */
let heldDown: string | null = null;

/**
 * While a part is held, Enter and Space never reach a control off the board, so neither runs an act from the queue: Enter
 * places the part where its ghost is, as on the board, and Space on a control does nothing. An Enter held down stays taken
 * until it is let go, so its repeats never press the control either. The shelf keeps its own keys (Enter there picks up
 * another part), and the board takes its own.
 */
function heldKey(e: KeyboardEvent): void {
  if (heldDown === e.key) {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === 'keyup') heldDown = null;
    return;
  }
  const target = e.target;
  if (board.carrying === null || e.metaKey || e.ctrlKey || e.altKey || !(target instanceof Element)) return;
  if (target === canvas || $('palette').contains(target)) return;
  if (e.key === 'Enter') {
    e.preventDefault();
    e.stopPropagation();
    if (e.type !== 'keydown') return;
    heldDown = e.key;
    if (!e.repeat) board.place(e.shiftKey);
  } else if (e.key === ' ' && target.matches(PRESSED_BY_SPACE)) {
    e.preventDefault();
    e.stopPropagation();
  }
}
// A key let go outside the window never sends its release here.
window.addEventListener('blur', () => (heldDown = null));
document.addEventListener('keydown', heldKey, true);
document.addEventListener('keyup', heldKey, true);

document.addEventListener('keydown', e => {
  const target = e.target;
  // A radio option takes its arrow keys and Space; every other key still works from it.
  if ((target instanceof HTMLInputElement && target.type !== 'radio') || target instanceof HTMLSelectElement || target instanceof HTMLTextAreaElement) return;
  // A key the board or a panel already acted on is done.
  if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
  // The zoom keys work from anywhere but a field, as long as the board takes input.
  if ((e.key === '+' || e.key === '=' || e.key === '-' || e.key === '_') && !canvas.inert) {
    e.preventDefault();
    board.zoom(e.key === '-' || e.key === '_' ? -1 : 1);
    return;
  }
  if (e.key === 'Escape' && board.carrying !== null) {
    e.preventDefault();
    board.putBack();
    return;
  }
  // With nothing in focus a selection is still closed by Escape; one in focus on the board or in the panel is closed where it is.
  if (e.key === 'Escape' && target === document.body && board.selected !== null) {
    e.preventDefault();
    board.select(null);
    canvas.focus();
    return;
  }
  // With no part held and no selection on the board to close, Escape closes the part's card.
  if (e.key === 'Escape' && palette.close()) {
    e.preventDefault();
    return;
  }
  // On a focused button Space already presses it; the speed keys still work there.
  if (e.key === ' ' && !(target instanceof HTMLButtonElement) && !(target instanceof HTMLInputElement)) {
    e.preventDefault();
    setPaused(!ticker.paused);
    return;
  }
  if (e.key === '/' && !e.shiftKey && !e.metaKey) {
    e.preventDefault();
    drawers.open($('palette'));
    palette.focusFilter();
    return;
  }
  const region = REGIONS[e.key.toLowerCase()];
  if (region && !e.shiftKey) {
    const goal = region.find();
    if (goal) {
      e.preventDefault();
      goal.focus();
    }
    return;
  }
  const speed = /^[1-9]$/.test(e.key) ? SPEEDS[Number(e.key) - 1] : undefined;
  if (speed !== undefined) setSpeed(speed);
});

// The clock stops while the tab is hidden and picks up where it was when it comes back.
let last = performance.now();
document.addEventListener('visibilitychange', () => {
  last = performance.now();
  if (document.hidden) persist();
});
window.addEventListener('pagehide', persist);

let stripAt = -Infinity;
let saveAt = 0;

function frame(now: number): void {
  const dt = (now - last) / 1000;
  last = now;
  if (!document.hidden) {
    const from = run.world.t;
    for (let n = ticker.advance(dt); n > 0; n--) run.step();
    if (run.world.t !== from) {
      // Items ride their wires; under reduced motion the board lands them without riding.
      const told = newsReadings(run.world, from);
      production.tell(told);
      news.tell(told);
      board.fly(arrivalReadings(run.world, from));
      board.conflicts(conflictReadings(run.world, from));
      board.invalidate();
    }
  }
  if (!refusalNote.hidden && now >= refusalUntil) writeNote(refusalNote, null);
  if (now - stripAt >= PACE.stripEveryMs) {
    stripAt = now;
    paint();
    showTip();
  }
  if (now - saveAt >= PACE.saveEveryMs) {
    saveAt = now;
    persist();
  }
  requestAnimationFrame(frame);
}

const clock = loadClock();
setSpeed(clock.speed);
if (waiting) wait();
else setPaused(clock.paused);
paint();
requestAnimationFrame(frame);
