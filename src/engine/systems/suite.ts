/**
 * The test suite as a whole: what it says it catches and what it really catches. Each check a run
 * removes from a gate is counted against that gate's lens (see `drift.ts`). `coverage` is the
 * suite's nominal figure, from the rows and the scenarios written, and never falls when checks
 * are removed. For each lens with a gate placed, `real catch rate, <lens>` is the best placed
 * gate's catch rates worn by the checks removed from that lens. Both are the mean of the four
 * quality fields, as whole percents. Reading only; this system draws nothing and changes nothing
 * in the run.
 *
 * Placeholder numbers until the balance bullet.
 */
import { average, DRIFT, worn, type SuiteState } from '../drift';
import { ratesOf } from '../holdout';
import type { Reading } from '../readings';
import type { System } from '../system';

export const suite: System<SuiteState> = {
  name: 'suite',
  tuning: DRIFT,
  init: () => ({ removed: new Map() }),
  on(_world, state, event) {
    switch (event.kind) {
      case 'item':
        if (event.data.op === 'check removed') state.removed.set(event.data.lens as string, (state.removed.get(event.data.lens as string) ?? 0) + 1);
    }
  },
  readings(world, state) {
    // The best gate placed on each lens: its nominal figure and its real one.
    const lenses = new Map<string, { nominal: number; real: number }>();
    for (const station of world.stations.values()) {
      const { row } = station;
      if (row.role !== 'gate' || row.lens === null || row.screens !== null || row.seesConflicts) continue;
      const rates = ratesOf(row, station.settings);
      const best = lenses.get(row.lens) ?? { nominal: 0, real: 0 };
      best.nominal = Math.max(best.nominal, average(rates));
      best.real = Math.max(best.real, average(worn(rates, state.removed.get(row.lens) ?? 0)));
      lenses.set(row.lens, best);
    }
    if (lenses.size === 0) return [];
    const sorted = [...lenses].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    const out: Reading[] = [{ key: 'coverage', value: Math.round((100 * sorted.reduce((sum, [, figure]) => sum + figure.nominal, 0)) / sorted.length) }];
    for (const [lens, figure] of sorted) out.push({ key: `real catch rate, ${lens}`, value: Math.round(100 * figure.real) });
    return out;
  },
};
