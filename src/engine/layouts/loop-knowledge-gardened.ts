import type { Layout } from '../layout';

/**
 * `loop-knowledge` with a doc gardener beside the worker: every few days a change of its own goes
 * through the same gate and merge, and once merged it brings the knowledge up to date, so the
 * knowledge base keeps helping. No act is ever issued.
 */
export const loopKnowledgeGardened: Layout = {
  name: 'loop-knowledge-gardened',
  inputs: [
    { type: 'open' },
    { type: 'place', kind: 'fixture', x: 0, y: 0 },
    { type: 'place', kind: 'worker mid', x: 240, y: 0 },
    { type: 'place', kind: 'unit tests', x: 480, y: 0 },
    { type: 'place', kind: 'merge', x: 720, y: 0 },
    { type: 'place', kind: 'knowledge base', x: 240, y: 400 },
    { type: 'place', kind: 'doc gardener', x: 240, y: 200 },
    { type: 'set', id: 1, setting: 'every', value: 90 },
    { type: 'set', id: 1, setting: 'count', value: 10000 },
    { type: 'set', id: 1, setting: 'difficulty', value: 0.7 },
    { type: 'set', id: 6, setting: 'every', value: 2880 },
    { type: 'wire', from: 1, fromPort: 'tickets', to: 2, toPort: 'tickets' },
    { type: 'wire', from: 2, fromPort: 'done', to: 3, toPort: 'in' },
    { type: 'wire', from: 3, fromPort: 'done', to: 4, toPort: 'in' },
    { type: 'wire', from: 3, fromPort: 'failed', to: 2, toPort: 'rework' },
    { type: 'wire', from: 6, fromPort: 'done', to: 3, toPort: 'in' },
  ],
};
