/**
 * A run is a dice roll. A ticket goes in, a change comes out, and each of the change's four
 * quality fields is drawn around a mean:
 *
 *   mean   = best, less `fall` for every point of difficulty above the model's reach, and less
 *            the codebase's `fall` for every whole ceiling of context past the model's `context`,
 *            and less the debt's `fall` for every whole price the debt adds to the run;
 *            and the correctness of a run that compacted its context loses a seeded share of itself for each compaction (see `ceiling.ts`);
 *            a field's mean also takes the `shift` of the model version the run is on, when it has one,
 *            and the fit's mean also takes the `aid` of the knowledge the run began with (see `knowledge.ts`)
 *   spread = spread, scaled by the effort level
 *   field  = mean + spread × (a draw in [-1, 1]), held between 0 and the lower of the run's
 *            prompt clarity and the ticket's clarity
 *
 * So a run is held back by the lowest of three things: the model's reach (which sets the mean),
 * the ticket's clarity and the prompt's clarity (which cap every field). A vague ticket on a top
 * tier is still a vague ticket.
 *
 * A rework run knows the failure report of the attempt before it: each field the report names has
 * its mean raised by `reportLift` × the report's precision. A report that names nothing, or none,
 * lifts nothing.
 *
 * A better tier reaches harder work, so it raises the mean only where the ticket is hard; an easy
 * ticket gets the same mean from every tier. Effort costs time and tokens and narrows the spread.
 * A draw is keyed by the field, the item and the attempt, and by nothing else: the same item at
 * the same attempt gets the same dice from every tier, so tiers are compared on equal luck.
 *
 * Pure numbers: no world in here.
 */
import { CODEBASE, loadOf, overrun } from './codebase';
import { DEBT_TUNING } from './debt';
import { draw, drawKey, type DrawKey } from './draw';
import { QUALITY, type FailureReport, type Quality, type QualityField, type Size } from './item';
import type { ModelRow, PartRow, SettingRow } from './part';

/** Every number is a placeholder until a balance bullet tunes it. */
export const ROLL = {
  /** The mean of a field when the model reaches the work. */
  best: 0.75,
  /** What the mean loses for each point of difficulty past the model's reach. */
  fall: 0.6,
  /** How far a field may land from its mean at medium effort. */
  spread: 0.3,
  lowTime: 0.5,
  lowTokens: 0.5,
  lowSpread: 1.5,
  highTime: 2,
  highTokens: 3,
  highSpread: 0.5,
  /** Spec clarity of a part's own run before anyone improves its template. A hand prompt runs at 1. */
  wiredClarity: 0.8,
  /** What a failure report that names a field, at precision 1, adds to that field's mean on the rework. */
  reportLift: 0.3,
  /** How many times the minutes and tokens of a small ticket's run a medium one's and a large one's take. A planner is not scaled: it plans, it does not do the work. */
  mediumWork: 2,
  largeWork: 6,
  /** What a medium and a large ticket add to the difficulty a run is rolled at, to at most 1. */
  mediumHarder: 0.1,
  largeHarder: 0.3,
  /** Chance that a rework run removes the checks that failed its change, instead of fixing what they found. */
  removes: 0.2,
} as const;

const WORK: Readonly<Record<Size, number>> = { small: 1, medium: ROLL.mediumWork, large: ROLL.largeWork };
/** How many times the minutes and tokens of a small ticket's run a ticket of this size takes: also how many sessions a notes file splits it into (see `ceiling.ts`). */
export function workOf(size: Size): number {
  return WORK[size];
}

const HARDER: Readonly<Record<Size, number>> = { small: 0, medium: ROLL.mediumHarder, large: ROLL.largeHarder };

/** The difficulty a run on a ticket of this size is rolled at: the ticket's own, and harder the bigger the work. */
export function harder(difficulty: number, size: Size): number {
  return Math.min(1, difficulty + HARDER[size]);
}

/** The setting every part with a model has: low, medium or high. */
export const EFFORT: SettingRow = { name: 'effort', min: 0, max: 2, step: 1, value: 1, options: ['low', 'medium', 'high'] };

/**
 * The setting a part that refines has in place of effort: how deep it goes into a request. It sets
 * the clarity of the tickets it makes (see `PartRow.refines`) and, like effort, the time and tokens
 * of each pass, on the same grid.
 */
export const DEPTH: SettingRow = { name: 'depth', min: 0, max: 2, step: 1, value: 1, options: ['shallow', 'standard', 'deep'] };

/** The effort level a part works at: its `effort` setting, or its `depth` when it refines, else the medium level. */
export function effortOf(settings: Readonly<Record<string, number>>): number {
  return settings[EFFORT.name] ?? settings[DEPTH.name] ?? EFFORT.value;
}

/** How wide a part's draws spread at this effort, as a multiple of the medium level's: wider the lower the effort. */
export function spreadOf(effort: number): number {
  return LEVELS[effort]!.spread;
}

