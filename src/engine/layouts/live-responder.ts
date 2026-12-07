import type { Layout } from '../layout';
import { live } from './live';

/**
 * The `live` factory with `monitoring` wired to a `responder` and a funded reserve. An incident is
 * found in minutes, the alert reaches the responder, and it works the stages on tokens from the
 * reserve: incidents close with no act. Pin traffic with `--users`. Without the reserve funded the
 * responder does nothing and the incidents wait for the player.
 */
export const liveResponder: Layout = {
  name: 'live-responder',
  compared: true,
  inputs: [
    ...live.inputs,
    { type: 'place', kind: 'monitoring', x: 960, y: 240 },
    { type: 'place', kind: 'responder', x: 1200, y: 240 },
    { type: 'wire', from: 7, fromPort: 'alert', to: 8, toPort: 'alert' },
    { type: 'fund', tank: 'reserve', amount: 1000 },
  ],
};
