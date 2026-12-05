import { effectRow, type OutsideRow } from '../outside';

/** For a week the next three changes a worker finishes carry an operability defect that review on the model lens cannot see. */
export const badDependency: OutsideRow = {
  kind: 'bad dependency',
  perDay: 0.01,
  effect: effectRow({ minutes: 10080, plant: { count: 3, field: 'operability', quality: 0.2, unseenBy: 'model' } }),
};
