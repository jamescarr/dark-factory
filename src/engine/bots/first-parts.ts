import type { Command } from '../input';
import type { World } from '../world';

/** What every bot that builds a product starts with: the parts a new run offers, a worker, a deploy and production, wired to nothing. Ids 1, 2 and 3. */
export const FIRST_PARTS: readonly Command[] = [
  { type: 'place', kind: 'worker cheap', x: 0, y: 0 },
  { type: 'place', kind: 'deploy', x: 960, y: 0 },
  { type: 'place', kind: 'production', x: 1200, y: 0 },
];

/** True before the first parts are placed: a run starts on an empty board. */
export const bare = (world: World): boolean => world.parts.size === 0;
