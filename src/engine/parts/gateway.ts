import { partRow } from '../part';

/**
 * Sits in front of the providers. While it is placed, a run on a worker whose provider is out goes
 * on at another provider: it bills `premium` times the tokens and keeps `reach` of its model's
 * reach, so the work is done and not as well. A run a part starts on its own from the template it
 * ran from last time bills `cache` fewer tokens. It has no ports: placing it is enough.
 */
export const gateway = partRow({
  kind: 'gateway',
  role: 'controller',
  icon: 'gateway',
  says: 'Moves runs to another provider during an outage.',
  unlock: 'first provider outage',
  rent: 200,
  gateway: { premium: 2, reach: 0.7, cache: 0.3 },
});
