import { effectRow, type OutsideRow } from '../outside';

/** For three days the integration suite fails more good changes. */
export const flakyCi: OutsideRow = {
  kind: 'flaky ci',
  perDay: 0.02,
  effect: effectRow({ minutes: 4320, flake: { lens: 'integration suite', add: 0.25 } }),
};
