/** Systems in tick order, one line per entry, sorted by name. */
import type { AnySystem } from '../system';
import { deck } from './deck';
import { flow } from './flow';
import { ledger } from './ledger';

export const SYSTEMS: readonly AnySystem[] = [
  deck,
  flow,
  ledger,
];
