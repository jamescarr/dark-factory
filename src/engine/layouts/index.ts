/** Headless layouts, one line per entry, sorted by name. */
import type { Layout } from '../layout';
import { empty } from './empty';
import { tiers } from './tiers';
import { unwired } from './unwired';

export const LAYOUTS: readonly Layout[] = [
  empty,
  tiers,
  unwired,
];
