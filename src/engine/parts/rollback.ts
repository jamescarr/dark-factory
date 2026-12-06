import { partRow } from '../part';
import { TRIGGER } from '../signal';

/**
 * Puts the last release back: it cuts mitigate to a quarter. While its `trigger` input reads 1 or
 * more it does not wait for a hand: an incident a release opened ends its mitigate stage the minute
 * it gets there.
 */
export const rollback = partRow({
  kind: 'rollback',
  role: 'controller',
  icon: 'rollback',
  says: 'Puts the last release back, cutting mitigation time.',
  unlock: 'first incident',
  ports: [TRIGGER],
  rent: 30,
  cuts: { mitigate: 0.25 },
  rollsBack: true,
});
