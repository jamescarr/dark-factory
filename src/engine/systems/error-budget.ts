/**
 * The error budget. Each minute the system adds the share of the users production cannot serve to
 * the outage minutes of today (see `outage`, read from the truth), and a part whose row `budgets`
 * sends 1 or 0 down its signal output by whether the budget its `objective` allows over the last 30
 * days is gone (see `error-budget.ts`). The reading `budget left` is what the tightest placed part
 * has left, or what the loosest objective would have left with none placed.
 *
 * It changes the world only by emitting `signal` events.
 */
import { dayOf } from '../clock';
import { sendSignal } from '../factory';
import { OBJECTIVE, WINDOW_DAYS, left, objectiveOf, type Spend } from '../error-budget';
import { outage } from '../incident';
import type { System } from '../system';

export const errorBudget: System<Spend> = {
  name: 'error-budget',
  init: () => ({ day: -1, days: [], prior: 0, today: 0 }),
  tick(world, state) {
    const day = dayOf(world.t);
    if (day !== state.day) {
      if (state.day >= 0) state.days[state.day] = state.today;
      state.day = day;
      state.today = 0;
      state.prior = 0;
      for (let d = Math.max(0, day - (WINDOW_DAYS - 1)); d < day; d++) state.prior += state.days[d] ?? 0;
    }
    state.today += outage(world);
    for (const [id, station] of world.stations) {
      if (!station.row.budgets) continue;
      const level = left(state, objectiveOf(station)) <= 0 ? 1 : 0;
      for (const port of station.row.ports) if (port.dir === 'out') sendSignal(world, id, port.name, level);
    }
  },
  readings(world, state) {
    let objective: number | null = null;
    for (const station of world.stations.values()) {
      if (station.row.budgets) objective = Math.max(objective ?? 0, objectiveOf(station));
    }
    return [{ key: 'budget left', value: Math.max(0, Math.round(left(state, objective ?? OBJECTIVE.value))) }];
  },
};
