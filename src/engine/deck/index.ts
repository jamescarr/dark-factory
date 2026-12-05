/** Outside events, one line per entry, sorted by kind. */
import type { OutsideRow } from '../outside';
import { badDependency } from './bad-dependency';
import { costSpike } from './cost-spike';
import { expiredCertificate } from './expired-certificate';
import { flakyCi } from './flaky-ci';
import { providerOutage } from './provider-outage';
import { trafficSpike } from './traffic-spike';

export const DECK: readonly OutsideRow[] = [
  badDependency,
  costSpike,
  expiredCertificate,
  flakyCi,
  providerOutage,
  trafficSpike,
];
