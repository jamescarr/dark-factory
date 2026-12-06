/**
 * The error budget. Production may be down for a share of any 30 days, as its objective says: 99%
 * up leaves 432 minutes, 99.5% leaves 216 and 99.9% leaves 43.2. The budget left is what is left of
 * that after the outage minutes of the last 30 days (today and the 29 days before it), as
 * `outage` reads them from the truth: a part that keeps the budget needs no sensor. An outage day
 * leaves the window when 30 days have passed, so a spent budget comes back by itself. A part whose
 * row `budgets` sends 1 down its signal output while the budget is gone, else 0. See
 * `systems/error-budget.ts`.
 *
 * Placeholder numbers until the balance bullet.
 */
import { CLOCK } from './clock';
import type { Station } from './factory';
import type { SettingRow } from './part';
import type { World } from './world';

/** Days in the window the budget is kept over. */
export const WINDOW_DAYS = CLOCK.daysPerMonth;

/** The objectives a part may keep, in percent up: the setting's value is an index into this list. */
export const OBJECTIVES: readonly number[] = [99, 99.5, 99.9];

/** The setting of a part that keeps a budget: how much of the 30 days production must be up. */
export const OBJECTIVE: SettingRow = { name: 'objective', min: 0, max: OBJECTIVES.length - 1, step: 1, value: 0, options: OBJECTIVES.map(percent => `${percent}%`) };

/** The outage minutes an objective allows in a window. */
export function allowance(objective: number): number {
  const down = 1000 - Math.round(OBJECTIVES[objective]! * 10);
  return (WINDOW_DAYS * CLOCK.minutesPerDay * down) / 1000;
}

/** What the `error-budget` system keeps: the outage minutes of each finished day, and the window's total. */
export interface Spend {
  /** The day the totals are for; -1 before the first minute. */
  day: number;
  /** Outage minutes of each finished day, by day. */
  readonly days: number[];
  /** Outage minutes of the days before today that are still in the window. */
  prior: number;
  /** Outage minutes so far today. */
  today: number;
}

/** The objective a placed part keeps, an index into `OBJECTIVES`. */
export function objectiveOf(station: Station): number {
  return station.settings[OBJECTIVE.name] ?? OBJECTIVE.value;
}

/** Outage minutes the objective has left in the window; below 0 once it is overspent. */
export function left(spend: Spend, objective: number): number {
  return allowance(objective) - spend.prior - spend.today;
}

/** The `error-budget` system's state, or undefined when the rules have no such system. */
export function spendOf(world: World): Spend | undefined {
  const index = world.rules.systems.findIndex(system => system.name === 'error-budget');
  return index < 0 ? undefined : (world.state[index] as Spend);
}

/** True while the budget a part keeps is gone. */
export function spent(world: World, station: Station): boolean {
  const spend = spendOf(world);
  return spend !== undefined && left(spend, objectiveOf(station)) <= 0;
}
