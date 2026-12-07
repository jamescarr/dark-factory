import { ADVICE } from '../advice';
import { partRow } from '../part';
import { EFFORT } from '../roll';
import { HOLD } from '../signal';
import { TANK } from '../tank';
import { ASK_BELOW, WAIT } from '../questions';
import { MIX, ORDER, TAKES, TOOLS } from '../tracker';
import { DISPATCH, TEMPLATE } from '../trigger';
import { VERSION } from '../versions';

/** The middle model tier. */
export const workerMid = partRow({
  kind: 'worker mid',
  role: 'worker',
  icon: 'worker-mid',
  says: 'A middle model tier: steadier than cheap, cheaper than top.',
  unlock: 'first subscriber',
  ports: [
    { name: 'rework', dir: 'in', carries: 'change', queue: 2 },
    { name: 'tickets', dir: 'in', carries: 'ticket', queue: 4 },
    { name: 'requests', dir: 'in', carries: 'request', queue: 4 },
    { name: 'done', dir: 'out', carries: 'change' },
    { name: 'gave up', dir: 'out', carries: 'change' },
    HOLD,
    ADVICE,
    TOOLS,
  ],
  capacity: 1,
  time: 45,
  cost: 4,
  model: { tier: 'mid', reach: 0.6, provider: 'south', context: 200 },
  settings: [EFFORT, DISPATCH, TEMPLATE, VERSION, TAKES, ORDER, MIX, ASK_BELOW, WAIT, TANK],
});
