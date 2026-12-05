import { partRow } from '../part';
import { EFFORT } from '../roll';

/** The middle model tier. */
export const workerMid = partRow({
  kind: 'worker mid',
  role: 'worker',
  ports: [
    { name: 'tickets', dir: 'in', carries: 'ticket', queue: 4 },
    { name: 'rework', dir: 'in', carries: 'change', queue: 2 },
    { name: 'done', dir: 'out', carries: 'change' },
  ],
  capacity: 1,
  time: 45,
  cost: 4,
  model: { tier: 'mid', reach: 0.6 },
  settings: [EFFORT],
});
