import type { Layout } from '../layout';
import { liveResponder } from './live-responder';

/**
 * `live-responder` with a `chaos` part (part 9) at a rate of a tenth: each night at the quiet hour
 * it fires some of the latent defects in production. A responder takes one incident at a time
 * through every stage, so two more (parts 10 and 11) are wired to the same alert, and the reserve is
 * funded for the extra incidents. Fewer defects are left to fire at midday, and the ones chaos
 * fires open while few users are watching. Pin traffic with `--users`.
 */
export const liveChaos: Layout = {
  name: 'live-chaos',
  compared: true,
  inputs: [
    ...liveResponder.inputs,
    { type: 'place', kind: 'chaos', x: 1200, y: 400 },
    { type: 'set', id: 9, setting: 'rate', value: 0.1 },
    { type: 'place', kind: 'responder', x: 1200, y: 560 },
    { type: 'place', kind: 'responder', x: 1200, y: 720 },
    { type: 'wire', from: 7, fromPort: 'alert', to: 10, toPort: 'alert' },
    { type: 'wire', from: 7, fromPort: 'alert', to: 11, toPort: 'alert' },
    { type: 'fund', tank: 'reserve', amount: 4000 },
  ],
};
