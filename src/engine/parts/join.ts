import { partRow } from '../part';
import { HOLD } from '../signal';

/**
 * Holds the changes of a plan until every piece has arrived, then passes them on together (see
 * `plan.ts` and `systems/flow.ts`). A change that came from no plan passes at once. Every
 * unrelated merge between the plan being made and the join takes a step of correctness from each
 * piece. It works nothing and looks at nothing.
 */
export const join = partRow({
  kind: 'join',
  role: 'controller',
  icon: 'join',
  says: "Holds a plan's pieces until all of them arrive.",
  unlock: 'fifty merges',
  ports: [{ name: 'in', dir: 'in', carries: 'change', queue: 8 }, { name: 'done', dir: 'out', carries: 'change' }, HOLD],
  joins: true,
});
