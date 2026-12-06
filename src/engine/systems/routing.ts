/**
 * Routing: counts what the parts that estimate have sent on, from the `estimated` events in the
 * log. `routed` is what a player may see, one count for each way out; `misrouted` is the hidden
 * truth: the tickets whose real difficulty and whose estimate fell on different sides of the
 * part's level. It reads the log and emits nothing.
 */
import { ESTIMATE_OUTS } from '../route';
import type { System } from '../system';

interface Tally {
  /** Tickets sent out of `easy` and out of `hard`, in that order. */
  routed: [number, number];
  misrouted: number;
}

export const routing: System<Tally> = {
  name: 'routing',
  init: () => ({ routed: [0, 0], misrouted: 0 }),
  on(_world, tally, event) {
    switch (event.kind) {
      case 'item':
        if (event.data.op !== 'estimated') return;
        tally.routed[ESTIMATE_OUTS.indexOf(event.data.port as (typeof ESTIMATE_OUTS)[number])]! += 1;
        if (event.data.misrouted === true) tally.misrouted += 1;
    }
  },
  readings: (_world, tally) => [
    { key: 'routed', value: tally.routed.join(' ') },
    { key: 'misrouted', value: tally.misrouted },
  ],
};
