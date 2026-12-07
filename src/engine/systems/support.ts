/**
 * Support: the requests users write about the defects in production, and who answers them (see
 * `support.ts`). Each minute the users owe their share of new requests, by the users production
 * serves and the defects in it (none is announced: they are counted), and each request that waits adds its minute to the day's wait; at
 * the start of the next day the wait is announced as a `support` event with `op: 'waited'`, which
 * the reputation system hears. A part whose row `answers` takes the oldest request nobody holds,
 * up to its capacity, for the tokens and minutes its row and effort name, drawn from the root tank;
 * with the root short of a pass it takes nothing, and with its provider out it works nothing. A
 * request waits for the player's `answer` act meanwhile. A part taken off the board hands its
 * requests back, to the head of the line.
 *
 * Answering files a bug request when the request is a real bug, and none when it is not. A desk
 * misfiles at a seeded rate, drawn from the request, that falls with effort: it files one that is
 * no bug, or lets a real one go.
 */
import { CLOCK, minuteOfDay } from '../clock';
import { drawRoot } from '../budget';
import { draw } from '../draw';
import { providerOut } from '../effect';
import type { Station } from '../factory';
import { trafficOf } from '../incident';
import { contextFor } from '../codebase';
import { cost } from '../money';
import { fileRequest, supportBug } from '../request';
import { effortOf, spreadOf, terms } from '../roll';
import { dequeue, enqueue, MISFILE, newSupport, requeue, SUPPORT, waitingOn, type Ask, type Support } from '../support';
import type { System } from '../system';
import { emit, type World } from '../world';

/** The name of the output port a part that answers files its bug requests at. */
const FILES = 'done';

/**
 * Files the answer to `ask` and says so. `by` is `hand` for the player and `desk` for a part; a
 * desk's `misfile` is the chance, from 0 to 1, that it gets the filing wrong. Returns the number of
 * the bug request it filed, or 0 when it filed none.
 */
function answer(world: World, state: Support, ask: Ask, line: number[], by: 'hand' | 'desk', part: number, misfile: number): number {
  const wrong = misfile > 0 && draw(world.seed, MISFILE, ask.id) < misfile;
  const file = ask.real !== wrong;
  if (by === 'hand') state.byYou += 1;
  else state.byDesk += 1;
  if (wrong) state.misfiled += 1;
  let filed = 0;
  if (file) {
    state.filed += 1;
    filed = fileRequest(world, id => supportBug(world, id, ask.real), line);
  }
  emit(world, 'support', { op: 'answered', id: ask.id, by, part, filed, wrong, waited: world.t - ask.t });
  return filed;
}

/**
 * The player answers the oldest support request nobody holds, and the real bug it names, if it
 * does, lands on the desk. The caller has checked that one waits.
 */
export function answerOldest(world: World, state: Support): void {
  answer(world, state, dequeue(state, world.seed)!, world.hand.desk, 'hand', 0, 0);
}

/** One desk part: finish what is due, hand back what a missing part held, take what it can. */
function work(world: World, state: Support, id: number, station: Station): void {
  const { row } = station;
  const jobs = state.working.get(id);
  const effort = effortOf(station.settings);
  if (jobs) {
    for (let i = 0; i < jobs.length; ) {
      if (world.t < jobs[i]!.until) {
        i++;
        continue;
      }
      const { ask } = jobs.splice(i, 1)[0]!;
      answer(world, state, ask, station.outlets.get(FILES)!.items, 'desk', id, row.answers!.misfile * spreadOf(effort));
    }
  }
  if (providerOut(world, station)) return;
  const { minutes, tokens } = terms(row, effort, 0, contextFor(world, row));
  for (let busy = jobs?.length ?? 0; busy < row.capacity && state.queued > 0; busy++) {
    if (!drawRoot(world, tokens)) return;
    const ask = dequeue(state, world.seed)!;
    const list = jobs ?? [];
    list.push({ ask, until: world.t + minutes });
    state.working.set(id, list);
    state.tokens += tokens;
    emit(world, 'support', { op: 'taken', id: ask.id, part: id, tokens, minutes });
    cost(world, row.account, tokens, row.kind);
  }
}

export const support: System<Support> = {
  name: 'support',
  tuning: SUPPORT,
  init: newSupport,
  tick(world, state) {
    // A part taken off the board hands back what it was answering, oldest first, to the head of the line.
    for (const [id, jobs] of state.working) {
      if (world.stations.has(id)) continue;
      requeue(state, jobs.map(job => job.ask));
      state.working.delete(id);
    }
    if (world.t > 0 && minuteOfDay(world.t) === 0 && state.waited > 0) {
      const minutes = state.waited;
      state.waited = 0;
      emit(world, 'support', { op: 'waited', minutes });
    }
    const users = trafficOf(world);
    const defects = world.production.latent.size;
    if (users > 0 && defects > 0) {
      state.owed += (users * defects * SUPPORT.perUserPerDefectPerDay) / CLOCK.minutesPerDay;
      const whole = Math.floor(state.owed);
      state.owed -= whole;
      if (whole > 0) enqueue(state, world.t, whole);
    }
    for (const [id, station] of world.stations) if (station.row.answers) work(world, state, id, station);
    state.waited += waitingOn(state);
  },
  readings: (_world, state) => [
    { key: 'support requests', value: state.arrived },
    { key: 'support waiting', value: waitingOn(state) },
    { key: 'support answered by you', value: state.byYou },
    { key: 'support answered by desk', value: state.byDesk },
    { key: 'bugs filed from support', value: state.filed },
    { key: 'support misfiled', value: state.misfiled },
    { key: 'support tokens', value: state.tokens },
  ],
};
