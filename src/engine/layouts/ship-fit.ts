import type { Layout } from '../layout';

/**
 * Two merged changes answering needs 0 and 1: the minimum needs of the hobbyists, and no other
 * segment's. Merged by a fixture, so nobody does a job by hand.
 */
export const shipFit: Layout = {
  name: 'ship-fit',
  inputs: [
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
  ],
};
