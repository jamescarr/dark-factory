import { partRow } from '../part';
import { SELECT } from '../route';

/** Sends each ticket out of `b` while its `select` input reads 1 or more, else out of `a`. */
export const ticketRouter = partRow({
  kind: 'ticket router',
  role: 'controller',
  icon: 'ticket-router',
  says: 'Sends work down one of two belts, by a signal or a fact.',
  unlock: 'ten merges',
  ports: [
    { name: 'in', dir: 'in', carries: 'ticket', queue: 4 },
    { name: 'a', dir: 'out', carries: 'ticket' },
    { name: 'b', dir: 'out', carries: 'ticket' },
    SELECT,
  ],
  capacity: 4,
  time: 1,
  rent: 5,
  switches: true,
});
