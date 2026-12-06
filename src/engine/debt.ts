/**
 * Debt, a stock: every maintainability defect in a change that merges adds some. Debt makes every
 * run dearer, in tokens, and every run likelier to land a hidden defect: the more of it, the lower
 * the mean of the fields a run is rolled around (see `roll.ts`). A change of kind debt that goes
 * live pays some down, and so does a change a doc gardener wrote, as soon as it merges. The stock is
 * state of the `debt` system, changed only by the events it sees and read only through its readings.
 */
import type { PartRow, SettingRow } from './part';
import type { World } from './world';

/** Every number is a placeholder until a balance bullet tunes it. */
export const DEBT_TUNING = {
  /** What each hidden maintainability defect in a merged change adds to the debt. */
  perDefect: 1,
  /** What a change of kind debt takes off the debt when it goes live. */
  paidByTicket: 5,
  /** What a change a doc gardener wrote takes off the debt when it merges. */
  paidByGardener: 3,
  /** What each point of debt adds to the price of a run, in parts of the price with no debt. */
  perDebt: 0.002,
  /** A run's price steps up in this many parts of the price with no debt, so sums of tokens stay exact. */
  steps: 16,
  /** What the mean of a run's fields loses for each whole price with no debt that debt adds to the price: the likelier a hidden defect. */
  fall: 0.1,
} as const;

/** The setting every part that gardens has: the game minutes between its passes. */
export const GARDEN_EVERY: SettingRow = { name: 'every', min: 60, max: 43200, step: 60, value: 4320 };

/** What a doc gardener writes for itself each pass: one small, easy ticket, as clear as a ticket the player wrote. */
export const GARDEN = { difficulty: 0.2 } as const;

/** The state of the `debt` system. */
export interface Debt {
  debt: number;
}

/** How many times the price of a run with no debt a run costs when the debt is `debt`, in steps of `1 / DEBT_TUNING.steps`; 1 with none. */
export function burdenOf(debt: number): number {
  return 1 + Math.round(debt * DEBT_TUNING.perDebt * DEBT_TUNING.steps) / DEBT_TUNING.steps;
}

/** The `debt` system's state, or undefined when the rules have no such system. */
export function debtOf(world: World): Debt | undefined {
  const index = world.rules.systems.findIndex(system => system.name === 'debt');
  return index < 0 ? undefined : (world.state[index] as Debt);
}

/** The burden a run would start with now. A row without a model carries none. */
export function burdenFor(world: World, row: PartRow): number {
  return row.model ? burdenOf(debtOf(world)?.debt ?? 0) : 1;
}
