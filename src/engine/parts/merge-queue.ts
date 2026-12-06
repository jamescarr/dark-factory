import { partRow, passPorts } from '../part';

/**
 * Tests each change, one at a time and in order, against what is ahead of it, and is sure to catch a
 * conflict (see `conflict.ts`): the change it catches leaves by `failed`. Its lens `queue` sees
 * nothing else, so every catch rate is 0. It bills `ci` for each change and adds its time to the
 * lead time. A rare flaky failure bounces a change that did not conflict.
 */
export const mergeQueue = partRow({
  kind: 'merge queue',
  role: 'gate',
  icon: 'merge-queue',
  says: 'Tests changes in order and catches conflicts.',
  unlock: 'first conflict',
  ports: passPorts('change', 8, true),
  capacity: 1,
  time: 4,
  cost: 2,
  account: 'ci',
  rent: 40,
  lens: 'queue',
  falsePositiveRate: 0.02,
  precision: 0.9,
  seesConflicts: true,
});
