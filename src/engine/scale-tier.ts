/**
 * The scale tiers: one table of the subscriber counts at which a run counts as having reached a tier.
 * `scale tier reached` is a score (see `scores.ts`) and the sweep prints it. A tier is reached for
 * good: the count it is read against is the most subscribers the run ever had, so losing users
 * never takes a tier back. Placeholder numbers until the balance bullet.
 */
export interface ScaleTier {
  /** The tier's number, from 1. */
  readonly tier: number;
  /** The most subscribers the run has had from which the tier is reached. */
  readonly from: number;
}

export const SCALE_TIERS: readonly ScaleTier[] = [
  { tier: 1, from: 1 },
  { tier: 2, from: 100 },
  { tier: 3, from: 500 },
  { tier: 4, from: 2000 },
  { tier: 5, from: 10000 },
];

/** The highest tier `subscribers` reaches, or 0 below the first. */
export function tierReached(subscribers: number): number {
  let reached = 0;
  for (const { tier, from } of SCALE_TIERS) if (subscribers >= from) reached = tier;
  return reached;
}
