import type { Act } from '../act';
import { questionsOf } from '../questions';
import { REASONS } from '../reasons';
import { close } from '../systems/questions';
import { answerOldest } from '../systems/support';
import { supportOf } from '../support';

const TUNING = { minutes: 10, supportMinutes: 15 };

/**
 * The player answers. With an `item`, a question a worker posted about it: the item becomes fully
 * clear and goes back to the head of the backlog, where a worker takes it. It takes ten minutes. An
 * `item` that no worker has an open question about for the player, one a requester was asked, or
 * one whose question was withdrawn in the meantime, refuses the act. With no `item`, the oldest
 * support request nobody is answering: it takes fifteen minutes, and a real bug in it is filed as a
 * bug request on the desk. With none waiting that refuses too.
 */
export const answer: Act = {
  name: 'answer',
  tuning: TUNING,
  prefersWaiting: true,
  refuses(world, args) {
    if (args.item === undefined) return (supportOf(world)?.queued ?? 0) > 0 ? null : REASONS.nothingToAnswer;
    if (typeof args.item !== 'number') return REASONS.noItemNamed;
    return questionsOf(world)?.open.get(args.item)?.to === 'player' ? null : REASONS.noQuestionAbout;
  },
  blocked: () => REASONS.nothingToAnswer,
  minutes: (_world, args) => (args.item === undefined ? TUNING.supportMinutes : TUNING.minutes),
  apply(world, args) {
    if (args.item === undefined) answerOldest(world, supportOf(world)!);
    else close(world, args.item as number, 'hand');
  },
};
