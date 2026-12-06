/**
 * The four DORA numbers, read from the event log alone and emitting nothing. Change lead time runs
 * from the minute a change was first seen (its ticket written, or the item made or copied) to the
 * minute its release went live; the `lead time` reading stops at merge instead. Deploy frequency is
 * live deploys per day of the run. Change failure rate is the share of live releases that opened an
 * incident. Time to restore is the mean minutes from an incident opening to its mitigate stage
 * finishing; an incident not yet mitigated is not counted.
 */
import { CLOCK } from '../clock';
import type { GameEvent } from '../log';
import type { Reading } from '../readings';
import type { Stage } from '../production';
import type { System } from '../system';
import type { World } from '../world';

const MITIGATE: Stage = 'mitigate';

export interface Dora {
  /** The minute each item was first seen, by item id. */
  readonly born: Map<number, number>;
  /** The minute each change of a release that has not gone live yet was first seen, by release id and then change id. */
  readonly releases: Map<number, Map<number, number>>;
  deploys: number;
  changes: number;
  leadMinutes: number;
  /** Releases that opened an incident. */
  readonly failed: Set<number>;
  /** Incidents that have not been mitigated yet, by id, as the minute they opened. */
  readonly open: Map<number, number>;
  restored: number;
  restoreMinutes: number;
}

export function newDora(): Dora {
  return {
    born: new Map(),
    releases: new Map(),
    deploys: 0,
    changes: 0,
    leadMinutes: 0,
    failed: new Set(),
    open: new Map(),
    restored: 0,
    restoreMinutes: 0,
  };
}

/** Folds one event into the state. Reads only the event itself. */
export function fold(state: Dora, event: GameEvent): void {
  const { t, data } = event;
  switch (event.kind) {
    case 'ticket written':
      if (!state.born.has(data.id as number)) state.born.set(data.id as number, t);
      return;
    case 'item': {
      const id = data.id as number;
      switch (data.op) {
        case 'made':
        case 'copied':
          // A piece of a plan is as old as the ticket that was split into it.
          if (!state.born.has(id)) state.born.set(id, (data.plan === undefined ? undefined : state.born.get(data.plan as number)) ?? t);
          return;
        case 'discarded':
          state.born.delete(id);
          state.releases.delete(id);
          return;
        case 'released': {
          const first = state.born.get(id);
          state.born.delete(id);
          if (first === undefined) return;
          const release = data.release as number;
          const waiting = state.releases.get(release) ?? new Map<number, number>();
          waiting.set(id, first);
          state.releases.set(release, waiting);
          return;
        }
        case 'pulled': {
          // A part took the change back out of a release: it is first-seen again where it began.
          const waiting = state.releases.get(data.release as number);
          const first = waiting?.get(id);
          if (first === undefined) return;
          waiting!.delete(id);
          state.born.set(id, first);
          return;
        }
      }
      return;
    }
    case 'deploy': {
      if (data.op !== 'live') return;
      const id = data.id as number;
      state.deploys += 1;
      for (const first of state.releases.get(id)?.values() ?? []) {
        state.changes += 1;
        state.leadMinutes += t - first;
      }
      state.releases.delete(id);
      return;
    }
    case 'incident': {
      const id = data.id as number;
      switch (data.op) {
        case 'opened':
          // An incident a part's work caused inside a sandbox opened already mitigated: it was never down.
          if (data.contained === true) return;
          state.open.set(id, t);
          // An outside event's incident came from no release.
          if (data.release !== undefined) state.failed.add(data.release as number);
          return;
        case 'stage': {
          const opened = state.open.get(id);
          if (data.stage !== MITIGATE || opened === undefined) return;
          state.restored += 1;
          state.restoreMinutes += t - opened;
          state.open.delete(id);
          return;
        }
      }
    }
  }
}

/** The four readings, in the order the summary prints them. `now` is the minute the run has reached. */
export function doraReadings(state: Dora, now: number): Reading[] {
  const days = now / CLOCK.minutesPerDay;
  return [
    { key: 'change lead time', value: state.changes > 0 ? Math.round((10 * state.leadMinutes) / state.changes) / 10 : 'none' },
    { key: 'deploy frequency', value: days > 0 ? Math.round((100 * state.deploys) / days) / 100 : 0 },
    { key: 'change failure rate', value: state.deploys > 0 ? `${Math.round((100 * state.failed.size) / state.deploys)}%` : 'none' },
    { key: 'time to restore', value: state.restored > 0 ? Math.round((10 * state.restoreMinutes) / state.restored) / 10 : 'none' },
  ];
}

/** The same readings as the system gives, computed from a whole log at once. */
export function doraOf(events: readonly GameEvent[], now: number): Reading[] {
  const state = newDora();
  for (const event of events) fold(state, event);
  return doraReadings(state, now);
}

export const dora: System<Dora> = {
  name: 'dora',
  init: newDora,
  on: (_world: World, state, event) => fold(state, event),
  readings: (world, state) => doraReadings(state, world.t),
};
