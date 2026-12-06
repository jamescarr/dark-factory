import { partRow, passPorts } from '../part';

/**
 * Looks at each request before any worker does. With its lens `guardrail` it catches an injected
 * request at its catch rate and turns it away by `failed`; it also bounces a good request now and
 * then, at its false positive rate. Both draws are fixed by the seed and the request, so a second
 * guardrail finds nothing the first did not (see `lens.ts`). It has no model, and it costs rent.
 */
export const guardrail = partRow({
  kind: 'guardrail',
  role: 'gate',
  icon: 'guardrail',
  says: 'Stops a request that carries a hidden instruction.',
  unlock: 'first injection',
  ports: passPorts('request', 4, true),
  capacity: 2,
  time: 1,
  cost: 0.2,
  account: 'ci',
  rent: 60,
  lens: 'guardrail',
  falsePositiveRate: 0.05,
  screens: { catches: 0.8 },
});
