/**
 * Postmortems. While a part whose row `learns` is placed, every incident that closes becomes a
 * permanent check for its defect class: from then on the parts that run the factory's permanent
 * checks are sure to catch that class (see `lens.ts`), and each check adds time and cost to every
 * item they work (see `roll.ts`). A class has one check however many incidents it opened, and a
 * check is never taken away. An incident that closes with no such part placed teaches nothing.
 */
import type { QualityField } from '../item';
import type { System } from '../system';
import { emit } from '../world';

export const postmortems: System<null> = {
  name: 'postmortems',
  init: () => null,
  on(world, _state, event) {
    switch (event.kind) {
      case 'incident': {
        // An incident an outside event opened, or a crashed deploy, has no defect class to learn from.
        if (event.data.op !== 'closed' || typeof event.data.field !== 'string') return;
        const field = event.data.field as QualityField;
        if (world.permanent.has(field)) return;
        for (const [part, station] of world.stations) {
          if (!station.row.learns) continue;
          world.permanent.add(field);
          emit(world, 'check', { op: 'written', field, incident: event.data.id as number, part });
          return;
        }
      }
    }
  },
  readings: world => [{ key: 'permanent checks', value: world.permanent.size }],
};
