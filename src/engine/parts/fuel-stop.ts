import { partRow } from '../part';
import { FLOOR } from '../tank';

/**
 * Reads the root tank itself, with no sensor and no lag. Its `stop` output is 1 while the root holds
 * less than its `floor` share of what it has been filled with, else 0. Wired to a worker's `hold`,
 * it stops new runs before the tank is dry.
 */
export const fuelStop = partRow({
  kind: 'fuel stop',
  role: 'controller',
  icon: 'fuel-stop',
  says: 'Stops new runs before the token tank is dry.',
  unlock: 'ten merges',
  ports: [{ name: 'stop', dir: 'out', carries: 'signal' }],
  rent: 10,
  settings: [FLOOR],
  gauges: true,
});
