/**
 * Kinds of work. Each change that goes live is counted by its kind, for `work by kind`. Each
 * incident that closes, other than one an outside event opened (a provider going down is no fault
 * of the product), files a bug request on the desk, in the minute after it closes: a record with
 * kind `bug` and no more (see `incidentBug` in `request.ts`). What a kind does when it ships is in
 * `systems/incidents.ts` (bug, reliability) and `systems/market.ts` (only a feature enters the
 * product). A debt change pays down the debt (see `systems/debt.ts`).
 */
import { fileRequest, incidentBug } from '../request';
import { KINDS } from '../item';
import type { System } from '../system';

interface Work {
  /** Changes live, by kind in `KINDS` order. */
  readonly shipped: number[];
  /** Incidents closed that have not yet filed their bug request. */
  owed: number;
}

export const work: System<Work> = {
  name: 'work',
  init: () => ({ shipped: KINDS.map(() => 0), owed: 0 }),
  on(world, state, event) {
    switch (event.kind) {
      case 'deploy': {
        if (event.data.op !== 'live') return;
        // The release is still in the world while its `live` event is handled.
        const release = world.items.get(event.data.id as number);
        if (release?.type !== 'release') return;
        for (const change of release.changes) state.shipped[KINDS.indexOf(change.kind)]! += 1;
        return;
      }
      case 'incident':
        if (event.data.op === 'closed' && event.data.outside === undefined) state.owed += 1;
    }
  },
  tick(world, state) {
    for (; state.owed > 0; state.owed--) fileRequest(world, id => incidentBug(world, id), world.hand.desk);
  },
  readings: (_world, state) => [{ key: 'work by kind', value: KINDS.map((kind, i) => `${kind} ${state.shipped[i]}`).join(', ') }],
};
