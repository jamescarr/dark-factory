/** Icon rows, one line per entry, sorted by name. */
import type { PartRow, Role } from '../../engine/part';
import { analytics } from './analytics';
import { controller } from './controller';
import { costMeter } from './cost-meter';
import { deploy } from './deploy';
import { drop } from './drop';
import { featureFlags } from './feature-flags';
import { fixture } from './fixture';
import { gate } from './gate';
import type { Icon } from './icon';
import { integrationSuite } from './integration-suite';
import { lint } from './lint';
import { merge } from './merge';
import { metrics } from './metrics';
import { monitoring } from './monitoring';
import { postmortem } from './postmortem';
import { production } from './production';
import { responder } from './responder';
import { review } from './review';
import { rollback } from './rollback';
import { sensor } from './sensor';
import { source } from './source';
import { staging } from './staging';
import { unitTests } from './unit-tests';
import { worker } from './worker';
import { workerCheap } from './worker-cheap';
import { workerMid } from './worker-mid';
import { workerTop } from './worker-top';

export type { Icon } from './icon';

export const ICONS: readonly Icon[] = [
  analytics,
  controller,
  costMeter,
  deploy,
  drop,
  featureFlags,
  fixture,
  gate,
  integrationSuite,
  lint,
  merge,
  metrics,
  monitoring,
  postmortem,
  production,
  responder,
  review,
  rollback,
  sensor,
  source,
  staging,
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
