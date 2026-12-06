import type { Command } from '../input';
import type { Layout } from '../layout';
import { loopOn } from './unadvised-cheap';

/** `inputs` with an `advisor` (part 5, whose `tier` starts at top) wired to the `advice` input of the worker, part 2. */
export function advised(inputs: readonly Command[]): Command[] {
  return [
    ...inputs,
    { type: 'place', kind: 'advisor', x: 240, y: 160 },
    { type: 'wire', from: 5, fromPort: 'advice', to: 2, toPort: 'advice' },
  ];
}

/** `unadvised-cheap` with a top-tier advisor wired to the cheap worker. */
export const advisedCheap: Layout = { name: 'advised-cheap', inputs: advised(loopOn('worker cheap')) };
