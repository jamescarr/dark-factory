/**
 * The prototype: one fixed factory driven by the simulator, three live knobs, shifts with a
 * report at the end of each. Test 4 of the plan: is a shift fun to watch?
 */
import { economyDemand } from '../sim/demand';
import { GATES, TUNING } from '../sim/model';
import { BOARD_FACTORY } from '../sim/presets';
import { minutes, shiftLeadTime, topWaits } from '../sim/report';
import { Sim, type ShiftStats } from '../sim/sim';
import { Board, H, W } from './board';

/** A shift takes three minutes at 1x. */
const SHIFT_SECONDS = 180;
const TICKS_PER_SECOND = TUNING.shiftMinutes / SHIFT_SECONDS;
const DEMAND_PER_SHIFT = 14;
const BUDGET_PER_SHIFT = 500;
const SPEEDS = [1, 4, 16] as const;
type Knob = 'concurrency' | 'environment' | 'human review';

function $<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`#${id} missing`);
  return el as T;
}

const canvas = $<HTMLCanvasElement>('board');
const playBtn = $<HTMLButtonElement>('play');
const restartBtn = $<HTMLButtonElement>('restart');
const speedBtns = SPEEDS.map(s => $<HTMLButtonElement>(`speed-${s}`));
const wipInput = $<HTMLInputElement>('wip');
const wipOut = $<HTMLOutputElement>('wip-out');
const envInput = $<HTMLInputElement>('env2');
const humanInput = $<HTMLInputElement>('human');
const dialog = $<HTMLDialogElement>('report');
const nextBtn = $<HTMLButtonElement>('next-shift');

const seed = Number(new URLSearchParams(location.search).get('seed') ?? 1) || 1;

function knobConfig() {
  return {
    ...BOARD_FACTORY,
    wip: Number(wipInput.value),
    envs: envInput.checked ? 2 : 1,
    human: humanInput.checked ? ('all' as const) : ('off' as const),
  };
}

function newSim(): Sim {
  return new Sim({
    config: knobConfig(),
    demand: economyDemand({ seed, base: DEMAND_PER_SHIFT, perUser: 0 }),
    seed,
    budgetPerShift: BUDGET_PER_SHIFT,
  });
}

let sim = newSim();
const board = new Board(canvas, sim);
let running = false;
let resumeOnVisible = false;
let speed: (typeof SPEEDS)[number] = 1;
let carry = 0;
const noTouches = (): Record<Knob, number> => ({ concurrency: 0, environment: 0, 'human review': 0 });
/** Knob changes this shift (including ones made between shifts) and this session: test 4's measure. */
let touches = noTouches();
let sessionTouches = noTouches();

function setRunning(on: boolean): void {
  running = on;
  playBtn.textContent = on ? 'Pause' : sim.shiftMinute === 0 ? `Start shift ${sim.shift + 1}` : 'Resume';
  playBtn.setAttribute('aria-pressed', String(on));
}

function countTouch(knob: Knob): void {
  touches[knob]++;
  sessionTouches[knob]++;
}

function setSpeed(s: (typeof SPEEDS)[number]): void {
  speed = s;
  speedBtns.forEach((b, i) => b.setAttribute('aria-pressed', String(SPEEDS[i] === s)));
}

playBtn.addEventListener('click', () => setRunning(!running));
restartBtn.addEventListener('click', () => {
  sim = newSim();
  board.reset(sim);
  touches = noTouches();
  sessionTouches = noTouches();
  carry = 0;
  setRunning(false);
});
speedBtns.forEach((b, i) => b.addEventListener('click', () => setSpeed(SPEEDS[i]!)));
wipInput.addEventListener('input', () => {
  wipOut.value = wipInput.value;
  sim.setConfig({ wip: Number(wipInput.value) });
});
// One touch per release of the slider, not per step it passes while dragging.
wipInput.addEventListener('change', () => countTouch('concurrency'));
envInput.addEventListener('change', () => {
  sim.setConfig({ envs: envInput.checked ? 2 : 1 });
  countTouch('environment');
});
humanInput.addEventListener('change', () => {
  sim.setConfig({ human: humanInput.checked ? 'all' : 'off' });
  countTouch('human review');
});
nextBtn.addEventListener('click', () => dialog.close());
// Between shifts the clock stays stopped: change knobs, then start the next shift.
dialog.addEventListener('close', () => {
  board.resetUtilization();
  touches = noTouches();
  setRunning(false);
});

document.addEventListener('keydown', e => {
  if (dialog.open || e.target instanceof HTMLInputElement || e.metaKey || e.ctrlKey || e.altKey) return;
  if (e.key === ' ') {
    e.preventDefault();
    setRunning(!running);
  } else if (e.key === '1' || e.key === '2' || e.key === '3') setSpeed(SPEEDS[Number(e.key) - 1]!);
});

// The ticker pauses while the tab is hidden and picks up where it was when it comes back.
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    resumeOnVisible = running;
    setRunning(false);
  } else if (resumeOnVisible) setRunning(true);
});

canvas.addEventListener('pointermove', e => {
  const r = canvas.getBoundingClientRect();
  board.hover = { x: ((e.clientX - r.left) / r.width) * W, y: ((e.clientY - r.top) / r.height) * H };
});
canvas.addEventListener('pointerleave', () => (board.hover = null));

