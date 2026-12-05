/** Part rows, one line per entry, sorted by kind. */
import type { PartRow } from '../part';
import { deploy } from './deploy';
import { drop } from './drop';
import { featureFlags } from './feature-flags';
import { fixture } from './fixture';
import { integrationSuite } from './integration-suite';
import { lint } from './lint';
import { merge } from './merge';
import { monitoring } from './monitoring';
import { postmortem } from './postmortem';
import { production } from './production';
import { responder } from './responder';
import { review } from './review';
import { rollback } from './rollback';
import { staging } from './staging';
import { unitTests } from './unit-tests';
import { workerCheap } from './worker-cheap';
import { workerMid } from './worker-mid';
import { workerTop } from './worker-top';

export const PARTS: readonly PartRow[] = [
  deploy,
  drop,
  featureFlags,
  fixture,
  integrationSuite,
  lint,
  merge,
  monitoring,
  postmortem,
  production,
  responder,
  review,
  rollback,
  staging,
  unitTests,
  workerCheap,
  workerMid,
  workerTop,
];
