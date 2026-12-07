import type { Layout } from '../layout';
import { wideLoopOf } from './wide-loop';

/** `wide-loop` with a merge queue between the unit-tests gate and merge: it catches every conflict the tests let through. */
export const wideLoopQueued: Layout = { name: 'wide-loop-queued', compared: true, inputs: wideLoopOf(true) };
