import { partRow } from '../part';
import { SELECT } from '../route';

/** Sends each change out of `b` while its `select` input reads 1 or more, else out of `a`. */
export const changeRouter = partRow({
  kind: 'change router',
  role: 'controller',
  icon: 'change-router',
  says: 'Sends work down one of two belts, by a signal or a fact.',
  unlock: 'ten merges',
  ports: [
    { name: 'in', dir: 'in', carries: 'change', queue: 4 },
    { name: 'a', dir: 'out', carries: 'change' },
    { name: 'b', dir: 'out', carries: 'change' },
    SELECT,
  ],
  capacity: 4,
  time: 1,
  rent: 5,
  switches: true,
});
