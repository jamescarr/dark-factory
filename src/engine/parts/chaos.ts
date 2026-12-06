import { RATE } from '../chaos';
import { partRow } from '../part';

/**
 * Fires the latent defects in production on purpose, each night at the hour traffic is lowest, each
 * at the chance its `rate` setting names. A defect it fires opens an incident while few users are
 * watching, and is not left to fire at midday. It has no ports: it reads and sends nothing.
 */
export const chaos = partRow({
  kind: 'chaos',
  role: 'controller',
  icon: 'chaos',
  says: 'Fires hidden defects at the quiet hour, while few users watch.',
  unlock: 'hundred subscribers',
  rent: 40,
  settings: [RATE],
  provokes: true,
});
