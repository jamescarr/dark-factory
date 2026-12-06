import { partRow } from '../part';
import { SCALE } from '../signal';

/**
 * What runs for the users. A release that reaches it goes live, and the features in it are shipped.
 * While its `scale` input reads 1 or more its headroom is tripled, at a cloud bill each day.
 */
export const production = partRow({
  kind: 'production',
  role: 'controller',
  icon: 'production',
  says: 'Runs the released software for the users.',
  ports: [{ name: 'in', dir: 'in', carries: 'release', queue: 4 }, SCALE],
  rent: 50,
  serves: true,
  headroom: 500,
  scaleUp: { factor: 3, perDay: 20 },
});
