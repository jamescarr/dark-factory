import type { Layout } from '../layout';
import { liveResponderWrite } from './live-responder-write';

/**
 * `live-responder-write` with a `sandbox` placed: the incidents the responder's work causes open
 * already mitigated, so the speed of `write` access stays and production is down for none of them.
 */
export const liveResponderSandboxed: Layout = {
  name: 'live-responder-sandboxed',
  compared: true,
  inputs: [...liveResponderWrite.inputs, { type: 'place', kind: 'sandbox', x: 1200, y: 400 }],
};
