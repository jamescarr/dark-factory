import type { Layout } from '../layout';
import { live } from './live';

/**
 * `live` with a gateway placed, and tickets enough (one every six hours, for half a year) that
 * work is in the line whenever a provider outage lands. A run on the worker's provider goes on at
 * another provider during the outage instead of waiting for it to end; take the gateway out and the
 * same line stalls. Outside an outage the gateway's cache makes each run cheaper than it is in `live`.
 */
export const liveGateway: Layout = {
  name: 'live-gateway',
  inputs: [
    ...live.inputs.map(input => (input.type === 'set' && input.setting === 'count' ? { ...input, value: 360 } : input)),
    { type: 'place', kind: 'gateway', x: 480, y: 240 },
  ],
};
