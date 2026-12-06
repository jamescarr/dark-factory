/** Outside events, one line per entry, sorted by kind. */
import type { OutsideRow } from '../outside';
import { badDependency } from './bad-dependency';
import { competitorShips } from './competitor-ships';
import { costSpike } from './cost-spike';
import { deprecation } from './deprecation';
import { expiredCertificate } from './expired-certificate';
import { flakyCi } from './flaky-ci';
import { newModel } from './new-model';
import { providerOutage } from './provider-outage';
import { silentUpdate } from './silent-update';
import { trafficSpike } from './traffic-spike';

export const DECK: readonly OutsideRow[] = [
  badDependency,
  competitorShips,
  costSpike,
  deprecation,
  expiredCertificate,
  flakyCi,
  newModel,
  providerOutage,
  silentUpdate,
  trafficSpike,
];
