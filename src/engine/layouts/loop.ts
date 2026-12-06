import type { Layout } from '../layout';

/**
 * Dispatch, verify, rework and merge, wired and left alone: a ticket stream feeds a worker; its
 * changes go to unit tests; a pass goes to merge; a fail goes back to the worker, which rolls the
 * change again with the failure report. No act is ever issued.
 */
export const loop: Layout = {
  name: 'loop',
  inputs: [
    { type: 'open' },
    { type: 'place', kind: 'fixture', x: 0, y: 0 },
    { type: 'place', kind: 'worker mid', x: 240, y: 0 },
    { type: 'place', kind: 'unit tests', x: 480, y: 0 },
    { type: 'place', kind: 'merge', x: 720, y: 0 },
    { type: 'set', id: 1, setting: 'every', value: 90 },
    { type: 'set', id: 1, setting: 'count', value: 10000 },
    { type: 'set', id: 1, setting: 'difficulty', value: 0.7 },
    { type: 'wire', from: 1, fromPort: 'tickets', to: 2, toPort: 'tickets' },
    { type: 'wire', from: 2, fromPort: 'done', to: 3, toPort: 'in' },
    { type: 'wire', from: 3, fromPort: 'done', to: 4, toPort: 'in' },
    { type: 'wire', from: 3, fromPort: 'failed', to: 2, toPort: 'rework' },
  ],
};
