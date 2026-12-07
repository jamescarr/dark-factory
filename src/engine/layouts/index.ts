/** Headless layouts, one line per entry, sorted by name. */
import type { Layout } from '../layout';
import { advisedCheap } from './advised-cheap';
import { advisedTop } from './advised-top';
import { allFeatures } from './all-features';
import { askChat } from './ask-chat';
import { askTracker } from './ask-tracker';
import { autoRollback } from './auto-rollback';
import { backlogPull } from './backlog-pull';
import { backlogWrite } from './backlog-write';
import { backlogWriteGuarded } from './backlog-write-guarded';
import { bigTickets } from './big-tickets';
import { bigTicketsCompacted } from './big-tickets-compacted';
import { bigTicketsNotes } from './big-tickets-notes';
import { budgetFreeze } from './budget-freeze';
import { collector } from './collector';
import { collectorGuarded } from './collector-guarded';
import { collectorLive } from './collector-live';
import { deployEvery2Days } from './deploy-every-2-days';
import { deployNightly } from './deploy-nightly';
import { empty } from './empty';
import { fanInTurn } from './fan-in-turn';
import { freezeOnAlert } from './freeze-on-alert';
import { fuelStopLayout } from './fuel-stop';
import { gateOnce } from './gate-once';
import { gateTwice } from './gate-twice';
import { gateTwoLenses } from './gate-two-lenses';
import { holdOnBurn } from './hold-on-burn';
import { live } from './live';
import { liveAutoscaled } from './live-autoscaled';
import { liveChaos } from './live-chaos';
import { liveChaosSandboxed } from './live-chaos-sandboxed';
import { liveEvals } from './live-evals';
import { liveGateway } from './live-gateway';
import { liveInstrumented } from './live-instrumented';
import { liveOutage } from './live-outage';
import { livePostmortem } from './live-postmortem';
import { liveResponder } from './live-responder';
import { liveResponderSandboxed } from './live-responder-sandboxed';
import { liveResponderWrite } from './live-responder-write';
import { liveSupported } from './live-supported';
import { liveTwin } from './live-twin';
import { loop } from './loop';
import { loopEvaluator } from './loop-evaluator';
import { loopGardened } from './loop-gardened';
import { loopHoldout } from './loop-holdout';
import { loopKnowledge } from './loop-knowledge';
import { loopKnowledgeGardened } from './loop-knowledge-gardened';
import { loopProtected } from './loop-protected';
import { loopStrictLargeTanks } from './loop-strict-large-tanks';
import { loopStrictSmallTanks } from './loop-strict-small-tanks';
import { loopUnprotected } from './loop-unprotected';
import { loopUnprotectedMutation } from './loop-unprotected-mutation';
import { mixedWork } from './mixed-work';
import { noQuestions } from './no-questions';
import { oneWorker } from './one-worker';
import { planned } from './planned';
import { promptDeploy } from './prompt-deploy';
import { promptDeployBluegreen } from './prompt-deploy-bluegreen';
import { promptDeployGated } from './prompt-deploy-gated';
import { promptDeployMonitored } from './prompt-deploy-monitored';
import { refinedMid } from './refined-mid';
import { routedTiers } from './routed-tiers';
import { shipEnterprise } from './ship-enterprise';
import { shipFit } from './ship-fit';
import { shipFlood } from './ship-flood';
import { shipMisfit } from './ship-misfit';
import { tiers } from './tiers';
import { twoStrikes } from './two-strikes';
import { unadvisedCheap } from './unadvised-cheap';
import { unplanned } from './unplanned';
import { unwired } from './unwired';
import { vagueTop } from './vague-top';
import { wideFrontNarrowGate } from './wide-front-narrow-gate';
import { wideLoop } from './wide-loop';
import { wideLoopQueued } from './wide-loop-queued';

export const LAYOUTS: readonly Layout[] = [
  advisedCheap,
  advisedTop,
  allFeatures,
  askChat,
  askTracker,
  autoRollback,
  backlogPull,
  backlogWrite,
  backlogWriteGuarded,
  bigTickets,
  bigTicketsCompacted,
  bigTicketsNotes,
  budgetFreeze,
  collector,
  collectorGuarded,
  collectorLive,
  deployEvery2Days,
  deployNightly,
  empty,
  fanInTurn,
  freezeOnAlert,
  fuelStopLayout,
  gateOnce,
  gateTwice,
  gateTwoLenses,
  holdOnBurn,
  live,
  liveAutoscaled,
  liveChaos,
  liveChaosSandboxed,
  liveEvals,
  liveGateway,
  liveInstrumented,
  liveOutage,
  livePostmortem,
  liveResponder,
  liveResponderSandboxed,
  liveResponderWrite,
  liveSupported,
  liveTwin,
  loop,
  loopEvaluator,
  loopGardened,
  loopHoldout,
  loopKnowledge,
  loopKnowledgeGardened,
  loopProtected,
  loopStrictLargeTanks,
  loopStrictSmallTanks,
  loopUnprotected,
  loopUnprotectedMutation,
  mixedWork,
  noQuestions,
  oneWorker,
  planned,
  promptDeploy,
  promptDeployBluegreen,
  promptDeployGated,
  promptDeployMonitored,
  refinedMid,
  routedTiers,
  shipEnterprise,
  shipFit,
  shipFlood,
  shipMisfit,
  tiers,
  twoStrikes,
  unadvisedCheap,
  unplanned,
  unwired,
  vagueTop,
  wideFrontNarrowGate,
  wideLoop,
  wideLoopQueued,
];
