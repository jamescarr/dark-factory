/**
 * The knowledge: a stock of how fresh a knowledge base's notes are (see `knowledge.ts`). It counts
 * the changes that merge while a part that knows is placed; a change a doc gardener wrote, once
 * merged, and the act `update knowledge` bring the count back to nothing. A change pulled back out of
 * a release gives its merge back, unless a gardener wrote it. It remembers the minute of the last
 * restore, which the context cache reads (see `ceiling.ts`). It changes only by the events it sees.
 */
import { freshnessOf, KNOWLEDGE, knowsOf, type Knowledge } from '../knowledge';
import type { System } from '../system';

export const knowledge: System<Knowledge> = {
  name: 'knowledge',
  tuning: KNOWLEDGE,
  init: () => ({ merges: 0, updated: null }),
  on(world, state, event) {
    switch (event.kind) {
      case 'knowledge':
        if (event.data.op !== 'updated') return;
        state.merges = 0;
        state.updated = event.t;
        return;
      case 'item': {
        if (event.data.op !== 'merged' && event.data.op !== 'pulled') return;
        const change = world.items.get(event.data.id as number);
        if (change?.type !== 'change' || !knowsOf(world)) return;
        // A gardened change's merge cannot be taken back: the notes it brought up to date stay so.
        if (event.data.op === 'pulled') state.merges = change.gardened ? state.merges : Math.max(0, state.merges - 1);
        else if (change.gardened) {
          state.merges = 0;
          state.updated = event.t;
        } else state.merges += 1;
      }
    }
  },
  readings: (_world, state) => [{ key: 'knowledge freshness', value: freshnessOf(state.merges) }],
};
