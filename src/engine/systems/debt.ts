/**
 * The debt: a stock that grows with every maintainability defect in a change that merges, and
 * falls again when such a change is pulled back out of a release (see `debt.ts`). A change of kind
 * debt that goes live pays some down; a change a doc gardener wrote pays some down when it merges,
 * and gives it back when it is pulled. Debt never falls below nothing. It changes only by the events
 * it sees.
 */
import { DEBT_TUNING, type Debt } from '../debt';
import { DEBT, defective, type Change } from '../item';
import type { System } from '../system';
import type { World } from '../world';

/** What a change adds to the debt by being merged: its own defects, less what a gardener's change pays. */
function owed(change: Change): number {
  return (defective(change.quality, 'maintainability') ? DEBT_TUNING.perDefect : 0) - (change.gardened ? DEBT_TUNING.paidByGardener : 0);
}

function changeOf(world: World, id: unknown): Change | undefined {
  const item = world.items.get(id as number);
  return item?.type === 'change' ? item : undefined;
}

export const debt: System<Debt> = {
  name: 'debt',
  tuning: DEBT_TUNING,
  init: () => ({ debt: 0 }),
  on(world, state, event) {
    switch (event.kind) {
      case 'item': {
        if (event.data.op !== 'merged' && event.data.op !== 'pulled') return;
        const change = changeOf(world, event.data.id);
        if (!change) return;
        state.debt = Math.max(0, state.debt + (event.data.op === 'merged' ? 1 : -1) * owed(change));
        return;
      }
      case 'deploy': {
        if (event.data.op !== 'live') return;
        // The release is still in the world while its `live` event is handled.
        const release = world.items.get(event.data.id as number);
        if (release?.type !== 'release') return;
        for (const change of release.changes) if (change.kind === DEBT && !change.gardened) state.debt = Math.max(0, state.debt - DEBT_TUNING.paidByTicket);
      }
    }
  },
  readings: (_world, state) => [{ key: 'debt', value: state.debt }],
};
