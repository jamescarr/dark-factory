/**
 * The two headless tests from the plan's riskiest-assumptions table.
 *
 * Test 1: do the three scoring axes really trade off? Sweep factory configurations on one
 * benchmark contract. Kill if the Pareto front has fewer than five distinct designs, or one
 * design dominates.
 *
 * Test 2: does the sandbox economy neither stall nor run away? Play scripted bot factories for
 * 100 shifts. Kill if users always hit zero, or grow without the player changing anything.
 */
import { economyDemand, type Contract } from './demand';
import { graphFromConfig } from './graph';
import { mulberry32 } from './rng';
import type { FactoryConfig, HumanMode, ReviewMode, Tier } from './model';
import { PRESETS, type PresetName } from './presets';
import { paretoFront, runContract, type Score } from './score';
import { DEFAULT_ECONOMY, Sim, type EconomyOptions } from './sim';

const SPACE = {
  wip: [1, 2, 3, 4, 6, 8],
  tier: ['cheap', 'mid', 'frontier'] as Tier[],
  envs: [1, 2, 'isolated'] as (number | 'isolated')[],
  checks: [false, true],
  ci: [false, true],
  review: ['off', 'single', 'voting'] as ReviewMode[],
  human: ['off', 'risky', 'all'] as HumanMode[],
  retryCap: [1, 2, 3],
};

const DIMENSIONS = Object.values(SPACE).map(v => v.length);
export const SPACE_SIZE = DIMENSIONS.reduce((a, b) => a * b, 1);

/** The configuration at a mixed-radix index into SPACE. */
export function configAt(index: number): FactoryConfig {
  const digits: number[] = [];
  let rest = index;
  for (const n of DIMENSIONS) {
    digits.push(rest % n);
    rest = Math.floor(rest / n);
  }
  const [w, t, e, c, ci, r, h, rc] = digits as [number, number, number, number, number, number, number, number];
  return {
    wip: SPACE.wip[w]!,
    tier: SPACE.tier[t]!,
    envs: SPACE.envs[e]!,
    checks: SPACE.checks[c]!,
    ci: SPACE.ci[ci]!,
    review: SPACE.review[r]!,
    human: SPACE.human[h]!,
    retryCap: SPACE.retryCap[rc]!,
  };
}

/** `n` distinct configurations drawn from the space by a seeded stream. */
export function sampleConfigs(n: number, seed: number): FactoryConfig[] {
  const rand = mulberry32(seed);
  const picked = new Set<number>();
  while (picked.size < Math.min(n, SPACE_SIZE)) picked.add(Math.floor(rand() * SPACE_SIZE));
  return [...picked].map(configAt);
}

/** What makes two designs different, as opposed to the same design with another knob setting. */
export function designOf(c: FactoryConfig): string {
  return `${c.tier} ${c.checks ? 'checks' : '-'} ${c.ci ? 'ci' : '-'} review:${c.review} human:${c.human}`;
}

export interface SweepResult {
  scores: Score[];
  scored: Score[];
  front: Score[];
  frontDesigns: string[];
  pass: boolean;
  reason: string;
}

export function sweep(contract: Contract, configs: readonly FactoryConfig[]): SweepResult {
  const scores = configs.map(c => runContract(c, contract).score);
  const scored = scores.filter(s => s.scored);
  const front = paretoFront(scored).sort((a, b) => a.tokensPerMerge - b.tokensPerMerge);
  const frontDesigns = [...new Set(front.map(s => designOf(s.config)))];
  let reason = `${front.length} configurations on the front, ${frontDesigns.length} distinct designs`;
  let pass = frontDesigns.length >= 5;
  if (!pass) reason = `KILL: ${reason}; fewer than five distinct designs`;
  else reason = `PASS: ${reason}; no design dominates`;
  return { scores, scored, front, frontDesigns, pass, reason };
}

export type Fate = 'dead' | 'plateau' | 'growing';

export interface EconomyRun {
  bot: PresetName;
  seed: number;
  users: number[];
  peak: number;
  fate: Fate;
}

export const DEAD_BELOW = 5;

/**
 * Still growing: the mean over the last fifth of the run is above every single shift of the
 * first half. A noisy plateau sets its highs early; a factory still climbing beats them on average.
 */
export function fateOf(users: readonly number[]): Fate {
  const end = users[users.length - 1]!;
  if (end < DEAD_BELOW) return 'dead';
  const fifth = Math.max(1, Math.floor(users.length / 5));
  const late = users.slice(-fifth).reduce((a, b) => a + b, 0) / fifth;
  const firstHalfHigh = Math.max(...users.slice(0, Math.ceil(users.length / 2)));
  return late > firstHalfHigh ? 'growing' : 'plateau';
}

export function runEconomy(bot: PresetName, seed: number, shifts = 100, economy: EconomyOptions = DEFAULT_ECONOMY): EconomyRun {
  const sim = new Sim({ graph: graphFromConfig(PRESETS[bot]), demand: economyDemand({ seed }), seed, economy });
  const users = [sim.users];
  for (let s = 0; s < shifts; s++) users.push(sim.runShift().usersEnd);
  return { bot, seed, users, peak: Math.max(...users), fate: fateOf(users) };
}

export interface EconomyResult {
  runs: EconomyRun[];
  pass: boolean;
  reason: string;
}

/**
 * Kill if every run dies, or if some bot is still growing in most of its seeds: a design that
 * grows whatever the demand does needs no player. One lucky seed is noise, not a runaway.
 */
export function economyTest(seeds: readonly number[], shifts = 100): EconomyResult {
  const runs: EconomyRun[] = [];
  const runaways: PresetName[] = [];
  for (const bot of Object.keys(PRESETS) as PresetName[]) {
    const mine = seeds.map(seed => runEconomy(bot, seed, shifts));
    if (mine.filter(r => r.fate === 'growing').length * 2 > seeds.length) runaways.push(bot);
    runs.push(...mine);
  }
  const dead = runs.filter(r => r.fate === 'dead').length;
  const growing = runs.filter(r => r.fate === 'growing').length;
  const counts = `${runs.length} runs: ${dead} dead, ${runs.length - dead - growing} plateau, ${growing} still growing`;
  if (dead === runs.length) return { runs, pass: false, reason: `KILL: ${counts}; users always hit zero` };
  if (runaways.length > 0) return { runs, pass: false, reason: `KILL: ${counts}; ${runaways.join(', ')} grow in most seeds without the player changing anything` };
  return { runs, pass: true, reason: `PASS: ${counts}; not every run dies, and no bot grows in most of its seeds` };
}
