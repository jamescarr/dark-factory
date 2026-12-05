/** Systems in tick order, one line per entry, sorted by name. */
import type { AnySystem } from '../system';
import { deck } from './deck';
import { flow } from './flow';
import { lead } from './lead';
import { ledger } from './ledger';
import { runs } from './runs';

export const SYSTEMS: readonly AnySystem[] = [
  deck,
  flow,
  lead,
  ledger,
  runs,
];
