import type { Act } from '../act';
import { held, heldItem, heldRefusal, take } from '../held';
import type { ActArgs } from '../input';
import { arrive, type Station } from '../factory';
import { REASONS, type Reason } from '../reasons';
import type { World } from '../world';
import { emit } from '../world';

const TUNING = { minutes: 5 };

/** The queue the item would join: an input port of a placed part that carries the item's type and has room; or why there is none. */
function target(world: World, args: ActArgs): { station: Station; port: string } | Reason {
  const why = heldRefusal(world, args);
  if (why !== null) return why;
  const item = heldItem(world, args)!;
  if (typeof args.part !== 'number') return REASONS.noPartNamed;
  const station = world.stations.get(args.part);
  if (!station) return REASONS.noSuchPart;
  const port = args.port;
  if (typeof port !== 'string') return REASONS.noPortNamed;
  const row = station.row.ports.find(p => p.dir === 'in' && p.name === port);
  if (!row) return REASONS.noSuchInput;
  if (row.carries !== item.type) return REASONS.portCarriesOther;
  return station.queues.get(port)!.items.length < station.queues.get(port)!.size ? { station, port } : REASONS.queueFull;
}

/**
 * The player carries a held item to an input port of a part, which then treats it as any item
 * that came down a wire. It is the way an unwired output hands its work on.
 */
export const moveItem: Act = {
  name: 'move item',
  tuning: TUNING,
  refuses: (world, args) => {
    const found = target(world, args);
    return typeof found === 'string' ? found : null;
  },
  blocked: world => (held(world).next().done ? REASONS.nothingHeld : REASONS.noRoomHeld),
  minutes: () => TUNING.minutes,
  apply(world, args) {
    const found = target(world, args) as { station: Station; port: string };
    const id = args.item as number;
    take(world, id);
    found.station.queues.get(found.port)!.items.push(id);
    found.station.received += 1;
    emit(world, 'item', { op: 'moved', id, part: args.part as number, port: found.port, by: 'hand' });
    arrive(world, args.part as number, found.station, id);
  },
};
