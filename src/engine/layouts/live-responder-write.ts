import type { Layout } from '../layout';
import { liveResponder } from './live-responder';

/**
 * `live-responder` with the responder (part 8) given `write` access to production: it works each
 * incident through its stages in a third of the time, and each stage it works may cause a new
 * incident, which the responder works in turn. The reserve is funded for the extra stages. Pin
 * traffic with `--users`.
 */
export const liveResponderWrite: Layout = {
  name: 'live-responder-write',
  compared: true,
  inputs: [
    ...liveResponder.inputs,
    { type: 'set', id: 8, setting: 'production access', value: 2 },
    { type: 'fund', tank: 'reserve', amount: 4000 },
  ],
};
