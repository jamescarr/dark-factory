import { partRow, passPorts } from '../part';
import { HOLD } from '../signal';

/** Merges the changes that reach it. It looks at nothing and can fail nothing. */
export const merge = partRow({
  kind: 'merge',
  role: 'gate',
  icon: 'merge',
  says: 'Merges the changes that reach it.',
  unlock: 'first deploy',
  ports: [...passPorts('change', 4, false), HOLD],
  capacity: 1,
  time: 2,
  rent: 10,
  merges: true,
});
