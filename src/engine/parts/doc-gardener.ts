import { GARDEN_EVERY } from '../debt';
import { partRow } from '../part';
import { EFFORT } from '../roll';
import { TANK } from '../tank';

/**
 * Pays debt down a little, on a schedule. It takes nothing in: each `every` minutes, when it has a
 * free place, it writes itself one small ticket and runs it like any worker, for tokens and time
 * (see `systems/flow.ts`). The change goes out of `done` and is looked at by whatever gates it is
 * wired to; once merged it takes some debt off (see `systems/debt.ts`). It is not a tier of the
 * model market and keeps no model version.
 */
export const docGardener = partRow({
  kind: 'doc gardener',
  role: 'worker',
  icon: 'doc-gardener',
  says: 'Pays debt down a little, on a schedule.',
  unlock: 'fifty merges',
  ports: [{ name: 'done', dir: 'out', carries: 'change' }],
  capacity: 1,
  time: 30,
  cost: 2,
  model: { tier: 'gardener', reach: 0.6, provider: 'south', context: 200 },
  settings: [EFFORT, GARDEN_EVERY, TANK],
  gardens: true,
});
