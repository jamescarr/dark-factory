import type { Layout } from '../layout';
import { live } from './live';

/**
 * The `live` factory with an `autoscaler` (part 7). A tap on production's load (part 6), the users
 * it carries, feeds it, and its output goes to production's `scale` input: while traffic is at the
 * autoscaler's level, and for its cooldown after, production's headroom is tripled for a cloud
 * bill. Pin traffic with `--users`.
 */
export const liveAutoscaled: Layout = {
  name: 'live-autoscaled',
  compared: true,
  inputs: [
    ...live.inputs,
    { type: 'place', kind: 'autoscaler', x: 960, y: 240 },
    { type: 'tap', on: 'part', target: 6, to: 7, toPort: 'in' },
    { type: 'wire', from: 7, fromPort: 'out', to: 6, toPort: 'scale' },
  ],
};
