/**
 * The tracker: each minute a part whose row `connects` sends its access down its signal output, so
 * the workers wired to it read it on their `tools` input and take work from the backlog (see
 * `tracker.ts`, and `pull` in `flow.ts`). It counts what the workers took, read off the `taken`
 * events, and the tickets that wait for someone to take them. It changes the world only by
 * emitting `signal` events.
 */
import { held } from '../held';
import { sendSignal } from '../factory';
import type { System } from '../system';
import { MIX_TUNING, sent, TOOLS } from '../tracker';

interface Tracker {
  /** Items workers have taken out of the backlog themselves. */
  pulled: number;
}

export const tracker: System<Tracker> = {
  name: 'tracker',
  tuning: MIX_TUNING,
  init: () => ({ pulled: 0 }),
  tick(world) {
    for (const [id, station] of world.stations) if (station.row.connects) sendSignal(world, id, TOOLS.name, sent(station));
  },
  on(_world, state, event) {
    switch (event.kind) {
      case 'item':
        if (event.data.op === 'taken') state.pulled += 1;
    }
  },
  readings(world, state) {
    let waiting = 0;
    for (const id of held(world)) if (world.items.get(id)?.type === 'ticket') waiting += 1;
    return [
      { key: 'pulled by workers', value: state.pulled },
      { key: 'tickets waiting in the backlog', value: waiting },
    ];
  },
};
