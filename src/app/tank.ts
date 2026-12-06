/**
 * The words and numbers of the token tanks on screen. Pure: readings in, numbers out. The root tank
 * is funded from cash; the ledger takes one dollar for each token. It names no part kind.
 */
import { fundRefusal } from '../engine/budget';
import type { Reading } from '../engine/readings';
import { FUNDING } from './refusal';

/** Placeholders until the balance bullet: the grid a funding amount sits on, and the amount the field starts with. */
export const FUND = { step: 100, amount: 1000 } as const;

/** The tank the player funds, as the engine names it, and the reading that holds its level. */
export const ROOT = { tank: 'root', key: 'root tank' } as const;

/** How full a tank is, from 0 to 1. A tank of no size is empty. */
export function share(level: number, size: number): number {
  if (!(size > 0) || !(level > 0)) return 0;
  return Math.min(1, level / size);
}

/** A number reading's value, or null when the readings do not carry it. */
export function levelOf(all: readonly Reading[], key: string): number | null {
  const value = all.find(r => r.key === key)?.value;
  return typeof value === 'number' ? value : null;
}

/**
 * The tokens a typed amount funds: moved down onto the grid and held to the whole steps the balance
 * covers. Nothing when the amount is not a number, is below one step, or the balance covers none.
 */
export function fundAmount(typed: number, balance: number | null): number {
  if (!Number.isFinite(typed) || balance === null || !(balance > 0)) return 0;
  const steps = Math.min(Math.floor(typed / FUND.step), Math.floor(balance / FUND.step));
  return steps >= 1 ? steps * FUND.step : 0;
}

/** Why a typed amount funds nothing: the engine's reason, or what the balance and the grid hold back. Null when it funds something. */
export function fundWhy(typed: number, balance: number | null): string | null {
  const engine = fundRefusal(ROOT.tank, typed);
  if (engine !== null) return engine;
  if (balance === null || balance < FUND.step) return FUNDING.unaffordable(FUND.step);
  return typed < FUND.step ? FUNDING.belowStep(FUND.step) : null;
}
