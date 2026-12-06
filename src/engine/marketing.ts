/**
 * Marketing is a budget. The player sets how many dollars a month go to it (an input, like the
 * price) and which tier writes the work: cheap, mid or top. Spend buys awareness with falling
 * returns, and the tier says how much of it lands (`pull`), what the writing costs on top of the
 * budget, and how likely a month of the work is to do the brand harm (`misstep`). The numbers are
 * placeholders until the balance bullet. Money is in dollars. `systems/marketing.ts` bills and draws;
 * `systems/market.ts` turns the spend into people who have heard.
 */
import type { SettingRow } from './part';

/** What the player spends on marketing each month, in dollars. Starts at nothing. */
export const MARKETING: SettingRow = { name: 'marketing', min: 0, max: 5000, step: 50, value: 0 };

export interface WriterRow {
  /** cheap, mid or top. */
  readonly name: string;
  /** Dollars a month the writing costs while the budget is above 0, on top of the budget. */
  readonly writing: number;
  /** Share of each budget dollar that buys reach, in (0, 1]. */
  readonly pull: number;
  /** Chance in [0, 1] that a month of work lowers reputation. */
  readonly misstep: number;
}

/** The tiers, cheapest first. The first is the one a run starts on. */
export const WRITERS: readonly WriterRow[] = [
  { name: 'cheap', writing: 0, pull: 0.6, misstep: 0.3 },
  { name: 'mid', writing: 100, pull: 0.85, misstep: 0.08 },
  { name: 'top', writing: 300, pull: 1, misstep: 0 },
];

export const writerOf = (name: string): WriterRow | undefined => WRITERS.find(row => row.name === name);

/** The player's marketing: the monthly budget and the tier that writes it. */
export interface Marketing {
  budget: number;
  writer: string;
}

export const newMarketing = (): Marketing => ({ budget: MARKETING.value, writer: WRITERS[0]!.name });

/** Dollars a month the marketing now costs: the budget and the writing, or nothing while the budget is nothing. */
export function monthlySpend(marketing: Marketing): number {
  return marketing.budget > 0 ? marketing.budget + writerOf(marketing.writer)!.writing : 0;
}

/** Throws when a row cannot be played. Run once for every row when the marketing system is made. */
export function checkWriter(row: WriterRow): void {
  const bad = (why: string): never => {
    throw new Error(`writer ${row.name}: ${why}`);
  };
  if (!row.name) throw new Error('a writer has a name');
  if (!(row.writing >= 0) || !Number.isFinite(row.writing)) bad('writing is at least 0');
  if (!(row.pull > 0 && row.pull <= 1)) bad('pull is above 0 and at most 1');
  if (!(row.misstep >= 0 && row.misstep <= 1)) bad('misstep is in 0 to 1');
}
