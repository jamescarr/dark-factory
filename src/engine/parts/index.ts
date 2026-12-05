/** Part rows, one line per entry, sorted by kind. */
import type { PartRow } from '../part';
import { fixture } from './fixture';
import { integrationSuite } from './integration-suite';
import { merge } from './merge';
import { review } from './review';
import { unitTests } from './unit-tests';

export const PARTS: readonly PartRow[] = [
  fixture,
  integrationSuite,
  merge,
  review,
  unitTests,
];
