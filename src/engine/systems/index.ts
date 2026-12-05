/** Systems in tick order, one line per entry, sorted by name. */
import type { AnySystem } from '../system';
import { ledger } from './ledger';

export const SYSTEMS: readonly AnySystem[] = [
  ledger,
];
