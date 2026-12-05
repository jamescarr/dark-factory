/** Headless layouts, one line per entry, sorted by name. */
import type { Layout } from '../layout';
import { empty } from './empty';
import { shipFit } from './ship-fit';
import { shipMisfit } from './ship-misfit';
import { unwired } from './unwired';

export const LAYOUTS: readonly Layout[] = [
  empty,
  shipFit,
  shipMisfit,
  unwired,
];
