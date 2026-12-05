/**
 * The game: build a factory from parts, wire it, and run shifts on it. The run grows or shrinks
 * with what ships, and the whole run is saved in the browser, one save per seed.
 */
import { Game } from '../sim/game';
import { KINDS, type NodeKind } from '../sim/graph';
import { GATES, TUNING } from '../sim/model';
import { clock, minutes, shiftLeadTime, topWaits } from '../sim/report';
import { DEFAULT_ECONOMY, type ShiftStats } from '../sim/sim';
import { Board } from './board';
import { Editor } from './editor';
import { DESCRIPTIONS, renderInspector } from './inspector';
import { load, save } from './store';

/** A shift takes three minutes at 1x. */
const SHIFT_SECONDS = 180;
const TICKS_PER_SECOND = TUNING.shiftMinutes / SHIFT_SECONDS;
const SPEEDS = [1, 4, 16] as const;

function $<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`#${id} missing`);
  return el as T;
}

const canvas = $<HTMLCanvasElement>('board');
const playBtn = $<HTMLButtonElement>('play');
const restartBtn = $<HTMLButtonElement>('restart');
const resetBtn = $<HTMLButtonElement>('reset');
const fitBtn = $<HTMLButtonElement>('fit');
const speedBtns = SPEEDS.map(s => $<HTMLButtonElement>(`speed-${s}`));
const palette = $('palette');
const inspector = $('inspector');
const problemList = $<HTMLUListElement>('problems');
const notice = $<HTMLParagraphElement>('notice');
const dialog = $<HTMLDialogElement>('report');
const nextBtn = $<HTMLButtonElement>('next-shift');

const seedParam = new URLSearchParams(location.search).get('seed');
const seed = seedParam !== null && seedParam.trim() !== '' && Number.isSafeInteger(Number(seedParam)) ? Number(seedParam) : 1;

const saved = load(seed);
const game = new Game(seed, saved);
const editor = new Editor(canvas, game, onChange, () => renderInspector(inspector, game, editor));
const board = new Board(canvas, game, editor);
let running = false;
let resumeOnVisible = false;
let speed: (typeof SPEEDS)[number] = 1;
let carry = 0;

function showNotice(text: string): void {
  notice.textContent = text;
  notice.hidden = false;
}

function persist(): void {
  if (!save(game.toSave())) showNotice('This run is too long to save in this browser. Your layout is still saved.');
}

function renderPlay(): void {
  const sim = game.sim;
  playBtn.disabled = !game.playable;
  playBtn.textContent = !game.playable ? 'Fix the layout to run' : running ? 'Pause' : sim.shiftMinute === 0 ? `Start shift ${sim.shift + 1}` : 'Resume';
  playBtn.setAttribute('aria-pressed', String(running));
}

function setRunning(on: boolean): void {
  const pausing = running && !on;
  running = on && game.playable;
  renderPlay();
  if (pausing) persist();
}

function setSpeed(s: (typeof SPEEDS)[number]): void {
  speed = s;
  speedBtns.forEach((b, i) => b.setAttribute('aria-pressed', String(SPEEDS[i] === s)));
}

// ---------- panels ----------

const paletteButtons = (Object.keys(KINDS) as NodeKind[])
  .filter(kind => !KINDS[kind].fixed)
  .map(kind => {
    const b = document.createElement('button');
    b.type = 'button';
    const label = document.createElement('span');
    label.className = 'label';
    label.textContent = KINDS[kind].label;
    const desc = document.createElement('span');
    desc.className = 'desc';
    desc.textContent = DESCRIPTIONS[kind];
    b.append(label, desc);
    if (kind === 'human') b.title = 'There is only one of you.';
    b.addEventListener('click', () => editor.add(kind));
    palette.append(b);
    return [kind, b] as const;
  });

function renderPalette(): void {
  for (const [kind, b] of paletteButtons) b.disabled = game.draft.nodes.filter(n => n.kind === kind).length >= KINDS[kind].max;
}

function renderProblems(): void {
  problemList.replaceChildren(
    ...game.problems.map(p => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = p.message;
      b.addEventListener('click', () => {
        editor.select({ node: p.node });
        editor.reveal(p.node);
      });
      const li = document.createElement('li');
      li.append(b);
      return li;
    }),
  );
  problemList.hidden = game.problems.length === 0;
}

function renderPanels(): void {
  renderProblems();
  renderInspector(inspector, game, editor);
  renderPalette();
  renderPlay();
}

/** Every change to the draft: the game applies it when the layout is valid, else the run pauses. */
function onChange(): void {
  game.commit();
  if (!game.playable) setRunning(false);
  renderPanels();
  persist();
}

