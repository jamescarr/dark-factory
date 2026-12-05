/** Systems in tick order, one line per entry, sorted by name. */
import type { AnySystem } from '../system';
import { deck } from './deck';
import { deploy } from './deploy';
import { flow } from './flow';
import { ledger } from './ledger';
import { market } from './market';
import { runs } from './runs';
import { scale } from './scale';

export const SYSTEMS: readonly AnySystem[] = [
  deck,
  deploy,
  flow,
  ledger,
  market,
  runs,
  scale,
];
