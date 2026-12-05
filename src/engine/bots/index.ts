/** Bots, one line per entry, sorted by name. */
import type { Bot } from '../bot';
import { hand } from './hand';
import { idle } from './idle';
import { scribe } from './scribe';

export const BOTS: readonly Bot[] = [
  hand,
  idle,
  scribe,
];
