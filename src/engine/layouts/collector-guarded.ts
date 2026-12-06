import type { Layout } from '../layout';

/**
 * `collector-live` with a `guardrail` between the collector and the worker: it catches most of the
 * injected requests and turns them away, and bounces some good ones. What it turns away waits in
 * the backlog. Pin traffic with `--users`.
 */
export const collectorGuarded: Layout = {
  name: 'collector-guarded',
  inputs: [
    { type: 'open' },
    { type: 'place', kind: 'feedback collector', x: 0, y: 80 },
    { type: 'place', kind: 'worker top', x: 480, y: 80 },
    { type: 'place', kind: 'merge', x: 720, y: 80 },
    { type: 'place', kind: 'deploy', x: 960, y: 80 },
    { type: 'place', kind: 'production', x: 1200, y: 80 },
    { type: 'place', kind: 'guardrail', x: 240, y: 80 },
    { type: 'wire', from: 1, fromPort: 'requests', to: 6, toPort: 'in' },
    { type: 'wire', from: 6, fromPort: 'done', to: 2, toPort: 'requests' },
    { type: 'wire', from: 2, fromPort: 'done', to: 3, toPort: 'in' },
    { type: 'wire', from: 3, fromPort: 'done', to: 4, toPort: 'in' },
    { type: 'wire', from: 4, fromPort: 'done', to: 5, toPort: 'in' },
    { type: 'set', id: 4, setting: 'fires', value: 2 },
    { type: 'fund', tank: 'root', amount: 3000 },
  ],
};
