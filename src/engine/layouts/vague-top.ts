import type { Layout } from '../layout';

/**
 * Collected requests, unrefined, wired straight into a top-tier worker, then unit tests and merge;
 * a fail goes back to the worker. A request is as vague as users left it, so the tier that reaches
 * the hardest work is held back by the spec all the same. Pin traffic with `--users`; with none
 * nothing is collected.
 */
export const vagueTop: Layout = {
  name: 'vague-top',
  inputs: [
    { type: 'open' },
    { type: 'place', kind: 'feedback collector', x: 0, y: 0 },
    { type: 'place', kind: 'worker top', x: 240, y: 0 },
    { type: 'place', kind: 'unit tests', x: 480, y: 0 },
    { type: 'place', kind: 'merge', x: 720, y: 0 },
    { type: 'wire', from: 1, fromPort: 'requests', to: 2, toPort: 'requests' },
    { type: 'wire', from: 2, fromPort: 'done', to: 3, toPort: 'in' },
    { type: 'wire', from: 3, fromPort: 'done', to: 4, toPort: 'in' },
    { type: 'wire', from: 3, fromPort: 'failed', to: 2, toPort: 'rework' },
  ],
};
