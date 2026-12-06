/** Headless layouts, one line per entry, sorted by name. */
import type { Layout } from '../layout';
import { deployEvery2Days } from './deploy-every-2-days';
import { deployNightly } from './deploy-nightly';
import { empty } from './empty';
import { fanInTurn } from './fan-in-turn';
import { freezeOnAlert } from './freeze-on-alert';
import { fuelStopLayout } from './fuel-stop';
import { gateOnce } from './gate-once';
import { gateTwice } from './gate-twice';
import { gateTwoLenses } from './gate-two-lenses';
import { live } from './live';
import { liveOutage } from './live-outage';
import { livePostmortem } from './live-postmortem';
import { liveResponder } from './live-responder';
import { loop } from './loop';
import { loopEvaluator } from './loop-evaluator';
import { loopHoldout } from './loop-holdout';
import { loopProtected } from './loop-protected';
import { loopStrictLargeTanks } from './loop-strict-large-tanks';
import { loopStrictSmallTanks } from './loop-strict-small-tanks';
import { loopUnprotected } from './loop-unprotected';
import { oneWorker } from './one-worker';
import { promptDeploy } from './prompt-deploy';
import { promptDeployBluegreen } from './prompt-deploy-bluegreen';
import { promptDeployGated } from './prompt-deploy-gated';
import { promptDeployMonitored } from './prompt-deploy-monitored';
import { shipFit } from './ship-fit';
import { shipMisfit } from './ship-misfit';
import { tiers } from './tiers';
import { unwired } from './unwired';

export const LAYOUTS: readonly Layout[] = [
  deployEvery2Days,
  deployNightly,
  empty,
  fanInTurn,
  freezeOnAlert,
  fuelStopLayout,
  gateOnce,
  gateTwice,
  gateTwoLenses,
  live,
  liveOutage,
  livePostmortem,
  liveResponder,
  loop,
  loopEvaluator,
  loopHoldout,
  loopProtected,
  loopStrictLargeTanks,
  loopStrictSmallTanks,
  loopUnprotected,
  oneWorker,
  promptDeploy,
  promptDeployBluegreen,
  promptDeployGated,
  promptDeployMonitored,
  shipFit,
  shipMisfit,
  tiers,
  unwired,
];
