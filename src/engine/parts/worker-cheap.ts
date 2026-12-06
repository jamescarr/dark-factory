import { ADVICE } from '../advice';
import { partRow } from '../part';
import { EFFORT } from '../roll';
import { HOLD } from '../signal';
import { TANK } from '../tank';
import { ASK_BELOW, WAIT } from '../questions';
import { MIX, ORDER, TAKES, TOOLS } from '../tracker';
import { DISPATCH, TEMPLATE } from '../trigger';
import { VERSION } from '../versions';

/** The cheap model tier: quick, cheap, and out of its depth on hard tickets. */
export const workerCheap = partRow({
  kind: 'worker cheap',
  role: 'worker',
  icon: 'worker-cheap',
  says: 'A cheap model tier: quick, and out of its depth on hard tickets.',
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
  time: 30,
  cost: 1,
  model: { tier: 'cheap', reach: 0.3, provider: 'north', context: 150 },
  settings: [EFFORT, DISPATCH, TEMPLATE, VERSION, TAKES, ORDER, MIX, ASK_BELOW, WAIT, { ...TANK, value: 10 }],
});
