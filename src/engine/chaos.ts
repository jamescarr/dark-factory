/**
 * Chaos. A part whose row `provokes` fires the latent defects in production on purpose, once a
 * night at the hour traffic is lowest (`QUIET_HOUR`): each defect fires at the chance its `rate`
 * setting names, whatever the users or the features. A defect fired this way opens an incident like
 * any other, at that hour's traffic, and is no longer latent for the day to deal a chance to. See
 * `systems/chaos.ts`.
 *
 * Placeholder numbers until the balance bullet.
 */
import type { SettingRow } from './part';

/** The setting of a part that provokes: the chance each latent defect fires on a night. */
export const RATE: SettingRow = { name: 'rate', min: 0.05, max: 1, step: 0.05, value: 0.25 };
