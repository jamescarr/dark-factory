import { partRow } from '../part';
import { EFFORT } from '../roll';

/**
 * Answers the support requests users write about defects in production, for tokens and time, so
 * the player's `answer` act is not the only way they get one (see `support.ts` and
 * `systems/support.ts`). It takes no input: it takes the oldest request waiting for an answer, as
 * many at once as its capacity, and files each real bug among them at `done` as a bug request. It
 * misfiles at its `misfile` rate, less the higher its effort: a bug that is none, or a real one let
 * go. It draws its tokens from the root tank; with the root short it waits.
 */
export const supportDesk = partRow({
  kind: 'support desk',
  role: 'worker',
  icon: 'support-desk',
  says: 'Answers users and files the real bugs.',
  unlock: 'hundred subscribers',
  ports: [{ name: 'done', dir: 'out', carries: 'request' }],
  capacity: 2,
  time: 30,
  cost: 1,
  model: { tier: 'support desk', reach: 0.5, provider: 'south', context: 200 },
  settings: [EFFORT],
  answers: { misfile: 0.15 },
});
