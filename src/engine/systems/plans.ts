/**
 * Plans: counts what the planners made and what went wrong with it, and keeps which plans are
 * still waiting for their pieces and how many merges have passed them. The flow reads the count
 * when a join passes a plan on (see `plan.ts`). The stock changes only by the events it sees.
 */
import { PLAN, type Plans } from '../plan';
import type { System } from '../system';

export const plans: System<Plans> = {
  name: 'plans',
  tuning: PLAN,
  init: () => ({ planned: 0, children: 0, errors: 0, stale: 0, open: new Map() }),
  on(world, state, event) {
    const id = event.data.id as number;
    switch (event.kind) {
      case 'plan':
        if (event.data.op === 'planned') {
          state.planned += 1;
          state.children += event.data.pieces as number;
          if (event.data.flawed === true) state.errors += 1;
          state.open.set(id, { unrelated: 0 });
        } else if (event.data.op === 'joined') state.open.delete(id);
        return;
      case 'item': {
        if (event.data.op !== 'merged') return;
        const change = world.items.get(id);
        for (const [plan, open] of state.open) {
          if (change?.type === 'change' && change.plan?.id === plan) continue;
          open.unrelated += 1;
          if (open.unrelated === 1) state.stale += 1;
        }
      }
    }
  },
  readings: (_world, state) => [
    { key: 'plans', value: state.planned },
    { key: 'children per plan', value: state.planned === 0 ? 0 : Math.round((state.children / state.planned) * 100) / 100 },
    { key: 'plan errors', value: state.errors },
    { key: 'stale plans', value: state.stale },
  ],
};
