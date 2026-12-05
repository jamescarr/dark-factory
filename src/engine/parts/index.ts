/** Part rows, one line per entry, sorted by kind. */
import type { PartRow } from '../part';
import { fixture } from './fixture';
import { workerCheap } from './worker-cheap';
import { workerMid } from './worker-mid';
import { workerTop } from './worker-top';

export const PARTS: readonly PartRow[] = [
  fixture,
  workerCheap,
  workerMid,
  workerTop,
];
