import type { Layout } from '../layout';
import { live } from './live';

/**
 * `live` with an `analytics`, a `metrics` and a `cost meter` placed beside it. The sensors only read,
 * so the run plays out as `live` does and costs what they bill: rent and a share of the traffic.
 */
export const liveInstrumented: Layout = {
  name: 'live-instrumented',
  inputs: [
    ...live.inputs,
    { type: 'place', kind: 'analytics', x: 240, y: 320 },
    { type: 'place', kind: 'metrics', x: 480, y: 320 },
    { type: 'place', kind: 'cost meter', x: 720, y: 320 },
  ],
};
