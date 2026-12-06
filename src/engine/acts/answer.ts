import type { Act } from '../act';
import { questionsOf } from '../questions';
import { REASONS } from '../reasons';
import { close } from '../systems/questions';

const TUNING = { minutes: 10 };

/**
 * The player answers a question a worker posted about an item: the item becomes fully clear and goes
 * back to the head of the backlog, where a worker takes it. It takes ten minutes. An `item` that no
 * worker has an open question about for the player, one a requester was asked, or one whose question
 * was withdrawn in the meantime, refuses the act.
 */
export const answer: Act = {
  name: 'answer',
  tuning: TUNING,
  refuses(world, args) {
    if (typeof args.item !== 'number') return REASONS.noItemNamed;
    return questionsOf(world)?.open.get(args.item)?.to === 'player' ? null : REASONS.noQuestionAbout;
  },
  blocked: () => REASONS.noQuestion,
  minutes: () => TUNING.minutes,
  apply(world, args) {
    close(world, args.item as number, 'hand');
  },
};
