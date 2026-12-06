/**
 * Conflicts: counts what the gates caught and keeps the stock of modules (see `conflict.ts`). A
 * conflict a gate caught is announced on its `caught` event; a change that merges adds the modules
 * its work carries, and one pulled back out of a release takes them away again. The conflicts that
 * are merged now are hidden truth: the gates never saw them.
 */
import { CONFLICT, type Conflicts } from '../conflict';
import type { System } from '../system';

export const conflicts: System<Conflicts> = {
  name: 'conflicts',
  tuning: CONFLICT,
  init: () => ({ modules: CONFLICT.modules, caught: 0, merged: 0 }),
  on(world, state, event) {
    switch (event.kind) {
      case 'item':
        switch (event.data.op) {
          case 'caught':
            if (event.data.conflict === true) state.caught += 1;
            return;
          case 'merged':
          case 'pulled': {
            const change = world.items.get(event.data.id as number);
            if (change?.type !== 'change') return;
            const sign = event.data.op === 'merged' ? 1 : -1;
            state.modules += sign * (change.modules ?? 0);
            if (change.conflict === true) state.merged += sign;
          }
        }
    }
  },
  readings: (_world, state) => [
    { key: 'conflicts', value: state.caught },
    { key: 'conflicts merged', value: state.merged },
    { key: 'modules', value: state.modules },
  ],
};
