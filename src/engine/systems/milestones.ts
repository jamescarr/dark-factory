/**
 * Milestones: counts the engine already keeps, read off the log as it is written, and the levels
 * that reach them (see `milestone.ts`). A milestone is reached on the first tick its count is at
 * its level; it stays reached, and one `milestone` event says so. Reaching one changes nothing
 * else in the run; the parts it unlocks are only allowed to be placed.
 *
 * The counts are folded from events, so this system reads no other system's state. A milestone is
 * reached on the first of its ticks after the count is met: an event a later system emits in the
 * same tick is met one minute later.
 */
import type { GameEvent } from '../log';
import { checkMilestone, partsUnlocked, type MilestoneRow } from '../milestone';
import { MILESTONES } from '../milestones';
import type { System } from '../system';
import { emit, type World } from '../world';

interface Counted {
  deploys: number;
  incidents: number;
  injections: number;
  /** Conflicts between changes that a gate caught. */
  conflicts: number;
  merges: number;
  /** Subscribers by segment, as the market last counted them. */
  readonly subscribers: Map<string, number>;
  /** Outside events landed, by kind. */
  readonly outside: Map<string, number>;
  /** Model events announced. */
  models: number;
}

function fold(state: Counted, { kind, data }: GameEvent): void {
  switch (kind) {
    case 'deploy':
      if (data.op === 'live') state.deploys += 1;
      return;
    case 'incident':
      if (data.op === 'opened') state.incidents += 1;
      if (data.op === 'opened' && data.injection === true) state.injections += 1;
      return;
    case 'item':
      if (data.op === 'merged') state.merges += 1;
      if (data.op === 'caught' && data.conflict === true) state.conflicts += 1;
      return;
    case 'subscribers':
      state.subscribers.set(data.segment as string, data.count as number);
      return;
    case 'outside':
      state.outside.set(data.event as string, (state.outside.get(data.event as string) ?? 0) + 1);
      return;
    case 'version':
      if (data.op === 'new' || data.op === 'notice') state.models += 1;
  }
}

const sum = (counts: Iterable<number>): number => {
  let total = 0;
  for (const n of counts) total += n;
  return total;
};

function countOf(state: Counted, row: MilestoneRow): number {
  switch (row.count) {
    case 'deploys':
      return state.deploys;
    case 'incidents':
      return state.incidents;
    case 'injections':
      return state.injections;
    case 'conflicts':
      return state.conflicts;
    case 'merges':
      return state.merges;
    case 'subscribers':
      return sum(state.subscribers.values());
    case 'outside events':
      return row.of === undefined ? sum(state.outside.values()) : (state.outside.get(row.of) ?? 0);
    case 'model events':
      return state.models;
  }
}

export function milestonesOf(rows: readonly MilestoneRow[]): System<Counted> {
  rows.forEach(checkMilestone);
  return {
    name: 'milestones',
    tuning: Object.fromEntries(rows.map(row => [`${row.name}: ${row.count}${row.of === undefined ? '' : ` ${row.of}`}`, row.level])),
    init: () => ({ deploys: 0, incidents: 0, injections: 0, conflicts: 0, merges: 0, subscribers: new Map(), outside: new Map(), models: 0 }),
    on: (_world: World, state, event) => fold(state, event),
    tick(world, state) {
      for (const row of rows) {
        if (world.unlocks.reached.includes(row.name) || countOf(state, row) < row.level) continue;
        world.unlocks.reached.push(row.name);
        emit(world, 'milestone', { name: row.name });
      }
    },
    readings(world) {
      const { unlocked, of } = partsUnlocked(world);
      return [
        { key: 'milestones', value: world.unlocks.reached.length === 0 ? 'none' : world.unlocks.reached.join(', ') },
        { key: 'parts unlocked', value: `${unlocked} of ${of}` },
      ];
    },
  };
}

export const milestones = milestonesOf(MILESTONES);
