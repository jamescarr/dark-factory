import { partRow } from '../part';

/** Takes work off the board for good: whatever reaches it is discarded. Wire a `gave up` port to it to drop what a loop could not finish. */
export const drop = partRow({
  kind: 'drop',
  role: 'gate',
  ports: [{ name: 'in', dir: 'in', carries: 'change', queue: 4 }],
  capacity: 4,
  time: 1,
  drops: true,
});
