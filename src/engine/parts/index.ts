/** Part rows, one line per entry, sorted by kind. */
import type { PartRow } from '../part';
import { advisor } from './advisor';
import { analytics } from './analytics';
import { autoscaler } from './autoscaler';
import { changeRouter } from './change-router';
import { chaos } from './chaos';
import { chatConnector } from './chat-connector';
import { contextCompactor } from './context-compactor';
import { costMeter } from './cost-meter';
import { deploy } from './deploy';
import { digitalTwin } from './digital-twin';
import { docGardener } from './doc-gardener';
import { drop } from './drop';
import { errorBudget } from './error-budget';
import { evalSuite } from './eval-suite';
import { evaluator } from './evaluator';
import { featureFlags } from './feature-flags';
import { feedbackCollector } from './feedback-collector';
import { fixture } from './fixture';
import { fuelStop } from './fuel-stop';
import { gateway } from './gateway';
import { guardrail } from './guardrail';
import { holdoutScenarios } from './holdout-scenarios';
import { integrationSuite } from './integration-suite';
import { join } from './join';
import { knowledgeBase } from './knowledge-base';
import { lint } from './lint';
import { merge } from './merge';
import { mergeQueue } from './merge-queue';
import { metrics } from './metrics';
import { modelRouter } from './model-router';
import { monitoring } from './monitoring';
import { mutationTesting } from './mutation-testing';
import { notesFile } from './notes-file';
import { planner } from './planner';
import { postmortem } from './postmortem';
import { production } from './production';
import { refinement } from './refinement';
import { responder } from './responder';
import { review } from './review';
import { rollback } from './rollback';
import { sandbox } from './sandbox';
import { staging } from './staging';
import { supportDesk } from './support-desk';
import { threshold } from './threshold';
import { ticketRouter } from './ticket-router';
import { trackerConnector } from './tracker-connector';
import { unitTests } from './unit-tests';
import { workerCheap } from './worker-cheap';
import { workerMid } from './worker-mid';
import { workerTop } from './worker-top';

export const PARTS: readonly PartRow[] = [
  advisor,
  analytics,
  autoscaler,
  changeRouter,
  chaos,
  chatConnector,
  contextCompactor,
  costMeter,
  deploy,
  digitalTwin,
  docGardener,
  drop,
  errorBudget,
  evalSuite,
  evaluator,
  featureFlags,
  feedbackCollector,
  fixture,
  fuelStop,
  gateway,
  guardrail,
  holdoutScenarios,
  integrationSuite,
  join,
  knowledgeBase,
  lint,
  merge,
  mergeQueue,
  metrics,
  modelRouter,
  monitoring,
  mutationTesting,
  notesFile,
  planner,
  postmortem,
  production,
  refinement,
  responder,
  review,
  rollback,
  sandbox,
  staging,
  supportDesk,
  threshold,
  ticketRouter,
  trackerConnector,
  unitTests,
  workerCheap,
  workerMid,
  workerTop,
];
