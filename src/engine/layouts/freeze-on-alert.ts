import type { Layout } from '../layout';
import { live } from './live';

/**
 * The `live` factory with `monitoring` (part 7) watching production. Its `alert` goes through a
 * `threshold` (part 8, at least 1) to `deploy`'s `hold` (part 5): while an incident is found and
 * open, `deploy` starts no release. Pin traffic with `--users`.
 */
export const freezeOnAlert: Layout = {
  name: 'freeze-on-alert',
  inputs: [
    ...live.inputs,
    { type: 'place', kind: 'monitoring', x: 960, y: 240 },
    { type: 'place', kind: 'threshold', x: 1200, y: 240 },
    { type: 'wire', from: 7, fromPort: 'alert', to: 8, toPort: 'in' },
    { type: 'wire', from: 8, fromPort: 'out', to: 5, toPort: 'hold' },
  ],
};
