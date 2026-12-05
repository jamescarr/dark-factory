/** Acts, one line per entry, sorted by name. */
import type { Act } from '../act';
import { merge } from './merge';
import { moveItem } from './move-item';
import { prompt } from './prompt';
import { rePrompt } from './re-prompt';
import { readResult } from './read-result';
import { writeTicket } from './write-ticket';

export const ACTS: readonly Act[] = [
  merge,
  moveItem,
  prompt,
  rePrompt,
  readResult,
  writeTicket,
];
