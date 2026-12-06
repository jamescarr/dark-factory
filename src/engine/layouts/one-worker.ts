import type { Layout } from '../layout';

/** One `worker` and nothing else: no source, no gate, no wire. Every ticket is written, prompted, read and merged by hand. */
export const oneWorker: Layout = {
  name: 'one-worker',
  inputs: [{ type: 'open' }, { type: 'place', kind: 'worker mid', x: 0, y: 0 }],
};
