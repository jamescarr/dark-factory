/**
 * Runs: counts what the runs in the event log left behind. A hidden defect is a quality field
 * under `DEFECT.below` (see `item.ts`); a hard ticket is one at or above `COUNT.hard`. Counts are
 * per model tier, and an item worked again counts as its latest run only. It reads the log and
 * emits nothing.
 *
 * Until sensors exist the readings interface returns every number; these are among them.
 */
import { DEFECT, QUALITY } from '../item';
import { rolls } from '../part';
import type { System } from '../system';

/** Every number is a placeholder until a balance bullet tunes it. */
export const COUNT = {
  /** A ticket at or above this difficulty is hard. */
  hard: 0.5,
} as const;

interface Tally {
  hard: number;
  easy: number;
}

interface Left {
  readonly tier: string;
  readonly hard: boolean;
  readonly defects: number;
}

interface RunsState {
  /** Events of the log already read. */
  read: number;
  runs: number;
  /** Runs on an item that had been run before: rework. */
  reworks: number;
  /** Runs on an item's third attempt. */
  thirds: number;
  /** What each item's latest run left, by item id. */
  latest: Map<number, Left>;
  /** Hidden defects in the latest runs, by tier. */
  defects: Map<string, Tally>;
}

function add(state: RunsState, left: Left, sign: 1 | -1): void {
  const tally = state.defects.get(left.tier) ?? { hard: 0, easy: 0 };
  tally[left.hard ? 'hard' : 'easy'] += sign * left.defects;
  state.defects.set(left.tier, tally);
}

export const runs: System<RunsState> = {
  name: 'runs',
  tuning: COUNT,
  init: () => ({ read: 0, runs: 0, reworks: 0, thirds: 0, latest: new Map(), defects: new Map() }),
  tick(world, state) {
    const { events } = world.log;
    for (; state.read < events.length; state.read++) {
      const { kind, data } = events[state.read]!;
      switch (kind) {
        case 'run': {
          const id = data.id as number;
          const before = state.latest.get(id);
          if (before) add(state, before, -1);
          const left: Left = {
            tier: data.tier as string,
            hard: (data.difficulty as number) >= COUNT.hard,
            defects: QUALITY.filter(field => (data[field] as number) < DEFECT.below).length,
          };
          state.latest.set(id, left);
          add(state, left, 1);
          state.runs += 1;
          if ((data.attempt as number) > 1) state.reworks += 1;
          if (data.attempt === 3) state.thirds += 1;
          break;
        }
        case 'item': {
          const before = data.op === 'discarded' ? state.latest.get(data.id as number) : undefined;
          if (!before) break;
          add(state, before, -1);
          state.latest.delete(data.id as number);
        }
      }
    }
  },
  readings(world, state) {
    if (state.runs === 0) return [];
    const tiers = [...world.rules.parts.values()].flatMap(row => (row.role === 'worker' && rolls(row) ? [row.model] : [])).sort((a, b) => a.reach - b.reach);
    const counts = (which: keyof Tally) => tiers.map(t => state.defects.get(t.tier)?.[which] ?? 0).join(' ');
    return [
      { key: 'runs', value: state.runs },
      { key: 'tiers', value: tiers.map(t => t.tier).join(' ') },
      { key: 'hidden defects, hard tickets', value: counts('hard') },
      { key: 'hidden defects, easy tickets', value: counts('easy') },
      { key: 'reworks', value: state.reworks },
      { key: 'third attempts', value: state.thirds },
    ];
  },
};
