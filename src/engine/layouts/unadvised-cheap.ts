import type { Command } from '../input';
import type { Layout } from '../layout';
import { loop } from './loop';

/** The `loop` layout on `kind` in place of `worker mid` (part 2), its tank set to 40 so the work of an advisor does not run it dry. */
export function loopOn(kind: string): Command[] {
  return [...loop.inputs.map(c => (c.type === 'place' && c.kind === 'worker mid' ? { ...c, kind } : c)), { type: 'set', id: 2, setting: 'tank', value: 40 }];
}

/** The `loop` layout on `worker cheap`: a cheap worker alone on hard tickets, with no advisor. */
export const unadvisedCheap: Layout = { name: 'unadvised-cheap', inputs: loopOn('worker cheap') };
