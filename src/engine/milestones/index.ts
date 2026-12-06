/** Milestone rows, one line per entry, sorted by file name. */
import type { MilestoneRow } from '../milestone';
import { fiftyMerges } from './fifty-merges';
import { firstBadDependency } from './first-bad-dependency';
import { firstConflict } from './first-conflict';
import { firstDeploy } from './first-deploy';
import { firstIncident } from './first-incident';
import { firstInjection } from './first-injection';
import { firstModelEvent } from './first-model-event';
import { firstProviderOutage } from './first-provider-outage';
import { firstSubscriber } from './first-subscriber';
import { firstTrafficSpike } from './first-traffic-spike';
import { hundredSubscribers } from './hundred-subscribers';
import { tenMerges } from './ten-merges';

export const MILESTONES: readonly MilestoneRow[] = [
  fiftyMerges,
  firstBadDependency,
  firstConflict,
  firstDeploy,
  firstIncident,
  firstInjection,
  firstModelEvent,
  firstProviderOutage,
  firstSubscriber,
  firstTrafficSpike,
  hundredSubscribers,
  tenMerges,
];
