import { effectRow, type OutsideRow } from '../outside';

/** For two days traffic is three times what it was; past production's headroom it is an outage. */
export const trafficSpike: OutsideRow = {
  kind: 'traffic spike',
  perDay: 0.02,
  effect: effectRow({ minutes: 2880, traffic: 3 }),
};
