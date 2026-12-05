/** Systems in tick order, one line per entry, sorted by name. */
import type { AnySystem } from '../system';
import { flow } from './flow';

export const SYSTEMS: readonly AnySystem[] = [
  flow,
];
