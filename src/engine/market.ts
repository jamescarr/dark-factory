/**
 * The market's rows and the arithmetic on them. A segment is a row: how many people it holds, the
 * needs it has with what each is worth to it, the monthly price it bears, its patience for defects
 * and its appetite, how many new features it takes up in a month. Needs are numbers, `0` to
 * `NEEDS - 1`; which a segment has is hidden and no reading returns it. A feature is what a merged
 * change adds to the product: the need it answers, how well it fits, its quality and what it costs
 * to keep. `systems/market.ts` runs the funnel on these.
 */
import type { SettingRow } from './part';

/** How many needs exist. Some may sit on no segment's list. */
export const NEEDS = 8;

/**
 * How much a need can take in: a feature built from a request answers a slice of it, as large as
 * the request was truly worth, and the slices add up to this much before the need is fully
 * answered. A feature built from no request answers it in full.
 */
export const BREADTH = 3;

/** The price of one subscription per month, in dollars. The player sets it with the `price` input. */
export const PRICE: SettingRow = { name: 'price', min: 0, max: 1000, step: 1, value: 20 };

export interface SegmentNeed {
  readonly need: number;
  /** What answering this need is worth to the segment, in (0, 1]. */
  readonly value: number;
  /** A minimum need must be answered before anyone in the segment signs up. */
  readonly minimum: boolean;
}

/**
 * What a segment is promised. Outage minutes in a month past `minutes` bill a penalty to cash: each
 * minute past it refunds `refundPerMinute` of one month's bill to every subscriber of the segment,
 * up to the whole bill.
 */
export interface Sla {
  /** Outage minutes a month that the segment accepts. */
  readonly minutes: number;
  /** The share of a month's bill refunded for each outage minute past `minutes`, in (0, 1]. */
  readonly refundPerMinute: number;
}

export interface SegmentRow {
  readonly name: string;
  /** People in the segment. Growth stops here. */
  readonly size: number;
  readonly needs: readonly SegmentNeed[];
  /** The monthly price the segment bears; a higher price converts fewer. */
  readonly price: number;
  /** How many defects it forgives, in [0, 1]. */
  readonly patience: number;
  /**
   * How many new features answering one of its needs it takes up in a month, a whole number of at
   * least 1. A feature past that waits for the next month and brings the segment no users until it
   * is taken up, though it costs upkeep from the day it ships.
   */
  readonly appetite: number;
  /** A promise of uptime; a segment without one forgives any outage. */
  readonly sla?: Sla;
}

export interface Feature {
  /** The change it came from. */
  readonly id: number;
  /** The need it answers, if any. */
  readonly need: number | undefined;
  /** How well it answers it, in [0, 1]. */
  readonly fit: number;
  /**
   * What the request it was built from is worth now, in (0, 1]; absent when it was built from none.
   * It starts as what the request was truly worth less what waiting cost it, and fades more slowly
   * once the feature ships. It sets how much of its need the feature answers: a request worth
   * little answers a thin slice however well it is built, and the slices of the features answering
   * one need add up (see `BREADTH`). A feature with no value answers its need in full, as well as
   * it fits.
   */
  readonly value?: number;
  /** In [0, 1]; what is missing is defects. */
  readonly quality: number;
  /** Dollars per month while the feature stays in the product. */
  readonly upkeep: number;
}

/** Throws when a row cannot be played. Run once for every row when the market is made. */
export function checkSegment(row: SegmentRow): void {
  const bad = (why: string): never => {
    throw new Error(`segment ${row.name}: ${why}`);
  };
  if (!Number.isInteger(row.size) || row.size < 0) bad('size is a whole number of at least 0');
  if (!(row.price > 0) || !Number.isFinite(row.price)) bad('price is above 0');
  if (!(row.patience >= 0 && row.patience <= 1)) bad('patience is in 0 to 1');
  if (!Number.isInteger(row.appetite) || row.appetite < 1) bad('appetite is a whole number of at least 1');
  if (row.sla !== undefined) {
    if (!(row.sla.minutes >= 0) || !Number.isFinite(row.sla.minutes)) bad('sla minutes is a number of at least 0');
    if (!(row.sla.refundPerMinute > 0 && row.sla.refundPerMinute <= 1)) bad('sla refund per minute is above 0 and at most 1');
  }
  const seen = new Set<number>();
  for (const { need, value } of row.needs) {
    if (!Number.isInteger(need) || need < 0 || need >= NEEDS) bad(`need ${need} is a whole number from 0 to ${NEEDS - 1}`);
    if (seen.has(need)) bad(`need ${need} is listed twice`);
    seen.add(need);
    if (!(value > 0 && value <= 1)) bad(`need ${need} is worth a value in above 0 to 1`);
  }
  if (!row.needs.some(n => n.minimum)) bad('a segment has at least one minimum need');
}

/**
 * How well the product serves the segment, in [0, 1]. Zero until every minimum need has a feature
 * that fits it at all; then the value-weighted share of the segment's needs answered. A need is
 * answered as well as the best feature built from no request fits it, or as far as the slices add
 * up of the features built from requests (each is its fit times its value, out of `BREADTH`),
 * whichever is more.
 */
export function fitOf(row: SegmentRow, features: readonly Feature[]): number {
  const best = new Map<number, number>();
  const slices = new Map<number, number>();
  for (const f of features) {
    if (f.need === undefined) continue;
    if (f.value === undefined) best.set(f.need, Math.max(best.get(f.need) ?? 0, f.fit));
    else slices.set(f.need, (slices.get(f.need) ?? 0) + f.fit * f.value);
  }
  const answered = (need: number): number => Math.max(best.get(need) ?? 0, Math.min(1, (slices.get(need) ?? 0) / BREADTH));
  if (row.needs.some(n => n.minimum && !(answered(n.need) > 0))) return 0;
  let got = 0;
  let all = 0;
  for (const n of row.needs) {
    got += n.value * answered(n.need);
    all += n.value;
  }
  return got / all;
}

/** The defects the segment meets: the mean of what is missing from the quality of features that answer its needs. */
export function defectsOf(row: SegmentRow, features: readonly Feature[]): number {
  let sum = 0;
  let count = 0;
  for (const f of features) {
    if (f.need === undefined || !row.needs.some(n => n.need === f.need)) continue;
    sum += 1 - f.quality;
    count += 1;
  }
  return count === 0 ? 0 : sum / count;
}

/**
 * How new what shipped since a launch is to the segment, in [0, 1]: the value-weighted share of its
 * needs that `now` answers better than `before` did. Both give the best fit, in [0, 1], the product had for each
 * need, `0` to `NEEDS - 1`, and `0` for a need nothing answers. Nothing is new when nothing answers
 * a need better than it was answered; the first launch compares with nothing.
 */
export function noveltyOf(row: SegmentRow, before: readonly number[], now: readonly number[]): number {
  let got = 0;
  let all = 0;
  for (const n of row.needs) {
    got += n.value * Math.max(0, (now[n.need] ?? 0) - (before[n.need] ?? 0));
    all += n.value;
  }
  return got / all;
}

/** The best fit, in [0, 1], the features have for each need, indexed `0` to `NEEDS - 1`; `0` for a need no feature answers. */
export function bestFits(features: readonly Feature[]): number[] {
  const best = new Array<number>(NEEDS).fill(0);
  for (const f of features) if (f.need !== undefined) best[f.need] = Math.max(best[f.need]!, f.fit);
  return best;
}
