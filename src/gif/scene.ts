/**
 * One shift of a scenario, drawn by the real board, as an animated-flow-gif scene: a shift at the
 * game's 16x, then its report card. Rendered by `bun run gif`; window.DARK_FACTORY_GIF picks the
 * scenario and the shift.
 *
 * frame(i) is deterministic whatever order it is called in: asking for an earlier frame replays
 * the shift from 09:00.
 */
import { TUNING } from '../sim/model';
import { clock, minutes, shiftLeadTime, topWaits } from '../sim/report';
import { SCENARIOS, describeKnobs, simAtShift, type Scenario, type ScenarioName } from '../sim/scenario';
import type { ShiftStats, Sim } from '../sim/sim';
import { Board, CAPS, CLASS_COLORS, COLORS, H, MONO, W } from '../web/board';

declare global {
  interface Window {
    DARK_FACTORY_GIF?: { scenario: ScenarioName; shift: number };
    scene: unknown;
  }
}

const FPS = 20;
const SPEED = 16;
/** One shift at the game's 16x: 180 s of play time / 16. */
const RUN_FRAMES = Math.round(11.25 * FPS);
const HOLD_FRAMES = Math.round(2 * FPS);
const FRAMES = RUN_FRAMES + HOLD_FRAMES;

const FONTS = [`11px ${MONO}`, `600 16px ${MONO}`, `600 13px ${MONO}`, `11px ${CAPS}`, `12px ${CAPS}`];
const GLYPHS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789 \u00b7:.,-+/$()?#%';

const request = window.DARK_FACTORY_GIF;
if (!request || !Object.hasOwn(SCENARIOS, request.scenario)) {
  throw new Error(`window.DARK_FACTORY_GIF.scenario must be one of ${Object.keys(SCENARIOS).join(', ')}, got ${JSON.stringify(request)}`);
}
const scenario: Scenario = SCENARIOS[request.scenario];
const shift = request.shift;
if (!Number.isInteger(shift) || shift < 0 || shift >= scenario.shifts.length) {
  throw new RangeError(`shift ${shift} is outside ${request.scenario}'s ${scenario.shifts.length} shifts`);
}
const title = scenario.shifts[shift]!.title;

const stage = document.getElementById('stage');
if (!(stage instanceof HTMLCanvasElement)) throw new Error('#stage canvas missing');
const canvas: HTMLCanvasElement = stage;

let sim: Sim;
let board: Board;
let knobLines: [string, string, string];
/** Frames drawn so far, and minutes simulated so far. */
let cursor = 0;
let ticks = 0;

/** The shift from 09:00. Draws once so work already in the factory sits in its slots at frame 0. */
function restart(): void {
  sim = simAtShift(scenario, shift);
  board = new Board(canvas, sim);
  board.draw(10, SPEED);
  knobLines = describeKnobs(sim.config);
  cursor = 0;
  ticks = 0;
}

// ---------- overlay ----------

function drawOverlay(ctx: CanvasRenderingContext2D, stats: ShiftStats, report: boolean): void {
  ctx.save();
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';

  ctx.font = `12px ${CAPS}`;
  ctx.fillStyle = COLORS.accent;
  ctx.fillText(`SHIFT ${shift + 1} \u00b7 ${clock(ticks)}`, 12, 20);
  ctx.font = `11px ${MONO}`;
  ctx.fillStyle = COLORS.ink;
  ctx.fillText(title, 12, 38);

  ctx.fillStyle = COLORS.muted;
  knobLines.forEach((line, k) => ctx.fillText(line, 12, 406 + k * 18));

  const tiles: [label: string, value: string, color: string][] = [
    ['MERGED TODAY', String(stats.merged), COLORS.ink],
    ['LEAD TIME', stats.leadTimes.length ? minutes(shiftLeadTime(stats)) : '-', COLORS.ink],
    ['TOKENS', `$${Math.round(stats.tokens)} / $${Math.round(stats.budget)}`, COLORS.ink],
    ['MAIN RED', minutes(stats.redMinutes), stats.redMinutes > 0 ? COLORS.red : COLORS.green],
    ['INCIDENTS', String(stats.incidents), stats.incidents > 0 ? COLORS.red : COLORS.ink],
    ['SATISFACTION', '?', COLORS.amber],
  ];
  tiles.forEach(([label, value, color], k) => {
    const x = 412 + k * 116;
    const y = 390;
    ctx.fillStyle = COLORS.panel;
    ctx.fillRect(x, y, 112, 66);
    ctx.strokeStyle = 'rgba(0,240,255,0.28)';
    ctx.lineWidth = 1;
    ctx.strokeRect(x + 0.5, y + 0.5, 111, 65);
    ctx.font = `11px ${CAPS}`;
    ctx.fillStyle = COLORS.muted;
    ctx.fillText(label, x + 8, y + 20);
    ctx.font = `600 13px ${MONO}`;
    ctx.fillStyle = color;
    ctx.fillText(value, x + 8, y + 46);
  });

  if (report) drawReport(ctx, stats, sim.reports[shift - 1]);
  ctx.restore();
}

