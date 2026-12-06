import type { Layout } from '../layout';
import { live } from './live';

/**
 * `live` with an eval suite placed beside it. The suite only measures, so the run plays out as `live`
 * does, and costs what it bills: rent and the tokens of each day's run of its set. With a bot that
 * swaps model versions, the suite is what lets the swap look before it leaps.
 */
export const liveEvals: Layout = {
  name: 'live-evals',
  inputs: [...live.inputs, { type: 'place', kind: 'eval suite', x: 480, y: 320 }],
};
