import type { Command } from '../input';
import type { World } from '../world';

/** What a bot that builds a product starts with: `worker`, a deploy and production, wired to nothing. Ids 1, 2 and 3. */
export const firstParts = (worker: string): Command[] => [
  { type: 'place', kind: worker, x: 0, y: 0 },
  { type: 'place', kind: 'deploy', x: 960, y: 0 },
  { type: 'place', kind: 'production', x: 1200, y: 0 },
];

/** The first parts with the cheap worker, the one a bot that builds a product starts with unless it says otherwise. */
export const FIRST_PARTS: readonly Command[] = firstParts('worker cheap');

/** True before the first parts are placed: a run starts on an empty board. */
export const bare = (world: World): boolean => world.parts.size === 0;
