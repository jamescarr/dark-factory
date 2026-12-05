import type { Layout } from '../layout';
import { loop } from './loop';

/** The `loop` layout with `protected paths` on for its unit tests, part 3: no change gets past them with the fault still in it. */
export const loopProtected: Layout = {
  name: 'loop-protected',
  inputs: [...loop.inputs, { type: 'set', id: 3, setting: 'protected paths', value: 1 }],
};
