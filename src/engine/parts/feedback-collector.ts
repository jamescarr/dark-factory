import { partRow } from '../part';

/**
 * Brings user requests in, noise and all. While users are served it files requests at a rate tied
 * to them (see `systems/requests.ts`); a share repeat an earlier one, a share are loud, a share
 * are bugs filed as requests and a few are injected (see `injection.ts`). Unwired, they wait for
 * the player in the backlog. It costs rent.
 */
export const feedbackCollector = partRow({
  kind: 'feedback collector',
  role: 'source',
  icon: 'feedback-collector',
  says: 'Brings user requests in, noise and all.',
  unlock: 'first subscriber',
  ports: [{ name: 'requests', dir: 'out', carries: 'request' }],
  rent: 40,
  collects: { perUserPerDay: 0.005, duplicates: 0.25, loud: 0.15, bugs: 0.1, injected: 0.05 },
});
