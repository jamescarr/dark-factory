import type { Layout } from '../layout';

/**
 * Two merged changes answering needs 0 and 1: the minimum needs of the hobbyists, and no other
 * segment's. Merged by a fixture, so nobody does a job by hand; a deploy that fires on merge sends
 * them to production, so they ship.
 */
export const shipFit: Layout = {
  name: 'ship-fit',
  inputs: [
    { type: 'open' },
    { type: 'place', kind: 'fixture', x: 0, y: 0 },
    { type: 'set', id: 1, setting: 'item', value: 1 },
    { type: 'set', id: 1, setting: 'count', value: 1 },
    { type: 'set', id: 1, setting: 'need', value: 0 },
    { type: 'set', id: 1, setting: 'merged', value: 1 },
    { type: 'place', kind: 'fixture', x: 0, y: 160 },
    { type: 'set', id: 2, setting: 'item', value: 1 },
    { type: 'set', id: 2, setting: 'count', value: 1 },
    { type: 'set', id: 2, setting: 'need', value: 1 },
    { type: 'set', id: 2, setting: 'merged', value: 1 },
    { type: 'place', kind: 'deploy', x: 240, y: 80 },
    { type: 'set', id: 3, setting: 'fires', value: 1 },
    { type: 'place', kind: 'production', x: 480, y: 80 },
    { type: 'wire', from: 1, fromPort: 'changes', to: 3, toPort: 'in' },
    { type: 'wire', from: 2, fromPort: 'changes', to: 3, toPort: 'in' },
    { type: 'wire', from: 3, fromPort: 'done', to: 4, toPort: 'in' },
  ],
};
