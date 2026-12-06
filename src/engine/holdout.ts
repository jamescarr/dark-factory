/**
 * The setting of a gate whose checks the player writes and the worker's run never sees: a run
 * cannot remove them, so the removed-check flag never applies to its lens. Its catch rates start at
 * the row's and rise by the row's `perScenario` for each scenario written, one `write scenario` act
 * at a time. The setting's top is the cap.
 */
import { QUALITY, type Quality, type QualityField } from './item';
import type { PartRow, SettingRow } from './part';

export const SCENARIOS: SettingRow = { name: 'scenarios', min: 0, max: 10, step: 1, value: 0, act: 'write scenario' };

/** The catch rates of `row` with the scenarios written in `settings`; the row's own when it takes none. */
export function ratesOf(row: PartRow, settings: Readonly<Record<string, number>>): Quality {
  const written = settings[SCENARIOS.name] ?? 0;
  if (written === 0) return row.catchRates;
  const out = {} as Record<QualityField, number>;
  for (const field of QUALITY) out[field] = Math.min(1, row.catchRates[field] + row.perScenario[field] * written);
  return out;
}
