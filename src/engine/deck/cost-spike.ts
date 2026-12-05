import { effectRow, type OutsideRow } from '../outside';

/**
 * Bills the cloud account every day until someone responds. A day's bill is small enough that a
 * spike or two nobody answers cannot end a run that ships all season.
 */
export const costSpike: OutsideRow = {
  kind: 'cost spike',
  perDay: 0.015,
  effect: effectRow({ bill: { account: 'cloud', perDay: 50 } }),
};
