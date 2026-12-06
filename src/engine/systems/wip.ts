/**
 * Work in progress rots. A change that waits (in a queue, at an output, or with the player) loses
 * correctness a step for every `every` merges that pass it. A merge passes a change when it happens
 * while the change is waiting and not merged itself. A change in work does not rot, and a run that
 * rolls it again starts its wait from nothing. Tickets carry no quality and do not rot.
 *
 * The count of merges a change has waited through is kept here, by item id. The rot is announced as
 * an `item` event with `op: 'rotted'`, and it is the only thing that changes the change.
 */
import type { Change } from '../item';
import type { System } from '../system';
import type { World } from '../world';
import { emit } from '../world';

/** Every number is a placeholder until a balance bullet tunes it. */
export const WIP = {
  /** Merges that pass a waiting change for each step of rot. */
  every: 2,
  /** Correctness a step of rot takes. */
  step: 0.05,
} as const;

interface Rot {
  /** Merges each waiting change has waited through, by item id; a change not waiting has no entry. */
  readonly passed: Map<number, number>;
  /** Steps of rot so far. */
  rotted: number;
}

/** The unmerged changes that wait now, in part order and then in the order they stand: queues, outputs, then the player's desk. */
function waiting(world: World): Change[] {
  const found: Change[] = [];
  const add = (id: number): void => {
    const item = world.items.get(id);
    if (item?.type === 'change' && !item.merged) found.push(item);
  };
  for (const station of world.stations.values()) {
    for (const queue of station.queues.values()) queue.items.forEach(add);
    for (const outlet of station.outlets.values()) outlet.items.forEach(add);
  }
  world.hand.desk.forEach(add);
  return found;
}

/** A merge has passed every change that waits. */
function pass(world: World, state: Rot, merged: number): void {
  for (const change of waiting(world)) {
    if (change.id === merged) continue;
    const count = (state.passed.get(change.id) ?? 0) + 1;
    state.passed.set(change.id, count);
    if (count % WIP.every !== 0) continue;
    const correctness = Math.max(0, change.quality.correctness - WIP.step);
    change.quality = { ...change.quality, correctness };
    state.rotted += 1;
    emit(world, 'item', { op: 'rotted', id: change.id, correctness });
  }
}

export const wip: System<Rot> = {
  name: 'wip',
  tuning: WIP,
  init: () => ({ passed: new Map(), rotted: 0 }),
  on(world, state, event) {
    const id = event.data.id as number;
    switch (event.kind) {
      case 'item':
        switch (event.data.op) {
          case 'merged':
            state.passed.delete(id);
            pass(world, state, id);
            break;
          // Work on a change, or the end of it, ends its wait.
          case 'started':
          case 'discarded':
          case 'released':
            state.passed.delete(id);
        }
    }
  },
  readings: (world, state) => {
    let open = 0;
    for (const item of world.items.values()) if (item.type === 'ticket' || (item.type === 'change' && !item.merged)) open += 1;
    return [
      { key: 'work in progress', value: open },
      { key: 'rotted while waiting', value: state.rotted },
    ];
  },
};
