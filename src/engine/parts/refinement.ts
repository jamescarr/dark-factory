import { partRow } from '../part';
import { DEPTH } from '../roll';
import { HOLD } from '../signal';
import { TANK } from '../tank';

/**
 * Turns a vague request into a clear ticket. It takes requests and, for tokens and time, hands
 * back a ticket with the same number whose clarity is the one its `depth` setting names (see
 * `systems/flow.ts`): shallow, standard or deep, each clearer and dearer than the one before. It
 * rolls no change. A request already clearer than that stays as clear as it was. A request it
 * cannot pay for waits; one that has used up its tokens leaves by `gave up`, still a request.
 */
export const refinement = partRow({
  kind: 'refinement',
  role: 'worker',
  icon: 'refinement',
  says: 'Turns a vague request into a clear ticket.',
  unlock: 'ten merges',
  ports: [
    { name: 'requests', dir: 'in', carries: 'request', queue: 4 },
    { name: 'done', dir: 'out', carries: 'ticket' },
    { name: 'gave up', dir: 'out', carries: 'request' },
    HOLD,
  ],
  capacity: 1,
  time: 20,
  cost: 2,
  model: { tier: 'refinement', reach: 0.9, provider: 'south', context: 200 },
  settings: [DEPTH, TANK],
  refines: { clarity: [0.6, 0.8, 0.95] },
});
