import type { Layout } from '../layout';
import { loop } from './loop';

/**
 * The `loop` layout with its unit tests as they come: `protected paths` off. A rework run may remove
 * the check that failed its change instead of fixing the fault, and the change then passes the gate
 * with the fault still in it.
 */
export const loopUnprotected: Layout = { name: 'loop-unprotected', inputs: loop.inputs };
