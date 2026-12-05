/** Systems in tick order, one line per entry, sorted by name. */
import type { AnySystem } from '../system';
import { deck } from './deck';
import { flow } from './flow';
import { ledger } from './ledger';
import { market } from './market';

export const SYSTEMS: readonly AnySystem[] = [
  deck,
  flow,
  ledger,
  market,
];
