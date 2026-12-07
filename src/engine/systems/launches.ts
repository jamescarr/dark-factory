/**
 * Launches, the traffic and the toll. A `launch` event (the player's act) opens a window in
 * production: for `days` traffic is multiplied by `traffic`, and past what the parts that serve can
 * take at once (see `headroom` in `effect.ts`) production is down for as long as it lasts, at the
 * moment the most people are looking. Reputation falls faster for every minute of it; see
 * `systems/reputation.ts`. What the launch does for awareness is worked out by `systems/market.ts`.
 *
 * Placeholder numbers until the balance bullet.
 */
import { CLOCK } from '../clock';
import { launching } from '../effect';
import { outage } from '../incident';
import type { System } from '../system';

export const LAUNCH = {
  /** Days traffic is multiplied for. */
  days: 3,
  /** What traffic is multiplied by. */
  traffic: 3,
};

interface Launches {
  /** Launches made so far. */
  count: number;
  /** Minutes production was down while a launch was in force; a part-down minute counts for its share. */
  during: number;
}

export const launches: System<Launches> = {
  name: 'launches',
  tuning: LAUNCH,
  init: () => ({ count: 0, during: 0 }),
  on(world, state, event) {
    switch (event.kind) {
      case 'launch':
        state.count += 1;
        world.production.launch = { from: event.t, until: event.t + LAUNCH.days * CLOCK.minutesPerDay, traffic: LAUNCH.traffic };
    }
  },
  tick(world, state) {
    if (launching(world)) state.during += outage(world);
  },
  readings: (_world, state) => [
    { key: 'launches', value: state.count },
    { key: 'outage minutes during a launch', value: Math.round(state.during) },
  ],
};
