/**
 * Lead time: how long a change took from the day it began as a ticket to the minute it merged,
 * split by where it spent that time. In work is time inside a part at its run. Waiting for the
 * player is time held: on the desk, or at an output nothing is wired to, including the minutes
 * the player spends on an act about it. Everything else (queues, wires) is neither, so the two
 * shares need not add up to the whole.
 *
 * It reads the event log and the wires and emits nothing. An item is followed from the event that
 * made it to the event that merged it; a copy is a new item. A change that never merges has no
 * lead time. Readings appear once a change has merged.
 */
import type { Outlet } from '../factory';
import type { System } from '../system';
import type { World } from '../world';

type Where = 'work' | 'player' | 'other';

interface Track {
  readonly born: number;
  where: Where;
  since: number;
  readonly time: Record<Where, number>;
}

interface Lead {
  /** Items followed since they were made and not yet merged, by item id. */
  readonly tracks: Map<number, Track>;
  merged: number;
  total: number;
  work: number;
  player: number;
  /** The wires the last tick saw: when they change, the items waiting at outputs may have changed hands. */
  wires: number;
  nextWire: number;
}

const whereOutlet = (outlet: Outlet | undefined): Where => (outlet && outlet.wires.length === 0 ? 'player' : 'other');

/** Starts following an item at `t`; `first` is when it began, earlier for a piece of a plan, which is as old as the ticket that was split. */
function born(state: Lead, id: number, where: Where, t: number, first = t): void {
  if (!state.tracks.has(id)) state.tracks.set(id, { born: first, where, since: t, time: { work: 0, player: 0, other: 0 } });
}

function move(state: Lead, id: number, where: Where, t: number): void {
  const track = state.tracks.get(id);
  if (!track) return;
  track.time[track.where] += t - track.since;
  track.where = where;
  track.since = t;
}

function outletOf(world: World, data: Readonly<Record<string, number | string | boolean>>): Outlet | undefined {
  return world.stations.get(data.part as number)?.outlets.get(data.port as string);
}

const percent = (part: number, whole: number): string => `${whole > 0 ? Math.round((100 * part) / whole) : 0}%`;

/** What one item event does to the items being followed. */
function follow(world: World, state: Lead, t: number, data: Readonly<Record<string, number | string | boolean>>): void {
  const id = data.id as number;
  switch (data.op) {
    case 'made':
      born(state, id, whereOutlet(outletOf(world, data)), t, data.plan === undefined ? undefined : state.tracks.get(data.plan as number)?.born);
      break;
    case 'copied':
      born(state, id, 'other', t);
      break;
    case 'queued':
    case 'moved':
      move(state, id, 'other', t);
      break;
    case 'started':
      move(state, id, 'work', t);
      break;
    case 'out':
      move(state, id, whereOutlet(outletOf(world, data)), t);
      break;
    case 'discarded':
      state.tracks.delete(id);
      break;
    case 'merged': {
      const track = state.tracks.get(id);
      if (!track) break;
      move(state, id, track.where, t);
      state.merged += 1;
      state.total += t - track.born;
      state.work += track.time.work;
      state.player += track.time.player;
      state.tracks.delete(id);
    }
  }
}

export const lead: System<Lead> = {
  name: 'lead',
  init: () => ({ tracks: new Map(), merged: 0, total: 0, work: 0, player: 0, wires: 0, nextWire: 1 }),
  on(world, state, event) {
    const { t, data } = event;
    switch (event.kind) {
      case 'ticket written':
        born(state, data.id as number, 'player', t);
        break;
      case 'item':
        follow(world, state, t, data);
    }
  },
  tick(world, state) {
    if (world.wires.size === state.wires && world.nextWireId === state.nextWire) return;
    state.wires = world.wires.size;
    state.nextWire = world.nextWireId;
    for (const station of world.stations.values()) {
      for (const outlet of station.outlets.values()) {
        for (const id of outlet.items) move(state, id, whereOutlet(outlet), world.t);
      }
    }
  },
  readings: (_world, state) =>
    state.merged === 0
      ? []
      : [
          { key: 'lead time', value: Math.round((10 * state.total) / state.merged) / 10 },
          { key: 'lead time in work', value: percent(state.work, state.total) },
          { key: 'lead time waiting for player', value: percent(state.player, state.total) },
        ],
};
