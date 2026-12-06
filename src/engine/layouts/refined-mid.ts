import type { Layout } from '../layout';

/**
 * Collected requests go through a `refinement` into a middle-tier worker, then unit tests and
 * merge; a fail goes back to the worker. The same requests as `vague-top`, made clear before the
 * cheaper tier works them. Pin traffic with `--users`; with none nothing is collected.
 */
export const refinedMid: Layout = {
  name: 'refined-mid',
  inputs: [
    { type: 'open' },
    { type: 'place', kind: 'feedback collector', x: 0, y: 0 },
    { type: 'place', kind: 'refinement', x: 240, y: 0 },
    { type: 'place', kind: 'worker mid', x: 480, y: 0 },
    { type: 'place', kind: 'unit tests', x: 720, y: 0 },
    { type: 'place', kind: 'merge', x: 960, y: 0 },
    { type: 'wire', from: 1, fromPort: 'requests', to: 2, toPort: 'requests' },
    { type: 'wire', from: 2, fromPort: 'done', to: 3, toPort: 'tickets' },
    { type: 'wire', from: 3, fromPort: 'done', to: 4, toPort: 'in' },
    { type: 'wire', from: 4, fromPort: 'done', to: 5, toPort: 'in' },
    { type: 'wire', from: 4, fromPort: 'failed', to: 3, toPort: 'rework' },
  ],
};
