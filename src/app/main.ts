/**
 * The game page: a run of the engine on a live clock. The clock runs from page load and stops for
 * nothing but the pause button and a hidden tab. The run (seed plus inputs) is saved in the browser
 * and replayed on load. Parts are placed, moved, changed and removed as inputs to that run.
 */
import { RULES } from '../engine/catalog';
import type { Command } from '../engine/input';
import { partReadings, readings } from '../engine/readings';
import { restore, Run } from '../engine/run';
import { Board } from './board';
import { freeSpot, type Inset } from './geometry';
import { Inspector } from './inspector';
import { buildPalette } from './palette';
import { loadClock, loadRun, saveClock, saveRun } from './store';
import { Strip } from './strip';
import { PACE, SPEEDS, Ticker, type Speed } from './ticker';

function $<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`#${id} missing`);
  return el as T;
}

const canvas = $<HTMLCanvasElement>('board');
const pauseButton = $<HTMLButtonElement>('pause');
const speedButtons = SPEEDS.map(s => $<HTMLButtonElement>(`speed-${s}`));
const pausedLabel = $('clock-state');
const notice = $('notice');
const hint = $('hint');
const selectionStatus = $('selection');
const strip = new Strip($('clock-day'), $('clock-time'), $('readings'));

const seedParam = new URLSearchParams(location.search).get('seed');
const seed = seedParam !== null && seedParam.trim() !== '' && Number.isSafeInteger(Number(seedParam)) ? Number(seedParam) : 1;

function showNotice(text: string): void {
  notice.textContent = text;
  notice.hidden = false;
}

const stored = loadRun(seed);
const restored = stored && restore(RULES, stored);
if (stored && !restored) showNotice('The rules changed since this run was saved. A new run starts on an empty board.');
const run = restored || new Run(RULES, seed);

const ticker = new Ticker();

let savedAt = restored ? `${run.world.t}/${run.inputs.length}` : '';
let saveFailed = false;
function persist(): void {
  const at = `${run.world.t}/${run.inputs.length}`;
  if (at === savedAt) return;
  savedAt = at;
  if (!saveRun(run.save()) && !saveFailed) {
    saveFailed = true;
    showNotice('This browser is not saving the run. It lasts until the page closes.');
  }
}

/** Applies an input to the run and keeps it. True when the run accepted it. */
function edit(command: Command): boolean {
  if (!run.submit(command)) return false;
  syncHint();
  persist();
  return true;
}

/** An empty board shows its hint and nothing else; the hint goes when a part is placed. */
function syncHint(): void {
  const empty = run.world.parts.size === 0;
  hint.hidden = !empty;
  if (empty) canvas.setAttribute('aria-describedby', 'hint');
  else canvas.removeAttribute('aria-describedby');
}

function remove(id: number): void {
  edit({ type: 'remove', id });
  board.select(null);
  canvas.focus();
}

function place(kind: string): void {
  const spot = freeSpot(run.world.parts.values(), board.centre());
  if (!edit({ type: 'place', kind, x: spot.x, y: spot.y })) return;
  board.select(run.world.nextPartId - 1, true);
}

/** How much of the canvas the inspector covers, as screen pixels at one edge. */
function cover(): Inset {
  const none = { left: 0, top: 0, right: 0, bottom: 0 };
  if (inspectorRoot.hidden) return none;
  const over = inspectorRoot.getBoundingClientRect();
  const under = canvas.getBoundingClientRect();
  return over.width >= under.width * 0.9
    ? { ...none, bottom: Math.max(0, under.bottom - over.top) }
    : { ...none, right: Math.max(0, under.right - over.left) };
}

const inspectorRoot = $('inspector');
const inspector = new Inspector(inspectorRoot, {
  values: id => partReadings(run.world, id),
  set: (id, setting, value) => void edit({ type: 'set', id, setting, value }),
  remove,
});

const board: Board = new Board(canvas, {
  parts: () => run.world.parts.values(),
  part: id => run.world.parts.get(id),
  row: kind => RULES.parts.get(kind),
  move: (id, x, y) => void edit({ type: 'move', id, x, y }),
  remove,
  selected(id) {
    const part = id === null ? undefined : run.world.parts.get(id);
    const row = part && RULES.parts.get(part.kind);
    inspector.show(part && row ? { id: part.id, row } : null);
    selectionStatus.textContent = part ? `Selected ${part.kind}.` : '';
  },
  cover,
});

buildPalette($('palette'), RULES.parts.values(), place);
syncHint();

function setPaused(paused: boolean): void {
  ticker.paused = paused;
  pauseButton.textContent = paused ? 'Resume' : 'Pause';
  pausedLabel.hidden = !paused;
  saveClock({ speed: ticker.speed, paused });
  persist();
}

function setSpeed(speed: Speed): void {
  ticker.speed = speed;
  speedButtons.forEach((b, i) => b.setAttribute('aria-pressed', String(SPEEDS[i] === speed)));
  saveClock({ speed, paused: ticker.paused });
}

pauseButton.addEventListener('click', () => setPaused(!ticker.paused));
speedButtons.forEach((b, i) => b.addEventListener('click', () => setSpeed(SPEEDS[i]!)));

document.addEventListener('keydown', e => {
  const target = e.target;
  if (target instanceof HTMLInputElement || target instanceof HTMLSelectElement || target instanceof HTMLTextAreaElement) return;
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  // On a focused button Space already presses it; the speed keys still work there.
  if (e.key === ' ' && !(target instanceof HTMLButtonElement)) {
    e.preventDefault();
    setPaused(!ticker.paused);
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
    for (let n = ticker.advance(dt); n > 0; n--) run.step();
  }
  if (now - stripAt >= PACE.stripEveryMs) {
    stripAt = now;
    strip.render(readings(run.world));
  }
  if (now - saveAt >= PACE.saveEveryMs) {
    saveAt = now;
    persist();
  }
  requestAnimationFrame(frame);
}

const clock = loadClock();
setSpeed(clock.speed);
setPaused(clock.paused);
strip.render(readings(run.world));
requestAnimationFrame(frame);
