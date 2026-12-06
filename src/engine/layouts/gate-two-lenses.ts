import type { Layout } from '../layout';

/** `gate-twice` with the integration suite as the second gate: another lens, so its draws are its own. */
export const gateTwoLenses: Layout = {
  name: 'gate-two-lenses',
  inputs: [
    { type: 'open' },
    { type: 'place', kind: 'fixture', x: 0, y: 0 },
    { type: 'set', id: 1, setting: 'item', value: 1 },
    { type: 'set', id: 1, setting: 'every', value: 20 },
    { type: 'set', id: 1, setting: 'count', value: 120 },
    { type: 'set', id: 1, setting: 'correctness', value: 0.3 },
    { type: 'set', id: 1, setting: 'operability', value: 0.3 },
    { type: 'place', kind: 'unit tests', x: 240, y: 0 },
    { type: 'place', kind: 'integration suite', x: 480, y: 0 },
    { type: 'wire', from: 1, fromPort: 'changes', to: 2, toPort: 'in' },
    { type: 'wire', from: 2, fromPort: 'done', to: 3, toPort: 'in' },
    { type: 'wire', from: 2, fromPort: 'failed', to: 3, toPort: 'in' },
  ],
};
