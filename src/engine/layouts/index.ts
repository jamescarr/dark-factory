/** Headless layouts, one line per entry, sorted by name. */
import type { Layout } from '../layout';
import { empty } from './empty';
import { fanInTurn } from './fan-in-turn';
import { gateOnce } from './gate-once';
import { gateTwice } from './gate-twice';
import { gateTwoLenses } from './gate-two-lenses';
import { oneWorker } from './one-worker';
import { tiers } from './tiers';
import { unwired } from './unwired';

export const LAYOUTS: readonly Layout[] = [
  empty,
  fanInTurn,
  gateOnce,
  gateTwice,
  gateTwoLenses,
  oneWorker,
  tiers,
  unwired,
];
