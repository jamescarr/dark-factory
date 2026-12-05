import { partRow } from '../part';
import { EFFORT } from '../roll';

/** The top model tier: slow and dear, and no better than the others on easy tickets. */
export const workerTop = partRow({
  kind: 'worker top',
  role: 'worker',
  ports: [
    { name: 'tickets', dir: 'in', carries: 'ticket', queue: 4 },
    { name: 'rework', dir: 'in', carries: 'change', queue: 2 },
    { name: 'done', dir: 'out', carries: 'change' },
  ],
  capacity: 1,
  time: 60,
  cost: 15,
  model: { tier: 'top', reach: 0.9 },
  settings: [EFFORT],
});
