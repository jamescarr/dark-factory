import type { Layout } from '../layout';

/**
 * Large tickets into one middle-tier worker with a tank of its own, then unit tests and merge, wired
 * and left alone. Each large ticket adds to the context of its run, and each merge adds to the
 * codebase, so on a small codebase the runs are fine and later they go past the worker's ceiling and
 * lose quality. No act is ever issued.
 */
export const bigTickets: Layout = {
  name: 'big-tickets',
  inputs: [
    { type: 'open' },
    { type: 'place', kind: 'fixture', x: 0, y: 0 },
    { type: 'place', kind: 'worker mid', x: 240, y: 0 },
    { type: 'place', kind: 'unit tests', x: 480, y: 0 },
    { type: 'place', kind: 'merge', x: 720, y: 0 },
    { type: 'set', id: 1, setting: 'every', value: 480 },
    { type: 'set', id: 1, setting: 'count', value: 10000 },
    { type: 'set', id: 1, setting: 'difficulty', value: 0.3 },
    { type: 'set', id: 1, setting: 'size', value: 2 },
    { type: 'set', id: 2, setting: 'tank', value: 120 },
    { type: 'wire', from: 1, fromPort: 'tickets', to: 2, toPort: 'tickets' },
    { type: 'wire', from: 2, fromPort: 'done', to: 3, toPort: 'in' },
    { type: 'wire', from: 3, fromPort: 'done', to: 4, toPort: 'in' },
    { type: 'wire', from: 3, fromPort: 'failed', to: 2, toPort: 'rework' },
  ],
};
