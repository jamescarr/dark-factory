import type { Layout } from '../layout';
import { loop } from './loop';

/**
 * `loop` with a `cost meter` (part 5) whose `burn` goes through a `threshold` (part 6, at least 4100)
 * to the worker's `hold` (part 2). The meter's figure is four hours old and 3% rough, so the worker
 * is held a lag after the meter first measures a burn past the level, and let go a lag after it
 * measures one back under it. The idle burn is about 4070 with the meter's rent, so the level sits
 * inside the meter's 3% and the wire holds the worker on the samples that read high.
 */
export const holdOnBurn: Layout = {
  name: 'hold-on-burn',
  inputs: [
    ...loop.inputs,
    { type: 'place', kind: 'cost meter', x: 240, y: 240 },
    { type: 'place', kind: 'threshold', x: 480, y: 240 },
    { type: 'set', id: 6, setting: 'level', value: 4100 },
    { type: 'wire', from: 5, fromPort: 'burn', to: 6, toPort: 'in' },
    { type: 'wire', from: 6, fromPort: 'out', to: 2, toPort: 'hold' },
  ],
};
