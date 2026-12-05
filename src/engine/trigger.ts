/**
 * The settings of a part that does a job the player would otherwise do by hand.
 *
 *   dispatch   a trigger: on, the part pulls a ticket whenever a slot is free; off, a ticket waits
 *              in its queue until the player prompts it
 *   template   how much of the work the part's prompt template wrote down, as the spec clarity of
 *              every run it starts on its own. It starts below a hand prompt's clarity (1) and only
 *              the `improve template` act raises it, one step at a time.
 */
import type { SettingRow } from './part';
import { ROLL } from './roll';

export const DISPATCH: SettingRow = { name: 'dispatch', min: 0, max: 1, step: 1, value: 1, options: ['off', 'on'] };

export const TEMPLATE: SettingRow = {
  name: 'template',
  min: ROLL.wiredClarity,
  max: 0.95,
  step: 0.05,
  value: ROLL.wiredClarity,
  act: 'improve template',
};
