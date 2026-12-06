/**
 * Injections: what became of the requests that carried a hidden instruction (see `injection.ts`).
 * Counted off the log as it is written; this system draws nothing and changes nothing in the run.
 * `injections landed` is what a player can see: incidents an agent caused out of an injected
 * request, as they open. A part that screens requests turns some away: `requests bounced` counts
 * every one, `injections caught` the injected ones among them, and `good requests bounced` the rest.
 */
import type { System } from '../system';

interface Injections {
  /** Injected requests filed. */
  filed: number;
  landed: number;
  caught: number;
  bounced: number;
}

export const injections: System<Injections> = {
  name: 'injections',
  init: () => ({ filed: 0, landed: 0, caught: 0, bounced: 0 }),
  on(_world, state, event) {
    const { data } = event;
    switch (event.kind) {
      case 'request':
        if (data.op === 'arrived' && data.injected === true) state.filed += 1;
        return;
      case 'incident':
        if (data.op === 'opened' && data.injection === true) state.landed += 1;
        return;
      case 'item':
        if (data.op !== 'screened') return;
        state.bounced += 1;
        if (data.injected === true) state.caught += 1;
    }
  },
  readings: (_world, state) => [
    { key: 'injected requests', value: state.filed },
    { key: 'injections landed', value: state.landed },
    { key: 'injections caught', value: state.caught },
    { key: 'requests bounced', value: state.bounced },
    { key: 'good requests bounced', value: state.bounced - state.caught },
  ],
};
