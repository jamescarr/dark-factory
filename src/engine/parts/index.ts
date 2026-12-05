/** Part rows, one line per entry, sorted by kind. */
import type { PartRow } from '../part';
import { drop } from './drop';
import { fixture } from './fixture';
import { integrationSuite } from './integration-suite';
import { merge } from './merge';
import { review } from './review';
import { unitTests } from './unit-tests';
import { workerCheap } from './worker-cheap';
import { workerMid } from './worker-mid';
import { workerTop } from './worker-top';

export const PARTS: readonly PartRow[] = [
  drop,
  fixture,
  integrationSuite,
  merge,
  review,
  unitTests,
  workerCheap,
  workerMid,
  workerTop,
];
