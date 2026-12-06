import type { Layout } from '../layout';

/**
 * The simplest factory: a worker, a deploy and production, wired in a line, and nothing else. A
 * prompt on the worker runs one unit of work; its change goes to the deploy, which merges it, and a
 * deploy by hand sends it to production. The deploy is left to fire by hand.
 */
export const promptDeploy: Layout = {
  name: 'prompt-deploy',
  inputs: [
    { type: 'open' },
    { type: 'place', kind: 'worker mid', x: 0, y: 0 },
    { type: 'place', kind: 'deploy', x: 240, y: 0 },
    { type: 'place', kind: 'production', x: 480, y: 0 },
    { type: 'wire', from: 1, fromPort: 'done', to: 2, toPort: 'in' },
    { type: 'wire', from: 2, fromPort: 'done', to: 3, toPort: 'in' },
  ],
};
