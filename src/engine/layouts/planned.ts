import type { Layout } from '../layout';

/**
 * Large tickets go through a `planner`, which splits each into three smaller ones; they go in turn
 * to three middle-tier workers, and a `join` holds their changes until all three have come, then
 * passes them to merge, a deploy on every merge and production. The same large tickets as `unplanned`.
 * Nothing is looked at, so what the plan got wrong rides along.
 */
export const planned: Layout = {
  name: 'planned',
  inputs: [
    { type: 'open' },
    { type: 'place', kind: 'fixture', x: 0, y: 160 },
    { type: 'place', kind: 'planner', x: 240, y: 160 },
    { type: 'place', kind: 'worker mid', x: 480, y: 0 },
    { type: 'place', kind: 'worker mid', x: 480, y: 160 },
    { type: 'place', kind: 'worker mid', x: 480, y: 320 },
    { type: 'place', kind: 'join', x: 720, y: 160 },
    { type: 'place', kind: 'merge', x: 960, y: 160 },
    { type: 'place', kind: 'deploy', x: 1200, y: 160 },
    { type: 'place', kind: 'production', x: 1440, y: 160 },
    { type: 'set', id: 1, setting: 'every', value: 720 },
    { type: 'set', id: 1, setting: 'count', value: 10000 },
    { type: 'set', id: 1, setting: 'size', value: 2 },
    { type: 'set', id: 8, setting: 'fires', value: 1 },
    { type: 'wire', from: 1, fromPort: 'tickets', to: 2, toPort: 'tickets' },
    { type: 'wire', from: 2, fromPort: 'done', to: 3, toPort: 'tickets' },
    { type: 'wire', from: 2, fromPort: 'done', to: 4, toPort: 'tickets' },
    { type: 'wire', from: 2, fromPort: 'done', to: 5, toPort: 'tickets' },
    { type: 'rule', id: 2, port: 'done', rule: 'in turn' },
    { type: 'wire', from: 3, fromPort: 'done', to: 6, toPort: 'in' },
    { type: 'wire', from: 4, fromPort: 'done', to: 6, toPort: 'in' },
    { type: 'wire', from: 5, fromPort: 'done', to: 6, toPort: 'in' },
    { type: 'wire', from: 6, fromPort: 'done', to: 7, toPort: 'in' },
    { type: 'wire', from: 7, fromPort: 'done', to: 8, toPort: 'in' },
    { type: 'wire', from: 8, fromPort: 'done', to: 9, toPort: 'in' },
  ],
};
