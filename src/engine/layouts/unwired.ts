import type { Layout } from '../layout';

/** Two fixture sources, a ticket stream and a change stream, and no wires. Every item is held. */
export const unwired: Layout = {
  name: 'unwired',
  inputs: [
    { type: 'open' },
    { type: 'place', kind: 'fixture', x: 0, y: 0 },
    { type: 'place', kind: 'fixture', x: 0, y: 160 },
    { type: 'set', id: 2, setting: 'item', value: 1 },
  ],
};