// ---------- HUD ----------

const hud = {
  shift: $('hud-shift'),
  clock: $('hud-clock'),
  merged: $('t-merged'),
  lead: $('t-lead'),
  tokens: $('t-tokens'),
  attention: $('t-attention'),
  main: $('t-main'),
  backlog: $('t-backlog'),
  blocked: $('t-blocked'),
  incidents: $('t-incidents'),
};

function clock(minute: number): string {
  const total = 9 * 60 + minute;
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}

function renderHud(): void {
  const c = sim.current;
  hud.shift.textContent = `Shift ${sim.shift + 1}`;
  hud.clock.textContent = `${clock(sim.shiftMinute)} of 09:00-17:00`;
  hud.merged.textContent = String(c.merged);
  hud.lead.textContent = c.leadTimes.length ? minutes(shiftLeadTime(c)) : '-';
  hud.tokens.textContent = `$${Math.round(c.tokens)} / $${Math.round(c.budget)}`;
  hud.attention.textContent = `${Math.max(0, sim.attention).toFixed(1)} / ${c.attentionCap.toFixed(0)}`;
  hud.main.textContent = sim.mainRed ? `RED ${minutes(c.redMinutes)}` : `green${c.redMinutes ? `, red ${minutes(c.redMinutes)}` : ''}`;
  hud.main.dataset.state = sim.mainRed ? 'red' : 'green';
  hud.backlog.textContent = String(sim.backlog.length);
  hud.blocked.textContent = String(sim.blocked.length);
  hud.incidents.textContent = String(c.incidents);
}

// ---------- shift report ----------

function row(label: string, value: string, change = ''): string {
  return `<tr><th scope="row">${label}</th><td>${value}</td><td class="delta">${change}</td></tr>`;
}

function diff(now: number, before: number | undefined, fmt: (n: number) => string = n => String(Math.round(n * 10) / 10), lowerIsBetter = false): string {
  if (before === undefined || !Number.isFinite(now) || !Number.isFinite(before) || now === before) return '';
  const up = now > before;
  const good = up !== lowerIsBetter;
  return `<span class="${good ? 'good' : 'bad'}">${up ? '+' : '-'}${fmt(Math.abs(now - before))}</span>`;
}

function openReport(s: ShiftStats, prev: ShiftStats | undefined): void {
  const lead = shiftLeadTime(s);
  const knobs = (Object.keys(touches) as Knob[]).map(k => `${k} ${touches[k]} (${sessionTouches[k]} this session)`).join('<br>');
  $('report-title').textContent = `Shift ${s.shift + 1} report`;
  $('report-body').innerHTML = [
    row('merged', String(s.merged), diff(s.merged, prev?.merged)),
    row('blocked now', `${s.blockedEnd} (${s.newlyBlocked} new, ${s.dropped} dropped)`, diff(s.blockedEnd, prev?.blockedEnd, undefined, true)),
    row('median lead time', s.leadTimes.length ? minutes(lead) : '-', diff(lead, prev ? shiftLeadTime(prev) : undefined, minutes, true)),
    row('main red', minutes(s.redMinutes), diff(s.redMinutes, prev?.redMinutes, minutes, true)),
    row('tokens spent', `$${Math.round(s.tokens)} of $${Math.round(s.budget)}${s.budgetStopAt >= 0 ? `, stopped at ${clock(s.budgetStopAt)}` : ''}`),
    row('attention spent', `${s.attentionSpent.toFixed(1)} of ${s.attentionCap.toFixed(0)}`),
    row('interventions', `${s.unblocks} unblocked, ${s.incidentsHandled} incidents handled`),
    row('incidents', String(s.incidents), diff(s.incidents, prev?.incidents, undefined, true)),
    row('backlog at close', String(s.backlogEnd), diff(s.backlogEnd, prev?.backlogEnd, undefined, true)),
    row('where work waited', topWaits(s).map(([r, m]) => `${r} ${minutes(m)}`).join('<br>') || '-'),
    row('caught by gate', GATES.map(g => `${g} ${s.catches[g]}`).join(', ')),
    row('knob changes', knobs),
    row('satisfaction', '?', '<span class="muted">nothing measures what users got</span>'),
  ].join('');
  dialog.showModal();
}

// ---------- loop ----------

let last = performance.now();
let hudAt = 0;
function frame(now: number): void {
  const dt = Math.min(0.25, (now - last) / 1000);
  last = now;
  if (running && !dialog.open) {
    carry += dt * TICKS_PER_SECOND * speed;
    while (carry >= 1) {
      carry -= 1;
      const shifts = sim.reports.length;
      sim.step();
      board.sample();
      if (sim.reports.length > shifts) {
        carry = 0;
        setRunning(false);
        openReport(sim.reports[shifts]!, sim.reports[shifts - 1]);
        break;
      }
    }
  }
  board.draw(dt, speed);
  if (now - hudAt > 100) {
    renderHud();
    hudAt = now;
  }
  requestAnimationFrame(frame);
}

setSpeed(1);
setRunning(false);
wipOut.value = wipInput.value;
renderHud();
requestAnimationFrame(frame);
