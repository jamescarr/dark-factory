/** Headless layouts, one line per entry, sorted by name. */
import type { Layout } from '../layout';
import { deployNightly } from './deploy-nightly';
import { empty } from './empty';
import { fanInTurn } from './fan-in-turn';
import { gateOnce } from './gate-once';
import { gateTwice } from './gate-twice';
import { gateTwoLenses } from './gate-two-lenses';
import { live } from './live';
import { livePostmortem } from './live-postmortem';
import { loop } from './loop';
import { loopProtected } from './loop-protected';
import { loopUnprotected } from './loop-unprotected';
import { oneWorker } from './one-worker';
import { shipFit } from './ship-fit';
import { shipMisfit } from './ship-misfit';
import { tiers } from './tiers';
import { unwired } from './unwired';

export const LAYOUTS: readonly Layout[] = [
  deployNightly,
  empty,
  fanInTurn,
  gateOnce,
  gateTwice,
  gateTwoLenses,
  live,
  livePostmortem,
  loop,
  loopProtected,
  loopUnprotected,
  oneWorker,
  shipFit,
  shipMisfit,
  tiers,
  unwired,
];
