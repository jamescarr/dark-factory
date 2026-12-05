/** Systems in tick order, one line per entry, sorted by name. */
import type { AnySystem } from '../system';
import { deck } from './deck';

export const SYSTEMS: readonly AnySystem[] = [
  deck,
];
