import type { Layout } from '../layout';

/**
 * `big-tickets` with a notes file placed: each large ticket runs as several sessions that hand off,
 * so no run goes past the worker's ceiling, and each run takes longer for the handoffs. No act is
 * ever issued.
 */
export const bigTicketsNotes: Layout = {
  name: 'big-tickets-notes',
  inputs: [
    { type: 'open' },
    { type: 'place', kind: 'fixture', x: 0, y: 0 },
    { type: 'place', kind: 'worker mid', x: 240, y: 0 },
    { type: 'place', kind: 'unit tests', x: 480, y: 0 },
    { type: 'place', kind: 'merge', x: 720, y: 0 },
    { type: 'place', kind: 'notes file', x: 240, y: 200 },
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
