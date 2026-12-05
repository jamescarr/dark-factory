/**
 * The game page: a run of the engine on a live clock. The clock runs from page load and stops for
 * nothing but the pause button and a hidden tab. The run (seed plus inputs) is saved in the browser
 * and replayed on load.
 */
import { RULES } from '../engine/catalog';
import { readings } from '../engine/readings';
import { restore, Run } from '../engine/run';
import { Board } from './board';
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
new Board(canvas);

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
