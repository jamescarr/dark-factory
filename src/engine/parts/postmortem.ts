import { partRow } from '../part';

/** Turns every incident that closes into a permanent check for its defect class. The check costs the integration suite time and tokens on every change from then on. */
export const postmortem = partRow({
  kind: 'postmortem',
  role: 'controller',
  rent: 40,
  learns: true,
});
