/**
 * The run's scores: longest run of dark days (days a release went live and the player did no act),
 * months of runway, margin and token spend per revenue
 * dollar. They are readings, and `scoreLine` is the summary line before `digest:`. There is no win
 * state: a score says how the run went, and the run ends only when cash goes below zero.
 */
import { longestDarkRun } from './hand';
import type { Reading } from './readings';
import { reported, type Group } from './sight';
import type { World } from './world';

/** Months of runway as the ledger reads it, or `none` when the factory has no ledger. */
function monthsOfRunway(world: World): number | string {
  const index = world.rules.systems.findIndex(system => system.name === 'ledger');
  if (index < 0) return 'none';
  const own = world.rules.systems[index]!.readings?.(world, world.state[index]) ?? [];
  return own.find(reading => reading.key === 'runway')?.value ?? 'none';
}

export function scores(world: World): Reading[] {
  const { cost, revenue, tokens } = world.money;
  const earned = revenue > 0;
  return [
    { key: 'longest run of dark days', value: longestDarkRun(world) },
    { key: 'months of runway', value: monthsOfRunway(world) },
    { key: 'margin', value: earned ? `${Math.round(((revenue - cost) / revenue) * 100)}%` : 'none' },
    { key: 'token spend per revenue dollar', value: earned ? Math.round((tokens / revenue) * 100) / 100 : 'none' },
  ];
}

/** The groups a score is computed from; it is seen only while a placed sensor reports every one of them. A score of none needs no sensor: it is the player's own days. */
const NEEDS: Readonly<Record<string, readonly Group[]>> = {
  'longest run of dark days': [],
  'months of runway': ['spend'],
  'margin': ['market', 'spend'],
  'token spend per revenue dollar': ['market', 'spend'],
};

/** The scores the player may see: each one whose groups a placed sensor reports. */
export function seenScores(world: World): Reading[] {
  const groups = reported(world);
  return scores(world).filter(score => (NEEDS[score.key] ?? []).every(group => groups.has(group)));
}

/** The scores as one summary line: `score: <key> <value>, ...`, in the order `scores` lists them. `seen` lists only the ones the player may see. */
export function scoreLine(world: World, seen = false): string {
  return `score: ${(seen ? seenScores(world) : scores(world)).map(score => `${score.key} ${score.value}`).join(', ')}`;
}
