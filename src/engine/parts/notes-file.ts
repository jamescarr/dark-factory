import { partRow } from '../part';

/**
 * Lets a long job hand off between sessions. It has no ports: while it is placed, a medium or large
 * ticket runs as several sessions, each carrying only its share of the codebase and the ticket, so
 * the run stays under its worker's ceiling. Every handoff adds minutes to the run (see `ceiling.ts`).
 * It costs a small rent.
 */
export const notesFile = partRow({
  kind: 'notes file',
  role: 'controller',
  icon: 'notes-file',
  says: 'Lets a long job hand off between sessions.',
  unlock: 'fifty merges',
  rent: 20,
  notes: { context: 5, minutes: 0.1 },
});
