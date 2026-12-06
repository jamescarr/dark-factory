import type { Layout } from '../layout';

/** One merged and deployed change answering need 7, which no segment has. */
export const shipMisfit: Layout = {
  name: 'ship-misfit',
  inputs: [
    { type: 'open' },
    { type: 'place', kind: 'fixture', x: 0, y: 0 },
    { type: 'set', id: 1, setting: 'item', value: 1 },
    { type: 'set', id: 1, setting: 'count', value: 1 },
    { type: 'set', id: 1, setting: 'need', value: 7 },
    { type: 'set', id: 1, setting: 'merged', value: 1 },
    { type: 'place', kind: 'deploy', x: 240, y: 0 },
    { type: 'set', id: 2, setting: 'fires', value: 1 },
    { type: 'place', kind: 'production', x: 480, y: 0 },
    { type: 'wire', from: 1, fromPort: 'changes', to: 2, toPort: 'in' },
    { type: 'wire', from: 2, fromPort: 'done', to: 3, toPort: 'in' },
  ],
};
