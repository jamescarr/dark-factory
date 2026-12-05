/** Bots, one line per entry, sorted by name. */
import type { Bot } from '../bot';
import { hand } from './hand';
import { idle } from './idle';
import { onCall } from './on-call';
import { raiser } from './raiser';
import { scribe } from './scribe';

export const BOTS: readonly Bot[] = [
  hand,
  idle,
  onCall,
  raiser,
  scribe,
];
