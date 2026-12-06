/** Icon rows, one line per entry, sorted by name. */
import type { PartRow, Role } from '../../engine/part';
import { controller } from './controller';
import { gate } from './gate';
import type { Icon } from './icon';
import { sensor } from './sensor';
import { source } from './source';
import { worker } from './worker';
import { workerCheap } from './worker-cheap';
import { workerMid } from './worker-mid';
import { workerTop } from './worker-top';

export type { Icon } from './icon';

export const ICONS: readonly Icon[] = [
  controller,
  gate,
  sensor,
  source,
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
