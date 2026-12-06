import type { Layout } from '../layout';

/**
 * A stream of 120 changes, each with a hidden fault in correctness and operability, through one set
 * of unit tests. What a gate fails, and what it passes, are held for the player.
 */
export const gateOnce: Layout = {
  name: 'gate-once',
  inputs: [
    { type: 'open' },
    { type: 'place', kind: 'fixture', x: 0, y: 0 },
    { type: 'set', id: 1, setting: 'item', value: 1 },
    { type: 'set', id: 1, setting: 'every', value: 20 },
    { type: 'set', id: 1, setting: 'count', value: 120 },
    { type: 'set', id: 1, setting: 'correctness', value: 0.3 },
    { type: 'set', id: 1, setting: 'operability', value: 0.3 },
    { type: 'place', kind: 'unit tests', x: 240, y: 0 },
    { type: 'wire', from: 1, fromPort: 'changes', to: 2, toPort: 'in' },
  ],
};
