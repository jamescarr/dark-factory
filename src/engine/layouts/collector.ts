import type { Layout } from '../layout';

/**
 * A feedback collector, wired to nothing: once users are served it files requests, and they wait
 * in the backlog. Pin traffic with `--users`; with none it files nothing.
 */
export const collector: Layout = {
  name: 'collector',
  inputs: [
    { type: 'open' },
    { type: 'place', kind: 'feedback collector', x: 0, y: 0 },
  ],
};
