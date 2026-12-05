/**
 * What a part that deploys is set with. `fires` picks when it ships what waits in its queue: only when the
 * player does the `deploy` act, as soon as a change waits, or every `every` minutes. `strategy` picks how
 * the release reaches the users.
 */
import type { SettingRow } from './part';

export const TRIGGERS = ['by hand', 'on merge', 'on a schedule'] as const;
export type Trigger = (typeof TRIGGERS)[number];

export const FIRES: SettingRow = { name: 'fires', min: 0, max: TRIGGERS.length - 1, step: 1, value: 0, options: TRIGGERS };

/** Minutes between deploys under `on a schedule`; a day by default. */
export const EVERY: SettingRow = { name: 'every', min: 60, max: 43200, step: 60, value: 1440 };

/**
 * How a release reaches the users, one row each. `share` is the share of the users an incident the
 * release carried harms until it is mitigated: all at once reaches everyone, a canary a fraction
 * first, and blue-green leaves the old release live so nobody is harmed. `mitigate` is what is left of
 * the mitigate stage's time for such an incident. `rent` is billed per month on top of the part's own.
 * Placeholder numbers until the balance bullet.
 */
export interface StrategyRow {
  readonly name: string;
  readonly share: number;
  readonly mitigate: number;
  readonly rent: number;
}

export const STRATEGIES: readonly StrategyRow[] = [
  { name: 'all at once', share: 1, mitigate: 1, rent: 0 },
  { name: 'canary', share: 0.1, mitigate: 0.5, rent: 30 },
  { name: 'blue-green', share: 0, mitigate: 0.02, rent: 90 },
];

export const STRATEGY: SettingRow = {
  name: 'strategy',
  min: 0,
  max: STRATEGIES.length - 1,
  step: 1,
  value: 0,
  options: STRATEGIES.map(s => s.name),
};

/** The strategy at `index`; all at once for an index that names none. */
export function strategyOf(index: number | undefined): StrategyRow {
  return STRATEGIES[index ?? 0] ?? STRATEGIES[0]!;
}

/** The strategy table as one flat table of numbers, for the save revision. */
export const STRATEGY_TUNING: Readonly<Record<string, number>> = Object.fromEntries(
  STRATEGIES.flatMap(s => [
    [`strategy.${s.name}.share`, s.share],
    [`strategy.${s.name}.mitigate`, s.mitigate],
    [`strategy.${s.name}.rent`, s.rent],
  ]),
);
