import type { Layout } from '../layout';
import { live } from './live';

/**
 * `live` with a support desk placed beside it. The users' support requests, which in `live` wait
 * for the player and cost reputation while they do, are answered by the desk for tokens, and the
 * real bugs among them reach the backlog. Pin traffic with `--users`.
 */
export const liveSupported: Layout = {
  name: 'live-supported',
  inputs: [...live.inputs, { type: 'place', kind: 'support desk', x: 480, y: 320 }],
};
