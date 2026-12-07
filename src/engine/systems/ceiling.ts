/**
 * The context ceiling, counted: the runs that began carrying more than their worker's ceiling, and
 * the compactions those runs went through (see `ceiling.ts`). It changes only by the events it sees.
 */
import { CEILING } from '../ceiling';
import type { System } from '../system';

interface Passed {
  runs: number;
  compactions: number;
}

export const ceiling: System<Passed> = {
  name: 'ceiling',
  tuning: CEILING,
  init: () => ({ runs: 0, compactions: 0 }),
  on(_world, state, event) {
    switch (event.kind) {
      case 'item':
        if (event.data.op !== 'started' || event.data.past !== true) return;
        state.runs += 1;
        state.compactions += event.data.compactions as number;
    }
  },
  readings: (_world, state) => [
    { key: 'runs past the ceiling', value: state.runs },
    { key: 'compactions', value: state.compactions },
  ],
};
