/**
 * Scoring a factory on a benchmark contract: three axes that fight, quality as a floor, and the
 * DORA five alongside.
 */
import type { Contract } from './demand';
import { graphFromConfig } from './graph';
import type { FactoryConfig } from './model';
import { Sim, type RunTotals } from './sim';

/** A run whose true satisfaction is under this does not score. Placeholder. */
export const SATISFACTION_FLOOR = 0.85;

export interface Dora {
  /** Median minutes from open to merge over demanded items; unmerged items count as never. */
  leadTime: number;
  deploysPerShift: number;
  /** Mean minutes main stayed red, per red episode. */
  recoveryMinutes: number;
  /** Merged changes that turned main red or matured into an incident, over all merges. */
  changeFailRate: number;
  /** Merges that were fixes or incident follow-ups, over all merges. */
  reworkRate: number;
}

export interface Score {
  config: FactoryConfig;
  demanded: number;
  merged: number;
  tokensPerMerge: number;
  leadTime: number;
  attentionPerMerge: number;
  /**
   * Truth: mean value of the demanded items that merged, 0 to 1. Quality only: completion is
   * charged through lead time, where unmerged items count as never.
   */
  satisfaction: number;
  scored: boolean;
  shifts: number;
  dora: Dora;
  totals: RunTotals;
}

export function median(sorted: readonly number[]): number {
  if (sorted.length === 0) return Infinity;
  const mid = sorted.length >> 1;
  return sorted.length % 2 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

/** Run a factory on a contract until the backlog drains or the drain shifts run out. */
export function runContract(config: FactoryConfig, contract: Contract, log = false): { sim: Sim; score: Score } {
  const sim = new Sim({ graph: graphFromConfig(config), demand: contract, seed: contract.seed, budgetPerShift: contract.budgetPerShift, log });
  const maxShifts = contract.lastShift + 1 + contract.drainShifts;
  while (sim.reports.length < maxShifts) {
    sim.runShift();
    if (sim.reports.length > contract.lastShift && sim.idle) break;
  }
  return { sim, score: scoreRun(sim, contract.specs.length, config) };
}

export function scoreRun(sim: Sim, demanded: number, config: FactoryConfig): Score {
  const t = sim.totals;
  const merged = t.mergedDemanded;
  const leads = t.demandedLeadTimes.slice().sort((a, b) => a - b);
  while (leads.length < demanded) leads.push(Infinity);
  const leadTime = median(leads);
  const satisfaction = merged > 0 ? t.demandedSatisfaction / merged : 0;
  const shifts = sim.reports.length;
  return {
    config,
    demanded,
    merged,
    tokensPerMerge: merged > 0 ? t.tokens / merged : Infinity,
    leadTime,
    attentionPerMerge: merged > 0 ? t.attention / merged : Infinity,
    satisfaction,
    scored: satisfaction >= SATISFACTION_FLOOR && Number.isFinite(leadTime),
    shifts,
    dora: {
      leadTime,
      deploysPerShift: shifts > 0 ? t.merged / shifts : 0,
      recoveryMinutes: t.redEpisodes.length > 0 ? t.redEpisodes.reduce((a, b) => a + b, 0) / t.redEpisodes.length : 0,
      changeFailRate: t.merged > 0 ? t.changeFails / t.merged : 0,
      reworkRate: t.merged > 0 ? t.fixMerges / t.merged : 0,
    },
    totals: t,
  };
}

export type Axis = 'tokensPerMerge' | 'leadTime' | 'attentionPerMerge';
export const AXES: readonly Axis[] = ['tokensPerMerge', 'leadTime', 'attentionPerMerge'];

/** a is at least as good on every axis and better on one. Lower is better. */
export function dominates(a: Score, b: Score): boolean {
  let better = false;
  for (const axis of AXES) {
    if (a[axis] > b[axis]) return false;
    if (a[axis] < b[axis]) better = true;
  }
  return better;
}

/** Scores no other score dominates. */
export function paretoFront(scores: readonly Score[]): Score[] {
  return scores.filter(s => !scores.some(o => o !== s && dominates(o, s)));
}
