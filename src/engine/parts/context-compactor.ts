import { partRow } from '../part';

/**
 * Lets a run go past the ceiling, at a loss. It has no ports: while it is placed, a run whose
 * context passes its worker's ceiling is compacted instead of falling short. Each compaction bills
 * tokens and drops a seeded share of the change's correctness (see `ceiling.ts`).
 */
export const contextCompactor = partRow({
  kind: 'context compactor',
  role: 'controller',
  icon: 'context-compactor',
  says: 'Lets a run go past the ceiling, at a loss.',
  unlock: 'fifty merges',
  compacts: { tokens: 8, loss: 0.3 },
});
