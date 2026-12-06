/**
 * Questions: the ones workers have posted and the answers that come back (see `questions.ts`). A
 * question about an item is an `asked` event; it stays open until an `answered` event, from the
 * player's act or from the requester, or a `withdrawn` event, once its `wait` hours have passed.
 * Each minute a requester whose seeded delay has passed answers, and a question open past its wait
 * is withdrawn. Either way the item goes back to the head of the backlog. This system counts what
 * happens to the questions, and the items taken by workers while one of theirs is open.
 */
import { dayOf } from '../clock';
import { take } from '../held';
import type { Station } from '../factory';
import { FULL_CLARITY, type Request, type Ticket } from '../item';
import { askedOf, fieldOf, opened, questionsOf, QUESTION, WAIT, type Questions } from '../questions';
import type { System } from '../system';
import { emit, type World } from '../world';

/** What closes a question: `hand` is the player's answer, `requester` the sender's, `withdrawn` the end of the wait with no answer. */
export type Closed = 'hand' | 'requester' | 'withdrawn';

/**
 * The worker `part` posts a question about `item`, which it has not started: the item leaves the
 * backlog and waits, held by nobody, for an answer, to the player or to the sender of a request.
 */
export function park(world: World, part: number, station: Station, item: Ticket | Request): void {
  take(world, item.id);
  const hours = station.settings[WAIT.name] ?? WAIT.value;
  emit(world, 'question', {
    op: 'asked',
    id: item.id,
    part,
    day: dayOf(world.t),
    field: fieldOf(world.seed, item.id),
    to: askedOf(world, part, item),
    until: world.t + hours * 60,
  });
}

/**
 * Closes the open question about item `id`. The item goes back to the head of the backlog: fully
 * clear after the player's answer, clearer by the seeded gain after a requester's, as clear as it was
 * when the question is withdrawn. The caller has checked that the question is open.
 */
export function close(world: World, id: number, how: Closed): void {
  const open = questionsOf(world)!.open.get(id)!;
  const item = world.items.get(id) as Ticket | Request;
  const clarity = how === 'hand' ? FULL_CLARITY : how === 'requester' ? Math.min(FULL_CLARITY, Math.round(100 * (item.clarity + open.gain)) / 100) : item.clarity;
  if (clarity !== item.clarity) world.items.set(id, { ...item, clarity });
  world.hand.desk.unshift(id);
  emit(world, 'question', { op: how === 'withdrawn' ? 'withdrawn' : 'answered', id, part: open.part, by: how, clarity, ...(item.injected === true ? { injected: true } : {}) });
}

export const questions: System<Questions> = {
  name: 'questions',
  tuning: QUESTION,
  init: () => ({ open: new Map(), asked: new Set(), total: 0, byYou: 0, byRequesters: 0, unanswered: 0, waited: 0, picked: 0 }),
  tick(world, state) {
    if (state.open.size === 0) return;
    for (const [id, open] of [...state.open]) {
      if (open.replyAt !== null && world.t >= open.replyAt) close(world, id, 'requester');
      else if (world.t >= open.until) close(world, id, 'withdrawn');
    }
  },
  on(world, state, event) {
    const { data } = event;
    switch (event.kind) {
      case 'question': {
        const id = data.id as number;
        if (data.op === 'asked') {
          state.open.set(id, opened(world.seed, id, data.part as number, data.day as number, data.to as 'player' | 'requester', event.t, data.until as number));
          state.asked.add(id);
          state.total += 1;
          return;
        }
        state.waited += event.t - (state.open.get(id)?.t ?? event.t);
        state.open.delete(id);
        if (data.by === 'hand') state.byYou += 1;
        else if (data.by === 'requester') state.byRequesters += 1;
        else state.unanswered += 1;
        return;
      }
      case 'item':
        if (data.op !== 'taken') return;
        for (const open of state.open.values()) {
          if (open.part !== data.part) continue;
          state.picked += 1;
          return;
        }
    }
  },
  readings(world, state) {
    let minutes = state.waited;
    for (const open of state.open.values()) minutes += world.t - open.t;
    return [
      { key: 'questions asked', value: state.total },
      { key: 'answered by you', value: state.byYou },
      { key: 'answered by requesters', value: state.byRequesters },
      { key: 'unanswered', value: state.unanswered },
      { key: 'hours waiting for answers', value: Math.round(minutes / 6) / 10 },
      { key: 'picked up while waiting', value: state.picked },
    ];
  },
};
