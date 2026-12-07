/**
 * Reputation: what the market thinks of the product's uptime, in [0, 1], starting full. It builds
 * slowly while production is up and drops fast with every minute it is down, as `down` reads it:
 * inside a scripted outage or while an incident is not yet mitigated, by the share of the users it harms. A day settles at its last
 * minute and is announced as a `reputation` event whenever it moved. A month of marketing work that
 * did the brand harm (a `marketing` event with `op: 'misstep'`) takes `misstepFall` off at once and is
 * announced the same way. So does a day of support requests that waited (a `support` event with `op: 'waited'`),
 * by `supportFallPerDay` for each request-day. Reputation falls `launchFall` times as fast for every minute of
 * outage while a launch is in force (see `systems/launches.ts`). The funnel's retention step
 * hears the event and lets it bite only after a lag; see `systems/market.ts`.
 *
 * Placeholder numbers until the balance bullet.
 */
import { CLOCK } from '../clock';
import { launching } from '../effect';
import { outage } from '../incident';
import type { System } from '../system';
import { emit } from '../world';

export const REPUTATION = {
  /** Gained over a whole day of uptime. A day part down gains in proportion. */
  risePerDay: 0.005,
  /** Lost over a whole day of outage; twenty times what a day of uptime earns. */
  fallPerDay: 0.1,
  /** Lost the minute a month of marketing work does the brand harm. */
  misstepFall: 0.15,
  /** How many times as fast reputation falls while a launch is in force. */
  launchFall: 2,
  /** Lost for each day one support request waits for an answer; the minutes of the day before arrive as a `support` event. */
  supportFallPerDay: 0.0002,
};

export type ReputationTuning = typeof REPUTATION;

interface Standing {
  /** In [0, 1]. */
  value: number;
  /** Minutes production has been down today, and in all. */
  today: number;
  total: number;
  /** Minutes down today as the fall counts them: a minute inside a launch counts for `launchFall` of them. */
  falling: number;
}

export function reputationOf(tuning: ReputationTuning = REPUTATION): System<Standing> {
  return {
    name: 'reputation',
    tuning,
    init: () => ({ value: 1, today: 0, total: 0, falling: 0 }),
    on(world, state, event) {
      switch (event.kind) {
        case 'support': {
          if (event.data.op !== 'waited') return;
          const value = Math.max(0, state.value - (tuning.supportFallPerDay * (event.data.minutes as number)) / CLOCK.minutesPerDay);
          if (value === state.value) return;
          state.value = value;
          emit(world, 'reputation', { value, outage: 0 });
          return;
        }
        case 'marketing': {
          if (event.data.op !== 'misstep') return;
          const value = Math.max(0, state.value - tuning.misstepFall);
          if (value === state.value) return;
          state.value = value;
          emit(world, 'reputation', { value, outage: 0 });
        }
      }
    },
    tick(world, state) {
      // A canary that fails harms only the users it reached: a share of a minute.
      const harm = outage(world);
      state.today += harm;
      state.total += harm;
      state.falling += launching(world) ? harm * tuning.launchFall : harm;
      if ((world.t + 1) % CLOCK.minutesPerDay !== 0) return;
      const { minutesPerDay } = CLOCK;
      const change = (tuning.risePerDay * (minutesPerDay - state.today) - tuning.fallPerDay * state.falling) / minutesPerDay;
      const value = Math.min(1, Math.max(0, state.value + change));
      const out = state.today;
      state.today = 0;
      state.falling = 0;
      if (value === state.value) return;
      state.value = value;
      emit(world, 'reputation', { value, outage: out });
    },
    readings: (_world, state) => [
      { key: 'reputation', value: Math.round(state.value * 100) / 100 },
      { key: 'outage minutes', value: Math.round(state.total) },
      { key: 'outage minutes today', value: Math.round(state.today) },
    ],
  };
}

export const reputation = reputationOf(REPUTATION);
