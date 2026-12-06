import { marketRow, type OutsideRow } from '../outside';

/**
 * A model tier gets a new version, better and cheaper on paper: it reaches a little further and bills
 * a share fewer tokens. At a seeded chance one of its quality fields is worse than the version before.
 */
export const newModel: OutsideRow = {
  kind: 'new model',
  perDay: 0.03,
  market: marketRow({ op: 'new', reach: 0.05, price: 0.85, worse: 0.5, by: 0.35 }),
};
