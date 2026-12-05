/**
 * A run is a dice roll. A ticket goes in, a change comes out, and each of the change's four
 * quality fields is drawn around a mean:
 *
 *   mean   = best, less `fall` for every point of difficulty above the model's reach
 *   spread = spread, scaled by the effort level
 *   field  = mean + spread × (a draw in [-1, 1]), held between 0 and the run's spec clarity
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
import { draw, drawKey, type DrawKey } from './draw';
import { QUALITY, type FailureReport, type Quality, type QualityField } from './item';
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
} as const;

/** The setting every part with a model has: low, medium or high. */
export const EFFORT: SettingRow = { name: 'effort', min: 0, max: 2, step: 1, value: 1, options: ['low', 'medium', 'high'] };

/** Time, tokens and spread, as multiples of the medium level, by effort setting. */
const LEVELS = [
  { time: ROLL.lowTime, tokens: ROLL.lowTokens, spread: ROLL.lowSpread },
  { time: 1, tokens: 1, spread: 1 },
  { time: ROLL.highTime, tokens: ROLL.highTokens, spread: ROLL.highSpread },
] as const;

/** Minutes in work and tokens billed for one item on this row at this effort. A row without a model has one price. */
export function terms(row: PartRow, effort: number): { minutes: number; tokens: number } {
  if (!row.model) return { minutes: row.time, tokens: row.cost };
  const level = LEVELS[effort]!;
  return { minutes: Math.max(1, Math.round(row.time * level.time)), tokens: row.cost * level.tokens };
}

const KEYS = Object.fromEntries(QUALITY.map(field => [field, drawKey(`run.${field}`)])) as Record<QualityField, DrawKey>;

export interface RunOf {
  readonly item: number;
  /** 1 for the first run on an item, and one more for each run after it. */
  readonly attempt: number;
  readonly difficulty: number;
  readonly effort: number;
  /** How much of the work was written down, in [0, 1]. No field of the result may exceed it. */
  readonly clarity: number;
  /** The failure report on the item's previous attempt, if a gate failed it. */
  readonly report?: FailureReport | null;
}

export function roll(seed: number, model: ModelRow, run: RunOf): Quality {
  const mean = ROLL.best - ROLL.fall * Math.max(0, run.difficulty - model.reach);
  const spread = ROLL.spread * LEVELS[run.effort]!.spread;
  const cap = Math.min(1, run.clarity);
  const report = run.report?.attempt === run.attempt - 1 ? run.report : null;
  const out = {} as Record<QualityField, number>;
  for (const field of QUALITY) {
    const lift = report?.fields.includes(field) ? ROLL.reportLift * report.precision : 0;
    const u = draw(seed, KEYS[field], run.item, run.attempt);
    out[field] = Math.min(cap, Math.max(0, mean + lift + (2 * u - 1) * spread));
  }
  return out;
}
