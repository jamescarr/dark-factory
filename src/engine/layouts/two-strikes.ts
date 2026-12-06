import type { Layout } from '../layout';
import { loop } from './loop';

/**
 * `loop` with a pen for changes a gate has failed twice: the unit tests' `failed` goes by condition,
 * and a change on attempt 1 goes back to the worker (wire 4) while one on attempt 2 or more goes to a
 * `change router` (part 5) with nothing wired to its outputs, so the player holds it. No change is
 * ever run a third time.
 */
export const twoStrikes: Layout = {
  name: 'two-strikes',
  inputs: [
    ...loop.inputs,
    { type: 'place', kind: 'change router', x: 480, y: 160 },
    { type: 'rule', id: 3, port: 'failed', rule: 'by condition' },
    { type: 'wire', from: 3, fromPort: 'failed', to: 5, toPort: 'in' },
    { type: 'condition', id: 4, condition: { fact: 'attempt', test: 'below', value: 2 } },
    { type: 'condition', id: 5, condition: { fact: 'attempt', test: 'at least', value: 2 } },
  ],
};
