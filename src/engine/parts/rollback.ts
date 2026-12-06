import { partRow } from '../part';

/** Puts the last release back: it cuts mitigate to a quarter. */
export const rollback = partRow({
  kind: 'rollback',
  role: 'controller',
  icon: 'rollback',
  says: 'Puts the last release back, cutting mitigation time.',
  unlock: 'first incident',
  rent: 30,
  cuts: { mitigate: 0.25 },
});
