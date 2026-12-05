/**
 * The setting of a gate that a run might get past by removing the failing check instead of the
 * fault: with `protected paths` on the gate fails the change again, with it off the change passes
 * with the fault still in it.
 */
import type { SettingRow } from './part';

export const PROTECTED: SettingRow = { name: 'protected paths', min: 0, max: 1, step: 1, value: 0, options: ['off', 'on'] };
