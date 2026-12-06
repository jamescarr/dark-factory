/**
 * Advice: each minute a part whose row `advises` sends the reach of its tier down its signal
 * output, so the workers wired to it read it on their `advice` input (see `advice.ts`). It also
 * counts the tokens the advisors billed, read off the cost events. It changes the world only by
 * emitting `signal` events.
 */
import { ADVISE, ADVICE, reachOf } from '../advice';
import { sendSignal } from '../factory';
import type { System } from '../system';

interface Advice {
  /** Tokens advisors have billed. */
  tokens: number;
}

export const advice: System<Advice> = {
  name: 'advice',
  tuning: ADVISE,
  init: () => ({ tokens: 0 }),
  tick(world) {
    for (const [id, station] of world.stations) if (station.row.advises) sendSignal(world, id, ADVICE.name, reachOf(world, station));
  },
  on(world, state, event) {
    switch (event.kind) {
      case 'cost':
        if (event.data.account === 'tokens' && world.rules.parts.get(event.data.source as string)?.advises) state.tokens += event.data.amount as number;
    }
  },
  readings: (_world, state) => [{ key: 'advisor tokens', value: state.tokens }],
};
