import { effectRow, type OutsideRow } from '../outside';

/** For twelve hours no worker on one provider's rows starts or finishes a run. */
export const providerOutage: OutsideRow = {
  kind: 'provider outage',
  perDay: 0.015,
  effect: effectRow({ minutes: 720, stopsRuns: true }),
};
