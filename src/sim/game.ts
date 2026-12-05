/**
 * A run the player builds and can come back to. No DOM.
 *
 * A run is saved as its seed plus every valid layout it used and the minute each took effect. The
 * simulator is deterministic, so replaying that log rebuilds the exact state. The player edits a
 * draft that may be invalid; the run only ever sees the last valid layout, and only when the
 * layout's behavior changed (moving a part or dropping an unconnected one never reaches it).
 */
import { economyDemand } from './demand';
import { graphFromConfig, graphKey, isRecord, parseGraph, validate, type FactoryGraph, type Problem } from './graph';
import { TUNING } from './model';
import { PRESETS } from './presets';
import { hash32 } from './rng';
import { DEFAULT_ECONOMY, Sim } from './sim';

/** Bump when a simulator change alters how a run plays out, so old saves restart instead of replaying into a different state. */
const SIM_REVISION = 1;

function fingerprint(text: string): number {
  let h = 0;
  for (let i = 0; i < text.length; i++) h = hash32(h, text.charCodeAt(i));
  return h;
}

/** The rules a save was played under. A save under other rules keeps its factory and restarts its run. */
export const RULES = fingerprint(JSON.stringify([SIM_REVISION, TUNING, DEFAULT_ECONOMY]));

export interface Edit {
  /** Minute the layout took effect. */
  t: number;
  graph: FactoryGraph;
}

export interface Save {
  v: 1;
  rules: number;
  seed: number;
  draft: FactoryGraph;
  t: number;
  edits: Edit[];
}

/** The factory a new player starts with: WIP 1, mid model, you review everything. */
export function starter(): FactoryGraph {
  return graphFromConfig(PRESETS['by-hand']);
}

export function newRun(seed: number, graph: FactoryGraph): Sim {
  return new Sim({ graph, demand: economyDemand({ seed }), seed, economy: DEFAULT_ECONOMY });
}

/** Rebuild a run from its first layout, each later layout at its minute, then on to minute `t`. */
export function replay(seed: number, edits: readonly Edit[], t: number): Sim {
  const sim = newRun(seed, edits[0]!.graph);
  for (let i = 1; i < edits.length; i++) {
    const edit = edits[i]!;
    while (sim.t < edit.t) sim.step();
    sim.setGraph(edit.graph);
  }
  while (sim.t < t) sim.step();
  return sim;
}

function parseEdits(value: unknown): Edit[] | null {
  if (!Array.isArray(value) || value.length === 0) return null;
  const edits: Edit[] = [];
  for (const raw of value) {
    if (!isRecord(raw) || typeof raw.t !== 'number' || !Number.isInteger(raw.t)) return null;
    if (raw.t < (edits.at(-1)?.t ?? 0) || (edits.length === 0 && raw.t !== 0)) return null;
    const graph = parseGraph(raw.graph);
    if (!graph || validate(graph).length > 0) return null;
    edits.push({ t: raw.t, graph });
  }
  return edits;
}

/** A save from storage, or null. A save whose run log is damaged keeps its factory with no run. */
export function parseSave(text: string | null): Save | null {
  if (text === null) return null;
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isRecord(value) || value.v !== 1 || typeof value.rules !== 'number' || typeof value.seed !== 'number') return null;
  const draft = parseGraph(value.draft);
  if (!draft) return null;
  const edits = parseEdits(value.edits);
  const t = value.t;
  if (edits && typeof t === 'number' && Number.isInteger(t) && t >= edits.at(-1)!.t) {
    return { v: 1, rules: value.rules, seed: value.seed, draft, t, edits };
  }
  return { v: 1, rules: value.rules, seed: value.seed, draft, t: 0, edits: [] };
}

export class Game {
  readonly seed: number;
  /** What the player is editing; may be invalid. */
  draft: FactoryGraph;
  /** validate(draft). */
  problems: Problem[];
  /** Always runs the last valid layout. */
  sim: Sim;
  /** Empty until the draft has been valid once. */
  edits: Edit[] = [];
  /** The run was rebuilt from the save. */
  readonly restored: boolean;
  /** graphKey of the layout the run is on; '' when there is none. */
  private applied = '';

  constructor(seed: number, saved: Save | null) {
    this.seed = seed;
    this.draft = saved?.draft ?? starter();
    this.problems = validate(this.draft);
    let sim: Sim | null = null;
    if (saved && saved.rules === RULES && saved.seed === seed && saved.edits.length > 0) {
      try {
        sim = replay(seed, saved.edits, saved.t);
      } catch {
        // A save the current simulator cannot replay restarts the run below.
      }
    }
    this.restored = sim !== null;
    if (sim) {
      this.sim = sim;
      this.edits = saved!.edits;
      this.applied = graphKey(saved!.edits.at(-1)!.graph);
      this.commit();
    } else {
      this.sim = this.fresh();
    }
  }

  get playable(): boolean {
    return this.problems.length === 0;
  }

  /** Call after every change to the draft. A valid layout that runs differently reaches the run at once. */
  commit(): void {
    this.problems = validate(this.draft);
    if (this.problems.length > 0) return;
    const key = graphKey(this.draft);
    if (key === this.applied) return;
    this.applied = key;
    const graph = structuredClone(this.draft);
    if (this.sim.t === 0) {
      // Nothing has happened yet: start over, so the first shift's rent matches the layout.
      this.edits = [{ t: 0, graph }];
      this.sim = newRun(this.seed, graph);
    } else {
      this.edits.push({ t: this.sim.t, graph });
      this.sim.setGraph(graph);
    }
  }

  /** One minute. True when a shift just closed; false, and nothing happens, when the layout has problems. */
  step(): boolean {
    if (!this.playable) return false;
    const shift = this.sim.shift;
    this.sim.step();
    return this.sim.shift !== shift;
  }

  /** Same factory, new run. */
  restart(): void {
    this.sim = this.fresh();
  }

  /** Starter factory, new run. */
  reset(): void {
    this.draft = starter();
    this.problems = [];
    this.sim = this.fresh();
  }

  toSave(): Save {
    return { v: 1, rules: RULES, seed: this.seed, draft: this.draft, t: this.sim.t, edits: this.edits };
  }

  /** A run from the draft; while the draft has problems, a placeholder that never ticks. */
  private fresh(): Sim {
    if (this.problems.length > 0) {
      this.edits = [];
      this.applied = '';
      return newRun(this.seed, starter());
    }
    const graph = structuredClone(this.draft);
    this.edits = [{ t: 0, graph }];
    this.applied = graphKey(graph);
    return newRun(this.seed, graph);
  }
}