// ---------- controls ----------

playBtn.addEventListener('click', () => setRunning(!running));
fitBtn.addEventListener('click', () => editor.fit());
restartBtn.addEventListener('click', () => {
  if (!confirm('Restart the run at shift 1 with 30 users? Your factory is kept.')) return;
  setRunning(false);
  game.restart();
  carry = 0;
  renderPlay();
  persist();
});
resetBtn.addEventListener('click', () => {
  if (!confirm('Replace your factory with the starter layout and restart the run?')) return;
  setRunning(false);
  game.reset();
  carry = 0;
  editor.select(null);
  editor.changed();
  editor.fit();
});
speedBtns.forEach((b, i) => b.addEventListener('click', () => setSpeed(SPEEDS[i]!)));
nextBtn.addEventListener('click', () => dialog.close());
// Between shifts the clock stays stopped: change the factory, then start the next shift.
dialog.addEventListener('close', () => {
  board.resetUtilization();
  setRunning(false);
});

document.addEventListener('keydown', e => {
  const t = e.target;
  const typing = t instanceof HTMLInputElement || t instanceof HTMLSelectElement || t instanceof HTMLButtonElement || t instanceof HTMLTextAreaElement;
  if (dialog.open || typing || e.metaKey || e.ctrlKey || e.altKey) return;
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
    persist();
  } else if (resumeOnVisible) setRunning(true);
});
window.addEventListener('pagehide', persist);

// ---------- HUD ----------

const hud = {
  shift: $('hud-shift'),
  clock: $('hud-clock'),
  users: $('t-users'),
  merged: $('t-merged'),
  lead: $('t-lead'),
  tokens: $('t-tokens'),
  attention: $('t-attention'),
  main: $('t-main'),
  backlog: $('t-backlog'),
  blocked: $('t-blocked'),
  incidents: $('t-incidents'),
};

function renderHud(): void {
  const sim = game.sim;
  const c = sim.current;
  hud.shift.textContent = `Shift ${sim.shift + 1}`;
  hud.clock.textContent = `${clock(sim.shiftMinute)} of 09:00-17:00`;
  hud.users.textContent = String(Math.round(sim.users));
  hud.merged.textContent = String(c.merged);
  hud.lead.textContent = c.leadTimes.length ? minutes(shiftLeadTime(c)) : '-';
  hud.tokens.textContent = `$${Math.round(c.tokens)} / $${Math.round(c.budget)}`;
  hud.attention.textContent = `${Math.max(0, sim.attention).toFixed(1)} / ${c.attentionCap.toFixed(0)}`;
  hud.main.textContent = sim.mainRed ? `RED ${minutes(c.redMinutes)}` : `green${c.redMinutes ? `, red ${minutes(c.redMinutes)}` : ''}`;
  hud.main.dataset.state = sim.mainRed ? 'red' : 'green';
  const stale = sim.backlog.reduce((n, i) => n + (sim.t - i.openedAt > DEFAULT_ECONOMY.staleAgeMinutes ? 1 : 0), 0);
  hud.backlog.textContent = stale > 0 ? `${sim.backlog.length} (${stale} stale)` : String(sim.backlog.length);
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
  const everyday = s.usersLost - s.usersLostStale - s.usersLostIncidents;
  const staleAge = minutes(DEFAULT_ECONOMY.staleAgeMinutes);
  $('report-title').textContent = `Shift ${s.shift + 1} report`;
  $('report-body').innerHTML = [
    row('users', String(Math.round(s.usersEnd)), diff(s.usersEnd, s.usersStart)),
    row('gained', `+${s.usersGained.toFixed(1)} from what shipped`),
    row(
      'lost',
      `-${s.usersLost.toFixed(1)}: ${everyday.toFixed(1)} everyday churn, ${s.usersLostStale.toFixed(1)} stale requests (${s.staleEnd} waiting over ${staleAge}), ${s.usersLostIncidents.toFixed(1)} incidents`,
    ),
    row("next shift's budget", `$${Math.round(game.sim.budget)}`),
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
      const closed = game.step();
      board.sample();
      if (closed) {
        carry = 0;
        setRunning(false);
        const reports = game.sim.reports;
        openReport(reports[reports.length - 1]!, reports[reports.length - 2]);
        persist();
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

if (saved && saved.edits.length > 0 && !game.restored) {
  showNotice('Your factory is kept, but the saved run could not be continued because the simulation rules changed. It restarts at shift 1.');
}
editor.fit();
setSpeed(1);
renderPanels();
renderHud();
requestAnimationFrame(frame);
