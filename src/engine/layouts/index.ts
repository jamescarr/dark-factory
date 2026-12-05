/** Headless layouts, one line per entry, sorted by name. */
import type { Layout } from '../layout';
import { deployEvery2Days } from './deploy-every-2-days';
import { deployNightly } from './deploy-nightly';
import { empty } from './empty';
import { fanInTurn } from './fan-in-turn';
import { gateOnce } from './gate-once';
import { gateTwice } from './gate-twice';
import { gateTwoLenses } from './gate-two-lenses';
import { live } from './live';
import { liveOutage } from './live-outage';
import { loop } from './loop';
import { loopStrictLargeTanks } from './loop-strict-large-tanks';
import { loopStrictSmallTanks } from './loop-strict-small-tanks';
import { oneWorker } from './one-worker';
import { shipFit } from './ship-fit';
import { shipMisfit } from './ship-misfit';
import { tiers } from './tiers';
import { unwired } from './unwired';

export const LAYOUTS: readonly Layout[] = [
  deployEvery2Days,
  deployNightly,
  empty,
  fanInTurn,
  gateOnce,
  gateTwice,
  gateTwoLenses,
  live,
  liveOutage,
  loop,
  loopStrictLargeTanks,
  loopStrictSmallTanks,
  oneWorker,
  shipFit,
  shipMisfit,
  tiers,
  unwired,
];
