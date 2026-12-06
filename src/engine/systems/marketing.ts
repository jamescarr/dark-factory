/**
 * Marketing, the money and the risk. Each day the player's budget and its tier's writing bill a
 * thirtieth of a month on the `marketing` account through `cost`, so the ledger bills it as it bills
 * any other cost. A month in which marketing was paid for has one seeded draw, keyed by the month: if
 * it falls under the chance of the tier writing the work, that month's work did the brand harm, and
 * a `marketing` event with `op: 'misstep'` says so; the reputation system hears it. The draw is the
 * same for every tier and only the chance differs, so a better tier never has more missteps than a
 * worse one on the same seed. What the spend buys is worked out by `systems/market.ts`.
 *
 * Placeholder numbers until the balance bullet. Money is in dollars.
 */
import { CLOCK, minuteOfDay } from '../clock';
import { draw, drawKey } from '../draw';
import { checkWriter, monthlySpend, writerOf, WRITERS } from '../marketing';
import { cost } from '../money';
import type { System } from '../system';
import { emit } from '../world';

const MISSTEP = drawKey('marketing.misstep');

const DAYS = CLOCK.daysPerMonth;
const MONTH_MINUTES = DAYS * CLOCK.minutesPerDay;

interface Spending {
  /** Dollars billed on marketing so far. */
  spent: number;
  /** Months whose work did the brand harm. */
  missteps: number;
  /** True once marketing was billed this month. */
  worked: boolean;
}

function tuningOf(): Record<string, number> {
  const flat: Record<string, number> = {};
  for (const row of WRITERS) {
    flat[`${row.name}.writing`] = row.writing;
    flat[`${row.name}.pull`] = row.pull;
    flat[`${row.name}.misstep`] = row.misstep;
  }
  return flat;
}

export function marketingSystem(): System<Spending> {
  WRITERS.forEach(checkWriter);
  return {
    name: 'marketing',
    tuning: tuningOf(),
    init: () => ({ spent: 0, missteps: 0, worked: false }),
    tick(world, state) {
      if (minuteOfDay(world.t) === 0) {
        const amount = monthlySpend(world.marketing) / DAYS;
        if (amount > 0) {
          state.worked = true;
          state.spent += amount;
          cost(world, 'marketing', amount, 'marketing');
        }
      }
      if ((world.t + 1) % MONTH_MINUTES !== 0) return;
      const worked = state.worked;
      state.worked = false;
      if (!worked) return;
      const month = Math.floor(world.t / MONTH_MINUTES);
      const row = writerOf(world.marketing.writer)!;
      if (draw(world.seed, MISSTEP, month) >= row.misstep) return;
      state.missteps += 1;
      emit(world, 'marketing', { op: 'misstep', month, tier: row.name });
    },
    readings: (world, state) => [
      { key: 'marketing budget', value: world.marketing.budget },
      { key: 'marketing writer', value: world.marketing.writer },
      { key: 'marketing spend', value: Math.round(state.spent * 100) / 100 },
      { key: 'marketing missteps', value: state.missteps },
    ],
  };
}

export const marketing = marketingSystem();