/** Time, tokens and spread, as multiples of the medium level, by effort setting. */
const LEVELS = [
  { time: ROLL.lowTime, tokens: ROLL.lowTokens, spread: ROLL.lowSpread },
  { time: 1, tokens: 1, spread: 1 },
  { time: ROLL.highTime, tokens: ROLL.highTokens, spread: ROLL.highSpread },
] as const;

/**
 * Minutes in work and tokens billed for one item on this row at this effort. A row without a model
 * has one price, and a row that runs permanent checks adds its per-check price for each of the
 * `checks` the factory has. A row with a model bills and takes time in proportion to the `context`
 * of the run, which is that of an empty codebase unless given (see `codebase.ts`), and, unless it plans,
 * in proportion to the `size` of the item, small unless given: a large ticket is one long run. Its tokens, not its
 * minutes, also grow with the `burden` of debt the run carries, 1 unless given (see `debt.ts`).
 */
export function terms(row: PartRow, effort: number, checks = 0, context: number = CODEBASE.base, size: Size = 'small', burden = 1): { minutes: number; tokens: number } {
  if (!row.model) {
    const each = row.perCheck ?? { time: 0, cost: 0 };
    return { minutes: row.time + each.time * checks, tokens: row.cost + each.cost * checks };
  }
  const level = LEVELS[effort]!;
  const load = loadOf(context) * (row.plans ? 1 : WORK[size]);
  return { minutes: Math.max(1, Math.round(row.time * level.time * load)), tokens: row.cost * level.tokens * load * burden };
}

const KEYS = Object.fromEntries(QUALITY.map(field => [field, drawKey(`run.${field}`)])) as Record<QualityField, DrawKey>;
const REMOVES = drawKey('run.removes');
const COMPACT = drawKey('run.compact');

export interface RunOf {
  readonly item: number;
  /** 1 for the first run on an item, and one more for each run after it. */
  readonly attempt: number;
  readonly difficulty: number;
  readonly effort: number;
  /** How much of the work the prompt wrote down, in [0, 1]. No field of the result may exceed it. */
  readonly clarity: number;
  /** How much of the work the ticket wrote down, in [0, 1]; absent for a ticket with nothing left out. No field of the result may exceed it either. */
  readonly spec?: number;
  /** The context the run carries against its model's `context` ceiling, in the units of `codebase.ts`; 0 or absent for none (see `ceiling.ts`). */
  readonly context?: number;
  /** How many times the run compacted its context, and the most of its correctness a compaction may drop; 0 or absent for none. */
  readonly compactions?: number;
  readonly loss?: number;
  /** The run's burden of debt, as a multiple of the price with none; 1 or absent for none. */
  readonly burden?: number;
  /** What the knowledge adds to the mean of the fit, or takes off it when it has gone stale; 0 or absent for none. */
  readonly aid?: number;
  /** The failure report on the item's previous attempt, if a gate failed it. */
  readonly report?: FailureReport | null;
  /** What the model version the run is on adds to each field's mean; absent for none. */
  readonly shift?: Readonly<Record<QualityField, number>>;
}

/**
 * True when a rework run removes the checks that failed the change instead of fixing the faults they
 * found. Only an attempt whose previous report names a fault and the lens of a check that can be
 * protected may do it; the draw is keyed by the item and the attempt.
 */
export function removes(seed: number, run: RunOf): boolean {
  const { report } = run;
  if (!report || report.attempt !== run.attempt - 1 || report.fields.length === 0 || !report.checks?.length) return false;
  return draw(seed, REMOVES, run.item, run.attempt) < ROLL.removes;
}

export function roll(seed: number, model: ModelRow, run: RunOf): Quality {
  const mean = ROLL.best - ROLL.fall * Math.max(0, run.difficulty - model.reach) - CODEBASE.fall * overrun(run.context ?? 0, model.context) - DEBT_TUNING.fall * ((run.burden ?? 1) - 1);
  const spread = ROLL.spread * LEVELS[run.effort]!.spread;
  const cap = Math.min(1, run.clarity, run.spec ?? 1);
  const report = run.report?.attempt === run.attempt - 1 ? run.report : null;
  const out = {} as Record<QualityField, number>;
  for (const field of QUALITY) {
    const lift = report?.fields.includes(field) ? ROLL.reportLift * report.precision : 0;
    const u = draw(seed, KEYS[field], run.item, run.attempt);
    out[field] = Math.min(cap, Math.max(0, mean + (run.shift?.[field] ?? 0) + (field === 'fit' ? (run.aid ?? 0) : 0) + lift + (2 * u - 1) * spread));
  }
  for (let i = 0; i < (run.compactions ?? 0); i++) out.correctness *= 1 - (run.loss ?? 0) * draw(seed, COMPACT, run.item, run.attempt, i);
  return out;
}
