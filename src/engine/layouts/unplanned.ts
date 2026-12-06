import type { Layout } from '../layout';

/**
 * The large tickets of `planned`, with no planner: they go in turn to the same three middle-tier
 * workers, each ticket one long, hard run, then to merge, a deploy on every merge and production.
 */
export const unplanned: Layout = {
  name: 'unplanned',
  inputs: [
    { type: 'open' },
    { type: 'place', kind: 'fixture', x: 0, y: 160 },
    { type: 'place', kind: 'worker mid', x: 480, y: 0 },
    { type: 'place', kind: 'worker mid', x: 480, y: 160 },
    { type: 'place', kind: 'worker mid', x: 480, y: 320 },
    { type: 'place', kind: 'merge', x: 960, y: 160 },
    { type: 'place', kind: 'deploy', x: 1200, y: 160 },
    { type: 'place', kind: 'production', x: 1440, y: 160 },
    { type: 'set', id: 1, setting: 'every', value: 720 },
    { type: 'set', id: 1, setting: 'count', value: 10000 },
    { type: 'set', id: 1, setting: 'size', value: 2 },
    { type: 'set', id: 6, setting: 'fires', value: 1 },
    { type: 'wire', from: 1, fromPort: 'tickets', to: 2, toPort: 'tickets' },
    { type: 'wire', from: 1, fromPort: 'tickets', to: 3, toPort: 'tickets' },
    { type: 'wire', from: 1, fromPort: 'tickets', to: 4, toPort: 'tickets' },
    { type: 'rule', id: 1, port: 'tickets', rule: 'in turn' },
    { type: 'wire', from: 2, fromPort: 'done', to: 5, toPort: 'in' },
    { type: 'wire', from: 3, fromPort: 'done', to: 5, toPort: 'in' },
    { type: 'wire', from: 4, fromPort: 'done', to: 5, toPort: 'in' },
    { type: 'wire', from: 5, fromPort: 'done', to: 6, toPort: 'in' },
    { type: 'wire', from: 6, fromPort: 'done', to: 7, toPort: 'in' },
  ],
};
