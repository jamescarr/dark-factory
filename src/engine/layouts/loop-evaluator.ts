import type { Layout } from '../layout';

/**
 * `loop` with its gate and its rework wire replaced by one evaluator: a ticket stream feeds a
 * worker; its changes go to the evaluator, which fixes what it fails and looks again; a pass goes
 * to merge. Nothing is wired back to the worker, and no act is ever issued.
 */
export const loopEvaluator: Layout = {
  name: 'loop-evaluator',
  inputs: [
    { type: 'open' },
    { type: 'place', kind: 'fixture', x: 0, y: 0 },
    { type: 'place', kind: 'worker mid', x: 240, y: 0 },
    { type: 'place', kind: 'evaluator', x: 480, y: 0 },
    { type: 'place', kind: 'merge', x: 720, y: 0 },
    { type: 'set', id: 1, setting: 'every', value: 90 },
    { type: 'set', id: 1, setting: 'count', value: 10000 },
    { type: 'set', id: 1, setting: 'difficulty', value: 0.7 },
    { type: 'wire', from: 1, fromPort: 'tickets', to: 2, toPort: 'tickets' },
    { type: 'wire', from: 2, fromPort: 'done', to: 3, toPort: 'in' },
    { type: 'wire', from: 3, fromPort: 'done', to: 4, toPort: 'in' },
  ],
};
