/** Icon rows, one line per entry, sorted by name. */
import type { PartRow, Role } from '../../engine/part';
import { advisor } from './advisor';
import { analytics } from './analytics';
import { autoscaler } from './autoscaler';
import { changeRouter } from './change-router';
import { chaos } from './chaos';
import { chatConnector } from './chat-connector';
import { contextCompactor } from './context-compactor';
import { controller } from './controller';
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
import { gate } from './gate';
import { gateway } from './gateway';
import { guardrail } from './guardrail';
import { holdoutScenarios } from './holdout-scenarios';
import type { Icon } from './icon';
import { idea } from './idea';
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
import { sensor } from './sensor';
import { source } from './source';
import { staging } from './staging';
import { supportDesk } from './support-desk';
import { threshold } from './threshold';
import { ticketRouter } from './ticket-router';
import { trackerConnector } from './tracker-connector';
import { unitTests } from './unit-tests';
import { worker } from './worker';
import { workerCheap } from './worker-cheap';
import { workerMid } from './worker-mid';
import { workerTop } from './worker-top';

export type { Icon } from './icon';

export const ICONS: readonly Icon[] = [
  advisor,
  analytics,
  autoscaler,
  changeRouter,
  chaos,
  chatConnector,
  contextCompactor,
  controller,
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
  gate,
  gateway,
  guardrail,
  holdoutScenarios,
  idea,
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
  sensor,
  source,
  staging,
  supportDesk,
  threshold,
  ticketRouter,
  trackerConnector,
  unitTests,
  worker,
  workerCheap,
  workerMid,
  workerTop,
];

/** The icon of each role, which a row falls back to. Typed by role, so a new role cannot ship without one. */
export const ROLE_ICONS: Record<Role, Icon> = { controller, gate, sensor, source, worker };

const BY_NAME: ReadonlyMap<string, Icon> = new Map(ICONS.map(icon => [icon.name, icon]));

/** The icon a row shows: the one its `icon` names, or its role's when the registry has no such name. */
export function iconFor(row: Pick<PartRow, 'icon' | 'role'>): Icon {
  return BY_NAME.get(row.icon) ?? ROLE_ICONS[row.role];
}

/** Whether a row shows its role's icon and not one of its own. */
export function onRoleIcon(row: Pick<PartRow, 'icon' | 'role'>): boolean {
  return iconFor(row) === ROLE_ICONS[row.role];
}
