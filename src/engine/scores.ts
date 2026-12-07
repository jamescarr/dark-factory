/**
 * The run's scores: longest run of dark days (days a release went live and the player did no act),
 * months of runway, margin, token spend per revenue dollar and scale tier reached. They are
 * readings, and `scoreLine` is the summary line before `digest:`. There is no win state: a score
 * says how the run went, and the run ends only when cash goes below zero.
 */
import { longestDarkRun } from './hand';
import type { Reading } from './readings';
import { SCALE_TIERS, tierReached } from './scale-tier';
import { reported, type Group } from './sight';
import type { World } from './world';

/** What the system called `system` reads for `key`, or `none` when the factory has no such system or reading. */
function systemReading(world: World, system: string, key: string): number | string {
  const index = world.rules.systems.findIndex(s => s.name === system);
  if (index < 0) return 'none';
  const own = world.rules.systems[index]!.readings?.(world, world.state[index]) ?? [];
  return own.find(reading => reading.key === key)?.value ?? 'none';
}

/** Margin as a share of revenue left after every cost, or null while there is no revenue. */
export function marginOf(world: World): number | null {
  const { cost, revenue } = world.money;
  return revenue > 0 ? (revenue - cost) / revenue : null;
}

/** The highest scale tier the run has reached, from the most subscribers it has had; 0 before the first. */
export function scaleTierOf(world: World): number {
  const most = systemReading(world, 'market', 'most subscribers');
  return typeof most === 'number' ? tierReached(most) : 0;
}

export function scores(world: World): Reading[] {
  const { cost, revenue, tokens } = world.money;
  const earned = revenue > 0;
  const margin = marginOf(world);
  const tier = scaleTierOf(world);
  return [
    { key: 'longest run of dark days', value: longestDarkRun(world) },
    { key: 'months of runway', value: systemReading(world, 'ledger', 'runway') },
    { key: 'margin', value: margin === null ? 'none' : `${Math.round(margin * 100)}%` },
    { key: 'token spend per revenue dollar', value: earned ? Math.round((tokens / revenue) * 100) / 100 : 'none' },
    { key: 'scale tier reached', value: tier === 0 ? 'none' : `tier ${tier} of ${SCALE_TIERS.length}` },
  ];
}

/** The groups a score is computed from; it is seen only while a placed sensor reports every one of them. A score of none needs no sensor: it is the player's own days. */
const NEEDS: Readonly<Record<string, readonly Group[]>> = {
  'longest run of dark days': [],
  'months of runway': ['spend'],
  'margin': ['market', 'spend'],
  'token spend per revenue dollar': ['market', 'spend'],
  'scale tier reached': ['market'],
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
