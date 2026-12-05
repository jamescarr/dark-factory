import { effectRow, type OutsideRow } from '../outside';

/** Bills the cloud account every day until someone responds. */
export const costSpike: OutsideRow = {
  kind: 'cost spike',
  perDay: 0.015,
  effect: effectRow({ bill: { account: 'cloud', perDay: 100 } }),
};
