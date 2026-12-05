/**
 * What a part that deploys is set with. `fires` picks when it ships what waits in its queue: only when the
 * player does the `deploy` act, as soon as a change waits, or every `every` minutes.
 */
import type { SettingRow } from './part';

export const TRIGGERS = ['by hand', 'on merge', 'on a schedule'] as const;
export type Trigger = (typeof TRIGGERS)[number];

export const FIRES: SettingRow = { name: 'fires', min: 0, max: TRIGGERS.length - 1, step: 1, value: 0, options: TRIGGERS };

/** Minutes between deploys under `on a schedule`; a day by default. */
export const EVERY: SettingRow = { name: 'every', min: 60, max: 43200, step: 60, value: 1440 };
