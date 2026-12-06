import type { Layout } from '../layout';

/**
 * `prompt-deploy` with unit tests and lint between the worker and the deploy. A change that either
 * fails goes back to the worker for another run; one that passes both goes on to the deploy.
 */
export const promptDeployGated: Layout = {
  name: 'prompt-deploy-gated',
  inputs: [
    { type: 'open' },
    { type: 'place', kind: 'worker mid', x: 0, y: 0 },
    { type: 'place', kind: 'deploy', x: 720, y: 0 },
    { type: 'place', kind: 'production', x: 960, y: 0 },
    { type: 'place', kind: 'unit tests', x: 240, y: 0 },
    { type: 'place', kind: 'lint', x: 480, y: 0 },
    { type: 'wire', from: 1, fromPort: 'done', to: 4, toPort: 'in' },
    { type: 'wire', from: 4, fromPort: 'done', to: 5, toPort: 'in' },
    { type: 'wire', from: 5, fromPort: 'done', to: 2, toPort: 'in' },
    { type: 'wire', from: 2, fromPort: 'done', to: 3, toPort: 'in' },
    { type: 'wire', from: 4, fromPort: 'failed', to: 1, toPort: 'rework' },
    { type: 'wire', from: 5, fromPort: 'failed', to: 1, toPort: 'rework' },
  ],
};
