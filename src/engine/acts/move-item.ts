import type { Act } from '../act';
import { heldItem, take } from '../held';
import type { ActArgs } from '../input';
import { arrive, type Station } from '../factory';
import type { World } from '../world';
import { emit } from '../world';

const TUNING = { minutes: 5 };

/** The queue the item would join: an input port of a placed part that carries the item's type and has room. */
function target(world: World, args: ActArgs): { station: Station; port: string } | null {
  const item = heldItem(world, args);
  const station = typeof args.part === 'number' ? world.stations.get(args.part) : undefined;
  const port = args.port;
  if (!item || !station || typeof port !== 'string') return null;
  const row = station.row.ports.find(p => p.dir === 'in' && p.name === port);
  const queue = station.queues.get(port);
  return row && queue && row.carries === item.type && queue.items.length < queue.size ? { station, port } : null;
}

/**
 * The player carries a held item to an input port of a part, which then treats it as any item
 * that came down a wire. It is the way an unwired output hands its work on.
 */
export const moveItem: Act = {
  name: 'move item',
  tuning: TUNING,
  accepts: (world, args) => target(world, args) !== null,
  minutes: () => TUNING.minutes,
  apply(world, args) {
    const found = target(world, args)!;
    const id = args.item as number;
    take(world, id);
    found.station.queues.get(found.port)!.items.push(id);
    found.station.received += 1;
    emit(world, 'item', { op: 'moved', id, part: args.part as number, port: found.port, by: 'hand' });
    arrive(world, args.part as number, found.station, id);
  },
};
