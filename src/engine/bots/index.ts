/** Bots, one line per entry, sorted by name. */
import type { Bot } from '../bot';
import { idle } from './idle';

export const BOTS: readonly Bot[] = [
  idle,
];