function drawReport(ctx: CanvasRenderingContext2D, s: ShiftStats, prev: ShiftStats | undefined): void {
  const change = prev && prev.merged !== s.merged ? ` (${s.merged > prev.merged ? '+' : '-'}${Math.abs(s.merged - prev.merged)} vs last shift)` : '';
  const wait = topWaits(s, 1)[0];
  const rows: [string, string][] = [
    ['merged', `${s.merged}${change}`],
    ['median lead time', s.leadTimes.length ? minutes(shiftLeadTime(s)) : '-'],
    ['main red', minutes(s.redMinutes)],
    ['tokens', `$${Math.round(s.tokens)} of $${Math.round(s.budget)}`],
    ['attention', `${s.attentionSpent.toFixed(1)} of ${s.attentionCap.toFixed(0)}`],
    ['incidents', String(s.incidents)],
    ['backlog at close', String(s.backlogEnd)],
    ['waited most on', wait ? `${wait[0]} ${minutes(wait[1])}` : '-'],
    ['caught by gates', `checks ${s.catches.checks}, ci ${s.catches.ci}, review ${s.catches.review}, human ${s.catches.human}`],
    ['satisfaction', '?'],
  ];
  ctx.fillStyle = COLORS.panel;
  ctx.fillRect(320, 84, 480, 262);
  ctx.strokeStyle = COLORS.accent;
  ctx.lineWidth = 1;
  ctx.strokeRect(320.5, 84.5, 479, 261);
  ctx.font = `12px ${CAPS}`;
  ctx.fillStyle = COLORS.accent;
  ctx.fillText(`SHIFT ${s.shift + 1} REPORT`, 340, 114);
  ctx.font = `11px ${MONO}`;
  rows.forEach(([label, value], k) => {
    const y = 146 + k * 20;
    ctx.fillStyle = COLORS.muted;
    ctx.fillText(label, 340, y);
    ctx.fillStyle = COLORS.ink;
    ctx.fillText(value, 520, y);
  });
}

// ---------- scene ----------

let dry: ShiftStats | null = null;
const stats: Record<string, unknown> = {};

window.scene = {
  meta: {
    width: W,
    height: H,
    fps: FPS,
    frames: FRAMES,
    fonts: FONTS,
    keyColors: [...new Set([...Object.values(COLORS), ...Object.values(CLASS_COLORS)])],
  },
  stats,
  ready: (async () => {
    await Promise.all(FONTS.map(f => document.fonts.load(f, GLYPHS)));
    dry = simAtShift(scenario, shift).runShift();
    Object.assign(stats, {
      scenario: request.scenario,
      shift: shift + 1,
      merged: dry.merged,
      incidents: dry.incidents,
      redMinutes: dry.redMinutes,
      tokens: Math.round(dry.tokens),
    });
    restart();
  })(),
  problems: (): string[] => (dry && dry.merged === 0 ? ['nothing merges in this shift'] : []),
  frame(i: number): string {
    if (i < cursor) restart();
    for (; cursor <= i; cursor++) {
      const want = Math.min(TUNING.shiftMinutes, Math.floor((cursor * TUNING.shiftMinutes) / RUN_FRAMES));
      while (ticks < want) {
        sim.step();
        ticks++;
      }
      board.draw(1 / FPS, SPEED);
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('canvas 2d unavailable');
    drawOverlay(ctx, sim.reports[shift] ?? sim.current, i >= RUN_FRAMES);
    return canvas.toDataURL('image/png');
  },
};
