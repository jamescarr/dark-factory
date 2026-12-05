/** A setting's grid. No DOM. */
import type { SettingRow } from '../engine/part';

/** `value` moved onto the setting's grid and into its range. */
export function onGrid(setting: SettingRow, value: number): number {
  const steps = Math.round((value - setting.min) / setting.step);
  const decimals = (String(setting.step).split('.')[1] ?? '').length;
  const gridded = Number((setting.min + steps * setting.step).toFixed(decimals));
  return Math.max(setting.min, Math.min(setting.max, gridded));
}
