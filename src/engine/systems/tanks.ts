/**
 * Tanks: the readings of the token tanks (see `tank.ts`). The mechanics run inside the flow and the
 * ledger; this system only reports. Until sensors exist the readings interface returns every number.
 */
import type { System } from '../system';
import { TANKS } from '../tank';

const sum = (levels: Iterable<number>): number => {
  let total = 0;
  for (const level of levels) total += level;
  return total;
};

export const tanks: System<null> = {
  name: 'tanks',
  tuning: TANKS,
  init: () => null,
  readings: world => [
    { key: 'root tank', value: world.tanks.root },
    { key: 'reserve tank', value: world.tanks.reserve },
    { key: 'part and item tanks', value: sum(world.tanks.parts.values()) + sum([...world.tanks.items.values()].map(t => t.level)) },
    { key: 'tank spend', value: world.tanks.spent },
    { key: 'gave up', value: world.tanks.gaveUp },
  ],
};
