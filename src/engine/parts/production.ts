import { partRow } from '../part';

/** What runs for the users. A release that reaches it goes live, and the features in it are shipped. */
export const production = partRow({
  kind: 'production',
  role: 'controller',
  ports: [{ name: 'in', dir: 'in', carries: 'release', queue: 4 }],
  rent: 50,
  serves: true,
  headroom: 500,
});
