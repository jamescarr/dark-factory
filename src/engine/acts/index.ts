/** Acts, one line per entry, sorted by name. */
import type { Act } from '../act';
import { deploy } from './deploy';
import { improveTemplate } from './improve-template';
import { writeTicket } from './write-ticket';

export const ACTS: readonly Act[] = [
  deploy,
  improveTemplate,
  writeTicket,
];
