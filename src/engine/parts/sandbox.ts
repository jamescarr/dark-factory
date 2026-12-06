import { partRow } from '../part';

/**
 * Contains what an agent breaks. While it is placed, an incident the work of a part caused opens
 * already mitigated: production is down for no minute of it and no reputation is lost. It has no
 * ports: it reads and sends nothing.
 */
export const sandbox = partRow({
  kind: 'sandbox',
  role: 'controller',
  icon: 'sandbox',
  says: 'Contains what an agent breaks.',
  unlock: 'hundred subscribers',
  rent: 150,
  contains: true,
});
