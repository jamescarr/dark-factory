import type { Layout } from '../layout';

/** One ticket stream dealt in turn to three receivers: each ends with the same count. */
export const fanInTurn: Layout = {
  name: 'fan-in-turn',
  inputs: [
    { type: 'open' },
    { type: 'place', kind: 'fixture', x: 0, y: 0 },
    { type: 'place', kind: 'fixture', x: 320, y: -160 },
    { type: 'place', kind: 'fixture', x: 320, y: 0 },
    { type: 'place', kind: 'fixture', x: 320, y: 160 },
    { type: 'set', id: 2, setting: 'count', value: 0 },
    { type: 'set', id: 3, setting: 'count', value: 0 },
    { type: 'set', id: 4, setting: 'count', value: 0 },
    { type: 'wire', from: 1, fromPort: 'tickets', to: 2, toPort: 'in' },
    { type: 'wire', from: 1, fromPort: 'tickets', to: 3, toPort: 'in' },
    { type: 'wire', from: 1, fromPort: 'tickets', to: 4, toPort: 'in' },
    { type: 'rule', id: 1, port: 'tickets', rule: 'in turn' },
  ],
};
