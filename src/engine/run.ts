/**
 * A run and its save. The simulation is deterministic, so a save is the seed plus every input and
 * the minute it took effect: replaying them rebuilds the exact world.
 */
import { hash32 } from '../sim/rng';
import { apply, parseCommand, type Command, type Input } from './input';
import type { Rules } from './rules';
import { newWorld, step, type World } from './world';

export interface Save {
  readonly v: 1;
  /** `Rules.revision` the run was played under. */
  readonly revision: number;
  readonly seed: number;
  /** The minute the run had reached. */
  readonly t: number;
  readonly inputs: readonly Input[];
}

export class Run {
  readonly world: World;
  private readonly applied: Input[] = [];

  constructor(rules: Rules, seed: number) {
    this.world = newWorld(rules, seed);
  }

  get inputs(): readonly Input[] {
    return this.applied;
  }

  /** Apply a command at the current minute. True when it happened; only then is it part of the save. */
  submit(command: Command): boolean {
    const own = structuredClone(command);
    if (!apply(this.world, own)) return false;
    this.applied.push({ t: this.world.t, command: own });
    return true;
  }

  step(): void {
    step(this.world);
  }

  /** Folds the log, the minute, the seed and the rules. Equal digests mean equal runs. */
  get digest(): number {
    return hash32(hash32(this.world.log.digest, this.world.t, this.world.seed), this.world.rules.revision);
  }

  save(): Save {
    return { v: 1, revision: this.world.rules.revision, seed: this.world.seed, t: this.world.t, inputs: [...this.applied] };
  }
}

/** The digest as shown to a person: eight hex digits. */
export function formatDigest(digest: number): string {
  return digest.toString(16).padStart(8, '0');
}

const isCount = (value: unknown): value is number => typeof value === 'number' && Number.isInteger(value) && value >= 0;

/** A save from storage, or null when the text is not one. */
export function parseSave(text: string | null): Save | null {
  if (text === null) return null;
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return null;
  }
  if (typeof value !== 'object' || value === null) return null;
  const { v, revision, seed, t, inputs } = value as Record<string, unknown>;
  if (v !== 1 || typeof revision !== 'number' || typeof seed !== 'number' || !Number.isInteger(seed) || !isCount(t)) return null;
  if (!Array.isArray(inputs)) return null;
  const parsed: Input[] = [];
  for (const raw of inputs as unknown[]) {
    if (typeof raw !== 'object' || raw === null) return null;
    const at = (raw as Record<string, unknown>).t;
    const command = parseCommand((raw as Record<string, unknown>).command);
    if (!isCount(at) || !command || at < (parsed.at(-1)?.t ?? 0) || at > t) return null;
    parsed.push({ t: at, command });
  }
  return { v: 1, revision, seed, t, inputs: parsed };
}

/** Steps `run` to minute `t`. False when the run ended before it got there. */
function advance(run: Run, t: number): boolean {
  while (run.world.t < t) {
    if (run.world.ended !== null) return false;
    run.step();
  }
  return true;
}

/** Replay a save. Null when it was played under other rules, an input no longer applies, or the run ended before the save's minute. */
export function restore(rules: Rules, save: Save): Run | null {
  if (save.revision !== rules.revision) return null;
  const run = new Run(rules, save.seed);
  for (const input of save.inputs) {
    if (!advance(run, input.t) || !run.submit(input.command)) return null;
  }
  return advance(run, save.t) ? run : null;
}
