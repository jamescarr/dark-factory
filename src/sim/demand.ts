/**
 * Demand: where work items come from.
 *
 * A benchmark contract is a fixed, seeded stream any factory can be run against; two factories
 * are comparable only on the same contract. Economy demand grows with users, for the sandbox.
 */
import { hash32, mulberry32, pick, poisson } from './rng';
import { SIZES, TUNING, WORK_CLASSES, type WorkClass, type WorkSpec } from './model';

export interface Demand {
  readonly name: string;
  /** Work arriving during `shift` (0-based), given the users at its start. Called once per shift, in order. */
  arrivals(shift: number, users: number): WorkSpec[];
  /** Last shift with arrivals; Infinity for an open stream. */
  readonly lastShift: number;
}

/** Share of demand by class: requests, upgrades, tests, docs, infra, alerts. */
const CLASS_WEIGHTS: Record<WorkClass, number> = {
  docs: 0.12,
  dependency: 0.16,
  test: 0.16,
  feature: 0.38,
  infra: 0.12,
  incident: 0.06,
};

/** Weights over SIZES (1, 2, 3, 5, 8, 13) by class. */
const SIZE_WEIGHTS: Record<WorkClass, readonly number[]> = {
  docs: [4, 4, 2, 0.5, 0, 0],
  test: [2, 4, 3, 1, 0.3, 0],
  dependency: [3, 4, 2, 1, 0.3, 0],
  feature: [0.5, 2, 3, 3, 2, 1],
  infra: [0.5, 2, 3, 2, 1.5, 0.5],
  incident: [1, 3, 3, 1, 0, 0],
};

/** Some modules are touched far more than others, which is where merges collide. */
const MODULE_WEIGHTS = Array.from({ length: TUNING.modules }, (_, i) => 1 / Math.pow(i + 1, 0.8));

const DEP_CHANCE = 0.15;
const DEP_WINDOW = 10;

export function footprintFor(rand: () => number, size: number): number[] {
  const k = Math.min(TUNING.modules, 1 + Math.floor(size / 4));
  const weights = MODULE_WEIGHTS.slice();
  const out: number[] = [];
  while (out.length < k) {
    const m = pick(rand, weights);
    weights[m] = 0;
    out.push(m);
  }
  return out.sort((a, b) => a - b);
}

export function specFor(rand: () => number, runSeed: number, id: number, at: number, cls: WorkClass, size?: number): WorkSpec {
  const s = size ?? SIZES[pick(rand, SIZE_WEIGHTS[cls])]!;
  return { id, at, cls, size: s, deps: [], footprint: footprintFor(rand, s), seed: hash32(runSeed, id, 0xc0ffee) };
}

const CLASS_LIST = WORK_CLASSES;
const CLASS_W = CLASS_LIST.map(c => CLASS_WEIGHTS[c]);

function shiftArrivals(rand: () => number, runSeed: number, shift: number, count: number, firstId: number, recent: WorkSpec[]): WorkSpec[] {
  const start = shift * TUNING.shiftMinutes;
  const times = Array.from({ length: count }, () => start + Math.floor(rand() * TUNING.shiftMinutes)).sort((a, b) => a - b);
  return times.map((at, i) => {
    const spec = specFor(rand, runSeed, firstId + i, at, CLASS_LIST[pick(rand, CLASS_W)]!);
    if (recent.length > 0 && rand() < DEP_CHANCE) {
      spec.deps.push(recent[Math.floor(rand() * recent.length)]!.id);
    }
    recent.push(spec);
    if (recent.length > DEP_WINDOW) recent.shift();
    return spec;
  });
}

export interface Contract extends Demand {
  readonly seed: number;
  readonly specs: readonly WorkSpec[];
  readonly budgetPerShift: number;
  /** Extra shifts a run gets to drain the backlog after the last arrival. */
  readonly drainShifts: number;
}

export interface ContractOptions {
  seed: number;
  shifts?: number;
  perShift?: number;
  budgetPerShift?: number;
  drainShifts?: number;
}

/** A fixed, seeded stream of demand. The same seed lies the same way in every factory. */
export function makeContract({ seed, shifts = 8, perShift = 14, budgetPerShift = 500, drainShifts = 4 }: ContractOptions): Contract {
  const rand = mulberry32(seed);
  const recent: WorkSpec[] = [];
  const byShift: WorkSpec[][] = [];
  let next = 1;
  for (let s = 0; s < shifts; s++) {
    const batch = shiftArrivals(rand, seed, s, poisson(rand, perShift), next, recent);
    next += batch.length;
    byShift.push(batch);
  }
  return {
    name: `contract-${seed}`,
    seed,
    specs: byShift.flat(),
    budgetPerShift,
    drainShifts,
    lastShift: shifts - 1,
    arrivals: shift => byShift[shift] ?? [],
  };
}

export interface EconomyDemandOptions {
  seed: number;
  /** Items per shift with no users. */
  base?: number;
  /** Extra items per shift per user. */
  perUser?: number;
}

/** Open-ended demand that grows with users: more users bring more requests, bugs and upgrades. */
export function economyDemand({ seed, base = 3, perUser = 0.08 }: EconomyDemandOptions): Demand {
  const recent: WorkSpec[] = [];
  let next = 1;
  return {
    name: `economy-${seed}`,
    lastShift: Infinity,
    arrivals(shift, users) {
      const rand = mulberry32(hash32(seed, shift, 0xd3));
      const batch = shiftArrivals(rand, seed, shift, poisson(rand, base + perUser * users), next, recent);
      next += batch.length;
      return batch;
    },
  };
}
