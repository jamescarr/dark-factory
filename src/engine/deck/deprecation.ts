import { marketRow, type OutsideRow } from '../outside';

/**
 * The oldest version of a model tier still in use is announced to stop in thirty days. From that day
 * a worker still on it runs no more until it is swapped to a version that is out. It lands only on a
 * tier that has a newer version to move to.
 */
export const deprecation: OutsideRow = {
  kind: 'deprecation',
  perDay: 0.006,
  market: marketRow({ op: 'notice', days: 30 }),
};
