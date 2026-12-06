/**
 * The setting of a gate with a model that reworks what it fails: it fixes the change itself and
 * looks again, up to `rounds` looks in all. With 1 it never reworks.
 */
import type { SettingRow } from './part';

export const ROUNDS: SettingRow = { name: 'rounds', min: 1, max: 5, step: 1, value: 3 };
