import type { OutsideRow } from '../outside';

/**
 * A competitor ships what users have been asking for. The request in the backlog that users seem to
 * want most keeps a fifth of its true value; it opens no incident and changes nothing else.
 */
export const competitorShips: OutsideRow = {
  kind: 'competitor ships',
  perDay: 0.01,
  competitor: { keeps: 0.2 },
};
