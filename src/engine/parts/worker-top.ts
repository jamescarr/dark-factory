import { ADVICE } from '../advice';
import { partRow } from '../part';
import { EFFORT } from '../roll';
import { HOLD } from '../signal';
import { TANK } from '../tank';
import { ASK_BELOW, WAIT } from '../questions';
import { MIX, ORDER, TAKES, TOOLS } from '../tracker';
import { DISPATCH, TEMPLATE } from '../trigger';
import { VERSION } from '../versions';

/** The top model tier: slow and dear, and no better than the others on easy tickets. */
export const workerTop = partRow({
  kind: 'worker top',
  role: 'worker',
  icon: 'worker-top',
  says: 'A top model tier: slow and dear, and able to reach hard tickets.',
  unlock: 'hundred subscribers',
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
  time: 60,
  cost: 15,
  model: { tier: 'top', reach: 0.9, provider: 'north', context: 400 },
  settings: [EFFORT, DISPATCH, TEMPLATE, VERSION, TAKES, ORDER, MIX, ASK_BELOW, WAIT, { ...TANK, value: 150 }],
});
