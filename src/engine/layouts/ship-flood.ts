import type { Layout } from '../layout';

/**
 * Seven merged changes shipped in the first hours: six answering need 0 and, a day after them, one
 * answering need 1. The hobbyists need both before anyone signs up and take up only four new
 * features a month, so the changes past their appetite cost upkeep and bring no users, and the one
 * that waits behind them holds the segment off until the next month. `ship-fit` ships the two it
 * needs.
 */
export const shipFlood: Layout = {
  name: 'ship-flood',
  inputs: [
    { type: 'open' },
    { type: 'place', kind: 'fixture', x: 0, y: 0 },
    { type: 'set', id: 1, setting: 'item', value: 1 },
    { type: 'set', id: 1, setting: 'count', value: 6 },
    { type: 'set', id: 1, setting: 'need', value: 0 },
    { type: 'set', id: 1, setting: 'merged', value: 1 },
    { type: 'place', kind: 'fixture', x: 0, y: 160 },
    { type: 'set', id: 2, setting: 'item', value: 1 },
    { type: 'set', id: 2, setting: 'count', value: 1 },
    { type: 'set', id: 2, setting: 'every', value: 1440 },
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
