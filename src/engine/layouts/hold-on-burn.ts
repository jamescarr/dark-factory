import type { Layout } from '../layout';
import { loop } from './loop';

/**
 * `loop` with a `cost meter` (part 5) whose `burn` goes through a `threshold` (part 6, at least 4200)
 * to the worker's `hold` (part 2). The meter's figure is four hours old and 3% rough, so the worker
 * is held a lag after the meter first measures a burn past the level, and let go a lag after it
 * measures one back under it. The idle burn is about 4060 with the meter's rent, and 3% of it stays
 * under the level, so the wire holds the worker only once the burn has climbed; the climb starts
 * when the prepaid tokens run out, around day 48.
 */
export const holdOnBurn: Layout = {
  name: 'hold-on-burn',
  inputs: [
    ...loop.inputs,
    { type: 'place', kind: 'cost meter', x: 240, y: 240 },
    { type: 'place', kind: 'threshold', x: 480, y: 240 },
    { type: 'set', id: 6, setting: 'level', value: 4200 },
    { type: 'wire', from: 5, fromPort: 'burn', to: 6, toPort: 'in' },
    { type: 'wire', from: 6, fromPort: 'out', to: 2, toPort: 'hold' },
  ],
};
