import type { Layout } from '../layout';

/**
 * A feedback collector feeds a top-tier worker with the requests it files, with nothing looking at
 * them: the worker's changes go to merge, a deploy that fires on a schedule, and production. An
 * injected request becomes an injected change, and a steered one that goes live is an incident an
 * agent caused. Pin traffic with `--users`. The root tank is funded for a few hundred runs and
 * then dry, which keeps what ships, and its upkeep, within what the cash bears for half a year.
 */
export const collectorLive: Layout = {
  name: 'collector-live',
  inputs: [
    { type: 'open' },
    { type: 'place', kind: 'feedback collector', x: 0, y: 80 },
    { type: 'place', kind: 'worker top', x: 240, y: 80 },
    { type: 'place', kind: 'merge', x: 480, y: 80 },
    { type: 'place', kind: 'deploy', x: 720, y: 80 },
    { type: 'place', kind: 'production', x: 960, y: 80 },
    { type: 'wire', from: 1, fromPort: 'requests', to: 2, toPort: 'requests' },
    { type: 'wire', from: 2, fromPort: 'done', to: 3, toPort: 'in' },
    { type: 'wire', from: 3, fromPort: 'done', to: 4, toPort: 'in' },
    { type: 'wire', from: 4, fromPort: 'done', to: 5, toPort: 'in' },
    { type: 'set', id: 4, setting: 'fires', value: 2 },
    { type: 'fund', tank: 'root', amount: 3000 },
  ],
};
