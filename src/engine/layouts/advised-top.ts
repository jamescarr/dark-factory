import type { Layout } from '../layout';
import { advised } from './advised-cheap';
import { loopOn } from './unadvised-cheap';

/** The `loop` layout on `worker top` with a top-tier advisor wired to it: no gap to lift, so it only bills. */
export const advisedTop: Layout = { name: 'advised-top', inputs: advised(loopOn('worker top')) };
