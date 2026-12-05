/** Systems in tick order, one line per entry, sorted by name. */
import type { AnySystem } from '../system';
import { deck } from './deck';
import { flow } from './flow';
import { funding } from './funding';
import { ledger } from './ledger';
import { market } from './market';
import { runs } from './runs';
import { scale } from './scale';

export const SYSTEMS: readonly AnySystem[] = [
  deck,
  flow,
  funding,
  ledger,
  market,
  runs,
  scale,
];
