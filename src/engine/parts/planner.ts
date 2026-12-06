import { partRow } from '../part';
import { EFFORT } from '../roll';
import { HOLD } from '../signal';
import { TANK } from '../tank';

/**
 * Splits a large ticket into child tickets that share a plan (see `plan.ts` and `systems/flow.ts`).
 * It takes tickets and, for tokens and time, hands back `PLAN.pieces` tickets a size smaller in
 * place of each large one; any other ticket passes on as it was. It rolls no change, and the plan
 * can be wrong: the likelier the less its model reaches and the vaguer the ticket is. A ticket it
 * cannot pay for waits; one that has used up its tokens leaves by `gave up`, still a ticket.
 */
export const planner = partRow({
  kind: 'planner',
  role: 'worker',
  icon: 'planner',
  says: 'Splits a big ticket into small ones.',
  unlock: 'fifty merges',
  ports: [
    { name: 'tickets', dir: 'in', carries: 'ticket', queue: 4 },
    { name: 'done', dir: 'out', carries: 'ticket' },
    { name: 'gave up', dir: 'out', carries: 'ticket' },
    HOLD,
  ],
  capacity: 1,
  time: 30,
  cost: 3,
  model: { tier: 'planner', reach: 0.6, provider: 'south', context: 200 },
  settings: [EFFORT, TANK],
  plans: true,
});
