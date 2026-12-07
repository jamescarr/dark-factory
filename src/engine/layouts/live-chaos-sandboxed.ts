import type { Layout } from '../layout';
import { liveChaos } from './live-chaos';

/**
 * `live-chaos` with the responder (part 8) given `write` access to production, and a `sandbox`
 * placed: chaos finds the defects at the quiet hour, the responder works the incidents in a third
 * of the time, and the incidents its work causes open already mitigated. The most parts of any
 * layout on this line, so it pays only once enough users are watching for the rent to come back.
 * Pin traffic with `--users`.
 */
export const liveChaosSandboxed: Layout = {
  name: 'live-chaos-sandboxed',
  compared: true,
  inputs: [
    ...liveChaos.inputs,
    { type: 'set', id: 8, setting: 'production access', value: 2 },
    { type: 'place', kind: 'sandbox', x: 1400, y: 900 },
  ],
};
