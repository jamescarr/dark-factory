import { partRow } from '../part';
import { LEVEL } from '../route';

/**
 * Guesses how hard each ticket is and picks the tier: a ticket whose estimate reaches the `level`
 * setting goes out of `hard`, any other out of `easy`. Each ticket bills tokens, and the estimate
 * is off by up to `noise` either way.
 */
export const modelRouter = partRow({
  kind: 'model router',
  role: 'controller',
  icon: 'model-router',
  says: 'Guesses how hard a ticket is and picks the tier.',
  unlock: 'hundred subscribers',
  ports: [
    { name: 'in', dir: 'in', carries: 'ticket', queue: 4 },
    { name: 'easy', dir: 'out', carries: 'ticket' },
    { name: 'hard', dir: 'out', carries: 'ticket' },
  ],
  capacity: 2,
  time: 2,
  cost: 2,
  rent: 400,
  settings: [LEVEL],
  estimates: { noise: 0.2 },
});
