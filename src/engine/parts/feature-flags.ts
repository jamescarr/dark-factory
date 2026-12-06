import { partRow } from '../part';

/** Turns a feature off without a release: it cuts mitigate to a half. */
export const featureFlags = partRow({
  kind: 'feature flags',
  role: 'controller',
  icon: 'feature-flags',
  says: 'Turns a feature off without a release.',
  unlock: 'first incident',
  rent: 40,
  cuts: { mitigate: 0.5 },
});
