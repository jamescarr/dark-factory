import type { Layout } from '../layout';

/** One merged change answering need 7, which no segment has. */
export const shipMisfit: Layout = {
  name: 'ship-misfit',
  inputs: [
    { type: 'place', kind: 'fixture', x: 0, y: 0 },
    { type: 'set', id: 1, setting: 'item', value: 1 },
    { type: 'set', id: 1, setting: 'count', value: 1 },
    { type: 'set', id: 1, setting: 'need', value: 7 },
    { type: 'set', id: 1, setting: 'merged', value: 1 },
  ],
};
