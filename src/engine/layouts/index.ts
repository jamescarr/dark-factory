/** Headless layouts, one line per entry, sorted by name. */
import type { Layout } from '../layout';
import { empty } from './empty';
import { fanInTurn } from './fan-in-turn';
import { gateOnce } from './gate-once';
import { gateTwice } from './gate-twice';
import { gateTwoLenses } from './gate-two-lenses';
import { loop } from './loop';
import { loopStrictLargeTanks } from './loop-strict-large-tanks';
import { loopStrictSmallTanks } from './loop-strict-small-tanks';
import { shipFit } from './ship-fit';
import { shipMisfit } from './ship-misfit';
import { tiers } from './tiers';
import { unwired } from './unwired';

export const LAYOUTS: readonly Layout[] = [
  empty,
  fanInTurn,
  gateOnce,
  gateTwice,
  gateTwoLenses,
  loop,
  loopStrictLargeTanks,
  loopStrictSmallTanks,
  shipFit,
  shipMisfit,
  tiers,
  unwired,
];
